-- Botlar V1 tek konteyner ilk kurulum & güncelleme şeması (PostgreSQL 18, 100% idempotent)
-- Tüm 7 servis (motor, web, yazici, mumlar, karne, turev, akis) ve terminal tabloları dahildir.

-- 1) Sinyaller ve yazıcı durumu (db/sema.sql)
CREATE TABLE IF NOT EXISTS signals (
  src_file    text        NOT NULL,
  src_line    integer     NOT NULL,
  t           timestamptz NOT NULL,
  bot         text        NOT NULL,
  symbol      text        NOT NULL,
  dir         text,
  strategy    text,
  price       double precision,
  prev_price  double precision,
  boost_pct   double precision,
  module      text,
  rsi         jsonb,
  srsi        jsonb,
  fields      jsonb,
  text        text,
  event_time  timestamptz,
  seen_at     timestamptz,
  PRIMARY KEY (src_file, src_line)
);
CREATE INDEX IF NOT EXISTS signals_bot_t    ON signals (bot, t);
CREATE INDEX IF NOT EXISTS signals_symbol_t ON signals (symbol, t);

CREATE TABLE IF NOT EXISTS ingest_state (
  src_file  text PRIMARY KEY,
  byte_pos  bigint  NOT NULL DEFAULT 0,
  line_no   integer NOT NULL DEFAULT 0,
  file_size bigint,
  updated   timestamptz NOT NULL DEFAULT now()
);

-- 2) Kasa defteri
CREATE TABLE IF NOT EXISTS kasa_periods (
  id        integer PRIMARY KEY,
  start     date NOT NULL,
  capital   numeric(14,2) NOT NULL,
  closed_at date
);
CREATE TABLE IF NOT EXISTS kasa_trades (
  id        integer PRIMARY KEY,
  period_id integer NOT NULL REFERENCES kasa_periods(id),
  coin      text,
  date      date NOT NULL,
  time      text,
  kasa      numeric(14,2),
  pnl       numeric(14,2),
  note      text,
  bot       text,
  dir       text
);

-- 3) 5 dk mumlar + db/mumlar.cjs uyumluluk tabloları
CREATE TABLE IF NOT EXISTS klines_5m (
  symbol text NOT NULL,
  t      timestamptz NOT NULL,
  o      double precision,
  h      double precision,
  l      double precision,
  c      double precision,
  qv     double precision,
  qb     double precision,
  PRIMARY KEY (symbol, t)
);
ALTER TABLE klines_5m ADD COLUMN IF NOT EXISTS qb double precision;

CREATE TABLE IF NOT EXISTS parity_signals (
  symbol text
);
CREATE TABLE IF NOT EXISTS vv_messages (
  symbol text
);

-- 4) Sinyal karnesi (db/karne.cjs)
CREATE TABLE IF NOT EXISTS karne_signals (
  bot      text NOT NULL,
  symbol   text NOT NULL,
  dir      text,
  strategy text,
  t        timestamptz NOT NULL,
  price    double precision,
  star     boolean,
  div1     boolean,
  div5     boolean,
  div1h    boolean,
  wt       boolean,
  reps     integer,
  r15      double precision,
  r60      double precision,
  r240     double precision,
  mfe60    double precision,
  mae60    double precision,
  PRIMARY KEY (bot, symbol, t)
);
CREATE INDEX IF NOT EXISTS karne_bot_t ON karne_signals (bot, t);
CREATE TABLE IF NOT EXISTS karne_state (
  k text PRIMARY KEY,
  v timestamptz
);

-- 5) Türev geçmişi (db/turev.cjs)
CREATE TABLE IF NOT EXISTS oi_5m (
  symbol text NOT NULL,
  t      timestamptz NOT NULL,
  oi     double precision,
  oi_usd double precision,
  PRIMARY KEY (symbol, t)
);
CREATE TABLE IF NOT EXISTS ls_15m (
  symbol      text NOT NULL,
  t           timestamptz NOT NULL,
  top_long    double precision,
  global_long double precision,
  taker_buy   double precision,
  taker_sell  double precision,
  PRIMARY KEY (symbol, t)
);
CREATE TABLE IF NOT EXISTS lsp_15m (
  symbol       text NOT NULL,
  t            timestamptz NOT NULL,
  top_pos_long double precision,
  PRIMARY KEY (symbol, t)
);

-- 6) Canlı tasfiye & büyük işlem akışı (db/akis.cjs)
CREATE TABLE IF NOT EXISTS tasfiye (
  symbol text NOT NULL,
  t      timestamptz NOT NULL,
  yon    char(1) NOT NULL,
  fiyat  double precision,
  adet   double precision NOT NULL,
  usd    double precision,
  PRIMARY KEY (symbol, t, yon, adet)
);
CREATE INDEX IF NOT EXISTS tasfiye_t ON tasfiye (t);

CREATE TABLE IF NOT EXISTS buyuk_islem (
  symbol text NOT NULL,
  id     bigint NOT NULL,
  t      timestamptz NOT NULL,
  yon    char(1) NOT NULL,
  fiyat  double precision,
  usd    double precision,
  PRIMARY KEY (symbol, id)
);
CREATE INDEX IF NOT EXISTS buyuk_islem_t  ON buyuk_islem (t);
CREATE INDEX IF NOT EXISTS buyuk_islem_st ON buyuk_islem (symbol, t);

CREATE TABLE IF NOT EXISTS akis_kapsam (
  t       timestamptz PRIMARY KEY,
  bagli   int,
  toplam  int,
  tasfiye int,
  buyuk   int,
  mesaj   int
);

-- 7) Terminal kullanıcı tabloları (izleme, çizimler, alarmlar, açık pozisyonlar)
CREATE TABLE IF NOT EXISTS izleme (
  symbol  text PRIMARY KEY,
  sira    serial,
  eklendi timestamptz NOT NULL DEFAULT now()
);
INSERT INTO izleme (symbol)
SELECT v FROM (VALUES ('BTCUSDT'), ('ETHUSDT')) AS t(v)
WHERE NOT EXISTS (SELECT 1 FROM izleme);

CREATE TABLE IF NOT EXISTS cizimler (
  id      text PRIMARY KEY,
  symbol  text NOT NULL,
  data    jsonb NOT NULL,
  updated timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cizimler_symbol_idx ON cizimler (symbol);

CREATE TABLE IF NOT EXISTS alarmlar (
  id      text PRIMARY KEY,
  symbol  text NOT NULL,
  data    jsonb NOT NULL,
  updated timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS alarmlar_symbol_idx ON alarmlar (symbol);

CREATE TABLE IF NOT EXISTS acik_pozisyonlar (
  id      text PRIMARY KEY,
  symbol  text NOT NULL,
  data    jsonb NOT NULL,
  updated timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS acik_pozisyonlar_sym_idx ON acik_pozisyonlar (symbol);
