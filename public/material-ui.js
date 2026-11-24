// Graphite offline Material Lab UI. ES module, no dependencies, no innerHTML.
const ROLES = ['homework', 'lectures', 'notes'];
const LIMIT = { homework: 1, lectures: 4, notes: 6 };
const TABS = ['sources', 'coverage', 'oral'];
const MAX_OPTIONS = 8;

const I18N = {
  zh: {
    title: '材料研习台', close: '关闭', sources: '作业溯源', coverage: '笔记查漏', oral: '答辩抽练',
    materials: '资料选择', expand: '展开', collapse: '收起', search: '搜索 PDF / Markdown 文件',
    searchHint: '输入文件名或路径关键字。', noFiles: '当前库中没有 PDF 或 Markdown 文件。',
    noMatch: '没有匹配的文件。', more: '还有更多匹配，请输入更多关键字缩小范围。',
    homework: '作业', lectures: '讲义', notes: '笔记', role: '角色', remove: '移除',
    add: '添加为', full: '已满', chosenAs: '已选为', missingFile: '不在当前文件列表中',
    dup: '该文件已在其他角色中选择，不能重复。', limit: '该角色已达上限。',
    scan: '扫描', rescan: '重新扫描', scanning: '正在扫描…', loading: '正在读取设置…',
    needLecture: '至少选择 1 份讲义才能扫描。',
    unlockHomework: '作业（可选，1 份）：解锁「作业溯源」，把作业题目对应到讲义原文。',
    unlockLectures: '讲义（必选，最多 4 份）：作为被检索的原文，必须至少选 1 份。',
    unlockNotes: '笔记（可选，最多 6 份）：解锁「笔记查漏」，比较讲义段落与笔记的共享措辞。',
    unlocked: '已解锁', locked: '未解锁',
    retry: '重试', stale: '所选资料已更改，下方不再显示旧结果。请重新扫描。',
    noResults: '尚无结果。选择资料后点击「扫描」。',
    scanFailedOld: '扫描失败，以下仍是上一次扫描的结果。',
    stats: (f, p) => `${f} 个文件，${p} 个段落`, warnings: '提示',
    noHomework: '未选择作业，无法进行作业溯源。',
    noQuestions: '没有从作业中识别出题目。',
    noEvidence: '在所选讲义中找不到文字证据。',
    matches: n => `${n} 处文字匹配`, terms: '共有词',
    open: '打开原文', opening: '打开中…', excerpt: '摘录',
    page: n => `第 ${n} 页`, line: n => `第 ${n} 行`,
    covNote: '状态只表示讲义与笔记的措辞是否重合，不代表已经掌握。',
    noNotes: '未选择笔记，无法比较；以下段落未做笔记比较。',
    linked: '有共享措辞', check: '笔记中未找到共享措辞', 'no-notes': '未选笔记',
    covEmpty: '没有可显示的讲义段落。',
    reveal: '显示答案原文', again: '再练', recalled: '记得', next: '下一张',
    restart: '重新开始本轮', roundDone: '本轮已全部完成。', progress: (a, b) => `本轮已评 ${a} / ${b}`,
    cardOf: (a, b) => `第 ${a} / ${b} 张`, noCards: '没有可抽练的卡片。',
    reasonGap: '笔记缺口', reasonAssignment: '作业相关', reasonLecture: '讲义要点',
    rated: '已记录', rateFailed: '保存评分失败，本轮进度已保留，可重试。',
    openFailed: '无法打开原文：', errPrefix: '出错：', unknown: '未知错误',
    summary: (h, l, n) => `作业 ${h} · 讲义 ${l} · 笔记 ${n}`, scope: '范围',
    selected: '已选资料', none: '（无）',
  },
  en: {
    title: 'Material Lab', close: 'Close', sources: 'Homework sources', coverage: 'Notes coverage', oral: 'Oral practice',
    materials: 'Materials', expand: 'Expand', collapse: 'Collapse', search: 'Search PDF / Markdown files',
    searchHint: 'Type part of a file name or path.', noFiles: 'No PDF or Markdown files in the vault.',
    noMatch: 'No matching files.', more: 'More matches exist; type more to narrow down.',
    homework: 'Homework', lectures: 'Lectures', notes: 'Notes', role: 'Role', remove: 'Remove',
    add: 'Add as', full: 'full', chosenAs: 'Selected as', missingFile: 'not in current file list',
    dup: 'This file is already selected in another role; duplicates are not allowed.', limit: 'This role is full.',
    scan: 'Scan', rescan: 'Rescan', scanning: 'Scanning…', loading: 'Loading setup…',
    needLecture: 'Select at least 1 lecture to scan.',
    unlockHomework: 'Homework (optional, 1): unlocks Homework sources, matching questions to lecture text.',
    unlockLectures: 'Lectures (required, up to 4): the text that is searched; at least 1 is needed.',
    unlockNotes: 'Notes (optional, up to 6): unlocks Notes coverage, comparing lecture passages with shared wording in notes.',
    unlocked: 'unlocked', locked: 'locked',
    retry: 'Retry', stale: 'The selected materials changed, so old results are hidden. Rescan to refresh.',
    noResults: 'No results yet. Pick materials and press Scan.',
    scanFailedOld: 'Scan failed; results below are still from the previous scan.',
    stats: (f, p) => `${f} files, ${p} passages`, warnings: 'Warnings',
    noHomework: 'No homework selected, so there is nothing to trace.',
    noQuestions: 'No questions were detected in the homework.',
    noEvidence: 'Cannot find textual evidence in the selected lectures.',
    matches: n => `${n} textual match${n === 1 ? '' : 'es'}`, terms: 'Shared terms',
    open: 'Open source', opening: 'Opening…', excerpt: 'Excerpt',
    page: n => `p. ${n}`, line: n => `line ${n}`,
    covNote: 'Status only shows shared wording between lectures and notes. It is not evidence of mastery.',
    noNotes: 'No notes selected, so passages were not compared with notes.',
    linked: 'Shared wording', check: 'No shared wording in notes', 'no-notes': 'No notes selected',
    covEmpty: 'No lecture passages to show.',
    reveal: 'Reveal source text', again: 'Again', recalled: 'Recalled', next: 'Next card',
    restart: 'Restart round', roundDone: 'Round complete: every card has been rated.', progress: (a, b) => `Rated this round ${a} / ${b}`,
    cardOf: (a, b) => `Card ${a} / ${b}`, noCards: 'No cards to practise.',
    reasonGap: 'Notes gap', reasonAssignment: 'Homework', reasonLecture: 'Lecture point',
    rated: 'Saved', rateFailed: 'Could not save the rating. Round progress is kept; try again.',
    openFailed: 'Could not open source: ', errPrefix: 'Error: ', unknown: 'unknown error',
    summary: (h, l, n) => `Homework ${h} · Lectures ${l} · Notes ${n}`, scope: 'Scope',
    selected: 'Selected materials', none: '(none)',
  },
};

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'testid') el.setAttribute('data-testid', v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== 'list' && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) {
    if (kid == null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

const emptySel = () => ({ homework: '', lectures: [], notes: [] });
const normSel = s => ({
  homework: typeof s?.homework === 'string' ? s.homework : '',
  lectures: Array.isArray(s?.lectures) ? s.lectures.filter(x => typeof x === 'string') : [],
  notes: Array.isArray(s?.notes) ? s.notes.filter(x => typeof x === 'string') : [],
});
const selKey = s => JSON.stringify([s.homework, [...s.lectures].sort(), [...s.notes].sort()]);
const errMsg = e => (e && (e.message || String(e))) || '';

export function createMaterialUI({ request, files, lang, openSource }) {
  let dlg = null;
  let epoch = 0;
  let tab = 'sources';
  let draft = emptySel();
  let loaded = false;
  let stateInfo = null;
  let busy = null; // null | 'state' | 'scan' | 'rate'
  let opening = false;
  let collapsed = false;
  let query = '';
  let notice = '';
  let error = '';
  let stateError = '';
  let scanFailedKeep = false;
  let conflict = false; // last scan failed with HTTP 409
  let rateError = '';
  let results = null; // {..scan, sent}
  let round = { rated: new Set(), index: 0, revealed: false };
  let focusAfter = null;
  let els = {};

  const L = () => (String(lang?.() || 'en').toLowerCase().startsWith('zh') ? 'zh' : 'en');
  const t = k => I18N[L()][k];
  const roleOf = p => ROLES.find(r => (r === 'homework' ? draft.homework === p : draft[r].includes(p))) || null;
  const count = r => (r === 'homework' ? (draft.homework ? 1 : 0) : draft[r].length);
  const isStale = () => !!results && selKey(results.sent) !== selKey(draft);
  const canScan = () => !busy && !opening && loaded && draft.lectures.length > 0;
  const vaultFiles = () => {
    let list = [];
    try { list = files() || []; } catch { list = []; }
    return list.filter(p => typeof p === 'string' && /\.(pdf|md|markdown)$/i.test(p));
  };

  function addFile(role, path) {
    notice = '';
    if (roleOf(path)) notice = t('dup');
    else if (count(role) >= LIMIT[role]) notice = t('limit');
    else if (role === 'homework') draft.homework = path;
    else draft[role].push(path);
    focusAfter = 'search';
    render();
  }
  function removeFile(role, path) {
    notice = '';
    if (role === 'homework') draft.homework = '';
    else draft[role] = draft[role].filter(p => p !== path);
    focusAfter = 'search';
    render();
  }

  async function ensureState() {
    if (loaded || busy) return;
    const ep = epoch;
    busy = 'state'; stateError = ''; render();
    try {
      const res = await request('state');
      if (ep !== epoch) return;
      stateInfo = res || {};
      draft = normSel(res?.selection);
      loaded = true;
    } catch (e) {
      if (ep !== epoch) return;
      stateError = errMsg(e) || t('unknown');
    } finally {
      if (ep === epoch) { busy = null; render(); }
    }
  }

  async function scan() {
    if (!canScan()) return;
    const ep = epoch;
    const sent = normSel(draft);
    busy = 'scan'; error = ''; scanFailedKeep = false; conflict = false; render();
    try {
      const res = await request('scan', { selection: sent });
      if (ep !== epoch) return;
      results = {
        token: res.token,
        stats: res.stats || { files: 0, passages: 0 },
        warnings: Array.isArray(res.warnings) ? res.warnings : [],
        questions: Array.isArray(res.questions) ? res.questions : [],
        coverage: Array.isArray(res.coverage) ? res.coverage : [],
        cards: Array.isArray(res.cards) ? res.cards : [],
        sent,
      };
      round = { rated: new Set(), index: 0, revealed: false };
      rateError = '';
      collapsed = true;
    } catch (e) {
      if (ep !== epoch) return;
      error = errMsg(e) || t('unknown');
      conflict = e?.status === 409;
      if (results && selKey(results.sent) !== selKey(sent)) results = null;
      else if (results) scanFailedKeep = true;
    } finally {
      if (ep === epoch) { busy = null; render(); }
    }
  }

  // Manual retry. After a 409, re-read host state (refreshing its revision) but keep
  // the user's current picker draft, then scan that draft.
  async function retryScan() {
    if (busy || opening) return;
    if (conflict) {
      const ep = epoch;
      busy = 'state'; error = ''; render();
      let ok = false;
      try {
        const res = await request('state');
        if (ep !== epoch) return;
        stateInfo = res || {};
        conflict = false;
        ok = true;
      } catch (e) {
        if (ep !== epoch) return;
        error = errMsg(e) || t('unknown');
      } finally {
        if (ep === epoch) { busy = null; render(); }
      }
      if (!ok) return;
    }
    await scan();
  }

  async function rate(card, rating) {
    if (busy || opening || !results) return;
    const ep = epoch, cur = results;
    busy = 'rate'; rateError = ''; render();
    try {
      const res = await request('rate', { token: cur.token, id: card.id, rating });
      if (ep !== epoch || results !== cur) return;
      if (Array.isArray(res?.cards)) cur.cards = res.cards;
      round.rated.add(card.id);
      const nextIdx = cur.cards.findIndex(c => c.id !== card.id && !round.rated.has(c.id));
      round.index = nextIdx >= 0 ? nextIdx : 0;
      round.revealed = false;
      focusAfter = 'reveal';
    } catch (e) {
      if (ep !== epoch || results !== cur) return;
      rateError = `${t('rateFailed')} ${errMsg(e)}`.trim();
      focusAfter = 'again';
    } finally {
      if (ep === epoch) { busy = null; render(); }
    }
  }

  async function openRef(ref) {
    if (busy || opening) return;
    const ep = epoch;
    opening = true; error = ''; render();
    const wasOpen = dlg.open;
    if (wasOpen) dlg.close();
    try {
      await openSource(ref);
    } catch (e) {
      if (ep === epoch) {
        error = t('openFailed') + (errMsg(e) || t('unknown'));
        if (wasOpen && !dlg.open) dlg.showModal();
      }
    } finally {
      if (ep === epoch) { opening = false; render(); }
    }
  }

  // ---------- rendering ----------
  function locText(ref) {
    const parts = [ref.path];
    if (ref.page != null) parts.push(t('page')(ref.page));
    if (ref.line != null) parts.push(t('line')(ref.line));
    return parts.join(' · ');
  }
  function refBlock(ref, terms, { showLabel = true } = {}) {
    const dis = busy || opening;
    return h('div', { class: 'ml-ref' },
      h('div', { class: 'ml-loc' }, locText(ref), ref.heading ? h('span', { class: 'ml-heading' }, ` — ${ref.heading}`) : null),
      ref.text ? h('blockquote', { class: 'ml-excerpt', testid: 'ml-excerpt' }, ref.text) : null,
      terms && terms.length
        ? h('div', { class: 'ml-terms' }, h('span', { class: 'ml-muted' }, `${t('terms')}: `), terms.map(x => h('span', { class: 'ml-term' }, x)))
        : null,
      h('button', { type: 'button', class: 'ml-btn', testid: 'ml-open-source', disabled: !!dis, onclick: () => openRef(ref) },
        opening ? t('opening') : t('open')));
  }

  function renderSources() {
    const r = results;
    const frag = [];
    if (!r.sent.homework) frag.push(h('p', { class: 'ml-empty', testid: 'ml-empty' }, t('noHomework')));
    else if (!r.questions.length) frag.push(h('p', { class: 'ml-empty', testid: 'ml-empty' }, t('noQuestions')));
    r.questions.forEach((q, i) => {
      const hits = Array.isArray(q.hits) ? q.hits : [];
      frag.push(h('section', { class: 'ml-item', testid: 'ml-question', 'data-index': i },
        h('h3', { class: 'ml-h3' }, `${i + 1}. `, t('homework')),
        refBlock(q.ref),
        hits.length
          ? h('div', { class: 'ml-hits' }, h('p', { class: 'ml-muted' }, t('matches')(hits.length)),
              hits.map((hit, j) => h('div', { class: 'ml-hit', testid: 'ml-hit', 'data-index': j }, refBlock(hit.ref, hit.terms))))
          : h('p', { class: 'ml-none', testid: 'ml-no-evidence' }, t('noEvidence'))));
    });
    return frag;
  }

  function renderCoverage() {
    const r = results;
    const noNotes = !r.sent.notes.length;
    const frag = [h('p', { class: 'ml-muted', testid: 'ml-cov-note' }, t('covNote'))];
    if (noNotes) frag.push(h('p', { class: 'ml-banner', testid: 'ml-no-notes' }, t('noNotes')));
    if (!r.coverage.length) frag.push(h('p', { class: 'ml-empty', testid: 'ml-empty' }, t('covEmpty')));
    r.coverage.forEach(row => {
      frag.push(h('section', { class: 'ml-item', testid: 'ml-coverage-row', 'data-status': row.status },
        h('span', { class: `ml-status ml-status-${row.status}` }, t(row.status) || row.status),
        refBlock(row.ref),
        row.hit ? h('div', { class: 'ml-hit', testid: 'ml-hit' }, h('p', { class: 'ml-muted' }, t('notes')), refBlock(row.hit.ref, row.hit.terms)) : null));
    });
    return frag;
  }

  function renderOral() {
    const r = results;
    const cards = r.cards;
    if (!cards.length) return [h('p', { class: 'ml-empty', testid: 'ml-empty' }, t('noCards'))];
    const done = cards.every(c => round.rated.has(c.id));
    const progress = h('p', { class: 'ml-muted', testid: 'ml-progress' }, t('progress')(cards.filter(c => round.rated.has(c.id)).length, cards.length));
    if (done) {
      return [progress, h('p', { class: 'ml-banner', role: 'status', testid: 'ml-round-done' }, t('roundDone')),
        h('button', { type: 'button', class: 'ml-btn ml-primary', testid: 'ml-restart-round', disabled: !!busy, onclick: () => {
          round = { rated: new Set(), index: 0, revealed: false }; rateError = ''; focusAfter = 'reveal'; render();
        } }, t('restart'))];
    }
    if (round.index >= cards.length || round.index < 0) round.index = 0;
    const card = cards[round.index];
    const reason = { gap: t('reasonGap'), assignment: t('reasonAssignment'), lecture: t('reasonLecture') }[card.reason] || '';
    const dis = !!(busy || opening);
    const out = [progress, h('section', { class: 'ml-item ml-card', testid: 'ml-card', 'data-id': card.id, 'data-revealed': round.revealed ? 'true' : 'false' },
      h('div', { class: 'ml-muted' }, t('cardOf')(round.index + 1, cards.length), reason ? ` · ${reason}` : '',
        card.rating ? ` · ${t('rated')}: ${t(card.rating)}` : ''),
      h('p', { class: 'ml-prompt', testid: 'ml-prompt' }, card.prompt))];
    const box = out[1];
    if (!round.revealed) {
      box.append(h('button', { type: 'button', class: 'ml-btn ml-primary', testid: 'ml-reveal', disabled: dis, onclick: () => {
        round.revealed = true; focusAfter = 'again'; render();
      } }, t('reveal')));
    } else {
      box.append(refBlock(card.ref),
        h('div', { class: 'ml-row' },
          h('button', { type: 'button', class: 'ml-btn', testid: 'ml-again', disabled: dis, onclick: () => rate(card, 'again') }, t('again')),
          h('button', { type: 'button', class: 'ml-btn ml-primary', testid: 'ml-recalled', disabled: dis, onclick: () => rate(card, 'recalled') }, t('recalled'))));
    }
    if (rateError) box.append(h('p', { class: 'ml-error', role: 'alert', testid: 'ml-rate-error' }, rateError));
    if (cards.length > 1) {
      box.append(h('button', { type: 'button', class: 'ml-btn ml-ghost', testid: 'ml-next', disabled: dis, onclick: () => {
        round.index = (round.index + 1) % cards.length; round.revealed = false; rateError = ''; focusAfter = 'reveal'; render();
      } }, t('next')));
    }
    return out;
  }

  function renderPicker() {
    const { pickerBody, pickerHead, options, selected, hints, scanRow } = els;
    const dis = !!(busy || opening);
    pickerHead.replaceChildren(
      h('h2', { class: 'ml-h2', id: 'ml-materials-h' }, t('materials')),
      h('span', { class: 'ml-muted ml-summary', testid: 'ml-summary' }, t('summary')(count('homework'), count('lectures'), count('notes'))),
      h('button', { type: 'button', class: 'ml-btn ml-ghost', testid: 'ml-picker-toggle', 'aria-expanded': String(!collapsed), 'aria-controls': 'ml-picker-body',
        onclick: () => { collapsed = !collapsed; render(); } }, collapsed ? t('expand') : t('collapse')));
    pickerBody.hidden = collapsed;
    els.search.setAttribute('aria-label', t('search'));
    els.search.placeholder = t('search');
    els.search.disabled = dis || !loaded;

    // options
    const all = vaultFiles();
    const q = query.trim().toLowerCase();
    const tokens = q.split(/\s+/).filter(Boolean);
    const matches = all.filter(p => tokens.every(tk => p.toLowerCase().includes(tk)));
    const shown = matches.slice(0, MAX_OPTIONS);
    const optNodes = [];
    if (!all.length) optNodes.push(h('p', { class: 'ml-muted', testid: 'ml-no-files' }, t('noFiles')));
    else if (!q) optNodes.push(h('p', { class: 'ml-muted' }, t('searchHint')));
    if (all.length && q && !shown.length) optNodes.push(h('p', { class: 'ml-muted', testid: 'ml-no-match' }, t('noMatch')));
    if (q) shown.forEach(p => {
      const cur = roleOf(p);
      optNodes.push(h('li', { class: 'ml-option', testid: 'ml-file-option', 'data-path': p },
        h('span', { class: 'ml-path' }, p),
        cur
          ? h('span', { class: 'ml-chip', 'data-role': cur }, `${t('chosenAs')} ${t(cur)}`)
          : h('span', { class: 'ml-row' }, ROLES.map(role => {
              const full = count(role) >= LIMIT[role];
              return h('button', { type: 'button', class: 'ml-btn ml-small', testid: `ml-add-${role}`, disabled: dis || full,
                title: full ? t('full') : null, 'aria-label': `${t('add')} ${t(role)}: ${p}`, onclick: () => addFile(role, p) },
                `+ ${t(role)}`, full ? ` (${t('full')})` : '');
            }))));
    });
    if (q && matches.length > shown.length) optNodes.push(h('p', { class: 'ml-muted' }, t('more')));
    options.replaceChildren(...optNodes);

    // selected
    const known = new Set(all);
    const selNodes = [];
    ROLES.forEach(role => {
      const list = role === 'homework' ? (draft.homework ? [draft.homework] : []) : draft[role];
      list.forEach(p => selNodes.push(h('li', { class: 'ml-selected', testid: 'ml-selected', 'data-role': role, 'data-path': p },
        h('span', { class: 'ml-chip', 'data-role': role, testid: 'ml-role-chip' }, t(role)),
        h('span', { class: 'ml-path' }, p, known.has(p) ? '' : ` (${t('missingFile')})`),
        h('button', { type: 'button', class: 'ml-btn ml-small', testid: 'ml-remove', disabled: dis, 'aria-label': `${t('remove')}: ${p}`,
          onclick: () => removeFile(role, p) }, t('remove')))));
    });
    selected.setAttribute('aria-label', t('selected'));
    selected.replaceChildren(...(selNodes.length ? selNodes : [h('li', { class: 'ml-muted' }, t('none'))]));

    // hints
    const hw = !!draft.homework, lec = draft.lectures.length > 0, nt = draft.notes.length > 0;
    const hint = (txt, on, id) => h('li', { class: on ? 'ml-hint ml-on' : 'ml-hint', testid: id, 'data-unlocked': on ? 'true' : 'false' },
      txt, ' ', h('strong', {}, `[${on ? t('unlocked') : t('locked')}]`));
    hints.replaceChildren(hint(t('unlockLectures'), lec, 'ml-hint-lectures'),
      hint(t('unlockHomework'), hw && lec, 'ml-hint-homework'), hint(t('unlockNotes'), nt && lec, 'ml-hint-notes'));

    scanRow.replaceChildren(
      h('button', { type: 'button', class: 'ml-btn ml-primary', testid: 'ml-scan', disabled: !canScan(), onclick: scan },
        busy === 'scan' ? t('scanning') : results ? t('rescan') : t('scan')),
      busy === 'state' ? h('span', { class: 'ml-muted', testid: 'ml-scan-status' }, t('loading')) : null,
      loaded && !lec ? h('span', { class: 'ml-muted', testid: 'ml-scan-status' }, t('needLecture')) : null);
  }

  function renderPanel() {
    const panel = els.panel;
    panel.id = `ml-panel-${tab}`;
    panel.setAttribute('aria-labelledby', `ml-tabbtn-${tab}`);
    panel.setAttribute('data-testid', `ml-panel-${tab}`);
    panel.setAttribute('aria-busy', busy ? 'true' : 'false');
    const out = [];
    if (stateError) out.push(h('p', { class: 'ml-error', role: 'alert', testid: 'ml-error' }, t('errPrefix') + stateError,
      ' ', h('button', { type: 'button', class: 'ml-btn', testid: 'ml-retry', disabled: !!busy, onclick: ensureState }, t('retry'))));
    if (busy === 'scan') out.push(h('p', { class: 'ml-muted', role: 'status', testid: 'ml-loading' }, t('scanning')));
    if (error) out.push(h('p', { class: 'ml-error', role: 'alert', testid: 'ml-error' }, t('errPrefix') + error,
      ' ', error && !opening && !error.startsWith(t('openFailed')) ? h('button', { type: 'button', class: 'ml-btn', testid: 'ml-retry', disabled: !!busy, onclick: retryScan }, t('retry')) : null));
    if (scanFailedKeep) out.push(h('p', { class: 'ml-banner', testid: 'ml-old-results' }, t('scanFailedOld')));
    if (!results) {
      if (busy !== 'scan' && !stateError) out.push(h('p', { class: 'ml-empty', testid: 'ml-empty' }, t('noResults')));
    } else if (isStale()) {
      out.push(h('p', { class: 'ml-banner', role: 'status', testid: 'ml-stale' }, t('stale')));
    } else {
      out.push(h('p', { class: 'ml-muted', testid: 'ml-stats' }, t('stats')(results.stats.files ?? 0, results.stats.passages ?? 0),
        typeof stateInfo?.scope === 'string' && stateInfo.scope ? ` · ${t('scope')}: ${stateInfo.scope}` : ''));
      if (results.warnings.length) out.push(h('ul', { class: 'ml-warnings', 'aria-label': t('warnings') },
        results.warnings.map(w => h('li', { testid: 'ml-warning' }, w))));
      out.push(...(tab === 'sources' ? renderSources() : tab === 'coverage' ? renderCoverage() : renderOral()));
    }
    panel.replaceChildren(...out);
  }

  function render() {
    if (!dlg) return;
    dlg.lang = L() === 'zh' ? 'zh-CN' : 'en';
    els.title.textContent = t('title');
    els.close.textContent = t('close');
    els.close.setAttribute('aria-label', t('close'));
    dlg.setAttribute('aria-labelledby', 'ml-title');
    TABS.forEach(id => {
      const b = els.tabs[id];
      b.textContent = t(id);
      b.setAttribute('aria-selected', String(id === tab));
      b.tabIndex = id === tab ? 0 : -1;
    });
    els.notice.textContent = notice;
    renderPicker();
    renderPanel();
    if (focusAfter) {
      const f = focusAfter; focusAfter = null;
      const target = f === 'search' ? els.search : dlg.querySelector(`[data-testid="ml-${f}"]:not([disabled])`);
      if (target && dlg.open) target.focus();
    }
  }

  function setTab(id, focus) {
    tab = id; notice = '';
    render();
    if (focus) els.tabs[id].focus();
  }

  function build() {
    const tabs = {};
    const tablist = h('div', { class: 'ml-tabs', role: 'tablist' });
    TABS.forEach((id, i) => {
      tabs[id] = h('button', { type: 'button', role: 'tab', class: 'ml-tab', id: `ml-tabbtn-${id}`, testid: `ml-tab-${id}`,
        'aria-controls': `ml-panel-${id}`, onclick: () => setTab(id),
        onkeydown: e => {
          const k = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
          if (k) { e.preventDefault(); setTab(TABS[(i + k + TABS.length) % TABS.length], true); }
          else if (e.key === 'Home') { e.preventDefault(); setTab(TABS[0], true); }
          else if (e.key === 'End') { e.preventDefault(); setTab(TABS[TABS.length - 1], true); }
        } });
      tablist.append(tabs[id]);
    });
    const title = h('h1', { class: 'ml-title', id: 'ml-title' });
    const close = h('button', { type: 'button', class: 'ml-btn ml-ghost', testid: 'ml-close', onclick: () => dlg.close() });
    const search = h('input', { type: 'search', class: 'ml-search', testid: 'ml-search', autocomplete: 'off',
      oninput: e => { query = e.target.value; renderPicker(); } });
    const pickerHead = h('div', { class: 'ml-picker-head' });
    const options = h('ul', { class: 'ml-options', testid: 'ml-file-options' });
    const selected = h('ul', { class: 'ml-selected-list', testid: 'ml-selected-list' });
    const hints = h('ul', { class: 'ml-hints', testid: 'ml-hints' });
    const scanRow = h('div', { class: 'ml-row ml-scan-row' });
    const pickerBody = h('div', { class: 'ml-picker-body', id: 'ml-picker-body' }, search, options, selected, hints, scanRow);
    const picker = h('section', { class: 'ml-picker', testid: 'ml-picker', 'aria-labelledby': 'ml-materials-h' }, pickerHead, pickerBody);
    const noticeEl = h('p', { class: 'ml-notice', role: 'status', testid: 'ml-notice' });
    const panel = h('div', { class: 'ml-panel', role: 'tabpanel' });
    els = { title, close, tabs, search, pickerHead, pickerBody, options, selected, hints, scanRow, notice: noticeEl, panel };
    dlg = h('dialog', { class: 'ml-dialog', testid: 'ml-dialog',
      onclick: e => { if (e.target === dlg) dlg.close(); } },
      h('header', { class: 'ml-header' }, title, close),
      h('div', { class: 'ml-body' }, picker, noticeEl, tablist, panel));
    document.body.append(dlg);
  }

  return {
    open(which = 'sources') {
      if (!dlg) build();
      if (TABS.includes(which)) tab = which;
      notice = '';
      if (!dlg.open) dlg.showModal();
      render();
      ensureState();
    },
    reset() {
      epoch++;
      draft = emptySel(); loaded = false; stateInfo = null; busy = null; opening = false;
      collapsed = false; query = ''; notice = ''; error = ''; stateError = ''; scanFailedKeep = false;
      conflict = false; focusAfter = null;
      rateError = ''; results = null; round = { rated: new Set(), index: 0, revealed: false };
      if (dlg) {
        els.search.value = '';
        if (dlg.open) dlg.close();
        render();
      }
    },
  };
}
