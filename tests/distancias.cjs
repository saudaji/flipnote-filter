// Navegación de fábrica, con pulsaciones de pantalla. Comparación geométrica opcional con v144:
// FLIP_URL=http://127.0.0.1:8793 FLIP_BASE_URL=http://127.0.0.1:8794 node tests/distancias.cjs
// FLIP_ENGINE=webkit, FLIP_SIZE=360|395, FLIP_PIEL=interfaz|objeto, FLIP_CAPTURAS=<carpeta>
// FLIP_REPETICIONES=10 repite los tres recorridos que fallaron en la medición anterior.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { URL, ENGINE, launch, openFlip } = require('./lib/harness.cjs');

const sizes = [[360, 640], [395, 741]].filter(([w]) => !process.env.FLIP_SIZE || w === +process.env.FLIP_SIZE);
const skins = ['interfaz', 'objeto'].filter(s => !process.env.FLIP_PIEL || s === process.env.FLIP_PIEL);
const baseURL = process.env.FLIP_BASE_URL;
const soloGeometria = process.argv.includes('--geometria');
if (soloGeometria) assert.ok(baseURL, 'Para comparar mandos y visor, define FLIP_BASE_URL');
const captures = process.env.FLIP_CAPTURAS;
const repeats = Number(process.env.FLIP_REPETICIONES || 0);
const sceneCamera = { scene: 'roomLit', w: 640, h: 480, fps: 30 };
const formats = [[4, 3], [9, 16], [1, 1], [16, 9]];
// Referencia v144 medida con la misma escena en Chromium y WebKit. Permite comprobar C4
// aunque el integrador no levante el segundo servidor. El orden es 4:3, 9:16, 1:1, 16:9.
const reference = {
  '360-interfaz': { mandos: 29, cuadro: [[316,237], [169,300], [272,272], [360,202]] },
  '360-objeto':   { mandos: 32, cuadro: [[276,207], [149,266], [232,232], [320,180]] },
  '395-interfaz': { mandos: 31, cuadro: [[395,296], [226,401], [351,351], [395,222]] },
  '395-objeto':   { mandos: 34, cuadro: [[355,266], [206,367], [311,311], [355,199]] },
};
const sheet = '#navPicker[open]';
const current = '#navRail [data-nav-open="variants"]';
const foldedCameras = '#navCameraToggle[aria-expanded="false"]:not([hidden])';
const previous = '#navPicker [data-nav-previous]';
const all = '[data-nav-all]';
const groupKey = id => '#deckGroups [data-nav-open="' + id + '"]';
const filterKey = id => '#shellLauncher [data-module="' + id + '"]';
const stripTile = ({family,variant}) => '[data-strip-family="' + family + '"]' + (variant ? '[data-strip-variant="'+variant+'"]' : '');
const option = ({ family, variant }) => sheet + ' [data-nav-family="' + family + '"]' +
  (variant ? '[data-nav-variant="' + variant + '"]' : '');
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
  const visor = rect('#display'), banda = rect('#navRail') || rect(document.body.dataset.piel === 'objeto' ? '#deckVariants' : '.si-banda-cabeza');
  const hoja = rect('#navPicker[open] .nav-panel');
  const counts = [...document.querySelectorAll('button,[role="button"],input,select,a[href]')].filter(n => {
    const r = n.getBoundingClientRect(), top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return r.width > 0 && r.height > 0 && top && (top === n || n.contains(top) || top.contains(n));
  });
  const aro = parseFloat(getComputedStyle(document.body).getPropertyValue('--si-aro')) || 0;
  return { visor, banda, aro, mandos: counts.length,
    mandosTira: counts.filter(n => n.closest('#navStrip')).length,
    hueco: banda ? +(banda[1] - visor[1] - visor[3]).toFixed(1) : null, hoja,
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
  if (selector.startsWith('[data-strip-family') && !await page.locator(selector).evaluate(n => {
    const box=n.getBoundingClientRect(), row=n.parentElement.getBoundingClientRect();
    return box.left>=row.left-.5 && box.right<=row.right+.5;
  })) {
    await page.locator(selector).scrollIntoViewIfNeeded();
    if (result) result.deslizamientos++;
  }
  const element = await page.waitForFunction(hit, selector, { timeout: 4500 }).catch(async error => {
    const state = await page.evaluate(() => [camFamily, camVariant, document.querySelector('#navPicker[open] .nav-content')?.dataset.view, document.querySelector('#navPicker[open] h2')?.textContent]);
    const target = await page.evaluate(selector => {
      const n = document.querySelector(selector), r = n?.getBoundingClientRect();
      const top = r && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return r ? { caja:[r.x,r.y,r.width,r.height], encima:top?.id || top?.className, viewport:[innerWidth,innerHeight], hoja:document.querySelector('#navPicker .nav-panel')?.scrollHeight } : null;
    }, selector);
    throw new Error('No llegó el toque a ' + selector + ' (' + state.join(', ') + ') ' + JSON.stringify(target), { cause: error });
  });
  const { point, rotulo } = await element.jsonValue();
  await element.dispose();
  if (ENGINE === 'webkit' || selector === current || selector.startsWith('[data-strip-family') || selector.startsWith('#deckGroups ') || selector === '#gesCuadro' || selector.startsWith('#gesTira ')) {
    // El hit-test confirma que el mando está alcanzable. El localizador espera su caja estable.
    const scroll = () => page.evaluate(() => [scrollX, scrollY, document.querySelector('#navPicker .nav-content')?.scrollTop || 0]);
    const before = await scroll();
    await page.locator(selector).tap();
    assert.deepEqual(await scroll(), before, 'un toque no desliza: ' + selector);
  } else await page.touchscreen.tap(...point);
  if (result) {
    result.toques++;
    result.pasos.push({ toque: selector, rotulo });
  }
}
async function prepare(page, look) {
  await page.evaluate(({ family, variant }) => {
    if (camFamily !== family) _setCamFamily(family, variant);
    else if (camVariant !== variant) { camVariant = variant; _applyCamState(); }
  }, look);
}
async function openCamerasForVariants(page, result) {
  // En la pantalla corta, VIRTUAL puede plegar la tira en el siguiente cuadro.
  if (page.viewportSize().height === 640) await paint(page);
  if (await page.locator('#camDeck').getAttribute('data-visor') !== 'plegado') return 0;
  await tap(page, foldedCameras, result);
  await page.locator('#navCameraToggle[aria-expanded="true"]').waitFor();
  return 1;
}
async function assertLook(page, look) {
  await page.waitForFunction(({ family, variant }) => camFamily === family && (!variant || camVariant === variant), look, { timeout: 1800 });
  const selected = await page.evaluate(() => [camFamily, camVariant]);
  assert.equal(selected[0], look.family);
  if (look.variant) assert.equal(selected[1], look.variant);
}
async function targetsFit(page, selectors) {
  const missing = await page.evaluate(selectors => [...document.querySelectorAll(selectors)]
    .filter(n => n.getClientRects().length && !n.disabled)
    .filter(n => {
      const r = n.getBoundingClientRect();
      return r.width < 44 || r.height < 44 || r.x < -1 || r.right > innerWidth + 1 ||
        !(n.getAttribute('aria-label') || n.textContent).trim();
    }).map(n => ({ texto: n.textContent.trim(), w: n.offsetWidth, h: n.offsetHeight })), selectors);
  assert.deepEqual(missing, [], 'nombre accesible y blanco de al menos 44 px');
}
async function adjacent(page, cdp, direction) {
  await paint(page);
  const target = await page.locator(current).isVisible() ? current : all;
  const b = await page.locator(target).boundingBox();
  const x = b.x + b.width * (direction > 0 ? .72 : .28), y = b.y + b.height / 2, dx = -direction * 56;
  if (cdp) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 4; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * i / 4, y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    // Playwright solo expone tap en WebKit. Su puntero de escritorio a veces
    // envía un clientX fuera del viewport en el tamaño chico. Para la lógica
    // del arrastre enviamos el par de eventos de puntero de una sola vez.
    await page.locator(target).evaluate((key, { x, y, dx }) => {
      const pointer = { bubbles: true, pointerId: 23, pointerType: 'touch', isPrimary: true, button: 0, clientY: y };
      key.dispatchEvent(new PointerEvent('pointerdown', { ...pointer, clientX: x, buttons: 1 }));
      key.dispatchEvent(new PointerEvent('pointerup', { ...pointer, clientX: x + dx, buttons: 0 }));
    }, { x, y, dx });
  }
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
  const cdp = ENGINE === 'chromium' ? await context.newCDPSession(page) : null;
  const out = { motor: ENGINE, piel, pantalla: [width, height], antes: before, cuadros: {}, coberturas: {},
    camaras: [], looks: [], variantes: [], adyacentes: [], filtros: [], atajos: [], mandos: [] };
  try {
    assert.equal(await page.locator('#navRail').isVisible(), true, 'la navegación abre de fábrica');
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
      const saved = reference[width + '-' + piel];
      const base = before?.[format];
      if (format === '4:3') assert.ok(sinTira <= (base ? base.mandos - base.mandosTira : saved.mandos), 'C4 · subieron los mandos fuera de la tira');
      const minimum = before?.[format].visor.slice(2) || saved.cuadro[formats.findIndex(([w, h]) => w + ':' + h === format)];
      const introdujoAro = dims.aro === 7 && !base?.aro;
      const reserva = introdujoAro ? 14 : 0;
      const [ancho, alto] = format.split(':').map(Number);
      const cambioAncho = reserva * Math.max(1, ancho / alto);
      const cambioAlto = reserva * Math.max(1, alto / ancho);
      assert.ok(dims.visor[2] >= minimum[0] - cambioAncho - 1 && dims.visor[3] >= minimum[1] - cambioAlto - 1,
        'C4 · encogió el visor más allá del espacio del aro ' + format);
      if (dims.aro) assert.equal(dims.aro, 7, 'C4 · el aro de INTERFAZ mide 7 px');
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
    await targetsFit(page, '#navRail > button, #deckGroups [data-group]');
    const initialBand = await page.locator('#navRail').boundingBox();
    assert.equal(await page.locator(previous).isVisible(), false, 'sin cámara anterior');
    await snapshot(page, piel, width, 'inicio');
    await page.evaluate(() => pauseFrames(true));
    async function closeOutside() {
      await page.touchscreen.tap(width / 2, 20);
      assert.equal(await page.locator(sheet).count(), 0, 'la hoja cierra al tocar fuera');
    }
    for (const group of ['film', 'digital', 'custom']) {
      const dims = await page.evaluate(geometry);
      await tap(page, groupKey(group));
      await tap(page, all);
      await targetsFit(page, sheet + ' .nav-grid button');
      const opened = await page.evaluate(geometry);
      assert.deepEqual(opened.visor, dims.visor, 'C4 · cambiar la hoja no cambia el visor');
      assert.equal(opened.fondo, 'rgba(0, 0, 0, 0)');
      out.coberturas[group] = covered(opened);
      if (group === 'digital') await snapshot(page, piel, width, 'camaras');
      await closeOutside();
    }
    async function chooseCamera(camera, result) {
      // Con la tira plegada (pantalla corta), «Cámaras» la despliega: un toque más, como en Variantes.
      const extra = await openCamerasForVariants(page, result);
      if (await page.locator(groupKey(camera.group)).getAttribute('aria-selected') !== 'true') await tap(page, groupKey(camera.group), result);
      await tap(page, stripTile(camera), result);
      await assertLook(page, camera);
      return extra;
    }
    async function chooseVariant(target, result) {
      const extra = await openCamerasForVariants(page, result);
      await tap(page, target.group === 'film' ? all : current, result);
      await tap(page, option(target), result);
      await assertLook(page, target);
      return extra;
    }
    for (const camera of inventory.cameras) {
      await prepare(page, boot);
      const r = route(idOf(boot), idOf(camera));
      const extra = await chooseCamera(camera, r);
      assert.ok(r.toques <= 2 + extra && r.deslizamientos <= 1, 'C2 · ' + r.hacia);
      out.camaras.push(r);
    }
    for (const source of sources) for (const target of inventory.looks) {
      await prepare(page, source);
      const r = route(idOf(source), idOf(target));
      let extra = 0;
      if (idOf(source) !== idOf(target)) {
        if (source.family === target.family) extra = await chooseVariant(target, r);
        else if (target.group === 'film') extra = await chooseCamera(target, r);
        else if (byFamily.get(target.family).length === 1) {
          extra = await chooseCamera({ family: target.family, group: target.group }, r);
          await assertLook(page, target);
        }
        else {
          extra = await openCamerasForVariants(page, r);
          await tap(page, groupKey(target.group), r);
          const key = page.locator(all);
          const box = await key.boundingBox(), x = box.x + box.width/2, y = box.y + box.height/2;
          if (cdp) {
            await cdp.send('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:[{x,y}]});
            await cdp.send('Input.dispatchTouchEvent', {type:'touchMove',touchPoints:[{x,y:y-32}]});
          } else { await page.mouse.move(x,y); await page.mouse.down(); await page.mouse.move(x,y-32,{steps:4}); }
          const card = page.locator(option({family:target.family}));
          await card.waitFor();
          const dest = await card.boundingBox();
          const endpoint = {x:dest.x+dest.width/2,y:dest.y+dest.height/2};
          if (cdp) {
            await cdp.send('Input.dispatchTouchEvent', {type:'touchMove',touchPoints:[endpoint]});
            await cdp.send('Input.dispatchTouchEvent', {type:'touchEnd',touchPoints:[]});
          } else { await page.mouse.move(endpoint.x,endpoint.y,{steps:4}); await page.mouse.up(); }
          r.deslizamientos++;
          await assertLook(page,{family:target.family});
          extra = Math.max(extra, await openCamerasForVariants(page, r));
          await tap(page, current, r);
          await tap(page, option(target), r);
          await assertLook(page, target);
        }
      }
      assert.ok(r.toques <= 3 + extra && r.deslizamientos <= 1, 'C3 · ' + r.desde + ' a ' + r.hacia);
      out.looks.push(r);
    }
    await prepare(page, pixel);
    await openCamerasForVariants(page);
    const dims = await page.evaluate(geometry);
    await tap(page, current);
    await targetsFit(page, sheet + ' .nav-grid button');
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
        const extra = await chooseVariant(target, r);
        assert.ok(r.toques <= 2 + extra && r.deslizamientos === 0, 'C1 · ' + r.desde + ' a ' + r.hacia);
        out.variantes.push(r);
      }
      if (others.length < 2) {
        await prepare(page, source);
        assert.equal(await page.locator(current).isVisible(), false);
        await openCamerasForVariants(page);
        await tap(page, all);
        assert.ok(await page.locator(sheet + ' .nav-option').count() > 1, 'C5 · ' + source.nombre);
        await closeOutside();
        continue;
      }
      for (const d of [-1, 1]) {
        await prepare(page, source);
        const target = others[(others.indexOf(source) + others.length + d) % others.length];
        const r = route(idOf(source), idOf(target));
        await openCamerasForVariants(page, r);
        await adjacent(page, cdp, d);
        await assertLook(page, target);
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
    await openCamerasForVariants(page);
    await tap(page, current);
    assert.equal(await page.locator(sheet+' [data-nav-variant]').count(), 12);
    await closeOutside();
    assert.equal((await page.locator('#navRail').boundingBox()).height, initialBand.height);
    const prev = route(idOf(pixel), idOf(boot));
    await tap(page, all, prev);
    assert.match(await page.locator(previous).innerText(), /La anterior.*DSi/i);
    await tap(page, previous, prev);
    await assertLook(page, boot);
    assert.equal(prev.toques, 2);
    out.atajos.push(prev);

    const saved = await page.evaluate(() => { flipFavoritos.marcar(true); return flipFavoritos.actual()?.id; });
    assert.ok(saved);
    await prepare(page, pixel);
    const fav = route(idOf(pixel), idOf(boot));
    await tap(page, '#gesTira [data-fav=' + JSON.stringify(saved) + ']', fav);
    await assertLook(page, boot);
    assert.equal(fav.toques, 1);
    out.atajos.push(fav);
    await page.evaluate(() => { flipFavoritos.marcar(false); pauseFrames(false); });
    for (const [filter, label] of inventory.filters) {
      const ida = route(idOf(boot), label), regreso = route(label, idOf(boot));
      await tap(page, '#shellModule', ida);
      await tap(page, filterKey(filter), ida);
      await page.waitForFunction(f => flipShell.module() === f, filter);
      await tap(page, '#shellBack', regreso);
      assert.equal(ida.toques,2);assert.equal(regreso.toques,1);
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
      await tap(page, groupKey('custom'));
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
  const digital = () => page.locator(groupKey('digital')).tap();
  const select = family => page.locator(stripTile({ family })).tap();
  try {
    await digital();
    await select('CONSOLA');
    await assertLook(page, { family: 'CONSOLA', variant: 'B128' });
    await page.locator(current).tap();
    await page.locator(option({ family: 'CONSOLA', variant: 'PIXEL' })).tap();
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
  assert.ok(sizes.length && skins.length);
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
