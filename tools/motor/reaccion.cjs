'use strict';
// VFD · REACCIÓN en Node (cálculo puro): dos versiones de reaccion.js con la misma secuencia de luz. Los cuadros que
// entregan tienen que ser IGUALES byte a byte; dice cuánto cuesta cada una.
//   node tools/motor/reaccion.cjs A/reaccion.js [B/reaccion.js] [--cuadros 60]
const fs = require('node:fs'), crypto = require('node:crypto');
const files = process.argv.slice(2).filter(a => a.endsWith('.js')), k0 = process.argv.indexOf('--cuadros'), N = k0 < 0 ? 60 : +process.argv[k0 + 1];
const nada = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : nada), set: () => true, apply: () => nada });
const carga = f => { const w = {}; new Function('window', 'document', 'localStorage', 'addEventListener', 'ImageData', 'flipLight', fs.readFileSync(f, 'utf8'))(w, { readyState: 'loading', createElement: () => ({ width: 0, height: 0, getContext: () => nada }) }, { getItem: () => null, setItem() {} }, () => {}, class { }, { tilt: () => luz.tilt }); w.flipLight = { tilt: () => luz.tilt }; w.flipEscucha = { on: true, onBeat() {}, levels: () => luz.oye }; return w; };
const luz = { tilt: null, oye: { bass: 0, mid: .5, high: 0 } };
const corre = (f, sw, sh) => { const w = carga(f), H = crypto.createHash('sha1'), buf = new Uint8ClampedArray(sw * sh * 4), t = []; let s = 5; const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; const lum = new Uint8ClampedArray(sw * sh);
  for (let n = 0; n < N; n++) { const cx = sw * .3 + n * 2;
    for (let y = 0, p = 0; y < sh; y++) for (let x = 0; x < sw; x++, p++) lum[p] = (Math.hypot(x - cx, y - sh * .4) < sh * .2 ? 225 : 90 + 60 * Math.sin(x / 23) * Math.cos(y / 31) + (y > sh * .7 && (x >> 3) % 2 ? 70 : 0)) + (rnd() - .5) * 8;
    luz.tilt = n % 20 > 12 ? { x: .4, y: -.3 } : null; luz.oye = { bass: n % 10 / 10, mid: .5, high: n % 7 / 7 };
    if (n === N >> 1) w.flipReaccion.set({ invert: true, palette: 'brasa' });
    const t0 = performance.now(); w.renderReaccion(lum, sw, sh, { buffer: buf, ctx: nada, canvas: nada }, nada, 1080, 1440, 1000 + n * 33); t.push(performance.now() - t0); H.update(buf); }
  t.splice(0, 8); t.sort((a, b) => a - b); return { medida: sw + 'x' + sh, ms: t[t.length >> 2].toFixed(2), huella: H.digest('hex').slice(0, 16) }; };
let mal = 0;
for (const [sw, sh] of [[320, 240], [180, 320]]) { const r = []; for (let v = 0; v < 5; v++) for (const f of files) r.push([f, corre(f, sw, sh)]);
  for (const f of files) { const m = r.filter(x => x[0] === f).map(x => x[1]); console.log(m[0].medida, 'ms', m.map(x => x.ms).join(' '), m[0].huella, f.split('/').slice(-3).join('/')); }
  if (new Set(r.map(x => x[1].huella)).size > 1) { mal = 1; console.log('DISTINTOS'); } else console.log('IGUALES byte a byte'); }
process.exitCode = mal;
