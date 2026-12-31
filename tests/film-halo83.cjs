'use strict';
const assert=require('node:assert/strict');
const {P,flags,row,keys,median}=require('../tools/calibra/banco83.cjs');
const {main}=require('../tools/calibra/retorno83.cjs');
const {kernel,check}=require('../tools/calibra/rayos83.cjs');
const {report}=require('../tools/calibra/focos83.cjs');
const {plan,reflect,render}=require('../tools/calibra/plano83.cjs');
const {scene,W,H,pair,dest,jpeg}=require('../tools/calibra/lamina83.cjs');

function time() {
  const costs=[],cached=[],frames=[];
  for(const key of main)for(const fmt of P.FORMATS) {
    const f=P.prepare(key),t=performance.now();P.haloOf(f,fmt,1024,768);
    const b=performance.now();P.haloOf(f,fmt,2560,1920);
    const c=performance.now();
    for(let i=0;i<1000;i++)P.haloOf(f,fmt,2560,1920);
    costs.push(b-t);frames.push(c-b);cached.push((performance.now()-c)/1000);
  }
  row(['ms: primer cálculo, mediana, máximo, otro tamaño, caché',costs[0],median(costs),Math.max(...costs),median(frames),median(cached)]);
}
function edges() {
  // RGB son tres impulsos, en esquina, canto e interior. Las dimensiones
  // exactas evitan confundir filtrado de mip impar con la cuadratura.
  const f=P.prepare('CINE500T');
  for(const ix of [0,3,5]) {
    const w=256,h=256,p=plan(w,h),t=kernel(P.FORMATS[ix],f,w,h);
    p.a[0]=1;p.a[3*w*119+1]=1;p.a[3*(129*w+100)+2]=1;
    const energy=(im,c)=>im.a.reduce((s,x,j)=>s+(j%3===c?x:0),0)*t.h**2;
    const mirror=reflect(p,t),clamp=reflect(p,t,true,true);
    const e=[0,1,2].map(c=>energy(mirror,c));
    row(['impulso',ix,...e,...[0,1,2].map(c=>energy(clamp,c))]);
    assert.ok(e.every(v=>Math.abs(v-1)<.005));
    p.a.fill(.5);delete p.next;
    assert.ok(reflect(p,t).a.every(v=>v===.5));
  }
}
function slides() {
  const source=scene(),frames=[],common=['tablas','entrada','curvas'];
  for(const key of main) {
    const a=render(source,W,H,key,common),b=render(source,W,H,key,[...common,'halo']);
    const night=frame=>Buffer.concat(Array.from({length:H/3},(_,j)=>frame.subarray((H/3+j)*W*3,((H/3+j)*W+W/2)*3)));
    frames.push(pair(night(a),night(b),W/2,H/3));
    if(key==='CINE500T')jpeg(pair(a,b),W*2,H,dest('F6-a'));
  }
  jpeg(Buffer.concat(frames),W,main.length*H/3,dest('F6-a','seis.jpg'));
}
flags(['halo','tablas']);
if(process.argv.includes('--tiempo'))time();
const {tauErr,weightErr,energyErr,radErr}=check();
row(['máximos',tauErr,weightErr,energyErr,radErr]);
assert.ok(tauErr<.0005&&weightErr<.0015&&energyErr<1e-6);
for(const fmt of P.FORMATS) {
  const u=Math.sqrt(1-1/fmt.base.n**2);
  assert.ok(Math.abs(P.fresnel(fmt.base.n,1)-((fmt.base.n-1)/(fmt.base.n+1))**2)<1e-12);
  assert.equal(P.fresnel(fmt.base.n,u*.9999),1);
  assert.ok(P.fresnel(fmt.base.n,u*1.0001)<1);
  for(const key of keys) {
    const f=P.prepare(key);
    if(f.mono)continue;
    const k=kernel(fmt,f,1024);
    assert.ok(k.taps.every(t=>t.w.every(v=>Number.isFinite(v)&&v>=0)));
    for(let j=0;j<3;j++)assert.ok(Math.abs(k.taps.reduce((s,t)=>s+t.w[j],0)-1)<1e-6);
  }
}
if(process.argv.includes('--bordes'))edges();
const [a,b]=report(kernel,['CINE500T','RETRATO400']);
assert.ok(a.p[1]-a.p[0]>.25&&a.p[1]>a.p[2]);
assert.ok(a.p[1]-a.p[0]>b.p[1]-b.p[0]+.15);
assert.ok(a.near[0]>.045&&a.near[0]>a.near[1]*1.6&&a.near[0]>a.near[2]*2.5);
assert.ok(a.far[0]<.03&&b.near[0]<a.near[0]*.5&&a.center.every(v=>v>.85));
if(process.argv.includes('--lamina'))slides();
flags([]);
console.log('OK Fresnel, integral y testigos de luz en Node.');
