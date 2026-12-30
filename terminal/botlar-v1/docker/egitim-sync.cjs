'use strict';
// Botlar V1 — Herkese açık Google Drive klasöründeki eğitim videolarını kalıcı /data/egitim
// dizinine arka planda artımlı (kaldığı yerden devam + atomik .part) olarak indirir.
// Dış bağımlılık yoktur (yalnız Node.js 24 yerleşik fetch + fs + stream).
const fs = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');

const VIDEO_EXTS = new Set(['.mp4', '.m4v', '.webm', '.mov', '.ts']);
const MANIFEST_NAME = '.drive-sync.json';
const USER_AGENT = 'Mozilla/5.0 (X11; Linux x86_64) BotlarV1-EgitimSync/1.0';

function ts() {
  return new Date().toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' });
}

function defaultLog(...args) {
  console.log(`[egitim-sync] ${ts()}`, ...args);
}

function extractFolderId(input) {
  const s = String(input || '').trim();
  if (!s) return null;
  const fromFolders = s.match(/\/folders\/([a-zA-Z0-9_-]{10,})/);
  if (fromFolders) return fromFolders[1];
  const fromQuery = s.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (fromQuery) return fromQuery[1];
  if (/^[a-zA-Z0-9_-]{10,}$/.test(s)) return s;
  return null;
}

function decodeHtml(s) {
  return String(s || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)));
}

function isSafeVideoName(name) {
  if (typeof name !== 'string' || !name || name.includes('\0')) return false;
  if (name.includes('/') || name.includes('\\') || name === '.' || name === '..') return false;
  if (path.basename(name) !== name) return false;
  const ext = path.extname(name).toLowerCase();
  return VIDEO_EXTS.has(ext);
}

function parseEmbeddedFolderHtml(html) {
  const re = /id="entry-([^"]+)"[\s\S]*?class="flip-entry-title">([^<]+)</g;
  const out = [];
  const seen = new Set();
  let m;
  while ((m = re.exec(String(html || '')))) {
    const id = m[1].trim();
    const name = decodeHtml(m[2].trim());
    if (!id || !isSafeVideoName(name)) continue;
    if (seen.has(name)) continue;
    seen.add(name);
    out.push({ id, name });
  }
  out.sort((a, b) => a.name.localeCompare(b.name, 'tr', { numeric: true, sensitivity: 'base' }));
  return out;
}

function buildDownloadUrl(fileId, extra = {}) {
  const u = new URL('https://drive.usercontent.google.com/download');
  u.searchParams.set('id', fileId);
  u.searchParams.set('export', 'download');
  u.searchParams.set('confirm', extra.confirm || 't');
  if (extra.uuid) u.searchParams.set('uuid', extra.uuid);
  if (extra.at) u.searchParams.set('at', extra.at);
  return u.toString();
}

function parseContentRangeTotal(header) {
  if (!header || typeof header !== 'string') return null;
  const m = /bytes\s+(\d+)-(\d+)\/(\d+)/i.exec(header.trim());
  if (!m) return null;
  const start = Number(m[1]), end = Number(m[2]), total = Number(m[3]);
  if (!Number.isFinite(start) || !Number.isFinite(end) || !Number.isFinite(total)) return null;
  return { start, end, total };
}

function parseDriveConfirmForm(html) {
  const text = String(html || '');
  const actionM = text.match(/<form[^>]+id="download-form"[^>]+action="([^"]+)"/i)
    || text.match(/<form[^>]+action="([^"]*download[^"]*)"/i);
  if (!actionM) return null;
  const action = decodeHtml(actionM[1]);
  const params = {};
  const inpRe = /<input[^>]+type="hidden"[^>]*>/gi;
  let im;
  while ((im = inpRe.exec(text))) {
    const tag = im[0];
    const nm = tag.match(/name="([^"]+)"/i);
    const vm = tag.match(/value="([^"]*)"/i);
    if (nm && vm) params[nm[1]] = decodeHtml(vm[1]);
  }
  if (!params.id && !params.confirm && !params.uuid) return null;
  const u = new URL(action, 'https://drive.usercontent.google.com');
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  return u.toString();
}

