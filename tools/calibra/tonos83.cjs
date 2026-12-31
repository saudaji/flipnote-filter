'use strict';
// Barrer los cocientes de piel fijados en cartas83 en todo el dominio.
// Se conserva el ángulo incluso si el vector cae por debajo de un código.
const {P,flags,row,base,gray,lab,hue,turn,chroma,de00,encode,read,median}=require('./banco83.cjs');
const {all,cams,send,oklab,largest}=require('./cartas83.cjs');
const {camera}=require('./color83.cjs');
const {run}=require('./grafica83.cjs');
const front=Array.from({length:256},(_,i)=>i);
const colors=[front.map(gray),...cams.map(c=>front.map(i=>c.map(x=>Math.round(i*x/c[0]))))].flat();
const ranges=[[0,255],[0,15],[16,23],[24,44],[45,80],[81,115],[116,200],[201,255]];
function analyze(a,b) {
  return colors.map((code,i)=>{
    const p=lab(a[i]),q=lab(b[i]),t=oklab(a[i]),u=oklab(b[i]);
    return {code,ix:i>>8,k:i%256,p,q,t,u,h:turn(hue(p),hue(q)),ok:turn(hue(t),hue(u)),c0:chroma(p),c1:chroma(q),
      dy:q[0]-p[0],dc:Math.hypot(p[1]-q[1],p[2]-q[2]),de:de00(p,q)};
  });
}
function stats(a) {
  return ranges.map(([lo,hi])=>{
    const cut=a.filter(v=>v.k>=lo&&v.k<=hi),g=cut.filter(v=>!v.ix),s=cut.filter(v=>v.ix);
    const w=largest(s,v=>v.h),z=largest(s,v=>v.ok),n=largest(g.filter(v=>v.c0<=.5),v=>v.c1),d=largest(g,v=>v.dc);
    const t=largest(s,v=>v.de);
    return [lo,hi,w.h,w.code.join('/'),w.c0,w.c1,w.dc,z.ok,z.code.join('/'),n?.c1,n?.k,d.dc,d.k,median(s.map(v=>v.de)),t.de,t.code.join('/')];
  });
}
function info(detail=false){
  const cols=detail?['grupo','rojo','tono','C0','C1','Δab','hLab','hOK','ΔL','DE00','a0','b0','a1','b1']:['lo','hi','max°','RGB','C0','C1','Δab','maxOK','RGB','CsiGris','gris','maxΔab','enGris','mediana00','max00','enRGB'];
  row(['stock','lector','llave',...cols]);
}
function output(key,reader,tag,a,b,detail=false){
  const data=analyze(a,b);
  if(detail)for(const t of data)row([key,reader,tag,t.ix,t.k,t.code.join('/'),t.c0,t.c1,t.dc,t.h,t.ok,t.dy,t.de,...t.p.slice(1),...t.q.slice(1)]);
  else for(const r of stats(data))row([key,reader,tag,...r]);
}
async function grid(page,key,names,opts={},patch=48,inside=16){
  const rgb=await page.evaluate(send,{key,names,opts,colors,patch,cols:48,inside});
  return rgb.map(c=>c.map(read));
}
function references(key,full=false,which){
  const flag=which||(key==='CRUZADO100'||key==='OCASO400'?'entrada':'curvas');
  const configs={sola:[flag],todo:all};
  if(full){
    configs.CE=['curvas','entrada'];configs.E=['entrada'];
    for(const k of ['entrada','curvas','foco','halo','dir','objetivo']){
      configs['sin-'+k]=all.filter(t=>t!==k);
      if(k!==flag&&k!=='entrada')configs['con-'+k]=[flag,k];
    }
  }
  return configs;
}
async function main() {
  const args=process.argv.slice(2),get=(k,d)=>args.find(x=>x.startsWith('--'+k+'='))?.slice(k.length+3)||d;
  const keys=get('stocks','CRUZADO100,OCASO400,RETRATO400,CINE500T').split(','),full=args.includes('--partes'),which=get('llave');
  const opts={push:+get('push',0),ev:+get('ev',0)},detail=args.includes('--valores');info(detail);
  const cases=k=>Object.entries(references(k,full,which));
  if(!args.includes('--solo-gpu'))for(const k of keys)for(const lut of [false,true]) {
    const memo={};
    function evalSet(names){
      const id=names.includes('curvas')?'c':'b';
      const cam=camera(k,[...new Set(['tablas',...names])],lut,opts,memo[id]);memo[id]=cam;
      return colors.map(cam.pixel);
    }
    const a=evalSet([]);
    for(const [tag,names] of cases(k))output(k,lut?'tabla':'continua',tag,a,evalSet(names),detail);
  }
  flags([]);
  if(!args.includes('--cpu'))await run(async open=>{
    const o=await open(base),b=await open(get('candidato','actual'));
    for(const k of keys){
      const a=await grid(o,k,[],opts);
      for(const [tag,names] of cases(k))output(k,'Metal',tag,a,await grid(b,k,names,opts),detail);
    }
  });
}
if(require.main===module)main();
module.exports={colors,ranges,analyze,stats,info,output,grid,references};
