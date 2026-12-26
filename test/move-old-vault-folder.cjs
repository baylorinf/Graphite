'use strict';
// Graphite's vault data moves from .obsidian/ to .graphite/ when a vault opens (vault-folder.js).
//   node test/move-old-vault-folder.cjs
require('./isolate.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { moveOldFolder, movePullCache } = require('../vault-folder.js');
const hash = s => createHash('sha256').update(s).digest('hex');
const gone = p => assert.rejects(fs.stat(p), { code: 'ENOENT' });
async function make(files) {
  const vault = await fs.mkdtemp(path.join(os.tmpdir(), 'graphite-oldname-'));
  for (const [f, s] of Object.entries(files)) { await fs.mkdir(path.dirname(path.join(vault, f)), { recursive: true }); await fs.writeFile(path.join(vault, f), s); }
  return { vault, read: f => fs.readFile(path.join(vault, f), 'utf8'), at: f => path.join(vault, f) };
}
(async () => {
  // 1. A vault only Graphite used: everything moves, links follow, a second run does nothing.
  const note = '![](.obsidian/graphite/clips/a.png) and [x](../.obsidian/graphite/canvas/C/l.pdf); an ordinary .obsidian mention';
  const a = await make({
    '.obsidian/myobsidian/review.json': '{"old":1}', '.obsidian/graphite/clips/a.png': 'png', '.obsidian/graphite/canvas/C/l.pdf': 'pdf',
    '.obsidian/community-plugins.json': '["claude-chat"]', '.obsidian/plugins/claude-chat/data.json': '{"p":".obsidian/graphite/clips/a.png"}',
    'Course/n.md': note,
  });
  assert.equal((await moveOldFolder(a.vault)).kept, false);
  await gone(a.at('.obsidian'));
  assert.equal(await a.read('.graphite/review.json'), '{"old":1}');
  assert.equal(await a.read('.graphite/canvas/C/l.pdf'), 'pdf');
  assert.equal(await a.read('.graphite/plugins/claude-chat/data.json'), '{"p":".graphite/clips/a.png"}');
  const next = '![](.graphite/clips/a.png) and [x](../.graphite/canvas/C/l.pdf); an ordinary .obsidian mention';
  assert.equal(await a.read('Course/n.md'), next);
  assert.equal(await moveOldFolder(a.vault), null);
  const cache = movePullCache({ files: { 1: { path: '.obsidian/graphite/canvas/C/l.pdf', size: 3 } }, mirrored: { 1: 'Course/l.pdf' }, notes: { n: { path: 'Course/n.md', digest: hash(note) }, m: { path: 'Course/m.md', digest: 'mine' } } }, a.vault);
  assert.deepEqual(cache, { files: { 1: { path: '.graphite/canvas/C/l.pdf', size: 3 } }, mirrored: { 1: 'Course/l.pdf' }, notes: { n: { path: 'Course/n.md', digest: hash(next) }, m: { path: 'Course/m.md', digest: 'mine' } } });

  // 2. Both places have a file: the newer one is used, the other is kept.
  const b = await make({ '.obsidian/graphite/review.json': 'old', '.graphite/review.json': 'new' });
  await fs.utimes(b.at('.obsidian/graphite/review.json'), 1, 1);
  await moveOldFolder(b.vault);
  assert.equal(await b.read('.graphite/review.json'), 'new');
  assert.equal(await b.read('.graphite/review.from-obsidian.json'), 'old');

  // 3. A vault the Obsidian app uses keeps its settings and plugins; Graphite's data leaves.
  const c = await make({ '.obsidian/app.json': '{}', '.obsidian/community-plugins.json': '["other"]', '.obsidian/plugins/other/main.js': '1', '.obsidian/graphite/review.json': 'r' });
  assert.equal((await moveOldFolder(c.vault)).kept, true);
  assert.equal(await c.read('.obsidian/plugins/other/main.js'), '1');
  assert.equal(await c.read('.graphite/plugins/other/main.js'), '1');
  assert.equal(await c.read('.graphite/review.json'), 'r');
  await gone(c.at('.obsidian/graphite'));
  assert.equal(await moveOldFolder(c.vault), null);

  // 4. Through the server, on opening the vault.
  const d = await make({ '.obsidian/graphite/review.json': '{"version":1,"cards":{"a":1}}' });
  const port = await require('../server.js').start({ vault: d.vault });
  const res = await fetch(`http://127.0.0.1:${port}/api/file?path=${encodeURIComponent('.graphite/review.json')}`, { headers: { 'X-Vault': '1' } });
  assert.match((await res.json()).content, /"a":1/);
  await gone(d.at('.obsidian'));
  for (const v of [a, b, c, d]) await fs.rm(v.vault, { recursive: true, force: true }).catch(() => {});
  console.log('PASS vault data moved from .obsidian to .graphite');
  process.exit(0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
