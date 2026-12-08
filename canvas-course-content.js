'use strict';
const { parseDocument, DomUtils } = require('htmlparser2');
const { equation, compactLegacyMath } = require('./canvas-math');
const { playerUrl } = require('./canvas-media');

const site = 'https://oc.sjtu.edu.cn';
const block = new Set(['p','div','br','h1','h2','h3','h4','h5','h6','li','ol','ul','blockquote','tr','pre']);
const hidden = new Set(['script','style','template','noscript','iframe']);

function courseContent(html, courseId) {
  const root = parseDocument(String(html || ''));
  const text = [], parts = [], attachments = new Map();
  let mediaUrl;
  const flush = () => {
    if (!text.length) return;
    const value=text.join('').replace(/[ \t]*\n[ \t]*/g,'\n').replace(/\n{3,}/g,'\n\n');
    if(value) parts.push({type:'text',text:value});
    text.length=0;
  };
  const stack = [{ node: root }];
  while (stack.length) {
    const { node, closing } = stack.pop();
    const tag = node.name;
    if (closing) {
      if (block.has(tag) && tag !== 'li') text.push('\n'); // the next item, or the list's end, breaks the line
      else if (tag === 'td' || tag === 'th') text.push('\t');
      continue;
    }
    const attr=node.attribs || {};
    if (attr.hidden !== undefined || attr['aria-hidden'] === 'true' || /(?:^|\s)(?:hidden|MathJax_Preview)(?:\s|$)/.test(attr.class || '') ||
        /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*(?:hidden|collapse))\s*(?:!important\s*)?(?:;|$)/i.test(attr.style || '')) continue;
    const math = tag && equation(node);
    if (math) { if (!math.skip) { flush(); parts.push(math); } continue; }
    if (!mediaUrl && (tag==='a'||tag==='iframe')) mediaUrl=playerUrl(node.attribs.href || node.attribs.src);
    if (hidden.has(tag)) continue;
    if (node.type === 'text') { text.push(node.data.replace(/\s+/g,' ')); continue; }
    if (block.has(tag)) text.push('\n');
    // List items keep their kind: numbered in an <ol> ("2. "), bulleted otherwise ("• ", a Markdown "- " in notes).
    if (tag === 'li') {
      const parent = node.parent, items = parent?.children?.filter(n => n.name === 'li') || [];
      const start = Number.parseInt(parent?.attribs?.start, 10);
      text.push(parent?.name === 'ol' ? `${(Number.isFinite(start) ? start : 1) + items.indexOf(node)}. ` : '• ');
    }
    if (tag === 'img' && node.attribs.alt) text.push(node.attribs.alt);
    if (tag === 'a' || tag === 'img') {
      const attr = node.attribs;
      for (const raw of [attr.href || attr.src, attr['data-api-endpoint']]) {
        if (!raw) continue;
        let url;
        try { url = new URL(raw, site + '/courses/' + courseId + '/'); } catch { continue; }
        if (url.origin !== site || url.username || url.password) continue;
        const m = /^(?:\/api\/v1)?(?:\/courses\/(\d+))?\/files\/(\d+)(?:\/(?:download|preview))?\/?$/.exec(url.pathname);
        if (!m || (m[1] && m[1] !== String(courseId))) continue;
        const id = m[2];
        const name = attr.title || attr.alt || DomUtils.textContent(node).trim() || 'File ' + id;
        attachments.set(id,{ id, name, url: site + '/courses/' + courseId + '/files/' + id });
        break;
      }
    }
    if (!node.children) continue;
    stack.push({ node, closing:true });
    for (let n=node.children.length-1;n>=0;n--) stack.push({node:node.children[n]});
  }
  flush();
  if(parts[0]?.type==='text') parts[0].text=parts[0].text.trimStart();
  if(parts.at(-1)?.type==='text') parts.at(-1).text=parts.at(-1).text.trimEnd();
  const hasMath=parts.some(p=>p.type==='math'), plain=parts.map(p=>p.type==='math'?p.tex:p.text).join('');
  return { text:hasMath?plain:compactLegacyMath(plain), attachments:[...attachments.values()],
    ...(mediaUrl ? {mediaUrl} : {}),
    ...(hasMath ? {parts:parts.filter(p=>p.type==='math'||p.text)} : {}) };
}

module.exports = { courseContent };
