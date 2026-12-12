import katex from '/lib/katex/katex.mjs';
import { getLang, t } from '/i18n.js';
import { canvasText } from '/canvas-strings.js';
import { createSubmissionDialog, supportedTypes, answersDraft, evidenceOf, explicitEvidence, verdict } from '/canvas-submit.js';

const ORIGIN = 'https://oc.sjtu.edu.cn';
const GROUPS = ['files', 'assignments', 'requirements', 'announcements', 'modules', 'quizzes', 'events', 'discussions', 'pages'];
const STEP = 12;
const CHANGE_STEP = 3;
const AGENDA_PREVIEW = 3;
const label = key => canvasText(getLang(), key);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
function schoolLink(value) {
  if (!value) return '';
  try {
    const url = new URL(value, ORIGIN);
    return url.origin === ORIGIN && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}
const link = (title, url) => {
  const href = schoolLink(url);
  return href ? `<a href="${esc(href)}" data-cv-read="${esc(href)}">${esc(title)}</a>` : esc(title);
};
const button = (action, text, cls = '', attrs = '') =>
  `<button type="button" class="mod-button ${cls}" data-cv="${action}" ${attrs}>${esc(text)}</button>`;
const dateOnly = value => /^\d{4}-\d{2}-\d{2}$/.test(value);
function dateValue(value) {
  if (!value) return null;
  const date = new Date(dateOnly(value) ? value + 'T00:00:00' : value);
  return Number.isNaN(+date) ? null : date;
}
function formatTime(value, allDay = false) {
  const date = dateValue(value);
  if (!date) return '';
  const formatter = new Intl.DateTimeFormat(getLang(), {
    year: 'numeric', month: 'short', day: 'numeric', ...(allDay || dateOnly(value) ? {} : { hour: 'numeric', minute: '2-digit' }),
  });
  return formatter.format(date);
}
// Labels for the online player action (the shared strings file has none).
const MEDIA_TEXT = {
  en: { play: 'Play online', playFor: 'Play online: {title}', opened: 'Opened in the online player', saveLink: 'Save video link' },
  zh: { play: '在线播放', playFor: '在线播放：{title}', opened: '已在在线播放器中打开', saveLink: '保存视频链接' },
};
const mediaText = key => (String(getLang()).toLowerCase().startsWith('zh') ? MEDIA_TEXT.zh : MEDIA_TEXT.en)[key];

// Formulas look the same as in notes (KaTeX's own fonts); the MathML copy keeps them readable for screen readers.
const KATEX_OPTIONS = { throwOnError: true, trust: false, strict: 'ignore', maxSize: 10, maxExpand: 200, output: 'htmlAndMathml' };
function mathElement(tex, display) {
  const tag = display ? 'div' : 'span', cls = display ? 'cv-math cv-math-block' : 'cv-math';
  if (typeof tex !== 'string') return '';
  if (tex.length <= 12000) {
    try {
      const html=katex.renderToString(tex, { ...KATEX_OPTIONS, displayMode: display });
      return '<'+tag+' class="'+cls+'">'+html+'</'+tag+'>';
    } catch { /* Keep unrecognised notation readable. */ }
  }
  return '<'+tag+' class="'+cls+' cv-math-raw">'+esc(tex)+'</'+tag+'>';
}
// Escaped text with its own line breaks (the container keeps them), formulas in place.
function richText(text, parts) {
  const list = Array.isArray(parts) && parts.length && parts.every(p => p && (p.type === 'math' || p.type === 'text')) ? parts : null;
  if (!list) return esc(text);
  return list.map((p, i) => {
    if (p.type === 'math') return mathElement(p.tex, p.display);
    let t = p.text;
    // A display formula is its own block: drop the single line break that only separated it from the text.
    if (list[i - 1]?.display) t = t.replace(/^[ \t]*\r?\n/, '');
    if (list[i + 1]?.display) t = t.replace(/\r?\n[ \t]*$/, '');
    return esc(t);
  }).join('');
}

// Agenda titles from calendar feeds often end in "[course]". That tail is hidden only when it repeats the row's own
// course: its full name or code, or a catalog code ("BIO 101") that starts the course's name/code and no other course's.
const courseKey = value => String(value ?? '').normalize('NFKC').toLowerCase()
  .replace(/(\p{L})(\p{N})/gu, '$1 $2').replace(/(\p{N})(\p{L})/gu, '$1 $2')
  .replace(/[\s\p{Pd}_.:·,/|]+/gu, ' ').trim();
const CATALOG_CODE = /^\p{L}{2,8}[\s\-_.]*\p{N}{2,5}\p{L}{0,2}$/u;
function courseDecoration(title, item, courses) {
  const m = String(title ?? '').match(/^([\s\S]*\S)\s*[\[【]([^\[\]【】]{1,180})[\]】]\s*$/u);
  if (!m || item.courseId == null) return null;
  const course = courses.find(c => String(c.id) === String(item.courseId));
  const keysOf = c => [c?.name, c?.code, c?.courseCode].filter(Boolean).map(courseKey).filter(Boolean);
  const own = [...keysOf(course), ...(course ? [] : [courseKey(item.course)].filter(Boolean))];
  const deco = courseKey(m[2]);
  if (!deco || !own.length) return null;
  const startsWith = key => key === deco || key.startsWith(deco + ' ');
  let duplicate = own.includes(deco);
  // Some feeds include the term, section code and course name inside the same brackets.
  if(!duplicate)duplicate=own.some(name=>{
    if(!deco.endsWith(' '+name))return false;
    const prefix=deco.slice(0,-name.length).trim();
    return /\b\d{4}\b/.test(prefix) && /\b[a-z]{2,10} \d{2,6}\b/i.test(prefix);
  });
  if (!duplicate && CATALOG_CODE.test(m[2].trim()) && own.some(startsWith)) {
    duplicate = !courses.some(c => String(c.id) !== String(item.courseId) && keysOf(c).some(startsWith));
  }
  return duplicate ? { base: m[1], tail: String(title).slice(m[1].length) } : null;
}

function fileSize(bytes) {
  if (bytes == null || !Number.isFinite(Number(bytes)) || bytes < 0) return '';
  const unit = bytes < 1024 ? 'byte' : bytes < 1024 ** 2 ? 'kilobyte' : 'megabyte';
  const divisor = unit === 'byte' ? 1 : unit === 'kilobyte' ? 1024 : 1024 ** 2;
  return new Intl.NumberFormat(getLang(), { style: 'unit', unit, unitDisplay: 'short', maximumFractionDigits: 1 }).format(bytes / divisor);
}

function upcoming(state) {
  const now = new Date(), cutoff = new Date(now);
  cutoff.setDate(cutoff.getDate() + 30);
  const startOfDay = new Date(now).setHours(0, 0, 0, 0);
  const items = [], seen = new Set(), completed = new Set(), names = new Map();
  const signature = (title, value) => String(title).trim().toLowerCase() + '|' + Number(dateValue(value));
  function resourceKeys(item, course, kind) {
    const keys = [];
    const href = schoolLink(item.url);
    if (href) {
      const url = new URL(href), path = url.pathname.replace(/\/$/, '');
      if (/^\/courses\/\d+\/(assignments|quizzes|discussion_topics)\/\d+$/.test(path) || /^\/calendar_events\/\d+$/.test(path)) keys.push(path);
      else if (url.searchParams.has('event_id')) keys.push('calendar:' + url.searchParams.get('event_id'));
    }
    const cid = course?.id ?? item.courseId;
    const assignment = item.assignmentId ?? (kind === 'assignments' ? item.id : null);
    if (cid != null && assignment != null) keys.push('/courses/' + cid + '/assignments/' + assignment);
    if (item.id != null) keys.push([cid ?? 'feed', kind, item.id].join(':'));
    return [...new Set(keys)];
  }
  function add(item, date, course, kind) {
    const time = dateValue(date);
    if (!time || time < (dateOnly(date) || item.allDay ? startOfDay : now) || time > cutoff) return;
    const sig = signature(item.title, date);
    const keys = resourceKeys(item, course, kind);
    const occurrences = keys.map(key => key + '|' + Number(time));
    if (kind === 'feed' && !schoolLink(item.url) && !item.assignmentId && names.get(sig)?.size === 1) return;
    const existing = keys.some(key => completed.has(key)) || occurrences.some(key => seen.has(key));
    for (const key of occurrences) seen.add(key);
    if (existing) return;
    // eventId: the exact calendar.events[].id of a feed row (the reader asks the backend by it, never by title).
    // Feed rows carry the backend's canonical courseId/assignmentId (also on older saved feeds).
    const cid = course?.id ?? item.courseId ?? null;
    const courseName = course?.name ?? (cid != null ? (state.snapshot?.courses || []).find(c => String(c.id) === String(cid))?.name : undefined);
    const assignmentId = kind === 'assignments' ? item.id : kind === 'feed' ? item.assignmentId ?? null : null;
    items.push({ title: item.title, url: item.url, date, course: courseName, courseId: cid, assignmentId, eventId: kind === 'feed' ? item.id ?? null : null, allDay: item.allDay || dateOnly(date), time: +time });
  }
  const courses = state.snapshot?.courses || [];
  for (const course of courses) {
    for (const kind of ['assignments', 'quizzes', 'events']) {
      for (const item of course[kind] || []) {
        const date = kind === 'events' ? item.startAt : item.dueAt;
        const keys = resourceKeys(item, course, kind), sig = signature(item.title, date);
        if (!names.has(sig)) names.set(sig, new Set());
        // Match an unlinked feed entry by name and time only when one course item can account for it.
        names.get(sig).add(keys[0] || Symbol());
        if (item.submitted || item.excused) { for (const key of keys) completed.add(key); }
      }
    }
  }
  for (const course of courses) {
    for (const kind of ['assignments', 'quizzes', 'events']) for (const item of course[kind] || []) {
      if (!item.submitted && !item.excused) add(item, kind === 'events' ? item.startAt : item.dueAt, course, kind);
    }
  }
  for (const item of state.calendar?.events || []) add(item, item.startAt, null, 'feed');
  return items.sort((a, b) => a.time - b.time || String(a.title).localeCompare(String(b.title), getLang()));
}

// Graphite's tabs keep the original note open while the student checks a deadline or downloads a file.
export function createCanvasView(root, { api, openFile, onSeen,openDelivery }) {
  let state = null, message = '', failed = false, busy = '', readVersion = 0, poll = 0, authUntil = 0;
  let awaitWrite = false, pendingVerification = null, summaryReceipt = '', firstSyncUntil = 0;
  let selected = '', group = 'files', limit = STEP, agendaOpen = false, confirmDisconnect = false;
  let receipt = null, bulkFailures = [], visible = false, lastPull = null, progressTimer = 0, reader = null;
  let changesOpen = false;
  let openingStatus = null;
  // Reader requests: readerSeq marks the newest request, accountEpoch changes whenever the signed-in context changes
  // (another account, sign-in, sign-out, a sign-in verification starting, close). agendaRows: the rows last rendered.
  let readerSeq = 0, accountEpoch = 0, statusDown = false, agendaRows = [];
  // parked: what the reader showed before a sign-out or a sign-in verification (identity only, nothing displayed), so
  // the same selection reopens by itself once the same account is connected again.
  // deniedIds: owner|course|assignment the server answered forbidden/missing/locked for.
  let parked = null;
  const deniedIds = new Set();
  const call = (method, name, body) => api(method, 'canvas/' + name, {}, body);
  // By ID only (two courses or assignments can share a name).
  const findAssignment = (courseId, assignmentId) => state?.snapshot?.courses?.find(c => String(c.id) === String(courseId))?.assignments?.find(a => String(a.id) === String(assignmentId)) || null;
  const lockedItem = a => !!(a && (a.locked || a.lockedForUser || a.restricted));
  const deniedKey = (owner, courseId, assignmentId) => [owner ?? '', courseId, assignmentId].join('|');
  // A restricted, missing or locked assignment: no saved text, attachments or submission action.
  const assignmentBlocked = (courseId, a) => lockedItem(a) || deniedIds.has(deniedKey(state?.accountKey ?? null, courseId, a.id));
  const submission = createSubmissionDialog({
    esc, formatTime, getState: () => state, listFiles: () => api('GET', 'list'),
    verifyPack:(assignmentKey,paths)=>api('POST','local-tools/verify-pack',{},{assignmentKey,paths}),
    authorize: async () => { const error = await perform('connect', {submit:true}); if (error) throw new Error(error); },
    openOfficial: async (courseId, assignmentId) => { const error = await perform('portal', {courseId, assignmentId}); if (error) throw new Error(error); },
    onAccepted(courseId, assignmentId, result, owner) {
      // Written into the course list only while the same account is still signed in: never into another student's
      // list (even one with a course or assignment of the same name or ID).
      if (!owner || owner !== state?.accountKey) return;
      const item = findAssignment(courseId, assignmentId);
      if (item) Object.assign(item, {submitted:true, attempt:result.attempt, submittedAt:result.submittedAt,
        submissionEvidence:{status:'submitted', attempt:result.attempt ?? null, submittedAt:result.submittedAt ?? null}});
      summaryReceipt = [label('receipt'), item?.title, label('attempt') + ' ' + result.attempt, formatTime(result.submittedAt)].filter(Boolean).join(' · ');
      render();
    },
    // An unclear submission: ask Canvas what it has for this assignment and this account. A network error or an
    // answer without the same identifiers leaves the result unknown (the dialog decides).
    verify: async (courseId, assignmentId, accountKey) => {
      if (!accountKey) return null; // no account to check against: the dialog keeps the result unknown
      const result = await call('POST', 'verify-submission', { courseId, assignmentId, accountKey });
      // Before writing into the course list: the answer names this account, course and assignment, and that account
      // is still the one signed in (an answer for A that arrives after switching to B is not written into B's list).
      if (result?.status === 'submitted' && result.attempt != null && answersDraft(result, accountKey, courseId, assignmentId) && state?.accountKey === accountKey) {
        const item = findAssignment(courseId, assignmentId);
        if (item) Object.assign(item, { submitted: true, attempt: result.attempt, submittedAt: result.submittedAt,
          submissionEvidence: { status: 'submitted', attempt: result.attempt, submittedAt: result.submittedAt ?? null } });
      }
      return result;
    },
  });
  function updateState(next) {
    // A different student (accountKey, never the display name, which two students can share).
    const otherAccount = !!(state?.accountKey && next.accountKey && state.accountKey !== next.accountKey);
    if (otherAccount || (state?.connected && !next.connected && !next.snapshot?.courses?.length)) {
      selected = ''; receipt = null; bulkFailures = []; lastPull = null; limit = STEP; agendaOpen = false; summaryReceipt = ''; pendingVerification = null; changesOpen = false;
    }
    const previous = state;
    const signedIn = !!previous && !previous.connected && !!next.connected;
    const signedOut = !!previous?.connected && !next.connected;
    // accountKey may be absent (older data): then the connected transitions alone mark a new context.
    const keyChanged = !!previous && (previous.accountKey ?? null) !== (next.accountKey ?? null);
    const pendingStart = !!next.authPending && !previous?.authPending;
    const pendingEnd = !!previous?.authPending && !next.authPending;
    const syncDone = !!previous?.syncing && !next.syncing;
    // Another account (or an account change that is neither a sign-in nor a sign-out): forget the reader entirely.
    const unnamedSwitch = previous?.connected && next.connected && !previous.accountKey && !next.accountKey
      && (previous.user !== next.user || previous.authMode !== next.authMode);
    const signedOutFully = signedOut && !next.authPending && !next.calendar && !next.snapshot?.courses?.length;
    const retainedOwner = signedOut && !!previous.accountKey && previous.accountKey === next.accountKey;
    const switched = otherAccount || unnamedSwitch || signedOutFully || (keyChanged && !signedIn && !signedOut);
    state = next;
    if (switched) { reader = null; parked = null; deniedIds.clear(); ++readerSeq; ++accountEpoch; }
    else if ((signedOut && !retainedOwner) || pendingStart) {
      // Old title, contents and outstanding responses go at once; only the identity is kept to recover later.
      if (reader) parked = { item: reader.item, owner: previous?.accountKey ?? null };
      reader = null; ++readerSeq; ++accountEpoch;
    } else {
      if (signedIn || signedOut) {
        ++accountEpoch; // responses requested while signed out are dropped; the reader asks again
        if (reader) { reader.token = 0; reader.loading = false; reader.retryOnRestore = true; }
        if (signedOut && reader) { reader.data = null; void loadReader(reader); }
      }
      if (parked) restoreParked();
      else if (signedIn || pendingEnd || syncDone) retryReader();
    }
    if (next.lastPull) lastPull = next.lastPull;
    if (next.connected && next.authMode === 'web' && !next.syncedAt && !previous?.connected) firstSyncUntil = Date.now() + 3 * 60_000;
    if (next.syncedAt || !next.connected) firstSyncUntil = 0;
    if ((next.connected && (!awaitWrite || next.canSubmit) || next.authError) && authUntil) { authUntil = 0; awaitWrite = false; clearTimeout(poll); message = ''; }
    submission.statusChanged(previous, next);
  }
  function notice(text, isError = false) { message = text; failed = isError; }
  function feedback() {
    // The sign-in card already shows an expired login; don't repeat it above.
    const dup = failed && state?.authError && (message === state.authError || message === label('authExpired') || /401|unauthori[sz]ed|expired|过期|重新登录/i.test(message));
    return `<div class="cv-feedback${failed && !dup ? ' cv-error' : ''}" aria-live="polite" aria-atomic="true">${dup ? '' : esc(message)}</div>`;
  }
  function pullReport() {
    if (!lastPull) return '';
    const detail = lastPull.notes && lastPull.files ? [label('files') + ' ' + lastPull.files.saved, label('pullNotes') + ' ' + lastPull.notes.saved].join(' / ') : '';
    const counts = [label('saved') + ' ' + lastPull.saved + (detail ? ' (' + detail + ')' : ''), label('unchanged') + ' ' + lastPull.unchanged];
    if (lastPull.skipped) counts.push(label('skipped') + ' ' + lastPull.skipped);
    if (lastPull.failed?.length) counts.push(label('failed') + ' ' + lastPull.failed.length);
    const retained=new Set((lastPull.retainedCopies || []).map(entry=>entry.message));
    const warningsOnly=(lastPull.warnings || []).filter(w=>{
      if (/ · \d+ 份附件已保留本地副本，暂时无法确认校方最新版。$/.test(w)) retained.add(w);
      return !retained.has(w);
    });
    const issues = [...warningsOnly, ...(lastPull.failed || []).map(f => {
      const course = state.snapshot?.courses?.find(c => String(c.id) === String(f.courseId));
      return [course?.name, f.name, f.error].filter(Boolean).join(' · ');
    })];
    return '<div class="cv-pull-result" role="status" data-pull-result><span class="cv-meta">'+esc([lastPull.path || label('title'), ...counts].join(' · '))+'</span>'+[...retained].map(w=>'<p class="cv-meta">'+esc(w)+'</p>').join('')+warnings(issues)+'</div>';
  }
  function pullProgress(progress) {
    return [label('pulling'), progress?.total ? progress.done + '/' + progress.total : '', progress?.name].filter(Boolean).join(' · ');
  }
  function warnings(list = []) {
    if (!list.length) return '';
    return `<details class="cv-warnings"><summary>${esc(label('partial'))} (${list.length})</summary><ul>${list.map(value => `<li>${esc(value)}</li>`).join('')}</ul></details>`;
  }
  // Web version: paste an access token made in Canvas settings (there is no school sign-in window on a server).
  function tokenForm() {
    return `<form class="cv-token" data-cv-token><p id="cv-token-help">${esc(label(state.portalSupported ? 'tokenHelpDesktop' : 'tokenHelp'))}</p>
      <label for="cv-token-input">${esc(label('tokenLabel'))}</label>
      <div class="cv-feed-row"><input id="cv-token-input" type="password" autocomplete="off" spellcheck="false" required aria-describedby="cv-token-help"><button class="mod-button mod-cta" type="submit">${esc(label('tokenConnect'))}</button></div>
      <div class="cv-actions"><a class="mod-button" href="https://oc.sjtu.edu.cn/profile/settings" target="_blank" rel="noopener noreferrer">${esc(label('tokenOpen'))}</a></div></form>`;
  }
  function calendarForm() {
    const feed = state.calendar;
    return `<details class="cv-feed" data-keep="feed"><summary>${esc(label('feed'))}${feed ? ` <small>${esc(label('feedActive'))}</small>` : ''}</summary>
      ${feed ? `<div class="cv-bar"><span>${esc(label('synced'))} · ${esc(formatTime(feed.syncedAt))}</span>${button('calendar-remove', label('unsubscribe'))}</div>` :
        `<p id="cv-feed-help">${esc(label('feedHelp'))}</p><form data-cv-form><label for="cv-feed-input">${esc(label('feedUrl'))}</label><div class="cv-feed-row"><input id="cv-feed-input" type="password" autocomplete="off" spellcheck="false" required aria-describedby="cv-feed-help"><button class="mod-button" type="submit">${esc(label('subscribe'))}</button></div></form>`}
      </details>`;
  }
  function row(title, url, meta, action = '') {
    return `<li class="cv-row"><div class="cv-row-text"><div class="cv-title">${link(title, url)}</div>${meta ? `<div class="cv-meta">${esc(meta)}</div>` : ''}</div>${action}</li>`;
  }
  function instructions(text, attachments = [], parts = null) {
    const files = (Array.isArray(attachments) ? attachments : []).filter(f => f && f.name && schoolLink(f.url));
    const rich = Array.isArray(parts) && parts.length ? parts : null;
    return (text || rich ? `<div class="cv-instructions">${richText(text, rich)}</div>` : !files.length ? `<p class="cv-meta">${esc(label('noRequirements'))}</p>` : '') +
      (files.length ? `<ul class="cv-attachment-list">${files.map(f => `<li>${link(f.name, f.url)}</li>`).join('')}</ul>` : '');
  }
  function canOpenSubmission(item) {
    return state.connected && !item.excused && !lockedItem(item) && (state.authMode !== 'web' || state.canSubmitFiles) && supportedTypes(item, state.authMode).length > 0;
  }
  function daysLeft(item) {
    const start = new Date().setHours(0, 0, 0, 0), d = new Date(item.time).setHours(0, 0, 0, 0);
    const n = Math.round((d - start) / 86400000);
    return `<span class="cv-due${n <= 1 ? ' cv-due-soon' : n <= 3 ? ' cv-due-near' : ''}">${esc(n <= 0 ? label('today') : n === 1 ? label('tomorrow') : label('inDays').replace('{n}', n))}</span>`;
  }
  // The online player for a module item, assignment or file: only for an unlocked item of the connected account.
  function mediaAllowed(item) {
    return !!(item && item.mediaUrl && item.id != null && state?.connected && !state.authError && !privateBlocked() && !lockedItem(item));
  }
  function mediaButton(courseId, kind, item) {
    if (!mediaAllowed(item)) return '';
    const name = item.title || item.name || '';
    return button('play-media', mediaText('play'), '', `data-course="${esc(courseId)}" data-kind="${kind}" data-id="${esc(item.id)}" aria-label="${esc(name ? mediaText('playFor').replace('{title}', name) : mediaText('play'))}"`);
  }
  // Looked up again by identity when clicked (the list may have changed since it was drawn).
  function mediaTarget(courseId, kind, id) {
    const course = state?.snapshot?.courses?.find(c => String(c.id) === String(courseId));
    const same = x => x && String(x.id) === String(id);
    if (kind === 'file') return course?.files?.find(same) || null;
    if (kind === 'module') {
      for (const m of course?.modules || []) {
        if (lockedItem(m)) continue;
        const child = (m.items || []).find(same);
        if (child) return child;
      }
      return null;
    }
    if (kind === 'assignment') {
      const a = course?.assignments?.find(same) || null;
      if (a && assignmentBlocked(courseId, a)) return null;
      if (a?.mediaUrl) return a;
      const r = reader;
      if (r && !r.denied && r.assignment && String(r.assignment.courseId) === String(courseId) && String(r.assignment.id) === String(id) && r.data?.mediaUrl && !lockedItem(r.data))
        return { id: r.assignment.id, mediaUrl: r.data.mediaUrl, title: r.data.title };
    }
    return null;
  }
  function agenda() {
    const entries = upcoming(state);
    const courses = state.snapshot?.courses || [];
    agendaRows = agendaOpen ? entries : entries.slice(0, AGENDA_PREVIEW);
    return `<section class="cv-block cv-agenda"><h2>${esc(label('upcoming'))}</h2>${entries.length
      ? `<ul class="cv-list">${agendaRows.map((item, index) => {
        const a = item.assignmentId != null ? findAssignment(item.courseId, item.assignmentId) : null;
        const quick = a && !assignmentBlocked(item.courseId, a) && canOpenSubmission(a) ? button('quick-submit', label('submitTask'), 'mod-cta cv-quick', `data-course="${esc(item.courseId)}" data-assignment="${esc(item.assignmentId)}"`) : '';
        // Every row opens in the reader (links stay links; a row with only a title and a time still opens).
        // A trailing "[course]" that repeats this row's course is hidden from view only; the full title stays for
        // screen readers, as a tooltip, and in the reader.
        const full = item.title || formatTime(item.date, item.allDay);
        const deco = item.title ? courseDecoration(item.title, item, courses) : null;
        const text = deco ? `${esc(deco.base)}<span class="cv-sr">${esc(deco.tail)}</span>` : esc(full);
        const title = `<a href="${esc(schoolLink(item.url) || '#')}" data-cv-item="${index}"${deco ? ` title="${esc(full)}"` : ''}>${text}</a>`;
        return `<li class="cv-row">${daysLeft(item)}<div class="cv-row-text"><div class="cv-title">${title}</div><div class="cv-meta">${esc([formatTime(item.date, item.allDay), item.allDay ? label('allDay') : '', item.course].filter(Boolean).join(' · '))}</div></div>${quick}</li>`;
      }).join('')}</ul>${entries.length > AGENDA_PREVIEW ? button('more-dates', agendaOpen ? label('showFewer') : label('showAll').replace('{n}', entries.length), '', `aria-expanded="${agendaOpen}"`) : ''}`
      : `<p class="cv-meta">${esc(label('noDates'))}</p>`}</section>`;
  }
  // Due dates Canvas moved since the last sync (from the status endpoint). Hidden while the list is empty.
  function deadlineChanges() {
    const list = (state.deadlineChanges || []).filter(c => c && c.title && dateValue(c.from) && dateValue(c.to));
    if (!list.length) return '';
    const shown = changesOpen ? list : list.slice(0, CHANGE_STEP);
    return `<section class="cv-block cv-changes" data-cv-changes aria-labelledby="cv-changes-h"><h2 id="cv-changes-h">${esc(label('dateChanges'))} <small>${list.length}</small></h2>
      <ul class="cv-list">${shown.map(c => {
        const earlier = c.kind === 'earlier';
        const course = c.courseName ? link(c.courseName, c.courseId != null ? '/courses/' + encodeURIComponent(c.courseId) : '') : '';
        return `<li class="cv-row" data-change="${esc(c.courseId)}:${esc(c.assignmentId)}"><span class="cv-due cv-change-${earlier ? 'earlier' : 'later'}">${esc(label(earlier ? 'changeEarlier' : 'changeLater'))}</span>
          <div class="cv-row-text"><div class="cv-title">${link(c.title, c.url)}</div>${course ? `<div class="cv-meta">${course}</div>` : ''}
          <div class="cv-meta cv-change-dates"><span>${esc(label('changeFrom'))} <s>${esc(formatTime(c.from))}</s></span> → <span>${esc(label('changeTo'))} <strong>${esc(formatTime(c.to))}</strong></span></div></div></li>`;
      }).join('')}</ul>${list.length > CHANGE_STEP ? button('toggle-changes', changesOpen ? label('showFewer') : label('showAll').replace('{n}', list.length), '', `aria-expanded="${changesOpen}"`) : ''}</section>`;
  }
  // What the last pull put into the course folders (slides, homework, exams), with buttons to open them.
  function newFiles() {
    const m = lastPull?.mirror;
    if (!m || (!m.added?.length && !m.unlinked?.length && !m.failed?.length)) return '';
    const byCourse = new Map();
    for (const f of m.added || []) {
      if (!f.path) continue;
      const name = f.course || f.folder || f.path.split('/')[0];
      const key = f.courseId != null ? 'id-' + f.courseId : 'folder-' + (f.folder || name);
      if (!byCourse.has(key)) byCourse.set(key, { name, files: [] });
      byCourse.get(key).files.push(f);
    }
    // A single new file stays directly accessible. Larger sets take one line per course.
    const fileList = files => `<ul class="cv-list">${files.map(f => `<li class="cv-row"><div class="cv-row-text"><div class="cv-title">${esc(f.path.split('/').pop())}</div><div class="cv-meta">${esc(f.path.split('/').slice(0, -1).join(' / '))}</div></div>${button('open-path', label('openFile'), '', `data-path="${esc(f.path)}"`)}</li>`).join('')}</ul>`;
    const groups = [...byCourse].map(([key, { name, files }]) => m.added.length === 1 ? fileList(files) :
      `<details class="cv-new-course" data-keep="new-${accountEpoch}-${esc(key)}"><summary>${esc(name)} <small>${files.length}</small></summary>${fileList(files)}</details>`).join('');
    return `<section class="cv-block cv-new" data-cv-new><h2>${esc(label('newFiles'))} <small>${esc(formatTime(lastPull.finishedAt))}</small></h2>
      ${groups || `<p class="cv-meta">${esc(label('noNewFiles'))}</p>`}
      ${m.duplicates ? `<p class="cv-meta">${esc(label('duplicates').replace('{n}', m.duplicates))}</p>` : ''}
      ${m.unlinked?.length ? `<p class="cv-meta">${esc(label('unlinked'))} ${esc(m.unlinked.join('、'))}</p>` : ''}
      ${m.index?.length ? `<p class="cv-meta">${esc(label('indexUpdated'))} ${m.index.map(p => `<a href="#" data-open-path="${esc(p)}">${esc(p.split('/').pop().replace(/\.md$/, ''))}</a>`).join('、')}</p>` : ''}
      ${warnings((m.failed || []).map(f => [f.course, f.name, f.error].filter(Boolean).join(' · ')))}</section>`;
  }
  // A Canvas page read inside Graphite (no browser): text, the files it links, and what you can do next.
  // What the reader says besides the page itself: one truthful line, worded from the current status (so it never
  // contradicts the sign-in card above).
  function readerNote(r) {
    if (r.loading) return '';
    if (r.error) {
      switch (r.error.kind) {
        // Still connected after re-checking the status: a neutral line with retry, never "expired".
        case 'auth': return state.authError ? '' : state.authPending ? label('waiting') : !state.connected ? label('readerSignIn') : label('readerUnavailable');
        case 'forbidden': return label('readerForbidden');
        case 'locked': return label('readerRestricted');
        case 'missing': return label('readerMissing');
        case 'conflict': return label('readerConflict');
        case 'network': return label('readerNetwork');
        default: return label('readerUnavailable');
      }
    }
    if (!r.data) return privateBlocked() ? label('waiting') : !state.connected && r.item.eventId == null && r.item.url ? label('readerSignIn') : label('readerRowOnly');
    return '';
  }
  function readerSource(d) {
    if (!d) return '';
    if (d.local) return d.source === 'calendar' ? label('readerCalendar') : label('readerSnapshot') + ' · ' + label('readerStale');
    return d.source === 'snapshot' ? label('readerSnapshot') : d.source === 'calendar' ? label('readerCalendar') : '';
  }
  function readerPanel() {
    const r = reader, d = r.data, item = r.item;
    const files = (d?.attachments || []).filter(f => f && f.name);
    const courseId = d?.courseId ?? r.courseId;
    const course = courseId != null ? state.snapshot?.courses?.find(c => String(c.id) === String(courseId)) : null;
    const found = r.assignment && !privateBlocked() && !r.denied ? findAssignment(r.assignment.courseId, r.assignment.id) : null;
    const assignment = found && !assignmentBlocked(r.assignment.courseId, found) ? found : null;
    // The page's own date first, else the date of the row that was clicked.
    const when = d?.dueAt ? label('due') + ' ' + formatTime(d.dueAt) : d?.at ? formatTime(d.at)
      : item.date ? [(r.assignment ? label('due') + ' ' : '') + formatTime(item.date, item.allDay), item.allDay ? label('allDay') : ''].filter(Boolean).join(' · ') : '';
    const official = schoolLink(d?.url) || (r.assignment ? schoolLink('/courses/' + encodeURIComponent(r.assignment.courseId) + '/assignments/' + encodeURIComponent(r.assignment.id)) : '') || item.url;
    const canRetry = !r.loading && (r.error || !d || d.local || refreshable(d)) && (item.eventId != null || item.url);
    const note = readerNote(r), source = readerSource(d);
    const parts = d ? d.parts : null;
    const body = !d ? '' : d.text || parts ? `<div class="cv-reader-text">${richText(d.text, parts)}</div>`
      : `<div class="cv-reader-text"><span class="cv-meta">${esc(label(d.source === 'calendar' ? 'calendarNoBody' : d.source === 'snapshot' && r.assignment ? 'noRequirements' : 'emptyPage'))}</span></div>`;
    const canSave = state.connected && !privateBlocked() && !r.denied && d?.courseId != null;
    const submit = assignment && canOpenSubmission(assignment) ? button('quick-submit', label(assignment.submitted ? 'resubmit' : 'submitTask'), 'mod-cta', `data-course="${esc(r.assignment.courseId)}" data-assignment="${esc(assignment.id)}"`) : '';
    // The assignment's online player: from the saved list, else from the page the server returned (same IDs).
    const mediaUrl = r.assignment && !r.denied && !(found && !assignment) && !lockedItem(d) ? assignment?.mediaUrl || d?.mediaUrl : '';
    const media = mediaUrl ? mediaButton(r.assignment.courseId, 'assignment', { id: r.assignment.id, mediaUrl, title: d?.title || item.title }) : '';
    return `<section class="cv-block cv-reader" data-cv-reader aria-busy="${!!r.loading}"><div class="cv-reader-bar">${button('reader-back', '← ' + label('back'))}${official ? button('portal-url', label('inWindow'), '', `data-url="${esc(official)}"`) : ''}${canRetry ? button('reader-retry', label('retry')) : ''}</div>
      <h2>${esc(d?.title || item.title || '')}</h2>
      <p class="cv-meta">${esc([course?.name || item.course, when].filter(Boolean).join(' · '))}</p>
      ${source ? `<p class="cv-meta" data-reader-source>${esc(source)}</p>` : ''}
      ${r.loading ? `<p class="cv-meta" role="status">${esc(label('loading'))}</p>` : ''}
      ${note ? `<p class="cv-feedback${r.error && r.error.kind !== 'auth' ? ' cv-error' : ''}" role="status">${esc(note)}</p>` : ''}
      ${body}
      ${files.length ? `<h3>${esc(label('files'))}</h3><ul class="cv-list">${files.map(f => `<li class="cv-row"><div class="cv-row-text"><div class="cv-title">${esc(f.name)}</div></div>${canSave && f.id != null ? button('open-attachment', label('saveOpen'), '', `data-course="${esc(d.courseId)}" data-file="${esc(f.id)}"`) : ''}</li>`).join('')}</ul>` : ''}
      ${submit || media ? `<div class="cv-reader-actions">${media}${submit}</div>` : ''}
    </section>`;
  }
  // The vault folder this course lives in (its notes, slides, homework). A new folder is made when none fits.
  function linkPicker(course) {
    const cur = state.courseLinks?.[String(course.id)] || '';
    const folders = [...new Set([...(state.vaultFolders || []), cur].filter(Boolean))].sort((a, b) => a.localeCompare(b, getLang()));
    return `<div class="cv-link"><label for="cv-link">${esc(label('linkFolder'))}</label><select id="cv-link" data-course="${esc(course.id)}">${folders.map(f => `<option value="${esc(f)}"${f === cur ? ' selected' : ''}>${esc(f)}${(state.vaultFolders || []).includes(f) ? '' : ' · ' + esc(label('newFolder'))}</option>`).join('')}</select></div>`;
  }
  // The one-time move of the old Canvas/ folder into the course folders.
  function migrationNote() {
    const m = state.migration;
    if (!m || Date.now() - Date.parse(m.at) > 14 * 86400000) return '';
    return `<p class="cv-feedback" data-cv-migration>${esc(label('migrated').replace('{n}', m.moved).replace('{folders}', (m.folders || []).join('、')))}${m.left ? ' ' + esc(label('migrateLeft')) : ''}</p>`;
  }
  function resource(item) {
    if (group === 'modules') {
      const children = item.items || [];
      const moduleLocked = lockedItem(item);
      return `<li class="cv-module"><details data-keep="m-${esc(item.id)}"><summary>${esc(item.title)} <small>${children.length}</small></summary>${children.length ? `<ul class="cv-list">${children.map(child => row(child.title, child.url, '', moduleLocked ? '' : mediaButton(selected, 'module', child))).join('')}</ul>` : `<span class="cv-meta">${link(item.title, item.url)}</span>`}</details></li>`;
    }
    if (group === 'files') {
      const saved = receipt?.course === selected && receipt.file === String(item.id);
      const action = mediaButton(selected, 'file', item) + (saved ? button('open-file', label('openFile')) :
        state.connected ? button('download', item.mediaUrl ? mediaText('saveLink') : label('save'), '', `data-file="${esc(item.id)}"`) : '');
      return row(item.name, item.url, [fileSize(item.size), formatTime(item.updatedAt), saved ? receipt.path : ''].filter(Boolean).join(' · '), action);
    }
    let meta = formatTime(item.at || item.startAt, item.allDay);
    if (group === 'assignments' || group === 'quizzes') meta = [formatTime(item.dueAt) || item.dueLabel || label('undated'), item.excused ? label('excused') : item.submitted ? label('submitted') : ''].filter(Boolean).join(' · ');
    if (group === 'assignments' && item.groupAssignment) meta += ' · ' + label('groupAssignment');
    let action = '';
    if (group === 'assignments') {
      const direct = !canOpenSubmission(item);
      action = (assignmentBlocked(selected, item) ? '' : mediaButton(selected, 'assignment', item)) +
        button('submission', label(direct ? 'origTask' : item.submitted ? 'resubmit' : 'submitTask'), '', `data-assignment="${esc(item.id)}"`);
      if(openDelivery && state.accountKey)action+=button('delivery-check',getLang().startsWith('zh')?'交付检查':'Check delivery','',`data-assignment="${esc(item.id)}"`);
    }
    if (group === 'assignments') {
      return `<li class="cv-row"><details class="cv-row-text" data-keep="a-${esc(selected)}-${esc(item.id)}"><summary><span class="cv-title">${esc(item.title)}</span><span class="cv-meta">${esc(meta)}</span></summary><div class="cv-details"><h3>${esc(label('assignmentDetails'))}</h3>${assignmentBlocked(selected, item) ? `<p class="cv-meta">${esc(label('readerRestricted'))}</p>` : instructions(item.description, item.attachments, item.parts)}</div></details>${action}</li>`;
    }
    return row(item.title, item.url, meta, action);
  }
  function coursePanel() {
    const courses = state.snapshot?.courses || [];
    if (!courses.length) return `<section class="cv-block"><h2>${esc(label('sections'))}</h2><p class="cv-meta">${esc(label(state.syncing ? 'syncRunning' : state.syncedAt ? 'noCourses' : 'firstSync'))}</p></section>`;
    const course = courses.find(c => String(c.id) === selected) || courses[0];
    selected = String(course.id);
    const items = course[group] || [];
    return `<section class="cv-block"><h2>${esc(label('sections'))}</h2><label for="cv-course">${esc(label('choose'))}</label>
      <select id="cv-course">${courses.map(c => `<option value="${esc(c.id)}"${String(c.id) === selected ? ' selected' : ''}>${esc(c.name)}${c.code && c.code !== c.name ? ` · ${esc(c.code)}` : ''}</option>`).join('')}</select>
      ${state.connected ? linkPicker(course) : ''}
      ${warnings(course.warnings)}
      ${state.connected && course.files?.length ? `<div class="cv-bulk">${button('download-course', label('courseDownload') + ' (' + course.files.length + ')')}</div>` : ''}
      ${bulkFailures.length ? warnings(bulkFailures) : ''}
      <div class="cv-groups">${GROUPS.filter(key => key === 'requirements' || course[key]?.length || key === group).map(key => `<button type="button" data-group="${key}" aria-pressed="${key === group}">${esc(label(key))}${key === 'requirements' ? '' : ` <small>${course[key]?.length || 0}</small>`}</button>`).join('')}</div>
      ${group === 'requirements' ? instructions(course.requirements?.text, course.requirements?.attachments, course.requirements?.parts) : items.length ? `<ul class="cv-list">${items.slice(0, limit).map(resource).join('')}</ul>${items.length > limit ? button('more', label('more')) : ''}` : `<p class="cv-meta">${esc(label('empty'))}</p>`}</section>`;
  }
  function render() {
    if (!visible) return;
    const open = new Set([...root.querySelectorAll('details[data-keep][open]')].map(el => el.dataset.keep));
    const draft = root.querySelector('#cv-feed-input')?.value || '';
    const focus = document.activeElement;
    const restore = root.contains(focus) && (focus.id || ['cv','group'].some(key => key in focus.dataset)) ? {id:focus.id, action:focus.dataset.cv, group:focus.dataset.group, file:focus.dataset.file, item:focus.dataset.id, kind:focus.dataset.kind} : null;
    const sync = (state?.connected || state?.calendar) && !state.syncing ? button('sync', label('sync')) : '';
    const header = `<header class="cv-head"><div class="cv-head-title"><h1>${esc(label('title'))}</h1>${state?.user ? `<span class="cv-meta">${esc(state.user)}</span>` : ''}</div>
      <div class="cv-actions">${sync}${button('portal', label('portal'))}</div></header>`;
    if (!state) {
      root.innerHTML = `<div class="cv-inner">${header}${feedback()}${failed ? button('refresh', label('retry')) : `<p>${esc(label('loading'))}</p>`}</div>`;
      return;
    }
    const connected = state.connected;
    const hasData = connected || state.calendar || state.snapshot?.courses?.length;
    const latest = [state.syncedAt, state.calendar?.syncedAt].filter(Boolean).sort().at(-1);
    const logoutLabel = label(connected ? 'disconnect' : 'portalLogout');
    const logout = connected || state.portalOpened
      ? `<div class="cv-account">${connected ? `<span>${esc(label('connected'))}</span>` : ''}${confirmDisconnect
        ? `<span>${esc(label('disconnectQ'))}</span>${button('confirm-disconnect', logoutLabel)}${button('cancel-disconnect', label('cancel'))}`
        : button('disconnect', logoutLabel)}</div>` : '';
    // Sign in, sign out and the API option sit in one row, not as a full-width bar with a button under it.
    const tokenMode = state.tokenSupported && !state.portalSupported;
    const authActions = [!connected && !state.authPending && !state.syncing && !tokenMode ? button(state.portalSupported ? 'web-connect' : state.configured ? 'connect' : 'login-portal', label('login'), 'mod-cta') : '',
      logout, state.configured && state.portalSupported && (!connected || state.authMode === 'web') ? button('connect', label('apiConnect')) : ''].join('');
    const syncStatus = state.syncing ? label('syncRunning') + (state.syncProgress?.total ? ` ${state.syncProgress.done}/${state.syncProgress.total}` : '')
      : latest ? label('synced') + ' · ' + formatTime(latest) : '';
    const compact = connected && !state.authError && !state.authPending;
    const pullIssues = lastPull?.failed?.length || lastPull?.warnings?.length || lastPull?.retainedCopies?.length;
    const settings = `<div class="cv-context">
      ${state.authPending && !state.syncing && (!connected || awaitWrite) && !authUntil ? `<p class="cv-meta">${esc(label('waiting'))}</p>` : ''}
      ${!connected && !tokenMode ? `<p>${esc(label(state.syncing ? 'syncRunning' : state.authPending ? 'waiting' : state.portalSupported ? 'webHelp' : state.configured ? 'authHint' : 'browserHelp'))}</p>` : ''}
      ${!connected && tokenMode ? tokenForm() : ''}
      ${!connected && state.tokenSupported && !tokenMode && !state.authPending && !state.syncing ? `<details class="cv-feed" data-keep="token"><summary>${esc(label('tokenAlt'))}</summary>${tokenForm()}</details>` : ''}
      ${connected && state.authMode === 'token' && confirmDisconnect ? `<p class="cv-meta">${esc(label('tokenForget'))}</p>` : ''}
      ${authActions ? `<div class="cv-auth">${authActions}</div>` : ''}
      ${calendarForm()}
      ${hasData ? `<div class="cv-bar"><label class="cv-auto" title="${esc(label('autoHelp'))}"><input type="checkbox" data-cv-auto${state.autoMirror !== false ? ' checked' : ''}> ${esc(label('auto'))}</label>
        ${connected ? button('pull', label('pullAll')) : ''}</div>` : ''}
      ${state.lastDownload ? `<div class="cv-bar"><span class="cv-meta">${esc(label('latestFile'))} · ${esc(state.lastDownload)}</span>${button('open-latest', label('openFile'))}</div>` : ''}
      ${hasData && !pullIssues ? pullReport() : ''}
    </div>`;
    root.innerHTML = `<div class="cv-inner">${header}${feedback()}
      ${state.authError ? `<p class="cv-feedback cv-error" role="alert">${esc(state.authError)}</p>` : ''}
      ${compact ? `<details class="cv-settings" data-keep="settings-${accountEpoch}"><summary>${esc(label('accountSync'))} <small>${esc(syncStatus)}</small></summary>${settings}</details>` :
        settings + (syncStatus ? `<p class="cv-meta">${esc(syncStatus)}</p>` : '')}
      ${summaryReceipt ? `<p class="cv-feedback" data-cv-receipt>${esc(summaryReceipt)}</p>` : ''}
      ${pendingVerification ? `<div class="cv-bar"><span class="cv-meta">${esc(pendingVerification.title)}</span>${button('verify-submission',label('verify'))}</div>` : ''}
      ${state.sessionOnly && (connected || state.calendar) ? `<p class="cv-meta">${esc(label('sessionOnly'))}</p>` : ''}
      ${migrationNote()}
      ${hasData && pullIssues ? pullReport() : ''}
      ${state.snapshot?.courses?.length && (!connected || state.syncing || state.authError) ? `<p class="cv-meta">${esc(label('cache'))}</p>` : ''}
      ${hasData ? warnings(state.snapshot?.warnings) : ''}
      <div class="cv-grid"><div class="cv-col">${hasData ? deadlineChanges() + agenda() + newFiles() : ''}</div>
      <div class="cv-col cv-col-main">${reader ? readerPanel() : connected || state.snapshot?.courses?.length ? coursePanel() : ''}</div></div></div>`;
    for (const el of root.querySelectorAll('details[data-keep]')) el.open = open.has(el.dataset.keep);
    const input = root.querySelector('#cv-feed-input'); if (input && draft) input.value = draft;
    if (restore) {
      const candidates = [...root.querySelectorAll('button,input,select')];
      const target = candidates.find(el => restore.id ? el.id === restore.id : restore.group ? el.dataset.group === restore.group : el.dataset.cv === restore.action && el.dataset.file === restore.file && el.dataset.id === restore.item && el.dataset.kind === restore.kind);
      target?.focus({preventScroll:true});
    }
    busyControls();
    markScrollers();
  }
  // A display formula wider than its panel scrolls by itself; then it can take keyboard focus to be scrolled.
  let scrollerFrame = 0;
  function markScrollers() {
    cancelAnimationFrame(scrollerFrame);
    scrollerFrame = requestAnimationFrame(() => {
      for (const el of root.querySelectorAll('.cv-math-block')) {
        if (el.scrollWidth > el.clientWidth + 1) el.tabIndex = 0; else el.removeAttribute('tabindex');
      }
    });
  }
  root.addEventListener('toggle', markScrollers, true);
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => { if (visible) markScrollers(); }).observe(root);
  function busyControls() {
    root.setAttribute('aria-busy', String(!!busy));
    // The reader's back/retry stay usable during a long sync or pull.
    for (const el of root.querySelectorAll('button,select,input')) el.disabled = !!busy && !el.matches('[data-cv="reader-back"],[data-cv="reader-retry"]');
    const status = root.querySelector('.cv-feedback');
    if (busy && status) { status.classList.remove('cv-error'); status.textContent = busy === 'pull' ? pullProgress(state.pullProgress) : label(busy === 'sync' ? 'syncRunning' : 'working'); }
    if (state?.pullProgress && !busy) {
      const pull = root.querySelector('[data-cv="pull"]'); if (pull) pull.disabled = true;
      if (status) status.textContent = pullProgress(state.pullProgress);
    }
  }
  function schedulePoll() {
    clearTimeout(poll);
    if (!visible || document.hidden) return;
    const watchAuth = (authUntil > Date.now() || state?.authPending) && (!state?.connected || awaitWrite);
    const watchSync = state?.syncing || state?.pullProgress || firstSyncUntil > Date.now();
    if (watchAuth || watchSync) poll = setTimeout(() => refresh(true), 2200);
    else if (state?.connected) poll = setTimeout(() => refresh(true), 60_000);
  }
  async function refresh(quiet = false) {
    if (busy || !visible) { schedulePoll(); return; }
    const version = ++readVersion;
    try {
      const next = await call('GET', 'status');
      if (version !== readVersion || !visible) return;
      const changed = JSON.stringify(state) !== JSON.stringify(next);
      if (failed && !quiet) notice('');
      const wasDown = statusDown; statusDown = false;
      updateState(next);
      if (wasDown) retryReader(); // the connection is back after a failure: one retry if the reader shows a fallback
      if (changed || !quiet) render();
      return true;
    } catch (error) {
      if (version === readVersion) statusDown = true;
      if (version === readVersion && visible && !quiet) { notice(error.message || label('error'), true); render(); }
    } finally { schedulePoll(); }
  }
  async function perform(action, requestBody, context = {}) {
    if (busy) return;
    let actionError = '';
    busy = action; ++readVersion; notice(''); busyControls();
    if (action === 'pull') {
      const report = async () => {
        if (busy !== 'pull') return;
        if (visible) {
          try {
            const result = await call('GET', 'status');
            if (busy !== 'pull' || !state || result?.accountKey !== state.accountKey) return; // another account by now
            state.pullProgress = result.pullProgress;
            busyControls();
          } catch { /* The active request still owns the final result. */ }
        }
        if (busy === 'pull') progressTimer = setTimeout(report, 1800);
      };
      progressTimer = setTimeout(report, 900);
    }
    try {
      const result = await call('POST', action, requestBody);
      if (action === 'portal' || action === 'connect' || action === 'web-connect') {
        if (!result.opened) {
          const url = schoolLink(result.url);
          if (!url) throw new Error(label('error'));
          window.open(url, '_blank', 'noopener,noreferrer');
        }
        if (action !== 'portal') { authUntil = Date.now() + 10 * 60_000; awaitWrite = !!requestBody?.submit; notice(label('waiting')); }
        updateState(await call('GET', 'status'));
      } else if (action === 'play-media') {
        // Opened by the desktop app, or the school's own player page on the school site. Nothing is saved, so no
        // file receipt. An answer for an account that is no longer signed in is dropped.
        if (!state?.connected || (state.accountKey ?? null) !== (context.owner ?? null)) return '';
        if (!result?.opened) {
          const url = schoolLink(result?.url);
          if (!url) throw new Error(label('error'));
          window.open(url, '_blank', 'noopener,noreferrer');
        }
        notice(mediaText('opened'));
      } else if (action === 'download') {
        receipt = {file: String(requestBody.fileId), course: String(requestBody.courseId), path: result.path};
        notice(label(result.unchanged ? 'unchanged' : 'saved') + ' · ' + result.path);
      } else if (action === 'pull') {
        lastPull = result;
        updateState(await call('GET', 'status'));
      } else if (action === 'download-course') {
        bulkFailures = (result.failed || []).map(f => [f.name, f.error].filter(Boolean).join(' · '));
        notice([label('saved') + ' ' + result.saved, label('unchanged') + ' ' + result.unchanged, label('failed') + ' ' + bulkFailures.length].join(' · '), bulkFailures.length > 0);
      } else {
        updateState(result);
        if (action === 'calendar') { const input = root.querySelector('#cv-feed-input'); if (input) input.value = ''; }
        if (action === 'disconnect') { submission.clear(); pendingVerification = null; summaryReceipt = ''; }
        if (action === 'sync' && pendingVerification) {
          // Submitted on the school site: ask Canvas for this assignment's record, and compare it with the record
          // from before (never with the list's default attempt 0). Only for the account that opened it.
          const v = pendingVerification;
          let answer = null;
          if (v.owner && v.owner === state?.accountKey) answer = await call('POST', 'verify-submission', {courseId:v.courseId, assignmentId:v.assignmentId, accountKey:v.owner}).catch(() => null);
          const same = v === pendingVerification && v.owner === state?.accountKey && answersDraft(answer, v.owner, v.courseId, v.assignmentId);
          if (same && verdict(v.baseline, answer) === 'received') {
            const item = findAssignment(v.courseId, v.assignmentId);
            summaryReceipt = [label('receipt'), item?.title || v.title, answer.attempt != null ? label('attempt') + ' ' + answer.attempt : '', formatTime(answer.submittedAt)].filter(Boolean).join(' · ');
            pendingVerification = null;
          } else if (v === pendingVerification) { notice(label(same && evidenceOf(answer)?.status === 'unsubmitted' && v.baseline?.status === 'submitted' ? 'recordConflict' : 'noNewAttempt')); }
        }
      }
    } catch (error) {
      let msg = error.message || label('error');
      if (/(401|unauthori[sz]ed|expired|重新授权)/i.test(msg)) {
        try { updateState(await call('GET', 'status')); } catch { /* Keep the last snapshot available. */ }
        msg = label('authExpired');
      }
      notice(msg, true);
      actionError = msg;
    } finally { clearTimeout(progressTimer); if (action === 'pull' && state) state.pullProgress = null; busy = ''; confirmDisconnect = false; render(); schedulePoll(); }
    return actionError;
  }
  // A sign-in verification is in progress: nothing private (course pages, the saved course list) goes into the reader.
  const privateBlocked = () => !state || !!state.authPending;
  function failureKind(error) {
    const text = String(error?.message || '');
    const status = Number(error?.status ?? error?.statusCode ?? error?.response?.status) || Number(text.match(/\b([45]\d\d)\b/)?.[1]) || 0;
    if (status === 401 || (!status && /unauthori[sz]ed|expired|重新授权/i.test(text))) return 'auth';
    if (status === 403) return 'forbidden';
    if (status === 404 || status === 410) return 'missing';
    if (status === 409) return 'conflict';
    if (status === 423) return 'locked';
    if (!status || status === 408 || status === 429) return 'network';
    return 'unavailable';
  }
  // A server copy that a sync or reconnect may improve: a saved snapshot, or an assignment's calendar entry. A
  // standalone calendar event's own contents are final.
  const refreshable = d => !!d && !d.local && (d.source === 'snapshot' || (d.source === 'calendar' && d.assignmentId != null));
  // What is already saved for the selection, shown at once while the backend is asked (exact IDs only): the matching
  // assignment from the last sync, else the selected feed occurrence's own description and attachments.
  function savedCopy(r) {
    if (r.denied) return null;
    const ids = r.assignment || r.base;
    if (ids) {
      const a = privateBlocked() ? null : findAssignment(ids.courseId, ids.id);
      if (a && assignmentBlocked(ids.courseId, a)) return null; // restricted or locked: nothing saved is shown
      const parts = a ? a.parts : null;
      if (a && (a.description || parts || a.attachments?.length || r.item.eventId == null)) return { title: a.title, text: a.description || '', ...(parts ? { parts } : {}), attachments: Array.isArray(a.attachments) ? a.attachments : [], courseId: ids.courseId, assignmentId: String(a.id), dueAt: r.item.date || a.dueAt, source: 'snapshot', local: true };
    }
    if (r.item.eventId == null) return null;
    const ev = (state?.calendar?.events || []).find(e => e && e.id != null && String(e.id) === String(r.item.eventId));
    if (!ev) return null;
    const parts = ev.parts;
    return { title: ev.title, text: ev.description || '', ...(parts ? { parts } : {}), attachments: Array.isArray(ev.attachments) ? ev.attachments : [], source: 'calendar', local: true,
      ...(ev.courseId != null ? { courseId: String(ev.courseId) } : {}), ...(ev.assignmentId != null ? { assignmentId: String(ev.assignmentId) } : {}) };
  }
  // Restricted, missing or locked on the server: no saved text, attachments or submission action from now on.
  function deny(r, kind) {
    r.denied = true; r.data = null; r.retryOnRestore = false; r.error = { kind };
    if (r.assignment) deniedIds.add(deniedKey(r.owner, r.assignment.courseId, r.assignment.id));
  }
  // A response is used only by the reader that asked, for the same account context, while the view is shown.
  const readerCurrent = (r, token) => reader === r && r.token === token && r.epoch === accountEpoch && visible && (state?.accountKey ?? null) === r.owner;
  async function loadReader(r, checked = false) {
    const token = r.token = ++readerSeq;
    Object.assign(r, { epoch: accountEpoch, owner: state?.accountKey ?? null, loading: true, error: null, resume: false });
    // Text from the server stays visible during a retry; a saved copy is recomputed (it may have become restricted).
    if (!r.data || r.data.local) r.data = savedCopy(r);
    const href = r.item.url, feed = r.item.eventId != null;
    if (!feed && (!href || privateBlocked())) {
      // Nothing to ask for (no link), or wait until the sign-in verification finishes.
      r.loading = false; r.retryOnRestore = !!href; render(); return;
    }
    render();
    try {
      const data = await call('POST', 'read', feed ? { eventId: r.item.eventId, ...(href ? { url: href } : {}) } : { url: href });
      if (!readerCurrent(r, token)) return;
      const source = ['snapshot', 'calendar'].includes(data?.source) ? data.source : 'live';
      if (!data || typeof data !== 'object' || (privateBlocked() && source !== 'calendar')) {
        r.retryOnRestore = true; // keep what is shown
      } else {
        if (data.courseId != null) r.courseId = String(data.courseId);
        if (data.courseId != null && data.assignmentId != null) r.assignment = { courseId: String(data.courseId), id: String(data.assignmentId) };
        const local = r.assignment ? findAssignment(r.assignment.courseId, r.assignment.id) : null;
        const previouslyDenied = r.assignment && deniedIds.has(deniedKey(r.owner,r.assignment.courseId,r.assignment.id));
        if (data.locked || data.lockedForUser || data.restricted || (source !== 'live' && (lockedItem(local) || previouslyDenied))) deny(r, 'locked');
        else {
          r.data = { ...data, source, attachments: Array.isArray(data.attachments) ? data.attachments : [] };
          r.denied = false;
          if (r.assignment) deniedIds.delete(deniedKey(r.owner, r.assignment.courseId, r.assignment.id));
          // A snapshot or an assignment's calendar entry: refreshed once by the next sync or reconnect.
          r.retryOnRestore = refreshable(r.data);
          if (data.sessionExpired && state.connected) void refresh(true);
        }
      }
    } catch (error) {
      if (!readerCurrent(r, token)) return;
      const kind = failureKind(error);
      if (kind === 'auth' && !checked) {
        // A 401 can be stale (the sign-in finished meanwhile): check the status once before deciding what to say.
        // The status answer is applied only if no newer status request started and this reader still asked for it.
        const version = ++readVersion;
        let next = null;
        try { next = await call('GET', 'status'); } catch { /* keep the last status */ }
        if (!readerCurrent(r, token)) return;
        if (next && version === readVersion) updateState(next);
        if (!readerCurrent(r, token)) { render(); return; }
        if (state.connected && !state.authError && !state.authPending) return loadReader(r, true);
      }
      if (kind === 'forbidden' || kind === 'missing' || kind === 'locked') deny(r, kind);
      else {
        // Sign-in needed or a temporary network failure: what is shown stays, else the saved copy may stand in.
        const temporary = kind === 'auth' || kind === 'network';
        if (!r.data && temporary) r.data = savedCopy(r);
        r.retryOnRestore = temporary;
        r.error = { kind };
      }
    }
    r.loading = false;
    render();
    if (r.retryAfterRead) { r.retryAfterRead = false; retryReader(r); }
  }
  // One retry after a restoring event (connection back, sync finished, sign-in verified) while a fallback is shown.
  function retryReader(r = reader) {
    if (!r || !visible || privateBlocked()) return;
    if (r.loading) { r.retryAfterRead = true; return; }
    if (!r.retryOnRestore) return;
    if (r.item.eventId == null && (!state?.connected || privateBlocked())) return; // still waits for sign-in
    r.retryOnRestore = false;
    queueMicrotask(() => { if (reader === r && !r.loading) void loadReader(r); });
  }
  // The same entry by identity (event ID and occurrence, assignment IDs, or link and time), never by title.
  function sameEntry(a, b) {
    if (a.eventId != null && b.eventId != null) return String(a.eventId) === String(b.eventId) && a.time === b.time;
    if ((a.eventId != null || b.eventId != null) && a.time !== b.time) return false;
    if (a.assignmentId != null && b.assignmentId != null) return String(a.courseId) === String(b.courseId) && String(a.assignmentId) === String(b.assignmentId);
    return !!a.url && a.url === schoolLink(b.url) && a.time === b.time;
  }
  // Connected again as the same account: reopen the selection that was showing, if it is still there.
  function restoreParked() {
    const p = parked;
    if (!p || !visible || !state?.connected || state.authPending) return;
    parked = null;
    if ((state.accountKey ?? null) !== p.owner) return;
    const item = p.item.time == null ? (p.owner ? p.item : null) : upcoming(state).find(row => sameEntry(p.item, row));
    if (item) openItem(item);
  }
  function openItem(item) {
    parked = null;
    const href = schoolLink(item.url), feed = item.eventId != null;
    const path = href ? new URL(href).pathname : '';
    const media=!feed && /^\/courses\/(\d+)\/(modules\/items|files)\/(\d+)\/?$/.exec(path);
    if(media){
      const kind=media[2]==='files'?'file':'module';
      if(mediaAllowed(mediaTarget(media[1],kind,media[3])))return void perform('play-media',{courseId:media[1],kind,id:media[3]},{owner:state.accountKey ?? null});
    }
    // A file link: save it into the vault and open it in Graphite.
    const file = !feed && path.match(/^\/courses\/(\d+)\/files\/(\d+)/);
    if (file) return void saveAndOpen(file[1], file[2]);
    // A feed URL may be a calendar wrapper that does not name the course: its IDs come from the backend instead.
    const m = !feed && path.match(/^\/courses\/(\d+)\/assignments\/(\d+)/);
    const base = item.courseId != null && item.assignmentId != null ? { courseId: String(item.courseId), id: String(item.assignmentId) } : m ? { courseId: m[1], id: m[2] } : null;
    const baseCourse = item.courseId != null ? String(item.courseId) : !feed && path.match(/^\/courses\/(\d+)/)?.[1] || null;
    reader = { item: { ...item, url: href }, base, assignment: base, baseCourse, courseId: baseCourse, data: null, error: null, loading: false, retryOnRestore: false, denied: false };
    const request = loadReader(reader);
    root.querySelector('[data-cv-reader]')?.scrollIntoView({ block: 'start' });
    return request;
  }
  const openReader = (url, title) => openItem({ title, url });
  // Today's brief identifies an assignment, never a row number or a title. Share the tab's
  // initial status request, but re-check the owner when the tab was already open.
  async function openAssignment({ accountKey, courseId, assignmentId } = {}) {
    if (!visible) return false;
    const fail = key => {
      notice(label(key), true);
      render();
      root.querySelector('.cv-feedback')?.scrollIntoView({ block: 'nearest' });
      return false;
    };
    reader = parked = null;
    ++readerSeq;
    const ready = await (openingStatus || refresh(true));
    if (!visible || reader) return false; // another selection won the race
    if (!ready) return fail('readerNetwork');
    if (!accountKey || state.accountKey !== accountKey || state.authPending) return fail('assignmentAccount');
    const cid = String(courseId), aid = String(assignmentId);
    const item = findAssignment(cid, aid);
    if (!item || !/^\d+$/.test(cid) || !/^\d+$/.test(aid)) return fail('readerMissing');
    if (assignmentBlocked(cid, item)) return fail('readerRestricted');
    notice('');
    const request = openItem({ courseId: cid, assignmentId: aid, title: item.title, date: item.dueAt,
      url: '/courses/' + cid + '/assignments/' + aid });
    const target = reader;
    await request;
    if (!visible) return false;
    if (state?.accountKey !== accountKey || state.authPending) return fail('assignmentAccount');
    // An error may leave a cached hint visible. Only a successful read starts the brief task.
    return reader === target && !!target?.data && !target.error && !target.denied;
  }
  async function saveAndOpen(courseId, fileId) {
    if (busy) return;
    busy = 'download'; busyControls();
    try { const r = await call('POST', 'download', { courseId, fileId }); await openFile(r.path); }
    catch (error) { notice(error.message || label('error'), true); }
    finally { busy = ''; render(); }
  }
  root.addEventListener('click', e => {
    const a = e.target.closest('a[data-cv-read], a[data-open-path], a[data-cv-item]');
    if (a) {
      e.preventDefault();
      if (a.dataset.openPath) return void openFile(a.dataset.openPath).catch(error => { notice(error.message, true); render(); });
      if (a.dataset.cvItem != null) { const item = agendaRows[Number(a.dataset.cvItem)]; if (item) openItem(item); return; }
      return void openReader(a.dataset.cvRead, a.textContent);
    }
    const el = e.target.closest('button');
    if (!el) return;
    // Back and retry work during a long sync too.
    if (el.dataset.cv === 'reader-back') { reader = null; parked = null; ++readerSeq; render(); return; }
    if (el.dataset.cv === 'reader-retry') { if (reader && !reader.loading) { reader.retryOnRestore = false; void loadReader(reader); } return; }
    if (busy) return;
    if (el.dataset.group) { group = el.dataset.group; limit = STEP; reader = null; parked = null; ++readerSeq; render(); return; }
    const action = el.dataset.cv;
    if (action === 'refresh') return void refresh();
    if (action === 'portal-url') return void perform('portal', { url: el.dataset.url });
    if (action === 'open-attachment') return void saveAndOpen(el.dataset.course, el.dataset.file);
    if (action === 'play-media') {
      // Sent by stable identity (course, kind, ID); the server finds the player itself, never a URL from here.
      const { course, kind, id } = el.dataset;
      const target = ['module', 'assignment', 'file'].includes(kind) ? mediaTarget(course, kind, id) : null;
      if (mediaAllowed(target)) void perform('play-media', { courseId: String(course), kind, id: String(target.id) }, { owner: state.accountKey ?? null });
      return;
    }
    if (action === 'open-path') return void openFile(el.dataset.path).catch(error => { notice(error.message, true); render(); });
    if (action === 'quick-submit') {
      const course = state.snapshot?.courses?.find(c => String(c.id) === String(el.dataset.course));
      const item = course?.assignments?.find(x => String(x.id) === String(el.dataset.assignment));
      if (course && item && !assignmentBlocked(course.id, item) && canOpenSubmission(item)) submission.open(course, item, { quick: true, folder: state.courseLinks?.[String(course.id)] || '' });
      return;
    }
    if (action === 'toggle-changes') { changesOpen = !changesOpen; render(); return; }
    if (action === 'more' || action === 'more-dates') {
      if (action === 'more') limit += STEP; else agendaOpen = !agendaOpen;
      render(); return;
    }
    if (action === 'download') return void perform(action, { courseId: selected, fileId: el.dataset.file });
    if (action === 'download-course') return void perform(action, {courseId:selected});
    if (action === 'verify-submission') return void perform('sync');
    if (action === 'login-portal') return void perform('portal');
    if(action==='delivery-check'){
      const item=findAssignment(selected,el.dataset.assignment);
      if(item && state.accountKey)openDelivery?.({title:item.title,assignmentKey:JSON.stringify([state.accountKey,String(selected),String(item.id)])});
      return;
    }
    if (action === 'submission') {
      const course = state.snapshot?.courses?.find(c => String(c.id) === selected);
      const item = course?.assignments?.find(a => String(a.id) === el.dataset.assignment);
      if (!item) return;
      if (!canOpenSubmission(item)) {
        const v = pendingVerification = {courseId:course.id, assignmentId:item.id, owner:state.accountKey || null, baseline:evidenceOf(item.submissionEvidence), title:item.title, checkOnReturn:true};
        // No clear record in the list (older data, or the web portal): read it from Canvas before the student submits there.
        if (!explicitEvidence(v.baseline) && v.owner) call('POST', 'verify-submission', {courseId:v.courseId, assignmentId:v.assignmentId, accountKey:v.owner}).then(answer => {
          const e = evidenceOf(answer);
          if (pendingVerification === v && state?.accountKey === v.owner && answersDraft(answer, v.owner, v.courseId, v.assignmentId) && explicitEvidence(e) && !explicitEvidence(v.baseline)) v.baseline = e;
        }).catch(() => {});
        return void perform('portal',{courseId:course.id,assignmentId:item.id});
      }
      return submission.open(course,item);
    }
    if (action === 'open-file' || action === 'open-latest') {
      const path = action === 'open-latest' ? state.lastDownload : receipt?.path;
      if (path) void openFile(path).catch(error => { notice(error.message, true); render(); });
      return;
    }
    if (action === 'disconnect' || action === 'cancel-disconnect') { confirmDisconnect = action === 'disconnect'; render(); return; }
    if (action === 'confirm-disconnect') return void perform('disconnect');
    if (['portal','connect','web-connect','sync','calendar-remove','pull'].includes(action)) void perform(action);
  });
  root.addEventListener('change', e => {
    if (e.target.id === 'cv-link') return void perform('link', { courseId: e.target.dataset.course, folder: e.target.value });
    if (e.target.matches('[data-cv-auto]')) return void perform('auto-mirror', { enabled: e.target.checked });
    if (e.target.id === 'cv-course') { reader = null; parked = null; ++readerSeq; selected = e.target.value; group = 'files'; limit = STEP; bulkFailures = []; notice(''); render(); }
  });
  root.addEventListener('submit', e => {
    if (e.target.matches('[data-cv-token]')) {
      e.preventDefault();
      const input = root.querySelector('#cv-token-input'), token = input.value.trim();
      // Then read the courses and pull their files straight away, as the desktop does after signing in.
      if (token) void perform('token-connect', {token}).then(err => { if (!err && state?.connected) void perform('pull'); });
      return;
    }
    if (!e.target.matches('[data-cv-form]')) return;
    e.preventDefault();
    const url = root.querySelector('#cv-feed-input').value.trim();
    if (url) void perform('calendar', {url});
  });
  window.addEventListener('focus', () => {
    if (!visible) return;
    if (pendingVerification?.checkOnReturn && !busy) { pendingVerification.checkOnReturn = false; void perform('sync'); }
    else void refresh(true);
  });
  document.addEventListener('visibilitychange', () => { if (visible && !document.hidden) void refresh(true); });
  return {
    id: 'sjtu-canvas', title: () => t('ribbon.short.canvas'),
    openAssignment,
    async openPrepared(key,paths){
      const next=await call('GET','status');updateState(next);
      const [owner,cid,aid]=JSON.parse(key);
      const course=next.snapshot?.courses?.find(c=>String(c.id)===cid),item=findAssignment(cid,aid);
      if(!owner||owner!==next.accountKey||!next.connected||!course||!item||!supportedTypes(item,next.authMode).includes('online_upload'))throw Error(getLang().startsWith('zh')?'请连接原作业的账户，并选择允许附件提交的作业。':'Reconnect the original account and choose an assignment that accepts files.');
      await api('POST','local-tools/verify-pack',{},{assignmentKey:key,paths});
      if(state?.accountKey!==owner)throw Error('Account changed.');
      return submission.open(course,item,{pack:{key,paths}});
    },
    show() {
      visible = true; root.hidden = false;
      // A read interrupted by hiding the tab starts again (its late answer was dropped).
      if (reader?.resume && state) void loadReader(reader); else render();
      const request = openingStatus = refresh();
      request.finally(() => { if (openingStatus === request) openingStatus = null; });
      (onSeen || this.onSeen)?.();
    },
    // For the ribbon badge: the latest status (it holds the last pull and its "new files" summary).
    status: () => call('GET', 'status'),
    hide() {
      visible = false; root.hidden = true; submission.dismiss(); clearTimeout(poll); ++readVersion;
      if (reader?.loading) { reader.token = 0; reader.loading = false; reader.resume = true; }
    },
    close() { root.replaceChildren(); submission.clear(); state = null; reader = null; parked = null; deniedIds.clear(); ++readerSeq; ++accountEpoch; agendaRows = []; agendaOpen = false; statusDown = false; changesOpen = false; receipt = null; lastPull = null; bulkFailures = []; message = ''; failed = false; authUntil = 0; awaitWrite = false; confirmDisconnect = false; pendingVerification = null; summaryReceipt = ''; },
    relabel() { if (visible) render(); },
  };
}
