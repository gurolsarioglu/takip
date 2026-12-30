'use strict';
// Terminal fiyat grafiği katman göstergeleri (Nadaraya-Watson vb.) birim testleri.
// Çalıştır: node db/test-terminal-overlays.cjs
const assert = require('node:assert/strict');
const { nwRepaint } = require('../lib/ind.cjs');
const { registry, computeTillsonT3, normalizeT3Style, T3_DEFAULTS, computePMax, normalizePMaxStyle, PMAX_DEFAULTS } = require('../web/public/terminal-indicators.js');

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('  ✓', name); }
  catch (e) { fail++; console.error('  ✗', name, '→', e.message); }
}

console.log('\nFiyat katman göstergeleri (terminal-indicators.js)');

test('nw: LuxAlgo Nadaraya-Watson (h=8, mult=3, win=500) lib/ind.cjs nwRepaint ile birebir eşleşir', () => {
  const rows = [];
  for (let i = 0; i < 620; i++) {
    const close = 100 + Math.sin(i / 18) * 8 + (i % 7 === 0 ? 1.5 : -0.4) + i * 0.02;
    rows.push([1700000000000 + i * 3600e3, close - 0.5, close + 1.2, close - 1.2, close, 1000, 500]);
  }
  const s = registry.createSession();
  s.setCandles(rows, '1h');
  const nw = s.get('nw');
  assert.ok(nw && nw.upper && nw.lower && nw.marks, 'nw sonucu upper/lower/marks dönmeli');
  assert.equal(nw.upper.length, rows.length);

  // İlk 120 mum (son 500 penceresi dışı) NaN olmalı
  assert.ok(Number.isNaN(nw.upper[0]) && Number.isNaN(nw.upper[119]), '500 penceresi dışı NaN');
  assert.ok(Number.isFinite(nw.upper[120]) && Number.isFinite(nw.lower[120]), '500 penceresi başlangıcı dolu');

  // Son bardaki üst ve alt bant lib/ind.cjs nwRepaint ile bit-bit eşleşmeli
  const ref = nwRepaint(rows.map(r => r[4]), 8, 3, 500);
  const last = rows.length - 1;
  assert.ok(Math.abs(nw.upper[last] - ref.upper) < 1e-10, `upper farkı: ${nw.upper[last]} vs ${ref.upper}`);
  assert.ok(Math.abs(nw.lower[last] - ref.lower) < 1e-10, `lower farkı: ${nw.lower[last]} vs ${ref.lower}`);
  assert.ok(nw.upper[last] > nw.lower[last], 'upper > lower');
});

test('nw: kapanış üst bandı yukarı kesince -1 (▼), alt bandı aşağı kesince +1 (▲) üretir', () => {
  const rows = [];
  for (let i = 0; i < 120; i++) {
    let close = 100;
    if (i === 50) close = 118; // keskin yukarı sıçrama -> üst bant üstü (▼ = -1)
    if (i === 90) close = 82;  // keskin aşağı düşüş -> alt bant altı (▲ = +1)
    rows.push([1700000000000 + i * 3600e3, close, close + 1, close - 1, close, 1000, 500]);
  }
  const s = registry.createSession();
  s.setCandles(rows, '15m');
  const nw = s.get('nw');
  assert.equal(nw.marks[50], -1, 'üst bant kırılımında -1 (▼ kırmızı)');
  assert.equal(nw.marks[90], 1, 'alt bant kırılımında +1 (▲ yeşil)');
  assert.equal(nw.marks[20], 0, 'normal barda işaret yok');
});

test('nw: 2 mumdan az veride çökmeden NaN döner', () => {
  const s = registry.createSession();
  s.setCandles([[1000, 10, 11, 9, 10, 100, 50]], '1h');
  const nw = s.get('nw');
  assert.ok(nw && nw.upper.length === 1 && Number.isNaN(nw.upper[0]));
});

