# Eğitim Videoları — Ses Metinleri ve Çalışma Rehberi Özeti

Son güncelleme: 30.12.2026 (ilk seri 16.12.2026: 14 video · yeni eklenen 30.12.2026: 35 video = toplam **49 video**, ~15 saat 16 dakika). Tüm videolar `whisper.cpp` (`ggml-large-v3-turbo-q8_0`, Türkçe, GPU) ile yazıya döküldü ve çalışma notları `egitim/notlar.json` içine işlendi.
Her video için temizlenmiş düz metin (`.txt`) ve zaman damgalı altyazı (`.srt`) dosyaları aynı klasörde hazırlandı.

> **Not:** Tüm videoların püf noktaları, dikkat maddeleri ve zaman damgalı kritik anları terminaldeki **Eğitim** panelinde (`egitim/notlar.json`) aktif olarak gösterilir; bot motoruna (`engine/`, `rules/`) dokunulmaz.

### Ses Dökümündeki Sık Konuşma/Telaffuz Karşılıkları
- `linrek` = LinReg (Linear Regression) · `mavilim` = MavilimW · `VT Crossbar` = WT Cross Bar (WaveTrend) · `otofibo` = Auto Fib Extension
- `kroz / roz` = Cross margin · `isolate onix` = Isolated 10x · `heykinaşı` = Heikin Ashi · `Minus` = Binance · `bul iş` = Bullish
- `Clyde / Clive / Fly / Klay` = KLAY · `SANT` = SAND · `VaxP` = WAXP · `Agix` = AGIX · `Zil` = ZIL · `Lit` = LIT · `Bu` (woo videosu) = WOO
- `S-T-R'ye bağladı` = Testereye bağladı · `SR indikatörü` = Özel destek/direnç (Support/Resistance) göstergesi

---

## Dosya Listesi (14 Video — Toplam ~3 saat 38 dakika)

| # | Video | Süre | Satır | Kelime | Metin | Altyazı | Tür |
|---|---|---|---|---|---|---|---|
| 1 | `M1 bot ve Cros KASA.mp4` | 04:23 | 48 | 461 | `M1 bot ve Cros KASA.txt` | `.srt` | Eğitim |
| 2 | `Dema9 ve 5m.mp4` | 01:15 | 12 | 96 | `Dema9 ve 5m.txt` | `.srt` | Eğitim |
| 3 | `M1 ve Nadara Watson.mp4` | 02:07 | 5 | 61 | `M1 ve Nadara Watson.txt` | `.srt` | Eğitim |
| 4 | `UYUMSUZLUK.mp4` | 02:26 | 7 | 97 | `UYUMSUZLUK.txt` | `.srt` | Eğitim |
| 5 | `4S ve 4s sniper.mp4` | 05:12 | 42 | 534 | `4S ve 4s sniper.txt` | `.srt` | Eğitim |
| 6 | `FIBONACI.mp4` | 02:18 | 9 | 181 | `FIBONACI.txt` | `.srt` | Eğitim |
| 7 | `v3.mp4` | 01:30 | 16 | 155 | `v3.txt` | `.srt` | Eğitim |
| 8 | `Funding RATE.mp4` | 22:00 | 54 | 662 | `Funding RATE.txt` | `.srt` | Eğitim + Canlı Kayıt |
| 9 | `tahta takibi.ts` | 07:03 | 76 | 714 | `tahta takibi.txt` | `.srt` | Eğitim |
| 10 | `03.12.2022 FLM.mp4` | 16:21 | 130 | 720 | `03.12.2022 FLM.txt` | `.srt` | Canlı İşlem |
| 11 | `09.10.2022 STMX.mp4` | 14:45 | 68 | 443 | `09.10.2022 STMX.txt` | `.srt` | Canlı İşlem |
| 12 | `woo 9.10.2022.mp4` | 06:37 | 29 | 269 | `woo 9.10.2022.txt` | `.srt` | Canlı İşlem |
| 13 | `16.10.2026_SAND.mp4` | 58:52 | 139 | 616 | `16.10.2026_SAND.txt` | `.srt` | Canlı İşlem |
| 14 | `21.10.2022 KLAY.mp4` | 1:13:06 | 329 | 2.144 | `21.10.2022 KLAY.txt` | `.srt` | Canlı İşlem |
| 15 | **Güncel M1 Kitapçığı (PDF)** | 6 sayfa | — | — | `M1 Kitapcigi.md` | — | Doküman |

---

## Ek Doküman — Güncel M1 Botu Kitapçığı (`M1 Kitapcigi.md`)
- **Uyarı (`⚠️`) eşikleri (1m):** RSI **> 70 / < 30** ve Stoch RSI (K/D) **> 90 / < 10**. İkisi birden aşırı bölgedeyse çift uyarı gelir; orta değerlerdeki sinyallerin grafiğini açmaya gerek yoktur.
- **Giriş zamanlaması:** Peş peşe 3–4 sn arayla seri sinyal gelirken hemen girilmez; **15–30 saniye** beklenip sinyaller durakladığında/kesildiğinde **1h / 4h / 1d** ve **BTC** kontrolüyle ters yöne (yorulmaya) scalp açılır (kitapçıktaki 8 örnekte 8x–10x ile +%6.66 ile +%27.98 arası kâr).
- Tam döküm ve 8 ekran görüntüsü örneği: `M1 Kitapcigi.md`.

---

## Bölüm A — Eğitim ve Strateji Videoları

### 1. M1 Bot ve Cross Kasa (`M1 bot ve Cros KASA.mp4`, 04:23)
- **Kasa ve seviye mantığı:** 1. seviyede 10$ sermayeyi 3x kârla 40$'a çıkardıktan sonra 2. seviyede kasa **50$** yapılır ve **Cross margin** ile pratik yapılır (50$'dan fazla sermaye konmaz).
- **İşlem boyutu:** Sermayenin %1–2'si, yani **1$ × 10x** (10$ pozisyon büyüklüğü). M1 alarmları sonrası bol pratik; **%8–10** kâr görünce çıkış.
- **4S / 4S Sniper yön pratiği:** Haftalık/günlük trendi görmek ve psikolojiyi yönetmek için 1$ × 10x ile swing bırakılır.
- **Ekleme kuralı (yalnızca pratik/psikoloji eğitimi için):** Vadeli işlemlerde normalde ekleme son tercihtir (terste zararına kapatılır). Ancak cross kasa ve psikoloji pratiği için en az **-%200 / -%300 PNL** görülünce yalnızca **1 kez** 1$ × 10x ekleme denenir.

### 2. DEMA 9 ve 5 Dakikalık Grafik (`Dema9 ve 5m.mp4`, 01:15)
- **Gösterge:** TradingView'da **Double EMA (DEMA 9)** eklenir, görünür renkte kalınlaştırılır.
- **Kullanım:** Özellikle **M1 alarmı sonrasında 5 dakikalık grafikte** dönüş ve short giriş teyidi için kullanılır.
- **Giriş kuralı:** M1 alarmından sonra 5m mumlar hâlâ DEMA 9 üzerindeyse yön yukarı devam edebilir — beklenir. Mumların **DEMA 9 altına inmesi** short için uygun giriş noktasıdır.
- **Hedef:** LinReg negatif bölgesinden **Mavilim** indikatörüne kadar short alınabilir.

### 3. M1 ve Nadaraya-Watson (`M1 ve Nadara Watson.mp4`, 02:07)
- **Kullanım:** M1 botundan gelen özellikle **çift ünlemli** alarmlar sonrası short giriş öncesi **Nadaraya-Watson zarf açıklığına** bakılır.
- **Şartlar:**
  1. 1m/5m Nadaraya-Watson bandının arası açık olmalı (dar bantta girilmez).
  2. 5 dakikalıkta SR indikatörü üstte olmalı.
  3. 1 saatlik grafikte fiyat LinReg orta bandına dayanmışsa short giriş desteklenir.

