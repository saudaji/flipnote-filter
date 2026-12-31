'use strict';
// Verde en el pie de la copia de cine chico. Además de la carta 6h,
// reabrir en caliente y verificar que los modos de H y n no cambian.
const assert=require('node:assert/strict');
const {row}=require('../tools/calibra/banco83.cjs');
const {run,render,plates}=require('../tools/calibra/grafica83.cjs');
const {kit,evaluate}=require('../tools/calibra/cruce83.cjs');
const {all,code45,patch}=require('../tools/calibra/sombra83.cjs');
const {scene,pair,W,H}=require('../tools/calibra/lamina83.cjs');
const stock='CINE500T',before='df571e2',off=all.filter(k=>k!=='positiva');
function pass(a){
  for(let j=0;j<a.length;j+=2)if(Math.round(10*a[j])-Math.round(10*a[j+1])>3)return false;
  return true;
}
async function test(open){
  const old=await open(before),page=await open(process.env.FILM_REF83||'actual');
  for(const p of [old,page])await kit(p);
  assert.equal(code45,45);
  for(const seed of [7.31,45.971,205.228]){
    const sample=async(p,names,id)=>{
      const a=(await evaluate(p,id,names,{part:'sombra',seed})).small;
      row([id,seed,...a]);return a;
    };
    const a=await sample(old,all,before),b=await sample(page,all,'activo');
    assert.ok(!pass(a));
    assert.ok(pass(b),'cine chico 6h, '+b);
    assert.deepEqual(await sample(page,off,'apagar'),a);
    assert.deepEqual(await sample(page,all,'volver'),b);
  }
  for(const width of [1024,2560])for(const format of [0,1])for(const code of [code45,118]){
    const opt={stock,width,format,code,names:all};
    const a=await old.evaluate(patch,opt),b=await page.evaluate(patch,opt);
    row(['carta',width,format,code,a.d[1],b.d[1],a.s[1],b.s[1]]);
    assert.deepEqual(a.m,b.m);
    if(code===code45)assert.ok(Math.abs(b.d[1])<=.3);
    else assert.ok(Math.abs(a.g-b.g)<.05);
    assert.ok(Math.abs(b.s[1]/a.s[1]-1)<.05);
  }
  const opt={stock,format:0,grain:true};
  const previous=await render(old,all,opt),now=await render(page,all,opt);
  assert.ok(!previous.equals(now));
  assert.ok(previous.equals(await render(page,off,opt)));
  for(const delta of [{mode:1},{mode:2},{grain:false},{paper:3},{paper:4},{format:2},{format:3},
    {stock:'VIVA50'},{stock:'OCASO400'},{stock:'BNCLASICO400'}]){
    const args={...opt,...delta};
    assert.ok((await render(old,all,args)).equals(await render(page,all,args)),JSON.stringify(delta));
  }
  if(process.argv.includes('--lamina')){
    plates('F10-k',pair(previous,now),2*W,H);
    const w=1024,h=256,patches=scene(w,h);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(y>=h/2)
      patches.fill([25,32,36,40,45,50,64,80][x>>7],3*(y*w+x),3*(y*w+x+1));
    const take=p=>render(p,all,opt,patches,w,h);
    plates('F10-k',pair(await take(old),await take(page),w,h),2*w,h,'escala');
  }
  row(['OK',stock,'6h']);
}
if(require.main===module)run(test);
module.exports={pass,test};
