'use strict';
const crypto = require('node:crypto');
const MINUTE = 60000;
const invalid = text => { throw Object.assign(new Error(text), {status:422}); };
const timestamp = n => Number.isSafeInteger(n) && n >= 0 && n < 4102444800000 && n % MINUTE === 0;
const digest = data=>crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex');

function intervals(list, locked) {
  if (!Array.isArray(list) || list.length > 80) invalid('最多可指定 80 个时段。');
  return list.map(v => {
    if (!timestamp(v?.start) || !timestamp(v.end) || v.end <= v.start) invalid('时段的结束必须晚于开始，精确到分钟。');
    return locked ? {start:v.start,end:v.end,title:String(v.title || '').slice(0,160)} : {start:v.start,end:v.end};
  });
}

// Min-cost maximum flow: use all feasible study minutes first, then maximize
// retention of saved task/minute pairs. Segment boundaries include every old block.
function allocate(tasks, segments) {
  const sink = tasks.length + segments.length + 1;
  const graph = Array.from({length:sink+1},()=>[]);
  function connect(a,b,capacity,cost) {
    const edge = {to:b,capacity,cost,back:graph[b].length};
    graph[b].push({to:a,capacity:0,cost:-cost,back:graph[a].length});
    graph[a].push(edge);
    return edge;
  }
  tasks.forEach((t,i)=>connect(0,i+1,t.minutes,0));
  const links=[];
  segments.forEach((s,j)=>{
    const node=tasks.length+1+j, minutes=(s.end-s.start)/MINUTE;
    connect(node,sink,minutes,0);
    tasks.forEach((t,i)=>{
      if(t.due>=s.end) links.push({s,t,minutes,edge:connect(i+1,node,minutes,s.old===t.id?0:1)});
    });
  });
  // Shortest augmenting paths include reverse edges to undo an earlier choice.
  while(true) {
    const dist=Array(graph.length).fill(Infinity), prev=[], queued=new Set([0]), queue=[0]; dist[0]=0;
    for(let i=0;i<queue.length;i++) {
      const from=queue[i]; queued.delete(from);
      for(const edge of graph[from]) {
        const d=dist[from]+edge.cost;
        if(edge.capacity<=0 || d>=dist[edge.to]) continue;
        dist[edge.to]=d; prev[edge.to]={from,edge};
        if(!queued.has(edge.to)) {queue.push(edge.to);queued.add(edge.to);}
      }
    }
    if(!prev[sink]) break;
    let n=Infinity;
    for(let k=sink;k!==0;k=prev[k].from) n=Math.min(n,prev[k].edge.capacity);
    for(let k=sink;k!==0;k=prev[k].from) {
      const e=prev[k].edge; e.capacity-=n; graph[k][e.back].capacity+=n;
    }
  }
  const blocks=[], totals=new Map(), cursor=new Map();
  let retained=0;
  for(const {s,t,minutes,edge} of links) {
    const used=minutes-edge.capacity;
    if(!used) continue;
    const start=cursor.get(s) ?? s.start, end=start+used*MINUTE;
    const last=blocks.at(-1);
    if(last?.taskId===t.id && last.end===start) last.end=end;
    else blocks.push({taskId:t.id,start,end});
    cursor.set(s,end); totals.set(t.id,(totals.get(t.id)||0)+used);
    if(s.old===t.id) retained+=used;
  }
  return {blocks,totals,retained};
}

function previewSchedule(input, previous, now=Date.now()) {
  if(input.revision!==previous.revision) throw Object.assign(new Error('计划已变更，请重新打开。'),{status:409});
  if(!Array.isArray(input.tasks) || input.tasks.length>48) invalid('最多可安排 48 项任务。');
  const ids=new Set();
  const tasks=input.tasks.map(t=>{
    if(typeof t?.id!=='string' || !t.id || t.id.length>128 || ids.has(t.id) || !String(t.title || '').trim() ||
      !timestamp(t.due) || !Number.isSafeInteger(t.minutes) || t.minutes<0 || t.minutes>100800) invalid('请填写唯一任务、剩余分钟数和截止时间。');
    ids.add(t.id);
    return {id:t.id,title:String(t.title).trim().slice(0,160),minutes:t.minutes,due:t.due,...(t.assignmentKey?{assignmentKey:String(t.assignmentKey).slice(0,512)}:{})};
  });
  const windows=intervals(input.windows,false), locks=intervals(input.locks,true);
  const cutoff=Math.ceil(now/MINUTE)*MINUTE;
  const saved=previous.blocks.filter(b=>ids.has(b.taskId) && b.end>cutoff);
  const points=[...new Set([cutoff,...tasks.map(t=>t.due),...[...windows,...locks,...saved].flatMap(v=>[v.start,v.end])])].filter(x=>x>=cutoff).sort((a,b)=>a-b);
  const segments=[];
  for(let i=1;i<points.length;i++) {
    const start=points[i-1],end=points[i], covers=v=>v.start<=start && v.end>=end;
    if(windows.some(covers) && !locks.some(covers)) segments.push({start,end,old:saved.find(covers)?.taskId});
  }
  const {blocks,totals,retained}=allocate([...tasks].sort((a,b)=>a.due-b.due),segments);
  const shortages=tasks.map(t=>({taskId:t.id,minutes:t.minutes-(totals.get(t.id)||0)})).filter(s=>s.minutes);
  const oldMinutes=new Map();
  for(const b of saved) oldMinutes.set(b.taskId,(oldMinutes.get(b.taskId)||0)+(b.end-Math.max(b.start,cutoff))/MINUTE);
  const comparable=tasks.reduce((sum,t)=>sum+Math.min(oldMinutes.get(t.id)||0,totals.get(t.id)||0),0);
  const result={tasks,windows,locks,blocks,shortages,shortfall:shortages.reduce((n,s)=>n+s.minutes,0),
    movedMinutes:comparable-retained,revision:previous.revision};
  return {...result,token:digest(result)};
}
module.exports={previewSchedule};
