'use strict';
// Fotometría y densidad antes/después de registrar el color del pie de la copia.
const assert=require('node:assert/strict');
const {keys,P,base,row,hue,read,turn,lab,chroma}=require('../tools/calibra/banco83.cjs');
const {run,render,plates}=require('../tools/calibra/grafica83.cjs');
const {scene,W,H,pair}=require('../tools/calibra/lamina83.cjs');
const {send,all,header}=require('../tools/calibra/cartas83.cjs');
const {compare}=require('./film-color83.cjs');
const prev='d4a87a3',arg=s=>process.argv.includes('--'+s);
const stock=['CRUZADO100','OCASO400'];
async function pieces(open) {
  row([...header,'ΔLcentro','Ccentro','ΔabCentro']);
  for(const k of stock) {
    const data=await compare(open,k===stock[0]&&arg('lamina')?'F1-c':null,k,prev,'entrada');
    const {d,g,baseGray}=data.sola;
    assert.ok(d[6]<=.5&&d[9]<=3&&Math.max(...d.slice(10,14))<=3);
    assert.ok(Math.abs(g[0]-baseGray[0])<=.5&&(chroma(baseGray)>.5||chroma(g)<=.5));
  }
  if(!arg('lamina'))return;
  const original=await open(base),old=await open(prev),now=await open(),input=scene();
  const opts={stock:stock[1]},a=await render(original,[],opts,input);
  for(const [tag,names] of [['sola',['entrada']],['todo',all]]) {
    const b=await render(old,names,opts,input),c=await render(now,names,opts,input);
    plates('F1-c',pair(b,c),W*2,H,'ocaso-'+tag);
    plates('F1-c',pair(a,c),W*2,H,'ocaso-base-'+tag);
  }
}
async function flat(open) {
  const key=stock[0],colors=[[24,20,18],[18,14,10],[52,44,39],[45,38,34]];
  const a=await open(base),b=await open(prev),c=await open();
  row(['código','lado','C0','C1','C2','ángulo1','ángulo2','Δab']);
  for(const inside of [16,32,64,128,256]){
    const opts={patch:inside+32,cols:2,inside,key,colors,opts:{}};
    const get=async(page,names)=>(await page.evaluate(send,{...opts,names})).map(v=>lab(v.map(read)));
    const x=await get(a,[]),y=await get(b,['entrada']),z=await get(c,['entrada']);
    for(let i=0;i<x.length;i++)row([colors[i].join('/'),inside,chroma(x[i]),chroma(y[i]),chroma(z[i]),turn(hue(x[i]),hue(y[i])),
      turn(hue(x[i]),hue(z[i])),Math.hypot(z[i][1]-x[i][1],z[i][2]-x[i][2])]);
  }
}
async function negative(open) {
  const old=await open(prev),now=await open(),w=192,h=144,input=scene(w,h);
  const counters=[0,0,0];
  for(const stock of keys){
    const neg=P.perfilDe(stock,'normal').kind==='negative';
    for(const names of arg('todo')?[['entrada'],all]:[['entrada']])for(const mode of neg?[1,2]:[0,1,2]) {
      for(const grain of mode===2?[false]:[false,true]) {
        const opts={stock,mode,grain,seed:7.31,push:grain?1:0,ev:grain?2:0};
        const a=await render(old,names,opts,input,w,h),b=await render(now,names,opts,input,w,h);
        assert.ok(a.equals(b),[stock,names,mode,grain].join(' '));
        counters[mode]++;
      }
    }
  }
  row(['imágenes idénticas en copia ajena, negativo y H',...counters]);
}
if(require.main===module)run(arg('color')?pieces:arg('panos')?flat:negative);
