// Graphite practice UI: worked-example fading + confidence calibration.
// ES module, no dependencies. All dynamic text is written via textContent.

const CONF = [25, 50, 75, 95];
const MIN_STEPS = 2;
const MAX_STEPS = 12;
const KEY = 'gp:attempt:';
let uidCounter = 0;

const I18N = {
  en: {
    title: 'Practice', close: 'Close', tabs: { practice: 'Practice', calibration: 'Calibration', create: 'New example' },
    loading: 'Loading…', retry: 'Retry', error: 'Something went wrong', noTopics: 'No topics yet. Create a custom example in the "New example" tab.',
    topic: 'Topic', begin: 'Begin', meta: (l, c, t, k) => `${k} · level ${l} · completed ${c}/${t}`,
    builtin: 'Built-in', custom: 'Custom', example: 'Worked example (read before starting)', question: 'Question',
    shown: 'Steps shown to you', hidden: 'Steps you fill in', answerFor: (l) => `Your answer: ${l}`,
    confidence: 'How confident are you that your answers are correct?',
    confidenceHelp: 'Choose one before submitting. Nothing is preselected.',
    conf: (n) => `${n}%`, respond: 'Lock answers and submit', needAll: 'Fill in every step and choose a confidence to submit.',
    restored: 'Unsent answers restored from this session.', noStore: 'Could not save your unsent answers locally; keep this window open.',
    attempt: 'Attempt in progress', discard: 'Discard attempt', pending: 'An attempt is already in progress.',
    pendingBegin: 'Resume it, or discard it and start the selected topic. Discarding cannot be undone.',
    pendingDiscard: 'Discard this attempt? Your unsent answers will be lost.', resume: 'Resume attempt', discardBegin: 'Discard and begin', discardOnly: 'Yes, discard', cancel: 'Cancel',
    rateTitle: 'Your answers are locked. Compare with the reference and score yourself.', yours: 'Your answer', ref: 'Reference',
    rateYes: 'I was correct', rateNo: 'I was not correct', last: 'Last result', correct: 'Correct', incorrect: 'Not correct',
    graded: (g) => (g === 'automatic' ? 'Graded automatically' : 'Self-scored'), yourConf: 'Your confidence', next: 'Suggested next level',
    calTitle: 'Calibration', calScope: (n) => `Based on the last 200 graded attempts (${n} counted). Observed counts only; this does not measure mastery.`,
    calEmpty: 'No graded attempts yet.', binConf: 'Confidence', observed: 'Observed correct / n', noData: 'no data',
    filterLabel: 'Grading', filters: { all: 'All', automatic: 'Automatically graded', self: 'Self-rated' },
    calFilterScope: (n, f) => `Showing ${f}: ${n} graded attempt(s) within the last 200. Observed counts only; this does not measure mastery.`,
    calFilterEmpty: (f) => `No ${f} attempts yet.`,
    focusScope: 'Covers all graded practice; the grading filter does not apply here.',
    focus: 'Worth another look', focusEmpty: 'Nothing flagged.', restart: 'Restart this topic',
    reasons: { 'confident-miss': 'Confident but missed', 'unsure-hit': 'Unsure but correct', miss: 'Missed' },
    cTitle: 'Title', cQuestion: 'Question', cSteps: `Steps, one per line as "label :: answer" (${MIN_STEPS}–${MAX_STEPS})`,
    useSel: 'Use editor selection as steps', noSel: 'No text is selected in the editor.', inserted: (n) => `Inserted ${n} line(s). Review before creating.`,
    create: 'Create example', created: 'Example created. It is selected in Practice.', stepsCount: (n) => `${n} valid step(s)`,
    errTitle: 'Title is required.', errQuestion: 'Question is required.', errCount: `Use ${MIN_STEPS}–${MAX_STEPS} steps.`,
    errLine: (i) => `Line ${i}: expected "label :: answer" with both parts filled.`, busy: 'Working…',
  },
  zh: {
    title: '练习', close: '关闭', tabs: { practice: '练习', calibration: '把握度复盘', create: '新建例题' },
    loading: '加载中…', retry: '重试', error: '出错了', noTopics: '还没有主题。可在“新建例题”中创建自定义例题。',
    topic: '主题', begin: '开始', meta: (l, c, t, k) => `${k} · 第 ${l} 级 · 已完成 ${c}/${t}`,
    builtin: '内置', custom: '自定义', example: '例题（开始前可先阅读）', question: '题目',
    shown: '已显示的步骤', hidden: '需要你填写的步骤', answerFor: (l) => `你的答案：${l}`,
    confidence: '你有多大把握答案是正确的？', confidenceHelp: '提交前请选择一项，默认不预选。',
    conf: (n) => `${n}%`, respond: '锁定答案并提交', needAll: '请填写每一步并选择把握度后再提交。',
    restored: '已恢复本次会话中未提交的答案。', noStore: '无法在本地保存未提交的答案，请保持此窗口开启。',
    attempt: '进行中的练习', discard: '放弃本次练习', pending: '已有一次进行中的练习。',
    pendingBegin: '可以继续它，或放弃它并开始所选主题。放弃后无法撤销。',
    pendingDiscard: '确定放弃本次练习？未提交的答案将丢失。', resume: '继续练习', discardBegin: '放弃并开始', discardOnly: '确定放弃', cancel: '取消',
    rateTitle: '答案已锁定。请对照参考答案自评。', yours: '你的答案', ref: '参考答案',
    rateYes: '我答对了', rateNo: '我没答对', last: '上次结果', correct: '正确', incorrect: '不正确',
    graded: (g) => (g === 'automatic' ? '自动判分' : '自评'), yourConf: '你的把握度', next: '建议的下一级',
    calTitle: '把握度复盘', calScope: (n) => `基于最近 200 次已评分练习（已统计 ${n} 次）。仅为观察到的计数，不代表掌握程度。`,
    calEmpty: '还没有已评分的练习。', binConf: '把握度', observed: '实际正确 / 总数', noData: '暂无数据',
    filterLabel: '评分方式', filters: { all: '全部', automatic: '自动判分', self: '自评' },
    calFilterScope: (n, f) => `当前显示：${f}，最近 200 次内共 ${n} 次已评分练习。仅为观察到的计数，不代表掌握程度。`,
    calFilterEmpty: (f) => `还没有“${f}”的练习。`,
    focusScope: '涵盖所有已评分练习，不受评分方式筛选影响。',
    focus: '值得再看看', focusEmpty: '没有需要关注的项目。', restart: '重新练习此主题',
    reasons: { 'confident-miss': '很有把握却答错', 'unsure-hit': '没把握但答对', miss: '答错' },
    cTitle: '标题', cQuestion: '题目', cSteps: `步骤，每行一个，格式“标签 :: 答案”（${MIN_STEPS}–${MAX_STEPS} 步）`,
    useSel: '将编辑器选中内容作为步骤', noSel: '编辑器中没有选中文本。', inserted: (n) => `已插入 ${n} 行，请检查后再创建。`,
    create: '创建例题', created: '例题已创建，并已在“练习”中选中。', stepsCount: (n) => `${n} 个有效步骤`,
    errTitle: '请填写标题。', errQuestion: '请填写题目。', errCount: `步骤数需为 ${MIN_STEPS}–${MAX_STEPS}。`,
    errLine: (i) => `第 ${i} 行：格式应为“标签 :: 答案”，且两部分都不能为空。`, busy: '处理中…',
  },
};

