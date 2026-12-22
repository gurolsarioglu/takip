'use strict';
// Tasfiye haritası (TAHMİNİ) — hesap motoru. Sayfadan bağımsızdır: tarayıcıda globalThis.IsiHaritasi, Node'da module.exports (test: db/test-isi.cjs).
// Gerçek pozisyonlar borsada yayımlanmaz; burada yalnız fiyat + açık pozisyon (OI) + VARSAYILAN kaldıraç dağılımı kullanılır.
//  1) Bir mumda OI BELİRGİN arttıysa (o coinin kendi değişimlerinin en büyük dörtte biri) yeni sözleşme açılmıştır; giriş = mumun (A+Y+D+K)/4'ü.
//  2) Her sözleşmenin bir long'u bir short'u vardır → aynı tutar iki yöne de yazılır (long/short payı uydurulmaz).
//  3) Tutar kaldıraç kademelerine bölünür; tasfiye uzaklığı = 1/kaldıraç. (22.12.2026 SKYAI görüntüsünde CoinGlass bantları ±%5 ve ±%6,7 = 20x ve 15x çıktı.)
//  4) Fiyat seviyeye değince o seviye silinir. OI azalınca kalan seviyeler aynı oranda küçülür (pozisyonlar kendiliğinden kapanmıştır).
(root => {
  const AGIRLIK = { 5: 0.25, 10: 0.4, 15: 0.71, 20: 1, 25: 0.71, 50: 1, 100: 0.71 };   // göreli paylar (varsayım); seçili kademelere bölünür
  const BUYUK = new Set(['BTC', 'ETH', 'SOL', 'BNB', 'XRP', 'DOGE', 'ADA', 'LINK', 'LTC', 'BCH', 'AVAX', 'DOT', 'TRX', 'SUI']);
  const buyukMu = sym => BUYUK.has(String(sym).replace(/USD[TC]$/, ''));
  const varsayilan = sym => buyukMu(sym) ? [10, 25, 50, 100] : [10, 15, 20];   // altcoinlerde 50x/100x çoğu zaman yoktur
  // mumları daha büyük adıma topla (ör. 15 dk → 30 dk); yarım kalan ilk mum atılır
  function topla(bars, adim) {
    const out = [];
    for (const b of bars) {
      const t = Math.floor(b[0] / adim) * adim, s = out[out.length - 1];
      if (s && s[0] === t) { s[2] = Math.max(s[2], b[2]); s[3] = Math.min(s[3], b[3]); s[4] = b[4]; s[5] += b[5] || 0; }
      else if (s || b[0] === t) out.push([t, b[1], b[2], b[3], b[4], b[5] || 0]);
    }
    return out;
  }
  // bars: [[t, o, h, l, c, …]] · oi: [[t, adet]] (t anındaki açık pozisyon) · adim: ms · kaldirac: [10, 25 …] (seçili kademeler)
  function hesapla({ bars, oi, adim, kaldirac, dilim = 0.75 }) {
    const top = kaldirac.reduce((a, x) => a + AGIRLIK[x], 0), K = kaldirac.map(x => ({ x, w: AGIRLIK[x] / top })), sv = [], O = new Map();
    for (const r of oi) if (r && r[1] > 0) O.set(Math.round(r[0] / adim) * adim, r[1]);
    const S = new Float64Array(bars.length).fill(1), alinan = []; let s = 1, eslesen = 0, acik = [];
    const deg = []; for (const b of bars) { const a = O.get(b[0]), z = O.get(b[0] + adim); if (a > 0 && z > 0) deg.push(Math.abs(z / a - 1)); }
    deg.sort((a, b) => a - b); const esik = deg.length ? deg[Math.min(deg.length - 1, Math.floor(deg.length * dilim))] : 0;
    for (let i = 0; i < bars.length; i++) {
      const [t, op, h, l, c] = bars[i];
      let U = 0, D = 0; const kalan = [];
      for (const v of acik) {
        if (v.yon > 0 ? h >= v.p : l <= v.p) { v.son = i; if (v.yon > 0) U += v.u * s; else D += v.u * s; } else kalan.push(v);
      }
      acik = kalan; alinan.push([U, D]);
      const a = O.get(t), b = O.get(t + adim);
      if (a > 0 && b > 0) {
        eslesen++;
        if (b < a) s *= b / a;
        else if (b > a && b / a - 1 >= esik) {
          const g = (op + h + l + c) / 4, usd = (b - a) * g;
          for (const k of K) {
            const d = 1 / k.x;
            for (const yon of [1, -1]) {
              const p = g * (1 + yon * d); if (yon > 0 ? c >= p : c <= p) continue;   // mum kapanışında zaten geçilmiş
              const v = { p, yon, u: usd * k.w / s, bas: i, son: null, x: k.x }; sv.push(v); acik.push(v);
            }
          }
        }
      }
      S[i] = s;
    }
    return { seviye: sv, S, alinan, eslesen, esik };
  }
  // görünen pencereyi hücrelere böl: n sütun (mum) × satir (fiyat)
  function izgara(m, { i0, n, lo, hi, satir }) {
    const g = new Float32Array(n * satir), adimP = (hi - lo) / satir; let max = 0;
    for (const v of m.seviye) {
      const r = Math.floor((v.p - lo) / adimP); if (r < 0 || r >= satir) continue;
      const a = Math.max(0, v.bas - i0), b = Math.min(n - 1, (v.son == null ? i0 + n - 1 : v.son - 1) - i0);
      for (let c = a; c <= b; c++) { const k = r * n + c; g[k] += v.u * m.S[c + i0]; if (g[k] > max) max = g[k]; }
    }
    return { g, max, n, satir, lo, hi, adimP };
  }
  // şu an duran seviyeleri birbirine yakın olanları birleştirerek kümele → { yukari: [...], asagi: [...] } (tutara göre büyükten küçüğe)
  function kumeler(m, fiyat, yakin = 0.0025) {
    const s = m.S.length ? m.S[m.S.length - 1] : 1, out = {};
    for (const [ad, yon] of [['yukari', 1], ['asagi', -1]]) {
      const L = m.seviye.filter(v => v.son == null && v.yon === yon && (yon > 0 ? v.p > fiyat : v.p < fiyat)).sort((a, b) => a.p - b.p), K = [];
      for (const v of L) {
        const u = v.u * s, k = K[K.length - 1];
        if (k && v.p - k.ilk <= fiyat * yakin) { k.usd += u; k.pu += v.p * u; k.b = v.p; } else K.push({ ilk: v.p, a: v.p, b: v.p, usd: u, pu: v.p * u });
      }
      out[ad] = K.filter(k => k.usd > 0).map(k => ({ p: k.pu / k.usd, a: k.a, b: k.b, usd: k.usd, uzak: k.pu / k.usd / fiyat - 1 })).sort((a, b) => b.usd - a.usd);
    }
    return out;
  }
  // büyük bant alındıktan bir süre sonra fiyat ne yaptı? Aynı saat içindeki ardışık alımlar tek olay sayılır.
  function sonrasi(m, bars, adim, sureMs = 3600e3) {
    const k = Math.max(1, Math.round(sureMs / adim)), out = {};
    let asagi = 0, tum = 0; for (let i = 0; i + k < bars.length; i++) { tum++; if (bars[i + k][4] < bars[i][4]) asagi++; }
    for (const [ad, j] of [['ust', 0], ['alt', 1]]) {
      const dolu = m.alinan.map(a => a[j]).filter(v => v > 0).sort((a, b) => a - b), esik = dolu.length ? dolu[Math.floor(dolu.length * 0.75)] : Infinity;
      let n = 0, dus = 0, son = -1e9; const olay = [];
      for (let i = 0; i < bars.length; i++) {
        if (m.alinan[i][j] < esik || i - son < k) continue; son = i; olay.push(i);
        if (i + k < bars.length) { n++; if (bars[i + k][4] < bars[i][4]) dus++; }
      }
      out[ad] = { n, dus, cik: n - dus, olay };
    }
    out.genel = tum ? asagi / tum : null; return out;
  }
  const api = { AGIRLIK, buyukMu, varsayilan, topla, hesapla, izgara, kumeler, sonrasi };
  root.IsiHaritasi = api; if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(globalThis);