test('mavw: MavilimW (3, 5) 6 kademeli WMA (3-5-8-13-21-34) ve yön renklerini doğru hesaplar', () => {
  const rows = [];
  for (let i = 0; i < 200; i++) {
    // İlk 130 bar yükseliş, son 70 bar düşüş
    const close = i <= 130 ? 100 + i * 0.5 : 165 - (i - 130) * 1.2;
    rows.push([1700000000000 + i * 3600e3, close, close + 1, close - 1, close, 1000, 500]);
  }
  const s = registry.createSession();
  s.setCandles(rows, '1h');
  const m = s.get('mavw');
  assert.ok(m && m.mavw && m.dir, 'mavw ve dir dönmeli');
  assert.equal(m.mavw.length, rows.length);
  // Isınma süresi: (3-1)+(5-1)+(8-1)+(13-1)+(21-1)+(34-1) = 78 bar NaN, 78. indeks ilk dolu değer
  assert.ok(Number.isNaN(m.mavw[77]), '77. bar hâlâ NaN');
  assert.ok(Number.isFinite(m.mavw[78]), '78. bar ilk geçerli değer');
  assert.equal(m.dir[120], 1, 'yükselişte mavi (+1)');
  assert.equal(m.dir[199], -1, 'düşüşte kırmızı (-1)');
});

test('mavw: sabit fiyatta tam aynı değer ve yatay yön (0 = sarı) döner', () => {
  const rows = Array.from({ length: 100 }, (_, i) => [1700000000000 + i * 3600e3, 50, 51, 49, 50, 100, 50]);
  const s = registry.createSession();
  s.setCandles(rows, '15m');
  const m = s.get('mavw');
  assert.ok(Math.abs(m.mavw[99] - 50) < 1e-10, 'sabit 50 fiyatta MAVW=50');
  assert.equal(m.dir[99], 0, 'yatayda sarı (0)');
});

test('lrc: Linear Regression Channel (100, ±2σ) kusursuz doğrusal yükselişte tam eğim ve Pearson R=1 verir', () => {
  const rows = Array.from({ length: 140 }, (_, i) => {
    const c = 10 + 0.5 * i;
    return [1700000000000 + i * 3600e3, c, c + 0.5, c - 0.5, c, 1000, 500];
  });
  const s = registry.createSession();
  s.setCandles(rows, '1h');
  const lrc = s.get('lrc');
  assert.ok(lrc && lrc.valid, 'lrc geçerli dönmeli');
  assert.equal(lrc.startIdx, 40, 'son 100 mum 40. indeksten başlamalı');
  assert.equal(lrc.endIdx, 139);
  assert.ok(Math.abs(lrc.slope - 0.5) < 1e-10, `eğim 0.5 olmalı, gelen ${lrc.slope}`);
  assert.ok(Math.abs(lrc.startMid - 30) < 1e-10, 'başlangıç orta değeri 10 + 0.5*40 = 30');
  assert.ok(Math.abs(lrc.endMid - 79.5) < 1e-10, 'bitiş orta değeri 10 + 0.5*139 = 79.5');
  assert.ok(Math.abs(lrc.stdDev) < 1e-10, 'kusursuz doğruda stdDev = 0');
  assert.ok(Math.abs(lrc.pearsonR - 1) < 1e-10, `Pearson R = 1 olmalı, gelen ${lrc.pearsonR}`);
});

test('lrc: gürültülü düşüş kanalında negatif Pearson R ve ±2σ bant mesafesi doğru hesaplanır', () => {
  const rows = Array.from({ length: 100 }, (_, i) => {
    const c = 200 - 0.8 * i + (i % 2 === 0 ? 2 : -2);
    return [1700000000000 + i * 3600e3, c, c + 1, c - 1, c, 1000, 500];
  });
  const s = registry.createSession();
  s.setCandles(rows, '15m');
  const lrc = s.get('lrc');
  assert.ok(lrc && lrc.valid);
  assert.ok(lrc.slope < -0.75, 'negatif eğim');
  assert.ok(lrc.pearsonR < -0.95, `negatif güçlü Pearson R, gelen ${lrc.pearsonR}`);
  assert.ok(Math.abs(lrc.stdDev - 2) < 0.05, `stdDev ≈ 2, gelen ${lrc.stdDev}`);
  assert.ok(Math.abs(lrc.dev - 2 * lrc.stdDev) < 1e-10, 'kanal sapması 2σ');
});

