// node test/review-queues.cjs — real browser, isolated vault, no model or remote service.
require('./isolate.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require(process.env.GRAPHITE_PLAYWRIGHT || path.join(process.env.USERPROFILE || '', '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));

async function main() {
  const vault = await fs.mkdtemp(path.join(process.env.GRAPHITE_TEST_ISOLATED, 'review-'));
  const note = '最短路径.md';
  await fs.writeFile(path.join(vault, note), Array.from({ length: 11 }, (_, i) => 'Question ' + (i + 1) + ' :: Answer ' + (i + 1)).join('\n'));
  await fs.writeFile(path.join(vault, 'Other.md'), 'Other question :: Answer');
  await fs.writeFile(path.join(vault, 'Ignored.md'), '---\nreview: false\n---\nIgnored question :: Answer');
  const port = await require('../server.js').start({ vault });
  const origin = 'http://127.0.0.1:' + port;
  const browser = await chromium.launch({ executablePath: process.env.GRAPHITE_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  try {
    const p = await browser.newPage({ viewport: { width: 1260, height: 820 } });
    p.setDefaultTimeout(7000);
    const errors = [], ai = [];
    p.on('pageerror', err => errors.push(err.message));
    await p.route('**/*', route => {
      const url = route.request().url();
      if (url.startsWith(origin + '/api/ai')) {
        ai.push(url);
        return route.fulfill({ json: { questions: [] } });
      }
      return url.startsWith(origin + '/') ? route.continue() : route.abort();
    });
    await p.addInitScript(() => {
      localStorage.setItem('mo:lang', JSON.stringify('zh-CN'));
      localStorage.setItem('mo:ai', JSON.stringify({ keys: { deepseek: 'fixture' }, use: { quiz: 'deepseek', brief: 'off' } }));
    });
    await p.goto(origin, { waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => typeof window.__moFlush === 'function');
    const initial = await p.evaluate(async path => {
      const R = await import('/review.js');
      await R.whenReady();
      const cards = {};
      for (const source of [path, 'Other.md', 'Ignored.md']) {
        for (const { id } of R.cardsFor(source).slice(0, 3))
          cards[id] = { interval: 1, reps: 1, due: R.today(), last: R.today() - 1, path: source };
      }
      return { cards };
    }, note);
    assert.equal(Object.keys(initial.cards).length, 5);
    const file = path.join(vault, '.obsidian/myobsidian/review.json');
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, JSON.stringify(initial));
    const openPage = async () => {
      await p.evaluate(async () => (await import('/review.js')).reloadReview());
      await p.locator('#review-btn').click();
      await p.locator('.review-queues').waitFor();
    };
    const current = () => p.locator('.review-session .review-q').innerText().then(s => s.trim());
    const rate = async (rating = 3) => {
      await p.locator('.review-show').click();
      await p.locator('.review-rate[data-r="' + rating + '"]').click();
    };
    const counts = () => p.evaluate(async () => {
      const R = await import('/review.js');
      return [R.dueCount(), R.stats().newToday, R.todaysQueue().length];
    });
    await openPage();
    const single = p.locator('[data-review-path="' + note + '"]');
    assert.deepEqual(await counts(), [4, 8, 12]);
    const limited = await p.evaluate(async () => {
      const R = await import('/review.js');
      R.setReviewSettings({ newPerDay: 0 });
      const result = [R.dueCount(), R.stats().newToday, R.todaysQueue().length];
      R.setReviewSettings({ newPerDay: 10 });
      return result;
    });
    assert.deepEqual(limited, [4, 0, 4], 'a zero daily limit affects new cards only');
    assert.equal(await single.innerText(), '复习 3 题');
    assert.equal(await p.locator('[data-start-new]').innerText(), '学 8 道新题');
    for (const width of [320, 780, 1260]) {
      await p.setViewportSize({ width, height: 800 });
      assert.ok(await p.locator('#review-view').evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'review overflow at ' + width);
    }
    await single.click();
    assert.equal(await current(), 'Question 1');
    await rate();
    assert.equal(await current(), 'Question 2');
    await p.keyboard.press('Escape');
    await p.evaluate(async () => (await import('/review.js')).flushReview());
    await p.reload({ waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => typeof window.__moFlush === 'function');
    if (!await p.locator('.review-queues').isVisible()) await openPage();
    assert.equal(await single.innerText(), '复习 2 题');
    await single.click();
    assert.equal(await current(), 'Question 2');
    await rate(1);
    await p.locator('.review-x').click();
    await single.click();
    assert.equal(await current(), 'Question 3', 'Again stays behind unanswered questions');
    await rate();
    assert.equal(await current(), 'Question 2');
    await rate();
    await p.locator('.review-close').click();
    assert.deepEqual(await counts(), [1, 8, 9]);
    assert.deepEqual(ai, []);
    await p.locator('[data-both]').click();
    assert.equal(await current(), 'Other question');
    await p.locator('.review-x').click();
    const launched = await p.evaluate(async () => {
      const R = await import('/review.js');
      window.events = [];
      return R.startDueReview({ onDone: c => window.events.push(c.q), onClose: () => window.events.push('close') });
    });
    assert.equal(launched, true);
    await rate();
    await p.locator('.review-close').click();
    assert.deepEqual(await p.evaluate(() => window.events), ['Other question', 'close']);
    assert.equal(await p.evaluate(async () => (await import('/review.js')).startDueReview()), false);
    assert.deepEqual(await counts(), [0, 8, 8]);
    assert.equal(await p.locator('.review-session').count(), 0);
    await p.locator('[data-start-new]').click();
    assert.equal(await current(), 'Question 4');
    await rate();
    await p.locator('.review-x').click();
    assert.deepEqual(await counts(), [0, 7, 7]);
    assert.deepEqual(ai, []);
    await p.locator('[data-check="' + note + '"]').click();
    await p.locator('.review-show').waitFor();
    assert.equal(ai.length, 1, 'the separate quiz remains able to request new questions');
    await p.locator('.review-x').click();
    await p.evaluate(async path => {
      const R = await import('/review.js');
      for (const card of R.cardsFor(path)) {
        R.rate(card, 3);
        R.setDue(card.id, R.today());
      }
      await R.flushReview();
      await R.startDueReview({ path });
    }, note);
    assert.match(await p.locator('.review-progress').innerText(), /1\s*\/\s*11/, 'scheduled reviews have no eight-card quiz cap');
    await p.locator('.review-show').click();
    const question = await current();
    await p.locator('.review-source [data-open]').click();
    assert.equal(await p.locator('.review-session').count(), 0);
    await p.locator('[data-review-return]').click();
    assert.equal(await current(), question);
    assert.ok(await p.locator('.review-a').isVisible());
    assert.equal(ai.length, 1);
    assert.deepEqual(errors, []);
    console.log('PASS review queues, restart, repeated cards, daily limit, isolated quiz, source return and layout');
  } finally { await browser.close(); }
}

main().then(() => process.exit(0), err => { console.error(err); process.exit(1); });
