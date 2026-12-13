// Computadora de SONO: la lámina 03 en producto. Aparato de SONO (contrato en sono-aparatos.js).
// Una ventana de reproductor de escritorio de principios de los dos mil, dibujada aquí, sin nombre, emblema ni
// iconos ajenos: título, menú, cuatro pestañas (En curso, Biblioteca, Escenas, Ondas), visual al centro, «Lista
// en curso» a la derecha y transporte abajo. La Biblioteca es el estante: las seis carpetas viven dentro de la
// ventana. Tres capas: la ventana (el lienzo del base; se repinta sólo cuando cambia algo que muestra), el visual
// (las cintas de luz de la lámina, movidas por el analizador del transporte: lo único que se pinta por cuadro, y
// sólo sonando) y el vidrio (barrido y reflejo encima del visual; de noche, el reloj). Las teclas son las piezas
// HTML del base, transparentes sobre el dibujo, de 44 px o más y sin encimarse.
(() => {
'use strict';
const pi=Math.PI,tau=2*pi,cos=Math.cos,sin=Math.sin,cap=(v,a=0,b=1)=>Math.min(b,Math.max(a,v));
// La letra de escritorio de la lámina (excepción del dueño, DISEÑO «Letras y huellas de uso»): local, ningún
// archivo distribuido; el navegador toma la primera familia que tenga el equipo.
const LETRA='Tahoma, Verdana, Arial, "Liberation Sans", sans-serif';
// El visual es el de la lámina: 108 hebras finas que se trenzan, sumadas como luz, sobre estrellas y tres brillos.
// NÁCAR es la lámina tal cual; las demás son variaciones paramétricas de la misma técnica (forma y paleta). En la
// pestaña Escenas las cintas cierran un lazo; en Ondas corren de lado a lado. n: armónicos del radio; a: su
// amplitud; p: desfase entre hebras (el trenzado); q y b: la deriva lateral; s: la elipse; col: tinta de las hebras
// por tercios; brillo: los tres núcleos.
const LAMINA={lazo:1,r0:56,n:[3,7,13],a:[22,8,4],p:[4,10,7],q:8,b:[20,14],s:[1.43,.83],
 col:['#084e7939','#730d563d','#317c8248'],brillo:['#740046','#003368','#17317c']};
const CINTAS={
 'NÁCAR':LAMINA,
 'MAREA':{...LAMINA,r0:58,n:[2,5,11],a:[24,9,3],p:[3,8,6],q:6,b:[26,10],s:[1.62,.7],
  col:['#0a3f8a39','#0b6e8a3d','#2fa7b048'],brillo:['#002a68','#00405e','#0d2f6c']},
 'CORAL':{...LAMINA,n:[5,8,13],a:[16,9,4],q:9,b:[18,14],s:[1.35,.86],
  col:['#7a1f3a39','#a3402a3d','#c27a3a48'],brillo:['#5e0030','#5a1a00','#4a2a10']},
 'ÓPALO':{...LAMINA,n:[4,9,15],a:[18,9,5],p:[5,11,8],q:7,b:[22,16],s:[1.45,.8],
  col:['#3a6e9a39','#7a4a9a3d','#4a9a8a48'],brillo:['#2a1f5e','#1f4a5e','#3a2a6c']},
 'SEDA':{...LAMINA,lazo:0,n:[2,5,11],a:[34,10,4],b:[6,18]},
 'TRENZA':{...LAMINA,lazo:0,n:[3,6,13],a:[30,14,5],p:[6,12,9],q:10,b:[4,26],col:['#084e7939','#317c8248','#730d563d']},
};
const FAMILIAS={escenas:['NÁCAR','MAREA','CORAL','ÓPALO'],ondas:['SEDA','TRENZA']};
const PESTANAS=['En curso','Biblioteca','Escenas','Ondas'],TECLA_PESTANA=['ahora','biblio','escenas','ondas'];
const MARCA='flip.sono.computadora';
const dos=n=>String(n).padStart(2,'0');
const minutos=s=>Math.floor(s/60)+':'+dos(Math.floor(s%60));
function dibujo(canvas,m){
 const root=canvas.parentElement,vida=new AbortController(),on=(n,ev,fn,o={})=>n.addEventListener(ev,fn,{...o,signal:vida.signal});
 let g,Z=1,seed=744,panel=null,geo=null,dens=2,transform=[1,0,0,1,0,0];
 const buffers=new Set();
 function cv(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;buffers.add(c);return c}
 function release(c){if(c){buffers.delete(c);c.width=c.height=0}}
 const rand=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296);
 // ── Ayudantes de dibujo de la lámina ──
 function scope(fn){g.save();fn();g.restore()}
 function turn(x,y,a,fn,k=1){scope(()=>{g.translate(x,y);g.rotate(a);g.scale(k,k);fn()})}
 function stops(q,c){c.forEach((v,i)=>Array.isArray(v)?q.addColorStop(...v):q.addColorStop(i/(c.length-1),v));return q}
 function grad(x,y,X,Y,...c){return stops(g.createLinearGradient(x,y,X,Y),c)}
 function V(y,h,...c){return grad(0,y,0,y+h,...c)}
 function H(x,w,...c){return grad(x,0,x+w,0,...c)}
 function R(x,y,r,...c){return stops(g.createRadialGradient(x,y,0,x,y,r),c)}
 function paint(p,f,s,w=1){if(f){g.fillStyle=f;g.fill(p)}if(s){g.lineWidth=w;g.strokeStyle=s;g.stroke(p)}return p}
 function box(x,y,w,h,r,f,s,l){let p=new Path2D();r=Math.max(0,Math.min(w/2,h/2,r));p.moveTo(x+r,y);p.arcTo(x+w,y,x+w,y+h,r);p.arcTo(x+w,y+h,x,y+h,r);p.arcTo(x,y+h,x,y,r);p.arcTo(x,y,x+w,y,r);p.closePath();return paint(p,f,s,l)}
 const P=(d,...a)=>paint(new Path2D(d),...a);
 function oval(x,y,r,h,f,s,w){let p=new Path2D();p.ellipse(x,y,r,h,0,0,tau);return paint(p,f,s,w)}
 const dot=(x,y,r,...a)=>oval(x,y,r,r,...a);
 function line(x,y,X,Y,c,w=1){let p=new Path2D();p.moveTo(x,y);p.lineTo(X,Y);paint(p,null,c,w)}
 const fuente=(s,b)=>(b>=700?700:400)+' '+s+'px '+LETRA;
 function txt(t,x,y,s,c='#282720',a='left',b=700,max=720){
  scope(()=>{
   g.font=fuente(s,b);g.textAlign=a;g.textBaseline='alphabetic';g.fillStyle=c;
   // El mismo renglón para acentos, cifras y descendentes. Ajuste al píxel del lienzo.
   const q=g.getTransform(),base=y+s*.34;
   const baseline=q.b===0&&q.d>0?(Math.round(q.d*base+q.f)-q.f)/q.d:base;
   g.fillText(String(t),x,baseline,max)
  })
 }
 const mid=(t,x,y,s,c,b,max)=>txt(t,x,y,s,c,'center',b,max);
 // Un título real puede ser largo: se corta con «…» al ancho que tiene (la lámina sólo comprimía).
 function corta(t,max,s,b){
  t=String(t||'');g.save();g.font=fuente(s,b);
  if(g.measureText(t).width>max){while(t.length>1&&g.measureText(t+'…').width>max)t=t.slice(0,-1);t=t.trimEnd()+'…'}
  g.restore();return t
 }
 function clip(p,fn){scope(()=>{g.clip(p);fn()})}
 function alpha(x,fn){scope(()=>{g.globalAlpha*=cap(x);fn()})}
 function shadow(fn,d=5,b=6,c='#211528ac'){scope(()=>{g.shadowOffsetY=d*Z;g.shadowOffsetX=d*.79*Z;g.shadowBlur=b*Z;g.shadowColor=c;fn()})}
 function relief(p,x,y,w,h,band=1){paint(p,null,grad(x,y,x+w*.52,y+h,'#fffbeee0',[.32,'#fff4cd75'],[.58,'#635b5233'],'#121226d9'),band)}
 function inset(x,y,w,h,r,z=7){
  let p=box(x,y,w,h,r);clip(p,()=>{
  box(x,y,w,h,0,V(y,z*2.2,'#100e20c7',[.3,'#1a112360'],'#14142500'))
  box(x,y,w,h,0,H(x,z*1.55,'#110d1b9a','#18142c00'))
  paint(p,null,grad(x,y,x+w*.4,y+h,'#100d19','#23253336','#ffeacc69'),1.6)
  })
 }
 function grit(x,y,w,h,n=30){
  let save=seed;seed=72351+Math.floor(x*53+y);
  for(let i=0;i<n;i++){let xx=x+w*rand(),yy=y+h*rand()**3;
  dot(xx,yy,.15+.42*rand(),i%4?'#fee4bb76':'#271e28a1');if(i%8===0)line(xx-1.3,yy+.4,xx,yy,'#ffdeb273',.32)}
  seed=save
 }
 function glass(x,y,w,h,r=4,strength=1){
  let p=box(x,y,w,h,r);clip(p,()=>{
  inset(x,y,w,h,r,Math.min(10,h*.075));
  alpha(strength,()=>{
  const drift=geo.noche?-.08:.032;
  let refl=grad(x,y,x+w*.88,y+h*.64,'#fffbec3a',[.16+drift,'#faf0de0c'],[.161+drift,'#ffe9c634'],[.26+drift,'#fffcdf0d'],[.261+drift,'#a090aa08'],[.277+drift,'#ebedf52b'],[.35+drift,'#ebedf500'],[.75,'#121c3115'],'#b4dbf538');
  paint(p,refl);
  // Rayas contenidas dentro de la imagen especular de la ventana.
  let save=seed;seed=14931;
  for(let i=0;i<26;i++){
  let u=(.18+drift+rand()*.094)*(.775*w*w+.41*h*h),sy=h*rand(),sx=(u-sy*h*.64)/(.88*w);
  line(x+sx,y+sy,x+sx+w*.026*rand(),y+sy-h*.051*rand(),i%3?'#fff6df6e':'#7f889d66',.3)}
  seed=save;grit(x+3,y+3,w-6,4,Math.ceil(w*.09))
  });
  line(x+7,y+1.4,x+w*.47,y+1.4,'#fff9',.76);
  line(x+1.4,y+6,x+1.4,y+h*.5,'#fff6',.75)
  })
  relief(p,x,y,w,h,1.2)
 }
 function icon(t,x,y,c,k=1){turn(x,y,0,()=>{
  let tri='M-6 -8L7 0L-6 8Z';
  if(t==='play')P(tri,c);else if(t==='pause'){for(let u of [-6,2])box(u,-7,4,14,.5,c)}
  else if(t==='stop')box(-6,-6,12,12,1,c);
  else{if(t==='prev')g.scale(-1,1);P('M-7 -7L4 0L-7 7Z M4 -7H7V7H4Z',c)}
 },k)}
 function digits(s,x,y,h,c,off='#ffffff13'){
  let u=h/20;turn(x,y,0,()=>{g.shadowBlur=Z*3.3;g.shadowColor=c;let n=0;for(let a of s){
  if(a===':'){for(let y of [6,14])dot(n+2,y,1.15,c);n+=6;continue}
  let set=['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg'][+a]||'';
  ;[[1,0,0],[11,1,1],[11,11,1],[1,20,0],[0,11,1],[0,1,1],[1,10,0]].forEach(([x,y,v],i)=>turn(x+n,y,v?pi/2:0,()=>P('M0 0L1 -1H8L9 0L8 1H1Z',set.includes('abcdefg'[i])?c:off)));n+=15}},u)}
 function part(x,y,k,fn){const old=Z;Z*=k;try{scope(()=>{g.translate(x,y);g.scale(k,k);fn()})}finally{Z=old}}
 // Las líneas de barrido en un solo trazo: no se tocan entre sí, así que es el mismo dibujo que línea por línea.
 function barrido(){const {L,T,right,bottom}=geo,p=new Path2D();for(let j=T+1;j<bottom;j+=2.2){p.moveTo(L,j);p.lineTo(right,j)}paint(p,null,'#000b2d16',.36)}

 // ── Medida y reparto (unidades de la lámina: 704 × 340 en horizontal, 410 × 546 si A/B < 1.23) ──
 function medir(){
  const rect=canvas.getBoundingClientRect(),css=getComputedStyle(canvas);
  const edge=n=>Math.max(0,parseFloat(css.getPropertyValue('--'+n))||0);
  const width=Math.max(1,rect.width),height=Math.max(1,rect.height);
  const left=edge('izq'),right=edge('der'),top=edge('arriba'),bottom=edge('abajo');
  const aw=Math.max(1,width-left-right),ah=Math.max(1,height-top-bottom),tall=aw/ah<1.23;
  const k=tall?Math.min(aw/410,ah/546):Math.min(aw/704,ah/340);
  return {width,height,left,top,right,bottom,aw,ah,tall,k,w:aw/k,h:ah/k,x:-left/k,y:-top/k,ew:width/k,eh:height/k};
 }
 function layout(){
  const p=panel,W=p.w,ht=p.h,tall=p.tall,u=44/p.k+.3;
  const L=p.x,T=p.y,ew=p.ew,eh=p.eh,right=L+ew,bottom=T+eh;
  // En vertical el transporte toma tres filas de teclas de 44 px (la lámina reservaba 116 unidades).
  const r=tall?Math.max(36.7,u):0,tH=tall?6+3*r:72,transport=ht-tH;
  const th=tall?46:(transport-80)/4,tabWidth=tall?(W-12)/4:cap(W*.147,104,136);
  const vx=tall?7:tabWidth+6,vy=tall?117:68;
  const lw=tall?W-14:cap(W*.278,196,292),lh=tall?cap((transport-120)*.435,147,246):transport-74;
  const lx=tall?7:W-lw-7,ly=tall?transport-6-lh:68;
  const vw=tall?lw:lx-vx-4,vh=tall?ly-vy-4:lh;
  const fila=Math.min((lh-34)/6,42);
  let tp,A={};
  const pestana=i=>tall?{x:6+tabWidth*i,y:67,w:tabWidth-3,h:44}:{x:5,y:67+i*th,w:tabWidth-3,h:th};
  TECLA_PESTANA.forEach((id,i)=>A[id]=pestana(i));
  let tope;   // donde terminan el visual y la lista para las teclas (encima empieza la de buscar)
  if(!tall){
   const ku=Math.max(u,40),rowH=Math.max(u,40),seekY=Math.min(transport+11-u/2,ht-rowH-u),rowY=seekY+u,rh=ht-rowY;
   tp={seek:[170,7,W-190],play:[45,31,28],bot:[[95,37],[135,37],[176,37]],time:[207,40],sel:[280,40],v0:435,vy:40,open:W-165,clock:[W-49,40],led:[W-14,40]};
   const cx=u<=40?[95,135,176]:[0,1,2].map(i=>73+(i+.5)*u);
   A.seek={x:166,y:seekY,w:W-182,h:u};
   A.play={x:17,y:rowY,w:56,h:rh};
   ['alto','prev','next'].forEach((id,i)=>A[id]={x:cx[i]-ku/2,y:rowY,w:ku,h:rh});
   const c0=cx[2]+ku/2;A.counter={x:c0,y:rowY,w:Math.max(u,270-c0),h:rh};
   const sw=Math.max(u,36);A.patronMenos={x:280,y:rowY,w:sw,h:rh};A.patronMas={x:395-sw,y:rowY,w:sw,h:rh};
   const vw0=tp.open-tp.v0-19;A.volume={x:tp.v0-31,y:rowY,w:vw0+37,h:rh};
   A.abrir={x:tp.open,y:rowY,w:72,h:rh};
   tope=seekY;
  }else{
   const ku=Math.max(r,40),y1=1.5*r,y2=2.5*r;
   tp={seek:[14,r/2-4,W-28],play:[45,y1,Math.min(28,r*.62)],bot:[0,1,2].map(i=>[73+(i+.5)*ku,y1]),time:[73+3*ku+8,y1+3],sel:[14,y2],v0:169,vy:y2,open:W-90,clock:[W-49,y1+3],led:[W-14,y1+3]};
   A.seek={x:10,y:transport,w:W-20,h:r};
   A.play={x:17,y:transport+r,w:56,h:r};
   ['alto','prev','next'].forEach((id,i)=>A[id]={x:73+i*ku,y:transport+r,w:ku,h:r});
   const c0=73+3*ku;A.counter={x:c0,y:transport+r,w:Math.max(r,300-c0),h:r};
   const sw=Math.max(r,40);A.patronMenos={x:14,y:transport+2*r,w:sw,h:r};A.patronMas={x:129-sw,y:transport+2*r,w:sw,h:r};
   A.volume={x:139,y:transport+2*r,w:tp.open-13-139,h:r};
   A.abrir={x:tp.open,y:transport+2*r,w:72,h:r};
   tope=transport-6;
  }
  A.visual={x:vx,y:vy,w:vw,h:Math.min(vy+vh,tope)-vy};
  A.lista={x:lx,y:ly+30,w:lw,h:Math.min(ly+lh,tope)-ly-30};
  // La Biblioteca dentro del visual: «Abrir selección», seis carpetas en dos columnas, «Editar…» y «Elegir archivos…».
  const gridTop=tall?Math.max(32,u+1):32,step=Math.min(38,(vh-gridTop-45)/3);
  A.abrirsel=tall?{x:vx,y:vy,w:vw,h:Math.max(u,31)}:{x:vx,y:vy+31-u,w:vw,h:u};
  const hk=Math.max(33,u);let ey=vy+vh-41+16.5-hk/2;ey=tall?Math.min(ey,vy+vh-hk):Math.min(ey,tope-hk);
  A.elegir={x:vx+vw-151,y:ey,w:134,h:hk};A.editar={x:vx+vw-265,y:ey,w:104,h:hk};
  A.carpetas={x:vx,y:vy+gridTop,w:vw,h:Math.min(vy+gridTop+3*step,ey)-vy-gridTop};
  A.archivos=A.elegir;
  // «Ver» de la barra de menús abre la apariencia: crece hacia el título (44 px) sin tocar las pestañas.
  // (abajo termina donde empieza la tecla de la primera pestaña, que crece a 44 px desde su centro; en horizontal,
  // a la derecha, donde empieza el visual: «Abrir selección» de la Biblioteca nace ahí)
  const p0=A.ahora,verFin=Math.min(64,p0.y+p0.h/2-Math.max(44/p.k,p0.h)/2);
  const verY=Math.max(T,verFin-u),verW=Math.max(u,48);A.ver={x:tall?77:Math.min(77,vx-verW),y:verY,w:verW,h:verFin-verY};
  A.todo={x:L,y:T,w:ew,h:eh};
  geo={W,ht,tall,u,L,T,ew,eh,right,bottom,transport,tH,th,tabWidth,vx,vy,vw,vh,lx,ly,lw,lh,fila,tp,A,gridTop,step,noche:false};
 }

 // ── Estado propio de la ventana (lo musical vive en el base) ──
 let guardado={};try{guardado=JSON.parse(localStorage.getItem(MARCA))||{}}catch(_){}
 const indice=(v,n,d)=>Number.isInteger(v)&&v>=0&&v<n?v:d;
 let familia=FAMILIAS[guardado.familia]?guardado.familia:'escenas';
 const patron={escenas:indice(guardado.escenas,4,0),ondas:indice(guardado.ondas,2,0)};
 let pest=[0,2,3].includes(guardado.pestana)?guardado.pestana:0;
 if(pest===2)familia='escenas';else if(pest===3)familia='ondas';
 let full=false,sel=0,desde=0,lugarSel=0,slots=Array(6).fill(null);
 let itemVisto=null,indiceVisto=-1,toque=null;
 // La apariencia: 'f' (fábrica, este dibujo), 'a' o 'b' (las pieles de sono-pieles.js).
 let apariencia=['a','b'].includes(guardado.apariencia)?guardado.apariencia:'f';
 const duraciones=new Map();
 function recordar(){try{localStorage.setItem(MARCA,JSON.stringify({familia,escenas:patron.escenas,ondas:patron.ondas,pestana:pest===1?0:pest,apariencia}))}catch(_){}}
 const propio=c=>!!c&&(c.aparato||'casetera')==='computadora';
 function leerEstante(){flipSonoEstante.de('computadora').lista().then(s=>{if(fin)return;slots=s;if(!lugarSel)lugarSel=(s.findIndex(Boolean)+1)||1;m.refrescar()},()=>{})}
 const enBiblio=v=>!v.dentro||pest===1;
 // Un soporte nuevo en la mano o en la máquina: su lugar queda resaltado y la Biblioteca lo conoce desde ya.
 function seguir(item,dentro,i){
  if(item===itemVisto)return;
  itemVisto=item;sel=dentro?i:0;desde=0;indiceVisto=dentro?i:-1;
  if(propio(item)){lugarSel=item.lugar;slots=slots.slice();slots[item.lugar-1]=item}
  if(item)leerEstante();
 }

 // ── Lo que muestra la ventana en este cuadro ──
 function modelo(s,v){
  const item=s.item||null,dentro=v.dentro,lista=item?item.pistas:[],noche=!!s.noche&&dentro&&!full;
  seguir(item,dentro,s.indice);
  if(dentro&&s.indice!==indiceVisto){indiceVisto=s.indice;sel=s.indice}
  if(dentro&&s.duracion>0&&lista[s.indice])duraciones.set(lista[s.indice].id,s.duracion);
  sel=cap(sel,0,Math.max(0,lista.length-1));
  if(sel<desde)desde=sel;else if(sel>desde+5)desde=sel-5;
  desde=cap(desde,0,Math.max(0,lista.length-6));
  const biblio=enBiblio(v),actual=dentro?s.indice:-1;
  const filas=lista.slice(desde,desde+6).map((p,j)=>({n:desde+j,titulo:p.titulo,dur:duraciones.get(p.id)}));
  const ahora=new Date(),reloj=dos(ahora.getHours())+':'+dos(ahora.getMinutes());
  // La barra avanza con el segundo (como el contador): la ventana se repinta una vez por segundo, no por cuadro.
  const tiempo=dentro?(s.avance!=null?s.tiempo:Math.floor(s.tiempo)):0,dur=dentro?s.duracion:0;
  const nombres=FAMILIAS[familia];
  return {noche,full,dentro,enMano:v.enMano,item,biblio,pest:biblio?1:pest,filas,total:lista.length,sel,desde,actual,
   titulo:item?item.titulo:'',pista:dentro&&lista[actual]?lista[actual].titulo:'',
   marcha:['marcha','espera'].includes(s.estado),display:dentro?s.display:'00:00',frac:dur?cap(tiempo/dur):0,
   volumen:s.volumen,reloj,nombre:nombres[patron[familia]],ondas:familia==='ondas',hora:s.display,
   slots:slots.map(c=>c&&{titulo:c.titulo,n:c.pistas.length,temporal:!!c.temporal}),lugarSel,lleno:!!slots[lugarSel-1]};
 }
 const firmaDe=vm=>JSON.stringify(vm.noche?[1,vm.hora,vm.titulo]:vm.full?[2]:[0,vm.biblio,vm.pest,vm.filas,vm.total,vm.sel,vm.desde,vm.actual,vm.titulo,vm.pista,vm.marcha,vm.display,Math.round(vm.frac*2000),Math.round(vm.volumen*400),vm.reloj,vm.nombre,vm.ondas,vm.slots,vm.lugarSel]);

 // ── La ventana ──
 function ventana(vm){
  const {W,ht,tall,L,T,ew,eh,right,bottom,transport,th,tabWidth,vx,vy,vw,vh,lx,ly,lw,lh,fila,tp}=geo;
  if(vm.noche){box(L-1,T-1,ew+2,eh+2,0,R(W/2,ht/2,Math.max(ew,eh)*.68,'#182d56','#040722','#020514'));return}
  const rail=V(34,30,'#fff','#d6e1ee','#b0c3e0');
  box(L-2,T-2,ew+4,eh+4,0,V(0,ht,'#2671de','#0a316a','#123473','#355797'));
  box(L-1,T-1,ew+2,36-T,0,V(0,36,'#b6edff',[.1,'#639eee'],[.53,'#1c5dce'],[.55,'#0f49bb'],'#326fd2'));
  // El gato de la carcasa pasó a ser la insignia de la sesión.
  turn(21,17,.073,gato,.69);
  txt('Reproductor de música',40,17,14,'#fff','left',700,W-181);
  for(let i=0;i<3;i++){let x=W-127+i*42;box(x,5,37,24,5,V(5,24,'#fff',i===2?'#f4805a':'#72afff',i===2?'#b03116':'#1559cf'),'#e1f2ff',1)
   if(!i)line(x+13,22,x+24,22,'white',2.4);if(i===1)box(x+13,11,11,10,0,null,'white',1.6);if(i===2)for(let s of [-1,1])line(x+18+s*5,11,x+18-s*5,22,'white',2)}
  box(L-1,34,ew+2,30,0,rail,'#103784',1);
  ;['Archivo','Ver','Reproducir','Herramientas','Ayuda'].forEach((t,i)=>txt(t,[18,89,135,225,334][i],49,12,'#0d1f46','left',400));
  if(W>563&&vm.titulo)txt(corta(vm.pista?vm.pista+'   /   '+vm.titulo:vm.titulo,W-420,12,700),W-16,49,12,'#0b3889','right',700);
  box(L,64,ew,transport-64,0,H(L,ew,'#345b96','#092855','#0b1d42','#27457a'));
  PESTANAS.forEach((t,i)=>{
   const active=i===vm.pest;
   let x=tall?6+tabWidth*i:5,y=tall?67:67+i*th,w=tabWidth-3,h=th-2;
   box(x,y,w,h,5,V(y,h,...(active?['#e9faff','#9fcaf9','#6094da']:['#87a8df','#3869af','#234582'])),'#133777',.8);
   box(x+1.5,y+1.5,w-3,h*.45,4,V(y,h*.46,'#fff6','#fff0'));
   let c=active?'#12285a':'#fff',cx=x+w/2,cy=y+h/2;
   mid(t,cx,cy+10,12,c,active?700:400,w-8);
   for(let j=0;j<7;j++){let a=5+5*sin(j*2+i)+2;box(cx-15+j*4.6,cy-2-a,3,a,.5,active?'#194697':'#bce5ff');box(cx-15+j*4.6,cy-1,3,1,.4,c)}
  });
  // El hueco del visual: lo cubre la capa del visual (o la Biblioteca). ONDAS termina 15 antes del transporte.
  box(vx,vy,vw,vh-(vm.ondas&&!tall?9:0),0,'#010414');
  box(lx,ly,lw,lh,1,'#0d1c36','#719bcb',1);
  box(lx+1,ly+1,lw-2,28,0,V(ly+1,28,'#5889c3','#20396d'));
  txt('Lista en curso',lx+11,ly+15,12,'#fff');txt(dos(vm.total),lx+lw-12,ly+15,12,'#bad8fc','right');
  vm.filas.forEach((f,j)=>{
   const yy=ly+31+j*fila,y=yy+fila/2,c=f.n===vm.sel;
   if(c)box(lx+3,yy,lw-17,fila,1,V(yy,fila,'#438fdf','#145cbb'));
   txt(dos(f.n+1),lx+9,y,11,'#92cef7','left',400);
   txt(corta(f.titulo,lw-87,12,c?700:400),lx+32,y,12,c?'#fff':f.n===vm.actual?'#eef6ff':'#cfe4fb','left',c?700:400,lw-87);
   if(f.dur)txt(minutos(f.dur),lx+lw-20,y,11,'#c1deff','right',400);
  });
  const barra=(lh-34)*Math.min(1,6/Math.max(6,vm.total)),corre=(lh-34)*(vm.total>6?vm.desde/vm.total:0);
  box(lx+lw-12,ly+30,9,lh-33,2,'#4d6085');box(lx+lw-11,ly+31+corre,7,barra,2,V(ly+31+corre,65,'#f5fbff','#819dc3'));
  if(vm.biblio)biblioteca(vm);
  transporte(vm);
  barrido();
  glass(L-4,T-4,ew+8,eh+8,0,.24);
 }
 // La insignia de fábrica (también la del selector de apariencia).
 function gato(){
  let p=new Path2D('M-16 6L-15 -12L-6 -6Q0 -9 6 -6L15 -14L16 5Q15 13 1 13Q-15 13 -16 6Z');
  shadow(()=>paint(p,'#f4ba44','#fff0c8',2.2),1.3,1.5);
  for(let j of [-6,6])oval(j,1,1.35,3,'#1b2130');
  P('M-2 4L0 6L2 4Z','#3f332c');P('M8 -8L15 -12L15 -5Z','#e77957')
 }
 function carpeta(x,y,vacia){
  if(vacia){box(x,y-6,14,8,1,'#b7bfcc');box(x,y-4,22,13,2,V(y-4,13,'#f4f6fa','#c9d0db'),'#a5afbf');return}
  box(x,y-6,14,8,1,'#ad7824');box(x,y-4,22,13,2,V(y-4,13,'#fff6af','#e5a53e'),'#be9431');
 }
 function biblioteca(vm){
  const {vx,vy,vw,vh,gridTop,step}=geo;
  part(vx,vy,1,()=>{
   box(0,0,vw,vh,1,'#f4f5f7');box(1,1,vw-2,30,0,V(1,30,'#5986d8','#2650a0'));txt('Abrir selección',11,16,13,'white');
   const colW=(vw-16)/2;
   vm.slots.forEach((c,i)=>{
    const x=8+(i/3|0)*colW,y=gridTop+(i%3+.5)*step,elegida=i+1===vm.lugarSel;
    if(elegida)box(x,y-step/2+1,colW-(i<3?4:0),step-2,3,'#d3e7ff','#8eb3e5',.7);
    carpeta(x+10,y,!c);
    if(c){
     const cuenta=c.n+(c.n===1?' pista':' pistas')+(c.temporal?' · esta sesión':'');
     txt(cuenta,x+colW-12,y+1,11,'#5b6d90','right',400);
     g.save();g.font=fuente(11,400);const ancho=g.measureText(cuenta).width;g.restore();
     txt(corta(c.titulo,colW-62-ancho,12,elegida?700:400),x+42,y+1,12,'#18294f','left',elegida?700:400);
    }else txt(dos(i+1)+'  ·  vacía',x+42,y+1,12,'#8591a8','left',400);
   });
   const boton=(x,t)=>{box(x,vh-41,t==='Editar…'?104:134,33,4,V(vh-41,33,'#fff','#c6daf3','#94aecd'),'#235897');mid(t,x+(t==='Editar…'?52:67),vh-25,12,'#15346a',400,118)};
   if(vm.slots[vm.lugarSel-1])boton(vw-265,'Editar…');
   boton(vw-151,'Elegir archivos…');
   // El puntero de la época sobre la acción de importar, como en la lámina.
   part(vw-143,vh-36,1,()=>shadow(()=>P('M0 0L3 21L8 16L12 24L16 22L12 14L20 14Z','#fff','#132039',1.5),1.6,2));
  });
 }
 function transporte(vm){
  const {W,L,right,bottom,transport,ht,tall,tp}=geo;
  part(0,transport,1,()=>{
   const bh=ht-transport,base=bottom-transport+2;
   P('M'+(L-2)+' -6H6Q79 -10 132 -2Q151 2 205 0H'+(right+2)+'V'+base+'H'+(L-2)+'Z',V(-8,bh+10,'#f7fdff','#b7cee9','#819fd1','#5279b2','#d1e5ff'),'#f3fdff',1.2);
   const [sx,sy,seekW]=tp.seek;
   box(sx,sy,seekW,8,4,'#345987','#d2eaff',1);if(vm.frac>0)box(sx+1,sy+1,seekW*vm.frac,5,2,'#62edc3');
   box(sx-9+seekW*vm.frac,sy-3,18,14,4,V(sy-3,14,'#fff','#7cb5e3','#1e4795'),'#1d3c7a');
   function bubble(x,y,r,t){
    shadow(()=>dot(x,y,r+2,V(y-r,r*2,'#e9faff','#4065a3')),1,2);
    dot(x,y,r,R(x-3,y+6,r*1.2,'#48d9ff','#136ada','#002573'),'#0f3774',1);
    oval(x,y-r*.39,r*.83,r*.47,V(y-r,r,'#fffffff5','#fff1'));
    icon(t,x,y,'#fcffff',r/21)
   }
   const [px,py,pr]=tp.play;bubble(px,py,pr,vm.marcha?'pause':'play');
   ['stop','prev','next'].forEach((t,i)=>bubble(tp.bot[i][0],tp.bot[i][1],16,t));
   txt(vm.display,tp.time[0],tp.time[1],15,'#102754','left',700,61);
   const [cx,ly]=tp.sel,button=V(ly-15,30,'#fff','#d6e1ee','#9bb5dc');
   box(cx,ly-15,115,29,6,button,'#39578a');mid(vm.nombre,cx+58,ly,12,'#163f77',700,70);
   part(cx,ly,1,()=>P('M18 -4L14 0L18 4M98 -4L102 0L98 4',null,'#163f77',1.6));
   const v0=tp.v0,openX=tp.open,vw=openX-v0-19;
   txt('Vol.',v0-29,ly,11,'#172f60','left',400);
   box(v0,ly-4,vw,7,3,'#334e79','#dbecff');box(v0+vw*vm.volumen-6,ly-9,12,17,3,V(ly-9,17,'#fff','#7aa7ef','#254887'),'#244488');
   box(openX,ly-14,72,28,4,button,'#37578f');mid('Abrir…',openX+36,ly,12,'#112e66',400);
   mid(vm.reloj,tp.clock[0],tp.clock[1],14,'#132e5b');
   shadow(()=>dot(tp.led[0],tp.led[1],2.4,'#63ffa6'),0,5,'#93ffb4');
  });
 }
 // El reloj de la noche: hora grande, SONO y el título de la carpeta, sobre el visual atenuado.
 function noche(vm){
  const {W,ht,L,T,ew,eh}=geo,d=Math.min(W/430,ht/310);
  part(W/2-352*d,ht/2-165*d,d,()=>{
   digits(vm.hora,223,124,82,'#83c5ff','#142445');
   mid('SONO',352,94,17,'#95bee1',700);
   mid(corta(String(vm.titulo).toUpperCase(),330,12,400),352,243,12,'#b5d3ff',400)
  });
  glass(L-4,T-4,ew+8,eh+8,0,.18)
 }

 // ── Las tres capas ──
 const vis=document.createElement('canvas'),vidrio=document.createElement('canvas');
 buffers.add(vis);buffers.add(vidrio);
 for(const c of [vis,vidrio]){c.className='sonoCapa';c.setAttribute('aria-hidden','true');c.style.cssText='position:absolute;left:0;top:0;pointer-events:none;display:none'}
 canvas.after(vis,vidrio);
 let firma='',firmaVidrio='',firmaVisual='',firmaTeclas='',cuadros=0,horneados=0,visuales=0,ready=false,fin=false,suspendido=false,msVentana=0,msMax=0;
 // Un rectángulo del dibujo en píxeles CSS enteros: Chrome compone una capa en media posición CSS (71,5 px) medio
 // píxel corrida; en enteros cae donde dice. Su contenido se dibuja con el mismo mapa que la ventana.
 function aPantalla(x,y,w,h){
  const k=panel.k,X0=Math.round(panel.left+x*k),Y0=Math.round(panel.top+y*k);
  const X1=Math.round(panel.left+(x+w)*k),Y1=Math.round(panel.top+(y+h)*k);
  return {x:X0,y:Y0,w:Math.max(1,X1-X0),h:Math.max(1,Y1-Y0)};
 }
 function colocarCapa(c,r){Object.assign(c.style,{left:r.x+'px',top:r.y+'px',width:r.w+'px',height:r.h+'px',display:'block'})}
 function rectVisual(vm){
  const {L,T,ew,eh,vx,vy,vw,vh,tall}=geo;
  if(vm.full||vm.noche)return {x:L,y:T,w:ew,h:eh};
  if(vm.biblio)return null;
  return {x:vx,y:vy,w:vw,h:vh-(vm.ondas&&!tall?9:0)};
 }
 function hornearVentana(vm){
  const w=Math.round(panel.width*dens),h=Math.round(panel.height*dens);
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
  g=canvas.getContext('2d');g.setTransform(...transform);Z=transform[0];seed=744;geo.noche=vm.noche;
  const t0=performance.now();
  if(!vm.full)ventana(vm);
  msVentana=performance.now()-t0;msMax=Math.max(msMax,msVentana);
  cuadros++;
 }
 function hornearVidrio(vm,r){
  if(vm.full||!r){vidrio.style.display='none';return}
  const q=dens;   // píxeles de la capa por píxel CSS: los del lienzo
  const css=vm.noche?{x:0,y:0,w:panel.width,h:panel.height}:aPantalla(r.x,r.y,r.w,r.h);
  const w=Math.max(1,Math.round(css.w*q)),h=Math.max(1,Math.round(css.h*q));
  if(vidrio.width!==w||vidrio.height!==h){vidrio.width=w;vidrio.height=h}else vidrio.getContext('2d').clearRect(0,0,w,h);
  colocarCapa(vidrio,css);
  g=vidrio.getContext('2d');
  const sx=w/css.w,sy=h/css.h;
  g.setTransform(panel.k*sx,0,0,panel.k*sy,(panel.left-css.x)*sx,(panel.top-css.y)*sy);Z=panel.k*sx;seed=744;
  geo.noche=vm.noche;
  if(vm.noche)noche(vm);
  else clip(box(r.x,r.y,r.w,r.h,0),()=>{barrido();glass(geo.L-4,geo.T-4,geo.ew+8,geo.eh+8,0,.24)});
 }

 // ── El visual: las cintas de la lámina, movidas por la música del transporte ──
 // Lo que no se mueve (fondo, 920 estrellas, tres brillos) se hornea una vez por tamaño; por cuadro sólo las 108
 // hebras, con los senos de cada armónico ya tabulados (sin trigonometría por punto). Con todas las bandas en cero
 // y el pulso en cero la fórmula es la de la lámina; la música suma amplitud por banda, trenzado, deriva y brillo.
 let vctx=null,fondo=null,brillo=null,claveFondo='',dv=1,freq=new Uint8Array(1024),time=new Uint8Array(2048).fill(128),tPrevio=0;
 const par={beat:0,fase:0,g:0,m:0,a:0};
 const tablas=new Map();
 function tabla(n){
  let t=tablas.get(n);if(t)return t;
  const S=new Float64Array(401),C=new Float64Array(401);
  for(let i=0;i<=400;i++){const u=i*tau/400;S[i]=Math.sin(n*u);C[i]=Math.cos(n*u)}
  tablas.set(n,t={S,C});return t;
 }
 const medio=tabla(.5).S;
 // Oído: nivel (el de la lámina: RMS × 4,5 con ataque rápido), graves 30–160 Hz, medios 200–1800, agudos 2–8 kHz.
 function oir(an,dt){
  let e=0;for(let i=0;i<time.length;i++){const v=(time[i]-128)/128;e+=v*v}
  const rms=Math.sqrt(e/time.length),v=cap(rms*4.5),hz=an.context.sampleRate/an.fftSize;
  const banda=(f0,f1)=>{const a=Math.max(1,Math.floor(f0/hz)),b=Math.min(freq.length-1,Math.ceil(f1/hz));let s=0;for(let i=a;i<=b;i++)s+=freq[i];return s/Math.max(1,b-a+1)/255};
  const suave=(x,y,sube,baja)=>x+(y-x)*(1-Math.exp(-dt/(y>x?sube:baja)));
  par.beat=rms<.00005?0:suave(par.beat,v,.03,.09);
  par.g=suave(par.g,cap((banda(30,160)-.25)/.5),.05,.25);
  par.m=suave(par.m,cap((banda(200,1800)-.2)/.5),.05,.25);
  par.a=suave(par.a,cap((banda(2000,8000)-.1)/.45),.04,.2);
  // La deriva avanza con la música: en silencio casi quieta, con la canción como en la lámina (0,72 rad/s).
  par.fase+=dt*.72*(.12+1.15*par.beat);
 }
 function hornearFondo(c,vx0,vy0,w,h,sv,ox,oy,forma){
  const clave=[c.width,c.height,vx0,vy0,w,h,sv,ox,oy,forma.brillo.join()].join('|');
  if(clave===claveFondo)return;
  claveFondo=clave;release(fondo);release(brillo);
  // Los brillos son degradados lisos: a un cuarto de resolución, estirados al pintarlos.
  fondo=cv(c.width,c.height);brillo=cv(Math.ceil(c.width/4),Math.ceil(c.height/4));
  const old=g,z=Z;
  try{
   g=fondo.getContext('2d');g.setTransform(sv*panel.k,0,0,sv*panel.k,ox,oy);Z=sv*panel.k;seed=744;
   box(vx0,vy0,w,h,0,'#010414');
   turn(vx0+w*.52,vy0+h*.47,-.18,()=>{const sc=Math.min(w/340,h/198);g.scale(sc,sc);g.globalCompositeOperation='lighter';
    for(let i=0;i<920;i++)dot((rand()-.5)*1.45*w/sc,(rand()-.5)*1.65*h/sc,rand()*.9,rand()>.5?'#80aaff68':'#c68add57')});
   g=brillo.getContext('2d');g.setTransform(sv*panel.k/4,0,0,sv*panel.k/4,ox/4,oy/4);
   turn(vx0+w*.52,vy0+h*.47,-.18,()=>{const sc=Math.min(w/340,h/198);g.scale(sc,sc);g.globalCompositeOperation='lighter';
    for(let j=0;j<3;j++){const a=j*2*pi/3;dot(51*cos(a),33*sin(a),93,R(51*cos(a),33*sin(a),93,forma.brillo[j],'#02000000'))}});
  }finally{g=old;Z=z}
 }
 // Las 108 hebras: la fórmula de la lámina con sus constantes por variante y la música como factores.
 function hebras(ctx,forma,P){
  const [n1,n2,n3]=forma.n,T1=tabla(n1),T2=tabla(n2),T3=tabla(n3),U=tabla(1),U2=tabla(2);
  const fa=[1+.4*P.g,1+.4*P.m,1+.5*P.a],fb=1+.3*P.m,fs=1+.15*P.a;
  const a1=forma.a[0]*fa[0],a2=forma.a[1]*fa[1],a3=forma.a[2]*fa[2],b1=forma.b[0]*fb,b2=forma.b[1]*fb;
  const [p1,p2,p3]=forma.p.map(v=>v*fs),q=forma.q*fs,[sx,sy]=forma.s,r0=forma.r0+8*P.beat,lazo=forma.lazo;
  let color='',ancho=0;
  for(let j=0;j<108;j++){
   const t=j/108,cA=cos(p1*t+P.fase),sA=sin(p1*t+P.fase),cB=cos(p2*t),sB=sin(p2*t),cC=cos(p3*t),sC=sin(p3*t),cQ=cos(q*t),sQ=sin(q*t);
   const c=j<40?forma.col[0]:j<74?forma.col[1]:forma.col[2],w=j%8?.55:1.4;
   if(c!==color){ctx.strokeStyle=color=c}if(w!==ancho){ctx.lineWidth=ancho=w}
   ctx.beginPath();
   for(let i=0;i<=400;i++){
    const ola=a1*(T1.S[i]*cA+T1.C[i]*sA)+a2*(T2.S[i]*cB-T2.C[i]*sB)+a3*(T3.C[i]*cC-T3.S[i]*sC);
    const dx=b1*(sQ*U.C[i]+cQ*U.S[i]),dy=b2*(cQ*U2.C[i]-sQ*U2.S[i]);
    let x,y;
    if(lazo){const r=r0+ola;x=r*U.C[i]*sx+dx;y=r*U.S[i]*sy+dy}
    else{x=(i/200-1)*165+dx;y=(.25+.75*medio[i])*(1+.35*P.beat)*ola+dy}
    if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);
   }
   ctx.stroke();
  }
 }
 let msVisual=0,msVisualMax=0;
 // Lo que suena, una lectura del analizador por cuadro (el visual de fábrica y los niveles de las pieles).
 function escuchar(anima){
  const an=anima?m.analizador():null,now=performance.now(),dt=anima&&tPrevio?Math.min(.1,(now-tPrevio)/1000):0;tPrevio=anima?now:0;
  if(an){
   if(freq.length!==an.frequencyBinCount)freq=new Uint8Array(an.frequencyBinCount);
   if(time.length!==an.fftSize)time=new Uint8Array(an.fftSize);
   an.getByteFrequencyData(freq);an.getByteTimeDomainData(time);
   oir(an,dt);
  }
 }
 function visual(vm,r,anima){
  const t0=performance.now(),css=aPantalla(r.x,r.y,r.w,r.h);
  // Densidad del visual: la de la ventana, con tope de 1,6 Mpx (a 741 × 395 es la de la lámina).
  dv=Math.min(dens,Math.sqrt(1.6e6/Math.max(1,css.w*css.h)));
  const W0=Math.max(1,Math.round(css.w*dv)),H0=Math.max(1,Math.round(css.h*dv));
  if(vis.width!==W0||vis.height!==H0){vis.width=W0;vis.height=H0;vctx=null}
  vctx=vctx||vis.getContext('2d');
  colocarCapa(vis,css);vis.style.opacity=vm.noche?'.34':'1';
  escuchar(anima);
  // De noche, o sin soporte, la forma en reposo de la lámina (pulso y bandas en cero) con la deriva donde quedó.
  if(vm.noche||!vm.dentro){par.beat=par.g=par.m=par.a=0}
  // (prueba: window.__flipSonoFase = {fase, beat} fija la fase de la lámina para comparar cuadro a cuadro)
  const fija=window.__flipSonoFase,P=fija?{beat:vm.noche?0:+fija.beat||0,fase:+fija.fase||0,g:0,m:0,a:0}:par;
  const forma=CINTAS[FAMILIAS[familia][patron[familia]]]||LAMINA;
  // Unidades del dibujo → píxeles de la capa, como el lienzo de la ventana.
  const sv=W0/css.w,ox=(panel.left-css.x)*sv,oy=(panel.top-css.y)*sv;
  hornearFondo(vis,r.x,r.y,r.w,r.h,sv,ox,oy,forma);
  vctx.setTransform(1,0,0,1,0,0);vctx.globalCompositeOperation='copy';vctx.globalAlpha=1;vctx.drawImage(fondo,0,0);
  vctx.globalCompositeOperation='lighter';vctx.drawImage(brillo,0,0,brillo.width*4,brillo.height*4);
  // Los graves encienden el núcleo por encima de la lámina.
  if(P.g>.01){vctx.globalAlpha=.6*P.g;vctx.drawImage(brillo,0,0,brillo.width*4,brillo.height*4);vctx.globalAlpha=1}
  vctx.setTransform(sv*panel.k,0,0,sv*panel.k,ox,oy);
  vctx.translate(r.x+r.w*.52,r.y+r.h*.47);vctx.rotate(-.18);const sc=Math.min(r.w/340,r.h/198);vctx.scale(sc,sc);
  hebras(vctx,forma,P);
  vctx.globalCompositeOperation='source-over';
  // De noche es un cuadro quieto: lo horneado se suelta (vuelve a hornearse al despertar).
  if(vm.noche){release(fondo);release(brillo);fondo=brillo=null;claveFondo=''}
  const ms=performance.now()-t0;msVisual+=(ms-msVisual)*.1;if(anima)msVisualMax=Math.max(msVisualMax,ms);
  visuales++;
 }

 // ── Teclas: geometría por tamaño, visibilidad por estado ──
 function visibles(vm){
  if(vm.full||vm.noche)return ['visual'];
  const k=['ver',...TECLA_PESTANA,'lista','seek','play','alto','prev','next','counter','patronMenos','patronMas','volume','abrir'];
  if(vm.biblio){k.push('abrirsel','carpetas');if(vm.dentro||vm.enMano)k.push('elegir');if(vm.lleno)k.push('editar')}
  else k.push('visual');
  return k;
 }
 function colocarTeclas(vm){
  if(selectorAbierto){ponerSelector();return}
  const vis=visibles(vm),A=geo?.A,areas={archivos:A?.archivos};
  for(const [id,b] of Object.entries(m.teclas)){const h=!vis.includes(id);if(b.hidden!==h)b.hidden=h}
  // A pantalla completa la tecla que vuelve cubre todo: su marco de foco no se dibuja sobre el borde del visual.
  m.teclas.visual.style.outline=vm.full||vm.noche?'none':'';
  if(!geo)return;
  for(const id of vis)areas[id]=vm.full||vm.noche?A.todo:A[id];
  const f=JSON.stringify([vis,panel.width,panel.height,panel.k,panel.left,panel.top,vm.ondas]);
  if(f===firmaTeclas)return;
  firmaTeclas=f;
  m.colocar(areas,{left:panel.left,top:panel.top,k:panel.k});
  root.style.setProperty('--sono-archivos-w',Math.max(44,A.archivos.w*panel.k)+'px');
  root.style.setProperty('--sono-archivos-h',Math.max(44,A.archivos.h*panel.k)+'px');
 }
 // Del puntero a unidades del dibujo.
 function unidades(x,y){const r=canvas.getBoundingClientRect();return [(x-r.left-panel.left)/panel.k,(y-r.top-panel.top)/panel.k]}

 let vmPrevio=null,minuto=0,sPrevio=null;
 function pintar(s){
  if(!geo||fin||suspendido)return false;
  const v=m.vista();sPrevio=s;
  anotar(s,v);
  if(apariencia!=='f'){
   if(!pieles){
    // La piel elegida aún no llega: nada a medias (ni la fábrica un instante); si no carga, la fábrica.
    for(const c of [vis,vidrio])c.style.display='none';
    cargarPieles().then(()=>{if(!fin){firmaPiel='';m.refrescar()}},()=>{if(!fin){apariencia='f';firma=firmaTeclas='';m.refrescar()}});
    return false;
   }
   const anima=s.estado==='marcha',t0=performance.now();
   pintarPiel(s,v,anima);
   if(anima){const ms=performance.now()-t0;msCuadroSuma+=ms;msCuadroMax=Math.max(msCuadroMax,ms);cuadrosSonando++}
   if(selectorAbierto)pintarSelector();
   if(!anima)tPrevio=0;
   clearTimeout(minuto);
   if(!anima&&!['noche','ampliado'].includes(SPiel.estado)){const d=new Date();minuto=setTimeout(()=>m.pedir(),60050-d.getSeconds()*1000-d.getMilliseconds())}
   ready=true;
   return false;
  }
  const vm=modelo(s,v);vmPrevio=vm;nocheVista=vm.noche;
  const f=firmaDe(vm);
  if(f!==firma){firma=f;hornearVentana(vm)}
  const r=rectVisual(vm);
  const fv=JSON.stringify([vm.noche,vm.full,vm.biblio,vm.ondas,r&&[r.x,r.y,r.w,r.h],vm.hora,vm.titulo,panel.width,panel.height]);
  if(fv!==firmaVidrio){firmaVidrio=fv;hornearVidrio(vm,r)}
  colocarTeclas(vm);
  const anima=s.estado==='marcha';
  if(!r)vis.style.display='none';
  else{
   // En pausa el visual se queda como estaba; se vuelve a pintar sólo si cambia forma, hueco, noche o soporte.
   const fvis=JSON.stringify([familia,patron[familia],r.x,r.y,r.w,r.h,vm.noche,vm.dentro,!!window.__flipSonoFase,panel.width,panel.height]);
   if(anima||fvis!==firmaVisual){firmaVisual=fvis;visual(vm,r,anima)}
  }
  if(!anima)tPrevio=0;
  // El reloj del transporte cambia con el minuto aunque nada suene.
  clearTimeout(minuto);
  if(!anima&&!vm.noche&&!vm.full){const d=new Date();minuto=setTimeout(()=>m.pedir(),60050-d.getSeconds()*1000-d.getMilliseconds())}
  if(selectorAbierto)pintarSelector();
  ready=true;
  return false;
 }
 // ── Apariencias. Una piel (sono-pieles.js) cambia ventana, composición, iconos, rótulos y visual; la máquina es la
 // misma: el mismo estante, transporte, teclas (o menos) y datos. Se pide el archivo al abrir el selector, o al montar
 // si la piel ya estaba elegida: quien se queda en fábrica no lo carga. ──
 let pieles=null,pidePieles=null;
 function cargarPieles(){
  if(pieles||(pieles=window.flipSonoPieles||null))return Promise.resolve(pieles);
  return pidePieles||(pidePieles=new Promise((resolve,reject)=>{
   let s=document.querySelector('script[data-sono-pieles]');
   if(!s){s=document.createElement('script');s.src='./sono-pieles.js';s.async=false;s.dataset.sonoPieles='';document.head.append(s)}
   s.addEventListener('load',()=>{pidePieles=null;(pieles=window.flipSonoPieles||null)?resolve(pieles):reject(Error('NO CARGÓ sono-pieles.js'))},{once:true});
   s.addEventListener('error',()=>{pidePieles=null;s.remove();reject(Error('NO CARGÓ sono-pieles.js'))},{once:true});
  }));
 }
 if(apariencia!=='f')cargarPieles().catch(()=>{});
 const NOMBRE_DE={casetera:'Casetera',estereo:'Estéreo',computadora:'Computadora',tocadiscos:'Tocadiscos',muesca:'Muesca'};
 const CERO={nivel:0,graves:0,medios:0,agudos:0};
 const MIME={'audio/mpeg':'MP3','audio/mp4':'M4A','audio/wav':'WAV','audio/flac':'FLAC','audio/ogg':'OGG'};
 // Ordenar la vista por encabezado (piel A): Nº, nombre, tipo, tamaño, duración, kbps. Nº es el orden guardado; sin
 // dato, al final. Sólo la vista: la carpeta y lo que suena no cambian de orden.
 const CLAVES=[null,p=>String(p.titulo).toLocaleLowerCase('es'),p=>MIME[p.tipo]||p.tipo||null,p=>p.bytes,p=>p.duracion,
  p=>p.duracion>0&&p.bytes>0?p.bytes/p.duracion:null];
 let banco=false,orden={col:0,dir:1},desdePiel=null,indicePiel=-1,itemPiel=null,ultimosNiveles=null;
 let entradaE=null,entradaVista=false,nocheVista=false;
 const conDuracion=p=>({titulo:p.titulo,duracion:p.duracion>0?p.duracion:duraciones.get(p.id)||null,bytes:p.bytes,tipo:p.tipo});
 function ordenVista(ps){
  const idx=ps.map((_,i)=>i),k=CLAVES[orden.col];
  if(!k)return idx;
  const val=i=>{const x=k(ps[i]);return x==null||x!==x||x===''?null:x};
  return idx.sort((a,b)=>{
   const x=val(a),y=val(b);
   if(x==null||y==null)return x==null&&y==null?a-b:x==null?1:-1;
   const c=typeof x==='string'?x.localeCompare(y,'es'):x-y;
   return c?c*orden.dir:a-b;
  });
 }
 // La duración que el reproductor ya conoce: para la lista y, si la pista guardada no la tiene, para el estante.
 const anotadas=new Set();
 function anotar(s,v){
  const item=s.item;
  if(!v.dentro||!item||!(s.duracion>0)||!['lista','marcha','espera','pausa','fin'].includes(s.estado))return;
  const p=item.pistas[s.indice];if(!p)return;
  duraciones.set(p.id,s.duracion);
  if(p.duracion>0||item.temporal||anotadas.has(p.id))return;
  anotadas.add(p.id);
  try{flipSonoEstante.de(item.aparato||'casetera').anotarDuracion(item.lugar,p.id,s.duracion).catch(()=>{})}catch(_){}
 }
 // El objeto s de la piel con lo que la máquina tiene de verdad (contrato en sono-pieles.js).
 function estadoPiel(s,v){
  const item=v.item,dentro=v.dentro;
  if(item!==itemPiel){itemPiel=item;orden={col:0,dir:1};desdePiel=null}
  if(dentro&&s.indice!==indicePiel){indicePiel=s.indice;desdePiel=null}
  const ps=dentro&&item?item.pistas.map(conDuracion):[],idx=ordenVista(ps);
  const suena=['marcha','espera'].includes(s.estado),noche=!!s.noche&&dentro&&!full;
  const e=entradaE&&entradaVista?entradaE:null;
  let estado;
  if(full)estado='ampliado';
  else if(noche)estado='noche';
  else if(s.mesa)estado='mesa';
  else if(e)estado=e.fase==='error'||e.fase==='confirmar'&&e.fallida?'error':e.fase;
  else if(!dentro)estado=item||slots.some(Boolean)?'biblioteca':'vacio';
  else if(pest===1)estado='biblioteca';
  else if(banco)estado='patrones';
  else if(v.prestado)estado='prestamo';
  else estado=suena?'sonando':s.estado==='pausa'?'pausa':'lista';
  nocheVista=noche;
  const niveles=suena?{nivel:par.beat,graves:par.g,medios:par.m,agudos:par.a}:CERO;
  if(suena)ultimosNiveles=niveles;
  const estante=slots.map((c,i)=>{
   if(!c)return {lugar:i+1,titulo:'',pistas:[],bytes:null,enUso:false,temporal:false};
   const p=c.pistas.map(conDuracion);
   return {lugar:i+1,titulo:c.titulo,pistas:p,bytes:p.every(x=>Number.isFinite(x.bytes))?p.reduce((n,x)=>n+x.bytes,0):null,
    enUso:dentro&&propio(item)&&item.lugar===i+1,temporal:!!c.temporal};
  });
  let lote=[],seleccion=lugarSel||1,puede,motivo='',bytesCopia=null,avance=null;
  if(e){
   seleccion=e.lugar;motivo=e.motivo||'';avance=e.avance||null;
   lote=e.archivos.map((a,i)=>({titulo:!i&&e.titulo||a.nombre.replace(/\.[^.]+$/,''),archivo:a.nombre,bytes:a.bytes,duracion:a.duracion||null}));
   if(e.fase==='confirmar'||e.fase==='copiando')bytesCopia=e.copia;
   if(e.fase==='confirmar'){
    // Las teclas y el aviso, los de la decisión de la base (el estante leído puede ir un paso atrás).
    puede=e.puede;
    const r=estante[e.lugar-1];
    estante[e.lugar-1]=e.anterior?{...r,titulo:e.anterior.titulo,temporal:!!e.anterior.temporal,
     pistas:r.pistas.length?r.pistas:[{titulo:e.anterior.titulo,duracion:null,bytes:null}]}:{lugar:e.lugar,titulo:'',pistas:[],bytes:null,enUso:false,temporal:false};
   }else if(e.fase==='error')puede={guardar:false,sesion:false};
  }
  const ahora=new Date(),duracion=dentro?s.duracion:0,tiempo=dentro?s.tiempo:0;
  return {estado,pistas:idx.map(i=>ps[i]),indice:dentro?idx.indexOf(s.indice):-1,vista:idx,
   // (el contador restante lleva «−», como en la lámina; de noche y en MESA, la hora)
   tiempo:duracion>0?cap(tiempo,0,duracion):tiempo,duracion,display:noche?s.display:dentro?(v.resto&&!s.mesa?'−':'')+s.display:'00:00',
   hora:dos(ahora.getHours())+':'+dos(ahora.getMinutes()),sonando:suena,noche,
   mesa:s.mesa?{hora:s.display,atenuada:!!s.mesa.atenuada}:false,niveles,residuo:ultimosNiveles||CERO,
   patron:FAMILIAS[familia][patron[familia]],familia:familia==='ondas'?'Ondas':'Escenas',volumen:s.volumen,
   estante,seleccion,lote,bytesCopia,avance,motivo,
   prestado:v.prestado&&item?{aparato:NOMBRE_DE[item.aparato||'casetera']||'Otro aparato',lugar:item.lugar}:null,
   reproductor:s.estado==='pausa'?'pausa':'lista',desde:desdePiel??undefined,puede,limite:flipSonoEstante.limite/1048576};
 }

 // La ventana de la piel: el rectángulo de la fábrica (en MESA y de noche también). Entre 570 y 741 px de ancho, sin
 // ser vertical, las láminas no tienen composición: la de 741 a escala uniforme. El marco se hornea sólo cuando
 // cambia su firma; lo que mueve la música (zonas vivas) se repinta encima sólo cuando cambia.
 let firmaPiel='',firmaViva='',areasPiel=[],porId={},vivosPiel=[],cajaPiel=null,SPiel=null;
 let zonasPiel={},miembros={},marcos=0,vivas=0,vivasSonando=0,msVivo=0,msVivoMax=0,msVivoSuma=0,msMarco=0;
 let msCuadroSuma=0,msCuadroMax=0,cuadrosSonando=0;   // (el cuadro entero de la piel sonando: estado, firma y pasadas)
 function pintarPiel(s,v,anima){
  escuchar(anima);
  const S=SPiel=estadoPiel(s,v);
  const esc=panel.aw>=570&&panel.aw<741?panel.aw/741:1,ancho=panel.aw/esc,alto=panel.ah/esc;
  const T=[dens*esc,0,0,dens*esc,dens*panel.left,dens*panel.top];
  const W=Math.round(panel.width*dens),H=Math.round(panel.height*dens);
  if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H;firmaPiel=''}
  const c=canvas.getContext('2d'),o={piel:apariencia,ancho,alto,estado:S};
  c.setTransform(...T);
  let nuevo=false;
  if(pieles.pintar(c,{...o,soloFirma:true}).firma!==firmaPiel){
   const t0=performance.now();
   c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,W,H);c.setTransform(...T);
   const r=pieles.pintar(c,{...o,capas:'marco'});
   firmaPiel=r.firma;areasPiel=r.areas;vivosPiel=r.vivos;cajaPiel={esc,ancho,alto,T};
   porId=Object.fromEntries(r.areas.map(a=>[a.id,a]));
   msMarco=performance.now()-t0;marcos++;cuadros++;nuevo=true;
   colocarPiel();
  }
  const fv=JSON.stringify([S.tiempo,S.display,S.niveles,S.residuo]);
  if(!nuevo&&fv===firmaViva)return;
  firmaViva=fv;
  const t0=performance.now();
  c.setTransform(1,0,0,1,0,0);
  for(const z of vivosPiel){
   const x0=Math.round(z.x*T[0]+T[4]),y0=Math.round(z.y*T[3]+T[5]);
   c.clearRect(x0,y0,Math.round((z.x+z.w)*T[0]+T[4])-x0,Math.round((z.y+z.h)*T[3]+T[5])-y0);
  }
  c.setTransform(...T);
  pieles.pintar(c,{...o,capas:'vivo'});
  const ms=performance.now()-t0;msVivo+=(ms-msVivo)*.1;vivas++;
  if(anima){msVivoMax=Math.max(msVivoMax,ms);msVivoSuma+=ms;vivasSonando++}
 }
 // Áreas de la piel → teclas de la máquina. Las que son una rejilla (carpetas, patrones, encabezados, grupos) son una
 // sola tecla que reparte por posición, como la Biblioteca de fábrica.
 const MAPA={'en-curso':'ahora',biblioteca:'biblio',monitor:'monitor',copiar:'copiar',apariencia:'ver',
  'ampliar-visual':'visual','volver-visual':'visual',despertar:'visual',lista:'lista',
  ant:'prev',sig:'next',play:'play',pausa:'play',alto:'alto',posicion:'seek','tiempo-restante':'counter',volumen:'volume',
  'patron-anterior':'patronMenos','patron-siguiente':'patronMas','familia-y-patron':'familia',
  editar:'editar',archivos:'elegir','abrir-seleccion':'abrirsel',
  'guardar-copia':'guardar','esta-sesion':'sesion','elegir-menos':'menos',volver:'volver','salir-mesa':'salirMesa'};
 const REJILLAS=[[/^carpeta-\d\d$/,'carpetas'],[/^patron-\d$/,'banco'],[/^orden-\d$/,'orden'],[/^grupo-\d$/,'grupos']];
 function teclaDe(id){if(MAPA[id])return MAPA[id];for(const [re,k] of REJILLAS)if(re.test(id))return k;return null}
 function colocarPiel(){
  const mb={},z={};
  for(const a of areasPiel){const k=teclaDe(a.id);if(k)(mb[k]||=[]).push(a)}
  for(const [k,l] of Object.entries(mb)){
   const x=Math.min(...l.map(a=>a.x)),y=Math.min(...l.map(a=>a.y));
   z[k]={x,y,w:Math.max(...l.map(a=>a.x+a.w))-x,h:Math.max(...l.map(a=>a.y+a.h))-y,activa:l.some(a=>a.activa)};
  }
  miembros=mb;zonasPiel=z;
  ponerTeclas();
 }
 function ponerTeclas(){
  if(selectorAbierto){ponerSelector();return}
  if(!cajaPiel)return;
  // «Elegir archivos…» sin nada en la máquina es la tecla común (+ ARCHIVOS), como en fábrica.
  const v=m.vista(),ids=Object.keys(zonasPiel).filter(k=>!(k==='elegir'&&!v.item)&&!(k==='grupos'&&SPiel?.estado==='vacio'));
  for(const [id,b] of Object.entries(m.teclas)){const h=!ids.includes(id);if(b.hidden!==h)b.hidden=h}
  for(const id of ids){const b=m.teclas[id],no=!zonasPiel[id].activa;if(b.disabled!==no)b.disabled=no}
  m.teclas.visual.style.outline=['ampliado','noche'].includes(SPiel?.estado)?'none':'';
  ajustarAdd();
  const k=cajaPiel.esc,archivos=zonasPiel.elegir||zonasPiel.copiar||{x:0,y:0,w:44,h:44};
  const f=JSON.stringify([ids,zonasPiel,panel.width,panel.height,panel.left,panel.top,k]);
  if(f===firmaTeclas)return;
  firmaTeclas=f;
  m.colocar({...zonasPiel,archivos},{left:panel.left,top:panel.top,k});
  root.style.setProperty('--sono-archivos-w',Math.max(44,archivos.w*k)+'px');
  root.style.setProperty('--sono-archivos-h',Math.max(44,archivos.h*k)+'px');
 }
 // La tecla común de archivos: la regla de la base, más oculta bajo el selector y cuando la piel no la dibuja.
 function ajustarAdd(){
  const add=document.getElementById('sonoArchivos');if(!add)return;
  const oculto=!!m.vista().item||document.body.hasAttribute('data-sono-mesa')||selectorAbierto||apariencia!=='f'&&!!cajaPiel&&!zonasPiel.elegir;
  if(add.hidden!==oculto)add.hidden=oculto;
 }
 // Del puntero a la ventana de la piel (sus unidades).
 function aVentana(cx,cy){const r=canvas.getBoundingClientRect(),k=cajaPiel?.esc||1;return [(cx-r.left-panel.left)/k,(cy-r.top-panel.top)/k]}
 // La pieza de una rejilla bajo el puntero (o la más cercana).
 function miembroEn(k,cx,cy){
  const [x,y]=aVentana(cx,cy);let mejor=null,dist=Infinity;
  for(const a of miembros[k]||[]){const dx=Math.max(a.x-x,0,x-a.x-a.w),dy=Math.max(a.y-y,0,y-a.y-a.h),q=dx*dx+dy*dy;if(q<dist){dist=q;mejor=a}}
  return mejor;
 }
 // La lista de la piel como la traza el módulo: filas de 30 (o tres por columna en la ventana baja), desde «desde».
 function geoLista(){
  const a=porId.lista;if(!a||!SPiel||!cajaPiel)return null;
  const sc=cajaPiel.ancho>=1100?4/3:1,baja=cajaPiel.alto/sc<235&&cajaPiel.ancho/sc>=570,col=baja?2:1,dy=a.h/sc-2;
  const rh=baja?Math.floor(dy/3):Math.min(30,Math.floor(dy/6)),porCol=Math.max(1,Math.floor(dy/rh)),visibles=porCol*col,n=SPiel.pistas.length;
  const desde=Math.max(0,Math.min(Number.isInteger(SPiel.desde)?SPiel.desde:SPiel.indice-2,n-visibles));
  return {a,sc,col,rh,porCol,visibles,n,desde,anch:(a.w/sc-2)/col,px:rh*sc*cajaPiel.esc};
 }
 // Un toque en la lista cambia la pista sin correr la vista bajo el dedo.
 function fijarVista(n){const L=geoLista();if(L){desdePiel=L.desde;indicePiel=n}}
 const columnas=k=>new Set((miembros[k]||[]).map(a=>a.x)).size;
 function filaEn(cx,cy){
  const L=geoLista();if(!L)return -1;
  const [x,y]=aVentana(cx,cy),r=Math.floor(((y-L.a.y)/L.sc-1)/L.rh),c=Math.floor(((x-L.a.x)/L.sc-1)/L.anch);
  if(r<0||r>=L.porCol||c<0||c>=L.col)return -1;
  const j=L.desde+c*L.porCol+r;
  return j<L.n?SPiel.vista[j]:-1;
 }
 // Posición y volumen de la piel: el carril y la perilla como los traza el módulo.
 function fraccionEn(id,cx){
  const a=porId[id];if(!a||!cajaPiel)return null;
  const sc=cajaPiel.ancho>=1100?4/3:1,[x]=aVentana(cx,0),b=apariencia==='b';
  const [ini,menos]=id==='posicion'?(b?[8,16]:[11,22]):(b?[35,46]:[33,44]);
  return cap((x-a.x-ini*sc)/Math.max(1,a.w-menos*sc));
 }
 function desplazar(n){const L=geoLista();if(!L)return;desdePiel=cap(n,0,Math.max(0,L.n-L.visibles));m.pedir()}

 // ── El selector de apariencia: una capa sobre la ventana vigente (fábrica o piel), sólo mientras está abierto ──
 let selectorAbierto=false,sobre=null,zonasSel={},firmaSel='';
 const TECLAS_SEL={cerrar:'cerrarSel','elegir-f':'pielF','elegir-a':'pielA','elegir-b':'pielB'};
 function ponerSelector(){
  const ids=Object.values(TECLAS_SEL);
  for(const [id,b] of Object.entries(m.teclas)){const h=!ids.includes(id)||!zonasSel[id];if(b.hidden!==h)b.hidden=h}
  for(const id of ids)m.teclas[id].disabled=false;
  ajustarAdd();
  if(!zonasSel.cerrarSel)return;
  const f=JSON.stringify(['apariencia',zonasSel,panel.width,panel.height,panel.left,panel.top]);
  if(f===firmaTeclas)return;
  firmaTeclas=f;
  m.colocar({...zonasSel,archivos:zonasSel.cerrarSel},{left:panel.left,top:panel.top,k:1});
 }
 function pintarSelector(){
  if(!selectorAbierto||!pieles||!panel||!sPrevio)return;
  const W=Math.round(panel.width*dens),H=Math.round(panel.height*dens);
  const f=JSON.stringify([W,H,panel.left,panel.top,panel.aw,panel.ah,apariencia]);
  if(f===firmaSel)return;
  firmaSel=f;
  if(!sobre){
   sobre=document.createElement('canvas');sobre.className='sonoCapa';sobre.setAttribute('aria-hidden','true');
   sobre.style.cssText='position:absolute;left:0;top:0;pointer-events:none';buffers.add(sobre);vidrio.after(sobre);
  }
  sobre.width=W;sobre.height=H;sobre.style.width=panel.width+'px';sobre.style.height=panel.height+'px';
  const c=sobre.getContext('2d'),antes={g,Z};
  try{
   // Desde fábrica, «Ver» queda resaltado en su barra mientras se elige (la lámina).
   if(apariencia==='f'){
    g=c;c.setTransform(...transform);Z=transform[0];
    box(77,36,48,26,2,V(34,30,'#6099ea','#1450a9'),'#164a8f',.8);txt('Ver',89,49,12,'#fff','left',400);
   }
  }finally{({g,Z}=antes)}
  c.setTransform(dens,0,0,dens,dens*panel.left,dens*panel.top);
  const S=apariencia!=='f'&&SPiel?SPiel:estadoPiel(sPrevio,m.vista());
  const r=pieles.selector(c,{ancho:panel.aw,alto:panel.ah,actual:apariencia,estado:S,fabrica:miniFabrica,emblemaFabrica:emblemaFabrica});
  zonasSel={};for(const a of r.areas)if(TECLAS_SEL[a.id])zonasSel[TECLAS_SEL[a.id]]=a;
  firmaTeclas='';ponerSelector();
 }
 function abrirSelector(){
  if(selectorAbierto||fin)return;
  cargarPieles().then(()=>{
   if(fin||selectorAbierto||!sPrevio)return;
   selectorAbierto=true;firmaSel='';firmaTeclas='';
   pintarSelector();m.refrescar();
   m.enfocar(m.teclas['piel'+apariencia.toUpperCase()]);
  },e=>m.aviso(e.message));
 }
 function cerrarSelector(){
  if(!selectorAbierto)return;
  selectorAbierto=false;zonasSel={};firmaSel=firmaTeclas='';
  if(sobre){buffers.delete(sobre);sobre.width=sobre.height=0;sobre.remove();sobre=null}
  if(apariencia==='f'){if(vmPrevio)colocarTeclas(vmPrevio)}else ponerTeclas();
  m.refrescar();
 }
 // Elegir cierra. Lo que suena, la pista, el tiempo, el volumen, la carpeta, el patrón y una entrada en curso siguen igual.
 function elegirApariencia(k){
  const antes=apariencia,e=entradaE;
  cerrarSelector();
  if(k!==antes){
   apariencia=k;recordar();
   firma=firmaVidrio=firmaVisual=firmaTeclas=firmaPiel=firmaViva='';banco=false;
   if(k!=='f'){for(const c of [vis,vidrio]){c.style.display='none';c.width=c.height=0}vctx=null;release(fondo);release(brillo);fondo=brillo=null;claveFondo=''}
   else{
    zonasPiel={};miembros={};areasPiel=[];porId={};cajaPiel=SPiel=null;entradaE=null;entradaVista=false;
    const c=canvas.getContext('2d');c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,canvas.width,canvas.height);
   }
   if(sPrevio)pintar(sPrevio);
   // La fábrica enseña la entrada con el diálogo de siempre: la fase en curso pasa ahí.
   if(k==='f'&&e){m.entradaAlDialogo?.();m.refrescar();return}
  }
  m.refrescar();m.enfocar(m.teclas.ver);
 }
 // La miniatura de fábrica del selector: la misma ventana a 741 × 349 (sin la barra común), con las cintas quietas.
 function miniFabrica(c,x,y,w,h){
  const antes={g,Z,seed,panel,geo};
  try{
   const k=Math.min(741/704,349/340);
   panel={width:741,height:349,left:0,top:0,right:0,bottom:0,aw:741,ah:349,tall:false,k,w:741/k,h:349/k,x:0,y:0,ew:741/k,eh:349/k};
   layout();
   const vm={...modelo(sPrevio,m.vista()),noche:false,full:false};
   g=c;g.save();g.translate(x,y);g.scale(w/741*k,h/349*k);Z=g.getTransform().a;seed=744;
   ventana(vm);
   const r=rectVisual(vm);
   if(r)clip(box(r.x,r.y,r.w,r.h,0),()=>{
    const forma=CINTAS[FAMILIAS[familia][patron[familia]]]||LAMINA;
    box(r.x,r.y,r.w,r.h,0,'#010414');
    turn(r.x+r.w*.52,r.y+r.h*.47,-.18,()=>{
     const sc=Math.min(r.w/340,r.h/198);g.scale(sc,sc);g.globalCompositeOperation='lighter';seed=744;
     for(let i=0;i<920;i++)dot((rand()-.5)*1.45*r.w/sc,(rand()-.5)*1.65*r.h/sc,rand()*.9,rand()>.5?'#80aaff68':'#c68add57');
     for(let j=0;j<3;j++){const a=j*2*pi/3;dot(51*cos(a),33*sin(a),93,R(51*cos(a),33*sin(a),93,forma.brillo[j],'#02000000'))}
     hebras(g,forma,{beat:0,fase:par.fase,g:0,m:0,a:0});
    });
    barrido();glass(geo.L-4,geo.T-4,geo.ew+8,geo.eh+8,0,.24);
   });
   g.restore();
  }finally{({g,Z,seed,panel,geo}=antes)}
 }
 function emblemaFabrica(c,x,y){
  const antes={g,Z};
  try{g=c;Z=c.getTransform().a;turn(x,y,.073,gato,.69)}finally{({g,Z}=antes)}
 }
 // La entrada de archivos dentro de la piel (gancho del base): la fábrica la deja al diálogo de siempre.
 function entrada(e){
  if(!e.fase){const habia=!!entradaE;entradaE=null;entradaVista=false;if(habia&&!fin)m.refrescar();return false}
  if(apariencia==='f'||!pieles||fin){entradaE=null;entradaVista=false;return false}
  const nueva=entradaE?.fase!==e.fase||entradaE?.fallida!==e.fallida;
  entradaE=e;
  if(nueva){entradaVista=true;banco=false;m.refrescar();if(e.fase==='error'&&e.mensaje)m.aviso(e.mensaje)}else m.pedir();
  return true;
 }

 function redimensionar(){
  if(fin||suspendido)return;
  const p=medir();
  if(panel&&['width','height','left','top','aw','ah'].every(k=>p[k]===panel[k]))return;
  panel=p;
  dens=Math.min(3,Math.max(2,devicePixelRatio||1),Math.sqrt(4200000/(p.width*p.height)));
  transform=[dens*p.k,0,0,dens*p.k,dens*p.left,dens*p.top];
  layout();
  firma=firmaVidrio=firmaVisual=firmaTeclas=firmaPiel=firmaSel='';horneados++;
  if(apariencia==='f'&&vmPrevio)colocarTeclas(vmPrevio);
  m.pedir();
 }
 function suspender(si){suspendido=si;if(si){clearTimeout(minuto);tPrevio=0}else if(!fin){redimensionar();m.pedir()}}
 function destruir(){
  fin=true;clearTimeout(minuto);vida.abort();
  for(const c of [...buffers])release(c);
  vis.remove();vidrio.remove();sobre?.remove();sobre=null;
  root.style.removeProperty('--sono-archivos-w');root.style.removeProperty('--sono-archivos-h');
  canvas.width=canvas.height=0;
 }
 leerEstante();
 // Una tecla del aparato según la apariencia: la fábrica coloca las suyas por estado; la piel, por sus áreas.
 const teclas=vm=>apariencia==='f'||!pieles?colocarTeclas(vm):ponerTeclas();
 // Un área de la piel en píxeles CSS del lienzo (para las pruebas y el reporte).
 const enCss=a=>{const k=cajaPiel?.esc||1;return [+(panel.left+a.x*k).toFixed(2),+(panel.top+a.y*k).toFixed(2),+(a.w*k).toFixed(2),+(a.h*k).toFixed(2)]};
 return {redimensionar,pintar,suspender,destruir,unidades,on,teclas,entrada,
  encima(){if(!selectorAbierto)return false;cerrarSelector();m.enfocar(m.teclas.ver);return true},
  estado:{get familia(){return familia},set familia(f){familia=f},patron,get pest(){return pest},set pest(p){pest=p},get full(){return full},set full(b){full=b},
   get sel(){return sel},set sel(n){sel=n},get desde(){return desde},set desde(n){desde=n},get lugarSel(){return lugarSel},set lugarSel(n){lugarSel=n},
   get slots(){return slots},set slots(s){slots=s},get toque(){return toque},set toque(t){toque=t},recordar,leerEstante,
   get vm(){return vmPrevio},get geo(){return geo},seguir,
   // (apariencias)
   get apariencia(){return apariencia},get piel(){return apariencia!=='f'&&!!pieles},get pieles(){return pieles},
   get selector(){return selectorAbierto},abrirSelector,cerrarSelector,elegirApariencia,
   get banco(){return banco},set banco(b){banco=b},get orden(){return orden},set orden(o){orden=o;desdePiel=null},
   get entrada(){return entradaE},get entradaVista(){return entradaVista},set entradaVista(b){entradaVista=b},
   get S(){return SPiel},get zonas(){return zonasPiel},get noche(){return nocheVista},
   miembroEn,filaEn,fraccionEn,desplazar,geoLista,fijarVista,columnas},
  datos:()=>({cuadros,horneados,visuales,ready,densidadVisual:+dv.toFixed(3),msVisual:+msVisual.toFixed(2),msVisualMax:+msVisualMax.toFixed(2),param:{beat:+par.beat.toFixed(3),fase:+par.fase.toFixed(3),graves:+par.g.toFixed(3),medios:+par.m.toFixed(3),agudos:+par.a.toFixed(3)},msVentana:+msVentana.toFixed(2),msMax:+msMax.toFixed(2),familia,patron:patron[familia],nombre:FAMILIAS[familia][patron[familia]],pestana:vmPrevio?.pest??pest,
   apariencia,selector:selectorAbierto?Object.fromEntries(Object.entries(zonasSel).map(([k,a])=>[k,[a.x,a.y,a.w,a.h]])):null,
   piel:apariencia!=='f'&&SPiel?{estado:SPiel.estado,firma:firmaPiel,marcos,vivas,vivasSonando,msVivo:+msVivo.toFixed(2),msVivoMax:+msVivoMax.toFixed(2),
    msVivoMedio:vivasSonando?+(msVivoSuma/vivasSonando).toFixed(2):0,msMarco:+msMarco.toFixed(2),
    msCuadroMedio:cuadrosSonando?+(msCuadroSuma/cuadrosSonando).toFixed(2):0,msCuadroMax:+msCuadroMax.toFixed(2),cuadrosSonando,esc:cajaPiel?.esc,ancho:cajaPiel?.ancho,alto:cajaPiel?.alto,
    indice:SPiel.indice,desde:geoLista()?.desde??null,orden:[orden.col,orden.dir],banco,entrada:entradaE?.fase||null,entradaVista,
    pistas:SPiel.pistas.map(p=>p.titulo),duraciones:SPiel.pistas.map(p=>p.duracion),patron:SPiel.patron,
    zonas:Object.fromEntries(areasPiel.map(a=>[a.id,enCss(a)])),activas:areasPiel.filter(a=>a.activa).map(a=>a.id)}:null,
   biblio:apariencia!=='f'&&SPiel?SPiel.estado==='biblioteca':!!vmPrevio?.biblio,full,noche:apariencia!=='f'&&SPiel?nocheVista:!!vmPrevio?.noche,sel,desde,lugar:lugarSel,display:vmPrevio?.display,
   marco:panel?[panel.left,panel.top,panel.k]:null,vertical:!!panel?.tall,
   visual:vis.style.display==='none'?null:[parseFloat(vis.style.left),parseFloat(vis.style.top),parseFloat(vis.style.width),parseFloat(vis.style.height),vis.width,vis.height],
   zonas:geo?Object.fromEntries(Object.entries(geo.A).map(([k,a])=>[k,[a.x,a.y,a.w,a.h]])):null,
   geo:geo&&{barra:geo.tp.seek,vol:[geo.tp.v0,geo.tp.open-geo.tp.v0-19],vx:geo.vx,vy:geo.vy,vw:geo.vw,vh:geo.vh,gridTop:geo.gridTop,step:geo.step,lx:geo.lx,ly:geo.ly,lw:geo.lw,fila:geo.fila},
   lienzos:[canvas,...buffers].filter(c=>c.width*c.height>0).length,
   mpx:+([canvas,...buffers].reduce((t,c)=>t+c.width*c.height,0)/1e6).toFixed(2)})};
}

