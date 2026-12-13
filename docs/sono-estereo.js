// Estéreo de auto de SONO: la lámina 02 en producto. Aparato de SONO (contrato en sono-aparatos.js).
// La pantalla es el motor de DLPHN de la cámara (caskia.js, pedido a demanda, sin copiarlo ni tocarlo): el mar, el
// sol y los delfines se dibujan en grises en un lienzo fuente de 1374 × 504 y el motor lo pinta como pinta la
// cámara (matriz de 256 columnas, cuatro bandas, líneas y resplandor). Los mandos de DLPHN del usuario (contraste,
// resonancia, color) son variables de la página que el motor lee: se guardan antes de cada cuadro y vuelven
// después, aun con fallo. La música mueve el cuadro: el salto de un delfín sólo con un ataque grave, el oleaje con
// los medios, la espuma con los agudos y el nivel con la luz que la pantalla derrama sobre el aluminio.
// Capas: fijo (el frente con sus memorias y su expulsor; una vez por tamaño y paleta, las teclas al cambiar de
// estado), vidrio (el cristal de la pantalla; de día y de noche), luz y noche; por cuadro sólo la pantalla (a 24 por
// segundo, como la cámara DLPHN), el reloj, la marca del volumen, el CD y la luz. El estante es la carpeta de CDs:
// tres hojas de dos bolsillos.
(() => {
'use strict';
const pi=Math.PI,tau=pi*2,cos=Math.cos,sin=Math.sin,cap=(v,a=0,b=1)=>Math.min(b,Math.max(a,v));
// DLPHN a 28 de resonancia y 100 de contraste: los de fábrica de la cámara (index.html) y los de la lámina aprobada
// (su motor arranca con dlpResonanceVal=28; DISEÑO lo pide igual). Nunca los del usuario.
const RESONANCIA=28,CONTRASTE=100,MARCA='flip.sono.estereo';
const LUZ={AQUA:'#71faff',WARM:'#ffaf59'},PANTALLA={AQUA:'#25edff',WARM:'#ff8132'};
// Tinta del CD por la del soporte (ROJO, VERDE, AZUL, OCRE, MORADO, GRIS): el rojo y el azul son los de la lámina.
const TINTA=['#d94214','#1f6b52','#0d3b45','#c48a1c','#6d3a69','#393a40'];
const TINTA_RANURA=['#d94214','#1f6b52','#103a45','#c48a1c','#6d3a69','#393a40'];
// El CD (centro en unidades de la pantalla, aplastado a 0,54): en la mano frente a la ranura, en la boca (la pose
// de la lámina), asomado un tercio al expulsar y dentro. Se ve mientras su canto pase de la boca (y = 32).
const RADIO=168*.54,BOCA=32;
const POSE={mano:{y:140,rot:-.05},ranura:{y:58,rot:-.01},fuera:{y:BOCA+2*RADIO/3-RADIO,rot:-.01},dentro:{y:-92,rot:-.01}};
const dos=n=>String(n).padStart(2,'0');
const nombre=(t,n)=>(String(t||'').toUpperCase().replace(/[^A-ZÑÁÉÍÓÚÜ0-9 .\/-]/g,' ').replace(/\s+/g,' ').trim()||'CD '+dos(n));

// ── El oído ──
// Sobre las últimas muestras del analizador (sin suavizado): ventanas de Hann de la potencia de dos más cercana a
// 46 ms, a saltos de un cuarto de ventana; si el cuadro tarda, se recorren también las ventanas intermedias. Un salto
// exige más del 42 % de la energía lineal (todas las bandas en el denominador) en las frecuencias discretas entre 35 y
// 160 Hz (Goertzel), un grave de más de 0,012 RMS y de 1,65 veces su media previa más 0,004, y 1,2 s desde el
// anterior: una ráfaga de ruido blanco reparte su energía y no salta. Medios (200–1800 Hz) → oleaje; diferencia entre
// muestras (agudos) → espuma; nivel → luz.
function oido(tasa){
 let N=2**Math.round(Math.log2(tasa*.046));N=Math.max(512,Math.min(8192,N));
 const hop=N/4,win=Float32Array.from({length:N},(_,i)=>.5-.5*cos(tau*i/(N-1)));
 const coefs=[];for(let k=1;k<N/2&&k*tasa/N<=160;k++)if(k*tasa/N>=35)coefs.push(2*cos(tau*k/N));
 const hi=1-Math.exp(-tau*1800/tasa),lo=1-Math.exp(-tau*200/tasa),den=N*.375;
 const o={tasa,N,hop,frac:0,slow:0,last:-10,saltos:0,ataques:[],beat:0,wave:0,foam:0,fraccion:0,rmsGrave:0,pico:0,ventanas:0};
 function ventana(b,i0,t){
  let energy=0,air=0,voice=0,prev=0,s1=0,s2=0;
  for(let j=0;j<N;j++){const x=b[i0+j]*win[j];energy+=x*x;air+=(x-prev)**2;prev=x;s1+=hi*(x-s1);s2+=lo*(x-s2);voice+=(s1-s2)**2}
  let power=0;
  for(const a of coefs){let p=0,q=0;for(let j=0;j<N;j++){const d=b[i0+j]*win[j]+a*p-q;q=p;p=d}power+=p*p+q*q-a*p*q}
  const rms=Math.sqrt(energy/den),share=energy>1e-10?cap(2*power/(N*energy)):0,instant=Math.sqrt(share)*rms;
  o.fraccion=share;o.rmsGrave=instant;o.ventanas++;
  if(rms>.012)o.pico=Math.max(o.pico,share);
  if(instant>.012&&share>.42&&instant>o.slow*1.65+.004&&t-o.last>=1.2){o.last=t;o.saltos++;if(o.ataques.length<128)o.ataques.push(+t.toFixed(3))}
  o.slow=o.slow*.93+instant*.07;
  const v=cap(rms*4.5);o.beat=rms<.00005?0:o.beat*.64+v*.36;
  o.wave=cap(5.1*Math.sqrt(voice/den));o.foam=cap(4*Math.sqrt(air/den));
 }
 // b: las últimas muestras (la última, la más reciente); dt: segundos de audio desde la lectura anterior;
 // fin: tiempo del medio en la última muestra.
 o.leer=(b,dt,fin)=>{
  const n=o.frac+dt*tasa;o.frac=n%hop;
  for(let back=Math.min(Math.floor(n/hop)-1,Math.floor((b.length-N-o.frac)/hop));back>=0;back--){
   const off=Math.floor(o.frac+back*hop);
   ventana(b,b.length-N-off,fin-(off+N/2)/tasa);
  }
 };
 return o;
}

function dibujar(canvas,colocar,listo,paleta){
 let g,Z=1,seed=744,night=false,transform,panel,geo,dens=2,pal=paleta;
 const buffers=new Set(),patterns={},recortes={},paths=new Map(),trazos=new Map();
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
 const P=(d,...a)=>{let p=trazos.get(d);if(!p)trazos.set(d,p=new Path2D(d));return paint(p,...a)};
 function oval(x,y,r,h,f,s,w){let p=new Path2D();p.ellipse(x,y,r,h,0,0,tau);return paint(p,f,s,w)}
 const dot=(x,y,r,...a)=>oval(x,y,r,r,...a);
 function line(x,y,X,Y,c,w=1){let p=new Path2D();p.moveTo(x,y);p.lineTo(X,Y);paint(p,null,c,w)}
 function arc(x,y,r,a,b,c,w){let p=new Path2D();p.arc(x,y,r,a,b);paint(p,null,c,w)}
 // Letras de FLIP: TITULAR cursiva (ancho 0.25, peso 0.78) y VIDEO para el indicador y las fichas.
 const AX={peso:.78,ancho:.25,cursiva:1};
 function stamp(t,x,y,height,c,align,limit,f,ax){
  const id=[t,f,ax.peso,ax.ancho,ax.redondez,ax.cursiva].join('|');
  if(!paths.has(id)){let b=flipTipos.mide(t,f,ax,100);paths.set(id,{b,p:flipTipos.traza(t,f,ax,100)})}
  const {b,p}=paths.get(id);if(!b.alto||!b.ancho)return;
  let sy=height/b.alto,sx=Math.min(sy,limit/b.ancho);
  scope(()=>{g.translate(x-(align==='center'?.5:align==='right'?1:0)*b.ancho*sx,y-height*.5);g.scale(sx,sy);g.translate(-b.x,-b.y);g.fillStyle=c;g.fill(p)})
 }
 function matrix(t,x,y,h,c,align='center',max=700){
  let px=h/14,a=Array.from(t,ch=>flipLetras.glifo('video',ch));
  let total=a.reduce((s,ch)=>s+(ch?.w||6)+2,-2),dx=Math.min(px,max/Math.max(total,1));
  let q=new Path2D(),u=0;for(let ch of a){if(ch)for(let i=0;i<ch.px.length;i+=2)q.rect(u+ch.px[i],ch.px[i+1],1.02,1.02);u+=(ch?.w||6)+2}
  scope(()=>{g.translate(x-total*dx*(align==='center'?.5:align==='right'?1:0),y-h/2);g.scale(dx,px);paint(q,c)})
 }
 function txt(t,x,y,s,c='#282720',a='left',b=700,font='',max=720){
  let group=(t+'').replaceAll('…','...').replaceAll('·','.').replaceAll('•','.');
  let width=Math.min(max,Math.max(s*.75,group.length*s*.69));
  if(font==='video')return matrix(group,x,y,s*.74,c,a,width);
  let heavy=Number(b)>=850;
  stamp(group,x,y,s*(/[a-z]/.test(group)?.84:.754),c,a,width,'TITULAR',{...AX,peso:heavy?.87:b===400?.32:AX.peso})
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
 // Campo de altura aperiódico, la misma secuencia que la lámina (cepillo, poros, tela). Cede el hilo cada 16 filas.
 function* material(kind){
  for(const r of recortes[kind]||[])release(r.c);
  delete recortes[kind];
  const w=1970,h=1130,a=cv(w,h),c=a.getContext('2d'),prev=new Float32Array(w);
  const brush=kind==='metal',fabric=kind==='cloth';
  let state=4868+kind.length*69;
  const rnd=()=>((state=(1664525*state+1013904223)>>>0)/4294967296);
  Float32Array.from({length:h*2},()=>rnd()-.5);   // (las fibras de la madera: la lámina consume su azar igual)
  for(let y0=0;y0<h;y0+=16){
   const rows=Math.min(16,h-y0),data=c.createImageData(w,rows),v=data.data;
   let j=0;
   for(let y=y0;y<y0+rows;y++){let run=rnd()-.5,left=0,m=0;
    for(let x=0;x<w;x++){
     let n=rnd()+rnd()-1,z=n*.32,l=0;
     if(brush){m=.961*m+.039*n;z=.47*run+.13*n+.54*m;l=72*run+123*m}
     else if(fabric){z+=.19*((x%5)-2)*((y%5)-2)*.32;l=(y%3-1)*16}
     else{z+=n<-.74?-.48:0;l=n*18}
     let u=(z-left)*.85+(z-prev[x])*.67;prev[x]=left=z;
     let tone=126+l-96*u+65*Math.max(0,-u-.27);
     v[j++]=tone;v[j++]=tone;v[j++]=tone;v[j++]=255}}
   c.putImageData(data,0,y0);
   yield;
  }
  patterns[kind]=a
 }
 function texture(p,kind='abs',alpha=.15){
  scope(()=>{g.globalAlpha*=Math.min(.95,alpha*1.25);g.globalCompositeOperation='soft-light';
  for(const {c,x,y} of recortes[kind]||[{c:patterns[kind],x:0,y:0}]){
   const m=new DOMMatrix().translate(-185,-136).scale(.56);if(x||y)m.translateSelf(x,y);
   let t=g.createPattern(c,'no-repeat');t.setTransform(m);paint(p,t)}})
 }
 const muestra=(x,y)=>[(x+185)/.56,(y+136)/.56];
 function recortar(kind,[x0,y0,x1,y1]){
  const src=patterns[kind];if(!src)return;
  x0=Math.max(0,Math.floor(x0)-8);y0=Math.max(0,Math.floor(y0)-8);x1=Math.min(src.width,Math.ceil(x1)+8);y1=Math.min(src.height,Math.ceil(y1)+8);
  const c=cv(Math.max(1,x1-x0),Math.max(1,y1-y0));c.getContext('2d').drawImage(src,-x0,-y0);
  recortes[kind]=[{c,x:x0,y:y0}];release(src);delete patterns[kind]
 }
 function soltarMaterial(kind){release(patterns[kind]);delete patterns[kind];for(const r of recortes[kind]||[])release(r.c);delete recortes[kind]}
 // La tela o el metal estirados de canto a canto: el frente llega a los bordes del teléfono.
 function skin(colors,type,power){
  const {x,y,ew:w,eh:h}=panel;
  const face=box(x-3,y-3,w+6,h+6,0,grad(x,y,x+w*.47,y+h*1.16,...colors));
  scope(()=>{
   let t=g.createPattern(patterns[type],'no-repeat');
   t.setTransform(new DOMMatrix().translate(x-4,y-4).scale((w+9)/1970,(h+9)/1130));
   g.globalCompositeOperation='soft-light';g.globalAlpha=power;paint(face,t)
  });
  box(x,y,w,4,0,V(y,4,'#ffffe7a1','#fff0'));
  box(x,y,3,h,0,H(x,3,'#fffee78a','#fff0'));
  box(x+w-5,y,5,h,0,H(x+w-5,5,'#15112700','#15112792'));
  box(x,y+h-6,w,6,0,V(y+h-6,6,'#110e2400','#110e249e'))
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
 // La rueda sin su marca: la marca sigue al volumen por cuadro.
 function rueda(x,y,r){
  let col=['#575c61','#28292b','#101214'];
  dot(x,y+1,r+4,'#fff7');dot(x,y,r+4,'#171716');dot(x,y,r+2,sun(x,y));
  cast(dot(x,y-1,r),r*.32);
  dot(x,y-1,r,H(x-r,r*2,'#232425','#828687','#303333','#111','#444','#0c0d0f'),'#141414',.6);
  for(let i=0;i<96;i++)turn(x,y-1,i*tau/96,()=>{line(0,-r,0,-r+4,'#090909a6',1);line(.65,-r+.5,.65,-r+4,'#fff7',.45)})
  dot(x,y-3,r-4,sun(x,y),'#0007',.8);texture(dot(x,y-3,r-5,grad(x-r,y-r,x+r,y+r,...col)),'metal',.18)
  for(let t=r-6;t>1;t-=1.1)arc(x,y-3,t,0,tau,'#00000027',.24)
  wear(x-r*.32,y-r*.17,r*.43,r*.66);
 }
 const marca=(x,y,r,a,c)=>turn(x,y-3,a,()=>box(-1.4,-r+5,2.8,8,1,c,'#0006',.55));
 function icon(t,x,y,c,k=1){turn(x,y,0,()=>{
  let tri='M-6 -8L7 0L-6 8Z';
  if(t==='play')P(tri,c);else if(t==='pause'){for(let u of [-6,2])box(u,-7,4,14,.5,c)}
  else if(t==='eject')P('M-8 3L0 -6L8 3Z M-8 5H8V7H-8Z',c);
  else{if(t==='prev')g.scale(-1,1);P('M-7 -7L4 0L-7 7Z M4 -7H7V7H4Z',c)}
 },k)}
 function key(x,y,w,h,t,kind,down=false,k=.9){
  let [a,b,c,d,ink]={coal:['#757980','#3f454d','#23262c','#151621','#fff7d8'],mint:['#c3e7d2','#93ccbd','#559b8f','#266966','#172f32']}[kind];
  let cut=down?Math.min(h*.22,11):1,top=y+cut+1,hh=h-(down?cut+6:13);
  let p=well(x,y,w,h,5,'#191822');
  clip(p,()=>{
  if(down)for(let u of [x+w*.21,x+w*.78])box(u,y+3,4,11,.7,H(u,4,'#373036','#655455','#16141e'));
  if(!down)shadow(()=>box(x+2,y+2,w-4,h-4,4,d),3.2,2.7);
  box(x+2,top,w-4,h-cut-3,4,H(x,w,c,d,d,d));
  box(x+4,top+hh-2,w-8,Math.max(2,h-hh-cut-2),2,V(top+hh-2,8,c,d));
  let face=box(x+2.7,top,w-6.4,hh,4,grad(x,y,x+w*.17,y+h,a,[.23,b],c));texture(face,'abs',.29);
  relief(face,x,top,w,hh,1.3);
  clip(face,()=>{wear(x+w*.45,top+hh*.53,Math.min(w*.4,28),hh*.43)
  if(['eject','next','prev'].includes(t))icon(t,x+w/2,top+hh/2+.5,ink,k);
  else mid(t,x+w/2,top+hh/2+.5,10*k,ink,700,undefined,w-9)
  });
  if(down)inset(x+1,y+1,w-2,h-2,4,cut*1.11);
  });
  if(!down)line(x+6,top+.9,x+w*.72,top+.9,'#ffffff92',.7);
  grit(x+4,y+2,w-8,2,5)
 }
 function digits(s,x,y,h,c,off='#ffffff13'){
  let u=h/20;turn(x,y,0,()=>{g.shadowBlur=Z*3.3;g.shadowColor=c;let m=0;for(let a of s){
  if(a===':'){for(let y of [6,14])dot(m+2,y,1.15,c);m+=6;continue}
  let set=['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg'][+a]||'';
  ;[[1,0,0],[11,1,1],[11,11,1],[1,20,0],[0,11,1],[0,1,1],[1,10,0]].forEach(([x,y,v],i)=>turn(x+m,y,v?pi/2:0,()=>P('M0 0L1 -1H8L9 0L8 1H1Z',set.includes('abcdefg'[i])?c:off)));m+=15}},u)}
 function emission(x,y,w,h,clr,strength,reach,shape=3){
  let p=box(x,y,w,h,shape);
  scope(()=>{g.globalCompositeOperation='screen';g.globalAlpha=cap(strength);
  g.shadowBlur=reach*Z;g.shadowColor=clr;paint(p,null,clr,Math.max(2.4,reach*.18))})
 }
 function seam(x,y,u,v){
  let dx=x===u?1.2:0,dy=y===v?1.2:0;
  line(x+dx,y+dy,u+dx,v+dy,'#fffbe395',1.1);
  line(x,y,u,v,'#19151ec1',1.25)
 }
 function grille(x,y,w,h,step=6){
  if(w<9||h<7)return;
  let n=Math.floor(w/step),m=Math.floor(h/step),l=x+(w-(n-1)*step)/2,t=y+(h-(m-1)*step)/2;
  const holes=new Path2D();
  for(let j=0;j<m;j++)for(let i=0;i<n-(j%2);i++){
   let a=l+(i+(j%2)*.5)*step,b=t+j*step;
   holes.moveTo(a+step*.255,b);holes.arc(a,b,step*.255,0,tau)
  }
  scope(()=>{g.translate(.4,1);paint(holes,'#fffcec84')});
  paint(holes,'#1b1a22','#44373799',.57)
 }
 // Aletas de aluminio entre la pantalla y los bancos de teclas.
 function fins(x,y,w,h){
  let n=Math.floor(h/5);
  for(let j=0;j<n;j++){
   let yy=y+2+j*5,pad=(j===0||j===n-1)?w*.03:0;
   box(x+pad,yy,w-pad*2,2.7,1,V(yy,2.7,'#0c0f1c','#151922','#9199a2'));
   line(x+w*.24,yy+2.6,x+w*.58,yy+2.6,'#eaf9ff65',.4)
  }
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
 function part(x,y,k,fn){const old=Z;Z*=k;try{scope(()=>{g.translate(x,y);g.scale(k,k);fn()})}finally{Z=old}}
 const consola=fn=>part(geo.ax,geo.ay,geo.a,fn),modulo=fn=>part(geo.sx,geo.sy,geo.k,fn);
 function en(c,dx=0,dy=0){g=c.getContext('2d');g.setTransform(transform[0],0,0,transform[3],transform[4]-dx,transform[5]-dy);Z=transform[0]}
 function copiar(c,x=0,y=0){scope(()=>{g.resetTransform();g.drawImage(c,x,y)})}

 // ── El mar de la pantalla: fuente en grises para el motor de DLPHN ──
 let fuente=cv(1374,504),salida=cv(1374,504);
 function delfin(x,y,s,r,angle){
  turn(x,y,r,()=>{
  // Cola bifurcada, aleta lejana, dorso continuo, vientre y aleta delantera
  turn(-58,22,.4*sin(angle*tau*1.5+x/53),()=>P('M0 -5Q-21 0 -26 18Q-12 12 0 5Q5 17 22 17Q20 4 0 -5','#aeaeae'))
  P('M20 1Q9 17 -3 23Q5 10 5 2','#909090')
  P('M-60 24C-46 8 -39 -6 -23 -14Q-23 -22 -35 -29Q-21 -30 -8 -21C7 -27 30 -24 45 -11Q52 -5 52 1L64 6Q68 11 58 11L47 10Q39 14 21 8Q-19 -4 -55 26Z','#fcfcfc')
  P('M-56 20Q-3 -36 41 -10Q17 -15 12 -11Q26 -9 49 3L61 8L47 7Q41 12 20 6Q-19 -5 -56 23Z','#969696')
  P('M-42 13Q-9 -9 24 -1Q34 8 45 7C18 12 7 -12 -42 13','#333')
  P('M15 0Q14 19 -12 27Q-3 16 -2 0Q9 -6 15 0','#f5f5f5')
  dot(41,-2,2.3,'#111')
  },s)
 }
 function mar({clock,wave,foam,phases}){
  const old=g,oz=Z,os=seed;
  g=fuente.getContext('2d');g.setTransform(3,0,0,3,0,0);Z=3;seed=7812;
  try{
   box(0,0,458,168,0,V(0,168,'#050505',[.42,'#474747'],[.64,'#919191'],[.641,'#232323'],'#060606'))
   for(let i=0;i<86;i++){let x=rand()*458,y=rand()*91;dot(x,y,rand()*1.28,rand()>.68?'#fff':'#818181')}
   dot(354,67,32,'#eeeeee')
   for(let j=0;j<7;j++)box(317,72+4*j,75,1+j*.3,0,'#555')
   P('M0 88L36 97L59 95L101 106L165 109H0ZM301 108L368 102L401 89L420 91L458 77V111Z','#1d1d1d')
   for(let j=0;j<12;j++){let y=107+j*5;
   for(let i=0;i<18;i++){let x=(rand()*458+clock*9*(j%3+1))%458;
   let high=wave*(2+j*.29);let w=3+rand()*33;
   let yy=y+sin(x*.09+clock)*high;line(x,yy,x+w,yy+rand()*2-1,Math.abs(x-344)<13+j*3?'#fff':rand()>.7?'#aaa':'#585858',1+rand()*1.5)}}
   for(let [x,k,shift,phase] of [[60,.48,5,phases[0]],[154,1.11,0,phases[1]],[277,.68,23,phases[2]]]){
   let h=4*phase*(1-phase);
   let u=x+(phase-.45)*88;
   if(h>.06)delfin(u,133-(79-shift)*h,k,(phase-.5)*1.7-.18,phase);
   for(let i=0;i<64*foam;i++){let dx=rand()*2-1;dot(u-k*72+dx*37,122-rand()*foam*(1-Math.abs(dx))*60,rand()*1.7+.4,'#fff')}
   }
   for(let j=0;j<65;j++){let x=rand()*458,y=121+rand()*47;line(x,y,x+rand()*24,y-1,rand()>.53?'#aaa':'#555',1.3)}
  }finally{g=old;Z=oz;seed=os}
 }
 // El turno del motor: los mandos de DLPHN del usuario se guardan y vuelven aunque el motor falle.
 function turno(fn){
  if(typeof dlpColorMode==='undefined'||typeof dlpResonanceVal==='undefined'||typeof dlpContrastVal==='undefined')return false;
  const antes=[dlpContrastVal,dlpResonanceVal,dlpColorMode];
  try{dlpContrastVal=CONTRASTE;dlpResonanceVal=RESONANCIA;dlpColorMode=pal;return fn()}
  finally{dlpContrastVal=antes[0];dlpResonanceVal=antes[1];dlpColorMode=antes[2]}
 }
 let motor=null,usoMotor=false,dlphn=false,pantallas=0;
 const costos=[];
 const pedido=window.flipCaskia?Promise.resolve():typeof _flipEnsure==='function'?_flipEnsure(['caskia.js']):Promise.reject(Error('SIN MOTOR'));
 pedido.then(()=>{motor=!!window.flipCaskia;if(!fin)listo()},()=>{motor=false;if(!fin)listo()});
 function pantalla(v){
  const t0=performance.now();
  let ok=false;
  if(motor){
   mar(v);usoMotor=true;
   try{ok=turno(()=>flipCaskia.render({source:fuente,srcW:1374,srcH:504,targetCtx:salida.getContext('2d'),mirror:false,
    profile:{family:'DLPHN',variant:'STD'},path:'sono',now:performance.now(),options:{}}))}catch(_){ok=false}
  }
  // Sin gráfica la pantalla queda apagada: el aparato sigue con su transporte y su reloj.
  if(!ok)salida.getContext('2d').clearRect(0,0,salida.width,salida.height);
  dlphn=ok;pantallas++;
  costos.push(performance.now()-t0);if(costos.length>120)costos.shift();
 }

 // ── El panel: unidades isótropas desde el rectángulo seguro; el material sigue bajo los recortes ──
 function medir(){
  const rect=canvas.getBoundingClientRect(),css=getComputedStyle(canvas);
  const edge=name=>Math.max(0,parseFloat(css.getPropertyValue('--'+name))||0);
  const width=Math.max(1,rect.width),height=Math.max(1,rect.height);
  const left=edge('izq'),right=edge('der'),top=edge('arriba'),bottom=edge('abajo');
  const aw=Math.max(1,width-left-right),ah=Math.max(1,height-top-bottom),tall=aw/ah<1.23;
  const k=tall?Math.min(aw/514,ah/620):Math.min(aw/694,ah/329);
  return {width,height,left,top,aw,ah,k,tall,w:aw/k,h:ah/k,x:-left/k,y:-top/k,ew:width/k,eh:height/k}
 }
 // Horizontal: la rueda en el 25,1 % izquierdo, la pantalla a la derecha, las memorias abajo a lo ancho.
 // Vertical: la pantalla arriba, la rueda abajo a la izquierda y las memorias a su derecha en dos filas.
 function geometria(){
  const {w:W,h:ht,tall}=panel;
  const split=tall?W*.425:W*.251,bank=tall?0:cap(ht*.195,64,100);
  const upper=tall?Math.min(ht*.485,W*.63):ht-bank;
  const rw=tall?W:W-split,rx=tall?0:split;
  const k=Math.min(rw/519,upper/264),sx=rx+rw*.5-430*k,sy=upper*.5-132*k;
  const low=tall?upper:0,room=ht-low,a=Math.min(split/178,room/324);
  const ax=split/2-84*a,ay=low+room/2-165*a;
  const cols=tall?3:6,x0=split+10,y0=tall?low+room*.5-Math.min(room*.41,122):upper+3;
  const kw=(W-x0-13)/cols,kh=tall?Math.min(room*.41,122):bank-12;
  const memorias=Array.from({length:6},(_,i)=>({x:x0+(i%cols)*kw,y:y0+Math.floor(i/cols)*kh,w:kw-4,h:kh-5}));
  // La carpeta: lomo central, un bolsillo por lado (arriba y abajo en vertical), pestañas y broche.
  const bw=tall?W:W/2,bh=tall?ht/2:ht,kc=Math.min((bw-46)/309,(bh-42)/290);
  const bolsillos=[0,1].map(j=>{const cx=tall?W/2:(j+.5)*bw,cy=tall?(j+.5)*bh:ht/2;return {x:cx-146.5*kc,y:cy-145*kc}});
  return {W,ht,tall,split,bank,upper,rw,rx,k,sx,sy,low,room,a,ax,ay,cols,x0,y0,kw,kh,memorias,bw,bh,kc,bolsillos,
   pestanas:{x:W-688*kc,y:(tall?ht*.75:ht*.5)-128*kc},broche:{x:18*kc,y:(tall?ht*.25:ht*.5)-163*kc}};
 }
 function layout(){
  const p=panel,d=dens;
  transform=[p.k*d,0,0,p.k*d,p.left*d,p.top*d];Z=transform[0];
  geo=geometria();
  const en=(o,k,x,y,w,h)=>({x:o[0]+x*k,y:o[1]+y*k,w:w*k,h:h*k});
  const C=[geo.ax,geo.ay],M=[geo.sx,geo.sy],B=geo.bolsillos.map(b=>[b.x,b.y]);
  const areas={ranura:en(M,geo.k,186,10,402,34),expulsar:en(M,geo.k,604,13,60,38),pantalla:en(M,geo.k,190,70,462,170),
   archivos:en(M,geo.k,371,130,100,50),counter:en(C,geo.a,28,55,130,42),volume:en(C,geo.a,32,113,124,124),
   anterior:en(C,geo.a,29,246,61,56),siguiente:en(C,geo.a,97,246,61,56),
   bolsillo1:en(B[0],geo.kc,51,32,190,190),bolsillo2:en(B[1],geo.kc,51,32,190,190),
   broche:en([geo.broche.x,geo.broche.y],geo.kc,-14,127,58,73)};
  geo.memorias.forEach((r,i)=>{areas['memoria'+(i+1)]=r});
  for(let i=0;i<3;i++)areas['hoja'+(i+1)]=en([geo.pestanas.x,geo.pestanas.y],geo.kc,620.5+i*7,47.5+67*i,48,54);
  colocar(areas,{left:p.left,top:p.top,k:p.k});
 }
 // Caja en el lienzo (píxeles) de un rectángulo local de una parte.
 function caja(o,k,x0,y0,x1,y1){
  const T=transform,X=u=>(o[0]+u*k)*T[0]+T[4],Y=v=>(o[1]+v*k)*T[3]+T[5];
  const ax=Math.max(0,Math.floor(X(x0))),ay=Math.max(0,Math.floor(Y(y0)));
  const bx=Math.min(fijo.width,Math.ceil(X(x1))),by=Math.min(fijo.height,Math.ceil(Y(y1)));
  return {x:ax,y:ay,w:Math.max(1,bx-ax),h:Math.max(1,by-ay)};
 }
 function recorte(r){const c=cv(r.w,r.h);c.getContext('2d').drawImage(fijo,-r.x,-r.y);return {...r,c}}
 function reponer(r){scope(()=>{g.resetTransform();g.clearRect(r.x,r.y,r.w,r.h);g.drawImage(r.c,r.x,r.y)})}
 function lamparas(){
  const {a,ax,ay,k,sx,sy}=geo,lit=LUZ[pal];
  const en=(o,s,x,y,w,h,r,curve)=>({x:o[0]+x*s,y:o[1]+y*s,w:w*s,h:h*s,r:r*s,curve:curve*s});
  return [{...en([ax,ay],a,32,58,123,36,21,4),color:lit,base:.25},{...en([ax,ay],a,39,120,110,110,25,55),color:lit,base:.26},
   {...en([sx,sy],k,192,71,458,168,47,4),color:PANTALLA[pal],base:.31,screen:true}];
 }
 let fijo,vidrio,noche,campo,reloj,carpetaC,bajoExp,bajoMem,focos=[],rotulo='',ready=false,fin=false,suspendido=false;
 let estTeclas=null,estPedido={lugar:0,suena:false,exp:false},cuadros=0,horneados=0,tPrev=0,claveMar=null,palMar=null,tPantalla=-1e9;
 let cdY=null,cdRot=0,cdItem=null,arrastre=null,carpetaHecha=null,carpetaPedida=null,mostrada=null,tiempo=0;
 function memorias(est){
  const {cols,x0,y0,kw,kh}=geo,lit=LUZ[pal];
  for(let i=0;i<6;i++){
   let x=x0+(i%cols)*kw,y=y0+Math.floor(i/cols)*kh;
   key(x,y,kw-4,kh-5,String(i+1),i===3?'mint':'coal',est.lugar===i+1&&est.suena,Math.min(1.72,kh/39));
   box(x+kw*.32,y+kh-18,kw*.32,1.8,1,est.lugar===i+1?lit:'#97a3a9');
  }
 }
 const expulsor=down=>modulo(()=>key(604,13,60,38,'eject','coal',down,.76));
 function dibujarVidrio(){
  const old=g,oz=Z;
  try{en(vidrio.c,vidrio.x,vidrio.y);g.save();g.resetTransform();g.clearRect(0,0,vidrio.c.width,vidrio.c.height);g.restore();
   modulo(()=>{inset(185,64,472,182,4,11);glass(181,59,480,191,10,.54)})}
  finally{g=old;Z=oz}
  vidrio.noche=night;
 }
 function* piezas(){
  for(const f of focos)release(f.img);
  focos=[];
  for(const l of lamparas()){
   const pad=2*l.r;
   const img=sprite(l.w+2*pad,l.h+2*pad,Math.min(2,transform[0]),()=>emission(pad,pad,l.w,l.h,l.color,1,l.r,l.curve));
   focos.push({...l,pad,img});
   yield;
  }
 }
 // El frente, una vez por tamaño y paleta. Cada paso vuelve a fijar su lienzo: entre pasos dibuja otro.
 function* hornear(){
  for(const k of ['metal','abs'])if(!patterns[k])yield* material(k);
  if(!campo)yield* luz();
  const lit=LUZ[pal],paso=fn=>{en(fijo);night=false;seed=744;fn()};
  paso(()=>{
   const {tall,split,upper,rw,rx,k,low,room,a,ay}=geo,{x:left,y:top,ew,eh}=panel;
   skin(['#656f7c','#343c49','#191c28','#373e4b'],'metal',.68);
   if(tall)seam(left,upper,left+ew,upper);
   seam(split,tall?upper:top,split,top+eh);
   const pad=(rw-519*k)/2,space=(upper-264*k)/2;
   if(pad>15)for(const x of [rx+3,rx+rw-pad+1])grille(x,upper*.22,pad-5,upper*.61,5);
   if(space>13)for(const y of [3,upper-space+2])fins(rx+rw*.09,y,rw*.8,space-6);
   if(room-324*a>36)for(const y of [low+7,ay+324*a])fins(split*.16,y,split*.68,(room-324*a)*.5-11);
  });yield;
  // La rueda sobresale por la izquierda; el reloj sin cifras (van por cuadro), la rueda sin su marca.
  paso(()=>consola(()=>{
   let pod=P('M18 52H150Q168 52 168 76V284Q168 312 144 312H26Q14 312 14 298V223Q-23 177 14 129V66Q14 52 18 52Z');cast(pod,6);paint(pod,V(50,263,'#52555d','#0f111a','#282b36'));relief(pod,3,51,163,259,2.4);texture(pod,'metal',.54)
   screw(22,30,3.6,true)
   txt('SONO',40,32,18,'#ecf4f1','left','italic 900',undefined,64);txt('06 / CD',159,33,10,'#d0d9d9','right',700,'video',47)
   well(28,55,130,42,8,'#080b0e');
   for(let i=0;i<48;i++)turn(94,175,i*tau/48,()=>line(0,-67,0,i%4?-64:-61,i%4?'#77808a':lit,1.1))
   shadow(()=>dot(94,175,59,null,lit,3),0,7,lit)
   rueda(94,175,55)
   dot(94,172,34,sun(94,172));dot(94,172,32,V(140,64,'#444a4e','#101214','#141619'),'#07080b',1)
   icon('play',88,172,lit,.8);icon('pause',102,172,lit,.65);mid('V O L',94,192,7,'#ccccbf')
   key(29,246,61,56,'prev','coal');key(97,246,61,56,'next','coal')
  }));yield;
  paso(()=>modulo(()=>{
   well(186,22,402,21,9);box(195,29,384,6,3,'#020203');line(201,36,571,36,'#9dabb544',.9)
   inset(187,23,400,19,8,7);line(205,42,568,42,'#b0c9d580',.9);
   for(let j=0;j<7;j++)line(215+j*39,28,227+j*39,28,'#2c2c36',1.2);
  }));
  // El expulsor vive dentro de su pozo: lo de debajo se guarda para hundirlo o soltarlo sin rehornear.
  release(bajoExp?.c);bajoExp=recorte(caja([geo.sx,geo.sy],geo.k,601,10,667,53));
  const est=estPedido;
  paso(()=>{expulsor(est.exp);modulo(()=>{
   well(176,54,490,202,13,'#080a0e');
   box(185,64,472,182,4,'#000','#363a40',.8)
   for(let i=0;i<20;i++)box(672,65+9*i,9,4,1,'#06080a','#535455',.5)
   // Tecla 4 reemplazada y pequeño mapa de ruta grabado detrás de la moldura.
   P('M666 254L676 240L679 245L688 229',null,'#f6e9c2',.85);dot(666,254,1.65,'#ff774e')
   screw(678,32,3.7,true)
  })});yield;
  const zv=caja([geo.sx,geo.sy],geo.k,175,53,667,256);
  release(vidrio?.c);vidrio={...zv,c:cv(zv.w,zv.h),noche:null};
  night=false;dibujarVidrio();yield;
  paso(()=>{const {tall,W,low,x0,y0,kh}=geo;if(tall)for(const y of [low+8,y0+2*kh+2])fins(x0+12,y,W-x0-36,y0-low-15)});
  const {cols,x0,y0,kw,kh}=geo;
  release(bajoMem?.c);bajoMem=recorte(caja([0,0],1,x0-1.5,y0-1.5,x0+cols*kw,y0+Math.ceil(6/cols)*kh));
  paso(()=>memorias(est));estTeclas=est;yield;
  yield* piezas();
  // Tras hornear: el metal ya no se usa; del plástico queda lo que piden el expulsor y las memorias.
  soltarMaterial('metal');
  const [mx0,my0]=muestra(x0,y0),[mx1,my1]=muestra(x0+cols*kw,y0+Math.ceil(6/cols)*kh);
  recortar('abs',[Math.min(mx0,(604+185)/.56),Math.min(my0,(13+136)/.56),Math.max(mx1,(664+185)/.56),Math.max(my1,(52+136)/.56)]);
  ready=true;horneados++;
 }
 // Las teclas que cambian con el estado: el expulsor hundido y la memoria que suena.
 function teclas(est){
  const old=g,oz=Z,on=night;
  try{en(fijo);night=false;
   if(est.exp!==estTeclas.exp){reponer(bajoExp);expulsor(est.exp)}
   if(est.lugar!==estTeclas.lugar||est.suena!==estTeclas.suena){reponer(bajoMem);memorias(est)}}
  finally{g=old;Z=oz;night=on}
  estTeclas=est;
 }
 // ── La carpeta de CDs: la tela de canto a canto, lomo, dos bolsillos por hoja, pestañas y broche ──
 function bolsillo(j,c){
  const {bolsillos,kc}=geo,n=c.hoja*2+j+1,cd=c.lista[n-1],enMaquina=c.dentro===n;
  part(bolsillos[j].x,bolsillos[j].y,kc,()=>{
   for(let i=2;i>0;i--){
    let u=(j?1:-1)*i*8,y=i*8;
    shadow(()=>box(u,y,293,274,8,i===2?'#67615e':'#a19674','#181d26',1.5),2.3,2.6);
    box(u+2,y+3,289,268,7,null,i===2?'#eee9d7':'#fdf1c9',1.2)
    scope(()=>{g.setLineDash([3.2,2.2]);line(u+7,y+268,u+284,y+268,'#29252b',.9)})
   }
   cast(box(0,0,293,274,9),3);
   let p=box(0,0,293,274,9,V(0,274,'#45484d','#191b1d'),'#838080',1);texture(p,'cloth',.21)
   const cx=146,cy=127;
   // El bolsillo del CD que suena queda con su media luna vacía y su número.
   if(cd&&!enMaquina){
    shadow(()=>dot(cx,cy,116,'#d7d6be'),3,5)
    const rays=['#b5b8c9','#fafef4','#f6c58b','#c690af','#7d8ab3','#a2e2ec','#e2e6dc','#73787f','#cfced3'];
    dot(cx,cy,114,cone(cx,cy,j+.5,...rays,...rays,rays[0]),'#fff',.65)
    for(let i=107;i<114;i+=.7)arc(cx,cy,i,0,tau,'#2a2a3566',.3);
    dot(cx,cy,106,TINTA[cd.tinta]||TINTA[0]);
    for(let i=0;i<14;i++)arc(cx,cy,46+i*4,.16*i+j,pi+i*.14+j,'#ffe5ada6',1);
    mid(nombre(cd.titulo,n),146,55,22,'#f9efd7',900,'',150);
    dot(cx,cy,39,sun(cx,cy));dot(cx,cy,32,'#918f8755','#565870',1)
    dot(cx,cy,17,'#292929','#fdfaf0',1);dot(cx,cy,10,'#15191d','#939395',1)
   }
   P('M5 98H92C92 171 201 171 201 98H288V268H5Z',grad(15,90,223,287,'#ffffff80','#a1c1d03b','#f2f7fab3','#d9d6dd35'),'#f6f5ecbb',1.4)
   scope(()=>{g.setLineDash([3,2]);P('M10 104V262H282V104',null,'#fffffbc4',1.5)})
   const np=cd?cd.pistas.length:0;
   box(14,230,82,27,1,'#f9f0d8');txt(dos(n)+' / '+(cd?np+(np===1?' PISTA':' PISTAS'):'VACÍO'),22,244,11,'#222','left',700,'video')
  });
 }
 function* hojaCarpeta(c){
  if(!patterns.cloth)yield* material('cloth');
  if(!campo)yield* luz();
  if(!carpetaC||carpetaC.width!==fijo.width||carpetaC.height!==fijo.height){release(carpetaC);carpetaC=cv(fijo.width,fijo.height)}
  const paso=fn=>{en(carpetaC);night=false;seed=744;fn()};
  paso(()=>{
   const {W,ht,tall}=geo,{x,y,ew,eh}=panel;
   skin(['#545961','#343741','#1d1e26','#373b43'],'cloth',.74);
   let p=box(x+7,y+7,ew-14,eh-14,10,null,'#0c0f12',6);
   scope(()=>{g.setLineDash([2.7,2]);paint(p,null,'#b9b6a8',2.4)})
   if(tall)box(x,ht/2-12,ew,24,1,V(ht/2-12,24,'#070912','#434647','#0c0f16','#2b2b2e'))
   else box(W/2-13,y,26,eh,1,H(W/2-13,26,'#070912','#434647','#0c0f16','#2b2b2e'))
  });yield;
  for(let j=0;j<2;j++){paso(()=>bolsillo(j,c));yield}
  paso(()=>{
   const {W,ht,tall,kc,pestanas,broche}=geo,{x,y,ew,eh}=panel;
   for(const u of [.21,.5,.79])turn(tall?W*u:W/2,tall?ht/2:ht*u,tall?pi/2:0,()=>box(-23,-5,46,10,5,V(-5,10,'#292a2b','#f3f3f3','#85858b','#18191a')))
   part(pestanas.x,pestanas.y,kc,()=>{
    for(let i=0;i<3;i++){
     let y=52+67*i,x=623+i*7;
     shadow(()=>box(x,y,43,45,6,i?i===1?'#9caeaa':'#e5c08b':'#f37743','#2c2522',.9),2,3);
     mid(['1-2','3-4','5-6'][i],x+22,y+22,13,'#161722');
     line(x+3,y+4,x+39,y+4,'#fff8',.7)
    }
   })
   // Cierre de cuero con su broche de latón.
   part(broche.x,broche.y,kc,()=>{
    let tab=new Path2D('M54 137C37 135 15 123 3 127Q-13 131 -14 151V184Q-13 197 3 200Q26 200 54 187Z');
    cast(tab,7);paint(tab,H(-14,68,'#a2592e','#794227','#a66443','#48271e'),'#351c1b',1.5);texture(tab,'cloth',.38);
    scope(()=>{g.setLineDash([3,2]);P('M46 141Q22 132 5 132Q-8 133 -8 150V183Q-9 196 3 195Q25 194 46 184',null,'#deae71',1)})
    dot(15,163,13,'#4d2818');dot(15,162,11,sun(15,162));dot(15,162,8,R(12,158,13,'#ffefad','#b47631','#604122'));arc(15,162,6,1.2,4.35,'#693e2b',1.1)
   })
   scope(()=>{g.globalCompositeOperation='multiply';g.drawImage(campo,x-.2*ew,y-.36*eh,1.52*ew,1.84*eh)})
  });
  carpetaHecha=c.clave;carpetaPedida=null;
 }
 // ── Hornear cediendo el hilo: un trabajo a la vez, porciones de 3 ms ──
 const canal=new MessageChannel();
 let pendiente=false,cola=[],trabajo=null;
 function encolar(){
  if(pendiente||fin||suspendido||!(trabajo||cola.length))return;
  pendiente=true;canal.port2.postMessage(0)
 }
 function trabajar(){
  pendiente=false;
  if(fin||suspendido)return;
  const start=performance.now();
  do{
   if(!trabajo){trabajo=cola.shift();if(!trabajo)return}
   if(trabajo.next().done){trabajo=null;listo()}
  }while(performance.now()-start<3);
  encolar()
 }
 canal.port1.onmessage=trabajar;
 function rehornear(){
  ready=false;estTeclas=null;claveMar=null;
  const quedan=new Set([campo,fuente,salida,...Object.values(patterns),...Object.values(recortes).flat().map(r=>r.c)]);
  for(const c of buffers)if(!quedan.has(c))release(c);
  vidrio=noche=reloj=carpetaC=bajoExp=bajoMem=null;focos=[];rotulo='';carpetaHecha=carpetaPedida=mostrada=null;
  const w=Math.round(panel.width*dens),h=Math.round(panel.height*dens);
  fijo=cv(w,h);
  trabajo=null;cola=[hornear()];encolar();
 }
 function redimensionar(){
  if(fin||suspendido)return;
  const p=medir();
  if(panel&&['width','height','left','top','aw','ah'].every(k=>p[k]===panel[k]))return;
  panel=p;
  // A pantalla completa de 741 × 395 a densidad 2 o 3, como la lámina; a lo más 4,2 Mpx por lienzo.
  dens=Math.min(3,Math.max(2,devicePixelRatio),Math.sqrt(4200000/(p.width*p.height)));
  layout();rehornear();
 }
 function iluminar(){
  const {x,y,ew:w,eh:h}=panel;
  if(!night&&noche){release(noche);noche=null}
  if(night&&!noche){
   const factor=Math.min(1.65,1480/Math.max(w,h)),A=Math.ceil(w*factor),B=Math.ceil(h*factor);
   const c=noche=cv(A,B),old=g,oz=Z;g=c.getContext('2d');
   try{
    g.setTransform(A/w,0,0,B/h,-x*A/w,-y*B/h);
    box(x-2,y-2,w+4,h+4,0,'#070b13');
    for(const l of focos){
     const p=l.base*.34,cx=l.x+l.w/2,cy=l.y+l.h/2,d=Math.max(l.w,l.h)*.6+l.r*4;
     scope(()=>{g.globalCompositeOperation='lighter';g.globalAlpha=Math.min(.33,.12+p*.55);dot(cx,cy,d,R(cx,cy,d,l.color,l.color+'74',l.color+'00'))});
     scope(()=>{g.shadowColor=l.color;g.shadowBlur=l.r*1.7*factor;box(l.x,l.y,l.w,l.h,l.curve,'#efede6')})
    }
   }finally{g=old;Z=oz}
  }
  scope(()=>{g.globalCompositeOperation='multiply';if(night)g.drawImage(noche,x,y,w,h);else g.drawImage(campo,x-.2*w,y-.36*h,1.52*w,1.84*h)})
 }
 function disco(cd){
  const c=cd.c,enBoca=cd.y-RADIO<BOCA;
  modulo(()=>{
   clip(box(190,32,396,205,0),()=>{
    turn(386,cd.y,cd.rot,()=>{
     g.scale(1,.54);
     cast(dot(0,0,168),18,true);
     dot(0,4,168,'#424049');dot(0,0,168,cone(0,0,.6,'#9c8db2','#60b6b7','#faf9ed','#e5c571','#d8b3a5','#c1b5ce','#503e65','#c6d3d6','#faf6ec','#9c8db2'),'#f6fafa',1.5);
     for(let i=0;i<6;i++)arc(0,0,158+i*1.35,0,tau,'#6a61788f',.47)
     dot(0,0,154,TINTA_RANURA[c.tinta]||TINTA_RANURA[0]);for(let i=0;i<18;i++)arc(0,0,56+i*5.5,i*.036,pi+.28*i,'#f6ad62',1.2)
     dot(0,0,48,sun(0,0));dot(0,0,36,'#87adad');dot(0,0,20,'#121c29','#fffbf7',1.8)
     box(-62,88,124,40,3,'#ead4a8');mid(nombre(c.titulo,c.lugar)+'   '+dos(c.lugar),0,107,22,'#182b36',700,'',116)
    })
    if(enBoca)box(191,32,393,32,0,V(32,32,'#101121ef','#13142700'))
   })
   if(enBoca)line(202,31.8,576,31.8,'#080915',2.4)
  });
 }
 // Por cuadro: el frente fijo, el reloj y la marca del volumen, la pantalla, el cristal, el CD, la luz del cuarto
 // y la luz propia (la pantalla derrama su color sobre el aluminio con el nivel de la música).
 function componer(s,cd){
  if(canvas.width!==fijo.width||canvas.height!==fijo.height){canvas.width=fijo.width;canvas.height=fijo.height}
  en(canvas);
  const lit=LUZ[pal];
  copiar(fijo);
  consola(()=>{
   if(rotulo!==s.display+pal){release(reloj);rotulo=s.display+pal;reloj=sprite(82,36,Z,()=>digits(s.display,8,8,19,lit))}
   g.drawImage(reloj,54,58,82,36);
   txt('CD',40,73,8,lit);if(s.pista)mid(s.pista,143,76,10,lit);
   marca(94,175,55,(s.volumen-.5)*pi*1.5,lit);
  });
  modulo(()=>g.drawImage(salida,192,71,458,168));
  copiar(vidrio.c,vidrio.x,vidrio.y);
  if(cd)disco(cd);
  iluminar();
  const power=.34+.66*(night?0:s.beat||0);
  for(const l of focos)scope(()=>{
   if(l.screen&&cd){
    const k=geo.k,cx=geo.sx+386*k,cy=geo.sy+cd.y*k,cover=new Path2D();
    cover.rect(panel.x-2,panel.y-2,panel.ew+4,panel.eh+4);
    cover.moveTo(cx+170*k,cy);cover.ellipse(cx,cy,170*k,94*k,cd.rot,0,tau);g.clip(cover,'evenodd')
   }
   g.globalCompositeOperation='screen';g.globalAlpha=cap(l.base*power*(night?1.26:1));
   g.drawImage(l.img,l.x-l.pad,l.y-l.pad,l.w+2*l.pad,l.h+2*l.pad);
   g.globalAlpha=cap(l.base*power*.49);line(l.x+l.curve,l.y+l.h+3,l.x+l.w-l.curve,l.y+l.h+3,l.color,1.35);
  });
 }
 function pintar(s){
  if(fin||suspendido)return false;
  const now=performance.now(),dt=tPrev?Math.min(100,now-tPrev):16;tPrev=now;
  if(s.carpeta){
   if(!ready)return false;
   if(carpetaHecha!==s.carpeta.clave){
    if(carpetaPedida!==s.carpeta.clave){
     carpetaPedida=s.carpeta.clave;
     const gen=hojaCarpeta(s.carpeta);gen.carpeta=true;
     cola=cola.filter(x=>!x.carpeta);if(trabajo?.carpeta)trabajo=null;
     cola.push(gen);encolar();
    }
    return false;
   }
   if(mostrada!==carpetaHecha){
    if(canvas.width!==carpetaC.width||canvas.height!==carpetaC.height){canvas.width=carpetaC.width;canvas.height=carpetaC.height}
    const c=canvas.getContext('2d');c.setTransform(1,0,0,1,0,0);c.drawImage(carpetaC,0,0);
    mostrada=carpetaHecha;cuadros++;
   }
   return false;
  }
  mostrada=null;tiempo=s.tiempo;
  estPedido={lugar:s.lugar||0,suena:!!s.suena,exp:!!s.exp};
  if(!ready)return false;
  night=!!s.noche;
  if(estPedido.lugar!==estTeclas.lugar||estPedido.suena!==estTeclas.suena||estPedido.exp!==estTeclas.exp)teclas(estPedido);
  if(vidrio.noche!==night)dibujarVidrio();
  // El CD sigue su pose con inercia corta (los rodillos lo toman o lo sueltan); el dedo lo arrastra.
  const meta=!s.item||!s.paso?null:s.paso===1?POSE.mano:s.paso===2?POSE.ranura:s.fuera?POSE.fuera:POSE.dentro;
  if(!meta||s.item!==cdItem){cdY=meta?meta.y:null;cdRot=meta?meta.rot:0;cdItem=meta?s.item:null}
  let cd=null,animando=false;
  if(meta){
   const objetivo=meta.y+(arrastre||0),f=1-Math.exp(-dt/95);
   cdY=Math.abs(objetivo-cdY)<.25?objetivo:cdY+(objetivo-cdY)*f;
   cdRot=Math.abs(meta.rot-cdRot)<.0005?meta.rot:cdRot+(meta.rot-cdRot)*f;
   animando=cdY!==objetivo||cdRot!==meta.rot;
   if(cdY+RADIO>BOCA)cd={y:cdY,rot:cdRot,c:s.item};
  }
  // La pantalla a lo más 24 veces por segundo, sólo si el mar cambió.
  const v=s.mar,clave=[v.clock,v.wave,v.foam,...v.phases].map(x=>x.toFixed(4)).join();
  let espera=false;
  if(motor!==null&&(clave!==claveMar||palMar!==pal)){
   if(claveMar===null||palMar!==pal||now-tPantalla>=40){pantalla(v);claveMar=clave;palMar=pal;tPantalla=now}
   else espera=true;
  }
  componer(s,cd);
  cuadros++;
  return animando||espera;
 }
 function suspender(value){suspendido=value;if(value)tPrev=0;if(!value&&!fin){redimensionar();encolar()}}
 function destruir(){
  fin=true;cola=[];trabajo=null;canal.port1.close();canal.port2.close();
  for(const c of buffers)release(c);
  fuente=salida=null;paths.clear();trazos.clear();canvas.width=canvas.height=0;
  // La gráfica de DLPHN se suelta (la cámara la vuelve a crear la próxima vez que la use).
  if(usoMotor&&window.flipCaskia)try{flipCaskia.release()}catch(_){}
 }
 return {redimensionar,pintar,suspender,destruir,
  paleta(p){if(p===pal)return;pal=p;if(panel&&!fin)rehornear()},
  arrastrar(a){arrastre=a===null?null:cap(a,-125,100);listo()},
  escala:()=>panel&&geo?panel.k*geo.k:1,
  cerrarCarpeta(){cola=cola.filter(x=>!x.carpeta);if(trabajo?.carpeta)trabajo=null;soltarMaterial('cloth');release(carpetaC);carpetaC=null;carpetaHecha=carpetaPedida=mostrada=null;listo()},
  datos:()=>{
   const vivos=[...buffers].filter(c=>c.width*c.height>0),m=costos.length?[...costos].sort((a,b)=>a-b):[0];
   // Listo: el frente horneado y la pantalla ya pintada por el motor (o el motor descartado).
   return {cuadros,horneados,ready:ready&&motor!==null&&(motor===false||pantallas>0),horneado:ready,pantallas,dlphn,motor,
    msPantalla:{n:costos.length,media:+(costos.reduce((a,b)=>a+b,0)/Math.max(1,costos.length)).toFixed(2),p95:+m[Math.floor(m.length*.95)].toFixed(2),max:+m.at(-1).toFixed(2)},
    lienzos:vivos.length+1,mpx:+((vivos.reduce((s,c)=>s+c.width*c.height,0)+canvas.width*canvas.height)/1e6).toFixed(2),
    cd:cdY===null?null:{y:+cdY.toFixed(2),visible:cdY+RADIO>BOCA},display:rotulo.slice(0,5),noche:night,tiempo,
    marco:panel?[panel.left,panel.top,panel.k]:null,modulo:geo?[geo.sx,geo.sy,geo.k]:null,consola:geo?[geo.ax,geo.ay,geo.a]:null,vertical:!!geo?.tall}}};
}

// Las teclas del estéreo sobre el estado común: ranura, expulsor, pantalla, reloj, rueda (volumen; su centro es
// marcha y pausa), anterior y siguiente, seis memorias; y en la carpeta, dos bolsillos, tres pestañas y el broche.
const FRENTE=['ranura','expulsar','pantalla','counter','volume','anterior','siguiente','memoria1','memoria2','memoria3','memoria4','memoria5','memoria6'];
const CARPETA=['bolsillo1','bolsillo2','hoja1','hoja2','hoja3','broche'];
flipSonoAparatos.registrar({
 id:'estereo',nombre:'ESTÉREO',lienzo:'sonoEstereo',puerta:'ranura',
 textos:{estante:'CARPETA',soporte:'CD',este:'ESTE CD',leyendo:'LEYENDO EL CD',reproducir:'PULSA EL CENTRO DE LA RUEDA',intactas:'TUS DISCOS SIGUEN INTACTOS'},
 puertas:['vacio','mano','ranura','dentro'],
 teclas:{ranura:'ABRIR LA CARPETA',expulsar:'EXPULSAR',pantalla:'PANTALLA',counter:'TIEMPO RESTANTE',volume:'VOLUMEN',
  anterior:'PISTA ANTERIOR',siguiente:'PISTA SIGUIENTE',memoria1:'MEMORIA 1',memoria2:'MEMORIA 2',memoria3:'MEMORIA 3',
  memoria4:'MEMORIA 4',memoria5:'MEMORIA 5',memoria6:'MEMORIA 6',bolsillo1:'BOLSILLO IZQUIERDO',bolsillo2:'BOLSILLO DERECHO',
  hoja1:'HOJA 1 Y 2',hoja2:'HOJA 3 Y 4',hoja3:'HOJA 5 Y 6',broche:'CERRAR LA CARPETA'},
 detector:oido,
 crear(canvas,m){
  const keys=m.teclas;
  let pal='AQUA';try{if(localStorage.getItem(MARCA)==='WARM')pal='WARM'}catch(_){}
  const d=dibujar(canvas,m.colocar,m.pedir,pal);
  let carpeta=null,lista=Array(6).fill(null),version=0,firma='',fuera=false,ultimoItem,fin=false,minuto=0,tPrev=0,qa=null;
  let det=null,nodo=null,buf=null,prevAudio=0,sonaba=false,edad=99;
  const mar={clock:0,wave:0,foam:0,beat:0,phases:[1,1,1]};
  const sonando=t=>['marcha','espera'].includes(t.estado);
  const lugarDentro=v=>v.dentro&&!v.prestado&&v.item?v.item.lugar:0;
  function refrescarLista(){
   flipSonoEstante.de('estereo').lista().then(l=>{
    if(fin)return;lista=l;
    const f=l.map(c=>c?c.rev+c.tinta+c.titulo:'').join('|');if(f!==firma){firma=f;version++}
    m.refrescar()},()=>{});
  }
  refrescarLista();
  function abrirCarpeta(hoja,n){
   if(hoja===undefined){const v=m.vista(),i=lugarDentro(v)?v.item.lugar-1:lista.findIndex(Boolean);hoja=i<0?0:i>>1}
   carpeta={hoja};
   refrescarLista();m.refrescar();
   m.enfocar(keys[n&&!(n%2)?'bolsillo2':'bolsillo1']);
  }
  function cerrarCarpeta(){carpeta=null;d.cerrarCarpeta();m.refrescar();m.enfocar(keys.ranura)}
  // El siguiente toque al CD asomado lo devuelve a su bolsillo: la carpeta se abre en su hoja.
  function sacar(){
   const v=m.vista(),c=v.item,propio=c&&!v.prestado;
   fuera=false;m.preparar(null);
   if(propio)abrirCarpeta((c.lugar-1)>>1,c.lugar);
  }
  // La música mueve el cuadro; sin música el arco en vuelo termina y el mar y la espuma se calman.
  function oir(s,dt){
   if(qa){Object.assign(mar,qa);return false}
   const n=s.estado==='marcha'?m.analizador?.(32768):null;
   if(n){
    if(n!==nodo){nodo=n;det=oido(n.context.sampleRate);buf=new Float32Array(n.fftSize);sonaba=false}
    const ahora=n.context.currentTime;
    if(!sonaba){prevAudio=ahora;sonaba=true}
    const dtA=Math.max(0,ahora-prevAudio),t=m.leer().tiempo;prevAudio=ahora;
    if(t<det.last-.05)det.last=-10;
    n.getFloatTimeDomainData(buf);
    det.leer(buf,dtA,t);
    edad=t-det.last;
    mar.wave=det.wave;mar.foam=det.foam;mar.beat=det.beat;if(det.beat>.005)mar.clock=t;
   }else{
    sonaba=false;
    const f=Math.exp(-dt/220);
    for(const k of ['wave','foam','beat']){mar[k]*=f;if(mar[k]<.004)mar[k]=0}
    edad+=dt/1000;
   }
   mar.phases=[cap((edad-.14)/.83),cap(edad/1.04),cap((edad-.28)/.84)];
   return !n&&(mar.wave>0||mar.foam>0||mar.beat>0||mar.phases.some(p=>p<1));
  }
  function horaReal(){
   const h=new Date();clearTimeout(minuto);
   minuto=setTimeout(()=>{if(!fin)m.pedir()},60050-h.getSeconds()*1000-h.getMilliseconds());
   return dos(h.getHours())+':'+dos(h.getMinutes());
  }
  function mantener(g){
   const q=g.est,dir=g.tecla==='siguiente'?1:-1;
   q.buscando=true;
   m.preseleccion(cap(g.valor+dir*(performance.now()-g.t0)*.032,0,m.vista().transporte.duracion));
   q.paso=setTimeout(()=>mantener(g),70);
  }
  return {...d,
   pintar(s){
    const v=m.vista(),now=performance.now(),dt=tPrev?Math.min(100,now-tPrev):16;tPrev=now;
    if(carpeta)return d.pintar({carpeta:{clave:carpeta.hoja+'|'+lugarDentro(v)+'|'+version,hoja:carpeta.hoja,lista,dentro:lugarDentro(v)}});
    const sigue=oir(s,dt);
    const lugar=v.item&&!v.prestado?v.item.lugar:0;
    return d.pintar({...s,display:v.dentro?s.display:horaReal(),item:v.item,paso:v.paso,fuera,lugar,
     suena:v.dentro&&sonando(s),exp:v.paso===2||fuera,pista:v.item?dos((s.indice||0)+1):'',beat:mar.beat,
     mar:{clock:mar.clock,wave:mar.wave,foam:mar.foam,phases:mar.phases}})||sigue;
   },
   suspender(value){d.suspender(value);if(!value)refrescarLista()},
   destruir(){fin=true;clearTimeout(minuto);d.destruir()},
   datos:()=>({...d.datos(),carpeta:carpeta?carpeta.hoja+1:0,fuera,paleta:pal,resonancia:RESONANCIA,
    saltos:det?det.saltos:0,ataques:det?det.ataques.slice():[],fraccionGrave:det?det.fraccion:0,rmsGrave:det?det.rmsGrave:0,
    picoGrave:det?det.pico:0,frecuencia:det?det.tasa:0,ventanas:det?det.ventanas:0,
    wave:mar.wave,foam:mar.foam,nivel:mar.beat,phases:mar.phases.slice(),lugares:lista.map(c=>c?c.titulo:null),
    // Para comparar con la lámina: fija el mar (nivel, oleaje, espuma, reloj de olas, fases) o lo suelta con null.
    posar(p){qa=p?{...p,phases:[...p.phases]}:null;m.pedir()}}),
   mandos(v){
    const t=v.transporte,suena=sonando(t);
    if(v.item!==ultimoItem){ultimoItem=v.item;refrescarLista()}
    if(!v.dentro)fuera=false;
    if(v.enMano&&carpeta){carpeta=null;d.cerrarCarpeta()}
    const abierta=!!carpeta,lugar=lugarDentro(v);
    for(const id of FRENTE)keys[id].hidden=abierta;
    for(const id of CARPETA)keys[id].hidden=!abierta;
    // En la carpeta, un bolsillo vacío es el que elige archivos: «+ ARCHIVOS» del frente no se encima.
    const archivos=document.getElementById('sonoArchivos');if(archivos&&abierta)archivos.hidden=true;
    const pon=(k,l)=>{keys[k].setAttribute('aria-label',l);keys[k].title=l};
    const meter=v.paso===1?'METER EL CD':'EMPUJAR EL CD';
    pon('ranura',v.enMano?meter:fuera?'SACAR EL CD':'ABRIR LA CARPETA');
    pon('pantalla',v.enMano?meter:fuera?'SACAR EL CD':'PANTALLA '+pal);
    pon('expulsar',v.enMano?'DEVOLVER EL CD':fuera?'METER DE NUEVO':'EXPULSAR');
    keys.expulsar.disabled=!v.item;
    pon('volume','VOLUMEN · '+(v.dentro?(suena?'AL PULSAR, PAUSA':'AL PULSAR, ESCUCHAR'):'SIN CD'));
    for(const k of ['anterior','siguiente','counter'])keys[k].disabled=!v.dentro||fuera;
    keys.counter.setAttribute('aria-pressed',String(v.resto));
    for(let n=1;n<=6;n++){
     const c=lista[n-1];
     pon('memoria'+n,'MEMORIA '+n+' · '+(c?nombre(c.titulo,n):'VACÍA')+(lugar===n?' · EN EL ESTÉREO':''));
     keys['memoria'+n].setAttribute('aria-pressed',String(lugar===n));
    }
    if(carpeta){
     for(let j=0;j<2;j++){
      const n=carpeta.hoja*2+j+1,c=lista[n-1];
      pon('bolsillo'+(j+1),c?(lugar===n?'EN EL ESTÉREO · ':'SACAR EL CD '+dos(n)+' · ')+nombre(c.titulo,n):'LUGAR '+dos(n)+' VACÍO · ELEGIR ARCHIVOS');
     }
     for(let i=0;i<3;i++)keys['hoja'+(i+1)].setAttribute('aria-pressed',String(carpeta.hoja===i));
    }
    return {leyenda:meter};
   },
   foco:paso=>paso===1||paso===2?keys.pantalla:paso===3?keys.volume:keys.ranura,
   atras(){if(!carpeta)return false;cerrarCarpeta();return true},
   pulsar(id){
    const v=m.vista(),t=v.transporte,suena=sonando(t);
    if(id==='ranura'||id==='pantalla'){
     if(v.enMano)m.avanzar();
     else if(v.dentro&&fuera)sacar();
     else if(id==='ranura')abrirCarpeta();
     else{pal=pal==='AQUA'?'WARM':'AQUA';try{localStorage.setItem(MARCA,pal)}catch(_){}d.paleta(pal);m.refrescar()}
    }else if(id==='expulsar'){
     if(v.enMano)m.preparar(null);
     else if(v.dentro){if(fuera)fuera=false;else{if(suena)m.pausa();fuera=true}m.refrescar()}
    }else if(id==='volume'){
     if(!v.dentro){m.aviso(v.enMano?'METE EL CD EN LA RANURA':'ELIGE UN CD DE LA CARPETA');return}
     if(fuera){fuera=false;m.reproducir();m.refrescar()}
     else if(suena)m.pausa();else m.reproducir();
    }else if(id==='anterior'){
     if(t.tiempo>3||!t.indice)m.buscar(0);else m.pista(t.indice-1);
    }else if(id==='siguiente'){
     if(t.indice+1<(v.item?.pistas.length||1))m.pista(t.indice+1);else m.aviso('ES LA ÚLTIMA PISTA');
    }else if(id==='counter')m.contador();
    else if(id.startsWith('memoria')){
     const n=+id.slice(7);
     if(lugarDentro(v)===n){m.aviso('EL CD '+dos(n)+' ESTÁ EN EL ESTÉREO');return}
     abrirCarpeta((n-1)>>1,n);
    }else if(id.startsWith('bolsillo')){
     if(!carpeta)return;
     const n=carpeta.hoja*2+(+id.slice(8)),c=lista[n-1];
     if(!c){m.abrir();return}
     if(lugarDentro(v)===n){cerrarCarpeta();return}
     carpeta=null;d.cerrarCarpeta();m.preparar(c);
    }else if(id.startsWith('hoja')){if(carpeta){carpeta.hoja=+id.slice(4)-1;m.refrescar()}}
    else if(id==='broche')cerrarCarpeta();
   },
   gesto(fase,g,e,dx,dy){
    const v=m.vista();
    if(fase==='inicio'){
     const q=g.est={x:e.clientX,y:e.clientY,movido:false};
     // Mantener la rueda apaga (alto: vuelve al principio y queda a oscuras con sus luces).
     if(g.tecla==='volume'&&v.dentro)q.apagar=setTimeout(()=>{if(!m.vista().dentro)return;q.apagado=true;fuera=false;m.alto();m.refrescar()},700);
     // Mantener anterior o siguiente busca; al soltar se confirma.
     if((g.tecla==='anterior'||g.tecla==='siguiente')&&v.dentro&&!fuera&&v.transporte.duracion)q.buscar=setTimeout(()=>mantener(g),350);
     return;
    }
    const q=g.est;if(!q)return;
    if(fase==='mover'){
     if(Math.hypot(e.clientX-q.x,e.clientY-q.y)>6&&!q.movido){q.movido=true;clearTimeout(q.apagar)}
     if((g.tecla==='pantalla'||g.tecla==='ranura')&&(v.enMano||fuera)&&q.movido){q.arrastre=dy/d.escala();d.arrastrar(q.arrastre)}
     return;
    }
    clearTimeout(q.apagar);clearTimeout(q.buscar);clearTimeout(q.paso);
    d.arrastrar(null);
    if(fase==='cancelar')return;
    if(q.apagado)return true;
    if(q.buscando){if(v.avance!==null)m.buscar(v.avance);return true}
    if(q.arrastre!==undefined){
     const a=q.arrastre;
     // Hacia la ranura: los rodillos lo toman; hacia afuera: vuelve a la mano o a su bolsillo.
     if(v.paso===1){if(a<=-25){m.avanzar();if(a<=-110)m.avanzar()}}
     else if(v.paso===2){if(a<=-15)m.avanzar();else if(a>=45)m.preparar(v.item)}
     else if(fuera){if(a>=25)sacar();else if(a<=-20){fuera=false;m.refrescar()}}
     return true;
    }
    return q.movido&&!g.tecla.startsWith('bolsillo');
   },
   teclado(id,e){
    const v=m.vista();
    if((id!=='anterior'&&id!=='siguiente')||!v.dentro||fuera)return;
    const t=m.leer(),dur=t.duracion;
    if(e.key==='Home'){e.preventDefault();m.alto();return}
    const n={ArrowRight:t.tiempo+10,ArrowUp:t.tiempo+10,ArrowLeft:t.tiempo-10,ArrowDown:t.tiempo-10,End:Math.max(0,dur-1)}[e.key];
    if(n===undefined||!dur)return;
    e.preventDefault();m.buscar(cap(n,0,dur));
   },
  };
 },
});
})();