function readManifest(dir) {
  const p = path.join(dir, MANIFEST_NAME);
  try {
    if (!fs.existsSync(p)) return {};
    const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeManifest(dir, data) {
  const p = path.join(dir, MANIFEST_NAME);
  const tmp = p + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, p);
}

function isDirWritable(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.accessSync(dir, fs.constants.W_OK);
    const probe = path.join(dir, `.write-test-${process.pid}`);
    fs.writeFileSync(probe, 'ok');
    fs.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}

async function listDriveFolder(folderId, {
  fetchFn = globalThis.fetch,
  signal,
  folderBaseUrl = 'https://drive.google.com/embeddedfolderview',
} = {}) {
  const url = `${folderBaseUrl}?id=${encodeURIComponent(folderId)}#list`;
  const res = await fetchFn(url, {
    headers: { 'user-agent': USER_AGENT },
    redirect: 'follow',
    signal,
  });
  if (!res.ok) throw new Error(`Drive klasör listesi alınamadı (HTTP ${res.status})`);
  const html = await res.text();
  return parseEmbeddedFolderHtml(html);
}

async function probeRemoteSize(url, { fetchFn = globalThis.fetch, signal } = {}) {
  const res = await fetchFn(url, {
    headers: { 'user-agent': USER_AGENT, range: 'bytes=0-0' },
    redirect: 'follow',
    signal,
  });
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('text/html')) {
    try { await res.body?.cancel(); } catch { }
    return null;
  }
  const cr = parseContentRangeTotal(res.headers.get('content-range'));
  const cl = Number(res.headers.get('content-length') || '0');
  try { await res.body?.cancel(); } catch { }
  if (cr && cr.total > 0) return cr.total;
  if (res.status === 200 && Number.isFinite(cl) && cl > 0) return cl;
  return null;
}

