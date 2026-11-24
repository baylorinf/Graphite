'use strict';
require('./isolate.cjs');
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {createMaterialLab}=require('../material-lab'),{atomicWrite,withFileLock}=require('../server');
const {pdf}=require('./paragraph-pdf-fixture.cjs');
const selection={lectures:['Lecture.pdf'],notes:['Notes.md'],homework:'Problems.md'};
async function setup(t){
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'graphite-material-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
  await fs.writeFile(path.join(root,'Lecture.pdf'),pdf([[{lines:['Eigenvectors retain their direction under the transformation.']}],[{lines:['Entropy measures the uncertainty of a distribution.']}]]));
  await fs.writeFile(path.join(root,'Notes.md'),'---\nfield: ignored\n---\n# Chapter\n\nMy eigenvector keeps its direction under a transformation.\n\n\`\`\`js\nfoo();\n\`\`\`');
  await fs.writeFile(path.join(root,'Problems.md'),'1. Explain an eigenvector and its direction.\n\n2. Explain plate tectonics and volcanic rocks.');
  const lab=createMaterialLab({vault:()=>root,atomicWrite,withFileLock});
  const {scope}=await lab('state'),call=(action,body)=>lab(action,body,'en',scope);
  return {root,call,lab};
}
test('source matches cite the correct PDF page, abstain for unsupported homework, and distinguish missing notes',async t=>{
  const {call,root}=await setup(t);
  const v=await call('scan',{revision:0,selection});
  assert.equal(v.questions.length,2);assert.equal(v.questions[1].hits.length,0);
  const pdfHit=v.questions[0].hits.find(h=>h.ref.path==='Lecture.pdf');assert.equal(pdfHit.ref.id,'P1S1');assert(pdfHit.terms.length);
  assert(v.coverage.some(c=>c.ref.page===1&&c.status==='linked'&&c.hit.ref.line===6));
  assert(v.coverage.some(c=>c.ref.page===2&&c.status==='check'));
  assert.deepEqual((await call('resolve',{token:v.token,ref:pdfHit.ref})).ref,pdfHit.ref);
  assert(v.cards.some(c=>c.reason==='gap'));assert(v.cards.some(c=>c.reason==='assignment'));
  let rated=await call('rate',{token:v.token,id:v.cards[0].id,rating:'again',expected:null});assert.equal(rated.cards[0].rating,'again');
  await call('rate',{token:v.token,id:v.cards[0].id,rating:'again',expected:null});
  await assert.rejects(call('rate',{token:v.token,id:v.cards[0].id,rating:'recalled',expected:null}),{status:409});
  const restored=await call('scan',{revision:v.revision,selection});assert.equal(restored.cards[0].rating,'again');
  await fs.appendFile(path.join(root,'Lecture.pdf'),' ');
  await assert.rejects(call('resolve',{token:v.token,ref:pdfHit.ref}),{status:409});
  const missing=await call('scan',{revision:v.revision,selection:{...selection,notes:['Not here.md']}});
  assert(missing.warnings.length);assert(missing.coverage.every(c=>c.status==='no-notes'));
});
test('scanned pages, empty and mixed materials, validation, stale selection and wrong vault',async t=>{
  const {call,lab,root}=await setup(t);
  await fs.writeFile(path.join(root,'Blank.pdf'),pdf([[]]));
  const v=await call('scan',{revision:0,selection:{homework:'',lectures:['Blank.pdf'],notes:[]}});
  assert.equal(v.stats.files,0);assert.equal(v.cards.length,0);assert(v.warnings.some(s=>s.includes('no extractable text')));
  for(const p of ['../bad.pdf','.obsidian/hidden.md','C:/outside.pdf','test.exe','x/../y.md'])await assert.rejects(call('scan',{selection:{...selection,lectures:[p]},revision:v.revision}),{status:422});
  await assert.rejects(call('scan',{selection:{...selection,notes:['Lecture.pdf']},revision:v.revision}),{status:422});
  await assert.rejects(call('scan',{revision:0,selection}),{status:409});
  await assert.rejects(lab('scan',{selection,revision:v.revision},'en','other'),{status:409});
});
