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

// ---------- Task 3: dusus-baslangici stratejisi testleri ----------
const HOUR = 3600e3;
const T0 = Date.UTC(2026, 11, 2, 12, 0, 0);

function mkSeries(n, stepMs, fn, endT = T0) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = endT - (n - 1 - i) * stepMs;
    out.push([t, ...fn(i, n, t)]);
  }
  return out;
}

function makeFullDropDataset(period = '1h', stepMs = HOUR) {
  // 48 bar: ilk 30 bar yükseliş/şişme, son 18 bar zirveden dağıtım/çıkış (FIGHTUSDT benzeri)
  const oi = mkSeries(48, stepMs, i => {
    const k = i <= 30 ? i / 30 : 1 - (i - 30) / 17;
    const qty = i <= 30 ? 1.5e6 + k * 0.4e6 : 1.9e6 - ((i - 30) / 17) * 0.16e6; // zirveden -8.4%
    const usd = i <= 30 ? 30e6 + k * 9e6 : 39e6 - ((i - 30) / 17) * 3.8e6;     // zirveden -9.7%
    return [qty, usd];
  });
  const fr = mkSeries(20, 8 * HOUR, i => {
    // 14. ödemede %0.24 zirve, sonra %0.08'e soğuyor
    const v = i < 12 ? 0.01 : i === 14 ? 0.24 : i < 14 ? 0.08 + (i - 12) * 0.06 : 0.24 - (i - 14) * 0.032;
    return [v];
  });
  const topPos = mkSeries(48, stepMs, i => {
    const lp = i <= 34 ? 52 + (i / 34) * 12 : 64 - ((i - 34) / 13) * 4; // zirve %64 -> %60 (-4 puan)
    return [lp, 100 - lp, lp / (100 - lp)];
  });
  const globAcc = mkSeries(48, stepMs, () => [30, 70, 30 / 70]); // kalabalık %70 Short (%30 Long)
  const basis = mkSeries(48, stepMs, i => {
    const br = i <= 25 ? 0.15 + (i / 25) * 0.32 : 0.47 - ((i - 25) / 22) * 0.28; // %0.47 -> %0.19
    return [100 + br, 100, br, br];
  });
  const taker = mkSeries(48, stepMs, i => {
    const r = i >= 43 ? 0.84 : 1.08;
    return [100 * r, 100, r];
  });
  return {
    symbol: 'FIGHTUSDT',
    period,
    oi,
    topPos,
    globAcc,
    basis,
    taker,
    fr,
    liveFr: { t: T0 + 4 * HOUR, ratePct: 0.075, intervalHours: 8, markPrice: 0.25 },
  };
}

test('dusus-baslangici flags full peak-distribution drop as strong with valid annotations', () => {
  const { registry } = require('../web/public/data-strategies.js');
  const session = registry.createSession();
  session.setDataset(makeFullDropDataset('1h', HOUR));
  const res = session.evaluate('dusus-baslangici', { profile: 'dengeli' });

  assert.equal(res.level, 'strong');
  assert.equal(res.label, 'GÜÇLÜ DÜŞÜŞ SİNYALİ');
  assert.ok(res.score >= 95, `beklenen >=95, gelen ${res.score}`);
  assert.deepEqual(res.missing, []);
  const byId = Object.fromEntries(res.conditions.map(c => [c.id, c]));
  assert.equal(byId['oi-exit'].status, 'pass');
  assert.equal(byId['fr-exhaustion'].status, 'pass');
  assert.equal(byId['whale-crowd'].status, 'pass');
  assert.equal(byId['basis-cooling'].status, 'pass');
  assert.equal(byId['taker-sell'].status, 'pass');
  assert.ok(res.summary.includes('·'));

  assert.ok(res.annotations.oi.some(a => a.type === 'arrow' && a.axis === 'right'));
  assert.ok(res.annotations.fr.some(a => a.type === 'hline' && a.axis === 'right'));
  assert.ok(res.annotations.fr.some(a => a.type === 'arrow' && a.t2 === T0 + 4 * HOUR));
  assert.ok(res.annotations.topPos.some(a => a.type === 'arrow' && a.axis === 'left'));
  assert.ok(res.annotations.globAcc.some(a => a.type === 'zone' && a.t1 < a.t2));
  assert.ok(res.annotations.basis.some(a => a.type === 'arrow' && a.axis === 'right'));
  assert.ok(res.annotations.taker.some(a => a.type === 'zone'));
});

