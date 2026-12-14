'use strict';
// node tools/calibra/copia80.cjs [directorio de salida]
// Cuña, carta de piel, carta RGB y error de interpolación en la tabla de copia.
require('../../tests/lib/temporales.cjs');
const fs = require('node:fs');
const { P, gray, mean, code, y, wedge } = require('./base80.cjs');
const dst = process.argv[2] || '.';
const rows = {};
function row(name, header, values) {
  if (!rows[name]) rows[name] = [header.split(' ').join('\t')];
  rows[name].push(values.map(v => typeof v === 'number' ? +v.toFixed(9) : v).join('\t'));
}
const lin = v => v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4;
function table(t) {
  const a = Float32Array.from(t.data, v => v < 1024 ? v*2**-24 : (1024+(v&1023))*2**((v>>10)-25));
  const s = t.size;
  return { print(n) {
    const u = n.map(v => P.clamp(v,0,1)*(s-1));
    const lo = u.map(v => Math.min(s-2,Math.floor(v)));
    const [x,y,z] = u.map((v,i) => v-lo[i]);
    const off = 4*(lo[0]+s*(lo[1]+s*lo[2]));
    const out = [0,0,0];
    for (let i=0; i<8; i++) {
      const j = off+4*((i&1)+s*((i>>1)&1)+s*s*(i>>2));
      const w = (i&1 ? x : 1-x)*(i&2 ? y : 1-y)*(i&4 ? z : 1-z);
      for (let c=0; c<3; c++) out[c] += w*a[j+c];
    }
    return out.map(lin);
  }};
}
// Contraprueba sin modificar el módulo cargado por el producto.
function fullTurn() {
  const src = fs.readFileSync(require.resolve('../../docs/film.js'),'utf8');
  const v = src.replace(/const turn = 5 \+ red \* \(6 \+ 15 \* sun\)/, 'const turn = 11 + 15 * sun');
  if (v === src) throw Error('Revisar la contraprueba del giro');
  const module = {exports:{}};
  require('node:vm').runInNewContext(v,{module});
  return module.exports;
}
module.exports = { table, lin };
if (require.main !== module) return;
const unprotected = fullTurn();
const film = P.prepare('OCASO400');
function make(p,size=32,mode='protegida') {
  const m = mode === 'libre' ? unprotected : P;
  const f = mode === 'base' ? {...film,key:'control'} : film;
  return m.printTable(f,size,p.grade,0,{...p,half:true});
}
function axis(p,t,tag) {
  const dev = v => P.develop(film,t,v,0,.7).print;
  const ramp = Array.from({length:256},(_,i) => y(code(dev(gray(lin(i/255))))));
  const steps = [-5,-4,-3,-2,-1,0,1,2].map(e => y(code(dev(gray(.18*2**e)))));
  const dif = a => a.slice(1).map((v,i) => v-a[i]);
  const loss = a => dif(a.map(Math.round)).filter(v => v === 0).length;
  const white = code(dev(gray(1)));
  for (const {mm} of P.FORMATS.slice(2)) {
    row('cuna','mm papel ruta tint gris gamma negro blanco R G B minPasoEV paresEV minPasoPie paresPie',
      [mm,p.name,tag,...wedge(dev),...white,Math.min(...dif(steps)),loss(steps),Math.min(...dif(ramp.slice(0,32))),loss(ramp.slice(0,32))]);
  }
  ramp.forEach((a,i) => row('rampa','papel ruta entrada salida',[p.name,tag,i,a]));
}
function error(p,t,size) {
  const approx = table(t);
  for (const domain of ['centros','carta','cuña']) {
    const worst = [0,0,0], at = [[],[],[]], sum = [0,0,0];
    let count = 0, limited = 0, outside = 0;
    function add(n) {
      const rgb = t.print(n);
      const a = code(rgb), b = code(approx.print(n));
      if (rgb.some(v => v <= 1e-12 || v >= 1-1e-12)) limited++;
      if (rgb.some(v => !(v>=0 && v<=1))) outside++;
      for (let j=0; j<3; j++) {
        const d = Math.abs(a[j]-b[j]);
        if (d > worst[j]) { worst[j]=d; at[j]=[...n,a[j],b[j]]; }
        sum[j] += d*d;
      }
      count++;
    }
    const scene = rgb => add(P.develop(film,null,rgb,0,.7).n);
    if (domain === 'cuña') for (let i=0; i<=1024; i++) scene(gray(lin(i/1024)));
    else {
      const grid = domain === 'centros' ? size-1 : 17;
      for (let i=0; i<grid**3; i++) {
        const n = [0,1,2].map(k => Math.floor(i/grid**k)%grid);
        if (domain === 'centros') add(n.map(v => (v+.5)/grid));
        else scene(n.map(v => lin(v/16)));
      }
    }
    for (let c=0; c<3; c++) row('error','papel lado dominio n borde fuera canal rms max nR nG nB directo interp',
      [p.name,size,domain,count,limited,outside,'RGB'[c],Math.sqrt(sum[c]/count),worst[c],...at[c]]);
  }
}
function skin(p,variants) {
  const inv = x => x > 6/29 ? x**3 : (108/841)*(x-4/29);
  for (const light of [3,1]) {
    // Balance del blanco en las capas, sin neutralizar las diferencias espectrales.
    const f = P.prepare(film.key,{light});
    f.E = f.E.map(r => r.map(v => v/r.reduce((a,b) => a+b)));
    for (let L=35; L<=80; L+=5) for (let h=35; h<=70; h+=5) for (const C of [12,15,20,25,28,30,35]) {
      const y = (L+16)/116, rad = h*Math.PI/180;
      const X = .95047*inv(y+C*Math.cos(rad)/500), Y = inv(y), Z = 1.08883*inv(y-C*Math.sin(rad)/200);
      const rgb = [3.2404542*X-1.5371385*Y-.4985314*Z,-.969266*X+1.8760108*Y+.041556*Z,.0556434*X-.2040259*Y+1.0572252*Z];
      for (const [route,ts] of variants) {
        const cols = ts.flatMap(t => code(P.develop(f,t,rgb,0,.7).print));
        row('piel','papel ruta luz L h C R0 G0 B0 R1 G1 B1 R2 G2 B2',[p.name,route,P.LIGHTS[light].name,L,h,C,...cols]);
      }
    }
  }
}
for (const p of P.PAPERS) {
  const t = make(p), old = make(p,32,'base');
  const ts = [old,p.cine ? t : make(p,32,'libre'),t];
  if (p.cine && !Buffer.from(old.data.buffer).equals(Buffer.from(t.data.buffer))) throw Error('SALA');
  axis(p,old,'base'); axis(p,t,'directa'); axis(p,table(t),'tabla');
  skin(p,[['directa',ts],['tabla',ts.map(table)]]);
  error(p,t,32);
  error(p,make(p,16),16);
  console.log(p.name,'completo');
}
for (const [name,lines] of Object.entries(rows)) fs.writeFileSync(dst+'/'+name+'.tsv',lines.join('\n')+'\n');
