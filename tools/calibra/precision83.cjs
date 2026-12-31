'use strict';
// Presupuesto de cada redondeo conservando el cubo RGBA16F.
const {P,keys,flags,row,rampas,f16}=require('./banco83.cjs');
const {camera}=require('./color83.cjs');
const {measure}=require('./rampas83.cjs');
function probe(cam,mode,h,first) {
  const f=cam.film,d=P.curveTable(f).density,dir=f.stock.dir,range=f.curves.map(c=>c.range);
  const full=x=>x, rd=h?Math.fround:f16, re=first?Math.fround:f16;
  const inv=mode==='cociente'?x=>1.001*x/(1+x):full;
  const t=mode==='cociente'?d.map(v=>f16(v/(1.001-v))):mode==='32'?d:d.map(f16);
  const lookup=(x,c)=>{
    const q=P.clamp((x-P.X0)/(P.X1-P.X0),0,1)*(P.XN-1), i=Math.min(P.XN-2,Math.floor(q)), j=4*i+c;
    return inv(t[j]+(t[j+4]-t[j])*(q-i));
  };
  return {...cam,pixel(code) {
    const a=P.developCode(f,null,code.map(c=>c/255));
    const x=a.H.map(v=>Math.log10(Math.max(1e-6,rd(v))));
    const n=x.map((v,c)=>re(lookup(v,c)));
    const y=x.map((v,c)=>v-dir[c].reduce((s,b,j)=>s+b*(n[j]-lookup(v,j))*range[j],0));
    return cam.positive(y.map(lookup));
  }};
}
if(require.main===module) {
  row(['película','cuña','curvas','formato','H32','primera32','cΔ','Δ²Y','C181+','Δmin']);
  const stocks=process.argv.includes('--todos')?keys:['VIVA50','REPORTAJE64','OCASO400'];
  for(const key of stocks)for(const curves of P.hasWedge(key,P.perfilDe(key))?[false,true]:[false]) {
    const cam=camera(key,['tablas','entrada',...(curves?['curvas']:[]),...(process.argv.includes('--sin')?[]:['hombro'])],true);
    for(const [k,ramp] of rampas.entries())for(const mode of ['16','32','cociente'])for(const [h,first] of [[0,0],[1,0],[1,1]]) {
      const a=measure(probe(cam,mode,h,first),ramp);
      row([key,k?'cielo':'gris',+curves,mode,h,first,a[0],a[1],a[8],a.at(-1)]);
    }
  }
  flags([]);
}
module.exports={probe};
