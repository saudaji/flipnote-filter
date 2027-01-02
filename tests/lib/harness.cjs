// Arnés común de las pruebas de FLIP. Requiere playwright-core y Chrome instalado.
// FLIP_URL apunta al servidor estático de docs/ (por defecto http://127.0.0.1:8760).
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium, webkit, devices } = require('playwright-core');
require('./temporales.cjs'); // borra al salir las carpetas temporales que la prueba pida con fs.mkdtempSync

const URL = process.env.FLIP_URL || 'http://127.0.0.1:8760';
// Pixel 10 Pro XL en Chrome para Android, medido en el teléfono por depuración USB: con la barra
// de direcciones a la vista quedan 395 × 741 px CSS a densidad 3,4 (pantalla completa: 396 × 880).
const PIXEL = {
  viewport: { width: 395, height: 741 },
  deviceScaleFactor: 3.4,
  isMobile: true,
  hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Mobile Safari/537.36',
};

// FLIP_ENGINE=webkit corre las pruebas con el motor de Safari (el WebKit de Playwright:
// `node node_modules/playwright-core/cli.js install webkit`), con la pantalla y la identidad de un
// iPhone. No es un iPhone —no tiene su cámara ni su sistema—, pero sí su motor de página: lo que
// Safari no entiende, aquí tampoco. Sin cámara de mentira del navegador, la de escena va siempre.
const ENGINE = process.env.FLIP_ENGINE === 'webkit' ? 'webkit' : 'chromium';
const IPHONE = { ...devices['iPhone 15'] };

async function launch(options = {}) {
  if (ENGINE === 'webkit') return webkit.launch({ headless: options.headless !== false });
  const args = [
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    '--autoplay-policy=no-user-gesture-required',
    // (el contador de visitas no sale: una prueba no es una visita. contador.cjs lo contesta por su cuenta)
    '--host-resolver-rules=MAP static.cloudflareinsights.com ~NOTFOUND, MAP cloudflareinsights.com ~NOTFOUND',
    '--mute-audio',                                   // (las pruebas no suenan por las bocinas de quien trabaja al lado)
    ...(options.args || []),
  ];
  return chromium.launch({
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
    headless: options.headless !== false,
    args,
  });
}

