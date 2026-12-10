'use strict';
// The web version's Canvas sign-in: a pasted access token, checked with Canvas, kept encrypted, used to read courses.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createCanvasService } = require('../canvas-service');
const { createCanvasStore } = require('../cloud/canvas-store');

const GOOD = '7~' + 'a'.repeat(60);
function fakeCanvas(seen = []) {
  return async (url, options = {}) => {
    const u = new URL(String(url)), auth = options.headers?.Authorization || options.headers?.authorization || '';
    seen.push(u.pathname);
    const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
    if (auth !== 'Bearer ' + GOOD) return json({ errors: [{ message: 'Invalid access token.' }] }, 401);
    if (u.pathname === '/api/v1/users/self') return json({ id: 42, name: '测试同学' });
    if (u.pathname === '/api/v1/courses') return json([{ id: 7, name: '线性代数', course_code: 'MATH1205' }]);
    if (/^\/api\/v1\/courses\/7\//.test(u.pathname)) return json([]);
    return json({}, 404);
  };
}
function setup(fetch, storage) {
  const vault = fs.mkdtempSync(path.join(os.tmpdir(), 'graphite-canvas-token-'));
  return createCanvasService({ vault, storage, fetch, tokenLogin: true, migrate: false });
}

test('token sign-in is offered only where it is turned on', async () => {
  const web = setup(fakeCanvas());
  assert.equal((await web.handle('GET', 'status')).tokenSupported, true);
  const vault = fs.mkdtempSync(path.join(os.tmpdir(), 'graphite-canvas-token-'));
  const plain = createCanvasService({ vault, fetch: fakeCanvas(), migrate: false });
  assert.equal((await plain.handle('GET', 'status')).tokenSupported, false);
  await assert.rejects(plain.handle('POST', 'token-connect', { token: GOOD }), e => e.status === 404);
});

test('a good token connects as its owner, reads courses, and cannot submit', async () => {
  const seen = [], svc = setup(fakeCanvas(seen));
  const v = await svc.handle('POST', 'token-connect', { token: GOOD });
  assert.equal(v.connected, true);
  assert.equal(v.authMode, 'token');
  assert.equal(v.user, '测试同学');
  assert.equal(v.canSubmit, false);
  const synced = await svc.handle('POST', 'sync');
  assert.deepEqual(synced.snapshot.courses.map(c => c.name), ['线性代数']);
  assert.ok(seen.includes('/api/v1/courses'));
});

test('a wrong or malformed token is refused with a clear message and nothing is kept', async () => {
  const svc = setup(fakeCanvas());
  await assert.rejects(svc.handle('POST', 'token-connect', { token: 'not a token' }), e => e.status === 400);
  await assert.rejects(svc.handle('POST', 'token-connect', { token: '7~' + 'b'.repeat(60) }), e => e.status === 401 && /令牌/.test(e.message));
  assert.equal((await svc.handle('GET', 'status')).connected, false);
});

test('the token is stored encrypted, survives a restart, and disconnect forgets it without revoking it', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'graphite-canvas-store-'));
  const file = path.join(dir, 'canvas.enc'), key = crypto.randomBytes(32).toString('hex');
  const seen = [];
  const first = setup(fakeCanvas(seen), createCanvasStore(file, key));
  await first.handle('POST', 'token-connect', { token: GOOD });
  const raw = fs.readFileSync(file);
  assert.ok(!raw.includes(Buffer.from(GOOD)), 'token must not be stored in clear text');
  assert.ok(!raw.includes(Buffer.from('测试同学')));
  // Another account's key can't read it.
  assert.deepEqual(await createCanvasStore(file, crypto.randomBytes(32).toString('hex')).load(), {});
  const again = setup(fakeCanvas(seen), createCanvasStore(file, key));
  assert.equal((await again.handle('GET', 'status')).connected, true);
  const before = seen.length;
  const off = await again.handle('POST', 'disconnect');
  assert.equal(off.connected, false);
  assert.ok(!seen.slice(before).includes('/login/oauth2/token'), 'a pasted token is not revoked at Canvas');
  assert.equal((await setup(fakeCanvas(), createCanvasStore(file, key)).handle('GET', 'status')).connected, false);
});

test('on the desktop the token is a second way in: it replaces a school-window session for the same student', async () => {
  const vault = fs.mkdtempSync(path.join(os.tmpdir(), 'graphite-canvas-token-'));
  let state = { portalSyncEnabled: true, webVerified: true, user: '测试同学', snapshot: { courses: [], webIdentity: '42' } };
  const storage = { async load() { return state; }, async save(next) { state = next; } };
  const desktop = { openWebLogin() {}, async clearSession() {}, clearLastDownload() {} };
  const svc = createCanvasService({ vault, storage, desktop, fetch: fakeCanvas(), tokenLogin: true, migrate: false, autoPullMs: 0 });
  const before = await svc.handle('GET', 'status');
  assert.equal(before.portalSupported, true);
  assert.equal(before.tokenSupported, true);
  const v = await svc.handle('POST', 'token-connect', { token: GOOD });
  assert.equal(v.connected, true);
  assert.equal(v.authMode, 'token');
  assert.equal(v.portalSyncEnabled, false);
  assert.equal(state.auth.manual, true);
});
