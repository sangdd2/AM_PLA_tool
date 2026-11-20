// usage: node slice.js <file> <line1based> <startChar> <len>   prints a char slice of one line (collapsed whitespace)
const fs=require('fs');
const [,,file,ln,st,len]=process.argv;
const L=fs.readFileSync(file,'utf8').split('\n');
const line=L[+ln-1]; console.log(line.slice(+st,+st+ +len));
