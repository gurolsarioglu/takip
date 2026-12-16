# Güncel M1 Botu Kitapçığı (PDF Dökümü — 6 Sayfa)

> Kaynak: Kullanıcının paylaştığı 6 sayfalık "Güncel M1 Çalışması / Kullanımı Hakkında" PDF dokümanı (16.12.2026).
> Not: Metin ve ekran görüntülerindeki tüm sayısal örnekler birebir aktarılmıştır. Sisteme otomatik değişiklik uygulanmamıştır.

---

## 1. Güncel M1 Çalışması Hakkında (Sayfa 1)

Yenilenen M1 botu, kullanılan indikatörlere uyumlu olarak anlık yüksek volatiliteli coinler/token'ler hakkında uyarı verir. Özel tekniklerle coin'in yükseliş ve düşüşünü anlık yansıtır; ayrıca anlık **RSI** ve **Stoch RSI** bilgilerini gösterir.

### 1 Dakikalık Mumlarda Anlık Uyarı (`⚠️`) Eşikleri

| Gösterge | Uyarı Eşiği (`⚠️`) | Örnek Ekran Görüntüsü |
|---|---|---|
| **RSI (1m)** | **> 70** veya **< 30** | 14:34 · Prev: `0.1317` · Vol: `16.04%` · **RSI: `74 ⚠️`** · Stoch (K/D): `66/41` |
| **Stoch RSI (K/D, 1m)** | **> 90** veya **< 10** | 14:22 · Cur: `0.2197` / Prev: `0.222` · Vol: `-5.12%` · RSI: `43` · **Stoch (K/D): `3/3 ⚠️`** |
| **Çift Uyarı (RSI + Stoch)** | İkisi birden aşırı bölgede | 14:11 · Prev: `0.2222` · Vol: `31.88%` · **RSI: `91 ⚠️`** · **Stoch (K/D): `100/98 ⚠️`** |

- RSI ve Stoch RSI orta değerlerdeyse (uyarı ikonu yoksa) ilgimizi çekmediği için grafiğini açmaya pek gerek kalmaz.

---

## 2. Güncel M1 Kullanımı Hakkında (Sayfa 2–3)

M1 botu anlık yükselen/düşen coinleri ve volatiliteyi bildirdiği için scalp yaparken mutlaka kullanılmalıdır.

### Giriş Zamanlaması Kuralı (Yorulma / Sinyal Kesilmesi)
1. **Seri düşüş veya yükseliş sinyali (3–4 saniyede bir uyarı) geliyorsa hemen atlanmaz**, **15–20 saniye** (veya **20–30 saniye**) izlenir.
2. **Peş peşe gelen sinyaller ve RSI/Stoch uyarıları duraklayıp kesildiği anda** coinin **1 saatlik, 4 saatlik ve günlük** grafiğine bakılarak ters yöne (yorulmaya) işleme girilir.
3. **Veto kuralı:** Günlük, 4 saatlik ve 1 saatlik grafikler işlemin tersini (örneğin long aranırken düşüş) gösteriyor ve içinize sinmiyorsa işleme girilmez.

### Kitapçıktaki İşlem Örnekleri (Sayfa 2–5)

