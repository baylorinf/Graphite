#!/usr/bin/env node
'use strict';
/* Graphite on the web: accounts in front of the ordinary Graphite server.

   Everyone signs in first: with a Graphite account (name + password), with jAccount (when this server has a
   jAccount client), or as a guest with a copy of the sample notes. Each account gets its own vault folder and
   its own Graphite process (cloud/worker.js, started on first use and stopped when idle); this server checks
   the sign-in cookie and passes the request through. The vault processes run in web mode (GRAPHITE_CLOUD=1),
   which turns off everything that would reach this machine's own files or programs.

   AI: visitors may use their own API key (Settings → AI, as in the app). Without one they use the server's
   model (GRAPHITE_AI_PROVIDER / _KEY / _MODEL / _BASE_URL): the page sends the placeholder key "cloud" and
   this server puts the real key in, so the key never reaches a browser.

   Run:  node cloud/cloud.js        Settings come from the environment, or from cloud/cloud.env (KEY=value lines). */
const http = require('http');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { fork } = require('child_process');

const ROOT = path.join(__dirname, '..');
for (const line of (() => { try { return fs.readFileSync(path.join(__dirname, 'cloud.env'), 'utf8').split(/\r?\n/); } catch { return []; } })()) {
  const m = /^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
  if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
}
const env = process.env;
const PORT = Number(env.PORT) || 80;
const HOST = env.HOST || '0.0.0.0';
const DATA = path.resolve(env.GRAPHITE_DATA || path.join(ROOT, 'cloud-data'));
const SAMPLE = path.resolve(env.GRAPHITE_SAMPLE_VAULT || path.join(__dirname, 'sample-vault'));
const IDLE_MS = (Number(env.GRAPHITE_IDLE_MINUTES) || 20) * 60e3;
const MAX_WORKERS = Number(env.GRAPHITE_MAX_WORKERS) || 30;
const GUEST_DAYS = Number(env.GRAPHITE_GUEST_DAYS) || 2;
const SESSION_DAYS = 30;
const VAULT_LIMIT = (Number(env.GRAPHITE_VAULT_MB) || 300) * 1024 * 1024;
const AI = { provider: env.GRAPHITE_AI_PROVIDER || '', key: env.GRAPHITE_AI_KEY || '', model: env.GRAPHITE_AI_MODEL || '', baseUrl: env.GRAPHITE_AI_BASE_URL || '' };
// The server's own AI is a fallback for visitors without a key of their own. Two caps keep one person (or a crowd of
// guests) from using up the whole key: this many fallback AI requests a day per account, and this many for the whole
// site (either can be 0 = no cap). Counted when a request is accepted, per account and per day.
const AI_DAILY_LIMIT = Math.max(0, Math.floor(Number(env.GRAPHITE_AI_DAILY_LIMIT) || 0));
const AI_GLOBAL_DAILY_LIMIT = Math.max(0, Math.floor(Number(env.GRAPHITE_AI_GLOBAL_DAILY_LIMIT) || 0));
const JA = { id: env.JACCOUNT_CLIENT_ID || '', secret: env.JACCOUNT_CLIENT_SECRET || '', redirect: env.JACCOUNT_REDIRECT_URI || '' };
const jaccountOn = () => !!(JA.id && JA.secret && JA.redirect);
const SECURE = env.GRAPHITE_HTTPS === '1';

