// Editing behaviour for the CodeMirror 5 code editors (project editor and per-file vault viewer), modelled on
// what VS Code does on Windows: per-document indentation detection, smart Enter, Tab / Shift-Tab, tab-stop
// Backspace, electric closing brackets, auto-closed pairs that are only skipped / deleted while they are still the
// ones we inserted, surround-selection, and the common line commands (comment, move, copy, delete, insert line,
// select next occurrence).
//
// No imports, and nothing touches the DOM or CodeMirror until attachEditorBehavior() runs, so the pure helpers
// (detectIndent, visualColumn, makeIndent, lineComment) can be loaded in Node through a data: URL like code-intel.js.
// Needs CodeMirror 5 core only: no addons.
//
// Every command runs in one cm.operation(), edits only the lines it touches (never setValue), and uses an origin
// without a "+" or "*" prefix, so one key press is one undo step. Typing keys use "+input" and merge with typing.

// Language ids come from code-intel's langOf; for a file type it does not know, the file extension itself is passed
// as the id (css, sql, json …), so those ids are handled here as well, and a few common aliases are folded together.
const LINE_COMMENT = { c: '//', cpp: '//', java: '//', js: '//', ts: '//', go: '//', rust: '//', python: '#', sql: '--', json: '//', scss: '//', less: '//' };
const BLOCK_COMMENT = { c: ['/*', '*/'], cpp: ['/*', '*/'], java: ['/*', '*/'], js: ['/*', '*/'], ts: ['/*', '*/'], go: ['/*', '*/'], rust: ['/*', '*/'],
  css: ['/*', '*/'], scss: ['/*', '*/'], less: ['/*', '*/'], sql: ['/*', '*/'], json: ['/*', '*/'], html: ['<!--', '-->'], xml: ['<!--', '-->'] };
const ALIAS = { rs: 'rust', py: 'python', pyw: 'python', javascript: 'js', mjs: 'js', cjs: 'js', jsx: 'js', typescript: 'ts', tsx: 'ts', mts: 'ts', cts: 'ts',
  golang: 'go', 'c++': 'cpp', cc: 'cpp', cxx: 'cpp', hpp: 'cpp', hh: 'cpp', h: 'c', jsonc: 'json', htm: 'html' };
const langId = l => { const s = l ? String(l).toLowerCase() : ''; return s ? (ALIAS[s] || s) : null; };
const OPENERS = { '(': ')', '[': ']', '{': '}' };
const PAIRS = { ...OPENERS, '"': '"', "'": "'", '`': '`' };
const CLOSERS = new Set([')', ']', '}']);
const QUOTES = new Set(['"', "'", '`']);
// A compound statement that ends in ":" (not a slice or a dict key). Strings have been replaced by S before the test.
const PY_BLOCK = /^\s*(?:async\s+)?(?:(?:def|class|for|if|elif|else|while|try|with|finally|except)\b|(?:match|case)\b(?!\s*[=.,)\]:])).*:$/;
const C_LABEL = /^\s*(?:case\b.*|default)\s*:$/;
// Which line may own a dedented else / elif / except / finally.
const PY_OWNER = { else: /^(?:if|elif|for|while|try|except)\b/, elif: /^(?:if|elif)\b/, except: /^(?:try|except)\b/, finally: /^(?:try|except|else)\b/ };

/* ---------- pure helpers ---------- */
export function lineComment(lang) { return LINE_COMMENT[langId(lang)] || null; }
export function blockComment(lang) { return BLOCK_COMMENT[langId(lang)] || null; }

// Width of `text` in columns, tabs jumping to the next multiple of tabSize.
export function visualColumn(text, tabSize = 4) {
  let col = 0;
  for (const ch of text) col = ch === '\t' ? col + tabSize - (col % tabSize) : col + 1;
  return col;
}
// Leading whitespace that reaches `col`: spaces, or tabs plus the spaces left over.
export function makeIndent(col, useTabs, tabSize = 4) {
  if (!useTabs) return ' '.repeat(col);
  return '\t'.repeat(Math.floor(col / tabSize)) + ' '.repeat(col % tabSize);
}

// How far line b is indented past line a: {diff, align}. A port of VS Code's spacesDiff: the common leading characters
// are ignored, a line that mixes tabs and spaces counts for nothing, and a line that merely lines up under an argument
// of a previous line ending in a comma is flagged as alignment.
// Adapted from microsoft/vscode's indentationGuesser. See vendor/vscode-indentation-LICENSE.txt.
function spacesDiff(a, aLen, b, bLen) {
  let i = 0;
  while (i < aLen && i < bLen && a.charCodeAt(i) === b.charCodeAt(i)) i++;
  let aSp = 0, aTab = 0, bSp = 0, bTab = 0;
  for (let j = i; j < aLen; j++) { if (a[j] === ' ') aSp++; else aTab++; }
  for (let j = i; j < bLen; j++) { if (b[j] === ' ') bSp++; else bTab++; }
  if ((aSp > 0 && aTab > 0) || (bSp > 0 && bTab > 0)) return { diff: 0, align: false };
  const tabsDiff = Math.abs(aTab - bTab), spDiff = Math.abs(aSp - bSp);
  if (tabsDiff === 0) {
    const align = spDiff > 0 && bSp - 1 >= 0 && bSp - 1 < a.length && bSp < b.length && b[bSp] !== ' ' && a[bSp - 1] === ' ' && a[a.length - 1] === ',';
    return { diff: spDiff, align };
  }
  return { diff: spDiff % tabsDiff === 0 ? spDiff / tabsDiff : 0, align: false };
}

