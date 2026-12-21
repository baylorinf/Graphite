'use strict';
// Review progress moves from .obsidian/myobsidian/ (the app's old name) to .obsidian/graphite/ when a vault
// opens; the old folder goes. If both files exist, the newer one is kept and the other saved alongside.
//   node test/move-old-vault-folder.cjs
require('./isolate.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
(async () => {
  const vault = await fs.mkdtemp(path.join(os.tmpdir(), 'graphite-oldname-'));
  const oldF = path.join(vault, '.obsidian/myobsidian/review.json'), newF = path.join(vault, '.obsidian/graphite/review.json');
  await fs.mkdir(path.dirname(oldF), { recursive: true });
  await fs.writeFile(oldF, '{"version":1,"cards":{"a":1}}');
  const server = require('../server.js');
  const port = await server.start({ vault });
  assert.equal(await fs.readFile(newF, 'utf8'), '{"version":1,"cards":{"a":1}}');
  await assert.rejects(fs.stat(path.dirname(oldF)));
  const res = await fetch(`http://127.0.0.1:${port}/api/file?path=${encodeURIComponent('.obsidian/graphite/review.json')}`, { headers: { 'X-Vault': '1' } });
  assert.match((await res.json()).content, /"a":1/);
  console.log('PASS review progress moved to .obsidian/graphite; old folder removed');
  process.exit(0);
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
