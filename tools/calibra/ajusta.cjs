'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { P, CANALES, banda } = require('./mide.cjs');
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
  const foto = ['curva','tramo','neutro','mascara','rms','rmsTotal','copia'];
  for (const [k,min,max,paso] of [['gamma',0.15,2.5,0.08],['dmin',0,1.5,0.04],['dmax',0.3,5,0.15]]) {
    const canales = stock.kind === 'mono' ? ['V'] : CANALES;
    canales.forEach((c,i) => {
      const indices = c === 'V' ? [0,1,2] : [i];
      const valido = v => indices.every(j => (k !== 'dmin' || stock.dmax[j] - v >= 0.25) && (k !== 'dmax' || v - stock.dmin[j] >= 0.25));
      agrega(k + '.' + c, stock[k], indices, min, max, paso, foto, valido);
    });
  }
  for (const [k,min,max,paso] of [['baseD',0,1.2,0.04],['tinteNm',-35,45,2.5],['desfase',-0.8,0.8,0.06],['gananciaDiapo',0.1,4,0.08]]) {
    if (stock[k]) CANALES.forEach((c,i) => agrega(k+'.'+c, stock[k], [i], min, max, paso, foto));
  }
  agrega('gray', stock, ['gray'], -2, 2, 0.12, foto);
  agrega('scatter', stock, ['scatter'], 0.5, 15, 0.6, ['mtf50']);
  for (let j = 0; j < 3; j++) agrega('grain.rho.' + j, stock.grain.rho, [j], 0.025, 30, 0.25, ['rms','rmsTotal']);
  const rhoInicial = stock.grain.rho.slice();
  coords.set('grain.factor', {min:0.25, max:8, paso:0.25, grupos:['rms','rmsTotal'],
    get:() => stock.grain.rho[0]/rhoInicial[0], valido:() => true,
    set:v => { stock.grain.rho = rhoInicial.map(r => r*v); }});
  agrega('grain.sat', stock.grain, ['sat'], 0, 1, 0.05, ['rms','rmsTotal']);
  return coords;
}

function ajusta(doc, id) {
  validar(doc);
  const ids = Object.keys(doc.peliculas);
  if (id === undefined && ids.length === 1) id = ids[0];
  if (!ids.includes(id)) throw Error('Elige una película incluida en el archivo.');
  if (protegidas.has(id)) throw Error('Película protegida: ' + id);
  const ficha = doc.peliculas[id], stock = structuredClone(P.STOCKS[id]);
  // Solo el ajuste que solicita soporte o tintes independientes habilita esos grados de libertad.
  for (const k of ['baseD','tinteNm','desfase']) if (ficha.parametros?.some(p => p.startsWith(k+'.'))) stock[k] = [0,0,0];
  if (ficha.parametros?.some(p => p.startsWith('gananciaDiapo.'))) {
    if (stock.kind !== 'reversal') throw Error('La carga de diapositiva requiere material reversible');
    stock.gananciaDiapo = P.slidePrint(P.prepare(id,{calibracion:'fabrica'})).gain.slice();
  }
  const coords = coordenadas(stock);
  const grupos = new Set(Object.keys(ficha.objetivos).map(k => k.split('.')[0]));
  const nombres = ficha.parametros ?? [...coords].filter(([k, c]) => k !== 'grain.factor' && c.grupos.some(g => grupos.has(g))).map(([k]) => k);
  if (!Array.isArray(nombres) || !nombres.length || new Set(nombres).size !== nombres.length ||
      (nombres.includes('grain.factor') && nombres.some(k => k.startsWith('grain.rho.'))) || nombres.some(k => !coords.has(k))) throw Error('Sin coordenadas ajustables o lista de parámetros inválida.');
  const seleccion = nombres.map(k => coords.get(k)), valores = () => Object.fromEntries(nombres.map(k => [k, coords.get(k).get()]));
  let evaluaciones = 0;
  const evaluar = () => {
    evaluaciones++;
    const rows = filas(id, ficha, stock).filter(r => !r.diagnostico);
    if (!rows.length) return Infinity;
    if (rows.some(r => r.error === null)) return Infinity;
    return Math.sqrt(rows.reduce((s,r) => s + r.peso * (r.error / r.tolerancia) ** 2, 0) / rows.reduce((s,r) => s + r.peso, 0));
  };
  const antes = valores();
  // Los grados de libertad nuevos pueden cambiar la preparación de la variante.
  // La línea base siempre se lee del material de fábrica sin esos campos.
  const fabrica = filas(id,ficha).filter(r => !r.diagnostico);
  const errorAntes = fabrica.length && fabrica.every(r => r.error !== null)
    ? Math.sqrt(fabrica.reduce((s,r) => s+r.peso*(r.error/r.tolerancia)**2,0)/fabrica.reduce((s,r)=>s+r.peso,0)) : Infinity;
  if (!Number.isFinite(errorAntes)) throw Error('Hay objetivos sin medición comparable.');
  let sigmaCapas;
  if (ficha.ajustarDispersion) {
    sigmaCapas = CANALES.map(c => {
      const hz = ficha.objetivos['mtf50.grande.'+c]?.valor;
      if (!(hz > 0 && Number.isFinite(hz))) throw Error('MTF50 debe ser positiva por capa');
      return P.clamp(1000*Math.sqrt(Math.log(2)/2)/(Math.PI*hz),0.5,20);
    });
    stock.sigmaCapas = sigmaCapas;
  }
  let bandas;
  if (ficha.ajustarBandas && !stock.shoot && stock.kind !== 'mono') {
    bandas = CANALES.map((c, i) => {
      const m = banda(P.LAM, stock.sens[i]);
      const [p,l,r] = ['pico','izq','der'].map(k => ficha.objetivos['sens.'+c+'.'+k]?.valor);
      if (!(l < p && p < r && m.izq < m.pico && m.pico < m.der)) throw Error('Banda espectral incompleta');
      const meseta = c === 'B' ? ficha.mesetaAzulNm || 0 : 0;
      if (!Number.isFinite(meseta) || p+meseta <= l || p+meseta >= r) throw Error('Meseta fuera de banda');
      const centro = Math.round(p / 5) * 5;
      return [P.clamp(centro-m.pico,-65,65),P.clamp((centro-l+Math.min(0,meseta))/(m.pico-m.izq),0.15,6),
        P.clamp((r-centro-Math.max(0,meseta))/(m.der-m.pico),0.15,6),meseta];
    });
    stock.sens = P.bandasDe(P.STOCKS[id], bandas);
  }
  let error = evaluar(), escala = 1, vueltas = 0;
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
  return { version: 1, pelicula: id, ...(bandas ? { bandas } : {}), ...(sigmaCapas ? { sigmaCapas } : {}), antes, despues: valores(), errorAntes, errorDespues: error, evaluaciones, vueltas,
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
