'use strict';
const {P,flags,row,encode,rampas}=require('./banco83.cjs');
const {camera,compare,printer}=require('./color83.cjs');
const {probe}=require('./precision83.cjs');
const {measure}=require('./rampas83.cjs');

function test(key) {
  const grid=[0,1,1.5,1.8];
  const base=camera(key,['tablas'],true);
  const ref=camera(key,['tablas','hombro','entrada'],true);
  function experiment(a) {
    const norm=1+.03*Math.expm1(-1/.03);
    function coord(n) {
      if(!a)return 1-Math.sqrt(1-n);
      const x=1-n,q=(x+.03*Math.expm1(-x/.03))/norm;
      return 1-q*(a+(1-a)*q);
    }
    function inverse(y) {
      if(y===0||y===1)return y;
      let u=0,v=1;
      for(let i=0;i<46;i++){const t=(u+v)/2;if(coord(t)<y)u=t;else v=t}
      return (u+v)/2;
    }
    const out=new Uint16Array(4*32**3),axis=Array.from({length:32},(_,i)=>inverse(i/31));
    let p=0;
    for(const b of axis)for(const g of axis)for(const r of axis) {
      const c=ref.table.print([r,g,b]);
      for(const x of c)out[p++]=P.toHalf(encode(x));
      out[p++]=P.toHalf(1);
    }
    const lut=printer({size:32,half:true,data:out});
    const cam=camera(key,['tablas','hombro','entrada'],true,{}, {...ref,print:n=>lut(n.map(coord))});
    for(const mode of ['16','32','cociente']) {
      const sim=probe(cam,mode,0,0);
      const r=compare(c=>{flags(['tablas']);return base.pixel(c)},c=>{flags(['tablas','hombro','entrada']);return sim.pixel(c)});
      const high=rampas.map(r=>measure(sim,r));
      row([key,a,mode,high[0][1],high[1][1],high[0][8],r.dl,r.c1,r.de,Math.max(...r.h),r.max,...r.ramps.map(v=>v.min)]);
    }
  }
  grid.forEach(experiment);
}
row(['stock','factor','curva','salto','saltoAzul','Cmax','ΔL','C118','mediana','giro','Δmax','min','minAzul']);
for(const key of ['VIVA50','REPORTAJE64'])test(key);
flags([]);
