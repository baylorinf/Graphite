'use strict';
require('./isolate.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const repo = path.resolve(__dirname,'..');
const root = process.env.GRAPHITE_TEST_ISOLATED;
const failures = [];
async function main() {
  const {_electron} = require(process.env.GRAPHITE_PLAYWRIGHT || path.join(process.env.USERPROFILE,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));
  const vault = path.join(root,'vault');
  await fs.mkdir(vault);
  for (const [file,value] of [['Hello.md','# Hello'],['first.cpp','// first'],['second.cpp','// second'],['third.cpp','// third'],['loop.py','# loop']]) {
    await fs.writeFile(path.join(vault,file),value);
  }
  const hold=path.join(root,'hold.js');await fs.writeFile(hold,'new Promise(()=>{})');
  const packaged=process.env.GRAPHITE_TEST_EXE;
  const app=await _electron.launch({executablePath:packaged||require('electron'),args:[...(packaged?[]:[repo]),'--selftest','--selftest-hidden','--disable-background-timer-throttling','--selftest-eval-file='+hold,'--update-folder='+root,'--update-repo=disabled','--vault='+vault,'--user-data-dir='+path.join(root,'profile')]});
  try {
    const page=await app.firstWindow();page.setDefaultTimeout(6500);
    await page.waitForFunction(()=>window.app?.commands);
    const check=async (name,fn)=>{try{await fn();console.log('PASS '+name);}catch(e){failures.push(name);console.log('FAIL '+name+' '+e.message.slice(0,300));}};
    for(const project of [false,true]) {
      const title=project?'workbench':'source';
      if(project){
        await page.evaluate(()=>window.app.commands.executeCommandById('code-workbench'));
        await page.locator('#code-workbench [data-wb=vault]').click();
      }
      const open=async file=>{
        await page.locator(project?'#code-workbench [data-node="'+file+'"]':'#tree [data-path="'+file+'"]').click();
        await page.waitForFunction(({project,file})=>project?document.querySelector('#code-workbench .wb-file')?.textContent===file:document.querySelector('#code-editor .CodeMirror')?.CodeMirror.getOption('screenReaderLabel')===file,{project,file});
      };
      await open('first.cpp');
      const editor=page.locator(project?'#code-workbench .CodeMirror':'#code-editor .CodeMirror');
      const popup=page.locator('.ci-pop .ci-item.is-active');
      const reset=async (left,right='')=>{
        if(await popup.count())await page.keyboard.press('Escape');
        await editor.evaluate((el,[left,right])=>{const cm=el.CodeMirror;cm.setValue(left+right);cm.focus();cm.setCursor(cm.posFromIndex(left.length));},[left,right]);
      };
      const value=()=>editor.evaluate(el=>el.CodeMirror.getValue());
      const key=k=>page.keyboard.press(k);
      const type=t=>page.keyboard.type(t,{delay:30});
      await check(title+' nested C++ blocks remain balanced while typing',async()=>{
        await reset('');await type('int main() {');await key('Enter');await type('if (ok) {');
        await key('Enter');await type('work();');await key('Enter');
        assert.equal(await value(),'int main() {\n    if (ok) {\n        work();\n        \n    }\n}');
        assert.equal(await editor.evaluate(el=>el.CodeMirror.getCursor().ch),8);
      });
      await check(title+' Python else aligns with its matching nested if',async()=>{
        await open('loop.py');await reset('if ready:\n    if ok:\n        run()\n        else');
        await type(':');await key('Enter');assert.equal(await value(),'if ready:\n    if ok:\n        run()\n    else:\n        ');
        await open('first.cpp');
      });
      await check(title+' completion cannot erase intervening source after End',async()=>{
        await reset('std::','; keep_existing();');
        await type('so'); await popup.waitFor(); await key('End'); await key('Enter');
        assert.equal(await value(),'std::so; keep_existing();\n');
      });
      await check(title+' navigating away from generated indentation does not edit the file',async()=>{
        await reset('void f() {','}');await key('Enter');
        const initial=await value();await key('ArrowDown');await key('End');assert.equal(await value(),initial);
        await type(';');assert.equal(await value(),'void f() {\n\n};');
        await reset('void f() {\n    ','\n}');await key('ArrowDown');await key('End');await type(';');
        assert.equal(await value(),'void f() {\n    \n};');
      });
      await check(title+' overlapping indentation deletions never eat the following identifier',async()=>{
        await reset('    ','keep_this();');
        await editor.evaluate(el=>el.CodeMirror.setSelections([2,4].map(ch=>({anchor:{line:0,ch},head:{line:0,ch}}))));
        await key('Backspace');assert.equal(await value(),'keep_this();');
        await key('Control+z');assert.equal(await value(),'    keep_this();');
        assert.deepEqual(await editor.evaluate(el=>el.CodeMirror.listSelections().map(r=>[r.anchor.ch,r.head.ch])),[[2,2],[4,4]]);
      });
      await check(title+' manual opening bracket while suggestions are visible',async()=>{
        await reset('std::');await type('so');await popup.waitFor();await type('(');
        assert.equal(await value(),'std::so()');
        assert.equal(await editor.evaluate(el=>el.CodeMirror.getCursor().ch),8);
      });
      await check(title+' completion function closer can be typed over',async()=>{
        await reset('std::');await type('so');await popup.waitFor();await key('Enter');
        assert.equal(await value(),'std::sort()');await type('a, b)');
        assert.equal(await value(),'std::sort(a, b)');
      });
      await check(title+' completion cannot collapse multiple cursors into one',async()=>{
        await reset('std::',';\nstd::;');await type('so');await popup.waitFor();
        await editor.evaluate(el=>{const cm=el.CodeMirror;cm.setSelections([{anchor:{line:0,ch:7},head:{line:0,ch:7}},{anchor:{line:1,ch:5},head:{line:1,ch:5}}],0);});
        await key('Enter');
        assert.equal(await editor.evaluate(el=>el.CodeMirror.listSelections().length),2);
        assert.equal(await value(),'std::so\n;\nstd::\n;');
      });
      await check(title+' IME commits Chinese text once while completing',async()=>{
        await reset('std::',';');await type('so');await popup.waitFor();
        const protocol=await page.context().newCDPSession(page);
        try {
          await protocol.send('Input.imeSetComposition',{text:'bian',selectionStart:4,selectionEnd:4});
          await protocol.send('Input.insertText',{text:'变量'});
          assert.equal(await value(),'std::so变量;');
          assert.equal(await popup.count(),0);
        } finally {await protocol.detach();}
      });
      if(project){
        const active=()=>page.locator('#code-workbench .wb-file').textContent();
        await open('second.cpp');await open('third.cpp');
        await editor.evaluate(el=>el.CodeMirror.focus());
        await check('project tab navigation stays in Code mode',async()=>{
          await key('Control+PageUp'); assert.equal(await active(),'second.cpp');
          await key('Control+PageDown');assert.equal(await active(),'third.cpp');
          await key('Control+Tab');assert.equal(await active(),'second.cpp');
          await key('Control+Tab');assert.equal(await active(),'third.cpp');
          await page.keyboard.down('Control');
          try {
            await key('Tab');assert.equal(await active(),'second.cpp');
            await key('Tab');assert.equal(await active(),'first.cpp');
            await key('Shift+Tab');assert.equal(await active(),'second.cpp');
          } finally {await page.keyboard.up('Control');}
        });
        await check('project close lets the user keep unsaved input',async()=>{
          await open('third.cpp');await reset('// unsaved content');
          page.once('dialog',d=>d.dismiss());await key('Control+w');
          assert.equal(await active(),'third.cpp');assert.equal(await value(),'// unsaved content');
        });
        await check('closing a clean source leaves its neighbor and the workbench open',async()=>{
          await open('second.cpp');await editor.evaluate(el=>el.CodeMirror.focus());
          await key('Control+F4');
          await page.waitForFunction(()=>document.body.classList.contains('mode-code') &&
            document.querySelector('#code-workbench .wb-file')?.textContent==='third.cpp');
          assert.equal(await value(),'// unsaved content');
        });
      }
    }
  } finally {await app.close();}
  assert.deepEqual(failures,[]);
}
main().catch(e=>{console.error(e.message);process.exit(1);});
