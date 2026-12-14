'use strict';

// node tools/calibra/film78.cjs [objetivos.json]
// JS del motor salvo las reducciones escalares de GLSL indicadas.
const { extraer, mide, fmt } = require('./banco78.cjs');
const { P, medir, materialNominal } = require('./mide.cjs');
const O = require('../../docs/film-optica.js');
const gris = v => [v, v, v];
const cod = x => 255 * P.clamp(x <= .0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - .055, 0, 1);
const f = P.prepare('RETRATO400');
const h = (x, ev = 0, l = .7) => P.develop(f, null, gris(x), ev, l).H[1];
mide('A1 ΔH gris', 0, h(.36) - h(.18, 1));
mide('A1 H negro', 1e-6, h(0));
mide('A1 1 vs .5 +1 EV', 8, h(1) / h(.5, 1));
mide('A1 blanco sin LUCES, escena/CPU', 8, O.sceneLinear(1, 1, 1, null)[0] / P.develop(f, null, gris(1), 0, 0).lift);
mide('A1 mitad salto', .1332, O.sceneLinear(.4, .4, .4)[0]);
for (const w of [32, 33]) {
  const a = new Float32Array(3 * w * w);
  a[3 * (w + 1) * 16] = 1;
  const b = O.applyLinear(a, w, w, { resplandor: 10, difusion: 10 });
  mide('A1 masa impulso ' + w, w === 32 ? 1 : .4158, b.reduce((x,y) => x+y, 0));
}

let descensos = 0, err = 0, balance = 0, color = 0;
for (const id of Object.keys(P.STOCKS)) {
  const film = P.prepare(id), tab = P.printTable(film, 2), lut = P.curveTable(film);
  const alta = P.develop(film, null, gris(.18)).H;
  if (!film.stock.shoot) balance = Math.max(balance, ...alta.map(v => Math.abs(v - 1)));
  else console.log('# H especial', id, alta.map(fmt).join(' '));
  const puntos = [0, ...Array.from({length:21}, (_, j) => .18 * 2 ** (j/2-8))];
  const salida = puntos.map(x => P.develop(film, tab, gris(x)).print);
  const amplitud = salida.map(c => Math.max(...c.map(cod)) - Math.min(...c.map(cod)));
  const max = Math.max(...amplitud);
  if (film.mono) {
    mide('A2 ' + id + ' ΔRGB máx', 0, max);
    mide('A7 ' + id + ' negro', 25, cod(salida[0][0]));
    mide('A7 ' + id + ' gris lineal', .18, salida[17][0]);
    console.log('# A7', id, 'D efectiva máxima', fmt(-Math.log10(salida[0][0])), 'n=0', fmt(cod(tab.print(gris(0))[0])));
  } else {
    color = Math.max(color, max);
    console.log('# A2', id, 'ΔRGB centro, máx, entrada, RGB en máximo',
      [amplitud[17], max, puntos[amplitud.indexOf(max)], ...salida[amplitud.indexOf(max)].map(cod)].map(fmt).join(' '));
  }
  for (const [c, cv] of film.curves.entries()) {
    for (let i = 0; i < lut.n-1; ++i) {
      const x = lut.x0 + (i+.5) * (lut.x1-lut.x0)/(lut.n-1);
      const a = lut.density[4*i+c], b = lut.density[4*i+c+4];
      descensos += b < a;
      err = Math.max(err, Math.abs(.5*(a+b) - (cv.D(x)-cv.dmin)/cv.range));
    }
  }
}
mide('A2 error blanco sin inversión', 1e-12, balance, '≤');
mide('A2 mayor ΔRGB color', 5, color, '>');
mide('A3 descensos de tabla', 0, descensos);
mide('A3 error máx interpolación', .00013, err, '≤');
const push = P.prepare(f.key, {push:1});
const pendiente = cv => (cv.D(cv.centre+.02)-cv.D(cv.centre-.02))/.04;
const a = f.curves[1], b = push.curves[1];
mide('A3 centro G logH', -.18, b.centre-a.centre);
mide('A3 velo G D', .04, b.dmin-a.dmin);
mide('A3 razón gamma G', 1.17, pendiente(b)/pendiente(a));
function refuerzo(film) {
  const t = P.curveTable(film), i = 500, p = t.qFast[4*i+1];
  return (t.coarse[4*i+1]/(film.stock.sub || P.SUB).share[0])**2 * film.stock.grain.rho[0]/(p*(1-film.stock.grain.sat*p));
}
mide('A3 refuerzo relativo', 1.8, refuerzo(push)/refuerzo(f));

const fmt35 = P.FORMATS[P.F35];
mide('A4 r crítico µm', 247, P.tirOf(fmt35));
mide('A4 r a 736 px', 5.06, P.tirOf(fmt35)*736/36000);
for (const id of ['CINE500T', 'CALLE400']) {
  const r = P.ringOf(P.prepare(id)), q = P.HALO.outer;
  mide('A4 ' + id + ' centro residual', id === 'CINE500T' ? .038 : .519, 1-r*q*q);
  let masa = 0, interior = 0;
  for (let k = 0; k < 24000; k++) {
    const x = (k+.5)/1000;
    const dm = x * (Math.exp(-.5*(x/q)**2)/q**2 - r*Math.exp(-.5*x*x))/(1-r)/1000;
    masa += dm;
    if (x < P.tirOf(fmt35)/P.innerOf(fmt35)) interior += dm;
  }
  mide('A4 ' + id + ' masa continua', 1, masa);
  console.log('# A4', id, 'fracción dentro de r crítico', fmt(interior));
}

