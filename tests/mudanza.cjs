// Ejecutar con los dos orígenes servidos desde docs/. FLIP_ENGINE=webkit usa el segundo motor.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile, spawn } = require('node:child_process');
const { promisify } = require('node:util');
const { launch, openFlip } = require('./lib/harness.cjs');
const { devices, webkit } = require('playwright-core');

const VIEJA = process.env.FLIP_MUDANZA_VIEJA || 'http://127.0.0.1:8779';
const NUEVA = process.env.FLIP_MUDANZA_NUEVA || 'http://127.0.0.1:8780';
const HOST_VIEJO = new URL(VIEJA).origin, HOST_NUEVO = new URL(NUEVA).origin;
const BASE = fs.readFileSync(path.resolve(__dirname, '../docs/mudanza.js'), 'utf8');
// La app sale con sus dos casas de verdad. Casi toda la prueba cambia esas dos líneas por las casas de prueba; la
// de «casas de verdad» usa el archivo tal cual, con las direcciones reales atendidas desde docs/ (sin tocar la red).
const linea = nombre => new RegExp('^  const ' + nombre + ' = (.*);$', 'm');
function pon(texto, nombre, valor) {
  assert.ok(linea(nombre).test(texto), 'mudanza.js declara ' + nombre + ' en una línea');
  return texto.replace(linea(nombre), () => '  const ' + nombre + ' = ' + JSON.stringify(valor) + ';');
}
const CONFIG = pon(pon(BASE, 'DESTINO', NUEVA), 'CASAS_VIEJAS', [HOST_VIEJO]);
const REAL_NUEVA = 'https://flipcam.app/', REAL_VIEJA = 'https://saudaji.github.io/flipnote-filter/';
const STATUS = '#mudanzaEstado', CONTEO = '3 looks, 4 favoritos, 1 textura, 0 tomas. Vuelve a elegir la carpeta de tus tomas.';
const CLON_REFS = path.join(__dirname, 'lib', 'clon-refs.js');
const step = (texto, resultado) => console.log('✓ ' + texto + (resultado === undefined ? '' : ' · ' + JSON.stringify(resultado)));

async function servidor(url) {
  const addr = new URL(url);
  const responde = async () => {
    try {
      const r = await fetch(new URL('./mudanza.js', url), { signal: AbortSignal.timeout(1500) });
      return r.ok && (await r.text()) === BASE;
    } catch (_) { return false; }
  };
  if (await responde()) return null;
  assert.equal(addr.hostname, '127.0.0.1', 'el servidor de prueba sólo se inicia en loopback');
  const proc = spawn(process.execPath, [path.join(__dirname, '../.claude/serve.js'), addr.port], { stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise((ok, no) => {
      proc.once('error', no);
      proc.once('exit', code => no(Error('Puerto ' + addr.port + ' ocupado o servidor detenido (' + code + ').')));
      proc.stderr.once('data', data => no(Error(String(data))));
      proc.stdout.once('data', ok);
    });
    assert.ok(await responde(), 'el puerto debe servir la copia de prueba: ' + url);
    return proc;
  } catch (e) { proc.kill(); throw e; }
}

async function abre(browser, url = VIEJA, config = false, options = {}) {
  // (lee motores por su global, sin pasar por la interfaz: los pide ya cargados)
  const setup = await openFlip(browser, { todoCargado: true, ...options, url, boot: false, carrete: true, context: { serviceWorkers: 'block' } });
  if (process.env.FLIP_ENGINE === 'webkit') await setup.context.addInitScript(() => {
    // La hoja del sistema no está disponible en la sesión sin interfaz.
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => false });
  });
  if (config || process.env.FLIP_ENGINE === 'webkit') {
    if (config) await setup.context.route('**/mudanza.js', route => route.fulfill({ contentType: 'text/javascript', body: CONFIG }));
    await setup.page.reload();
  }
  await setup.page.waitForFunction(() => window.flipMudanza && window.flipClon);
  return setup;
}

