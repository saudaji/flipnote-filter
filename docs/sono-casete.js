// Geometría local del frente. Las mismas cajas alimentan el dibujo y los controles HTML.
// Aparato de SONO (contrato en sono-aparatos.js): dibujo horneado + piezas por cuadro, y al final sus teclas.
(() => {
'use strict';
function dibujar(canvas, colocar, listo) {
 const pi=Math.PI,tau=pi*2,cos=Math.cos,sin=Math.sin,cap=(v,a=0,b=1)=>Math.min(b,Math.max(a,v));
 const tintas=['#c5391e','#25745d','#2f568e','#d49c24','#784475','#343437'];
 let g,Z,seed=744,panel,transform,night=false,ritual=false;
 const buffers=new Set(),patterns={},paths=new Map(),mono='PUNTOS';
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
function matrix(t,x,y,h,c,align,max){
 const a=Array.from(t,ch=>flipLetras.glifo('video',ch)),px=h/14;
 const total=a.reduce((s,ch)=>s+(ch?.w||6)+2,-2),dx=Math.min(px,max/Math.max(total,1));
 let q=new Path2D(),u=0;
 for(let ch of a){
  if(ch)for(let i=0;i<ch.px.length;i+=2)q.rect(u+ch.px[i],ch.px[i+1],1.02,.93);
  u+=(ch?.w||6)+2
 }
 scope(()=>{g.translate(x-total*dx*(align==='center'?.5:align==='right'?1:0),y-h/2);g.scale(dx,px);paint(q,c)})
}
function txt(t,x,y,s,c='#282720',a='left',b=700,font='',max=720){
 const width=Math.min(max,Math.max(s*.75,t.length*s*.69));
 if(font===mono)return matrix(t,x,y,s*.74,c,a,width);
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
function* material(kind){
 for(const r of recortes[kind]||[])release(r.c);
 delete recortes[kind];
 const w=1970,h=1130,a=cv(w,h),c=a.getContext('2d'),prev=new Float32Array(w);
 const brush=kind==='metal';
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
    const z=brush?.47*run+.13*n+.54*m:n*.32+(n<-.74?-.48:0);
    const l=brush?72*run+123*m:n*18;
    const u=(z-left)*.85+(z-prev[x])*.67;prev[x]=left=z;
    const tone=126+l-96*u+65*Math.max(0,-u-.27);
    v[j++]=tone;v[j++]=tone;v[j++]=tone;v[j++]=255
   }
  }
  c.putImageData(data,0,y);
  yield;
 }
 patterns[kind]=a
}
function texture(p,kind='abs',alpha=.15){
 scope(()=>{g.globalAlpha*=Math.min(.95,alpha*1.25);g.globalCompositeOperation='soft-light';
 // Tras hornear, el material es un recorte: la misma transformación, desplazada a su origen.
 for(const {c,x,y} of recortes[kind]||[{c:patterns[kind],x:0,y:0}]){
  const m=new DOMMatrix().translate(-185,-136).scale(.56);if(x||y)m.translateSelf(x,y);
  let t=g.createPattern(c,'no-repeat');t.setTransform(m);paint(p,t)}})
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
 scope(()=>{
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
 colocar(areas,panel);
 return {W,Hh,tall,left,span,top,bank,railY,split,room,scale,bx,by,extraX,extraY,keys,ih,f,vx,vy,cinta,vu,vol}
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
function carcasa(item){
 const color=tintas[item.tinta];
 let outline=box(53,28,368,190,10);cast(outline,ritual?27:3,ritual);
 if(ritual)for(let j=8;j>0;j--){box(53+j*.35,28+j,368,190,10,j===5?'#15171c':'#726d5a')}
 let shell=box(53,28,368,190,10,grad(52,28,410,224,'#a39c7e','#4e4c3f','#8f876e','#2a2d26'),'#b9b7a8',1.3)
 texture(shell,'abs',.13);
 box(57,31,360,183,8,null,'#25231f',1.5)
 for(let x of [66,408])for(let y of [40,204])screw(x,y,4.1);
 box(76,34,322,48,5,V(34,48,'#e7dcbb','#ffefd2','#dfceae'));
 box(76,71,322,14,0,color);box(76,76,322,2,0,'#ffe2ac');
 box(83,40,27,25,2,'#23231e');mid('A',96,53,19,'#fff7e0',900)
 line(119,62,337,62,'#928471',.65)

 turn(116,39,-.026,()=>{
 shadow(()=>P('M0 1L4 3L6 0L215 1L212 5L216 7L214 11L216 16L213 24L216 26L0 27L3 24L0 20L2 12L0 6Z','#f7d994'),1.2,1.2);
 texture(box(4,2,206,22,0),'abs',.38)
 g.lineCap=g.lineJoin='round';
 const ink='#173451';
 if(/^bah[ií]a\s*\/\s*98$/i.test(item.titulo)){
 P('M18 24L26 4 M13 12Q37 -4 42 4C46 9 32 12 25 13C51 9 42 24 20 21 M60 11Q55 6 48 15C41 25 55 23 60 12Q55 26 67 18L78 1L68 20Q85 2 83 15Q80 27 93 15L96 10Q88 29 104 16Q110 7 118 12Q109 8 104 17Q100 28 119 11Q113 25 130 17 M97 6L103 1 M141 25L157 1 M177 10Q174 2 169 8Q160 20 176 12Q174 21 165 24 M187 11C205 2 190 0 186 9S204 21 186 23S187 10 193 8',null,ink,1.85);
 P('M20 23L26 7M70 19L78 3M46 18Q45 23 52 20M107 21L115 16',null,'#294665bc',2)
 line(13,25,127,23,'#254364ac',.74)
 }else{
  const nombre=item.titulo.toUpperCase().replace(/[^A-ZÑÁÉÍÓÚÜ0-9 .-]/g,' ').trim();
  txt((nombre||'CINTA '+item.lugar).slice(0,23),12,14,18,ink,'left',700,undefined,192);
  line(12,24,143,23,ink,.7)
 }
 })
 txt('60',388,54,24,'#282923','right',900);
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
 const teclas=geo.keys.reduce((z,{x,y,w,h})=>[Math.min(z[0],x),Math.min(z[1],y),Math.max(z[2],x+w),Math.max(z[3],y+h)],[1e9,1e9,-1e9,-1e9]);
 // El papel de la etiqueta se texturiza dentro de su propio giro: muestras en sus coordenadas locales.
 recortar('abs',[[...muestra(teclas[0],teclas[1]),...muestra(teclas[2],teclas[3])],[...muestra(53,28),...muestra(421,218)],[...muestra(4,2),...muestra(210,24)]])
}
let base,fijo,vidrio,campo,noche,rollo,nucleo,geo,focos,recipe,ready=false,fin=false,suspendido=false;
let last={},rotulo,contador,cuadros=0,horneados=0;
const canal=new MessageChannel();
let pendiente=false;
function encolar(){
 if(pendiente||fin||suspendido||!recipe)return;
 pendiente=true;
 canal.port2.postMessage(0)
}
function hornear(){
 pendiente=false;
 if(fin||suspendido||!recipe)return;
 const start=performance.now();
 do{
  if(recipe.next().done){
   recipe=null;ready=true;horneados++;listo();return
  }
 }while(performance.now()-start<3);
 encolar()
}
canal.port1.onmessage=hornear;
function redimensionar(){
 if(fin||suspendido)return;
 const p=medir();
 if(panel && ['width','height','left','top','k','w','h'].every(key=>p[key]===panel[key]))return;
 panel=p;geo=layout();ready=false;last={};night=false;
 const quedan=new Set([campo,patterns.abs,patterns.metal,...Object.values(recortes).flat().map(r=>r.c)]);
 for(const c of buffers)if(!quedan.has(c))release(c);
 const d=Math.min(3,Math.max(2,devicePixelRatio),Math.sqrt(4200000/(p.width*p.height)));
 const w=Math.round(p.width*d),h=Math.round(p.height*d);
 // Durante el giro el navegador conserva el último cuadro hasta poder sustituirlo de una vez.
 base=cv(w,h);fijo=cv(w,h);vidrio=cv(w,h);noche=null;contador=null;rotulo='';
 Z=p.k*d;transform=[Z,0,0,Z,p.left*d,p.top*d];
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
 fin=true;recipe=null;canal.port1.close();canal.port2.close();
 for(const c of buffers)release(c);
 paths.clear();canvas.width=canvas.height=0;
}
return { redimensionar, pintar, suspender, destruir, datos:()=>({cuadros,horneados,ready,beat:last.beat,tiempo:last.tiempo,display:last.display}) };
}
// Las teclas de la casetera sobre el estado común: puerta, transporte, contador y volumen.
flipSonoAparatos.registrar({
 id:'casetera',nombre:'CASETERA',lienzo:'sonoCasete',puerta:'door',
 textos:{estante:'CINTAS',soporte:'CINTA',este:'ESTA CINTA',leyendo:'LEYENDO LA CINTA',reproducir:'PULSA REPRODUCIR',intactas:'TUS CINTAS SIGUEN INTACTAS'},
 puertas:['abierta','mano','apoyada','cerrada'],
 teclas:{door:'METER CINTA',counter:'TIEMPO RESTANTE',volume:'VOLUMEN',eject:'EXPULSAR',rew:'REBOBINAR',play:'REPRODUCIR',ff:'AVANZAR',pause:'PAUSA',stop:'ALTO'},
 crear(canvas,m){
  const d=dibujar(canvas,m.colocar,m.pedir),keys=m.teclas;
  let movimiento=false;
  // Mantener avance o retroceso mueve la preselección; soltar la confirma.
  function mantener(g){
   const dir=g.tecla==='ff'?1:-1;
   m.preseleccion(Math.min(m.vista().transporte.duracion,Math.max(0,g.valor+dir*(performance.now()-g.t0)*.032)));
   g.timer=setTimeout(()=>mantener(g),70);
  }
  function limpiar(){keys.door.classList.remove('sonoDestino');movimiento=false}
  return {...d,
   mandos(s){
    keys.door.disabled=!s.item;
    const leyenda=s.puerta==='mano'?'METER CINTA':s.puerta==='apoyada'?'CERRAR TAPA':s.ampliado?'VOLVER A LA BARRA':'ABRIR CINTAS';
    keys.door.setAttribute('aria-label',leyenda);keys.door.title=leyenda;
    for(const k of ['rew','ff','play','pause','stop'])keys[k].disabled=s.puerta!=='cerrada';
    keys.counter.setAttribute('aria-pressed',String(s.resto));
    keys.play.setAttribute('aria-pressed',String(['marcha','espera'].includes(s.transporte.estado)));
    keys.pause.setAttribute('aria-pressed',String(s.transporte.estado==='pausa'));
    return {leyenda};
   },
   foco:paso=>paso===3?keys.play:keys.door,
   pulsar(id){
    const s=m.vista();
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
  };
 },
});
})();
