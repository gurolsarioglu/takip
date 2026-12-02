'use strict';
// #3 Fırsat Radarı süzgeç motoru birim testleri: node db/test-radar.cjs
const assert = require('node:assert/strict');
const R = require('../web/public/radar-filter.js');

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('  ✓', name); }
  catch (e) { fail++; console.error('  ✗', name, '→', e.message); }
}

console.log('\nFırsat Radarı motoru (radar-filter.js)');

const keys = ['BTCUSDT', 'SOLUSDT', 'ETHUSDT', 'DOGEUSDT', 'LOWVOLUSDT'];
const tick = {
  BTCUSDT: [60000, -2.0, 5e9],
  SOLUSDT: [150, 5.0, 8e8],
  ETHUSDT: [3000, -1.5, 2e9],
  DOGEUSDT: [0.15, -6.0, 4e8],
  LOWVOLUSDT: [1.0, 25.0, 1e6],
};
const zt = {
  rows: {
    BTCUSDT: [-0.8, 42, 5e7, 0.01, 500000, 100000],
    SOLUSDT: [2.4, 72, 2e7, -0.09, 120000, 900000],
    ETHUSDT: [-0.2, 50, 3e7, 0.01, 50000, 20000],
    DOGEUSDT: [-1.8, 25, 1e7, 0.07, 450000, 30000],
  },
};

test('liq radarı: son 1 saat tasfiyesine göre büyükten küçüğe sıralar', () => {
  const res = R.filterAndRank('liq', keys, { tick, zt });
  assert.equal(res[0].s, 'SOLUSDT'); // 1.02M
  assert.equal(res[1].s, 'BTCUSDT'); // 600K
  assert.equal(res[2].s, 'DOGEUSDT'); // 480K
  assert.equal(res[0].tone, 'up'); // short tasfiyesi baskın
});

test('fr radarı: |FR| >= 0.05 olan aşırı funding adaylarını sıralar', () => {
  const res = R.filterAndRank('fr', keys, { tick, zt });
  assert.deepEqual(res.map(x => x.s), ['SOLUSDT', 'DOGEUSDT']);
});

test('m5 radarı: sert 5dk hareket + alış/satış dengesizliğini öne çıkarır', () => {
  const res = R.filterAndRank('m5', keys, { tick, zt });
  assert.equal(res[0].s, 'SOLUSDT');
  assert.ok(res.some(x => x.s === 'DOGEUSDT'));
  assert.ok(!res.some(x => x.s === 'ETHUSDT'));
});

test('btc radarı: BTC düşerken yükselen (zıt ayrışan) likit coinleri en üste taşır', () => {
  const res = R.filterAndRank('btc', keys, { tick, zt });
  assert.equal(res[0].s, 'SOLUSDT'); // BTC -0.8% iken SOL +2.4% (+3.2% RS + zıt yön bonusu)
  assert.ok(!res.some(x => x.s === 'BTCUSDT'));
  assert.ok(!res.some(x => x.s === 'LOWVOLUSDT')); // düşük hacimli elendi
});

console.log(`\n${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
console.log('hepsi TAMAM');
