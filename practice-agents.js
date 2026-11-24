'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const {randomUUID,createHash} = require('node:crypto');
const {verifiedSubdirectory} = require('./canvas-api');

const CONFIDENCE = [25, 50, 75, 95];
const HISTORY = 200;
const subjects = {
  linear: ['Linear equations', '一元一次方程'],
  fractions: ['Adding fractions', '异分母相加'],
  series: ['Arithmetic series', '等差数列求和'],
};
const fail = (status, message) => { throw Object.assign(new Error(message), {status}); };
const bilingual = (lang, en, zh) => /^zh/i.test(lang) ? zh : en;
const levels = (state,id) => state.progress[id] || {level:1, completed:0, serial:0};

function example(id, serial, lang) {
  const t = (en,zh) => bilingual(lang,en,zh);
  const step = (label,answer) => ({label, answer:String(answer)});
  if (id === 'linear') {
    const a=2+serial%7, x=2+serial%11, b=1+serial%9, rhs=a*x+b;
    return {question:t('Solve for x','求 x')+' · '+a+'x + '+b+' = '+rhs,
      steps:[step(t('Subtract the constant from the right side','右边减去常数项'),rhs-b),
        step(t('Divide by which coefficient?','接下来除以哪个系数？'),a),step(t('Value of x','x 的值'),x)]};
  }
  if (id === 'fractions') {
    const den=2+serial%6, a=1+serial%3, b=1+serial%5;
    const numerator=3*a+2*b, denominator=6*den;
    return {question:t('Add the fractions','求两分数之和')+' · '+a+'/'+(2*den)+' + '+b+'/'+(3*den),
      steps:[step(t('Least common multiple of the displayed denominators','题面两个分母的最小公倍数'),denominator),
        step(t('Sum of numerators over that denominator','以该公分母通分，两个分子之和'),numerator),
        step(t('Sum as a number or fraction','用数或分数表示结果'),numerator+'/'+denominator)]};
  }
  const a=1+serial%7, d=2+serial%5, n=4+serial%9, last=a+(n-1)*d;
  return {question:t('Sum the first '+n+' terms of the arithmetic sequence starting '+a+', '+(a+d)+', …',
    '等差数列 '+a+'，'+(a+d)+'，… 的前 '+n+' 项之和是多少？'),
    steps:[step(t('Last term in the sum','最后一项'),last),step(t('Sum of first and last terms','首末两项之和'),a+last),
      step(t('Sum of all terms','各项总和'),n*(a+last)/2)]};
}

