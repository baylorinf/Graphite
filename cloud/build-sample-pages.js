// Builds the demo vault's study pages from cloud/sample-src/*.html.
// The sources write maths as LaTeX between $…$ (or $$…$$ for a display formula), like Graphite's notes. A study page
// opens in a sandboxed frame without Graphite's KaTeX, so the LaTeX is turned into MathML here, ahead of time: the
// page then needs no script or font files, and browsers on computers and phones draw it.
//   node cloud/build-sample-pages.js
const fs = require('fs');
const path = require('path');
const katex = require('katex');

const SRC = path.join(__dirname, 'sample-src');
const OUT = path.join(__dirname, 'sample-vault', '线性代数', '学习页面 Study Pages');
const STYLE = '<style>math { font-size: 1.1em; } math[display="block"] { margin: .6em 0; }</style>';

const render = (tex, displayMode) => katex.renderToString(tex, { displayMode, output: 'mathml', throwOnError: true, strict: 'error' });

for (const name of fs.readdirSync(SRC).filter(f => f.endsWith('.html'))) {
  let html = fs.readFileSync(path.join(SRC, name), 'utf8');
  // Only the page body holds maths; the <head> and the script keep their dollar signs.
  html = html.replace(/<main>[\s\S]*<\/main>/, body => body
    .replace(/\$\$([\s\S]+?)\$\$/g, (_, tex) => render(tex.trim(), true))
    .replace(/\$([^$\n]+?)\$/g, (_, tex) => render(tex, false)));
  html = html.replace('</head>', STYLE + '\n</head>');
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, name), html);
  console.log('built', name);
}
