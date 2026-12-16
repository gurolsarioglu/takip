'use strict';
// Botlar Terminal — Eğitim klasöründeki videoları listeleme ve HTTP Range (206) akışı.
// .ts (MPEG-TS) videoları Chrome <video> doğrudan oynatamadığı için orijinaline dokunmadan
// data/cache/egitim/ altına ffmpeg -c copy ile kayıpsız .mp4 önbelleği üretir.
const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');

const VIDEO_EXTS = new Set(['.mp4', '.m4v', '.webm', '.mov', '.ts']);
const MIME_VIDEO = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
};

function createEgitim({
  dir = process.env.EGITIM_DIR || path.join(__dirname, '..', 'egitim'),
  notesFile = null,
  cacheDir = path.join(__dirname, '..', 'data', 'cache', 'egitim'),
  stateFile = path.join(__dirname, '..', 'data', 'egitim-durum.json'),
  ffmpegBin = 'ffmpeg',
} = {}) {
  const rootDir = path.resolve(dir);
  const bundledNotes = path.join(__dirname, '..', 'egitim', 'notlar.json');
  const primaryNotes = notesFile ? path.resolve(notesFile) : path.join(rootDir, 'notlar.json');
  const remuxInFlight = new Map();

  function readAllNotes() {
    for (const f of [primaryNotes, bundledNotes]) {
      try {
        if (!fs.existsSync(f)) continue;
        const parsed = JSON.parse(fs.readFileSync(f, 'utf8'));
        if (parsed && typeof parsed === 'object') return parsed;
      } catch { }
    }
    return {};
  }

  function readState() {
    try {
      if (!fs.existsSync(stateFile)) return {};
      const parsed = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  function writeState(state) {
    fs.mkdirSync(path.dirname(stateFile), { recursive: true });
    const tmp = stateFile + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmp, stateFile);
  }

  function getVideoNote(name) {
    const all = readAllNotes();
    const n = all[name];
    if (!n || typeof n !== 'object') return null;
    const anlar = Array.isArray(n.anlar)
      ? n.anlar
          .filter(a => a && Number.isFinite(Number(a.t)) && Number(a.t) >= 0)
          .map(a => ({
            t: Math.round(Number(a.t)),
            tag: String(a.tag || 'KURAL').toUpperCase(),
            baslik: String(a.baslik || ''),
            not: String(a.not || ''),
          }))
          .sort((a, b) => a.t - b.t)
      : [];
    return {
      puf: String(n.puf || ''),
      dikkat: Array.isArray(n.dikkat) ? n.dikkat.map(s => String(s || '')).filter(Boolean) : [],
      anlar,
    };
  }

  function updateState(name, patch = {}) {
    if (!resolveSafe(name)) return null;
    const all = readState();
    const cur = all[name] && typeof all[name] === 'object' ? all[name] : { watched: false, note: '' };
    const next = {
      watched: typeof patch.watched === 'boolean' ? patch.watched : !!cur.watched,
      note: typeof patch.note === 'string' ? patch.note.slice(0, 4000) : String(cur.note || ''),
      updatedAt: Date.now(),
    };
    all[name] = next;
    writeState(all);
    return next;
  }

  function listVideos() {
    if (!fs.existsSync(rootDir)) return [];
    const notes = readAllNotes();
    const state = readState();
    const out = [];
    for (const ent of fs.readdirSync(rootDir, { withFileTypes: true })) {
      if (!ent.isFile()) continue;
      const ext = path.extname(ent.name).toLowerCase();
      if (!VIDEO_EXTS.has(ext)) continue;
      const full = path.join(rootDir, ent.name);
      let size = 0;
      try { size = fs.statSync(full).size; } catch { continue; }
      const st = state[ent.name] && typeof state[ent.name] === 'object' ? state[ent.name] : null;
      out.push({
        name: ent.name,
        title: ent.name.slice(0, ent.name.length - ext.length),
        ext,
        size,
        hasNotes: !!notes[ent.name],
        watched: !!(st && st.watched),
        hasUserNote: !!(st && st.note && st.note.trim()),
      });
    }
    out.sort((a, b) => a.title.localeCompare(b.title, 'tr', { numeric: true, sensitivity: 'base' }));
    return out;
  }

  function resolveSafe(name) {
    if (typeof name !== 'string' || !name || name.includes('\0')) return null;
    if (name.includes('/') || name.includes('\\') || name === '.' || name === '..') return null;
    if (path.basename(name) !== name) return null;
    const ext = path.extname(name).toLowerCase();
    if (!VIDEO_EXTS.has(ext)) return null;
    const full = path.resolve(rootDir, name);
    const prefix = rootDir.endsWith(path.sep) ? rootDir : rootDir + path.sep;
    if (!full.startsWith(prefix)) return null;
    try {
      const st = fs.statSync(full);
      if (!st.isFile()) return null;
    } catch {
      return null;
    }
    return full;
  }

  function remuxTs(srcPath, name) {
    const outPath = path.join(cacheDir, name.replace(/\.ts$/i, '') + '.mp4');
    try {
      const srcSt = fs.statSync(srcPath);
      if (fs.existsSync(outPath)) {
        const dstSt = fs.statSync(outPath);
        if (dstSt.size > 0 && dstSt.mtimeMs >= srcSt.mtimeMs) return Promise.resolve(outPath);
      }
    } catch { }

    if (remuxInFlight.has(outPath)) return remuxInFlight.get(outPath);
    const p = new Promise((resolve, reject) => {
      fs.mkdirSync(cacheDir, { recursive: true });
      const tmp = outPath + '.part.mp4';
      execFile(
        ffmpegBin,
        ['-y', '-v', 'error', '-i', srcPath, '-c', 'copy', '-movflags', '+faststart', tmp],
        { windowsHide: true },
        err => {
          if (err) {
            try { fs.unlinkSync(tmp); } catch { }
            return reject(new Error('Video dönüştürülemedi: ' + err.message));
          }
          try {
            fs.renameSync(tmp, outPath);
            resolve(outPath);
          } catch (e) {
            reject(e);
          }
        }
      );
    }).finally(() => remuxInFlight.delete(outPath));
    remuxInFlight.set(outPath, p);
    return p;
  }

  async function ensurePlayable(srcPath, name) {
    if (path.extname(srcPath).toLowerCase() === '.ts') {
      return remuxTs(srcPath, name);
    }
    return srcPath;
  }

  function parseRange(rangeHeader, size) {
    if (!rangeHeader || typeof rangeHeader !== 'string') return null;
    const m = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
    if (!m) return { invalid: true };
    const [, sStr, eStr] = m;
    if (!sStr && !eStr) return { invalid: true };
    let start, end;
    if (!sStr) {
      const suffix = Number(eStr);
      if (!Number.isFinite(suffix) || suffix <= 0) return { invalid: true };
      start = Math.max(0, size - suffix);
      end = size - 1;
    } else {
      start = Number(sStr);
      end = eStr ? Number(eStr) : size - 1;
    }
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= size || end < start) {
      return { invalid: true };
    }
    end = Math.min(end, size - 1);
    return { start, end };
  }

  function streamFile(req, res, filePath) {
    let st;
    try { st = fs.statSync(filePath); } catch { res.writeHead(404); res.end('yok'); return; }
    const size = st.size;
    const mime = MIME_VIDEO[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
    const range = parseRange(req.headers.range, size);

    if (range && range.invalid) {
      res.writeHead(416, { 'content-range': `bytes */${size}`, 'accept-ranges': 'bytes' });
      res.end();
      return;
    }

    if (range) {
      const len = range.end - range.start + 1;
      res.writeHead(206, {
        'content-type': mime,
        'content-length': String(len),
        'content-range': `bytes ${range.start}-${range.end}/${size}`,
        'accept-ranges': 'bytes',
        'cache-control': 'no-cache',
      });
      if (req.method === 'HEAD') { res.end(); return; }
      const s = fs.createReadStream(filePath, { start: range.start, end: range.end });
      s.on('error', () => { if (!res.headersSent) res.writeHead(500); res.end(); });
      s.pipe(res);
      return;
    }

    res.writeHead(200, {
      'content-type': mime,
      'content-length': String(size),
      'accept-ranges': 'bytes',
      'cache-control': 'no-cache',
    });
    if (req.method === 'HEAD') { res.end(); return; }
    const s = fs.createReadStream(filePath);
    s.on('error', () => { if (!res.headersSent) res.writeHead(500); res.end(); });
    s.pipe(res);
  }

  function handle(req, res, u, { send, readBody } = {}) {
    if (u.pathname === '/api/t/egitim') {
      if (req.method !== 'GET') { send(res, 405, { error: 'GET gerekli' }); return true; }
      send(res, 200, { videos: listVideos() });
      return true;
    }
    if (u.pathname === '/api/t/egitim/not') {
      if (req.method !== 'GET') { send(res, 405, { error: 'GET gerekli' }); return true; }
      const name = u.searchParams.get('f') || '';
      if (!resolveSafe(name)) { send(res, 404, { error: 'video bulunamadı' }); return true; }
      const allSt = readState();
      const st = allSt[name] && typeof allSt[name] === 'object' ? allSt[name] : { watched: false, note: '' };
      send(res, 200, {
        file: name,
        not: getVideoNote(name),
        durum: { watched: !!st.watched, note: String(st.note || '') },
      });
      return true;
    }
    if (u.pathname === '/api/t/egitim/durum') {
      if (req.method !== 'POST') { send(res, 405, { error: 'POST gerekli' }); return true; }
      if (typeof readBody !== 'function') { send(res, 500, { error: 'readBody yok' }); return true; }
      readBody(req)
        .then(body => {
          const name = String(body && body.file || '');
          const saved = updateState(name, body || {});
          if (!saved) return send(res, 404, { error: 'video bulunamadı' });
          send(res, 200, { file: name, durum: saved });
        })
        .catch(e => send(res, 400, { error: e.message }));
      return true;
    }
    if (u.pathname === '/api/t/egitim/video') {
      if (req.method !== 'GET' && req.method !== 'HEAD') { send(res, 405, { error: 'GET gerekli' }); return true; }
      const name = u.searchParams.get('f') || '';
      const full = resolveSafe(name);
      if (!full) { send(res, 404, { error: 'video bulunamadı' }); return true; }
      ensurePlayable(full, name)
        .then(playable => streamFile(req, res, playable))
        .catch(e => { if (!res.headersSent) send(res, 500, { error: e.message }); else res.end(); });
      return true;
    }
    return false;
  }

  return { listVideos, resolveSafe, ensurePlayable, parseRange, getVideoNote, updateState, readState, handle };
}

module.exports = { createEgitim, VIDEO_EXTS };
