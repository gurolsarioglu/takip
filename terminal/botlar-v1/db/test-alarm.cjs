'use strict';
// Alarm motoru (web/public/alarm-engine.js) + PostgreSQL API (web/alarm.cjs) birim testleri.
// Ağsız ve veritabanısız çalışır: node db/test-alarm.cjs
const assert = require('node:assert/strict');
const A = require('../web/public/alarm-engine.js');
const S = require('../web/alarm.cjs');
const terminal = require('../web/terminal.cjs');

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('  ✓', name); }
  catch (e) { fail++; console.error('  ✗', name, '→', e.message); }
}

function mockDb() {
  const rows = new Map();
  async function q(sql, args = []) {
    if (sql.startsWith('CREATE TABLE') || sql.startsWith('CREATE INDEX')) return [];
    if (sql.startsWith('SELECT id, symbol, data FROM alarmlar WHERE symbol = $1')) {
      return [...rows.values()].filter(r => r.symbol === args[0]).map(r => ({ id: r.id, symbol: r.symbol, data: r.data }));
    }
    if (sql.startsWith('SELECT id, symbol, data FROM alarmlar')) {
      return [...rows.values()].map(r => ({ id: r.id, symbol: r.symbol, data: r.data }));
    }
    if (sql.startsWith('SELECT 1 FROM alarmlar')) return rows.has(args[0]) ? [{ '?column?': 1 }] : [];
    if (sql.startsWith('SELECT count(*)')) return [{ n: rows.size }];
    if (sql.startsWith('INSERT INTO alarmlar')) {
      rows.set(args[0], { id: args[0], symbol: args[1], data: JSON.parse(args[2]) });
      return [];
    }
    if (sql.startsWith('DELETE FROM alarmlar WHERE id = $1')) { rows.delete(args[0]); return []; }
    if (sql.includes("data->>'drawingId' = $1")) {
      for (const [k, v] of rows) if (v.data.drawingId === args[0]) rows.delete(k);
      return [];
    }
    if (sql.includes("status' = 'triggered'") && sql.startsWith('DELETE')) {
      for (const [k, v] of rows) if (v.data.status === 'triggered') rows.delete(k);
      return [];
    }
    if (sql.startsWith('UPDATE alarmlar SET data = jsonb_set')) {
      for (const [, v] of rows) if (v.data.status === 'triggered') v.data.read = true;
      return [];
    }
    throw new Error('Beklenmeyen SQL: ' + sql);
  }
  return { q, rows };
}

function mockCtx() {
  const calls = [];
  const noop = name => (...a) => calls.push([name, a]);
  return {
    calls,
    save: noop('save'), restore: noop('restore'), beginPath: noop('beginPath'),
    rect: noop('rect'), clip: noop('clip'), moveTo: noop('moveTo'), lineTo: noop('lineTo'),
    stroke: noop('stroke'), fillRect: noop('fillRect'), strokeRect: noop('strokeRect'),
    fillText: noop('fillText'), setLineDash: noop('setLineDash'),
    measureText: s => ({ width: String(s).length * 7 }),
  };
}

