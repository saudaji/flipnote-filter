'use strict';

const P = require('../../docs/film.js'); // misma salida CommonJS de la física que lee la guarda
const { bandas, lector } = require('./densitometro.cjs');
const CANALES = ['R', 'G', 'B'];
const FORMATOS = ['super8', 'super16', 'medio', '35mm', '6x7', '4x5'];
const PARCHES = { gris18: [0.18,0.18,0.18], rojo: [1,0,0], verde: [0,1,0], azul: [0,0,1],
  cian: [0,1,1], magenta: [1,0,1], amarillo: [1,1,0] };
const igual = v => [v, v, v];
const visual = lector(P.LAM, bandas.V);
const lectores = Object.fromEntries(['M','A'].map(k => [k, bandas[k].map(b => lector(P.LAM, b))]));
const gris = PARCHES.gris18;
const log2 = Math.log10(2);

function banda(lambda, s) {
  const pico = s.indexOf(Math.max(...s)), mitad = s[pico] / 2;
  function borde(paso) {
    for (let i = pico + paso; i >= 0 && i < s.length; i += paso) {
      if (s[i] <= mitad) {
        const j = i - paso;
        return lambda[j] + (lambda[i] - lambda[j]) * (mitad - s[j]) / (s[i] - s[j]);
      }
    }
    return null;
  }
  const izq = borde(-1), der = borde(1);
  return { pico: lambda[pico], izq, der, ancho: izq === null || der === null ? null : der - izq };
}

function raiz(f, a, b) {
  const fa = f(a), fb = f(b);
  if (fa === 0) return a;
  if (fb === 0) return b;
  if (fa * fb > 0) return null;
  for (let i = 0; i < 42; i++) {
    const m = (a + b) / 2;
    if ((f(m) > 0) === (fa > 0)) a = m;
    else b = m;
  }
  return (a + b) / 2;
}

// La regla tiene marcas a 0,20 y 2,20 y su origen se desliza sobre el velo.
// D(x) es la primera intersección. La segunda está a dos unidades sobre esa recta.
function indiceContraste(D, velo, bajo, alto) {
  const residuo = x => {
    const seno = Math.min(1, Math.max(0, (D(x) - velo) / 0.2));
    return D(x + 2 * Math.sqrt(1 - seno * seno)) - velo - 2.2 * seno;
  };
  let anterior = bajo;
  for (let x = bajo + 0.04; x <= alto; x += 0.04) {
    if (residuo(anterior) > 0 && residuo(x) <= 0) {
      const corte = raiz(residuo, anterior, x), seno = (D(corte) - velo) / 0.2;
      if (seno > 0 && seno < 1) return seno / Math.sqrt(1 - seno * seno);
    }
    anterior = x;
  }
  return null;
}

function curva(D, dmin, dmax, reversal, bajo, alto) {
  const cruce = d => raiz(x => D(x) - d, bajo, alto);
  const pie = cruce(dmin + 0.1), hombro = cruce(dmax - 0.1);
  let gamma = 0;
  // Pendiente firmada del tramo de mayor pendiente, ventana 0,20 log H.
  for (let x = bajo; x <= alto - 0.2; x += 0.025) {
    const pendiente = (D(x + 0.2) - D(x)) / 0.2;
    if (Math.abs(pendiente) > Math.abs(gamma)) gamma = pendiente;
  }
  return { dmin, dmax, gamma, ci: reversal ? null : indiceContraste(D, dmin, bajo, alto),
    velocidad: reversal ? null : pie, latitud: dmax - dmin > 0.2 && pie !== null && hombro !== null ? Math.abs(hombro - pie) / log2 : null };
}

function interp(a, t) {
  const pos = Math.min(a.length - 1, Math.max(0, t)), i = Math.floor(pos);
  return a[i] + (pos - i) * (a[Math.min(i + 1, a.length - 1)] - a[i]);
}

function instrumento(f, copia) {
  const cv = f.curves[0];
  function transmite(n) {
    const t = copia.through(n);
    return f.reversal ? t.map((v, i) => v / P.D65[i]) : t;
  }
  const mideVisual = f.mono ? n => cv.dmin + n[0] * cv.range : n => visual(transmite(n));
  const lee = f.mono ? n => [mideVisual(n)] : n => {
    const t = transmite(n);
    return lectores[f.reversal ? 'A' : 'M'].map(leer => leer(t));
  };
  const estado = x => {
    const { D } = P.develop(f, null, gris, x / log2, 0);
    return D.map((d, i) => (d - f.curves[i].dmin) / f.curves[i].range);
  };
  return { lee, mideVisual, estado, transmite };
}

