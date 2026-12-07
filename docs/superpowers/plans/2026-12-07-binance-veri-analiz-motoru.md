# Binance Vadeli Veri Ekranı ve Modüler Analiz Motoru Uygulama Planı

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** İzleme listesindeki her coinin yanına tek tıkla açılan bir Veri Analizi ikonu eklemek; ikinci monitöre taşınabilen bağımsız `veri.html` penceresinde Binance Vadeli Data sekmesindeki 7 türev grafiğini kademeli göstermek ve DOM'dan bağımsız modüler strateji motoruyla ilk strateji olan **Düşüş Başlangıcı** analizini grafiklerin üstüne işlemek.

**Architecture:** Mevcut `botlar-v1` kurallarına uygun olarak sıfır derleme adımlı Vanilla JS + Canvas 2D + `web/terminal.cjs` tek Binance hız-sınır kuyruğu mimarisi korunur. İş mantığı 4 ayrık katmana bölünür: (1) `web/terminal.cjs` parçalı/önbellekli `/api/t/veri` API'si, (2) `web/public/data-engine.js` & `data-strategies.js` DOM'suz saf analiz motoru (tarayıcı + Node `require`), (3) `web/public/veri-charts.js` 6+1 görünüm pencereli Canvas çizicisi, (4) `veri.html`/`veri.css` bağımsız pencere + `terminal.html` izleme listesi ikonu.

**Tech Stack:** Node.js 24 (`node:http`, `node:test`, `node:assert`), Vanilla JS (ES2022), HTML5 Canvas 2D, CSS custom properties, `BroadcastChannel`, `localStorage`.  
**Spec Referansı:** `docs/superpowers/specs/2026-12-07-binance-veri-analiz-motoru-design.md`

---

## Dosya Haritası

| İşlem | Dosya | Sorumluluk |
|---|---|---|
| Modify | `terminal/botlar-v1/web/terminal.cjs` | `send1()` `httpStatus` alanı + `GET /api/t/veri?symbol&period&part&limit` (7 parça, ortak önbellek, `basis` HTTP 400 toleransı) |
| Modify | `terminal/botlar-v1/db/test-terminal.cjs` | `/api/t/veri` tüm 7 parça, önbellek paylaşımı, 400/503 ve 700 ms hız sınırı testleri |
| Create | `terminal/botlar-v1/web/public/data-engine.js` | `TerminalDataEngine`: `DataStrategyRegistry`, `DataAnalysisSession`, `defaultLookback`, `resolveLiveFundingTime` |
| Create | `terminal/botlar-v1/web/public/data-strategies.js` | `TerminalDataStrategies`: `dusus-baslangici` stratejisi (`siki`/`dengeli`/`erken` profilleri, 5 koşul, anotasyonlar) |
| Create | `terminal/botlar-v1/db/test-data-engine.cjs` | Motor + `dusus-baslangici` + `veri-charts.js` saf yardımcı birim testleri (`node --test`) |
| Create | `terminal/botlar-v1/web/public/veri-charts.js` | `TerminalVeriCharts`: 7 grafik Canvas 2D çizicisi, 6+1 zoom/pan, ortak crosshair, anotasyon katmanı |
| Create | `terminal/botlar-v1/web/public/veri.css` | Bağımsız `veri.html` koyu/siyah tema değişkenleri ve responsive 2 sütunlu ızgara stilleri |
| Create | `terminal/botlar-v1/web/public/veri.html` | Bağımsız ikinci ekran penceresi: üst çubuk, karar şeridi, 7 kart, progresif yükleme, `BroadcastChannel`, pencere konumu |
| Modify | `terminal/botlar-v1/web/public/terminal.html` | `renderList()` içine satır içi `.vbtn` Veri ikonu, `applyCols()` `52→68`, `#wl` tıklama ve `openVeriWin()` |
| Modify | `terminal/botlar-v1/web/public/terminal-ek.css` | `.nmw` ve `.vbtn` izleme listesi ikon stilleri |

---

### Task 1: Sunucu Parçalı Veri Ucu (`/api/t/veri`) — `web/terminal.cjs`

**Files:**
- Modify: `terminal/botlar-v1/web/terminal.cjs:6-10, 82-86, 137-205, 400-431`
- Test: `terminal/botlar-v1/db/test-terminal.cjs`

- [ ] **Step 1: `db/test-terminal.cjs` dosyasına `/api/t/veri` için başarısız test bloğu ekle**

`db/test-terminal.cjs` içindeki `env()` içindeki varsayılan `route` içine `takerlongshortRatio` ve `basis` mock yanıtlarını, dosyanın sonundaki `Tarama` bölümünden hemen sonra da `section('Veri ekranı (/api/t/veri)')` testlerini ekle:

```js
// env() içindeki route'a eklenecek 2 satır:
if (u.pathname === '/futures/data/takerlongshortRatio') return resp(200, [{ buySellRatio: '0.85', buyVol: '100', sellVol: '117.6', timestamp: T - 3600e3 }, { buySellRatio: '1.12', buyVol: '200', sellVol: '178.5', timestamp: T }]);
if (u.pathname === '/futures/data/basis') return resp(200, [{ indexPrice: '100', futuresPrice: '100.47', basis: '0.47', basisRate: '0.0047', timestamp: T - 3600e3 }, { indexPrice: '100', futuresPrice: '100.19', basis: '0.19', basisRate: '0.0019', timestamp: T }]);
```

