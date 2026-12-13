// SONO · pieles A y B de la computadora (docs/sono-pieles.js): el motor de dibujo de las láminas del ticket 77
// como módulo puro. Carga el módulo en una página en blanco del servidor de la prueba (sin cámara) y, para las dos
// pieles × los 15 estados × los cuatro tamaños de las láminas, más las variantes del pedido de captura (reemplazar,
// espacio, duración desconocida, restante, familia Ondas, mesa atenuada) y el selector de apariencia: cero
// excepciones; áreas ≥ 44 × 44, dentro de la ventana y sin encimarse; mismo dato → mismos píxeles; 'marco' + 'vivo'
// = 'todo' píxel a píxel con el raster de la CPU (también a densidad 2,625 con la ventana corrida medio píxel, y
// a densidad 1); zonas vivas disjuntas, con carril, contador y medidor donde hay transporte; 'vivo'
// no pinta fuera de sus zonas ni 'marco' dentro; la firma y el marco no se mueven con tiempo, niveles, residuo ni
// contador, y sí cambian con la pista, el estado o la hora; en sonando a 741 una sola área «lista» (518 × 182 en
// A, 293 × 182 en B). Los nombres de las pieles solo viven en MOD: aquí se leen del módulo, nunca se escriben.
// Uso: FLIP_URL=http://127.0.0.1:8760 node tests/sono-pieles.cjs
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { launch } = require('./lib/harness.cjs');

const BASE_URL = (process.env.FLIP_URL || 'http://127.0.0.1:8760').replace(/\/$/, '');
const fuente = fs.readFileSync(path.join(__dirname, '..', 'docs', 'sono-pieles.js'), 'utf8');
const propia = fs.readFileSync(__filename, 'utf8');
const paso = t => console.log('✓ ' + t);