async function siembra(page) {
  await page.addScriptTag({ path: CLON_REFS });
  return page.evaluate(async () => {
    const escenas = [clonRefs.clean(384), clonRefs.dots(), clonRefs.silueta(384)];
    const looks = escenas.map((ref, i) => ({ ...flipClon.learn(ref), id: 'm' + i, name: 'MUDANZA ' + i, at: i + 1, fav: true }));
    looks[2].figure = true;
    if (looks[0].limited || !looks[1].limited || !looks[2].figure) throw Error('faltan los tres tipos de look');
    const favs = [...looks.map((l, i) => ({ id: 'f' + (i + 1), family: 'CLON', variant: l.id, ajustes: { r: {}, pal: null, b: [] } })),
      { id: 'f4', family: 'DSI', variant: 'STD', ajustes: { r: { dsiCelda: '3' }, pal: 1, b: [] } }];
    const ajustes = new Map([
      ['flip.clon', JSON.stringify(looks)], ['flip.favoritos', JSON.stringify({ v: 1, favs, sel: ['f3', 'f1'] })],
      ['flip.paleta', 'anil'], ['flip.piel', 'objeto'],
      ['flip.estampillas.lab', JSON.stringify({ pliego: '1', sel: 0, stamps: [{ ...flipEtiqueta.defaults(), plantilla: 'TUYA', nombre: 'MUDANZA' }] })],
      ['flipSettings', JSON.stringify({ stampInkVal: 37, dsiCeldaVal: 4, camFamily: 'CLON', camVariant: 'm1' })],
      ['flipCustomSlots', JSON.stringify({ '1': [2, 4, 6] })], ['flip.módulo.nuevo', '🟩\ud800'],
    ]);
    for (const [k, v] of ajustes) localStorage.setItem(k, v);
    localStorage.setItem('otra.pagina', 'ajena'); // otra página de la misma dirección: no es de FLIP, no viaja
    for (const k of ['flip.bitacora', 'flip.captura.crf', 'flip.entrada.vista', 'flip.console.tip', 'flip.stage.cleanHint', 'flip.telemetria.id', 'flip.telemetria.fallos', 'flip.telemetria.ultimo']) localStorage.setItem(k, 'local');
    function base(name, store, options, index) {
      return new Promise((resolve, reject) => {
        const q = indexedDB.open(name, 1);
        q.onupgradeneeded = () => {
          const s = q.result.createObjectStore(store, options);
          if (index) s.createIndex('porEtiqueta', ['etiqueta', 'codigo'], { unique: true });
        };
        q.onsuccess = () => resolve(q.result);
        q.onerror = () => reject(q.error);
      });
    }
    async function put(name, store, rows, options, index, alternas) {
      const db = await base(name, store, options, index);
      try {
        await new Promise((ok, no) => {
          const tx = db.transaction(store, 'readwrite'), s = tx.objectStore(store);
          tx.oncomplete = ok;
          tx.onabort = () => no(tx.error);
          for (const [key, row] of rows) key === undefined ? s.put(row) : s.put(row, key);
        });
      } catch (e) {
        if (!alternas || e.name !== 'UnknownError') throw e;
        db.close();
        return put(name, store, alternas, options, index);
      } finally { db.close(); }
    }
    const c = document.createElement('canvas'), ctx = c.getContext('2d');
    c.width = c.height = 48;
    ctx.fillStyle = '#6e2e45';
    ctx.fillRect(0, 0, 48, 48);
    ctx.fillStyle = '#faf6cd';
    ctx.fillRect(8, 6, 35, 14);
    const scan = await new Promise(ok => c.toBlob(ok, 'image/png'));
    const bytes = await scan.arrayBuffer();
    const scanRow = { id: 1, size: bytes.byteLength, nombre: 'ESCANEO', fecha: 100, w: 48, h: 48,
      continua: true, blob: scan, type: scan.type, crudaData: bytes, crudaType: scan.type };
    await put('flip-texturas', 'texturas', [[undefined, scanRow]], { keyPath: 'id', autoIncrement: true }, false,
      [[undefined, { ...scanRow, blob: null, data: bytes }]]);
    const fuente = { name: 'fuente.png', bytes };
    await put('flip-estudio', 'fuente', [['ultima', { ...fuente, blob: scan }]], undefined, false, [['ultima', fuente]]);
    await put('flip-carrete', 'tomas', [1, 2].map(i => [undefined, { id: i, filename: 'toma-' + i, size: bytes.byteLength,
      at: i, type: scan.type, data: bytes }]), { keyPath: 'id', autoIncrement: true });
    await put('flip-carpeta', 'asa', [['carpeta', { prueba: true }]]);
    localStorage.setItem('flip.texturas.elegida', '1');
    await caches.open('modelo-local').then(c => c.put('/modelo', new Response('no viaja')));
    if (indexedDB.databases) {
      const grupo = { etiqueta: 'A', codigo: 9, vista: new Uint8Array(bytes, 1, 8), mapa: new Map([['marca', 13n]]), bytes, fecha: new Date(12) };
      grupo.ciclo = grupo;
      await put('flip-base-nueva', 's', [[['a', 3], grupo]], {}, true);
    }
    return { favoritos: favs.map(f => f.id), scan: Array.from(new Uint8Array(bytes)), ajustes: Array.from(ajustes).filter(([k]) => k !== 'flip.clon' && k !== 'flip.favoritos' && k !== 'flipSettings') };
  });
}

