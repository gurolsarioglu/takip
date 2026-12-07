# Binance Vadeli Veri Ekranı ve Modüler Strateji Analiz Motoru Tasarım Dokümanı

Tarih: 2026-12-07  
Kapsam: `terminal/botlar-v1` (Botlar Terminal)  
Temel Sürüm: `V1.24.1`

---

## 1. Amaç ve Kapsam

Botlar Terminal izleme listesindeki her coinin yanına tek tıkla açılan bir **Veri Analizi** ikonu eklemek; tıklandığında ikinci monitöre taşınabilen bağımsız bir pencerede Binance Vadeli (USDⓈ-M) **Data** sekmesindeki **7 türev grafiğini** (`Open Interest`, `Top Trader Long/Short Accounts`, `Top Trader Long/Short Positions`, `Long/Short Ratio Global`, `Taker Buy/Sell Volume`, `Basis`, `Funding Rate`) göstermek ve mevcut `indicator-engine.js` desenine benzer **DOM'dan bağımsız modüler bir Analiz Motoru** üzerinden bu veriler üstünde strateji değerlendirmesi yapmaktır.

- **İlk yerleşik strateji:** **Düşüş Başlangıcı (Zirve Dağıtım)** — Open Interest para çıkışı, Funding Rate aşırı şişme & soğuma, Balina vs Kalabalık Long/Short ayrışması ve büyük pozisyon çıkışı, Basis daralması ve Taker satış baskısı teyidi.
- **Kapsam sınırı (V1):** Analiz yalnızca veri penceresinde açık olan coin için isteğe bağlı (on-demand) çalışır; arka planda 800+ coin taranmaz ve `db/turev.cjs` değiştirilmez. Ancak motor (`data-engine.js` + `data-strategies.js`) Node.js ile doğrudan `require()` edilebilen saf bir modül olarak tasarlanır; böylece ileride *"günün en çok yükselen coinlerinin yanında düşüş başlangıcı simgesi gösterme"* özelliği eklendiğinde aynı strateji motoru sıfır tekrarla yeniden kullanılabilir.
- **Kesin kurallar:** Borsaya emir gönderilmez, API anahtarı istenmez, tarayıcı Binance'e doğrudan bağlanmaz, tüm Binance istekleri `web/terminal.cjs` tek kuyruğundan ve önbelleğinden geçer.

---

## 2. Mimari ve Modül Sınırları

Her birim tek bir sorumluluğa sahip olacak ve birbirinden açık arayüzlerle ayrılacaktır:

| Dosya | Rol | Bağımlılıklar |
|---|---|---|
| `web/terminal.cjs` *(güncelleme)* | `GET /api/t/veri` parçalı veri ucu (7 Binance Data serisi + ortak önbellek + hız sınırı kuyruğu) | Yalnız Node standart kitaplık + mevcut `binance()` / `cached()` kuyruğu |
| `web/public/data-engine.js` *(yeni)* | `DataStrategyRegistry` ve `DataAnalysisSession` (saf JS, DOM/Canvas/ağ yok; tarayıcı + Node `require`) | Yok |
| `web/public/data-strategies.js` *(yeni)* | Yerleşik strateji kayıtları — ilk strateji `dusus-baslangici`, 3 profil (`siki`, `dengeli`, `erken`) ve grafik anotasyon üreticisi | `data-engine.js` |
| `web/public/veri-charts.js` *(yeni)* | 7 Binance Data grafiği için saf Canvas 2D çizici, ortak crosshair, yakınlaştırma/kaydırma ve strateji anotasyon katmanı | Canvas 2D API (harici kütüphane yok) |
| `web/public/veri.html` + `web/public/veri.css` *(yeni)* | Bağımsız ikinci ekran veri & analiz penceresi: üst çubuk, karar şeridi, 7 kart ızgarası, ayar çekmecesi, `BroadcastChannel` ve pencere konumu kaydı | `data-engine.js`, `data-strategies.js`, `veri-charts.js`, `/api/t/*` |
| `web/public/terminal.html` + `web/public/terminal-ek.css` *(güncelleme)* | İzleme listesi satırında coin adının yanına Veri ikonu (`data-veri`), bağımsız pencere açma/güncelleme (`openVeriWin`) | Mevcut `#wl` tıklama delegasyonu ve `BroadcastChannel('v1-terminal')` |
| `db/test-data-engine.cjs` *(yeni)* | `data-engine.js` ve `data-strategies.js` saf birim testleri (`node --test`) | `data-engine.js`, `data-strategies.js` |
| `db/test-terminal.cjs` *(güncelleme)* | `/api/t/veri` tüm 7 parça, önbellek paylaşımı, doğrulama ve hız sınırı testleri | `web/terminal.cjs` |

`web/server.cjs` içindeki statik dosya sunucusu `web/public/` altındaki `.html`, `.js`, `.css` dosyalarını doğrudan sunduğu için `web/server.cjs` değişikliği gerekmez.

---

## 3. İzleme Listesi Tetikleyicisi ve Bağımsız Pencere Akışı