// ── Accesorio: los datos de ejemplo de las láminas (su función muestra), con los parámetros de la URL de la
// lámina como objeto: {duracion:'0', vieja:'1', caso:'reemplazar'|'espacio', reemplazar:'1', tenue:'1',
// restante:'1', familia:'ondas'}. Títulos inventados.
function muestra(estado, q = {}) {
  const dos = n => String(n).padStart(2, '0');
  const reloj = t => Number.isFinite(t) ? dos(Math.floor(t / 60)) + ':' + dos(Math.floor(t % 60)) : '—';
  const suma = (a, k) => a.every(t => Number.isFinite(t[k])) ? a.reduce((n, t) => n + t[k], 0) : null;
  const vacia = estado === 'vacio', copia = ['leyendo', 'confirmar', 'copiando', 'error'].includes(estado), prestado = estado === 'prestamo';
  const suena = ['sonando', 'biblioteca', 'patrones', 'ampliado', 'mesa', 'prestamo'].includes(estado);
  const vieja = q.duracion === '0' || q.vieja === '1';
  const caso = q.caso || '', reemplazar = caso === 'reemplazar' || q.reemplazar === '1';
  const pista = (titulo, duracion, kbps, formato) => ({ titulo, duracion, bytes: duracion * kbps * 125, formato, archivo: titulo + '.' + formato.toLowerCase() });
  const cabeza = [pista('Isla', 175, 192, 'MP3'), pista('Azul claro', 246, 256, 'M4A'), pista('Bahía', 208, 320, 'MP3'), pista('A la deriva', 310, 192, 'MP3')];
  const b = [pista('Viento del sur', 281, 256, 'M4A'), pista('Amanecer', 173, 320, 'MP3'), pista('Lluvia', 215, 192, 'MP3')];
  const cierre = [pista('Bajo el agua', 290, 192, 'MP3'), pista('De noche', 124, 256, 'M4A')];
  const d = [pista('Sobre el mar', 229, 256, 'M4A'), pista('Orilla', 186, 320, 'MP3'), pista('Brisa', 197, 192, 'MP3'), pista('Arena', 246, 256, 'M4A')];
  const a = [...cabeza, ...cierre].map((p, i) => vieja && (i !== 2 || estado === 'lista') ? { ...p, duracion: null } : p);
  const c = [pista('Naranja', 208, 256, 'M4A'), pista('Niebla', 180, 192, 'MP3')];
  const nombres = ['Sesión de tarde', 'Nubes', '', 'Océano', '', 'Luz de abril'], listas = [a, b, [], d, [], c];
  const estante = listas.map((lista, i) => {
    const pistas = vacia ? [] : lista;
    return { lugar: i + 1, titulo: pistas.length ? nombres[i] : '', pistas, bytes: suma(pistas, 'bytes'), enUso: !vacia && !prestado && i === 0 };
  });
  const pistas = prestado ? cierre : estante[0].pistas, indice = vacia ? -1 : prestado ? 0 : 2;
  const tiempo = vacia || estado === 'lista' ? 0 : prestado ? 86 : 166;
  const lote = [pista('Cielo de papel', 212, 320, 'MP3'), pista('Marea baja', 164, 256, 'M4A'), pista('A contraluz', 277, 320, 'MP3'), pista('Acantilado', 184, 192, 'MP3')];
  const hora = '21:46', mesa = estado === 'mesa' ? { hora, atenuada: q.tenue === '1' } : false, noche = estado === 'noche';
  const dur = pistas[indice]?.duracion || 0, restante = q.restante === '1';
  const seleccion = copia ? (reemplazar ? 2 : 3) : ['biblioteca', 'editar'].includes(estado) ? 2 : 1;
  const familia = q.familia === 'ondas' ? 'Ondas' : 'Escenas', patron = familia === 'Ondas' ? 'SEDA' : 'NÁCAR';
  return {
    estado, pistas, indice, tiempo, duracion: dur, display: mesa || noche ? hora : restante && dur ? '−' + reloj(dur - tiempo) : reloj(tiempo), noche, mesa,
    niveles: suena ? { nivel: .72, graves: .83, medios: .61, agudos: .47 } : { nivel: 0, graves: 0, medios: 0, agudos: 0 },
    residuo: noche ? { nivel: .72, graves: .83, medios: .61, agudos: .47 } : null,
    estante, avance: estado === 'leyendo' ? { archivo: 2, fraccion: .42 } : null, patron, familia,
    prestado: prestado ? { aparato: 'Casetera', lugar: 4, titulo: 'Bahía / 98' } : null,
    volumen: .77, hora, seleccion, lote: copia ? lote : [], bytesCopia: copia ? suma(lote, 'bytes') : null,
    motivo: caso === 'espacio' ? 'ESPACIO INSUFICIENTE' : '', sonando: suena,
  };
}

