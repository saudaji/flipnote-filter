(() => {
  'use strict';
  const id = nombre => document.getElementById(nombre);
  const hoja = id('hoja'), selector = id('familia'), estado = id('estado'), guarda = id('guarda');
  const archivos = {
    MODA:'bodoni-moda', FILO:'cormorant-garamond', OLEAJE:'fraunces', CRONICA:'newsreader', CLARA:'hanken-grotesk',
    VERTICAL:'saira', ANCHA:'anybody', MAQUINA:'maquina', MARCADOR:'shantell-sans', SENAL:'sixtyfour'
  };
  const títulos = ['UN MARTES','Coyoacán'];
  const referencias = new Map();
  const familias = flipTipos.familias().filter(f => Object.hasOwn(archivos,f.id));
  const ejeVariable = f => f.ejes.find(e=>e.id!=='cursiva');

  function referencia(f, cursiva, valor) {
    const postura = cursiva && f.id !== 'SENAL' ? 'i' : 'r';
    const nombre = `ref_${f.id}_${postura}_${Math.round(valor*50)}`;
    if (!referencias.has(nombre)) {
      const font = new FontFace(nombre,`url(/referencia/${archivos[f.id]}/${postura}/${Math.round(valor*50)})`);
      referencias.set(nombre,font.load().then(() => {document.fonts.add(font); return nombre;}));
    }
    return referencias.get(nombre);
  }
  function muestra(f, fuente, texto, ejes, px, original) {
    const canvas = document.createElement('canvas');
    const k = canvas.getContext('2d');
    const datos = flipTipos.mide(texto,f.id,ejes,px);
    k.font = `${px}px ${fuente}`;
    const m = k.measureText(texto);
    const ancho = original ? m.width : datos.avance;
    canvas.width=Math.ceil(ancho+px*.45+8);
    canvas.height=Math.ceil(px*1.55+8);
    k.font=`${px}px ${fuente}`;
    k.fontKerning='normal';
    k.fillStyle='#211f1b';
    const x=px*.22+4, y=px+4;
    if (original && f.id==='SENAL' && ejes.cursiva) {
      let avance=0;
      const ángulo=8*Math.PI/180, a=1/Math.cos(ángulo), b=Math.tan(ángulo);
      for (const letra of texto) {
        const celda=k.measureText(letra).width;
        k.setTransform(a,0,-b,1,x+avance+celda*(1-a)/2-px*.32*b,y);
        k.fillText(letra,0,0);
        avance+=celda;
      }
    } else if (original) k.fillText(texto,x,y);
    else { k.translate(x,y); k.fill(flipTipos.traza(texto,f.id,ejes,px)); }
    return canvas;
  }

  function escribe(k,texto,x,y,tamaño=15,peso=400) {
    k.font=`${peso} ${tamaño}px system-ui`;
    k.fillStyle='#211f1b';
    k.fillText(texto,x,y);
  }
  async function pinta(elegidas, valor) {
    const orden = ++pinta.orden;
    guarda.disabled = true;
    estado.value='Cargando referencias y contornos…';
    const vistas=[];
    for (const f of elegidas) {
      const eje=ejeVariable(f), v=valor ?? eje?.def ?? 0;
      await f.carga();
      const refs=await Promise.all([referencia(f,false,v),referencia(f,true,v)]);
      vistas.push({f,eje,v,refs});
      if (orden!==pinta.orden) return false;
    }
    hoja.width=1440; hoja.height=126+vistas.length*307;
    const k=hoja.getContext('2d');
    k.imageSmoothingQuality='high';
    k.fillStyle='#f3f0e7'; k.fillRect(0,0,hoja.width,hoja.height);
    escribe(k,'Del original al contorno',40,54,43,650);
    escribe(k,'300 px rasterizados y reducidos a la misma escala por fila · 28 px a tamaño real',43,86,15);
    const x=[43,402,759,1111];
    ['FUENTE · 300 PX','FLIP · 300 PX','FUENTE · 28 PX','FLIP · 28 PX'].forEach((texto,i)=>escribe(k,texto,x[i],112,12,650));
    for (const [j,{f,eje,v,refs}] of vistas.entries()) {
      const y=127+j*307;
      k.fillStyle='#cbc5b8'; k.fillRect(42,y,1354,1);
      escribe(k,f.nombre,43,y+24,14,700);
      if (f.id==='SENAL') escribe(k,'Cursiva con la misma compensación óptica en ambas columnas',154,y+23,13);
      if (f.id==='MAQUINA') escribe(k,'Agudo de origen a la izquierda · agudo ajustado a la derecha',154,y+23,13);
      const bloques=[];
      for (const cursiva of [0,1]) {
        const ajuste={cursiva};
        if (eje) ajuste[eje.id]=v;
        const textos=títulos.map(t=>[300,84].flatMap(px=>[true,false].map(original=>muestra(f,refs[cursiva],t,ajuste,px,original))));
        bloques.push(textos);
      }
      const reducción=Math.min(.126,340/Math.max(...bloques.flatMap(líneas=>líneas.flatMap(l=>[l[0].width,l[1].width]))));
      for (const [i,textos] of bloques.entries()) {
        const base=y+52+i*128;
        escribe(k,i ? 'CURSIVA' : 'REDONDA',43,base-10,9,650);
        for (const [j,línea] of textos.entries()) {
          for (const [col,img] of línea.entries()) {
            const s=col<2 ? reducción : 1/3;
            const top=base+j*52+(col<2 ? 0 : 2);
            k.drawImage(img,x[col]-4,top,img.width*s,img.height*s);
          }
        }
      }
    }
    estado.value='';
    guarda.disabled=false;
    return true;
  }
  pinta.orden=0;

  function muestraSelector() {
    const f=familias.find(familia=>familia.id===selector.value), eje=ejeVariable(f);
    id('control').hidden=!eje;
    id('eje').textContent=eje?.nombre || '';
    id('valor').value=eje?.def ?? 0;
    return pinta([f]);
  }
  const informa = error => {estado.value=error.message;};
  for (const f of familias) selector.add(new Option(f.nombre,f.id));
  selector.onchange=()=>muestraSelector().catch(informa);
  id('valor').onchange=()=>pinta(familias.filter(f=>f.id===selector.value),Number(id('valor').value)).catch(informa);
  id('todas').onclick=()=>pinta(familias).catch(informa);
  guarda.onclick=()=>{
    const enlace=document.createElement('a');
    enlace.download='hoja-datos.jpg'; enlace.href=hoja.toDataURL('image/jpeg',.93); enlace.click();
  };
  globalThis.bancoTipos = {pintaTodo:()=>pinta(familias)};
  if (!new URLSearchParams(location.search).has('quieto')) muestraSelector().catch(informa);
})();
