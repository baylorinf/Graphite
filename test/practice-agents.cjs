'use strict';
require('./isolate.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {randomUUID}=require('node:crypto');
const {createPracticeAgents,equalNumber}=require('../practice-agents');
const {atomicWrite,withFileLock}=require('../server');

async function fixture(t){
  const base=await fs.mkdtemp(path.join(os.tmpdir(),'graphite-practice-'));
  t.after(()=>fs.rm(base,{recursive:true,force:true}));
  const handle=createPracticeAgents({vault:()=>base,atomicWrite,withFileLock});
  const {scope}=await handle('state');
  return {base,handle,call:(action,body)=>handle(action,body,'en',scope)};
}
test('exact integer, decimal and rational answers; reject malformed expressions',()=>{
  for(const [a,b] of [['−１/４','-.25'],['.50','2 / 4'],['+2.','02'],['-3/-6','0.500'],['9007199254740993','18014398509481986/2']])assert(equalNumber(a,b));
  for(const input of ['1/0','(1+1)','Infinity','','.','+-3','3abc','1e2'])assert(!equalNumber(input,'2'));
  assert(!equalNumber('9007199254740993','9007199254740992'));
});
test('graded practice changes the number of hidden steps and question; calibration selects a follow-up',async t=>{
  const {call}=await fixture(t);
  let s=await call('begin',{topicId:'linear'});
  assert.equal(s.active.hidden.length,1);assert.equal(s.active.visible.length,2);assert(!('expected' in s.active));
  const id=s.active.id,q=s.active.question;
  await assert.rejects(call('respond',{id,answers:['3'],confidence:0}),{status:422});
  await assert.rejects(call('respond',{id,answers:['bad'],confidence:95}),{status:422});
  assert.equal((await call('state')).calibration.count,0);
  s=await call('respond',{id,answers:['6/2'],confidence:25});
  assert(s.last.correct);assert.equal(s.last.nextLevel,2);assert.equal(s.calibration.focus[0].reason,'unsure-hit');
  s=await call('respond',{id,answers:['6/2'],confidence:25});assert.equal(s.calibration.count,1);
  s=await call('begin',{topicId:'linear'});assert.notEqual(s.active.question,q);assert.equal(s.active.hidden.length,2);
  s=await call('respond',{id:s.active.id,answers:['4','99'],confidence:95});assert(!s.last.correct);
  assert.equal(s.last.nextLevel,1);assert.equal(s.calibration.focus[0].reason,'confident-miss');
  s=await call('begin',{topicId:'linear'});s=await call('respond',{id:s.active.id,answers:['5'],confidence:75});
  assert.equal(s.calibration.focus.length,0);assert.equal(s.calibration.count,3);
  assert.deepEqual(s.calibration.bins.find(b=>b.confidence===75).automatic,{n:1,correct:1});
});
test('custom answers lock before reveal, survive reload; concurrent grading counts once',async t=>{
  const {call,base,handle}=await fixture(t);
  const custom={requestId:randomUUID(),title:'Example',question:'What follows?',steps:[{label:'Start',answer:'A'},{label:'End',answer:'B'}]};
  let s=await call('create',custom);assert.equal(s.topics.length,4);
  assert.equal((await call('create',custom)).topics.length,4);
  await assert.rejects(call('create',{...custom,title:'Changed'}),{status:409});
  s=await call('begin',{topicId:custom.requestId});const id=s.active.id;
  assert.deepEqual(s.topics.at(-1).example.steps,[]);assert.equal(s.active.hidden[0].label,'End');
  await assert.rejects(call('begin',{topicId:'series'}),{status:409});
  await assert.rejects(call('rate',{id,correct:true}),{status:422});
  const submission={id,answers:['in my own words'],confidence:50};
  s=await call('respond',submission);assert.deepEqual(s.active.expected,['B']);assert.equal(s.calibration.count,0);
  await assert.rejects(call('respond',{...submission,confidence:95}),{status:409});
  const reload=createPracticeAgents({vault:()=>base,atomicWrite,withFileLock});
  assert.deepEqual((await reload('state')).active.answers,submission.answers);
  const both=await Promise.all([call('rate',{id,correct:true}),call('rate',{id,correct:true})]);
  for(const a of both){assert.equal(a.calibration.count,1);assert.equal(a.last.grading,'self');}
  const row=both[0].calibration.bins.find(b=>b.confidence===50);assert.deepEqual(row.self,{n:1,correct:1});assert.equal(row.automatic.n,0);
  await assert.rejects(handle('begin',{topicId:'linear'},'en','wrong-vault'),{status:409});
  s=await call('begin',{topicId:'fractions'});await assert.rejects(call('discard',{id}),{status:409});
  assert.equal((await call('discard',{id:s.active.id})).calibration.count,1);
});
test('all built-in steps grade for 20 variants; rolling review window excludes older evidence',async t=>{
  const {call,base}=await fixture(t);
  for(const topicId of ['fractions','series','linear']) {
    for(let serial=1;serial<=20;serial++){
      const s=await call('begin',{topicId}),p=s.active, num=p.question.match(/\d+/g).map(Number);
      let answers;
      if(topicId==='fractions') {
        const [a,b,c,d]=num, den=b*3;
        answers=[den,3*a+2*c,(3*a+2*c)+'/'+den];
        assert.equal(den,d*2);
      } else if(topicId==='series'){
        const [n,a,next]=num, end=a+(n-1)*(next-a);answers=[end,a+end,(a+end)*n/2];
      } else {const [a,b,c]=num;answers=[c-b,a,(c-b)/a];}
      const result=await call('respond',{id:p.id,answers:answers.slice(-p.hidden.length).map(String),confidence:95});
      assert(result.last.correct);
    }
  }
  const file=path.join(base,'.obsidian','graphite','practice-agents','state.json');
  const db=JSON.parse(await fs.readFile(file,'utf8'));db.history=Array.from({length:200},(_,i)=>({topicId:'linear',grading:'self',confidence:i===0?25:50,correct:false,at:i}));
  await atomicWrite(file,JSON.stringify(db));
  const s=await call('begin',{topicId:'fractions'});
  const result=await call('respond',{id:s.active.id,answers:Array(s.active.hidden.length).fill('0'),confidence:95});
  assert.equal(result.calibration.count,200);assert.equal(result.calibration.bins[0].n,0);
  assert.equal(result.calibration.focus[0].topicId,'fractions');
});
