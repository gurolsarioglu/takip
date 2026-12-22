'use strict';
// Terminal dışındaki sayfalar (Sinyaller, Veri, Eğitim, coin kartı, sinyal penceresi): Terminal'de seçilen tasarımı uygular (v1.t.design).
// Seçim değişince açık pencereler de anında değişir. Klasik görünümde hiçbir şey yapmaz. <head> içinde yüklenir ki sayfa eski renkle parlamasın.
(() => {
  const root = document.documentElement, read = k => { try { return JSON.parse(localStorage.getItem('v1.t.' + k)); } catch { return null; } };
  const page = (location.pathname.split('/').pop() || 'index').replace('.html', '');
  function sync() {
    const d = read('design'), on = d === '2' || d === '3';
    if (on) { root.dataset.design = d; root.dataset.sayfa = page; } else { delete root.dataset.design; delete root.dataset.sayfa; }
    // Sinyaller sayfasının kendi Siyah/Koyu ayarı yok: yeni tasarımda Terminal'deki seçimi izler
    if (page === 'index') { if (on && read('theme') !== 'dark') root.dataset.theme = 'black'; else delete root.dataset.theme; }
  }
  sync();
  window.addEventListener('storage', e => { if (e.key === 'v1.t.design' || e.key === 'v1.t.theme') { sync(); setTimeout(() => window.dispatchEvent(new Event('resize')), 0); } });
})();