// Guess the indentation of a document (string or array of lines) the way VS Code's indentationGuesser does.
// Lines starting with a tab are counted against lines starting with two or more spaces; tabs win only when they are
// the majority (a tie keeps the default). For spaces, every line votes with how far it is indented past the previous
// non-blank line; the width is the best of 2, 4, 6, 8, 3, 5, 7 (earlier wins a tie, and 2 beats 4 when it has at least
// half its votes). With tabs, or without any vote, the default size is kept. evidence is how many indented lines were
// seen: 0 means "nothing to go on", so the caller may look again when content arrives.
// opts: {maxLines = 10000, defaultSize = 4, defaultSpaces = true}
export function detectIndent(input, opts = {}) {
  if (typeof opts === 'number') opts = { maxLines: opts };
  const { maxLines = 10000, defaultSize = 4, defaultSpaces = true } = opts;
  const lines = (Array.isArray(input) ? input : String(input).split('\n')).slice(0, maxLines);
  const votes = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  let tabLines = 0, spaceLines = 0, prevText = '', prevIndent = 0;
  for (let raw of lines) {
    const text = raw.replace(/\r$/, '');
    let spaces = 0, tabs = 0, indent = -1;
    for (let j = 0; j < text.length; j++) {
      const ch = text[j];
      if (ch === '\t') tabs++; else if (ch === ' ') spaces++; else { indent = j; break; }
    }
    if (indent < 0) continue; // empty or whitespace only
    if (tabs > 0) tabLines++; else if (spaces > 1) spaceLines++;
    const { diff, align } = spacesDiff(prevText, prevIndent, text, indent);
    if (align && !(defaultSpaces && defaultSize === diff)) continue;
    if (diff <= 8) votes[diff]++;
    prevText = text; prevIndent = indent;
  }
  let insertSpaces = defaultSpaces;
  if (tabLines !== spaceLines) insertSpaces = tabLines < spaceLines;
  let size = defaultSize;
  if (insertSpaces) {
    let score = 0;
    for (const s of [2, 4, 6, 8, 3, 5, 7]) if (votes[s] > score) { score = votes[s]; size = s; }
    if (size === 4 && votes[4] > 0 && votes[2] > 0 && votes[2] >= votes[4] / 2) size = 2;
  }
  return { useTabs: !insertSpaces, size: insertSpaces ? size : null, evidence: tabLines + spaceLines, tabLines, spaceLines, votes };
}

