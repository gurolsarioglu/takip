'use strict';
// Tahmini tasfiye haritası hesabının testleri: node db/test-isi.cjs (ağ ve veritabanı gerekmez)
const assert = require('assert'), H = require('../web/public/isi-haritasi.js');
const A = 300e3, T0 = 1.7e12 - 1.7e12 % A, bar = (i, o, h, l, c) => [T0 + i * A, o, h, l, c, 1], oi = a => a.map((v, i) => [T0 + i * A, v]);
let n = 0; const t = (ad, f) => { f(); n++; console.log('✓', ad); };
const duz = k => Array.from({ length: k }, (_, i) => bar(i, 100, 100, 100, 100));
t('OI artışı iki yöne eşit tutarda bant açar; uzaklık 1/kaldıraç', () => {
  const m = H.hesapla({ bars: duz(5), oi: oi([1000, 1000, 1100, 1100, 1100, 1100]), adim: A, kaldirac: [20] });
  assert.equal(m.seviye.length, 2); const [s, l] = m.seviye;
  assert.ok(Math.abs(s.p - 105) < 1e-9 && Math.abs(l.p - 95) < 1e-9); assert.equal(s.u, l.u); assert.ok(Math.abs(s.u - 10000) < 1e-6); assert.equal(s.bas, 1);
});
t('fiyat değince bant silinir ve alınan tutar yazılır; diğer yön durur', () => {
  const b = duz(4); b[3] = bar(3, 100, 106, 100, 104); const m = H.hesapla({ bars: b, oi: oi([1000, 1100, 1100, 1100, 1100]), adim: A, kaldirac: [20] });
  assert.equal(m.seviye.find(v => v.yon > 0).son, 3); assert.equal(m.seviye.find(v => v.yon < 0).son, null); assert.ok(Math.abs(m.alinan[3][0] - 10000) < 1e-6); assert.equal(m.alinan[3][1], 0);
});
t('OI azalınca duran bantlar aynı oranda küçülür', () => {
  const m = H.hesapla({ bars: duz(3), oi: oi([1000, 1100, 550, 550]), adim: A, kaldirac: [20], dilim: 0 }), k = H.kumeler(m, 100);
  assert.ok(Math.abs(k.yukari[0].usd - 5000) < 1e-6); assert.ok(Math.abs(k.asagi[0].uzak + 0.05) < 1e-9);
});
t('kademe payları toplam tutarı korur', () => {
  const m = H.hesapla({ bars: duz(3), oi: oi([1000, 1100, 1100, 1100]), adim: A, kaldirac: [10, 15, 20] });
  assert.ok(Math.abs(m.seviye.filter(v => v.yon > 0).reduce((a, v) => a + v.u, 0) - 10000) < 1e-6);
});
t('OI eksikse bant uydurulmaz', () => { const m = H.hesapla({ bars: duz(5), oi: [], adim: A, kaldirac: [20] }); assert.equal(m.eslesen, 0); assert.equal(m.seviye.length, 0); });
t('ızgara: silinen bant sonraki sütunlarda yok', () => {
  const b = duz(4); b[2] = bar(2, 100, 106, 100, 104); const m = H.hesapla({ bars: b, oi: oi([1000, 1100, 1100, 1100, 1100]), adim: A, kaldirac: [20] }), g = H.izgara(m, { i0: 0, n: 4, lo: 90, hi: 110, satir: 20 }), r = 15;
  assert.deepEqual([0, 1, 2, 3].map(i => g.g[r * 4 + i] > 0), [true, true, false, false]);
});
t('15 dk mumlar 30 dk’ya doğru toplanır; yarım ilk mum atılır', () => {
  const Q = 900e3, S = Math.ceil(T0 / 1800e3) * 1800e3, x = H.topla([[S - Q, 9, 9, 9, 9, 1], [S, 1, 5, 1, 2, 1], [S + Q, 2, 3, 0.5, 2.5, 2]], 1800e3);
  assert.deepEqual(x, [[S, 1, 5, 0.5, 2.5, 3]]);
});
t('coin türüne göre varsayılan kaldıraç', () => { assert.deepEqual(H.varsayilan('SKYAIUSDT'), [10, 15, 20]); assert.deepEqual(H.varsayilan('BTCUSDC'), [10, 25, 50, 100]); });
console.log(`HEPSİ TAMAM (${n})`);
