'use strict';
const {BrowserWindow}=require('electron');
const {marked}=require('marked');
const {parseDocument}=require('htmlparser2');
const katex=require('katex');
const escape=s=>String(s).replace(/[&<>"]/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[x]));
const tags=new Set('p br h1 h2 h3 h4 h5 h6 strong em del blockquote ul ol li table thead tbody tr th td hr pre code sup sub'.split(' '));
function printable(n,literal=false) {
  if(n.type==='text'){
    if(literal)return escape(n.data);
    const parts=n.data.split(/(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g);
    return parts.map((part,i)=>{
      if(i%2===0)return escape(part);
      const block=part.startsWith('$$'),width=block?2:1;
      try{return katex.renderToString(part.slice(width,-width),{output:'mathml',displayMode:block,trust:false,throwOnError:true});}
      catch{return escape(part);}
    }).join('');
  }
  if(['script','style','comment'].includes(n.type))return '';
  if(['img','iframe','embed','object','video','audio','svg','canvas'].includes(n.name)) throw Error('此报告含嵌入媒体。请使用原编辑器导出，再确认交付版本。');
  const children=(n.children||[]).map(child=>printable(child,literal||n.name==='pre'||n.name==='code')).join('');
  if(!tags.has(n.name))return children;
  if(n.name==='br'||n.name==='hr')return '<'+n.name+'>';
  return '<'+n.name+'>'+children+'</'+n.name+'>';
}
async function printReportPdf(source) {
  if(/!\[\[/.test(source)) throw Error('报告含嵌入附件，请用原编辑器导出并确认。');
  const text=source.replace(/\[\[([^\]\n]+)\]\]/g,(_,target)=>target.split('|').at(-1));
  const body=parseDocument(marked.parse(text)).children.map(n=>printable(n)).join('');
  const html='<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\';style-src \'unsafe-inline\'"><style>@page{margin:18mm}body{font:11pt/1.5 system-ui;color:#151515}h1,h2,h3{break-after:avoid}pre,td{overflow-wrap:anywhere;white-space:pre-wrap}table{border-collapse:collapse}th,td{border:1px solid #999;padding:4px}blockquote{border-left:2px solid #888;padding-left:1em}</style>'+body;
  const win=new BrowserWindow({show:false,webPreferences:{sandbox:true,javascript:false,nodeIntegration:false,contextIsolation:true,partition:'report-print'}});
  try {await win.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(html));return await win.webContents.printToPDF({pageSize:'A4',printBackground:true,preferCSSPageSize:true});}
  finally {if(!win.isDestroyed())win.destroy();}
}
module.exports={printReportPdf};
