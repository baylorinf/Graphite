'use strict';
// Where an account's Canvas state (its access token, course list, what was pulled) is kept on the server: one file
// in the account's own home folder, outside the vault, encrypted with a key only this account's process gets
// (cloud.js derives it from the server's secret). Deleting the account deletes the home folder, token and all.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');

function createCanvasStore(file, keyHex) {
  const key = Buffer.from(String(keyHex || ''), 'hex');
  if (key.length !== 32) throw new Error('Canvas storage needs a 32-byte key');
  return {
    async load() {
      let raw;
      try { raw = await fsp.readFile(file); } catch { return {}; }
      try {
        const iv = raw.subarray(0, 12), tag = raw.subarray(12, 28), body = raw.subarray(28);
        const d = crypto.createDecipheriv('aes-256-gcm', key, iv);
        d.setAuthTag(tag);
        return JSON.parse(Buffer.concat([d.update(body), d.final()]).toString('utf8'));
      } catch { return {}; } // unreadable (another key, cut off): start over rather than fail
    },
    async save(state) {
      const iv = crypto.randomBytes(12);
      const c = crypto.createCipheriv('aes-256-gcm', key, iv);
      const body = Buffer.concat([c.update(JSON.stringify(state || {}), 'utf8'), c.final()]);
      await fsp.mkdir(path.dirname(file), { recursive: true });
      const tmp = file + '.' + crypto.randomBytes(6).toString('hex') + '.tmp';
      await fsp.writeFile(tmp, Buffer.concat([iv, c.getAuthTag(), body]), { mode: 0o600 });
      await fsp.rename(tmp, file);
    },
  };
}
module.exports = { createCanvasStore };
