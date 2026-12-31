'use strict';
// Patrones y regla comunes a las mediciones del 83. Node, sin arrancar la cámara.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '../..'), evidencia = path.resolve(root, '../evidencia');
const base = '434649d';
function source(name, ref) {
  return ref ? execFileSync('git', ['show', ref + ':docs/' + name + '.js'], {cwd:root,encoding:'utf8'})
    : fs.readFileSync(path.join(root,'docs',name+'.js'),'utf8');
}
function engine(ref) {
  const module = {exports:{}};
  vm.runInNewContext(source('film',ref),{module});
  return module.exports;
}
const ref83=process.env.FILM_REF83;
if(ref83&&!/^[0-9a-f]{7,40}$/.test(ref83))throw Error('Se requiere una revisión local');
const P=ref83?engine(ref83):require('../../docs/film.js');
const read = c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
const encode = x => P.clamp(x <= .0031308 ? 12.92*x : 1.055*x**(1/2.4) - .055, 0, 1);
const unhalf = h => h < 1024 ? h * 2**-24 : (1024+(h&1023)) * 2**((h>>10)-25);
const f16 = v => unhalf(P.toHalf(v));
const gray = c => [c,c,c];
const mean = a => a.reduce((u,v)=>u+v,0)/a.length;
const median = a => {
  const b = [...a].sort((x,y)=>x-y), m = b.length >> 1;
  return b.length%2 ? b[m] : .5*(b[m-1]+b[m]);
};
const luma = ([r,g,b]) => .2126*r + .7152*g + .0722*b;
function lab([r,g,b]) {
  const f = v => v > 216/24389 ? Math.cbrt(v) : 841*v/108 + 4/29;
  const x = f((.4124564*r+.3575761*g+.1804375*b)/.95047);
  const y = f(.2126729*r+.7151522*g+.072175*b);
  const z = f((.0193339*r+.119192*g+.9503041*b)/1.08883);
  return [116*y-16,500*(x-y),200*(y-z)];
}
const chroma = ([,a,b]) => Math.hypot(a,b);
const hue = ([,a,b]) => (Math.atan2(b,a)*180/Math.PI+360)%360;
const turn = (a,b) => Math.abs((a-b+540)%360-180);
// ΔE00, iluminante D65 y tres pesos unitarios, ángulos en grados.
function de00([l1,a1,b1],[l2,a2,b2]) {
  const deg = Math.PI/180, ratio = c => Math.sqrt(c**7/(c**7+25**7));
  const g = .5*(1-ratio((Math.hypot(a1,b1)+Math.hypot(a2,b2))/2));
  const v1 = [l1,a1*(1+g),b1], v2 = [l2,a2*(1+g),b2];
  const c1 = chroma(v1), c2 = chroma(v2), h1 = hue(v1), h2 = hue(v2);
  const d = h2-h1, achromatic = c1*c2 === 0;
  const dh = achromatic ? 0 : d>180 ? d-360 : d< -180 ? d+360 : d;
  const h = achromatic ? h1+h2 : (h1+h2+(Math.abs(d)<=180 ? 0 : h1+h2<360 ? 360 : -360))/2;
  const c = (c1+c2)/2, l = ((l1+l2)/2-50)**2, cos = v => Math.cos(v*deg);
  const t = 1-.17*cos(h-30)+.24*cos(2*h)+.32*cos(3*h+6)-.20*cos(4*h-63);
  const L = (l2-l1)/(1+.015*l/Math.sqrt(20+l)), C = (c2-c1)/(1+.045*c);
  const H = 2*Math.sqrt(c1*c2)*Math.sin(.5*dh*deg)/(1+.015*c*t);
  const rt = -2*ratio(c)*Math.sin(60*deg*Math.exp(-(((h-275)/25)**2)));
  return Math.sqrt(L*L+C*C+H*H+rt*C*H);
}
const piel = [[194,150,130],[156,116,95],[115,82,68]];
const film = [[175,54,60],[70,148,73],[56,61,150],[231,199,31],[187,86,149],piel[0],piel[2],[87,108,67],[214,126,44],[98,122,157]];
const vertices = [[255,0,0],[0,255,0],[0,0,255],[0,255,255],[255,0,255],[255,255,0]];
const carta24 = [[115,82,68],[194,150,130],[98,122,157],[87,108,67],[133,128,177],[103,189,170],
 [214,126,44],[80,91,166],[193,90,99],[94,60,108],[157,188,64],[224,163,46],
 [56,61,150],[70,148,73],[175,54,60],[231,199,31],[187,86,149],[8,133,161],
 ...[243,200,160,122,85,52].map(gray)];
const cartas = {film,vertices,carta24,piel};
const muestras = [...new Map(Object.values(cartas).flat().map(c=>[c.join(),c])).values()];
const rampas = [gray, c=>[.62*c,.78*c,c]].map(f=>Array.from({length:256},(_,i)=>f(i)));
const keys = Object.keys(P.STOCKS);
const flags = names => { for(const k of Object.keys(P.F83)) P.F83[k] = names.includes(k); };
const round = v => typeof v === 'number' ? +v.toFixed(8) : v;
const row = values => console.log(values.map(round).join('\t'));
module.exports = {P,root,evidencia,source,engine,base,read,encode,unhalf,f16,gray,mean,median,luma,lab,chroma,hue,turn,de00,
  piel,film,vertices,carta24,cartas,muestras,rampas,keys,flags,round,row};