function rational(value) {
  if (typeof value !== 'string' || value.length > 100) return null;
  const text=value.normalize('NFKC').trim().replace(/−/g,'-');
  const frac=/^([+-]?\d+)\s*\/\s*([+-]?\d+)$/.exec(text);
  if(frac) {
    const den=BigInt(frac[2]); return den===0n ? null : [BigInt(frac[1]),den];
  }
  const decimal=/^([+-]?)(\d*)(?:\.(\d*))?$/.exec(text);
  if(!decimal || !(decimal[2] || decimal[3])) return null;
  const digits=decimal[2]+(decimal[3]||'');
  return [BigInt((decimal[1]==='-'?'-':'')+digits),10n**BigInt(decimal[3]?.length||0)];
}
function equalNumber(left,right) {
  const a=rational(left), b=rational(right);
  return !!(a && b && a[0]*b[1]===a[1]*b[0]);
}
function field(value,max) {
  if(typeof value!=='string'||!value.trim()||value.trim().length>max) fail(422,'请检查空白或过长的输入。 / Check empty or oversized fields.');
  return value.trim();
}
const initial = () => ({schema:1, custom:[], progress:{}, active:null, history:[], last:null});
function topicTitle(state,id,lang) {
  if(Object.hasOwn(subjects,id)) return bilingual(lang,...subjects[id]);
  return state.custom.find(t=>t.id===id)?.title;
}
function problem(state,id,serial,lang) {
  if(Object.hasOwn(subjects,id)) return example(id,serial,lang);
  return state.custom.find(t=>t.id===id).example;
}
function snapshot(state,lang) {
  const topics=[...Object.keys(subjects),...state.custom.map(t=>t.id)].map(id=>{
    const {level,completed}=levels(state,id);
    const sample=problem(state,id,0,lang), custom=!Object.hasOwn(subjects,id);
    const hide=custom && state.active?.topicId===id && state.active.phase==='solve';
    return {id,title:topicTitle(state,id,lang),kind:custom?'custom':'builtin',level,completed,total:sample.steps.length,
      example:hide?{question:sample.question,steps:[]}:sample};
  });
  let active=null;
  if(state.active) {
    const a=state.active, item=problem(state,a.topicId,a.serial,lang), split=item.steps.length-a.level;
    active={id:a.id,topicId:a.topicId,phase:a.phase,question:item.question,visible:item.steps.slice(0,split),
      hidden:item.steps.slice(split).map(s=>({label:s.label}))};
    if(a.phase==='rate') Object.assign(active,{answers:a.answers,confidence:a.confidence,expected:item.steps.slice(split).map(s=>s.answer)});
  }
  const bins=CONFIDENCE.map(confidence=>({confidence,n:0,correct:0,automatic:{n:0,correct:0},self:{n:0,correct:0}}));
  const focusMap=new Map();
  for(const e of state.history) {
    const bin=bins.find(b=>b.confidence===e.confidence);
    bin.n++; bin[e.grading].n++;
    if(e.correct) {bin.correct++;bin[e.grading].correct++;}
    const reason=e.correct?(e.confidence<=50?'unsure-hit':null):(e.confidence>=75?'confident-miss':'miss');
    if(reason)focusMap.set(e.topicId,{topicId:e.topicId,title:topicTitle(state,e.topicId,lang),reason,confidence:e.confidence,at:e.at});
    else focusMap.delete(e.topicId);
  }
  const order={'confident-miss':0,miss:1,'unsure-hit':2};
  const focus=[...focusMap.values()].sort((a,b)=>order[a.reason]-order[b.reason]||b.at-a.at);
  return {topics,active,last:state.last,calibration:{count:state.history.length,bins,focus}};
}
function finish(state,a,correct,lang) {
  const item=problem(state,a.topicId,a.serial,lang), rows=item.steps.slice(-a.level);
  const p=state.progress[a.topicId];
  const nextLevel=Math.min(item.steps.length,Math.max(1,a.level+(correct?1:-1)));
  state.progress[a.topicId]={...p,level:nextLevel,completed:p.completed+1};
  const grading=Object.hasOwn(subjects,a.topicId)?'automatic':'self';
  state.last={id:a.id,topicId:a.topicId,question:item.question,answers:a.answers,labels:rows.map(s=>s.label),
    expected:rows.map(s=>s.answer),confidence:a.confidence,correct,grading,nextLevel};
  state.history.push({topicId:a.topicId,confidence:a.confidence,correct,grading,at:Date.now()});
  state.history=state.history.slice(-HISTORY);
  state.active=null;
}
function transition(state,action,body,lang) {
  if(action==='create') {
    const id=body.requestId;
    if(typeof id!=='string'||!/^\w{8}-(?:\w{4}-){3}\w{12}$/.test(id)) fail(422,'Invalid request ID');
    const data={title:field(body.title,120),example:{question:field(body.question,2000),steps:[]}};
    if(!Array.isArray(body.steps)||body.steps.length<2||body.steps.length>12)fail(422,'需要 2–12 个步骤。 / Enter 2–12 steps.');
    data.example.steps=body.steps.map(s=>({label:field(s?.label,320),answer:field(s?.answer,600)}));
    const existing=state.custom.find(t=>t.id===id);
    if(existing) {
      if(existing.title!==data.title||JSON.stringify(existing.example)!==JSON.stringify(data.example))fail(409,'Request already used');
      return false;
    }
    if(state.custom.length>=200)fail(422,'自建例题已达 200 道。 / Custom example limit reached.');
    state.custom.push({id,...data});return true;
  }
  if(action==='begin') {
    const topicId=body.topicId;
    if(typeof topicId!=='string'||!topicTitle(state,topicId,lang))fail(404,'找不到题目。 / Topic not found.');
    if(state.active) {
      if(state.active.topicId===topicId)return false;
      fail(409,'请先完成或结束当前练习。 / Finish or discard your current attempt.');
    }
    const p=levels(state,topicId), serial=p.serial+1;
    state.progress[topicId]={...p,serial};
    state.active={id:randomUUID(),topicId,level:p.level,serial,phase:'solve'};return true;
  }
  const a=state.active;
  if(!a||body.id!==a.id) {
    if(state.last && state.last.id===body.id) {
      if(action==='respond' && body.confidence===state.last.confidence && Array.isArray(body.answers) &&
          JSON.stringify(body.answers.map(x=>typeof x==='string'?x.trim():x))===JSON.stringify(state.last.answers))return false;
      if(action==='rate'&&state.last.grading==='self'&&state.last.correct===body.correct)return false;
    }
    fail(409,'练习已发生变化，请刷新。 / Attempt changed. Reopen the practice.');
  }
  if(action==='discard'){state.active=null;return true;}
  if(action==='respond') {
    if(!CONFIDENCE.includes(body.confidence)||!Array.isArray(body.answers)||body.answers.length!==a.level)fail(422,'请填写各步答案并选择把握度。 / Complete each step and choose confidence.');
    const answers=body.answers.map(v=>field(v,600));
    if(a.phase==='rate') {
      if(JSON.stringify(a.answers)===JSON.stringify(answers)&&a.confidence===body.confidence)return false;
      fail(409,'已揭晓参考答案。 / Your prediction is locked.');
    }
    Object.assign(a,{confidence:body.confidence,answers});
    if(Object.hasOwn(subjects,a.topicId)) {
      const steps=problem(state,a.topicId,a.serial,lang).steps.slice(-a.level);
      if(answers.some(v=>!rational(v)))fail(422,'请填写整数、有限小数或分数，例如 2、0.5、1/2。 / Enter an integer, decimal or fraction.');
      finish(state,a,steps.every((s,i)=>equalNumber(answers[i],s.answer)),lang);
    } else a.phase='rate';
    return true;
  }
  if(action==='rate' && a.phase==='rate' && typeof body.correct==='boolean') {finish(state,a,body.correct,lang);return true;}
  fail(422,'当前步骤不支持此操作。 / This action is unavailable at this step.');
}
function createPracticeAgents({vault,withFileLock,atomicWrite}) {
  return async function handle(action,body={},lang='en',scope) {
    const root=await fs.realpath(vault());
    const vaultId=createHash('sha256').update(root).digest('hex');
    if(action!=='state' && scope!==vaultId)fail(409,'笔记库已变更，请重新打开。 / Reopen practice in the current vault.');
    let dir=root;
    for(const part of ['.obsidian','graphite','practice-agents'])dir=await verifiedSubdirectory(dir,part);
    const file=path.join(dir,'state.json');
    return withFileLock(file,async()=>{
      let state;
      try {
        const stat=await fs.lstat(file);
        if(!stat.isFile()||stat.isSymbolicLink())fail(409,'Invalid practice state file.');
        state=JSON.parse(await fs.readFile(file,'utf8'));
      } catch(error){if(error.code!=='ENOENT')throw error;state=initial();}
      if(state.schema!==1)fail(409,'Unsupported practice state version.');
      if(action!=='state' && transition(state,action,body,lang))await atomicWrite(file,JSON.stringify(state));
      return {...snapshot(state,lang),scope:vaultId};
    });
  };
}
module.exports={createPracticeAgents,equalNumber};
