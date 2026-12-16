'use strict';
// Terminal grafik çizimleri — PostgreSQL kalıcılığı (tablo: cizimler).
// terminal.cjs içinden /api/t/cizim (GET, POST, DELETE) uçları için çağrılır.
// Testler: node db/test-drawing.cjs

const TYPES = new Set(['trend', 'arrow', 'measure', 'text', 'long', 'short', 'fib']);
const STYLES = new Set(['solid', 'dashed', 'dotted']);
const IVS = new Set(['1m', '5m', '15m', '1h', '4h', '1d', '1w', '1M']);
const MAX_PER_SYM = 200;
const SQL = {
  create: `CREATE TABLE IF NOT EXISTS cizimler (
    id      text PRIMARY KEY,
    symbol  text NOT NULL,
    data    jsonb NOT NULL,
    updated timestamptz NOT NULL DEFAULT now()
  )`,
  idx: 'CREATE INDEX IF NOT EXISTS cizimler_symbol_idx ON cizimler (symbol)',
  list: 'SELECT id, data FROM cizimler WHERE symbol = $1 ORDER BY updated ASC, id ASC',
  count: 'SELECT count(*)::int AS n FROM cizimler WHERE symbol = $1',
  exists: 'SELECT 1 FROM cizimler WHERE id = $1 AND symbol = $2',
  upsert: `INSERT INTO cizimler (id, symbol, data, updated)
    VALUES ($1, $2, $3::jsonb, now())
    ON CONFLICT (id) DO UPDATE SET symbol = EXCLUDED.symbol, data = EXCLUDED.data, updated = now()`,
  delOne: 'DELETE FROM cizimler WHERE id = $1 AND symbol = $2',
  delAll: 'DELETE FROM cizimler WHERE symbol = $1',
  delUnlocked: "DELETE FROM cizimler WHERE symbol = $1 AND coalesce((data->>'locked')::boolean, false) = false",
};