Ve `section('Veri ekranı (/api/t/veri)')`:
```js
  section('Veri ekranı (/api/t/veri)');
  {
    const E = env();
    ok((await E.call('/api/t/veri?symbol=BTCUSDT&period=1h&part=yok')).code === 400, 'veri: geçersiz part → 400');
    ok((await E.call('/api/t/veri?symbol=BTCUSDT&period=3m&part=oi')).code === 400, 'veri: geçersiz period → 400');
    ok((await E.call('/api/t/veri?symbol=!&period=1h&part=oi')).code === 400, 'veri: geçersiz sembol → 400');
    ok((await E.call('/api/t/veri?symbol=BTCUSDT&part=oi')).code === 400, 'veri: period zorunlu (fr dışı) → 400');
    ok(E.calls.length === 0, 'veri: geçersiz isteklerde Binance\'e gidilmedi');

    // oi: /api/t/oi (limit=500) ile ortak önbellek + >10 satırla limit=10 dilimleme testi
    const oi1 = await E.call('/api/t/oi?symbol=BTCUSDT&period=1h&limit=500');
    const cBefore = E.calls.length;
    const voi = await E.call('/api/t/veri?symbol=BTCUSDT&period=1h&part=oi&limit=10');
    ok(oi1.code === 200 && voi.code === 200 && E.calls.length === cBefore, 'veri oi: /api/t/oi ile ortak önbellek (ek istek yok)');
    ok(voi.obj.part === 'oi' && voi.obj.rows.length === 2 && voi.obj.rows[1][0] === 2000 && voi.obj.rows[1][2] === 40, 'veri oi: format [[t, qty, usd]] ve sıralama');
    const ESlice = env({ route: url => new URL(url).pathname === '/futures/data/openInterestHist'
      ? E.resp(200, Array.from({ length: 15 }, (_, i) => ({ symbol: 'X', sumOpenInterest: String(10 + i), sumOpenInterestValue: String(20 + i * 2), timestamp: 1000 + i * 3600e3 })))
      : E.resp(404, { msg: 'yok' }) });
    const vSlice = await ESlice.call('/api/t/veri?symbol=BTCUSDT&period=1h&part=oi&limit=10');
    ok(vSlice.code === 200 && vSlice.obj.rows.length === 10 && vSlice.obj.rows[0][0] === 1000 + 5 * 3600e3, 'veri oi: 15 satırdan son 10 satır dilimlenir');

    // topAcc, topPos, globAcc, taker, basis
    const tPos = await E.call('/api/t/veri?symbol=BTCUSDT&period=1h&part=topPos&limit=50');
    const tAcc = await E.call('/api/t/veri?symbol=BTCUSDT&period=1h&part=topAcc&limit=50');
    const gAcc = await E.call('/api/t/veri?symbol=BTCUSDT&period=1h&part=globAcc&limit=50');
    const tak = await E.call('/api/t/veri?symbol=BTCUSDT&period=1h&part=taker&limit=50');
    const bas = await E.call('/api/t/veri?symbol=BTCUSDT&period=1h&part=basis&limit=50');
    ok(tPos.code === 200 && tPos.obj.rows.length === 2 && tPos.obj.rows[0][1] === 60 && Math.abs(tPos.obj.rows[0][2] - 40) < 1e-9, 'veri topPos: yüzde 0..100 + short tamamlama');
    ok(tAcc.code === 200 && gAcc.code === 200 && gAcc.obj.rows[1][1] === 65, 'veri topAcc ve globAcc');
    ok(tak.code === 200 && tak.obj.rows[0][1] === 100 && tak.obj.rows[0][2] === 117.6 && tak.obj.rows[0][3] === 0.85, 'veri taker: [t, buyVol, sellVol, ratio]');
    ok(bas.code === 200 && bas.obj.rows.length === 2 && Math.abs(bas.obj.rows[0][4] - 0.47) < 1e-9 && bas.obj.rows[1][1] === 100.19, 'veri basis: [t, fut, idx, basis, basisRate%]');

    // 700 ms /futures/data/* ara kuralı kontrolü
    const fdTimes = E.calls.filter(c => c.path.startsWith('/futures/data/')).map(c => c.at);
    ok(fdTimes.length >= 6 && fdTimes.slice(1).every((t, i) => t - fdTimes[i] >= 700), 'veri: /futures/data/* istekleri arası ≥700 ms');

    // fr: period olmadan çalışır, 1000 limitli ortak f| önbelleği (/api/t/turev ile ortak) + live.t hesaplı
    const fr = await E.call('/api/t/veri?symbol=BTCUSDT&part=fr');
    ok(fr.code === 200 && fr.obj.part === 'fr' && fr.obj.rows.length === 2 && Math.abs(fr.obj.rows[0][1] - 0.01) < 1e-9, 'veri fr: geçmiş funding %');
    ok(fr.obj.live && Math.abs(fr.obj.live.ratePct + 0.012) < 1e-9 && fr.obj.live.t === 1763222400000 && fr.obj.live.intervalHours === 8 && fr.obj.live.markPrice === 2.5, 'veri fr: canlı tahmini funding + kanonik live.t');
    const cFr = E.calls.length;
    await E.call('/api/t/veri?symbol=BTCUSDT&part=fr');
    ok(E.calls.length === cFr, 'veri fr: önbellekten döner (ek istek yok)');
    const frCallsBeforeTurev = E.calls.filter(c => c.path === '/fapi/v1/fundingRate').length;
    await E.call('/api/t/turev?symbol=BTCUSDT&tf=1h');
    ok(E.calls.filter(c => c.path === '/fapi/v1/fundingRate').length === frCallsBeforeTurev, 'veri fr: /api/t/turev ile f| önbellek paylaşımı');

    // basis HTTP 400 toleransı + tek anahtarlı önbellekleme + 503 hız sınırı koruması
    const E400 = env({ route: url => {
      const u = new URL(url);
      if (u.pathname === '/futures/data/basis') return E.resp(400, { code: -1121, msg: 'Invalid symbol.' });
      if (u.pathname === '/futures/data/takerlongshortRatio') return E.resp(429, { msg: 'limit' }, { 'retry-after': '12' });
      return E.resp(404, { msg: 'yok' });
    } });
    const b400 = await E400.call('/api/t/veri?symbol=BTCDOMUSDT&period=1h&part=basis');
    ok(b400.code === 200 && b400.obj.unavailable === true && b400.obj.rows.length === 0, 'veri basis: HTTP 400 → 200 unavailable:true');
    const cB400 = E400.calls.length;
    const b400c = await E400.call('/api/t/veri?symbol=BTCDOMUSDT&period=1h&part=basis');
    ok(b400c.obj.unavailable === true && E400.calls.length === cB400, 'veri basis: unavailable sonucu önbelleğe alınır');
    const r429 = await E400.call('/api/t/veri?symbol=BTCUSDT&period=1h&part=taker');
    ok(r429.code === 503 && r429.obj.retryAfter >= 12, 'veri 429 → 503 + retryAfter');
  }
```

