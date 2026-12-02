'use strict';
// #1 Tasfiye & Balina Baloncuk Katmanı birim testleri: node db/test-flow-overlay.cjs
const assert = require('node:assert/strict');
const F = require('../web/public/flow-overlay.js');

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('  ✓', name); }
  catch (e) { fail++; console.error('  ✗', name, '→', e.message); }
}

function mockCtx() {
  const calls = [];
  const noop = name => (...a) => calls.push([name, a]);
  return {
    calls,
    save: noop('save'), restore: noop('restore'), beginPath: noop('beginPath'), closePath: noop('closePath'),
    rect: noop('rect'), clip: noop('clip'), arc: noop('arc'), moveTo: noop('moveTo'), lineTo: noop('lineTo'),
    fill: noop('fill'), stroke: noop('stroke'), fillText: noop('fillText'),
  };
}

console.log('\nTasfiye & Balina katmanı (flow-overlay.js)');

const t0 = 1796180000000, iv = 300e3;
const candles = Array.from({ length: 10 }, (_, i) => [t0 + i * iv, 100 + i, 104 + i, 98 + i, 102 + i, 1000]);
const g = { L: 0, barW: 20, i0: 0, i1: 10, top1: 10, bot1: 210, lo: 95, hi: 120, plotW: 300 };

test('bubbleRadius: tutarla logaritmik ve sınırlı büyür', () => {
  const rSmall = F.bubbleRadius(5000);
  const rMid = F.bubbleRadius(100000);
  const rHuge = F.bubbleRadius(50000000);
  assert.ok(rSmall < rMid && rMid < rHuge);
  assert.ok(rSmall >= 4.5 && rHuge <= 16);
});

test('clusterEvents: aynı mumdaki tasfiyeleri toplar ve balinalarda ağırlıklı fiyat hesaplar', () => {
  const liq = [
    [t0 + iv * 3 + 10e3, 'L', 40000],
    [t0 + iv * 3 + 45e3, 'L', 60000],
    [t0 + iv * 5 + 5e3, 'S', 25000],
  ];
  const big = [
    [t0 + iv * 4 + 20e3, 105, 50000, 1],
    [t0 + iv * 4 + 40e3, 107, 150000, 1],
  ];
  const cl = F.clusterEvents(candles, liq, big, 0, 10, iv);
  assert.equal(cl.length, 3);
  const l3 = cl.find(x => x.kind === 'liq' && x.idx === 3);
  assert.equal(l3.usd, 100000);
  assert.equal(l3.count, 2);
  assert.equal(l3.price, candles[3][3]); // long tasfiyesi mum dibinde (low)
  const b4 = cl.find(x => x.kind === 'big' && x.idx === 4);
  assert.equal(b4.usd, 200000);
  assert.equal(b4.price, 106.5); // (105*50 + 107*150) / 200
});

test('drawAll: kırpma, baloncuk/elmas çizimi ve hover hits üretimi', () => {
  const liq = [[t0 + iv * 2 + 5e3, 'L', 180000]];
  const big = [[t0 + iv * 6 + 5e3, 108, 75000, -1]];
  const hits = [], ctx = mockCtx();
  const drawn = F.drawAll(ctx, candles, iv, g, { liq, big, showLiq: true, showBig: true, hits });
  assert.equal(drawn.length, 2);
  assert.equal(hits.length, 2);
  assert.ok(ctx.calls.some(([fn]) => fn === 'clip'));
  assert.ok(ctx.calls.some(([fn]) => fn === 'arc'));
  assert.ok(hits[0].items[0].name.includes('Long Tasfiyesi'));
  assert.ok(hits[1].items[0].name.includes('Balina Satış'));
});

console.log(`\n${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
console.log('hepsi TAMAM');
