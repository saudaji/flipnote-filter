'use strict';
// Reproducción aislada y sin otra cámara del par captado en captura.cjs.
// Si falta, FILM_CAPTURA83=par node tools/calibra/grafica83.cjs --prueba film-recorrido83.cjs
const assert=require('node:assert/strict'),fs=require('node:fs');
const {P,base,read,row}=require('../tools/calibra/banco83.cjs');
const {run,plates,unpack}=require('../tools/calibra/grafica83.cjs');
const {file,prepare}=require('../tools/calibra/horquilla83.cjs');
const {W,H,pair,scene}=require('../tools/calibra/lamina83.cjs');
const data=JSON.parse(fs.readFileSync(file,'utf8')),all=Object.keys(P.F83);
const off=names=>names.filter(k=>k!=='horquilla');
const differences=(a,b)=>{
  assert.equal(a.length,b.length);
  let n=0,peak=0;
  for(let i=0;i<a.length;i++)if(a[i]!==b[i]){
    n++;peak=Math.max(peak,Math.abs(a[i]-b[i]));
  }
  return [n,peak];
};
async function shot(page,names,control='',options={}){
  const r=await page.evaluate(args=>pareja83(args),{names,control,options,save:true});
  return {...r,pixels:unpack(r.bytes)};
}
function chart(d){
  const {lut}=d;
  const expose=gain=>{
    const map=Array.from({length:256},(_,i)=>{
      // Incidencia sRGB lineal, gris ligado al centro de la calibración.
      const x=gain*read(i/255)*lut[118]/read(118/255);
      const j=lut.findIndex(v=>v>=x);
      return j<0?255:j>0&&x-lut[j-1]<lut[j]-x?j-1:j;
    });
    return scene().map(v=>map[v]).toString('base64');
  };
  return {w:W,h:H,bright:expose(2),dark:expose(.5),lut};
}
function develop({w,h,bright,dark,lut,names}){
  const {from,read,pack,set}=B83;
  const hdr={dark:from(w,h,dark),bright:from(w,h,bright),lut:Float32Array.from(lut),gainDark:2,gainBright:.5};
  set(names);
  return pack(read(hdr.dark,{hdr,stock:'RETRATO400',format:3,grain:false}).data);
}
function strip(p){
  const {W,H}=data,span=256;
  const out=Buffer.alloc(span*H*3);
  for(let j=0;j<H;j++){
    const from=(j*W+(W-span)/2)*3;
    p.copy(out,j*span*3,from,from+span*3);
  }
  return out;
}
async function test(open){
  const page=await open(process.env.FILM_REF83||'actual');
  await page.evaluate(prepare,data);
  const a=await shot(page,off(all)),b=await shot(page,all);
  row(['caso','gris','luces','sombras','minΔ','máxΔ','cambios','pico']);
  row(['antes',...a.jpg.slice(0,5)]);
  row(['después',...b.jpg.slice(0,5),...differences(a.pixels,b.pixels)]);
  for(const control of ['protegida','mascara','misma','sRGB']){
    const x=await shot(page,off(all),control),y=await shot(page,all,control);
    row([control,...y.jpg.slice(0,5),...differences(x.pixels,y.pixels)]);
    assert.ok(x.pixels.equals(y.pixels),control);
  }
  const cold=await open(base);await cold.evaluate(prepare,data);
  const reference=await shot(cold,[]);await cold.close();
  for(const names of [[],['horquilla']]){
    const y=await shot(page,names);
    row([names.join('')||'apagado',...y.jpg.slice(0,5),...differences(reference.pixels,y.pixels)]);
    assert.ok(reference.pixels.equals(y.pixels));
  }
  const restored=await shot(page,off(all));
  assert.ok(a.pixels.equals(restored.pixels),'alternar en caliente');
  assert.equal(b.jpg[0],a.jpg[0]);
  assert.equal(b.jpg[1],a.jpg[1]);
  assert.ok(b.jpg[2]>=6&&b.jpg[2]>a.jpg[2]);
  if(process.argv.includes('--lamina')){
    const input=chart(data),picture=async names=>unpack(await page.evaluate(develop,{...input,names}));
    const x=await picture(off(all)),y=await picture(all);
    row(['carta',...differences(x,y)]);
    plates('F1-e',pair(x,y),2*W,H);
    plates('F1-e',pair(strip(a.pixels),strip(b.pixels),256,data.H),512,data.H,'pareja');
  }
}
if(require.main===module)run(test);
module.exports={chart,develop,shot,strip,differences};
