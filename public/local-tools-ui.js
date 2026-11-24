// Graphite local tools: Delivery, Schedule, Coach.
// Vanilla ES module. All user/server text is rendered through textContent only.

const TABS = ['delivery', 'schedule', 'coach'];
const MIN_MS = 60000;
const DAY_MS = 86400000;
const MB = 1024 * 1024;
const DEFAULT_MAX = 20 * MB;
const STATUSES = ['ready', 'unknown', 'stale', 'missing', 'invalid', 'duplicate', 'correction'];

const STR = {
  en: {
    title: 'Local tools', close: 'Close', tab_delivery: 'Delivery', tab_schedule: 'Schedule', tab_coach: 'Coach',
    loading: 'Loading…', loadFailed: 'The local tools data could not be loaded.', reload: 'Reload', error: 'Error: {msg}', open: 'Open', remove: 'Remove', none: '— none —',
    // delivery
    delivery: 'Delivery', newDelivery: 'New delivery', unsavedNew: '(new, unsaved)', untitled: '(untitled)',
    delTitle: 'Title', assignment: 'Assignment', slots: 'Required files', slotLabel: 'Label', slotPath: 'Artifact path (vault-relative)',
    slotExt: 'Ext', slotMax: 'Max MB', slotSource: 'Markdown source (optional)', addSlot: 'Add file',
    save: 'Save', saved: 'Saved.', check: 'Check', checking: 'Checking…', pack: 'Prepare package', packing: 'Rechecking, then packaging…',
    submit: 'Open in submission review', submitOpened: 'Review screen opened. Nothing was sent; submit there when ready.',
    submitNeedsKey: 'Link an assignment and Save to enable the submission review.',
    submitFailed: 'Could not open the submission review: {msg} The package is still prepared; nothing was sent.',
    submitRejected: 'the submission review did not open.', retry: 'Try again',
    dirtyHint: 'Unsaved changes — Save before checking or packaging.', newHint: 'New delivery — Save to create it.',
    discard: 'Discard unsaved delivery changes?',
    corrections: 'Latest corrections', noCorrections: 'No corrections recorded.', useDraft: 'Use draft as source',
    forSlot: 'Target file', inUse: 'In use', suggested: 'From errata',
    pendingSource: 'Source of “{label}” will change from {from} to {to}. Press Save to confirm.', undo: 'Undo',
    sourceSaved: 'Source change saved. Run Check to see what needs exporting.',
    allReady: 'All files ready. You can prepare the package.', issues: '{n} file(s) need attention.',
    filesChanged: 'Files changed — rechecking…', status_ready: 'Ready', status_unknown: 'Unknown origin', status_stale: 'Stale',
    status_missing: 'Missing', status_invalid: 'Invalid', status_duplicate: 'Duplicate', status_correction: 'Correction available',
    source: 'Source', correctedDraft: 'Corrected draft: {path}', adopt: 'Adopt corrected draft', keep: 'Keep original',
    confirmTick: 'I checked this file and it is the version I intend to hand in.', confirmBtn: 'Confirm origin',
    exportPdf: 'Export new PDF from source', exported: 'Exported a new PDF and recorded the source version.',
    packNotReady: 'Recheck found problems; package not prepared.', packed: 'Package prepared as independent copies in {folder}.',
    packOutdated: 'Files changed after packaging — prepare again before submitting.',
    v_title: 'Title is required.', v_slots: 'Add at least one file.', v_label: 'File {n}: label is required.',
    v_path: 'File {n}: enter a vault-relative path.', v_ext: 'File {n}: extension must be letters/digits without a dot.',
    v_pathExt: 'File {n}: path must end with .{ext}.', v_max: 'File {n}: max size must be positive.',
    v_source: 'File {n}: source must be a vault-relative .md file.', v_dup: 'File {n}: path used twice.',
    // schedule
    tasks: 'Tasks', task: 'Task', minutes: 'Minutes', due: 'Deadline', addTask: 'Add task', windows: 'Available time',
    start: 'Start', end: 'End', addWindow: 'Add window', locks: 'Locked (classes, fixed events)', addLock: 'Add lock',
    preview: 'Preview', previewing: 'Previewing…', saveSchedule: 'Save plan', planSaved: 'Plan saved.',
    previewStale: 'Inputs changed since preview — Preview again before saving.', previewFirst: 'Preview before saving.',
    shortfall: 'Shortfall: {n} minutes cannot be scheduled.', fits: 'All work fits in the available time.',
    moved: '{n} minutes moved compared with the saved plan.', missingFor: '{title}: {n} minutes missing',
    extendWindow: 'Add {n} min to window ending {end}', extendDue: 'Extend deadline by 1 day', noDue: 'no deadline',
    alternatives: 'Alternatives (edits the form; then Preview):', locked: 'Locked', edited: 'Form edited — Preview to see the effect.',
    planChanged: 'The saved plan changed elsewhere.', loadSaved: 'Load saved plan',
    assignDeadlines: 'Assignment deadlines', syncedAt: 'Last synced {time}', neverSynced: 'Not synced yet', sync: 'Sync now',
    syncing: 'Syncing…', newSinceOpen: 'Updated since you last opened this tab.', dueChange: '{title}: {from} → {to}',
    applyDeadlines: 'Apply {n} deadline update(s)', applied: 'Applied {n} update(s). Preview, then Save.',
    addAsTask: 'Add as task', noChanges: 'Task deadlines match the synced assignments.',
    v_task: 'Task {n}: title and whole minutes ≥ 1 required.', v_tasks: 'Add at least one task.',
    v_window: 'Window {n}: end must be after start.', v_lock: 'Lock {n}: title, start and end (after start) required.',
    // coach
    project: 'Project: {id}', noProject: 'No C++ project open.', candidate: 'Candidate program', reference: 'Reference program',
    mode: 'Comparison', mode_reference: 'Compare with reference program', mode_sort: 'Sort property (ascending numeric oracle)',
    seed: 'Seed', randomSeed: 'Random', cases: 'Cases', minV: 'Min value', maxV: 'Max value', length: 'Max length', tolerance: 'Tolerance',
    explainReference: 'Both programs read the same generated input (n, newline, n integers, newline). Outputs are compared as whitespace-separated numbers; each may differ by at most the tolerance.',
    explainSort: 'The candidate reads n, newline, n integers. Its output must equal the input sorted ascending, compared number by number within the tolerance. The reference program is not used.',
    passNote: 'A pass covers only the examples tested; it does not prove the program correct.',
    run: 'Run tests', running: 'Running… {s}s', replay: 'Replay saved counterexample',
    savedCard: 'Saved counterexample', noCard: 'No counterexample saved.', useSeed: 'Use this seed',
    st_pass: 'Pass', st_difference: 'Difference found', st_runtime_error: 'Runtime error', st_timeout: 'Timeout', st_compile_error: 'Compile error',
    tested: 'Tested {t} case(s) in {a} attempt(s).', input: 'Input', expected: 'Expected', actual: 'Actual',
    replayPass: 'The saved counterexample now passes. Run a new search to test more cases.',
    conflict: 'The project changed while the run was in progress; the result was discarded. Run again.',
    changedDuringRun: 'A program file changed during the run; the result may reflect the earlier version.',
    v_candidate: 'Choose a candidate program.', v_reference: 'Choose a different reference program.',
    v_seed: 'Seed must be an integer 0–4294967295.', v_cases: 'Cases must be 1–40.', v_range: 'Min/max must be integers −1000…1000 with min ≤ max.',
    v_length: 'Length must be 1–32.', v_tol: 'Tolerance must be 0–1.',
  },
  zh: {
    title: '本地工具', close: '关闭', tab_delivery: '交付', tab_schedule: '日程', tab_coach: '对拍',
    loading: '加载中…', loadFailed: '无法加载本地工具数据。', reload: '重新加载', error: '错误：{msg}', open: '打开', remove: '删除', none: '— 无 —',
    delivery: '交付', newDelivery: '新建交付', unsavedNew: '（新建，未保存）', untitled: '（无标题）',
    delTitle: '标题', assignment: '作业', slots: '必交文件', slotLabel: '名称', slotPath: '产物路径（库内相对）',
    slotExt: '扩展名', slotMax: '上限 MB', slotSource: 'Markdown 源文件（可选）', addSlot: '添加文件',
    save: '保存', saved: '已保存。', check: '检查', checking: '检查中…', pack: '准备打包', packing: '重新检查后打包…',
    submit: '在提交审阅界面打开', submitOpened: '已打开审阅界面，未发送任何内容；请在其中确认提交。',
    submitNeedsKey: '关联作业并保存后才能打开提交审阅。',
    submitFailed: '无法打开提交审阅：{msg} 打包文件仍保留，未发送任何内容。',
    submitRejected: '提交审阅界面未打开。', retry: '重试',
    dirtyHint: '有未保存的更改——请先保存再检查或打包。', newHint: '新交付——保存后创建。',
    discard: '放弃未保存的交付更改？',
    corrections: '最新勘误', noCorrections: '暂无勘误记录。', useDraft: '将草稿设为源文件',
    forSlot: '目标文件', inUse: '使用中', suggested: '来自勘误',
    pendingSource: '“{label}”的源文件将由 {from} 改为 {to}。点击保存以确认。', undo: '撤销',
    sourceSaved: '源文件更改已保存。请运行检查以查看需要导出的文件。',
    allReady: '所有文件就绪，可以准备打包。', issues: '{n} 个文件需要处理。',
    filesChanged: '文件已变化——正在重新检查…', status_ready: '就绪', status_unknown: '来源未知', status_stale: '已过期',
    status_missing: '缺失', status_invalid: '无效', status_duplicate: '重复', status_correction: '有勘误版本',
    source: '源文件', correctedDraft: '勘误草稿：{path}', adopt: '采用勘误草稿', keep: '保留原稿',
    confirmTick: '我已核对此文件，它就是我要提交的版本。', confirmBtn: '确认来源',
    exportPdf: '从源文件导出新 PDF', exported: '已导出新 PDF 并记录源文件版本。',
    packNotReady: '重新检查发现问题，未打包。', packed: '已在 {folder} 生成独立副本。',
    packOutdated: '打包后文件已变化——提交前请重新打包。',
    v_title: '标题必填。', v_slots: '至少添加一个文件。', v_label: '文件 {n}：名称必填。',
    v_path: '文件 {n}：请输入库内相对路径。', v_ext: '文件 {n}：扩展名只能为字母数字且不含点。',
    v_pathExt: '文件 {n}：路径须以 .{ext} 结尾。', v_max: '文件 {n}：大小上限须为正数。',
    v_source: '文件 {n}：源文件须为库内 .md 文件。', v_dup: '文件 {n}：路径重复。',
    tasks: '任务', task: '任务', minutes: '分钟', due: '截止时间', addTask: '添加任务', windows: '可用时间',
    start: '开始', end: '结束', addWindow: '添加时段', locks: '锁定（课程、固定事项）', addLock: '添加锁定',
    preview: '预览', previewing: '预览中…', saveSchedule: '保存计划', planSaved: '计划已保存。',
    previewStale: '预览后输入已更改——保存前请重新预览。', previewFirst: '请先预览再保存。',
    shortfall: '缺口：{n} 分钟无法安排。', fits: '所有任务都能在可用时间内完成。',
    moved: '与已保存计划相比移动了 {n} 分钟。', missingFor: '{title}：缺少 {n} 分钟',
    extendWindow: '将结束于 {end} 的时段延长 {n} 分钟', extendDue: '截止时间延后 1 天', noDue: '无截止时间',
    alternatives: '可选方案（修改表单后重新预览）：', locked: '锁定', edited: '表单已修改——预览以查看效果。',
    planChanged: '已保存的计划在别处被修改。', loadSaved: '加载已保存计划',
    assignDeadlines: '作业截止时间', syncedAt: '上次同步 {time}', neverSynced: '尚未同步', sync: '立即同步',
    syncing: '同步中…', newSinceOpen: '自上次打开以来有更新。', dueChange: '{title}：{from} → {to}',
    applyDeadlines: '应用 {n} 项截止时间更新', applied: '已应用 {n} 项更新。请预览后保存。',
    addAsTask: '添加为任务', noChanges: '任务截止时间与已同步作业一致。',
    v_task: '任务 {n}：需要标题和不小于 1 的整数分钟。', v_tasks: '至少添加一个任务。',
    v_window: '时段 {n}：结束须晚于开始。', v_lock: '锁定 {n}：需要标题、开始和（晚于开始的）结束。',
    project: '项目：{id}', noProject: '未打开 C++ 项目。', candidate: '待测程序', reference: '参考程序',
    mode: '比较方式', mode_reference: '与参考程序比较', mode_sort: '排序性质（内置升序数值判定）',
    seed: '种子', randomSeed: '随机', cases: '用例数', minV: '最小值', maxV: '最大值', length: '最大长度', tolerance: '容差',
    explainReference: '两个程序读取相同的生成输入（n，换行，n 个整数，换行）。输出按空白分隔的数值逐个比较，每个差值不超过容差。',
    explainSort: '待测程序读取 n，换行，n 个整数。输出须等于输入按升序排序的结果，逐个数值在容差内比较。不使用参考程序。',
    passNote: '通过仅表示已测试的样例一致，并不证明程序正确。',
    run: '运行测试', running: '运行中… {s} 秒', replay: '重放已保存的反例',
    savedCard: '已保存的反例', noCard: '暂无保存的反例。', useSeed: '使用此种子',
    st_pass: '通过', st_difference: '发现差异', st_runtime_error: '运行错误', st_timeout: '超时', st_compile_error: '编译错误',
    tested: '在 {a} 次尝试中测试了 {t} 个用例。', input: '输入', expected: '期望', actual: '实际',
    replayPass: '已保存的反例现在通过了。可运行新的搜索测试更多用例。',
    conflict: '运行期间项目已更改，结果已丢弃。请重新运行。',
    changedDuringRun: '运行期间程序文件有变化，结果可能对应旧版本。',
    v_candidate: '请选择待测程序。', v_reference: '请选择不同的参考程序。',
    v_seed: '种子须为 0–4294967295 的整数。', v_cases: '用例数须为 1–40。', v_range: '最小/最大值须为 −1000…1000 的整数且最小 ≤ 最大。',
    v_length: '长度须为 1–32。', v_tol: '容差须为 0–1。',
  },
};

