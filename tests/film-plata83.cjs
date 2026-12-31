'use strict';
const assert=require('node:assert/strict');
const {P,flags,base,gray}=require('../tools/calibra/banco83.cjs');
const {run,render}=require('../tools/calibra/grafica83.cjs');
const {sample,cases,stocks,key,graphics}=require('../tools/calibra/plata83.cjs');
const {all}=require('../tools/calibra/cartas83.cjs');
const {measure}=require('../tools/calibra/textura83.cjs');
const prior='61fe9c1';
function check(){
  for(const stock of stocks)for(const push of [-1,0,1,2])for(const filter of P.FILTERS.keys()){
    flags(all);
    const f=P.prepare(stock,{push,filter});
    assert.equal(P.lucesOf(f,1),null);
    assert.ok(!f.stock.edge);
    for(let c=0;c<3;c++){
      assert.deepEqual(f.E[c],f.E[0]);
      assert.equal(f.stock.halation.k[c],f.stock.halation.k[0]);
      for(let j=0;j<3;j++)assert.equal(f.stock.dir[c][j],c===j?f.stock.dir[0][0]:0);
      for(const x of [-2,0,1])assert.equal(f.curves[c].D(x),f.curves[0].D(x));
    }
    const exposure=code=>P.developCode(f,null,code).lift;
    assert.equal(exposure(gray(1)),8);
    for(const a of [[1,1,.4],[1,.7,.6],[.7,1,.4]])assert.equal(exposure(a),1);
    assert.equal(P.develop(f,null,gray(1)).lift,1);
  }
  let worst=0;
  for(const push of [-1,0,1,2])for(const {grade} of P.PAPERS.slice(0,3))for(const t of P.TONERS.keys()){
    function control(names){
      flags(names);
      const f=P.prepare(key,{push}),cv=f.curves[0],paper=P.monoPrint(f,grade,t);
      return x=>paper.print(gray((cv.D(x)-cv.dmin)/cv.range));
    }
    const initial=control([]),now=control(['curvas']);
    for(let i=-64;i<=64;i++){
      const a=initial(i/32),b=now(i/32);
      worst=Math.max(worst,...b.map((v,j)=>Math.abs(a[j]-v)));
    }
  }
  console.log('Error de la copia equivalente, lineal',worst);
  assert.ok(worst<1e-7);
  flags([]);
}
// Comparar una escena con bordes y textura en foto y visor, en la propia
// gráfica, sin codificación de imagen. Se leen las cuatro componentes.
function picture({stock,format,seed,w,mode,options,names}){
  const {set,canvas,read,pack}=B83;
  set(names);
  const h=w*3/4,p=canvas(w,h),ctx=p.getContext('2d'),g=ctx.createLinearGradient(0,0,w,h);
  g.addColorStop(0,'#132030');g.addColorStop(.45,'#e5c397');g.addColorStop(1,'#f0ffef');
  ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
  for(let i=1;i<51;i++){
    ctx.fillStyle=i%3===0?'white':i%3===1?'black':'#fd3391';
    ctx.fillRect(w/2-156+i*6,h/2-112,1+i%5,100+i*2);
  }
  const out=read(p,{stock,grain:true,format,live:w===1024,seed,mode,...options});
  const a=new Uint8Array(320*256*4);
  for(let y=0;y<256;y++){
    const k=((y+h/2-128)*w+w/2-160)*4;
    a.set(out.data.subarray(k,k+1280),1280*y);
  }
  return pack(a);
}
async function test(open){
  const basePage=await open(base),page=await open(process.argv.includes('--antes')?prior:'actual');
  const series=async(p,names)=>Object.fromEntries((await graphics(p,key,names,'control')).map(({k,v})=>[k,sample(v)]));
  const a=await series(basePage,[]),b=await series(page,cases.curvas);
  for(const label of ['foco','todo']){
    const c=await series(page,cases[label]);
    for(const k of ['piel','clara','media','oscura']){
      console.log(k,label,'paso y K6',a[k][1],a[k][13],b[k][1],b[k][13],c[k][1],c[k][13]);
      assert.ok(Math.abs(b[k][13])<=Math.abs(a[k][13])+.35&&b[k][1]<=a[k][1]+.35);
      assert.ok(Math.abs(c[k][13])<=.6&&c[k][1]<=2.5);
    }
    assert.ok(c.cuña[1]<=5);
  }
  const old=await open(prior);
  let err=0,changed=0,n=0,min=2,max=0,diff=0,dl=0;
  for(const stock of stocks){
    for(const w of [1024,2560])for(const [mode,options] of [[0,{}],[0,{acutancia:3,difusion:1,resplandor:4,toner:2}],[1,{}],[2,{}]]){
      const input={stock,w,format:3,mode,names:['grano'],options,seed:4.58};
      const buf=async q=>Buffer.from(await q.evaluate(picture,input),'base64');
      const x=await buf(old),y=await buf(page);
      if(mode)assert.ok(x.equals(y));
      let e=0;
      for(let i=0;i<x.length;i+=4){
        changed+=+(x[i]!==y[i]);e+=(x[i]-y[i])**2;n++;
      }
      err=Math.max(err,Math.sqrt(e*4/x.length));
    }
    for(const opts of [{},{acutancia:2,toner:1,difusion:2,resplandor:2},{live:true,filter:2,push:1}]) {
      const o={stock,grain:true,format:3,...opts};
      const ref=await render(basePage,[],o),now=await render(page,[],o);
      assert.ok(now.equals(ref),'fuga en frío '+stock);
      const c=await render(page,all,{...o,luces:0});
      assert.ok(c.equals(await render(page,all,{...o,luces:1})));
      assert.ok(ref.equals(await render(page,[],o)),'fuga en caliente '+stock);
    }
    for(const fmt of [2,3,4,5]){
      const read=p=>measure(p,all,stock,fmt,gray(118),{seed:7.31},['visor','foto'],null,false);
      const prev=await read(old),now=await read(page);
      for(const id of ['visor','foto','reducida']){
        diff=Math.max(diff,Math.abs(now[id].y.sd/prev[id].y.sd-1));
        dl=Math.max(dl,Math.abs(now[id].l.mean-prev[id].l.mean));
      }
      const r=now.reducida.y.sd/now.visor.y.sd;
      min=Math.min(min,r);max=Math.max(max,r);
    }
  }
  console.log({n,changed,err,min,max,diff,dl});
  assert.ok(err<1&&min>=.95&&max<=1.05&&diff<=.005&&dl<=.5);
}
if(require.main===module){
  if(!process.argv.includes('--antes'))check();
  if(process.argv.includes('--gpu'))run(test);
}
module.exports={check,test};