(async () => {
  console.log('\nAlarm motoru (alarm-engine.js)');

  const g = {
    plotW: 400, top1: 10, bot1: 210, lo: 60000, hi: 62000,
    panes: [
      { key: 'rsi', pt: 220, yb: 300, a: 224, b: 297, lo: 0, hi: 100 },
      { key: 'wt', pt: 301, yb: 380, a: 305, b: 377, lo: -80, hi: 80 },
    ],
  };

  await test('createAlarm: mevcut değere göre yön (above/below) otomatik seçilir', () => {
    const up = A.createAlarm({ symbol: 'btcusdt', pane: 'price', target: 61500, currentVal: 61000 });
    assert.equal(up.symbol, 'BTCUSDT');
    assert.equal(up.dir, 'above');
    assert.equal(up.iv, null);

    const dn = A.createAlarm({ symbol: 'BTCUSDT', pane: 'rsi', iv: '15m', target: 30, currentVal: 55 });
    assert.equal(dn.pane, 'rsi');
    assert.equal(dn.iv, '15m');
    assert.equal(dn.dir, 'below');
  });

  await test('checkCondition: above/below eşik kontrolü ve tetiklenmiş alarmın tekrar çalmaması', () => {
    const up = A.createAlarm({ symbol: 'BTCUSDT', pane: 'price', target: 61500, dir: 'above' });
    assert.equal(A.checkCondition(up, 61499.9), false);
    assert.equal(A.checkCondition(up, 61500), true);
    assert.equal(A.checkCondition({ ...up, status: 'triggered' }, 62000), false);

    const dn = A.createAlarm({ symbol: 'BTCUSDT', pane: 'wt', iv: '1h', target: -50, dir: 'below' });
    assert.equal(A.checkCondition(dn, -49), false);
    assert.equal(A.checkCondition(dn, -50), true);
  });

  await test('hitTest ve matchesChart: fiyat tüm dilimlerde, RSI/WT yalnız kendi diliminde', () => {
    const px = A.createAlarm({ symbol: 'BTCUSDT', pane: 'price', target: 61000, dir: 'above' });
    const rsi = A.createAlarm({ symbol: 'BTCUSDT', pane: 'rsi', iv: '15m', target: 70, dir: 'above' });
    const wt = A.createAlarm({ symbol: 'BTCUSDT', pane: 'wt', iv: '1h', target: -40, dir: 'below' });

    assert.equal(A.matchesChart(px, 'BTCUSDT', '5m'), true);
    assert.equal(A.matchesChart(px, 'BTCUSDT', '4h'), true);
    assert.equal(A.matchesChart(rsi, 'BTCUSDT', '15m'), true);
    assert.equal(A.matchesChart(rsi, 'BTCUSDT', '4h'), false);

    const yPx = A.valToY(A.paneGeo(g, 'price'), 61000);
    assert.equal(A.hitTest([px, rsi, wt], 'BTCUSDT', '15m', g, 120, yPx + 2).alarm.id, px.id);

    const yRsi = A.valToY(A.paneGeo(g, 'rsi'), 70);
    assert.equal(A.hitTest([px, rsi, wt], 'BTCUSDT', '15m', g, 120, yRsi - 2).alarm.id, rsi.id);
    assert.equal(A.hitTest([px, rsi, wt], 'BTCUSDT', '4h', g, 120, yRsi), null);
  });

  await test('drawAll: fiyat + alt gösterge alarmları ve önizleme hatasız çizilir', () => {
    const items = [
      A.createAlarm({ symbol: 'BTCUSDT', pane: 'price', target: 61500, dir: 'above' }),
      A.createAlarm({ symbol: 'BTCUSDT', pane: 'rsi', iv: '15m', target: 70, dir: 'above' }),
    ];
    const ctx = mockCtx();
    A.drawAll(ctx, items, 'BTCUSDT', '15m', g, { preview: { pane: 'wt', target: -60, dir: 'below' } });
    assert.ok(ctx.calls.some(([fn]) => fn === 'stroke'));
    assert.ok(ctx.calls.some(([fn, a]) => fn === 'fillText' && String(a[0]).includes('70.0')));
    assert.ok(ctx.calls.some(([fn, a]) => fn === 'fillText' && String(a[0]).includes('-60.0')));
  });

  await test('trend çizgisi alarmı: eğime göre ileri ekstrapolasyon, kırılım ve çizim', () => {
    const t0 = 1796100000000, t1 = t0 + 3600e3, tNow = t0 + 7200e3;
    const pts = [{ t: t0, p: 100 }, { t: t1, p: 110 }]; // saatte +10 yükselen trend
    assert.equal(A.lineValueAt(pts, tNow), 120);

    const al = A.createLineAlarm({ symbol: 'SOLUSDT', pane: 'price', drawingId: 'drw_tr1', points: pts, currentVal: 115, atMs: tNow });
    assert.equal(al.kind, 'line');
    assert.equal(al.dir, 'above');
    assert.equal(al.target, 120);
    assert.equal(A.checkCondition(al, 119.5, tNow), false);
    assert.equal(A.checkCondition(al, 120.2, tNow), true);

    // RSI alt bölmesinde trend çizgisi + WT Cross rozeti çizimi
    const wtCross = A.createWtCrossAlarm({ symbol: 'SOLUSDT', iv: '15m', dir: 'cross_up' });
    const ctx = mockCtx();
    const gLine = { ...g, L: 0, barW: 20, lo: 90, hi: 130 };
    const candles = [[t0, 100, 101, 99, 100], [t1, 110, 111, 109, 110]];
    A.drawAll(ctx, [al, wtCross], 'SOLUSDT', '15m', gLine, { candles, nowMs: tNow });
    assert.ok(ctx.calls.some(([fn, a]) => fn === 'fillText' && String(a[0]).includes('WT Cross')));
  });

  await test('WT Cross alarmı: yön kontrolü, skipBarT ve eski mum engeli', () => {
    const t0 = 1796100000000, iv = 900e3;
    const candles = [[t0, 1, 2, 1, 1.5], [t0 + iv, 1.5, 2, 1, 1.8], [t0 + 2 * iv, 1.8, 2.2, 1.5, 2.0]];
    const wtRes = { series: [[-45, -35, -20], [-40, -36, -28]], marks: new Int8Array([0, 0, 1]) };

    // Kurulduğu anda son mumda zaten cross varsa skipBarT ile hemen çalmaz
    const armedSkip = A.createWtCrossAlarm({ symbol: 'BTCUSDT', iv: '15m', dir: 'cross_up', skipBarT: candles[2][0] });
    assert.equal(A.checkWtCross(armedSkip, candles, wtRes), null);

    // Yeni kesişim gelince tetiklenir
    const armed = A.createWtCrossAlarm({ symbol: 'BTCUSDT', iv: '15m', dir: 'cross_up', skipBarT: 0 });
    const hit = A.checkWtCross(armed, candles, wtRes);
    assert.ok(hit && hit.hit === true && hit.val === -20 && hit.barT === candles[2][0]);

    // Ters yön (cross_down) tetiklenmez
    const dn = A.createWtCrossAlarm({ symbol: 'BTCUSDT', iv: '15m', dir: 'cross_down', skipBarT: 0 });
    assert.equal(A.checkWtCross(dn, candles, wtRes), null);
  });

  console.log('\nAlarm API (alarm.cjs + terminal.cjs)');

  await test('doğrulama: geçersiz sembol / yön / hedef → 400, veritabanı yok → 503', async () => {
    const db = mockDb(), mod = S.create();
    await assert.rejects(() => mod.save({ item: { id: 'a_1', symbol: 'x', dir: 'above', target: 100 } }, db.q), e => e.code === 400);
    await assert.rejects(() => mod.save({ item: { id: 'a_1', symbol: 'BTCUSDT', dir: 'side', target: 100 } }, db.q), e => e.code === 400);
    await assert.rejects(() => mod.save({ item: { id: 'a_1', symbol: 'BTCUSDT', dir: 'above', target: 'abc' } }, db.q), e => e.code === 400);
    await assert.rejects(() => mod.list(new URLSearchParams(), null), e => e.code === 503);
  });

  await test('sunucu tarafı fiyat değerlendirmesi: başka coindeki fiyat alarmı otomatik tetiklenir', async () => {
    const db = mockDb(), mod = S.create({ now: () => 1796134000000 });
    const sol = A.createAlarm({ symbol: 'SOLUSDT', pane: 'price', target: 180, dir: 'above' });
    await mod.save({ item: sol }, db.q);

    // Fiyat 175 iken aktif kalır
    const r1 = await mod.list(new URLSearchParams(), db.q, { getLivePrice: s => (s === 'SOLUSDT' ? 175 : NaN) });
    assert.equal(r1.items[0].status, 'active');

    // Fiyat 182 olunca tetiklenir ve okunmamış olur
    const r2 = await mod.list(new URLSearchParams(), db.q, { getLivePrice: s => (s === 'SOLUSDT' ? 182 : NaN) });
    assert.equal(r2.items[0].status, 'triggered');
    assert.equal(r2.items[0].read, false);
    assert.equal(r2.items[0].triggerVal, 182);

    // Okundu işaretle
    await mod.save({ action: 'markAllRead' }, db.q);
    const r3 = await mod.list(new URLSearchParams(), db.q);
    assert.equal(r3.items[0].read, true);

    // Tetiklenenleri temizle
    await mod.save({ action: 'clearTriggered' }, db.q);
    const r4 = await mod.list(new URLSearchParams(), db.q);
    assert.equal(r4.items.length, 0);
  });

  await test('terminal.cjs yönlendirme: /api/t/alarm GET/POST/DELETE', async () => {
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

    const al = A.createAlarm({ symbol: 'ETHUSDT', pane: 'rsi', iv: '15m', target: 70, dir: 'above' });
    const p = await call('POST', '/api/t/alarm', { item: al });
    assert.equal(p.code, 200);
    const g1 = await call('GET', '/api/t/alarm');
    assert.equal(g1.code, 200);
    assert.equal(g1.data.items.length, 1);
    assert.equal(g1.data.items[0].pane, 'rsi');
    const d1 = await call('DELETE', `/api/t/alarm?id=${al.id}`);
    assert.equal(d1.code, 200);
    const g2 = await call('GET', '/api/t/alarm');
    assert.equal(g2.data.items.length, 0);

    // Trend çizgisi alarmı: çizim silinince drawingId ile bağlı alarm da silinir
    const trAl = A.createLineAlarm({ symbol: 'ETHUSDT', pane: 'price', drawingId: 'd_link_1', points: [{ t: 1796100000000, p: 3000 }, { t: 1796103600000, p: 3050 }], currentVal: 2990, atMs: 1796103600000 });
    const p2 = await call('POST', '/api/t/alarm', { item: trAl });
    assert.equal(p2.code, 200);
    assert.equal(p2.data.item.kind, 'line');
    const d2 = await call('DELETE', '/api/t/alarm?drawingId=d_link_1');
    assert.equal(d2.code, 200);
    const g3 = await call('GET', '/api/t/alarm');
    assert.equal(g3.data.items.length, 0);
  });

  console.log(`\n${pass} geçti, ${fail} kaldı`);
  if (fail) process.exit(1);
  console.log('hepsi TAMAM');
})();
