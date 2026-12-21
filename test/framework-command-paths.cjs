'use strict';
// Exercise the real event decoder and allow/skip checks without running a command.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { PassThrough } = require('node:stream');
const { EventEmitter } = require('node:events');
const childProcess = require('node:child_process');

test('Windows command paths reported by local frameworks', { skip: process.platform !== 'win32' }, async t => {
  const cwd = String.raw`D:\Notes\Vault`;
  const allow = { roots: [cwd], skip: ['Private'] };
  const rel = String.raw`Mathematical Analysis\教材\MA1.pdf`;
  const full = path.join(cwd, rel);
  const shell = String.raw`C:\Program Files\Tools\pwsh.exe`;
  let event, launched;
  // Codex 0.177.3 displays each quoted argument with its own extra escaping,
  // on top of the JSON encoding of the entire item.started event.
  const codex = command => ({ type: 'item.started', item: { type: 'command_execution',
    command: JSON.stringify(shell) + ' -NoProfile -Command ' + JSON.stringify(command) } });
  const dsh = command => ({ type: 'tool_call', tool: 'pwsh', input: { command } });
  t.mock.method(childProcess, 'spawn', (_, args) => {
    const child = Object.assign(new EventEmitter(), {
      stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), exitCode: 0,
    });
    process.nextTick(() => {
      if (args.includes('--version')) child.stdout.write('0.177.3\n');
      else {
        launched = args;
        const done = event.item ? { type: 'turn.completed' } : { type: 'final', text: 'ok' };
        child.stdout.write(JSON.stringify(event) + '\n' + JSON.stringify(done) + '\n');
      }
      child.emit('close', 0);
    });
    return child;
  });
  const fw = require('../frameworks')({ HttpError: Error });
  const run = (ev, image) => {
    event = ev;
    const id = ev.item ? 'codex' : 'dsh';
    return fw.run(id, { cwd, allow, prompt: 'Read the selected file', image, paths: { [id]: process.execPath } });
  };
  // Detection still verifies executable names and existence, independently of the mocked launch.
  for (const id of ['codex', 'dsh']) fw.FRAMEWORKS[id].names = /^node\.exe$/i;
  const blocked = (ev, target) => assert.rejects(run(ev), e =>
    e.code === 'outside' && e.detail === target && e.access.operation === 'commandPath');

  await t.test('relative PDF with a space and Chinese names, single and double quotes', async () => {
    await run(codex("Get-Content -LiteralPath '" + rel + "'"));
    await run(codex('Get-Content -LiteralPath "' + rel + '"'));
    await run(codex("Get-Content -LiteralPath '.\\" + rel + "'"));
    await run(codex("Get-Content -LiteralPath '" + rel.replaceAll('\\', '/') + "'"));
    await run(codex("Get-Content -LiteralPath '" + full + "'"));
  });
  await t.test('a JS regex in the command is not a filesystem path', async () => {
    const script = 'node -e "const names=[...String(123).matchAll(/(\\w+)\\g)].reduce((acc,v)=>acc,[]); console.log(names)"';
    await run(codex(script));
    await run(dsh(script));
  });
  await t.test('a web address is not drive S:, and a doubled-backslash regex is not a network path', async () => {
    for (const cmd of ['Invoke-WebRequest https://example.com/x -OutFile out.html', 'curl.exe -s "https://example.com/a/b"',
      String.raw`$t -split '\\s\\S'`, String.raw`node -e "[...t.matchAll(/\\s\\S]*?)endobj\\gm)]"`]) {
      await run(codex(cmd)); await run(dsh(cmd));
    }
  });
  await t.test("reading the program's own skills and settings is not the user's data", async () => {
    const home = require('node:os').homedir();
    await run(codex("Get-Content '" + path.join(home, '.agents', 'skills', 'obsidian-import', 'SKILL.md') + "'"));
    await run(codex("Get-Content '" + path.join(home, '.codex', 'config.toml') + "'"));
    await run(dsh("Get-Content '" + path.join(home, '.dsh', 'settings.json') + "'"));
    // …but another program's folder, or the rest of the home folder, still is.
    await blocked(codex("Get-Content '" + path.join(home, '.dsh', 'settings.json') + "'"), path.join(home, '.dsh', 'settings.json'));
    await blocked(codex("Get-Content '" + path.join(home, 'Documents', 'x.md') + "'"), path.join(home, 'Documents', 'x.md'));
  });
  await t.test('nested string literals keep escaped separators inside the relative path', async () => {
    const cmd = 'python -c "open(' + "'" + rel.replaceAll('\\', '\\\\') + "'" + ')"';
    await run(codex(cmd));
    await run(dsh(cmd));
  });
  await t.test('Codex forwards a native image and keeps the question on stdin', async () => {
    const image = '.obsidian/graphite/clips/MA1-p38-fixture.png';
    await run(codex("Get-Content -LiteralPath '" + rel + "'"), image);
    assert.deepEqual(launched.slice(-3), ['--image=' + image, '--', '-']);
  });
  await t.test('a genuine network path is still outside, even with identical trailing names', async () => {
    const unc = String.raw`\\教材\MA1.pdf`;
    await blocked(codex("Get-Content '" + unc + "'"), path.resolve(unc));
    await blocked(dsh("Get-Content '" + unc + "'"), path.resolve(unc));
    const share = String.raw`\\server\share\MA1.pdf`;
    await blocked(codex('Get-Content ' + share), share);
  });
  await t.test('drive root, sibling folder and multiple arguments stay bounded', async () => {
    const other = String.raw`D:\Notes\Vault-copy\MA1.pdf`;
    await blocked(codex("Get-ChildItem 'D:\\'"), 'D:\\');
    await blocked(codex("Get-Content '" + rel + "'; Get-Content '" + other + "'"), other);
    await blocked(codex('Get-Content D:\\Notes\\Vault\\first.pdf ' + other), other);
  });
  await t.test('check relative traversal and skipped folders against the full path', async () => {
    await blocked(codex("Get-Content '..\\outside.pdf'"), path.resolve(cwd, '..\\outside.pdf'));
    await blocked(codex("Get-Content 'Mathematical Analysis\\Private\\MA1.pdf'"),
      path.resolve(cwd, 'Mathematical Analysis\\Private\\MA1.pdf'));
    await blocked(codex("Get-Content 'Private\\MA1.pdf'"), path.resolve(cwd, 'Private\\MA1.pdf'));
  });
});
