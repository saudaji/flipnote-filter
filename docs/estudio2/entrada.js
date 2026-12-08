'use strict';
const Entrada=(()=>{
  const clean=s=>s.replace(/^[\s·,;:|–—-]+|[\s·,;:|–—-]+$/g,'').replace(/\s+/g,' ');
  function read(raw){
    let rest=raw.normalize('NFC');
    const time=/\b(?:[01]?\d|2[0-3])(?::[0-5]\d\s*(?:[ap]\.?\s*m\.?)?|\s*(?:[ap]\.?\s*m\.?|h(?:rs?)?))\b/i;
    const date=/\b(?:(?:lun(?:es)?|mar(?:tes)?|mi[ée](?:rcoles)?|jue(?:ves)?|vie(?:rnes)?|s[áa]b(?:ado)?|dom(?:ingo)?)(?=\s|[.,;·]|$)\.?\s*)?(?:[0-3]?\d\s*(?:de\s+)?(?:ene(?:ro)?|feb(?:rero)?|mar(?:zo)?|abr(?:il)?|may(?:o)?|jun(?:io)?|jul(?:io)?|ago(?:sto)?|sep(?:tiembre)?|oct(?:ubre)?|nov(?:iembre)?|dic(?:iembre)?)\b|[0-3]?\d[/-][01]?\d(?:[/-]\d{2,4})?\b)|\b(?:lun(?:es)?|mar(?:tes)?|mi[ée](?:rcoles)?|jue(?:ves)?|vie(?:rnes)?|s[áa]b(?:ado)?|dom(?:ingo)?)\.?\b/i;
    const take=re=>{const hit=rest.match(re);if(!hit)return '';rest=rest.slice(0,hit.index)+' · '+rest.slice(hit.index+hit[0].length);return clean(hit[0]).toLocaleUpperCase('es');};
    const hour=take(time),day=take(date);
    let place='';
    const venue=rest.match(/(?:^|[\s·,;|])((?:foro|patio|sala|teatro|plaza|parque|centro|auditorio|galer[ií]a|terraza|jard[ií]n|museo|estudio|club|bodega)\s+[^·,;|\n]+)/i);
    if(venue){place=clean(venue[1]);rest=rest.replace(venue[0],' ');}
    else if(day||hour){const parts=rest.split(/[·;|\n]/).map(clean).filter(Boolean);if(parts.length>1){place=parts.pop();rest=parts.join(' ');}}
    if(!hour&&!place&&day===clean(raw).toLocaleUpperCase('es'))return {title:clean(raw),date:'',time:'',place:''};
    if(!day&&!hour&&!clean(rest)&&place)return {title:clean(raw),date:'',time:'',place:''};
    return {title:clean(rest.replace(/[·;|]+/g,' ')).replace(/\s+en$/i,'')||'UMBRAL',date:day,time:hour,place:place.toLocaleUpperCase('es')};
  }
  const luminance=c=>c.reduce((n,v,i)=>n+[.2126,.7152,.0722][i]*v,0);
  const hex=c=>'#'+c.map(x=>Math.round(x).toString(16).padStart(2,'0')).join('');
  const distance=(a,b)=>a.reduce((s,v,i)=>s+(v-b[i])**2,0);
  function photo(img){
    const c=document.createElement('canvas');c.width=64;c.height=64;const ctx=c.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(img,0,0,64,64);const pixels=ctx.getImageData(0,0,64,64).data;
    const bins=new Map(),light=[],colors=[];
    for(let i=0;i<pixels.length;i+=4){
      const rgb=[...pixels.slice(i,i+3)],key=rgb.map(v=>v>>5).join('-');light.push(luminance(rgb));colors.push(rgb);
      const b=bins.get(key)||{count:0,sum:[0,0,0]};b.count++;rgb.forEach((v,k)=>b.sum[k]+=v);bins.set(key,b);
    }
    const pool=[...bins.values()].map(b=>({n:b.count,c:b.sum.map(v=>v/b.count)})).sort((a,b)=>b.n-a.n);
    const centers=[pool[0].c];
    while(centers.length<5){
      const score=x=>Math.min(...centers.map(c=>distance(c,x.c)))*Math.sqrt(x.n);
      centers.push(pool.reduce((a,b)=>score(a)>score(b)?a:b).c);
    }
    for(let pass=0;pass<3;pass++){
      const groups=centers.map(()=>[0,0,0,0]);
      for(const b of pool){let k=0;for(let j=1;j<5;j++)if(distance(centers[j],b.c)<distance(centers[k],b.c))k=j;
        b.c.forEach((v,i)=>groups[k][i]+=v*b.n);groups[k][3]+=b.n;}
      groups.forEach((g,i)=>{if(g[3])centers[i]=g.slice(0,3).map(v=>v/g[3]);});
    }
    centers.sort((a,b)=>luminance(a)-luminance(b));
    // Ventana local con bordes y contraste de color. No emplea un detector biométrico.
    const integral=new Float32Array(65*65);
    for(let y=0;y<64;y++)for(let x=0;x<64;x++){
      const i=y*64+x,r=y*65+x;
      const grad=Math.abs(light[i]-light[y*64+Math.max(0,x-2)])+Math.abs(light[i]-light[Math.max(0,y-2)*64+x]);
      const contrast=Math.sqrt(distance(colors[i],pool[0].c));
      const weight=.8+.2*(1-Math.hypot(x/64-.5,y/64-.5));
      integral[r+66]=integral[r+65]+integral[r+1]-integral[r]+weight*(grad+.17*contrast);
    }
    let top=-1,bx=22,by=22;const span=20;
    for(let y=0;y<=64-span;y++)for(let x=0;x<=64-span;x++){
      const s=integral[(y+span)*65+x+span]-integral[y*65+x+span]-integral[(y+span)*65+x]+integral[y*65+x];
      if(s>top){top=s;bx=x;by=y;}
    }
    const energy=[],tone=[];
    for(let y=0;y<64;y+=8)for(let x=0;x<64;x+=8){
      const sum=integral[(y+8)*65+x+8]-integral[y*65+x+8]-integral[(y+8)*65+x]+integral[y*65+x];
      let total=0;
      for(let j=y;j<y+8;j++)for(let i=x;i<x+8;i++)total+=light[j*64+i];
      tone.push(Math.round(total/64));
      energy.push(Math.min(255,Math.round(sum/64)));
    }
    return {colors:centers.map(hex),energy,tone,focus:{x:(bx+span/2)/64,y:(by+span/2)/64,w:span/64,h:span/64},aspect:img.naturalWidth/img.naturalHeight};
  }
  function palette(meta,index){
    const c=meta.colors,order=[[0,4,2,1,3],[4,0,1,3,2],[1,4,3,2,0],[3,0,2,1,4],[0,3,1,4,2],[4,1,2,0,3],[1,4,2,0,3],[3,0,1,4,2]][index%8];
    let out=order.map(i=>c[i]);
    const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
    if(Math.abs(luminance(rgb(out[0]))-luminance(rgb(out[1])))<88){
      const dest=luminance(rgb(out[0]))>128?0:255;out[1]=hex(rgb(out[1]).map(v=>v*.20+dest*.80));
    }
    return ['FOTO '+(index+1),...out];
  }
  return {read,photo,palette};
})();