function rms(f, inst, D) {
  const x = raiz(v => inst.mideVisual(inst.estado(v)) - D, -6, 8);
  if (x === null) return null;
  const n = inst.estado(x), tabla = P.curveTable(f), gruesos = [], finos = [], propios = [];
  for (let c = 0; c < (f.mono ? 1 : 3); c++) {
    // La LUT da sigma en n por micra de lado, a la exposición efectiva de cada capa.
    const cv = f.curves[c], logH = raiz(v => (cv.D(v) - cv.dmin) / cv.range - n[c], tabla.x0, tabla.x1);
    if (logH === null) return null;
    const pos = (logH - tabla.x0) / (tabla.x1 - tabla.x0) * (tabla.n - 1);
    const lo = n.slice(), hi = n.slice(), h = 1e-5;
    lo[c] -= h; hi[c] += h;
    const derivada = (inst.mideVisual(hi) - inst.mideVisual(lo)) / (2 * h);
    const sigma = arr => {
      const i = Math.min(Math.floor(pos), tabla.n - 2), a = arr[4 * i + c];
      return derivada * (a + (pos - i) * (arr[4 * (i + 1) + c] - a));
    };
    gruesos.push(sigma(tabla.coarse)); finos.push(sigma(tabla.fine)); propios.push(sigma(tabla.noise));
  }
  const suma = a => a.reduce((s,v) => s + v, 0), tie = P.tieOf(f.stock);
  const varianza = tie * (suma(gruesos) ** 2 + suma(finos) ** 2) + (1 - tie) * suma(propios.map(v => v*v));
  return 1000 * Math.sqrt(varianza / (Math.PI * 24 ** 2));
}

// Referencia en proceso normal para los looks con plata retenida o tintes permutados.
function materialNominal(stock) {
  return stock.silver || stock.swap ? { ...stock, silver: 0, swap: undefined } : stock;
}

