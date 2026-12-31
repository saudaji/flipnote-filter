'use strict';
const {P,source,row,f16,read,evidencia}=require('./banco83.cjs');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
// Reproducir la CRF sin copiar los píxeles de la pareja al repositorio.
const par=path.join(evidencia,'datos','11-par.json');
if(!fs.existsSync(par))throw Error('Falta la pareja. Ejecutar FILM_CAPTURA83=par node tools/calibra/grafica83.cjs --prueba film-recorrido83.cjs');
const g=JSON.parse(fs.readFileSync(par,'utf8')).lut;
const a=source('captura'),curves=vm.runInNewContext(a.slice(a.indexOf('  const SRGB_LUT'),a.indexOf('  const genericInfo'))+';({sRGB:SRGB_LUT,generica:GENERIC})');
for(const c of [2.2,2.4])curves['p'+c]=Float32Array.from(curves.sRGB,(_,i)=>(i/255)**c);
curves.par=g;
const s=c=>read(c/255);
// Propagación exacta de bandas de interpolación sobre una malla fija.
// Si la muestra izquierda x pertenece a [L,U], cada lectura impone
// x >= (s/q - t*y)/(1-t) y x <= (s*q - t*y)/(1-t), con x <= y.
// Eliminar x intersecando cada límite inferior con cada superior.
function constraints(src,width){
 const groups=[];
 for(let c=5;c<=250;c++){
   const p=width/256*(255*Math.sqrt(f16(src[c]))+.5)-.5,j=Math.floor(p),t=p-j;
   if(!groups.length||groups.at(-1).j!==j)groups.push({j,points:[]});
   groups.at(-1).points.push([s(c)/(1-t),-t/(1-t)]);
 }
 return groups;
}
function feasible(groups,ev){
 let index=0,L=0,U=0;
 const q=2**ev;
 for(const {j,points} of groups){
   if(j>index)U=1;
   const lo=[[L,0]],hi=[[U,0],[0,1]];
   for(const [v,t] of points){lo.push([v/q,t]);hi.push([v*q,t])}
   let left=L,right=1;
   for(const [a,b] of lo)for(const [c,d] of hi){
     if(b>d)right=Math.min(right,(c-a)/(b-d));
     else if(b<d)left=Math.max(left,(c-a)/(b-d));
     else if(a>c)return false;
   }
   if(left>right)return false;
   L=left;U=right;index=j+1;
 }
 return true;
}
function optimum(src,width){
 let a=0,b=2;
 const cc=constraints(src,width);
 for(let i=0;i<28;i++){
   const mid=(a+b)/2;
   if(feasible(cc,mid))b=mid;else a=mid;
 }
 return [a,b];
}
function limits(){
 for(let r=1;r<=35;r+=2)row(['cota',r,256*r,...optimum(g,256*r)]);
 // No limitar el certificado a múltiplos de 256. Basta bisecar los
 // anchos que aún pueden superar al mejor recorrido hasta el momento.
 let best=Infinity,at=0;
 const fits=[];
 for(let n=256;n<=4096;n++){
   const cc=constraints(g,n);
   if(feasible(cc,.02))fits.push([n,...optimum(g,n)]);
   if(!at||feasible(cc,best)){
     const value=optimum(g,n)[1];
     if(value<best){best=value;at=n}
   }
   if([1024,2048,4096].includes(n))row(['hasta',n,at,best,fits.length]);
 }
 fits.sort((a,b)=>a[2]-b[2]);
 row(['viables',fits.length,...fits.slice(0,4).flat()]);
}

