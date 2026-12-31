'use strict';
// Diagnóstico de interpolación del enlace de dosis de negativo a copia.
// En 9faf947 aún no hay enlace en el negativo, solo en la diapositiva.
const {P,flags,f16,luma,encode,row,gray,lab,chroma,read,rampas}=require('./banco83.cjs');
const {resample,density}=require('./proyeccion83.cjs');
const {stats,split,colors,from}=require('./cartas83.cjs');
const {camera}=require('./color83.cjs');
const negatives=['CALIDO200','RETRATO400','CALLE400','CINE500T','CINE250D'];
function simulate(key,expo,others=false,cam=null,ref=null,link=null) {
  const opts={},names=['tablas','curvas',...(others?['entrada','foco']:[])];
  if(!ref)ref=camera(key,['tablas'],true);
  if(!cam)cam=camera(key,names,true);
  flags(names);
  if(!link) {
    const map=P.corresponding(cam.film,ref.film),test=P.negativePrint(cam.film,1,opts);
    const node=p=>[...map(p),Math.sqrt(P.clamp(luma(test.print(p)),0,1))];
    link=expo===0?node:resample(32,node,t=>t**expo,x=>x**(1/expo));
  }
  const fn=c=>P.projectColor(link(density(cam,c)),ref.print,ref.lu.knee,ref.lu.hue);
  return {fn,link};
}
function report(key){
  const ref=camera(key,['tablas'],true),prev=from(ref);
  const cam=camera(key,['tablas','curvas'],true);
  for(const e of [0,1,.5,1/3,2/3]) {
    let link=null;
    for(const combo of [false,true]){
      const q=simulate(key,e,combo,cam,ref,link);
      link=q.link;
      const a=stats(prev,split(colors.map(q.fn)));
      const r=rampas.map(r=>{
        const y=r.map(c=>255*luma(q.fn(c).map(encode)));
        const d=y.slice(1).map((v,i)=>v-y[i]);
        return [Math.min(...d),Math.max(...d.slice(1).map((v,i)=>Math.abs(v-d[i])))];
      });
      row([key,e,combo,...[0,2,4,5,6,7,9,13,17,21,23,24].map(k=>a[k]),...r.flat()]);
    }
  }
}
if(require.main===module){
  row(['stock','a','entrada+foco','ΔL','C118','ΔabMax','índice','CsiGris','índice','mediana00','max8','max64','max448','C0','C1','minG','bendG','minB','bendB']);
  for(const key of process.argv.length>2?process.argv.slice(2):negatives)report(key);
  flags([]);
}
module.exports={simulate,negatives};
