'use strict';
// Çizim motoru (web/public/drawing-engine.js) + PostgreSQL API (web/cizim.cjs) birim testleri.
// Ağsız ve veritabanısız çalışır: node db/test-drawing.cjs
const assert = require('node:assert/strict');
const D = require('../web/public/drawing-engine.js');
const C = require('../web/cizim.cjs');
const terminal = require('../web/terminal.cjs');

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('  ✓', name); }
  catch (e) { fail++; console.error('  ✗', name, '→', e.message); }
}

function mockDb() {
  const rows = new Map();
  const log = [];
  let failNext = null;
  async function q(sql, args = []) {
    log.push(sql.trim().split('\n')[0]);
    if (failNext) { const e = failNext; failNext = null; throw e; }
    if (sql.startsWith('CREATE TABLE') || sql.startsWith('CREATE INDEX')) return [];
    if (sql.startsWith('SELECT id, data FROM cizimler')) {
      const sym = args[0];
      return [...rows.values()].filter(r => r.symbol === sym).map(r => ({ id: r.id, data: r.data }));
    }
    if (sql.startsWith('SELECT 1 FROM cizimler')) {
      const r = rows.get(args[0]);
      return r && r.symbol === args[1] ? [{ '?column?': 1 }] : [];
    }
    if (sql.startsWith('SELECT count(*)')) {
      const sym = args[0];
      return [{ n: [...rows.values()].filter(r => r.symbol === sym).length }];
    }
    if (sql.startsWith('INSERT INTO cizimler')) {
      rows.set(args[0], { id: args[0], symbol: args[1], data: JSON.parse(args[2]) });
      return [];
    }
    if (sql.startsWith('DELETE FROM cizimler WHERE id = $1')) {
      const r = rows.get(args[0]);
      if (r && r.symbol === args[1]) rows.delete(args[0]);
      return [];
    }
    if (sql.includes("data->>'locked'")) {
      const sym = args[0];
      for (const [k, v] of rows) if (v.symbol === sym && !v.data.locked) rows.delete(k);
      return [];
    }
    if (sql.startsWith('DELETE FROM cizimler WHERE symbol = $1')) {
      const sym = args[0];
      for (const [k, v] of rows) if (v.symbol === sym) rows.delete(k);
      return [];
    }
    throw new Error('Beklenmeyen SQL: ' + sql);
  }
  return { q, rows, log, failOnce: e => { failNext = e; } };
}

function mockCtx() {
  const calls = [];
  const noop = name => (...a) => calls.push([name, a]);
  return {
    calls,
    save: noop('save'), restore: noop('restore'), beginPath: noop('beginPath'), closePath: noop('closePath'),
    rect: noop('rect'), clip: noop('clip'), moveTo: noop('moveTo'), lineTo: noop('lineTo'),
    quadraticCurveTo: noop('qCurve'), arc: noop('arc'), stroke: noop('stroke'), fill: noop('fill'),
    fillRect: noop('fillRect'), strokeRect: noop('strokeRect'), fillText: noop('fillText'),
    setLineDash: noop('setLineDash'),
    measureText: s => ({ width: String(s).length * 7 }),
  };
}

