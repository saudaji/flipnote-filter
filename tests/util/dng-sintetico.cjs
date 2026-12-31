'use strict';
// Fabrica un DNG de valores conocidos: escena en sRGB lineal → cámara → Bayer con negro, viñeteo y mapa de ganancia
// → JPEG sin pérdida en mosaicos (como un teléfono) o sin comprimir. Para probar docs/crudo-sensor.js.
const inv = m => { const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = a * A + b * B + c * C; return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map(v => v / D); };
const por = (a, v) => [0, 1, 2].map(i => a[i * 3] * v[0] + a[i * 3 + 1] * v[1] + a[i * 3 + 2] * v[2]);
const SRGB_XYZ = [0.4124564, 0.3575761, 0.1804375, 0.2126729, 0.7151522, 0.0721750, 0.0193339, 0.1191920, 0.9503041];
const CM = [0.7, -0.2, -0.06, -0.45, 1.25, 0.2, -0.08, 0.2, 0.6];   // XYZ (D65) → cámara
const cam = rgb => por(CM, por(SRGB_XYZ, rgb));
function sof3(d, W, H, nc, bits) {   // predictor 1; códigos de 5 bits para las 17 clases
  const o = [0xFF, 0xD8, 0xFF, 0xC4, 0, 19 + 17, 0, 0, 0, 0, 0, 17, ...Array(11).fill(0), ...Array(17).keys(), 0xFF, 0xC3, 0, 8 + nc * 3, bits, H >> 8, H & 255, W >> 8, W & 255, nc];
  for (let c = 0; c < nc; c++) o.push(c, 0x11, 0);
  o.push(0xFF, 0xDA, 0, 6 + nc * 2, nc); for (let c = 0; c < nc; c++) o.push(c, 0); o.push(1, 0, 0);
  let ac = 0, n = 0; const echa = (v, l) => { for (let i = l - 1; i >= 0; i--) { ac = ac << 1 | v >> i & 1; if (++n === 8) { o.push(ac); if (ac === 255) o.push(0); ac = 0; n = 0; } } };
  const F = W * nc;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < nc; c++) { const i = y * F + x * nc + c, P = !x && !y ? 1 << bits - 1 : x ? d[i - nc] : d[i - F], e = d[i] - P, s = e ? 32 - Math.clz32(Math.abs(e)) : 0; echa(s, 5); if (s) echa(e < 0 ? e + (1 << s) - 1 : e, s); }
  while (n) echa(1, 1); o.push(0xFF, 0xD9); return Buffer.from(o);
}
// escena(u, v) → [r, g, b] lineal, 1 = blanco. opciones: {w, h, giro, comprime, vineta, ev, crudo:{…}}
exports.dng = (escena, { w = 512, h = 384, giro = 1, comprime = true, vineta = 0.5, ev = 0, negro = 256, blanco = 16383, patron = [0, 1, 1, 2], ruido = null } = {}) => {
  let se = 7; const az = () => { se = se * 16807 % 2147483647; return se / 2147483647; }, normal = () => Math.sqrt(-2 * Math.log(az())) * Math.cos(6.2831853 * az());
  const neutro = cam([1, 1, 1]), mx = Math.max(...neutro), G = (u, v) => 1 + vineta * ((u - 0.5) ** 2 + (v - 0.5) ** 2) * 2, d = new Uint16Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const u = (x + 0.5) / w, v = (y + 0.5) / h, q = patron[(y & 1) * 2 + (x & 1)], s = cam(escena(u, v))[q] / mx * 2 ** ev / G(u, v) + 0, z = ruido ? Math.sqrt(ruido[0] * Math.max(0, s) + ruido[1]) * normal() : 0; d[y * w + x] = Math.max(0, Math.min(blanco, Math.round(negro + (s + z) * (blanco - negro)))); }
  const tw = 256, th = 256, nx = Math.ceil(w / tw), ny = Math.ceil(h / th), bloques = [];
  if (comprime) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const b = new Uint16Array(tw * th); for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) b[y * tw + x] = d[Math.min(h - 1 - (h - 1 - y & 1), j * th + y) * w + Math.min(w - 1, i * tw + x)] ?? 0; bloques.push(sof3(b, tw / 2, th, 2, 14)); }
  else bloques.push(Buffer.from(d.buffer));
  const op = Buffer.alloc(4 + 4 * (16 + 76 + 17 * 17 * 4)); op.writeUInt32BE(4, 0); let p = 4;
  for (let k = 0; k < 4; k++) { for (const z of [9, 0x01030000, 0, 76 + 17 * 17 * 4, k >> 1, k & 1, h, w, 0, 1, 2, 2, 17, 17]) { op.writeUInt32BE(z, p); p += 4; } for (const z of [1 / 16, 1 / 16, 0, 0]) { op.writeDoubleBE(z, p); p += 8; } op.writeUInt32BE(1, p); p += 4; for (let j = 0; j < 17; j++) for (let i = 0; i < 17; i++) { op.writeFloatBE(G(i / 16, j / 16), p); p += 4; } }
  const S = v => ({ t: 3, n: v.length, b: Buffer.from(Uint16Array.from(v).buffer) }), L = v => ({ t: 4, n: v.length, b: Buffer.from(Uint32Array.from(v).buffer) }), B = (v, t = 1) => ({ t, n: v.length, b: Buffer.from(v) }), R = (v, t = 10) => ({ t, n: v.length, b: Buffer.from(Int32Array.from(v.flatMap(x => [Math.round(x * 1e6), 1e6])).buffer) });
  const e = [[254, L([0])], [256, L([w])], [257, L([h])], [258, S([comprime ? 14 : 16])], [259, S([comprime ? 7 : 1])], [262, S([32803])], [272, B('SINTETICA\0', 2)], ...(comprime ? [] : [[273, L([0])]]), [274, S([giro])], [277, S([1])], ...(comprime ? [[322, L([tw])], [323, L([th])], [324, L(bloques.map(() => 0))], [325, L(bloques.map(b => b.length))]] : [[278, L([h])], [279, L([bloques[0].length])]]), [33421, S([2, 2])], [33422, B(patron)], [50706, B([1, 4, 0, 0])], [50714, S([negro])], [50717, L([blanco])], [50721, R(CM)], [50728, R(neutro.map(v => v / mx), 5)], [50778, S([21])], [51009, B(op, 7)], ...(ruido ? [[51041, { t: 12, n: 6, b: Buffer.from(Float64Array.from([...ruido, ...ruido, ...ruido]).buffer) }]] : [])].sort((a, b) => a[0] - b[0]);
  let fin = 8 + 2 + e.length * 12 + 4; const extra = []; for (const [, v] of e) if (v.b.length > 4) { v.o = fin; extra.push(v); fin += v.b.length + (v.b.length & 1); }
  const pos = bloques.map(b => { const o = fin; fin += b.length + (b.length & 1); return o; }), dir = e.find(x => x[0] === (comprime ? 324 : 273))[1]; dir.b = Buffer.from(Uint32Array.from(pos).buffer);
  const f = Buffer.alloc(fin); f.write('II'); f.writeUInt16LE(42, 2); f.writeUInt32LE(8, 4); f.writeUInt16LE(e.length, 8);
  e.forEach(([id, v], i) => { const q = 10 + i * 12; f.writeUInt16LE(id, q); f.writeUInt16LE(v.t, q + 2); f.writeUInt32LE(v.n, q + 4); if (v.o) f.writeUInt32LE(v.o, q + 8); else v.b.copy(f, q + 8); });
  for (const v of extra) v.b.copy(f, v.o); bloques.forEach((b, i) => b.copy(f, pos[i])); return f;
};
