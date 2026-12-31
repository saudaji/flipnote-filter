'use strict';
// Misma densidad visual y mismo círculo de 48 µm que en mide.cjs.
// La única sustitución es la covarianza: booleano integrado en disco.
const {P,gray,keys,row}=require('./banco83.cjs');
const {medir}=require('./mide.cjs');
const {lector,bandas}=require('./densitometro.cjs');
const {split}=require('./reserva83.cjs');
const {parts}=require('./booleano83.cjs');
const V=lector(P.LAM,bandas.V);
const overlap=x=>x>=1?0:2*(Math.acos(x)-x*Math.sqrt(1-x*x))/Math.PI;
function circular(q,area,R=24,N=512) {
  const radius=Math.sqrt(area/Math.PI), mu=-Math.log1p(-q);
  let sum=0;
  for(let i=0;i<N;i++) {
    const s=(i+.5)/N;
    sum+=s*overlap(s*radius/R)*Math.expm1(mu*overlap(s));
  }
  return 8*area*(1-q)**2*sum/(N*Math.PI*R*R);
}
function visual(f,net=true) {
  const t=f.mono?null:f.reversal?P.slidePrint(f):P.negativePrint(f,1);
  const at=n=>f.mono ? f.curves[0].dmin+n[0]*f.curves[0].range :
    V(f.reversal?t.through(n).map((v,i)=>v/P.D65[i]):t.through(n));
  const target=1+(net ? at(gray(f.reversal?1:0)) : 0);
  const level=x=>P.develop(f,null,gray(.18),x/Math.log10(2),0).D.map((d,i)=>(d-f.curves[i].dmin)/f.curves[i].range);
  let lo=-6,hi=8;
  for(let i=0;i<48;i++) {
    const x=(lo+hi)/2;
    if((at(level(x))<target)!==f.reversal)lo=x;else hi=x;
  }
  const n=level((lo+hi)/2);
  if(Math.abs(at(n)-target)>1e-6)throw Error(f.key+' sin cruce visual');
  const terms=[];
  for(let c=0;c<(f.mono?1:3);c++) {
    const a=n.slice(),b=n.slice();
    a[c]-=1e-5;b[c]+=1e-5;
    const slope=(at(b)-at(a))/2e-5;
    for(const m of parts(f,n[c],c))terms.push({...m,gain:m.w*slope});
  }
  return factor=>1000*Math.sqrt(terms.reduce((s,m)=>s+m.gain**2*circular(m.q,m.area*factor),0));
}
function calibration(f,anchor) {
  const predicted=visual(f);
  if(!anchor || anchor.diagnostico || anchor.aproximado)return {scale:1,v:predicted(1)};
  let lo=.01,hi=25;
  for(let j=0;j<36;j++) {
    const s=(lo+hi)/2;
    if(predicted(s)<anchor.valor)lo=s;else hi=s;
  }
  const scale=(lo+hi)/2;
  return {scale,v:predicted(scale)};
}
if(require.main===module) {
  const {train}=split();
  row(['película','anterior','discos','razón','ancla','tol','factorÁrea','conAncla','protocolo']);
  for(const key of keys) {
    const f=P.prepare(key), old=medir(key,f.stock,['rms.35mm'])['rms.35mm'].valor;
    const anchor=train.peliculas[key]?.objetivos['rms.35mm'];
    const before=visual(f)(1), {scale,v}=calibration(f,anchor);
    row([key,old,before,before/old,anchor?.valor,anchor?.tolerancia,scale,v,'1000sigmaD neta']);
  }
}
module.exports={circular,visual,calibration};
