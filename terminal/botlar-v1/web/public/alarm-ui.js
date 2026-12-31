'use strict';
// Botlar Terminal — taşınabilir çan düğmesi, 3x 1sn aralıklı alarm sesi ve alarm yönetim paneli.
// Fiyat + alt göstergeler (RSI / SRSI / WT / CVD) için PostgreSQL (/api/t/alarm) ile çalışır.
(function () {
  const ICONS = {
    grip: '<svg viewBox="0 0 12 20"><circle cx="4" cy="5" r="1.2" fill="currentColor" stroke="none"/><circle cx="8" cy="5" r="1.2" fill="currentColor" stroke="none"/><circle cx="4" cy="10" r="1.2" fill="currentColor" stroke="none"/><circle cx="8" cy="10" r="1.2" fill="currentColor" stroke="none"/><circle cx="4" cy="15" r="1.2" fill="currentColor" stroke="none"/><circle cx="8" cy="15" r="1.2" fill="currentColor" stroke="none"/></svg>',
    bell: '<svg class="alm-bell-ic" viewBox="0 0 24 24"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
    vol: '<svg viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>',
    mute: '<svg viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>',
    reset: '<svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
    trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M6 7l1 13a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-13"/><path d="M9 7V4h6v3"/></svg>',
  };

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function fmtClock(ms) {
    if (!Number.isFinite(ms)) return '';
    const d = new Date(ms + 3 * 3600e3);
    const p2 = n => String(n).padStart(2, '0');
    return `${p2(d.getUTCDate())}.${p2(d.getUTCMonth() + 1)} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}`;
  }

  // Web Audio API — 1 sn arayla 3 kez çalan net çift tonlu alarm sesi
  function createSound(store) {
    let ctx = null;
    let muted = store.get('alm.muted', false) === true;
    let timers = [];

    function unlock() {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!ctx) { try { ctx = new AC(); } catch { return null; } }
      if (ctx.state === 'suspended') ctx.resume().catch(() => { });
      return ctx;
    }
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });

    function singleChime() {
      const c = unlock();
      if (!c) return;
      const t0 = c.currentTime;
      const playTone = (freq, start, dur, gainPeak) => {
        const osc = c.createOscillator();
        const gain = c.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
        osc.connect(gain);
        gain.connect(c.destination);
        osc.start(start);
        osc.stop(start + dur + 0.02);
      };
      // Çift tonlu parlak çan tınısı
      playTone(880, t0, 0.28, 0.24);
      playTone(1318.5, t0 + 0.11, 0.34, 0.22);
    }

    function playTriple(force) {
      if (muted && !force) return;
      for (const tm of timers) clearTimeout(tm);
      timers = [];
      // 3 kez, 1 sn arayla (0 ms, 1000 ms, 2000 ms)
      singleChime();
      timers.push(setTimeout(singleChime, 1000));
      timers.push(setTimeout(singleChime, 2000));
    }

    return {
      playTriple,
      isMuted: () => muted,
      toggleMute() { muted = !muted; store.set('alm.muted', muted); return muted; },
    };
  }

  function create({ engine, getCharts, getSymbol, getLivePrice, getOverlayValue, onSelectSymbol, store, api }) {
    const sound = createSound(store);
    const state = {
      items: [],
      placing: false,
      preview: null,       // { chart, pane, target, dir }
      drag: null,          // { chart, id, pane, pg, moved }
      filter: 'all',       // 'all' | 'coin'
      open: false,
      announced: new Set(),
      bannerAlarm: null,
      bannerTm: 0,
      pollBusy: false,
    };

    const redrawAll = () => { for (const c of getCharts()) if (c) c.requestDraw(); };
    const chartSym = ch => (ch && ch.sym) || getSymbol();
    const livePriceFor = (sym, chart) => {
      if (chart && chart.isFree && chart.data && chart.data.length) return chart.data[chart.data.length - 1][4];
      const lp = typeof getLivePrice === 'function' ? getLivePrice(sym) : NaN;
      if (Number.isFinite(lp) && lp > 0) return lp;
      const d = chart && chart.data;
      return d && d.length ? d[d.length - 1][4] : NaN;
    };

    // Mevcut bölme değeri (fiyat veya RSI / SRSI / WT / CVD son değeri)
    function currentValueFor(chart, pane) {
      if (pane === 'price') {
        return livePriceFor(chartSym(chart), chart);
      }
      if (!chart || !chart.indicators) return NaN;
      const res = chart.indicators.get(pane);
      if (!res) return NaN;
      const arr = pane === 'cvd' ? res.cvd : (res.series && res.series[0]);
      if (!arr || !arr.length) return NaN;
      for (let i = arr.length - 1; i >= 0; i--) if (Number.isFinite(arr[i])) return arr[i];
      return NaN;
    }

    // ---------- 1) Taşınabilir Yüzer Çan Düğmesi ----------
    const dock = document.createElement('div');
    dock.className = 'alm-dock';
    dock.innerHTML = `
      <span class="alm-grip" data-agrip title="Tut ve sayfada istediğin yere taşı">${ICONS.grip}</span>
      <button type="button" class="alm-btn" data-atoggle title="Alarmları aç / yönet">
        ${ICONS.bell}<span>Alarm</span><span class="alm-count" data-acount>0</span>
      </button>`;
    document.body.appendChild(dock);

    // ---------- 2) Açılır Alarm Yönetim Paneli ----------
    const panel = document.createElement('div');
    panel.className = 'alm-panel';
    panel.innerHTML = `
      <div class="alm-head">
        <button type="button" class="alm-btn alm-place" data-aplace title="Fiyat veya RSI / SRSI / WT üzerine tıklayıp alarm çizgisi kur">+ Grafikte Kur</button>
        <button type="button" class="alm-mini" data-atest title="Alarm sesini dene (3 kez 1 sn ara ile)">${ICONS.vol}<span>Test</span></button>
        <button type="button" class="alm-mini" data-amute title="Sesi aç / kapat">${ICONS.vol}</button>
        <span class="alm-spacer"></span>
        <button type="button" class="alm-mini on" data-afilter="all">Tümü</button>
        <button type="button" class="alm-mini" data-afilter="coin">Bu coin</button>
      </div>
      <form class="alm-form" data-aform>
        <select data-fpane title="Alarm alanı">
          <option value="price">Fiyat</option>
          <option value="rsi">RSI</option>
          <option value="srsi">SRSI</option>
          <option value="wt">WT</option>
          <option value="wt_cross">WT Cross</option>
        </select>
        <select data-fiv title="Zaman dilimi" style="display:none">
          <option value="1m">1dk</option>
          <option value="5m">5dk</option>
          <option value="15m" selected>15dk</option>
          <option value="1h">1s</option>
          <option value="4h">4s</option>
          <option value="1d">1g</option>
        </select>
        <select data-fdir title="Koşul">
          <option value="above">≥ Yukarı</option>
          <option value="below">≤ Aşağı</option>
        </select>
        <input type="text" inputmode="decimal" data-ftarget placeholder="Hedef (ör. 61500)">
        <button type="submit" class="alm-add">+ Ekle</button>
      </form>
      <div class="alm-body" data-abody></div>`;
    document.body.appendChild(panel);

    // ---------- 3) Tıklanabilir Çalan Alarm Bildirim Şeridi ----------
    const banner = document.createElement('div');
    banner.className = 'alm-banner';
    banner.innerHTML = `<span data-btxt></span><span class="alm-go">Grafiğe git →</span><button type="button" class="alm-x" data-bx title="Kapat">×</button>`;
    document.body.appendChild(banner);

    banner.addEventListener('click', e => {
      if (e.target.closest('[data-bx]')) { banner.classList.remove('open'); return; }
      const a = state.bannerAlarm;
      banner.classList.remove('open');
      if (a) focusAlarm(a);
    });

    function showBanner(a) {
      state.bannerAlarm = a;
      const d = engine.describeAlarm(a);
      const valNote = a.triggerVal != null ? ` (anlık: ${esc(engine.fmtVal(a.pane, a.triggerVal))})` : '';
      banner.querySelector('[data-btxt]').innerHTML =
        `🔔 <b>${esc(a.symbol)}</b> · ${esc(d.where)} <b>${esc(d.cond)}</b>${valNote}`;
      banner.classList.add('open');
      clearTimeout(state.bannerTm);
      state.bannerTm = setTimeout(() => banner.classList.remove('open'), 12000);
    }

    function showToast(html, alarm, ms) {
      state.bannerAlarm = alarm || null;
      banner.querySelector('[data-btxt]').innerHTML = html;
      banner.classList.add('open');
      clearTimeout(state.bannerTm);
      state.bannerTm = setTimeout(() => banner.classList.remove('open'), ms || 4000);
    }

    function findActiveOverlay(symbol, iv, overlay) {
      return state.items.find(a => a.status === 'active' && a.kind === 'overlay' && a.symbol === symbol && a.iv === iv && a.overlay === overlay) || null;
    }

    function syncOverlayTargetsLocal() {
      if (typeof getOverlayValue !== 'function') return;
      const charts = getCharts().filter(Boolean);
      if (!charts.length) return;
      for (const a of state.items) {
        if (a.status !== 'active' || a.kind !== 'overlay') continue;
        const ch = charts.find(c => chartSym(c) === a.symbol && c.iv === a.iv);
        if (!ch) continue;
        const lv = getOverlayValue(ch, a.overlay);
        if (Number.isFinite(lv)) a.target = lv;
      }
    }

    function placeDock(x, y, savePos) {
      const w = dock.offsetWidth || 110, h = dock.offsetHeight || 38;
      const nx = clamp(x, 6, Math.max(6, window.innerWidth - w - 6));
      const ny = clamp(y, 6, Math.max(6, window.innerHeight - h - 6));
      dock.style.left = nx + 'px';
      dock.style.top = ny + 'px';
      if (savePos) store.set('alm.dock', { x: Math.round(nx), y: Math.round(ny) });
      positionPanel();
    }

    function positionPanel() {
      if (!state.open) return;
      const dr = dock.getBoundingClientRect();
      const pw = panel.offsetWidth || 356, ph = panel.offsetHeight || 340;
      const lx = clamp(dr.left, 8, Math.max(8, window.innerWidth - pw - 8));
      const below = dr.bottom + 8 + ph <= window.innerHeight;
      const ty = below ? dr.bottom + 8 : Math.max(8, dr.top - ph - 8);
      panel.style.left = Math.round(lx) + 'px';
      panel.style.top = Math.round(ty) + 'px';
    }

    const savedDock = store.get('alm.dock', null);
    placeDock(savedDock && Number.isFinite(savedDock.x) ? savedDock.x : 124, savedDock && Number.isFinite(savedDock.y) ? savedDock.y : 88, false);

    // Çan düğmesini sürükleme + tıkla aç/kapat
    let dockDrag = null;
    dock.addEventListener('pointerdown', e => {
      const onGrip = !!e.target.closest('[data-agrip]');
      const onToggle = !!e.target.closest('[data-atoggle]');
      if ((!onGrip && !onToggle) || e.button !== 0) return;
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
        state.open = !state.open;
        panel.classList.toggle('open', state.open);
        if (state.open) { renderPanel(); positionPanel(); }
      }
    });

    // ---------- Panel etkileşimleri ----------
    const fPane = panel.querySelector('[data-fpane]');
    const fIv = panel.querySelector('[data-fiv]');
    const fDir = panel.querySelector('[data-fdir]');
    const fTarget = panel.querySelector('[data-ftarget]');
    function syncFormFields() {
      const isCross = fPane.value === 'wt_cross';
      const curSym = getSymbol();
      const shortName = curSym ? curSym.replace(/USDT$/, '') + ' · ' : '';
      fIv.style.display = fPane.value === 'price' ? 'none' : '';
      fTarget.style.display = isCross ? 'none' : '';
      fDir.innerHTML = isCross
        ? '<option value="cross_up">▲ Yukarı Kesişim</option><option value="cross_down">▼ Aşağı Kesişim</option>'
        : '<option value="above">≥ Yukarı</option><option value="below">≤ Aşağı</option>';
      fTarget.placeholder = fPane.value === 'price' ? `${shortName}Fiyat (ör. 61500)` : `${shortName}Değer (ör. 70)`;
    }
    fPane.addEventListener('change', syncFormFields);

    function currentWtSkipBarT(iv, dir, sym) {
      const targetSym = sym || getSymbol();
      const ch = getCharts().find(c => c && chartSym(c) === targetSym && c.iv === iv)
        || getCharts().find(c => c && c.iv === iv);
      if (!ch || !ch.data || !ch.data.length || !ch.indicators) return 0;
      const res = ch.indicators.get('wt');
      if (!res || !res.marks) return 0;
      const want = dir === 'cross_up' ? 1 : -1;
      const lastIdx = ch.data.length - 1;
      return res.marks[lastIdx] === want ? Number(ch.data[lastIdx][0]) || 0 : 0;
    }

    panel.querySelector('[data-aform]').addEventListener('submit', e => {
      e.preventDefault();
      const sym = getSymbol();
      if (!sym) { fTarget.placeholder = 'Önce aktif pencerede coin seçin'; fTarget.focus(); return; }
      if (fPane.value === 'wt_cross') {
        const iv = fIv.value, dir = fDir.value;
        const skipBarT = currentWtSkipBarT(iv, dir, sym);
        const created = engine.createWtCrossAlarm({ symbol: sym, iv, dir, skipBarT });
        if (created) addOrUpdate(created);
        return;
      }
      const val = Number(String(fTarget.value || '').replace(',', '.'));
      if (!Number.isFinite(val)) { fTarget.focus(); return; }
      const pane = fPane.value;
      const iv = pane === 'price' ? null : fIv.value;
      const created = engine.createAlarm({ symbol: sym, pane, iv, dir: fDir.value, target: val });
      if (!created) return;
      fTarget.value = '';
      addOrUpdate(created);
    });

    panel.addEventListener('click', e => {
      if (e.target.closest('[data-aplace]')) {
        state.placing = !state.placing;
        state.preview = null;
        if (state.placing) { state.open = false; panel.classList.remove('open'); }
        syncChrome();
        redrawAll();
        return;
      }
      if (e.target.closest('[data-atest]')) { sound.playTriple(true); return; }
      if (e.target.closest('[data-amute]')) { sound.toggleMute(); syncChrome(); return; }
      const fb = e.target.closest('[data-afilter]');
      if (fb) { state.filter = fb.dataset.afilter; renderPanel(); return; }
      if (e.target.closest('[data-mark-read]')) { markAllRead(); return; }
      if (e.target.closest('[data-clear-trig]')) { clearTriggered(); return; }

      const del = e.target.closest('[data-del]');
      if (del) { e.stopPropagation(); deleteAlarm(del.dataset.del); return; }
      const rst = e.target.closest('[data-rearm]');
      if (rst) { e.stopPropagation(); rearmAlarm(rst.dataset.rearm); return; }

      const row = e.target.closest('[data-aid]');
      if (row) {
        const a = state.items.find(x => x.id === row.dataset.aid);
        if (a) focusAlarm(a);
      }
    });

    function focusAlarm(a) {
      if (!a) return;
      if (a.status === 'triggered' && !a.read) {
        a.read = true;
        persistAlarm(a);
        syncChrome();
        renderPanel();
      }
      if (typeof onSelectSymbol === 'function' && a.symbol) {
        onSelectSymbol(a.symbol);
      }
    }

    function syncChrome() {
      const triggered = state.items.filter(x => x.status === 'triggered');
      const unread = triggered.filter(x => !x.read);
      const active = state.items.filter(x => x.status === 'active');

      const cnt = dock.querySelector('[data-acount]');
      if (triggered.length > 0) {
        cnt.textContent = String(triggered.length);
        cnt.classList.add('show');
        cnt.classList.remove('active-only');
      } else if (active.length > 0) {
        cnt.textContent = String(active.length);
        cnt.classList.add('show', 'active-only');
      } else {
        cnt.classList.remove('show', 'active-only');
      }
      dock.classList.toggle('ringing', unread.length > 0);
      dock.classList.toggle('placing', state.placing);

      const pb = panel.querySelector('[data-aplace]');
      pb.classList.toggle('on', state.placing);
      pb.textContent = state.placing ? '✓ Grafikte tıkla (Esc)' : '+ Grafikte Kur';

      const mb = panel.querySelector('[data-amute]');
      mb.innerHTML = sound.isMuted() ? ICONS.mute : ICONS.vol;
      mb.classList.toggle('on', sound.isMuted());
      for (const b of panel.querySelectorAll('[data-afilter]')) {
        b.classList.toggle('on', b.dataset.afilter === state.filter);
      }
    }

    function renderPanel() {
      syncChrome();
      syncFormFields();
      const curSym = getSymbol();
      const coinBtn = panel.querySelector('[data-afilter="coin"]');
      if (coinBtn) coinBtn.textContent = curSym ? curSym.replace(/USDT$/, '') : 'Bu coin';
      const list = state.filter === 'coin' && curSym ? state.items.filter(x => x.symbol === curSym) : state.items;
      const trig = list.filter(x => x.status === 'triggered').sort((a, b) => (b.triggeredAt || 0) - (a.triggeredAt || 0));
      const act = list.filter(x => x.status === 'active').sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

      const rowHtml = a => {
        const d = engine.describeAlarm(a);
        const dcls = d.up ? 'up' : 'dn';
        const dyn = a.kind === 'overlay' ? 'Dinamik · ' : '';
        const sub = a.status === 'triggered'
          ? `${dyn}Gerçekleşti: ${engine.fmtVal(a.pane, a.triggerVal)} · ${fmtClock(a.triggeredAt)}`
          : `${dyn}Bekliyor · Kuruldu: ${fmtClock(a.createdAt)}`;
        const cls = a.status === 'triggered' ? (a.read ? 'alm-item trig' : 'alm-item trig unread') : 'alm-item';
        return `<div class="${cls}" data-aid="${esc(a.id)}" title="Grafiği ${esc(a.symbol)} coinine geçir">
          <div class="alm-main">
            <div class="alm-top">
              <span class="alm-sym">${esc(a.symbol)}</span>
              <span class="alm-tag">${esc(d.where)}</span>
              <span class="alm-dir ${dcls}">${esc(d.cond)}</span>
            </div>
            <div class="alm-sub">${esc(sub)}</div>
          </div>
          <div class="alm-acts">
            ${a.status === 'triggered' ? `<button type="button" data-rearm="${esc(a.id)}" title="Tekrar aktif et">${ICONS.reset}</button>` : ''}
            <button type="button" class="del" data-del="${esc(a.id)}" title="Sil">${ICONS.trash}</button>
          </div>
        </div>`;
      };

      const body = panel.querySelector('[data-abody]');
      body.innerHTML = `
        <div>
          <div class="alm-sec-h">
            <span>Gerçekleşenler (${trig.length})</span>
            ${trig.length ? `<span class="alm-sec-act"><button type="button" data-mark-read>Okundu</button><button type="button" data-clear-trig>Temizle</button></span>` : ''}
          </div>
          <div class="alm-list">${trig.length ? trig.map(rowHtml).join('') : '<div class="alm-empty">Henüz gerçekleşen alarm yok.</div>'}</div>
        </div>
        <div>
          <div class="alm-sec-h"><span>Aktif Alarmlar (${act.length})</span></div>
          <div class="alm-list">${act.length ? act.map(rowHtml).join('') : '<div class="alm-empty">Aktif alarm yok. "+ Grafikte Kur" ile veya PMax / Tillson çizgisine tıklayarak kurun.</div>'}</div>
        </div>`;
      positionPanel();
    }

    // ---------- PostgreSQL API ----------
    async function persistAlarm(a) {
      try {
        await api('/api/t/alarm', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ item: a }),
        });
      } catch { }
    }

    function addOrUpdate(a) {
      const i = state.items.findIndex(x => x.id === a.id);
      if (i >= 0) state.items[i] = a;
      else state.items.unshift(a);
      syncChrome();
      if (state.open) renderPanel();
      redrawAll();
      persistAlarm(a);
    }

    async function deleteAlarm(id) {
      state.items = state.items.filter(x => x.id !== id);
      state.announced.delete(id);
      syncChrome();
      if (state.open) renderPanel();
      redrawAll();
      try { await api('/api/t/alarm?id=' + encodeURIComponent(id), { method: 'DELETE' }); } catch { }
    }

    function rearmAlarm(id) {
      const a = state.items.find(x => x.id === id);
      if (!a) return;
      a.status = 'active';
      a.read = false;
      a.triggeredAt = null;
      a.triggerVal = null;
      if (a.kind === 'wt_cross') a.skipBarT = currentWtSkipBarT(a.iv, a.dir, a.symbol);
      if (a.kind === 'line') {
        const lv = engine.lineValueAt(a.points, Date.now());
        if (Number.isFinite(lv)) a.target = lv;
      }
      if (a.kind === 'overlay' && typeof getOverlayValue === 'function') {
        const ch = getCharts().find(c => c && chartSym(c) === a.symbol && c.iv === a.iv);
        if (ch) {
          const lv = getOverlayValue(ch, a.overlay);
          const cur = livePriceFor(a.symbol, ch);
          if (Number.isFinite(lv)) {
            a.target = lv;
            if (Number.isFinite(cur)) a.dir = lv >= cur ? 'above' : 'below';
          }
        }
      }
      state.announced.delete(a.id);
      addOrUpdate(a);
    }

    async function markAllRead() {
      for (const a of state.items) if (a.status === 'triggered') a.read = true;
      syncChrome();
      if (state.open) renderPanel();
      try {
        await api('/api/t/alarm', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'markAllRead' }) });
      } catch { }
    }

    async function clearTriggered() {
      state.items = state.items.filter(x => x.status !== 'triggered');
      syncChrome();
      if (state.open) renderPanel();
      redrawAll();
      try {
        await api('/api/t/alarm', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'clearTriggered' }) });
      } catch { }
    }

    function triggerLocal(a, val, extra) {
      if (a.status !== 'active') return;
      a.status = 'triggered';
      a.read = false;
      a.triggeredAt = Date.now();
      a.triggerVal = val;
      if (extra) Object.assign(a, extra);
      announceTriggered([a]);
      persistAlarm(a);
      syncChrome();
      if (state.open) renderPanel();
      redrawAll();
    }

    function announceTriggered(newlyTriggered) {
      let played = false;
      for (const a of newlyTriggered) {
        if (state.announced.has(a.id)) continue;
        state.announced.add(a.id);
        showBanner(a);
        if (!played) { sound.playTriple(false); played = true; }
      }
    }

    // Sunucudan tüm alarmları çek (arka planda tetiklenen başka coin alarmlarını yakalar)
    let firstLoad = true;
    async function poll() {
      if (state.pollBusy) return;
      state.pollBusy = true;
      try {
        const res = await api('/api/t/alarm');
        const fresh = Array.isArray(res && res.items) ? res.items.map(engine.normalizeAlarm).filter(Boolean) : [];
        if (firstLoad) {
          firstLoad = false;
          for (const a of fresh) if (a.status === 'triggered') state.announced.add(a.id);
        } else {
          const newly = fresh.filter(a => a.status === 'triggered' && !a.read && !state.announced.has(a.id));
          if (newly.length) announceTriggered(newly);
        }
        state.items = fresh;
        syncOverlayTargetsLocal();
        syncChrome();
        if (state.open) renderPanel();
        redrawAll();
      } catch { }
      finally { state.pollBusy = false; }
    }

    // Açık tüm grafiklerde her canlı fiyat / mum güncellemesinde anlık değerlendir (yatay + trend çizgisi + WT Cross + dinamik PMax/Tillson)
    function checkLive() {
      if (!state.items.length) return;
      const charts = getCharts().filter(Boolean);
      if (!charts.length) return;
      const nowMs = Date.now();
      let panelDirty = false;
      for (const a of state.items) {
        if (a.status !== 'active') continue;
        const mCharts = charts.filter(c => chartSym(c) === a.symbol);
        if (!mCharts.length) continue;
        if (a.kind === 'wt_cross') {
          const ch = mCharts.find(c => c.iv === a.iv);
          if (!ch || !ch.data || !ch.data.length || !ch.indicators) continue;
          const hit = engine.checkWtCross(a, ch.data, ch.indicators.get('wt'));
          if (hit) triggerLocal(a, hit.val, { skipBarT: hit.barT });
          continue;
        }
        if (a.kind === 'overlay') {
          const ch = mCharts.find(c => c.iv === a.iv);
          if (!ch || typeof getOverlayValue !== 'function') continue;
          const lv = getOverlayValue(ch, a.overlay);
          if (!Number.isFinite(lv)) continue;
          const prevTxt = state.open ? engine.fmtPx(a.target) : '';
          a.target = lv;
          if (state.open && engine.fmtPx(lv) !== prevTxt) panelDirty = true;
          const px = livePriceFor(a.symbol, ch);
          if (engine.checkOverlay(a, px, lv)) {
            triggerLocal(a, px, { target: lv });
          }
          continue;
        }
        if (a.pane === 'price') {
          const px = livePriceFor(a.symbol, mCharts[0]);
          if (engine.checkCondition(a, px, nowMs)) {
            const extra = a.kind === 'line' ? { target: engine.lineValueAt(a.points, nowMs) } : null;
            triggerLocal(a, px, extra);
          }
        } else {
          const ch = mCharts.find(c => c.iv === a.iv);
          if (!ch) continue;
          const v = currentValueFor(ch, a.pane);
          if (engine.checkCondition(a, v, nowMs)) {
            const extra = a.kind === 'line' ? { target: engine.lineValueAt(a.points, nowMs) } : null;
            triggerLocal(a, v, extra);
          }
        }
      }
      if (panelDirty && state.open) renderPanel();
    }

    // ---------- Trend çizgisi ↔ Alarm köprüsü ----------
    function hasTrendAlarm(drawingId) {
      return !!state.items.find(a => a.status === 'active' && a.kind === 'line' && a.drawingId === drawingId);
    }

    function toggleTrendAlarm(drawing, symOverride, chartOverride) {
      if (!drawing || drawing.type !== 'trend' || !Array.isArray(drawing.points) || drawing.points.length !== 2) return;
      const existing = state.items.find(a => a.status === 'active' && a.kind === 'line' && a.drawingId === drawing.id);
      if (existing) {
        deleteAlarm(existing.id);
        return;
      }
      const sym = symOverride || chartSym(chartOverride) || getSymbol();
      if (!sym) return;
      const charts = getCharts().filter(c => c && chartSym(c) === sym);
      const ch = chartOverride || (drawing.pane === 'price' ? charts[0] : (charts.find(c => c.iv === drawing.iv) || charts[0]));
      const cur = currentValueFor(ch, drawing.pane || 'price');
      const created = engine.createLineAlarm({
        symbol: sym,
        pane: drawing.pane || 'price',
        iv: drawing.pane && drawing.pane !== 'price' ? (drawing.iv || (ch && ch.iv) || '15m') : null,
        drawingId: drawing.id,
        points: drawing.points.map(p => ({ t: p.t, p: p.p })),
        currentVal: cur,
      });
      if (created) addOrUpdate(created);
    }

    function syncDrawingPoints(drawing, symOverride, chartOverride) {
      if (!drawing || drawing.type !== 'trend') return;
      const a = state.items.find(x => x.status === 'active' && x.kind === 'line' && x.drawingId === drawing.id);
      if (!a) return;
      a.points = drawing.points.map(p => ({ t: p.t, p: p.p }));
      const lv = engine.lineValueAt(a.points, Date.now());
      if (Number.isFinite(lv)) {
        a.target = lv;
        const sym = symOverride || a.symbol;
        const charts = getCharts().filter(c => c && chartSym(c) === sym);
        const ch = chartOverride || (a.pane === 'price' ? charts[0] : (charts.find(c => c.iv === a.iv) || charts[0]));
        const cur = currentValueFor(ch, a.pane);
        if (Number.isFinite(cur)) a.dir = lv >= cur ? 'above' : 'below';
      }
      addOrUpdate(a);
    }

    async function deleteByDrawing(drawingId) {
      const linked = state.items.filter(x => x.drawingId === drawingId);
      if (!linked.length) return;
      state.items = state.items.filter(x => x.drawingId !== drawingId);
      for (const a of linked) state.announced.delete(a.id);
      syncChrome();
      if (state.open) renderPanel();
      redrawAll();
      try { await api('/api/t/alarm?drawingId=' + encodeURIComponent(drawingId), { method: 'DELETE' }); } catch { }
    }

    // ---------- Grafik Etkileşim Köprüsü ----------
    function onChartMouseDown(chart, e) {
      if (e.button !== 0 || !chart.g || !chart.data.length) return false;
      const sym = chartSym(chart);
      if (!sym) return false;
      const x = e.offsetX, y = e.offsetY;
      if (x < 0 || x >= chart.g.plotW || y < 0 || y > chart.g.plotH) return false;

      // A) "+ Grafikte Kur" modu: tıklanan fiyat veya alt gösterge değerine alarm kur
      if (state.placing) {
        const pane = engine.paneAtY(chart.g, y);
        if (!pane) return false;
        const pg = engine.paneGeo(chart.g, pane);
        if (!pg) return false;
        const target = engine.yToVal(pg, y);
        const cur = currentValueFor(chart, pane);
        const created = engine.createAlarm({
          symbol: sym,
          pane,
          iv: pane !== 'price' ? chart.iv : null,
          target,
          currentVal: cur,
        });
        state.placing = false;
        state.preview = null;
        if (created) addOrUpdate(created);
        else { syncChrome(); redrawAll(); }
        return true;
      }

      // B) Mevcut alarm çizgisini tutup yukarı-aşağı taşıma
      const hit = engine.hitTest(state.items, sym, chart.iv, chart.g, x, y);
      if (hit) {
        state.drag = { chart, id: hit.alarm.id, pane: hit.pane, pg: hit.pg, moved: false };
        return true;
      }
      return false;
    }

    function onChartMouseMove(chart, e) {
      if (state.placing && chart.g && chart.data.length && chartSym(chart)) {
        const pane = engine.paneAtY(chart.g, e.offsetY);
        if (!pane) { state.preview = null; redrawAll(); return true; }
        const pg = engine.paneGeo(chart.g, pane);
        if (!pg) return false;
        const target = engine.yToVal(pg, e.offsetY);
        const cur = currentValueFor(chart, pane);
        const dir = Number.isFinite(cur) ? (target >= cur ? 'above' : 'below') : 'above';
        state.preview = { chart, pane, target, dir };
        redrawAll();
        return true;
      }
      return false;
    }

    function cursorFor(chart, x, y) {
      const sym = chartSym(chart);
      if (state.placing) return sym && engine.paneAtY(chart.g, y) ? 'crosshair' : '';
      if (state.drag) return 'ns-resize';
      if (!sym || !chart.g) return '';
      return engine.hitTest(state.items, sym, chart.iv, chart.g, x, y) ? 'ns-resize' : '';
    }

    window.addEventListener('mousemove', e => {
      const D = state.drag;
      if (!D) return;
      const a = state.items.find(x => x.id === D.id);
      const ch = D.chart;
      if (!a || !ch.g) return;
      const pg = engine.paneGeo(ch.g, D.pane);
      if (!pg) return;
      const rect = ch.cv.getBoundingClientRect();
      const y = clamp(e.clientY - rect.top, pg.clipTop, pg.clipBot);
      const val = engine.yToVal(pg, y);
      if (!Number.isFinite(val)) return;
      D.moved = true;
      a.target = val;
      const cur = currentValueFor(ch, D.pane);
      if (Number.isFinite(cur)) a.dir = val >= cur ? 'above' : 'below';
      redrawAll();
    });

    window.addEventListener('mouseup', () => {
      const D = state.drag;
      if (!D) return;
      state.drag = null;
      if (D.moved) {
        const a = state.items.find(x => x.id === D.id);
        if (a) {
          persistAlarm(a);
          if (state.open) renderPanel();
        }
      }
    });

    window.addEventListener('keydown', e => {
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape') {
        if (state.placing) { state.placing = false; state.preview = null; syncChrome(); redrawAll(); }
        else if (state.open) { state.open = false; panel.classList.remove('open'); }
      }
    });

    window.addEventListener('resize', () => {
      const r = dock.getBoundingClientRect();
      placeDock(r.left, r.top, false);
    });

    function drawChart(chart) {
      if (chart.kind !== 'candle') return;
      const sym = chartSym(chart);
      if (!sym) return;
      const prev = state.preview && state.preview.chart === chart ? state.preview : null;
      engine.drawAll(chart.ctx, state.items, sym, chart.iv, chart.g, {
        preview: prev,
        candles: chart.data,
        getOverlayValue: ovKey => (typeof getOverlayValue === 'function' ? getOverlayValue(chart, ovKey) : NaN),
        hasOverlayBadge: ovKey => Array.isArray(chart._axisBadges) && chart._axisBadges.some(b => b.overlay === ovKey),
      });
    }

    function onOverlayClick(chart, hit) {
      if (!chart || !hit || !hit.overlay) return false;
      const sym = chartSym(chart);
      if (!sym || !chart.iv) return false;
      const lv = typeof getOverlayValue === 'function' ? getOverlayValue(chart, hit.overlay) : hit.liveVal;
      const target = Number.isFinite(lv) ? lv : hit.liveVal;
      if (!Number.isFinite(target)) return false;

      const existing = findActiveOverlay(sym, chart.iv, hit.overlay);
      if (existing) {
        existing.target = target;
        const d = engine.describeAlarm(existing);
        showToast(`🔔 Zaten aktif: <b>${esc(sym)}</b> · ${esc(d.where)} <b>${esc(d.cond)}</b>`, existing, 3500);
        return false;
      }

      const curPx = livePriceFor(sym, chart);
      const created = engine.createOverlayAlarm({
        symbol: sym,
        iv: chart.iv,
        overlay: hit.overlay,
        target,
        currentVal: curPx,
      });
      if (!created) return false;
      addOrUpdate(created);
      const d = engine.describeAlarm(created);
      showToast(`🔔 Dinamik alarm kuruldu: <b>${esc(sym)}</b> · ${esc(d.where)} <b>${esc(d.cond)}</b>`, created, 4000);
      return true;
    }

    function quickAlarmAtCursor() {
      const ch = getCharts().find(c => c && c.mouse && c.g && c.data && c.data.length && chartSym(c));
      if (!ch) return false;
      const sym = chartSym(ch);
      if (!sym) return false;
      const pane = engine.paneAtY(ch.g, ch.mouse.y);
      if (!pane) return false;
      const pg = engine.paneGeo(ch.g, pane);
      if (!pg) return false;
      const target = engine.yToVal(pg, ch.mouse.y);
      const cur = currentValueFor(ch, pane);
      const created = engine.createAlarm({
        symbol: sym,
        pane,
        iv: pane !== 'price' ? ch.iv : null,
        target,
        currentVal: cur,
      });
      if (!created) return false;
      addOrUpdate(created);
      const d = engine.describeAlarm(created);
      banner.querySelector('[data-btxt]').innerHTML = `🔔 Alarm kuruldu: <b>${esc(sym)}</b> · ${esc(d.where)} <b>${esc(d.cond)}</b>`;
      state.bannerAlarm = created;
      banner.classList.add('open');
      clearTimeout(state.bannerTm);
      state.bannerTm = setTimeout(() => banner.classList.remove('open'), 4000);
      return true;
    }

    syncChrome();
    poll();
    setInterval(poll, 4000);

    return {
      poll,
      checkLive,
      drawChart,
      onChartMouseDown,
      onChartMouseMove,
      cursorFor,
      isBusy: () => !!(state.placing || state.drag),
      findActiveOverlay,
      onOverlayClick,
      hasTrendAlarm,
      toggleTrendAlarm,
      syncDrawingPoints,
      deleteByDrawing,
      quickAlarmAtCursor,
      onSymbolChange: () => { if (state.open) renderPanel(); redrawAll(); },
    };
  }

  globalThis.TerminalAlarmUI = { create };
})();
