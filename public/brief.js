// Today's study brief: Graphite's proactive agent.
//
//   perceive  Graphite gathers today's facts itself: new course files from Canvas, unsubmitted assignments and their
//             deadlines, review questions and mistakes that are due, open confusions and next steps from the study
//             record (Claude Brain). Nothing is sent anywhere for this.
//   plan      Each fact becomes a candidate task with an id. Graphite ranks them with fixed rules (works offline, no
//             key); if an AI is chosen for "Today's brief", it re-ranks them and writes one reason per task.
//   check     The AI may only order the candidates Graphite gave it: unknown or repeated ids are dropped, and the
//             brief says how many were kept.
//   confirm   Nothing happens until the student presses a task's button (open the file, summarise it, start the
//             review, open the assignment).
//   memory    What was shown, done and skipped is kept per vault on this computer; a task left undone yesterday
//             moves up today and says so.
import { t, getLang } from '/i18n.js';
import * as AI from '/ai.js';
import * as RV from '/review.js';

let H = null;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DAY = 86400000;
const todayKey = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

export function initBrief(host) { H = host; }

/* ---------- memory (per vault, on this computer) ---------- */
const memKey = () => 'brief:' + (H.S.vault || '');
function memory() { return H.store.get(memKey(), { days: {} }); }
function remember(day, patch) {
  const m = memory();
  const d = m.days[day] || { shown: [], done: [], skipped: [] };
  for (const k of ['shown', 'done', 'skipped']) if (patch[k]) d[k] = [...new Set([...d[k], ...patch[k]])];
  m.days[day] = d;
  // Two weeks are enough to know what was left undone.
  for (const k of Object.keys(m.days).sort().slice(0, -14)) delete m.days[k];
  H.store.set(memKey(), m);
}
// Ids shown on an earlier day and neither done nor skipped since: carried over.
function leftOver() {
  const m = memory(), today = todayKey(), out = new Set();
  const days = Object.keys(m.days).filter(k => k < today).sort().slice(-3);
  const done = new Set(Object.values(m.days).flatMap(d => [...d.done, ...d.skipped]));
  for (const k of days) for (const id of m.days[k].shown) if (!done.has(id)) out.add(id);
  return out;
}