function medir(key, stock = P.perfilDe(key), solicitadas) {
  if (!Object.hasOwn(P.STOCKS, key)) throw Error('Película desconocida: ' + key);
  const f = P.prepare(key, {}, stock), medidas = {};
  const grupos = solicitadas && new Set(solicitadas.map(k => k.split('.')[0]));
  const pide = g => !grupos || grupos.has(g);
  const put = (ruta, valor, unidad) => {
    if (valor !== null && !Number.isFinite(valor)) throw Error('Medición no finita: ' + ruta);
    medidas[ruta] = { valor, unidad };
  };
  const canales = f.mono ? ['V'] : CANALES;
  let copia, inst;
  if (['curva','tramo','neutro','mascara','rms','rmsTotal','copia'].some(pide)) {
    copia = f.mono ? P.monoPrint(f, 1, 0) : f.reversal ? P.slidePrint(f) : P.negativePrint(f, 1);
    inst = instrumento(f, copia);
  }
  if (pide('equilibrio') && f.mono) {
    const exp = scene => P.prepare(key,{scene},stock).E[0].reduce((s,v)=>s+v,0);
    put('equilibrio.compensacion2850', Math.log2(exp(5500)/exp(2850)), 'EV');
  }
  if (pide('equilibrio') && !f.mono) put('equilibrio.K', stock.balance, 'K');
  if (pide('neutro') && !f.mono && !f.reversal) {
    const densidad = n => inst.transmite(n).map(t => -Math.log10(t));
    const medio = densidad(inst.estado(0)), velo = densidad(igual(0));
    const visible = (a, min, max) => a.filter((_, i) => P.LAM[i] >= min && P.LAM[i] <= max);
    put('neutro.baseMin', Math.min(...visible(velo, 400, 700)), 'D');
    for (const [k, min, max] of [['Y',400,500],['M',500,600],['C',600,700]]) {
      const banda = visible(medio, min, max), alto = Math.max(...banda);
      put('neutro.' + k + '.pico', visible(P.LAM,min,max)[banda.indexOf(alto)], 'nm');
      put('neutro.' + k + '.densidad', alto, 'D');
    }
  }
  // Para ajustar muestras dispersas basta evaluar los dos extremos de cada celda
  // de la misma malla del barrido completo. Las capas comparten la lectura óptica.
  const dispersas = solicitadas && solicitadas.filter(k => k.startsWith('curva.') || k.startsWith('tramo.'));
  const soloPuntos = dispersas && dispersas.every(k => k.includes('.D@') || k.startsWith('tramo.'));
  if (dispersas?.length) {
    const memo = new Map();
    function muestra(i) {
      if (!memo.has(i)) memo.set(i, inst.lee(inst.estado(-6 + i * 0.025)));
      return memo.get(i);
    }
    function densidad(c, x) {
      if (!Number.isFinite(x) || x < -6 || x > 8) throw Error('logH fuera de la malla');
      const t = (x + 6) / 0.025, i = Math.floor(t), a = muestra(i)[c];
      return a + (t-i) * (muestra(Math.min(560,i+1))[c] - a);
    }
    for (const ruta of dispersas.filter(k => k.includes('.D@') || k.startsWith('tramo.'))) {
      const punto = /^curva\.([RGBV])\.D@(-?\d+(?:\.\d+)?)$/.exec(ruta);
      const tramo = /^tramo\.([RGBV])@(-?\d+(?:\.\d+)?):(-?\d+(?:\.\d+)?)$/.exec(ruta);
      const c = canales.indexOf((punto || tramo || [])[1]);
      if (c < 0) throw Error('Canal o ruta inválidos: ' + ruta);
      if (punto) put(ruta, densidad(c, +punto[2]), 'D');
      else {
        const a = +tramo[2], b = +tramo[3], centro = (a+b)/2;
        if (b <= a) throw Error('Intervalo vacío');
        let xy = 0, xx = 0;
        for (let j=0; j<=12; j++) {
          const x = a + (b-a)*j/12;
          xy += (x-centro)*densidad(c,x); xx += (x-centro)**2;
        }
        put(ruta, xy/xx, 'D/logH');
      }
    }
  }
  if (pide('curva') && !soloPuntos) {
    const min = inst.lee(igual(f.reversal ? 1 : 0)), max = inst.lee(igual(f.reversal ? 0 : 1));
    const bajo = -6, alto = 8, paso = 0.025;
    const muestras = Array.from({length: 1 + Math.round((alto - bajo) / paso)}, (_, i) => inst.lee(inst.estado(bajo + i * paso)));
    canales.forEach((canal, c) => {
      const valores = muestras.map(row => row[c]), D = x => interp(valores, (x - bajo) / paso);
      const ruta = 'curva.' + canal + '.', m = curva(D, min[c], max[c], f.reversal, bajo, alto);
      for (const [k,v] of Object.entries(m)) put(ruta + k, v, ({gamma:'D/logH', ci:'D/logH', velocidad:'logH', latitud:'EV'})[k] || 'D');
      const puntos = new Set([-3,-2.5,-2,-1.5,-1,-0.5,0,0.5,1,1.5,2,2.5,3].map(String));
      for (const k of solicitadas || []) if (k.startsWith(ruta + 'D@')) puntos.add(k.slice((ruta + 'D@').length));
      for (const p of puntos) {
        if (!/^-?\d+(\.\d+)?$/.test(p) || +p < bajo || +p > alto) throw Error('logH fuera de la malla: ' + p);
        put(ruta + 'D@' + p, D(+p), 'D');
      }
    });
  }
  if (pide('mascara')) {
    const vacio = inst.lee(igual(0));
    canales.forEach((k,i) => put('mascara.' + k, f.reversal ? null : vacio[i], 'D'));
  }
  canales.forEach((k,c) => {
    if (pide('sens')) for (const [campo,v] of Object.entries(banda(P.LAM, (stock.shoot || stock).sens[c]))) put('sens.' + k + '.' + campo, v, 'nm');
    if (pide('mtf50')) {
      const s = stock.scatter || P.SCATTER[stock.kind];
      for (const [tipo, factor] of [['chico', f.mono ? 1 : P.SCATTER_LAYER[c]], ['grande', P.SCATTER_BIG[c]]]) {
        put('mtf50.' + tipo + '.' + k, f.mono && tipo === 'grande' ? null : 1000 * Math.sqrt(Math.log(2)/2) / (Math.PI * (stock.sigmaCapas ? stock.sigmaCapas[c] : s * factor)), 'ciclos/mm');
      }
    }
  });
  if (pide('tinte') && !f.mono) {
    const tintes = f.reversal ? P.SLIDE_DYES : f.tintes;
    ['C','M','Y'].forEach((k,i) => {
      for (const [campo,v] of Object.entries(banda(P.LAM,tintes[i]))) put('tinte.' + k + '.' + campo, v, 'nm');
    });
  }
  for (const grupo of ['rms','rmsTotal']) if (pide(grupo)) {
    const dmin = inst.mideVisual(igual(f.reversal ? 1 : 0));
    const base = rms(f, inst, grupo === 'rms' ? 1 + dmin : 1), calm = stock.grain.calm;
    P.FORMATS.forEach((fmt,i) => put(grupo + '.' + FORMATOS[i], base === null ? null : base / Math.sqrt(calm && fmt.mm < calm.below ? calm.by : 1), '1000sigmaD'));
  }
  if (pide('copia')) {
    const color = rgb => P.develop(f, copia, rgb, 0).print;
    for (const [parche, rgb] of Object.entries(PARCHES)) color(rgb).forEach((v, i) => put('copia.' + parche + '.' + CANALES[i], P.clamp(v, 0, 1), 'RGBlineal'));
    const Y = a => 0.2126*a[0] + 0.7152*a[1] + 0.0722*a[2];
    put('copia.gamma', f.reversal ? null : Math.log10(Y(color(igual(0.36))) / Y(color(igual(0.09)))) / Math.log10(4), 'logY/logH');
  }
  return medidas;
}

