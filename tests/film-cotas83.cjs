'use strict';
// Replicar extremos sin reutilizar la búsqueda de bases ni el observador matricial.
const {P,keys,evidencia}=require('../tools/calibra/banco83.cjs');
const {names,source,scenes,models,nonlinear,verify,response,H}=require('../tools/calibra/espectro83.cjs');
const {A,L,inner,dot,rgb,sensor}=require('../tools/calibra/metameros83.cjs');
const {hull}=require('../tools/calibra/cotas83.cjs');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const seq=scenes(),blind=scenes(true);
const distance=(x,y)=>Math.max(...Array.from(x,(v,i)=>Math.abs(v-y[i])));
let mixtures=0,excess=0;
for(const k of names){
  assert.equal(seq[k].length,400);
  assert.equal(blind[k].length,100);
  for(const {id}of seq[k])assert.ok(id%5!==0);
  for(const {id}of blind[k])assert.equal(id%5,0);
}
const all=models();
for(const [k,U]of Object.entries(all)){
  const [a,b,lo,hi,g]=verify(U);
  assert.ok(a<1e-8&&b<1e-8);
  if(k==='suave')assert.ok(g<=verify(all.vigente)[4]);
  if(k==='positiva')assert.ok(lo>=0&&hi<=1);
}
for(const k of keys){
  const f=P.prepare(k),C=sensor(f);
  for(const [i,c]of C.entries())for(const kind of names){
    const test=[...seq[kind],...blind[kind]];
    const end=hull(test,c,f.E[i]);
    const [p,q,t]=end.witness;
    const a=test.find(x=>x.id===p),b=test.find(x=>x.id===q);
    function check(r){
      const x=dot(c,r),y=inner(f.E[i],rgb(r));
      const err=Math.abs(Math.log2(H(y)/H(x)));
      assert.ok(Math.abs(x-y)<=end.delta+1e-10&&err<=end.ev+1e-7);
      mixtures++;
      return err;
    }
    const evalAt=t=>check(a.r.map((x,i)=>x+t*(b.r[i]-x)));
    excess=Math.max(excess,Math.abs(evalAt(t)-end.ev));
    for(let j=0;j<=16;j++)evalAt(j/16);
  }
}
assert.ok(excess<1e-7);
console.log('Mezclas',mixtures,'error máximo del testigo en EV',excess);
const set=JSON.parse(fs.readFileSync(path.join(evidencia,'datos','F5b-testigos.json')));
assert.equal(set.length,90);
let error=0,gap=0;
for(const {stock,step,i,kind,b,a,z}of set){
  const c=sensor(P.prepare(stock))[i],stimulus=source(kind,0);
  assert.ok(distance(rgb(stimulus),b)<1e-12);
  for(const [r,sign]of [[a,-1],[z,1]]){
    assert.ok(!r.outside);
    assert.ok(r.r.every(v=>v>=0&&v<=1));
    error=Math.max(error,distance(rgb(r.r),b));
    assert.ok(Math.abs(dot(c,r.r)-r.H)<1e-12);
    let v=inner(r.y,b);
    for(let j=0;j<L.length;j+=step){
      let q=0;
      for(let h=0;h<L.length;h++)q+=Math.max(0,1-Math.abs(h-j)/step)*(sign*c[h]-inner(A[h],r.y));
      v+=Math.max(0,q);
    }
    for(let j=1;j<L.length-1;j++)if(j%step)assert.ok(Math.abs(r.r[j-1]+r.r[j+1]-2*r.r[j])<1e-12);
    gap=Math.max(gap,Math.abs(v-sign*r.H));
  }
  const mid=Math.sqrt(H(a.H)*H(z.H));
  assert.ok(Math.abs(Math.log2(mid/H(a.H))-Math.log2(H(z.H)/mid))<1e-12);
}
assert.ok(error<1e-7&&gap<1e-7);
console.log('Extremos',2*set.length,'residuo RGB',error,'brecha',gap);
let nonlin=0;
const {bases,exterior}=nonlinear(),f=P.prepare('CINE500T'),C=sensor(f);
for(const member of [bases,exterior]){
  const {apply}=response(C,member);
  for(const v of Object.values(blind).flat())for(const x of [v.ideal,v.byte]){
    const weights=member.negative(x);
    const r=P.upsample(x).map((y,i)=>y+weights.reduce((s,z,j)=>s+z*member.N[j][i],0));
    const G=apply(x);
    nonlin=Math.max(nonlin,distance(rgb(r),x),distance(C.map(c=>dot(c,r)),G.map(c=>inner(c,x))));
  }
}
assert.ok(nonlin<1e-9);
console.log('Correcciones sin señal en el observador, error máximo',nonlin);
