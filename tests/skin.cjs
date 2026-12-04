// Dos pieles sobre la misma estructura: lo que tiene que seguir siendo verdad.
//   · de fábrica se abre la piel INTERFAZ («Silueta»): visor con el aro de 7 px de INTERFAZ;
//   · el disparador es la silueta de la cámara y, al pulsarlo, cierra el ojo un instante (y dispara);
//   · la banda dice la variante y «cámaras y filtros» abre un cajón que no mueve la imagen;
//   · el grano es opcional también aquí: de película, encima de todo (también del disparador) y
//     nunca sobre la imagen (visor, miniaturas de cámaras, última toma);
//   · la tecla PIEL cambia a OBJETO y de vuelta, sin recargar, y se recuerda;
//   · nada se sale de la pantalla y todo lo que se toca mide lo que un dedo necesita.
//   FLIP_URL=http://127.0.0.1:8760 node tests/skin.cjs
'use strict';
const assert = require('node:assert/strict');
const { launch, openFlip } = require('./lib/harness.cjs');
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const box = (page, selector) => page.evaluate(sel => { const r = document.querySelector(sel).getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), r: Math.round(r.right), b: Math.round(r.bottom) }; }, selector);

(async () => {
  const browser = await launch();
  try {
    const { page, errors } = await openFlip(browser, { sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 30 } });
    await page.waitForTimeout(900);

    // ── De fábrica: INTERFAZ, con el aro elegido de 7 px CSS ──
    const base = await page.evaluate(() => ({ piel: document.body.dataset.piel, guardada: localStorage.getItem('flip.piel'), vw: innerWidth,
      marco: getComputedStyle(document.getElementById('lcd')).display, key: document.getElementById('flipPiel').textContent.trim() }));
    assert.equal(base.piel, 'interfaz', 'la piel de fábrica');
    assert.equal(base.marco, 'none', 'sin marco de aparato alrededor del visor');
    assert.equal(base.key, 'PIEL INTERFAZ', 'la ficha dice la piel puesta (textos v137: antes decía a cuál se cambiaba)');
    const top = await box(page, '#shellTop'), deck = await box(page, '#camDeck'), glass = await box(page, '#osd');
    assert.deepEqual([glass.x, glass.r], [7, base.vw - 7], 'el aro reserva 7 px a cada lado');
    assert.ok((base.vw - glass.w) / base.vw <= 0.04, 'el ancho se reduce hasta 4 %');
    const aro = await page.evaluate(() => {
      const canvas = document.getElementById('siMarcoVisor');
      const marco = canvas.getBoundingClientRect();
      const foto = document.getElementById('display').getBoundingClientRect();
      const s = canvas.width / marco.width;
      const px = (x, y) => canvas.getContext('2d').getImageData(
        Math.floor((x - marco.left) * s), Math.floor((y - marco.top) * s), 1, 1).data[3];
      return {
        opaco: px(foto.left - 4, (foto.top + foto.bottom) / 2),
        esquinas: [[foto.left + 1, foto.top + 1], [foto.right - 1, foto.top + 1],
          [foto.left + 1, foto.bottom - 1], [foto.right - 1, foto.bottom - 1]].map(([x, y]) => px(x, y)),
      };
    });
    assert.ok(aro.opaco > 0, 'el marco se pinta fuera de la imagen');
    assert.deepEqual(aro.esquinas, [0, 0, 0, 0], 'el marco deja limpias las cuatro esquinas de la imagen');
    assert.ok(top.b <= glass.y && glass.b <= deck.y, 'el cristal cabe entre la barra y la banda');
    step('piel INTERFAZ de fábrica, con el aro elegido', { visor: glass.w + '×' + glass.h, esquinas: aro.esquinas });

    // ── Nada se sale y todo se puede tocar ──
    const fit = await page.evaluate(() => {
      const out = [], small = [];
      for (const node of document.querySelectorAll('#shellTop .hw, #camDeck .hw:not(.look), .si-banda-cabeza button, .si-placa')) {
        const r = node.getBoundingClientRect();
        if (!r.width || getComputedStyle(node).visibility === 'hidden') continue;
        if (r.left < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) out.push(node.id || node.className);
      }
      // La zona que responde al dedo (la tecla o lo que la envuelve) mide al menos 40 px de alto.
      for (const id of ['shellModule', 'shellMic', 'shellSettings', 'deckShutter', 'deckAdjust', 'deckFlip', 'deckGallery']) {
        const r = document.getElementById(id).getBoundingClientRect();
        if (r.width && (r.height < 32 || r.width < 32)) small.push(id + ' ' + Math.round(r.width) + '×' + Math.round(r.height));
      }
      const scroll = document.documentElement.scrollWidth > innerWidth + 1;
      return { out, small, scroll };
    });
    assert.deepEqual(fit, { out: [], small: [], scroll: false }, 'todo dentro de la pantalla y tocable');
    await page.locator('#deckGroups [data-nav-open="digital"]').click();
    await page.locator('[data-nav-all]').click();
    assert.equal(await page.locator('#navPicker[open] [data-nav-family]').count(), 14);
    assert.equal(await page.locator('#navPicker[open] .portal-look').count(), 0);
    await page.keyboard.press('Escape');
    step('nada cuelga fuera de la pantalla');

    // ── El disparador: la cámara guiña ──
    const eye = () => page.evaluate(() => {
      const shutter = document.getElementById('deckShutter'), open = shutter.querySelector('.silueta .ojo'), closed = shutter.querySelector('.silueta .cerrado');
      return { guino: shutter.classList.contains('guino'), abierto: +getComputedStyle(open).opacity, cerrado: +getComputedStyle(closed).opacity, visible: getComputedStyle(shutter.querySelector('.silueta')).display !== 'none' };
    });
    const shutter = await box(page, '#deckShutter');
    assert.deepEqual([shutter.w, shutter.h], [88, 84], 'el disparador mide lo que la maqueta');
    assert.deepEqual(await eye(), { guino: false, abierto: 1, cerrado: 0, visible: true }, 'en reposo, un ojo abierto');
    const shots = await page.evaluate(() => document.getElementById('deckGallery').classList.contains('has-shot'));
    assert.equal(shots, false);
    await page.evaluate(() => pauseFrames(true));
    const pressed = await page.evaluate(() => {
      const shutter = document.getElementById('deckShutter'), svg = shutter.querySelector('.silueta');
      const read = () => ({
        guino: shutter.classList.contains('guino'),
        abierto: +getComputedStyle(svg.querySelector('.ojo')).opacity,
        cerrado: +getComputedStyle(svg.querySelector('.cerrado')).opacity,
        visible: getComputedStyle(svg).display !== 'none',
      });
      return new Promise(resolve => {
        const sample = () => {
          const eye = read();
          if (!eye.guino || (eye.abierto === 0 && eye.cerrado === 1)) resolve(eye);
          else requestAnimationFrame(sample);
        };
        shutter.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
        sample();
      });
    });
    assert.deepEqual(pressed, { guino: true, abierto: 0, cerrado: 1, visible: true }, 'al pulsar cierra el ojo');
    await page.waitForFunction(() => {
      const shutter = document.getElementById('deckShutter');
      return !shutter.classList.contains('guino') && +getComputedStyle(shutter.querySelector('.ojo')).opacity === 1;
    });
    assert.deepEqual(await eye(), { guino: false, abierto: 1, cerrado: 0, visible: true }, 'y lo vuelve a abrir solo');
    await page.evaluate(() => pauseFrames(false));
    await page.locator('#deckShutter').click();
    await page.waitForFunction(() => document.getElementById('deckGallery').classList.contains('has-shot'), null, { timeout: 8000 });
    step('el disparador cierra el ojo al pulsarlo y toma la foto');

    // ── La banda y su cajón ──
    const bandKey = page.locator('#navRail [data-nav-open="variants"]');
    const band = { variante: await bandKey.innerText() };
    assert.equal(await page.locator('#navPicker').isVisible(), false, 'el cajón empieza cerrado');
    const before = await box(page, '#display');
    await bandKey.click();
    assert.equal(await bandKey.getAttribute('aria-expanded'), 'true');
    const drawer = page.locator('#navPicker[open]');
    assert.equal(await drawer.locator('[data-filtro]').count(), 0, 'el cajón no repite los filtros');
    const variants = drawer.locator('[data-nav-variant]');
    assert.equal(await variants.count(), 2);
    for (const k of await variants.all()) assert.ok((await k.boundingBox()).height >= 44);
    assert.equal(band.variante, 'Variantes');
    assert.equal(await page.locator('#lcdLook').textContent(), 'DSi · STD');
    assert.equal(await drawer.locator('[aria-current="true"]').innerText(), 'STD');
    assert.deepEqual(await box(page, '#display'), before, 'abrir el cajón conserva el visor');
    await drawer.locator('[data-nav-variant="LGCY"]').click();
    assert.equal(await page.locator('#lcdLook').textContent(), 'DSi · LGCY');
    const fila = await page.evaluate(() => { const vis = el => el.getBoundingClientRect().width > 0 && getComputedStyle(el).display !== 'none';
      return { teclas: [...document.querySelectorAll('#deckGroups .deck-group')].filter(vis).map(k => k.dataset.group || k.dataset.filtro), on: [...document.querySelectorAll('#deckGroups .deck-group.is-on')].filter(vis).map(k => k.dataset.group || k.dataset.filtro),
        alto: Math.min(...[...document.querySelectorAll('#deckGroups .deck-group')].filter(vis).map(k => Math.round(k.getBoundingClientRect().height))) }; });
    assert.deepEqual(fila.teclas, ['film', 'digital', 'custom'], 'la fila contiene sólo las tres pestañas de cámara');
    assert.deepEqual(fila.on, ['digital'], 'encendido el cajón puesto');
    assert.ok(fila.alto >= 44, 'teclas de la fila de 44 px: ' + fila.alto);
    await page.locator('#shellModule').click();
    await page.locator('#shellLauncher [data-module="ascii"]').click();
    await page.waitForTimeout(700);
    const after = await page.evaluate(() => { const vis = el => el.getBoundingClientRect().width > 0 && getComputedStyle(el).display !== 'none';
      return { module: flipShell.module(), enBotonera: !!document.getElementById('deckGroups').closest('#modeDeck'), teclas: [...document.querySelectorAll('#deckGroups .deck-group')].filter(vis).map(k => k.dataset.group || k.dataset.filtro), on: [...document.querySelectorAll('#deckGroups .is-on')].filter(vis).map(k => k.dataset.filtro) }; });
    assert.deepEqual(after, { module: 'ascii', enBotonera: false, teclas: [], on: [] }, 'el filtro elegido en Modos tiene su propio encabezado y suprime la fila de cámaras');
    await page.locator('#shellBack').click();
    await page.waitForTimeout(700);
    assert.equal(await page.evaluate(() => flipShell.module()), 'cam', 'CÁMARAS vuelve a las cámaras de un toque');
    step('una tecla de variantes y tres grupos; los filtros se abren en Modos y vuelven en un toque', { variante: band.variante, fila: fila.teclas });

    // ── Grano: opcional, encima de todo (también del disparador) menos de la imagen ──
    // Se tiñe el grano de magenta y se cuentan píxeles: donde hay grano todo sale magenta.
    const grain = await page.evaluate(() => { const style = getComputedStyle(document.querySelector('#shellTop > .grano')); return { on: document.body.dataset.grano, tesela: style.backgroundImage.includes('brand/silueta/grano.webp'), key: document.getElementById('rolloGrano').textContent.trim() }; });
    assert.deepEqual(grain, { on: 'si', tesela: true, key: 'CON GRANO' }, 'grano de película en la piel nueva (la ficha dice lo que está puesto)');
    const dye = await page.addStyleTag({ content: `
      html body[data-piel] .grano.grano { background: #f0f !important; opacity: 1 !important; }
      body[data-piel].si-grano-piezas:not([data-grano="no"]) {
        --si-g-tinta: linear-gradient(#f0f, #f0f) !important;
        --si-g-carta: linear-gradient(#f0f, #f0f) !important;
        --si-g-suave: linear-gradient(#f0f, #f0f) !important;
        --si-g-tecla: linear-gradient(#f0f, #f0f) !important;
        --si-g-banda-ficha: linear-gradient(#f0f, #f0f) !important;
        --si-g-banda-tecla: linear-gradient(#f0f, #f0f) !important;
        --si-grano-op: 1 !important;
      }
      body[data-piel]:not([data-grano="no"]) :is(#shellModule, #shellLcd, #navRail, #deckGroups) {
        -webkit-text-fill-color: #f0f !important;
      }
      body[data-piel]:not([data-grano="no"]) :is(#shellModule, #navRail) svg { visibility: hidden; }
      body[data-piel] .si-grano-cuerpo { fill: #f0f; }
      body[data-piel] #deckShutter .silueta .cara { visibility: hidden; }
      body[data-piel] .si-grano-cara { --si-pintura-ojo: #f0f !important; }
      body[data-piel] .si-grano-pupila { --si-pintura-pupila: #f0f !important; }
    ` });
    await page.waitForTimeout(250);
    const magenta = async (selector, inset = 3) => {
      const r = await page.evaluate(sel => { const b = document.querySelector(sel).getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height }; }, selector);
      const clip = { x: Math.round(r.x + inset), y: Math.round(r.y + inset), width: Math.max(2, Math.round(r.width - inset * 2)), height: Math.max(2, Math.round(r.height - inset * 2)) };
      const shot = (await page.screenshot({ clip })).toString('base64');
      return page.evaluate(async data => {
        const img = new Image(); img.src = 'data:image/png;base64,' + data; await img.decode();
        const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
        const g = c.getContext('2d'); g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, c.width, c.height).data;
        let hit = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i] > 235 && d[i + 1] < 20 && d[i + 2] > 235) hit++;
        return +(hit / (d.length / 4)).toFixed(3);
      }, shot);
    };
    const cover = { barra: await magenta('#shellLcd', 8), disparador: await magenta('#deckShutter', 24), teclas: await magenta('#deckAdjust'), banda: await magenta('#navRail'), grupos: await magenta('.deck-group.is-on', 12),   // (v137: sin placa del pie; los cajones de cámaras son la otra barra de la banda)
     
      imagen: await magenta('#display'), toma: await magenta('#deckGallery b', 5) };
    await page.locator('#deckGroups [data-nav-open="digital"]').click();
    await page.locator('[data-nav-all]').click();
    cover.miniatura = await magenta('#navPicker[open] [data-nav-family="DSI"] i', 5);
    await page.keyboard.press('Escape');   // (5 px hacia dentro: la miniatura y la toma tienen esquina de 12 y lo de fuera de la esquina es la barra)
    for (const name of ['barra', 'disparador', 'teclas', 'banda', 'grupos']) assert.ok(cover[name] > 0.98, 'el grano cubre ' + name + ': ' + JSON.stringify(cover));
    for (const name of ['imagen', 'miniatura', 'toma']) assert.equal(cover[name], 0, 'ni una mota sobre ' + name + ': ' + JSON.stringify(cover));
    await page.evaluate(() => flipGrano.set(false));
    assert.equal(await magenta('#shellTop'), 0, 'SIN GRANO lo quita');
    await page.evaluate(() => flipGrano.set(true));
    await dye.evaluate(node => node.remove());
    step('grano opcional: encima de todo (también del disparador) y nunca sobre la imagen', cover);

    // ── Cambiar de piel, sin recargar, y que se recuerde ──
    await page.locator('#shellModule').click();
    await page.locator('#flipPiel').click();
    await page.waitForTimeout(500);
    const objeto = await page.evaluate(() => ({ piel: document.body.dataset.piel, marco: getComputedStyle(document.getElementById('lcd')).display !== 'none', silueta: getComputedStyle(document.querySelector('#deckShutter .silueta')).display,
      bandaNueva: document.querySelector('#navRail').getBoundingClientRect().height >= 44, key: document.getElementById('flipPiel').textContent.trim(),
      banda: getComputedStyle(document.querySelector('.si-banda-cabeza')).display }));
    assert.deepEqual(objeto, { piel: 'objeto', marco: true, silueta: 'none', bandaNueva: true, key: 'PIEL OBJETO', banda: 'none' }, 'la piel OBJETO conserva la nueva banda y su carcasa');
    await page.reload();
    await page.waitForTimeout(700);
    assert.equal(await page.evaluate(() => document.body.dataset.piel), 'objeto', 'la piel elegida se recuerda');
    await page.evaluate(() => flipPiel.set('interfaz'));
    assert.equal(await page.evaluate(() => localStorage.getItem('flip.piel')), 'interfaz');
    assert.deepEqual(errors, [], 'sin errores');
    step('la tecla PIEL cambia a OBJETO y de vuelta, y se recuerda');
    console.log('SKIN PASS');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
