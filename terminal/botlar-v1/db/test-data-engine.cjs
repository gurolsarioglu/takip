'use strict';
// Türev veri analiz motoru (data-engine.js), stratejiler (data-strategies.js) ve çizim yardımcıları (veri-charts.js) birim testleri.
// Çalıştır: node --test db/test-data-engine.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  DataStrategyRegistry,
  defaultLookback,
  resolveLiveFundingTime,
  emptyAnnotations,
} = require('../web/public/data-engine.js');

test('DataStrategyRegistry registers strategies, validates input, and rejects duplicates', () => {
  const reg = new DataStrategyRegistry();
  assert.throws(() => reg.register({ id: 'Bad_Id', name: 'X', direction: 'SHORT', analyze: () => ({}) }), TypeError);
  assert.throws(() => reg.register({ id: 'ok-id', name: '', direction: 'SHORT', analyze: () => ({}) }), TypeError);
  assert.throws(() => reg.register({ id: 'ok-id', name: 'X', direction: 'UP', analyze: () => ({}) }), TypeError);
  assert.throws(() => reg.register({ id: 'ok-id', name: 'X', direction: 'SHORT', analyze: null }), TypeError);

  reg.register({
    id: 'ornek-strateji',
    name: 'Örnek Strateji',
    direction: 'SHORT',
    description: 'Test açıklaması',
    defaults: { threshold: 10, lookbackHours: null },
    profiles: { siki: { threshold: 20 }, dengeli: { threshold: 10 } },
    analyze: () => ({ score: 42, level: 'watch', label: 'İZLE', summary: 'ok', missing: [], conditions: [], annotations: emptyAnnotations() }),
  });

  assert.throws(() => reg.register({ id: 'ornek-strateji', name: 'Dup', direction: 'SHORT', analyze: () => ({}) }), /kullanımda/i);
  const list = reg.list();
  assert.equal(list.length, 1);
  assert.equal(list[0].id, 'ornek-strateji');
  assert.equal(list[0].direction, 'SHORT');
  assert.equal(reg.get('ornek-strateji').defaults.threshold, 10);
  assert.equal(reg.get('yok'), null);
});

test('DataAnalysisSession isolates errors, returns null for unknown id, and freezes datasets', () => {
  const reg = new DataStrategyRegistry();
  let capturedCtx = null;
  reg.register({
    id: 'patlayan',
    name: 'Patlayan',
    direction: 'SHORT',
    defaults: { lookbackHours: null },
    analyze() { throw new Error('hesap patladı'); },
  });
  reg.register({
    id: 'incele',
    name: 'İncele',
    direction: 'SHORT',
    defaults: { x: 1, lookbackHours: null },
    profiles: { siki: { x: 2 } },
    analyze(ds, params, ctx) {
      capturedCtx = ctx;
      assert.throws(() => { ds.oi.push([999, 1, 1]); }, TypeError);
      assert.throws(() => { ds.oi[0][1] = 999; }, TypeError);
      return {
        score: params.x * 10,
        level: 'watch',
        label: 'TEST',
        summary: `x=${params.x},lb=${ctx.lookbackHours}`,
        missing: [],
        conditions: [],
        annotations: emptyAnnotations(),
      };
    },
  });

  const session = reg.createSession();
  const rawOi = [[1000, 10, 20], [5000, 11, 22]];
  session.setDataset({ symbol: 'BTCUSDT', period: '15m', oi: rawOi, liveFr: { t: 9000, ratePct: 0.1 } });
  rawOi[0][1] = 777; // dışarıdan değiştirilse bile oturum etkilenmemeli

  assert.equal(session.evaluate('bilinmeyen'), null);

  const errRes = session.evaluate('patlayan');
  assert.equal(errRes.strategyId, 'patlayan');
  assert.equal(errRes.score, 0);
  assert.equal(errRes.level, 'none');
  assert.equal(errRes.label, 'ANALİZ HATASI');
  assert.match(errRes.error, /hesap patladı/);
  assert.deepEqual(errRes.conditions, []);
  assert.deepEqual(errRes.annotations.oi, []);

  const r1 = session.evaluate('incele');
  assert.equal(r1.score, 10);
  assert.equal(r1.summary, 'x=1,lb=24');
  assert.equal(r1.error, null);
  assert.equal(capturedCtx.symbol, 'BTCUSDT');
  assert.equal(capturedCtx.period, '15m');
  assert.equal(capturedCtx.lookbackHours, 24);
  assert.equal(capturedCtx.nowT, 9000);

  // Profil veya parametre değişince önbellek ayrı anahtar kullanır
  const r2 = session.evaluate('incele', { profile: 'siki' });
  assert.equal(r2.score, 20);
  const r3 = session.evaluate('incele', { profile: 'siki', params: { x: 5, lookbackHours: 12 } });
  assert.equal(r3.score, 50);
  assert.equal(r3.summary, 'x=5,lb=12');
  assert.equal(capturedCtx.lookbackHours, 12);

  // lookbackHours null verilirse yeniden otomatik period değerine döner
  const r4 = session.evaluate('incele', { params: { lookbackHours: null } });
  assert.equal(r4.summary, 'x=1,lb=24');
  assert.equal(r4, r1); // aynı anahtar önbellekten döner
  const r5 = session.evaluate('incele', { params: { x: 3, lookbackHours: null } });
  assert.equal(r5.summary, 'x=3,lb=24');
  assert.equal(capturedCtx.lookbackHours, 24);
});

test('defaultLookback and resolveLiveFundingTime follow spec contracts', () => {
  assert.equal(defaultLookback('5m'), 8);
  assert.equal(defaultLookback('15m'), 24);
  assert.equal(defaultLookback('1h'), 72);
  assert.equal(defaultLookback('4h'), 168);
  assert.equal(defaultLookback('1d'), 336);
  assert.equal(defaultLookback('unknown'), 72);

  const h = 3600e3;
  assert.equal(resolveLiveFundingTime({ t: 5000, nextFunding: 6000 }, 1000), 5000);
  assert.equal(resolveLiveFundingTime({ nextFunding: 6000 }, 1000), 6000);
  assert.equal(resolveLiveFundingTime({ intervalHours: 4 }, 1000), 1000 + 4 * h);
  assert.equal(resolveLiveFundingTime({}, 1000), 1000 + 8 * h);
  assert.equal(resolveLiveFundingTime(null, 1000), null);
});
