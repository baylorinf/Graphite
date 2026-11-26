'use strict';
// Drive the real desktop UI with the Canvas service, a temporary profile, and a synthetic school.
require('./isolate.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { _electron } = require(process.env.GRAPHITE_PLAYWRIGHT || path.join(process.env.USERPROFILE, '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));
const repo = path.resolve(__dirname, '..');
const { createCanvasService } = require(path.join(process.env.GRAPHITE_TEST_APP || repo, 'canvas-service.js'));
const site = 'https://oc.sjtu.edu.cn';
const wrapper = site + '/calendar?include_contexts=course_12&month=11&year=2026#assignment_34';
const canonical = site + '/courses/12/assignments/34';
const due = new Date(Date.now() + 2 * 86400000).toISOString();
const storedText = 'Read sections three and four.';
const liveText = 'Updated exercises from the school.';
const assignment = { id:'34', title:'Weekly task', description:storedText, submissionTypes:['on_paper'],
  attachments:[{id:'78',name:'Saved sheet.pdf'}],url:canonical };
const feed = { id:'event-assignment-555/' + due, title:'Weekly task [Course A]', startAt:due, url:wrapper, description:'Calendar summary' };
const event = { id:'workshop/' + due, title:'Workshop', startAt:due, url:'', description:'Meet at the lab.' };
const snapshot = {webIdentity:'17', courses:[{id:'12',name:'Course A',assignments:[assignment],files:[]}],warnings:[]};
const baseline = {user:'Student A',portalSyncEnabled:true,webVerified:true,webSessionId:'a',syncedAt:due,snapshot,calendar:{events:[feed,event]}};

