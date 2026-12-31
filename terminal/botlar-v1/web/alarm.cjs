'use strict';
// Terminal fiyat ve alt gösterge (RSI / SRSI / WT / CVD) alarmları — PostgreSQL kalıcılığı (tablo: alarmlar).
// terminal.cjs içinden /api/t/alarm (GET, POST, DELETE) uçları için çağrılır.
// Tüm coinlerin fiyat alarmları mevcut canlı akıştan (ek Binance isteği olmadan), açık olmayan coinlerin
// RSI/SRSI/WT alarmları ise güvenli aralıkla mevcut Binance önbellekli kuyruğundan kontrol edilir.
// Testler: node db/test-alarm.cjs

const IVS = new Set(['1m', '5m', '15m', '1h', '4h', '1d', '1w', '1M']);
const IV_MS = { '1m': 60e3, '5m': 300e3, '15m': 900e3, '1h': 3600e3, '4h': 14400e3, '1d': 864e5, '1w': 7 * 864e5, '1M': 30 * 864e5 };
const KINDS = new Set(['level', 'line', 'wt_cross', 'overlay']);
const OVERLAYS = new Set(['t3', 't3_fibo', 'pmax_ma', 'pmax_atr']);
const DIRS = new Set(['above', 'below', 'cross_up', 'cross_down']);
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
  delByDrawing: "DELETE FROM alarmlar WHERE data->>'drawingId' = $1",
  delTriggered: "DELETE FROM alarmlar WHERE data->>'status' = 'triggered'",
  markRead: "UPDATE alarmlar SET data = jsonb_set(data, '{read}', 'true'::jsonb, true), updated = now() WHERE data->>'status' = 'triggered' AND coalesce((data->>'read')::boolean, false) = false",
};

const err = (code, msg) => Object.assign(new Error(msg), { code });
const cleanSym = v => { const s = String(v == null ? '' : v).toUpperCase().replace(/[^A-Z0-9]/g, ''); return s.length >= 2 && s.length <= 30 ? s : null; };
const cleanId = v => { const s = String(v == null ? '' : v).trim(); return /^[a-zA-Z0-9_-]{3,64}$/.test(s) ? s : null; };
const cleanPane = v => { const s = String(v == null || v === '' ? 'price' : v).trim().toLowerCase(); return /^[a-z0-9_-]{1,20}$/.test(s) ? s : 'price'; };

// İki noktalı trend çizgisinin t anındaki doğrusal değeri (zaman ekseninde ileri/geri ekstrapolasyon)
function lineValueAt(points, atMs) {
  if (!Array.isArray(points) || points.length !== 2 || !Number.isFinite(atMs)) return NaN;
  const [a, b] = points;
  if (!a || !b || !Number.isFinite(a.t) || !Number.isFinite(a.p) || !Number.isFinite(b.t) || !Number.isFinite(b.p)) return NaN;
  const dt = b.t - a.t;
  if (dt === 0) return b.p;
  return a.p + (b.p - a.p) * (atMs - a.t) / dt;
}

function validateAlarm(raw) {
  if (!raw || typeof raw !== 'object') throw err(400, 'Alarm nesnesi gerekli');
  const id = cleanId(raw.id);
  if (!id) throw err(400, 'Geçersiz alarm kimliği');
  const symbol = cleanSym(raw.symbol);
  if (!symbol) throw err(400, 'Geçersiz sembol');
  const kind = KINDS.has(raw.kind) ? raw.kind : 'level';
  const pane = kind === 'wt_cross' ? 'wt' : kind === 'overlay' ? 'price' : cleanPane(raw.pane);
  const iv = (pane !== 'price' || kind === 'overlay') ? (IVS.has(raw.iv) ? raw.iv : '15m') : null;
  const overlay = kind === 'overlay' ? (OVERLAYS.has(raw.overlay) ? raw.overlay : null) : null;
  if (kind === 'overlay' && !overlay) throw err(400, 'Geçersiz dinamik çizgi türü');
  const dir = DIRS.has(raw.dir) ? raw.dir : null;
  if (!dir) throw err(400, 'Geçersiz alarm yönü');
  if (kind === 'wt_cross' && dir !== 'cross_up' && dir !== 'cross_down') throw err(400, 'WT Cross yönü cross_up veya cross_down olmalı');
  if (kind !== 'wt_cross' && dir !== 'above' && dir !== 'below') throw err(400, 'Seviye/çizgi yönü above veya below olmalı');

  let points = null;
  let drawingId = null;
  let target = kind === 'wt_cross' ? 0 : Number(raw.target);
  if (kind === 'line') {
    if (!Array.isArray(raw.points) || raw.points.length !== 2) throw err(400, 'Trend çizgisi alarmı için 2 nokta gerekli');
    points = raw.points.map(pt => {
      const t = Number(pt && pt.t), p = Number(pt && pt.p);
      if (!Number.isFinite(t) || t <= 0 || !Number.isFinite(p)) throw err(400, 'Geçersiz çizgi koordinatı');
      return { t: Math.round(t), p };
    });
    drawingId = raw.drawingId ? cleanId(raw.drawingId) : null;
    if (!Number.isFinite(target)) target = lineValueAt(points, Date.now());
  }
  if (!Number.isFinite(target)) throw err(400, 'Geçersiz hedef değer');

  const status = STATUSES.has(raw.status) ? raw.status : 'active';
  const note = String(raw.note == null ? '' : raw.note).slice(0, 140);
  const read = raw.read === true;
  const createdAt = Number.isFinite(Number(raw.createdAt)) && Number(raw.createdAt) > 0 ? Math.round(Number(raw.createdAt)) : Date.now();
  const triggeredAt = raw.triggeredAt != null && Number.isFinite(Number(raw.triggeredAt)) ? Math.round(Number(raw.triggeredAt)) : null;
  const triggerVal = raw.triggerVal != null && Number.isFinite(Number(raw.triggerVal)) ? Number(raw.triggerVal) : null;
  const skipBarT = raw.skipBarT != null && Number.isFinite(Number(raw.skipBarT)) ? Math.round(Number(raw.skipBarT)) : 0;
  return { id, symbol, kind, pane, iv, overlay, dir, target, points, drawingId, skipBarT, note, status, read, createdAt, triggeredAt, triggerVal };
}

