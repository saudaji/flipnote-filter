'use strict';
// Comprobación de la ley común en el negativo y de la lectura de plata.
// Incluye tanto el signo inferido de realizaciones como la esperanza.
const assert=require('node:assert/strict');
const {P,flags,keys,row}=require('../tools/calibra/banco83.cjs');
const {densidades,atN,aggregate,parts,layer,seeds}=require('../tools/calibra/booleano83.cjs');
const {geometry}=require('../tools/calibra/geometria83.cjs');
const {parameters,field,integrated,summary}=require('../tools/calibra/grano83.cjs');
const {combine,maxdb}=require('../tools/calibra/estadistica83.cjs');
const {both}=require('../tools/calibra/negativo83.cjs');
const {run,render,plates,unpack}=require('../tools/calibra/grafica83.cjs');
const {scene,pair}=require('../tools/calibra/lamina83.cjs');
const {crop}=require('../tools/calibra/dosis83.cjs');
const all=Object.keys(P.F83),mono=keys.filter(k=>P.STOCKS[k].kind==='mono');
function compare(f,c,n,u,ref,a){
  const v={k:f.key,c,n,u,sd:a.sd/ref.sd-1,skew:a.skew-ref.skew,sign:Math.sign(a.skew)===Math.sign(ref.skew)};
  if(a.power)v.worst=maxdb(a.power,ref.power);
  row([f.key,c,n,u,ref.sd,a.sd,v.sd,ref.skew,a.skew,v.skew,v.sign,ref.kurt,a.kurt,v.worst]);
  return v;
}
function check(out,expect){
  const sum=summary(out);
  console.error(sum);
  for(const t of out.filter(v=>!v.sign).slice(0,12))console.error('signo muestral',t.k,t.c,t.n,t.u);
  assert.ok(Math.abs(sum.maxSD)<=.08&&Math.abs(sum.maxSkew)<=.15&&(sum.maxDB==null||sum.maxDB<=1.5));
  if(expect)assert.equal(sum.sign,0);
  return sum;
}
function analytic(){
  const out=[],g=geometry(12);
  for(const k of keys){
    const f=P.prepare(k),scale=P.grainArea(f);
    for(let c=0;c<3;c++)for(const n of densidades)for(const {mm} of P.FORMATS.slice(2))for(const w of [1024,2560]){
      const u=mm*1e3/w;
      const ref=aggregate(f,u,n,c,g.coef,parts(f,n,c).map(p=>p.area*scale));
      out.push(compare(f,c,n,u,ref,integrated(n,parameters(f,c,atN(f,n,c),u))));
    }
  }
  assert.equal(out.length,3672);
  check(out,true);
}
function sample(count=4,stock=mono,levels=densidades){
  const u=9.375,N=128,c=0,out=[];
  for(const key of stock){
    const f=P.prepare(key),scale=P.grainArea(f);
    for(const q of levels){
      const p=parameters(f,c,atN(f,q,c),u),a=[],b=[];
      for(let i=0;i<count;i++){
        const seed=seeds[i%2]+16777213*(i>>1);
        a.push(layer(f,N,u,q,seed,c,2,scale).out);
        b.push(field(N,seed,c,q,p));
      }
      out.push(compare(f,c,q,u,combine(a,N),combine(b,N)));
    }
  }
  check(out,false);
}
async function inspect(open){
  const current=await open(),prev=await open('f8ea771');
  const code=118,side=256,seed=4.078;
  let worst=0,pairs=0;
  for(const stock of mono){
    const f=P.prepare(stock),u=36e3/1024;
    const exposures=densidades.map(n=>atN(f,n,1)/Math.log10(2));
    const sample=await current.evaluate(both,{w:1024,h:768,side,names:all,stock,format:3,exposures,seed,live:true,push:0,code});
    for(const [r,g,b] of sample){
      assert.deepEqual(r,g);assert.deepEqual(g,b);
      const v=P.coverage(f,1,atN(f,r.q,1),u);
      worst=Math.max(worst,Math.abs(r.f[1]/v.sd-1));
      assert.equal(r.diff,0);
    }
  }
  assert.ok(worst<=.08);
  for(const stock of ['RETRATO400','VIVA50','OCASO400',...mono])for(const [mode,grain,format] of [[0,true,3],[1,true,2],[2,true,4],[0,false,3],[0,true,0],[1,true,1]]){
    const o={stock,seed,grain,format,mode};
    if(mono.includes(stock)&&mode<2&&grain&&format>=2)continue;
    const a=await render(prev,all,o),b=await render(current,all,o);
    assert.ok(a.equals(b),stock+' '+mode+' '+format);pairs++;
  }
  console.error({worst,pairs});
  if(!process.argv.includes('--lamina'))return;
  for(const [w,h]of [[1024,768],[2560,1920]]){
    const src=scene(w,h).toString('base64');
    for(const p of [prev,current])await p.evaluate(({w,h,src})=>B83.chart=B83.from(w,h,src),{w,h,src});
    for(const stock of mono)for(const names of [['grano'],all]){
      const options={w:200,h:112,zones:[[.247,.146],[.682,.163],[.337,.469],[.834,.495],[.241,.82],[.828,.851]],
        names,opts:{stock,seed:7.31,grain:true,paper:1,format:3,live:w===1024}};
      const a=unpack(await prev.evaluate(crop,options)),b=unpack(await current.evaluate(crop,options));
      const stem=w===1024&&stock==='BNCLASICO400'&&names===all?'lamina':stock.toLowerCase()+'-'+w+'-'+(names===all?'todo':'sola');
      plates('F2-c',pair(a,b,400,336),800,336,stem);
    }
  }
}
if(require.main===module){
  const opt=(key,d)=>process.argv.find(x=>x.startsWith('--'+key+'='))?.split('=')[1]||d;
  flags(all);
  if(process.argv.includes('--gpu'))run(inspect);
  else {
    row(['perfil','c','n','u','σref','σ','δσ','gref','g','Δg','signo','kref','k','picoDB']);
    if(process.argv.includes('--mc'))sample(+opt('repeticiones',4),opt('stocks',mono.join(',')).split(','),opt('n',densidades.join(',')).split(',').map(Number));
    else analytic();
  }
}
module.exports={inspect,sample,analytic};
