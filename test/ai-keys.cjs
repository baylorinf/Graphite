// API keys in the desktop app: plain-text keys from older versions move into the encrypted file, the page still
// gets them, a changed key survives a restart, and no file of the profile contains a key.
//   node test/ai-keys.cjs      (GRAPHITE_TEST_EXE=<Graphite.exe> tests a packaged build)
require('./isolate.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { createAiKeys, splitSettings } = require('../electron/ai-keys');
const repo = path.join(__dirname, '..'), temp = process.env.GRAPHITE_TEST_ISOLATED;
const OLD = 'sk-test-old-plain-0123456789', GEM = 'AIza-test-gemini-0123456789', NEW = 'sk-test-new-typed-9876543210';

async function filesWith(dir, texts) {
  const hits = [];
  for (const e of await fs.readdir(dir, { recursive: true, withFileTypes: true })) {
    if (!e.isFile()) continue;
    const p = path.join(e.parentPath, e.name), b = await fs.readFile(p).catch(() => null);
    if (b && texts.some(x => b.includes(x) || b.includes(Buffer.from(x, 'utf16le')))) hits.push(path.relative(dir, p));
  }
  return hits;
}
function launch(profile, vault, script) {
  const exe = process.env.GRAPHITE_TEST_EXE, env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  return new Promise((resolve, reject) => execFile(exe || require('electron'), [...(exe ? [] : [repo]), '--selftest', '--selftest-hidden',
    '--disable-gpu', '--user-data-dir=' + profile, '--vault=' + vault, '--update-folder=' + temp, '--update-repo=disabled',
    '--selftest-eval=' + script], { env, timeout: 60000, windowsHide: true }, (e, out, err) => {
    const line = out.split(/\r?\n/).find(l => l.startsWith('SELFTEST '));
    if (!line) return reject(new Error('no self-test result: ' + (e?.message || '') + err.slice(-1000)));
    resolve(JSON.parse(line.slice(9)));
  }));
}

(async () => {
  // Older single-key fields, and a failing encryption: the only copy of the keys must stay.
  assert.deepEqual(splitSettings(JSON.stringify({ key: 'a', deepseekKey: 'b', keys: { deepseek: 'c' }, use: {} })), { keys: { anthropic: 'a', deepseek: 'c' }, rest: '{"use":{}}' });
  const storage = { 'mo:ai': JSON.stringify({ keys: { deepseek: OLD } }) }, before = storage['mo:ai'];
  const off = createAiKeys({ file: path.join(temp, 'off.bin'), safeStorage: { isAsyncEncryptionAvailable: async () => false } });
  assert.equal(await off.open(storage), false); assert.equal(off.load(), null);
  const broken = createAiKeys({ file: path.join(temp, 'broken.bin'), safeStorage: { isAsyncEncryptionAvailable: async () => true, getSelectedStorageBackend: () => 'x', encryptStringAsync: async () => { throw new Error('locked'); } } });
  await assert.rejects(broken.open(storage), /locked/); assert.equal(broken.load(), null);
  assert.equal(storage['mo:ai'], before);
  console.log('PASS keys stay when encryption is unavailable or fails');

  const profile = await fs.mkdtemp(path.join(temp, 'keys-profile-')), vault = await fs.mkdtemp(path.join(temp, 'keys-vault-'));
  await fs.writeFile(path.join(vault, 'Welcome.md'), 'Welcome');
  await fs.mkdir(path.join(profile, 'Local Storage/leveldb'), { recursive: true });
  await fs.writeFile(path.join(profile, 'Local Storage/leveldb/000005.ldb'), OLD);
  await fs.writeFile(path.join(profile, 'config.json'), JSON.stringify({ lang: 'en', storage: { 'mo:lang': '"en"', 'mo:ai': JSON.stringify({ keys: { deepseek: OLD, gemini: GEM }, models: { deepseek: 'deepseek-flash' } }) } }));

  const a = await launch(profile, vault, `import('/ai.js').then(AI => { const r = [AI.keyOf('deepseek'), AI.keyOf('gemini'), AI.modelOf('deepseek')]; AI.setKey('deepseek', '${NEW}'); return [...r, AI.keyOf('deepseek'), localStorage.getItem('mo:ai')]; })`);
  assert.deepEqual(a.eval.slice(0, 4), [OLD, GEM, 'deepseek-flash', NEW]);
  assert.ok(!('keys' in JSON.parse(a.eval[4])));
  assert.deepEqual(await filesWith(profile, [OLD, GEM, NEW]), []);
  console.log('PASS plain-text keys are moved; no file contains a key');

  const b = await launch(profile, vault, `import('/ai.js').then(AI => { const r = [AI.keyOf('deepseek'), AI.keyOf('gemini'), AI.modelOf('deepseek')]; AI.setKey('deepseek', ''); return r; })`);
  assert.deepEqual(b.eval, [NEW, GEM, 'deepseek-flash']);
  const c = await launch(profile, vault, `import('/ai.js').then(AI => [AI.keyOf('deepseek'), AI.keyOf('gemini')])`);
  assert.deepEqual(c.eval, ['', GEM]);
  assert.deepEqual(await filesWith(profile, [OLD, GEM, NEW]), []);
  console.log('PASS changed and removed keys survive a restart');
})().catch(e => { console.error(e); process.exitCode = 1; });
