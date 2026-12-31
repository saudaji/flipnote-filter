'use strict';
// 07.3. Paños de film.cjs y pendientes sobre rayos de color de la misma carta.
// En "directa" se anula sólo la ampliación por recorte del JPEG.
const {P,keys,encode,flags,luma,row,base}=require('./banco83.cjs');
const {run,render,plates}=require('./grafica83.cjs');
const {all,cams,sets,send}=require('./cartas83.cjs');
const {camera}=require('./color83.cjs');
const {slope}=require('./pendiente83.cjs');
const {pair}=require('./lamina83.cjs');
const stocks=keys.filter(k=>P.STOCKS[k].kind==='mono'), key='BNCLASICO400';
const steps=Array.from({length:16},(_,i)=>i+1),axis=Array.from({length:256},(_,i)=>i);
const rays={gris:[1,1,1],piel:cams[0],clara:cams[1],media:cams[2],oscura:cams[3],naranja:[250,127,54]};
function ramps(round=true) {
  const a={cuña:sets.luces};
  for(const [k,t] of Object.entries(rays))a[k]=axis.map(i=>t.map(x=>round?Math.round(i*x/t[0]):i*x/t[0]));
  return a;
}
function sample(v) {
  const d=v.slice(1).map((x,i)=>x-v[i]),m=Math.max(...d);
  return [Math.min(...d),m,1+d.indexOf(m),...steps.flatMap(h=>slope(v,h,v.length===256?180:0,255))];
}
function datum(p,code,plain) {
  if(!plain)return 255*luma(p.pixel(code).map(encode));
  const d=P.develop(p.film,p.table,code.map(x=>P.codeLight(x/255)*P.cameraGain()),0);
  return 255*luma(d.print.map(encode));
}
const cases={base:[],curvas:['curvas'],entrada:['entrada'],foco:['foco'],sin:all.filter(k=>k!=='foco'),todo:all};
function header(){
  row(['stock','prueba','grupo','paño','mínΔ','máxΔ','iΔ',...steps.flatMap(h=>['K'+h,'i'+h])]);
}
function cpu(stock,names,group,opts={}) {
  const out=[];
  for(const [label,lut,round,no] of [['directa',false,false,true],['continua',false,false,false],['códigos',false,true,false],['lut',true,true,false]]) {
    const p=camera(stock,names,lut,opts);
    for(const [k,colors] of Object.entries(ramps(round))){
      const v=colors.map(c=>datum(p,c,no));
      out.push({stock,label,group,k,v});
    }
  }
  flags([]);
  return out;
}
async function graphics(page,stock,names,group,opts={}) {
  const out=[];
  for(const [k,colors] of Object.entries(ramps())){
    const s=k==='cuña',patch=s?24:64;
    const values=await page.evaluate(send,{key:stock,names,opts:{...opts,grain:false},colors,patch,cols:16,inside:s?8:32});
    out.push({stock,label:'Metal',group,k,v:values.map(rgb=>255*luma(rgb))});
  }
  return out;
}
function strips(){
  const w=768,h=448,p=Buffer.alloc(w*h*3);
  const cards=Object.values(ramps());
  for(let i=0;i<w;i++)for(let j=0;j<h;j++){
    const k=j>>6,a=cards[k];
    p.set(a[k===0?Math.floor(i/12):Math.floor(160+i/8)],3*(j*w+i));
  }
  return {p,w,h};
}
async function main(open){
  const args=process.argv.slice(2);
  const emit=out=>{for(const {stock,label,group,k,v} of out)row([stock,label,group,k,...(args.includes('--valores')?v:sample(v))])};
  if(!args.includes('--valores'))header();
  const actual=args.find(x=>x.startsWith('--ref='))?.slice(6)||'actual';
  const page=open&&await open(actual),old=open&&await open(base);
  const prior=open&&args.includes('--antes')?await open('61fe9c1'):null;
  for(const s of args.includes('--todos')?stocks:[key]){
    for(const [group,names] of Object.entries(cases)){
      if(!open)emit(cpu(s,names,group));
      else{
        if(prior&&['curvas','foco','todo'].includes(group))emit(await graphics(prior,s,names,'antes-'+group));
        emit(await graphics(group==='base'?old:page,s,names,group));
      }
    }
    if(prior&&args.includes('--lamina')){
      const {p,w,h}=strips(), o={stock:s,grain:false};
      for(const name of ['foco','curvas','todo']) {
        const opt=cases[name],a=await render(prior,opt,o,p,w,h),b=await render(page,opt,o,p,w,h);
        plates('F10-d',pair(a,b,w,h),2*w,h,s+'-'+name);
      }
      const {scene,W,H}=require('./lamina83.cjs'),src=scene(),opt={stock:s,grain:true,seed:7.31};
      plates('F10-d',pair(await render(prior,all,opt,src),await render(page,all,opt,src),W,H),2*W,H,s===key?'lamina':s);
    }
  }
}
if(require.main===module)process.argv.includes('--gpu')?run(main):main();
module.exports={sample,ramps,graphics,cpu,cases,stocks,key};
