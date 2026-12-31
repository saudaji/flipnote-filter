'use strict';
// Comparación a la resolución de lectura. Las coordenadas de muestreo son
// píxeles de la imagen original. El radio óptico se expresa en esa escala.
const {P,row,median,mean}=require('./banco83.cjs');
const {main,fractions,reference,old,distribution,compare}=require('./retorno83.cjs');
const design=[
  [.55,4,.5],[.94,8,0],[1.24,20,.5],[1.66,16,0],[2.38,12,.5],[3.7,8,0],[6.5,8,.5],[32,4,0]
];
const refs=new Map();
function curves(fmt,k) {
  const id=fmt.base.n+':'+k;
  if(!refs.has(id))refs.set(id,k.map(v=>distribution(reference(fmt,v))));
  return refs.get(id);
}
const layout=(fmt,w,target=3)=>{
  const R=P.tirOf(fmt)*w/(fmt.mm*1000),level=Math.max(0,Math.round(Math.log2(R/target)));
  return {R,level,h:1<<level};
};
function polar(fmt,f,w,target=3,plan=design) {
  const k=fractions(f,fmt),d=curves(fmt,k), {R,level,h}=layout(fmt,w,target);
  let previous=0;
  const taps=[];
  for(const [limit,count,phase] of plan) {
    const start=Math.round(previous/d[0].step),end=Math.round(limit/d[0].step);
    const weights=[0,0,0];let total=0,distance=0;
    for(let i=start;i<end;i++)for(let c=0;c<3;c++) {
      const v=d[c].radial[i]/d[c].sum;
      weights[c]+=v;
      total+=v*k[c]; distance+=v*k[c]*(i+.5)*d[c].step;
    }
    const radius=R*distance/total, pitch=radius*2*Math.PI/count;
    const mip=2**Math.max(level,Math.round(Math.log2(pitch)));
    for(let i=0;i<count;i++){
      const angle=2*Math.PI*(i+phase)/count;
      taps.push({x:radius*Math.cos(angle),y:radius*Math.sin(angle),mip,w:weights.map(v=>v/count)});
    }
    previous=limit;
  }
  return {k,R,h,taps};
}
// Para un impulso en (sx,sy), un texel del mip contiene su energía/m².
// Proyectar cada muestra de la cuadratura con el sombrero bilineal.
function impulse(plan,sx=0,sy=0) {
  const {taps,h}=plan;
  const radius=Math.ceil(Math.max(...taps.map(t=>Math.hypot(t.x,t.y)+2*t.mip))/h)+3;
  const L=2*radius+1,a=[0,1,2].map(()=>new Float64Array(L*L));
  const box=(x,m)=>(Math.floor(x/m)+.5)*m;
  const X0=box(sx,h)-h*radius,Y0=box(sy,h)-h*radius;
  for(const {x,y,mip:m,w} of taps) {
    const u=(box(sx,m)-x-X0)/h,v=(box(sy,m)-y-Y0)/h,z=m/h;
    for(let j=Math.ceil(v-z);j<v+z;j++)for(let i=Math.ceil(u-z);i<u+z;i++){
      const p=(1-Math.abs(i-u)/z)*(1-Math.abs(j-v)/z)/(z*z);
      for(let c=0;c<3;c++)a[c][j*L+i]+=w[c]*p;
    }
  }
  function read(c,x,y) {
    const u=(x-X0)/h,v=(y-Y0)/h,i=Math.floor(u),j=Math.floor(v);
    if(i<0||i>=L-1||j<0||j>=L-1)return 0;
    const q=u-i,p=v-j,o=j*L+i;
    return ((a[c][o]*(1-q)+a[c][o+1]*q)*(1-p)+(a[c][o+L]*(1-q)+a[c][o+L+1]*q)*p)/(h*h);
  }
  return {a,L,X0,Y0,read};
}
function stats(plan,ref,phases=16) {
  const {R,h}=plan,B=128,N=12*B;
  const curve=[0,1,2].map(()=>new Float64Array(N+1));
  let error=0;
  const angles=48,az=[0,1,2].map(()=>new Float64Array(angles));
  for(let k=0;k<phases;k++) {
    const sx=.5+(k*37)%Math.max(1,64*h),sy=.5+(k*53)%Math.max(1,64*h);
    const {a,X0,Y0,read,L}=impulse(plan,sx,sy);
    for(let c=0;c<3;c++) {
      error=Math.max(error,Math.abs(1-a[c].reduce((p,v)=>p+v,0)));
      for(let i=0;i<angles;i++){
        const phi=2*Math.PI*i/angles;
        az[c][i]+=read(c,sx+1.2*R*Math.cos(phi),sy+1.2*R*Math.sin(phi));
      }
    }
    const fine=9;
    for(let j=0;j<L;j++)for(let i=0;i<L;i++) {
      const l=j*L+i;
      if(!a[0][l])continue;
      const x=X0+i*h-sx,y=Y0+j*h-sy;
      const radius=Math.hypot(x,y)/R;
      if(radius>13)continue;
      const n=radius<3?fine:2,wt=1/(phases*n**4);
      for(let dy=1-n;dy<n;dy++)for(let dx=1-n;dx<n;dx++) {
        const b=Math.round(Math.hypot(x+dx*h/n,y+dy*h/n)*B/R);
        if(b>N)continue;
        const mass=wt*(n-Math.abs(dx))*(n-Math.abs(dy));
        for(let c=0;c<3;c++)curve[c][b]+=mass*a[c][l];
      }
    }
  }
  return curve.map((data,c)=>{
    let KS=0,at=0,sum=0;
    for(let j=0;j<=N;j++){
      sum+=data[j];data[j]=sum;
      const dev=Math.abs(sum-ref[c].cdf((j+.5)/B));
      if(dev>KS){KS=dev;at=j/B}
    }
    const v=mean(az[c]),cv=Math.sqrt(mean(az[c].map(y=>(y-v)**2)))/v;
    return {error,KS,at,cv,data,B};
  });
}
function benchmark(factory=polar,all=false) {
  row(['stock','mm','w','c','R_px','paso','N','sumaError','KS','KSviejo','rPeor','CV','F1','F1.5','F3']);
  let ratios=[],ks=[];
  for(const ix of all?[0,1,2,3,4,5]:[3])for(const key of main)for(const w of all?[480,1024,2560]:[1024]) {
    const fmt=P.FORMATS[ix],f=P.prepare(key),d=curves(fmt,fractions(f,fmt));
    const oldD=distribution(old(f,fmt));
    const p=factory(fmt,f,w);
    const e=stats(p,d,all?8:16);
    e.forEach(({error,KS,at,cv,data,B},c)=>{
      const was=compare(oldD,d[c]).KS;
      row([key,fmt.mm,w,c,p.R,p.h,p.taps.length,error,KS,was,at,cv,data[B],data[B*1.5],data[3*B]]);
      ratios.push(KS/was);ks.push(KS);
    });
  }
  row(['resumen',median(ks),Math.max(...ks),median(ratios),Math.max(...ratios),ratios.filter(r=>r>1).length]);
}
if(require.main===module)benchmark(polar,process.argv.includes('--todos'));
module.exports={design,curves,layout,polar,impulse,stats,benchmark};
