# Terminal Çizim Motoru Tasarım Dokümanı

Tarih: 2026-12-01  
Kapsam: `terminal/botlar-v1` (Botlar Terminal)

## 1. Amaç
Gösterge motorundan (`indicator-engine.js`) bağımsız, modüler ve test edilebilir bir **Çizim Motoru** ekleyerek kullanıcıya grafikler üzerinde fiyat aralığı (% artış/düşüş) ölçme, yönlü ok çizme, trend çizgisi çizme ve metin/not yerleştirme imkânı sunmak. Çizimler coin bazında 4 grafik arasında senkron çalışır ve tarayıcı önbellek (cache) sorunlarına karşı yerel PostgreSQL veritabanında saklanır.

## 2. Mimari ve Modül Sınırları

| Modül | Konum | Sorumluluk |
|---|---|---|
| Saf Çizim Motoru | `web/public/drawing-engine.js` | DOM'dan bağımsız UMD/IIFE modülü (`globalThis.TerminalDrawings` / `module.exports`). Araç şemaları, `(t, p) ↔ (x, y)` dönüşümü, `% değişim` + mum/süre hesaplama, hit-test (nokta/çizgi/kutu/metin), sürükleme, kilitleme, JSON normalizasyonu ve 2D canvas çizimi. |
| Yüzer Arayüz | `web/public/drawing-ui.js` | Sürüklenebilir açılır/kapanır yüzer araç kutusu düğmesi + seçili çizimin üzerinde açılan TradingView tarzı yüzer özellik çubuğu (renk, metin, kalınlık, çizgi stili, kilit, silme). |
| Arayüz Stilleri | `web/public/drawing-ui.css` | OLED siyah (`data-theme="black"`) ve varsayılan koyu temaya uyumlu yüzer kontroller. |
| Sunucu Kalıcılığı | `web/cizim.cjs` | `cizimler` PostgreSQL tablosu (otomatik `CREATE TABLE IF NOT EXISTS`), girdi doğrulama, parametreli CRUD (`/api/t/cizim`). `web/terminal.cjs` içinden çağrılır. |
| Terminal Bağlantısı | `web/public/terminal.html` | 4 `Chart` örneğini `DrawingController`'a bağlar; çizim veya seçim etkileşimi aktifken işaretçi olaylarını çizim motoruna yönlendirir, aksi halde normal grafik kaydırmayı korur. |
| Birim Testleri | `db/test-drawing.cjs` | Ağ ve canlı DB olmadan hem `drawing-engine.js` hem `cizim.cjs` modüllerini doğrular. |

## 3. Veri Modeli

### Çizim Nesnesi (JSON)
```json
{
  "id": "d_1796131000000_ab12cd",
  "type": "trend | arrow | measure | text",
  "points": [
    { "t": 1796120000000, "p": 0.03215 },
    { "t": 1796127200000, "p": 0.03450 }
  ],
  "color": "#facc15",
  "textColor": "#3b82f6",
  "lineWidth": 2,
  "lineStyle": "solid | dashed | dotted",
  "text": "",
  "locked": false
}
```
- `text` aracı tek nokta (`points.length === 1`), diğer 3 araç iki nokta (`points.length === 2`) taşır.
- Tüm koordinatlar UTC epoch milisaniye (`t`) ve fiyat (`p`) cinsindendir; böylece aynı coin'in `5dk / 15dk / 1s / 4s` (veya `4s / 1g / 1h / 1ay`) grafiklerinde aynı anda doğru konumda çizilir.

### PostgreSQL Şeması (`cizimler`)
```sql
CREATE TABLE IF NOT EXISTS cizimler (
  id      text PRIMARY KEY,
  symbol  text NOT NULL,
  data    jsonb NOT NULL,
  updated timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cizimler_symbol_idx ON cizimler (symbol);
```

### API Sözleşmesi (`/api/t/cizim`)
- `GET /api/t/cizim?symbol=BTCUSDT` → `{ symbol, items: [...] }`
- `POST /api/t/cizim` — gövde `{ symbol, item }` → doğrulama + `INSERT ... ON CONFLICT (id) DO UPDATE` → `{ ok: true, item }` (coin başına üst sınır: 200 çizim)
- `DELETE /api/t/cizim?symbol=BTCUSDT&id=<id>` → tek çizimi siler → `{ ok: true }`
- `DELETE /api/t/cizim?symbol=BTCUSDT&all=1` → o coinin kilitli olmayan (veya `force=1` ile tüm) çizimlerini siler → `{ ok: true, deleted }`

## 4. Araç ve Etkileşim Kuralları
1. **Taşınabilir Araç Kutusu Düğmesi:** `⋮⋮` tutamacından sürüklenerek ekranın herhangi bir yerine taşınır (konum `localStorage`'da saklanır). Tıklayınca araçlar açılır (`% Ölçüm`, `Ok`, `Trend`, `Metin`, `Gizle/Göster`, `Tümünü Temizle`).
2. **Çizim Akışı:** Araç seçilince fiyat alanında ilk tık başlangıç noktasını, fare hareketi canlı önizlemeyi, ikinci tık (`text` için ilk tık) çizimi tamamlar ve PostgreSQL'e kaydeder; ardından imleç otomatik normal moda döner. `Esc` aktif çizimi iptal eder.
3. **Seçim ve Özellik Çubuğu:** Mevcut çizime tıklayınca mavi uç tutamaçları + sağ eksende başlangıç/bitiş fiyat etiketleri + yüzer özellik çubuğu (renk, metin + metin rengi, kalınlık `1–4px`, çizgi stili düz/kesikli/noktalı, kilit, silme) açılır. Kilitli değilse uç noktalar veya gövde sürüklenerek taşınabilir; `Delete`/`Backspace` siler.
4. **Kırpma:** Çizimler fiyat alanına (`plotW × (bot1 + 3)`) kırpılır; hacim/RSI panellerine taşmaz.
