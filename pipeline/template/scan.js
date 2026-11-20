const fs=require('fs');
const src=fs.readFileSync(process.argv[2],'utf8');
const lines=src.split('\n');
console.log('chars',src.length,'lines',lines.length);
lines.forEach((l,i)=>{ if(l.length>2000) console.log('LONG line',i+1,'len',l.length,'head:',JSON.stringify(l.slice(0,120))); });
// tags
const re=/<(\/?)(script|style|link|meta|title|body|head|html)\b([^>]{0,300})>/gi;
let m; let out=[];
while((m=re.exec(src))){ out.push([m.index, m[0].slice(0,200)]); }
out.slice(0,80).forEach(([i,t])=>console.log(i,t));
console.log('tag count',out.length);
