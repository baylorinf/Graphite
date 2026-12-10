'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { createHash, randomUUID } = require('node:crypto');
const fsp = fs.promises;
const SITE = 'https://oc.sjtu.edu.cn';
const { readSchoolPage, readCourses, verifyWebSubmission } = require('./canvas-web');
const { feedUrl } = require('../canvas-calendar');
const { courseFolder } = require('../canvas-api');
const { playerUrl } = require('../canvas-media');
const { submitThroughSchool } = require('./canvas-web-submit');

function schoolUrl(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol === 'https:' && !u.username && !u.password && !u.port &&
        (u.hostname === 'sjtu.edu.cn' || u.hostname.endsWith('.sjtu.edu.cn'))) return u;
  } catch {}
  return null;
}

function studyFilename(raw) {
  let name = path.win32.basename(String(raw)).replace(/[\x00-\x1f\x7f<>:"/\\|?*]/g, '_').replace(/^[ .]+|[ .]+$/g, '');
  const ext = path.extname(name);
  if (!ext || !/^\.(html?|pdf|docx?|pptx?|xlsx?|od[tpfs]|rtf|txt|md|csv|tsv|tex|bib|jpe?g|png|gif|webp|zip|7z|rar|tar|gz|ipynb|mp[34]|wav|webm|m4[av]|og[agv]|ogg|mov|flac|aac|opus|c|cpp|cc|cxx|h|hpp|java|py|go|rs|ts|js|css|sql|json|ya?ml|r|m|mat|dat|sav|s|asm|v|vhd|step|stp)$/i.test(ext)) return null;
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name)) name = '_' + name;
  return name.slice(0, -ext.length).slice(0, 150) + ext;
}

// A course file from a sync goes to the hidden store (.obsidian/graphite/canvas/<Course (id)>/: Graphite files it
// into the course folder); a file the student downloads in the Canvas window goes to Downloads/ in the vault.
const partsFor = folder => folder === 'Downloads' ? ['Downloads'] : folder==='Downloads/Canvas HTML' ? ['Downloads','Canvas HTML'] : ['.obsidian', 'graphite', 'canvas', folder];
function downloadDir(vault, folder = 'Downloads') {
  let p = fs.realpathSync(vault);
  for (const part of partsFor(folder)) {
    p = path.join(p, part);
    try { fs.mkdirSync(p); } catch (e) { if (e.code !== 'EEXIST') throw e; }
    if (fs.lstatSync(p).isSymbolicLink() || !fs.statSync(p).isDirectory()) throw new Error('Canvas 下载目录不可用。');
  }
  return p;
}
async function publishDownload(vault, tmp, name, folder = 'Downloads') {
  const dir = downloadDir(vault, folder), ext = path.extname(name), base = name.slice(0, -ext.length);
  if (path.dirname(tmp) !== dir) throw new Error('Canvas 下载目录已改变。');
  for (let i = 0; i < 1000; i++) {
    const candidate = i ? base + ' (' + (i + 1) + ')' + ext : name;
    try {
      await fsp.link(tmp, path.join(dir, candidate));
      return partsFor(folder).join('/') + '/' + candidate;
    } catch (e) {
      if (['ENOTSUP','EPERM','EOPNOTSUPP','EXDEV','ENOSYS'].includes(e.code)) {
        try { await fsp.copyFile(tmp,path.join(dir,candidate),fs.constants.COPYFILE_EXCL); return partsFor(folder).join('/') + '/' + candidate; }
        catch (copy) { if (copy.code !== 'EEXIST') throw copy; }
      } else if (e.code !== 'EEXIST') throw e;
      if (folder !== 'Downloads') {
        const target = path.join(dir,candidate), st = await fsp.lstat(target);
        if (st.isFile() && st.size === (await fsp.stat(tmp)).size) {
          async function digest(p) { const h=createHash('sha256'); for await (const chunk of fs.createReadStream(p)) h.update(chunk); return h.digest('hex'); }
          if (await digest(target) === await digest(tmp)) return { path:partsFor(folder).join('/')+'/'+candidate, unchanged:true };
        }
      }
    }
  }
  throw new Error('同名课件过多。');
}

