'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {createHash,randomUUID}=require('node:crypto');
const {verifiedSubdirectory}=require('./canvas-api');
const {createFile}=require('./new-file');
const {previewSchedule}=require('./study-schedule');
const maxTotal=64*1024*1024;
const hash=data=>createHash('sha256').update(data).digest('hex');
const reject=(message,status=422)=>{throw Object.assign(new Error(message),{status});};
const initial=()=>({revision:0,deliveries:[],plan:{revision:0,tasks:[],windows:[],locks:[],blocks:[]}});
function cleanPath(p) {
  if(typeof p!=='string'||p.length>1024||p.split('/').some(s=>!s||s.startsWith('.')||s==='node_modules'||/[<>:"\\|?*\x00-\x1f]|[. ]$/.test(s)||/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(s))) reject('请选择笔记库中的普通文件。');
  return p;
}
async function content(root,p,limit=maxTotal) {
  const target=path.join(root,cleanPath(p));
  try {
    if(path.relative(target,await fs.realpath(target))!=='' || !(await fs.lstat(target)).isFile()) reject('文件位置不可用。');
    const f=await fs.open(target,'r');
    try {
      const attr=await f.stat(); if(attr.size>limit) reject('文件超过大小限制。');
      const data=await f.readFile(); if(data.length>limit) reject('文件超过大小限制。');
      return {data,sha:hash(data)};
    } finally {await f.close();}
  } catch(e) {if(e.code==='ENOENT'||e.code==='ENOTDIR') return null;throw e;}
}
async function inspectPdf(data) {
  if(!data.subarray(0,1024).includes(Buffer.from('%PDF-'))) return false;
  const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task=getDocument({data:Uint8Array.from(data),isEvalSupported:false,useSystemFonts:false,verbosity:0,stopAtErrors:true});
  try {const doc=await task.promise; if(!doc.numPages)return false; await doc.getPage(1);return true;}
  catch {return false;} finally {await task.destroy();}
}
function normalizedSlot(s) {
  const ext=String(s?.ext||'').trim().toLowerCase().replace(/^\./,'');
  const label=String(s?.label||'').trim();
  if(!/^[a-z0-9]{1,12}$/.test(ext)||!label||label.length>160||!Number.isSafeInteger(s.maxBytes)||s.maxBytes<=0||s.maxBytes>maxTotal) reject('请填写附件名、扩展名与有效的大小上限。');
  const source=s.source?cleanPath(s.source):'';
  if(source && !/\.md$/i.test(source)) reject('请选择 Markdown 源报告。');
  return {label,ext,maxBytes:s.maxBytes,path:cleanPath(s.path),source};
}
function createLocalTools({vault,atomicWrite,withFileLock,corrections,printPdf}) {
  async function check(root,d,changes) {
    const items=[],files=[],digests=[],seen=new Map(),names=new Map();
    let size=0;
    for(const [index,s] of d.slots.entries()) {
      const item={index,label:s.label,path:s.path,ext:s.ext,source:s.source,status:'ready',message:'附件检查通过。'};
      const correct=changes.filter(c=>c.report===s.source||c.report===s.origin).at(-1);
      let artifact,source;
      try {
        source=s.source?await content(root,s.source,8*1024*1024):null;
        item.sourceExists=!!source;
        artifact=await content(root,s.path,Math.min(s.maxBytes,maxTotal-size));
        if(!artifact) Object.assign(item,{status:'missing',message:'缺少必需附件。'});
        else if(!artifact.data.length || path.extname(s.path).toLowerCase()!=='.'+s.ext || (s.ext==='pdf'&&!await inspectPdf(artifact.data))) Object.assign(item,{status:'invalid',message:'文件为空、格式不符或 PDF 无法打开。'});
        else if(s.source&&!source) Object.assign(item,{status:'missing',message:'找不到关联的源报告。'});
        else if(s.source && !s.proof) Object.assign(item,{status:'unknown',message:'请确认这份交付件对应当前源报告，或重新导出。'});
        else if(s.source && (source.sha!==s.proof.source || artifact.sha!==s.proof.artifact)) Object.assign(item,{status:source.sha!==s.proof.source && artifact.sha===s.proof.artifact?'stale':'unknown',message:'源报告或交付件已变化，请重新核对版本。'});
        if(artifact) {
          size+=artifact.data.length;
          const name=path.basename(s.path).normalize('NFC').toLowerCase();
          if(seen.has(artifact.sha)||names.has(name)) Object.assign(item,{status:'duplicate',message:'与另一项内容或交付文件名重复。'});
          seen.set(artifact.sha,index); names.set(name,index);
        }
      } catch(e) {if(e.status!==422 && e.code!=='EACCES')throw e;Object.assign(item,{status:'invalid',message:e.message});}
      if(correct && correct.draft!==s.source && correct.draft!==s.reviewed) Object.assign(item,{status:'correction',draft:correct.draft,message:'讲义勘误生成了订正草稿，请选择本次采用的源报告。'});
      files.push({artifact,source}); digests.push([artifact?.sha,source?.sha]); items.push(item);
    }
    if(size>maxTotal) Object.assign(items.at(-1),{status:'invalid',message:'附件合计超过 64 MiB。'});
    const report={id:d.id,ok:items.every(i=>i.status==='ready'),items,paths:items.map(i=>i.path)};
    return {files,report:{...report,token:hash(JSON.stringify([d,report,digests]))}};
  }
  async function handle(action,b={}) {
    const root=await fs.realpath(vault());
    let dir=root;
    for(const name of ['.obsidian','graphite','local-tools']) dir=await verifiedSubdirectory(dir,name);
    const stateFile=path.join(dir,'state.json');
    return withFileLock(stateFile,async()=>{
      let state;
      try {state=JSON.parse(await fs.readFile(stateFile,'utf8'));} catch(e){if(e.code!=='ENOENT')throw e;state=initial();}
      const changes=await corrections(root);
      const publicState=()=>({...state,corrections:changes});
      const save=async()=>{state.revision++;await atomicWrite(stateFile,JSON.stringify(state));};
      if(action==='state') return publicState();
      if(action==='verify-pack') {
        if(!b.assignmentKey || !Array.isArray(b.paths) || !b.paths.length)reject('请选择已备好的交付包。');
        for(const entry of state.deliveries.filter(x=>x.assignmentKey===b.assignmentKey)) {
          const {report,files}=await check(root,entry,changes);
          const names=entry.slots.map(s=>path.basename(s.path));
          const paths=names.map(n=>'Graphite Deliveries/Packages/'+report.token.slice(0,32)+'/'+n);
          if(!report.ok || JSON.stringify(paths)!==JSON.stringify(b.paths))continue;
          for(const [i,p] of paths.entries())if((await content(root,p))?.sha!==files[i].artifact.sha)reject('备交副本已改变，请重新准备。',409);
          return {digests:files.map(f=>f.artifact.sha),inputs:entry.slots.flatMap(s=>[s.path,s.source].filter(Boolean))};
        }
        reject('作业、勘误或交付件已有变化，请重新检查。',409);
      }
      if(action==='schedule-preview'||action==='schedule-save') {
        const plan=previewSchedule(b,state.plan);
        if(action==='schedule-preview')return plan;
        if(plan.token!==b.token)reject('预览已改变，请重新计算。',409);
        const {token,...value}=plan;
        state.plan={...value,revision:state.plan.revision+1};await save();return state.plan;
      }
      let d=state.deliveries.find(x=>x.id===b.id);
      if(action==='delivery-save') {
        if(b.revision!==state.revision || (b.id&&!d))reject('清单已变更，请刷新。',409);
        if(typeof b.title!=='string'||!b.title.trim()||b.title.length>160||!Array.isArray(b.slots)||!b.slots.length||b.slots.length>20)reject('请填写作业标题并选择 1 至 20 项必需附件。');
        const old=d?.slots||[], used=new Set();
        const slots=b.slots.map((raw,index)=>{
          const s=normalizedSlot(raw);
          let j=old.findIndex((p,i)=>!used.has(i)&&p.path===s.path);
          if(j<0)j=old.findIndex((p,i)=>!used.has(i)&&p.label===s.label);
          if(j<0&&!used.has(index))j=index;
          used.add(j);const was=old[j];
          return {...s,...(was?.proof?{proof:was.proof}:{}),...(s.source===was?.source?{origin:was.origin,reviewed:was.reviewed}:{})};
        });
        if(!d){d={id:randomUUID()};state.deliveries.push(d);}
        Object.assign(d,{title:b.title.trim(),assignmentKey:String(b.assignmentKey||'').slice(0,512),slots});await save();return publicState();
      }
      if(!d)reject('找不到这份交付清单。',404);
      const {files,report}=await check(root,d,changes);
      if(action==='delivery-check')return report;
      if(b.token!==report.token)reject('清单、源文件或附件已变化，请重新检查。',409);
      if(action==='delivery-pack') {
        if(!report.ok)reject('请先处理未通过的项目。');
        const home=await verifiedSubdirectory(root,'Graphite Deliveries');
        const packages=await verifiedSubdirectory(home,'Packages');
        const key=report.token.slice(0,32), final=path.join(packages,key);
        const paths=d.slots.map(s=>'Graphite Deliveries/Packages/'+key+'/'+path.basename(s.path));
        let exists=false;
        try {const stat=await fs.lstat(final);if(!stat.isDirectory()||stat.isSymbolicLink())reject('备交包位置已被占用。',409);exists=true;}catch(e){if(e.code!=='ENOENT')throw e;}
        if(exists) {
          for(const [i,p] of paths.entries())if((await content(root,p))?.sha!==files[i].artifact.sha)reject('先前生成的备交包已被修改，请另存其中的编辑。',409);
        } else {
          const tmp=await fs.mkdtemp(path.join(packages,'.prepare-'));
          try {
            for(const [i,s] of d.slots.entries())await fs.writeFile(path.join(tmp,path.basename(s.path)),files[i].artifact.data,{flag:'wx'});
            await fs.rename(tmp,final);
          }finally{await fs.rm(tmp,{recursive:true,force:true});}
        }
        return {paths,folder:'Graphite Deliveries/Packages/'+key};
      }
      const item=report.items[b.index], s=d.slots[b.index], f=files[b.index];
      if(!Number.isSafeInteger(b.index)||!item)reject('请选择附件。');
      if(action==='delivery-review') {
        if(!item.draft||!['adopt','keep'].includes(b.decision))reject('请选择订正草稿或当前版本。');
        s.reviewed=item.draft;
        if(b.decision==='adopt'){s.origin=s.origin||s.source;s.source=item.draft;}
      } else if(action==='delivery-confirm') {
        if(item.status!=='unknown'||!f.artifact||!f.source)reject('当前状态无法确认，请重新导出。');
        s.proof={artifact:f.artifact.sha,source:f.source.sha};
      } else if(action==='delivery-export') {
        if(!s.source || !f.source || s.ext!=='pdf' || item.status==='correction')reject('请先选定一份 Markdown 源报告和 PDF 交付格式。');
        if(!printPdf)reject('请在桌面端导出 PDF。');
        const bytes=await printPdf(f.source.data.toString('utf8'));
        if(bytes.length>s.maxBytes||!await inspectPdf(bytes))reject('导出的 PDF 无效或超出附件大小上限。');
        if((await content(root,s.source))?.sha!==f.source.sha)reject('导出期间源报告有改动，请重试。',409);
        const exportHome=await verifiedSubdirectory(await verifiedSubdirectory(root,'Graphite Deliveries'),'Exports');
        const child=randomUUID(), folder=await verifiedSubdirectory(exportHome,child);
        const name=path.basename(s.path,path.extname(s.path))+'.pdf';
        await createFile(path.join(folder,name),bytes);
        s.path='Graphite Deliveries/Exports/'+child+'/'+name;
        s.proof={artifact:hash(bytes),source:f.source.sha};
      } else reject('未知操作。',404);
      await save();return (await check(root,d,changes)).report;
    });
  }
  return {handle};
}
module.exports={createLocalTools};