// Abre FLIP con el kit de página. sceneCamera sustituye la cámara por una escena.
async function openFlip(browser, options = {}) {
  const context = await browser.newContext({
    ...(options.desktop ? { viewport: { width: 1280, height: 800 } } : ENGINE === 'webkit' ? IPHONE : PIXEL),
    acceptDownloads: true,
    ...(options.context || {}),
  });
  if (options.todoCargado || process.env.FLIP_TODO_CARGADO) {
    await context.addInitScript(() => {
      addEventListener('load', () => { window.__flipFixtureReady = window._flipAllLoaded?.(); }, { once: true });
    });
  }
  if (options.setupContext) await options.setupContext(context);
  await context.addInitScript({ path: path.join(__dirname, '..', 'scenes.js') });
  await context.addInitScript({ path: path.join(__dirname, 'page-kit.js') });
  await context.addInitScript({ path: path.join(__dirname, 'silencio.js') });   // (las pruebas no suenan por las bocinas)
  // piel: 'objeto' abre la carcasa de aparato (de fábrica FLIP abre la piel INTERFAZ). Se fija antes
  // de cargar, una sola vez por contexto: si la prueba cambia de piel después, se respeta.
  if (options.piel) await context.addInitScript(piel => { try { if (!sessionStorage.getItem('flip.prueba.piel')) { localStorage.setItem('flip.piel', piel); sessionStorage.setItem('flip.prueba.piel', '1'); } } catch (_) {} }, options.piel);
  // estilo: de fábrica FLIP abre con SOBRIO y las pruebas también, salvo que pidan `estilo: 'pastel'` o `'confeti'`. Igual
  // que la piel: una sola vez por contexto y antes de cargar (si la prueba cambia de estilo después, se respeta).
  // `estilo: null` no fija nada y deja que la app decida. FLIP_ESTILO=pastel corre cualquier prueba con PASTEL.
  // `estilo: 'base'` (o `BASE = true` en este módulo, para la prueba entera) mide la capa de abajo, sin ninguno de los tres (lib/sin-estilo.js).
  if (options.estilo === 'base' || module.exports.BASE) await context.addInitScript({ path: path.join(__dirname, 'sin-estilo.js') });
  const estilo = options.estilo === undefined ? (process.env.FLIP_ESTILO || 'sobrio') : options.estilo;
  if (estilo) await context.addInitScript(valor => { try { if (!sessionStorage.getItem('flip.prueba.estilo')) { localStorage.setItem('flip.estilo', valor); sessionStorage.setItem('flip.prueba.estilo', '1'); } } catch (_) {} }, estilo);
  // Toda toma cae en el carrete de FLIP y, donde el aparato baja archivos sin trámite (Android y
  // computadora), además se baja sola; en iPhone no se baja. Las pruebas de siempre esperan la descarga de
  // cada toma, también con el motor de Safari: abren con la bajada automática ya fijada. La del carrete
  // pide `carrete: true` y abre como un aparato recién estrenado.
  if (!options.carrete) await context.addInitScript(() => { try { if (!localStorage.getItem('flip_audio_settings')) localStorage.setItem('flip_audio_settings', JSON.stringify({ saveMode: 'files', saveV: 3 })); } catch (_) {} });
  const sceneCamera = options.sceneCamera || (ENGINE === 'webkit' ? { scene: 'roomLit', w: 720, h: 1280, fps: 30 } : null);
  if (sceneCamera) {
    await context.addInitScript(config => { window.__flipSceneCamera = config; }, sceneCamera);
    await context.addInitScript({ path: path.join(__dirname, 'scene-camera.js') });
  }
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(String(error && error.message || error)));
  await page.goto(options.url || URL);
  if (options.boot !== false) {
    await page.locator('#btnSplashOriginal').click();
    await page.waitForFunction(() => vid.videoWidth > 0, null, { timeout: 15000 });
  }
  if (options.todoCargado || process.env.FLIP_TODO_CARGADO) await page.evaluate(() => window.__flipFixtureReady);
  return { context, page, errors };
}

// Elige opciones en Modos › Apariencia, con Modos ya abierto: await ponApariencia(page, { tema: 'oscuro', grano: 'no' }).
async function ponApariencia(page, opciones) {
  await page.locator('#aparienciaAbrir').click();
  for (const [que, valor] of Object.entries(opciones)) {
    const tecla = page.locator(`#aparienciaPanel [data-apariencia="${que}"][data-valor="${valor}"]`);
    await tecla.click();
    if (await tecla.getAttribute('aria-pressed') !== 'true') throw new Error(`Apariencia: ${que} ${valor} no quedó puesto`);
  }
  await page.locator('#aparienciaPanel header button').click();
}

// Cambia de módulo como lo hace una persona: tecla de módulo y tarjeta del lanzador.
async function openModule(page, key) {
  await page.locator('#shellModule').click();
  await page.locator('#shellLauncher [data-module="' + key + '"]').click();
  // (el módulo puede llegar a demanda: se espera a que esté puesto, como lo vería una persona)
  await page.waitForFunction(k => window.flipShell && flipShell.module() === k, key, { timeout: 8000 }).catch(() => {});
}

// (estudio-uno) CAPAS ya no tiene tecla en MODOS (ESTUDIO es su propia página): las pruebas de su motor entran por
// programa, como entran todavía PÍXEL FINO y la vuelta de IDENTIDAD.
async function entraCapas(page) {
  await page.evaluate(() => flipShell.goModule('edit'));
  await page.waitForFunction(() => window.flipShell && flipShell.module() === 'edit', null, { timeout: 15000 });
}