// Reducciones de film.js 1124–1140, 1324–1327, 1415, 1975–1980 y 2264.
// Integración determinista del momento, sin suponer independencia del radio y la logística.
const u = n => 36000 / n;
mide('A5 Selwyn razón ideal', 11.378, u(360)/u(4096));
mide('A5 B/N razón factores', 9.091, Math.max(11,u(360))/Math.max(11,u(4096)));
const nube = n => u(n) * 27 / Math.hypot(27, u(n)*Math.sqrt(P.NUBE.apertura));
mide('A5 razón σu de nube', .42, nube(4096)/nube(360));
const seed = m => ((m%211+211)%211)*1.37;
mide('A5 Δsemilla', 0, seed(211)-seed(0));
let media = 0, m2 = 0;
const N = 1024, unit = i => P.clamp((i+.5)/N, .0005,.9995);
for (let i=0; i<N; ++i) for (let j=0; j<N; ++j) {
  const x = .5*(Math.sqrt(-2*Math.log(unit(i)))*Math.cos(6.2831853*unit(j)) + .551329*Math.log(unit(i)/(1-unit(i))));
  media += x/N**2;
  m2 += x*x/N**2;
}
mide('A5 varianza mezcla sin sesgo', .5, m2-media**2);

// Varianza exacta de un promedio 2×2 de grumos mono en el modelo de celdas iid.
// Promediar los coeficientes de cada celda ANTES de sumar sus cuadrados.
function grumo(factor) {
  let varianza = 0;
  const smooth = x => x*x*(3-2*x);
  for (let y=0; y<100; y++) for (let x=0; x<100; x++) {
    const w = new Map();
    for (let i=0; i<factor; i++) for (let j=0; j<factor; j++) {
      const X = (factor*x+i+.5)*.43, Y = (factor*y+j+.5)*.43;
      const tx = smooth(X%1), ty = smooth(Y%1);
      for (let r=0; r<=1; r++) for (let s=0; s<=1; s++) {
        const key = 1000*(Math.floor(X)+r)+Math.floor(Y)+s;
        w.set(key,(w.get(key)||0) + 1.5*(r?tx:1-tx)*(s?ty:1-ty)/factor**2);
      }
    }
    varianza += [...w.values()].reduce((t,v)=>t+v*v,0)/10000;
  }
  return Math.sqrt(.8**2+.6**2*varianza*factor**2);
}
mide('A5 σ foto 2560 reducida / 1280, hipótesis de conmutación B/N', 1, grumo(2)/grumo(1));

const mtf = s => 1000*Math.sqrt(Math.log(2)/2)/(Math.PI*s);
mide('A6 f50 emulsión G', 61, mtf(f.stock.sigmaCapas[1]));
mide('A6 f50 con lente G', 36, mtf(Math.hypot(f.stock.sigmaCapas[1],P.LENS[P.F35])));
for (const [i, formato] of P.FORMATS.entries()) {
  for (const n of [360,4096]) {
    const paso = 1000*formato.mm/n, spread = P.spreadOf(f,i,paso);
    console.log('# formato, lado, µm/px, r crítico px, Nyquist c/mm, σG px (0=omitida)', formato.mm,n,
      [paso, P.tirOf(formato)/paso, 500/paso, formato.small ? Math.max(.3, f.stock.sigmaCapas[1]/paso) : spread?.[1] || 0].map(fmt).join(' '));
    if (i === P.F35) mide('A6 dispersión ' + n, +(n===4096), +!!spread);
  }
}
mide('A7 sRGB hipótesis 26', 26, cod(10**-2.1));
mide('A7 sRGB predicción alternativa', 21.9, cod(10**-2.1));

if (process.argv[2]) {
  const datos = JSON.parse(require('node:fs').readFileSync(process.argv[2],'utf8'));
  const { compara } = require('./compara.cjs');
  for (const perfil of ['normal','v138']) {
    let conMtf = 0;
    for (const [id, rows] of Object.entries(compara(datos,perfil))) {
      const puntos = rows.filter(r=>r.magnitud.startsWith('curva.') && r.magnitud.includes('.D@') && r.error!==null);
      const look = rows.filter(r=>r.magnitud.startsWith('look.curva.') && r.magnitud.includes('.D@') && r.error!==null);
      if (look.length) console.log('# A3', perfil, id, 'máx |ΔD| solo look', fmt(Math.max(...look.map(r=>Math.abs(r.error)))));
      const mtfs = rows.filter(r=>r.magnitud.startsWith('mtf50.'));
      if (mtfs.length) conMtf++;
      if (puntos.length) {
        mide('A3 ' + perfil + ' ' + id + ' máx |ΔD|', .1, Math.max(...puntos.map(r=>Math.abs(r.error))), '≤');
        if (perfil==='normal') {
          const stock = P.perfilDe(id);
          const m = medir(id,datos.peliculas[id].materialNominal ? materialNominal(stock) : stock,['curva.G.gamma']);
          for (const c of new Set(puntos.map(r=>r.magnitud.split('.')[1]))) {
            const serie = puntos.filter(r=>r.magnitud.split('.')[1]===c).sort((a,b)=>+a.magnitud.split('@')[1]-b.magnitud.split('@')[1]);
            const vals = ['velocidad','gamma','latitud'].map(t=>m['curva.'+c+'.'+t]?.valor);
            console.log('# A3',id,c,'n, errores D primero/último, pie, γ, EV',serie.length,
              [serie[0].error,serie.at(-1).error,...vals].map(v=>v==null?'-':fmt(v)).join(' '));
          }
        }
      }
      if (perfil==='normal') for (const r of rows.filter(r=>/^(mtf50|tramo|rms)\./.test(r.magnitud) && r.error!==null)) {
        mide('Ficha ' + id+' '+r.magnitud, r.objetivo, r.nuestro);
      }
    }
    mide('A6 materiales con f50 ' + perfil, 2, conMtf);
  }
}
