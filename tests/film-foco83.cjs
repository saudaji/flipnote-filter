'use strict';
const assert=require('node:assert/strict');
const {P,flags,keys,gray,row,rampas,encode}=require('../tools/calibra/banco83.cjs');
const {camera}=require('../tools/calibra/color83.cjs');
const {sceneLinear}=require('../docs/film-optica.js');
const {positive,disc}=require('../tools/calibra/focos83.cjs');
const {kernel}=require('../tools/calibra/rayos83.cjs');
const {main}=require('../tools/calibra/retorno83.cjs');
let high=0,anchor=0,splice=0,without=0,red=0;
for(const key of keys)for(const entrada of [false,true]) {
  const names=entrada?['entrada','curvas','foco']:['foco'];
  flags(names);
  const f=P.prepare(key);
  for(const L of [0,.01,.3,.7,1]) {
    const lu=P.lucesOf(f,L);
    // La toma directa lleva silverLamp en plata incluso con LUCES a cero.
    // sceneLinear solo consume gain. La gráfica comprueba también source.
    const options={entrada,foco:!!lu?.lamp,plata:f.mono?{gain:P.silverLift}:null};
    assert.equal(!!lu?.foco,!!L&&f.stock.kind==='negative');
    let last=-1;
    for(let i=0;i<=255;i++) {
      const t=i/255;
      const inputs=[gray(t),[t,t*.85,t*.66],[t,t*.18,t*.29],[1,t,.8*t]];
      const z=P.developCode(f,null,inputs[0],0,L).H[0];
      assert.ok(z>=last,key);last=z;
      for(const rgb of inputs) {
        const a=P.developCode(f,null,rgb,0,L);
        const b=sceneLinear(...rgb,lu,options);
        const old=f.mono&&sceneLinear(...rgb,lu,{entrada,foco:true});
        const gain=P.cameraGain()/.18;
        for(let j=0;j<3;j++) {
          const H=Math.max(1e-6,f.E[j].reduce((s,v,c)=>s+v*b[c],0)*gain);
          high=Math.max(high,Math.abs(a.H[j]-H));
          if(old){
            const legacy=Math.max(1e-6,f.E[j].reduce((s,v,c)=>s+v*old[c],0)*gain);
            const gap=Math.abs(a.H[j]-legacy);
            without=Math.max(without,gap);
            if(rgb[0]===1&&!rgb[1]&&!rgb[2]){
              const e=f.E[j][0]*gain;
              assert.ok(Math.abs(gap-(Math.max(1e-6,8*e)-Math.max(1e-6,e)))<1e-10);
              red=Math.max(red,gap);
            }
          }
        }
        if(entrada)assert.deepEqual(sceneLinear(...rgb,lu,{...options,protegida:true}),rgb.map(P.codeLight));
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
row(['sin descriptor de plata, máximo y rojo puro',without,red]);
assert.ok(without>20&&red>1);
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

async function silver(open){
  const page=await open(process.env.FILM_REF83||'actual');
  const colors=[[255,0,0],[241,179,146],gray(118),gray(180),gray(220),gray(240),gray(255)];
  for(const names of [['foco'],Object.keys(P.F83)]){
    flags(names);
    for(const stock of keys.filter(k=>P.STOCKS[k].kind==='mono')){
      const film=P.prepare(stock);
      const values=await page.evaluate(({colors,names,stock})=>{
        const {canvas,read,film,set}=B83;
        set(names);
        const p=canvas(192,144),ctx=p.getContext('2d');
        return colors.map(rgb=>{
          ctx.fillStyle='rgb('+rgb.join(',')+')';ctx.fillRect(0,0,p.width,p.height);
          return [0,5].map(resplandor=>{
            const {data,w,h}=read(p,{stock,mode:2,resplandor,difusion:resplandor?2:0});
            if(film.state().optica.active!==!!resplandor)throw Error('ruta óptica');
            return data[4*(w*(h/2)+w/2)+1];
          });
        });
      },{colors,names,stock});
      let peak=0;
      for(const [i,c] of colors.entries()){
        const {H}=P.developCode(film,null,c.map(v=>v/255));
        const expected=255*P.clamp((Math.log10(H[1])+3)/6,0,1);
        peak=Math.max(peak,...values[i].map(v=>Math.abs(v-expected)));
      }
      const diff=Math.max(...values.map(([a,b])=>Math.abs(a-b)));
      row([stock,names.length===1?'sola':'todo',peak,diff,...values.flat()]);
      assert.ok(peak<.65&&diff<=1);
    }
  }
  flags([]);
}
if(process.argv.includes('--gpu'))require('../tools/calibra/grafica83.cjs').run(silver);
