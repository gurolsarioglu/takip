# -*- coding: utf-8 -*-
"""
HLS (.m3u8) Video Indirici — Yerel Windows Masaustu Araci
Yalnizca sifresiz (DRM'siz) standart HLS (.m3u8 + .ts) akislarini indirir.
"""

import concurrent.futures
import json
import os
import re
import shlex
import shutil
import subprocess
import tempfile
import threading
import time
import tkinter as tk
from datetime import datetime
from pathlib import Path
from tkinter import filedialog, messagebox, ttk
from urllib.parse import urljoin, urlparse
from urllib.request import Request, urlopen

APP_DIR = Path(__file__).resolve().parent
CONFIG_FILE = APP_DIR / "ayarlar.json"
DEFAULT_OUT_DIR = Path.home() / "Videos" / "HLS-Indirilenler"
DEFAULT_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)


def find_ffmpeg() -> str | None:
    """Sistemde veya WinGet klasorunde ffmpeg.exe arar."""
    hit = shutil.which("ffmpeg")
    if hit:
        return hit
    candidates = [
        Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft" / "WinGet" / "Links" / "ffmpeg.exe",
        Path("C:/ffmpeg/bin/ffmpeg.exe"),
    ]
    winget_pkgs = Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft" / "WinGet" / "Packages"
    if winget_pkgs.is_dir():
        for p in winget_pkgs.glob("*FFmpeg*/**/bin/ffmpeg.exe"):
            candidates.append(p)
    for c in candidates:
        if c and c.is_file():
            return str(c)
    return None


def parse_input(raw: str) -> tuple[str, dict[str, str]]:
    """
    Duz URL veya Chrome DevTools 'Copy as cURL (bash)' metninden (url, headers) cikarir.
    """
    txt = (raw or "").strip()
    if not txt:
        raise ValueError("Lutfen master.m3u8 veya index.m3u8 adresini yapistirin.")

    headers: dict[str, str] = {"User-Agent": DEFAULT_UA}
    canon = {
        "referer": "Referer",
        "origin": "Origin",
        "user-agent": "User-Agent",
        "cookie": "Cookie",
        "authorization": "Authorization",
        "accept": "Accept",
    }
    if txt.lower().startswith("curl "):
        # Cok satirli backslash / cmd ^ devamlarini tek satira indir
        cleaned = re.sub(r"\\\r?\n", " ", txt)
        cleaned = re.sub(r"\^\r?\n", " ", cleaned)
        cleaned = cleaned.replace('^"', '"').replace("^&", "&").replace("^%", "%")
        try:
            tokens = shlex.split(cleaned, posix=True)
        except ValueError:
            tokens = cleaned.split()
        url = ""
        i = 1
        while i < len(tokens):
            tok = tokens[i]
            if tok in ("-H", "--header") and i + 1 < len(tokens):
                hv = tokens[i + 1]
                if ":" in hv:
                    k, v = hv.split(":", 1)
                    kl = k.strip().lower()
                    if kl in canon:
                        headers[canon[kl]] = v.strip()
                i += 2
                continue
            if tok in ("-b", "--cookie") and i + 1 < len(tokens):
                headers["Cookie"] = tokens[i + 1]
                i += 2
                continue
            if tok.startswith("http://") or tok.startswith("https://"):
                if not url:
                    url = tok
            i += 1
        if not url:
            raise ValueError("cURL metni icinde gecerli bir http/https adresi bulunamadi.")
        return url, headers

    # Duz metin icinden ilk http(s) URL'yi al
    m = re.search(r"https?://[^\s\"'<>]+", txt)
    if not m:
        raise ValueError("Gecerli bir http/https adresi bulunamadi.")
    url = m.group(0)
    parsed = urlparse(url)
    if parsed.scheme and parsed.netloc:
        headers.setdefault("Origin", f"{parsed.scheme}://{parsed.netloc}")
        headers.setdefault("Referer", f"{parsed.scheme}://{parsed.netloc}/")
    return url, headers


def fetch_bytes(url: str, headers: dict[str, str], timeout: int = 25) -> bytes:
    req = Request(url, headers=headers)
    with urlopen(req, timeout=timeout) as resp:
        return resp.read()


