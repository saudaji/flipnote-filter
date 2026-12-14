'use strict';

const { extraer, mide, fmt, azar } = require('./banco78.cjs');
const E = extraer('escaner', [
  [50,52,'DET_LONG'],[63,63,'const CFG'],[354,385,'function squareToQuad'],
  [509,519,'FOCAL_KEY'],[530,530,'cross3'],[693,769,'TORCH_FORZADA'],
  [991,1055,'function teselaPeriodo'],[1072,1226,'function fft2']
], 'squareToQuad,mapH,aspectOf,gainsOf,teselaPeriodo,teselaAzar,fft2,suaveDe,costura',
{Math,localStorage:{getItem:()=>null}});

// Proyectar un rectángulo 2×1 a distancia 4 con Ry(yaw) Rx(pitch).
function esquinas(yaw,pitch) {
  const a=yaw*Math.PI/180,b=pitch*Math.PI/180;
  return [[-1,-.5],[1,-.5],[1,.5],[-1,.5]].flatMap(([x,y])=>{
    const X=x*Math.cos(a)+y*Math.sin(a)*Math.sin(b), Y=y*Math.cos(b);
    const Z=4-x*Math.sin(a)+y*Math.cos(a)*Math.sin(b);
    return [500+800*X/Z,400+800*Y/Z];
  });
}
const dims=q=>E.aspectOf(q,1000,800);
for (const [yaw,pitch] of [[0,0],[30,20],[70,15]]) {
  const q=esquinas(yaw,pitch), base=dims(q);
  mide('C1 aspecto '+yaw,2,base.aspect);
  mide('C1 focal '+yaw,800,base.f);
  const cambios = q.flatMap((_,i)=>[-1,1].map(d=>{
    const moved=q.slice(); moved[i]+=d;
    const v=dims(moved);
    return [100*Math.abs(v.aspect/base.aspect-1),Math.abs(v.f-base.f),v.from];
  }));
  const peor=k=>Math.max(...cambios.map(v=>v[k]));
  const movida = q.slice(); movida[0]++;
  if (!yaw) mide('C1 esquina +1 px, |Δ%|',.25,100*Math.abs(dims(movida).aspect/base.aspect-1));
  console.log('# C1 giro, inclinación, fuente f, peor Δ% aspecto, Δf px, cambios de ruta',
    yaw,pitch,base.from,fmt(peor(0)),peor(1),cambios.filter(v=>v[2]!==base.from).length);
}
const singular = E.squareToQuad([0,0,1,0,1,1,1,1]);
console.log('# C1 elementos no finitos, esquina repetida',singular.filter(x=>!Number.isFinite(x)).length);

// Centro de un texel de cada tres. Una huella caja 3×1 cancelaría la señal alterna.
const H=E.squareToQuad([0,0,300,0,300,100,0,100]);
const map = (x,y)=>E.mapH(H,x/100,y/100);
mide('C2 Jxx',3,map(1,0)[0]-map(0,0)[0]);
mide('C2 Jyy',1,map(0,1)[1]-map(0,0)[1]);
const media = a=>a.reduce((v,w)=>v+w,0)/a.length;
const onda = x=>.5+.5*Math.cos((x-1.5)*2*Math.PI/3);
mide('C2 cresta remuestreada',1,media(Array.from({length:100},(_,i)=>onda(map(i+.5,.5)[0]))));
mide('C2 media de caja',.5,media([.5,1.5,2.5].map(onda)));

function pixels(n,fn) {
  const out=new Uint8ClampedArray(n*n*4);
  for(let i=0;i<n*n;++i) {
    const v=fn(i%n,Math.floor(i/n));
    out.set(Array.isArray(v)?[...v,255]:[v,v,v,255],4*i);
  }
  return out;
}
const gains=fn=>E.gainsOf(pixels(192,fn),192,192,[0,0,1,0,1,1,0,1]);
const plano=gains(()=>128);
mide('C3 gris plano',1,plano[0]);
mide('C3 gris en textura de ganancia',256/255,Math.round(plano[0]*255/2)*2/255);
const split=gains(x=>x<96?32:224);
mide('C3 ganancia máxima dos zonas',1.8,Math.max(...split),'≤');
console.log('# C3 mínima',fmt(Math.min(...split)));
mide('C3 razón lineal de 2 códigos proporcionales',4.595,(128/255)**2.2/(64/255)**2.2);

