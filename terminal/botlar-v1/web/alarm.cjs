'use strict';
// Terminal fiyat ve alt gösterge (RSI / SRSI / WT / CVD) alarmları — PostgreSQL kalıcılığı (tablo: alarmlar).
// terminal.cjs içinden /api/t/alarm (GET, POST, DELETE) uçları için çağrılır.
// Tüm coinlerin fiyat alarmları mevcut canlı akıştan (ek Binance isteği olmadan), açık olmayan coinlerin
// RSI/SRSI/WT alarmları ise güvenli aralıkla mevcut Binance önbellekli kuyruğundan kontrol edilir.
// Testler: node db/test-alarm.cjs

const IVS = new Set(['5m', '15m', '1h', '4h', '1d', '1w', '1M']);
const DIRS = new Set(['above', 'below']);
const STATUSES = new Set(['active', 'triggered']);
const MAX_ALARMS = 300;
const IND_CHECK_MS = 45e3;

const SQL = {
  create: `CREATE TABLE IF NOT EXISTS alarmlar (
    id      text PRIMARY KEY,
    symbol  text NOT NULL,
    data    jsonb NOT NULL,
    updated timestamptz NOT NULL DEFAULT now()
  )`,
  idx: 'CREATE INDEX IF NOT EXISTS alarmlar_symbol_idx ON alarmlar (symbol)',
  listAll: 'SELECT id, symbol, data FROM alarmlar ORDER BY updated DESC, id DESC',
  listSym: 'SELECT id, symbol, data FROM alarmlar WHERE symbol = $1 ORDER BY updated DESC, id DESC',
  countAll: 'SELECT count(*)::int AS n FROM alarmlar',
  exists: 'SELECT 1 FROM alarmlar WHERE id = $1',
  upsert: `INSERT INTO alarmlar (id, symbol, data, updated)
    VALUES ($1, $2, $3::jsonb, now())
    ON CONFLICT (id) DO UPDATE SET symbol = EXCLUDED.symbol, data = EXCLUDED.data, updated = now()`,
  delOne: 'DELETE FROM alarmlar WHERE id = $1',
  delTriggered: "DELETE FROM alarmlar WHERE data->>'status' = 'triggered'",
  markRead: "UPDATE alarmlar SET data = jsonb_set(data, '{read}', 'true'::jsonb, true), updated = now() WHERE data->>'status' = 'triggered' AND coalesce((data->>'read')::boolean, false) = false",
};

const err = (code, msg) => Object.assign(new Error(msg), { code });
const cleanSym = v => { const s = String(v == null ? '' : v).toUpperCase().replace(/[^A-Z0-9]/g, ''); return s.length >= 2 && s.length <= 30 ? s : null; };
const cleanId = v => { const s = String(v == null ? '' : v).trim(); return /^[a-zA-Z0-9_-]{3,64}$/.test(s) ? s : null; };
const cleanPane = v => { const s = String(v == null || v === '' ? 'price' : v).trim().toLowerCase(); return /^[a-z0-9_-]{1,20}$/.test(s) ? s : 'price'; };

function validateAlarm(raw) {
  if (!raw || typeof raw !== 'object') throw err(400, 'Alarm nesnesi gerekli');
  const id = cleanId(raw.id);
  if (!id) throw err(400, 'Geçersiz alarm kimliği');
  const symbol = cleanSym(raw.symbol);
  if (!symbol) throw err(400, 'Geçersiz sembol');
  const pane = cleanPane(raw.pane);
  const iv = pane !== 'price' ? (IVS.has(raw.iv) ? raw.iv : '15m') : null;
  const dir = DIRS.has(raw.dir) ? raw.dir : null;
  if (!dir) throw err(400, 'Geçersiz alarm yönü (above/below)');
  const target = Number(raw.target);
  if (!Number.isFinite(target)) throw err(400, 'Geçersiz hedef değer');
  const status = STATUSES.has(raw.status) ? raw.status : 'active';
  const note = String(raw.note == null ? '' : raw.note).slice(0, 140);
  const read = raw.read === true;
  const createdAt = Number.isFinite(Number(raw.createdAt)) && Number(raw.createdAt) > 0 ? Math.round(Number(raw.createdAt)) : Date.now();
  const triggeredAt = raw.triggeredAt != null && Number.isFinite(Number(raw.triggeredAt)) ? Math.round(Number(raw.triggeredAt)) : null;
  const triggerVal = raw.triggerVal != null && Number.isFinite(Number(raw.triggerVal)) ? Number(raw.triggerVal) : null;
  return { id, symbol, pane, iv, dir, target, note, status, read, createdAt, triggeredAt, triggerVal };
}

function checkCondition(alarm, value) {
  if (!alarm || alarm.status !== 'active' || !Number.isFinite(value)) return false;
  return alarm.dir === 'above' ? value >= alarm.target : value <= alarm.target;
}

function lastFinite(arr) {
  if (!arr || !arr.length) return NaN;
  for (let i = arr.length - 1; i >= 0; i--) {
    if (Number.isFinite(arr[i])) return arr[i];
  }
  return NaN;
}