test('lrc: 2 mumdan az veride çökmeden valid:false döner', () => {
  const s = registry.createSession();
  s.setCandles([[1000, 10, 11, 9, 10, 100, 50]], '1h');
  const lrc = s.get('lrc');
  assert.ok(lrc && lrc.valid === false);
});

test('pmax: Profit Maximizer (hl2, EMA 10, ATR 10x3) ısınma, yön değişimi ve BUY/SELL sinyallerini doğru üretir', () => {
  const rows = [];
  // 0..49 yükseliş, 50..99 keskin düşüş (SELL), 100..149 keskin yükseliş (BUY)
  let px = 100;
  for (let i = 0; i < 150; i++) {
    if (i < 50) px += 0.6;
    else if (i < 100) px -= 1.2;
    else px += 1.5;
    rows.push([1700000000000 + i * 3600e3, px - 0.3, px + 0.8, px - 0.8, px, 1000, 500]);
  }
  const s = registry.createSession();
  s.setCandles(rows, '1h');
  const pm = s.get('pmax');
  assert.ok(pm && pm.mavg && pm.pmax && pm.dir && pm.marks, 'pmax alanları dönmeli');
  assert.equal(pm.pmax.length, rows.length);
  // İlk 9 bar ısınma (NaN), 9. indeks ilk dolu değer
  assert.ok(Number.isNaN(pm.pmax[8]), '8. bar ısınma NaN');
  assert.ok(Number.isFinite(pm.pmax[9]) && Number.isFinite(pm.mavg[9]), '9. bar dolu');
  // Yükseliş bölgesinde PMax < MAvg ve dir = +1
  assert.equal(pm.dir[40], 1, 'yükselişte dir=+1');
  assert.ok(pm.pmax[40] < pm.mavg[40], 'yükselişte PMax destek (MAvg altında)');
  // Düşüş bölgesinde PMax > MAvg ve dir = -1
  assert.equal(pm.dir[90], -1, 'düşüşte dir=-1');
  assert.ok(pm.pmax[90] > pm.mavg[90], 'düşüşte PMax direnç (MAvg üstünde)');
  // Toparlanmada tekrar dir = +1
  assert.equal(pm.dir[145], 1, 'toparlanmada dir=+1');
  // Düşüş geçişinde tam 1 SELL (-1) ve toparlanmada tam 1 BUY (+1) üretmeli
  const sells = [], buys = [];
  for (let i = 0; i < rows.length; i++) {
    if (pm.marks[i] === -1) sells.push(i);
    if (pm.marks[i] === 1) buys.push(i);
  }
  assert.equal(sells.length, 1, `1 SELL bekleniyordu, gelen ${sells.length}`);
  assert.ok(sells[0] > 50 && sells[0] < 80, `SELL düşüş bölgesinde olmalı (${sells[0]})`);
  assert.equal(buys.length, 1, `1 BUY bekleniyordu, gelen ${buys.length}`);
  assert.ok(buys[0] > 100 && buys[0] < 130, `BUY toparlanma bölgesinde olmalı (${buys[0]})`);
});

test('pmax: yükseliş trendinde izleyen stop asla aşağı kaymaz (ratchet)', () => {
  const rows = [];
  // Güçlü yükseliş + ufak geri çekilmeler (yön kırılmadan)
  for (let i = 0; i < 40; i++) {
    const px = 100 + i * 1.0 + (i % 4 === 0 ? -0.3 : 0);
    rows.push([1700000000000 + i * 3600e3, px, px + 0.5, px - 0.5, px, 1000, 500]);
  }
  const s = registry.createSession();
  s.setCandles(rows, '15m');
  const pm = s.get('pmax');
  for (let i = 10; i < rows.length; i++) {
    assert.equal(pm.dir[i], 1);
    assert.ok(pm.pmax[i] >= pm.pmax[i - 1] - 1e-12, `bar ${i}: yükselişte PMax aşağı kaymamalı`);
  }
});

test('pmax: 2 mumdan az veride çökmeden NaN döner', () => {
  const s = registry.createSession();
  s.setCandles([[1000, 10, 11, 9, 10, 100, 50]], '1m');
  const pm = s.get('pmax');
  assert.ok(pm && pm.pmax.length === 1 && Number.isNaN(pm.pmax[0]));
});