async function imagenes(page) {
  await page.addScriptTag({ path: CLON_REFS });
  return page.evaluate(async () => {
    const ls = JSON.parse(localStorage.getItem('flip.clon') || '[]');
    const escena = clonRefs.clean(256);
    const n = 96, mask = { width: n, height: n, data: Array.from({ length: n * n }, (_, i) => {
      const x = i % n - n / 2, y = Math.floor(i / n) - n / 2;
      return x * x + y * y < n * n / 9 ? 1 : 0;
    }) };
    const resultado = [];
    for (const l of ls) {
      const c = document.createElement('canvas');
      c.width = c.height = n;
      if (!flipClon._render(l, escena, c, l.figure ? mask : undefined)) throw Error('CLON no reveló el look');
      const pix = c.getContext('2d').getImageData(0, 0, n, n);
      const bytes = await crypto.subtle.digest('SHA-256', pix.data);
      resultado.push(BufferToHex(new Uint8Array(bytes)));
    }
    return resultado;
    function BufferToHex(bytes) { return Array.from(bytes, x => x.toString(16).padStart(2, '0')).join(''); }
  });
}
async function mira(page, fixture, pinturas, tomas = 0) {
  assert.deepEqual(await imagenes(page), pinturas, 'los tres looks pintan exactamente los mismos píxeles');
  // El look que estaba puesto se repone al terminar de arrancar, después de que los looks ya están cargados.
  await page.waitForFunction(() => window.flipClon?.state().current, null, { timeout: 10000 }).catch(() => {});
  const v = await page.evaluate(async ajustes => {
    const scan = await flipTexturas.get(1), toma = await flipCarrete.list();
    const nombres = indexedDB.databases ? (await indexedDB.databases()).map(db => db.name) : [];
    let extra = null;
    if (nombres.includes('flip-base-nueva')) {
      extra = await new Promise((resolve, reject) => {
        const q = indexedDB.open('flip-base-nueva');
        q.onsuccess = () => {
          const db = q.result, s = db.transaction('s').objectStore('s');
          const idx = s.index('porEtiqueta'), r = idx.get(['A', 9]);
          r.onsuccess = () => {
            const v = r.result;
            resolve([idx.unique, v.ciclo === v, v.vista.buffer === v.bytes, v.vista.byteOffset, v.mapa.get('marca') === 13n, v.fecha.getTime()]);
            db.close();
          };
          r.onerror = () => reject(r.error);
        };
        q.onerror = () => reject(q.error);
      });
    }
    const fuente = await new Promise((resolve, reject) => {
      const q = indexedDB.open('flip-estudio');
      q.onsuccess = () => {
        const db = q.result, r = db.transaction('fuente').objectStore('fuente').get('ultima');
        r.onsuccess = () => { resolve(r.result); db.close(); };
        r.onerror = () => reject(r.error);
      };
      q.onerror = () => reject(q.error);
    });
    return {
      scan: Array.from(new Uint8Array(await scan.blob.arrayBuffer())),
      cruda: Array.from(new Uint8Array(await scan.cruda.arrayBuffer())),
      estudio: Array.from(new Uint8Array(fuente.bytes)), nombre: fuente.name, extra, nombres,
      tomas: toma.map(t => t.filename), ajustes: ajustes.map(([k]) => [k, localStorage.getItem(k)]),
      excluidos: ['flip.captura.crf', 'flip.entrada.vista', 'flip.console.tip', 'flip.stage.cleanHint', 'flip.telemetria.id', 'flip.telemetria.fallos', 'flip.telemetria.ultimo', 'otra.pagina'].map(k => localStorage.getItem(k)),
      bitacora: JSON.parse(localStorage.getItem('flip.bitacora') || '[]').map(a => a.sobre),
      f: JSON.parse(localStorage.getItem('flip.favoritos')), settings: JSON.parse(localStorage.getItem('flipSettings')),
      cache: (await caches.keys()).includes('modelo-local'), carpeta: await flipCarrete.carpeta.estado(), activa: flipClon.state().current,
    };
  }, fixture.ajustes);
  assert.deepEqual(v.scan, fixture.scan);
  assert.deepEqual(v.cruda, fixture.scan);
  assert.deepEqual(v.estudio, fixture.scan);
  assert.equal(v.nombre, 'fuente.png');
  assert.deepEqual(v.ajustes, fixture.ajustes);
  assert.deepEqual(v.f.favs.map(f => f.id), fixture.favoritos);
  assert.deepEqual(v.f.sel, ['f3', 'f1']);
  assert.equal(v.settings.dsiCeldaVal, 4);
  assert.equal(v.settings.stampInkVal, 37);
  assert.deepEqual(v.excluidos, Array(8).fill(null));
  assert.ok(v.bitacora.every(s => !s?.includes('mudanzaGuardar') && !s?.includes('mudanzaMudar')), 'la bitácora contiene sólo los gestos del destino');
  assert.equal(v.cache, false);
  assert.equal(v.carpeta, null);
  assert.equal(v.activa, 'm1');
  if (await page.evaluate(() => typeof indexedDB.databases === 'function')) assert.deepEqual(v.extra, [true, true, true, 1, true, 12]);
  assert.deepEqual(v.tomas, tomas ? ['toma-2', 'toma-1'] : []);
}

