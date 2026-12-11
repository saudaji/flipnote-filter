// Navegación de fábrica, con pulsaciones de pantalla. Comparación geométrica opcional con v144:
// FLIP_URL=http://127.0.0.1:8793 FLIP_BASE_URL=http://127.0.0.1:8794 node tests/distancias.cjs
// FLIP_ENGINE=webkit, FLIP_SIZE=360|395, FLIP_PIEL=interfaz|objeto, FLIP_TEMA=principal|oscuro, FLIP_CAPTURAS=<carpeta>
// (la batería corre 360 en tema principal; tests/distancias-395.cjs es FLIP_SIZE=395. Las cuatro combinaciones de piel ×
//  tema a 360 y a 395: FLIP_SIZE=360|395 con FLIP_TEMA=principal y oscuro; cada corrida recorre las dos pieles)
// FLIP_REPETICIONES=10 repite los tres recorridos que fallaron en la medición anterior.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { URL, ENGINE, launch, openFlip, abreCamaras, abreCatalogo, abreVariantes, abreFavoritos, aReposo, aLaVista, esperaBanda, touch, desliza } = require('./lib/harness.cjs');

const screen = Number(process.env.FLIP_SIZE || 360);
const sizes = [[360, 640], [395, 741]].filter(([w]) => w === screen);
const skins = ['interfaz', 'objeto'].filter(s => !process.env.FLIP_PIEL || s === process.env.FLIP_PIEL);
const tema = process.env.FLIP_TEMA || 'principal';
const baseURL = process.env.FLIP_BASE_URL;
const soloGeometria = process.argv.includes('--geometria');
if (soloGeometria) assert.ok(baseURL, 'Para comparar mandos y visor, define FLIP_BASE_URL');
const captures = process.env.FLIP_CAPTURAS;
const repeats = Number(process.env.FLIP_REPETICIONES || 0);
const sceneCamera = { scene: 'roomLit', w: 640, h: 480, fps: 30 };
const formats = [[4, 3], [9, 16], [1, 1], [16, 9]];
const topes = {
  mismaFamilia: [2, 1],
  otraFamilia: [3, 1],
  cualquierLook: [4, 1],
  variante: [2, 1],
  anterior: [2, 0],
  favoritoVisible: [1, 0],
  // (el tercer número es el tope de gestos sumados: tocar y deslizar)
  favoritoEnBanda: [2, 1, 2],
  // En dos bandas «Ver todas» es la sexta ficha de la tira: hay que deslizar para alcanzarla y el
  // arrastre es el segundo deslizamiento (en la v163 era una tecla fija: 1). Regresión declarada.
  arrastreVerTodas: [1, 2],
  filtroIda: [2, 0],
  filtroRegreso: [1, 0],
};
// El visor de la v163 c2c7d3e, en orden 4:3, 9:16, 1:1 y 16:9.
const reference = {
  mandos: { '360-interfaz': 29, '360-objeto': 32, '395-interfaz': 31, '395-objeto': 34 },
  cuadro: {
    '360x640-interfaz': [[346,259], [249,442], [346,346], [346,194]],
    '395x741-interfaz': [[381,285], [306,543], [381,381], [381,214]],
    '395x821-interfaz': [[381,285], [351,623], [381,381], [381,214]],
    '395x880-interfaz': [[381,285], [381,675], [381,381], [381,214]],
    '360x640-objeto': [[320,240], [240,426], [320,320], [320,180]],
    '395x741-objeto': [[355,266], [297,527], [355,355], [355,199]],
    '395x821-objeto': [[355,266], [342,607], [355,355], [355,199]],
    '395x880-objeto': [[355,266], [355,629], [355,355], [355,199]],
  },
};
function dentroDelTope(tipo, r) {
  const [toques, deslizamientos, gestos = toques + deslizamientos] = topes[tipo];
  assert.ok(r.toques <= toques && r.deslizamientos <= deslizamientos && r.toques + r.deslizamientos <= gestos,
    tipo + ' · ' + JSON.stringify(r));
}
const sheet = '#navPicker[open]';
const current = '[data-nav-open="variants"]';
const foldedCameras = '#navCameraToggle[aria-expanded="false"]:not([hidden])';
const previous = '#navStrip [data-nav-previous]';
const all = '#navStrip [data-nav-all]';
const filterKey = id => '#shellLauncher [data-module="' + id + '"]';
const stripTile = ({family,variant}) => '[data-strip-family="' + family + '"]' + (variant ? '[data-strip-variant="'+variant+'"]' : ':not([data-strip-variant])');
const option = ({ family, variant }) => sheet + ' [data-nav-family="' + family + '"]' +
  (variant ? '[data-nav-variant="' + variant + '"]' : ':not([data-nav-variant])');
