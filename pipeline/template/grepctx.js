// usage: node grepctx.js <file> <literalOrRegexSource> [before=80] [after=160] [max=8]
// Prints bounded context around each match (never whole lines of the minified bundle).
const fs = require('fs');
const [, , file, pat, before = '80', after = '160', max = '8'] = process.argv;
const src = fs.readFileSync(file, 'utf8');
const re = new RegExp(pat, 'g');
let m, n = 0;
while ((m = re.exec(src)) && n < +max) {
  const s = Math.max(0, m.index - +before), e = Math.min(src.length, m.index + m[0].length + +after);
  console.log(`--- @${m.index}`);
  console.log(src.slice(s, e).replace(/\s+/g, ' '));
  n++;
}
console.log(`matches shown: ${n}`);
