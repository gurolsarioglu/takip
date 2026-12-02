# Botlar V1 — Tek Konteyner Docker Kurulum Rehberi

Bu paket **PostgreSQL 18**, **Node.js 24** ve tüm **7 Botlar V1 servisini** (`motor`, `web`, `yazici`, `mumlar`, `karne`, `turev`, `akis`) tek bir konteynerde birleştirir. Kurulum, tablo açma veya ayar dosyası oluşturma gerekmez.

> **Güvenlik Notu:** Uygulama borsaya emir göndermez, API anahtarı istemez ve varsayılan olarak yalnızca bilgisayarınıza (`127.0.0.1:3200`) açılır.

---

## 1. Tek Komutla Çalıştırma (Önerilen)

```bash
docker run -d \
  --name botlar-v1 \
  --restart unless-stopped \
  -p 127.0.0.1:3200:3200 \
  -v botlar-veri:/data \
  ghcr.io/gurolsarioglu/botlar-v1:latest
```

Ardından tarayıcıdan açın:
- **Terminal:** `http://localhost:3200/terminal.html`
- **Sinyaller / Karne / Kasa:** `http://localhost:3200/`

*(İlk açılışta PostgreSQL veritabanı ve tüm tablolar 5–10 saniyede otomatik hazırlanır.)*

---

## 2. Docker Desktop Arayüzünden Kurulum

1. Docker Desktop → **Images** sekmesinde `ghcr.io/gurolsarioglu/botlar-v1:latest` imajını çekin (veya terminalde `docker pull ghcr.io/gurolsarioglu/botlar-v1:latest`).
2. **Run** düğmesine tıklayın → **Optional settings**:
   - **Container name:** `botlar-v1`
   - **Host port:** `3200` (Container port `3200`)
   - **Volumes:** Host/Volume adı `botlar-veri` → Container path `/data`
3. **Run**'a basın ve `http://localhost:3200/terminal.html` adresini açın.

---

## 3. Docker Compose ile Çalıştırma

`docker-compose.yml` dosyasının bulunduğu klasörde:

```bash
docker compose up -d
```

Günlükleri izlemek için:

```bash
docker logs -f botlar-v1
```

---

## 4. Güncelleme (Verileriniz Silinmez)

Çizimler, alarmlar, açık pozisyonlar, Kasa defteri ve tüm veritabanı `botlar-veri` volume'unda (`/data`) saklanır. Yeni sürüme geçerken verileriniz korunur:

```bash
docker pull ghcr.io/gurolsarioglu/botlar-v1:latest
docker stop botlar-v1 && docker rm botlar-v1
docker run -d --name botlar-v1 --restart unless-stopped -p 127.0.0.1:3200:3200 -v botlar-veri:/data ghcr.io/gurolsarioglu/botlar-v1:latest
```

---

## 5. İsteğe Bağlı: Çevrimdışı Tek Dosya (`.tar`) Olarak Paylaşma

İnternet/GHCR kullanmadan tek dosya halinde (ISO mantığında) başka bir bilgisayara taşımak için:

```bash
# Dışa aktarma:
docker save ghcr.io/gurolsarioglu/botlar-v1:latest -o botlar-v1.tar

# Hedef bilgisayarda içe aktarma:
docker load -i botlar-v1.tar
```

---

## 6. İsteğe Bağlı: CoinGecko Arz & FDV Anahtarı

Piyasa özetindeki **Arz ve değer** (piyasa değeri, FDV, dolaşım arzı, ATH) bölümünü açmak için hiçbir terminal komutuna gerek yoktur:

1. Tarayıcıda **Piyasa özeti → Arz ve değer** bölümündeki **Anahtar gir** (veya `⚙`) düğmesine tıklayın.
2. Ücretsiz CoinGecko Demo API anahtarınızı (`CG-...`) yapıştırıp **Doğrula ve Kaydet** deyin.
3. Anahtar doğrulandıktan sonra kalıcı olarak `/data/coingecko.json` içine (`botlar-veri` volume'u) kaydedilir; konteyner güncellense bile silinmez ve tarayıcıya geri gönderilmez.

*(İsterseniz başlatırken `-e COINGECKO_API_KEY="CG-..."` ortam değişkeniyle de verebilirsiniz.)*
