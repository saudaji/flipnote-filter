'use strict';

const fs = require('node:fs');
const { P, medir, fmt, materialNominal } = require('./mide.cjs');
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
  const rutas = Object.keys(ficha.objetivos);
  const medidas = medir(id, ficha.materialNominal ? materialNominal(stock) : stock, rutas.filter(k => !k.startsWith('look.')));
  const look = rutas.filter(k => k.startsWith('look.')).map(k => k.slice(5));
  if (look.length) {
    const final = medir(id,stock,look);
    for (const ruta of look) if (Object.hasOwn(final,ruta)) medidas['look.'+ruta]=final[ruta];
  }
  return Object.entries(ficha.objetivos).map(([magnitud, o]) => {
    if (!Object.hasOwn(medidas, magnitud)) throw Error(id + ': magnitud desconocida o inaplicable: ' + magnitud);
    const { valor: nuestro, unidad } = medidas[magnitud];
    if (unidad !== o.unidad) throw Error(id + ': ' + magnitud + ' requiere ' + unidad + ', llegó ' + o.unidad);
    const error = nuestro === null ? null : nuestro - o.valor;
    const dentro = error === null ? null : Math.abs(error) <= o.tolerancia +
      4 * Number.EPSILON * Math.max(Math.abs(nuestro), Math.abs(o.valor), o.tolerancia);
    return { ...(o.aproximado ? {aproximado:true} : {}), ...(o.diagnostico ? {diagnostico:true} : {}), magnitud, nuestro, objetivo: o.valor, tolerancia: o.tolerancia, unidad, error, dentro, peso: o.peso ?? 1, fuente: o.fuente };
  });
}

function compara(doc, perfil = 'fabrica') {
  validar(doc);
  return Object.fromEntries(Object.entries(doc.peliculas).map(([id, ficha]) => [id, filas(id, ficha, P.perfilDe(id,perfil))]));
}

function tabla(datos) {
  return Object.entries(datos).map(([id, rows]) => [id, 'magnitud\tnuestro\tobjetivo\ttolerancia\terror\t¿dentro?\tunidad\talcance\tfuente',
    ...rows.map(r => [r.magnitud, fmt(r.nuestro), fmt(r.objetivo), fmt(r.tolerancia), fmt(r.error),
      r.dentro === null ? 'N/D' : r.dentro ? 'sí' : 'no', r.unidad, r.diagnostico ? 'diagnóstico' : r.aproximado ? 'aproximado' : 'comparable', r.fuente].join('\t'))].join('\n')).join('\n\n');
}

const leer = archivo => JSON.parse(fs.readFileSync(archivo, 'utf8'));
if (require.main === module) {
  try {
    const [archivo, ...opciones] = process.argv.slice(2);
    const modo = opciones.includes('--json');
    if (!archivo || opciones.some(o => !['--json','--v138'].includes(o))) throw Error('Uso: node compara.cjs objetivos.json [--json] [--v138]');
    const datos = compara(leer(archivo), opciones.includes('--v138') ? 'v138' : 'fabrica');
    console.log(modo ? JSON.stringify(datos, null, 2) : tabla(datos));
    if (Object.values(datos).flat().some(r => r.dentro !== true)) process.exitCode = 1;
  } catch (e) { console.error(e.message); process.exitCode = 2; }
}
module.exports = { leer, validar, filas, compara, tabla };