function checkCondition(alarm, value, atMs) {
  if (!alarm || alarm.status !== 'active' || !Number.isFinite(value)) return false;
  if (alarm.kind === 'wt_cross' || alarm.kind === 'overlay') return false;
  const thr = alarm.kind === 'line' ? lineValueAt(alarm.points, Number.isFinite(atMs) ? atMs : Date.now()) : alarm.target;
  if (!Number.isFinite(thr)) return false;
  return alarm.dir === 'above' ? value >= thr : value <= thr;
}

function checkOverlay(alarm, price, liveLineVal) {
  if (!alarm || alarm.status !== 'active' || alarm.kind !== 'overlay') return false;
  if (!Number.isFinite(price) || !Number.isFinite(liveLineVal)) return false;
  return alarm.dir === 'above' ? price >= liveLineVal : price <= liveLineVal;
}

function computeOverlayLast(mod, overlay, candles, livePx) {
  if (!mod || !Array.isArray(candles) || candles.length < 15) return NaN;
  let rows = candles;
  if (Number.isFinite(livePx) && livePx > 0) {
    const last = candles[candles.length - 1];
    if (Array.isArray(last) && last.length >= 5 && last[4] !== livePx) {
      rows = candles.slice();
      const copy = last.slice();
      copy[4] = livePx;
      if (livePx > copy[2]) copy[2] = livePx;
      if (livePx < copy[3]) copy[3] = livePx;
      rows[rows.length - 1] = copy;
    }
  }
  if (overlay === 't3' || overlay === 't3_fibo') {
    if (typeof mod.computeTillsonT3 !== 'function') return NaN;
    const r = mod.computeTillsonT3(rows, Object.assign({}, mod.T3_DEFAULTS, { fibo: overlay === 't3_fibo' }));
    return lastFinite(overlay === 't3_fibo' ? (r && r.fibo) : (r && r.t3));
  }
  if (overlay === 'pmax_ma' || overlay === 'pmax_atr') {
    if (typeof mod.computePMax !== 'function') return NaN;
    const r = mod.computePMax(rows, mod.PMAX_DEFAULTS);
    return lastFinite(overlay === 'pmax_ma' ? (r && r.mavg) : (r && r.pmax));
  }
  return NaN;
}