- [ ] **Step 2: Testi çalıştır ve FAIL olduğunu doğrula**

Run: `node db/test-terminal.cjs` (cwd: `y:\takip\terminal\botlar-v1`)  
Expected: FAIL (`veri:` satırlarında `eslesmedi`)

- [ ] **Step 3: `web/terminal.cjs` içine `httpStatus` ve `/api/t/veri` uygulamasını yaz**

1. Sabitlere ekle (`terminal.cjs:8`):
```js
const DATA_PERIODS = new Set(['5m', '15m', '30m', '1h', '2h', '4h', '6h', '12h', '1d']);
const VERI_PARTS = new Set(['oi', 'topAcc', 'topPos', 'globAcc', 'taker', 'basis', 'fr']);
const RATIO_EP = { topAcc: 'topLongShortAccountRatio', topPos: 'topLongShortPositionRatio', globAcc: 'globalLongShortAccountRatio' };
```
2. `send1()` içinde `if (!r.ok)` satırına `{ httpStatus: r.status }` ekle (`terminal.cjs:84`):
```js
if (!r.ok) throw err(502, `Binance hatası (HTTP ${r.status})${body && body.msg ? ': ' + body.msg : txt ? ': ' + txt.slice(0, 120) : ''}`, { httpStatus: r.status });
```
3. `veri(p, deps)` fonksiyonunu `oi()` ve `turev()` yakınına ekle:
```js
  const ratioRow = x => {
    const t = Number(x && x.timestamp);
    if (!Number.isFinite(t)) return null;
    const lRaw = num(x.longAccount != null ? x.longAccount : x.longPosition);
    const sRaw = num(x.shortAccount != null ? x.shortAccount : x.shortPosition);
    const lp = lRaw != null ? lRaw * 100 : (sRaw != null ? (1 - sRaw) * 100 : null);
    const sp = sRaw != null ? sRaw * 100 : (lp != null ? 100 - lp : null);
    let ratio = num(x.longShortRatio);
    if (ratio == null && lp != null && sp != null && sp > 0) ratio = lp / sp;
    return [t, lp, sp, ratio];
  };
  const takerTf = raw => {
    if (!Array.isArray(raw)) throw err(502, 'Binance taker yanıtı beklenen biçimde değil');
    return raw.map(x => [Number(x.timestamp), num(x.buyVol), num(x.sellVol), num(x.buySellRatio)])
      .filter(r => Number.isFinite(r[0])).sort((a, b) => a[0] - b[0]);
  };
  const basisTf = raw => {
    if (!Array.isArray(raw)) throw err(502, 'Binance basis yanıtı beklenen biçimde değil');
    return raw.map(x => {
      const br = num(x.basisRate);
      return [Number(x.timestamp), num(x.futuresPrice), num(x.indexPrice), num(x.basis), br == null ? null : br * 100];
    }).filter(r => Number.isFinite(r[0])).sort((a, b) => a[0] - b[0]);
  };
  const frTf = raw => {
    if (!Array.isArray(raw)) throw err(502, 'Binance funding yanıtı beklenen biçimde değil');
    return raw.map(x => [Number(x.fundingTime), num(x.fundingRate) == null ? null : num(x.fundingRate) * 100])
      .filter(x => Number.isFinite(x[0]) && x[1] != null).sort((a, b) => a[0] - b[0]);
  };
  async function veri(p, deps) {
    const sym = cleanSym(p.get('symbol')); if (!sym) throw err(400, 'Geçersiz sembol');
    const part = p.get('part') || ''; if (!VERI_PARTS.has(part)) throw err(400, 'Geçersiz veri parçası');
    if (part === 'fr') {
      const path = `/fapi/v1/fundingRate?symbol=${sym}&limit=1000`;
      const [rows, pi] = await Promise.all([
        cached('f|' + path, 600e3, path, deps, frTf),
        cached('cp|' + sym, 10e3, `/fapi/v1/premiumIndex?symbol=${sym}`, deps).catch(() => null),
      ]);
      const intervalHours = rows.length >= 2 ? Math.max(1, Math.round((rows[rows.length - 1][0] - rows[rows.length - 2][0]) / 3600e3)) : 8;
      const lastT = rows.length ? rows[rows.length - 1][0] : null;
      const frRaw = num(pi && pi.lastFundingRate);
      const nf = num(pi && pi.nextFundingTime) || null;
      const liveT = nf || (lastT != null ? lastT + intervalHours * 3600e3 : null);
      const live = pi ? { t: liveT, ratePct: frRaw != null ? frRaw * 100 : null, nextFunding: nf, markPrice: num(pi.markPrice), intervalHours } : null;
      return { part: 'fr', symbol: sym, rows, live };
    }
    const period = p.get('period') || ''; if (!DATA_PERIODS.has(period)) throw err(400, 'Geçersiz dönem');
    const limit = clampInt(p.get('limit'), 10, 500, 200);
    const ttl = period === '5m' || period === '15m' ? 60e3 : 120e3;
    if (part === 'oi') {
      const path = `/futures/data/openInterestHist?symbol=${sym}&period=${period}&limit=500`;
      const allRows = await cached('o|' + path, ttl, path, deps, oiTf);
      return { part: 'oi', symbol: sym, period, rows: allRows.slice(-limit) };
    }
    if (RATIO_EP[part]) {
      const path = `/futures/data/${RATIO_EP[part]}?symbol=${sym}&period=${period}&limit=${limit}`;
      const rows = await cached(`vd|${part}|${path}`, 120e3, path, deps, raw => {
        if (!Array.isArray(raw)) throw err(502, 'Binance oran yanıtı beklenen biçimde değil');
        return raw.map(ratioRow).filter(Boolean).sort((a, b) => a[0] - b[0]);
      });
      return { part, symbol: sym, period, rows };
    }
    if (part === 'taker') {
      const path = `/futures/data/takerlongshortRatio?symbol=${sym}&period=${period}&limit=${limit}`;
      const rows = await cached('vd|taker|' + path, 120e3, path, deps, takerTf);
      return { part: 'taker', symbol: sym, period, rows };
    }
    // part === 'basis' (tek önbellek anahtarı + inflight paylaşımı + HTTP 400 toleransı)
    const path = `/futures/data/basis?pair=${sym}&contractType=PERPETUAL&period=${period}&limit=${limit}`;
    const key = 'vd|basis|' + path;
    const hit = cache.get(key);
    if (hit && now() - hit.at < 120e3) return hit.data;
    if (inflight.has(key)) return inflight.get(key);
    const pBasis = binance(path, deps.fetch || globalThis.fetch, deps.log || console.log).then(raw => {
      const rows = basisTf(raw);
      const out = rows.length
        ? { part: 'basis', symbol: sym, period, rows }
        : { part: 'basis', symbol: sym, period, rows: [], unavailable: true, note: 'Bu sözleşme için Basis verisi yok' };
      cache.delete(key); cache.set(key, { at: now(), data: out });
      while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
      return out;
    }, e => {
      if (e && e.httpStatus === 400) {
        const out = { part: 'basis', symbol: sym, period, rows: [], unavailable: true, note: 'Bu sözleşme için Basis verisi yok' };
        cache.delete(key); cache.set(key, { at: now(), data: out });
        while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
        return out;
      }
      throw e;
    }).finally(() => inflight.delete(key));
    inflight.set(key, pBasis);
    return pBasis;
  }
```
4. `handle()` yönlendirmesine `: p === '/api/t/veri' ? () => veri(u.searchParams, d)` ekle.

