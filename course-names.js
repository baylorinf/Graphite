'use strict';
// Names Graphite gives to course files: parts joined with "-", no spaces, underscores or brackets.
//   "01_2 枚举.pptx" → "01-2-枚举.pptx", "Real+Numbers.pdf" → "Real-Numbers.pdf", "C++" stays "C++".
const fs = require('node:fs');
const path = require('node:path');
const HOMEWORK = 'HW', SLIDES = 'Slides', EXAMS = '复习资料', PAGES = 'Canvas-HTML';
// The folders' names up to 1.1.104. A course that still has one keeps using it.
const OLD = { [HOMEWORK]: '作业 Homework', [SLIDES]: '课件 Slides', [PAGES]: 'Canvas HTML' };

function tidyStem(stem) {
  const s = String(stem).normalize('NFC').replace(/(?<=[\p{L}\p{N}])\+(?=[\p{L}\p{N}])/gu, '-')
    .replace(/[\s_&·•,，、;；:：'’"“”#!！?？()（）【】\[\]{}《》<>]+/g, '-').replace(/-{2,}/g, '-').replace(/^-+|-+$/g, '');
  return s || String(stem);
}
function tidyName(name) {
  const ext = /\.[A-Za-z0-9]{1,8}$/.exec(name)?.[0] || '';
  return tidyStem(ext ? name.slice(0, -ext.length) : name) + ext;
}
function subfolder(courseDir, name) {
  const old = OLD[name];
  return old && !fs.existsSync(path.join(courseDir, name)) && fs.existsSync(path.join(courseDir, old)) ? old : name;
}
module.exports = { HOMEWORK, SLIDES, EXAMS, PAGES, tidyName, tidyStem, subfolder };