def fetch_text(url: str, headers: dict[str, str], timeout: int = 25) -> str:
    return fetch_bytes(url, headers, timeout=timeout).decode("utf-8", errors="replace")


def parse_attrs(attr_str: str) -> dict[str, str]:
    out: dict[str, str] = {}
    for m in re.finditer(r'([A-Z0-9-]+)=("([^"]*)"|([^,]*))', attr_str):
        out[m.group(1)] = m.group(3) if m.group(3) is not None else m.group(4)
    return out


def parse_master_variants(m3u8_text: str, base_url: str) -> list[dict]:
    """Master playlist'teki kalite seceneklerini (yuksekten dusuge) dondurur."""
    lines = [ln.strip() for ln in m3u8_text.splitlines() if ln.strip()]
    variants: list[dict] = []
    audio_groups: dict[str, str] = {}

    for ln in lines:
        if ln.startswith("#EXT-X-MEDIA:"):
            attrs = parse_attrs(ln.split(":", 1)[1])
            if attrs.get("TYPE") == "AUDIO" and attrs.get("GROUP-ID") and attrs.get("URI"):
                gid = attrs["GROUP-ID"]
                if gid not in audio_groups or attrs.get("DEFAULT") == "YES":
                    audio_groups[gid] = urljoin(base_url, attrs["URI"])

    i = 0
    while i < len(lines):
        ln = lines[i]
        if ln.startswith("#EXT-X-STREAM-INF:"):
            attrs = parse_attrs(ln.split(":", 1)[1])
            bw = int(attrs.get("BANDWIDTH", "0") or 0)
            res = attrs.get("RESOLUTION", "")
            height = 0
            if "x" in res.lower():
                try:
                    height = int(res.lower().split("x")[1])
                except ValueError:
                    height = 0
            audio_uri = audio_groups.get(attrs.get("AUDIO", ""), "")
            # Sonraki yorum olmayan satir variant URL'sidir
            j = i + 1
            while j < len(lines) and lines[j].startswith("#"):
                j += 1
            if j < len(lines):
                label_parts = []
                if height:
                    label_parts.append(f"{height}p ({res})")
                elif res:
                    label_parts.append(res)
                if bw:
                    label_parts.append(f"{bw // 1000} kbps")
                variants.append(
                    {
                        "label": " · ".join(label_parts) or f"Akis #{len(variants) + 1}",
                        "bandwidth": bw,
                        "height": height,
                        "url": urljoin(base_url, lines[j]),
                        "audio_url": audio_uri,
                    }
                )
            i = j + 1
            continue
        i += 1

    variants.sort(key=lambda v: (v["height"], v["bandwidth"]), reverse=True)
    return variants


def parse_media_segments(m3u8_text: str, base_url: str) -> tuple[list[str], str | None]:
    """
    Media playlist icindeki segment URL listesini dondurur.
    Sifreleme/DRM varsa hata firlatir (DRM atlatma yapilmaz).
    """
    lines = [ln.strip() for ln in m3u8_text.splitlines() if ln.strip()]
    init_url: str | None = None
    segments: list[str] = []

    for ln in lines:
        if ln.startswith("#EXT-X-KEY:"):
            attrs = parse_attrs(ln.split(":", 1)[1])
            method = (attrs.get("METHOD") or "NONE").upper()
            if method != "NONE":
                raise RuntimeError(
                    f"Bu yayin sifreli / DRM korumali (METHOD={method}). "
                    "Bu arac yalnizca sifresiz standart HLS yayinlarini indirir."
                )
        elif ln.startswith("#EXT-X-MAP:"):
            attrs = parse_attrs(ln.split(":", 1)[1])
            if attrs.get("URI"):
                init_url = urljoin(base_url, attrs["URI"])
        elif not ln.startswith("#"):
            segments.append(urljoin(base_url, ln))

    if not segments:
        raise RuntimeError("Playlist icinde video parcasi (.ts/.m4s) bulunamadi.")
    return segments, init_url


def sanitize_filename(name: str) -> str:
    cleaned = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', "_", (name or "").strip())
    cleaned = cleaned.strip(". ")
    if not cleaned:
        cleaned = "video_" + datetime.now().strftime("%Y%m%d_%H%M%S")
    return cleaned[:120]


