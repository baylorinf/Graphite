'use strict';
// "从网页版导入": copy the notes of a Graphite web account into this vault, through the import link the web version
// makes (http(s)://<server>/cloud/export/<code>, good for 15 minutes). Nothing here is overwritten: a file that
// is already the same is skipped, and one that differs is saved beside it as "name (网页版).ext".
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');

const LINK = /^(https?:\/\/[^/\s?#]+)\/cloud\/export\/([A-Za-z0-9_-]{16,40})\/?$/;
const MAX_FILE = 200 * 1024 * 1024;
const problem = (status, message) => Object.assign(new Error(message), { status });

function parseLink(raw) {
  const m = LINK.exec(String(raw || '').trim());
  if (!m) throw problem(400, '这不是 Graphite 网页版的导入链接。请在网页版的“账号 → 导入到桌面版”里复制。');
  return { base: m[1] + '/cloud/export/' + m[2] };
}
// Only plain names: no hidden files or folders, no "..", nothing that leaves the vault.
function safeParts(rel) {
  const parts = String(rel || '').split('/');
  if (!parts.length || parts.some(p => !p || p === '.' || p === '..' || p.startsWith('.') || /[\\:*?"<>|\0]/.test(p))) return null;
  return parts;
}
const sha256 = buf => crypto.createHash('sha256').update(buf).digest('hex');
async function hashFile(file) {
  try { return sha256(await fsp.readFile(file)); } catch { return null; }
}
// "note.md" → "note (网页版).md", then "note (网页版 2).md" … until a free name (or one already holding these bytes).
async function besideName(file, digest) {
  const ext = path.extname(file), stem = file.slice(0, file.length - ext.length);
  for (let i = 1; i < 1000; i++) {
    const candidate = `${stem} (网页版${i > 1 ? ' ' + i : ''})${ext}`;
    const there = await hashFile(candidate);
    if (there === null) return { file: candidate, same: false };
    if (there === digest) return { file: candidate, same: true };
  }
  throw problem(409, 'Too many copies of ' + path.basename(file));
}

async function importFromWeb({ vault, link, fetch: fetchImpl = fetch, write, onProgress = () => {} }) {
  const { base } = parseLink(link);
  const root = path.resolve(vault);
  let res;
  try { res = await fetchImpl(base + '/list', { redirect: 'error', signal: AbortSignal.timeout(60000) }); }
  catch { throw problem(502, '连不上 Graphite 网页版。如果服务器在校内，请先连上校园网或交大 VPN。'); }
  if (res.status === 404) throw problem(410, '导入链接已失效（15 分钟有效）。请在网页版重新生成。');
  if (!res.ok) throw problem(502, '网页版没有响应（' + res.status + '），请稍后重试。');
  const files = (await res.json().catch(() => ({}))).files;
  if (!Array.isArray(files)) throw problem(502, '网页版返回的文件列表无法读取。');
  const report = { total: files.length, added: [], same: 0, beside: [], failed: [] };
  let done = 0;
  for (const f of files) {
    onProgress({ done: done++, total: files.length, name: f?.path || '' });
    const parts = safeParts(f?.path);
    if (!parts || !/^[0-9a-f]{64}$/.test(String(f.sha256 || '')) || !(f.size >= 0) || f.size > MAX_FILE) { report.failed.push({ path: String(f?.path || ''), error: '跳过：文件名或大小不合规' }); continue; }
    const target = path.join(root, ...parts);
    if (!target.startsWith(root + path.sep)) { report.failed.push({ path: f.path, error: '跳过：路径不合规' }); continue; }
    try {
      const here = await hashFile(target);
      if (here === f.sha256) { report.same++; continue; }
      let dest = target;
      if (here !== null || fs.existsSync(target)) {
        const b = await besideName(target, f.sha256);
        if (b.same) { report.same++; continue; }
        dest = b.file;
      }
      const r = await fetchImpl(base + '/file?path=' + encodeURIComponent(f.path), { redirect: 'error', signal: AbortSignal.timeout(300000) });
      if (r.status === 404 && !(await fetchImpl(base + '/list', { redirect: 'error' }).then(x => x.ok).catch(() => false)))
        throw problem(410, '导入链接中途失效了。已导入的文件保留，请重新生成链接继续。');
      if (!r.ok) throw problem(502, '下载失败（' + r.status + '）');
      const body = Buffer.from(await r.arrayBuffer());
      if (sha256(body) !== f.sha256) throw problem(502, '下载的内容不完整');
      await write(dest, body);
      const rel = path.relative(root, dest).split(path.sep).join('/');
      (dest === target ? report.added : report.beside).push(rel);
    } catch (e) {
      if (e.status === 410) throw Object.assign(e, { report });
      report.failed.push({ path: f.path, error: e.message });
    }
  }
  onProgress({ done: files.length, total: files.length, name: '' });
  return report;
}
module.exports = { importFromWeb, parseLink };
