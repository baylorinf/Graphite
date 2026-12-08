'use strict';
require('./isolate.cjs');
const fs=require('node:fs/promises');
const path=require('node:path');
const assert=require('node:assert/strict');
const root=process.env.GRAPHITE_TEST_ISOLATED;
const vault=path.join(root,'vault');
const repo=path.resolve(process.env.GRAPHITE_PRACTICE_BUILD || (!process.versions.electron && process.argv[2]) || path.join(__dirname,'..'));
const lang=process.env.GRAPHITE_PRACTICE_LANG || 'zh-CN';
const note='First operation :: A\nSecond operation :: B';
async function desktop(){
  const {app,BrowserWindow,session}=require('electron');
  app.setPath('userData',path.join(root,'electron'));
  app.disableHardwareAcceleration();await app.whenReady();
  const port=await require(path.join(repo,'server')).start({vault});
  const url='http://127.0.0.1:'+port;
  session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(r,cb)=>cb({cancel:new URL(r.url).origin!==url}));
  const win=new BrowserWindow({show:false,width:1050,height:800,webPreferences:{contextIsolation:true,nodeIntegration:false}});
  await win.loadURL(url);
}
async function drive(){
  const {_electron}=require(process.env.GRAPHITE_PLAYWRIGHT||path.join(process.env.USERPROFILE,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));
  await fs.mkdir(vault); await fs.writeFile(path.join(vault,'Practice.md'),note);
  const e=await _electron.launch({executablePath:require('electron'),args:[__filename],env:{...process.env,GRAPHITE_PRACTICE_BUILD:repo}});
  let p;
  try{
    p=await e.firstWindow();p.setDefaultTimeout(7000);
    await p.locator('#tree [data-path="Practice.md"]').waitFor();
    await p.evaluate(value=>{localStorage.setItem('mo:lang',JSON.stringify(value));localStorage.setItem('mo:labs','true');},lang); // these tools are experimental (Settings → General)
    const ui=name=>p.getByTestId('gp-'+name);
    const state=()=>p.evaluate(async()=> (await fetch('/api/practice-agents/state')).json());
    const open=async()=>{await p.locator('#ribbon [data-cmd=worked-practice]').click();await ui('topic').waitFor();};
    const conf=n=>p.locator('[data-testid=gp-confidence-option][value="'+n+'"]');
    await p.reload();await p.locator('#tree [data-path="Practice.md"]').waitFor();
    await open();
    assert.equal(await ui('topic').locator('option').count(),3);
    assert.match(await ui('topic').textContent(),lang.startsWith('zh')?/一元一次/:/Linear equations/);
    await ui('begin').click();await ui('answer').waitFor();assert.equal(await conf(95).isChecked(),false);
    await ui('answer').fill('6/2');assert(await ui('respond').isDisabled());
    await conf(25).check();
    await ui('close').click();await p.reload();await open();
    assert.equal(await ui('answer').inputValue(),'6/2');assert(await conf(25).isChecked());
    const respondRoute='**/api/practice-agents/respond*';
    await p.route(respondRoute,async route=>{
      const applied=await route.fetch();
      assert.equal(applied.status(),200);await route.abort('failed');
    },{times:1});
    await ui('respond').click();await ui('error').waitFor();await ui('retry').click();
    await ui('last').waitFor();assert.equal((await state()).calibration.count,1);
    let s=await state();assert.equal(s.last.nextLevel,2);assert(s.last.correct);
    await ui('tab-calibration').click();await ui('focus-item').waitFor();
    await ui('focus-restart').click();
    await ui('answer').first().waitFor();assert.equal(await ui('answer').count(),2);
    await ui('answer').nth(0).fill('4');await ui('answer').nth(1).fill('999');await conf(95).check();
    await ui('respond').click();await ui('last').waitFor();
    s=await state();assert.equal(s.calibration.focus[0].reason,'confident-miss');assert.equal(s.last.nextLevel,1);
    await ui('close').click();
    console.log('PASS offline built-in variant, equivalent rational, input restored after reload, adaptive hints and targeted retry');
    await p.locator('#tree [data-path="Practice.md"]').click();
    await p.waitForFunction(expected=>document.querySelector('#editor')?.value===expected,note);
    await p.locator('#editor').evaluate(input=>input.setSelectionRange(0,input.value.length));
    await open();await ui('tab-create').click();
    await ui('create-title').fill('My proof');await ui('create-question').fill('Which operation follows?');
    await ui('use-selection').click();assert.equal(await ui('create-steps').inputValue(),note);
    await ui('create-submit').click();await ui('topic').waitFor();
    await p.waitForFunction(()=>document.querySelector('[data-testid=gp-topic]')?.selectedOptions[0]?.textContent.includes('My proof'));
    await ui('begin').click();await ui('answer').fill('Alternative wording'); await conf(75).check();
    await ui('respond').click();await ui('rate').waitFor();s=await state();assert.equal(s.calibration.count,2);
    await ui('close').click();await p.reload();await open();await ui('rate').waitFor();
    assert.match(await ui('rate').innerText(),/Alternative wording/);await ui('rate-yes').click();await ui('last').waitFor();
    await ui('tab-calibration').click(); const filter=ui('grading-filter');
    await filter.selectOption('self');assert.match(await ui('bins').innerText(),/1\s*\/\s*1/);
    await filter.selectOption('automatic');assert.match(await ui('bins').innerText(),/0\s*\/\s*1/);
    for(const mode of ['dark','light']){
      await p.evaluate(mode=>{document.documentElement.dataset.theme=mode;},mode);
      assert.equal(await ui('dialog').evaluate(el=>getComputedStyle(el).colorScheme),mode);
    }
    assert.equal(await fs.readFile(path.join(vault,'Practice.md'),'utf8'),note);
    assert.equal((await state()).calibration.count,3);
    console.log('PASS selected note to custom exercise; predictions lock before self-rating, separate statistics, app themes and original note preserved');
  } catch(error){if(p)console.error((await p.locator('dialog[open]').last().innerText({timeout:800}).catch(()=>'' )).slice(-1500));throw error;}
  finally {await e.close();}
}
(process.versions.electron?desktop():drive()).catch(error=>{console.error(error.stack);process.exit(1);});
