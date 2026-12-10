// FLIP_URL=http://127.0.0.1:8795 node tests/tira-camaras.cjs
// Opcionales: FLIP_TIRA_BASE_URL=http://127.0.0.1:8799 y FLIP_TIRA_CAPTURAS=/ruta/a/capturas.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ENGINE, launch, openFlip, pickCamera, abreCamaras, abreVariantes, aReposo, aLaVista, esperaBanda } = require('./lib/harness.cjs');

const reference = process.env.FLIP_TIRA_BASE_URL;
const shots = process.env.FLIP_TIRA_CAPTURAS;
const sceneCamera = { scene: 'roomLit', w: 640, h: 480, fps: 30 };
const viewports = [[360, 640], [395, 741], [640, 360], [741, 395]];
const aspects = [[4, 3], [9, 16], [1, 1], [16, 9]];
const cameras = [['VFD', 'NEON'], ['CONSOLA', 'PIXEL'], ['DSI', 'STD']];

async function measure(page, family, variant, [aw, ah]) {
  const twoBands = await page.locator('#cameraContext').count();
  if (twoBands) await aReposo(page);
  await page.evaluate(([f, v, w, h]) => {
    _setCamFamily(f, v);
    if (_getCurrentAspectId() !== w + ':' + h) applyCamAspect(w, h);
  }, [family, variant, aw, ah]);
  await page.waitForFunction(() => !cameraRequest);
  if (twoBands) {
    await esperaBanda(page);
    await abreCamaras(page);
    await aLaVista(page, '#navStrip [data-strip-family="' + family + '"][aria-pressed="true"]');
  }
  await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done)))));
  return page.evaluate(twoBands => {
    const rect = n => n?.getBoundingClientRect();
    const nodes = [
      '#shellTop', '#navRail', '#deckGroups', '#navStrip', '#deckShutter', '#deckGallery', '#deckModeSwitch', '#deckAdjust', '#deckFlip',
      '#camDeck > .si-banda-cabeza', '#camDeck > .reaccion-teclas', '#camDeck > .consola-paseo',
    ];
    // En vertical el cristal es una pieza entera, incluidas sus franjas de encuadre y color.
    // En horizontal el cristal está al lado de la columna de mandos.
    if (innerWidth <= innerHeight) nodes.push('#osd');
    const bands = [...document.querySelectorAll(nodes.join(','))].flatMap(n => {
      const r = rect(n);
      return r.width && r.height && getComputedStyle(n).visibility === 'visible'
        ? [{ top: r.top, bottom: r.bottom, label: n.id || n.className }] : [];
    }).sort((a, b) => a.top - b.top);
    let bottom = 0, after = 'borde superior';
    const gaps = [];
    for (const band of [...bands, { top: innerHeight, bottom: innerHeight, label: 'borde inferior' }]) {
      if (band.top > bottom) gaps.push({ after, before: band.label, px: +(band.top - bottom).toFixed(2) });
      if (band.bottom > bottom) { bottom = band.bottom; after = band.label; }
    }
    const image = rect(document.getElementById('display'));
    const items = document.querySelector('#navStrip .nav-strip-items');
    if (!items) return { size: [image.width, image.height], gaps };
    const viewport = rect(items);
    const active = [...items.querySelectorAll('[data-strip-family][aria-pressed="true"]')].find(n => {
      const r = rect(n);
      return r.left >= viewport.left - .5 && r.right <= viewport.right + .5;
    }) || items.querySelector('[data-strip-family][aria-pressed="true"]');
    const activeBox = rect(active);
    const buttons = [...document.querySelectorAll('#navStrip button')].filter(n => !n.hidden && rect(n).width);
    const visible = buttons.reduce((n, button) => {
      const b = rect(button);
      return n + Number(button.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)));
    }, 0);
    return {
      size: [image.width, image.height], visible,
      gaps: twoBands ? [{after: 'contexto', before: 'captura',
        px: rect(document.querySelector('.deck-main')).top - rect(document.getElementById('cameraContext')).bottom}] : gaps,
      capacidad: twoBands ? Math.ceil(viewport.width / 52) + 1 : 7,
      active: active?.dataset.stripFamily,
      activeVisible: !!activeBox && activeBox.left >= viewport.left - 0.5 && activeBox.right <= viewport.right + 0.5,
      activePhoto: active && getComputedStyle(active.querySelector('i')).backgroundImage,
      clippedCaptions: [...items.querySelectorAll('.nav-strip-tile > span')].filter(label => {
        const r = rect(label), css = getComputedStyle(label);
        if (!r.width || !r.height || css.visibility !== 'visible') return false;
        const intersects = r.left < viewport.right - .5 && r.right > viewport.left + .5;
        return intersects && (r.left < viewport.left - .5 || r.right > viewport.right + .5);
      }).length,
      minTouch: Math.min(...buttons.map(n => { const b = rect(n); return Math.min(b.width, b.height); })),
      deslizante: items.scrollWidth > items.clientWidth,
      compact: items.closest('#navRail') !== null,
      separateFromImage: viewport.left >= image.right - 0.5 || viewport.top >= image.bottom - 0.5,
    };
  }, twoBands);
}

