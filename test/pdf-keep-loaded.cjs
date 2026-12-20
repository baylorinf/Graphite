// Going back to a PDF (from another tab, a note or another PDF) shows the same loaded viewer at once, at the place
// it was left: no blank pane, no second download. A PDF that changed on disk meanwhile is loaded again.
//   node test/pdf-keep-loaded.cjs [repo]
require('./isolate.cjs'); // never touch the real ~/.graphite or ~/.claude
const path = require('node:path'); const fs = require('node:fs/promises'); const os = require('node:os');
const assert = require('node:assert/strict');
const repo = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const { chromium } = require(process.env.GRAPHITE_PLAYWRIGHT || path.join(process.env.USERPROFILE || '', '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));
function pdf(n, label = 'Page') {
  const o = []; const add = s => { o.push(s); return o.length; };
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add('<< /Type /Pages /Count ' + n + ' /Kids [' + Array.from({ length: n }, (_, i) => (4 + i * 2) + ' 0 R').join(' ') + '] >>');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  for (let i = 1; i <= n; i++) {
    const d = 'BT /F1 24 Tf 72 700 Td (' + label + ' ' + i + ') Tj ET\n';
    add('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ' + (3 + i * 2) + ' 0 R >>');
    add('<< /Length ' + d.length + ' >>\nstream\n' + d + 'endstream');
  }
  let out = '%PDF-1.4\n'; const offs = o.map((s, i) => { const j = out.length; out += (i + 1) + ' 0 obj\n' + s + '\nendobj\n'; return j; });
  const x = out.length;
  out += 'xref\n0 ' + (o.length + 1) + '\n0000000000 65535 f \n' + offs.map(j => String(j).padStart(10, '0') + ' 00000 n \n').join('');
  return Buffer.from(out + 'trailer\n<< /Size ' + (o.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + x + '\n%%EOF\n', 'ascii');
}
(async () => {
  const vault = await fs.mkdtemp(path.join(os.tmpdir(), 'graphite-pdfkeep-'));
  await fs.writeFile(path.join(vault, 'A.pdf'), pdf(10, 'Alpha'));
  await fs.writeFile(path.join(vault, 'B.pdf'), pdf(6, 'Beta'));
  await fs.writeFile(path.join(vault, 'Note.md'), '# Note\n');
  const port = await require(path.join(repo, 'server.js')).start({ vault });
  const b = await chromium.launch({ executablePath: process.env.GRAPHITE_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
  try {
    const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
    const loads = { 'A.pdf': 0, 'B.pdf': 0 };
    p.on('request', r => { const m = /\/vault\/([AB]\.pdf)$/.exec(new URL(r.url()).pathname); if (m && !r.headers().range) loads[m[1]]++; });
    await p.goto('http://127.0.0.1:' + port);
    const open = async name => p.locator(`#tree [data-path="${name}"]`).click();
    await open('A.pdf');
    await p.locator('#file-view .page[data-page-number="2"]').waitFor({ timeout: 15000 });
    await p.evaluate(() => { const s = document.querySelector('#file-view .pdf-scroll'); s.dataset.mark = 'A'; s.scrollTop = 2500; });
    await p.waitForTimeout(300);

    // To a note and back.
    await open('Note.md');
    await p.waitForFunction(() => document.querySelector('#main').dataset.view === 'note');
    await open('A.pdf');
    let s = await p.evaluate(() => { const e = document.querySelector('#file-view .pdf-scroll'); return { mark: e?.dataset.mark, top: e?.scrollTop, loading: !!document.querySelector('#file-view .pdf-loading') }; });
    assert.equal(s.mark, 'A', 'the PDF viewer was rebuilt instead of kept');
    assert.equal(s.loading, false);
    assert.ok(Math.abs(s.top - 2500) < 2, 'scroll position lost: ' + s.top);

    // To another PDF and back; both stay loaded.
    await open('B.pdf');
    await p.locator('#file-view .page[data-page-number="2"]').waitFor({ timeout: 15000 });
    await p.evaluate(() => { document.querySelector('#file-view .pdf-scroll').dataset.mark = 'B'; });
    await open('A.pdf');
    assert.equal(await p.evaluate(() => document.querySelector('#file-view .pdf-scroll')?.dataset.mark), 'A');
    await open('B.pdf');
    assert.equal(await p.evaluate(() => document.querySelector('#file-view .pdf-scroll')?.dataset.mark), 'B');
    assert.deepEqual(loads, { 'A.pdf': 1, 'B.pdf': 1 }, 'a PDF was downloaded again');

    // A changed file is loaded again (not shown stale).
    await open('Note.md');
    await fs.writeFile(path.join(vault, 'A.pdf'), pdf(3, 'Changed'));
    await p.waitForTimeout(1200); // the server's file watcher tells the page
    await open('A.pdf');
    await p.locator('#file-view .page[data-page-number="1"]').waitFor({ timeout: 15000 });
    const pages = await p.evaluate(() => ({ mark: document.querySelector('#file-view .pdf-scroll')?.dataset.mark, n: document.querySelectorAll('#file-view .page').length }));
    assert.notEqual(pages.mark, 'A', 'a changed PDF was shown from memory');
    assert.equal(pages.n, 3);
    console.log('PASS a PDF stays loaded when you leave it and comes back where it was; a changed PDF loads again');
  } finally { await b.close(); }
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
