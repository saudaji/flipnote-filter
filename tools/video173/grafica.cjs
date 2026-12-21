// Gráfica PNG (sin dependencias) de una columna de varios CSV de *-luma.csv contra el tiempo, y de
// su primera diferencia. Para ver bombeo, escalones y parpadeo.
//   node tools/video173/grafica.cjs <salida.png> <columna> <csv>...
'use strict';
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const [outPng, col, ...files] = process.argv.slice(2);
const W = 1400, Hp = 260, pads = 40, colors = [[230, 80, 60], [60, 140, 230], [40, 170, 90], [200, 140, 20], [150, 80, 200], [90, 90, 90]];
const series = files.map(f => {
  const rows = fs.readFileSync(f, 'utf8').trim().split('\n'), head = rows[0].split(','), k = head.indexOf(col);
  const data = rows.slice(1).map(l => l.split(',').map(Number)).map(r => [r[0], r[k]]).filter(r => Number.isFinite(r[1]));
  const t0 = data[0][0];
  return data.map(([t, v]) => [t - t0, v]);
});
const diffs = series.map(s => s.slice(1).map(([t, v], i) => [t, v - s[i][1]]));
const panels = [series, diffs], H = Hp * 2 + pads * 3;
const buf = Buffer.alloc(W * H * 3, 255);
const px = (x, y, c) => { x |= 0; y |= 0; if (x < 0 || y < 0 || x >= W || y >= H) return; const i = (y * W + x) * 3; buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2]; };
const line = (x0, y0, x1, y1, c) => { const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1); for (let i = 0; i <= n; i++) px(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, c); };
const tmax = Math.max(...series.map(s => s[s.length - 1][0]));
panels.forEach((ps, p) => {
  const top = pads + p * (Hp + pads), all = ps.flat().map(r => r[1]);
  let lo = Math.min(...all), hi = Math.max(...all);
  if (p === 1) { const m = Math.max(Math.abs(lo), Math.abs(hi), 0.5); lo = -m; hi = m; }
  if (hi - lo < 1e-6) { hi += 0.5; lo -= 0.5; }
  line(pads, top, pads, top + Hp, [0, 0, 0]); line(pads, top + Hp, W - 10, top + Hp, [0, 0, 0]);
  if (p === 1) line(pads, top + Hp / 2, W - 10, top + Hp / 2, [200, 200, 200]);
  for (let s = 0; s <= tmax; s++) { const x = pads + (W - pads - 10) * s / tmax; line(x, top + Hp, x, top + Hp + 5, [0, 0, 0]); }
  ps.forEach((s, k) => { const c = colors[k % colors.length]; for (let i = 1; i < s.length; i++) {
    const X = r => pads + (W - pads - 10) * r[0] / tmax, Y = r => top + Hp - (r[1] - lo) / (hi - lo) * Hp;
    line(X(s[i - 1]), Y(s[i - 1]), X(s[i]), Y(s[i]), c); } });
  console.log('panel', p, 'rango', lo.toFixed(3), hi.toFixed(3));
});
files.forEach((f, k) => console.log('color', colors[k % colors.length].join('/'), f.split('/').pop()));
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', W + 'x' + H, '-i', '-', outPng], { input: buf });
