'use strict';
// EL RIEL, LA TIRA Y LOS PANELES del editor. Fuera de la imagen, siempre:
//   · el riel (#riel): agregar TEXTO · FORMA · IMAGEN · PINCEL (si hay módulo de trazo) · FONDO, y CAPAS (la pila);
//   · la tira (#rail): lo que se le puede cambiar a la capa elegida (solo lo que aplica a su tipo) o, sin capa
//     elegida, las perillas de la pieza (paleta, letra, efecto, movimiento, acomodo, gráfico, acabado, formato…);
//   · el panel (abajo del lienzo en el teléfono, la columna derecha en la compu): lo que abre una tecla de la tira.
// Los cambios se ven en vivo sobre la pieza, sin botón de aceptar; cada uno es un paso de DESHACER.
const Riel=(()=>{
  const escritorio=matchMedia('(min-width:821px)');
  const host=()=>escritorio.matches?$('deskPanel'):$('mobileTools');
  let moduloPanel=null,herramienta=null;
  const doc=()=>state.doc;
  function tecla(texto,fn,{desc=texto,dato=null,pulsada=null}={}){
    const b=btn(texto,fn,desc);if(dato)b.dataset.k=dato;if(pulsada!=null)b.setAttribute('aria-pressed',String(!!pulsada));
    b.onpointerdown=e=>{if(writing)e.preventDefault();};   // (escribiendo, tocar una tecla no esconde el teclado)
    return b;
  }
  function fila(items,cls='menu'){
    const el=document.createElement('div');el.className=cls;
    for(const it of items)if(it)el.append(it.nodeType?it:tecla(it[1],it[2],{dato:it[0],pulsada:it[3],desc:it[4]||it[1]}));
    wheelScroll(el);return el;
  }
  const rotulo=t=>{const s=document.createElement('span');s.className='rotulo';s.textContent=t;return s;};
  // ── AGREGAR ───────────────────────────────────────────────────────────────────────────────────────────────────
  function agrega(capa,{escribir=false,nueva=false,elegir=true}={}){
    if(state.view!=='editor'||!doc())return null;
    if(doc().objects.length>=60){status('60 CAPAS · BORRA UNA');return null;}
    Gestos.termina();Lienzo.normaliza(capa);checkpoint();
    doc().objects.push(capa);if(elegir)selected=capa.id;
    if(panel.startsWith('capa:')||panel.startsWith('pieza:')||panel==='color')panel='';
    editorDirty=true;saved();info();drawRail();
    if(escribir)Gestos.escribe(capa.id,{nueva:true});
    return capa;
  }
  function quita(id){
    const o=doc()?.objects.find(x=>x.id===id);if(!o)return;
    checkpoint();doc().objects=doc().objects.filter(x=>x!==o);if(selected===id)selected=null;
    editorDirty=true;saved();info();drawRail();status('BORRADO · ↶ PARA DESHACER');
  }
  function elige(id){
    if(writing)Gestos.termina();
    selected=id&&doc()?.objects.some(o=>o.id===id)?id:null;
    if(!selected&&(panel.startsWith('capa:')||panel.startsWith('mando:')))panel='';
    editorDirty=true;info();drawRail();
  }
  // (otra tecla del riel deja la herramienta que estuviera tomada, como el pincel)
  function agregaTexto(){sueltaHerramienta();const c=Lienzo.crea('texto',{},doc());agrega(c,{escribir:true,nueva:true});}
  function agregaForma(){
    sueltaHerramienta();const b=Lienzo.bandeja();if(b){try{b.abre('forma',Lienzo.api);}catch(err){console.error(err);}return;}
    agrega(Lienzo.crea('forma',{figura:'rect'},doc()));
  }
  function agregaImagen(){
    sueltaHerramienta();const b=Lienzo.bandeja();if(b){try{b.abre('imagen',Lienzo.api);}catch(err){console.error(err);}return;}
    destinoFoto='capa';$('file').click();
  }
  function abreFondo(){if(writing)Gestos.termina();sueltaHerramienta();selected=null;Colores.abre();}
  function usaTecla(def,tipo){
    if(writing)Gestos.termina();
    sueltaHerramienta();herramienta=def;
    try{if(def.alTecla)def.alTecla(Lienzo.api);else agrega(Lienzo.crea(tipo,{},doc()));}catch(err){console.error(err);status('NO SE PUDO');}
    drawRail();
  }
  function sueltaHerramienta(){
    const h=herramienta;herramienta=null;cierraModulo();
    if(Gestos.tomado())Gestos.sueltaGestos();
    if(panel==='modulo')panel='';
    try{h?.alSalir?.();}catch(err){console.error(err);}
  }
  function abre(p){if(writing&&p!=='write')Gestos.termina();if(panel==='modulo')cierraModulo();panel=panel===p?'':p;drawRail();info();}
  // El panel de un módulo (la bandeja, el pincel) se va: a la bandeja se le avisa.
  function cierraModulo(){if(!moduloPanel)return;moduloPanel=null;try{Lienzo.bandeja()?.cierra?.();}catch(err){console.error(err);}}
  // ── EL RIEL ───────────────────────────────────────────────────────────────────────────────────────────────────
  function pintaRiel(){
    const r=$('riel');r.replaceChildren();
    const fondoAbierto=panel==='color'&&!selected;
    r.append(tecla('TEXTO',agregaTexto,{dato:'texto',desc:'Agregar un texto'}),tecla('FORMA',agregaForma,{dato:'forma',desc:'Agregar una forma'}),
      tecla('IMAGEN',agregaImagen,{dato:'imagen',desc:'Agregar una imagen'}));
    for(const t of Lienzo.tipos()){
      const def=Lienzo.tipo(t);if(!def?.tecla||['texto','forma','imagen'].includes(t))continue;
      r.append(tecla(def.tecla,()=>usaTecla(def,t),{dato:'tipo-'+t,pulsada:herramienta===def&&Gestos.tomado()}));
    }
    r.append(tecla('FONDO',()=>fondoAbierto?Colores.cierra():abreFondo(),{dato:'fondo',pulsada:fondoAbierto,desc:'El fondo de la pieza'}),
      tecla('CAPAS',()=>abre('capas'),{dato:'capas',pulsada:panel==='capas',desc:'Las capas de la pieza'}));
  }
  // ── LA TIRA ───────────────────────────────────────────────────────────────────────────────────────────────────
  const ES_TEXTO=o=>o.tipo==='texto'||(!!o.role&&o.role!=='graphic');
  function tiraCapa(rail,o){
    const p=k=>panel==='capa:'+k,items=[['soltar','×',()=>elige(null),false,'Soltar la capa']];
    items.push(['color','COLOR',()=>{Colores.abre();},false,'Color de la capa']);
    if(ES_TEXTO(o))items.push(['letra','LETRA',()=>abre('capa:letra'),p('letra')]);
    if(o.tipo==='texto'||o.role==='title')items.push(['efecto','EFECTO',()=>abre('capa:efecto'),p('efecto')]);
    if(o.role==='graphic')items.push(['grafico','GRÁFICO',()=>abre('capa:grafico'),p('grafico')]);
    if(o.tipo==='forma')items.push(['figura','FIGURA',()=>abre('capa:figura'),p('figura')],['contorno','CONTORNO',()=>abre('capa:contorno'),p('contorno')]);
    let extra=[];try{extra=Lienzo.tipo(o.tipo)?.mandos?.(o,Lienzo.api)||[];}catch(err){console.error(err);}
    for(const m of extra)items.push(['mando-'+m.id,m.nombre,()=>{if(m.abre)abre('mando:'+m.id);else{try{m.hace?.(Lienzo.api);}catch(err){console.error(err);}drawRail();}},panel==='mando:'+m.id]);
    items.push(['opacidad','OPACIDAD',()=>abre('capa:opacidad'),p('opacidad')],['alinear','ALINEAR',()=>abre('capa:alinear'),p('alinear')],
      ['orden','ORDEN',()=>abre('capa:orden'),p('orden')],['duplicar','DUPLICAR',()=>duplicate()],
      ['candado',o.candado?'SOLTAR CANDADO':'CANDADO',()=>candado(o),!!o.candado,o.candado?'Quitar el candado':'Poner candado (no se mueve)']);
    rail.append(fila(items));
  }
  function tiraPieza(rail){
    const d=doc(),plantilla=d.objects.some(o=>o.role),tel=!escritorio.matches,p=k=>panel==='pieza:'+k,items=[];
    if(tel)items.push(['pieza-pal','PALETA',()=>abre('pieza:pal'),p('pal')]);
    if(tel&&plantilla)items.push(['pieza-font','LETRA',()=>abre('pieza:font'),p('font')],['pieza-effect','EFECTO',()=>abre('pieza:effect'),p('effect')],['pieza-motion','MOVIMIENTO',()=>abre('pieza:motion'),p('motion')]);
    if(plantilla)items.push(['pieza-layout','ACOMODO',()=>abre('pieza:layout'),p('layout')],['pieza-kit','GRÁFICO',()=>abre('pieza:kit'),p('kit')]);
    items.push(['pieza-finish','ACABADO',()=>abre('pieza:finish'),p('finish')]);
    if(tel)items.push(['pieza-format','FORMATO',()=>abre('pieza:format'),p('format')]);
    if(plantilla)items.push(['foto','FOTO',()=>{destinoFoto='foto';$('file').click();},false,'La foto de la plantilla']);
    items.push(['carrete','CARRETE',openReel],['juego','JUEGO COMPLETO',()=>sacar(true),false,'Sacar la pieza en los cinco formatos']);
    rail.append(fila(items));
  }
  function tiraEscribir(rail){
    const o=object(),items=[['listo','✓ LISTO',()=>Gestos.termina()]];
    if(o?.tipo==='texto'){
      const al=o.alinea||'centro',sig={izq:'centro',centro:'der',der:'izq'}[al];
      items.push(['alinea',{izq:'⯇ IZQUIERDA',centro:'≡ CENTRO',der:'DERECHA ⯈'}[al],()=>{checkpoint();o.alinea=sig;editorDirty=true;saved();drawRail();},false,'Alineación del texto']);
    }
    if(o?.role&&o.role!=='graphic'){
      items.push(['siguiente','SIGUIENTE',()=>{const ts=doc().objects.filter(a=>ES_TEXTO(a)&&!a.oculta),i=ts.findIndex(a=>a.id===selected);const n=ts[(i+1)%ts.length];if(n)Gestos.escribe(n.id);}]);
    }
    rail.append(fila(items));
  }
  function tiraModulo(rail){
    const nombre=herramienta?.nombre||'HERRAMIENTA';
    rail.append(fila([rotulo(nombre),['listo-modulo','✓ LISTO',()=>{sueltaHerramienta();drawRail();}]]));
  }
  function candado(o){checkpoint();if(o.candado)delete o.candado;else o.candado=true;saved();drawRail();editorDirty=true;}
  // ── LOS PANELES ───────────────────────────────────────────────────────────────────────────────────────────────
  function opciones(nombres,actual,pon,extra=null){
    return fila(nombres.map((n,i)=>['op-'+i,n,()=>{if(actual()===i)return;checkpoint();pon(i);editorDirty=true;saved();drawRail();},actual()===i]).concat(extra||[]),'menu opciones');
  }
  function panelPieza(h,k){
    const d=doc();
    if(k==='layout')h.append(opciones(D.layoutNames,()=>d.style.layout,i=>{d.style.layout=i;D.arrange(d);},
      [['fijar',d.locks.layout?'FIJO':'FIJAR',()=>{checkpoint();d.locks.layout=!d.locks.layout;saved();drawRail();},!!d.locks.layout,'Fijar el acomodo (OTRA no lo cambia)']]));
    else if(k==='kit')h.append(opciones(D.kits,()=>d.style.kit,i=>{d.style.kit=i;}));
    else if(k==='finish')h.append(opciones(['LIMPIO','PAPEL','POLVO'],()=>d.style.finish||0,i=>{d.style.finish=i;}));
  }
  function panelCapa(h,k,o){
    const d=doc();
    if(k==='letra'){
      if(o.tipo==='texto'){
        h.append(opciones(D.fonts.map(f=>f[0]),()=>o.letra|0,i=>{o.letra=i;}));
        const peso=Lienzo.PESOS.findIndex(x=>x[1]===(o.peso||0));
        h.append(opciones(Lienzo.PESOS.map(x=>x[0]),()=>peso,i=>{o.peso=Lienzo.PESOS[i][1];}));
      }else h.append(opciones(D.fonts.map(f=>f[0]),()=>d.style.font,i=>{d.style.font=i;}));
    }else if(k==='efecto'){
      if(o.tipo==='texto')h.append(opciones(D.effects,()=>o.efecto|0,i=>{o.efecto=i;}));
      else h.append(opciones(D.effects,()=>d.style.effect,i=>{d.style.effect=i;}));
    }else if(k==='grafico')h.append(opciones(D.kits,()=>d.style.kit,i=>{d.style.kit=i;}));
    else if(k==='figura'){const fs=['rect','elipse','linea'];h.append(opciones(['RECTÁNGULO','ELIPSE','LÍNEA'],()=>fs.indexOf(o.figura),i=>{
      o.figura=fs[i];if(!o.color)o.color=D.paletteOf(d)[fs[i]==='linea'?2:3];
      if(fs[i]==='linea')o.grosor=Math.max(o.grosor||10,14);else if(!o.h)o.h=300;
    }));}
    else if(k==='contorno'){
      const caja=document.createElement('div');caja.className='contorno';
      caja.append(fila([['sin','SIN',()=>{checkpoint();o.contorno=null;editorDirty=true;saved();drawRail();},!o.contorno],
        ['menos','−',()=>{checkpoint();o.grosor=Math.max(2,(o.grosor||10)/1.4);editorDirty=true;saved();},false,'Contorno más delgado'],
        ['mas','＋',()=>{checkpoint();o.grosor=Math.min(200,(o.grosor||10)*1.4);if(!o.contorno)o.contorno=D.paletteOf(d)[2];editorDirty=true;saved();drawRail();},false,'Contorno más grueso']],'menu opciones'));
      let tomado=false;
      const sel=Colores.suelto({color:o.contorno||D.paletteOf(d)[2],nombre:'CONTORNO',alCambiar:hex=>{if(!tomado){checkpoint();tomado=true;}o.contorno=hex;editorDirty=true;},alSoltar:()=>{tomado=false;saved();}});
      caja.append(sel.caja);h.append(caja);
    }else if(k==='opacidad'){
      const caja=document.createElement('div');caja.className='opacidad';
      const r=document.createElement('input');r.type='range';r.min='0';r.max='100';r.step='1';r.value=String(Math.round((o.opacidad??1)*100));r.setAttribute('aria-label','Opacidad de la capa');
      const v=document.createElement('b');v.textContent=r.value+' %';let tomado=false;
      r.oninput=()=>{if(!tomado){checkpoint();tomado=true;}o.opacidad=+r.value/100;if(o.opacidad>=1)delete o.opacidad;v.textContent=r.value+' %';editorDirty=true;};
      r.onchange=()=>{tomado=false;saved();};
      caja.append(r,v);h.append(caja);
    }else if(k==='alinear'){
      const items=[];
      if(o.tipo==='texto'){
        items.push(rotulo('TEXTO'));
        for(const [a,n] of [['izq','IZQUIERDA'],['centro','CENTRO'],['der','DERECHA']])items.push(['texto-'+a,n,()=>{checkpoint();o.alinea=a;editorDirty=true;saved();drawRail();},(o.alinea||'centro')===a]);
        items.push(rotulo('EN LA PIEZA'));
      }
      for(const [eje,lado,n,desc] of [['x',-1,'⇤','A la izquierda de la pieza'],['x',0,'↔','Al centro (a lo ancho)'],['x',1,'⇥','A la derecha de la pieza'],['y',-1,'⤒','Arriba'],['y',0,'↕','En medio (a lo alto)'],['y',1,'⤓','Abajo']])
        items.push(['pieza-'+eje+lado,n,()=>alinea(o,eje,lado),false,desc]);
      h.append(fila(items,'menu opciones'));
    }else if(k==='orden'){
      h.append(fila([['frente','AL FRENTE',()=>ordena(o,Infinity)],['subir','SUBIR',()=>ordena(o,1)],['bajar','BAJAR',()=>ordena(o,-1)],['fondo','AL FONDO',()=>ordena(o,-Infinity)]],'menu opciones'));
    }
  }
  // ALINEAR en la pieza: su caja (ya girada) contra los márgenes o el centro.
  function alinea(o,eje,lado){
    const d=doc(),w=art.width,h=art.height,b=Lienzo.caja(o,d,w,h),m=Math.min(w,h)*.055;
    checkpoint();Lienzo.suelta(o,d,w,h);
    let x=b.x,y=b.y;
    if(eje==='x')x=lado<0?m+b.rx:lado>0?w-m-b.rx:w/2;else y=lado<0?m+b.ry:lado>0?h-m-b.ry:h/2;
    Lienzo.ponCentro(o,d,w,h,x,y);editorDirty=true;saved();
  }
  function ordena(o,paso){
    const l=doc().objects,i=l.indexOf(o),j=D.clamp(paso===Infinity?l.length-1:paso===-Infinity?0:i+paso,0,l.length-1);
    if(i<0||i===j)return;checkpoint();l.splice(j,0,l.splice(i,1)[0]);editorDirty=true;saved();info();drawRail();
  }
  function pintaPanel(){
    const h=host(),o=object();
    if(panel==='capas'){Pila.pinta(h);return;}
    if(panel.startsWith('pieza:'))panelPieza(h,panel.slice(6));
    else if(panel.startsWith('capa:')&&o)panelCapa(h,panel.slice(5),o);
    else if(panel.startsWith('mando:')&&o){
      const m=(Lienzo.tipo(o.tipo)?.mandos?.(o,Lienzo.api)||[]).find(x=>'mando:'+x.id===panel);
      try{m?.abre?.(h,Lienzo.api);}catch(err){console.error(err);}
    }else if(panel==='modulo'&&moduloPanel)h.append(moduloPanel);
  }
  // ── TODO JUNTO: lo llama drawRail (cualquier cambio de selección, panel o pieza) ─────────────────────────────────
  // El panel abierto tiene que ser de lo que está elegido: el de la pieza se cierra al elegir una capa y el de la
  // capa al soltarla (drawRail lo pregunta antes de armar nada).
  function ajusta(){
    const o=object();
    if(o&&panel.startsWith('pieza:'))panel='';
    if(!o&&(panel.startsWith('capa:')||panel.startsWith('mando:')))panel='';
  }
  function pinta(){
    const rail=$('rail');rail.replaceChildren();rail.hidden=false;
    $('deskPanel').replaceChildren();
    document.body.dataset.panel=panel.split(':')[0]||'';
    document.body.classList.toggle('con-panel',!!panel&&panel!=='write'&&panel!=='reel');
    pintaRiel();
    if(panel==='reel'){pintaCarrete(rail);return;}
    if(panel==='color'){Colores.pinta(rail,escritorio.matches?$('deskColor'):$('mobileTools'));return;}
    if(writing)tiraEscribir(rail);
    else if(Gestos.tomado()||panel==='modulo')tiraModulo(rail);
    else if(object())tiraCapa(rail,object());
    else tiraPieza(rail);
    pintaPanel();
    // (la tecla abierta, a la vista en su tira: solo se corre la tira, nunca la página)
    const on=rail.querySelector('.menu [aria-pressed=true]');
    if(on){const m=on.parentElement,a=on.offsetLeft-m.offsetLeft,b=a+on.offsetWidth;if(a<m.scrollLeft||b>m.scrollLeft+m.clientWidth)m.scrollLeft=Math.max(0,a-24);}
  }
  // ── EL API para los módulos (CONTRATO-LIENZO.md) ─────────────────────────────────────────────────────────────
  Lienzo.api={
    doc:()=>doc(),elegida:()=>object()||null,capa:id=>doc()?.objects.find(o=>o.id===id)||null,
    agrega:(capa,op={})=>agrega(capa,op),elige,quita,
    paso:()=>checkpoint(),repinta:()=>{editorDirty=true;},guarda:()=>saved(),
    cambia:fn=>{checkpoint();fn();editorDirty=true;saved();},
    tomaGestos:m=>{Gestos.tomaGestos(m);panel=panel==='modulo'?panel:'modulo';drawRail();},
    sueltaGestos:()=>{Gestos.sueltaGestos();if(panel==='modulo'&&!moduloPanel)panel='';drawRail();},
    aLocal(capa,p){
      const b=Lienzo.caja(capa,doc(),art.width,art.height),k=Lienzo.u(art.width,art.height)*(capa.escala||1),x=p.px-b.x,y=p.py-b.y,co=Math.cos(b.angle),si=Math.sin(b.angle);
      return {x:(x*co+y*si)/k,y:(y*co-x*si)/k};
    },
    panel:el=>{moduloPanel=el||null;if(el)panel='modulo';else if(panel==='modulo')panel='';drawRail();},
    selectorColor:o=>Colores.suelto(o),guardaBlob:b=>P.guardaFoto(b),imagen:id=>D.imagen(id),estado:s=>status(s),
    entorno:()=>Lienzo.entorno(doc(),art.width,art.height,false,true),
  };
  return {pinta,ajusta,agrega,quita,elige,ordena,abre,sueltaHerramienta,candado};
})();
