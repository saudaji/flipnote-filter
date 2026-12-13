// Tocadiscos de SONO: la lámina 04 en producto. Aparato de SONO (contrato en sono-aparatos.js).
// Capas: base (mesa, zócalo, plancha, plato, tapete, pivote, perilla; una vez por tamaño), encima (pozo de la
// palanca, reloj, rótulos; una vez por tamaño), fijo (disco, etiqueta quieta y funda; al cambiar el estado) y
// por cuadro sólo lo que se mueve: la etiqueta que gira, el brazo con sus sombras, la palanca, el reloj, la marca
// del volumen, el piloto y la luz. El brazo sigue el tiempo real del audio; el radio del surco es la posición.
(() => {
'use strict';
const pi=Math.PI,tau=pi*2,cos=Math.cos,sin=Math.sin,cap=(v,a=0,b=1)=>Math.min(b,Math.max(a,v));
// Geometría de la lámina: eje del plato, pivote del brazo, surco útil 138 → 56, brazo de trabajo 189.
const CEN=[357,165],PIV=[578,96],L=189,DIST=Math.hypot(221,69),A_PUNTA=Math.atan2(112,-152),DESCANSO=-.49;
const anguloDe=p=>Math.atan2(69,-221)-Math.acos(cap((DIST*DIST+L*L-(138-82*cap(p))**2)/(2*DIST*L),-1,1))-A_PUNTA;
const punta=a=>[PIV[0]+L*cos(a+A_PUNTA),PIV[1]+L*sin(a+A_PUNTA)];
const SOL=['#e04c22','#2f8f6a','#3b64a8','#d79a1f','#86498a','#4a4a50'];
const BLOQUE=['#c74025','#256e55','#2c5089','#b8801a','#6c3a70','#3a3a3f'];
const dos=n=>String(n).padStart(2,'0');
const nombre=(t,n)=>(String(t||'').toUpperCase().replace(/[^A-ZÑÁÉÍÓÚÜ0-9 .-]/g,' ').replace(/\s+/g,' ').trim()||'DISCO '+dos(n));
function dibujar(canvas,colocar,listo,alCajon=listo){
 let g,Z,seed=744,night=false,transform,geo,panel,dens=2,repetir=false,enCurso=null;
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
 // Letras de FLIP: TITULAR de plancha, GORDA de portada, VIDEO de ficha. Trazos de flipTipos y flipLetras.
 const AX={peso:.51,ancho:.63};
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
  let f='TITULAR',group=(t+'').replaceAll('…','...').replaceAll('·','.').replaceAll('⅓',' 1/3').replaceAll('•','.');
  let width=Math.min(max,Math.max(s*.75,group.length*s*.69));
  if(font==='video')return matrix(group,x,y,s*.74,c,a,width);
  if(font==='GORDA')f=font;
  let heavy=Number(b)>=850;
  stamp(group,x,y,s*(/[a-z]/.test(group)?.84:.754),c,a,width,f,{...AX,peso:heavy?.87:b===400?.32:AX.peso,cursiva:0})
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
 // Campo de altura aperiódico, la misma secuencia que la lámina. Cede el hilo cada 16 filas.
 // El material se rehace en un lienzo aparte: hasta que está entero, el de antes (su recorte) sigue sirviendo a todo
 // lo que se dibuje entre dos pasos (la funda junto al plato mientras se hornea el cajón, al girar o con MESA).
 function* material(kind){
  const w=1970,h=1130,a=enCurso=cv(w,h),c=a.getContext('2d'),prev=new Float32Array(w);
  const grain=kind==='wood',brush=kind==='metal',tela=kind==='cloth';
  let state=4868+kind.length*69;
  const rnd=()=>((state=(1664525*state+1013904223)>>>0)/4294967296);
  const worm=new Float32Array(w),warp=new Float32Array(w),fibre=Float32Array.from({length:h*2},()=>rnd()-.5);
  for(let i=0;i<w;i++){warp[i]=Math.sin(.012*i)*6+Math.sin(.028*i)*1.7;worm[i]=Math.sin(.004*i)*9}
  for(let y0=0;y0<h;y0+=16){
   const rows=Math.min(16,h-y0),data=c.createImageData(w,rows),v=data.data;
   let j=0;
   for(let y=y0;y<y0+rows;y++){let run=rnd()-.5,left=0,m=0,stretch=sin(y*.018);
    for(let x=0;x<w;x++){
     let n=rnd()+rnd()-1,z=n*.32,l=0;
     if(brush){m=.961*m+.039*n;z=.47*run+.13*n+.54*m;l=72*run+123*m}
     else if(grain){
      let t=y+warp[x]+stretch*worm[x]+Math.sin(y*.049+x*.003)*4;
      let v1=fibre[~~(t+260)],v2=sin(t*.37+2*sin(t*.11));
      z=.16*n+.18*v1+.13*v2;l=62*v1+26*v2+13*sin(t*.064)+22*stretch;
     }else if(tela){z+=.0608*((x%5)-2)*((y%5)-2);l=(y%3-1)*16}
     else{z+=n<-.74?-.48:0;l=n*18}
     let u=(z-left)*.85+(z-prev[x])*.67;prev[x]=left=z;
     let tone=126+l-96*u+65*Math.max(0,-u-.27);
     v[j++]=tone;v[j++]=tone;v[j++]=tone;v[j++]=255}}
   c.putImageData(data,0,y0);
   yield;
  }
  for(const r of recortes[kind]||[])release(r.c);
  delete recortes[kind];
  patterns[kind]=a;enCurso=null;
  volvio();
 }
 // Red de seguridad: un dibujo que no encuentra su material no lanza; lo cuenta, y al volver el material se repinta.
 let faltas=0,falta=false;
 const sinMaterial=()=>{faltas++;falta=true};
 function volvio(){if(!falta)return;falta=false;last={};cajaPrevia=null;if(est)est.pintado=null;listo()}
 function texture(p,kind='abs',alpha=.15){
  scope(()=>{g.globalAlpha*=Math.min(.95,alpha*1.25);g.globalCompositeOperation='soft-light';
  const fuentes=recortes[kind]||(patterns[kind]?[{c:patterns[kind],x:0,y:0}]:null);
  if(!fuentes){sinMaterial();return}
  for(const {c,x,y} of fuentes){
   const m=new DOMMatrix().translate(-185,-136).scale(.56);if(x||y)m.translateSelf(x,y);
   let t=g.createPattern(c,repetir?'repeat':'no-repeat');t.setTransform(m);paint(p,t)}})
 }
 const muestra=(x,y)=>[(x+185)/.56,(y+136)/.56];
 function recortar(kind,[x0,y0,x1,y1]){
  const src=patterns[kind];if(!src)return;
  x0=Math.max(0,Math.floor(x0)-8);y0=Math.max(0,Math.floor(y0)-8);x1=Math.min(src.width,Math.ceil(x1)+8);y1=Math.min(src.height,Math.ceil(y1)+8);
  const c=cv(x1-x0,y1-y0);c.getContext('2d').drawImage(src,-x0,-y0);
  recortes[kind]=[{c,x:x0,y:y0}];release(src);delete patterns[kind]
 }
 function soltarMaterial(kind){release(patterns[kind]);delete patterns[kind]}
 // Del plástico queda la funda (con sus tiras, que muestrean en sus coordenadas locales) y los separadores del cajón.
 function recortarPlastico(){recortar('abs',[...muestra(-127,-115),...muestra(140,190)])}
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
 // La perilla sin su marca: la marca sigue el volumen por cuadro.
 function perilla(x,y,r){
  let col=['#575c61','#28292b','#101214'];
  dot(x,y+1,r+4,'#fff7');dot(x,y,r+4,'#171716');dot(x,y,r+2,sun(x,y));
  cast(dot(x,y-1,r),r*.32);
  dot(x,y-1,r,H(x-r,r*2,'#232425','#828687','#303333','#111','#444','#0c0d0f'),'#141414',.6);
  for(let i=0;i<96;i++)turn(x,y-1,i*tau/96,()=>{line(0,-r,0,-r+4,'#090909a6',1);line(.65,-r+.5,.65,-r+4,'#fff7',.45)})
  dot(x,y-3,r-4,sun(x,y),'#0007',.8);texture(dot(x,y-3,r-5,grad(x-r,y-r,x+r,y+r,...col)),'metal',.18)
  for(let t=r-6;t>1;t-=1.1)arc(x,y-3,t,0,tau,'#00000027',.24)
  wear(x-r*.32,y-r*.17,r*.43,r*.66);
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
 // ── La mesa, el zócalo y la plancha ──
 function mesa(){
  let p=box(-1400,-1100,3600,3000,0,grad(0,0,480,558,'#b27e53','#865138','#4c3027'));
  texture(p,'wood',.86);
  for(let y of [-34,124,297,421])turn(-210,y,.036,()=>{
  line(0,1,1340,1,'#ffce9766',1.4);line(0,0,1340,0,'#25161dc6',1.4);
  for(let i=0;i<45;i++){let x=rand()*1140;line(x,-rand()*12,x+rand()*165,-rand()*7,'#753e2930',.47)}
  });
  for(let [x,y] of [[-5,-7],[637,401]])for(let i=0;i<9;i++)oval(x,y,10+i*6,2+i*1.57,null,'#522c276c',.58);
  let cord='M105 22C61 -72 -14 38 -89 -102';
  shadow(()=>P(cord,null,'#211b24',7.8),4.3,5);P(cord,null,'#474046',5);scope(()=>{g.translate(-1.2,-2.1);P(cord,null,'#c5b69a',.62)})
  // La segunda funda, de cartón oscuro, recoge la luz junto al aparato.
  turn(104,82,-.31,()=>{shadow(()=>box(-176,-144,226,183,2,'#252b29'),4,6);for(let i=0;i<9;i++)arc(-80,-17,50+i*3.5,0,tau,'#b49a60',1.3)})
 }
 function zocalo(){
  let x=106,y=0,w=598,h=346,[a,b,c,d]=['#eabb81','#986039','#5c2c19','#2b1712'];
  let p=new Path2D('M114 0H605Q637 0 652 13L685 40Q704 55 704 72V321Q704 335 690 335H115Q106 335 106 325V10Q106 0 114 0Z');
  scope(()=>{g.translate(0,9);cast(p,20);paint(p,H(x,w,c,d,d,c,d),'#282023',1)});
  for(let i=8;i>0;i--)scope(()=>{g.translate(0,i);paint(p,i===5?'#201820':H(x,w,c,d,c,d))});
  paint(p,grad(x,y,x+w*.38,y+h*1.18,a,b,c),d,.8);
  clip(p,()=>{texture(p,'wood',.85);
  paint(p,null,grad(0,0,330,344,'#fffff4c4','#ffffed3d','#382a325d'),7);
  paint(p,null,grad(50,0,400,350,'#fffef6','#c6baad33','#101019dd'),2.6);
  grit(x+14,6,w-70,7,85)})
 }
 function plancha(){
  let pan=P('M128 14H607Q624 14 636 24L676 57Q686 67 686 85V310Q686 318 678 318H129Q121 318 121 310V22Q121 14 128 14Z',
  grad(123,15,564,325,'#e6ddc5','#c2b599','#a29d92'),'#342820',2.1)
  texture(pan,'metal',.55);relief(pan,121,14,565,304,1.8);
  for(let i=0;i<4;i++)line(671+i,41+i,689+i,57+i,i%2?'#cc9366':'#703825',1.3)
  for(let x of [134,674])for(let y of [26,304])screw(x,y===26&&x===674?78:y,3.7)
 }
 // Masa, borde estroboscópico (quieto a 33⅓ bajo su luz), tapete y sus surcos.
 function plato(){
  let [x,y]=CEN;
  cast(dot(x,y,158),10)
  dot(x,y,158,sun(x,y),'#141414',1.6);
  dot(x,y,155,'#252526')
  for(let i=0;i<164;i++)turn(x,y,i*tau/164,()=>{box(-1,-155,2,3.3,.4,'#c4c1b7');box(0,-150,2,1.7,.4,'#d4cbbd')})
  dot(x,y,147,sun(x,y));
  let mat=dot(x,y,145,'#5a4230','#181920',1);texture(mat,'abs',.6)
  for(let j=0;j<37;j++){let r=31+3*j;arc(x,y,r,0,tau,'#2d211e',1.25);arc(x,y,r+.79,0,tau,'#c98658',.46)}
  for(let j=0;j<460;j++){let a=rand()*tau,r=144*Math.sqrt(rand());dot(x+cos(a)*r,y+sin(a)*r,.3+rand()*.62,j%2?'#2b171899':'#ffc89966')}
  dot(x,y,6,sun(x,y));dot(x-1,y-2,3,'#fed');
 }
 function pivote(){
  shadow(()=>dot(578,96,48,'#211e1c'),4,7);dot(578,96,45,sun(578,96));dot(578,96,42,'#343330');dot(578,96,35,sun(578,96));
  for(let i=0;i<48;i++)turn(578,96,i*tau/48,()=>line(0,-42,0,-39,'#f8e6cb',.6))
  cast(box(537,178,32,15,5),4);box(537,178,32,15,5,V(178,15,'#71695a','#171817'));screw(543,185,3);
  perilla(638,263,29);mid('V O L',638,303,8.5)
 }
 // Lo que la lámina pinta después del brazo y no se mueve.
 function sobreBrazo(){
  well(625,75,27,96,10);line(638,88,638,157,'#ccc3b6',2)
  mid('ELEVAR',638,184,8.6)
  dot(513,212,5,'#2e2d2e')
  txt('SONO',548,216,15,'#3a352c','left',900)
  well(512,249,86,43,5);line(520,286,585,286,'#312922',1.2)
 }
 // Los anillos del disco: una banda por pista, separadas por un surco liso (duraciones aún no confirmadas).
 let huecos=[];
 const LAMINA_HUECOS=[67,82,102,121];
 let nDisco=0;
 for(let r=56;r<139;r+=.52){if(LAMINA_HUECOS.some(a=>Math.abs(a-r)<1))continue;nDisco++}
 nDisco+=3*62*2;
 function etiqueta(s,a){
  const [x,y]=CEN,c=s.item;
  scope(()=>{g.translate(x,y);g.rotate(a);g.translate(-x,-y);
  dot(x,y,44,'#f0dfb0','#000',.7);clip(dot(x,y,43),()=>{box(313,169,88,33,0,BLOQUE[c.tinta]||BLOQUE[0])
  for(let i=0;i<6;i++)arc(339,195,14+i*4.4,0,tau,'#60291b',1.2)
  box(369,169,44,43,0,'#e8b852')})
  mid(nombre(c.titulo,c.lugar),x,y-22,12,'#252220',900,'GORDA',70);mid(dos((s.indice||0)+1)+'     ESTÉREO     A',x,y-11,6);dot(x,y,5,'#272728');dot(x-1,y-2,4,sun(x-1,y-2))
  });
 }
 function disco(s,ritual,conEtiqueta,a){
  let [x,y]=CEN;
  scope(()=>{if(ritual){g.translate(...geo.desvio);cast(dot(x,y,141),17,true)}
  let rays=['#0b0b0d','#151618','#282b33','#0c0c10','#161820','#565962','#131419','#0a090e','#101018'];
  dot(x,y,142,cone(x,y,-2.32,...rays,...rays,rays[0]),'#08070a',1);
  // La secuencia de la lámina se conserva: sus cuatro surcos lisos no consumen azar; los de las pistas reales sí.
  for(let r=56;r<139;r+=.52){
  const hueco=huecos.some(a=>Math.abs(a-r)<1);
  if(LAMINA_HUECOS.some(a=>Math.abs(a-r)<1)){if(!hueco)arc(x,y,r,0,tau,'#080810cb',.27);continue}
  const claro=rand()<.6;
  if(!hueco)arc(x,y,r,0,tau,claro?'#e2e5f033':'#080810cb',.27)
  }
  for(let i=0;i<3;i++)turn(x,y,pi*.12+i*pi*.67,()=>{for(let j=0;j<62;j++)arc(0,0,56+j*1.3,-.12+rand()*.1,.14+rand()*.09,'#fffbef49',.35)})
  arc(x,y,53,0,tau,'#7b787560',1);arc(x,y,51,0,tau,'#000',2)
  grit(326,67,70,2,16)
  if(conEtiqueta)etiqueta(s,a)
  });if(ritual)dot(x,y,5,'#39291e','#dec59d',1)
 }
 // La tinta azul de la mano sobre el título real; la escala es la del dibujo en ese punto (píxeles CSS por unidad).
 // La semilla es la del lugar: el mismo disco se escribe igual en el plato y en el cajón.
 const semillaDe=lugar=>lugar>1?'98-'+(lugar-1):'98';
 const rotulos={};
 function tinta(titulo,x,y,w,h,lugar,clave,renglones=2){
  const M=globalThis.sonoMano;
  if(!M)return null;
  const t=g.getTransform(),escala=Math.sqrt(Math.abs(t.a*t.d-t.b*t.c))/dens;
  const r=M.rotulo(titulo,{x,y,ancho:w,alto:h},semillaDe(lugar),{escala:+escala.toFixed(3),renglones});
  scope(()=>{g.lineCap=g.lineJoin='round';const a=g.globalAlpha;
   for(const q of r.trazos){g.globalAlpha=a*q.opacidad;paint(new Path2D(q.d),null,'#173451',q.grosor)}});
  rotulos[clave]={texto:r.texto,ojo:+r.ojo.toFixed(2),renglones:r.renglones,recortado:r.recortado};
  return r;
 }
 // Tira de papel pegada, rasgada desigual en los dos extremos, con el título a mano.
 function tiraPapel(titulo,x,y,w,h,lugar,angulo,col,clave){
  turn(x,y,angulo,()=>scope(()=>{
   let p=new Path2D();p.moveTo(.3,0);p.lineTo(w-1,0);
   for(let j=1;j<11;j++)p.lineTo(w-(j*7%4)*.54,j*h/11);
   p.lineTo(w,h);p.lineTo(0,h);
   for(let j=1;j<11;j++)p.lineTo((j*5%7)*.36,h-j*h/11);
   p.closePath();
   shadow(()=>paint(p,col),1.15,1.26,'#35212ead');
   texture(p,'abs',.37);line(2,.4,w-2,.4,'#fff9',.6);
   tinta(titulo,4,1,w-8,h-2,lugar,clave)
  }))
 }
 function objetivo(x,y,w,h,r,c){
  const b=box(x,y,w,h,r);
  scope(()=>{g.shadowBlur=6*Z;g.shadowColor=c;paint(b,c+'18',c,2.5);g.shadowBlur=0;g.setLineDash([7,4]);paint(box(x+4,y+4,w-8,h-8,r),null,c,1)})
 }
 function flecha(x,y,c,k=1){turn(x,y,0,()=>P('M-4 -10H4V0H10L0 10L-10 0H-4Z',c,'#27232c55',.6),k)}
 // Lo que trae cada lugar de fábrica (lámina 04-cajón): la portada, su papel y la ficha de fonoteca. El color del
 // sol es la tinta real del disco. El sello impreso es la primera palabra del título (dos si la primera es corta).
 const PORTADAS=[['#f1dfb7','#eb912b','#185457','#efc373'],['#c4d9da','#7caabc','#15425b','#f0dabe'],
  ['#f5d8a1','#d44531','#733445','#e9a632'],['#e6d6ae','#55281e','#6f3727','#cda767'],
  ['#d6e6c1','#196f71','#163844','#f3e8b0'],['#f4d1a6','#cb3957','#443756','#e79c7d']];
 const fabrica=c=>((c?.lugar||1)-1)%6;
 function sello(c){
  const t=nombre(c.titulo,c.lugar).split(/[\s/]+/).filter(Boolean);
  const s=t[0]&&t[0].length<=2&&t[1]?t[0]+' '+t[1]:t[0]||'DISCO';
  return s.slice(0,10);
 }
 // rotulo: la funda del cajón (tira arriba con la mano, sello abajo); sin él, la del plato (LADO A impreso arriba,
 // tira con la mano abajo, como en la hoja de la mano).
 function portada(c,z,rotulo,clave){
  const n=fabrica(c),[papel,centro,banda,contraste]=PORTADAS[n],sol=SOL[c.tinta]||SOL[0];
  cast(box(-89,-110,197,219,1),z)
  box(-85,-112,196,218,0,'#f0e6c7','#593a29',1);box(-84,-110,201,214,1,'#2d211e');
  box(-85,-108,199,211,0,'#fff9e9')
  let p=box(-89,-115,196,219,1,papel,'#70412b',.5)
  clip(p,()=>{
   if(n===0){
    dot(12,-10,77,sol);dot(12,-10,59,centro)
    for(let j=0;j<15;j++)arc(12,-10,46-j*3,0,tau,'#f9bb55',1.6)
    for(let j=0;j<22;j++){let yy=j*4+2;P('M-92 '+yy+' Q-28 '+(yy-28)+' 8 '+yy+' T112 '+(yy-16)+' V112 H-92Z',j%2?banda:contraste)}
   }else scope(()=>{
    box(-85,-70,194,140,0,banda);
    if(n===1){
     box(-80,-72,200,144,0,V(-70,150,'#233f69','#428cab','#78babc'));
     for(let j=0;j<6;j++)turn(-65+23*j,-42+j*16,-.18,()=>{
      for(let i=0;i<8;i++)oval(i*8,3*sin(i*.65),12,7+3*sin(i*.7),i%2?'#eee2cb':'#f7eacb');
      box(-6,5,66,3,0,centro)
     });
    }else if(n===2){
     dot(10,-4,58,sol);
     for(let i=0;i<15;i++)turn(10,-4,i*pi/7.5,()=>P('M0 -9L8 -78L-4 -78Z',contraste));
     dot(10,-4,28,centro);
    }else if(n===3){
     for(let i=0;i<11;i++)dot(-42+i*14,16+sin(i*.7)*25,42,i%2?sol:centro);
     for(let i=0;i<8;i++)arc(2,0,29+i*7,.23,4.4,'#ffdf9577',1);
    }else if(n===4){
     dot(44,-23,33,contraste);
     for(let i=0;i<24;i++)for(let j=-2;j<5;j++)arc(j*54+10,24+i*4,46,4.06,5.37,i%6?sol:contraste,2.4)
    }else{
     for(let i=0;i<12;i++)turn(13,0,i*pi/6,()=>oval(0,-38,13,40,i%2?centro:contraste));
     dot(13,0,27,sol);dot(13,0,15,banda)
    }
    box(-85,-115,194,45,0,papel)
   })
   box(-89,71,197,35,0,papel);box(-89,-115,11,221,0,H(-89,11,'#674031','#cc9566','#f7d393','#b88f63'))
   if(rotulo)tiraPapel(c.titulo,-72,-109,114,27,c.lugar,-.023,'#fff1c6',clave);
   else txt('LADO A',-69,-90,27,'#18302c','left',900,'GORDA',104);
   if(rotulo)txt(sello(c),-69,89,14,'#212725','left',900,'GORDA',92);
   else tiraPapel(c.titulo,-73,76,133,25,c.lugar,-.022,'#fff1c6',clave);
   txt('33⅓',94,88,11,'#232826','right');
   for(let i=0;i<240;i++){let x=rand()*201-90;line(x,-114,x+1,-114+rand()*4,'#fff8',.6)}
   texture(p,'abs',.31)
   // Disco retirado de fonoteca, marca de presión y papel desprendido.
   arc(10,-5,93,-1.38,1.19,'#fff2cd57',1.5);arc(10,-5,92,1.58,3.6,'#32171840',.72)
   turn(71,-72,.14,()=>{
    let t=box(-27,-14,54,26,1,'#ead6ab','#614538',.55);texture(t,'abs',.5);
    mid('FONOTECA',0,-7,6.3,'#673d2a');mid('B  '+(2419+n),0,4,10,'#392519',700,'video')})
   P('M107 85L87 104L108 104Z','#b89468');P('M106 84L88 103L87 88Z','#fbecc1','#a6784c',.43)
  })
  turn(-83,82,-pi/2,()=>txt(dos(c.lugar)+'    /   '+sello(c)+'     •    A',0,0,7,'#412318'))
 }
 // La funda del plato: la misma portada, abierta por la derecha junto al disco.
 function funda(s,ritual){
  const [ax,ay,an,sx,sy]=ritual?geo.funda.ritual:geo.funda.normal;
  turn(ax,ay,an,()=>{g.scale(sx,sy);portada(s.item,ritual?14:8,false,'tocadiscos')})
 }
 // Rodamiento, contrapeso con anillo de ajuste y brazo tubular en S. Su sombra gira con él.
 function brazo(angle,alzado){
  scope(()=>{g.translate(578,96);g.rotate(angle);g.translate(-578,-96);
  turn(578,96,.69,()=>{
  cast(box(-23,-91,46,40,5),15,true)
  shadow(()=>box(-12,-92,24,94,6,H(-12,24,'#474849','#fff','#585858','#141517')),4,5)
  box(-23,-91,46,40,5,H(-23,46,'#181713','#656460','#262625','#0a0a0a','#342f2d'),'#0e0a06',1)
  box(-24,-64,48,11,2,H(-24,48,'#736e65','#fff','#d9d3c5','#68645f'))
  for(let i=0;i<20;i++)line(-21+2.2*i,-63,-21+2.2*i,-58+(i%5?0:4),'#343334',.7)
  })
  let spine='M578 96L520 178Q508 194 490 197L447 205';
  shadow(()=>P(spine,null,'#332c2a',13),17,7,'#170d1ee0')
  scope(()=>{g.translate(7,12);P(spine,null,'#35243482',14);P(spine,null,'#151222ab',9)})
  for(let [c,w,dx] of [['#393939',11,0],['#abaeac',9,0],['#edeadf',6,-.9],['#fffdfa',2,-2.4]]){
  scope(()=>{g.translate(dx,dx);P(spine,null,c,w)})}
  dot(578,96,24,sun(578,96));dot(578,96,17,'#1c1b1a');dot(578,96,10,sun(578,96));screw(578,96,5)
  turn(452,204,-.18,()=>{
  cast(box(-24,-11,37,22,3),alzado?13:7,true)
  box(-22,-11,33,22,3,V(-11,22,'#53514e','#161615','#222'))
  box(-26,-9,8,19,2,'#df4323');for(let j of [-5,5])screw(-9,j,2.8)
  P('M-7 9L-13 27L-9 27L0 10Z','#c7c3b4','#121212',.65)
  })
  })
 }
 // Caja del brazo en unidades para un ángulo, con el alcance de sus sombras (abajo y a la derecha).
 const BRAZO_PUNTOS=(()=>{
  const q=[[578-26,96-26],[578+26,96+26],[520,178],[508,194],[490,197],[447,205],[454,217]];
  for(const [x,y] of [[-24,-92],[24,-92],[-24,2],[24,2]])q.push([578+x*cos(.69)-y*sin(.69),96+x*sin(.69)+y*cos(.69)]);
  for(const [x,y] of [[-26,-11],[13,-11],[-26,27],[13,27]])q.push([452+x*cos(-.18)-y*sin(-.18),204+x*sin(-.18)+y*cos(-.18)]);
  return q;
 })();
 function cajaBrazo(a){
  let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;
  for(const [x,y] of BRAZO_PUNTOS){
   const u=578+(x-578)*cos(a)-(y-96)*sin(a),v=96+(x-578)*sin(a)+(y-96)*cos(a);
   x0=Math.min(x0,u);y0=Math.min(y0,v);x1=Math.max(x1,u);y1=Math.max(y1,v);
  }
  return [x0-26,y0-26,x1+50,y1+56];
 }
 function lamparas(){return [{x:513,y:251,w:83,h:40,color:'#ffae4a',p:.39,r:29,curve:4},{x:508,y:207,w:10,h:10,color:'#ff7c32',p:.29,r:16,curve:4}]}
 function medir(){
  const rect=canvas.getBoundingClientRect(),css=getComputedStyle(canvas);
  const edge=name=>Math.max(0,parseFloat(css.getPropertyValue('--'+name))||0);
  const width=Math.max(1,rect.width),height=Math.max(1,rect.height);
  const left=edge('izq'),right=edge('der'),top=edge('arriba'),bottom=edge('abajo');
  const aw=Math.max(1,width-left-right),ah=Math.max(1,height-top-bottom);
  return {width,height,left,top,aw,ah,vertical:aw/ah<1.23}
 }
 // Horizontal: el encuadre de 792 × 430 de la lámina alrededor del frente de 704 × 346.
 // Vertical: el zócalo arriba a todo lo ancho y la funda debajo del plato. Nada exige girar.
 function layout(){
  const p=panel,d=dens,AW=p.aw*d,AH=p.ah*d,L0=p.left*d,T0=p.top*d;
  let z,ox,oy;
  if(!p.vertical){z=Math.min(AW/792,AH/430);ox=L0+(AW-z*704)*.5;oy=T0+(AH-z*346)*.5}
  else{z=Math.min(AW/638,AH/680);ox=L0+AW*.5-z*405;oy=T0+(AH-z*680)*.5+z*14}
  transform=[z,0,0,z,ox,oy];Z=z;
  geo=p.vertical?{vertical:true,funda:{normal:[357,520,-.06,1.22,1.10],ritual:[357,516,-.02,1.46,1.31]},desvio:[0,175]}
   :{vertical:false,funda:{normal:[87,178,-.122,1.22,1.10],ritual:[112,178,-.038,1.46,1.31]},desvio:[-119,3]};
  // Lo que se ve, en unidades. Si la mesa de la lámina (su veta cubre 1103 × 633) o su ventana no alcanzan los
  // bordes —en vertical—, la mesa se agranda y la luz se estira hasta ellos. En 741 × 395 y 1280 × 800 es la lámina.
  const vx0=-ox/z,vy0=-oy/z,vx1=(p.width*d-ox)/z,vy1=(p.height*d-oy)/z;
  const cubre=vx0>=-185&&vy0>=-136&&vx1<=918&&vy1<=497;
  if(!cubre){
   const k=Math.max((vx1-vx0)/1103,(vy1-vy0)/633)*1.02;
   geo.mesa=[(vx0+vx1)/2-k*366.5,(vy0+vy1)/2-k*180.5,k];
  }
  geo.luz=vx0>=-231&&vy0>=-190&&vx1<=936&&vy1<=536?[-231,-190,1167,726]:[vx0-2,vy0-2,vx1-vx0+4,vy1-vy0+4];
  const areas={disco:{x:212,y:20,w:290,h:290},brazo:{x:518,y:30,w:78,h:120},palanca:{x:624,y:72,w:30,h:102},
   counter:{x:512,y:249,w:86,h:43},volume:{x:605,y:230,w:66,h:66},archivos:{x:327,y:135,w:60,h:60},
   funda:p.vertical?{x:247,y:398,w:220,h:236}:{x:-15,y:50,w:220,h:250}};
  geo.areas=areas;geo.marco={left:ox/d,top:oy/d,k:z/d};
  if(!est)colocar(areas,geo.marco);
 }
 const capas={};
 function capa(nombre,x0,y0,x1,y1){
  const w=Math.round(panel.width*dens),h=Math.round(panel.height*dens);
  const pts=[[x0,y0],[x1,y1]].map(([x,y])=>[x*transform[0]+transform[4],y*transform[3]+transform[5]]);
  const ax=Math.max(0,Math.floor(Math.min(pts[0][0],pts[1][0]))),ay=Math.max(0,Math.floor(Math.min(pts[0][1],pts[1][1])));
  const bx=Math.min(w,Math.ceil(Math.max(pts[0][0],pts[1][0]))),by=Math.min(h,Math.ceil(Math.max(pts[0][1],pts[1][1])));
  return capas[nombre]={c:cv(Math.max(1,bx-ax),Math.max(1,by-ay)),x:ax,y:ay};
 }
 function usar(c,dx=0,dy=0){g=c.getContext('2d');g.setTransform(transform[0],0,0,transform[3],transform[4]-dx,transform[5]-dy)}
 function copiar(c,x=0,y=0){scope(()=>{g.resetTransform();g.drawImage(c,x,y)})}
 let base,fijo,campo,noche,contador,rotulo='',focos=[],recipe,ready=false,fin=false,suspendido=false,semilla=744;
 let last={},cuadros=0,horneados=0,giro=.06,omega=0,ang=DESCANSO,palanca=-41,arrastre=null,tPrevio=0,cajaPrevia=null;
 function* piezas(){
  focos=[];
  for(const l of lamparas()){
   const pad=2*l.r;
   const img=sprite(l.w+2*pad,l.h+2*pad,Math.min(2,Z),()=>{
    emission(pad,pad,l.w,l.h,l.color,l.p,l.r,l.curve);
    alpha(l.p*.49,()=>line(pad+l.curve,pad+l.h+3,pad+l.w-l.curve,pad+l.h+3,l.color,1.35))
   });
   focos.push({...l,pad,img});
   yield;
  }
 }
 function* preparar(){
  for(const k of ['wood','metal','abs'])if(!patterns[k])yield* material(k);
  if(!campo)yield* luz();
  seed=744;night=false;
  g=base.getContext('2d');g.setTransform(...transform);
  if(geo.mesa)scope(()=>{g.translate(geo.mesa[0],geo.mesa[1]);g.scale(geo.mesa[2],geo.mesa[2]);mesa()});else mesa();
  yield;
  zocalo();yield;
  plancha();yield;
  plato();semilla=seed;yield;
  pivote();yield;
  const e=capa('encima',495,62,668,300);
  usar(e.c,e.x,e.y);sobreBrazo();yield;
  yield* piezas();
  // Tras hornear: madera y metal ya no se usan; del plástico queda sólo el papel de la funda y su ficha.
  // Si el cajón está abierto y espera su horneado (se giró o se entró/salió de MESA con él), la madera y el plástico
  // enteros le sirven: los suelta y recorta él al terminar (o cerrarCajon si se cierra antes).
  soltarMaterial('metal');
  if(!(est&&estSucia)){soltarMaterial('wood');recortarPlastico()}
 }
 // ── El cajón de discos (lámina 04-cajón): el estante dentro del mismo lienzo ──
 // Una capa al abrirlo (cediendo el hilo): la mesa de nogal, el cajón con sus dos carriles, los separadores con su
 // ficha y las fundas reales con su tira a mano (LIBRE en los vacíos, EN USO la del plato). Por cambio sólo se
 // compone: la capa, el separador del disco que está en la mano (redibujado en su franja visible, con su letrero) y
 // la funda levantada, un recorte horneado al tomarla; encima la luz de la ventana. Sin cuadros si nada cambia.
 let est=null,cg=null,estLleno=null,estMano=null,estReceta=null,estSucia=false,estHechos=0,estFirma='';
 function medirCajon(){
  const p=panel,aw=p.aw,ah=p.ah,tall=p.vertical;
  const k=tall?Math.min(aw/660,ah/700):Math.min(aw/704,ah/356),W=aw/k,H=ah/k;
  const a=W/2-306,b=15,w=612,h=H-40,bajo=b+h-31,alto=b+23;
  const altoDisco=Math.min(185,(bajo-alto)*.565),dy=(bajo-alto-altoDisco+2)/2;
  const laterales=[W/2-143.5,W/2+143.5];
  const sitios=Array.from({length:6},(_,i)=>{
   const j=Math.floor(i/3),fila=i%3,lado=j?-1:1,x=laterales[j];
   return {j,fila,lado,izq:j===0,cx:x+lado*(2-fila)*2.5,y:alto+fila*dy};
  });
  const pe={left:p.left,top:p.top,k,w:W,h:H,x:-p.left/k,y:-p.top/k,ew:p.width/k,eh:p.height/k};
  return {pe,W,H,a,b,w,h,bajo,alto,altoDisco,dy,laterales,sitios,t:[k*dens,0,0,k*dens,p.left*dens,p.top*dens],Z:k*dens};
 }
 // El cajón lleva su propia semilla (la secuencia de la lámina) aunque el plato pinte entre dos pasos, y sus
 // materiales se repiten más allá de su tamaño si el cajón es más alto que ellos (vertical).
 let semillaCajon=744;
 function conCajon(c,fn){
  const viejo=[transform,Z,g,seed];
  transform=cg.t;Z=cg.Z;g=c.getContext('2d');g.setTransform(...transform);
  seed=semillaCajon;repetir=true;
  try{fn()}finally{semillaCajon=seed;repetir=false;[transform,Z,g,seed]=viejo}
 }
 function nogal(){
  const {x,y,ew:w,eh:h}=cg.pe;
  const tabla=box(x-4,y-4,w+8,h+8,0,grad(x,y,w*.6,h*1.2,'#c38c5e','#966142','#583324'));
  if(!patterns.wood)sinMaterial();else scope(()=>{
   let q=g.createPattern(patterns.wood,'no-repeat');
   q.setTransform(new DOMMatrix().translate(x-5,y-5).scale((w+10)/1970,(h+10)/1130));
   g.globalCompositeOperation='soft-light';g.globalAlpha=.86;paint(tabla,q)
  });
  for(let v of [.17,.59,.86])turn(x-60,y+h*v,.024,()=>{
   line(0,1.3,w+110,1.3,'#f9cea778',.9);line(0,0,w+110,0,'#382127cd',1.6);
   for(let j=0;j<65;j++){const a=rand()*w;line(a,-rand()*12,a+rand()*154,-rand()*9,'#5e312c58',.42)}
  });
  for(let j=0;j<10;j++)oval(312,h-50,8+6*j,2+j*1.7,null,'#512f3172',.7)
 }
 function duela(x,y,w,h,vertical=false){
  const q=box(x,y,w,h,2,vertical?H(x,w,'#3f261e','#b2753e','#dc9d5a','#7c4325','#422729'):
   V(y,h,'#efc083','#bb7a46','#935533','#76402a','#3f2625'),'#45261c',.85);
  if(!patterns.wood)sinMaterial();else scope(()=>{
   const p=g.createPattern(patterns.wood,'no-repeat');
   // Como en la lámina, la veta de las duelas verticales corre en el mismo sentido que la de las horizontales.
   const m=new DOMMatrix().translate(x,y);
   p.setTransform(m.scale(((vertical?h:w)+2)/1970,((vertical?w:h)+1)/265).translate(0,-Math.floor((x+y)*3)%701));
   g.globalCompositeOperation='soft-light';g.globalAlpha=.95;paint(q,p)
  });
  relief(q,x,y,w,h,1.9);
  for(let i=0;i<25;i++){
   const a=x+rand()*w,b=y+rand()*h;
   if(vertical)line(a,b,a+.48,Math.min(y+h,b+rand()*56),'#28132347',.5);
   else line(a,b,Math.min(x+w,a+rand()*49),b+.22,'#381a193d',.5)
  }
 }
 function tirador(x,y){
  turn(x,y,0,()=>{
   const b=box(-43,-9,86,20,2);
   shadow(()=>paint(b,V(-9,20,'#76502c','#e0be80','#ae8546','#493023'),'#3d241e',.65),2,2);
   well(-31,-5,62,12,5,'#2b1817');inset(-31,-5,62,12,5,4);
   for(const lado of [-1,1])screw(lado*37,0,3.4);
   shadow(()=>box(-32,-4,64,8,4,V(-4,8,'#ffffc8','#c99a5b','#a5743a','#5b321c')),4,4);
   line(-29,-2,29,-2,'#fff0b688',.8)
  })
 }
 // El separador con su ficha de inventario fija al tabique (no viaja con el disco) y, en un hueco, su letrero.
 function separador(i,modo){
  const {cx:x,y,izq}=cg.sitios[i],w=253,h=cg.altoDisco,nuevo=modo==='soltar',c=nuevo?'#ffe178':'#dfc087';
  turn(x,y,0,()=>{
   const p=box(-w/2,0,w,h,5,V(0,h,c,'#926b44','#6b4c37','#65422a'),'#492a1b',.8);
   shadow(()=>paint(p,'#a7825733'),3,4);
   texture(p,'abs',.38);
   line(-w/2+2,2,w/2-2,2,'#fff3d6a8',.97);
   for(let a=0;a<5;a++)line(-w*.46,40+a*19,w*.46,40+a*19,'#59352168',.43);
   if(modo){
    const d=modo==='mano'?'EN MANO':nuevo?'SOLTAR AQUÍ':modo==='uso'?'EN USO':'LIBRE';
    box(-w/2+9,7,w-18,32,3,nuevo?'#ffc45d':'#ead5a7','#65492e',.87);
    if(nuevo){objetivo(-w/2+5,3,w-10,41,4,'#ffe48a');flecha(izq?-w*.34:w*.34,23,'#73331d',.79)}
    mid(d,modo==='mano'?(izq?-65:65):nuevo?(izq?-20:20):0,23,11,'#55331b',800,'TITULAR');
    if(i%3===2){
     for(let k=0;k<8;k++)arc(0,99,36+k*2.4,0,tau,'#3e241c38',.86);
     mid(dos(i+1),0,99,24,'#4f3424aa',800,'GORDA')
    }
   }
  })
 }
 function placa(x,y,n,activa){
  turn(x,y,0,()=>{
   const p=box(-13,-10,26,21,2,H(-13,26,'#553d2c','#f1c485','#966337'),'#41271d',.7);
   shadow(()=>paint(p,'#8b5f3042'),1.7,2);
   box(-10,-7,20,15,1,activa?'#ffcf71':'#f5e2b2','#493025',.65);
   mid(dos(n+1),0,0,10,'#422b20',800,'video')
  })
 }
 const GIRO_FUNDA=[-.011,.006,-.008,.007,-.009,.006];
 function fundaEnCajon(i,c){
  const {cx,y,lado,fila}=cg.sitios[i],kx=1.195+.007*fila,ky=cg.altoDisco/218;
  turn(cx,y+4,GIRO_FUNDA[i],()=>{g.transform(kx,0,-.025*lado,ky,-12*kx,115*ky);portada(c,4.2,true,'cajon'+c.lugar)})
 }
 function* escenaCajon(){
  const {W,a,b,w,h,bajo,alto,laterales}=cg;
  nogal();yield;
  // Dos carriles de montajes. El borde delantero y las uniones a dedos tapan los pies.
  const fondo=box(a,b,w,h,7);
  cast(fondo,13);shadow(()=>paint(fondo,'#51301f','#371d18',1.3),8,6);
  box(a,b+9,w,h+4,5,'#482821','#351c19',1);
  duela(a+1,b,w-2,23);
  duela(a,b+2,30,h-5,true);duela(a+w-30,b+2,30,h-5,true);
  const hueco=well(a+27,alto-6,w-54,bajo-alto+12,5,'#281c1a');
  texture(hueco,'cloth',.6);inset(a+27,alto-6,w-54,bajo-alto+12,5,12);
  duela(W/2-9,alto-3,18,bajo-alto+9,true);
  yield;
  for(let i=0;i<6;i++){
   const c=est.slots[i],uso=est.enUso===i+1,{j,y}=cg.sitios[i];
   separador(i,!c?'libre':uso?'uso':null);
   if(c&&!uso)fundaEnCajon(i,c);
   placa(j?a+w-15:a+15,y+20,i,false);
   yield;
  }
  // Frente macizo, ranura oblonga, esquinas con uniones y cuatro cabezas avellanadas.
  duela(a,bajo,w,40);
  for(const u of [a+1,a+w-26])for(let k=0;k<3;k++)box(u,bajo+2+12*k,25,6,0,H(u,25,'#48281d','#925832','#744329'),'#361e1666',.6)
  for(let u of [a+41,a+w-41]){screw(u,bajo+17,4.2);screw(u,27,4.1)}
  tirador(laterales[0],bajo+16);tirador(laterales[1],bajo+16);
  turn(W/2,bajo+17,0,()=>{
   shadow(()=>box(-67,-12,134,24,1,H(-67,134,'#875833','#e5c085','#ab7442','#7b5037'),'#3f271a',.7),1.5,2.4);
   box(-59,-8,118,16,1,'#eddbb1','#573016',.9);
   mid('FONOTECA    /    33⅓',0,.6,10.8,'#3c2a22',800,'TITULAR');
   for(let k of [-1,1])dot(k*63,0,1.8,sun(k*63,0))
  });
 }
 const firmaCajon=()=>est?[cg.W,cg.H,cg.Z,est.enUso,est.slots.map(c=>c?[c.lugar,c.rev,c.titulo,c.tinta].join(':'):'').join('|'),!!globalThis.sonoMano].join('/'):'';
 function* hornearCajon(){
  const firma=firmaCajon();
  for(const k of ['wood','cloth','abs'])if(!patterns[k])yield* material(k);
  const llena=cv(base.width,base.height);
  semillaCajon=744;
  const pasos=escenaCajon();
  for(;;){let r;conCajon(llena,()=>{r=pasos.next()});if(r.done)break;yield}
  estFirma=firma;
  release(estLleno);release(estMano?.c);estMano=null;estLleno=llena;
  // Tras hornear: madera y tela no se vuelven a usar; del plástico queda su recorte de siempre.
  soltarMaterial('wood');soltarMaterial('cloth');recortarPlastico();
 }
 // La pose del disco en la mano (la de la lámina en «mano»): fuera de su carril, hacia el otro, más grande y alta.
 function poseMano(i){
  const {cx,y}=cg.sitios[i],d=i<3?1:-1,k=Math.min(1.28,(cg.H-41)/252);
  return {x:cx+d*168,y:cap(y+73,133*k,cg.H-122*k),k,a:d*-.128};
 }
 function hornearMano(i){
  release(estMano?.c);estMano=null;
  const c=est.slots[i];if(!c)return;
  const q=poseMano(i),ca=Math.abs(cos(q.a)),sa=Math.abs(sin(q.a));
  // La funda y el disco que asoma (–101…130 × –118…107 alrededor del centro) más el alcance de la sombra de z = 16.
  const rx=(140*ca+125*sa+50)*q.k,ry=(140*sa+125*ca+50)*q.k;
  const lienzo=cv(Math.ceil(2*rx*cg.Z),Math.ceil(2*ry*cg.Z));
  const viejo=[transform,Z,g],save=seed;
  Z=cg.Z;transform=[Z,0,0,Z,rx*Z,ry*Z];g=lienzo.getContext('2d');g.setTransform(...transform);
  seed=744+i*97;
  try{
   turn(0,0,q.a,()=>{
    g.scale(q.k,q.k);Z*=q.k;g.translate(-12,5);
    // El canto abierto deja asomar la cara B bajo la camisa de papel.
    shadow(()=>dot(36,-4,94,'#1c191c'),6,6);
    for(let i=0;i<30;i++)arc(36,-4,65+i*.95,0,tau,'#94837c6b',.32);
    portada(c,16,true,'mano')
   })
  }finally{[transform,Z,g]=viejo;seed=save}
  estMano={c:lienzo,rx,ry,i};
 }
 function pintarCajon(){
  const firma=[est.levantado,est.arrastre?[est.arrastre.x.toFixed(1),est.arrastre.y.toFixed(1),est.arrastre.sobre].join(','):'',canvas.width].join('/');
  if(firma===est.pintado)return false;
  if(canvas.width!==estLleno.width||canvas.height!==estLleno.height){canvas.width=estLleno.width;canvas.height=estLleno.height}
  const viejo=[transform,Z];
  transform=cg.t;Z=cg.Z;
  try{
   g=canvas.getContext('2d');g.setTransform(...transform);
   copiar(estLleno);
   const i=est.levantado-1;
   if(i>=0){
    const {cx,y,fila,j}=cg.sitios[i],sobre=!!est.arrastre?.sobre,franja=fila<2?cg.dy:cg.altoDisco+8;
    clip(box(cx-131,y-1,262,franja+1,0),()=>separador(i,sobre?'soltar':'mano'));
    if(sobre)placa(j?cg.a+cg.w-15:cg.a+15,y+20,i,true);
    if(!estMano||estMano.i!==i)hornearMano(i);
    const q=poseMano(i),a=est.arrastre,x=a?a.x-a.dx:q.x,yy=a?a.y-a.dy:q.y;
    if(estMano)g.drawImage(estMano.c,x-estMano.rx,yy-estMano.ry,2*estMano.rx,2*estMano.ry);
   }
   const {x,y,ew,eh}=cg.pe;
   scope(()=>{g.globalCompositeOperation='multiply';g.drawImage(campo,x-.2*ew,y-.36*eh,1.52*ew,1.84*eh)});
  }finally{[transform,Z]=viejo}
  est.pintado=firma;cuadros++;
  return false;
 }
 function abrirCajon(slots,enUso){
  const nuevo=!est;
  est={...(est||{levantado:0,arrastre:null}),slots,enUso};
  cg=cg&&!nuevo?cg:medirCajon();
  if(est.levantado&&!slots[est.levantado-1])est.levantado=0;
  est.pintado=null;
  if(firmaCajon()!==estFirma||!estLleno){estSucia=true;estReceta=null;encolar()}
  return !!estLleno&&!estSucia;
 }
 function cerrarCajon(){
  if(estReceta&&enCurso){release(enCurso);enCurso=null}
  est=null;estSucia=false;estReceta=null;estFirma='';
  release(estLleno);release(estMano?.c);estLleno=estMano=null;
  soltarMaterial('wood');soltarMaterial('cloth');
  if(patterns.abs&&!recipe)recortarPlastico();
  if(!fijo)fijo=cv(base.width,base.height);
  last={};cajaPrevia=null;
  if(panel)layout();
 }
 function enCajon(x,y){
  const r=canvas.getBoundingClientRect(),pe=cg.pe;
  return [(x-r.left-pe.left)/pe.k,(y-r.top-pe.top)/pe.k];
 }
 // La franja visible de cada funda (la de delante entera; las de atrás, hasta donde las tapa la siguiente).
 function franjaDe(i){const {cx,y,fila}=cg.sitios[i];return {x:cx-121,y,w:236,h:fila<2?cg.dy:cg.altoDisco-10}}
 function fundaEn(u,v){for(let i=0;i<6;i++){const f=franjaDe(i);if(u>=f.x&&u<=f.x+f.w&&v>=f.y&&v<=f.y+f.h)return i}return -1}
 function areasCajon(){
  const areas={},min=44/cg.pe.k;
  for(let i=0;i<6;i++)areas['lugar'+(i+1)]=franjaDe(i);
  areas.cierre={x:cg.laterales[0]-43,y:cg.bajo+7,w:86,h:20};areas.cierre2={x:cg.laterales[1]-43,y:cg.bajo+7,w:86,h:20};
  const i=est.levantado-1;
  if(i>=0){
   const q=poseMano(i),a=est.arrastre,cx=a?a.x-a.dx:q.x,cy=a?a.y-a.dy:q.y;
   // La tira (título) arriba y la funda debajo, sin encimarse aunque el base las lleve a 44 px.
   const tira={x:cx-86*q.k,y:cy-106*q.k,w:118*q.k,h:Math.max(min,30*q.k)},tope=tira.y+tira.h;
   areas.rotulo=tira;areas.mano={x:cx-102*q.k,y:tope,w:200*q.k,h:Math.max(min,cy+108*q.k-tope)};
  }
  areas.archivos=areas['lugar'+((est.slots.findIndex(c=>!c)+1)||1)];
  return areas;
 }
 function colocarCajon(){colocar(areasCajon(),{left:cg.pe.left,top:cg.pe.top,k:cg.pe.k})}
 const porHornear=()=>recipe||est&&estSucia;
 const canal=new MessageChannel();
 let pendiente=false;
 function encolar(){
  if(pendiente||fin||suspendido||!porHornear())return;
  pendiente=true;canal.port2.postMessage(0)
 }
 // El tocadiscos primero; después, si está abierto y le falta, el cajón (los dos ceden el hilo cada ~3 ms).
 function hornear(){
  pendiente=false;
  if(fin||suspendido||!porHornear())return;
  const start=performance.now();
  do{
   if(recipe){if(recipe.next().done){recipe=null;ready=true;horneados++;if(!(est&&estSucia)){listo();return}}}
   else{
    if(!estReceta)estReceta=hornearCajon();
    if(estReceta.next().done){
     estReceta=null;estSucia=false;estHechos++;est.pintado=null;
     // Abierto y listo: el plato no se ve; su capa de estado se suelta hasta cerrarlo.
     release(fijo);fijo=null;last={};
     colocarCajon();alCajon();return
    }
   }
  }while(performance.now()-start<3);
  encolar()
 }
 canal.port1.onmessage=hornear;
 function redimensionar(){
  if(fin||suspendido)return;
  const p=medir();
  if(panel&&['width','height','left','top','aw','ah'].every(k=>p[k]===panel[k]))return;
  panel=p;ready=false;last={};cajaPrevia=null;
  const quedan=new Set([campo,...Object.values(patterns),...Object.values(recortes).flat().map(r=>r.c)]);
  for(const c of buffers)if(!quedan.has(c))release(c);
  // La plancha a pantalla completa de 741 × 395 se dibuja a densidad 2, como la lámina.
  dens=Math.min(3,Math.max(2,devicePixelRatio),Math.sqrt(4200000/(p.width*p.height)));
  const w=Math.round(p.width*dens),h=Math.round(p.height*dens);
  base=cv(w,h);fijo=cv(w,h);noche=null;contador=null;rotulo='';
  layout();
  // Con el cajón abierto, su geometría y su capa siguen al nuevo tamaño (después del tocadiscos).
  if(est){cg=medirCajon();estLleno=estMano=null;estSucia=true;estReceta=null;estFirma='';est.pintado=null;colocarCajon()}
  recipe=preparar();encolar()
 }
 function estatico(s,ritual,quieto){
  usar(fijo);copiar(base);
  const n=s.item?.pistas.length||1;
  huecos=Array.from({length:n-1},(_,k)=>138-82*(k+1)/n);
  seed=semilla;
  if(s.item&&s.paso>=1)disco(s,ritual,quieto,giro);
  // La funda parte de la misma semilla que en la lámina, con o sin disco, con o sin bandas.
  seed=semilla;for(let i=0;i<nDisco;i++)rand();
  if(s.item&&s.paso>=1)funda(s,ritual);
 }
 function iluminar(){
  const [lx,ly,lw,lh]=geo.luz;
  if(!night&&noche){release(noche);noche=null}
  if(night&&!noche){
   const c=noche=cv(Math.ceil(lw)+3,Math.ceil(lh)),old=g;g=c.getContext('2d');
   try{
    g.setTransform(1,0,0,1,-lx,-ly);
    box(lx,ly,c.width,c.height,0,'#070b13');
    for(const l of focos){
     let cx=l.x+l.w/2,cy=l.y+l.h/2,b=Math.max(l.w,l.h)*.6+l.r*4;
     // Con la aguja en el tope inferior la lámpara conserva el 34 % de potencia.
     scope(()=>{g.globalCompositeOperation='lighter';g.globalAlpha=Math.min(.33,.12+l.p*.34*.55);dot(cx,cy,b,R(cx,cy,b,l.color,l.color+'74',l.color+'00'))});
     scope(()=>{g.shadowColor=l.color;g.shadowBlur=l.r*1.7;box(l.x,l.y,l.w,l.h,l.curve,'#efede6')})
    }
   }finally{g=old}
  }
  scope(()=>{g.globalCompositeOperation='multiply';if(night)g.drawImage(noche,lx,ly);else g.drawImage(campo,lx,ly,lw,lh)})
 }
 // Fracción del soporte: una banda por pista. La posición real de la pista mueve la punta dentro de su banda.
 function fraccion(s){
  const n=s.item?.pistas.length||1,f=s.duracion?cap(s.tiempo/s.duracion):0;
  return cap(((s.indice||0)+f)/n);
 }
 function pintar(s){
  if(!ready||fin||suspendido)return false;
  // Con el cajón abierto no se pinta el plato: mientras se hornea (al abrirlo o tras girar) queda el último cuadro.
  if(est){tPrevio=0;return estLleno?pintarCajon():false}
  if(!fijo){fijo=cv(base.width,base.height);last={}}
  const now=performance.now(),dt=tPrevio?Math.min(100,now-tPrevio):16;tPrevio=now;
  night=s.noche;
  const ritual=s.paso===1,dentro=s.paso===3,sonando=s.estado==='marcha';
  const abajo=dentro&&!s.brazoFuera&&['marcha','espera'].includes(s.estado);
  // El plato arranca sólo con el audio confirmado y llega a 33⅓ por tiempo transcurrido.
  const meta=sonando&&dentro?tau*5/9:0;
  if(!dentro)omega=0;
  omega+=(meta-omega)*(1-Math.exp(-dt/(meta>omega?260:520)));
  if(!meta&&omega<.01)omega=0;
  giro=(giro+omega*dt/1000)%tau;
  const quieto=omega===0;
  let metaBrazo=dentro&&!s.brazoFuera?anguloDe(fraccion(s)):DESCANSO;
  if(arrastre!==null)metaBrazo=arrastre;
  const salto=Math.abs(metaBrazo-ang);
  ang=salto<.0015||arrastre!==null||(sonando&&salto<.01)?metaBrazo:ang+(metaBrazo-ang)*(1-Math.exp(-dt/90));
  const metaPalanca=abajo?0:-41;
  palanca=Math.abs(metaPalanca-palanca)<.5?metaPalanca:palanca+(metaPalanca-palanca)*(1-Math.exp(-dt/55));
  const indice=s.item?s.indice:0;
  const nueva=last.item!==s.item||last.paso!==s.paso||last.noche!==night||last.quieto!==quieto||
   (quieto&&last.giro!==giro)||last.indice!==indice||last.n!==s.item?.pistas.length;
  if(nueva)estatico(s,ritual,quieto);
  if(canvas.width!==base.width||canvas.height!==base.height){canvas.width=base.width;canvas.height=base.height}
  usar(canvas);
  g.save();
  const caja=cajaBrazo(ang);
  if(!nueva){
   const zona=new Path2D(),tramo=([x0,y0,x1,y1])=>zona.rect(Math.floor(x0*Z+transform[4])-1,Math.floor(y0*Z+transform[5])-1,Math.ceil((x1-x0)*Z)+3,Math.ceil((y1-y0)*Z)+3);
   tramo(caja);if(cajaPrevia)tramo(cajaPrevia);
   if(!quieto)tramo([CEN[0]-47,CEN[1]-47,CEN[0]+47,CEN[1]+47]);
   tramo([612,72,664,182]);tramo([497,196,529,228]);tramo([508,245,602,295]);tramo([603,228,673,298]);
   for(const l of focos)tramo([l.x-l.pad,l.y-l.pad,l.x+l.w+l.pad,l.y+l.h+l.pad]);
   g.resetTransform();g.clip(zona);g.setTransform(...transform)
  }
  cajaPrevia=caja;
  copiar(fijo);
  if(!quieto&&dentro&&s.item)etiqueta(s,giro);
  brazo(ang,!abajo);
  copiar(capas.encima.c,capas.encima.x,capas.encima.y);
  scope(()=>{g.translate(0,palanca);shadow(()=>box(621,128,35,24,5,V(128,24,'#68635a','#191916','#2a2724')),3,4)
  for(let i=0;i<4;i++)line(627,134+i*3,650,134+i*3,'#080808',.8)});
  const beat=night?0:s.beat;
  shadow(()=>dot(513,212,3.6,'#ffae47'),0,3+4*beat,'#ff7613');
  line(520,286,520+65*beat,286,'#dd8345',1.2);
  if(rotulo!==s.display){release(contador);rotulo=s.display;contador=sprite(86,43,Z,()=>digits(s.display,10,10,22,'#f5c783'))}
  g.drawImage(contador,512,249,86,43);
  turn(638,260,(s.volumen-.5)*pi*1.5,()=>box(-1.4,-24,2.8,8,1,'#fff1dd','#0006',.55));
  iluminar();
  scope(()=>{
   g.globalCompositeOperation='screen';g.globalAlpha=night?.34*1.26:.34+.66*beat;
   for(const l of focos)g.drawImage(l.img,l.x-l.pad,l.y-l.pad,l.w+l.pad*2,l.h+l.pad*2)
  });
  g.restore();
  last={item:s.item,paso:s.paso,noche:night,quieto,giro,indice,n:s.item?.pistas.length,beat:s.beat,tiempo:s.tiempo};cuadros++;
  return omega>0||ang!==metaBrazo||palanca!==metaPalanca;
 }
 function suspender(value){suspendido=value;if(value)tPrevio=0;if(!value&&!fin){redimensionar();encolar()}}
 function destruir(){
  fin=true;recipe=null;estReceta=null;est=null;canal.port1.close();canal.port2.close();
  for(const c of buffers)release(c);
  paths.clear();canvas.width=canvas.height=0;
 }
 // Del puntero a unidades del dibujo (para el brazo y los surcos).
 function unidades(x,y){
  const r=canvas.getBoundingClientRect();
  return [((x-r.left)*dens-transform[4])/transform[0],((y-r.top)*dens-transform[5])/transform[3]];
 }
 function memoria(){
  let px=canvas.width*canvas.height,n=canvas.width?1:0;
  for(const c of buffers)if(c.width){px+=c.width*c.height;n++}
  return {mpx:+(px/1e6).toFixed(2),mb:+(px*4/1048576).toFixed(1),lienzos:n};
 }
 return {redimensionar,pintar,suspender,destruir,unidades,
  cajon:{abrir:abrirCajon,cerrar:cerrarCajon,colocar:colocarCajon,en:enCajon,fundaEn,poseMano,
   get abierto(){return !!est},get listo(){return !!(est&&estLleno)},get estado(){return est},get geo(){return cg}},
  arrastrar(a){arrastre=a;listo()},
  datos:()=>{const q=punta(ang);return {cuadros,horneados,ready,beat:last.beat,tiempo:last.tiempo,display:rotulo,giro,omega,
   angulo:ang,punta:q,radio:Math.hypot(q[0]-CEN[0],q[1]-CEN[1]),pivote:Math.hypot(q[0]-PIV[0],q[1]-PIV[1]),
   palanca:palanca===0?'abajo':palanca===-41?'arriba':'moviendo',marco:geo?.marco?[geo.marco.left,geo.marco.top,geo.marco.k]:null,
   rotulos:{...rotulos},...memoria(),faltas,
   materiales:Object.fromEntries(['wood','metal','abs','cloth'].map(k=>[k,recortes[k]?'recorte':patterns[k]?'entero':null])),
   estante:est?{abierto:true,listo:!!estLleno&&!estSucia,horneados:estHechos,levantado:est.levantado,enUso:est.enUso,arrastre:est.arrastre?{...est.arrastre}:null,
    lugares:est.slots.map(c=>c?c.lugar:0),marco:cg?[cg.pe.left,cg.pe.top,cg.pe.k]:null}:null}}};
}
// Las teclas del tocadiscos: funda, disco, brazo, palanca, reloj y volumen sobre el estado común; con el cajón
// abierto, sus seis fundas, el disco en la mano (funda y tira) y los dos tiradores que lo cierran.
const PLATO=['funda','disco','brazo','palanca','counter','volume'];
const NOMBRES={casetera:'CASETERA',estereo:'ESTÉREO',computadora:'COMPUTADORA',tocadiscos:'TOCADISCOS',muesca:'MUESCA'};

const CAJON=['lugar1','lugar2','lugar3','lugar4','lugar5','lugar6','cierre','cierre2','rotulo','mano'];
// La letra a mano se pide a demanda la primera vez que un aparato la usa (un solo archivo para todos).
function pedirMano(listo){
 if(globalThis.sonoMano)return;
 let s=document.querySelector('script[data-sono-mano]');
 if(!s){s=document.createElement('script');s.src='./sono-mano.js';s.async=false;s.dataset.sonoMano='';document.head.append(s)}
 s.addEventListener('load',listo,{once:true});
}
flipSonoAparatos.registrar({
 id:'tocadiscos',nombre:'TOCADISCOS',lienzo:'sonoTocadiscos',puerta:'funda',
 textos:{estante:'DISCOS',soporte:'DISCO',este:'ESTE DISCO',leyendo:'LEYENDO EL DISCO',reproducir:'BAJA LA PALANCA',intactas:'TUS DISCOS SIGUEN INTACTOS'},
 puertas:['vacio','funda','eje','surco'],
 teclas:{funda:'FUNDA',disco:'DISCO',brazo:'BRAZO',palanca:'BAJAR LA AGUJA',counter:'TIEMPO RESTANTE',volume:'VOLUMEN',
  lugar1:'DISCO 01',lugar2:'DISCO 02',lugar3:'DISCO 03',lugar4:'DISCO 04',lugar5:'DISCO 05',lugar6:'DISCO 06',
  cierre:'CERRAR EL CAJÓN',cierre2:'CERRAR EL CAJÓN',rotulo:'EDITAR EL DISCO',mano:'PONER EN EL TOCADISCOS'},
 crear(canvas,m){
  const keys=m.teclas;
  const v0=m.vista();
  let eraDentro=v0.dentro,brazoFuera=!v0.dentro||(v0.detenido&&m.leer().tiempo<.05),enfocarCajon=false,perdido=null;
  // Listo el cajón: sus teclas a la vista y el foco en el disco del plato, o en el primero.
  function alCajon(){
   m.refrescar();
   if(!enfocarCajon)return;
   enfocarCajon=false;
   const e=d.cajon.estado,n=e.enUso||(e.slots.findIndex(Boolean)+1)||1;
   m.enfocar(keys['lugar'+n]);
  }
  const d=dibujar(canvas,m.colocar,m.pedir,()=>alCajon());
  pedirMano(()=>{if(d.cajon.abierto)d.cajon.abrir(d.cajon.estado.slots,d.cajon.estado.enUso);m.refrescar()});
  const cajon=()=>d.cajon.abierto?d.cajon.estado:null;
  const enUsoDe=v=>v.item&&(v.item.aparato||'casetera')==='tocadiscos'&&v.dentro?v.item.lugar:0;
  function cerrar(foco=true){
   d.cajon.cerrar();m.refrescar();
   if(foco){const v=m.vista();m.enfocar(v.item?(v.dentro?keys.palanca:keys.funda):document.getElementById('sonoArchivos'))}
  }
  function levantar(n){const e=cajon();e.levantado=n;e.arrastre=null;d.cajon.colocar();m.refrescar();m.enfocar(keys.mano)}
  function devolver(){const e=cajon(),n=e.levantado;e.levantado=0;e.arrastre=null;d.cajon.colocar();m.refrescar();if(n)m.enfocar(keys['lugar'+n])}
  // El disco de la mano sale del cajón hacia el tocadiscos: el ritual de siempre, desde la funda junto al plato.
  function aPlato(){
   const e=cajon(),c=e&&e.slots[e.levantado-1];
   if(!c)return;
   cerrar(false);m.preparar(c);
  }
  function tocar(n){
   const e=cajon(),c=e.slots[n-1];
   if(e.levantado===n){devolver();return}
   if(e.enUso===n){cerrar();return}
   if(!c){if(e.levantado)devolver();m.elegir(n);return}
   levantar(n);
  }
  const sonando=t=>['marcha','espera'].includes(t.estado);
  const n=s=>s.item?.pistas.length||1;
  // Radio del surco ↔ tiempo de la pista en curso. Fuera de su banda, la punta se queda en su corte.
  function tiempoDeRadio(s,r){
   const dur=s.transporte.duracion;
   if(!dur)return null;
   const f=cap((138-r)/82)*n(s)-(s.transporte.indice||0);
   return cap(f)*dur;
  }
  function radioDe([x,y]){return Math.hypot(x-CEN[0],y-CEN[1])}
  function anguloLibre([x,y]){
   const th=Math.atan2(y-PIV[1],x-PIV[0]);
   const lim=[DESCANSO,anguloDe(0),anguloDe(1)];
   return {a:cap(th-A_PUNTA,Math.min(...lim),Math.max(...lim)),r:radioDe([PIV[0]+L*cos(th),PIV[1]+L*sin(th)])};
  }
  const sobreDisco=s=>s.dentro&&!brazoFuera;
  return {...d,
   pintar:s=>d.pintar({...s,brazoFuera}),
   datos:()=>({...d.datos(),brazo:brazoFuera?'descanso':'disco'}),
   mandos(s){
    const e=cajon();
    // Un disco que llega a la mano por otro camino (las vistas del estante) cierra el cajón.
    if(e&&s.enMano)d.cajon.cerrar();
    const abierto=d.cajon.abierto,listo=d.cajon.listo,ec=cajon();
    for(const k of PLATO){const h=abierto;if(keys[k].hidden!==h)keys[k].hidden=h}
    // Mientras el cajón se hornea otra vez (girar, MESA) sus teclas se ocultan; la que tenía el foco lo recupera al volver.
    const activo=document.activeElement;
    for(const k of CAJON){const h=!listo||((k==='mano'||k==='rotulo')&&!ec.levantado);if(h&&!listo&&activo===keys[k])perdido=k;if(keys[k].hidden!==h)keys[k].hidden=h}
    if(!abierto)perdido=null;
    else if(perdido&&!keys[perdido].hidden){const a=document.activeElement;if(!a||a===document.body)m.enfocar(keys[perdido]);perdido=null}
    if(abierto)document.getElementById('sonoArchivos').hidden=true;
    if(listo){
     const pon=(k,l)=>{keys[k].setAttribute('aria-label',l);keys[k].title=l};
     ec.slots.forEach((c,i)=>{
      const n=i+1,pistas=c?c.pistas.length+(c.pistas.length===1?' PISTA':' PISTAS'):'';
      pon('lugar'+n,!c?'LUGAR '+dos(n)+' · LIBRE · ELEGIR ARCHIVOS':ec.levantado===n?'DISCO '+dos(n)+' · EN LA MANO · DEVOLVER A SU LUGAR':
       ec.enUso===n?'DISCO '+dos(n)+' · '+c.titulo.toUpperCase()+' · EN EL PLATO · VOLVER':'DISCO '+dos(n)+' · '+c.titulo.toUpperCase()+' · '+pistas+' · TOMAR');
     });
     const c=ec.levantado&&ec.slots[ec.levantado-1];
     if(c){pon('mano','PONER EN EL TOCADISCOS · '+c.titulo.toUpperCase());pon('rotulo','EDITAR EL DISCO '+dos(ec.levantado)+' · '+c.titulo.toUpperCase())}
    }
    // Fuera de la máquina el brazo descansa; al entrar el disco (ritual o sesión restaurada) queda sobre su surco.
    if(!s.dentro)brazoFuera=true;
    else if(!eraDentro)brazoFuera=false;
    eraDentro=s.dentro;
    const t=s.transporte,suena=sonando(t);
    keys.funda.disabled=!s.item;keys.disco.disabled=!s.item;
    keys.brazo.disabled=!(s.paso===2||s.dentro);keys.palanca.disabled=!s.dentro;
    const pon=(k,l)=>{keys[k].setAttribute('aria-label',l);keys[k].title=l};
    pon('funda',s.paso===1?'PONER EL DISCO EN EL EJE':s.ampliado?'VOLVER A LA BARRA':'ABRIR DISCOS');
    pon('disco',s.paso===1?'PONER EL DISCO EN EL EJE':s.paso===2?'BRAZO AL PRIMER SURCO':!s.dentro?'DISCO':
     brazoFuera?(suena?'DISCO':'QUITAR EL DISCO'):'BUSCAR EN EL DISCO');
    pon('brazo',s.paso===2?'BRAZO AL PRIMER SURCO':!s.dentro?'BRAZO':brazoFuera?'BRAZO AL DISCO':suena?'LEVANTAR EL BRAZO':'BRAZO AL DESCANSO');
    pon('palanca',suena?'ELEVAR':'BAJAR LA AGUJA');
    keys.palanca.setAttribute('aria-pressed',String(suena));
    keys.counter.setAttribute('aria-pressed',String(s.resto));
    for(const k of ['brazo','disco']){
     if(sobreDisco(s)&&t.duracion){keys[k].setAttribute('aria-valuetext',Math.floor(t.tiempo/60)+':'+String(Math.floor(t.tiempo%60)).padStart(2,'0'));}
     else keys[k].removeAttribute('aria-valuetext');
    }
    return {leyenda:s.paso===1?'PONER EN EL EJE':'BRAZO AL SURCO'};
   },
   foco:paso=>paso===1?keys.funda:paso===2?keys.brazo:keys.palanca,
   pulsar(id){
    const s=m.vista(),t=s.transporte;
    if(id.startsWith('lugar')){tocar(+id.slice(5));return}
    if(id==='mano'){aPlato();return}
    if(id==='rotulo'){const e=cajon(),c=e.slots[e.levantado-1];devolver();if(c)m.editar(c);return}
    if(id==='cierre'||id==='cierre2'){cerrar();return}
    if(id==='funda'){
     if(s.paso===1)m.avanzar();
     else if(s.ampliado)m.ampliar(false);
     else m.abrir();
     m.refrescar();
    }else if(id==='disco'){
     if(s.enMano)m.avanzar();
     else if(s.dentro&&brazoFuera&&!sonando(t))m.expulsar();
    }else if(id==='brazo'){
     if(s.paso===2)m.avanzar();
     else if(s.dentro){
      if(brazoFuera){brazoFuera=false;m.despertar()}
      else if(sonando(t))m.pausa();
      else{brazoFuera=true;m.alto()}
     }
     m.refrescar();
    }else if(id==='palanca'){
     if(!s.dentro)return;
     if(brazoFuera){m.aviso('PON EL BRAZO SOBRE EL DISCO');return}
     if(sonando(t))m.pausa();else m.reproducir();
    }else if(id==='counter')m.contador();
   },
   gesto(fase,g,e,dx,dy){
    const s=m.vista(),ec=cajon();
    // En el cajón: arrastrar una funda (de su carril o de la mano) la saca; soltarla sobre su franja la devuelve y en
    // cualquier otro sitio la lleva al tocadiscos.
    if(ec&&d.cajon.listo&&(g.tecla.startsWith('lugar')||g.tecla==='mano')){
     if(fase==='inicio'){
      const n=g.tecla==='mano'?ec.levantado:+g.tecla.slice(5);
      if(!ec.slots[n-1]||ec.enUso===n)return;
      g.cajon={n,movido:false,deMano:g.tecla==='mano'};return;
     }
     const q=g.cajon;if(!q)return false;
     if(fase==='mover'){
      if(!q.movido&&Math.hypot(dx,dy)<9)return;
      const [u,v]=d.cajon.en(e.clientX,e.clientY);
      if(!q.movido){
       q.movido=true;
       const p=d.cajon.poseMano(q.n-1),[u0,v0]=d.cajon.en(g.x,g.y);
       const ancla=g.tecla==='mano'?[u0-p.x,v0-p.y]:[0,0];
       ec.levantado=q.n;ec.arrastre={x:u,y:v,dx:ancla[0],dy:ancla[1],sobre:false};
      }
      ec.arrastre.x=u;ec.arrastre.y=v;ec.arrastre.sobre=d.cajon.fundaEn(u,v)===q.n-1;
      m.pedir();return;
     }
     // Cancelar deja todo como antes del gesto: en la mano si ya estaba en la mano; si no, en su lugar.
     if(fase==='cancelar'){if(q.movido){ec.arrastre=null;ec.levantado=q.deMano?q.n:0;d.cajon.colocar();m.refrescar()}return}
     if(!q.movido)return false;
     const sobre=ec.arrastre?.sobre;ec.arrastre=null;
     if(sobre)devolver();else{ec.levantado=q.n;aPlato()}
     return true;
    }
    if(fase==='inicio'){
     g.tocadiscos={x:e.clientX,y:e.clientY,movido:false};
     if(g.tecla==='disco'&&sobreDisco(s)){const t=tiempoDeRadio(s,radioDe(d.unidades(e.clientX,e.clientY)));if(t!==null)m.preseleccion(t)}
     return;
    }
    const q=g.tocadiscos;
    if(!q)return;
    if(fase==='mover'){
     if(Math.hypot(e.clientX-q.x,e.clientY-q.y)>6)q.movido=true;
     if(g.tecla==='disco'&&sobreDisco(s)){const t=tiempoDeRadio(s,radioDe(d.unidades(e.clientX,e.clientY)));if(t!==null)m.preseleccion(t)}
     if(g.tecla==='brazo'&&q.movido&&(s.dentro||s.paso===2)){
      const {a,r}=anguloLibre(d.unidades(e.clientX,e.clientY));
      q.sobre=r<=140;q.angulo=a;d.arrastrar(a);
      if(q.sobre&&s.dentro){const t=tiempoDeRadio(s,r);if(t!==null)m.preseleccion(t)}
      else m.preseleccion(null);
     }
     return;
    }
    d.arrastrar(null);
    if(fase==='cancelar')return;
    const {avance}=s;
    if(g.tecla==='disco'&&sobreDisco(s)&&avance!==null){m.buscar(avance);return true}
    if(g.tecla==='brazo'&&q.movido){
     if(s.paso===2){if(q.sobre)m.avanzar();return true}
     if(s.dentro){
      if(q.sobre){brazoFuera=false;if(avance!==null)m.buscar(avance);else m.despertar()}
      else{brazoFuera=true;m.alto()}
      m.refrescar();return true;
     }
    }
    return false;
   },
   teclado(id,e){
    const s=m.vista();
    // Flechas entre las fundas: arriba y abajo en su carril, izquierda y derecha al otro carril.
    if(id.startsWith('lugar')&&cajon()){
     const i=+id.slice(5)-1,j=Math.floor(i/3),f=i%3;
     const n={ArrowUp:f?i-1:i,ArrowDown:f<2?i+1:i,ArrowLeft:j?i-3:i,ArrowRight:j?i:i+3,Home:0,End:5}[e.key];
     if(n===undefined)return;
     e.preventDefault();m.enfocar(keys['lugar'+(n+1)]);return;
    }
    if((id!=='brazo'&&id!=='disco')||!sobreDisco(s))return;
    const t=m.leer(),dur=t.duracion;
    const n={ArrowRight:t.tiempo+10,ArrowUp:t.tiempo+10,ArrowLeft:t.tiempo-10,ArrowDown:t.tiempo-10,Home:0,End:Math.max(0,dur-1)}[e.key];
    if(n===undefined||!dur)return;
    e.preventDefault();m.buscar(cap(n,0,dur));
   },
   // El cajón es el estante: el base lo pide aquí en lugar de abrir su diálogo (y lo refresca tras editar).
   estante(slots){
    const nuevo=!d.cajon.abierto,v=m.vista();
    const listo=d.cajon.abrir(slots,enUsoDe(v));
    // Lo que el diálogo decía arriba de los lomos: el soporte prestado que suena no tiene funda en este cajón.
    if(nuevo&&v.prestado)m.aviso('EN LA MÁQUINA: '+v.item.titulo+' · PRÉSTAMO DE '+(NOMBRES[v.item.aparato||'casetera']||'OTRO APARATO')+' '+dos(v.item.lugar));
    enfocarCajon=enfocarCajon||nuevo;
    m.refrescar();
    if(listo){d.cajon.colocar();alCajon()}
   },
   // Escape: el disco de la mano vuelve a su funda; si no hay, se cierra el cajón.
   atras(){
    const ec=cajon();
    if(!ec)return false;
    if(ec.levantado)devolver();else cerrar();
    return true;
   },
  };
 },
});
})();
