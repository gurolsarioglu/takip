'use strict';
// Tarayıcı sekmesinin başlığında canlı fiyat: "SOL 150.49 · −10.15% · Botlar". terminal.html'in ana betiğinden SONRA yüklenir.
// Sekme öndeyken Terminal'in elindeki fiyat okunur. Arkadayken Terminal kendi akışını kapattığı için yalnız başlığa yazan ayrı bir
// /api/t/canli bağlantısı açılır (sunucudaki tek Binance akışı kullanılır; ek REST isteği yok), öne gelince kapanır.
// Fiyat 15 sn'dir yenilenmediyse ya da bağlantı koptuysa eski fiyat gösterilmez, yalnız coin adı kalır. Alarm ve pozisyon koduna dokunmaz.
(() => {
  if (typeof S === 'undefined' || typeof fastest !== 'function') return;
  const STALE = 15e3, MIN_GAP = 1000;
  let es = null, sym = null, px = null, chg = null, at = 0, last = 0, tried = 0;

  function write(force) {
    const now = Date.now(); if (!force && now - last < MIN_GAP) return; last = now;
    if (!S.sym) return;
    let p = null, c = S.tick && S.tick[S.sym] ? S.tick[S.sym][1] : null;
    if (document.hidden) { if (sym === S.sym && now - at < STALE) { p = px; if (chg != null) c = chg; } }
    else if (now - S.liveAt < STALE && S.livePx != null) p = S.livePx;
    else { const f = fastest(), d = f && f.loaded && !f.ch.err ? f.ch.data : null; if (d && d.length) p = d[d.length - 1][4]; }   // canlı akış yokken 5 sn'lik yoklama
    const t = Number.isFinite(p) ? `${short(S.sym)} ${fmtPx(p)}${Number.isFinite(c) ? ' · ' + fmtPct(c) : ''} · Botlar` : `${short(S.sym)} · Botlar Terminal`;
    if (document.title !== t) document.title = t;
  }
  function close() { if (es) { es.close(); es = null; } }
  function open() {
    close(); if (!document.hidden || !S.sym || typeof EventSource === 'undefined') return;
    tried = Date.now(); const me = es = new EventSource(`/api/t/canli?symbol=${S.sym}`); sym = S.sym;
    px = S.livePx; at = S.livePx != null ? Date.now() : 0; chg = null;
    me.onmessage = e => {
      if (es !== me) return;
      let k; try { k = JSON.parse(e.data); } catch { return; }
      if (!k || k.s !== sym) return;
      if (k.typ === 't') { if (k.P != null) chg = k.P; if (k.c != null) { px = k.c; at = Date.now(); } }
      else if (!k.typ && Number.isFinite(k.c)) { px = k.c; at = Date.now(); }
      else return;
      write();
    };
    me.onerror = () => { if (es === me) { at = 0; write(true); } };   // tarayıcı kendisi yeniden bağlanır
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) open(); else close(); write(true); });
  setInterval(() => { if (document.hidden && es && (sym !== S.sym || es.readyState === 2 && Date.now() - tried > 30e3)) open(); write(); }, 1000);   // readyState 2: sunucu reddetti, 30 sn sonra yeniden dene
  if (document.hidden) open();
  write(true);
})();