async function panel(page) {
  // Se prueba un respaldo con datos ya sembrados; navegar o abrir la guía escribiría preferencias nuevas.
  await page.locator('#guiaPanel #teleAbrir').evaluate(b=>b.click());
  await page.locator('#telePanel').getByRole('button', { name: 'Respaldo', exact: true }).click();
  await page.locator('#mudanzaPanel').waitFor({ state: 'visible' });
}
async function status(page, exacto, timeout = 30000) {
  await page.waitForFunction(([selector, text]) => document.querySelector(selector)?.textContent === text, [STATUS, exacto], { timeout });
}
async function archivo(browser, carpeta) {
  const o = await abre(browser);
  try {
    const datos = await siembra(o.page), pinturas = await imagenes(o.page);
    assert.equal(new Set(pinturas).size, 3);
    await panel(o.page);
    assert.equal(await o.page.locator('#mudanzaTomas').isChecked(), false);
    assert.equal(await o.page.locator('#mudanzaMudar').isVisible(), false);
    const [download] = await Promise.all([o.page.waitForEvent('download'), o.page.locator('#mudanzaGuardar').click()]);
    const nombre = download.suggestedFilename();
    assert.match(nombre, /^flip-respaldo-\d{4}-\d{2}-\d{2}\.flip$/);
    const target = path.join(carpeta, nombre);
    await download.saveAs(target);
    const dest = await o.context.newPage();
    await dest.goto(NUEVA);
    await panel(dest);
    await dest.locator('#mudanzaInput').setInputFiles(target);
    await status(dest, CONTEO);
    await dest.locator('#mudanzaCerrar').click();
    await dest.waitForFunction(() => window.flipClon?.state().looks === 3);
    await mira(dest, datos, pinturas);
    assert.deepEqual(o.errors, []);
    step('archivo: tres revelados iguales, orden y selección de favoritos, textura idéntica, ajustes y fuentes');
    return { target, datos, pinturas };
  } finally { await o.context.close(); }
}

async function ventana(browser, tomas) {
  const o = await abre(browser, VIEJA, true);
  try {
    const datos = await siembra(o.page), pinturas = await imagenes(o.page);
    await panel(o.page);
    if (tomas) await o.page.locator('#mudanzaTomas').check();
    const [nueva] = await Promise.all([o.page.waitForEvent('popup'), o.page.locator('#mudanzaMudar').click()]);
    assert.equal(new URL(nueva.url()).hash, '#mudanza');
    const texto = tomas ? CONTEO.replace('0 tomas', '2 tomas') : CONTEO;
    await Promise.all([status(o.page, texto), status(nueva, texto)]);
    assert.equal(await o.page.locator('#mudanzaIr').getAttribute('href'), new URL(NUEVA).href);
    await nueva.locator('#mudanzaCerrar').click();
    await nueva.waitForFunction(() => window.flipClon?.state().looks === 3);
    await mira(nueva, datos, pinturas, tomas ? 2 : 0);
    assert.equal(await o.page.evaluate(() => JSON.parse(localStorage.getItem('flip.clon')).length), 3);
    const conservadas = await o.page.evaluate(() => new Promise((ok, no) => {
      const q = indexedDB.open('flip-carrete');
      q.onsuccess = () => {
        const db = q.result, r = db.transaction('tomas').objectStore('tomas').count();
        r.onsuccess = () => { db.close(); ok(r.result); };
        r.onerror = () => no(r.error);
      };
      q.onerror = () => no(q.error);
    }));
    assert.equal(conservadas, 2);
    step('ventanas: mismo recuento en ambos lados, origen intacto', { tomas });
  } finally { await o.context.close(); }
}

