'use strict';
// Réplica escalar de GRANO_COLOR para controlar la hipótesis del veredicto 00.
// Double en coordenadas y sumas. Las operaciones sobre los contadores sí son uint32.
const {P,keys,mean,luma,gray,row}=require('./banco83.cjs');
const {geometry}=require('./geometria83.cjs');
const {aggregate,atN,densidades}=require('./booleano83.cjs');
const {moments,combine,corr}=require('./estadistica83.cjs');
const I=Math.imul;
function pcg(n) {
  const t=I((n>>>((n>>>28)+4))^n,277803737);
  return t^t>>>22;
}
function sample(x,y,salt,sp,sk) {
  const h=I(x+131072,1597334677)^I(y+131072,3812015801)^I(Math.floor(salt*1009)+17,747796405);
  const a=pcg(I(h,277803737)), b=pcg(I(a,747796405)+2891336453);
  const u=P.clamp((a&0xffffff)/16777216,.0005,.9995),v=P.clamp((b&0xffffff)/16777216,.0005,.9995);
  const g=(1-sp)*Math.sqrt(-2*Math.log(u))*Math.cos(6.2831853*v)+sp*Math.log(u/(1-u))*.551329;
  return (g+sk*(g*g-1))/Math.sqrt(1+2*sk*sk);
}
function noise(x,y,r,angle,salt,sp,sk) {
  const a=P.clamp((r-.75)/.70,0,1), t=a*a*(3-2*a);
  let value=t<.999 ? (1-t)*sample(x,y,salt+37.3,sp,sk) : 0;
  if(t>.001) {
    const co=Math.cos(angle*Math.PI/180)/r,si=Math.sin(angle*Math.PI/180)/r;
    const X=co*(x+.5)+si*(y+.5), Y=co*(y+.5)-si*(x+.5);
    const z=(X+Y)*.36602540378,i=Math.floor(X+z),j=Math.floor(Y+z);
    const u=X-i+(i+j)*.21132486540,v=Y-j+(i+j)*.21132486540;
    let s=0,b=0;
    for(let k=0;k<3;k++) {
      const ix=k===2 || (k===1 && u>v) ? 1:0, iy=k-ix;
      const w=Math.max(.5-(u-ix+k*.2113248654)**2-(v-iy+k*.2113248654)**2,0)**2;
      s+=w*sample(i+ix,j+iy,salt,sp,sk);b+=w*w;
    }
    value+=t*s/Math.sqrt(Math.max(1e-6,b));
  }
  return value*r/Math.sqrt((t*t+(1-t)**2)*(r*r+P.NUBE.apertura));
}
function legacy(f,u,seed,n) {
  const {um,chispa:sp,sesgo}=P.cloudOf(f.stock), sk=f.reversal?-sesgo:sesgo;
  const [a,b,c]=um.map(r=>r/u),csf=P.csfOf(f.stock),tie=Math.sqrt(P.tieOf(f.stock));
  const z=Array.from({length:5},()=>new Float64Array(n*n));
  for(let y=0,i=0;y<n;y++) for(let x=0;x<n;x++,i++) {
    const o1=noise(x,y,a,7.5,seed+1.1,sp,sk),o2=noise(x,y,b,22.5,seed+17.7,sp*.85,sk*.7),o3=noise(x,y,c,37.5,seed+53.3,sp*.55,sk*.35);
    z[0][i]=tie*(.85*o1+.527*o2);
    z[1][i]=tie*P.NUBE.grueso*(.78*o2+.626*o3);
    const col=[noise(x,y,b*1.087,52.5,seed+109.1,sp*.5,0),noise(x,y,b*1.087,7.5,seed+151.3,sp*.5,0),noise(x,y,b*1.351,37.5,seed+193.7,sp*.4,0)];
    const Y=luma(col),ch=col.map((v,k)=>(v-Y)*csf[k===2?1:0]),L=luma(ch);
    for(let k=0;k<3;k++)z[k+2][i]=P.NUBE.color*(ch[k]-L);
  }
  const t=P.curveTable(f),scale=P.NUBE.fuerza/Math.sqrt(um[1]*P.NUBE.um);
  const coeff=(x,c)=>{
    const r=P.clamp((x-P.X0)/(P.X1-P.X0),0,1)*(P.XN-1);
    const i=Math.min(P.XN-2,Math.floor(r)),j=i*4+c,at=v=>scale*(v[j]+(v[j+4]-v[j])*(r-i));
    return [at(t.fine),at(t.coarse),at(t.noise)];
  };
  const sample=(level,c=1)=>{
    const [cf,cc,ca]=coeff(atN(f,level,c),c);
    return z[0].map((v,i)=>cf*v+cc*z[1][i]+ca*z[c+2][i]);
  };
  sample.at=(x,c,i)=>{
    const [cf,cc,ca]=coeff(x,c);
    return cf*z[0][i]+cc*z[1][i]+ca*z[c+2][i];
  };
  return sample;
}
function reference(n=128,u=9.375) {
  const {coef}=geometry(9);
  row(['perfil','n','σNube','σDisco','razón','razónEscalaGris','sesgoNube','sesgoDisco','ρRG','TIEpuro','ρYactual/indep']);
  for(const key of keys) {
    const f=P.prepare(key);
    if(f.mono)continue;
    const old=legacy(f,u,83,n), t=P.printTable(f,2);
    const mid=(f.grayAt(0)[1]-f.curves[1].dmin)/f.curves[1].range;
    const ref=aggregate(f,u,mid,1,coef).sd/moments(old(mid)).sd;
    for(const q of [mid,...densidades]) {
      const a=[0,1,2].map(k=>old(q,k)),stats=a.map(moments),g=stats[1],d=aggregate(f,u,q,1,coef);
      const slope=a.map((_,c)=>{
        const z=gray(q);
        z[c]+=1e-5;const v=luma(t.print(z));
        z[c]-=2e-5;return (v-luma(t.print(z)))/.00002;
      });
      const w=slope.map((v,k)=>v*stats[k].sd), sum=w.reduce((s,v)=>s+v,0), sd=Math.hypot(...w), tie=P.tieOf(f.stock);
      const Y=a[0].map((v,i)=>slope[0]*v+slope[1]*a[1][i]+slope[2]*a[2][i]);
      row([key,q,g.sd,d.sd,g.sd/d.sd,g.sd*ref/d.sd,g.skew,d.skew,corr(a[0],a[1]),Math.sqrt(tie*sum**2+(1-tie)*sd**2)/sd,moments(Y).sd/sd]);
    }
  }
}
if(require.main===module)reference();
module.exports={legacy,pcg,reference};
