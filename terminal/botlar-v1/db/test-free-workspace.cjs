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

// 5. terminal.html, drawing-ui.js, alarm-ui.js, position-overlay.js ve terminal-ek.css entegrasyon kontrolü
const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'public', 'terminal.html'), 'utf8');
assert.ok(html.includes('id="freeBtn"'), 'terminal.html #freeBtn bulunamadı');
assert.ok(html.includes('id="sideBtn"'), 'terminal.html #sideBtn bulunamadı');
assert.ok(html.includes('id="freeWrap"'), 'terminal.html #freeWrap bulunamadı');
assert.ok(html.includes('src="/free-workspace.js"'), 'terminal.html free-workspace.js scripti bulunamadı');
assert.ok(html.includes('destroy()'), 'Chart.destroy() bulunamadı');

// Bot sinyalleri ve ayrı pencere (BroadcastChannel) tıklamaları Kafana göre aktif penceresine yönlenmeli
assert.ok(html.includes('onSelectSymbol: pickSymbol'), 'Bot sinyalleri onSelectSymbol: pickSymbol bağlı değil');
assert.ok(html.includes('if (e.data && e.data.selectSym) pickSymbol(e.data.selectSym)'), 'BroadcastChannel selectSym pickSymbol bağlı değil');
assert.ok(html.includes('getCharts: getActiveCharts'), 'Alarm/Çizim/Pozisyon getActiveCharts kullanmıyor');
assert.ok(html.includes('getSymbol: getActiveSymbol'), 'Alarm/Çizim/Pozisyon getActiveSymbol kullanmıyor');
assert.ok(html.includes('getLivePrice: getLivePriceFor'), 'Alarm/Pozisyon getLivePriceFor kullanmıyor');

// Kafana göre pencerelerinde Çizim, Alarm ve Pozisyon etkileşimi/çizimi engellenmemeli
assert.ok(!html.includes('!this.isFree && this.kind === \'candle\' && ALM'), 'Kafana göre pencerelerinde Alarm tıklaması kapalı kalmış');
assert.ok(!html.includes('!this.isFree && this.kind === \'candle\' && DRW'), 'Kafana göre pencerelerinde Çizim tıklaması kapalı kalmış');
assert.ok(!html.includes('!this.isFree && K && DRW'), 'Kafana göre pencerelerinde Çizim render kapalı kalmış');
assert.ok(!html.includes('!this.isFree && K && ALM'), 'Kafana göre pencerelerinde Alarm render kapalı kalmış');
assert.ok(!html.includes('!this.isFree && K && POS'), 'Kafana göre pencerelerinde Pozisyon render kapalı kalmış');

// Çoklu coin pencere desteği kontrolü (drawing-ui.js, alarm-ui.js, position-overlay.js, free-workspace.js)
const drwSrc = fs.readFileSync(path.join(__dirname, '..', 'web', 'public', 'drawing-ui.js'), 'utf8');
assert.ok(drwSrc.includes('itemsBySym'), 'drawing-ui.js çoklu coin önbelleği (itemsBySym) bulunamadı');
assert.ok(drwSrc.includes('loadSymbols') && drwSrc.includes('setActiveSymbol'), 'drawing-ui.js loadSymbols/setActiveSymbol eksik');
assert.ok(drwSrc.includes('(ch && ch.sym)'), 'drawing-ui.js pencere bazlı ch.sym okumuyor');

const almSrc = fs.readFileSync(path.join(__dirname, '..', 'web', 'public', 'alarm-ui.js'), 'utf8');
assert.ok(almSrc.includes('(ch && ch.sym)'), 'alarm-ui.js pencere bazlı ch.sym okumuyor');
assert.ok(almSrc.includes('chartSym(c) === a.symbol'), 'alarm-ui.js checkLive çoklu pencere kontrolü eksik');

const posSrc = fs.readFileSync(path.join(__dirname, '..', 'web', 'public', 'position-overlay.js'), 'utf8');
assert.ok(posSrc.includes('(ch && ch.sym)'), 'position-overlay.js pencere bazlı ch.sym okumuyor');
assert.ok(posSrc.includes('data-phead'), 'position-overlay.js aktif coin başlığı eksik');

const fwSrc = fs.readFileSync(path.join(__dirname, '..', 'web', 'public', 'free-workspace.js'), 'utf8');
assert.ok(fwSrc.includes('p.ch.sym = p.sym'), 'free-workspace.js p.ch.sym ataması eksik');
assert.ok(fwSrc.includes('addEventListener(\'mousedown\', () => setActivePane(p.i), true)'), 'free-workspace.js capture mousedown aktif pencere seçimi eksik');
assert.ok(fwSrc.includes('focusOrAssignSymbol') && fwSrc.includes('getActiveSymbol') && fwSrc.includes('getLivePrice'), 'free-workspace.js yeni yardımcıları eksik');

const css = fs.readFileSync(path.join(__dirname, '..', 'web', 'public', 'terminal-ek.css'), 'utf8');
assert.ok(css.includes('#workspace.hide-sidebar'), 'hide-sidebar CSS bulunamadı');
assert.ok(css.includes('repeat(var(--free-cols, 1), minmax(0, 1fr))'), 'yan yana grid CSS bulunamadı');
assert.ok(css.includes('.free-grid .pane.fp-active .fp-id'), 'aktif pencere rozeti CSS bulunamadı');

