'use strict';
const {createHash}=require('node:crypto');
const hash=s=>createHash('sha256').update(s).digest('hex');
const clean=s=>s.replace(/\s+/gu,' ').trim();
const stop=new Set(('a an the and or of in to is are with which that this was were on for from as by you your let show find prove compute solution problem exercise question chapter lecture homework slide page example examples definition theorem following use using explain given what how why note notes answer proof see we be it if such have has where then using figure university school department college course student students professor introduction mathematical mathematics '+
  '一个 一种 以及 可以 其中 如果 因此 因为 所以 下列 下面 以下 证明 计算 求解 说明 例题 定义 定理 习题 讲义 作业 笔记 课程 大学 学院 教师 老师 教授 学生 答案 参考 讲课 页码 设有 我们 这里 是否 给出 什么 对于 进行 章节 练习').split(' '));
const vocabulary=[
 ['eigenvalue','特征值','eigenvalues'],['eigenvector','特征向量','eigenvectors'],['rank','秩','matrix rank'],['determinant','行列式','determinants'],
 ['vector','向量','vectors'],['matrix','矩阵','matrices'],['orthogonal','正交','orthogonality'],['dot product','点积','内积','inner product'],
 ['span','张成','linear span'],['linear independence','线性无关','linearly independent'],['derivative','导数','derivatives'],
 ['integral','积分','integrals'],['convergence','收敛','convergent'],['limit','极限','limits'],['recursion','递归','recursive'],
 ['induction','归纳法','归纳'],['invariant','不变量','invariants'],['entropy','熵'],['variance','方差'],['probability','概率']
];
const segmenter=new Intl.Segmenter('zh',{granularity:'word'});
for(const w of 'all every each there some consider about their they these those only also into thus them consists author copyright website homepage'.split(' '))stop.add(w);
const numberStart=/^\s*(?:#{1,6}\s+)?(?:第\s*[\d一二三四五六七八九十]+\s*题|(?:question|problem|exercise|题目|习题)\s*[\d一二三四五六七八九十]+|[（(]\d{1,3}[)）]|\d{1,3}[.．、)）](?!\d)|[一二三四五六七八九十]+、)/i;
function features(s) {
  const text=s.normalize('NFKC').toLowerCase();
  const english=' '+text.replace(/[^a-z]+/g,' ')+' ';
  const tokens=new Map();
  for(const alias of vocabulary) {
    if(alias.some(term=>/\p{Script=Han}/u.test(term)?text.includes(term):english.includes(' '+term+' ')))
      tokens.set('@'+alias[0],{label:alias[1]+' / '+alias[0],weight:1.8});
  }
  for(const word of text.match(/[a-z][a-z0-9]{1,40}/g)||[]) {
    if(stop.has(word))continue;
    tokens.set(word,{label:word,weight:1});
  }
  for(const run of text.match(/[\p{Script=Han}]+/gu)||[]) {
    for(const {segment} of segmenter.segment(run)) {
      if(segment.length>1&&!stop.has(segment))tokens.set(segment,{label:segment,weight:1});
    }
    for(let i=0;i<run.length-1;i++) {
      const pair=run.slice(i,i+2);
      if(!stop.has(pair)&&!tokens.has(pair))tokens.set(pair,{label:pair,weight:.35});
    }
  }
  return tokens;
}
function markdown(path,source) {
  const lines=source.replace(/^\uFEFF/,'').split(/\r?\n/);
  let start=0,buf=[],heading='',fence='',front=lines[0]?.trim()==='---';
  const refs=[];
  function flush(){
    const raw=buf.join('\n').trim();buf=[];
    if(!raw)return;
    refs.push({kind:'md',path,line:start+1,heading,text:raw.slice(0,1400),id:'L'+(start+1),fp:hash(raw).slice(0,16)});
  }
  for(let i=0;i<lines.length;i++){
    const s=lines[i],trim=s.trim();
    if(front){if(i && /^(---|\.\.\.)$/.test(trim))front=false;continue;}
    const mark=/^([\x60~]{3,})/.exec(trim);
    if(mark){flush();if(!fence)fence=mark[1];else if(mark[1][0]===fence[0]&&mark[1].length>=fence.length)fence='';continue;}
    if(fence)continue;
    if(!trim||/^[-_*]{3,}$/.test(trim)){flush();continue;}
    const head=/^#{1,6}\s+(.+)/.exec(trim);
    if(head){flush();heading=head[1].trim();start=i;buf=[s];continue;}
    if(numberStart.test(trim)||buf.join('').length>850)flush();
    if(!buf.length)start=i;
    buf.push(s);
  }
  flush();
  return refs;
}
function pdfRefs(path,doc) {
  return doc.paragraphs.map(p=>({kind:'pdf',path,page:p.page,id:p.id,fp:p.fp,text:p.text.trim().slice(0,1400)})).filter(p=>p.text);
}
function byQuestion(refs) {
  const out=[];
  for(const ref of refs){
    let lines=[],offset=0;
    function add(){if(lines.length)out.push({...ref,...(ref.kind==='md'?{line:ref.line+offset}:{}),text:clean(lines.join(' '))});}
    ref.text.split('\n').forEach((line,i)=>{
      if(numberStart.test(line)&&lines.length){add();lines=[];offset=i;}
      lines.push(line);
    });
    add();
  }
  const named=/^(?:#{1,6}\s*)?(?:exercise|question|problem|习题|题目|第\s*\d+\s*题)\s*\d*/i;
  const starts=out.some(r=>named.test(r.text)&&numberStart.test(r.text))?r=>named.test(r.text)&&numberStart.test(r.text):r=>numberStart.test(r.text);
  const marked=[];
  let current=null;
  for(const r of out){
    if(starts(r)){current={...r};marked.push(current);}
    else if(current && current.text.length<900 && r.text.trim() && !/^\d+$/.test(r.text))current.text=(current.text+' '+r.text).slice(0,1000);
  }
  return (marked.length?marked:out.filter(meaningful)).filter(r=>features(r.text).size>0);
}
function meaningful(r){
  const s=clean(r.text);
  if(s.length<8||/(\p{L})\1\1(\p{L})\2\2/u.test(s)||/^!?\[\[.*\]\]$/.test(s)||
     /^(?:主页|网址|联系方式|邮箱|授课教师|copyright|contact|e-?mail|homepage|website)\s*[:：]|^https?:\/\/|^[\w.+-]+@[\w.-]+$/i.test(s)||
     /^(?:#+\s*)?(?:contents|目录|谢谢|thank you|references|参考文献)\s*$/i.test(s))return false;
  return features(s).size>=2;
}
function representatives(refs){
  const groups=new Map();
  for(const r of refs){
    if(!meaningful(r))continue;
    const group=r.path+'\n'+(r.page||r.heading||r.id);
    if(!groups.has(group))groups.set(group,[]);
    groups.get(group).push(r);
  }
  const result=[];
  for(const group of groups.values()){
    const ranked=group.map(r=>({r,weight:Math.min(140,clean(r.text).length)+
      20*[...features(r.text).values()].filter(x=>x.weight>1).length})).sort((a,b)=>b.weight-a.weight);
    result.push(...ranked.slice(0,2).map(x=>x.r));
  }
  return result;
}
function searchable(refs){
  const rows=refs.map(ref=>({ref,terms:features(ref.text)})), index=new Map();
  rows.forEach(({terms},idx)=>{for(const term of terms.keys()){
    if(!index.has(term))index.set(term,[]);
    index.get(term).push(idx);
  }});
  return ref=>{
    const scores=new Map();
    for(const [word,meta] of features(ref.text)){
      const list=index.get(word);
      if(!list)continue;
      const weight=meta.weight*Math.log(1+(rows.length+.5)/(list.length+.5));
      for(const i of list){
        if(!scores.has(i))scores.set(i,{sum:0,items:[]});
        const s=scores.get(i);s.sum+=weight;s.items.push({word,meta,weight});
      }
    }
    return [...scores].filter(([,s])=>s.items.some(x=>x.word.startsWith('@')||x.meta.weight>=1 && (/^[a-z]{5,}$/.test(x.word)||/^\p{Script=Han}{2,}$/u.test(x.word))) ||
      s.items.filter(x=>x.meta.weight>=1).length>=2 || s.items.length>=4)
      .map(([i,s])=>({ref:rows[i].ref,score:s.sum*(clean(rows[i].ref.text).length>=32?1.2:.85)/Math.pow(5+rows[i].terms.size,.24),
        terms:s.items.sort((a,b)=>b.weight-a.weight).map(x=>x.meta.label).slice(0,5)}))
      .sort((a,b)=>b.score-a.score).slice(0,3).map(({ref,terms})=>({ref,terms}));
  };
}
function diverse(refs,max) {
  if(refs.length<=max)return refs;
  return Array.from({length:max},(_,i)=>refs[Math.floor(i*(refs.length-1)/(max-1))]);
}
function analyze({homework,lectures,notes,hasNotes,versions,warnings,lang}) {
  const zh=String(lang).startsWith('zh'), say=(en,cn)=>zh?cn:en;
  const qs=byQuestion(homework);
  const exam=searchable([...lectures,...notes].filter(meaningful));
  const questions=diverse(qs,24).map(ref=>({ref,hits:exam(ref)}));
  const lookup=searchable(notes.filter(meaningful));
  const unique=new Set(),topics=[];
  for(const ref of representatives(lectures)){
    const key=clean(ref.text).toLowerCase();if(unique.has(key)||!meaningful(ref))continue;
    unique.add(key);topics.push(ref);
  }
  const coverage=diverse(topics,32).map(ref=>{
    const hit=lookup(ref)[0]||null;
    return {ref,status:!hasNotes?'no-notes':hit?'linked':'check',hit};
  });
  if(qs.length>24)warnings.push(say('Showing 24 questions sampled across the assignment.','作业较长，已在全文范围抽取 24 道候选题。'));
  if(topics.length>32)warnings.push(say('Coverage samples 32 lecture passages across the material.','已从讲义前后各部分抽取 32 段核对笔记。'));
  const cards=[],added=new Set();
  function card(ref,reason){
    const id=hash(JSON.stringify([ref.path,versions[ref.path],ref.id,ref.line,ref.text])).slice(0,32);
    if(added.has(id)||cards.length>=15)return;
    added.add(id);
    const keywords=[...features(ref.text).values()].filter(k=>k.weight>=1).sort((a,b)=>b.weight-a.weight||b.label.length-a.label.length);
    const topic=keywords[0]?.label || ref.heading || (ref.page?'p. '+ref.page:'L'+ref.line);
    const prompt=reason==='assignment'?say('For this assignment, explain how you would start and justify one step using “'+topic+'”.','针对这道作业题，说明如何入手，并用“'+topic+'”解释其中一步。'):
      say('Explain “'+topic+'” in your own words and identify one detail in the source that supports your explanation.','用自己的话解释“'+topic+'”，再说出原文中一处支持你解释的细节。');
    cards.push({id,prompt,ref,reason,rating:null});
  }
  const groups=[coverage.filter(x=>x.status==='check').map(x=>[x.ref,'gap']),questions.map(q=>[q.ref,'assignment']),coverage.map(x=>[x.ref,'lecture'])];
  for(let i=0;i<32&&cards.length<15;i++)for(const group of groups)if(group[i])card(...group[i]);
  return {questions,coverage,cards};
}
module.exports={markdown,pdfRefs,analyze};
