// In-editor find / replace for CodeMirror 5. ES module, no dependencies.
// attachEditorFind(cm, { mount, button, prefix, lang }) -> { open, close, destroy, isOpen }
//
// Design note: match ranges are never cached across user actions. Every
// navigation / replace recomputes matches from the *current* document, so a
// stale range can never be written into an edited or swapped document.

const STR = {
  en: {
    find: 'Find', replace: 'Replace', prev: 'Previous match', next: 'Next match', close: 'Close',
    noMatch: 'No results', of: (i, n) => `${i} of ${n}`, count: n => `${n} found`,
    badRegex: 'Invalid regular expression', replaceOne: 'Replace', replaceAll: 'Replace All',
    replaceOneTip: 'Replace (Enter)', replaceAllTip: 'Replace All (Ctrl+Alt+Enter)',
    toggleReplace: 'Toggle replace', matchCase: 'Match case', wholeWord: 'Whole word',
    regex: 'Use regular expression', readonly: 'Read-only', replacedN: n => `${n} replaced`,
    tooMany: n => `Replace All not performed: more than ${n} matches. Nothing was changed. Narrow the search.`,
  },
  zh: {
    find: '查找', replace: '替换', prev: '上一个匹配', next: '下一个匹配', close: '关闭',
    noMatch: '未找到匹配项', of: (i, n) => `第 ${i} 项,共 ${n} 项`, count: n => `共 ${n} 项`,
    badRegex: '正则表达式无效', replaceOne: '替换', replaceAll: '全部替换',
    replaceOneTip: '替换 (Enter)', replaceAllTip: '全部替换 (Ctrl+Alt+Enter)',
    toggleReplace: '切换替换', matchCase: '区分大小写', wholeWord: '全字匹配',
    regex: '使用正则表达式', readonly: '只读', replacedN: n => `已替换 ${n} 处`,
    tooMany: n => `未执行全部替换:匹配超过 ${n} 处,文档未被修改。请缩小搜索范围。`,
  },
};

const MAX_MATCHES = 20000;
const WORD_CLASS = '[\\p{L}\\p{M}\\p{N}_]';
const isWordChar = ch => !!ch && /[\p{L}\p{M}\p{N}_]/u.test(ch);
const escapeRe = s => s.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');

function el(tag, attrs = {}, text) {
  const n = document.createElement(tag);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  if (text != null) n.textContent = text;
  return n;
}

