'use strict';
// Apertura en pasos de la foto máxima. La transformada de la autocorrelación
// es la potencia transmitida. Integrar el solape angular en el cuadrado de Nyquist.
const {P,keys,flags,row,read,encode,lab,gray,luma}=require('./banco83.cjs');
const {paper,spread}=require('./huella83.cjs');
const {camera}=require('./color83.cjs');
const {all}=require('./cartas83.cjs');
const full=2560,finder=1024;
const linY=v=>.2126729*v[0]+.7151522*v[1]+.072175*v[2];
const fy=y=>y>216/24389?Math.cbrt(y):841*y/108+4/29;
const inv=y=>y>6/29?y*y*y:(y-4/29)*108/841;
function scan(u){
  const {h,k,b,a}=P.scanKernel(u),A=Array.from({length:2*k+1},()=>Array(2*k+1).fill(0));
  A[k][k]=1-4*b+4*a;
  for(const sign of [-1,1]){
    A[k+h*sign][k]=A[k][k+h*sign]=b;
    A[k+k*sign][k]=A[k][k+k*sign]=-a;
  }
  return A;
}
function convolve(a,b) {
  const c=Array.from({length:a.length+b.length-1},()=>Array(a.length+b.length-1).fill(0));
  a.forEach((r,j)=>r.forEach((s,i)=>{
    if(s)b.forEach((d,y)=>d.forEach((v,x)=>{c[y+j][x+i]+=s*v}));
  }));
  return c;
}
const outer=(a,b=a)=>a.map(x=>b.map(y=>x*y));
function dot(a,b,x=0,y=0) {
  let total=0;
  a.forEach((r,j)=>r.forEach((s,i)=>total+=s*(b[j-y]?.[i-x]||0)));
  return total;
}
function phases(A){
  const H=[[.25,.75],[.75,.25]];
  let v=0,cov=0,third=0;
  for(const r of H){
    const [p,q]=H.map(s=>convolve(A,outer(r,s)));
    v+=(dot(p,p)+dot(q,q))/4;
    cov+=(dot(p,q,3,0)+dot(q,p,2,0))/4;
    third+=(p.flat().reduce((s,v)=>s+v**3,0)+q.flat().reduce((s,v)=>s+v**3,0))/4;
  }
  return {sd:Math.sqrt(v),rho:cov/v,skew:third/(v*Math.sqrt(v))};
}
function overlap(A,d,samples=48) {
  const sinc=x=>Math.abs(x)<1e-9?1:Math.sin(Math.PI*x)/(Math.PI*x);
  const v=dot(A,A);
  let sum=0;
  for(let j=1-A.length;j<A.length;j++)for(let i=1-A.length;i<A.length;i++){
    const c=dot(A,A,i,j);
    for(let k=0;k<samples;k++) {
      const t=2*Math.PI*(k+.5)/samples;
      sum+=c*sinc(i-d*Math.cos(t))*sinc(j-d*Math.sin(t));
    }
  }
  return sum/(v*samples);
}
function spectrumOverlap(A,d,steps=64,angles=12) {
  const tau=2*Math.PI;
  let total=0,mixed=0;
  for(let j=0;j<steps;j++)for(let i=0;i<steps;i++){
    const x=tau*((i+.5)/steps-.5),y=tau*((j+.5)/steps-.5);
    let a=0,b=0;
    A.forEach((r,k)=>r.forEach((w,l)=>{a+=w*Math.cos(l*x+k*y);b-=w*Math.sin(l*x+k*y)}));
    const p=a*a+b*b;
    total+=p;
    for(let m=0;m<angles;m++){
      const t=m*tau/angles;
      mixed+=p*Math.cos(d*(x*Math.cos(t)+y*Math.sin(t)))/angles;
    }
  }
  return mixed/total;
}
const fir=t=>outer([1/Math.hypot(1,t),t/Math.hypot(1,t)]);
const target=(p,r,w)=>{
  const x=((full/w)**2-1)/((full/finder)**2-1);
  return 1/Math.sqrt((1-x)/p.sd**2+x/r.sd**2);
};
function terms(f,fmt,type,dose=1){
  const u=fmt.mm*1e3/full,off=P.develop(f,null,gray(.18)),a=off.H.map((v,i)=>P.coverage(f,i,Math.log10(v),u));
  const t=a.reduce((v,c)=>v+c.neighbor,0)/3,d=dose/Math.sqrt(12);
  const K=type==='escaner'?scan(u):type==='papel'?paper():[[1]];
  const A=convolve(K,fir(t)),v=dot(A,A);
  const ph={sd:Math.sqrt(v),rho:dot(A,A,1,0)/v,skew:A.flat().reduce((s,v)=>s+v**3,0)/v**1.5};
  const red=phases(A);
  const r=overlap(A,d),theta=Math.sqrt(3*(1-r)/(1+2*r));
  return {u,t,d,K,A,ph,red,r,theta};
}
function response(cam,u,c=[118,118,118]) {
  const f=cam.film,a=P.developCode(f,null,c.map(x=>x/255));
  const n=a.n,sd=n.map((_,i)=>P.coverage(f,i,Math.log10(a.H[i]),u).sd);
  const dl=q=>fy(linY(cam.positive(n.map((v,i)=>P.clamp(v+q*sd[i],0,1)),true)));
  const mid=dl(0),sigma=(dl(1)-dl(-1))/2;
  const code=x=>255*encode(inv(x)),D=(code(mid+.0001)-code(mid-.0001))/.0002;
  return {D,sigma,mid,sd};
}
const labRatio=Math.hypot(...[.4124564,.3575761,.1804375].map((v,i)=>500/116*(v/.95047-[.2126729,.7151522,.072175][i])),
  ...[.0193339,.119192,.9503041].map((v,i)=>200/116*(v/1.08883-[.2126729,.7151522,.072175][i])));
function main(){
  const args=process.argv.slice(2),systems=args.includes('--sistemas');
  row(['perfil','llaves','mm','tipo','u₀','t','d','ρcolor','θ','σC/σL','Φfoto','Φvisor','ρfoto','ρvisor','escalaFoto','escalaVisor',
    'σnR','σnG','σnB','σLf','σLv','σYf','σYv','σY1920','σY1280','difFTC','difρ']);
  for(const k of (systems?keys.filter(k=>P.STOCKS[k].kind!=='mono'):['RETRATO400','OCASO400','VIVA50']))for(const names of [['grano'],all]) {
    const cam=camera(k,names,true),f=cam.film;
    for(const fmt of P.FORMATS.slice(2))for(const type of (f.reversal?['pantalla']:systems?['papel','escaner','pantalla']:['papel'])) {
      const {u,t,d,K,A,ph,red,r,theta}=terms(f,fmt,type,k==='OCASO400'?.5:1);
      const {D,sigma:s,sd}=response(cam,u);
      const xy=spread([[.25,.75],[.75,.25]],K,t/(1+t*t));
      row([k,names.length,fmt.mm,type,u,t,d,r,theta,labRatio*theta,ph.sd,red.sd,ph.rho,red.rho,ph.skew,red.skew,...sd,
        ...[116*ph.sd,116*red.sd,D*ph.sd,D*red.sd,D*target(ph,red,1920),D*target(ph,red,1280)].map(z=>z*s),xy-red.sd,
        systems&&fmt.mm!==36?null:spectrumOverlap(A,d)-r]);
    }
  }
  flags([]);
}
if(require.main===module)main();
module.exports={scan,convolve,dot,outer,phases,overlap,spectrumOverlap,fir,target,terms,response,labRatio,fy,inv};