const idOf = ({ family, variant }) => family + (variant ? ':' + variant : '');
const route = (desde, hacia) => ({ desde, hacia, toques: 0, deslizamientos: 0, pasos: [] });

function hit(selector) {
  const n = document.querySelector(selector);
  if (!n || !n.getClientRects().length || n.disabled) return null;
  const r = n.getBoundingClientRect();
  const point = [[.5, .5], [.28, .3], [.72, .7]].map(([x, y]) => [r.x + r.width * x, r.y + r.height * y])
    .find(([x, y]) => n.contains(document.elementFromPoint(x, y)));
  if (!point) return null;
  const root = n.closest('.hw-labeled') || n;
  const label = root.innerText.trim();
  return { point, rotulo: /[\p{L}\p{N}]/u.test(label) ? label : null };
}
function geometry() {
  const rect = selector => {
    const r = document.querySelector(selector)?.getBoundingClientRect();
    if (r) return [r.x, r.y, r.width, r.height].map(n => +n.toFixed(1));
    return null;
  };
  const visor = rect('#display'), banda = rect('#cameraContext') || rect('#navRail') || rect(document.body.dataset.piel === 'objeto' ? '#deckVariants' : '.si-banda-cabeza');
  const hoja = rect('#navPicker[open] .nav-panel');
  const counts = [...document.querySelectorAll('button,[role="button"],input,select,a[href]')].filter(n => {
    const r = n.getBoundingClientRect(), top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return r.width > 0 && r.height > 0 && top && (top === n || n.contains(top) || top.contains(n));
  });
  const aro = parseFloat(getComputedStyle(document.body).getPropertyValue('--si-aro')) || 0;
  return { visor, banda, aro, recuadro: rect('#osd'), mandos: counts.length,
    mandosTira: counts.filter(n => n.closest('#navStrip')).length,
    hueco: banda ? +(banda[1] - visor[1] - visor[3]).toFixed(1) : null, hoja,
    aire: (() => {
      const css = getComputedStyle(document.querySelector('#display'));
      return Math.abs(visor[1] - parseFloat(css.top) - (innerHeight - parseFloat(css.bottom) - visor[1] - visor[3]));
    })(),
    fondo: hoja ? getComputedStyle(document.querySelector('#navPicker'), '::backdrop').backgroundColor : null };
}
function covered({ visor, hoja }) {
  const [x, y, w, h] = visor, [hx, hy, hw, hh] = hoja;
  return +(100 * Math.max(0, Math.min(x + w, hx + hw) - Math.max(x, hx)) *
    Math.max(0, Math.min(y + h, hy + hh) - Math.max(y, hy)) / (w * h)).toFixed(1);
}
async function open(browser, url, piel, width, height) {
  const result = await openFlip(browser, {
    url, piel, context: { viewport: { width, height }, serviceWorkers: 'block' }, sceneCamera, carrete: true,
  });
  await require('./lib/harness.cjs').cierraPrimera(result.page);
  if (tema !== 'principal') await result.page.evaluate(t => flipRollo.setTheme(t), tema);
  result.page.setDefaultTimeout(7500);
  await result.page.evaluate(() => document.fonts.ready);
  return result;
}
async function formatGeometry(page) {
  const result = {};
  for (const [w, h] of formats) {
    await page.evaluate(([w, h]) => applyCamAspect(w, h), [w, h]);
    await page.waitForFunction(([w, h]) => _getCurrentAspectId() === w + ':' + h && !cameraRequest, [w, h]);
    await paint(page);
    result[w + ':' + h] = await page.evaluate(geometry);
  }
  await page.evaluate(() => applyCamAspect(4, 3));
  await page.waitForFunction(() => !cameraRequest);
  await paint(page);
  return result;
}
function paint(page) {
  return page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done)))));
}
async function tap(page, selector, result) {
  const onSwipe = (paso) => {
    if (result) {
      result.deslizamientos++;
      result.pasos.push({ deslizamiento: paso });
    }
  };
  if (await page.locator(selector).first().evaluate(n => !!n.closest('[data-cam-tira]'))) {
    await aLaVista(page, selector, { onSwipe, how: conToques(page, result) });
  }
  const receive = await page.waitForFunction(hit, selector, { timeout: 1800 }).catch(async error => {
    const geometry = await page.locator(selector).first().evaluate(n => {
      const r = n.getBoundingClientRect(), clip = n.closest('[data-cam-tira]')?.getBoundingClientRect();
      const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return { caja: r.toJSON(), recorte: clip?.toJSON(), encima: top?.outerHTML.slice(0, 140) };
    });
    throw new Error('El toque no llega a ' + selector + ' · ' + JSON.stringify(geometry), { cause: error });
  });
  const landing = await receive.jsonValue();
  await receive.dispose();
  // El desplazamiento de la página y de cada tira a la vista, antes y después del toque. Una tira
  // que el toque oculta ya no se compara: lo que se mide es que el toque no desliza lo que se ve.
  // Tampoco la tira que el mando tocado gobierna (su aria-controls): una pestaña de familia lleva
  // su tira al principio de esa familia, y eso es su función, no un deslizamiento.
  const scroll = () => page.evaluate(selector => {
    const key = document.querySelector(selector);
    const governed = (key?.getAttribute('aria-controls') || '').split(/\s+/).filter(Boolean)
      .map(id => document.getElementById(id)).filter(Boolean);
    return {
      pagina: [scrollX, scrollY],
      tiras: Object.fromEntries([...document.querySelectorAll('[data-cam-tira]')]
        .filter(row => row.getClientRects().length && !governed.some(node => node.contains(row)))
        .map(row => [row.__pruebaTira ??= (window.__pruebaTiras = (window.__pruebaTiras || 0) + 1), row.scrollLeft])),
    };
  }, selector);
  const before = await scroll();
  await page.touchscreen.tap(...landing.point);
  const after = await scroll();
  const shared = Object.keys(before.tiras).filter(id => id in after.tiras);
  assert.deepEqual({ pagina: after.pagina, tiras: shared.map(id => after.tiras[id]) },
    { pagina: before.pagina, tiras: shared.map(id => before.tiras[id]) }, 'un toque no desliza: ' + selector);
  if (result) {
    result.toques++;
    result.pasos.push({ toque: selector, rotulo: landing.rotulo });
  }
}
async function prepare(page, look) {
  if (!await page.locator('#cameraHome').isVisible()) await aReposo(page);
  const changed = await page.evaluate(({ family, variant }) => {
    if (camFamily !== family) {
      _setCamFamily(family, variant);
      return 'familia';
    }
    if (camVariant !== variant) {
      camVariant = variant;
      _applyCamState();
      return 'variante';
    }
    return null;
  }, look);
  if (changed === 'familia') await esperaBanda(page);
}
const conToques = (page, result) => selector => tap(page, selector, result);
const variantes = (page, result) => abreVariantes(page, conToques(page, result));
const camaras = (page, group, result) => abreCamaras(page, group, conToques(page, result));
async function assertLook(page, look) {
  await page.waitForFunction(({ family, variant }) => camFamily === family && (!variant || camVariant === variant), look, { timeout: 1800 });
}
async function targetsFit(page, selectors) {
  const controls = await page.locator(selectors).filter({ visible: true }).all();
  const outside = [];
  // El barrido de medida recorre cada tira; al acabar, cada tira vuelve a donde estaba para
  // que los recorridos que siguen empiecen donde los dejaría una persona.
  const rows = await page.evaluate(() => [...document.querySelectorAll('[data-cam-tira]')].map(row => row.scrollLeft));
  for (const key of controls) {
    await aLaVista(page, key);
    const failure = await key.evaluate(n => {
      if (n.disabled) return null;
      const r = n.getBoundingClientRect();
      const strip = n.closest('[data-cam-tira]')?.getBoundingClientRect();
      const name = (n.getAttribute('aria-label') || n.textContent).trim();
      if (r.width >= 44 && r.height >= 44 && r.left >= (strip?.left ?? 0) - .6 &&
          r.right <= (strip?.right ?? innerWidth) + .6 && r.top >= 0 && r.bottom <= innerHeight && name) return null;
      return { name, x: r.x, width: r.width, height: r.height };
    });
    if (failure) outside.push(failure);
  }
  await page.evaluate(rows => [...document.querySelectorAll('[data-cam-tira]')].forEach((row, i) => { row.scrollLeft = rows[i]; }), rows);
  assert.deepEqual(outside, [], 'nombre accesible y blanco completo de al menos 44 px');
}
async function adjacent(page, direction) {
  const film = await page.evaluate(() => CAM_FAMILIES[camFamily].porVariante);
  const target = film ? '#display' : current;
  const b = await page.locator(target).boundingBox();
  const x = b.x + b.width * (direction > 0 ? .72 : .28), y = b.y + b.height / 2, dx = -direction * 56;
  await desliza(page, { x, y }, { x: x + dx, y });
}
async function snapshot(page, skin, width, name) {
  if (!captures) return;
  fs.mkdirSync(captures, { recursive: true });
  await page.screenshot({ path: path.join(captures, [skin, width, name].join('-') + '.png'), scale: 'css', animations: 'disabled' });
}

