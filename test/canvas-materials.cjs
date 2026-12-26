'use strict';
require('./isolate.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { courseContent } = require('../canvas-course-content');
const { compactLegacyMath } = require('../canvas-math');
const { playerUrl } = require('../canvas-media');
const { studyFilename } = require('../electron/canvas-desktop');
const { createCanvasService } = require('../canvas-service');
const { pullMaterials } = require('../canvas-pull');
const { mirrorToCourses } = require('../canvas-mirror');
const player='https://vshare.sjtu.edu.cn/play/12345678-1234-4000-8123-123456789abc';
const assignment='https://oc.sjtu.edu.cn/courses/12/assignments/34';
const legacy='设\n𝑓\n∈\n𝑅\n[\n𝑎\n,\n𝑏\n]\n且周期为\nT\n(\nT\n>\n0\n)\n\n下一题';
const rendered='设 𝑓∈𝑅[𝑎,𝑏] 且周期为 T(T>0)\n\n下一题';
const formula='<math><mfrac><msup><mi>x</mi><mn>2</mn></msup><msqrt><mi>y</mi></msqrt></mfrac></math>';
const eq=(type,tex,display=false)=>({type,tex,display});
test('native, Canvas image, KaTeX, and both MathJax representations keep one expression each',()=>{
  const html='<p>Compute '+formula+'.</p><p><img class="equation_image" data-equation-content="a+b" alt="LaTeX: a+b"></p>'+
    '<span class="katex-display"><span class="katex"><math><semantics><mi>a</mi><annotation encoding="application/x-tex">a_1</annotation></semantics></math><span aria-hidden="true">Repeated</span></span></span>'+
    '<mjx-container display="true"><mjx-math>visual</mjx-math><mjx-assistive-mml><math><msub><mi>x</mi><mn>1</mn></msub></math></mjx-assistive-mml></mjx-container>'+
    '<span class="MathJax_Preview">preview</span><span class="MathJax">visual</span><script type="math/tex">t+1</script><script>ignored()</script>';
  const r=courseContent(html,'12');
  assert.deepEqual(r.parts.filter(p=>p.type==='math'),[eq('math','\\frac{{x}^{2}}{\\sqrt{y}}'),eq('math','a+b'),eq('math','a_1',true),eq('math','{x}_{1}',true),eq('math','t+1')]);
  assert.match(r.text,/Compute .*?\.\n/);assert.doesNotMatch(r.text,/Repeated|visual|preview|ignored/);
  assert.equal(courseContent('<math><mi mathvariant="double-struck">R</mi><mo>∈</mo><mi>ℕ</mi></math>',12).parts[0].tex,'\\mathbb{R}\\in ℕ');
  assert.deepEqual(courseContent('<p>Shown</p><div style="display: none !important"><a href="/courses/12/files/7">Hidden</a></div>',12),{text:'Shown',attachments:[]});
});
test('old cached glyphs recover without losing paragraph, checklist or list boundaries',()=>{
  assert.equal(compactLegacyMath(legacy),rendered);
  for(const s of ['A\nB\nC','1\n2\n3','one\n+\ntwo','1. Read\n2. Write','A\n\n=\n\nB'])assert.equal(compactLegacyMath(s),s);
  assert.equal(compactLegacyMath(rendered),rendered);
});
test('connected and offline reads of the same assignment use rich source or restored cached text',async()=>{
  const old={id:'34',title:'Weekly problem',description:legacy,url:assignment};
  let persisted={portalSyncEnabled:true,webVerified:false,webSessionId:'a',user:'Example',snapshot:{webIdentity:'17',courses:[{id:'12',name:'Geometry',assignments:[old]}]},calendar:{events:[]}};
  const make=()=>createCanvasService({vault:os.tmpdir(),migrate:false,autoPullMs:0,storage:{load:async()=>structuredClone(persisted),save:async s=>{persisted=structuredClone(s);}},
    desktop:{readWeb:async()=>({html:'<p>Compute '+formula+'</p>',title:old.title})}});
  assert.equal((await make().handle('POST','read',{url:assignment})).text,rendered);
  persisted.webVerified=true;
  const live=await make().handle('POST','read',{url:assignment});
  assert.equal(live.source,'live');assert.equal(live.parts[1].type,'math');
  persisted.webVerified=false;
  assert.deepEqual((await make().handle('POST','read',{url:assignment})).parts,live.parts);
});
test('media opening resolves the current unlocked course item and keeps the player address canonical',async()=>{
  assert.equal(playerUrl(player+'?temporary=value#info'),player);
  for(const u of [player.replace('https:','http:'),player.replace('.edu.cn','.edu.cn.example.com'),player.replace('vshare','user@vshare'),player+'/extra',player.replace('/play/','/login/')]) assert.equal(playerUrl(u),null);
  const opened=[], snapshot={webIdentity:'17',courses:[{id:'12',modules:[{items:[{id:'7',mediaUrl:player}]},{locked:true,items:[{id:'8',mediaUrl:player}]}]}]};
  const svc=createCanvasService({vault:os.tmpdir(),autoPullMs:0,migrate:false,storage:{load:async()=>({webVerified:true,portalSyncEnabled:true,snapshot})},desktop:{openPortal:async u=>opened.push(u)}});
  const call=(id,rest={})=>svc.handle('POST','play-media',{kind:'module',courseId:'12',id,...rest});
  assert.deepEqual(await call('7',{url:'https://example.com'}),{opened:true});
  await assert.rejects(call('8'),e=>e.status===404);await assert.rejects(call('7',{courseId:'13'}));await assert.rejects(call('7',{kind:'constructor'}));
  assert.deepEqual(opened,[player]);
});
test('web lectures migrate from the old hidden-only mirror and preserve the original bytes',async t=>{
  assert.equal(studyFilename('handout.HTML'),'handout.HTML');assert.equal(studyFilename('Week 1.htm'),'Week 1.htm');assert.equal(studyFilename('file.html.exe'),null);
  const base=await fs.mkdtemp(path.join(os.tmpdir(),'material-test-'));t.after(()=>fs.rm(base,{recursive:true,force:true}));
  const relative='.graphite/canvas/Geometry (12)/handout.HTML';
  await fs.mkdir(path.join(base,path.dirname(relative)),{recursive:true});await fs.writeFile(path.join(base,relative),'<h1>Course handout</h1>');
  const args={vault:base,courses:[{id:'12',name:'Geometry',files:[{id:'7',name:'handout.HTML'}]}],links:{'12':'Geometry'},cache:{'12/7':{path:relative}},mirrored:{'12/7':relative}};
  const result=await mirrorToCourses(args);
  assert.equal(result.report.failed.length,0);assert.match(result.mirrored['12/7'],/^Geometry\/Canvas-HTML\/handout\.HTML$/);
  assert.deepEqual(await fs.readFile(path.join(base,result.mirrored['12/7'])),await fs.readFile(path.join(base,relative)));
  assert.equal((await mirrorToCourses({...args,mirrored:result.mirrored})).report.added.length,0);
});
test('one pull writes typeset homework notes and a deduplicated course video list without downloading a stream',async t=>{
  const vault=await fs.mkdtemp(path.join(os.tmpdir(),'material-notes-'));t.after(()=>fs.rm(vault,{recursive:true,force:true}));
  const rich=courseContent('<p>Compute '+formula+'</p>','12');
  const args={vault,courses:[{id:'12',name:'Geometry',assignments:[{id:'34',title:'Task',url:assignment,description:rich.text,parts:rich.parts}],modules:[{items:[{title:'Watch one',mediaUrl:player},{title:'Same recording',mediaUrl:player}]}]}],download:()=>assert.fail('player is not a download')};
  const {result,noteCache}=await pullMaterials({...args,onProgress(){}});
  assert.equal(result.failed.length,0);assert.match(await fs.readFile(path.join(vault,noteCache['12/34'].path),'utf8'),/\$\\frac.+\$/);
  const md=await fs.readFile(path.join(vault,noteCache['12/videos'].path),'utf8');
  assert.equal(md.split(player).length,2);assert.match(md,/Watch one/);
});
