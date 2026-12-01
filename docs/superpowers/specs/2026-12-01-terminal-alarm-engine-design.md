# Terminal Alarm Motoru Tasarım Dokümanı

Tarih: 2026-12-01  
Kapsam: `terminal/botlar-v1` (Botlar Terminal)

## 1. Amaç
Hem fiyat grafiği hem de alt göstergeler (`RSI`, `SRSI`, `WT`, `CVD` vb.) üzerinde hedef seviyesine alarm kurmayı, hedefe ulaşıldığında **1 sn arayla 3 kez sesli uyarı** vermeyi, tüm alarmları çizim düğmesi gibi **taşınabilir yüzer çan düğmesi + sayaç rozeti** ile yönetmeyi ve tıklanan alarmın coinine tek tıkla geçişi sağlamak. Alarmlar tarayıcı önbelleğinden bağımsız olarak yerel PostgreSQL (`alarmlar` tablosu) üzerinde saklanır.

## 2. Mimari ve Modüller
- `web/alarm.cjs`: PostgreSQL `alarmlar` tablosu (`CREATE TABLE IF NOT EXISTS`), `/api/t/alarm` CRUD uçları (`GET`, `POST`, `DELETE`) ve tüm coinler için arka plan fiyat + alt gösterge (RSI/SRSI/WT) değerlendirme motoru.
- `web/public/alarm-engine.js`: Saf istemci alarm motoru (DOM bağımsız, Node testleri ile doğrulanır): koşul kontrolü (`above` / `below`), grafik üzerinde yatay alarm çizgisi + çan etiketi çizimi, sürükleme isabet testi (`hitTest`).
- `web/public/alarm-ui.js` & `web/public/alarm-ui.css`: Taşınabilir yüzer çan düğmesi (`⋮⋮ 🔔`), okunmamış tetiklenen rozeti (`1, 2, 3…`), Web Audio API ile **3× 1 sn aralıklı uyarı sesi**, açılır alarm yönetim ve geçmiş paneli.
- `web/public/terminal.html`: Grafik etkileşimleri (alarm kurma tıklaması, alarm çizgisini dikey sürükleme, açık coinde canlı tik değerlendirmesi, alarm satırına basınca `select(sym)` ile o coine geçiş).
- `db/test-alarm.cjs`: `alarm-engine.js` ve `alarm.cjs` birim testleri.

## 3. Veri Modeli (`alarmlar` tablosu)
```json
{
  "id": "a_...",
  "symbol": "BTCUSDT",
  "pane": "price | rsi | srsi | wt | cvd",
  "iv": null | "5m" | "15m" | "1h" | "4h" | "1d" | "1w" | "1M",
  "dir": "above | below",
  "target": 61500,
  "note": "",
  "status": "active | triggered",
  "read": false,
  "createdAt": 1796133000000,
  "triggeredAt": null,
  "triggerVal": null
}
```

## 4. Ses ve Etkileşim Kuralları
- **Ses:** Tetiklenme anında Web Audio API ile `0 ms`, `1000 ms`, `2000 ms` zamanlarında toplam **3 kez** net çift tonlu çan sesi çalınır.
- **Bildirim Rozeti:** Okunmamış tetiklenen alarmlar çan düğmesi üzerinde sayısal rozet (`1`, `2`, `3`…) ve nabız animasyonu ile gösterilir.
- **Coine Geçiş:** Gerçekleşen veya aktif herhangi bir alarm satırına tıklandığında terminal anında o coine geçer (`select(alarm.symbol)`).
- **Tek Seferlik + Tekrar Kur:** Tetiklenen alarm `triggered` durumuna geçer; kullanıcı panelden tek tıkla yeniden aktif (`↻`) edebilir veya silebilir (`🗑️`).