/* ---------- perceive ---------- */
async function readNote(path) {
  const r = await fetch('/api/file?path=' + encodeURIComponent(path)).catch(() => null);
  if (!r?.ok) return null;
  return (await r.json().catch(() => ({}))).content ?? null;
}
// "- [ ] **LA · LA15**: How would I …? Next step: … _(since 2026-11-19)_" before "## Resolved".
function parseConfusions(md) {
  const open = String(md || '').split(/^##\s+Resolved/im)[0];
  return open.split(/\r?\n/).map(l => /^\s*-\s*\[ \]\s*(?:\*\*(.+?)\*\*\s*[:：]?\s*)?(.+?)\s*(?:_\(since (\d{4}-\d{2}-\d{2})\)_)?\s*$/.exec(l))
    .filter(Boolean).map(m => ({ tag: (m[1] || '').trim(), text: m[2].replace(/\s*Next step:.*$/i, '').trim(), since: m[3] || '' }));
}
function parseNext(md) {
  return String(md || '').split(/\r?\n/).map(l => /^\s*\d+\.\s+(.+)$/.exec(l)?.[1]).filter(Boolean)
    .map(s => s.replace(/\s+·\s+`[^`]*`.*$/, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').trim()).slice(0, 3);
}
// The course a confusion is about: "LA · LA15" → "LA", matched against Study settings' course codes and names.
function courseWords(tag, courses) {
  const code = tag.split(/[·:]/)[0].trim();
  if (!code) return [];
  const name = courses[code] || Object.entries(courses).find(([, v]) => v === code)?.[1] || '';
  return [code, name].filter(Boolean).map(s => s.toLowerCase());
}
const mentions = (path, words) => { const p = String(path || '').toLowerCase(); return words.some(w => w.length > 1 && p.includes(w)); };

export async function gather() {
  const now = Date.now(), lang = getLang();
  const st = await AI.studySettings().catch(() => null);
  const courses = st?.profile?.courses || {};
  const brain = AI.studyFolder();
  const sources = { canvas: null, review: null, brain: null };
  const cands = [];

  // Study record: open confusions and next steps.
  const [conf, next] = await Promise.all([readNote(brain + '/confusions.md'), readNote(brain + '/next.md')]);
  const confusions = parseConfusions(conf);
  const confused = confusions.flatMap(c => courseWords(c.tag, courses));
  sources.brain = conf == null && next == null ? null : { confusions: confusions.length, next: parseNext(next).length };

  // Canvas: files filed by the last automatic pull, and assignments still to hand in.
  try {
    const cs = await H.canvasStatus();
    if (cs && (cs.snapshot || cs.lastPull)) {
      const pull = cs.lastPull, added = pull?.mirror?.added || [];
      const recent = pull?.finishedAt && (H.store.get('canvasSeen') !== pull.finishedAt || now - Date.parse(pull.finishedAt) < 2 * DAY);
      const files = recent ? added.filter(a => a?.path) : [];
      const byCourse = new Map();
      for (const f of files) byCourse.set(f.course || f.folder || '', [...(byCourse.get(f.course || f.folder || '') || []), f]);
      [...byCourse.entries()].slice(0, 3).forEach(([course, list], i) => {
        const first = list.find(f => /\.pdf$/i.test(f.path)) || list[0];
        const hot = confused.length && list.some(f => mentions(f.path, confused) || mentions(course, confused));
        cands.push({ id: 'new:' + first.path, kind: 'new', minutes: 20 * Math.min(list.length, 2), score: 60 + (hot ? 20 : 0), hot,
          title: t('brief.newFiles', { course: course || t('brief.course'), n: list.length }), detail: list.slice(0, 3).map(f => f.path.split('/').pop()).join(' · '),
          path: first.path, pdf: /\.pdf$/i.test(first.path) });
      });
      const due = [];
      for (const c of cs.snapshot?.courses || []) for (const a of c.assignments || []) {
        const at = Date.parse(a.dueAt);
        if (!Number.isFinite(at) || a.submitted || a.excused || at < now || at - now > 7 * DAY) continue;
        due.push({ c, a, at });
      }
      due.sort((x, y) => x.at - y.at).slice(0, 3).forEach(({ c, a, at }) => {
        const hours = (at - now) / 3600000;
        cands.push({ id: 'due:' + c.id + ':' + a.id, kind: 'due', minutes: 60, score: hours <= 48 ? 100 - hours / 4 : 35 - hours / 24, urgent: hours <= 48,
          title: t('brief.due', { title: a.title }), detail: c.name + ' · ' + t('brief.dueIn', { when: when(at, lang) }) });
      });
      sources.canvas = { files: files.length, due: due.length };
    }
  } catch { /* Canvas not connected */ }

  // Review: questions and mistakes due today.
  try {
    await RV.whenReady();
    const s = RV.stats();
    const today = RV.today();
    const mistakes = RV.items('mistake').filter(i => (RV.dueOf(i.id) ?? Infinity) <= today).length;
    const queue = RV.todaysQueue();
    const hot = confused.length ? queue.filter(c => mentions(c.path, confused)).length : 0;
    const n = s.due + s.newToday;
    sources.review = { due: s.due, fresh: s.newToday, mistakes, streak: s.streak };
    if (n || mistakes) cands.push({ id: 'review:' + todayKey(), kind: 'review', minutes: Math.max(10, Math.round(n * 0.8 + mistakes * 4)), score: 50 + (mistakes ? 10 : 0) + (hot ? 10 : 0), hot: !!hot,
      title: t('brief.review', { n }), detail: [mistakes ? t('brief.mistakes', { n: mistakes }) : '', hot ? t('brief.hotCards', { n: hot }) : '', s.streak ? t('brief.streak', { n: s.streak }) : ''].filter(Boolean).join(' · ') });
  } catch { /* review not ready */ }

  // The oldest open confusion and the first next step.
  confusions.slice().sort((a, b) => (a.since || '9').localeCompare(b.since || '9')).slice(0, 2).forEach((c, i) => {
    const days = c.since ? Math.round((now - Date.parse(c.since)) / DAY) : 0;
    cands.push({ id: 'confusion:' + (c.tag || '') + ':' + c.text.slice(0, 40), kind: 'confusion', minutes: 30, score: 42 - i * 6 + Math.min(days, 30) / 6,
      title: t('brief.confusion', { tag: c.tag || '' }), detail: c.text.length > 140 ? c.text.slice(0, 140) + '…' : c.text, path: brain + '/confusions.md', since: days });
  });
  parseNext(next).slice(0, 1).forEach(s => cands.push({ id: 'next:' + s.slice(0, 40), kind: 'next', minutes: 25, score: 28,
    title: t('brief.next'), detail: s.length > 140 ? s.slice(0, 140) + '…' : s, path: brain + '/next.md' }));

  // Memory: what was left undone moves up.
  const carried = leftOver();
  for (const c of cands) if (carried.has(c.id)) { c.carried = true; c.score += 15; }
  return { cands, sources };
}
function when(at, lang) {
  const d = new Date(at);
  const time = d.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' });
  // "Today" and "tomorrow" by the local calendar, not by hours left: 47 hours from 09:00 is the day after tomorrow.
  const day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((day(d) - day(new Date())) / 86400000);
  if (days === 0) return t('brief.today', { time });
  if (days === 1) return t('brief.tomorrow', { time });
  return d.toLocaleDateString(lang, { weekday: 'short', month: 'numeric', day: 'numeric' }) + ' ' + time;
}

/* ---------- plan ---------- */
function ruleReason(c) {
  const r = [];
  if (c.kind === 'due') r.push(c.urgent ? t('brief.why.urgent') : t('brief.why.week'));
  if (c.hot) r.push(t('brief.why.hot'));
  if (c.kind === 'review') r.push(t('brief.why.review'));
  if (c.kind === 'new' && !c.hot) r.push(t('brief.why.new'));
  if (c.kind === 'confusion') r.push(c.since ? t('brief.why.since', { n: c.since }) : t('brief.why.confusion'));
  if (c.kind === 'next') r.push(t('brief.why.next'));
  if (c.carried) r.push(t('brief.why.carried'));
  return r.join(' ');
}
function rank(cands) {
  return cands.slice().sort((a, b) => b.score - a.score).slice(0, 4).map(c => ({ ...c, why: ruleReason(c) }));
}
// The AI sees each candidate under a short id (T1, T2, …) and may only reorder them; anything else is left out
// (and counted).
const shortId = i => 'T' + (i + 1);
export function checkAiOrder(cands, out) {
  const byId = new Map(cands.map((c, i) => [shortId(i), c])), seen = new Set(), items = [];
  const given = Array.isArray(out?.items) ? out.items : [];
  for (const x of given) {
    const c = byId.get(String(x?.id ?? '').trim().toUpperCase());
    if (!c || seen.has(c.id)) continue;
    seen.add(c.id);
    items.push({ ...c, why: String(x.why || '').trim() || ruleReason(c) });
  }
  return { items: items.slice(0, 5), proposed: given.length, kept: Math.min(items.length, 5), headline: String(out?.headline || '') };
}
const aiUsable = () => { const v = AI.choice('brief'); return v !== 'off' && v !== AI.CC && (AI.isLocal(v) || !!AI.PROVIDERS[v]); };
function factsText(cands, sources) {
  const lines = [`Today: ${todayKey()} (${new Date().toLocaleDateString('en', { weekday: 'long' })})`, ''];
  lines.push('Candidate tasks (id | kind | estimated minutes | task | details):');
  for (const [i, c] of cands.entries()) lines.push(`- ${shortId(i)} | ${c.kind}${c.urgent ? ' (urgent)' : ''}${c.hot ? ' (about an open confusion)' : ''}${c.carried ? ' (left undone yesterday)' : ''} | ${c.minutes} | ${c.title} | ${c.detail || ''}`);
  lines.push('', 'Sources: ' + JSON.stringify(sources));
  return lines.join('\n');
}

/* ---------- the window ---------- */
let win = null;
function close() { win?.ctl?.abort(); win?.el.remove(); win = null; document.removeEventListener('keydown', onKey, true); }
const onKey = e => { if (e.key === 'Escape' && win) { e.preventDefault(); e.stopPropagation(); close(); } };

export const autoOpen = () => H.store.get('briefAuto', true);
// The student already started doing something: a brief popping up now would get in the way.
let busySince = 0;
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => { busySince ||= Date.now(); }, { capture: true, once: true });
const otherWindowOpen = () => !!document.querySelector('.review-modal:not(.brief-modal), .settings-modal:not(.hidden), dialog[open], #modal:not(.hidden)');
// Once a day, at start of the desktop app: only when there is something to say and nothing else is going on.
export async function maybeAutoOpen() {
  if (!window.myobsidianDesktop || !autoOpen() || busySince || H.store.get('briefShownOn') === todayKey() + (H.S.vault || '')) return;
  const g = await gather().catch(() => null);
  if (!g?.cands.length || busySince || otherWindowOpen()) return;
  H.store.set('briefShownOn', todayKey() + (H.S.vault || ''));
  openBrief(g);
}

export async function openBrief(pre) {
  close();
  const el = document.body.appendChild(document.createElement('div'));
  el.className = 'review-modal ai-tool brief-modal';
  el.innerHTML = `<div class="review-bg"></div><div class="review-box">
    <div class="review-head"><span class="review-title">${esc(t('brief.title'))}</span><span class="review-progress muted">${esc(new Date().toLocaleDateString(getLang(), { weekday: 'long', month: 'long', day: 'numeric' }))}</span><button class="review-x">×</button></div>
    <div class="review-card scroll brief-body"><div class="check-busy"><span class="spinner"></span><span>${esc(t('brief.gathering'))}</span></div></div>
    <div class="review-actions brief-actions"></div></div>`;
  win = { el, ctl: new AbortController() };
  el.querySelector('.review-bg').onclick = close;
  el.querySelector('.review-x').onclick = close;
  document.addEventListener('keydown', onKey, true);
  const me = win;
  const g = pre || await gather().catch(() => ({ cands: [], sources: {} }));
  if (win !== me) return;
  let items = rank(g.cands), headline = '', check = null, aiState = aiUsable() && g.cands.length > 1 ? 'busy' : 'off';
  const draw = () => { if (win === me) render(me, g, items, headline, check, aiState); };
  draw();
  remember(todayKey(), { shown: items.map(c => c.id) });
  if (aiState !== 'busy') return;
  try {
    const out = await AI.request('brief', 'brief', { title: 'Today', content: factsText(g.cands, g.sources) }, { signal: me.ctl.signal });
    const r = checkAiOrder(g.cands, out);
    if (r.items.length) { items = r.items; headline = r.headline; remember(todayKey(), { shown: items.map(c => c.id) }); }
    check = r; aiState = r.items.length ? 'done' : 'empty';
  } catch (e) {
    if (e?.name === 'AbortError') return;
    aiState = 'failed'; check = { error: AI.errorText(e, AI.choice('brief')) };
  }
  draw();
}

const ICON = { new: '📥', due: '⏰', review: '🔁', confusion: '❓', next: '➡️' };
function render(me, g, items, headline, check, aiState) {
  const body = me.el.querySelector('.brief-body'), actions = me.el.querySelector('.brief-actions');
  const s = g.sources, m = memory().days[todayKey()] || { done: [], skipped: [] };
  const sensed = [
    s.canvas ? t('brief.src.canvas', { files: s.canvas.files, due: s.canvas.due }) : t('brief.src.noCanvas'),
    s.review ? t('brief.src.review', { n: s.review.due + s.review.fresh, m: s.review.mistakes }) : '',
    s.brain ? t('brief.src.brain', { n: s.brain.confusions }) : t('brief.src.noBrain'),
  ].filter(Boolean);
  const minutes = items.filter(c => !m.done.includes(c.id) && !m.skipped.includes(c.id)).reduce((a, c) => a + c.minutes, 0);
  const by = aiState === 'busy' ? `<span class="spinner"></span> ${esc(t('brief.aiBusy', { who: AI.label(AI.choice('brief'), 'brief') }))}`
    : aiState === 'done' ? esc(t('brief.byAi', { who: AI.label(AI.choice('brief'), 'brief'), kept: check.kept, proposed: check.proposed }))
      : aiState === 'failed' ? `<span class="mod-warning">${esc(t('brief.aiFailed'))}</span> <span class="muted">${esc(check.error || '')}</span>`
        : esc(t('brief.byRules'));
  if (!items.length) {
    body.innerHTML = `<div class="brief-flow">${flow('perceive')}</div><p class="brief-sensed muted">${esc(t('brief.sensed'))} ${esc(sensed.join(' · '))}</p>
      <div class="review-done"><div class="review-done-icon">✔</div><h2>${esc(t('brief.nothing'))}</h2></div>`;
  } else {
    body.innerHTML = `<div class="brief-flow">${flow(aiState === 'busy' ? 'plan' : 'confirm')}</div>
      <p class="brief-sensed muted">${esc(t('brief.sensed'))} ${esc(sensed.join(' · '))}</p>
      <h2 class="brief-h">${esc(headline || t('brief.headline', { n: items.length, min: minutes }))}</h2>
      <ol class="brief-list">${items.map((c, i) => {
        const done = m.done.includes(c.id), skipped = m.skipped.includes(c.id);
        return `<li class="brief-item${done ? ' is-done' : ''}${skipped ? ' is-skipped' : ''}${c.urgent ? ' is-urgent' : ''}" data-i="${i}">
          <div class="brief-ico">${ICON[c.kind] || '•'}</div>
          <div class="brief-main"><div class="brief-title">${esc(c.title)}${c.carried ? ` <span class="brief-tag">${esc(t('brief.carried'))}</span>` : ''}${c.hot ? ` <span class="brief-tag hot">${esc(t('brief.hot'))}</span>` : ''}</div>
            ${c.detail ? `<div class="brief-detail muted" data-md="${i}"></div>` : ''}
            <div class="brief-why">${esc(c.why)}</div></div>
          <div class="brief-do">${done ? `<span class="muted">${esc(t('brief.started'))}</span>` : skipped ? `<span class="muted">${esc(t('brief.skipped'))}</span>`
            : `${buttons(c)}<button class="mod-button brief-skip" data-skip="${i}" title="${esc(t('brief.skip'))}">${esc(t('brief.skip'))}</button>`}
            <span class="brief-min muted">${esc(t('brief.min', { n: c.minutes }))}</span></div></li>`;
      }).join('')}</ol>`;
  }
  // Details come from the student's own notes: Markdown with $maths$, shown rendered and on one line.
  body.querySelectorAll('[data-md]').forEach(el => {
    H.renderInto(el, items[+el.dataset.md].detail, '', 1);
    el.innerHTML = el.innerHTML.replace(/<\/?p>/g, ' ').trim();
  });
  body.insertAdjacentHTML('beforeend', `<p class="brief-by muted">${by}</p>`);
  actions.innerHTML = `<label class="brief-auto"><input type="checkbox" ${autoOpen() ? 'checked' : ''}> ${esc(t('brief.auto'))}</label>
    <button class="mod-button" data-a="ai">${esc(t('brief.aiSettings'))}</button>
    <button class="mod-button" data-a="again">${esc(t('brief.again'))}</button>
    <button class="mod-button mod-cta" data-a="close">${esc(t('review.close'))}</button>`;
  actions.querySelector('input').onchange = e => H.store.set('briefAuto', e.target.checked);
  actions.querySelector('[data-a=close]').onclick = close;
  actions.querySelector('[data-a=again]').onclick = () => openBrief();
  actions.querySelector('[data-a=ai]').onclick = () => { close(); H.openSettings('ai'); };
  body.querySelectorAll('[data-do]').forEach(b => b.onclick = () => act(items[+b.closest('[data-i]').dataset.i], b.dataset.do));
  body.querySelectorAll('[data-skip]').forEach(b => b.onclick = () => { remember(todayKey(), { skipped: [items[+b.dataset.skip].id] }); render(me, g, items, headline, check, aiState); });
}
function flow(at) {
  const steps = ['perceive', 'plan', 'check', 'confirm', 'act', 'memory'];
  const k = steps.indexOf(at);
  return steps.map((s, i) => `<span class="brief-step${i < k ? ' past' : i === k ? ' now' : ''}">${esc(t('tr.phase.' + s))}</span>`).join('<span class="brief-arrow">→</span>');
}
function buttons(c) {
  const b = (what, label, cta) => `<button class="mod-button${cta ? ' mod-cta' : ''}" data-do="${what}">${esc(label)}</button>`;
  if (c.kind === 'new') return (c.pdf ? b('summary', t('brief.doSummary'), true) : '') + b('open', t('brief.doOpen'), !c.pdf);
  if (c.kind === 'due') return b('canvas', t('brief.doCanvas'), true);
  if (c.kind === 'review') return b('review', t('brief.doReview'), true);
  return b('open', t('brief.doOpen'), true);
}
// Every action is the student's own click, and each one opens what the task is about; nothing is changed here.
async function act(c, what) {
  if (!c) return;
  remember(todayKey(), { done: [c.id] });
  close();
  if (what === 'summary') { await H.openFile(c.path); H.summarize(c.path); }
  else if (what === 'open') await H.openFile(c.path);
  else if (what === 'canvas') H.runCommand('sjtu-canvas');
  else if (what === 'review') RV.startDailyReview();
}