// ── Ayudas dentro de la página: lienzos, lectura de píxeles y un caso completo ──
function ayudas() {
  const P = window.flipSonoPieles, lienzos = new Map();
  function lienzo(clave, W, H) {
    let c = lienzos.get(clave);
    if (!c || c.width !== W || c.height !== H) { c = document.createElement('canvas'); c.width = W; c.height = H; lienzos.set(clave, c); }
    // Lectura frecuente desde el principio: Chrome pasa un lienzo de la GPU a la CPU a la segunda lectura, y
    // comparar píxeles de los dos motores daría diferencias que no son del dibujo.
    const g = c.getContext('2d', { willReadFrequently: true });
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
    return g;
  }
  const pix = g => new Uint32Array(g.getImageData(0, 0, g.canvas.width, g.canvas.height).data.buffer);
  const distintos = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++; return n; };
  // Lo que el sonido mueve: otra posición, otros niveles, otro residuo y otro contador.
  const otroSonido = s => ({ ...s, tiempo: (s.tiempo || 0) + 7.3, niveles: { nivel: .31, graves: .12, medios: .95, agudos: .66 },
    residuo: s.residuo && { nivel: .2, graves: .9, medios: .1, agudos: .5 }, display: s.display === s.hora ? s.display : '−01:23' });
  window.__caso = (piel, estado, q, ancho, alto, dpr, ox, oy) => {
    const W = Math.ceil(ancho * dpr + ox), H = Math.ceil(alto * dpr + oy), pon = g => g.setTransform(dpr, 0, 0, dpr, ox, oy);
    const pide = (s, capas) => ({ piel, ancho, alto, estado: s, capas });
    const r = {};
    let g = lienzo('todo', W, H); pon(g);
    const t1 = P.pintar(g, pide(muestra(estado, q))); const T = pix(g);
    g = lienzo('otra', W, H); pon(g);
    const t2 = P.pintar(g, pide(muestra(estado, q), 'todo'));
    r.determinista = distintos(T, pix(g)) === 0 && JSON.stringify(t1) === JSON.stringify(t2);
    g = lienzo('capas', W, H); pon(g);
    const m1 = P.pintar(g, pide(muestra(estado, q), 'marco')), v1 = P.pintar(g, pide(muestra(estado, q), 'vivo'));
    r.capas = distintos(T, pix(g));
    // Máscara de las zonas vivas en píxeles del lienzo.
    const dentro = new Uint8Array(W * H);
    for (const z of t1.vivos) {
      const x0 = Math.round(z.x * dpr + ox), y0 = Math.round(z.y * dpr + oy), x1 = Math.round((z.x + z.w) * dpr + ox), y1 = Math.round((z.y + z.h) * dpr + oy);
      for (let y = Math.max(0, y0); y < Math.min(H, y1); y++) dentro.fill(1, y * W + Math.max(0, x0), y * W + Math.min(W, x1));
    }
    g = lienzo('vivo', W, H); pon(g); P.pintar(g, pide(muestra(estado, q), 'vivo'));
    const Vv = pix(g);
    g = lienzo('marco', W, H); pon(g); P.pintar(g, pide(muestra(estado, q), 'marco'));
    const M = pix(g);
    r.vivoFuera = 0; r.vivoDistinto = 0; r.marcoDentro = 0; r.marcoDistinto = 0;
    for (let i = 0; i < T.length; i++) {
      if (dentro[i]) { if (Vv[i] !== T[i]) r.vivoDistinto++; if (M[i] !== 0) r.marcoDentro++; }
      else { if (Vv[i] !== 0) r.vivoFuera++; if (M[i] !== T[i]) r.marcoDistinto++; }
    }
    g = lienzo('marco2', W, H); pon(g);
    const m2 = P.pintar(g, pide(otroSonido(muestra(estado, q)), 'marco'));
    r.marcoQuieto = distintos(M, pix(g));
    r.firmaQuieta = m2.firma === m1.firma && v1.firma === m1.firma && t1.firma === m1.firma;
    r.vivosIguales = JSON.stringify(t1.vivos) === JSON.stringify(m1.vivos) && JSON.stringify(t1.vivos) === JSON.stringify(v1.vivos);
    r.areasIguales = JSON.stringify(t1.areas) === JSON.stringify(m1.areas) && v1.areas.length === 0;
    r.areas = t1.areas; r.vivos = t1.vivos; r.firma = t1.firma;
    return r;
  };
  window.__firmas = (piel, ancho, alto) => {
    const base = muestra('sonando'), f = s => P.pintar(document.createElement('canvas').getContext('2d'), { piel, ancho, alto, estado: s, capas: 'vivo' }).firma;
    const cambia = {
      indice: { ...base, indice: 1 }, estado: { ...base, estado: 'pausa', sonando: false }, volumen: { ...base, volumen: .5 },
      hora: { ...base, hora: '21:47' }, seleccion: { ...base, seleccion: 2 }, patron: { ...base, patron: 'MAREA' },
      duracion: { ...base, duracion: 100 }, titulo: { ...base, pistas: base.pistas.map((p, i) => i ? p : { ...p, titulo: 'Otra' }) },
      mesa: { ...base, mesa: { hora: '21:46', atenuada: false } },
    };
    const quieta = { tiempo: { ...base, tiempo: 12 }, niveles: { ...base, niveles: { nivel: 0, graves: 1, medios: 0, agudos: 1 } },
      residuo: { ...base, residuo: { nivel: 1, graves: 1, medios: 1, agudos: 1 } }, display: { ...base, display: '−00:42' } };
    const f0 = f(base);
    return { cambian: Object.entries(cambia).filter(([, s]) => f(s) === f0).map(([k]) => k), quietas: Object.entries(quieta).filter(([, s]) => f(s) !== f0).map(([k]) => k) };
  };
  window.__selector = (actual, ancho, alto, dpr) => {
    const W = Math.ceil(ancho * dpr), H = Math.ceil(alto * dpr), llamadas = [], insignias = [];
    const una = () => {
      const g = lienzo('sel', W, H); g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const r = P.selector(g, { ancho, alto, actual, estado: muestra('sonando'),
        fabrica: (c, x, y, w, h) => { const u = c.getTransform(); llamadas.push([(u.a * x + u.e) / dpr, (u.d * y + u.f) / dpr, u.a * w / dpr, u.d * h / dpr]); c.fillStyle = '#123456'; c.fillRect(x - 50, y - 50, w + 100, h + 100); },
        emblemaFabrica: (c, x, y) => { insignias.push([x, y]); } });
      return [r, pix(g)];
    };
    const [r1, a] = una(), [r2, b] = una();
    return { areas: r1.areas, determinista: distintos(a, b) === 0 && JSON.stringify(r1) === JSON.stringify(r2), llamadas, insignias };
  };
  // Un contexto con el estado revuelto (alfa, sombra, filtro, letra, trazo) debe dibujar igual que uno limpio.
  window.__revuelto = (piel, ancho, alto) => {
    const s = muestra('sonando');
    let g = lienzo('limpio', ancho * 2, alto * 2); g.setTransform(2, 0, 0, 2, 0, 0); P.pintar(g, { piel, ancho, alto, estado: s }); const A = pix(g);
    g = lienzo('revuelto', ancho * 2, alto * 2); g.setTransform(2, 0, 0, 2, 0, 0);
    Object.assign(g, { globalAlpha: .3, globalCompositeOperation: 'multiply', shadowColor: 'red', shadowBlur: 9, shadowOffsetX: 4, filter: 'blur(2px)', font: '30px serif', lineWidth: 7, lineCap: 'square', textAlign: 'right', textBaseline: 'top' });
    g.setLineDash([5, 5]);
    P.pintar(g, { piel, ancho, alto, estado: s });
    const igual = distintos(A, pix(g)) === 0;
    return { igual, alfa: g.globalAlpha, filtro: g.filter };
  };
}

