'use strict';
// Pivots (Traditional Auto) birim testleri: node db/test-pivots.cjs (ağ ve veritabanı gerekmez)
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const PV = require('../web/public/pivots-overlay.js');

let pass = 0;
function test(name, fn) {
  fn();
  pass++;
  console.log('  ✓', name);
}

console.log('\nPivots (Traditional Auto) (pivots-overlay.js)');

test('autoAnchorFor: TradingView Auto zaman dilimi eşleşmesi birebir', () => {
  assert.equal(PV.autoAnchorFor('1m').anchor, '1D');
  assert.equal(PV.autoAnchorFor('5m').anchor, '1D');
  assert.equal(PV.autoAnchorFor('15m').anchor, '1D');
  assert.equal(PV.autoAnchorFor('1h').anchor, '1W');
  assert.equal(PV.autoAnchorFor('4h').anchor, '1W');
  assert.equal(PV.autoAnchorFor('1d').anchor, '1M');
  assert.equal(PV.autoAnchorFor('1w').anchor, '12M');
  assert.equal(PV.autoAnchorFor('1M').anchor, '12M');
});

test('shouldShowOnTf: hideLowTf açıkken 1m ve 5m gizlenir, 15m+ gösterilir', () => {
  assert.equal(PV.shouldShowOnTf('1m', { hideLowTf: true }), false);
  assert.equal(PV.shouldShowOnTf('5m', { hideLowTf: true }), false);
  assert.equal(PV.shouldShowOnTf('15m', { hideLowTf: true }), true);
  assert.equal(PV.shouldShowOnTf('1h', { hideLowTf: true }), true);
  assert.equal(PV.shouldShowOnTf('1m', { hideLowTf: false }), true);
});

test('calcTraditional: P, R1-R5, S1-S5 TradingView Traditional formülleriyle tam eşleşir', () => {
  // H=120, L=90, C=105 → P=105, range=30
  const lv = PV.calcTraditional([0, 100, 120, 90, 105]);
  assert.equal(lv.P, 105);
  assert.equal(lv.R1, 120); // 2*105 - 90
  assert.equal(lv.S1, 90);  // 2*105 - 120
  assert.equal(lv.R2, 135); // 105 + 30
  assert.equal(lv.S2, 75);  // 105 - 30
  assert.equal(lv.R3, 150); // 2*105 + (120 - 180)
  assert.equal(lv.S3, 60);  // 2*105 - (240 - 90)
  assert.equal(lv.R4, 165); // 3*105 + (120 - 270)
  assert.equal(lv.S4, 45);  // 3*105 - (360 - 90)
  assert.equal(lv.R5, 180); // 4*105 + (120 - 360)
  assert.equal(lv.S5, 30);  // 4*105 - (480 - 90)

  // Negatif düşen S4/S5 seviyeleri NaN olmalı (fiyat 0 altına inmez)
  const extreme = PV.calcTraditional([0, 10, 100, 5, 15]);
  assert.ok(Number.isNaN(extreme.S3));
  assert.ok(Number.isNaN(extreme.S4));
  assert.ok(Number.isNaN(extreme.S5));
});

test('buildSegments: geçmiş + aktif basamaklı dönemler doğru kurulur (1D)', () => {
  const D = 86400e3;
  const d0 = Date.UTC(2026, 11, 26);
  const bars = [
    [d0, 100, 110, 90, 100],          // 26 Aralık (tamamlanmış)
    [d0 + D, 100, 130, 100, 120],     // 27 Aralık (tamamlanmış)
    [d0 + 2 * D, 120, 125, 115, 122], // 28 Aralık (canlı)
  ];
  const segs = PV.buildSegments(bars, '1D', { now: d0 + 2 * D + 3600e3, maxBack: 15 });
  assert.equal(segs.length, 2);
  // 27 Aralık pivotu 26 Aralık mumundan (H=110, L=90, C=100 → P=100)
  assert.equal(segs[0].start, d0 + D);
  assert.equal(segs[0].isCurrent, false);
  assert.equal(segs[0].levels.P, 100);
  // 28 Aralık (aktif) pivotu 27 Aralık mumundan (H=130, L=100, C=120 → P=116.666...)
  assert.equal(segs[1].start, d0 + 2 * D);
  assert.equal(segs[1].isCurrent, true);
  assert.ok(Math.abs(segs[1].levels.P - (130 + 100 + 120) / 3) < 1e-9);
});

test('aggregateYearly + buildSegments(12M): aylık mumlardan yıllık pivot doğru birleştirilir', () => {
  const monthly = [
    [Date.UTC(2024, 0, 1), 10, 25, 8, 20],
    [Date.UTC(2024, 5, 1), 20, 40, 15, 35],
    [Date.UTC(2024, 11, 1), 35, 38, 12, 30], // 2024: H=40, L=8, C=30 → P=26
    [Date.UTC(2025, 0, 1), 30, 50, 28, 45],  // 2025 canlı
  ];
  const segs = PV.buildSegments(monthly, '12M', { now: Date.UTC(2025, 6, 1) });
  assert.equal(segs.length, 1);
  assert.equal(segs[0].isCurrent, true);
  assert.equal(segs[0].start, Date.UTC(2025, 0, 1));
  assert.equal(segs[0].levels.P, 26);
  assert.equal(segs[0].levels.R2, 26 + 32);
});

test('normalizeStyle: renk, kalınlık (1-3), kesikli ve hideLowTf doğrulaması', () => {
  const st = PV.normalizeStyle({ colorP: '#ABCDEF', colorR: 'invalid', width: 9, dashed: true, hideLowTf: false });
  assert.equal(st.colorP, '#abcdef');
  assert.equal(st.colorR, PV.DEFAULT_STYLE.colorR);
  assert.equal(st.width, 3);
  assert.equal(st.dashed, true);
  assert.equal(st.hideLowTf, false);
});

test('terminal.html ve terminal-ek.css entegrasyon kontrolü', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'web', 'public', 'terminal.html'), 'utf8');
  assert.ok(html.includes('src="/pivots-overlay.js"'));
  assert.ok(html.includes('id="pivModal"'));
  assert.ok(html.includes("['piv', 'Pivots (Traditional)'"));
  const css = fs.readFileSync(path.join(__dirname, '..', 'web', 'public', 'terminal-ek.css'), 'utf8');
  assert.ok(css.includes('.piv-modal'));
  assert.ok(css.includes('#tcm .tc-cfg'));
});

console.log(`\n${pass} geçti, 0 kaldı\nhepsi TAMAM`);
