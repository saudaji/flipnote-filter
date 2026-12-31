'use strict';
const {P,row,f16,flags,gray,encode}=require('./banco83.cjs');
const {camera}=require('./color83.cjs');
const {main}=require('./retorno83.cjs');
const {polar,impulse}=require('./cuadratura83.cjs');
const {cartesian}=require('./cartesiana83.cjs');
function point(plan) {
  const out=Array(3).fill(0),r=[.3,1,2.5].map(v=>Math.round(v*plan.R)+.5);
  for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++) {
    const {read}=impulse(plan,i+.5,j+.5);
    for(let k=0;k<3;k++)out[k]+=read(0,r[k],.5);
  }
  return out;
}
function disc(plan) {
  const xs=[0,46,52,120,150],data=xs.map(()=>[0,0,0]);
  // Disco blanco de radio 40 px en 480×320. Integrar la cobertura
  // antialias de los puntos de la entrada y la lectura en cada mip.
  const {h,taps}=plan;
  const pixels=new Map();
  for(const t of taps)if(!pixels.has(t.mip)) {
    const m=t.mip,buf=new Map();
    for(let j=-40;j<40;j++)for(let i=-40;i<40;i++) {
      let v=i*i+j*j<38*38?1:0;
      if(!v)for(let a=0;a<8;a++)for(let b=0;b<8;b++)if((i+(a+.5)/8)**2+(j+(b+.5)/8)**2<1600)v+=1/64;
      const l=Math.floor((i+240)/m)+1024*Math.floor((j+160)/m);
      buf.set(l,(buf.get(l)||0)+v/(m*m));
    }
    pixels.set(m,buf);
  }
  function sample(x,y,m) {
    const a=pixels.get(m),u=x/m-.5,v=y/m-.5,i=Math.floor(u),j=Math.floor(v),X=u-i,Y=v-j,l=i+j*1024;
    return (1-X)*(1-Y)*(a.get(l)||0)+X*(1-Y)*(a.get(l+1)||0)+(1-X)*Y*(a.get(l+1024)||0)+X*Y*(a.get(l+1025)||0);
  }
  for(let l=0;l<xs.length;l++) {
    const x=(240.5+xs[l])/h-.5,y=160.5/h-.5;
    for(const {x:dx,y:dy,mip:m,w} of taps)for(let j=Math.floor(y);j<=Math.floor(y)+1;j++)for(let i=Math.floor(x);i<=Math.floor(x)+1;i++) {
      const p=(1-Math.abs(x-i))*(1-Math.abs(y-j))*sample((i+.5)*h+dx,(j+.5)*h+dy,m);
      for(let c=0;c<3;c++)data[l][c]+=w[c]*p;
    }
  }
  return data.map((a,j)=>a.map((v,c)=>(j===0?1-plan.k[c]:0)+plan.k[c]*v));
}
function positive(cam,h) {
  const n=cam.film.stock.dir,cv=cam.film.curves,x=h.map(v=>Math.log10(Math.max(1e-6,v)));
  const first=x.map((v,c)=>f16(cam.at(v,c)));
  const y=x.map((v,c)=>v-n[c].reduce((s,b,j)=>s+b*(first[j]-cam.at(v,j))*cv[j].range,0));
  return cam.positive(y.map(cam.at));
}
function report(factory,stocks=main,names=['tablas','entrada','curvas','hombro']) {
  row(['stock','dentro','anillo','fuera','diferencia','Hroja','Hverde','Hazul','cercaR','cercaG','cercaB','lejosR','lejosG','lejosB','centroR','centroG','centroB','saltosR','≤0','R32','R128','R192','R224','R240','R250','R255']);
  const all=[];
  for(const key of stocks) {
    const cam=camera(key,names,true),f=cam.film;
    const micro=factory(P.FORMATS[0],f,1024),large=factory(P.FORMATS[3],f,480);
    const input=code=>P.developCode(f,null,gray(code/255)).H;
    const y=input(255),lp=h=>Math.log10(Math.max(.001,h));
    const p=point(micro).map(v=>lp(v*micro.k[0]*y[0]));
    const d=disc(large),exposed=(j,v=y)=>d[j].map((x,c)=>x*v[c]);
    const near=positive(cam,exposed(1)),far=positive(cam,exposed(4)),center=positive(cam,exposed(0));
    const ramp=Array.from({length:256},(_,i)=>positive(cam,exposed(1,input(i)))[0]);
    const delta=ramp.slice(1).map((v,i)=>(encode(v)-encode(ramp[i]))*255);
    row([key,...p,p[1]-p[0],...exposed(1).map(lp),...near,...far,...center,Math.max(...delta),delta.filter(x=>x<=0).length,...[32,128,192,224,240,250,255].map(i=>255*encode(ramp[i]))]);
    all.push({key,p,near,far,center,ramp});
  }
  flags([]);return all;
}
if(require.main===module)report(process.argv.includes('--cuadros')?cartesian:polar,process.argv.includes('--breve')?['CINE500T','RETRATO400']:main);
module.exports={point,disc,positive,report};