const fmt = v => v === null ? '—' : Number(v.toPrecision(5)).toString();

function tablas(datos) {
  const tablas = [];
  function tabla(titulo, columnas, fila) {
    const linea = c => '| ' + c.join(' | ') + ' |';
    tablas.push('### ' + titulo, '', linea(['Película', ...columnas]), linea(Array(columnas.length + 1).fill('---')));
    for (const [id, m] of Object.entries(datos)) {
      const valor = k => Object.hasOwn(m, k) ? fmt(m[k].valor) : '—';
      const lista = claves => claves.map(valor).join(' / ');
      const canales = P.STOCKS[id].kind === 'mono' ? ['V'] : CANALES;
      tablas.push(linea([id, ...fila(valor, lista, canales)]));
    }
    tablas.push('');
  }
  const campos = ['dmin','dmax','gamma','ci','velocidad','latitud'];
  tabla('Curva característica', ['Dmín','Dmáx','Gamma','IC','Velocidad (log H)','Latitud (EV)'],
    (_, lista, cs) => campos.map(k => lista(cs.map(c => 'curva.' + c + '.' + k))));
  for (const [grupo, titulo] of [['sens','Sensibilidad'], ['tinte','Densidad espectral de los tintes']]) {
    tabla(titulo + ' (nm)', ['Pico','Mitad izquierda','Mitad derecha','Ancho'],
      (_, lista, cs) => ['pico','izq','der','ancho'].map(k => lista((grupo === 'sens' ? cs : ['C','M','Y']).map(c => grupo + '.' + c + '.' + k))));
  }
  tabla('Negativo sin exponer y dispersión de la emulsión', ['Base + velo (D)','MTF50 chico (ciclos/mm)','MTF50 grande (ciclos/mm)'],
    (_, lista, cs) => ['mascara.','mtf50.chico.','mtf50.grande.'].map(pref => lista(cs.map(c => pref + c))));
  for (const [grupo, tipo] of [['rms','neta'],['rmsTotal','total']]) {
    tabla('RMS visual estimada a D ' + tipo + ' 1,0 (1000 σD, Ø 48 µm)', P.FORMATS.map(f => f.name),
      valor => FORMATOS.map(f => valor(grupo + '.' + f)));
  }
  tabla('Copia o diapositiva (RGB lineal)', ['Gamma de sistema',...Object.keys(PARCHES)],
    (valor, lista) => [valor('copia.gamma'), ...Object.keys(PARCHES).map(k => lista(CANALES.map(c => 'copia.' + k + '.' + c)))]);
  return 'Canales R/G/B o V (plata). Tintes C/M/Y. El guion indica que falta una lectura o que no aplica.\n\n' + tablas.join('\n');
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length && args[0] !== '--json')) {
    console.error('Uso: node mide.cjs [--json]');
    process.exitCode = 2;
  } else {
    const datos = Object.fromEntries(Object.keys(P.STOCKS).map(k => [k, medir(k)]));
    console.log(args.length ? JSON.stringify(datos, null, 2) : tablas(datos));
  }
}
module.exports = { P, materialNominal, FORMATOS, PARCHES, CANALES, medir, banda, curva, fmt };
