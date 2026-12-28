'use strict';
// Adres çubuksuz Document PiP pencere yöneticisi (popout-dock.js) birim testleri: node db/test-popout.cjs
const assert = require('node:assert/strict');
const D = require('../web/public/popout-dock.js');

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('  ✓', name); }
  catch (e) { fail++; console.error('  ✗', name, '→', e.message); }
}

console.log('\nAdres çubuksuz pencere yöneticisi (popout-dock.js)');

test('buildPanelSpec: sinyal ve kart için mutlak aynı-köken URL üretir (about:blank güvenli)', () => {
  const s = D.buildPanelSpec('sinyal', { bot: '4sniper', label: '4S Sniper', sym: 'rifusdt' }, 'http://localhost:3200');
  assert.equal(s.key, 'bot:4sniper');
  assert.equal(s.title, '4S Sniper');
  assert.equal(s.url, 'http://localhost:3200/sinyal.html?bot=4sniper&sym=RIFUSDT');

  const k = D.buildPanelSpec('kart', { sym: 'BTCUSDT' }, 'http://127.0.0.1:3200/');
  assert.equal(k.key, 'kart');
  assert.equal(k.url, 'http://127.0.0.1:3200/kart.html?s=BTCUSDT');

  const v = D.buildPanelSpec('veri', { sym: 'powerusdt' }, 'http://localhost:3200');
  assert.equal(v.key, 'veri');
  assert.equal(v.kind, 'veri');
  assert.equal(v.url, 'http://localhost:3200/veri.html?s=POWERUSDT');

  const is = D.buildPanelSpec('isi', { sym: 'homeusdt' }, 'http://localhost:3200');
  assert.equal(is.key, 'isi');
  assert.equal(is.kind, 'isi');
  assert.equal(is.title, 'Tasfiye haritası');
  assert.equal(is.url, 'http://localhost:3200/isi.html?s=HOMEUSDT');
});

test('buildPanelSpec: geçersiz veya boş bot/sembol → null döner', () => {
  assert.equal(D.buildPanelSpec('sinyal', { bot: '' }), null);
  assert.equal(D.buildPanelSpec('kart', { sym: 'A' }), null);
  assert.equal(D.buildPanelSpec('veri', { sym: '!' }), null);
  assert.equal(D.buildPanelSpec('isi', { sym: 'X' }), null);
  assert.equal(D.buildPanelSpec('bilinmeyen', { bot: 'm1' }), null);
});

test('buildPanelSpec: bot kimliğindeki güvenli olmayan karakterler temizlenir', () => {
  const s = D.buildPanelSpec('sinyal', { bot: 'M1-Premium!../', sym: 'SOL-USDT' }, 'http://localhost:3200');
  assert.equal(s.key, 'bot:m1-premium');
  assert.equal(s.url, 'http://localhost:3200/sinyal.html?bot=m1-premium&sym=SOLUSDT');
});

test('buildPanelSpec: egitim için tekil anahtar, kodlanmış URL ve yol koruması', () => {
  const e = D.buildPanelSpec('egitim', { file: 'M1 bot ve Cros KASA.mp4', title: 'M1 bot ve Cros KASA' }, 'http://localhost:3200');
  assert.equal(e.key, 'egitim');
  assert.equal(e.kind, 'egitim');
  assert.equal(e.title, 'M1 bot ve Cros KASA');
  assert.equal(e.url, 'http://localhost:3200/egitim.html?f=M1%20bot%20ve%20Cros%20KASA.mp4');
  assert.equal(D.buildPanelSpec('egitim', { file: '' }), null);
  assert.equal(D.buildPanelSpec('egitim', { file: '../server.cjs' }), null);
  assert.equal(D.buildPanelSpec('egitim', { file: 'alt\\video.mp4' }), null);
});

console.log(`\n${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
console.log('hepsi TAMAM');
