// FLIP_URL=http://127.0.0.1:8795 FLIP_ENGINE=webkit node tests/remates.cjs
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { URL, ENGINE, launch, openFlip, pickCamera, abreCamaras, abreCatalogo, abreVariantes, aReposo, aLaVista, esperaBanda } = require('./lib/harness.cjs');
require('./lib/harness.cjs').BASE = true;   // mide la capa base, debajo de los estilos

const sceneCamera = { scene: 'roomLit', w: 640, h: 480, fps: 30 };
const oldNames = /\b(?:flip(?:note)|game\s*boy|w[m]p(?:\s+blue)?|b&w|amber(?:\s+crt)?|lo-fi|sono\s+red|ascii\s+blue|tel[eé]fonos?)\b|flip camera/iu;
const oldAscii = /\b(?:classic|typo|density|font|set|ink|tint|blocks|min|paper|default|reset|clean|sketch|cyber|ghost)\b|\p{Extended_Pictographic}/iu;
const band = '#shellModuleName,#cameraFamily [data-group] span,#navCameraToggle svg,#navRail button svg,#navPicker .nav-option > span,#navPicker .nav-option:not(:has(span)),.nav-strip-tile > span,.cam-mode-labels > span,#deckAdjust svg,#deckFlip svg';
const launcher = '#shellLauncher .launcher-card strong,#shellLauncher .launcher-sub,#launcherClose svg';
const paint = page => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
// Deslizamientos medidos en 395 × 741 para llegar desde el reposo a DSi y a OSCAM por «Ver todas».
const TOPE_DESLIZAR_DSI = 1, TOPE_DESLIZAR_OSCAM = 2;
// El rótulo a la vista de la tecla de variantes en cada pantalla. Se afirma al final de la prueba
// para que su falta no oculte las demás comprobaciones.
const rotulosVariantes = {};
// Toca como una persona: lo que queda fuera de su tira llega deslizando, y cada deslizamiento se cuenta.
const tocaContando = (page, gestos) => async sel => {
  const key = await aLaVista(page, sel, { onSwipe: () => { gestos.deslizamientos = (gestos.deslizamientos || 0) + 1; } });
  await key.tap();
  gestos.toques = (gestos.toques || 0) + 1;
};