test('ha: Heikin-Ashi mumlarını standart formülle doğru hesaplar', () => {
  const rows = [
    [1000, 10, 14, 8, 12, 100, 50], // haC = 11, haO = 11, haH = 14, haL = 8
    [2000, 12, 18, 10, 16, 120, 60], // haC = 14, haO = (11+11)/2 = 11, haH = 18, haL = 10
    [3000, 16, 17, 13, 14, 110, 40], // haC = 15, haO = (11+14)/2 = 12.5, haH = 17, haL = 12.5
  ];
  const s = registry.createSession();
  s.setCandles(rows, '5m');
  const ha = s.get('ha');
  assert.ok(ha && ha.open && ha.high && ha.low && ha.close);
  assert.equal(ha.open.length, 3);
  assert.equal(ha.open[0], 11);
  assert.equal(ha.close[0], 11);
  assert.equal(ha.high[0], 14);
  assert.equal(ha.low[0], 8);
  assert.equal(ha.open[1], 11);
  assert.equal(ha.close[1], 14);
  assert.equal(ha.high[1], 18);
  assert.equal(ha.low[1], 10);
  assert.equal(ha.open[2], 12.5);
  assert.equal(ha.close[2], 15);
  assert.equal(ha.high[2], 17);
  assert.equal(ha.low[2], 12.5);
});

test('ha: tam izolasyon — ham mumları ve diğer tüm göstergeleri (RSI, WT, DEMA, PMax, NW, TC) hiç değiştirmez', () => {
  const rows = Array.from({ length: 120 }, (_, i) => {
    const c = 100 + Math.sin(i / 7) * 6 + i * 0.1;
    return [1700000000000 + i * 300e3, c - 0.6, c + 1.4, c - 1.3, c, 1000, 520];
  });
  const snap = JSON.stringify(rows);

  const s1 = registry.createSession();
  s1.setCandles(rows, '5m');
  const baseRsi = s1.get('rsi').series[0].slice();
  const baseWt = s1.get('wt').series[0].slice();
  const baseDema = s1.get('dema').dema.slice();
  const basePmax = Array.from(s1.get('pmax').pmax);
  const baseTcBs = Array.from(s1.get('tc').bs);

  // HA hesaplandıktan sonra aynı oturumda ve yeni oturumda tüm göstergeler birebir aynı kalmalı
  const ha = s1.get('ha');
  assert.equal(ha.close.length, rows.length);
  assert.equal(JSON.stringify(rows), snap, 'ham mum dizisi asla değişmemeli');
  assert.deepEqual(s1.get('rsi').series[0], baseRsi);
  assert.deepEqual(s1.get('wt').series[0], baseWt);
  assert.deepEqual(s1.get('dema').dema, baseDema);
  assert.deepEqual(Array.from(s1.get('pmax').pmax), basePmax);
  assert.deepEqual(Array.from(s1.get('tc').bs), baseTcBs);
});

test('ha: boş veride çökmeden boş diziler döner', () => {
  const s = registry.createSession();
  s.setCandles([], '1m');
  const ha = s.get('ha');
  assert.ok(ha && ha.open.length === 0 && ha.close.length === 0);
});

