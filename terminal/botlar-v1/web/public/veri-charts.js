'use strict';
// Binance Vadeli Data (7 grafik) saf Canvas 2D çizici + 6+1 görünüm pencereli eşzamanlı crosshair hub'ı.
// Harici grafik kütüphanesi yok. Saf koordinat yardımcıları Node birim testlerinden require ile doğrulanır.
(function () {
  const isN = Number.isFinite;
  const DAY_MS = 864e5;
  const TR_OFF = 3 * 3600e3;
  const MAIN_CHARTS = ['oi', 'topPos', 'topAcc', 'globAcc', 'basis', 'taker'];
  const ALL_CHARTS = ['oi', 'fr', 'topPos', 'topAcc', 'globAcc', 'basis', 'taker'];

  const resolveLiveFundingTime = (liveFr, lastFrT) => {
    const eng = typeof module === 'object' && module.exports
      ? require('./data-engine.js')
      : globalThis.TerminalDataEngine;
    if (eng && typeof eng.resolveLiveFundingTime === 'function') return eng.resolveLiveFundingTime(liveFr, lastFrT);
    if (!liveFr) return null;
    if (isN(liveFr.t)) return liveFr.t;
    if (isN(liveFr.nextFunding)) return liveFr.nextFunding;
    return isN(lastFrT) ? lastFrT + ((liveFr.intervalHours || 8) * 3600e3) : null;
  };

  function p2(n) { return String(n).padStart(2, '0'); }

  function fmtTrTime(t, showTime = true) {
    if (!isN(t)) return '—';
    const d = new Date(t + TR_OFF);
    const dm = `${p2(d.getUTCDate())}.${p2(d.getUTCMonth() + 1)}`;
    return showTime ? `${dm} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}` : dm;
  }

  function fmtCompact(v) {
    if (!isN(v)) return '—';
    const a = Math.abs(v), s = v < 0 ? '-' : '';
    if (a >= 1e9) return s + (a / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return s + (a / 1e6).toFixed(2) + 'M';
    if (a >= 1e3) return s + (a / 1e3).toFixed(1) + 'K';
    return s + (a >= 10 ? a.toFixed(1) : a.toFixed(3));
  }

  function fmtPx(v) {
    if (!isN(v)) return '—';
    const a = Math.abs(v);
    const d = a >= 1000 ? 2 : a >= 1 ? 4 : a >= 0.01 ? 5 : 7;
    return v.toFixed(d);
  }

  function nearestByTime(rows, targetT) {
    if (!Array.isArray(rows) || !rows.length || !isN(targetT)) return null;
    let lo = 0, hi = rows.length - 1;
    if (targetT <= rows[0][0]) return rows[0];
    if (targetT >= rows[hi][0]) return rows[hi];
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const mt = rows[mid][0];
      if (mt === targetT) return rows[mid];
      if (mt < targetT) lo = mid + 1;
      else hi = mid - 1;
    }
    const a = rows[hi], b = rows[lo];
    return Math.abs(a[0] - targetT) <= Math.abs(b[0] - targetT) ? a : b;
  }

  function zoomRange(cur, full, anchorRatio, factor, minSpanMs) {
    const fMin = full[0], fMax = full[1], fSpan = fMax - fMin;
    if (!(fSpan > 0)) return [fMin, fMax];
    const minSpan = Math.min(fSpan, Math.max(1, minSpanMs || fSpan * 0.05));
    const cSpan = Math.max(1, cur[1] - cur[0]);
    const nextSpan = Math.min(fSpan, Math.max(minSpan, cSpan * factor));
    const ratio = Math.min(1, Math.max(0, isN(anchorRatio) ? anchorRatio : 0.5));
    const anchorT = cur[0] + cSpan * ratio;
    let lo = anchorT - nextSpan * ratio;
    let hi = lo + nextSpan;
    if (lo < fMin) { lo = fMin; hi = fMin + nextSpan; }
    if (hi > fMax) { hi = fMax; lo = fMax - nextSpan; }
    return [Math.max(fMin, lo), Math.min(fMax, hi)];
  }

  function panRange(cur, full, deltaMs) {
    const fMin = full[0], fMax = full[1], span = cur[1] - cur[0];
    if (!(fMax > fMin) || !(span > 0)) return [fMin, fMax];
    let lo = cur[0] + deltaMs;
    let hi = lo + span;
    if (lo < fMin) { lo = fMin; hi = fMin + span; }
    if (hi > fMax) { hi = fMax; lo = fMax - span; }
    return [Math.max(fMin, lo), Math.min(fMax, hi)];
  }

  function computeDomain(values, opts = {}) {
    let lo = Infinity, hi = -Infinity;
    for (const v of values) {
      if (isN(v)) {
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    }
    if (Array.isArray(opts.extras)) {
      for (const v of opts.extras) {
        if (isN(v)) {
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
      }
    }
    if (!isN(lo) || !isN(hi)) return [0, 1];
    if (lo === hi) {
      const d = Math.abs(lo) > 0 ? Math.abs(lo) * 0.1 : 1;
      return [lo - d, hi + d];
    }
    const pad = (hi - lo) * (isN(opts.padRatio) ? opts.padRatio : 0.08);
    const outLo = opts.zeroFloor ? Math.max(0, lo - pad) : lo - pad;
    return [outLo, hi + pad];
  }

  function clampLabelBox(x, y, w, h, maxW, maxH, pad = 4) {
    const cx = Math.min(Math.max(pad, x), Math.max(pad, maxW - w - pad));
    const cy = Math.min(Math.max(pad, y), Math.max(pad, maxH - h - pad));
    return { x: cx, y: cy };
  }

  function sliceFunding14d(rows, liveFr) {
    const out = Array.isArray(rows) ? rows.filter(r => Array.isArray(r) && isN(r[0]) && isN(r[1])).map(r => [r[0], r[1], false]) : [];
    if (liveFr && isN(liveFr.ratePct)) {
      const lastT = out.length ? out[out.length - 1][0] : null;
      const lt = resolveLiveFundingTime(liveFr, lastT);
      if (isN(lt) && (!out.length || lt > out[out.length - 1][0])) out.push([lt, liveFr.ratePct, true]);
    }
    if (!out.length) return [];
    const endT = out[out.length - 1][0];
    const minT = endT - 14 * DAY_MS;
    return out.filter(r => r[0] >= minT);
  }

  // ---------- Canvas 2D Chart Group (6 + 1 Viewport Hub) ----------
  function readColors(el) {
    const cs = globalThis.getComputedStyle ? getComputedStyle(el || document.documentElement) : null;
    const g = (k, d) => (cs && cs.getPropertyValue(k).trim()) || d;
    return {
      bg: g('--panel', '#141617'),
      grid: g('--grid', 'rgba(255,255,255,0.06)'),
      line: g('--line', '#2a2e32'),
      tx: g('--tx', '#eeebe5'),
      mut: g('--mut', '#9a958c'),
      up: g('--up', '#2ebd85'),
      dn: g('--dn', '#f6465d'),
      warn: g('--warn', '#f0b90b'),
      acc: g('--acc', '#dda479'),
      cyan: '#38bdf8',
      white: g('--veri-white', '#f4f4f6'),
      pillBg: g('--pill-bg', 'rgba(14, 16, 19, 0.92)'),
    };
  }

  function createChartGroup({ canvases, onHover }) {
    const state = {
      dataset: { oi: [], topPos: [], topAcc: [], globAcc: [], taker: [], basis: [], fr: [], liveFr: null, klines: [] },
      annotations: {},
      layers: null,
      showStrategy: true,
      showCandles: true,
      mainFull: null,
      mainView: null,
      frFull: null,
      frView: null,
      hoverT: null,
      hoverChart: null,
      drag: null,
      raf: 0,
    };

    const padOf = (W, H) => ({
      l: W < 360 ? 44 : 52,
      r: W < 360 ? 46 : 54,
      t: H < 160 ? 8 : 11,
      b: H < 160 ? 17 : 20,
    });

    function recomputeDomains(resetViews) {
      let mMin = Infinity, mMax = -Infinity;
      for (const id of MAIN_CHARTS) {
        const rows = state.dataset[id];
        if (rows && rows.length) {
          if (rows[0][0] < mMin) mMin = rows[0][0];
          const lastT = rows[rows.length - 1][0];
          if (lastT > mMax) mMax = lastT;
        }
      }
      state.mainFull = isN(mMin) && isN(mMax) && mMax > mMin ? [mMin, mMax] : null;
      if (resetViews || !state.mainView || !state.mainFull) {
        state.mainView = state.mainFull ? state.mainFull.slice() : null;
      } else {
        state.mainView = [
          Math.max(state.mainFull[0], state.mainView[0]),
          Math.min(state.mainFull[1], state.mainView[1]),
        ];
        if (!(state.mainView[1] > state.mainView[0])) state.mainView = state.mainFull.slice();
      }

      const fr14 = sliceFunding14d(state.dataset.fr, state.dataset.liveFr);
      let fMin = Infinity, fMax = -Infinity;
      if (fr14.length) { fMin = fr14[0][0]; fMax = fr14[fr14.length - 1][0]; }
      if (state.showCandles && state.dataset.klines && state.dataset.klines.length) {
        const k = state.dataset.klines;
        if (!isN(fMin)) { fMin = k[0][0]; fMax = k[k.length - 1][0]; }
      }
      state.frFull = isN(fMin) && isN(fMax) && fMax > fMin ? [fMin, fMax] : null;
      if (resetViews || !state.frView || !state.frFull) {
        state.frView = state.frFull ? state.frFull.slice() : null;
      } else {
        state.frView = [
          Math.max(state.frFull[0], state.frView[0]),
          Math.min(state.frFull[1], state.frView[1]),
        ];
        if (!(state.frView[1] > state.frView[0])) state.frView = state.frFull.slice();
      }
    }

    function viewOf(id) {
      return id === 'fr' ? state.frView : state.mainView;
    }

    function fullOf(id) {
      return id === 'fr' ? state.frFull : state.mainFull;
    }

    function visibleSlice(rows, view) {
      if (!rows || !rows.length || !view) return [];
      const pad = Math.max(60e3, (view[1] - view[0]) * 0.04);
      const lo = view[0] - pad, hi = view[1] + pad;
      return rows.filter(r => r[0] >= lo && r[0] <= hi);
    }

    function toneColor(C, tone) {
      if (tone === 'dn') return C.dn;
      if (tone === 'up') return C.up;
      if (tone === 'warn') return C.warn;
      return C.acc;
    }

    function drawPill(ctx, text, x, y, color, C, maxW, maxH, placed) {
      ctx.save();
      ctx.font = '600 10px "Segoe UI", system-ui, sans-serif';
      const tw = ctx.measureText(text).width;
      const bw = tw + 10, bh = 17;
      let pos = clampLabelBox(x, y, bw, bh, maxW, maxH, 4);
      if (Array.isArray(placed)) {
        const hits = (px, py) => placed.some(b => px < b.x + b.w + 3 && px + bw + 3 > b.x && py < b.y + b.h + 2 && py + bh + 2 > b.y);
        for (let step = 0; step < 5 && hits(pos.x, pos.y); step++) {
          const tryY = pos.y + (step % 2 === 0 ? (bh + 3) * (Math.floor(step / 2) + 1) : -(bh + 3) * (Math.floor(step / 2) + 1));
          const cand = clampLabelBox(pos.x, tryY, bw, bh, maxW, maxH, 4);
          if (!hits(cand.x, cand.y)) { pos = cand; break; }
          pos = cand;
        }
        placed.push({ x: pos.x, y: pos.y, w: bw, h: bh });
      }
      ctx.fillStyle = C.pillBg;
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(pos.x, pos.y, bw, bh, 4);
      else ctx.rect(pos.x, pos.y, bw, bh);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText(text, pos.x + 5, pos.y + bh / 2 + 0.5);
      ctx.restore();
    }

    function drawArrowHead(ctx, x1, y1, x2, y2, size, color) {
      const ang = Math.atan2(y2 - y1, x2 - x1);
      ctx.save();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - size * Math.cos(ang - 0.45), y2 - size * Math.sin(ang - 0.45));
      ctx.lineTo(x2 - size * Math.cos(ang + 0.45), y2 - size * Math.sin(ang + 0.45));
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    function drawAnnotations(ctx, id, view, plot, yLeft, yRight, C, W, H) {
      if (!state.showStrategy) return;
      const list = state.annotations && state.annotations[id];
      if (!Array.isArray(list) || !list.length || !view) return;
      const tToX = t => plot.x + ((t - view[0]) / (view[1] - view[0])) * plot.w;
      const yMap = (v, axis) => (axis === 'left' ? yLeft : yRight)(v);
      const placed = [];
      const arrowStarts = new Set(list.filter(a => a.type === 'arrow').map(a => a.t1));

      for (const a of list) {
        const col = toneColor(C, a.tone);
        if (a.type === 'zone') {
          const x1 = Math.max(plot.x, tToX(a.t1));
          const x2 = Math.min(plot.x + plot.w, tToX(a.t2));
          if (x2 <= x1) continue;
          ctx.save();
          ctx.fillStyle = a.tone === 'dn' ? 'rgba(246,70,93,0.12)' : 'rgba(240,185,11,0.12)';
          ctx.fillRect(x1, plot.y, Math.max(4, x2 - x1), plot.h);
          ctx.strokeStyle = col;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(x1, plot.y); ctx.lineTo(x1, plot.y + plot.h);
          ctx.stroke();
          ctx.restore();
          if (a.text) drawPill(ctx, a.text, x1 + 4, plot.y + 4, col, C, W, H, placed);
        } else if (a.type === 'hline') {
          const y = yMap(a.y, a.axis);
          if (!isN(y) || y < plot.y - 2 || y > plot.y + plot.h + 2) continue;
          ctx.save();
          ctx.strokeStyle = col;
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(plot.x, y); ctx.lineTo(plot.x + plot.w, y);
          ctx.stroke();
          ctx.restore();
          if (a.text) drawPill(ctx, a.text, plot.x + 6, y - 20, col, C, W, H, placed);
        } else if (a.type === 'point') {
          if (a.t < view[0] || a.t > view[1]) continue;
          const x = tToX(a.t), y = yMap(a.y, a.axis);
          if (!isN(y)) continue;
          ctx.save();
          ctx.fillStyle = col;
          ctx.strokeStyle = C.bg;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(x, y, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
          if (a.text && !arrowStarts.has(a.t)) drawPill(ctx, a.text, x - 36, y - 22, col, C, W, H, placed);
        } else if (a.type === 'arrow') {
          const x1 = tToX(a.t1), y1 = yMap(a.y1, a.axis);
          const x2 = tToX(a.t2), y2 = yMap(a.y2, a.axis);
          if (!isN(y1) || !isN(y2)) continue;
          ctx.save();
          ctx.beginPath();
          ctx.rect(plot.x, plot.y, plot.w, plot.h);
          ctx.clip();
          ctx.strokeStyle = col;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
          ctx.stroke();
          drawArrowHead(ctx, x1, y1, x2, y2, 8, col);
          ctx.restore();
          if (a.text) drawPill(ctx, a.text, (x1 + x2) / 2 - 46, Math.min(y1, y2) - 20, col, C, W, H, placed);
        }
      }
    }

    function drawAxes(ctx, view, plot, leftTicks, rightTicks, C, showTime, W, H) {
      ctx.save();
      ctx.strokeStyle = C.grid;
      ctx.lineWidth = 1;
      const compact = W < 360 || H < 170;
      ctx.font = `${compact ? 9 : 10}px "Cascadia Mono", "Consolas", monospace`;

      // yatay ızgara + sol/sağ etiketler
      const rows = H < 140 ? 2 : H < 200 ? 3 : 4;
      for (let i = 0; i <= rows; i++) {
        const y = Math.round(plot.y + (plot.h * i) / rows) + 0.5;
        ctx.beginPath();
        ctx.moveTo(plot.x, y); ctx.lineTo(plot.x + plot.w, y);
        ctx.stroke();
        if (leftTicks) {
          const lv = leftTicks.dom[1] - (leftTicks.dom[1] - leftTicks.dom[0]) * (i / rows);
          ctx.fillStyle = leftTicks.color || C.mut;
          ctx.textAlign = 'right';
          ctx.textBaseline = 'middle';
          ctx.fillText(leftTicks.fmt(lv), plot.x - 4, y);
        }
        if (rightTicks) {
          const rv = rightTicks.dom[1] - (rightTicks.dom[1] - rightTicks.dom[0]) * (i / rows);
          ctx.fillStyle = rightTicks.color || C.mut;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(rightTicks.fmt(rv), plot.x + plot.w + 4, y);
        }
      }

      // dikey zaman etiketleri
      const cols = Math.max(2, Math.min(5, Math.floor(plot.w / (compact ? 78 : 100))));
      ctx.fillStyle = C.mut;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (let i = 0; i <= cols; i++) {
        const ratio = i / cols;
        const x = plot.x + plot.w * ratio;
        const t = view[0] + (view[1] - view[0]) * ratio;
        ctx.beginPath();
        ctx.moveTo(Math.round(x) + 0.5, plot.y);
        ctx.lineTo(Math.round(x) + 0.5, plot.y + plot.h);
        ctx.stroke();
        if (i === 0) ctx.textAlign = 'left';
        else if (i === cols) ctx.textAlign = 'right';
        else ctx.textAlign = 'center';
        ctx.fillText(fmtTrTime(t, showTime), x, plot.y + plot.h + 5);
      }

      // çerçeve çizgisi
      ctx.strokeStyle = C.line;
      ctx.strokeRect(plot.x + 0.5, plot.y + 0.5, plot.w - 1, plot.h - 1);
      ctx.restore();
    }

    function drawCrosshair(ctx, view, plot, C, W, H) {
      const t = state.hoverT;
      if (!isN(t) || !view || t < view[0] || t > view[1]) return;
      const x = plot.x + ((t - view[0]) / (view[1] - view[0])) * plot.w;
      ctx.save();
      ctx.strokeStyle = 'rgba(238,235,229,0.42)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(Math.round(x) + 0.5, plot.y);
      ctx.lineTo(Math.round(x) + 0.5, plot.y + plot.h);
      ctx.stroke();
      ctx.restore();

      const lbl = fmtTrTime(t, true);
      ctx.save();
      ctx.font = '600 10px "Cascadia Mono", "Consolas", monospace';
      const tw = ctx.measureText(lbl).width + 8;
      const bx = Math.min(Math.max(plot.x, x - tw / 2), plot.x + plot.w - tw);
      ctx.fillStyle = C.acc;
      ctx.fillRect(bx, plot.y + plot.h + 2, tw, 16);
      ctx.fillStyle = '#111';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(lbl, bx + tw / 2, plot.y + plot.h + 10.5);
      ctx.restore();
    }

    function drawBandList(ctx, bands, tToX, plot, fillRgba, capColor) {
      if (!Array.isArray(bands) || !bands.length) return;
      ctx.save();
      ctx.beginPath(); ctx.rect(plot.x, plot.y, plot.w, plot.h); ctx.clip();
      for (const b of bands) {
        const x1 = Math.max(plot.x, tToX(b.t1));
        const x2 = Math.min(plot.x + plot.w, tToX(b.t2));
        if (x2 <= x1) continue;
        const w = Math.max(2, x2 - x1);
        ctx.fillStyle = typeof fillRgba === 'function' ? fillRgba(b) : fillRgba;
        ctx.fillRect(x1, plot.y, w, plot.h);
        if (capColor) {
          ctx.fillStyle = capColor;
          ctx.fillRect(x1, plot.y, w, 2.5);
        }
      }
      ctx.restore();
    }

    function drawLayerUnderlay(ctx, id, view, plot, C) {
      const L = state.layers;
      if (!L || !view) return;
      const tToX = t => plot.x + ((t - view[0]) / (view[1] - view[0])) * plot.w;

      // Aşırı Funding / Basis bölgeleri (yumuşak gölge)
      if (id === 'fr' && L.extremeFr && L.extremeFr.length) {
        drawBandList(ctx, L.extremeFr, tToX, plot, b => b.tone === 'dn' ? 'rgba(246,70,93,0.10)' : 'rgba(46,189,133,0.10)', null);
      }
      if (id === 'basis' && L.extremeBasis && L.extremeBasis.length) {
        drawBandList(ctx, L.extremeBasis, tToX, plot, b => b.tone === 'dn' ? 'rgba(246,70,93,0.10)' : 'rgba(46,189,133,0.10)', null);
      }

      // Çoklu-olay birleşim dikey bantları (7 grafiğin tamamında eşzamanlı)
      if (L.drop && L.drop.bands.length) {
        drawBandList(ctx, L.drop.bands, tToX, plot, b => b.count >= 4 ? 'rgba(246,70,93,0.19)' : 'rgba(246,70,93,0.12)', C.dn);
      }
      if (L.squeeze && L.squeeze.bands.length) {
        drawBandList(ctx, L.squeeze.bands, tToX, plot, b => b.count >= 4 ? 'rgba(46,189,133,0.19)' : 'rgba(46,189,133,0.12)', C.up);
      }
    }

    function drawOne(id) {
      const canvas = canvases[id];
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const W = Math.floor(rect.width), H = Math.floor(rect.height);
      if (W < 36 || H < 32) return;
      const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
      if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
        canvas.width = Math.round(W * dpr);
        canvas.height = Math.round(H * dpr);
      }
      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const C = readColors(canvas);
      ctx.fillStyle = C.bg;
      ctx.fillRect(0, 0, W, H);

      const view = viewOf(id);
      const pad = padOf(W, H);
      const plot = { x: pad.l, y: pad.t, w: W - pad.l - pad.r, h: H - pad.t - pad.b };
      if (!view || !(view[1] > view[0]) || plot.w < 16 || plot.h < 16) return;

      const tToX = t => plot.x + ((t - view[0]) / (view[1] - view[0])) * plot.w;
      const mapY = dom => v => plot.y + plot.h - ((v - dom[0]) / (dom[1] - dom[0])) * plot.h;
      const spanHours = (view[1] - view[0]) / 3600e3;
      const showTime = spanHours <= 240;

      let yLeft = () => NaN, yRight = () => NaN;

      if (id === 'oi') {
        const rows = visibleSlice(state.dataset.oi, view);
        if (!rows.length) return;
        const domL = computeDomain(rows.map(r => r[1]), { padRatio: 0.12, zeroFloor: false });
        const domR = computeDomain(rows.map(r => r[2]), { padRatio: 0.12, zeroFloor: false });
        yLeft = mapY(domL); yRight = mapY(domR);
        drawAxes(ctx, view, plot, { dom: domL, fmt: fmtCompact, color: C.warn }, { dom: domR, fmt: v => '$' + fmtCompact(v), color: C.white }, C, showTime, W, H);
        drawLayerUnderlay(ctx, id, view, plot, C);

        ctx.save();
        ctx.beginPath(); ctx.rect(plot.x, plot.y, plot.w, plot.h); ctx.clip();
        const barW = Math.max(2, Math.min(10, (plot.w / Math.max(rows.length, 1)) * 0.65));
        const hasRegime = state.layers && Array.isArray(state.layers.oiRegime) && state.layers.oiRegime.length > 0;
        const bottomY = plot.y + plot.h - (hasRegime ? 6 : 0);
        ctx.fillStyle = 'rgba(240, 185, 11, 0.72)';
        for (const r of rows) {
          if (!isN(r[1])) continue;
          const x = tToX(r[0]), y = Math.min(bottomY, yLeft(r[1]));
          ctx.fillRect(x - barW / 2, y, barW, Math.max(0, bottomY - y));
        }
        ctx.strokeStyle = C.white;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        let started = false;
        for (const r of rows) {
          if (!isN(r[2])) continue;
          const x = tToX(r[0]), y = yRight(r[2]);
          if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
        }
        ctx.stroke();

        // OI × Fiyat 4-rejim 5 px alt şeridi
        if (hasRegime) {
          const regRows = visibleSlice(state.layers.oiRegime, view);
          const regCol = { L: '#2ebd85', SC: '#f59e0b', S: '#f6465d', LC: '#38bdf8' };
          const rw = Math.max(2, (plot.w / Math.max(rows.length, 1)) * 0.92);
          for (const rr of regRows) {
            const col = regCol[rr[1]];
            if (!col) continue;
            ctx.fillStyle = col;
            ctx.fillRect(tToX(rr[0]) - rw / 2, plot.y + plot.h - 5, rw, 5);
          }
        }
        ctx.restore();
      } else if (id === 'fr') {
        const fr14 = sliceFunding14d(state.dataset.fr, state.dataset.liveFr);
        const rows = visibleSlice(fr14, view);
        if (!rows.length) return;
        const extras = [0];
        if (state.showStrategy && state.annotations && Array.isArray(state.annotations.fr)) {
          for (const a of state.annotations.fr) if (a.type === 'hline' && isN(a.y)) extras.push(a.y);
        }
        const domR = computeDomain(rows.map(r => r[1]), { extras, padRatio: 0.14 });
        const kl = state.showCandles ? visibleSlice(state.dataset.klines, view) : [];
        const domL = kl.length ? computeDomain(kl.flatMap(k => [k[2], k[3]]), { padRatio: 0.1 }) : [0, 1];
        yLeft = mapY(domL); yRight = mapY(domR);
        drawAxes(
          ctx, view, plot,
          kl.length ? { dom: domL, fmt: fmtPx, color: C.mut } : null,
          { dom: domR, fmt: v => v.toFixed(3) + '%', color: C.warn },
          C, false, W, H
        );
        drawLayerUnderlay(ctx, id, view, plot, C);

        ctx.save();
        ctx.beginPath(); ctx.rect(plot.x, plot.y, plot.w, plot.h); ctx.clip();

        // Aktif 6-grafik aralığını hafif bantla göster
        if (state.mainView) {
          const bx1 = Math.max(plot.x, tToX(state.mainView[0]));
          const bx2 = Math.min(plot.x + plot.w, tToX(state.mainView[1]));
          if (bx2 > bx1) {
            ctx.fillStyle = 'rgba(221, 164, 121, 0.08)';
            ctx.fillRect(bx1, plot.y, bx2 - bx1, plot.h);
          }
        }

        // Arka plan fiyat mumları
        if (kl.length) {
          const cw = Math.max(1.5, Math.min(6, (plot.w / Math.max(kl.length, 1)) * 0.65));
          for (const k of kl) {
            const x = tToX(k[0]), up = k[4] >= k[1];
            ctx.strokeStyle = up ? 'rgba(46,189,133,0.42)' : 'rgba(246,70,93,0.42)';
            ctx.fillStyle = up ? 'rgba(46,189,133,0.34)' : 'rgba(246,70,93,0.34)';
            ctx.beginPath();
            ctx.moveTo(x, yLeft(k[2])); ctx.lineTo(x, yLeft(k[3]));
            ctx.stroke();
            const yo = yLeft(k[1]), yc = yLeft(k[4]);
            ctx.fillRect(x - cw / 2, Math.min(yo, yc), cw, Math.max(1, Math.abs(yc - yo)));
          }
        }

        // 0% referans çizgisi
        const y0 = yRight(0);
        if (y0 >= plot.y && y0 <= plot.y + plot.h) {
          ctx.strokeStyle = 'rgba(255,255,255,0.18)';
          ctx.setLineDash([3, 3]);
          ctx.beginPath(); ctx.moveTo(plot.x, y0); ctx.lineTo(plot.x + plot.w, y0); ctx.stroke();
          ctx.setLineDash([]);
        }

        // Funding alanı + çizgisi
        const baseY = Math.min(plot.y + plot.h, Math.max(plot.y, y0));
        ctx.beginPath();
        rows.forEach((r, i) => {
          const x = tToX(r[0]), y = yRight(r[1]);
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        });
        ctx.strokeStyle = C.warn;
        ctx.lineWidth = 1.8;
        ctx.stroke();

        ctx.lineTo(tToX(rows[rows.length - 1][0]), baseY);
        ctx.lineTo(tToX(rows[0][0]), baseY);
        ctx.closePath();
        ctx.fillStyle = 'rgba(240, 185, 11, 0.16)';
        ctx.fill();

        const last = rows[rows.length - 1];
        if (last && last[2]) {
          ctx.fillStyle = C.warn;
          ctx.beginPath();
          ctx.arc(tToX(last[0]), yRight(last[1]), 3.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else if (id === 'topPos' || id === 'topAcc' || id === 'globAcc') {
        const rows = visibleSlice(state.dataset[id], view);
        if (!rows.length) return;
        const domL = [0, 100];
        const domR = computeDomain(rows.map(r => r[3]), { extras: [1], padRatio: 0.15 });
        yLeft = mapY(domL); yRight = mapY(domR);
        drawAxes(ctx, view, plot, { dom: domL, fmt: v => Math.round(v) + '%', color: C.mut }, { dom: domR, fmt: v => v.toFixed(2), color: C.acc }, C, showTime, W, H);

        ctx.save();
        ctx.beginPath(); ctx.rect(plot.x, plot.y, plot.w, plot.h); ctx.clip();
        const barW = Math.max(2, Math.min(10, (plot.w / Math.max(rows.length, 1)) * 0.72));
        for (const r of rows) {
          const lp = r[1]; if (!isN(lp)) continue;
          const x = tToX(r[0]);
          const ySplit = yLeft(lp);
          // Long % altta (0..lp) yeşil, Short % üstte (lp..100) kırmızı
          ctx.fillStyle = 'rgba(46, 189, 133, 0.72)';
          ctx.fillRect(x - barW / 2, ySplit, barW, plot.y + plot.h - ySplit);
          ctx.fillStyle = 'rgba(246, 70, 93, 0.68)';
          ctx.fillRect(x - barW / 2, plot.y, barW, ySplit - plot.y);
        }
        // %50 referans çizgisi
        const y50 = yLeft(50);
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.setLineDash([4, 3]);
        ctx.beginPath(); ctx.moveTo(plot.x, y50); ctx.lineTo(plot.x + plot.w, y50); ctx.stroke();
        ctx.setLineDash([]);

        // Long sınır vurgusu (ince açık çizgi)
        ctx.strokeStyle = 'rgba(255,255,255,0.75)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        let st = false;
        for (const r of rows) {
          if (!isN(r[1])) continue;
          const x = tToX(r[0]), y = yLeft(r[1]);
          if (!st) { ctx.moveTo(x, y); st = true; } else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
        drawLayerUnderlay(ctx, id, view, plot, C);
      } else if (id === 'basis') {
        const rows = visibleSlice(state.dataset.basis, view);
        if (!rows.length) return;
        const domL = computeDomain(rows.flatMap(r => [r[1], r[2]]), { padRatio: 0.12 });
        const domR = computeDomain(rows.map(r => r[4]), { extras: [0], padRatio: 0.15 });
        yLeft = mapY(domL); yRight = mapY(domR);
        drawAxes(ctx, view, plot, { dom: domL, fmt: fmtPx, color: C.warn }, { dom: domR, fmt: v => v.toFixed(2) + '%', color: C.cyan }, C, showTime, W, H);
        drawLayerUnderlay(ctx, id, view, plot, C);

        ctx.save();
        ctx.beginPath(); ctx.rect(plot.x, plot.y, plot.w, plot.h); ctx.clip();
        // Futures price alanı (sarı)
        ctx.beginPath();
        let firstX = null, lastX = null;
        for (const r of rows) {
          if (!isN(r[1])) continue;
          const x = tToX(r[0]), y = yLeft(r[1]);
          if (firstX == null) { ctx.moveTo(x, y); firstX = x; } else ctx.lineTo(x, y);
          lastX = x;
        }
        ctx.strokeStyle = C.warn;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        if (firstX != null && lastX != null) {
          ctx.lineTo(lastX, plot.y + plot.h);
          ctx.lineTo(firstX, plot.y + plot.h);
          ctx.closePath();
          ctx.fillStyle = 'rgba(240, 185, 11, 0.18)';
          ctx.fill();
        }
        // Index price çizgisi (beyaz)
        ctx.strokeStyle = C.white;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        let si = false;
        for (const r of rows) {
          if (!isN(r[2])) continue;
          const x = tToX(r[0]), y = yLeft(r[2]);
          if (!si) { ctx.moveTo(x, y); si = true; } else ctx.lineTo(x, y);
        }
        ctx.stroke();
        // Basis Rate % çizgisi (sağ eksen, camgöbeği)
        const y0 = yRight(0);
        if (y0 >= plot.y && y0 <= plot.y + plot.h) {
          ctx.strokeStyle = 'rgba(56,189,248,0.28)';
          ctx.setLineDash([3, 3]);
          ctx.beginPath(); ctx.moveTo(plot.x, y0); ctx.lineTo(plot.x + plot.w, y0); ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.strokeStyle = C.cyan;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        let sb = false;
        for (const r of rows) {
          if (!isN(r[4])) continue;
          const x = tToX(r[0]), y = yRight(r[4]);
          if (!sb) { ctx.moveTo(x, y); sb = true; } else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
      } else if (id === 'taker') {
        const rows = visibleSlice(state.dataset.taker, view);
        if (!rows.length) return;
        const domL = computeDomain(rows.flatMap(r => [r[1], r[2]]), { padRatio: 0.12, zeroFloor: true });
        const domR = computeDomain(rows.map(r => r[3]), { extras: [1], padRatio: 0.15 });
        yLeft = mapY(domL); yRight = mapY(domR);
        drawAxes(ctx, view, plot, { dom: domL, fmt: fmtCompact, color: C.mut }, { dom: domR, fmt: v => v.toFixed(2), color: C.warn }, C, showTime, W, H);
        drawLayerUnderlay(ctx, id, view, plot, C);

        ctx.save();
        ctx.beginPath(); ctx.rect(plot.x, plot.y, plot.w, plot.h); ctx.clip();
        const slot = plot.w / Math.max(rows.length, 1);
        const bw = Math.max(1.5, Math.min(5, slot * 0.36));
        for (const r of rows) {
          const x = tToX(r[0]);
          if (isN(r[1])) {
            const yb = yLeft(r[1]);
            ctx.fillStyle = 'rgba(46, 189, 133, 0.72)';
            ctx.fillRect(x - bw - 0.5, yb, bw, plot.y + plot.h - yb);
          }
          if (isN(r[2])) {
            const ys = yLeft(r[2]);
            ctx.fillStyle = 'rgba(246, 70, 93, 0.72)';
            ctx.fillRect(x + 0.5, ys, bw, plot.y + plot.h - ys);
          }
        }
        const y1 = yRight(1);
        if (y1 >= plot.y && y1 <= plot.y + plot.h) {
          ctx.strokeStyle = 'rgba(255,255,255,0.28)';
          ctx.setLineDash([4, 3]);
          ctx.beginPath(); ctx.moveTo(plot.x, y1); ctx.lineTo(plot.x + plot.w, y1); ctx.stroke();
          ctx.setLineDash([]);
        }
        const hasTrend = state.layers && Array.isArray(state.layers.takerTrend) && state.layers.takerTrend.length > 1;
        ctx.strokeStyle = hasTrend ? 'rgba(240, 185, 11, 0.28)' : C.warn;
        ctx.lineWidth = hasTrend ? 1.1 : 1.6;
        ctx.beginPath();
        let st = false;
        for (const r of rows) {
          if (!isN(r[3])) continue;
          const x = tToX(r[0]), y = yRight(r[3]);
          if (!st) { ctx.moveTo(x, y); st = true; } else ctx.lineTo(x, y);
        }
        ctx.stroke();

        // Taker Trend çizgisi (pürüzsüz EMA-6: >=1 yeşil, <1 kırmızı)
        if (hasTrend) {
          const tr = visibleSlice(state.layers.takerTrend, view);
          ctx.lineWidth = 2.1;
          for (let i = 1; i < tr.length; i++) {
            const a = tr[i - 1], b = tr[i];
            if (!isN(a[1]) || !isN(b[1])) continue;
            ctx.strokeStyle = b[1] >= 1 ? C.up : C.dn;
            ctx.beginPath();
            ctx.moveTo(tToX(a[0]), yRight(a[1]));
            ctx.lineTo(tToX(b[0]), yRight(b[1]));
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      drawAnnotations(ctx, id, view, plot, yLeft, yRight, C, W, H);
      drawCrosshair(ctx, view, plot, C, W, H);
    }

    function emitHover() {
      if (typeof onHover !== 'function') return;
      const t = state.hoverT;
      if (!isN(t)) { onHover(null, null); return; }
      const snap = {};
      for (const id of MAIN_CHARTS) snap[id] = nearestByTime(state.dataset[id], t);
      snap.fr = nearestByTime(sliceFunding14d(state.dataset.fr, state.dataset.liveFr), t);
      onHover(t, snap);
    }

    function drawAll() {
      state.raf = 0;
      for (const id of ALL_CHARTS) drawOne(id);
    }

    function requestDraw() {
      if (state.raf) return;
      if (typeof globalThis.requestAnimationFrame === 'function') state.raf = requestAnimationFrame(drawAll);
      else drawAll();
    }

    // Etkileşim bağlama (hover, tekerlek zoom, sürükle pan, çift tık sıfırla)
    const observers = [];
    for (const id of ALL_CHARTS) {
      const canvas = canvases[id];
      if (!canvas) continue;
      const plotX = () => {
        const r = canvas.getBoundingClientRect();
        const pad = padOf(r.width, r.height);
        return { x: pad.l, w: Math.max(1, r.width - pad.l - pad.r), rect: r };
      };
      canvas.addEventListener('mousemove', e => {
        const view = viewOf(id), full = fullOf(id);
        if (!view || !full) return;
        const p = plotX();
        const mx = e.clientX - p.rect.left;
        if (state.drag && state.drag.id === id) {
          const dx = e.clientX - state.drag.startX;
          const span = state.drag.origView[1] - state.drag.origView[0];
          const deltaMs = -(dx / p.w) * span;
          const next = panRange(state.drag.origView, full, deltaMs);
          if (id === 'fr') state.frView = next; else state.mainView = next;
          requestDraw();
          return;
        }
        const ratio = Math.min(1, Math.max(0, (mx - p.x) / p.w));
        state.hoverT = view[0] + (view[1] - view[0]) * ratio;
        state.hoverChart = id;
        emitHover();
        requestDraw();
      });
      canvas.addEventListener('mouseleave', () => {
        if (state.drag && state.drag.id === id) return;
        state.hoverT = null;
        state.hoverChart = null;
        emitHover();
        requestDraw();
      });
      canvas.addEventListener('mousedown', e => {
        const view = viewOf(id);
        if (!view || e.button !== 0) return;
        state.drag = { id, startX: e.clientX, origView: view.slice() };
        canvas.style.cursor = 'grabbing';
      });
      canvas.addEventListener('wheel', e => {
        const view = viewOf(id), full = fullOf(id);
        if (!view || !full) return;
        e.preventDefault();
        const p = plotX();
        const ratio = Math.min(1, Math.max(0, (e.clientX - p.rect.left - p.x) / p.w));
        const factor = e.deltaY > 0 ? 1.25 : 0.8;
        const minSpan = id === 'fr' ? 12 * 3600e3 : 30 * 60e3;
        const next = zoomRange(view, full, ratio, factor, minSpan);
        if (id === 'fr') state.frView = next; else state.mainView = next;
        requestDraw();
      }, { passive: false });
      canvas.addEventListener('dblclick', () => {
        if (id === 'fr' && state.frFull) state.frView = state.frFull.slice();
        else if (id !== 'fr' && state.mainFull) state.mainView = state.mainFull.slice();
        requestDraw();
      });
      if (typeof globalThis.ResizeObserver === 'function') {
        const ro = new ResizeObserver(() => requestDraw());
        ro.observe(canvas);
        observers.push(ro);
      }
    }
    if (typeof globalThis.addEventListener === 'function') {
      globalThis.addEventListener('mouseup', () => {
        if (!state.drag) return;
        const c = canvases[state.drag.id];
        if (c) c.style.cursor = '';
        state.drag = null;
      });
    }

    return {
      setDataset(nextDs, { resetViews = false } = {}) {
        state.dataset = { ...state.dataset, ...nextDs };
        recomputeDomains(resetViews);
        requestDraw();
      },
      setAnnotations(ann) {
        state.annotations = ann || {};
        requestDraw();
      },
      setLayers(layerData) {
        state.layers = layerData || null;
        requestDraw();
      },
      setOptions({ showStrategy, showCandles } = {}) {
        if (typeof showStrategy === 'boolean') state.showStrategy = showStrategy;
        if (typeof showCandles === 'boolean') {
          state.showCandles = showCandles;
          recomputeDomains(false);
        }
        requestDraw();
      },
      resetViews() {
        recomputeDomains(true);
        requestDraw();
      },
      redraw: requestDraw,
      destroy() {
        for (const ro of observers) ro.disconnect();
      },
    };
  }

  const api = {
    createChartGroup,
    nearestByTime,
    zoomRange,
    panRange,
    computeDomain,
    clampLabelBox,
    sliceFunding14d,
    fmtTrTime,
    fmtCompact,
    fmtPx,
    MAIN_CHARTS,
    ALL_CHARTS,
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.TerminalVeriCharts = api;
})();