// 6. Sanal DOM ile gerçek çalışma testi: yeni pencere ekle -> Bot sinyali ata -> 2. pencere ekle/seç -> başka coin ata
function makeEl(tag = 'div') {
  const listeners = new Map();
  const classes = new Set();
  const el = {
    tagName: tag.toUpperCase(),
    dataset: {},
    style: { setProperty(k, v) { this[k] = v; } },
    children: [],
    value: '',
    innerHTML: '',
    textContent: '',
    title: '',
    className: '',
    classList: {
      add: (...c) => c.forEach(x => classes.add(x)),
      remove: (...c) => c.forEach(x => classes.delete(x)),
      toggle: (c, f) => (f === undefined ? (classes.has(c) ? classes.delete(c) : classes.add(c)) : (f ? classes.add(c) : classes.delete(c))),
      contains: c => classes.has(c),
    },
    setAttribute(k, v) { this['attr_' + k] = v; },
    appendChild(child) { this.children.push(child); return child; },
    remove() {},
    focus() {},
    select() {},
    blur() {},
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 300, height: 200 }),
    addEventListener(ev, fn) { if (!listeners.has(ev)) listeners.set(ev, []); listeners.get(ev).push(fn); },
    trigger(ev, payload = {}) { for (const fn of listeners.get(ev) || []) fn(payload); },
    querySelector(sel) {
      if (!this._q) this._q = new Map();
      if (!this._q.has(sel)) this._q.set(sel, makeEl());
      return this._q.get(sel);
    },
    querySelectorAll: () => [],
  };
  return el;
}

{
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  globalThis.document = {
    hidden: false,
    activeElement: null,
    createElement: tag => makeEl(tag),
    addEventListener: () => {},
  };
  globalThis.window = { innerWidth: 1400, innerHeight: 900 };
  try {
    const storeMem = new Map([['freeMode', true], ['freePanes', [{ sym: '', tf: '5m' }]]]);
    const store = { get: (k, d) => (storeMem.has(k) ? storeMem.get(k) : d), set: (k, v) => storeMem.set(k, v) };
    class MockChart {
      constructor(wrap, o) { this.iv = o.iv; this.isFree = !!o.free; this.data = []; }
      setData(rows) { this.data = rows; }
      merge(rows) { this.data = rows; }
      requestDraw() {}
      requestResize() {}
      destroy() {}
    }
    const activeEvents = [];
    const panesEvents = [];
    const fw = FW.create({
      rootEl: makeEl(),
      barEl: makeEl(),
      emptyEl: makeEl(),
      gridEl: makeEl(),
      Chart: MockChart,
      TFS,
      TFL: Object.fromEntries(TFS.map(t => [t, t])),
      IVMS: { '1m': 60e3, '5m': 300e3, '15m': 900e3, '1h': 3600e3, '4h': 14400e3, '1d': 864e5, '1w': 6048e5, '1M': 2592e6 },
      store,
      api: async () => [[1700000000000, 1, 2, 0.5, 1.2345, 100]],
      errText: e => String(e),
      paused: () => false,
      pauseFor: () => {},
      esc: s => String(s),
      short: s => String(s).replace(/USDT$/, ''),
      fmtPct: v => String(v),
      pcls: () => '',
      periodEnd: (t, tf) => t + 300e3,
      needTurev: () => false,
      isN: Number.isFinite,
      getState: () => ({ panes: {}, tc: {}, sigOn: false, sigM1: false, bots: {}, list: [], tick: {} }),
      onActiveChange: sym => activeEvents.push(sym),
      onPanesChange: syms => panesEvents.push(syms),
    });

    // 1. Başlangıçta #1 boş pencere aktif -> Bot sinyalinden BANKUSDT tıklanır -> #1 BANKUSDT olur
    assert.equal(fw.getActiveIndex(), 0);
    assert.equal(fw.getActiveSymbol(), '');
    fw.assignSymbolToActive('BANKUSDT');
    assert.equal(fw.getActiveSymbol(), 'BANKUSDT');
    assert.equal(fw.getPanes()[0].ch.sym, 'BANKUSDT');

    // 2. "+ Pencere" eklenir -> #2 otomatik aktif olur -> Bot sinyalinden FRAXUSDT tıklanır -> #2 FRAXUSDT, #1 BANKUSDT kalır
    fw.addPane('');
    assert.equal(fw.getActiveIndex(), 1);
    assert.equal(fw.getActiveSymbol(), '');
    fw.assignSymbolToActive('FRAXUSDT');
    assert.equal(fw.getPanes()[0].sym, 'BANKUSDT');
    assert.equal(fw.getPanes()[1].sym, 'FRAXUSDT');
    assert.equal(fw.getPanes()[1].ch.sym, 'FRAXUSDT');

    // 3. Kullanıcı 1. pencereyi seçer -> başka bot sinyalinden ETHUSDT tıklanır -> #1 ETHUSDT olur, #2 FRAXUSDT kalır
    fw.setActivePane(0);
    assert.equal(fw.getActiveIndex(), 0);
    assert.equal(fw.getActiveSymbol(), 'BANKUSDT');
    fw.assignSymbolToActive('ETHUSDT');
    assert.equal(fw.getPanes()[0].sym, 'ETHUSDT');
    assert.equal(fw.getPanes()[1].sym, 'FRAXUSDT');
    assert.deepEqual(fw.getSymbols(), ['ETHUSDT', 'FRAXUSDT']);

    // 4. focusOrAssignSymbol mevcut pencereye (FRAXUSDT -> #2) odaklanır, yeni pencere açmaz
    fw.focusOrAssignSymbol('FRAXUSDT');
    assert.equal(fw.getActiveIndex(), 1);
    assert.equal(fw.getActiveSymbol(), 'FRAXUSDT');
    assert.ok(activeEvents.includes('BANKUSDT') && activeEvents.includes('FRAXUSDT') && activeEvents.includes('ETHUSDT'));
    assert.ok(panesEvents.some(arr => arr.includes('ETHUSDT') && arr.includes('FRAXUSDT')));
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
  }
}

console.log('test-free-workspace: hepsi TAMAM');
