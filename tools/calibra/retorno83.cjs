'use strict';
// Referencia angular sin GPU. El reparto de energía por capa es un dato
// del perfil normal, mientras que el modelo angular es una hipótesis.
const {P,keys,row}=require('./banco83.cjs');
const main=keys.slice(0,6);
function fresnel(n,u) {
  const s=n*n*(1-u*u);
  if(s>=1)return 1;
  const c=Math.sqrt(1-s);
  return .5*(((n*u-c)/(n*u+c))**2+((u-n*c)/(u+n*c))**2);
}
function fractions(f,fmt) {
  const h=f.stock.halation;
  return h.k.map(v=>v*(fmt.base.pet&&h.ah&&h.ah!=='ahu'?P.HALO.pet:1));
}
function reference(fmt,k,params={}) {
  const {n,um}=fmt.base, rho=params.rho??fresnel(n,1),power=params.power??1;
  const R=2*um/Math.sqrt(n*n-1), u0=Math.sqrt(1-1/(n*n));
  const N=params.samples??4096,mu=new Float64Array(2*N),w=mu.slice(),r=mu.slice();
  for(let i=0;i<2*N;i++) {
    const j=i%N,t=(j+.5)/N,lo=i<N?0:u0,hi=i<N?u0:1;
    // Los nodos de arriba son más densos cerca del ángulo crítico.
    const u=lo+(hi-lo)*t*t;
    mu[i]=u;w[i]=2*t*(hi-lo)/N*(power+1)*u**power;r[i]=fresnel(n,u);
  }
  const energy=tau=>{
    let v=0;
    for(let i=0;i<mu.length;i++) {
      const a=r[i]*Math.exp(-tau/mu[i]);
      v+=w[i]*a*(1-rho)/(1-rho*a);
    }
    return v;
  };
  const capacity=energy(0);
  if(k>capacity)return {capacity,k};
  let lo=0,hi=16;
  for(let i=0;i<36;i++){
    const m=(lo+hi)/2;
    if(energy(m)>k)lo=m;else hi=m;
  }
  const tau=(lo+hi)/2;
  // Densidad por unidad de área en unidades de R_TIR².
  function density(x) {
    let v=0;
    for(let j=1,p=1;j<=16&&p>1e-14;j++,p*=rho) {
      const a=2*j*um/R, u=a/Math.hypot(x,a),t=fresnel(n,u)*Math.exp(-tau/u);
      v+=(1-rho)*p*t**j*(power+1)*u**(power+3)/(2*Math.PI*a*a);
    }
    return v/k;
  }
  return {n,um,R,tau,rho,power,u0,capacity,k,density,energy:energy(tau)};
}
function old(f,fmt) {
  const R=P.tirOf(fmt),a=P.innerOf(fmt)/R,b=a*P.HALO.outer,q=P.ringOf(f);
  const G=(x,t)=>Math.exp(-.5*(x/t)**2)/(2*Math.PI*t*t);
  const density=x=>(G(x,b)-q*G(x,a))/(1-q);
  return {R,density};
}
function distribution(model,step=1/512,end=32) {
  const N=Math.round(end/step),data=new Float64Array(N+1);
  const profile=new Float64Array(N),radial=new Float64Array(N);
  let sum=0,m2=0,m1=0,peak=0;
  for(let j=0;j<N;j++) {
    const x=(j+.5)*step;
    profile[j]=model.density(x);
    const r=2*Math.PI*x*step*profile[j];radial[j]=r;
    sum+=r;m2+=r*x*x;m1+=r*x;
    data[j+1]=sum;
    if(profile[j]>profile[peak])peak=j;
  }
  const cdf=t=>data[Math.min(N,Math.round(t/step))],prob=p=>data.findIndex(v=>v>p)*step;
  const insideDisk=(center,radius)=>{
    let gain=0;
    for(let i=0;i<N;i++) {
      const r=(i+.5)*step;
      if(center+r<radius)gain+=radial[i];
      else if(Math.abs(center-r)<radius)gain+=radial[i]*Math.acos(Math.min(1,Math.max(-1,(center*center+r*r-radius*radius)/(2*center*r))))/Math.PI;
    }
    return gain;
  };
  return {data,radial,profile,sum,peak:(peak+.5)*step,m2,m1,step,cdf,prob,insideDisk};
}
function compare(curve,ref) {
  let KS=0,tv=0,mse=0;
  for(let j=0;j<ref.radial.length;j++) {
    KS=Math.max(KS,Math.abs(ref.data[j]-curve.data[j]));
    tv+=Math.abs(ref.radial[j]-curve.radial[j]);
    mse+=(curve.profile[j]-ref.profile[j])**2*(j+.5)*2*Math.PI*ref.step**2;
  }
  return {KS,tv:tv*.5,rms:Math.sqrt(mse)};
}
function report(all) {
  row(['stock','mm','c','R µm','F0','k','τ','energía','masa32','pico/R','mediana/R','media/R','F1','F1.5','cola3','F1.5anterior','KS','VT','error2','disco46','disco46previo']);
  const cache=new Map();
  for(const key of main)for(const fmt of all?P.FORMATS:[P.FORMATS[3]]) {
    const f=P.prepare(key),b=distribution(old(f,fmt));
    const k=fractions(f,fmt),u=fmt.mm*1000/480/P.tirOf(fmt);
    for(let c=0;c<3;c++) {
      const id=fmt.base.n+':'+k[c];
      if(!cache.has(id)) {
        const m=reference(fmt,k[c]);
        cache.set(id,[m,distribution(m)]);
      }
      const [a,d]=cache.get(id),err=compare(b,d);
      row([key,fmt.mm,c,P.tirOf(fmt),a.rho,k[c],a.tau,a.energy,d.sum,d.peak,d.prob(.5),d.m1,d.cdf(1),d.cdf(1.5),1-d.cdf(3),b.cdf(1.5),err.KS,err.tv,err.rms,d.insideDisk(46*u,40*u),b.insideDisk(46*u,40*u)]);
    }
  }
}
if(require.main===module) {
  if(process.argv.includes('--sensibilidad')) {
    row(['n','ρ','exponente','k','capacidad','τ','masa','mediana','cola3']);
    for(const fmt of [P.FORMATS[3],P.FORMATS[5]])for(const rho of [0,undefined,.25])for(const power of [0,1,3]) {
      const a=reference(fmt,.28,{rho,power}),d=a.density&&distribution(a);
      row([fmt.base.n,a.rho??rho,power,a.k,a.capacity,a.tau,d?.sum,d?.prob(.5),d?1-d.cdf(3):'']);
    }
  }else report(process.argv.includes('--todos'));
}
module.exports={main,fractions,fresnel,reference,old,distribution,compare};