### 4. Uyumsuzluk (`UYUMSUZLUK.mp4`, 02:26)
- **Örnek kurulum:** Coin zirve yapmış, **4 saatlikte zirvede**, **5 dakikalıkta uyumsuzluk** var ve **RSI, SMA'sını kesmiş**.
- **Hedef ve çıkış:** En azından **5 dakikalık LinReg orta bandına** limit emirle hedef konur.
- **Disiplin:** Hedef gerçekleşince çıkılır; *"Scalping'de açgözlü olunmaz"*, fiyat orta banttan destek alıp tekrar yukarı dönebilir.

### 5. 4S ve 4S Sniper (`4S ve 4s sniper.mp4`, 05:12)
- **4S botu:** 4 saatlik grafikte **WT Cross Bar** yeşil/kırmızı noktacıklarında alarm verir. Büyük zaman dilimleriyle (4h + 1d) birlikte okunmalıdır.
  - *AGIX örneği (09:20):* Günlükte Mavilim'e dokunmuş, Auto Fibo'dan destek almış, 4h'de uyumsuzluk var → 1$ × 10x long. Ancak Mavilim üstünde satış baskısı ve LinReg negatif bölgede olduğu için çok açgözlü olunmadan kapatılmalı.
- **4S Sniper botu:** 4 saatlikte **RSI'ın SMA'yı kesmesiyle** alarm verir.
  - *WAXP örneği:* 4h yeşil alarm, Fibonacci çizgilerine dokunmuş. Günlükte geri çekilme ihtimali olsa da 1$ × 10x ile pratik yapılır.
- **Hedef/Çıkış:** Özel **SR indikatörünün hemen altına** emir verilebilir (örnekte 1 saat içinde %80–%100 kâr). 4h grafiğe göre açıldığı için swing sayılır.
- **Not:** Negatif (short) uyumsuzluk alarmları için de aynı mantık geçerlidir.

### 6. Fibonacci (`FIBONACI.mp4`, 02:18)
- **4 saatlik grafik (3. pencere):** Manuel Fibonacci çizim araçlarıyla destek/direnç ve dönüş noktaları bolca çalışılmalı.
- **Günlük grafik:** **Auto Fib Extension** (Otomatik Fibonacci) eklenir; özellikle günlük zaman diliminde destek/hedef tahmini için çok etkilidir.
- **Uyarı:** Sürekli indikatör değiştirmek zarar verir; sabit bir gösterge setine alışılmalıdır.

### 7. V3 Hacim Botu (`v3.mp4`, 01:30)
- **Kural:** Hacim olmadan scalping yapılmaz. V3 botu **en az %8 hacim değişikliğini** bildirir.
- **Özellikle %20+ hacim değişiklikleri:** Coini sert hareketlendirebilir (long da olabilir short da — bot al/sat sinyali vermez, yalnızca radar açar).
- **Zorunlu teyit:** V3 alarmıyla birlikte mutlaka **BTC'nin yönü** ve coinin TradingView grafiği aynı anda incelenmelidir.