async function measure(browser, piel, width, height) {
  let before;
  if (baseURL) {
    const base = await open(browser, baseURL, piel, width, height);
    try { before = await formatGeometry(base.page); } finally { await base.context.close(); }
  }
  const { page, context, errors } = await open(browser, URL, piel, width, height);
  const out = { motor: ENGINE, piel, pantalla: [width, height], antes: before, cuadros: {}, coberturas: {},
    camaras: [], looks: [], variantes: [], adyacentes: [], filtros: [], atajos: [], mandos: [] };
  try {
    assert.equal(await page.locator('#cameraHome').isVisible(), true, 'la navegación abre de fábrica');
    const inventory = await page.evaluate(() => {
      const cameras = [...document.querySelectorAll('#deckLooks [data-family]')].map(n => ({
        family: n.dataset.family, group: n.dataset.group, variant: n.dataset.variant, nombre: n.querySelector('span').textContent,
      }));
      const looks = cameras.flatMap(camera => CAM_FAMILIES[camera.family].variants
        .filter(v => !v.oculta && (!camera.variant || v.id === camera.variant))
        .map(v => ({ ...camera, variant: v.id, nombre: v.label })));
      const filters = [...document.querySelectorAll('#shellLauncher [data-mode="camara"] [data-module]:not([data-module="cam"])')].map(n => [n.dataset.module, n.textContent]);
      return { cameras, looks, filters, boot: camFamily + ':' + camVariant };
    });
    assert.equal(inventory.cameras.length, 33);
    assert.equal(inventory.looks.length, 71);
    assert.equal(inventory.filters.length, 4);
    const boot = inventory.looks.find(l => idOf(l) === inventory.boot);
    const pixel = inventory.looks.find(l => l.family === 'CONSOLA' && l.variant === 'PIXEL');
    const byFamily = new Map(inventory.cameras.filter(c => !c.variant).map(c => [c.family, inventory.looks.filter(l => l.family === c.family)]));
    const sources = [boot, pixel, inventory.looks.filter(l => l.group === 'film').at(-1), inventory.looks.at(-1)];
    out.cuadros = await formatGeometry(page);
    for (const [format, dims] of Object.entries(out.cuadros)) {
      assert.ok(dims.banda[1] >= dims.visor[1] + dims.visor[3] - 1, 'C4 · la banda toca la imagen');
      const sinTira = dims.mandos - dims.mandosTira;
      assert.ok(sinTira <= 31, 'C4 · mandos a la vista fuera de la tira ' + sinTira);
      assert.ok(dims.mandosTira <= 7 && dims.mandos <= 38, 'C4 · hasta seis fichas más el conmutador de la tira');
      const saved = reference.mandos[width + '-' + piel];
      const index = formats.findIndex(([w, h]) => w + ':' + h === format);
      const floor = reference.cuadro[width + 'x' + height + '-' + piel][index];
      assert.ok(dims.visor.slice(2).every((n, i) => n >= floor[i]), 'C4 · piso v163 ' + format + ' ' + JSON.stringify({ actual: dims.visor.slice(2), floor }));
      assert.ok(dims.aire <= 1, 'C4 · centro vertical ±1 px ' + format + ' ' + dims.aire);
      const base = before?.[format];
      if (format === '4:3') assert.ok(sinTira <= (base ? base.mandos - base.mandosTira : saved), 'C4 · subieron los mandos fuera de la tira');
      const [ancho, alto] = format.split(':').map(Number);
      const cuadro = dims.recuadro;
      const availableWidth = Math.min(cuadro[2], cuadro[3] * ancho / alto);
      const availableHeight = Math.min(cuadro[3], cuadro[2] * alto / ancho);
      assert.ok(dims.visor[2] >= availableWidth - 1 && dims.visor[3] >= availableHeight - 1,
        'C4 · la foto aprovecha toda la retícula dentro del aro: ' + format + ' ' + JSON.stringify(dims));
      if (dims.aro) assert.equal(dims.aro, 7, 'C4 · el aro de INTERFAZ mide 7 px');
    }
    if (width === 395 && height === 741) {
      out.pantallasAltas = {};
      for (const tall of [821, 880]) {
        await page.setViewportSize({ width, height: tall });
        const sizes = out.pantallasAltas[tall] = await formatGeometry(page);
        const floor = reference.cuadro[width + 'x' + tall + '-' + piel];
        for (const [i, [format, dims]] of Object.entries(sizes).entries()) {
          assert.ok(dims.visor.slice(2).every((n, j) => n >= floor[i][j]), 'C4 · piso v163 ' + tall + ' ' + format);
          assert.ok(dims.aire <= 1, 'C4 · centro vertical ±1 px ' + tall + ' ' + format);
        }
      }
      await page.setViewportSize({ width, height });
    }
    if (soloGeometria) {
      for (const [formato, actual] of Object.entries(out.cuadros)) {
        assert.ok(actual.mandos <= before[formato].mandos, formato + ' · la poda no añade mandos');
        assert.deepEqual(actual.visor.slice(2), before[formato].visor.slice(2),
          formato + ' · el ancho y el alto del visor coinciden con la referencia');
      }
      assert.deepEqual(errors, []);
      return { motor: ENGINE, piel, pantalla: [width,height], cuadros: out.cuadros };
    }
    await targetsFit(page, '#cameraHome button, #navCameraToggle');
    const initialBand = await page.locator('#cameraContext').boundingBox();
    assert.equal(await page.locator(previous).isVisible(), false, 'sin cámara anterior');
    await snapshot(page, piel, width, 'inicio');
    await page.evaluate(() => pauseFrames(true));
    async function closeOutside() {
      await page.touchscreen.tap(width / 2, 20);
      assert.equal(await page.locator(sheet).count(), 0, 'la hoja cierra al tocar fuera');
    }
    for (const group of ['film', 'digital', 'custom']) {
      const dims = await page.evaluate(geometry);
      await abreCatalogo(page, group, conToques(page));
      await targetsFit(page, sheet + ' .nav-content button');
      const opened = await page.evaluate(geometry);
      assert.deepEqual(opened.visor, dims.visor, 'C4 · cambiar la hoja no cambia el visor');
      assert.equal(opened.fondo, 'rgba(0, 0, 0, 0)');
      out.coberturas[group] = covered(opened);
      if (group === 'digital') await snapshot(page, piel, width, 'camaras');
      await closeOutside();
    }
    async function chooseCamera(camera, result) {
      await camaras(page, camera.group, result);
      await tap(page, stripTile(camera), result);
      await assertLook(page, camera);
    }
    async function chooseVariant(target, result) {
      await variantes(page, result);
      await tap(page, option(target), result);
      await assertLook(page, target);
    }
    // Cada cámara se mide desde la familia propia y desde otra.
    for (const camera of inventory.cameras) {
      const own = sources.find(l => l.group === camera.group);
      const away = sources.find(l => l.group !== camera.group);
      for (const [type, source] of [['mismaFamilia', own], ['otraFamilia', away]]) {
        await prepare(page, source);
        const r = route(idOf(source), idOf(camera));
        await chooseCamera(camera, r);
        dentroDelTope(type, r);
        out.camaras.push({ ...r, tipo: type });
      }
    }
    for (const source of sources) for (const target of inventory.looks) {
      await prepare(page, source);
      const r = route(idOf(source), idOf(target));
      if (idOf(source) !== idOf(target)) {
        if (source.family === target.family) await chooseVariant(target, r);
        else await chooseCamera(target, r);
      }
      dentroDelTope('cualquierLook', r);
      out.looks.push(r);
    }
    // Abrir «Ver todas» con un contacto y levantarlo sobre una ficha: de PÍXEL FINO a otra cámara del cajón.
    // (v166 · la bandeja: «Ver todas» abre con la ficha de la cámara puesta del cajón —CONSOLA, .nav-last— a la vista, a
    //  la izquierda; el dedo cae en la primera ficha entera que no es ella. Antes era DSi, la primera del cajón, que ahora
    //  queda fuera)
    // (DSi pasa antes por STD y la guarda, para que esa sea la variante que recuerda al volver)
    await prepare(page, boot);
    await page.evaluate(() => saveSettings());
    await prepare(page, pixel);
    assert.equal(await page.evaluate(() => camFamily + ':' + camVariant), idOf(pixel), 'el arrastre sale de PÍXEL FINO');
    const arrastre = route(idOf(pixel), idOf(boot));
    await camaras(page, 'digital', arrastre);
    await aLaVista(page, all, { onSwipe: paso => {
      arrastre.deslizamientos++;
      arrastre.pasos.push({ deslizamiento: paso });
    } });
    const trigger = await page.locator(all).boundingBox();
    const from = { x: trigger.x + trigger.width / 2, y: trigger.y + trigger.height / 2 };
    const openPoint = { x: from.x, y: from.y - 32 };
    await touch(page, 'touchStart', from);
    let dest = openPoint, elegida = null;
    try {
      await touch(page, 'touchMove', openPoint);
      await page.locator(sheet + ' .nav-option.nav-last').waitFor({ timeout: 1800 });
      elegida = await page.evaluate(sheet => {
        const row = document.querySelector(sheet + ' .nav-content'), b = row.getBoundingClientRect();
        const puesta = row.querySelector('.nav-option.nav-last'), p = puesta.getBoundingClientRect();
        const entera = n => { const r = n.getBoundingClientRect(); return r.left >= b.left - .5 && r.right <= b.right + .5; };
        const otra = [...row.querySelectorAll('.nav-option[data-nav-family]:not([data-nav-variant])')].find(n => n !== puesta && entera(n));
        return { puesta: puesta.dataset.navFamily, puestaALaVista: entera(puesta) && p.left <= b.left + .5, family: otra?.dataset.navFamily };
      }, sheet);
      assert.ok(elegida.puesta === 'CONSOLA' && elegida.puestaALaVista && elegida.family, '«Ver todas» abre con la ficha puesta a la vista: ' + JSON.stringify(elegida));
      // (la variante que la app pondrá al elegir esa cámara: la que recuerda —camLastVariants, como _setCamFamily— o, si
      //  no recuerda ninguna, la primera; se lee antes de soltar el dedo)
      elegida.variant = await page.evaluate(f => {
        const list = _getCamFamilyConfig(f).variants;
        return list.find(v => v.id === camLastVariants[f])?.id || list[0]?.id || 'STD';
      }, elegida.family);
      const key = page.locator(sheet + ' .nav-option[data-nav-family="' + elegida.family + '"]:not([data-nav-variant])');
      const box = await key.boundingBox();
      dest = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      assert.ok(await key.evaluate((el, p) => el.contains(document.elementFromPoint(p.x, p.y)), dest));
      await touch(page, 'touchMove', dest);
    } finally { await touch(page, 'touchEnd', dest); }
    arrastre.deslizamientos++;
    arrastre.pasos.push({ deslizamiento: { desde: from, hasta: dest, abre: all } });
    arrastre.hacia = elegida.family;
    await assertLook(page, { family: elegida.family, variant: elegida.variant });
    assert.equal(await page.evaluate(() => camFamily + ':' + camVariant), elegida.family + ':' + elegida.variant, 'el arrastre cambió de PÍXEL FINO a ' + elegida.family + ' con la variante que recuerda');
    assert.equal(await page.locator(sheet).count(), 0, 'el arrastre elige y cierra al levantar el dedo');
    out.atajos.push({ ...arrastre, tipo: 'arrastreVerTodas' });
    await prepare(page, pixel);
    const dims = await page.evaluate(geometry);
    await variantes(page);
    await targetsFit(page, sheet + ' .nav-content button');
    const variantsOpen = await page.evaluate(geometry);
    assert.deepEqual(dims.visor, variantsOpen.visor, 'C4 · hoja de variantes');
    assert.equal(variantsOpen.fondo, 'rgba(0, 0, 0, 0)');
    out.coberturas.variantes = covered(variantsOpen);
    assert.equal(out.coberturas.variantes, 0, 'C4 · la hoja de VIRTUAL tapa el visor');
    await page.evaluate(() => pauseFrames(false));
    await paint(page);
    await snapshot(page, piel, width, 'variantes');
    await closeOutside();
    await page.evaluate(() => pauseFrames(true));

    for (const source of inventory.looks) {
      const others = source.group === 'film' ? inventory.looks.filter(l => l.group === 'film') : byFamily.get(source.family);
      for (const target of others) {
        if (source === target) continue;
        await prepare(page, source);
        const r = route(idOf(source), idOf(target));
        await chooseVariant(target, r);
        dentroDelTope('variante', r);
        out.variantes.push(r);
      }
      if (others.length < 2) {
        await prepare(page, source);
        assert.equal(await page.locator(current).isVisible(), false);
        await abreCatalogo(page, source.group, conToques(page));
        assert.ok(await page.locator(sheet + ' .nav-option').count() > 1, 'C5 · ' + source.nombre);
        await closeOutside();
        continue;
      }
      for (const d of [-1, 1]) {
        await prepare(page, source);
        const target = others[(others.indexOf(source) + others.length + d) % others.length];
        const r = route(idOf(source), idOf(target));
        await adjacent(page, d);
        await assertLook(page, target).catch(async error => {
          const actual = await page.evaluate(() => camFamily + ':' + camVariant);
          throw new Error(r.desde + ' → ' + r.hacia + ' · deslizamiento · quedó ' + actual, { cause: error });
        });
        assert.equal(await page.locator(sheet).count(), 0);
        out.adyacentes.push({ ...r, deslizamientos: 1 });
      }
    }
    assert.equal(out.variantes.length, 496);
    assert.equal(out.adyacentes.length, 132);
    console.error('✓', ENGINE, piel, width, '·', out.camaras.length, 'cámaras,', out.looks.length, 'rutas a looks,', out.variantes.length, 'pares');

    await prepare(page, boot);
    await page.evaluate(() => saveSettings());
    await prepare(page, pixel);
    await page.evaluate(() => saveSettings());
    await chooseCamera({ family: boot.family, group: boot.group }, route(idOf(pixel), idOf(boot)));
    await chooseCamera({ family: pixel.family, group: pixel.group }, route(idOf(boot), pixel.family));
    await assertLook(page, pixel);
    await variantes(page);
    assert.equal(await page.locator(sheet+' [data-nav-variant]').count(), 12);
    await closeOutside();
    assert.equal((await page.locator('#cameraContext').boundingBox()).height, initialBand.height);
    const prev = route(idOf(pixel), idOf(boot));
    await aReposo(page, conToques(page, prev));
    await camaras(page, undefined, prev);
    assert.match(await page.locator(previous).getAttribute('aria-label'), /La anterior.*DSi/i);
    assert.equal(await page.locator(previous).innerText(), 'Anterior');
    await tap(page, previous, prev);
    await assertLook(page, boot);
    dentroDelTope('anterior', prev);
    out.atajos.push(prev);

    const saved = await page.evaluate(() => { flipFavoritos.marcar(true); return flipFavoritos.actual()?.id; });
    assert.ok(saved);
    const mini = '.ges-fav[data-fav=' + JSON.stringify(saved) + ']';
    const auto = inventory.looks.find(l => l.family === 'AUTO03');
    for (const [source, visible] of [[auto, true], [pixel, false]]) {
      await prepare(page, source);
      const r = route(idOf(source), idOf(boot));
      assert.equal(await page.locator('#cameraHome ' + mini).isVisible(), visible, 'miniatura en reposo');
      if (!visible) await abreFavoritos(page, {
        how: conToques(page, r),
        onSwipe: paso => {
          r.deslizamientos++;
          r.pasos.push({ deslizamiento: paso });
        },
      });
      await tap(page, mini, r);
      await assertLook(page, boot);
      const type = visible ? 'favoritoVisible' : 'favoritoEnBanda';
      dentroDelTope(type, r);
      out.atajos.push({ ...r, tipo: type });
    }
    await page.evaluate(() => { flipFavoritos.marcar(false); pauseFrames(false); });
    for (const [filter, label] of inventory.filters) {
      const ida = route(idOf(boot), label), regreso = route(label, idOf(boot));
      await tap(page, '#shellModule', ida);
      await tap(page, filterKey(filter), ida);
      await page.waitForFunction(f => flipShell.module() === f, filter);
      await tap(page, '#shellBack', regreso);
      dentroDelTope('filtroIda', ida);
      dentroDelTope('filtroRegreso', regreso);
      await page.waitForFunction(() => flipShell.module() === 'cam');
      await assertLook(page, boot);
      out.filtros.push({ ida, regreso });
    }
    await tap(page, '#deckShutter');
    await page.waitForFunction(() => document.querySelector('#deckGallery').classList.contains('has-shot'));
    for (const look of inventory.looks) {
      await prepare(page, look);
      await page.waitForFunction(() => !cameraRequest);
      await paint(page);
      const cases = [
        ['CUADRO', '#gesCuadro', () => _getCurrentAspectId(), prior => _getCurrentAspectId() !== prior],
        ['GIRAR', '#deckFlip', () => facingMode, prior => facingMode !== prior],
        ['AJUSTES', '#deckAdjust', () => camEditOpen, prior => camEditOpen !== prior],
        ['CARRETE', '#deckGallery', () => document.querySelector('#shellViewer').classList.contains('is-open'), () => document.querySelector('#shellViewer').classList.contains('is-open')],
        ['FAVORITOS', '.ges-estrella', () => document.querySelector('.ges-estrella').getAttribute('aria-pressed'), prior => document.querySelector('.ges-estrella').getAttribute('aria-pressed') !== prior],
      ];
      for (const [label, selector, state, reached] of cases) {
        const r = route(idOf(look), label);
        if (await page.locator(selector).isDisabled()) {
          out.mandos.push({ ...r, disponible: false });
          continue;
        }
        const start = await page.evaluate(state);
        await tap(page, selector, r);
        await page.waitForFunction(reached, start);
        out.mandos.push(r);
        if (label === 'CUADRO') await page.evaluate(id => applyCamAspect(...id.split(':').map(Number)), start);
        if (label === 'CUADRO' || label === 'GIRAR') {
          await page.waitForFunction(() => !cameraRequest);
          await paint(page);
        }
        if (label === 'AJUSTES') await page.evaluate(() => _toggleCamEdit(false));
        if (label === 'CARRETE') await tap(page, '#viewerClose');
        if (label === 'FAVORITOS') await page.evaluate(() => flipFavoritos.marcar(false));
      }
    }
    // El arrastre de «Ver todas» tiene su propio tope en la tabla. Se afirma al final para no ocultar lo que sigue.
    dentroDelTope('arrastreVerTodas', arrastre);
    assert.deepEqual(errors, []);
    return out;
  } finally { await context.close(); }
}