// ---------- small helpers ----------
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'hidden') el[k] = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}
const pad = (n) => String(n).padStart(2, '0');
function toLocalInput(ms) {
  if (ms == null || !Number.isFinite(ms)) return '';
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function fromLocalInput(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(v || '');
  if (!m) return null;
  const t = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], 0, 0).getTime();
  return Number.isFinite(t) ? t : null; // seconds are zero: minute-aligned
}
const basename = (p) => String(p || '').split('/').pop();
const withExt = (p, ext) => String(p || '').replace(/\.[^./]*$/, '') + '.' + ext;
const isRelPath = (p) => !!p && !/^([a-zA-Z]:|[\\/])/.test(p) && !p.split(/[\\/]/).includes('..');
const uuid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID()
  : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 3) | 8).toString(16);
  }));
const errText = (e) => (e && (e.message || e.error)) || String(e);
const isInt = (v) => Number.isInteger(v);

export function createLocalTools(host) {
  const uid = 'lt' + Math.random().toString(36).slice(2, 8);
  const id = (s) => `${uid}-${s}`;
  let ui = null;
  let builtLang = null;
  let S = fresh();
  // Survives reset(): the delivery the student last had selected, restored if it still exists.
  let lastDeliveryId = null;
  // Every async continuation captures S first and bails out if a reset (vault change) replaced it.
  const alive = (st) => st === S;

  function fresh() {
    return {
      server: null, loadingState: null, stateSeq: 0,
      tab: 'delivery',
      files: [],
      assignments: [], assignmentsLoaded: false,
      del: { draft: null, snapshot: '', pending: null, suggest: null, check: null, checkStale: false,
        pack: null, packOutdated: false, busy: false, submitting: false, timer: 0, ticks: new Set() },
      sch: { model: null, savedSer: '', previewSer: null, preview: null, busy: false,
        lastSyncSeen: null, syncNewer: false, planRev: null },
      coach: { projectId: null, files: [], card: null, result: null, resultKind: null, running: false,
        changedDuringRun: false, tick: 0, form: null },
    };
  }

  const locale = () => String(host.lang?.() || 'en');
  const lang = () => (locale().toLowerCase().startsWith('zh') ? 'zh' : 'en');
  function t(key, vars) {
    let s = STR[lang()][key] ?? STR.en[key] ?? key;
    if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] ?? ''));
    return s;
  }
  const fmt = (ms) => (ms == null ? t('noDue')
    : new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short' }).format(ms));
  const fmtTime = (ms) => new Intl.DateTimeFormat(locale(), { hour: '2-digit', minute: '2-digit' }).format(ms);
  const fmtDay = (ms) => new Intl.DateTimeFormat(locale(), { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' }).format(ms);
  const call = (method, route, body) => host.api(method, 'local-tools/' + route, {}, body);

  function btn(label, testid, onclick, cls = '') {
    return h('button', { type: 'button', class: cls, 'data-testid': testid, onclick }, label);
  }
  function msg(el, text, kind = 'info', action) {
    el.replaceChildren();
    delete el.dataset.src;
    el.dataset.kind = text ? kind : '';
    if (text) el.append(h('span', null, text));
    if (action) el.append(' ', h('button', { type: 'button', class: 'lt-link', onclick: action.fn }, action.label));
  }
  function field(label, control, hint) {
    const fid = control.id || (control.id = id('f' + Math.random().toString(36).slice(2, 8)));
    return h('div', { class: 'lt-field' }, h('label', { for: fid }, label), control, hint ? h('small', { class: 'lt-hint' }, hint) : null);
  }
  function select(options, value, props) {
    const el = h('select', props, options.map(([v, l]) => h('option', { value: v }, l)));
    el.value = value ?? '';
    return el;
  }

  // ---------- state loading ----------
  async function loadState(force = false) {
    const st = S;
    if (st.server && !force) return st.server;
    if (st.loadingState && !force) return st.loadingState;
    // A forced load (after a mutation) must not reuse an older in-flight GET; only the newest result lands,
    // and never into the state of a different vault.
    const seq = ++st.stateSeq;
    const p = call('GET', 'state').then((s) => { if (alive(st) && seq === st.stateSeq) st.server = s; return s; })
      .finally(() => { if (st.loadingState === p) st.loadingState = null; });
    st.loadingState = p;
    return p;
  }
  async function loadFiles() {
    const st = S;
    let files;
    try { files = (await Promise.resolve(host.files())) || []; } catch { files = []; }
    if (!alive(st)) return;
    st.files = files;
    renderDatalists();
  }
  async function loadAssignments() {
    const st = S;
    try {
      const list = (await host.assignments()) || [];
      if (!alive(st)) return;
      st.assignments = list;
      st.assignmentsLoaded = true;
    } catch { /* keep previous cache */ }
    if (!ui || !alive(st)) return;
    renderAssignSelect();
    if (S.sch.model) {
      // Rebuilding rows would drop the caret of someone typing in the task table.
      if (!ui.sch.tasksBody.contains(document.activeElement)) renderTasks();
      renderAssignPanel();
    }
  }

  // ---------- shell ----------
  function build() {
    builtLang = lang();
    // bodies: the interactive content of each panel, kept disabled + inert until its model is initialized.
    // status: per-panel loading/error line that stays outside the disabled body so Retry is usable.
    ui = { tabs: {}, panels: {}, bodies: {}, status: {}, ready: {}, loadSeq: {}, pendingOpts: {} };
    const tablist = h('div', { role: 'tablist', class: 'lt-tabs', 'aria-label': t('title') });
    TABS.forEach((name, i) => {
      const b = h('button', {
        type: 'button', role: 'tab', id: id('tab-' + name), 'aria-controls': id('panel-' + name),
        'aria-selected': 'false', tabindex: '-1', 'data-testid': 'lt-tab-' + name, onclick: () => switchTab(name),
        onkeydown: (e) => {
          const map = { ArrowRight: (i + 1) % 3, ArrowLeft: (i + 2) % 3, Home: 0, End: 2 };
          if (e.key in map) { e.preventDefault(); const n = TABS[map[e.key]]; switchTab(n); ui.tabs[n].focus(); }
        },
      }, t('tab_' + name));
      ui.tabs[name] = b; tablist.append(b);
      const body = h('fieldset', { class: 'lt-panel-body', 'data-testid': 'lt-panel-body-' + name });
      Object.assign(body.style, { display: 'flex', flexDirection: 'column', gap: '10px', border: '0', padding: '0',
        margin: '0', minInlineSize: '0' });
      const status = h('div', { class: 'lt-msg', role: 'status', 'aria-live': 'polite', 'data-testid': `lt-${name}-loading` });
      ui.bodies[name] = body; ui.status[name] = status;
      ui.panels[name] = h('section', { role: 'tabpanel', id: id('panel-' + name), 'aria-labelledby': id('tab-' + name),
        class: 'lt-panel', hidden: true, tabindex: '0' }, status, body);
    });
    ui.filesList = h('datalist', { id: id('files') });
    ui.mdList = h('datalist', { id: id('md') });
    ui.dialog = h('dialog', { class: 'lt-root lt-dialog', 'data-native-selects': '', 'aria-labelledby': id('title'),
      'data-testid': 'lt-dialog', lang: builtLang === 'zh' ? 'zh-CN' : 'en' },
    h('header', { class: 'lt-head' },
      h('h2', { id: id('title') }, t('title')), tablist,
      h('button', { type: 'button', class: 'lt-icon', 'aria-label': t('close'), 'data-testid': 'lt-close',
        onclick: () => ui.dialog.close() }, '×')),
    ui.filesList, ui.mdList, Object.values(ui.panels));
    document.body.append(ui.dialog);
    buildDelivery(); buildSchedule(); buildCoach();
    for (const n of TABS) setPanelState(n, 'loading');
    renderDatalists();
  }

  // Panel readiness. Until a tab's model and fields are initialized its body is disabled and inert, so nothing
  // can be typed into fields whose model does not exist yet. Header tabs and Close stay usable throughout.
  function setPanelState(name, state, err) {
    if (!ui) return;
    const ready = state === 'ready';
    ui.ready[name] = ready;
    const body = ui.bodies[name];
    body.disabled = !ready;
    body.toggleAttribute('inert', !ready);
    ui.panels[name].dataset.state = state;
    const s = ui.status[name];
    const hadFocus = s.contains(document.activeElement) || document.activeElement === ui.panels[name];
    if (ready) { msg(s, ''); s.hidden = true; ui.pendingOpts[name] = null; }
    else if (state === 'loading') { s.hidden = false; msg(s, t('loading')); }
    else {
      s.hidden = false;
      msg(s, t('error', { msg: errText(err) }), 'error', { label: t('retry'), fn: () => retryTab(name) });
    }
    if (hadFocus && !s.contains(document.activeElement)) {
      (state === 'error' ? s.querySelector('button') : ui.panels[name])?.focus();
    }
    syncBusy(name);
  }
  function syncBusy(name) {
    if (!ui) return;
    const busy = !ui.ready[name]
      || (name === 'delivery' ? S.del.busy || S.del.submitting : name === 'schedule' ? S.sch.busy : S.coach.running);
    ui.panels[name].setAttribute('aria-busy', String(!!busy));
  }
  const panelMsg = (name) => (name === 'delivery' ? ui.del.msg : name === 'schedule' ? ui.sch.msg : ui.coach.msg);
  function retryTab(name) {
    if (!ui) return;
    initTab(name, ui.pendingOpts[name] || {});
  }

  function renderDatalists() {
    if (!ui) return;
    ui.filesList.replaceChildren(...S.files.map((p) => h('option', { value: p })));
    ui.mdList.replaceChildren(...S.files.filter((p) => /\.md$/i.test(p)).map((p) => h('option', { value: p })));
  }

  function showTab(name) {
    S.tab = name;
    for (const n of TABS) {
      const on = n === name;
      ui.tabs[n].setAttribute('aria-selected', String(on));
      ui.tabs[n].tabIndex = on ? 0 : -1;
      ui.panels[n].hidden = !on;
    }
  }
  function switchTab(name) {
    showTab(name);
    initTab(name, {});
  }

  const hasOpts = (o) => !!o && Object.values(o).some((v) => v != null && v !== '');
  // A GET that was superseded by a newer forced load resolves without filling S.server; wait for the newest one.
  async function ensureState(st) {
    for (let i = 0; i < 3 && alive(st) && !st.server; i++) await loadState();
    if (alive(st) && !st.server) throw new Error(t('loadFailed'));
  }
  async function initTab(name, opts = {}) {
    if (!ui) return;
    const st = S; const u = ui;
    const seq = (u.loadSeq[name] = (u.loadSeq[name] || 0) + 1);
    // Only the newest init of this tab, for this vault and this dialog instance, may apply its result.
    const current = () => alive(st) && ui === u && u.loadSeq[name] === seq;
    if (!u.ready[name]) {
      // A tab switch while the first load is pending must not drop the opts the dialog was opened with.
      if (!hasOpts(opts)) opts = u.pendingOpts[name] || {};
      u.pendingOpts[name] = opts;
      setPanelState(name, 'loading');
    }
    try {
      if (name === 'coach') {
        if (!(await initCoach(current))) return;
      } else {
        await ensureState(st);
        if (!current()) return; // vault changed / superseded while loading
        if (name === 'delivery') initDelivery(opts);
        else initSchedule();
      }
      if (!current()) return;
      if (!u.ready[name]) setPanelState(name, 'ready');
    } catch (e) {
      if (!current()) return;
      if (!u.ready[name]) return setPanelState(name, 'error', e);
      // Already initialized: keep the form usable and report the refresh failure in the panel.
      msg(panelMsg(name), t('error', { msg: errText(e) }), 'error', name === 'coach'
        ? { label: t('retry'), fn: () => initTab('coach', {}) }
        : { label: t('reload'), fn: () => reloadAll() });
    }
  }
  async function reloadAll() {
    await loadState(true).catch(() => {});
    initTab(S.tab, {});
  }

  // =====================================================================
  // DELIVERY
  // =====================================================================
  const emptySlot = () => ({ label: '', path: '', ext: 'pdf', maxBytes: DEFAULT_MAX, source: '' });
  const serDraft = (d) => JSON.stringify({ t: d.title, a: d.assignmentKey || '', s: d.slots });
  const delDirty = () => !!S.del.draft && (S.del.draft.isNew || serDraft(S.del.draft) !== S.del.snapshot);
  const deliveries = () => S.server?.deliveries || [];
  const savedDelivery = () => deliveries().find((x) => x.id === S.del.draft?.id);

  function newDraft(seed = {}) {
    S.del.draft = { id: null, isNew: true, title: seed.title || '', assignmentKey: seed.assignmentKey || '',
      slots: seed.slots || [emptySlot()] };
    S.del.snapshot = '';
    S.del.check = null; S.del.pack = null; S.del.pending = null; S.del.ticks.clear();
  }
  const draftFrom = (d) => ({ id: d.id, isNew: false, title: d.title || '', assignmentKey: d.assignmentKey || '',
    slots: (d.slots || []).map((s) => ({ label: s.label || '', path: s.path || '', ext: s.ext || '',
      maxBytes: s.maxBytes ?? DEFAULT_MAX, source: s.source || '' })) });
  function loadDraft(d) {
    // Re-loading the same delivery (tab switch, refresh) keeps the student's origin ticks.
    const same = S.del.draft && !S.del.draft.isNew && S.del.draft.id === d.id;
    S.del.draft = draftFrom(d);
    S.del.snapshot = serDraft(S.del.draft);
    S.del.check = null; S.del.pack = null; S.del.pending = null; S.del.packOutdated = false;
    if (!same) S.del.ticks.clear();
    lastDeliveryId = d.id;
  }
  // First delivery to show when nothing is open: the last selected one if it still exists.
  const preferredDelivery = () => deliveries().find((x) => x.id === lastDeliveryId) || deliveries()[0];

  // Server changed the saved delivery (e.g. export renamed an artifact) while the student had edits:
  // take the server's version as the new baseline and re-apply only the fields the student actually changed.
  function rebaseDraft(saved) {
    const ours = S.del.draft; const next = draftFrom(saved);
    const newSnapshot = serDraft(next);
    let base = null; try { base = JSON.parse(S.del.snapshot); } catch { /* no baseline */ }
    const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
    if (!base) {
      next.title = ours.title; next.assignmentKey = ours.assignmentKey; next.slots = ours.slots;
    } else {
      if (!same(ours.title, base.t)) next.title = ours.title;
      if (!same(ours.assignmentKey || '', base.a)) next.assignmentKey = ours.assignmentKey;
      const baseSlots = base.s || [];
      if (ours.slots.length === baseSlots.length && next.slots.length === baseSlots.length) {
        next.slots = next.slots.map((sv, i) => {
          const o = ours.slots[i]; const b = baseSlots[i]; const m = { ...sv };
          for (const k of ['label', 'path', 'ext', 'maxBytes', 'source']) if (!same(o[k], b[k])) m[k] = o[k];
          return m;
        });
      } else if (!same(ours.slots, baseSlots)) {
        next.slots = ours.slots; // rows added/removed by the student: keep their table as-is
      }
    }
    S.del.draft = next; S.del.snapshot = newSnapshot;
    const pd = S.del.pending;
    if (pd && next.slots[pd.index]?.source !== pd.to) S.del.pending = null;
  }
  // Re-render the editable form without stealing the caret from someone typing.
  function renderDraftFields() {
    if (!ui?.del || !S.del.draft) return;
    const D = ui.del; const ae = document.activeElement; let focus = null;
    if (ae && ae === D.title) focus = { el: () => D.title };
    else if (ae && D.assignWrap.contains(ae)) focus = { el: () => D.assignWrap.querySelector('select') };
    else {
      const i = (D.slotInputs || []).findIndex((inp) => Object.values(inp).includes(ae));
      if (i >= 0) { const k = Object.keys(D.slotInputs[i]).find((x) => D.slotInputs[i][x] === ae); focus = { el: () => D.slotInputs[i]?.[k] }; }
    }
    if (focus) { try { focus.s = ae.selectionStart; focus.e = ae.selectionEnd; } catch { /* not a text input */ } }
    if (D.title.value !== S.del.draft.title) D.title.value = S.del.draft.title;
    renderAssignSelect(); renderSlots(); renderCorrections(); renderPending();
    const el = focus?.el();
    if (el) {
      el.focus();
      if (focus.s != null) { try { el.setSelectionRange(focus.s, focus.e); } catch { /* number inputs */ } }
    }
  }
  function guardDiscard() {
    if (!delDirty()) return true;
    const d = S.del.draft;
    if (d.isNew && !d.title && d.slots.every((s) => !s.path && !s.label)) return true;
    return window.confirm(t('discard'));
  }

  function buildDelivery() {
    const D = (ui.del = {});
    const p = ui.bodies.delivery;
    D.select = h('select', { 'aria-label': t('delivery'), 'data-testid': 'lt-delivery-select', onchange: onPickDelivery });
    D.msg = h('div', { class: 'lt-msg', role: 'status', 'aria-live': 'polite', 'data-testid': 'lt-delivery-msg' });
    D.corr = h('section', { class: 'lt-card', 'aria-labelledby': id('corr-h') });
    D.title = h('input', { type: 'text', id: id('d-title'), 'data-testid': 'lt-delivery-title', autocomplete: 'off',
      oninput: (e) => { const d = S.del.draft; if (!d) return; d.title = e.target.value; delChanged(); } });
    D.assignWrap = h('span');
    D.slotsBody = h('tbody');
    D.pending = h('div', { class: 'lt-pending', role: 'status', hidden: true, 'data-testid': 'lt-source-pending' });
    D.hint = h('p', { class: 'lt-hint' });
    D.save = h('button', { type: 'submit', class: 'lt-primary', 'data-testid': 'lt-delivery-save' }, t('save'));
    D.check = btn(t('check'), 'lt-delivery-check', () => runCheck());
    D.pack = btn(t('pack'), 'lt-delivery-pack', () => runPack());
    D.results = h('div', { class: 'lt-results', 'data-testid': 'lt-delivery-results' });
    D.packOut = h('div', { class: 'lt-pack', 'data-testid': 'lt-pack-result', 'aria-live': 'polite' });

    const form = h('form', { class: 'lt-card', novalidate: true, onsubmit: (e) => { e.preventDefault(); saveDelivery(); } },
      h('div', { class: 'lt-row' }, field(t('delTitle'), D.title), D.assignWrap),
      h('table', { class: 'lt-table' },
        h('caption', null, t('slots')),
        h('thead', null, h('tr', null, [t('slotLabel'), t('slotPath'), t('slotExt'), t('slotMax'), t('slotSource'), '']
          .map((c) => h('th', { scope: 'col' }, c)))),
        D.slotsBody),
      h('div', { class: 'lt-row' }, btn(t('addSlot'), 'lt-slot-add', () => {
        if (!S.del.draft) return;
        S.del.draft.slots.push(emptySlot()); renderSlots(); delChanged();
        D.slotInputs.at(-1)?.label.focus();
      })),
      D.pending, D.hint,
      h('div', { class: 'lt-actions' }, D.save, D.check, D.pack));

    p.append(
      h('div', { class: 'lt-row lt-toolbar' }, D.select, btn(t('newDelivery'), 'lt-delivery-new', () => {
        if (!guardDiscard()) return renderDeliverySelect();
        newDraft(); renderDeliveryAll(); D.title.focus();
      })),
      D.msg, D.corr, form, D.results, D.packOut);
  }

  function initDelivery(opts) {
    const D = S.del;
    if (opts.report || opts.source) {
      D.suggest = { report: opts.report || '', draft: opts.source || '' };
      const m = deliveries().find((d) => (d.slots || []).some((s) =>
        (opts.report && (s.source === opts.report || s.path === opts.report)) || (opts.source && s.source === opts.source)));
      if (m && D.draft?.id === m.id) { /* already open; keep edits */ } else if (guardDiscard()) {
        if (m) loadDraft(m);
        else {
          const r = opts.report || opts.source;
          newDraft({ title: basename(r).replace(/\.md$/i, ''), slots: [{ label: basename(r).replace(/\.md$/i, ''),
            path: /\.md$/i.test(r) ? withExt(r, 'pdf') : '', ext: 'pdf', maxBytes: DEFAULT_MAX, source: opts.report || '' }] });
        }
      }
    } else if (opts.assignmentKey || opts.title) {
      const m = opts.assignmentKey && deliveries().find((d) => d.assignmentKey === opts.assignmentKey);
      if (m && D.draft?.id === m.id) { /* keep */ } else if (guardDiscard()) {
        if (m) loadDraft(m); else newDraft({ title: opts.title, assignmentKey: opts.assignmentKey });
      }
    } else if (!D.draft) {
      const pick = preferredDelivery();
      if (pick) loadDraft(pick); else newDraft();
    } else if (!D.draft.isNew && !savedDelivery()) {
      const pick = preferredDelivery();
      if (pick) loadDraft(pick); else newDraft();
    } else if (!delDirty() && savedDelivery()) {
      // Reopen: pick up server-side changes (e.g. export renamed artifact) when nothing is being edited.
      const keep = { check: D.check, pack: D.pack, packOutdated: D.packOutdated, suggest: D.suggest, checkStale: D.checkStale };
      loadDraft(savedDelivery()); Object.assign(D, keep);
    }
    msg(ui.del.msg, '');
    renderDeliveryAll();
    if (D.suggest) ui.del.corr.querySelector('[data-suggested] button[data-testid="lt-correction-use"]')?.focus();
  }

  function onPickDelivery() {
    const v = ui.del.select.value;
    if (v === '__new') return;
    if (!guardDiscard()) return renderDeliverySelect();
    const d = deliveries().find((x) => x.id === v);
    if (d) { loadDraft(d); renderDeliveryAll(); if (!S.del.draft.isNew) runCheck({ quiet: true }); }
  }

  function renderDeliveryAll() {
    renderDeliverySelect();
    if (!S.del.draft) { delChanged(); return; }
    ui.del.title.value = S.del.draft.title;
    renderAssignSelect();
    renderSlots(); renderCorrections(); renderPending(); renderCheck(); renderPack(); delChanged();
  }
  function renderDeliverySelect() {
    const opts = deliveries().map((d) => [d.id, d.title || t('untitled')]);
    if (S.del.draft?.isNew) opts.unshift(['__new', t('unsavedNew')]);
    const sel = ui.del.select;
    sel.replaceChildren(...opts.map(([v, l]) => h('option', { value: v }, l)));
    sel.value = S.del.draft?.isNew ? '__new' : (S.del.draft?.id || '');
  }
  function assignmentOptions(current) {
    const opts = [['', t('none')], ...S.assignments.map((a) => [a.key, a.title || a.key])];
    if (current && !S.assignments.some((a) => a.key === current)) opts.push([current, current]);
    return opts;
  }
  function renderAssignSelect() {
    if (!ui?.del || !S.del.draft) return;
    const el = select(assignmentOptions(S.del.draft.assignmentKey), S.del.draft.assignmentKey,
      { id: id('d-assign'), 'data-testid': 'lt-delivery-assignment',
        onchange: (e) => { if (!S.del.draft) return; S.del.draft.assignmentKey = e.target.value; delChanged(); } });
    ui.del.assignWrap.replaceChildren(field(t('assignment'), el));
  }

  function renderSlots() {
    const D = ui?.del; if (!D) return;
    D.slotInputs = [];
    if (!S.del.draft) { D.slotsBody.replaceChildren(); return; }
    const slots = S.del.draft.slots;
    D.slotsBody.replaceChildren(...slots.map((slot, i) => {
      const n = i + 1;
      const mk = (key, attrs, toModel, fromModel) => h('input', { ...attrs, 'aria-label': `${attrs.label} ${n}`, label: null,
        value: fromModel ? fromModel(slot[key]) : slot[key],
        oninput: (e) => { slot[key] = toModel ? toModel(e.target.value) : e.target.value; onSlotInput(i, key); delChanged(); } });
      const inp = {
        label: mk('label', { type: 'text', label: t('slotLabel'), 'data-testid': 'lt-slot-label' }),
        path: mk('path', { type: 'text', label: t('slotPath'), list: id('files'), 'data-testid': 'lt-slot-path', spellcheck: 'false' }),
        ext: mk('ext', { type: 'text', label: t('slotExt'), size: '5', 'data-testid': 'lt-slot-ext' }, (v) => v.trim().replace(/^\./, '')),
        max: mk('maxBytes', { type: 'number', label: t('slotMax'), min: '0.1', step: '0.1', 'data-testid': 'lt-slot-max' },
          (v) => (v === '' ? NaN : Math.round(parseFloat(v) * MB)), (b) => (Number.isFinite(b) ? +(b / MB).toFixed(2) : '')),
        source: mk('source', { type: 'text', label: t('slotSource'), list: id('md'), 'data-testid': 'lt-slot-source', spellcheck: 'false' }),
      };
      D.slotInputs.push(inp);
      return h('tr', { 'data-testid': 'lt-slot-row' },
        Object.values(inp).map((x) => h('td', null, x)),
        h('td', null, h('button', { type: 'button', class: 'lt-link', 'aria-label': `${t('remove')} ${n}`,
          'data-testid': 'lt-slot-remove', disabled: slots.length <= 1,
          onclick: () => {
            slots.splice(i, 1);
            if (S.del.pending?.index === i) S.del.pending = null;
            else if (S.del.pending?.index > i) S.del.pending.index--;
            renderSlots(); renderPending(); delChanged();
          } }, t('remove'))));
    }));
  }
  function onSlotInput(i, key) {
    const slot = S.del.draft?.slots[i]; if (!slot) return;
    if (key === 'path') {
      const m = /\.([a-z0-9]+)$/i.exec(slot.path);
      if (m && (!slot.ext || slot.ext === 'pdf') && m[1].toLowerCase() !== slot.ext) {
        slot.ext = m[1].toLowerCase();
        const inp = ui?.del.slotInputs?.[i]; if (inp) inp.ext.value = slot.ext;
      }
    }
    if (key === 'source' && S.del.pending?.index === i) { S.del.pending = null; renderPending(); }
  }

  function correctionsList() {
    const list = [...(S.server?.corrections || [])];
    const sg = S.del.suggest;
    if (sg && sg.draft && !list.some((c) => c.draft === sg.draft && c.report === sg.report)) list.unshift(sg);
    return list;
  }
  function renderCorrections() {
    const C = ui.del.corr; const d = S.del.draft; const list = correctionsList();
    C.replaceChildren(h('h3', { id: id('corr-h') }, t('corrections')));
    if (!d) return;
    if (!list.length) { C.append(h('p', { class: 'lt-hint' }, t('noCorrections'))); return; }
    const ul = h('ul', { class: 'lt-list' });
    for (const c of list) {
      const isSg = S.del.suggest && c.draft === S.del.suggest.draft && c.report === S.del.suggest.report;
      let pre = d.slots.findIndex((s) => s.source === c.report);
      if (pre < 0) pre = Math.max(0, d.slots.findIndex((s) => s.ext === 'pdf'));
      const used = d.slots.some((s) => s.source === c.draft);
      const target = select(d.slots.map((s, i) => [String(i), `${i + 1}. ${s.label || s.path || '—'}`]), String(pre),
        { 'aria-label': t('forSlot'), 'data-testid': 'lt-correction-slot' });
      ul.append(h('li', { 'data-suggested': isSg ? '' : null, class: isSg ? 'lt-suggest' : '' },
        isSg ? h('span', { class: 'lt-badge' }, t('suggested')) : null,
        h('code', null, c.report || '—'), ' → ', h('code', null, c.draft),
        h('span', { class: 'lt-row' },
          target,
          h('button', { type: 'button', 'data-testid': 'lt-correction-use', disabled: used,
            onclick: () => useDraft(+target.value, c.draft) }, used ? t('inUse') : t('useDraft')),
          h('button', { type: 'button', class: 'lt-link', onclick: () => host.openNote(c.draft) }, t('open')))));
    }
    C.append(ul);
  }
  function useDraft(i, draftPath) {
    const slot = S.del.draft?.slots[i]; if (!slot) return;
    const from = S.del.pending?.index === i ? S.del.pending.from : slot.source;
    slot.source = draftPath;
    const inp = ui.del.slotInputs?.[i]; if (inp) inp.source.value = draftPath;
    S.del.pending = from === draftPath ? null : { index: i, from, to: draftPath };
    renderPending(); renderCorrections(); delChanged();
    ui.del.save.focus();
  }
  function renderPending() {
    const P = ui.del.pending; const pd = S.del.pending;
    P.hidden = !pd || !S.del.draft; P.replaceChildren();
    if (P.hidden) return;
    const slot = S.del.draft.slots[pd.index];
    P.append(h('span', null, t('pendingSource', { label: slot?.label || pd.index + 1, from: pd.from || '—', to: pd.to })), ' ',
      h('button', { type: 'button', class: 'lt-link', 'data-testid': 'lt-source-undo', onclick: () => {
        // Re-resolve: the draft/rows may have been replaced since this hint was rendered.
        const cur = S.del.draft?.slots[pd.index];
        if (cur && S.del.pending === pd) {
          cur.source = pd.from;
          const inp = ui.del.slotInputs?.[pd.index]; if (inp) inp.source.value = pd.from || '';
        }
        S.del.pending = null; renderPending(); renderCorrections(); delChanged();
      } }, t('undo')));
  }

  function delChanged() {
    const D = ui?.del; if (!D) return;
    const dirty = delDirty(); const busy = S.del.busy; const d = S.del.draft;
    D.save.disabled = !d || busy || (!dirty && !d.isNew);
    D.check.disabled = !d || busy || dirty;
    D.pack.disabled = !d || busy || dirty;
    D.hint.textContent = !d ? '' : d.isNew ? t('newHint') : dirty ? t('dirtyHint') : '';
    D.hint.hidden = !D.hint.textContent;
    syncBusy('delivery');
  }

  function validateDraft(d) {
    const errs = [];
    if (!d.title.trim()) errs.push(t('v_title'));
    if (!d.slots.length) errs.push(t('v_slots'));
    const seen = new Set();
    d.slots.forEach((s, i) => {
      const n = i + 1;
      if (!s.label.trim()) errs.push(t('v_label', { n }));
      if (!isRelPath(s.path.trim())) errs.push(t('v_path', { n }));
      if (!/^[a-z0-9]+$/i.test(s.ext)) errs.push(t('v_ext', { n }));
      else if (s.path && !s.path.toLowerCase().endsWith('.' + s.ext.toLowerCase())) errs.push(t('v_pathExt', { n, ext: s.ext }));
      if (!(s.maxBytes > 0)) errs.push(t('v_max', { n }));
      if (s.source && (!isRelPath(s.source) || !/\.md$/i.test(s.source))) errs.push(t('v_source', { n }));
      if (seen.has(s.path)) errs.push(t('v_dup', { n }));
      seen.add(s.path);
    });
    return errs;
  }

  async function saveDelivery() {
    const d = S.del.draft; if (!d || S.del.busy || !S.server) return;
    const errs = validateDraft(d);
    if (errs.length) return msg(ui.del.msg, errs.join(' '), 'error');
    const prior = new Set(deliveries().map((x) => x.id));
    const sv = savedDelivery();
    const body = {
      ...(d.isNew ? {} : { id: d.id }),
      revision: sv?.revision ?? S.server.revision,
      title: d.title.trim(),
      ...(d.assignmentKey ? { assignmentKey: d.assignmentKey } : {}),
      slots: d.slots.map((s) => ({ label: s.label.trim(), path: s.path.trim(), ext: s.ext.toLowerCase(), maxBytes: s.maxBytes,
        ...(s.source ? { source: s.source.trim() } : {}) })),
    };
    const hadPending = !!S.del.pending;
    const st = S;
    S.del.busy = true; delChanged();
    try {
      const server = await call('POST', 'delivery-save', body);
      if (!alive(st)) return;
      if (server && typeof server === 'object') S.server = server;
      else await loadState(true).catch(() => {});
      if (!alive(st) || !ui) return;
      const saved = d.isNew
        ? deliveries().find((x) => !prior.has(x.id)) || deliveries().find((x) => x.title === body.title)
        : deliveries().find((x) => x.id === d.id);
      if (saved) loadDraft(saved);
      if (hadPending) S.del.suggest = null;
      renderDeliveryAll();
      msg(ui.del.msg, hadPending ? t('sourceSaved') : t('saved'), 'ok');
      S.del.busy = false;
      if (saved) await runCheck({ quiet: true });
    } catch (e) {
      if (!alive(st)) return;
      msg(ui.del.msg, t('error', { msg: errText(e) }), 'error', { label: t('reload'), fn: () => reloadAll() });
    } finally { st.del.busy = false; if (alive(st) && ui) delChanged(); }
  }

  async function runCheck({ quiet = false } = {}) {
    const st = S; const d = st.del.draft;
    if (!d || d.isNew || st.del.busy) return null;
    st.del.busy = true; delChanged();
    if (!quiet) msg(ui.del.msg, t('checking'));
    // A result is stale if the vault was reset or the student switched to another delivery meanwhile.
    const stale = () => !alive(st) || !ui || st.del.draft?.id !== d.id;
    try {
      const res = await call('POST', 'delivery-check', { id: d.id });
      if (stale()) return null;
      st.del.check = res;
      st.del.checkStale = false;
      if (!quiet) msg(ui.del.msg, '');
      renderCheck();
      return res;
    } catch (e) {
      if (stale()) return null;
      msg(ui.del.msg, t('error', { msg: errText(e) }), 'error');
      return null;
    } finally {
      st.del.busy = false;
      if (alive(st) && ui) {
        delChanged();
        // The student picked another saved delivery while this check ran: check that one instead.
        const cur = st.del.draft;
        if (cur && !cur.isNew && cur.id !== d.id) scheduleRecheck(0);
      }
    }
  }

  async function itemAction(route, index, extra, okText, { generates = false } = {}) {
    const st = S; const c = st.del.check; const d = st.del.draft;
    if (!c || !d || st.del.busy) return;
    st.del.busy = true; delChanged();
    const stale = () => !alive(st) || !ui || st.del.draft?.id !== d.id;
    try {
      const res = await call('POST', route, { id: d.id, index, token: c.token, ...extra });
      if (stale()) return;
      st.del.check = res; st.del.checkStale = false;
      // Server may have renamed artifacts / recorded provenance. Decide BEFORE the refresh whether the form
      // is clean; anything typed while the refresh is in flight counts as a real edit and is preserved.
      const cleanBefore = !delDirty();
      const serBefore = serDraft(st.del.draft);
      try {
        await loadState(true);
        if (stale()) return;
        const sv = savedDelivery();
        if (sv) {
          const keep = { check: st.del.check, pack: st.del.pack, suggest: st.del.suggest };
          if (cleanBefore && serDraft(st.del.draft) === serBefore) {
            loadDraft(sv); // fresh baseline: updated slots are not dirty
          } else {
            rebaseDraft(sv); // keep the student's actual edits on top of the server's update
          }
          Object.assign(st.del, keep);
          renderDraftFields();
        }
      } catch { /* state refresh is best-effort */ }
      if (stale()) return;
      st.del.packOutdated = !!st.del.pack;
      renderDeliverySelect(); renderCheck(); renderPack();
      msg(ui.del.msg, okText || '', 'ok');
      if (generates) refreshAfterGenerate(st);
    } catch (e) {
      if (stale()) return;
      msg(ui.del.msg, t('error', { msg: errText(e) }), 'error', { label: t('check'), fn: () => runCheck() });
    } finally { st.del.busy = false; if (alive(st) && ui) delChanged(); }
  }

  // New files were written into the vault: let the host re-sync, then refresh our file and assignment lists.
  function refreshAfterGenerate(st) {
    Promise.resolve()
      .then(() => host.sync?.())
      .catch(() => { /* sync is best-effort; the generated files exist regardless */ })
      .then(() => {
        if (!alive(st) || !ui) return;
        loadFiles();
        loadAssignments();
      });
  }

  // Exporting a PDF from Markdown is offered for any problem status where re-exporting can help,
  // but only for PDF output slots whose Markdown source actually exists.
  const EXPORTABLE = ['stale', 'missing', 'unknown', 'invalid'];
  function canExportPdf(it) {
    if (!EXPORTABLE.includes(it.status)) return false;
    if (!it.source || !/\.md$/i.test(it.source)) return false;
    if (it.sourceExists === false) return false;
    if (S.files.length && !S.files.includes(it.source)) return false;
    const slot = savedDelivery()?.slots?.[it.index];
    const ext = String(it.ext || slot?.ext || '').toLowerCase().replace(/^\./, '');
    return ext ? ext === 'pdf' : /\.pdf$/i.test(it.path || '');
  }

  function renderCheck() {
    const R = ui.del.results; const c = S.del.check;
    const hadFocus = R.contains(document.activeElement) ? document.activeElement.dataset.testid : null;
    R.replaceChildren();
    if (!c || typeof c !== 'object') return;
    const items = Array.isArray(c.items) ? c.items.filter((i) => i && typeof i === 'object') : [];
    const bad = items.filter((i) => i.status !== 'ready').length;
    R.append(h('p', { class: c.ok ? 'lt-ok' : 'lt-warn', 'data-testid': 'lt-check-summary', role: 'status' },
      c.ok ? t('allReady') : t('issues', { n: bad || 1 })));
    if (S.del.checkStale) R.append(h('p', { class: 'lt-hint' }, t('filesChanged')));
    const ul = h('ul', { class: 'lt-items' });
    for (const it of items) {
      const st = STATUSES.includes(it.status) ? it.status : 'invalid';
      const acts = h('div', { class: 'lt-row' });
      if (st === 'correction') {
        if (it.draft) acts.append(h('span', { class: 'lt-hint' }, t('correctedDraft', { path: it.draft })));
        acts.append(
          btn(t('adopt'), 'lt-item-adopt', () => itemAction('delivery-review', it.index, { decision: 'adopt' }), 'lt-primary'),
          btn(t('keep'), 'lt-item-keep', () => itemAction('delivery-review', it.index, { decision: 'keep' })));
      } else if (st === 'unknown') {
        const key = it.path;
        const go = btn(t('confirmBtn'), 'lt-item-confirm', () => itemAction('delivery-confirm', it.index, {}));
        go.disabled = !S.del.ticks.has(key);
        const cb = h('input', { type: 'checkbox', id: id('tick-' + it.index), 'data-testid': 'lt-item-confirm-tick',
          checked: S.del.ticks.has(key), onchange: (e) => {
            if (e.target.checked) S.del.ticks.add(key); else S.del.ticks.delete(key);
            go.disabled = !e.target.checked;
          } });
        acts.append(h('label', { class: 'lt-check', for: cb.id }, cb, t('confirmTick')), go);
      }
      if (canExportPdf(it)) {
        acts.append(btn(t('exportPdf'), 'lt-item-export',
          () => itemAction('delivery-export', it.index, {}, t('exported'), { generates: true }), st === 'unknown' ? '' : 'lt-primary'));
      }
      if (it.path && st !== 'missing') acts.append(h('button', { type: 'button', class: 'lt-link', onclick: () => host.openNote(it.path) }, t('open')));
      ul.append(h('li', { 'data-status': st, 'data-testid': 'lt-check-item' },
        h('div', { class: 'lt-row' }, h('span', { class: `lt-badge lt-st-${st}` }, t('status_' + st)),
          h('strong', null, it.label || ''), h('code', null, it.path || '')),
        it.message ? h('p', { class: 'lt-hint' }, it.message) : null,
        it.source ? h('p', { class: 'lt-hint' }, `${t('source')}: `, h('code', null, it.source)) : null,
        acts.childNodes.length ? acts : null));
    }
    R.append(ul);
    if (hadFocus) R.querySelector(`[data-testid="${hadFocus}"]`)?.focus();
  }

  async function runPack() {
    const st = S; const d = st.del.draft; if (!d || st.del.busy || delDirty()) return;
    msg(ui.del.msg, t('packing'));
    const c = await runCheck({ quiet: true });
    const stale = () => !alive(st) || !ui || st.del.draft?.id !== d.id;
    if (!c || stale()) return;
    if (!c.ok) return msg(ui.del.msg, t('packNotReady'), 'error');
    if (delDirty()) return delChanged(); // student started editing during the recheck
    st.del.busy = true; delChanged();
    try {
      const res = await call('POST', 'delivery-pack', { id: d.id, token: c.token });
      if (stale()) return;
      st.del.pack = { paths: Array.isArray(res?.paths) ? res.paths : [], folder: res?.folder || '', assignmentKey: savedDelivery()?.assignmentKey || '' };
      st.del.packOutdated = false;
      msg(ui.del.msg, t('packed', { folder: st.del.pack.folder }), 'ok');
      renderPack();
      refreshAfterGenerate(st);
    } catch (e) {
      if (stale()) return;
      msg(ui.del.msg, t('error', { msg: errText(e) }), 'error');
    } finally { st.del.busy = false; if (alive(st) && ui) delChanged(); }
  }

  // Hand the prepared package to the host's real submission review. Our modal is closed first: a modal
  // <dialog> makes the rest of the page inert, so the host's review would otherwise be hidden/unusable.
  async function submitPack() {
    const st = S; const pk = st.del.pack;
    if (!pk || !pk.assignmentKey || st.del.packOutdated || st.del.submitting) return;
    st.del.submitting = true; renderPack(); syncBusy('delivery');
    msg(ui.del.msg, '');
    if (ui.dialog.open) ui.dialog.close();
    try {
      const r = await host.submitPrepared(pk.assignmentKey, [...pk.paths]);
      if (r === false) throw new Error(t('submitRejected'));
      if (alive(st) && ui) msg(ui.del.msg, t('submitOpened'), 'ok');
    } catch (e) {
      if (!alive(st) || !ui) return;
      // Bring the tools back so the student sees why, with the package intact and a retry.
      if (!ui.dialog.open) ui.dialog.showModal();
      showTab('delivery');
      msg(ui.del.msg, t('submitFailed', { msg: errText(e) }), 'error', { label: t('retry'), fn: () => submitPack() });
      ui.del.msg.querySelector('button')?.focus();
    } finally {
      st.del.submitting = false;
      if (alive(st) && ui) { renderPack(); syncBusy('delivery'); }
    }
  }
  function renderPack() {
    const P = ui.del.packOut; const pk = S.del.pack;
    P.replaceChildren();
    if (!pk) return;
    const sub = btn(t('submit'), 'lt-delivery-submit', () => submitPack(), 'lt-primary');
    sub.disabled = !pk.assignmentKey || S.del.packOutdated || S.del.submitting;
    P.append(h('div', { class: 'lt-card' },
      h('p', null, t('packed', { folder: pk.folder })),
      h('ul', { class: 'lt-list' }, pk.paths.map((p) => h('li', null, h('code', null, p)))),
      S.del.packOutdated ? h('p', { class: 'lt-warn' }, t('packOutdated')) : null,
      !pk.assignmentKey ? h('p', { class: 'lt-hint' }, t('submitNeedsKey')) : null,
      sub));
  }

  function deliveryFilesChanged(paths) {
    const d = S.del.draft;
    if (!d || d.isNew || !S.del.check) return;
    const rel = new Set();
    for (const s of d.slots) { rel.add(s.path); if (s.source) rel.add(s.source); }
    for (const it of (Array.isArray(S.del.check.items) ? S.del.check.items : [])) { if (!it) continue; rel.add(it.path); if (it.source) rel.add(it.source); if (it.draft) rel.add(it.draft); }
    const hit = !paths?.length || paths.some((p) => rel.has(p) || (S.del.pack?.folder && p.startsWith(S.del.pack.folder)));
    if (!hit) return;
    if (S.del.pack) { S.del.packOutdated = true; if (ui) renderPack(); }
    S.del.checkStale = true;
    scheduleRecheck(700);
  }
  function scheduleRecheck(ms) {
    clearTimeout(S.del.timer);
    S.del.timer = setTimeout(() => {
      if (!ui || !ui.dialog.open) return; // recheck on next open instead
      // Don't yank controls out from under the user mid-interaction.
      if (!ui.ready.delivery || ui.del.results.contains(document.activeElement) || S.del.busy) return scheduleRecheck(1500);
      runCheck({ quiet: true });
    }, ms);
  }

  // =====================================================================
  // SCHEDULE
  // =====================================================================
  const serSch = (m) => JSON.stringify({
    tasks: m.tasks.map((x) => ({ id: x.id, title: x.title, minutes: x.minutes, due: x.due ?? null,
      ...(x.assignmentKey ? { assignmentKey: x.assignmentKey } : {}) })),
    windows: m.windows.map((w) => ({ start: w.start, end: w.end })),
    locks: m.locks.map((l) => ({ start: l.start, end: l.end, title: l.title })),
  });
  function modelFromPlan(plan) {
    plan = plan || {};
    const m = {
      tasks: (plan.tasks || []).map((x) => ({ id: x.id || uuid(), title: x.title || '', minutes: x.minutes ?? 60,
        due: x.due ?? null, assignmentKey: x.assignmentKey || '' })),
      windows: (plan.windows || []).map((w) => ({ start: w.start, end: w.end })),
      locks: (plan.locks || []).map((l) => ({ start: l.start, end: l.end, title: l.title || '' })),
    };
    S.sch.model = m; S.sch.savedSer = serSch(m); S.sch.planRev = plan.revision ?? null;
    S.sch.preview = null; S.sch.previewSer = null;
    if (plan.blocks?.length || plan.shortages?.length || (plan.shortfall != null && plan.tasks?.length)) {
      // Show the saved result (blocks and any shortage it was saved with) so a reopened plan is complete.
      S.sch.preview = savedPreview(plan);
    }
  }
  const savedPreview = (plan, fallback = {}) => ({
    ...fallback, token: null, saved: true,
    tasks: plan.tasks ?? fallback.tasks, locks: plan.locks ?? fallback.locks,
    blocks: plan.blocks ?? fallback.blocks ?? [],
    shortages: Array.isArray(plan.shortages) ? plan.shortages : (fallback.shortages ?? []),
    shortfall: plan.shortfall ?? fallback.shortfall ?? null,
    movedMinutes: plan.movedMinutes ?? fallback.movedMinutes ?? null,
  });
  const nextHour = () => { const d = new Date(); d.setMinutes(0, 0, 0); return d.getTime() + 3600000; };

  function buildSchedule() {
    const C = (ui.sch = {});
    const p = ui.bodies.schedule;
    C.msg = h('div', { class: 'lt-msg', role: 'status', 'aria-live': 'polite', 'data-testid': 'lt-sched-msg' });
    C.assign = h('section', { class: 'lt-card', 'aria-labelledby': id('as-h'), 'data-testid': 'lt-sched-assignments' });
    C.tasksBody = h('tbody'); C.winBody = h('tbody'); C.lockBody = h('tbody');
    C.preview = btn(t('preview'), 'lt-sched-preview', () => runPreview(), 'lt-primary');
    C.save = btn(t('saveSchedule'), 'lt-sched-save', () => saveSchedule());
    C.hint = h('p', { class: 'lt-hint', 'data-testid': 'lt-sched-hint' });
    C.result = h('div', { class: 'lt-results', 'data-testid': 'lt-sched-result', 'aria-live': 'polite' });
    const table = (cap, cols, body) => h('table', { class: 'lt-table' }, h('caption', null, cap),
      h('thead', null, h('tr', null, [...cols, ''].map((c) => h('th', { scope: 'col' }, c)))), body);
    p.append(C.msg, C.assign,
      h('div', { class: 'lt-card' },
        table(t('tasks'), [t('task'), t('minutes'), t('due'), t('assignment')], C.tasksBody),
        btn(t('addTask'), 'lt-sched-add-task', () => {
          if (!S.sch.model) return;
          S.sch.model.tasks.push({ id: uuid(), title: '', minutes: 60, due: null, assignmentKey: '' });
          renderTasks(); schChanged(); C.tasksBody.lastElementChild?.querySelector('input')?.focus();
        }),
        table(t('windows'), [t('start'), t('end')], C.winBody),
        btn(t('addWindow'), 'lt-sched-add-window', () => {
          if (!S.sch.model) return;
          const last = S.sch.model.windows.at(-1); const s = last ? last.end + DAY_MS - (last.end - last.start) : nextHour();
          S.sch.model.windows.push({ start: s, end: s + 3600000 });
          renderWindows(); schChanged(); C.winBody.lastElementChild?.querySelector('input')?.focus();
        }),
        table(t('locks'), [t('task'), t('start'), t('end')], C.lockBody),
        btn(t('addLock'), 'lt-sched-add-lock', () => {
          if (!S.sch.model) return;
          const s = nextHour(); S.sch.model.locks.push({ title: '', start: s, end: s + 5400000 });
          renderLocks(); schChanged(); C.lockBody.lastElementChild?.querySelector('input')?.focus();
        }),
        C.hint,
        h('div', { class: 'lt-actions' }, C.preview, C.save)),
      C.result);
  }

  function initSchedule() {
    const plan = S.server?.plan || {};
    if (!S.sch.model) modelFromPlan(plan);
    else if ((plan.revision ?? null) !== S.sch.planRev) {
      if (serSch(S.sch.model) === S.sch.savedSer) modelFromPlan(plan);
      else msg(ui.sch.msg, t('planChanged'), 'warn', { label: t('loadSaved'), fn: () => { modelFromPlan(S.server?.plan); renderScheduleAll(); msg(ui.sch.msg, ''); } });
    }
    renderScheduleAll();
    loadAssignments();
  }
  function renderScheduleAll() { renderTasks(); renderWindows(); renderLocks(); renderAssignPanel(); renderPreview(); schChanged(); }

  function dtInput(label, value, onval, testid) {
    return h('input', { type: 'datetime-local', step: '60', value: toLocalInput(value), 'aria-label': label, 'data-testid': testid,
      oninput: (e) => { onval(fromLocalInput(e.target.value)); schChanged(); } });
  }
  function rmBtn(n, fn) {
    return h('button', { type: 'button', class: 'lt-link', 'aria-label': `${t('remove')} ${n}`, onclick: fn }, t('remove'));
  }
  function renderTasks() {
    const m = S.sch.model; if (!m || !ui) return;
    ui.sch.tasksBody.replaceChildren(...m.tasks.map((task, i) => {
      const n = i + 1;
      const title = h('input', { type: 'text', value: task.title, 'aria-label': `${t('task')} ${n}`, 'data-testid': 'lt-task-title',
        oninput: (e) => { task.title = e.target.value; schChanged(); } });
      const due = dtInput(`${t('due')} ${n}`, task.due, (v) => { task.due = v; }, 'lt-task-due');
      const as = select(assignmentOptions(task.assignmentKey), task.assignmentKey, {
        'aria-label': `${t('assignment')} ${n}`, 'data-testid': 'lt-task-assignment',
        onchange: (e) => {
          task.assignmentKey = e.target.value;
          const a = S.assignments.find((x) => x.key === task.assignmentKey);
          if (a) {
            if (!task.title) { task.title = a.title || ''; title.value = task.title; }
            if (task.due == null && a.due != null) { task.due = a.due; due.value = toLocalInput(a.due); }
          }
          schChanged(); renderAssignPanel();
        } });
      return h('tr', { 'data-testid': 'lt-task-row' },
        h('td', null, title),
        h('td', null, h('input', { type: 'number', min: '1', step: '1', value: task.minutes, 'aria-label': `${t('minutes')} ${n}`,
          'data-testid': 'lt-task-minutes', oninput: (e) => { task.minutes = e.target.value === '' ? NaN : Number(e.target.value); schChanged(); } })),
        h('td', null, due), h('td', null, as),
        h('td', null, rmBtn(n, () => { m.tasks.splice(i, 1); renderTasks(); renderAssignPanel(); schChanged(); })));
    }));
  }
  function renderWindows() {
    const m = S.sch.model; if (!m || !ui) return;
    ui.sch.winBody.replaceChildren(...m.windows.map((w, i) => h('tr', { 'data-testid': 'lt-window-row' },
      h('td', null, dtInput(`${t('start')} ${i + 1}`, w.start, (v) => { w.start = v; }, 'lt-window-start')),
      h('td', null, dtInput(`${t('end')} ${i + 1}`, w.end, (v) => { w.end = v; }, 'lt-window-end')),
      h('td', null, rmBtn(i + 1, () => { m.windows.splice(i, 1); renderWindows(); schChanged(); })))));
  }
  function renderLocks() {
    const m = S.sch.model; if (!m || !ui) return;
    ui.sch.lockBody.replaceChildren(...m.locks.map((l, i) => h('tr', { 'data-testid': 'lt-lock-row' },
      h('td', null, h('input', { type: 'text', value: l.title, 'aria-label': `${t('locked')} ${i + 1}`, 'data-testid': 'lt-lock-title',
        oninput: (e) => { l.title = e.target.value; schChanged(); } })),
      h('td', null, dtInput(`${t('start')} ${i + 1}`, l.start, (v) => { l.start = v; }, 'lt-lock-start')),
      h('td', null, dtInput(`${t('end')} ${i + 1}`, l.end, (v) => { l.end = v; }, 'lt-lock-end')),
      h('td', null, rmBtn(i + 1, () => { m.locks.splice(i, 1); renderLocks(); schChanged(); })))));
  }

  function schChanged() {
    const C = ui?.sch; if (!C) return;
    const m = S.sch.model;
    if (!m) { C.save.disabled = true; C.preview.disabled = true; syncBusy('schedule'); return; }
    const cur = serSch(m);
    const stale = !S.sch.preview || S.sch.preview.saved || cur !== S.sch.previewSer;
    C.save.disabled = S.sch.busy || stale;
    C.preview.disabled = S.sch.busy;
    C.hint.textContent = S.sch.preview && !S.sch.preview.saved && stale ? t('previewStale')
      : stale && cur !== S.sch.savedSer ? t('previewFirst') : '';
    C.result.classList.toggle('lt-stale', !!S.sch.preview && !S.sch.preview.saved && stale);
    syncBusy('schedule');
  }

  function validateSch(m) {
    const errs = [];
    if (!m.tasks.length) errs.push(t('v_tasks'));
    m.tasks.forEach((x, i) => { if (!x.title.trim() || !isInt(x.minutes) || x.minutes < 1) errs.push(t('v_task', { n: i + 1 })); });
    m.windows.forEach((w, i) => { if (w.start == null || w.end == null || w.end <= w.start) errs.push(t('v_window', { n: i + 1 })); });
    m.locks.forEach((l, i) => { if (!l.title.trim() || l.start == null || l.end == null || l.end <= l.start) errs.push(t('v_lock', { n: i + 1 })); });
    return errs;
  }
  const schBody = () => ({ ...JSON.parse(serSch(S.sch.model)), revision: S.server?.plan?.revision ?? S.sch.planRev ?? null });

  async function runPreview() {
    if (S.sch.busy || !S.sch.model) return;
    const errs = validateSch(S.sch.model);
    if (errs.length) return msg(ui.sch.msg, errs.join(' '), 'error');
    const ser = serSch(S.sch.model);
    const st = S;
    S.sch.busy = true; schChanged(); msg(ui.sch.msg, t('previewing'));
    try {
      const pv = await call('POST', 'schedule-preview', schBody());
      if (!alive(st) || !ui) return;
      S.sch.preview = pv;
      S.sch.previewSer = ser;
      msg(ui.sch.msg, '');
      renderPreview();
    } catch (e) {
      if (!alive(st) || !ui) return;
      msg(ui.sch.msg, t('error', { msg: errText(e) }), 'error');
    } finally { st.sch.busy = false; if (alive(st) && ui) schChanged(); }
  }
  async function saveSchedule() {
    const pv = S.sch.preview;
    if (S.sch.busy || !S.sch.model || !pv?.token || serSch(S.sch.model) !== S.sch.previewSer) return;
    const st = S;
    S.sch.busy = true; schChanged();
    try {
      const plan = await call('POST', 'schedule-save', { ...schBody(), token: pv.token });
      if (!alive(st) || !ui) return;
      if (S.server) S.server.plan = plan;
      S.sch.savedSer = S.sch.previewSer; S.sch.planRev = plan?.revision ?? null;
      S.sch.preview = savedPreview(plan || {}, pv);
      renderPreview();
      msg(ui.sch.msg, t('planSaved'), 'ok');
    } catch (e) {
      if (!alive(st) || !ui) return;
      msg(ui.sch.msg, t('error', { msg: errText(e) }), 'error', { label: t('reload'), fn: () => reloadAll() });
    } finally { st.sch.busy = false; if (alive(st) && ui) schChanged(); }
  }

  function renderPreview() {
    const R = ui.sch.result; const r = S.sch.preview; const m = S.sch.model;
    R.replaceChildren();
    if (!r || !m) return;
    const titles = new Map();
    for (const x of [...(r.tasks || []), ...m.tasks]) if (x?.id && !titles.has(x.id)) titles.set(x.id, x.title);
    const card = h('div', { class: 'lt-card' });
    if (r.shortfall != null) {
      card.append(r.shortfall > 0
        ? h('p', { class: 'lt-warn', 'data-testid': 'lt-sched-shortfall' }, t('shortfall', { n: r.shortfall }))
        : h('p', { class: 'lt-ok', 'data-testid': 'lt-sched-shortfall' }, t('fits')));
    }
    if (r.movedMinutes) card.append(h('p', { class: 'lt-hint', 'data-testid': 'lt-sched-moved' }, t('moved', { n: r.movedMinutes })));
    if (r.shortages?.length) {
      card.append(h('p', null, t('alternatives')));
      const ul = h('ul', { class: 'lt-list', 'data-testid': 'lt-sched-shortages' });
      for (const s of r.shortages.filter(Boolean)) {
        const task = m.tasks.find((x) => x.id === s.taskId);
        const row = h('li', null, h('strong', null, t('missingFor', { title: titles.get(s.taskId) || s.taskId, n: s.minutes })));
        const acts = h('div', { class: 'lt-row' });
        const wi = pickWindow(task?.due);
        if (wi >= 0) {
          acts.append(btn(t('extendWindow', { n: s.minutes, end: fmt(m.windows[wi].end) }), 'lt-sched-alt-window', () => {
            m.windows[wi].end += s.minutes * MIN_MS; renderWindows(); schChanged(); msg(ui.sch.msg, t('edited'));
          }));
        }
        if (task && task.due != null) {
          acts.append(btn(t('extendDue'), 'lt-sched-alt-due', () => {
            task.due += DAY_MS; renderTasks(); schChanged(); msg(ui.sch.msg, t('edited'));
          }));
        }
        row.append(acts); ul.append(row);
      }
      card.append(ul);
    }
    const entries = [
      ...(r.blocks || []).filter(Boolean).map((b) => ({ start: b.start, end: b.end, title: titles.get(b.taskId) || b.taskId, lock: false })),
      ...(r.locks || m.locks).filter(Boolean).map((l) => ({ start: l.start, end: l.end, title: l.title, lock: true })),
    ].filter((e) => Number.isFinite(e.start) && Number.isFinite(e.end)).sort((a, b) => a.start - b.start);
    let day = null; let list = null;
    for (const e of entries) {
      const k = toLocalInput(e.start).slice(0, 10);
      if (k !== day) { day = k; card.append(h('h4', null, fmtDay(e.start))); list = h('ul', { class: 'lt-timeline' }); card.append(list); }
      list.append(h('li', { class: e.lock ? 'lt-lock' : '', 'data-testid': e.lock ? 'lt-sched-lock' : 'lt-sched-block' },
        h('time', { datetime: new Date(e.start).toISOString() }, `${fmtTime(e.start)}–${fmtTime(e.end)}`), ' ',
        e.lock ? h('span', { class: 'lt-badge' }, t('locked')) : null, ' ', e.title,
        ` (${Math.round((e.end - e.start) / MIN_MS)} ${t('minutes')})`));
    }
    R.append(card);
  }
  function pickWindow(due) {
    const ws = S.sch.model.windows; let best = -1;
    ws.forEach((w, i) => {
      if (w.end == null) return;
      if (due != null && w.end > due) return;
      if (best < 0 || w.end > ws[best].end) best = i;
    });
    if (best < 0 && ws.length) best = ws.reduce((b, w, i) => (w.end > ws[b].end ? i : b), 0);
    return best;
  }

  function deadlineChanges() {
    const m = S.sch.model; const out = [];
    for (const task of m.tasks) {
      if (!task.assignmentKey) continue;
      const a = S.assignments.find((x) => x.key === task.assignmentKey);
      if (a && a.due != null && a.due !== task.due) out.push({ task, a });
    }
    return out;
  }
  function renderAssignPanel() {
    const P = ui.sch.assign; const m = S.sch.model; if (!m) return;
    P.replaceChildren(h('h3', { id: id('as-h') }, t('assignDeadlines')));
    const synced = S.assignments.reduce((mx, a) => Math.max(mx, a.syncedAt || 0), 0) || null;
    if (synced && S.sch.lastSyncSeen != null && synced > S.sch.lastSyncSeen) S.sch.syncNewer = true;
    const syncBtn = btn(t('sync'), 'lt-sched-sync', async () => {
      syncBtn.disabled = true; syncBtn.textContent = t('syncing');
      const st = S;
      try { await host.sync(); if (alive(st)) await loadAssignments(); } catch (e) { if (alive(st) && ui) msg(ui.sch.msg, t('error', { msg: errText(e) }), 'error'); }
      finally { syncBtn.disabled = false; syncBtn.textContent = t('sync'); }
    });
    P.append(h('div', { class: 'lt-row' },
      h('span', { class: 'lt-hint', 'data-testid': 'lt-sched-synced' }, synced ? t('syncedAt', { time: fmt(synced) }) : t('neverSynced')),
      syncBtn));
    if (S.sch.syncNewer) P.append(h('p', { class: 'lt-warn' }, t('newSinceOpen')));
    const ch = deadlineChanges();
    if (ch.length) {
      P.append(h('ul', { class: 'lt-list' }, ch.map(({ task, a }) =>
        h('li', null, t('dueChange', { title: task.title || a.title, from: fmt(task.due), to: fmt(a.due) })))));
      P.append(btn(t('applyDeadlines', { n: ch.length }), 'lt-sched-apply-deadlines', () => {
        for (const { task, a } of ch) { task.due = a.due; if (!task.title) task.title = a.title || ''; }
        renderTasks(); renderAssignPanel(); schChanged();
        msg(ui.sch.msg, t('applied', { n: ch.length }), 'ok');
      }, 'lt-primary'));
    } else if (S.assignmentsLoaded) P.append(h('p', { class: 'lt-hint' }, t('noChanges')));
    const used = new Set(m.tasks.map((x) => x.assignmentKey).filter(Boolean));
    const extra = S.assignments.filter((a) => !used.has(a.key) && a.due != null);
    if (extra.length) {
      P.append(h('ul', { class: 'lt-list' }, extra.map((a) => h('li', null,
        `${a.title || a.key} — ${fmt(a.due)} `,
        btn(t('addAsTask'), 'lt-sched-add-assignment', () => {
          m.tasks.push({ id: uuid(), title: a.title || a.key, minutes: 60, due: a.due, assignmentKey: a.key });
          renderTasks(); renderAssignPanel(); schChanged();
        }, 'lt-link')))));
    }
    if (synced) S.sch.pendingSeen = synced;
  }

  // =====================================================================
  // COACH
  // =====================================================================
  const defaultCoachForm = () => ({ candidate: '', reference: '', mode: 'reference', seed: (Math.random() * 2 ** 32) >>> 0,
    cases: 20, min: -100, max: 100, length: 8, tolerance: 0 });

  function buildCoach() {
    const K = (ui.coach = {});
    const p = ui.bodies.coach;
    if (!S.coach.form) S.coach.form = defaultCoachForm();
    K.proj = h('p', { class: 'lt-hint', 'data-testid': 'lt-coach-project' });
    K.msg = h('div', { class: 'lt-msg', role: 'status', 'aria-live': 'polite', 'data-testid': 'lt-coach-msg' });
    K.candWrap = h('div'); K.refWrap = h('div');
    K.explain = h('p', { class: 'lt-hint', id: id('c-explain') });
    const f = S.coach.form;
    const num = (key, label, attrs, tid) => {
      const el = h('input', { type: 'number', id: id('c-' + key), value: f[key], 'data-testid': tid, ...attrs,
        oninput: (e) => { f[key] = e.target.value === '' ? NaN : Number(e.target.value); } });
      K[key] = el; return field(label, el);
    };
    const modeSet = h('fieldset', { class: 'lt-field' }, h('legend', null, t('mode')),
      ['reference', 'sort'].map((mode) => h('label', { class: 'lt-check' },
        h('input', { type: 'radio', name: id('mode'), value: mode, checked: f.mode === mode, 'data-testid': 'lt-coach-mode-' + mode,
          onchange: () => { f.mode = mode; renderCoachMode(); } }), t('mode_' + mode))));
    K.run = btn(t('run'), 'lt-coach-run', () => coachRun('run'), 'lt-primary');
    K.replay = btn(t('replay'), 'lt-coach-replay', () => coachRun('replay'));
    K.result = h('div', { class: 'lt-results', 'data-testid': 'lt-coach-result', 'aria-live': 'polite' });
    K.cardOut = h('section', { class: 'lt-card', 'data-testid': 'lt-coach-card' });
    p.append(K.proj, K.msg,
      h('form', { class: 'lt-card', novalidate: true, onsubmit: (e) => { e.preventDefault(); coachRun('run'); } },
        h('div', { class: 'lt-row' }, K.candWrap, K.refWrap),
        modeSet, K.explain,
        h('div', { class: 'lt-row' },
          num('seed', t('seed'), { min: 0, max: 4294967295, step: 1 }, 'lt-coach-seed'),
          h('button', { type: 'button', class: 'lt-link', onclick: () => { f.seed = (Math.random() * 2 ** 32) >>> 0; K.seed.value = f.seed; } }, t('randomSeed')),
          num('cases', t('cases'), { min: 1, max: 40, step: 1 }, 'lt-coach-cases'),
          num('length', t('length'), { min: 1, max: 32, step: 1 }, 'lt-coach-length')),
        h('div', { class: 'lt-row' },
          num('min', t('minV'), { min: -1000, max: 1000, step: 1 }, 'lt-coach-min'),
          num('max', t('maxV'), { min: -1000, max: 1000, step: 1 }, 'lt-coach-max'),
          num('tolerance', t('tolerance'), { min: 0, max: 1, step: 0.001, 'aria-describedby': id('c-explain') }, 'lt-coach-tolerance')),
        h('p', { class: 'lt-hint' }, t('passNote')),
        h('div', { class: 'lt-actions' }, K.run, K.replay)),
      K.result, K.cardOut);
    renderCoachMode();
  }

  // Returns true when the panel was initialized by this call; throws if the project list cannot be read
  // (initTab turns that into a retryable loading error instead of silently dropping the open project).
  async function initCoach(current) {
    const p = await Promise.resolve(host.projects());
    if (!current()) return false;
    const pid = p?.projectId ?? null;
    if (pid !== S.coach.projectId) {
      S.coach.projectId = pid; S.coach.card = null; S.coach.result = null;
      const f = S.coach.form; f.candidate = ''; f.reference = '';
    }
    S.coach.files = Array.isArray(p?.files) ? p.files.filter((x) => typeof x === 'string' && x) : [];
    const f = S.coach.form;
    if (!S.coach.files.includes(f.candidate)) f.candidate = S.coach.files[0] || '';
    if (!S.coach.files.includes(f.reference)) f.reference = S.coach.files.find((x) => x !== f.candidate) || '';
    renderCoachFiles();
    if (pid != null && !S.coach.running) {
      // The saved card is secondary: a failure leaves the form usable and offers a retry.
      try {
        const cs = await host.coach('state', { projectId: pid });
        if (!current()) return false;
        if (S.coach.projectId === pid) S.coach.card = cardOrNull(cs?.card);
        if (ui.coach.msg.dataset.src === 'load') msg(ui.coach.msg, '');
      } catch (e) {
        if (!current()) return false;
        msg(ui.coach.msg, t('error', { msg: errText(e) }), 'error', { label: t('retry'), fn: () => initTab('coach', {}) });
        ui.coach.msg.dataset.src = 'load';
      }
    }
    if (!current()) return false;
    renderCoachResult(); renderCoachCard(); coachButtons();
    return true;
  }
  const cardOrNull = (c) => (c && typeof c === 'object' && !Array.isArray(c) ? c : null);
  function renderCoachFiles() {
    const K = ui.coach; const f = S.coach.form; const files = S.coach.files;
    K.proj.textContent = S.coach.projectId != null ? t('project', { id: S.coach.projectId }) : t('noProject');
    const opts = [['', t('none')], ...files.map((x) => [x, x])];
    if (document.activeElement?.closest?.('[data-coach-file]')) return; // don't rebuild an open select
    K.candWrap.replaceChildren(h('div', { 'data-coach-file': '' }, field(t('candidate'),
      select(opts, f.candidate, { id: id('c-cand'), 'data-testid': 'lt-coach-candidate', onchange: (e) => { f.candidate = e.target.value; } }))));
    K.refSel = select(opts, f.reference, { id: id('c-ref'), 'data-testid': 'lt-coach-reference', onchange: (e) => { f.reference = e.target.value; } });
    K.refWrap.replaceChildren(h('div', { 'data-coach-file': '' }, field(t('reference'), K.refSel)));
    renderCoachMode();
  }
  function renderCoachMode() {
    const K = ui.coach; const f = S.coach.form;
    K.explain.textContent = f.mode === 'sort' ? t('explainSort') : t('explainReference');
    if (K.refSel) K.refSel.disabled = f.mode === 'sort';
  }
  function coachButtons() {
    const K = ui.coach; const r = S.coach.running;
    K.run.disabled = r || S.coach.projectId == null;
    K.replay.disabled = r || !S.coach.card || S.coach.projectId == null;
    K.run.textContent = r && S.coach.runKind === 'run' ? t('running', { s: S.coach.tick }) : t('run');
    K.replay.textContent = r && S.coach.runKind === 'replay' ? t('running', { s: S.coach.tick }) : t('replay');
    syncBusy('coach');
  }
  function validateCoach(f) {
    const e = [];
    if (!f.candidate || !S.coach.files.includes(f.candidate)) e.push(t('v_candidate'));
    if (f.mode === 'reference' && (!f.reference || f.reference === f.candidate || !S.coach.files.includes(f.reference))) e.push(t('v_reference'));
    if (!isInt(f.seed) || f.seed < 0 || f.seed > 4294967295) e.push(t('v_seed'));
    if (!isInt(f.cases) || f.cases < 1 || f.cases > 40) e.push(t('v_cases'));
    if (!isInt(f.min) || !isInt(f.max) || f.min < -1000 || f.max > 1000 || f.min > f.max) e.push(t('v_range'));
    if (!isInt(f.length) || f.length < 1 || f.length > 32) e.push(t('v_length'));
    if (!Number.isFinite(f.tolerance) || f.tolerance < 0 || f.tolerance > 1) e.push(t('v_tol'));
    return e;
  }
  async function coachRun(kind) {
    if (S.coach.running) return; // no duplicate runs
    const f = S.coach.form; const pid = S.coach.projectId;
    if (pid == null) return;
    let body;
    if (kind === 'run') {
      const errs = validateCoach(f);
      if (errs.length) return msg(ui.coach.msg, errs.join(' '), 'error');
      body = { projectId: pid, candidate: f.candidate, reference: f.mode === 'reference' ? f.reference : '', mode: f.mode,
        seed: f.seed, cases: f.cases, min: f.min, max: f.max, length: f.length, tolerance: f.tolerance };
    } else {
      if (!S.coach.card) return;
      body = { projectId: pid };
    }
    const st = S;
    S.coach.running = true; S.coach.runKind = kind; S.coach.tick = 0; S.coach.changedDuringRun = false;
    S.coach.watch = new Set([body.candidate || S.coach.card?.candidate, body.reference || S.coach.card?.reference].filter(Boolean));
    msg(ui.coach.msg, '');
    coachButtons();
    const timer = setInterval(() => { st.coach.tick++; if (ui && alive(st)) coachButtons(); }, 1000);
    try {
      const res = await host.coach(kind, body);
      let now = null;
      try { now = await Promise.resolve(host.projects()); } catch { /* treat as unknown */ }
      if (!ui || !alive(st)) return;
      if ((now?.projectId ?? null) !== pid || S.coach.projectId !== pid) {
        msg(ui.coach.msg, t('conflict'), 'error');
        return;
      }
      S.coach.result = res && typeof res === 'object' ? res : null; S.coach.resultKind = kind;
      if (cardOrNull(res?.card)) S.coach.card = res.card;
      renderCoachResult(); renderCoachCard();
      if (S.coach.changedDuringRun) msg(ui.coach.msg, t('changedDuringRun'), 'warn');
    } catch (e) {
      if (ui && alive(st)) msg(ui.coach.msg, t('error', { msg: errText(e) }), 'error');
    } finally {
      clearInterval(timer);
      st.coach.running = false;
      if (ui && alive(st)) { coachButtons(); ui.coach.result.focus?.(); }
    }
  }
  // Counterexample values may be numbers, strings, (nested) arrays, null holes or objects; never throw on them.
  function fmtVal(v) {
    if (v == null) return '';
    if (Array.isArray(v)) return v.map((x) => fmtVal(x)).join(' ');
    if (typeof v === 'object') { try { return JSON.stringify(v); } catch { return String(v); } }
    return String(v);
  }
  function cardView(c) {
    c = cardOrNull(c);
    if (!c) return null;
    const inp = Array.isArray(c.input) ? `${c.input.length}\n${fmtVal(c.input)}\n` : fmtVal(c.input);
    return h('dl', { class: 'lt-dl' },
      h('dt', null, t('input')), h('dd', null, h('pre', { 'data-testid': 'lt-coach-input' }, inp)),
      h('dt', null, t('expected')), h('dd', null, h('pre', null, fmtVal(c.expected))),
      h('dt', null, t('actual')), h('dd', null, h('pre', null, fmtVal(c.actual))),
      h('dt', null, t('seed')), h('dd', null, h('code', null, String(c.seed ?? '')), ' ',
        c.seed != null && c.seed !== '' ? h('button', { type: 'button', class: 'lt-link', onclick: () => {
          const n = Number(c.seed);
          S.coach.form.seed = n; if (ui?.coach.seed) ui.coach.seed.value = Number.isFinite(n) ? n : '';
        } }, t('useSeed')) : null),
      h('dt', null, t('mode')), h('dd', null, t('mode_' + (c.mode === 'sort' ? 'sort' : 'reference'))),
      h('dt', null, t('candidate')), h('dd', null, h('code', null, c.candidate || '')),
      c.mode !== 'sort' ? [h('dt', null, t('reference')), h('dd', null, h('code', null, c.reference || ''))] : null);
  }
  function renderCoachResult() {
    const R = ui.coach.result; const r = S.coach.result;
    R.tabIndex = -1;
    R.replaceChildren();
    if (!r || typeof r !== 'object') return;
    const st = ['pass', 'difference', 'runtime_error', 'timeout', 'compile_error'].includes(r.status) ? r.status : 'runtime_error';
    R.append(h('div', { class: 'lt-card', 'data-status': st },
      h('p', null, h('span', { class: `lt-badge lt-cs-${st}`, 'data-testid': 'lt-coach-status' }, t('st_' + st)), ' ',
        r.tested != null ? t('tested', { t: r.tested, a: r.attempts ?? r.tested }) : ''),
      st === 'pass' && S.coach.resultKind === 'replay' ? h('p', { class: 'lt-ok' }, t('replayPass')) : null,
      st === 'pass' ? h('p', { class: 'lt-hint' }, t('passNote')) : null,
      r.message ? h('pre', { class: 'lt-pre', 'data-testid': 'lt-coach-message' }, fmtVal(r.message)) : null,
      cardView(r.card)));
  }
  function renderCoachCard() {
    const C = ui.coach.cardOut; const view = cardView(S.coach.card);
    C.replaceChildren(h('h3', null, t('savedCard')));
    C.append(view || h('p', { class: 'lt-hint' }, t('noCard')));
  }
  function coachFilesChanged(paths) {
    if (S.coach.running && (!paths?.length || paths.some((p) => S.coach.watch?.has(p)))) S.coach.changedDuringRun = true;
    if (ui?.dialog.open && S.tab === 'coach' && !S.coach.running) initTab('coach', {});
  }

  // =====================================================================
  // public API
  // =====================================================================
  async function open(tab = 'delivery', opts = {}) {
    if (!TABS.includes(tab)) tab = 'delivery';
    if (ui && builtLang !== lang()) { ui.dialog.remove(); ui = null; }
    if (!ui) build();
    if (!ui.dialog.open) ui.dialog.showModal();
    showTab(tab);
    ui.tabs[tab].focus();
    loadFiles();
    const st = S;
    if (tab !== 'coach') {
      // Reopen: refresh server state unless a delivery is mid-edit (draft stays in memory either way).
      if (S.server) await loadState(true).catch(() => {});
      if (!alive(st) || !ui) return;
      if (!S.assignmentsLoaded) loadAssignments();
    }
    if (tab === 'schedule') {
      // Remember the sync time the user saw last, so new syncs are flagged.
      S.sch.lastSyncSeen = S.sch.pendingSeen ?? S.sch.lastSyncSeen; S.sch.syncNewer = false;
    }
    await initTab(tab, opts || {});
  }

  function onFilesChanged(paths) {
    const list = Array.isArray(paths) ? paths : [];
    loadFiles();
    deliveryFilesChanged(list);
    coachFilesChanged(list);
  }

  function reset() {
    clearTimeout(S.del.timer);
    if (ui) { if (ui.dialog.open) ui.dialog.close(); ui.dialog.remove(); }
    ui = null; builtLang = null;
    S = fresh();
  }

  return { open, onFilesChanged, reset };
}
