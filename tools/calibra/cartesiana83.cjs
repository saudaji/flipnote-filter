'use strict';
const {P}=require('./banco83.cjs');
const {fractions}=require('./retorno83.cjs');
const {curves,layout,benchmark}=require('./cuadratura83.cjs');
// Integración cartesiana en tres pasos de malla. Cada grupo de 2×2
// celdas se sustituye por una sola lectura bilineal en el centro de masa.
function cartesian(fmt,f,w) {
  const k=fractions(f,fmt),d=curves(fmt,k),{R,h}=layout(fmt,w),taps=[];
  const sums=[0,0,0];
  let last=0;
  for(const [stride,cap] of [[1,6],[4,4],[16,2]]) {
    const m=h*stride,limit=cap/2,F=16;
    for(let v=0;v<=limit;v++)for(let u=0;u<=limit;u++) {
      const weight=[0,0,0];let x=0,y=0,s=0;
      for(let i=(u?2*u-1:0);i<=2*u;i++)for(let j=(v?2*v-1:0);j<=2*v;j++) {
        for(let a=0;a<F;a++)for(let b=0;b<F;b++){
          const U=(i+(a+.5)/F-.5)*m,V=(j+(b+.5)/F-.5)*m;
          if(Math.max(Math.abs(U),Math.abs(V))<=last)continue;
          const bin=Math.floor(Math.hypot(U,V)/R/d[0].step);
          for(let c=0;c<3;c++) {
            const amount=m*m*(d[c].profile[bin]||0);
            x+=amount*k[c]*i;y+=amount*k[c]*j;s+=amount*k[c];
            weight[c]+=amount;
          }
        }
      }
      if(s<=0)continue;
      for(const i of u?[-1,1]:[1])for(const j of v?[-1,1]:[1]){
        taps.push({x:i*m*x/s,y:j*m*y/s,mip:m,w:weight.slice()});
        for(let c=0;c<3;c++)sums[c]+=weight[c];
      }
    }
    last=(cap+.5)*m;
  }
  for(const t of taps)t.w=t.w.map((a,c)=>a/sums[c]);
  return {k,R,h,taps};
}
if(require.main===module)benchmark(cartesian,process.argv.includes('--todos'));
module.exports={cartesian};