- [ ] **Step 4: Testleri çalıştır ve PASS olduğunu doğrula**

Run: `node db/test-terminal.cjs`  
Expected: `hepsi TAMAM` (exit code 0)

- [ ] **Step 5: Yerel commit**

```powershell
git -C "y:\takip" add "terminal/botlar-v1/web/terminal.cjs" "terminal/botlar-v1/db/test-terminal.cjs"
git -C "y:\takip" commit -m "feat(botlar-v1): /api/t/veri parcali Binance Futures Data ucu ve testleri"
```

---

### Task 2: Saf Analiz Motoru Çekirdeği (`web/public/data-engine.js`)

**Files:**
- Create: `terminal/botlar-v1/web/public/data-engine.js`
- Create: `terminal/botlar-v1/db/test-data-engine.cjs`

- [ ] **Step 1: `db/test-data-engine.cjs` içine motor çekirdeği testlerini yaz**

Testler şunları doğrulamalı:
- Geçerli strateji kaydı, `list()` ve `get(id)` meta dönüşü
- Geçersiz `id` (büyük harf/boşluk), geçersiz `direction`, eksik `analyze` → `TypeError`
- Mükerrer `id` → `Error`
- Bilinmeyen `id` için `session.evaluate('yok') === null`
- Hata fırlatan strateji çökmez, `{ level: 'none', score: 0, label: 'ANALİZ HATASI', error: '...' }` döner
- `setDataset()` girdiyi dondurur (strateji girdi dizisini değiştiremez) ve dışarıdan orijinal dizi sonradan değiştirilse de oturum verisi bozulmaz
- `context.lookbackHours` varsayılan olarak `period`'a uyarlanır (`15m → 24`, `1h → 72`, `5m → 8`), `params.lookbackHours = 12` verilirse `12` olur, `null` verilirse otomatik moda döner
- `context.nowT` veri setindeki en büyük zaman damgasından deterministik hesaplanır
- Aynı veri setinde profil veya parametre değişince önbellek farklı anahtar kullanır ve sonucu yeniden hesaplar

- [ ] **Step 2: Testi çalıştır ve FAIL olduğunu doğrula**

Run: `node --test db/test-data-engine.cjs`  
Expected: FAIL (`Cannot find module '../web/public/data-engine.js'`)

- [ ] **Step 3: `web/public/data-engine.js` modülünü yaz**

Temel tasarım:
- `LOOKBACK_BY_PERIOD = { '5m': 8, '15m': 24, '30m': 48, '1h': 72, '2h': 120, '4h': 168, '6h': 336, '12h': 336, '1d': 336 }`
- `SERIES_KEYS = ['oi', 'topAcc', 'topPos', 'globAcc', 'taker', 'basis', 'fr', 'klines']`
- `ANNOTATION_CHARTS = ['oi', 'fr', 'topPos', 'topAcc', 'globAcc', 'basis', 'taker']`
- `defaultLookback(period)` → `LOOKBACK_BY_PERIOD[period] || 72`
- `resolveLiveFundingTime(liveFr, lastFrT)` → `liveFr.t ?? liveFr.nextFunding ?? (Number.isFinite(lastFrT) ? lastFrT + (Number(liveFr.intervalHours) || 8) * 3600e3 : null)`
- `emptyAnnotations()` → 7 grafik anahtarı için boş donuk diziler
- `freezeRows(rows)` → her satırı kopyalayıp `Object.freeze` yapar
- `DataAnalysisSession`: `#definitions`, `#dataset`, `#cache` (`JSON.stringify([id, profile || null, mergedParams])`), `setDataset(raw)`, `evaluate(id, opts)`
- `DataStrategyRegistry`: `register()`, `list()`, `get()`, `createSession()`
- Export: `module.exports` (Node) ve `globalThis.TerminalDataEngine` (tarayıcı)

