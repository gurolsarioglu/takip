'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const FW = require('../web/public/free-workspace.js');

const TFS = ['1m', '5m', '15m', '1h', '4h', '1d', '1w', '1M'];

// 1. cleanSym
assert.equal(FW.cleanSym(' homeusdt '), 'HOMEUSDT');
assert.equal(FW.cleanSym('btc-usdt'), 'BTCUSDT');
assert.equal(FW.cleanSym('4usdt'), '4USDT');
assert.equal(FW.cleanSym(''), '');
assert.equal(FW.cleanSym('a'), '');
assert.equal(FW.cleanSym(null), '');

// 2. normalizePanes: clamp max 6, allow empty sym, fallback invalid tf
const norm = FW.normalizePanes([
  { sym: 'homeusdt', tf: '5m' },
  { sym: 'HOMEUSDT', tf: 'bad' },
  { sym: '', tf: '1h' },
  { sym: 'BTCUSDT', tf: '4h' },
  { sym: 'ETHUSDT', tf: '1m' },
  { sym: 'SOLUSDT', tf: '1d' },
  { sym: 'XRPUSDT', tf: '1w' }, // 7. pencere kırpılmalı
], TFS);
assert.equal(norm.length, FW.MAX_PANES);
assert.equal(norm.length, 6);
assert.deepEqual(norm[0], { sym: 'HOMEUSDT', tf: '5m' });
assert.deepEqual(norm[1], { sym: 'HOMEUSDT', tf: '15m' });
assert.deepEqual(norm[2], { sym: '', tf: '1h' });
assert.deepEqual(norm[5], { sym: 'SOLUSDT', tf: '1d' });
assert.deepEqual(FW.normalizePanes(null, TFS), []);

// 3. buildCountPreset: 0 -> 3 (örnek senaryo), 2 -> 6, 5 -> 2 (mevcutları korur), >6 -> 6
const p3 = FW.buildCountPreset([], 3, TFS);
assert.equal(p3.length, 3);
assert.deepEqual(p3.map(x => x.tf), ['5m', '15m', '1h']);
assert.ok(p3.every(x => x.sym === ''));

const scenario = [
  { sym: 'HOMEUSDT', tf: '5m' },
  { sym: 'HOMEUSDT', tf: '15m' },
  { sym: 'BTCUSDT', tf: '1h' },
];
const p6 = FW.buildCountPreset(scenario, 9, TFS);
assert.equal(p6.length, 6);
assert.deepEqual(p6.slice(0, 3), scenario);
assert.deepEqual(p6.slice(3).map(x => x.tf), ['4h', '1m', '1d']);

const p2 = FW.buildCountPreset(scenario, 2, TFS);
assert.deepEqual(p2, scenario.slice(0, 2));
assert.deepEqual(FW.buildCountPreset(scenario, 0, TFS), []);

// 4. filterSymbols: exact > prefix > substring, hacme göre sıralama, boş sorguda izleme listesi önce
const keys = ['BTCUSDT', 'HOMEUSDT', 'HOMEXUSDT', 'MYHOMEUSDT', 'ETHUSDT', 'SOLUSDT'];
const tick = {
  BTCUSDT: [65000, 1.2, 50e9],
  ETHUSDT: [3200, -0.5, 20e9],
  SOLUSDT: [150, 4.1, 5e9],
  HOMEUSDT: [0.05, 8.2, 30e6],
  HOMEXUSDT: [0.02, 1.0, 10e6],
  MYHOMEUSDT: [0.01, -2.0, 5e6],
};
assert.deepEqual(FW.filterSymbols('home', keys, { tick, limit: 10 }), ['HOMEUSDT', 'HOMEXUSDT', 'MYHOMEUSDT']);
assert.deepEqual(FW.filterSymbols('HOMEUSDT', keys, { tick, limit: 10 }), ['HOMEUSDT', 'HOMEXUSDT', 'MYHOMEUSDT']);
const emptyQ = FW.filterSymbols('', keys, { tick, list: ['SOLUSDT', 'HOMEUSDT'], limit: 4 });
assert.deepEqual(emptyQ, ['SOLUSDT', 'HOMEUSDT', 'BTCUSDT', 'ETHUSDT']);

// 5. terminal.html ve terminal-ek.css entegrasyon kontrolü
const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'public', 'terminal.html'), 'utf8');
assert.ok(html.includes('id="freeBtn"'), 'terminal.html #freeBtn bulunamadı');
assert.ok(html.includes('id="sideBtn"'), 'terminal.html #sideBtn bulunamadı');
assert.ok(html.includes('id="freeWrap"'), 'terminal.html #freeWrap bulunamadı');
assert.ok(html.includes('src="/free-workspace.js"'), 'terminal.html free-workspace.js scripti bulunamadı');
assert.ok(html.includes('destroy()'), 'Chart.destroy() bulunamadı');

const css = fs.readFileSync(path.join(__dirname, '..', 'web', 'public', 'terminal-ek.css'), 'utf8');
assert.ok(css.includes('#workspace.hide-sidebar'), 'hide-sidebar CSS bulunamadı');
assert.ok(css.includes('repeat(var(--free-cols, 1), minmax(0, 1fr))'), 'yan yana grid CSS bulunamadı');

console.log('test-free-workspace: hepsi TAMAM');
