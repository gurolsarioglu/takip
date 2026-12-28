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
  // görünen pencereyi hücrelere böl: n sütun (mum) × satir (fiyat); g = toplam, gU = short (yon>0), gD = long (yon<0)
  function izgara(m, { i0, n, lo, hi, satir }) {
    const g = new Float32Array(n * satir), gU = new Float32Array(n * satir), gD = new Float32Array(n * satir), adimP = (hi - lo) / satir; let max = 0;
    for (const v of m.seviye) {
      const r = Math.floor((v.p - lo) / adimP); if (r < 0 || r >= satir) continue;
      const a = Math.max(0, v.bas - i0), b = Math.min(n - 1, (v.son == null ? i0 + n - 1 : v.son - 1) - i0);
      const hedef = v.yon > 0 ? gU : gD;
      for (let c = a; c <= b; c++) { const k = r * n + c, u = v.u * m.S[c + i0]; g[k] += u; hedef[k] += u; if (g[k] > max) max = g[k]; }
    }
    return { g, gU, gD, max, n, satir, lo, hi, adimP, i0 };
  }
  // imleç altındaki hücre + ±pencere fiyat satırı × ±sutunYari zaman sütunu + süpürülen toplam + kaldıraç dağılımı
  function hucreDetay(m, G, bars, { i, r, pencere = 3, sutunYari = 2, esik = 0 } = {}) {
    if (!m || !G || !bars || !bars.length) return null;
    const n = G.n, satir = G.satir, ci = Math.max(0, Math.min(n - 1, i)), cr = Math.max(0, Math.min(satir - 1, r));
    const i0 = G.i0 != null ? G.i0 : 0, b = bars[ci], px = bars[n - 1][4], kapanis = b[4];
    const p = G.lo + (cr + 0.5) * G.adimP, esikUsd = esik > 0 && G.max > 0 ? esik * G.max : 0;
    const gorunur = idx => { const val = G.g[idx]; return val > 0 && val >= esikUsd ? val : 0; };
    const uVal = idx => (gorunur(idx) > 0 && G.gU ? G.gU[idx] : 0);
    const dVal = idx => (gorunur(idx) > 0 && G.gD ? G.gD[idx] : 0);

    const kMerkez = cr * n + ci;
    const merkez = { toplam: gorunur(kMerkez), ust: uVal(kMerkez), alt: dVal(kMerkez) };

    const rMin = Math.max(0, cr - pencere), rMax = Math.min(satir - 1, cr + pencere);
    let komsuU = 0, komsuD = 0;
    for (let row = rMin; row <= rMax; row++) {
      const k = row * n + ci;
      komsuU += uVal(k);
      komsuD += dVal(k);
    }
    const komsu = { ust: komsuU, alt: komsuD, toplam: komsuU + komsuD };
    const dolu = komsu.toplam > 0;

    // kapanıştan imleçteki fiyat satırına kadar yol boyunca süpürülecek toplam (üstte short, altta long)
    const rKap = Math.max(0, Math.min(satir - 1, Math.floor((kapanis - G.lo) / G.adimP)));
    const supYon = p >= kapanis ? 1 : -1;
    let supTop = 0, supKademe = 0;
    if (supYon > 0) {
      for (let row = rKap; row <= cr; row++) {
        const val = uVal(row * n + ci);
        if (val > 0) { supTop += val; supKademe++; }
      }
    } else {
      for (let row = cr; row <= rKap; row++) {
        const val = dVal(row * n + ci);
        if (val > 0) { supTop += val; supKademe++; }
      }
    }

    // mini ısı matrisi: üstten alta (r+pencere → r-pencere) × soldan sağa (i-sutunYari → i+sutunYari)
    const sutunlar = [];
    for (let dc = -sutunYari; dc <= sutunYari; dc++) {
      const col = ci + dc;
      sutunlar.push(col >= 0 && col < n ? col : null);
    }
    const satirlar = [];
    for (let row = cr + pencere; row >= cr - pencere; row--) {
      if (row < 0 || row >= satir) continue;
      const rp = G.lo + (row + 0.5) * G.adimP;
      const hucreler = sutunlar.map(col => {
        if (col == null) return { col: null, deger: 0, oran: 0, aktif: false };
        const val = gorunur(row * n + col);
        return { col, deger: val, oran: G.max > 0 ? val / G.max : 0, aktif: val > 0 };
      });
      satirlar.push({ r: row, p: rp, merkezMi: row === cr, yon: rp >= kapanis ? 1 : -1, hucreler });
    }

    // kaldıraç dağılımı: önce tam merkez satırı, boşsa ±pencere komşuları
    const globalI = i0 + ci, sMul = m.S && globalI < m.S.length ? m.S[globalI] : 1;
    const toplaKaldirac = (loR, hiR) => {
      const mp = new Map(); let top = 0;
      for (const v of m.seviye) {
        if (v.bas > globalI || (v.son != null && v.son <= globalI)) continue;
        const vr = Math.floor((v.p - G.lo) / G.adimP);
        if (vr < loR || vr > hiR) continue;
        if (gorunur(vr * n + ci) <= 0) continue;
        const u = v.u * sMul;
        mp.set(v.x, (mp.get(v.x) || 0) + u);
        top += u;
      }
      if (!top) return [];
      return [...mp.entries()].map(([x, usd]) => ({ x, usd, pay: usd / top })).sort((a, b) => b.usd - a.usd);
    };
    let kaldirac = merkez.toplam > 0 ? toplaKaldirac(cr, cr) : [];
    let kaldiracKapsam = 'hucre';
    if (!kaldirac.length && dolu) {
      kaldirac = toplaKaldirac(rMin, rMax);
      kaldiracKapsam = 'komsu';
    }

    return {
      dolu, i: ci, r: cr, p, adimP: G.adimP, bar: b,
      mumDegisim: b[1] ? (b[4] / b[1] - 1) : 0,
      sonaUzakAdim: (n - 1) - ci,
      uzakGuncel: px ? (p / px - 1) : 0,
      uzakKapanis: kapanis ? (p / kapanis - 1) : 0,
      merkez, komsu,
      supurulen: { yon: supYon, toplam: supTop, kademe: supKademe },
      matris: { sutunlar, satirlar },
      kaldirac, kaldiracKapsam,
    };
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
  const api = { AGIRLIK, buyukMu, varsayilan, topla, hesapla, izgara, hucreDetay, kumeler, sonrasi };
  root.IsiHaritasi = api; if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(globalThis);