test('dusus-baslangici reaches strong (70) with core 3 rules alone (OI + Funding + Basis)', () => {
  const { registry } = require('../web/public/data-strategies.js');
  const ds = makeFullDropDataset('1h', HOUR);
  ds.topPos = mkSeries(48, HOUR, () => [50, 50, 1]);
  ds.globAcc = mkSeries(48, HOUR, () => [50, 50, 1]);
  ds.taker = mkSeries(48, HOUR, () => [120, 100, 1.2]);
  const session = registry.createSession();
  session.setDataset(ds);
  const res = session.evaluate('dusus-baslangici', { profile: 'dengeli' });
  assert.equal(res.score, 70);
  assert.equal(res.level, 'strong');
});

test('dusus-baslangici returns watch (never strong/early) when pump is inflated but unbroken', () => {
  const { registry } = require('../web/public/data-strategies.js');
  const session = registry.createSession();
  session.setDataset({
    symbol: 'PUMPUSDT',
    period: '1h',
    oi: mkSeries(30, HOUR, i => [1e6 + i * 2e4, 10e6 + i * 3e5]), // sürekli artıyor
    fr: mkSeries(15, 8 * HOUR, i => [0.02 + i * 0.012]),          // son barda zirve +%0.188
    topPos: mkSeries(30, HOUR, () => [50, 50, 1]),
    globAcc: mkSeries(30, HOUR, () => [50, 50, 1]),
    basis: mkSeries(30, HOUR, i => [100 + 0.05 + i * 0.01, 100, 0.05 + i * 0.01, 0.05 + i * 0.01]), // zirve +%0.34
    taker: mkSeries(30, HOUR, () => [110, 100, 1.1]),
  });
  const res = session.evaluate('dusus-baslangici', { profile: 'dengeli' });
  assert.equal(res.level, 'watch');
  assert.equal(res.score, 20); // FR warn(12) + Basis warn(8)
});

test('dusus-baslangici returns none on calm/flat market and emits only FR threshold hline', () => {
  const { registry } = require('../web/public/data-strategies.js');
  const session = registry.createSession();
  session.setDataset({
    symbol: 'CALMUSDT',
    period: '1h',
    oi: mkSeries(30, HOUR, () => [1e6, 10e6]),
    fr: mkSeries(15, 8 * HOUR, () => [0.01]),
    topPos: mkSeries(30, HOUR, () => [50, 50, 1]),
    globAcc: mkSeries(30, HOUR, () => [50, 50, 1]),
    basis: mkSeries(30, HOUR, () => [100.01, 100, 0.01, 0.01]),
    taker: mkSeries(30, HOUR, () => [105, 100, 1.05]),
  });
  const res = session.evaluate('dusus-baslangici');
  assert.equal(res.level, 'none');
  assert.equal(res.score, 0);
  assert.equal(res.annotations.fr.length, 1);
  assert.equal(res.annotations.fr[0].type, 'hline');
  assert.equal(res.annotations.oi.length, 0);
  assert.equal(res.annotations.basis.length, 0);
  assert.equal(res.annotations.taker.length, 0);
});

test('dusus-baslangici normalizes score when basis is missing and ignores unused topAcc', () => {
  const { registry } = require('../web/public/data-strategies.js');
  const ds = makeFullDropDataset('1h', HOUR);
  ds.basis = [];
  const session = registry.createSession();
  session.setDataset(ds);
  const res = session.evaluate('dusus-baslangici');
  assert.deepEqual(res.missing, ['basis']);
  assert.equal(res.score, 100);
  assert.equal(res.level, 'strong');
});

