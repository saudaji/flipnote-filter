'use strict';
// F10-c. La semirrecta de matiz puede rozar una cara completa de la pantalla.
// Doce aristas completas y tres series independientes del veredicto 05.2.
const assert=require('node:assert/strict');
const {P,read,encode,keys,lab,de00,flags,row}=require('../tools/calibra/banco83.cjs');
const {camera}=require('../tools/calibra/color83.cjs');
const {aristas}=require('../tools/calibra/transporte83.cjs');
const {slope}=require('../tools/calibra/naranja83.cjs');
const {run,render,plates}=require('../tools/calibra/grafica83.cjs');
const {pair}=require('../tools/calibra/lamina83.cjs');
const args=process.argv.slice(2);
const get=(key,fallback)=>args.find(a=>a.startsWith('--'+key+'='))?.slice(key.length+3)||fallback;
const which=get('llave','gama'),packs=Object.keys(P.F83);
const before=packs.filter(s=>s!==which),stocks=get('stocks','').split(',').filter(Boolean);
const colors=stocks.length?stocks:keys.filter(s=>!s.startsWith('BN'));
const groups={previa:[],sola:[which],sin:before,todo:[...before,which]};
const cases=[['CALLE400','0/255/B'],['CALIDO200','0/255/B'],['PURPURA400','0/G/255'],['PURPURA400','R/0/255']];
const bar=48,w=1024,h=bar*Object.keys(aristas).length;
function gradient(){
  const a=Buffer.alloc(3*w*h);
  for(const [j,v]of Object.values(aristas).entries())for(let i=0;i<w;i++){
    const c=v[i>>2];
    for(let y=0;y<bar;y++)a.set(c,3*(w*(j*bar+y)+i));
  }
  return a;
}
function lines(a){
  return Object.fromEntries(Object.keys(aristas).map((id,j)=>[id,Array.from({length:256},(_,i)=>{
    const c=[0,0,0];
    for(let y=12;y<36;y++)for(let x=0;x<4;x++)for(let k=0;k<3;k++)
      c[k]+=a[3*(w*(j*bar+y)+4*i+x)+k];
    return c.map(v=>v/96);
  })]));
}
function statistics(stock,how,label,curves){
  const out={};
  for(const [id,series]of Object.entries(curves)){
    const s=slope(series);
    const compare=(x,y)=>de00(lab(x.map(v=>read(v/255))),lab(y.map(v=>read(v/255))));
    const steps=series.slice(1).map((c,i)=>compare(c,series[i])),k=steps.indexOf(Math.max(...steps));
    assert.ok(s.every(Number.isFinite)&&Math.abs(steps[k]-s[6])<1e-8);
    row([stock,how,label,id,...s,k,...series[k],...series[k+1]]);
    out[id]=s[6];
  }
  return out;
}
function check(out){
  if(which!=='gama')return;
  const misses=[];
  for(const [stock,id]of cases)if(out[stock]){
    const z=out[stock],cut=stock==='PURPURA400'?z.sin[id]*.5:3;
    if(z.todo[id]>=cut)misses.push([stock,id,z.sin[id],z.todo[id],cut]);
  }
  const maximum=id=>Math.max(...Object.values(out).flatMap(c=>Object.values(c[id])));
  if(!stocks.length&&maximum('todo')>=.5*maximum('sin'))misses.push(['peor',maximum('sin'),maximum('todo')]);
  assert.deepEqual(misses,[]);
}
function minimum(){
  let seed=8351,error=0,count=0;
  function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  const sat=x=>P.clamp(x,0,1);
  for(let i=0;i<8192;i++){
    const o=[0,1,2].map(j=>i&(1<<j)?random():+(i>>(j+3)&1));
    const c=o.map(v=>i%8===0?v:i%8===1?random():v+2*random()-1);
    const p=P.inGamut(c,o),d=c.map((v,k)=>v-o[k]);
    if(c.every(v=>v>=0&&v<=1)){assert.deepEqual(p,c);count++}
    const slope=s=>d.reduce((value,x,k)=>{
      const y=o[k]+s*x;
      return value+x*(y-sat(y)+x*(s-1)/3);
    },0);
    let a=0,b=1;
    for(let j=0;j<56;j++){
      const m=(a+b)/2;
      if(slope(m)<0)a=m;else b=m;
    }
    for(let k=0;k<3;k++){
      assert.ok(p[k]>=0&&p[k]<=1);
      error=Math.max(error,Math.abs(p[k]-sat(o[k]+a*d[k])));
    }
  }
  console.log('8192 ternas, destinos legales idénticos',count,'error máximo',error);
  assert.ok(error<1e-12);
}
function cpu(lut){
  const out={};
  for(const stock of colors) {
    out[stock]={};
    for(const [label,names]of Object.entries(groups)){
      const cam=camera(stock,names,lut);
      const series=Object.fromEntries(Object.entries(aristas).map(([k,s])=>[k,s.map(c=>cam.pixel(c).map(v=>255*encode(v)))]));
      out[stock][label]=statistics(stock,lut?'lut':'directo',label,series);
    }
  }
  flags([]);
  check(out);
}
async function gpu(open){
  const p=await open(),src=gradient(),out={};
  for(const stock of colors){
    const images={};
    out[stock]={};
    for(const [label,names] of Object.entries(groups)){
      const a=images[label]=await render(p,names,{stock,grain:args.includes('--grano'),seed:7.31},src,w,h);
      out[stock][label]=statistics(stock,'Metal',label,lines(a));
    }
    const again=await render(p,[],{stock,grain:args.includes('--grano'),seed:7.31},src,w,h);
    assert.ok(again.equals(images.previa),'caché de '+stock);
    if(stock==='OCASO400'&&['gama','matiz'].includes(which)){
      assert.ok(images.previa.equals(images.sola));
      assert.ok(images.sin.equals(images.todo));
    }
    if(args.includes('--lamina')&&cases.some(([k])=>k===stock)){
      const tag=stock.toLowerCase()+(args.includes('--grano')?'-grano':'');
      const dir=get('id','F10-c');
      for(const [a,b]of [['previa','sola'],['sin','todo']]){
        plates(dir,pair(images[a],images[b],w,h),w*2,h,tag+'-'+b);
      }
    }
  }
  if(!args.includes('--grano'))check(out);
}
if(require.main===module&&args.includes('--minimo'))minimum();
else if(require.main===module){
  row(['perfil','lector','grupo','serie','máx','i','ΔG','iG','mínY','máxY','máx00','i00','R1','G1','B1','R2','G2','B2']);
  if(args.includes('--gpu'))run(gpu);
  else cpu(args.includes('--lut'));
}
module.exports={gradient,lines,statistics,check};
