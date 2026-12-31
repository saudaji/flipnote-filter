'use strict';
const assert = require('node:assert/strict'), vm = require('node:vm');
const {P,source,base,read,f16,gray,keys,row,de00} = require('../tools/calibra/banco83.cjs');
const opt = require('../docs/film-optica.js');
const captura = source('captura');
const tablas = vm.runInNewContext(captura.slice(captura.indexOf('  const SRGB_LUT'),captura.indexOf('  const genericInfo')) + ';({sRGB:SRGB_LUT,generica:GENERIC})');
for (const g of [2.2,2.4]) tablas['potencia'+g] = Float32Array.from(tablas.sRGB, (_,i)=>(i/255)**g);
function sube(ref, on) {
  const src = source('film',ref);
  const fragment = src.slice(src.indexOf('  let srgbCrf'), src.indexOf('  // Las semillas de un cuadro'));
  let saved;
  const G = {tex:{}}, gl = {activeTexture(){},bindTexture(){},pixelStorei(){},texImage2D(...args){ saved = args.at(-1); }};
  const upload = vm.runInNewContext(fragment + ';uploadCrf',{G,physics:P,F83:P.F83});
  if (P.F83) P.F83.entrada = on;
  return lut => { upload(gl,lut); return Array.from(saved,f16); };
}
const at = (a,x,k) => {
  const t = Math.sqrt(Math.min(1,x))*255, i = Math.min(254,Math.floor(t));
  return a[4*i+k] + (t-i)*(a[4*i+4+k]-a[4*i+k]) + Math.max(0,x-1);
};
function measure(ref,on) {
  const up = sube(ref,on), errors=[];
  const direct = Array.from({length:246},(_,i)=>{
    const c = (i+5)/255;
    return Math.log2((on && P.codeLight ? P.codeLight(c) : c**2.2)/read(c));
  });
  row([on?'F1':'base','directa',Math.min(...direct),Math.max(...direct),direct[0],direct[15],direct[113]]);
  errors.push(Math.max(...direct.map(Math.abs)));
  for(const [id,lut] of Object.entries(tablas)) {
    const a = up(lut);
    for(const k of [1,2]) {
      const e = direct.map((_,i)=>Math.log2(at(a,a[(i+5)*4],k)/read((i+5)/255)));
      errors.push(Math.max(...e.map(Math.abs)));
      row([on?'F1':'base',id+(k===1?'.g':'.b'),Math.min(...e),Math.max(...e),e[0],e[15],e[113]]);
      if (on) {
        assert.equal(at(a,0,k),0);
        assert.equal(at(a,1.5,k),1.5);
        for(let i=1;i<256;i++) assert.ok(a[4*i+k]>=a[4*i-4+k]);
      }
    }
  }
  return Math.max(...errors);
}
row(['caso','entrada','mín EV','máx EV','5','20','118']);
assert.ok(measure(base,false)>3);
assert.ok(measure(null,true)<=.02, 'exceso sobre 0,02 EV en 5…250');
assert.ok(Math.abs(de00([50,2.6772,-79.7751],[50,0,-82.7485])-2.0425)<.00005);
const up = sube(null,true);
assert.ok(up(new Float32Array(256)).every(Number.isFinite));
for (const key of keys) {
  const f=P.prepare(key), lu=P.lucesOf(f);
  for(let i=0;i<=255;i++) {
    const rgb=[i/255,.67*i/255,.14*i/255];
    const l=opt.sceneLinear(...rgb,lu,P.F83);
    const a=P.developCode(f,null,rgb);
    for(let k=0;k<3;k++) {
      const j=f.E[k].reduce((s,v,c)=>s+v*l[c],0);
      assert.ok(Math.abs(a.H[k]-Math.max(1e-6,j*P.cameraGain()/.18))<1e-10,key+' '+i);
    }
  }
  P.F83.entrada = false;
  const b=P.developCode(f,null,gray(118/255));
  P.F83.entrada = true;
  const a=P.developCode(f,null,gray(118/255));
  assert.ok(a.H.every((h,k)=>Math.abs(h-b.H[k])<1e-10));
}
P.F83.entrada=false;
console.log('OK · cuatro CRF, gris y óptica, 17 perfiles');