async function open(browser, url, [width, height], piel, tema) {
  const f = await openFlip(browser, { url, piel, sceneCamera, context: { viewport: { width, height }, serviceWorkers: 'block' } });
  await f.page.evaluate(tema => {
    flipRollo.setTheme(tema);
    flipRest.config({ idle: 1e9 });
  }, tema);
  await f.page.evaluate(() => document.fonts.ready);
  return f;
}

async function photo(page, folder, name) {
  if (!shots) return;
  const dir = path.join(shots, folder);
  fs.mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, name + '.png'), scale: 'css' });
}

async function shortcuts(page) {
  await aReposo(page);
  await page.evaluate(() => _setCamFamily('DSI', 'STD'));
  await esperaBanda(page);
  await abreCamaras(page, 'digital');
  const tira = page.locator('#navStrip');
  const photo = tira.locator('[data-strip-family="DSI"] canvas');
  await photo.waitFor();
  // El mismo sensor virtual cambia de luz. La miniatura debe seguir al visor.
  await page.evaluate(() => { window.__flipSceneCamera.scene = 'flat'; window.__flipSceneCamera.options = { value: 12 }; });
  const matchesVisor = ({ light, sourceOnly }) => {
    const thumb = document.querySelector('[data-strip-family="DSI"] canvas');
    if (!thumb) return false;
    const sample = document.createElement('canvas');
    sample.width = sample.height = 8;
    const ctx = sample.getContext('2d', { willReadFrequently: true });
    const red = source => {
      ctx.drawImage(source, 0, 0, 8, 8);
      const pixels = ctx.getImageData(0, 0, 8, 8).data;
      let total = 0;
      for (let i = 0; i < pixels.length; i += 4) total += pixels[i];
      return total / 64;
    };
    // El tramado DSi cambia si se muestrea a otra escala. Compara ambas imágenes
    // tras el mismo primer escalado que recibe la foto en la pantalla.
    const scaled = document.createElement('canvas');
    scaled.width = thumb.width;
    scaled.height = thumb.height;
    scaled.getContext('2d').drawImage(document.getElementById('display'), 0, 0, scaled.width, scaled.height);
    const onScreen = red(scaled);
    return (light ? onScreen > 60 : onScreen < 25) && (sourceOnly || Math.abs(red(thumb) - onScreen) < 5);
  };
  await page.waitForFunction(matchesVisor, { light: false, sourceOnly: true });
  await aReposo(page);
  await abreCamaras(page, 'digital');
  await page.waitForFunction(matchesVisor, { light: false });
  await page.evaluate(() => { window.__flipSceneCamera.options = { value: 245 }; });
  await page.waitForFunction(matchesVisor, { light: true, sourceOnly: true });
  await aReposo(page);
  await abreCamaras(page, 'digital');
  await page.waitForFunction(matchesVisor, { light: true });
  await page.evaluate(() => { window.__flipSceneCamera.scene = 'roomLit'; window.__flipSceneCamera.options = {}; });
  await tira.locator('[data-strip-family="AUTO03"]:not([data-strip-variant])').tap();
  assert.equal(await page.evaluate(() => camFamily), 'AUTO03', 'una ficha cambia de cámara con un toque');
  assert.equal(await tira.locator('[data-strip-family="AUTO03"]:not([data-strip-variant])').getAttribute('aria-pressed'), 'true');
  await abreVariantes(page, sel => page.locator(sel).first().tap());
  const flash = page.locator('#navPicker [data-nav-variant="FLASH"]');
  assert.match(await flash.locator('i').evaluate(n => getComputedStyle(n).backgroundImage), /look-AUTO03-FLASH\.webp/);
  await flash.tap();
  assert.equal(await page.evaluate(() => camVariant), 'FLASH');
  assert.equal(await tira.locator('[data-strip-family="AUTO03"][data-strip-variant="FLASH"]').getAttribute('aria-pressed'), 'true');
  await pickCamera(page, 'FILM', 'VIVA50');
  const film = tira.locator('[data-strip-family="FILM"][data-strip-variant="VIVA50"]');
  assert.equal(await film.getAttribute('aria-pressed'), 'true');
  await abreCamaras(page);
  assert.ok(await tira.locator('.nav-strip-items').evaluate(n => n.scrollWidth > n.clientWidth), 'la tira se puede deslizar');
  await pickCamera(page, 'CLON');
  const clon = tira.locator('[data-strip-family="CLON"]:not([data-strip-variant])');
  assert.equal(await clon.getAttribute('aria-pressed'), 'true', 'CLON queda marcado en la tira tras elegirlo');
}

