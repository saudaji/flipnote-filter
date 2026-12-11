'use strict';
// FICHAS (ESTUDIO único): las opciones se eligen VIENDO. Cada ficha es un lienzo chico con el resultado
// dibujado: la letra con las primeras letras de tu texto, la capa con ese efecto o ese movimiento, la pieza con esa
// paleta o esa película, la estampilla con esa plantilla…
//   · Cada ficha tiene su lienzo y su llave de caché de la gráfica (lienzo.__capa = 'ficha:' + su llave): las
//     miniaturas no se echan unas a otras la textura (pasar todas por un lienzo temporal traba el celular).
//   · Los lienzos se guardan por llave y se vuelven a poner al rehacer la fila: si lo dibujado no cambió (su sello),
//     no se pinta otra vez.
//   · Se pintan de a pocas por cuadro, con tope de milisegundos (estudio.js llama a paint cuando la pieza no se pinta).
const Fichas=(()=>{
  const lienzos=new Map(),pendientes=[];
  const MAX=360;
  // El lienzo de una llave (se crea una vez). w × h en px del lienzo (ya con la densidad de la pantalla). Si la misma
  // llave se pide dos veces al armar una misma vista (una opción en RECIENTES y en su lista), la segunda lleva su propio
  // lienzo: un lienzo no puede estar en dos teclas.
  const dadas=new Map();let porLimpiar=false;
  function lienzo(llave,w,h){
    const n=dadas.get(llave)||0;dadas.set(llave,n+1);
    if(!porLimpiar){porLimpiar=true;queueMicrotask(()=>{dadas.clear();porLimpiar=false;});}
    if(n)llave+='·'+n;
    let c=lienzos.get(llave);
    if(!c){
      c=document.createElement('canvas');c.__capa='ficha:'+llave;c.__llave=llave;lienzos.set(llave,c);
      if(lienzos.size>MAX){for(const [k,v] of lienzos){if(lienzos.size<=MAX*.8)break;if(!v.isConnected){lienzos.delete(k);v.width=0;v.height=0;}}}
    }
    if(c.width!==w||c.height!==h){c.width=w;c.height=h;c.__sello=null;}
    return c;
  }
  // Pedir que una ficha muestre `sello` con `pinta(c, t, ms)`. vivo: se repinta sola (MOVIMIENTO de la ficha activa).
  // pinta puede devolver una promesa (una letra que aún no llega): al cumplirse, la ficha se vuelve a pintar.
  function pide(c,sello,pinta,{vivo=false}={}){
    c.__pinta=pinta;c.__vivo=vivo;c.__quiere=sello;
    if(c.__sello===sello&&!vivo)return;
    if(!c.__enCola){c.__enCola=true;pendientes.push(c);}
  }
  let ultimaVuelta={ms:0,n:0};
  function paint(t,ms=performance.now(),tope=6){
    if(!pendientes.length)return 0;
    const t0=performance.now();let vueltas=pendientes.length,hechas=0;
    while(vueltas-->0&&pendientes.length){
      const c=pendientes.shift();c.__enCola=false;
      if(!c.isConnected)continue;   // (se pedirá otra vez si vuelve a la vista)
      const r=c.getBoundingClientRect();
      const fuera=r.width<1||r.height<1||r.bottom<0||r.top>innerHeight||r.right<0||r.left>innerWidth;
      if(fuera||(c.__vivo&&c.__ms&&ms-c.__ms<110)){c.__enCola=true;pendientes.push(c);continue;}
      let espera=null;
      try{espera=c.__pinta(c,t,ms);}catch(err){console.error(err);}
      c.__ms=ms;hechas++;
      if(espera&&typeof espera.then==='function'){c.__sello=null;const q=c.__quiere;espera.then(()=>{if(c.__quiere===q&&!c.__enCola&&c.isConnected){c.__enCola=true;pendientes.push(c);}},()=>{});}
      else c.__sello=c.__quiere;
      if(c.__vivo&&!c.__enCola){c.__enCola=true;pendientes.push(c);}
      if(performance.now()-t0>=tope)break;
    }
    ultimaVuelta={ms:performance.now()-t0,n:hechas};
    return hechas;
  }
  // ── PINTORES ────────────────────────────────────────────────────────────────────────────────────────────────────
  // El fondo de una ficha que dibuja una tinta: el de la pieza, salvo que la tinta casi no se distinga de él (letra
  // azul sobre fondo azul): entonces un papel claro u oscuro, el que más se separe de la tinta.
  const lum=h=>{const m=/^#?([0-9a-f]{6})$/i.exec(String(h||''));if(!m)return .5;const n=parseInt(m[1],16),f=c=>{c/=255;return c<=.03928?c/12.92:((c+.055)/1.055)**2.4;};return .2126*f(n>>16&255)+.7152*f(n>>8&255)+.0722*f(n&255);};
  function fondoPara(tinta,fondo){const a=lum(tinta),b=lum(fondo),k=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);return k>=1.8?fondo:a>.18?'#171b12':'#f3eedd';}
  const fondoDe=(c,color)=>{const g=c.getContext('2d');g.setTransform(1,0,0,1,0,0);g.globalAlpha=1;g.globalCompositeOperation='source-over';g.fillStyle=color;g.fillRect(0,0,c.width,c.height);return g;};
  // LETRA: las primeras letras del texto (o «Aa») en esa familia. Una familia diferida se pide al pintar la ficha;
  // mientras llega, se ve su nombre.
  function letra(c,{texto,valor,peso=0,cursiva=false,tinta,fondo,nombre}){
    const g=fondoDe(c,fondo);
    if(typeof valor==='string'){
      const f=flipTipos.familias().find(x=>x.id===valor);
      if(f&&!f.lista){
        g.fillStyle=tinta;g.globalAlpha=.55;g.font='600 '+Math.round(c.height*.16)+'px Chivo, system-ui, sans-serif';g.textAlign='center';g.textBaseline='middle';
        g.fillText(nombre||valor,c.width/2,c.height/2,c.width*.9);g.globalAlpha=1;
        return f.carga();
      }
    }
    const [familia,ejes]=Dibujo.ejes(typeof valor==='string'?valor:Dibujo.clamp(valor|0,0,Dibujo.fonts.length-1),peso?{peso}:null);
    if(cursiva&&'cursiva' in ejes)ejes.cursiva=1;
    const m=flipTipos.mide(texto,familia,ejes,100),p=flipTipos.traza(texto,familia,ejes,100);
    const padX=c.width*.1,k=Math.min((c.width-2*padX)/Math.max(1,m.ancho),(c.height*.6)/Math.max(1,m.alto));
    g.translate(c.width/2-(m.x+m.ancho/2)*k,c.height/2-(m.y+m.alto/2)*k);g.scale(k,k);g.fillStyle=tinta;g.fill(p);
    g.setTransform(1,0,0,1,0,0);
    return null;
  }
  // LA CAPA con un cambio (efecto, movimiento, figura, recorte…): sola, al centro de una pieza chica con el fondo y la
  // paleta de la pieza. t: fase del bucle (las que se mueven, en una pose).
  // estela: fases del bucle que se dibujan encimadas, de tenue a plena (un movimiento quieto se lee como su recorrido).
  // corto: solo las primeras letras de un texto, más grandes (el efecto se ve en la letra, no en la frase).
  function capa(c,o,cambio,t=.3,{estela=null,corto=false}={}){
    const d=state.doc,w=c.width,h=c.height,pal=Dibujo.paletteOf(d).slice(1);
    pal[0]=fondoPara(o.color||cambio?.color||pal[1],pal[0]);   // (la capa se ve aunque su color sea el del fondo)
    const q={...structuredClone(o),...cambio,id:'ficha',x:.5,y:.5,giro:0,escala:1};
    delete q.candado;delete q.oculta;delete q.detras;delete q.opacidad;
    if(corto&&typeof q.texto==='string'){const a=Array.from(q.texto.trim().split('\n')[0]).slice(0,3).join('').trim();if(a)q.texto=a;q.curva=0;}
    const mini={style:{...d.style,layout:7,finish:0,motion:0},format:0,locks:{},objects:[q],round:0,photoMeta:null,paleta:pal,fondo:{tipo:'liso'},adornos:false};
    delete mini.style.revelado;
    let b={width:1,height:1};try{b=Lienzo.caja(q,mini,w,h);}catch(_){}
    q.escala=Math.max(.02,Math.min(w*(corto?.9:.78)/Math.max(1,b.width),h*(estela?.5:corto?.7:.64)/Math.max(1,b.height)));
    if(!estela){Dibujo.draw(c,mini,null,t);return;}
    Dibujo.draw(c,{...mini,objects:[]},null,0);
    const g=c.getContext('2d'),n=estela.length;
    estela.forEach((f,i)=>{g.save();g.globalAlpha=n===1?1:.18+.82*(i/(n-1))**1.6;Dibujo.draw(c,mini,null,f,null,null,{fondo:false,limpia:false,acabado:false});g.restore();});
  }
  // MOVIMIENTO quieto: un signo dibujado en la esquina dice cómo se mueve (la ficha activa, en cambio, se mueve de verdad).
  const SIGNOS={
    flotar:'M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4',latir:'M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18',
    rebotar:'M2 20Q6 3 10 20Q13 9 16 20Q18 14 20 20M2 20h20',temblar:'M2 12l3-5 3 10 3-10 3 10 3-10 3 10 2-5',
    respirar:'M4 12h16M9 7l-5 5 5 5M15 7l5 5-5 5',ola:'M2 12q2.5-7 5 0t5 0t5 0t5 0',deslizar:'M3 12h17M15 7l5 5-5 5',
    entrar:'M12 20V5M7 10l5-5 5 5M5 21h14',crecer:'M4 20L20 4M20 4h-6M20 4v6M8 16H4v-4',barrido:'M5 4v16M9 4v16M13 12h8M18 9l3 3-3 3',
    rastro:'M4 12a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0M9 12a2.3 2.3 0 1 0 4.6 0a2.3 2.3 0 1 0-4.6 0M15 12a3.2 3.2 0 1 0 6.4 0a3.2 3.2 0 1 0-6.4 0'
  };
  function signoMov(c,id,tinta){
    const d=SIGNOS[id];if(!d)return;
    const g=c.getContext('2d'),k=Math.min(c.width,c.height)*.3/24;
    g.save();g.setTransform(k,0,0,k,c.width*.04,c.height*.05);g.strokeStyle=tinta;g.globalAlpha=.85;g.lineWidth=2.2;g.lineCap='round';g.lineJoin='round';g.stroke(new Path2D(d));g.restore();
  }
  // LA PIEZA entera con un cambio (paleta, película, acabado, acomodo, gráfico, fondo…). cambia(copia) la modifica.
  function pieza(c,cambia,t=0){
    const v=structuredClone(state.doc);cambia(v);
    Dibujo.draw(c,v,photo,t);
  }
  return {lienzo,pide,paint,letra,capa,pieza,signoMov,fondoPara,pendientes:()=>pendientes.length,vuelta:()=>({...ultimaVuelta})};
})();
