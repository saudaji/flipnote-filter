'use strict';
const assert=require('node:assert/strict');
const {P,keys,flags,row}=require('../tools/calibra/banco83.cjs');
const {terms,dot,target}=require('../tools/calibra/apertura83.cjs');
const {run,render}=require('../tools/calibra/grafica83.cjs');
const {measure}=require('../tools/calibra/textura83.cjs');
const all=Object.keys(P.F83),color=keys.filter(k=>P.STOCKS[k].kind!=='mono');
const scalar=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
// Recuperar la matriz completa de las diferencias de filas enviadas a la gráfica.
function checkMatrix(phase,sd,A){
  const d=Float32Array.from(phase),w=[9/16,3/16,3/16,1/16];
  const r=[sd,0,0,0].map((s,i)=>s+w[1]*d[i]+w[2]*d[i+4]+w[3]*d[i+8]);
  const T=[r,...[0,4,8].map(i=>r.map((x,j)=>x-d[i+j]))];
  let error=0;
  for(let i=0;i<4;i++){
    error=Math.max(error,Math.abs(scalar(w,T.map(v=>v[i]))-(i===0?sd:0)));
    for(let j=0;j<4;j++){
      const C=dot(A,A,(i&1)-(j&1),(i>>1)-(j>>1));
      error=Math.max(error,Math.abs(scalar(T[i],T[j])-C));
    }
  }
  return error;
}
function analytic(){
  let n=0,m=0,e=0,q=0;
  for(const names of [['grano'],all]){
    flags(names);
    for(const key of color) {
      const f=P.prepare(key);
      for(const fmt of P.FORMATS.slice(2))for(const [path,type] of [['paper','papel'],['scan','escaner'],['slide','pantalla']]){
        const {A,red,ph,r}=terms(f,fmt,type,key==='OCASO400'?.5:1);
        for(const w of [1024,1280,1920,2560]){
          const z=P.grainReader(f,fmt,w,path,false);
          m=Math.max(m,checkMatrix(z.phase,red.sd,A));
          e=Math.max(e,Math.abs(z.r-r),Math.abs(z.sd-target(ph,red,w)));
          if(w===1024||w===2560)q=Math.max(q,Math.abs(z.t/(1+z.t*z.t)-(w===1024?red:ph).rho));
          const y=P.grainReader(f,fmt,w,path,true);
          assert.ok([z.u,z.sd,z.theta,z.t,y.sd,y.t,y.theta].every(Number.isFinite));
          n++;
        }
      }
    }
  }
  flags([]);
  console.log({n,matrix:m,overlapAndSD:e,correlation:q});
  assert.ok(m<1e-6&&e<1e-6&&q<1e-6);
  assert.equal(P.colorGrain(),.5);
  for(const v of [-1,0,.25,.5,.75,1,2])assert.equal(P.colorGrain(v),P.clamp(v,0,1));
  P.colorGrain(.5);
}
function slope(){
  const {read,encode}=require('../tools/calibra/banco83.cjs'),{fy,inv}=require('../tools/calibra/apertura83.cjs');
  let error=0;
  function D(Y){
    if(Y>216/24389)return 1.31875*Math.sqrt(Math.sqrt(fy(Y)));
    return (108/841)*(Y<=.0031308?12.92:(1.055/2.4)*Y**(-7/12));
  }
  for(let i=1;i<2550;i++){
    const y=read(i/2550),t=fy(y),h=1e-7;
    const u=(encode(inv(t+h))-encode(inv(t-h)))/(2*h);
    error=Math.max(error,Math.abs(D(y)/u-1));
  }
  console.log({slope:D(read(22.68/255)),error});
  assert.ok(error<1e-6);
}
async function graphics(open){
  const before=await open('d4c12f9'),page=await open();
  let count=0;
  const opts={format:3,seed:3.08,grain:true};
  const eq=(a,b,msg)=>{assert.ok(a.equals(b),msg);count++};
  for(const stock of color){
    const o={...opts,stock};
    for(const mode of [1,2]){
      const args=[['grano'],{...o,mode}];
      eq(await render(before,...args),await render(page,...args),stock+' modo '+mode);
    }
    for(const names of [[],all.filter(k=>k!=='grano')]){
      const clean={...o,grain:false};
      eq(await render(page,names,clean),await render(page,[...names,'grano'],clean),stock+' desactivado');
    }
    const a=await render(page,['grano'],o);
    await page.evaluate(()=>B83.physics.colorGrain(.75));
    const b=await render(page,['grano'],o);
    if(stock==='OCASO400')assert.ok(!a.equals(b));
    else eq(a,b,stock+' no se cambia la dosis');
    await page.evaluate(()=>B83.physics.colorGrain(.5));
    eq(a,await render(page,['grano'],o),stock+' no se arrastra');
  }
  console.log({identidades:count});
  await before.close();
  const list=process.argv.includes('--todos')?color:['RETRATO400','OCASO400','VIVA50','CINE500T','CALIDO200'];
  let n=0,min=2,max=0;
  row(['stock','llaves','formato','ρ','σL','σab','razónY','razónL','razónab']);
  for(const stock of list)for(const names of [['grano'],all])for(const fmt of [2,3,4,5]){
    const {visor:v,reducida:r}=await measure(page,names,stock,fmt,[118,118,118],{seed:7.31},['visor','foto'],null,false);
    const y=r.y.sd/v.y.sd;
    row([stock,names.length,fmt,v.auto,v.l.sd,v.c,y,r.l.sd/v.l.sd,r.c/v.c]);
    assert.ok(y>=.95&&y<=1.05,stock+' '+fmt+' '+y);
    if(stock==='OCASO400'&&fmt===3)assert.ok(v.c/v.l.sd>.3&&v.c/v.l.sd<.55);
    min=Math.min(min,y);max=Math.max(max,y);n++;
  }
  console.log({n,min,max});
}
if(require.main===module){
  analytic();slope();
  if(process.argv.includes('--gpu'))run(graphics);
}
module.exports={checkMatrix,analytic,slope,graphics};
