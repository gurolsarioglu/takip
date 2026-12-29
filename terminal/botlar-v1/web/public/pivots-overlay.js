'use strict';
// TradingView "Pivot Points Standard — Traditional · Auto" katmanı.
// Saf hesap + canvas çizimi + önbellekli üst zaman dilimi yöneticisi. Bot motoruna ve lib/pivot.cjs'ye dokunmaz.
// Testler: node db/test-pivots.cjs
(function (root) {
  const isN = Number.isFinite;
  const LEVELS = ['P', 'R1', 'S1', 'R2', 'S2', 'R3', 'S3', 'R4', 'S4', 'R5', 'S5'];
  const DEFAULT_STYLE = {
    colorP: '#f59e0b',
    colorR: '#f23645',
    colorS: '#089981',
    width: 1.5,
    dashed: false,
    hideLowTf: true,
  };
  const PRESETS = {
    default: { colorP: '#f59e0b', colorR: '#f23645', colorS: '#089981' },
    tvAmber: { colorP: '#f59e0b', colorR: '#f59e0b', colorS: '#f59e0b' },
  };
  const HEX_RE = /^#[0-9a-fA-F]{6}$/;

  function normalizeStyle(raw) {
    const o = raw && typeof raw === 'object' ? raw : {};
    const hex = (v, fb) => (typeof v === 'string' && HEX_RE.test(v.trim()) ? v.trim().toLowerCase() : fb);
    const wRaw = Number(o.width);
    const width = isN(wRaw) ? Math.min(3, Math.max(1, Math.round(wRaw * 2) / 2)) : DEFAULT_STYLE.width;
    return {
      colorP: hex(o.colorP, DEFAULT_STYLE.colorP),
      colorR: hex(o.colorR, DEFAULT_STYLE.colorR),
      colorS: hex(o.colorS, DEFAULT_STYLE.colorS),
      width,
      dashed: typeof o.dashed === 'boolean' ? o.dashed : DEFAULT_STYLE.dashed,
      hideLowTf: typeof o.hideLowTf === 'boolean' ? o.hideLowTf : DEFAULT_STYLE.hideLowTf,
    };
  }

  // TradingView Pivot Points Standard → Auto zaman dilimi eşleşmesi
  function autoAnchorFor(chartTf) {
    if (chartTf === '1m' || chartTf === '5m' || chartTf === '15m') return { anchor: '1D', fetchIv: '1d', limit: 35 };
    if (chartTf === '1h' || chartTf === '4h') return { anchor: '1W', fetchIv: '1w', limit: 30 };
    if (chartTf === '1d') return { anchor: '1M', fetchIv: '1M', limit: 24 };
    return { anchor: '12M', fetchIv: '1M', limit: 120 };
  }

  function shouldShowOnTf(chartTf, style) {
    const st = style || DEFAULT_STYLE;
    if (st.hideLowTf && (chartTf === '1m' || chartTf === '5m')) return false;
    return true;
  }

  function periodEnd(t, anchor) {
    if (anchor === '1D') return t + 86400e3;
    if (anchor === '1W') return t + 7 * 86400e3;
    const d = new Date(t);
    if (anchor === '1M') return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
    return Date.UTC(d.getUTCFullYear() + 1, 0, 1);
  }

  // Yıllık (12M) pivotlar için aylık mumları UTC yılına göre birleştirir
  function aggregateYearly(monthlyBars) {
    if (!Array.isArray(monthlyBars) || !monthlyBars.length) return [];
    const byYear = new Map();
    for (const r of monthlyBars) {
      if (!r || !isN(r[0]) || !isN(r[2]) || !isN(r[3]) || !isN(r[4])) continue;
      const y = new Date(r[0]).getUTCFullYear();
      const yStart = Date.UTC(y, 0, 1);
      const cur = byYear.get(y);
      if (!cur) byYear.set(y, [yStart, r[1], r[2], r[3], r[4]]);
      else {
        if (r[2] > cur[2]) cur[2] = r[2];
        if (r[3] < cur[3]) cur[3] = r[3];
        cur[4] = r[4];
      }
    }
    return [...byYear.values()].sort((a, b) => a[0] - b[0]);
  }

  // TradingView Traditional formülleri (P, R1–R5, S1–S5)
  function calcTraditional(bar) {
    const h = Array.isArray(bar) ? bar[2] : bar?.high;
    const l = Array.isArray(bar) ? bar[3] : bar?.low;
    const c = Array.isArray(bar) ? bar[4] : bar?.close;
    if (!isN(h) || !isN(l) || !isN(c) || h < l) return null;
    const P = (h + l + c) / 3;
    const rng = h - l;
    const pos = v => (isN(v) && v > 0 ? v : NaN);
    return {
      P: pos(P),
      R1: pos(2 * P - l),
      S1: pos(2 * P - h),
      R2: pos(P + rng),
      S2: pos(P - rng),
      R3: pos(2 * P + (h - 2 * l)),
      S3: pos(2 * P - (2 * h - l)),
      R4: pos(3 * P + (h - 3 * l)),
      S4: pos(3 * P - (3 * h - l)),
      R5: pos(4 * P + (h - 4 * l)),
      S5: pos(4 * P - (4 * h - l)),
    };
  }

  // Tamamlanmış dönem mumlarından basamaklı geçmiş + aktif pivot segmentleri üretir.
  // bars[k] tamamlanmış döneminin H/L/C değeri, bars[k+1] dönemi boyunca geçerli pivotları belirler.
  function buildSegments(rawBars, anchor, opts) {
    const o = opts || {};
    const maxBack = o.maxBack || 15;
    const nowMs = isN(o.now) ? o.now : Date.now();
    const bars = anchor === '12M' ? aggregateYearly(rawBars) : (Array.isArray(rawBars) ? rawBars : []);
    if (!bars.length) return [];

    const segs = [];
    for (let k = 0; k < bars.length - 1; k++) {
      const src = bars[k], nxt = bars[k + 1];
      const levels = calcTraditional(src);
      if (!levels) continue;
      const start = nxt[0];
      const end = periodEnd(start, anchor);
      segs.push({ anchor, start, end, isCurrent: false, sourceT: src[0], levels });
    }
    // Son mum zaten kapanmışsa (ör. UTC gece yarısı geçiş anı), ondan doğan yeni güncel dönemi ekle
    const last = bars[bars.length - 1];
    const lastEnd = periodEnd(last[0], anchor);
    if (lastEnd <= nowMs) {
      const levels = calcTraditional(last);
      if (levels) {
        segs.push({ anchor, start: lastEnd, end: periodEnd(lastEnd, anchor), isCurrent: true, sourceT: last[0], levels });
      }
    } else if (segs.length) {
      segs[segs.length - 1].isCurrent = true;
    }

    return segs.length > maxBack ? segs.slice(-maxBack) : segs;
  }

  function bsFirstGe(rows, t) {
    let lo = 0, hi = rows.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (rows[mid][0] < t) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  function colorForKey(key, style) {
    if (key === 'P') return style.colorP;
    return key.charCodeAt(0) === 82 ? style.colorR : style.colorS;
  }

  function drawChart(ch, segments, opts) {
    ch._pivLines = [];
    if (!segments || !segments.length || !ch || !ch.g || !ch.data || !ch.data.length) return;
    const { style: rawStyle, fmtPx, pillBg } = opts || {};
    const style = normalizeStyle(rawStyle);
    const c = ch.ctx, d = ch.data, n = d.length, g = ch.g;
    const { L, barW, plotW, top1, bot1, lo, hi } = g;
    const X = i => (i - L + 0.5) * barW;
    const Y = p => top1 + (hi - p) / (hi - lo) * (bot1 - top1);

    c.save();
    c.beginPath();
    c.rect(0, top1 - 4, plotW, bot1 - top1 + 8);
    c.clip();

    const dash = style.dashed ? [5, 4] : [];
    const pillFill = pillBg || 'rgba(12, 14, 18, .82)';

    for (const seg of segments) {
      const iStart = bsFirstGe(d, seg.start);
      if (iStart >= n) continue;
      let x0 = X(iStart) - barW * 0.5;
      let x1;
      if (seg.isCurrent) {
        x1 = plotW;
      } else {
        const iEnd = bsFirstGe(d, seg.end);
        if (iEnd <= 0) continue;
        x1 = iEnd < n ? X(iEnd) - barW * 0.5 : plotW;
      }
      if (x1 <= 0 || x0 >= plotW) continue;
      const cx0 = Math.max(0, x0);
      const cx1 = Math.min(plotW, x1);
      const segW = cx1 - cx0;
      if (segW < 2) continue;

      const usedRightYs = [];
      const usedLeftYs = [];

      for (const key of LEVELS) {
        const val = seg.levels[key];
        if (!isN(val)) continue;
        const yRaw = Y(val);
        if (yRaw < top1 - 2 || yRaw > bot1 + 2) continue;
        const y = Math.round(yRaw) + 0.5;
        const col = colorForKey(key, style);

        c.globalAlpha = seg.isCurrent ? 0.92 : 0.42;
        c.strokeStyle = col;
        c.lineWidth = seg.isCurrent
          ? (key === 'P' ? Math.min(3.5, style.width + 0.4) : style.width)
          : Math.max(1, style.width - 0.3);
        c.setLineDash(dash);
        c.beginPath();
        c.moveTo(cx0, y);
        c.lineTo(cx1, y);
        c.stroke();
        c.setLineDash([]);

        ch._pivLines.push({ x0: cx0, x1: cx1, y: yRaw, key, price: val, anchor: seg.anchor, isCurrent: seg.isCurrent, sourceT: seg.sourceT });

        // Etiketler: aktif dönemde sağda "P (1W) 0.009420" / "R1 0.010150", geçmiş dönemlerde solda kısa "P" / "R1"
        if (seg.isCurrent) {
          const canRight = usedRightYs.every(uy => Math.abs(uy - yRaw) >= 13);
          if (canRight && segW >= 46) {
            usedRightYs.push(yRaw);
            const tag = key === 'P' ? `P (${seg.anchor})` : key;
            const txt = segW >= 115 && typeof fmtPx === 'function' ? `${tag}  ${fmtPx(val)}` : tag;
            const tw = c.measureText(txt).width;
            const bx = Math.max(cx0 + 2, plotW - tw - 10);
            const ly = Math.max(top1 + 7, Math.min(bot1 - 7, yRaw - 8));
            c.globalAlpha = 0.88;
            c.fillStyle = pillFill;
            c.fillRect(Math.round(bx - 3), Math.round(ly - 6.5), Math.ceil(tw + 6), 13);
            c.globalAlpha = 1;
            c.fillStyle = col;
            c.textAlign = 'left';
            c.fillText(txt, bx, ly);
          }
          // Aktif dönemin sol başı ekrandaysa ve yeterince genişse sol tarafa küçük seviye kodu
          if (x0 >= 2 && segW >= 150 && usedLeftYs.every(uy => Math.abs(uy - yRaw) >= 13)) {
            usedLeftYs.push(yRaw);
            const ly = Math.max(top1 + 7, Math.min(bot1 - 7, yRaw - 7));
            c.globalAlpha = 0.72;
            c.fillStyle = col;
            c.textAlign = 'left';
            c.fillText(key, cx0 + 4, ly);
          }
        } else if (segW >= 32 && usedLeftYs.every(uy => Math.abs(uy - yRaw) >= 12)) {
          usedLeftYs.push(yRaw);
          const ly = Math.max(top1 + 7, Math.min(bot1 - 7, yRaw - 7));
          c.globalAlpha = 0.65;
          c.fillStyle = col;
          c.textAlign = 'left';
          c.fillText(key, cx0 + 3, ly);
        }
      }
    }

    c.globalAlpha = 1;
    c.lineWidth = 1;
    c.setLineDash([]);
    c.restore();
  }

  function hitTest(ch, mx, my) {
    const lines = ch && ch._pivLines;
    if (!lines || !lines.length) return null;
    let best = null, bestDist = 6;
    for (const ln of lines) {
      if (mx < ln.x0 - 2 || mx > ln.x1 + 2) continue;
      const dist = Math.abs(my - ln.y);
      if (dist < bestDist) { bestDist = dist; best = ln; }
    }
    return best;
  }

  function createManager({ api, store, paused, onUpdate }) {
    const TTL = 10 * 60e3;
    const cache = new Map(); // "SYM|fetchIv|limit" -> { at, bars, busy }
    let style = normalizeStyle(store ? store.get('pivStyle', null) : null);

    function saveStyle() {
      if (store) store.set('pivStyle', style);
      if (typeof onUpdate === 'function') onUpdate();
    }

    function getStyle() { return Object.assign({}, style); }

    function setStyle(patch) {
      style = normalizeStyle(Object.assign({}, style, patch || {}));
      saveStyle();
      return getStyle();
    }

    function applyPreset(name) {
      const p = PRESETS[name];
      if (!p) return getStyle();
      return setStyle(p);
    }

    function resetStyle() {
      style = normalizeStyle(DEFAULT_STYLE);
      saveStyle();
      return getStyle();
    }

    function getSegments(sym, chartTf) {
      if (!sym || !chartTf || !shouldShowOnTf(chartTf, style)) return null;
      const { anchor, fetchIv, limit } = autoAnchorFor(chartTf);
      const key = `${sym}|${fetchIv}|${limit}`;
      let ent = cache.get(key);
      const now = Date.now();
      if (!ent) cache.set(key, ent = { at: 0, bars: null, busy: false });
      if (!ent.busy && (!ent.bars || now - ent.at > TTL) && !(paused && paused())) {
        ent.busy = true;
        api(`/api/t/klines?symbol=${encodeURIComponent(sym)}&interval=${fetchIv}&limit=${limit}`)
          .then(rows => {
            if (Array.isArray(rows) && rows.length) {
              ent.bars = rows;
              ent.at = Date.now();
              if (typeof onUpdate === 'function') onUpdate();
            }
          })
          .catch(() => { ent.at = Date.now() - TTL + 30e3; })
          .finally(() => { ent.busy = false; });
      }
      return ent.bars ? buildSegments(ent.bars, anchor, { maxBack: 15, now }) : null;
    }

    function invalidate(sym) {
      if (!sym) { cache.clear(); return; }
      for (const k of cache.keys()) if (k.startsWith(sym + '|')) cache.delete(k);
    }

    return { getStyle, setStyle, applyPreset, resetStyle, getSegments, invalidate };
  }

  const apiObj = {
    LEVELS, DEFAULT_STYLE, PRESETS,
    normalizeStyle, autoAnchorFor, shouldShowOnTf, periodEnd,
    aggregateYearly, calcTraditional, buildSegments,
    drawChart, hitTest, createManager,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = apiObj;
  if (root) root.TerminalPivots = apiObj;
})(typeof globalThis !== 'undefined' ? globalThis : this);
