'use strict';
// Segundo cálculo. No se usan ni el inversor, ni la derivada numérica,
// ni los momentos tabulados, ni el área de ajuste para resolver el ancla.
const assert = require('node:assert/strict');
const P = require('../docs/film.js');
const {V:[start, logV]} = require('../tools/calibra/densitometro.cjs').bandas;
const sum = a => a.reduce((s,x)=>s+x,0);
function root(fn, lo, hi) {
  assert.ok(fn(lo)<0 && fn(hi)>0);
  for(let i=0;i<52;i++) {
    const x = (lo+hi)/2;
    if(fn(x)<0) lo=x; else hi=x;
  }
  return (lo+hi)/2;
}
// Separación de dos puntos uniformes de una abertura de radio R.
// t=2r sen θ, 0≤θ≤π/2. Se integra la covarianza en la distancia real.
function variance(q, area, R=24, N=256) {
  const r=Math.sqrt(area/Math.PI), h=Math.PI/(2*N);
  assert.ok(r<R && q>0 && q<1);
  let v=0;
  for(let k=1;k<N;k++) {
    const u=h*k, t=2*r*Math.sin(u), a=Math.asin(t/(2*R));
    const p=2*t*(Math.PI-2*a-Math.sin(2*a))/(Math.PI*R*R);
    const f=(Math.PI-2*u-Math.sin(2*u))/Math.PI;
    const cov=(1-q)**(2-f)-(1-q)**2;
    v+=(k%2?4:2)*p*cov*2*r*Math.cos(u);
  }
  return v*h/3;
}
function check() {
  const flags={...P.F83}, cold=P.colorGrain();
  try {
    assert.equal(cold,.50,'OCASO400 de fábrica');
    Object.assign(P.F83,{grano:true,curvas:true});
    const o=P.prepare('OCASO400');
    const sample=()=>P.grainReader(o,P.FORMATS[P.F35],2560,'paper',true);
    const factory=sample();
    P.colorGrain(.25);
    assert.notEqual(sample().theta,factory.theta);
    P.colorGrain(.50);
    assert.deepEqual(sample(),factory);

    const f=P.prepare('VIVA50'), {base,dye}=f.curve83;
    const w=P.LAM.map(l=>10**(logV[(l-start)/10]??-Infinity));
    const flux=n=>base.map((d,i)=>w[i]*10**(-d-sum(dye.map((t,c)=>t[i]*(1-n[c])))));
    const clear=sum(flux([1,1,1]));
    function develop(x) {
      const H=f.E.map(row=>x+Math.log10(sum(row)));
      const eff=H.map((v,c)=>v-sum(f.stock.dir[c].map((m,j)=>m*(f.curves[j].D(H[j])-f.curves[j].D(v)))));
      const n=f.curves.map((cv,c)=>(cv.D(eff[c])-cv.dmin)/cv.range);
      const spectrum=flux(n);
      return {eff,n,spectrum,D:Math.log10(clear/sum(spectrum))};
    }
    const x=root(x=>1-develop(x).D,-6,8);
    const {eff,spectrum,D,n}=develop(x);
    const share=(f.stock.sub||P.SUB).share;
    const terms=f.curves.flatMap((cv,c)=>{
      const g=-sum(spectrum.map((v,i)=>v*dye[c][i]))/sum(spectrum);
      const p=cv.p(eff[c]);
      assert.ok(Math.abs(sum(p.map((v,j)=>v*share[j]))-n[c])<1e-7);
      return p.map((v,j)=>({q:1-v,g:g*share[j],rho:f.stock.grain.rho[j]*P.layerSize(f,c)}));
    });
    const rms=(area,N)=>1000*Math.sqrt(sum(terms.map(t=>t.g*t.g*variance(t.q,area/t.rho,24,N))));
    const area=root(a=>rms(a)-9,.25,3), actual=P.grainArea(f), v=rms(actual);
    P.F83.curvas=false;
    const cross=rms(P.grainArea(P.prepare(f.key)));
    console.log('VIVA50 curvas, Ø48 µm, Dv neta',D.toFixed(9),'logH',x.toFixed(9),
      'área',actual,'1000σDv',v.toFixed(8),'área para 9',area.toFixed(9),
      'con área anterior',cross.toFixed(6),'OCASO400 de fábrica',cold.toFixed(2));
    assert.ok(Math.abs(D-1)<1e-10 && Math.abs(v-rms(actual,512))<1e-7);
    assert.ok(Math.abs(v-9)<.001 && Math.abs(actual-area)<1e-5);
    assert.ok(Math.abs(cross-9)>1);
  } finally { Object.assign(P.F83,flags); P.colorGrain(cold); }
}
async function graphics(open) {
  const {render,plates} = require('../tools/calibra/grafica83.cjs');
  const {pair,W,H}=require('../tools/calibra/lamina83.cjs');
  const {platesOfViolet}=require('./film-violeta83.cjs');
  const page=await open(), violet=platesOfViolet(), all=Object.keys(P.F83);
  const base=all.filter(k=>k!=='matiz');
  const differ=(a,b)=>a.reduce((s,x,i)=>s+(x!==b[i]),0);
  for(const stock of ['OCASO400','CINE500T']) {
    for(const names of [[],base]) {
      const a=await render(page,names,{stock},violet,640,480);
      const b=await render(page,[...names,'matiz'],{stock},violet,640,480);
      const d=differ(a,b);
      console.log(stock,names.length,'+ matiz, diferencias',d,'/',a.length);
      assert.equal(d===0,stock==='OCASO400');
    }
  }
  const shoot=names=>render(page,names,{stock:'OCASO400',grain:true,format:3,seed:7.31});
  const factory=await shoot(all);
  assert.ok(factory.equals(await shoot(base)));
  const set=dose=>page.evaluate(x=>B83.physics.colorGrain(x),dose);
  assert.equal(await set(null),.50);
  for(const x of [.25,.75,.50]){
    assert.equal(await set(x),x);
    const b=await shoot(all);
    console.log('OCASO400 de fábrica vs',x,differ(factory,b),'/',b.length);
    assert.equal(factory.equals(b),x===.50);
    if(x===.50 && process.argv.includes('--lamina'))plates('F2-d',pair(factory,b,W,H),2*W,H);
  }
}
if(require.main===module){
  check();
  if(process.argv.includes('--gpu'))require('../tools/calibra/grafica83.cjs').run(graphics);
}
module.exports={check,variance,graphics};
