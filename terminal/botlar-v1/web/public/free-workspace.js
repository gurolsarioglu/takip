'use strict';
// Botlar Terminal — "Kafana göre" serbest çalışma alanı (yan yana 1–6 pencere, pencere başına bağımsız coin + zaman dilimi).
// Mevcut 4'lü düzene, bot motoruna, çizim/alarm/pozisyon verisine dokunmaz.
(function (root) {
  const MAX_PANES = 6;
  const DEFAULT_TFS = ['5m', '15m', '1h', '4h', '1m', '1d'];

  function cleanSym(v) {
    const s = String(v || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    return s.length >= 2 && s.length <= 24 ? s : '';
  }

  function pickNextTf(usedTfs, validTfs) {
    const valid = Array.isArray(validTfs) && validTfs.length ? validTfs : DEFAULT_TFS;
    const used = new Set(usedTfs || []);
    for (const tf of DEFAULT_TFS) {
      if (valid.includes(tf) && !used.has(tf)) return tf;
    }
    return DEFAULT_TFS[(usedTfs ? usedTfs.length : 0) % DEFAULT_TFS.length];
  }

  function normalizePanes(list, validTfs) {
    const valid = Array.isArray(validTfs) && validTfs.length ? validTfs : DEFAULT_TFS;
    if (!Array.isArray(list)) return [];
    const out = [];
    for (let i = 0; i < list.length && out.length < MAX_PANES; i++) {
      const it = list[i];
      if (!it || typeof it !== 'object') continue;
      const sym = cleanSym(it.sym);
      const tf = valid.includes(it.tf) ? it.tf : (valid.includes(DEFAULT_TFS[out.length % DEFAULT_TFS.length]) ? DEFAULT_TFS[out.length % DEFAULT_TFS.length] : valid[0]);
      out.push({ sym, tf });
    }
    return out;
  }

  function buildCountPreset(existing, count, validTfs) {
    const valid = Array.isArray(validTfs) && validTfs.length ? validTfs : DEFAULT_TFS;
    const n = Math.max(0, Math.min(MAX_PANES, Math.floor(Number(count) || 0)));
    const cur = normalizePanes(existing, valid);
    if (n === 0) return [];
    if (n <= cur.length) return cur.slice(0, n);
    const out = cur.slice();
    while (out.length < n) {
      const tf = pickNextTf(out.map(x => x.tf), valid);
      out.push({ sym: '', tf });
    }
    return out;
  }

  function shortSym(s) {
    const u = String(s || '');
    return u.endsWith('USDT') && u.length > 4 ? u.slice(0, -4) : u;
  }

  function filterSymbols(query, keys, opts) {
    const o = opts || {};
    const limit = o.limit || 14;
    const tick = o.tick || null;
    const list = Array.isArray(o.list) ? o.list : [];
    const arr = Array.isArray(keys) ? keys : [];
    const q = String(query || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    const qq = q.endsWith('USDT') && q.length > 4 ? q.slice(0, -4) : q;
    const volOf = s => (tick && tick[s] && Number.isFinite(tick[s][2]) ? tick[s][2] : -1);
    const byVol = (a, b) => volOf(b) - volOf(a) || a.localeCompare(b);

    if (!qq) {
      const seen = new Set();
      const out = [];
      for (const s of list) {
        if (!seen.has(s) && (!arr.length || arr.includes(s))) { seen.add(s); out.push(s); }
        if (out.length >= limit) return out;
      }
      const rest = arr.filter(s => !seen.has(s)).sort(byVol);
      for (const s of rest) {
        out.push(s);
        if (out.length >= limit) break;
      }
      return out;
    }

    const exact = [], pre = [], inc = [];
    for (const s of arr) {
      const sh = shortSym(s);
      if (sh === qq || s === q) exact.push(s);
      else if (sh.startsWith(qq) || s.startsWith(qq)) pre.push(s);
      else if (s.includes(qq)) inc.push(s);
    }
    pre.sort((a, b) => shortSym(a).length - shortSym(b).length || byVol(a, b));
    inc.sort(byVol);
    return exact.concat(pre, inc).slice(0, limit);
  }

  function create(deps) {
    const {
      rootEl, barEl, emptyEl, gridEl,
      Chart, TFS, TFL, IVMS, store, api, errText, paused, pauseFor,
      esc, short, fmtPct, pcls, periodEnd, needTurev, isN, getState,
      getTfProfiles, tcKeys, pnChartKeys, onOpenPaneMenu,
      onModeChange, onActiveChange, onPanesChange, onLiveTick, onLivePacket,
    } = deps;
    const tfTc = tf => (typeof getTfProfiles === 'function' && getTfProfiles() ? getTfProfiles().getTc(tf) : getState().tc);
    const tfPanes = tf => (typeof getTfProfiles === 'function' && getTfProfiles() ? getTfProfiles().getPanes(tf) : getState().panes);

    let active = store.get('freeMode', false) === true;
    let specs = normalizePanes(store.get('freePanes', []), TFS);
    const panes = [];
    let activeIdx = 0;
    let maxIdx = -1;
    let openDropPane = null;
    let lastNotifiedKey = '';
    let lastPanesSig = '';
    let lastTickNotify = 0;
    const sseMap = new Map(); // sym -> { es, liveAt, liq, big }
    const sigMap = new Map(); // sym -> { items, next, busy }

    function getSymbols() {
      const seen = new Set();
      const out = [];
      for (const p of panes) {
        if (p.sym && !seen.has(p.sym)) { seen.add(p.sym); out.push(p.sym); }
      }
      return out;
    }

    function getActivePane() {
      return panes[activeIdx] || null;
    }

    function getActiveSymbol() {
      const ap = getActivePane();
      return ap && ap.sym ? ap.sym : '';
    }

    function getLivePrice(sym) {
      const target = cleanSym(sym) || getActiveSymbol();
      if (!target) return NaN;
      const ap = getActivePane();
      if (ap && ap.sym === target && ap.ch && ap.ch.data && ap.ch.data.length) {
        return ap.ch.data[ap.ch.data.length - 1][4];
      }
      for (const p of panes) {
        if (p.sym === target && p.ch && p.ch.data && p.ch.data.length) {
          return p.ch.data[p.ch.data.length - 1][4];
        }
      }
      return NaN;
    }

    function notifyActive(force) {
      if (!active) return;
      const ap = getActivePane();
      const sym = ap && ap.sym ? ap.sym : '';
      const key = `${activeIdx}|${sym}|${ap ? ap.tf : ''}`;
      if (!force && key === lastNotifiedKey) return;
      lastNotifiedKey = key;
      if (typeof onActiveChange === 'function') onActiveChange(sym, ap);
    }

    function notifyPanes(force) {
      if (!active) return;
      const syms = getSymbols();
      const sig = syms.join(',');
      if (!force && sig === lastPanesSig) return;
      lastPanesSig = sig;
      if (typeof onPanesChange === 'function') onPanesChange(syms, panes.slice());
    }

    function emitLiveTick() {
      if (!active || typeof onLiveTick !== 'function') return;
      const now = Date.now();
      if (now - lastTickNotify < 250) return;
      lastTickNotify = now;
      onLiveTick();
    }

    function saveSpecs() {
      specs = panes.map(p => ({ sym: p.sym, tf: p.tf }));
      store.set('freePanes', specs);
    }

    function allKeys() {
      const S = getState();
      if (S.uni && S.uni.rows) return Object.keys(S.uni.rows);
      if (S.tick) return Object.keys(S.tick);
      return Array.isArray(S.list) ? S.list.slice() : [];
    }

    function filterSigs(sym) {
      const S = getState();
      if (!S.sigOn || !sym) return [];
      const rec = sigMap.get(sym);
      if (!rec || !rec.items.length) return [];
      const lim = Date.now() - 48 * 3600e3;
      return rec.items
        .filter(m => (m.first || m.t) >= lim && (S.sigM1 || (m.bot !== 'm1' && m.bot !== 'm1-premium')))
        .map(m => ({ t: m.first || m.t, dir: m.dir, bot: m.bot, name: S.bots[m.bot] || m.bot, strategy: m.strategy, n: m.n }));
    }

    function applySigsFor(sym) {
      const a = filterSigs(sym);
      for (const p of panes) {
        if (p.sym === sym) { p.ch.signals = a; p.ch.requestDraw(); }
      }
    }

    async function loadSigsFor(sym) {
      if (!sym) return;
      let rec = sigMap.get(sym);
      if (!rec) sigMap.set(sym, rec = { items: [], next: 0, busy: false });
      if (rec.busy) return;
      rec.busy = true;
      rec.next = Date.now() + 30e3;
      try {
        const r = await api(`/api/messages?bot=all&sym=${encodeURIComponent(sym)}&limit=500`);
        rec.items = (r && r.items) || [];
        applySigsFor(sym);
      } catch (e) { }
      finally { rec.busy = false; }
    }

    function closeAllSse() {
      for (const ent of sseMap.values()) {
        try { ent.es.close(); } catch (e) { }
      }
      sseMap.clear();
      updateLiveDots();
    }

    function updateLiveDots() {
      const now = Date.now();
      for (const p of panes) {
        const ent = p.sym ? sseMap.get(p.sym) : null;
        const on = !!(ent && now - ent.liveAt < 10e3);
        if (p.dotEl) {
          p.dotEl.classList.toggle('on', on);
          p.dotEl.title = !p.sym ? 'Coin seçilmedi' : on ? `${p.sym} canlı akış` : `${p.sym} 5 sn yoklama`;
        }
      }
    }

    function reconcileSse() {
      const want = new Set();
      if (active && !document.hidden && typeof EventSource !== 'undefined') {
        for (const p of panes) if (p.sym) want.add(p.sym);
      }
      for (const [sym, ent] of sseMap.entries()) {
        if (!want.has(sym)) {
          try { ent.es.close(); } catch (e) { }
          sseMap.delete(sym);
        }
      }
      for (const sym of want) {
        if (sseMap.has(sym)) continue;
        const es = new EventSource(`/api/t/canli?symbol=${encodeURIComponent(sym)}`);
        const ent = { es, liveAt: 0, liq: [], big: [] };
        sseMap.set(sym, ent);
        for (const p of panes) {
          if (p.sym === sym) { p.ch.flowLiq = ent.liq; p.ch.flowBig = ent.big; }
        }
        es.onmessage = e => {
          if (sseMap.get(sym) !== ent) return;
          let k; try { k = JSON.parse(e.data); } catch { return; }
          if (!k || k.s !== sym) return;
          if (k.typ === 'm') {
            if (k.r != null) {
              for (const p of panes) if (p.sym === sym) { p.ch.predFr = k.r; if (p.ch.panes && p.ch.panes.fr) p.ch.requestDraw(); }
            }
            if (typeof onLivePacket === 'function') onLivePacket(sym, k);
            return;
          }
          if (k.typ === 't') {
            if (typeof onLivePacket === 'function') onLivePacket(sym, k);
            return;
          }
          if (k.typ === 'l') {
            const tn = Date.now();
            ent.liq.push([k.T, k.k, k.usd]);
            while (ent.liq.length && ent.liq[0][0] < tn - 3600e3) ent.liq.shift();
            for (const p of panes) if (p.sym === sym && p.ch.tc && p.ch.tc.liq) p.ch.requestDraw();
            return;
          }
          const tn = Date.now();
          if (k.big) {
            for (const b of k.big) ent.big.push(b);
            while (ent.big.length && ent.big[0][0] < tn - 15 * 60e3) ent.big.shift();
          }
          const was = ent.liveAt;
          ent.liveAt = tn;
          for (const p of panes) {
            if (p.sym !== sym || !p.loaded || !p.ch.data.length) continue;
            const d = p.ch.data, last = d[d.length - 1];
            if (k.T < last[0]) continue;
            const end = periodEnd(last[0], p.tf);
            if (k.T >= end) {
              const t0 = p.tf === '1M' ? end : last[0] + Math.floor((k.T - last[0]) / IVMS[p.tf]) * IVMS[p.tf];
              const o = last[4];
              p.ch.merge([[t0, o, Math.max(o, k.h), Math.min(o, k.l), k.c, k.q, k.qb || 0]]);
              p.next = Math.min(p.next, tn + 1500);
              continue;
            }
            last[4] = k.c;
            if (k.h > last[2]) last[2] = k.h;
            if (k.l < last[3]) last[3] = k.l;
            last[5] = (last[5] || 0) + k.q;
            if (isN(last[6])) last[6] += k.qb || 0;
            p.ch.touchLast();
          }
          emitLiveTick();
          if (typeof onLivePacket === 'function') onLivePacket(sym, k);
          if (!was) {
            for (const p of panes) if (p.sym === sym) p.next = Math.max(p.next, tn + 15e3);
            updateLiveDots();
          }
        };
        es.onerror = () => {
          if (sseMap.get(sym) === ent) { ent.liveAt = 0; updateLiveDots(); }
        };
      }
      updateLiveDots();
    }

    async function paneFull(p) {
      if (!p.sym) return;
      const pg = ++p.gen, sym = p.sym, tf = p.tf;
      p.busy = true; p.oldBusy = false; p.oldDone = false; p.ch.loadingOld = false;
      p.next = Date.now() + 5000;
      if (paused()) { p.ch.msg = 'Binance sınırı nedeniyle bekleniyor…'; p.ch.requestDraw(); }
      try {
        const rows = await api(`/api/t/klines?symbol=${encodeURIComponent(sym)}&interval=${tf}&limit=500`);
        if (pg !== p.gen || p.destroyed) return;
        p.ch.err = '';
        p.ch.msg = rows.length ? '' : 'Bu coin için veri yok';
        p.ch.setData(rows);
        p.loaded = rows.length > 0;
        p.oldDone = p.ch.oldDone = rows.length < 500;
        if (p.loaded) emitLiveTick();
      } catch (e) {
        if (pg !== p.gen || p.destroyed) return;
        p.ch.err = errText(e);
        p.ch.requestDraw();
      } finally {
        if (pg === p.gen) p.busy = false;
      }
    }

    async function paneLive(p) {
      if (!p.sym) return;
      const pg = p.gen, sym = p.sym, tf = p.tf;
      p.busy = true;
      try {
        const rows = await api(`/api/t/klines?symbol=${encodeURIComponent(sym)}&interval=${tf}&limit=3`);
        if (pg !== p.gen || p.destroyed) return;
        p.ch.err = '';
        p.ch.merge(rows);
      } catch (e) {
        if (pg !== p.gen || p.destroyed) return;
        p.ch.err = errText(e);
        p.ch.requestDraw();
      } finally {
        if (pg === p.gen) p.busy = false;
      }
    }

    async function paneOld(p) {
      if (!p.sym || p.oldBusy || p.oldDone || !p.loaded || paused() || p.ch.data.length >= 20000) return;
      const pg = p.gen, sym = p.sym, tf = p.tf, first = p.ch.data[0][0];
      p.oldBusy = true; p.ch.loadingOld = true; p.ch.requestDraw();
      try {
        const rows = await api(`/api/t/klines?symbol=${encodeURIComponent(sym)}&interval=${tf}&limit=500&end=${first - 1}`);
        if (pg !== p.gen || p.destroyed) return;
        const k = p.ch.prepend(rows);
        if (!k || rows.length < 500) p.oldDone = p.ch.oldDone = true;
        if (k) p.tnext = 0;
      } catch (e) {
        if (pg !== p.gen || p.destroyed) return;
        p.ch.err = errText(e);
      } finally {
        if (pg === p.gen) { p.oldBusy = false; p.ch.loadingOld = false; p.ch.requestDraw(); }
      }
    }

    async function paneTurev(p) {
      if (!p.sym || !p.loaded || p.tbusy) return;
      const pg = p.gen, sym = p.sym, tf = p.tf, from = p.ch.data[0][0];
      p.tbusy = true; p.tnext = Date.now() + 300e3;
      try {
        const r = await api(`/api/t/turev?symbol=${encodeURIComponent(sym)}&tf=${tf}&from=${from}`);
        if (pg !== p.gen || p.destroyed) return;
        if (r.retryAfter) pauseFor(r.retryAfter);
        p.ch.ext = { ls: r.ls, oi: r.oi, fr: r.fr, lsStep: r.lsStep, oiStep: r.oiStep, frIv: r.frIv, from };
        p.ch.requestDraw();
      } catch (e) {
        if (pg === p.gen && !p.destroyed) p.tnext = Date.now() + (e.retryAfter ? e.retryAfter * 1000 : 60e3);
      } finally {
        if (pg === p.gen) p.tbusy = false;
      }
    }

    function closeDrop(p) {
      const target = p || openDropPane;
      if (!target) return;
      target.dropEl.classList.remove('open');
      target.dropItems = [];
      target.dropSel = 0;
      if (target.symInput && document.activeElement !== target.symInput) {
        target.symInput.value = target.sym ? short(target.sym) : '';
      }
      if (openDropPane === target) openDropPane = null;
    }

    function renderDrop(p, q) {
      const S = getState();
      const keys = allKeys();
      const matches = filterSymbols(q, keys, { tick: S.tick, list: S.list, limit: 14 });
      p.dropItems = matches;
      p.dropSel = 0;
      if (!matches.length) {
        const cleaned = cleanSym(q);
        const guess = cleaned ? (cleaned.endsWith('USDT') ? cleaned : cleaned + 'USDT') : '';
        p.dropEl.innerHTML = `<div class="fp-nt">${guess ? `Enter ile ${esc(guess)} dene` : 'Coin listesi yükleniyor…'}</div>`;
      } else {
        const T = S.tick || {};
        p.dropEl.innerHTML = matches.map((s, idx) => {
          const t = T[s];
          const chg = t && isN(t[1]) ? `<small class="${pcls(t[1])}">${fmtPct(t[1], 1)}</small>` : '<small>—</small>';
          return `<div class="fp-opt${idx === 0 ? ' on' : ''}${s === p.sym ? ' cur' : ''}" data-s="${esc(s)}" data-idx="${idx}"><b>${esc(short(s))}</b>${chg}</div>`;
        }).join('');
      }
      if (openDropPane && openDropPane !== p) closeDrop(openDropPane);
      const rect = p.symInput.getBoundingClientRect();
      const flipRight = rect.left + 176 > window.innerWidth - 8;
      p.dropEl.style.left = flipRight ? 'auto' : '0';
      p.dropEl.style.right = flipRight ? '0' : 'auto';
      p.dropEl.classList.add('open');
      openDropPane = p;
    }

    function setActivePane(idx) {
      if (!panes.length) { activeIdx = 0; renderBar(); notifyActive(); return; }
      activeIdx = Math.max(0, Math.min(panes.length - 1, idx));
      for (const p of panes) p.el.classList.toggle('fp-active', p.i === activeIdx);
      renderBar();
      notifyActive();
    }

    function applyGridLayout() {
      const count = panes.length;
      const empty = count === 0;
      if (emptyEl) emptyEl.style.display = empty ? '' : 'none';
      if (gridEl) {
        gridEl.style.display = empty ? 'none' : '';
        gridEl.style.setProperty('--free-cols', String(Math.max(1, count)));
        gridEl.classList.toggle('max', maxIdx >= 0);
      }
      panes.forEach((p, idx) => {
        p.i = idx;
        p.el.dataset.i = idx;
        const isMax = maxIdx === idx;
        p.el.classList.toggle('max', isMax);
        p.el.classList.toggle('fp-active', idx === activeIdx);
        if (p.idEl) p.idEl.textContent = '#' + (idx + 1);
        if (p.maxBtn) p.maxBtn.setAttribute('aria-pressed', String(isMax));
      });
      renderBar();
      requestResizeAll();
    }

    function toggleMax(idx) {
      if (idx < 0 || idx >= panes.length) return;
      maxIdx = maxIdx === idx ? -1 : idx;
      applyGridLayout();
    }

    function resetPaneData(p) {
      p.gen++;
      p.loaded = false;
      p.busy = false;
      p.tbusy = false;
      p.oldBusy = false;
      p.oldDone = p.ch.oldDone = false;
      p.ch.loadingOld = false;
      p.next = 0;
      p.tnext = 0;
      p.ch.ext = null;
      p.ch.predFr = null;
      p.ch.err = '';
      p.ch.iv = p.tf;
      if (p.sym) {
        const ent = sseMap.get(p.sym);
        p.ch.flowLiq = ent ? ent.liq : [];
        p.ch.flowBig = ent ? ent.big : [];
        p.ch.signals = filterSigs(p.sym);
        p.ch.msg = 'Yükleniyor…';
      } else {
        p.ch.flowLiq = [];
        p.ch.flowBig = [];
        p.ch.signals = [];
        p.ch.msg = 'Coin seçin (yukarıdan ara, izleme listesi veya bot sinyallerinden tıkla)';
      }
      p.ch.setData([]);
    }

    function setPaneSym(p, sym) {
      sym = cleanSym(sym);
      if (sym && !sym.endsWith('USDT') && !sym.endsWith('USDC')) {
        const keys = allKeys();
        if (keys.includes(sym + 'USDT')) sym = sym + 'USDT';
        else if (!keys.includes(sym)) sym = sym + 'USDT';
      }
      closeDrop(p);
      p.sym = sym;
      if (p.ch) p.ch.sym = sym;
      p.symInput.value = sym ? short(sym) : '';
      p.symInput.title = sym || 'Coin seçmek için tıkla veya yaz';
      saveSpecs();
      resetPaneData(p);
      reconcileSse();
      renderBar();
      notifyPanes(true);
      notifyActive(true);
      if (sym && active) {
        paneFull(p);
        if (getState().sigOn) loadSigsFor(sym);
      }
    }

    function updatePaneBadge(p) {
      const prof = typeof getTfProfiles === 'function' ? getTfProfiles() : null;
      if (!prof || !p) return;
      if (p.kBtn && Array.isArray(tcKeys)) {
        const kc = prof.countLayers(p.tf, tcKeys);
        p.kBtn.innerHTML = `K<b>${kc}</b>`;
        p.kBtn.classList.toggle('on', kc > 0);
        p.kBtn.title = `${TFL[p.tf]} katmanları (${kc}/${tcKeys.length}) · tıkla düzenle`;
      }
      if (p.gBtn && Array.isArray(pnChartKeys)) {
        const gc = prof.countPanes(p.tf, pnChartKeys);
        p.gBtn.innerHTML = `G<b>${gc}</b>`;
        p.gBtn.classList.toggle('on', gc > 0);
        p.gBtn.title = `${TFL[p.tf]} göstergeleri (${gc}) · tıkla düzenle`;
      }
    }

    function setPaneTf(p, tf) {
      if (!TFS.includes(tf) || p.tf === tf) return;
      p.tf = tf;
      p.selEl.value = tf;
      p.ch.tc = tfTc(tf);
      p.ch.panes = tfPanes(tf);
      saveSpecs();
      resetPaneData(p);
      applyHeaderVis();
      updatePaneBadge(p);
      renderBar();
      if (p.sym && active) paneFull(p);
    }

    function createPaneInstance(spec, idx) {
      const el = document.createElement('div');
      el.className = 'pane fp-pane';
      el.dataset.i = idx;
      el.innerHTML =
        `<div class="ph" title="Çift tık: bu grafiği büyüt / geri al">` +
          `<span class="pane-id fp-id" aria-hidden="true">#${idx + 1}</span>` +
          `<span class="fp-dot" title="Canlı akış durumu"></span>` +
          `<div class="fp-sym">` +
            `<input type="text" class="fp-inp" value="${esc(spec.sym ? short(spec.sym) : '')}" placeholder="Coin seç…" autocomplete="off" spellcheck="false" aria-label="Pencere ${idx + 1} coin seçimi" title="${esc(spec.sym || 'Coin seçmek için tıkla veya yaz')}">` +
            `<div class="fp-drop" role="listbox"></div>` +
          `</div>` +
          `<select class="fp-tf" aria-label="Pencere ${idx + 1} zaman dilimi">${TFS.map(t => `<option value="${t}">${TFL[t]}</option>`).join('')}</select>` +
          `<span class="info"></span>` +
          `<button type="button" class="pane-cfg pane-k" data-pk="1" aria-label="Pencere ${idx + 1} katmanları" title="Bu zaman diliminin katmanları">K<b>0</b></button>` +
          `<button type="button" class="pane-cfg pane-g" data-pg="1" aria-label="Pencere ${idx + 1} göstergeleri" title="Bu zaman diliminin göstergeleri">G<b>0</b></button>` +
          `<button type="button" class="chart-max" aria-label="Pencere ${idx + 1} büyütme" aria-pressed="false" title="Büyüt / geri al">⛶</button>` +
          `<button type="button" class="fp-close" aria-label="Pencere ${idx + 1} kapat" title="Bu pencereyi kaldır">×</button>` +
        `</div>` +
        `<div class="cv"><canvas role="img" aria-label="Serbest grafik ${idx + 1}"></canvas></div>`;

      gridEl.appendChild(el);
      const p = {
        i: idx,
        sym: spec.sym || '',
        tf: spec.tf || DEFAULT_TFS[idx % DEFAULT_TFS.length],
        el,
        idEl: el.querySelector('.fp-id'),
        dotEl: el.querySelector('.fp-dot'),
        symInput: el.querySelector('.fp-inp'),
        dropEl: el.querySelector('.fp-drop'),
        selEl: el.querySelector('.fp-tf'),
        kBtn: el.querySelector('[data-pk]'),
        gBtn: el.querySelector('[data-pg]'),
        maxBtn: el.querySelector('.chart-max'),
        closeBtn: el.querySelector('.fp-close'),
        dropItems: [],
        dropSel: 0,
        gen: 0,
        busy: false,
        loaded: false,
        next: 0,
        oldBusy: false,
        oldDone: false,
        tbusy: false,
        tnext: 0,
        destroyed: false,
      };
      p.selEl.value = p.tf;
      p.ch = new Chart(el.querySelector('.cv'), {
        kind: 'candle',
        iv: p.tf,
        free: true,
        infoEl: el.querySelector('.info'),
        onView: ch => { if (ch.g && ch.view.r - ch.view.w < 40) paneOld(p); },
      });
      p.ch.sym = p.sym;
      p.ch.panes = tfPanes(p.tf);
      p.ch.tc = tfTc(p.tf);
      p.ch.flowLiq = [];
      p.ch.flowBig = [];
      p.ch.msg = p.sym ? 'Yükleniyor…' : 'Coin seçin (yukarıdan ara, izleme listesi veya bot sinyallerinden tıkla)';
      updatePaneBadge(p);

      // Capture aşamasında yakala: çizim/alarm tıklamalarından ÖNCE bu pencere aktif olsun
      el.addEventListener('mousedown', () => setActivePane(p.i), true);
      el.querySelector('.ph').addEventListener('dblclick', e => {
        if (!e.target.closest('button, select, input, .fp-sym')) toggleMax(p.i);
      });
      p.selEl.onchange = () => { setActivePane(p.i); setPaneTf(p, p.selEl.value); };
      p.kBtn.onclick = e => { e.stopPropagation(); setActivePane(p.i); if (typeof onOpenPaneMenu === 'function') onOpenPaneMenu('tc', p.tf, p.kBtn); };
      p.gBtn.onclick = e => { e.stopPropagation(); setActivePane(p.i); if (typeof onOpenPaneMenu === 'function') onOpenPaneMenu('pn', p.tf, p.gBtn); };
      p.maxBtn.onclick = () => { setActivePane(p.i); toggleMax(p.i); };
      p.closeBtn.onclick = e => { e.stopPropagation(); removePane(p.i); };

      p.symInput.addEventListener('focus', () => {
        setActivePane(p.i);
        p.symInput.select();
        renderDrop(p, '');
      });
      p.symInput.addEventListener('input', () => renderDrop(p, p.symInput.value));
      p.symInput.addEventListener('blur', () => setTimeout(() => closeDrop(p), 160));
      p.symInput.addEventListener('keydown', e => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          if (!p.dropItems.length) return;
          e.preventDefault();
          p.dropSel = (p.dropSel + (e.key === 'ArrowDown' ? 1 : -1) + p.dropItems.length) % p.dropItems.length;
          p.dropEl.querySelectorAll('.fp-opt').forEach(d => d.classList.toggle('on', Number(d.dataset.idx) === p.dropSel));
          p.dropEl.querySelector('.fp-opt.on')?.scrollIntoView({ block: 'nearest' });
        } else if (e.key === 'Enter') {
          e.preventDefault();
          const picked = p.dropItems[p.dropSel] || cleanSym(p.symInput.value);
          if (picked) setPaneSym(p, picked);
          p.symInput.blur();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          p.symInput.value = p.sym ? short(p.sym) : '';
          closeDrop(p);
          p.symInput.blur();
        }
      });
      p.dropEl.addEventListener('mousedown', e => {
        const opt = e.target.closest('.fp-opt[data-s]');
        if (!opt) return;
        e.preventDefault();
        setPaneSym(p, opt.dataset.s);
        p.symInput.blur();
      });

      return p;
    }

    function destroyPaneInstance(p) {
      if (!p || p.destroyed) return;
      p.destroyed = true;
      p.gen++;
      if (openDropPane === p) openDropPane = null;
      if (p.ch && typeof p.ch.destroy === 'function') p.ch.destroy();
      p.el.remove();
    }

    function syncPanesFromSpecs() {
      while (panes.length > specs.length) {
        const old = panes.pop();
        destroyPaneInstance(old);
      }
      for (let i = 0; i < specs.length; i++) {
        if (!panes[i]) {
          const p = createPaneInstance(specs[i], i);
          panes.push(p);
          if (p.sym && active) {
            paneFull(p);
            if (getState().sigOn) loadSigsFor(p.sym);
          }
        }
      }
      if (maxIdx >= panes.length) maxIdx = -1;
      if (activeIdx >= panes.length) activeIdx = Math.max(0, panes.length - 1);
      applyGridLayout();
      reconcileSse();
      notifyPanes(true);
      notifyActive(true);
    }

    function setCount(n) {
      const target = buildCountPreset(panes.map(p => ({ sym: p.sym, tf: p.tf })), n, TFS);
      const prevLen = panes.length;
      specs = target;
      store.set('freePanes', specs);
      maxIdx = -1;
      syncPanesFromSpecs();
      if (target.length > prevLen) {
        setActivePane(prevLen);
        if (target.length - prevLen === 1) panes[prevLen]?.symInput?.focus();
      }
    }

    function addPane(sym) {
      if (panes.length >= MAX_PANES) return false;
      const tf = pickNextTf(panes.map(p => p.tf), TFS);
      const nextSym = cleanSym(sym);
      specs = panes.map(p => ({ sym: p.sym, tf: p.tf })).concat([{ sym: nextSym, tf }]);
      store.set('freePanes', specs);
      maxIdx = -1;
      syncPanesFromSpecs();
      const idx = panes.length - 1;
      setActivePane(idx);
      if (!nextSym) panes[idx]?.symInput?.focus();
      return true;
    }

    function removePane(idx) {
      if (idx < 0 || idx >= panes.length) return;
      const [removed] = panes.splice(idx, 1);
      destroyPaneInstance(removed);
      if (maxIdx === idx) maxIdx = -1;
      else if (maxIdx > idx) maxIdx--;
      if (activeIdx >= panes.length) activeIdx = Math.max(0, panes.length - 1);
      saveSpecs();
      applyGridLayout();
      reconcileSse();
      notifyPanes(true);
      notifyActive(true);
    }

    function clearAll() {
      while (panes.length) destroyPaneInstance(panes.pop());
      specs = [];
      maxIdx = -1;
      activeIdx = 0;
      store.set('freePanes', []);
      closeAllSse();
      applyGridLayout();
      notifyPanes(true);
      notifyActive(true);
    }

    function assignSymbolToActive(sym) {
      sym = cleanSym(sym);
      if (!sym) return;
      if (!panes.length) {
        addPane(sym);
        return;
      }
      const target = panes[activeIdx] || panes[0];
      setPaneSym(target, sym);
    }

    function focusOrAssignSymbol(sym) {
      sym = cleanSym(sym);
      if (!sym) return;
      const existingIdx = panes.findIndex(p => p.sym === sym);
      if (existingIdx >= 0) {
        setActivePane(existingIdx);
        return;
      }
      assignSymbolToActive(sym);
    }

    function renderBar() {
      if (!barEl) return;
      const cnt = panes.length;
      const ap = panes[activeIdx];
      const hint = !cnt
        ? 'Boş alan — yan yana pencere sayısını seç veya + Pencere'
        : `Aktif: #${activeIdx + 1} (${ap && ap.sym ? short(ap.sym) : 'coin seçilmedi'} · ${ap ? TFL[ap.tf] : ''}) · Bot sinyalleri veya izleme listesinden tıkla`;
      const pills = [1, 2, 3, 4, 5, 6].map(n =>
        `<button type="button" class="fp-cnt${cnt === n ? ' on' : ''}" data-fcnt="${n}" aria-pressed="${cnt === n}" title="Yan yana ${n} pencere">${n}</button>`
      ).join('');
      barEl.innerHTML =
        `<span class="fp-lbl">Yan yana:</span>` +
        `<div class="fp-cnts" role="group" aria-label="Yan yana pencere sayısı">${pills}</div>` +
        `<button type="button" class="fp-add" id="fpAdd" ${cnt >= MAX_PANES ? 'disabled' : ''} title="Yeni boş pencere ekle (en fazla ${MAX_PANES})">+ Pencere</button>` +
        `<span class="fp-hint">${esc(hint)}</span>` +
        `<button type="button" class="fp-clr" id="fpClr" ${cnt === 0 ? 'disabled' : ''} title="Tüm pencereleri kapat ve boş ekrana dön">Temizle</button>`;
    }

    function renderEmpty() {
      if (!emptyEl) return;
      emptyEl.innerHTML =
        `<div class="fp-empty-card">` +
          `<h3>Kafana göre çalışma alanı</h3>` +
          `<p>Yan yana 1 ila ${MAX_PANES} pencere aç, her pencerede istediğin coini ve zaman dilimini ayrı takip et.</p>` +
          `<div class="fp-quick">` +
            [1, 2, 3, 4, 5, 6].map(n => `<button type="button" class="fp-qbtn" data-fcnt="${n}"><b>${n}</b><span>${n === 1 ? 'Pencere' : 'Yan yana'}</span></button>`).join('') +
          `</div>` +
          `<div class="fp-ex">Örnek: 2 pencerede <b>HOME</b> (farklı zaman dilimleri), 1 pencerede <b>BTC</b>.</div>` +
        `</div>`;
    }

    function applyHeaderVis() {
      if (!gridEl) return;
      gridEl.classList.remove('hide-hdr');
      let changed = false;
      for (const p of panes) {
        const pn = tfPanes(p.tf);
        const hideHdr = pn.hdr === false;
        if (p.el.classList.contains('hide-hdr') !== hideHdr) {
          p.el.classList.toggle('hide-hdr', hideHdr);
          changed = true;
        }
      }
      if (changed) requestResizeAll();
    }

    function requestResizeAll() {
      for (const p of panes) if (p.ch) p.ch.requestResize();
    }

    function syncBadges() {
      for (const p of panes) updatePaneBadge(p);
    }

    function syncOverlays() {
      for (const p of panes) {
        p.ch.tc = tfTc(p.tf);
        updatePaneBadge(p);
        p.ch.requestDraw();
      }
    }

    function syncPanes() {
      applyHeaderVis();
      for (const p of panes) {
        p.ch.panes = tfPanes(p.tf);
        updatePaneBadge(p);
        if (needTurev(p) && !p.ch.ext && !p.tbusy) p.tnext = 0;
        p.ch.requestDraw();
      }
    }

    function syncSignals() {
      const syms = new Set();
      for (const p of panes) if (p.sym) syms.add(p.sym);
      for (const sym of syms) {
        applySigsFor(sym);
        if (active && getState().sigOn) {
          const rec = sigMap.get(sym);
          if (!rec || !rec.items.length) loadSigsFor(sym);
        }
      }
    }

    function setActive(on, opts) {
      const next = !!on;
      const changed = next !== active;
      active = next;
      if (!opts || opts.save !== false) store.set('freeMode', active);
      if (rootEl) rootEl.style.display = active ? '' : 'none';
      if (active) {
        if (panes.length !== specs.length) syncPanesFromSpecs();
        else { applyGridLayout(); reconcileSse(); }
        applyHeaderVis();
        for (const p of panes) {
          if (p.sym && !p.loaded && !p.busy) paneFull(p);
        }
        syncSignals();
        requestResizeAll();
        notifyPanes(true);
        notifyActive(true);
      } else {
        closeAllSse();
        closeDrop();
        lastNotifiedKey = '';
        lastPanesSig = '';
      }
      if (changed || (opts && opts.forceNotify)) {
        if (typeof onModeChange === 'function') onModeChange(active);
      }
    }

    function tick() {
      if (!active || document.hidden) return;
      const now = Date.now(), pz = paused(), S = getState();
      updateLiveDots();
      const sigSyms = new Set();
      for (const p of panes) {
        if (p.loaded && p.ch) p.ch.requestDraw();
        if (!p.sym) continue;
        if (S.sigOn) sigSyms.add(p.sym);
        if (pz) {
          if (!p.loaded && !p.busy) { p.ch.msg = 'Binance sınırı nedeniyle bekleniyor…'; p.ch.requestDraw(); }
          continue;
        }
        if (p.loaded && needTurev(p) && now >= p.tnext && !p.tbusy) paneTurev(p);
        if (p.busy || now < p.next) continue;
        const ent = sseMap.get(p.sym);
        const live = ent && now - ent.liveAt < 10e3;
        p.next = now + (live ? 15000 : 5000);
        if (p.loaded) paneLive(p);
        else paneFull(p);
      }
      for (const sym of sigSyms) {
        const rec = sigMap.get(sym);
        if (!rec || (now >= rec.next && !rec.busy)) loadSigsFor(sym);
      }
    }

    function onVisibilityChange(hidden) {
      if (!active) return;
      if (hidden) {
        closeAllSse();
      } else {
        for (const p of panes) p.next = 0;
        reconcileSse();
        tick();
      }
    }

    function handleKey(key) {
      if (!active || !panes.length) return false;
      const n = Number(key);
      if (n >= 1 && n <= panes.length) {
        toggleMax(n - 1);
        return true;
      }
      return false;
    }

    // Event bindings
    renderEmpty();
    barEl?.addEventListener('click', e => {
      const cntBtn = e.target.closest('[data-fcnt]');
      if (cntBtn) { setCount(Number(cntBtn.dataset.fcnt)); return; }
      if (e.target.closest('#fpAdd')) { addPane(''); return; }
      if (e.target.closest('#fpClr')) { clearAll(); return; }
    });
    emptyEl?.addEventListener('click', e => {
      const cntBtn = e.target.closest('[data-fcnt]');
      if (cntBtn) setCount(Number(cntBtn.dataset.fcnt));
    });
    document.addEventListener('click', e => {
      if (openDropPane && !e.target.closest('.fp-sym')) closeDrop();
    });

    // Initial state mount
    setActive(active, { save: false, forceNotify: true });

    return {
      isActive: () => active,
      setActive,
      setActivePane,
      setCount,
      addPane,
      removePane,
      clearAll,
      assignSymbolToActive,
      focusOrAssignSymbol,
      tick,
      syncOverlays,
      syncPanes,
      syncBadges,
      syncSignals,
      applyHeaderVis,
      onVisibilityChange,
      requestResizeAll,
      handleKey,
      getActiveIndex: () => activeIdx,
      getActivePane,
      getActiveSymbol,
      getActiveChart: () => (panes[activeIdx] && panes[activeIdx].ch) || null,
      getCharts: () => panes.map(p => p.ch),
      getSymbols,
      getLivePrice,
      getPanes: () => panes.slice(),
    };
  }

  const apiObj = { MAX_PANES, DEFAULT_TFS, cleanSym, normalizePanes, buildCountPreset, filterSymbols, create };
  if (typeof module !== 'undefined' && module.exports) module.exports = apiObj;
  if (root) root.TerminalFreeWorkspace = apiObj;
})(typeof globalThis !== 'undefined' ? globalThis : this);
