'use strict';
// Botlar Terminal — saf alarm motoru (DOM bağımsız).
// Tarayıcıda terminal.html yükler (globalThis.TerminalAlarms); Node testleri require ile çalıştırır.
(function () {
  const IVS = new Set(['5m', '15m', '1h', '4h', '1d', '1w', '1M']);
  const PANE_LABELS = { price: 'Fiyat', rsi: 'RSI', srsi: 'SRSI', wt: 'WT', cvd: 'CVD', me: 'ME', fr: 'FR', oi: 'OI', tp: 'TP' };
  const IV_LABELS = { '5m': '5dk', '15m': '15dk', '1h': '1s', '4h': '4s', '1d': '1g', '1w': '1h', '1M': '1ay' };

  function genId() {
    return 'a_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function cleanSym(v) {
    const s = String(v == null ? '' : v).toUpperCase().replace(/[^A-Z0-9]/g, '');
    return s.length >= 2 && s.length <= 30 ? s : null;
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

  function normalizeAlarm(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const symbol = cleanSym(raw.symbol);
    if (!symbol) return null;
    const pane = cleanPane(raw.pane);
    const iv = pane !== 'price' ? (IVS.has(raw.iv) ? raw.iv : '15m') : null;
    const dir = raw.dir === 'above' || raw.dir === 'below' ? raw.dir : null;
    const target = Number(raw.target);
    if (!dir || !Number.isFinite(target)) return null;
    const id = typeof raw.id === 'string' && /^[a-zA-Z0-9_-]{3,64}$/.test(raw.id) ? raw.id : genId();
    const status = raw.status === 'triggered' ? 'triggered' : 'active';
    return {
      id,
      symbol,
      pane,
      iv,
      dir,
      target,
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
      pane,
      iv: cleanPane(pane) !== 'price' ? (iv || '15m') : null,
      dir: autoDir,
      target: t,
      note,
      status: 'active',
      read: false,
      createdAt: Date.now(),
      triggeredAt: null,
      triggerVal: null,
    });
  }

  function checkCondition(alarm, value) {
    if (!alarm || alarm.status !== 'active' || !Number.isFinite(value)) return false;
    return alarm.dir === 'above' ? value >= alarm.target : value <= alarm.target;
  }

  // ---------- Bölme (pane) geometrisi ----------
  function paneGeo(g, paneKey) {
    if (!g) return null;
    const key = cleanPane(paneKey);
    if (key === 'price') {
      return { plotW: g.plotW, top1: g.top1, bot1: g.bot1, lo: g.lo, hi: g.hi, clipTop: 0, clipBot: g.bot1 + 3, pane: 'price', fmt: null };
    }
    const q = Array.isArray(g.panes) ? g.panes.find(x => x && x.key === key) : null;
    if (!q) return null;
    return { plotW: g.plotW, top1: q.a, bot1: q.b, lo: q.lo, hi: q.hi, clipTop: q.pt, clipBot: q.yb, pane: q.key, fmt: q.fmt || null };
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

  function matchesChart(alarm, symbol, chartIv) {
    if (!alarm || alarm.status !== 'active') return false;
    if (alarm.symbol !== symbol) return false;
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
  function drawLine(ctx, pg, target, dir, isPreview, labelPrefix) {
    const y = valToY(pg, target);
    if (!Number.isFinite(y) || y < pg.clipTop - 10 || y > pg.clipBot + 10) return;
    const ry = Math.round(y) + 0.5;
    const col = dir === 'above' ? '#f59e0b' : '#fb7185';
    const bg = dir === 'above' ? 'rgba(66, 38, 6, 0.92)' : 'rgba(68, 15, 28, 0.92)';
    const sym = dir === 'above' ? '≥' : '≤';
    const txtVal = fmtVal(pg.pane, target);
    const pill = `${labelPrefix || '🔔'} ${sym} ${txtVal}`;

    // Çizgi + sol etiket (bölme içinde kırpılı)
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

    // Sağ eksende hedef değer etiketi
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

  function drawAll(ctx, items, symbol, chartIv, g, opt = {}) {
    if (!ctx || !g) return;
    const list = Array.isArray(items) ? items : [];
    for (const a of list) {
      if (!matchesChart(a, symbol, chartIv)) continue;
      const pg = paneGeo(g, a.pane);
      if (!pg) continue;
      drawLine(ctx, pg, a.target, a.dir, false, '🔔');
    }
    if (opt.preview && opt.preview.pane) {
      const pg = paneGeo(g, opt.preview.pane);
      if (pg) drawLine(ctx, pg, opt.preview.target, opt.preview.dir, true, '🔔+');
    }
  }

  const api = Object.freeze({
    genId,
    cleanSym,
    cleanPane,
    fmtPx,
    fmtVal,
    paneLabel,
    ivLabel,
    normalizeAlarm,
    createAlarm,
    checkCondition,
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
