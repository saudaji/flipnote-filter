'use strict';

const fs = require('node:fs');
const { P, medir, fmt } = require('./mide.cjs');
const objeto = v => v !== null && typeof v === 'object' && !Array.isArray(v);

function validar(doc) {
  if (doc?.version !== 1 || !objeto(doc.peliculas) || !Object.keys(doc.peliculas).length)
    throw Error('Se requiere version 1 y al menos una película.');
  for (const [id, ficha] of Object.entries(doc.peliculas)) {
    if (!Object.hasOwn(P.STOCKS, id)) throw Error('Película desconocida: ' + id);
    if (!objeto(ficha?.objetivos) || !Object.keys(ficha.objetivos).length) throw Error(id + ': faltan objetivos');
    for (const [ruta, o] of Object.entries(ficha.objetivos)) {
      if (!objeto(o) || !Number.isFinite(o.valor) || !(Number.isFinite(o.tolerancia) && o.tolerancia > 0) ||
          typeof o.fuente !== 'string' || !o.fuente.trim() || typeof o.unidad !== 'string' ||
          (o.peso !== undefined && !(Number.isFinite(o.peso) && o.peso > 0))) throw Error(id + ': objetivo inválido en ' + ruta);
    }
  }
  return doc;
}

function filas(id, ficha, stock = P.STOCKS[id]) {
  const medidas = medir(id, stock, Object.keys(ficha.objetivos));
  return Object.entries(ficha.objetivos).map(([magnitud, o]) => {
    if (!Object.hasOwn(medidas, magnitud)) throw Error(id + ': magnitud desconocida o inaplicable: ' + magnitud);
    const { valor: nuestro, unidad } = medidas[magnitud];
    if (unidad !== o.unidad) throw Error(id + ': ' + magnitud + ' requiere ' + unidad + ', llegó ' + o.unidad);
    const error = nuestro === null ? null : nuestro - o.valor;
    const dentro = error === null ? null : Math.abs(error) <= o.tolerancia +
      4 * Number.EPSILON * Math.max(Math.abs(nuestro), Math.abs(o.valor), o.tolerancia);
    return { magnitud, nuestro, objetivo: o.valor, tolerancia: o.tolerancia, unidad, error, dentro, peso: o.peso ?? 1, fuente: o.fuente };
  });
}

function compara(doc) {
  validar(doc);
  return Object.fromEntries(Object.entries(doc.peliculas).map(([id, ficha]) => [id, filas(id, ficha)]));
}

function tabla(datos) {
  return Object.entries(datos).map(([id, rows]) => [id, 'magnitud\tnuestro\tobjetivo\ttolerancia\terror\t¿dentro?\tunidad\tfuente',
    ...rows.map(r => [r.magnitud, fmt(r.nuestro), fmt(r.objetivo), fmt(r.tolerancia), fmt(r.error),
      r.dentro === null ? 'N/D' : r.dentro ? 'sí' : 'no', r.unidad, r.fuente].join('\t'))].join('\n')).join('\n\n');
}

const leer = archivo => JSON.parse(fs.readFileSync(archivo, 'utf8'));
if (require.main === module) {
  try {
    const [archivo, modo, ...otros] = process.argv.slice(2);
    if (!archivo || (modo && modo !== '--json') || otros.length) throw Error('Uso: node compara.cjs objetivos.json [--json]');
    const datos = compara(leer(archivo));
    console.log(modo ? JSON.stringify(datos, null, 2) : tabla(datos));
    if (Object.values(datos).flat().some(r => r.dentro !== true)) process.exitCode = 1;
  } catch (e) { console.error(e.message); process.exitCode = 2; }
}
module.exports = { leer, validar, filas, compara, tabla };
