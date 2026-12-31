'use strict';
// Veredicto 05.1, valores RGB de entrada suministrados y gradientes sintéticos.
// Leer por separado el interior de cada nivel y la transición completa.
const assert=require('node:assert/strict');
const {row,base,lab,read,de00}=require('../tools/calibra/banco83.cjs');
const {pairs,ramps,key,prev,slope}=require('../tools/calibra/naranja83.cjs');
const {all}=require('../tools/calibra/cartas83.cjs');
const {run,render,plates}=require('../tools/calibra/grafica83.cjs');
const {pair}=require('../tools/calibra/lamina83.cjs');
const w=1008,h=576;
const series=['fijo1','fijo2','fijo3','fijo4','diago1','diago2'];
const mix=(a,b,f)=>a.map((v,c)=>v*(1-f)+b[c]*f);
function gradient(){
  const out=Buffer.alloc(3*w*h);
  for(let j=0;j<h;j++)for(let i=0;i<w;i++) {
    const u=i/(w-1),v=(j%64)/63,y=j>>6;
    let c;
    if(y<6){
      const d=ramps[series[y]],f=u*(d.length-1),k=Math.min(d.length-2,Math.floor(f));
      c=mix(d[k],d[k+1],f-k);
    }else{
      const X=2*(i%504)/504-1,Y=(j-480)/96,r=Math.hypot(X,Y*.75);
      const t=.5+.45*Math.sin(X*6+.8*Y)*Math.cos(Y*6-1.5*X);
      const e=i<504?mix(pairs[0],pairs[1],t):mix(pairs[2],pairs[3],t);
      const a=Math.max(0,Math.min(1,3.8-3*r)),b=Math.max(0,Math.min(1,2.2-6*r));
      c=mix(mix([58,25,36],e,a),[255,255,255],b);
    }
    out.set(c.map(Math.round),3*(j*w+i));
  }
  return out;
}
function average(out,x,y,rx=0,ry=0){
  const c=[0,0,0];
  for(let j=y-ry;j<=y+ry;j++)for(let i=x-rx;i<=x+rx;i++)
    for(let k=0;k<3;k++)c[k]+=out[3*(i+w*j)+k];
  return c.map(v=>v/((2*rx+1)*(2*ry+1)));
}
const color=c=>lab(c.map(v=>read(v/255)));
function report(stock,label,method,out,checks) {
  const center=average(out,252,480,3,3);
  for(const [i,id] of series.entries()){
    const n=ramps[id].length;
    const x=t=>Math.round(18+(w-37)*t/(n-1)),y=32+i*64;
    const per=Array.from({length:n},(_,j)=>average(out,x(j),y,3,12));
    const full=Array.from({length:w-16},(_,j)=>average(out,j+8,y,1,1));
    const a=slope(per),b=slope(full),d=de00(color(full[0]),color(full.at(-1)));
    const g=Math.abs(full[0][1]-full.at(-1)[1]);
    row([stock,label,method,id,...a,...b,d,g,...center]);
    if(checks&&stock===key){
      if(center.some(v=>v<248))checks.push([label,method,'blanco',...center]);
      if(i<4&&(a[0]>4||a[6]>1.5))checks.push([label,method,id,'nivel',...a]);
      if(b[0]>5||b[6]>2)checks.push([label,method,id,'3×3',...b]);
      if(i>=4&&g>20)checks.push([label,method,id,'verde',g]);
    }
  }
}
async function main(open) {
  const args=process.argv.slice(2),get=(k,d)=>args.find(t=>t.startsWith('--'+k+'='))?.slice(k.length+3)||d;
  const stems=['máx','i','máxG','i','mínY','máxY','máx00'];
  row(['perfil','grupo','lector','cuña',...stems,...stems.map(s=>s+'3×3'),'ΔE00extremos','ΔGextremos','focoR','focoG','focoB']);
  const check=[],src=gradient(),old=await open(prev),now=await open(get('ref','actual')),original=await open(base);
  for(const stock of get('stocks',key).split(','))for(const [method,opts] of [['normal',{}],['optica',{resplandor:3,difusion:2}]]) {
    const take=(page,names)=>render(page,names,{stock,...opts},src,w,h);
    const initial=await take(original,[]);
    report(stock,'base',method,initial);
    for(const [label,names] of [['sola',['foco']],['todo',all]]) {
      const p=await take(old,names),q=await take(now,names);
      report(stock,'previa-'+label,method,p);report(stock,label,method,q,check);
      if(args.includes('--lamina')&&stock===key) {
        const tag='naranja-'+method+'-'+label;
        plates('F6-e',pair(p,q,w,h),w*2,h,tag);
        if(method==='normal')plates('F6-e',pair(initial,q,w,h),w*2,h,tag+'-desde-base');
      }
    }
  }
  assert.deepEqual(check,[]);
}
if(require.main===module)run(main);
module.exports={report,gradient,average,w,h};
