// Lists study files on this computer that are not in the Graphite vault yet. Changes nothing.
//
//   node scan.js            -> JSON on stdout: { candidates: [...], counts: {...} }
//
// Where it looks:
//   - course files in each chosen source, and course subfolders (course codes use the configured names)
//   - recent files (last "recentDays" days) in the "recentFolders" of your home folder, course unknown
// What counts: PDFs, PowerPoint and Word files, and Markdown notes inside course folders.
// What is skipped: code/video/build folders, Office temp files, files over 300 MB, anything already in the
// vault (same size and type, or a PDF copy with the same name for PowerPoint/Word), and anything in the
// manifest's "imported" or "ignored" lists.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
// A file's modified date in local time (a UTC date would be the day before for early-morning files in Asia).
const localDate = ms => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// Settings: ~/.claude/graphite.json (or the file GRAPHITE_CONFIG points to). Graphite writes it from
// Settings → Claude Code; graphite.example.json shows every field.
const graphite = (() => {
  const os = require('os');
  const file = process.env.GRAPHITE_CONFIG || require('path').join(os.homedir(), '.claude', 'graphite.json');
  try { return JSON.parse(require('fs').readFileSync(file, 'utf8')); } catch { return {}; }
})();

const VAULT = process.env.GRAPHITE_VAULT || graphite.vault;
if (!VAULT) { console.error('No vault set: fill in ~/.claude/graphite.json (Graphite → Settings → Claude Code).'); process.exit(1); }
const MANIFEST = path.join(VAULT, '.graphite/plugins/claude-chat/imports.json');
const HOME = require('os').homedir();
const SKIP = new Set((graphite.skipFolders || []).map(s => String(s).toLowerCase()));
const COURSES = Object.fromEntries(Object.entries(graphite.courses || {}).filter(([code]) => !SKIP.has(code.toLowerCase())));
const STUDY_ROOT = graphite.studyRoot || '';
const EXTRA_ROOTS = (graphite.recentFolders || ['Downloads', 'Desktop', 'Documents']).map(d => path.isAbsolute(d) ? d : path.join(HOME, d));
const RECENT_DAYS = graphite.recentDays || 180;
const MAX_BYTES = 300 * 1024 * 1024;
const DOC_EXT = /\.(pdf|pptx?|docx?)$/i;
const NOTE_EXT = /\.md$/i;
const SKIP_DIR = /^(\.git|\.vscode|node_modules|Videos?|Practice|artifacts|build|dist|out|bin|obj|__pycache__|\.venv|venv|env|\.idea|\.obsidian|\.graphite|\.trash)$/i;
const SKIP_FILE = /^(~\$|\.~lock|desktop\.ini$|thumbs\.db$)/i;

const norm = p => p.replace(/\\/g, '/');
const readJson = p => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };
const manifest = readJson(MANIFEST) || { imported: {}, ignored: {} };
const key = p => norm(p).toLowerCase();

// Everything already in the vault: by "size + extension", and by base name for PDF copies.
const bySize = new Set(), pdfNames = new Set();
(function walkVault(dir) {
  let ents = []; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of ents) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== '.graphite' && e.name !== '.trash') walkVault(p); continue; }
    const ext = path.extname(e.name).toLowerCase();
    try { bySize.add(fs.statSync(p).size + ext); } catch { /* vanished */ }
    if (ext === '.pdf') pdfNames.add(path.basename(e.name, ext).toLowerCase());
  }
})(VAULT);

function inVault(file, size) {
  const ext = path.extname(file).toLowerCase();
  if (bySize.has(size + ext)) return true;
  // PowerPoint / Word files live in the vault as PDF copies with the same name.
  if (/\.(pptx?|docx?)$/.test(ext) && pdfNames.has(path.basename(file, ext).toLowerCase())) return true;
  return false;
}

const candidates = [];
const counts = { scanned: 0, inVault: 0, known: 0, ignored: 0 };
const seenSources = new Set();

