// Cubo de 33 lados y su error en 4096 colores por película.
// node tests/film-lut.cjs --fisica   |   FLIP_URL=http://127.0.0.1:8772 node tests/film-lut.cjs
'use strict';
const assert = require('node:assert/strict');
const { STOCKS } = require('../docs/film.js');
const { cube, flatColor } = require('../docs/film-lut.js');

const COLORS = Array.from({ length: 4096 }, (_, i) => [i % 16, (i >> 4) % 16, i >> 8].map(v => v * 17));
const unit = rgb => rgb.map(v => v / 255);

function parse(text) {
  let title, size, min, max;
  const values = [];
  for (const line of text.trim().split(/\r?\n/)) {
    if (line.startsWith('#')) continue;
    if (line.startsWith('TITLE ')) { title = line.match(/^TITLE "([^"]+)"$/)?.[1]; continue; }
    if (line.startsWith('LUT_3D_SIZE ')) { size = Number(line.slice(12)); continue; }
    if (line.startsWith('DOMAIN_MIN ')) { min = line.slice(11).trim().split(/\s+/).map(Number); continue; }
    if (line.startsWith('DOMAIN_MAX ')) { max = line.slice(11).trim().split(/\s+/).map(Number); continue; }
    const row = line.trim().split(/\s+/).map(Number);
    assert.ok(row.length === 3 && row.every(v => Number.isFinite(v) && v >= 0 && v <= 1), 'terna RGB válida');
    values.push(...row);
  }
  assert.match(title, /^FLIP - /);
  assert.equal(size, 33);
  assert.deepEqual(min, [0, 0, 0]);
  assert.deepEqual(max, [1, 1, 1]);
  assert.equal(values.length / 3, 35937);
  return values;
}

// Lector independiente. Los ocho vértices aportan el peso de su distancia en cada eje.
function trilinear(values, rgb) {
  const xyz = rgb.map(component => component * 32), low = xyz.map(v => Math.min(31, Math.floor(v)));
  const f = xyz.map((v, c) => v - low[c]), color = [0, 0, 0];
  for (let b = 0; b < 2; b++) for (let g = 0; g < 2; g++) for (let r = 0; r < 2; r++) {
    const offset = 3 * ((low[2] + b) * 1089 + (low[1] + g) * 33 + low[0] + r);
    const weight = (b ? f[2] : 1 - f[2]) * (g ? f[1] : 1 - f[1]) * (r ? f[0] : 1 - f[0]);
    for (let c = 0; c < 3; c++) color[c] += values[offset + c] * weight;
  }
  return color;
}
function errors(actual, reference) {
  let total = 0, max = 0, above2 = 0, worst;
  for (let i = 0; i < actual.length; i++) {
    let peak = 0;
    for (let c = 0; c < 3; c++) {
      const diff = Math.abs(actual[i][c] - reference[i][c]) * 255;
      total += diff;
      peak = Math.max(peak, diff);
      if (diff > max) { max = diff; worst = { rgb: COLORS[i], channel: c }; }
    }
    if (peak > 2) above2++;
  }
  return { mean: total / (actual.length * 3), max, above2, worst };
}

// Dentro de una celda la LUT es lineal al mover un solo canal. La desviación del punto medio
// frente a la cuerda, dividida entre dos, es un piso para el error máximo de cualquier ajuste.
function lowerBound(color, where) {
  let bound = 0;
  for (let axis = 0; axis < 3; axis++) {
    const rgb = unit(where.rgb), start = Math.min(31, Math.floor(rgb[axis] * 32)) / 32;
    const marks = Array.from({ length: 33 }, (_, i) => {
      rgb[axis] = start + i / 1024;
      return color(rgb)[where.channel] * 255;
    });
    for (let i = 0; i < marks.length - 2; i++) for (let step = 1; i + step * 2 < marks.length; step++) {
      bound = Math.max(bound, Math.abs(marks[i + step] - (marks[i] + marks[i + 2 * step]) / 2) / 2);
    }
  }
  return bound;
}

