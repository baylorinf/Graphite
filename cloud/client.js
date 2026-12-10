/* Graphite on the web: runs in the app page before the app itself (cloud.js puts it in <head>).
   - Settings live in this browser's localStorage, which every account signed in on it shares: when another
     account signs in, the previous one's settings (and any API key it typed) are cleared first.
   - Without an API key of their own, AI jobs use the server's model: the key "cloud" stands for it.
   - An Account button in the bottom/left bar: register (a guest keeps their notes), password, jAccount, sign out.
   - Buttons for things only the desktop app can do (Canvas, finding files on this computer) are hidden. */
(() => {
  const C = window.GRAPHITE_CLOUD;
  if (!C) return;
  const lang = () => { try { return JSON.parse(localStorage.getItem('mo:lang')) || navigator.language || ''; } catch { return navigator.language || ''; } };
  const T = (a, b) => (/^zh/i.test(lang()) ? a : b);

  /* ---------- one account's settings per browser ---------- */
  try {
    if (localStorage.getItem('mo:__account') !== C.uid) {
      for (const k of Object.keys(localStorage)) if (k.startsWith('mo:') || k.startsWith('graphite')) localStorage.removeItem(k);
      localStorage.setItem('mo:__account', C.uid);
      if (!localStorage.getItem('mo:lang')) localStorage.setItem('mo:lang', JSON.stringify('zh-CN'));
    }
    // The server's AI, for every job, unless this account chose its own.
    if (C.ai) {
      const s = JSON.parse(localStorage.getItem('mo:ai') || '{}');
      const p = C.ai.provider;
      const own = Object.entries(s.keys || {}).some(([k, v]) => v && v !== 'cloud' && k !== p);
      if (!own && (!s.keys || !s.keys[p] || s.keys[p] === 'cloud')) {
        s.keys = { ...(s.keys || {}), [p]: 'cloud' };
        s.models = { ...(s.models || {}), [p]: (s.models || {})[p] || C.ai.model };
        if (p === 'custom') s.baseUrl = C.ai.baseUrl;
        const jobs = ['check', 'quiz', 'chat', 'plan', 'exam', 'format', 'brief', 'mock', 'connect', 'summary', 'transcribe', 'code', 'import', 'inbox', 'brain'];
        s.use = { ...(s.use || {}) };
        for (const j of jobs) if (!s.use[j] || s.use[j] === 'claude-code' || s.use[j] === p) s.use[j] = p;
        localStorage.setItem('mo:ai', JSON.stringify(s));
      }
    }
  } catch { /* storage blocked: the app still runs */ }

  /* ---------- signed out elsewhere: back to the sign-in page ---------- */
  const realFetch = window.fetch.bind(window);
  let quotaNotice = false;
  window.fetch = async (...a) => {
    const r = await realFetch(...a);
    if (r.status === 401) {
      const d = await r.clone().json().catch(() => ({}));
      if (d.code === 'signedOut') location.href = '/cloud/login';
    }
    if (r.status === 429) {
      const d = await r.clone().json().catch(() => ({}));
      if (d.code === 'aiQuota' && !quotaNotice) {
        quotaNotice = true;
        const msg = d.scope === 'global'
          ? T('今天全站共享的 AI 额度用完了，可以在“设置 → AI”里填自己的 API 密钥，或明天再试。',
            'The site-wide shared AI is used up for today; add your own API key in Settings → AI, or try tomorrow.')
          : T(`今天服务器提供的 AI 次数用完了（每个账号每天 ${d.limit} 次）。\n可以在“设置 → AI”里填自己的 API 密钥，或明天再试。`,
            `The shared AI is used up for today (${d.limit} per account per day).\nAdd your own API key in Settings → AI, or try tomorrow.`);
        setTimeout(() => alert(msg), 0);
      }
    }
    return r;
  };

  /* ---------- desktop-only buttons ---------- */
  const css = document.createElement('style');
  css.textContent = `
    [data-cmd="find-course-files"], [data-cmd="import-files"], [data-cmd="reveal"],
    .cc-connect-note, #update-btn { display: none !important; }
    #g-account-pop { position: fixed; z-index: 80; left: 70px; bottom: 16px; width: min(340px, calc(100vw - 24px)); max-height: calc(100dvh - 32px); overflow: auto;
      background: var(--bg-2, #fff); color: var(--text, #222); border: 1px solid var(--border, #ddd); border-radius: 14px; box-shadow: 0 12px 40px rgba(0,0,0,.25); padding: 16px; font-size: 14px; }
    @media (max-width: 760px) { #g-account-pop { left: 12px; right: 12px; width: auto; bottom: calc(70px + env(safe-area-inset-bottom)); } }
    #g-account-pop h3 { margin: 0 0 2px; font-size: 16px; }
    #g-account-pop .muted { color: var(--text-muted, #777); font-size: 12.5px; }
    #g-account-pop section { border-top: 1px solid var(--border, #ddd); margin-top: 12px; padding-top: 12px; }
    #g-account-pop input { width: 100%; box-sizing: border-box; min-height: 38px; margin: 4px 0; padding: 0 10px; border-radius: 8px; border: 1px solid var(--border, #ccc); background: var(--bg, #fff); color: inherit; font: inherit; font-size: 16px; }
    #g-account-pop button { min-height: 36px; padding: 0 12px; margin-top: 6px; border-radius: 8px; border: 1px solid var(--border, #ccc); background: var(--bg, #fff); color: inherit; font: inherit; cursor: pointer; }
    #g-account-pop button.cta { background: var(--accent, #7c4dff); border-color: var(--accent, #7c4dff); color: #fff; }
    #g-account-pop .err { color: #d4380d; font-size: 12.5px; min-height: 16px; }
    #g-account-pop .row { display: flex; gap: 8px; }
    #g-account-pop .row button { flex: 1 1 0; min-width: 0; }
    #g-account-pop section > button { width: 100%; }
    #g-account-pop section p { margin: 4px 0 8px; font-size: 12.5px; color: var(--text-muted, #666); line-height: 1.5; }`;
  document.head.appendChild(css);

  /* ---------- the Account button and panel ---------- */
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  async function post(path, body) {
    const r = await realFetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || r.statusText);
    return d;
  }
  let pop = null;
  function closePop() { pop?.remove(); pop = null; }
  function panel() {
    const u = C.user || {};
    const who = u.guest ? T('游客', 'Guest') : esc(u.name || u.username);
    const ja = u.jaccount ? `${T('已绑定 jAccount', 'jAccount linked')}：${esc(u.jaccount.account)}` : '';
    return `
      <h3>${who}</h3>
      <div class="muted">${u.guest ? T('游客的笔记保存 2 天。注册后会一直保留。', 'Guest notes are kept for 2 days. Register to keep them.') : (u.username ? T('Graphite 账号：', 'Graphite account: ') + esc(u.username) : '') + (ja ? '<br>' + ja : '')}</div>
      ${u.guest ? `<section><b>${T('注册账号（保留当前笔记）', 'Register (keeps these notes)')}</b>
        <input id="ga-u" autocomplete="username" placeholder="${T('用户名', 'Name')}"><input id="ga-p" type="password" autocomplete="new-password" placeholder="${T('密码（至少 8 位）', 'Password (8+ characters)')}">
        <div class="err" id="ga-err"></div><button class="cta" data-act="claim">${T('注册', 'Register')}</button></section>`
      : `<section><b>${u.username ? T('修改密码', 'Change password') : T('设置用户名和密码', 'Set a name and password')}</b>
        ${u.username ? `<input id="ga-cur" type="password" autocomplete="current-password" placeholder="${T('当前密码', 'Current password')}">` : `<input id="ga-u" autocomplete="username" placeholder="${T('用户名', 'Name')}">`}
        <input id="ga-p" type="password" autocomplete="new-password" placeholder="${T('新密码（至少 8 位）', 'New password (8+)')}">
        <div class="err" id="ga-err"></div><button data-act="password">${T('保存', 'Save')}</button></section>`}
      ${C.jaccount && !u.guest ? `<section><b>jAccount</b><div class="row">${u.jaccount ? `<button data-act="unbind">${T('解除绑定', 'Unlink')}</button>` : `<button data-act="bind">${T('绑定 jAccount', 'Link jAccount')}</button>`}</div></section>` : ''}
      <section><b>${T('导入到桌面版', 'Import into the desktop app')}</b>
        <p>${T('生成一条 15 分钟内有效的链接，在桌面版“设置 → 通用 → 从网页版导入”里粘贴，就能把这里的笔记复制到电脑上。不会覆盖电脑上已有的文件。', 'Makes a link that works for 15 minutes. Paste it in the desktop app under Settings → General → Import from the web version to copy these notes to your computer. Nothing there is overwritten.')}</p>
        <div id="ga-link"></div><button data-act="export">${T('生成导入链接', 'Make an import link')}</button></section>
      <section class="row"><button data-act="logout">${T('退出登录', 'Sign out')}</button><button data-act="close">${T('关闭', 'Close')}</button></section>`;
  }
  function openPop() {
    if (pop) return closePop();
    pop = document.createElement('div');
    pop.id = 'g-account-pop';
    pop.innerHTML = panel();
    document.body.appendChild(pop);
    pop.addEventListener('click', async e => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (!act) return;
      const v = id => pop.querySelector('#' + id)?.value || '';
      const err = m => { const el = pop.querySelector('#ga-err'); if (el) el.textContent = m; };
      try {
        if (act === 'close') return closePop();
        if (act === 'export') {
          const d = await post('/cloud/export-link');
          const box = pop.querySelector('#ga-link');
          box.innerHTML = `<input readonly id="ga-link-input"><p class="hint">${T('已复制。15 分钟内有效，只能读取你的笔记。', 'Copied. Works for 15 minutes and can only read your notes.')}</p>`;
          const input = box.querySelector('input'); input.value = d.link; input.select();
          try { await navigator.clipboard.writeText(d.link); } catch { box.querySelector('.hint').textContent = T('请复制上面的链接。15 分钟内有效。', 'Copy the link above. It works for 15 minutes.'); }
          return;
        }
        if (act === 'logout') { await post('/cloud/logout'); location.href = '/cloud/login'; return; }
        if (act === 'bind') { location.href = '/cloud/jaccount/start?bind=1'; return; }
        if (act === 'unbind') { await post('/cloud/jaccount/unbind'); C.user.jaccount = null; pop.innerHTML = panel(); return; }
        if (act === 'claim') { const d = await post('/cloud/claim', { username: v('ga-u'), password: v('ga-p') }); C.user = d.user; pop.innerHTML = panel(); return; }
        if (act === 'password') { await post('/cloud/password', { current: v('ga-cur'), username: v('ga-u'), password: v('ga-p') }); if (!C.user.username) C.user.username = v('ga-u'); pop.innerHTML = panel(); return; }
      } catch (ex) { err(ex.message); }
    });
  }
  document.addEventListener('mousedown', e => { if (pop && !pop.contains(e.target) && !e.target.closest('#g-account')) closePop(); });

  function addButton() {
    const ribbon = document.getElementById('ribbon');
    if (!ribbon || document.getElementById('g-account')) return;
    const b = document.createElement('button');
    b.id = 'g-account';
    b.type = 'button';
    b.title = T('账号', 'Account');
    b.dataset.label = T('账号', 'Account');
    b.innerHTML = '<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/></svg>';
    b.addEventListener('click', openPop);
    const settings = ribbon.querySelector('[data-cmd="settings"]');
    ribbon.insertBefore(b, settings || null);
    const q = new URLSearchParams(location.search).get('jaccount');
    if (q) { history.replaceState(null, '', '/'); if (q === 'taken') alert(T('这个 jAccount 已经绑定了另一个 Graphite 账号。', 'That jAccount is linked to another account.')); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addButton); else addButton();
})();
