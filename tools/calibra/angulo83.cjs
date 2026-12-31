'use strict';
// Fracción de una fuente que acaba al otro lado de un borde.
// Mantener la fase del impulso. Aproximar un borde extenso por una
// respuesta a impulso única supone invariancia por traslación.
const {P,flags,row,mean,median,base}=require('./banco83.cjs');
const {impulse}=require('./cuadratura83.cjs');
const {off,common}=require('./soporte83.cjs');
const {distribution,reference,old,compare}=require('./retorno83.cjs');
const {model,area,inject}=require('./retornocarta83.cjs');
const {colors}=require('./cartas83.cjs');
const {replay,details}=require('./salacarta83.cjs');
const {run}=require('./grafica83.cjs');
const w=24*48,h=Math.ceil(colors.length/24)*48,fmt=P.FORMATS[3];
const stocks=['CINE500T','CINE250D','RETRATO400'];
function law(stock){
  const film=P.prepare(stock),k=Math.max(...film.stock.halation.k);
  return reference(fmt,k/(1-k));
}
function laws(){
  for(const stock of stocks){
    const f=P.prepare(stock),origin=distribution(old(f,fmt));
    for(const [name,t] of [['común',model(stock,'comun')[0]],['razón',law(stock)]]){
      const d=distribution(t);
      row([stock,name,t.k,t.capacity,t.tau,d.m1,Math.sqrt(d.m2),d.cdf(1),d.cdf(1.5),1-d.cdf(2),1-d.cdf(3),1-d.cdf(16),1-d.sum,compare(origin,d).KS]);
    }
  }
}
async function ratio(open){
  const ref=await open(base),now=await open(process.env.FILM_REF83||'actual');
  row(['perfil','modelo','paso','parche','C0','C1','giro','DE','L0','L1','C0f','C1f','girof','DEf','L0f','L1f','ΔxR','ΔxG','ΔxB']);
  for(const stock of stocks){
    const ids=stock==='CINE500T'?[134,549]:stock==='CINE250D'?[549]:[98];
    const s={stock,points:ids,colors,names:off};
    const a=await ref.evaluate(replay,{...s,names:[]});
    const show=(b,label,step)=>{
      for(const [i,id] of ids.entries())row([stock,label,step,id,...details(a.rgb[i],b.rgb[i]),...details(a.raw[i],b.raw[i]),...b.H[i].map((q,c)=>6*(q-a.H[i][c]))]);
    };
    show(await now.evaluate(replay,s),'capas72',4);
    const t=law(stock);
    for(const step of process.argv.includes('--paso')?[4,1]:[4]){
      const k=area([t,t,t],step===1?18:26,8,step);
      row(['masa',stock,step,...k.z]);
      await now.evaluate(inject,{...k,ids,w,h,margin:48});
      let b;
      try{b=await now.evaluate(replay,s)}finally{await now.evaluate(()=>resetArea83())}
      show(b,'razón',step);
    }
  }
}
// Integral de un sombrero bilineal de semiancho uno sobre un semiplano.
// La proyección suma dos uniformes de anchura c y dos de anchura s.
function tent(x,c,s){
  if(x<=-c-s)return 0;
  if(x>=c+s)return 1;
  if(Math.min(c,s)<1e-6)return x<=0 ? .5*(1+x)**2:1-.5*(1-x)**2;
  let y=0;
  for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
    const a=x+i*c+j*s;
    if(a>0)y+=(i?1:-2)*(j?1:-2)*a**4;
  }
  return y/(24*c*c*s*s);
}
const N=96;
function mass(a,angle,R,h,sx,sy){
  const x=Math.cos(angle),y=Math.sin(angle),c=Math.abs(x),s=Math.abs(y),b=c+s;
  const d=R/(16*h),v=new Float64Array(N+1),base=new Float64Array(N+2);
  const {L,X0,Y0}=a;
  for(let j=0;j<L;j++)for(let i=0;i<L;i++){
    const z=a.a[0][j*L+i];
    if(!z)continue;
    const u=((X0+i*h-sx)*x+(Y0+j*h-sy)*y)/h;
    const start=Math.max(0,Math.ceil((u-b)/d));
    if(start>0){base[0]+=z;base[Math.min(start,N+1)]-=z;}
    for(let k=start;k<=N&&k*d<u+b;k++)v[k]+=z*tent(u-d*k,c,s);
  }
  let sum=0;
  for(let i=0;i<v.length;i++)v[i]+=sum+=base[i];
  return v;
}
function ideal(d){
  return Array.from({length:N+1},(_,k)=>{
    const t=k/16;let v=0;
    for(let j=0;j<d.radial.length;j++){
      const r=(j+.5)*d.step;
      if(r>t)v+=Math.acos(t/r)/Math.PI*d.radial[j];
    }
    return v;
  });
}
function projection(stock,factory=common,ref=model(stock,'comun')[0]){
  const plan=factory(fmt,P.prepare(stock),h,w),orig=ideal(distribution(ref)),scores=[];
  const biggest=[],average=[];
  for(let j=0;j<16;j++){
    const sx=.5+(j*37)%(64*plan.h),sy=.5+(j*53)%(64*plan.h);
    const z=impulse(plan,sx,sy);
    for(let i=0;i<24;i++){
      const m=mass(z,i*Math.PI/12,plan.R,plan.h,sx,sy);
      const e=orig.map((v,j)=>Math.abs(v-m[j]));
      biggest.push(Math.max(...e));average.push(mean(e));
      scores.push(m);
    }
  }
  for(let j=0;j<=N;j++){
    const s=scores.map(t=>t[j]),y=mean(s);
    row(['corte',stock,j/16,orig[j],y,Math.min(...s),Math.max(...s),mean(s.map(t=>Math.abs(t-orig[j])))]);
  }
  const totals=[median(biggest),Math.max(...biggest),mean(average),Math.max(...average)];
  row(['resumen',stock,...totals]);
  return totals;
}
if(require.main===module){
  flags(off);laws();
  if(process.argv.includes('--gpu'))run(ratio);
  else for(const stock of stocks)projection(stock);
}
module.exports={law,laws,ratio,tent,mass,ideal,projection};
