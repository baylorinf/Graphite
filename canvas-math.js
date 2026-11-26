'use strict';
const { DomUtils } = require('htmlparser2');

const operators = new Map(Object.entries({
  '∈':'\\in ', '∉':'\\notin ', '≤':'\\le ', '≥':'\\ge ', '≠':'\\ne ', '→':'\\to ',
  '∞':'\\infty ', '∑':'\\sum ', '∫':'\\int ', '∏':'\\prod ', '−':'-', '×':'\\times ',
  '⋅':'\\cdot ', '\u2061':'', '\u2062':'', '\u2063':',', '\u2064':'+',
}));
const escapeTex = value => value.replace(/[\\{}#$%&_~^]/g, c =>
  ({'\\':'\\backslash ', '~':'\\sim ', '^':'\\hat{}'}[c] || '\\'+c));
const tag = n => (n?.name || '').split(':').at(-1).toLowerCase();
function fromMathML(root) {
  let budget=3500;
  function read(n, depth) {
    if (--budget<0 || depth>64) throw new RangeError();
    if (n.type==='text') return n.data.trim() ? escapeTex(n.data.trim()) : '';
    const t=tag(n), children=(n.children || []).filter(c=>c.type==='tag');
    if (t==='annotation' || t==='annotation-xml') return '';
    const leaf=DomUtils.textContent;
    if (['mi','mn','mo','ms','mtext'].includes(t)) {
      const value=leaf(n).trim();
      if(t==='mtext' || t==='ms') return '\\text{'+escapeTex(value)+'}';
      const body=Array.from(value, ch=>operators.get(ch) ?? escapeTex(ch)).join('');
      const styles={'double-struck':'mathbb',bold:'mathbf',script:'mathcal',fraktur:'mathfrak',normal:'mathrm'};
      const style=Object.hasOwn(styles,n.attribs.mathvariant) && styles[n.attribs.mathvariant];
      return style ? '\\'+style+'{'+body+'}' : body;
    }
    if(t==='mspace')return '\\,';
    const xs=children.map(c=>read(c,depth+1)), [a='',b='',c='']=xs;
    const group=v=>'{'+v+'}';
    switch(t) {
      case 'semantics': return a;
      case 'mfrac': return '\\frac'+group(a)+group(b);
      case 'msqrt': return '\\sqrt'+group(xs.join(''));
      case 'mroot': return '\\sqrt['+b+']'+group(a);
      case 'msub': return group(a)+'_'+group(b);
      case 'msup': return group(a)+'^'+group(b);
      case 'msubsup': return group(a)+'_'+group(b)+'^'+group(c);
      case 'munder': return '\\underset'+group(b)+group(a);
      case 'mover': return '\\overset'+group(b)+group(a);
      case 'munderover': return '\\mathop'+group(a)+'\\limits_'+group(b)+'^'+group(c);
      case 'mfenced': {
        const separators=Array.from((n.attribs.separators ?? ',').replace(/\s/g,''));
        const inner=xs.map((v,i)=>(i && separators.length?escapeTex(separators[Math.min(i-1,separators.length-1)]):'')+v).join('');
        return escapeTex(n.attribs.open ?? '(')+inner+escapeTex(n.attribs.close ?? ')');
      }
      case 'mtable': return '\\begin{matrix}'+xs.join(' \\\\ ')+'\\end{matrix}';
      case 'mtr': case 'mlabeledtr': return xs.join(' & ');
      default: return xs.join('');
    }
  }
  try {return read(root,0).trim();} catch {return '';}
}

const find = (node, fn) => DomUtils.findOne(fn, node.children || []);
const texScript = n => n?.name==='script' && /^math\/tex(?:\s*;|$)/i.test(n.attribs?.type || '');
function equation(node) {
  const attr=node.attribs || {}, name=tag(node), classes=(attr.class||'').split(/\s+/);
  let tex='', display=false;
  if (name==='img' && (classes.includes('equation_image') || attr['data-equation-content'] || /^LaTeX:/i.test(attr.alt || ''))) {
    tex=attr['data-equation-content'] || (attr.alt || attr.title || '').replace(/^LaTeX:\s*/i,'');
  } else if(texScript(node)) {
    tex=DomUtils.textContent(node); display=/mode\s*=\s*display/i.test(attr.type);
  } else if(name==='math' || name==='mjx-container' || classes.some(c=>['katex','katex-display','MathJax','MathJax_Display','MathJax_SVG'].includes(c))) {
    // MathJax 2 places the original TeX script immediately after its visual representation.
    let next=node.next;
    while(next?.type==='text' && !next.data.trim())next=next.next;
    if(texScript(next))return {skip:true};
    const annotation=find(node,n=>tag(n)==='annotation' && /^(?:application\/(?:x-)?(?:la)?tex|(?:la)?tex)$/i.test(n.attribs.encoding||''));
    const math=name==='math'?node:find(node,n=>tag(n)==='math');
    tex=annotation ? DomUtils.textContent(annotation) : math ? (math.attribs.alttext || fromMathML(math)) : attr['aria-label'] || '';
    display=attr.display==='block' || attr.display==='true' || math?.attribs.display==='block' || classes.includes('katex-display') || classes.includes('MathJax_Display');
  } else return null;
  tex=tex.trim();
  return tex && tex.length<=12000 ? {type:'math',tex,display} : null;
}

// Early web snapshots stored Chromium's innerText, including a newline between every MathML token.
// Only collapse runs with evidence of an expression. Blank lines, prose and ordinary vertical lists stay intact.
function compactLegacyMath(value) {
  if (typeof value!=='string' || !value.includes('\n')) return value;
  const lines=value.split(/\r?\n/), out=[];
  const token=/^(?:[\p{L}\p{N}+\-−=≈≠<>≤≥∈∉∑∫∞×·()[\]{},;:^_/|→πθλ∀∃√]|\d{1,8})$/u;
  const syntax=/[=≈≠<>≤≥∈∉∑∫∞+\-−×·^_/|→∀∃√]/u;
  for(let i=0;i<lines.length;) {
    const start=i;
    while(i<lines.length && token.test(lines[i].trim()) && !/\p{Script=Han}/u.test(lines[i]))i++;
    if(start===i){out.push(lines[i++]);continue;}
    const run=lines.slice(start,i).map(s=>s.trim()), s=run.join('');
    if(run.length<3 || !/[\p{L}\p{N}]/u.test(s) || !(syntax.test(s) || /[([][^()[\]]*,[^()[\]]*[)\]]/.test(s))){
      out.push(...lines.slice(start,i));continue;
    }
    // Preserve the token order. There is no basis for inventing a fraction or a superscript in plain text.
    let expr='';
    for(const v of run)expr+=(/[\p{L}\p{N}]$/u.test(expr) && /^[\p{L}\p{N}]/u.test(v)?' ':'')+v;
    if(out.length && /\p{Script=Han}[：:,，]?\s*$/u.test(out.at(-1)))out[out.length-1]+=' '+expr;
    else out.push(expr);
    if(i<lines.length && /^\s*(?:[,，。；;、]|[\p{Script=Han}])/u.test(lines[i]) && !/^\s*(?:第|\d+[.、])/u.test(lines[i]))
      out[out.length-1]+=' '+lines[i++].trimStart();
  }
  return out.join('\n');
}
module.exports={equation,compactLegacyMath};
