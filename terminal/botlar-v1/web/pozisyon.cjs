'use strict';
// Terminal açık pozisyon takibi — kişisel kayıt (emir vermez), PostgreSQL kalıcılığı (tablo: acik_pozisyonlar).
// terminal.cjs içinden /api/t/pozisyon (GET, POST, DELETE) uçları için çağrılır.
// Testler: node db/test-position.cjs

const MAX_POS = 50;
const SQL = {
  create: `CREATE TABLE IF NOT EXISTS acik_pozisyonlar (
    id      text PRIMARY KEY,
    symbol  text NOT NULL,
    data    jsonb NOT NULL,
    updated timestamptz NOT NULL DEFAULT now()
  )`,
  idx: 'CREATE INDEX IF NOT EXISTS acik_pozisyonlar_sym_idx ON acik_pozisyonlar (symbol)',
  list: 'SELECT id, symbol, data FROM acik_pozisyonlar ORDER BY updated DESC, id DESC',
  count: 'SELECT count(*)::int AS n FROM acik_pozisyonlar',
  exists: 'SELECT 1 FROM acik_pozisyonlar WHERE id = $1',
  upsert: `INSERT INTO acik_pozisyonlar (id, symbol, data, updated)
    VALUES ($1, $2, $3::jsonb, now())
    ON CONFLICT (id) DO UPDATE SET symbol = EXCLUDED.symbol, data = EXCLUDED.data, updated = now()`,
  delOne: 'DELETE FROM acik_pozisyonlar WHERE id = $1',
};

const err = (code, msg) => Object.assign(new Error(msg), { code });
const cleanSym = v => { const s = String(v == null ? '' : v).toUpperCase().replace(/[^A-Z0-9]/g, ''); return s.length >= 2 && s.length <= 30 ? s : null; };
const cleanId = v => { const s = String(v == null ? '' : v).trim(); return /^[a-zA-Z0-9_-]{3,64}$/.test(s) ? s : null; };

function validatePos(raw) {
  if (!raw || typeof raw !== 'object') throw err(400, 'Pozisyon nesnesi gerekli');
  const id = cleanId(raw.id);
  if (!id) throw err(400, 'Geçersiz pozisyon kimliği');
  const symbol = cleanSym(raw.symbol);
  if (!symbol) throw err(400, 'Geçersiz sembol');
  const side = raw.side === 'short' ? 'short' : raw.side === 'long' ? 'long' : null;
  if (!side) throw err(400, 'Geçersiz yön (long/short)');
  const entry = Number(raw.entry);
  if (!Number.isFinite(entry) || entry <= 0) throw err(400, 'Geçersiz giriş fiyatı');
  const margin = Number(raw.margin);
  if (!Number.isFinite(margin) || margin <= 0 || margin > 1e8) throw err(400, 'Geçersiz marjin tutarı');
  const lev = Math.round(Number(raw.leverage));
  const leverage = Number.isFinite(lev) ? Math.min(125, Math.max(1, lev)) : 10;
  const note = String(raw.note == null ? '' : raw.note).slice(0, 140);
  const bot = raw.bot ? String(raw.bot).slice(0, 30) : null;
  const openedAt = Number.isFinite(Number(raw.openedAt)) && Number(raw.openedAt) > 0 ? Math.round(Number(raw.openedAt)) : Date.now();
  return { id, symbol, side, entry, margin: Math.round(margin * 100) / 100, leverage, note, bot, openedAt };
}

function create() {
  let ready = false;
  async function ensure(q) {
    if (!q) throw err(503, 'Pozisyon takibi için veritabanı bağlantısı yok');
    if (ready) return;
    try {
      await q(SQL.create, []);
      await q(SQL.idx, []);
      ready = true;
    } catch (e) { throw err(503, 'Pozisyon tablosu hazırlanamadı: ' + ((e && e.message) || e)); }
  }
  const dbErr = e => (e && e.code && e.code >= 400 && e.code < 600 ? e : err(503, 'Pozisyon veritabanı hatası: ' + ((e && e.message) || e)));

  async function list(q, getLivePrice) {
    await ensure(q);
    try {
      const rows = await q(SQL.list, []);
      const items = [];
      for (const r of rows) {
        try {
          const p = validatePos(typeof r.data === 'string' ? JSON.parse(r.data) : r.data);
          if (typeof getLivePrice === 'function') {
            const lp = getLivePrice(p.symbol);
            if (Number.isFinite(lp)) p.livePx = lp;
          }
          items.push(p);
        } catch { }
      }
      return { items };
    } catch (e) { throw dbErr(e); }
  }

  async function save(body, q) {
    if (!body || typeof body !== 'object') throw err(400, 'Gövde JSON nesnesi olmalı');
    const item = validatePos(body.item || body);
    await ensure(q);
    try {
      const ex = await q(SQL.exists, [item.id]);
      if (!ex.length) {
        const cnt = await q(SQL.count, []);
        if ((Number(cnt[0] && cnt[0].n) || 0) >= MAX_POS) throw err(400, `En fazla ${MAX_POS} açık pozisyon takip edilebilir`);
      }
      await q(SQL.upsert, [item.id, item.symbol, JSON.stringify(item)]);
      return { ok: true, item };
    } catch (e) { throw dbErr(e); }
  }

  async function remove(p, q) {
    await ensure(q);
    const id = cleanId(p.get('id'));
    if (!id) throw err(400, 'Geçersiz pozisyon kimliği');
    try {
      await q(SQL.delOne, [id]);
      return { ok: true, id };
    } catch (e) { throw dbErr(e); }
  }

  return { list, save, remove, validatePos, SQL };
}

module.exports = { create, validatePos, cleanSym, cleanId, SQL, MAX_POS };
