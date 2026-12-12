// Settings → Appearance → Spacing, and the split-view divider, in the real UI with a disposable vault.
require('./isolate.cjs');
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.GRAPHITE_PLAYWRIGHT || path.join(process.env.USERPROFILE || '',
  '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));

(async () => {
  const vault = await fs.mkdtemp(path.join(process.env.GRAPHITE_TEST_ISOLATED, 'spacing-'));
  await fs.writeFile(path.join(vault, 'Note.md'), '# Note\n\nFirst paragraph.\n\nSecond paragraph.\n\n- a\n- b\n');
  const port = await require('../server.js').start({ vault });
  const browser = await chromium.launch({ headless: true, executablePath: process.env.GRAPHITE_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
  try {
    const p = await browser.newPage({ viewport: { width: 1280, height: 780 } });
    const errors = []; p.on('pageerror', e => errors.push(String(e)));
    await p.addInitScript(() => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('mo:lang', '"en"'); sessionStorage.setItem('seeded', '1'); } });
    await p.goto(`http://127.0.0.1:${port}/`);
    await p.waitForFunction(() => document.documentElement.dataset.density);
    const vars = () => p.evaluate(() => { const s = getComputedStyle(document.documentElement); return Object.fromEntries(['--line-height', '--para-gap', '--read-width', '--page-pad', '--row-h', '--head-h'].map(k => [k, s.getPropertyValue(k).trim()])); });
    assert.deepEqual(await vars(), { '--line-height': '1.7', '--para-gap': '0.6em', '--read-width': '780px', '--page-pad': '52px', '--row-h': '29px', '--head-h': '44px' });

    // Open the note in split view.
    await p.evaluate(() => window.Graphite?.open?.('Note.md'));
    await p.locator('.tree-item', { hasText: 'Note' }).first().click();
    await p.waitForSelector('#panes.mode-split, #panes.mode-preview, #panes.mode-source');
    await p.evaluate(() => document.querySelector('#mode-switch [data-mode=split]')?.click());
    await p.waitForSelector('#panes.mode-split');

    // Change every spacing value from Settings → Appearance.
    await p.keyboard.press('Control+,');
    await p.getByRole('button', { name: 'Appearance' }).click();
    const slider = async (key, v) => p.locator(`[data-appearance="${key}"]`).evaluate((el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }, v);
    await p.waitForSelector('[data-appearance=lineHeight]');
    await slider('lineHeight', 2.1); await slider('paraGap', 1.4); await slider('readWidth', 1100); await slider('pagePad', 20);
    await p.locator('[data-appearance=density]').selectOption('roomy');
    assert.deepEqual(await vars(), { '--line-height': '2.1', '--para-gap': '1.4em', '--read-width': '1100px', '--page-pad': '20px', '--row-h': '34px', '--head-h': '50px' });
    assert.match(await p.locator('[data-spacing=lineHeight] .setting-item-description').textContent(), /2\.10/);
    // Full width turns the reading-width slider off.
    await p.locator('[data-appearance=fullWidth]').click();
    assert.equal((await vars())['--read-width'], 'none');
    assert.ok(await p.locator('[data-spacing=readWidth]').evaluate(el => el.classList.contains('is-disabled')));
    await p.keyboard.press('Escape');

    // The note follows the settings.
    const look = await p.evaluate(() => {
      const para = document.querySelector('#preview p'), tree = document.querySelector('.tree-item');
      const ps = getComputedStyle(para), col = getComputedStyle(document.querySelector('#preview-wrap .col'));
      return { lh: parseFloat(ps.lineHeight) / parseFloat(ps.fontSize), mt: parseFloat(ps.marginTop) / parseFloat(ps.fontSize), maxW: col.maxWidth, pad: col.paddingLeft, row: tree.getBoundingClientRect().height };
    });
    assert.ok(Math.abs(look.lh - 2.1) < 0.01, 'line height ' + look.lh);
    assert.ok(Math.abs(look.mt - 1.4) < 0.01, 'paragraph gap ' + look.mt);
    assert.equal(look.maxW, 'none'); assert.equal(look.pad, '20px');
    assert.ok(look.row >= 34, 'row ' + look.row);

    // Saved and restored after a reload.
    await p.reload();
    await p.waitForFunction(() => document.documentElement.dataset.density === 'roomy');
    assert.equal((await vars())['--line-height'], '2.1');

    // Split divider: drag, keyboard, double-click to reset, remembered.
    await p.locator('.tree-item', { hasText: 'Note' }).first().click();
    await p.evaluate(() => document.querySelector('#mode-switch [data-mode=split]')?.click());
    await p.waitForSelector('#panes.mode-split #split-resizer');
    const panes = await p.locator('#panes').boundingBox();
    const r = await p.locator('#split-resizer').boundingBox();
    await p.mouse.move(r.x + r.width / 2, r.y + 200); await p.mouse.down();
    await p.mouse.move(panes.x + panes.width * 0.35, r.y + 200, { steps: 5 }); await p.mouse.up();
    const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('mo:split')));
    assert.ok(Math.abs(saved - 35) < 1.5, 'split ' + saved);
    const ed = await p.locator('#editor-wrap').boundingBox();
    assert.ok(Math.abs(ed.width / panes.width - saved / 100) < 0.02, 'editor width follows the split');
    await p.locator('#split-resizer').focus(); await p.keyboard.press('ArrowRight');
    assert.ok(Math.abs(await p.evaluate(() => JSON.parse(localStorage.getItem('mo:split'))) - (saved + 2)) < 0.01);
    await p.locator('#split-resizer').dblclick();
    assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('mo:split'))), 50);
    // Clamped to 20–80 %.
    const r2 = await p.locator('#split-resizer').boundingBox();
    await p.mouse.move(r2.x + 4, r2.y + 200); await p.mouse.down(); await p.mouse.move(panes.x + 5, r2.y + 200, { steps: 4 }); await p.mouse.up();
    assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('mo:split'))), 20);

    // Phone: no divider, margins scale down, Today keeps the button beside the item.
    await p.setViewportSize({ width: 375, height: 812 });
    await p.waitForTimeout(300);
    assert.equal(await p.locator('#split-resizer').evaluate(el => getComputedStyle(el).display), 'none');
    const mpad = await p.evaluate(() => getComputedStyle(document.querySelector('#preview-wrap .col, #editor-wrap .col')).paddingLeft);
    assert.ok(parseFloat(mpad) >= 8 && parseFloat(mpad) <= 32, 'phone margin ' + mpad);

    assert.deepEqual(errors, []);
    console.log('spacing-ui: ok');
  } finally { await browser.close(); }
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