// sRGB de 8 bits leído en la rama física de la textura. Comparar con
// la misma respuesta RGBA16F lineal por tramos a pasos de 1/32 de código.
function rCheck(lut,src){
 const N=lut.length/4,y=Array.from(src,f16),measure=(p,a)=>{
   const k=Math.floor(p),u=p-k;
   return a[k]*(1-u)+a[Math.min(k+1,a.length-1)]*u;
 };
 const r=Array.from({length:N},(_,j)=>f16(lut[4*j]));
 let dif=0,bad=0,peak=0,err=0,at=0,mono=0;
 for(let i=5*32;i<=250*32;i++){
  const c=i/32,x=measure(c,y),v=measure(N/256*(c+.5)-.5,r),d=Math.abs(Math.log2(v/x));
  if(!(i%32)){
    if(v!==x)dif++;
    if(f16(v)!==x)bad++;
    peak=Math.max(peak,d);
  }
  if(d>err){err=d;at=c}
 }
 for(let i=1;i<r.length;i++)if(r[i]<r[i-1])mono++;
 return [dif,bad,peak,err,at,mono];
}
function bound(src,c0,c1,c2){
 const pos=c=>Math.sqrt(f16(src[c]))*255;
 const u=(pos(c1)-pos(c0))/(pos(c2)-pos(c0)),v=(1-u)*s(c0)+u*s(c2);
 row(['mínimo',c0,c1,c2,pos(c0),pos(c1),pos(c2),u,.5*Math.abs(Math.log2(v/s(c1)))]);
}
function trial(src,r,nit=4) {
 const x=Array.from(src,f16),end=r*255,inv=new Float64Array(end+1);
 const goal=Array.from(x,(_,i)=>s(i));
 for(let i=0,j=1;i<=end;i++){
   const p=(i/end)**2;
   while(j<255&&x[j]<p)j++;
   inv[i]=s(j-1+(p-x[j-1])/(x[j]-x[j-1]));
 }
 const coords=x.map(y=>Math.sqrt(y)*end);
 for(let k=0;k<nit;k++)for(let ii=1;ii<255;ii++){
   const i=k%2?255-ii:ii,j=Math.floor(coords[i]),t=coords[i]-j,u=1-t;
   const err=.5*(goal[i]-inv[j]*u-inv[j+1]*t)/(u*u+t*t);
   if(j>0)inv[j]=P.clamp(inv[j]+u*err,inv[j-1],inv[j+1]);
   if(j+1<end)inv[j+1]=P.clamp(inv[j+1]+t*err,inv[j],inv[j+2]);
 }
 const err=coords.map((p,i)=>{
   if(i<5||i>250)return 0;
   const j=Math.floor(p),t=p-j;
   return Math.abs(Math.log2(((1-t)*f16(inv[j])+t*f16(inv[j+1]))/goal[i]));
 });
 const residual=Math.max(...err);
 return {residual,at:err.indexOf(residual),inv};
}
function numerical(){
 bound(g,10,14,16);bound(g,10,16,17);
 for(let r=1;r<=63;r+=2){
   const {residual,at}=trial(g,r),stat=(n)=>trial(g,r,n).residual;
   row(['paso',r,at,stat(0),residual,stat(16),...Object.values(curves).slice(0,-1).map(q=>trial(q,r).residual)]);
 }
}
const assert=require('node:assert/strict');
const {run}=require('./grafica83.cjs');
function oversample(src,r){
 const out=new Float32Array(r*1024),pad=(r-1)/2,{inv}=trial(src,r);
 for(let i=0;i<r*256;i++){
   const p=P.clamp(i-pad,0,255*r),q=p/r,j=Math.min(Math.floor(q),254);
   out[i*4]=src[j]+(q-j)*(src[j+1]-src[j]);
   out[i*4+1]=out[i*4+2]=inv[p];
   out[i*4+3]=1;
 }
 return out;
}
function extract(ref){
 const film=source('film',ref),shutter=source('obturador',ref);
 const code=(s,key)=>{
   const start=s.indexOf('const '+key+' = `'),end=s.indexOf('`;',start);
   assert.ok(start>=0&&end>start,key);
   return s.slice(s.indexOf('`',start)+1,end);
 };
 const from=film.indexOf('vec3 crfOf',film.indexOf('exposeHdr:'));
 assert.ok(from>=0);
 const hdr=film.slice(from,film.indexOf('void main()',from));
 return [hdr,code(film,'TO_FILM'),code(shutter,'CRF_FN').replace('crfOf','accumCrf'),code(shutter,'TO_FILM')].join('\n');
}
// Leer la misma textura que el motor. Canal 0 respuesta de cámara.
// 1 vuelta de horquilla, 2 y 3 de la luz ya almacenada en el acumulador.
function setup(code){
 const {gl,film,set}=B83;
 if(!gl.getExtension('EXT_color_buffer_float'))throw Error('Falta lectura de coma flotante');
 const shader=(type,source)=>{
   const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);
   if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
   return s;
 };
 const v=shader(gl.VERTEX_SHADER,`#version 300 es
 void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);}`);
 const f=shader(gl.FRAGMENT_SHADER,`#version 300 es
 precision highp float; uniform sampler2D uCrf,uSrc,uOld; uniform float uProtected,uRead; out vec4 o;
 ${code}
 void main(){
    vec2 uv=vec2(gl_FragCoord.x/256.,.5);
    vec3 c=texture(uSrc,uv).rgb;
    vec3 lin=crfOf(c);
    if(uRead==0.)o=vec4(accumCrf(c),1.);
    else {
      float prev=texture(uOld,uv).g;
      o=vec4(lin.g,filmLight(lin.g),toFilmOne(prev),prev);
    }
 }`);
 const p=gl.createProgram();gl.attachShader(p,v);gl.attachShader(p,f);gl.linkProgram(p);
 if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
 gl.useProgram(p);
 const uniform=k=>gl.getUniformLocation(p,k);
 const alloc=(type,x,data=null)=>{
   const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);
   for(const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,k,gl.LINEAR);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
   gl.texImage2D(gl.TEXTURE_2D,0,type,x,1,0,gl.RGBA,type===gl.RGBA8?gl.UNSIGNED_BYTE:gl.FLOAT,data);return t;
 };
 const c=alloc(gl.RGBA8,256,Uint8Array.from({length:1024},(_,i)=>i>>2));
 const old=alloc(gl.RGBA16F,256),fb=gl.createFramebuffer();
 gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
 const rb=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,rb);
 gl.renderbufferStorage(gl.RENDERBUFFER,gl.RGBA32F,256,1);
 const bind=(k,unit,t)=>{
   gl.uniform1i(uniform(k),unit);gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,t);
 };
 const draw=()=>{
   if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Destino de la medida');
   gl.viewport(0,0,256,1);gl.drawArrays(gl.TRIANGLES,0,3);
   if(gl.getError())throw Error('Medida GL');
 };
 window.probe83=({names,lut,custom})=>{
   set(names);
   let size;
   const upload=gl.texImage2D;
   gl.texImage2D=function(...args){size=args[3];return upload.apply(this,args)};
   let tex;
   try{
     tex=custom?alloc(gl.RGBA16F,custom.length/4,Float32Array.from(custom)):film.uploadCrf(Float32Array.from(lut));
   }finally{gl.texImage2D=upload}
   bind('uCrf',3,tex);bind('uSrc',1,c);bind('uOld',2,c);
   gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,old,0);
   gl.uniform1f(uniform('uRead'),0);draw();
   gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.RENDERBUFFER,rb);
   bind('uOld',2,old);
   gl.uniform1f(uniform('uRead'),1);
   const read=k=>{
     gl.uniform1f(uniform('uProtected'),k);draw();
     const buf=new Float32Array(1024);gl.readPixels(0,0,256,1,gl.RGBA,gl.FLOAT,buf);
     if(gl.getError())throw Error('Lectura GL');
     return Array.from(buf);
   };
   const ret={size,free:read(0),guard:read(1)};
   if(custom)gl.deleteTexture(tex);
   return ret;
 };
 return film.maxTextura();
}
function measure(src,values){
 const seq=fn=>Array.from({length:246},(_,i)=>fn(i+5));
 const report=read=>{
   const ev=seq(i=>Math.abs(Math.log2(read(i)/s(i)))),peak=Math.max(...ev);
   return [peak,ev.indexOf(peak)+5,ev.filter(e=>e>.02).length];
 };
 const {size,free,guard}=values;
 const r=seq(i=>free[4*i]),prev=seq(i=>free[4*i+3]);
 return [size,...report(i=>free[4*i+1]),...report(i=>free[4*i+2]),...report(i=>guard[4*i+2]),
   r.filter((v,i)=>v!==f16(src[i+5])).length,prev.filter((v,i)=>v!==f16(src[i+5])).length,Math.max(...r.map((v,i)=>Math.abs(Math.log2(v/src[i+5]))))];
}
async function gpu(open,compare=false){
 const ref=process.env.FILM_REF83,page=await open(ref||'actual');
 const max=await page.evaluate(setup,extract(ref));
 const groups=compare?['entrada',3,15,25,31,45,63]:Object.hasOwn(P.F83,'inversa')?['entrada','inversa','todo']:['entrada','todo'];
 row(['familia','llave','N','hdrEV','c','fuera','libreEV','c','fuera','protegidaEV','c','fuera','Rdist','prevDist','maxΔR']);
 const rows=[];
 for(const [label,curve] of Object.entries(curves)){
   const lut=Array.from(curve);
   for(const test of groups){
     const names=test==='todo'?Object.keys(P.F83):['entrada',...test==='inversa'?['inversa']:[]];
     if(typeof test==='number'&&test*256>max)continue;
     const custom=typeof test==='number'?Array.from(oversample(lut,test)):null;
     const value=await page.evaluate(x=>probe83(x),{names,lut,custom});
     const stats=measure(lut,value);row([label,test,...stats]);rows.push({label,test,stats,value});
     if(process.argv.includes('--detalle')&&label==='par')for(let c=1;c<=30;c++){
       row(['muestra',test,c,s(c),f16(lut[c]),...value.free.slice(4*c,4*c+4)]);
     }
   }
 }
 return rows;
}
if(require.main===module){
 if(process.argv.includes('--gpu'))run(open=>gpu(open,process.argv.includes('--sonda')));
 else if(process.argv.includes('--cota'))limits();
 else numerical();
}
module.exports={trial,curves,gpu,oversample,measure,setup,extract,optimum,feasible,constraints,rCheck};