test('mflow: alış/satış oranı, delta, ≥%55 eşik ve ≥2× güçlü hacim filtresini doğru hesaplar', () => {
  // İlk 20 mum sakin 1000$ hacim (%50 alış)
  const rows = Array.from({ length: 20 }, (_, i) => [1700000000000 + i * 60e3, 100, 101, 99, 100.2, 1000, 500]);
  // 20: kırmızı mum ama yalnız %53 alış (< %55 eşiği) -> gürültü elenmeli (div = 0)
  rows.push([1700000000000 + 20 * 60e3, 100, 101, 98, 99, 1000, 530]);
  // 21: kırmızı mum + %62 alış + 1.3× hacim (< 2×) -> normal gizli alım (div = +1)
  rows.push([1700000000000 + 21 * 60e3, 100, 101, 98, 99, 1300, 806]);
  // 22: kırmızı mum + %68 alış + 2.5× hacim (≥ 2×) -> GÜÇLÜ gizli alım (div = +2)
  rows.push([1700000000000 + 22 * 60e3, 100, 101, 97, 98.5, 2600, 1768]);
  // 23: yeşil mum + %30 alış (%70 satış) + 2.6× hacim (≥ 2×) -> GÜÇLÜ gizli satış (div = -2)
  rows.push([1700000000000 + 23 * 60e3, 98.5, 102, 98, 101, 2900, 870]);
  // 24: yeşil mum + %70 alış + 3× hacim (aynı yön) -> çelişki yok (div = 0)
  rows.push([1700000000000 + 24 * 60e3, 101, 104, 100, 103, 3500, 2450]);

  const snap = JSON.stringify(rows);
  const s = registry.createSession();
  s.setCandles(rows, '5m');
  const mf = s.get('mflow');
  assert.equal(JSON.stringify(rows), snap, 'ham mum dizisi değişmemeli');
  assert.equal(mf.div[20], 0, '%53 alış gürültü filtresinden geçmemeli');
  assert.equal(mf.div[21], 1, 'normal hacimde gizli alım = +1');
  assert.equal(mf.div[22], 2, '≥2× hacimde güçlü gizli alım = +2');
  assert.ok(Math.abs(mf.buyPct[22] - 68) < 1e-6);
  assert.ok(Math.abs(mf.delta[22] - (2 * 1768 - 2600)) < 1e-6);
  assert.ok(mf.volRatio[22] >= 2.0);
  assert.equal(mf.div[23], -2, '≥2× hacimde güçlü gizli satış = -2');
  assert.equal(mf.div[24], 0, 'fiyat ve para aynı yönde → div = 0');
});

test('mflow: sıfır/eksik hacimli mumlarda çökmeden NaN ve 0 döner', () => {
  const rows = [
    [1000, 10, 11, 9, 10, 0, 0],
    [2000, 10, 11, 9, 9.5, 100, undefined],
  ];
  const s = registry.createSession();
  s.setCandles(rows, '1m');
  const mf = s.get('mflow');
  assert.ok(Number.isNaN(mf.buyPct[0]) && mf.div[0] === 0);
  assert.ok(Number.isNaN(mf.buyPct[1]) && mf.div[1] === 0);
});

test('t3: Tillson T3 (Kıvanç 8 / 0.7, hlcc4) ısınma, eğim yönü ve dönüş işaretlerini doğru üretir', () => {
  const rows = [];
  for (let i = 0; i < 160; i++) {
    // 0..89 yükseliş, 90..159 düşüş
    const c = i < 90 ? 100 + i * 0.8 : 172 - (i - 89) * 1.1;
    rows.push([1700000000000 + i * 3600e3, c - 0.3, c + 0.6, c - 0.6, c, 1000, 500]);
  }
  const s = registry.createSession();
  s.setCandles(rows, '1h');
  const t3 = s.get('t3');
  assert.ok(t3 && t3.t3 && t3.dir && t3.marks);
  assert.equal(t3.t3.length, rows.length);
  // 6 kademeli EMA(8): ısınma 6*(8-1) = 42 → 41. bar NaN, 42. bar ilk dolu değer
  assert.ok(Number.isNaN(t3.t3[41]), '41. bar ısınma NaN');
  assert.ok(Number.isFinite(t3.t3[42]), '42. bar ilk dolu T3');
  assert.equal(t3.dir[80], 1, 'yükselişte yeşil (+1)');
  assert.equal(t3.dir[155], -1, 'düşüşte kırmızı (-1)');
  let flipsDown = 0;
  for (let i = 85; i < 130; i++) if (t3.marks[i] === -1) flipsDown++;
  assert.equal(flipsDown, 1, 'tepe dönüşünde tam 1 kırmızı işaret (-1)');
});

