'use strict';
const assert=require('node:assert/strict');
const {P,keys}=require('../tools/calibra/banco83.cjs');
const {geometry,exact}=require('../tools/calibra/geometria83.cjs');
const {corr,moments}=require('../tools/calibra/estadistica83.cjs');
const {random,poisson,atN}=require('../tools/calibra/booleano83.cjs');
const {load,stress,parameters,field,summary,areaReport,through}=require('../tools/calibra/grano83.cjs');
const {visual}=require('../tools/calibra/rms83.cjs');
const f=P.prepare('RETRATO400');
const grid=geometry(3.5);
const ref=exact(grid.coef(.5),1/16);
const mc=moments(poisson(128,16,1,.5,83).out);
assert.ok(Math.abs(mc.mean-.5)<.001 && Math.abs(mc.sd/ref.sd-1)<.08);
assert.ok(Math.abs(mc.skew-ref.skew)<.15 && Math.sign(mc.skew)===Math.sign(ref.skew));
assert.ok(Math.sqrt(.5*(1-.5*.5))/16>ref.sd*1.08);
for(const q of [.05,.2,.5,.8,.95]) {
  const s=u=>u*Math.sqrt(P.discMoments(q,1/u).variance);
  assert.ok(Math.abs(s(64)/s(32)-1)<.03);
}
const stat=summary(stress());
console.log('Cuadratura de 13 películas de color × 3 capas × 9 densidades × 8 aperturas',stat);
assert.ok(stat.n===2808 && stat.sign===0 && Math.abs(stat.maxSD)<=.08 && Math.abs(stat.maxSkew)<=.15);
const rgb=[0,1,2].map(c=>field(256,83,c,.5,parameters(f,c,atN(f,.5,c),9.375)));
const rho=rgb.map((v,i)=>corr(v,rgb[(i+1)%3]));
console.log('Correlaciones RG, GB, BR',rho);
assert.ok(rho.every(v=>Math.abs(v)<.015));
const slide=P.prepare('VIVA50');
assert.ok(Math.abs(visual(slide)(P.grainArea(slide))-9)<=1);
for(const key of keys)for(const push of [-1,0,2]) {
  const t=P.coverageTable(P.prepare(key,{push}),9.375);
  assert.equal(t.length,3*4*1024);
  assert.ok(t.every(Number.isFinite),key+' '+push);
}
if(process.argv.includes('--mc')) {
  const data=load('F2-MC.json'),ext=[...load('F2-extra.json'),...load('F2-signo.json')];
  const r=areaReport(data,ext);
  const all=summary(r);
  console.log('Todas las muestras, también los signos de poca potencia',all);
  assert.ok(Math.abs(all.maxSD)<=.08 && Math.abs(all.maxSkew)<=.15 && all.maxDB<=1.5);
  for(const v of r.filter(v=>!v.sign)) {
    const more=ext.find(t=>t.key===v.key && t.q===v.q && t.scale===v.scale && t.count>4);
    assert.ok(more);
    assert.ok(through(more,more.n,more.u,more.scale,P.prepare(v.key)).sign);
  }
  for(const v of r.filter(v=>v.key==='disco'))assert.ok(v.sign);
}
