// lists registration calls: helper alias -> kind, with id/group/order snippets (indexOf scan, no regex escaping)
const fs=require('fs');
const src=fs.readFileSync(process.argv[2],'utf8');
const helpers={qi:'panel',ar:'tool',$t:'command',Dn:'overlay',$D:'topbar',ZD:'hud'};
const isId=c=>c===undefined||!/[\w$]/.test(c);
for (const [h,kind] of Object.entries(helpers)) {
  const needle=h+'({'; const hits=[]; let i=0;
  while((i=src.indexOf(needle,i))!==-1){
    if(isId(src[i-1])){ const seg=src.slice(i,i+300); const id=(seg.match(/id:"([^"]+)"/)||[])[1]; const grp=(seg.match(/group:"([^"]+)"/)||[])[1]; const ord=(seg.match(/order:(-?\d+)/)||[])[1]; hits.push(`${id||'?'}${grp?'|g='+grp:''}${ord?'|o='+ord:''}`); }
    i+=needle.length;
  }
  console.log(kind+' ('+h+') x'+hits.length+': '+hits.join(' ; '));
}
