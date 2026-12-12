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
function dibujar(canvas,colocar,listo){
 let g,Z,seed=744,night=false,transform,geo,panel,dens=2;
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
 function* material(kind){
  for(const r of recortes[kind]||[])release(r.c);
  delete recortes[kind];
  const w=1970,h=1130,a=cv(w,h),c=a.getContext('2d'),prev=new Float32Array(w);
  const grain=kind==='wood',brush=kind==='metal';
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
     }else{z+=n<-.74?-.48:0;l=n*18}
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
  const c=cv(x1-x0,y1-y0);c.getContext('2d').drawImage(src,-x0,-y0);
  recortes[kind]=[{c,x:x0,y:y0}];release(src);delete patterns[kind]
 }
 function soltarMaterial(kind){release(patterns[kind]);delete patterns[kind]}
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
 // Funda abierta por la derecha con lomo plegado, papel impreso, ficha de fonoteca y esquina doblada.
 function funda(s,ritual){
  const c=s.item,[ax,ay,an,sx,sy]=ritual?geo.funda.ritual:geo.funda.normal;
  const titulo=nombre(c.titulo,c.lugar),pista=nombre(c.pistas[s.indice||0]?.titulo,c.lugar);
  turn(ax,ay,an,()=>{
  g.scale(sx,sy)
  cast(box(-89,-110,197,219,1),ritual?14:8)
  box(-85,-112,196,218,0,'#f0e6c7','#593a29',1);box(-84,-110,201,214,1,'#2d211e');
  box(-85,-108,199,211,0,'#fff9e9')
  let p=box(-89,-115,196,219,1,'#f1dfb7','#70412b',.5)
  clip(p,()=>{
  dot(12,-10,77,SOL[c.tinta]||SOL[0]);dot(12,-10,59,'#eb912b')
  for(let j=0;j<15;j++)arc(12,-10,46-j*3,0,tau,'#f9bb55',1.6)
  for(let j=0;j<22;j++){
  let yy=j*4+2;P('M-92 '+yy+' Q-28 '+(yy-28)+' 8 '+yy+' T112 '+(yy-16)+' V112 H-92Z',j%2?'#185457':'#efc373')}
  box(-89,71,197,35,0,'#edd7aa');box(-89,-115,11,221,0,H(-89,11,'#674031','#cc9566','#f7d393','#b88f63'))
  txt(titulo,-69,-90,27,'#18302c','left',900,'GORDA',108)
  txt(pista,-68,88,10,'#232826','left',700,'',140);txt('33⅓',94,88,11,'#232826','right')
  for(let i=0;i<240;i++){let x=rand()*201-90;line(x,-114,x+1,-114+rand()*4,'#fff8',.6)}
  texture(p,'abs',.31)
  arc(10,-5,93,-1.38,1.19,'#fff2cd57',1.5);arc(10,-5,92,1.58,3.6,'#32171840',.72)
  turn(71,-72,.14,()=>{
  let t=box(-27,-14,54,26,1,'#ead6ab','#614538',.55);texture(t,'abs',.5);
  mid('FONOTECA',0,-7,6.3,'#673d2a');mid('B  2419',0,4,10,'#392519',700,'video')})
  P('M107 85L87 104L108 104Z','#b89468');P('M106 84L88 103L87 88Z','#fbecc1','#a6784c',.43)
  })
  turn(-83,82,-pi/2,()=>txt(dos(c.lugar)+'     /     '+Array.from(titulo).join(' ')+'    •    A',0,0,7,'#412318','left',700,'',200))
  })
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
  colocar(areas,{left:ox/d,top:oy/d,k:z/d});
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
  soltarMaterial('wood');soltarMaterial('metal');
  recortar('abs',[...muestra(-89,-115),...muestra(107,104)]);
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
  do{if(recipe.next().done){recipe=null;ready=true;horneados++;listo();return}}while(performance.now()-start<3);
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
  fin=true;recipe=null;canal.port1.close();canal.port2.close();
  for(const c of buffers)release(c);
  paths.clear();canvas.width=canvas.height=0;
 }
 // Del puntero a unidades del dibujo (para el brazo y los surcos).
 function unidades(x,y){
  const r=canvas.getBoundingClientRect();
  return [((x-r.left)*dens-transform[4])/transform[0],((y-r.top)*dens-transform[5])/transform[3]];
 }
 return {redimensionar,pintar,suspender,destruir,unidades,
  arrastrar(a){arrastre=a;listo()},
  datos:()=>{const q=punta(ang);return {cuadros,horneados,ready,beat:last.beat,tiempo:last.tiempo,display:rotulo,giro,omega,
   angulo:ang,punta:q,radio:Math.hypot(q[0]-CEN[0],q[1]-CEN[1]),pivote:Math.hypot(q[0]-PIV[0],q[1]-PIV[1]),
   palanca:palanca===0?'abajo':palanca===-41?'arriba':'moviendo',marco:transform?[transform[4]/dens,transform[5]/dens,transform[0]/dens]:null}}};
}
// Las teclas del tocadiscos: funda, disco, brazo, palanca, reloj y volumen sobre el estado común.
flipSonoAparatos.registrar({
 id:'tocadiscos',nombre:'TOCADISCOS',lienzo:'sonoTocadiscos',puerta:'funda',
 textos:{estante:'DISCOS',soporte:'DISCO',este:'ESTE DISCO',leyendo:'LEYENDO EL DISCO',reproducir:'BAJA LA PALANCA',intactas:'TUS DISCOS SIGUEN INTACTOS'},
 puertas:['vacio','funda','eje','surco'],
 teclas:{funda:'FUNDA',disco:'DISCO',brazo:'BRAZO',palanca:'BAJAR LA AGUJA',counter:'TIEMPO RESTANTE',volume:'VOLUMEN'},
 crear(canvas,m){
  const keys=m.teclas;
  const v0=m.vista();
  let eraDentro=v0.dentro,brazoFuera=!v0.dentro||(v0.detenido&&m.leer().tiempo<.05);
  const d=dibujar(canvas,m.colocar,m.pedir);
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
   gesto(fase,g,e){
    const s=m.vista();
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
    if((id!=='brazo'&&id!=='disco')||!sobreDisco(s))return;
    const t=m.leer(),dur=t.duracion;
    const n={ArrowRight:t.tiempo+10,ArrowUp:t.tiempo+10,ArrowLeft:t.tiempo-10,ArrowDown:t.tiempo-10,Home:0,End:Math.max(0,dur-1)}[e.key];
    if(n===undefined||!dur)return;
    e.preventDefault();m.buscar(cap(n,0,dur));
   },
  };
 },
});
})();