export function attachEditorFind(cm, opts = {}) {
  const { mount, button } = opts;
  const prefix = opts.prefix || 'code';
  const L = () => (typeof opts.lang === 'function' && /^zh/i.test(String(opts.lang() || ''))) ? STR.zh : STR.en;
  const CMPass = (window.CodeMirror && window.CodeMirror.Pass) || { toString: () => 'CodeMirror.Pass' };
  const id = s => `${prefix}-find-${s}`;

  // ---------- DOM (all text via textContent / attributes) ----------
  const bar = mount;
  bar.classList.add('ef-find');
  bar.setAttribute('role', 'search');
  bar.dataset.efPrefix = prefix;
  bar.hidden = true;
  bar.textContent = '';

  const toggleRepl = el('button', { type: 'button', id: id('toggle-replace'), class: 'ef-btn ef-chevron', 'aria-expanded': 'false' }, '›');
  const input = el('input', { id: id('text'), type: 'search', spellcheck: 'false', autocomplete: 'off', class: 'ef-input' });
  const bCase = el('button', { type: 'button', id: id('case'), class: 'ef-btn ef-toggle', 'aria-pressed': 'false' }, 'Aa');
  const bWord = el('button', { type: 'button', id: id('word'), class: 'ef-btn ef-toggle', 'aria-pressed': 'false' }, 'ab');
  const bRegex = el('button', { type: 'button', id: id('regex'), class: 'ef-btn ef-toggle', 'aria-pressed': 'false' }, '.*');
  const result = el('span', { id: id('result'), class: 'ef-result', role: 'status', 'aria-live': 'polite' });
  const prev = el('button', { type: 'button', id: id('prev'), class: 'ef-btn' }, '↑');
  const next = el('button', { type: 'button', id: id('next'), class: 'ef-btn' }, '↓');
  const exit = el('button', { type: 'button', id: id('close'), class: 'ef-btn' }, '✕');
  const repInput = el('input', { id: id('replace'), type: 'text', spellcheck: 'false', autocomplete: 'off', class: 'ef-input' });
  const bOne = el('button', { type: 'button', id: id('replace-one'), class: 'ef-btn ef-text-btn' });
  const bAll = el('button', { type: 'button', id: id('replace-all'), class: 'ef-btn ef-text-btn' });

  const rowFind = el('div', { class: 'ef-row ef-row-find' });
  const fieldFind = el('div', { class: 'ef-field' });
  fieldFind.append(input, bCase, bWord, bRegex);
  rowFind.append(fieldFind, result, prev, next, exit);
  const rowRepl = el('div', { class: 'ef-row ef-row-replace' });
  const fieldRepl = el('div', { class: 'ef-field' });
  fieldRepl.append(repInput);
  rowRepl.append(fieldRepl, bOne, bAll);
  const rows = el('div', { class: 'ef-rows' });
  rows.append(rowFind, rowRepl);
  bar.append(toggleRepl, rows);

  let replaceOpen = false;
  const state = { caseSensitive: false, word: false, regex: false };
  let origin = null;       // index where "fresh" typing searches start
  let invalid = false;
  let timer = 0;

  const readOnly = () => !!cm.getOption('readOnly');

  function applyLabels() {
    const s = L();
    const lab = (n, text) => { n.setAttribute('aria-label', text); n.title = text; };
    input.placeholder = s.find; input.setAttribute('aria-label', s.find);
    repInput.placeholder = s.replace; repInput.setAttribute('aria-label', s.replace);
    lab(prev, s.prev); lab(next, s.next); lab(exit, s.close);
    lab(bCase, s.matchCase + ' (Alt+C)'); lab(bWord, s.wholeWord + ' (Alt+W)'); lab(bRegex, s.regex + ' (Alt+R)');
    lab(toggleRepl, s.toggleReplace);
    bOne.textContent = s.replaceOne; bAll.textContent = s.replaceAll;
    bOne.title = s.replaceOneTip; bAll.title = s.replaceAllTip;
    bOne.setAttribute('aria-label', s.replaceOne); bAll.setAttribute('aria-label', s.replaceAll);
    if (button) { button.textContent = s.find; button.setAttribute('aria-label', s.find); }
  }

  function syncReplaceVisibility() {
    const ro = readOnly();
    const show = replaceOpen && !ro;
    rowRepl.hidden = !show;
    toggleRepl.hidden = ro;
    toggleRepl.setAttribute('aria-expanded', String(show));
    bar.classList.toggle('ef-replace-open', show);
    bar.classList.toggle('ef-readonly', ro);
  }

  // ---------- matching ----------
  // Returns { re } or { error } or { empty }.
  function buildRegex() {
    const q = input.value;
    if (!q) return { empty: true };
    let src;
    if (state.regex) {
      src = q;
      if (state.word) src = `(?<!${WORD_CLASS})(?:${src})(?!${WORD_CLASS})`;
    } else {
      src = escapeRe(q);
      if (state.word) {
        const chars = Array.from(q);
        if (isWordChar(chars[0])) src = `(?<!${WORD_CLASS})${src}`;
        if (isWordChar(chars[chars.length - 1])) src = `${src}(?!${WORD_CLASS})`;
      }
    }
    const flags = 'gu' + (state.caseSensitive ? '' : 'i') + (state.regex ? 'm' : '');
    try { return { re: new RegExp(src, flags) }; } catch (e) { /* fall through */ }
    if (state.regex && !state.word) {
      // Legacy (non-unicode) syntax such as "\-" is rejected by the u flag.
      try { return { re: new RegExp(src, flags.replace('u', '')) }; } catch (e) { /* invalid */ }
    }
    return { error: true };
  }

  // Capture positions in UTF-16 offsets, including anchors and zero-width assertions.
  function collect(text, re) {
    const out = [];
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text))) {
      if (out.length >= MAX_MATCHES) { out.truncated = true; break; } // more matches exist than we track
      out.push({ start: m.index, end: m.index + m[0].length, m });
      if (!m[0].length) re.lastIndex += re.unicode && text.codePointAt(re.lastIndex) > 0xffff ? 2 : 1;
    }
    return out;
  }

  function expand(match) {
    const rep = repInput.value;
    if (!state.regex) return rep;
    const m = match.m;
    let out = '';
    for (let i = 0; i < rep.length; i++) {
      const c = rep[i];
      if (c === '$') {
        const n = rep[i + 1];
        if (n === '$') { out += '$'; i++; continue; }
        if (n === '&') { out += m[0]; i++; continue; }
        if (n === '<' && m.groups) {
          const e = rep.indexOf('>', i + 2);
          if (e > 0) {
            const name = rep.slice(i + 2, e);
            if (name in m.groups) { out += m.groups[name] ?? ''; i = e; continue; }
          }
        }
        const d = /^\d{1,2}/.exec(rep.slice(i + 1));
        if (d) {
          let num = d[0];
          if (+num >= m.length && num.length === 2) num = num[0];
          if (+num > 0 && +num < m.length) { out += m[+num] ?? ''; i += num.length; continue; }
        }
        out += c;
      } else if (c === '\\') {
        const n = rep[i + 1];
        if (n === 'n') { out += '\n'; i++; }
        else if (n === 't') { out += '\t'; i++; }
        else if (n === '\\') { out += '\\'; i++; }
        else out += c;
      } else out += c;
    }
    return out;
  }

  const snapshot = () => {
    const b = buildRegex();
    if (!b.re) return { ...b, matches: [], text: '' };
    const text = cm.getValue('\n');
    return { re: b.re, text, matches: collect(text, b.re) };
  };

  const idxOf = pos => cm.indexFromPos(pos);

  function selRange() {
    const a = idxOf(cm.getCursor('from')), b = idxOf(cm.getCursor('to'));
    return [a, b];
  }

  // ---------- status ----------
  function setResult(text, cls) {
    result.textContent = text;
    result.classList.toggle('ef-none', cls === 'none');
    input.classList.toggle('ef-invalid', cls === 'invalid');
    input.setAttribute('aria-invalid', cls === 'invalid' ? 'true' : 'false');
  }

  function updateStatus(snap = snapshot(), lineHint) {
    invalid = !!snap.error;
    const s = L();
    delete result.dataset.line;
    if (snap.empty) return setResult('');
    if (snap.error) return setResult(s.badRegex, 'invalid');
    const n = snap.matches.length;
    if (!n) return setResult(s.noMatch, 'none');
    const [a, b] = selRange();
    const cur = snap.matches.findIndex(x => x.start === a && x.end === b);
    const total = snap.matches.truncated ? `${MAX_MATCHES}+` : n;
    if (cur >= 0) {
      setResult(s.of(cur + 1, total));
      result.dataset.line = String(cm.posFromIndex(snap.matches[cur].start).line + 1);
    } else setResult(s.count(total));
  }

  // ---------- navigation ----------
  function select(snapMatch) {
    const from = cm.posFromIndex(snapMatch.start), to = cm.posFromIndex(snapMatch.end);
    cm.setSelection(from, to);
    cm.scrollIntoView({ from, to }, 35);
  }

  // dir: 1 forward, -1 backward. fromIdx: search boundary (defaults to selection edge).
  function go(dir, fresh = false) {
    if (bar.hidden) { open(); return; }
    const snap = snapshot();
    if (!snap.matches.length) { updateStatus(snap); return; }
    const [a, b] = selRange();
    const ms = snap.matches;
    let hit;
    if (fresh) {
      const o = origin == null ? a : origin;
      hit = ms.find(m => m.start >= o) || ms[0];
    } else if (dir > 0) {
      hit = ms.find(m => m.start >= b && !(m.start === a && m.end === b)) || ms[0];
    } else {
      for (let i = ms.length - 1; i >= 0; i--) if (ms[i].start < a) { hit = ms[i]; break; }
      hit = hit || ms[ms.length - 1];
    }
    select(hit);
    updateStatus(snap);
  }

  // ---------- replace ----------
  function replaceCurrent() {
    if (readOnly()) return;
    const snap = snapshot();
    if (!snap.matches.length) { updateStatus(snap); return; }
    const [a, b] = selRange();
    // Only replace if the selection is *exactly* a match in the current document.
    const cur = snap.matches.find(m => m.start === a && m.end === b);
    if (!cur) { go(1); return; }
    const from = cm.posFromIndex(cur.start), to = cm.posFromIndex(cur.end);
    const text = expand(cur);
    cm.replaceRange(text, from, to, 'ef-replace');
    const after = cm.getCursor('to');
    cm.setCursor(after);
    origin = null;
    go(1);
    if (!snapshot().matches.length) updateStatus();
  }

  function replaceAll() {
    if (readOnly()) { setResult(L().readonly, 'none'); return; }
    const snap = snapshot();
    if (!snap.matches.length) { updateStatus(snap); return; }
    const ms = snap.matches;
    // Bounded for performance: never apply a partial "Replace All". Refuse before any edit.
    if (ms.truncated) {
      clearTimeout(timer);
      setResult(L().tooMany(MAX_MATCHES), 'none');
      delete result.dataset.line;
      return;
    }
    const reps = ms.map(expand);
    const first = ms[0].start, last = ms[ms.length - 1].end;
    // Build only the affected span, preserving every non-match character.
    let out = '', pos = first;
    ms.forEach((m, i) => { out += snap.text.slice(pos, m.start) + reps[i]; pos = m.end; });
    const changed = out !== snap.text.slice(first, last);
    const map = i => {
      let d = 0;
      for (let k = 0; k < ms.length; k++) {
        const m = ms[k];
        if (m.end <= i) d += reps[k].length - (m.end - m.start);
        else if (m.start < i) return m.start + d + reps[k].length;
        else break;
      }
      return i + d;
    };
    const anchor = idxOf(cm.getCursor('anchor')), head = idxOf(cm.getCursor('head'));
    if (changed) {
      cm.operation(() => {
        cm.replaceRange(out, cm.posFromIndex(first), cm.posFromIndex(last), 'ef-replace'); // single history event
        cm.setSelection(cm.posFromIndex(map(anchor)), cm.posFromIndex(map(head)));
      });
    }
    origin = null;
    setResult(L().replacedN(ms.length));
    delete result.dataset.line;
    scheduleStatus(true);
  }

  // ---------- open / close ----------
  function open(withReplace) {
    const wasHidden = bar.hidden;
    if (typeof withReplace === 'boolean' && withReplace && !readOnly()) replaceOpen = true;
    bar.hidden = false;
    syncReplaceVisibility();
    const selected = cm.getSelection();
    if (selected && !/[\r\n]/.test(selected)) input.value = selected;
    origin = idxOf(cm.getCursor('from'));
    if (withReplace === true && replaceOpen && !readOnly() && input.value) { repInput.focus(); repInput.select(); }
    else { input.focus(); input.select(); }
    if (wasHidden || selected) go(1, true); else updateStatus();
  }

  function close() {
    if (bar.hidden) return;
    bar.hidden = true;
    clearTimeout(timer);
    cm.focus();
  }

  function scheduleStatus(now) {
    clearTimeout(timer);
    const doc = cm.getDoc();
    timer = setTimeout(() => { if (!bar.hidden && cm.getDoc() === doc) updateStatus(); }, now ? 600 : 150);
  }

  // ---------- events ----------
  const on = (target, ev, fn, o) => { target.addEventListener(ev, fn, o); cleanups.push(() => target.removeEventListener(ev, fn, o)); };
  const cleanups = [];

  function toggle(key, btn) {
    state[key] = !state[key];
    btn.setAttribute('aria-pressed', String(state[key]));
    btn.classList.toggle('ef-on', state[key]);
    origin = idxOf(cm.getCursor('from'));
    go(1, true);
  }

  if (button) { button.hidden = false; on(button, 'click', () => open()); }
  on(exit, 'click', close);
  on(prev, 'click', () => go(-1));
  on(next, 'click', () => go(1));
  on(bCase, 'click', () => toggle('caseSensitive', bCase));
  on(bWord, 'click', () => toggle('word', bWord));
  on(bRegex, 'click', () => toggle('regex', bRegex));
  on(toggleRepl, 'click', () => { replaceOpen = !replaceOpen; syncReplaceVisibility(); (replaceOpen ? repInput : input).focus(); });
  on(bOne, 'click', replaceCurrent);
  on(bAll, 'click', replaceAll);
  on(input, 'input', () => { origin = idxOf(cm.getCursor('from')); go(1, true); });
  on(repInput, 'input', () => { /* replacement text does not affect matches */ });

  on(bar, 'keydown', e => {
    if (e.isComposing || e.keyCode === 229) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key;
    const lower = k.length === 1 ? k.toLowerCase() : k;
    const inRepl = e.target === repInput;
    if (k === 'Escape') close();
    else if (k === 'Enter' && e.target.tagName === 'INPUT') {
      if (inRepl && !readOnly()) { if (mod && e.altKey) replaceAll(); else replaceCurrent(); }
      else if (!inRepl) go(e.shiftKey ? -1 : 1);
    } else if (k === 'F3') go(e.shiftKey ? -1 : 1);
    else if (mod && !e.altKey && lower === 'f') { input.focus(); input.select(); }
    else if (mod && !e.altKey && lower === 'h' && !e.metaKey) open(true);
    else if (e.metaKey && e.altKey && lower === 'f') open(true);
    else if (e.altKey && !mod && lower === 'c') toggle('caseSensitive', bCase);
    else if (e.altKey && !mod && lower === 'w') toggle('word', bWord);
    else if (e.altKey && !mod && lower === 'r') toggle('regex', bRegex);
    else return;
    e.preventDefault(); e.stopPropagation();
  });
  // Keep editor-scoped shortcuts from leaking to global handlers while typing in the bar.
  on(bar, 'keyup', e => e.stopPropagation());

  const keyMap = {
    'Ctrl-F': () => open(), 'Cmd-F': () => open(),
    'Ctrl-H': () => { if (readOnly()) return CMPass; open(true); },
    'Cmd-Alt-F': () => { if (readOnly()) return CMPass; open(true); },
    F3: () => go(1), 'Shift-F3': () => go(-1),
    Esc: () => { if (!bar.hidden) close(); else return CMPass; },
  };
  cm.addKeyMap(keyMap);

  const onSwap = () => {
    // New document: forget stale origin; recompute (never select) for the new text.
    origin = idxOf(cm.getCursor('from'));
    clearTimeout(timer);
    if (!bar.hidden) updateStatus();
  };
  const onChange = () => { if (!bar.hidden) scheduleStatus(); };
  const onOpt = (_cm, o) => { if (o === 'readOnly') syncReplaceVisibility(); };
  cm.on('swapDoc', onSwap);
  cm.on('change', onChange);
  cm.on('optionChange', onOpt);

  applyLabels();
  syncReplaceVisibility();

  return {
    open: withReplace => open(!!withReplace),
    close,
    isOpen: () => !bar.hidden,
    refreshLabels() { applyLabels(); if (!bar.hidden) updateStatus(); },
    destroy() {
      clearTimeout(timer);
      cm.removeKeyMap(keyMap);
      cm.off('swapDoc', onSwap); cm.off('change', onChange); cm.off('optionChange', onOpt);
      cleanups.forEach(f => f());
      bar.hidden = true; bar.textContent = '';
    },
  };
}