async function checkNames(page) {
  const [labels, ascii] = await page.evaluate(() => {
    const caption = node => [node.textContent, ...['aria-label', 'title', 'alt'].map(attr => node.getAttribute(attr))].filter(Boolean);
    const labels = [...document.querySelectorAll('#modulePicker option,#camFamilyTray button,#btnUpFlip,#btnFlip,#gesColor button')].flatMap(caption);
    const ascii = [...document.querySelectorAll('#asciiPanel button,#asciiPanel span,#asciiPanel option,#asciiPanel label,#asciiPanel [aria-label],#asciiPanel [title],#typoHelperCopy,#pythonSection .py-header')].flatMap(caption);
    return [labels, ascii];
  });
  const snapshot = await page.locator('body').ariaSnapshot();
  const text = await page.locator('body').innerText();
  // El ajuste de audio LO-FI conserva su nombre. La muestra de color sí se llama «Suave».
  const visible = [...snapshot.split('\n'), ...text.split('\n')].filter(line => !/^(?:- button ")?LO-FI"?\s*(?:\[.*\])?$/u.test(line.trim()));
  const obsolete = [...labels, ...visible].filter(label => oldNames.test(label));
  assert.deepEqual(obsolete, [], 'quedaron nombres viejos en los textos o etiquetas');
  assert.deepEqual(ascii.filter(label => oldAscii.test(label)), [], 'quedaron textos en inglés o emoji en ASCII');
}

async function hitAreas(page) {
  return page.evaluate(() => {
    const root = '#shellTop,#camDeck,#cameraGate,#palettes,.ges-capa';
    const controls = 'button,input:not([type="hidden"]),select,a[href],[role="button"],[role="option"],[role="switch"]';
    const nodes = new Set([...document.querySelectorAll(root)].flatMap(node => [...node.querySelectorAll(controls)]));
    const failures = [];
    let count = 0;
    for (const node of nodes) {
      const r = node.getBoundingClientRect();
      const x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2;
      const hits = (px, py) => node.contains(document.elementFromPoint(px, py));
      if (node.disabled || !r.width || !r.height || !hits(x, y)) continue;
      count++;
      const clipped = node.closest('[data-cam-tira],.ges-muestras,.ges-propios,.ges-favs');
      const c = clipped?.getBoundingClientRect();
      const fullyExposed = !c || (r.left >= c.left - .1 && r.right <= c.right + .1 && r.top >= c.top - .1 && r.bottom <= c.bottom + .1);
      const reaching = [[x - 20.9, y], [x + 20.9, y], [x, y - 20.9], [x, y + 20.9]];
      if (r.width < 43.99 || r.height < 43.99 || (fullyExposed && !reaching.every(([px, py]) => hits(px, py)))) {
        const blocked = reaching.filter(([px, py]) => !hits(px, py)).map(([px, py]) => {
          const top = document.elementFromPoint(px, py);
          return [px, py, top?.closest('button')?.id || top?.id || top?.tagName];
        });
        failures.push([node.id || node.getAttribute('aria-label') || node.textContent.trim(), r.width, r.height, blocked]);
      }
    }
    return { count, failures };
  });
}

async function contrast(page, selectors = band) {
  const targets = page.locator(selectors);
  const labels = async () => targets.evaluateAll(nodes => nodes.flatMap((node, index) => {
    const r = node.getBoundingClientRect();
    if (!r.width || !r.height || getComputedStyle(node).visibility === 'hidden') return [];
    const range = document.createRange();
    range.selectNodeContents(node);
    const text = range.getBoundingClientRect();
    const rect = text.width ? text : r;
    const button = node.closest('button');
    const box = node.closest('[data-cam-tira]')?.getBoundingClientRect();
    const x = (rect.left + rect.right) / 2, y = (rect.top + rect.bottom) / 2;
    return [{
      index, label: node.textContent.trim() || node.id || button?.id,
      x: Math.round(x), y: Math.round(y),
      color: getComputedStyle(node).color,
      outOfStrip: !!box && (rect.left < box.left || rect.right > box.right),
      visible: !button || button.contains(document.elementFromPoint(x, y)),
    }];
  }));
  const missing = new Set((await labels()).map(n => n.index));
  const results = [];
  while (missing.size) {
    const current = (await labels()).filter(n => missing.has(n.index) && !n.outOfStrip);
    if (!current.length) throw new Error('No hay rótulos alcanzables para medir contraste');
    results.push(...await contrastPoints(page, selectors, current));
    for (const { index } of current) missing.delete(index);
    if (missing.size) await aLaVista(page, targets.nth(missing.values().next().value));
  }
  return results;
}

async function contrastPoints(page, selectors, labels) {
  // La captura deja visibles fondo, degradados y texturas de nueve cortes y esconde solo tinta e iconos.
  const css = selectors.split(',').map(selector => selector + ':not(svg)').join(',');
  const icons = selectors.split(',').filter(selector => selector.endsWith(' svg')).join(',');
  const png = await page.screenshot({ scale: 'css', style: css + ' { -webkit-text-fill-color: transparent !important; text-shadow: none !important; } ' + icons + ' { opacity: 0 !important; }' });
  return page.evaluate(async ({ data, labels }) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + data;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(image, 0, 0);
    const luminance = rgb => rgb.slice(0, 3).map(v => {
      v /= 255;
      return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
    }).reduce((sum, n, i) => sum + n * [.2126, .7152, .0722][i], 0);
    return labels.map(({ label, x, y, color, visible }) => {
      if (!visible) return { label, ratio: 0 };
      const pixels = ctx.getImageData(x - 2, y - 2, 5, 5).data;
      const bg = [0, 1, 2].map(i => pixels.filter((_, p) => p % 4 === i).sort()[12]);
      const rgba = color.match(/[\d.]+/g).map(Number);
      const fg = bg.map((b, i) => rgba[i] * (rgba[3] ?? 1) + b * (1 - (rgba[3] ?? 1)));
      const [lo, hi] = [luminance(fg), luminance(bg)].sort((a, b) => a - b);
      return { label, ratio: (hi + .05) / (lo + .05) };
    });
  }, { data: png.toString('base64'), labels });
}

