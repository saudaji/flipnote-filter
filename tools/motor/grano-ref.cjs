// Grano en las zonas lisas de una imagen, por tono: fuerza en L*, a*, b* y tamaño (parecido del punto con el de 1, 2 y 3 px).
// El mismo medidor para fotos de película y para lo que revela FILM.   node tools/motor/grano-ref.cjs IMAGEN… [--lado 1792] [--json]
'use strict';
const { execFileSync } = require('node:child_process');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i < 0 ? d : process.argv[i + 1]; };
const lado = +arg('--lado', 1792), json = process.argv.includes('--json'), T = [[5, 25], [25, 45], [45, 65], [65, 82], [82, 96]], N = 32;
const LIN = Float64Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
const f = x => x > .008856 ? Math.cbrt(x) : 7.787 * x + 16 / 116, med = l => { const s = [...l].sort((a, b) => a - b); return s[s.length >> 1]; };
// base ortonormal de 1, x, y, x², xy, y² sobre la celda: quita el degradado suave antes de medir
const BASE = (() => { const F = [() => 1, (x) => x, (x, y) => y, (x) => x * x, (x, y) => x * y, (x, y) => y * y], out = [];
  for (const g of F) { const v = new Float64Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) v[y * N + x] = g(x / N - .5, y / N - .5);
    for (const b of out) { let d = 0; for (let i = 0; i < v.length; i++) d += v[i] * b[i]; for (let i = 0; i < v.length; i++) v[i] -= d * b[i]; }
    let n = 0; for (const z of v) n += z * z; n = Math.sqrt(n); out.push(v.map(z => z / n)); } return out; })();
function mide(file) {
  const [w0, h0] = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file], { encoding: 'utf8' }).trim().split(',').map(Number);
  const k = Math.min(1, lado / Math.max(w0, h0)), w = Math.round(w0 * k), h = Math.round(h0 * k);
  const p = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-frames:v', '1', '-vf', `scale=${w}:${h}:flags=lanczos,format=rgb24`, '-f', 'rawvideo', '-'], { maxBuffer: 1 << 28 }), cel = [];
  for (let cy = 0; cy + N <= h; cy += N) for (let cx = 0; cx + N <= w; cx += N) {
    const c = [0, 1, 2].map(() => new Float64Array(N * N)); let tope = 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const o = ((cy + y) * w + cx + x) * 3, r = LIN[p[o]], g = LIN[p[o + 1]], b = LIN[p[o + 2]], i = y * N + x; if (Math.max(p[o], p[o + 1], p[o + 2]) > 253) tope++;
      const X = f((.4124 * r + .3576 * g + .1805 * b) / .9505), Y = f(.2126 * r + .7152 * g + .0722 * b), Z = f((.0193 * r + .1192 * g + .9505 * b) / 1.089); c[0][i] = 116 * Y - 16; c[1][i] = 500 * (X - Y); c[2][i] = 200 * (Y - Z); }
    if (tope > N * N * .1) continue;
    const L = c[0].reduce((a, b) => a + b) / (N * N), s = [];
    for (const v of c) { for (const b of BASE) { let d = 0; for (let i = 0; i < v.length; i++) d += v[i] * b[i]; for (let i = 0; i < v.length; i++) v[i] -= d * b[i]; } let q = 0; for (const z of v) q += z * z; s.push(Math.sqrt(q / (N * N))); }
    const v = c[0], ac = d => { let q = 0, n = 0; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { if (x + d < N) { q += v[y * N + x] * v[y * N + x + d]; n++; } if (y + d < N) { q += v[y * N + x] * v[(y + d) * N + x]; n++; } } return q / n / Math.max(1e-6, s[0] * s[0]); };
    let low = 0; for (let y = 0; y < N; y += 8) for (let x = 0; x < N; x += 8) { let m = 0; for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) m += v[(y + j) * N + x + i]; low += (m / 64) ** 2; }
    cel.push({ L, s, a: [ac(1), ac(2), ac(3)], textura: Math.sqrt(low / 16) / Math.max(.05, s[0]) + .02 * s[0] });
  }
  return T.map(([a, b]) => { let q = cel.filter(c => c.L >= a && c.L < b); if (q.length < 12) return null; q = q.sort((x, y) => x.textura - y.textura).slice(0, Math.max(8, Math.floor(q.length / 5)));
    return { sL: med(q.map(c => c.s[0])), sa: med(q.map(c => c.s[1])), sb: med(q.map(c => c.s[2])), ac: [0, 1, 2].map(i => med(q.map(c => c.a[i]))), n: q.length }; });
}
const files = process.argv.slice(2).filter((a, i, l) => /\.(jpe?g|png|tiff?)$/i.test(a) && l[i - 1] !== '--lado'), res = {};
if (!json) console.log(' '.repeat(24) + T.map(t => `L* ${t[0]}–${t[1]}`.padEnd(29)).join('') + '\n' + ' '.repeat(24) + 'σL   σa   σb   1px 2px 3px  '.repeat(5));
for (const q of files) { const m = res[q.split('/').at(-1)] = mide(q); if (!json) console.log(q.split('/').at(-1).slice(0, 23).padEnd(24) + m.map(t => (t ? [t.sL, t.sa, t.sb].map(v => v.toFixed(2).padStart(4)).join(' ') + ' ' + t.ac.map(v => v.toFixed(2).replace('0.', '.').padStart(3)).join(' ') : '—').padEnd(29)).join('')); }
if (json) console.log(JSON.stringify(res));
