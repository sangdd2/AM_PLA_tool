// usage: node ctx.js <file> <regex> [before=120] [after=200] [max=10] [startLine=0] [endLine=Inf]
const fs=require('fs');
const [,, file, pat, b='120', a='200', max='10', sl='0', el='1e9'] = process.argv;
const lines=fs.readFileSync(file,'utf8').split('\n');
const re=new RegExp(pat, 'g'); let n=0;
for(let i=+sl;i<Math.min(lines.length,+el);i++){
  const L=lines[i]; re.lastIndex=0; let m;
  while((m=re.exec(L))){
    const s=Math.max(0,m.index-+b), e=Math.min(L.length,m.index+m[0].length+ +a);
    console.log(`[L${i+1} @${m.index}] ...${L.slice(s,e).replace(/\s+/g,' ')}...`);
    n++; if(n>=+max) process.exit(0);
    if(m[0].length===0) re.lastIndex++;
  }
}
console.log('matches shown',n);
