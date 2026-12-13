// SONO · la letra a mano (docs/sono-mano.js): geometría pura, sin página. Vacío → sin trazos; la misma semilla
// repite los recorridos y otra los cambia sin cambiar de mano; un carácter fuera del repertorio se escribe «?»;
// y la regla de los títulos largos: nunca se encogen bajo el mínimo de ojo, antes dos renglones si el soporte los
// admite y después puntos suspensivos. Las escalas son las de cada soporte medidas a 741 × 395 @2 y 1280 × 800.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const fuente = fs.readFileSync(path.join(__dirname, '..', 'docs', 'sono-mano.js'), 'utf8');
const ctx = {}; ctx.globalThis = ctx; vm.createContext(ctx);
vm.runInContext(fuente, ctx);
const mano = ctx.sonoMano;
const paso = t => console.log('✓ ' + t);

// Sin DOM ni dependencias.
assert.doesNotMatch(fuente, /document|window|fetch|import\(|require\(/);
assert.equal(typeof mano, 'function');
assert.equal(typeof mano.rotulo, 'function');

const caja = { x: 8, y: 1, ancho: 198, alto: 25.3 };
for (const vacio of ['', '   ', '\n', null, undefined]) {
  assert.deepEqual(Array.from(mano(vacio, caja, 98)), [], 'vacío: ' + JSON.stringify(vacio));
  assert.equal(mano.rotulo(vacio, caja, 98, { escala: 1 }).trazos.length, 0);
}
assert.deepEqual(Array.from(mano('Bahía', { x: 0, y: 0, ancho: 0, alto: 20 }, 98)), [], 'caja sin ancho');
paso('vacío → sin trazos');

const firma = t => JSON.stringify(t);
const a = mano('Bahía / 98', caja, 98), b = mano('Bahía / 98', caja, 98), c = mano('Bahía / 98', caja, 19);
assert.ok(a.length > 10);
assert.equal(firma(a), firma(b), 'la misma semilla repite los recorridos');
assert.notEqual(firma(a), firma(c), 'otra semilla los cambia');
// Cambia el pulso, no la mano: el mismo número de gestos y la tinta dentro de la caja.
assert.equal(new Set(c.map(t => t.d[0])).size, 1);
for (const t of [...a, ...c]) {
  assert.match(t.d, /^M[\d. L-]+$/);
  for (const n of t.d.slice(1).split(/[ML ]/).filter(Boolean).map(Number)) assert.ok(Number.isFinite(n));
  assert.ok(t.grosor > 0 && t.opacidad > 0 && t.opacidad <= 1);
}
// Semillas de cadena, como las deriva cada soporte.
assert.equal(firma(mano('Nubes', caja, '98-1')), firma(mano('Nubes', caja, '98-1')));
assert.notEqual(firma(mano('Nubes', caja, '98-1')), firma(mano('Nubes', caja, '98-2')));
paso('misma semilla → mismos trazos; otra semilla → otros');

// Fuera del repertorio: el signo de interrogación, con la misma semilla.
for (const raro of ['€', '中', '@', '#'])
  assert.equal(firma(mano('a' + raro + 'b', caja, 7)), firma(mano('a?b', caja, 7)), raro);
paso('carácter fuera del repertorio → «?»');

// Toda la tinta dentro de la caja (acentos, colas y la punta redonda incluidos).
function dentro(trazos, q) {
  for (const t of trazos) {
    const n = t.d.slice(1).split(/[ML ]/).filter(Boolean).map(Number);
    for (let i = 0; i < n.length; i += 2) {
      assert.ok(n[i] >= q.x - .01 && n[i] <= q.x + q.ancho + .01, 'x ' + n[i]);
      assert.ok(n[i + 1] >= q.y - .5 && n[i + 1] <= q.y + q.alto + .5, 'y ' + n[i + 1]);
    }
  }
}
dentro(mano('¡Mañana, pingüino! / 07', caja, 98), caja);

// ── La regla de los títulos largos ──
// Cajas y escalas (píxeles CSS por unidad) de cada soporte en producto, medidas a 741 × 395 @2 con el soporte a la
// vista (sin ampliar) y la cinta de la casetera también a 1280 × 800: la tira de la cinta en la casetera, la cinta en
// la caja, la etiqueta inferior de la funda junto al plato, la tira de la funda en el cajón y la banda de la ficha
// (en la guía, la de delante; en la ranura).
const SOPORTES = {
  'cinta · casetera 741': [{ x: 8, y: 1, ancho: 198, alto: 25.3 }, 1.045, 2],
  'cinta · casetera 1280': [{ x: 8, y: 1, ancho: 198, alto: 25.3 }, 1.806, 2],
  'cinta · caja 741': [{ x: 8, y: 1, ancho: 198, alto: 25.3 }, .579, 2],
  'funda · plato 741': [{ x: 4, y: 1, ancho: 125, alto: 23 }, .94, 2],
  'funda · cajón 741': [{ x: 4, y: 1, ancho: 106, alto: 25 }, .884, 2],
  'ficha · guía 741': [{ x: 0, y: 0, ancho: 121, alto: 24 }, .926, 2],
  'ficha · ranura 741': [{ x: 0, y: 0, ancho: 121, alto: 24 }, .788, 2],
};
const CORTO = 'Bahía / 98', MEDIANO = 'Lluvia en la calle', LARGO = 'Master final de la sesión del domingo v3';
const MIN = mano.MINIMO;
assert.ok(MIN >= 4 && MIN <= 6, 'mínimo de ojo en píxeles CSS: ' + MIN);
for (const [nombre, [q, escala, renglones]] of Object.entries(SOPORTES)) {
  const r = {};
  for (const t of [CORTO, MEDIANO, LARGO]) {
    const x = r[t] = mano.rotulo(t, q, '98', { escala, renglones });
    assert.ok(x.trazos.length > 0, nombre + ' ' + t);
    dentro(x.trazos, q);
    // Nunca más chico que el mínimo, salvo una caja que ni el título corto alcanza: entonces todo a esa altura.
    const tope = mano.rotulo('Ag', q, '98', { escala, renglones }).ojo;
    assert.ok(x.ojo >= Math.min(MIN, tope) - .01, nombre + ' · ' + t + ' · ojo ' + x.ojo.toFixed(2) + ' px');
    assert.ok(x.renglones <= renglones);
    if (x.recortado) {
      assert.match(x.texto, /…$/, nombre + ' · recorte con puntos');
      const limpio = x.texto.replace(/\n/g, ' ').replace(/…$/, '');
      assert.ok(t.startsWith(limpio), nombre + ' · el recorte es un principio del título: ' + x.texto);
    } else assert.equal(x.texto.replace(/\n/g, ' '), t);
    // Lo mismo dos veces, el mismo objeto (memoria): un cuadro no recompone.
    assert.equal(mano.rotulo(t, q, '98', { escala, renglones }), x);
  }
  // El corto nunca se recorta; el largo nunca se encoge entero hasta no leerse.
  assert.equal(r[CORTO].recortado, false, nombre);
  const encogido = mano.rotulo(LARGO, q, '98', { escala, renglones: 1, minimo: 0 });
  if (encogido.ojo < MIN) assert.ok(r[LARGO].recortado || r[LARGO].renglones === 2, nombre + ': el largo no se encoge entero');
  console.log('  ' + nombre.padEnd(24) + [CORTO, MEDIANO, LARGO].map(t => JSON.stringify(r[t].texto) + ' ' + r[t].ojo.toFixed(1) + ' px').join(' · '));
}
// La casetera a tamaño de teléfono: el largo se recorta (ni entero ni en dos renglones cabe a 4,5 px); a 1280 cabe.
const tel = mano.rotulo(LARGO, SOPORTES['cinta · casetera 741'][0], '98', { escala: 1.044, renglones: 2 });
assert.equal(tel.recortado, true);
assert.equal(mano.rotulo(LARGO, SOPORTES['cinta · casetera 1280'][0], '98', { escala: 1.806, renglones: 2 }).recortado, false);
// Una caja que admite dos renglones parte por palabra antes de recortar.
const alta = mano.rotulo(LARGO, { x: 0, y: 0, ancho: 198, alto: 60 }, '98', { escala: 1.044, renglones: 2 });
assert.equal(alta.renglones, 2); assert.equal(alta.recortado, false);
assert.ok(alta.ojo >= MIN);
assert.equal(alta.texto.replace('\n', ' '), LARGO);
// Una palabra sola más larga que la caja: por letra.
const palabra = mano.rotulo('Supercalifragilisticoespialidoso', { x: 0, y: 0, ancho: 120, alto: 25 }, 3, { escala: .8 });
assert.ok(palabra.recortado && /^Supercal\S*…$/.test(palabra.texto), palabra.texto);
assert.ok(palabra.ojo >= MIN - .01);
paso('títulos largos: mínimo de ' + MIN + ' px de ojo, dos renglones por palabra, puntos suspensivos');
console.log('SONO · letra a mano: vacío, semillas, repertorio y títulos largos');