/* ---------- the editor binding ---------- */
// opts: lang() → language id (as code-intel's langOf) or null
//       defaults: {useTabs, size} for documents with nothing to detect (4 spaces)
//       defer(key) → true to let another feature (completion popup, snippet) handle the key. It is only asked about the
//       keys such a feature consumes ('Enter', 'Tab', 'Shift-Tab'); typed brackets, quotes and Backspace never defer,
//       so automatic pairs and smart deletion stay on while a popup is open.
// Returns {…, trackCloser(pos)}: registers the closing bracket at pos (1 character) as an auto-inserted closer.
export function attachEditorBehavior(cm, { lang = () => null, defaults = {}, defer = () => false } = {}) {
  const CM = cm.constructor.Pass ? cm.constructor : window.CodeMirror;
  const Pass = CM.Pass;
  const doc = () => cm.getDoc();
  const L = () => langId(lang());
  const hostDefaults = { useTabs: false, size: 4, ...defaults };
  const hostTab = hostDefaults.tabSize || cm.getOption('tabSize') || 4; // the width of a tab character in documents indented with tabs
  const docState = new WeakMap();   // Doc → {useTabs, size, provisional, manual}
  const autoClosers = new WeakMap(); // Doc → Set of TextMarkers over closers we inserted
  let nextOccurrence = null;        // {text, whole}: how Ctrl-D started

  const ro = () => (cm.isReadOnly ? cm.isReadOnly() : !!cm.getOption('readOnly'));
  // IME composition: our keys must not touch text the input method still owns.
  let composing = false, composeTimer = 0;
  const wrapEl = cm.getWrapperElement();
  const onCompStart = () => { clearTimeout(composeTimer); composing = true; };
  const onCompEnd = () => { clearTimeout(composeTimer); composeTimer = setTimeout(() => { composing = false; }, 0); };
  wrapEl.addEventListener('compositionstart', onCompStart);
  wrapEl.addEventListener('compositionend', onCompEnd);
  // As in VS Code the detected indent width is also the tab size of a document indented with spaces; a document
  // indented with tabs keeps the host's tab width.
  const tabSize = () => cfg().tabSize;
  const eq = (a, b) => a.line === b.line && a.ch === b.ch;
  const cmp = (a, b) => a.line - b.line || a.ch - b.ch;
  const leading = s => /^[ \t]*/.exec(s)[0];
  const blank = s => !/\S/.test(s);
  const lineLen = n => cm.getLine(n).length;
  const cfg = () => { const st = state(), width = st.useTabs ? hostTab : st.size; return { useTabs: st.useTabs, size: width, tabSize: width }; };
  const unit = () => { const c = cfg(); return c.useTabs ? '\t' : ' '.repeat(c.size); };

  /* per-document indentation */
  function push(st) {
    const width = st.useTabs ? hostTab : st.size;
    if (cm.getOption('indentWithTabs') !== st.useTabs) cm.setOption('indentWithTabs', st.useTabs);
    if (cm.getOption('tabSize') !== width) cm.setOption('tabSize', width);
    if (cm.getOption('indentUnit') !== width) cm.setOption('indentUnit', width); // reloads the mode, so only when it changes
  }
  function detect(d) {
    const lines = [];
    d.eachLine(0, Math.min(d.lineCount(), 10000), l => { lines.push(l.text); });
    return detectIndent(lines, { defaultSize: hostDefaults.size, defaultSpaces: !hostDefaults.useTabs });
  }
  function activate() {
    const d = doc();
    let st = docState.get(d);
    if (!st) {
      const found = detect(d);
      st = found.evidence > 0
        ? { useTabs: found.useTabs, size: found.size || hostDefaults.size, provisional: false }
        : { useTabs: hostDefaults.useTabs, size: hostDefaults.size, provisional: true }; // empty or flat: look again when content arrives
      docState.set(d, st);
    }
    push(st);
    return st;
  }
  const state = () => docState.get(doc()) || activate();
  function redetect(force = false) {
    const st = state();
    if (st.manual && !force) return st;
    const found = detect(doc());
    if (found.evidence > 0) { st.useTabs = found.useTabs; st.size = found.size || st.size; st.provisional = false; if (force) st.manual = false; push(st); }
    return st;
  }
  function setIndent({ useTabs, size }) {
    const st = state();
    st.useTabs = !!useTabs; if (size) st.size = size; st.manual = true; st.provisional = false;
    push(st);
    return st;
  }

  /* what a character is: code ('c'), string ('s') or comment ('m'), from the mode's tokens or, without a mode, a plain scan */
  function lineKinds(n) {
    const text = cm.getLine(n), kinds = new Array(text.length).fill('c');
    const toks = cm.getLineTokens ? cm.getLineTokens(n) : [];
    if (toks.some(t => t.type)) {
      for (const t of toks) {
        const k = /comment/.test(t.type || '') ? 'm' : /string/.test(t.type || '') ? 's' : 'c';
        if (k !== 'c') kinds.fill(k, t.start, t.end);
      }
      return kinds;
    }
    const lg = L(), lineTok = lineComment(lg), block = blockComment(lg);
    let quote = null;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quote) { kinds[i] = 's'; if (c === '\\') { if (i + 1 < text.length) kinds[++i] = 's'; } else if (c === quote) quote = null; continue; }
      if (lineTok && text.startsWith(lineTok, i)) { kinds.fill('m', i); break; }
      if (block && text.startsWith(block[0], i)) { // a block comment that closes on this line, or runs to its end
        const e = text.indexOf(block[1], i + block[0].length), end = e < 0 ? text.length : e + block[1].length;
        kinds.fill('m', i, end); i = end - 1; continue;
      }
      if (c === '"' || (c === "'" && lg !== 'rust') || (c === '`' && /^(js|ts|go)$/.test(lg || ''))) { quote = c; kinds[i] = 's'; }
    }
    return kinds;
  }
  // The code before `ch`: comments dropped, every string character shown as S.
  function codeBefore(n, ch) {
    const text = cm.getLine(n), kinds = lineKinds(n);
    let code = '';
    for (let i = 0; i < Math.min(ch, text.length); i++) code += kinds[i] === 'c' ? text[i] : kinds[i] === 's' ? 'S' : '';
    return code;
  }
  function inside(p) { // is the cursor inside a string or comment?
    const text = cm.getLine(p.line), kinds = lineKinds(p.line), b = kinds[p.ch - 1], a = kinds[p.ch];
    if (p.ch === 0) return a === 'm';
    if (b === 'm') return a === 'm' || (p.ch === text.length && !/\*\/$/.test(text.slice(0, p.ch)));
    if (b === 's') return a === 's' || (p.ch === text.length && !/["'`]$/.test(text.slice(0, p.ch)));
    return false;
  }
  function balanced(code) {
    let d = 0;
    for (const c of code) { if (OPENERS[c]) d++; else if (CLOSERS.has(c)) d--; }
    return d <= 0;
  }

  /* selections and lines */
  const primaryIndex = ranges => { const h = cm.getCursor('head'); const i = ranges.findIndex(r => eq(r.head, h)); return i < 0 ? 0 : i; };
  // First and last line a range covers; a selection that ends at column 0 does not cover its last row.
  const lineSpan = r => { const a = r.from(), b = r.to(); return [a.line, b.line > a.line && b.ch === 0 ? b.line - 1 : b.line]; };
  function linesOf(ranges) {
    const set = new Set();
    for (const r of ranges) { const [s, e] = lineSpan(r); for (let l = s; l <= e; l++) set.add(l); }
    return [...set].sort((a, b) => a - b);
  }
  // Runs of lines, touching runs merged. `raw` is the last line any selection of the run reaches, even when it only
  // reaches its column 0 (VS Code decides whether the run can move down from that line).
  function blocksOf(ranges) {
    const spans = ranges.map(r => [...lineSpan(r), r.to().line]).sort((a, b) => a[0] - b[0]), out = [];
    for (const [s, e, raw] of spans) { const last = out[out.length - 1]; if (last && s <= last.e + 1) { last.e = Math.max(last.e, e); last.raw = Math.max(last.raw, raw); } else out.push({ s, e, raw }); }
    return out;
  }
  const blockText = b => { const rows = []; for (let l = b.s; l <= b.e; l++) rows.push(cm.getLine(l)); return rows.join('\n'); };

  // Replace a span per selection in one undo step. edits: [{from, to, text, finish?(from, to) → {anchor, head}}], one per
  // selection in document order. Without finish the cursor ends after the new text. Returns the new selections, or null
  // (and changes nothing) when the spans would merge, so the caller can fall back to CM.Pass.
  // bound: start a new undo event even when the previous typing is recent (Enter, paired insertion), so undo can never
  // swallow lines completed before it. Typing after it still merges into the new event.
  function applyEdits(edits, origin, bound = false) {
    const before = cm.listSelections().map(r => ({ anchor: r.anchor, head: r.head })), primary = primaryIndex(cm.listSelections());
    let result = null;
    if (bound) doc().changeGeneration(true);
    cm.operation(() => {
      cm.setSelections(edits.map(e => ({ anchor: e.from, head: e.to })), primary, { scroll: false });
      if (cm.listSelections().length !== edits.length) { cm.setSelections(before, primary, { scroll: false }); return; }
      cm.replaceSelections(edits.map(e => e.text), 'around', origin);
      const spans = cm.listSelections();
      cm.setSelections(spans.map((s, i) => (edits[i].finish ? edits[i].finish(s.from(), s.to()) : { anchor: s.to(), head: s.to() })), primary, { origin });
      result = cm.listSelections();
    });
    return result;
  }

  /* whitespace we generated (auto indentation on a new line): removed again when the line is left still blank */
  const generated = new WeakMap(); // Doc → Set of TextMarkers over generated indentation
  let busy = false, undone = false;
  function genSet() { const d = doc(); let s = generated.get(d); if (!s) generated.set(d, s = new Set()); return s; }
  function markGenerated(line, len) {
    const text = cm.getLine(line);
    if (len <= 0 || len !== text.length || !blank(text)) return;
    const set = genSet();
    const m = doc().markText({ line, ch: 0 }, { line, ch: len }, { clearWhenEmpty: true, inclusiveLeft: false, inclusiveRight: false });
    m._text = text.slice(0, len);
    m.on('clear', () => set.delete(m));
    set.add(m);
  }
  // The marker for a line that still consists of exactly the whitespace we generated (nothing typed, nothing removed).
  function genWhole(line) {
    for (const m of genSet()) {
      const f = m.find();
      if (f && f.from.line === line && f.to.line === line && f.from.ch === 0 && f.to.ch === lineLen(line) && cm.getLine(line) === m._text) return m;
    }
    return null;
  }

  /* auto-closed pairs: only closers we inserted may be typed over or deleted with their opener */
  function closerSet() { const d = doc(); let s = autoClosers.get(d); if (!s) autoClosers.set(d, s = new Set()); return s; }
  function trackCloser(p) {
    const set = closerSet();
    for (const m of set) if (!m.find()) m.clear();
    const opts = { clearWhenEmpty: true, inclusiveLeft: false, inclusiveRight: false };
    const m = doc().markText(p, { line: p.line, ch: p.ch + 1 }, opts);
    const open = p.ch > 0 ? doc().markText({ line: p.line, ch: p.ch - 1 }, p, opts) : null;
    m._open = open;
    m.on('clear', () => { set.delete(m); if (open) open.clear(); });
    set.add(m);
  }
  function autoCloserAt(p) {
    for (const m of closerSet()) {
      const f = m.find();
      if (f && m._open && m._open.find() && eq(f.from, p) && f.to.line === p.line && f.to.ch === p.ch + 1) return m;
    }
    return null;
  }
  // As in VS Code, tracking ends once the cursor is outside its pair: the inner region runs from just after the opener
  // to just before the closer, both edges included. With several cursors the pair lives while some cursor is inside.
  function sweepClosers() {
    const set = closerSet();
    if (!set.size) return;
    const sels = cm.listSelections();
    for (const m of [...set]) {
      const f = m.find(), o = m._open && m._open.find();
      if (!f || !o) { m.clear(); continue; }
      if (!sels.some(r => cmp(r.from(), o.to) >= 0 && cmp(r.to(), f.from) <= 0)) m.clear();
    }
  }
  function cleanGenerated() {
    const set = genSet();
    if (!set.size || ro()) return;
    const sels = cm.listSelections(), lines = new Set();
    for (const m of [...set]) {
      const f = m.find();
      if (!f) { set.delete(m); continue; }
      const n = f.from.line;
      if (f.from.ch !== 0 || f.to.line !== n || f.to.ch !== lineLen(n) || cm.getLine(n) !== m._text) {
        m.clear();
        continue;
      }
      if (!sels.some(r => r.from().line <= n && r.to().line >= n)) lines.add(n);
    }
    if (!lines.size) return;
    busy = true;
    try {
      cm.operation(() => { for (const n of [...lines].sort((a, b) => b - a)) cm.replaceRange('', { line: n, ch: 0 }, { line: n, ch: lineLen(n) }, '+cleanup'); });
    } finally { busy = false; }
  }
  function onActivity() {
    if (busy) return;
    if (undone) { undone = false; for (const m of [...genSet()]) m.clear(); sweepClosers(); return; } // undo / redo never trigger edits
    sweepClosers();
  }
  // Navigation alone must never dirty a saved file. Trim abandoned generated space only on a subsequent edit.
  function afterChanges(_cm, changes) {
    if (busy || changes.some(change => ['undo', 'redo', 'setValue'].includes(change.origin))) return;
    cleanGenerated();
  }
  function isAutoPair(p) {
    const line = cm.getLine(p.line), open = line[p.ch - 1], close = line[p.ch];
    return p.ch > 0 && !!open && PAIRS[open] === close && !!autoCloserAt(p);
  }

  /* indentation of a new line */
  // The indentation of the line a break at (n, ch) starts: the line's own indentation up to the cursor, one level deeper
  // after an opening bracket (or a Python block header, or a case label), and, when the text after the cursor starts
  // with a closing bracket that does not close what was just opened, one level back. `at` is where `rest` begins.
  function lineContext(n, ch, rest, at = null) {
    const lg = L(), c = cfg(), u = unit();
    let base = leading(cm.getLine(n)).slice(0, ch), extra = '', sandwich = false;
    if (lg) {
      const code = codeBefore(n, ch).replace(/\s+$/, ''), last = code.slice(-1);
      if (OPENERS[last]) { extra = u; sandwich = rest.replace(/^[ \t]+/, '')[0] === OPENERS[last]; }
      else if (lg === 'python') {
        // A trailing comment after the colon ends the block header as far as Enter is concerned.
        if (last === ':' && PY_BLOCK.test(code) && !lineKinds(n).slice(0, ch).includes('m')) extra = u;
      } else {
        // VS Code's C / C++ rules keep the line after a case label at the label's indentation.
        if (/^(?:java|js|ts|go)$/.test(lg) && C_LABEL.test(code)) extra = u;
        if (!extra && /^(?:c|cpp|java|js|ts)$/.test(lg)) {
          if (isUnbracedHeader(code) && /^(?:js|ts)$/.test(lg)) extra = u;
          else if (!rest.trim()) base = unbracedExit(n, ch, code, base);
        }
      }
      if (!sandwich && at) {
        const skip = /^[ \t]*/.exec(rest)[0].length;
        if (CLOSERS.has(rest[skip]) && lineKinds(at.line)[at.ch + skip] === 'c') {
          base = makeIndent(Math.max(0, visualColumn(base + extra, c.tabSize) - c.size), c.useTabs, c.tabSize);
          extra = '';
        }
      }
    }
    return { base, extra, sandwich };
  }
  /* unbraced if / for / while / else: the one statement body is indented, and the line after it returns to the parent */
  const codeLine = n => codeBefore(n, cm.getLine(n).length).replace(/\s+$/, '');
  const indentOf = n => visualColumn(leading(cm.getLine(n)), cfg().tabSize);
  function isUnbracedHeader(code) {
    if (/^\s*(?:\}\s*)?(?:else|do)$/.test(code)) return true;
    const m = /^\s*(?:\}\s*)?(?:else\s+)?(?:if|for|while)\b(?:\s+constexpr)?\s*\(/.exec(code);
    if (!m) return false;
    let depth = 1;
    for (let i = m[0].length; i < code.length; i++) {
      if (code[i] === '(') depth++;
      else if (code[i] === ')' && --depth === 0) return i === code.length - 1;
    }
    return false;
  }
  function prevCodeLine(n) { // nearest line above with code on it (blank and comment-only lines are skipped)
    for (let k = n - 1, seen = 0; k >= 0 && seen < 200; k--, seen++) if (codeLine(k).trim()) return k;
    return -1;
  }
  function unbracedExit(n, ch, code, base) {
    const text = cm.getLine(n), lead = leading(text), last = code.slice(-1);
    if (ch < lead.length) return base;
    let depth = 0;
    for (const c of code) { if (OPENERS[c]) depth++; else if (CLOSERS.has(c)) depth--; }
    if (depth !== 0) return base;
    let cur = n;
    if (last === '}' && code.trimStart()[0] === '}' && text[lead.length] === '}') { // a block that was itself the body
      cur = findOpener({ line: n, ch: lead.length }, '}');
      if (cur < 0) return base;
    } else if (last !== ';') return base;
    let moved = false;
    for (let k = 0; k < 50; k++) {
      const p = prevCodeLine(cur);
      if (p < 0 || !isUnbracedHeader(codeLine(p)) || indentOf(p) >= indentOf(cur)) break;
      cur = p; moved = true;
    }
    return moved ? leading(cm.getLine(cur)) : base;
  }
  function findOpener(p, closer) { // line of the bracket that `closer` closes, skipping strings and comments
    const open = { ')': '(', ']': '[', '}': '{' }[closer];
    let depth = 0;
    for (let n = p.line, seen = 0; n >= 0 && seen < 1500; n--, seen++) {
      const text = cm.getLine(n), kinds = lineKinds(n);
      for (let i = (n === p.line ? p.ch : text.length) - 1; i >= 0; i--) {
        if (kinds[i] !== 'c') continue;
        if (text[i] === closer) depth++;
        else if (text[i] === open) { if (depth === 0) return n; depth--; }
      }
    }
    return -1;
  }

  /* shift lines one indent stop */
  function shiftLine(n, dir) {
    const text = cm.getLine(n), c = cfg(), lead = leading(text);
    if (dir > 0) {
      if (blank(text)) return;
      const col = visualColumn(lead, c.tabSize), pure = c.useTabs ? /^\t*$/.test(lead) : !lead.includes('\t');
      if (col % c.size === 0 && pure) cm.replaceRange(unit(), { line: n, ch: 0 }, undefined, 'indent');
      else cm.replaceRange(makeIndent((Math.floor(col / c.size) + 1) * c.size, c.useTabs, c.tabSize), { line: n, ch: 0 }, { line: n, ch: lead.length }, 'indent');
      return;
    }
    if (!lead) return;
    const col = visualColumn(lead, c.tabSize), target = Math.max(0, col % c.size === 0 ? col - c.size : col - (col % c.size));
    const want = makeIndent(target, c.useTabs, c.tabSize);
    let p = 0; while (p < lead.length && p < want.length && lead[p] === want[p]) p++;
    cm.replaceRange(want.slice(p), { line: n, ch: p }, { line: n, ch: lead.length }, 'outdent');
  }
  // A selection edge at column 0 of a shifted line stays at column 0 (the selection grows to take in the new indent);
  // every other edge moves with its text.
  function shiftLines(lines, dir) {
    const before = cm.listSelections(), primary = primaryIndex(before), set = new Set(lines);
    cm.operation(() => {
      for (const n of lines) shiftLine(n, dir);
      const after = cm.listSelections();
      if (after.length !== before.length) return;
      const keep = (old, now) => (old.ch === 0 && set.has(old.line) ? { line: old.line, ch: 0 } : now);
      cm.setSelections(after.map((r, i) => (before[i].empty() ? { anchor: r.anchor, head: r.head }
        : { anchor: keep(before[i].anchor, r.anchor), head: keep(before[i].head, r.head) })), primary, { scroll: false });
    });
  }

  /* keys */
  function tabKey() {
    if (ro() || composing || defer('Tab')) return Pass;
    const ranges = cm.listSelections();
    if (ranges.some(r => r.from().line !== r.to().line)) { shiftLines(linesOf(ranges), 1); return; }
    const c = cfg();
    const edits = ranges.map(r => {
      const f = r.from(), col = visualColumn(cm.getLine(f.line).slice(0, f.ch), c.tabSize);
      return { from: f, to: r.to(), text: c.useTabs ? '\t' : ' '.repeat(c.size - (col % c.size)) };
    });
    if (!applyEdits(edits, 'indent')) return Pass;
  }
  function shiftTabKey() {
    if (ro() || composing || defer('Shift-Tab')) return Pass;
    shiftLines(linesOf(cm.listSelections()), -1);
  }

  function enterKey() {
    if (ro() || composing || defer('Enter')) return Pass;
    const ranges = cm.listSelections();
    const edits = ranges.map(r => {
      const f = r.from(), t = r.to();
      // Like VS Code, whitespace on either side of the break stays where it is.
      const rest = cm.getLine(t.line).slice(t.ch), doc = docCommentEdit(f, t, rest);
      if (doc) return doc;
      const { base, extra, sandwich } = lineContext(f.line, f.ch, rest, t);
      // Leaving a line that holds only the indentation we generated removes that indentation.
      const wipe = r.empty() && genWhole(f.line);
      return {
        from: wipe ? { line: f.line, ch: 0 } : f, to: wipe ? { line: f.line, ch: lineLen(f.line) } : t,
        text: sandwich ? '\n' + base + extra + '\n' + base : '\n' + base + extra, gen: (base + extra).length,
        finish: sandwich ? (a, b) => { const p = { line: b.line - 1, ch: (base + extra).length }; return { anchor: p, head: p }; } : undefined,
      };
    });
    const sels = applyEdits(edits, '+input', true);
    if (!sels) return Pass;
    sels.forEach((s, i) => { if (edits[i].gen > 0 && s.head.ch === edits[i].gen) markGenerated(s.head.line, edits[i].gen); });
  }
  // "/**" then Enter opens a doc comment: " * " on the new line, and the closing " */" below when it was already there.
  function docCommentEdit(f, t, rest) {
    if (!/^(?:js|ts)$/.test(L() || '')) return null;
    const m = /^([ \t]*)\/\*\*(?!\/)(?:[^*]|\*(?!\/))*$/.exec(cm.getLine(f.line).slice(0, f.ch));
    if (!m || lineKinds(f.line)[m[1].length] === 'c' || lineKinds(f.line)[m[1].length] === 's') return null;
    const base = m[1], star = base + ' * ';
    if (/^[ \t]*\*\/[ \t]*$/.test(rest)) {
      return {
        from: f, to: { line: t.line, ch: lineLen(t.line) }, text: '\n' + star + '\n' + base + ' */',
        finish: a => { const p = { line: a.line + 1, ch: star.length }; return { anchor: p, head: p }; },
      };
    }
    return { from: f, to: t, text: '\n' + star };
  }

  function backspaceKey() {
    if (ro() || composing) return Pass;
    const ranges = cm.listSelections(), c = cfg();
    let touched = false;
    // The spans to delete, computed up front. The selection is never replaced by the span, so undo restores the caret.
    const spans = ranges.map(r => {
      if (!r.empty()) return { from: r.from(), to: r.to() };
      const p = r.head, text = cm.getLine(p.line), before = text.slice(0, p.ch);
      if (isAutoPair(p)) { touched = true; return { from: { line: p.line, ch: p.ch - 1 }, to: { line: p.line, ch: p.ch + 1 } }; }
      if (before && blank(before) && before.endsWith(' ')) { // inside the indentation: back to the previous stop
        const col = visualColumn(before, c.tabSize), run = /( +)$/.exec(before)[1].length, back = Math.min(run, col % c.size || c.size);
        if (back > 1) { touched = true; return { from: { line: p.line, ch: p.ch - back }, to: p }; }
      }
      if (p.ch > 0) {
        const lo = text.charCodeAt(p.ch - 1), hi = p.ch > 1 ? text.charCodeAt(p.ch - 2) : 0;
        const w = lo >= 0xDC00 && lo <= 0xDFFF && hi >= 0xD800 && hi <= 0xDBFF ? 2 : 1;
        return { from: { line: p.line, ch: p.ch - w }, to: p };
      }
      return p.line > 0 ? { from: { line: p.line - 1, ch: lineLen(p.line - 1) }, to: p } : null;
    });
    if (!touched) return Pass;
    // Several cursors may delete through the same indentation or selected range.
    // Apply each original character's deletion once, before offsets can shift into source text.
    const deletions = spans.filter(s => s && cmp(s.from,s.to) < 0).sort((a,b) => cmp(a.from,b.from));
    const merged = [];
    for (const span of deletions) {
      const previous = merged[merged.length - 1];
      if (previous && cmp(span.from,previous.to) <= 0) {
        if (cmp(span.to,previous.to) > 0) previous.to = span.to;
      } else merged.push(span);
    }
    cm.operation(() => {
      for (let i = merged.length - 1; i >= 0; i--) cm.replaceRange('', merged[i].from, merged[i].to, '+delete');
    });
  }

  /* typed characters: brackets, quotes, electric closers, python else: */
  function surroundEdit(open, close, r) { // the surrounded text stays selected, always with the anchor at its start
    return {
      from: r.from(), to: r.to(), text: open + cm.getRange(r.from(), r.to()) + close,
      finish: (f, t) => ({ anchor: { line: f.line, ch: f.ch + open.length }, head: { line: t.line, ch: t.ch - close.length } }),
    };
  }
  function colonEdit(r) { // python: "else:" typed at the body's indentation moves back to its if / for / try
    const p = r.head, before = cm.getLine(p.line).slice(0, p.ch);
    const m = /^([ \t]*)(else|elif\b.*|except\b.*|finally)$/.exec(before);
    if (!m || lineKinds(p.line)[p.ch - 1] !== 'c') return null;
    const owner = PY_OWNER[/^\w+/.exec(m[2])[0]], col = visualColumn(m[1], tabSize());
    for (let n = p.line - 1; n >= 0 && n > p.line - 400; n--) {
      const s = cm.getLine(n);
      if (blank(s) || /^\s*#/.test(s)) continue;
      const lead = leading(s);
      if (visualColumn(lead, tabSize()) >= col) continue;
      return owner.test(s.slice(lead.length)) && lead !== m[1] ? { from: { line: p.line, ch: 0 }, to: p, text: lead + before.slice(m[1].length) + ':' } : null;
    }
    return null;
  }
  function planChar(ch, r, ranges) {
    const lg = L(), close = PAIRS[ch];
    if (ch === ':') return lg === 'python' && r.empty() ? colonEdit(r) : null;
    if (close && !r.empty()) return surroundEdit(ch, close, r);
    if (!r.empty() || !lg) return null;
    const p = r.head, line = cm.getLine(p.line), next = line[p.ch] || '', prev = line[p.ch - 1] || '';
    if ((CLOSERS.has(ch) || QUOTES.has(ch)) && next === ch) {
      const mark = autoCloserAt(p);
      if (mark) return { from: p, to: { line: p.line, ch: p.ch + 1 }, text: ch, over: true, mark };
    }
    if (CLOSERS.has(ch)) { // electric: a closing bracket typed in the indentation lines up with its opener
      const before = line.slice(0, p.ch);
      if (!blank(before) || inside(p) || ranges.filter(x => x.from().line === p.line).length > 1) return null;
      const n = findOpener(p, ch);
      if (n < 0) return null;
      const target = leading(cm.getLine(n));
      return target === before ? null : { from: { line: p.line, ch: 0 }, to: p, text: target + ch };
    }
    if (!close) return null;
    if (ch === '`' && !/^(js|ts|go)$/.test(lg)) return null;
    if (QUOTES.has(ch)) {
      const prefix = lg === 'python' && /(?:^|[^\w$])[rbfuRBFU]{1,2}$/.test(line.slice(0, p.ch));
      if ((/[\w$]/.test(prev) && !prefix) || prev === ch || (ch === "'" && lg === 'rust')) return null;
    }
    if (inside(p) || (next && !/[\s)\]};,:]/.test(next))) return null;
    return { from: p, to: p, text: ch + close, pair: true, finish: (f, t) => { const q = { line: t.line, ch: t.ch - close.length }; return { anchor: q, head: q }; } };
  }
  const typed = ch => () => {
    if (ro() || composing) return Pass;
    const ranges = cm.listSelections(), plans = ranges.map(r => planChar(ch, r, ranges));
    if (!plans.some(Boolean)) return Pass;
    if (plans.every(e => e && e.over)) { // only stepping over closers: no change to the text
      for (const e of plans) e.mark.clear();
      cm.setSelections(plans.map(e => ({ anchor: e.to, head: e.to })), primaryIndex(ranges), { origin: '+input' });
      return;
    }
    for (const e of plans) if (e && e.over) e.mark.clear();
    const sels = applyEdits(plans.map((e, i) => e || { from: ranges[i].from(), to: ranges[i].to(), text: ch }), '+input', plans.some(e => e && e.pair));
    if (!sels) return Pass;
    plans.forEach((e, i) => { if (e && e.pair) trackCloser(sels[i].head); });
  };

  /* commands */
  function toggleComment() {
    const tok = lineComment(L()), blk = tok ? null : blockComment(L());
    if ((!tok && !blk) || ro()) return Pass;
    const lines = linesOf(cm.listSelections()), filled = lines.filter(n => !blank(cm.getLine(n))), target = filled.length ? filled : lines;
    if (blk) { // only block comments exist (CSS …): each line is wrapped on its own, inside its indentation
      const [o, c] = blk, wrapped = new RegExp('^[ \\t]*' + o.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&') + '.*' + c.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&') + '[ \\t]*$');
      const uncomment = target.every(n => wrapped.test(cm.getLine(n)));
      cm.operation(() => {
        for (const n of target) {
          const text = cm.getLine(n), at = leading(text).length, end = text.replace(/[ \t]+$/, '').length;
          if (uncomment) {
            const tail = end - c.length - (text[end - c.length - 1] === ' ' ? 1 : 0);
            cm.replaceRange('', { line: n, ch: tail }, { line: n, ch: end }, 'toggleComment');
            cm.replaceRange('', { line: n, ch: at }, { line: n, ch: at + o.length + (text[at + o.length] === ' ' ? 1 : 0) }, 'toggleComment');
          } else {
            cm.replaceRange(' ' + c, { line: n, ch: end }, undefined, 'toggleComment');
            cm.replaceRange(o + ' ', { line: n, ch: at }, undefined, 'toggleComment');
          }
        }
      });
      return;
    }
    const re =new RegExp('^[ \\t]*' + tok.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&'));
    const uncomment = target.every(n => re.test(cm.getLine(n)));
    cm.operation(() => {
      if (uncomment) {
        for (const n of target) {
          const text = cm.getLine(n), at = leading(text).length;
          cm.replaceRange('', { line: n, ch: at }, { line: n, ch: at + tok.length + (text[at + tok.length] === ' ' ? 1 : 0) }, 'toggleComment');
        }
        return;
      }
      let common = leading(cm.getLine(target[0]));
      for (const n of target) { const lead = leading(cm.getLine(n)); let i = 0; while (i < common.length && i < lead.length && common[i] === lead[i]) i++; common = common.slice(0, i); }
      for (const n of target) cm.replaceRange(tok + ' ', { line: n, ch: common.length }, undefined, 'toggleComment');
    });
  }

  function moveLines(dir) {
    if (ro()) return Pass;
    const ranges = cm.listSelections(), last = cm.lastLine(), blocks = blocksOf(ranges);
    const moves = blocks.map(b => (dir < 0 ? b.s > 0 : b.raw < last));
    if (!moves.some(Boolean)) return;
    const sels = ranges.map(r => {
      const d = moves[blocks.findIndex(b => r.from().line >= b.s && r.from().line <= b.e)] ? dir : 0;
      return { anchor: { line: r.anchor.line + d, ch: r.anchor.ch }, head: { line: r.head.line + d, ch: r.head.ch } };
    });
    cm.operation(() => {
      // Only the one neighbouring line changes places, so marks and diagnostics inside the moved lines stay put.
      for (let i = blocks.length - 1; i >= 0; i--) {
        if (!moves[i]) continue;
        const b = blocks[i];
        if (dir < 0) {
          const above = cm.getLine(b.s - 1);
          if (b.e < cm.lastLine()) cm.replaceRange(above + '\n', { line: b.e + 1, ch: 0 }, undefined, 'moveLines');
          else cm.replaceRange('\n' + above, { line: b.e, ch: lineLen(b.e) }, undefined, 'moveLines');
          cm.replaceRange('', { line: b.s - 1, ch: 0 }, { line: b.s, ch: 0 }, 'moveLines');
        } else {
          cm.replaceRange(cm.getLine(b.e + 1) + '\n', { line: b.s, ch: 0 }, undefined, 'moveLines');
          cm.replaceRange('', { line: b.e + 1, ch: lineLen(b.e + 1) }, { line: b.e + 2, ch: lineLen(b.e + 2) }, 'moveLines');
        }
      }
      cm.setSelections(sels, primaryIndex(ranges));
    });
  }

  function copyLines(dir) {
    if (ro()) return Pass;
    const ranges = cm.listSelections(), blocks = blocksOf(ranges);
    const sels = ranges.map(r => {
      const i = blocks.findIndex(b => r.from().line >= b.s && r.from().line <= b.e);
      let d = 0; for (let k = 0; k < i; k++) d += blocks[k].e - blocks[k].s + 1;
      if (dir > 0) d += blocks[i].e - blocks[i].s + 1; // down: the selection goes to the new lower copy
      return { anchor: { line: r.anchor.line + d, ch: r.anchor.ch }, head: { line: r.head.line + d, ch: r.head.ch } };
    });
    cm.operation(() => {
      for (let i = blocks.length - 1; i >= 0; i--) {
        const b = blocks[i], text = blockText(b);
        if (dir < 0) cm.replaceRange(text + '\n', { line: b.s, ch: 0 }, undefined, 'copyLines');
        else cm.replaceRange('\n' + text, { line: b.e, ch: lineLen(b.e) }, undefined, 'copyLines');
      }
      cm.setSelections(sels, primaryIndex(ranges));
    });
  }

  function deleteLines() {
    if (ro()) return Pass;
    const ranges = cm.listSelections(), blocks = blocksOf(ranges);
    cm.operation(() => {
      for (let i = blocks.length - 1; i >= 0; i--) {
        const b = blocks[i];
        if (b.e < cm.lastLine()) cm.replaceRange('', { line: b.s, ch: 0 }, { line: b.e + 1, ch: 0 }, 'deleteLines');
        else if (b.s > 0) cm.replaceRange('', { line: b.s - 1, ch: lineLen(b.s - 1) }, { line: b.e, ch: lineLen(b.e) }, 'deleteLines');
        else cm.replaceRange('', { line: 0, ch: 0 }, { line: b.e, ch: lineLen(b.e) }, 'deleteLines');
      }
      let removed = 0;
      const cursors = blocks.map(b => {
        const r = ranges.find(x => x.from().line >= b.s && x.from().line <= b.e), line = Math.min(b.s - removed, cm.lastLine());
        removed += b.e - b.s + 1;
        return { line, ch: Math.min(r.head.ch, lineLen(line)) };
      });
      cm.setSelections(cursors.map(p => ({ anchor: p, head: p })), 0);
    });
  }

  function insertLine(below) {
    if (ro()) return Pass;
    const seen = new Set(), edits = [];
    // Below: Enter at the end of the line. Above: Enter at the end of the line before it, so the indentation follows
    // that line (and the first line gets a bare line break with the cursor staying on the new empty line).
    for (const r of cm.listSelections()) {
      const [s, e] = lineSpan(r), n = below ? e : s;
      if (seen.has(n)) continue;
      seen.add(n);
      if (!below && n === 0) {
        edits.push({ from: { line: 0, ch: 0 }, to: { line: 0, ch: 0 }, text: '\n', finish: a => ({ anchor: a, head: a }) });
        continue;
      }
      const at = below ? n : n - 1, end = { line: at, ch: lineLen(at) }, { base, extra } = lineContext(at, end.ch, '');
      edits.push({ from: end, to: end, text: '\n' + base + extra, gen: (base + extra).length });
    }
    edits.sort((a, b) => cmp(a.from, b.from));
    const sels = applyEdits(edits, 'insertLine');
    if (!sels) return Pass;
    sels.forEach((s, i) => { if (edits[i].gen > 0 && s.head.ch === edits[i].gen) markGenerated(s.head.line, edits[i].gen); });
  }

  // Unicode word boundaries: letters (Chinese included), numbers, marks, "_" and "$" make up a word.
  const WORD_CH = /^[\p{L}\p{N}\p{M}_$]$/u;
  const isWordCh = c => !!c && WORD_CH.test(c);
  function cpBefore(s, i) {
    if (i <= 0) return '';
    const lo = s.charCodeAt(i - 1), hi = i > 1 ? s.charCodeAt(i - 2) : 0;
    return lo >= 0xDC00 && lo <= 0xDFFF && hi >= 0xD800 && hi <= 0xDBFF ? s.slice(i - 2, i) : s[i - 1];
  }
  const cpAfter = (s, i) => (i >= s.length || i < 0 ? '' : String.fromCodePoint(s.codePointAt(i)));
  function wordAt(p) {
    const s = cm.getLine(p.line);
    let a = p.ch, b = p.ch;
    while (isWordCh(cpBefore(s, a))) a -= cpBefore(s, a).length;
    while (isWordCh(cpAfter(s, b))) b += cpAfter(s, b).length;
    return a < b ? { anchor: { line: p.line, ch: a }, head: { line: p.line, ch: b } } : null;
  }

  function selectNext() { // Ctrl-D
    const ranges = cm.listSelections(), primary = primaryIndex(ranges), cur = ranges[primary], d = doc();
    if (ranges.every(r => r.empty())) { // first press: the word under each cursor
      const words = ranges.map(r => wordAt(r.head));
      if (!words[primary]) return;
      cm.setSelections(words.map((w, i) => (w ? { anchor: w.anchor, head: w.head } : { anchor: ranges[i].anchor, head: ranges[i].head })), primary);
      nextOccurrence = { text: cm.getRange(words[primary].anchor, words[primary].head), whole: true };
      return;
    }
    const needle = cm.getRange(cur.from(), cur.to());
    if (!needle) return;
    const whole = !!nextOccurrence && nextOccurrence.whole && nextOccurrence.text === needle;
    const text = cm.getValue(), start = d.indexFromPos(cur.to());
    const taken = ranges.map(r => [d.indexFromPos(r.from()), d.indexFromPos(r.to())]);
    const ok = i => (!whole || (!isWordCh(cpBefore(text, i)) && !isWordCh(cpAfter(text, i + needle.length)))) && !taken.some(([a, b]) => i < b && a < i + needle.length);
    let hit = -1;
    for (let i = text.indexOf(needle, start); i >= 0 && hit < 0; i = text.indexOf(needle, i + 1)) if (ok(i)) hit = i;
    for (let i = hit < 0 ? text.indexOf(needle) : -1; i >= 0 && i < start && hit < 0; i = text.indexOf(needle, i + 1)) if (ok(i)) hit = i;
    if (hit < 0) return;
    const a = d.posFromIndex(hit), b = d.posFromIndex(hit + needle.length);
    nextOccurrence = { text: needle, whole };
    cm.setSelections([...ranges.map(r => ({ anchor: r.anchor, head: r.head })), { anchor: a, head: b }], ranges.length);
    cm.scrollIntoView(b);
  }

  // Home: first non-blank character, then column 0, then back (inside the indentation it goes to the first character).
  function homeKey(extend) {
    if (cm.getOption('lineWrapping')) return Pass;
    const ranges = cm.listSelections();
    const next = ranges.map(r => {
      const h = r.head, text = cm.getLine(h.line), first = leading(text).length;
      const to = { line: h.line, ch: first === text.length || h.ch === first ? 0 : first };
      return { anchor: extend ? r.anchor : to, head: to };
    });
    cm.setSelections(next, primaryIndex(ranges));
  }

  const commands = {
    indent: () => tabKey(), outdent: () => shiftTabKey(), newline: () => enterKey(), toggleComment,
    moveLinesUp: () => moveLines(-1), moveLinesDown: () => moveLines(1),
    copyLinesUp: () => copyLines(-1), copyLinesDown: () => copyLines(1),
    deleteLines, insertLineBelow: () => insertLine(true), insertLineAbove: () => insertLine(false), selectNextOccurrence: selectNext,
  };

  // Key names are written the way CodeMirror normalises them (Shift-Ctrl-Alt order) and normalised again to be safe.
  const raw = {
    Tab: tabKey, 'Shift-Tab': shiftTabKey, Enter: enterKey, Backspace: backspaceKey,
    "'('": typed('('), "'['": typed('['), "'{'": typed('{'), "'\"'": typed('"'), "'''": typed("'"), "'`'": typed('`'),
    "')'": typed(')'), "']'": typed(']'), "'}'": typed('}'), "':'": typed(':'),
    Home: () => homeKey(false), 'Shift-Home': () => homeKey(true),
    'Ctrl-/': toggleComment,
    'Alt-Up': commands.moveLinesUp, 'Alt-Down': commands.moveLinesDown,
    'Shift-Alt-Up': commands.copyLinesUp, 'Shift-Alt-Down': commands.copyLinesDown,
    'Shift-Ctrl-K': deleteLines, 'Ctrl-Enter': commands.insertLineBelow, 'Shift-Ctrl-Enter': commands.insertLineAbove,
    'Ctrl-D': selectNext,
  };
  const keys = CM.normalizeKeyMap ? CM.normalizeKeyMap(raw) : raw;
  cm.addKeyMap(keys, true); // bottom: the completion popup, snippet Tab and Esc in code-intel stay above; extraKeys stay below

  const onSwap = () => { nextOccurrence = null; activate(); };
  const onChange = (c, change) => {
    if (change.origin === 'undo' || change.origin === 'redo') undone = true;
    const st = docState.get(doc()); if (st && st.provisional && change.origin === 'setValue') redetect(); // like VS Code: guessed when content is loaded, not on every paste
  };
  cm.on('swapDoc', onSwap);
  cm.on('change', onChange);
  cm.on('cursorActivity', onActivity);
  cm.on('changes', afterChanges);
  activate();

  return {
    commands,
    getIndent: () => ({ ...cfg() }),
    setIndent, redetect: () => redetect(true),
    // For a closer inserted by someone else (completion): typing it steps over it, Backspace on the opener removes both.
    trackCloser(p) { const c = cm.getLine(p.line)[p.ch]; if (c && CLOSERS.has(c) && !autoCloserAt(p)) trackCloser(p); },
    dispose() {
      wrapEl.removeEventListener('compositionstart', onCompStart);
      wrapEl.removeEventListener('compositionend', onCompEnd);
      clearTimeout(composeTimer);
      cm.removeKeyMap(keys);
      cm.off('swapDoc', onSwap); cm.off('change', onChange); cm.off('cursorActivity', onActivity);
      cm.off('changes', afterChanges);
    },
  };
}
