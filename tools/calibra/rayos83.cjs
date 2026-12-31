'use strict';
const {P,flags,row}=require('./banco83.cjs');
const {main,reference,fractions}=require('./retorno83.cjs');
const {curves,polar,benchmark}=require('./cuadratura83.cjs');
const {choices}=require('./anillos83.cjs');
const {report}=require('./focos83.cjs');
function kernel(fmt,f,w,height=Math.floor(w*.75)) {
  const p=P.haloOf(f,fmt,w,height),taps=[];
  for(const [g,[,count]] of P.RINGS.entries())for(let j=0;j<count;j++){
    const i=3*taps.length;
    taps.push({x:p.coord[i]*w,y:p.coord[i+1]*height,mip:2**p.coord[i+2],w:Array.from(p.weights.slice(3*g,3*g+3))});
  }
  return {R:p.R,h:2**p.level,k:p.k,taps};
}
function check() {
  const grid=new Map();
  let tauErr=0,weightErr=0,energyErr=0,radErr=0;
  for(const key of main)for(const fmt of P.FORMATS) {
    const f=P.prepare(key),p=P.haloBase(f,fmt),k=fractions(f,fmt);
    const proto=polar(fmt,f,1024,3,choices[6]),sim=kernel(fmt,f,1024);
    let err=0,errTau=0,vErr=0;
    for(let c=0;c<3;c++) {
      const id=fmt.base.n+':'+k[c];
      if(!grid.has(id))grid.set(id,reference(fmt,k[c]));
      const a=grid.get(id);
      errTau=Math.max(errTau,Math.abs(p.tau[c]-a.tau));
      energyErr=Math.max(energyErr,Math.abs(sim.taps.reduce((s,t)=>s+t.w[c],0)-1));
      for(let g=0,j=0;g<P.RINGS.length;j+=P.RINGS[g++][1]){
        const d=Math.abs(proto.taps[j].w[c]-sim.taps[j].w[c])*P.RINGS[g][1];
        err=Math.max(err,d);
        vErr=Math.max(vErr,Math.abs(Math.hypot(sim.taps[j].x,sim.taps[j].y)-Math.hypot(proto.taps[j].x,proto.taps[j].y))/sim.R);
      }
    }
    tauErr=Math.max(errTau,tauErr);weightErr=Math.max(weightErr,err);radErr=Math.max(vErr,radErr);
    row([key,fmt.mm,errTau,err,vErr]);
  }
  return {tauErr,weightErr,energyErr,radErr};
}
if(require.main===module) {
  flags(['halo','tablas']);
  if(process.argv.includes('--perfil'))benchmark(kernel,process.argv.includes('--todos'));
  else if(process.argv.includes('--focos'))report(kernel);
  else console.log(check());
  flags([]);
}
module.exports={kernel,check};
