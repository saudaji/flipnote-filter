'use strict';
const assert=require('node:assert/strict');
const {P,keys,flags,gray,luma,source,encode}=require('../tools/calibra/banco83.cjs');
const {runInThisContext}=require('node:vm');
const {camera,compare}=require('../tools/calibra/color83.cjs');
const {impulse}=require('../tools/calibra/lector83.cjs');
const neg=keys.filter(k=>P.STOCKS[k].kind==='negative');
const first=P.prepare(neg[0]);
assert.deepEqual(P.printTable(first,5).data,P.printTable(first,5,1,0,{escaner:true}).data);
assert.ok(Object.hasOwn(P.F83,'escaner'),'falta la lectura opcional de un negativo');
flags(['escaner']);
assert.notDeepEqual(P.printTable(first,5).data,P.printTable(first,5,1,0,{escaner:true}).data);
for(const key of keys) {
  const f=P.prepare(key);
  if(f.mono||f.reversal) {
    assert.deepEqual(P.printTable(f,5).data,P.printTable(f,5,1,0,{escaner:true}).data);
    continue;
  }
  for(const paper of P.PAPERS) {
    const get=()=>P.printTable(f,5,paper.grade,0,{cine:paper.cine,half:true}).data;
    flags([]); const old=get();
    flags(['escaner']); assert.deepEqual(get(),old,key);
  }
  const scan=P.scanPrint(f);
  assert.ok(scan.density(gray(0)).every(v=>Math.abs(v)<1e-9));
  assert.ok(scan.base.every(v=>v>0&&v<1));
  for(const end of [0,1]) {
    assert.ok(scan.levels(gray(end)).every(v=>Math.abs(v-end)<1e-9));
    assert.ok(Math.abs(255*encode(luma(scan.print(gray(end))))-(end?254:1))<.001);
  }
  const paper=camera(key,[]), digital=camera(key,['escaner'],false,{escaner:true});
  const d=compare(paper.pixel,digital.pixel);
  assert.ok(d.dl<=.5 && (d.c0>.5||d.c1<=.5) && d.de<=3 && d.h.every(t=>t<=3),key);
  assert.ok(d.ramps.every(r=>r.neg===0),key);
  for(const push of [-1,0,1,2]) {
    const film=P.prepare(key,{push});
    const s=P.scanPrint(film);
    const g=s.grayN;
    assert.ok(s.print(g).every(Number.isFinite));
    const darker=P.scanPrint(film,{copy:.5}).print(g);
    assert.ok(luma(darker)<luma(s.print(g)),key+' tiempo de copia');
    for(const n of [gray(0),gray(1),[.9,.2,.05],[0,.6,.9]])assert.ok(s.print(n).every(Number.isFinite));
  }
}
const u=36e3/2560,{h,k,b,a}=P.scanKernel(u);
const mtf=f=>1-4*b*Math.sin(Math.PI*f*h)**2+4*a*Math.sin(Math.PI*f*k)**2;
assert.ok(Math.abs(mtf(.5)-.848)<.002 && mtf(.125)>.99 && mtf(.125)<1.02);
assert.ok(mtf(0)===1);
const m=impulse(true,2560,36);
for(let i=0;i<=32;i++)assert.ok(Math.abs(m.transfer(i/64)-mtf(i/64))<1e-9);
assert.ok(Math.max(...m.step)>1.01 && Math.max(...m.step)<1.02);
if(process.argv.includes('--worker')) {
  let result;
  const self={postMessage:msg=>{result=msg}};
  runInThisContext('(function(self,globalThis,module){'+source('film')+'\n})')(self,self,undefined);
  const key='RETRATO400', film=P.prepare(key);
  const profile=film.stock===P.STOCKS[key]?'fabrica':'v138';
  for(const index of [P.SCAN,1]) {
    const id=[key,0,index,0,0,profile,2,3,4,0].join(':');
    const t=P.printTable(film,32,1,0,{escaner:index===P.SCAN,half:true,cyan:2,magenta:3,yellow:4});
    self.onmessage({data:id});
    assert.equal(result.id,id);
    assert.ok(Buffer.from(result.data.buffer).equals(Buffer.from(t.data.buffer)));
  }
}
flags([]);
console.log('OK 11 negativos, 4 copias originales, soporte y curva de niveles, inversión y contraste de borde.');