test('dusus-baslangici guards small manual lookbackHours after slicing', () => {
  const { registry } = require('../web/public/data-strategies.js');
  const session = registry.createSession();
  session.setDataset({
    symbol: 'DAILYUSDT',
    period: '1d',
    oi: mkSeries(10, 24 * HOUR, i => [1000 - i * 20, 2000 - i * 40]),
    fr: mkSeries(10, 8 * HOUR, () => [0.01]),
    topPos: mkSeries(10, 24 * HOUR, () => [50, 50, 1]),
    globAcc: mkSeries(10, 24 * HOUR, () => [50, 50, 1]),
    basis: mkSeries(10, 24 * HOUR, () => [100, 100, 0, 0]),
    taker: mkSeries(10, 24 * HOUR, () => [100, 100, 1]),
  });
  const res = session.evaluate('dusus-baslangici', { params: { lookbackHours: 24 } });
  assert.equal(res.error, null);
  assert.ok(res.missing.includes('oi'));
});

test('dusus-baslangici respects siki/dengeli/erken profiles and custom param overrides', () => {
  const { registry } = require('../web/public/data-strategies.js');
  const ds = makeFullDropDataset('1h', HOUR);
  // Funding zirvesi %0.12 -> dengeli (0.10) geçer, siki (0.15) geçmez
  ds.fr = mkSeries(20, 8 * HOUR, i => [i === 14 ? 0.12 : i > 14 ? 0.05 : 0.01]);
  ds.liveFr = { t: T0 + 4 * HOUR, ratePct: 0.05, intervalHours: 8 };
  const session = registry.createSession();
  session.setDataset(ds);

  const rDengeli = session.evaluate('dusus-baslangici', { profile: 'dengeli' });
  const rSiki = session.evaluate('dusus-baslangici', { profile: 'siki' });
  const rOverride = session.evaluate('dusus-baslangici', { profile: 'siki', params: { frPeakMinPct: 0.11 } });
  assert.equal(rDengeli.conditions.find(c => c.id === 'fr-exhaustion').status, 'pass');
  assert.equal(rSiki.conditions.find(c => c.id === 'fr-exhaustion').status, 'fail');
  assert.equal(rOverride.conditions.find(c => c.id === 'fr-exhaustion').status, 'pass');
});

test('dusus-baslangici oi-exit handles single-metric drop as warn without degenerate arrow', () => {
  const { registry } = require('../web/public/data-strategies.js');
  const ds = makeFullDropDataset('1h', HOUR);
  // qty zirveden %8 düşerken usd hâlâ yükseliyor (son barda zirve)
  ds.oi = mkSeries(30, HOUR, i => [
    i <= 15 ? 1000 + i * 20 : 1300 - (i - 15) * 10,
    10000 + i * 200,
  ]);
  const session = registry.createSession();
  session.setDataset(ds);
  const res = session.evaluate('dusus-baslangici');
  const oiCond = res.conditions.find(c => c.id === 'oi-exit');
  assert.equal(oiCond.status, 'warn');
  assert.equal(oiCond.score, 12);
  assert.ok(!res.annotations.oi.some(a => a.type === 'arrow' && a.t1 === a.t2));
});

test('dusus-baslangici adapts lookback window between 15m (24h) and 1h (72h)', () => {
  const { registry } = require('../web/public/data-strategies.js');
  // 40 saat önce bir OI zirvesi var, son 24 saatte yatay
  const mkOi = (n, stepMs) => mkSeries(n, stepMs, (i, len, t) => {
    const ageH = (T0 - t) / HOUR;
    const bump = Math.abs(ageH - 40) < 3 ? 1.15 : 1.0;
    const tail = ageH < 2 ? 0.99 : 1.0;
    return [1000 * bump * tail, 20000 * bump * tail];
  });
  const base = makeFullDropDataset('1h', HOUR);
  const s1h = registry.createSession();
  s1h.setDataset({ ...base, period: '1h', oi: mkOi(72, HOUR) });
  const r1h = s1h.evaluate('dusus-baslangici');

  const s15m = registry.createSession();
  s15m.setDataset({ ...base, period: '15m', oi: mkOi(200, 15 * 60e3) });
  const r15m = s15m.evaluate('dusus-baslangici');

  assert.equal(r1h.conditions.find(c => c.id === 'oi-exit').status, 'pass');
  assert.equal(r15m.conditions.find(c => c.id === 'oi-exit').status, 'fail');
});

