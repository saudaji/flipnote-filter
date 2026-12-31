'use strict';
// Oráculo separado de la exportación. Misma rejilla y almacenamiento
// que el camino de un punto, sin el redondeo de H de la ruta espacial.
const assert=require('node:assert/strict');
const {P,flags,keys,muestras,row}=require('../tools/calibra/banco83.cjs');
const {camera}=require('../tools/calibra/color83.cjs');
const {reserve,unit}=require('../tools/calibra/lut83.cjs');
const all=Object.keys(P.F83),off=all.filter(k=>k!=='lut');
assert.equal(P.F83.lut,false);
const palette=[[170,187,0],[0,204,204],...muestras,...reserve().slice(0,192)].map(unit);
function verify(stock,options){
  const {film,table,at,proof}=camera(stock,all,true,options);
  const {ev=0,luces}=options;
  const continuous=P.develop(film,table,[.05,.3,.7],ev,luces);
  let peak=0,contrast=0;
  for(const rgb of palette){
    flags(off);
    assert.deepEqual(P.develop(film,table,[.05,.3,.7],ev,luces),continuous);
    const original=P.developCode(film,table,rgb,ev,luces);
    const raw=P.developCode(film,null,rgb,ev,luces);
    flags(all);
    const point=P.developCode(film,table,rgb,ev,luces);
    assert.deepEqual(P.developCode(film,null,rgb,ev,luces),raw);
    assert.deepEqual(point.H,original.H);assert.equal(point.lift,original.lift);
    const x=raw.H.map(v=>Math.log10(v)),D=x.map(at);
    const xe=x.map((v,c)=>v-film.stock.dir[c].reduce((s,m,j)=>s+m*(D[j]-at(v,j))*film.curves[j].range,0));
    const color=proof(raw.H,xe);
    for(let c=0;c<3;c++){
      const cv=film.curves[c],d=cv.dmin+at(xe[c],c)*cv.range;
      peak=Math.max(peak,Math.abs(point.D[c]-d),Math.abs(point.print[c]-color[c]));
      contrast=Math.max(contrast,Math.abs(original.print[c]-color[c]));
    }
  }
  flags([]);
  row([stock,options.ev||0,peak,contrast]);
  assert.ok(peak<1e-8,stock+' error puntual '+peak);
  assert.ok(contrast>1e-4,stock+' sin distinguir la ley y la textura');
}
for(const stock of keys)verify(stock,{});
verify('RETRATO400',{ev:1,push:1,luces:0,cine:true,cyan:15,magenta:-16,yellow:26,copy:1});
verify('CINE500T',{ev:-1,escaner:true});
verify('BNCLASICO400',{ev:-2,filter:3,toner:2});
console.log('OK 17 películas, sala, escáner y virado');
