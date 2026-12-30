#!/usr/bin/env bash
set -euo pipefail

PGDATA="${PGDATA:-/data/pg}"
APPDATA="${APPDATA:-/data/app}"
export EGITIM_DIR="${EGITIM_DIR:-/data/egitim}"
PGPORT="${PGPORT:-5433}"
PGUSER="${PGUSER:-postgres}"
PGPASSWORD="${PGPASSWORD:-botlar-local}"
PGDATABASE="${PGDATABASE:-botlar}"
export HOST="${HOST:-0.0.0.0}"
export PORT="${PORT:-3200}"
export TZ="${TZ:-Europe/Istanbul}"

PGBIN="$(dirname "$(command -v postgres)")"
export PATH="${PGBIN}:${PATH}"

log() {
  echo "[botlar-docker] $(date '+%Y-%m-%d %H:%M:%S') $*"
}

# 1) Kalıcı veri dizinlerini hazırla (/data volume)
mkdir -p "${PGDATA}" "${APPDATA}/live" "${APPDATA}/log" "${APPDATA}/kontrol" "${APPDATA}/yedek" "${APPDATA}/cache"
mkdir -p "${EGITIM_DIR}" 2>/dev/null || true
touch "${APPDATA}/log/postgres.log"
chown -R postgres:postgres "${PGDATA}"
chown postgres:postgres "${APPDATA}/log/postgres.log"
chmod 700 "${PGDATA}"

# /app/data → /data/app bağı (tüm loglar, canlı sinyaller, yedekler tek volume'da)
if [ ! -L /app/data ]; then
  rm -rf /app/data
  ln -s "${APPDATA}" /app/data
fi

# 2) PostgreSQL 18 ilk kurulum (yalnızca /data/pg boşsa)
if [ ! -s "${PGDATA}/PG_VERSION" ]; then
  log "PostgreSQL 18 ilk veritabanı kümesi oluşturuluyor (${PGDATA})..."
  gosu postgres "${PGBIN}/initdb" -D "${PGDATA}" --username="${PGUSER}" --encoding=UTF8 --locale=C.UTF-8 >/dev/null
  cat >> "${PGDATA}/postgresql.conf" <<EOF
listen_addresses = '127.0.0.1'
port = ${PGPORT}
max_connections = 60
shared_buffers = 128MB
timezone = '${TZ}'
log_timezone = '${TZ}'
EOF
fi

# Eski/yarım kalmış PID dosyasını temizle (ani kapanma sonrası güvenli açılış)
if [ -f "${PGDATA}/postmaster.pid" ]; then
  if ! gosu postgres "${PGBIN}/pg_ctl" -D "${PGDATA}" status >/dev/null 2>&1; then
    rm -f "${PGDATA}/postmaster.pid"
  fi
fi

# 3) PostgreSQL 18'i konteyner içi 127.0.0.1:5433 üzerinde başlat
log "PostgreSQL 18 başlatılıyor (127.0.0.1:${PGPORT})..."
gosu postgres "${PGBIN}/pg_ctl" -D "${PGDATA}" -l "${APPDATA}/log/postgres.log" -o "-h 127.0.0.1 -p ${PGPORT}" start >/dev/null

for i in $(seq 1 30); do
  if gosu postgres "${PGBIN}/pg_isready" -h 127.0.0.1 -p "${PGPORT}" -U "${PGUSER}" >/dev/null 2>&1; then
    break
  fi
  sleep 0.5
done

if ! gosu postgres "${PGBIN}/pg_isready" -h 127.0.0.1 -p "${PGPORT}" -U "${PGUSER}" >/dev/null 2>&1; then
  log "HATA: PostgreSQL başlatılamadı. Son günlükler:"
  tail -n 40 "${APPDATA}/log/postgres.log" || true
  exit 1
fi

# Şifre ve veritabanını güvenceye al
gosu postgres "${PGBIN}/psql" -h 127.0.0.1 -p "${PGPORT}" -U "${PGUSER}" -d postgres -v ON_ERROR_STOP=1 -v pwd="${PGPASSWORD}" <<'SQL' >/dev/null
SELECT format('ALTER USER %I WITH PASSWORD %L', current_user, :'pwd') \gexec
SQL

DB_EXISTS="$(gosu postgres "${PGBIN}/psql" -h 127.0.0.1 -p "${PGPORT}" -U "${PGUSER}" -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='${PGDATABASE}'")"
if [ "${DB_EXISTS}" != "1" ]; then
  log "Veritabanı '${PGDATABASE}' oluşturuluyor..."
  gosu postgres "${PGBIN}/createdb" -h 127.0.0.1 -p "${PGPORT}" -U "${PGUSER}" "${PGDATABASE}"
fi