// Espera a que el motor termine de aplicar la cámara y a que la banda
// conserve las mismas cajas en tres pinturas consecutivas.
async function esperaBanda(page) {
  await page.waitForFunction(() => {
    const band = document.querySelector('#cameraContext');
    if (!band || band.hidden) return true;
    if (typeof _flipPendingCamera === 'function' && _flipPendingCamera(camFamily)) return false;
    const boxes = [...band.querySelectorAll('button, [data-cam-tira]')].map(n => [n.offsetLeft, n.offsetWidth]);
    const key = JSON.stringify([camFamily, camVariant, boxes]);
    if (band.__pruebaBanda?.key !== key) band.__pruebaBanda = { key, frames: 0 };
    return ++band.__pruebaBanda.frames >= 3;
  }, null, { timeout: 4500 });
}

const pulsa = (page, how) => how || (async sel => {
  const key = await aLaVista(page, sel);
  await key.click();
});

async function aReposo(page, how) {
  const tap = pulsa(page, how);
  if (await page.evaluate(() => flipShell.module() !== 'cam')) await tap('#shellBack');
  if (!await page.locator('#cameraContext').count()) return;
  const close = '#cameraContext #btnCamEditClose';
  if (await page.locator(close).isVisible()) await tap(close);
  const home = page.locator('#cameraHome');
  // (v181: «opciones» abre las teclas propias en la misma banda; también se vuelve con ‹)
  const abierta = () => page.locator('#cameraContext[data-vista="opciones"]').isVisible();
  for (let i = 0; i < 3 && (!await home.isVisible() || await abierta()); i++) await tap('#navCameraToggle');
  await home.waitFor();
}

async function abreCamaras(page, group, how) {
  const tap = pulsa(page, how);
  if (!await page.locator('#cameraChoose').isVisible()) {
    await aReposo(page, how);
    await tap('#navCameraToggle');
  }
  if (group && await page.locator('#cameraFamily').getAttribute('data-family') !== group) {
    await tap('#cameraFamily [data-group="' + group + '"]');
    await page.locator('#cameraFamily[data-family="' + group + '"]').waitFor();
  }
}
async function abreCatalogo(page, group, how) {
  await abreCamaras(page, group, how);
  const todas = page.locator('#cameraChoose [data-nav-all]');
  if (await todas.getAttribute('aria-expanded') !== 'true') await pulsa(page, how)('#cameraChoose [data-nav-all]');
}
async function abreVariantes(page, how) {
  const sheet = page.locator('#navPicker[open][data-current="true"]');
  if (await sheet.isVisible()) return;
  await aReposo(page, how);
  await pulsa(page, how)('#navRail [data-nav-open="variants"]');
  await sheet.waitFor();
}
async function abreSeccion(page, sec, how) {
  const tap = pulsa(page, how);
  if (!await page.locator('#palettes').isVisible()) {
    await aReposo(page, how);
    await tap('#deckAdjust');
  }
  const section = '#csSections [data-sec="' + sec + '"]';
  const list = page.locator('#cameraSection');
  if (await list.isVisible()) await tap('#cameraSection');
  await tap(section);
  await page.waitForFunction(s => document.getElementById('palettes').dataset.sec === s, sec);
  // (v166 · la bandeja: sus filas se vuelven a medir en el cuadro siguiente al cambio de sección, antes de pintar;
  //  lo que se mida o se toque después del cambio la encuentra ya en su sitio)
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
}
const touchSessions = new WeakMap();
async function touch(page, type, point) {
  if (ENGINE === 'webkit') {
    const session = page._connection.toImpl(page).delegate._pageProxySession;
    return session.send('Input.dispatchTouchEvent', { type,
      touchPoints: [{ id: 1, x: Math.round(point.x), y: Math.round(point.y) }] });
  }
  if (!touchSessions.has(page)) touchSessions.set(page, page.context().newCDPSession(page));
  const session = await touchSessions.get(page);
  return session.send('Input.dispatchTouchEvent', {
    type, touchPoints: type === 'touchEnd' ? [] : [point],
  });
}
async function desliza(page, from, to, onSwipe) {
  await touch(page, 'touchStart', from);
  try {
    for (const part of [.25, .5, .75, 1]) {
      await touch(page, 'touchMove', {
        x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part,
      });
    }
  } finally {
    await touch(page, 'touchEnd', to);
  }
  onSwipe?.({ desde: from, hasta: to });
}

