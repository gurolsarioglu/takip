'use strict';
// Eğitim video API, çalışma notları (notlar.json) ve HTTP Range (206) akışı testleri: node db/test-egitim.cjs
// Hem yerel (gerçek videolarla) hem CI/GitHub Actions (video ikilileri olmadan) ortamında çalışır.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const http = require('node:http');
const path = require('node:path');
const { createEgitim } = require('../web/egitim.cjs');

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('  ✓', name); }
  catch (e) { fail++; console.error('  ✗', name, '→', e.message); }
}

const send = (res, code, obj) => {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
};
const readBody = req => new Promise((ok, no) => {
  let s = '';
  req.on('data', c => { s += c; });
  req.on('end', () => { try { ok(JSON.parse(s || '{}')); } catch (e) { no(e); } });
});

function httpReq(port, reqPath, { method = 'GET', headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: reqPath, method, headers }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

(async () => {
  console.log('\nEğitim video API (web/egitim.cjs)');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'botlar-egitim-test-'));
  const tmpState = path.join(tmpDir, 'state.json');
  const tmpVidDir = path.join(tmpDir, 'vids');
  fs.mkdirSync(tmpVidDir, { recursive: true });
  const fakeMp4 = Buffer.concat([Buffer.from([0, 0, 0, 20]), Buffer.from('ftypisom'), Buffer.alloc(2048, 0x41)]);
  fs.writeFileSync(path.join(tmpVidDir, 'Dema9 ve 5m.mp4'), fakeMp4);
  fs.writeFileSync(path.join(tmpVidDir, 'v3.mp4'), fakeMp4);
  fs.writeFileSync(path.join(tmpVidDir, 'v3.txt'), 'metin dosyasi');
  fs.writeFileSync(path.join(tmpVidDir, 'analiz.md'), '# analiz');

  const eg = createEgitim({ dir: tmpVidDir, stateFile: tmpState });

  await test('notlar.json: tüm 49 eğitim videosu için geçerli püf noktası, etiket ve sıralı kritik anlar var', () => {
    const notesPath = path.join(__dirname, '..', 'egitim', 'notlar.json');
    const raw = JSON.parse(fs.readFileSync(notesPath, 'utf8'));
    const keys = Object.keys(raw);
    const validTags = new Set(['KURAL', 'GİRİŞ', 'BEKLE', 'ÇIKIŞ', 'RİSK']);
    assert.ok(keys.length >= 49, `en az 49 kayıt beklendi, gelen: ${keys.length}`);
    for (const k of keys) {
      const n = eg.getVideoNote(k);
      assert.ok(n && n.puf.length > 15, `eksik püf noktası: ${k}`);
      assert.ok(n.dikkat.length >= 1, `eksik dikkat listesi: ${k}`);
      assert.ok(n.anlar.length >= 3, `en az 3 kritik an beklendi: ${k}`);
      for (let i = 0; i < n.anlar.length; i++) {
        assert.ok(validTags.has(n.anlar[i].tag), `geçersiz etiket (${n.anlar[i].tag}): ${k}`);
        if (i > 0) assert.ok(n.anlar[i].t >= n.anlar[i - 1].t, `sıralı değil: ${k}`);
      }
    }
    const realVids = createEgitim().listVideos();
    if (realVids.length > 0) {
      const missing = realVids.filter(v => !v.hasNotes).map(v => v.name);
      assert.deepEqual(missing, [], `notlar.json eksik videolar: ${missing.join(', ')}`);
    }
  });

  await test('listVideos: yalnız video dosyalarını döner (txt/srt/md hariç) ve paketli notları eşler', () => {
    const vids = eg.listVideos();
    assert.equal(vids.length, 2);
    assert.ok(vids.every(v => !v.name.endsWith('.txt') && !v.name.endsWith('.md')));
    assert.ok(vids.some(v => v.name === 'v3.mp4' && v.title === 'v3' && v.hasNotes === true));
    assert.ok(vids.some(v => v.name === 'Dema9 ve 5m.mp4' && v.hasNotes === true));
  });

  await test('resolveSafe: yol atlatma ve video dışı uzantıları reddeder', () => {
    assert.equal(eg.resolveSafe(''), null);
    assert.equal(eg.resolveSafe('../package.json'), null);
    assert.equal(eg.resolveSafe('..\\package.json'), null);
    assert.equal(eg.resolveSafe('analiz.md'), null);
    assert.equal(eg.resolveSafe('v3.txt'), null);
    assert.equal(eg.resolveSafe('yok-boyle-dosya.mp4'), null);
    assert.ok(eg.resolveSafe('v3.mp4').endsWith(path.sep + 'v3.mp4'));
  });

  await test('parseRange: geçerli ve geçersiz HTTP Range başlıklarını doğru ayrıştırır', () => {
    assert.deepEqual(eg.parseRange('bytes=0-99', 1000), { start: 0, end: 99 });
    assert.deepEqual(eg.parseRange('bytes=100-', 1000), { start: 100, end: 999 });
    assert.deepEqual(eg.parseRange('bytes=-50', 1000), { start: 950, end: 999 });
    assert.deepEqual(eg.parseRange('bytes=0-5000', 1000), { start: 0, end: 999 });
    assert.equal(eg.parseRange('bytes=1000-1100', 1000).invalid, true);
    assert.equal(eg.parseRange('bytes=abc-def', 1000).invalid, true);
    assert.equal(eg.parseRange(undefined, 1000), null);
  });

  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (eg.handle(req, res, u, { send, readBody })) return;
    res.writeHead(404); res.end('yok');
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;

  try {
    await test('HTTP GET /api/t/egitim: JSON video listesi döner', async () => {
      const r = await httpReq(port, '/api/t/egitim');
      assert.equal(r.status, 200);
      const j = JSON.parse(r.body.toString('utf8'));
      assert.equal(j.videos.length, 2);
    });

    await test('HTTP GET /api/t/egitim/not & POST /api/t/egitim/durum: izlendi + kişisel not kalıcı', async () => {
      const r1 = await httpReq(port, '/api/t/egitim/not?f=' + encodeURIComponent('Dema9 ve 5m.mp4'));
      assert.equal(r1.status, 200);
      const j1 = JSON.parse(r1.body.toString('utf8'));
      assert.ok(j1.not && j1.not.anlar.some(a => a.t === 38));
      assert.equal(j1.durum.watched, false);

      const body = JSON.stringify({ file: 'Dema9 ve 5m.mp4', watched: true, note: '5m DEMA 9 teyidi önemli' });
      const r2 = await httpReq(port, '/api/t/egitim/durum', { method: 'POST', headers: { 'content-type': 'application/json' }, body });
      assert.equal(r2.status, 200);
      const j2 = JSON.parse(r2.body.toString('utf8'));
      assert.equal(j2.durum.watched, true);
      assert.equal(j2.durum.note, '5m DEMA 9 teyidi önemli');

      const r3 = await httpReq(port, '/api/t/egitim');
      const j3 = JSON.parse(r3.body.toString('utf8'));
      const item = j3.videos.find(v => v.name === 'Dema9 ve 5m.mp4');
      assert.equal(item.watched, true);
      assert.equal(item.hasUserNote, true);

      const bad = await httpReq(port, '/api/t/egitim/durum', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ file: '../x.mp4', watched: true }) });
      assert.equal(bad.status, 404);
    });

    await test('HTTP GET /api/t/egitim/video?f=v3.mp4 (Range 206): 1024 bayt akış', async () => {
      const r = await httpReq(port, '/api/t/egitim/video?f=v3.mp4', { headers: { range: 'bytes=0-1023' } });
      assert.equal(r.status, 206);
      assert.equal(r.headers['content-type'], 'video/mp4');
      assert.equal(r.headers['accept-ranges'], 'bytes');
      assert.equal(r.headers['content-length'], '1024');
      assert.match(r.headers['content-range'], /^bytes 0-1023\/\d+$/);
      assert.equal(r.body.length, 1024);
    });

    await test('HTTP GET /api/t/egitim/video?f=../package.json → 404', async () => {
      const r = await httpReq(port, '/api/t/egitim/video?f=' + encodeURIComponent('../package.json'));
      assert.equal(r.status, 404);
    });
  } finally {
    await new Promise(r => srv.close(r));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // Yerelde gerçek tahta takibi.ts mevcutsa kayıpsız .ts → .mp4 önbellek akışını da doğrula
  const realTs = path.join(__dirname, '..', 'egitim', 'tahta takibi.ts');
  if (fs.existsSync(realTs)) {
    const egReal = createEgitim();
    const srvReal = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://x');
      if (egReal.handle(req, res, u, { send, readBody })) return;
      res.writeHead(404); res.end('yok');
    });
    await new Promise(r => srvReal.listen(0, '127.0.0.1', r));
    try {
      await test('Yerel tahta takibi.ts (Range 206): kayıpsız mp4 önbellekleme', async () => {
        const r = await httpReq(srvReal.address().port, '/api/t/egitim/video?f=' + encodeURIComponent('tahta takibi.ts'), { headers: { range: 'bytes=0-1023' } });
        assert.equal(r.status, 206);
        assert.equal(r.headers['content-type'], 'video/mp4');
        assert.equal(r.body.length, 1024);
        assert.ok(r.body.includes(Buffer.from('ftyp')), 'çıktı geçerli mp4 kutusu (ftyp) içermeli');
      });
    } finally {
      await new Promise(r => srvReal.close(r));
    }
  }

  console.log(`\n${pass} geçti, ${fail} kaldı`);
  if (fail) process.exit(1);
  console.log('hepsi TAMAM');
})();