async function checkTheme(page, piel) {
  if (piel === 'interfaz') await page.waitForFunction(() => document.body.classList.contains('si-bordes-listos'));
  await page.evaluate(() => flipGrano.set(false));
  for (const theme of ['oscuro', 'principal']) {
    await page.locator('#shellModule').click();
    await page.waitForFunction(() => getComputedStyle(document.getElementById('shellLauncher')).opacity === '1');
    await page.evaluate(() => {
      // Aísla el primer pintado del trabajo diferido. La app sigue usando su ruta normal de cambio de tema.
      const idle = window.requestIdleCallback;
      const queue = [];
      window.requestIdleCallback = (callback, options) => queue.push([callback, options]);
      window.__retomaBordes = () => {
        window.requestIdleCallback = idle;
        for (const [callback, options] of queue) {
          if (idle) idle(callback, options);
          else setTimeout(callback, 16);
        }
      };
      flipRollo.setTheme(document.body.dataset.tema === 'oscuro' ? 'principal' : 'oscuro');
    });
    await paint(page);
    if (piel === 'interfaz') {
      const ratios = await contrast(page, launcher);
      // (estudio-uno: cuatro piezas menos en el lanzador —las teclas CAPAS, FUSIÓN e IDENTIDAD y la tarjeta ESTAMPILLAS se retiraron—;
      //  se miden 4 nombres de tarjeta, 7 variantes; la apariencia va en su hoja desde la v175: 11)
      assert.ok(ratios.length >= 11, 'se midieron los nombres y el cierre del lanzador: ' + JSON.stringify(ratios.map(r => r.label)));
      assert.deepEqual(ratios.filter(item => item.ratio < 4.5), [], 'lanzador abierto durante el cambio a ' + theme);
      const animadas = await page.locator(launcher).evaluateAll(nodes => nodes.filter(n => {
        const prop = getComputedStyle(n.closest('button') || n).transitionProperty;
        return /(^|, )(color|background(-color)?|all)(, |$)/.test(prop);
      }).map(n => n.textContent.trim() || 'cerrar'));
      assert.deepEqual(animadas, [], 'la tinta y el fondo del lanzador cambian juntos');
      console.log('INTERFAZ · lanzador abierto · ' + theme + ' · contraste mínimo ' + Math.min(...ratios.map(item => item.ratio)).toFixed(2));
    }
    await page.locator('#launcherClose').click();
    await page.locator('#shellLauncher').waitFor({ state: 'hidden' });
    await paint(page);
    const state = await page.evaluate(() => [document.body.dataset.tema, document.body.classList.contains('si-bordes-listos')]);
    const first = await contrast(page);
    await abreCamaras(page, 'digital');
    first.push(...await contrast(page));
    await abreCatalogo(page, 'digital');
    first.push(...await contrast(page));
    await aReposo(page);
    assert.ok(first.length >= 12, 'muestra de contraste incompleta');
    assert.deepEqual(first.filter(item => item.ratio < 4.5), [], piel + ' · primer pintado en ' + theme);
    assert.equal(state[0], theme);
    if (piel === 'interfaz') assert.equal(state[1], false, 'los bordes viejos ya no se pintan');
    await page.evaluate(() => window.__retomaBordes());
    if (piel === 'interfaz') {
      await page.waitForFunction(() => document.body.classList.contains('si-bordes-listos'));
      const stable = await contrast(page);
      assert.deepEqual(stable.filter(item => item.ratio < 4.5), [], piel + ' · bordes listos en ' + theme);
    }
    console.log(piel + ' · ' + theme + ' · contraste inmediato mínimo ' + Math.min(...first.map(item => item.ratio)).toFixed(2));
  }
}

