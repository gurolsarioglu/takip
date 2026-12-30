'use strict';
// Terminalin yerleşik göstergeleri. Hesaplar Canvas veya ağ erişimi kullanmaz.
// Test: node --test db/test-indicator-engine.cjs
(function () {
  const { IndicatorRegistry } = typeof module === 'object' && module.exports
    ? require('./indicator-engine.js') : globalThis.TerminalIndicatorEngine;
  const isN = Number.isFinite;
  const TA = {
    sma(src, n) { const out = new Array(src.length).fill(NaN); let sum = 0, cnt = 0; for (let i = 0; i < src.length; i++) { if (isN(src[i])) { sum += src[i]; cnt++; } if (i >= n) { const o = src[i - n]; if (isN(o)) { sum -= o; cnt--; } } if (i >= n - 1 && cnt === n) out[i] = sum / n; } return out; },
    ema(src, n) { const out = new Array(src.length).fill(NaN), a = 2 / (n + 1); let prev = NaN; for (let i = 0; i < src.length; i++) { const v = src[i]; if (!isN(v)) { if (isN(prev)) out[i] = prev; continue; } prev = isN(prev) ? a * v + (1 - a) * prev : v; out[i] = prev; } return out; },
    rma(src, n) { const out = new Array(src.length).fill(NaN); let prev = NaN, sum = 0, k = 0; for (let i = 0; i < src.length; i++) { const v = src[i]; if (!isN(v)) continue; if (!isN(prev)) { sum += v; if (++k === n) { prev = sum / n; out[i] = prev; } continue; } prev = (prev * (n - 1) + v) / n; out[i] = prev; } return out; },
    rsi(cl, n) { const up = [NaN], dn = [NaN]; for (let i = 1; i < cl.length; i++) { const d = cl[i] - cl[i - 1]; up.push(Math.max(d, 0)); dn.push(Math.max(-d, 0)); } const ru = this.rma(up, n), rd = this.rma(dn, n); return cl.map((_, i) => !isN(ru[i]) || !isN(rd[i]) ? NaN : rd[i] === 0 ? (ru[i] === 0 ? 50 : 100) : ru[i] === 0 ? 0 : 100 - 100 / (1 + ru[i] / rd[i])); },
    stochRsi(r, len, sk, sd) { const st = r.map((v, i) => { if (i < len - 1) return NaN; let lo = Infinity, hi = -Infinity; for (let j = i - len + 1; j <= i; j++) { if (!isN(r[j])) return NaN; if (r[j] < lo) lo = r[j]; if (r[j] > hi) hi = r[j]; } return hi - lo === 0 ? 0 : 100 * (v - lo) / (hi - lo); }); const k = this.sma(st, sk); return { k, d: this.sma(k, sd) }; },
    emaS(src, n) { const out = new Array(src.length).fill(NaN), a = 2 / (n + 1); let prev = NaN, sum = 0, k = 0; for (let i = 0; i < src.length; i++) { const v = src[i]; if (!isN(v)) { if (isN(prev)) out[i] = prev; continue; } if (!isN(prev)) { sum += v; if (++k === n) { prev = sum / n; out[i] = prev; } continue; } prev = a * v + (1 - a) * prev; out[i] = prev; } return out; },
    wma(src, n) { const out = new Array(src.length).fill(NaN), den = n * (n + 1) / 2; for (let i = n - 1; i < src.length; i++) { let q = 0; for (let k = 0; k < n; k++) q += src[i - k] * (n - k); out[i] = q / den; } return out; },
    // TC Buy/Sell = Range Filter: sig[i] 1 = Buy, -1 = Sell.
    rangeFilter(src, per, mult) {
      const n = src.length, dd = src.map((v, i) => (i ? Math.abs(v - src[i - 1]) : 0)), sm = this.emaS(this.emaS(dd, per), per * 2 - 1), filt = new Array(n).fill(NaN), sig = new Int8Array(n);
      for (let i = 0; i < n; i++) { const p = i ? filt[i - 1] : src[i], r = sm[i] * mult, x = src[i]; filt[i] = !isN(r) ? x : x > p ? (x - r < p ? p : x - r) : (x + r > p ? p : x + r); }
      let up = 0, dn = 0, cond = 0, last = -1;
      for (let i = 1; i < n; i++) {
        up = filt[i] > filt[i - 1] ? up + 1 : filt[i] < filt[i - 1] ? 0 : up; dn = filt[i] < filt[i - 1] ? dn + 1 : filt[i] > filt[i - 1] ? 0 : dn;
        const L = src[i] > filt[i] && src[i] !== src[i - 1] && up > 0, S2 = src[i] < filt[i] && src[i] !== src[i - 1] && dn > 0, prev = cond; cond = L ? 1 : S2 ? -1 : cond;
        if (L && prev === -1) { sig[i] = 1; last = i; } else if (S2 && prev === 1) { sig[i] = -1; last = i; }
      }
      return { sig, last };
    },
    // TC S/R: pivot seviyesi etrafındaki bandın genişliği 300 mumdan hesaplanır.
    sr(d, prd, look, wPct, maxSR) {
      const n = d.length, last = n - 1, close = d[last][4], pv = [];
      for (let c = last - prd; c >= Math.max(prd, last - look); c--) { let ph = true, pl = true; for (let k = 1; k <= prd && (ph || pl); k++) { if (d[c - k][2] > d[c][2] || d[c + k][2] >= d[c][2]) ph = false; if (d[c - k][3] < d[c][3] || d[c + k][3] <= d[c][3]) pl = false; } if (pl) pv.push(d[c][3]); if (ph) pv.push(d[c][2]); }
      let hh = -Infinity, ll = Infinity; for (let i = Math.max(0, n - 300); i < n; i++) { if (d[i][2] > hh) hh = d[i][2]; if (d[i][3] < ll) ll = d[i][3]; }
      const cw = (hh - ll) * wPct / 100, cnt = pv.map(v => pv.reduce((a, u) => a + (Math.abs(u - v) <= cw ? 1 : 0), 0)), used = pv.map(() => false), chosen = [];
      for (let k = 0; k < maxSR; k++) { let best = -1; for (let i = 0; i < pv.length; i++) { const v = pv[i]; if (used[i] || (close >= v - cw && close <= v + cw) || chosen.some(u => Math.abs(u - v) < 2 * cw)) continue; if (best < 0 || cnt[i] > cnt[best]) best = i; } if (best < 0) break; used[best] = true; chosen.push(pv[best]); }
      return { cw, lv: chosen.map(v => ({ v, res: v > close })) };
    },
    wt(d, n1, n2, sig) { const ap = d.map(r => (r[2] + r[3] + r[4]) / 3), esa = this.ema(ap, n1), dv = this.ema(ap.map((v, i) => Math.abs(v - esa[i])), n1); const wt1 = this.ema(ap.map((v, i) => isN(dv[i]) && dv[i] !== 0 ? (v - esa[i]) / (0.015 * dv[i]) : NaN), n2); return { wt1, wt2: this.sma(wt1, sig) }; }
  };

  function crossAt(a, b, i) {
    if (i < 1 || !isN(a[i]) || !isN(b[i]) || !isN(a[i - 1]) || !isN(b[i - 1])) return 0;
    if (a[i - 1] <= b[i - 1] && a[i] > b[i]) return 1;
    if (a[i - 1] >= b[i - 1] && a[i] < b[i]) return -1;
    return 0;
  }

  function calculateTc(d) {
    const n = d.length;
    const o4 = d.map(x => (x[1] + x[2] + x[3] + x[4]) / 4), rf = TA.rangeFilter(o4, 50, 2.2), mw = TA.wt(d, 9, 12, 4), w3 = TA.wt(d, 9, 12, 3).wt2, mild = new Int8Array(n), div = new Int8Array(n);
    for (let i = 1; i < n; i++) {
      const cross = crossAt(mw.wt1, mw.wt2, i);
      if ((cross > 0 && mw.wt2[i] < -53) || (cross < 0 && mw.wt2[i] > 53)) mild[i] = cross;
    }
    let tO = null, tH = 0, bO = null, bL = 0;
    for (let i = 6; i < n; i++) {
      const c = i - 3, v = w3[c]; if (!isN(w3[i - 6])) continue; let top = true, bot = true;
      for (let k = -3; k <= 3; k++) { if (!k) continue; const u = w3[c + k]; if (!(v > u)) top = false; if (!(v < u)) bot = false; }
      if (top && v >= 20) { if (tO != null && d[c][2] > tH && v < tO) div[i - 1] = -1; tO = v; tH = d[c][2]; }
      if (bot && v <= -40) { if (bO != null && d[c][3] < bL && v > bO) div[i - 1] = 1; bO = v; bL = d[c][3]; }
    }
    return { bs: rf.sig, lastBs: rf.last, mild, div, riF: TA.sma(o4, 5), riS: TA.sma(o4, 8), rbMid: TA.sma(o4, 30),
      rbStep: TA.wma(d.map(x => x[2] - x[3]), 48).map(v => v * 1.12), sr: n > 25 ? TA.sr(d, 10, 300, 2, 6) : { cw: 0, lv: [] } };
  }

  const registry = new IndicatorRegistry(['me', 'fr', 'oi', 'tp']);
  registry.register({
    id: 'rsi',
    panel: { label: 'RSI', description: '14 + ortalama 14', range: [0, 100], levels: [30, 70], band: true, enabled: true,
      colors: [['#a78bfa', '#fff'], ['warn', '#1a1300']] },
    calculate(rows) {
      const rsi = TA.rsi(rows.map(row => row[4]), 14);
      return { series: [rsi, TA.sma(rsi, 14)] };
    }
  });
  registry.register({
    id: 'srsi',
    panel: { label: 'Stokastik RSI', title: 'SRSI', description: 'K / D', range: [0, 100], levels: [20, 80], band: true, enabled: true,
      colors: [['acc', '#fff'], ['#f97316', '#fff']] },
    calculate(rows) {
      const { k, d } = TA.stochRsi(TA.rsi(rows.map(row => row[4]), 14), 14, 3, 3);
      return { series: [k, d] };
    }
  });
  registry.register({
    id: 'wt',
    panel: { label: 'WaveTrend / WT Cross', title: 'WT', description: '10,21,4 + kesişim', range: 'symmetric', levels: [-60, 0, 60], enabled: true,
      colors: [['up', '#fff'], ['dn', '#fff']] },
    calculate(rows) {
      const { wt1, wt2 } = TA.wt(rows, 10, 21, 4);
      return { series: [wt1, wt2], marks: Int8Array.from(rows, (_, i) => crossAt(wt1, wt2, i)) };
    }
  });
  registry.register({ id: 'tc', calculate: calculateTc });
  // DEMA 9 (V1.11.0): 2·EMA(kapanış,9) − EMA(EMA(kapanış,9),9); EMA ilk değer tohumlu (Pine ta.ema gibi). Fiyat grafiği üstünde çizilir.
  registry.register({
    id: 'dema',
    calculate(rows) { const e1 = TA.ema(rows.map(row => row[4]), 9), e2 = TA.ema(e1, 9); return { dema: e1.map((v, i) => 2 * v - e2[i]) }; }
  });
  // LuxAlgo Nadaraya-Watson Envelope (Bandwidth h=8, Mult=3, Source=Kapanış, Repainting Smoothing, son 500 mum; lib/ind.cjs nwRepaint ile birebir)
  registry.register({
    id: 'nw',
    calculate(rows) {
      const n = rows.length;
      const upper = new Float64Array(n).fill(NaN);
      const lower = new Float64Array(n).fill(NaN);
      const marks = new Int8Array(n); // -1 = üst bant kırılımı (▼ kırmızı), +1 = alt bant kırılımı (▲ yeşil)
      if (n < 2) return { upper, lower, marks };
      const h = 8, mult = 3, win = Math.min(500, n), start = n - win;
      const k = new Float64Array(win);
      const inv2h2 = 1 / (2 * h * h);
      for (let d = 0; d < win; d++) k[d] = Math.exp(-(d * d) * inv2h2);
      const centers = new Float64Array(win);
      let sae = 0;
      for (let i = 0; i < win; i++) {
        let s = 0, den = 0;
        for (let j = 0; j < win; j++) {
          const w = k[i >= j ? i - j : j - i];
          s += rows[start + j][4] * w;
          den += w;
        }
        const c = s / den;
        centers[i] = c;
        sae += Math.abs(rows[start + i][4] - c);
      }
      const mae = (sae / win) * mult;
      for (let i = 0; i < win; i++) {
        const idx = start + i;
        upper[idx] = centers[i] + mae;
        lower[idx] = centers[i] - mae;
      }
      for (let i = Math.max(1, start + 1); i < n; i++) {
        const c0 = rows[i - 1][4], c1 = rows[i][4];
        if (c1 > upper[i] && c0 <= upper[i - 1]) marks[i] = -1;
        else if (c1 < lower[i] && c0 >= lower[i - 1]) marks[i] = 1;
      }
      return { upper, lower, marks };
    }
  });
  // MavilimW (Kıvanç Özbilgiç — fmal=3, smal=5 → zincir WMA 3, 5, 8, 13, 21, 34; dir: +1 mavi, -1 kırmızı, 0 sarı)
  registry.register({
    id: 'mavw',
    calculate(rows) {
      const n = rows.length, cl = rows.map(row => row[4]);
      const fmal = 3, smal = 5, tmal = fmal + smal, Fmal = smal + tmal, Ftmal = tmal + Fmal, Smal = Fmal + Ftmal;
      const m1 = TA.wma(cl, fmal), m2 = TA.wma(m1, smal), m3 = TA.wma(m2, tmal),
        m4 = TA.wma(m3, Fmal), m5 = TA.wma(m4, Ftmal), mavw = TA.wma(m5, Smal);
      const dir = new Int8Array(n);
      for (let i = 1; i < n; i++) {
        if (!isN(mavw[i]) || !isN(mavw[i - 1])) continue;
        if (mavw[i] > mavw[i - 1]) dir[i] = 1;
        else if (mavw[i] < mavw[i - 1]) dir[i] = -1;
      }
      return { mavw, dir };
    }
  });
  // TradingView Linear Regression Channel (Uzunluk=100, Kaynak=Kapanış, ±2σ, Pearson R)
  registry.register({
    id: 'lrc',
    calculate(rows) {
      const n = rows.length;
      if (n < 2) return { valid: false };
      const len = Math.min(100, n), startIdx = n - len, endIdx = n - 1;
      const meanX = (len - 1) / 2;
      let sumY = 0;
      for (let k = 0; k < len; k++) sumY += rows[startIdx + k][4];
      const meanY = sumY / len;
      let sxx = 0, sxy = 0, syy = 0;
      for (let k = 0; k < len; k++) {
        const dx = k - meanX, dy = rows[startIdx + k][4] - meanY;
        sxx += dx * dx;
        sxy += dx * dy;
        syy += dy * dy;
      }
      const slope = sxx > 0 ? sxy / sxx : 0;
      const startMid = meanY - slope * meanX;
      const endMid = startMid + slope * (len - 1);
      let sq = 0;
      for (let k = 0; k < len; k++) {
        const diff = rows[startIdx + k][4] - (startMid + slope * k);
        sq += diff * diff;
      }
      const stdDev = Math.sqrt(sq / len);
      const dev = stdDev * 2;
      const pearsonR = sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : 0;
      return { valid: true, len, startIdx, endIdx, slope, startMid, endMid, stdDev, dev, pearsonR };
    }
  });
  // PMax — Profit Maximizer (Kıvanç Özbilgiç varsayılan: Source=hl2, ATR=10 RMA, Mult=3.0, MA=EMA 10)
  const PMAX_DEFAULTS = {
    atrLength: 10,
    mult: 3.0,
    maLength: 10,
    showMa: true,
    showPmax: true,
    showFill: true,
    showMarks: true,
    maColor: '#0ea5e9',
    pmaxColor: '#f23645',
    maWidth: 1.5,
    pmaxWidth: 2.0,
  };
  const HEX6 = /^#[0-9a-fA-F]{6}$/;
  function normalizePMaxStyle(raw) {
    const o = raw && typeof raw === 'object' ? raw : {};
    const atrRaw = Math.round(Number(o.atrLength));
    const atrLength = isN(atrRaw) ? Math.min(50, Math.max(2, atrRaw)) : PMAX_DEFAULTS.atrLength;
    const multRaw = Number(o.mult);
    const mult = isN(multRaw) ? Math.min(10, Math.max(0.5, Math.round(multRaw * 10) / 10)) : PMAX_DEFAULTS.mult;
    const maRaw = Math.round(Number(o.maLength));
    const maLength = isN(maRaw) ? Math.min(100, Math.max(2, maRaw)) : PMAX_DEFAULTS.maLength;
    const wNorm = (v, fb) => {
      const n = Number(v);
      return isN(n) ? Math.min(4, Math.max(1, Math.round(n * 2) / 2)) : fb;
    };
    const hex = (v, fb) => (typeof v === 'string' && HEX6.test(v.trim()) ? v.trim().toLowerCase() : fb);
    const bool = (v, fb) => (typeof v === 'boolean' ? v : fb);
    return {
      atrLength,
      mult,
      maLength,
      showMa: bool(o.showMa, PMAX_DEFAULTS.showMa),
      showPmax: bool(o.showPmax, PMAX_DEFAULTS.showPmax),
      showFill: bool(o.showFill, PMAX_DEFAULTS.showFill),
      showMarks: bool(o.showMarks, PMAX_DEFAULTS.showMarks),
      maColor: hex(o.maColor, PMAX_DEFAULTS.maColor),
      pmaxColor: hex(o.pmaxColor, PMAX_DEFAULTS.pmaxColor),
      maWidth: wNorm(o.maWidth, PMAX_DEFAULTS.maWidth),
      pmaxWidth: wNorm(o.pmaxWidth, PMAX_DEFAULTS.pmaxWidth),
    };
  }
  function computePMax(rows, opts) {
    const st = normalizePMaxStyle(opts);
    const n = Array.isArray(rows) ? rows.length : 0;
    const mavg = new Float64Array(n).fill(NaN);
    const pmax = new Float64Array(n).fill(NaN);
    const dir = new Int8Array(n);   // +1 yükseliş, -1 düşüş
    const marks = new Int8Array(n); // +1 BUY (MAvg > PMax kesişimi), -1 SELL (MAvg < PMax kesişimi)
    if (n < 2) return { mavg, pmax, dir, marks, atrLength: st.atrLength, mult: st.mult, maLength: st.maLength };
    const { atrLength, mult, maLength } = st;
    const hl2 = new Array(n), tr = new Array(n);
    for (let i = 0; i < n; i++) {
      const h = rows[i][2], l = rows[i][3];
      hl2[i] = (h + l) / 2;
      if (i === 0) tr[i] = h - l;
      else {
        const pc = rows[i - 1][4];
        tr[i] = Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc));
      }
    }
    const atr = TA.rma(tr, atrLength);
    const ma = TA.emaS(hl2, maLength);
    let prevLs = NaN, prevSs = NaN, prevDir = 1;
    for (let i = 0; i < n; i++) {
      const m = ma[i], a = atr[i];
      mavg[i] = m;
      if (!isN(m) || !isN(a)) continue;
      let ls = m - mult * a;
      const lsPrev = isN(prevLs) ? prevLs : ls;
      ls = m > lsPrev ? Math.max(ls, lsPrev) : ls;
      let ss = m + mult * a;
      const ssPrev = isN(prevSs) ? prevSs : ss;
      ss = m < ssPrev ? Math.min(ss, ssPrev) : ss;
      let d = prevDir;
      if (d === -1 && m > ssPrev) d = 1;
      else if (d === 1 && m < lsPrev) d = -1;
      pmax[i] = d === 1 ? ls : ss;
      dir[i] = d;
      prevLs = ls; prevSs = ss; prevDir = d;
    }
    for (let i = 1; i < n; i++) marks[i] = crossAt(mavg, pmax, i);
    return { mavg, pmax, dir, marks, atrLength, mult, maLength };
  }
  registry.register({
    id: 'pmax',
    calculate(rows) { return computePMax(rows, PMAX_DEFAULTS); }
  });
  // Heikin-Ashi (görsel mum dönüşümü — ham OHLCV'yi değiştirmez; göstergeler ve bot sinyalleri gerçek mumdan hesaplanır)
  registry.register({
    id: 'ha',
    calculate(rows) {
      const n = rows.length;
      const open = new Float64Array(n), high = new Float64Array(n), low = new Float64Array(n), close = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const r = rows[i];
        const o = r[1], h = r[2], l = r[3], c = r[4];
        const hc = (o + h + l + c) / 4;
        const ho = i === 0 ? (o + c) / 2 : (open[i - 1] + close[i - 1]) / 2;
        open[i] = ho;
        close[i] = hc;
        high[i] = Math.max(h, ho, hc);
        low[i] = Math.min(l, ho, hc);
      }
      return { open, high, low, close };
    }
  });
  // Mum İçi Para Akışı (görsel orderflow — ham OHLCV'yi değiştirmez; göstergeler ve bot sinyalleri etkilenmez)
  // r[5] = toplam hacim (USDT), r[6] = takerBuyQuoteVolume (piyasa alışı USDT).
  // div: +1/+2 kırmızı mumda alış baskın (≥%55, ≥2× hacimde +2 güçlü gizli alım),
  //      -1/-2 yeşil mumda satış baskın (≥%55, ≥2× hacimde -2 güçlü gizli satış).
  registry.register({
    id: 'mflow',
    calculate(rows) {
      const n = rows.length;
      const buyPct = new Float64Array(n).fill(NaN);
      const delta = new Float64Array(n).fill(NaN);
      const volRatio = new Float64Array(n).fill(NaN);
      const div = new Int8Array(n);
      const WIN = 20, IMB = 55, STRONG_VOL = 2.0;
      let sumVol = 0, cntVol = 0;
      for (let i = 0; i < n; i++) {
        const r = rows[i];
        const o = r[1], c = r[4], qv = r[5], bq = r[6];
        // Ortalama hacim (önceki en çok 20 mum, mevcut mumun kendi patlaması ortalamayı şişirmesin diye i öncesi)
        const avgVol = cntVol >= 5 ? sumVol / cntVol : NaN;
        if (isN(qv) && qv > 0) { sumVol += qv; cntVol++; }
        if (i >= WIN) {
          const old = rows[i - WIN][5];
          if (isN(old) && old > 0) { sumVol -= old; cntVol--; }
        }
        if (!isN(qv) || qv <= 0 || !isN(bq)) continue;
        const clampedBuy = Math.min(qv, Math.max(0, bq));
        const bp = (clampedBuy / qv) * 100;
        const d = 2 * clampedBuy - qv;
        const vr = isN(avgVol) && avgVol > 0 ? qv / avgVol : NaN;
        buyPct[i] = bp;
        delta[i] = d;
        volRatio[i] = vr;
        const strong = isN(vr) && vr >= STRONG_VOL;
        if (c < o && bp >= IMB) div[i] = strong ? 2 : 1;
        else if (c > o && (100 - bp) >= IMB) div[i] = strong ? -2 : -1;
      }
      return { buyPct, delta, volRatio, div };
    }
  });
  // Tillson T3 (Kıvanç Özbilgiç — TradingView: kaynak hlcc4 = (Y+D+2K)/4, 6 kademeli EMA, varsayılan 8 / 0.7 + opsiyonel Fibo 5 / 0.618)
  const T3_DEFAULTS = {
    length: 8,
    vFactor: 0.7,
    width: 2.5,
    colorUp: '#22c55e',
    colorDn: '#f23645',
    fibo: false,
    marks: false,
  };
  const T3_HEX = /^#[0-9a-fA-F]{6}$/;
  function normalizeT3Style(raw) {
    const o = raw && typeof raw === 'object' ? raw : {};
    const lenRaw = Math.round(Number(o.length));
    const length = isN(lenRaw) ? Math.min(50, Math.max(2, lenRaw)) : T3_DEFAULTS.length;
    const vfRaw = Number(o.vFactor);
    const vFactor = isN(vfRaw) ? Math.min(1.5, Math.max(0.1, Math.round(vfRaw * 1000) / 1000)) : T3_DEFAULTS.vFactor;
    const wRaw = Number(o.width);
    const width = isN(wRaw) ? Math.min(4, Math.max(1, Math.round(wRaw * 2) / 2)) : T3_DEFAULTS.width;
    const hex = (v, fb) => (typeof v === 'string' && T3_HEX.test(v.trim()) ? v.trim().toLowerCase() : fb);
    return {
      length,
      vFactor,
      width,
      colorUp: hex(o.colorUp, T3_DEFAULTS.colorUp),
      colorDn: hex(o.colorDn, T3_DEFAULTS.colorDn),
      fibo: typeof o.fibo === 'boolean' ? o.fibo : T3_DEFAULTS.fibo,
      marks: typeof o.marks === 'boolean' ? o.marks : T3_DEFAULTS.marks,
    };
  }
  function calcT3Line(src, len, a) {
    const n = src.length;
    const out = new Float64Array(n).fill(NaN);
    const dir = new Int8Array(n);
    const marks = new Int8Array(n);
    if (n < 2) return { values: out, dir, marks };
    const e1 = TA.emaS(src, len), e2 = TA.emaS(e1, len), e3 = TA.emaS(e2, len);
    const e4 = TA.emaS(e3, len), e5 = TA.emaS(e4, len), e6 = TA.emaS(e5, len);
    const a2 = a * a, a3 = a2 * a;
    const c1 = -a3;
    const c2 = 3 * a2 + 3 * a3;
    const c3 = -6 * a2 - 3 * a - 3 * a3;
    const c4 = 1 + 3 * a + a3 + 3 * a2;
    let lastDir = 0;
    for (let i = 0; i < n; i++) {
      if (!isN(e6[i]) || !isN(e5[i]) || !isN(e4[i]) || !isN(e3[i])) continue;
      out[i] = c1 * e6[i] + c2 * e5[i] + c3 * e4[i] + c4 * e3[i];
      if (i > 0 && isN(out[i - 1])) {
        const diff = out[i] - out[i - 1];
        const d = Math.abs(diff) <= 1e-12 ? 0 : (diff > 0 ? 1 : -1);
        dir[i] = d;
        if (d !== 0) {
          if (lastDir !== 0 && d !== lastDir) marks[i] = d;
          lastDir = d;
        }
      }
    }
    return { values: out, dir, marks };
  }
  function computeTillsonT3(rows, opts) {
    const st = normalizeT3Style(opts);
    const n = Array.isArray(rows) ? rows.length : 0;
    const src = new Array(n);
    for (let i = 0; i < n; i++) {
      const r = rows[i];
      src[i] = (r[2] + r[3] + 2 * r[4]) / 4;
    }
    const main = calcT3Line(src, st.length, st.vFactor);
    const fib = st.fibo ? calcT3Line(src, 5, 0.618) : null;
    return {
      t3: main.values,
      dir: main.dir,
      marks: main.marks,
      fibo: fib ? fib.values : null,
      fiboDir: fib ? fib.dir : null,
      length: st.length,
      vFactor: st.vFactor,
    };
  }
  registry.register({
    id: 't3',
    calculate(rows) { return computeTillsonT3(rows, T3_DEFAULTS); }
  });
  // CVD (V1.14.0): mum başına Δ = 2·piyasa alışı − hacim (satır[6] = takerBuyQuoteVolume), CVD = yüklü ilk mumdan birikim.
  // Panel çizimi terminal.html'de (çubuk + çizgi); burada yalnız hesap.
  registry.register({
    id: 'cvd',
    calculate(rows) {
      const n = rows.length, delta = new Float64Array(n).fill(NaN), cvd = new Float64Array(n).fill(NaN); let cum = 0, any = false;
      for (let i = 0; i < n; i++) { const b = rows[i][6], q = rows[i][5]; if (isN(b) && isN(q)) { delta[i] = 2 * b - q; cum += delta[i]; any = true; } if (any) cvd[i] = cum; }
      return { delta, cvd };
    }
  });

  const exported = {
    registry,
    T3_DEFAULTS,
    normalizeT3Style,
    computeTillsonT3,
    PMAX_DEFAULTS,
    normalizePMaxStyle,
    computePMax,
  };
  if (typeof module === 'object' && module.exports) module.exports = exported;
  else globalThis.TerminalIndicators = exported;
})();