async function main() {
  const temp=process.env.GRAPHITE_TEST_ISOLATED, vault=path.join(temp,'vault'), hold=path.join(temp,'hold.js');
  await fs.mkdir(vault); await fs.writeFile(path.join(vault,'Welcome.md'),'# Welcome'); await fs.writeFile(hold,'new Promise(()=>{})');
  let mode='live', release, started, syncStarted, syncFinished, visits=[];
  function holdNextRead() {
    mode='hold';
    return new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>reject(new Error('The live read did not start')),7000);
      started=()=>{clearTimeout(timeout);resolve();};
    });
  }
  function service(data) {
    return createCanvasService({vault,autoPullMs:0,migrate:false,storage:{load:async()=>structuredClone(data),save:async()=>{}},
      desktop:{openWebLogin:async()=>{},syncWeb:async()=>{
        await new Promise(resolve=>{syncFinished=resolve;syncStarted();});
        return {user:data.user,snapshot:structuredClone(data.snapshot),syncedAt:new Date().toISOString()};
      },readWeb:async url=>{
        visits.push(url);
        if(mode==='hold') await new Promise(resolve=>{release=resolve;started();});
        if(mode==='networkOnce' || mode==='network') {
          if(mode==='networkOnce') mode='live';
          throw Object.assign(new Error('Temporary network failure'),{status:503});
        }
        if(mode==='denied') throw Object.assign(new Error('Resource is unavailable'),{status:403});
        if(mode==='expired') throw Object.assign(new Error('Login required'),{status:401});
        if(url!==canonical) throw Object.assign(new Error('Not an assignment detail page'),{status:422});
        return {title:'Weekly task',html:'<p>'+liveText+'</p><a href="/courses/12/files/76">Live sheet.pdf</a>'};
      }}});
  }
  let current=service({...baseline,webVerified:false});
  const exe=process.env.GRAPHITE_TEST_EXE;
  const app=await _electron.launch({executablePath:exe || require('electron'),cwd:repo,
    args:[...(exe?[]:[repo]),'--selftest','--selftest-hidden','--disable-background-timer-throttling','--vault='+vault,
      '--user-data-dir='+path.join(temp,'profile'),'--update-folder='+temp,'--update-repo=disabled','--selftest-eval-file='+hold],
    env:{...process.env}});
  try {
    const p=await app.firstWindow();p.setDefaultTimeout(7000);
    const exceptions=[];p.on('pageerror',e=>exceptions.push(e.message));
    await p.route('**/api/canvas/**', async route=>{
      const req=route.request(), action=new URL(req.url()).pathname.split('/').pop();
      let status=200, result;
      try {result=await current.handle(req.method(),action,req.postDataJSON() || {});}
      catch(e){status=e.status || 500;result={error:e.message};}
      await route.fulfill({status,json:result});
    });
    await p.waitForFunction(()=>window.app?.commands);
    await p.evaluate(()=>window.app.commands.executeCommandById('sjtu-canvas'));
    const view=p.locator('#canvas-view'), panel=view.locator('[data-cv-reader]');
    const open=title=>view.locator('.cv-agenda').getByText(title,{exact:true}).click();
    const back=()=>panel.locator('[data-cv="reader-back"]').click();
    const seen=text=>panel.getByText(text).first().waitFor();
    const focus=()=>p.evaluate(()=>window.dispatchEvent(new Event('focus')));
    const opened=p.waitForResponse(r=>new URL(r.url()).pathname==='/api/canvas/read');
    await open(feed.title);await opened;
    current=service(baseline);await focus();
    try {await seen(liveText);}
    catch(e){console.error('Reader after account status became connected:',await panel.innerText());throw e;}
    await seen('Live sheet.pdf');
    assert.equal(visits.at(-1),canonical);
    assert.equal(await panel.locator('[data-cv="portal-url"]').getAttribute('data-url'),canonical);
    assert.equal(await panel.locator('[data-cv="quick-submit"]').count(),0);
    console.log('PASS a selected calendar assignment recovers on reconnect, with live instructions, attachment and exact official page');

    await back();let waiting=holdNextRead();await open(feed.title);await waiting;await seen(storedText);
    assert.equal(await panel.getAttribute('aria-busy'),'true');
    assert.equal(typeof release,'function');
    release();await seen(liveText);
    console.log('PASS the saved instructions are readable while the live request is still pending');

    await back();mode='network';await open(feed.title);await seen(storedText);
    const retry=panel.locator('[data-cv="reader-retry"]');await retry.waitFor();
    assert(await panel.locator('[data-reader-source]').innerText());
    mode='live';await retry.click();await seen(liveText);
    console.log('PASS an interrupted read shows its source and Retry replaces the saved copy');

    await back();mode='expired';await open(feed.title);await seen(storedText);
    await view.locator('[data-cv="web-connect"]').waitFor();await seen(storedText);
    current=service(baseline);mode='live';await focus();await seen(liveText);
    console.log('PASS a genuine session expiry updates the connection badge and leaves the saved assignment open');

    await back();waiting=holdNextRead();
    const delayed=p.waitForResponse(r=>new URL(r.url()).pathname==='/api/canvas/read' && r.request().postDataJSON().eventId===feed.id);
    await open(feed.title);await waiting;await seen(storedText);await back();await open(event.title);await seen(event.description);
    release();await delayed;
    assert.equal(await panel.getByText(liveText).count(),0);
    assert.equal(await panel.locator('[data-cv="portal-url"]').count(),0);
    console.log('PASS a linkless calendar event opens and a late response cannot replace the selected item');

    // The progress indicator switches to finished before a slower detail request returns its cached copy.
    await back();
    const syncing=new Promise(resolve=>{syncStarted=resolve;});
    const sync=current.handle('POST','sync');await syncing;await focus();
    await view.locator('[data-cv="sync"]').waitFor({state:'hidden'});
    waiting=holdNextRead();await open(feed.title);await waiting;await seen(storedText);
    syncFinished();await sync;await focus();
    await view.locator('[data-cv="sync"]').waitFor();
    mode='networkOnce';release();await seen(liveText);
    console.log('PASS finishing a sync during a pending read refreshes the open assignment');

    const currentTitle=assignment.title; // The synced course now includes the exact same calendar deadline.
    await back();mode='denied';await open(currentTitle);
    await panel.locator('.cv-error').waitFor();
    assert.equal(await panel.getByText(storedText).count(),0);assert.equal(await panel.getByText('Saved sheet.pdf').count(),0);
    assert.equal(await panel.locator('[data-cv="quick-submit"]').count(),0);
    console.log('PASS a restricted item leaves the account connected and hides old instructions and actions');

    await back();waiting=holdNextRead();await open(currentTitle);await waiting;
    assert.equal(await panel.getByText(storedText).count(),0);
    current=service({...baseline,webSessionId:'b',user:'Student B',snapshot:{courses:[],warnings:[],webIdentity:'88'},calendar:null});
    const switched=p.waitForResponse(r=>new URL(r.url()).pathname==='/api/canvas/status');
    await focus();await switched;await panel.waitFor({state:'hidden'});
    release();assert.equal(await view.getByText(storedText).count(),0);
    assert.deepEqual(exceptions,[]);
    console.log('PASS an account switch clears the selected item, even with a request still pending');
  } finally {if(release)release();await app.close();}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