async function checkFilmingLayout(page) {
  await pickCamera(page, 'FILM', 'VIVA50');
  await page.evaluate(() => applyCamAspect(4, 3));
  await paint(page);
  await esperaBanda(page);
  const antes = await page.evaluate(() => {
    const r = selector => document.querySelector(selector).getBoundingClientRect();
    const context = r('#cameraContext'), main = r('#camDeck .deck-main'), glass = r('#osd');
    return { espacios: [context.top - glass.bottom, main.top - context.bottom, innerHeight - main.bottom], visor: r('#display').toJSON() };
  });
  const { espacios } = antes;
  assert.ok(espacios.every(n => n >= 0) && Math.max(...espacios) <= 24,
    'la tira ocupa el espacio entre el visor y el disparador en 4:3: ' + espacios);
  await abreCatalogo(page, 'digital', tocaContando(page, {}));
  const abierto = await page.evaluate(() => {
    const rect = selector => document.querySelector(selector).getBoundingClientRect();
    const row = document.querySelector('#navStrip .nav-strip-items');
    const band = rect('#cameraContext'), hoja = rect('#navStrip'), back = rect('#navCameraToggle');
    const fichas = [...row.querySelectorAll('[data-strip-family]:not([data-nav-previous])')].map(card => {
      const cam = card.getBoundingClientRect(), foto = card.querySelector('i').getBoundingClientRect();
      return { cam: [cam.width, cam.height], foto: [foto.width, foto.height],
        count: !!card.querySelector('[data-nav-variants]'), dentro: cam.height >= 44 && cam.width >= 44 };
    });
    return { parte: hoja.top > back.top + .5 && hoja.top < back.bottom - .5,
      cabe: row.scrollHeight <= row.clientHeight + 1 && hoja.top >= band.top - .5 && hoja.bottom <= band.bottom + .5,
      visor: rect('#display').toJSON(), fichas };
  });
  assert.equal(abierto.parte, false, 'el canto de DIGITAL queda fuera de la tecla de regreso');
  assert.equal(abierto.cabe, true, 'el catálogo cabe verticalmente en su banda');
  assert.deepEqual(abierto.visor, antes.visor, 'el catálogo conserva el cuadro del visor');
  const [primera] = abierto.fichas;
  assert.ok(abierto.fichas.length === 15 && abierto.fichas.every(f => !f.count), 'DIGITAL conserva las 15 fichas, cada una con un solo blanco');
  for (const [i, ficha] of abierto.fichas.entries()) {
    for (const parte of ['cam', 'foto']) {
      assert.ok(ficha[parte].every((n, j) => Math.abs(n - primera[parte][j]) <= .5), 'todas las fichas y fotos son del mismo tamaño');
    }
    const card = await aLaVista(page, page.locator('#navStrip [data-strip-family]:not([data-nav-previous])').nth(i));
    assert.ok(ficha.dentro && await card.evaluate(el => {
      const r = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }), 'la ficha completa tiene una zona de toque de 44 px en la tira');
  }
  await tocaContando(page, {})('#navStrip [data-strip-family="DSI"]:not([data-nav-previous])');
  await aReposo(page);
  assert.equal(await page.locator('#cameraVersions [data-version]').count(), 2, 'STD y LGCY a la vista en la banda');
  // Desde el reposo: Cámaras (abre con todas) y la ficha. Los deslizamientos para alcanzarlas se cuentan.
  const recorridos = {};
  for (const [familia, toques, deslizamientos] of [['DSI', 2, 0], ['OSCAM', 2, 0]]) {
    const gestos = recorridos[familia] = { toques: 0, deslizamientos: 0 };
    const toca = tocaContando(page, gestos);
    await abreCatalogo(page, 'digital', toca);
    await toca('#navStrip [data-strip-family="' + familia + '"]:not([data-nav-previous])');
    assert.equal(await page.evaluate(() => camFamily), familia, 'la ficha abre la cámara de un toque');
    assert.ok(gestos.toques <= toques && gestos.deslizamientos <= deslizamientos, familia + ' desde el reposo: ' + JSON.stringify(gestos));
  }
  console.log('INTERFAZ · DIGITAL uniforme, ' + abierto.fichas.length + ' fichas · huecos ' + espacios.map(n => n.toFixed(1)).join('/') + ' · ' + JSON.stringify(recorridos));
}

