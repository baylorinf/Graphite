'use strict';
// "导入到桌面版" end to end: a real web gateway (cloud/cloud.js), a guest's notes, an import link, and the desktop's
// importer copying them into a vault that already has some of them.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { importFromWeb, parseLink } = require('../web-import');

const PORT = 3600 + Math.floor(Math.random() * 300);
const BASE = `http://127.0.0.1:${PORT}`;
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'graphite-web-import-data-'));
let gateway, cookie = '';

async function call(method, route, body, headers = {}) {
  const res = await fetch(BASE + route, { method, redirect: 'manual', headers: { Cookie: cookie, ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: body == null ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
  const set = res.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
  return res;
}
before(async () => {
  gateway = spawn(process.execPath, [path.join(__dirname, '..', 'cloud', 'cloud.js')], {
    env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', GRAPHITE_DATA: DATA, GRAPHITE_AI_KEY: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((ok, bad) => { gateway.stdout.on('data', d => { if (/Graphite web:/.test(String(d))) ok(); }); gateway.on('exit', c => bad(new Error('gateway exited ' + c))); setTimeout(() => bad(new Error('gateway did not start')), 20000); });
  assert.equal((await call('POST', '/cloud/guest')).status, 200);
  assert.equal((await call('GET', '/api/list', null, { 'X-Vault': '1' })).status, 200); // starts this guest's Graphite
  const put = (p, text) => call('POST', '/api/file?path=' + encodeURIComponent(p), text, { 'X-Vault': '1', 'Content-Type': 'text/plain' });
  assert.equal((await put('网页新笔记.md', '# 在网页版写的')).status, 200);
});
after(() => { gateway?.kill(); });

test('only a signed-in account can make a link, and a made-up link opens nothing', async () => {
  const anon = await fetch(BASE + '/cloud/export-link', { method: 'POST' });
  assert.equal(anon.status, 401);
  assert.equal((await fetch(BASE + '/cloud/export/' + 'x'.repeat(24) + '/list')).status, 404);
  assert.throws(() => parseLink('http://example.com/notes'), /导入链接/);
});

test('the link lists and serves this vault only, never hidden files or paths outside it', async () => {
  const { link } = await (await call('POST', '/cloud/export-link')).json();
  const list = await (await fetch(link + '/list')).json();
  const paths = list.files.map(f => f.path);
  assert.ok(paths.includes('网页新笔记.md'));
  assert.ok(!paths.some(p => p.split('/').some(s => s.startsWith('.'))));
  for (const bad of ['../users.json', '.obsidian/app.json', '..%2Fusers.json', '/etc/passwd'])
    assert.notEqual((await fetch(link + '/file?path=' + bad)).status, 200, bad);
});

test('importing adds new notes, skips identical ones and keeps a differing one beside the local copy', async () => {
  const vault = fs.mkdtempSync(path.join(os.tmpdir(), 'graphite-web-import-vault-'));
  fs.writeFileSync(path.join(vault, '期末复习计划.md'), '# 我电脑上的计划');
  const { link } = await (await call('POST', '/cloud/export-link')).json();
  const write = async (abs, buf) => { fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, buf); };
  const r = await importFromWeb({ vault, link, write });
  assert.equal(r.failed.length, 0, JSON.stringify(r.failed));
  assert.ok(r.added.includes('网页新笔记.md'));
  assert.equal(fs.readFileSync(path.join(vault, '网页新笔记.md'), 'utf8'), '# 在网页版写的');
  assert.equal(fs.readFileSync(path.join(vault, '期末复习计划.md'), 'utf8'), '# 我电脑上的计划', 'the local file is never overwritten');
  assert.deepEqual(r.beside, ['期末复习计划 (网页版).md']);
  assert.ok(r.added.some(p => p.endsWith('.pdf')), 'binary files come across too');
  // Importing again changes nothing.
  const again = await importFromWeb({ vault, link, write });
  assert.equal(again.added.length + again.beside.length, 0);
  assert.equal(again.same, again.total);
});