// Respuesta de la máscara de escaner.js 1233–1236 con detalle de fábrica.
const mask=[1+.405,...Array(4).fill(-.405/4)];
mide('C4 DC',1,mask.reduce((x,y)=>x+y,0));
mide('C4 damero',1.81,mask[0]-mask.slice(1).reduce((x,y)=>x+y,0));
mide('C4 ruido blanco',1.42,Math.hypot(...mask));
mide('C4 sobrepaso',.10125,mask[0]+3*mask[1]-1);

const t=E.teselaPeriodo(pixels(128,(x,y)=>128+50*Math.sin(x*Math.PI/4)+50*Math.cos(y*Math.PI/4)),128,128);
mide('C5 periodo elegido en x',88,t.w);
console.log('# C5 repeticiones en la tesela',t.w/8,t.h/8);
const n=256, rampa=Float32Array.from({length:n*n},(_,i)=>i%n), s=E.suaveDe(rampa,n);
mide('C5 salto residual rampa',.996,255-s[255]+s[0]);

// Comparar la primera DP con un camino general explícito en la misma rejilla.
const ov=8,other=3,err=(a,b)=>+(b===0?a!==2:b===2?a!==5:false);
const {run}=extraer('escaner',[[1020,1038,'const lo']], 'run',
  {ov,other,err,E:new Float32Array(ov*other),from:new Int8Array(ov*other)});
const cut=run(null);
mide('C5 coste DP restringida',1,cut.reduce((s,a,b)=>s+err(a,b),0),'≥');
mide('C5 coste camino libre',0,[[2,0],[2,1],[3,1],[4,1],[5,1],[5,2]].reduce((q,[a,b])=>q+err(a,b),0));

function resumen(img) {
  const hist=new Float64Array(256), radial=new Float64Array(182);
  const real=Float64Array.from({length:n*n},(_,i)=>img[4*i]), imag=new Float64Array(n*n);
  for(const v of real) hist[v]++;
  const rr=new Float64Array(n),ii=new Float64Array(n);
  for(const filas of [true,false]) for(let j=0;j<n;j++) {
    const ix=k=>filas?j*n+k:k*n+j;
    for(let k=0;k<n;k++) {rr[k]=real[ix(k)];ii[k]=imag[ix(k)];}
    E.fft2(rr,ii,n,false);
    for(let k=0;k<n;k++) {real[ix(k)]=rr[k];imag[ix(k)]=ii[k];}
  }
  for(let j=1;j<n*n;j++) {
    const x=j%n,y=j>>8;
    radial[Math.floor(Math.hypot(Math.min(x,n-x),Math.min(y,n-y)))]+=real[j]**2+imag[j]**2;
  }
  const total=radial.reduce((a,b)=>a+b,0);
  let q=0;
  return {cdf:hist.map(v=>(q+=v)/(n*n)),psd:radial.map(v=>v/total),varianza:total/n**4,borde:E.costura(img,n,n)};
}
const rng=azar(78), src=pixels(n,()=>96+Math.floor(65*rng())), base=resumen(src);
const liso=E.suaveDe(Float32Array.from({length:n*n},(_,i)=>src[4*i]),n);
const ps=pixels(n,(x,y)=>src[4*(y*n+x)]-liso[y*n+x]);
for (const [rama,img] of [['azar',E.teselaAzar(src,n,n).data],['P+S',ps]]) {
  const out=resumen(img);
  mide('C5 KS '+rama,.03,Math.max(...out.cdf.map((v,i)=>Math.abs(v-base.cdf[i]))),'≤');
  mide('C5 TV espectro radial '+rama,.05,out.psd.reduce((s,v,i)=>s+.5*Math.abs(v-base.psd[i]),0),'≤');
  console.log('# C5',rama,'varianzas y saltos relativos antes/después',fmt(base.varianza),fmt(out.varianza),base.borde.salto,out.borde.salto);
}

mide('C6 ambigüedad',0,.25*.8-.5*.4);
const color=gains(()=>[128,64,32]);
mide('C6 rango de ganancias',0,Math.max(...color)-Math.min(...color));
mide('C6 R/B',4,(128*color[0])/(32*color[2]));
