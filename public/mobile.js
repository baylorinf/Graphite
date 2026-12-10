// Phones and narrow windows (see mobile.css): the sidebars become drawers that start closed, a Files button
// leads the bottom bar, and tapping outside a drawer or opening a file closes it again. Nothing is saved, so
// the same browser on a computer keeps its own sidebar layout.
const mq = matchMedia('(max-width: 760px)');
const app = document.getElementById('app');
const zh = () => /^zh/i.test(document.documentElement.lang || navigator.language);
const close = () => { app.classList.add('left-collapsed', 'right-collapsed'); };

let filesBtn, moreBtn, scrim, sheet = null;

// The bottom bar keeps five buttons; everything else the rail shows on a computer is in the More sheet.
const PRIMARY = '#m-files, #brief-btn, #review-btn, [data-short="graphie"], #m-more';
function markPrimary() {
  for (const b of document.querySelectorAll('#ribbon > *')) b.classList.toggle('m-primary', b.matches(PRIMARY));
}
function closeSheet() { sheet?.remove(); sheet = null; moreBtn?.classList.remove('active'); }
function toggleSheet() {
  if (sheet) return closeSheet();
  const ribbon = document.getElementById('ribbon');
  // Which of the other buttons the app shows right now (hidden ones: labs, updates, desktop-only).
  ribbon.classList.add('m-probe');
  const items = [...ribbon.children].filter(b => b.tagName === 'BUTTON' && !b.classList.contains('m-primary') && getComputedStyle(b).display !== 'none');
  ribbon.classList.remove('m-probe');
  sheet = document.createElement('div');
  sheet.id = 'm-more-sheet';
  sheet.setAttribute('role', 'menu');
  for (const b of items) {
    const it = document.createElement('button');
    it.type = 'button';
    it.setAttribute('role', 'menuitem');
    const svg = b.querySelector('svg')?.cloneNode(true);
    if (svg) it.append(svg);
    const badge = b.querySelector('.badge:not(.hidden)');
    if (badge) it.append(badge.cloneNode(true));
    const name = document.createElement('span');
    name.className = 'm-name';
    name.textContent = b.dataset.label || b.title || b.getAttribute('aria-label') || '';
    it.append(name);
    it.addEventListener('click', () => { closeSheet(); b.click(); });
    sheet.append(it);
  }
  document.body.append(sheet);
  moreBtn.classList.add('active');
}
document.addEventListener('pointerdown', e => { if (sheet && !sheet.contains(e.target) && !e.target.closest('#m-more')) closeSheet(); });
addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
function setup() {
  if (!mq.matches || filesBtn) return;
  close();
  // Side-by-side editing doesn't fit a phone: start in Read (Edit is one tap away in the note header).
  const toRead = () => { if (document.querySelector('#mode-switch [data-mode="split"].active, #mode-switch [data-mode="split"][aria-pressed="true"]')) document.querySelector('#mode-switch [data-mode="preview"]')?.click(); };
  setTimeout(toRead, 400);
  filesBtn = document.createElement('button');
  filesBtn.id = 'm-files';
  filesBtn.dataset.cmd = 'toggle-left';
  filesBtn.innerHTML = '<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h16M4 12h16M4 18h10"/></svg>';
  const label = () => { filesBtn.dataset.label = zh() ? '文件' : 'Files'; filesBtn.title = filesBtn.dataset.label; };
  label();
  new MutationObserver(label).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  const ribbon = document.getElementById('ribbon');
  ribbon.prepend(filesBtn);
  moreBtn = document.createElement('button');
  moreBtn.id = 'm-more';
  moreBtn.type = 'button';
  moreBtn.innerHTML = '<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="6" height="6" rx="1.5"/><rect x="14" y="4" width="6" height="6" rx="1.5"/><rect x="4" y="14" width="6" height="6" rx="1.5"/><rect x="14" y="14" width="6" height="6" rx="1.5"/></svg>';
  const moreLabel = () => { moreBtn.dataset.label = zh() ? '更多' : 'More'; moreBtn.title = moreBtn.dataset.label; };
  moreLabel();
  new MutationObserver(moreLabel).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  moreBtn.addEventListener('click', e => { e.stopPropagation(); toggleSheet(); });
  ribbon.append(moreBtn);
  markPrimary();
  // Plugins add their buttons (Graphie, study pages) after the app starts.
  new MutationObserver(markPrimary).observe(ribbon, { childList: true });
  scrim = document.createElement('div');
  scrim.id = 'm-scrim';
  scrim.addEventListener('click', close);
  app.after(scrim);
}

// The app's toggle saves the choice; on a phone a drawer should not reopen by itself next time.
function forget() { try { localStorage.removeItem('mo:left-collapsed'); localStorage.removeItem('mo:right-collapsed'); } catch { /* private mode */ } }

document.addEventListener('click', e => {
  if (!mq.matches) return;
  const cmd = e.target.closest('[data-cmd]')?.dataset.cmd;
  if (cmd === 'toggle-left' || cmd === 'toggle-right') {
    // Only one drawer at a time.
    const other = cmd === 'toggle-left' ? 'right-collapsed' : 'left-collapsed';
    app.classList.add(other);
    setTimeout(forget);
    return;
  }
  // Graphie fills the screen on a phone: tapping it again (while it shows) puts it away.
  if (e.target.closest('#ribbon [data-short="graphie"]') && !app.classList.contains('right-collapsed')) { e.stopPropagation(); e.preventDefault(); close(); return; }
  // Opening something from the file list, search results, outline or a ribbon view closes the drawers.
  if (e.target.closest('#left .tree-item:not(.folder), #search-results [data-path], #search-results .search-result, #outline a, #outline [data-line], #ribbon button:not(#m-files):not(#m-more):not([data-short="graphie"])')) setTimeout(close, 60);
}, true);

if (mq.matches) setup();
mq.addEventListener('change', () => { if (mq.matches) setup(); });