async function repeatCases(browser) {
  assert.ok(baseURL, 'FLIP_BASE_URL apunta a v144');
  for (let i = 1; i <= repeats; i++) {
    const base = await open(browser, baseURL, 'interfaz', 360, 640);
    try {
      await paint(base.page);
      await tap(base.page, '#deckLooks [data-family="AUTO03"]');
      await base.page.waitForFunction(() => camFamily === 'AUTO03');
      await paint(base.page);
      await tap(base.page, '.si-abrir');
      await base.page.waitForFunction(() => document.body.classList.contains('banda-abierta'));
      await tap(base.page, '#deckVariants [data-variant="FLASH"]');
      await assertLook(base.page, { family: 'AUTO03', variant: 'FLASH' });
    } finally { await base.context.close(); }
    const final = await open(browser, URL, 'objeto', 360, 640);
    try {
      const { page } = final;
      await paint(page);
      await tap(page, '.ges-estrella');
      const fav = await page.evaluate(() => flipFavoritos.actual()?.id);
      assert.ok(fav, 'la estrella guardó DSi');
      await camaras(page, 'custom');
      await tap(page, stripTile({ family: 'CLON' }));
      await assertLook(page, { family: 'CLON', variant: 'NUEVO' });
      await paint(page);
      await tap(page, '#gesCuadro');
      await page.waitForFunction(() => _getCurrentAspectId() === '9:16');
      await paint(page);
      await tap(page, '#gesTira [data-fav=' + JSON.stringify(fav) + ']');
      await assertLook(page, { family: 'DSI', variant: 'STD' });
    } finally { await final.context.close(); }
    console.error('✓', ENGINE, i + '/' + repeats, 'FLASH · CUADRO en CLON · estrella y favorito');
  }
}

