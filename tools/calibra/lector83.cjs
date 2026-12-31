'use strict';
// Contraste del último paso, antes de repartir el escalón de 8 bits.
// No se compara una foto con halo con un negativo sin él. En esta carta
// solo varían la copia y el núcleo de lectura.
const {P,keys,flags,gray,luma,source,encode,f16,row,median}=require('./banco83.cjs');
const {camera}=require('./color83.cjs');
const {scene,pair,dest,jpeg,W,H}=require('./lamina83.cjs');
const walk=Number(source('film').match(/const PAPER_WALK = ([.0-9]+)/)[1]);
const negatives=keys.filter(key=>P.STOCKS[key].kind==='negative');
function cross(get,d) { return get(d,0)+get(-d,0)+get(0,d)+get(0,-d); }
function exposure(scan,side,mm) {
  const {h,k,b,a}=P.scanKernel(mm*1000/side);
  const d=walk*side,q=.7071*d;
  return get=>{
    const t=get(0,0);
    if(scan)return P.clamp(t+b*(cross(get,h)-4*t)-a*(cross(get,k)-4*t),0,1)**2;
    const around=.36*t+.11*cross(get,d)+.05*(get(q,q)+get(-q,q)+get(q,-q)+get(-q,-q));
    return t*around;
  };
}
function impulse(scan,side,mm) {
  const apply=exposure(scan,side,mm), sigma=.0001;
  const at=(x,i)=>Math.max(0,1-Math.abs(x-i));
  const kernel=Array.from({length:33},(_,i)=>(Math.sqrt(apply(x=>.5+sigma*at(x,i-16)))-Math.sqrt(apply(x=>.5-sigma*at(x,i-16))))/(2*sigma));
  const transfer=f=>kernel.reduce((s,v,i)=>s+v*Math.cos(2*Math.PI*f*(i-16)),0);
  let sum=0;
  const step=kernel.map(v=>sum+=v);
  return {kernel,step,transfer};
}
function render(key,scan,mm=36,side=2560,opts={}) {
  const cam=camera(key,scan?['entrada','escaner']:['entrada'],true,{escaner:scan,...opts});
  const pattern=scene(),cache=new Map();
  const c=new Float32Array(pattern.length);
  for(let i=0;i<c.length;i+=3) {
    const id=pattern.readUIntBE(i,3);
    if(!cache.has(id)) cache.set(id,cam.pixel([pattern[i],pattern[i+1],pattern[i+2]]).map(v=>f16(Math.sqrt(Math.max(0,v)))));
    c.set(cache.get(id),i);
  }
  const out=Buffer.alloc(pattern.length);
  const process=exposure(scan,side,mm);
  for(let j=0;j<H;j++)for(let i=0;i<W;i++)for(let k=0;k<3;k++) {
    const get=(s,t)=>{
      const x=P.clamp(i+s,0,W-1), y=P.clamp(j+t,0,H-1), X=Math.floor(x), Y=Math.floor(y);
      const dx=x-X,dy=y-Y,ix=X===W-1?0:3,iy=Y===H-1?0:3*W;
      const p=3*(X+W*Y)+k;
      return (1-dy)*((1-dx)*c[p]+dx*c[p+ix])+dy*((1-dx)*c[p+iy]+dx*c[p+ix+iy]);
    };
    out[3*(i+j*W)+k]=Math.round(255*encode(process(get)));
  }
  flags([]);
  return out;
}
function report() {
  row(['perfil','DbaseR','DbaseG','DbaseB','rangoBase','cero','errorN','códigoBase','códigoTope','positivo0','5','10','20','30','50','80','118','230']);
  for(const key of negatives) {
    const f=P.prepare(key),s=P.scanPrint(f),d=s.base.map(v=>-Math.log10(v));
    const level=n=>255*encode(luma(s.print(n)));
    const err=[0,1].flatMap(k=>s.levels(gray(k)).map(v=>Math.abs(v-k)));
    row([key,...d,Math.max(...d)-Math.min(...d),Math.max(...s.density(gray(0)).map(Math.abs)),Math.max(...err),
      level(gray(0)),level(gray(1)),...[0,5,10,20,30,50,80,118,230].map(c=>level(P.developCode(f,null,gray(c/255)).n))]);
  }
  row(['paso','mm','lado','sobreimpulso','H(0)','H(.05)','H(.125)','H(.25)','H(.375)','H(.5)']);
  for(const {mm} of P.FORMATS.slice(2))for(const scan of [false,true]) {
    const m=impulse(scan,2560,mm);
    row([scan?'escáner':'papel',mm,2560,Math.max(...m.step)-1,...[0,.05,.125,.25,.375,.5].map(m.transfer)]);
  }
}
function time() {
  const f=P.prepare('RETRATO400');
  const blocks=[[],[]];
  flags(['escaner']);
  for(let i=-1;i<5;i++) for(const x of i%2?[1,0]:[0,1]) {
    const t=performance.now();
    P.printTable(f,32,1,0,{half:true,escaner:!!x});
    if(i>=0)blocks[x].push(performance.now()-t);
  }
  flags([]);
  console.log('Construcción CPU de tabla 32³, ms',blocks,blocks.map(median));
}
if(require.main===module) {
  const [key,mm='36',name='lamina']=process.argv.slice(2);
  if(!key)report();
  else if(key==='--tiempo')time();
  else if(key==='--tabla')require('./color83.cjs').survey(['escaner'],true,{escaner:true});
  else if(negatives.includes(key)&&Number(mm)>0&&/^[a-z0-9-]+$/.test(name)) {
    const [a,b]=[false,true].map(x=>render(key,x,Number(mm)));
    jpeg(pair(a,b),2*W,H,dest('F3-a',name+'.jpg'));
  }else throw Error('perfil mm nombre');
}
module.exports={negatives,exposure,impulse,render};