### 8. Funding Rate (`Funding RATE.mp4`, 22:00)
- *Not: İlk ~4 dakika konu anlatımı, kalan ~18 dakika hızlandırılmamış canlı işlem ekran kaydıdır (sessiz).*
- **Mekanizma:** Standart FR `+0.0100%` (pozitif, 8 saatte bir). Spot-futures farkı açıldıkça ödeme aralığı **4 saate** veya **2 saate** düşebilir.
- **Kesinti hesabı:** Ücret giriş teminatı üzerinden değil, **kaldıraçlı pozisyon büyüklüğü** üzerinden kesilir. Örnek: 100$ × 10x = 1.000$ short pozisyonda `-%2` FR ile her 2 saatte **20$** kesilir; 5 ödemede 100$ ana para sadece FR kesintisiyle sıfırlanır.
- **Negatif FR kuralı:** FR `-%2` civarındayken **asla short açılmaz** (`-%3` / `-%4`'e büyüyüp sert pump yapabilir). Yanlışlıkla short'ta kalındıysa ve FR hızla eksiye büyüyorsa hemen kapatılmalı.
- **FR Botu ile fırsat:** Özellikle ayı sezonunda pump yapacak coinleri yakalamada kullanılır. Peş peşe düzenli artan negatif FR alarmları pump habercisi olabilir (sermaye bölünerek en az 20 gözlem/pratik öneriliyor).

### 9. Tahta Takibi — TradingView Dışı 3 Önemli Gösterge (`tahta takibi.ts`, 07:03)
1. **Order Book (Emir Defteri):**
   - Ayarlardan alıcı/satıcı oran çubuğu açılır, sağ üstten en geniş fiyat adımı (aggregation) seçilir.
   - Yakın kademelerdeki yoğun alıcı/satıcı duvarları takip edilir (örn. 25$'da 1,15M$ alıcı vs 200K$ satıcı).
   - **Manipülasyon uyarısı:** Videoda 10x ile 25.000$ limit emri 32$ kademesine girilip anında tahtada görünmesi ve iptal edilmesi canlı gösteriliyor. Emirler sahte olabilir ve yalnızca Binance Futures'ı gösterir (spot ve diğer borsalar hariç). Yine de dönüş/destek teyidi için indikatör olarak kullanılır.
2. **CoinGlass — Liquidation Heatmap:**
   - Standart 24s yerine **12 saatlik** görünüm tercih edilir. Sarı bölgeler yoğun likidasyon kümeleridir.
   - Coinler (BTC izin verirse) likidasyonun yoğun olduğu seviyelere doğru hareket edip orayı temizlemek ister.
   - Sadece Binance değil **Bybit, OKX** gibi diğer borsalardaki likidasyon kümeleri de kontrol edilmeli.
3. **Binance Duyurular (Telegram Botu):**
   - Yeni listeleme ve özellikle **delist** duyuruları izlenir. Delist edilecek coinlerde işlem yapılmaz (sert ters hareket veya tahtadan kaldırılma riski).

---

## Bölüm B — Canlı İşlem Kayıtları (Ekim 2022 Kasa Serisi)

*Bu 5 video, eğitmenin 3 Ekim 2022'de **10$ kasa** ile başlayıp 30 günde **3x (40$)** hedeflediği canlı işlem günlüğünün kayıtlarıdır (`03.12.2022 FLM` ve `16.10.2026_SAND` dosya adlarındaki ay/yıl yazımları kayıt tarihine göre Ekim 2022 serisinin parçasıdır).*

### 10. FLM Canlı İşlem (`03.12.2022 FLM.mp4`, 16:21 — Kasa: 10$ → 10,67$)
- **Tarih/Saat:** 03.10.2022, 22:38 M1 sinyali → 23:00 (4h kapanışı) sonrası işlem tamamlandı.
- **Kurulum:** FLM %3 değerlenmiş, 4h EMA 200 ve yeni 4h mum açılışı izleniyor. Mavilim üzerinde pozitif bölgede kapanışla **Isolated 10x long** (99$ ≈ %100 kasa) açılıyor.
- **Çıkış ve disiplin:** Limit emir + alarm (`0.1214`) konuyor, **+%6,7 (~+%7)** kârla 10,67$'a çıkılıyor.
- **Kritik uyarı:** İşlem bittiğinde kasa defterine `FLM` yerine dalgınlıkla `LIT` yazmış — *"Defterdeki hata düzelir ama TradingView'da FLM analiz edip borsada başka coinde işlem açmak büyük tehlikedir"*. Her zaman limit emirle, acele etmeden işlem yapılmalı.

### 11. STMX Canlı İşlem (`09.10.2022 STMX.mp4`, 14:45 — Kasa: ~19,12$)
- **Tarih/Saat:** 09.10.2022 (Pazar), 14:35. 53 ve 55 geçe peş peşe iki sinyal.
- **Okuma:** Hacim 88M'dan 926M'a ve 1 milyarın üstüne fırlamış ama satış artmış, tahta dengelenmiş, alıcılar yeni saat dilimiyle vazgeçmiş. **4 saatliği kıramamış**, 1 saatlik hâlâ kırmızı → **sermayenin yarısıyla short**.
- **Çıkış:** Hedef **+%5** (`0.00747`). Limit satış gerçekleşmiş (TradingView Heikin Ashi kaynaklı alarmı çalmamış olsa da borsada emir dolmuş).
- **Kasa durumu:** 7. günde planlanan kasa 17$ iken 19$'a ulaşarak 2 gün önden gidiyor.

### 12. WOO Canlı İşlem (`woo 9.10.2022.mp4`, 06:37)
- **Tarih/Saat:** 09.10.2022, 15:30 sinyali.
- **Okuma:** Yüksek hacme rağmen **4 saatlik EMA 200 tepesinden** baskı yemiş, kıramayıp son çırpınışı yapmış → hızlıca **Isolated 10x short** (önceki işlemde Cross kalmış, hemen Isolated'a düzeltiyor — *"Aman dikkat edin"*).
- **Ders:** Kısa bir "ısırık" alıp hedefi görünce beklemeden kapatmak. Yüksek hacimli tahtada 5–10 bin doları bile rahat kaldıracak likidite var.

### 13. SAND Canlı İşlem (`16.10.2026_SAND.mp4`, 58:52 — Kasa: 16,92$)
- *Yapı:* İlk bölüm hızlandırılmış anlatımlı kayıt (~9 dk), devamı aynı işlemin normal hızda tam OBS kaydı (~50 dk, büyük kısmı sessiz bekleme).
- **Okuma:** İlk başta yeşil bölgede (pozitif trend) olduğu için short'a erken atlanmamış — *"Yeşilin içinde bir girersin, iki girersin, üçüncüde havalanır, korkar satarsın, sonra sistem çalışmıyor dersin"*.
- **Giriş teyidi:** 1 dakikalıkta hareket açılıp düzeltme yaptıktan sonra **negatif bölge** ve **hacim düşüşü (26M → 1M)** beklenerek limit emirle **short** girilmiş.
- **Tavsiye:** Kendi işlemlerini **OBS ile kaydedip** sonradan geri izlemek scalping öğrenmede en etkili yöntem.

### 14. KLAY Canlı İşlem (`21.10.2022 KLAY.mp4`, 1:13:06 — Kasa: 72,75$ → 2x+ üstü)
- **Bağlam:** 21.10.2022 Cuma öğleden sonra, ayı sezonu. Hafta sonuna girerken büyük oyuncuların çıkışı nedeniyle temkinli olunmalı.
- **V3 + M1 farkı:** M1 %1 fiyat artışı görmeden bile V3 **%3'lük kademeli hacim artışlarını** yakalayabilir (videoda `ZIL` örneği: M1 vermeden V3 %3 hacim artışı vermiş).
- **KLAY analizi (sabır dersi):**
  - 15:00 saatinde 243M hacim varken 16:00 kapanışına 3 dk kala 172M/186M'a düşmüş; 4h çizgisinin altında.
  - 0.14–0.15 kademelerinde tahtacılar var; testere görüntüsü nedeniyle **hemen atlamıyor** (*"Göremediğim işleme girmem, KLAY babamızın oğlu değil"*).
  - 15m ATR / Fibonacci robot sinyallerinin sadece "radar açma" amaçlı olduğu vurgulanıyor.
  - Hacim düşüşü ve BTC zayıflığı teyit edilince (`0.1453`) short açılıyor.
- **Çıkış ve psikoloji:** Tahtada yer değişimi ve spotta alım şüphesiyle testereye bağlayınca "pazartesiye kadar düşer" gibi uzun tahminlere/kibre kapılmadan **+%13–14 kârda** işlemi kapatıyor (*"Kısa kısa yerlerden ısırık alıp kaçıyoruz, kibirlenmeyin"*).

---

---

## Yeni Eklenen Videolar (30.12.2026 — 35 Video, ~11 saat 38 dakika)

> **Birebir kopya (SHA-256) notu:** `KLAY 21102022.mp4` dosyası `21.10.2022 KLAY.mp4` ile, `Bilgilendirme Önemli.mp4` dosyası ise `Bilgilendirme Önemli 08102022.mp4` ile bayt düzeyinde aynıdır; her iki dosya adı için de çalışma notları eksiksiz eşlenmiştir.

| # | Video | Süre | Satır | Kelime | Kritik An | Tür |
|---|---|---|---|---|---|---|
| 16 | `Trade History.mp4` | 03:00 | 19 | 234 | 5 | Bilgilendirme |
| 17 | `Ozet 5102022.mp4` | 03:12 | 30 | 233 | 5 | Özet |
| 18 | `inceleme 06102022.mp4` | 05:27 | 47 | 311 | 6 | İnceleme |
| 19 | `Bilgilendirme Önemli 08102022.mp4` | 08:36 | 68 | 770 | 7 | Bilgilendirme |
| 20 | `Bilgilendirme Önemli.mp4` | 08:36 | 68 | 770 | 7 | Bilgilendirme *(08.10.2022 kopyası)* |
| 21 | `Bilgilendirme Önemli 12102022.mp4` | 15:13 | 152 | 1.406 | 8 | Bilgilendirme |
| 22 | `KLAY 2 22102022.mp4` | 03:28 | 29 | 261 | 5 | İnceleme |
| 23 | `LIT 04102022.mp4` | 1:00:17 | 279 | 2.251 | 10 | Canlı İşlem |
| 24 | `REN 04102022.mp4` | 10:25 | 83 | 493 | 6 | Canlı İşlem |
| 25 | `ENS 05102022.mp4` | 50:19 | 229 | 1.918 | 10 | Canlı İşlem |
| 26 | `LIT 05102022.mp4` | 10:57 | 78 | 494 | 6 | Canlı İşlem |
| 27 | `INJ 05102022.mp4` | 08:41 | 49 | 214 | 6 | Canlı İşlem |
| 28 | `INJ 2 06102022.mp4` | 26:16 | 153 | 1.363 | 8 | Canlı İşlem |
| 29 | `REEF 06102022.mp4` | 10:26 | 142 | 679 | 6 | Canlı İşlem |
| 30 | `REEF 2  07102022.mp4` | 28:38 | 159 | 1.451 | 10 | Canlı İşlem |
| 31 | `SUSHI 07102022.mp4` | 29:58 | 205 | 1.161 | 10 | Canlı İşlem |
| 32 | `EGLD 09102022.mp4` | 33:13 | 191 | 1.267 | 8 | Canlı İşlem |
| 33 | `TRX 10102022.mp4` | 31:42 | 198 | 1.130 | 8 | Canlı İşlem |
| 34 | `ETC 10102022.mp4` | 14:18 | 135 | 851 | 6 | Canlı İşlem |
| 35 | `MKR 10102022.mp4` | 05:06 | 40 | 271 | 6 | Canlı İşlem |
| 36 | `TOM 1 11102022.mp4` | 26:50 | 87 | 676 | 7 | Canlı İşlem |
| 37 | `TOM 2 11102022.mp4` | 21:59 | 74 | 569 | 8 | Canlı İşlem |
| 38 | `ATOM 12102022.mp4` | 07:46 | 75 | 439 | 6 | Canlı İşlem |
| 39 | `1000Shib 13102022.mp4` | 13:15 | 72 | 743 | 6 | Canlı İşlem |
| 40 | `REEF 14102022.mp4` | 10:36 | 75 | 651 | 6 | Canlı İşlem |
| 41 | `ALPHA 16102022.mp4` | 11:59 | 50 | 529 | 6 | Canlı İşlem |
| 42 | `FLM 16102022.mp4` | 44:25 | 142 | 1.097 | 9 | Canlı İşlem |
| 43 | `KLAY 21102022.mp4` | 1:13:06 | 329 | 2.144 | 11 | Canlı İşlem *(21.10.2022 KLAY kopyası)* |
| 44 | `APT 23102022.mp4` | 50:45 | 360 | 2.558 | 10 | Canlı İşlem |
| 45 | `STG 23102022.mp4` | 17:26 | 65 | 396 | 6 | Canlı İşlem |
| 46 | `REEF 25102022.mp4` | 04:03 | 17 | 111 | 4 | Canlı İşlem |
| 47 | `SUSHI 25102022.mp4` | 05:19 | 18 | 149 | 6 | Canlı İşlem |
| 48 | `FLOW1 26102022.mp4` | 23:43 | 137 | 986 | 7 | Canlı İşlem |
| 49 | `FLOW 2 26102022.mp4` | 07:55 | 44 | 231 | 5 | Canlı İşlem |
| 50 | `DOGE 29102022.mp4` | 11:05 | 62 | 445 | 6 | Canlı İşlem |

---

## Bölüm C — Yeni Bilgilendirme, Özet ve İnceleme Videoları (30.12.2026)

### 16. Trade History (`Trade History.mp4`, 03:00)
- Kasa defterindeki 21,29$ yazım hatası 21,5909$ olarak düzeltiliyor; market satıştan kalan net kazancın 1,44$ olduğu gösteriliyor.
- Kasa yönetimi kuralı: 10$ → 20$ olunca 15$ × 10x ile devam edilebilir, fakat 1 cent bile zarar yazılırsa satır kırmızı işaretlenip ısrarcı olmadan tekrar 10$'a dönülür.
- Binance Trade History ekranında (EGLD, STMX vb.) saat, giriş-çıkış, Maker/Taker rolü ve 1,4965$ → 1,44$ farkını oluşturan 10x işlem ücreti kesintisi anlatılıyor.
- Gece 01:00'e kadar yorgun halde zorlamanın kırmızı seriye yol açacağı vurgulanarak dinlenme disiplini hatırlatılıyor.

### 17. Ozet 5102022 (`Ozet 5102022.mp4`, 03:12)
- Tarih: 05.10.2022 · INJ ve ENS işlemleri üzerinden kafa karışıklığını gidermek amacıyla çekilmiş kısa özet.
- INJ'de düzenli ayı uyumsuzluğu görülmesine rağmen artan hacim ve alıcı yoğunluğu nedeniyle düşüş öncesi kısa bir long fırsatı değerlendirilmiş.
- Eğitim boyunca agresif oynamak yerine kontrollü ilerleyerek ayı sezonunun ortasında dahi ay sonunda kasayı 3x'e çıkarma hedefi vurgulanıyor.
- Sinyal gelmeden manuel bulunup uzun süre bekleten ENS işleminde beklenen kesişim ve hacim girişiyle güçlü hareketin geldiği canlı grafikte gösteriliyor.

### 18. inceleme 06102022 (`inceleme 06102022.mp4`, 05:27)
- Tarih: 06.10.2022 · Saat 11:00'de sinyal veren SAND üzerinde işlem açmama (pas geçme) kriterlerinin incelenmesi.
- 4 saatlik hacim 22M$ (önceki mumlar 14M–21M$); Mavilim üzerinde olunsa da yukarıda 4h MA200 ve PMax güçlü direnç oluşturuyor.
- Günlükte fiyat düşerken RSI yükselmiş (13 → 22 → 29) olsa da spot alım yapılmadığı ve 1h düşüş sinyali verdiği için ne long ne short açılıyor.
- Doğru disiplin: 4h direnç bölgesine 'Short için incele' notu bırakıp fiyat dirence vurup gücünü tükettiğinde short bakmak.

### 19. Bilgilendirme Önemli 08102022 (`Bilgilendirme Önemli 08102022.mp4`, 08:36)
- Tarih: 08.10.2022 · LIT 1h düzenli uyumsuzluk örneği (4–8 Ekim arası %11 düşüş) üzerinden scalping gerçekçiliği ve topluluk kuralları.
- 1.000$ × 10x (10.000$) pozisyonu 4 gün açık bırakıp %100 kazanma hayali reddediliyor; temel yöntem yönü okuyup kısa ısırıklarla çıkmak.
- Hazır indikatörü sağlıklı çalışmadığı için 5m, 15m ve 30m uyumsuzluklarının grupta paylaşılması isteniyor (ancak %100 kesinlik taşımadığı belirtiliyor).
- Günde %10 için 5–6 saat çalışma gerektiği, başkasından 'bu ne olur?' diye sinyal beklemek yerine maksimum 10x kuralıyla kendi analizini üretme ve Binance duyuru alarm yazılımı planı aktarılıyor.

### 20. Bilgilendirme Önemli (`Bilgilendirme Önemli.mp4`, 08:36)
- *Not:* `Bilgilendirme Önemli 08102022.mp4` ile birebir aynı video kaydıdır (SHA-256 eşleşir); çalışma notları her iki dosya için de aktiftir.

### 21. Bilgilendirme Önemli 12102022 (`Bilgilendirme Önemli 12102022.mp4`, 15:13)
- Tarih: 12.10.2022 · Gece 23:00 TOMO short örneği (41.83 alarmı ertesi gün 15:30'da dolup 41.24'e inmiş; işlemde 0,83$–1,20$ görülmüş) üzerinden 'pozisyon bırakma, 10$'da 1$'ı al çık ve arkana bakma' kuralı pekiştiriliyor.
- Telegram ekosistemi tanıtılıyor: M1 (hacme bakmadan ±%1 değişim), V3 (%3 hacim artışıyla yatay grafikten sivrileri yakalama) ve filtrelenmiş Binance Duyuru Alarmı (airdrop/bonus temizlenmiş; listeleme, delist, margin, yüksek ödüllü staking kaynaklı hacim takibi).
- Sabah 07:00 ALPINE duyurusunun BTC zayıflığı nedeniyle hareket üretmediği gösterilerek tanınmayan spot coinlerde strateji kurulmayacağı vurgulanıyor.
- Masaüstü düzeni için Telegram'da 'Kripto Eğitim' klasörü öneriliyor ve M1/V3 kanallarına eğitimi bitirdikten sonra ekleneceği belirtiliyor.

### 22. KLAY 2 22102022 (`KLAY 2 22102022.mp4`, 03:28)
- Tarih: 22.10.2022 (Cumartesi, 12:36) · Bir gün önceki KLAY short işleminin (5m/15m uyumsuzluk) ertesi gün grafik değerlendirmesi.
- 30 dakikalık göstergedeki yukarı heves nedeniyle kâr alıp çıkmanın hayat kurtardığı gösteriliyor: çıkılmasaydı fiyat %6 (10x'te %60) tersine sıçrayacaktı.
- Pozisyonu açık bırakmak yerine çıkıp tekrar takip edenler için KLAY yeni zirveden tekrar %40–60 (10x) düşüş fırsatı üretmiş.
- Dünden beri V3'ün hacim sinyali vermemesi hacim eksikliğini gösteriyor; Cumartesi zorla işlem açılmayıp fırsat bekleniyor.
---

## Bölüm D — Yeni Ekim 2022 Canlı Kasa Serisi Kayıtları (10$ → 39,87$ Yolculuğu)

*Eğitmenin 10$ başlangıç kasasını 10x Isolated scalping disipliniyle Ekim 2022 boyunca adım adım ~40$'a (3x kâr) taşıdığı kronolojik canlı işlem kayıtlarıdır.*

### 23. LIT 04102022 (`LIT 04102022.mp4`, 1:00:17)
- 04.10.2022 sabah seansı (06:41 sinyali → 10:05 kapanış · 60 dk): Dün %22 yükselen LIT'te 07:00 4h mumu kırmızı açıp saatlik hacim 39M$'dan 6M$'a düşünce 5m EMA 9 altı ve negatif bölge beklenerek short planlandı.
- İlk short (0.914, hedef 0.897) kısa sürede +%7–8 kâr görmesine rağmen çıkılmayıp girişe stop konunca stop patladı (kasa 10,67$ → 10,70$).
- 30m negatif bölge ve 4h yön teyidiyle ikinci short (yakın stopsuz, 0.897 limit) açıldı; 0.90 psikolojik sınırı aşılıp hacim 39M → 15M$'a eriyince hedef doldu ve kasa 11,64$'a çıktı (~%20 kümülatif artış).
- Ana dersler: Scalping'de 4h/1d yönünü terk etme, aynı coinde bir long bir short oynama, sinyal gelir gelmez atlama ve +%7–8 kârı açgözlülükle geri verme.

### 24. REN 04102022 (`REN 04102022.mp4`, 10:25)
- 04.10.2022, 12:40 REN sinyali (10 dk): İlk bakışta tahta satıcılı olsa da 5m destek ve saatlik hacmin 17M$'dan 20M$'a yükselmesiyle pump ihtimali izlendi.
- Para girişi kesin olmadığı için riskli pump kuralı uygulandı: tam kasa yerine yarım sermaye (5$ × 10x = 50$) ile ~0.1266–0.1268 bölgesinden long açıldı.
- Uzak 0.1290 yerine ~%1 üstteki 0.1279 hedeflendi; 2–3 dakika içinde ~+%7 (+0,27$ net) kâr görünce beklemeden marketten kapatılarak kasa 11,64$'dan 11,91$'a çıkarıldı.
- Ana dersler: Sinyal tek başına emir değildir; pump denemeleri her zaman yapılmaz ve yapıldığında mutlaka yarım kasayla, abartısız hedefle hızlı çıkılır.

### 25. ENS 05102022 (`ENS 05102022.mp4`, 50:19)
- Tarih ve kasa: 05.10.2022 Çarşamba, 10:00 öncesi taramayla başlayıp 13:41'de tamamlandı; 10$ başlangıç kasası toplam +2,79$ kârla 12,79$'a (~+%30) ulaştı.
- Hacim filtresi dersi: Dünkü LIT 1s negatif + EMA 9 düşüşü (%40) ve 09:32 DASH sinyali incelendi; dakikalık 250–900$ / saatlik 13 bin$ hacimli 'kırık tahtalarda' kesinlikle işlem açılmayacağı vurgulandı.
- Giriş ve yönetim: ENS'te 1s negatif bölgede 4s EMA 200 ve saatlik Mavilim desteğiyle riskli kısa long açıldı; ilk 15.745 limit satışı, tahtada 1,6M$ alıcı (vs 1,1M$ satıcı) ve LinReg orta bandı görülünce 15.841'e revize edilerek kârla kapatıldı.
- Ana ders: 1 saatlik grafik yön ve hedef için şarttır; negatif bölgede iğne tepkisi oynarken hareket yavaş ve riskli olduğu için ekran başında tetikte kalınmalı.

### 26. LIT 05102022 (`LIT 05102022.mp4`, 10:57)
- 05.10.2022, 15:07 LIT sinyali → 15:23 kapanış (11 dk): Hacmi hâlâ yüksek olan LIT'te 30m yüksek tepe yapısı ve tahtada 0.87 desteği / 0.89'da azalan satış görülünce 0.890'dan 10$ × 10x long açıldı.
- 15 dakikalık hacmin 2,8M$'dan 17M$'a sıçramasıyla ekran başında beklenerek erken %1 limit konmadı ve 0.922 hedefi izlendi.
- 3–5 dakika içinde 0.922 görülünce ~+%20 kârla marketten kapatılarak kasa 14,85$'a taşındı.
- Ana dersler: M1 sinyallerini hacim ve tahta ile birlikte oku; hedef kârı aldıktan sonra fiyat yükselmeye devam etse bile 'pataküte' satış riski yüzünden asla üzülme.

### 27. INJ 05102022 (`INJ 05102022.mp4`, 08:41)
- 05.10.2022, 19:42 INJ sinyali → 19:54 kapanış (8,5 dk): Fiyat 1.880'den 1.90'a hızlanınca 100$ (10$ × 10x) hızlı long açıldı ve 1.918'e limit hedef kondu.
- Hızlı pump'lara yeni başlayanların tam kasayla değil kasanın en fazla %50'siyle katılması gerektiği vurgulandı.
- 1 saatlik grafikte fiyat yükselirken RSI'ın desteklemediği (ayı uyumsuzluğu) görülünce hedefi zorlamadan +%8–9 kârda işlem kesilerek kasa 14,85$'dan 15,50$'a çıkarıldı.
- Ana ders: Scalping anlık fırsattır; üst zaman diliminde ayı uyumsuzluğu belirdiğinde +%8–9 gibi güçlü bir kârı riske atmadan masadan kalk.

### 28. INJ 2 06102022 (`INJ 2 06102022.mp4`, 26:16)
- Tarih ve kasa: 06.10.2022 sabahı (08:51 civarı); önceki gün %37–38 düşen INJ'de devamlılık analiziyle kasa 16,43$'a yükseldi (başlangıç 10$ kasası %50'yi aştı).
- Giriş kurulumu: 1s negatif ve 4s aşağı görünse de günlüğün hâlâ yukarı istekli olması, 06:00–08:00 arası 1s diplerde RSI'ın soğuması, Mavilim/PMax desteği ve 1m 'frenleme' teyidiyle 1.881'den 10x market long açıldı.
- Çıkış ve hedef ölçeği: 10x kaldıraçta spot %0,5 güzel / %1 iyi / %2 olağanüstü kuralıyla +%10 ROE görülünce 'biraz daha' demeden kapatıldı ve scalp zehirlenmesini önlemek için kasa defterine işlendi.
- Ana ders: Herkesin 4s'e bakıp short'ta terse düştüğü yerde bir önceki günle bağlantılı okuma ve frenleme takibi fark yaratır; 10x scalping'de pozisyon açıp uyunmaz.

### 29. REEF 06102022 (`REEF 06102022.mp4`, 10:26)
- 06.10.2022, 16:52 kapanış (10 dk): M1 sinyali sonrası %30 hareket kaçsa da REEF'te hacim 343M'dan 2,3–5 trilyon (eğitmenin hacim okuması) seviyesine fırlayınca Isolated ve kasanın yarısıyla long açıldı.
- Uzak 51.91 yerine hemen yakın 50.99 seviyesine limit çıkış yerleştirildi; emir saniyeler içinde dolarak kasa 17,18$'a çıktı.
- İkinci yarıda ayı sezonunda pump disiplini anlatıldı: yarım kasa ile marketten gir, hemen bir üst kademeye %1–1,5 limit çıkış bırak ve numpad hızını geliştir.
- Ana ders: Hacmin nerede durup malın boşaltılacağını kimse bilemez; FOMO ile 'trene bakar gibi' izleyenler döküşün altında kalır.

### 30. REEF 2  07102022 (`REEF 2  07102022.mp4`, 28:38)
- Tarih ve kasa: 07.10.2022 Cuma sabahı (~08:05–08:45); sabah taraması ve delist/haber kontrolü sonrası REEF pump'ında işlem küçük kârla kesilerek kasa 17,25$'a çıktı.
- Giriş ve hacim okuması: Hacim 80M → 211M → 1 milyar $ → 2,74 milyar $'a tırmanırken 1s pozitif bölge ve 1m PMax al sinyaliyle işlem sermayesinin yarısı (%50) kullanılarak riskli long açıldı; 1s EMA 9 kırılmadan short açılmayacağı gösterildi.
- Zaman stopu ve çıkış: BTC 4s satış baskısı ve Long/Short oranında longların yığılması (5,55) nedeniyle 40 dakika içinde beklenen sert sıçrama ('bam bam') gelmeyince zorlanmadan pozisyon kapatıldı.
- Ana ders: Kurtlar Vadisi benzetmesiyle grafikleri yüzeysel değil hacim, tahta ve long/short dengesiyle okuma vurgusu yapıldı; pump işlemleri alışkanlık yapılmamalı.

### 31. SUSHI 07102022 (`SUSHI 07102022.mp4`, 29:58)
- Tarih ve kasa: 07.10.2022 Cuma akşamı (19:00–19:59); SUSHI short işleminden +0,73$ kârla kasa 17,25$'dan 17,98$'a çıktı (10$ başlangıç kasası +%80).
- Giriş kurulumu: BTC 20.000'den ret yiyip 19.300'e sarkar ve SUSHI'de 1s uyumsuzlukla hacim artışı gelmezken (30 dk'da 8,5M vs önceki saat 16M) 1.3810'dan 100$ (10x) short açıldı.
- Çıkış ve stop denemesi: Destek çalıştığında normalde +%5–7 kârda çıkılması gerektiği vurgulanıp eğitim amaçlı 1.3810'a giriş stopu gösterildi; ardından market yerine 1.370 limit emirle kâr alındı.
- Ana ders: Derinlik haritasına körü körüne güvenilmez, 1 saatten uzun scalp yorucudur ve sabah haber/delist kontrolü sonrası dış yorumlara bakmadan disiplinli %5–7 hedeflenmelidir.

### 32. EGLD 09102022 (`EGLD 09102022.mp4`, 33:13)
- 09.10.2022 Pazar (ayı sezonu, hacimsiz piyasa) · Kasa: 18,5194$ (~18,52$, +%5 civarı kâr, günde 2 × %5 ile %10 hedefi).
- Değişim listesinde 55,5$ ile öne çıkan EGLD'de 17K–46K$ arası sığ hacim ve uyumsuzluk görülerek 100$ short açıldı; 55,05 limit hedefi (55,02 görüldü) ve Mavilim temasıyla kârla kapatıldı.
- Scalping'in 1 saatlik tahminlerle değil ekran başında aktif takiple yapıldığı ve spot yatırım inancıyla vadeli %5 scalp bakışının karıştırılmaması gerektiği vurgulandı.
- Maker/Taker ayrımı anlatıldı: sığ hacimli tahtada (30 dk hacim 12K$, genel 84K$) 10.000$ × 10x gibi büyük emirlerin hacmi şişirip botlara hedef olacağı uyarısı yapıldı.

### 33. TRX 10102022 (`TRX 10102022.mp4`, 31:42)
- 10.10.2022 · Kasa: 19,8005$ (~19,80$, 2x eşiğine dayandı).
- TRX'te 137M → 280M hacim girişiyle gelen %3'lük tepede osilatör ve 4h stokastik uyumsuzluğu, 5m düşüşü ve BTC zayıflığı (19.100) ile short açıldı; 0,06402 civarı +%5 hedefle kârla kapatıldı.
- Girişi kaçırınca acele etmeme, bir long bir short zig-zag yerine tek yöne sadık kalma ve geç girişte oluşan düzeltmelerde panik yapmama kuralları işlendi.
- Order Book'ta en geniş kademede 63 satırının 63,9'a kadar her şeyi kapsadığı ve tahtadaki Maker emirlerinin saniyeler içinde vazgeçebileceği detayları gösterildi.

### 34. ETC 10102022 (`ETC 10102022.mp4`, 14:18)
- 10.10.2022 · Kasa: 20,15$ (10$ başlangıç sermayesi ikiye katlandı — 'birinci çinko').
- ETC'de 20,44 seviyesindeki %1,5'lik düşüş iğnesine hızlı tepki longu açıldı; günlük trend zayıf olduğu için 20,46–20,48 civarında saniyeler içinde kâr alınıp çıkıldı (devamında %8–9 tepki gözlendi).
- Kasa yönetim kuralı açıklandı: 2x sonrası işlemler 15$ × 10x (150$), pumplar 7,5$ × 10x (75$) yapılabilir; ancak 1 cent bile eksi yazılırsa (20,14$) hemen 10$ × 10x'e geri dönülür.
- Günlükte %7'lik düşüşün 10x'te -%70 erime demek olduğu ve HOT gibi bol sıfırlı, testere yapılı doldur-boşalt coinlerin BTC kıvılcımıyla shortçuları patlatabileceği vurgulandı.

### 35. MKR 10102022 (`MKR 10102022.mp4`, 05:06)
- Tarih: 10.10.2022 · MKR'deki ani kalkışmada pump ve market emir riskini canlı göstermek için açılan kısa long işlemi (kasa: 21,5909$).
- Adedi çok az ve birim fiyatı ~1.000$ olan MKR'de düşük hacme para girdiğinde sert pump oluşabildiği anlatılıp 7,5$ tutarla deneme yapılıyor.
- Market emrin dezavantajı canlı görülüyor: hızlı harekette emir anında en tepeden (1024.50$) gerçekleşiyor.
- Alıcı üstünlüğüyle hızlı kâr gelince (1036 bölgesi) 'birden dönerse bayrak direğine asar' uyarısıyla çıkılıyor; hızlı işlemlerde çift ekran ve konsantrasyon ihtiyacı vurgulanıyor.

### 36. TOM 1 11102022 (`TOM 1 11102022.mp4`, 26:50)
- 11.10.2022 · Kasa: 20$ üzeri → 22,6266$ (~22,63$, 2x sonrası 150$ pozisyon büyüklüğüyle yapılan işlem).
- TOMO'da günlük negatif bölgedeyken %11'lik ani sıçrama ve 10M → 70M → 92M hacim patlaması robot/fake pump olarak okundu; 5m aşağı dönünce 150$ short açıldı.
- BTC 18.900'de dakikalık hafif sekerken TOMO'da yükseliş süsü verilerek mal boşaltıldığı ve yeni saat diliminde hacmin 86M'dan 9M'a sönmesiyle pumpın bittiği doğrulandı.
- Kâr marketten kesilip deftere işlendi; bu tür ani hacim hareketlerini yakalayacak V3 (Volume 3) Telegram botunun yakında devreye gireceği duyuruldu.

### 37. TOM 2 11102022 (`TOM 2 11102022.mp4`, 21:59)
- 11.10.2022 (23:00 kapanışı, TOM 1'in devamı) · Kasa: 22,63$ → 23,4602$ (~23,46$).
- Peş peşe ters yöne dönmek yerine aynı yönde devam kuralıyla, yüksek negatif hacimli TOMO'da 150$ ile 2. short açılıp 0,4183'e limit ve alarm konuldu.
- Order Book'ta alıcıların satıcılara göre ilginç biçimde yoğunlaşması ve fiyatın dakikalarca yataya sarması üzerine 'kesin düşer' inadı yapılmadan, 'suyunun suyuna gitmeden' kâr alınarak erken çıkıldı.
- Trade History'de en ufak eksi yazılırsa hemen 10$ sermayeye dönme kuralı yinelendi; doğru girişlerle kasanın logaritmik büyüyeceği vurgulandı.

### 38. ATOM 12102022 (`ATOM 12102022.mp4`, 07:46)
- 12.10.2022 (21:06 sinyali, 21:08 giriş) · Kasa: 23,46$ → 23,9902$ (~23,99$, +0,53$, ilk 10$'ın %5'i).
- Önceki saatte 165K$ olan hacmin 9 dakikada 95K$'a çıkması ve tahtadaki satış baskısına rağmen yeni dipte oluşan pozitif uyumsuzlukla ATOM'da 150$ (15$ × 10x) long açıldı.
- 4h ve günlük yapının 'sekip tekrar düşecek' görüntüsünde olması nedeniyle açgözlülük yapılmadan birkaç dakika içinde kısa tepki kârı alınıp çıkıldı.
- Kısa iğne tepkisi → 5m Mavilim kırılımı → 1 saatlik LinReg üzerine oturma diziliminin coinlerdeki genel dönüş mekanizması olduğu özetlendi.

### 39. 1000Shib 13102022 (`1000Shib 13102022.mp4`, 13:15)
- 13.10.2022 · Kasa: 23,99$ → 25,1361$ (~25,14$, +1,15$, +%10 kâr).
- Bitcoin 19.100 civarında çizgi altında zayıf seyrederken, saatlerdir yükselen 1000SHIB'de M1 sinyalleriyle doyum okunup 150$ short açıldı ve +%10'da kapatıldı.
- Balina psikoloji taktiği paylaşıldı: büyük oyuncular yükselen coinde 1–2$ (5x–10x) küçük eksi short pozisyonlarla atmosferi izleyip tepe oluşunca asıl yüklü shortu maksimum 2x–3x limit emirle girer.
- 500K–1M$ gibi büyük sermayelerin yüksek kaldıraçla anında girip çıkamayacağı, küçük kasanın avantajının 'ısırıp kaçmak' olduğu ve düşüşlerde 5m → 15m → 1s domino sırası vurgulandı.

### 40. REEF 14102022 (`REEF 14102022.mp4`, 10:36)
- 14.10.2022 sabahı (08:37 son sinyal, ~08:41 giriş · 10,5 dk): BTC'nin dünkü 17.900$ düşüşünden toparlanması ve REEF'te son 1 saatte 5,5 milyar$+'ı aşan hacimle (kapanışta 8 milyar$'a ulaştı) pump long açıldı.
- Dev hacme rağmen beklenen anlık patlama gecikince 'zaman kontrolü' prensibiyle inatlaşmadan marketten çıkıldı ve defter kaydı (23,84$) güncellendi.
- Kasa 2x'i geçtikten sonra pozisyon boyutu büyütülse de pump işlemlerinde yarım pozisyon (75$) yerine çekim telaşıyla 150$ açıldığı özeleştiri olarak vurgulandı.
- Ana dersler: Kimse yönü önceden bilemez (bu yüzden canlı scalp sinyal grubu çalışmaz); trene bin, zamanı uzarsa inatlaşmadan in ve arkadan bakma.

### 41. ALPHA 16102022 (`ALPHA 16102022.mp4`, 11:59)
- Tarih/Kasa: 16.10.2022 · Kasa 26,24$'dan 28,83$'a (+~2,59$) çıktı.
- Kurulum: Mavilim, PMAX ve 4h EMA 200 çizgisinin üzerinde kalması, 4h LinReg'in yataya dönmesi ve tahtada alıcı fazlalığı nedeniyle short yerine Isolated 10x long seçildi.
- Risk & Çıkış: Üstü boş zirve bölgesi olduğu için normal 150$ yerine yarım sermaye (75$) ile 0.1186'dan girildi; limit emirle kâr alınıp ani dönüş riskine karşı açgözlü olunmadan çıkıldı.

### 42. FLM 16102022 (`FLM 16102022.mp4`, 44:25)
- Tarih/Kasa: 16.10.2022 (13:47 kapanış) · Kasa 28,83$'dan 29,73$'a (+~0,90$) çıktı.
- Kurulum: V3'ten gelen %3 hacim değişikliği sonrası 5m uyumsuzluk, 1h PMAX dönüş işareti ve RSI 80–90 bölgesiyle 150$ marketten short açıldı.
- Süreç & Çıkış: Fiyat 0.1067–0.1068'e yapışıp uzun süre oyalayınca 0.1065 girişe stop kondu; PMAX kırılımı gecikince 0.1058'den limit emirle çıkıldı (sonrasında 0.1052'ye indi).
- Ana Dersler: Hacim artışı her zaman alış değildir; uzun yatay beklemeler dengeyi bozar, küçük %5'leri kaçırmadan alıp yeni fırsata geçmek esastır.

### 43. KLAY 21102022 (`KLAY 21102022.mp4`, 1:13:06)
- *Not:* Bölüm B'deki `21.10.2022 KLAY.mp4` ile birebir aynı video kaydıdır (SHA-256 eşleşir); çalışma notları her iki dosya için de aktiftir.

### 44. APT 23102022 (`APT 23102022.mp4`, 50:45)
- Tarih/Kasa: 23.10.2022 Pazar (09:15 giriş → 15:38 çıkış, ~6 saat) · Kasa 31,57$'dan (KLAY sonrası) 33,48$'a (+1,91$) çıktı.
- Kurulum & Süreç: 4h/1d grafiği oturmamış yeni coinde 1h uyumsuzluk ve zayıf BTC ile marketten short açıldı; arada 9.80'e sert pump gelse de patlamadan sabredilip 9.422 limit ile çıkıldı (çıkış anında login uyarısı geldi).
- Kesinti Dersi (Pazartesi 01:40 ek kayıt): Ekranda 3,14$–3,16$ (%21) kâr görünürken 10x'te 6 saat açık kalmanın kesintileri yüzünden kasaya sadece 1,91$ geçti.
- Ana Dersler: 1h uyumsuzluk saatler sürer, 10x'te uzun süre beklenmez (5m/15m'de ısırıp kaç); büyük oyuncular bile emin olamadığı yerlerde 5–10$ 'kendini yemleme' yöntemiyle kademeli izler.

### 45. STG 23102022 (`STG 23102022.mp4`, 17:26)
- Tarih/Kasa: 23.10.2022 Pazar akşamı · Kasa 33,48$'dan 33,96$'a (+~0,48$) çıktı (25.10 22:16 ek güncelleme içerir).
- Kurulum: V3 taramasında 1h'de sürekli iğne atan OCEAN elendi; BTC'nin 19.000'den tepkisi (20:30 sonrası kalkış) ve kısa hedef mesafesiyle STG'de yarım sermaye (75$) long açıldı.
- Çıkış & Ders: 20 dk'da 8,9M hacimle 0.50 sınırına gelmesine rağmen üst üste ret yiyince ısrar edilmeden kapatıldı; iki gün sonra 0.5083'ten ret yese de o saatte ısırıp kaçmak en doğrusuydu.

### 46. REEF 25102022 (`REEF 25102022.mp4`, 04:03)
- Tarih/Kasa: 25.10.2022 (19:43 M1 kırmızı alarmı) · Kasa 33,96$'dan 34,99$'a (+~1,03$) çıktı.
- Kurulum: M1'den gelen kırmızı alarma tepki yükselişi oynanarak 150$ ile long açıldı (kayıt hazırlığı nedeniyle hafif gecikmeli; anında girilseydi en az %30 verebilirdi).
- Teyit & Çıkış: Order Book'ta alıcıların baskın olması ve BTC'nin yukarı/yeşil yönü teyit edilip beklendi; limit emirle kâr alınıp hemen deftere işlendi.

### 47. SUSHI 25102022 (`SUSHI 25102022.mp4`, 05:19)
- Tarih ve kasa: 25.10.2022 tarihli 5 dakikalık sesli anlatımlı canlı işlem kaydı; işlem kârla kapanarak kasa ~36–37$ seviyesine ulaştı ve deftere işlendi.
- Girişin 3 şartı: M1 volatilite alarmı sonrası Isolated 10x hazırlığı yapıldı; BTC'nin yükselmesi, SUSHI'nin tüm zaman dilimlerinde LinReg pozitif bölgesinin dışında olması ve izleme listesinin neredeyse tamamen yeşil olmasıyla long açıldı.
- Risk yönetimi ve çıkış: Zirvede long tehlikeli olduğu için işlem sermayesinin yalnızca yarısı (75$) kullanıldı; 1.595 hedefi izlenip kâr görülünce beklemeden çıkıldı.

### 48. FLOW1 26102022 (`FLOW1 26102022.mp4`, 23:43)
- Tarih/Kasa: 26.10.2022 (14:52 başlangıç) · Kasa 34,99$'dan 36,92$'a (+~1,94$) çıktı.
- Kurulum: %8–9 yükselip 1.698'den dönen FLOW'da 1h/4h/1d çelişkisi nedeniyle acele edilmedi; çizgi altına inip hacim sönünce 150$ ile short açıldı ve 1.626'ya limit + alarm kondu.
- Çıkış & Ders: BTC'de küçük kalkışma ve alıcı artışıyla fiyat iki kez dönünce 'üçüncüsü inat olur' diyerek kapatıldı; sezon geçişlerinde eski alışkanlıkla inatlaşmamak ve günde 5–6 saatle aylık 3x meslek disiplini vurgulandı.

### 49. FLOW 2 26102022 (`FLOW 2 26102022.mp4`, 07:55)
- Tarih/Kasa: 26.10.2022 (FLOW1'in devamı) · Kasa 36,92$'dan 38,40$'a (+1,48$) çıktı (40$ hedefine ~1,60$ kaldı).
- Kurulum & Çıkış: 'Bir long bir short beyni bulandırmadan' aşağı yönlü ikinci FLOW short açıldı; işlem uzayıp ani iğne riski artınca 1.620–1.621 limit emirle kapatıldı.
- Kesinti Karşılaştırması: Trade History kontrolünde bu kısa işlemde brüt 1,55$'dan net 1,48$ kalırken, 6,5 saat süren önceki işlemdeki ağır kesinti farkı gösterildi.

### 50. DOGE 29102022 (`DOGE 29102022.mp4`, 11:05)
- Tarih/Kasa: 29.10.2022 · Kasa 38,40$'dan 39,87$'a (+1,47$) çıkarak 40$ (3x kâr) hedefine 13 cent yaklaştı.
- Kurulum: Milyar dolarlık hacimle fırlayan DOGE'de 30m grafiğe bakıp ezbere short açanları patlatacak dalga beklenerek yarım sermayeyle long girildi.
- Süreç & Ders: Kısa sürede +%20 görülüp geçici geri çekilmede eksiye düşülse de sabırla kârda çıkıldı; 4h'de 2. iğne 1.'den yüksekken ve para girişi sürerken erken short açıp patlamak yerine doğru yerden long ısırığı alınmalı.
---

## Tüm Videolardan Çıkan Ortak Kurallar ve Sayısal Eşikler

| Konu | Kural / Eşik |
|---|---|
| **Kaldıraç ve Marjin** | En fazla **10x**. Normal scalping'de **Isolated 10x** (yanlışlıkla Cross kalmamasına dikkat); eğitim/pratik 50$ kasasında **Cross** + işlem başı **1$ (%1–2)**. |
| **Giriş Emri** | Mümkün olduğunca **limit emir**; marketten panik giriş yok. |
| **Scalp Kâr Hedefi** | Genelde **+%5 – %10** (fırsata göre %13–14). Açgözlülük yok ("ısır ve kaç"). |
| **Aylık Kasa Hedefi** | Ayda **3x** (eğitim 10$ → 30–40$ kasa pratiği); her işlem kasa defterine kaydedilir. |
| **M1 Short Teyitleri** | 5m'de mumların **DEMA 9 altına** inmesi, **Nadaraya-Watson** bandının açık olması, 5m **uyumsuzluk** + RSI'ın SMA'yı kesmesi, hacmin düşmesi, negatif bölgeye geçiş. |
| **4S / 4S Sniper** | 4h WT Cross / RSI-SMA kesişimi + 4h/1d konum + Auto Fibo (günlük) + Mavilim + LinReg. Hedef: SR altı / %80–100 swing. |
| **V3 Hacim** | **≥%8** (özellikle **≥%20**) hacim artışı radarı; mutlaka BTC yönüyle birlikte okunur. |
| **Funding Rate** | `-%2` ve altı negatif FR'de **asla short açılmaz**; 2 saatlik periyotta kaldıraçlı hacim üzerinden hızlı ana para erimesi riski. Peş peşe artan negatif FR alarmları long pump fırsatı olabilir. |
| **Borsa Dışı Teyit** | Binance **Order Book** (en geniş kademe, manipülasyon bilinciyle), **CoinGlass 12s Liquidation Heatmap** (Binance + Bybit + OKX), **Binance delist duyuruları**. |
| **Zaman & Piyasa Filtresi** | 4h mum kapanışları kritik; ayı sezonunda **Cuma öğleden sonra / hafta sonu** ekstra temkinli olunur. Anlaşılmayan/testere grafikte işlem açılmaz. |
| **2x Kasa Büyütme ve Geri Dönüş** | 10$ kasa 20$'ı (2x) geçince işlemler **15$ × 10x (150$)**, pumplar **7,5$ × 10x (75$)** yapılabilir; ancak defterde **1 cent bile zarar** yazılırsa ısrar etmeden tekrar **10$ × 10x**'e dönülür (`ETC 10102022`, `Trade History`, `TOM 2`). |
| **Tek Yön Disiplini** | Aynı coinde bir long bir short zig-zag yapılmaz; tek yöne kanalize olunur. Trend sürüyorsa aynı yönde 2. işlem açılabilir ama yataya sararsa ve hedeften 2 kez dönerse 3.'sü inattır (`LIT 04102022`, `TRX`, `TOM 2`, `FLOW1`, `FLOW 2`). |
| **Süre & 10x Kesinti Sınırı** | Scalping **1 saati** (pumplarda **40 dk** zaman stopu) geçmemeli, asla geceden sabaha bırakılmamalıdır. 10x'te 6 saat açık kalan APT işleminde ekranda 3,16$ görünen kârın kesintilerle 1,91$'a düştüğü belgelenmiştir (`APT`, `REEF 2`, `SUSHI 07102022`, `Bilgilendirme 12102022`). |
| **Hacim & Kırık Tahta Filtresi** | Dakikalık 250–900$ / saatlik 13K$ gibi sığ ("kırık tahta") coinlerde ve sürekli uzun iğne atan coinlerde işlem açılmaz. Sığ tahtaya büyük kaldıraçlı emir girmek hacmi şişirip botlara hedef olmaya yol açar (`ENS`, `EGLD`, `STG`). |
| **Order Book Kademe Detayı** | En geniş fiyat adımında görünen kademe (ör. `63` satırı) bir üst basamağa kadar (`63,9`) tüm emirleri kapsar; Maker emirleri saniyeler içinde iptal edilebilir ve derinlik haritası tek başına güvenilmez (`TRX`, `SUSHI 07102022`). |
| **Pump ve Zirve Long Kuralı** | Dev hacimli pump ve üstü boş zirve longlarında asla tam kasa girilmez (**en fazla %50 / yarım sermaye**); market giriş + hemen üstüne %1–1,5 limit çıkış konur ve 4h'de 2. iğne daha yüksekken ezbere short açılmaz (`REN`, `REEF 06102022`, `ALPHA`, `SUSHI 25102022`, `DOGE`). |
| **Balina 'Kendini Yemleme' Taktiği** | Büyük oyuncular emin olamadığı tepelerde 1–2$ (5x–10x) küçük eksi pozisyonla atmosferi ve para girişini test edip asıl yüklü emri max 2x–3x limit olarak girer (`1000Shib`, `APT`). |
