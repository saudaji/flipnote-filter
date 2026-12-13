// Geometría local del frente. Las mismas cajas alimentan el dibujo y los controles HTML.
// Aparato de SONO (contrato en sono-aparatos.js): dibujo horneado + piezas por cuadro, y al final sus teclas.
(() => {
'use strict';
function dibujar(canvas, colocar, listo, alCaja=listo) {
 const pi=Math.PI,tau=pi*2,cos=Math.cos,sin=Math.sin,cap=(v,a=0,b=1)=>Math.min(b,Math.max(a,v));
 const tintas=['#c5391e','#25745d','#2f568e','#d49c24','#784475','#343437'];
 let g,Z,seed=744,panel,transform,night=false,ritual=false,dens=2,repetir=false;
 const buffers=new Set(),patterns={},paths=new Map(),mono='PUNTOS';
 let enCurso=null;
 // Tras hornear sólo se conserva de cada material la parte que se vuelve a texturizar (teclas hundidas, cinta, perilla).
 const recortes={};
 function cv(w,h){
  const c=Object.assign(document.createElement('canvas'),{width:w,height:h});
  buffers.add(c);
  return c;
 }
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
const P=(d,...a)=>paint(new Path2D(d),...a)
function oval(x,y,r,h,f,s,w){let p=new Path2D();p.ellipse(x,y,r,h,0,0,tau);return paint(p,f,s,w)}
const dot=(x,y,r,...a)=>oval(x,y,r,r,...a)
function line(x,y,X,Y,c,w=1){let p=new Path2D();p.moveTo(x,y);p.lineTo(X,Y);paint(p,null,c,w)}
function arc(x,y,r,a,b,c,w){let p=new Path2D();p.arc(x,y,r,a,b);paint(p,null,c,w)}

function stamp(t,x,y,height,c,align,limit,f,ax){
 const id=[t,f,ax.peso,ax.ancho,ax.redondez,ax.cursiva].join('|');
 if(!paths.has(id)){
 let b=flipTipos.mide(t,f,ax,100);
 paths.set(id,{b,p:flipTipos.traza(t,f,ax,100)})}
 const {b,p}=paths.get(id);if(!b.alto||!b.ancho)return;
 let sy=height/b.alto,sx=Math.min(sy,limit/b.ancho);
 scope(()=>{g.translate(x-(align==='center'?.5:align==='right'?1:0)*b.ancho*sx,y-height*.5);g.scale(sx,sy);g.translate(-b.x,-b.y);g.fillStyle=c;g.fill(p)})
}
function matrix(t,x,y,h,c,align,max,video=false){
 const a=Array.from(t,ch=>flipLetras.glifo('video',ch)),px=h/14;
 const total=a.reduce((s,ch)=>s+(ch?.w||6)+2,-2),dx=Math.min(px,max/Math.max(total,1));
 let q=new Path2D(),u=0;
 for(let ch of a){
  if(ch)for(let i=0;i<ch.px.length;i+=2)q.rect(u+ch.px[i],ch.px[i+1],1.02,video?1.02:.93);
  u+=(ch?.w||6)+2
 }
 scope(()=>{g.translate(x-total*dx*(align==='center'?.5:align==='right'?1:0),y-h/2);g.scale(dx,px);paint(q,c)})
}
function txt(t,x,y,s,c='#282720',a='left',b=700,font='',max=720){
 const width=Math.min(max,Math.max(s*.75,t.length*s*.69));
 if(font===mono||font==='video')return matrix(t,x,y,s*.74,c,a,width,font==='video');
 stamp(t,x,y,s*.754,c,a,width,'GORDA',{peso:b>=850?.87:.57,ancho:.32})
}
const mid=(t,x,y,s,c,b,font,max)=>txt(t,x,y,s,c,'center',b,font,max)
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
function relief(p,x,y,w,h,band=1){
 paint(p,null,grad(x,y,x+w*.52,y+h,'#fffbeee0',[.32,'#fff4cd75'],[.58,'#635b5233'],'#121226d9'),band)
}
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
// Misma altura por muestra que el molde. Se cede el hilo entre bloques de filas.
// El material se rehace en un lienzo aparte: hasta que está entero, el de antes (su recorte) sigue sirviendo a todo lo
// que se dibuje entre dos pasos (la carcasa de la cinta mientras se hornea la caja, al girar o al entrar y salir de
// MESA). Sólo al terminar se cambia de uno a otro.
function* material(kind){
 const w=1970,h=1130,a=enCurso=cv(w,h),c=a.getContext('2d'),prev=new Float32Array(w);
 const brush=kind==='metal',tela=kind==='cloth';
 let state=4868+kind.length*69;
 const noise=()=>((state=(1664525*state+1013904223)>>>0)/4294967296);
 for(let i=0;i<2*h;i++)noise();
 for(let y=0;y<h;y+=16){
  const rows=Math.min(16,h-y),data=c.createImageData(w,rows),v=data.data;
  let j=0;
  for(let i=0;i<rows;i++){
   let run=noise()-.5,left=0,m=0;
   for(let x=0;x<w;x++){
    const n=noise()+noise()-1;
    if(brush)m=.961*m+.039*n;
    // La tela de la caja: trama de cinco y pasadas de tres, sobre el mismo ruido (la secuencia de la lámina).
    const z=brush?.47*run+.13*n+.54*m:tela?n*.32+.0608*((x%5)-2)*(((y+i)%5)-2):n*.32+(n<-.74?-.48:0);
    const l=brush?72*run+123*m:tela?((y+i)%3-1)*16:n*18;
    const u=(z-left)*.85+(z-prev[x])*.67;prev[x]=left=z;
    const tone=126+l-96*u+65*Math.max(0,-u-.27);
    v[j++]=tone;v[j++]=tone;v[j++]=tone;v[j++]=255
   }
  }
  c.putImageData(data,0,y);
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
function volvio(){if(!falta)return;falta=false;last={};if(est)est.pintado=null;listo()}
function texture(p,kind='abs',alpha=.15){
 scope(()=>{g.globalAlpha*=Math.min(.95,alpha*1.25);g.globalCompositeOperation='soft-light';
 // Tras hornear, el material es un recorte: la misma transformación, desplazada a su origen.
 const fuentes=recortes[kind]||(patterns[kind]?[{c:patterns[kind],x:0,y:0}]:null);
 if(!fuentes){sinMaterial();return}
 for(const {c,x,y} of fuentes){
  const m=new DOMMatrix().translate(-185,-136).scale(.56);if(x||y)m.translateSelf(x,y);
  let t=g.createPattern(c,repetir?'repeat':'no-repeat');t.setTransform(m);paint(p,t)}})
}
// Coordenadas locales → muestras del material (la misma transformación de texture()).
const muestra=(x,y)=>[(x+185)/.56,(y+136)/.56];
// Un solo recorte, la caja que reúne todas las zonas: medido igual que el material entero (con dos recortes no lo era).
function recortar(kind,zonas){
 const src=patterns[kind];
 if(!src)return;
 const z=zonas.reduce((a,b)=>[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[2],b[2]),Math.max(a[3],b[3])]);
 const x0=Math.max(0,Math.floor(z[0])-8),y0=Math.max(0,Math.floor(z[1])-8),x1=Math.min(src.width,Math.ceil(z[2])+8),y1=Math.min(src.height,Math.ceil(z[3])+8);
 const c=cv(x1-x0,y1-y0);c.getContext('2d').drawImage(src,-x0,-y0);
 recortes[kind]=[{c,x:x0,y:y0}];
 release(src);delete patterns[kind]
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
function sun(x,y,r){return cone(x,y,-1.95,'#fffffb','#a4a5a6','#575a5a','#c6ced4','#fbfaf5','#9b9a97','#545457','#d3d8db','#fffffb')}
function well(x,y,w,h,r=6,col='#111315'){
 box(x,y+.8,w,h,r,'#ffffff99');box(x,y,w,h,r,V(y,h,'#0b0c0d','#44413e','#0b0907','#696860'));
 return box(x+1.8,y+2,w-3.6,h-4,r-1,col,'#0009',1.2)}
function screw(x,y,r=4,black=false){
 dot(x,y+.7,r+1.2,'#ffffff80');dot(x,y,r+1.3,'#161715');dot(x,y,r,black?V(y-r,2*r,'#6f7475','#191c1c'):sun(x,y), '#131311',.4)
 turn(x,y,(x+y)%5,()=>{for(let i of [0,pi/2])turn(0,0,i,()=>{line(-r*.65,.4,r*.65,.4,'#fff9',r*.39);line(-r*.65,0,r*.65,0,'#100f0f',r*.37)})})}
function knob(x,y,r,a=-.6,dark=false,tick='#ff5127'){
 let col=dark?['#575c61','#28292b','#101214']:['#fffef7','#cccac1','#a29d92'];
 dot(x,y+1,r+4,'#fff7');dot(x,y,r+4,'#171716');dot(x,y,r+2,sun(x,y));
 cast(dot(x,y-1,r),r*.32);
 dot(x,y-1,r,dark?H(x-r,r*2,'#232425','#828687','#303333','#111','#444','#0c0d0f'):sun(x,y),'#141414',.6);
 for(let i=0;i<96;i++)turn(x,y-1,i*tau/96,()=>{line(0,-r,0,-r+4,'#090909a6',1);line(.65,-r+.5,.65,-r+4,'#fff7',.45)})
 dot(x,y-3,r-4,sun(x,y),'#0007',.8);texture(dot(x,y-3,r-5,grad(x-r,y-r,x+r,y+r,...col)),'metal',.18)
 for(let t=r-6;t>1;t-=1.1)arc(x,y-3,t,0,tau,'#00000027',.24)
 wear(x-r*.32,y-r*.17,r*.43,r*.66);

}
function icon(t,x,y,c,k=1){turn(x,y,0,()=>{
 let tri='M-6 -8L7 0L-6 8Z';
 if(t==='play')P(tri,c);else if(t==='pause'){for(let u of [-6,2])box(u,-7,4,14,.5,c)}
 else if(t==='stop')box(-6,-6,12,12,1,c);
 else if(t==='eject')P('M-8 3L0 -6L8 3Z M-8 5H8V7H-8Z',c);
 else{if(t==='prev'||t==='rew')g.scale(-1,1);if(t==='next'||t==='prev')P('M-7 -7L4 0L-7 7Z M4 -7H7V7H4Z',c);else P('M-10 -7L0 0L-10 7ZM0 -7L10 0L0 7Z',c)}
 },k)}
function wear(x,y,rx,ry){
 // El pulgar pule una elipse descentrada. Las rayas cortas sólo viven en el área de contacto.
 turn(x,y,-.19,()=>{g.scale(rx,ry);oval(0,0,1,1,R(-.16,-.2,1.15,'#fffff535','#fff8d807','#fff0'));
 let n=Math.abs(x+y)+1;
 for(let i=0;i<31;i++){
 let a=Math.sin(i*2.7+n)*.59,b=Math.sin(8*i-n)*.56;
 line(a,b,a+.06+.09*cos(n-i),b-.07*sin(n),i%3?'#fffbe12b':'#0b07091f',.012)
 }})
}

function key(x,y,w,h,t,kind='bone',down=false,k=.9){
 let [a,b,c,d,ink]={bone:['#fffdf1','#efe8d8','#bbb5a6','#6b6358','#292725'],coal:['#757980','#3f454d','#23262c','#151621','#fff7d8'],red:['#ffab67','#ff622e','#da3613','#812405','#fffbe0'],ice:['#fff','#e3e9ef','#bac3ce','#677481','#0f212f'],mint:['#c3e7d2','#93ccbd','#559b8f','#266966','#172f32']}[kind];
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
 if(['play','eject','next','prev','rew','ff','pause','stop'].includes(t))icon(t,x+w/2,top+hh/2+.5,ink,k);
 else mid(t,x+w/2,top+hh/2+.5,10*k,ink,700,undefined,w-9)
 if(t==='play'){let old=seed;seed=491;
 for(let i=0;i<22;i++){let X=x+w/2-6+rand()*10,Y=top+hh/2+rand()*9-5;line(X,Y,X+rand()*1.8,Y-.37,b,.48)}seed=old}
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
function medir(){
 const rect=canvas.getBoundingClientRect(),css=getComputedStyle(canvas);
 const edge=name=>Math.max(0,parseFloat(css.getPropertyValue('--'+name))||0);
 const width=Math.max(1,rect.width),height=Math.max(1,rect.height);
 const left=edge('izq'),right=edge('der'),top=edge('arriba'),bottom=edge('abajo');
 const aw=Math.max(1,width-left-right),ah=Math.max(1,height-top-bottom);
 const tall=aw/ah<1.23,k=tall?Math.min(aw/472,ah/618):Math.min(aw/704,ah/337);
 const w=aw/k,h=ah/k,x=-left/k,y=-top/k,ew=width/k,eh=height/k;
 return {width,height,k,w,h,x,y,ew,eh,tall,left,top}
}
function part(x,y,k,fn){
 const old=Z;Z*=k;
 try{scope(()=>{g.translate(x,y);g.scale(k,k);fn()})}finally{Z=old}
}
function rectOnPanel(x,y,w,h){
 let m=g.getTransform(),k=m.a/transform[0];
 return {x:(m.a*x+m.e-transform[4])/transform[0],y:(m.d*y+m.f-transform[5])/transform[3],w:w*k,h:h*k,k}
}
function skin(colors,type='abs',power=.42){
 let {x,y,ew:w,eh:h}=panel;
 const face=box(x-3,y-3,w+6,h+6,0,grad(x,y,x+w*.47,y+h*1.16,...colors));
 if(!patterns[type])sinMaterial();else scope(()=>{
  let t=g.createPattern(patterns[type],'no-repeat');
  t.setTransform(new DOMMatrix().translate(x-4,y-4).scale((w+9)/1970,(h+9)/1130));
  g.globalCompositeOperation='soft-light';g.globalAlpha=power;paint(face,t)
 });
 // El pulido llega hasta el corte de la pantalla. No hay esquinas flotantes.
 box(x,y,w,4,0,V(y,4,'#ffffe7a1','#fff0'));
 box(x,y,3,h,0,H(x,3,'#fffee78a','#fff0'));
 box(x+w-5,y,5,h,0,H(x+w-5,5,'#15112700','#15112792'));
 box(x,y+h-6,w,6,0,V(y+h-6,6,'#110e2400','#110e249e'))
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
 paint(holes,'#1b1a22', '#44373799',.57)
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
 let sun=key*pen;
 buf[k++]=Math.min(255,255*(.62*cool+1.04*sun));buf[k++]=Math.min(255,255*(.82*cool+.89*sun));buf[k++]=Math.min(255,255*(1.12*cool+.68*sun));buf[k++]=255
 }
 }
 t.putImageData(d,0,0);campo=c
}
function emission(x,y,w,h,clr,strength,reach,shape=3){
 let p=box(x,y,w,h,shape);
 scope(()=>{g.globalCompositeOperation='screen';g.globalAlpha=cap(strength);
 g.shadowBlur=reach*Z;g.shadowColor=clr;paint(p,null,clr,Math.max(2.4,reach*.18))})
}
// Las medidas de los botones se conocen antes del primer horneado.
function layout(){
 const {w:W,h:Hh,tall,x:left,ew:span,y:top}=panel;
 let bank=tall?cap(Hh*.256,158,213):cap(Hh*.235,88,121),railY=Hh-bank;
 let split=tall?W:W*.663;
 let room=tall?Math.min(railY*.59,W*.61):railY;
 let scale=Math.min(split/470,room/244);
 let bx=split*.5-236*scale,by=room*.5-122*scale;
 let extraX=(split-470*scale)*.5,extraY=(room-244*scale)*.5;
 // El teclado ocupa el ancho disponible. En vertical se conserva la secuencia en dos filas.
 let groups=[['eject','EXPULSAR',89],['rew','REBOBINAR',97],['play','REPRODUCIR',148],['ff','AVANZAR',97],['pause','PAUSA',97],['stop','ALTO',98]];
 const rows=tall?2:1,count=6/rows,gap=6,step=(bank-9)/rows;
 const keys=[];
 for(let j=0;j<rows;j++){
  let row=groups.slice(j*count,(j+1)*count),sum=row.reduce((a,b)=>a+b[2],0);
  let x=20,y=railY+j*step+25,kh=step-29;
  for(let [t,l,base] of row){
   let w=base*(W-40-gap*(count-1))/sum;
   keys.push({x,y,w,h:kh,t,l});
   x+=w+gap
  }
 }
 let instrumentWidth=tall?W*.50:W-split;
 let ih=railY-(tall?room:0);
 let f=Math.min(instrumentWidth/221,ih/(tall?158:244));
 let vy=(tall?room:0)+ih/2;
 const vx=tall?W*.25:split+instrumentWidth/2;
 const cinta=[bx,by,scale],vu=[vx-580*f,vy-(tall?82:122)*f,f],vol=[(tall?W*.75:vx)-580*f,vy-(tall?192:122)*f,f];
 const pos=([x,y,k],u,v,w,h)=>({x:x+u*k,y:y+v*k,w:w*k,h:h*k});
 const areas={door:pos(cinta,21,16,433,216),volume:pos(vol,592,151,82,80),counter:pos(vol,484,161,99,48)};
 for(let key of keys)areas[key.t]=key;
 if(!est)colocar(areas,panel);
 return {W,Hh,tall,left,span,top,bank,railY,split,room,scale,bx,by,extraX,extraY,keys,ih,f,vx,vy,cinta,vu,vol,areas}
}
function tecla({x,y,w,h:kh,t},down){
 key(x,y,w,kh,t,t==='play'?'red':t==='eject'?'coal':'bone',down,cap(kh/47,1.04,1.4));
   for(let n=0;n<3;n++)line(x+9,y+kh-16+n*1.5,x+17,y+kh-16+n*1.5,'#32241033',.6);
}
function* cuerpo(){
 const {W,Hh,tall,left,span,top,bank,railY,split,room,scale,bx,by,extraX,extraY,keys,ih,f,vx,vy,cinta,vu,vol}=geo;
 skin(['#fffce9','#ede0bd','#c0b5a3']);
 yield;
 // El molde continúa hasta el corte. La separación real está entre puerta, instrumento y teclado.
 seam(left,railY,left+span,railY);
 if(tall)seam(left,room,left+span,room);else seam(split,top,split,railY)
 for(let x of [10,W-10])screw(x,Hh-12,3.3)
 if(extraX>25)for(let x of [7,split-extraX+4])grille(x,room*.2,extraX-12,room*.6);
 if(extraY>12){
  grille(split*.17,4,split*.66,extraY-6);
  if(extraY>19)for(let i=0;i<3;i++)seam(split*.35,room-extraY/2+i*3-3,split*.65,room-extraY/2+i*3-3);
 }
 for(let key of keys){
  const {x,y,w,l}=key;
   mid(l,x+w/2,y-11,10,'#3b3b31',700,undefined,w-6);
  tecla(key,false);
  yield;
 }
 part(bx,by,scale,()=>{
 P('M8 210V25Q8 8 25 8H441L461 14V234H8Z',null,'#fff6e7',1.3)
 P('M8 209V25Q8 7 25 7H442L462 14V235H8Z',null,'#5b503a',.91)
 grit(12,232,424,3,82)
 // La puerta exterior, la caja translúcida y la etiqueta de papel
 well(21,16,433,216,13);
 box(24,19,427,209,11,V(19,209,'#6f7472','#0a0e0d','#292923','#090b0b'),'#000',1)
 box(29,24,417,197,9,'#111312','#939389',.75);
 for(let i=0;i<15;i++)for(let x of [37,432])box(x,61+i*8,6,3,1,'#070706','#454641',.55)

 for(let i=0;i<2;i++){let cx=154+i*167;dot(cx,132,36,'#16191b','#716c5d',1);dot(cx,132,24,sun(cx,132));dot(cx,132,16,'#2b2c2a')
 for(let j=0;j<6;j++)turn(cx,132,j*pi/3,()=>box(-2,-16,4,9,1,'#bab8a5'))}
 inset(29,24,417,197,9,12);
 })
 yield;
 if(tall)seam(W*.5,room,W*.5,railY);
 if(!tall&&ih-244*f>30){
  let pad=(ih-244*f)/2;
  grille(vx-78*f,6,156*f,pad-8);grille(vx-78*f,ih-pad+3,156*f,pad-9)
 }
 part(vx-580*f,vy-(tall?82:122)*f,f,()=>{
 for(let j=0;j<6;j++){let x=546+5*j;box(x,18,2.1,14,1,'#5c4d39','#fff9dd',.47)}
 // Instrumento de bobina móvil con topes, escala roja y sombra de aguja
 txt('S O N O',485,26,14,'#34362f','left',900,undefined,56);txt('CASETE   /   01',675,27,10,'#42423c','right',700,undefined,93)
 well(483,42,194,103,8);
 clip(box(489,48,182,91,3,R(569,99,103,'#fff4c9','#efd5a1','#a18a61')),()=>{
 for(let j=0;j<46;j++){
 let a=-.84+1.68*j/45;let c=j>31?'#c5331e':'#252316';
 turn(580,169,a,()=>{line(0,-106,0,-(j%5?101:96),c,j%5?.65:1.3);if(j%5===0)mid(['-20','10','7','5','3','1','0','1','2','3'][j/5],0,-87,9,c)})}
 arc(580,169,109,-pi/2-.84,-pi/2+.32,'#24231e',1.4);arc(580,169,109,-pi/2+.33,-pi/2+.84,'#d84222',3.6)
 mid('V U',580,108,14,'#3d372b');mid('N I V E L',580,123,7,'#443929')
 })
 })
 yield;
 part((tall?W*.75:vx)-580*f,vy-(tall?192:122)*f,f,()=>{
 well(484,161,99,48,5);mid('C O N T A D O R',533,222,8.5);
 for(let i=0;i<=20;i++)turn(633,191,(-.75+1.5*i/20)*pi,()=>line(0,-41,0,i%5?-38:-36,'#39392e',i%5?.65:1.4))
 knob(633,191,32,.47,false,'#c83217');mid('V O L',633,234,7.5)
 })
 for(let x of [split+9,W-10])if(!tall)screw(x,10,3.1);
 if(tall&&ih>200*f){
  let m=ih/2-80*f;
  for(let off of [room+4,railY-m+3])grille(W*.16,off,W*.68,m-6)
 }
}

// El cristal y las piezas que tapan la cinta se componen después de las bobinas.
function colocarCinta(fn){
 part(...geo.cinta,()=>scope(()=>{
 if(ritual){g.translate(-8,-16);g.translate(237,116);g.rotate(-.073);g.transform(1.04,.015,-.025,.92,0,0);g.translate(-237,-116)}
  fn()
 }))
}
// Lo que cada lugar trae de fábrica (lámina 01-caja): resina, lado, minutos, el giro de la tira y cuánto lleva
// enrollado en el estante. La cinta del lugar 1 es la de la casetera aprobada.
const RESINA=[['#a39c7e','#4e4c3f','#8f876e','#2a2d26'],['#acc4be','#54605f','#6f807d','#2a3133'],
 ['#e4d9b3','#ab956e','#d1c5a6','#6b6050'],['#939aa9','#353945','#65687c','#20212c'],
 ['#b7927a','#573a31','#835f51','#251b19'],['#979887','#373633','#505151','#262323']];
const LADO=['A','B','A','A','B','A'],MINUTOS=['60','90','46','60','90','60'],GIRO_TIRA=[-.026,.015,-.014,-.034,.008,-.018];
const fabrica=c=>((c?.lugar||1)-1)%6;
// La tinta azul de la mano sobre el título real. La semilla es la del lugar: la misma cinta se escribe igual.
const semillaDe=lugar=>lugar>1?'98-'+(lugar-1):'98';
function tinta(titulo,x,y,w,h,lugar,renglones=2){
 const M=globalThis.sonoMano;
 if(!M)return null;
 const r=M.rotulo(titulo,{x,y,ancho:w,alto:h},semillaDe(lugar),{escala:+(Z/dens).toFixed(3),renglones});
 scope(()=>{g.lineCap=g.lineJoin='round';const a=g.globalAlpha;
  for(const t of r.trazos){g.globalAlpha=a*t.opacidad;paint(new Path2D(t.d),null,'#173451',t.grosor)}});
 return r;
}
// La tira de papel rasgada con el título a mano y su subrayado (sólo si no hay colas que tropiecen con él).
function tira(item,n,clave){
 turn(116,39,GIRO_TIRA[n],()=>{
  shadow(()=>P('M0 1L4 3L6 0L215 1L212 5L216 7L214 11L216 16L213 24L216 26L0 27L3 24L0 20L2 12L0 6Z','#f7d994'),1.2,1.2);
  texture(box(4,2,206,22,0),'abs',.38)
  const r=tinta(item.titulo,8,1,198,25.3,item.lugar);
  if(r&&r.renglones===1&&r.texto&&!/[gjpqy]/.test(r.texto))line(13,25,127,23,'#254364ac',.74);
  rotulos[clave]=r&&{texto:r.texto,ojo:+r.ojo.toFixed(2),renglones:r.renglones,recortado:r.recortado};
 })
}
function carcasa(item){
 const n=fabrica(item),color=tintas[item.tinta]||tintas[0];
 let outline=box(53,28,368,190,10);cast(outline,ritual?27:3,ritual);
 if(ritual)for(let j=8;j>0;j--){box(53+j*.35,28+j,368,190,10,j===5?'#15171c':'#726d5a')}
 let shell=box(53,28,368,190,10,grad(52,28,410,224,...RESINA[n]),'#b9b7a8',1.3)
 texture(shell,'abs',.13);
 box(57,31,360,183,8,null,'#25231f',1.5)
 for(let x of [66,408])for(let y of [40,204])screw(x,y,4.1);
 box(76,34,322,48,5,V(34,48,'#e7dcbb','#ffefd2','#dfceae'));
 box(76,71,322,14,0,color);box(76,76,322,2,0,'#ffe2ac');
 box(83,40,27,25,2,'#23231e');mid(LADO[n],96,53,19,'#fff7e0',900)
 line(119,62,337,62,'#928471',.65)
 tira(item,n,'casetera');
 txt(MINUTOS[n],388,54,24,'#282923','right',900);
 box(75,85,324,94,5,'#171713','#b8b4a6',1.1)
 for(let [x,y] of [[71,89],[403,89],[71,174],[403,174]])dot(x,y,2.6,'#171918','#efe1be',.6)
 for(let x of [154,321]){
 dot(x,132,60,'#282821','#afa98e',1);dot(x,132,58.5,'#1b1814');
 }
 box(215,116,48,35,4,'#e4e0c2a6','#151512',1);
 for(let i=0;i<11;i++)line(219+i*4,128,219+i*4,i%5===0?139:134,'#262622',.8)
 mid('0     50    100',239,145,6.3,'#222',600,mono);
}
// Como en la lámina: la ventana inferior ahumada y los rodillos guía van encima de las bobinas y debajo de la película.
function ventana(){
 P('M92 212L104 177H371L384 212Z','#433f33a0','#c2b89c',1)
 for(let x of [96,378]){dot(x,199,9,sun(x,199));dot(x,199,4,'#282922')}
}
function tapa(abierta,item){
 if(item)colocarCinta(()=>{
  if(!ritual){box(216,198,43,13,3,H(216,43,'#625f55','#fdfdee','#71736b','#f6f4de','#5d5b50'),'#111',1)
 dot(331,200,8,sun(331,200),'#090909',1);dot(331,200,3,'#f5f5ed');
 dot(331,218,10,'#131617','#5d6261',1);dot(331,218,4,sun(331,218))}
 for(let x of [156,303])dot(x,201,5,'#0f100f','#a69f8e',1);
 screw(237,187,3)
 })
 part(...geo.cinta,()=>{
 if(abierta){scope(()=>{
 g.translate(0,222);g.scale(1,.59);g.translate(0,-222);
 P('M24 222L450 222L467 263L5 263Z','#26343f75','#181b20',3)
 P('M31 224L441 224L453 258L18 258Z',grad(37,212,157,247,'#c6d2d75e','#fdf2cd67','#232f4145'),'#ccc5ac',1.4)
 shadow(()=>box(6,259,461,9,4,V(259,9,'#716f67','#292b2d','#11131a')),5,6)
 })}else{inset(25,19,425,209,10,9);glass(25,19,425,209,10,.9)}

 for(let x of [66,351])box(x,226,57,7,2,V(226,7,'#000','#ada99b','#3e3b34','#151614'))
 })
 part(...geo.vu,()=>glass(488,47,184,93,4))
}
function arrastre(played,time){
 let lrad=Math.sqrt(625+(1-played)*2739),rrad=Math.sqrt(625+played*2739);
 // La velocidad lineal es constante. Integrar 1/r evita saltos al buscar o variar de radio.
 for(let [x,r,phase] of [[154,lrad,.31+176*time/(58+lrad)],[321,rrad,-.48+176*time/(25+rrad)]]){
  clip(dot(x,132,r),()=>turn(x,132,phase*.38,()=>g.drawImage(rollo,-59,-59,118,118)));
 arc(x,132,r-2.5,phase,phase+.49,'#ffab7257',2);arc(x,132,26,phase+pi,phase+pi+.58,'#ffce9669',1.2)
  turn(x,132,phase,()=>g.drawImage(nucleo,-26,-26,52,52));
 }
 ventana();
 // Tangente exterior: producto punto del vector entre centros y la normal de contacto = R − r.
 function thread(x,r,u,sign){
 let dx=u-x,dy=67,dist=Math.hypot(dx,dy),k=(r-9)/dist,q=sign*Math.sqrt(1-k*k);
 let nx=(dx*k-dy*q)/dist,ny=(dy*k+dx*q)/dist,p=new Path2D();
 p.arc(x,132,r,Math.atan2(ny,nx)+sign*.34,Math.atan2(ny,nx),sign>0);
 p.lineTo(u+9*nx,199+9*ny);p.arc(u,199,9,Math.atan2(ny,nx),pi/2,sign>0);p.lineTo(237,208)
 shadow(()=>paint(p,null,'#2d140d',3.3),1.6,1.2)
 paint(p,null,'#855138',1.65);paint(p,null,'#d69f69',.43)
 }
 thread(154,lrad,96,1);thread(321,rrad,378,-1)
}
function aguja(beat){
 part(...geo.vu,()=>clip(box(489,48,182,91,3),()=>{
 let a=-.79+beat*1.47,ex=580+110*sin(a),ey=169-110*cos(a);
 shadow(()=>line(580,169,ex,ey,'#9f1e0f',1.8),4,3,'#5b2b21b3');
 line(580,169,ex-.56,ey,'#dc4d23',.45)
 }))
}
function sprite(w,h,escala,fn){
 const c=cv(Math.ceil(w*escala),Math.ceil(h*escala)),old=g,z=Z;
 g=c.getContext('2d');Z=escala;
 g.scale(c.width/w,c.height/h);
 fn();
 g=old;Z=z;
 return c
}
function* piezas(){
 const k=Math.max(3,Z*geo.scale);
 rollo=sprite(118,118,k,()=>{
  g.translate(59,59);
  let x=0,r=59,phase=0;
  g.translate(0,-132);
 dot(x,132,r,cone(x,132,phase*.38,'#170d08','#583624','#170d0b','#402821','#170d08'))
 for(let j=25;j<r;j+=.64)arc(x,132,j,0,tau,rand()<.5?'#e7ab7444':'#120704aa',.29)
 })
 nucleo=sprite(52,52,k,()=>{
  let x=26,phase=0;
  g.translate(0,-106);
 dot(x,132,24.5,'#bbb399','#090b09',1.6);dot(x,132,22,V(110,44,'#fffcee','#c6bfa6'));
 for(let j=0;j<6;j++)turn(x,132,phase+j*pi/3,()=>{
 box(-5,-20,10,6,2.5,'#625d50','#fff4d5',.8);box(-3,-19,6,4,1,'#282922')})
 dot(x,132,12.8,'#0e0f0e','#585340',1);
 for(let j=0;j<6;j++)turn(x,132,phase+.48+j*pi/3,()=>box(-1.8,-13.5,3.6,6.5,.65,'#e8e4cf'))
 dot(x,132,7,sun(x,132));dot(x,132,4.6,'#30302b');dot(x,131,2,'#77746b')
 })
 yield;
 focos=[];
 for(let [pos,x,y,w,h,color,p,r] of [[geo.vu,487,45,185,96,'#ff9842',.27,36],[geo.vol,486,161,96,47,'#ff7925',.30,22]]){
  part(...pos,()=>{
   const b=rectOnPanel(x,y,w,h),pad=2*r;
   const img=sprite(w+2*pad,h+2*pad,Math.min(2,Z),()=>{
    emission(pad,pad,w,h,color,p,r,4);
    alpha(p*.49,()=>line(pad+4,pad+h+3,pad+w-4,pad+h+3,color,1.35))
   });
   focos.push({...b,color,p,r:r*b.k,pad:pad*b.k,img})
  })
  yield;
 }
}
function* preparar(){
 // La piel del cuerpo usa el material entero: tras un recorte, se vuelve a generar (cede el hilo igual que al entrar).
 if(!patterns.abs)yield* material('abs');
 if(!patterns.metal&&!recortes.metal)yield* material('metal');
 if(!campo)yield* luz();
 seed=744;
 g=base.getContext('2d');g.setTransform(...transform);
 yield* cuerpo();
 yield* piezas();
 // Después del horneado: el metal sólo lo pide la cara de la perilla; el plástico, las teclas hundidas y la cinta.
 if(patterns.metal)recortar('metal',[[...muestra(633-27,188-27),...muestra(633+27,188+27)]]);
 // Si la caja está abierta y espera su horneado (se giró o se entró/salió de MESA con ella), el plástico entero le
 // sirve: lo recorta ella al terminar (o cerrarCaja si se cierra antes). Así no se genera dos veces seguidas.
 if(!(est&&estSucia))recortarPlastico();
}
function recortarPlastico(){
 const teclas=geo.keys.reduce((z,{x,y,w,h})=>[Math.min(z[0],x),Math.min(z[1],y),Math.max(z[2],x+w),Math.max(z[3],y+h)],[1e9,1e9,-1e9,-1e9]);
 // El papel de la etiqueta se texturiza dentro de su propio giro: muestras en sus coordenadas locales.
 recortar('abs',[[...muestra(teclas[0],teclas[1]),...muestra(teclas[2],teclas[3])],[...muestra(53,28),...muestra(421,218)],[...muestra(4,2),...muestra(210,24)]])
}
// ── La caja de cintas (lámina 01-caja): el estante dentro del mismo lienzo ──
// Capas al abrirla (cediendo el hilo): «vacía» (la caja con sus seis cunas sin cinta ni letrero) y «llena» (las cintas
// reales en su lugar, LIBRE en los vacíos, EN USO donde falta la que está en la casetera). Por cambio sólo se compone:
// la llena, el hueco de la que está en la mano (copiado de la vacía, con su letrero) y la cinta levantada, que es un
// recorte horneado al tomarla; encima la luz de la ventana, como en la lámina. Sin cuadros si nada cambia.
const GIRO_CUNA=[-.003,.004,-.008,.009,-.003,.002],VUELTA=[.33,.72,.07,.51,.80,.28];
// estLleno/estVacio: las capas a la vista (sólo existen al tamaño actual); estSucia: hay que hornearlas otra vez
// (al abrir, al cambiar los lugares o al girar). Mientras se hornea se ven las anteriores, o el frente si no hay.
let est=null,estGeo=null,estLleno=null,estVacio=null,estMano=null,estReceta=null,estSucia=false,estHechos=0,estFirma='';
const rotulos={};
function medirEstante(){
 const p=panel,aw=p.w*p.k,ah=p.h*p.k,tall=aw/ah<1.23;
 const k=tall?Math.min(aw/380,ah/680):Math.min(aw/704,ah/356),W=aw/k,H=ah/k;
 const cols=tall?2:3,rows=6/cols,gap=8;
 const bw=(W-40-(cols-1)*gap)/cols,bh=(H-58-(rows-1)*gap)/rows;
 const kc=Math.min((bw-13)/368,(bh-28)/198);
 const cunas=Array.from({length:6},(_,i)=>{
  const X=20+(i%cols)*(bw+gap),Y=26+Math.floor(i/cols)*(bh+gap),fila=Math.floor(i/cols);
  return {X,Y,bw,bh,cx:X+bw/2,cy:Y+bh/2-3.4,fila,abajo:fila<rows/2?1:-1};
 });
 const pe={width:p.width,height:p.height,left:p.left,top:p.top,k,w:W,h:H,ew:p.width/k,eh:p.height/k,x:-p.left/k,y:-p.top/k,tall};
 return {pe,W,H,cols,rows,gap,bw,bh,kc,cunas,t:[k*dens,0,0,k*dens,p.left*dens,p.top*dens],Z:k*dens};
}
// Dibuja con la geometría de la caja (panel, transformación y escala de sombras) y vuelve a la del frente.
// La caja lleva su propia semilla (la secuencia de la lámina) aunque el frente pinte entre dos pasos, y su tela y su
// plástico se repiten más allá del material si la caja es más alta que él (vertical).
let semillaCaja=744;
function conCaja(c,fn){
 const viejo=[panel,transform,Z,g,seed];
 panel=estGeo.pe;transform=estGeo.t;Z=estGeo.Z;g=c.getContext('2d');g.setTransform(...transform);
 seed=semillaCaja;repetir=true;
 try{fn()}finally{semillaCaja=seed;repetir=false;[panel,transform,Z,g,seed]=viejo}
}
function flecha(x,y,c,k=1){turn(x,y,0,()=>P('M-4 -10H4V0H10L0 10L-10 0H-4Z',c,'#27232c55',.6),k)}
function objetivo(x,y,w,h,r,c){
 const b=box(x,y,w,h,r);
 scope(()=>{g.shadowBlur=6*Z;g.shadowColor=c;paint(b,c+'18',c,2.5);g.shadowBlur=0;g.setLineDash([7,4]);paint(box(x+4,y+4,w-8,h-8,r),null,c,1)})
}
function bisagra(x,y,w){
 part(x,y,1,()=>{
  well(-5,-6,w+10,19,4);
  box(-1,0,w+2,10,3,V(0,10,'#a4814d','#efe9c5','#685039','#382429'));
  for(let j=0;j<5;j++){
   const u=j*w/5;
   box(u,-4,w/5-1,16,1.7,V(-4,16,'#3a3b3b','#fafafa','#bbb8af','#565458','#1e1c22'),'#161519',.6);
   line(u+1,0,u+1,9,'#fff9',.65);line(u+3,-1,u+w/5-2,-1,'#fff',.63)
  }
 })
}
function enganche(x,y,n,activo){
 turn(x,y,0,()=>{
  const q=P('M-31 8L-27 -5Q-26 -9 -20 -9H20Q26 -9 27 -5L31 8Z');
  shadow(()=>paint(q,activo?'#ed6028':V(-9,19,'#706a5f','#272828','#171719'),'#181714',.85),2,1.9);
  relief(q,-28,-8,56,16,1);
  for(let a of [-1,1])for(let j=0;j<3;j++)line((16+j*2.5)*a,-4,(16+j*2.5)*a,4,'#fbefce61',.7);
  mid(String(n+1).padStart(2,'0'),0,-.4,12,'#fff1cd',800,'video')
 })
}
// La cinta completa del estante: la de la lámina con el título, la tinta y la resina reales de su lugar.
function cintaEstante(c,z=4){
 const n=fabrica(c),levantada=z>5,vuelta=n*1.61;
 let outline=box(53,28,368,190,10);cast(outline,z,levantada);
 if(levantada)for(let j=8;j>0;j--){box(53+j*.35,28+j,368,190,10,j===5?'#15171c':'#726d5a')}
 let shell=box(53,28,368,190,10,grad(52,28,410,224,...RESINA[n]),'#b9b7a8',1.3)
 texture(shell,'abs',.13);
 box(57,31,360,183,8,null,'#25231f',1.5)
 for(let x of [66,408])for(let y of [40,204])screw(x,y,4.1);
 box(76,34,322,48,5,V(34,48,'#e7dcbb','#ffefd2','#dfceae'));
 box(76,71,322,14,0,tintas[c.tinta]||tintas[0]);box(76,76,322,2,0,'#ffe2ac');
 box(83,40,27,25,2,'#23231e');mid(LADO[n],96,53,19,'#fff7e0',900)
 line(119,62,337,62,'#928471',.65)
 tira(c,n,z>5?'mano':'caja'+c.lugar);
 txt(MINUTOS[n],388,54,24,'#282923','right',900);
 box(75,85,324,94,5,'#171713','#b8b4a6',1.1)
 for(let [x,y] of [[71,89],[403,89],[71,174],[403,174]])dot(x,y,2.6,'#171918','#efe1be',.6)
 // La película sale de la bobina izquierda, pasa por guías, cabeza y rodillo.
 const played=VUELTA[n],lrad=Math.sqrt(625+(1-played)*2739),rrad=Math.sqrt(625+played*2739);
 for(let [x,r,phase] of [[154,lrad,.31+vuelta*1.69],[321,rrad,-.48+vuelta*2.08]]){
  dot(x,132,60,'#282821','#afa98e',1);dot(x,132,58.5,'#1b1814');
  dot(x,132,r,cone(x,132,phase*.38,'#170d08','#583624','#170d0b','#402821','#170d08'))
  for(let j=25;j<r;j+=.64)arc(x,132,j,0,tau,rand()<.5?'#e7ab7444':'#120704aa',.29)
  arc(x,132,r-2.5,phase,phase+.49,'#ffab7257',2);arc(x,132,26,phase+pi,phase+pi+.58,'#ffce9669',1.2)
  dot(x,132,24.5,'#bbb399','#090b09',1.6);dot(x,132,22,V(110,44,'#fffcee','#c6bfa6'));
  for(let j=0;j<6;j++)turn(x,132,phase+j*pi/3,()=>{box(-5,-20,10,6,2.5,'#625d50','#fff4d5',.8);box(-3,-19,6,4,1,'#282922')})
  dot(x,132,12.8,'#0e0f0e','#585340',1);
  for(let j=0;j<6;j++)turn(x,132,phase+.48+j*pi/3,()=>box(-1.8,-13.5,3.6,6.5,.65,'#e8e4cf'))
  dot(x,132,7,sun(x,132));dot(x,132,4.6,'#30302b');dot(x,131,2,'#77746b')
 }
 box(215,116,48,35,4,'#e4e0c2a6','#151512',1);
 for(let i=0;i<11;i++)line(219+i*4,128,219+i*4,i%5===0?139:134,'#262622',.8)
 mid('0     50    100',239,145,6.3,'#222',600,mono);
 P('M92 212L104 177H371L384 212Z','#433f33a0','#c2b89c',1)
 for(let x of [96,378]){dot(x,199,9,sun(x,199));dot(x,199,4,'#282922')}
 function thread(x,r,u,sign){
  let dx=u-x,dy=67,dist=Math.hypot(dx,dy),k=(r-9)/dist,q=sign*Math.sqrt(1-k*k);
  let nx=(dx*k-dy*q)/dist,ny=(dy*k+dx*q)/dist,p=new Path2D();
  p.arc(x,132,r,Math.atan2(ny,nx)+sign*.34,Math.atan2(ny,nx),sign>0);
  p.lineTo(u+9*nx,199+9*ny);p.arc(u,199,9,Math.atan2(ny,nx),pi/2,sign>0);p.lineTo(237,208)
  shadow(()=>paint(p,null,'#2d140d',3.3),1.6,1.2)
  paint(p,null,'#855138',1.65);paint(p,null,'#d69f69',.43)
 }
 thread(154,lrad,96,1);thread(321,rrad,378,-1)
 for(let x of [156,303])dot(x,201,5,'#0f100f','#a69f8e',1);
 screw(237,187,3)
 // Ventana de la caja, cinta expuesta en el canto inferior y ejes sin arrastre.
 glass(76,86,322,92,5,.51);
 for(const cx of [131,181,282,348]){box(cx,208,22,9,2,'#29241d','#c4bba4',.75);line(cx+1,213,cx+21,213,'#a86c39',1.8)}
 line(60,30,413,30,'#fffcdc99',1);
}
function ponerCinta(x,y,k,angulo,c,z=4){part(x,y,k,()=>turn(0,0,angulo,()=>{g.translate(-237,-123);cintaEstante(c,z)}))}
// La caja sin cunas: piel, caja, bandeja de una pieza, bisagras, tornillos y serigrafía.
function fondoCaja(){
 const {W,H}=estGeo;
 skin(['#fffce9','#ede0bd','#c0b5a3']);
 const caja=box(7,12,W-14,H-25,15,V(12,H,'#87816e','#f2e5c3','#948875','#756a59'),'#5b5147',1.4);
 texture(caja,'abs',.49);relief(caja,7,12,W-14,H-25,2);
 let bandeja=box(12,19,W-24,H-41,12,grad(18,19,W,H,'#413d35','#16191c','#473e38','#1e1b1a'),'#fff4db',1.1);
 texture(bandeja,'abs',.61);inset(12,19,W-24,H-41,12,11);
 for(let v of [.17,.83])bisagra(W*v-39,8,78);
 for(const u of [12,W-12])for(const v of [12,H-12])screw(u,v,3.4);
 part(W*.5,11,1,()=>{
  mid('S O N O',0,0,13,'#2b2b25',900);
  for(const side of [-1,1])for(let j=0;j<3;j++)line(side*46,-3+j*3,side*114,-3+j*3,'#6f6556',.64)
 });
}
// Una cuna: modo 'vacia' (sin nada dentro), 'libre', 'uso' (su cinta está en la casetera) o la cinta del lugar.
function cuna(i,modo,c){
 const {X,Y,bw,bh,cx,cy}=estGeo.cunas[i],k=estGeo.kc,w=368*k,h=190*k;
 let fondo=box(X-2,Y-2,bw+4,bh+4,10,V(Y,bh,'#9c8e75','#685e50','#4c443c','#d2c6ad'),'#181515',.84);
 texture(fondo,'abs',.38);
 const p=well(X,Y,bw,bh,9,'#201f21');
 clip(p,()=>{
  let tapiz=box(X,Y,bw,bh,9,V(Y,bh,'#171819','#3c3832','#292724'));
  texture(tapiz,'cloth',.58);
  for(const a of [-1,1]){
   for(let j=0;j<5;j++){const u=cx+a*(w*.36+4*j);line(u,Y+7,u,Y+bh-8,'#100e1294',2);line(u+.9,Y+9,u+.9,Y+bh-10,'#f5dfaa3b',.8)}
   let x0=cx+a*83.5*k,y0=cy+9*k;
   dot(x0,y0,16*k,'#121416','#544c44',1);
   shadow(()=>dot(x0,y0,11*k,sun(x0,y0)),3.8,3.2);
   dot(x0,y0,7*k,'#4b4438');dot(x0-.4,y0-.8,4*k,'#161619');
   for(const b of [-1,1])box(cx+a*w*.44-6,cy+b*(h/2+3)-2,12,4,1.5,V(cy+b*(h/2+3)-2,4,'#dfd5b7','#62574a','#332a26'))
  }
  if(modo==='libre'||modo==='uso')letrero(i,modo);
  else if(modo!=='vacia')ponerCinta(cx,cy,k,GIRO_CUNA[i],c,5);
  // Los dos resortes de sujeción quedan por encima del canto.
  for(let a of [-1,1]){
   const u=cx+a*(w/2+1)-4;
   shadow(()=>box(u,cy-16,8,32,3,H(u,8,'#302b29','#9b8a72','#514a42','#252225')),1.5,2);
   for(let l=0;l<6;l++)line(u+1,cy-11+l*4,u+7,cy-11+l*4,'#181718',1)
  }
 });
 inset(X,Y,bw,bh,9,7);
 enganche(cx,Y+bh-6,i,false);
}
// El letrero de un hueco: LIBRE (con su cruz), EN USO, EN MANO o SOLTAR (con su flecha), en VIDEO.
function letrero(i,modo){
 const {X,Y,bw,cx,cy,abajo}=estGeo.cunas[i],destino=modo==='soltar',mano=modo==='mano';
 const c=destino?'#ffce78':'#cfbea2';
 if(destino)flecha(cx,cy-16,c,.94);
 else if(modo==='libre'){line(cx-7,cy-14,cx+7,cy-14,c,1.8);line(cx,cy-21,cx,cy-7,c,1.8)}
 mid(destino?'SOLTAR':mano?'EN MANO':modo==='uso'?'EN USO':'LIBRE',cx,cy+(mano?-22*abajo:modo==='uso'?0:17),10,c,700,'video',65);
 grit(X+5,Y+2,bw-11,4,80)
}
// Los cerrojos del canto inferior (cierran la caja) y la serigrafía.
function pieCaja(){
 const {W,H}=estGeo;
 for(const u of [W*.22,W*.78]){
  part(u,H-13,1,()=>{
   well(-33,-8,66,20,5);
   shadow(()=>box(-30,-6,60,16,4,V(-6,16,'#ece1c6','#a28b6a','#4f463a')),2,2);
   for(let i=-6;i<=6;i++)line(3*i,-2,3*i,7,'#372c2199',1.3)
  })
 }
 mid('C A S E T E     /     0 6',W/2,H-11,9,'#362d25',800);
}
// Pose de la cinta en la mano (la de la lámina en «mano»): hacia el centro y fuera de su fila, más grande y alta.
function poseMano(i){
 const {cx,cy,bh,abajo}=estGeo.cunas[i];
 return {x:cx+(estGeo.W/2-cx)*.42,y:cy+abajo*bh*.59,k:estGeo.kc*1.26,a:-.128};
}
const firmaCaja=()=>est?[estGeo.W,estGeo.H,estGeo.Z,est.enUso,est.slots.map(c=>c?[c.lugar,c.rev,c.titulo,c.tinta].join(':'):'').join('|'),!!globalThis.sonoMano].join('/'):'';
function* hornearCaja(){
 const firma=firmaCaja();
 if(!patterns.abs)yield* material('abs');
 if(!patterns.cloth)yield* material('cloth');
 const w=base.width,h=base.height;
 const vacia=cv(w,h),llena=cv(w,h);
 semillaCaja=744;
 conCaja(vacia,fondoCaja);yield;
 llena.getContext('2d').drawImage(vacia,0,0);
 for(let i=0;i<6;i++){
  const c=est.slots[i];
  conCaja(vacia,()=>cuna(i,'vacia'));
  conCaja(llena,()=>cuna(i,!c?'libre':est.enUso===i+1?'uso':'cinta',c));
  yield;
 }
 for(const c of [vacia,llena])conCaja(c,pieCaja);
 estFirma=firma;
 release(estLleno);release(estVacio);release(estMano?.c);estMano=null;
 estVacio=vacia;estLleno=llena;
 // Tras hornear: la tela no se vuelve a usar; el plástico queda en su recorte de siempre (la cinta y la tira).
 release(patterns.cloth);delete patterns.cloth;
 recortarPlastico();
}
// La cinta levantada en su propio recorte (con su sombra alta), para moverla con el dedo sin redibujarla.
function hornearMano(i){
 release(estMano?.c);estMano=null;
 const c=est.slots[i];if(!c)return;
 // La caja girada más el alcance de su sombra (desplazamiento y desenfoque de z = 27).
 const q=poseMano(i),ca=Math.abs(Math.cos(q.a)),sa=Math.abs(Math.sin(q.a));
 const rx=(184*ca+95*sa+80)*q.k,ry=(184*sa+95*ca+80)*q.k;
 const lienzo=cv(Math.ceil(2*rx*estGeo.Z),Math.ceil(2*ry*estGeo.Z));
 const viejo=[panel,transform,Z,g],save=seed;
 panel=estGeo.pe;Z=estGeo.Z;transform=[Z,0,0,Z,rx*Z,ry*Z];g=lienzo.getContext('2d');g.setTransform(...transform);
 seed=744+i*97;
 try{ponerCinta(0,0,q.k,q.a,c,27)}finally{[panel,transform,Z,g]=viejo;seed=save}
 estMano={c:lienzo,rx,ry,i};
}
function pintarCaja(s){
 const firma=[est.levantado,est.arrastre?[est.arrastre.x.toFixed(1),est.arrastre.y.toFixed(1),est.arrastre.sobre].join(','):'',canvas.width].join('/');
 if(firma===est.pintado)return false;
 if(canvas.width!==estLleno.width||canvas.height!==estLleno.height){canvas.width=estLleno.width;canvas.height=estLleno.height}
 const viejo=[panel,transform,Z];
 panel=estGeo.pe;transform=estGeo.t;Z=estGeo.Z;
 try{
  usar(canvas);
  copiar(estLleno);
  const i=est.levantado-1;
  if(i>=0){
   const {X,Y,bw,bh,cx}=estGeo.cunas[i],sobre=!!est.arrastre?.sobre;
   clip(box(X-3,Y-3,bw+6,bh+6,10),()=>copiar(estVacio));
   clip(box(X,Y,bw,bh,9),()=>letrero(i,sobre?'soltar':'mano'));
   if(sobre){objetivo(X,Y,bw,bh,9,'#ffb149');enganche(cx,Y+bh-6,i,true)}
   if(!estMano||estMano.i!==i)hornearMano(i);
   const q=poseMano(i),a=est.arrastre,x=a?a.x-a.dx:q.x,y=a?a.y-a.dy:q.y;
   if(estMano)g.drawImage(estMano.c,x-estMano.rx,y-estMano.ry,2*estMano.rx,2*estMano.ry);
  }
  const {x,y,ew,eh}=panel;
  scope(()=>{g.globalCompositeOperation='multiply';g.drawImage(campo,x-.2*ew,y-.36*eh,1.52*ew,1.84*eh)});
 }finally{[panel,transform,Z]=viejo}
 est.pintado=firma;cuadros++;
 return false;
}
// Abrir (o refrescar con otros lugares) la caja. Las capas se hornean si cambió algo de lo que se ve.
function abrirCaja(slots,enUso){
 const nuevo=!est;
 est={...(est||{levantado:0,arrastre:null}),slots,enUso};
 estGeo=estGeo&&!nuevo?estGeo:medirEstante();
 if(est.levantado&&!slots[est.levantado-1])est.levantado=0;
 est.pintado=null;
 if(firmaCaja()!==estFirma||!estLleno){estSucia=true;estReceta=null;encolar()}
 return !!estLleno&&!estSucia;
}
function cerrarCaja(){
 // Un material a medio generar (se cerró antes de acabar) no se queda ocupando memoria.
 if(estReceta&&enCurso){release(enCurso);enCurso=null}
 est=null;estSucia=false;estReceta=null;estFirma='';
 release(estLleno);release(estVacio);release(estMano?.c);estLleno=estVacio=estMano=null;
 release(patterns.cloth);delete patterns.cloth;
 if(patterns.abs&&!recipe)recortarPlastico();
 const w=base.width,h=base.height;
 if(!fijo){fijo=cv(w,h);vidrio=cv(w,h)}
 last={};
 if(geo)colocar(geo.areas,panel);
}
// Del puntero a unidades de la caja.
function enCaja(x,y){
 const r=canvas.getBoundingClientRect(),pe=estGeo.pe;
 return [(x-r.left-pe.left)/pe.k,(y-r.top-pe.top)/pe.k];
}
function cunaEn(u,v){return estGeo.cunas.findIndex(q=>u>=q.X&&u<=q.X+q.bw&&v>=q.Y&&v<=q.Y+q.bh)}
// Las teclas de la caja, en unidades de la caja (≥ 44 px las pone el base).
function areasCaja(){
 const areas={},pe=estGeo.pe,min=44/pe.k;
 estGeo.cunas.forEach((q,i)=>{areas['lugar'+(i+1)]={x:q.X,y:q.Y,w:q.bw,h:q.bh-4}});
 const {W,H}=estGeo;
 areas.cierre={x:W*.22-33,y:H-21,w:66,h:20};areas.cierre2={x:W*.78-33,y:H-21,w:66,h:20};
 const i=est.levantado-1;
 if(i>=0){
  const q=poseMano(i),a=est.arrastre,cx=a?a.x-a.dx:q.x,cy=a?a.y-a.dy:q.y;
  // La tira (título) arriba y el cuerpo debajo, sin encimarse aunque el base las lleve a 44 px.
  const tira={x:cx-121*q.k,y:cy-90*q.k,w:216*q.k,h:Math.max(min,32*q.k)};
  const tope=tira.y+tira.h;
  areas.rotulo=tira;areas.mano={x:cx-184*q.k,y:tope,w:368*q.k,h:Math.max(min,cy+95*q.k-tope)};
 }
 areas.archivos=areas['lugar'+((est.slots.findIndex(c=>!c)+1)||1)];
 return areas;
}
function colocarCaja(){colocar(areasCaja(),{left:estGeo.pe.left,top:estGeo.pe.top,k:estGeo.pe.k})}
let base,fijo,vidrio,campo,noche,rollo,nucleo,geo,focos,recipe,ready=false,fin=false,suspendido=false;
let last={},rotulo,contador,cuadros=0,horneados=0;
const canal=new MessageChannel();
let pendiente=false;
const porHornear=()=>recipe||est&&estSucia;
function encolar(){
 if(pendiente||fin||suspendido||!porHornear())return;
 pendiente=true;
 canal.port2.postMessage(0)
}
// El frente primero; después, si está abierta y le falta, la caja (las dos ceden el hilo cada ~3 ms).
function hornear(){
 pendiente=false;
 if(fin||suspendido||!porHornear())return;
 const start=performance.now();
 do{
  if(recipe){
   if(recipe.next().done){recipe=null;ready=true;horneados++;if(!(est&&estSucia)){listo();return}}
  }else{
   if(!estReceta)estReceta=hornearCaja();
   if(estReceta.next().done){
    estReceta=null;estSucia=false;estHechos++;est.pintado=null;
    // Abierta y lista: el frente no se ve; sus capas de estado se sueltan hasta cerrarla.
    release(fijo);release(vidrio);fijo=vidrio=null;last={};
    colocarCaja();alCaja();return
   }
  }
 }while(performance.now()-start<3);
 encolar()
}
canal.port1.onmessage=hornear;
function redimensionar(){
 if(fin||suspendido)return;
 const p=medir();
 if(panel && ['width','height','left','top','k','w','h'].every(key=>p[key]===panel[key]))return;
 panel=p;ready=false;last={};night=false;
 const quedan=new Set([campo,patterns.abs,patterns.metal,patterns.cloth,...Object.values(recortes).flat().map(r=>r.c)]);
 for(const c of buffers)if(!quedan.has(c))release(c);
 const d=dens=Math.min(3,Math.max(2,devicePixelRatio),Math.sqrt(4200000/(p.width*p.height)));
 geo=layout();
 const w=Math.round(p.width*d),h=Math.round(p.height*d);
 // Durante el giro el navegador conserva el último cuadro hasta poder sustituirlo de una vez.
 base=cv(w,h);fijo=cv(w,h);vidrio=cv(w,h);noche=null;contador=null;rotulo='';
 Z=p.k*d;transform=[Z,0,0,Z,p.left*d,p.top*d];
 // Con la caja abierta, su geometría y sus capas siguen al nuevo tamaño (después del frente).
 if(est){estGeo=medirEstante();estLleno=estVacio=estMano=null;estSucia=true;estReceta=null;estFirma='';est.pintado=null;colocarCaja()}
 recipe=preparar();encolar()
}
function usar(c){
 g=c.getContext('2d');g.setTransform(...transform)
}
function copiar(c){
 scope(()=>{g.resetTransform();g.drawImage(c,0,0)})
}
function estatico(s){
 seed=744;
 usar(fijo);copiar(base);
 if(s.item)colocarCinta(()=>carcasa(s.item));
 usar(vidrio);scope(()=>{g.resetTransform();g.clearRect(0,0,vidrio.width,vidrio.height)});
 tapa(s.puerta!=='cerrada',s.item)
}
function iluminar(){
 const {x,y,ew:w,eh:h}=panel;
 if(!night&&noche){release(noche);noche=null}
 if(night&&!noche){
  const factor=Math.min(1.65,1480/Math.max(w,h)),a=Math.ceil(w*factor),b=Math.ceil(h*factor);
  let c=noche=cv(a,b);
  if(c.width!==a||c.height!==b){c.width=a;c.height=b}
  let t=c.getContext('2d'),old=g;g=t;
  try{
   g.setTransform(a/w,0,0,b/h,-x*a/w,-y*b/h);
   box(x-2,y-2,w+4,h+4,0,'#070b13');
   for(let l of focos){
    let cx=l.x+l.w/2,cy=l.y+l.h/2,d=Math.max(l.w,l.h)*.6+l.r*4;
    // Con la aguja en el tope inferior la lámpara conserva el 34 % de potencia.
    scope(()=>{g.globalCompositeOperation='lighter';g.globalAlpha=Math.min(.33,.12+l.p*.34*.55);dot(cx,cy,d,R(cx,cy,d,l.color,l.color+'74',l.color+'00'))});
    scope(()=>{g.shadowColor=l.color;g.shadowBlur=l.r*1.7*factor;box(l.x,l.y,l.w,l.h,4*l.k,'#efede6')})
   }
  }finally{g=old}

 }
 scope(()=>{
  g.globalCompositeOperation='multiply';
  if(night)g.drawImage(noche,x,y,w,h);
  else g.drawImage(campo,x-.2*w,y-.36*h,1.52*w,1.84*h)
 })
}
function pintar(s){
 if(!ready||fin||suspendido)return;
 // Con la caja abierta no se pinta el frente: mientras se hornea (al abrirla o tras girar) queda el último cuadro.
 if(est)return estLleno?pintarCaja(s):false;
 if(!fijo){const w=base.width,h=base.height;fijo=cv(w,h);vidrio=cv(w,h);last={}}
 const {item,puerta,tiempo,duracion,volumen,beat,estado,presion,display}=s;
 night=s.noche;ritual=puerta==='mano';
 const nueva=last.item!==item||last.puerta!==puerta||last.noche!==night;
 const completo=nueva||last.estado!==estado||last.presion!==presion||last.volumen!==volumen;
 if(nueva)estatico(s);
 if(completo){
  usar(fijo);
  for(const key of geo.keys){
   const down=key.t===presion||(key.t==='play'&&['marcha','espera','pausa'].includes(estado))||(key.t==='pause'&&estado==='pausa');
   const {x,y,w,h}=key;
   if(down)tecla(key,true);
   else if(!nueva)clip(box(x-1,y-1,w+2,h+3,0),()=>copiar(base))
  }
 }
 if(canvas.width!==base.width||canvas.height!==base.height){
  canvas.width=base.width;canvas.height=base.height
 }
 usar(canvas);
 g.save();
 if(!completo){
  // Se restauran sólo la película, el medidor y los halos. Bordes enteros, sin costuras acumulativas.
  const clipRegion=new Path2D();
  const tramo=(x,y,w,h)=>{
   clipRegion.rect(Math.floor(x*Z+transform[4])-1,Math.floor(y*Z+transform[5])-1,Math.ceil(w*Z)+3,Math.ceil(h*Z)+3)
  };
  if(ritual)tramo(geo.bx,geo.by,470*geo.scale,244*geo.scale);
  else tramo(geo.bx+78*geo.scale,geo.by+69*geo.scale,319*geo.scale,146*geo.scale);
  for(const l of focos)tramo(l.x-l.pad,l.y-l.pad,l.w+l.pad*2,l.h+l.pad*2);
  g.resetTransform();g.clip(clipRegion);g.setTransform(...transform)
 }
 copiar(fijo);
 const fraccion=duracion?cap(tiempo/duracion):0;
 if(item)colocarCinta(()=>arrastre(ritual?.04:fraccion,tiempo));
 aguja(beat);
 if(rotulo!==display){
  release(contador);rotulo=display;
  contador=sprite(99,48,Z*geo.f,()=>digits(display,9,12,25,'#f99749','#432c20'))
 }
 part(...geo.vol,()=>{
  g.drawImage(contador,484,161,99,48);
  turn(633,188,(volumen-.5)*pi*1.5,()=>box(-1.4,-27,2.8,8,1,'#c83217','#0006',.55))
 })
 copiar(vidrio);
 iluminar();
 scope(()=>{
  g.globalCompositeOperation='screen';g.globalAlpha=night?.34*1.26:.34+.66*beat;
  for(const l of focos)g.drawImage(l.img,l.x-l.pad,l.y-l.pad,l.w+l.pad*2,l.h+l.pad*2)
 });
 g.restore();
 last=s;cuadros++
}
function suspender(value){
 suspendido=value;
 if(!value&&!fin){redimensionar();encolar()}
}
function destruir(){
 fin=true;recipe=null;estReceta=null;est=null;canal.port1.close();canal.port2.close();
 for(const c of buffers)release(c);
 paths.clear();canvas.width=canvas.height=0;
}
// Lo que ocupan los lienzos del aparato (para medir memoria): megapíxeles, MB y cuántos.
function memoria(){
 let px=canvas.width*canvas.height,n=canvas.width?1:0;
 for(const c of buffers)if(c.width){px+=c.width*c.height;n++}
 return {mpx:+(px/1e6).toFixed(2),mb:+(px*4/1048576).toFixed(1),lienzos:n};
}
return { redimensionar, pintar, suspender, destruir,
 caja:{abrir:abrirCaja,cerrar:cerrarCaja,colocar:colocarCaja,en:enCaja,cunaEn,poseMano,
  get abierta(){return !!est},get lista(){return !!(est&&estLleno)},get estado(){return est},get geo(){return estGeo}},
 datos:()=>({cuadros,horneados,ready,beat:last.beat,tiempo:last.tiempo,display:last.display,rotulos:{...rotulos},...memoria(),faltas,
  materiales:Object.fromEntries(['abs','metal','cloth'].map(k=>[k,recortes[k]?'recorte':patterns[k]?'entero':null])),
  estante:est?{abierto:true,listo:!!estLleno&&!estSucia,horneados:estHechos,levantado:est.levantado,enUso:est.enUso,arrastre:est.arrastre?{...est.arrastre}:null,
   lugares:est.slots.map(c=>c?c.lugar:0),marco:estGeo?[estGeo.pe.left,estGeo.pe.top,estGeo.pe.k]:null}:null}) };
}
// Las teclas de la casetera sobre el estado común: puerta, transporte, contador y volumen; con la caja abierta, sus
// seis cunas, la cinta en la mano (cuerpo y tira) y los dos cerrojos que la cierran.
const FRENTE=['door','counter','volume','eject','rew','play','ff','pause','stop'];
const NOMBRES={casetera:'CASETERA',estereo:'ESTÉREO',computadora:'COMPUTADORA',tocadiscos:'TOCADISCOS',muesca:'MUESCA'};

const CAJA=['lugar1','lugar2','lugar3','lugar4','lugar5','lugar6','cierre','cierre2','rotulo','mano'];
// La letra a mano se pide a demanda la primera vez que un aparato la usa (un solo archivo para todos).
function pedirMano(listo){
 if(globalThis.sonoMano)return;
 let s=document.querySelector('script[data-sono-mano]');
 if(!s){s=document.createElement('script');s.src='./sono-mano.js';s.async=false;s.dataset.sonoMano='';document.head.append(s)}
 s.addEventListener('load',listo,{once:true});
}
flipSonoAparatos.registrar({
 id:'casetera',nombre:'CASETERA',lienzo:'sonoCasete',puerta:'door',
 textos:{estante:'CINTAS',soporte:'CINTA',este:'ESTA CINTA',leyendo:'LEYENDO LA CINTA',reproducir:'PULSA REPRODUCIR',intactas:'TUS CINTAS SIGUEN INTACTAS'},
 puertas:['abierta','mano','apoyada','cerrada'],
 teclas:{door:'METER CINTA',counter:'TIEMPO RESTANTE',volume:'VOLUMEN',eject:'EXPULSAR',rew:'REBOBINAR',play:'REPRODUCIR',ff:'AVANZAR',pause:'PAUSA',stop:'ALTO',
  lugar1:'CINTA 01',lugar2:'CINTA 02',lugar3:'CINTA 03',lugar4:'CINTA 04',lugar5:'CINTA 05',lugar6:'CINTA 06',
  cierre:'CERRAR LA CAJA',cierre2:'CERRAR LA CAJA',rotulo:'EDITAR LA CINTA',mano:'METER EN LA CASETERA'},
 crear(canvas,m){
  const keys=m.teclas;
  let enfocarCaja=false,perdido=null;
  // Lista la caja: sus teclas a la vista y el foco en la cinta que suena, o en la primera.
  function alCaja(){
   m.refrescar();
   if(!enfocarCaja)return;
   enfocarCaja=false;
   const e=d.caja.estado,n=e.enUso||(e.slots.findIndex(Boolean)+1)||1;
   m.enfocar(keys['lugar'+n]);
  }
  const d=dibujar(canvas,m.colocar,m.pedir,()=>alCaja());
  pedirMano(()=>{if(d.caja.abierta)d.caja.abrir(d.caja.estado.slots,d.caja.estado.enUso);m.refrescar()});
  let movimiento=false;
  const dos=n=>String(n).padStart(2,'0');
  const caja=()=>d.caja.abierta?d.caja.estado:null;
  const enUsoDe=v=>v.item&&(v.item.aparato||'casetera')==='casetera'&&v.dentro?v.item.lugar:0;
  // Mantener avance o retroceso mueve la preselección; soltar la confirma.
  function mantener(g){
   const dir=g.tecla==='ff'?1:-1;
   m.preseleccion(Math.min(m.vista().transporte.duracion,Math.max(0,g.valor+dir*(performance.now()-g.t0)*.032)));
   g.timer=setTimeout(()=>mantener(g),70);
  }
  function limpiar(){keys.door.classList.remove('sonoDestino');movimiento=false}
  function cerrar(foco=true){
   d.caja.cerrar();m.refrescar();
   if(foco){const v=m.vista();m.enfocar(v.item?keys.door:document.getElementById('sonoArchivos'))}
  }
  function levantar(n){const e=caja();e.levantado=n;e.arrastre=null;d.caja.colocar();m.refrescar();m.enfocar(keys.mano)}
  function devolver(){const e=caja(),n=e.levantado;e.levantado=0;e.arrastre=null;d.caja.colocar();m.refrescar();if(n)m.enfocar(keys['lugar'+n])}
  // La cinta de la mano sale de la caja hacia la casetera: el ritual de siempre, desde el primer paso.
  function aCasetera(){
   const e=caja(),c=e&&e.slots[e.levantado-1];
   if(!c)return;
   cerrar(false);m.preparar(c);
  }
  function tocar(n){
   const e=caja(),c=e.slots[n-1];
   if(e.levantado===n){devolver();return}
   if(e.enUso===n){cerrar();return}
   if(!c){if(e.levantado)devolver();m.elegir(n);return}
   levantar(n);
  }
  return {...d,
   mandos(s){
    const e=caja();
    // Una cinta que llega a la mano por otro camino (las vistas del estante) cierra la caja.
    if(e&&s.enMano)d.caja.cerrar();
    const abierta=d.caja.abierta,lista=abierta&&d.caja.lista,ec=caja();
    for(const k of FRENTE){const h=abierta;if(keys[k].hidden!==h)keys[k].hidden=h}
    // Mientras la caja se hornea otra vez (girar, MESA) sus teclas se ocultan; la que tenía el foco lo recupera al volver.
    const activo=document.activeElement;
    for(const k of CAJA){const h=!lista||((k==='mano'||k==='rotulo')&&!ec.levantado);if(h&&!lista&&activo===keys[k])perdido=k;if(keys[k].hidden!==h)keys[k].hidden=h}
    if(!abierta)perdido=null;
    else if(perdido&&!keys[perdido].hidden){const a=document.activeElement;if(!a||a===document.body)m.enfocar(keys[perdido]);perdido=null}
    if(abierta)document.getElementById('sonoArchivos').hidden=true;
    keys.door.disabled=!s.item;
    const leyenda=s.puerta==='mano'?'METER CINTA':s.puerta==='apoyada'?'CERRAR TAPA':s.ampliado?'VOLVER A LA BARRA':'ABRIR CINTAS';
    keys.door.setAttribute('aria-label',leyenda);keys.door.title=leyenda;
    for(const k of ['rew','ff','play','pause','stop'])keys[k].disabled=s.puerta!=='cerrada';
    keys.counter.setAttribute('aria-pressed',String(s.resto));
    keys.play.setAttribute('aria-pressed',String(['marcha','espera'].includes(s.transporte.estado)));
    keys.pause.setAttribute('aria-pressed',String(s.transporte.estado==='pausa'));
    if(lista){
     const pon=(k,l)=>{keys[k].setAttribute('aria-label',l);keys[k].title=l};
     ec.slots.forEach((c,i)=>{
      const n=i+1,pistas=c?c.pistas.length+(c.pistas.length===1?' PISTA':' PISTAS'):'';
      pon('lugar'+n,!c?'LUGAR '+dos(n)+' · LIBRE · ELEGIR ARCHIVOS':ec.levantado===n?'CINTA '+dos(n)+' · EN LA MANO · DEVOLVER A SU LUGAR':
       ec.enUso===n?'CINTA '+dos(n)+' · '+c.titulo.toUpperCase()+' · EN LA CASETERA · VOLVER':'CINTA '+dos(n)+' · '+c.titulo.toUpperCase()+' · '+pistas+' · TOMAR');
     });
     const c=ec.levantado&&ec.slots[ec.levantado-1];
     if(c){pon('mano','METER EN LA CASETERA · '+c.titulo.toUpperCase());pon('rotulo','EDITAR LA CINTA '+dos(ec.levantado)+' · '+c.titulo.toUpperCase())}
    }
    return {leyenda};
   },
   foco:paso=>paso===3?keys.play:keys.door,
   pulsar(id){
    const s=m.vista();
    if(id.startsWith('lugar')){tocar(+id.slice(5));return}
    if(id==='mano'){aCasetera();return}
    if(id==='rotulo'){const e=caja(),c=e.slots[e.levantado-1];devolver();if(c)m.editar(c);return}
    if(id==='cierre'||id==='cierre2'){cerrar();return}
    if(id==='door'){
     if(s.enMano)m.avanzar();
     else if(s.dentro){if(s.ampliado)m.ampliar(false);else m.abrir();m.refrescar()}
    }
    else if(id==='eject')m.expulsar();
    else if(id==='counter')m.contador();
    else if(id==='play')m.reproducir();
    else if(id==='pause')m.alternar();
    else if(id==='stop')m.alto();
    else if(id==='rew'||id==='ff')m.buscar(m.leer().tiempo+(id==='ff'?10:-10));
   },
   gesto(fase,g,e,dx,dy){
    const ec=caja();
    // En la caja: arrastrar una cinta (de su cuna o de la mano) la saca; soltarla sobre su cuna la devuelve y en
    // cualquier otro sitio la lleva a la casetera.
    if(ec&&d.caja.lista&&(g.tecla.startsWith('lugar')||g.tecla==='mano')){
     if(fase==='inicio'){
      const n=g.tecla==='mano'?ec.levantado:+g.tecla.slice(5);
      if(!ec.slots[n-1]||ec.enUso===n)return;
      g.caja={n,movido:false,deMano:g.tecla==='mano'};return;
     }
     const q=g.caja;if(!q)return false;
     if(fase==='mover'){
      if(!q.movido&&Math.hypot(dx,dy)<9)return;
      const [u,v]=d.caja.en(e.clientX,e.clientY);
      if(!q.movido){
       q.movido=true;
       const p=d.caja.poseMano(q.n-1),[u0,v0]=d.caja.en(g.x,g.y);
       // Se agarra por donde se tocó: la cinta en la mano, o la de la cuna llevada a la pose de la mano.
       const ancla=g.tecla==='mano'?[u0-p.x,v0-p.y]:[0,0];
       ec.levantado=q.n;ec.arrastre={x:u,y:v,dx:ancla[0],dy:ancla[1],sobre:false};
      }
      ec.arrastre.x=u;ec.arrastre.y=v;ec.arrastre.sobre=d.caja.cunaEn(u,v)===q.n-1;
      m.pedir();return;
     }
     // Cancelar deja todo como antes del gesto: en la mano si ya estaba en la mano; si no, en su lugar.
     if(fase==='cancelar'){if(q.movido){ec.arrastre=null;ec.levantado=q.deMano?q.n:0;d.caja.colocar();m.refrescar()}return}
     if(!q.movido)return false;
     const sobre=ec.arrastre?.sobre;ec.arrastre=null;
     if(sobre)devolver();else{ec.levantado=q.n;aCasetera()}
     return true;
    }
    if(fase==='inicio'){if(g.tecla==='ff'||g.tecla==='rew')g.timer=setTimeout(()=>mantener(g),350);return}
    if(fase==='mover'){
     if(g.tecla==='door'&&m.vista().puerta==='mano'){movimiento=dy>14;keys.door.classList.toggle('sonoDestino',movimiento)}
     return
    }
    let usado=false;
    if(fase==='soltar'){
     const {avance}=m.vista();
     if(avance!==null||movimiento){if(avance!==null)m.saltar(avance);else m.avanzar();usado=true}
    }
    limpiar();
    return usado;
   },
   // Flechas entre las cunas, en el orden de la caja (filas de tres; en vertical, de dos).
   teclado(id,e){
    const ec=caja();
    if(!ec||!id.startsWith('lugar'))return;
    const cols=d.caja.geo.cols,i=+id.slice(5)-1;
    const n={ArrowLeft:i%cols?i-1:i,ArrowRight:i%cols<cols-1?i+1:i,ArrowUp:i>=cols?i-cols:i,ArrowDown:i+cols<6?i+cols:i,Home:0,End:5}[e.key];
    if(n===undefined)return;
    e.preventDefault();m.enfocar(keys['lugar'+(n+1)]);
   },
   // La caja es el estante: el base la pide aquí en lugar de abrir su diálogo (y la refresca tras editar).
   estante(slots){
    const nueva=!d.caja.abierta,v=m.vista();
    const listo=d.caja.abrir(slots,enUsoDe(v));
    // Lo que el diálogo decía arriba de los lomos: el soporte prestado que suena no tiene cuna en esta caja.
    if(nueva&&v.prestado)m.aviso('EN LA MÁQUINA: '+v.item.titulo+' · PRÉSTAMO DE '+(NOMBRES[v.item.aparato||'casetera']||'OTRO APARATO')+' '+dos(v.item.lugar));
    enfocarCaja=enfocarCaja||nueva;
    m.refrescar();
    if(listo){d.caja.colocar();alCaja()}
   },
   // Escape: la cinta de la mano vuelve a su cuna; si no hay, se cierra la caja.
   atras(){
    const ec=caja();
    if(!ec)return false;
    if(ec.levantado)devolver();else cerrar();
    return true;
   },
  };
 },
});
})();
