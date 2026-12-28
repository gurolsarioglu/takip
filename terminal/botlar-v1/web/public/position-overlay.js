'use strict';
// Botlar Terminal — canlı pozisyon takip katmanı ve Kasa entegrasyonu (kişisel kayıt, emir vermez).
// Saf hesap fonksiyonları Node testleri ile de çalışır (module.exports).
(function () {
  const ICONS = {
    grip: '<svg viewBox="0 0 12 20"><circle cx="4" cy="5" r="1.2" fill="currentColor" stroke="none"/><circle cx="8" cy="5" r="1.2" fill="currentColor" stroke="none"/><circle cx="4" cy="10" r="1.2" fill="currentColor" stroke="none"/><circle cx="8" cy="10" r="1.2" fill="currentColor" stroke="none"/><circle cx="4" cy="15" r="1.2" fill="currentColor" stroke="none"/><circle cx="8" cy="15" r="1.2" fill="currentColor" stroke="none"/></svg>',
    pos: '<svg viewBox="0 0 24 24"><path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/></svg>',
  };

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function fmtPx(p) {
    if (p == null || !Number.isFinite(p)) return '—';
    if (p === 0) return '0';
    const a = Math.abs(p);
    let s = a >= 1e-7 ? p.toPrecision(a >= 1e5 ? 7 : 6) : p.toFixed(12);
    if (/e/i.test(s)) s = p.toFixed(12);
    if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
    return s;
  }

  function calcLivePnl(pos, livePrice) {
    if (!pos || !Number.isFinite(pos.entry) || pos.entry <= 0 || !Number.isFinite(livePrice) || livePrice <= 0) return null;
    const sgn = pos.side === 'short' ? -1 : 1;
    const spotPct = sgn * (livePrice - pos.entry) / pos.entry * 100;
    const lev = Math.max(1, Number(pos.leverage) || 10);
    const roePct = spotPct * lev;
    const margin = Number(pos.margin) || 0;
    const pnlUsd = margin * (roePct / 100);
    return { spotPct, roePct, pnlUsd };
  }

  function trDateTime(ms = Date.now()) {
    const d = new Date(ms + 3 * 3600e3);
    const p2 = n => String(n).padStart(2, '0');
    return {
      date: `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`,
      time: `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`,
    };
  }

  function create({ getCharts, getSymbol, getLivePrice, onSelectSymbol, store, api }) {
    const state = {
      items: [],
      open: false,
      busy: false,
    };

    const redrawAll = () => { for (const c of getCharts()) if (c) c.requestDraw(); };
    const chartSym = ch => (ch && ch.sym) || getSymbol();
    const priceFor = pos => {
      if (typeof getLivePrice === 'function' && (getLivePrice.length >= 1 || pos.symbol === getSymbol())) {
        const lp = getLivePrice(pos.symbol);
        if (Number.isFinite(lp) && lp > 0) return lp;
      }
      const ch = getCharts().find(c => c && chartSym(c) === pos.symbol && c.data && c.data.length);
      if (ch) return ch.data[ch.data.length - 1][4];
      return Number.isFinite(pos.livePx) && pos.livePx > 0 ? pos.livePx : NaN;
    };

    // ---------- 1) Taşınabilir Yüzer Pozisyon Düğmesi ----------
    const dock = document.createElement('div');
    dock.className = 'pos-dock';
    dock.innerHTML = `
      <span class="pos-grip" data-pgrip title="Tut ve sayfada istediğin yere taşı">${ICONS.grip}</span>
      <button type="button" class="pos-btn" data-ptoggle title="Canlı pozisyon takibi ve Kasa kaydı">
        ${ICONS.pos}<span>Pozisyon</span><span class="pos-pill" data-ppill></span>
      </button>`;
    document.body.appendChild(dock);

    // ---------- 2) Açılır Pozisyon Paneli ----------
    const panel = document.createElement('div');
    panel.className = 'pos-panel';
    panel.innerHTML = `
      <div class="pos-head" data-phead>Canlı Pozisyon Takibi <span>(kişisel kayıt · emir vermez)</span></div>
      <form class="pos-form" data-pform>
        <select data-pside>
          <option value="long">LONG</option>
          <option value="short">SHORT</option>
        </select>
        <input type="text" inputmode="decimal" data-pentry placeholder="Giriş fiyatı">
        <input type="text" inputmode="decimal" data-pmargin placeholder="Marjin $" value="100">
        <select data-plev>
          <option value="5">5x</option>
          <option value="10" selected>10x</option>
          <option value="20">20x</option>
          <option value="50">50x</option>
        </select>
        <input type="text" class="pos-note" data-pnote maxlength="140" placeholder="Not (ör. M1 yorulma tersi)">
        <button type="submit" class="pos-add">+ Takip</button>
      </form>
      <div class="pos-body" data-pbody></div>`;
    document.body.appendChild(panel);

    function placeDock(x, y, savePos) {
      const w = dock.offsetWidth || 120, h = dock.offsetHeight || 38;
      const nx = clamp(x, 6, Math.max(6, window.innerWidth - w - 6));
      const ny = clamp(y, 6, Math.max(6, window.innerHeight - h - 6));
      dock.style.left = nx + 'px';
      dock.style.top = ny + 'px';
      if (savePos) store.set('pos.dock', { x: Math.round(nx), y: Math.round(ny) });
      positionPanel();
    }

    function positionPanel() {
      if (!state.open) return;
      const dr = dock.getBoundingClientRect();
      const pw = panel.offsetWidth || 368, ph = panel.offsetHeight || 320;
      const lx = clamp(dr.left, 8, Math.max(8, window.innerWidth - pw - 8));
      const below = dr.bottom + 8 + ph <= window.innerHeight;
      panel.style.left = Math.round(lx) + 'px';
      panel.style.top = Math.round(below ? dr.bottom + 8 : Math.max(8, dr.top - ph - 8)) + 'px';
    }

    const saved = store.get('pos.dock', null);
    placeDock(saved && Number.isFinite(saved.x) ? saved.x : 238, saved && Number.isFinite(saved.y) ? saved.y : 88, false);

    let dockDrag = null;
    dock.addEventListener('pointerdown', e => {
      const onGrip = !!e.target.closest('[data-pgrip]');
      const onToggle = !!e.target.closest('[data-ptoggle]');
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
        if (state.open) {
          prefillEntry();
          renderPanel();
          positionPanel();
        }
      }
    });

    const fEntry = panel.querySelector('[data-pentry]');
    const headEl = panel.querySelector('[data-phead]');
    function syncHeader() {
      if (!headEl) return;
      const sym = getSymbol();
      headEl.innerHTML = sym
        ? `Canlı Pozisyon · <b>${esc(sym)}</b> <span>(kişisel kayıt · emir vermez)</span>`
        : 'Canlı Pozisyon Takibi <span>(aktif pencerede coin seçin)</span>';
    }
    function prefillEntry() {
      syncHeader();
      const sym = getSymbol();
      if (!sym) { fEntry.value = ''; fEntry.placeholder = 'Önce coin seçin'; return; }
      fEntry.placeholder = 'Giriş fiyatı';
      const lp = typeof getLivePrice === 'function' ? getLivePrice(sym) : NaN;
      const ch = getCharts().find(c => c && chartSym(c) === sym && c.data && c.data.length) || getCharts()[0];
      const px = Number.isFinite(lp) && lp > 0 ? lp : (ch && ch.data && ch.data.length ? ch.data[ch.data.length - 1][4] : NaN);
      if (Number.isFinite(px) && px > 0) fEntry.value = fmtPx(px);
    }

    panel.querySelector('[data-pform]').addEventListener('submit', async e => {
      e.preventDefault();
      const sym = getSymbol();
      if (!sym) { fEntry.placeholder = 'Önce aktif pencerede coin seçin'; fEntry.focus(); return; }
      const entry = Number(String(fEntry.value || '').replace(',', '.'));
      const margin = Number(String(panel.querySelector('[data-pmargin]').value || '').replace(',', '.'));
      const leverage = Number(panel.querySelector('[data-plev]').value) || 10;
      const side = panel.querySelector('[data-pside]').value === 'short' ? 'short' : 'long';
      const note = String(panel.querySelector('[data-pnote]').value || '').trim().slice(0, 140);
      if (!Number.isFinite(entry) || entry <= 0) { fEntry.focus(); return; }
      if (!Number.isFinite(margin) || margin <= 0) { panel.querySelector('[data-pmargin]').focus(); return; }
      const item = {
        id: 'p_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7),
        symbol: sym,
        side,
        entry,
        margin: Math.round(margin * 100) / 100,
        leverage,
        note,
        openedAt: Date.now(),
      };
      state.items.unshift(item);
      panel.querySelector('[data-pnote]').value = '';
      syncDock();
      renderPanel();
      redrawAll();
      try {
        await api('/api/t/pozisyon', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ item }) });
      } catch { }
    });

    panel.addEventListener('click', async e => {
      const closeBtn = e.target.closest('[data-pclose]');
      if (closeBtn) {
        e.stopPropagation();
        const pos = state.items.find(x => x.id === closeBtn.dataset.pclose);
        if (!pos) return;
        const px = priceFor(pos);
        const calc = calcLivePnl(pos, px);
        const pnl = calc ? Math.round(calc.pnlUsd * 100) / 100 : 0;
        const { date, time } = trDateTime();
        const noteParts = [`${pos.side.toUpperCase()} ${pos.leverage}x`, `Giriş ${fmtPx(pos.entry)}`, Number.isFinite(px) ? `Çıkış ${fmtPx(px)}` : ''];
        if (pos.note) noteParts.push(pos.note);
        try {
          await api('/api/kasa', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              action: 'add',
              coin: pos.symbol,
              date,
              time,
              pnl,
              note: noteParts.filter(Boolean).join(' · ').slice(0, 200),
              dir: pos.side === 'long' ? 'up' : 'down',
            }),
          });
        } catch { }
        await removePos(pos.id);
        return;
      }
      const delBtn = e.target.closest('[data-pdel]');
      if (delBtn) { e.stopPropagation(); await removePos(delBtn.dataset.pdel); return; }
      const card = e.target.closest('[data-pid]');
      if (card) {
        const pos = state.items.find(x => x.id === card.dataset.pid);
        if (pos && typeof onSelectSymbol === 'function') onSelectSymbol(pos.symbol);
      }
    });

    async function removePos(id) {
      state.items = state.items.filter(x => x.id !== id);
      syncDock();
      if (state.open) renderPanel();
      redrawAll();
      try { await api('/api/t/pozisyon?id=' + encodeURIComponent(id), { method: 'DELETE' }); } catch { }
    }

    function syncDock() {
      const pill = dock.querySelector('[data-ppill]');
      if (!state.items.length) { pill.className = 'pos-pill'; pill.textContent = ''; return; }
      let sum = 0, any = false;
      for (const p of state.items) {
        const c = calcLivePnl(p, priceFor(p));
        if (c) { sum += c.pnlUsd; any = true; }
      }
      if (!any) {
        pill.textContent = String(state.items.length);
        pill.className = 'pos-pill show up';
        return;
      }
      pill.textContent = `${sum >= 0 ? '+' : '−'}$${Math.abs(sum).toFixed(2)}`;
      pill.className = `pos-pill show ${sum >= 0 ? 'up' : 'dn'}`;
    }

    function renderPanel() {
      syncDock();
      syncHeader();
      const body = panel.querySelector('[data-pbody]');
      if (!state.items.length) {
        body.innerHTML = '<div class="pos-empty">Açık takip edilen pozisyon yok. Yukarıdan girişinizi ekleyince grafiklerde canlı PnL çizgisi görünür.</div>';
        positionPanel();
        return;
      }
      body.innerHTML = state.items.map(p => {
        const px = priceFor(p);
        const calc = calcLivePnl(p, px);
        const pnlHtml = calc
          ? `<span class="pos-pnl ${calc.pnlUsd >= 0 ? 'up' : 'dn'}">${calc.roePct >= 0 ? '+' : '−'}${Math.abs(calc.roePct).toFixed(1)}% (${calc.pnlUsd >= 0 ? '+' : '−'}$${Math.abs(calc.pnlUsd).toFixed(2)})</span>`
          : '<span class="pos-pnl">—</span>';
        return `<div class="pos-item" data-pid="${esc(p.id)}" title="${esc(p.symbol)} grafiğine geç">
          <div class="pos-top">
            <span class="pos-sym">${esc(p.symbol)}</span>
            <span class="pos-badge ${p.side}">${p.side.toUpperCase()} ${p.leverage}x</span>
            ${pnlHtml}
          </div>
          <div class="pos-meta">Giriş: ${esc(fmtPx(p.entry))} · Marjin: $${esc(p.margin)}${Number.isFinite(px) ? ` · Anlık: ${esc(fmtPx(px))}` : ''}${p.note ? ` · ${esc(p.note)}` : ''}</div>
          <div class="pos-acts">
            <button type="button" class="pos-close" data-pclose="${esc(p.id)}">✓ Kapat → Kasaya İşle</button>
            <button type="button" class="pos-del" data-pdel="${esc(p.id)}" title="Kasaya işlemeden kaldır">Sil</button>
          </div>
        </div>`;
      }).join('');
      positionPanel();
    }

    async function poll() {
      if (state.busy) return;
      state.busy = true;
      try {
        const res = await api('/api/t/pozisyon');
        if (res && Array.isArray(res.items)) {
          state.items = res.items;
          syncDock();
          if (state.open) renderPanel();
          redrawAll();
        }
      } catch { }
      finally { state.busy = false; }
    }

    // Grafik üzerinde canlı pozisyon giriş çizgisi + anlık PnL rozeti
    function drawChart(chart) {
      if (chart.kind !== 'candle' || !chart.g) return;
      const sym = chartSym(chart);
      if (!sym) return;
      const list = state.items.filter(p => p.symbol === sym);
      if (!list.length) return;
      const g = chart.g, c = chart.ctx;
      for (const p of list) {
        const y = g.top1 + (g.hi - p.entry) / (g.hi - g.lo) * (g.bot1 - g.top1);
        if (!Number.isFinite(y) || y < -10 || y > g.bot1 + 10) continue;
        const ry = Math.round(y) + 0.5;
        const px = priceFor(p);
        const calc = calcLivePnl(p, px);
        const col = calc ? (calc.pnlUsd >= 0 ? '#22c993' : '#f6465d') : (p.side === 'long' ? '#22c993' : '#f6465d');
        const bg = calc && calc.pnlUsd < 0 ? 'rgba(54,14,22,0.92)' : 'rgba(10,38,28,0.92)';
        const pnlTxt = calc
          ? ` · ${calc.roePct >= 0 ? '+' : '−'}${Math.abs(calc.roePct).toFixed(1)}% ROE (${calc.pnlUsd >= 0 ? '+' : '−'}$${Math.abs(calc.pnlUsd).toFixed(2)})`
          : '';
        const label = `${p.side.toUpperCase()} ${p.leverage}x · ${fmtPx(p.entry)}${pnlTxt}`;

        c.save();
        c.beginPath();
        c.rect(0, 0, g.plotW, g.bot1 + 3);
        c.clip();
        c.strokeStyle = col;
        c.lineWidth = 1.6;
        c.setLineDash([6, 3]);
        c.beginPath();
        c.moveTo(0, ry);
        c.lineTo(g.plotW, ry);
        c.stroke();
        c.setLineDash([]);

        c.font = '700 10.5px "Cascadia Mono",Consolas,monospace';
        const tw = c.measureText(label).width + 12, th = 17;
        const py = clamp(ry - th / 2, 3, g.bot1 - th - 2);
        c.fillStyle = bg;
        c.strokeStyle = col;
        c.lineWidth = 1;
        c.fillRect(6, py, tw, th);
        c.strokeRect(6.5, py + 0.5, tw - 1, th - 1);
        c.fillStyle = '#fff';
        c.textAlign = 'left';
        c.textBaseline = 'middle';
        c.fillText(label, 12, py + th / 2);
        c.restore();

        // Sağ fiyat ekseninde giriş etiketi
        c.save();
        c.font = '700 11px "Cascadia Mono",Consolas,monospace';
        const s = fmtPx(p.entry), aw = c.measureText(s).width + 8;
        const ay = clamp(y, g.top1 + 8, g.bot1 - 8);
        c.fillStyle = col;
        c.fillRect(Math.round(g.plotW + 1), Math.round(ay - 8), Math.ceil(aw), 16);
        c.fillStyle = '#04120c';
        c.textAlign = 'left';
        c.textBaseline = 'middle';
        c.fillText(s, g.plotW + 5, ay);
        c.restore();
      }
    }

    window.addEventListener('resize', () => {
      const r = dock.getBoundingClientRect();
      placeDock(r.left, r.top, false);
    });

    poll();
    setInterval(poll, 5000);
    return {
      poll,
      drawChart,
      onLiveTick: () => { syncDock(); if (state.open) renderPanel(); },
      onSymbolChange: () => { if (state.open) { prefillEntry(); renderPanel(); } redrawAll(); },
    };
  }

  const api = { create, calcLivePnl, fmtPx };
  globalThis.TerminalPositions = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})();