// ---------- Task 4: veri-charts.js saf koordinat & 6+1 görünüm yardımcıları ----------
test('veri-charts pure helpers: nearestByTime, zoomRange, panRange, computeDomain, clampLabelBox, sliceFunding14d', () => {
  const {
    nearestByTime,
    zoomRange,
    panRange,
    computeDomain,
    clampLabelBox,
    sliceFunding14d,
  } = require('../web/public/veri-charts.js');

  const rows = [[1000, 1], [2000, 2], [3000, 3], [4000, 4]];
  assert.equal(nearestByTime(rows, 1000)[0], 1000);
  assert.equal(nearestByTime(rows, 2400)[0], 2000);
  assert.equal(nearestByTime(rows, 2600)[0], 3000);
  assert.equal(nearestByTime(rows, 9999)[0], 4000);
  assert.equal(nearestByTime([], 2000), null);

  // zoomRange clamps inside full domain and enforces min span
  const zIn = zoomRange([0, 1000], [0, 1000], 0.5, 0.5, 100);
  assert.deepEqual(zIn, [250, 750]);
  const zOut = zoomRange([250, 750], [0, 1000], 0.5, 4, 100);
  assert.deepEqual(zOut, [0, 1000]);
  const zMin = zoomRange([400, 520], [0, 1000], 0.5, 0.1, 100);
  assert.equal(zMin[1] - zMin[0], 100);

  // panRange clamps to full bounds
  assert.deepEqual(panRange([200, 500], [0, 1000], 100), [300, 600]);
  assert.deepEqual(panRange([200, 500], [0, 1000], -500), [0, 300]);
  assert.deepEqual(panRange([200, 500], [0, 1000], 900), [700, 1000]);

  // computeDomain includes extras (e.g. 0 and hline y)
  const dom = computeDomain([0.01, 0.02], { extras: [0, 0.15], padRatio: 0.1 });
  assert.ok(dom[0] <= 0 && dom[1] >= 0.15);

  // clampLabelBox stays strictly within [pad, maxW-pad] × [pad, maxH-pad]
  const box = clampLabelBox(380, 190, 90, 24, 400, 200, 4);
  assert.equal(box.x, 306);
  assert.equal(box.y, 172);
  const boxTopLeft = clampLabelBox(-20, -10, 90, 24, 400, 200, 4);
  assert.equal(boxTopLeft.x, 4);
  assert.equal(boxTopLeft.y, 4);

  // sliceFunding14d slices 333-day 8h funding history to last 14 days
  const bigFr = mkSeries(1000, 8 * HOUR, i => [0.01 + (i % 5) * 0.01]);
  const s14 = sliceFunding14d(bigFr, null);
  assert.ok(s14.length >= 42 && s14.length <= 45, `beklenen ~43, gelen ${s14.length}`);
  assert.ok(s14[s14.length - 1][0] - s14[0][0] <= 14 * 24 * HOUR);
});