### 3.1. İzleme Listesi Satırı (`terminal.html` + `terminal-ek.css`)
- Her coin satırının ilk hücresinde (`symbolButton`), coin adının hemen yanında kompakt bir ikon düğmesi (`<button type="button" class="vbtn" data-veri="SYMBOL" ...>`) yer alır.
- Satırın ilk sütunu `<div class="nmw">` flex kapsayıcısı olur:
  - `.nm` (coin adı + radar/delist/yeni rozetleri): tıklanınca ana 4 grafikli terminalde coini seçer (mevcut davranış korunur).
  - `.vbtn` (16×16 SVG mini çubuk grafik ikonu): tıklanınca `e.stopPropagation()` ile satır seçimini bozmadan `openVeriWin(sym)` çağırır.
- Mevcut `Fiyat / 24s % / Alış 5dk / Funding / ★ / ✕` sütun genişlikleri, klavye odağı (`renderList` odak koruması) ve `↑ / ↓` ok tuşlarıyla gezinme bozulmaz. `applyCols()` içinde sembol sütunu alt genişliği `minmax(68px,1fr)` ve `--sidebar-default` temel değeri `52 → 68` olarak güncellenir. `.vbtn` SVG işaretlemesi dış yardımcıya bağlı olmadan doğrudan `renderList()` içinde üretilir (böylece `db/test-workspace-layout.cjs` VM testi sorunsuz çalışır).

### 3.2. Bağımsız Pencere Yönetimi (`openVeriWin` & `veri.html`)
- 7 grafik geniş bir ızgara gerektirdiği için dar Document PiP (`popout-dock.js`) sütununa konulmaz; bunun yerine `window.open` ile adres çubuksuz, tam boyutlandırılabilir ve ikinci monitörde tam ekran yapılabilir bağımsız pencere açılır:
  - Pencere adı: `'botlar-veri'` (her zaman tek pencere).
  - Varsayılan boyut: `1280×840`; önceki konum/boyut `localStorage` `v1.t.veriWin` (`{ x, y, w, h }`) içinden okunur.
  - Pencere zaten açıksa (aynı oturumda `veriWin && !veriWin.closed`): yeni pencere açmadan `cardBus.postMessage({ veriSym: sym })` gönderilir ve `veriWin.focus()` çağrılır.
- **Eşzamanlama (`BroadcastChannel('v1-terminal')`):**
  - `{ veriSym: sym }` mesajı geldiğinde pencere **her zaman** o coine geçer (kullanıcı özellikle Veri ikonuna tıkladığı için).
  - `{ sym }` mesajı (ana terminalde normal coin seçimi) yalnızca penceredeki **"Terminali takip et"** anahtarı (`localStorage` `v1.t.veriFollow`, varsayılan `true`) açıkken coini değiştirir.
  - Pencere içindeki hızlı coin arama kutusundan başka bir coin seçilirse yalnızca veri penceresi güncellenir; istenirse başlık yanındaki **"Terminalde aç"** (`↗`) düğmesi `cardBus.postMessage({ selectSym: sym })` göndererek ana 4 grafiği de o coine geçirir.
- **İkinci monitör izin yardımı:** `kart.html` içindeki aynı `window-management` / `getScreenDetails()` isteğe bağlı izin şeridi `veri.html` içinde de desteklenir.
- **Tema eşzamanlama:** `localStorage` `v1.t.theme` (`black` | `dark`) açılışta ve `storage` olayında senkronize edilir.

---

## 4. Sunucu API ve Veri Akışı (`web/terminal.cjs`)

### 4.1. Uç Tanımı
`GET /api/t/veri?symbol=<SYM>&period=<PERIOD>&part=<PART>&limit=<LIMIT>`

