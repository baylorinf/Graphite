// A running Graphite looks for updates again every 30 minutes (and on coming back after 30 minutes away), so a
// version published while it is open shows up without a restart. Uses Playwright's fake clock.
require('./isolate.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const repo = path.join(__dirname, '..');
const { chromium } = require(process.env.GRAPHITE_PLAYWRIGHT || path.join(process.env.USERPROFILE || '', '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));
const chrome = process.env.GRAPHITE_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

(async () => {
  const vault = await fs.mkdtemp(path.join(os.tmpdir(), 'graphite-recheck-'));
  await fs.writeFile(path.join(vault, 'Welcome.md'), 'Welcome');
  const port = await require(path.join(repo, 'server.js')).start({ vault });
  const origin = 'http://127.0.0.1:' + port;
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1300, height: 860 } });
    await ctx.route('**/*', r => (r.request().url().startsWith(origin + '/') ? r.continue() : r.abort()));
    await ctx.addInitScript(() => {
      window.__checks = [];
      window.__latest = null; // what the "server" offers
      window.myobsidianDesktop = { setLanguage() {}, onAppCommand() {}, onUpdate() {},
        checkUpdates: async o => { window.__checks.push(!!o?.force); return { current: '1.0.0', available: window.__latest }; } };
    });
    const p = await ctx.newPage();
    await p.clock.install();
    await p.goto(origin, { waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => window.__checks.length >= 1, null, { timeout: 15000 });
    assert.equal(await p.locator('#update-btn').isHidden(), true, 'no update at start');
    // 10 minutes later: coming back to the window doesn't check yet.
    await p.clock.runFor(10 * 60 * 1000);
    await p.evaluate(() => dispatchEvent(new Event('focus')));
    assert.equal(await p.evaluate(() => window.__checks.length), 1, 'no recheck before 30 minutes');
    // A new version is published; 30 minutes in, Graphite looks again, quietly, and shows the button.
    await p.evaluate(() => { window.__latest = '9.9.9'; });
    await p.clock.runFor(20 * 60 * 1000 + 1000);
    await p.waitForFunction(() => window.__checks.length === 2, null, { timeout: 5000 });
    assert.deepEqual(await p.evaluate(() => window.__checks), [false, false], 'checks are quiet');
    await p.locator('#update-btn').waitFor({ state: 'visible', timeout: 5000 });
    // Away for over 30 minutes without the timer firing (asleep): focus checks again.
    await p.evaluate(() => { const n = Date.now; Date.now = () => n() + 31 * 60 * 1000; dispatchEvent(new Event('focus')); });
    await p.waitForFunction(() => window.__checks.length === 3, null, { timeout: 5000 });
    console.log('PASS update recheck: every 30 minutes and on return, quiet, shows the update button');
  } finally { await browser.close(); }
  process.exit(0);
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