function createCanvasDesktop({ app, BrowserWindow, session, safeStorage, vault }) {
  const real = fs.realpathSync(vault);
  const key = createHash('sha256').update(process.platform === 'win32' ? real.toLowerCase() : real).digest('hex');
  const file = path.join(app.getPath('userData'), 'canvas', key + '.bin');
  const storage = {
    async load() {
      // A save cut off by a crash or power loss leaves "<store>.<uuid>.tmp" behind; one older than an hour is no
      // save in progress, so it goes.
      const dir = path.dirname(file), prefix = path.basename(file) + '.';
      for (const name of await fsp.readdir(dir).catch(() => []))
        if (name.startsWith(prefix) && name.endsWith('.tmp')) {
          const stale = path.join(dir, name);
          const st = await fsp.stat(stale).catch(() => null);
          if (st?.isFile() && Date.now() - st.mtimeMs > 3600e3) await fsp.rm(stale, { force: true }).catch(() => {});
        }
      let bytes;
      try { bytes = await fsp.readFile(file); } catch (e) { if (e.code === 'ENOENT') return {}; throw e; }
      try { return JSON.parse((await safeStorage.decryptStringAsync(bytes)).result); }
      catch { throw new Error('操作系统未能解锁已保存的 Canvas 连接。'); }
    },
    async save(state) {
      if (!Object.keys(state).length) { await fsp.rm(file, { force: true }); return; }
      if (!await safeStorage.isAsyncEncryptionAvailable() ||
          (process.platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text')) throw new Error('系统加密存储暂不可用。');
      const bytes = await safeStorage.encryptStringAsync(JSON.stringify(state));
      await fsp.mkdir(path.dirname(file), { recursive: true });
      const tmp = file + '.' + randomUUID() + '.tmp';
      try { await fsp.writeFile(tmp, bytes, { flag: 'wx', mode: 0o600 }); await fsp.rename(tmp, file); }
      finally { await fsp.rm(tmp, { force: true }); }
    },
  };

  const domainSession = session.fromPartition('persist:graphite-sjtu-' + key);
  domainSession.setPermissionRequestHandler((_content, _permission, callback) => callback(false));
  domainSession.setPermissionCheckHandler(() => false);
  // Canvas and jAccount sign-ins are "session cookies" (no expiry date). Chromium keeps those only in memory, so
  // every restart of Graphite signed the student out of the school site. Give the school's session cookies a
  // 30-day date, so they are saved with this partition; the school still ends a session on its side as it likes,
  // and "disconnect" clears them (clearStorageData).
  const KEEP_COOKIE = 30 * 24 * 3600;
  domainSession.cookies?.on('changed', (_e, c, _cause, removed) => {
    const host = String(c.domain || '').replace(/^\./, '');
    if (removed || !c.session || !(host === 'sjtu.edu.cn' || host.endsWith('.sjtu.edu.cn'))) return;
    const details = { url: 'https://' + host + (c.path || '/'), name: c.name, value: c.value, path: c.path, secure: c.secure,
      httpOnly: c.httpOnly, sameSite: c.sameSite, expirationDate: Date.now() / 1000 + KEEP_COOKIE, ...(c.hostOnly ? {} : { domain: c.domain }) };
    // Write them to disk now: Graphite often ends with app.exit (updates, vault switch), which skips the usual flush.
    domainSession.cookies.set(details).then(() => domainSession.cookies.flushStore()).catch(() => {});
  });
  let portal, auth, login, lastDownload;
  const downloads = new Set();
  const webTransfers = new Map(), workers = new Set();
  domainSession.on('will-download', (e, item, sender) => {
    const transfer=webTransfers.get(sender);
    const name = studyFilename(item.getFilename());
    if ((!transfer && (!portal || sender !== portal.webContents)) || !name || !schoolUrl(sender.getURL()) ||
        !item.getURLChain().every(raw => /^https:\/\//i.test(raw))) {
      e.preventDefault();
      transfer?.reject(new Error('该文件类型请在学校原站下载。'));
      if (portal && !portal.isDestroyed()) portal.setTitle('Graphite · 此文件请在系统浏览器下载');
      return;
    }
    let tmp;
    const folder=transfer?.folder || (/\.html?$/i.test(name) ? 'Downloads/Canvas HTML' : 'Downloads');
    try { tmp = path.join(downloadDir(vault,folder), '.' + randomUUID() + '.part'); item.setSavePath(tmp); }
    catch { e.preventDefault(); transfer?.reject(new Error('无法创建课程文件夹。')); portal?.setTitle('Graphite · 无法写入 Downloads'); return; }
    if(transfer)transfer.item=item;
    downloads.add(item);
    if (transfer) {
      const limit=512*1024*1024;
      if(item.getTotalBytes()>limit)item.cancel();
      item.on('updated',()=>{if(item.getReceivedBytes()>limit)item.cancel();});
    }
    item.once('done', async (_event, state) => {
      try {
        if (state === 'completed') {
          const result=await publishDownload(vault, tmp, name, folder);
          lastDownload = typeof result === 'string' ? result : result.path;
          transfer?.resolve(typeof result === 'string' ? {path:result,unchanged:false} : result);
          if (portal && !portal.isDestroyed()) portal.setTitle('Graphite · 已保存 ' + lastDownload);
        } else transfer?.reject(new Error('下载中断，请重试。'));
      } catch (e) { transfer?.reject(e); if (portal && !portal.isDestroyed()) portal.setTitle('Graphite · 保存失败，请重新下载'); }
      finally { downloads.delete(item); await fsp.rm(tmp, { force: true }).catch(() => {}); }
    });
  });

  function makeWindow(first, callback, hidden = false) {
    const w = new BrowserWindow({ width: 1080, height: 780, show:!hidden, autoHideMenuBar: true, title: '交大 Canvas',
      webPreferences: { session: domainSession, sandbox: true, contextIsolation: true,
        nodeIntegration: false, webviewTag: false } });
    w.removeMenu();
    let done = false;
    function finish(raw) { if (!done && callback) { done = true; void Promise.resolve(callback(raw)).catch(() => {}); } }
    function redirect(event, legacyUrl) {
      if (event.isMainFrame === false) return;
      const raw = event.url || legacyUrl, u = schoolUrl(raw);
      if (!u) { event.preventDefault(); return; }
      if (callback && u.origin === SITE && u.pathname === '/login/oauth2/auth' &&
          (u.searchParams.has('code') || u.searchParams.has('error'))) {
        event.preventDefault(); finish(raw); w.close();
      }
    }
    w.webContents.on('will-navigate', redirect);
    w.webContents.on('will-redirect', redirect);
    w.webContents.setWindowOpenHandler(({ url }) => {
      if (schoolUrl(url)) setImmediate(() => { if (!w.isDestroyed()) w.loadURL(url).catch(() => {}); });
      return { action: 'deny' };
    });
    w.once('closed', () => { finish(null); if (w === auth) auth = null; if (w === portal) portal = null; });
    if (first) w.loadURL(first).catch(() => { if (!w.isDestroyed()) w.setTitle('Graphite · 校网连接失败'); });
    return w;
  }
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const isolated=(w,code)=>w.webContents.executeJavaScriptInIsolatedWorld(1004,[{code}]);
  async function loadPage(w,raw,fresh=false,{quick=false,reader=false}={}) {
    if(!schoolUrl(raw) || new URL(raw).origin!==SITE)throw new Error('无效的校方页面。');
    const material=/^\/courses\/\d+\/(?:modules\/items|assignments|files)\/\d+\/?$/.test(new URL(raw).pathname);
    const moduleLink=/^\/courses\/\d+\/modules\/items\/\d+\/?$/.test(new URL(raw).pathname);
    let destination, signingIn=false;
    const intercept=(event,legacyUrl,_sameDocument,isMainFrame)=>{
      if(signingIn || !material || (event.isMainFrame ?? isMainFrame)!==true)return;
      let next;
      try{next=new URL(event.url || legacyUrl);}catch{return;}
      const media=playerUrl(next.href);
      if(media)destination={mediaRedirect:media,pageUrl:raw};
      else if(moduleLink && next.protocol==='https:' && next.origin!==SITE && next.hostname!=='jaccount.sjtu.edu.cn')
        destination={externalMaterial:true,pageUrl:raw};
      if(destination)event.preventDefault();
    };
    w.webContents.on('will-redirect',intercept);
    w.webContents.on('will-navigate',intercept);
    try {
      let page=await loadCanvasPage(w,raw,fresh,quick,reader,()=>destination);
      if(page?.login && !destination){
        signingIn=true;
        const back=await silentSignIn(w).finally(()=>{signingIn=false;});
        if(back)page=await loadCanvasPage(w,raw,fresh,quick,reader,()=>destination);
      }
      return destination || page;
    } catch(e) {
      // A main-frame redirect can cancel Chromium's original load before the final URL commits.
      if(destination)return destination;
      const media=material && playerUrl(e.url);
      if(media && (e.code==='ERR_ABORTED' || e.errno===-3))return {mediaRedirect:media,pageUrl:raw};
      throw e;
    } finally {
      w.webContents.removeListener('will-redirect',intercept);
      w.webContents.removeListener('will-navigate',intercept);
    }
  }
  // Canvas can end its own session while jAccount still remembers the student (a restart, an update, a quiet
  // day). Before calling the sign-in expired, follow the school's own SSO link once in this hidden window: when
  // jAccount still knows the student it sends them straight back signed in. Never fills a form; if jAccount
  // asks for a password or a QR scan, the student signs in as before.
  async function silentSignIn(w){
    if(w.__ssoTried)return false;
    w.__ssoTried=true;
    let timer;
    try{
      await Promise.race([w.loadURL(SITE+'/login/openid_connect'),new Promise((_,reject)=>{timer=setTimeout(()=>{if(!w.isDestroyed())w.webContents.stop();reject(new Error('timeout'));},20000);})]);
    }catch{}finally{clearTimeout(timer);}
    for(let i=0;i<16 && !w.isDestroyed();i++){
      const u=schoolUrl(w.webContents.getURL());
      if(u?.origin===SITE && !/^\/login(?:\/|$)/.test(u.pathname))return true;
      await wait(250);
    }
    return false;
  }
  async function loadCanvasPage(w,raw,fresh,quick,reader,pendingPlayer) {
    let timer;
    try { await Promise.race([w.loadURL(raw,fresh?{extraHeaders:'Cache-Control: no-cache\nPragma: no-cache'}:undefined),new Promise((_,reject)=>{timer=setTimeout(()=>{if(!w.isDestroyed())w.webContents.stop();reject(new Error('学校页面加载超时。'));},30000);})]); }
    finally {clearTimeout(timer);}
    const target = new URL(w.webContents.getURL());
    if(pendingPlayer())return null;
    if(/^\/courses\/\d+\/(?:modules\/items|assignments|files)\/\d+\/?$/.test(new URL(raw).pathname) && playerUrl(target.href))
      return {mediaRedirect:playerUrl(target.href),pageUrl:raw};
    if(target.origin!==SITE || /^\/login(?:\/|$)/.test(target.pathname))return {login:true};
    // A file page is server-rendered: one read is enough, without waiting for four unchanged samples.
    if(quick){ await wait(120); return isolated(w,'('+readSchoolPage.toString()+')()'); }
    let page, previous='', stable=0;
    for(let i=0;i<16;i++){
      await wait(250);
      if(pendingPlayer())break;
      page=await isolated(w,'('+readSchoolPage.toString()+')('+Boolean(reader)+')');
      if(page.login || page.denied || page.notFound)break;
      const signature=(page.links?.length||0)+'/'+(page.enrollments?.length||0)+'/'+(page.tabs?.length||0);
      stable=signature===previous?stable+1:0;previous=signature;
      if(!page.busy && stable>=3 && (!reader || page.readerContent) && (page.links?.length || page.hasCourseTable || i>=7))break;
    }
    return page;
  }
  async function withWorker(fn){
    const w=makeWindow(null,null,true); workers.add(w);
    try{return await fn(w);}finally{workers.delete(w);if(!w.isDestroyed())w.destroy();}
  }
  // Load one course file's page and save its download into the vault (one window, one transfer at a time).
  async function downloadFile(w,course,file){
    async function savePlayer(media) {
      const folder=courseFolder(course), name=studyFilename((file.name || '课程视频 '+file.id)+' · 视频链接.md');
      const tmp=path.join(downloadDir(vault,folder), '.'+randomUUID()+'.part');
      try {
        await fsp.writeFile(tmp,'[在线观看课程视频]('+media+')\n',{flag:'wx',mode:0o600});
        const saved=await publishDownload(vault,tmp,name,folder);
        return {...(typeof saved==='string'?{path:saved,unchanged:false}:saved),mediaUrl:media};
      } finally {await fsp.rm(tmp,{force:true});}
    }
    if(playerUrl(file.mediaUrl))return savePlayer(playerUrl(file.mediaUrl));
    let page=await loadPage(w,SITE+'/courses/'+course.id+'/files/'+file.id,false,{quick:true});
    if(playerUrl(page.mediaRedirect))return savePlayer(playerUrl(page.mediaRedirect));
    if(page.login || !page.logged)throw Object.assign(new Error('学校登录已过期，请重新登录。'),{status:401});
    // A theme that fills the link in later still gets the careful read.
    if(!page.download)page=await loadPage(w,SITE+'/courses/'+course.id+'/files/'+file.id);
    if(playerUrl(page.mediaRedirect))return savePlayer(playerUrl(page.mediaRedirect));
    if(page.login || !page.logged)throw Object.assign(new Error('学校登录已过期，请重新登录。'),{status:401});
    const url=schoolUrl(page.download);
    if(!url && playerUrl(page.playerCandidate))return savePlayer(playerUrl(page.playerCandidate));
    if(!url || url.origin!==SITE || !url.pathname.endsWith('/files/'+file.id+'/download'))throw new Error('学校页面没有提供下载链接，可在原站查看。');
    const folder=courseFolder(course);
    let t;
    try{return await new Promise((resolve,reject)=>{
      const x={folder,resolve,reject};webTransfers.set(w.webContents,x);
      t=setTimeout(()=>{x.item?.cancel();reject(new Error('下载超时，请重试。'));},300000);
      w.webContents.downloadURL(url.href);
    });}finally{clearTimeout(t);webTransfers.delete(w.webContents);}
  }
  const desktop = {
    openPortal(target) {
      const url=target || SITE;
      if (portal && !portal.isDestroyed()){if(target)portal.loadURL(url).catch(()=>{});portal.focus();}
      else portal = makeWindow(url);
    },
    openWebLogin(callback) {
      if(login && !login.isDestroyed()){login.focus();return;}
      const w=makeWindow(null);login=w;
      let complete=false, followedSchoolLogin=false;
      w.once('closed',()=>{login=null;if(!complete)callback(false);});
      w.webContents.on('did-finish-load',async()=>{
        try{
          const u=schoolUrl(w.webContents.getURL());
          if(complete || u?.origin!==SITE)return;
          if(u.pathname==='/login/canvas' && !followedSchoolLogin){
            // This page also offers a separate non-jAccount password form. Follow the school's own SSO link.
            const href=await isolated(w,`Array.from(document.links).find(a=>a.origin===location.origin && a.pathname==='/login/openid_connect')?.href`);
            const sso=schoolUrl(href);
            if(sso?.origin===SITE && sso.pathname==='/login/openid_connect' && !w.isDestroyed() && w.webContents.getURL()===u.href){
              followedSchoolLogin=true;
              await w.loadURL(sso.href);
            }
            return;
          }
          if(/^\/login(?:\/|$)/.test(u.pathname))return;
          const isLogged=await isolated(w,'!!document.querySelector("#global_nav_profile_link,#my_courses_table,a[href=\'/profile/settings\'],form[action=\'/logout\']")');
          if(!isLogged)return;
          complete=true;callback(true);w.close();
        }catch{}
      });
      w.loadURL(SITE+'/courses').catch(()=>{});
    },
    verifyWebSubmission:input=>withWorker(w=>verifyWebSubmission(url=>loadPage(w,url,true),input)),
    // Who is signed in? One school page, so a completed sign-in can show the saved courses without waiting for the
    // whole course read. Never reads cookies, storage or the login form.
    verifyWeb:()=>withWorker(async w=>{
      const page=await loadPage(w,SITE+'/courses');
      if(!page || page.login || !page.logged)return {logged:false,user:'',webIdentity:null};
      return {logged:true,user:page.user || '',webIdentity:page.webIdentity || null};
    }),
    syncWeb:(options={})=>withWorker(async w=>{
      const result=await readCourses(url=>loadPage(w,url),options);
      try{
        const cal=await loadPage(w,SITE+'/calendar');
        if(cal.logged && !cal.denied){
          const raw=await isolated(w,`(async()=>{const btn=document.querySelector('#calendar-feed-button,#calendar_feed');if(btn)btn.click();for(let i=0;i<10;i++){const el=document.querySelector('#calendar_feed_box a[href*="/feeds/calendars/"],a[href*="/feeds/calendars/"][href*=".ics"]');if(el && el.getClientRects().length)return el.href;await new Promise(r=>setTimeout(r,100));}return null;})()`);
          if(raw)result.feed=feedUrl(raw);
        }
      }catch{}
      return result;
    }),
    // One hidden window for a whole pull: creating a window per file was most of the wait between downloads.
    createDownloader(){
      const w=makeWindow(null,null,true); workers.add(w);
      let closed=false;
      return {
        download:(course,file)=>{ if(closed)throw new Error('下载会话已结束。'); return downloadFile(w,course,file); },
        async close(){ if(closed)return; closed=true; workers.delete(w); if(!w.isDestroyed())w.destroy(); },
      };
    },
    downloadWeb:(course,file)=>withWorker(w=>downloadFile(w,course,file)),
    // The readable part of one school page (in a hidden window with the student's session): for the in-app reader.
    readWeb:(url, expected = {})=>withWorker(async w=>{
      const page = await loadPage(w,url,false,{reader:true});
      const fault = (status, text) => Object.assign(new Error(text), {status});
      if(page.mediaRedirect)throw fault(422,'此资料为在线视频，请在课程播放器中查看。');
      if (page.login) throw fault(401, '学校登录已过期，请重新登录。');
      if (page.denied) throw fault(403, '学校未开放此页面。');
      if (page.notFound) throw fault(404, '此内容已移除或尚未开放。');
      if (!page.logged || page.busy) throw fault(503, '学校页面尚未加载完毕，请稍后重试。');
      if (expected.identity && page.webIdentity
        ? String(expected.identity) !== String(page.webIdentity)
        : expected.user && page.user && expected.user !== page.user) throw fault(409, '学校账户已改变，请核对当前账户。');
      const requested = new URL(url);
      const assignment = /^\/courses\/\d+\/assignments\/\d+\/?$/.test(requested.pathname);
      const final = schoolUrl(page.pageUrl);
      if (assignment && (final?.origin !== SITE || final.pathname.replace(/\/$/,'') !== requested.pathname.replace(/\/$/,''))) {
        throw fault(422, '学校没有返回这项作业的详情。');
      }
      if (!page.readerContent) throw fault(422, '暂时无法读取正文，请稍后重试。');
      return {...page.readerContent, dueAt:page.due?.dueAt || null};
    }),
    submitWeb:(body,{beforePost})=>withWorker(w=>submitThroughSchool(w,body,{beforePost,loadPage,isolated})),
    openAuth(url, callback) { if (auth && !auth.isDestroyed()) auth.close(); auth = makeWindow(url, callback); },
    async clearSession() {
      if(login && !login.isDestroyed())login.close();
      for(const w of workers)if(!w.isDestroyed())w.destroy();
      if (auth && !auth.isDestroyed()) auth.close();
      if (portal && !portal.isDestroyed()) portal.close();
      for (const item of downloads) item.cancel();
      await domainSession.clearStorageData(); await domainSession.clearCache();
      lastDownload = null;
    },
    lastDownload: () => lastDownload || null,
    clearLastDownload: () => { lastDownload = null; },
  };
  return { desktop, storage };
}
module.exports = { createCanvasDesktop, studyFilename, publishDownload, downloadDir };