async function checkPixelAndAccents(page) {
  await pickCamera(page, 'CONSOLA', 'PIXEL');
  await abreVariantes(page, tocaContando(page, {}));
  const row = page.locator('#navPicker .si-pixel');
  const chips = row.locator('.si-chip');
  const pixel = [];
  for (let i = 0; i < await chips.count(); i++) {
    const chip = await aLaVista(page, chips.nth(i));
    pixel.push(await chip.evaluate(n => {
    const css = getComputedStyle(n), spot = n.querySelector('i'), input = n.querySelector('input');
    const { x, y, width, height } = n.getBoundingClientRect();
    return { name: n.textContent.trim(), font: css.font, background: css.backgroundColor, height, width,
      touch: n.contains(document.elementFromPoint(x + width / 2, y + height / 2)),
      spot: spot && getComputedStyle(spot).borderTopLeftRadius, opacity: input && Number(getComputedStyle(input).opacity) };
    }));
  }
  const texto = pixel.find(p => p.name === 'TEXTO'), firma = pixel.find(p => p.name === 'FIRMA'), primera = pixel.find(p => p.name === 'ARCHIVO');
  for (const [ficha, nombre] of [[texto, 'TEXTO'], [firma, 'FIRMA']]) {
    assert.deepEqual(ficha, { ...ficha, name: nombre, font: primera.font, background: primera.background, spot: '50%', touch: true },
      nombre + ' tiene el mismo aspecto que el resto de la hoja');
    assert.ok(ficha.height >= 44 && ficha.width >= 44 && ficha.opacity < 0.01, nombre + ' · muestra de FLIP encima del selector de color');
  }
  const colors = row.locator('input[type="color"]');
  await colors.nth(0).fill('#c83b2a');
  await colors.nth(1).fill('#2a78c8');
  const swatches = await row.locator('.pixel-tinta i').evaluateAll(nodes => nodes.map(n => getComputedStyle(n).backgroundColor));
  assert.deepEqual(swatches, ['rgb(200, 59, 42)', 'rgb(42, 120, 200)']);
  await page.keyboard.press('Escape');

  for (const [variant, label] of [['PIXEL', 'PÍXEL FINO'], ['TAQUERIA', 'TAQUERÍA']]) {
    await pickCamera(page, 'CONSOLA', variant);
    await paint(page);
    const ink = await page.locator('#lcdLook').evaluate(n => {
      const short = n.classList.contains('ges-corto');
      const label = short ? n.dataset.corto : n.textContent.split(' · ').at(-1);
      const css = getComputedStyle(n, short ? '::after' : null);
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      ctx.font = css.fontWeight + ' ' + css.fontSize + ' ' + css.fontFamily;
      const plain = ctx.measureText(label.normalize('NFD').replace(/\p{M}/gu, ''));
      const accented = ctx.measureText(label);
      return { label, size: parseFloat(css.fontSize), weight: Number(css.fontWeight),
        accent: accented.actualBoundingBoxAscent - plain.actualBoundingBoxAscent };
    });
    assert.equal(ink.label, label, 'la pantallita conserva el acento incluso cuando acorta el nombre');
    assert.ok(ink.size >= 9.5 && ink.weight >= 900 && ink.accent > 0, 'Doto pinta el acento reforzado: ' + JSON.stringify(ink));
  }
  console.log('OBJETO · muestras de PÍXEL FINO y acentos de la pantallita');
}

