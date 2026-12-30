# Botlar V1 — Tek Konteyner ("Hepsi Bir Arada": PostgreSQL 18 + Node.js 24 + 7 Servis)
# Derleme: docker build -t botlar-v1 .
# Çalıştırma: docker run -d --name botlar-v1 -p 127.0.0.1:3200:3200 -v botlar-veri:/data botlar-v1

# 1. Aşama: Node.js 24 LTS çalışma zamanı ve saf üretim bağımlılıkları (pg)
FROM node:24-bookworm-slim AS node-deps
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund

# 2. Aşama: Resmi PostgreSQL 18 (Debian Bookworm) + Node 24 tek konteyner
FROM postgres:18-bookworm

LABEL org.opencontainers.image.title="Botlar V1 Terminal" \
      org.opencontainers.image.description="Binance Futures sinyal motoru, 4 grafikli trader terminali, MTF matrisi, alarm, çizim ve Kasa defteri (tek konteyner: PostgreSQL 18 + Node 24)" \
      org.opencontainers.image.source="https://github.com/gurolsarioglu/takip" \
      org.opencontainers.image.licenses="UNLICENSED"

# Node.js 24 ikilisini aynı Debian Bookworm tabanından doğrudan kopyala
COPY --from=node-deps /usr/local/bin/node /usr/local/bin/node

# Sağlık kontrolü, TR saat dilimi ve .ts eğitim videoları için ffmpeg (kayıpsız remux)
RUN apt-get update \
    && apt-get install -y --no-install-recommends curl ca-certificates tzdata ffmpeg \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Bağımlılıklar ve uygulama kodu (.dockerignore sırları ve yerel data/ klasörünü dışlar)
COPY --from=node-deps /app/node_modules ./node_modules
COPY . ./

# Windows CRLF satır sonu koruması ve çalıştırma izni
RUN sed -i 's/\r$//' /app/docker/entrypoint.sh \
    && chmod +x /app/docker/entrypoint.sh \
    && mkdir -p /data

ENV HOST=0.0.0.0 \
    PORT=3200 \
    TZ=Europe/Istanbul \
    PGDATA=/data/pg \
    APPDATA=/data/app \
    EGITIM_DIR=/data/egitim \
    EGITIM_DRIVE_URL="https://drive.google.com/drive/folders/1Q24iVhylA_ff4nSHRczlgyeTLieswFTo?usp=drive_link" \
    EGITIM_DRIVE_SYNC=1 \
    PGPORT=5433 \
    PGUSER=postgres \
    PGDATABASE=botlar

VOLUME ["/data"]
EXPOSE 3200

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD curl -fsS http://127.0.0.1:3200/api/status >/dev/null || exit 1

ENTRYPOINT ["/app/docker/entrypoint.sh"]
