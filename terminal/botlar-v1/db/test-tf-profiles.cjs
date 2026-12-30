'use strict';
// Zaman dilimi bazlı Katmanlar & Göstergeler profil yöneticisi + PMax/TF entegrasyon testleri: node db/test-tf-profiles.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createManager, DEFAULT_TFS } = require('../web/public/tf-profiles.js');

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('  ✓', name); }
  catch (e) { fail++; console.error('  ✗', name, '→', e.message); }
}

function makeStore(initial = {}) {
  const bag = { ...initial };
  return {
    get(k, d) { return Object.prototype.hasOwnProperty.call(bag, k) ? JSON.parse(JSON.stringify(bag[k])) : d; },
    set(k, v) { bag[k] = JSON.parse(JSON.stringify(v)); },
    raw: bag,
  };
}

console.log('\nZaman dilimi profilleri (tf-profiles.js)');

const defTc = { ha: false, dema: false, pmax: false, piv: false, t3: false, sr: true, liq: true };
const defPn = { hdr: true, rail: true, vol: true, rsi: true, srsi: true, wt: true, oi: false, oip: true };
const tcKeys = Object.keys(defTc);
const pnKeys = Object.keys(defPn);

test('ilk açılışta eski tc ve panes ayarları tüm 8 zaman dilimine kayıpsız göç edilir', () => {
  const store = makeStore();
  const mgr = createManager({
    tfs: DEFAULT_TFS,
    defaultTc: defTc,
    defaultPanes: defPn,
    legacyTc: { ...defTc, pmax: true, dema: true },
    legacyPanes: { ...defPn, rsi: false, oi: true, oip: false },
    store,
  });
  for (const tf of DEFAULT_TFS) {
    assert.equal(mgr.getTc(tf).pmax, true, `${tf} pmax göç etmeli`);
    assert.equal(mgr.getTc(tf).dema, true, `${tf} dema göç etmeli`);
    assert.equal(mgr.getPanes(tf).rsi, false, `${tf} rsi göç etmeli`);
    assert.equal(mgr.getPanes(tf).oi, true, `${tf} oi göç etmeli`);
  }
  assert.equal(mgr.getGlobalPane('oip'), false, 'genel oip göç etmeli');
  assert.equal(mgr.areSameLayers(['1m', '5m', '15m', '1h'], tcKeys), true);
});

test('her zaman dilimi kendi katman ve göstergelerini bağımsız tutar', () => {
  const store = makeStore();
  const mgr = createManager({ tfs: DEFAULT_TFS, defaultTc: defTc, defaultPanes: defPn, store });

  mgr.setLayer('1m', 'dema', true);
  mgr.setLayer('4h', 'piv', true);
  mgr.setPane('1m', 'srsi', false);
  mgr.setPane('4h', 'oi', true);

  assert.equal(mgr.getTc('1m').dema, true);
  assert.equal(mgr.getTc('1m').piv, false);
  assert.equal(mgr.getTc('4h').dema, false);
  assert.equal(mgr.getTc('4h').piv, true);
  assert.equal(mgr.getPanes('1m').srsi, false);
  assert.equal(mgr.getPanes('4h').srsi, true);
  assert.equal(mgr.hasDerivative('1m'), false);
  assert.equal(mgr.hasDerivative('4h'), true);
  assert.equal(mgr.getKeyState('all', 'tc', 'dema'), 'mixed');
  assert.equal(mgr.getKeyState('all', 'panes', 'oi'), 'mixed');
  assert.equal(mgr.areSameLayers(['1m', '4h'], tcKeys), false);
});

