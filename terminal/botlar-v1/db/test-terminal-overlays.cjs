'use strict';
// Terminal fiyat grafiği katman göstergeleri (Nadaraya-Watson vb.) birim testleri.
// Çalıştır: node db/test-terminal-overlays.cjs
const assert = require('node:assert/strict');
const { nwRepaint } = require('../lib/ind.cjs');
const { registry } = require('../web/public/terminal-indicators.js');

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

console.log(`\n${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
console.log('hepsi TAMAM');
