'use strict';
// Contraprueba CPU de los operadores y contadores del fragmento F2.
// Las comparaciones de grano son antes de codificar a 8 bits.
const fs=require('node:fs'),path=require('node:path');
const {P,keys,mean,gray,f16,row,evidencia}=require('./banco83.cjs');
const {geometry,exact}=require('./geometria83.cjs');
const {pcg}=require('./nube83.cjs');
const {atN,densidades,parts,seeds,aggregate}=require('./booleano83.cjs');
const {combine,corr,moments,db,maxdb}=require('./estadistica83.cjs');
const half=x=>Math.sign(x)*f16(Math.abs(x));
function normal(x,y,seed,c) {
  const h=Math.imul(x,1597334677)^Math.imul(y,3812015801)^Math.imul(Math.floor(seed*1048576),747796405);
  const a=pcg(Math.imul(h^[107993,210533,363887][c],277803737));
  return Math.sqrt(-2*Math.log(((a&65535)+.5)/65536))*Math.cos(2*Math.PI*((a>>>16)+.5)/65536);
}
function germs(n,h,seed,c) {
  const a=new Float64Array((n+1)*(h+1));
  for(let y=0;y<=h;y++)for(let x=0;x<=n;x++)a[y*(n+1)+x]=normal(x,y,seed,c);
  return a;
}
function zAt(a,i,stride,t) {return (a[i]+t*(a[i+1]+a[i+stride]+t*a[i+1+stride]))/(1+t*t);}
function deviation(p,z) {return p[3]>0?p[0]*z+p[1]*(z*z-1)+p[2]:z<p[2]?p[0]:p[1];}
function field(n,seed,c,q,p) {
  const data=germs(n,n,seed,c), t=Math.abs(p[3])-1;
  return Float64Array.from({length:n*n},(_,i)=>P.clamp(q+deviation(p,zAt(data,i+Math.floor(i/n),n+1,t)),0,1));
}
function parameters(f,c,x,u,scale=P.grainArea(f)) {
  const cv=f.curves[c], q=P.clamp((cv.D(x)-cv.dmin)/cv.range,0,1);
  const j=Math.sqrt(.5*Math.min(q,1-q)),t=(q<.5?j:1-j)*(P.XN-1), k=Math.min(P.XN-2,Math.floor(t));
  const get=i=>P.boundedGrain(P.coverage(f,c,Math.fround(P.coverageExposure(cv,i)),u,scale)).map(half);
  const a=get(k),b=get(k+1),v=a.map((e,i)=>e+(b[i]-e)*(t-k));
  return Math.abs(v[3])<1 ? t-k<.5?a:b : v;
}
function edge(a,b,radius) {
  const x=Math.max(1e-6,radius>0?1-a:a), y=Math.max(1e-6,radius>0?1-b:b);
  return radius*.66120556*(x-x**.67906109*y**.32093891);
}
function through(stats,n,u,scale,film) {
  const q=stats.q;
  let p;
  if(film)p=parameters(film,1,atN(film,q,1),u,scale);
  else {
    const {variance:v,third:m,axial}=P.discMoments(q,1/u),sd=Math.sqrt(v),skew=m/sd**3;
    const b=Math.SQRT2*Math.sin(Math.asin(skew/Math.SQRT2/2)/3), r=axial/(v*(1-2*b*b));
    p=P.boundedGrain({average:q,sd,skew,b,neighbor:2*r/(1+Math.sqrt(1-4*r*r))}).map(half);
  }
  const count=stats.count||4;
  const fields=Array.from({length:count},(_,i)=>field(n,seeds[i%2]+16777213*(i>>1),1,q,p));
  const calc=combine(fields,n),a=stats.ref;
  return {calc,p,sd:calc.sd/a.sd-1,skew:calc.skew-a.skew,sign:Math.sign(a.skew)===Math.sign(calc.skew),
    worst:maxdb(calc.power,a.power),power:calc.power.map((z,i)=>db(z,a.power[i]))};
}
function areaReport(data,extra) {
  const out=[];
  for(const v of [...data.mc,...extra]) {
    const f=v.key==='disco'?null:P.prepare(v.key);
    const scale=v.scale||1, test=through(v,v.n,v.u,scale,f);
    out.push({key:v.key,q:v.q,scale,ref:v.ref,...test});
  }
  return out;
}
function integrated(q,p) {
  let m=0,v=0,s=0,k=0;
  for(let i=-320;i<=320;i++) {
    const z=i*.025, w=.025*Math.exp(-.5*z*z)/Math.sqrt(2*Math.PI), y=P.clamp(q+deviation(p,z),0,1)-q;
    m+=y*w;v+=y*y*w;s+=y**3*w;k+=y**4*w;
  }
  const sd=Math.sqrt(v-m*m),skew=(s-3*v*m+2*m**3)/sd**3;
  return {offset:m,sd,skew,kurt:(k-4*m*s+6*m*m*v-3*m**4)/sd**4-3};
}
function stress() {
  const high=geometry(12), results=[];
  for(const key of keys) {
    const f=P.prepare(key), scale=P.grainArea(f);
    if(f.mono)continue;
    for(const c of [0,1,2])for(const n of densidades)for(const {mm} of P.FORMATS.slice(2))for(const side of [1024,2560]) {
      const u=mm*1000/side;
      const reference=aggregate(f,u,n,c,high.coef,parts(f,n,c).map(p=>scale*p.area));
      const result=integrated(n,parameters(f,c,atN(f,n,c),u));
      results.push({key,c,n,u,reference,result,sd:result.sd/reference.sd-1,skew:result.skew-reference.skew,
        sign:Math.sign(result.skew)===Math.sign(reference.skew)});
    }
  }
  return results;
}
function summary(r) {
  const max=k=>r.reduce((a,b)=>Math.abs(a[k])>Math.abs(b[k])?a:b);
  return {n:r.length,maxSD:max('sd').sd,maxSkew:max('skew').skew,sign:r.filter(v=>!v.sign).length,
    maxDB:r[0].worst==null?null:max('worst').worst};
}
const load=name=>JSON.parse(fs.readFileSync(path.join(evidencia,'datos',name),'utf8'));
if(require.main===module) {
  const data=load('F2-MC.json'), extra=load('F2-extra.json');
  const rows=areaReport(data,[...extra,...load('F2-signo.json')]);
  row(['perfil','n','escala','μMC','μF2','σMC','σF2','errorσ','gMC','gF2','errorG','signo','κMC','κF2','ρMC','ρF2','máxDB',...Array.from({length:9},(_,i)=>'banda'+i)]);
  for(const v of rows)row([v.key,v.q,v.scale,v.ref.mean,v.calc.mean,v.ref.sd,v.calc.sd,v.sd,v.ref.skew,v.calc.skew,v.skew,v.sign,v.ref.kurt,v.calc.kurt,v.ref.rho,v.calc.rho,v.worst,...v.power]);
  console.error('MC',summary(rows));
  const all=stress();
  console.error('Cuadratura',summary(all));
  for(const s of all.filter(v=>!v.sign).slice(0,3))console.error(s.key,s.c,s.n,s.u,s.result.skew,s.reference.skew);
  const radius=1/Math.sqrt(Math.PI)/9.375;
  for(const entry of data.features) {
    const pred=[.1,.8].map((q,k)=>q+(entry.name==='barras'?2:1)*edge(q,k?.1:.8,radius));
    console.error(entry.name,entry.stats.length===2?entry.stats.map(s=>s.mean):entry.stats.slice(2,4).map(s=>s.mean),pred);
  }
}
module.exports={parameters,germs,normal,zAt,deviation,field,through,edge,stress,integrated,summary,areaReport,load};