async function abreFavoritos(page, { how, onSwipe } = {}) {
  const view = page.locator('#cameraFavorites');
  if (await view.isVisible()) return;
  await aReposo(page, how);
  if (await page.locator('#cameraFavOpen').isVisible()) await pulsa(page, how)('#cameraFavOpen');
  else {
    const toggle = await page.locator('#navCameraToggle[data-fav-swipe]').boundingBox();
    if (!toggle) throw new Error('No hay tecla ni gesto disponible para abrir Favoritos');
    const from = { x: toggle.x + toggle.width / 2, y: toggle.y + toggle.height / 2 };
    await desliza(page, from, { x: from.x, y: from.y - 36 }, onSwipe);
  }
  await view.waitFor();
}

async function aLaVista(page, sel, { onSwipe, how } = {}) {
  const visible = (typeof sel === 'string' ? page.locator(sel) : sel).filter({ visible: true }).first();
  // (cada consulta al navegador espera un cuadro de la página: con la CPU frenada, sin consultas de más.
  // La medición de cada vuelta espera, como waitFor, a que el mando esté a la vista.)
  if (typeof sel === 'string' && /^\.ges-(fav|varios)/.test(sel) && !await visible.count()) {
    await abreFavoritos(page, { how, onSwipe });
  }
  // (v181: las teclas propias de una cámara que no caben van detrás de «opciones»)
  const opciones = page.locator('#cameraOptionsOpen');
  if (!await visible.count() && await opciones.isVisible()
      && await page.evaluate(s => [...document.querySelectorAll('#cameraQuick *')].some(n => { try { return n.matches(s); } catch (_) { return false; } }), typeof sel === 'string' ? sel : '.nada')) await opciones.click();
  for (let move = 0; move < 18; move++) {
    const step = await visible.evaluate(n => {
      const row = n.closest('[data-cam-tira]');
      if (!row) return null;
      const box = n.getBoundingClientRect(), clip = row.getBoundingClientRect();
      if (!clip.width) return null;   // (v181: los colores van en cuadrícula; su tira no recorta)
      if (box.left >= clip.left - .6 && box.right <= clip.right + .6) return null;
      // (la barra de una tira es la que la gobierna —su aria-controls—: desde la v166 la fila de teclas
      //  propias de Variantes comparte padre con la tira de fichas y no tiene barra)
      const bar = [...row.parentElement.querySelectorAll(':scope > .cam-strip-range:not([hidden])')]
        .find(b => !b.getAttribute('aria-controls') || b.getAttribute('aria-controls') === row.id);
      if (bar && box.width < clip.width) {
        const scrollMax = row.scrollWidth - row.clientWidth;
        const desired = row.scrollLeft + (box.left + box.right - clip.left - clip.right) / 2;
        const b = bar.getBoundingClientRect();
        const x = value => b.left + 4 + (b.width - 8) * Math.min(1, Math.max(0, value / scrollMax));
        const y = b.top + b.height / 2;
        return { from: { x: x(row.scrollLeft), y }, to: { x: x(desired), y }, left: row.scrollLeft };
      }
      const right = box.right > clip.right;
      const y = clip.top + clip.height / 2;
      const a = clip.left + Math.min(18, clip.width / 4), b = clip.right - Math.min(18, clip.width / 4);
      const missing = right ? box.right - clip.right : clip.left - box.left;
      const distance = Math.min(b - a, Math.max(44, missing + 30));
      return { from: { x: right ? b : a, y }, to: { x: right ? b - distance : a + distance, y }, left: row.scrollLeft };
    }, undefined, { timeout: 4500 });
    if (!step) return visible;
    await desliza(page, step.from, step.to, onSwipe);
    await page.waitForFunction(({ sel, left }) => {
      const n = sel && [...document.querySelectorAll(sel)].find(e => e.getClientRects().length);
      const row = n?.closest('[data-cam-tira]');
      return !row || Math.abs(row.scrollLeft - left) > .5;
    }, { sel: typeof sel === 'string' ? sel : null, left: step.left }, { timeout: 1500 });
    await page.evaluate(() => new Promise(done => {
      const rows = [...document.querySelectorAll('[data-cam-tira]')].filter(row => row.clientWidth);
      let previous, frames = 0;
      function paint() {
        const offsets = rows.map(row => row.scrollLeft).join(',');
        frames = previous === offsets ? frames + 1 : 0;
        previous = offsets;
        if (frames === 2) done();
        else requestAnimationFrame(paint);
      }
      requestAnimationFrame(paint);
    }));
  }
  throw new Error('No llegó a la vista: ' + sel);
}

