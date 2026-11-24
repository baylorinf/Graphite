'use strict';
// Expected text, selection direction, tab width and tab policy captured on VS Code for Windows.
require('./isolate.cjs');
const fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const fixtures=require('./editor-parity-cases.json');
const repo=path.resolve(process.argv[2]||path.join(__dirname,'..')),root=process.env.GRAPHITE_TEST_ISOLATED;
const mapping={Ctrl:'Control',Alt:'Alt',Shift:'Shift',Up:'ArrowUp',Down:'ArrowDown',Left:'ArrowLeft',Right:'ArrowRight','/':'Slash'};
const asKey=key=>key.split('-').map(s=>mapping[s]||s).join('+');
async function main(){
  const {_electron}=require(process.env.GRAPHITE_PLAYWRIGHT||path.join(process.env.USERPROFILE,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));
  const vault=path.join(root,'vault');await fs.mkdir(vault);await fs.writeFile(path.join(vault,'Hello.md'),'# Hello');
  const cases=fixtures.cases.map((c,i)=>({...c,file:'case'+String(i).padStart(3,'0')+'.'+c.ext})).filter(c=>!process.env.GRAPHITE_PARITY_FILTER||new RegExp(process.env.GRAPHITE_PARITY_FILTER).test(c.id));
  for(const c of cases)await fs.writeFile(path.join(vault,c.file),c.value);
  const hold=path.join(root,'hold.js');await fs.writeFile(hold,'new Promise(()=>{})');
  const packaged = process.env.GRAPHITE_TEST_EXE;
  const app=await _electron.launch({executablePath:packaged || require('electron'),args:[...(packaged ? [] : [repo]),'--selftest','--selftest-hidden','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows','--selftest-eval-file='+hold,'--update-folder='+root,'--update-repo=disabled','--vault='+vault,'--user-data-dir='+path.join(root,'profile')],env:{...process.env}});
  const rows=[];
  try{
    const p=await app.firstWindow();p.setDefaultTimeout(9000);
    await p.waitForFunction(()=>window.app?.commands&&window.myobsidianDesktop?.codeRun);
    // Two normal product entry points. Separate copies keep edited vault files from changing workbench input.
    const surface=process.env.GRAPHITE_PARITY_SURFACE||'source',project=surface==='project';
    if(project){await p.evaluate(()=>window.app.commands.executeCommandById('code-workbench'));await p.locator('#code-workbench [data-wb=vault]').click();}
    const sel=project?'#code-workbench .CodeMirror':'#code-editor .CodeMirror';
    for(const c of cases){
      const trigger=project?'#code-workbench [data-node="'+c.file+'"]':'#tree [data-path="'+c.file+'"]';
      await p.locator(trigger).evaluate(el=>el.click());
      await p.waitForFunction(({sel,c,project})=>{
        const cm=document.querySelector(sel)?.CodeMirror;
        return cm&&cm.getValue()===c.value&&(project?document.querySelector('#code-workbench .wb-file')?.textContent===c.file:cm.getOption('screenReaderLabel')===c.file);
      },{sel,c,project});
      await p.locator(sel).evaluate((el,sels)=>{
        const cm=el.CodeMirror;cm.focus();cm.setSelections(sels.map(([a,b,x=a,y=b])=>({anchor:{line:a,ch:b},head:{line:x,ch:y}})));
      },c.sel);
      for(const key of c.keys){
        if(key.startsWith('Text:'))await p.keyboard.type(key.slice(5),{delay:25});
        else if(key.startsWith('Physical:'))await p.keyboard.press(key==='Physical:{'?'Shift+BracketLeft':'Shift+BracketRight');
        else if(key.startsWith('Paste:'))await p.locator(sel).evaluate((el,text)=>{
          const data=new DataTransfer();data.setData('text/plain',text);
          el.CodeMirror.getInputField().dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));
        },key.slice(6));
        else await p.keyboard.press(asKey(key));
      }
      const actual=await p.locator(sel).evaluate(el=>{const cm=el.CodeMirror;return {value:cm.getValue(),sel:cm.listSelections().map(x=>[x.anchor.line,x.anchor.ch,x.head.line,x.head.ch]),tabSize:cm.getOption('tabSize'),insertSpaces:!cm.getOption('indentWithTabs')};});
      if(JSON.stringify(actual)!==JSON.stringify(c.expected))rows.push({id:c.id,actual,expected:c.expected});
    }
    if(process.env.GRAPHITE_PARITY_OUTPUT)await fs.writeFile(process.env.GRAPHITE_PARITY_OUTPUT,JSON.stringify(rows,null,2));
    console.log(surface+': '+(cases.length-rows.length)+'/'+cases.length+' match VS Code '+fixtures.vscode+'.');
    if(rows.length)console.log(rows.map(r=>r.id).join(' | '));
    assert.equal(rows.length,0);
  }finally{await app.close();}
}
main().catch(e=>{console.error(e.message);process.exit(1);});
