'use strict';
// LA FILA DE ABAJO Y LOS PANELES del editor. En el teléfono el lienzo manda: arriba una sola fila (‹, nombre, ↶ ↷,
// CAPAS, SACAR) y abajo otra sola fila (#rail), que es:
//   · sin nada elegido, el riel para agregar: TEXTO · FORMA · IMAGEN · PINCEL (si hay módulo de trazo) · FONDO · PIEZA;
//   · con una capa elegida, la tira de esa capa (× la suelta): solo lo que aplica a su tipo;
//   · escribiendo, ✓ LISTO y la alineación; con una herramienta tomada (el pincel), su nombre y ✓ LISTO.
// Un panel (color, letra, capas, las perillas de la pieza, sacar…) se abre encima de esa fila, hasta el 38 % del alto,
// y se cierra al tocar la pieza. En la compu los paneles van a la columna derecha. Los cambios se ven en vivo, sin
// botón de aceptar; cada uno es un paso de DESHACER.
const Riel=(()=>{
  const escritorio=matchMedia('(min-width:821px)');
  // (a 520 px o menos la barra de arriba no tiene lugar para FORMATO sin cortar el nombre: va primera en el riel)
  const angosta=matchMedia('(max-width:520px)');
  angosta.addEventListener('change',()=>{if(state.view==='editor')drawRail();});
  const host=()=>escritorio.matches?$('deskPanel'):$('mobileTools');
  let moduloPanel=null,herramienta=null,bandejaQue='';
  const doc=()=>state.doc;
  function tecla(texto,fn,{desc=texto,dato=null,pulsada=null,id=null}={}){
    const b=btn(texto,fn,desc);if(dato)b.dataset.k=dato;if(id)b.id=id;if(pulsada!=null)b.setAttribute('aria-pressed',String(!!pulsada));
    b.onpointerdown=e=>{if(writing)e.preventDefault();};   // (escribiendo, tocar una tecla no esconde el teclado)
    return b;
  }
  function fila(items,cls='menu'){
    const el=document.createElement('div');el.className=cls;
    for(const it of items)if(it)el.append(it.nodeType?it:tecla(it[1],it[2],{dato:it[0],pulsada:it[3],desc:it[4]||it[1],id:it[5]}));
    wheelScroll(el);return el;
  }
  const rotulo=t=>{const s=document.createElement('span');s.className='rotulo';s.textContent=t;return s;};
  // ── AGREGAR ───────────────────────────────────────────────────────────────────────────────────────────────────
  // sinPaso: sin paso de DESHACER (un módulo que lo da él mismo antes de su primer cambio, como el pincel).
  function agrega(capa,{escribir=false,nueva=false,elegir=true,sinPaso=false}={}){
    if(state.view!=='editor'||!doc())return null;
    if(doc().objects.length>=60){status('60 CAPAS · BORRA UNA');return null;}
    Gestos.termina();Lienzo.normaliza(capa);
    // Un texto que nace sobre una foto toma el grano de esa foto (medido bajo él); sobre un fondo liso, ninguno.
    if(capa.tipo==='texto'&&capa.grano==null){try{const g=Lienzo.granoBajo(doc(),photo,capa.x,capa.y);if(g){capa.grano=g.grano;capa.granoTam=g.tam;}}catch(err){console.error(err);}}
    if(!sinPaso)checkpoint();
    doc().objects.push(capa);if(elegir)selected=capa.id;
    if(panel!=='modulo')panel='';
    editorDirty=true;saved();info();drawRail();
    if(escribir)Gestos.escribe(capa.id,{nueva:true});
    return capa;
  }
  function quita(id,{sinPaso=false}={}){
    const o=Lienzo.capaPorId(doc(),id);if(!o)return;
    if(!sinPaso)checkpoint();Lienzo.quitaDe(doc(),o);if(selected===id)selected=null;
    editorDirty=true;saved();info();drawRail();if(!sinPaso)status('BORRADO');   // (sin paso no hay nada que deshacer: sin aviso)
  }
  function elige(id){
    if(writing)Gestos.termina();
    selected=id&&Lienzo.capaPorId(doc(),id)?id:null;
    editorDirty=true;info();drawRail();
  }
  // (otra tecla deja la herramienta que estuviera tomada, como el pincel)
  function agregaTexto(){sueltaHerramienta();const c=Lienzo.crea('texto',{},doc());agrega(c,{escribir:true,nueva:true});}
  // (con bandeja: FORMA e IMAGEN la abren; otra vez la misma tecla, la cierra)
  function abreBandeja(b,que){
    const misma=panel==='modulo'&&bandejaQue===que;sueltaHerramienta();
    if(misma){drawRail();return;}
    bandejaQue=que;try{b.abre(que,Lienzo.api);}catch(err){console.error(err);bandejaQue='';}
  }
  function agregaForma(){
    const b=Lienzo.bandeja();if(b){abreBandeja(b,'forma');return;}sueltaHerramienta();
    agrega(Lienzo.crea('forma',{figura:'rect'},doc()));
  }
  function agregaImagen(){
    const b=Lienzo.bandeja();if(b){abreBandeja(b,'imagen');return;}sueltaHerramienta();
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
  // Abrir (o, si ya está, cerrar) un panel. Los de la pieza se quedan en su familia: PIEZA y lo de adentro.
  function abre(p){
    if(writing&&p!=='write')Gestos.termina();if(panel==='modulo')cierraModulo();
    panel=panel===p?(p.startsWith('pieza:')?'pieza':''):p;drawRail();info();
  }
  // El panel de un módulo (la bandeja, el pincel) se va: a la bandeja se le avisa.
  function cierraModulo(){bandejaQue='';if(!moduloPanel)return;moduloPanel=null;try{Lienzo.bandeja()?.cierra?.();}catch(err){console.error(err);}}
  // ── LA FILA DE ABAJO ──────────────────────────────────────────────────────────────────────────────────────────
  function riel(rail){
    const fondoAbierto=panel==='color'&&!selected,abierta=q=>panel==='modulo'&&bandejaQue===q;
    const items=angosta.matches?[['formato',D.formats[doc().format][1],()=>abre('formato'),panel==='formato','Formato de la pieza · '+D.formats[doc().format][0]]]:[];
    items.push(['texto','TEXTO',agregaTexto,false,'Agregar un texto'],['forma','FORMA',agregaForma,abierta('forma'),'Agregar una forma'],
      ['imagen','IMAGEN',agregaImagen,abierta('imagen'),'Agregar una imagen']);
    for(const t of Lienzo.tipos()){
      const def=Lienzo.tipo(t);if(!def?.tecla||['texto','forma','imagen'].includes(t))continue;
      items.push(['tipo-'+t,def.tecla,()=>usaTecla(def,t),herramienta===def&&Gestos.tomado()]);
    }
    items.push(['fondo','FONDO',()=>fondoAbierto?Colores.cierra():abreFondo(),fondoAbierto,'El fondo de la pieza'],
      ['pieza','PIEZA',()=>abre('pieza'),panel==='pieza'||panel.startsWith('pieza:'),'Lo de la pieza entera']);
    const f=fila(items,'menu riel');rail.append(f);
  }
  const ES_TEXTO=o=>o.tipo==='texto'||(!!o.role&&o.role!=='graphic');
  function tiraCapa(rail,o){
    const p=k=>panel==='capa:'+k,items=[['soltar','×',()=>elige(null),false,'Soltar la capa']],candado=Lienzo.conCandado(o);
    // (COLOR, donde la capa tiene un color propio: no en un trazo, que lleva uno por trazo, ni en lo que no tiene color)
    const conColor=o.adorno?!D.adornos(doc(),10,10).find(a=>a.tipo===o.adorno)?.sinColor:!o.tipo||['texto','forma'].includes(o.tipo)||('color' in o&&o.tipo!=='trazo');
    if(conColor)items.push(['color','COLOR',()=>{Colores.abre();},false,'Color de la capa']);
    const def=o.tipo&&Lienzo.tipo(o.tipo);
    if(def?.tecla&&def.alTecla)items.push(['tipo-'+o.tipo,def.tecla,()=>usaTecla(def,o.tipo),false,'Seguir con '+def.tecla]);   // (seguir dibujando en esta capa)
    if(ES_TEXTO(o))items.push(['letra','LETRA',()=>abre('capa:letra'),p('letra')],['efecto','EFECTO',()=>abre('capa:efecto'),p('efecto')]);
    // DETRÁS (detras.js): por dónde la foto pasa por delante de la capa; en toda capa libre
    if(o.tipo&&typeof Detras!=='undefined')items.push(['detras','DETRÁS',()=>usaTecla(Detras.def),false,'Detrás: la foto pasa por delante de la capa']);
    // MOVIMIENTO: el de la capa (texto, de plantilla o libre, y toda capa libre); CURVA en el texto libre; GRANO en el
    // texto y en las figuras y pegatinas.
    if(!o.adorno&&(o.tipo||ES_TEXTO(o)))items.push(['mov','MOVIMIENTO',()=>abre('capa:mov'),p('mov')]);
    if(o.tipo==='texto')items.push(['curva','CURVA',()=>abre('capa:curva'),p('curva')]);
    if(ES_TEXTO(o)||Lienzo.CON_GRANO.has(o.tipo))items.push(['grano','GRANO',()=>abre('capa:grano'),p('grano')]);
    if(o.role==='graphic')items.push(['grafico','GRÁFICO',()=>abre('capa:grafico'),p('grafico')]);
    if(o.tipo==='forma')items.push(['figura','FIGURA',()=>abre('capa:figura'),p('figura')],['contorno','CONTORNO',()=>abre('capa:contorno'),p('contorno')]);
    let extra=[];try{extra=Lienzo.tipo(o.tipo)?.mandos?.(o,Lienzo.api)||[];}catch(err){console.error(err);}
    for(const m of extra)items.push(['mando-'+m.id,m.nombre,()=>{if(m.abre)abre('mando:'+m.id);else{try{m.hace?.(Lienzo.api);}catch(err){console.error(err);}drawRail();}},panel==='mando:'+m.id]);
    items.push(['opacidad','OPACIDAD',()=>abre('capa:opacidad'),p('opacidad')],['alinear','ALINEAR',()=>abre('capa:alinear'),p('alinear')]);
    if(!o.adorno)items.push(['orden','ORDEN',()=>abre('capa:orden'),p('orden')],['duplicar','DUPLICAR',()=>duplicate()]);
    items.push(['candado',candado?'SOLTAR CANDADO':'CANDADO',()=>ponCandado(o),candado,candado?'Quitar el candado':'Poner candado (no se mueve)']);
    rail.append(fila(items,'menu tira'));
  }
  function tiraEscribir(rail){
    const o=object(),items=[['listo','✓ LISTO',()=>Gestos.termina()]];
    if(o?.tipo==='texto'){
      const al=o.alinea||'centro',sig={izq:'centro',centro:'der',der:'izq'}[al];
      items.push(['alinea',{izq:'⯇ IZQUIERDA',centro:'≡ CENTRO',der:'DERECHA ⯈'}[al],()=>{checkpoint();o.alinea=sig;editorDirty=true;saved();drawRail();},false,'Alineación del texto']);
    }
    rail.append(fila(items,'menu escribir'));
  }
  function tiraModulo(rail){
    const nombre=herramienta?.nombre||'HERRAMIENTA';
    rail.append(fila([rotulo(nombre),['listo-modulo','✓ LISTO',()=>{sueltaHerramienta();selected=null;info();drawRail();editorDirty=true;}]]));   // (listo: de vuelta al riel, para seguir agregando)
  }
  function ponCandado(o){checkpoint();Lienzo.ponCandado(o,!Lienzo.conCandado(o));saved();drawRail();editorDirty=true;}
  // ── LOS PANELES ───────────────────────────────────────────────────────────────────────────────────────────────
  function opciones(nombres,actual,pon,extra=null){
    return fila(nombres.map((n,i)=>['op-'+i,n,()=>{if(actual()===i)return;checkpoint();pon(i);editorDirty=true;saved();drawRail();},actual()===i]).concat(extra||[]),'menu opciones');
  }
  // PIEZA: las perillas de la pieza entera. En la compu, paleta, letra, efecto, movimiento y formatos ya están a la
  // vista en la columna derecha (aquí no se repiten).
  function panelPieza(h,k){
    const d=doc(),plantilla=d.objects.some(o=>o.role),tel=!escritorio.matches,p=x=>panel==='pieza:'+x,items=[];
    if(tel)items.push(['pieza-pal','PALETA',()=>abre('pieza:pal'),p('pal')]);
    if(tel&&plantilla)items.push(['pieza-font','LETRA',()=>abre('pieza:font'),p('font')],['pieza-effect','EFECTO',()=>abre('pieza:effect'),p('effect')],['pieza-motion','MOVIMIENTO',()=>abre('pieza:motion'),p('motion')]);
    if(plantilla)items.push(['pieza-layout','ACOMODO',()=>abre('pieza:layout'),p('layout')],['pieza-kit','GRÁFICO',()=>abre('pieza:kit'),p('kit')]);
    if(typeof Revelado!=='undefined')items.push(['pieza-revelar','REVELAR',()=>abre('pieza:revelar'),p('revelar'),'Revelar la pieza entera con una película']);
    items.push(['pieza-finish','ACABADO',()=>abre('pieza:finish'),p('finish')]);   // (FORMATO está en la barra de arriba, a un toque)
    if(plantilla)items.push(['foto','FOTO',()=>{destinoFoto='foto';$('file').click();},false,'La foto de la plantilla'],['otra','⤨ OTRA',()=>proposal(1,true),false,'Otra propuesta de la plantilla']);
    items.push(['juego','JUEGO',()=>sacar(true),false,'Sacar la pieza en los cinco formatos']);
    h.prepend(fila(items,'menu opciones teclas-pieza'));
    if(k==='layout')h.append(opciones(D.layoutNames,()=>d.style.layout,i=>{d.style.layout=i;D.arrange(d);},
      [['fijar',d.locks.layout?'FIJO':'FIJAR',()=>{checkpoint();d.locks.layout=!d.locks.layout;saved();drawRail();},!!d.locks.layout,'Fijar el acomodo (OTRA no lo cambia)']]));
    else if(k==='kit')h.append(opciones(D.kits,()=>d.style.kit,i=>{d.style.kit=i;}));
    else if(k==='finish')h.append(opciones(['LIMPIO','PAPEL','POLVO'],()=>d.style.finish||0,i=>{d.style.finish=i;}));
    else if(k==='revelar')h.append(filaRevelar(d));
  }
  // REVELAR (revelado.js): SIN, las películas de FILM con sus nombres de la cámara y DSI; un toque y la pieza queda
  // revelada (un paso de deshacer; se guarda por id). Con una foto debajo se revela LO PUESTO; FOTO TAMBIÉN, al final,
  // la pasa también a ella. Sin foto debajo se revela todo y esa tecla no hace falta.
  function filaRevelar(d){
    const R=Revelado,act=d.style.revelado?.id||'';R.cargaFilm().catch(()=>{});
    const items=[['rev-SIN','SIN',()=>ponRevelado(null),!act]];
    for(const [id,n] of R.PELICULAS)items.push(['rev-'+id,n,()=>ponRevelado(id),act===id]);
    items.push(['rev-DSI','DSI',()=>ponRevelado(R.DSI),act===R.DSI]);
    if(act&&R.base(d,photo).hay)items.push(['rev-foto','FOTO TAMBIÉN',()=>{checkpoint();const r={...d.style.revelado};if(r.foto)delete r.foto;else r.foto=true;d.style.revelado=r;editorDirty=true;saved();drawRail();},!!d.style.revelado?.foto,'La foto también pasa por la película']);
    return fila(items,'menu opciones revelar');
  }
  function ponRevelado(id){
    const d=doc(),act=d.style.revelado?.id||null;if(act===id)return;
    checkpoint();
    if(id){d.style.revelado={...(d.style.revelado||{}),id};if(id!==Revelado.DSI)Revelado.pideTablas(id);}else delete d.style.revelado;
    editorDirty=true;saved();drawRail();
  }
  // SACAR: la pieza al carrete (imagen y, si se mueve, GIF y video), el juego en todos los formatos, lo ya sacado, y
  // llevar la pieza al estudio de la app como una capa más.
  function panelSacar(h){
    h.append(fila([['sacar-ya','↓ AL CARRETE',()=>{panel='';drawRail();sacar(false);},false,'Sacar la pieza al carrete','sacarAhora'],
      ['sacar-juego','JUEGO COMPLETO',()=>{panel='';drawRail();sacar(true);},false,'Sacar la pieza en los cinco formatos'],
      ['ver-carrete','VER CARRETE',openReel,false,'Ver lo sacado'],
      ['a-estudio','ABRIR EN ESTUDIO',abrirEnCapas,false,'Abrir esta pieza en el estudio de FLIP','aCapas']],'menu opciones sacar'));
  }
  // Letra y efecto de una capa de texto de plantilla: los suyos desde el primer cambio; «DE LA PIEZA» vuelve a seguir
  // a la pieza.
  function propio(o,campo,lista){
    const actual=()=>o[campo]==null?0:o[campo]+1;
    return opciones(['DE LA PIEZA',...lista],actual,i=>{if(i===0)delete o[campo];else o[campo]=i-1;});
  }
  // Las letras que se le dan a una capa: las de la casa (por su índice, como siempre) y, después, cada familia que
  // flipTipos.familias() traiga y la casa no tenga (por su id). Una diferida se pide al elegirla (ver Lienzo).
  function letrasCapa(){
    const casa=new Set(D.fonts.map(f=>f[1])),out=D.fonts.map((f,i)=>({nombre:f[0],valor:i,familia:f[1]}));
    let fams=[];try{fams=flipTipos.familias();}catch(_){}
    for(const f of fams)if(!casa.has(f.id))out.push({nombre:String(f.nombre||f.id).toLocaleUpperCase('es'),valor:f.id,familia:f.id});
    return out;
  }
  const familiaDe=v=>{try{return flipTipos.familias().find(f=>f.id===(typeof v==='string'?v:D.fonts[D.clamp(v|0,0,D.fonts.length-1)][1]))||null;}catch(_){return null;}};
  // Un deslizador de la capa (CURVA, GRANO): en vivo; un paso de deshacer por arrastre.
  function deslizador(h,{nombre,min,max,valor,texto,pon,iman=null}){
    const caja=document.createElement('div');caja.className='opacidad deslizador';
    const r=document.createElement('input');r.type='range';r.min=String(min);r.max=String(max);r.step='1';r.value=String(valor);r.setAttribute('aria-label',nombre);
    const v=document.createElement('b');v.textContent=texto(valor);let tomado=false;
    r.oninput=()=>{let x=+r.value;if(iman!=null&&Math.abs(x-iman)<=3)x=iman;if(!tomado){checkpoint();tomado=true;}pon(x);v.textContent=texto(x);editorDirty=true;};
    r.onchange=()=>{tomado=false;saved();};
    caja.append(r,v);h.append(caja);return r;
  }
  // FORMATO (la tecla de la barra): la fila de formatos. AVATAR es el 1:1 que acomoda la plantilla dentro del círculo
  // de perfil: solo se ofrece si la pieza tiene capas de plantilla (sin ellas sería el mismo CUADRADO).
  function panelFormato(h){
    const d=doc(),lista=[0,1,2,3].concat(d.objects.some(o=>o.role)?[4]:[]);
    const f=fila(lista.map(i=>['formato-'+i,D.formats[i][0]+' '+D.formats[i][1],()=>Tiras.selectFormat(i),d.format===i,'Formato '+D.formats[i][0]+' '+D.formats[i][1]]),'menu opciones formatos');
    // (cada tecla en dos pisos: el nombre y, abajo, su proporción; así caben las cuatro a 395 px)
    for(const b of f.querySelectorAll('button')){const [n,r]=b.textContent.split(' '),a=document.createElement('span'),c=document.createElement('small');a.textContent=n;c.textContent=r;b.replaceChildren(a,' ',c);}
    h.append(f);
  }
  function panelCapa(h,k,o){
    const d=doc();
    if(k==='letra'){
      const letras=letrasCapa();
      if(o.tipo==='texto'){
        h.append(opciones(letras.map(l=>l.nombre),()=>letras.findIndex(l=>l.valor===(typeof o.letra==='string'?o.letra:o.letra|0)),i=>{o.letra=letras[i].valor;if(!familiaDe(o.letra)?.ejes?.some(e=>e.id==='cursiva'))delete o.cursiva;}));
        const peso=Lienzo.PESOS.findIndex(x=>x[1]===(o.peso||0)),cursiva=familiaDe(o.letra)?.ejes?.some(e=>e.id==='cursiva');
        h.append(opciones(Lienzo.PESOS.map(x=>x[0]),()=>peso,i=>{o.peso=Lienzo.PESOS[i][1];},cursiva?[['cursiva','CURSIVA',()=>{checkpoint();if(o.cursiva)delete o.cursiva;else o.cursiva=true;editorDirty=true;saved();drawRail();},!!o.cursiva]]:null));
      }else{
        const actual=()=>o.font==null?0:1+letras.findIndex(l=>l.valor===o.font);
        h.append(opciones(['DE LA PIEZA',...letras.map(l=>l.nombre)],actual,i=>{if(i===0)delete o.font;else o.font=letras[i-1].valor;}));
      }
    }else if(k==='efecto'){
      if(o.tipo==='texto')h.append(opciones(D.efectosCapa,()=>o.efecto|0,i=>{o.efecto=i;}));
      else h.append(propio(o,'effect',D.efectosCapa));
    }else if(k==='mov'){
      // (por id: `mov` guarda el de flipMovimiento; QUIETO en una libre es no tener campo)
      const ids=D.movsCapa.map(m=>m[0]),nombres=D.movsCapa.map(m=>m[1]);
      if(o.tipo)h.append(opciones(nombres,()=>Math.max(0,ids.indexOf(o.mov||'quieto')),i=>{if(i===0)delete o.mov;else o.mov=ids[i];}));
      else h.append(opciones(['DE LA PIEZA',...nombres],()=>o.mov==null?0:1+Math.max(0,ids.indexOf(o.mov)),i=>{if(i===0)delete o.mov;else o.mov=ids[i-1];}));
    }else if(k==='curva'){
      deslizador(h,{nombre:'Curva del texto',min:-100,max:100,valor:Math.round(+o.curva||0),iman:0,texto:x=>(x>0?'+':x<0?'−':'')+Math.abs(x),pon:x=>{if(x)o.curva=x;else delete o.curva;}});
    }else if(k==='grano'){
      deslizador(h,{nombre:'Grano de la capa',min:0,max:100,valor:Math.round((+o.grano||0)*100),texto:x=>String(x),pon:x=>{if(x>0)o.grano=x/100;else delete o.grano;}});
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
    if(panel==='sacar'){panelSacar(h);return;}
    if(panel==='formato'){panelFormato(h);return;}
    if(panel==='pieza'||panel.startsWith('pieza:'))panelPieza(h,panel.slice(6));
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
    if(o&&(panel==='pieza'||panel.startsWith('pieza:')))panel='';
    if(!o&&(panel.startsWith('capa:')||panel.startsWith('mando:')))panel='';
  }
  function pinta(){
    const rail=$('rail');rail.replaceChildren();rail.hidden=false;
    $('deskPanel').replaceChildren();
    document.body.dataset.panel=panel.split(':')[0]||'';
    document.body.classList.toggle('con-panel',!!panel&&!['write','reel','color'].includes(panel));
    $('verCapas').setAttribute('aria-pressed',String(panel==='capas'));$('out').setAttribute('aria-pressed',String(panel==='sacar'));
    $('formato')?.setAttribute('aria-pressed',String(panel==='formato'));
    if(panel==='reel'){pintaCarrete(rail);return;}
    if(panel==='color'){Colores.pinta(rail,escritorio.matches?$('deskColor'):$('mobileTools'));return;}
    if(writing){tiraEscribir(rail);pintaPanel();return;}
    // El panel de un módulo: si es una fila (el pincel, el encuadre, un campo) ES la fila de abajo, con ✓ LISTO si
    // tiene tomados los gestos y no trae el suyo (por su letrero o por su dato «…listo»); si es una hoja (la bandeja), va encima de la fila, como un panel.
    if(panel==='modulo'&&moduloPanel&&enFila(rail,moduloPanel)){
      if(Gestos.tomado()&&![...moduloPanel.querySelectorAll('button')].some(b=>/LISTO/.test(b.textContent)||/listo$/.test(b.dataset.k||'')))
        rail.prepend(tecla('✓ LISTO',()=>{sueltaHerramienta();selected=null;info();drawRail();editorDirty=true;},{dato:'listo-modulo'}));
      rail.classList.add('con-modulo');return;
    }
    rail.classList.remove('con-modulo');
    if(panel==='modulo'&&moduloPanel){if(object())tiraCapa(rail,object());else riel(rail);host().append(moduloPanel);}
    else if(Gestos.tomado()||panel==='modulo')tiraModulo(rail);
    else if(object())tiraCapa(rail,object());
    else riel(rail);
    if(panel!=='modulo')pintaPanel();
    // (la tecla abierta, a la vista en su fila: solo se corre la fila, nunca la página)
    for(const on of document.querySelectorAll('#rail .menu [aria-pressed=true], #mobileTools .menu [aria-pressed=true]')){
      const m=on.parentElement,a=on.offsetLeft-m.offsetLeft,b=a+on.offsetWidth;if(a<m.scrollLeft||b>m.scrollLeft+m.clientWidth)m.scrollLeft=Math.max(0,a-24);
    }
  }
  // ¿El panel del módulo cabe en la fila de abajo? Se mide una vez por panel (una fila mide 60 px o menos).
  function enFila(rail,el){
    if(el.__fila==null){rail.append(el);const h=el.getBoundingClientRect().height;if(h>0)el.__fila=h<=60;else{el.remove();return false;}el.remove();}
    if(el.__fila){el.classList.add('modulo-en-fila');rail.append(el);}
    return el.__fila;
  }
  // ── EL API para los módulos (CONTRATO-LIENZO.md) ─────────────────────────────────────────────────────────────
  Lienzo.api={
    doc:()=>doc(),elegida:()=>object()||null,capa:id=>Lienzo.capaPorId(doc(),id),
    agrega:(capa,op={})=>agrega(capa,op),elige,quita:(id,op={})=>quita(id,op),
    paso:()=>checkpoint(),repinta:()=>{editorDirty=true;},guarda:()=>saved(),
    cambia:fn=>{checkpoint();fn();editorDirty=true;saved();},
    tomaGestos:m=>{Gestos.tomaGestos(m);panel=panel==='modulo'?panel:'modulo';drawRail();},
    sueltaGestos:()=>{Gestos.sueltaGestos();if(panel==='modulo'&&!moduloPanel)panel='';drawRail();},
    aLocal(capa,p){
      const b=Lienzo.caja(capa,doc(),art.width,art.height),k=Lienzo.u(art.width,art.height)*(capa.escala||1),x=p.px-b.x,y=p.py-b.y,co=Math.cos(b.angle),si=Math.sin(b.angle);
      return {x:(x*co+y*si)/k,y:(y*co-x*si)/k};
    },
    panel:el=>{moduloPanel=el||null;if(el)panel='modulo';else{bandejaQue='';if(panel==='modulo')panel='';}drawRail();},
    selectorColor:o=>Colores.suelto(o),guardaBlob:b=>P.guardaFoto(b),imagen:id=>D.imagen(id),estado:s=>status(s),
    entorno:()=>Lienzo.entorno(doc(),art.width,art.height,false,true),
  };
  // (una hoja de módulo abierta encima de la fila: la bandeja)
  const hojaAbierta=()=>panel==='modulo'&&!!moduloPanel&&moduloPanel.__fila===false;
  return {pinta,ajusta,agrega,quita,elige,ordena,abre,sueltaHerramienta,candado:ponCandado,hojaAbierta};
})();