const err = (code, msg) => Object.assign(new Error(msg), { code });
const cleanSym = v => { const s = String(v == null ? '' : v).toUpperCase().replace(/[^A-Z0-9]/g, ''); return s.length >= 2 && s.length <= 30 ? s : null; };
const cleanId = v => { const s = String(v == null ? '' : v).trim(); return /^[a-zA-Z0-9_-]{3,64}$/.test(s) ? s : null; };
const cleanColor = (v, def) => { const s = String(v == null ? '' : v).trim(); return /^#[0-9a-fA-F]{3,8}$/.test(s) ? s : def; };
const cleanPane = v => { const s = String(v == null || v === '' ? 'price' : v).trim().toLowerCase(); return /^[a-z0-9_-]{1,20}$/.test(s) ? s : 'price'; };

function validateItem(raw) {
  if (!raw || typeof raw !== 'object') throw err(400, 'Çizim nesnesi gerekli');
  const id = cleanId(raw.id);
  if (!id) throw err(400, 'Geçersiz çizim kimliği');
  const type = String(raw.type || '');
  if (!TYPES.has(type)) throw err(400, 'Geçersiz çizim türü');
  const need = type === 'text' ? 1 : (type === 'long' || type === 'short') ? 3 : 2;
  if (!Array.isArray(raw.points) || raw.points.length !== need) throw err(400, 'Geçersiz çizim noktaları');
  const points = raw.points.map(pt => {
    const t = Number(pt && pt.t), p = Number(pt && pt.p);
    if (!Number.isFinite(t) || t <= 0 || !Number.isFinite(p)) throw err(400, 'Geçersiz koordinat');
    return { t: Math.round(t), p };
  });
  const lw = Math.round(Number(raw.lineWidth));
  const lineWidth = Number.isFinite(lw) ? Math.min(6, Math.max(1, lw)) : 2;
  const lineStyle = STYLES.has(raw.lineStyle) ? raw.lineStyle : 'solid';
  const color = cleanColor(raw.color, type === 'measure' || type === 'long' ? '#73d5a5' : type === 'short' ? '#ff8990' : '#facc15');
  const textColor = cleanColor(raw.textColor, '#eeebe5');
  const text = String(raw.text == null ? '' : raw.text).slice(0, 200);
  const locked = raw.locked === true;
  const pane = cleanPane(raw.pane);
  const iv = pane !== 'price' && IVS.has(raw.iv) ? raw.iv : null;
  const out = { id, type, pane, iv, points, color, textColor, lineWidth, lineStyle, text, locked };
  if (type === 'long' || type === 'short') {
    const lev = Math.round(Number(raw.leverage));
    out.leverage = Number.isFinite(lev) ? Math.min(125, Math.max(1, lev)) : 10;
    const mg = Number(raw.margin);
    out.margin = Number.isFinite(mg) && mg >= 0 ? Math.min(1e8, Math.round(mg * 100) / 100) : 0;
  } else if (type === 'fib') {
    out.extendRight = raw.extendRight === true;
    out.reverse = raw.reverse === true;
    out.ext = raw.ext === true;
  }
  return out;
}

function create() {
  let ready = false;
  async function ensure(q) {
    if (!q) throw err(503, 'Çizimler için veritabanı bağlantısı yok');
    if (ready) return;
    try {
      await q(SQL.create, []);
      await q(SQL.idx, []);
      ready = true;
    } catch (e) {
      throw err(503, 'Çizim tablosu hazırlanamadı: ' + ((e && e.message) || e));
    }
  }
  const dbErr = e => (e && e.code && e.code >= 400 && e.code < 600 ? e : err(503, 'Çizim veritabanı hatası: ' + ((e && e.message) || e)));

  async function list(p, q) {
    const sym = cleanSym(p.get('symbol'));
    if (!sym) throw err(400, 'Geçersiz sembol');
    await ensure(q);
    try {
      const rows = await q(SQL.list, [sym]);
      const items = [];
      for (const r of rows) {
        try { items.push(validateItem(typeof r.data === 'string' ? JSON.parse(r.data) : r.data)); } catch { }
      }
      return { symbol: sym, items };
    } catch (e) { throw dbErr(e); }
  }

  async function save(body, q) {
    if (!body || typeof body !== 'object') throw err(400, 'Gövde JSON nesnesi olmalı');
    const sym = cleanSym(body.symbol);
    if (!sym) throw err(400, 'Geçersiz sembol');
    const item = validateItem(body.item);
    await ensure(q);
    try {
      const ex = await q(SQL.exists, [item.id, sym]);
      if (!ex.length) {
        const cnt = await q(SQL.count, [sym]);
        if ((Number(cnt[0] && cnt[0].n) || 0) >= MAX_PER_SYM) {
          throw err(400, `Bu coin için en fazla ${MAX_PER_SYM} çizim kaydedilebilir`);
        }
      }
      await q(SQL.upsert, [item.id, sym, JSON.stringify(item)]);
      return { ok: true, symbol: sym, item };
    } catch (e) { throw dbErr(e); }
  }

  async function remove(p, q) {
    const sym = cleanSym(p.get('symbol'));
    if (!sym) throw err(400, 'Geçersiz sembol');
    await ensure(q);
    try {
      if (p.get('all') === '1') {
        const sql = p.get('force') === '1' ? SQL.delAll : SQL.delUnlocked;
        await q(sql, [sym]);
        return { ok: true, symbol: sym, all: true };
      }
      const id = cleanId(p.get('id'));
      if (!id) throw err(400, 'Geçersiz çizim kimliği');
      await q(SQL.delOne, [id, sym]);
      return { ok: true, symbol: sym, id };
    } catch (e) { throw dbErr(e); }
  }

  return { list, save, remove, validateItem, SQL };
}

module.exports = { create, validateItem, cleanSym, cleanId, SQL, MAX_PER_SYM };
