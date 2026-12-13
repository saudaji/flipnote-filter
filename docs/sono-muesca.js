// Muesca de SONO: la lámina 05 en producto. Aparato de SONO (contrato en sono-aparatos.js).
// El soporte es una ficha propia (180 × 145 con la esquina derecha cortada y la mordida a un tercio del canto
// izquierdo). El estante es la guía de goma de la izquierda: las seis fichas del aparato en abanico, se elige ahí
// mismo (toque, arrastre o flechas), «+ ARCHIVOS» sobre el primer lugar vacío.
// Capas: base (cerámica, junta, rejillas, hombro, pozos de ranura y pantalla, aro con su rejilla, cordón y la guía
// vacía; una vez por tamaño), vidrio (el cristal, encima de lo que muestra la pantalla), fijo (base + la ficha
// asentada, las tres teclas y el abanico con su única etiqueta completa; al cambiar el estado) y por cuadro sólo lo
// que se mueve: la pantalla (hora, pista, tiempo y doce columnas del analizador del transporte), el índice del aro,
// la ficha que entra o sale de la ranura, la que se arrastra, la luz y el derrame de la pantalla y del testigo.
(() => {
'use strict';
const pi=Math.PI,tau=pi*2,cos=Math.cos,sin=Math.sin,cap=(v,a=0,b=1)=>Math.min(b,Math.max(a,v));
const dos=n=>String(n).padStart(2,'0');
// La tinta del soporte es el color de su ficha; un lugar vacío es una ficha en blanco.
const TINTA=['#ff5823','#49b19f','#4f78bd','#f3cf59','#9a6ca8','#9b9ba9'],BLANCA='#e6e2ce';
const hex=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16));
const mezcla=(a,b,t)=>{const p=hex(a),q=hex(b);return '#'+p.map((v,i)=>Math.round(v+(q[i]-v)*t).toString(16).padStart(2,'0')).join('')};
const nombre=(t,n)=>(String(t||'').toUpperCase().replace(/[^A-ZÑÁÉÍÓÚÜ0-9 .-]/g,' ').replace(/\s+/g,' ').trim()||'FICHA '+dos(n));
const origen=c=>c?.aparato||'casetera';
const colorDe=c=>c?(TINTA[c.tinta]||TINTA[0]):BLANCA;
// El lomo asentado en la ranura: la tinta 0 es el naranja de la lámina; las otras se derivan de su color.
const RANURA0={sombra:['#ff9f57','#ff5221','#dc3212','#8a2207'],filo:'#be310f',cara:['#ffb98b','#ff7446','#ff572d'],punto:'#672009',aro:'#ffbd93',tinta:'#40170a'};
function ranuraDe(c){
 if(c===TINTA[0])return RANURA0;
 const w='#ffffff',k='#000000';
 return {sombra:[mezcla(c,w,.3),c,mezcla(c,k,.14),mezcla(c,k,.46)],filo:mezcla(c,k,.25),cara:[mezcla(c,w,.45),mezcla(c,w,.18),c],
  punto:mezcla(c,k,.6),aro:mezcla(c,w,.55),tinta:mezcla(c,k,.75)};
}
const CARTA='M-84 -72.5H56L90 -38.5V67Q90 72.5 84 72.5H-84Q-90 72.5 -90 66V-9.15A15 15 0 0 0 -90 -39.15V-66Q-90 -72.5 -84 -72.5Z';
// Una sola proyección oblicua para el abanico (la de la lámina) y su inversa para saber qué ficha se toca.
const FAN=[.995,-.114,.076,.92],DET=FAN[0]*FAN[3]-FAN[1]*FAN[2];
const ALZA=26,ALZA_BLANCA=34,RECORRIDO=42;
// La letra a mano se pide a demanda la primera vez que un aparato la usa (un solo archivo para todos).
function pedirMano(listo){
 if(globalThis.sonoMano)return;
 let s=document.querySelector('script[data-sono-mano]');
 if(!s){s=document.createElement('script');s.src='./sono-mano.js';s.async=false;s.dataset.sonoMano='';document.head.append(s)}
 s.addEventListener('load',listo,{once:true});
}
function crear(canvas,m){
 const keys=m.teclas,vida=new AbortController();
 let g,Z,seed=744,night=false,transform,panel,geo,dens=2;
 const buffers=new Set(),patterns={},recortes={},paths=new Map();
 function cv(w,h){const c=Object.assign(document.createElement('canvas'),{width:w,height:h});buffers.add(c);return c}
 function release(c){if(c){buffers.delete(c);c.width=c.height=0}}
 const rand=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296);
 function scope(fn){g.save();fn();g.restore()}
 function turn(x,y,a,fn,k=1){scope(()=>{g.translate(x,y);g.rotate(a);g.scale(k,k);fn()})}
 function stops(q,c){c.forEach((v,i)=>Array.isArray(v)?q.addColorStop(...v):q.addColorStop(i/(c.length-1),v));return q}
 function grad(x,y,X,Y,...c){return stops(g.createLinearGradient(x,y,X,Y),c)}
 function V(y,h,...c){return grad(0,y,0,y+h,...c)}
 function H(x,w,...c){return grad(x,0,x+w,0,...c)}
 function R(x,y,r,...c){return stops(g.createRadialGradient(x,y,0,x,y,r),c)}
 function cone(x,y,a,...c){return g.createConicGradient?stops(g.createConicGradient(a,x,y),c):H(x-42,84,...c)}
 function paint(p,f,s,w=1){if(f){g.fillStyle=f;g.fill(p)}if(s){g.lineWidth=w;g.strokeStyle=s;g.stroke(p)}return p}
 function box(x,y,w,h,r,f,s,l){let p=new Path2D();r=Math.max(0,Math.min(w/2,h/2,r));p.moveTo(x+r,y);p.arcTo(x+w,y,x+w,y+h,r);p.arcTo(x+w,y+h,x,y+h,r);p.arcTo(x,y+h,x,y,r);p.arcTo(x,y,x+w,y,r);p.closePath();return paint(p,f,s,l)}
 const P=(d,...a)=>paint(new Path2D(d),...a);
 function oval(x,y,r,h,f,s,w){let p=new Path2D();p.ellipse(x,y,r,h,0,0,tau);return paint(p,f,s,w)}
 const dot=(x,y,r,...a)=>oval(x,y,r,r,...a);
 function line(x,y,X,Y,c,w=1){let p=new Path2D();p.moveTo(x,y);p.lineTo(X,Y);paint(p,null,c,w)}
 function arc(x,y,r,a,b,c,w){let p=new Path2D();p.arc(x,y,r,a,b);paint(p,null,c,w)}
 // Letras de FLIP: MÓDULO (peso 0,71, redondez 0,17) en la serigrafía y las etiquetas; PÍXEL en índices y serie.
 // PÍXEL es el dibujo de pixelart.js punto por punto, tal como lo lleva letras.js (ya cargado para SONO).
 const AX={peso:.71,redondez:.17};
 function stamp(t,x,y,height,c,align,limit,f,ax){
  const id=[t,f,ax.peso,ax.ancho,ax.redondez,ax.cursiva].join('|');
  if(!paths.has(id)){let b=flipTipos.mide(t,f,ax,100);paths.set(id,{b,p:flipTipos.traza(t,f,ax,100)})}
  const {b,p}=paths.get(id);if(!b.alto||!b.ancho)return;
  let sy=height/b.alto,sx=Math.min(sy,limit/b.ancho);
  scope(()=>{g.translate(x-(align==='center'?.5:align==='right'?1:0)*b.ancho*sx,y-height*.5);g.scale(sx,sy);g.translate(-b.x,-b.y);g.fillStyle=c;g.fill(p)})
 }
 function matrix(t,x,y,h,c,align='center',max=700){
  let px=h/5,a=Array.from(t,ch=>flipLetras.glifo('pixel',ch));
  let total=a.reduce((s,ch)=>s+(ch?.w||3)+1,-1),dx=Math.min(px,max/Math.max(total,1));
  let q=new Path2D(),u=0;for(let ch of a){if(ch)for(let i=0;i<ch.px.length;i+=2)q.rect(u+ch.px[i],ch.px[i+1],.93,.93);u+=(ch?.w||3)+1}
  scope(()=>{g.translate(x-total*dx*(align==='center'?.5:align==='right'?1:0),y-h/2);g.scale(dx,px);paint(q,c)})
 }
 function txt(t,x,y,s,c='#282720',a='left',b=700,font='',max=720){
  let group=(t+'').replaceAll('…','...').replaceAll('·','.').replaceAll('•','.');
  let width=Math.min(max,Math.max(s*.75,group.length*s*.69));
  if(font==='pixel')return matrix(group,x,y,s*.74,c,a,width);
  let heavy=Number(b)>=850;
  stamp(group,x,y,s*(/[a-z]/.test(group)?.84:.754),c,a,width,'MODULO',{...AX,peso:heavy?.87:b===400?.32:AX.peso,cursiva:0})
 }
 const mid=(t,x,y,s,c,b,font,max)=>txt(t,x,y,s,c,'center',b,font,max);
 function clip(p,fn){scope(()=>{g.clip(p);fn()})}
 function alpha(x,fn){scope(()=>{g.globalAlpha*=cap(x);fn()})}
 function shadow(fn,d=5,b=6,c='#211528ac'){scope(()=>{g.shadowOffsetY=d*Z;g.shadowOffsetX=d*.79*Z;g.shadowBlur=b*Z;g.shadowColor=c;fn()})}
 // Tres escalas: proyección de la lámpara, penumbra y oclusión al contacto.
 function cast(p,z=12,raised=false){
  const f=()=>paint(p,'#211c29');
  shadow(f,1.5*z,Math.max(3,1.17*z),night?'#0c1028af':'#37203686');
  shadow(f,z*.73,z*.49+1,'#21152891');
  if(!raised)shadow(f,Math.min(3.4,z*.35),Math.min(5,z*.36),'#190e20e0')
 }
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
 // Campo de altura aperiódico del plástico, la misma secuencia que la lámina. Cede el hilo cada 16 filas.
 function* material(kind){
  release(recortes[kind]?.carta?.c);release(recortes[kind]?.tecla?.c);delete recortes[kind];
  const w=1970,h=1130,a=cv(w,h),c=a.getContext('2d'),prev=new Float32Array(w);
  let state=4868+kind.length*69;
  const rnd=()=>((state=(1664525*state+1013904223)>>>0)/4294967296);
  Float32Array.from({length:h*2},()=>rnd()-.5);
  for(let y0=0;y0<h;y0+=16){
   const rows=Math.min(16,h-y0),data=c.createImageData(w,rows),v=data.data;
   let j=0;
   for(let y=y0;y<y0+rows;y++){rnd();let left=0;
    for(let x=0;x<w;x++){
     let n=rnd()+rnd()-1,z=n*.32+(n<-.74?-.48:0),l=n*18;
     let u=(z-left)*.85+(z-prev[x])*.67;prev[x]=left=z;
     let tone=126+l-96*u+65*Math.max(0,-u-.27);
     v[j++]=tone;v[j++]=tone;v[j++]=tone;v[j++]=255}}
   c.putImageData(data,0,y0);
   yield;
  }
  patterns[kind]=a
 }
 // Tras hornear, del plástico quedan dos recortes ajenos entre sí: el de la ficha (coordenadas propias de la
 // ficha) y el de las tres teclas. Cada textura muestrea un solo recorte.
 function texture(p,kind='abs',alpha=.15,cual){
  scope(()=>{g.globalAlpha*=Math.min(.95,alpha*1.25);g.globalCompositeOperation='soft-light';
   const r=cual&&recortes[kind]?.[cual],src=r?r.c:patterns[kind];if(!src)return;
   const mm=new DOMMatrix().translate(-185,-136).scale(.56);if(r)mm.translateSelf(r.x,r.y);
   let t=g.createPattern(src,'no-repeat');t.setTransform(mm);paint(p,t)})
 }
 const muestra=(x,y)=>[(x+185)/.56,(y+136)/.56];
 function recortar(kind,cual,[x0,y0,x1,y1]){
  const src=patterns[kind];if(!src)return;
  x0=Math.max(0,Math.floor(x0)-8);y0=Math.max(0,Math.floor(y0)-8);x1=Math.min(src.width,Math.ceil(x1)+8);y1=Math.min(src.height,Math.ceil(y1)+8);
  const c=cv(x1-x0,y1-y0);c.getContext('2d').drawImage(src,-x0,-y0);
  (recortes[kind]||(recortes[kind]={}))[cual]={c,x:x0,y:y0};
 }
 function* luz(){
  let c=cv(778,484),t=c.getContext('2d'),d=t.createImageData(c.width,c.height),buf=d.data,k=0;
  // Luz lateral de ventana, penumbra del marco y relleno frío. Coeficientes de iluminación por canal.
  for(let y=0;y<c.height;y++){
   if(y%12===0)yield;
   for(let x=0;x<c.width;x++){
    let u=x*1.5-231,v=y*1.5-190,diag=u-.51*v;
    const key=1/(1+((u+104)**2+(v+85)**2)/910000),cool=.23+.13*cap((u+v)/930);
    let pen=1-.49*cap((diag-467)/125)-.31*cap((-diag-85)/85);
    pen*=1-.45*cap(1-Math.abs(diag-587)/29);
    let s=key*pen;
    buf[k++]=Math.min(255,255*(.62*cool+1.04*s));buf[k++]=Math.min(255,255*(.82*cool+.89*s));buf[k++]=Math.min(255,255*(1.12*cool+.68*s));buf[k++]=255
   }
  }
  t.putImageData(d,0,0);campo=c
 }
 function sprite(w,h,escala,fn){
  const c=cv(Math.ceil(w*escala),Math.ceil(h*escala)),old=g,z=Z;
  g=c.getContext('2d');Z=escala;g.scale(c.width/w,c.height/h);
  try{fn()}finally{g=old;Z=z}
  return c
 }
 function sun(x,y){return cone(x,y,-1.95,'#fffffb','#a4a5a6','#575a5a','#c6ced4','#fbfaf5','#9b9a97','#545457','#d3d8db','#fffffb')}
 function well(x,y,w,h,r=6,col='#111315'){
  box(x,y+.8,w,h,r,'#ffffff99');box(x,y,w,h,r,V(y,h,'#0b0c0d','#44413e','#0b0907','#696860'));
  return box(x+1.8,y+2,w-3.6,h-4,r-1,col,'#0009',1.2)}
 function screw(x,y,r=4,black=false){
  dot(x,y+.7,r+1.2,'#ffffff80');dot(x,y,r+1.3,'#161715');dot(x,y,r,black?V(y-r,2*r,'#6f7475','#191c1c'):sun(x,y),'#131311',.4)
  turn(x,y,(x+y)%5,()=>{for(let i of [0,pi/2])turn(0,0,i,()=>{line(-r*.65,.4,r*.65,.4,'#fff9',r*.39);line(-r*.65,0,r*.65,0,'#100f0f',r*.37)})})}
 function wear(x,y,rx,ry){
  // El pulgar pule una elipse descentrada. Las rayas cortas sólo viven en el área de contacto.
  turn(x,y,-.19,()=>{g.scale(rx,ry);oval(0,0,1,1,R(-.16,-.2,1.15,'#fffff535','#fff8d807','#fff0'));
  let n=Math.abs(x+y)+1;
  for(let i=0;i<31;i++){
  let a=Math.sin(i*2.7+n)*.59,b=Math.sin(8*i-n)*.56;
  line(a,b,a+.06+.09*cos(n-i),b-.07*sin(n),i%3?'#fffbe12b':'#0b07091f',.012)
  }})
 }
 function icon(t,x,y,c,k=1){turn(x,y,0,()=>{
  if(t==='play')P('M-6 -8L7 0L-6 8Z',c);
  else{if(t==='prev')g.scale(-1,1);P('M-7 -7L4 0L-7 7Z M4 -7H7V7H4Z',c)}
 },k)}
 function key(x,y,w,h,t,kind,down=false,k=.9){
  let [a,b,c,d,ink]={red:['#ffab67','#ff622e','#da3613','#812405','#fffbe0'],ice:['#fff','#e3e9ef','#bac3ce','#677481','#0f212f']}[kind];
  let cut=down?Math.min(h*.22,11):1,top=y+cut+1,hh=h-(down?cut+6:13);
  let p=well(x,y,w,h,5,'#191822');
  clip(p,()=>{
  if(down)for(let u of [x+w*.21,x+w*.78])box(u,y+3,4,11,.7,H(u,4,'#373036','#655455','#16141e'));
  if(!down)shadow(()=>box(x+2,y+2,w-4,h-4,4,d),3.2,2.7);
  box(x+2,top,w-4,h-cut-3,4,H(x,w,c,d,d,d));
  box(x+4,top+hh-2,w-8,Math.max(2,h-hh-cut-2),2,V(top+hh-2,8,c,d));
  let face=box(x+2.7,top,w-6.4,hh,4,grad(x,y,x+w*.17,y+h,a,[.23,b],c));texture(face,'abs',.29,'tecla');
  relief(face,x,top,w,hh,1.3);
  clip(face,()=>{wear(x+w*.45,top+hh*.53,Math.min(w*.4,28),hh*.43)
  icon(t,x+w/2,top+hh/2+.5,ink,k);
  if(t==='play'){let old=seed;seed=491;
  for(let i=0;i<22;i++){let X=x+w/2-6+rand()*10,Y=top+hh/2+rand()*9-5;line(X,Y,X+rand()*1.8,Y-.37,b,.48)}seed=old}
  });
  if(down)inset(x+1,y+1,w-2,h-2,4,cut*1.11);
  });
  if(!down)line(x+6,top+.9,x+w*.72,top+.9,'#ffffff92',.7);
  grit(x+4,y+2,w-8,2,5)
 }
 function digits(s,x,y,h,c,off='#ffffff13'){
  let u=h/20;turn(x,y,0,()=>{g.shadowBlur=Z*3.3;g.shadowColor=c;let mm=0;for(let a of s){
  if(a===':'){for(let y of [6,14])dot(mm+2,y,1.15,c);mm+=6;continue}
  let set=['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg'][+a]||'';
  ;[[1,0,0],[11,1,1],[11,11,1],[1,20,0],[0,11,1],[0,1,1],[1,10,0]].forEach(([x,y,v],i)=>turn(x+mm,y,v?pi/2:0,()=>P('M0 0L1 -1H8L9 0L8 1H1Z',set.includes('abcdefg'[i])?c:off)));mm+=15}},u)}
 function emission(x,y,w,h,clr,strength,reach,shape=3){
  let p=box(x,y,w,h,shape);
  scope(()=>{g.globalCompositeOperation='screen';g.globalAlpha=cap(strength);
  g.shadowBlur=reach*Z;g.shadowColor=clr;paint(p,null,clr,Math.max(2.4,reach*.18))})
 }
 function glass(x,y,w,h,r=4,strength=1){
  let p=box(x,y,w,h,r);clip(p,()=>{
  inset(x,y,w,h,r,Math.min(10,h*.075));
  alpha(strength,()=>{
  const drift=night?-.08:.032;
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
 function seam(x,y,u,v){
  let dx=x===u?1.2:0,dy=y===v?1.2:0;
  line(x+dx,y+dy,u+dx,v+dy,'#fffbe395',1.1);
  line(x,y,u,v,'#19151ec1',1.25)
 }
 function grille(x,y,w,h,step=6){
  if(w<9||h<7)return;
  let n=Math.floor(w/step),mm=Math.floor(h/step),l=x+(w-(n-1)*step)/2,t=y+(h-(mm-1)*step)/2;
  const holes=new Path2D();
  for(let j=0;j<mm;j++)for(let i=0;i<n-(j%2);i++){
   let a=l+(i+(j%2)*.5)*step,b=t+j*step;
   holes.moveTo(a+step*.255,b);holes.arc(a,b,step*.255,0,tau)
  }
  scope(()=>{g.translate(.4,1);paint(holes,'#fffcec84')});
  paint(holes,'#1b1a22','#44373799',.57)
 }
 // ── La cerámica hasta el corte ──
 function skin(colors,power){
  let {x,y,ew:w,eh:h}=geo;
  const face=box(x-3,y-3,w+6,h+6,0,grad(x,y,x+w*.47,y+h*1.16,...colors));
  scope(()=>{
   let t=g.createPattern(patterns.abs,'no-repeat');
   t.setTransform(new DOMMatrix().translate(x-4,y-4).scale((w+9)/1970,(h+9)/1130));
   g.globalCompositeOperation='soft-light';g.globalAlpha=power;paint(face,t)
  });
  // El pulido llega hasta el corte de la pantalla. No hay esquinas flotantes.
  box(x,y,w,4,0,V(y,4,'#ffffe7a1','#fff0'));
  box(x,y,3,h,0,H(x,3,'#fffee78a','#fff0'));
  box(x+w-5,y,5,h,0,H(x+w-5,5,'#15112700','#15112792'));
  box(x,y+h-6,w,6,0,V(y+h-6,6,'#110e2400','#110e249e'))
 }
 function part(fn){
  const old=Z;Z*=geo.scale;
  try{scope(()=>{g.translate(geo.dx,geo.dy);g.scale(geo.scale,geo.scale);fn()})}finally{Z=old}
 }
 // Hombro del lector, rejilla, tornillos, serigrafía, pozos de la ranura y de la pantalla.
 function lector(){
  let shoulder=new Path2D('M254 13H452Q491 13 505 47L518 72Q527 91 560 91H702');
  scope(()=>{g.translate(0,1.6);paint(shoulder,null,'#fff',2.6)});
  paint(shoulder,null,'#797b73',1.4);
  grille(528,25,149,39,5.6);
  screw(267,34,3.4);screw(678,76,3.4);
  txt('SONO',294,34,13,'#252928','left',900);txt('M  /  0 1',453,34,11,'#333635','right',600,'pixel')
  well(270,68,208,27,11)
  inset(270,68,208,27,11,12)
  well(269,102,209,111,18)
  box(275,108,197,98,13,'#101616')
  for(let j=0;j<9;j++)box(354+j*5,300,2,5,1,'#85847c')
 }
 // Aro fresado. Al fondo del hueco se ve la rejilla interna, hundida en una garganta. Su índice va por cuadro.
 function aro(){
  dot(585,199,63,'#1b1c24');
  dot(585,202,52,H(533,104,'#070b12','#4c4e4e','#1d2128','#15121b'),'#0d0f17',2);
  let driver=dot(585,204,45,R(581,198,49,'#62696b','#252c2e','#15141b'));
  clip(driver,()=>{
   grille(539,157,93,94,4.1);
   dot(585,202,48,R(585,214,51,'#07081200','#0a0912ac','#06071a'));
   arc(585,204,44,0,pi,'#91948a',1.1)
  });
  arc(585,202,49,.45,2.18,'#ebeddd72',1);
  let x=585,y=204;
  shadow(()=>dot(x,y,94,null,'#61615a',27),2,4);
  dot(x,y-1,94,null,V(96,216,'#fffff7','#e2e3d9','#bbbdb4'),26);
  dot(x,y-1,106,null,V(97,211,'#fff','#8a8a81'),1);
  dot(x,y,102,null,'#8b8e87',.7)
  for(let i=0;i<60;i++)turn(x,y,i*tau/60,()=>line(0,-101,0,i%5?-97:-93,i===5?'#f43c0c':'#343638',i%5?.68:1.8))
  shadow(()=>dot(x,y,72,null,'#161523',38),10,8,'#241f34c4')
  dot(x,y-3,72,null,sun(x,y),35)
  for(let i=0;i<144;i++)turn(x,y-3,i*tau/144,()=>line(0,-89,0,-82,'#191b1c99',1.1))
  let a=cone(x,y,1,'#fbfcf8','#a4a8a5','#dadeda','#fafcf9','#969a96','#dfe0de','#fbfcf8')
  dot(x,y-6,69,null,a,26);for(let r=57;r<82;r+=.7)arc(x,y-6,r,0,tau,'#41474844',.23)
  wear(530,156,12,10);dot(x,y-6,55,null,'#303337',3.2);dot(x,y-6,53,null,'#eeede8',.9)
  mid('V O L',584,78,10,'#292e2c')
  turn(624,321,0,()=>{mid('P 04 / 12',0,.65,8,'#fffffa',600,'pixel');mid('P 04 / 12',0,-.2,8,'#4b4d4a',600,'pixel')})
  // El lazo descansa dentro de la canaleta, incluso con la pantalla al ras.
  dot(281,311,8,sun(281,311));dot(281,311,5,'#403b3c');
  let cord='M281 311C288 332 330 329 346 321C362 313 339 308 322 317Q294 331 281 311';
  shadow(()=>P(cord,null,'#702d1e',6.5),3,3);
  P(cord,null,'#fb541e',4.7);scope(()=>{g.setLineDash([1.4,2]);P(cord,null,'#ffe1aa',1.2)})
  turn(295,322,.33,()=>box(-5,-6,10,12,3,H(-5,10,'#282930','#565661','#16141b')))
 }
 // Las fichas salen de un pozo de goma integrado a la izquierda o bajo el lector; el carro corre en dos guías.
 function guiaVacia(){
  const {tx,ty,tw,th,kf,tall}=geo;
  let trough=well(tx,ty,tw,th,21,'#353738');
  clip(trough,()=>{
   texture(trough,'abs',.55);
   for(let x of [tx+8,tx+tw-13])box(x,ty+12,5,th-24,2,H(x,5,'#181921','#777971','#14141b'))
   let travel=(th-kf*(tall?262:321))*.5;
   for(let u of [-1,1]){
    let x=tx+tw*(.5+.125*u);
    box(x-4,ty+2,8,th-4,2,H(x-4,8,'#14141a','#13151c','#65686c','#171b20'));
    box(x-1.1,ty+3,2.2,th-6,1,H(x-1.1,2.2,'#414044','#c1c3bb','#474341'))
   }
   if(travel>21){
    for(let v of [-1,1]){
     let x=tx+tw*.32,y=ty+th/2+v*(th*.5-travel+11)-6;
     shadow(()=>box(x,y,tw*.36,12,4,V(y,12,'#616464','#292b2e','#101218')),3,3);
     box(x+tw*.16,y+4,tw*.04,3,1,v===1?'#ff5c22':'#858583')
    }
   }
   inset(tx+1,ty+1,tw-2,th-2,20,14)
  })
 }
 // La tinta azul de la mano sobre el título real; la escala es la del dibujo en ese punto (píxeles CSS por unidad).
 // La semilla es la del lugar: la misma ficha se escribe igual en la guía, en la mano y en la ranura.
 const semillaDe=lugar=>lugar>1?'98-'+(lugar-1):'98';
 const rotulos={};
 function tinta(titulo,x,y,w,h,lugar,clave){
  const M=globalThis.sonoMano;
  if(!M)return null;
  const t=g.getTransform(),escala=Math.sqrt(Math.abs(t.a*t.d-t.b*t.c))/dens;
  const r=M.rotulo(titulo,{x,y,ancho:w,alto:h},semillaDe(lugar),{escala:+escala.toFixed(3),renglones:2});
  scope(()=>{g.lineCap=g.lineJoin='round';const a=g.globalAlpha;
   for(const q of r.trazos){g.globalAlpha=a*q.opacidad;paint(new Path2D(q.d),null,'#173451',q.grosor)}});
  rotulos[clave]={texto:r.texto,ojo:+r.ojo.toFixed(2),renglones:r.renglones,recortado:r.recortado};
  return r;
 }
 // La ficha (hoja de la mano y lámina de la guía): canto con su espesor, perforaciones con el índice del lugar
 // encendido, etiqueta con el título a mano en la banda alta (se lee incluso en el carro cerrado), número del lugar
 // y palabra de serie impresos, franja de la tinta alineada con el retén, código, pista de contactos protegida y el
 // número en PÍXEL sobre el lomo. Sólo una etiqueta completa (la de delante o la de la ranura); las tapadas no
 // enseñan texto.
 const SERIE=['L U Z','E C O','S U R','A I R E','M A R','S O L'];
 function card(n,c,z,etiqueta){
  const face=new Path2D(CARTA);
  cast(face,z,z>12);
  for(let i=6;i>=0;i--){
  scope(()=>{g.translate(0,i);paint(face,i===3?'#33262c':i===1?'#e7c997':'#503e37')})}
  scope(()=>{g.translate(0,-4);let p=P(CARTA,c,'#121616af',1);texture(p,'abs',.31,'carta');relief(p,-89,-72,180,145,2)
  clip(p,()=>{
  P('M-82 63H84V-36L53 -67H-84V-43',null,'#35271e66',1.4);box(-88,-70,179,20,2,'#fff4');line(-89,-51,89,-51,'#1115',1)
  for(let i=0;i<6;i++)dot(-69+14*i,-61,3.2,i===n?'#fff7e6':'#222625','#ffffff99',.8)
  box(-74,-43,129,98,4,'#f7f5df','#342514aa',1);
  box(16,-16,12,71,0,c);
  line(-73,-16,54,-16,'#9b9267',.64);
  if(etiqueta){
   turn(-70,-42,-.012,()=>tinta(etiqueta.titulo,0,0,121,24,etiqueta.lugar,etiqueta.clave));
   txt(dos(n+1),-67,10,41,'#202426','left',900,'MODULO',73);
   txt(SERIE[n%6],-63,43,8.2,'#262729','left',800,undefined,73);
  }
  for(let i=0;i<5;i++)box(34+i*2.6,4+i%2*3,1.25,36-i%2*5,0,'#3e423b');
  box(60,-20,17,70,2,'#141819')
  for(let i=0;i<8;i++)box(63,-16+i*8,11,4,1,H(63,11,'#946227','#ffdd8a','#886338'))
  line(-87,-70,55,-70,'#fffc',1.4);line(56,-70,88,-38,'#fff3ca',1.35);txt(dos(n+1),48,-61,10,'#202123','right',700,'pixel')
  })
  })
 }
 function etiquetaDe(c,lugar,clave='guia'){
  return c?{titulo:c.titulo,lugar,clave}:{titulo:'',lugar,clave};
 }
 // El lomo asentado se ve por la ranura: tinta de la ficha, índice del lugar encendido, franja que continúa el
 // retén y el número del lugar.
 function asentada(c){
  const r=ranuraDe(colorDe(c)),i0=(c.lugar||1)-1;
  shadow(()=>box(283,50,180,36,5,V(50,36,...r.sombra),r.filo,1),3,4)
  box(285,51,176,19,4,V(51,19,...r.cara));line(288,52,456,52,'#fff9',.85)
  for(let i=0;i<6;i++)dot(304+i*14,61,3.3,i===i0?'#fffccb':r.punto,r.aro,.7)
  box(388,51,12,44,0,'#fcf7dd')
  txt(dos(c.lugar),446,61,11,r.tinta,'right',800,'pixel')
 }
 // La ficha sobre la guía de la ranura (la pose del ritual de la lámina) y su recorrido hasta el retén: p = 0
 // con la mordida sobre la guía, p = 1 asentada.
 function enRanura(c,p,a=1){
  alpha(a,()=>{
   g.save();g.clip(box(253,0,246,83,2));
   turn(370,52+RECORRIDO*p,.039,()=>{g.transform(1,.016,.045,.58,0,0);card(c.lugar-1,colorDe(c),22,etiquetaDe(c,c.lugar,'ranura'))});
   line(276,81,470,81,'#362929',3);
   g.restore()
  });
 }
 // ── Medidas ──
 function medir(){
  const rect=canvas.getBoundingClientRect(),css=getComputedStyle(canvas);
  const edge=name=>Math.max(0,parseFloat(css.getPropertyValue('--'+name))||0);
  const width=Math.max(1,rect.width),height=Math.max(1,rect.height);
  const left=edge('izq'),right=edge('der'),top=edge('arriba'),bottom=edge('abajo');
  const aw=Math.max(1,width-left-right),ah=Math.max(1,height-top-bottom);
  return {width,height,left,top,aw,ah,vertical:aw/ah<1.23}
 }
 // Horizontal: la guía ocupa el 35,4 % izquierdo. Vertical: la guía pasa abajo y el abanico se abre a lo ancho.
 function layout(){
  const p=panel,tall=p.vertical,k=tall?Math.min(p.aw/468,p.ah/593):Math.min(p.aw/704,p.ah/350);
  const W=p.aw/k,ht=p.ah/k,split=tall?0:W*.354,upper=tall?Math.min(ht*.54,W*.795):ht;
  const ax=split,aw=W-split,scale=Math.min(aw/452,upper/337);
  const tx=9,ty=tall?upper+9:9,tw=(tall?W:split)-18,th=(tall?ht-upper:ht)-18;
  geo={k,W,ht,tall,x:-p.left/k,y:-p.top/k,ew:p.width/k,eh:p.height/k,split,upper,ax,aw,scale,
   dx:ax+aw/2-476*scale,dy:upper/2-168*scale,spareX:aw/2-226*scale,spareY:upper/2-168.5*scale,
   tx,ty,tw,th,kf:Math.min((tw-6)/(tall?402:245),(th-5)/(tall?262:321)),sx:tall?53:16,sy:tall?-23:-37};
  transform=[dens*k,0,0,dens*k,dens*p.left,dens*p.top];Z=k*dens;
  const L=(x,y,w,h,color,S,r,curve)=>({x:geo.dx+x*scale,y:geo.dy+y*scale,w:w*scale,h:h*scale,color,S,r:r*scale,curve:curve*scale});
  geo.pantalla=L(274,107,199,100,'#75f6d4',.26,32,15);
  geo.testigo=L(300,58,9,6,'#ff6237',.504,10,4);
  zonaArchivos=null;colocarTeclas();
 }
 const enPanel=(x,y)=>[geo.dx+x*geo.scale,geo.dy+y*geo.scale];
 const caja=(x,y,w,h)=>({x:geo.dx+x*geo.scale,y:geo.dy+y*geo.scale,w:w*geo.scale,h:h*geo.scale});
 function colocarTeclas(){
  const z=zonaArchivos||caja(262,0,216,100);
  m.colocar({guia:{x:geo.tx,y:geo.ty,w:geo.tw,h:geo.th},ficha:caja(262,0,216,100),prev:caja(271,232,56,60),play:caja(331,232,86,60),
   next:caja(421,232,56,60),counter:caja(269,102,209,111),volume:caja(479,98,212,212),archivos:z},{left:panel.left,top:panel.top,k:geo.k});
 }
 // ── El abanico ──
 let fichas=Array(6).fill(null),fichasListas=false,cargaFichas=0,versionFichas=0;
 let elegida=null,cursor=1,cursorVisible=false,arrastre=null,zonaArchivos=null;
 function lugarDentro(v){return v.item&&origen(v.item)==='muesca'&&v.paso>0?v.item.lugar:0}
 // Posiciones: las fichas que no están en la ranura ni en la mano, de delante (la de número menor) hacia atrás.
 // Con cinco, las de la lámina (n = −2…2); con seis se reparten en el mismo recorrido.
 function abanico(v){
  const fuera=lugarDentro(v),lugares=[1,2,3,4,5,6].filter(l=>l!==fuera),N=lugares.length,paso=N>1?4/(N-1):0;
  const blanca=!v.item?fichas.findIndex(c=>!c)+1:0;
  const pos=lugares.map((lugar,j)=>{
   const alza=Math.max(lugar===elegida?ALZA:0,lugar===blanca&&j>0?ALZA_BLANCA:0);
   return {lugar,j,n:(j-(N-1)/2)*paso,alza};
  });
  return {pos,blanca,firma:pos.map(q=>q.lugar+':'+q.alza).join(',')+'|'+(arrastre?.lugar||0)+'|'+versionFichas};
 }
 // De unidades de la ficha (lx, ly) en la posición n del abanico a unidades del frente, y al revés.
 function aPanel(n,lx,ly,alza=0){
  const fx=n*geo.sx+.99*lx,fy=n*geo.sy+.99*(ly-alza);
  return [geo.tx+geo.tw/2+geo.kf*(FAN[0]*fx+FAN[2]*fy),geo.ty+geo.th/2+geo.kf*(FAN[1]*fx+FAN[3]*fy)];
 }
 function deAbanico(u,v){
  const X=(u-geo.tx-geo.tw/2)/geo.kf,Y=(v-geo.ty-geo.th/2)/geo.kf;
  return [(FAN[3]*X-FAN[2]*Y)/DET,(-FAN[1]*X+FAN[0]*Y)/DET];
 }
 function unidades(x,y){
  const r=canvas.getBoundingClientRect();
  return [(x-r.left-panel.left)/geo.k,(y-r.top-panel.top)/geo.k];
 }
 // La ficha que queda bajo un punto del frente: la de más adelante gana.
 function fichaEn(u,v){
  if(!geo)return null;
  const [X,Y]=deAbanico(u,v);
  for(const q of abanico(m.vista()).pos){
   if(q.lugar===arrastre?.lugar)continue;
   const px=(X-q.n*geo.sx)/.99,py=(Y-q.n*geo.sy)/.99+q.alza;
   if(px>=-90&&px<=90&&py>=-76.5&&py<=78.5)return q.lugar;
  }
  return null;
 }
 // Centro de lo que se ve de cada ficha (la etiqueta en la de delante; el lomo, alzado o no, en las tapadas).
 function centros(v){
  const {pos}=abanico(v),out={};
  for(const q of pos){
   const delante=pos[q.j-1];
   let ly=10;
   // Borde superior de la de delante, en coordenadas de ésta: lo que queda entre su borde y el propio se ve.
   if(delante){const tope=q.alza+(delante.n-q.n)*geo.sy/.99-76.5-delante.alza;ly=(-76.5+Math.min(tope,40))/2}
   out[q.lugar]=aPanel(q.n,-9.5,ly,q.alza);
  }
  return out;
 }
 function dibujarAbanico(v,ab){
  const {tx,tw,ty,th,kf}=geo;
  scope(()=>{
   const old=Z;Z*=kf;
   try{
    g.translate(tx+tw*.5,ty+th*.5);g.scale(kf,kf);g.transform(...FAN,0,0);
    for(let j=ab.pos.length-1;j>=0;j--){
     const q=ab.pos[j];if(q.lugar===arrastre?.lugar)continue;
     const c=fichas[q.lugar-1];
     // La alzada pierde el contacto cerrado: su sombra se aleja como la de una pieza en el aire.
     turn(q.n*geo.sx,q.n*geo.sy,0,()=>{g.translate(0,-q.alza);card(q.lugar-1,colorDe(c),q.alza?13:5.5,j===0?etiquetaDe(c,q.lugar):null)},.99)
    }
   }finally{Z=old}
  });
 }
 // La ficha arrastrada fuera de la guía: la misma proyección, más alta, bajo el dedo.
 function dibujarArrastre(){
  if(!arrastre)return;
  const {kf}=geo,c=fichas[arrastre.lugar-1];
  scope(()=>{
   const old=Z;Z*=kf;
   try{g.translate(arrastre.u-arrastre.ou,arrastre.v-arrastre.ov);g.scale(kf,kf);g.transform(...FAN,0,0);
    turn(0,0,0,()=>card(arrastre.lugar-1,colorDe(c),16,etiquetaDe(c,arrastre.lugar,'mano')),.99)}finally{Z=old}
  });
 }
 function cajaArrastre(a){
  const s=geo.kf,x=a.u-a.ou,y=a.v-a.ov;
  return [x-110*s,y-100*s,x+145*s,y+140*s];
 }
 function sobreRanura(u,v){
  const x=(u-geo.dx)/geo.scale,y=(v-geo.dy)/geo.scale;
  return x>=236&&x<=512&&y>=-40&&y<=140;
 }
 function sobreGuia(u,v){return u>=geo.tx-6&&u<=geo.tx+geo.tw+6&&v>=geo.ty-6&&v<=geo.ty+geo.th+6}
 function cargarFichas(){
  const turno=++cargaFichas;
  flipSonoEstante.de('muesca').lista().then(l=>{
   if(fin||turno!==cargaFichas)return;
   const firma=f=>f.map(c=>c?[c.lugar,c.rev,c.titulo,c.tinta,c.pistas.length,c.temporal?1:0].join(':'):'').join('|');
   if(!fichasListas||firma(l)!==firma(fichas)){fichas=l;fichasListas=true;versionFichas++;etiquetaGuia();m.pedir()}
  },()=>{fichasListas=true});
 }
 // ── Hornear ──
 const capas={};
 function capa(nombre,x0,y0,x1,y1){
  const w=Math.round(panel.width*dens),h=Math.round(panel.height*dens);
  const pts=[[x0,y0],[x1,y1]].map(([x,y])=>[x*transform[0]+transform[4],y*transform[3]+transform[5]]);
  const ax=Math.max(0,Math.floor(Math.min(pts[0][0],pts[1][0]))),ay=Math.max(0,Math.floor(Math.min(pts[0][1],pts[1][1])));
  const bx=Math.min(w,Math.ceil(Math.max(pts[0][0],pts[1][0]))),by=Math.min(h,Math.ceil(Math.max(pts[0][1],pts[1][1])));
  release(capas[nombre]?.c);
  return capas[nombre]={c:cv(Math.max(1,bx-ax),Math.max(1,by-ay)),x:ax,y:ay};
 }
 function usar(c,dx=0,dy=0){g=c.getContext('2d');g.setTransform(transform[0],0,0,transform[3],transform[4]-dx,transform[5]-dy)}
 function copiar(c,x=0,y=0){scope(()=>{g.resetTransform();g.drawImage(c,x,y)})}
 let base,fijo,campo,noche,nocheFirma='',contador,rotulo='',focos={},recipe,ready=false,fin=false,suspendido=false;
 let last={},cuadros=0,horneados=0,tPrevio=0,minuto=0,anim=null,deslizar=null,desde=null,previo={paso:0,item:null};
 let ultimaRev,volumenPrevio=null;
 const barras=new Float32Array(12);let espectro=null;
 function vidrio(){
  const [x0,y0]=enPanel(262,95),[x1,y1]=enPanel(485,220);
  const e=capa('vidrio',x0,y0,x1,y1);usar(e.c,e.x,e.y);part(()=>glass(274,107,199,100,15,.8));
  e.noche=night;
 }
 function* piezas(){
  for(const id of ['pantalla','testigo']){
   const l=geo[id],pad=2*l.r;
   release(focos[id]?.img);
   const img=sprite(l.w+2*pad,l.h+2*pad,Math.min(2,Z),()=>{
    emission(pad,pad,l.w,l.h,l.color,l.S,l.r,l.curve);
    alpha(l.S*.49,()=>line(pad+l.curve,pad+l.h+3,pad+l.w-l.curve,pad+l.h+3,l.color,1.35))
   });
   focos[id]={pad,img};
   yield;
  }
 }
 function* preparar(){
  if(!patterns.abs)yield* material('abs');
  if(!campo)yield* luz();
  seed=744;night=false;
  g=base.getContext('2d');g.setTransform(...transform);
  skin(['#fffef8','#eeefe8','#dadcd6','#babbb4'],.27);yield;
  const {split,upper,ax,aw,spareX,spareY,W,x:left,y:top,ew,eh,tall}=geo;
  if(tall)seam(left,upper,left+ew,upper);else seam(split,top,split,top+eh);
  if(spareX>21)for(let x of [ax+6,W-spareX+1])grille(x,upper*.27,spareX-9,upper*.46,5.5);
  if(spareY>22)for(let y of [5,upper-spareY+1])grille(ax+aw*.18,y,aw*.64,spareY-8,5.5);
  yield;
  part(lector);yield;
  part(aro);yield;
  guiaVacia();yield;
  vidrio();yield;
  yield* piezas();
  // Tras hornear: del plástico sólo quedan el recorte de la ficha y el de las tres teclas.
  recortar('abs','carta',[...muestra(-90,-76.5),...muestra(90,79.5)]);
  recortar('abs','tecla',[...muestra(271,232),...muestra(477,293)]);
  release(patterns.abs);delete patterns.abs;
 }
 const canal=new MessageChannel();
 let pendiente=false;
 function encolar(){
  if(pendiente||fin||suspendido||!recipe)return;
  pendiente=true;canal.port2.postMessage(0)
 }
 function hornear(){
  pendiente=false;
  if(fin||suspendido||!recipe)return;
  const start=performance.now();
  do{if(recipe.next().done){recipe=null;ready=true;horneados++;m.pedir();return}}while(performance.now()-start<3);
  encolar()
 }
 canal.port1.onmessage=hornear;
 function redimensionar(){
  if(fin||suspendido)return;
  const p=medir();
  if(panel&&['width','height','left','top','aw','ah'].every(k=>p[k]===panel[k]))return;
  panel=p;ready=false;last={};
  const quedan=new Set([campo,...Object.values(patterns),...Object.values(recortes).flatMap(r=>Object.values(r).map(q=>q.c))]);
  for(const c of buffers)if(!quedan.has(c))release(c);
  for(const k in capas)delete capas[k];
  focos={};
  dens=Math.min(3,Math.max(2,devicePixelRatio),Math.sqrt(4200000/(p.width*p.height)));
  const w=Math.round(p.width*dens),h=Math.round(p.height*dens);
  base=cv(w,h);fijo=cv(w,h);noche=null;nocheFirma='';contador=null;rotulo='';
  layout();
  // El plástico se vuelve a generar entero para la cerámica del nuevo tamaño.
  if(!patterns.abs){for(const r of Object.values(recortes.abs||{}))release(r.c);delete recortes.abs}
  recipe=preparar();encolar()
 }
 // ── Por estado ──
 const TECLAS={prev:[271,232,56,60,'prev','ice'],play:[331,232,86,60,'play','red'],next:[421,232,56,60,'next','ice']};
 function tecla(id,abajo){const [x,y,w,h,t,kind]=TECLAS[id];key(x,y,w,h,t,kind,abajo,id==='play'?1.2:.9)}
 function estatico(s,e){
  usar(fijo);copiar(base);
  part(()=>{
   if(e.asentada)asentada(s.item);
   for(const id in TECLAS)tecla(id,e.teclas[id]);
   if(e.quieta)enRanura(s.item,0);
  });
  dibujarAbanico(s,e.abanico);
  const z=zonaDe(s,e.abanico);
  if(JSON.stringify(z)!==JSON.stringify(zonaArchivos)){zonaArchivos=z;colocarTeclas()}
 }
 // «+ ARCHIVOS» sobre la etiqueta del primer lugar vacío (alzado si queda tapado). Estante lleno: sobre la ranura.
 function zonaDe(s,ab){
  if(!ab.blanca)return caja(262,0,216,100);
  const q=ab.pos.find(p=>p.lugar===ab.blanca),[x,y]=centros(s)[ab.blanca]||aPanel(q.n,-9.5,10,q.alza);
  return {x:x-1,y:y-1,w:2,h:2};
 }
 function actualizarTeclas(e){
  usar(fijo);
  part(()=>{for(const id in TECLAS)if(e.teclas[id]!==last.teclas?.[id]){
   const [x,y,w,h]=TECLAS[id];
   scope(()=>{g.clip(box(x-1,y-1,w+2,h+3,0));scope(()=>{g.resetTransform();g.drawImage(base,0,0)});tecla(id,e.teclas[id])})
  }});
 }
 function nocturna(lugar){
  const firma=lugar+'|'+panel.width+'x'+panel.height;
  if(noche&&nocheFirma===firma)return noche;
  release(noche);nocheFirma=firma;
  const {x,y,ew:w,eh:h}=geo,factor=Math.min(1.65,1480/Math.max(w,h)),a=Math.ceil(w*factor),b=Math.ceil(h*factor);
  const c=noche=cv(a,b),old=g;g=c.getContext('2d');
  try{
   g.setTransform(a/w,0,0,b/h,-x*a/w,-y*b/h);
   box(x-2,y-2,w+4,h+4,0,'#070b13');
   const luces=[{...geo.pantalla,p:.26*.34}];
   if(lugar)luces.push({...geo.testigo,x:geo.testigo.x+14*(lugar-1)*geo.scale,p:.4});
   for(const l of luces){
    let cx=l.x+l.w/2,cy=l.y+l.h/2,d=Math.max(l.w,l.h)*.6+l.r*4;
    scope(()=>{g.globalCompositeOperation='lighter';g.globalAlpha=Math.min(.33,.12+l.p*.55);dot(cx,cy,d,R(cx,cy,d,l.color,l.color+'74',l.color+'00'))});
    scope(()=>{g.shadowColor=l.color;g.shadowBlur=l.r*1.7*factor;box(l.x,l.y,l.w,l.h,l.curve,'#efede6')})
   }
  }finally{g=old}
  return c;
 }
 function iluminar(lugar){
  const {x,y,ew:w,eh:h}=geo;
  if(!night&&noche){release(noche);noche=null;nocheFirma=''}
  scope(()=>{g.globalCompositeOperation='multiply';
   if(night)g.drawImage(nocturna(lugar),x,y,w,h);else g.drawImage(campo,x-.2*w,y-.36*h,1.52*w,1.84*h)});
 }
 function emisiones(beat,lugar){
  scope(()=>{
   g.globalCompositeOperation='screen';
   const p=geo.pantalla,f=focos.pantalla;
   g.globalAlpha=night?.34*1.26:.34+.66*beat;
   g.drawImage(f.img,p.x-f.pad,p.y-f.pad,p.w+f.pad*2,p.h+f.pad*2);
   if(lugar){
    const t=geo.testigo,q=focos.testigo,x=t.x+14*(lugar-1)*geo.scale;
    g.globalAlpha=night?1:.4/.504;
    g.drawImage(q.img,x-q.pad,t.y-q.pad,t.w+q.pad*2,t.h+q.pad*2);
   }
  });
 }
 // Doce columnas de energía en bandas logarítmicas de 40 Hz a 12,8 kHz, con caída de pico corta.
 function columnas(suena,dt){
  const caida=.14*dt/41.7;
  if(suena){
   espectro=espectro||new Float32Array(1024);
   const sr=m.espectro(espectro);
   if(sr){
    const N=espectro.length*2;
    for(let j=0;j<12;j++){
     const a=Math.ceil(40*320**(j/12)*N/sr),b=Math.ceil(40*320**((j+1)/12)*N/sr);
     let q=0;for(let k=a;k<Math.min(b,espectro.length);k++)q+=10**(espectro[k]/10);
     const nivel=cap((10*Math.log10(Math.max(1e-12,q))+64)/54);
     barras[j]=Math.max(nivel,barras[j]-caida);
    }
    return;
   }
  }
  for(let j=0;j<12;j++)barras[j]=Math.max(0,barras[j]-caida);
 }
 const celdas=()=>Array.from(barras,b=>Math.round(b*7));
 function hora(){const d=new Date();return dos(d.getHours())+':'+dos(d.getMinutes())}
 function pantalla(e){
  if(e.noche){digitos(e.hora,true);return}
  digitos(e.hora,false);
  if(e.pista){txt(e.pista,452,132,13,'#d1fdcf','right',500,'pixel');txt(e.tiempo,452,148,11,'#d1fdcf','right',400,'pixel')}
  for(let i=0;i<12;i++)for(let j=0;j<7;j++)box(292+i*14,191-j*4,11,2.55,1,e.celdas[i]>j?(i===3?'#ff5c28':'#b9f6d1'):'#243130')
 }
 // Las cifras de siete segmentos con su resplandor, en un sprito por hora.
 function digitos(t,grande){
  const [x0,y0,w,h,x,y,alto]=grande?[293,127,162,64,301,136,44]:[285,114,113,48,293,123,29];
  const id=t+(grande?'G':'C');
  if(rotulo!==id){release(contador);rotulo=id;contador=sprite(w,h,Z,()=>digits(t,x-x0,y-y0,alto,'#dcffd6'))}
  g.drawImage(contador,x0,y0,w,h);
 }
 // Las dos poses de una ficha como matrices (de unidades de la ficha a unidades del frente): en el abanico y
 // sobre la guía de la ranura. Al tomarla de la guía de goma vuela de una a otra.
 function matrizAbanico(q){return new DOMMatrix().translate(geo.tx+geo.tw/2,geo.ty+geo.th/2).scale(geo.kf).multiply(new DOMMatrix([...FAN,0,0])).translate(q.n*geo.sx,q.n*geo.sy).scale(.99).translate(0,-q.alza)}
 function matrizRanura(){return new DOMMatrix().translate(geo.dx,geo.dy).scale(geo.scale).translate(370,52).rotate(.039*180/pi).multiply(new DOMMatrix([1,.016,.045,.58,0,0]))}
 function volar(c,v){
  scope(()=>{
   // Por el aire sin recorte; al acercarse, la boca de la ranura se traga lo que entra; al final, el recorte
   // de la pose del ritual.
   if(v.e>.85){const q=new Path2D();q.rect(...enPanel(253,0),246*geo.scale,83*geo.scale);g.clip(q)}
   else if(v.e>.6){
    const [a,b]=enPanel(270,81),[x1,y1]=enPanel(478,97),q=new Path2D();
    q.rect(geo.x-5,geo.y-5,geo.ew+10,geo.eh+10);q.rect(a,b,x1-a,y1-b);g.clip(q,'evenodd');
   }
   const mm=v.m;g.transform(mm.a,mm.b,mm.c,mm.d,mm.e,mm.f);
   const old=Z;Z=v.zf;
   try{card(c.lugar-1,colorDe(c),v.z,etiquetaDe(c,c.lugar,'mano'))}finally{Z=old}
  });
  if(v.e>.85)part(()=>line(276,81,470,81,'#362929',3));
 }
 function progreso(now){
  if(!anim)return null;
  const t=cap((now-anim.t0)/anim.dur);
  if(anim.tipo==='vuelo'){
   if(t>=1){anim=null;return null}
   const e=t<.5?4*t**3:1-(-2*t+2)**3/2,a=anim.de,b=matrizRanura(),k=x=>a[x]+(b[x]-a[x])*e;
   return {vuelo:{e,m:new DOMMatrix([k('a'),k('b'),k('c'),k('d'),k('e'),k('f')]),z:5.5+16.5*e,zf:Z*(geo.kf+(geo.scale-geo.kf)*e)}};
  }
  if(anim.tipo==='llega'){const e=1-(1-t)**3;if(t>=1){anim=null;return null}return {p:-.3*(1-e),a:.25+.75*e}}
  // Entra con un retén: pasa apenas del tope y vuelve; sale de un salto con un rebote corto.
  let e=1-(1-t)**3;
  if(anim.tipo==='entra')e+=Math.sin(t*pi)*.05*t;
  const p=anim.desde+(anim.hasta-anim.desde)*e;
  if(t>=1){anim=null;return null}
  return {p,a:1};
 }
 function pintar(s){
  if(!ready||fin||suspendido)return false;
  const now=performance.now(),dt=tPrevio?Math.min(100,now-tPrevio):16;tPrevio=now;
  night=s.noche;
  const enMano=s.paso===1&&!!s.item,dentro=s.paso===2&&!!s.item;
  const mov=progreso(now);
  const viva=!!mov||deslizar!==null;
  const pRanura=mov?mov.p:deslizar!==null?deslizar:enMano?0:1;
  const lugar=dentro&&!viva?s.item.lugar:0;
  const suena=s.estado==='marcha'&&dentro;
  columnas(suena,dt);
  const v={item:s.item,paso:s.paso};
  const ab=abanico(v);
  const e={asentada:dentro&&!viva,quieta:enMano&&!viva,abanico:ab,
   teclas:{prev:s.presion==='prev',play:dentro&&['marcha','espera'].includes(s.estado)||s.presion==='play',next:s.presion==='next'}};
  const firma=[ab.firma,night,e.asentada,e.quieta,s.item?.rev,s.item?.lugar,s.item?.tinta,s.item?.titulo,fichasListas,!!globalThis.sonoMano].join('|');
  const nueva=firma!==last.firma;
  const teclasCambian=!nueva&&['prev','play','next'].some(k=>e.teclas[k]!==last.teclas?.[k]);
  if(nueva)estatico(s,e);else if(teclasCambian)actualizarTeclas(e);
  if(night!==capas.vidrio?.noche)vidrio();
  // Lo que dice la pantalla.
  const dp={noche:night||!!s.mesa,hora:night||s.mesa?s.display:hora(),pista:s.item?'A'+((s.indice||0)+1):'',tiempo:s.item?s.display:'',celdas:celdas()};
  const firmaPantalla=JSON.stringify(dp);
  const beat=night?0:s.beat||0;
  if(canvas.width!==base.width||canvas.height!==base.height){canvas.width=base.width;canvas.height=base.height}
  usar(canvas);
  g.save();
  // El vuelo de una ficha (320 ms) cruza medio frente: esos cuadros se pintan enteros.
  if(!nueva&&!mov?.vuelo&&!last.vuelo){
   const zona=new Path2D(),tramo=([x0,y0,x1,y1])=>zona.rect(Math.floor(x0*Z+transform[4])-1,Math.floor(y0*Z+transform[5])-1,Math.ceil((x1-x0)*Z)+3,Math.ceil((y1-y0)*Z)+3);
   const enM=(x0,y0,x1,y1)=>{const [a,b]=enPanel(x0,y0),[c,d]=enPanel(x1,y1);tramo([a,b,c,d])};
   const pt=geo.pantalla,pad=2*pt.r;
   if(Math.abs(beat-(last.beat||0))>.002)tramo([pt.x-pad,pt.y-pad,pt.x+pt.w+pad,pt.y+pt.h+pad]);
   else if(firmaPantalla!==last.pantalla)enM(266,99,482,216);
   if(s.volumen!==last.volumen)enM(495,108,675,288);
   if(viva||last.viva){enM(250,-6,505,100);const t=geo.testigo;tramo([t.x-2*t.r-1,t.y-2*t.r,t.x+84*geo.scale+2*t.r,t.y+t.h+2*t.r])}
   if(teclasCambian)enM(268,229,480,296);
   if(arrastre)tramo(cajaArrastre(arrastre));
   if(last.arrastre)tramo(last.arrastre);
   g.resetTransform();g.clip(zona);g.setTransform(...transform)
  }
  copiar(fijo);
  part(()=>{
   pantalla(dp);
  });
  copiar(capas.vidrio.c,capas.vidrio.x,capas.vidrio.y);
  part(()=>{
   turn(585,198,(s.volumen-.5)*pi*1.5,()=>box(-3,-83,6,23,2,'#f84710'));
   if(viva&&s.item&&!mov?.vuelo){
    enRanura(s.item,cap(pRanura,-.4,1.06),mov?.a??1);
    if(pRanura>.85)alpha((pRanura-.85)/.15,()=>asentada(s.item));
   }
  });
  if(mov?.vuelo&&s.item)volar(s.item,mov.vuelo);
  dibujarArrastre();
  iluminar(lugar);
  emisiones(beat,lugar);
  g.restore();
  last={firma,teclas:e.teclas,beat,pantalla:firmaPantalla,volumen:s.volumen,viva,arrastre:arrastre?cajaArrastre(arrastre):null,
   vuelo:!!mov?.vuelo,
   tiempo:s.tiempo,display:s.display,indice:s.indice};
  cuadros++;
  // La hora de la pantalla cambia sola al minuto (a oscuras lo pide el base).
  clearTimeout(minuto);
  if(!night){const d=new Date();minuto=setTimeout(m.pedir,60050-d.getSeconds()*1000-d.getMilliseconds())}
  return viva||!!arrastre||barras.some(b=>b>0);
 }
 function suspender(value){
  suspendido=value;
  if(value){tPrevio=0;clearTimeout(minuto)}
  if(!value&&!fin){cargarFichas();redimensionar();encolar()}
 }
 function destruir(){
  fin=true;recipe=null;canal.port1.close();canal.port2.close();vida.abort();
  clearTimeout(minuto);
  for(const c of buffers)release(c);
  paths.clear();canvas.width=canvas.height=0;
 }
 // ── Ritual y teclas sobre el estado común ──
 function pon(k,l){keys[k].setAttribute('aria-label',l);keys[k].title=l}
 function enAbanico(){return abanico(m.vista()).pos.map(q=>q.lugar)}
 function etiquetaGuia(){
  const l=enAbanico();if(!l.includes(cursor))cursor=l[0];
  const c=fichas[cursor-1];
  pon('guia','FICHAS · '+dos(cursor)+' · '+(c?nombre(c.titulo,cursor)+' · '+c.pistas.length+(c.pistas.length===1?' PISTA':' PISTAS'):'VACÍA, + ARCHIVOS'));
 }
 function transiciones(v){
  const mismo=v.item&&v.item===previo.item;
  if(previo.paso===1&&v.paso===2&&mismo)anim={tipo:'entra',desde:desde??0,hasta:1,t0:performance.now(),dur:120+200*(1-(desde??0))};
  else if(previo.paso===2&&v.paso===1&&mismo)anim={tipo:'sale',desde:desde??1,hasta:0,t0:performance.now(),dur:240};
  else if(v.paso===1&&(previo.paso!==1||!mismo)){
   // Tomada de la guía de goma: vuela desde su lugar del abanico (alzada si estaba elegida).
   const q=geo&&origen(v.item)==='muesca'?abanico({item:previo.item,paso:previo.paso}).pos.find(p=>p.lugar===v.item.lugar):null;
   anim=q?{tipo:'vuelo',de:matrizAbanico(q),t0:performance.now(),dur:320}:{tipo:'llega',t0:performance.now(),dur:200};
  }
  else if(v.paso===0)anim=null;
  desde=null;
  previo={paso:v.paso,item:v.item};
 }
 function tomar(lugar){
  const v=m.vista(),c=fichas[lugar-1];
  if(!c){m.elegir(lugar);return}
  if(v.item&&origen(v.item)==='muesca'&&v.item.lugar===lugar){if(v.enMano)m.avanzar();return}
  m.preparar(c);
 }
 function soltarFicha(){const v=m.vista();if(v.dentro)m.preparar(v.item)}
 function mantener(gs){
  const dir=gs.tecla==='next'?1:-1,d=m.leer().duracion;
  m.preseleccion(cap(gs.valor+dir*(performance.now()-gs.t0)*.032,0,d||0));
  gs.timer=setTimeout(()=>mantener(gs),70);
 }
 function centroAro(){
  const r=canvas.getBoundingClientRect(),[u,v]=enPanel(585,204);
  return [r.left+panel.left+u*geo.k,r.top+panel.top+v*geo.k];
 }
 const guiaOn=(ev,fn)=>keys.guia.addEventListener(ev,fn,{signal:vida.signal});
 guiaOn('focus',()=>{cursorVisible=keys.guia.matches(':focus-visible');if(cursorVisible){etiquetaGuia();elegida=cursor;m.pedir()}});
 guiaOn('blur',()=>{if(cursorVisible&&elegida===cursor)elegida=null;cursorVisible=false;m.pedir()});
 const v0=m.vista();
 previo={paso:v0.paso,item:v0.item};
 cargarFichas();
 // Con la letra cargada, la guía y la ficha de la mano se hornean otra vez (la firma de las fichas cambia).
 pedirMano(()=>{versionFichas++;m.pedir()});
 return {redimensionar,pintar,suspender,destruir,
  datos(){
   const v=m.vista(),r=canvas.getBoundingClientRect();
   const lugares={};
   if(geo&&panel)for(const [l,[u,w]] of Object.entries(centros(v)))lugares[l]=[r.left+panel.left+u*geo.k,r.top+panel.top+w*geo.k];
   return {cuadros,horneados,ready,fichasListas,beat:last.beat,tiempo:last.tiempo,display:last.display,noche:night,
    barras:Array.from(barras,b=>+b.toFixed(3)),abanico:geo?abanico(v).pos.map(q=>q.lugar):[],elegida,cursor,
    ranura:anim?anim.tipo:deslizar!==null?'arrastre':v.paso===2?'asentada':v.paso===1?'guia':'libre',
    angulo:(v.volumen-.5)*1.5*pi,lugares,
    marco:geo?[panel.left,panel.top,geo.k]:null,maquina:geo?[geo.dx,geo.dy,geo.scale]:null,rotulos:{...rotulos}}
  },
  mandos(v){
   transiciones(v);
   const t=v.transporte,suena=['marcha','espera'].includes(t.estado);
   keys.ficha.disabled=!v.item;
   for(const k of ['prev','play','next'])keys[k].disabled=!v.dentro;
   pon('ficha',v.enMano?'DESLIZAR LA FICHA EN LA RANURA':v.dentro?'EMPUJAR PARA SOLTAR LA FICHA':'FICHA');
   pon('play',(suena?'PAUSA':'REPRODUCIR')+' · MANTÉN PARA PARAR');
   keys.play.setAttribute('aria-pressed',String(suena));
   pon('prev','ANTERIOR · MANTÉN PARA RETROCEDER');pon('next','SIGUIENTE · MANTÉN PARA AVANZAR');
   keys.counter.setAttribute('aria-pressed',String(v.resto));
   if(v.item?.rev!==ultimaRev){ultimaRev=v.item?.rev;cargarFichas()}
   etiquetaGuia();
   return {leyenda:'DESLIZAR FICHA'};
  },
  foco:paso=>paso===1?keys.ficha:paso===2?keys.play:keys.guia,
  pulsar(id,ev){
   const v=m.vista(),t=v.transporte;
   if(id==='guia'){
    const l=ev&&ev.detail?fichaEn(...unidades(ev.clientX,ev.clientY)):cursor;
    if(l)tomar(l);else if(v.enMano)m.preparar(null);
    elegida=cursorVisible?cursor:null;m.pedir();
   }else if(id==='ficha'){
    if(v.enMano)m.avanzar();else if(v.dentro)soltarFicha();
   }else if(id==='play'){
    if(!v.dentro)return;
    if(['marcha','espera'].includes(t.estado))m.pausa();else m.reproducir();
   }else if(id==='prev'||id==='next'){
    if(!v.dentro)return;
    const a=m.leer(),n=v.item.pistas.length;
    if(id==='prev'){if(a.tiempo>3||!a.indice)m.buscar(0);else m.pista(a.indice-1)}
    else if(a.indice+1<n)m.pista(a.indice+1);else m.aviso('ES LA ÚLTIMA PISTA');
   }else if(id==='counter')m.contador();
  },
  gesto(fase,gs,ev,dx,dy){
   const v=m.vista(),id=gs.tecla;
   if(fase==='inicio'){
    const [u,w]=unidades(ev.clientX,ev.clientY);
    gs.mu={x:ev.clientX,y:ev.clientY,u,v:w,movido:false};
    if(id==='guia'){gs.mu.lugar=fichaEn(u,w);if(gs.mu.lugar){elegida=gs.mu.lugar;m.pedir()}}
    else if(id==='volume'){const [cx,cy]=centroAro();gs.mu.a=Math.atan2(ev.clientY-cy,ev.clientX-cx);gs.mu.giro=0}
    else if((id==='prev'||id==='next')&&v.dentro)gs.timer=setTimeout(()=>mantener(gs),350);
    else if(id==='play'&&v.dentro)gs.timer=setTimeout(()=>{gs.mu.alto=true;m.alto();m.refrescar()},650);
    else if(id==='ficha')gs.mu.p0=v.enMano?0:1;
    return;
   }
   const q=gs.mu;if(!q)return;
   if(fase==='mover'){
    const [u,w]=unidades(ev.clientX,ev.clientY);q.u=u;q.v=w;
    if(Math.hypot(ev.clientX-q.x,ev.clientY-q.y)>8)q.movido=true;
    if(id==='volume'){
     // El aro es el mando: se gira con el dedo; 270° de un tope al otro.
     const [cx,cy]=centroAro();
     // (Junto al centro el ángulo no se sabe: se conserva el giro hecho.)
     if(Math.hypot(ev.clientX-cx,ev.clientY-cy)>=12){
      const a=Math.atan2(ev.clientY-cy,ev.clientX-cx);let d=a-q.a;
      d=d>pi?d-tau:d<-pi?d+tau:d;q.giro+=d;q.a=a;
     }
     m.volumen(gs.valor+q.giro/(1.5*pi));
    }else if(id==='guia'&&q.movido&&q.lugar&&fichas[q.lugar-1]){
     if(!arrastre){const p=abanico(v).pos.find(p=>p.lugar===q.lugar),[ox,oy]=aPanel(p?.n||0,0,0,p?.alza||0);arrastre={lugar:q.lugar,ou:q.u-ox,ov:q.v-oy}}
     arrastre.u=u;arrastre.v=w;m.pedir();
    }else if(id==='ficha'&&q.movido&&v.item&&(v.enMano||v.dentro)){
     anim=null;deslizar=cap(q.p0+dy/(RECORRIDO*geo.scale*geo.k));q.volver=v.enMano&&sobreGuia(u,w);m.pedir();
    }
    return;
   }
   // Soltar o cancelar.
   if(id==='guia'){
    // Sin arrastre, la alzada sigue alzada hasta el clic: de ahí vuela.
    const a=arrastre;arrastre=null;
    if(a||fase==='cancelar'){elegida=cursorVisible?cursor:null;m.pedir()}
    if(a){
     const c=fichas[a.lugar-1];
     if(fase==='soltar'&&c&&sobreRanura(q.u,q.v)){m.preparar(c);if(m.vista().enMano){desde=0;m.avanzar()}}
     return true;
    }
    return false;
   }
   if(id==='ficha'&&deslizar!==null){
    const p=deslizar;deslizar=null;
    if(fase==='soltar'&&v.enMano){
     if(q.volver){m.preparar(null);return true}
     if(p>=.5){desde=p;m.avanzar()}else anim={tipo:'vuelve',desde:p,hasta:0,t0:performance.now(),dur:180};
    }else if(fase==='soltar'&&v.dentro){
     if(p<=.5){desde=p;soltarFicha()}else anim={tipo:'vuelve',desde:p,hasta:1,t0:performance.now(),dur:180};
    }else anim={tipo:'vuelve',desde:p,hasta:v.dentro?1:0,t0:performance.now(),dur:180};
    m.pedir();
    return true;
   }
   if(id==='play'&&q.alto)return true;
   if((id==='prev'||id==='next')&&fase==='soltar'&&v.avance!==null){m.saltar(v.avance);return true}
   return false;
  },
  teclado(id,ev){
   const v=m.vista();
   if(id==='guia'){
    const l=enAbanico(),i=Math.max(0,l.indexOf(cursor));
    const n={ArrowUp:i-1,ArrowLeft:i-1,ArrowDown:i+1,ArrowRight:i+1,Home:0,End:l.length-1}[ev.key];
    if(n===undefined)return;
    ev.preventDefault();cursor=l[Math.max(0,Math.min(l.length-1,n))];cursorVisible=true;elegida=cursor;etiquetaGuia();m.pedir();
   }else if(id==='play'&&ev.key==='End'&&v.dentro){ev.preventDefault();m.alto();m.refrescar()}
   else if((id==='prev'||id==='next')&&v.dentro&&(ev.key==='ArrowLeft'||ev.key==='ArrowRight')){
    const t=m.leer();if(!t.duracion)return;
    ev.preventDefault();m.buscar(cap(t.tiempo+(ev.key==='ArrowRight'?10:-10),0,t.duracion));
   }else if(id==='ficha'&&(ev.key==='ArrowDown'&&v.enMano||ev.key==='ArrowUp'&&v.dentro)){ev.preventDefault();keys.ficha.click()}
  },
 };
}
flipSonoAparatos.registrar({
 id:'muesca',nombre:'MUESCA',lienzo:'sonoMuesca',puerta:'guia',
 textos:{estante:'FICHAS',soporte:'FICHA',este:'ESTA FICHA',leyendo:'LEYENDO LA FICHA',reproducir:'PULSA LA TECLA CENTRAL',intactas:'TUS FICHAS SIGUEN INTACTAS'},
 puertas:['libre','guia','reten'],
 teclas:{guia:'FICHAS',ficha:'FICHA',prev:'ANTERIOR',play:'REPRODUCIR',next:'SIGUIENTE',counter:'TIEMPO RESTANTE',volume:'VOLUMEN'},
 crear,
});
})();
