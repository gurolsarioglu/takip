'use strict';
// Botlar Terminal — saf çizim motoru (DOM bağımsız).
// Tarayıcıda terminal.html yükler (globalThis.TerminalDrawings); Node testleri require ile çalıştırır.
(function () {
  const TYPES = ['measure', 'arrow', 'trend', 'fib', 'text', 'long', 'short'];
  const STYLES = ['solid', 'dashed', 'dotted'];
  const IVS = new Set(['1m', '5m', '15m', '1h', '4h', '1d', '1w', '1M']);
  const PALETTE = ['#facc15', '#38bdf8', '#73d5a5', '#ff8990', '#dda479', '#eeebe5', '#c084fc'];
  const DEFAULT_COLOR = { trend: '#facc15', arrow: '#38bdf8', measure: '#73d5a5', fib: '#94a3b8', text: '#eeebe5', long: '#73d5a5', short: '#ff8990' };
  const DEFAULT_TEXT_COLOR = '#eeebe5';
  const FIB_CORE = [
    { r: 0, label: '0', color: '#787b86', fill: 'rgba(120,123,134,0.08)' },
    { r: 0.236, label: '0.236', color: '#f23645', fill: 'rgba(242,54,69,0.09)' },
    { r: 0.382, label: '0.382', color: '#ff9800', fill: 'rgba(255,152,0,0.09)' },
    { r: 0.5, label: '0.5', color: '#4caf50', fill: 'rgba(76,175,80,0.10)' },
    { r: 0.618, label: '0.618', color: '#089981', fill: 'rgba(8,153,129,0.14)' },
    { r: 0.786, label: '0.786', color: '#2196f3', fill: 'rgba(33,150,243,0.09)' },
    { r: 1, label: '1', color: '#787b86', fill: 'rgba(120,123,134,0.08)' },
  ];
  const FIB_EXT = [
    { r: 1.272, label: '1.272', color: '#a78bfa', fill: 'rgba(167,139,250,0.08)' },
    { r: 1.618, label: '1.618', color: '#c084fc', fill: 'rgba(192,132,252,0.09)' },
  ];

  function genId() {
    return 'd_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function cleanColor(v, def) {
    const s = String(v == null ? '' : v).trim();
    return /^#[0-9a-fA-F]{3,8}$/.test(s) ? s : def;
  }

  function cleanPane(v) {
    const s = String(v == null || v === '' ? 'price' : v).trim().toLowerCase();
    return /^[a-z0-9_-]{1,20}$/.test(s) ? s : 'price';
  }

  function normalizeItem(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const type = TYPES.includes(raw.type) ? raw.type : null;
    if (!type) return null;
    const need = type === 'text' ? 1 : (type === 'long' || type === 'short') ? 3 : 2;
    if (!Array.isArray(raw.points) || raw.points.length !== need) return null;
    const points = [];
    for (const pt of raw.points) {
      const t = Number(pt && pt.t), p = Number(pt && pt.p);
      if (!Number.isFinite(t) || t <= 0 || !Number.isFinite(p)) return null;
      points.push({ t: Math.round(t), p });
    }
    const id = typeof raw.id === 'string' && /^[a-zA-Z0-9_-]{3,64}$/.test(raw.id) ? raw.id : genId();
    const lw = Math.round(Number(raw.lineWidth));
    const pane = cleanPane(raw.pane);
    const iv = pane !== 'price' && IVS.has(raw.iv) ? raw.iv : null;
    const out = {
      id,
      type,
      pane,
      iv,
      points,
      color: cleanColor(raw.color, DEFAULT_COLOR[type] || '#facc15'),
      textColor: cleanColor(raw.textColor, DEFAULT_TEXT_COLOR),
      lineWidth: Number.isFinite(lw) ? Math.min(6, Math.max(1, lw)) : (type === 'trend' || type === 'arrow' ? 2 : 1),
      lineStyle: STYLES.includes(raw.lineStyle) ? raw.lineStyle : 'solid',
      text: String(raw.text == null ? '' : raw.text).slice(0, 200),
      locked: raw.locked === true,
    };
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

  function createItem(type, p0, p1, opts = {}) {
    let pts;
    if (type === 'text') pts = [p0];
    else if (type === 'long' || type === 'short') {
      const sgn = type === 'long' ? 1 : -1;
      const e = p0.p, tp = p1 ? p1.p : e * (1 + sgn * 0.02);
      const t1 = p1 ? p1.t : p0.t + (opts.spanMs || 3600e3);
      const sl = opts.sl != null ? opts.sl : e - (tp - e) * 0.5;
      pts = [p0, { t: t1, p: tp }, { t: t1, p: sl }];
    } else pts = [p0, p1 || { ...p0 }];
    const pane = cleanPane(opts.pane);
    return normalizeItem({
      id: genId(),
      type,
      pane,
      iv: pane !== 'price' ? (opts.iv || null) : null,
      points: pts,
      color: opts.color || DEFAULT_COLOR[type] || '#facc15',
      textColor: opts.textColor || DEFAULT_TEXT_COLOR,
      lineWidth: opts.lineWidth || (type === 'trend' || type === 'arrow' ? 2 : 1),
      lineStyle: opts.lineStyle || 'solid',
      text: opts.text != null ? opts.text : (type === 'text' ? 'Not' : ''),
      leverage: opts.leverage || 10,
      margin: opts.margin || 0,
      extendRight: opts.extendRight === true,
      reverse: opts.reverse === true,
      ext: opts.ext === true,
      locked: false,
    });
  }

  // ---------- Bölme (pane) geometrisi: fiyat alanı + RSI / SRSI / WT / CVD / ME / FR / OI / TP ----------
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
      for (const q of g.panes) {
        if (q && q.key && y >= q.pt && y <= q.yb) return q.key;
      }
    }
    return null;
  }

  function matchesChart(item, chartIv) {
    if (!item) return false;
    if (!item.pane || item.pane === 'price') return true;
    return !item.iv || !chartIv || item.iv === chartIv;
  }

  // ---------- Koordinat dönüşümü: (t, p) ↔ (x, y) ----------
  function timeToIdx(candles, ivMs, t) {
    const n = candles ? candles.length : 0;
    if (!n || !Number.isFinite(t)) return NaN;
    const step = ivMs > 0 ? ivMs : 60e3;
    if (t <= candles[0][0]) return (t - candles[0][0]) / step;
    if (t >= candles[n - 1][0]) return (n - 1) + (t - candles[n - 1][0]) / step;
    let lo = 0, hi = n - 1;
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      if (candles[m][0] <= t) lo = m + 1;
      else hi = m - 1;
    }
    const i = Math.max(0, Math.min(n - 2, hi));
    const span = candles[i + 1][0] - candles[i][0];
    return span > 0 ? i + (t - candles[i][0]) / span : i;
  }

  function idxToTime(candles, ivMs, idx) {
    const n = candles ? candles.length : 0;
    if (!n || !Number.isFinite(idx)) return NaN;
    const step = ivMs > 0 ? ivMs : 60e3;
    if (idx <= 0) return Math.round(candles[0][0] + idx * step);
    if (idx >= n - 1) return Math.round(candles[n - 1][0] + (idx - (n - 1)) * step);
    const i = Math.floor(idx), frac = idx - i;
    return Math.round(candles[i][0] + frac * (candles[i + 1][0] - candles[i][0]));
  }

  function timeToX(candles, ivMs, g, t) {
    const idx = timeToIdx(candles, ivMs, t);
    return Number.isFinite(idx) ? (idx - g.L + 0.5) * g.barW : NaN;
  }

  function xToTime(candles, ivMs, g, x) {
    if (!g || !g.barW) return NaN;
    return idxToTime(candles, ivMs, g.L + x / g.barW - 0.5);
  }

  function priceToY(g, p) {
    if (!g || g.hi === g.lo) return NaN;
    return g.top1 + (g.hi - p) / (g.hi - g.lo) * (g.bot1 - g.top1);
  }

  function yToPrice(g, y) {
    if (!g || g.bot1 === g.top1) return NaN;
    return g.hi - (y - g.top1) / (g.bot1 - g.top1) * (g.hi - g.lo);
  }

  function screenToPoint(candles, ivMs, g, x, y, paneKey) {
    const pg = paneKey ? paneGeo(g, paneKey) : g;
    if (!pg) return null;
    const t = xToTime(candles, ivMs, pg, x);
    const p = yToPrice(pg, y);
    return Number.isFinite(t) && t > 0 && Number.isFinite(p) ? { t, p } : null;
  }

  function pointToScreen(candles, ivMs, g, pt, paneKey) {
    const pg = paneKey ? paneGeo(g, paneKey) : g;
    if (!pg) return { x: NaN, y: NaN };
    return { x: timeToX(candles, ivMs, pg, pt.t), y: priceToY(pg, pt.p) };
  }

  // Mıknatıs (Magnet): fiyat alanında fareyi en yakın mumun O/H/L/C fitiline yapıştırır
  function snapToCandle(candles, ivMs, g, x, y, maxPx = 16) {
    if (!Array.isArray(candles) || !candles.length || !g || !g.barW) return null;
    if (g.pane && g.pane !== 'price') return null;
    const rawIdx = g.L + x / g.barW - 0.5;
    const idx = Math.round(rawIdx);
    if (idx < 0 || idx >= candles.length) return null;
    const r = candles[idx];
    const cx = (idx - g.L + 0.5) * g.barW;
    if (Math.abs(x - cx) > Math.max(14, g.barW * 0.8)) return null;
    let bestP = NaN, bestY = NaN, bestD = maxPx + 1;
    // Öncelik fitil uçları (H, L), sonra O, C
    for (const val of [r[2], r[3], r[1], r[4]]) {
      if (!Number.isFinite(val)) continue;
      const cy = priceToY(g, val);
      const d = Math.abs(y - cy);
      if (d < bestD) { bestD = d; bestP = val; bestY = cy; }
    }
    if (!Number.isFinite(bestP) || bestD > maxPx) return null;
    return { point: { t: r[0], p: bestP }, x: cx, y: bestY, snapped: true };
  }

  // Long / Short 5x-10x pozisyon hesabı: spot %, kaldıraçlı ROE %, R:R, $ kâr/zarar, tahmini likidasyon
  function calcPosition(item, fallbackMargin = 0) {
    if (!item || (item.type !== 'long' && item.type !== 'short') || !Array.isArray(item.points) || item.points.length !== 3) return null;
    const sgn = item.type === 'long' ? 1 : -1;
    const entry = item.points[0].p, tp = item.points[1].p, sl = item.points[2].p;
    const lev = Math.max(1, Math.min(125, Number(item.leverage) || 10));
    const margin = Number(item.margin) > 0 ? Number(item.margin) : (Number(fallbackMargin) > 0 ? Number(fallbackMargin) : 0);
    const tpPct = entry > 0 ? sgn * (tp - entry) / entry * 100 : 0;
    const slPct = entry > 0 ? sgn * (sl - entry) / entry * 100 : 0;
    const tpRoe = tpPct * lev;
    const slRoe = slPct * lev;
    const rr = Math.abs(slPct) > 1e-9 ? Math.abs(tpPct / slPct) : null;
    const tpUsd = margin > 0 ? margin * (tpRoe / 100) : null;
    const slUsd = margin > 0 ? margin * (slRoe / 100) : null;
    const liqDistPct = 95 / lev;
    const liqPrice = entry > 0 ? entry * (1 - sgn * liqDistPct / 100) : null;
    return { entry, tp, sl, lev, margin, tpPct, slPct, tpRoe, slRoe, rr, tpUsd, slUsd, liqDistPct, liqPrice };
  }

  // Fibonacci düzeltme seviyeleri (TradingView standart: 0 = bitiş p1, 1 = başlangıç p0; reverse ile tersine çevrilir)
  function calcFibLevels(item) {
    if (!item || item.type !== 'fib' || !Array.isArray(item.points) || item.points.length !== 2) return [];
    const p0 = item.points[0].p, p1 = item.points[1].p;
    const base = item.reverse ? p0 : p1;
    const span = item.reverse ? (p1 - p0) : (p0 - p1);
    const defs = item.ext ? FIB_CORE.concat(FIB_EXT) : FIB_CORE;
    return defs.map(d => ({
      r: d.r,
      label: d.label,
      color: d.color,
      fill: d.fill,
      price: base + span * d.r,
    }));
  }

  // ---------- % Ölçüm hesabı ----------
  function formatDuration(ms) {
    const min = Math.round(Math.abs(ms) / 60e3);
    if (min < 60) return min + 'dk';
    const h = Math.floor(min / 60), rm = min % 60;
    if (h < 24) return rm ? `${h}s ${rm}dk` : `${h}s`;
    const d = Math.floor(h / 24), rh = h % 24;
    return rh ? `${d}g ${rh}s` : `${d}g`;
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

  function calcMeasure(p0, p1, ivMs) {
    const diff = p1.p - p0.p;
    const pct = p0.p !== 0 ? (diff / Math.abs(p0.p)) * 100 : 0;
    const dtMs = Math.abs(p1.t - p0.t);
    const bars = ivMs > 0 ? Math.max(0, Math.round(dtMs / ivMs)) : 0;
    const up = diff >= 0;
    const sign = diff > 0 ? '+' : diff < 0 ? '−' : '';
    const pctText = `${sign}${Math.abs(pct).toFixed(2)}%`;
    const diffText = `${sign}${fmtPx(Math.abs(diff))}`;
    const durText = formatDuration(dtMs);
    return { diff, pct, dtMs, bars, up, pctText, diffText, durText };
  }

  // ---------- İsabet testi (hit-test) ----------
  function distToSegment(px, py, x0, y0, x1, y1) {
    const dx = x1 - x0, dy = y1 - y0, len2 = dx * dx + dy * dy;
    if (len2 === 0) return Math.hypot(px - x0, py - y0);
    const t = Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / len2));
    return Math.hypot(px - (x0 + t * dx), py - (y0 + t * dy));
  }

  function textBoxRect(x, y, text) {
    const lines = String(text || 'Not').split('\n');
    const maxLen = Math.max(3, ...lines.map(l => l.length));
    const w = Math.max(36, maxLen * 7.2 + 14);
    const h = lines.length * 16 + 10;
    return { x: x - 4, y: y - h / 2, w, h };
  }

  function hitTest(items, candles, ivMs, g, mx, my, selectedId, chartIv) {
    if (!g || !Array.isArray(items) || !items.length) return null;
    if (mx < 0 || mx > g.plotW || my < 0) return null;
    const hitPane = paneAtY(g, my);
    if (!hitPane) return null;

    // 1) Seçili çizimin uç noktalarına öncelik ver
    if (selectedId) {
      const sel = items.find(it => it.id === selectedId);
      if (sel && matchesChart(sel, chartIv) && cleanPane(sel.pane) === hitPane) {
        const pg = paneGeo(g, sel.pane);
        if (pg) {
          for (let k = 0; k < sel.points.length; k++) {
            const s = pointToScreen(candles, ivMs, pg, sel.points[k]);
            if (Math.hypot(mx - s.x, my - s.y) <= 9) return { item: sel, part: 'p' + k, index: k };
          }
        }
      }
    }

    // 2) Üstten alta doğru aynı bölmedeki tüm çizimler
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      if (!matchesChart(it, chartIv) || cleanPane(it.pane) !== hitPane) continue;
      const pg = paneGeo(g, it.pane);
      if (!pg) continue;
      const pts = it.points.map(pt => pointToScreen(candles, ivMs, pg, pt));
      if (pts.some(s => !Number.isFinite(s.x) || !Number.isFinite(s.y))) continue;
      if (it.type === 'text') {
        const b = textBoxRect(pts[0].x, pts[0].y, it.text);
        if (mx >= b.x - 4 && mx <= b.x + b.w + 4 && my >= b.y - 4 && my <= b.y + b.h + 4) {
          return { item: it, part: 'body' };
        }
      } else if (it.type === 'measure') {
        const x0 = Math.min(pts[0].x, pts[1].x), x1 = Math.max(pts[0].x, pts[1].x);
        const y0 = Math.min(pts[0].y, pts[1].y), y1 = Math.max(pts[0].y, pts[1].y);
        if (mx >= x0 - 6 && mx <= x1 + 6 && my >= y0 - 6 && my <= y1 + 6) {
          return { item: it, part: 'body' };
        }
      } else if (it.type === 'long' || it.type === 'short') {
        const x0 = Math.min(pts[0].x, pts[1].x), x1 = Math.max(pts[0].x, pts[1].x);
        const y0 = Math.min(pts[0].y, pts[1].y, pts[2].y), y1 = Math.max(pts[0].y, pts[1].y, pts[2].y);
        if (mx >= x0 - 6 && mx <= x1 + 6 && my >= y0 - 6 && my <= y1 + 6) {
          return { item: it, part: 'body' };
        }
      } else if (it.type === 'fib') {
        const x0 = Math.min(pts[0].x, pts[1].x);
        const x1 = it.extendRight ? pg.plotW : Math.max(pts[0].x, pts[1].x, x0 + 20);
        if (distToSegment(mx, my, pts[0].x, pts[0].y, pts[1].x, pts[1].y) <= 7) {
          return { item: it, part: 'body' };
        }
        if (mx >= x0 - 6 && mx <= x1 + 6) {
          for (const lv of calcFibLevels(it)) {
            const ly = priceToY(pg, lv.price);
            if (Number.isFinite(ly) && Math.abs(my - ly) <= 6) {
              return { item: it, part: 'body' };
            }
          }
        }
      } else {
        if (distToSegment(mx, my, pts[0].x, pts[0].y, pts[1].x, pts[1].y) <= Math.max(7, it.lineWidth + 5)) {
          return { item: it, part: 'body' };
        }
      }
    }
    return null;
  }

  function itemAnchorScreen(item, candles, ivMs, g) {
    if (!item || !g) return null;
    const pg = paneGeo(g, item.pane);
    if (!pg) return null;
    const pts = item.points.map(pt => pointToScreen(candles, ivMs, pg, pt));
    if (pts.some(s => !Number.isFinite(s.x) || !Number.isFinite(s.y))) return null;
    const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
    return {
      x: (Math.min(...xs) + Math.max(...xs)) / 2,
      y: Math.min(...ys),
      clipTop: pg.clipTop,
      clipBot: pg.clipBot,
    };
  }

  // ---------- Canvas çizimi ----------
  function dashFor(style, lw) {
    if (style === 'dashed') return [6 + lw, 4 + lw];
    if (style === 'dotted') return [Math.max(2, lw), Math.max(3, lw + 2)];
    return [];
  }

  function drawHandle(c, x, y, locked) {
    c.save();
    c.setLineDash([]);
    c.beginPath();
    c.arc(x, y, 5, 0, Math.PI * 2);
    c.fillStyle = '#090b10';
    c.fill();
    c.lineWidth = 2;
    c.strokeStyle = locked ? '#9a9a9a' : '#2962ff';
    c.stroke();
    c.restore();
  }

  function drawOne(c, it, candles, ivMs, g, selected, isDraft) {
    const pts = it.points.map(pt => pointToScreen(candles, ivMs, g, pt));
    if (pts.some(s => !Number.isFinite(s.x) || !Number.isFinite(s.y))) return;

    c.save();
    if (isDraft) c.globalAlpha = 0.9;
    c.strokeStyle = it.color;
    c.fillStyle = it.color;
    c.lineWidth = it.lineWidth;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.setLineDash(dashFor(it.lineStyle, it.lineWidth));

    if (it.type === 'trend') {
      const [a, b] = pts;
      c.beginPath();
      c.moveTo(a.x, a.y);
      c.lineTo(b.x, b.y);
      c.stroke();
      if (it.text) {
        c.setLineDash([]);
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2 - 12;
        drawInlineLabel(c, it.text, mx, my, it.textColor);
      }
    } else if (it.type === 'arrow') {
      const [a, b] = pts;
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      const head = 9 + it.lineWidth * 2.2;
      const dist = Math.hypot(b.x - a.x, b.y - a.y);
      c.beginPath();
      c.moveTo(a.x, a.y);
      c.lineTo(dist > head ? b.x - Math.cos(ang) * (head * 0.65) : b.x, dist > head ? b.y - Math.sin(ang) * (head * 0.65) : b.y);
      c.stroke();
      if (dist > 2) {
        c.setLineDash([]);
        c.beginPath();
        c.moveTo(b.x, b.y);
        c.lineTo(b.x - head * Math.cos(ang - 0.42), b.y - head * Math.sin(ang - 0.42));
        c.lineTo(b.x - head * Math.cos(ang + 0.42), b.y - head * Math.sin(ang + 0.42));
        c.closePath();
        c.fill();
      }
      if (it.text) {
        c.setLineDash([]);
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2 - 12;
        drawInlineLabel(c, it.text, mx, my, it.textColor);
      }
    } else if (it.type === 'measure') {
      const [a, b] = pts;
      const st = calcMeasure(it.points[0], it.points[1], ivMs);
      const col = st.up ? '#22c993' : '#f6465d';
      const fill = st.up ? 'rgba(34,201,147,0.16)' : 'rgba(246,70,93,0.18)';
      const x0 = Math.min(a.x, b.x), y0 = Math.min(a.y, b.y);
      const w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y);

      c.fillStyle = fill;
      c.fillRect(x0, y0, w, h);
      c.strokeStyle = col;
      c.lineWidth = Math.max(1, it.lineWidth);
      c.strokeRect(x0 + 0.5, y0 + 0.5, Math.max(0, w - 1), Math.max(0, h - 1));

      // Merkez yön okları
      c.setLineDash([]);
      const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
      c.strokeStyle = col;
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(cx, a.y); c.lineTo(cx, b.y);
      c.moveTo(a.x, cy); c.lineTo(b.x, cy);
      c.stroke();
      if (h > 10) {
        const sgn = b.y >= a.y ? 1 : -1;
        c.beginPath();
        c.moveTo(cx, b.y); c.lineTo(cx - 4, b.y - sgn * 6); c.moveTo(cx, b.y); c.lineTo(cx + 4, b.y - sgn * 6);
        c.stroke();
      }
      if (w > 10) {
        const sgn = b.x >= a.x ? 1 : -1;
        c.beginPath();
        c.moveTo(b.x, cy); c.lineTo(b.x - sgn * 6, cy - 4); c.moveTo(b.x, cy); c.lineTo(b.x - sgn * 6, cy + 4);
        c.stroke();
      }

      // Ölçüm bilgi etiketi
      const isOsc = g.pane && g.pane !== 'price';
      const line1 = isOsc
        ? `${st.diff > 0 ? '+' : st.diff < 0 ? '−' : ''}${Math.abs(st.diff).toFixed(1)}${it.points[0].p !== 0 ? ` (${st.pctText})` : ''}`
        : `${st.pctText} (${st.diffText})`;
      const line2 = `${st.bars} mum · ${st.durText}` + (it.text ? ` · ${it.text}` : '');
      c.font = '600 11px "Cascadia Mono",Consolas,monospace';
      const w1 = c.measureText(line1).width;
      c.font = '10.5px "Cascadia Mono",Consolas,monospace';
      const w2 = c.measureText(line2).width;
      const bw = Math.max(w1, w2) + 16, bh = 36;
      const minY = (g.clipTop != null ? g.clipTop : 0) + 2;
      const maxY = (g.clipBot != null ? g.clipBot : g.bot1) - bh - 2;
      const bx = Math.max(4, Math.min(g.plotW - bw - 4, cx - bw / 2));
      const below = b.y + 8 <= maxY;
      const by = below ? Math.max(minY, Math.min(maxY, b.y + 8)) : Math.max(minY, Math.min(maxY, y0 - bh - 8));

      c.fillStyle = st.up ? 'rgba(12,38,30,0.92)' : 'rgba(46,14,20,0.92)';
      c.strokeStyle = col;
      c.lineWidth = 1;
      roundRect(c, bx, by, bw, bh, 5);
      c.fill();
      c.stroke();

      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = st.up ? '#73d5a5' : '#ff8990';
      c.font = '700 11px "Cascadia Mono",Consolas,monospace';
      c.fillText(line1, bx + bw / 2, by + 12);
      c.fillStyle = '#d6d3ce';
      c.font = '10.5px "Cascadia Mono",Consolas,monospace';
      c.fillText(line2, bx + bw / 2, by + 26);
    } else if (it.type === 'text') {
      const a = pts[0];
      c.setLineDash([]);
      const lines = String(it.text || 'Not').split('\n');
      c.font = '600 12px "Bahnschrift","Trebuchet MS",sans-serif';
      const maxW = Math.max(24, ...lines.map(l => c.measureText(l).width));
      const padX = 8, lh = 16, bh = lines.length * lh + 8, bw = maxW + padX * 2;
      const bx = a.x - 4, by = a.y - bh / 2;
      c.fillStyle = 'rgba(10,12,16,0.86)';
      c.strokeStyle = selected ? '#2962ff' : it.color;
      c.lineWidth = selected ? 1.5 : 1;
      roundRect(c, bx, by, bw, bh, 4);
      c.fill();
      c.stroke();
      c.fillStyle = it.textColor || it.color;
      c.textAlign = 'left';
      c.textBaseline = 'middle';
      lines.forEach((line, idx) => {
        c.fillText(line, bx + padX, by + 4 + lh * (idx + 0.5));
      });
    } else if (it.type === 'long' || it.type === 'short') {
      const [pE, pT, pS] = pts;
      const calc = calcPosition(it, g.capital || 0);
      const x0 = Math.min(pE.x, pT.x), x1 = Math.max(pE.x, pT.x);
      const w = Math.max(18, x1 - x0);
      const fSgn = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1);
      const fUsd = v => v == null ? '' : ` · ${v >= 0 ? '+' : '−'}$${Math.abs(v).toFixed(Math.abs(v) >= 100 ? 0 : 1)}`;

      // Yeşil TP kutusu
      const tpTop = Math.min(pE.y, pT.y), tpH = Math.abs(pT.y - pE.y);
      c.setLineDash([]);
      c.fillStyle = 'rgba(34,201,147,0.17)';
      c.fillRect(x0, tpTop, w, tpH);
      c.strokeStyle = '#22c993';
      c.lineWidth = 1;
      c.strokeRect(x0 + 0.5, tpTop + 0.5, Math.max(0, w - 1), Math.max(0, tpH - 1));

      // Kırmızı SL kutusu
      const slTop = Math.min(pE.y, pS.y), slH = Math.abs(pS.y - pE.y);
      c.fillStyle = 'rgba(246,70,93,0.17)';
      c.fillRect(x0, slTop, w, slH);
      c.strokeStyle = '#f6465d';
      c.strokeRect(x0 + 0.5, slTop + 0.5, Math.max(0, w - 1), Math.max(0, slH - 1));

      // Giriş çizgisi
      c.strokeStyle = '#eeebe5';
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(x0, Math.round(pE.y) + 0.5);
      c.lineTo(x0 + w, Math.round(pE.y) + 0.5);
      c.stroke();

      if (calc) {
        const rrTxt = calc.rr != null ? ` · R:R ${calc.rr.toFixed(2)}` : '';
        const tpTxt = `TP ${fSgn(calc.tpPct)}% (${calc.lev}x ${fSgn(calc.tpRoe)}% ROE${fUsd(calc.tpUsd)})${rrTxt}`;
        const slTxt = `SL ${fSgn(calc.slPct)}% (${calc.lev}x ${fSgn(calc.slRoe)}% ROE${fUsd(calc.slUsd)})`;
        const enTxt = `${it.type === 'long' ? 'LONG' : 'SHORT'} ${calc.lev}x · ${fmtPx(calc.entry)}${calc.liqPrice > 0 ? ` · Liq ~${fmtPx(calc.liqPrice)}` : ''}`;

        const drawPill = (txt, yPos, bg, fg, bd) => {
          c.font = '600 10.5px "Cascadia Mono",Consolas,monospace';
          const tw = c.measureText(txt).width + 10, th = 16;
          const bx = Math.max(4, Math.min(g.plotW - tw - 4, x0 + 4));
          const by = Math.max(g.clipTop + 2, Math.min(g.clipBot - th - 2, yPos - th / 2));
          c.fillStyle = bg; c.strokeStyle = bd; c.lineWidth = 1;
          roundRect(c, bx, by, tw, th, 4); c.fill(); c.stroke();
          c.fillStyle = fg; c.textAlign = 'left'; c.textBaseline = 'middle';
          c.fillText(txt, bx + 5, by + th / 2);
        };
        drawPill(tpTxt, pT.y < pE.y ? pT.y - 10 : pT.y + 10, 'rgba(10,36,28,0.92)', '#73d5a5', '#22c993');
        drawPill(slTxt, pS.y > pE.y ? pS.y + 10 : pS.y - 10, 'rgba(48,14,20,0.92)', '#ff8990', '#f6465d');
        drawPill(enTxt, pE.y, 'rgba(14,16,22,0.92)', '#facc15', '#52525b');
      }
    } else if (it.type === 'fib') {
      const [a, b] = pts;
      const levels = calcFibLevels(it);
      const x0 = Math.min(a.x, b.x);
      const x1 = it.extendRight ? g.plotW : Math.max(a.x, b.x, x0 + 20);
      const isOsc = g.pane && g.pane !== 'price';
      const fmt = isOsc ? (g.fmt || (v => Number(v).toFixed(1))) : fmtPx;
      const ys = levels.map(lv => priceToY(g, lv.price));

      // Seviyeler arası yarı saydam bant dolgusu
      c.setLineDash([]);
      for (let k = 1; k < levels.length; k++) {
        const yA = ys[k - 1], yB = ys[k];
        if (!Number.isFinite(yA) || !Number.isFinite(yB)) continue;
        const top = Math.min(yA, yB), h = Math.abs(yB - yA);
        if (h < 0.5) continue;
        c.fillStyle = levels[k].fill;
        c.fillRect(x0, top, Math.max(0, x1 - x0), h);
      }

      // Başlangıç-bitiş kesikli kılavuz çizgisi
      c.save();
      c.strokeStyle = it.color || '#94a3b8';
      c.globalAlpha = isDraft ? 0.65 : 0.55;
      c.lineWidth = 1;
      c.setLineDash([4, 4]);
      c.beginPath();
      c.moveTo(a.x, a.y);
      c.lineTo(b.x, b.y);
      c.stroke();
      c.restore();

      // Yatay Fib seviyeleri ve etiketler
      const visibleX = x1 >= 0 && x0 <= g.plotW;
      const labelX = Math.max(4, Math.min(g.plotW - 110, x0 + 5));
      c.font = '600 10.5px "Cascadia Mono",Consolas,monospace';
      c.textAlign = 'left';
      c.textBaseline = 'bottom';
      for (let k = 0; k < levels.length; k++) {
        const lv = levels[k], y = ys[k];
        if (!Number.isFinite(y)) continue;
        const ry = Math.round(y) + 0.5;
        c.strokeStyle = lv.color;
        c.lineWidth = lv.r === 0.618 ? Math.max(1.5, it.lineWidth) : Math.max(1, it.lineWidth);
        c.setLineDash(dashFor(it.lineStyle, it.lineWidth));
        c.beginPath();
        c.moveTo(x0, ry);
        c.lineTo(x1, ry);
        c.stroke();
        if (visibleX) {
          c.setLineDash([]);
          const txt = `${lv.label} (${fmt(lv.price)})`;
          const tw = c.measureText(txt).width;
          c.fillStyle = 'rgba(8,10,14,0.74)';
          c.fillRect(labelX - 2, ry - 14, tw + 4, 13);
          c.fillStyle = lv.color;
          c.fillText(txt, labelX, ry - 2);
        }
      }

      if (it.text) {
        c.setLineDash([]);
        const mx = (x0 + Math.min(x1, g.plotW)) / 2, my = Math.min(a.y, b.y) - 12;
        drawInlineLabel(c, it.text, mx, my, it.textColor);
      }
    }

    if (selected) {
      for (const s of pts) drawHandle(c, s.x, s.y, it.locked);
    }
    c.restore();
  }

  function drawInlineLabel(c, text, x, y, color) {
    c.save();
    c.font = '600 11px "Bahnschrift","Trebuchet MS",sans-serif';
    const w = c.measureText(text).width + 10, h = 18;
    c.fillStyle = 'rgba(8,10,14,0.84)';
    roundRect(c, x - w / 2, y - h / 2, w, h, 4);
    c.fill();
    c.fillStyle = color || '#eeebe5';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, x, y);
    c.restore();
  }

  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.lineTo(x + w - r, y);
    c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r);
    c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r);
    c.quadraticCurveTo(x, y, x + r, y);
    c.closePath();
  }

  function drawAxisHighlights(c, item, pg) {
    if (!item || !pg) return;
    c.save();
    c.font = '11px "Cascadia Mono",Consolas,monospace';
    c.textBaseline = 'middle';
    c.textAlign = 'left';
    const loY = (pg.clipTop != null ? pg.clipTop : pg.top1) + 8;
    const hiY = (pg.clipBot != null ? pg.clipBot : pg.bot1) - 8;
    const fmt = pg.pane === 'price' ? fmtPx : (pg.fmt || (v => Number(v).toFixed(1)));
    const used = [];
    for (const pt of item.points) {
      const y = priceToY(pg, pt.p);
      if (!Number.isFinite(y) || y < loY - 16 || y > hiY + 16) continue;
      let yy = Math.max(loY, Math.min(hiY, y));
      for (const u of used) if (Math.abs(yy - u) < 17) yy = yy <= u ? u - 17 : u + 17;
      yy = Math.max(loY, Math.min(hiY, yy));
      used.push(yy);
      const s = fmt(pt.p);
      const w = c.measureText(s).width + 8;
      c.fillStyle = '#2962ff';
      c.fillRect(Math.round(pg.plotW + 1), Math.round(yy - 8), Math.ceil(w), 16);
      c.fillStyle = '#ffffff';
      c.fillText(s, pg.plotW + 5, yy);
    }
    c.restore();
  }

  function drawAll(ctx, items, draft, candles, ivMs, g, opt = {}) {
    if (!ctx || !g) return;
    if (opt.hidden) return;
    const list = Array.isArray(items) ? items : [];
    const selectedId = opt.selectedId || null;
    const chartIv = opt.chartIv || null;

    // Çizimleri kendi bölmesine (price, rsi, srsi, wt, ...) göre gruplayıp her bölmeyi ayrı kırp
    const groups = new Map();
    const push = (it, isDraft) => {
      if (!matchesChart(it, chartIv)) return;
      const key = cleanPane(it.pane);
      let arr = groups.get(key);
      if (!arr) groups.set(key, arr = []);
      arr.push({ it, isDraft });
    };
    for (const it of list) push(it, false);
    if (draft) push(draft, true);

    for (const [key, entries] of groups) {
      const pg = paneGeo(g, key);
      if (!pg) continue;
      if (opt.capital > 0) pg.capital = opt.capital;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, pg.clipTop, pg.plotW, Math.max(1, pg.clipBot - pg.clipTop));
      ctx.clip();
      for (const { it, isDraft } of entries) {
        drawOne(ctx, it, candles, ivMs, pg, isDraft || it.id === selectedId, isDraft);
      }
      ctx.restore();
    }

    // Mıknatıs odak halkası (fiyat alanında fitile yapışma göstergesi)
    if (opt.snap && Number.isFinite(opt.snap.x) && Number.isFinite(opt.snap.y)) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(opt.snap.x, opt.snap.y, 6, 0, Math.PI * 2);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(opt.snap.x, opt.snap.y, 2.2, 0, Math.PI * 2);
      ctx.fillStyle = '#38bdf8';
      ctx.fill();
      ctx.restore();
    }

    const active = (draft && matchesChart(draft, chartIv)) ? draft : (selectedId ? list.find(it => it.id === selectedId && matchesChart(it, chartIv)) : null);
    if (active) {
      const pg = paneGeo(g, active.pane);
      if (pg) drawAxisHighlights(ctx, active, pg);
    }
  }

  const api = Object.freeze({
    TYPES,
    STYLES,
    PALETTE,
    DEFAULT_COLOR,
    FIB_CORE,
    FIB_EXT,
    genId,
    cleanPane,
    normalizeItem,
    createItem,
    paneGeo,
    paneAtY,
    matchesChart,
    timeToIdx,
    idxToTime,
    timeToX,
    xToTime,
    priceToY,
    yToPrice,
    screenToPoint,
    pointToScreen,
    snapToCandle,
    calcPosition,
    calcFibLevels,
    calcMeasure,
    formatDuration,
    fmtPx,
    distToSegment,
    hitTest,
    itemAnchorScreen,
    drawAll,
  });

  globalThis.TerminalDrawings = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})();
