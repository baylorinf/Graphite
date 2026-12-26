'use strict';
require('./isolate.cjs');
// When Graphite starts, the Claude Code kit files that are already installed are brought up to date from the app,
// so the chat watcher can't fall behind the chat panel (an old watcher dropped attached screenshots).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');

test('installed kit files are refreshed at startup, nothing new is installed', async () => {
  const repo = path.join(__dirname, '..');
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'graphite-kit-'));
  const claude = path.join(tmp, 'claude'), vault = path.join(tmp, 'vault');
  const shipChat = path.join(repo, 'extensions/claude-code/skills/graphite-chat');
  const watch = path.join(claude, 'skills/graphite-chat/scripts/watch.js');
  // graphite-chat is installed but stale; the user added a file of their own; graphite-import was never installed.
  await fs.mkdir(path.dirname(watch), { recursive: true });
  await fs.copyFile(path.join(shipChat, 'SKILL.md'), path.join(claude, 'skills/graphite-chat/SKILL.md'));
  await fs.writeFile(watch, '// old watcher\n');
  await fs.writeFile(path.join(claude, 'skills/graphite-chat/mine.md'), 'my notes\n');
  const hook = path.join(claude, 'hooks/graphite/graphite-inbox.js');
  await fs.mkdir(path.dirname(hook), { recursive: true });
  await fs.writeFile(hook, '// old hook\n');
  await fs.writeFile(path.join(claude, 'settings.json'), '{"theme":"dark"}\n');

  process.env.GRAPHITE_CLAUDE_DIR = claude;
  const server = require(path.join(repo, 'server.js'));
  await server.start({ vault });
  const wait = async check => { for (let i = 0; i < 100 && !(await check()); i++) await new Promise(r => setTimeout(r, 50)); };
  const shipped = await fs.readFile(path.join(shipChat, 'scripts/watch.js'), 'utf8');
  await wait(async () => (await fs.readFile(watch, 'utf8')) === shipped);

  assert.equal(await fs.readFile(watch, 'utf8'), shipped, 'stale watcher replaced');
  assert.match(shipped, /ev\.image/, 'the shipped watcher passes screenshots on');
  assert.equal(await fs.readFile(hook, 'utf8'), await fs.readFile(path.join(repo, 'extensions/claude-code/hooks/graphite-inbox.js'), 'utf8'), 'installed hook refreshed');
  assert.equal(await fs.readFile(path.join(claude, 'skills/graphite-chat/mine.md'), 'utf8'), 'my notes\n', 'own files kept');
  await assert.rejects(fs.access(path.join(claude, 'skills/graphite-import')), 'skills never installed stay uninstalled');
  await assert.rejects(fs.access(path.join(claude, 'hooks/graphite/brain-autoupdate.js')), 'hooks never installed stay uninstalled');
  assert.equal(await fs.readFile(path.join(claude, 'settings.json'), 'utf8'), '{"theme":"dark"}\n', 'settings untouched');
  process.exit(0); // the server keeps watchers open
});