- [ ] **Step 4: Testi çalıştır ve PASS olduğunu doğrula**

Run: `node --test db/test-data-engine.cjs`  
Expected: tüm motor testleri PASS

- [ ] **Step 5: Yerel commit**

```powershell
git -C "y:\takip" add "terminal/botlar-v1/web/public/data-engine.js" "terminal/botlar-v1/db/test-data-engine.cjs"
git -C "y:\takip" commit -m "feat(botlar-v1): DOM bagimsiz Turev Veri Analiz Motoru cekirdegi (data-engine.js)"
```

---

### Task 3: İlk Strateji — `dusus-baslangici` (`web/public/data-strategies.js`)

**Files:**
- Create: `terminal/botlar-v1/web/public/data-strategies.js`
- Modify: `terminal/botlar-v1/db/test-data-engine.cjs`

- [ ] **Step 1: `db/test-data-engine.cjs` içine `dusus-baslangici` senaryo testlerini ekle**

Test senaryoları:
1. **Tam Düşüş Kılavuzu (`FIGHTUSDT` benzeri sentetik 1h seri):** OI adet & USD zirveden %6+ düşüşte, Funding +%0,22 → +%0,08 soğumuş, Top Positions %64 → %59 Long iken Global %30 Long (%70 Short), Basis +%0,47 → +%0,19 daralmış, Taker ratio `0.86` → `level === 'strong'`, `score >= 70`, ilk 4 ana koşulun tamamı `pass`, `oi`/`fr`/`topPos`/`globAcc`/`basis`/`taker` anotasyonları spec şemasına (`type`, `axis`, `tone`, `text`) uygun.
2. **OI + Funding + Basis 3'lü çekirdek (Balina/Taker nötr):** 25+25+20 = 70 puan, 3 ana koşul `pass` → `level === 'strong'`, `score === 70`.
3. **Henüz kırılmamış şişme (`watch`):** OI yükselmeye devam ediyor (`fail`), Funding +%0,18 zirvede soğumamış (`warn`, 12), Basis +%0,30 zirvede daralmamış (`warn`, 8), Taker `1.10` (`fail`) → `score >= 20`, `level === 'watch'`, `strong`/`early` değil.
4. **Sakin / yatay piyasa (`none`):** Tüm değerler düşük/yatay → `level === 'none'`, `score < 20`, `fr` dışında anotasyon yok (`fr` `hline` her zaman mevcut).
5. **Eksik `basis: []` normalizasyonu (ve `topAcc` yok):** `result.missing` birebir `['basis']` (`topAcc` listeye girmez), `availableMax = 80` üzerinden normalize skor `100`, `level === 'strong'`.
6. **Küçük manuel `lookbackHours` koruması (ör. `1d` üzerinde `lookbackHours: 24` → pencerede `< 5` bar):** Out-of-bounds olmadan `missing` olarak işaretlenir.
7. **Profilden profile fark (`siki` vs `dengeli` vs `erken`) + özel eşik override:** `%0,12` Funding zirvesi `dengeli`de tetiklenir, `siki`da (`0.15`) tetiklenmez; `{ params: { frPeakMinPct: 0.11 } }` override ile `siki`da da tetiklenir.
8. **`oi-exit` tek metrik düşüşü (`warn`):** Yalnız `qty` düşerken `usd` hâlâ zirvedeyse `oi-exit` `warn` (12) döner ve `t1 === t2` dejenere ok çizilmez.
9. **`15m` vs `1h` zaman dilimine uyarlanan pencere:** 40 saat önceki eski OI zirvesi `1h` (72 sa) penceresinde yakalanır, `15m` (24 sa) penceresinde pencere dışında kalır.

- [ ] **Step 2: Testi çalıştır ve FAIL olduğunu doğrula**

Run: `node --test db/test-data-engine.cjs`  
Expected: FAIL (`Cannot find module '../web/public/data-strategies.js'`)

- [ ] **Step 3: `web/public/data-strategies.js` modülünü yaz**

Spec §6.2 kurallarını birebir uygula:
- `registry = new DataStrategyRegistry()`
- `PROFILES = { siki: {...}, dengeli: {...}, erken: {...} }`, `defaults = { ...PROFILES.dengeli }`
- `sliceWindow(rows, hours)` → son zaman damgasından geriye `hours * 3600e3` dilimler; `< 5` nokta ise `missing`
- 5 koşul (`oi-exit`, `fr-exhaustion`, `whale-crowd`, `basis-cooling`, `taker-sell`) + `resolveLiveFundingTime` kullanımı
- Dejenere geometri koruması: `oi-exit`'te `t1 === t2` ise `arrow` atlanıp yalnızca `point` konur; `whale-crowd` `globAcc` `zone` için `t1 >= t2` ise penceredeki son `min(4, glob.length)` bara genişletilir
- Özet cümlesi üretimi: `pass`/`warn` koşul özetlerini `' · '` ile birleştirir; hiçbiri yoksa `"Seçili zaman diliminde belirgin düşüş başlangıcı koşulu yok."`
- Export: `module.exports = { registry, PROFILES }` (Node) ve `globalThis.TerminalDataStrategies = { registry, PROFILES }` (tarayıcı)

- [ ] **Step 4: Testi çalıştır ve PASS olduğunu doğrula**

Run: `node --test db/test-data-engine.cjs`  
Expected: tüm testler PASS

- [ ] **Step 5: Yerel commit**

```powershell
git -C "y:\takip" add "terminal/botlar-v1/web/public/data-strategies.js" "terminal/botlar-v1/db/test-data-engine.cjs"
git -C "y:\takip" commit -m "feat(botlar-v1): Dusus Baslangici stratejisi ve 3 profil (data-strategies.js)"
```

---

