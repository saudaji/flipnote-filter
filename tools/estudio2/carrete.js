'use strict';
const Carrete = (() => {
  function db(){
    return new Promise((resolve,reject)=>{
      const req=indexedDB.open('estudio-ii-local',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('juegos',{keyPath:'id'});
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
    });
  }
  async function store(game){
    const conn=await db();
    try{await new Promise((ok,no)=>{const tx=conn.transaction('juegos','readwrite');tx.oncomplete=ok;tx.onabort=()=>no(tx.error);tx.objectStore('juegos').put(game);});}
    finally{conn.close();}
  }
  async function all(){
    const conn=await db();try{return await new Promise((ok,no)=>{const req=conn.transaction('juegos').objectStore('juegos').getAll();req.onsuccess=()=>ok(req.result.reverse());req.onerror=()=>no(req.error);});}finally{conn.close();}
  }
  const blobPNG=c=>new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(Error('Imagen')), 'image/png'));
  function frame(d,photo,w,t){
    const c=document.createElement('canvas');c.width=w;c.height=Math.round(w/Dibujo.formats[d.format][2]);Dibujo.draw(c,d,photo,t);return c;
  }
  const loopMs=4200;
  const wait=ms=>new Promise(done=>setTimeout(done,ms));
  async function gif(d,photo){
    // Paleta fija de 3/3/2 bits. Reiniciar el diccionario mantiene cada código en nueve bits.
    const w=d.format===3?480:320,c=frame(d,photo,w,0),h=c.height,bytes=[...new TextEncoder().encode('GIF89a'),w&255,w>>8,h&255,h>>8,247,0,0];
    for(let i=0;i<256;i++)bytes.push(Math.round((i>>5)*255/7),Math.round(((i>>2)&7)*255/7),(i&3)*85);
    bytes.push(33,255,11,...new TextEncoder().encode('NETSCAPE2.0'),3,1,0,0,0);
    const count=35,chunks=[new Uint8Array(bytes)];
    for(let f=0;f<count;f++){
      const blockHeader=[];
      Dibujo.draw(c,d,photo,f/count);const pixels=c.getContext('2d').getImageData(0,0,w,h).data;
      blockHeader.push(33,249,4,4,12,0,0,0,44,0,0,0,0,w&255,w>>8,h&255,h>>8,0,8);
      const payload=[];let reservoir=0,n=0;
      function code(v){reservoir|=v<<n;n+=9;while(n>=8){payload.push(reservoir&255);reservoir>>>=8;n-=8;}}
      for(let i=0;i<pixels.length;i+=4){if((i/4)%240===0)code(256);code((pixels[i]&224)|((pixels[i+1]>>3)&28)|(pixels[i+2]>>6));}
      code(257);if(n)payload.push(reservoir&255);
      const data=new Uint8Array(blockHeader.length+payload.length+Math.ceil(payload.length/255)+1);
      data.set(blockHeader);let offset=blockHeader.length;
      for(let j=0;j<payload.length;j+=255){const block=payload.slice(j,j+255);data[offset++]=block.length;data.set(block,offset);offset+=block.length;}
      chunks.push(data);if(f%2===0)await wait(0);
    }
    chunks.push(new Uint8Array([59]));return new Blob(chunks,{type:'image/gif'});
  }
  async function video(d,photo){
    const fps=20,count=Math.round(fps*loopMs/1000);
    const c=frame(d,photo,d.format===3?1920:1080,0);const stream=c.captureStream(fps);
    try{
      const type=['video/webm;codecs=vp8','video/mp4','video/webm'].find(v=>MediaRecorder.isTypeSupported(v));
      const rec=new MediaRecorder(stream,{...(type?{mimeType:type}:{}),videoBitsPerSecond:6000000}),parts=[];
      const result=new Promise((ok,no)=>{rec.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};rec.onstop=()=>ok(new Blob(parts,{type:rec.mimeType}));rec.onerror=e=>no(e.error);});
      rec.start();const start=performance.now();
      for(let i=0;i<count;i++){Dibujo.draw(c,d,photo,i/count);await wait(Math.max(0,start+(i+1)*1000/fps-performance.now()));}
      rec.stop();return await result;
    }finally{stream.getTracks().forEach(t=>t.stop());}
  }
  async function make(d,photo,progress){
    const game={id:Date.now(),title:d.objects.find(o=>o.role==='title')?.text||'PIEZA',files:[]};
    for(let i=0;i<Dibujo.formats.length;i++){
      let copy=structuredClone(d);copy.format=i;Dibujo.arrange(copy);
      progress('SACANDO '+(i+1)+' / '+(d.style.motion?7:5));
      game.files.push({name:Dibujo.formats[i][0].toLowerCase()+'.png',blob:await blobPNG(frame(copy,photo,i===3?1920:1080,0))});
    }
    if(d.style.motion){
      progress('SACANDO 6 / 7');game.files.push({name:'movimiento.gif',blob:await gif(d,photo)});
      progress('SACANDO 7 / 7');const b=await video(d,photo);game.files.push({name:'movimiento.'+(b.type.includes('mp4')?'mp4':'webm'),blob:b});
    }
    await store(game);return game;
  }
  // ZIP sin compresión. Los PNG y el video ya van comprimidos.
  async function zip(game){
    const local=[],central=[];let offset=0;
    const little=(n,len)=>Array.from({length:len},(_,i)=>(n>>>(i*8))&255);
    const table=Array.from({length:256},(_,i)=>{for(let b=0;b<8;b++)i=(i>>>1)^((i&1)?0xedb88320:0);return i>>>0;});
    for(const f of game.files){
      const data=new Uint8Array(await f.blob.arrayBuffer()),name=[...new TextEncoder().encode(f.name)];
      let crc=-1;for(const b of data)crc=table[(crc^b)&255]^(crc>>>8);
      const common=[20,0,0,0,0,0,0,0,33,0,...little(~crc,4),...little(data.length,4),...little(data.length,4),...little(name.length,2),0,0];
      const head=new Uint8Array([80,75,3,4,...common,...name]);local.push(head,data);
      central.push(new Uint8Array([80,75,1,2,20,0,...common,0,0,0,0,0,0,0,0,0,0,...little(offset,4),...name]));
      offset+=head.length+data.length;
    }
    const size=central.reduce((n,a)=>n+a.length,0),count=central.length;
    return new Blob([...local,...central,new Uint8Array([80,75,5,6,0,0,0,0,...little(count,2),...little(count,2),...little(size,4),...little(offset,4),0,0])],{type:'application/zip'});
  }
  return {make,all,zip};
})();
