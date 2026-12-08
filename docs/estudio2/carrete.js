'use strict';
// Lo que sale de ESTUDIO II cae al carrete de FLIP (flipCarrete), como cualquier toma. Aquí solo se guarda la
// lista de cada salida (qué tomas la forman) para poder repasarla junta.
const Carrete = (() => {
  function db(){
    return new Promise((resolve,reject)=>{
      const req=indexedDB.open('flip-estudio2',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('juegos',{keyPath:'id'});
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
    });
  }
  async function store(game){
    const conn=await db();
    try{await new Promise((ok,no)=>{const tx=conn.transaction('juegos','readwrite');tx.oncomplete=ok;tx.onabort=()=>no(tx.error);tx.objectStore('juegos').put(game);});}
    finally{conn.close();}
  }
  async function quita(id){
    const conn=await db();
    try{await new Promise((ok,no)=>{const tx=conn.transaction('juegos','readwrite');tx.oncomplete=ok;tx.onabort=()=>no(tx.error);tx.objectStore('juegos').delete(id);});}
    finally{conn.close();}
  }
  // Las salidas, la más nueva primero, cada una con los archivos que sigan en el carrete.
  async function all(){
    const conn=await db();let games;
    try{games=await new Promise((ok,no)=>{const req=conn.transaction('juegos').objectStore('juegos').getAll();req.onsuccess=()=>ok(req.result.reverse());req.onerror=()=>no(req.error);});}finally{conn.close();}
    const vivos=new Set((await flipCarrete.list()).map(c=>c.id)),out=[];
    for(const g of games.slice(0,12)){
      const files=[];
      for(const f of g.files){if(!vivos.has(f.id))continue;const ficha=await flipCarrete.get(f.id);if(ficha?.blob)files.push({name:f.name,id:f.id,blob:ficha.blob});}
      if(files.length)out.push({...g,files});else quita(g.id).catch(()=>{});
    }
    return out;
  }
  const blobPNG=c=>new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(Error('Imagen')), 'image/png'));
  function frame(d,photo,w,t){
    const c=document.createElement('canvas');c.width=w;c.height=Math.round(w/Dibujo.formats[d.format][2]);Dibujo.draw(c,d,photo,t);return c;
  }
  const par=n=>Math.max(2,Math.round(n/2)*2);
  // Sale la pieza que se ve: su imagen y, si se mueve, su GIF y su video. Con juego: la imagen en los cinco formatos.
  async function make(d,photo,progress,juego=false){
    const title=d.objects.find(o=>o.role==='title')?.text||'PIEZA',mueve=Dibujo.seMueve(d);
    const base='flip-'+title.toLocaleLowerCase('es').normalize('NFD').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,24)+'-'+Date.now().toString(36);
    const formatos=juego?Dibujo.formats.map((_,i)=>i):[d.format],total=formatos.length+(mueve?2:0),salidas=[];
    let n=0;
    for(const i of formatos){
      const copia=structuredClone(d);copia.format=i;if(i!==d.format)Dibujo.arrange(copia);
      progress('SACANDO '+(++n)+' / '+total);
      const c=frame(copia,photo,i===3?1920:1080,0);
      salidas.push({name:base+'-'+Dibujo.formats[i][0].toLowerCase()+'.png',blob:await blobPNG(c)});
      c.width=0;c.height=0;
    }
    if(mueve){
      const aspecto=Dibujo.formats[d.format][2],pinta=(ctx,t)=>{Dibujo.draw(ctx,d,photo,t);};
      const paso=k=>v=>progress('SACANDO '+k+' / '+total+' · '+Math.round(v*100)+' %');
      const wg=d.format===3?640:480;
      salidas.push({name:base+'.gif',blob:await flipMovimiento.exporta(pinta,{tipo:'gif',ancho:wg,alto:Math.round(wg/aspecto),cps:12,duracion:Dibujo.LAZO,onProgreso:paso(++n)})});
      const wv=d.format===3?1920:1080;
      const video=await flipMovimiento.exporta(pinta,{tipo:'video',ancho:wv,alto:par(wv/aspecto),cps:30,duracion:Dibujo.LAZO,onProgreso:paso(++n)});
      salidas.push({name:base+'.'+(video.type.includes('mp4')?'mp4':'webm'),blob:video});
    }
    const game={id:Date.now(),title,files:[]};
    for(const f of salidas){
      // La miniatura de una imagen la hace el carrete; la del video sale de su primer cuadro.
      let mini='';
      if(f.blob.type.startsWith('video/')){try{const c=frame(d,photo,240,0);mini=c.toDataURL('image/jpeg',.7);c.width=0;c.height=0;}catch(_){}}
      // Si hay carpeta del teléfono ya elegida, sale también ahí, como las tomas de la cámara.
      let fuera=false;
      try{fuera=!!(await flipCarrete.carpeta.escribir(f.blob,f.name));}catch(_){}
      const ficha=await flipCarrete.add(f.blob,f.name,mini,fuera);
      game.files.push({name:f.name,id:ficha.id,blob:f.blob});
    }
    await store({...game,files:game.files.map(f=>({name:f.name,id:f.id}))});
    return game;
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
