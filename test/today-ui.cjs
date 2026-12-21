// Real Graphite UI with a local, disposable vault. No requests to Canvas or a model.
require('./isolate.cjs');
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium, _electron } = require(process.env.GRAPHITE_PLAYWRIGHT || path.join(process.env.USERPROFILE || '',
  '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'));
const shots = process.env.GRAPHITE_UX_PREVIEW;

// Optional desktop pass against the unpacked installer or the source checkout.
async function openApp(vault, storage) {
  const exe=process.env.GRAPHITE_TEST_EXE;
  if (!exe && !process.env.GRAPHITE_UX_ELECTRON) {
    const port=await require('../server.js').start({vault});
    const browser=await chromium.launch({headless:true,executablePath:process.env.GRAPHITE_CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe'});
    const p=await browser.newPage({viewport:{width:1280,height:780}});
    return {browser,p,base:'http://127.0.0.1:'+port};
  }
  const temp=process.env.GRAPHITE_TEST_ISOLATED, repo=path.resolve(__dirname,'..'), hold=path.join(temp,'hold.js');
  // Electron restores localStorage in preload on every navigation. Provide its initial values
  // before the first app load and let the renderer persist tab and review state normally.
  const profile=await fs.mkdtemp(path.join(temp,'today-profile-'));
  await fs.writeFile(path.join(profile,'config.json'),JSON.stringify({lang:'zh-CN',storage}));
  const marker='/* hold today-ui self-test */ new Promise(()=>{})';
  await fs.writeFile(hold,marker);
  const browser=await _electron.launch({executablePath:exe || require('electron'),cwd:repo,
    args:[...(exe?[]:[repo]),'--selftest','--selftest-hidden','--disable-background-timer-throttling','--vault='+vault,
      '--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding','--force-device-scale-factor=1','--disable-gpu',
      '--user-data-dir='+profile,'--update-folder='+temp,'--update-repo=disabled','--selftest-eval-file='+hold]});
  try {
    const p=await browser.firstWindow();
    p.setDefaultTimeout(10000);
    const desktop=await browser.browserWindow(p);
    await desktop.evaluate((w,marker)=>{
      if(w.isVisible())throw Error('The test requires a hidden window');
      // The built-in self-test exits after evaluating its script. A renderer promise is
      // destroyed by reload, so hold only the test marker in the main process instead.
      const execute=w.webContents.executeJavaScript.bind(w.webContents);
      w.webContents.executeJavaScript=(source,...args)=>source===marker?new Promise(()=>{}):execute(source,...args);
      w.webContents.setBackgroundThrottling(false);
      // Keep Chromium producing fresh frames when the native window is hidden.
      w.webContents.beginFrameSubscription(true,()=>{});
      w.setContentSize(1280,780);
    },marker);
    await p.waitForFunction(()=>window.app?.commands && typeof window.__moFlush==='function',null,{polling:50});
    await p.waitForFunction(()=>innerWidth===1280 && innerHeight===780,null,{polling:50});
    return {browser,p,desktop,base:new URL(p.url()).origin};
  } catch(e) {await browser.close();throw e}
}

async function run() {
  const vault = await fs.mkdtemp(path.join(process.env.GRAPHITE_TEST_ISOLATED, 'today-'));
  const note = '数据结构/最短路径.md', other = '线性代数/特征值与特征向量.md';
  await fs.mkdir(path.dirname(path.join(vault, note)), {recursive:true});
  await fs.mkdir(path.dirname(path.join(vault, other)), {recursive:true});
  await fs.writeFile(path.join(vault,note), Array.from({length:11},(_,i)=>'例题 '+(i+1)+' :: 解答 '+(i+1)).join('\n'));
  await fs.writeFile(path.join(vault,other), '设 $A$ 是一个 $n$ 阶实对称矩阵。\n\n## 特征值都是实数\n\n设 $Av = \\lambda v$，其中 $v\\ne 0$。等式两侧左乘 $v^*$，可得\n\n$$v^*Av = \\lambda v^*v.$$\n\n由于 $A^*=A$，左边的标量等于它的共轭，因而是实数。又因为 $v^*v>0$，所以 $\\lambda$ 也是实数。\n\n## 不同特征值对应的特征向量正交\n\n对 $Av=\\lambda v$ 和 $Aw=\\mu w$，分别利用对称性计算 $v^*Aw$。');
  for (const title of ['向量空间', '线性映射', '内积与正交基', '相似对角化']) {
    await fs.writeFile(path.join(vault, '线性代数', title + '.md'), title);
  }
  if(shots)await fs.mkdir(shots,{recursive:true});
  const preferences={lang:'zh-CN',mode:'preview',theme:'light',recentOpened:[other,note],
    review:{reviewFolders:['数据结构']},ai:{use:{brief:'off',quiz:'off'},
      fwPaths:{dsh:'test-disabled',codex:'test-disabled'}},last:other};
  const storage=Object.fromEntries(Object.entries(preferences).map(([k,v])=>['mo:'+k,JSON.stringify(v)]));
  const {browser,p,desktop,base}=await openApp(vault,storage);
  p.setDefaultTimeout(5000);
  const shot=async (name,clip)=>{
    if(!shots)return;
    const file=path.join(shots,name+'.png');
    if(!desktop)return p.screenshot({path:file,clip,animations:'disabled'});
    // The DevTools screenshot path waits for a visible compositor on some Windows systems.
    // Capture the native hidden window at 1x, after the editor has painted.
    await p.evaluate(async()=>{
      for(const animation of document.getAnimations()){
        if(Number.isFinite(animation.effect?.getComputedTiming().endTime))animation.finish();
      }
      const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
      await frame();await document.fonts.ready;await frame();await frame();
    });
    const encoded=await desktop.evaluate(async(w,clip)=>{
      if(w.isVisible())throw Error('The test requires a hidden window');
      const image=await w.webContents.capturePage(clip || {x:0,y:0,width:1280,height:780},{stayHidden:true,stayAwake:true});
      if(image.isEmpty())throw Error('No image returned for the hidden window');
      return image.toPNG().toString('base64');
    },clip);
    await fs.writeFile(file,Buffer.from(encoded,'base64'));
  };
  const errors=[], reads=[], calls=[], chats=[];
  const hw={id:204,title:'作业 4 · 最短路径',dueAt:new Date(Date.now()+3*3600000).toISOString(),submitted:false};
  const state={accountKey:'demo',user:'示例用户',connected:true,authMode:'oauth',syncedAt:new Date().toISOString(),
    snapshot:{courses:[{name:'数据结构',id:31,assignments:[hw]}],warnings:[]}};
  try {
    p.on('pageerror',e=>errors.push(e.message));
    await p.route('**/*',r=>{
      const u=new URL(r.request().url());
      if(u.origin!==base)return r.abort();
      if(u.pathname==='/api/frameworks')return r.fulfill({json:{dsh:{found:true,version:'1.0.0'},codex:{found:true,version:'2.0.0'}}});
      if(u.pathname==='/api/canvas/status')return r.fulfill({json:state});
      if(u.pathname==='/api/canvas/read'){
        const {url}=r.request().postDataJSON(); reads.push(url);
        return r.fulfill({json:{title:hw.title,courseId:31,assignmentId:204,text:'提交最短路径的程序与复杂度分析。',attachments:[]}});
      }
      if(u.pathname==='/api/ai' && r.request().postDataJSON().task==='chat'){
        chats.push(r.request().postDataJSON().model);
        return r.fulfill({json:{text:'模拟回答'}});
      }
      if(u.pathname.startsWith('/api/ai')||u.pathname.startsWith('/api/canvas/')){
        calls.push(u.pathname);return r.abort();
      }
      return r.continue();
    });
    if(!desktop)await p.addInitScript(storage=>{
      if (localStorage.getItem('mo:lang')) return;
      for(const [k,v] of Object.entries(storage))localStorage.setItem(k,v);
    },storage);
    const waitReady=async()=>p.waitForFunction(()=>window.app?.plugins?.getPlugin('claude-chat') && typeof window.__moFlush==='function',null,{polling:50});
    await p.goto(base,{waitUntil:'domcontentloaded'});await waitReady();
    const cards=await p.evaluate(async note=>{
      const R=await import('/review.js');await R.whenReady();
      return Object.fromEntries(R.cardsFor(note).slice(0,3).map(c=>[c.id,{path:note,due:R.today(),reps:1,interval:1,last:R.today()-1}]));
    },note);
    const f=path.join(vault,'.obsidian/graphite/review.json');
    await fs.mkdir(path.dirname(f),{recursive:true});await fs.writeFile(f,JSON.stringify({cards}));
    await p.evaluate(async()=> (await import('/review.js')).reloadReview());
    await p.locator('#preview-title').waitFor();
    assert.equal(await p.locator('#ribbon > button[data-short]:visible').count(),7);
    assert.ok(await p.locator('#workspace-head').evaluate(el=>el.offsetHeight<=48));
    assert.ok(await p.locator('.tab.active .tab-title').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await shot('note');
    assert.equal(await p.locator('#right').isVisible(),false);
    await p.locator('#note-tools').click(); await p.locator('#note-actions button').first().waitFor();
    assert.equal(await p.locator('#note-actions button').count(),4);
    await p.keyboard.press('Escape');await p.locator('#note-actions').waitFor({state:'hidden'});
    const today=async()=>{await p.locator('#brief-btn').click();await p.locator('#today-title').waitFor()};
    await today();
    const action=name=>p.locator('#today-view [data-do='+name+']');
    await action('review').waitFor();
    assert.equal(await action('review').innerText(),'复习 3 题');
    assert.match(await p.locator('#today-view').innerText(),/8 道新题/);
    assert.equal(await p.locator('.tab-title').filter({hasText:'今天'}).count(),1);
    await p.evaluate(async()=>{
      await document.fonts.ready;
    });
    await shot('today');
    await action('canvas').click();await p.getByText('提交最短路径的程序与复杂度分析。',{exact:false}).first().waitFor();
    assert.equal(reads.length,1);assert.ok(reads[0].endsWith('/courses/31/assignments/204'));
    await shot('assignment');
    await today(); await p.getByRole('button',{name:'继续作业'}).waitFor();
    await action('review').click();await p.locator('.review-show').click();
    await p.locator('.review-rate[data-r="3"]').click();await p.locator('.review-x').click();
    await p.getByText('继续 2 题',{exact:true}).waitFor();
    await p.evaluate(()=>window.__moFlush());
    await p.reload({waitUntil:'domcontentloaded'});await waitReady();
    await p.getByText('继续 2 题',{exact:true}).waitFor();
    await p.getByRole('button',{name:'继续作业'}).waitFor();
    hw.submitted=true;
    await p.locator('#today-view [data-a=again]').click();await action('canvas').waitFor({state:'detached'});
    await p.locator('.today-why summary').click();await action('skip').first().click();
    await p.locator('.today-more summary').click();await action('restore').click();await action('review').waitFor();
    await p.locator('.today-why summary').click();
    await p.locator('#review-btn').click();await p.locator('.review-queues').waitFor();await shot('review');
    hw.submitted=false;
    await p.locator('#canvas-btn').click();await p.locator('.cv-inner').waitFor();await shot('course');
    await today();await action('canvas').waitFor();
    await p.evaluate(()=>document.documentElement.dataset.theme='dark');await shot('dark');
    await p.evaluate(()=>document.documentElement.dataset.theme='light');
    for (const width of (desktop?[1280]:[980,761,760,390,320,1280])){
      if(!desktop)await p.setViewportSize({width,height:780});
      await p.waitForFunction(w=>document.querySelector('#main').clientWidth>=(w>760?310:w-4),width);
      if(width<=760)assert.equal(await p.locator('#ribbon > button:visible').count(),5);
      if(width===390){
        await shot('mobile');
        await p.locator('#files-btn').click();await p.locator('#file-open').waitFor();
        await p.locator('#files-btn').click();await p.locator('#file-open').waitFor({state:'hidden'});
        await p.locator('#m-more').click();await p.locator('#m-more-sheet').waitFor();await shot('more');
        await p.keyboard.press('Escape');
        await p.locator('.today-recent button').first().click();
        await p.locator('#preview-title').waitFor();await shot('mobile-note');
        await p.locator('#tab-picker').click();
        await p.locator('#modal-list .modal-item').filter({hasText:'今天'}).click();
        await p.locator('#today-title').waitFor();
      }
      assert.ok(await p.locator('#today-view').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    }
    await p.locator('.today-recent button').first().click();await p.locator('#preview-title').waitFor();
    await p.locator('#ribbon [data-short=graphie]').click();await p.locator('.cc-chat').waitFor(); // the floating window (default) or the right sidebar
    const head=p.locator('.cc-head'), switcher=head.locator('.cc-model');
    await switcher.waitFor();
    assert.doesNotMatch(await head.innerText(),/执行者/);
    assert.equal(await switcher.innerText(),'DS Harness');
    const long='gateway/project/some-extremely-long-name-for-a-custom-language-model-preview-2026-01-05';
    const otherJobs=()=>p.evaluate(async()=>{
      const ai=await import('/ai.js');
      return ['code','check','summary','review'].map(f=>[ai.choice(f),ai.modelFor(f,ai.choice(f))]);
    });
    await p.evaluate(async value=>{
      const ai=await import('/ai.js');
      for(const key of ['deepseek','anthropic','openai'])ai.setKey(key,'fake-test-key');
      ai.setBaseUrl('http://127.0.0.1:1/');ai.setModel('custom',value);
    },long);
    const before=await otherJobs();
    assert.deepEqual(await p.evaluate(()=>[['gemini','models/gemini-2.5-flash'],['kimi','Kimi-K2'],['openai','gpt-6.2-sol']]
      .map(([v,m])=>myobsidianAI.chatModel(v,m).name)),['Gemini 2.5 Flash','Kimi K2','GPT-6.2 Sol']);
    const select=async text=>{
      await switcher.click();
      await head.locator('.cc-mm-name').and(head.getByText(text,{exact:true})).click();
      await head.locator('.cc-model-menu').waitFor({state:'detached'});
      assert.equal(await switcher.innerText(),text);
    };
    await select('Opus 5.5');
    await shot('chat');
    await shot('header',{x:0,y:0,width:1280,height:87});
    await p.evaluate(()=>document.documentElement.dataset.theme='dark');await shot('chat-dark');
    await p.evaluate(()=>document.documentElement.dataset.theme='light');
    for(const width of (desktop?[1280]:[980,761,1280])){
      if(!desktop)await p.setViewportSize({width,height:780});
      await p.waitForFunction(()=>{
        const strip=document.querySelector('#tabbar .tabs').getBoundingClientRect();
        const tab=document.querySelector('#tabbar .tab.active').getBoundingClientRect();
        return tab.left>=strip.left-1 && tab.right<=strip.right+1;
      });
    }
    await switcher.click();await head.locator('.cc-mm-search').fill('sonnet');
    await p.keyboard.press('Enter');
    assert.equal(await switcher.innerText(),'Sonnet 5.5');
    assert.equal(await p.evaluate(()=>myobsidianAI.modelFor('chat','anthropic')),'claude-sonnet-5-5');
    assert.match(await switcher.getAttribute('title'),/claude-sonnet-5-5/);
    await select('Codex');
    await select('Sonnet 5.5');
    assert.deepEqual(await otherJobs(),before);
    await switcher.click();
    await head.locator('.cc-mm-search').fill('some-extremely');
    await head.locator('.cc-mm-list button').click();
    assert.ok((await switcher.getAttribute('title')).includes(long));
    const checkHeader=async()=>{
      assert.ok(await head.evaluate(el=>el.scrollWidth<=el.clientWidth+1 && el.offsetHeight<=48));
      assert.ok(await switcher.evaluate(el=>el.querySelector('.cc-model-chev').getBoundingClientRect().right<=el.getBoundingClientRect().right+1));
    };
    await checkHeader();
    await switcher.click();await p.keyboard.press('Escape');
    assert.ok(await switcher.evaluate(el=>el===document.activeElement));
    await select('DS V4 Pro');await switcher.click();
    await head.locator('.cc-mm-search').fill('deepseek');await shot('models');
    await shot('model-menu',{x:1000,y:0,width:280,height:348});
    await p.keyboard.press('Escape');
    if(!desktop){
      await p.setViewportSize({width:320,height:620});
      await p.locator('#m-more').click();
      await p.locator('#m-more-sheet button').filter({hasText:'Graphie'}).click();
      await head.waitFor();await checkHeader();
      await switcher.click();
      assert.ok(await head.locator('.cc-model-menu').evaluate(el=>el.scrollWidth<=el.clientWidth+1 && el.getBoundingClientRect().bottom<innerHeight));
      await shot('mobile-models');await p.keyboard.press('Escape');
      await p.setViewportSize({width:1280,height:780});
    }
    await head.waitFor();
    await p.locator('.cc-input').fill('测试型号');
    await p.locator('.cc-input').press('Enter');
    await p.locator('.cc-via').waitFor();
    await select('DS Flash');
    assert.deepEqual(chats,['deepseek-v4-pro']);
    assert.equal(await p.locator('.cc-via').innerText(),'DS V4 Pro');
    await p.locator('#mode-switch [data-mode="split"]').click();
    if(!desktop){
      await p.setViewportSize({width:390,height:780});
      await p.locator('#panes.mode-preview').waitFor();
      await p.setViewportSize({width:1280,height:780});
    }
    await p.locator('#panes.mode-split').waitFor();
    await p.locator('[data-cmd=toggle-right]').click();
    await p.locator('.tab-new').click();await p.locator('#start-search').waitFor();await shot('new-tab');
    if(desktop){
      const study=p.locator('#app-mode [data-mode=study]'),code=p.locator('#app-mode [data-mode=code]');
      assert.equal(await study.getAttribute('aria-pressed'),'true');
      assert.deepEqual(await p.locator('#app-mode button').allTextContents(),['学习','代码']);
      await code.click();await p.locator('#code-workbench').waitFor();
      assert.equal(await code.getAttribute('aria-pressed'),'true');
      await shot('code');
      await study.click();await p.locator('#start-search').waitFor();
      assert.equal(await study.getAttribute('aria-pressed'),'true');
      await shot('study');
    }
    await p.locator('#left [data-cmd=graph]').click();await p.locator('#graph-view').waitFor();
    assert.deepEqual(errors,[]);assert.deepEqual(calls,[]);
    console.log('PASS — Today, direct assignment, queue resume, note menu, new tab, chat model switching and reply labels, '+(desktop?'Electron Study / Code':'mobile and desktop'));
  }catch(e){
    console.error('Errors:',errors, 'Actions:',calls, 'Visible:',(await p.locator('body').innerText().catch(()=>'' )).slice(0,750));
    await shot('failed').catch(console.error);throw e;
  }finally{await browser.close()}
}
run().then(()=>process.exit(0),e=>{console.error(e);process.exit(1)});