// (v181: las teclas propias que no caben en el reposo van detrás de «opciones»; esto las pone a la vista)
async function aOpciones(page, sel, press = l => l.click()) {
  await page.waitForTimeout(100);   // (la fila se acomoda en el cuadro siguiente)
  const o = page.locator('#cameraOptionsOpen');
  if (await page.locator(sel).filter({ visible: true }).count() || !await o.isVisible()) return;
  await press(o);
  await page.locator(sel).filter({ visible: true }).first().waitFor();
}
async function pickVariant(page, id) {
  if (!await page.locator('#cameraContext').count()) return pickVariantBeforeStrip(page, id);
  await aReposo(page);
  if (await page.evaluate(v => camVariant === v, id)) return;
  // (v181: las versiones que caben van a la vista en el reposo)
  const directa = page.locator('#cameraVersions:not([hidden]) [data-version="' + id + '"]');
  if (await directa.count()) {
    await directa.click();
    await page.waitForFunction(v => camVariant === v, id);
    return esperaBanda(page);
  }
  // (una película se elige entre las películas)
  if (await page.evaluate(() => !!CAM_FAMILIES[camFamily].porVariante)) return pickCamera(page, 'FILM', id);
  // (con solo dos, la tecla pasa a la otra sin abrir hoja)
  if (await page.evaluate(() => camFamily !== 'CLON' && !CAM_FAMILIES[camFamily].porVariante && _getCamFamilyConfig(camFamily).variants.length === 2)) {
    await page.locator('#navRail [data-nav-open="variants"]').click();
    await page.waitForFunction(v => camVariant === v, id);
    return esperaBanda(page);
  }
  await abreVariantes(page);
  await (await aLaVista(page, '#navPicker[open] [data-nav-variant="' + id + '"]')).click();
  await page.waitForFunction(v => camVariant === v, id);
  await esperaBanda(page);
}

