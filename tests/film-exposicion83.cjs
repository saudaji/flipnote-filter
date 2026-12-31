'use strict';
const assert=require('node:assert/strict');
const {P,keys,flags,gray,lab,encode,row,rampas}=require('../tools/calibra/banco83.cjs');
const {camera,compare}=require('../tools/calibra/color83.cjs');
const {W,H,scene,pair,jpeg,dest}=require('../tools/calibra/lamina83.cjs');
const evs=[0,1,2],pushes=[0,1,2];
function report(lut=false) {
  row(['perfil','EV','push','curvas','gris118','maxL*5:250','código','maxL*0:255','mediana00','peor00','piel1','piel2','piel3','retrocesosGris','retrocesosCielo','mesetasGris','mesetasCielo']);
  for(const key of keys)for(const push of pushes)for(const names of P.hasWedge(key,P.perfilDe(key))?[[],['curvas']]:[[]]) {
    const on=[...names,'entrada'];
    const material=camera(key,names,lut,{push});
    for(const ev of evs) {
      const cam=camera(key,names,lut,{ev,push},material);
      const get=which=>c=>{flags(which);return cam.pixel(c)};
      const a=get(names),b=get(on),r=compare(a,b);
      const d=rampas[0].map((rgb,c)=>({c,delta:lab(b(rgb))[0]-lab(a(rgb))[0]}));
      const largest=values=>values.reduce((u,v)=>Math.abs(u.delta)>Math.abs(v.delta)?u:v);
      const top=largest(d.slice(5,251)),all=largest(d);
      row([key,ev,push,names.length,r.dl,top.delta,top.c,all.delta,r.de,r.max,...r.h,...r.ramps.map(v=>v.neg),...r.ramps.map(v=>v.plateau)]);
      assert.ok(r.dl<=.5 && Number.isFinite(all.delta));
      for(const c of [5,10,20,30,50,80,118]) {
        flags(on);
        const f=cam.film,color=gray(c/255),y=P.developCode(f,null,color,ev);
        flags(names);
        const before=P.developCode(f,null,color,ev);
        for(let k=0;k<3;k++) {
          if(c===118)assert.ok(Math.abs(y.H[k]-before.H[k])<1e-10);
          if(before.H[k]>1e-6&&y.H[k]>1e-6) {
            const observed=y.H[k]/before.H[k];
            flags(on);const expected=P.cameraGain()*P.codeLight(c/255)/(c/255)**2.2;flags(names);
            assert.ok(Math.abs(observed/expected-1)<1e-10);
          }
        }
      }
    }
  }
  flags([]);
}
function picture(key,ev,push,name) {
  const input=scene(),cam=camera(key,[],true,{ev,push});
  function image(names) {
    flags(names);
    const seen=new Map(),out=Buffer.alloc(input.length);
    for(let i=0;i<out.length;i+=3) {
      const v=input.readUIntBE(i,3);
      if(!seen.has(v))seen.set(v,cam.pixel(Array.from(input.subarray(i,i+3))).map(x=>Math.round(255*encode(x))));
      out.set(seen.get(v),i);
    }
    return out;
  }
  const left=image([]),right=image(['entrada']);
  jpeg(pair(left,right),2*W,H,dest('F1-b',name+'.jpg'));
  flags([]);
}
// El falso color se usa como fotómetro. Evitar confundir la inversión
// de ganancia de cámara con la ganancia creativa posterior.
function meter() {
  const {source,f16,muestras,de00}=require('../tools/calibra/banco83.cjs'),src=source('captura');
  const arrays=require('node:vm').runInNewContext(src.slice(src.indexOf('  const SRGB_LUT'),src.indexOf('  const genericInfo'))+';({sRGB:SRGB_LUT,generica:GENERIC})');
  const mark=(c,y)=>c>=.985?'R':c>=.9||y>=.72?'A':y>=.145&&y<=.225?'V':y<=.015||c<=.06?'B':'-';
  flags(['entrada']);
  row(['CRF','EV-push','valor118','objetivo118','error_EV','cambiosNoClips','primerEjemplo']);
  for(const [key,lut] of Object.entries(arrays)) {
    const raw=new Float32Array(1024);
    P.cameraTable(lut,raw);
    const a=raw.map(f16);
    const inverse=x=>{
      const t=255*Math.sqrt(Math.min(1,x)),i=Math.min(254,Math.floor(t)),j=i*4+1;
      return a[j]+(t-i)*(a[j+4]-a[j])+Math.max(0,x-1);
    };
    for(const d of [-2,-1,0,1,2]) {
      const K=P.cameraGain(),m=2**d,diff=[];
      const y=c=>[inverse(a[c*4]*m),inverse(a[c*4])*m*K];
      for(let c=5;c<=250;c++) {
        const [x,z]=y(c),f=mark(c/255,x),g=mark(c/255,z);
        if(f!==g&&a[c*4]*m<1&&c/255<.9) diff.push(c+' '+f+'→'+g);
      }
      const [x,z]=y(118);
      row([key,d,x,z,Math.log2(x/z),diff.length,diff[0]||'']);
    }
  }
  for(const [key,ev,push,curvas] of [['CALIDO200',1,2,true],['VIVA50',2,0,false]]) {
    const names=curvas?['curvas']:[], cam=camera(key,names,true,{push,ev});
    const top=muestras.map(c=>{
      flags(names);const old=lab(cam.pixel(c));
      flags([...names,'entrada']);const after=lab(cam.pixel(c));
      return {c,de:de00(old,after)};
    }).sort((a,b)=>b.de-a.de)[0];
    row([key,ev,push,curvas,top.c,top.de]);
  }
  flags([]);
}
if(process.argv.includes('--medidor')) meter();
else if(process.argv.includes('--lamina')) {
  picture('RETRATO400',2,0,'lamina');
  picture('CINE500T',2,2,'cine');
}else report(process.argv.includes('--lut'));