// Las áreas: ≥ 44 × 44, dentro de la ventana y sin encimarse.
function revisaAreas(areas, ancho, alto, etiqueta) {
  assert.ok(areas.length > 0, etiqueta + ': sin áreas');
  for (const a of areas) {
    assert.ok(a.w >= 44 && a.h >= 44, etiqueta + ': área chica ' + JSON.stringify(a));
    assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= ancho && a.y + a.h <= alto, etiqueta + ': área fuera ' + JSON.stringify(a));
  }
  for (let i = 0; i < areas.length; i++) for (let j = i + 1; j < areas.length; j++) {
    const a = areas[i], b = areas[j];
    const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    assert.ok(!(w > 0 && h > 0), etiqueta + ': encimadas ' + a.id + ' y ' + b.id);
  }
}

(async () => {
  // ── El archivo: puro, sin terceros, sin datos personales; los dos nombres propios solo en MOD ──
  for (const [re, que] of [[/\bdocument\b/, 'document'], [/\blocation\b|URLSearchParams/, 'la URL'], [/localStorage|sessionStorage|indexedDB|caches\./, 'almacenamiento'],
    [/setTimeout|setInterval|requestAnimationFrame|requestIdleCallback/, 'temporizadores'], [/addEventListener|dispatchEvent|\.on[a-z]+\s*=/, 'eventos'],
    [/fetch\(|XMLHttpRequest|import\(|require\(|new Worker|WebSocket/, 'red o carga'], [/https?:|data:|url\(|base64|@font-face|FontFace/i, 'URL, imagen o fuente incrustada'],
    [/getUserMedia|mediaDevices|AudioContext/, 'cámara o sonido']])
    assert.doesNotMatch(fuente, re, 'el módulo usa ' + que);
  assert.doesNotMatch(fuente, /\bwindow\.(?!flipSonoPieles\b)/, 'de window solo su propia salida');
  assert.equal((fuente.match(/^window\.flipSonoPieles\s*=/gm) || []).length, 1, 'una sola salida');
  for (const texto of [fuente, propia]) {
    assert.ok(!texto.includes('/' + 'Users' + '/') && !texto.includes(os.homedir()), 'sin rutas personales');
  }
  paso('módulo puro: sin DOM propio, URL, temporizadores, almacenamiento, eventos ni terceros');

  const browser = await launch();
  try {
    const context = await browser.newContext({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    const errores = [], pedidos = [];
    page.on('pageerror', e => errores.push(String(e && e.message || e)));
    page.on('console', m => { if (m.type() === 'error') errores.push('consola: ' + m.text()); });
    page.on('request', r => pedidos.push(r.url()));
    // El ícono que el navegador pide por su cuenta: vacío, sin un 404 en la consola.
    await page.route(BASE_URL + '/favicon.ico', r => r.fulfill({ status: 204, body: '' }));
    // Una página del servidor de la prueba, vaciada: solo el módulo, el accesorio y las ayudas.
    await page.goto(BASE_URL + '/sono-pieles.js');
    await page.setContent('<!doctype html><meta charset="utf-8"><title>SONO · pieles</title><body style="margin:0"></body>');
    await page.addScriptTag({ url: BASE_URL + '/sono-pieles.js' });
    await page.addScriptTag({ content: 'window.muestra=' + muestra.toString() + ';(' + ayudas.toString() + ')()' });

    const api = await page.evaluate(() => ({ claves: Object.keys(flipSonoPieles).sort(), nombres: [flipSonoPieles.MOD.a.nombre, flipSonoPieles.MOD.b.nombre],
      emblemas: [typeof flipSonoPieles.MOD.a.emblema, typeof flipSonoPieles.MOD.b.emblema], estados: flipSonoPieles.ESTADOS.slice(), congelado: Object.isFrozen(flipSonoPieles) }));
    assert.deepEqual(api.claves, ['ESTADOS', 'MOD', 'pintar', 'selector']);
    assert.deepEqual(api.emblemas, ['function', 'function']);
    assert.equal(api.congelado, true);
    assert.equal(api.estados.length, 15);
    for (const nombre of api.nombres) {
      const veces = t => (t.match(new RegExp('\\b' + nombre.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'gi')) || []).length;
      assert.equal(veces(fuente), 1, 'cada nombre propio una sola vez en el módulo, en MOD');
      assert.equal(veces(propia), 0, 'la prueba no escribe los nombres propios');
    }
    paso('contrato: MOD, ESTADOS, pintar y selector; los nombres y emblemas viven solo en MOD');

    // ── Las dos pieles × los 15 estados × los cuatro tamaños, y las variantes ──
    // Ventana = pantalla de la lámina menos la banda de FLIP (46 px); mesa, noche y ampliado ocupan la pantalla.
    const VENTANAS = [[741, 349], [1280, 754], [803, 181], [395, 695]], PANTALLAS = [[741, 395], [1280, 800], [803, 227], [395, 741]];
    const REPOSO = ['ampliado', 'noche', 'mesa'];
    const VARIANTES = [['confirmar', { caso: 'reemplazar' }], ['confirmar', { caso: 'espacio' }], ['lista', { duracion: '0' }], ['sonando', { duracion: '0' }],
      ['sonando', { restante: '1' }], ['patrones', { familia: 'ondas' }], ['mesa', { tenue: '1' }]];
    const casos = [...api.estados.map(e => [e, {}]), ...VARIANTES];
    const CONFIG = [['densidad 2', 2, 0, 0, null], ['densidad 2,625 corrida', 2.625, 5.25, 7.5, [0, 3]], ['densidad 1', 1, 0, 0, [2]]];
    let vistas = 0;
    const listas = {};
    for (const [nombreConfig, dpr, ox, oy, cuales] of CONFIG) {
      for (const piel of ['a', 'b']) for (const [estado, q] of casos) for (let k = 0; k < 4; k++) {
        if (cuales && !cuales.includes(k)) continue;
        const [ancho, alto] = REPOSO.includes(estado) ? PANTALLAS[k] : VENTANAS[k];
        const etiqueta = `${piel} · ${estado}${Object.keys(q).length ? ' ' + JSON.stringify(q) : ''} · ${ancho}×${alto} · ${nombreConfig}`;
        const r = await page.evaluate(a => window.__caso(...a), [piel, estado, q, ancho, alto, dpr, ox, oy]);
        assert.deepEqual(errores, [], etiqueta);
        revisaAreas(r.areas, ancho, alto, etiqueta);
        assert.ok(r.determinista, etiqueta + ': el mismo dato no dio los mismos píxeles');
        assert.equal(r.capas, 0, etiqueta + ': marco + vivo ≠ todo en ' + r.capas + ' píxeles');
        assert.equal(r.vivoFuera, 0, etiqueta + ': vivo pinta fuera de sus zonas');
        assert.equal(r.vivoDistinto, 0, etiqueta + ': vivo no da los píxeles de todo');
        assert.equal(r.marcoDentro, 0, etiqueta + ': marco pinta dentro de las zonas');
        assert.equal(r.marcoDistinto, 0, etiqueta + ': marco no da los píxeles de todo');
        assert.equal(r.marcoQuieto, 0, etiqueta + ': el marco se mueve con el sonido');
        assert.ok(r.firmaQuieta, etiqueta + ': la firma cambia con el sonido');
        assert.ok(r.vivosIguales && r.areasIguales, etiqueta + ': las capas no coinciden en zonas o áreas');
        // Las zonas no salen de los píxeles del dispositivo que toca la ventana (a lo más uno de orilla).
        for (const z of r.vivos) assert.ok(z.x >= (ox ? -1 / dpr : 0) && z.y >= (oy ? -1 / dpr : 0) && z.x + z.w <= ancho + 1 / dpr + 1e-9 && z.y + z.h <= alto + 1 / dpr + 1e-9, etiqueta + ': zona viva fuera ' + JSON.stringify(z));
        const ids = r.vivos.flatMap(z => z.id.split('+'));
        for (let i = 0; i < r.vivos.length; i++) for (let j = i + 1; j < r.vivos.length; j++) {
          const a = r.vivos[i], b = r.vivos[j];
          assert.ok(!(Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1e-6 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1e-6), etiqueta + ': zonas vivas encimadas');
        }
        if (['sonando', 'pausa', 'lista', 'prestamo', 'ampliado', 'mesa'].includes(estado)) assert.ok(ids.includes('visual'), etiqueta + ': sin zona del visual');
        if (estado === 'noche') assert.deepEqual(ids, ['noche'], etiqueta);
        if (estado === 'patrones') assert.equal(ids.filter(id => /^visual-\d$/.test(id)).length, 6, etiqueta);
        // El transporte (carril y contador) va en mesa y fuera del reposo, salvo en la ventana baja cuando una tarea le
        // cede el pie; el medidor de A va en el transporte; el de B en la barra (o en el transporte si es vertical).
        const transporte = estado === 'mesa' || !REPOSO.includes(estado) && (k !== 2 || ['vacio', 'copiando', 'lista', 'sonando', 'pausa', 'prestamo'].includes(estado));
        const medidor = estado === 'mesa' ? piel === 'a' || ancho < 570 : !REPOSO.includes(estado) && (piel === 'b' || transporte);
        assert.equal(ids.includes('carril'), transporte, etiqueta + ': carril (posición y contador) ' + ids);
        assert.equal(ids.includes('medidor'), medidor, etiqueta + ': medidor ' + ids);
        if (estado === 'sonando' && !Object.keys(q).length && k === 0 && dpr === 2) listas[piel] = r.areas.filter(a => a.id === 'lista');
        vistas++;
      }
    }
    paso(vistas + ' vistas: sin excepciones; áreas ≥ 44, dentro y sin encimarse; deterministas; marco + vivo = todo; el marco y la firma no se mueven con el sonido');
    assert.equal(listas.a.length, 1); assert.equal(listas.b.length, 1);
    assert.deepEqual([listas.a[0].w, listas.a[0].h], [518, 182]);
    assert.deepEqual([listas.b[0].w, listas.b[0].h], [293, 182]);
    paso('sonando a 741: una sola área «lista», 518 × 182 en A y 293 × 182 en B');

    for (const piel of ['a', 'b']) {
      const f = await page.evaluate(a => window.__firmas(...a), [piel, 741, 349]);
      assert.deepEqual(f.cambian, [], piel + ': la firma no cambió con ' + f.cambian.join(', '));
      assert.deepEqual(f.quietas, [], piel + ': la firma cambió con ' + f.quietas.join(', '));
      const r = await page.evaluate(a => window.__revuelto(...a), [piel, 741, 349]);
      assert.ok(r.igual, piel + ': un contexto revuelto cambia el dibujo');
      assert.equal(r.alfa, .3, 'el estado del contexto se restaura');
    }
    paso('firma: cambia con pista, estado, volumen, hora, selección, patrón, duración y título; no con tiempo, niveles, residuo ni contador; el estado del contexto no se cuela ni se pierde');

    // ── El selector de apariencia: solo cuatro áreas; la miniatura de fábrica la pinta el producto ──
    for (const actual of ['f', 'a', 'b']) for (const [ancho, alto] of VENTANAS) {
      const etiqueta = `selector ${actual} · ${ancho}×${alto}`;
      const r = await page.evaluate(a => window.__selector(...a), [actual, ancho, alto, 2]);
      assert.deepEqual(errores, [], etiqueta);
      assert.deepEqual(r.areas.map(a => a.id).sort(), ['cerrar', 'elegir-a', 'elegir-b', 'elegir-f'], etiqueta);
      revisaAreas(r.areas, ancho, alto, etiqueta);
      assert.ok(r.determinista, etiqueta + ': no determinista');
      assert.equal(r.llamadas.length, 2, etiqueta + ': la miniatura de fábrica se pide una vez por dibujo');
      assert.equal(r.insignias.length, 2, etiqueta + ': la insignia de fábrica se pide una vez por dibujo');
      const f = r.areas.find(a => a.id === 'elegir-f'), [x, y, w, h] = r.llamadas[0];
      assert.ok(w > 40 && h > 20 && x >= f.x - 1 && y >= f.y - 1 && x + w <= f.x + f.w + 1 && y + h <= f.y + f.h + 1, etiqueta + ': la miniatura sale de su tarjeta ' + JSON.stringify(r.llamadas[0]));
    }
    paso('selector a los cuatro tamaños desde fábrica, A y B: cerrar, elegir-f, elegir-a, elegir-b; la miniatura de fábrica dentro de su tarjeta');

    assert.deepEqual(errores, []);
    const ajenos = pedidos.filter(u => !u.startsWith(BASE_URL));
    assert.deepEqual(ajenos, [], 'sin pedidos fuera del servidor de la prueba');
    paso('cero excepciones y cero pedidos externos');
    console.log('SONO · pieles A y B: ' + vistas + ' vistas, selector y firma');
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
