'use strict';
const path=require('node:path');
const os=require('node:os');
const fs=require('node:fs/promises');
const {createHash}=require('node:crypto');
const {spawn,execFile}=require('node:child_process');
const {compileArgs}=require('./code-runner');
const win=process.platform==='win32', cpp=/\.(cpp|cc|cxx|c\+\+)$/i;
const reject=(message,code='invalid_input')=>{throw Object.assign(new Error(message),{code});};
function options(b) {
  const integer=(v,lo,hi)=>Number.isSafeInteger(v)&&v>=lo&&v<=hi;
  if(!['sort','reference'].includes(b.mode)||!integer(b.seed,0,0xffffffff)||!integer(b.cases,1,40)||
    !integer(b.length,1,32)||!integer(b.min,-1000,1000)||!integer(b.max,b.min,1000)||
    !Number.isFinite(b.tolerance)||b.tolerance<0||b.tolerance>1)reject('请输入有效的整数输入范围、种子、样例数与误差。');
  if(!cpp.test(b.candidate)|| (b.mode==='reference'&&(!cpp.test(b.reference)||b.candidate===b.reference)))reject('请选择项目中两个不同的 C++ 源文件，或使用排序性质。');
  return {candidate:b.candidate,reference:b.mode==='reference'?b.reference:'',mode:b.mode,seed:b.seed,cases:b.cases,min:b.min,max:b.max,length:b.length,tolerance:b.tolerance};
}
function samples(o) {
  let state=o.seed;
  const rand=()=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return state/4294967296;};
  const near=Math.max(o.min,Math.min(o.max,0));
  const inputs=[[o.min],[o.max],[near],Array(o.length).fill(o.min),Array(o.length).fill(o.max)];
  while(inputs.length<o.cases)inputs.push(Array.from({length:1+Math.floor(rand()*o.length)},()=>o.min+Math.floor(rand()*(o.max-o.min+1))));
  return inputs.slice(0,o.cases);
}
function sameOutput(a,b,tol) {
  const tokens=s=>s.trim()?s.trim().split(/\s+/):[];
  const x=tokens(a),y=tokens(b), numeric=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
  return x.length===y.length && x.every((v,i)=>v===y[i] || (tol>0 && numeric.test(v)&&numeric.test(y[i])&&Number.isFinite(+v)&&Number.isFinite(+y[i])&&Math.abs(+v-(+y[i]))<=tol));
}
function command(exe,args,{cwd,env,input='',timeout,signal}) {
  return new Promise((resolve,rejectPromise)=>{
    if(signal.aborted)return rejectPromise(new Error('运行已取消。'));
    const p=spawn(exe,args,{cwd,env,windowsHide:true,detached:!win,stdio:['pipe','pipe','pipe']});
    let reason='',bytes=0,stdout='',stderr='';
    function stop(why) {
      if(reason)return;reason=why;
      if(!p.pid)return;
      if(win)execFile(path.join(process.env.SystemRoot,'System32','taskkill.exe'),['/PID',String(p.pid),'/T','/F'],{windowsHide:true,timeout:3000},e=>{if(e)p.kill();});
      else {try{process.kill(-p.pid,'SIGKILL');}catch{p.kill();}}
    }
    const abort=()=>stop('canceled'),timer=setTimeout(()=>stop('timeout'),timeout);
    signal.addEventListener('abort',abort,{once:true});
    for(const name of ['stdout','stderr']) {
      p[name].setEncoding('utf8');p[name].on('data',s=>{
        bytes+=Buffer.byteLength(s);
        if(bytes>64*1024){stop('output_limit');return;}
        if(name==='stdout')stdout+=s;else stderr+=s;
      });
    }
    p.stdin.on('error',()=>{});p.stdin.end(input);
    p.once('error',rejectPromise);
    p.once('close',code=>{clearTimeout(timer);signal.removeEventListener('abort',abort);resolve({code,stdout,stderr,reason});});
  });
}
function createCoach({projects,tools,store,atomicWrite}) {
  let pending=null;
  const filename=id=>path.join(store,createHash('sha256').update(id).digest('hex')+'.json');
  async function state({projectId}) {
    await projects.resolveRoot({projectId});
    const key=(await projects.status()).project?.workspaceId;
    if(!key)reject('请先选择代码工作目录。');
    try {return JSON.parse(await fs.readFile(filename(key),'utf8'));}
    catch(e){if(e.code==='ENOENT')return {card:null};throw e;}
  }
  async function perform(b,replayOnly,signal) {
    const projectId=b.projectId,root=await projects.resolveRoot({projectId});
    const project=(await projects.status()).project;
    if(project?.id!==projectId)reject('代码目录已更换。');
    const old=await state({projectId});
    if(replayOnly&&!old.card)reject('当前项目没有已保存的反例。');
    const o=options(replayOnly?old.config:b);
    const compiler=(await tools()).compiler;
    if(!compiler?.found)reject('请先安装可用的 g++ 编译器。','compiler_missing');
    const dir=await fs.mkdtemp(path.join(os.tmpdir(),'graphite-examples-'));
    const env={...process.env,PATH:path.dirname(compiler.path)+path.delimiter+process.env.PATH};
    let tested=0,attempts=0;
    const problem=(status,message)=>({status,message,tested,attempts});
    try {
      const bins=[];
      for(const rel of [o.candidate,...(o.mode==='reference'?[o.reference]:[])]) {
        const entry=await projects.resolveFile({projectId,path:rel});
        const exe=path.join(dir,'student'+bins.length+(win?'.exe':''));
        if(entry.root!==root)reject('代码目录已更换。');
        const c=await command(compiler.path,compileArgs({mode:'run',files:[entry.file],exe}),{cwd:dir,env,timeout:30000,signal});
        if(c.reason||c.code!==0)return problem(c.reason==='timeout'?'timeout':'compile_error',(c.stderr||c.reason||'编译失败').slice(0,1200));
        bins.push(exe);
      }
      const deadline=Date.now()+45000;
      async function compare(input) {
        if(await projects.resolveRoot({projectId})!==root)reject('代码目录已更换。');
        if(Date.now()>=deadline)throw Object.assign(Error('整轮检查达到时间上限。'),{status:'timeout'});
        const stdin=input.length+'\n'+input.join(' ')+'\n', out=[];
        for(const exe of bins) {
          const r=await command(exe,[],{cwd:dir,env,input:stdin,timeout:1600,signal});
          if(r.reason||r.code!==0)throw Object.assign(Error(r.reason||r.stderr.slice(0,500)||'程序退出码 '+r.code),{status:r.reason==='timeout'?'timeout':'runtime_error'});
          out.push(r.stdout.trim());
        }
        const actual=out[0], expected=o.mode==='reference'?out[1]:[...input].sort((a,b)=>a-b).join(' ');
        return sameOutput(actual,expected,o.tolerance)?null:{expected,actual};
      }
      const known=old.card && old.card.candidate===o.candidate&&old.card.reference===o.reference&&old.card.mode===o.mode?old.card.input:null;
      const inputs=replayOnly?[known]:[...(known&&known.length<=o.length&&known.every(n=>n>=o.min&&n<=o.max)?[known]:[]),...samples(o)];
      for(const start of inputs) {
        let input=start, diff=await compare(input);tested++;
        if(!diff)continue;
        const tryCase=async trial=>{
          if(attempts>=80||Date.now()>deadline-1800)return false;
          attempts++;
          let next;
          try { next=await compare(trial); }
          catch(error) {
            // Shrinking may reach an input on which a program cannot finish.
            // Retain the last verified output difference and keep cancellation effective.
            if(!signal.aborted && ['runtime_error','timeout'].includes(error.status))return false;
            throw error;
          }
          if(!next)return false;
          input=trial;diff=next;return true;
        };
        if(!replayOnly) {
          for(let size=Math.floor(input.length/2);size>=1;size=Math.floor(size/2)){
            for(let pos=0;pos+size<=input.length&&input.length>size;) {
              if(!await tryCase(input.slice(0,pos).concat(input.slice(pos+size))))pos+=size;
            }
          }
          for(let i=0;i<input.length;i++){
            for(const n of [0,Math.sign(input[i]),Math.trunc(input[i]/2)]) {
              if(n<o.min||n>o.max||Math.abs(n)>=Math.abs(input[i]))continue;
              const trial=[...input];trial[i]=n;await tryCase(trial);
            }
          }
        }
        const card={input,...diff,mode:o.mode,candidate:o.candidate,reference:o.reference,seed:o.seed};
        await projects.resolveRoot({projectId});
        await fs.mkdir(store,{recursive:true});await atomicWrite(filename(project.workspaceId),JSON.stringify({config:o,card}));
        return {status:'difference',tested,attempts,card};
      }
      return {status:'pass',tested,attempts};
    } catch(e){if(['timeout','runtime_error'].includes(e.status))return problem(e.status,e.message);throw e;}
    finally {await fs.rm(dir,{recursive:true,force:true,maxRetries:4,retryDelay:100});}
  }
  async function start(b,replay) {
    if(pending)reject('请等待当前检查完成。','busy');
    const controller=new AbortController();
    const promise=perform(b,replay,controller.signal);pending={controller,promise};
    try{return await promise;}finally{pending=null;}
  }
  return {state,async files(){const {project}=await projects.status();return {projectId:project?.available?project.id:null,name:project?.name||'',files:project?.available?await projects.coachFiles({projectId:project.id}):[]};},
    run:b=>start(b,false),replay:b=>start(b,true),async dispose(){const p=pending;if(p){p.controller.abort();await p.promise.catch(()=>{});}}};
}
module.exports={createCoach,samples,sameOutput};
