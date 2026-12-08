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

console.log(`\n${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
console.log('hepsi TAMAM');
