'use strict';
// Pequeña señal, entrada neutra en el gris y fundamental horizontal.
// Unidades: σ en puntos de la textura indicada, f en ciclos por píxel de fuente.
const {P,keys,row,flags,luma,source}=require('./banco83.cjs');
const {main}=require('./retorno83.cjs');
const {camera}=require('./color83.cjs');
const {kernel}=require('./rayos83.cjs');
const ac=require('node:vm').runInNewContext(source('film-acutancia')+';flipFilmAcutancia');
const pi=Math.PI,sq=x=>x*x;
const cos=(f,r)=>Math.cos(2*pi*r*f);
const continuous=(sigma,f)=>Math.exp(-2*sq(pi*sigma*f));
function discrete(sigma,f) {
  let y=1,v=1;
  for(let i=1;i<=7;i++) {
    const q=2*Math.exp(-.5*sq(i/sigma));
    y+=q*cos(f,i);v+=q;
  }
  return y/v;
}
const offset=(f,r)=>{
  const i=Math.floor(r);
  return cos(f,i)*(i+1-r)+cos(f,i+1)*(r-i);
};
const box=(m,f)=>m===1||!f?1:Math.sin(pi*m*f)/(m*Math.sin(pi*f));
const up=(m,f)=>m===1?1:sq(box(m,f))*cos(f,.5);
function layerRadius(f,fmt,c) {
  const s=f.stock.scatter||P.SCATTER[f.stock.kind];
  return f.stock.sigmaCapas?.[c]??(f.mono?s:s*(fmt.small?P.SCATTER_LAYER:P.SCATTER_BIG)[c]);
}
function transfer(d,f) {
  const {m,sigma,mix}=d;
  return (1-mix)+mix*box(m,f)*up(m,f)*discrete(sigma,m*f)*(d.pre?sq(cos(f,.5)):1);
}
function current(f,u) {
  const d=f.stock.dirRadius/u,r=(f.stock.edgeRadius||P.BATH[f.stock.kind]||95)/u;
  const m=2<<P.clamp(Math.round(Math.log2(Math.max(1,r/4.8))),0,6);
  return [{m:2,sigma:Math.max(.35,d/2),mix:1,r:d},{m,sigma:Math.max(.35,r/m),mix:1,r}];
}
function sigmaEff(d) {
  const f=1e-5;
  return Math.sqrt(Math.max(0,(1-transfer(d,f))/(2*sq(pi*f))));
}
function haloMTF(plan,f) {
  if(!f)return [1,1,1];
  const h=plan.h,y=[0,0,0];
  for(const {mip:m,x,w} of plan.taps) {
    let z=0;
    // Promedio de fase en la huella del mip, incluido el desplazamiento
    // lateral fraccionario de la muestra en su rejilla.
    for(let i=0;i<m;i+=h) {
      const u=(i+.5*h+x)/m-.5,j=Math.floor(u),t=u-j;
      const a=(j+.5)*m-(i+.5*h);
      z+=(1-t)*cos(f,a)+t*cos(f,a+m);
    }
    const v=z*box(m,f)*h/m;
    for(let c=0;c<3;c++)y[c]+=v*w[c];
  }
  return y.map((v,c)=>1+plan.k[c]*(v*up(h,f)-1));
}
function paper(f,w) {
  const r=.00055*w;
  return .566*r<P.SCATTER_MIN?1:.5*(1+.36+.22*(1+offset(f,r))+.20*offset(f,.7071*r));
}
function scan(f,u) {
  const {h,k,b,a}=P.scanKernel(u);
  return 1-4*b*sq(Math.sin(pi*h*f))+4*a*sq(Math.sin(pi*k*f));
}
function adj(f,u,level,push=0) {
  const r=ac.radiusUm/u;
  return ac.strength(level,push)*(1-(2+2*offset(f,r)+4*offset(f,r/Math.sqrt(2)))/8);
}
function weights(cam) {
  const eps=1e-5,cv=cam.film.curves;
  const n0=cv.map(b=>(b.D(0)-b.dmin)/b.range);
  const Y=(j,t)=>luma(cam.positive(n0.map((x,i)=>i===j?x+t:x)));
  const gamma=cv.map(b=>(b.D(eps)-b.D(-eps))/(2*eps));
  const contrast=gamma.map((g,c)=>g*(Y(c,eps)-Y(c,-eps))/(2*eps*cv[c].range));
  const sum=contrast.reduce((t,v)=>t+v,0);
  return {gamma,J:contrast.map(b=>b/sum)};
}
function system(cam,ix,w,kind='actual',level=0) {
  const film=cam.film,fmt=P.FORMATS[ix],u=fmt.mm*1000/w;
  const {gamma,J}=weights(cam);
  const halo=kernel(fmt,film,w);
  const [d,b]=kind==='nuevo'?P.diffusionOf(film,u):current(film,u);
  const lens=fmt.small||film.mono?0:P.LENS[ix]/u;
  const em=gamma.map((_,c)=>layerRadius(film,fmt,c)/u);
  const sigma=fmt.small?em.map(s=>Math.max(.3,s)):P.spreadOf(film,ix,u);
  const ideal=kind==='continuo';
  function at(f) {
    const G=continuous(lens,f),D=em.map(s=>continuous(s,f));
    const L=sigma?sigma.map(s=>discrete(s,f)):[1,1,1];
    const S=ideal?continuous(d.r,f):transfer(d,f);
    const B=ideal?continuous(b.r,f):transfer(b,f);
    const K=haloMTF(halo,f);
    const J0=K.map((v,c)=>v*L[c]);
    const z=J0.map((x,c)=>{
      let y=x;
      for(let j=0;j<3;j++)y+=gamma[j]*(film.stock.dir[c][j]*(x-S*J0[j])+(film.stock.edge||0)*(S-B)*J0[j]/3);
      return y;
    });
    const a=adj(f,u,level,film.push),Y=v=>v.reduce((t,x,c)=>t+x*J[c],0);
    const before=Y(J0),neg=Y(z),image=neg+a*before;
    const glass=scan(f,u),walk=paper(f,w);
    return {freq:f*1000/u,G,D:D[1],discrete:L[1],halo:K[1],S,B,dir:before>1e-7?neg/before:null,adj:a,
      negative:image,scan:glass,paper:walk,reader:image*glass,positive:image*walk};
  }
  return {d,b,u,at,gamma,J};
}
const names=['entrada','curvas','tablas','hombro','halo','foco'];
function report(full,fix,scanMode,level=0) {
  const stocks=full?main:['RETRATO400'];
  row(['stock','formato','anchura','modo','σDIR_um','σBaño_um','cicloPx','c/mm','objetivoG','emulsionG','conjuntoG','haloG','S','B','DIR','adj','neg','escáner','papel','conEscáner','conPapel']);
  for(const key of stocks) {
    const cam=camera(key,[...names,...(scanMode?['escaner']:[])],false,{escaner:scanMode});
    for(const ix of full?[0,1,2,3,4,5]:[3])for(const w of [1024,2560]) {
      for(const kind of ['actual',...(fix?['nuevo']:[]),'continuo']) {
        const s=system(cam,ix,w,kind,level);
        const rad=d=>kind==='continuo'?d.r*s.u:sigmaEff(d)*s.u;
        for(const f of [0,.01,.025,.05,.1,.15,.2,.25,.35,.45,.5])row([key,ix,w,kind,rad(s.d),rad(s.b),f,...Object.values(s.at(f))]);
      }
    }
  }
  flags([]);
}
if(require.main===module)report(process.argv.includes('--todos'),process.argv.includes('--dir'),process.argv.includes('--escaner'),process.argv.includes('--adyacencia')?10:0);
module.exports={transfer,continuous,current,sigmaEff,haloMTF,layerRadius,adj,paper,scan,discrete,system,names,weights};
