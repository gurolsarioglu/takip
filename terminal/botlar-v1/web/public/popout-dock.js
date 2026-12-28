'use strict';
// Botlar Terminal — Chrome Document Picture-in-Picture adres çubuksuz çoklu pencere yöneticisi.
// Tek tıkla (localhost / 127.0.0.1 güvenli bağlamda) adres satırsız koyu pencere açar; ikinci bir bot veya
// Coin Kartı istendiğinde aynı pencereye yan yana sütun olarak ekler. PiP desteklemeyen tarayıcıda popup yedeğine düşer.
// Testler: node db/test-popout.cjs
(function () {
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  function buildPanelSpec(kind, { bot = '', label = '', sym = '', file = '', title = '' } = {}, origin = 'http://localhost:3200') {
    const cleanSym = String(sym || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const base = String(origin || 'http://localhost:3200').replace(/\/+$/, '');
    if (kind === 'sinyal') {
      const cleanBot = String(bot || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '');
      if (!cleanBot) return null;
      const qs = `bot=${encodeURIComponent(cleanBot)}${cleanSym.length >= 2 ? '&sym=' + encodeURIComponent(cleanSym) : ''}`;
      return {
        key: 'bot:' + cleanBot,
        kind: 'sinyal',
        title: label || cleanBot,
        url: `${base}/sinyal.html?${qs}`,
        fallbackName: 'botlar-sig-' + cleanBot,
        w: 420,
        h: 660,
      };
    }
    if (kind === 'kart') {
      if (cleanSym.length < 2) return null;
      return {
        key: 'kart',
        kind: 'kart',
        title: 'Coin kartı',
        url: `${base}/kart.html?s=${encodeURIComponent(cleanSym)}`,
        fallbackName: 'botlar-kart',
        w: 390,
        h: 480,
      };
    }
    if (kind === 'veri') {
      if (cleanSym.length < 2) return null;
      return {
        key: 'veri',
        kind: 'veri',
        title: 'Veri & Analiz',
        url: `${base}/veri.html?s=${encodeURIComponent(cleanSym)}`,
        fallbackName: 'botlar-veri',
        w: 1120,
        h: 760,
      };
    }
    if (kind === 'isi') {
      if (cleanSym.length < 2) return null;
      return {
        key: 'isi',
        kind: 'isi',
        title: 'Tasfiye haritası',
        url: `${base}/isi.html?s=${encodeURIComponent(cleanSym)}`,
        fallbackName: 'botlar-isi',
        w: 1180,
        h: 760,
      };
    }
    if (kind === 'egitim') {
      const cleanFile = String(file || '').trim();
      if (!cleanFile || cleanFile.includes('/') || cleanFile.includes('\\') || cleanFile.includes('\0') || cleanFile === '.' || cleanFile === '..') return null;
      const cleanTitle = String(title || '').trim() || cleanFile.replace(/\.[^.]+$/, '');
      return {
        key: 'egitim',
        kind: 'egitim',
        title: cleanTitle,
        url: `${base}/egitim.html?f=${encodeURIComponent(cleanFile)}`,
        fallbackName: 'botlar-egitim',
        w: 980,
        h: 580,
      };
    }
    return null;
  }

  function create({ store } = {}) {
    let pipWin = null;
    let hostEl = null;
    const panels = new Map(); // key -> { spec, wrap, iframe }

    function isBlackTheme() {
      try {
        if (store && typeof store.get === 'function') return store.get('theme', 'black') !== 'dark';
      } catch { }
      return true;
    }

    function applyPipTheme() {
      if (!pipWin || pipWin.closed) return;
      const black = isBlackTheme();
      const doc = pipWin.document;
      doc.documentElement.dataset.theme = black ? 'black' : 'dark';
      doc.documentElement.style.colorScheme = 'dark';
      const meta = doc.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute('content', black ? '#000000' : '#141617');
    }

    function syncTitleAndLayout() {
      if (!pipWin || pipWin.closed || !hostEl) return;
      const list = [...panels.values()];
      hostEl.dataset.count = String(list.length);
      pipWin.document.title = list.length === 1
        ? `${list[0].spec.title} · Botlar`
        : `Botlar (${list.map(p => p.spec.title).join(' · ')})`;
    }

    function initPipDocument(win) {
      const doc = win.document;
      doc.documentElement.lang = 'tr';
      doc.documentElement.style.colorScheme = 'dark';

      const m1 = doc.createElement('meta');
      m1.name = 'color-scheme';
      m1.content = 'dark';
      const m2 = doc.createElement('meta');
      m2.name = 'theme-color';
      m2.content = '#000000';
      const style = doc.createElement('style');
      style.textContent = `
        * { box-sizing: border-box; }
        html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #141617; color: #eeebe5; color-scheme: dark; font: 12px "Bahnschrift", "Segoe UI", sans-serif; }
        html[data-theme="black"], html[data-theme="black"] body { background: #000000; }
        .pip-host { display: flex; width: 100%; height: 100%; overflow-x: auto; overflow-y: hidden; }
        .pip-host[data-count="1"] { overflow: hidden; }
        .pip-col { position: relative; flex: 1 1 360px; min-width: 260px; height: 100%; display: flex; flex-direction: column; border-right: 1px solid #242830; }
        .pip-col[data-kind="veri"] { flex: 2 1 560px; min-width: 260px; }
        .pip-col[data-kind="isi"] { flex: 2 1 620px; min-width: 340px; }
        .pip-col[data-kind="egitim"] { flex: 2 1 560px; min-width: 300px; }
        .pip-host[data-count="1"] .pip-col { flex: 1 1 100%; min-width: 0; }
        .pip-col:last-child { border-right: 0; }
        .pip-col.flash { box-shadow: inset 0 0 0 2px #dda479; }
        .pip-close { position: absolute; top: 6px; right: 6px; z-index: 20; width: 20px; height: 20px; border: 1px solid #35393b; border-radius: 4px; background: rgba(12, 14, 18, .88); color: #b2aba0; font: 700 13px/18px sans-serif; padding: 0; cursor: pointer; display: none; align-items: center; justify-content: center; }
        .pip-close:hover { color: #ff8990; border-color: #f6465d; }
        .pip-host:not([data-count="1"]) .pip-close { display: inline-flex; }
        .pip-col iframe { flex: 1 1 auto; width: 100%; height: 100%; border: 0; display: block; background: transparent; }
      `;
      doc.head.append(m1, m2, style);

      const host = doc.createElement('div');
      host.className = 'pip-host';
      host.dataset.count = '0';
      doc.body.append(host);
      hostEl = host;
      applyPipTheme();

      const saveSize = () => {
        if (!store || typeof store.set !== 'function' || win.closed) return;
        const w = win.innerWidth, h = win.innerHeight;
        if (w >= 260 && h >= 240) {
          const onlyVeri = panels.size === 1 && panels.has('veri');
          const onlyIsi = panels.size === 1 && panels.has('isi');
          const onlyEgitim = panels.size === 1 && panels.has('egitim');
          store.set(onlyVeri ? 'pipVeriSize' : onlyIsi ? 'pipIsiSize' : onlyEgitim ? 'pipEgitimSize' : 'pipSize', { w, h });
        }
      };
      win.addEventListener('resize', saveSize);
      win.addEventListener('pagehide', () => {
        saveSize();
        panels.clear();
        if (pipWin === win) { pipWin = null; hostEl = null; }
      });
    }

    function addPanelToPip(spec) {
      if (!pipWin || pipWin.closed || !hostEl) return;
      const existing = panels.get(spec.key);
      if (existing) {
        if (existing.spec.url !== spec.url) {
          existing.spec = spec;
          existing.iframe.src = spec.url;
          existing.iframe.title = spec.title;
          syncTitleAndLayout();
        }
        existing.wrap.classList.add('flash');
        setTimeout(() => existing.wrap.classList.remove('flash'), 650);
        try { existing.wrap.scrollIntoView({ inline: 'nearest', behavior: 'smooth' }); } catch { }
        try { pipWin.focus(); } catch { }
        return;
      }

      const doc = pipWin.document;
      const col = doc.createElement('div');
      col.className = 'pip-col';
      col.dataset.kind = spec.kind;
      const closeBtn = doc.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'pip-close';
      closeBtn.textContent = '×';
      closeBtn.title = `${spec.title} panelini kapat`;
      closeBtn.addEventListener('click', () => {
        col.remove();
        panels.delete(spec.key);
        if (!panels.size && pipWin && !pipWin.closed) pipWin.close();
        else syncTitleAndLayout();
      });

      const iframe = doc.createElement('iframe');
      iframe.src = spec.url;
      iframe.title = spec.title;
      iframe.allow = 'autoplay; fullscreen';
      iframe.allowFullscreen = true;
      col.append(closeBtn, iframe);
      hostEl.append(col);
      panels.set(spec.key, { spec, wrap: col, iframe });
      syncTitleAndLayout();

      // İkinci veya üçüncü panel eklendiyse pencereyi yan yana sığacak şekilde genişletmeyi dene
      if (panels.size > 1) {
        try {
          const hasWide = panels.has('veri') || panels.has('isi');
          const targetW = clamp(hasWide ? 740 + (panels.size - 1) * 380 : panels.size * 390, 420, 1720);
          if (pipWin.outerWidth < targetW) pipWin.resizeTo(targetW, Math.max(pipWin.outerHeight, hasWide ? 700 : pipWin.outerHeight));
        } catch { }
      }
      try { pipWin.focus(); } catch { }
    }

    function fallbackPopup(spec) {
      const f = `popup=yes,width=${spec.w},height=${spec.h}`;
      return window.open(spec.url, spec.fallbackName, f);
    }

    // DİKKAT: Kullanıcı tıklaması (user activation) kaybolmaması için requestWindow() senkron olarak hemen çağrılır.
    function open(kind, opts = {}) {
      const origin = typeof window !== 'undefined' && window.location && window.location.origin ? window.location.origin : 'http://localhost:3200';
      const spec = buildPanelSpec(kind, opts, origin);
      if (!spec) return null;

      const dpip = typeof window !== 'undefined' ? window.documentPictureInPicture : null;
      if (!dpip || typeof dpip.requestWindow !== 'function') {
        return fallbackPopup(spec);
      }

      // Mevcut PiP penceresi hâlâ açıksa yeni paneli yanına ekle
      if (pipWin && !pipWin.closed && hostEl) {
        addPanelToPip(spec);
        return pipWin;
      }

      const sizeKey = spec.kind === 'veri' ? 'pipVeriSize' : spec.kind === 'isi' ? 'pipIsiSize' : spec.kind === 'egitim' ? 'pipEgitimSize' : 'pipSize';
      const saved = store && typeof store.get === 'function' ? store.get(sizeKey, null) : null;
      const maxW = spec.kind === 'veri' || spec.kind === 'isi' || spec.kind === 'egitim' ? 1920 : 1440;
      const width = saved && Number.isFinite(saved.w) ? clamp(Math.round(saved.w), 280, maxW) : spec.w;
      const height = saved && Number.isFinite(saved.h) ? clamp(Math.round(saved.h), 260, 1200) : spec.h;

      const req = dpip.requestWindow({ width, height, disallowReturnToOpener: false });
      return req.then(win => {
        pipWin = win;
        panels.clear();
        initPipDocument(win);
        addPanelToPip(spec);
        return win;
      }).catch(() => fallbackPopup(spec));
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('storage', e => { if (e.key === 'v1.t.theme') applyPipTheme(); });
    }

    return { open, applyTheme: applyPipTheme, isOpen: () => !!(pipWin && !pipWin.closed) };
  }

  const api = Object.freeze({ buildPanelSpec, create });
  globalThis.TerminalPopoutDock = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})();
