'use strict';
// Lo que sale de ESTUDIO II cae al carrete de FLIP (flipCarrete) y sale solo al teléfono, como cualquier toma de la
// cámara: a la carpeta elegida o a Descargas; en iPhone se queda en el carrete y a Fotos se lleva desde ahí. Aquí
// solo se guarda la lista de cada salida (qué tomas la forman) para poder repasarla junta.
const Carrete = (() => {
  // (la base es la de los proyectos: flipProyectos la abre en su versión, con el almacén de juegos)
  function db(){return flipProyectos.abreBase();}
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
  const iOS=/iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  // Fuera de FLIP, sola (lo mismo que hace shell.js con una toma): true si ya está en el aparato.
  async function sale(blob,name){
    try{if(await flipCarrete.carpeta.escribir(blob,name))return true;}catch(_){}
    if(iOS)return false;   // (una página no escribe en Fotos: se queda en el carrete y de ahí se comparte)
    const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
    await new Promise(ok=>setTimeout(ok,280));   // (varias descargas pegadas: el navegador se queda con una)
    return true;
  }
  // SALIDAS de más (ENGANCHES.md): {id, cuando(d) → bool, sinMovimiento?, saca({doc, foto, base, progreso, juego}) →
  // [{name, blob}]}. Las que valen para la pieza se suman a lo que sale (p. ej. el video largo con sonido de un fondo de
  // video); con sinMovimiento, el GIF y el video del bucle de la pieza no salen (la salida de más los sustituye).
  const extras=[];
  function registraSalida(s){if(!s||typeof s.saca!=='function')throw new Error('Carrete.registraSalida pide saca');const i=extras.findIndex(x=>x.id===s.id);if(i>=0)extras.splice(i,1);extras.push(s);}
  // Sale la pieza que se ve: su imagen y, si se mueve, su GIF y su video. Con juego: la imagen en los cinco formatos.
  async function make(d,photo,progress,juego=false){
    if(typeof Camaras!=='undefined')await Camaras.prepara(d,photo);   // (lo que sale lleva su filtro: si la cámara apenas viene en camino, se espera)
    const deMas=extras.filter(s=>{try{return !!s.cuando?.(d);}catch(_){return false;}});
    const title=d.objects.find(o=>o.role==='title'&&!o.oculta)?.text||d.objects.find(o=>o.tipo==='texto'&&o.texto?.trim())?.texto.trim().split('\n')[0]||'PIEZA',mueve=Dibujo.seMueve(d)&&!deMas.some(s=>s.sinMovimiento);   // (en blanco: su primer texto)
    const base='flip-'+title.toLocaleLowerCase('es').normalize('NFD').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,24)+'-'+Date.now().toString(36);
    const formatos=juego?[0,1,2,3,4]:[d.format],total=formatos.length+(mueve?2:0),salidas=[];
    let n=0;
    for(const i of formatos){
      const copia=structuredClone(d);copia.format=i;if(i!==d.format)Dibujo.arrange(copia);
      progress('SACANDO '+(++n)+' / '+total);
      const grande=!juego&&Carrete.grande?await Carrete.grande(copia,photo,progress,base).catch(()=>null):null;   // (PIEZA › TAMAÑO › MÁXIMO: salida-grande.js; null: la de siempre)
      if(grande){salidas.push(grande);continue;}
      const c=frame(copia,photo,Dibujo.anchoSale(i),0);
      salidas.push({name:base+'-'+Dibujo.formats[i][0].toLowerCase()+'.png',blob:await blobPNG(c)});
      c.width=0;c.height=0;
    }
    if(mueve){
      const aspecto=Dibujo.formats[d.format][2],pinta=(ctx,t)=>{Dibujo.draw(ctx,d,photo,t);};
      const paso=k=>v=>progress('SACANDO '+k+' / '+total+' · '+Math.round(v*100)+' %');
      const wg=Dibujo.formats[d.format][2]>1?640:480;
      salidas.push({name:base+'.gif',blob:await flipMovimiento.exporta(pinta,{tipo:'gif',ancho:wg,alto:Math.round(wg/aspecto),cps:12,duracion:Dibujo.LAZO,onProgreso:paso(++n)})});
      const wv=Dibujo.anchoSale(d.format);
      const video=await flipMovimiento.exporta(pinta,{tipo:'video',ancho:wv,alto:par(wv/aspecto),cps:30,duracion:Dibujo.LAZO,onProgreso:paso(++n)});
      salidas.push({name:base+'.'+(video.type.includes('mp4')?'mp4':'webm'),blob:video});
    }
    for(const s of deMas)for(const f of await s.saca({doc:d,foto:photo,base,progreso:progress,juego})||[])if(f?.blob)salidas.push(f);
    const game={id:Date.now(),title,files:[]};
    for(const f of salidas){
      // La miniatura de una imagen la hace el carrete; la del video sale de su primer cuadro.
      let mini='';
      if(f.blob.type.startsWith('video/')){try{const c=frame(d,photo,240,0);mini=c.toDataURL('image/jpeg',.7);c.width=0;c.height=0;}catch(_){}}
      const fuera=await sale(f.blob,f.name);
      const ficha=await flipCarrete.add(f.blob,f.name,mini,fuera);
      game.files.push({name:f.name,id:ficha.id,blob:f.blob});
    }
    await store({...game,files:game.files.map(f=>({name:f.name,id:f.id}))});
    return game;
  }
  return {make,all,registraSalida};
})();