async function verifyMemory(browser) {
  const { page, context } = await open(browser, URL, 'interfaz', 395, 741);
  const digital = () => camaras(page, 'digital');
  const select = family => tap(page, stripTile({ family }));
  try {
    await digital();
    await select('CONSOLA');
    await assertLook(page, { family: 'CONSOLA', variant: 'B128' });
    await variantes(page);
    await tap(page, option({ family: 'CONSOLA', variant: 'PIXEL' }));
    await digital();
    await select('DSI');
    await page.reload();
    const enter = page.locator('#btnSplashOriginal');
    if (await enter.isVisible()) await enter.tap();
    await page.waitForFunction(() => vid.videoWidth > 0);
    await digital();
    await select('CONSOLA');
    await assertLook(page, { family: 'CONSOLA', variant: 'PIXEL' });
    await digital();
    await select('DSI');
    // (El dato inválido se escribe al arrancar la página nueva, antes que la app. Escrito en la página vieja, el
    //  guardado diferido de la cámara recién elegida lo pisa unos milisegundos después con lo que hay en memoria.)
    await page.addInitScript(() => {
      try {
        const saved = JSON.parse(localStorage.getItem('flipSettings'));
        if (saved && saved.camLastVariants) { saved.camLastVariants.CONSOLA = 'YA-NO-EXISTE'; localStorage.setItem('flipSettings', JSON.stringify(saved)); }
      } catch (_) {}
    });
    await page.reload();
    if (await enter.isVisible()) await enter.tap();
    await page.waitForFunction(() => vid.videoWidth > 0);
    await digital();
    await select('CONSOLA');
    await assertLook(page, { family: 'CONSOLA', variant: 'B128' });
    console.error('✓', ENGINE, 'última variante después de recargar; dato ausente o inválido vuelve a la primera');
  } finally { await context.close(); }
}

(async () => {
  assert.ok(sizes.length && skins.length && ['principal', 'oscuro'].includes(tema));
  console.error('distancias · ' + ENGINE + ' · ' + screen + ' · tema ' + tema);
  const browser = await launch();
  let failures = 0;
  try {
    if (repeats) await repeatCases(browser);
    else {
      await verifyMemory(browser);
      for (const [w, h] of sizes) for (const skin of skins) {
        try { console.log(JSON.stringify(await measure(browser, skin, w, h))); }
        catch (error) { failures++; console.error(ENGINE, skin, w, error.stack); }
      }
    }
  } finally { await browser.close(); }
  console.error(failures ? 'FAIL · distancias · ' + failures : 'PASS · distancias');
  if (failures) process.exitCode = 1;
})().catch(error => { console.error(error); process.exitCode = 1; });
