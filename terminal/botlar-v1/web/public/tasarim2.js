'use strict';
// Botlar Terminal — Tasarım 2 ve Tasarım 3 görünümleri: üst çubuktaki düğmeler açar/kapatır, seçim bu tarayıcıda kalır (v1.t.design).
// Yalnız görünüm: hesap, alarm, çizim, sinyal ve Kasa koduna dokunmaz; ağ isteği atmaz. Kapatınca eklediği her şeyi geri alır.
// Renkler tasarim-renk.css, yerleşim tasarim2.css + tasarim3.css (yalnız <html data-design="2|3"> iken geçerli). terminal.html'in ana betiğinden SONRA yüklenir (P, TFL, store, applyTheme oradan).
(() => {
  const root = document.documentElement, btns = [...document.querySelectorAll('[data-design-set]')];
  if (!btns.length) return;
  const DOCKS = ['.drw-dock', '.alm-dock', '.pos-dock'], rails = [];
  let tools = null, moved = [], timer = 0;

  // Çizim / Alarm / Pozisyon düğmelerini araç çubuğuna alır. Klasik görünümdeki yerleri (left/top) saklanır, kapatınca aynen geri konur.
  function dockIn() {
    const bar = document.querySelector('.tb'), before = document.getElementById('tape');
    if (tools || !bar || !before) return;
    tools = document.createElement('div'); tools.className = 'd2-tools';
    // araç çubuğundayken sürükleme kapalı: klasik görünümün kayıtlı konumları bozulmasın
    tools.addEventListener('pointermove', e => e.stopPropagation(), true);
    bar.insertBefore(tools, before);
    for (const s of DOCKS) {
      const el = document.querySelector(s); if (!el) continue;
      const at = document.createComment('d2'); el.before(at);   // eski yerinin işareti
      moved.push({ el, at, left: el.style.left, top: el.style.top, open: el.classList.contains('open') });
      el.classList.remove('open'); tools.append(el);
    }
  }
  function dockOut() {
    if (!tools) return;
    for (const m of moved) { m.el.style.left = m.left; m.el.style.top = m.top; m.el.classList.toggle('open', m.open); m.at.replaceWith(m.el); }
    moved = []; tools.remove(); tools = null;
  }

  // Uç bölge cetveli: MTF matrisinin aynı hesabı (TerminalMtfMatrix.readPane). WT −100…+100 aralığı 0–100'e eşlenir.
  const TXT = { os: 'Aşırı satım', ob: 'Aşırı alım', neu: 'Nötr' };
  function railsIn() {
    if (rails.length || typeof P === 'undefined') return;
    for (const p of P) {
      const el = document.createElement('div'); el.className = 'd2-rail';
      el.innerHTML = '<span class="d2-st"></span><div class="d2-track"><i class="m-wt" hidden></i><i class="m-srsi" hidden></i><i class="m-rsi" hidden></i></div><span class="d2-val">RSI <b>—</b></span>';
      p.el.querySelector('.ph').after(el);
      const q = s => el.querySelector(s);
      rails.push({ p, el, st: q('.d2-st'), rsi: q('.m-rsi'), srsi: q('.m-srsi'), wt: q('.m-wt'), val: q('.d2-val b') });
    }
  }
  function railsOut() { for (const r of rails) r.el.remove(); rails.length = 0; }
  const put = (el, v) => { const ok = Number.isFinite(v); el.hidden = !ok; if (ok) el.style.setProperty('--p', Math.max(1, Math.min(99, v)).toFixed(1) + '%'); };
  function paint() {
    const M = globalThis.TerminalMtfMatrix; if (!M || document.hidden) return;
    for (const r of rails) {
      try {
        const c = M.readPane({ i: r.p.i, tf: r.p.tf, label: TFL[r.p.tf], data: r.p.ch.data, indicators: r.p.ch.indicators });
        r.el.dataset.zone = c.zone; r.st.textContent = c.ready ? TXT[c.zone] : 'Bekleniyor'; r.val.textContent = c.rsi.text;
        put(r.rsi, c.rsi.val); put(r.srsi, c.srsi.val); put(r.wt, (c.wt.val + 100) / 2);
        r.el.title = [c.rsi.tip, c.srsi.tip, c.wt.tip, 'Çizgi: RSI, daire: SRSI, kare: WT. En az ikisi uçtaysa bölge adı yazar.'].join('\n');
      } catch (e) { r.el.dataset.zone = 'neu'; r.st.textContent = 'Hesaplanamadı'; }
    }
  }

  function set(mode, save) {
    const on = mode === '2' || mode === '3';
    if (on) root.dataset.design = mode; else delete root.dataset.design;
    for (const b of btns) {
      const me = b.dataset.designSet === mode;
      b.classList.toggle('on', me); b.setAttribute('aria-pressed', String(me));
      b.title = me ? 'Açık. Klasik görünüme dönmek için tıkla' : b.dataset.tip;
    }
    clearInterval(timer); timer = 0;
    if (on) { dockIn(); railsIn(); paint(); timer = setInterval(paint, 1000); } else { railsOut(); dockOut(); }
    if (save) store.set('design', on ? mode : '1');
    // grafik renkleri CSS değişkenlerinden okunur: mevcut tema işlevi yeniden okutup çizdirir
    applyTheme(store.get('theme', 'black') === 'dark' ? 'dark' : 'black');
  }
  for (const b of btns) b.addEventListener('click', () => set(root.dataset.design === b.dataset.designSet ? '1' : b.dataset.designSet, true));
  // başka bir Terminal sekmesinde seçim değişirse bu sekme de uyar
  window.addEventListener('storage', e => { if (e.key === 'v1.t.design') set(store.get('design', '1'), false); });
  set(store.get('design', '1'), false);
})();