async function camera(browser, piel, width, height) {
  const { context, page, errors } = await openFlip(browser, {
    piel, boot: false, carrete: true, desktop: width > 600, sceneCamera,
    context: { viewport: { width, height }, deviceScaleFactor: 1, serviceWorkers: 'block' },
  });
  try {
    await page.evaluate(() => {
      const current = JSON.parse(localStorage.getItem('flipSettings') || '{}');
      localStorage.setItem('flipSettings', JSON.stringify({
        ...current, activePal: 8, asciiActivePal: 1, uploadActivePal: 5, vfdActivePal: 3, typoPaletteKey: 'blocks',
      }));
    });
    await page.reload();
    await page.locator('#btnSplashOriginal').click();
    await page.waitForFunction(() => vid.videoWidth > 0);
    await page.evaluate(() => document.fonts.ready);
    await paint(page);
    assert.deepEqual(await page.evaluate(() => [activePal, asciiActivePal, uploadActivePal, vfdActivePal, typoPaletteKey]), [8, 1, 5, 3, 'blocks']);
    assert.equal(await page.locator('.ges-muestra.is-on').getAttribute('aria-label'), 'Color Azul reproductor');
    await page.evaluate(() => _setCamFamily('VFD', 'STD'));
    await paint(page);
    const title = page.locator('#navRail [data-nav-open="variants"]');
    // En dos bandas la tecla de variantes es un icono: se afirma entero, dentro de una tecla de 44 × 44, y sin texto suelto.
    rotulosVariantes[piel + ' ' + width + '×' + height] = await title.evaluate(n => {
      const i = n.querySelector('svg')?.getBoundingClientRect(), b = n.getBoundingClientRect();
      const entero = !!i && i.width >= 16 && i.height >= 16 && i.left >= b.left && i.right <= b.right && i.top >= b.top && i.bottom <= b.bottom;
      return (entero ? 'icono' : 'sin icono') + ' ' + Math.round(b.width) + '×' + Math.round(b.height) + ' «' + n.innerText.trim() + '»';
    });
    assert.equal(await title.getAttribute('aria-label'), 'Versión STD de VFD · Cambiar');
    await page.evaluate(() => _setCamFamily('DSI', 'STD'));
    await paint(page);
    const shape = await hitAreas(page);
    for (const open of [() => abreCamaras(page, 'digital'), 
      async () => { await aReposo(page); await page.locator('#cameraColorOpen').click(); }]) {
      await open();
      const state = await hitAreas(page);
      shape.count += state.count;
      shape.failures.push(...state.failures);
    }
    await aReposo(page);
    assert.ok(shape.count >= 20, 'se midieron los mandos de todas las vistas de cámara');
    assert.deepEqual(shape.failures, [], piel + ' · zonas de toque en ' + width + '×' + height);
    if (width === 395) {
      assert.equal(await title.getAttribute('aria-label'), 'Versión STD de DSi · Cambiar');
      assert.ok(await title.evaluate(n=>n.scrollWidth<=n.clientWidth+1), 'Variantes cabe sin cortar');
      assert.equal(await page.locator('#lcdLook').textContent(), 'DSi · STD');
      await checkNames(page);
      await checkTheme(page, piel);
      if (piel === 'interfaz') await checkFilmingLayout(page);
      else await checkPixelAndAccents(page);
      await page.evaluate(() => flipShell.goModule('ascii'));
      await page.locator('#deckAdjust').click();
      await page.locator('#btnAsciiModeTypo').click();
      await checkNames(page);
      await page.evaluate(() => switchTab('up'));
      assert.equal(await page.locator('#btnUpFlip').textContent(), 'DOS TINTAS');
      await checkNames(page);
    } else {
      if (piel === 'interfaz') {
        const context = await page.locator('#cameraContext').boundingBox();
        const capture = await page.locator('#camDeck .deck-main').boundingBox();
        assert.ok(Math.abs(capture.width - context.width) <= 1 && Math.abs(capture.x - context.x) <= 1, 'contexto y captura en la misma retícula');
      } else {
        await page.locator('#cameraColorOpen').click();
        const swatch = await aLaVista(page, page.locator('.ges-muestra').last());
        const box = await swatch.boundingBox();
        const rail = await page.locator('.ges-muestras').boundingBox();
        assert.ok(box.y + 44 <= rail.y + rail.height + .1, 'última muestra completa en escritorio');
      }
    }
    assert.deepEqual(errors, []);
    console.log(piel + ' · ' + width + '×' + height + ' · ' + shape.count + ' mandos de 44 px');
  } finally {
    await context.close();
  }
}

