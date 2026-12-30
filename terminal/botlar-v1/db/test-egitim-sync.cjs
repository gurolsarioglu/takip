'use strict';
// Google Drive eğitim videosu eşitleyici testleri (ağsız, yerel sahte HTTP sunucuyla): node db/test-egitim-sync.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const {
  extractFolderId,
  decodeHtml,
  isSafeVideoName,
  parseEmbeddedFolderHtml,
  parseContentRangeTotal,
  parseDriveConfirmForm,
  syncFolderOnce,
  MANIFEST_NAME,
} = require('../docker/egitim-sync.cjs');

let pass = 0, fail = 0;
async function test(name, fn) {
  try { await fn(); pass++; console.log('  ✓', name); }
  catch (e) { fail++; console.error('  ✗', name, '→', e.message); }
}

(async () => {
  console.log('\nGoogle Drive eğitim eşitleyici (docker/egitim-sync.cjs)');

  await test('extractFolderId: tam Drive URL, query id ve ham ID ayrıştırma', () => {
    assert.equal(
      extractFolderId('https://drive.google.com/drive/folders/1Q24iVhylA_ff4nSHRczlgyeTLieswFTo?usp=drive_link'),
      '1Q24iVhylA_ff4nSHRczlgyeTLieswFTo'
    );
    assert.equal(
      extractFolderId('https://drive.google.com/embeddedfolderview?id=1Q24iVhylA_ff4nSHRczlgyeTLieswFTo#list'),
      '1Q24iVhylA_ff4nSHRczlgyeTLieswFTo'
    );
    assert.equal(extractFolderId('1Q24iVhylA_ff4nSHRczlgyeTLieswFTo'), '1Q24iVhylA_ff4nSHRczlgyeTLieswFTo');
    assert.equal(extractFolderId(''), null);
    assert.equal(extractFolderId('kisa'), null);
  });

  await test('parseEmbeddedFolderHtml: yalnız güvenli video dosyalarını alır, Türkçe/çift boşluk korur, yol atlatmayı reddeder', () => {
    const sampleHtml = `
      <div id="entry-id1"><div class="flip-entry-title">Bilgilendirme Önemli 08102022.mp4</div></div>
      <div id="entry-id2"><div class="flip-entry-title">REEF 2  07102022.mp4</div></div>
      <div id="entry-id3"><div class="flip-entry-title">tahta takibi.ts</div></div>
      <div id="entry-id4"><div class="flip-entry-title">notlar.json</div></div>
      <div id="entry-id5"><div class="flip-entry-title">v3.srt</div></div>
      <div id="entry-id6"><div class="flip-entry-title">../kotu.mp4</div></div>
      <div id="entry-id7"><div class="flip-entry-title">M1 &amp; V3.mp4</div></div>
    `;
    const list = parseEmbeddedFolderHtml(sampleHtml);
    const names = list.map(x => x.name);
    assert.equal(list.length, 4);
    assert.ok(names.includes('Bilgilendirme Önemli 08102022.mp4'));
    assert.ok(names.includes('REEF 2  07102022.mp4'));
    assert.ok(names.includes('tahta takibi.ts'));
    assert.ok(names.includes('M1 & V3.mp4'));
    assert.equal(isSafeVideoName('../kotu.mp4'), false);
    assert.equal(isSafeVideoName('v3.txt'), false);
    assert.equal(decodeHtml('A &amp; B &#39;C&#39;'), "A & B 'C'");
  });

  await test('parseContentRangeTotal & parseDriveConfirmForm: başlık ve onay formu ayrıştırma', () => {
    assert.deepEqual(parseContentRangeTotal('bytes 100-199/500'), { start: 100, end: 199, total: 500 });
    assert.equal(parseContentRangeTotal('invalid'), null);
    const formHtml = `
      <form id="download-form" action="https://drive.usercontent.google.com/download" method="get">
        <input type="hidden" name="id" value="abc1234567890">
        <input type="hidden" name="export" value="download">
        <input type="hidden" name="confirm" value="t">
        <input type="hidden" name="uuid" value="u-999">
      </form>
    `;
    const nextUrl = parseDriveConfirmForm(formHtml);
    assert.ok(nextUrl.includes('id=abc1234567890') && nextUrl.includes('uuid=u-999'));
    assert.equal(parseDriveConfirmForm('<html>Too many users have viewed or downloaded</html>'), null);
  });

  // Yerel sahte Drive HTTP sunucusuyla uçtan uca indirme, manifest atlama, Range devam ve kota koruması
  const payloadA = Buffer.concat([Buffer.from('FTYP_VIDEO_A_'), Buffer.alloc(4096, 0x41)]);
  const payloadB = Buffer.concat([Buffer.from('FTYP_VIDEO_B_'), Buffer.alloc(6144, 0x42)]);
  let quotaMode = false;
  let confirmMode = false;
  let dlHits = 0;

  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://127.0.0.1');
    if (u.pathname === '/folder') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(`
        <div id="entry-vidA"><div class="flip-entry-title">Alpha Test.mp4</div></div>
        <div id="entry-vidB"><div class="flip-entry-title">Beta Örnek.ts</div></div>
        <div id="entry-txt1"><div class="flip-entry-title">Alpha Test.txt</div></div>
      `);
      return;
    }
    if (u.pathname === '/dl') {
      dlHits++;
      const id = u.searchParams.get('id');
      if (quotaMode && id === 'vidB') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end('<html><body>Quota exceeded: Too many users have viewed or downloaded this file recently.</body></html>');
        return;
      }
      if (confirmMode && id === 'vidA' && u.searchParams.get('uuid') !== 'ok-uuid') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(`<form id="download-form" action="http://127.0.0.1:${srv.address().port}/dl"><input type="hidden" name="id" value="vidA"><input type="hidden" name="confirm" value="t"><input type="hidden" name="uuid" value="ok-uuid"></form>`);
        return;
      }
      const data = id === 'vidA' ? payloadA : id === 'vidB' ? payloadB : null;
      if (!data) { res.writeHead(404); res.end(); return; }
      const range = req.headers.range;
      if (range) {
        const m = /^bytes=(\d+)-(\d*)$/.exec(range);
        if (m) {
          const start = Number(m[1]);
          const end = m[2] ? Math.min(Number(m[2]), data.length - 1) : data.length - 1;
          if (start >= data.length) {
            res.writeHead(416, { 'content-range': `bytes */${data.length}` });
            res.end();
            return;
          }
          const slice = data.subarray(start, end + 1);
          res.writeHead(206, {
            'content-type': 'video/mp4',
            'content-length': String(slice.length),
            'content-range': `bytes ${start}-${end}/${data.length}`,
          });
          res.end(slice);
          return;
        }
      }
      res.writeHead(200, { 'content-type': 'video/mp4', 'content-length': String(data.length) });
      res.end(data);
      return;
    }
    res.writeHead(404); res.end();
  });

  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'botlar-egitim-sync-'));
  const silent = () => {};
  const downloadUrlFn = id => `${base}/dl?id=${encodeURIComponent(id)}`;

  try {
    await test('syncFolderOnce: 2 video indirilir (.txt atlanır), atomik yeniden adlandırma ve manifest yazılır', async () => {
      dlHits = 0;
      const r = await syncFolderOnce({
        folderUrlOrId: '1Q24iVhylA_ff4nSHRczlgyeTLieswFTo',
        dir: tmpDir,
        folderBaseUrl: `${base}/folder`,
        downloadUrlFn,
        delayMs: 0,
        log: silent,
      });
      assert.deepEqual(r, { skippedReadOnly: false, total: 2, downloaded: 2, skipped: 0, failed: 0 });
      assert.deepEqual(fs.readFileSync(path.join(tmpDir, 'Alpha Test.mp4')), payloadA);
      assert.deepEqual(fs.readFileSync(path.join(tmpDir, 'Beta Örnek.ts')), payloadB);
      assert.equal(fs.existsSync(path.join(tmpDir, 'Alpha Test.txt')), false);
      assert.equal(fs.existsSync(path.join(tmpDir, 'Alpha Test.mp4.part')), false);
      assert.equal(fs.existsSync(path.join(tmpDir, MANIFEST_NAME)), true);
    });

    await test('syncFolderOnce (2. tur): manifest eşleşmesiyle 0 indirme isteği atarak anında atlar', async () => {
      dlHits = 0;
      const r = await syncFolderOnce({
        folderUrlOrId: '1Q24iVhylA_ff4nSHRczlgyeTLieswFTo',
        dir: tmpDir,
        folderBaseUrl: `${base}/folder`,
        downloadUrlFn,
        delayMs: 0,
        log: silent,
      });
      assert.deepEqual(r, { skippedReadOnly: false, total: 2, downloaded: 0, skipped: 2, failed: 0 });
      assert.equal(dlHits, 0);
    });

    await test('Range devam (resume): yarım kalmış .part dosyası kaldığı bayttan tamamlanır', async () => {
      fs.unlinkSync(path.join(tmpDir, 'Beta Örnek.ts'));
      fs.writeFileSync(path.join(tmpDir, 'Beta Örnek.ts.part'), payloadB.subarray(0, 2000));
      const r = await syncFolderOnce({
        folderUrlOrId: '1Q24iVhylA_ff4nSHRczlgyeTLieswFTo',
        dir: tmpDir,
        folderBaseUrl: `${base}/folder`,
        downloadUrlFn,
        delayMs: 0,
        log: silent,
      });
      assert.equal(r.downloaded, 1);
      assert.equal(r.skipped, 1);
      assert.deepEqual(fs.readFileSync(path.join(tmpDir, 'Beta Örnek.ts')), payloadB);
      assert.equal(fs.existsSync(path.join(tmpDir, 'Beta Örnek.ts.part')), false);
    });

    await test('HTML kota sayfası koruması + onay formu takibi: bozuk dosya yazılmaz, onay formu aşılır', async () => {
      fs.unlinkSync(path.join(tmpDir, 'Alpha Test.mp4'));
      fs.unlinkSync(path.join(tmpDir, 'Beta Örnek.ts'));
      fs.unlinkSync(path.join(tmpDir, MANIFEST_NAME));
      quotaMode = true;
      confirmMode = true;
      const r = await syncFolderOnce({
        folderUrlOrId: '1Q24iVhylA_ff4nSHRczlgyeTLieswFTo',
        dir: tmpDir,
        folderBaseUrl: `${base}/folder`,
        downloadUrlFn,
        delayMs: 0,
        log: silent,
      });
      quotaMode = false;
      confirmMode = false;
      assert.equal(r.downloaded, 1); // Alpha Test.mp4 onay formunu aşıp indi
      assert.equal(r.failed, 1);     // Beta Örnek.ts kota HTML'i yüzünden reddedildi
      assert.deepEqual(fs.readFileSync(path.join(tmpDir, 'Alpha Test.mp4')), payloadA);
      assert.equal(fs.existsSync(path.join(tmpDir, 'Beta Örnek.ts')), false);
      assert.equal(fs.existsSync(path.join(tmpDir, 'Beta Örnek.ts.part')), false);
    });
  } finally {
    await new Promise(r => srv.close(r));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  console.log(`\n${pass} geçti, ${fail} kaldı`);
  if (fail) process.exit(1);
  console.log('hepsi TAMAM');
})();
