'use strict';
const assert=require('node:assert/strict');
const {P,flags,keys,gray,row,rampas,encode}=require('../tools/calibra/banco83.cjs');
const {camera}=require('../tools/calibra/color83.cjs');
const {sceneLinear}=require('../docs/film-optica.js');
const {positive,disc}=require('../tools/calibra/focos83.cjs');
const {kernel}=require('../tools/calibra/rayos83.cjs');
const {main}=require('../tools/calibra/retorno83.cjs');
let high=0,anchor=0,splice=0;
for(const key of keys)for(const entrada of [false,true]) {
  const names=entrada?['entrada','curvas','foco']:['foco'];
  flags(names);
  const f=P.prepare(key);
  for(const L of [0,.01,.3,.7,1]) {
    const lu=P.lucesOf(f,L);
    assert.equal(!!lu?.foco,!!L&&f.stock.kind==='negative');
    let last=-1;
    for(let i=0;i<=255;i++) {
      const t=i/255;
      const inputs=[gray(t),[t,t*.85,t*.66],[t,t*.18,t*.29],[1,t,.8*t]];
      const z=P.developCode(f,null,inputs[0],0,L).H[0];
      assert.ok(z>=last,key);last=z;
      for(const rgb of inputs) {
        const a=P.developCode(f,null,rgb,0,L);
        const b=sceneLinear(...rgb,lu,{entrada,foco:true});
        const gain=P.cameraGain()/.18;
        for(let j=0;j<3;j++) {
          const H=Math.max(1e-6,f.E[j].reduce((s,v,c)=>s+v*b[c],0)*gain);
          high=Math.max(high,Math.abs(a.H[j]-H));
        }
        if(entrada)assert.deepEqual(sceneLinear(...rgb,lu,{entrada,foco:true,protegida:true}),rgb.map(P.codeLight));
      }
    }
    if(lu?.foco) {
      const s=lu.foco[0],eps=1e-6,y=x=>x*P.liftOf(lu,gray(x));
      splice=Math.max(splice,Math.abs(y(s+eps)-2*y(s)+y(s-eps))/eps);
      anchor=Math.max(anchor,Math.abs(y(1)-8));
      assert.equal(y(.18),.18);
    }
  }
}
row(['H óptica, blanco y salto de derivada',high,anchor,splice]);
assert.ok(high<1e-6&&anchor<1e-10&&splice<.001);
const base=['entrada','tablas','halo','curvas','hombro'];
for(const key of main) {
  const cam=camera(key,base,true),f=cam.film,profile=disc(kernel(P.FORMATS[3],f,480))[1];
  const ramp=names=>{
    flags(names);
    return rampas[0].map(code=>{
      const {H}=P.developCode(f,null,code.map(v=>v/255));
      return 255*encode(positive(cam,H.map((v,c)=>v*profile[c]))[0]);
    });
  };
  const a=ramp(base),b=ramp([...base,'foco']);
  const maximum=r=>Math.max(...r.slice(1).map((v,i)=>Math.abs(v-r[i])));
  assert.deepEqual(b.slice(0,225),a.slice(0,225));
  assert.ok(Math.abs(a[255]-b[255])<.001);
  row([key,maximum(a),maximum(b),maximum(b)/maximum(a),a[224],a[255]]);
  assert.ok(maximum(b)<.70*maximum(a));
}
flags([]);
console.log('OK empalme C¹, anclas, óptica y seis discos.');