async function fusionYDano(browser, target) {
  const n = await abre(browser, NUEVA);
  try {
    const bytes = fs.readFileSync(target);
    const inicial = await n.page.evaluate(async base64 => {
      const valid = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
      await flipMudanza.abrir(new Blob([valid]));
      const [igual, nuevo] = JSON.parse(localStorage.getItem('flip.clon'));
      nuevo.id = 'm1';
      nuevo.name = 'LOOK DE AQUÍ';
      nuevo.sat += 0.127;
      const locales = [{ ...igual, id: 'igual-otro-id' }, nuevo];
      localStorage.setItem('flip.clon', JSON.stringify(locales));
      localStorage.removeItem('flip.favoritos');
      localStorage.setItem('flipSettings', JSON.stringify({ ...flipSettingsDeFabrica, stampInkVal: 61 }));
      localStorage.setItem('flip.paleta', 'barro');
      return locales.map(x => x.name);
    }, bytes.toString('base64'));
    const foto = async () => n.page.evaluate(async () => ({
      claves: Object.fromEntries(Object.keys(localStorage).filter(k => k !== 'flip.bitacora').map(k => [k, localStorage.getItem(k)])),
      bd: indexedDB.databases ? (await indexedDB.databases()).sort((a, b) => a.name.localeCompare(b.name)) : [],
      texturas: await flipTexturas.list(),
    }));
    const antes = await foto();
    const alterado = Buffer.from(bytes), version = Buffer.from(bytes);
    alterado[64] ^= 1;
    version.writeUInt32BE(99, 12);
    await panel(n.page);
    for (const [archivo, mensaje] of [
      [alterado, 'El respaldo está dañado o es incompatible. Tus cosas siguen aquí.'],
      [bytes.subarray(0, Math.floor(bytes.length / 2)), 'El respaldo está dañado o es incompatible. Tus cosas siguen aquí.'],
      [version, 'Esta versión de FLIP no puede abrir ese respaldo. Tus cosas siguen aquí.'],
    ]) {
      await n.page.locator('#mudanzaInput').setInputFiles({ name: 'danado.flip', mimeType: 'application/octet-stream', buffer: archivo });
      await status(n.page, mensaje);
      assert.deepEqual(await foto(), antes, 'un paquete rechazado no altera lo existente');
    }
    await n.page.locator('#mudanzaInput').setInputFiles(target);
    await status(n.page, CONTEO.replace('3 looks', '4 looks'));
    const s = await n.page.evaluate(() => ({
      looks: JSON.parse(localStorage.getItem('flip.clon')), fav: JSON.parse(localStorage.getItem('flip.favoritos')).favs,
      ajustes: JSON.parse(localStorage.getItem('flipSettings')), piel: localStorage.getItem('flip.piel'), paleta: localStorage.getItem('flip.paleta'),
    }));
    assert.equal(s.looks.length, 4);
    assert.deepEqual(s.looks.slice(0, 2).map(x => x.name), inicial);
    assert.equal(s.fav[0].variant, 'igual-otro-id');
    assert.notEqual(s.fav[1].variant, 'm1');
    assert.equal(s.ajustes.stampInkVal, 61);
    assert.equal(s.ajustes.dsiCeldaVal, 4);
    assert.equal(s.paleta, 'barro');
    assert.equal(s.piel, 'objeto');
    const repetido = await n.page.evaluate(async base64 => flipMudanza.abrir(new Blob([Uint8Array.from(atob(base64), c => c.charCodeAt(0))])), bytes.toString('base64'));
    assert.deepEqual(repetido, { looks: 4, favoritos: 4, texturas: 1, tomas: 0, carpeta: true });
    step('fusión y reintento: cuatro looks, referencias correctas y ajustes locales; tres respaldos inválidos sin escrituras');
  } finally { await n.context.close(); }
}

async function barrera(browser) {
  const origenFalso = VIEJA.replace('127.0.0.1', 'localhost');
  const o = await abre(browser, origenFalso, true);
  try {
    await o.page.evaluate(({ url, marca }) => {
      window.mensajesMudanza = [];
      addEventListener('message', e => { if (e.data?.protocolo === marca) window.mensajesMudanza.push(e.data); });
      const b = document.createElement('button');
      b.id = 'abrePrueba';
      b.textContent = 'Abrir';
      b.onclick = () => { window.objetivoMudanza = window.open(url + '#mudanza'); };
      document.body.prepend(b);
    }, { url: NUEVA, marca: 'FLIP-MUDANZA/1' });
    await o.page.locator('#abrePrueba').evaluate(b => { b.style.cssText = 'position:fixed;top:0;left:0;z-index:99999'; });
    await o.context.addInitScript(() => {
      if (location.hash === '#mudanza') Object.defineProperty(crypto, 'randomUUID', { value: () => 'prueba-mudanza' });
    });
    const [n] = await Promise.all([o.page.waitForEvent('popup'), o.page.locator('#abrePrueba').click()]);
    await n.waitForFunction(() => window.flipMudanza);
    await o.page.evaluate(({ target }) => {
      const p = { protocolo: 'FLIP-MUDANZA/1', id: 'prueba-mudanza', tipo: 'inicio', bytes: 36 };
      window.objetivoMudanza.postMessage(p, target);
    }, { target: HOST_NUEVO });
    await n.waitForTimeout(250);
    assert.equal(await n.locator('#mudanzaPanel').isVisible(), false);
    assert.deepEqual(await o.page.evaluate(() => window.mensajesMudanza), []);
    assert.equal(await n.evaluate(() => localStorage.getItem('flip.clon')), null);
  } finally { await o.context.close(); }

  const d = await abre(browser, VIEJA, true);
  try {
    await panel(d.page);
    await d.page.evaluate(() => { window.open = () => null; });
    await d.page.locator('#mudanzaMudar').click();
    await status(d.page, 'No se abrió la mudanza. Guarda un respaldo.');
    assert.equal(await d.page.locator('#mudanzaIr').isVisible(), false);
    await d.page.evaluate(() => { window.open = () => window; });
    const inicio = Date.now();
    await d.page.locator('#mudanzaMudar').click();
    // (la casa nueva tiene un minuto para terminar de cargar y avisar; la ventana de aquí nunca avisa)
    await d.page.waitForTimeout(12000);
    assert.equal(await d.page.locator(STATUS).textContent(), 'Conectando con la otra ventana…', 'a los 12 s sigue esperando');
    await status(d.page, 'No se abrió la mudanza. Guarda un respaldo.', 70000);
    const espera = Date.now() - inicio;
    assert.ok(espera >= 59900 && espera < 66000, 'espera un minuto: ' + espera);
  } finally { await d.context.close(); }

  const e = await abre(browser, NUEVA);
  try {
    await e.context.addInitScript(() => {
      window.escuchasMudanza = 0;
      const add = window.addEventListener;
      window.addEventListener = function (nombre, fn, opciones) {
        if (nombre === 'message' && String(fn).includes('estado.origin')) window.escuchasMudanza++;
        return add.call(this, nombre, fn, opciones);
      };
    });
    await e.page.evaluate(url => {
      const b = document.createElement('button');
      b.id = 'soloRespaldo';
      b.textContent = 'Abrir';
      b.style.cssText = 'position:fixed;top:0;left:0;z-index:99999';
      b.onclick = () => window.open(url + '#mudanza');
      document.body.prepend(b);
    }, NUEVA);
    const [otra] = await Promise.all([e.page.waitForEvent('popup'), e.page.locator('#soloRespaldo').click()]);
    await panel(otra);
    assert.equal(await otra.locator('#mudanzaMudar').isVisible(), false);
    assert.equal(await otra.evaluate(() => window.escuchasMudanza), 0);
  } finally { await e.context.close(); }
  step('origen ajeno ignorado, casa ajena a la mudanza sin ella, y respaldo ante bloqueo o espera de un minuto');
}

