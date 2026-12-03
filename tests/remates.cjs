// FLIP_URL=http://127.0.0.1:8795 FLIP_ENGINE=webkit node tests/remates.cjs
'use strict';
const assert = require('node:assert/strict');
const { URL, ENGINE, launch, openFlip } = require('./lib/harness.cjs');

const sceneCamera = { scene: 'roomLit', w: 640, h: 480, fps: 30 };
const oldNames = /\b(?:flip(?:note)|game\s*boy|w[m]p(?:\s+blue)?|b&w|amber(?:\s+crt)?|lo-fi|sono\s+red|ascii\s+blue|tel[eé]fonos?)\b|flip camera/iu;
const oldAscii = /\b(?:classic|typo|density|font|set|ink|tint|blocks|min|paper|default|reset|clean|sketch|cyber|ghost)\b|\p{Extended_Pictographic}/iu;
const band = '#shellModuleName,#deckGroups button > span,#navRail button > span,#navRail [data-nav-previous],.deck-main .hw-print b,.deck-right .hw-print,#deckAdjust svg,#deckFlip svg';
const paint = page => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));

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
      const clipped = node.closest('.ges-muestras,.ges-propios,.ges-favs,#deckGroups');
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

async function contrast(page) {
  const labels = await page.locator(band).evaluateAll(nodes => nodes.flatMap(node => {
    const r = node.getBoundingClientRect();
    if (!r.width || !r.height || getComputedStyle(node).visibility === 'hidden') return [];
    const range = document.createRange();
    range.selectNodeContents(node);
    const text = range.getBoundingClientRect();
    const rect = node.textContent.trim() && text.width ? text : r;
    return [{
      label: node.textContent.trim() || node.closest('button')?.getAttribute('aria-label'),
      x: Math.round((rect.left + rect.right) / 2),
      y: Math.round((rect.top + rect.bottom) / 2),
      color: getComputedStyle(node).color,
    }];
  }));
  // La captura deja visibles fondo, degradados y texturas de nueve cortes y esconde solo tinta e iconos.
  const css = band.split(',').map(selector => selector + ':not(svg)').join(',');
  const png = await page.screenshot({ scale: 'css', style: css + ' { -webkit-text-fill-color: transparent !important; text-shadow: none !important; } #deckAdjust svg,#deckFlip svg { opacity: 0 !important; }' });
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
    return labels.map(({ label, x, y, color }) => {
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
      document.querySelector('#rolloTema').click();
      document.querySelector('#launcherClose').click();
    });
    await paint(page);
    const state = await page.evaluate(() => [document.body.dataset.tema, document.body.classList.contains('si-bordes-listos')]);
    const first = await contrast(page);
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
    const title = page.locator('#navRail [data-nav-open="variants"] > span');
    assert.equal(await title.textContent(), 'DSi · STD');
    const shape = await hitAreas(page);
    assert.ok(shape.count >= 20, 'se midieron los mandos de la cámara');
    assert.deepEqual(shape.failures, [], piel + ' · zonas de toque en ' + width + '×' + height);
    if (width === 395) {
      await title.evaluate(node => node.style.maxWidth = '26px');
      await page.waitForFunction(() => document.querySelector('#navRail [data-nav-open="variants"] > span').textContent === 'STD');
      assert.equal(await title.locator('..').getAttribute('aria-label'), 'DSi · STD · Variantes');
      await title.evaluate(node => node.style.removeProperty('max-width'));
      await page.waitForFunction(() => document.querySelector('#navRail [data-nav-open="variants"] > span').textContent === 'DSi · STD');
      await checkNames(page);
      await checkTheme(page, piel);
      await page.evaluate(() => flipShell.goModule('ascii'));
      await page.locator('#deckAdjust').click();
      await page.locator('#btnAsciiModeTypo').click();
      await checkNames(page);
      await page.evaluate(() => switchTab('up'));
      assert.equal(await page.locator('#btnUpFlip').textContent(), 'DOS TINTAS');
      await checkNames(page);
    } else {
      const image = await page.locator('#display').boundingBox();
      if (piel === 'interfaz') {
        const row = await page.locator('#deckGroups').boundingBox();
        assert.ok(Math.abs(image.width - row.width) <= 1 && Math.abs(image.x - row.x) <= 1, 'cajones y filtros al ancho del visor');
      } else {
        const swatch = await page.locator('.ges-muestra').last().boundingBox();
        const rail = await page.locator('.ges-muestras').boundingBox();
        assert.ok(swatch.y + 44 <= rail.y + rail.height + .1, 'última muestra completa en escritorio');
      }
    }
    assert.deepEqual(errors, []);
    console.log(piel + ' · ' + width + '×' + height + ' · ' + shape.count + ' mandos de 44 px');
  } finally {
    await context.close();
  }
}

(async () => {
  const browser = await launch();
  try {
    for (const piel of ['interfaz', 'objeto']) {
      await camera(browser, piel, 395, 741);
      await camera(browser, piel, 1280, 800);
    }
    const page = await browser.newPage();
    await page.goto(new globalThis.URL('hola/', URL.replace(/\/?$/, '/')).href);
    assert.doesNotMatch(await page.locator('body').ariaSnapshot(), oldNames);
    assert.equal(await page.locator('.camaras figure').first().locator('figcaption').textContent(), 'FILM · CINE 500T');
    await page.close();
    console.log('REMATES PASS · ' + ENGINE);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