# 4) Tüm tabloları idempotent olarak uygula (ilk kurulum + sürüm güncellemeleri)
log "Veritabanı tabloları doğrulanıyor..."
gosu postgres "${PGBIN}/psql" -h 127.0.0.1 -p "${PGPORT}" -U "${PGUSER}" -d "${PGDATABASE}" -v ON_ERROR_STOP=1 -f /app/docker/init.sql >/dev/null

# 5) db/baglanti.json dosyasını konteyner içi ayarlardan üret
node -e '
const fs = require("node:fs");
const cfg = {
  host: "127.0.0.1",
  port: Number(process.env.PGPORT || 5433),
  user: process.env.PGUSER || "postgres",
  password: process.env.PGPASSWORD || "botlar-local",
  database: process.env.PGDATABASE || "botlar"
};
fs.writeFileSync("/app/db/baglanti.json", JSON.stringify(cfg, null, 2) + "\n", { mode: 0o600 });
'

# İsteğe bağlı CoinGecko anahtarı (imajda gömülü değildir; kalıcı /data/coingecko.json dosyasında tutulur)
# Kullanıcı isterse terminal arayüzünden (Piyasa özeti → Arz ve değer → Anahtar gir / ⚙) veya COINGECKO_API_KEY ile verebilir.
export COINGECKO_KEY_FILE="${COINGECKO_KEY_FILE:-/data/coingecko.json}"
if [ -n "${COINGECKO_API_KEY:-}" ]; then
  node -e 'require("node:fs").writeFileSync(process.env.COINGECKO_KEY_FILE, JSON.stringify({ key: process.env.COINGECKO_API_KEY }) + "\n", { mode: 0o600 });'
fi

# 6) Zarif kapanış (docker stop → önce denetçi + eğitim eşitleyici, sonra PostgreSQL)
DENETCI_PID=""
EGITIM_SYNC_PID=""
shutdown() {
  log "Kapanış sinyali alındı; servisler durduruluyor..."
  if [ -n "${EGITIM_SYNC_PID}" ] && kill -0 "${EGITIM_SYNC_PID}" 2>/dev/null; then
    kill -TERM "${EGITIM_SYNC_PID}" 2>/dev/null || true
    wait "${EGITIM_SYNC_PID}" 2>/dev/null || true
  fi
  if [ -n "${DENETCI_PID}" ] && kill -0 "${DENETCI_PID}" 2>/dev/null; then
    kill -TERM "${DENETCI_PID}" 2>/dev/null || true
    wait "${DENETCI_PID}" 2>/dev/null || true
  fi
  sleep 1
  log "PostgreSQL 18 güvenle durduruluyor..."
  gosu postgres "${PGBIN}/pg_ctl" -D "${PGDATA}" -m fast stop >/dev/null 2>&1 || true
  log "Kapanış tamamlandı."
  exit 0
}
trap shutdown SIGTERM SIGINT

# 7) Botlar V1 denetçisini başlat (7 servis: motor, web, yazici, mumlar, karne, turev, akis)
cd /app
VER="$(tr -d '\r\n' < /app/VERSION 2>/dev/null || echo '1.x')"
log "Botlar V${VER} başlatılıyor → http://localhost:${PORT}/terminal.html"
node /app/servis/denetci.cjs &
DENETCI_PID=$!

# 7b) Eğitim videolarını Google Drive'dan kalıcı /data/egitim klasörüne arka planda eşitle
touch "${APPDATA}/log/denetci.log" "${APPDATA}/log/web.log" "${APPDATA}/log/egitim-sync.log"
if [ "${EGITIM_DRIVE_SYNC:-1}" != "0" ] && [ -n "${EGITIM_DRIVE_URL:-}" ]; then
  log "Eğitim videoları arka planda eşitleniyor → ${EGITIM_DIR}"
  node /app/docker/egitim-sync.cjs >> "${APPDATA}/log/egitim-sync.log" 2>&1 &
  EGITIM_SYNC_PID=$!
fi

# Web ve eşitleme günlüklerini konteyner çıktısına yansıt (docker logs ile görünürlük için)
tail -n 0 -F "${APPDATA}/log/denetci.log" "${APPDATA}/log/web.log" "${APPDATA}/log/egitim-sync.log" &
TAIL_PID=$!

wait "${DENETCI_PID}"
EXIT_CODE=$?
if [ -n "${EGITIM_SYNC_PID}" ] && kill -0 "${EGITIM_SYNC_PID}" 2>/dev/null; then
  kill -TERM "${EGITIM_SYNC_PID}" 2>/dev/null || true
  wait "${EGITIM_SYNC_PID}" 2>/dev/null || true
fi
kill "${TAIL_PID}" 2>/dev/null || true
gosu postgres "${PGBIN}/pg_ctl" -D "${PGDATA}" -m fast stop >/dev/null 2>&1 || true
exit "${EXIT_CODE}"
