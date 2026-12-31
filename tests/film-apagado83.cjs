'use strict';
// Comparar bytes, no una tolerancia de imagen. Patrones fuera del navegador.
const assert = require('node:assert/strict');
const {createHash}=require('node:crypto');
const {P,base,source,keys,flags,muestras,gray,read} = require('../tools/calibra/banco83.cjs');
const {runInThisContext}=require('node:vm');
function original() {
  const m={exports:{}};
  runInThisContext('(function(module){'+source('film',base)+'\n})')(m);
  return m.exports;
}
const B=original();
function shaders(ref) {
  const src=source('film',ref), end=src.indexOf('  function program(gl, frag)');
  assert.ok(end>0);
  const code=src.slice(0,end)+'\n window.out = {FRAG, PAPER, physics, input: typeof inputSource === "function" ? inputSource : s=>s};})();';
  const win={};
  runInThisContext('(function(window,globalThis,module){'+code+'\n})')(win,win,undefined);
  return win.out;
}
const old=shaders(base), now=shaders(null);
assert.equal(keys.length,17);
assert.deepEqual(Object.keys(B.STOCKS),keys);
assert.ok(Object.values(P.F83).every(v=>v===false));
for(const id of Object.keys(old.FRAG)) if(id!=='final') assert.equal(now.input(now.FRAG[id]),old.FRAG[id],id);
for(let i=0;i<128;i++) {
  const opts=Array.from({length:7},(_,k)=>!!(i&1<<k));
  if(opts[3]) opts[3]={uniforms:'/*adj*/'};
  assert.equal(now.input(now.FRAG.final(...opts)),old.FRAG.final(...opts),'final '+i);
}
for(const polvo of [true,false]) assert.equal(now.PAPER(polvo),old.PAPER(polvo));
console.log('OK GLSL original, 128 combinaciones finales, papel y resto de pasadas');
const full=process.argv.includes('--total');
flags(Object.keys(P.F83));
P.prepare('RETRATO400');
flags([]);
for(const key of keys) {
  const prev=B.prepare(key), next=P.prepare(key);
  const a=B.curveTable(prev), b=P.curveTable(next);
  assert.deepEqual(next.E,prev.E,key);
  assert.deepEqual(b,a,key);
  const size=full?32:3, opts={half:true};
  const old=B.printTable(prev,size,1,0,opts), now=P.printTable(next,size,1,0,opts);
  assert.ok(Buffer.from(old.data.buffer).equals(Buffer.from(now.data.buffer)),key+' tabla');
  const digest=createHash('sha256').update(Buffer.from(now.data.buffer));
  for(const arr of Object.values(b)) if(ArrayBuffer.isView(arr)) digest.update(Buffer.from(arr.buffer));
  for(const color of [...muestras,...Array.from({length:256},(_,i)=>gray(i))]) {
    const rgb=color.map(x=>read(x/255)), ev=(color[0]%5)-2;
    const y=P.develop(next,now,rgb,ev), x=B.develop(prev,old,rgb,ev);
    assert.deepEqual(y,x,key+' '+color);
    digest.update(Buffer.from(new Float64Array([...y.H,...y.D,...y.n,...y.print,y.lift]).buffer));
  }
  console.log(key,size,digest.digest('hex'));
}
