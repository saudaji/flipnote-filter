'use strict';
// Diagnóstico de la sobrecarga de B/N. El único control que omite una
// operación es "sinVecinos", en una instancia efímera del programa anterior.
const {P,row,base,median}=require('./banco83.cjs');
const {memory,warm}=require('../../tests/film-coste83.cjs');
const {run}=require('./grafica83.cjs');
const all=Object.keys(P.F83),old='61fe9c1';
function omit() {
  const gl=B83.gl, fn=gl.shaderSource, seek='n += germEdge(n, xe);';
  window.omitted83=0;
  gl.shaderSource=function(shader,src){
    if(src.includes(seek)){src=src.replace(seek,'');omitted83++}
    return fn.call(gl,shader,src);
  };
}
const defs={base:[base,[]],antes:[old,all],sinGrano:[old,all.filter(x=>x!=='grano')],
  soloGrano:[old,['grano']],soloCurvas:[old,['curvas']],sinVecinos:[old,all],actual:['actual',all]};
async function blocks(open,names,stock,w,format,N=13) {
  const pages=[],stats=[],times=[],n=w===1024?12:4;
  for(const label of names) {
    const [ref,flags]=defs[label], p=await open(ref,memory);
    if(label==='sinVecinos')await p.evaluate(omit);
    pages.push(p); times.push([]);
    stats.push(await p.evaluate(warm,{stock,w,format,flags}));
    if(label==='sinVecinos' && await p.evaluate(()=>omitted83)!==1)throw Error('Control inactivo');
  }
  const m=names.length;
  for(let j=2;j<N+2;j++)for(let k=0;k<m;k++){
    const i=(j+(j%2?k:m-1-k))%m;
    times[i].push(await pages[i].evaluate(([n,b])=>block83(n,b),[n,j]));
  }
  for(const page of pages)await page.close();
  const ms=times.map(median),mi=stats.map(s=>s.peak/2**20);
  names.forEach((v,i)=>row([stock,w,format,v,ms[i],100*(ms[i]/ms[0]-1),
    ms[i]-ms[0],100*(ms[i]/ms[1]-1),mi[i],100*(mi[i]/mi[0]-1),...times[i]]));
  return ms;
}
async function main(open) {
  const args=process.argv.slice(2),get=(k,d)=>args.find(s=>s.startsWith('--'+k+'='))?.split('=')[1]||d;
  const names=get('grupos','base,antes,actual').split(',');
  row(['stock','ancho','formato','grupo','ms','%vsBase','Δms','%vsAntes','MiB','%MiB','bloques']);
  for(const stock of get('stocks','BNCLASICO400').split(','))for(const format of get('formatos','3').split(','))for(const w of get('anchos','2560').split(','))
    await blocks(open,names,stock,+w,+format,+get('N','13'));
}
if(require.main===module)run(main);
module.exports={blocks};
