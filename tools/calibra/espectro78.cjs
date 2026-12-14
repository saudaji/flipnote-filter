'use strict';

// Extremos compatibles con el mismo RGB en la malla de FILM.
// Para cada terna independiente I se resuelve A_I^t y=c_I.
// Fuera de I los signos de c-A^t y fijan los extremos de la caja.
// Reponer las tres componentes faltantes y comprobar primal y dual.
const { mide, fmt } = require('./banco78.cjs');
const P = require('../../docs/film.js');
const dot = (a,b) => a.reduce((s,v,i)=>s+v*b[i],0);
const cross = ([a,b,c],[x,y,z]) => [b*z-c*y,c*x-a*z,a*y-b*x];
const see = P.viewer(P.D65);
const A = Array.from(P.LAM, (_,j)=>see(P.D65.map((v,i)=>i===j ? v : 0)));
const film = P.prepare('RETRATO400'), lamp = P.planck(film.stock.balance);
const C = film.stock.sens.map(s=>s.map((v,i)=>v*lamp[i]/dot(s,lamp)));
const n = A.length;
const g = (x,m,s) => Math.exp(-.5*((x-m)/s)**2);
const parches = {
  piel:x=>.1+.4/(1+Math.exp((590-x)/22))+.08*g(x,525,29),
  follaje:x=>.04+.24*g(x,545,28)+.26*g(x,715,18),
  cielo:x=>.08+.48*g(x,460,68),
  emision:x=>.04+.94*g(x,610,7)
};
const rgbDe = r => see(P.D65.map((v,i)=>v*r[i]));
function extremos(b,c) {
  let lo, hi;
  for (let i=0; i<n-2; i++) for (let j=i+1; j<n-1; j++) for (let k=j+1; k<n; k++) {
    const a = cross(A[j],A[k]), det = dot(a,A[i]);
    if (Math.abs(det)<1e-16) continue;
    const inv = [a,cross(A[k],A[i]),cross(A[i],A[j])];
    const y = a.map((_,h)=>(c[i]*inv[0][h]+c[j]*inv[1][h]+c[k]*inv[2][h])/det);
    for (const sign of [-1,1]) {
      if (sign<0 ? lo : hi) continue;
      const v = b.slice(), r = new Float64Array(n);
      let bound = dot(y,b);
      for (let l=0; l<n; l++) {
        const d = c[l]-(y[0]*A[l][0]+y[1]*A[l][1]+y[2]*A[l][2]);
        if (d*sign<=0) continue;
        bound += d;
        if (l===i || l===j || l===k) continue;
        r[l] = 1;
        for (let h=0; h<3; h++) v[h] -= A[l][h];
      }
      const f = inv.map(row=>dot(row,v)/det);
      if (f.some(t=>t<0 || t>1)) continue;
      [r[i],r[j],r[k]] = f;
      const value = dot(c,r);
      const error = Math.max(Math.abs(value-bound), ...rgbDe(r).map((x,h)=>Math.abs(x-b[h])));
      if (!(error < 1e-7)) throw Error('Certificado insuficiente');
      const cert = {value, error};
      if (sign===1) hi=cert; else lo=cert;
      if (lo && hi) return [lo,hi];
    }
  }
  throw Error('No se encontraron ambos certificados');
}
let gap=0, max=0;
for (const [nombre, fn] of Object.entries(parches)) {
  const rgb = rgbDe(P.LAM.map(fn)), nominal = P.upsample(rgb);
  console.log('#',nombre,'RGB lineal y extremos de la reconstrucción', [...rgb,Math.min(...nominal),Math.max(...nominal)].map(fmt).join(' '));
  for (const [h, c] of C.entries()) {
    const [lo,hi] = extremos(rgb,c), width=hi.value-lo.value;
    gap = Math.max(gap,lo.error,hi.error);
    max = Math.max(max,width);
    mide('A9 ' + nombre + ' ' + 'RGB'[h] + ' ancho', .1, width);
    console.log('# mín, modelo, máx, EV, brecha', [lo.value,dot(c,nominal),hi.value,Math.log2(hi.value/lo.value),Math.max(lo.error,hi.error)].map(fmt).join(' '));
  }
}
mide('A9 nulidad (certificados de rango 3)', 66, n-3);
mide('A9 peor residuo o brecha', 1e-7, gap,'<');
mide('A9 anchura máxima', .05, max, '>');
