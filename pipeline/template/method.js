// usage: node method.js <file> <classHeadAnchorRegex> <methodName> [maxChars=1500]
// Prints the source text of one method inside the class that contains the anchor (whitespace collapsed).
const fs = require('fs');
const [, , file, anchor, meth, maxC = '1500'] = process.argv;
const src = fs.readFileSync(file, 'utf8');
const am = new RegExp(anchor).exec(src);
if (!am) { console.log('anchor not found'); process.exit(0); }
const headRe = /([\w$]+)\s*=\s*class(?:\s+extends\s+[\w$.]+)?\s*\{/g;
let best = null, h;
while ((h = headRe.exec(src)) && h.index < am.index) best = { name: h[1], end: headRe.lastIndex };
// find class body end
let depth = 0, j = best.end - 1, inS = null;
for (; j < src.length; j++) {
  const c = src[j];
  if (inS) { if (c === '\\') { j++; continue; } if (c === inS) inS = null; continue; }
  if (c === '"' || c === "'" || c === '`') { inS = c; continue; }
  if (c === '{') depth++;
  else if (c === '}') { depth--; if (depth === 0) break; }
}
const body = src.slice(best.end, j);
// locate "meth(" at class depth 0 (method header), then brace-match its body
let d = 0; inS = null; let found = -1;
for (let k = 0; k < body.length; k++) {
  const c = body[k];
  if (inS) { if (c === '\\') { k++; continue; } if (c === inS) inS = null; continue; }
  if (c === '"' || c === "'" || c === '`') { inS = c; continue; }
  if (c === '{') {
    if (d === 0) {
      const pre = body.slice(Math.max(0, k - 200), k);
      const mm = pre.match(new RegExp('(?:^|[^\\w$.])' + meth.replace(/\$/g, '\\$') + '\\s*\\([^()]*\\)\\s*$'));
      if (mm) { found = k; break; }
    }
    d++;
  } else if (c === '}') d--;
}
if (found < 0) { console.log('method not found in class', best.name); process.exit(0); }
let dd = 0, e = found; inS = null;
for (; e < body.length; e++) {
  const c = body[e];
  if (inS) { if (c === '\\') { e++; continue; } if (c === inS) inS = null; continue; }
  if (c === '"' || c === "'" || c === '`') { inS = c; continue; }
  if (c === '{') dd++;
  else if (c === '}') { dd--; if (dd === 0) break; }
}
const txt = body.slice(body.lastIndexOf('\n', found) >= 0 ? found - 0 : found, e + 1).replace(/\s+/g, ' ');
console.log(`class ${best.name} :: ${meth} (${txt.length} chars)`);
console.log(txt.slice(0, +maxC));