### Task 4: 7 Grafik Canvas 2D Çizicisi (`web/public/veri-charts.js`)

**Files:**
- Create: `terminal/botlar-v1/web/public/veri-charts.js`
- Modify: `terminal/botlar-v1/db/test-data-engine.cjs`

- [ ] **Step 1: `veri-charts.js` saf koordinat / 6+1 görünüm penceresi / en yakın zaman damgası yardımcıları için test ekle**

`db/test-data-engine.cjs` sonuna `veri-charts.js`'in DOM'dan bağımsız saf fonksiyonları (`nearestByTime`, `zoomRange`, `panRange`, `computeDomain`, `clampLabelBox`) için birim testleri ekle:
- `nearestByTime(rows, targetT)` ikili aramayla en yakın satırı döner
- `zoomRange([min, max], [fullMin, fullMax], anchorRatio, factor)` sınırları dışına taşmaz ve minimum pencere genişliğini korur
- `panRange([min, max], [fullMin, fullMax], deltaMs)` sınırlar içinde kayar
- `clampLabelBox(x, y, w, h, maxW, maxH, pad)` canvas sağ/alt/sol/üst kenarlarından taşmaz

- [ ] **Step 2: Testi çalıştır ve FAIL olduğunu doğrula**

Run: `node --test db/test-data-engine.cjs`  
Expected: FAIL (`Cannot find module '../web/public/veri-charts.js'`)

- [ ] **Step 3: `web/public/veri-charts.js` modülünü yaz**

