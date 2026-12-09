'use strict';
// Faz 2 #4: 4 Zaman Dilimi (MTF) Gösterge Matrisi birim ve gerçek gösterge motoru testleri.
// Çalıştırma: node db/test-mtf-matrix.cjs
const assert = require('node:assert/strict');
const M = require('../web/public/mtf-matrix.js');
const { registry } = require('../web/public/terminal-indicators.js');

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('  ✓', name); }
  catch (e) { fail++; console.error('  ✗', name, '→', e.message); }
}

function mockInd(map) {
  return { get: k => map[k] || null };
}

console.log('\n4 Zaman Dilimi (MTF) Gösterge Matrisi (mtf-matrix.js)');

test('3/4 aşırı satım uyumu, renk tonları ve özet rozeti', () => {
  const panes = [
    { i: 0, tf: '5m', data: [[1, 100, 101, 98, 99, 1000]], indicators: mockInd({ rsi: { series: [[24.2], [32.1]] }, srsi: { series: [[8.5], [14.0]] }, wt: { series: [[-66.4], [-58.0]], marks: [0, 0, 1] }, dema: { dema: [100] } }) },
    { i: 1, tf: '15m', data: [[1, 100, 101, 98, 99, 1000]], indicators: mockInd({ rsi: { series: [[28.5], [35.0]] }, srsi: { series: [[15.2], [20.1]] }, wt: { series: [[-61.0], [-63.0]], marks: [0, 1, 0] }, dema: { dema: [101] } }) },
    { i: 2, tf: '1h', data: [[1, 100, 101, 98, 99, 1000]], indicators: mockInd({ rsi: { series: [[29.9], [41.0]] }, srsi: { series: [[19.4], [25.0]] }, wt: { series: [[-45.0], [-50.0]], marks: [0, 0, 0] }, dema: { dema: [102] } }) },
    { i: 3, tf: '4h', data: [[1, 100, 101, 98, 99, 1000]], indicators: mockInd({ rsi: { series: [[52.0], [50.0]] }, srsi: { series: [[48.0], [45.0]] }, wt: { series: [[12.3], [8.1]], marks: [0, 0, 0] }, dema: { dema: [98] } }) },
  ];
  const m = M.computeMatrix(panes);
  assert.equal(m.summary.label, '3/4 Aşırı Satım');
  assert.equal(m.summary.tone, 'os');
  assert.equal(m.cols[0].rsi.tone, 'os');
  assert.equal(m.cols[0].wtCross.text, '▲ canlı');
  assert.equal(m.cols[0].wtCross.live, true);
  assert.equal(m.cols[0].wtCross.tone, 'os-soft');
  assert.equal(m.cols[1].wtCross.text, '▲ 1m');
  assert.equal(m.cols[1].wtCross.live, false);
  assert.equal(m.cols[1].wtCross.tone, 'os');
  assert.equal(m.cols[0].dema.text, '−1.00%');
  assert.equal(m.cols[0].dema.tone, 'dn');
  assert.equal(m.cols[3].dema.tone, 'up');
});

test('aşırı alım (4/4) ve aşağı WT Cross (2 mum önce)', () => {
  const mk = i => ({
    i, tf: ['5m', '15m', '1h', '4h'][i],
    data: [[1, 100, 105, 99, 104, 1000]],
    indicators: mockInd({
      rsi: { series: [[76.4], [68.2]] },
      srsi: { series: [[92.1], [88.0]] },
      wt: { series: [[68.5], [64.0]], marks: [-1, 0, 0] },
      dema: { dema: [100] },
    }),
  });
  const m = M.computeMatrix([0, 1, 2, 3].map(mk));
  assert.equal(m.summary.label, '4/4 Aşırı Alım');
  assert.equal(m.summary.tone, 'ob');
  assert.equal(m.cols[0].wtCross.text, '▼ 2m');
  assert.equal(m.cols[0].wtCross.tone, 'ob');
  assert.equal(m.cols[0].dema.text, '+4.00%');
});

test('boş veri / null / NaN asla 0 olarak yorumlanmaz, "—" döner', () => {
  const panes = [
    { i: 0, tf: '5m', data: [], indicators: null },
    { i: 1, tf: '15m', data: [[1, null, null, null, null, 0]], indicators: mockInd({ rsi: { series: [[null, NaN]] }, srsi: { series: [[undefined]] }, wt: { series: [[null]], marks: [0] }, dema: { dema: [null] } }) },
  ];
  const m = M.computeMatrix(panes);
  assert.equal(m.cols[0].ready, false);
  assert.equal(m.cols[1].ready, false);
  assert.equal(m.cols[1].rsi.text, '—');
  assert.equal(m.cols[1].srsi.text, '—');
  assert.equal(m.cols[1].wt.text, '—');
  assert.equal(m.cols[1].dema.text, '—');
  assert.equal(m.summary.label, 'Yükleniyor…');
});

test('gerçek terminal-indicators.js oturumu ile uçtan uca entegrasyon', () => {
  // 120 mumluk keskin düşüş serisi → gerçek RSI/SRSI/WT aşırı satım üretmeli
  const t0 = 1796100000000;
  const rows = [];
  let px = 200;
  for (let i = 0; i < 120; i++) {
    px = i < 95 ? px * (1 + (i % 2 === 0 ? 0.002 : -0.0018)) : i < 115 ? px * 0.988 : px * 0.96;
    rows.push([t0 + i * 300e3, px * 1.003, px * 1.006, px * 0.996, px, 10000, 4000]);
  }
  const sess = registry.createSession();
  sess.setCandles(rows, '5m');
  const col = M.readPane({ i: 0, tf: '5m', data: rows, indicators: sess });
  assert.equal(col.ready, true);
  assert.equal(col.rsi.tone, 'os');
  assert.equal(col.wt.tone, 'os');
  assert.equal(col.zone, 'os');
  assert.ok(col.dema.pct < 0);
  const col1m = M.readPane({ i: 0, tf: '1m', data: rows, indicators: sess });
  assert.equal(col1m.label, '1dk');
  assert.equal(col1m.ready, true);
});

console.log(`\n${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
console.log('hepsi TAMAM');