async function railsFollowDeck(page) {
  const problems = await page.evaluate(async () => {
    const frames = () => new Promise(done => requestAnimationFrame(() => setTimeout(done, 0)));
    const problems = [];
    for (const [w, h] of [[4, 3], [1, 1]]) {
      applyCamAspect(w, h);
      _setCamFamily('ESCANER', 'CONTINUA');
      for (let i = 0; i < 6; i++) await frames();
      _setCamFamily('TESELA');
      camVariant = 'TEJIDO';
      _applyCamState();
      for (let i = 0; i < 10; i++) {
        await frames();
        const { der, imagen, cristal } = flipGestos.rieles();
        const cruza = der.y < imagen.y + imagen.h - 0.5 && der.y + der.h > imagen.y + 0.5;
        if (cruza || der.y < cristal.y + cristal.h - 0.5 || der.y + der.h > innerHeight + 0.5) {
          problems.push({ cuadro: w + ':' + h, cuadroDeTransicion: i, der, imagen, cristal });
        }
      }
    }
    return problems;
  });
  assert.deepEqual(problems, [], 'el riel de CUADRO acompaña al cristal al ajustar la altura de la tira');
}

(async()=>{
  const browser = await launch();
  let n = 0, maxGap = 0, maxVisible = 0, maxDelta = 0;
  const problems = [];
  try {
    for (const viewport of viewports) for (const piel of ['interfaz', 'objeto']) for (const tema of ['principal', 'oscuro']) {
      const final = await open(browser, undefined, viewport, piel, tema);
      const base = reference && await open(browser, reference, viewport, piel, tema);
      try {
        for (const [f, v] of cameras) for (const aspecto of aspects) {
          const actual = await measure(final.page, f, v, aspecto);
          const donde = [viewport.join('×'), piel, tema, f + ':' + v, aspecto.join(':')].join(' · ');
          const max = Math.max(0, ...actual.gaps.map(g => g.px));
          if (max > 24) problems.push({ donde, franja: actual.gaps.filter(g => g.px > 24) });
          if (!actual.activeVisible || actual.active !== f || !actual.activePhoto?.includes('.webp') || !actual.separateFromImage
            || actual.minTouch < 44 || actual.visible > actual.capacidad || actual.clippedCaptions) problems.push({ donde, tira: actual });
          maxGap = Math.max(maxGap, max);
          maxVisible = Math.max(maxVisible, actual.visible);
          if (base) {
            const antes = await measure(base.page, f, v, aspecto);
            const delta = Math.max(...antes.size.map((x, i) => x - actual.size[i]));
            if (delta > 0.5) problems.push({ donde, visorAnterior: antes.size, visor: actual.size });
            maxDelta = Math.max(maxDelta, delta);
          }
          if (shots && viewport[0] !== 360 && viewport[0] !== 640 && f === 'VFD' && (aspecto[0] === 4 || aspecto[0] === 9)) {
            const name = [piel, tema, viewport.join('x'), aspecto.join('-')].join('-');
            if (base) await photo(base.page, 'antes', name);
            await photo(final.page, 'despues', name);
          }
          n++;
        }
        if (viewport[0] === 395 && tema === 'principal') {
          await shortcuts(final.page);
          if (piel === 'objeto') await railsFollowDeck(final.page);
        }
        if (viewport[0] > viewport[1] && tema === 'principal') {
          await final.page.evaluate(() => _setCamFamily('VFD', 'NEON'));
          await aReposo(final.page);
          await abreCamaras(final.page);
          assert.equal(await final.page.locator('#cameraChoose #navStrip').isVisible(), true);
          await aReposo(final.page);
          await final.page.evaluate(() => _setCamFamily('CONSOLA', 'PIXEL'));
          await esperaBanda(final.page);
          await abreCamaras(final.page);
          assert.equal(await final.page.locator('#cameraChoose #navStrip').isVisible(), true);
        }
        assert.deepEqual(final.errors, [], 'errores de la app');
      } finally {
        await final.context.close();
        if (base) await base.context.close();
      }
    }
    assert.deepEqual(problems, [], 'tira completa o compacta, sin franjas de más de 24 px ni pérdida de visor');
    console.log('PASS · tira de cámaras · ' + ENGINE + ' · ' + n + ' pantallas · franja máxima ' + maxGap
      + ' px · hasta ' + maxVisible + ' mandos de la tira · reducción máxima ' + maxDelta + ' px');
  } finally { await browser.close(); }
})().catch(err=>{ console.error(err); process.exitCode = 1; });
