'use strict';
const assert=require('node:assert/strict'),{runInThisContext}=require('node:vm');
const {P,keys,flags,f16,rampas,row,source}=require('../tools/calibra/banco83.cjs');
const {camera,compare}=require('../tools/calibra/color83.cjs');
const {measure}=require('../tools/calibra/rampas83.cjs');
const {dry,save}=require('../tools/calibra/lamina83.cjs');
const slides=keys.filter(k=>P.prepare(k).reversal);
let err=0;
for(let i=0;i<=100000;i++) {
  const n=i/100000;
  err=Math.max(err,Math.abs(P.unpackDensity(f16(P.packDensity(n)))-n));
  if(i%50===0)for(const grid of ['root','dye'])assert.ok(Math.abs(P.densityAxis(P.printAxis(n,grid),grid)-n)<1e-10);
}
assert.ok(err<.001);row(['max |Δn|',err]);

const src=source('film'),self={};
runInThisContext('(function(self,window,globalThis,module){'+src+'\n})')(self,undefined,self,undefined);
const win={};
runInThisContext('(function(window,globalThis,module){'+src.slice(0,src.indexOf('  function program(gl, frag)'))+
  '\n window.out = {FRAG,gridSource};})();\n})')(win,win,undefined);
const {FRAG,gridSource}=win.out;
for(const grid of ['','root','dye'])for(const simple of [true,false])for(const grain of [true,false]) {
  const frag=FRAG.final(simple,true,false,null,true,false,false,grain);
  const shader=gridSource(frag,grid);
  if(!grid)assert.equal(shader,frag);
  else {
    for(const variant of [shader,gridSource(FRAG.first,grid)]) {
      assert.equal(variant.split('vec3 packedCurve(').length,2);
      assert.equal(variant.split('vec3 packedAt(').length,2);
      assert.ok(variant.includes('decodeN(packedCurve(x))'));
    }
    assert.equal(shader.split('texture(uPrint, printAxis(').length,3);
  }
}
for(const key of slides) {
  const reference=[camera(key,['tablas'],false),camera(key,['tablas'],true)];
  const initial=measure(reference[1],rampas[0]);
  assert.ok(Math.abs(initial[1])>.8);
  for(const names of [['tablas','hombro'],['tablas','hombro','entrada','curvas']]) {
    for(const lut of [false,true]) {
      const old=reference[+lut],cam=camera(key,names,lut), gray=measure(cam,rampas[0]), sky=measure(cam,rampas[1]);
      const d=compare(c=>{flags(['tablas']);return old.pixel(c)},c=>{flags(names);return cam.pixel(c)});
      row([key,names.length,lut,d.dl,d.c1,d.de,Math.max(...d.h),gray[1],gray[8],sky[1],gray.at(-1),sky.at(-1)]);
      assert.ok(d.dl<=.5 && (d.c0>.5||d.c1<=.5) && d.de<=3 && Math.max(...d.h)<=3);
      for(const v of [gray,sky]) {
        assert.equal(v[9],0);
        assert.equal(v[10],0);
        assert.ok(Math.abs(v[1])<.18);
        assert.ok(v.at(-1)>=0);
      }
      if(lut) {
        const suffix=cam.film.curve83?'CTH':'TH',profile=P.STOCKS[key]===cam.film.stock?'fabrica':'v138';
        const id=key+':0:1:0:0:'+profile+'@'+suffix;
        let bytes;
        self.postMessage=msg=>{assert.equal(msg.id,id);bytes=msg.data};
        self.onmessage({data:id});
        assert.deepEqual(bytes,cam.table.data);
      }
    }
  }
}
if(process.argv.includes('--otros'))for(const key of keys.filter(k=>!slides.includes(k))) {
  const a=camera(key,['tablas','curvas'],true),b=camera(key,['tablas','curvas','hombro'],true);
  assert.deepEqual(a.table.data,b.table.data,key);
  assert.deepEqual(a.curve,b.curve,key);
}
if(process.argv.includes('--lamina')) {
  const common=['tablas','entrada','curvas'];
  save('F10-b',dry('VIVA50',common),dry('VIVA50',[...common,'hombro']));
}
flags([]);
console.log('OK blanco sin codo ni meseta alta, malla e hilo de tablas.');
