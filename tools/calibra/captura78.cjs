'use strict';

const { extraer, mide, fmt } = require('./banco78.cjs');
const P = require('../../docs/film.js');
const { fitResponse, SRGB_LUT } = extraer('captura', [
  [23,23,'const round'], [33,33,'METER_W'], [42,46,'SRGB_LUT'],
  [161,251,'function fitResponse'], [793,793,'blockOf']
], 'fitResponse,SRGB_LUT');
const code = v=>Math.round(255*(v<=.0031308 ? v*12.92 : 1.055*v**(1/2.4)-.055));
function horquilla(local, suave = false) {
  return [0,-.5,-1,-1.5].map(ev=>{
    const codes = Uint8Array.from({length:64*36},(_,i)=>{
      const c = suave ? 48 + (i%64)*3 : 48 + (i%16)*12, zona = local && i%64<16;
      return code(SRGB_LUT[c] * 2**(ev*(zona ? .6 : 1)));
    });
    const rgba = Uint8Array.from({length:4*codes.length},(_,i)=>i%4===3 ? 255 : codes[i>>2]);
    const sorted = codes.slice().sort();
    return {ev,codes,rgba,p10:sorted[230],p90:sorted[2073],stable:new Uint8Array(48).fill(1),
      innerRing:codes[suave ? 32 : 40],centerSpread:0};
  });
}
const inicial = fitResponse(horquilla(false,true));
mide('A8 fiable con rampa suave (null=0)',1,+!!inicial?.info.fiable);
const tomas = horquilla(false), r = fitResponse(tomas).info;
mide('A8 residuo EV',0,r.residuoZonaEV);
mide('A8 fiable',1,+r.fiable);
mide('A8 tres tomas rechazadas',1,+(fitResponse(tomas.slice(1))===null));
const local = fitResponse(horquilla(true))?.info;
console.log('# A8 tono local, fiable, residuo EV',local?.fiable,local?.residuoZonaEV);
const { measure } = extraer('film-acutancia', [[5,40,'radiusUm']], 'measure');
const data = Uint8Array.from({length:32*16*4},(_,i)=>{
  const x = (i>>2)%32;
  return i%4===3 ? 255 : code(x<15 ? .2 : x===15 ? .14 : x===16 ? .86 : .8);
});
mide('A8 lóbulo relativo',.1,measure({data,width:32,height:16}).fraction);

// Reloj sintético a intervalos conocidos. Sin inferir movimiento ni cadencia de un dispositivo.
const reloj = {period:0,seq:0}, S = {shutter:true};
// La preparación de las tablas y el shader pueden mover el bloque entero. Conservar sus anclas.
const filmLines = require('node:fs').readFileSync(require.resolve('../../docs/film.js'), 'utf8').split('\n');
const delta = filmLines.findIndex(line => line.includes('const PHOTO_CAP =')) + 1 - 2077;
const {shutterFor,gateAt,cineSlot} = extraer('film', [
  [2077,2077,'SHUTTER_MS'],[2115,2131,'function shutterFor'],[2139,2147,'CINE_MS'],[2171,2188,'GATE']
].map(([a,b,key]) => [a+delta,b+delta,key]), 'shutterFor,gateAt,cineSlot', {S,G:{float:true},camMode:'video',cameraClock:()=>reloj,clamp:P.clamp});
for (const hz of [30,60,20]) {
  S.shotAt = 0;
  reloj.period = 1000/hz;
  mide('A10 estela ideal px a '+hz, hz===20 ? 0 : 5, shutterFor(null,reloj.period).amount*240/hz);
}
const centro = j => Array.from({length:11},(_,i)=>5*((i+j)/11-.5)).reduce((x,y)=>x+y,0)/11;
mide('A10 sesgo máximo centro px',.2273,Math.abs(centro(0)));
let m=0, q=0, lag=0, prev=0;
const n=24000;
for (let j=0; j<n; j++) {
  const ev = gateAt((j+.01)*1000/24,P.FORMATS[0]).ev;
  m+=ev/n; q+=ev**2/n; lag+=ev*prev/n; prev=ev;
}
mide('A10 σ pulso S8 EV',.01155,Math.sqrt(q-m*m));
console.log('# A10 correlación lag 1',fmt((lag-m*m)/(q-m*m)));
const t0 = cineSlot(0).m;
let k;
for (let j=1; j<=211; ++j) k=cineSlot(j*1000/24).m;
mide('A10 segundos 211 pasos',8.7917,(k-t0)/24);
console.log('# A10 m en dos llamadas a 0 y 1 ms tras reinicio', cineSlot(10000).m,cineSlot(10001).m);

function cdf(n,p,c) {
  let t=(1-p)**n, s=t;
  for (let i=1; i<=c; i++) { t *= (n-i+1)/i*p/(1-p); s+=t; }
  return s;
}
mide('A11 18/30 bajo .60',.57,cdf(30,.60,18));
mide('A11 130/240 bajo .60',.04,cdf(240,.60,130));
mide('A11 130/240 bajo .50',.91,cdf(240,.50,130));
console.log('# A11 131/240 bajo .60 y 18/30 bajo .50',fmt(cdf(240,.60,131)),fmt(cdf(30,.50,18)));
