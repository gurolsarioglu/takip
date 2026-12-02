'use strict';
// Yorulma (Ters Yön) sınıflandırıcısı birim testleri: node db/test-yorulma.cjs
const assert = require('node:assert/strict');
const { classifyYorulma } = require('../web/public/signal-panel.js');

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('  ✓', name); }
  catch (e) { fail++; console.error('  ✗', name, '→', e.message); }
}

console.log('\nYorulma (Ters Yön) sınıflandırıcısı');

test('düşüş sinyali + Divergence + aşırı RSI → Ters LONG', () => {
  const r = classifyYorulma({
    dir: 'down',
    text: '🔴 #SOLUSDT ⭐️\nRSI: <b>1m.24❗️ | 5m.28❗️</b>\nDivergence: 1m✅ 5m✅\nWT Cross: 1m🟢',
  });
  assert.equal(r.yorulma, true);
  assert.equal(r.reverseSide, 'LONG');
  assert.equal(r.label, '🔥 Ters LONG');
  assert.equal(r.score, 3);
});

test('yükseliş sinyali + WT Cross + aşırı RSI → Ters SHORT', () => {
  const r = classifyYorulma({
    dir: 'up',
    text: '🟢 #BTCUSDT\nRSI: <b>1m.79❗️ | 5m.72❗️</b>\nWT Cross: 5m🔴',
  });
  assert.equal(r.yorulma, true);
  assert.equal(r.reverseSide, 'SHORT');
  assert.equal(r.label, '🔥 Ters SHORT');
  assert.equal(r.score, 2);
});

test('sadece aşırı RSI (Div veya WT Cross yok) → yorulma sayılmaz', () => {
  const r = classifyYorulma({
    dir: 'up',
    text: '🟢 #ETHUSDT\nRSI: <b>1m.82❗️</b>',
  });
  assert.equal(r.yorulma, false);
});

test('yönsüz veya boş mesaj → yorulma false', () => {
  assert.equal(classifyYorulma({ dir: null, text: 'test' }).yorulma, false);
  assert.equal(classifyYorulma(null).yorulma, false);
});

console.log(`\n${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
console.log('hepsi TAMAM');