| # | Coin | Saat | M1 Sinyali Özeti | Giriş Zamanlaması | İşlem | Sonuç (ROE) |
|---|---|---|---|---|---|---|
| 1 | `#PERPUSDT` | 15:30–15:34 | 3 seri kırmızı düşüş (`-1.02%` → `-1.44%` → `-1.02%`), Fiyat `0.9297 → 0.9162`, Hacim `-1.70% → -4.56%`, **RSI `27.76 / 26.73 ⚠️`**, **Stoch `-0/0 ⚠️`** | 15–20 sn izlendi, düşüş sinyalleri bittiğinde + 1h/4h/1d teyidi | **Long 10x** (Entry `0.938049` → Mark `0.963400`) | **+%27.98** (1–2 dk) |
| 2 | `#PERPUSDT` | 15:52–15:53 | 3–4 sn arayla seri yeşil yükseliş (`+1.26%`, `+1.11%`, `+1.04%`), Fiyat `1.0239 → 1.0368`, Hacim `3.18% → 4.04%`, **RSI `77.13 → 76.64 ⚠️`**, **Stoch `100/86 ⚠️`** | Uyarılar 20–30 sn duraklayınca (15:53'te `-1.17%` düşüş, `1.0177`) | **Short** (10x karşılığı) | **~+%11** (1–1,5 dk, fiyat `-%1.17`) |
| 3 | `#AMBUSDT` | 14:36 | Kırmızı düşüş `-1.82%` (`0.00902 → 0.008856`), Hacim `-16.13%`, **RSI `15.52 ⚠️`**, **Stoch `0/1 ⚠️`** | RSI çok düşük + Stoch sıfırlanmış + 1h/1d içe sinince | **Long 8x** (Entry `0.0088014` → Mark `0.0089250`) | **+%11.44** |
| 4 | `#IDUSDT` | 14:10–14:11 (09.09.2023) | 3 seri yeşil (M1-A): Boost `+1.67% → +1.85% → +2.16%`, Fiyat `0.2222 → 0.227`, Vol `27.09% → 31.88%`, **RSI `90 → 91 ⚠️`**, **Stoch `100/98 ⚠️`** | Peş peşe sinyaller ve uyarılar kesilmeye başladığında | **Short 10x** (Entry `0.2264000` → Mark `0.2235163`) | **+%14.76** |
| 5 | `#OGNUSDT` | 11:29 | Yeşil Boost `+1.17%` (`0.0942 → 0.0953`), Vol `14.26%`, **RSI `72 ⚠️`**, **Stoch `96/83 ⚠️`** | Çift uyarı sonrası dönüş | **Short 10x** (Entry `0.0949` → Mark `0.0940`) | **+%10.64** |
| 6 | `#PERPUSDT` | 01:58–02:05 | Kırmızı Drop `-1.05%` (`1.1846 → 1.1723`), Vol `-3.96%`, **RSI `29 ⚠️`**, **Stoch `8/13 ⚠️`** | Çift uyarı sonrası dönüş | **Long 10x** (Entry `1.168250` → Mark `1.180000`) | **+%11.40** |
| 7 | `#DUSKUSDT` | 01:34 | Yeşil Artış `+1.08%` (`0.1097 → 0.1109`), Hacim `29.01%`, **RSI `95 ⚠️`**, **Stoch `100/100 ⚠️`** | Çift uyarı sonrası dönüş | **Short 10x** (Entry `0.11131` → Last `0.11008`) | **+%11.16** |
| 8 | `#OGNUSDT` | — | Kırmızı Düşüş `-1.02%` (`0.0979 → 0.0969`), Hacim `-5.47%`, **RSI `27 ⚠️`**, **Stoch `9/8 ⚠️`** | Çift uyarı sonrası dönüş (*"Düşen bıçak tutulmaz ama biraz el alışınca tamamdır"*) | **Long 10x** (Entry `0.0974` → Mark `0.0980`) | **+%6.66** |

---

## 3. Önemli Kısım (Sayfa 6)

- Hiçbir indikatör, hiçbir bot, hiçbir yazılım fiyatın kesin olarak düşeceğini ya da yükseleceğini söyleyemez. İndikatörler düşecek diye gösterirken bir kişi yüklü alım yapabilir ve fiyat yükselmeye başlayabilir.
- **M1 botunun amacı:** *"Coinde yüksek volatilite var, coin yükseliyor ya da düşüyor"* bilgisini anlık vermektir.
- **İşlem öncesi zorunlu kontrol:**
  1. Coinin **günlük** ve **saatlik** (ve 4 saatlik) durumları nasıl?
  2. **BTC** durumu nedir?
  3. Genel **piyasa** düşüyor mu yükseliyor mu?
  4. Bütün şartlar göz önünde bulundurularak **içimize sinerse** işleme girilir.