function physics() {
  const cases = [];
  for (const [stock, stockData] of Object.entries(STOCKS)) {
    const look = { stock }, model = flatColor(look), values = parse(cube(look));
    const sampled = COLORS.map(rgb => trilinear(values, unit(rgb)));
    const point = COLORS.map(rgb => model(unit(rgb)));
    const fit = errors(sampled, point);
    assert.ok(fit.mean < (stockData.kind === 'mono' ? 0.85 : 0.5), stock + ': error medio de interpolación ' + fit.mean);
    console.log('PUNTUAL', stock, 'medio', fit.mean.toFixed(3), 'máximo', fit.max.toFixed(3), 'peor RGB', fit.worst.rgb.join('/'));
    cases.push({ look, sampled, point, fit });
  }
  // Conserva la demostración del límite de la interpolación en el perfil donde se midió.
  const look = { stock: 'CALLE400', calibracion: 'fabrica' };
  const values = parse(cube(look)), model = flatColor(look);
  const fit = errors(COLORS.map(rgb => trilinear(values, unit(rgb))), COLORS.map(rgb => model(unit(rgb))));
  const withHue = lowerBound(model, fit.worst), stock = STOCKS[look.stock], original = stock.luces;
  let withoutHue;
  try {
    stock.luces = { ...original, hue: 0 };
    withoutHue = lowerBound(flatColor(look), fit.worst);
  } finally { stock.luces = original; }
  assert.ok(withHue > 2 && withHue > withoutHue * 2, 'el matiz de LUCES llega a curvarse dentro de una celda');
  console.log('PISO DEL MÁXIMO', look.stock, 'matiz activo', withHue.toFixed(3), 'matiz aislado en cero', withoutHue.toFixed(3));

  const portrait = { stock: 'RETRATO400' }, repeat = cube(portrait);
  assert.equal(cube(portrait), repeat, 'dos exportaciones del mismo look son idénticas');
  assert.equal(cube({ ...portrait, calibracion: 'v138' }), repeat);
  assert.notEqual(cube({ ...portrait, calibracion: 'fabrica' }), repeat, 'calibración aprobada en la LUT');
  assert.match(repeat, /^# Entrada y salida: sRGB/m);
  assert.match(repeat, /grano, halacion, contraste local, resplandor/);
  for (const [control, value] of Object.entries({ cyan: 15, magenta: -16, yellow: 26, copy: 1, luces: 0, ev: 1, push: 1, paper: 3, light: 2 })) {
    assert.notEqual(cube({ ...portrait, [control]: value }), repeat, 'la LUT responde a ' + control);
  }
  const mono = { stock: 'BNCLASICO400' }, neutral = cube(mono);
  assert.notEqual(cube({ ...mono, filter: 3 }), neutral);
  assert.notEqual(cube({ ...mono, toner: 2 }), neutral);

  // La primera fila con rojo distinto tiene que seguir sobre el eje rojo.
  const rgb = [1 / 32, 0, 0], row = parse(repeat).slice(3, 6);
  row.forEach((v, i) => assert.ok(Math.abs(v - flatColor(portrait)(rgb)[i]) < 1e-7));
  console.log('FÍSICA LUT PASS');
  return cases;
}

async function graphics(cases) {
  const { launch, URL } = require('./lib/harness.cjs');
  const browser = await launch();
  try {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    await context.route('**/film-lut-medida.html', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html>
    <script>
      // El sombreador que usa FILM sin destinos flotantes calcula el color puntual y suprime
      // todas las pasadas de vecinos. El resto, incluida la tabla de copia, lo hace el motor real.
      const getExtension = WebGL2RenderingContext.prototype.getExtension;
      WebGL2RenderingContext.prototype.getExtension = function (name) {
        if (/^EXT_color_buffer_/.test(name)) return null;
        return getExtension.call(this, name);
      };
    </script><script src="./film.js"></script>` }));
    const page = await context.newPage();
    await page.goto(URL + '/film-lut-medida.html');
    const render = (look, colors) => page.evaluate(({ look, colors }) => {
      const patch = 8, side = 64 * patch;
      const source = document.createElement('canvas'); source.width = source.height = side;
      const ctx = source.getContext('2d');
      colors.forEach((rgb, i) => {
        ctx.fillStyle = 'rgb(' + rgb.join(',') + ')';
        ctx.fillRect((i % 64) * patch, (i >> 6) * patch, patch, patch);
      });
      if (!flipFilm.develop(source, { ...look, grain: false, seed: 8.73 }) || flipFilm.state().float) throw new Error('sin ruta puntual');
      const { data } = flipFilm.read();
      return colors.map((_, i) => {
        const at = (i % 64) * patch, top = (i >> 6) * patch, mean = [0, 0, 0];
        for (let y = 1; y <= 6; y++) for (let x = 1; x <= 6; x++) {
          const off = ((top + y) * side + at + x) * 4;
          for (let c = 0; c < 3; c++) mean[c] += data[off + c] / (36 * 255);
        }
        return mean;
      });
    }, { look, colors });
    for (const { look, sampled, point } of cases) {
      const gpu = await render(look, COLORS);
      const model = errors(point, gpu), fit = errors(sampled, gpu);
      console.log('GPU', look.stock, 'LUT medio/máx', fit.mean.toFixed(3), fit.max.toFixed(3), 'colores >2', fit.above2, 'puntual medio/máx', model.mean.toFixed(3), model.max.toFixed(3));
      assert.ok(model.mean < 0.5, look.stock + ': física puntual frente al motor ' + JSON.stringify(model));
      assert.ok(fit.mean < (STOCKS[look.stock].kind === 'mono' ? 0.9 : 0.5), look.stock + ': interpolación frente al motor ' + JSON.stringify(fit));
    }

    // Tres rojos equidistantes en la misma celda, con verde y azul fijos.
    const proof = [[49, 255, 221], [52, 255, 221], [55, 255, 221]];
    const blue = (await render({ stock: 'CALLE400', calibracion: 'fabrica' }, proof)).map(rgb => rgb[2] * 255);
    const bound = Math.abs(blue[1] - (blue[0] + blue[2]) / 2) / 2;
    // (el FILM anterior tenía aquí un salto de más de 20; con FILM 83 el matiz ya no salta y la recta alcanza)
    if (globalThis.FLIP_FILM83) assert.ok(bound < 1, 'FILM 83 sin salto dentro de esta celda: ' + bound);
    else assert.ok(bound > 20, 'el render confirma el límite de una recta dentro de esta celda');
    console.log('PISO GPU CALLE400', bound.toFixed(3), 'azul', blue.map(v => v.toFixed(3)).join('/'));
  } finally { await browser.close(); }
}

module.exports = { parse, trilinear };

if (require.main === module) (async () => {
  const cases = physics();
  if (!process.argv.includes('--fisica')) await graphics(cases);
  console.log('FILM LUT PASS');
})().catch(error => { console.error(error); process.exitCode = 1; });
