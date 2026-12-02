'use strict';
// Botlar Terminal — Grafik üzerinde Tasfiye (Likidasyon) & Balina İşlem baloncuk katmanı (DOM bağımsız).
// Mevcut /api/t/akis ve SSE akışından (S.liqC, S.big) çalışır; ek Binance isteği atmaz.
// Testler: node db/test-flow-overlay.cjs
(function () {
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  function fmtUsd(v) {
    if (!Number.isFinite(v)) return '$0';
    const a = Math.abs(v);
    if (a >= 1e9) return '$' + (a / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return '$' + (a / 1e6).toFixed(2) + 'M';
    if (a >= 1e3) return '$' + (a / 1e3).toFixed(a >= 1e5 ? 0 : 1) + 'K';
    return '$' + a.toFixed(0);
  }

  function bsT(candles, t) {
    let lo = 0, hi = candles.length - 1, r = -1;
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      if (candles[m][0] <= t) { r = m; lo = m + 1; }
      else hi = m - 1;
    }
    return r;
  }

  function bubbleRadius(usd) {
    const k = Math.max(1, (Number(usd) || 0) / 1000);
    return clamp(4.5 + Math.log10(k) * 3.8, 4.5, 16);
  }

  // Aynı mum içinde biriken tasfiye ve balina olaylarını kümele
  function clusterEvents(candles, liqList, bigList, i0, i1, ivMs) {
    const n = Array.isArray(candles) ? candles.length : 0;
    if (!n || i0 >= i1) return [];
    const out = [];
    const maxLag = Math.max(ivMs || 300e3, 60e3) * 1.5;

    if (Array.isArray(liqList) && liqList.length) {
      const map = new Map();
      for (const x of liqList) {
        if (!Array.isArray(x) || x.length < 3) continue;
        const t = Number(x[0]), side = x[1] === 'S' ? 'S' : 'L', usd = Number(x[2]);
        if (!Number.isFinite(t) || !Number.isFinite(usd) || usd <= 0) continue;
        const idx = bsT(candles, t);
        if (idx < i0 || idx >= i1 || idx < 0) continue;
        if (idx === n - 1 && t - candles[idx][0] > maxLag) continue;
        const key = idx + ':' + side;
        let g = map.get(key);
        if (!g) {
          g = { idx, kind: 'liq', side, usd: 0, count: 0, t, price: side === 'L' ? candles[idx][3] : candles[idx][2] };
          map.set(key, g);
        }
        g.usd += usd;
        g.count += 1;
        if (t > g.t) g.t = t;
      }
      for (const g of map.values()) out.push(g);
    }

    if (Array.isArray(bigList) && bigList.length) {
      const map = new Map();
      for (const b of bigList) {
        if (!Array.isArray(b) || b.length < 4) continue;
        const t = Number(b[0]), px = Number(b[1]), usd = Number(b[2]), side = Number(b[3]) >= 0 ? 'B' : 'S';
        if (!Number.isFinite(t) || !Number.isFinite(px) || !Number.isFinite(usd) || usd <= 0) continue;
        const idx = bsT(candles, t);
        if (idx < i0 || idx >= i1 || idx < 0) continue;
        if (idx === n - 1 && t - candles[idx][0] > maxLag) continue;
        const key = idx + ':' + side;
        let g = map.get(key);
        if (!g) {
          g = { idx, kind: 'big', side, usd: 0, wpx: 0, count: 0, t, price: px };
          map.set(key, g);
        }
        g.usd += usd;
        g.wpx += px * usd;
        g.count += 1;
        if (t > g.t) g.t = t;
      }
      for (const g of map.values()) {
        g.price = g.usd > 0 ? g.wpx / g.usd : g.price;
        out.push(g);
      }
    }
    return out;
  }

  function drawAll(ctx, candles, ivMs, g, opt = {}) {
    if (!ctx || !g || !Array.isArray(candles) || !candles.length) return [];
    const showLiq = !!opt.showLiq, showBig = !!opt.showBig;
    if (!showLiq && !showBig) return [];
    const clusters = clusterEvents(candles, showLiq ? opt.liq : null, showBig ? opt.big : null, g.i0, g.i1, ivMs);
    if (!clusters.length) return [];

    const X = i => (i - g.L + 0.5) * g.barW;
    const Y = p => g.top1 + (g.hi - p) / (g.hi - g.lo) * (g.bot1 - g.top1);
    const hits = Array.isArray(opt.hits) ? opt.hits : [];

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, g.plotW, g.bot1 + 3);
    ctx.clip();

    for (const ev of clusters) {
      const x = X(ev.idx), y = Y(ev.price);
      if (!Number.isFinite(x) || !Number.isFinite(y) || y < -20 || y > g.bot1 + 20) continue;
      const r = bubbleRadius(ev.usd);

      if (ev.kind === 'liq') {
        const isLongLiq = ev.side === 'L';
        const stroke = isLongLiq ? '#ff6b4a' : '#22d3ee';
        const fill = isLongLiq ? 'rgba(255, 107, 74, 0.28)' : 'rgba(34, 211, 238, 0.26)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = stroke;
        ctx.stroke();

        if (r >= 9.5) {
          ctx.font = '700 9px "Cascadia Mono",Consolas,monospace';
          ctx.fillStyle = '#fff';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(fmtUsd(ev.usd).replace('$', ''), x, y);
        }

        hits.push({
          x,
          y,
          items: [{
            dir: isLongLiq ? 'down' : 'up',
            name: isLongLiq ? '💥 Long Tasfiyesi' : '💥 Short Tasfiyesi',
            strategy: `${fmtUsd(ev.usd)}${ev.count > 1 ? ` (${ev.count} olay)` : ''}`,
            n: 1,
            t: ev.t,
          }],
        });
      } else {
        const isBuy = ev.side === 'B';
        const stroke = isBuy ? '#22c993' : '#f6465d';
        const fill = isBuy ? 'rgba(34, 201, 147, 0.30)' : 'rgba(246, 70, 93, 0.30)';
        const dr = Math.max(4.5, r * 0.85);
        ctx.beginPath();
        ctx.moveTo(x, y - dr);
        ctx.lineTo(x + dr, y);
        ctx.lineTo(x, y + dr);
        ctx.lineTo(x - dr, y);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = stroke;
        ctx.stroke();

        hits.push({
          x,
          y,
          items: [{
            dir: isBuy ? 'up' : 'down',
            name: isBuy ? '🐋 Balina Alış' : '🐋 Balina Satış',
            strategy: `${fmtUsd(ev.usd)}${ev.count > 1 ? ` (${ev.count} işlem)` : ''}`,
            n: 1,
            t: ev.t,
          }],
        });
      }
    }

    ctx.restore();
    return clusters;
  }

  const api = Object.freeze({ fmtUsd, bubbleRadius, clusterEvents, drawAll });
  globalThis.TerminalFlowOverlay = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})();
