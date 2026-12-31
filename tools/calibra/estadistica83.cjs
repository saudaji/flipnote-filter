'use strict';
// Espectro de Wiener de todos los puntos. Se sustrae solo el componente continuo.
const {mean}=require('./banco83.cjs');
function moments(data) {
  const m=mean(data);
  let a=0,b=0,c=0;
  for(let i=0;i<data.length;i++) {
    const v=data[i]-m,d=v*v;
    a+=d;b+=d*v;c+=d*d;
  }
  const n=data.length, sd=Math.sqrt(a/n);
  return {mean:m,sd,skew:b/n/sd**3,kurt:c/n/sd**4-3};
}
function corr(a,b,lag=0) {
  let s=0,t=0,st=0,ss=0,tt=0;
  const n=a.length-lag;
  for(let i=0;i<n;i++){
    const x=a[i],y=b[i+lag];s+=x;t+=y;ss+=x*x;tt+=y*y;st+=x*y;
  }
  return (n*st-s*t)/Math.sqrt((n*ss-s*s)*(n*tt-t*t));
}
function fft(a,b,n,o,d) {
  for(let i=1,j=0;i<n;i++) {
    let k=n>>1;
    for(;j&k;k>>=1)j^=k;
    j^=k;
    if(i<j) {
      const u=o+i*d,v=o+j*d;
      let t=a[u];a[u]=a[v];a[v]=t;
      t=b[u];b[u]=b[v];b[v]=t;
    }
  }
  for(let w=2;w<=n;w*=2) {
    const x=Math.cos(-2*Math.PI/w),y=Math.sin(-2*Math.PI/w);
    for(let i=0;i<n;i+=w) {
      let u=1,v=0;
      for(let k=0;k<w/2;k++) {
        const l=o+(i+k)*d,h=l+(w>>1)*d;
        const r=a[h]*u-b[h]*v,s=b[h]*u+a[h]*v;
        a[h]=a[l]-r; b[h]=b[l]-s; a[l]+=r; b[l]+=s;
        const t=u*x-v*y; v=u*y+v*x; u=t;
      }
    }
  }
}
function spectrum(data,n) {
  if(n&(n-1) || data.length!==n*n)throw Error('FFT cuadrada, potencia de dos');
  const a=Float64Array.from(data), b=new Float64Array(n*n);
  for(let i=0;i<n;i++)fft(a,b,n,i*n,1);
  for(let i=0;i<n;i++)fft(a,b,n,i,n);
  const radial=Array(9).fill(0), count=Array(9).fill(0);
  for(let i=1;i<n*n;i++) {
    const x=i%n,y=(i/n)|0;
    const r=Math.hypot(Math.min(x,n-x),Math.min(y,n-y))/n;
    const k=r>.5?8:Math.min(7,Math.floor(16*r));
    radial[k]+=(a[i]**2+b[i]**2)/(n*n);count[k]++;
  }
  return radial.map((v,k)=>v/count[k]);
}
function combine(fields,n) {
  const all=new Float64Array(n*n*fields.length), power=Array(9).fill(0);
  fields.forEach((field,k)=>{
    all.set(field,k*n*n);
    spectrum(field,n).forEach((v,i)=>power[i]+=v/fields.length);
  });
  return {...moments(all),rho:corr(all,all,1),power};
}
const db=(a,b)=>10*Math.log10(a/b);
const maxdb=(a,b)=>Math.max(...a.map((x,i)=>Math.abs(db(x,b[i]))));
module.exports={moments,corr,fft,spectrum,combine,db,maxdb};
