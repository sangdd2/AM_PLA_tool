// usage: node classmethods.js <file> <anchorRegexSource> [maxMethods=80]
// Finds first match of anchor, walks back to the enclosing "X=class" header and lists its method names.
const fs = require('fs');
const [, , file, anchor, maxM = '80'] = process.argv;
const src = fs.readFileSync(file, 'utf8');
const m = new RegExp(anchor).exec(src);
if (!m) { console.log('anchor not found'); process.exit(0); }
const headRe = /([\w$]+)\s*=\s*class(?:\s+extends\s+[\w$.]+)?\s*\{/g;
let best = null, h;
while ((h = headRe.exec(src)) && h.index < m.index) best = { name: h[1], idx: h.index, end: headRe.lastIndex };
if (!best) { console.log('no class header before anchor'); process.exit(0); }
// find end of class body by brace matching (string-aware, roughly)
let depth = 0, j = best.end - 1, inS = null;
for (; j < src.length; j++) {
  const c = src[j];
  if (inS) { if (c === '\\') { j++; continue; } if (c === inS) inS = null; continue; }
  if (c === '"' || c === "'" || c === '`') { inS = c; continue; }
  if (c === '{') depth++;
  else if (c === '}') { depth--; if (depth === 0) break; }
}
const body = src.slice(best.end, j);
// method definitions at depth 0 of body: name(args){ ... }
const names = [];
let d = 0; inS = null;
for (let k = 0; k < body.length; k++) {
  const c = body[k];
  if (inS) { if (c === '\\') { k++; continue; } if (c === inS) inS = null; continue; }
  if (c === '"' || c === "'" || c === '`') { inS = c; continue; }
  if (c === '{') { if (d === 0) { const pre = body.slice(Math.max(0, k - 120), k); const mm = pre.match(/([\w$]+)\s*\([^()]*\)\s*$/); if (mm) names.push(mm[1]); } d++; }
  else if (c === '}') d--;
}
console.log('class', best.name, 'at', best.idx, 'bodyChars', body.length, 'methods', names.length);
console.log(names.slice(0, +maxM).join(' '));