// WT Cross kontrolü: son mumda (veya yeni kapanan bir önceki mumda) istenen yönde kesişim var mı?
function checkWtCross(alarm, candles, wtResult) {
  if (!alarm || alarm.status !== 'active' || alarm.kind !== 'wt_cross') return null;
  if (!Array.isArray(candles) || candles.length < 2 || !wtResult || !wtResult.marks || !wtResult.series) return null;
  const want = alarm.dir === 'cross_up' ? 1 : -1;
  const n = candles.length;
  const ivMs = IV_MS[alarm.iv] || 900e3;
  const skip = Number(alarm.skipBarT) || 0;
  const wt1 = wtResult.series[0];
  for (const idx of [n - 1, n - 2]) {
    if (idx < 0) continue;
    const barT = Number(candles[idx][0]);
    if (!Number.isFinite(barT) || barT <= skip) continue;
    if (idx === n - 2 && barT < alarm.createdAt - ivMs) continue;
    if (wtResult.marks[idx] === want) {
      const val = Number.isFinite(wt1 && wt1[idx]) ? wt1[idx] : 0;
      return { hit: true, val, barT };
    }
  }
  return null;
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

  // Tüm coinlerin aktif fiyat alarmlarını (yatay + trend çizgisi) mevcut canlı fiyatlardan (ek ağ isteği olmadan) değerlendir
  async function evalPrices(items, getLivePrice, q) {
    if (typeof getLivePrice !== 'function') return items;
    const t = now();
    for (const a of items) {
      if (a.status !== 'active' || a.pane !== 'price' || a.kind === 'overlay') continue;
      const px = getLivePrice(a.symbol);
      if (!Number.isFinite(px)) continue;
      if (checkCondition(a, px, t)) {
        if (a.kind === 'line') {
          const lv = lineValueAt(a.points, t);
          if (Number.isFinite(lv)) a.target = lv;
        }
        a.status = 'triggered';
        a.read = false;
        a.triggeredAt = t;
        a.triggerVal = px;
        try { await q(SQL.upsert, [a.id, a.symbol, JSON.stringify(a)]); } catch { }
      }
    }
    return items;
  }

  // Açık olmayan coinlerdeki RSI / SRSI / WT / WT Cross / CVD ve dinamik Tillson/PMax alarmlarını güvenli aralıkla (45 sn) arka planda kontrol et
  function scheduleIndEval(items, fetchKlines, q, getLivePrice) {
    if (indBusy || typeof fetchKlines !== 'function') return;
    const mod = getIndicators();
    if (!mod || !mod.registry) return;
    const t = now();
    const groups = new Map();
    for (const a of items) {
      if (a.status !== 'active') continue;
      const isOverlay = a.kind === 'overlay';
      if (!isOverlay && (a.pane === 'price' || !['rsi', 'srsi', 'wt', 'cvd'].includes(a.pane))) continue;
      if (!a.iv) continue;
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
          const needSession = list.some(a => a.kind !== 'overlay');
          let sess = null;
          if (needSession) {
            sess = mod.registry.createSession();
            sess.setCandles(candles, iv);
          }
          const livePx = typeof getLivePrice === 'function' ? getLivePrice(sym) : NaN;
          const at = now();
          for (const a of list) {
            if (a.kind === 'overlay') {
              const lineVal = computeOverlayLast(mod, a.overlay, candles, livePx);
              const px = Number.isFinite(livePx) ? livePx : Number(candles[candles.length - 1][4]);
              if (!Number.isFinite(lineVal) || !Number.isFinite(px)) continue;
              if (checkOverlay(a, px, lineVal)) {
                const still = await q(SQL.exists, [a.id]);
                if (!still.length) continue;
                const updated = { ...a, target: lineVal, status: 'triggered', read: false, triggeredAt: at, triggerVal: px };
                try { await q(SQL.upsert, [updated.id, updated.symbol, JSON.stringify(updated)]); } catch { }
              } else if (Math.abs(lineVal - a.target) / Math.max(Math.abs(a.target), 1e-12) > 1e-5) {
                const still = await q(SQL.exists, [a.id]);
                if (!still.length) continue;
                const updated = { ...a, target: lineVal };
                try { await q(SQL.upsert, [updated.id, updated.symbol, JSON.stringify(updated)]); } catch { }
              }
              continue;
            }
            const res = sess && sess.get(a.pane);
            if (!res) continue;
            if (a.kind === 'wt_cross') {
              const hit = checkWtCross(a, candles, res);
              if (hit) {
                const updated = { ...a, status: 'triggered', read: false, triggeredAt: at, triggerVal: hit.val, skipBarT: hit.barT };
                try { await q(SQL.upsert, [updated.id, updated.symbol, JSON.stringify(updated)]); } catch { }
              }
              continue;
            }
            const val = a.pane === 'cvd' ? lastFinite(res.cvd) : (res.series && res.series[0] ? lastFinite(res.series[0]) : NaN);
            if (checkCondition(a, val, at)) {
              const target = a.kind === 'line' ? lineValueAt(a.points, at) : a.target;
              const updated = { ...a, target: Number.isFinite(target) ? target : a.target, status: 'triggered', read: false, triggeredAt: at, triggerVal: val };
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
      if (hooks.fetchKlines) scheduleIndEval(items, hooks.fetchKlines, q, hooks.getLivePrice);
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
      const did = p.get('drawingId') ? cleanId(p.get('drawingId')) : null;
      if (did) {
        await q(SQL.delByDrawing, [did]);
        return { ok: true, drawingId: did };
      }
      const id = cleanId(p.get('id'));
      if (!id) throw err(400, 'Geçersiz alarm kimliği');
      await q(SQL.delOne, [id]);
      return { ok: true, id };
    } catch (e) { throw dbErr(e); }
  }

  return { list, save, remove, validateAlarm, lineValueAt, checkCondition, checkOverlay, computeOverlayLast, checkWtCross, SQL };
}

module.exports = { create, validateAlarm, lineValueAt, checkCondition, checkOverlay, computeOverlayLast, checkWtCross, cleanSym, cleanId, cleanPane, SQL, MAX_ALARMS };
