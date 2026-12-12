// Browser regression for AI defaults, the two setup paths and web-only settings.
// Everything, including framework detection and provider tests, is served locally.
require('./isolate.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require(process.env.GRAPHITE_PLAYWRIGHT || path.join(process.env.USERPROFILE || '', '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));
const chrome = process.env.GRAPHITE_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

async function main() {
  const vault = await fs.mkdtemp(path.join(process.env.GRAPHITE_TEST_ISOLATED, 'vault-'));
  await fs.writeFile(path.join(vault, 'Example.md'), '# Example');
  const port = await require('../server.js').start({ vault });
  const origin = 'http://127.0.0.1:' + port;
  const browser = await chromium.launch({ executablePath: chrome, headless: true, args: ['--disable-background-networking'] });
  const errors = [], requests = [];
  async function open(ai, { web = false, labs = false, width = 1280, lang = 'zh-CN' } = {}) {
    const ctx = await browser.newContext({ viewport: { width, height: 840 } });
    await ctx.route('**/*', r => {
      const url = r.request().url();
      if (!url.startsWith(origin + '/')) return r.abort();
      if (url.endsWith('/api/frameworks')) {
        if (web) errors.push('web requested a local framework');
        return r.fulfill({ json: { dsh: { found: true, version: 'test' }, codex: { found: false, reason: 'notInstalled' } } });
      }
      if (url.endsWith('/api/ai')) {
        const body = r.request().postDataJSON();
        requests.push([body.task, body.provider]);
        return r.fulfill({ json: { ok: true, models: ['test-model'] } });
      }
      return r.continue();
    });
    await ctx.addInitScript(({ ai, web, labs, lang }) => {
      if (web) window.GRAPHITE_CLOUD = { ai: { provider: 'openai' } };
      localStorage.setItem('mo:lang', JSON.stringify(lang));
      localStorage.setItem('mo:labs', JSON.stringify(labs));
      localStorage.setItem('mo:ai', JSON.stringify(ai));
    }, { ai, web, labs, lang });
    const p = await ctx.newPage();
    p.setDefaultTimeout(5000);
    p.on('pageerror', e => errors.push(e.message));
    await p.goto(origin, { waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => !!window.app?.commands);
    await p.evaluate(() => import('/settings.js').then(m => m.openSettings('ai')));
    await p.locator('.ai-defaults').waitFor();
    assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('mo:ai'))), ai, 'opening settings must not migrate or replace saved choices');
    return p;
  }
  const choose = async (p, selector, value) => {
    await p.locator(selector + ' .aip-btn').click();
    await p.locator('.aip-pop [data-v="' + value + '"]').click();
  };
  const choices = (p, jobs) => p.evaluate(js => js.map(j => window.myobsidianAI.choice(j)), jobs);
  const noOverflow = async p => assert.ok(await p.locator('.settings-content').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  try {
    const p = await open({
      keys: { anthropic: 'fake-one', openai: 'fake-two', deepseek: 'fake-three' },
      use: { check: 'anthropic', quiz: 'off', brief: 'openai', chat: 'dsh', summary: 'anthropic' },
      jobModels: { plan: { anthropic: 'kept-model' } },
    });
    assert.equal(await p.locator('[data-ai-job]').count(), 13);
    assert.equal(await p.locator('.ai-section[open]').count(), 0);
    assert.equal(await p.locator('.ai-settings .aip-btn:visible').count(), 2);
    assert.deepEqual(requests, []);
    await noOverflow(p);
    if (process.env.GRAPHITE_AI_UI_PREVIEW) await p.locator('.settings-box').screenshot({ path: process.env.GRAPHITE_AI_UI_PREVIEW });
    const quick = '[data-ai-default="quick"]', files = '[data-ai-default="files"]';
    const list = ['check', 'quiz', 'exam', 'brief', 'plan', 'mock', 'chat', 'summary'];
    await choose(p, quick, 'openai');
    assert.deepEqual(await choices(p, list), ['openai', 'off', 'openai', 'openai', 'anthropic', 'anthropic', 'dsh', 'anthropic']);
    await choose(p, quick, 'deepseek');
    assert.deepEqual(await choices(p, list), ['deepseek', 'off', 'deepseek', 'openai', 'anthropic', 'anthropic', 'dsh', 'anthropic']);
    await choose(p, files, 'openai');
    assert.deepEqual(await choices(p, ['chat', 'code', 'import', 'inbox', 'summary']), ['openai', 'openai', 'openai', 'openai', 'anthropic']);
    assert.equal(await p.evaluate(() => window.myobsidianAI.modelFor('plan', 'anthropic')), 'kept-model');
    await p.locator('[data-ai-section="jobs"] > summary').press('Enter');
    await p.locator('[data-ai-job="brief"] .ai-reset').click();
    await choose(p, '[data-ai-job="check"]', 'openai');
    assert.deepEqual(await choices(p, ['brief', 'check', 'exam']), ['deepseek', 'openai', 'deepseek']);
    console.log('PASS two defaults, exceptions, disabled tasks, hidden mock, model and reset');

    const exam = '[data-ai-job="exam"]';
    await choose(p, exam, 'gemini');
    const focused = p.locator('[data-provider="gemini"] input[type="password"]:focus');
    assert.ok(await focused.isVisible());
    await focused.fill('fake-test');
    await p.locator('.ai-return').click();
    assert.ok(await p.locator(exam + ' .aip-btn:focus').isVisible());
    assert.deepEqual(await choices(p, ['exam']), ['deepseek']);
    await p.locator(exam + ' .aip-btn').press('Enter');
    assert.equal(await p.locator('.aip-pop [data-v="gemini"].is-locked').count(), 0);
    await p.keyboard.press('ArrowDown');
    await p.keyboard.press('Escape');
    assert.ok(await p.locator(exam + ' .aip-btn:focus').isVisible());
    await choose(p, files, 'codex');
    assert.ok(await p.locator('[data-fw-path="codex"]:focus').isVisible());
    await p.locator('[data-fw-path="codex"]').fill('example-cli');
    await p.locator('[data-fw-path="codex"]').press('Tab');
    await p.locator('.ai-return').click();
    assert.deepEqual(await choices(p, ['chat']), ['openai']);
    await p.evaluate(async () => {
      (await import('/settings.js')).closeSettings();
      (await import('/studyai.js')).planDialog();
    });
    await p.locator('.ai-plan [data-f="exam"]').fill('Keep this plan');
    await choose(p, '.ai-plan', 'qwen');
    await p.locator('[data-provider="qwen"] input[type=password]').click();
    await p.keyboard.press('Escape');
    assert.equal(await p.locator('.ai-plan [data-f="exam"]').inputValue(), 'Keep this plan');
    await choose(p, '.ai-plan', 'qwen');
    await p.locator('.ai-return').click();
    assert.equal(await p.locator('.settings-modal:visible').count(), 0);
    assert.ok(await p.locator('.ai-plan .aip-btn:focus').isVisible());
    await p.context().close();
    console.log('PASS adding a key or locating a framework returns to the originating task with no automatic provider change');

    const q = await open({}, { width: 390, labs: true });
    assert.equal(await q.locator('[data-ai-job="mock"]').count(), 1);
    await noOverflow(q);
    await choose(q, quick, 'custom');
    assert.ok(await q.locator('[data-provider="custom"] input[placeholder^="https://"]:focus').isVisible());
    await noOverflow(q);
    await q.locator('.ai-return').click();
    await q.locator('[data-ai-section="jobs"] > summary').click();
    await noOverflow(q);
    await q.context().close();
    console.log('PASS mobile layout, lab controls, custom endpoint setup');

    const w = await open({ keys: { openai: 'cloud' }, use: { check: 'openai', chat: 'openai' } }, { web: true, lang: 'en' });
    assert.equal(await w.locator('.fw-list, [data-ai-section="local"]').count(), 0);
    await w.locator(quick + ' .aip-btn').click();
    assert.equal(await w.locator('.aip-pop [data-v="dsh"], .aip-pop [data-v="claude-code"]').count(), 0);
    await w.keyboard.press('Escape');
    await w.locator('[data-ai-section="keys"] > summary').click();
    assert.equal(await w.locator('[data-provider="openai"] input[type=password]').inputValue(), '');
    assert.deepEqual(await choices(w, ['check', 'chat']), ['openai', 'openai']);
    assert.deepEqual(errors, []);
    assert.ok(requests.every(([task, provider]) => task === 'test' && provider === 'gemini'));
    console.log('PASS cloud account, no local tool or credential exposure');
  } finally {
    await browser.close();
  }
}
main().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