function h(tag, p = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(p)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'testid') e.setAttribute('data-testid', v);
    else if (k === 'text') e.textContent = v;
    else if (k === 'value' || k === 'checked' || k === 'disabled') e[k] = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  const add = (c) => {
    if (c == null || c === false) return;
    if (Array.isArray(c)) c.forEach(add);
    else e.append(c instanceof Node ? c : document.createTextNode(String(c)));
  };
  kids.forEach(add);
  return e;
}

export function parseSteps(text) {
  const steps = [];
  const errors = [];
  String(text || '').split(/\r?\n/).forEach((raw, i) => {
    if (!raw.trim()) return;
    const at = raw.indexOf('::');
    const label = at < 0 ? '' : raw.slice(0, at).trim();
    const answer = at < 0 ? '' : raw.slice(at + 2).trim();
    if (!label || !answer) errors.push(i + 1);
    else steps.push({ label, answer });
  });
  return { steps, errors };
}

export function createPracticeUI({ request, lang, selection }) {
  const uid = `gp${++uidCounter}`;
  let epoch = 0;
  let busy = false;
  let loaded = false;
  let state = null;
  let tab = 'practice';
  let selTopic = null;
  let error = null; // {message, retry}
  let prompt = null; // {type:'begin', topicId} | {type:'discard'}
  let status = '';
  let restoredId = null;
  let calFilter = 'all'; // all | automatic | self
  let storeFailed = false;
  let draft = { title: '', question: '', steps: '', requestId: null, note: '' };
  const memAttempts = new Map();
  let dialog = null;
  let body = null;
  let tabEls = {};
  let panels = {};

  const t = () => I18N[String(lang?.() || 'en').toLowerCase().startsWith('zh') ? 'zh' : 'en'];

  // ---- local attempt persistence -------------------------------------------------
  function loadAttempt(id) {
    let raw = null;
    try { raw = sessionStorage.getItem(KEY + id); } catch { storeFailed = true; }
    if (raw) {
      try {
        const o = JSON.parse(raw);
        if (o && typeof o === 'object') return o;
      } catch { /* ignore corrupt */ }
    }
    return memAttempts.get(id) || null;
  }
  function saveAttempt(id, data) {
    memAttempts.set(id, data);
    try { sessionStorage.setItem(KEY + id, JSON.stringify(data)); }
    catch { if (!storeFailed) { storeFailed = true; const n = body?.querySelector('[data-gp-store]'); if (n) n.hidden = false; } }
  }
  function clearAttempt(id) {
    memAttempts.delete(id);
    try { sessionStorage.removeItem(KEY + id); } catch { /* ignore */ }
  }

  // ---- requests ------------------------------------------------------------------
  // `verify(freshState)` marks non-idempotent actions: on retry we first re-read state and
  // only resend if the original request did not already take effect.
  async function run(action, payload, onOk, verify) {
    if (busy) return null;
    const e = epoch;
    busy = true;
    error = null;
    render();
    try {
      const r = action === 'state' ? await request('state') : await request(action, payload);
      if (e !== epoch) return null;
      state = r;
      loaded = true;
      busy = false;
      normalizeSelection();
      if (onOk) onOk(r);
      render();
      return r;
    } catch (err) {
      if (e !== epoch) return null;
      busy = false;
      const retry = verify
        ? () => run('state', undefined, (r) => { if (verify(r)) { if (onOk) onOk(r); } else run(action, payload, onOk, verify); })
        : () => run(action, payload, onOk);
      error = { message: String(err?.message || err || t().error), retry };
      render();
      return null;
    }
  }

  function normalizeSelection() {
    const ts = state?.topics || [];
    if (!ts.some((x) => x.id === selTopic)) selTopic = state?.active?.topicId ?? ts[0]?.id ?? null;
  }

  function requestBegin(topicId) {
    if (state?.active) { prompt = { type: 'begin', topicId }; render(); return; }
    prompt = null;
    status = '';
    run('begin', { topicId }, null, (r) => !!r.active);
  }

  // ---- rendering -----------------------------------------------------------------
  function build() {
    const tt = t();
    const titleId = `${uid}-title`;
    dialog = h('dialog', { class: 'gp-root', testid: 'gp-dialog', 'aria-labelledby': titleId });
    const tabList = h('div', { class: 'gp-tabs', role: 'tablist', 'aria-label': tt.title });
    ['practice', 'calibration', 'create'].forEach((id) => {
      tabEls[id] = h('button', {
        type: 'button', role: 'tab', id: `${uid}-tab-${id}`, 'aria-controls': `${uid}-panel-${id}`, class: 'gp-tab',
        testid: `gp-tab-${id}`, onclick: () => setTab(id, false),
      });
      tabList.append(tabEls[id]);
    });
    tabList.addEventListener('keydown', (ev) => {
      const ids = Object.keys(tabEls);
      let i = ids.indexOf(tab);
      if (ev.key === 'ArrowRight') i = (i + 1) % ids.length;
      else if (ev.key === 'ArrowLeft') i = (i - 1 + ids.length) % ids.length;
      else if (ev.key === 'Home') i = 0;
      else if (ev.key === 'End') i = ids.length - 1;
      else return;
      ev.preventDefault();
      setTab(ids[i], true);
    });
    body = h('div', { class: 'gp-body' });
    panels = {};
    ['practice', 'calibration', 'create'].forEach((id) => {
      panels[id] = h('section', {
        class: 'gp-panel', role: 'tabpanel', id: `${uid}-panel-${id}`, 'aria-labelledby': `${uid}-tab-${id}`,
        testid: id === 'create' ? 'gp-create' : `gp-${id}`, tabindex: 0,
      });
    });
    const close = h('button', { type: 'button', class: 'gp-btn gp-close', testid: 'gp-close', onclick: () => dialog.close() });
    dialog.append(
      h('header', { class: 'gp-head' }, h('h2', { id: titleId, class: 'gp-h' }), close),
      tabList,
      h('div', { class: 'gp-alert-slot', testid: 'gp-error-slot' }),
      body,
    );
    body.append(panels.practice, panels.calibration, panels.create);
    document.body.append(dialog);
  }

  function setTab(id, focus) {
    tab = id;
    render();
    if (focus) tabEls[id].focus();
  }

  function render() {
    if (!dialog) return;
    const tt = t();
    const ae = document.activeElement;
    const fk = ae && dialog.contains(ae) && ae.closest('[data-testid]') ? ae.getAttribute('data-testid') + '|' + (ae.getAttribute('data-gp-i') || '') : null;
    dialog.setAttribute('lang', String(lang?.() || 'en'));
    dialog.setAttribute('aria-busy', String(busy));
    dialog.querySelector('.gp-h').textContent = tt.title;
    dialog.querySelector('.gp-close').textContent = tt.close;
    for (const id of Object.keys(tabEls)) {
      const on = id === tab;
      tabEls[id].textContent = tt.tabs[id];
      tabEls[id].setAttribute('aria-selected', String(on));
      tabEls[id].tabIndex = on ? 0 : -1;
      panels[id].hidden = !on;
    }
    const slot = dialog.querySelector('.gp-alert-slot');
    slot.replaceChildren();
    if (error) {
      slot.append(h('div', { class: 'gp-alert', role: 'alert', testid: 'gp-error' },
        h('span', { text: `${tt.error}: ${error.message}` }),
        h('button', { type: 'button', class: 'gp-btn', testid: 'gp-retry', onclick: () => error?.retry() }, tt.retry)));
    } else if (busy) {
      slot.append(h('div', { class: 'gp-note', role: 'status', text: tt.busy }));
    }
    const p = panels[tab];
    p.replaceChildren();
    if (!loaded) p.append(h('p', { class: 'gp-note', text: error ? '' : tt.loading }));
    else if (tab === 'practice') renderPractice(p, tt);
    else if (tab === 'calibration') renderCalibration(p, tt);
    else renderCreate(p, tt);
    if (fk) {
      const [id, i] = fk.split('|');
      const cand = [...dialog.querySelectorAll(`[data-testid="${id}"]`)];
      const el = cand.find((c) => (c.getAttribute('data-gp-i') || '') === i) || cand[0];
      if (el && !el.disabled) el.focus();
    }
  }

  function stepList(steps, tt) {
    return h('ol', { class: 'gp-steps' }, steps.map((s) => h('li', {}, h('strong', { text: s.label }), ': ', h('span', { text: s.answer }))));
  }

  function renderPractice(p, tt) {
    const topics = state?.topics || [];
    if (!topics.length) { p.append(h('p', { class: 'gp-note', text: tt.noTopics })); return; }
    const topic = topics.find((x) => x.id === selTopic) || topics[0];
    const sel = h('select', {
      id: `${uid}-topic`, class: 'gp-input', testid: 'gp-topic', disabled: busy,
      onchange: (e) => { selTopic = e.target.value; prompt = null; render(); },
    }, topics.map((x) => h('option', { value: x.id, selected: x.id === topic.id, text: `${x.title} (${x.kind === 'custom' ? tt.custom : tt.builtin})` })));
    p.append(h('div', { class: 'gp-row' },
      h('label', { for: `${uid}-topic`, class: 'gp-label', text: tt.topic }), sel,
      h('button', { type: 'button', class: 'gp-btn gp-primary', testid: 'gp-begin', disabled: busy, onclick: () => requestBegin(topic.id) }, tt.begin)));
    p.append(h('p', { class: 'gp-note', text: tt.meta(topic.level, topic.completed, topic.total, topic.kind === 'custom' ? tt.custom : tt.builtin) }));
    p.append(h('details', { class: 'gp-details', testid: 'gp-example' },
      h('summary', { text: tt.example }),
      h('p', { class: 'gp-q' }, h('strong', { text: `${tt.question}: ` }), h('span', { text: topic.example?.question || '' })),
      stepList(topic.example?.steps || [], tt)));

    if (prompt) p.append(renderPrompt(tt));
    const a = state.active;
    if (a) p.append(a.phase === 'rate' ? renderRate(a, topics, tt) : renderSolve(a, topics, tt));
    else if (state.last) p.append(renderLast(state.last, topics, tt));
    if (status) p.append(h('p', { class: 'gp-ok', role: 'status', text: status }));
  }

  function renderPrompt(tt) {
    const a = state.active;
    const isBegin = prompt.type === 'begin';
    return h('div', { class: 'gp-prompt', role: 'alertdialog', 'aria-label': tt.pending, testid: 'gp-prompt' },
      h('p', {}, h('strong', { text: tt.pending + ' ' }), isBegin ? tt.pendingBegin : tt.pendingDiscard),
      h('div', { class: 'gp-row' },
        isBegin && h('button', { type: 'button', class: 'gp-btn gp-primary', testid: 'gp-resume', onclick: () => { prompt = null; selTopic = a.topicId; render(); } }, tt.resume),
        h('button', {
          type: 'button', class: 'gp-btn gp-danger', testid: isBegin ? 'gp-discard-begin' : 'gp-discard-confirm', disabled: busy,
          onclick: () => {
            const pr = prompt; prompt = null;
            run('discard', { id: a.id }, () => {
              clearAttempt(a.id); // only after the server confirmed, so a failed discard keeps typed answers
              if (pr.type === 'begin') queueMicrotask(() => run('begin', { topicId: pr.topicId }, null, (r) => !!r.active));
            }, (r) => r.active?.id !== a.id);
          },
        }, isBegin ? tt.discardBegin : tt.discardOnly),
        h('button', { type: 'button', class: 'gp-btn', testid: 'gp-prompt-cancel', onclick: () => { prompt = null; render(); } }, tt.cancel)));
  }

  function topicTitle(id, topics) { return topics.find((x) => x.id === id)?.title || ''; }

  function renderSolve(a, topics, tt) {
    const saved = loadAttempt(a.id);
    if (saved && restoredId !== a.id && (saved.confidence || (saved.answers || []).some(Boolean))) restoredId = a.id;
    const cur = {
      answers: a.hidden.map((_, i) => String(saved?.answers?.[i] ?? '')),
      confidence: CONF.includes(saved?.confidence) ? saved.confidence : null,
    };
    const persist = () => { saveAttempt(a.id, { answers: cur.answers, confidence: cur.confidence }); update(); };
    const respond = h('button', { type: 'button', class: 'gp-btn gp-primary', testid: 'gp-respond', onclick: submit }, tt.respond);
    const hint = h('span', { class: 'gp-note', id: `${uid}-hint`, text: tt.needAll });
    const ok = () => cur.confidence != null && cur.answers.every((x) => x.trim());
    function update() { respond.disabled = busy || !ok(); hint.hidden = ok(); }
    function submit() {
      if (!ok() || busy) return;
      const payload = { id: a.id, answers: cur.answers.map((x) => x.trim()), confidence: cur.confidence };
      run('respond', payload, () => clearAttempt(a.id), (r) => !(r.active?.id === a.id && r.active.phase !== 'rate'));
    }
    const fields = a.hidden.map((s, i) => h('div', { class: 'gp-field' },
      h('label', { for: `${uid}-ans-${i}`, class: 'gp-label', text: s.label }),
      h('input', {
        id: `${uid}-ans-${i}`, class: 'gp-input', type: 'text', autocomplete: 'off', spellcheck: 'false', testid: 'gp-answer', 'data-gp-i': i,
        'aria-label': tt.answerFor(s.label), value: cur.answers[i],
        oninput: (e) => { cur.answers[i] = e.target.value; persist(); },
        onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } },
      })));
    const group = h('fieldset', { class: 'gp-conf', testid: 'gp-confidence', 'aria-describedby': `${uid}-conf-help` },
      h('legend', { text: tt.confidence }),
      h('p', { class: 'gp-note', id: `${uid}-conf-help`, text: tt.confidenceHelp }),
      h('div', { class: 'gp-radios' }, CONF.map((n) => h('label', { class: 'gp-radio' },
        h('input', {
          type: 'radio', name: `${uid}-conf-${a.id}`, value: n, checked: cur.confidence === n, testid: 'gp-confidence-option', 'data-gp-i': n,
          onchange: () => { cur.confidence = n; persist(); },
        }), h('span', { text: tt.conf(n) })))));
    const box = h('div', { class: 'gp-attempt', testid: 'gp-attempt' },
      h('div', { class: 'gp-row gp-between' },
        h('h3', { class: 'gp-h3', text: `${tt.attempt}: ${topicTitle(a.topicId, topics)}` }),
        h('button', { type: 'button', class: 'gp-btn', testid: 'gp-discard', disabled: busy, onclick: () => { prompt = { type: 'discard' }; render(); } }, tt.discard)),
      restoredId === a.id && h('p', { class: 'gp-note', role: 'status', text: tt.restored }),
      h('p', { class: 'gp-note', 'data-gp-store': '', hidden: !storeFailed, text: tt.noStore }),
      h('p', { class: 'gp-q' }, h('strong', { text: `${tt.question}: ` }), h('span', { text: a.question })),
      a.visible.length > 0 && h('div', { testid: 'gp-visible' }, h('h4', { class: 'gp-h4', text: tt.shown }), stepList(a.visible, tt)),
      a.hidden.length > 0 && h('div', { testid: 'gp-hidden' }, h('h4', { class: 'gp-h4', text: tt.hidden }), fields),
      group, h('div', { class: 'gp-row' }, respond, hint));
    update();
    return box;
  }

  function compare(labels, answers, expected, tt) {
    return h('table', { class: 'gp-table', testid: 'gp-compare' },
      h('thead', {}, h('tr', {}, h('th', { text: '' }), h('th', { text: tt.yours }), h('th', { text: tt.ref }))),
      h('tbody', {}, labels.map((l, i) => h('tr', {}, h('th', { scope: 'row', text: l }), h('td', { text: answers?.[i] ?? '' }), h('td', { text: expected?.[i] ?? '' })))));
  }

  function renderRate(a, topics, tt) {
    const rate = (correct) => run('rate', { id: a.id, correct }, () => clearAttempt(a.id), (r) => r.active?.id !== a.id);
    return h('div', { class: 'gp-attempt', testid: 'gp-rate' },
      h('h3', { class: 'gp-h3', text: `${tt.attempt}: ${topicTitle(a.topicId, topics)}` }),
      h('p', { class: 'gp-q' }, h('strong', { text: `${tt.question}: ` }), h('span', { text: a.question })),
      h('p', { text: tt.rateTitle }),
      compare(a.hidden.map((x) => x.label), a.answers, a.expected, tt),
      a.confidence != null && h('p', { class: 'gp-note', text: `${tt.yourConf}: ${tt.conf(a.confidence)}` }),
      h('div', { class: 'gp-row' },
        h('button', { type: 'button', class: 'gp-btn gp-primary', testid: 'gp-rate-yes', disabled: busy, onclick: () => rate(true) }, tt.rateYes),
        h('button', { type: 'button', class: 'gp-btn', testid: 'gp-rate-no', disabled: busy, onclick: () => rate(false) }, tt.rateNo)));
  }

  function renderLast(l, topics, tt) {
    return h('div', { class: `gp-result ${l.correct ? 'gp-yes' : 'gp-no'}`, testid: 'gp-last', role: 'status' },
      h('h3', { class: 'gp-h3', text: `${tt.last}: ${topicTitle(l.topicId, topics)}` }),
      h('p', {}, h('strong', { text: l.correct ? tt.correct : tt.incorrect }), ` · ${tt.graded(l.grading)} · ${tt.yourConf}: ${tt.conf(l.confidence)}`),
      h('p', { class: 'gp-q', text: l.question }),
      compare(l.labels, l.answers, l.expected, tt),
      h('p', { testid: 'gp-next-level' }, h('strong', { text: `${tt.next}: ` }), String(l.nextLevel)));
  }

  function renderCalibration(p, tt) {
    const c = state?.calibration || { count: 0, bins: [], focus: [] };
    const f = ['automatic', 'self'].includes(calFilter) ? calFilter : 'all';
    const sub = (b) => {
      if (f === 'all') return { n: Number(b.n) || 0, correct: Number(b.correct) || 0 };
      return { n: Number(b[f]?.n) || 0, correct: Number(b[f]?.correct) || 0 };
    };
    const bins = [...(c.bins || [])].sort((x, y) => x.confidence - y.confidence);
    const total = f === 'all' ? c.count : bins.reduce((s, b) => s + sub(b).n, 0);
    const fid = `${uid}-gfilter`;
    p.append(h('h3', { class: 'gp-h3', text: tt.calTitle }),
      h('p', { class: 'gp-note', testid: 'gp-cal-scope', text: f === 'all' ? tt.calScope(c.count) : tt.calFilterScope(total, tt.filters[f]) }),
      h('div', { class: 'gp-filter' },
        h('label', { for: fid, class: 'gp-label', text: tt.filterLabel }),
        h('select', {
          id: fid, class: 'gp-input', testid: 'gp-grading-filter', disabled: busy,
          onchange: (e) => { calFilter = e.target.value; render(); },
        }, ['all', 'automatic', 'self'].map((k) => h('option', { value: k, selected: k === f, text: tt.filters[k] })))));
    if (!c.count) p.append(h('p', { class: 'gp-note', text: tt.calEmpty }));
    else if (!total) p.append(h('p', { class: 'gp-note', role: 'status', text: tt.calFilterEmpty(tt.filters[f]) }));
    if (bins.length) {
      p.append(h('table', { class: 'gp-table', testid: 'gp-bins' },
        h('thead', {}, h('tr', {}, h('th', { text: tt.binConf }), h('th', { text: tt.observed }), h('th', { text: '' }))),
        h('tbody', {}, bins.map((rawBin) => {
          const b = { confidence: rawBin.confidence, ...sub(rawBin) };
          const pct = b.n ? Math.round((b.correct / b.n) * 100) : null;
          const fill = h('div', { class: 'gp-fill' });
          fill.style.width = `${pct ?? 0}%`;
          const mark = h('div', { class: 'gp-mark', title: tt.conf(b.confidence) });
          mark.style.left = `${b.confidence}%`;
          return h('tr', { testid: 'gp-bin' },
            h('th', { scope: 'row', text: tt.conf(b.confidence) }),
            h('td', { text: pct == null ? tt.noData : `${b.correct}/${b.n} (${pct}%)` }),
            h('td', {}, h('div', { class: 'gp-track', 'aria-hidden': 'true' }, fill, mark)));
        }))));
    }
    p.append(h('h3', { class: 'gp-h3', text: tt.focus }));
    if (f !== 'all') p.append(h('p', { class: 'gp-note', testid: 'gp-focus-scope', text: tt.focusScope }));
    if (!c.focus.length) p.append(h('p', { class: 'gp-note', text: tt.focusEmpty }));
    p.append(h('ul', { class: 'gp-focus' }, c.focus.map((f, i) => {
      const ms = f.at < 1e12 ? f.at * 1000 : f.at;
      let when = '';
      try { when = new Date(ms).toLocaleString(lang?.() || undefined); } catch { when = new Date(ms).toLocaleString(); }
      return h('li', { class: 'gp-focus-item', testid: 'gp-focus-item' },
        h('div', {}, h('strong', { text: f.title || topicTitle(f.topicId, state.topics) }),
          h('div', { class: 'gp-note', text: `${tt.reasons[f.reason] || f.reason} · ${tt.yourConf}: ${tt.conf(f.confidence)} · ${when}` })),
        h('button', {
          type: 'button', class: 'gp-btn', testid: 'gp-focus-restart', 'data-gp-i': i, disabled: busy,
          onclick: () => { selTopic = f.topicId; tab = 'practice'; requestBegin(f.topicId); },
        }, tt.restart));
    })));
  }

  function renderCreate(p, tt) {
    const info = h('div', { class: 'gp-validation', testid: 'gp-create-info', 'aria-live': 'polite' });
    const submit = h('button', { type: 'button', class: 'gp-btn gp-primary', testid: 'gp-create-submit', onclick: doCreate }, tt.create);
    function check() {
      const { steps, errors } = parseSteps(draft.steps);
      const msgs = [];
      if (!draft.title.trim()) msgs.push(tt.errTitle);
      if (!draft.question.trim()) msgs.push(tt.errQuestion);
      errors.forEach((i) => msgs.push(tt.errLine(i)));
      if (steps.length < MIN_STEPS || steps.length > MAX_STEPS) msgs.push(tt.errCount);
      info.replaceChildren(h('p', { class: 'gp-note', text: tt.stepsCount(steps.length) }), ...msgs.map((m) => h('p', { class: 'gp-bad', text: m })));
      if (draft.note) info.append(h('p', { class: 'gp-note', text: draft.note }));
      submit.disabled = busy || msgs.length > 0;
      return { steps, ok: !msgs.length };
    }
    const edit = (k) => (e) => { draft[k] = e.target.value; draft.requestId = null; draft.note = ''; check(); };
    const stepsArea = h('textarea', {
      id: `${uid}-csteps`, class: 'gp-input gp-mono', rows: 7, testid: 'gp-create-steps', spellcheck: 'false',
      placeholder: 'x + 2 = 5 :: x = 3', value: draft.steps, oninput: edit('steps'),
    });
    function doCreate() {
      const { steps, ok } = check();
      if (!ok || busy) return;
      draft.requestId ||= crypto.randomUUID();
      const payload = { title: draft.title.trim(), question: draft.question.trim(), steps, requestId: draft.requestId };
      const before = new Set((state?.topics || []).map((x) => x.id));
      run('create', payload, (r) => {
        draft = { title: '', question: '', steps: '', requestId: null, note: '' };
        const fresh = r.topics.find((x) => !before.has(x.id)) || r.topics.find((x) => x.kind === 'custom' && x.title === payload.title);
        if (fresh) selTopic = fresh.id;
        tab = 'practice';
        status = tt.created;
      });
    }
    p.append(
      h('div', { class: 'gp-field' }, h('label', { for: `${uid}-ctitle`, class: 'gp-label', text: tt.cTitle }),
        h('input', { id: `${uid}-ctitle`, class: 'gp-input', type: 'text', testid: 'gp-create-title', value: draft.title, oninput: edit('title') })),
      h('div', { class: 'gp-field' }, h('label', { for: `${uid}-cq`, class: 'gp-label', text: tt.cQuestion }),
        h('textarea', { id: `${uid}-cq`, class: 'gp-input', rows: 3, testid: 'gp-create-question', value: draft.question, oninput: edit('question') })),
      h('div', { class: 'gp-field' }, h('label', { for: `${uid}-csteps`, class: 'gp-label', text: tt.cSteps }), stepsArea),
      h('div', { class: 'gp-row' },
        h('button', {
          type: 'button', class: 'gp-btn', testid: 'gp-use-selection',
          onclick: () => {
            const s = String(selection?.() || '').trim();
            if (!s) { draft.note = tt.noSel; check(); return; }
            draft.steps = draft.steps.trim() ? `${draft.steps.replace(/\s+$/, '')}\n${s}` : s;
            draft.requestId = null;
            draft.note = tt.inserted(s.split(/\r?\n/).filter((x) => x.trim()).length);
            stepsArea.value = draft.steps;
            check();
          },
        }, tt.useSel), submit),
      info);
    check();
  }

  // ---- public API ----------------------------------------------------------------
  function open(initialTab = 'practice') {
    if (!dialog) build();
    tab = ['practice', 'calibration', 'create'].includes(initialTab) ? initialTab : 'practice';
    render();
    if (!dialog.open) dialog.showModal();
    if (!busy) {
      run('state', undefined, (r) => {
        if (r.active && !prompt) selTopic = r.active.topicId;
      });
    }
  }

  function reset() {
    epoch++;
    busy = false;
    loaded = false;
    state = null;
    selTopic = null;
    error = null;
    prompt = null;
    status = '';
    restoredId = null;
    calFilter = 'all';
    draft = { title: '', question: '', steps: '', requestId: null, note: '' };
    if (dialog) {
      if (dialog.open) dialog.close();
      render();
    }
  }

  return { open, reset };
}