function create(opt = {}) {
  const now = opt.now || Date.now;
  let ready = false;
  let indicatorsMod = null;
  const indLastCheck = new Map(); // `${sym}|${iv}` -> ms
  let indBusy = false;

  function getIndicators() {
    if (indicatorsMod !== null) return indicatorsMod;
    try { indicatorsMod = require('./public/terminal-indicators.js'); }
    catch { indicatorsMod = false; }
    return indicatorsMod;
  }

  async function ensure(q) {
    if (!q) throw err(503, 'Alarmlar için veritabanı bağlantısı yok');
    if (ready) return;
    try {
      await q(SQL.create, []);
      await q(SQL.idx, []);
      ready = true;
    } catch (e) {
      throw err(503, 'Alarm tablosu hazırlanamadı: ' + ((e && e.message) || e));
    }
  }
  const dbErr = e => (e && e.code && e.code >= 400 && e.code < 600 ? e : err(503, 'Alarm veritabanı hatası: ' + ((e && e.message) || e)));

  function parseRows(rows) {
    const out = [];
    for (const r of rows || []) {
      try { out.push(validateAlarm(typeof r.data === 'string' ? JSON.parse(r.data) : r.data)); } catch { }
    }
    return out;
  }

  // Tüm coinlerin aktif fiyat alarmlarını mevcut canlı fiyatlardan (ek ağ isteği olmadan) değerlendir
  async function evalPrices(items, getLivePrice, q) {
    if (typeof getLivePrice !== 'function') return items;
    const t = now();
    for (const a of items) {
      if (a.status !== 'active' || a.pane !== 'price') continue;
      const px = getLivePrice(a.symbol);
      if (!Number.isFinite(px)) continue;
      if (checkCondition(a, px)) {
        a.status = 'triggered';
        a.read = false;
        a.triggeredAt = t;
        a.triggerVal = px;
        try { await q(SQL.upsert, [a.id, a.symbol, JSON.stringify(a)]); } catch { }
      }
    }
    return items;
  }

  // Açık olmayan coinlerdeki RSI / SRSI / WT / CVD alarmlarını güvenli aralıkla (45 sn) arka planda kontrol et
  function scheduleIndEval(items, fetchKlines, q) {
    if (indBusy || typeof fetchKlines !== 'function') return;
    const mod = getIndicators();
    if (!mod || !mod.registry) return;
    const t = now();
    const groups = new Map();
    for (const a of items) {
      if (a.status !== 'active' || a.pane === 'price') continue;
      if (!['rsi', 'srsi', 'wt', 'cvd'].includes(a.pane)) continue;
      const key = `${a.symbol}|${a.iv}`;
      if (t - (indLastCheck.get(key) || 0) < IND_CHECK_MS) continue;
      let arr = groups.get(key);
      if (!arr) groups.set(key, arr = []);
      arr.push(a);
    }
    if (!groups.size) return;
    indBusy = true;
    (async () => {
      try {
        for (const [key, list] of groups) {
          indLastCheck.set(key, now());
          const [sym, iv] = key.split('|');
          let candles;
          try { candles = await fetchKlines(sym, iv); } catch { continue; }
          if (!Array.isArray(candles) || candles.length < 30) continue;
          const sess = mod.registry.createSession();
          sess.setCandles(candles, iv);
          for (const a of list) {
            const res = sess.get(a.pane);
            if (!res) continue;
            const val = a.pane === 'cvd' ? lastFinite(res.cvd) : (res.series && res.series[0] ? lastFinite(res.series[0]) : NaN);
            if (checkCondition(a, val)) {
              const updated = { ...a, status: 'triggered', read: false, triggeredAt: now(), triggerVal: val };
              try { await q(SQL.upsert, [updated.id, updated.symbol, JSON.stringify(updated)]); } catch { }
            }
          }
        }
      } finally { indBusy = false; }
    })().catch(() => { indBusy = false; });
  }

  async function list(p, q, hooks = {}) {
    const rawSym = p.get('symbol');
    const sym = rawSym ? cleanSym(rawSym) : null;
    if (rawSym && !sym) throw err(400, 'Geçersiz sembol');
    await ensure(q);
    try {
      const rows = sym ? await q(SQL.listSym, [sym]) : await q(SQL.listAll, []);
      const items = parseRows(rows);
      await evalPrices(items, hooks.getLivePrice, q);
      if (hooks.fetchKlines) scheduleIndEval(items, hooks.fetchKlines, q);
      return { items };
    } catch (e) { throw dbErr(e); }
  }

  async function save(body, q) {
    if (!body || typeof body !== 'object') throw err(400, 'Gövde JSON nesnesi olmalı');
    await ensure(q);
    try {
      if (body.action === 'markAllRead') {
        await q(SQL.markRead, []);
        return { ok: true, action: 'markAllRead' };
      }
      if (body.action === 'clearTriggered') {
        await q(SQL.delTriggered, []);
        return { ok: true, action: 'clearTriggered' };
      }
      const item = validateAlarm(body.item || body);
      const ex = await q(SQL.exists, [item.id]);
      if (!ex.length) {
        const cnt = await q(SQL.countAll, []);
        if ((Number(cnt[0] && cnt[0].n) || 0) >= MAX_ALARMS) {
          throw err(400, `En fazla ${MAX_ALARMS} alarm kaydedilebilir`);
        }
      }
      await q(SQL.upsert, [item.id, item.symbol, JSON.stringify(item)]);
      return { ok: true, item };
    } catch (e) { throw dbErr(e); }
  }

  async function remove(p, q) {
    await ensure(q);
    try {
      if (p.get('triggered') === '1') {
        await q(SQL.delTriggered, []);
        return { ok: true, cleared: true };
      }
      const id = cleanId(p.get('id'));
      if (!id) throw err(400, 'Geçersiz alarm kimliği');
      await q(SQL.delOne, [id]);
      return { ok: true, id };
    } catch (e) { throw dbErr(e); }
  }

  return { list, save, remove, validateAlarm, checkCondition, SQL };
}

module.exports = { create, validateAlarm, checkCondition, cleanSym, cleanId, cleanPane, SQL, MAX_ALARMS };
