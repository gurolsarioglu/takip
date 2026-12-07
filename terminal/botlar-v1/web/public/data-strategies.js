'use strict';
// Türev veri ekranı yerleşik stratejileri (DOM / Canvas / ağ bağımsız).
// İlk strateji: "Düşüş Başlangıcı" (Zirve Dağıtım — OI para çıkışı + Funding şişme/soğuma + Balina/Kalabalık ayrışması + Basis daralması + Taker satış).
(function () {
  const { DataStrategyRegistry, resolveLiveFundingTime } = typeof module === 'object' && module.exports
    ? require('./data-engine.js')
    : globalThis.TerminalDataEngine;

  const isN = Number.isFinite;
  const HOUR_MS = 3600e3;
  const DAY_MS = 864e5;
  const MIN_POINTS = 5;

  const PROFILES = Object.freeze({
    siki: Object.freeze({
      lookbackHours: null,
      oiDropMinPct: 5.0,
      frPeakMinPct: 0.15,
      frCoolMinRatio: 0.25,
      whaleLongMinPct: 58,
      crowdLongMaxPct: 42,
      whaleSpreadMin: 12,
      whaleUnwindMin: 2.0,
      basisPeakMinPct: 0.25,
      basisNarrowRatio: 0.40,
      takerRatioMax: 0.93,
    }),
    dengeli: Object.freeze({
      lookbackHours: null,
      oiDropMinPct: 3.0,
      frPeakMinPct: 0.10,
      frCoolMinRatio: 0.20,
      whaleLongMinPct: 55,
      crowdLongMaxPct: 45,
      whaleSpreadMin: 10,
      whaleUnwindMin: 1.5,
      basisPeakMinPct: 0.15,
      basisNarrowRatio: 0.35,
      takerRatioMax: 0.95,
    }),
    erken: Object.freeze({
      lookbackHours: null,
      oiDropMinPct: 1.5,
      frPeakMinPct: 0.05,
      frCoolMinRatio: 0.15,
      whaleLongMinPct: 52,
      crowdLongMaxPct: 48,
      whaleSpreadMin: 6,
      whaleUnwindMin: 0.8,
      basisPeakMinPct: 0.08,
      basisNarrowRatio: 0.25,
      takerRatioMax: 0.98,
    }),
  });

  const PARAM_META = Object.freeze([
    { key: 'lookbackHours', label: 'Bakış penceresi (saat)', placeholder: 'Oto', min: 1, max: 720, step: 1, nullable: true },
    { key: 'oiDropMinPct', label: 'OI zirveden düşüş (%)', min: 0.5, max: 50, step: 0.5 },
    { key: 'frPeakMinPct', label: 'Funding zirve eşiği (%)', min: 0.01, max: 2.0, step: 0.01 },
    { key: 'frCoolMinRatio', label: 'Funding soğuma oranı (0–1)', min: 0.05, max: 0.95, step: 0.05 },
    { key: 'whaleLongMinPct', label: 'Balina min. Long (%)', min: 50, max: 90, step: 1 },
    { key: 'crowdLongMaxPct', label: 'Kalabalık maks. Long (%)', min: 10, max: 55, step: 1 },
    { key: 'whaleSpreadMin', label: 'Balina–Kalabalık farkı (puan)', min: 2, max: 50, step: 1 },
    { key: 'whaleUnwindMin', label: 'Balina zirveden çıkış (puan)', min: 0.2, max: 25, step: 0.2 },
    { key: 'basisPeakMinPct', label: 'Basis zirve eşiği (%)', min: 0.02, max: 5.0, step: 0.01 },
    { key: 'basisNarrowRatio', label: 'Basis daralma oranı (0–1)', min: 0.05, max: 0.95, step: 0.05 },
    { key: 'takerRatioMax', label: 'Taker B/S teyit maks.', min: 0.5, max: 1.0, step: 0.01 },
  ]);

  const fmt1 = v => isN(v) ? v.toFixed(1).replace('.', ',') : '—';
  const fmt2 = v => isN(v) ? v.toFixed(2).replace('.', ',') : '—';
  const fmtSigned = (v, d = 2) => isN(v) ? `${v >= 0 ? '+' : ''}${v.toFixed(d).replace('.', ',')}` : '—';

  function sliceWindow(rows, hours, colCheck) {
    if (!Array.isArray(rows) || !rows.length) return [];
    const valid = rows.filter(r => Array.isArray(r) && isN(r[0]) && (colCheck == null || isN(r[colCheck])));
    if (!valid.length) return [];
    const lastT = valid[valid.length - 1][0];
    const minT = lastT - hours * HOUR_MS;
    return valid.filter(r => r[0] >= minT);
  }

  function findPeak(rows, col) {
    let idx = -1, val = -Infinity;
    for (let i = 0; i < rows.length; i++) {
      const v = rows[i][col];
      if (isN(v) && v >= val) { val = v; idx = i; }
    }
    return { idx, val, t: idx >= 0 ? rows[idx][0] : null };
  }

  function analyzeDususBaslangici(ds, p, ctx) {
    const lb = ctx.lookbackHours;
    const missing = [];
    const conditions = [];
    const annotations = { oi: [], fr: [], topPos: [], topAcc: [], globAcc: [], basis: [], taker: [] };
    const summaryParts = [];

    // 1. OI Para Çıkışı (25 puan)
    {
      const rows = sliceWindow(ds.oi, lb).filter(r => isN(r[1]) && isN(r[2]) && r[1] > 0 && r[2] > 0);
      if (rows.length < MIN_POINTS) {
        missing.push('oi');
        conditions.push({ id: 'oi-exit', chart: 'oi', label: 'OI Çıkışı', status: 'missing', score: 0, maxScore: 25, detail: 'Yeterli OI verisi yok', metrics: {} });
      } else {
        const n = rows.length;
        const last = rows[n - 1];
        const prev2 = rows[n - 3];
        const pkQ = findPeak(rows, 1);
        const pkU = findPeak(rows, 2);
        const qtyDrop = pkQ.val > 0 ? (pkQ.val - last[1]) / pkQ.val * 100 : 0;
        const usdDrop = pkU.val > 0 ? (pkU.val - last[2]) / pkU.val * 100 : 0;
        const qtyDown = pkQ.idx <= n - 3 && last[1] < prev2[1];
        const usdDown = pkU.idx <= n - 3 && last[2] < prev2[2];
        const qtyOk = qtyDown && qtyDrop >= p.oiDropMinPct;
        const usdOk = usdDown && usdDrop >= p.oiDropMinPct;

        let status = 'fail', score = 0;
        if (qtyOk && usdOk) {
          status = 'pass'; score = 25;
        } else if ((qtyOk || usdOk) || (qtyDown && usdDown && qtyDrop >= p.oiDropMinPct * 0.5 && usdDrop >= p.oiDropMinPct * 0.5)) {
          status = 'warn'; score = 12;
        }
        const detail = status === 'pass'
          ? `OI adet -%${fmt1(qtyDrop)} · USD -%${fmt1(usdDrop)} (para çıkışı)`
          : status === 'warn'
            ? `Kısmi OI gevşemesi: adet -%${fmt1(qtyDrop)} · USD -%${fmt1(usdDrop)}`
            : `OI zirveden belirgin çıkış yok (adet -%${fmt1(qtyDrop)}, USD -%${fmt1(usdDrop)})`;
        conditions.push({ id: 'oi-exit', chart: 'oi', label: 'OI Çıkışı', status, score, maxScore: 25, detail, metrics: { qtyDrop, usdDrop, qtyDown, usdDown } });
        if (status !== 'fail') {
          summaryParts.push(`OI -%${fmt1(usdDrop)} (adet -%${fmt1(qtyDrop)})`);
          const tone = status === 'pass' ? 'dn' : 'warn';
          annotations.oi.push({ type: 'point', t: pkU.t, y: pkU.val, axis: 'right', text: 'OI Zirve', tone });
          if (pkU.t !== last[0]) {
            annotations.oi.push({ type: 'arrow', t1: pkU.t, y1: pkU.val, t2: last[0], y2: last[2], axis: 'right', text: `OI -%${fmt1(qtyDrop)} / USD -%${fmt1(usdDrop)}`, tone });
          }
        }
      }
    }

    // 2. Funding Rate Aşırı Long Şişmesi & Dönüş (25 puan)
    {
      annotations.fr.push({ type: 'hline', y: p.frPeakMinPct, axis: 'right', text: `Eşik ${fmtSigned(p.frPeakMinPct)}%`, tone: 'warn' });
      const frWindowH = Math.max(14 * 24, lb);
      const base = ds.fr.filter(r => Array.isArray(r) && isN(r[0]) && isN(r[1]));
      const combined = base.map(r => [r[0], r[1]]);
      if (ds.liveFr && isN(ds.liveFr.ratePct)) {
        const lastHistT = combined.length ? combined[combined.length - 1][0] : null;
        const liveT = resolveLiveFundingTime(ds.liveFr, lastHistT);
        if (isN(liveT) && (!combined.length || liveT > combined[combined.length - 1][0])) {
          combined.push([liveT, ds.liveFr.ratePct]);
        }
      }
      const rows = sliceWindow(combined, frWindowH, 1);
      if (rows.length < MIN_POINTS) {
        missing.push('fr');
        conditions.push({ id: 'fr-exhaustion', chart: 'fr', label: 'Funding Şişme→Dönüş', status: 'missing', score: 0, maxScore: 25, detail: 'Yeterli Funding geçmişi yok', metrics: {} });
      } else {
        const pk = findPeak(rows, 1);
        const last = rows[rows.length - 1];
        const frPeak = pk.val, frNow = last[1];
        let status = 'fail', score = 0;
        if (frPeak >= p.frPeakMinPct) {
          if (frNow <= frPeak * (1 - p.frCoolMinRatio) || frNow < 0) {
            status = 'pass'; score = 25;
          } else {
            status = 'warn'; score = 12;
          }
        }
        const detail = status === 'pass'
          ? `Funding ${fmtSigned(frPeak)}% zirveden ${fmtSigned(frNow)}%'e soğudu`
          : status === 'warn'
            ? `Funding ${fmtSigned(frPeak)}% aşırı şişme var, dönüş bekleniyor (güncel ${fmtSigned(frNow)}%)`
            : `Funding zirvesi ${fmtSigned(frPeak)}% (eşik ${fmtSigned(p.frPeakMinPct)}% altında)`;
        conditions.push({ id: 'fr-exhaustion', chart: 'fr', label: 'Funding Şişme→Dönüş', status, score, maxScore: 25, detail, metrics: { frPeak, frNow } });
        if (status !== 'fail') {
          const tone = status === 'pass' ? 'dn' : 'warn';
          summaryParts.push(status === 'pass'
            ? `Funding ${fmtSigned(frPeak)}%→${fmtSigned(frNow)}% soğudu`
            : `Funding ${fmtSigned(frPeak)}% şişme`);
          annotations.fr.push({ type: 'point', t: pk.t, y: frPeak, axis: 'right', text: `Zirve ${fmtSigned(frPeak)}%`, tone });
          if (status === 'pass' && pk.t !== last[0]) {
            annotations.fr.push({ type: 'arrow', t1: pk.t, y1: frPeak, t2: last[0], y2: frNow, axis: 'right', text: `${fmtSigned(frPeak)}% → ${fmtSigned(frNow)}%`, tone });
          }
        }
      }
    }

    // 3. Balina vs Kalabalık & Büyük Çıkışı (20 puan)
    {
      const posRows = sliceWindow(ds.topPos, lb, 1);
      const globRows = sliceWindow(ds.globAcc, lb, 1);
      const missPos = posRows.length < MIN_POINTS;
      const missGlob = globRows.length < MIN_POINTS;
      if (missPos || missGlob) {
        if (missPos) missing.push('topPos');
        if (missGlob) missing.push('globAcc');
        conditions.push({ id: 'whale-crowd', chart: 'topPos', label: 'Balina vs Kalabalık', status: 'missing', score: 0, maxScore: 20, detail: 'Yeterli Long/Short verisi yok', metrics: {} });
      } else {
        const pk = findPeak(posRows, 1);
        const posLast = posRows[posRows.length - 1];
        const globLast = globRows[globRows.length - 1];
        const posPeak = pk.val, posNow = posLast[1], globNow = globLast[1];
        const spread = posNow - globNow;
        const unwind = posPeak - posNow;
        const diverged = (posPeak >= p.whaleLongMinPct && globNow <= p.crowdLongMaxPct) || spread >= p.whaleSpreadMin;

        let status = 'fail', score = 0;
        if (diverged && unwind >= p.whaleUnwindMin) {
          status = 'pass'; score = 20;
        } else if (diverged) {
          status = 'warn'; score = 10;
        }
        const crowdShort = 100 - globNow;
        const detail = status === 'pass'
          ? `Büyük %${fmt1(posPeak)}→%${fmt1(posNow)} L çıkıyor · Kalabalık %${fmt1(crowdShort)} S`
          : status === 'warn'
            ? `Balina %${fmt1(posNow)} L vs Kalabalık %${fmt1(crowdShort)} S (çıkış izleniyor)`
            : `Belirgin balina–kalabalık ayrışması yok (fark ${fmtSigned(spread, 1)} puan)`;
        conditions.push({ id: 'whale-crowd', chart: 'topPos', label: 'Balina vs Kalabalık', status, score, maxScore: 20, detail, metrics: { posPeak, posNow, globNow, spread, unwind } });
        if (status !== 'fail') {
          const tone = status === 'pass' ? 'dn' : 'warn';
          summaryParts.push(`Büyük %${fmt1(posNow)} L vs Kalabalık %${fmt1(crowdShort)} S`);
          if (status === 'pass' && pk.t !== posLast[0]) {
            annotations.topPos.push({ type: 'arrow', t1: pk.t, y1: posPeak, t2: posLast[0], y2: posNow, axis: 'left', text: `Büyük %${fmt1(posPeak)}→%${fmt1(posNow)} L`, tone });
          } else {
            annotations.topPos.push({ type: 'point', t: pk.t, y: posPeak, axis: 'left', text: `Balina %${fmt1(posPeak)} L`, tone });
          }
          const gLastT = globLast[0];
          const fallbackIdx = Math.max(0, globRows.length - Math.min(4, globRows.length));
          const zoneT1 = pk.t < gLastT ? pk.t : globRows[fallbackIdx][0];
          if (zoneT1 < gLastT) {
            annotations.globAcc.push({ type: 'zone', t1: zoneT1, t2: gLastT, text: `Büyük %${fmt1(posNow)} L vs Kalabalık %${fmt1(crowdShort)} S`, tone });
          }
        }
      }
    }

    // 4. Basis — Vadeli Coşku Soğuması (20 puan)
    {
      const rows = sliceWindow(ds.basis, lb, 4);
      if (rows.length < MIN_POINTS) {
        missing.push('basis');
        conditions.push({ id: 'basis-cooling', chart: 'basis', label: 'Basis Daralması', status: 'missing', score: 0, maxScore: 20, detail: 'Basis verisi yok', metrics: {} });
      } else {
        const n = rows.length;
        const pk = findPeak(rows, 4);
        const last = rows[n - 1];
        const basisPeak = pk.val, basisNow = last[4];
        let status = 'fail', score = 0;
        if (basisPeak >= p.basisPeakMinPct) {
          if (pk.idx <= n - 2 && (basisNow <= basisPeak * (1 - p.basisNarrowRatio) || basisNow <= 0)) {
            status = 'pass'; score = 20;
          } else if (pk.idx <= n - 2 && basisNow < basisPeak * 0.85) {
            status = 'warn'; score = 12;
          } else {
            status = 'warn'; score = 8;
          }
        }
        const detail = status === 'pass'
          ? `Basis %${fmt2(basisPeak)} → %${fmt2(basisNow)} daraldı`
          : status === 'warn' && score === 12
            ? `Basis %${fmt2(basisPeak)} → %${fmt2(basisNow)} gevşemeye başladı`
            : status === 'warn'
              ? `Vadeli coşku yüksek (%${fmt2(basisPeak)}), daralma bekleniyor`
              : `Basis coşkusu düşük (zirve %${fmt2(basisPeak)})`;
        conditions.push({ id: 'basis-cooling', chart: 'basis', label: 'Basis Daralması', status, score, maxScore: 20, detail, metrics: { basisPeak, basisNow } });
        if (status !== 'fail') {
          const tone = status === 'pass' ? 'dn' : 'warn';
          summaryParts.push(status === 'pass'
            ? `Basis %${fmt2(basisPeak)}→%${fmt2(basisNow)} daraldı`
            : `Basis %${fmt2(basisNow)} yüksek`);
          annotations.basis.push({ type: 'point', t: pk.t, y: basisPeak, axis: 'right', text: `Basis %${fmt2(basisPeak)}`, tone });
          if (pk.t !== last[0] && (status === 'pass' || score === 12)) {
            annotations.basis.push({ type: 'arrow', t1: pk.t, y1: basisPeak, t2: last[0], y2: basisNow, axis: 'right', text: `%${fmt2(basisPeak)} → %${fmt2(basisNow)}`, tone });
          }
        }
      }
    }

    // 5. Taker Buy/Sell Volume — Satış Baskısı Teyidi (10 puan)
    {
      const rows = sliceWindow(ds.taker, lb, 3);
      if (rows.length < MIN_POINTS) {
        missing.push('taker');
        conditions.push({ id: 'taker-sell', chart: 'taker', label: 'Taker Satış', status: 'missing', score: 0, maxScore: 10, detail: 'Yeterli Taker verisi yok', metrics: {} });
      } else {
        const tailN = Math.min(4, rows.length);
        const tail = rows.slice(-tailN);
        const avgRatio = tail.reduce((s, r) => s + r[3], 0) / tail.length;
        let status = 'fail', score = 0;
        if (avgRatio <= p.takerRatioMax) {
          status = 'pass'; score = 10;
        } else if (avgRatio < 1.0) {
          status = 'warn'; score = 5;
        }
        const detail = status === 'pass'
          ? `Son ${tailN} bar Taker B/S ort. ${fmt2(avgRatio)} (satış baskısı)`
          : status === 'warn'
            ? `Hafif satış eğilimi (Taker B/S ${fmt2(avgRatio)})`
            : `Alıcı baskın (Taker B/S ${fmt2(avgRatio)})`;
        conditions.push({ id: 'taker-sell', chart: 'taker', label: 'Taker Satış', status, score, maxScore: 10, detail, metrics: { avgRatio } });
        if (status !== 'fail') {
          const tone = status === 'pass' ? 'dn' : 'warn';
          summaryParts.push(`Taker B/S ${fmt2(avgRatio)}`);
          annotations.taker.push({ type: 'zone', t1: tail[0][0], t2: tail[tail.length - 1][0], text: `Satış baskısı R=${fmt2(avgRatio)}`, tone });
        }
      }
    }

    // Eksik veri normalizasyonu ve karar seviyesi
    const availableMax = conditions.reduce((s, c) => s + (c.status === 'missing' ? 0 : c.maxScore), 0);
    const rawScore = conditions.reduce((s, c) => s + c.score, 0);
    const score = availableMax > 0 ? Math.round(rawScore / availableMax * 100) : 0;

    const coreIds = new Set(['oi-exit', 'fr-exhaustion', 'whale-crowd', 'basis-cooling']);
    let corePassed = 0, coreWarned = 0;
    for (const c of conditions) {
      if (!coreIds.has(c.id)) continue;
      if (c.status === 'pass') corePassed++;
      else if (c.status === 'warn') coreWarned++;
    }

    let level = 'none', label = 'KOŞUL YOK';
    if (availableMax > 0) {
      if (score >= 70 && corePassed >= 3) {
        level = 'strong'; label = 'GÜÇLÜ DÜŞÜŞ SİNYALİ';
      } else if (score >= 50 && (corePassed >= 2 || (corePassed >= 1 && coreWarned >= 2))) {
        level = 'early'; label = 'ERKEN DÜŞÜŞ UYARISI';
      } else if (score >= 20 || coreWarned >= 2) {
        level = 'watch'; label = 'İZLEMEDE / ŞİŞME';
      }
    }

    const summary = summaryParts.length
      ? summaryParts.join(' · ')
      : 'Seçili zaman diliminde belirgin düşüş başlangıcı koşulu yok.';

    return {
      direction: 'SHORT',
      score,
      level,
      label,
      summary,
      missing,
      conditions,
      annotations,
    };
  }

  const registry = new DataStrategyRegistry();
  registry.register({
    id: 'dusus-baslangici',
    name: 'Düşüş Başlangıcı',
    direction: 'SHORT',
    description: 'OI para çıkışı + Funding aşırı şişme/soğuma + Balina/Kalabalık ayrışması + Basis daralması + Taker satış teyidi',
    defaults: PROFILES.dengeli,
    profiles: PROFILES,
    analyze: analyzeDususBaslangici,
  });

  const api = { registry, PROFILES, PARAM_META, DAY_MS };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.TerminalDataStrategies = api;
})();