function fmtMB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function syncOneFile(item, dir, manifest, {
  fetchFn = globalThis.fetch,
  downloadUrlFn = buildDownloadUrl,
  signal,
  log = defaultLog,
  minValidBytes = 1024,
} = {}) {
  const targetPath = path.join(dir, item.name);
  const partPath = targetPath + '.part';
  const dlUrl = downloadUrlFn(item.id);

  // 1) Hızlı atlama: hedef dosya mevcut ve manifest eşleşiyorsa ağ çağrısı yapma
  if (fs.existsSync(targetPath)) {
    const localSize = fs.statSync(targetPath).size;
    const rec = manifest[item.name];
    if (localSize >= minValidBytes && rec && rec.id === item.id && rec.size === localSize) {
      return { status: 'skipped', size: localSize };
    }
    if (localSize >= minValidBytes) {
      const remoteSize = await probeRemoteSize(dlUrl, { fetchFn, signal });
      if (remoteSize === null || remoteSize === localSize) {
        manifest[item.name] = { id: item.id, size: localSize, syncedAt: new Date().toISOString() };
        writeManifest(dir, manifest);
        return { status: 'skipped', size: localSize };
      }
      log(`Boyut farkı (${item.name}: yerel ${fmtMB(localSize)} ≠ uzak ${fmtMB(remoteSize)}), yeniden indiriliyor...`);
    }
  }

  // 2) Yarım kalmış .part dosyası varsa kaldığı yerden devam (Range)
  let resumeFrom = 0;
  if (fs.existsSync(partPath)) {
    resumeFrom = fs.statSync(partPath).size;
  }

  async function requestStream(url, offset) {
    const headers = { 'user-agent': USER_AGENT };
    if (offset > 0) headers.range = `bytes=${offset}-`;
    return fetchFn(url, { headers, redirect: 'follow', signal });
  }

  let res = await requestStream(dlUrl, resumeFrom);

  // 416 Range Not Satisfiable → dosya tam inmiş mi yoksa bozulmuş mu kontrol et
  if (res.status === 416 && resumeFrom > 0) {
    try { await res.body?.cancel(); } catch { }
    const remoteSize = await probeRemoteSize(dlUrl, { fetchFn, signal });
    if (remoteSize && resumeFrom === remoteSize) {
      fs.renameSync(partPath, targetPath);
      manifest[item.name] = { id: item.id, size: remoteSize, syncedAt: new Date().toISOString() };
      writeManifest(dir, manifest);
      return { status: 'downloaded', size: remoteSize, resumed: true };
    }
    try { fs.unlinkSync(partPath); } catch { }
    resumeFrom = 0;
    res = await requestStream(dlUrl, 0);
  }

  // Google Drive bazen onay formu HTML'i döndürebilir; gerçek kota hatasıysa bozuk dosya yazma
  let ct = (res.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('text/html')) {
    const html = await res.text();
    const confirmUrl = parseDriveConfirmForm(html);
    if (!confirmUrl) {
      const quota = /quota|too many users|exceeded/i.test(html);
      throw new Error(quota ? 'Google Drive geçici indirme kotası aşıldı' : 'Google Drive beklenmeyen HTML sayfası döndürdü');
    }
    res = await requestStream(confirmUrl, resumeFrom);
    ct = (res.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html')) {
      try { await res.body?.cancel(); } catch { }
      throw new Error('Google Drive onay sonrası yine HTML döndürdü (kota/erişim sınırı)');
    }
  }

  if (!res.ok && res.status !== 206) {
    try { await res.body?.cancel(); } catch { }
    throw new Error(`HTTP ${res.status}`);
  }
  if (!res.body) throw new Error('Boş yanıt gövdesi');

  // 206 devam mı yoksa 200 sıfırdan mı?
  let append = false;
  let expectedTotal = null;
  if (res.status === 206) {
    const cr = parseContentRangeTotal(res.headers.get('content-range'));
    if (cr && resumeFrom > 0 && cr.start === resumeFrom) {
      append = true;
      expectedTotal = cr.total;
    } else {
      resumeFrom = 0;
      expectedTotal = cr ? cr.total : null;
    }
  } else {
    resumeFrom = 0;
    const cl = Number(res.headers.get('content-length') || '0');
    if (Number.isFinite(cl) && cl > 0) expectedTotal = cl;
  }

  const ws = fs.createWriteStream(partPath, { flags: append ? 'a' : 'w' });
  await pipeline(Readable.fromWeb(res.body), ws, { signal });

  const finalSize = fs.statSync(partPath).size;
  if (finalSize < minValidBytes) {
    try { fs.unlinkSync(partPath); } catch { }
    throw new Error(`İndirilen dosya çok küçük (${finalSize} B)`);
  }
  if (expectedTotal !== null && finalSize !== expectedTotal) {
    throw new Error(`Eksik indirme (${finalSize}/${expectedTotal} B)`);
  }

  fs.renameSync(partPath, targetPath);
  manifest[item.name] = { id: item.id, size: finalSize, syncedAt: new Date().toISOString() };
  writeManifest(dir, manifest);
  return { status: 'downloaded', size: finalSize, resumed: append };
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason || new Error('Aborted'));
    const t = setTimeout(resolve, ms);
    const onAbort = () => { clearTimeout(t); reject(signal.reason || new Error('Aborted')); };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function syncFolderOnce({
  folderUrlOrId,
  dir,
  fetchFn = globalThis.fetch,
  folderBaseUrl,
  downloadUrlFn = buildDownloadUrl,
  signal,
  log = defaultLog,
  delayMs = 1000,
  minValidBytes = 1024,
} = {}) {
  const folderId = extractFolderId(folderUrlOrId);
  if (!folderId) throw new Error(`Geçersiz Google Drive klasör bağlantısı: ${folderUrlOrId}`);
  if (!isDirWritable(dir)) {
    log(`Hedef klasör salt-okunur (${dir}); Drive eşitleme atlandı.`);
    return { skippedReadOnly: true, total: 0, downloaded: 0, skipped: 0, failed: 0 };
  }

  const items = await listDriveFolder(folderId, { fetchFn, signal, folderBaseUrl });
  const manifest = readManifest(dir);
  let downloaded = 0, skipped = 0, failed = 0;

  log(`Drive klasörü tarandı: ${items.length} video bulundu → hedef ${dir}`);

  for (let i = 0; i < items.length; i++) {
    if (signal?.aborted) break;
    const item = items[i];
    const t0 = Date.now();
    try {
      const r = await syncOneFile(item, dir, manifest, {
        fetchFn, downloadUrlFn, signal, log, minValidBytes,
      });
      if (r.status === 'skipped') {
        skipped++;
      } else {
        downloaded++;
        const dt = ((Date.now() - t0) / 1000).toFixed(1);
        log(`[${downloaded + skipped}/${items.length}] İndirildi${r.resumed ? ' (devam)' : ''}: ${item.name} (${fmtMB(r.size)}, ${dt}s)`);
        if (delayMs > 0 && i < items.length - 1) await sleep(delayMs, signal);
      }
    } catch (e) {
      if (signal?.aborted || e.name === 'AbortError') break;
      failed++;
      log(`[HATA] ${item.name}: ${e.message}`);
      if (delayMs > 0 && i < items.length - 1) {
        try { await sleep(Math.min(delayMs * 3, 5000), signal); } catch { break; }
      }
    }
  }

  log(`Tur tamamlandı: ${downloaded} indirildi, ${skipped} zaten mevcut, ${failed} hata (toplam ${items.length} video).`);
  return { skippedReadOnly: false, total: items.length, downloaded, skipped, failed };
}

