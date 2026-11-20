// Extracts Dt(lang,{...},prefix?) dictionary calls from the bundle.
// Decodes JS string escapes manually (no eval). Output: JSON per locale in outDir.
const fs = require('fs');
const src = fs.readFileSync(process.argv[2], 'utf8');
const outDir = process.argv[3];

function decode(lit) {
  return lit.replace(/\\(u\{[0-9a-fA-F]+\}|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|.)/g, (m, e) => {
    if (e[0] === 'u' && e[1] === '{') return String.fromCodePoint(parseInt(e.slice(2, -1), 16));
    if (e[0] === 'u' && e.length === 5) return String.fromCharCode(parseInt(e.slice(1), 16));
    if (e[0] === 'x' && e.length === 3) return String.fromCharCode(parseInt(e.slice(1), 16));
    return ({ n: '\n', t: '\t', r: '\r', '0': '\0' })[e] ?? e;
  });
}

const calls = [];
let i = 0;
while ((i = src.indexOf('Dt("', i)) !== -1) {
  if (/[\w$]/.test(src[i - 1] || '')) { i += 4; continue; }
  const lang = src.slice(i + 4, src.indexOf('"', i + 4));
  const open = src.indexOf('{', i);
  if (open - i > 12) { i += 4; continue; }
  let depth = 0, j = open, inS = null;
  for (; j < src.length; j++) {
    const c = src[j];
    if (inS) { if (c === '\\') { j++; continue; } if (c === inS) inS = null; continue; }
    if (c === '"' || c === "'" || c === '`') { inS = c; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) break; }
  }
  const body = src.slice(open + 1, j);
  const pairs = {};
  const re = /"((?:[^"\\]|\\.)*)"\s*:\s*"((?:[^"\\]|\\.)*)"/g;
  let m, n = 0;
  while ((m = re.exec(body))) { pairs[decode(m[1])] = decode(m[2]); n++; }
  const tail = src.slice(j + 1, j + 30);
  const pm = tail.match(/^\s*,\s*"([^"]*)"\s*\)/);
  calls.push({ lang, pairs, count: n, prefix: pm ? pm[1] : '', at: i });
  i = j;
}

console.log('Dt calls:', calls.length);
const byLang = {};
for (const c of calls) {
  byLang[c.lang] = byLang[c.lang] || {};
  for (const [key, val] of Object.entries(c.pairs)) byLang[c.lang][(c.prefix || '') + key] = val;
  console.log(' lang', c.lang, 'pairs', c.count, 'prefix', JSON.stringify(c.prefix), 'at', c.at);
}
for (const [lang, d] of Object.entries(byLang)) {
  fs.writeFileSync(outDir + '/i18n.' + lang + '.json', JSON.stringify(d, null, 1));
  console.log(lang, 'keys', Object.keys(d).length);
}
const vi = Object.keys(byLang.vi || {}), en = Object.keys(byLang.en || {});
console.log('vi-only', vi.filter(k => !(k in (byLang.en || {}))).length, 'en-only', en.filter(k => !(k in (byLang.vi || {}))).length);
