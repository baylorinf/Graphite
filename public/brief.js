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
//   memory    Keep starts separate from completion. Assignment state comes from Canvas,
//             and review counts come from the scheduler after each session.
import { t, getLang } from '/i18n.js';
import * as AI from '/ai.js';
import * as RV from '/review.js';
import { ICON, TAB_ICON } from '/icons.js';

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
  for (const k of ['shown', 'started', 'skipped']) if (patch[k]) d[k] = [...new Set([...(d[k] || []), ...patch[k]])];
  if (patch.restore) d.skipped = d.skipped.filter(id => id !== patch.restore);
  m.days[day] = d;
  // Two weeks are enough to know what was left undone.
  for (const k of Object.keys(m.days).sort().slice(0, -14)) delete m.days[k];
  H.store.set(memKey(), m);
}
// Ids shown on an earlier day and neither done nor skipped since: carried over.
function leftOver() {
  const m = memory(), today = todayKey(), out = new Set();
  const days = Object.keys(m.days).filter(k => k < today).sort().slice(-3);
  const done = new Set(days.flatMap(k => m.days[k].skipped || []));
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
      due.sort((x, y) => x.at - y.at).forEach(({ c, a, at }) => {
        const hours = (at - now) / 3600000;
        cands.push({ id: ['due', cs.accountKey, c.id, a.id].join(':'), kind: 'due',
          target: { accountKey: cs.accountKey, courseId: c.id, assignmentId: a.id }, minutes: 60, score: hours <= 48 ? 100 - hours / 4 : 35 - hours / 24, urgent: hours <= 48,
          title: a.title || t('brief.doCanvas'), detail: c.name + ' · ' + t('brief.dueIn', { when: when(at, lang) }) });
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
    const queue = RV.dueQueue();
    const hot = confused.length ? queue.filter(c => mentions(c.path, confused)).length : 0;
    const n = s.due;
    sources.review = { due: s.due, fresh: s.newToday, mistakes, streak: s.streak };
    if (n) cands.push({ id: 'review:' + todayKey(), kind: 'review', count: n, minutes: Math.max(10, Math.round(n * 0.8 + mistakes * 4)), score: 50 + (mistakes ? 10 : 0) + (hot ? 10 : 0), hot: !!hot,
      title: queue.length && queue.every(c => c.path === queue[0].path) && queue[0].note ? queue[0].note : t('review.title'),
      detail: [t('today.due', {n}), s.newToday ? t('today.fresh', { n: s.newToday }) : '', mistakes ? t('brief.mistakes', { n: mistakes }) : '', hot ? t('brief.hotCards', { n: hot }) : ''].filter(Boolean).join(' · ') });
    if (!n && s.newToday) cands.push({ id: 'fresh:' + todayKey(), kind: 'fresh', count: s.newToday, minutes: s.newToday, score: 25,
      title: t('today.fresh', { n: s.newToday }), detail: t('today.noDue') });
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
  if (c.kind === 'fresh') r.push(t('today.noDue'));
  return r.join(' ');
}
function rank(cands) {
  return cands.slice().sort((a, b) => b.score - a.score).map(c => ({ ...c, why: ruleReason(c) }));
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
const aiUsable = () => { const v = AI.choice('brief'); return v !== 'off' && v !== AI.CC && AI.options('brief').some(o => o.value === v && o.ready); };
function factsText(cands, sources) {
  const lines = [`Today: ${todayKey()} (${new Date().toLocaleDateString('en', { weekday: 'long' })})`, ''];
  lines.push('Candidate tasks (id | kind | estimated minutes | task | details):');
  for (const [i, c] of cands.entries()) lines.push(`- ${shortId(i)} | ${c.kind}${c.urgent ? ' (urgent)' : ''}${c.hot ? ' (about an open confusion)' : ''}${c.carried ? ' (left undone yesterday)' : ''} | ${c.minutes} | ${c.title} | ${c.detail || ''}`);
  lines.push('', 'Sources: ' + JSON.stringify(sources));
  return lines.join('\n');
}

/* ---------- Today tab ---------- */
const view = () => document.getElementById('today-view');
let request, cache, renderedDay;
export const autoOpen = () => H.store.get('briefAuto', true);
export function show() {
  view().hidden = false;
  document.title = t('ribbon.short.brief') + ' - Graphite';
  refresh();
}
export function hide() {
  request?.abort();
  view().hidden = true;
}
export function refreshIfVisible() {
  if (!view().hidden) refresh();
}
export function checkDay() {
  if (renderedDay !== todayKey()) refreshIfVisible();
}

// Opening files and returning to Today should not send the same facts to an AI again.
// Recompute the local queue every time. Keep any AI ordering in memory only.
async function refresh(force = false) {
  request?.abort();
  const ctl = request = new AbortController();
  const el = view();
  renderedDay = todayKey();
  if (!el.childElementCount) el.textContent = t('brief.gathering');
  try {
    const g = await gather();
    if (ctl.signal.aborted) return;
    // More deadlines stay accessible locally without expanding the brief sent for ranking.
    let due = 0;
    const candidates = g.cands.filter(c => c.kind !== 'due' || ++due <= 3);
    const facts = factsText(candidates, g.sources);
    const key = JSON.stringify([getLang(), H.S.vault, AI.choice('brief'), AI.label(AI.choice('brief'), 'brief'), facts, candidates.map(c => c.id)]);
    const ai = aiUsable() && candidates.length > 1;
    const saved = !force && ai && cache?.key === key ? cache.result : null;
    render(g, saved, !!ai && !saved);
    if (!ai || saved) return;
    let result;
    try {
      const out = await AI.request('brief', 'brief', { title: 'Today', content: facts }, { signal: ctl.signal });
      result = checkAiOrder(candidates, out);
    } catch (error) {
      result = { error: AI.errorText(error, AI.choice('brief')) };
    }
    if (ctl.signal.aborted) return;
    cache = { key, result };
    render(g, result, false);
  } catch (error) {
    if (!ctl.signal.aborted) {
      el.textContent = String(error.message || error);
      const retry = el.appendChild(document.createElement('button'));
      retry.className = 'mod-button'; retry.textContent = t('today.refresh');
      retry.onclick = () => refresh(true);
    }
  }
}

function glyph(kind) {
  const shape = {due: ICON.calendar, review: ICON.brain, fresh: ICON.cap, confusion: ICON.help,
    new: TAB_ICON.pdf, next: ICON.checklist, read: TAB_ICON.pdf, note: TAB_ICON.note}[kind];
  return `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${shape}</svg>`;
}

function render(g, result, busy) {
  const el = view(), day = todayKey(), m = memory().days[day] || {};
  const skipped = new Set(m.skipped), started = new Set([...(m.started || []), ...(m.done || [])]);
  const all = rank(g.cands);
  const priorities = result?.items || [];
  // Missing recommendations and postponed tasks must remain reachable.
  const items = [...priorities, ...all.filter(c => !priorities.some(p => p.id === c.id))];
  const active = items.filter(c => !skipped.has(c.id));
  const later = items.filter(c => skipped.has(c.id));
  const visible = active.slice(0, 3);
  remember(day, { shown: visible.map(c => c.id) });

  const btn = (what, text, primary = false) => `<button type="button" data-do="${what}" class="mod-button${primary ? ' mod-cta' : ''}">${esc(text)}</button>`;
  const row = c => {
    const idx = items.indexOf(c), was = started.has(c.id), paused = skipped.has(c.id);
    const action = { due: 'canvas', review: 'review', fresh: 'fresh' }[c.kind] || 'open';
    const label = c.kind === 'due' ? t(was ? 'today.continueWork' : 'brief.doCanvas')
      : c.kind === 'review' ? t(was ? 'today.continueReview' : 'today.review', { n: c.count })
      : c.kind === 'fresh' ? t('today.learn') : t(was ? 'today.resume' : 'brief.doOpen');
    return `<li class="brief-item${c.urgent ? ' is-urgent' : ''}" data-i="${idx}">
      ${glyph(c.kind)}
      <div class="brief-main"><div class="brief-title">${esc(c.title)}</div>
        ${c.detail ? `<div class="brief-detail" data-md="${idx}"></div>` : ''}</div>
      <div class="brief-do">${paused ? btn('restore', t('today.restore')) : btn(action, label, visible[0] === c)}</div></li>`;
  };
  const other = active.slice(3).concat(later);
  const recent = H.recentReading().filter(p => !items.some(c => c.path === p)).slice(0, 3);
  const keptOpen = new Set([...el.querySelectorAll('details[open]')].map(x => x.className));
  const by = busy ? t('brief.aiBusy', {who: AI.label(AI.choice('brief'), 'brief')})
    : result?.kept ? t('brief.byAi', {who: AI.label(AI.choice('brief'), 'brief'), kept: result.kept, proposed: result.proposed})
      : result?.error ? t('brief.aiFailed') + ' ' + result.error : t('today.rules');
  const s = g.sources;
  const sources = [
    s.canvas && t('brief.src.canvas', s.canvas),
    s.review && t('brief.src.review', {n:s.review.due, m:s.review.mistakes}),
    s.brain && t('brief.src.brain', {n:s.brain.confusions}),
  ].filter(Boolean);
  el.innerHTML = `<div class="today-inner">
    <header class="today-head"><h1 id="today-title">${esc(t('ribbon.short.brief'))}</h1>
      <time>${esc(new Date().toLocaleDateString(getLang(), {weekday:'long', month:'long', day:'numeric'}))}</time>
      <button type="button" data-a="again">${esc(t('today.refresh'))}</button></header>
    ${visible.length ? `<ol class="brief-list">${visible.map(row).join('')}</ol>` : `<p class="brief-empty">${esc(t('today.clear'))}</p>`}
    ${other.length ? `<details class="today-more"><summary>${esc(t('today.more', {n:other.length}))}</summary>
      <ol class="brief-list">${other.map(row).join('')}</ol></details>` : ''}
    ${recent.length ? `<h2>${esc(t('today.read'))}</h2><ul class="today-recent">${recent.map((path, i) => {
      const pdf = /\.pdf$/i.test(path), page = pdf && H.pdfPage(path);
      return `<li><button type="button" data-recent="${i}" title="${esc(path)}">${glyph(pdf ? 'read' : 'note')}
        <span>${esc(H.baseName(path))}</span><small>${esc(page ? t('today.page', { n:page }) : path.split('/').slice(-2,-1).join(''))}</small></button></li>`;
    }).join('')}</ul>` : ''}
    <details class="today-why"><summary>${esc(t('today.why'))}</summary>
      ${result?.headline ? `<p>${esc(result.headline)}</p>` : ''}
      ${active.map(c => `<div class="today-reason" data-i="${items.indexOf(c)}"><div><b>${esc(c.title)}</b>
        <p>${esc(c.why)} · ${esc(t('brief.min',{n:c.minutes}))}</p></div>
        <div>${c.pdf ? btn('summary', t('brief.doSummary')) : ''}${btn('skip', t('brief.skip'))}</div></div>`).join('')}
      <p>${esc(sources.join(' · '))}</p><p>${esc(by)}</p>
      <button type="button" data-a="ai">${esc(t('brief.aiSettings'))}</button>
    </details></div>`;
  for (const det of el.querySelectorAll('details')) det.open = keptOpen.has(det.className);
  for (const d of el.querySelectorAll('[data-md]')) {
    const c = items[+d.dataset.md];
    if (c.kind === 'confusion' || c.kind === 'next') H.renderInto(d, c.detail, '', 1);
    else d.textContent = c.detail;
  }
  el.querySelector('[data-a=again]').onclick = () => refresh(true);
  el.querySelector('[data-a=ai]').onclick = () => H.openSettings('ai');
  for (const b of el.querySelectorAll('[data-recent]')) b.onclick = () => H.openFile(recent[+b.dataset.recent]);
  for (const b of el.querySelectorAll('[data-do]')) b.onclick = async () => {
    const c = items[+b.closest('[data-i]').dataset.i], what = b.dataset.do;
    if (what === 'skip' || what === 'restore') {
      remember(day, what === 'skip' ? { skipped: [c.id] } : { restore: c.id });
      render(g, result, busy);
      return;
    }
    b.disabled = true;
    try {
      let ok = true;
      if (what === 'canvas') ok = await H.openAssignment(c.target);
      else if (what === 'review') ok = await RV.startDueReview({ onClose: refreshIfVisible });
      else if (what === 'fresh') ok = await RV.startNewReview({ onClose: refreshIfVisible });
      else {
        ok = await H.openFile(c.path);
        if (ok && what === 'summary') H.summarize(c.path);
      }
      if (ok) remember(day, { started: [c.id] });
    } catch (error) { H.toast(error.message); }
    finally { b.disabled = false; }
  };
}
