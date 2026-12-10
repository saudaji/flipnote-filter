// Arnés común de las pruebas de FLIP. Requiere playwright-core y Chrome instalado.
// FLIP_URL apunta al servidor estático de docs/ (por defecto http://127.0.0.1:8760).
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium, webkit, devices } = require('playwright-core');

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

// Cambia de módulo como lo hace una persona: tecla de módulo y tarjeta del lanzador.
async function openModule(page, key) {
  await page.locator('#shellModule').click();
  await page.locator('#shellLauncher [data-module="' + key + '"]').click();
  // (el módulo puede llegar a demanda: se espera a que esté puesto, como lo vería una persona)
  await page.waitForFunction(k => window.flipShell && flipShell.module() === k, key, { timeout: 8000 }).catch(() => {});
}

// La banda se recompone después de aplicar el motor y sus mandos diferidos.
const esperaBanda = page => page.waitForTimeout(300);
const familias = ['film', 'digital', 'custom'];

async function aReposo(page) {
  if (await page.evaluate(() => flipShell.module() !== 'cam')) await page.locator('#shellBack').click();
  if (!await page.locator('#cameraContext').count()) return;
  const close = page.locator('#cameraContext #btnCamEditClose');
  if (await close.isVisible()) await close.click();
  const home = page.locator('#cameraHome');
  for (let i = 0; i < 3 && !await home.isVisible(); i++) await page.locator('#navCameraToggle').click();
  await home.waitFor();
}

// Los ayudantes de navegación aceptan el toque de la prueba si cuenta contactos.
const pulsa = (page, how) => how || (sel => page.locator(sel).first().click());
async function abreCamaras(page, group, how) {
  const tap = pulsa(page, how);
  const choose = page.locator('#cameraChoose');
  if (!await choose.isVisible()) {
    await aReposo(page);
    await tap('#navCameraToggle');
  }
  if (group) {
    const key = page.locator('#cameraFamily');
    const current = familias.indexOf(await key.getAttribute('data-family'));
    const pasos = (familias.indexOf(group) - current + familias.length) % familias.length;
    for (let i = 0; i < pasos; i++) await tap('#cameraFamily');
    await page.locator('#cameraFamily[data-family="' + group + '"]').waitFor();
  }
}
async function abreCatalogo(page, group, how) {
  await abreCamaras(page, group, how);
  await pulsa(page, how)('[data-nav-all]');
}
async function abreVariantes(page, how) {
  const sheet = page.locator('#navPicker[open][aria-label^="Variantes"]');
  if (await sheet.isVisible()) return;
  await aReposo(page);
  if (!await page.locator('#navRail [data-nav-open="variants"]').isVisible()) await abreCamaras(page, undefined, how);
  await pulsa(page, how)('[data-nav-open="variants"]');
  await sheet.waitFor();
}
async function abreSeccion(page, sec, how) {
  const tap = pulsa(page, how);
  if (!await page.locator('#palettes').isVisible()) {
    await aReposo(page);
    await tap('#deckAdjust');
  }
  const section = '#csSections [data-sec="' + sec + '"]';
  const list = page.locator('#cameraSection');
  if (await list.isVisible()) await tap('#cameraSection');
  await tap(section);
  await page.waitForFunction(s => document.getElementById('palettes').dataset.sec === s, sec);
}
async function aLaVista(page, sel) {
  await esperaBanda(page);
  const visible = (typeof sel === 'string' ? page.locator(sel) : sel).filter({ visible: true }).first();
  if (!await visible.count() && typeof sel === 'string' && /^\.ges-(fav|varios)/.test(sel)) {
    await abreCamaras(page);
    await page.locator('[aria-controls="cameraFavorites"]:visible').first().click();
  }
  await visible.waitFor();
  await visible.evaluate(el => {
    const strip = el.closest('[data-cam-tira]');
    if (!strip || strip.scrollWidth <= strip.clientWidth + 1) return;
    const key = el.getBoundingClientRect(), box = strip.getBoundingClientRect();
    if (key.left < box.left || key.right > box.right) strip.scrollLeft += key.left - box.left;
  });
  return visible;
}

async function pickVariant(page, id) {
  if (!await page.locator('#cameraContext').count()) return pickVariantBeforeStrip(page, id);
  await aReposo(page);
  if (await page.evaluate(v => camVariant === v, id)) return;
  if (await page.evaluate(() => !!CAM_FAMILIES[camFamily].porVariante)) {
    await abreCamaras(page, 'film');
    await page.locator('#navStrip [data-strip-variant="' + id + '"]').click();
  } else {
    await abreVariantes(page);
    await page.locator('#navPicker[open] [data-nav-variant="' + id + '"]').click();
  }
  await page.waitForFunction(v => camVariant === v, id);
  await esperaBanda(page);
}

async function pickCamera(page, family, variant) {
  if (!await page.locator('#cameraContext').count()) return pickCameraBeforeStrip(page, family, variant);
  await aReposo(page);
  const { group, film } = await page.evaluate(f => ({
    group: CAM_FAMILIES[f].grupo || 'digital', film: !!CAM_FAMILIES[f].porVariante
  }), family);
  await abreCamaras(page, group);
  const tile = '[data-strip-family="' + family + '"]' + (film && variant ? '[data-strip-variant="' + variant + '"]' : '');
  await page.locator('#navStrip ' + tile).first().click();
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
module.exports = { URL, PIXEL, IPHONE, ENGINE, launch, openFlip, cierraPrimera, openModule, pickVariant, pickCamera, esperaBanda, aReposo, aLaVista, abreCamaras, abreCatalogo, abreVariantes, abreSeccion, stageTab, saveDataUrl, encodeClip, probe };
