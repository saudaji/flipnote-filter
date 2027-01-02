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
// Deslizamientos medidos en 395 × 741 para llegar a AUTO03 desde DSi en Cámaras y a FLASH en sus variantes.
// (v166 · la bandeja: con las fichas grandes caben tres enteras y el asomo de la cuarta; AUTO03 queda fuera de las
//  tres primeras del cajón DIGITAL y pide un deslizamiento. A cambio, en cada pantalla se afirma que la tira abre con
//  tres fichas enteras o más y el asomo de la que sigue, y con la ficha puesta a la vista)
const TOPE_DESLIZAR = { auto03: 1, flash: 0 };
// (v166 · la bandeja) Abierta, Cámaras crece hacia arriba y, si no cabe en el hueco, va ENCIMA de la imagen: solo la
// bandeja puede pisarla y con este tope exacto (±2 px), lo que tapa con su suelo de 8 px (flipShell.bandejaMedida.tapa),
// por pantalla, piel y cuadro (4:3, 9:16, 1:1, 16:9). Medido el 10-dic sobre e099269. (v173) Tumbado, la bandeja se
// abre en la columna de la izquierda, que se ensancha y corre la imagen: no la pisa en ningún cuadro (antes, 80–81 px).
const TAPA_CAMARAS = {
  interfaz: { '360x640': [0, 65, 16, 0], '395x741': [0, 81, 0, 0], '640x360': [0, 0, 0, 0], '741x395': [0, 0, 0, 0] },
  objeto: { '360x640': [0, 64, 13, 0], '395x741': [0, 80, 0, 0], '640x360': [0, 0, 0, 0], '741x395': [0, 0, 0, 0] },
};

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
    // (v173 · tumbado, la tira baja en la columna de la izquierda: lo mismo, de arriba abajo)
    const deCanto = getComputedStyle(items).flexDirection === 'column';
    const dentro = r => deCanto ? r.top >= viewport.top - .5 && r.bottom <= viewport.bottom + .5 : r.left >= viewport.left - .5 && r.right <= viewport.right + .5;
    const active = [...items.querySelectorAll('[data-strip-family][aria-pressed="true"]')].find(n => dentro(rect(n)))
      || items.querySelector('[data-strip-family][aria-pressed="true"]');
    const activeBox = rect(active);
    const buttons = [...document.querySelectorAll('#navStrip button')].filter(n => !n.hidden && rect(n).width);
    // (v166) Al abrir: fichas enteras en la tira y el asomo de la que sigue (o la tira ya al final)
    const tiles = [...items.querySelectorAll('button')].filter(n => !n.hidden && rect(n).width);
    const enteras = tiles.filter(n => dentro(rect(n))).length;
    const asomo = deCanto ? tiles.some(n => rect(n).top < viewport.bottom - .5 && rect(n).bottom > viewport.bottom + .5)
      || items.scrollTop >= items.scrollHeight - items.clientHeight - 1
      : tiles.some(n => rect(n).left < viewport.right - .5 && rect(n).right > viewport.right + .5)
      || items.scrollLeft >= items.scrollWidth - items.clientWidth - 1;
    const bandeja = flipShell.bandejaMedida, ctx = document.getElementById('cameraContext');
    const visible = buttons.reduce((n, button) => {
      const b = rect(button);
      return n + Number(button.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)));
    }, 0);
    // Dos bandas: los huecos verticales de arriba abajo, cabecera → imagen → contexto → captura, en
    // vertical y en horizontal (las dos bandas van bajo la imagen también con el teléfono tumbado).
    // En los formatos cortos la imagen se centra en el cristal: ese aire de centrado no es franja
    // muerta y se descuenta igual arriba y abajo (si la imagen no está centrada, el hueco de un lado crece).
    const twoBandGaps = () => {
      const header = rect(document.getElementById('shellTop')), context = rect(document.getElementById('cameraContext'));
      const capture = rect(document.querySelector('#camDeck .deck-main')), glass = rect(document.getElementById('osd'));
      // (v173 · tumbado, las columnas van a los lados de la imagen: los huecos son de izquierda a derecha, contexto →
      //  imagen → captura, con el mismo descuento del aire de centrado)
      if (innerWidth > innerHeight && matchMedia('(max-height: 540px)').matches) {
        const airX = Math.max(0, (glass.width - image.width) / 2), left = Math.max(header.right, context.right);
        const cols = [['borde izquierdo', 0, 0], ['contexto', Math.min(header.left, context.left), left], ['imagen', image.left - airX, image.right + airX],
          ['captura', capture.left, capture.right], ['borde derecho', innerWidth, innerWidth]];
        return cols.slice(1).map(([before, a], i) => ({ after: cols[i][0], before, px: +(a - cols[i][2]).toFixed(2) }));
      }
      const air = Math.max(0, (glass.height - image.height) / 2);
      const pieces = [['borde superior', 0, 0], ['cabecera', header.top, header.bottom], ['imagen', image.top - air, image.bottom + air],
        ['contexto', context.top, context.bottom], ['captura', capture.top, capture.bottom], ['borde inferior', innerHeight, innerHeight]];
      return pieces.slice(1).map(([before, top], i) => ({ after: pieces[i][0], before, px: +(top - pieces[i][2]).toFixed(2) }));
    };
    return {
      size: [image.width, image.height], visible,
      gaps: twoBands ? twoBandGaps() : gaps,
      // Fichas a la vista en la tira de dos bandas, medidas: 10 con el teléfono tumbado y 4 en vertical.
      capacidad: twoBands && innerWidth > innerHeight ? 10 : twoBands ? 4 : 7,
      activas: items.querySelectorAll('[data-strip-family][aria-pressed="true"]').length,
      active: active?.dataset.stripFamily,
      activeVisible: !!activeBox && dentro(activeBox),
      activePhoto: active && getComputedStyle(active.querySelector('i')).backgroundImage,
      // (v166 · la bandeja: cada ficha lleva su nombre debajo, también la que asoma; su rótulo puede quedar cortado solo
      //  bajo el degradado del borde —lo que se ve de él no pasa del ancho que se desvanece—, nunca cortado en seco)
      clippedCaptions: (() => {
        const mask = getComputedStyle(items).maskImage, transparente = '(?:transparent|rgba\\(0, 0, 0, 0\\))';
        const opacos = [...mask.matchAll(/(?:rgb\(0, 0, 0\)|#000)\s+(calc\(100% - )?([\d.]+)px/g)].map(m => ({ alFinal: !!m[1], px: Number(m[2]) }));
        const empieza = lado => new RegExp('^linear-gradient\\(to ' + lado + ', ' + transparente).test(mask);
        const acaba = new RegExp(transparente + '\\)$').test(mask);
        const izquierda = empieza('right') ? opacos.find(o => !o.alFinal)?.px ?? 0 : 0;
        const derecha = empieza('left') ? opacos.find(o => !o.alFinal)?.px ?? 0
          : mask.startsWith('linear-gradient(to right') && acaba ? opacos.find(o => o.alFinal)?.px ?? 0 : 0;
        return [...items.querySelectorAll('.nav-strip-tile > span')].filter(label => {
          const r = rect(label), css = getComputedStyle(label);
          if (!r.width || !r.height || css.visibility !== 'visible') return false;
          const intersects = r.left < viewport.right - .5 && r.right > viewport.left + .5;
          if (!intersects) return false;
          const visto = Math.min(r.right, viewport.right) - Math.max(r.left, viewport.left);
          return (r.left < viewport.left - .5 && visto > izquierda + 1) || (r.right > viewport.right + .5 && visto > derecha + 1);
        }).length;
      })(),
      minTouch: Math.min(...buttons.map(n => { const b = rect(n); return Math.min(b.width, b.height); })),
      deslizante: items.scrollWidth > items.clientWidth,
      compact: items.closest('#navRail') !== null,
      separateFromImage: viewport.left >= image.right - 0.5 || viewport.top >= image.bottom - 0.5 || viewport.right <= image.left + 0.5,
      enteras, asomo,
      // (lo que la bandeja tapa de la imagen, y lo mismo medido aparte: del borde de abajo de la imagen a su suelo)
      tapa: bandeja.vista === 'camaras' ? bandeja.tapa : null, tapaSi: ctx.dataset.tapa === 'si',
      geometria: Math.max(0, Math.round(image.bottom - (rect(ctx).top - 8))),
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
  const matchesVisor = ({ light }) => {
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
    return (light ? onScreen > 60 : onScreen < 25) && Math.abs(red(thumb) - onScreen) < 5;
  };
  await page.waitForFunction(matchesVisor, { light: false });
  await page.evaluate(() => { window.__flipSceneCamera.options = { value: 245 }; });
  await page.waitForFunction(matchesVisor, { light: true });
  await page.evaluate(() => { window.__flipSceneCamera.scene = 'roomLit'; window.__flipSceneCamera.options = {}; });
  // Lo que la tira deja fuera llega deslizando; cada deslizamiento se cuenta contra el tope medido.
  const deslizamientos = { auto03: 0, flash: 0 };
  const toca = clave => async sel => (await aLaVista(page, sel, { onSwipe: () => deslizamientos[clave]++ })).tap();
  await toca('auto03')('#navStrip [data-strip-family="AUTO03"]:not([data-strip-variant])');
  assert.equal(await page.evaluate(() => camFamily), 'AUTO03', 'una ficha cambia de cámara con un toque');
  await abreCamaras(page);
  const activa = tira.locator('[data-strip-family][aria-pressed="true"]');
  assert.equal(await activa.count(), 1, 'solo se enciende una ficha de cámara');
  assert.equal(await activa.getAttribute('data-strip-family'), 'AUTO03');
  await aReposo(page, toca('flash'));
  await toca('flash')('#cameraVersions [data-version="FLASH"]');
  assert.equal(await page.evaluate(() => camVariant), 'FLASH');
  assert.ok(deslizamientos.auto03 <= TOPE_DESLIZAR.auto03 && deslizamientos.flash <= TOPE_DESLIZAR.flash,
    'AUTO03 y FLASH al alcance: ' + JSON.stringify(deslizamientos));
  assert.equal(await tira.locator('[data-strip-family="AUTO03"]:not([data-nav-previous])').getAttribute('aria-pressed'), 'true');
  await pickCamera(page, 'FILM', 'VIVA50');
  const film = tira.locator('[data-strip-family="FILM"][data-strip-variant="VIVA50"]');
  assert.equal(await film.getAttribute('aria-pressed'), 'true');
  await abreCamaras(page);
  assert.ok(await tira.locator('.nav-strip-items').evaluate(n => n.scrollWidth <= n.clientWidth + 1 && n.scrollHeight <= n.clientHeight + 1), 'abre con las 17 películas a la vista, sin deslizar');
  await page.locator('#cameraChoose [data-nav-all]').click();
  assert.ok(await tira.locator('.nav-strip-items').evaluate(n => n.scrollWidth > n.clientWidth), 'recogida en tira se puede deslizar');
  await page.locator('#cameraChoose [data-nav-all]').click();
  await pickCamera(page, 'CLON');
  const clon = tira.locator('[data-strip-family="CLON"][aria-pressed="true"]');
  assert.equal(await clon.getAttribute('aria-pressed'), 'true', 'CLON queda marcado en la tira tras elegirlo');
  return deslizamientos;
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
  const visibleBy = { vertical: 0, horizontal: 0 }, atajos = {};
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
          // (v166: la tira va separada de la imagen, o es la bandeja abierta encima con su tope exacto)
          const tope = TAPA_CAMARAS[piel][viewport.join('x')][aspects.indexOf(aspecto)];
          const separada = tope === 0 ? actual.separateFromImage && actual.tapa === 0 && !actual.tapaSi
            : !actual.separateFromImage && actual.tapaSi && Math.abs(actual.tapa - tope) <= 2 && Math.abs(actual.geometria - actual.tapa) <= 1;
          if (!actual.activeVisible || actual.activas !== 1 || actual.active !== f || !actual.activePhoto?.includes('.webp') || !separada
            || actual.enteras < 3 || !actual.asomo
            || actual.minTouch < 44 || actual.visible > actual.capacidad || actual.clippedCaptions) problems.push({ donde, tope, tira: actual });
          maxGap = Math.max(maxGap, max);
          maxVisible = Math.max(maxVisible, actual.visible);
          const orientation = viewport[0] > viewport[1] ? 'horizontal' : 'vertical';
          visibleBy[orientation] = Math.max(visibleBy[orientation], actual.visible);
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
          atajos[piel] = await shortcuts(final.page);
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
    assert.deepEqual(problems, [], 'tira completa o compacta, sin franjas de más de 24 px ni pérdida de visor · fichas a la vista ' + JSON.stringify(visibleBy));
    console.log('PASS · tira de cámaras · ' + ENGINE + ' · ' + n + ' pantallas · franja máxima ' + maxGap
      + ' px · hasta ' + maxVisible + ' mandos de la tira ' + JSON.stringify(visibleBy) + ' · reducción máxima ' + maxDelta + ' px · deslizamientos ' + JSON.stringify(atajos));
  } finally { await browser.close(); }
})().catch(err=>{ console.error(err); process.exitCode = 1; });