async function checkCierre26D(browser) {
  const shots = process.env.FLIP_REMATES_CAPTURAS;
  const problems = [];
  const viewports = [[360, 640], [395, 741], [395, 821], [1280, 800]];
function clippedItems(row) {
  const clip = row.getBoundingClientRect();
  const mask = getComputedStyle(row).maskImage;
  // Un borde se desvanece solo si la máscara arranca (o acaba) transparente de ese lado.
  const transparent = '(?:transparent|rgba\\(0, 0, 0, 0\\))';
  const opaque = [...mask.matchAll(/(?:rgb\(0, 0, 0\)|#000)\s+(calc\(100% - )?([\d.]+)px/g)]
    .map(match => ({ fromEnd: !!match[1], px: Number(match[2]) }));
  const starts = side => new RegExp('^linear-gradient\\(to ' + side + ', ' + transparent).test(mask);
  const ends = new RegExp(transparent + '\\)$').test(mask);
  const left = starts('right') ? opaque.find(stop => !stop.fromEnd)?.px ?? 0 : 0;
  const right = starts('left') ? opaque.find(stop => !stop.fromEnd)?.px ?? 0
    : mask.startsWith('linear-gradient(to right') && ends ? opaque.find(stop => stop.fromEnd)?.px ?? 0 : 0;
  const bad = [];
  for (const node of row.querySelectorAll('button')) {
    const r = node.getBoundingClientRect();
    const start = Math.max(r.left, clip.left), end = Math.min(r.right, clip.right);
    if (end <= start || r.height === 0) continue;
    if (r.left < clip.left - .5 && end - start > left + 1 ||
        r.right > clip.right + .5 && end - start > right + 1 ||
        r.top < clip.top - .5 || r.bottom > clip.bottom + .5) {
      bad.push({ text: node.innerText.trim(), visible: end - start, left, right });
    }
  }
  return bad;
}
  for (const [width, height] of viewports) for (const piel of ['interfaz', 'objeto']) for (const theme of ['principal', 'oscuro']) {
    const label = `${width}x${height}-${piel}-${theme}`;
    const { page, context, errors } = await openFlip(browser, {
      piel, sceneCamera, desktop: width > 600,
      context: { viewport: { width, height }, deviceScaleFactor: 1, serviceWorkers: 'block' },
    });
    const check = (condition, issue, data) => { if (!condition) problems.push({ label, issue, data }); };
    const shot = async name => {
      if (!shots) return;
      if (piel === 'interfaz') await page.waitForFunction(() => document.body.classList.contains('si-bordes-listos'));
      const dir = path.join(shots, ENGINE, label);
      fs.mkdirSync(dir, { recursive: true });
      await page.screenshot({ path: path.join(dir, `${name}.png`), scale: 'css' });
    };
    try {
      await page.evaluate(theme => {
        flipRollo.setTheme(theme);
        flipRest.config({ idle: 1e9 });
        applyCamAspect(4, 3);
        return document.fonts.ready.then(() => null);
      }, theme);
      await page.locator('#cameraColorOpen').waitFor();
      await paint(page);
      const previous = page.locator('#navStrip [data-nav-previous]');
      await abreCamaras(page, 'digital');
      check(!await previous.isVisible(), '3 · la ficha Anterior se oculta mientras no haya cámara anterior');
      await aReposo(page);
      await shot('01-dsi-inicial');

      await pickCamera(page, 'VFD', 'NEON');
      await page.locator('#cameraColorOpen').waitFor({ state: 'hidden' });
      await paint(page);
      const { gap, aro, marcoPintado, aireDesigual } = await page.evaluate(() => {
        const foto = display.getBoundingClientRect();
        const gap = foto.top - document.querySelector('#shellTop').getBoundingClientRect().bottom;
        const marco = document.getElementById('siMarcoVisor');
        const aro = parseFloat(getComputedStyle(document.body).getPropertyValue('--si-aro')) || 0;
        const r = marco.getBoundingClientRect(), s = marco.width / r.width;
        const marcoPintado = !marco.hidden && marco.getContext('2d').getImageData(
          Math.round(marco.width / 2), Math.floor((foto.top - r.top - aro / 2) * s), 1, 1).data[3] > 0;
        const { cristal, reserva } = flipGestos.rieles();
        const arriba = foto.top - cristal.y - reserva.t;
        const abajo = cristal.y + cristal.h - reserva.b - foto.bottom;
        return { gap, aro, marcoPintado, aireDesigual: Math.abs(arriba-abajo) };
      });
      if (piel === 'interfaz') check(aro === 7 && marcoPintado && gap >= aro - 1 && aireDesigual <= 8, '2 · aro pintado sobre el visor y aire repartido', { gap, aro, marcoPintado, aireDesigual });
      check(!await previous.isVisible(), '3 · la anterior está en Cámaras');
      await abreCamaras(page, 'digital');
      check(await previous.isVisible() && await previous.innerText() === 'Anterior'
        && await previous.getAttribute('aria-label') === 'La anterior · DSi', '3 · volver con cámara anterior',
        { texto: await previous.innerText(), nombre: await previous.getAttribute('aria-label') });
      await aReposo(page);
      await shot('02-vfd-neon');
      await abreCamaras(page, 'digital');

      // Se retrasa un cuadro del visor para poder observar la selección antes del primer dibujo real de DSi.
      const transition = await page.evaluate(async () => {
        const original = _renderCamEngineFrame;
        const visible = () => !document.querySelector('#cameraColorOpen').hidden;
        let settle;
        const first = new Promise(resolve => { settle = resolve; });
        let drawn = false, timer;
        _renderCamEngineFrame = (...args) => {
          const out = original(...args);
          if (!drawn && camFamily === 'DSI' && args[3] === ctxD && args[5]?.own) {
            drawn = true;
            queueMicrotask(() => settle(visible()));
          }
          return out;
        };
        camLastFrameMs = performance.now() + 5000;
        try {
          document.querySelector('#navStrip [data-nav-previous]').click();
          const before = [];
          for (let i = 0; i < 3; i++) {
            await new Promise(requestAnimationFrame);
            before.push({ drawn, palette: visible() });
          }
          camLastFrameMs = performance.now() - 1000;
          scheduleFrame(cameraLoop);
          const firstPalette = await Promise.race([first, new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error('DSi no dibujó su primer cuadro')), 6000);
          })]);
          return { before, firstPalette };
        } finally {
          clearTimeout(timer);
          _renderCamEngineFrame = original;
        }
      });
      check(transition.before.every(f => !f.drawn && !f.palette) && transition.firstPalette,
        '4 · la paleta entra con el primer cuadro DSi', transition);
      await paint(page);
      await shot('03-dsi-al-volver');
      await page.locator('#cameraColorOpen').click();
      if (await page.locator('#gesColor').getAttribute('data-forma') === 'franja') {
        const samples = page.locator('.ges-muestras');
        for (const offset of [0, 53, 10000]) {
          await samples.evaluate((row, offset) => { row.scrollLeft = offset; }, offset);
          await paint(page);
          const cuts = await samples.evaluate(clippedItems);
          const mask = await samples.evaluate(row => getComputedStyle(row).maskImage);
          check(!cuts.length, '5 · muestras horizontales completas o con asomo en degradado', { offset, cuts });
        }
      }

      await pickCamera(page, 'CONSOLA', 'PIXEL');
      await page.evaluate(() => flipPixel._lamina({ on: true }));
      await paint(page);
      await shot('04-pixel-fino');
      if (width > 600) {
        await abreCamaras(page, 'digital');
        const items = page.locator('#navStrip .nav-strip-items');
        // (10000 era el final de la tira; con las fichas grandes de la v166 la tira mide más: el final es su scrollWidth)
        for (const offset of [0, 53, 'final']) {
          await items.evaluate((row, offset) => { row.scrollLeft = offset === 'final' ? row.scrollWidth : offset; }, offset);
          await paint(page);
          const cuts = await items.evaluate(clippedItems);
          const mask = await items.evaluate(row => getComputedStyle(row).maskImage);
          check(!cuts.length, '1 · fichas de escritorio completas o con asomo en degradado', { offset, cuts });
        }
      }
      assert.deepEqual(errors, [], label);
      console.log('26D · ' + label + ' · VFD hueco ' + gap + ' px · paleta en primer cuadro: ' + transition.firstPalette);
    } finally { await context.close(); }
  }
  assert.deepEqual(problems, [], 'Cierre 26D · geometría y sincronización');
  console.log('CIERRE 26D PASS · ' + ENGINE + ' · 16 combinaciones');
}