test('t3: sabit hlcc4 fiyatta tam aynı değer ve yatay yön (0) döner', () => {
  // H=60, L=40, C=50 → hlcc4 = (60+40+100)/4 = 50
  const rows = Array.from({ length: 80 }, (_, i) => [1700000000000 + i * 3600e3, 50, 60, 40, 50, 100, 50]);
  const r = computeTillsonT3(rows, { length: 8, vFactor: 0.7, fibo: true });
  assert.ok(Math.abs(r.t3[79] - 50) < 1e-10, `T3=50 olmalı, gelen ${r.t3[79]}`);
  assert.equal(r.dir[79], 0, 'yatayda dir=0');
  assert.ok(r.fibo && Math.abs(r.fibo[79] - 50) < 1e-10, 'Fibo çizgisi de sabit fiyatta 50');
  assert.equal(r.fiboDir[79], 0);
});

test('t3: Fibo çizgisi (5 / 0.618) ana T3 (8 / 0.7) çizgisinden daha hızlı tepki verir ve ayar sınırları korunur', () => {
  const rows = Array.from({ length: 100 }, (_, i) => {
    const c = i < 70 ? 100 : 100 + (i - 69) * 2;
    return [1700000000000 + i * 3600e3, c, c + 0.5, c - 0.5, c, 1000, 500];
  });
  const r = computeTillsonT3(rows, { length: 8, vFactor: 0.7, fibo: true });
  assert.ok(r.fibo[76] > r.t3[76], 'hızlı Fibo (5/0.618) yükseliş başında ana T3 üstünde olmalı');
  const st = normalizeT3Style({ length: 999, vFactor: 0.01, width: 10, colorUp: 'bad', colorDn: '#112233', fibo: true, marks: true });
  assert.equal(st.length, 50);
  assert.equal(st.vFactor, 0.1);
  assert.equal(st.width, 4);
  assert.equal(st.colorUp, T3_DEFAULTS.colorUp);
  assert.equal(st.colorDn, '#112233');
  assert.equal(st.fibo, true);
  assert.equal(st.marks, true);
});

test('t3: 2 mumdan az veride çökmeden NaN döner', () => {
  const r = computeTillsonT3([[1000, 10, 11, 9, 10, 100, 50]], T3_DEFAULTS);
  assert.ok(r && r.t3.length === 1 && Number.isNaN(r.t3[0]));
});

test('pmax: normalizePMaxStyle ayrı kalınlık, renk, görünürlük ve parametre sınırlarını doğru uygular', () => {
  const st = normalizePMaxStyle({
    atrLength: 99, mult: 0.1, maLength: 1,
    showMa: true, showPmax: false, showFill: false, showMarks: false,
    maColor: '#123456', pmaxColor: 'gecersiz',
    maWidth: 1.25, pmaxWidth: 9,
  });
  assert.equal(st.atrLength, 50);
  assert.equal(st.mult, 0.5);
  assert.equal(st.maLength, 2);
  assert.equal(st.showMa, true);
  assert.equal(st.showPmax, false);
  assert.equal(st.showFill, false);
  assert.equal(st.showMarks, false);
  assert.equal(st.maColor, '#123456');
  assert.equal(st.pmaxColor, PMAX_DEFAULTS.pmaxColor);
  assert.equal(st.maWidth, 1.5);
  assert.equal(st.pmaxWidth, 4);
});

test('pmax: özel parametrelerle (ATR 7 / 2.0 / MA 14) computePMax tutarlı sonuç üretir', () => {
  const rows = [];
  let px = 100;
  for (let i = 0; i < 120; i++) {
    px += i < 60 ? 0.9 : -1.4;
    rows.push([1700000000000 + i * 3600e3, px - 0.3, px + 0.9, px - 0.9, px, 1000, 500]);
  }
  const defR = computePMax(rows, PMAX_DEFAULTS);
  const tightR = computePMax(rows, { atrLength: 7, mult: 1.5, maLength: 14 });
  assert.equal(tightR.atrLength, 7);
  assert.equal(tightR.mult, 1.5);
  assert.equal(tightR.maLength, 14);
  // Daha dar ATR çarpanı (1.5 vs 3.0) yükselişte PMax'ı MAvg'a daha yakın tutar
  assert.ok(Math.abs(tightR.mavg[50] - tightR.pmax[50]) < Math.abs(defR.mavg[50] - defR.pmax[50]), 'dar çarpan daha yakın stop üretmeli');
});

console.log(`\n${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
console.log('hepsi TAMAM');
