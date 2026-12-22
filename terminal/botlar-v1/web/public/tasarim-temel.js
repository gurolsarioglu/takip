'use strict';
// Bütün sayfaların <head>'inde ilk yüklenir (terminal dahil).
// 1) Ana görünüm: 22.12.2026'dan beri Tasarım 3 ("Defter"). Her tarayıcıda bir kez ayarlanır; sonra düğmeyle yapılan seçim (v1.t.design) geçerlidir.
// 2) Açık zemin: grafiklerde koyu zemine göre seçilmiş sabit çizgi renkleri, yalnız Tasarım 3 açıkken koyu karşılığıyla çizilir.
//    Kayıtlı çizimlerin rengi değişmez, yalnız ekrandaki tonu değişir.
(() => {
  const root = document.documentElement, KEY = 'v1.t.design', ONCE = 'v1.t.designVarsayilan';
  try {
    if (localStorage.getItem(ONCE) !== '"3"') { localStorage.setItem(ONCE, '"3"'); localStorage.setItem(KEY, '"3"'); }
    const d = JSON.parse(localStorage.getItem(KEY)); if (d === '2' || d === '3') root.dataset.design = d;
  } catch (e) { }

  if (typeof CanvasRenderingContext2D === 'undefined') return;
  const LINE = new Map(Object.entries({
    '#facc15': '#a87800', '#fbbf24': '#b57a00', '#ffeb3b': '#a08a00', '#ff9800': '#b86a00', '#f97316': '#c2560c', '#dda479': '#9c5a28',
    '#38bdf8': '#0b76b0', '#0ea5e9': '#0b76b0', '#22d3ee': '#007f99', '#93c5fd': '#1f4fa3', '#a78bfa': '#6a45c9', '#c084fc': '#7c3fc4',
    '#73d5a5': '#08784a', '#22c993': '#08784a', '#4caf50': '#2e7d32', '#ff8990': '#c0262b', '#ff5c8a': '#c2185b',
    '#eeebe5': '#13221b', '#94a3b8': '#56645c', '#787b86': '#56645c',
    'rgba(238,235,229,0.42)': 'rgba(19,34,27,.42)', 'rgba(255,255,255,0.18)': 'rgba(19,34,27,.22)', 'rgba(255,255,255,0.28)': 'rgba(19,34,27,.3)', 'rgba(56,189,248,0.28)': 'rgba(11,118,176,.4)',
  }));
  // dolgu/yazı: yalnız doğrudan kâğıt üstüne gelenler. Koyu etiket içindeki açık yazılar olduğu gibi kalır.
  const FILL = new Map(Object.entries({
    '#38bdf8': '#0b76b0', 'rgba(56,189,248,1)': '#0b76b0', '#a78bfa': '#6a45c9', '#93c5fd': '#1f4fa3', '#f97316': '#c2560c',
    'rgba(255, 107, 74, 0.28)': 'rgba(200, 62, 32, .78)', 'rgba(34, 211, 238, 0.26)': 'rgba(0, 118, 142, .78)',
  }));
  let on = false, patched = false;
  function patch() {
    if (patched) return; patched = true;
    for (const [name, map] of [['strokeStyle', LINE], ['fillStyle', FILL]]) {
      const d = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, name);
      Object.defineProperty(CanvasRenderingContext2D.prototype, name, { ...d, set(v) { d.set.call(this, on && typeof v === 'string' ? map.get(v) || v : v); } });
    }
  }
  const sync = () => { on = root.dataset.design === '3'; if (on) patch(); };
  sync();
  new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ['data-design'] });
})();
