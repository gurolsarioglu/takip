'use strict';
// Botlar Terminal — çizim arayüzü ve etkileşim kontrolcüsü.
// Taşınabilir açılır/kapanır araç kutusu düğmesi + seçili çizim için TradingView tarzı yüzer özellik çubuğu.
// PostgreSQL (/api/t/cizim) ile 4 grafik arasında coin bazlı senkron çalışır.
(function () {
  const ICONS = {
    grip: '<svg viewBox="0 0 12 20"><circle cx="4" cy="5" r="1.2" fill="currentColor" stroke="none"/><circle cx="8" cy="5" r="1.2" fill="currentColor" stroke="none"/><circle cx="4" cy="10" r="1.2" fill="currentColor" stroke="none"/><circle cx="8" cy="10" r="1.2" fill="currentColor" stroke="none"/><circle cx="4" cy="15" r="1.2" fill="currentColor" stroke="none"/><circle cx="8" cy="15" r="1.2" fill="currentColor" stroke="none"/></svg>',
    pencil: '<svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
    measure: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M8 15l8-6"/><path d="M13 9h3v3"/><path d="M11 15H8v-3"/></svg>',
    arrow: '<svg viewBox="0 0 24 24"><path d="M5 19L19 5"/><path d="M11 5h8v8"/></svg>',
    trend: '<svg viewBox="0 0 24 24"><circle cx="5" cy="18" r="2.2"/><circle cx="19" cy="6" r="2.2"/><path d="M6.8 16.5L17.2 7.5"/></svg>',
    text: '<svg viewBox="0 0 24 24"><path d="M5 6h14"/><path d="M12 6v13"/><path d="M9 19h6"/></svg>',
    eye: '<svg viewBox="0 0 24 24"><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.5"/></svg>',
    eyeOff: '<svg viewBox="0 0 24 24"><path d="M3 3l18 18"/><path d="M10.6 10.6a2.5 2.5 0 0 0 3.4 3.4"/><path d="M9.5 5.2A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a16.8 16.8 0 0 1-3.3 4.2"/><path d="M6.3 6.7C3.8 8.4 2 12 2 12s3.5 7 10 7c1.4 0 2.7-.3 3.9-.8"/></svg>',
    lock: '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
    unlock: '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.4-2"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M6 7l1 13a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-13"/><path d="M9 7V4h6v3"/></svg>',
    lineSolid: '<svg viewBox="0 0 24 24"><path d="M3 12h18"/></svg>',
    lineDashed: '<svg viewBox="0 0 24 24"><path d="M3 12h5m3 0h5m3 0h2"/></svg>',
    lineDotted: '<svg viewBox="0 0 24 24"><path d="M4 12h1m4 0h1m4 0h1m4 0h1"/></svg>',
  };

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  function create({ engine, getCharts, getIvMs, store, api }) {
    const state = {
      symbol: null,
      items: [],
      tool: null,          // null | 'measure' | 'arrow' | 'trend' | 'text'
      draft: null,
      draftChart: null,
      selectedId: null,
      selectedChart: null,
      hidden: false,
      editDrag: null,      // { chart, id, part, index, startX, startY, origPts, moved }
      propPinned: null,    // { x, y } kullanıcı çubuğu sürüklediyse
      loadGen: 0,
    };

    const redrawAll = () => { for (const c of getCharts()) c.requestDraw(); };
    const getSelected = () => state.selectedId ? state.items.find(x => x.id === state.selectedId) || null : null;

    // ---------- Bildirim ----------
    const toastEl = document.createElement('div');
    toastEl.className = 'drw-toast';
    document.body.appendChild(toastEl);
    let toastTm = 0;
    function toast(msg) {
      toastEl.textContent = msg;
      toastEl.classList.add('open');
      clearTimeout(toastTm);
      toastTm = setTimeout(() => toastEl.classList.remove('open'), 2600);
    }

    // ---------- API (PostgreSQL) ----------
    async function load(symbol) {
      state.symbol = symbol;
      state.items = [];
      state.draft = null;
      state.draftChart = null;
      state.selectedId = null;
      state.selectedChart = null;
      state.editDrag = null;
      hideProp();
      redrawAll();
      if (!symbol) return;
      const gen = ++state.loadGen;
      try {
        const res = await api('/api/t/cizim?symbol=' + encodeURIComponent(symbol));
        if (gen !== state.loadGen || state.symbol !== symbol) return;
        state.items = Array.isArray(res && res.items) ? res.items.map(engine.normalizeItem).filter(Boolean) : [];
        redrawAll();
      } catch (e) {
        if (gen === state.loadGen) toast('Çizimler yüklenemedi: ' + (e.message || e));
      }
    }

    async function persistItem(item) {
      if (!state.symbol || !item) return;
      try {
        await api('/api/t/cizim', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ symbol: state.symbol, item }),
        });
      } catch (e) {
        toast('Çizim kaydedilemedi: ' + (e.message || e));
      }
    }

    async function deleteItem(id) {
      const it = state.items.find(x => x.id === id);
      if (!it) return;
      if (it.locked) { toast('Bu çizim kilitli — önce kilidi açın'); return; }
      state.items = state.items.filter(x => x.id !== id);
      if (state.selectedId === id) { state.selectedId = null; state.selectedChart = null; hideProp(); }
      redrawAll();
      if (!state.symbol) return;
      try {
        await api(`/api/t/cizim?symbol=${encodeURIComponent(state.symbol)}&id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      } catch (e) {
        toast('Çizim silinemedi: ' + (e.message || e));
      }
    }

    async function clearUnlocked() {
      if (!state.items.length) return;
      const unlocked = state.items.filter(x => !x.locked);
      if (!unlocked.length) { toast('Kilitli olmayan çizim yok'); return; }
      state.items = state.items.filter(x => x.locked);
      if (state.selectedId && !state.items.some(x => x.id === state.selectedId)) {
        state.selectedId = null; state.selectedChart = null; hideProp();
      }
      redrawAll();
      if (!state.symbol) return;
      try {
        await api(`/api/t/cizim?symbol=${encodeURIComponent(state.symbol)}&all=1`, { method: 'DELETE' });
      } catch (e) {
        toast('Temizlenemedi: ' + (e.message || e));
      }
    }

    // ---------- 1) Taşınabilir Yüzer Araç Kutusu Düğmesi ----------
    const dock = document.createElement('div');
    dock.className = 'drw-dock';
    dock.innerHTML = `
      <span class="drw-grip" data-grip title="Tut ve sayfada istediğin yere taşı">${ICONS.grip}</span>
      <button type="button" class="drw-btn drw-toggle" data-toggle title="Çizim araç kutusunu aç / kapat">
        ${ICONS.pencil}<span>Çizim</span><span class="drw-badge"></span>
      </button>
      <div class="drw-tools">
        <button type="button" class="drw-btn" data-tool="measure" title="% Artış / Düşüş Ölçümü">${ICONS.measure}<span>% Ölçüm</span></button>
        <button type="button" class="drw-btn" data-tool="arrow" title="Yönlü Ok">${ICONS.arrow}<span>Ok</span></button>
        <button type="button" class="drw-btn" data-tool="trend" title="Trend Çizgisi">${ICONS.trend}<span>Trend</span></button>
        <button type="button" class="drw-btn" data-tool="text" title="Metin / Not">${ICONS.text}<span>Metin</span></button>
        <span class="drw-sep"></span>
        <button type="button" class="drw-btn" data-hide title="Tüm çizimleri gizle / göster">${ICONS.eye}</button>
        <button type="button" class="drw-btn danger" data-clear title="Bu coindeki kilitli olmayan çizimleri sil">${ICONS.trash}</button>
      </div>`;
    document.body.appendChild(dock);

    function placeDock(x, y, savePos) {
      const w = dock.offsetWidth || 100, h = dock.offsetHeight || 38;
      const nx = clamp(x, 6, Math.max(6, window.innerWidth - w - 6));
      const ny = clamp(y, 6, Math.max(6, window.innerHeight - h - 6));
      dock.style.left = nx + 'px';
      dock.style.top = ny + 'px';
      if (savePos) store.set('drw.dock', { x: Math.round(nx), y: Math.round(ny) });
    }
    const savedDock = store.get('drw.dock', null);
    placeDock(savedDock && Number.isFinite(savedDock.x) ? savedDock.x : 14, savedDock && Number.isFinite(savedDock.y) ? savedDock.y : 88, false);

    function syncDockUI() {
      dock.classList.toggle('has-tool', !!state.tool);
      for (const b of dock.querySelectorAll('[data-tool]')) {
        b.classList.toggle('on', b.dataset.tool === state.tool);
      }
      const hb = dock.querySelector('[data-hide]');
      hb.innerHTML = state.hidden ? ICONS.eyeOff : ICONS.eye;
      hb.classList.toggle('warn-on', state.hidden);
    }

    function setTool(tool) {
      state.tool = state.tool === tool ? null : tool;
      state.draft = null;
      state.draftChart = null;
      if (state.tool) {
        if (state.hidden) state.hidden = false;
        state.selectedId = null;
        state.selectedChart = null;
        hideProp();
      }
      syncDockUI();
      redrawAll();
    }

    // Araç kutusunu taşıma (hem tutamaçtan hem ana düğmeden sürükleyince)
    let dockDrag = null;
    dock.addEventListener('pointerdown', e => {
      const onGrip = !!e.target.closest('[data-grip]');
      const onToggle = !!e.target.closest('[data-toggle]');
      if (!onGrip && !onToggle) return;
      if (e.button !== 0) return;
      const r = dock.getBoundingClientRect();
      dockDrag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, x: r.left, y: r.top, moved: false, fromToggle: onToggle };
      dock.setPointerCapture(e.pointerId);
    });
    dock.addEventListener('pointermove', e => {
      if (!dockDrag || e.pointerId !== dockDrag.id) return;
      const dx = e.clientX - dockDrag.sx, dy = e.clientY - dockDrag.sy;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) dockDrag.moved = true;
      if (dockDrag.moved) placeDock(dockDrag.x + dx, dockDrag.y + dy, false);
    });
    dock.addEventListener('pointerup', e => {
      if (!dockDrag || e.pointerId !== dockDrag.id) return;
      const d = dockDrag; dockDrag = null;
      if (dock.hasPointerCapture(d.id)) dock.releasePointerCapture(d.id);
      if (d.moved) {
        const r = dock.getBoundingClientRect();
        placeDock(r.left, r.top, true);
      } else if (d.fromToggle) {
        dock.classList.toggle('open');
        const r = dock.getBoundingClientRect();
        placeDock(r.left, r.top, false);
      }
    });

    dock.addEventListener('click', e => {
      const tb = e.target.closest('[data-tool]');
      if (tb) { setTool(tb.dataset.tool); return; }
      if (e.target.closest('[data-hide]')) {
        state.hidden = !state.hidden;
        if (state.hidden) { state.selectedId = null; hideProp(); }
        syncDockUI(); redrawAll(); return;
      }
      if (e.target.closest('[data-clear]')) { clearUnlocked(); return; }
    });

    // ---------- 2) Seçili Çizim Yüzer Özellik Çubuğu (TradingView tarzı) ----------
    const prop = document.createElement('div');
    prop.className = 'drw-prop';
    prop.innerHTML = `
      <span class="drw-grip" data-pgrip title="Çubuğu taşı">${ICONS.grip}</span>
      <button type="button" class="drw-btn has-bar" data-p="color" title="Çizgi rengi">${ICONS.pencil}<span class="drw-swatch-bar" data-bar="color"></span></button>
      <button type="button" class="drw-btn has-bar" data-p="text" title="Metin ve yazı rengi">${ICONS.text}<span class="drw-swatch-bar" data-bar="textColor"></span></button>
      <button type="button" class="drw-btn" data-p="width" title="Çizgi kalınlığı">${ICONS.lineSolid}<span class="drw-wval" data-wval>2px</span></button>
      <button type="button" class="drw-btn" data-p="style" title="Çizgi stili (düz / kesikli / noktalı)" data-sbtn>${ICONS.lineSolid}</button>
      <span class="drw-sep"></span>
      <button type="button" class="drw-btn" data-p="lock" title="Kilitle / kilidi aç" data-lbtn>${ICONS.unlock}</button>
      <button type="button" class="drw-btn danger" data-p="delete" title="Seçili çizimi sil (Delete)" data-dbtn>${ICONS.trash}</button>`;
    document.body.appendChild(prop);

    const pop = document.createElement('div');
    pop.className = 'drw-pop';
    document.body.appendChild(pop);
    let popKind = null;

    function closePop() { pop.classList.remove('open'); pop.innerHTML = ''; popKind = null; }
    function hideProp() { closePop(); prop.classList.remove('open'); state.propPinned = null; }

    function styleIcon(st) {
      return st === 'dashed' ? ICONS.lineDashed : st === 'dotted' ? ICONS.lineDotted : ICONS.lineSolid;
    }

    function syncPropUI() {
      const it = getSelected();
      if (!it || state.hidden) { hideProp(); return; }
      prop.querySelector('[data-bar="color"]').style.background = it.color;
      prop.querySelector('[data-bar="textColor"]').style.background = it.textColor;
      prop.querySelector('[data-wval]').textContent = it.lineWidth + 'px';
      prop.querySelector('[data-sbtn]').innerHTML = styleIcon(it.lineStyle);
      const lb = prop.querySelector('[data-lbtn]');
      lb.innerHTML = it.locked ? ICONS.lock : ICONS.unlock;
      lb.classList.toggle('warn-on', it.locked);
      const db = prop.querySelector('[data-dbtn]');
      db.disabled = it.locked;
      db.title = it.locked ? 'Önce kilidi açın' : 'Seçili çizimi sil (Delete)';
      prop.classList.add('open');
      positionProp();
    }

    function positionProp() {
      const it = getSelected();
      if (!it || !prop.classList.contains('open')) return;
      const w = prop.offsetWidth || 270, h = prop.offsetHeight || 40;
      if (state.propPinned) {
        prop.style.left = clamp(state.propPinned.x, 8, Math.max(8, window.innerWidth - w - 8)) + 'px';
        prop.style.top = clamp(state.propPinned.y, 8, Math.max(8, window.innerHeight - h - 8)) + 'px';
        return;
      }
      const ch = state.selectedChart || getCharts()[0];
      if (!ch || !ch.g) return;
      const rect = ch.cv.getBoundingClientRect();
      const anc = engine.itemAnchorScreen(it, ch.data, getIvMs(ch), ch.g);
      const cx = anc ? rect.left + clamp(anc.x, 30, ch.g.plotW - 30) : rect.left + rect.width / 2;
      const cy = anc ? rect.top + clamp(anc.y, anc.clipTop != null ? anc.clipTop : 12, anc.clipBot != null ? anc.clipBot : ch.g.bot1) : rect.top + 60;
      const lx = clamp(cx - w / 2, 8, Math.max(8, window.innerWidth - w - 8));
      const ty = cy - h - 16 >= 52 ? cy - h - 16 : clamp(cy + 18, 52, window.innerHeight - h - 8);
      prop.style.left = Math.round(lx) + 'px';
      prop.style.top = Math.round(ty) + 'px';
    }

    // Özellik çubuğunu sürükleme
    let propDrag = null;
    prop.addEventListener('pointerdown', e => {
      if (!e.target.closest('[data-pgrip]') || e.button !== 0) return;
      const r = prop.getBoundingClientRect();
      propDrag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, x: r.left, y: r.top };
      prop.setPointerCapture(e.pointerId);
    });
    prop.addEventListener('pointermove', e => {
      if (!propDrag || e.pointerId !== propDrag.id) return;
      state.propPinned = { x: propDrag.x + (e.clientX - propDrag.sx), y: propDrag.y + (e.clientY - propDrag.sy) };
      positionProp();
      closePop();
    });
    prop.addEventListener('pointerup', e => {
      if (!propDrag || e.pointerId !== propDrag.id) return;
      if (prop.hasPointerCapture(propDrag.id)) prop.releasePointerCapture(propDrag.id);
      propDrag = null;
    });

    function openPop(kind, anchorBtn) {
      const it = getSelected();
      if (!it) return;
      if (popKind === kind) { closePop(); return; }
      popKind = kind;
      if (kind === 'color') {
        pop.innerHTML = `<div class="drw-colors">${engine.PALETTE.map(c => `<button type="button" class="drw-col${it.color.toLowerCase() === c ? ' on' : ''}" data-pick-col="${c}" style="background:${c}" title="${c}"></button>`).join('')}</div>`;
      } else if (kind === 'text') {
        pop.innerHTML = `
          <div class="drw-row">
            <input type="text" data-txt-in maxlength="200" placeholder="Etiket / not yazın…">
            <button type="button" class="drw-btn drw-ok" data-txt-ok>Tamam</button>
          </div>
          <div class="drw-colors">${engine.PALETTE.map(c => `<button type="button" class="drw-col${it.textColor.toLowerCase() === c ? ' on' : ''}" data-pick-tcol="${c}" style="background:${c}" title="${c}"></button>`).join('')}</div>`;
        const inp = pop.querySelector('[data-txt-in]');
        inp.value = it.text || '';
        setTimeout(() => { inp.focus(); inp.select(); }, 0);
      } else if (kind === 'width') {
        pop.innerHTML = `<div class="drw-row">${[1, 2, 3, 4].map(w => `<button type="button" class="drw-btn${it.lineWidth === w ? ' on' : ''}" data-pick-w="${w}">${w}px</button>`).join('')}</div>`;
      } else if (kind === 'style') {
        const opts = [['solid', 'Düz', ICONS.lineSolid], ['dashed', 'Kesikli', ICONS.lineDashed], ['dotted', 'Noktalı', ICONS.lineDotted]];
        pop.innerHTML = `<div class="drw-row">${opts.map(([k, lbl, ic]) => `<button type="button" class="drw-btn${it.lineStyle === k ? ' on' : ''}" data-pick-st="${k}" title="${lbl}">${ic}<span>${lbl}</span></button>`).join('')}</div>`;
      }
      pop.classList.add('open');
      const br = (anchorBtn || prop).getBoundingClientRect();
      const pw = pop.offsetWidth || 180, ph = pop.offsetHeight || 50;
      const lx = clamp(br.left, 8, Math.max(8, window.innerWidth - pw - 8));
      const ty = br.bottom + 6 + ph <= window.innerHeight ? br.bottom + 6 : Math.max(8, br.top - ph - 6);
      pop.style.left = Math.round(lx) + 'px';
      pop.style.top = Math.round(ty) + 'px';
    }

    function updateSelected(patch) {
      const it = getSelected();
      if (!it) return;
      Object.assign(it, patch);
      syncPropUI();
      redrawAll();
      persistItem(it);
    }

    prop.addEventListener('click', e => {
      const btn = e.target.closest('[data-p]');
      if (!btn) return;
      const p = btn.dataset.p, it = getSelected();
      if (!it) return;
      if (p === 'lock') { closePop(); updateSelected({ locked: !it.locked }); return; }
      if (p === 'delete') { closePop(); deleteItem(it.id); return; }
      openPop(p, btn);
    });

    pop.addEventListener('click', e => {
      const c = e.target.closest('[data-pick-col]');
      if (c) { updateSelected({ color: c.dataset.pickCol }); closePop(); return; }
      const tc = e.target.closest('[data-pick-tcol]');
      if (tc) { updateSelected({ textColor: tc.dataset.pickTcol }); return; }
      const w = e.target.closest('[data-pick-w]');
      if (w) { updateSelected({ lineWidth: Number(w.dataset.pickW) }); closePop(); return; }
      const st = e.target.closest('[data-pick-st]');
      if (st) { updateSelected({ lineStyle: st.dataset.pickSt }); closePop(); return; }
      if (e.target.closest('[data-txt-ok]')) {
        const inp = pop.querySelector('[data-txt-in]');
        updateSelected({ text: (inp ? inp.value : '').trim().slice(0, 200) });
        closePop();
      }
    });
    pop.addEventListener('keydown', e => {
      if (e.key === 'Enter' && e.target.matches('[data-txt-in]')) {
        e.preventDefault();
        updateSelected({ text: e.target.value.trim().slice(0, 200) });
        closePop();
      } else if (e.key === 'Escape') {
        closePop();
      }
    });

    // ---------- 3) Grafik Etkileşim Köprüsü (fiyat + RSI / SRSI / WT / tüm alt göstergeler) ----------
    function onChartMouseDown(chart, e) {
      if (e.button !== 0 || !chart.g || !chart.data.length) return false;
      const x = e.offsetX, y = e.offsetY;
      if (x < 0 || x >= chart.g.plotW || y < 0 || y > chart.g.plotH) return false;
      closePop();

      // A) Aktif çizim aracı varsa: yeni çizim başlat veya bitir (fiyat veya alt gösterge bölmesi)
      if (state.tool) {
        if (state.draft) {
          // İkinci tık: çizimin başladığı bölme koordinatına sabitle
          const targetChart = state.draftChart || chart;
          const pg = engine.paneGeo(targetChart.g, state.draft.pane);
          if (!pg) return false;
          const cy = clamp(y, pg.clipTop, pg.clipBot);
          const pt = engine.screenToPoint(targetChart.data, getIvMs(targetChart), pg, clamp(x, 0, pg.plotW), cy);
          if (!pt) return false;
          state.draft.points[1] = pt;
          const done = engine.normalizeItem(state.draft);
          state.draft = null;
          state.draftChart = null;
          state.tool = null;
          if (done) {
            state.items.push(done);
            state.selectedId = done.id;
            state.selectedChart = targetChart;
            state.propPinned = null;
            persistItem(done);
          }
          syncDockUI();
          syncPropUI();
          redrawAll();
          return true;
        }
        const pane = engine.paneAtY(chart.g, y);
        if (!pane) return false;
        const pt = engine.screenToPoint(chart.data, getIvMs(chart), chart.g, x, y, pane);
        if (!pt) return false;
        const meta = { pane, iv: pane !== 'price' ? chart.iv : null };
        if (state.tool === 'text') {
          const created = engine.createItem('text', pt, null, { ...meta, text: 'Not' });
          state.items.push(created);
          state.tool = null;
          state.selectedId = created.id;
          state.selectedChart = chart;
          state.propPinned = null;
          syncDockUI();
          syncPropUI();
          redrawAll();
          persistItem(created);
          openPop('text', prop.querySelector('[data-p="text"]'));
          return true;
        }
        state.draft = engine.createItem(state.tool, pt, { ...pt }, meta);
        state.draftChart = chart;
        redrawAll();
        return true;
      }

      // B) Araç kapalıyken mevcut çizime tıklandı mı? (fiyat veya alt göstergeler)
      if (state.hidden) return false;
      const hit = engine.hitTest(state.items, chart.data, getIvMs(chart), chart.g, x, y, state.selectedId, chart.iv);
      if (hit) {
        state.selectedId = hit.item.id;
        state.selectedChart = chart;
        state.propPinned = null;
        syncPropUI();
        redrawAll();
        if (!hit.item.locked) {
          state.editDrag = {
            chart,
            id: hit.item.id,
            part: hit.part,
            index: hit.index,
            startX: e.clientX,
            startY: e.clientY,
            origPts: hit.item.points.map(p => ({ ...p })),
            origScreen: hit.item.points.map(p => engine.pointToScreen(chart.data, getIvMs(chart), chart.g, p, hit.item.pane)),
            moved: false,
          };
        }
        return true;
      }

      // Boş alana tıklandı: seçimi kaldır, normal grafik sürüklemeye izin ver
      if (state.selectedId) {
        state.selectedId = null;
        state.selectedChart = null;
        hideProp();
        redrawAll();
      }
      return false;
    }

    function onChartMouseMove(chart, e) {
      if (state.draft && state.draftChart === chart && chart.g && chart.data.length) {
        const pg = engine.paneGeo(chart.g, state.draft.pane);
        if (!pg) return false;
        const pt = engine.screenToPoint(chart.data, getIvMs(chart), pg, clamp(e.offsetX, 0, pg.plotW), clamp(e.offsetY, pg.clipTop, pg.clipBot));
        if (pt) { state.draft.points[1] = pt; redrawAll(); }
        return true;
      }
      return false;
    }

    function onChartDblClick(chart, e) {
      if (state.tool || state.hidden || !chart.g || !chart.data.length) return false;
      const hit = engine.hitTest(state.items, chart.data, getIvMs(chart), chart.g, e.offsetX, e.offsetY, state.selectedId, chart.iv);
      if (!hit) return false;
      state.selectedId = hit.item.id;
      state.selectedChart = chart;
      state.propPinned = null;
      syncPropUI();
      openPop('text', prop.querySelector('[data-p="text"]'));
      return true;
    }

    function cursorFor(chart, x, y) {
      if (state.tool) return engine.paneAtY(chart.g, y) ? 'crosshair' : '';
      if (state.editDrag) return 'grabbing';
      if (state.hidden || !chart.g) return '';
      const hit = engine.hitTest(state.items, chart.data, getIvMs(chart), chart.g, x, y, state.selectedId, chart.iv);
      if (!hit) return '';
      if (hit.item.locked) return 'pointer';
      return hit.part === 'body' ? 'move' : 'grab';
    }

    window.addEventListener('mousemove', e => {
      const D = state.editDrag;
      if (!D) return;
      const it = state.items.find(x => x.id === D.id);
      const ch = D.chart;
      if (!it || !ch.g || !ch.data.length) return;
      const pg = engine.paneGeo(ch.g, it.pane);
      if (!pg) return;
      const dx = e.clientX - D.startX, dy = e.clientY - D.startY;
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1) D.moved = true;
      const ivMs = getIvMs(ch);
      if (D.part === 'body') {
        it.points = D.origScreen.map((s, idx) => engine.screenToPoint(ch.data, ivMs, pg, s.x + dx, s.y + dy) || D.origPts[idx]);
      } else {
        const s = D.origScreen[D.index];
        const np = engine.screenToPoint(ch.data, ivMs, pg, s.x + dx, clamp(s.y + dy, pg.clipTop, pg.clipBot));
        if (np) it.points[D.index] = np;
      }
      positionProp();
      redrawAll();
    });

    window.addEventListener('mouseup', () => {
      const D = state.editDrag;
      if (!D) return;
      state.editDrag = null;
      if (D.moved) {
        const it = state.items.find(x => x.id === D.id);
        if (it) persistItem(it);
      }
      positionProp();
    });

    window.addEventListener('keydown', e => {
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape') {
        if (popKind) { closePop(); return; }
        if (state.draft) { state.draft = null; state.draftChart = null; redrawAll(); return; }
        if (state.tool) { state.tool = null; syncDockUI(); redrawAll(); return; }
        if (state.selectedId) { state.selectedId = null; state.selectedChart = null; hideProp(); redrawAll(); }
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && state.selectedId) {
        e.preventDefault();
        deleteItem(state.selectedId);
      }
    });

    window.addEventListener('resize', () => {
      const r = dock.getBoundingClientRect();
      placeDock(r.left, r.top, false);
      positionProp();
    });

    function drawChart(chart) {
      if (chart.kind !== 'candle') return;
      engine.drawAll(chart.ctx, state.items, state.draft, chart.data, getIvMs(chart), chart.g, {
        selectedId: state.selectedId,
        hidden: state.hidden,
        chartIv: chart.iv,
      });
      if (state.selectedChart === chart && state.selectedId && !state.propPinned) {
        positionProp();
      }
    }

    syncDockUI();
    return { load, drawChart, onChartMouseDown, onChartMouseMove, onChartDblClick, cursorFor, isBusy: () => !!(state.tool || state.editDrag) };
  }

  globalThis.TerminalDrawingUI = { create };
})();
