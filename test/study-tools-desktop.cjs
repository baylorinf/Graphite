'use strict';
require('./isolate.cjs');
const fs=require('node:fs/promises');
const path=require('node:path');
const assert=require('node:assert/strict');
const {pdf}=require('./paragraph-pdf-fixture.cjs');
const root=process.env.GRAPHITE_TEST_ISOLATED,vault=path.join(root,'vault'),project=path.join(root,'programs');
const repo=path.resolve(process.env.GRAPHITE_STUDY_BUILD || (!process.versions.electron && process.argv[2]) || path.join(__dirname,'..'));
const lecture=s=>pdf([[{lines:['Effective length = '+s+' m']}]]);

async function desktop() {
  const {app,BrowserWindow,ipcMain}=require('electron');
  app.setPath('userData',path.join(root,'electron'));app.disableHardwareAcceleration();await app.whenReady();
  const {start,atomicWrite,withFileLock,readSource}=require(path.join(repo,'server'));
  const port=await start({vault,printPdf:require(path.join(repo,'electron/report-pdf')).printReportPdf});
  const url='http://127.0.0.1:'+port+'/';
  const projects=require(path.join(repo,'code-projects')).createCodeProjects({stateFile:path.join(root,'project.json'),pickDirectory:async()=>project,getVault:()=>vault,atomicWrite,withFileLock,readSource});await projects.choose();
  const runner=require(path.join(repo,'electron/code-runner')).createCodeRunner({projects,onEvent(){}});
  const coach=require(path.join(repo,'electron/counterexample')).createCoach({projects,tools:runner.tools,atomicWrite,store:path.join(root,'cards')});
  const win=new BrowserWindow({show:false,width:1320,height:900,webPreferences:{preload:path.join(repo,'electron/preload.js'),contextIsolation:true,nodeIntegration:false}});
  ipcMain.on('storage-load',e=>{e.returnValue={'mo:lang':JSON.stringify('en')};});
  require(path.join(repo,'electron/code-workbench')).registerCodeWorkbench({ipcMain,url,getWindow:()=>win,projects,runner,coach});
  await win.loadURL(url);
}
async function drive() {
  const { _electron }=require(process.env.GRAPHITE_PLAYWRIGHT||path.join(process.env.USERPROFILE,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));
  const good='#include <iostream>\n#include <algorithm>\nint main(){int n,x,a=-100000;std::cin>>n;while(n--){std::cin>>x;a=std::max(a,x);}std::cout<<a;}';
  await fs.mkdir(vault);await fs.mkdir(project);
  await fs.writeFile(path.join(project,'fast.cpp'),good.replace('a=-100000','a=0'));await fs.writeFile(path.join(project,'slow.cpp'),good);
  for(const [name,data] of Object.entries({'Report.md':'# Experiment\nOriginal answer.','Final.pdf':lecture('1.00'),'Lecture.pdf':lecture('1.00'),'Revision.pdf':lecture('0.98'),'Data.csv':'period\n2'}))await fs.writeFile(path.join(vault,name),data);
  const e=await _electron.launch({executablePath:require('electron'),args:[__filename],env:{...process.env,GRAPHITE_TEST_ISOLATED:root,GRAPHITE_STUDY_BUILD:repo}});
  let p;
  try {
    p=await e.firstWindow();p.setDefaultTimeout(6500);
    p.on('pageerror',err=>console.error('Renderer:',err.message));
    const ui=id=>p.getByTestId('lt-'+id);
    let requests=0, synced=new Date().toISOString();
    const assignment={id:'7',title:'Lab',dueAt:'2035-01-02T12:00:00Z',submissionTypes:['online_upload'],submissionEvidence:{status:'unsubmitted',attempt:0}};
    const fake=()=>({connected:true,accountKey:'fictional-owner',authMode:'token',canSubmit:true,canSubmitFiles:true,syncedAt:synced,snapshot:{courses:[{id:'9',name:'Course',assignments:[assignment],files:[]}]},courseLinks:{}});
    await p.route('**/api/canvas/status',r=>r.fulfill({json:fake()}));
    await p.route('**/api/canvas/submit',r=>{requests++;return r.fulfill({json:{assignmentId:'7',attempt:1,submittedAt:synced}});});
    await p.locator('#tree [data-path="Report.md"]').waitFor();await p.evaluate(()=>{localStorage.setItem('mo:labs','true');document.body.classList.remove('labs-off');});/* these tools are experimental (Settings → General) */const origin=new URL(p.url()).origin;
    const api=async(route,b)=>{const r=await fetch(origin+'/api/'+route,b?{method:'POST',headers:{'X-Vault':'1','Content-Type':'application/json'},body:JSON.stringify(b)}:{});const data=await r.json();assert(r.ok,JSON.stringify(data));return data;};
    await p.locator('#ribbon [data-cmd=delivery-check]').click();
    await ui('slot-label').first().waitFor();
    await ui('delivery-title').fill('Lab');await ui('delivery-assignment').selectOption(JSON.stringify(['fictional-owner','9','7']));
    await ui('slot-label').first().fill('Report');await ui('slot-path').first().fill('Final.pdf');await ui('slot-ext').first().fill('pdf');await ui('slot-source').first().fill('Report.md');
    await ui('slot-add').click();await ui('slot-label').last().fill('Data');await ui('slot-path').last().fill('Data.csv');await ui('slot-ext').last().fill('csv');
    await ui('delivery-save').click();await ui('delivery-check').click();
    await ui('item-confirm-tick').check();await ui('item-confirm').click();
    await p.waitForFunction(()=>document.querySelectorAll('[data-testid=lt-check-item][data-status=ready]').length===2);
    await fs.appendFile(path.join(vault,'Report.md'),'\nEdited after export.');
    await ui('delivery-check').click();await p.locator('[data-status=stale]').waitFor();
    const doc=await api('errata/document',{path:'Lecture.pdf'});
    await api('errata/track',{pdf:'Lecture.pdf',version:doc.version,source:'P1S1',report:'Report.md'});
    const prev=await api('errata/preview',{pdf:'Lecture.pdf',path:'Revision.pdf'});
    const change=await api('errata/apply',{pdf:prev.pdf,path:prev.path,token:prev.token});
    await ui('delivery-check').click();await ui('item-adopt').click();
    await ui('item-export').click();
    await p.waitForFunction(()=>document.querySelectorAll('[data-testid=lt-check-item][data-status=ready]').length===2);
    await ui('delivery-pack').click();await ui('pack-result').getByTestId('lt-delivery-submit').waitFor();
    const state=await api('local-tools/state'),d=state.deliveries[0];assert.equal(d.slots[0].source,change.drafts[0]);
    const rendered=await api('errata/document',{path:d.slots[0].path});
    assert(rendered.paragraphs.some(x=>x.text.includes('Edited after export')));
    assert(rendered.paragraphs.some(x=>x.text.includes('0.98')));
    await ui('delivery-submit').click();
    await p.locator('#cv-submit-dialog[open]').waitFor();
    await p.waitForFunction(()=>document.querySelector('#cv-submit-dialog')?.innerText.includes('Data.csv'));
    assert.equal(requests,0);
    await p.evaluate(source=>{
      window.testOriginalFlush=window.__moFlush;
      window.__moFlush=async()=>({ok:false,unsaved:[{path:source}]});
    },d.slots[0].source);
    await p.locator('#cv-submit-dialog [data-submit-action=confirm]').click();
    await p.locator('#cv-submit-dialog [role=alert]').waitFor();assert.equal(requests,0);
    await p.evaluate(()=>{window.__moFlush=window.testOriginalFlush;});
    await p.locator('#cv-submit-dialog [data-submit-action=preview]').click();
    await p.locator('#cv-submit-dialog [data-submit-action=confirm]').click();
    await p.locator('#cv-submit-dialog [data-submit-receipt]').waitFor();assert.equal(requests,1);
    await p.keyboard.press('Escape');
    console.log('PASS real correction receipt, stale detection, actual PDF export and two attachments; one simulated Canvas receipt only after confirmation');
    if(!(await ui('dialog').isVisible()))await p.locator('#ribbon [data-cmd=delivery-check]').click();
    await ui('tab-schedule').click();
    for(let i=0;i<2;i++){await ui('sched-add-task').click();await ui('task-title').last().fill('Task '+i);await ui('task-minutes').last().fill('50');await ui('task-due').last().fill('2035-01-02T12:00');}
    await ui('sched-add-window').click();await ui('window-start').last().fill('2035-01-02T10:00');await ui('window-end').last().fill('2035-01-02T11:30');
    await ui('sched-add-lock').click();await ui('lock-title').last().fill('Class');await ui('lock-start').last().fill('2035-01-02T10:30');await ui('lock-end').last().fill('2035-01-02T11:00');
    await ui('sched-preview').click();await ui('sched-shortfall').filter({hasText:'40'}).waitFor();await ui('sched-save').click();
    await p.waitForFunction(async()=>((await (await fetch('/api/local-tools/state')).json()).plan.revision)>0);
    assert.equal((await api('local-tools/state')).plan.shortfall,40);
    console.log('PASS 100 minutes, 60 free minutes, locked class, 40 minutes short, durable schedule');
    await ui('tab-coach').click();await ui('coach-candidate').selectOption('fast.cpp');await ui('coach-reference').selectOption('slow.cpp');
    await ui('coach-seed').fill('38');await ui('coach-cases').fill('7');await ui('coach-run').click();await ui('coach-result').getByTestId('lt-coach-input').filter({hasText:'-1'}).waitFor({timeout:60000});
    await fs.writeFile(path.join(project,'fast.cpp'),good);await ui('coach-replay').click();
    await ui('coach-status').filter({hasText:/pass/i}).waitFor({timeout:60000});
    const info=await p.evaluate(async()=>window.myobsidianDesktop.studyCoach('files'));assert(info.files.includes('fast.cpp'));
    const card=await p.evaluate(async id=>window.myobsidianDesktop.studyCoach('state',{projectId:id}),info.projectId);assert.deepEqual(card.card.input,[-1]);
    console.log('PASS two real C++ files compiled, smallest single negative example saved; corrected code passes native replay');
    assert.equal(await fs.readFile(path.join(vault,'Report.md'),'utf8'),'# Experiment\nOriginal answer.\nEdited after export.');
  } catch(err){if(p)console.error('Dialog:',(await p.locator('dialog[open]').last().textContent({timeout:1000}).catch(()=>'' )).slice(-1800));throw err;}
  finally {await e.close();}
}
(process.versions.electron?desktop():drive()).catch(e=>{console.error(e.stack||e);process.exit(1);});
