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
t('ızgara gU (short) ve gD (long) ayrı tutar; g = gU + gD', () => {
  const b = duz(5), m = H.hesapla({ bars: b, oi: oi([1000, 1000, 1100, 1100, 1100, 1100]), adim: A, kaldirac: [20] });
  const G = H.izgara(m, { i0: 0, n: 5, lo: 90, hi: 110, satir: 20 });
  const rShort = 15, rLong = 5; // p=105 → row 15, p=95 → row 5
  assert.ok(Math.abs(G.gU[rShort * 5 + 2] - 10000) < 1e-4);
  assert.equal(G.gD[rShort * 5 + 2], 0);
  assert.ok(Math.abs(G.gD[rLong * 5 + 2] - 10000) < 1e-4);
  assert.equal(G.gU[rLong * 5 + 2], 0);
  for (let k = 0; k < G.g.length; k++) assert.ok(Math.abs(G.g[k] - (G.gU[k] + G.gD[k])) < 1e-3);
});
t('hucreDetay: bant üzerinde dolu=true, ±3 matris, süpürülen toplam ve kaldıraç payları doğru', () => {
  const b = duz(6), m = H.hesapla({ bars: b, oi: oi([1000, 1000, 1200, 1200, 1200, 1200, 1200]), adim: A, kaldirac: [10, 20] });
  const G = H.izgara(m, { i0: 0, n: 6, lo: 85, hi: 115, satir: 30 }); // adimP = 1, p=95 -> row 10 (20x), p=90 -> row 5 (10x)
  const d = H.hucreDetay(m, G, b, { i: 3, r: 5, pencere: 3, sutunYari: 2, esik: 0 });
  assert.equal(d.dolu, true);
  assert.equal(d.matris.sutunlar.length, 5);
  assert.equal(d.matris.satirlar.length, 7);
  assert.ok(d.merkez.alt > 0 && d.merkez.ust === 0);
  // 100'den 90'a inerken hem 95'teki (20x) hem 90'daki (10x) long tasfiyeleri süpürülür = toplam 20000
  assert.equal(d.supurulen.yon, -1);
  assert.ok(Math.abs(d.supurulen.toplam - 20000) < 1);
  assert.equal(d.kaldiracKapsam, 'hucre');
  assert.equal(d.kaldirac.length, 1);
  assert.equal(d.kaldirac[0].x, 10);
  assert.ok(Math.abs(d.kaldirac[0].pay - 1) < 1e-6);
});
t('hucreDetay: boş alanda dolu=false, komşu satırda dolu=true ve kaldıraç komşudan gelir', () => {
  const b = duz(6), m = H.hesapla({ bars: b, oi: oi([1000, 1000, 1200, 1200, 1200, 1200, 1200]), adim: A, kaldirac: [20] });
  const G = H.izgara(m, { i0: 0, n: 6, lo: 80, hi: 120, satir: 40 }); // p=95 -> row 15, p=105 -> row 25
  const bos = H.hucreDetay(m, G, b, { i: 3, r: 2, pencere: 3, sutunYari: 2, esik: 0 });
  assert.equal(bos.dolu, false);
  assert.equal(bos.kaldirac.length, 0);
  const komsu = H.hucreDetay(m, G, b, { i: 3, r: 17, pencere: 3, sutunYari: 2, esik: 0 }); // row 15 is within ±3 of 17
  assert.equal(komsu.dolu, true);
  assert.equal(komsu.merkez.toplam, 0);
  assert.ok(komsu.komsu.alt > 0);
  assert.equal(komsu.kaldiracKapsam, 'komsu');
  assert.equal(komsu.kaldirac[0].x, 20);
});
console.log(`HEPSİ TAMAM (${n})`);