// Las casas de verdad, con la app tal como sale: la dirección de antes y la nueva se atienden desde docs/, sin salir
// a la red. Lo que no sea de FLIP en la dirección de antes (la comparte con otras páginas) no se atiende.
async function casasReales(browser) {
  const DOCS = path.resolve(__dirname, '../docs');
  const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff2': 'font/woff2' };
  const sirve = raiz => route => {
    const u = new URL(route.request().url());
    if (!u.pathname.startsWith(raiz)) return route.abort();
    let rel = decodeURIComponent(u.pathname.slice(raiz.length)) || 'index.html';
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.join(DOCS, rel);
    if (!file.startsWith(DOCS + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ status: 200, contentType: TIPOS[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
  };
  const o = await abre(browser);
  try {
    await o.context.route(new URL(REAL_VIEJA).origin + '/**', sirve(new URL(REAL_VIEJA).pathname));
    await o.context.route(new URL(REAL_NUEVA).origin + '/**', sirve('/'));
    await o.page.goto(REAL_VIEJA);
    await o.page.waitForFunction(() => window.flipMudanza && window.flipClon);
    const datos = await siembra(o.page), pinturas = await imagenes(o.page);
    await panel(o.page);
    assert.equal(await o.page.locator('#mudanzaMudar').textContent(), 'Mudarme a flipcam.app');
    const [nueva] = await Promise.all([o.page.waitForEvent('popup'), o.page.locator('#mudanzaMudar').click()]);
    assert.equal(nueva.url(), REAL_NUEVA + '#mudanza');
    await Promise.all([status(o.page, CONTEO), status(nueva, CONTEO)]);
    assert.equal(await o.page.locator('#mudanzaIr').getAttribute('href'), REAL_NUEVA);
    await nueva.locator('#mudanzaCerrar').click();
    await nueva.waitForFunction(() => window.flipClon?.state().looks === 3);
    assert.equal(nueva.url(), REAL_NUEVA, 'ya en casa, la dirección queda limpia');
    await mira(nueva, datos, pinturas);
    assert.equal(await o.page.evaluate(() => JSON.parse(localStorage.getItem('flip.clon')).length), 3, 'lo suyo sigue en la casa de antes');
    // La casa nueva, por su cuenta, no ofrece mudarse a ningún lado.
    await panel(nueva);
    assert.equal(await nueva.locator('#mudanzaMudar').isVisible(), false);
    assert.deepEqual(o.errors, []);
    step('casas de verdad: de la dirección de antes a flipcam.app, mismo recuento y origen intacto');
  } finally { await o.context.close(); }
}

async function estres(browser, carpeta, semilla) {
  const cdps = [];
  const exec = promisify(execFile);
  const chrome = process.env.FLIP_ENGINE !== 'webkit';
  async function rssWebKit() {
    const { stdout } = await exec('ps', ['-ax', '-o', 'pid=,rss=,command=']);
    return new Map(stdout.split('\n').map(s => s.match(/^\s*(\d+)\s+(\d+)\s+(.*)$/))
      .filter(m => m && /ms-playwright.*(?:WebKitWebProcess|com\.apple\.WebKit\.WebContent)/.test(m[3]))
      .map(m => [m[1], +m[2] * 1024]));
  }
  async function huellaMac(pids) {
    const programa = [
      'import ctypes as c, sys',
      'lib = c.CDLL("/usr/lib/libproc.dylib", use_errno=True)',
      'for pid in sys.argv[1:]:',
      '    info = (c.c_uint64 * 12)()',
      '    if lib.proc_pid_rusage(int(pid), 0, c.byref(info)) != 0: continue',
      '    print(pid, info[9])', // ri_phys_footprint de rusage_info_v0.
    ].join('\n');
    const { stdout } = await exec('python3', ['-c', programa, ...pids]);
    return new Map(stdout.trim().split('\n').filter(Boolean).map(linea => {
      const [pid, bytes] = linea.split(' ');
      return [pid, +bytes];
    }));
  }
  const otros = chrome ? new Map() : await rssWebKit();
  // Las sesiones efímeras de WebKit no abren OPFS. Mide el flujo de disco con un perfil
  // persistente desechable, como el almacenamiento de Safari fuera de navegación privada.
  let o;
  if (chrome) o = await abre(browser);
  else {
    const context = await webkit.launchPersistentContext(path.join(carpeta, 'webkit-peso'), {
      ...devices['iPhone 15'], headless: true, acceptDownloads: true, serviceWorkers: 'block',
    });
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => false });
    });
    const page = context.pages()[0];
    await page.goto(VIEJA);
    o = { context, page };
  }
  let timer, muestreando = false, finMuestreo, rssBase, huellaBase, max = 0, maxRss = 0, muestras = 0, fase = 'guardar';
  const mac = !chrome && process.platform === 'darwin';
  const picos = new Map();
  try {
    const destino = await o.context.newPage();
    await destino.goto(NUEVA);
    await o.page.evaluate(async base64 => {
      const texto = new TextDecoder().decode(Uint8Array.from(atob(base64), c => c.charCodeAt(0)));
      const primero = JSON.parse(texto);
      localStorage.setItem('flip.clon', JSON.stringify(Array.from({ length: 50 }, (_, i) => ({
        ...primero, id: 'peso-' + i, name: 'PESO ' + i, sat: 0.42 + i / 100,
      }))));
      async function llena(nombre, tienda, total, size) {
        const db = await new Promise((ok, no) => {
          const q = indexedDB.open(nombre, 1);
          q.onupgradeneeded = () => q.result.createObjectStore(tienda, { keyPath: 'id', autoIncrement: true });
          q.onsuccess = () => ok(q.result);
          q.onerror = () => no(q.error);
        });
        const bytes = new Uint8Array(size);
        crypto.getRandomValues(bytes.subarray(0, Math.min(bytes.length, 65536)));
        try {
          for (let i = 1; i <= total; i++) {
            bytes[0] = i;
            const row = { id: i, nombre: 'PESO ' + i, filename: 'peso-' + i, size, at: i, fecha: i,
              type: 'application/octet-stream', blob: new Blob([bytes], { type: 'application/octet-stream' }) };
            const guarda = r => new Promise((ok, no) => {
              const tx = db.transaction(tienda, 'readwrite');
              tx.objectStore(tienda).put(r);
              tx.oncomplete = ok;
              tx.onabort = () => no(tx.error);
            });
            try { await guarda(row); }
            catch (e) {
              if (e.name !== 'UnknownError') throw e;
              await guarda({ ...row, blob: null, data: bytes.buffer });
            }
          }
        } finally { db.close(); }
      }
      await llena('flip-texturas', 'texturas', 30, 128 * 1024);
      await llena('flip-carrete', 'tomas', 200, 1536 * 1024);
    }, semilla);
    await panel(o.page);
    await o.page.locator('#mudanzaTomas').check();
    if (chrome) {
      for (const page of [o.page, destino]) {
        const c = await o.context.newCDPSession(page);
        await c.send('HeapProfiler.collectGarbage');
        cdps.push(c);
      }
    } else {
      rssBase = new Map([...await rssWebKit()].filter(([pid]) => !otros.has(pid)));
      assert.ok(rssBase.size > 0, 'procesos WebKit del perfil de volumen');
      if (mac) {
        huellaBase = await huellaMac(rssBase.keys());
        assert.equal(huellaBase.size, rssBase.size, 'huella física de los procesos WebKit');
      }
    }
    const mide = async () => {
      if (chrome) {
        const huellas = await Promise.all(cdps.map(c => c.send('Runtime.getHeapUsage')));
        return { memoria: huellas.map(h => h.usedSize + (h.backingStorageSize || 0)), rss: 0 };
      }
      const dif = (actual, base) => [...base].reduce((n, [pid, anterior]) => n + Math.max(0, (actual.get(pid) ?? anterior) - anterior), 0);
      const [rssAhora, fisica] = await Promise.all([rssWebKit(), mac ? huellaMac(rssBase.keys()) : null]);
      const rss = dif(rssAhora, rssBase);
      return { memoria: [mac ? dif(fisica, huellaBase) : rss], rss };
    };
    const base = chrome ? (await mide()).memoria : [0];
    const intervalo = () => {
      muestreando = true;
      finMuestreo = mide().then(({ memoria, rss }) => {
        const crecimiento = memoria.reduce((a, b, i) => a + Math.max(0, b - base[i]), 0);
        max = Math.max(max, crecimiento);
        maxRss = Math.max(maxRss, rss);
        picos.set(fase, Math.max(picos.get(fase) || 0, crecimiento));
        muestras++;
      }).finally(() => { muestreando = false; });
    };
    timer = setInterval(() => { if (!muestreando) intervalo(); }, 100);
    const t0 = performance.now();
    const descargado = o.page.waitForEvent('download', { timeout: 120000 });
    await o.page.locator('#mudanzaGuardar').click();
    const down = await Promise.race([
      descargado,
      o.page.waitForFunction(selector => document.querySelector(selector)?.textContent.startsWith('No se pudo guardar el respaldo.'), STATUS, { timeout: 120000 })
        .then(() => { throw Error('Falló el respaldo de volumen en ' + VIEJA); }),
    ]);
    const file = path.join(carpeta, 'peso.flip');
    fase = 'descargar';
    await down.saveAs(file);
    const guardado = Math.round(performance.now() - t0);
    await panel(destino);
    const t1 = performance.now();
    fase = 'abrir';
    await destino.locator('#mudanzaInput').setInputFiles(file);
    await destino.waitForFunction(() => {
      const s = document.querySelector('#mudanzaEstado').textContent;
      return s === '50 looks, 0 favoritos, 30 texturas, 200 tomas.' || /dañado|No se pudo restaurar|incompatible/.test(s);
    }, null, { timeout: 120000 });
    assert.equal(await destino.locator(STATUS).textContent(), '50 looks, 0 favoritos, 30 texturas, 200 tomas.');
    const abierto = Math.round(performance.now() - t1);
    clearInterval(timer);
    await finMuestreo;
    assert.ok(muestras >= 5, 'muestras de consumo durante respaldo y restauración');
    const resultado = { MiB: Math.round(fs.statSync(file).size / 1048576), guardadoMs: guardado, restauradoMs: abierto,
      picoAdicionalMiB: Math.round(max / 1048576), metodo: chrome ? 'heap y backing storage (CDP)' : mac ? 'huella física WebContent' : 'RSS WebContent',
      picoRssMiB: chrome ? undefined : Math.round(maxRss / 1048576), muestras, picosMiB: Object.fromEntries([...picos].map(([f, n]) => [f, Math.round(n / 1048576)])) };
    step('peso: 50 looks, 30 texturas, 200 tomas', resultado);
    // El archivo se lee por rebanadas (sin flujo BYOB, que se colgaba en Chromium): cada tramo es memoria que el
    // recolector suelta después, así que el pico depende de él y no del tamaño del respaldo. Medido en 40 corridas
    // con 304 MiB: de 86 a 192 MiB; con 690 MiB en perfil real: 212 MiB.
    assert.ok(max < 256 * 1048576, 'pico adicional de memoria menor a 256 MiB: ' + JSON.stringify(resultado));
  } finally {
    clearInterval(timer);
    await finMuestreo?.catch(() => {});
    await o.context.close();
  }
}

(async () => {
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'flip-mudanza-'));
  const procesos = [];
  let browser;
  try {
    for (const url of [VIEJA, NUEVA]) {
      const proc = await servidor(url);
      if (proc) procesos.push(proc);
    }
    browser = await launch();
    const { target } = await archivo(browser, carpeta);
    await ventana(browser, false);
    await ventana(browser, true);
    await fusionYDano(browser, target);
    await barrera(browser);
    await casasReales(browser);
    if (!process.env.FLIP_MUDANZA_SIN_PESO) {
      const o = await abre(browser);
      let primera;
      try {
        await o.page.addScriptTag({ path: CLON_REFS });
        primera = await o.page.evaluate(() => JSON.stringify(flipClon.learn(clonRefs.clean(384))));
      } finally { await o.context.close(); }
      await estres(browser, carpeta, Buffer.from(primera).toString('base64'));
    }
    console.log('MUDANZA PASS');
  } finally {
    await browser?.close();
    for (const proc of procesos) proc.kill();
    fs.rmSync(carpeta, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
