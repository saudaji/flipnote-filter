'use strict';
// FILTROS: todas las cámaras de FLIP sobre lo que hay en ESTUDIO, en un solo lugar. Tres cajones, los de la cámara
// (DIGITAL · FILM · CUSTOM), y en cada uno las cámaras dibujadas con tu imagen. Al tocar una se pone y, justo debajo de
// ella, se abre SU BANDEJA: sus variantes (dibujadas), sus colores y sus mandos. Otra cámara está siempre a un toque.
// La misma rejilla sale en la hoja del teléfono y en la columna de la computadora (Banda.rejillaDe la llama).
// Lo que guarda la pieza y cómo se dibuja: camaras.js y revelado.js.
const Filtros=(()=>{
  const D=Dibujo,C=Camaras,doc=()=>state.doc;
  // Las cámaras digitales, con la variante que se pone primero (el catálogo entero llega con el motor; esta lista deja
  // ver la rejilla desde el primer toque, y la prueba cuida que no se quede atrás).
  const DIGITALES=[['DSI','DSi','STD'],['AUTO03','AUTO 03','DAY'],['DLPHN','DLPHN','STD'],['CASKIA','CASKIA','STD'],['VFD','VFD','STD'],['OSCAM','OSCAM','STD'],['PRENSA','PRINT','CMYK'],['COMIC','COMIC','GRABADO'],
    ['CONSOLA','VIRTUAL','B128'],['MATRIZ','MATRIZ','FOSFORO'],['TESELA','TESELA','TOTAL'],['CHISPA','CHISPA','LENTEJA'],['BRASA','BRASA','STD'],['GUSANO','GUSANO','STD'],['ESPECTRO','ESPECTRO','STD']];
  const CAJONES=[['digital','DIGITAL'],['film','FILM'],['custom','CUSTOM']];
  let cajon=null,dondeEstaba='',fino=-1,abiertos=null;
  const ultimas=new Map();   // (la variante que se dejó en cada cámara: al volver a ella, es la que se pone)
  const mesa=matchMedia('(min-width:821px)');
  const rev=()=>doc().style.revelado||null;
  const cajonDe=id=>{const q=C.parte(id);return !q?'digital':q.cam==='FILM'?'film':q.cam==='CLON'?'custom':'digital';};
  const div=(cls,attrs={})=>{const e=document.createElement('div');e.className=cls;for(const k in attrs)e.setAttribute(k,attrs[k]);return e;};
  const T=(k,o)=>Banda.ayuda.tecla(k,o);
  const espera=id=>{const r={id};if(!id)return false;if(C.mia(r))return !C.lista(C.para(id));return id!=='DSI'&&!Revelado.listas.has(id);};
  // ── LA LISTA (el mismo contrato de las demás rejillas de la banda) ──────────────────────────────────────────────
  // conFoto: puesto desde la foto, el filtro cae en todo; desde PIEZA, en lo que va encima de la foto, como siempre.
  function spec(conFoto){
    const d=doc(),act=rev()?.id||'',f=JSON.stringify([d.format,d.fondo,d.objects.length,d.style.finish,D.paletteOf(d)]);Revelado.cargaFilm().catch(()=>{});
    const looks=C.looks(),puesto=rev()?.look;if(puesto&&!looks.some(l=>l.id===puesto.id))looks.push(puesto);
    const opciones=[{id:'',nombre:'SIN'},...Revelado.PELICULAS.map(([id,nombre])=>({id,nombre})),{id:'DSI',nombre:'DSI'}];
    for(const [cam,nombre,va] of DIGITALES)for(const v of C.catalogo()?.find(c=>c.id===cam)?.variantes||[{id:va}]){const id=C.idDe(cam,v.id);if(id!=='DSI')opciones.push({id,nombre:C.catalogo()?C.nombre(id):nombre});}
    for(const l of looks)opciones.push({id:'CLON:'+l.id,nombre:l.name||'LOOK'});
    const con=(id,m)=>{const r=C.para(id,null,m);if(conFoto)r.foto=true;return r;};
    // (dentro de la misma cámara se conservan los colores y mandos que se movieron: se cambia de variante, no de trabajo)
    const suyos=id=>{const a=C.parte(act),b=C.parte(id);return a&&b&&a.cam===b.cam&&a.cam!=='FILM'?rev().m:null;};
    return {clave:conFoto?'pelicula-foto':'revelar',prop:'revelar',titulo:'FILTROS',opciones,actual:act,filtros:true,conFoto,
      aplica:id=>{
        fino=-1;if(!id){delete d.style.revelado;return;}
        const antes=rev(),r=C.para(id,antes||(conFoto?{foto:true}:null),suyos(id));d.style.revelado=r;
        const q=C.parte(id);ultimas.set(q.cam,q.va);if(!C.mia(r)&&id!=='DSI')Revelado.pideTablas(id);
      },
      sello:id=>(conFoto?'PF|':'RV|')+id+'|'+f+'|'+JSON.stringify(suyos(id)||'')+(espera(id)?'espera':''),
      pinta:id=>c=>{
        if(id&&espera(id)){
          Fichas.pieza(c,v=>{delete v.style.revelado;});
          if(C.mia({id}))return C.pide(con(id),d);
          return Revelado.cargaFilm().then(()=>{Revelado.pideTablas(id);return new Promise(ok=>{let n=0;const mira=()=>{if(Revelado.listas.has(id)||++n>60)ok();else setTimeout(mira,300);};mira();});});
        }
        Fichas.pieza(c,v=>{if(id)v.style.revelado=con(id,suyos(id));else delete v.style.revelado;});
      },
      extra:()=>act?[T('todas',{icono:'ajustes',texto:'AJUSTAR',desc:'Variantes, colores y mandos de este filtro',fn:()=>Banda.ayuda.abreHoja('todas')})]:[]};
  }
  // ── UN MANDO: la raya de AJUSTES, con su propio principio (donde viene de fábrica) ───────────────────────────────
  function guarda(id,v){
    const r=structuredClone(rev()),m={...(r.m||{})};if(v==null)delete m[id];else m[id]=v;
    if(Object.keys(m).length)r.m=m;else delete r.m;doc().style.revelado=r;editorDirty=true;
  }
  function raya(e){
    const min=+e.min,max=+e.max,sal=+e.step||1,cero=+e.fabrica,el=div('mando-foto mando-filtro',{role:'slider',tabindex:'0','aria-label':e.label,'aria-valuemin':String(min),'aria-valuemax':String(max)});
    el.dataset.k='fm-'+e.id;const n=document.createElement('span'),b=document.createElement('b'),r=document.createElement('i'),l=document.createElement('u'),p=document.createElement('em');n.textContent=e.label;r.append(l,p);el.append(n,b,r);
    const f=x=>(x-min)/(max-min)*100;r.style.setProperty('--cero',f(cero)+'%');let v=+e.value,paso=false,g=null,toque=0,dice=e.shown;
    const pinta=()=>{const a=f(v),z=f(cero);b.textContent=dice??v;p.style.left=a+'%';l.style.left=Math.min(a,z)+'%';l.style.width=Math.abs(a-z)+'%';el.classList.toggle('puesto',v!==cero);el.setAttribute('aria-valuenow',String(v));el.setAttribute('aria-valuetext',String(dice??v));};
    const va=q=>{
      q=Math.max(min,Math.min(max,min+Math.round((q-min)/sal)*sal));if(g&&Math.abs(q-cero)<(max-min)*.02)q=cero;if(q===v)return;if(!paso){checkpoint();paso=true;}
      v=q;guarda(e.id,v===cero?null:String(v));dice=C.mandos(rev(),doc())?.find(x=>x.id===e.id)?.shown;pinta();
    };
    const fin=()=>{if(paso){paso=false;saved();marca();}};
    el.onpointerdown=ev=>{
      if(ev.button)return;const q=r.getBoundingClientRect(),raton=ev.pointerType==='mouse';if(raton)ev.preventDefault();el.setPointerCapture(ev.pointerId);el.focus({preventScroll:true});
      if(ev.timeStamp-toque<320){toque=0;va(cero);fin();return;}toque=ev.timeStamp;
      g={x:ev.clientX,v,w:Math.max(40,q.width)};el.classList.add('tomado');if(raton&&ev.clientY>=q.top-9)va(min+(ev.clientX-q.left)/g.w*(max-min));g.v=v;
    };
    el.onpointermove=ev=>{if(!g)return;const dx=ev.clientX-g.x;if(Math.abs(dx)>3)toque=0;va(g.v+dx/g.w*(max-min));};
    el.onpointerup=el.onpointercancel=()=>{g=null;el.classList.remove('tomado');fin();};
    el.onkeydown=ev=>{const s={ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1}[ev.key];if(s){ev.preventDefault();ev.stopPropagation();va(v+s*sal*(ev.shiftKey?10:1));}else if(['Backspace','Delete'].includes(ev.key)){ev.preventDefault();ev.stopPropagation();va(cero);}};
    el.onkeyup=el.onblur=fin;pinta();return el;
  }
  let marca=()=>{};
  const pone=(id,v)=>{checkpoint();guarda(id,v);saved();drawRail();};
  function opciones(e){
    const c=div('opciones-filtro',{role:'radiogroup','aria-label':e.label}),t=document.createElement('span');t.textContent=e.label;const fila=div('');
    for(const o of e.options){const b=T('fo-'+e.id+'-'+o.value,{texto:o.label,desc:e.label+' · '+o.label,pulsada:String(o.value)===String(e.value),fn:()=>pone(e.id,String(o.value)===String(e.fabrica)?null:o.value)});fila.append(b);}
    c.append(t,fila);return c;
  }
  function texto(e){
    const c=document.createElement('label');c.className='texto-filtro';const t=document.createElement('span'),i=document.createElement('input');t.textContent=e.label;i.type='text';i.value=e.value||'';i.maxLength=40;i.dataset.k='fm-'+e.id;
    let tomado=false;i.oninput=()=>{if(!tomado){checkpoint();tomado=true;}guarda(e.id,i.value||null);};i.onchange=i.onblur=()=>{if(tomado){tomado=false;saved();}};i.onkeydown=ev=>ev.stopPropagation();
    c.append(t,i);return c;
  }
  // COLORES: las tintas de fábrica de esa cámara, las de la pieza (DSi) y cada tinta suelta para elegirla a mano.
  function colores(e,r){
    const c=div('colores-filtro'),fila=div('tintas-filtro',{role:'listbox','aria-label':'Colores'}),act=String(r.m?.color||(C.parte(r.id).cam==='DSI'?'pieza':e.fabrica)).toLowerCase();
    const par=(k,tintas,desc,valor,on)=>{const b=T('fc-'+k,{desc,pulsada:on,fn:()=>{fino=-1;pone('color',valor);},cls:'par-tintas'});b.style.background='linear-gradient(135deg,'+tintas.map((x,i)=>x+' '+i*100/tintas.length+'% '+(i+1)*100/tintas.length+'%').join(',')+')';return b;};
    if(C.parte(r.id).cam==='DSI')fila.append(par('pieza',C.tintasPieza(doc()).match(/#[0-9a-f]{6}/gi).slice(0,2),'Las tintas de la pieza',null,act==='pieza'));
    e.options.forEach((o,i)=>fila.append(par(i,o.colores,o.label,C.parte(r.id).cam!=='DSI'&&o.value===e.fabrica?null:o.value,act===o.value)));
    c.append(fila);
    const libres=div('libres-filtro');
    e.campos.forEach((q,i)=>{const b=T('fl-'+i,{texto:q.nombre,desc:'Elegir a mano: '+q.nombre+' '+q.color.toUpperCase(),pulsada:fino===i,fn:()=>{fino=fino===i?-1:i;drawRail();}}),p=document.createElement('i');p.style.background=q.color;b.prepend(p);libres.append(b);});
    c.append(libres);
    if(fino>=0&&e.campos[fino]){
      const q=e.campos.map(x=>x.color),k=fino;let tomado=false;
      c.append(Colores.suelto({color:q[k],nombre:e.campos[k].nombre,alCambiar:hex=>{if(!tomado){checkpoint();tomado=true;}q[k]=hex.toLowerCase();guarda('color',q.join(''));libres.children[k].querySelector('i').style.background=hex;},alSoltar:()=>{if(tomado){tomado=false;saved();}}}).caja);
    }
    return c;
  }
  // ── LA BANDEJA DEL FILTRO PUESTO ──────────────────────────────────────────────────────────────────────────────
  function bandeja(s,ficha){
    const r=rev(),q=C.parte(r.id),el=div('bandeja-filtro',{'aria-label':'Ajustar '+C.nombre(r.id)}),cat=C.catalogo()?.find(c=>c.id===q.cam);
    el.dataset.cam=q.cam;
    // Las variantes, dibujadas.
    const vs=q.cam==='FILM'||q.cam==='CLON'?[]:cat?.variantes||[];
    if(vs.length>1){const rej=div('rejilla variantes',{role:'listbox','aria-label':'Variantes'});for(const v of vs){const f=ficha(s,C.idDe(q.cam,v.id),'g');if(f){f.dataset.k='va-'+v.id;f.querySelector('span').textContent=v.nombre;f.title=v.dice||v.nombre;rej.append(f);}}el.append(rej);}
    const ms=C.mandos(r,doc());
    if(!ms){const p=document.createElement('p');p.className='nota-filtro';p.textContent='CARGANDO SUS MANDOS…';el.append(p);return el;}
    const color=ms.find(m=>m.kind==='color'),resto=ms.filter(m=>m.kind!=='color');
    if(color)el.append(colores(color,r));
    // A QUÉ le cae (solo si hay una foto debajo y algo encima)
    const b=Revelado.base(doc(),photo);
    if(b.hay&&doc().objects.slice(b.k).some(o=>!o.oculta)){
      const v=r.en==='foto'?'foto':r.foto?'todo':'encima';
      const c=div('opciones-filtro sobre',{role:'radiogroup','aria-label':'Sobre qué cae'}),t=document.createElement('span'),fila=div('');t.textContent='SOBRE';
      for(const [k,n,dice] of [['todo','TODO','La foto y lo de encima'],['foto','SOLO FOTO','La foto; lo de encima se queda nítido'],['encima','LO DE ENCIMA','Letras y figuras; la foto se queda como está']])
        fila.append(T('sobre-'+k,{texto:n,desc:dice,pulsada:v===k,fn:()=>{checkpoint();const n2={...rev()};delete n2.en;delete n2.foto;if(k==='foto')n2.en='foto';else if(k==='todo')n2.foto=true;doc().style.revelado=n2;editorDirty=true;saved();drawRail();}}));
      c.append(t,fila);el.append(c);
    }
    if(resto.length){
      const abierto=abiertos??mesa.matches,cab=div('viva teclas cab-mandos');
      cab.append(T('mandos-filtro',{icono:'ajustes',texto:'MANDOS',desc:abierto?'Guardar los mandos':'Ver los mandos de este filtro',pulsada:abierto,fn:()=>{abiertos=!abierto;drawRail();}}));
      const fab=T('de-fabrica',{icono:'original',texto:'DE FÁBRICA',desc:'Regresar colores y mandos a como vienen',fn:()=>{checkpoint();const n={...rev()};delete n.m;fino=-1;doc().style.revelado=n;editorDirty=true;saved();drawRail();}});
      marca=()=>{fab.disabled=!C.movido(rev());};marca();cab.append(fab);el.append(cab);
      if(abierto){const g=div('mandos-foto mandos-filtro');for(const m of resto)g.append(m.kind==='range'?raya(m):m.kind==='text'?texto(m):opciones(m));el.append(g);}
    }
    return el;
  }
  // ── LA REJILLA ────────────────────────────────────────────────────────────────────────────────────────────────
  function rejilla(s,el,ficha){
    const act=s.actual,q=C.parte(act);
    if(!C.catalogo())C.abre().then(()=>{if(el.isConnected)drawRail();},err=>{console.error(err);status('LAS CÁMARAS NO CARGARON');});
    if(act!==dondeEstaba){dondeEstaba=act;if(act)cajon=cajonDe(act);}
    cajon=cajon||'digital';
    const cab=div('cajones-filtro',{role:'tablist','aria-label':'Cajones de filtros'});
    const sin=T('op-',{texto:'SIN',desc:'FILTROS · SIN',pulsada:!act,fn:()=>{if(!rev())return;checkpoint();s.aplica('');editorDirty=true;saved();info();drawRail();}});cab.append(sin);
    for(const [id,n] of CAJONES){const b=T('cajon-'+id,{texto:n,desc:n,fn:()=>{cajon=id;baja=0;drawRail();}});b.setAttribute('role','tab');b.setAttribute('aria-selected',String(cajon===id));if(act&&cajonDe(act)===id)b.classList.add('puesto');cab.append(b);}
    el.append(cab);
    const rej=div('rejilla filtros',{role:'listbox','aria-label':'Filtros · '+CAJONES.find(x=>x[0]===cajon)[1]});let puesta=null;
    const pon=(id,nombre,cam)=>{
      const f=ficha(s,id,'g');if(!f)return;if(nombre)f.querySelector('span').textContent=nombre;if(cam)f.dataset.cam=cam;
      rej.append(f);if(act&&(cam?q?.cam===cam:id===act)){puesta=f;f.setAttribute('aria-pressed','true');f.setAttribute('aria-expanded','true');}
    };
    if(cajon==='digital')for(const [cam,n,va] of DIGITALES)pon(C.idDe(cam,q?.cam===cam?q.va:ultimas.get(cam)||va),n,cam);
    else if(cajon==='film')for(const [id] of Revelado.PELICULAS)pon(id);
    else for(const o of s.opciones)if(o.id.startsWith('CLON:'))pon(o.id);
    if(puesta)puesta.after(bandeja(s,ficha));
    el.append(rej);
    if(cajon==='custom'&&!rej.children.length){const p=document.createElement('p');p.className='nota-filtro';p.textContent='Aquí salen tus looks de CLON. Copia uno en la cámara (CUSTOM › CLON) y lo tendrás también para tus fotos y videos.';el.append(p);}
    // (al rehacer la banda la lista se queda donde estaba; al poner una cámara, su bandeja queda a la vista)
    const marco=()=>el.closest('.cuerpo-hoja')&&!mesa.matches?el.closest('.cuerpo-hoja'):document.getElementById('deskPanel');
    requestAnimationFrame(()=>{
      const m=marco();if(!m||!el.isConnected)return;m.scrollTop=baja;m.onscroll=()=>{if(el.isConnected)baja=m.scrollTop;};
      if(puesta&&vista!==(q.cam+cajon+(q.cam==='FILM'?act:''))){const b=puesta.nextElementSibling,a=m.getBoundingClientRect(),z=b.getBoundingClientRect(),y=puesta.getBoundingClientRect();
        if(z.bottom>a.bottom||y.top<a.top)m.scrollTop+=Math.min(z.bottom-a.bottom+8,y.top-a.top-6);}
      vista=act?q.cam+cajon+(q.cam==='FILM'?act:''):'';
    });
  }
  let baja=0,vista='';
  return {spec,rejilla,DIGITALES,CAJONES,cajon:v=>{if(v)cajon=v;return cajon;}};
})();