İçerik:
- **Saf yardımcılar (Node'da test edilebilir):** `nearestByTime`, `zoomRange`, `panRange`, `computeDomain`, `clampLabelBox`, `fmtTrTime`, `fmtCompact`
- **6 + 1 Viewport Hub (`createChartGroup`):**
  - 6 period grafiği (`oi`, `topPos`, `topAcc`, `globAcc`, `basis`, `taker`) ortak `mainView = { min, max, fullMin, fullMax }` paylaşır
  - `fr` grafiği bağımsız `frView = { min, max, fullMin, fullMax }` tutar ve ilk/varsayılan `frView` aralığı **son 14 gün** (`[lastFrT - 14*864e5, lastFrT]`) olarak dilimlenir (8 saatlik funding ödeyen coinlerde 1000 satır = 333 gün sıkışmasını önler; strateji oturumu tam ham satırları almaya devam eder); 6 grafiğin aktif `mainView` aralığı `fr` grafiği üstünde hafif yarı saydam vurgulu bant olarak çizilir.
  - `fr` sağ eksen Y alanı hesaplanırken `0` ve aktif `hline` anotasyon `y` değeri (`frPeakMinPct`) de alana dahil edilir, böylece düşük funding'de bile eşik çizgisi görünür kalır.
  - Ortak `hoverT` tüm 7 grafiğe dikey crosshair çizer ve `onHover(t, valuesByChart)` geri çağrısıyla kart başlıklarını günceller
  - Tekerlek ile zoom, sürükleme ile pan, çift tık ile ilgili görünümü sıfırlama, `ResizeObserver` + `devicePixelRatio` desteği
- **7 grafik tipi çizicisi:**
  - `oi`: sol eksen sarı çubuklar (`qty`), sağ eksen beyaz çizgi (`usd`)
  - `fr`: sağ eksen altın çizgi + alan (son nokta canlı `liveFr` kesikli/vurgulu), `0%` çizgisi, isteğe bağlı sol eksen yarı saydam fiyat mumları (`klines`)
  - `topPos` / `topAcc` / `globAcc`: `%0–100` yığılmış çubuklar (**Long % altta `0..longPct` yeşil**, **Short % üstte `longPct..100` kırmızı**) + `%50` kesikli çizgi
  - `basis`: sol eksen altın alan (`futuresPrice`) + beyaz çizgi (`indexPrice`), sağ eksen mavi/camgöbeği `basisRate %` çizgisi
  - `taker`: sol eksen yeşil alış / kırmızı satış çubukları, sağ eksen beyaz/turuncu `buySellRatio` çizgisi + `1.0` referans çizgisi
- **Anotasyon katmanı:** `hline`, `point`, `arrow` (ok başlı), `zone` (yarı saydam bant + kelepçelenmiş etiket kutusu) — her biri `axis: 'left' | 'right'` ile doğru Y ölçeğine eşlenir.
- Export: `module.exports` (Node) ve `globalThis.TerminalVeriCharts` (tarayıcı)

- [ ] **Step 4: Testleri çalıştır ve PASS olduğunu doğrula**

Run: `node --test db/test-data-engine.cjs`  
Expected: tüm testler PASS

- [ ] **Step 5: Yerel commit**

```powershell
git -C "y:\takip" add "terminal/botlar-v1/web/public/veri-charts.js" "terminal/botlar-v1/db/test-data-engine.cjs"
git -C "y:\takip" commit -m "feat(botlar-v1): 7 Binance Data grafigi Canvas 2D cizici ve 6+1 crosshair hub (veri-charts.js)"
```

---

### Task 5: Bağımsız İkinci Ekran Penceresi (`web/public/veri.html` + `web/public/veri.css`)

**Files:**
- Create: `terminal/botlar-v1/web/public/veri.css`
- Create: `terminal/botlar-v1/web/public/veri.html`

- [ ] **Step 1: `web/public/veri.css` dosyasını yaz**

- Tema değişkenleri doğrudan tanımlı (`:root` ve `:root[data-theme="black"]`, `kart.html` / `terminal-ek.css` paletiyle birebir: `--bg`, `--panel`, `--panel2`, `--line`, `--tx`, `--mut`, `--acc`, `--up`, `--dn`, `--warn`, `--mono`)
- Sticky üst çubuk, karar şeridi (durum renkleri `strong`/`early`/`watch`/`none`), 5 koşul çipi, açılır `⚙ Ayar` çekmecesi, responsive 2 sütunlu 7 kart ızgarası (`< 900px` tek sütun, `.card.wide { grid-column: 1 / -1; height: 420px }`), kart yükleniyor/hata/unavailable durumları, ikinci ekran izin şeridi.

- [ ] **Step 2: `web/public/veri.html` dosyasını yaz**

- Script sırası: `data-engine.js`, `data-strategies.js`, `veri-charts.js` + sayfa denetleyicisi
- **Tema senkronizasyonu (`v1.t.theme`):** Açılışta `localStorage` `v1.t.theme` (varsayılan `'black'`) uygulanır (`document.documentElement.dataset.theme = 'black'`), `storage` olayında tema güncellenir ve tüm 7 grafik yeni tema renkleriyle yeniden çizilir.
- **Üst çubuk ve etkileşimli UI:**
  - Coin adı (`SHORT/USDT.P`), canlı fiyat + 24s % değişim (`/api/t/tickers` + `part=fr` `live.markPrice`), `/api/t/evren` tabanlı hızlı coin arama otomatik tamamlama kutusu ve `↗ Terminalde aç` düğmesi (`selectSym`).
  - 5 zaman dilimi sekmesi (`5m · 15m · 1h · 4h · 1d`), her sekmede o coin için ziyaret edilmiş TF'nin son skor rozeti (`1h ●82`, `15m ●64`).
  - Strateji aç/kapa (`Düşüş Başlangıcı`), profil düğmeleri (`Sıkı / Dengeli / Erken`), 11 parametrenin tamamını (`lookbackHours` dahil; boş = otomatik) canlı düzenleyen `⚙ Ayar` çekmecesi (değişiklikte anında yeniden hesaplama + `v1.t.veriCfg` kaydı), `🔗 Takip` ve `↻ Yenile` (`symCache` + `partCache`'i aktif coin/TF için geçersiz kılarak tazeler).
  - Strateji karar şeridi: durum rozeti + `0–100` skor + 5 tıklanabilir koşul çipi (tıklayınca ilgili grafik kartına `scrollIntoView` + kısa vurgu animasyonu) + özet cümlesi.
  - 7 grafik kartı: her kartta başlık + crosshair/son değerler + koşul rozeti + `⤢` tam genişlik büyütme düğmesi; Funding kartında ek **`Mumlar`** aç/kapa düğmesi (`v1.t.veriCandles`, varsayılan `true`). Funding grafiği varsayılan olarak son 14 güne dilimlenir, `DataAnalysisSession` ise tam `fr` dizisini alır.
- **Çift seviyeli istemci önbelleği:**
  - `symCache` (key: `sym`, TTL: 60 sn): `fr`, `klines (1h × 336)` — aynı coinde TF değiştirince `fr` ve `klines` tekrar çekilmez!
  - `partCache` (key: `sym|period`, TTL: 60 sn): `oi`, `topPos`, `globAcc`, `basis`, `topAcc`, `taker`
  - `tfScores` (key: `sym|period`): ziyaret edilen TF sekmelerinde skor noktası/sayı rozeti (`1h ●82`, `15m ●64`)
- **Progresif yükleme:** Önce `tickers` + `fr` + `klines` paralel, hemen ardından 6 `/futures/data/*` parçası; her parça geldiğinde anında ilgili grafik çizilir ve strateji oturumu güncellenir.
- **Nesil sayacı (`gen`) + `AbortController`:** Coin/TF değişince eski istekler iptal edilir.
- **`503 retryAfter` geri sayımı:** Üst durum çubuğunda saniye geri sayar, yeniden deneme fırtınası yapmaz.
- **Görünürlük kapılı yenileme:** `!document.hidden` iken `5m/15m` 60 sn, `1h+` 120 sn.
- **`BroadcastChannel('v1-terminal')`:** `{ veriSym }` her zaman coini değiştirir + `window.focus()`; `{ sym }` yalnızca `follow === true` iken coini değiştirir; `↗ Terminalde aç` `{ selectSym: sym }` gönderir.
- **Pencere konumu & ikinci ekran izni:** `v1.t.veriWin` (`{ x, y, w, h }`) 2 sn'de bir ve `pagehide`'da kaydedilir; `window-management` izin şeridi `kart.html` ile aynı.

- [ ] **Step 3: Sözdizimi ve yükleme kontrolü yap**

Run (cwd: `y:\takip\terminal\botlar-v1`):
```powershell
node -e "const fs=require('fs'),h=fs.readFileSync('web/public/veri.html','utf8'); const m=h.match(/<script>([\s\S]*?)<\/script>/); new Function(m[1]); console.log('veri.html JS syntax OK');"
```
Expected: `veri.html JS syntax OK`

- [ ] **Step 4: Yerel commit**

```powershell
git -C "y:\takip" add "terminal/botlar-v1/web/public/veri.css" "terminal/botlar-v1/web/public/veri.html"
git -C "y:\takip" commit -m "feat(botlar-v1): bagimsiz ikinci ekran Binance Veri & Analiz penceresi (veri.html)"
```

---

### Task 6: İzleme Listesi İkonu (`terminal.html` + `terminal-ek.css`), Tam Regresyon ve Canlı Doğrulama

**Files:**
- Modify: `terminal/botlar-v1/web/public/terminal.html:1104-1109, 1181-1199, 1258-1273`
- Modify: `terminal/botlar-v1/web/public/terminal-ek.css`

- [ ] **Step 1: `terminal.html` izleme listesine `.vbtn` Veri ikonu, `applyCols()` genişlik güncellemesi ve `openVeriWin()` ekle**

1. `renderList()` içindeki `symbolButton` (satır içi SVG — dış yardımcıya bağlı değil, `db/test-workspace-layout.cjs` VM testiyle uyumlu!):
```js
  const symbolButton = (s, rb) => {
    const status = badge(s), name = status ? `${s}, ${status.label}` : s;
    const rbHtml = rb ? `<span class="rb ${rb.tone || ''}" title="${esc(rb.tip || '')}">${esc(rb.badge)}</span>` : '';
    const vBtn = `<button type="button" class="vbtn" data-veri="${esc(s)}" aria-label="${esc(s)} Binance Veri Analizi" title="Binance Veri & Analiz penceresini aç"><svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><rect x="1.5" y="8" width="3" height="6.5" rx=".7" fill="currentColor"/><rect x="6.5" y="4.5" width="3" height="10" rx=".7" fill="currentColor"/><rect x="11.5" y="1.5" width="3" height="13" rx=".7" fill="currentColor"/></svg></button>`;
    return `<div class="nmw"><button class="nm" aria-label="${esc(name)}"${s === S.sym ? ' aria-current="true"' : ''}><i>${esc(short(s))}</i>${rbHtml}${status?.html || ''}</button>${vBtn}</div>`;
  };
```
2. `applyCols()` (`terminal.html:1183, 1185`): `minmax(52px,1fr)` → `minmax(68px,1fr)` ve `w + 52 + 16 + 64` → `w + 68 + 16 + 64`.
3. `#wl` tıklama işleyicisi (`terminal.html:1194`):
```js
  const vr = e.target.closest('[data-veri]'); if (vr) { e.stopPropagation(); openVeriWin(vr.dataset.veri); return; }
```
4. `openVeriWin(sym)` (`openBotWin` hemen yanına):
```js
let veriWinRef = null;
function openVeriWin(sym) {
  sym = cleanSym(sym || S.sym);
  if (!sym) return;
  if (veriWinRef && !veriWinRef.closed) {
    try { cardBus?.postMessage({ veriSym: sym }); } catch (e) { }
    try { veriWinRef.focus(); } catch (e) { }
    return;
  }
  const saved = store.get('veriWin', null);
  const w = saved && saved.w >= 480 ? Math.round(saved.w) : 1280;
  const h = saved && saved.h >= 360 ? Math.round(saved.h) : 840;
  const pos = saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)
    ? `,left=${Math.round(saved.x)},top=${Math.round(saved.y)}` : '';
  const win = window.open(`/veri.html?s=${encodeURIComponent(sym)}`, 'botlar-veri', `popup=yes,resizable=yes,width=${w},height=${h}${pos}`);
  if (!win) {
    const el = $('#aerr');
    if (el) el.textContent = 'Veri penceresi tarayıcı tarafından engellendi; açılır pencerelere izin verin.';
    return;
  }
  veriWinRef = win;
  try { win.focus(); } catch (e) { }
}
```

- [ ] **Step 2: `terminal-ek.css` içine `.nmw` ve `.vbtn` stillerini ekle**

```css
/* İzleme listesi satırı: coin adı + Binance Veri & Analiz ikonu */
.row .nmw { display: flex; align-items: center; gap: 3px; min-width: 0; overflow: hidden; }
.row .nmw .nm { flex: 1 1 auto; min-width: 0; }
.row .vbtn { flex: 0 0 auto; width: 18px; height: 18px; padding: 0; border: 0; border-radius: 3px; background: transparent; color: var(--mut); opacity: .55; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; }
.row:hover .vbtn, .row:focus-within .vbtn, .row.sel .vbtn { opacity: 1; }
.row .vbtn:hover, .row .vbtn:focus-visible { color: var(--warn); background: rgba(237, 195, 109, .14); }
```

- [ ] **Step 3: Tüm birim ve regresyon testlerini eksiksiz çalıştır**

Run (cwd: `y:\takip\terminal\botlar-v1`):
```powershell
node --test db/test-data-engine.cjs
node --test --test-name-pattern="watchlist symbol buttons" db/test-workspace-layout.cjs
node db/test-terminal.cjs
node db/test-radar.cjs
node db/test-popout.cjs
node db/test-drawing.cjs
node db/test-alarm.cjs
node db/test-position.cjs
node db/test-yorulma.cjs
```
Expected: 0 failure across ALL listed runs! *(Not: `db/test-indicator-engine.cjs` ve `db/test-workspace-layout.cjs` içindeki diğer 6 eski VM testi, dokunulmamış taban kodda `#mtf-box`/`DRW`/`ALM` değişikliklerinden kalan önceden var olan hatalardır; bizim değişikliklerimiz yeni hiçbir hata eklemez ve `watchlist symbol buttons` testi 0 hatayla geçer.)*

- [ ] **Step 4: Web servisini motoru kesmeden yenile ve canlı doğrula**

Run:
```powershell
New-Item -ItemType File -Path "y:\takip\terminal\botlar-v1\data\kontrol\web.yeniden" -Force | Out-Null
Start-Sleep -Seconds 3
Invoke-RestMethod -Uri "http://127.0.0.1:3200/api/t/veri?symbol=BTCUSDT&period=1h&part=oi&limit=10" -TimeoutSec 10
Invoke-RestMethod -Uri "http://127.0.0.1:3200/api/t/veri?symbol=BTCUSDT&period=1h&part=basis&limit=10" -TimeoutSec 10
Invoke-RestMethod -Uri "http://127.0.0.1:3200/api/t/veri?symbol=BTCUSDT&part=fr" -TimeoutSec 10
(Invoke-WebRequest -Uri "http://127.0.0.1:3200/veri.html?s=BTCUSDT" -UseBasicParsing -TimeoutSec 5).StatusCode
```
Expected: tüm uçlar `200`, gerçek Binance `oi`/`basis`/`fr` satırları döner, `/veri.html` `200` döner.

- [ ] **Step 5: Yerel commit (GitHub'a push YOK — proje kuralı)**

```powershell
git -C "y:\takip" add "terminal/botlar-v1/web/public/terminal.html" "terminal/botlar-v1/web/public/terminal-ek.css"
git -C "y:\takip" commit -m "feat(botlar-v1): izleme listesi Veri Analizi ikonu ve pencere entegrasyonu"
```
