// usage: node find_defs.js <file> <lineFrom1> <lineTo1> <name1,name2,...> [chars=260]
// For each identifier, prints the first definition-like occurrence "name=" or "function name(" in the line range.
const fs = require('fs');
const [, , file, from, to, names, chars = '260'] = process.argv;
const L = fs.readFileSync(file, 'utf8').split('\n');
for (const n of names.split(',')) {
  let done = false;
  for (let i = +from - 1; i < Math.min(L.length, +to) && !done; i++) {
    const s = L[i];
    let k = -1;
    const cands = [n + '=', 'function ' + n + '('];
    for (const c of cands) {
      let p = -1;
      while ((p = s.indexOf(c, p + 1)) !== -1) {
        const prev = s[p - 1] || '';
        if (/[\w$.]/.test(prev)) continue;
        console.log(n, 'L' + (i + 1) + ' @' + p, s.slice(p, p + +chars).replace(/\s+/g, ' '));
        done = true; break;
      }
      if (done) break;
    }
  }
  if (!done) console.log(n, 'not found in range');
}