- **Doğrulama:**
  - `symbol`: `cleanSym()` (2–30 alfanümerik karakter) — geçersizse `400`.
  - `part`: zorunlu; izin verilen değerler `oi | topAcc | topPos | globAcc | taker | basis | fr` — geçersizse `400`.
  - `period`: `part !== 'fr'` iken zorunlu; izin verilen değerler `5m | 15m | 30m | 1h | 2h | 4h | 6h | 12h | 1d` — geçersizse `400`. (`fr` için yok sayılır.)
  - `limit`: `clampInt(limit, 10, 500, 200)` (`fr` için Binance'ten sabit `limit=1000` çekilir ve önbellek mevcut `turev()` ile paylaşılır).

### 4.2. Parça Dönüş Biçimleri ve Önbellek Anahtarları

Tüm zaman dizileri eskiden yeniye (`t` artan, ms epoch) sıralı döner; oranlar `%` cinsinden (`0..100` veya funding/basis için `%` ör. `0.15` = `%0,15`):

| `part` | Binance Ucu | Önbellek Anahtarı | TTL | JSON Yanıtı |
|---|---|---|---|---|
| `oi` | `/futures/data/openInterestHist?symbol&period&limit=500` | `o\|` + `limit=500` path *(mevcut `oi()` ve `turev()` ile birebir ortak)* | `5m/15m`: 60 sn, `30m+`: 120 sn | `{ part: 'oi', symbol, period, rows: [[t, qty, usd]] }` *(önbellekten `rows.slice(-limit)` döner)* |
| `topAcc` | `/futures/data/topLongShortAccountRatio?symbol&period&limit` | `vd\|topAcc\|` + path | 120 sn | `{ part: 'topAcc', symbol, period, rows: [[t, longPct, shortPct, ratio]] }` |
| `topPos` | `/futures/data/topLongShortPositionRatio?symbol&period&limit` | `vd\|topPos\|` + path | 120 sn | `{ part: 'topPos', symbol, period, rows: [[t, longPct, shortPct, ratio]] }` *(alan çözümü: `longAccount ?? longPosition`, `shortAccount ?? shortPosition`)* |
| `globAcc` | `/futures/data/globalLongShortAccountRatio?symbol&period&limit` | `vd\|globAcc\|` + path | 120 sn | `{ part: 'globAcc', symbol, period, rows: [[t, longPct, shortPct, ratio]] }` |
| `taker` | `/futures/data/takerlongshortRatio?symbol&period&limit` | `vd\|taker\|` + path | 120 sn | `{ part: 'taker', symbol, period, rows: [[t, buyVol, sellVol, ratio]] }` |
| `basis` | `/futures/data/basis?pair=<PAIR>&contractType=PERPETUAL&period&limit` | `vd\|basis\|` + path | 120 sn | `{ part: 'basis', symbol, period, rows: [[t, futuresPx, indexPx, basis, basisRatePct]] }` |
| `fr` | `/fapi/v1/fundingRate?symbol&limit=1000` + `/fapi/v1/premiumIndex?symbol` | `f\|` + path *(mevcut `turev()` ile ortak)* ve `cp\|` + sym *(mevcut `coin()` ile ortak)* | `fr`: 600 sn, `cp`: 10 sn | `{ part: 'fr', symbol, rows: [[t, ratePct]], live: { t, ratePct, nextFunding, markPrice, intervalHours } }` |

- **Fiyat ve 24s % kaynağı (üst çubuk):** Mevcut `GET /api/t/tickers` (`rows[sym] = [lastPrice, priceChangePercent, quoteVolume]`, sunucuda zaten 20 sn önbellekli) kullanılır; `part=fr` içindeki `live.markPrice` anlık mark fiyatı da sağlar (ayrı `/api/t/coin` çağrısına gerek kalmaz).
- **`liveFr` kanonik zaman damgası (`live.t`):** Sunucu `part=fr` içinde `live.t = nextFunding || (lastRowT != null ? lastRowT + (intervalHours || 8) * 3600e3 : null)` değerini doldurur. Hem `data-strategies.js` hem `veri-charts.js`, `liveFr` verilirse sentetik son nokta zamanını aynı kuralla çözer: `liveFr.t ?? liveFr.nextFunding ?? (lastFrT + (liveFr.intervalHours || 8) * 3600e3)`.
- **`basis` HTTP 400 toleransı ve önbellekleme:** `terminal.cjs` içindeki `send1()`, `!r.ok` hatalarına `httpStatus: r.status` alanını ekler. `PERPETUAL` sözleşmelerde `pair` varsayılan olarak `symbol` ile aynıdır; Binance `httpStatus === 400` veya boş dizi dönerse (ör. endeks sözleşmesi), `part=basis` `502` fırlatmak yerine `{ part: 'basis', symbol, period, rows: [], unavailable: true, note: 'Bu sözleşme için Basis verisi yok' }` sonucunu 120 sn önbelleğe alıp `200` döner (diğer 6 grafik etkilenmez).
- **Fiyat mumları (Funding 14 gün grafiği üstüne katman):** Seçili `period`'dan bağımsız olarak mevcut `GET /api/t/klines?symbol=SYM&interval=1h&limit=336` (14 gün × 24 saat = 336 saatlik mum) kullanılır; böylece kullanıcı diğer 6 grafikte `5m` veya `15m`'ye geçse bile 14 günlük Funding grafiğinin arka plan mumları eksiksiz kalır (`/futures/data/*` kotasından hiç yemez).

### 4.3. Progresif Yükleme, İstemci Önbelleği ve Hız Sınırı Koruması
- **İstek sırası:** `veri.html` önce `/fapi/v1/*` kaynaklı hızlı parçaları (`fr`, `klines` `1h/336`, `/api/t/tickers`) ve hemen ardından 6 `/futures/data/*` parçasını (`oi`, `topPos`, `globAcc`, `basis`, `topAcc`, `taker`) tetikler. Sunucunun tek kuyruğu `/futures/data/*` arasında `≥ 700 ms` kuralını korur.
- **`part=fr` satır sınırı:** `part=fr`, `limit=200` ile kırpılmaz; `/fapi/v1/fundingRate?limit=1000` önbelleğindeki tüm satırları döndürür (1 saatlik funding ödeyen coinlerde 14 gün = 336 satır gerektiği için). İstemci grafiği son 14 güne dilimler.
- **Kademeli çizim ve kademeli analiz:** Her parça döndüğünde ilgili grafik anında çizilir ve `DataAnalysisSession` eldeki verilerle güncellenir; tüm 7 parça tamamlandığında nihai skor kilitlenir.
- **İstemci önbelleği:** `veri.html` içinde `sym|period` anahtarlı `Map` (TTL: 60 sn) tutulur. `1h ↔ 15m` arasında geçişte veri 60 sn içindeyse **0 ağ isteği, 0 ms** gecikme ile çizilir.
- **Nesil sayacı (`gen`) + `AbortController`:** Coin veya zaman dilimi değiştiğinde devam eden eski istekler iptal edilir, eski yanıtlar asla yeni coinin ekranına yazılmaz.
- **Hata / 503 yönetimi:** `429/418` veya ağırlık > 1.500 durumunda `terminal.cjs` mevcut `retryAfter` ile `503` döner; `veri.html` yeniden deneme fırtınası yapmaz, üst çubukta geri sayım gösterir ve eldeki önbellekli/yüklü kartları korur.
- **Otomatik tazeleme:** Yalnızca pencere görünürken (`!document.hidden`) `5m/15m` için 60 sn, `1h+` için 120 sn aralıkla yeniler.

---

## 5. Veri Ekranı Düzeni ve 7 Grafik (`veri.html`, `veri.css`, `veri-charts.js`)

### 5.1. Sayfa Yapısı
1. **Üst Kontrol Çubuğu (Sticky):**
   - Sol: Coin adı (`TRUTH/USDT.P`), canlı fiyat + 24s % değişim, hızlı coin arama kutusu (`/api/t/evren` listesinden otomatik tamamlama) ve `↗ Terminalde aç` düğmesi.
   - Orta: Zaman dilimi sekmeleri (`5m` · `15m` · `1h` *[varsayılan]* · `4h` · `1d`). O coin için bu oturumda ziyaret edilmiş her TF sekmesinde hesaplanan son strateji skoru küçük renkli nokta/sayı rozetiyle görünür (ör. `1h ●82` · `15m ●64`).
   - Sağ: Strateji aç/kapa (`Düşüş Başlangıcı`), profil seçici (`Sıkı` | `Dengeli` | `Erken`), `⚙ Ayar` çekmecesi, `🔗 Takip` anahtarı ve `↻ Yenile` düğmesi.
2. **Strateji Karar Şeridi (Verdict Bar):**
   - Büyük durum rozeti + `0–100` skor (`GÜÇLÜ DÜŞÜŞ SİNYALİ` kırmızı, `ERKEN DÜŞÜŞ UYARISI` turuncu, `İZLEMEDE / ŞİŞME` sarı, `KOŞUL YOK` nötr).
   - 5 tıklanabilir koşul çipi: `OI Çıkışı`, `Funding Şişme→Dönüş`, `Balina vs Kalabalık`, `Basis Daralması`, `Taker Satış`. Tıklandığında ilgili grafik kartına kaydırır ve kartı kısa süre vurgular.
   - Tek satır sayısal özet cümlesi: `pass` veya `warn` durumundaki koşulların kısa metinlerini `' · '` ile birleştirerek üretilir (ör. `"OI -%6,4 (para çıkışı) · Funding +%0,19→+%0,08 soğudu · Büyük %60,3 L vs Kalabalık %70,1 S · Basis %0,47→%0,19 daraldı"`). Hiçbir koşul etkin değilse `"Seçili zaman diliminde belirgin düşüş başlangıcı koşulu yok."` yazar.
   - `⚙ Ayar` tıklandığında açılan ince ayar çekmecesi (eşikler değiştiği an tüm grafikler ve skor anında yeniden hesaplanır; `localStorage` `v1.t.veriCfg` içine kaydedilir).
3. **7 Grafik Izgarası (`2` sütunlu responsive grid; genişlik `< 900 px` ise `1` sütun):**
   Her kartta: başlık, aktif zaman damgasındaki (veya son) değerler, koşul durum etiketi, `⤢` tam genişlik büyütme düğmesi ve yüksek DPI (`devicePixelRatio`) destekli `<canvas>`.

### 5.2. Grafik Çizim Spesifikasyonları (`veri-charts.js`)
Tüm eksen tarihleri TR saati (`UTC+3`) ile biçimlenir. `veri.css`, `workspace.css` dosyasının `height: 100vh` yerleşim etkilerinden kaçınmak için `kart.html` gibi tema değişkenlerini (`:root` ve `:root[data-theme="black"]` — `--bg`, `--panel`, `--panel2`, `--line`, `--tx`, `--mut`, `--up`, `--dn`, `--warn`, `--acc`, `--mono`) kendi içinde tanımlar:

1. **Open Interest:** Sol eksen sarı dikey çubuklar (`sumOpenInterest` adet), sağ eksen beyaz sürekli çizgi (`sumOpenInterestValue` USD).
2. **Funding Rate (Son 14 Gün):** Sağ eksen altın/sarı çizgi + hafif dolgulu alan (son nokta canlı tahmini funding), yatay kesikli `frPeakMinPct` eşik çizgisi + `0%` çizgisi; kart başlığında **`Mumlar`** aç/kapa düğmesi (varsayılan açık — `1h × 336` fiyat mumlarını sol eksende yarı saydam arka planda gösterir).
3. **Top Trader Long/Short Ratio (By Positions):** `%0–100` yığılmış yeşil (`Long %`) / kırmızı (`Short %`) çubuklar + `%50` kesikli çizgi + başlıkta `Long % / Short % / Oran`.
4. **Top Trader Long/Short Ratio (By Accounts):** `%0–100` yığılmış yeşil / kırmızı çubuklar + `%50` çizgisi.
5. **Long/Short Ratio (Global Accounts):** `%0–100` yığılmış yeşil / kırmızı çubuklar + `%50` çizgisi.
6. **Basis (PERPETUAL):** Sol eksende altın/sarı alan (`Futures Price`) + beyaz çizgi (`Price Index`), sağ eksende `Basis Rate %` çizgisi (başlıkta `Futures`, `Index`, `Basis`, `Basis Rate %`).
7. **Taker Buy/Sell Volume:** Sol eksende karşılaştırmalı yeşil alış ve kırmızı satış hacim çubukları, sağ eksende beyaz/turuncu `Buy/Sell Ratio` çizgisi + `1.0` referans çizgisi.

### 5.3. Senkronize Etkileşim (6 + 1 Görünüm Penceresi Modeli)
- **7 grafikte ortak crosshair:** Herhangi bir grafikte imleç `t` zamanına geldiğinde diğer 6 grafikte en yakın zaman damgasında dikey kılavuz çizgisi çizilir ve tüm kart başlıkları o anın sayısal değerlerini gösterir.
- **6 + 1 yakınlaştırma ve kaydırma:**
  - `period`'a bağlı **6 grafik** (`oi`, `topPos`, `topAcc`, `globAcc`, `basis`, `taker`) tek bir ortak `[tMin, tMax]` görünüm penceresini paylaşır (tekerlek ile yakınlaştırma ve sürükleme 6'sını birlikte hareket ettirir).
  - **Funding Rate (14 Gün)** grafiği kendi bağımsız `[frMin, frMax]` görünüm penceresini korur (böylece `5m`/`15m` seçildiğinde 14 günlük funding 2 çubuğa sıkışmaz); ancak aktif 6-grafik aralığı `[tMin, tMax]` funding grafiği üzerinde hafif gölgeli bant olarak gösterilir. Çift tık, ilgili görünüm penceresini varsayılan aralığa sıfırlar.
