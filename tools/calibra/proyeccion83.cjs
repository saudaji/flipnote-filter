'use strict';
// Experimento, anterior al cambio de motor. Comparar qué pasa al transportar
// el eje de la corrección de altas luces a otro material.
const {P,flags,luma,gray,lab,encode,read,f16,row,turn,hue}=require('./banco83.cjs');
const {camera}=require('./color83.cjs');
const {split,stats,header,colors,from}=require('./cartas83.cjs');
function density(cam,c,mode='half') {
  const a=P.developCode(cam.film,null,c.map(t=>t/255));
  if(mode==='exact')return a.n;
  const x=a.H.map(v=>Math.log10(Math.max(1e-6,f16(v)))),f=cam.film;
  const first=x.map((v,i)=>f16(cam.at(v,i)));
  const xe=x.map((v,i)=>v-f.stock.dir[i].reduce((s,b,j)=>s+b*f.curves[j].range*(first[j]-cam.at(v,j)),0));
  return xe.map(cam.at);
}
function resample(size,fn,axis,inv) {
  const L=size-1,N=size**3,table=new Array(N);
  const points=Array.from({length:size},(_,i)=>inv(i/L));
  for(let i=0;i<N;i++)table[i]=fn([points[i%size],points[Math.floor(i/size)%size],points[Math.floor(i/(size**2))]]).map(f16);
  return p=>{
    const u=p.map(x=>L*axis(P.clamp(x,0,1))),i=u.map(t=>Math.min(L-1,Math.floor(t))),f=u.map((t,j)=>t-i[j]);
    const k=i[0]+size*(i[1]+size*i[2]),ret=table[0].map(()=>0);
    for(let j=0;j<8;j++){
      const a=table[k+(j&1)+(j&2?size:0)+(j&4?size*size:0)];
      const w=f.reduce((v,r,n)=>v*(j&1<<n?r:1-r),1);
      for(let t=0;t<a.length;t++)ret[t]+=w*a[t];
    }
    return ret;
  };
}
function simple(old,now,mode='half',degree=.5,size=32,flux=false) {
  const map=P.corresponding(now.film,old.film);
  function node(p) {
    const r=map(p),Y=x=>luma(x.map(v=>P.clamp(v,0,1)));
    const L=Y(now.table.print(p)),prev=Y(old.table.print(r));
    return [...r,Math.sqrt(flux?L:L/Math.max(1e-9,prev))];
  }
  const axis=v=>1-(1-v)**degree,inv=t=>1-(1-t)**(1/degree);
  const coarse=mode==='grid'?resample(size,node,axis,inv):node;
  const sample=(c,style='luz')=>{
    const p=density(now,c,mode),r=coarse(p);
    const q=r.slice(0,3),v=old.positive(q);
    if(style==='ref')return v;
    if(flux)r[3]/=Math.sqrt(Math.max(1e-9,luma(v)));
    if(style==='luz')return v.map(x=>x*Math.min(r[3]**2,1/Math.max(1e-8,...v)));
    if(style==='matiz'){
      const over=Math.max(...q)-old.lu.knee,raw=now.print(p);
      return over>0?P.keepHue(raw,old.print(q.map(v=>Math.max(0,v-over))),old.lu.hue):raw;
    }
  };
  return sample;
}
function testLight(key){
  const before=from(camera(key,['tablas'],true));
  const slope=(fn,ramp)=>{
    const a=ramp.map(c=>255*luma(fn(c,'luz').map(encode)));
    const d=a.slice(1).map((v,i)=>v-a[i]),t=d.slice(180).map((v,i)=>Math.abs(v-d[i+179]));
    return [Math.min(...d),Math.max(...t),t.indexOf(Math.max(...t))+180];
  };
  const {rampas}=require('./banco83.cjs');
  row(['modo','f','p','ΔL','C118','ΔabMax','CsiGris','mediana00','max8','max64','max448','C0','C1','minG','bendG','enG','minB','bendB','enB']);
  for(const combo of [false,true]){
    const extra=combo?['hombro','entrada','foco']:[];
    const o=camera(key,['tablas',...extra],true);
    const v=camera(key,['curvas','tablas','hombro',...extra],true);
    for(const flux of [false,true])for(const power of o.film.reversal?[.5,1/3,.4]:[1,.75,1.25]){
      const fn=simple(o,v,'grid',power,32,flux);
      const d=stats(before,split(colors.map(c=>fn(c))));
      row([combo?'todo':'sola',flux,power,...[0,2,4,6,9,13,17,21,23,24].map(n=>d[n]),...rampas.flatMap(s=>slope(fn,s))]);
    }
  }
}
function report(key) {
  if(process.argv.includes('--flujo'))return testLight(key);
  const o=camera(key,['tablas'],true),before=from(o);
  const write=(name,after)=>{
    const details=process.argv.includes('--valores');
    if(details)console.log(name);
    const data=stats(before,after,details);
    if(!details)row([key,name,...data]);
  };
  for(const combo of [false,true]){
    const flags=['tablas','curvas','hombro',...(combo?['entrada','foco']:[])];
    const v=camera(key,flags,true);
    const cases=process.argv.includes('--todos')?[['exact'],['half'],['grid',.5],['grid',1/3],['grid',.65]]:[['exact'],['grid',.5]];
    for(const [kind,pow] of cases){
      const paint=simple(o,v,kind,pow);
      for(const style of ['ref','luz','matiz'])write((combo?'todo':'CH')+'-'+kind+'-'+(pow||'')+'-'+style,split(colors.map(c=>paint(c,style))));
    }
  }
}
if(require.main===module){
  row(['stock','experimento',...header.slice(3)]);
  report(process.argv.slice(2).find(s=>!s.startsWith('--'))||'VIVA50');
  flags([]);
}
module.exports={density,resample,simple};
