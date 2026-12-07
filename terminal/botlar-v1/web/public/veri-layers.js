'use strict';
// Binance Vadeli Veri Ekranı modüler katman motoru (DOM / Canvas / ağ bağımsız).
// Tarayıcıda veri.html yükler (globalThis.TerminalVeriLayers); Node testleri require ile doğrular.
(function () {
  const isN = Number.isFinite;
  const HOUR_MS = 3600e3;

  const resolveLiveFundingTime = (liveFr, lastFrT) => {
    const eng = typeof module === 'object' && module.exports
      ? require('./data-engine.js')
      : globalThis.TerminalDataEngine;
    if (eng && typeof eng.resolveLiveFundingTime === 'function') return eng.resolveLiveFundingTime(liveFr, lastFrT);
    if (!liveFr) return null;
    if (isN(liveFr.t)) return liveFr.t;
    if (isN(liveFr.nextFunding)) return liveFr.nextFunding;
    return isN(lastFrT) ? lastFrT + ((liveFr.intervalHours || 8) * HOUR_MS) : null;
  };

  const LAYERS = Object.freeze([
    {
      id: 'dropConfluence',
      group: 'combo',
      label: 'Düşüş Birleşimi (OI + 3/4)',
      desc: 'OI ≥%3 çıkış (zorunlu) + Funding soğuma + Basis daralma + Taker satış',
    },
    {
      id: 'squeezeConfluence',
      group: 'combo',
      label: 'Yükseliş / Squeeze Birleşimi',
      desc: 'Negatif Funding (zorunlu) + OI yığılma + Basis toparlanma + Taker alım',
    },
    {
      id: 'oiRegime',
      group: 'visual',
      label: 'OI × Fiyat Rejim Şeridi',
      desc: 'OI dibinde 5 px şerit (taze alım / kapanma / short)',
    },
    {
      id: 'takerTrend',
      group: 'visual',
      label: 'Taker Trend Çizgisi',
      desc: '7. kartta pürüzsüz ortalama (1.0 üstü yeşil, altı kırmızı)',
    },
    {
      id: 'extremeZones',
      group: 'visual',
      label: 'Aşırı Funding / Basis Gölgesi',
      desc: 'Aşırı şişme ve panik bölgelerinde hafif vurgu',
    },
  ]);

  const REGIME_META = Object.freeze({
    L:  Object.freeze({ code: 'L',  label: 'Taze Long',     color: '#2ebd85' }),
    SC: Object.freeze({ code: 'SC', label: 'Short Kapanma', color: '#f59e0b' }),
    S:  Object.freeze({ code: 'S',  label: 'Yeni Short',    color: '#f6465d' }),
    LC: Object.freeze({ code: 'LC', label: 'Long Boşalma',  color: '#38bdf8' }),
  });

  const WIN_BARS = { '5m': 24, '15m': 24, '30m': 24, '1h': 24, '2h': 20, '4h': 18, '6h': 14, '12h': 12, '1d': 10 };

  function medianStep(rows) {
    if (!rows || rows.length < 2) return HOUR_MS;
    const diffs = [];
    for (let i = 1; i < Math.min(rows.length, 30); i++) {
      const d = rows[i][0] - rows[i - 1][0];
      if (d > 0) diffs.push(d);
    }
    if (!diffs.length) return HOUR_MS;
    diffs.sort((a, b) => a - b);
    return diffs[diffs.length >> 1];
  }

  // Zaman damgası <= t olan en son satırı ikili aramayla bulur (ileriye bakma yok)
  function lastAtOrBefore(rows, t) {
    if (!rows || !rows.length || !isN(t)) return -1;
    let lo = 0, hi = rows.length - 1, ans = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (rows[mid][0] <= t) { ans = mid; lo = mid + 1; }
      else hi = mid - 1;
    }
    return ans;
  }

  function mergeBands(points, stepMs) {
    if (!points.length) return [];
    const half = stepMs * 0.5;
    const maxGap = stepMs * 1.6;
    const out = [];
    let cur = { t1: points[0].t - half, t2: points[0].t + half, count: points[0].count, lastT: points[0].t };
    for (let i = 1; i < points.length; i++) {
      const p = points[i];
      if (p.t - cur.lastT <= maxGap) {
        cur.t2 = p.t + half;
        cur.lastT = p.t;
        if (p.count > cur.count) cur.count = p.count;
      } else {
        out.push({ t1: cur.t1, t2: cur.t2, count: cur.count });
        cur = { t1: p.t - half, t2: p.t + half, count: p.count, lastT: p.t };
      }
    }
    out.push({ t1: cur.t1, t2: cur.t2, count: cur.count });
    return out;
  }

  function mergeZones(rows, stepMs, classify) {
    if (!rows || !rows.length) return [];
    const half = stepMs * 0.5;
    const maxGap = stepMs * 1.8;
    const out = [];
    let cur = null;
    for (const r of rows) {
      const tone = classify(r);
      if (!tone) {
        if (cur) { out.push({ t1: cur.t1, t2: cur.t2, tone: cur.tone }); cur = null; }
        continue;
      }
      if (cur && cur.tone === tone && r[0] - cur.lastT <= maxGap) {
        cur.t2 = r[0] + half;
        cur.lastT = r[0];
      } else {
        if (cur) out.push({ t1: cur.t1, t2: cur.t2, tone: cur.tone });
        cur = { t1: r[0] - half, t2: r[0] + half, tone, lastT: r[0] };
      }
    }
    if (cur) out.push({ t1: cur.t1, t2: cur.t2, tone: cur.tone });
    return out;
  }

  function buildFrSeries(frRows, liveFr) {
    const out = Array.isArray(frRows)
      ? frRows.filter(r => Array.isArray(r) && isN(r[0]) && isN(r[1])).map(r => [r[0], r[1]])
      : [];
    if (liveFr && isN(liveFr.ratePct)) {
      const lastT = out.length ? out[out.length - 1][0] : null;
      const lt = resolveLiveFundingTime(liveFr, lastT);
      if (isN(lt) && (!out.length || lt > out[out.length - 1][0])) out.push([lt, liveFr.ratePct]);
    }
    return out;
  }

  function computeOiRegime(oi, basis) {
    if (!oi || oi.length < 2) return [];
    const basisMap = new Map();
    if (Array.isArray(basis)) {
      for (const b of basis) if (Array.isArray(b) && isN(b[0]) && isN(b[1])) basisMap.set(b[0], b[1]);
    }
    const priceAt = r => {
      const bp = basisMap.get(r[0]);
      if (isN(bp) && bp > 0) return bp;
      return isN(r[1]) && r[1] > 0 && isN(r[2]) && r[2] > 0 ? r[2] / r[1] : NaN;
    };
    const out = [];
    for (let i = 1; i < oi.length; i++) {
      const prev = oi[i - 1], cur = oi[i];
      const p0 = priceAt(prev), p1 = priceAt(cur);
      const q0 = prev[1], q1 = cur[1];
      if (!isN(p0) || !isN(p1) || !isN(q0) || !isN(q1)) continue;
      const priceUp = p1 >= p0;
      const oiUp = q1 >= q0;
      const code = priceUp ? (oiUp ? 'L' : 'SC') : (oiUp ? 'S' : 'LC');
      out.push([cur[0], code]);
    }
    return out;
  }

  function computeTakerTrend(taker, period = 6) {
    if (!Array.isArray(taker) || !taker.length) return [];
    const a = 2 / (period + 1);
    let ema = NaN;
    const out = [];
    for (const r of taker) {
      if (!Array.isArray(r) || !isN(r[0]) || !isN(r[3])) continue;
      ema = isN(ema) ? a * r[3] + (1 - a) * ema : r[3];
      out.push([r[0], ema]);
    }
    return out;
  }

  function evaluateConfluence(ds, mode) {
    const oi = Array.isArray(ds.oi) ? ds.oi.filter(r => isN(r[0]) && isN(r[1]) && isN(r[2]) && r[1] > 0 && r[2] > 0) : [];
    const basis = Array.isArray(ds.basis) ? ds.basis.filter(r => isN(r[0]) && isN(r[4])) : [];
    const taker = Array.isArray(ds.taker) ? ds.taker.filter(r => isN(r[0]) && isN(r[3])) : [];
    const topPos = Array.isArray(ds.topPos) ? ds.topPos.filter(r => isN(r[0]) && isN(r[1])) : [];
    const globAcc = Array.isArray(ds.globAcc) ? ds.globAcc.filter(r => isN(r[0]) && isN(r[1])) : [];
    const fr = buildFrSeries(ds.fr, ds.liveFr);

    const timeline = oi.length >= 5 ? oi : (basis.length >= 5 ? basis : taker);
    const empty = {
      bands: [],
      barCounts: [],
      current: { count: 0, total: 0, bandReady: false, dots: { oi: 'none', fr: 'none', basis: 'none', taker: 'none' }, activeLabels: [] },
    };
    if (timeline.length < 5) return empty;

    const win = WIN_BARS[ds.period] || 24;
    const stepMs = medianStep(timeline);
    const hasOi = oi.length >= 5;
    const hasFr = fr.length >= 3;
    const hasBasis = basis.length >= 5;
    const hasTaker = taker.length >= 4;
    const total = (hasOi ? 1 : 0) + (hasFr ? 1 : 0) + (hasBasis ? 1 : 0) + (hasTaker ? 1 : 0);
    const minNeeded = total >= 4 ? 3 : Math.max(2, total);

    const hits = [];
    const barCounts = [];
    let lastState = null;

    for (let idx = 0; idx < timeline.length; idx++) {
      const t = timeline[idx][0];
      const dots = { oi: 'none', fr: 'none', basis: 'none', taker: 'none' };
      const labels = [];

      // 1. OI olayı (düşüş bandı için zorunlu teyit kapısı)
      if (hasOi) {
        const oiIdx = lastAtOrBefore(oi, t);
        if (oiIdx >= 4) {
          const start = Math.max(0, oiIdx - win);
          const curQ = oi[oiIdx][1], curU = oi[oiIdx][2];
          if (mode === 'drop') {
            let pkQ = -Infinity, pkQi = start, pkU = -Infinity, pkUi = start;
            for (let j = start; j <= oiIdx; j++) {
              if (oi[j][1] >= pkQ) { pkQ = oi[j][1]; pkQi = j; }
              if (oi[j][2] >= pkU) { pkU = oi[j][2]; pkUi = j; }
            }
            const dQ = pkQ > 0 ? (pkQ - curQ) / pkQ * 100 : 0;
            const dU = pkU > 0 ? (pkU - curU) / pkU * 100 : 0;
            const slopeQ = curQ < oi[oiIdx - 2][1];
            const slopeU = curU < oi[oiIdx - 2][2];
            const bothStrong = pkQi <= oiIdx - 2 && pkUi <= oiIdx - 2 && slopeQ && slopeU && dQ >= 3.0 && dU >= 3.0;
            const oneVeryStrong = pkQi <= oiIdx - 2 && pkUi <= oiIdx - 2 && slopeQ && slopeU && ((dU >= 4.5 && dQ >= 1.5) || (dQ >= 4.5 && dU >= 1.5));
            if (bothStrong || oneVeryStrong) {
              dots.oi = 'pass'; labels.push('OI çıkışı');
            } else if ((dU >= 1.5 && slopeU && pkUi <= oiIdx - 2) || (dQ >= 1.5 && slopeQ && pkQi <= oiIdx - 2)) {
              dots.oi = 'warn';
            }
          } else {
            // squeeze: OI dipten belirgin yükseliyor (short yığılması / enerji birikimi)
            let loU = Infinity, loQ = Infinity;
            for (let j = start; j <= oiIdx; j++) {
              if (oi[j][2] < loU) loU = oi[j][2];
              if (oi[j][1] < loQ) loQ = oi[j][1];
            }
            const riseU = loU > 0 ? (curU - loU) / loU * 100 : 0;
            const riseQ = loQ > 0 ? (curQ - loQ) / loQ * 100 : 0;
            if (riseU >= 3.5 || riseQ >= 3.5) {
              dots.oi = 'pass'; labels.push('OI yığılması');
            } else if (riseU >= 1.5 || riseQ >= 1.5) {
              dots.oi = 'warn';
            }
          }
        }
      }

      // 2. Funding Rate olayı (son 72 saat içinde, t <= şu an; ileriye bakma yok)
      if (hasFr) {
        const frEndT = idx === timeline.length - 1 ? Math.max(t, fr[fr.length - 1][0]) : t;
        const frIdx = lastAtOrBefore(fr, frEndT);
        if (frIdx >= 1) {
          const minT = frEndT - 72 * HOUR_MS;
          const curF = fr[frIdx][1];
          if (mode === 'drop') {
            let pkF = -Infinity;
            for (let j = frIdx; j >= 0 && fr[j][0] >= minT; j--) if (fr[j][1] > pkF) pkF = fr[j][1];
            if (pkF >= 0.10) {
              if (curF <= pkF * 0.75 || curF < 0) { dots.fr = 'pass'; labels.push('Funding soğudu'); }
              else dots.fr = 'warn';
            }
          } else {
            let minF = Infinity;
            for (let j = frIdx; j >= 0 && fr[j][0] >= minT; j--) if (fr[j][1] < minF) minF = fr[j][1];
            if (minF <= -0.05) {
              if (curF <= -0.08 || curF >= minF * 0.85) { dots.fr = 'pass'; labels.push('Negatif Funding'); }
              else dots.fr = 'warn';
            } else if (minF <= -0.03) {
              dots.fr = 'warn';
            }
          }
        }
      }

      // 3. Basis olayı
      if (hasBasis) {
        const bIdx = lastAtOrBefore(basis, t);
        if (bIdx >= 3) {
          const start = Math.max(0, bIdx - win);
          const curB = basis[bIdx][4];
          if (mode === 'drop') {
            let pkB = -Infinity, pkBi = start;
            for (let j = start; j <= bIdx; j++) if (basis[j][4] >= pkB) { pkB = basis[j][4]; pkBi = j; }
            if (pkB >= 0.25) {
              if (pkBi <= bIdx - 2 && (curB <= pkB * 0.60 || curB <= 0)) { dots.basis = 'pass'; labels.push('Basis daraldı'); }
              else dots.basis = 'warn';
            }
          } else {
            let loB = Infinity, loBi = start;
            for (let j = start; j <= bIdx; j++) if (basis[j][4] <= loB) { loB = basis[j][4]; loBi = j; }
            if (loB <= -0.15) {
              if (loBi <= bIdx - 2 && curB >= loB + Math.abs(loB) * 0.35) { dots.basis = 'pass'; labels.push('Basis toparlanıyor'); }
              else dots.basis = 'warn';
            }
          }
        }
      }

      // 4. Taker / Balina olayı
      if (hasTaker) {
        const tkIdx = lastAtOrBefore(taker, t);
        if (tkIdx >= 2) {
          const avg3 = (taker[tkIdx][3] + taker[tkIdx - 1][3] + taker[tkIdx - 2][3]) / 3;
          if (mode === 'drop') {
            let whaleDrop = false;
            const pIdx = lastAtOrBefore(topPos, t);
            const gIdx = lastAtOrBefore(globAcc, t);
            if (pIdx >= 3 && gIdx >= 0) {
              const start = Math.max(0, pIdx - win);
              let pkP = -Infinity;
              for (let j = start; j <= pIdx; j++) if (topPos[j][1] > pkP) pkP = topPos[j][1];
              if (topPos[pIdx][1] - globAcc[gIdx][1] >= 8 && pkP - topPos[pIdx][1] >= 1.5) whaleDrop = true;
            }
            if (avg3 <= 0.95 || whaleDrop) { dots.taker = 'pass'; labels.push(whaleDrop ? 'Balina çıkışı' : 'Taker satıcı'); }
            else if (avg3 < 1.0) dots.taker = 'warn';
          } else {
            if (avg3 >= 1.05) { dots.taker = 'pass'; labels.push('Taker alıcı'); }
            else if (avg3 > 1.0) dots.taker = 'warn';
          }
        }
      }

      const count = (dots.oi === 'pass' ? 1 : 0) + (dots.fr === 'pass' ? 1 : 0) + (dots.basis === 'pass' ? 1 : 0) + (dots.taker === 'pass' ? 1 : 0);
      const gateOk = mode === 'drop'
        ? (!hasOi || dots.oi === 'pass') && (count >= 4 || (count >= minNeeded && (!hasBasis || (dots.fr === 'pass' && dots.basis === 'pass'))))
        : (!hasFr || dots.fr === 'pass') && count >= minNeeded;
      barCounts.push([t, count, dots]);
      if (total > 0 && gateOk) hits.push({ t, count });
      lastState = { count, total, bandReady: total > 0 && gateOk, dots, activeLabels: labels };
    }

    return {
      bands: mergeBands(hits, stepMs),
      barCounts,
      current: lastState || empty.current,
    };
  }

  function computeLayers(ds = {}, active = {}) {
    const fr = buildFrSeries(ds.fr, ds.liveFr);
    const basis = Array.isArray(ds.basis) ? ds.basis.filter(r => isN(r[0]) && isN(r[4])) : [];
    const frStep = medianStep(fr);
    const basisStep = medianStep(basis);

    return {
      drop: active.dropConfluence ? evaluateConfluence(ds, 'drop') : null,
      squeeze: active.squeezeConfluence ? evaluateConfluence(ds, 'squeeze') : null,
      oiRegime: active.oiRegime ? computeOiRegime(ds.oi, ds.basis) : [],
      takerTrend: active.takerTrend ? computeTakerTrend(ds.taker, 6) : [],
      extremeFr: active.extremeZones
        ? mergeZones(fr, frStep, r => (r[1] >= 0.08 ? 'dn' : r[1] <= -0.04 ? 'up' : null))
        : [],
      extremeBasis: active.extremeZones
        ? mergeZones(basis, basisStep, r => (r[4] >= 0.30 ? 'dn' : r[4] <= -0.15 ? 'up' : null))
        : [],
    };
  }

  const api = { LAYERS, REGIME_META, computeLayers };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.TerminalVeriLayers = api;
})();
