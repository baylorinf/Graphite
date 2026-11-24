'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {verifiedSubdirectory}=require('./canvas-api');
const {extractPdfText}=require('./errata');
const {markdown,pdfRefs,analyze}=require('./material-index');
const hash=value=>createHash('sha256').update(value).digest('hex');
const defaults=()=>({homework:'',lectures:[],notes:[]});
function fail(status,message){throw Object.assign(new Error(message),{status});}
function selectedFiles(input){
  if(!input || typeof input.homework!=='string' || !Array.isArray(input.lectures)||!input.lectures.length||input.lectures.length>4||
    !Array.isArray(input.notes)||input.notes.length>6)fail(422,'请选择 1–4 份讲义和最多 6 份笔记。 / Choose 1–4 lectures and up to 6 notes.');
  const paths=[...input.lectures,...input.notes,...(input.homework?[input.homework]:[])];
  for(const rel of paths)if(typeof rel!=='string'||rel.length>1000||!/\.(pdf|md)$/i.test(rel)||
    rel.split('/').some(s=>!s||s.startsWith('.')||s.toLowerCase()==='node_modules'||/[<>:"\\|?*\x00-\x1f]|[. ]$/.test(s)||/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(s)))fail(422,'请选择笔记库内的 PDF 或 Markdown。 / Select PDF or Markdown files in this vault.');
  if(new Set(paths.map(p=>p.normalize('NFC').toLowerCase())).size!==paths.length)fail(422,'同一份材料只能承担一个角色。 / A file can have only one role.');
  return {homework:input.homework,lectures:input.lectures,notes:input.notes};
}
const MB=1024*1024;
async function readMaterial(root,rel,budget=24*MB){
  const file=path.join(root,rel);
  if(path.relative(file,await fs.realpath(file))!=='' || !(await fs.lstat(file)).isFile())
    fail(422,'文件不在选定位置。 / The source is not a regular vault file.');
  const fd=await fs.open(file,'r');
  try{
    const max=Math.min(budget,rel.toLowerCase().endsWith('.pdf')?24*MB:2*MB);
    const stat=await fd.stat();
    if(stat.size>max)fail(413,'材料超过读取上限。 / File or selection exceeds the size limit.');
    const bytes=await fd.readFile();
    if(bytes.length>max)fail(413,'材料超过读取上限。 / File or selection exceeds the size limit.');
    return {bytes,version:hash(bytes)};
  }finally{await fd.close();}
}
const locationKey=r=>JSON.stringify([r.path,r.id,r.line,r.text]);
const allRefs=view=>[
  ...view.questions.flatMap(q=>[q.ref,...q.hits.map(h=>h.ref)]),
  ...view.coverage.flatMap(c=>c.hit?[c.ref,c.hit.ref]:[c.ref]),...view.cards.map(c=>c.ref)
];
function ordered(cards,ratings){
  const rank={again:0,new:1,recalled:2};
  return cards.map(card=>({...card,rating:ratings[card.id]?.value||null})).sort((a,b)=>
    rank[a.rating||'new']-rank[b.rating||'new'] || (ratings[a.id]?.at||0)-(ratings[b.id]?.at||0));
}
function createMaterialLab({vault,atomicWrite,withFileLock}){
  let current=null;
  const cache=new Map();
  async function passages(root,rel,src,lang){
    const key=hash(JSON.stringify([root,rel,src.version,lang]));
    if(cache.has(key))return cache.get(key);
    const warnings=[];
    const say=(en,zh)=>String(lang).startsWith('zh')?zh:en;
    let refs;
    if(/\.pdf$/i.test(rel)){
      const doc=await extractPdfText(src.bytes,{maxPages:160});
      refs=pdfRefs(rel,doc);
      const n=doc.indexedPages||doc.pages,missing=n-new Set(refs.map(r=>r.page)).size;
      if(missing)warnings.push(say(missing+' page(s) have no extractable text (scan or blank).',missing+' 页没有可提取的文字（扫描页或空白页）。'));
      if(n<doc.pages)warnings.push(say('Indexed the first '+n+' of '+doc.pages+' pages.','已读取前 '+n+' 页，共 '+doc.pages+' 页。'));
    }else refs=markdown(rel,src.bytes.toString('utf8'));
    if(refs.length>1200){refs=refs.slice(0,1200);warnings.push(say('Passage limit reached (1,200).','已达每份材料 1,200 段的读取上限。'));}
    if(!refs.length)warnings.push(say('No text passages found.','未读到文字段落。'));
    const item={refs,warnings};
    if(cache.size>=12)cache.delete(cache.keys().next().value);
    cache.set(key,item);return item;
  }
  async function scan(root,selection,lang) {
    const roles={homework:[],lectures:[],notes:[]},versions=Object.create(null),warnings=[];
    let bytesRead=0,files=0;
    for(const role of Object.keys(roles)){
      const list=role==='homework'?(selection.homework?[selection.homework]:[]):selection[role];
      for(const rel of list){
        try{
          const src=await readMaterial(root,rel,72*MB-bytesRead);bytesRead+=src.bytes.length;versions[rel]=src.version;
          const doc=await passages(root,rel,src,lang);
          roles[role].push(...doc.refs);warnings.push(...doc.warnings.map(w=>rel+' · '+w));
          if(doc.refs.length)files++;
        }catch(e){
          const unavailable=/ENOENT|ENOTDIR|EACCES|EPERM/.test(e.code||'');
          warnings.push(rel+' · '+(unavailable?'文件缺失或无法读取。 / Missing or unavailable file.':e.message));
        }
      }
    }
    const token=hash(JSON.stringify([root,selection,versions]));
    const results=analyze({...roles,hasNotes:roles.notes.length>0,versions,warnings,lang});
    return {root,versions,result:{token,selection,stats:{files,passages:Object.values(roles).reduce((s,rows)=>s+rows.length,0)},warnings,...results}};
  }
  async function handle(action,body={},lang='en',scope=''){
    const root=await fs.realpath(vault()),vaultId=hash(root);
    if(action!=='state'&&scope!==vaultId)fail(409,'笔记库已更换，请重新打开。 / Reopen in the current vault.');
    let dir=root;
    for(const name of ['.obsidian','graphite','material-lab'])dir=await verifiedSubdirectory(dir,name);
    const file=path.join(dir,'state.json');
    async function load(){
      try{
        if(!(await fs.lstat(file)).isFile())fail(409,'Invalid material lab state.');
        const data=JSON.parse(await fs.readFile(file,'utf8'));
        if(data.schema!==1)fail(409,'Unsupported material lab state.');
        return data;
      }catch(e){if(e.code!=='ENOENT')throw e;return {schema:1,selection:defaults(),revision:0,token:null,ratings:{}};}
    }
    if(action==='state'){const s=await load();return {scope:vaultId,selection:s.selection,revision:s.revision};}
    if(action==='scan'){
      const selection=selectedFiles(body.selection);
      const s=await load();
      if(s.revision!==body.revision)fail(409,'材料选择已更新，请重新打开。 / Material selection changed. Reopen.');
      const view=await scan(root,selection,lang);
      return withFileLock(file,async()=>{
        const d=await load();
        if(d.revision!==s.revision && d.token!==view.result.token)fail(409,'材料选择已更新。 / Material selection changed.');
        if(d.token!==view.result.token){
          d.token=view.result.token;d.selection=selection;d.revision++;
          await atomicWrite(file,JSON.stringify(d));
        }
        current=view;
        return {...view.result,revision:d.revision,cards:ordered(view.result.cards,d.ratings)};
      });
    }
    const snap=current;
    if(!snap||snap.root!==root||snap.result.token!==body.token)fail(409,'请重新分析材料。 / Analyze the current materials again.');
    const stale=()=>fail(409,'原文已改变或已移走，请重新分析。 / The source changed. Analyze again.');
    async function verify(rel){
      let v;try{v=(await readMaterial(root,rel)).version;}catch{stale();}
      if(v!==snap.versions[rel])stale();
    }
    if(action==='resolve'){
      const ref=body.ref&&allRefs(snap.result).find(r=>locationKey(r)===locationKey(body.ref));
      if(!ref)fail(404,'找不到这处来源。 / Source not found.');
      await verify(ref.path);return {ref};
    }
    if(action!=='rate')fail(404,'Unknown material action');
    const card=snap.result.cards.find(c=>c.id===body.id);
    if(!card||!['again','recalled'].includes(body.rating))fail(422,'Invalid rehearsal feedback.');
    await verify(card.ref.path);
    return withFileLock(file,async()=>{
      const d=await load();if(d.token!==body.token)stale();
      const before=d.ratings[card.id]?.value||null;
      if(before!==body.rating){
        if(before!==body.expected)fail(409,'抽练记录已更新，请重新分析。 / Rehearsal changed. Analyze again.');
        d.ratings[card.id]={value:body.rating,at:Date.now()};
        const ids=Object.keys(d.ratings);
        if(ids.length>1500)delete d.ratings[ids.sort((a,b)=>d.ratings[a].at-d.ratings[b].at)[0]];
        await atomicWrite(file,JSON.stringify(d));
      }
      return {cards:ordered(snap.result.cards,d.ratings)};
    });
  }
  return handle;
}
module.exports={createMaterialLab};
