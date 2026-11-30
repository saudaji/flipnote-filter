'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { P, CANALES } = require('./mide.cjs');
const { validar, filas, leer } = require('./compara.cjs');

const protegidas = new Set(['BNORTO80', 'BNNOCHE3200']);

// Todas las coordenadas actúan sobre parámetros existentes de una sola emulsión.
// La plata tiene una sola curva física; sus tres entradas siempre se mueven juntas.
function coordenadas(stock) {
  const coords = new Map();
  function agrega(nombre, obj, campos, min, max, paso, grupos, valido = () => true) {
    coords.set(nombre, { min, max, paso, grupos, get: () => obj[campos[0]],
      set: valor => { for (const campo of campos) obj[campo] = valor; }, valido });
  }
  const foto = ['curva','mascara','rms','rmsTotal','copia'];
  for (const [k,min,max,paso] of [['gamma',0.15,2.5,0.08],['dmin',0,1.5,0.04],['dmax',0.3,5,0.15]]) {
    const canales = stock.kind === 'mono' ? ['V'] : CANALES;
    canales.forEach((c,i) => {
      const indices = c === 'V' ? [0,1,2] : [i];
      const valido = v => indices.every(j => (k !== 'dmin' || stock.dmax[j] - v >= 0.25) && (k !== 'dmax' || v - stock.dmin[j] >= 0.25));
      agrega(k + '.' + c, stock[k], indices, min, max, paso, foto, valido);
    });
  }
  agrega('gray', stock, ['gray'], -2, 2, 0.12, foto);
  agrega('scatter', stock, ['scatter'], 0.5, 15, 0.6, ['mtf50']);
  for (let j = 0; j < 3; j++) agrega('grain.rho.' + j, stock.grain.rho, [j], 0.025, 30, 0.25, ['rms','rmsTotal']);
  agrega('grain.sat', stock.grain, ['sat'], 0, 1, 0.05, ['rms','rmsTotal']);
  return coords;
}

function ajusta(doc, id) {
  validar(doc);
  const ids = Object.keys(doc.peliculas);
  if (id === undefined && ids.length === 1) id = ids[0];
  if (!ids.includes(id)) throw Error('Elige una película incluida en el archivo.');
  if (protegidas.has(id)) throw Error('Película protegida: ' + id);
  const ficha = doc.peliculas[id], stock = structuredClone(P.STOCKS[id]), coords = coordenadas(stock);
  const grupos = new Set(Object.keys(ficha.objetivos).map(k => k.split('.')[0]));
  const nombres = ficha.parametros ?? [...coords].filter(([, c]) => c.grupos.some(g => grupos.has(g))).map(([k]) => k);
  if (!Array.isArray(nombres) || !nombres.length || new Set(nombres).size !== nombres.length ||
      nombres.some(k => !coords.has(k))) throw Error('Sin coordenadas ajustables o lista de parámetros inválida.');
  const seleccion = nombres.map(k => coords.get(k)), valores = () => Object.fromEntries(nombres.map(k => [k, coords.get(k).get()]));
  let evaluaciones = 0;
  const evaluar = () => {
    evaluaciones++;
    const rows = filas(id, ficha, stock);
    if (rows.some(r => r.error === null)) return Infinity;
    return Math.sqrt(rows.reduce((s,r) => s + r.peso * (r.error / r.tolerancia) ** 2, 0) / rows.reduce((s,r) => s + r.peso, 0));
  };
  const antes = valores(), errorAntes = evaluar();
  if (!Number.isFinite(errorAntes)) throw Error('Hay objetivos sin medición comparable.');
  let error = errorAntes, escala = 1, vueltas = 0;
  for (; vueltas < 120 && escala >= 0.0001 && error > 1e-9; vueltas++) {
    let mejoro = false;
    for (const c of seleccion) {
      const origen = c.get();
      let mejor = origen;
      for (const signo of [-1,1]) {
        const v = Math.max(c.min, Math.min(c.max, origen + signo * escala * c.paso));
        if (v === origen || !c.valido(v)) continue;
        c.set(v);
        const candidato = evaluar();
        if (candidato < error - 1e-12) { error = candidato; mejor = v; mejoro = true; }
      }
      c.set(mejor);
    }
    if (!mejoro) escala /= 2;
  }
  return { version: 1, pelicula: id, antes, despues: valores(), errorAntes, errorDespues: error, evaluaciones, vueltas,
    cotas: Object.fromEntries(nombres.map(k => [k,[coords.get(k).min,coords.get(k).max]])), comparacion: filas(id,ficha,stock) };
}

// Publicación atómica sin pisar una propuesta previa. Una repetición idéntica es idempotente.
function guardar(p, dir = process.cwd()) {
  const destino = path.join(dir, 'propuesta-' + p.pelicula + '.json'), contenido = JSON.stringify(p, null, 2) + '\n';
  const tmp = fs.mkdtempSync(path.join(dir,'.calibra-'));
  try {
    const archivo = path.join(tmp,'propuesta');
    fs.writeFileSync(archivo, contenido);
    try { fs.linkSync(archivo, destino); }
    catch (e) {
      if (e.code !== 'EEXIST') throw e;
      if (fs.readFileSync(destino,'utf8') !== contenido) throw Error('Ya existe otra propuesta en ' + destino);
    }
  } finally { fs.rmSync(tmp, {recursive:true,force:true}); }
  return destino;
}

if (require.main === module) {
  try {
    const [archivo, id, ...otros] = process.argv.slice(2);
    if (!archivo || otros.length) throw Error('Uso: node ajusta.cjs objetivos.json [PELÍCULA]');
    const p = ajusta(leer(archivo), id);
    console.log(guardar(p) + ' · error ' + p.errorAntes.toPrecision(5) + ' → ' + p.errorDespues.toPrecision(5));
  } catch (e) { console.error(e.message); process.exitCode = 2; }
}
module.exports = { ajusta, guardar };
