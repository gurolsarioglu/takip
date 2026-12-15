# HLS (`.m3u8`) Video İndirici

Ek Python paketi gerektirmeyen (yalnızca standart kütüphane + Tkinter) hafif Windows masaüstü HLS indiricisi. Yalnızca şifresiz (DRM’siz) standart `.m3u8` / `.ts` akışlarını indirir.

## Çalıştırma
1. Windows’ta Python 3.10+ kurulu olmalıdır.
2. `HLS-Indirici.bat` dosyasına çift tıklayın.

## Kullanım
1. Tarayıcıda **F12 → Network** sekmesinde `master.m3u8` (veya `index*.m3u8`) satırına sağ tıklayıp **Copy → Copy URL** (veya Referer/header gerekiyorsa **Copy as cURL**) seçin.
2. Uygulamada **Yapıştır**’a basın, isteğe bağlı bir **Video adı** yazın ve **İndir**’e tıklayın.
3. Sistemde `FFmpeg` kuruluysa video kayıpsız **`.mp4`**, değilse doğrudan oynatılabilir **`.ts`** olarak kaydedilir. Uygulama içindeki **FFmpeg Kur (MP4)** düğmesiyle tek tıkla FFmpeg kurulabilir.
