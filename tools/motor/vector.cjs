'use strict';
// El trazado de OSCAM · VECTOR (cálculo puro, sin gráfica): dos versiones de optical-scope.js con la misma secuencia de
// luz. Comprueba que las cadenas y los pasos del haz son IGUALES bit a bit y dice cuánto cuesta cada una.
//   node tools/motor/vector.cjs ruta/A/optical-scope.js [ruta/B/optical-scope.js] [--cuadros 60]
const fs = require('node:fs'), crypto = require('node:crypto');
const files = process.argv.slice(2).filter(a => a.endsWith('.js')), i = process.argv.indexOf('--cuadros'), N = i < 0 ? 60 : +process.argv[i + 1];
// (como función corriente y no en un contexto de vm: ahí cada Math.algo pasa por un interceptor y la medida miente)
const load = f => new Function('performance', fs.readFileSync(f, 'utf8') + '\n;return {vectorGrid,createVectorState,vectorContours,vectorPixels,vectorBeamDrive};')(performance);
let s = 7; const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
const [cols, rows] = load(files[0]).vectorGrid(1080, 1440), n = cols * rows;
// Escena: formas grandes, un bloque de «texto», follaje, ruido del sensor y un objeto que se mueve.
const hojas = Array.from({ length: 260 }, () => [rnd() * cols, rows * (.55 + .45 * rnd()), 2 + rnd() * 7, rnd() * .5]);
const base = new Float32Array(n);
for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { let v = .35 + .25 * Math.sin(x / 41) * Math.cos(y / 53); if (Math.hypot(x - cols * .35, y - rows * .3) < 46) v = .8; if (x > cols * .6 && y > 40 && y < 150 && (y >> 2) % 2 && ((x * 7 + (y >> 3) * 13) % 11) < 6) v = .1; for (const [a, b, r, l] of hojas) if (Math.abs(x - a) < r && Math.abs(y - b) < r && Math.hypot(x - a, y - b) < r) v = l; base[y * cols + x] = v; }
const cuadros = Array.from({ length: N }, (_, k) => { const f = new Float32Array(n), cx = 30 + k * 3; for (let y = 0, p = 0; y < rows; y++) for (let x = 0; x < cols; x++, p++) f[p] = (Math.abs(x - cx) < 20 && Math.abs(y - rows * .5) < 26 ? .95 : base[p]) + (rnd() - .5) * .02; return f; });
const corre = f => { const o = load(f), V = o.createVectorState(cols, rows), H = crypto.createHash('sha1'), a = [], b = []; let cad = 0;
  cuadros.forEach((luma, k) => { const stab = k < N / 2 ? 1 : .5, t0 = performance.now(), ch = o.vectorContours(V, luma, .6, .7, k === 0, stab, 1 / 30), t1 = performance.now();
    const lines = ch.map(c => ({ line: o.vectorPixels(V, c.points, 1080 / (cols - 1), 1440 / (rows - 1)), closed: c.closed, current: c.level ? .5 : 1, sigma: 1.2 })), d = o.vectorBeamDrive(V, lines, 1080 / 192, 1.2), t2 = performance.now();
    a.push(t1 - t0); b.push(t2 - t1); cad += ch.length; H.update(new Uint8Array(d.data.buffer, 0, d.count * 24)); H.update(JSON.stringify(ch.map(c => [c.closed, c.level, c.length]))); });
  const m = l => l.slice(5).sort((x, y) => x - y)[(l.length - 5) >> 2].toFixed(2);  // (cuartil bajo: la máquina va cargada)
   return { trazar: m(a), haz: m(b), cadenas: Math.round(cad / N), huella: H.digest('hex').slice(0, 16) }; };
const r = []; for (let v = 0; v < 5; v++) for (const f of files) r.push([f, corre(f)]);
for (const [f, x] of r) console.log(JSON.stringify(x), f.replace(/.*worktrees\//, ''));
if (new Set(r.map(x => x[1].huella)).size > 1) { console.log('DISTINTOS'); process.exitCode = 1; } else console.log('IGUALES bit a bit');
