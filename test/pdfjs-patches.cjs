// The PDF.js viewer fixes in pdfjs-patches.js all apply to the installed pdfjs-dist, the result is a valid module,
// and the server sends the patched file.
//   node test/pdfjs-patches.cjs
require('./isolate.cjs');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { patchPdfViewer, PATCH_NAMES } = require('../pdfjs-patches.js');

(async () => {
  const file = require.resolve('pdfjs-dist/web/pdf_viewer.mjs');
  const original = fs.readFileSync(file, 'utf8');
  const r = patchPdfViewer(original);
  assert.deepEqual(r.skipped, [], 'every patch applies to pdfjs-dist ' + require('pdfjs-dist/package.json').version);
  assert.deepEqual(r.applied, PATCH_NAMES);
  // The selection listener no longer moves the end marker when it is already in place.
  assert.match(r.code, /textLayer\.lastChild === end && !end\.style\.width/);
  // Text spans of a dropped text layer are let go.
  assert.match(r.code, /this\.highlighter\?\.setTextMapping\(null, null\);/);
  // The accessibility order is worked out only when asked for.
  assert.doesNotMatch(r.code, /this\.#textChildren\.sort\(TextAccessibilityManager\.#compareElementPositions\);\n    if \(this\.#textNodes/);
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pdfjs-patch-')), 'pdf_viewer.mjs');
  fs.writeFileSync(tmp, r.code);
  execFileSync(process.execPath, ['--check', tmp]);
  // Unknown text (another PDF.js version) leaves the file as it was.
  const other = patchPdfViewer('export const x = 1;\n');
  assert.equal(other.code, 'export const x = 1;\n');
  assert.deepEqual(other.applied, []);

  const vault = fs.mkdtempSync(path.join(os.tmpdir(), 'pdfjs-patch-vault-'));
  const port = await require('../server.js').start({ vault, port: 0 });
  const res = await fetch(`http://127.0.0.1:${port}/lib/pdfjs/web/pdf_viewer.mjs`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /javascript/);
  assert.equal(await res.text(), r.code);
  const css = await fetch(`http://127.0.0.1:${port}/lib/pdfjs/web/pdf_viewer.css`);
  assert.equal(css.status, 200);
  console.log('pdfjs-patches: ok (' + r.applied.join(', ') + ')');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
