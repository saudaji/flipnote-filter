// Ruido azul para la piel INTERFAZ: una tesela de rangos (cada punto dice «qué tan pronto se enciende»).
// Umbralada a cualquier densidad da motas AISLADAS y parejas, sin los grumos ni los huecos del ruido
// blanco: es lo que hace que el grano se lea nítido en vez de borroso. Método de vacíos y cúmulos
// (Ulichney): se parte de unas pocas motas bien repartidas y se van quitando del cúmulo más apretado y
// poniendo en el vacío más grande; el orden en que entra cada punto es su rango. Toroidal: la tesela se
// repite sin costura. Sale en bruto (un rango de 16 bits por punto); grano.py la convierte en imágenes.
//   node design/silueta/azul.cjs <lado> <salida.bin> [semilla]
const fs = require('fs');
const N = Number(process.argv[2] || 128), out = process.argv[3], total = N * N;
let seed = Number(process.argv[4] || 27) >>> 0;
const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
const SIGMA = 1.5, R = 6, kernel = [];
for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) kernel.push([dx, dy, Math.exp(-(dx * dx + dy * dy) / (2 * SIGMA * SIGMA))]);
const energia = new Float64Array(total), puesto = new Uint8Array(total);
const toca = (i, signo) => {
  const x0 = i % N, y0 = (i - x0) / N;
  for (const [dx, dy, w] of kernel) energia[((y0 + dy + N) % N) * N + ((x0 + dx + N) % N)] += signo * w;
};
const pon = i => { puesto[i] = 1; toca(i, 1); }, quita = i => { puesto[i] = 0; toca(i, -1); };
const extremo = (valor, mayor) => { let best = -1, e = mayor ? -Infinity : Infinity; for (let i = 0; i < total; i++) if (puesto[i] === valor && (mayor ? energia[i] > e : energia[i] < e)) { e = energia[i]; best = i; } return best; };
const cumulo = () => extremo(1, true), vacio = () => extremo(0, false);
// el patrón de partida: una décima parte encendida, y se relaja hasta que el cúmulo y el vacío coinciden
const unos = Math.round(total * 0.1);
for (let k = 0; k < unos;) { const i = Math.floor(rand() * total); if (!puesto[i]) { pon(i); k++; } }
for (;;) { const c = cumulo(); quita(c); const v = vacio(); if (v === c) { pon(c); break; } pon(v); }
const inicial = puesto.slice(), rango = new Uint16Array(total);
// fase 1: del patrón de partida hacia atrás (se quita siempre del cúmulo más apretado)
for (let r = unos - 1; r >= 0; r--) { const c = cumulo(); quita(c); rango[c] = r; }
// fase 2 y 3: del patrón de partida hacia adelante (se pone siempre en el vacío más grande)
energia.fill(0); puesto.fill(0);
for (let i = 0; i < total; i++) if (inicial[i]) pon(i);
for (let r = unos; r < total; r++) { const v = vacio(); pon(v); rango[v] = r; }
fs.writeFileSync(out, Buffer.from(rango.buffer));
console.log('azul:', N + '×' + N, '→', out);
