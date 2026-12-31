// La parte cromática de FILM, en un cubo de pantalla a pantalla.
((root) => {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const worker = typeof window === 'undefined' && !node;
  if (worker && !root.flipFilmPhysics) importScripts('./film.js');
  const P = node ? require('./film.js') : root.flipFilmPhysics;
  const SIZE = 33;
  const clip = v => P.clamp(v, 0, 1);
  const linOf = v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  const srgbOf = v => clip(v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

  // La tabla de copia del motor está en sRGB, en flotante de 16 bits o normalizada de 8 bits.
  const fromHalf = bits => bits < 1024 ? bits * 2 ** -24 : (1 + (bits & 1023) / 1024) * 2 ** ((bits >> 10) - 15);

  function sampleTable(data, size, [r, g, b]) {
    const x = r * (size - 1), y = g * (size - 1), z = b * (size - 1);
    const i = Math.min(size - 2, Math.floor(x)), j = Math.min(size - 2, Math.floor(y)), k = Math.min(size - 2, Math.floor(z));
    const dx = x - i, dy = y - j, dz = z - k, row = 3 * size, plane = row * size;
    const o = k * plane + j * row + i * 3;
    const mix = (a, b, t) => a + (b - a) * t;
    return [0, 1, 2].map(c => {
      const a = o + c, b = a + row, d = a + plane, e = b + plane;
      return mix(mix(mix(data[a], data[a + 3], dx), mix(data[b], data[b + 3], dx), dy),
        mix(mix(data[d], data[d + 3], dx), mix(data[e], data[e + 3], dx), dy), dz);
    });
  }

  // Un color plano. Se usa la misma tabla 3D del motor y la referencia puntual de su física.
  // Los valores de look tienen las unidades de las perillas (LUCES de 0 a 10).
  function flatColor(look) {
    const film = P.prepare(look.stock, look), ev = look.ev || 0;
    const paper = film.reversal ? 1 : P.clamp(look.paper ?? 1, 0, film.mono ? 2 : P.PAPERS.length - 1);
    const type = P.PAPERS[paper], luces = look.luces == null ? undefined : look.luces / 10;
    const table = P.printTable(film, 32, type.grade, look.toner, { ...look, half: true, cine: type.cine });
    const data = new Float32Array(table.data.length / 4 * 3);
    for (let i = 0; i < table.data.length / 4; i++) for (let c = 0; c < 3; c++) {
      const v = table.data[4 * i + c];
      data[3 * i + c] = table.half ? fromHalf(v) : v / 255;
    }
    const copy = { print: n => sampleTable(data, table.size, n).map(linOf) };
    const hasLuces = !!P.lucesOf(film, luces);
    // (FILM 83 lee la pantalla como sRGB y trae su propia cuenta desde el código: LUT y motor, la misma)
    if (P.F83.entrada) return rgb => P.developCode(film, table, rgb, ev, luces).print.map(v => srgbOf(clip(v)));
    return rgb => {
      // RGB de entrada son códigos sRGB de pantalla. El sombreador los lleva a luz con gamma 2,2.
      // Sin LUCES, el motor recupera luces recortadas por encima del 90 % del canal mayor.
      const t = hasLuces ? 0 : clip((Math.max(...rgb) - 0.9) / 0.1);
      const boost = 1 + 7 * (t * t * (3 - 2 * t)) ** 3;
      return P.develop(film, copy, rgb.map(v => v ** 2.2 * boost), ev, luces).print.map(srgbOf);
    };
  }

  function cube(look) {
    const color = flatColor(look);
    const title = P.STOCKS[look.stock].name.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const lines = [
      `TITLE "FLIP - ${title}"`,
      P.F83.entrada ? '# Entrada y salida: sRGB en 0-1.' : '# Entrada y salida: sRGB en 0-1. FILM interpreta la entrada con gamma 2,2.',
      '# Color puntual. Se excluyen grano, halacion, contraste local, resplandor y efectos de vecindad.',
      `LUT_3D_SIZE ${SIZE}`,
      'DOMAIN_MIN 0.0 0.0 0.0',
      'DOMAIN_MAX 1.0 1.0 1.0',
    ];
    // .cube: rojo es el eje que avanza más rápido.
    for (let b = 0; b < SIZE; b++) for (let g = 0; g < SIZE; g++) for (let r = 0; r < SIZE; r++) {
      lines.push(color([r, g, b].map(v => v / (SIZE - 1))).map(v => v.toFixed(7)).join(' '));
    }
    return lines.join('\n') + '\n';
  }

  const api = { cube, flatColor };
  if (node) module.exports = api;
  else if (worker) root.onmessage = ({ data }) => root.postMessage(cube(data));
  else root.flipFilmLut = api;
})(globalThis);
