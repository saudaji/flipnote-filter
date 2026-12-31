'use strict';
// Tres revisiones en el mismo Chrome, siempre por la API de FILM.
const assert=require('node:assert/strict');
const {P,base,read,lab,chroma,row}=require('../tools/calibra/banco83.cjs');
const {run,render,plates}=require('../tools/calibra/grafica83.cjs');
const {pair,scene,W,H}=require('../tools/calibra/lamina83.cjs');
const {all,stats,header,gpu}=require('../tools/calibra/cartas83.cjs');
async function center(page,key,names,opts) {
  const v=await page.evaluate(({key,names,opts})=>{
    const {canvas,set,read}=B83;
    set(names);
    const p=canvas(1024,768),ctx=p.getContext('2d');
    ctx.fillStyle='rgb(118,118,118)';ctx.fillRect(0,0,p.width,p.height);
    const a=read(p,{stock:key,live:true,...opts}),s=[0,0,0];
    for(let y=352;y<416;y++)for(let x=480;x<544;x++)for(let c=0;c<3;c++)s[c]+=a.data[4*(y*1024+x)+c];
    return s.map(v=>v/(64*64*255));
  },{key,names,opts});
  return lab(v.map(read));
}
async function compare(open,id,key,prev,flag,others=all,opts={}) {
  const src=scene(),options={stock:key,...opts};
  const orig=await open(base);
  const baseStats=await gpu(orig,key,[],opts),baseGray=await center(orig,key,[],opts),photo=await render(orig,[],options,src);
  await orig.close();
  const old=await open(prev),now=await open(),worker=await open();
  const result={};
  for(const [label,names] of [['sola',[flag]],['todo',others]]) {
    const a=await render(old,names,options,src),b=await render(now,names,options,src);
    const state=await worker.evaluate(async ({names,key,opts})=>{
      B83.set(names);
      await flipFilm.ready(key,opts.push||0,opts.paper??1);
      return flipFilm.state();
    },{names,key,opts});
    assert.ok(state.worker&&state.made);
    const fromWorker=await render(worker,names,options,src);
    assert.ok(b.equals(fromWorker),'tabla síncrona ≠ worker '+key+' '+label);
    for(const [what,page] of [['antes',old],['ahora',now]]) {
      const q=await gpu(page,key,names,opts),g=await center(page,key,names,opts);
      const d=stats(baseStats,q);
      row([key,what,label,...d,g[0]-baseGray[0],chroma(g),Math.hypot(g[1]-baseGray[1],g[2]-baseGray[2])]);
      if(what==='ahora')result[label]={d,g,baseGray};
    }
    if(id){
      const root=label==='sola'?'lamina':'conjunto';
      plates(id,pair(a,b),2*W,H,root);
      plates(id,pair(photo,b),2*W,H,root+'-desde-base');
    }
  }
  assert.ok(photo.equals(await render(now,[],options,src)),'la salida no vuelve a la base');
  assert.ok(photo.equals(await render(worker,[],options,src)),'la caché de worker afecta la salida');
  return result;
}
async function main(open) {
  const [key,prev,flag,id]=process.argv.slice(2);
  if(!P.STOCKS[key]||!Object.hasOwn(P.F83,flag)||!/^[a-f0-9]{7,40}$/.test(prev))throw Error('Película, revisión inicial, llave y opcionalmente carpeta de entrega');
  row([...header,'ΔLcentro','Ccentro','ΔabCentro']);
  const data=await compare(open,id,key,prev,flag);
  const fails=[];
  for(const [label,{d,g,baseGray}] of Object.entries(data)) {
    if(Math.abs(g[0]-baseGray[0])>.5||chroma(baseGray)<=.5&&chroma(g)>.5)fails.push([label,'gris central',g,baseGray]);
    if(d[9]>3||Math.max(...d.slice(10,13))>3)fails.push([label,'carta',d.slice(9,13)]);
    if(d[13]>3)fails.push([label,'ocho pieles',d[13]]);
    if(key==='VIVA50'&&flag==='curvas') {
      if(d[17]>3)fails.push([label,'cuña de piel',d[17]]);
      if(d[6]>.5)fails.push([label,'gris de la cuña',d[6]]);
    }
  }
  assert.deepEqual(fails,[]);
}
if(require.main===module)run(main);
module.exports={center,compare};
