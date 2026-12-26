'use strict';
// Graphite keeps its own data in <vault>/.graphite/: plugins/, community-plugins.json, review.json, clips/, canvas/…
// Up to 1.1.104 it used .obsidian/ (plugins) and .obsidian/graphite/ (the rest). moveOldFolder() runs once when a
// vault opens and brings that data over, with the links in notes that pointed there.
//  - Nothing is overwritten: when both places have a file, the newer one wins and the other stays beside it as
//    "<name>.from-obsidian<ext>".
//  - A vault that the Obsidian app itself uses keeps its .obsidian/: only Graphite's own data moves out; the plugins
//    you had are copied.
const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const { createHash } = require('node:crypto');

const FOLDER = '.graphite', OLD = '.obsidian';
const NOTES_RECORD = 'moved-notes.json';
// Files only the Obsidian app writes. One of them means the folder is not ours alone.
const FOREIGN = ['app.json', 'appearance.json', 'core-plugins.json', 'workspace.json', 'workspace-mobile.json', 'hotkeys.json', 'graph.json'];
const OWN_PLUGINS = ['claude-chat', 'claude-quizzes', 'claude-capture'];

const stat = p => fsp.lstat(p).catch(e => { if (e.code === 'ENOENT') return null; throw e; });
// Paths saved by older versions → where that file is now.
const newPath = p => typeof p === 'string'
  ? p.replace(/^\.obsidian\/(?:graphite|myobsidian)(?=\/|$)/, FOLDER).replace(/^\.obsidian(?=\/|$)/, FOLDER) : p;
const newText = s => s.replace(/\.obsidian(\\\\|\\|\/)(?:graphite|myobsidian)(?=\1)/g, FOLDER)
  .replace(new RegExp(String.raw`\.obsidian(?=(\\\\|\\|\/)plugins\1(?:${OWN_PLUGINS.join('|')})\b)`, 'g'), FOLDER);

async function merge(from, to) {
  const a = await stat(from), b = await stat(to);
  if (!a) return;
  if (!b) { await fsp.mkdir(path.dirname(to), { recursive: true }); await fsp.rename(from, to); return; }
  if (a.isDirectory() && b.isDirectory()) {
    for (const name of await fsp.readdir(from)) await merge(path.join(from, name), path.join(to, name));
    await fsp.rmdir(from);
    return;
  }
  if (a.isFile() && b.isFile() && a.size === b.size && (await fsp.readFile(from)).equals(await fsp.readFile(to))) { await fsp.unlink(from); return; }
  const ext = path.extname(to), stem = to.slice(0, to.length - ext.length);
  let keep = `${stem}.from-obsidian${ext}`;
  for (let n = 2; await stat(keep); n++) keep = `${stem}.from-obsidian-${n}${ext}`;
  if (a.mtimeMs > b.mtimeMs) { await fsp.rename(to, keep); await fsp.rename(from, to); } else await fsp.rename(from, keep);
}

// Every text file that can mention the old place: notes and pages, and Graphite's own records.
async function* texts(dir, top = true) {
  for (const e of await fsp.readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === 'node_modules' || e.name === '.git' || (top && e.name.startsWith('.') && e.name !== FOLDER) ||
          (path.basename(dir) === FOLDER && e.name === 'canvas')) continue;
      yield* texts(p, false);
    } else if (e.isFile() && /\.(?:md|html?|json|jsonl)$/i.test(e.name) && e.name !== NOTES_RECORD) yield p;
  }
}

async function moveOldFolder(vault, { write = fsp.writeFile } = {}) {
  const old = path.join(vault, OLD), dir = path.join(vault, FOLDER);
  const st = await stat(old);
  if (!st?.isDirectory()) return null;
  const names = await fsp.readdir(old);
  const foreign = names.some(n => FOREIGN.includes(n));
  const mine = ['graphite', 'myobsidian'].some(n => names.includes(n)) || names.includes('graphite-builtins.json');
  if (foreign && !mine && await stat(path.join(dir, 'community-plugins.json'))) return null; // brought over before

  if (foreign) {
    for (const id of OWN_PLUGINS) await merge(path.join(old, 'plugins', id), path.join(dir, 'plugins', id));
    for (const name of ['plugins', 'community-plugins.json']) {
      if (await stat(path.join(old, name))) await fsp.cp(path.join(old, name), path.join(dir, name), { recursive: true, force: false, errorOnExist: false });
    }
    await merge(path.join(old, 'graphite-builtins.json'), path.join(dir, 'graphite-builtins.json'));
  }
  for (const name of ['myobsidian', 'graphite']) {
    for (const f of await fsp.readdir(path.join(old, name)).catch(() => [])) await merge(path.join(old, name, f), path.join(dir, f));
    await fsp.rmdir(path.join(old, name)).catch(() => {});
  }
  if (!foreign) {
    for (const name of await fsp.readdir(old)) await merge(path.join(old, name), path.join(dir, name));
    await fsp.rmdir(old);
  }

  // Links. A course note Graphite wrote stays its own: canvas-service reads the record of old and new hashes.
  const record = path.join(dir, NOTES_RECORD), hash = b => createHash('sha256').update(b).digest('hex');
  const notes = await fsp.readFile(record, 'utf8').then(JSON.parse).catch(() => ({}));
  let changed = 0;
  for await (const file of texts(vault)) {
    const bytes = await fsp.readFile(file), text = bytes.toString('utf8');
    if (!text.includes(OLD) || !Buffer.from(text).equals(bytes)) continue; // not UTF-8: leave it alone
    const next = newText(text);
    if (next === text) continue;
    await write(file, Buffer.from(next));
    changed++;
    const rel = path.relative(vault, file).split(path.sep).join('/');
    if (/\.md$/i.test(rel)) notes[rel] = { before: hash(bytes), after: hash(Buffer.from(next)) };
  }
  if (Object.keys(notes).length) await write(record, Buffer.from(JSON.stringify(notes, null, 1)));
  return { kept: foreign, changed };
}

// Records of earlier Canvas pulls ({ files, mirrored, notes }) with today's paths and note hashes. moved-notes.json:
// old path → { to: new path (when renamed), before, after: the note's SHA-256 before and after its links changed }.
function movePullCache(cache, vault) {
  if (!cache || !vault) return cache;
  let moved = {};
  try { moved = JSON.parse(fs.readFileSync(path.join(vault, FOLDER, NOTES_RECORD), 'utf8')); } catch { /* nothing recorded */ }
  const each = (o, f) => o && Object.fromEntries(Object.entries(o).map(([k, v]) => [k, f(v)]));
  const now = p => { p = newPath(p); return moved[p]?.to || p; };
  return { ...cache,
    ...(cache.files ? { files: each(cache.files, v => ({ ...v, path: newPath(v.path) })) } : {}),
    ...(cache.mirrored ? { mirrored: each(cache.mirrored, now) } : {}),
    ...(cache.notes ? { notes: each(cache.notes, v => ({ ...v, path: now(v.path), digest: moved[v.path]?.before === v.digest ? moved[v.path].after : v.digest })) } : {}) };
}

module.exports = { FOLDER, moveOldFolder, movePullCache, newPath };
