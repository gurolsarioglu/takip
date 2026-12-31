'use strict';
// Botlar Terminal — saf alarm motoru (DOM bağımsız).
// Yatay seviye ('level'), eğik trend çizgisi kırılımı ('line'), WT Cross ('wt_cross') ve
// dinamik indikatör çizgisi ('overlay': Tillson T3 / T3 Fibo / PMax MAvg / PMax ATR) alarmlarını destekler.
// Tarayıcıda terminal.html yükler (globalThis.TerminalAlarms); Node testleri require ile çalıştırır.
(function () {
  const IVS = new Set(['1m', '5m', '15m', '1h', '4h', '1d', '1w', '1M']);
  const IV_MS = { '1m': 60e3, '5m': 300e3, '15m': 900e3, '1h': 3600e3, '4h': 14400e3, '1d': 864e5, '1w': 7 * 864e5, '1M': 30 * 864e5 };
  const KINDS = new Set(['level', 'line', 'wt_cross', 'overlay']);
  const OVERLAYS = new Set(['t3', 't3_fibo', 'pmax_ma', 'pmax_atr']);
  const OVERLAY_LABELS = {
    t3: 'Tillson T3',
    t3_fibo: 'T3 Fibo',
    pmax_ma: 'PMax (MAvg)',
    pmax_atr: 'PMax (ATR)',
  };
  const OVERLAY_SHORT = {
    t3: 'T3',
    t3_fibo: 'T3 Fibo',
    pmax_ma: 'MAvg',
    pmax_atr: 'PMax',
  };
  const PANE_LABELS = { price: 'Fiyat', rsi: 'RSI', srsi: 'SRSI', wt: 'WT', cvd: 'CVD', me: 'ME', fr: 'FR', oi: 'OI', tp: 'TP' };
  const IV_LABELS = { '1m': '1dk', '5m': '5dk', '15m': '15dk', '1h': '1s', '4h': '4s', '1d': '1g', '1w': '1h', '1M': '1ay' };

  function genId() {
    return 'a_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function cleanSym(v) {
    const s = String(v == null ? '' : v).toUpperCase().replace(/[^A-Z0-9]/g, '');
    return s.length >= 2 && s.length <= 30 ? s : null;
  }

  function cleanId(v) {
    const s = String(v == null ? '' : v).trim();
    return /^[a-zA-Z0-9_-]{3,64}$/.test(s) ? s : null;
  }

  function cleanPane(v) {
    const s = String(v == null || v === '' ? 'price' : v).trim().toLowerCase();
    return /^[a-z0-9_-]{1,20}$/.test(s) ? s : 'price';
  }

  function fmtPx(p) {
    if (p == null || !Number.isFinite(p)) return '—';
    if (p === 0) return '0';
    const a = Math.abs(p);
    let s = a >= 1e-7 ? p.toPrecision(a >= 1e5 ? 7 : 6) : p.toFixed(12);
    if (/e/i.test(s)) s = p.toFixed(12);
    if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
    return s;
  }

  function fmtVal(pane, v) {
    if (v == null || !Number.isFinite(v)) return '—';
    if (!pane || pane === 'price') return fmtPx(v);
    if (pane === 'fr') return v.toFixed(4) + '%';
    if (pane === 'me' || pane === 'tp') return v.toFixed(1) + '%';
    return Number(v).toFixed(1);
  }

  function paneLabel(pane) {
    return PANE_LABELS[cleanPane(pane)] || String(pane || '').toUpperCase();
  }

  function ivLabel(iv) {
    return IV_LABELS[iv] || iv || '';
  }

  function overlayLabel(overlay) {
    return OVERLAY_LABELS[overlay] || String(overlay || '').toUpperCase();
  }

  function overlayShort(overlay) {
    return OVERLAY_SHORT[overlay] || overlayLabel(overlay);
  }

  // İki noktalı trend çizgisinin t anındaki doğrusal değeri
  function lineValueAt(points, atMs) {
    if (!Array.isArray(points) || points.length !== 2 || !Number.isFinite(atMs)) return NaN;
    const [a, b] = points;
    if (!a || !b || !Number.isFinite(a.t) || !Number.isFinite(a.p) || !Number.isFinite(b.t) || !Number.isFinite(b.p)) return NaN;
    const dt = b.t - a.t;
    if (dt === 0) return b.p;
    return a.p + (b.p - a.p) * (atMs - a.t) / dt;
  }

  function normalizeAlarm(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const symbol = cleanSym(raw.symbol);
    if (!symbol) return null;
    const kind = KINDS.has(raw.kind) ? raw.kind : 'level';
    const pane = kind === 'wt_cross' ? 'wt' : kind === 'overlay' ? 'price' : cleanPane(raw.pane);
    const iv = (pane !== 'price' || kind === 'overlay') ? (IVS.has(raw.iv) ? raw.iv : '15m') : null;
    const overlay = kind === 'overlay' ? (OVERLAYS.has(raw.overlay) ? raw.overlay : null) : null;
    if (kind === 'overlay' && !overlay) return null;
    const dir = raw.dir;
    if (kind === 'wt_cross' && dir !== 'cross_up' && dir !== 'cross_down') return null;
    if (kind !== 'wt_cross' && dir !== 'above' && dir !== 'below') return null;

    let points = null;
    let drawingId = null;
    let target = kind === 'wt_cross' ? 0 : Number(raw.target);
    if (kind === 'line') {
      if (!Array.isArray(raw.points) || raw.points.length !== 2) return null;
      points = [];
      for (const pt of raw.points) {
        const t = Number(pt && pt.t), p = Number(pt && pt.p);
        if (!Number.isFinite(t) || t <= 0 || !Number.isFinite(p)) return null;
        points.push({ t: Math.round(t), p });
      }
      drawingId = raw.drawingId ? cleanId(raw.drawingId) : null;
      if (!Number.isFinite(target)) target = lineValueAt(points, Date.now());
    }
    if (!Number.isFinite(target)) return null;

    const id = cleanId(raw.id) || genId();
    const status = raw.status === 'triggered' ? 'triggered' : 'active';
    const skipBarT = raw.skipBarT != null && Number.isFinite(Number(raw.skipBarT)) ? Math.round(Number(raw.skipBarT)) : 0;
    return {
      id,
      symbol,
      kind,
      pane,
      iv,
      overlay,
      dir,
      target,
      points,
      drawingId,
      skipBarT,
      note: String(raw.note == null ? '' : raw.note).slice(0, 140),
      status,
      read: raw.read === true,
      createdAt: Number.isFinite(Number(raw.createdAt)) && Number(raw.createdAt) > 0 ? Math.round(Number(raw.createdAt)) : Date.now(),
      triggeredAt: raw.triggeredAt != null && Number.isFinite(Number(raw.triggeredAt)) ? Math.round(Number(raw.triggeredAt)) : null,
      triggerVal: raw.triggerVal != null && Number.isFinite(Number(raw.triggerVal)) ? Number(raw.triggerVal) : null,
    };
  }

  function createAlarm({ symbol, pane = 'price', iv = null, target, currentVal = NaN, dir = null, note = '' }) {
    const t = Number(target);
    if (!Number.isFinite(t)) return null;
    const autoDir = dir === 'above' || dir === 'below'
      ? dir
      : (Number.isFinite(currentVal) ? (t >= currentVal ? 'above' : 'below') : 'above');
    return normalizeAlarm({
      id: genId(),
      symbol,
      kind: 'level',
      pane,
      iv: cleanPane(pane) !== 'price' ? (iv || '15m') : null,
      dir: autoDir,
      target: t,
      note,
      status: 'active',
      read: false,
      createdAt: Date.now(),
    });
  }

  function createLineAlarm({ symbol, pane = 'price', iv = null, drawingId = null, points, currentVal = NaN, atMs = Date.now(), dir = null, note = '' }) {
    const curTarget = lineValueAt(points, atMs);
    if (!Number.isFinite(curTarget)) return null;
    const autoDir = dir === 'above' || dir === 'below'
      ? dir
      : (Number.isFinite(currentVal) ? (curTarget >= currentVal ? 'above' : 'below') : 'above');
    return normalizeAlarm({
      id: genId(),
      symbol,
      kind: 'line',
      pane,
      iv: cleanPane(pane) !== 'price' ? (iv || '15m') : null,
      drawingId,
      points,
      dir: autoDir,
      target: curTarget,
      note,
      status: 'active',
      read: false,
      createdAt: atMs,
    });
  }

  function createWtCrossAlarm({ symbol, iv = '15m', dir = 'cross_up', skipBarT = 0, note = '' }) {
    return normalizeAlarm({
      id: genId(),
      symbol,
      kind: 'wt_cross',
      pane: 'wt',
      iv,
      dir: dir === 'cross_down' ? 'cross_down' : 'cross_up',
      target: 0,
      skipBarT,
      note,
      status: 'active',
      read: false,
      createdAt: Date.now(),
    });
  }

  function createOverlayAlarm({ symbol, iv = '15m', overlay, target, currentVal = NaN, dir = null, note = '' }) {
    const t = Number(target);
    if (!OVERLAYS.has(overlay) || !Number.isFinite(t)) return null;
    const autoDir = dir === 'above' || dir === 'below'
      ? dir
      : (Number.isFinite(currentVal) ? (t >= currentVal ? 'above' : 'below') : 'above');
    return normalizeAlarm({
      id: genId(),
      symbol,
      kind: 'overlay',
      pane: 'price',
      iv: IVS.has(iv) ? iv : '15m',
      overlay,
      dir: autoDir,
      target: t,
      note,
      status: 'active',
      read: false,
      createdAt: Date.now(),
    });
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

  function describeAlarm(a, atMs) {
    if (!a) return { where: '', cond: '', up: true };
    if (a.kind === 'wt_cross') {
      const up = a.dir === 'cross_up';
      return {
        where: `${ivLabel(a.iv)} WT Cross`,
        cond: up ? '▲ Yukarı Kesişim' : '▼ Aşağı Kesişim',
        up,
      };
    }
    if (a.kind === 'overlay') {
      const sym = a.dir === 'above' ? '≥' : '≤';
      return {
        where: `${ivLabel(a.iv)} ${overlayLabel(a.overlay)}`,
        cond: `${sym} ${fmtPx(a.target)}`,
        up: a.dir === 'above',
        dynamic: true,
      };
    }
    const baseWhere = a.pane === 'price' ? 'Fiyat' : `${ivLabel(a.iv)} ${paneLabel(a.pane)}`;
    const where = a.kind === 'line' ? `Trend · ${baseWhere}` : baseWhere;
    const val = a.kind === 'line' && a.status === 'active'
      ? lineValueAt(a.points, Number.isFinite(atMs) ? atMs : Date.now())
      : a.target;
    const sym = a.dir === 'above' ? '≥' : '≤';
    return {
      where,
      cond: `${sym} ${fmtVal(a.pane, Number.isFinite(val) ? val : a.target)}`,
      up: a.dir === 'above',
    };
  }

  // ---------- Bölme (pane) geometrisi ----------
  function paneGeo(g, paneKey) {
    if (!g) return null;
    const key = cleanPane(paneKey);
    if (key === 'price') {
      return { L: g.L, barW: g.barW, plotW: g.plotW, top1: g.top1, bot1: g.bot1, lo: g.lo, hi: g.hi, clipTop: 0, clipBot: g.bot1 + 3, pane: 'price', fmt: null };
    }
    const q = Array.isArray(g.panes) ? g.panes.find(x => x && x.key === key) : null;
    if (!q) return null;
    return { L: g.L, barW: g.barW, plotW: g.plotW, top1: q.a, bot1: q.b, lo: q.lo, hi: q.hi, clipTop: q.pt, clipBot: q.yb, pane: q.key, fmt: q.fmt || null };
  }

  function paneAtY(g, y) {
    if (!g || !Number.isFinite(y)) return null;
    if (y >= 0 && y <= g.bot1 + 3) return 'price';
    if (Array.isArray(g.panes)) {
      for (const q of g.panes) if (q && q.key && y >= q.pt && y <= q.yb) return q.key;
    }
    return null;
  }

  function valToY(pg, v) {
    if (!pg || pg.hi === pg.lo) return NaN;
    return pg.top1 + (pg.hi - v) / (pg.hi - pg.lo) * (pg.bot1 - pg.top1);
  }

  function yToVal(pg, y) {
    if (!pg || pg.bot1 === pg.top1) return NaN;
    return pg.hi - (y - pg.top1) / (pg.bot1 - pg.top1) * (pg.hi - pg.lo);
  }

  function timeToX(candles, ivMs, pg, t) {
    const n = candles ? candles.length : 0;
    if (!n || !Number.isFinite(t) || !pg || !pg.barW) return NaN;
    const step = ivMs > 0 ? ivMs : 60e3;
    let idx;
    if (t <= candles[0][0]) idx = (t - candles[0][0]) / step;
    else if (t >= candles[n - 1][0]) idx = (n - 1) + (t - candles[n - 1][0]) / step;
    else {
      let lo = 0, hi = n - 1;
      while (lo <= hi) { const m = (lo + hi) >> 1; if (candles[m][0] <= t) lo = m + 1; else hi = m - 1; }
      const i = Math.max(0, Math.min(n - 2, hi));
      const span = candles[i + 1][0] - candles[i][0];
      idx = span > 0 ? i + (t - candles[i][0]) / span : i;
    }
    return (idx - pg.L + 0.5) * pg.barW;
  }

  function matchesChart(alarm, symbol, chartIv) {
    if (!alarm || alarm.status !== 'active') return false;
    if (alarm.symbol !== symbol) return false;
    if (alarm.kind === 'overlay') return !alarm.iv || !chartIv || alarm.iv === chartIv;
    if (alarm.pane === 'price') return true;
    return !alarm.iv || !chartIv || alarm.iv === chartIv;
  }

  function hitTest(items, symbol, chartIv, g, mx, my) {
    if (!g || !Array.isArray(items) || !items.length) return null;
    if (mx < 0 || mx > g.plotW || my < 0) return null;
    const hitPane = paneAtY(g, my);
    if (!hitPane) return null;
    for (let i = items.length - 1; i >= 0; i--) {
      const a = items[i];
      if (a.kind !== 'level') continue;
      if (!matchesChart(a, symbol, chartIv) || a.pane !== hitPane) continue;
      const pg = paneGeo(g, a.pane);
      if (!pg) continue;
      const y = valToY(pg, a.target);
      if (Number.isFinite(y) && Math.abs(my - y) <= 6) {
        return { alarm: a, pane: a.pane, pg };
      }
    }
    return null;
  }

  // ---------- Canvas çizimi ----------
  function drawAxisTag(ctx, pg, y, txtVal, col) {
    if (!Number.isFinite(y) || y < pg.clipTop - 10 || y > pg.clipBot + 10) return;
    ctx.save();
    ctx.font = '600 11px "Cascadia Mono",Consolas,monospace';
    const aw = ctx.measureText(txtVal).width + 8;
    const ay = Math.max(pg.clipTop + 8, Math.min(pg.clipBot - 8, y));
    ctx.fillStyle = col;
    ctx.fillRect(Math.round(pg.plotW + 1), Math.round(ay - 8), Math.ceil(aw), 16);
    ctx.fillStyle = '#120b00';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(txtVal, pg.plotW + 5, ay);
    ctx.restore();
  }

  function drawLine(ctx, pg, target, dir, isPreview, labelPrefix) {
    const y = valToY(pg, target);
    if (!Number.isFinite(y) || y < pg.clipTop - 10 || y > pg.clipBot + 10) return;
    const ry = Math.round(y) + 0.5;
    const col = dir === 'above' ? '#f59e0b' : '#fb7185';
    const bg = dir === 'above' ? 'rgba(66, 38, 6, 0.92)' : 'rgba(68, 15, 28, 0.92)';
    const sym = dir === 'above' ? '≥' : '≤';
    const txtVal = fmtVal(pg.pane, target);
    const pill = `${labelPrefix || '🔔'} ${sym} ${txtVal}`;

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, pg.clipTop, pg.plotW, Math.max(1, pg.clipBot - pg.clipTop));
    ctx.clip();
    if (isPreview) ctx.globalAlpha = 0.78;
    ctx.strokeStyle = col;
    ctx.lineWidth = isPreview ? 1.2 : 1.5;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(0, ry);
    ctx.lineTo(pg.plotW, ry);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.font = '600 10.5px "Cascadia Mono",Consolas,monospace';
    const tw = ctx.measureText(pill).width + 12, th = 16;
    const px = Math.max(4, pg.plotW - tw - 6);
    const py = Math.max(pg.clipTop + 2, Math.min(pg.clipBot - th - 2, ry - th / 2));
    ctx.fillStyle = bg;
    ctx.strokeStyle = col;
    ctx.lineWidth = 1;
    ctx.fillRect(px, py, tw, th);
    ctx.strokeRect(px + 0.5, py + 0.5, tw - 1, th - 1);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(pill, px + 6, py + th / 2);
    ctx.restore();

    drawAxisTag(ctx, pg, y, txtVal, col);
  }

  function drawTrendAlarm(ctx, pg, a, candles, ivMs, atMs) {
    const liveVal = lineValueAt(a.points, atMs);
    if (!Number.isFinite(liveVal)) return;
    const col = a.dir === 'above' ? '#f59e0b' : '#fb7185';
    const bg = a.dir === 'above' ? 'rgba(66, 38, 6, 0.92)' : 'rgba(68, 15, 28, 0.92)';
    const yNow = valToY(pg, liveVal);
    const xNow = timeToX(candles, ivMs, pg, atMs);
    const pEnd = a.points[0].t <= a.points[1].t ? a.points[1] : a.points[0];
    const xEnd = timeToX(candles, ivMs, pg, pEnd.t);
    const yEnd = valToY(pg, pEnd.p);
    const txtVal = fmtVal(pg.pane, liveVal);
    const sym = a.dir === 'above' ? '≥' : '≤';
    const pill = `🔔 ${sym} ${txtVal}`;

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, pg.clipTop, pg.plotW, Math.max(1, pg.clipBot - pg.clipTop));
    ctx.clip();

    // Trend çizgisinin son noktasından şimdiki zamana kadar ince kesikli uzantı ışını
    if (Number.isFinite(xEnd) && Number.isFinite(yEnd) && Number.isFinite(xNow) && Number.isFinite(yNow)) {
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.2;
      ctx.globalAlpha = 0.72;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(xEnd, yEnd);
      ctx.lineTo(xNow, yNow);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }

    if (Number.isFinite(yNow) && yNow >= pg.clipTop - 8 && yNow <= pg.clipBot + 8) {
      ctx.font = '600 10.5px "Cascadia Mono",Consolas,monospace';
      const tw = ctx.measureText(pill).width + 12, th = 16;
      const anchorX = Number.isFinite(xNow) ? Math.min(pg.plotW - tw - 6, Math.max(4, xNow - tw / 2)) : pg.plotW - tw - 6;
      const py = Math.max(pg.clipTop + 2, Math.min(pg.clipBot - th - 2, yNow - th - 4));
      ctx.fillStyle = bg;
      ctx.strokeStyle = col;
      ctx.lineWidth = 1;
      ctx.fillRect(anchorX, py, tw, th);
      ctx.strokeRect(anchorX + 0.5, py + 0.5, tw - 1, th - 1);
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(pill, anchorX + 6, py + th / 2);
    }
    ctx.restore();

    drawAxisTag(ctx, pg, yNow, txtVal, col);
  }

  function drawWtCrossBadges(ctx, pg, list) {
    if (!list.length) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, pg.clipTop, pg.plotW, Math.max(1, pg.clipBot - pg.clipTop));
    ctx.clip();
    ctx.font = '600 10.5px "Cascadia Mono",Consolas,monospace';
    let rx = pg.plotW - 6;
    const py = pg.clipTop + 2, th = 16;
    for (const a of list) {
      const up = a.dir === 'cross_up';
      const col = up ? '#73d5a5' : '#ff8990';
      const bg = up ? 'rgba(12, 42, 32, 0.92)' : 'rgba(54, 14, 22, 0.92)';
      const pill = up ? '🔔 WT Cross ▲' : '🔔 WT Cross ▼';
      const tw = ctx.measureText(pill).width + 12;
      const px = rx - tw;
      if (px < 4) break;
      ctx.fillStyle = bg;
      ctx.strokeStyle = col;
      ctx.lineWidth = 1;
      ctx.fillRect(px, py, tw, th);
      ctx.strokeRect(px + 0.5, py + 0.5, tw - 1, th - 1);
      ctx.fillStyle = col;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(pill, px + 6, py + th / 2);
      rx = px - 5;
    }
    ctx.restore();
  }

  function drawOverlayAlarm(ctx, pg, a, liveVal, opt, usedPillY) {
    const val = Number.isFinite(liveVal) ? liveVal : a.target;
    const y = valToY(pg, val);
    if (!Number.isFinite(y) || y < pg.clipTop - 10 || y > pg.clipBot + 10) return;
    const ry = Math.round(y) + 0.5;
    const col = a.dir === 'above' ? '#f59e0b' : '#fb7185';
    const bg = a.dir === 'above' ? 'rgba(66, 38, 6, 0.92)' : 'rgba(68, 15, 28, 0.92)';
    const sym = a.dir === 'above' ? '≥' : '≤';
    const txtVal = fmtPx(val);
    const pill = `🔔 ${overlayShort(a.overlay)} ${sym} ${txtVal}`;

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, pg.clipTop, pg.plotW, Math.max(1, pg.clipBot - pg.clipTop));
    ctx.clip();
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.25;
    ctx.globalAlpha = 0.78;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(0, ry);
    ctx.lineTo(pg.plotW, ry);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;

    // Son mum ucunda çizgiye bağlı halka vurgusu
    const candles = opt && opt.candles;
    if (candles && candles.length && pg.barW) {
      const xLast = (candles.length - 1 - pg.L + 0.5) * pg.barW;
      if (Number.isFinite(xLast) && xLast >= 0 && xLast <= pg.plotW) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(xLast, ry, 3.6, 0, 6.2832);
        ctx.fill();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }

    ctx.font = '600 10.5px "Cascadia Mono",Consolas,monospace';
    const tw = ctx.measureText(pill).width + 12, th = 16;
    const px = Math.max(4, pg.plotW - tw - 6);
    let py = Math.max(pg.clipTop + 2, Math.min(pg.clipBot - th - 2, ry - th / 2));
    if (Array.isArray(usedPillY)) {
      const hits = topY => usedPillY.some(u => Math.abs(topY - u) < th + 2);
      if (hits(py)) {
        for (let off = th + 2; off <= (pg.clipBot - pg.clipTop); off += th + 2) {
          if (py - off >= pg.clipTop + 2 && !hits(py - off)) { py -= off; break; }
          if (py + off <= pg.clipBot - th - 2 && !hits(py + off)) { py += off; break; }
        }
      }
      usedPillY.push(py);
    }
    ctx.fillStyle = bg;
    ctx.strokeStyle = col;
    ctx.lineWidth = 1;
    ctx.fillRect(px, py, tw, th);
    ctx.strokeRect(px + 0.5, py + 0.5, tw - 1, th - 1);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(pill, px + 6, py + th / 2);
    ctx.restore();

    const hasBadge = opt && typeof opt.hasOverlayBadge === 'function' && opt.hasOverlayBadge(a.overlay);
    if (!hasBadge) drawAxisTag(ctx, pg, y, txtVal, col);
  }

  function drawAll(ctx, items, symbol, chartIv, g, opt = {}) {
    if (!ctx || !g) return;
    const list = Array.isArray(items) ? items : [];
    const atMs = Number.isFinite(opt.nowMs) ? opt.nowMs : Date.now();
    const ivMs = IV_MS[chartIv] || 300e3;
    const wtBadges = [];
    const usedOvY = [];

    for (const a of list) {
      if (!matchesChart(a, symbol, chartIv)) continue;
      const pg = paneGeo(g, a.pane);
      if (!pg) continue;
      if (a.kind === 'wt_cross') { wtBadges.push(a); continue; }
      if (a.kind === 'overlay') {
        const lv = typeof opt.getOverlayValue === 'function' ? opt.getOverlayValue(a.overlay) : a.target;
        drawOverlayAlarm(ctx, pg, a, lv, opt, usedOvY);
        continue;
      }
      if (a.kind === 'line') { drawTrendAlarm(ctx, pg, a, opt.candles, ivMs, atMs); continue; }
      drawLine(ctx, pg, a.target, a.dir, false, '🔔');
    }
    if (wtBadges.length) {
      const pg = paneGeo(g, 'wt');
      if (pg) drawWtCrossBadges(ctx, pg, wtBadges);
    }
    if (opt.preview && opt.preview.pane) {
      const pg = paneGeo(g, opt.preview.pane);
      if (pg) drawLine(ctx, pg, opt.preview.target, opt.preview.dir, true, '🔔+');
    }
  }

  const api = Object.freeze({
    genId,
    cleanSym,
    cleanId,
    cleanPane,
    fmtPx,
    fmtVal,
    paneLabel,
    ivLabel,
    overlayLabel,
    overlayShort,
    lineValueAt,
    normalizeAlarm,
    createAlarm,
    createLineAlarm,
    createWtCrossAlarm,
    createOverlayAlarm,
    checkCondition,
    checkOverlay,
    checkWtCross,
    describeAlarm,
    paneGeo,
    paneAtY,
    valToY,
    yToVal,
    matchesChart,
    hitTest,
    drawAll,
  });

  globalThis.TerminalAlarms = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})();