test('bir zaman dilimindekini tümüne uygula + ardından tek dilimde kapatıp başkasını aç', () => {
  const store = makeStore();
  const mgr = createManager({ tfs: DEFAULT_TFS, defaultTc: defTc, defaultPanes: defPn, store });

  // 5dk'da özel kurulum yap
  mgr.setLayer('5m', 'pmax', true);
  mgr.setLayer('5m', 'dema', true);
  mgr.setPane('5m', 'wt', false);
  mgr.setPane('5m', 'oi', true);

  // Hem katman hem göstergeleri tüm zaman dilimlerine kopyala
  assert.equal(mgr.applyBothToAll('5m'), true);
  for (const tf of DEFAULT_TFS) {
    assert.equal(mgr.getTc(tf).pmax, true, `${tf} pmax kopyalanmalı`);
    assert.equal(mgr.getTc(tf).dema, true, `${tf} dema kopyalanmalı`);
    assert.equal(mgr.getPanes(tf).wt, false, `${tf} wt kopyalanmalı`);
    assert.equal(mgr.getPanes(tf).oi, true, `${tf} oi kopyalanmalı`);
  }

  // Şimdi sadece 4s'de DEMA'yı kapatıp Pivots aç, OI'yi kapatıp WT aç
  mgr.setLayer('4h', 'dema', false);
  mgr.setLayer('4h', 'piv', true);
  mgr.setPane('4h', 'oi', false);
  mgr.setPane('4h', 'wt', true);

  assert.equal(mgr.getTc('4h').dema, false);
  assert.equal(mgr.getTc('4h').piv, true);
  assert.equal(mgr.getTc('5m').dema, true, '5dk etkilenmemeli');
  assert.equal(mgr.getTc('5m').piv, false, '5dk etkilenmemeli');
  assert.equal(mgr.getPanes('4h').wt, true);
  assert.equal(mgr.getPanes('5m').wt, false, '5dk wt etkilenmemeli');

  // Yeniden yüklemede localStorage'dan birebir geri gelmeli
  const mgr2 = createManager({ tfs: DEFAULT_TFS, defaultTc: defTc, defaultPanes: defPn, store });
  assert.equal(mgr2.getTc('4h').piv, true);
  assert.equal(mgr2.getTc('4h').dema, false);
  assert.equal(mgr2.getTc('5m').dema, true);
  assert.equal(mgr2.getPanes('4h').wt, true);
  assert.equal(mgr2.getPanes('5m').wt, false);
});

test('setAllLayers Hepsi işleminde Heikin-Ashi (ha) atlanır, yalnız hedef dilim değişir', () => {
  const store = makeStore();
  const mgr = createManager({ tfs: DEFAULT_TFS, defaultTc: defTc, defaultPanes: defPn, store });

  mgr.setAllLayers('15m', true, tcKeys, ['ha']);
  assert.equal(mgr.getTc('15m').ha, false, 'Hepsi ha açmamalı');
  assert.equal(mgr.getTc('15m').pmax, true);
  assert.equal(mgr.getTc('15m').piv, true);
  assert.equal(mgr.getTc('1m').pmax, false, 'diğer dilim etkilenmemeli');

  mgr.setAllLayers('15m', false, tcKeys);
  assert.equal(mgr.countLayers('15m', tcKeys), 0);
});

test('genel oip ayarı tüm dilimlerde ortaktır; applyPanesToAll yalnız panel ayarlarını kopyalar', () => {
  const store = makeStore();
  const mgr = createManager({ tfs: DEFAULT_TFS, defaultTc: defTc, defaultPanes: defPn, store });

  mgr.setPane('1h', 'oip', false);
  assert.equal(mgr.getGlobalPane('oip'), false);
  assert.equal(mgr.getKeyState('4h', 'panes', 'oip'), 'none');

  mgr.setPane('1h', 'vol', false);
  mgr.applyPanesToAll('1h');
  assert.equal(mgr.getPanes('1m').vol, false);
  assert.equal(mgr.getPanes('1d').vol, false);
  assert.equal(mgr.countPanes('1m', pnKeys), mgr.countPanes('1h', pnKeys));
});

test('terminal.html ve free-workspace.js entegrasyon kontrolü (PMax modal + TF profilleri)', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'public', 'terminal.html'), 'utf8');
  const fw = fs.readFileSync(path.join(__dirname, '..', 'web', 'public', 'free-workspace.js'), 'utf8');
  assert.ok(html.includes('src="/tf-profiles.js"'), 'tf-profiles.js yüklü olmalı');
  assert.ok(html.includes('id="pmaxModal"'), 'PMax ayar penceresi olmalı');
  assert.ok(html.includes('data-pmax-cfg="1"'), 'PMax satırında ⚙ düğmesi olmalı');
  assert.ok(html.includes('id="pmMaWidths"') && html.includes('id="pmPmWidths"'), 'MAvg ve PMax ayrı kalınlık seçicileri olmalı');
  assert.ok(html.includes('id="pmShowPm"') && html.includes('id="pmShowMa"'), 'ATR ve MAvg gizleme kutuları olmalı');
  assert.ok(html.includes('data-tc-copy') && html.includes('data-pn-copy'), 'tümüne uygula düğmeleri olmalı');
  assert.ok(fw.includes('onOpenPaneMenu') && fw.includes('pane-cfg'), 'Kafana göre pencerelerinde K/G düğmeleri olmalı');
});

console.log(`\n${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
console.log('hepsi TAMAM');
