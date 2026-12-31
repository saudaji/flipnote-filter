'use strict';
// Comparar derivada en varias escalas, mismo eje y unidades para todos.
// La carta en paños y la continua separan el retorno óptico del punto plano.
const {P,row,flags,luma,lab,gray,encode,read,keys,rampas,base}=require('./banco83.cjs');
const {camera}=require('./color83.cjs');
const {run}=require('./grafica83.cjs');
const {all,send}=require('./cartas83.cjs');
const steps=[1,2,3,4,5,6,8,10,12,16];
const negs=keys.filter(k=>P.STOCKS[k].kind==='negative');
const cls=(a,b)=>Math.abs(a)>Math.abs(b)?a:b;
const chans={Y:v=>255*luma(v.map(encode)),G:v=>255*encode(v[1]),L:v=>lab(v)[0]};
function slope(y,h,lo=180,hi=255) {
  let v=0,at=lo;
  for(let i=Math.max(lo,h);i<=Math.min(hi,y.length-1-h);i++){
    const z=(y[i+h]-2*y[i]+y[i-h])/h;
    if(Math.abs(z)>Math.abs(v)){v=z;at=i}
  }
  return [v,at];
}
const slopes=(y,lo,hi)=>steps.map(h=>slope(y,h,lo,hi));
function summary(y) {
  const d=y.slice(1).map((x,i)=>x-y[i]);
  return [Math.min(...d),Math.max(...d),...slopes(y).flat()];
}
function info(){
  row(['stock','tipo','etapa','cuña','medida','mín','máx',...steps.flatMap(h=>['h'+h,'c'+h])]);
}
function report(key,stage,label,wedge,v,values=false){
  for(const [tag,fn] of Object.entries(chans)){
    const y=v.map(fn);
    if(values)row([key,stage,label,wedge,tag,...y]);
    else row([key,stage,label,wedge,tag,...summary(y)]);
  }
}
async function patch(page,key,names,opts={},patch=72,inside=32) {
  const colors=rampas.flat().map(c=>c.map(Math.round));
  const v=await page.evaluate(send,{key,opts,colors,names,patch,cols:32,inside});
  return [v.slice(0,256),v.slice(256)].map(w=>w.map(c=>c.map(read)));
}
async function runTest(){
  const args=process.argv.slice(2),get=(k,d)=>args.find(x=>x.startsWith('--'+k+'='))?.split('=')[1]||d;
  const stocks=get('stocks','OCASO400,CINE250D').split(','),names={base:[],sola:['foco'],sin:all.filter(k=>k!=='foco'),todo:all};
  if(args.includes('--todos'))stocks.splice(0,stocks.length,...negs);
  const opts=get('luces')?{luces:+get('luces')}:{};
  const values=args.includes('--valores');
  const out=(key,stage,label,arrays)=>arrays.forEach((w,i)=>report(key,stage,label,i?'cielo':'gris',w,values));
  if(!values)info();
  if(!args.includes('--solo-gpu'))for(const key of stocks)for(const lut of [true,false]){
    const memo=[];
    for(const [label,fs] of Object.entries(names)){
      const id=Number(fs.includes('curvas')),enabled=[...fs,...(fs.includes('tablas')?[]:['tablas'])];
      const c=camera(key,enabled,lut,opts,memo[id]);memo[id]=c;
      out(key,lut?'tabla':'continua',label,rampas.map(w=>w.map(c.pixel)));
    }
  }
  flags([]);
  if(!args.includes('--cpu'))await run(async open=>{
    const old=await open(base),now=await open(get('candidato','actual'));
    for(const key of stocks)for(const [label,fs] of Object.entries(names)){
      out(key,'Metal',label,await patch(label==='base'?old:now,key,fs,opts,+get('lado',72),+get('centro',32)));
    }
  });
}
if(require.main===module)runTest();
module.exports={negs,steps,chans,slope,slopes,summary,info,report,patch};