- **Anotasyon katmanı:** Strateji motorunun ürettiği `annotations[chartId]` listesi ilgili canvas üstüne en son katman olarak çizilir; etiket kutuları canvas sınırından taşmayacak şekilde kelepçelenir.

---

## 6. Modüler Analiz Motoru (`data-engine.js` & `data-strategies.js`)

### 6.1. Motor Arayüzü (`web/public/data-engine.js`)
Mevcut `indicator-engine.js` ile aynı mimari ilkeler:
- `new DataStrategyRegistry()`:
  - `register({ id, name, direction, description, defaults, profiles, analyze })`: `id` (`/^[a-z][a-z0-9-]*$/`), `name`, `direction` (`'SHORT'|'LONG'|'NEUTRAL'`), `analyze` (fonksiyon) doğrulanır; mükerrer `id` hata fırlatır.
  - `list()`: kayıtlı stratejilerin salt-okunur özet listesi.
  - `get(id)`: tek strateji tanımı.
  - `createSession()`: yeni `DataAnalysisSession` örneği döndürür.
- `DataAnalysisSession`:
  - `setDataset(raw)`: `{ symbol, period, oi, topAcc, topPos, globAcc, taker, basis, fr, liveFr, klines }` alanlarını eksikse `[]`/`null` ile normalize eder ve salt-okunur kopyalar; önbelleklenmiş sonuçları temizler.
  - `evaluate(id, { profile, params } = {})`:
    - Kayıtlı olmayan `id` için `null` döndürür.
    - Profil + kullanıcı geçersiz kılmaları `defaults` üzerine birleştirilir (`mergedParams`).
    - Oturum sonuç önbelleği `JSON.stringify([id, profile || null, mergedParams])` anahtarıyla tutulur; böylece aynı veri setinde profil veya tek bir parametre değiştiğinde sonuç anında yeniden hesaplanır.
    - `context` nesnesi: `{ symbol, period, lookbackHours, nowT }`.
      - `lookbackHours`: `Number.isFinite(mergedParams.lookbackHours) && mergedParams.lookbackHours > 0 ? mergedParams.lookbackHours : defaultLookback(period)` (`defaults.lookbackHours = null`, yani varsayılan olarak `period`'a otomatik uyarlanır; kullanıcı ayarlardan pozitif sayı girerse onu kullanır, temizlerse yeniden otomatik moda döner).
      - `nowT`: veri setindeki tüm serilerin (ve varsa `liveFr.t` / `liveFr.nextFunding`) en büyük zaman damgasından deterministik olarak hesaplanır (tüm seriler boşsa `Date.now()`). Bu sayede geçmiş sentetik verilerle yapılan birim testleri zamandan bağımsız ve tekrarlanabilir olur.
    - `analyze(dataset, mergedParams, context)` `try/catch` içinde çalıştırılır; hata fırlatırsa çökmeden şu salt-okunur güvenli sonucu döndürür:
      ```js
      {
        strategyId: id, direction: def.direction, score: 0, level: 'none',
        label: 'ANALİZ HATASI', summary: '', error: String(err && err.message || err),
        params: mergedParams, missing: [], conditions: [],
        annotations: { oi: [], fr: [], topPos: [], topAcc: [], globAcc: [], basis: [], taker: [] }
      }
      ```
    - Normal sonuç biçimi (salt-okunur / `Object.freeze`):
      ```js
      {
        strategyId, direction, score, level, label, summary, error: null,
        params, missing,
        conditions: [{ id, chart, label, status, score, maxScore, detail, metrics }],
        annotations: { oi: [], fr: [], topPos: [], topAcc: [], globAcc: [], basis: [], taker: [] }
      }
      ```
    - `result.missing` yalnızca o stratejinin kullandığı zorunlu serilerden `< 5` noktası olanları listeler (`dusus-baslangici` için zorunlu küme: `['oi', 'fr', 'topPos', 'globAcc', 'basis', 'taker']`; `topAcc` grafikte gösterilir ancak bu strateji puanlamasına girmediği için `missing`'i kirletmez).

#### Anotasyon Sözleşmesi (`annotations[chartId]` elemanları)
`data-strategies.js` ile `veri-charts.js` arasındaki ortak çizim kontratı 4 ilkel tipten oluşur (`tone`: `'dn' | 'warn' | 'up' | 'acc'`, `axis`: `'left' | 'right'`):
- `{ type: 'hline', y, axis, text, tone }` — yatay referans/eşik çizgisi + etiket (ör. Funding `+%0,15`).
- `{ type: 'point', t, y, axis, text, tone }` — tek zaman-değer noktasında vurgulu halka + çağrı etiketi (ör. zirve).
- `{ type: 'arrow', t1, y1, t2, y2, axis, text, tone }` — `(t1, y1)` noktasından `(t2, y2)` noktasına yönlü ok + orta/uç etiketi (ör. OI düşüşü, Basis daralması, Balina çıkışı).
- `{ type: 'zone', t1, t2, text, tone }` — `[t1, t2]` zaman aralığında yarı saydam arka plan şeridi + üst etiket (ör. Taker satış baskısı bölgesi, Balina–Kalabalık ayrışma bölgesi).

### 6.2. İlk Strateji: `dusus-baslangici` (`web/public/data-strategies.js`)

#### Zaman Diline Uyarlanan Bakış Penceresi
`period` değerine göre varsayılan bakış penceresi (`lookbackHours`):
- `5m`: 8 sa · `15m`: 24 sa · `30m`: 48 sa · `1h`: 72 sa · `2h`: 120 sa · `4h`: 168 sa (7 g) · `6h/12h/1d`: 336 sa (14 g).
Kullanıcı ayarlardan `lookbackHours` değerini manuel değiştirebilir. Tüm koşul hesapları `[seriesLastT - lookbackHours * 3600e3, seriesLastT]` içindeki barları kullanır; Funding Rate penceresi `fr` serisinin son zaman damgasından geriye `max(14 gün, lookbackHours)` olarak alınır. En az `5` veri noktası olmayan bir zorunlu seri `status: 'missing'` sayılır.

#### Profil Varsayılanları

| Parametre | Açıklama | `siki` | `dengeli` *(varsayılan)* | `erken` |
|---|---|---|---|---|
| `lookbackHours` | Bakış penceresi (saat); `null` = `period`'a göre otomatik | `null` | `null` | `null` |
| `oiDropMinPct` | OI adet & USD zirveden min. düşüş (%) | `5.0` | `3.0` | `1.5` |
| `frPeakMinPct` | Funding zirve eşiği (%) | `0.15` | `0.10` | `0.05` |
| `frCoolMinRatio` | Funding zirveden min. soğuma oranı (`0–1`) | `0.25` | `0.20` | `0.15` |
| `whaleLongMinPct` | Büyük pozisyon (`topPos`) min. Long (%) | `58` | `55` | `52` |
| `crowdLongMaxPct` | Kalabalık (`globAcc`) maks. Long (%) | `42` | `45` | `48` |
| `whaleSpreadMin` | `topPos.long% - globAcc.long%` min. fark (puan) | `12` | `10` | `6` |
| `whaleUnwindMin` | `topPos.long%` zirveden min. gevşeme (puan) | `2.0` | `1.5` | `0.8` |
| `basisPeakMinPct` | Pozitif Basis Rate zirve eşiği (%) | `0.25` | `0.15` | `0.08` |
| `basisNarrowRatio` | Basis zirveden min. daralma oranı (`0–1`) | `0.40` | `0.35` | `0.25` |
| `takerRatioMax` | Son 3–5 bar ort. Taker Buy/Sell teyit eşiği | `0.93` | `0.95` | `0.98` |

#### 5 Koşulun Puanlama Mantığı (Toplam 100 Puan)

1. **`oi-exit` — OI Para Çıkışı (`maxScore: 25`, `chart: 'oi'`)**
   - Pencerede `qty` (adet) ve `usd` (USDT) serileri **bağımsız** olarak zirve ve dönüş açısından kontrol edilir:
     - Bir metrik `m` için zirve indeksi `iPeak <= n - 3` (en az 2 bar geride) ve son 3 bar eğimi negatifse (`vals[n - 1] < vals[n - 3]`) `mDown = true` sayılır; düşüş yüzdesi `mDrop = (peak - last) / peak * 100`.
     - `qtyOk = qtyDown && qtyDrop >= oiDropMinPct`, `usdOk = usdDown && usdDrop >= oiDropMinPct`.
   - `qtyOk && usdOk` → `pass` (**25**)
   - `(qtyOk || usdOk) || (qtyDown && usdDown && qtyDrop >= oiDropMinPct * 0.5 && usdDrop >= oiDropMinPct * 0.5)` → `warn` (**12**)
   - Aksi halde → `fail` (**0**)
   - Anotasyon (`oi`, yalnızca `pass` veya `warn` iken): `point` (USD zirvesi, `axis: 'right'`) + `arrow` (USD zirvesinden son bara düşüş oku, `axis: 'right'`, metin: `OI -%X / USD -%Y`).

2. **`fr-exhaustion` — Funding Şişme & Dönüş (`maxScore: 25`, `chart: 'fr'`)**
   - Son `max(14 gün, lookbackHours)` penceresindeki `fr` serisi + varsa `liveFr` (`t = liveFr.t ?? liveFr.nextFunding ?? (lastFrT + (liveFr.intervalHours || 8) * 3600e3)`) tek dizide değerlendirilir.
   - `frPeak = max(ratePct)`, `frNow = son değer`.
   - `frPeak >= frPeakMinPct` ise:
     - `frNow <= frPeak * (1 - frCoolMinRatio)` (veya `frNow < 0`) → `pass` (**25**)
     - Şişme var ama henüz yeterince soğumamış → `warn` (**12**, *"Aşırı şişme var, dönüş bekleniyor"*)
   - `frPeak < frPeakMinPct` → `fail` (**0**).
   - Anotasyon (`fr`): yatay eşik çizgisi (`hline`, `y: frPeakMinPct`, `axis: 'right'`) her zaman gösterilir; `pass`/`warn` iken zirve `point` ve soğuma başladıysa zirveden son noktaya `arrow` (`axis: 'right'`, metin: `Zirve +%X → +%Y`).

3. **`whale-crowd` — Balina vs Kalabalık & Büyük Çıkışı (`maxScore: 20`, `chart: 'topPos'`)**
   - `topPos` ve `globAcc` verilerinin ikisi de `>= 5` bar olmalıdır (eksik olanlar `missing` listesine girer ve koşul `status: 'missing'` olur).
   - Son noktalardaki `posNow = topPos.last.longPct`, `globNow = globAcc.last.longPct`, `spread = posNow - globNow`.
   - Pencerede `posPeak = max(topPos.longPct)` (zaman damgası `topPosPeakT`), `unwind = posPeak - posNow`.
   - Ayrışma sağlanıyor (`(posPeak >= whaleLongMinPct && globNow <= crowdLongMaxPct) || spread >= whaleSpreadMin`):
     - Ayrışma + `unwind >= whaleUnwindMin` (büyük pozisyonlar zirveden kâr alıp çıkıyor) → `pass` (**20**)
     - Yalnız ayrışma var, büyükler henüz çıkmamış → `warn` (**10**)
   - Aksi halde → `fail` (**0**).
   - Anotasyonlar (yalnızca `pass` veya `warn` iken): `topPos` üzerinde zirveden çıkış `arrow` (`axis: 'left'`, metin: `Büyük %X→%Y L`, `pass` iken; `warn` iken zirve `point`) + `globAcc` üzerinde `[topPosPeakT, lastGlobT]` aralığında ayrışma `zone` (`Büyük %X L vs Kalabalık %Y S`).

4. **`basis-cooling` — Basis Daralması (`maxScore: 20`, `chart: 'basis'`)**
   - Pencerede `basisPeak = max(basisRatePct)` (indeksi `iPeak`), `basisNow = son basisRatePct`.
   - `basisPeak >= basisPeakMinPct` ise:
     - Zirve son bar değil (`iPeak <= n - 2`) ve (`basisNow <= basisPeak * (1 - basisNarrowRatio)` veya `basisNow <= 0`) → `pass` (**20**)
     - Zirve son bar değil ve `basisNow < basisPeak * 0.85` → `warn` (**12**, *"Basis gevşemeye başladı"*)
     - Henüz daralmamış yüksek coşku (`basisNow >= basisPeak * 0.85`) → `warn` (**8**, *"Vadeli coşku yüksek, daralma bekleniyor"*)
   - `basisPeak < basisPeakMinPct` → `fail` (**0**).
   - Anotasyon (`basis`, yalnızca `pass` veya `warn` iken): `point` (zirve `Basis %X`, `axis: 'right'`) + daralma varsa zirveden son bara `arrow` (`axis: 'right'`, metin: `%X → %Y`).

5. **`taker-sell` — Taker Satış Baskısı Teyidi (`maxScore: 10`, `chart: 'taker'`)**
   - Son `min(4, rows.length)` barın ortalama `buySellRatio` değeri (`avgRatio`) hesaplanır.
   - `avgRatio <= takerRatioMax` → `pass` (**10**)
   - `avgRatio < 1.0` → `warn` (**5**)
   - Aksi halde → `fail` (**0**).
   - Anotasyon (`taker`, yalnızca `pass` veya `warn` iken): son 4 barlık satış baskısı `zone` (`Satış baskısı R=0.XX`).

#### Eksik Veri Normalizasyonu ve Karar Seviyeleri
- `availableMax = sum(c.maxScore for c where c.status !== 'missing')`.
- `availableMax === 0` ise `score = 0, level = 'none'`.
- Aksi halde `score = Math.round(rawScore / availableMax * 100)`.
- `corePassed` = ilk 4 ana koşuldan (`oi-exit`, `fr-exhaustion`, `whale-crowd`, `basis-cooling`) `pass` olanların sayısı; `coreWarned` = `warn` olanların sayısı.
- **Karar Seviyesi:**
  - `score >= 70 && corePassed >= 3` → `level: 'strong'`, `label: 'GÜÇLÜ DÜŞÜŞ SİNYALİ'` *(OI + Funding + Basis 3'lü çekirdeği = 70 puan tek başına güçlü sinyali karşılar)*
  - `score >= 50 && (corePassed >= 2 || (corePassed >= 1 && coreWarned >= 2))` → `level: 'early'`, `label: 'ERKEN DÜŞÜŞ UYARISI'`
  - `score >= 20 || coreWarned >= 2` → `level: 'watch'`, `label: 'İZLEMEDE / ŞİŞME'` *(ör. FR zirvede 12 + Basis yüksek 8 = 20 puan, 2 warn → `watch`)*
  - Aksi halde → `level: 'none'`, `label: 'KOŞUL YOK'`

---

## 7. Hata Yönetimi ve Uç Durumlar

- **Yeni listelenmiş veya az verili coin:** 5'ten az bar dönen parçalar `missing` işaretlenir, grafiği *"Yeterli geçmiş veri yok"* mesajı gösterir, motor çökmez.
- **Basis desteklemeyen sözleşme (ör. endeks/özel kontrat):** `/api/t/veri?part=basis` `unavailable: true` döner; kart bilgi notu gösterir, skor kalan 80 puan üzerinden normalize edilir.
- **Pop-up engelleyici:** `window.open` `null` dönerse ana terminalde kısa uyarı gösterilir (kullanıcı tek tıkla izin verebilir).
- **Binance 429/418/503:** Mevcut `terminal.cjs` engel mekanizması devrededir; `veri.html` `retryAfter` süresince yeni istek atmaz.

---

## 8. Doğrulama ve Test Planı

1. **Yeni birim testleri (`db/test-data-engine.cjs`, `node --test`):**
   - `DataStrategyRegistry`: geçerli kayıt, geçersiz kimlik/fonksiyon reddi, mükerrer kimlik reddi, hatalı strateji izolasyonu, girdi immutable/donukluk kontrolü.
   - `dusus-baslangici`:
     - Tam düşüş kılavuzu verisi (`FIGHTUSDT` benzeri sentetik seri) → `strong`, `score >= 70`, 4/4 ana koşul `pass`, beklenen anotasyonlar (`hline`, `point`, `arrow`, `zone`).
     - Henüz kırılmamış şişme (OI yükselmeye devam ediyor, FR zirvede, Basis yüksek) → `watch` (`score >= 20`, `coreWarned >= 2`), `strong` veya `early` üretmez.
     - Yatay/sakin piyasa → `none`, `score < 20`.
     - `basis: []` eksik veri senaryosu → `missing: ['basis']`, normalize skor hesabı doğru.
     - `siki` / `dengeli` / `erken` profilleri ve özel parametre override testleri.
     - Zaman dilimine uyarlanan pencere (`15m` vs `1h`) testi.
2. **Sunucu uç testleri (`db/test-terminal.cjs` genişletme):**
   - `/api/t/veri` için 7 parçanın tamamı (`oi`, `topAcc`, `topPos`, `globAcc`, `taker`, `basis`, `fr`) sahte `fetch` ile doğrulanır.
   - Geçersiz `part`, `period`, `symbol` → `400`.
   - `oi` ve `fr` için mevcut `/api/t/oi` ve `/api/t/turev` ile önbellek anahtarı paylaşımı doğrulanır.
   - `/futures/data/*` isteklerinde `700 ms` ara kuralı ve `basis` HTTP 400 toleransı doğrulanır.
3. **Regresyon testleri:**
   - `node --test db/test-data-engine.cjs db/test-indicator-engine.cjs db/test-workspace-layout.cjs`
   - `node db/test-terminal.cjs`, `node db/test-radar.cjs`, `node db/test-popout.cjs`, `node db/test-drawing.cjs`, `node db/test-alarm.cjs`, `node db/test-position.cjs`, `node db/test-yorulma.cjs`
4. **Canlı doğrulama:** Web servisi `data/kontrol/web.yeniden` ile yeniden başlatılıp `http://localhost:3200/terminal.html` ve `http://localhost:3200/veri.html?s=BTCUSDT` üzerinden canlı veri akışı ve 7 grafik doğrulanır.