async function runDaemon() {
  const enabled = String(process.env.EGITIM_DRIVE_SYNC ?? '1').trim().toLowerCase();
  const folderUrl = String(process.env.EGITIM_DRIVE_URL || '').trim();
  const dir = path.resolve(process.env.EGITIM_DIR || path.join(__dirname, '..', 'egitim'));
  const once = process.argv.includes('--once');
  const intervalMs = Math.max(60_000, Number(process.env.EGITIM_DRIVE_INTERVAL_MS || 6 * 3600_000));

  if (enabled === '0' || enabled === 'false' || enabled === 'off' || !folderUrl) {
    defaultLog('Drive eşitleme kapalı (EGITIM_DRIVE_SYNC=0 veya EGITIM_DRIVE_URL boş).');
    return;
  }

  const ac = new AbortController();
  const stop = sig => {
    defaultLog(`Durdurma sinyali alındı (${sig}), indirme güvenle kesiliyor...`);
    ac.abort(new Error(sig));
  };
  process.on('SIGTERM', () => stop('SIGTERM'));
  process.on('SIGINT', () => stop('SIGINT'));

  let retryStep = 0;
  while (!ac.signal.aborted) {
    let waitMs = intervalMs;
    try {
      const res = await syncFolderOnce({ folderUrlOrId: folderUrl, dir, signal: ac.signal });
      if (once || res.skippedReadOnly) break;
      if (res.failed > 0) {
        retryStep = Math.min(retryStep + 1, 3);
        waitMs = [5, 15, 30][retryStep - 1] * 60_000;
        defaultLog(`${res.failed} dosya eksik kaldı; ${Math.round(waitMs / 60_000)} dk sonra tekrar denenecek.`);
      } else {
        retryStep = 0;
      }
    } catch (e) {
      if (ac.signal.aborted) break;
      retryStep = Math.min(retryStep + 1, 3);
      waitMs = [2, 10, 30][retryStep - 1] * 60_000;
      defaultLog(`Eşitleme hatası: ${e.message} — ${Math.round(waitMs / 60_000)} dk sonra tekrar denenecek.`);
      if (once) process.exitCode = 1;
      if (once) break;
    }
    try {
      await sleep(waitMs, ac.signal);
    } catch {
      break;
    }
  }
}

if (require.main === module) {
  runDaemon().catch(e => {
    defaultLog('Beklenmeyen hata:', e.message);
    process.exit(1);
  });
}

module.exports = {
  VIDEO_EXTS,
  MANIFEST_NAME,
  extractFolderId,
  decodeHtml,
  isSafeVideoName,
  parseEmbeddedFolderHtml,
  buildDownloadUrl,
  parseContentRangeTotal,
  parseDriveConfirmForm,
  listDriveFolder,
  probeRemoteSize,
  syncOneFile,
  syncFolderOnce,
};
