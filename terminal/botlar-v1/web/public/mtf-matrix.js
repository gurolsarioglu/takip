'use strict';
// Botlar Terminal — 4 Zaman Dilimi (MTF) Gösterge Matrisi saf hesap motoru (DOM bağımsız).
// Mevcut terminal-indicators.js oturumlarından okur; ek Binance isteği atmaz.
// Testler: node db/test-mtf-matrix.cjs
(function () {
  const TFL = { '1m': '1dk', '5m': '5dk', '15m': '15dk', '1h': '1s', '4h': '4s', '1d': '1g', '1w': '1h', '1M': '1ay' };
  const isFin = v => typeof v === 'number' && Number.isFinite(v);

  function lastFinite(arr) {
    if (!arr || !arr.length) return NaN;
    for (let i = arr.length - 1; i >= 0; i--) {
      if (isFin(arr[i])) return arr[i];
    }
    return NaN;
  }

  function fmtPx(p) {
    if (!isFin(p)) return '—';
    if (p === 0) return '0';
    const a = Math.abs(p);
    let s = a >= 1e-7 ? p.toPrecision(a >= 1e5 ? 7 : 6) : p.toFixed(12);
    if (/e/i.test(s)) s = p.toFixed(12);
    if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
    return s;
  }

  function fmtSigned(v, dec = 1) {
    if (!isFin(v)) return '—';
    const a = Math.abs(v);
    if (a < Math.pow(10, -dec) / 2) return (0).toFixed(dec);
    return (v > 0 ? '+' : '−') + a.toFixed(dec);
  }

  function findRecentCross(marks, lookback = 3) {
    if (!marks || !marks.length) return null;
    const n = marks.length;
    const lim = Math.min(lookback, n);
    for (let ago = 0; ago < lim; ago++) {
      const v = marks[n - 1 - ago];
      if (v === 1 || v === -1) return { dir: v, ago, live: ago === 0 };
    }
    return null;
  }

  function readPane(pane) {
    const i = pane && Number.isInteger(pane.i) ? pane.i : 0;
    const tf = (pane && pane.tf) || '';
    const label = (pane && pane.label) || TFL[tf] || tf || '—';
    const data = pane && Array.isArray(pane.data) ? pane.data : [];
    const ind = pane && pane.indicators ? pane.indicators : null;
    const ready = data.length > 0 && ind && typeof ind.get === 'function';

    const empty = {
      i, tf, label, ready: false,
      rsi: { val: NaN, sma: NaN, text: '—', tone: 'neu', tip: `${label} RSI: veri yok` },
      srsi: { val: NaN, d: NaN, text: '—', tone: 'neu', tip: `${label} SRSI: veri yok` },
      wt: { val: NaN, wt2: NaN, text: '—', tone: 'neu', tip: `${label} WT: veri yok` },
      wtCross: { dir: 0, ago: -1, live: false, text: '—', tone: 'neu', tip: `${label} WT Cross: son 3 mumda kesişim yok` },
      dema: { val: NaN, pct: NaN, text: '—', tone: 'neu', tip: `${label} DEMA 9: veri yok` },
      zone: 'neu',
      osVotes: 0,
      obVotes: 0,
    };
    if (!ready) return empty;

    const rsiRes = ind.get('rsi');
    const rsiVal = rsiRes && rsiRes.series ? lastFinite(rsiRes.series[0]) : NaN;
    const rsiSma = rsiRes && rsiRes.series ? lastFinite(rsiRes.series[1]) : NaN;
    const rsiTone = !isFin(rsiVal) ? 'neu' : rsiVal <= 30 ? 'os' : rsiVal >= 70 ? 'ob' : 'neu';

    const srsiRes = ind.get('srsi');
    const srsiK = srsiRes && srsiRes.series ? lastFinite(srsiRes.series[0]) : NaN;
    const srsiD = srsiRes && srsiRes.series ? lastFinite(srsiRes.series[1]) : NaN;
    const srsiTone = !isFin(srsiK) ? 'neu' : srsiK <= 20 ? 'os' : srsiK >= 80 ? 'ob' : 'neu';

    const wtRes = ind.get('wt');
    const wt1 = wtRes && wtRes.series ? lastFinite(wtRes.series[0]) : NaN;
    const wt2 = wtRes && wtRes.series ? lastFinite(wtRes.series[1]) : NaN;
    const wtTone = !isFin(wt1) ? 'neu' : wt1 <= -60 ? 'os' : wt1 >= 60 ? 'ob' : 'neu';

    const cross = wtRes && wtRes.marks ? findRecentCross(wtRes.marks, 3) : null;
    let wtCross = empty.wtCross;
    if (cross) {
      const up = cross.dir > 0;
      const arrow = up ? '▲' : '▼';
      const text = cross.live ? `${arrow} canlı` : `${arrow} ${cross.ago}m`;
      const tone = cross.live ? (up ? 'os-soft' : 'ob-soft') : (up ? 'os' : 'ob');
      const ageDesc = cross.live
        ? 'canlı (kapanmamış mum — değişebilir)'
        : `${cross.ago} mum önce (kapanmış)`;
      wtCross = {
        dir: cross.dir,
        ago: cross.ago,
        live: cross.live,
        text,
        tone,
        tip: `${label} WT Cross: ${up ? 'Yukarı' : 'Aşağı'} · ${ageDesc}`,
      };
    }

    const demaRes = ind.get('dema');
    const demaVal = demaRes && demaRes.dema ? lastFinite(demaRes.dema) : NaN;
    const lastRow = data[data.length - 1];
    const close = lastRow && isFin(lastRow[4]) ? lastRow[4] : NaN;
    const demaPct = isFin(demaVal) && demaVal > 0 && isFin(close) ? (close / demaVal - 1) * 100 : NaN;
    const demaTone = !isFin(demaPct) ? 'neu' : demaPct >= 0.05 ? 'up' : demaPct <= -0.05 ? 'dn' : 'neu';

    const osVotes = (rsiTone === 'os' ? 1 : 0) + (srsiTone === 'os' ? 1 : 0) + (wtTone === 'os' ? 1 : 0);
    const obVotes = (rsiTone === 'ob' ? 1 : 0) + (srsiTone === 'ob' ? 1 : 0) + (wtTone === 'ob' ? 1 : 0);
    const zone = osVotes >= 2 ? 'os' : obVotes >= 2 ? 'ob' : 'neu';

    return {
      i,
      tf,
      label,
      ready: isFin(rsiVal) || isFin(srsiK) || isFin(wt1) || isFin(demaPct),
      rsi: {
        val: rsiVal,
        sma: rsiSma,
        text: isFin(rsiVal) ? rsiVal.toFixed(1) : '—',
        tone: rsiTone,
        tip: isFin(rsiVal)
          ? `${label} RSI(14): ${rsiVal.toFixed(1)}${isFin(rsiSma) ? ` · SMA(14): ${rsiSma.toFixed(1)}` : ''}${rsiTone === 'os' ? ' · Aşırı Satım' : rsiTone === 'ob' ? ' · Aşırı Alım' : ''}`
          : `${label} RSI: yetersiz mum`,
      },
      srsi: {
        val: srsiK,
        d: srsiD,
        text: isFin(srsiK) ? srsiK.toFixed(1) : '—',
        tone: srsiTone,
        tip: isFin(srsiK)
          ? `${label} SRSI K: ${srsiK.toFixed(1)}${isFin(srsiD) ? ` · D: ${srsiD.toFixed(1)}` : ''}${srsiTone === 'os' ? ' · Aşırı Satım' : srsiTone === 'ob' ? ' · Aşırı Alım' : ''}`
          : `${label} SRSI: yetersiz mum`,
      },
      wt: {
        val: wt1,
        wt2,
        text: fmtSigned(wt1, 1),
        tone: wtTone,
        tip: isFin(wt1)
          ? `${label} WT1: ${fmtSigned(wt1, 1)}${isFin(wt2) ? ` · WT2: ${fmtSigned(wt2, 1)}` : ''}${wtTone === 'os' ? ' · Aşırı Satım' : wtTone === 'ob' ? ' · Aşırı Alım' : ''}`
          : `${label} WT: yetersiz mum`,
      },
      wtCross,
      dema: {
        val: demaVal,
        pct: demaPct,
        text: isFin(demaPct) ? fmtSigned(demaPct, 2) + '%' : '—',
        tone: demaTone,
        tip: isFin(demaPct)
          ? `${label} Fiyat vs DEMA 9: ${fmtSigned(demaPct, 2)}% (DEMA: ${fmtPx(demaVal)})`
          : `${label} DEMA 9: yetersiz mum`,
      },
      zone,
      osVotes,
      obVotes,
    };
  }

  function computeMatrix(panes) {
    const cols = Array.isArray(panes) ? panes.map(readPane) : [];
    const total = cols.length;
    const readyCount = cols.filter(c => c.ready).length;
    const osCount = cols.filter(c => c.zone === 'os').length;
    const obCount = cols.filter(c => c.zone === 'ob').length;

    let summary = { label: 'Yükleniyor…', tone: 'neu', osCount, obCount, readyCount, total, tip: 'En az 2 gösterge (RSI/SRSI/WT) uç bölgedeyse o dilim aşırı satım/alım sayılır.' };
    if (readyCount > 0) {
      if (osCount >= 3 && osCount >= obCount) {
        summary = { ...summary, label: `${osCount}/${total} Aşırı Satım`, tone: 'os' };
      } else if (obCount >= 3 && obCount > osCount) {
        summary = { ...summary, label: `${obCount}/${total} Aşırı Alım`, tone: 'ob' };
      } else if (osCount >= 2 && osCount > obCount) {
        summary = { ...summary, label: `${osCount}/${total} Satım`, tone: 'os-soft' };
      } else if (obCount >= 2 && obCount > osCount) {
        summary = { ...summary, label: `${obCount}/${total} Alım`, tone: 'ob-soft' };
      } else {
        summary = { ...summary, label: 'Nötr', tone: 'neu' };
      }
    }

    const rows = [
      { key: 'rsi', label: 'RSI', cells: cols.map(c => c.rsi) },
      { key: 'srsi', label: 'SRSI', cells: cols.map(c => c.srsi) },
      { key: 'wt', label: 'WT', cells: cols.map(c => c.wt) },
      { key: 'wtCross', label: 'WT X', cells: cols.map(c => c.wtCross) },
      { key: 'dema', label: 'DEMA9', cells: cols.map(c => c.dema) },
    ];

    return { cols, rows, summary };
  }

  const api = Object.freeze({ TFL, readPane, computeMatrix, findRecentCross, fmtSigned });
  globalThis.TerminalMtfMatrix = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})();
