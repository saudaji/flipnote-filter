'use strict';
// node tools/calibra/base80.cjs > bases.tsv
require('../../tests/lib/temporales.cjs');
const P = require('../../docs/film.js');
const gray = x => [x, x, x], mean = ([a,b,c]) => (a+b+c)/3;
const enc = x => 255 * P.clamp(x <= .0031308 ? x*12.92 : 1.055*x**(1/2.4)-.055, 0, 1);
const code = rgb => rgb.map(enc);
const y = ([r,g,b]) => .2126*r+.7152*g+.0722*b;
const lab = ([r,g,b]) => {
  const f = v => v > 216/24389 ? Math.cbrt(v) : 841/108*v+4/29;
  const Y = f(y([r,g,b]));
  const a = 500*(f((.4124564*r+.3575761*g+.1804375*b)/.95047)-Y);
  const z = 200*(Y-f((.0193339*r+.119192*g+.9503041*b)/1.08883));
  return [116*Y-16, Math.hypot(a,z), (Math.atan2(z,a)*180/Math.PI+360)%360];
};
const wedge = develop => {
  const steps = [-5,-4,-3,-2,-1,0,1,2].map(e => develop(gray(.18*2**e)));
  const l = steps.map(mean);
  return [Math.max(...steps.map((p,i) => (Math.max(...p)-Math.min(...p))/Math.max(.06,l[i]))),
    l[5], Math.log(l[6]/l[4])/Math.log(4), y(code(develop(gray(0)))), y(code(develop(gray(1))))];
};
const row = a => console.log(a.map(x => typeof x === 'number' ? +x.toFixed(6) : x).join('\t'));
module.exports = {P,gray,mean,enc,code,y,lab,wedge,row};
if (require.main !== module) return;

// Carta B2. La distancia mide el esfuerzo cromático antes de imponer el pie.
const S = v => { const t = P.clamp(v,0,1); return t*t*(3-2*t); };
const chart = [[87,139,183,33.10,262.54],[147,82,51,32.97,38.10],
  [70,103,151,36.62,280.13],[206,137,118,32.24,21.79]];
function score(develop, apply) {
  let dh = 0, dc = 0;
  const samples = [];
  for (const [r,g,b,c0,h0] of chart) {
    const [L,C,h] = lab(develop([r,g,b].map(v => (v/255)**2.2)));
    const c = (h+55)%360, F = S((h-183)/44)*S((323-h)/55), A = S(c/62)*S((144-c)/48);
    const m = apply ? S((C-4)/13)*S((L-7)/13)*S((97-L)/16) : 0;
    const w = S((L-34)/31), f = S((54-L)/16);
    const H = h+m*(24*F-(11+15*w)*A);
    const K = C*(1+m*(F*(.04+.17*f)+A*(-.02+.26*w)));
    dh += ((H-h0+540)%360-180)**2/4;
    dc += (K-c0)**2/4;
    samples.push(C,h);
  }
  return [Math.sqrt((dh/100+dc/25)/2), Math.sqrt(dh), ...samples];
}
row('id perfil tint gris gamma negro blanco D D_B2 hRMS_B2 C1 h1 C2 h2 C3 h3 C4 h4'.split(' '));
for (const key of Object.keys(P.STOCKS)) for (const calibracion of ['normal','fabrica']) {
  const f = P.prepare(key,{calibracion});
  if (f.mono) continue;
  const t = P.printTable(f,2);
  const dev = rgb => P.develop(f,t,rgb,0,.7).print;
  row([key,calibracion,...wedge(dev),score(dev,false)[0],...score(dev,true)]);
}
