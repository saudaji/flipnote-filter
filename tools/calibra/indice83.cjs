'use strict';
// Raíces de la regla de .20/2.20 sin alterar el instrumento de producción.
const {P,row,gray,flags}=require('./banco83.cjs');
const {lector,bandas}=require('./densitometro.cjs');
const {medir,curva}=require('./mide.cjs');
const {split}=require('./reserva83.cjs');
function zero(fn,a,b) {
  const fa=fn(a);
  if(fa*fn(b)>0)return null;
  for(let i=0;i<56;i++) {
    const m=(a+b)*.5;
    if((fa>0)===(fn(m)>0))a=m;else b=m;
  }
  return (a+b)*.5;
}
function roots(D,base,lo=-6,hi=8) {
  const residual=x=>{
    const first=D(x)-base;
    if(first<=0 || first>.2)return NaN;
    return (D(x+2*Math.sqrt(1-(first/.2)**2))-base)/first-11;
  };
  const out=[];
  const last=zero(x=>D(x)-base-.2,lo,hi);
  if(last===null)return out;
  let a=lo,v=residual(a);
  for(let j=1;j<=1200;j++) {
    const x=lo+(last-lo)*j/1200, b=residual(x);
    if(Number.isFinite(v)&&v*b<=0) {
      const t=zero(residual,a,x);
      const y=D(t)-base;
      out.push({x:t,y,ci:y/Math.sqrt(.04-y*y)});
    }
    a=x;v=b;
  }
  return out;
}
function instrument(f) {
  const copy=f.reversal?P.slidePrint(f):f.mono?null:P.negativePrint(f,1);
  const meters=bandas[f.reversal?'A':'M'].map(b=>lector(P.LAM,b));
  const measure=n=>{
    if(f.mono)return [f.curves[0].dmin+n[0]*f.curves[0].range];
    const t=copy.through(n),trans=f.reversal?t.map((v,i)=>v/P.D65[i]):t;
    return meters.map(read=>read(trans));
  };
  const base=measure(gray(f.reversal?1:0)),max=measure(gray(f.reversal?0:1));
  const at=x=>{
    const d=P.develop(f,null,gray(.18),x/Math.log10(2),0).D;
    return measure(d.map((v,i)=>(v-f.curves[i].dmin)/f.curves[i].range));
  };
  return {at,base,max,measure};
}
function report(on=false) {
  flags(on?['curvas']:[]);
  row(['perfil','canal','k','ciOficial','raíces','ciÓptico','x1','D1−B','Dmin','Dmax','gamma','velocidad','EV','D0','ciCapa','EVcapa']);
  for(const key of Object.keys(split().train.peliculas)) {
    const f=P.prepare(key), r=instrument(f), m=medir(key,f.stock,['curva.'+(f.mono?'V':'G')+'.gamma']);
    for(const [i,c] of [...(f.mono?'V':'RGB')].entries()) {
      const cv=f.curves[i], line=curva(cv.D,cv.dmin,cv.dmin+cv.range,false,-6,8);
      const pick=name=>m['curva.'+c+'.'+name].valor;
      const all=f.reversal?[]:roots(x=>r.at(x)[i],r.base[i]);
      const p=all[0];
      row([key,c,cv.k,pick('ci'),all.length,p?.ci,p?.x,p?.y,r.base[i],r.max[i],pick('gamma'),pick('velocidad'),pick('latitud'),r.at(0)[i],line.ci,line.latitud]);
    }
  }
  for(const [name,D] of [['recta',x=>Math.max(0,.6*x)],['logística',x=>2.4/(1+Math.exp(-x))]]) {
    const line=curva(D,0,2.4,false,-6,8);
    const all=roots(D,0);
    row([name,'',name==='recta'?null:1,line.ci,all.length,all[0]?.ci,all[0]?.x,all[0]?.y,0,2.4,line.gamma,line.velocidad,line.latitud]);
  }
  flags([]);
}
if(require.main===module)report(process.argv.includes('--curvas'));
module.exports={zero,roots,instrument,report};