(async () => {
  const browser = await launch();
  try {
    if (process.argv.includes('--cierre26d')) return await checkCierre26D(browser);
    for (const piel of ['interfaz', 'objeto']) {
      await camera(browser, piel, 395, 741);
      await camera(browser, piel, 1280, 800);
    }
    const page = await browser.newPage();
    await page.goto(new globalThis.URL('hola/', URL.replace(/\/?$/, '/')).href);
    assert.doesNotMatch(await page.locator('body').ariaSnapshot(), oldNames);
    assert.equal(await page.locator('.camaras figure').first().locator('figcaption').textContent(), 'FILM · CINE 500T');
    await page.close();
    // (el cierre 26D corre siempre; su error se imprime y se lanza después del rótulo de variantes)
    const cierre = await checkCierre26D(browser).then(() => null, error => error);
    if (cierre) console.error(cierre);
    assert.deepEqual(rotulosVariantes, { 'interfaz 395×741': 'icono 44×44 «»', 'interfaz 1280×800': 'icono 44×44 «»',
      'objeto 395×741': 'icono 44×44 «»', 'objeto 1280×800': 'icono 44×44 «»' }, 'la tecla de variantes es un icono entero de 44 × 44 (su nombre va en aria-label)');
    if (cierre) throw cierre;
    console.log('REMATES PASS · ' + ENGINE);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
