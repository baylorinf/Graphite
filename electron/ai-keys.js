// AI API keys on the desktop: encrypted with the operating system's key store (Windows DPAPI, macOS Keychain) in
// <userData>/ai-keys.bin. They used to be plain text in config.json, where any program or AI assistant that read
// Graphite's settings also got the keys. The page holds them in memory only (public/ai.js).
const fsp = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const ENTRY = 'mo:ai';
const clean = keys => Object.fromEntries(Object.entries(keys && typeof keys === 'object' ? keys : {})
  .filter(([, v]) => typeof v === 'string' && v));

// Split the page's saved AI settings into the keys and everything else. Older versions had one Anthropic key
// ("key") and one DeepSeek key ("deepseekKey").
function splitSettings(json) {
  let s;
  try { s = JSON.parse(json); } catch { return null; }
  if (!s || typeof s !== 'object' || !('keys' in s || 'key' in s || 'deepseekKey' in s)) return null;
  const { keys, key, deepseekKey, ...rest } = s;
  return { keys: clean({ anthropic: key, deepseek: deepseekKey, ...clean(keys) }), rest: JSON.stringify(rest) };
}

function createAiKeys({ file, safeStorage }) {
  let keys = {}, secure = false, queue = Promise.resolve();
  const read = async () => clean(JSON.parse((await safeStorage.decryptStringAsync(await fsp.readFile(file))).result));
  async function write(next) {
    if (!Object.keys(next).length) { await fsp.rm(file, { force: true }); return; }
    const bytes = await safeStorage.encryptStringAsync(JSON.stringify(next));
    const tmp = file + '.' + randomUUID() + '.tmp';
    await fsp.mkdir(path.dirname(file), { recursive: true });
    try { await fsp.writeFile(tmp, bytes, { flag: 'wx', mode: 0o600 }); await fsp.rename(tmp, file); }
    finally { await fsp.rm(tmp, { force: true }); }
  }
  function save(next) {
    keys = clean(next);
    const mine = keys, done = queue.then(() => write(mine));
    queue = done.catch(() => {});
    return done;
  }
  return {
    // Load the saved keys and move plain-text ones out of `storage` (the page settings in config.json). Returns
    // true when `storage` changed and must be saved. The plain copy goes only after the encrypted one reads back.
    async open(storage) {
      secure = false;
      if (!await safeStorage.isAsyncEncryptionAvailable() ||
          (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')) return false;
      try { keys = await read(); }
      catch (e) { keys = {}; if (e.code !== 'ENOENT') console.warn('The saved API keys could not be unlocked.'); }
      const old = splitSettings(storage?.[ENTRY]);
      if (old && Object.keys(old.keys).length) {
        const next = { ...keys, ...old.keys };
        await save(next);
        const back = await read();
        if (Object.keys(next).some(k => back[k] !== next[k])) throw new Error('The encrypted API keys did not read back.');
      }
      secure = true;
      if (!old) return false;
      storage[ENTRY] = old.rest;
      return true;
    },
    // null: no system encryption here, so the page keeps using its own settings.
    load: () => (secure ? { ...keys } : null),
    save: next => (secure ? save(next) : Promise.reject(new Error('System encryption is unavailable.'))),
    flush: () => queue,
  };
}

module.exports = { createAiKeys, splitSettings };
