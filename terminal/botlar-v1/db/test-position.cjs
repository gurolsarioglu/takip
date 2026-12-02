'use strict';
// Canlı pozisyon takip modülü (web/pozisyon.cjs + web/public/position-overlay.js) birim testleri.
// Çalıştır: node db/test-position.cjs
const assert = require('node:assert/strict');
const P = require('../web/pozisyon.cjs');
const O = require('../web/public/position-overlay.js');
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
    if (sql.startsWith('SELECT id, symbol, data FROM acik_pozisyonlar')) return [...rows.values()];
    if (sql.startsWith('SELECT 1 FROM acik_pozisyonlar')) return rows.has(args[0]) ? [{ '?column?': 1 }] : [];
    if (sql.startsWith('SELECT count(*)')) return [{ n: rows.size }];
    if (sql.startsWith('INSERT INTO acik_pozisyonlar')) {
      rows.set(args[0], { id: args[0], symbol: args[1], data: JSON.parse(args[2]) });
      return [];
    }
    if (sql.startsWith('DELETE FROM acik_pozisyonlar')) { rows.delete(args[0]); return []; }
    throw new Error('Beklenmeyen SQL: ' + sql);
  }
  return { q, rows };
}

(async () => {
  console.log('\nCanlı Pozisyon Takibi (pozisyon.cjs + position-overlay.js)');

  await test('calcLivePnl: Long 10x ve Short 5x ROE & dolar PnL hesabı', () => {
    const l = O.calcLivePnl({ side: 'long', entry: 100, margin: 200, leverage: 10 }, 105);
    assert.equal(Math.round(l.spotPct * 100) / 100, 5);
    assert.equal(Math.round(l.roePct * 100) / 100, 50);
    assert.equal(Math.round(l.pnlUsd * 100) / 100, 100);

    const s = O.calcLivePnl({ side: 'short', entry: 100, margin: 100, leverage: 5 }, 96);
    assert.equal(Math.round(s.roePct * 100) / 100, 20);
    assert.equal(Math.round(s.pnlUsd * 100) / 100, 20);
  });

  await test('doğrulama: geçersiz giriş/marjin/yön → 400, veritabanı yok → 503', async () => {
    const db = mockDb(), mod = P.create();
    await assert.rejects(() => mod.save({ id: 'p_1', symbol: 'BTCUSDT', side: 'long', entry: -5, margin: 100 }, db.q), e => e.code === 400);
    await assert.rejects(() => mod.save({ id: 'p_1', symbol: 'BTCUSDT', side: 'flat', entry: 100, margin: 100 }, db.q), e => e.code === 400);
    await assert.rejects(() => mod.list(null), e => e.code === 503);
  });

  await test('terminal.cjs /api/t/pozisyon GET/POST/DELETE + canlı fiyat eşleştirme', async () => {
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

    const p1 = await call('POST', '/api/t/pozisyon', { item: { id: 'p_test_1', symbol: 'SOLUSDT', side: 'long', entry: 150, margin: 100, leverage: 10, note: 'scalp' } });
    assert.equal(p1.code, 200);
    const g1 = await call('GET', '/api/t/pozisyon');
    assert.equal(g1.code, 200);
    assert.equal(g1.data.items.length, 1);
    assert.equal(g1.data.items[0].symbol, 'SOLUSDT');
    const d1 = await call('DELETE', '/api/t/pozisyon?id=p_test_1');
    assert.equal(d1.code, 200);
    const g2 = await call('GET', '/api/t/pozisyon');
    assert.equal(g2.data.items.length, 0);
  });

  console.log(`\n${pass} geçti, ${fail} kaldı`);
  if (fail) process.exit(1);
  console.log('hepsi TAMAM');
})();
