'use strict';
const assert=require('node:assert/strict');
const {P,flags,gray,keys,muestras,piel,median,row}=require('../tools/calibra/banco83.cjs');
const {instrument,roots}=require('../tools/calibra/indice83.cjs');
const {medir}=require('../tools/calibra/mide.cjs');
const pure=roots(x=>2.4/(1+Math.exp(-x)),0);
assert.equal(pure.length,0);
assert.ok(Math.abs(roots(x=>Math.max(0,.6*x),0)[0].ci-.6)<1e-8);
flags([]);
const old=medir('CALIDO200',P.perfilDe('CALIDO200','normal'),['curva.G.ci']);
assert.equal(old['curva.G.ci'].valor,null);
assert.ok(Object.hasOwn(P.F83,'curvas'),'faltan pie y hombro independientes');
flags(['curvas']);
const names=['RETRATO400','CALIDO200','CINE500T','CALLE400','CINE250D','BNCLASICO400','VIVA50'];
for(const key of names) {
  const f=P.prepare(key);
  assert.ok(f.curve83,key);
  const q=instrument(f);
  for(const [c,cv] of f.curves.entries()) {
    let last=0;
    for(let j=-64;j<=80;j++) {
      const x=j/8,n=(cv.D(x)-cv.dmin)/cv.range;
      assert.ok(n>=last-1e-12&&n>=-1e-12&&n<=1+1e-12);
      const m=cv.p(x).reduce((sum,p,k)=>sum+p*(f.stock.sub||P.SUB).share[k],0);
      assert.ok(Math.abs(m-n)<1e-7,key+' cobertura de capa '+c);
      last=n;
    }
  }
  if(!f.reversal)assert.ok(roots(x=>q.at(x)[f.mono?0:1],q.base[f.mono?0:1]).length===1);
  if(key==='BNCLASICO400')assert.ok(Math.abs(q.at(0)[0]-1.048)<=.04);
  if(f.mono)continue;
  flags([]);const former=P.prepare(key);
  flags(['curvas']);
  const map=P.corresponding(f,former);
  function error(c) {
    const rgb=c.map(v=>(v/255)**2.2);
    const a=map(P.develop(f,null,rgb).n),b=P.develop(former,null,rgb).n;
    return Math.max(...a.map((x,i)=>Math.abs(x-b[i])));
  }
  row([key,Math.max(...piel.map(error)),Math.max(...muestras.map(error))]);
  assert.ok(Math.max(...piel.map(error))<.0002);
  const scan=key==='VIVA50'?null:P.negativePrint(f,1);
  if(scan) {
    const hard=P.negativePrint(f,1.2,{cyan:-30,copy:.75});
    for(const n of [gray(0),gray(.5),[.4,.6,.3]]) {
      assert.deepEqual(scan.through(n),hard.through(n));
      assert.deepEqual(scan.through(n),scan.transmission(n));
    }
  }
}
for(const key of keys.filter(k=>!names.includes(k)))assert.equal(P.prepare(key).curve83,undefined);
if(process.argv.includes('--extremos')) {
  for(const key of names)for(const push of [-1,0,1,2]) {
    const f=P.prepare(key,{push}),x=P.curveTable(f);
    for(const a of Object.values(x))if(ArrayBuffer.isView(a))assert.ok(a.every(Number.isFinite));
    for(const c of f.curves) {
      let prev=-Infinity;
      for(let j=0;j<256;j++) {
        const t=P.X0+(P.X1-P.X0)*j/255,n=(c.D(t)-c.dmin)/c.range;
        assert.ok(n>=prev-1e-10);
        if(n>.000001&&n<.999999)assert.ok(Math.abs(c.exposure(n)-t)<1e-6);
        prev=n;
      }
    }
    for(const p of f.reversal?[1]:f.mono?[0,1,2]:[0,1,2,3,P.SCAN]) {
      flags(['curvas','escaner']);
      const opt={half:true,cyan:-50,magenta:32,yellow:50,copy:push<1?-2:2,cine:p===3,escaner:p===P.SCAN};
      const table=P.printTable(f,3,P.PAPERS[p]?.grade||1,0,opt);
      for(const rgb of muestras) {
        const y=P.developCode(f,table,rgb.map(v=>v/255),push);
        assert.ok(y.print.every(Number.isFinite),[key,push,p]);
      }
    }
  }
  const {visual}=require('../tools/calibra/rms83.cjs'),f=P.prepare('VIVA50');
  const value=visual(f)(P.grainArea(f));
  console.log('RMS Ø48, VIVA50 con curvas y grano',value);
  assert.ok(Math.abs(value-9)<1);
}
if(process.argv.includes('--tiempo')) {
  const ms=[[],[]];
  for(let i=-1;i<5;i++)for(const k of i%2?[1,0]:[0,1]) {
    flags(k?['curvas']:[]);
    const f=P.prepare('RETRATO400'), start=performance.now();
    P.curveTable(f);P.printTable(f,32,1,0,{half:true});
    if(i>=0)ms[k].push(performance.now()-start);
  }
  console.log('ms de tablas',ms,'medianas',ms.map(median));
}
flags([]);
console.log('OK control de raíces, monotonía, carga de subcapas y lectura de gris.');