async function pickCamera(page, family, variant) {
  if (!await page.locator('#cameraContext').count()) return pickCameraBeforeStrip(page, family, variant);
  // (abreCamaras vuelve al reposo si la tira de Cámaras no está a la vista; si ya lo está, se usa tal cual)
  const { group, film } = await page.evaluate(f => ({
    group: CAM_FAMILIES[f].grupo || 'digital', film: !!CAM_FAMILIES[f].porVariante
  }), family);
  await abreCamaras(page, group);
  const tile = '[data-strip-family="' + family + '"]' + (film && variant ? '[data-strip-variant="' + variant + '"]' : '');
  await (await aLaVista(page, '#navStrip ' + tile)).click();
  await Promise.all([
    page.waitForFunction(f => camFamily === f &&
      (typeof _flipPendingCamera !== 'function' || !_flipPendingCamera(f)), family),
    esperaBanda(page),
  ]);
  if (!film && variant) await pickVariant(page, variant);
}
// Se conserva la ruta original para las comparaciones con una URL de referencia.
// Elige una variante en la hoja de la cámara que está puesta.
async function pickVariantBeforeStrip(page, id) {
  const sheet = page.locator('#navPicker');
  if (await sheet.count()) {
    if (!(await sheet.isVisible())) await page.locator('#navRail [data-nav-open="variants"]').click();
    await sheet.locator('[data-nav-variant="' + id + '"]').click();
    return;
  }
  const key = page.locator('#deckVariants [data-variant="' + id + '"]');
  if (!(await key.isVisible())) await page.locator('.si-abrir').click();
  await key.click();
  if (await page.evaluate(() => document.body.classList.contains('banda-abierta'))) await page.locator('.si-abrir').click();
}
// Elige una cámara por su cajón. Una película es una ficha; una variante digital se elige en su hoja.
async function pickCameraBeforeStrip(page, family, variant) {
  const { group, film } = await page.evaluate(f => ({ group: CAM_FAMILIES[f]?.grupo || 'digital', film: !!CAM_FAMILIES[f]?.porVariante }), family);
  if (await page.locator('#navPicker').count()) {
    if (await page.evaluate(() => flipShell.module() !== 'cam')) await page.locator('#deckGroups [data-filtro="cam"]').click();
    await page.locator('#deckGroups [data-nav-open="' + group + '"]').click();
    const sheet = page.locator('#navPicker[open]');
    if (variant && !film) {
      const sub = sheet.locator('[data-nav-variants="' + family + '"]');
      if (await sub.count()) {
        await sub.click();
        await sheet.locator('[data-nav-variant="' + variant + '"]').click();
        return;
      }
    }
    await sheet.locator('[data-nav-family="' + family + '"]' + (variant && film ? '[data-nav-variant="' + variant + '"]' : '')).first().click();
    return;
  }
  const tab = page.locator('#deckGroups [data-group="' + group + '"]');
  if (!(await tab.evaluate(el => el.classList.contains('is-on')))) { await tab.click(); await page.waitForTimeout(250); }
  const tile = page.locator('#deckLooks [data-family="' + family + '"]' + (variant && film ? '[data-variant="' + variant + '"]' : '')).first();
  await tile.scrollIntoViewIfNeeded();
  await page.waitForTimeout(250);
  if (!(await tile.evaluate(el => el.classList.contains('is-on')))) await tile.click();
  if (variant && !film) await pickVariantBeforeStrip(page, variant);
}
// Abre un módulo del TALLER de STAGE como una persona: si STAGE está en la vista FÁCIL, primero TALLER.
async function stageTab(page, id) {
  const tab = page.locator('#rigTabs [data-page="' + id + '"]');
  if (!(await tab.isVisible())) await page.locator('#rigTaller').click();
  await tab.click();
}
function saveDataUrl(file, dataUrl) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64'));
}

// Une una secuencia f_0000.png… en un MP4 que cualquier visor abre.
function encodeClip(dir, out, fps = 30) {
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-framerate', String(fps), '-i', path.join(dir, 'f_%04d.png'),
    '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '14', '-movflags', '+faststart', out]);
}

function probe(file) {
  const raw = execFileSync('ffprobe', ['-v', 'error', '-show_entries',
    'format=duration,format_name:stream=codec_type,codec_name,width,height,channels,nb_read_frames,avg_frame_rate',
    '-count_frames', '-of', 'json', file]).toString();
  return JSON.parse(raw);
}

// Quien arranca sin ajustes puede saltar el recorrido antes de probar otro flujo.
async function cierraPrimera(page) {
  if (await page.evaluate(() => window.flipPrimeraSesion && !localStorage.getItem('flip.primera.vista'))) {
    await page.locator('#recorrido').getByRole('button', {name: 'Saltar'}).click();
  }
}
module.exports = { aOpciones, ponApariencia, URL, PIXEL, IPHONE, ENGINE, launch, openFlip, cierraPrimera, openModule, entraCapas, pickVariant, pickCamera, esperaBanda, aReposo, aLaVista, abreCamaras, abreCatalogo, abreVariantes, abreFavoritos, abreSeccion, touch, desliza, stageTab, saveDataUrl, encodeClip, probe };
