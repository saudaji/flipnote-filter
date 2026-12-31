'use strict';
const {P,flags,encode,row,gray,f16,rampas}=require('./banco83.cjs');
const {negs,steps,slopes,chans}=require('./pendiente83.cjs');
const {positive,disc}=require('./focos83.cjs');
const {kernel}=require('./rayos83.cjs');
const {main}=require('./retorno83.cjs');
const {camera}=require('./color83.cjs');
const {all}=require('./cartas83.cjs');
const peak=x=>Math.max(...x.map(Math.abs));
const jump=r=>peak(r.slice(1).map((v,i)=>v-r[i]));
const entry=key=>[...all.filter(v=>v!=='foco')];
function practice(key,on,luces=.7,lut=true,keep=null) {
  const names=on?entry(key):['tablas'];
  const cam=camera(key,names,lut,{luces},keep),f=cam.film;
  const ring=disc(kernel(P.FORMATS[3],f,480))[1],lu=cam.lu;
  const light=Array.from({length:256},(_,i)=>{
    const c=gray(i/255),b=P.codeLight(c[0]),r=P.developCode(f,null,c,0,luces);
    return {b,B:b*r.lift,H:r.H};
  });
  const direct=v=>{
    if(lut)return positive(cam,v.map(f16));
    const x=v.map(t=>Math.log10(Math.max(1e-6,t))),a=f.curves;
    const e=x.map((v,i)=>v-f.stock.dir[i].reduce((s,b,j)=>s+b*(a[j].D(x[j])-a[j].D(v)),0));
    return cam.positive(e.map((v,i)=>(a[i].D(v)-a[i].dmin)/a[i].range));
  };
  const neutral=light.map(t=>direct(t.H)),diffuse=light.map(t=>255*encode(positive(cam,t.H.map((x,i)=>x*ring[i]))[0]));
  function evaluate(fn) {
    const v=neutral.slice(),r=diffuse.slice(),H=light.map(t=>t.B);
    for(let i=0;i<256;i++){
      const t=light[i],B=fn(t.b,t.B,lu);
      if(t.B===B||t.B===0)continue;
      const a=t.H.map(x=>x*(B/t.B));
      H[i]=B;
      v[i]=direct(a);r[i]=255*encode(positive(cam,a.map((x,c)=>x*ring[c]))[0]);
    }
    const y=v.map(chans.Y),stepsy=slopes(y);
    const grad=stepsy.map(t=>Math.abs(t[0]));
    const delta=y.map((s,i)=>s-chans.Y(neutral[i]));
    const d=y.slice(1).map((s,i)=>s-y[i]),h=H.slice(1).map((s,i)=>s-H[i]);
    return {y,r,H,stepsy,grad,peak:peak(grad),bend:grad[5],ratio:jump(r)/jump(diffuse),change:peak(delta),max:jump(r),min:Math.min(...d),minH:Math.min(...h),end:y[255],step:peak(d)};
  }
  return {cam,evaluate,light,lu,ring};
}
const Bof=(lu,b)=>b<=lu.k?b:lu.k+(b-lu.k)/(1-(b-lu.k)/lu.w);
function power(beta=.8,p=2,fraction=1/3) {
  return (b,B,lu)=>{
    const s=1-(1-lu.k)*fraction;
    if(b<=s)return B;
    const A=Bof(lu,s),u=(B-A)/(8-A);
    return B+beta*(8-B)*u**p;
  };
}
function models() {
  const a={base:(b,B)=>B};
  for(const p of [2,1.5,1.25])for(const beta of [.8,.7,.6])a[p+'x'+beta]=power(beta,p);
  return a;
}
function details(table,keys=negs,lut=true) {
  row(['stock','etapa','ley','salto','razón','ΔYmax','pendMax','h6','máx','c6',...steps.map(h=>'h'+h)]);
  for(const key of keys)for(const both of [false,true]) {
    const situation=practice(key,both,.7,lut);
    for(const [name,variant] of Object.entries(table)){
      const a=situation.evaluate(variant);
      row([key,both?'todo':'sola',name,a.max,a.ratio,a.change,a.step,a.bend,a.peak,a.stepsy[5][1],...a.grad]);
    }
  }
  flags([]);
}
if(require.main===module){
  const stocks=process.argv.slice(2).filter(k=>!k.startsWith('--'));
  details(models(),stocks.length?stocks:negs,!process.argv.includes('--directa'));
}
module.exports={main,Bof,practice,models,details,power,peak,jump};