// Las teclas de la computadora sobre el estado común.
flipSonoAparatos.registrar({
 id:'computadora',nombre:'COMPUTADORA',lienzo:'sonoComputadora',puerta:'abrir',
 textos:{estante:'CARPETAS',soporte:'CARPETA',este:'ESTA CARPETA',leyendo:'LEYENDO LA CARPETA',reproducir:'PULSA REPRODUCIR',intactas:'TUS CARPETAS SIGUEN INTACTAS'},
 puertas:['vacio','seleccion','lista'],
 teclas:{ahora:'EN CURSO',monitor:'MONITOR',biblio:'BIBLIOTECA',copiar:'ABRIR…',escenas:'ESCENAS',ondas:'ONDAS',ver:'VER · APARIENCIA',
  visual:'AMPLIAR EL VISUAL',orden:'ORDENAR LA VISTA',lista:'LISTA EN CURSO',grupos:'GRUPOS DE CARPETAS',
  abrirsel:'ABRIR SELECCIÓN',carpetas:'CARPETAS',editar:'EDITAR LA CARPETA',elegir:'ELEGIR ARCHIVOS',banco:'PATRONES',
  guardar:'GUARDAR COPIA',sesion:'ESTA SESIÓN',menos:'ELEGIR MENOS',volver:'VOLVER',salirMesa:'SALIR DE MESA',
  seek:'BUSCAR',play:'REPRODUCIR',alto:'ALTO',prev:'ANTERIOR',next:'SIGUIENTE',counter:'TIEMPO RESTANTE',
  patronMenos:'PATRÓN ANTERIOR',familia:'PATRONES',patronMas:'PATRÓN SIGUIENTE',volume:'VOLUMEN',abrir:'ABRIR…',
  cerrarSel:'CERRAR · APARIENCIA',pielF:'APARIENCIA',pielA:'APARIENCIA',pielB:'APARIENCIA'},
 crear(canvas,m){
  const keys=m.teclas,d=dibujo(canvas,m),E=d.estado;
  const nombres=()=>FAMILIAS[E.familia];
  const sonando=t=>['marcha','espera'].includes(t.estado);
  const lista=s=>s.item?s.item.pistas:[];
  const pon=(k,l)=>{keys[k].setAttribute('aria-label',l);keys[k].title=l};
  const refrescar=()=>m.refrescar();
  function pestana(i){
   const v=m.vista();
   E.pest=i;if(i===2)E.familia='escenas';if(i===3)E.familia='ondas';if(i===1)E.leerEstante();
   if(!v.dentro&&i!==1)m.aviso('ELIGE UNA CARPETA Y PULSA ABRIR SELECCIÓN');
   E.recordar();refrescar();
  }
  // Abrir selección: la carpeta resaltada pasa a la lista (la que suena no se desmonta hasta confirmar).
  function abrirSeleccion(){
   const v=m.vista(),c=E.slots[E.lugarSel-1];
   if(!c){m.elegir(E.lugarSel);return}
   const mismo=v.item&&(v.item.aparato||'casetera')==='computadora'&&v.item.lugar===c.lugar;
   E.pest=0;E.sel=0;E.desde=0;E.banco=false;
   if(v.dentro&&mismo){refrescar();m.enfocar(keys.play);return}
   if(v.enMano&&mismo){m.avanzar();return}
   m.preparar(c);m.avanzar();
  }
  function elegirArchivos(){
   const i=E.slots[E.lugarSel-1]?E.slots.findIndex(c=>!c):E.lugarSel-1;
   m.elegir(i>=0?i+1:E.lugarSel);
  }
  // Doble clic, Intro o REPRODUCIR sobre la fila elegida: suena esa pista.
  function activarFila(i){
   const v=m.vista(),t=v.transporte;
   if(!v.dentro||!lista(v)[i])return;
   if(i!==t.indice)m.pista(i,true);
   else if(!sonando(t))m.reproducir();
  }
  function moverSel(n){
   const v=m.vista(),total=lista(v).length;if(!total)return;
   E.sel=cap(n,0,total-1);refrescar();
  }
  function filaEn(e){
   const G=E.geo,[,y]=d.unidades(e.clientX,e.clientY);
   return E.desde+Math.floor((y-G.ly-31)/G.fila);
  }
  function carpetaEn(e){
   const G=E.geo,[x,y]=d.unidades(e.clientX,e.clientY);
   const col=x>G.vx+8+(G.vw-16)/2?1:0,row=cap(Math.floor((y-G.vy-G.gridTop)/G.step),0,2);
   return col*3+row+1;
  }
  const doble=(id,n)=>{const t=performance.now(),q=E.toque,es=q&&q.id===id&&q.n===n&&t-q.t<500;E.toque=es?null:{id,n,t};return es};
  function patronPaso(dir){
   const n=nombres().length;E.patron[E.familia]=(E.patron[E.familia]+dir+n)%n;
   E.recordar();refrescar();
  }
  function tAt(clientX){
   const [sx,,sw]=E.geo.tp.seek,[x]=d.unidades(clientX,0),t=m.leer();
   return t.duracion?cap((x-sx)/sw)*t.duracion:null;
  }
  function volAt(clientX){
   const tp=E.geo.tp,[x]=d.unidades(clientX,0);
   return cap((x-tp.v0)/(tp.open-tp.v0-19));
  }
  // F amplía sólo el visual a los cuatro bordes; Escape (en el base) vuelve a la ventana.
  function ampliarVisual(si){
   E.full=si;m.ampliar(si);refrescar();if(si)m.enfocar(keys.visual);
  }

  // ── Las pieles: las mismas funciones con otra composición. Los seis patrones en un solo ciclo (‹ › y el banco):
  // la piel no tiene pestañas de Escenas y Ondas. ──
  const PATRONES=[...FAMILIAS.escenas.map((_,i)=>['escenas',i]),...FAMILIAS.ondas.map((_,i)=>['ondas',i])];
  const patronIndice=()=>E.familia==='ondas'?FAMILIAS.escenas.length+E.patron.ondas:E.patron.escenas;
  const dePatron=k=>PATRONES[(k%PATRONES.length+PATRONES.length)%PATRONES.length];
  const nombrePatron=k=>{const [f,i]=dePatron(k);return FAMILIAS[f][i]};
  function elegirPatron(k){
   const [f,i]=dePatron(k);
   E.familia=f;E.patron[f]=i;
   if(E.pest===2||E.pest===3)E.pest=f==='ondas'?3:2;   // (la pestaña de fábrica sigue a la familia)
   E.recordar();refrescar();
  }
  // Una vista de la piel: la lista en curso, el banco de patrones, la Biblioteca o la entrada en curso.
  function irVista(v){
   E.banco=v==='banco';E.entradaVista=v==='entrada'&&!!E.entrada;
   if(v==='biblio'){E.pest=1;E.leerEstante()}else if(E.pest===1)E.pest=0;
   E.recordar();refrescar();
  }
  const rotulo=id=>{const t=E.pieles.MOD[E.apariencia].tabs.find(q=>q[0]===id);return t?t[1].toUpperCase():''};
  const FASES={leyendo:'LEYENDO',confirmar:'POR DECIDIR',copiando:'COPIANDO',error:'SIN GUARDAR'};
  function mandosPiel(s){
   const t=s.transporte,dentro=s.dentro,suena=sonando(t),n=lista(s).length,ap=E.apariencia;
   d.teclas();
   // (la vista sale del estado de la máquina, no del último cuadro pintado)
   const noche=dentro&&(s.detenido||t.estado==='fin')&&!E.full;
   const vista=E.entradaVista&&E.entrada?'entrada':!dentro||E.pest===1?'biblio':E.banco?'banco':'curso';
   pon('ver',rotulo('apariencia')+' · APARIENCIA');
   pon('ahora',rotulo('lista'));pon('biblio',rotulo('biblioteca'));
   pon('monitor',ap==='a'?rotulo('monitor')+' · PATRONES':rotulo('monitor'));
   pon('copiar',rotulo('copiar')+(E.entrada?' · '+FASES[E.entrada.fase]:''));
   keys.ahora.setAttribute('aria-pressed',String(vista==='curso'));
   keys.monitor.setAttribute('aria-pressed',String(ap==='a'?vista==='banco':vista==='curso'||vista==='banco'));
   keys.biblio.setAttribute('aria-pressed',String(vista==='biblio'));
   keys.copiar.setAttribute('aria-pressed',String(vista==='entrada'));
   pon('play',suena?'PAUSA':'REPRODUCIR');keys.play.setAttribute('aria-pressed',String(suena));
   keys.counter.setAttribute('aria-pressed',String(s.resto));
   pon('visual',E.full||noche?'VOLVER A LA VENTANA':'AMPLIAR EL VISUAL');
   const k=patronIndice(),fam=(E.familia==='ondas'?'ONDAS':'ESCENAS')+' · '+nombrePatron(k);
   pon('patronMenos','PATRÓN ANTERIOR · '+nombrePatron(k-1));pon('patronMas','PATRÓN SIGUIENTE · '+nombrePatron(k+1));
   pon('familia','PATRONES · '+fam);pon('banco','PATRONES · '+fam);
   keys.familia.setAttribute('aria-pressed',String(vista==='banco'));
   const o=E.orden;
   pon('orden','ORDENAR LA VISTA · '+E.pieles.MOD.a.campos[o.col].toUpperCase()+(o.col&&o.dir<0?' · AL REVÉS':''));
   if(dentro&&t.duracion){
    keys.seek.setAttribute('role','slider');keys.seek.setAttribute('aria-valuemin','0');keys.seek.setAttribute('aria-valuemax',String(Math.floor(t.duracion)));
    keys.seek.setAttribute('aria-valuenow',String(Math.floor(t.tiempo)));keys.seek.setAttribute('aria-valuetext',minutos(t.tiempo));
   }else for(const a of ['role','aria-valuenow','aria-valuetext'])keys.seek.removeAttribute(a);
   const p=lista(s)[t.indice];
   pon('lista',n&&p?'LISTA EN CURSO · '+dos(t.indice+1)+' DE '+dos(n)+' · '+p.titulo.toUpperCase():'LISTA EN CURSO VACÍA');
   const c=E.slots[E.lugarSel-1];
   pon('carpetas','CARPETAS · '+dos(E.lugarSel)+' · '+(c?c.titulo.toUpperCase()+' · '+c.pistas.length+(c.pistas.length===1?' PISTA':' PISTAS'):'VACÍA'));
   pon('abrirsel',c?'ABRIR SELECCIÓN · '+c.titulo.toUpperCase():'ELEGIR ARCHIVOS PARA LA CARPETA '+dos(E.lugarSel));
   pon('editar','EDITAR LA CARPETA '+dos(E.lugarSel));
   const antes=E.entrada?.anterior;
   pon('guardar',antes?'REEMPLAZAR':'GUARDAR COPIA');pon('sesion',antes?'REEMPLAZAR ESTA SESIÓN':'ESTA SESIÓN');
  }
  // Las cuatro teclas del selector de apariencia (los nombres viven en el módulo de las pieles).
  function mandosSelector(){
   if(!E.selector||!E.pieles)return;
   const M=E.pieles.MOD;
   for(const [k,id] of [['f','pielF'],['a','pielA'],['b','pielB']]){pon(id,'APARIENCIA · '+M[k].nombre.toUpperCase());keys[id].setAttribute('aria-pressed',String(E.apariencia===k))}
  }
  // Lo propio de la piel; devuelve si lo atendió (el resto, como en fábrica).
  function pulsarPiel(id,e,s,t){
   switch(id){
    case 'ahora':irVista('curso');return true;
    case 'monitor':irVista(E.apariencia==='a'?'banco':'curso');return true;
    case 'biblio':irVista('biblio');return true;
    case 'copiar':if(E.entrada)irVista('entrada');else elegirArchivos();return true;
    case 'familia':irVista(E.banco?'curso':'banco');return true;
    // Un patrón del banco: se elige y vuelve a la vista (Intro: el que ya está elegido).
    case 'banco':{if(e.detail){const a=E.miembroEn('banco',e.clientX,e.clientY);if(a)elegirPatron(+a.id.slice(7))}irVista('curso');return true}
    // Un encabezado ordena la vista por esa columna; otra vez, al revés; Nº vuelve al orden de la carpeta.
    case 'orden':{
     let col=(E.orden.col+1)%6;
     if(e.detail){const a=E.miembroEn('orden',e.clientX,e.clientY);if(a)col=+a.id.slice(6)}
     E.orden=col&&col===E.orden.col?{col,dir:-E.orden.dir}:{col,dir:1};refrescar();return true;
    }
    // El árbol: todas, con música, vacías, en uso → se resalta la primera carpeta de ese grupo.
    case 'grupos':{
     const a=e.detail?E.miembroEn('grupos',e.clientX,e.clientY):null,q=a?+a.id.slice(6):0,sl=E.slots,v=m.vista();
     const uso=v.dentro&&v.item&&(v.item.aparato||'casetera')==='computadora'?v.item.lugar-1:-1;
     const i=[0,sl.findIndex(Boolean),sl.findIndex(c=>!c),uso][q];
     if(i>=0){E.lugarSel=i+1;refrescar()}
     return true;
    }
    case 'guardar':E.entrada?.acciones.guardar();return true;
    case 'sesion':E.entrada?.acciones.sesion();return true;
    case 'menos':E.entrada?.acciones.menos();return true;
    case 'volver':E.entrada?.acciones.cancelar();return true;
    case 'salirMesa':m.salirMesa?.();return true;
    case 'carpetas':{
     if(!e.detail){abrirSeleccion();return true}
     const a=E.miembroEn('carpetas',e.clientX,e.clientY);if(!a)return true;
     const n=+a.id.slice(-2);E.lugarSel=n;
     if(doble('carpetas',n))abrirSeleccion();else refrescar();
     return true;
    }
    // La lista tiene una sola fila resaltada, la pista en curso: un toque la cambia (sigue sonando si sonaba),
    // el doble toque la hace sonar. La vista no se corre bajo el dedo.
    case 'lista':{
     if(!s.dentro)return true;
     if(!e.detail){if(sonando(t))m.pausa();else m.reproducir();return true}
     const n=E.filaEn(e.clientX,e.clientY);if(n<0)return true;
     E.fijarVista(n);
     if(doble('lista',n)){if(n!==t.indice||t.estado==='cargando')m.pista(n,true);else if(!sonando(t))m.reproducir()}
     else if(n!==t.indice)m.pista(n,sonando(t));
     return true;
    }
    case 'play':if(s.dentro){if(sonando(t))m.pausa();else m.reproducir()}return true;
    case 'patronMenos':elegirPatron(patronIndice()-1);return true;
    case 'patronMas':elegirPatron(patronIndice()+1);return true;
   }
   return false;
  }
  function tecladoPiel(id,e,s){
   const v=s.transporte,S=E.S;
   if(id==='lista'){
    const k={ArrowUp:-1,ArrowDown:1,PageUp:-6,PageDown:6}[e.key];
    if(k!==undefined||e.key==='Home'||e.key==='End'){
     e.preventDefault();if(!s.dentro||!S?.vista.length)return true;
     const j=e.key==='Home'?0:e.key==='End'?S.vista.length-1:cap(S.indice+k,0,S.vista.length-1),n=S.vista[j];
     if(n!==v.indice)m.pista(n,sonando(v));
     return true;
    }
    if(e.key==='Enter'){e.preventDefault();if(s.dentro){if(sonando(v))m.pausa();else m.reproducir()}}
    return true;
   }
   if(id==='carpetas'&&E.columnas('carpetas')<2){
    const k=E.lugarSel-1,n={ArrowUp:k-1,ArrowLeft:k-1,ArrowDown:k+1,ArrowRight:k+1,Home:0,End:5}[e.key];
    if(n!==undefined){e.preventDefault();E.lugarSel=cap(n,0,5)+1;refrescar();return true}
    if(e.key==='Enter'){e.preventDefault();abrirSeleccion()}
    return true;
   }
   if(id==='banco'||id==='patronMenos'||id==='patronMas'){
    const k={ArrowLeft:-1,ArrowUp:-1,ArrowRight:1,ArrowDown:1}[e.key];
    if(k&&(id==='banco'||e.key==='ArrowLeft'||e.key==='ArrowRight')){e.preventDefault();elegirPatron(patronIndice()+k)}
    return true;
   }
   if(id==='orden'){
    const k={ArrowLeft:-1,ArrowRight:1}[e.key];
    if(k){e.preventDefault();E.orden={col:(E.orden.col+k+6)%6,dir:1};refrescar()}
    return true;
   }
   return false;
  }

  d.on(document,'keydown',e=>{
   if(e.key!=='f'&&e.key!=='F'||e.ctrlKey||e.metaKey||e.altKey)return;
   if(e.target.closest?.('input,textarea,select,[contenteditable]')||document.getElementById('sonoEstante')?.open||document.getElementById('shellLauncher')?.classList.contains('is-open'))return;
   if(E.selector||E.noche||!m.vista().dentro&&!E.full)return;
   e.preventDefault();ampliarVisual(!E.full);
  });
  // Escape cierra primero lo propio: la elección de apariencia; en una piel, el banco de patrones; la Biblioteca
  // abierta sobre una lista que suena (antes que el base salga a MODOS). Con una entrada en curso el base va antes.
  d.on(window,'keydown',e=>{
   if(e.key!=='Escape'||document.getElementById('sonoEstante')?.open||document.getElementById('shellLauncher')?.classList.contains('is-open'))return;
   const v=m.vista(),vuelta=E.piel&&E.apariencia==='b'?keys.monitor:keys.ahora;
   if(E.selector){e.preventDefault();e.stopImmediatePropagation();E.cerrarSelector();m.enfocar(keys.ver);return}
   if(E.piel&&E.banco&&!v.ampliado){e.preventDefault();e.stopImmediatePropagation();irVista('curso');m.enfocar(vuelta);return}
   if(E.pest!==1||!v.dentro||v.ampliado)return;
   e.preventDefault();e.stopImmediatePropagation();
   E.pest=0;refrescar();m.enfocar(vuelta);
  },{capture:true});
  return {...d,
   mandos(s){
    const t=s.transporte,dentro=s.dentro,suena=sonando(t),vm=E.vm,n=lista(s).length;
    E.seguir(s.item||null,dentro,t.indice);
    if(!s.ampliado&&E.full)E.full=false;
    if(E.piel){mandosPiel(s);mandosSelector();return {leyenda:'ABRIR SELECCIÓN'}}
    const biblio=!dentro||E.pest===1,noche=dentro&&(s.detenido||t.estado==='fin')&&!E.full;
    d.teclas({full:E.full,noche,biblio,dentro,enMano:s.enMano,lleno:!!E.slots[E.lugarSel-1],ondas:E.familia==='ondas'});
    TECLA_PESTANA.forEach((id,i)=>keys[id].setAttribute('aria-pressed',String((biblio?1:E.pest)===i)));
    for(const k of ['seek','play','alto','prev','counter'])keys[k].disabled=!dentro;
    keys.next.disabled=!dentro||t.indice+1>=n;
    keys.lista.disabled=!n;
    pon('play',suena?'PAUSA':'REPRODUCIR');keys.play.setAttribute('aria-pressed',String(suena));
    keys.counter.setAttribute('aria-pressed',String(s.resto));
    pon('abrir','ABRIR ARCHIVOS');
    pon('ver','VER · APARIENCIA');
    pon('visual',E.full||noche?'VOLVER A LA VENTANA':'AMPLIAR EL VISUAL');
    const nm=nombres(),i=E.patron[E.familia],fam=E.familia==='ondas'?'ONDAS':'ESCENAS';
    pon('patronMenos',fam+' · PATRÓN ANTERIOR · '+nm[(i+nm.length-1)%nm.length]);
    pon('patronMas',fam+' · PATRÓN SIGUIENTE · '+nm[(i+1)%nm.length]);
    if(dentro&&t.duracion){
     keys.seek.setAttribute('role','slider');keys.seek.setAttribute('aria-valuemin','0');keys.seek.setAttribute('aria-valuemax',String(Math.floor(t.duracion)));
     keys.seek.setAttribute('aria-valuenow',String(Math.floor(t.tiempo)));keys.seek.setAttribute('aria-valuetext',minutos(t.tiempo));
    }else for(const a of ['role','aria-valuenow','aria-valuetext'])keys.seek.removeAttribute(a);
    const p=lista(s)[Math.min(E.sel,n-1)];
    pon('lista',n?'LISTA EN CURSO · '+dos(E.sel+1)+' DE '+dos(n)+' · '+p.titulo.toUpperCase():'LISTA EN CURSO VACÍA');
    const c=E.slots[E.lugarSel-1];
    pon('carpetas','CARPETAS · '+dos(E.lugarSel)+' · '+(c?c.titulo.toUpperCase()+' · '+c.pistas.length+(c.pistas.length===1?' PISTA':' PISTAS'):'VACÍA'));
    pon('abrirsel',c?'ABRIR SELECCIÓN · '+c.titulo.toUpperCase():'ELEGIR ARCHIVOS PARA LA CARPETA '+dos(E.lugarSel));
    pon('editar','EDITAR LA CARPETA '+dos(E.lugarSel));
    mandosSelector();
    return {leyenda:'ABRIR SELECCIÓN'};
   },
   foco:paso=>paso===1?keys.abrirsel:paso>=2?keys.play:keys.carpetas,
   pulsar(id,e){
    const s=m.vista(),t=s.transporte;
    if(id==='ver'){E.abrirSelector();return}
    if(id==='cerrarSel'){E.cerrarSelector();m.enfocar(keys.ver);return}
    if(id==='pielF'||id==='pielA'||id==='pielB'){E.elegirApariencia(id.slice(4).toLowerCase());return}
    if(E.piel&&pulsarPiel(id,e,s,t))return;
    const i=TECLA_PESTANA.indexOf(id);
    if(i>=0){pestana(i);return}
    if(id==='visual'){
     if(E.noche){if(t.estado==='fin')m.alto();m.despertar();m.enfocar(keys.play);return}
     ampliarVisual(!E.full);return;
    }
    // «Abrir…» abre archivos, como en cualquier reproductor de escritorio (la Biblioteca tiene su pestaña).
    if(id==='abrir'){elegirArchivos();return}
    if(id==='abrirsel'){abrirSeleccion();return}
    if(id==='elegir'){elegirArchivos();return}
    if(id==='editar'){const c=E.slots[E.lugarSel-1];if(c)m.editar(c);return}
    if(id==='carpetas'){
     if(!e.detail){abrirSeleccion();return}
     const n=carpetaEn(e);E.lugarSel=n;
     if(doble('carpetas',n))abrirSeleccion();else refrescar();
     return;
    }
    if(id==='lista'){
     if(!e.detail){activarFila(E.sel);return}
     const n=filaEn(e);if(n<0||n>=lista(s).length)return;
     E.sel=n;
     if(doble('lista',n))activarFila(n);else refrescar();
     return;
    }
    if(!s.dentro)return;
    if(id==='play'){
     if(sonando(t))m.pausa();
     else if(E.sel!==t.indice&&lista(s)[E.sel])m.pista(E.sel,true);
     else m.reproducir();
    }else if(id==='alto')m.alto();
    else if(id==='prev'){if(t.tiempo>3||!t.indice)m.buscar(0);else m.pista(t.indice-1,sonando(t))}
    else if(id==='next'){if(t.indice+1<lista(s).length)m.pista(t.indice+1,sonando(t))}
    else if(id==='counter')m.contador();
    else if(id==='patronMenos')patronPaso(-1);
    else if(id==='patronMas')patronPaso(1);
   },
   gesto(fase,g,e,dx,dy){
    const s=m.vista();
    if(E.piel){
     if(g.tecla==='seek'){
      if(!s.dentro)return false;
      if(fase==='inicio'||fase==='mover'){const f=E.fraccionEn('posicion',e.clientX),t=m.leer();if(f!==null&&t.duracion)m.preseleccion(f*t.duracion);return}
      if(fase==='soltar'&&s.avance!=null){m.buscar(s.avance);return true}
      return false;
     }
     if(g.tecla==='volume'){if(fase==='inicio'||fase==='mover'){const f=E.fraccionEn('volumen',e.clientX);if(f!==null)m.volumen(f)}return false}
     if(g.tecla==='lista'){
      if(fase==='inicio'){g.compu={desde:E.geoLista()?.desde??0,movido:false};return}
      const q=g.compu;if(!q)return false;
      if(fase==='mover'){
       if(Math.abs(dy)>8)q.movido=true;
       const L=q.movido&&E.geoLista();if(L)E.desplazar(Math.round(q.desde-dy/L.px));
       return;
      }
      return fase==='soltar'&&q.movido;
     }
     return false;
    }
    if(g.tecla==='seek'){
     if(!s.dentro)return false;
     if(fase==='inicio'||fase==='mover'){const t=tAt(e.clientX);if(t!==null)m.preseleccion(t);return}
     if(fase==='soltar'&&s.avance!=null){m.buscar(s.avance);return true}
     return false;
    }
    if(g.tecla==='volume'){
     if(fase==='inicio'||fase==='mover')m.volumen(volAt(e.clientX));
     return false;
    }
    if(g.tecla==='patronMenos'||g.tecla==='patronMas')return false;
    if(g.tecla==='lista'){
     if(fase==='inicio'){g.compu={desde:E.desde,movido:false};return}
     const q=g.compu;if(!q)return false;
     if(fase==='mover'){
      if(Math.abs(dy)>8)q.movido=true;
      if(q.movido){const fila=E.geo.fila*d.datos().marco[2];
       const total=lista(s).length;E.desde=cap(Math.round(q.desde-dy/fila),0,Math.max(0,total-6));m.pedir()}
      return;
     }
     return fase==='soltar'&&q.movido;
    }
    return false;
   },
   teclado(id,e){
    const s=m.vista(),t=m.leer();
    if(E.piel&&tecladoPiel(id,e,s))return;
    if(id==='lista'){
     const n={ArrowUp:E.sel-1,ArrowDown:E.sel+1,Home:0,End:lista(s).length-1,PageUp:E.sel-6,PageDown:E.sel+6}[e.key];
     if(n!==undefined){e.preventDefault();moverSel(n);return}
     if(e.key==='Enter'){e.preventDefault();activarFila(E.sel)}
     return;
    }
    if(id==='carpetas'){
     const k=E.lugarSel-1,n={ArrowUp:k%3?k-1:k,ArrowDown:k%3<2?k+1:k,ArrowLeft:k>=3?k-3:k,ArrowRight:k<3?k+3:k,Home:0,End:5}[e.key];
     if(n!==undefined){e.preventDefault();E.lugarSel=n+1;refrescar();return}
     if(e.key==='Enter'){e.preventDefault();abrirSeleccion()}
     return;
    }
    if((id==='seek'||id==='counter')&&s.dentro&&t.duracion){
     const n={ArrowRight:t.tiempo+10,ArrowUp:t.tiempo+10,ArrowLeft:t.tiempo-10,ArrowDown:t.tiempo-10,Home:0,End:Math.max(0,t.duracion-1)}[e.key];
     if(n!==undefined){e.preventDefault();m.buscar(cap(n,0,t.duracion))}
     return;
    }
    if((id==='patronMenos'||id==='patronMas')&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){e.preventDefault();patronPaso(e.key==='ArrowLeft'?-1:1)}
   },
   // La Biblioteca es el estante: el base la pide aquí en lugar de abrir su diálogo.
   estante(slots){
    const v=m.vista();
    E.slots=slots;E.pest=1;E.banco=false;
    if(v.item&&(v.item.aparato||'casetera')==='computadora')E.lugarSel=v.item.lugar;
    else if(!E.slots[E.lugarSel-1])E.lugarSel=(slots.findIndex(Boolean)+1)||E.lugarSel||1;
    refrescar();m.enfocar(keys.carpetas);
   },
  };
 },
});
})();
