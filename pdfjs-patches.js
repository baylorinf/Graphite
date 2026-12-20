// Small fixes to PDF.js's viewer (pdfjs-dist/web/pdf_viewer.mjs), applied when the file is served.
// Each patch is an exact text replacement for the pinned pdfjs-dist version. When a pattern is not found
// (another PDF.js version), that patch is skipped and the rest still apply, so the viewer always loads.
//
// 1. selection-reset: PDF.js listens to every keyup and selectionchange in the window, including keys typed in
//    the chat box or a note, and then moves an "endOfContent" marker back into every visible text layer, even
//    when it is already there. Each move wakes a MutationObserver that asks for the selection, which forces a
//    layout of the whole page (with a long PDF open: 25–35 ms, 4–5 times per key). Skip the move when there is
//    nothing to reset.
// 2. highlighter-leak: a page that scrolls out of the cache drops its text layer, but the page's find
//    highlighter keeps the list of that layer's text spans, so every page ever shown stays in memory.
// 3. accessibility-leak: the same for the accessibility helper when the layer is dropped before it finished.
// 4. lazy-a11y-sort: the accessibility helper sorts every text span of a page by its position on screen
//    (getBoundingClientRect on each pair) each time a page is drawn, but the order is only used for link
//    annotations. Sort only when something asks for it.
// 5. smaller-page-cache: keep the 6 most recent drawn pages instead of 10 (more when more are on screen). Each
//    drawn page holds a full-size canvas; after reading through a long PDF this saved ~180 MB in the window's
//    process, and scrolling got smoother. A page further back is drawn again when you return to it.
'use strict';

const PATCHES = [
  {
    name: 'selection-reset',
    find: `    const reset = (end, textLayer) => {
      textLayer.append(end);`,
    replace: `    const reset = (end, textLayer) => {
      if (textLayer.lastChild === end && !end.style.width && !end.style.height && !textLayer.classList.contains("selecting")) {
        return;
      }
      textLayer.append(end);`,
  },
  {
    name: 'highlighter-leak',
    find: `    this.highlighter?.disable();
    this.accessibilityManager?.disable();`,
    replace: `    this.highlighter?.disable();
    this.highlighter?.setTextMapping(null, null);
    this.accessibilityManager?.disable();`,
  },
  {
    name: 'accessibility-leak',
    find: `  disable() {
    if (!this.#enabled) {
      return;
    }
    this.#waitingElements.clear();
    this.#textChildren = null;`,
    replace: `  disable() {
    if (!this.#enabled) {
      this.#textChildren = null;
      return;
    }
    this.#waitingElements.clear();
    this.#textChildren = null;`,
  },
  {
    name: 'lazy-a11y-sort',
    find: `  #textChildren = null;
  #textNodes = new Map();`,
    replace: `  #textChildren = null;
  #needsSort = false;
  #sortedChildren() {
    if (this.#needsSort && this.#textChildren) {
      this.#needsSort = false;
      this.#textChildren.sort(TextAccessibilityManager.#compareElementPositions);
    }
    return this.#textChildren;
  }
  #textNodes = new Map();`,
    more: [
      [`    this.#textChildren = this.#textChildren.slice();
    this.#textChildren.sort(TextAccessibilityManager.#compareElementPositions);
    if (this.#textNodes.size > 0) {
      const textChildren = this.#textChildren;`,
      `    this.#textChildren = this.#textChildren.slice();
    this.#needsSort = true;
    if (this.#textNodes.size > 0) {
      const textChildren = this.#sortedChildren();`],
      [`    const children = this.#textChildren;`, `    const children = this.#sortedChildren();`, 'all'],
    ],
  },
  {
    name: 'smaller-page-cache',
    find: 'const DEFAULT_CACHE_SIZE = 10;',
    replace: 'const DEFAULT_CACHE_SIZE = 6;',
  },
];

// Returns { code, applied: [names], skipped: [names] }.
function patchPdfViewer(source) {
  let code = String(source);
  const applied = [], skipped = [];
  for (const p of PATCHES) {
    const steps = [[p.find, p.replace], ...(p.more || [])];
    let next = code, ok = true;
    for (const [find, replace, all] of steps) {
      const n = next.split(find).length - 1;
      if (n === 0 || (n > 1 && all !== 'all')) { ok = false; break; }
      next = all === 'all' ? next.split(find).join(replace) : next.replace(find, () => replace);
    }
    if (ok) { code = next; applied.push(p.name); } else skipped.push(p.name);
  }
  return { code, applied, skipped };
}

module.exports = { patchPdfViewer, PATCH_NAMES: PATCHES.map(p => p.name) };
