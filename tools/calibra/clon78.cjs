'use strict';

const { extraer, mide, fmt, azar } = require('./banco78.cjs');
const P = require('../../docs/film.js');
const C = extraer('clon', [
  [59,60,'COLOR_FAR'],[64,122,'LIN'],[188,238,'function pixelGrid'],
  [350,534,'OT_M'],[604,624,'GLOW_FROM'],[645,783,'glowSource'],
  [990,1018,'const residual'],[1788,1821,'const CLONE'],
  [2337,2394,'const DIRS']
], 'ownColor,clones,cloneCurve,transport,otTarget,OT_N,spectrum,pixelGrid,residual,grainWeights,GRAIN_SEES,glowOf,distance,features');
const look = {mean:[0,0],chroma:.08,byLight:.4,absoluteTone:true,ot:'808080'.repeat(600)};
mide('B1 ownColor dominante',1,+C.ownColor({mean:[.06,0],chroma:.06}));
mide('B1 ownColor disperso',0,+C.ownColor(look));
let natural;
extraer('clon',[[60,60,'const clamp'],[1906,1910,'const natural']], 'cloned', {
  look, ownColor:C.ownColor, clones:C.clones, u:{uNatural:1}, gl:{uniform1f:(_,v)=>{natural=v;}}
});
mide('B1 peso original no emparejado',.95,natural);
const t = C.cloneCurve({cdf:Array(33).fill(.5)},new Float32Array(64).fill(1),new Uint8Array(256));
mide('B2 recorrido códigos',51,t[255]-t[0]);
mide('B2 descensos',0,t.filter((v,i)=>i && v<t[i-1]).length);
console.log('# B2 extremos, cardinal',t[0],t[255],new Set(t).size);

const rng = azar(78);
const scene = Float32Array.from({length:1800},(_,i)=>i%3 ? .24*(rng()-.5) : .1+.8*rng());
const table = C.transport(look,scene,600), knots=C.otTarget(look).knots;
mide('B3 direcciones',30,knots.length);
mide('B3 cuantiles',41,knots[0].length);
mide('B3 nodos',4096,table.length/3);
const byte = v=>Math.round(255*P.clamp(.5+v,0,1));
let jump=0;
for(let j=0;j<256;++j) {
  const o=3*(16*j+7);
  jump=Math.max(jump,Math.abs(byte(table[o])-byte(table[o+3])));
}
mide('B3 salto entre nodos a centrales, bytes',1,jump,'≥');
for (const n of [16,33]) {
  let err=0;
  for (let j=0; j<n-1; ++j) {
    const x=j/(n-1), y=(j+1)/(n-1);
    err=Math.max(err, .5*(x*x+y*y)-(.5*(x+y))**2);
  }
  mide('B3 interpolación t², '+n,n===16 ? 1/900 : 1/4096,err);
}
mide('B3 gaussiana isótropa L',4,Math.sqrt(.02**2*.08**2)/.02**2);

// Se aísla la prueba de Fourier, sin la puerta de paleta ni la detección de rejilla.
const N = 256, onda = (i,a) => .5+.2*(Math.cos(2*Math.PI*32.25*(i%N)/N)+a*Math.cos(2*Math.PI*32.25*Math.floor(i/N)/N));
const FINE={};
function screen(lum) {
  FINE.pow=C.spectrum(lum,N);
  return extraer('clon',[[60,60,'const clamp'],[895,967,'const pow']], 'screen',
    {N,FINE,perWidth:1,limited:false,pixel:0,period:0,Math}).screen;
}
for (const a of [0,.5]) {
  const r=screen(Float32Array.from({length:N*N},(_,i)=>onda(i,a)));
  mide('B4 frecuencia '+a,32.25,r.freq);
  mide('B4 tipo '+(a?'punto':'línea'),1,+(r.type===(a?'dot':'line')));
  console.log('# B4 ángulo rad',r.angle);
}
const gaussian = ()=>Math.sqrt(-2*Math.log(rng()))*Math.cos(2*Math.PI*rng());
const ruido = ()=>Float32Array.from({length:N*N},()=>.5+.01*gaussian());
let falsos=0;
for (let j=0;j<128;j++) falsos+=+(screen(ruido()).type!=='none');
mide('B4 falsas alarmas en 128',0,falsos);
const cuadricula = Float32Array.from({length:N*N},(_,i)=>.2+.6*(((i%N>>3)^(i>>11))&1));
console.log('# B4 cuadricula paso 8, detectado',C.pixelGrid(cuadricula,N)?.period ?? 'sin rejilla');

mide('B5 amplitud octava 1',.02,C.grainWeights(C.GRAIN_SEES.map(row=>row[0]*.02))[0]);
mide('B5 halo plano',0,+(!!C.glowOf(new Uint8Array(128*128*4).fill(128),128,128,0)));
const white=ruido(), resid=C.residual(white,N);
mide('B5 σ MAD blanco',.0106,resid.sd);
console.log('# B5 rho, σ redondeado a paso .04',fmt(resid.rho),fmt(C.residual(white.map(v=>.5+.04*Math.round((v-.5)/.04)),N).sd));

// Descriptores de control y una segunda comprobación a partir de imágenes RGB.
const descriptor = (value,texture,edge=0) => ({
  slices:Array(13).fill(new Float32Array(4096).fill(value)), texture, edge,
  bands:Array(10).fill(0), wedges:Array(12).fill(0)
});
const d=(a,b)=>C.distance(a,b).total;
const a=descriptor(0,0),b=descriptor(1,0),c=descriptor(1,1);
mide('B6 peso borde',.14,d(a,descriptor(0,0,.04)));
mide('B6 solo k, vector formal',0,d(b,c));
mide('B6 exceso triangular formal',.26,d(a,b)-d(a,c)-d(c,b));
const foto=(v,punto)=>{
  const data=new Uint8Array(128*128*4).fill(v);
  if (punto) data[0]=data[1]=data[2]=v+1;
  return C.features(data,128,false);
};
const A=foto(48),B=foto(210),D=foto(210,true);
console.log('# B6 RGB distancias AB,AD,DB y exceso', [d(A,B),d(A,D),d(D,B),d(A,B)-d(A,D)-d(D,B)].map(fmt).join(' '));

const film = extraer('clon-film',[[5,31,'flipFilmPhysics'],[153,156,'let stock'],[317,400,'SIZE']],
  'values,monochrome,colorTable',{flipFilmPhysics:P});
const v = film.values({ev:.4,format:2,push:2,grain:.5});
mide('B7 EV',1/3,v.ev);
mide('B7 claves adicionales',0,Object.keys(v).filter(k=>k!=='ev').length);
for (const paper of [1,3]) {
  let falla=0;
  try { film.colorTable(paper,{}); }
  catch (e) {
    if (e.name!=='TypeError' || !e.message.includes('cinePrint')) throw e;
    console.log('# B7',e.name,e.message);
    falla=1;
  }
  mide('B7 errores de tabla '+P.PAPERS[paper].name,+(paper===3),falla);
}
const mono=film.monochrome(1,0);
mide('B7 Δ máximo neutral B/N',0,Math.max(...Array.from({length:256},(_,i)=>Math.abs(mono[4*i]-i))));
