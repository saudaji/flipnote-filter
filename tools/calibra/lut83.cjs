'use strict';
// Comparar las mismas ternas y la ruta puntual de film-lut. La unión
// puede leerse de un objeto Git sin mover ni editar su árbol de trabajo.
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const {P,root,source,flags,keys,row,median}=require('./banco83.cjs');
const {run,plates}=require('./grafica83.cjs');
const {scene,pair,W,H}=require('./lamina83.cjs');
const {parse,trilinear}=require('../../tests/film-lut.cjs');
const test=fs.readFileSync(path.join(root,'tests/film-lut.cjs'),'utf8');
function fragment(start,end){
  const i=test.indexOf(start),j=test.indexOf(end,i);
  assert.ok(i>=0&&j>i,start); return test.slice(i,j);
}
const {COLORS,unit,errors,lowerBound}=new Function('assert',fragment('const COLORS','function physics()')+'return {COLORS,unit,errors,lowerBound}')(assert);
function lut(ref){
  if(ref)assert.match(ref,/^[\da-f]{7,40}$/);
  const mod={exports:{}};
  new Function('module','require',source('film-lut',ref))(mod,id=>{assert.equal(id,'./film.js');return P});
  return mod.exports;
}
function reserve(){
  let x=83082;
  return COLORS.map(()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return [x&255,x>>>8&255,x>>>16&255]});
}
async function simple(open,names){
  const page=await open(process.env.FILM_REF83||'actual');
  await page.addInitScript({content:fragment('const getExtension = WebGL2RenderingContext','</script>')});
  await page.reload();
  await page.evaluate(keys=>{
    const P=flipFilm.physics;
    for(const name of Object.keys(P.F83))P.F83[name]=keys.includes(name);
    if(flipFilm.calibracion()!=='normal')throw Error('calibración');
  },names);
  return new Function('page',fragment('const render = (look, colors)','for (const { look, sampled, point }')+'return render;')(page);
}
function proof({cube,flatColor}){
  const look={stock:'CALLE400',calibracion:'fabrica'},v=parse(cube(look)),model=flatColor(look);
  const fit=errors(COLORS.map(c=>trilinear(v,unit(c))),COLORS.map(c=>model(unit(c))));
  const withHue=lowerBound(model,fit.worst),stock=P.STOCKS[look.stock],original=stock.luces;
  let withoutHue;
  try{
    stock.luces={...original,hue:0};
    withoutHue=lowerBound(flatColor(look),fit.worst);
  }finally{stock.luces=original}
  row(['cota-fábrica',...fit.worst.rgb,fit.worst.channel,withHue,withoutHue,withHue>2&&withHue>withoutHue*2]);
}
function plate(api,names){
  const src=scene(),look={stock:'AMBAR160'};
  const print=ids=>{
    flags(ids);
    const values=parse(api.cube(look)),b=Buffer.alloc(src.length);
    for(let i=0;i<src.length;i+=3){
      const rgb=unit([src[i],src[i+1],src[i+2]]);
      b.set(trilinear(values,rgb).map(c=>Math.round(c*255)),i);
    }
    return b;
  };
  plates('F10-f',pair(print(names.filter(k=>k!=='lut')),print(names)),2*W,H);
}
async function measure(open,api,names,stocks,extra){
  flags(names);
  const render=await simple(open,names);
  const charts={carta:COLORS,...extra&&{reserva:reserve()}};
  const failures=[];
  row(['juego','película','ms','punto.media','punto.máx','RGB','c','punto>2','LUT.media','LUT.máx','RGB','c','LUT>2','interp.media','interp.máx','cota','azul.pt','azul.GPU','azul.LUT']);
  for(const stock of stocks){
    const look={stock},start=performance.now(),text=api.cube(look),ms=performance.now()-start;
    const model=api.flatColor(look),values=parse(text),mono=P.STOCKS[stock].kind==='mono';
    for(const [id,set] of Object.entries(charts)){
      const pts=set.map(rgb=>model(unit(rgb))),sample=set.map(rgb=>trilinear(values,unit(rgb)));
      const gpu=await render(look,set),a=errors(pts,gpu),b=errors(sample,gpu),c=errors(sample,pts);
      const where=e=>({channel:e.worst.channel,rgb:set[COLORS.indexOf(e.worst.rgb)]});
      const fields=e=>[e.mean,e.max,where(e).rgb.join('/'),where(e).channel,e.above2];
      row([id,stock,ms,...fields(a),...fields(b),c.mean,c.max,lowerBound(model,where(c)),...[pts,gpu,sample].map(rows=>255*rows[186][2])]);
      if(a.mean>=.5||b.mean>=(mono?.9:.5)||c.mean>=(mono?.85:.5))failures.push([id,stock,a.mean,b.mean,c.mean]);
    }
  }
  proof(api);
  const blue=(await render({stock:'CALLE400',calibracion:'fabrica'},[[49,255,221],[52,255,221],[55,255,221]])).map(rgb=>rgb[2]*255);
  const floor=Math.abs(blue[1]-(blue[0]+blue[2])/2)/2;
  row(['cota-fábrica-GPU',...blue,floor,floor>20]);
  row(['fallos-medias',failures.length,...failures.map(v=>v.join('/'))]);
  assert.equal(failures.length,0);
}
function costs(api,names){
  for(const stock of ['AMBAR160','RETRATO400','BNCLASICO400']){
    const ms=[[],[]],texts=[];
    for(let i=-1;i<7;i++)for(const k of [i&1,1-(i&1)]){
      flags(names.filter(n=>k||n!=='lut'));
      const t=performance.now(),s=api.cube({stock}),t1=performance.now();
      if(i<0)texts[k]=s;
      else{assert.equal(texts[k],s);ms[k].push(t1-t)}
    }
    row(['cubo-ms',stock,...ms.map(median),...ms.flat()]);
  }
}
if(require.main===module){
  const option=k=>process.argv.find(v=>v.startsWith('--'+k+'='))?.split('=')[1];
  const has=k=>process.argv.includes('--'+k);
  const api=lut(option('union')),names=Object.keys(P.F83).filter(n=>!has('antes')||n!=='lut');
  const stocks=option('stocks')?.split(',')||keys;
  if(has('fisica')){
    flags(names);
    new Function('assert','STOCKS','cube','flatColor',fragment('const COLORS','async function graphics(')+'physics()')(assert,P.STOCKS,api.cube,api.flatColor);
  }
  if(has('lamina'))plate(api,names);
  if(has('coste'))costs(api,names);
  if(has('gpu'))run(open=>measure(open,api,names,stocks,has('reserva'))).catch(e=>{console.error(e.message);process.exitCode=1});
}
module.exports={simple,lut,reserve,unit,COLORS};
