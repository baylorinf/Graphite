'use strict';
require('./isolate.cjs');
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');

async function main() {
  const { _electron } = require(process.env.GRAPHITE_PLAYWRIGHT || path.join(process.env.USERPROFILE, '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));
  const root = process.env.GRAPHITE_TEST_ISOLATED;
  const repo = path.resolve(process.argv[2] || path.join(__dirname, '..'));
  const vault = path.join(root, 'vault');
  const sample = 'red Red redwood red\nitem11 item22';
  await fs.mkdir(vault);
  await fs.writeFile(path.join(vault, 'Hello.md'), '# Hello');
  for (const file of ['source.cpp','work.cpp','other.cpp']) await fs.writeFile(path.join(vault, file), sample);
  const hold = path.join(root, 'hold.js');
  await fs.writeFile(hold, 'new Promise(()=>{})');
  const packaged = process.env.GRAPHITE_TEST_EXE;
  const app = await _electron.launch({executablePath:packaged || require('electron'), args:[...(packaged ? [] : [repo]), '--selftest', '--selftest-hidden', '--disable-background-timer-throttling', '--selftest-eval-file='+hold, '--vault='+vault, '--user-data-dir='+path.join(root,'profile'), '--update-folder='+root, '--update-repo=disabled']});
  try {
    const p = await app.firstWindow();
    await p.waitForFunction(()=>window.app?.commands);
    for (const project of [false,true]) {
      const host = project ? '#code-workbench' : '#code-editor';
      const control = id => p.locator('#'+(project?'wb':'code')+'-find-'+id);
      const editor = p.locator(host+' .CodeMirror');
      const value = () => editor.evaluate(el=>el.CodeMirror.getValue());
      const cursor = () => editor.evaluate(el=>el.CodeMirror.getCursor('from').ch);
      if (project) {
        await p.evaluate(()=>window.app.commands.executeCommandById('code-workbench'));
        await p.locator(host+' [data-wb=vault]').click();
        await p.locator(host+' [data-node="work.cpp"]').click();
      } else await p.locator('#tree [data-path="source.cpp"]').click();
      await editor.waitFor();
      await editor.evaluate(el=>el.CodeMirror.focus());
      await p.keyboard.press('Control+f'); await control('text').fill('red');
      await control('case').click(); await control('word').click();
      await control('next').click(); assert.equal(await cursor(),16);
      await control('next').click(); assert.equal(await cursor(),0);
      await p.keyboard.press('Escape');
      await editor.evaluate(el=>el.CodeMirror.focus());
      await p.keyboard.press('Control+h');
      await control('regex').click(); await control('word').click();
      await control('text').fill('item([0-9]+)'); await control('replace').fill('row-$1');
      await control('replace-all').click();
      assert.equal(await value(),'red Red redwood red\nrow-11 row-22');
      await control('close').click(); await p.keyboard.press('Control+z'); assert.equal(await value(),sample);
      await p.keyboard.press('Control+h'); await control('text').fill('[');
      assert.match(await control('result').innerText(),/invalid|无效/i);
      await control('regex').click(); await control('text').fill('item11'); await control('replace').fill('saved');
      await control('replace-one').click(); assert.match(await value(),/saved item22/);
      await editor.evaluate(el=>el.CodeMirror.setOption('readOnly',true));
      await control('text').fill('saved'); await control('replace').press('Control+Alt+Enter');
      assert.match(await value(),/saved item22/);
      await editor.evaluate(el=>el.CodeMirror.setOption('readOnly',false));
      await editor.evaluate(el=>el.CodeMirror.setValue('😀\nx'));
      await control('regex').click(); await control('text').fill('(?=.)'); await control('replace').fill('>');
      await control('replace-all').click(); assert.equal(await value(),'>😀\n>x');
      await control('regex').click();
      await editor.evaluate(el=>el.CodeMirror.setValue('x'.repeat(20001)));
      await control('text').fill('x'); await control('replace').fill('Y'); await control('replace-all').click();
      assert.match(await control('result').innerText(),/20000/); assert.equal(await value(),'x'.repeat(20001));
      if (project) {
        await p.locator(host+' [data-node="other.cpp"]').click();
        await p.waitForFunction(()=>document.querySelector('#code-workbench .CodeMirror').CodeMirror.getValue().includes('red Red'));
        assert.equal(await value(),sample);
      }
      console.log('PASS '+host+' find options, wrap, regex capture, replace, undo, read-only and >20000 matches');
    }
  } finally {await app.close();}
}
main().catch(e=>{console.error(e.stack);process.exit(1);});