function consider(file, st, course, rel) {
  const k = key(file);
  if (seenSources.has(k)) return;
  seenSources.add(k);
  counts.scanned++;
  if (manifest.ignored[k]) { counts.ignored++; return; }
  const prev = manifest.imported[k];
  if (prev && prev.size === st.size && Math.abs((prev.mtime || 0) - st.mtimeMs) < 2000) { counts.known++; return; }
  if (inVault(file, st.size)) { counts.inVault++; return; }
  const ext = path.extname(file).toLowerCase();
  const kind = NOTE_EXT.test(ext) ? 'note' : /\.(pptx?|docx?)$/.test(ext) ? 'convert' : 'copy';
  const c = {
    src: norm(file), name: path.basename(file), size: st.size, modified: localDate(st.mtimeMs),
    kind, course: course || null, rel: rel || null, changed: !!prev,
  };
  // For files outside the course folders, a peek at the first page helps decide what they are.
  if (!course && ext === '.pdf') {
    try { c.firstPage = execFileSync('pdftotext', ['-l', '1', '-q', file, '-'], { encoding: 'utf8', timeout: 8000 }).replace(/\s+/g, ' ').trim().slice(0, 300); } catch { /* no pdftotext */ }
  }
  candidates.push(c);
}

function scanAllowed(dir) {
  const relative = path.relative(VAULT, dir);
  const outsideVault = relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative);
  return outsideVault && !dir.split(/[\\/]/).some(part => SKIP.has(part.toLowerCase()) || SKIP_DIR.test(part));
}

function courseName(folder) {
  return Object.hasOwn(COURSES, folder) ? COURSES[folder] : folder;
}

function walk(dir, course, base, { recentOnly = false, depth = 0, maxDepth = 8 } = {}) {
  if (!scanAllowed(dir)) return;
  let ents = []; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of ents) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP_DIR.test(e.name) && depth < maxDepth) walk(p, course, base, { recentOnly, depth: depth + 1, maxDepth }); continue; }
    if (!e.isFile() || SKIP_FILE.test(e.name)) continue;
    const isDoc = DOC_EXT.test(e.name), isNote = course && NOTE_EXT.test(e.name);
    if (!isDoc && !isNote) continue;
    let st; try { st = fs.statSync(p); } catch { continue; }
    if (st.size === 0 || st.size > MAX_BYTES) continue;
    if (recentOnly && Date.now() - st.mtimeMs > RECENT_DAYS * 864e5) continue;
    consider(p, st, course, course ? norm(path.relative(base, p)) : null);
  }
}

// Every course folder from Study settings (studyRoots; older files only have studyRoot).
const ROOTS = [...new Set([STUDY_ROOT, ...(Array.isArray(graphite.studyRoots) ? graphite.studyRoots : [])].filter(Boolean))];
for (const configured of ROOTS) {
  if (!path.isAbsolute(configured) || !scanAllowed(configured)) continue;
  let root, entries;
  try {
    root = fs.realpathSync(configured);
    if (root === path.parse(root).root || !scanAllowed(root)) continue;
    entries = fs.readdirSync(root, { withFileTypes: true });
  } catch { continue; }
  for (const entry of entries) {
    const full = path.join(root, entry.name);
    if (entry.isDirectory() && !entry.name.startsWith('.')) {
      walk(full, courseName(entry.name), full);
    } else if (entry.isFile() && !SKIP_FILE.test(entry.name) && (DOC_EXT.test(entry.name) || NOTE_EXT.test(entry.name))) {
      let stat;
      try { stat = fs.statSync(full); } catch { continue; }
      if (stat.size && stat.size <= MAX_BYTES) consider(full, stat, courseName(path.basename(root)), entry.name);
    }
  }
}
for (const dir of EXTRA_ROOTS) walk(dir, null, dir, { recentOnly: true, maxDepth: 2 });

// The same file found twice (e.g. downloaded, then also saved in a course folder): keep the course one.
const seen = new Map();
for (const c of [...candidates].sort((a, b) => (b.course ? 1 : 0) - (a.course ? 1 : 0))) {
  const k = c.size + path.extname(c.name).toLowerCase();
  if (seen.has(k)) c.duplicateOf = seen.get(k); else seen.set(k, c.src);
}

process.stdout.write(JSON.stringify({ vault: VAULT, candidates, counts }, null, 2) + '\n');
