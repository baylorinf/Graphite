'use strict';
require('./isolate.cjs');
const fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const {pdf}=require('./paragraph-pdf-fixture.cjs');
const {_electron}=require(process.env.GRAPHITE_PLAYWRIGHT||path.join(process.env.USERPROFILE,'.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));
async function main(){
  const root=process.env.GRAPHITE_TEST_ISOLATED,vault=path.join(root,'vault'),repo=path.resolve(process.argv[2]||path.join(__dirname,'..'));
  await fs.mkdir(vault);
  await fs.writeFile(path.join(vault,'Lecture.pdf'),pdf([[{lines:['Eigenvectors retain their direction under a transformation.']}],[{lines:['Entropy measures uncertainty in a distribution.']}]]));
  const notes='# Definitions\n\nAn eigenvector keeps its direction under the transformation.';
  await fs.writeFile(path.join(vault,'Notes.md'),notes);
  await fs.writeFile(path.join(vault,'Problems.md'),'1. Define an eigenvector and explain its direction.\n\n2. Explain volcanic rocks and plate tectonics.');
  const hold=path.join(root,'hold.js');await fs.writeFile(hold,'new Promise(()=>{})');
  const packaged = process.env.GRAPHITE_TEST_EXE;
  const launch=()=>_electron.launch({executablePath:packaged || require('electron'),args:[...(packaged ? [] : [repo]),'--selftest','--selftest-hidden','--disable-background-timer-throttling','--selftest-eval-file='+hold,'--update-folder='+root,'--update-repo=disabled','--vault='+vault,'--user-data-dir='+path.join(root,'profile')],env:{...process.env}});
  let app=await launch();
  let p;
  try{
    p=await app.firstWindow();p.setDefaultTimeout(8000);
    await p.waitForFunction(()=>window.app?.commands);
    await p.evaluate(()=>{localStorage.setItem('mo:labs','true');document.body.classList.remove('labs-off');}); // Material Lab is an experimental tool (Settings → General)
    await p.route('https://**/*',r=>r.abort());
    const ui=s=>p.getByTestId('ml-'+s);
    const open=async tab=>{await p.evaluate(tab=>window.app.commands.executeCommandById('material-'+tab),tab);await ui('dialog').waitFor();};
    await open('sources');assert(await ui('scan').isDisabled());
    for(const [role,file] of [['lectures','Lecture.pdf'],['homework','Problems.md'],['notes','Notes.md']]){
      await ui('search').fill(file);
      await ui('file-option').filter({hasText:file}).getByTestId('ml-add-'+role).click();
    }
    await ui('scan').click();await ui('stats').waitFor();assert.equal(await ui('question').count(),2);
    await ui('no-evidence').waitFor();
    const candidate=ui('hit').filter({hasText:'Lecture.pdf'}).first();
    await candidate.getByTestId('ml-open-source').click();
    await p.locator('.pdf-source-hl[data-source=P1S1]').waitFor();
    await open('coverage');const linked=p.locator('[data-testid=ml-coverage-row][data-status=linked]');
    await linked.waitFor();assert.equal(await p.locator('[data-testid=ml-coverage-row][data-status=check]').count(),1);
    await linked.getByTestId('ml-open-source').last().click();
    await p.waitForFunction(()=>document.querySelector('#editor')?.value.includes('eigenvector'));
    assert.equal(await p.locator('#editor').evaluate(e=>e.value.slice(0,e.selectionStart).split('\n').length),3);
    await open('oral');await ui('card').waitFor();assert.equal(await ui('card').getByTestId('ml-open-source').count(),0);
    const id=await ui('card').getAttribute('data-id');
    await ui('reveal').click();await ui('again').click();
    await p.waitForFunction(id=>document.querySelector('[data-testid=ml-card]')?.dataset.id!==id,id);
    await ui('close').click();await app.close();app=await launch();p=await app.firstWindow();
    await p.waitForFunction(()=>window.app?.commands);await open('oral');
    await p.waitForFunction(()=>!document.querySelector('[data-testid=ml-scan]')?.disabled);await ui('scan').click();await ui('card').waitFor();
    assert.equal(await ui('card').getAttribute('data-id'),id);
    await fs.appendFile(path.join(vault,'Lecture.pdf'),' ');
    await ui('reveal').click();await ui('card').getByTestId('ml-open-source').click();await ui('error').waitFor();
    assert.equal(await fs.readFile(path.join(vault,'Notes.md'),'utf8'),notes);
    console.log('PASS offline picker, relevant and unmatched homework, exact PDF highlight, note line, recall/restart and stale source');
  }catch(e){if(p)console.error((await p.locator('dialog[open]').last().textContent({timeout:500}).catch(()=>'' )).slice(-700));throw e;}
  finally{await app.close();}
}
main().catch(e=>{console.error(e.stack);process.exit(1);});