// ---------- Katman motoru (veri-layers.js) testleri ----------
test('veri-layers: dropConfluence detects historical 3/4 alignment without lookahead and sets traffic-light dots', () => {
  const { LAYERS, computeLayers } = require('../web/public/veri-layers.js');
  assert.equal(LAYERS.length, 5);

  const ds = makeFullDropDataset('1h', HOUR);
  const out = computeLayers(ds, { dropConfluence: true, squeezeConfluence: false, oiRegime: true, takerTrend: true, extremeZones: true });

  // Son barlarda düşüş birleşimi bandı oluşmalı (4/4 veya 3/4)
  assert.ok(out.drop.bands.length >= 1, 'en az 1 düşüş birleşim bandı oluşmalı');
  assert.ok(out.drop.current.count >= 3, `beklenen >=3, gelen ${out.drop.current.count}`);
  assert.equal(out.drop.current.dots.oi, 'pass');
  assert.equal(out.drop.current.dots.fr, 'pass');
  assert.equal(out.drop.current.dots.basis, 'pass');
  assert.equal(out.drop.current.dots.taker, 'pass');

  // İlk 20 barda yükseliş sürerken sahte düşüş bandı olmamalı (ileriye bakma yok)
  const earlyT = ds.oi[15][0];
  assert.ok(!out.drop.bands.some(b => earlyT >= b.t1 && earlyT <= b.t2), 'yükseliş başlangıcında düşüş bandı olmamalı');

  // OI × Fiyat rejim şeridi: yükseliş bölümünde 'L' (Fiyat↑ OI↑), düşüşte 'LC' (Fiyat↓ OI↓)
  assert.ok(out.oiRegime.length > 40);
  const midReg = out.oiRegime[15][1];
  const endReg = out.oiRegime[out.oiRegime.length - 1][1];
  assert.equal(midReg, 'L');
  assert.equal(endReg, 'LC');

  // Taker trend pürüzsüzleştirme: son barda < 1.0
  assert.ok(out.takerTrend.length === ds.taker.length);
  assert.ok(out.takerTrend[out.takerTrend.length - 1][1] < 1.0);

  // Aşırı Funding & Basis gölgeleri üretilmeli
  assert.ok(out.extremeFr.some(z => z.tone === 'dn'));
  assert.ok(out.extremeBasis.some(z => z.tone === 'dn'));
});

test('veri-layers: squeezeConfluence detects negative-funding short squeeze setup', () => {
  const { computeLayers } = require('../web/public/veri-layers.js');
  const oi = mkSeries(40, HOUR, i => [1e6 + i * 2.5e4, 10e6 + i * 3e5]); // OI yükseliyor (short yığılıyor)
  const fr = mkSeries(15, 8 * HOUR, i => [i < 10 ? -0.01 : i === 12 ? -0.10 : -0.06]); // negatif aşırı funding
  const basis = mkSeries(40, HOUR, i => {
    const br = i <= 30 ? -0.05 - (i / 30) * 0.25 : -0.30 + ((i - 30) / 9) * 0.18; // -%0.30 -> -%0.12 toparlanma
    return [100 + br, 100, br, br];
  });
  const taker = mkSeries(40, HOUR, i => [i >= 35 ? 130 : 90, 100, i >= 35 ? 1.30 : 0.90]);
  const out = computeLayers({ symbol: 'SQZUSDT', period: '1h', oi, fr, basis, taker, topPos: [], globAcc: [] }, { squeezeConfluence: true });

  assert.ok(out.squeeze.bands.length >= 1, 'squeeze birleşim bandı oluşmalı');
  assert.ok(out.squeeze.current.count >= 3, `beklenen >=3, gelen ${out.squeeze.current.count}`);
  assert.equal(out.squeeze.current.dots.fr, 'pass');
  assert.equal(out.squeeze.current.dots.taker, 'pass');
});

test('veri-layers: handles missing basis gracefully without crashing', () => {
  const { computeLayers } = require('../web/public/veri-layers.js');
  const ds = makeFullDropDataset('1h', HOUR);
  ds.basis = [];
  const out = computeLayers(ds, { dropConfluence: true, oiRegime: true });
  assert.equal(out.drop.current.total, 3);
  assert.equal(out.drop.current.count, 3);
  assert.equal(out.drop.current.bandReady, true);
  assert.ok(out.drop.bands.length >= 1);
});

test('veri-layers: dropConfluence does not paint red band when OI has not broken down (3/4 waiting on OI)', () => {
  const { computeLayers } = require('../web/public/veri-layers.js');
  const ds = makeFullDropDataset('1h', HOUR);
  ds.oi = mkSeries(48, HOUR, i => [1e6 + i * 1e4, 10e6 + i * 1e5]); // OI sürekli yükseliyor
  const out = computeLayers(ds, { dropConfluence: true });
  assert.equal(out.drop.current.count, 3);
  assert.equal(out.drop.current.dots.oi, 'none');
  assert.equal(out.drop.current.bandReady, false);
  assert.equal(out.drop.bands.length, 0);
});