(async () => {
  console.log('\nÇizim motoru (drawing-engine.js)');

  const t0 = 1796000000000, iv = 300e3; // 5dk
  const candles = Array.from({ length: 20 }, (_, i) => [t0 + i * iv, 100 + i, 102 + i, 99 + i, 101 + i, 1000]);
  const g = { L: 0, barW: 20, top1: 10, bot1: 210, lo: 100, hi: 200, plotW: 400 };

  await test('normalizeItem: geçerli 4 tür ve varsayılanlar', () => {
    const tr = D.createItem('trend', { t: t0, p: 110 }, { t: t0 + iv * 5, p: 150 });
    assert.equal(tr.type, 'trend');
    assert.equal(tr.points.length, 2);
    assert.equal(tr.lineWidth, 2);
    assert.equal(tr.locked, false);

    const tx = D.createItem('text', { t: t0, p: 120 }, null, { text: 'Destek' });
    assert.equal(tx.points.length, 1);
    assert.equal(tx.text, 'Destek');

    assert.equal(D.normalizeItem({ type: 'unknown', points: [{ t: t0, p: 1 }] }), null);
    assert.equal(D.normalizeItem({ type: 'trend', points: [{ t: t0, p: 1 }] }), null);
    assert.equal(D.normalizeItem({ type: 'text', points: [{ t: -5, p: 1 }] }), null);
  });

  await test('koordinat dönüşümü: tam mum, ara zaman ve gelecek boşluğu', () => {
    // Tam mum 5
    const x5 = D.timeToX(candles, iv, g, candles[5][0]);
    assert.equal(x5, (5 + 0.5) * 20);
    assert.equal(D.xToTime(candles, iv, g, x5), candles[5][0]);

    // İki mum arası (farklı zaman diliminde eşleşme)
    const midT = candles[5][0] + iv / 2;
    const xMid = D.timeToX(candles, iv, g, midT);
    assert.equal(xMid, (5.5 + 0.5) * 20);
    assert.equal(D.xToTime(candles, iv, g, xMid), midT);

    // Son mumdan sonraki gelecek alanı
    const futT = candles[19][0] + iv * 3;
    const xFut = D.timeToX(candles, iv, g, futT);
    assert.equal(D.xToTime(candles, iv, g, xFut), futT);

    // Fiyat ↔ Y
    const y150 = D.priceToY(g, 150);
    assert.equal(y150, 110);
    assert.equal(D.yToPrice(g, y150), 150);
  });

  await test('calcMeasure: % artış, % düşüş, mum sayısı ve süre', () => {
    const up = D.calcMeasure({ t: t0, p: 100 }, { t: t0 + iv * 14, p: 112.5 }, iv);
    assert.equal(up.up, true);
    assert.equal(up.pctText, '+12.50%');
    assert.equal(up.bars, 14);
    assert.equal(up.durText, '1s 10dk');

    const dn = D.calcMeasure({ t: t0, p: 200 }, { t: t0 + iv * 3, p: 150 }, iv);
    assert.equal(dn.up, false);
    assert.equal(dn.pctText, '−25.00%');
    assert.equal(dn.bars, 3);
    assert.equal(dn.durText, '15dk');
  });

  await test('hitTest: seçili uç nokta önceliği ve gövde tespiti', () => {
    const tr = D.createItem('trend', { t: candles[2][0], p: 120 }, { t: candles[10][0], p: 180 });
    const p0 = D.pointToScreen(candles, iv, g, tr.points[0]);
    const p1 = D.pointToScreen(candles, iv, g, tr.points[1]);
    const mid = { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 };

    const hBody = D.hitTest([tr], candles, iv, g, mid.x, mid.y, null);
    assert.equal(hBody.item.id, tr.id);
    assert.equal(hBody.part, 'body');

    const hEnd = D.hitTest([tr], candles, iv, g, p1.x + 2, p1.y - 2, tr.id);
    assert.equal(hEnd.part, 'p1');
    assert.equal(hEnd.index, 1);

    const hMiss = D.hitTest([tr], candles, iv, g, 10, 195, tr.id);
    assert.equal(hMiss, null);
  });

  await test('drawAll: 4 çizim türü + taslak + gizli modu hatasız çizer', () => {
    const items = [
      D.createItem('trend', { t: candles[1][0], p: 120 }, { t: candles[8][0], p: 170 }, { text: 'Kırılım' }),
      D.createItem('arrow', { t: candles[2][0], p: 130 }, { t: candles[7][0], p: 160 }),
      D.createItem('measure', { t: candles[3][0], p: 140 }, { t: candles[12][0], p: 165 }),
      D.createItem('text', { t: candles[6][0], p: 185 }, null, { text: 'Direnç' }),
    ];
    const ctx = mockCtx();
    D.drawAll(ctx, items, null, candles, iv, g, { selectedId: items[0].id });
    assert.ok(ctx.calls.some(([fn]) => fn === 'stroke'));
    assert.ok(ctx.calls.some(([fn]) => fn === 'fillText'));

    const hiddenCtx = mockCtx();
    D.drawAll(hiddenCtx, items, null, candles, iv, g, { hidden: true });
    assert.equal(hiddenCtx.calls.length, 0);
  });

  await test('alt göstergeler (RSI / SRSI / WT): bölme tespiti, dönüşüm, hitTest ve zaman dilimi eşleşmesi', () => {
    const gSub = {
      ...g,
      panes: [
        { key: 'rsi', pt: 220, yb: 300, a: 224, b: 297, lo: 0, hi: 100 },
        { key: 'srsi', pt: 301, yb: 380, a: 305, b: 377, lo: 0, hi: 100 },
        { key: 'wt', pt: 381, yb: 460, a: 385, b: 457, lo: -80, hi: 80 },
      ],
    };
    assert.equal(D.paneAtY(gSub, 100), 'price');
    assert.equal(D.paneAtY(gSub, 250), 'rsi');
    assert.equal(D.paneAtY(gSub, 340), 'srsi');
    assert.equal(D.paneAtY(gSub, 420), 'wt');

    // WT üzerinde çizim: 15m'de görünmeli, 4h'de gizli kalmalı
    const wtLine = D.createItem('trend', { t: candles[2][0], p: -40 }, { t: candles[10][0], p: 40 }, { pane: 'wt', iv: '15m' });
    assert.equal(wtLine.pane, 'wt');
    assert.equal(wtLine.iv, '15m');
    assert.equal(D.matchesChart(wtLine, '15m'), true);
    assert.equal(D.matchesChart(wtLine, '4h'), false);

    // WT ekran koordinatında isabet testi
    const p0 = D.pointToScreen(candles, iv, gSub, wtLine.points[0], 'wt');
    const p1 = D.pointToScreen(candles, iv, gSub, wtLine.points[1], 'wt');
    const mid = { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 };
    const hit15 = D.hitTest([wtLine], candles, iv, gSub, mid.x, mid.y, null, '15m');
    assert.equal(hit15.item.id, wtLine.id);
    assert.equal(D.hitTest([wtLine], candles, iv, gSub, mid.x, mid.y, null, '4h'), null);

    // WT + RSI çizimlerini ayrı kırpma alanlarıyla çiz
    const rsiMeas = D.createItem('measure', { t: candles[3][0], p: 30 }, { t: candles[12][0], p: 70 }, { pane: 'rsi', iv: '15m' });
    const ctx = mockCtx();
    D.drawAll(ctx, [wtLine, rsiMeas], null, candles, iv, gSub, { selectedId: wtLine.id, chartIv: '15m' });
    assert.ok(ctx.calls.some(([fn, a]) => fn === 'rect' && a[1] === 381));
    assert.ok(ctx.calls.some(([fn, a]) => fn === 'rect' && a[1] === 220));
  });

  await test('Mıknatıs (snapToCandle) ve Long/Short 5x-10x pozisyon hesabı', () => {
    const x5 = D.timeToX(candles, iv, g, candles[5][0]);
    const yHigh5 = D.priceToY(g, candles[5][2]);
    const sn = D.snapToCandle(candles, iv, g, x5 + 3, yHigh5 - 3, 16);
    assert.ok(sn && sn.snapped === true);
    assert.equal(sn.point.t, candles[5][0]);
    assert.equal(sn.point.p, candles[5][2]); // mum 5'in fitil tepesi (High)

    const lng = D.createItem('long', { t: candles[2][0], p: 100 }, { t: candles[10][0], p: 105 }, { sl: 98, leverage: 10, margin: 200 });
    assert.equal(lng.points.length, 3);
    assert.equal(lng.leverage, 10);
    const calc = D.calcPosition(lng);
    assert.equal(Math.round(calc.tpPct * 100) / 100, 5);
    assert.equal(Math.round(calc.tpRoe * 100) / 100, 50);
    assert.equal(Math.round(calc.tpUsd * 100) / 100, 100);
    assert.equal(Math.round(calc.slRoe * 100) / 100, -20);
    assert.equal(Math.round(calc.rr * 100) / 100, 2.5);

    const ctx = mockCtx();
    D.drawAll(ctx, [lng], null, candles, iv, g, { selectedId: lng.id, snap: sn });
    assert.ok(ctx.calls.some(([fn, a]) => fn === 'fillText' && String(a[0]).includes('LONG 10x')));
  });

  console.log('\nVeritabanı API (cizim.cjs + terminal.cjs)');

  await test('doğrulama: geçersiz sembol/tür/nokta → 400', async () => {
    const db = mockDb(), mod = C.create();
    await assert.rejects(() => mod.list(new URLSearchParams('symbol=x'), db.q), e => e.code === 400);
    await assert.rejects(() => mod.save({ symbol: 'BTCUSDT', item: { id: 'ok123', type: 'bad', points: [] } }, db.q), e => e.code === 400);
    await assert.rejects(() => mod.save({ symbol: 'BTCUSDT', item: { id: 'bad id!', type: 'text', points: [{ t: t0, p: 10 }] } }, db.q), e => e.code === 400);
    await assert.rejects(() => mod.remove(new URLSearchParams('symbol=BTCUSDT'), db.q), e => e.code === 400);
  });

  await test('CRUD: ekle, güncelle, listele, kilitliyi koruyarak toplu sil, tekil sil', async () => {
    const db = mockDb(), mod = C.create();
    const a = D.createItem('trend', { t: t0, p: 100 }, { t: t0 + iv, p: 110 });
    const b = { ...D.createItem('arrow', { t: t0, p: 120 }, { t: t0 + iv, p: 90 }), locked: true };

    const r1 = await mod.save({ symbol: 'btcusdt', item: a }, db.q);
    assert.equal(r1.ok, true);
    assert.equal(r1.symbol, 'BTCUSDT');
    await mod.save({ symbol: 'BTCUSDT', item: b }, db.q);

    // Güncelle
    const a2 = { ...a, color: '#38bdf8', lineWidth: 4, text: 'Test' };
    await mod.save({ symbol: 'BTCUSDT', item: a2 }, db.q);

    const got = await mod.list(new URLSearchParams('symbol=BTCUSDT'), db.q);
    assert.equal(got.items.length, 2);
    assert.equal(got.items.find(x => x.id === a.id).color, '#38bdf8');
    assert.equal(got.items.find(x => x.id === a.id).lineWidth, 4);

    // Kilitli olmayanları toplu sil → b kalmalı
    await mod.remove(new URLSearchParams('symbol=BTCUSDT&all=1'), db.q);
    const afterUnlockDel = await mod.list(new URLSearchParams('symbol=BTCUSDT'), db.q);
    assert.equal(afterUnlockDel.items.length, 1);
    assert.equal(afterUnlockDel.items[0].id, b.id);

    // Tekil sil
    await mod.remove(new URLSearchParams(`symbol=BTCUSDT&id=${b.id}`), db.q);
    const empty = await mod.list(new URLSearchParams('symbol=BTCUSDT'), db.q);
    assert.equal(empty.items.length, 0);
  });

  await test('veritabanı yok → 503', async () => {
    const mod = C.create();
    await assert.rejects(() => mod.list(new URLSearchParams('symbol=BTCUSDT'), null), e => e.code === 503);
  });

  await test('terminal.cjs yönlendirme: /api/t/cizim GET/POST/DELETE', async () => {
    const db = mockDb();
    const t = terminal._test.create();
    const call = (method, url, body) => new Promise(resolve => {
      const u = new URL(url, 'http://localhost:3200');
      const handled = t.handle(
        { method, url },
        {},
        u,
        { q: db.q, send: (_res, code, data) => resolve({ code, data }), readBody: async () => body, log: () => { } }
      );
      assert.equal(handled, true);
    });

    const item = D.createItem('measure', { t: t0, p: 50 }, { t: t0 + iv * 4, p: 55 }, { pane: 'wt', iv: '15m' });
    const p = await call('POST', '/api/t/cizim', { symbol: 'ETHUSDT', item });
    assert.equal(p.code, 200);
    assert.equal(p.data.item.pane, 'wt');
    assert.equal(p.data.item.iv, '15m');
    const g1 = await call('GET', '/api/t/cizim?symbol=ETHUSDT');
    assert.equal(g1.code, 200);
    assert.equal(g1.data.items.length, 1);
    assert.equal(g1.data.items[0].pane, 'wt');
    const d1 = await call('DELETE', `/api/t/cizim?symbol=ETHUSDT&id=${item.id}`);
    assert.equal(d1.code, 200);
    const g2 = await call('GET', '/api/t/cizim?symbol=ETHUSDT');
    assert.equal(g2.data.items.length, 0);
  });

  await test('fib: Fibonacci düzeltme seviyeleri, ters çevirme, uzatma (1.272/1.618), hitTest, çizim ve kalıcılık', async () => {
    const db = mockDb();
    const mod = C.create();
    const fib = D.createItem('fib', { t: t0 + iv * 2, p: 100 }, { t: t0 + iv * 8, p: 200 });
    assert.equal(fib.type, 'fib');
    assert.equal(fib.extendRight, false);
    assert.equal(fib.reverse, false);
    assert.equal(fib.ext, false);

    // Standart 7 seviye: 0=200 (tepe), 0.618=138.2, 1=100 (dip)
    const lv = D.calcFibLevels(fib);
    assert.equal(lv.length, 7);
    assert.ok(Math.abs(lv.find(x => x.r === 0).price - 200) < 1e-9);
    assert.ok(Math.abs(lv.find(x => x.r === 0.382).price - 161.8) < 1e-9);
    assert.ok(Math.abs(lv.find(x => x.r === 0.5).price - 150) < 1e-9);
    assert.ok(Math.abs(lv.find(x => x.r === 0.618).price - 138.2) < 1e-9);
    assert.ok(Math.abs(lv.find(x => x.r === 1).price - 100) < 1e-9);

    // Ters (0↔1) + uzatma (1.272 / 1.618)
    const fibRev = D.normalizeItem({ ...fib, reverse: true, ext: true, extendRight: true });
    const lvR = D.calcFibLevels(fibRev);
    assert.equal(lvR.length, 9);
    assert.ok(Math.abs(lvR.find(x => x.r === 0).price - 100) < 1e-9);
    assert.ok(Math.abs(lvR.find(x => x.r === 0.618).price - 161.8) < 1e-9);
    assert.ok(Math.abs(lvR.find(x => x.r === 1.618).price - 261.8) < 1e-9);

    // hitTest: 0.618 çizgisi üstüne tıklama isabet etmeli (extendRight ile sağda da)
    const g = { L: 0, barW: 20, plotW: 400, top1: 10, bot1: 210, lo: 80, hi: 280 };
    const y618 = D.priceToY(g, 161.8);
    const hit = D.hitTest([fibRev], candles, iv, g, 350, y618, null, '15m');
    assert.ok(hit && hit.item.id === fibRev.id && hit.part === 'body', 'extendRight ile sağ tarafta 0.618 çizgisi isabet etmeli');

    // Canvas çizimi hatasız çalışmalı
    const ctx = mockCtx();
    D.drawAll(ctx, [fibRev], null, candles, iv, g, { selectedId: fibRev.id, chartIv: '15m' });
    assert.ok(ctx.calls.some(([fn, args]) => fn === 'fillText' && String(args[0]).startsWith('0.618')), '0.618 etiketi çizilmeli');

    // PostgreSQL doğrulama ve kayıt roundtrip
    await mod.save({ symbol: 'BTCUSDT', item: fibRev }, db.q);
    const listed = await mod.list(new URLSearchParams('symbol=BTCUSDT'), db.q);
    assert.equal(listed.items.length, 1);
    assert.equal(listed.items[0].type, 'fib');
    assert.equal(listed.items[0].extendRight, true);
    assert.equal(listed.items[0].reverse, true);
    assert.equal(listed.items[0].ext, true);
  });

  console.log(`\n${pass} geçti, ${fail} kaldı`);
  if (fail) process.exit(1);
  console.log('hepsi TAMAM');
})();
