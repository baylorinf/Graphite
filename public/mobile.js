// Phones and narrow windows (see mobile.css): the sidebars become drawers that start closed, a Files button
// leads the bottom bar, and tapping outside a drawer or opening a file closes it again. Nothing is saved, so
// the same browser on a computer keeps its own sidebar layout.
const mq = matchMedia('(max-width: 760px)');
const app = document.getElementById('app');
const zh = () => /^zh/i.test(document.documentElement.lang || navigator.language);
const close = () => { if (mq.matches) app.classList.add('left-collapsed', 'right-collapsed'); };

let moreBtn, scrim, sheet = null;

// The bottom bar keeps five buttons; everything else the rail shows on a computer is in the More sheet.
const PRIMARY = '#files-btn, #brief-btn, #canvas-btn, #review-btn, #m-more';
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
  if (!mq.matches) return;
  close();
  if (moreBtn) return;
  const ribbon = document.getElementById('ribbon');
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

// Drawers never overwrite the desktop's saved layout.

document.addEventListener('click', e => {
  if (!mq.matches) return;
  const cmd = e.target.closest('[data-cmd]')?.dataset.cmd;
  if (cmd === 'toggle-left' || cmd === 'toggle-right') {
    // Only one drawer at a time.
    const other = cmd === 'toggle-left' ? 'right-collapsed' : 'left-collapsed';
    app.classList.add(other);
    closeSheet();
    return;
  }
  // Graphie fills the screen on a phone: tapping it again (while it shows) puts it away.
  if (e.target.closest('#ribbon [data-short="graphie"]') && !app.classList.contains('right-collapsed')) { e.stopPropagation(); e.preventDefault(); close(); return; }
  // Opening something from the file list, search results, outline or a ribbon view closes the drawers.
  if (e.target.closest('#left .tree-item:not(.folder), #search-results [data-path], #search-results .search-result, #outline a, #outline [data-line], #ribbon button:not(#files-btn):not(#m-more):not([data-short="graphie"]), #left [data-cmd="graph"], #file-open')) setTimeout(close, 60);
}, true);

if (mq.matches) setup();
mq.addEventListener('change', () => {
  if (mq.matches) return setup();
  closeSheet();
  for (const side of ['left', 'right']) {
    const key = side + '-collapsed';
    let collapsed = side === 'right';
    try { collapsed = JSON.parse(localStorage.getItem('mo:' + key)) ?? collapsed; } catch {}
    app.classList.toggle(key, !!collapsed);
  }
});