/* ---------- accounts and sessions (two JSON files) ---------- */
const USERS = path.join(DATA, 'users.json'), SESSIONS = path.join(DATA, 'sessions.json');
const AIUSAGE = path.join(DATA, 'ai-usage.json');
let users = {}, sessions = {}, aiUsage = {};
const load = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return {}; throw e; } };
let saving = Promise.resolve();
function persist() {
  saving = saving.then(async () => {
    for (const [f, v] of [[USERS, users], [SESSIONS, sessions], [AIUSAGE, aiUsage]]) {
      const tmp = f + '.' + process.pid + '.tmp';
      await fsp.writeFile(tmp, JSON.stringify(v, null, 1), { mode: 0o600 });
      await fsp.rename(tmp, f);
    }
  }).catch(e => console.error('save failed:', e));
  return saving;
}
const vaultOf = uid => path.join(DATA, 'vaults', uid);
const homeOf = uid => path.join(DATA, 'homes', uid);
// The server's own secret (made once, kept in the data folder). Each account's process gets only a key derived
// from it for that account, to encrypt its saved Canvas token.
let SECRET;
function canvasKey(uid) {
  if (!SECRET) {
    const f = path.join(DATA, 'secret.key');
    try { SECRET = fs.readFileSync(f); } catch {
      fs.mkdirSync(DATA, { recursive: true });
      SECRET = crypto.randomBytes(32);
      fs.writeFileSync(f, SECRET, { mode: 0o600, flag: 'wx' });
    }
  }
  return crypto.createHmac('sha256', SECRET).update('canvas:' + uid).digest('hex');
}
const newId = (n = 18) => crypto.randomBytes(n).toString('base64url');
const nameKey = n => String(n || '').trim().toLowerCase();
const findByName = n => Object.values(users).find(u => u.username && nameKey(u.username) === nameKey(n));
const findByJaccount = j => Object.values(users).find(u => u.jaccount && u.jaccount.account === j);

function hashPassword(pw, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, hash: crypto.scryptSync(String(pw), salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex') };
}
function passwordOk(u, pw) {
  if (!u || !u.pass) { hashPassword(pw); return false; } // same time either way
  const { hash } = hashPassword(pw, u.pass.salt);
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(u.pass.hash, 'hex'));
}

async function createUser(fields) {
  const uid = newId(9);
  const u = { id: uid, created: Date.now(), seen: Date.now(), ...fields };
  await fsp.mkdir(homeOf(uid), { recursive: true });
  await fsp.cp(SAMPLE, vaultOf(uid), { recursive: true, errorOnExist: false });
  users[uid] = u;
  await persist();
  return u;
}

function cookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) { const i = part.indexOf('='); if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); }
  return out;
}
const SID = 'graphite_sid';
function sessionUser(req) {
  const sid = cookies(req)[SID];
  const s = sid && Object.hasOwn(sessions, sid) ? sessions[sid] : null;
  if (!s || s.exp < Date.now() || !users[s.uid]) return null;
  return users[s.uid];
}
async function startSession(res, u) {
  const sid = newId(32);
  sessions[sid] = { uid: u.id, exp: Date.now() + SESSION_DAYS * 864e5 };
  u.seen = Date.now();
  await persist();
  res.setHeader('Set-Cookie', `${SID}=${sid}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${SECURE ? '; Secure' : ''}`);
}
async function endSession(req, res) {
  const sid = cookies(req)[SID];
  if (sid && Object.hasOwn(sessions, sid)) { delete sessions[sid]; await persist(); }
  res.setHeader('Set-Cookie', `${SID}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

/* ---------- one Graphite process per signed-in account ---------- */
const workers = new Map(); // uid -> { child, port, ready, last }
function worker(uid) {
  let w = workers.get(uid);
  if (w) { w.last = Date.now(); return w.ready; }
  if (workers.size >= MAX_WORKERS) {
    const oldest = [...workers.entries()].sort((a, b) => a[1].last - b[1].last)[0];
    if (oldest) stopWorker(oldest[0]);
  }
  const child = fork(path.join(__dirname, 'worker.js'), [vaultOf(uid)], {
    cwd: ROOT, stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    // A short environment: none of this server's settings (the AI key, jAccount secret) reach a vault process.
    // Windows (for trying it locally) can't start a program without its system folders.
    env: { PATH: env.PATH, HOME: homeOf(uid), USERPROFILE: homeOf(uid), LANG: env.LANG || 'C.UTF-8', NODE_ENV: 'production', GRAPHITE_CLOUD: '1', GRAPHITE_CANVAS_KEY: canvasKey(uid),
      ...(process.platform === 'win32' ? { SystemRoot: env.SystemRoot, windir: env.windir, TEMP: env.TEMP, TMP: env.TMP, ComSpec: env.ComSpec } : {}) },
  });
  w = { child, port: 0, last: Date.now() };
  w.ready = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Graphite did not start in time')), 30000);
    child.once('message', m => { clearTimeout(t); w.port = m.port; resolve(w); });
    child.once('exit', code => { clearTimeout(t); workers.delete(uid); reject(new Error('Graphite stopped (' + code + ')')); });
  });
  w.ready.catch(() => {});
  workers.set(uid, w);
  return w.ready;
}
function stopWorker(uid) { const w = workers.get(uid); if (w) { workers.delete(uid); w.child.kill(); } }
setInterval(async () => {
  const now = Date.now();
  for (const [uid, w] of workers) if (now - w.last > IDLE_MS && !w.streams) stopWorker(uid);
  // Guests and their notes go after GUEST_DAYS without a visit; sessions after they expire.
  let changed = false;
  for (const [sid, s] of Object.entries(sessions)) if (s.exp < now || !users[s.uid]) { delete sessions[sid]; changed = true; }
  for (const u of Object.values(users)) if (u.guest && now - u.seen > GUEST_DAYS * 864e5) {
    stopWorker(u.id); delete users[u.id]; changed = true;
    await fsp.rm(vaultOf(u.id), { recursive: true, force: true }); await fsp.rm(homeOf(u.id), { recursive: true, force: true });
  }
  if (changed) await persist();
}, 60e3).unref();

async function vaultSize(dir) {
  let total = 0;
  for (const e of await fsp.readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) total += await vaultSize(p); else if (e.isFile()) total += (await fsp.stat(p).catch(() => ({ size: 0 }))).size;
  }
  return total;
}
const sizeCache = new Map(); // uid -> { at, bytes }
async function overQuota(uid) {
  const c = sizeCache.get(uid);
  if (c && Date.now() - c.at < 60e3) return c.bytes > VAULT_LIMIT;
  const bytes = await vaultSize(vaultOf(uid));
  sizeCache.set(uid, { at: Date.now(), bytes });
  return bytes > VAULT_LIMIT;
}

/* ---------- pass a request through to the account's Graphite ---------- */
const AI_ROUTES = /^\/api\/(ai|agent|code-assistant)(\?|$)/;
const serverAi = () => (AI.key || (AI.provider === 'custom' && AI.baseUrl) ? { provider: AI.provider, model: AI.model, baseUrl: AI.baseUrl } : null);
// The page learns who is signed in before the app starts (client.js reads it synchronously).
const clientTag = u => `<script>window.GRAPHITE_CLOUD=${JSON.stringify({ uid: u.id, user: publicUser(u), ai: serverAi(), jaccount: jaccountOn() }).replace(/</g, '\\u003c')}</script><script src="/cloud/client.js"></script>`;
async function proxy(req, res, u) {
  // The AI fallback is settled before the account's Graphite is started: a request that is refused (wrong provider,
  // no server model, daily cap reached) should not cost a worker.
  const headers = { ...req.headers, host: 'localhost' };
  delete headers.cookie; delete headers['x-app-token'];
  delete headers['x-forwarded-for']; delete headers['x-real-ip'];
  let body = null;
  if (String(headers['x-ai-key'] || '').trim() === 'cloud') {
    // The server's key goes only to the server's own provider and address: the request names them, so it is
    // read first, and one that names any other is refused (else a page could send the key to its own server).
    delete headers['x-ai-key'];
    if (!AI_ROUTES.test(req.url) || req.method !== 'POST') return send(res, 400, { error: 'Not an AI request' });
    const chunks = []; let n = 0;
    for await (const c of req) { n += c.length; if (n > 8 * 1024 * 1024) return send(res, 413, { error: 'Too large' }); chunks.push(c); }
    body = Buffer.concat(chunks);
    let b;
    try { b = JSON.parse(body.toString('utf8') || '{}'); } catch { return send(res, 400, { error: 'Invalid request' }); }
    const base = s => String(s || '').trim().replace(/\/+$/, '');
    if (b.framework || b.provider !== AI.provider || (AI.provider === 'custom' && base(b.baseUrl) !== base(AI.baseUrl))) return send(res, 400, { error: 'The server model only answers with its own settings. Choose it again in Settings → AI.' });
    if (!AI.key && !(AI.provider === 'custom' && AI.baseUrl)) return send(res, 400, { error: '服务器没有配置共享模型，请在“设置 → AI”里填自己的 API 密钥。/ The server has no shared AI model; add your own API key in Settings → AI.' });
    if (AI_DAILY_LIMIT > 0 || AI_GLOBAL_DAILY_LIMIT > 0) {
      // Daily caps on the server's fallback model; yesterday's counters are dropped as we go.
      const today = new Date().toLocaleDateString('sv-SE'); // YYYY-MM-DD in the server's timezone
      for (const k of Object.keys(aiUsage)) if (!k.startsWith(today + ':')) delete aiUsage[k];
      const allKey = today + ':*';
      const usedAll = Number(aiUsage[allKey]) || 0;
      if (AI_GLOBAL_DAILY_LIMIT > 0 && usedAll >= AI_GLOBAL_DAILY_LIMIT) return send(res, 429, {
        error: '今天全站共享的 AI 额度用完了，可以在“设置 → AI”里填自己的 API 密钥，或明天再试。 / The site-wide shared AI is used up for today; add your own API key in Settings → AI, or try tomorrow.',
        code: 'aiQuota', scope: 'global'
      });
      const mine = today + ':' + u.id;
      const used = Number(aiUsage[mine]) || 0;
      if (AI_DAILY_LIMIT > 0 && used >= AI_DAILY_LIMIT) return send(res, 429, {
        error: `今天服务器提供的 AI 次数用完了（每个账号每天 ${AI_DAILY_LIMIT} 次），可以在“设置 → AI”里填自己的 API 密钥，或明天再试。 / The shared AI is used up for today (${AI_DAILY_LIMIT} per account per day); add your own API key in Settings → AI, or try tomorrow.`,
        code: 'aiQuota', scope: 'account', limit: AI_DAILY_LIMIT
      });
      aiUsage[mine] = used + 1;
      aiUsage[allKey] = usedAll + 1;
      await persist();
    }
    if (AI.key) headers['x-ai-key'] = AI.key;
    headers['content-length'] = String(body.length);
    delete headers['transfer-encoding'];
  }
  const w = await worker(u.id);
  w.last = Date.now();
  u.seen = Date.now();
  const writes = req.method !== 'GET' && req.method !== 'HEAD';
  if (writes && /^\/api\/(file|upload|folder|rename)\b/.test(req.url) && await overQuota(u.id)) return send(res, 413, { error: `Your notes are over ${Math.round(VAULT_LIMIT / 1048576)} MB on this server` });
  if (writes) sizeCache.delete(u.id);
  const isPage = req.method === 'GET' && /^\/(index\.html)?(\?.*)?$/.test(req.url);
  if (isPage) { delete headers['if-none-match']; delete headers['if-modified-since']; delete headers['accept-encoding']; }
  const up = http.request({ host: '127.0.0.1', port: w.port, method: req.method, path: req.url, headers }, r => {
    const out = { ...r.headers };
    if (isPage && r.statusCode === 200) {
      const chunks = [];
      r.on('data', c => chunks.push(c));
      r.on('end', () => {
        const html = Buffer.concat(chunks).toString('utf8').replace('</head>', () => clientTag(u) + '</head>');
        delete out['content-length']; delete out.etag;
        res.writeHead(200, { ...out, 'cache-control': 'no-store' });
        res.end(html);
      });
      return;
    }
    const stream = /text\/event-stream/.test(r.headers['content-type'] || '');
    if (stream) { w.streams = (w.streams || 0) + 1; r.on('close', () => { w.streams--; }); }
    res.writeHead(r.statusCode, out);
    r.pipe(res);
  });
  up.on('error', e => { if (!res.headersSent) send(res, 502, { error: 'Graphite is restarting, try again: ' + e.message }); else res.destroy(); });
  res.on('close', () => { if (!res.writableFinished) up.destroy(); });
  if (body) up.end(body); else req.pipe(up);
}

/* ---------- jAccount (OAuth 2) ---------- */
const JA_BASE = 'https://jaccount.sjtu.edu.cn/oauth2';
const oauthStates = new Map(); // state -> { at, bindTo }
async function jaccountProfile(code) {
  const r = await fetch(JA_BASE + '/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: JA.redirect, client_id: JA.id, client_secret: JA.secret }),
  });
  const tok = await r.json().catch(() => ({}));
  if (!r.ok || !tok.access_token) throw new Error('jAccount did not sign you in (' + (tok.error || r.status) + ')');
  const p = await fetch('https://api.sjtu.edu.cn/v1/me/profile?access_token=' + encodeURIComponent(tok.access_token));
  const prof = await p.json().catch(() => ({}));
  const me = prof?.entities?.[0];
  if (!me?.account) throw new Error('Could not read your jAccount profile');
  return { account: me.account, name: me.name || me.account };
}

/* ---------- pages and account routes ---------- */
function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
function redirect(res, to) { res.writeHead(302, { Location: to, 'Cache-Control': 'no-store' }); res.end(); }
async function readJson(req, limit = 16384) {
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > limit) throw Object.assign(new Error('Too large'), { status: 413 }); chunks.push(c); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { throw Object.assign(new Error('Invalid request'), { status: 400 }); }
}
const tries = new Map(); // ip -> { n, at }: slow down password guessing
function throttle(req) {
  const ip = req.socket.remoteAddress || '';
  const t = tries.get(ip) || { n: 0, at: Date.now() };
  if (Date.now() - t.at > 15 * 60e3) { t.n = 0; t.at = Date.now(); }
  t.n++; tries.set(ip, t);
  if (t.n > 30) throw Object.assign(new Error('Too many tries. Wait a few minutes.'), { status: 429 });
}
const NAME_RE = /^[\p{L}\p{N}_.-]{2,32}$/u;
const sameOrigin = req => { const o = req.headers.origin; if (!o) return true; try { return new URL(o).host === req.headers.host; } catch { return false; } };
const publicUser = u => u && { name: u.username || u.jaccount?.name || '', username: u.username || '', guest: !!u.guest, jaccount: u.jaccount ? { account: u.jaccount.account, name: u.jaccount.name } : null };

async function account(req, res, url, u) {
  const r = url.pathname.slice('/cloud/'.length), m = req.method;
  if (m === 'POST' && !sameOrigin(req)) throw Object.assign(new Error('Forbidden'), { status: 403 });
  if (r === 'login' && m === 'GET') return send(res, 200, await fsp.readFile(path.join(__dirname, 'login.html')), 'text/html; charset=utf-8');
  if (r === 'client.js' && m === 'GET') return send(res, 200, await fsp.readFile(path.join(__dirname, 'client.js')), 'text/javascript; charset=utf-8');
  if (r === 'config' && m === 'GET') return send(res, 200, { jaccount: jaccountOn(), user: publicUser(u) });
  if (r === 'me' && m === 'GET') {
    if (!u) return send(res, 401, { error: 'Not signed in' });
    return send(res, 200, { user: publicUser(u), jaccount: jaccountOn(), ai: serverAi() });
  }
  if (r === 'guest' && m === 'POST') {
    throttle(req);
    const g = await createUser({ guest: true });
    await startSession(res, g);
    return send(res, 200, { ok: true });
  }
  if ((r === 'register' || r === 'login' || r === 'claim') && m === 'POST') {
    throttle(req);
    const b = await readJson(req);
    const name = String(b.username || '').trim(), pw = String(b.password || '');
    if (r === 'login') {
      const found = findByName(name);
      if (!passwordOk(found, pw)) throw Object.assign(new Error('用户名或密码不对 / Wrong name or password'), { status: 401 });
      await startSession(res, found);
      return send(res, 200, { ok: true });
    }
    if (!NAME_RE.test(name)) throw Object.assign(new Error('用户名 2–32 个字符：字母、数字、汉字、_ . - / Name: 2–32 letters, digits, _ . -'), { status: 400 });
    if (pw.length < 8) throw Object.assign(new Error('密码至少 8 位 / Password: at least 8 characters'), { status: 400 });
    if (findByName(name)) throw Object.assign(new Error('这个用户名已被使用 / That name is taken'), { status: 409 });
    if (r === 'claim') { // a guest keeps their notes and becomes an account
      if (!u || !u.guest) throw Object.assign(new Error('Not a guest session'), { status: 400 });
      Object.assign(u, { guest: false, username: name, pass: hashPassword(pw) });
      await persist();
      return send(res, 200, { ok: true, user: publicUser(u) });
    }
    const nu = await createUser({ username: name, pass: hashPassword(pw) });
    await startSession(res, nu);
    return send(res, 200, { ok: true });
  }
  if (r === 'password' && m === 'POST') {
    if (!u || u.guest) throw Object.assign(new Error('Not signed in'), { status: 401 });
    throttle(req);
    const b = await readJson(req);
    if (u.pass && !passwordOk(u, String(b.current || ''))) throw Object.assign(new Error('当前密码不对 / Current password is wrong'), { status: 401 });
    if (String(b.password || '').length < 8) throw Object.assign(new Error('密码至少 8 位 / At least 8 characters'), { status: 400 });
    u.pass = hashPassword(String(b.password));
    if (!u.username) { const n = String(b.username || '').trim(); if (!NAME_RE.test(n) || findByName(n)) throw Object.assign(new Error('用户名不可用 / Name not available'), { status: 400 }); u.username = n; }
    await persist();
    return send(res, 200, { ok: true });
  }
  if (r === 'logout' && m === 'POST') { await endSession(req, res); return send(res, 200, { ok: true }); }
  if (r === 'jaccount/start' && m === 'GET') {
    if (!jaccountOn()) return send(res, 404, 'jAccount sign-in is not set up on this server', 'text/plain; charset=utf-8');
    const state = newId(18);
    oauthStates.set(state, { at: Date.now(), bindTo: url.searchParams.get('bind') === '1' && u && !u.guest ? u.id : null });
    for (const [k, v] of oauthStates) if (Date.now() - v.at > 10 * 60e3) oauthStates.delete(k);
    return redirect(res, JA_BASE + '/authorize?' + new URLSearchParams({ response_type: 'code', client_id: JA.id, redirect_uri: JA.redirect, scope: 'basic', state }));
  }
  if (r === 'jaccount/callback' && m === 'GET') {
    const st = oauthStates.get(url.searchParams.get('state') || '');
    oauthStates.delete(url.searchParams.get('state') || '');
    if (!st || !url.searchParams.get('code')) return redirect(res, '/cloud/login?error=jaccount');
    const prof = await jaccountProfile(url.searchParams.get('code'));
    const owner = findByJaccount(prof.account);
    if (st.bindTo) {
      if (owner && owner.id !== st.bindTo) return redirect(res, '/?jaccount=taken');
      users[st.bindTo].jaccount = { account: prof.account, name: prof.name, at: Date.now() };
      await persist();
      return redirect(res, '/?jaccount=bound');
    }
    const who = owner || await createUser({ jaccount: { account: prof.account, name: prof.name, at: Date.now() } });
    await startSession(res, who);
    return redirect(res, '/');
  }
  if (r === 'jaccount/unbind' && m === 'POST') {
    if (!u) throw Object.assign(new Error('Not signed in'), { status: 401 });
    if (!u.pass) throw Object.assign(new Error('先设置用户名和密码，否则解绑后无法登录 / Set a password first'), { status: 400 });
    delete u.jaccount; await persist();
    return send(res, 200, { ok: true });
  }
  // Import into the desktop app. The account makes a link (good for 15 minutes); the desktop app lists the notes
  // through it and copies them one by one. The link opens this account's vault only, read-only, and nothing else.
  if (r === 'export-link' && m === 'POST') {
    if (!u) throw Object.assign(new Error('Not signed in'), { status: 401 });
    for (const [k, v] of exportLinks) if (v.until < Date.now()) exportLinks.delete(k);
    const code = newId(18);
    exportLinks.set(code, { uid: u.id, until: Date.now() + 15 * 60e3 });
    const scheme = env.GRAPHITE_HTTPS === '1' ? 'https' : 'http';
    return send(res, 200, { link: scheme + '://' + req.headers.host + '/cloud/export/' + code, minutes: 15 });
  }
  const ex = /^export\/([A-Za-z0-9_-]{16,40})\/(list|file)$/.exec(r);
  if (ex && m === 'GET') {
    const link = exportLinks.get(ex[1]);
    if (!link || link.until < Date.now()) { throttle(req); return send(res, 404, { error: '导入链接已失效，请在网页版重新生成 / This import link has expired' }); }
    const root = vaultOf(link.uid);
    if (ex[2] === 'list') return send(res, 200, { files: await exportList(root) });
    const rel = String(url.searchParams.get('path') || '');
    const parts = rel.split('/');
    if (!rel || parts.some(p => !p || p === '.' || p === '..' || p.startsWith('.')) || rel.includes('\\')) return send(res, 400, { error: 'Bad path' });
    const file = path.join(root, ...parts);
    const st = await fsp.lstat(file).catch(() => null);
    if (!st || !st.isFile()) return send(res, 404, { error: 'Not found' });
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': 'no-store' });
    return fs.createReadStream(file).pipe(res);
  }
  return send(res, 404, { error: 'Not found' });
}
const exportLinks = new Map(); // code -> { uid, until }
// Every note and file in a vault (no hidden folders such as .obsidian), with its size and content hash.
async function exportList(root, rel = '') {
  const out = [];
  for (const e of await fsp.readdir(path.join(root, rel), { withFileTypes: true }).catch(() => [])) {
    if (e.name.startsWith('.')) continue;
    const p = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) out.push(...await exportList(root, p));
    else if (e.isFile()) {
      const full = path.join(root, p), hash = crypto.createHash('sha256');
      await new Promise((ok, bad) => fs.createReadStream(full).on('data', c => hash.update(c)).on('end', ok).on('error', bad));
      out.push({ path: p, size: (await fsp.stat(full)).size, sha256: hash.digest('hex') });
    }
  }
  return out;
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    const u = sessionUser(req);
    if (url.pathname.startsWith('/cloud/')) return await account(req, res, url, u);
    if (url.pathname === '/healthz') return send(res, 200, { ok: true, workers: workers.size });
    if (!u) {
      if (req.method === 'GET' && !url.pathname.startsWith('/api/') && (req.headers.accept || '').includes('text/html')) return redirect(res, '/cloud/login');
      return send(res, 401, { error: 'Please sign in again', code: 'signedOut' });
    }
    return await proxy(req, res, u);
  } catch (e) {
    if (!e.status) console.error(e);
    if (!res.headersSent) send(res, e.status || 500, { error: e.message || String(e) });
  }
});
server.requestTimeout = 0; // AI jobs and live updates can take minutes
server.headersTimeout = 60e3;

(async () => {
  await fsp.mkdir(path.join(DATA, 'vaults'), { recursive: true });
  users = load(USERS); sessions = load(SESSIONS); aiUsage = load(AIUSAGE);
  if (!fs.existsSync(SAMPLE)) throw new Error('Sample vault not found: ' + SAMPLE);
  const aiCaps = [AI_DAILY_LIMIT ? `${AI_DAILY_LIMIT}/account/day` : '', AI_GLOBAL_DAILY_LIMIT ? `${AI_GLOBAL_DAILY_LIMIT}/site/day` : ''].filter(Boolean).join(', ');
  const aiNote = AI.key || (AI.provider === 'custom' && AI.baseUrl) ? `${AI.provider} ${AI.model} (fallback${aiCaps ? ', ' + aiCaps : ', no cap'})` : 'visitors bring their own key';
  server.listen(PORT, HOST, () => console.log(`Graphite web: http://${HOST}:${PORT}  data: ${DATA}  AI: ${aiNote}  jAccount: ${jaccountOn() ? 'on' : 'off'}`));
})().catch(e => { console.error(e); process.exit(1); });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { for (const uid of [...workers.keys()]) stopWorker(uid); process.exit(0); });
