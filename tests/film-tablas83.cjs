'use strict';
const assert=require('node:assert/strict');
const {runInThisContext}=require('node:vm');
const {P,source,keys,flags,median,row,muestras}=require('../tools/calibra/banco83.cjs');
const build=(key,enabled,opts={},size=32)=>{
  flags(enabled);
  const f=P.prepare(key,opts),c=P.curveTable(f);
  const t=P.printTable(f,size,1,0,{half:true,...opts});
  return {f,c,t};
};
function time(key='RETRATO400') {
  const blocks=[[],['tablas'],['curvas'],['curvas','tablas']];
  const d=blocks.map(()=>[]);
  row(['bloque','base','rápida','curvas','curvasRápida']);
  for(let i=-1;i<7;i++) {
    const ms=[],bytes=[];
    for(const j of (i%2?[3,0,2,1]:[1,2,0,3])) {
      const a=performance.now();
      bytes[j]=build(key,blocks[j]).t.data;
      ms[j]=performance.now()-a;
      if(i>=0)d[j].push(ms[j]);
    }
    assert.deepEqual(bytes[0],bytes[1]);
    assert.deepEqual(bytes[2],bytes[3]);
    row([i,...ms]);
  }
  const m=d.map(median);
  row(['mediana',...m]);
  row(['relativa',...m.map(x=>x/m[0])]);
}
function exact() {
  assert.equal(P.F83.tablas,false);
  const worker={};
  runInThisContext('(function(self,window,globalThis,module){'+source('film')+'\n})')(worker,undefined,worker,undefined);
  let count=0,length=0;
  for(const key of keys) {
    const f=P.prepare(key),neg=f.stock.kind==='negative';
    for(const use of P.hasWedge(key,f.stock)?[false,true]:[false]) {
      const names=use?['curvas']:[];
      for(const paper of neg?[1,3,4]:[1]) {
        const opts={cine:paper===3,escaner:paper===4};
        const enabled=paper===4?[...names,'escaner']:names;
        const a=build(key,enabled,opts),b=build(key,[...enabled,'tablas'],opts);
        assert.deepEqual(a.f.E,b.f.E);
        assert.deepEqual(a.c,b.c);
        assert.deepEqual(a.t.data,b.t.data);
        for(const c of muestras) {
          const n=c.map(x=>x/255);
          flags(enabled);const old=a.t.print(n);
          flags([...enabled,'tablas']);assert.deepEqual(b.t.print(n),old);
        }
        length+=a.t.data.byteLength;
        if(key==='RETRATO400'&&paper===1) {
          const id=key+':0:1:0:0:'+(P.STOCKS[key]===f.stock?'fabrica':'v138')+'@'+(use?'C':'')+'T';
          worker.postMessage=msg=>{assert.equal(msg.id,id);assert.deepEqual(msg.data,b.t.data)};
          worker.onmessage({data:id});
          assert.equal(worker.flipFilmPhysics.F83.tablas,true);
        }
        count++;row([key,use,paper,a.t.data.byteLength,0]);
      }
    }
  }
  row(['identidad',count,length,0]);
}
if(process.argv.includes('--tiempo'))time();
else exact();
flags([]);