def download_hls(
    playlist_url: str,
    headers: dict[str, str],
    out_dir: Path,
    filename: str,
    audio_url: str = "",
    workers: int = 8,
    cancel_event: threading.Event | None = None,
    on_progress=None,
) -> Path:
    """HLS akisini paralel indirir ve ffmpeg varsa kayipsiz MP4, yoksa TS olarak kaydeder."""
    cancel_event = cancel_event or threading.Event()
    out_dir.mkdir(parents=True, exist_ok=True)
    base_name = sanitize_filename(filename)

    if on_progress:
        on_progress(0, 1, 0, 0.0, "Playlist okunuyor...")

    text = fetch_text(playlist_url, headers)
    if "#EXT-X-STREAM-INF:" in text:
        variants = parse_master_variants(text, playlist_url)
        if not variants:
            raise RuntimeError("Master playlist icinde oynatilabilir akis bulunamadi.")
        best = variants[0]
        playlist_url = best["url"]
        if not audio_url and best.get("audio_url"):
            audio_url = best["audio_url"]
        if on_progress:
            on_progress(0, 1, 0, 0.0, f"En yuksek kalite secildi: {best['label']}")
        text = fetch_text(playlist_url, headers)

    v_segs, v_init = parse_media_segments(text, playlist_url)
    a_segs: list[str] = []
    a_init: str | None = None
    if audio_url:
        a_text = fetch_text(audio_url, headers)
        a_segs, a_init = parse_media_segments(a_text, audio_url)

    def fetch_track(segs: list[str], init_uri: str | None, dst_file: Path, label: str):
        total = len(segs) + (1 if init_uri else 0)
        urls = ([init_uri] if init_uri else []) + segs
        done_count = 0
        total_bytes = 0
        t0 = time.monotonic()
        lock = threading.Lock()
        part_dir = dst_file.parent / (dst_file.stem + "_parts")
        part_dir.mkdir(parents=True, exist_ok=True)

        def fetch_one(idx_url: tuple[int, str]):
            idx, u = idx_url
            if cancel_event.is_set():
                return
            last_err = None
            for attempt in range(3):
                if cancel_event.is_set():
                    return
                try:
                    data = fetch_bytes(u, headers, timeout=25)
                    (part_dir / f"{idx:06d}.part").write_bytes(data)
                    nonlocal done_count, total_bytes
                    with lock:
                        done_count += 1
                        total_bytes += len(data)
                        elapsed = max(0.05, time.monotonic() - t0)
                        speed_mb = (total_bytes / 1_048_576) / elapsed
                        if on_progress:
                            on_progress(done_count, total, total_bytes, speed_mb, label)
                    return
                except Exception as exc:
                    last_err = exc
                    time.sleep(0.5 * (attempt + 1))
            raise RuntimeError(f"Parca #{idx + 1} indirilemedi: {last_err}")

        with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as ex:
            futs = [ex.submit(fetch_one, (i, u)) for i, u in enumerate(urls)]
            for f in concurrent.futures.as_completed(futs):
                if cancel_event.is_set():
                    ex.shutdown(wait=False, cancel_futures=True)
                    raise InterruptedError("Indirme iptal edildi.")
                f.result()

        if cancel_event.is_set():
            raise InterruptedError("Indirme iptal edildi.")

        with dst_file.open("wb") as out_f:
            for i in range(len(urls)):
                out_f.write((part_dir / f"{i:06d}.part").read_bytes())

    is_fmp4 = bool(v_init) or v_segs[0].split("?")[0].lower().endswith((".m4s", ".mp4"))
    raw_ext = ".mp4" if is_fmp4 else ".ts"

    with tempfile.TemporaryDirectory(prefix="hls_dl_") as tmp:
        tmp_path = Path(tmp)
        v_raw = tmp_path / ("video" + raw_ext)
        fetch_track(v_segs, v_init, v_raw, "Video parcalari indiriliyor...")

        a_raw: Path | None = None
        if a_segs:
            a_raw = tmp_path / "audio.aac"
            fetch_track(a_segs, a_init, a_raw, "Ses parcalari indiriliyor...")

        ffmpeg = find_ffmpeg()
        if ffmpeg:
            if on_progress:
                on_progress(1, 1, v_raw.stat().st_size, 0.0, "MP4 olarak birlestiriliyor (ffmpeg)...")
            final_path = out_dir / f"{base_name}.mp4"
            cmd = [ffmpeg, "-y", "-hide_banner", "-loglevel", "error", "-i", str(v_raw)]
            if a_raw:
                cmd += ["-i", str(a_raw), "-map", "0:v:0", "-map", "1:a:0"]
            cmd += ["-c", "copy"]
            if not is_fmp4 and not a_raw:
                cmd += ["-bsf:a", "aac_adtstoasc"]
            cmd += ["-movflags", "+faststart", str(final_path)]
            res = subprocess.run(cmd, capture_output=True, text=True, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            if res.returncode == 0 and final_path.is_file() and final_path.stat().st_size > 0:
                return final_path
            # bsf olmadan bir kez daha dene
            cmd2 = [ffmpeg, "-y", "-hide_banner", "-loglevel", "error", "-i", str(v_raw)]
            if a_raw:
                cmd2 += ["-i", str(a_raw)]
            cmd2 += ["-c", "copy", str(final_path)]
            res2 = subprocess.run(cmd2, capture_output=True, text=True, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            if res2.returncode == 0 and final_path.is_file() and final_path.stat().st_size > 0:
                return final_path

        # FFmpeg yoksa ham .ts / .mp4 dosyasini kaydet
        final_path = out_dir / f"{base_name}{raw_ext}"
        shutil.copy2(v_raw, final_path)
        return final_path


class HlsDownloaderApp:
    def __init__(self, root: tk.Tk):
        self.root = root
        self.root.title("HLS (.m3u8) Video Indirici")
        self.root.geometry("680x440")
        self.root.minsize(600, 410)
        self.root.configure(bg="#111318")

        self.cfg = self._load_config()
        self.out_dir = Path(self.cfg.get("out_dir") or DEFAULT_OUT_DIR)
        self.variants: list[dict] = []
        self.cancel_event = threading.Event()
        self.busy = False
        self.last_saved: Path | None = None

        self._setup_styles()
        self._build_ui()
        self._refresh_ffmpeg_badge()

    def _load_config(self) -> dict:
        try:
            if CONFIG_FILE.is_file():
                return json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
        except Exception:
            pass
        return {}

    def _save_config(self):
        try:
            CONFIG_FILE.write_text(json.dumps({"out_dir": str(self.out_dir)}, indent=2), encoding="utf-8")
        except Exception:
            pass

    def _setup_styles(self):
        st = ttk.Style(self.root)
        try:
            st.theme_use("clam")
        except Exception:
            pass
        bg = "#111318"
        card = "#181b22"
        fg = "#eef1f6"
        mut = "#9aa4b2"
        acc = "#2563eb"
        st.configure("TFrame", background=bg)
        st.configure("Card.TFrame", background=card)
        st.configure("TLabel", background=bg, foreground=fg, font=("Segoe UI", 10))
        st.configure("Mut.TLabel", background=bg, foreground=mut, font=("Segoe UI", 9))
        st.configure("Title.TLabel", background=bg, foreground="#ffffff", font=("Segoe UI Semibold", 13))
        st.configure("TButton", background="#232834", foreground=fg, borderwidth=0, padding=(10, 6), font=("Segoe UI", 10))
        st.map("TButton", background=[("active", "#2e3545"), ("disabled", "#1a1d24")], foreground=[("disabled", "#667085")])
        st.configure("Accent.TButton", background=acc, foreground="#ffffff", font=("Segoe UI Semibold", 10), padding=(16, 7))
        st.map("Accent.TButton", background=[("active", "#1d4ed8"), ("disabled", "#1e3a8a")])
        st.configure("Danger.TButton", background="#991b1b", foreground="#ffffff", padding=(12, 7))
        st.map("Danger.TButton", background=[("active", "#b91c1c"), ("disabled", "#3b1d1d")])
        st.configure("TCombobox", fieldbackground="#181b22", background="#232834", foreground=fg)
        st.configure("Horizontal.TProgressbar", troughcolor="#1b1f27", background="#10b981", thickness=14)

    def _build_ui(self):
        pad = {"padx": 14, "pady": 6}
        main = ttk.Frame(self.root)
        main.pack(fill="both", expand=True, padx=14, pady=12)

        # Baslik + FFmpeg durumu
        top = ttk.Frame(main)
        top.pack(fill="x", pady=(0, 8))
        ttk.Label(top, text="HLS (.m3u8) Video Indirici", style="Title.TLabel").pack(side="left")
        self.ff_frame = ttk.Frame(top)
        self.ff_frame.pack(side="right")
        self.ff_lbl = ttk.Label(self.ff_frame, text="", style="Mut.TLabel")
        self.ff_lbl.pack(side="left", padx=(0, 6))
        self.ff_btn = ttk.Button(self.ff_frame, text="FFmpeg Kur (MP4)", command=self._install_ffmpeg)

        # Adres kutusu
        url_head = ttk.Frame(main)
        url_head.pack(fill="x")
        ttk.Label(url_head, text="master.m3u8 veya index.m3u8 adresi (veya Copy as cURL):").pack(side="left")
        ttk.Button(url_head, text="Yapistir", command=self._paste_url).pack(side="right")
        ttk.Button(url_head, text="Temizle", command=self._clear_url).pack(side="right", padx=(0, 6))

        self.url_txt = tk.Text(
            main, height=3, bg="#181b22", fg="#eef1f6", insertbackground="#ffffff",
            relief="flat", highlightthickness=1, highlightbackground="#2c3342",
            highlightcolor="#2563eb", font=("Consolas", 10), wrap="char"
        )
        self.url_txt.pack(fill="x", pady=(4, 8))

        # Dosya adi + Kalite
        row1 = ttk.Frame(main)
        row1.pack(fill="x", pady=4)
        ttk.Label(row1, text="Video adi:").grid(row=0, column=0, sticky="w")
        self.name_var = tk.StringVar()
        self.name_entry = tk.Entry(
            row1, textvariable=self.name_var, bg="#181b22", fg="#eef1f6",
            insertbackground="#ffffff", relief="flat", highlightthickness=1,
            highlightbackground="#2c3342", highlightcolor="#2563eb", font=("Segoe UI", 10)
        )
        self.name_entry.grid(row=1, column=0, sticky="ew", padx=(0, 10), ipady=4)

        ttk.Label(row1, text="Kalite:").grid(row=0, column=1, sticky="w")
        self.qual_var = tk.StringVar(value="Otomatik (En Yuksek)")
        self.qual_cb = ttk.Combobox(row1, textvariable=self.qual_var, state="readonly", width=24)
        self.qual_cb["values"] = ("Otomatik (En Yuksek)",)
        self.qual_cb.grid(row=1, column=1, sticky="ew", padx=(0, 6))

        self.chk_btn = ttk.Button(row1, text="Kaliteleri Bul", command=self._check_qualities)
        self.chk_btn.grid(row=1, column=2, sticky="e")
        row1.columnconfigure(0, weight=1)

        # Kayit klasoru
        row2 = ttk.Frame(main)
        row2.pack(fill="x", pady=(8, 4))
        ttk.Label(row2, text="Kayit klasoru:").pack(anchor="w")
        dir_row = ttk.Frame(row2)
        dir_row.pack(fill="x", pady=(3, 0))
        self.dir_var = tk.StringVar(value=str(self.out_dir))
        self.dir_entry = tk.Entry(
            dir_row, textvariable=self.dir_var, state="readonly",
            readonlybackground="#181b22", fg="#cbd5e1", relief="flat",
            highlightthickness=1, highlightbackground="#2c3342", font=("Segoe UI", 10)
        )
        self.dir_entry.pack(side="left", fill="x", expand=True, ipady=4, padx=(0, 8))
        ttk.Button(dir_row, text="Degistir...", command=self._choose_dir).pack(side="left", padx=(0, 6))
        ttk.Button(dir_row, text="Klasoru Ac", command=self._open_dir).pack(side="left")

        # Ilerleme alani
        prog_box = ttk.Frame(main)
        prog_box.pack(fill="x", pady=(14, 6))
        self.status_var = tk.StringVar(value="Hazir — Chrome DevTools'ta master.m3u8'e sag tiklayip Copy URL yapin.")
        ttk.Label(prog_box, textvariable=self.status_var).pack(anchor="w")
        self.pbar = ttk.Progressbar(prog_box, mode="determinate", maximum=100)
        self.pbar.pack(fill="x", pady=(6, 4))
        self.detail_var = tk.StringVar(value="")
        ttk.Label(prog_box, textvariable=self.detail_var, style="Mut.TLabel").pack(anchor="w")

        # Alt butonlar
        btn_row = ttk.Frame(main)
        btn_row.pack(fill="x", pady=(12, 0))
        self.dl_btn = ttk.Button(btn_row, text="Indir", style="Accent.TButton", command=self._start_download)
        self.dl_btn.pack(side="left")
        self.cancel_btn = ttk.Button(btn_row, text="Iptal", style="Danger.TButton", command=self._cancel_download, state="disabled")
        self.cancel_btn.pack(side="left", padx=(8, 0))
        ttk.Label(
            btn_row,
            text="Ipucu: Referer hatasi olursa 'Copy as cURL (bash)' yapistirin.",
            style="Mut.TLabel",
        ).pack(side="right")

    def _refresh_ffmpeg_badge(self):
        ff = find_ffmpeg()
        if ff:
            self.ff_lbl.configure(text="FFmpeg hazir (MP4)", foreground="#34d399")
            self.ff_btn.pack_forget()
        else:
            self.ff_lbl.configure(text="FFmpeg yok (.ts kaydi)", foreground="#fbbf24")
            self.ff_btn.pack(side="left")

    def _install_ffmpeg(self):
        if not messagebox.askyesno(
            "FFmpeg Kurulumu",
            "Videolarin dogrudan .mp4 olarak kaydedilmesi icin Windows paket yoneticisi (winget) ile FFmpeg kurulacak.\nDevam edilsin mi?",
        ):
            return
        try:
            subprocess.Popen(
                [
                    "cmd", "/k",
                    "echo FFmpeg kuruluyor... Bitince bu pencereyi kapatabilirsiniz. && "
                    "winget install -e --id Gyan.FFmpeg --accept-package-agreements --accept-source-agreements",
                ]
            )
            self.root.after(4000, self._poll_ffmpeg)
        except Exception as e:
            messagebox.showerror("Hata", f"Kurulum baslatilamadi: {e}")

    def _poll_ffmpeg(self):
        self._refresh_ffmpeg_badge()
        if not find_ffmpeg():
            self.root.after(5000, self._poll_ffmpeg)

    def _paste_url(self):
        try:
            clip = self.root.clipboard_get()
        except Exception:
            return
        self.url_txt.delete("1.0", "end")
        self.url_txt.insert("1.0", clip.strip())
        self.variants = []
        self.qual_cb["values"] = ("Otomatik (En Yuksek)",)
        self.qual_var.set("Otomatik (En Yuksek)")

    def _clear_url(self):
        self.url_txt.delete("1.0", "end")
        self.name_var.set("")
        self.variants = []
        self.qual_cb["values"] = ("Otomatik (En Yuksek)",)
        self.qual_var.set("Otomatik (En Yuksek)")

    def _choose_dir(self):
        chosen = filedialog.askdirectory(initialdir=str(self.out_dir if self.out_dir.exists() else Path.home()))
        if chosen:
            self.out_dir = Path(chosen)
            self.dir_var.set(str(self.out_dir))
            self._save_config()

    def _open_dir(self):
        self.out_dir.mkdir(parents=True, exist_ok=True)
        if self.last_saved and self.last_saved.is_file():
            subprocess.Popen(["explorer", "/select,", str(self.last_saved)])
        else:
            os.startfile(str(self.out_dir))

    def _check_qualities(self):
        if self.busy:
            return
        raw = self.url_txt.get("1.0", "end").strip()
        try:
            url, headers = parse_input(raw)
        except Exception as e:
            messagebox.showwarning("Uyari", str(e))
            return

        self.status_var.set("Kalite listesi kontrol ediliyor...")
        self.chk_btn.configure(state="disabled")

        def worker():
            try:
                txt = fetch_text(url, headers)
                if "#EXT-X-STREAM-INF:" in txt:
                    vs = parse_master_variants(txt, url)
                    self.root.after(0, lambda: self._on_qualities(vs, None))
                else:
                    segs, _ = parse_media_segments(txt, url)
                    self.root.after(0, lambda: self._on_qualities([], f"Tekil akis bulundu ({len(segs)} parca). Indirmeye hazir."))
            except Exception as e:
                self.root.after(0, lambda err=e: self._on_qualities(None, str(err)))

        threading.Thread(target=worker, daemon=True).start()

    def _on_qualities(self, variants, msg: str | None):
        self.chk_btn.configure(state="normal")
        if variants is None:
            self.status_var.set("Hata: " + (msg or "Playlist okunamadi"))
            messagebox.showerror("Okuma Hatasi", msg or "Playlist okunamadi")
            return
        self.variants = variants
        if variants:
            labels = ["Otomatik (En Yuksek)"] + [v["label"] for v in variants]
            self.qual_cb["values"] = labels
            self.qual_var.set(labels[1])
            self.status_var.set(f"{len(variants)} kalite bulundu. Secip Indir'e basin.")
        else:
            self.qual_cb["values"] = ("Otomatik (En Yuksek)",)
            self.qual_var.set("Otomatik (En Yuksek)")
            self.status_var.set(msg or "Indirmeye hazir.")

    def _start_download(self):
        if self.busy:
            return
        raw = self.url_txt.get("1.0", "end").strip()
        try:
            url, headers = parse_input(raw)
        except Exception as e:
            messagebox.showwarning("Uyari", str(e))
            return

        audio_url = ""
        sel_idx = self.qual_cb.current()
        if sel_idx > 0 and sel_idx - 1 < len(self.variants):
            chosen = self.variants[sel_idx - 1]
            url = chosen["url"]
            audio_url = chosen.get("audio_url", "")

        name = self.name_var.get().strip() or ("ders_" + datetime.now().strftime("%Y%m%d_%H%M%S"))
        self.busy = True
        self.cancel_event.clear()
        self.dl_btn.configure(state="disabled")
        self.chk_btn.configure(state="disabled")
        self.cancel_btn.configure(state="normal")
        self.pbar["value"] = 0
        self.detail_var.set("")
        self.status_var.set("Baslatiliyor...")
        self._refresh_ffmpeg_badge()

        def on_prog(done, total, nbytes, speed_mb, phase):
            pct = (done / total * 100.0) if total else 0.0
            mb = nbytes / 1_048_576
            detail = f"{done} / {total} parca · {mb:.1f} MB" + (f" · {speed_mb:.1f} MB/sn" if speed_mb > 0 else "")
            self.root.after(0, lambda: self._update_progress(pct, phase, detail))

        def worker():
            try:
                saved = download_hls(
                    url,
                    headers,
                    self.out_dir,
                    name,
                    audio_url=audio_url,
                    workers=8,
                    cancel_event=self.cancel_event,
                    on_progress=on_prog,
                )
                self.root.after(0, lambda: self._on_done(saved, None))
            except InterruptedError:
                self.root.after(0, lambda: self._on_done(None, "Iptal edildi."))
            except Exception as e:
                self.root.after(0, lambda err=e: self._on_done(None, str(err)))

        threading.Thread(target=worker, daemon=True).start()

    def _update_progress(self, pct: float, phase: str, detail: str):
        self.pbar["value"] = min(100.0, max(0.0, pct))
        self.status_var.set(phase)
        self.detail_var.set(detail)

    def _cancel_download(self):
        if self.busy:
            self.cancel_event.set()
            self.status_var.set("Iptal ediliyor...")

    def _on_done(self, saved: Path | None, err: str | None):
        self.busy = False
        self.dl_btn.configure(state="normal")
        self.chk_btn.configure(state="normal")
        self.cancel_btn.configure(state="disabled")
        self._refresh_ffmpeg_badge()
        if saved:
            self.last_saved = saved
            mb = saved.stat().st_size / 1_048_576
            self.pbar["value"] = 100
            self.status_var.set(f"Tamamlandi: {saved.name} ({mb:.1f} MB)")
            self.detail_var.set(f"Kayit yeri: {saved}")
        else:
            self.status_var.set(err or "Bilinmeyen hata")
            if err and err != "Iptal edildi.":
                messagebox.showerror("Indirme Hatasi", err)


def main():
    try:
        root = tk.Tk()
        HlsDownloaderApp(root)
        root.mainloop()
    except Exception as exc:
        try:
            r = tk.Tk()
            r.withdraw()
            messagebox.showerror("HLS Indirici Hatasi", str(exc))
            r.destroy()
        except Exception:
            raise


if __name__ == "__main__":
    main()
