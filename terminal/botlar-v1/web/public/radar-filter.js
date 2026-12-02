'use strict';
// Botlar Terminal — İzleme listesi için "Fırsat Radarı" süzgeç ve sıralama motoru (DOM bağımsız).
// Mevcut /api/t/tarama ve /api/t/tickers verisini kullanır; ek Binance isteği atmaz.
// Testler: node db/test-radar.cjs
(function () {
  const RADARS = Object.freeze([
    { id: 'liq', label: '⚡ Tasfiye', title: 'Son 1 saatte en çok tasfiye olan coinler (yorulma adayları)' },
    { id: 'fr', label: '💸 Aşırı FR', title: 'Funding Rate |FR| ≥ %0.05 olan squeeze adayları' },
    { id: 'm5', label: '🔥 5dk Patlama', title: 'Son 5 dk sert hareket + alış/satış dengesizliği' },
    { id: 'btc', label: '🧭 BTC Ayrışma', title: 'BTC yönüne göre en güçlü pozitif/negatif göreceli güç (RS)' },
  ]);

  function fmtUsd(v) {
    if (!Number.isFinite(v)) return '$0';
    const a = Math.abs(v);
    if (a >= 1e6) return '$' + (a / 1e6).toFixed(1) + 'M';
    if (a >= 1e3) return '$' + (a / 1e3).toFixed(0) + 'K';
    return '$' + a.toFixed(0);
  }

  function filterAndRank(radarId, keys, { tick = {}, zt = null } = {}) {
    if (!radarId || !Array.isArray(keys)) return null;
    const zr = (zt && zt.rows) || {};
    const out = [];

    if (radarId === 'liq') {
      for (const s of keys) {
        const r = zr[s];
        if (!r) continue;
        const lqL = Number(r[4]) || 0, lqS = Number(r[5]) || 0, tot = lqL + lqS;
        if (tot <= 0) continue;
        const dom = lqL >= lqS ? 'L' : 'S';
        out.push({
          s,
          score: tot,
          badge: `${dom} ${fmtUsd(tot)}`,
          tone: dom === 'L' ? 'dn' : 'up',
          tip: `1s Tasfiye: Long ${fmtUsd(lqL)} · Short ${fmtUsd(lqS)}`,
        });
      }
      out.sort((a, b) => b.score - a.score);
      return out;
    }

    if (radarId === 'fr') {
      const collect = thr => {
        const arr = [];
        for (const s of keys) {
          const r = zr[s];
          const fr = r ? Number(r[3]) : NaN;
          if (!Number.isFinite(fr) || Math.abs(fr) < thr) continue;
          arr.push({
            s,
            score: Math.abs(fr),
            badge: `${fr > 0 ? '+' : '−'}${Math.abs(fr).toFixed(3)}%`,
            tone: fr > 0 ? 'up' : 'dn',
            tip: `Funding Rate: ${fr > 0 ? '+' : ''}${fr.toFixed(4)}%`,
          });
        }
        return arr;
      };
      let arr = collect(0.05);
      if (!arr.length) arr = collect(0.02);
      arr.sort((a, b) => b.score - a.score);
      return arr;
    }

    if (radarId === 'm5') {
      for (const s of keys) {
        const r = zr[s];
        if (!r) continue;
        const m5 = Number(r[0]), b5 = Number(r[1]);
        if (!Number.isFinite(m5)) continue;
        const imb = Number.isFinite(b5) ? Math.abs(b5 - 50) : 0;
        if (Math.abs(m5) < 0.45 && imb < 15) continue;
        const score = Math.abs(m5) * (1 + imb / 40);
        out.push({
          s,
          score,
          badge: `${m5 > 0 ? '+' : '−'}${Math.abs(m5).toFixed(1)}%`,
          tone: m5 >= 0 ? 'up' : 'dn',
          tip: `5dk değişim: ${m5 > 0 ? '+' : ''}${m5.toFixed(2)}%${Number.isFinite(b5) ? ` · Alış %${b5.toFixed(0)}` : ''}`,
        });
      }
      out.sort((a, b) => b.score - a.score);
      return out;
    }

    if (radarId === 'btc') {
      const btcZ = zr.BTCUSDT, btcT = tick.BTCUSDT;
      const use5m = btcZ && Number.isFinite(Number(btcZ[0]));
      const btcRef = use5m ? Number(btcZ[0]) : (btcT && Number.isFinite(Number(btcT[1])) ? Number(btcT[1]) : NaN);
      if (!Number.isFinite(btcRef)) return [];
      for (const s of keys) {
        if (s === 'BTCUSDT') continue;
        const t = tick[s];
        const vol = t ? Number(t[2]) : NaN;
        if (Number.isFinite(vol) && vol < 5e6) continue; // düşük likiditeli pariteleri ele
        const val = use5m ? (zr[s] ? Number(zr[s][0]) : NaN) : (t ? Number(t[1]) : NaN);
        if (!Number.isFinite(val)) continue;
        const rs = val - btcRef;
        if (Math.abs(rs) < (use5m ? 0.5 : 3.0)) continue;
        // BTC'ye zıt yönde hareket eden ayrışmalara küçük öncelik bonusu
        const opp = (btcRef < 0 && val > 0) || (btcRef > 0 && val < 0);
        const score = Math.abs(rs) * (opp ? 1.35 : 1);
        out.push({
          s,
          score,
          badge: `RS ${rs > 0 ? '+' : '−'}${Math.abs(rs).toFixed(1)}%`,
          tone: rs >= 0 ? 'up' : 'dn',
          tip: `BTC (${use5m ? '5dk' : '24s'}): ${btcRef > 0 ? '+' : ''}${btcRef.toFixed(2)}% · ${s}: ${val > 0 ? '+' : ''}${val.toFixed(2)}%`,
        });
      }
      out.sort((a, b) => b.score - a.score);
      return out;
    }

    return null;
  }

  const api = Object.freeze({ RADARS, filterAndRank });
  globalThis.TerminalRadar = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})();
