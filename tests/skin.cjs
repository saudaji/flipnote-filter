// Dos pieles sobre la misma estructura: lo que tiene que seguir siendo verdad.
//   · de fábrica se abre la piel INTERFAZ («Silueta»): visor con el aro de 7 px de INTERFAZ;
//   · el disparador es la silueta de la cámara y, al pulsarlo, cierra el ojo un instante (y dispara);
//   · la banda dice la variante y «cámaras y filtros» abre un cajón que no mueve la imagen;
//   · el grano es opcional, debajo de textos e iconos y fuera de la imagen (visor, cámaras y última toma);
//   · la tecla PIEL cambia a OBJETO y de vuelta, sin recargar, y se recuerda;
//   · nada se sale de la pantalla y todo lo que se toca mide lo que un dedo necesita.
//   FLIP_URL=http://127.0.0.1:8760 node tests/skin.cjs
'use strict';
const assert = require('node:assert/strict');
const { launch, openFlip, abreCatalogo, aReposo, abreCamaras, aLaVista, ponApariencia } = require('./lib/harness.cjs');
require('./lib/harness.cjs').BASE = true;   // mide la capa base, debajo de los estilos
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const box = (page, selector) => page.evaluate(sel => { const r = document.querySelector(sel).getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), r: Math.round(r.right), b: Math.round(r.bottom) }; }, selector);

(async () => {
  const browser = await launch();
  try {
    const { page, errors } = await openFlip(browser, { sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 30 } });
    await page.waitForTimeout(900);

    // ── De fábrica: INTERFAZ, con el aro elegido de 7 px CSS ──
    const base = await page.evaluate(() => ({ piel: document.body.dataset.piel, guardada: localStorage.getItem('flip.piel'), vw: innerWidth,
      marco: getComputedStyle(document.getElementById('lcd')).display }));
    assert.equal(base.piel, 'interfaz', 'la piel de fábrica');
    assert.equal(base.marco, 'none', 'sin marco de aparato alrededor del visor');
    const top = await box(page, '#shellTop'), deck = await box(page, '#camDeck'), glass = await box(page, '#osd');
    assert.deepEqual([glass.x, glass.r], [7, base.vw - 7], 'el aro reserva 7 px a cada lado');
    const image = await page.evaluate(() => display.getBoundingClientRect().width);
    assert.ok((base.vw - image) / base.vw <= .04, 'el ancho real de la imagen se reduce hasta 4 %: ' + image + ' de ' + base.vw);

    const aro = await page.evaluate(() => {
      const canvas = document.getElementById('siMarcoVisor');
      const marco = canvas.getBoundingClientRect();
      const display = document.getElementById('display'), foto = display.getBoundingClientRect();
      const sx = canvas.width / marco.width, sy = canvas.height / marco.height;
      const centroY = (foto.top + foto.bottom) / 2;
      const px = (x, y) => canvas.getContext('2d').getImageData(
        Math.floor((x - marco.left) * sx), Math.floor((y - marco.top) * sy), 1, 1).data[3];
      return {
        radio: getComputedStyle(display).borderRadius,
        opaco: px(foto.left - 4, centroY),
        centro: px((foto.left + foto.right) / 2, centroY),
        esquinas: [[foto.left + 1, foto.top + 1], [foto.right - 1, foto.top + 1],
          [foto.left + 1, foto.bottom - 1], [foto.right - 1, foto.bottom - 1]].map(([x, y]) => px(x, y)),
      };
    });
    assert.ok(aro.opaco > 0, 'el marco se pinta fuera de la imagen');
    assert.equal(aro.radio, '15px', 'la vista usa el radio interior del aro');
    assert.deepEqual(aro.esquinas, [255, 255, 255, 255], 'detrás de las cuatro puntas se pinta el material opaco del aro');
    assert.equal(aro.centro, 0, 'el material del aro no invade el centro');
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
    await abreCatalogo(page, 'digital');
    assert.equal(await page.locator('#navStrip [data-strip-family]:not([data-nav-previous])').count(), 15);
    assert.equal(await page.locator('#navStrip .portal-look').count(), 0);
    await aReposo(page);
    step('nada cuelga fuera de la pantalla');

    // ── El disparador: la cámara guiña ──
    const eye = () => page.evaluate(() => {
      const shutter = document.getElementById('deckShutter'), open = shutter.querySelector('.silueta .ojo'), closed = shutter.querySelector('.silueta .cerrado');
      return { guino: shutter.classList.contains('guino'), abierto: +getComputedStyle(open).opacity, cerrado: +getComputedStyle(closed).opacity, visible: getComputedStyle(shutter.querySelector('.silueta')).display !== 'none' };
    });
    const shutter = await box(page, '#deckShutter');
    const silhouette = await box(page, '#deckShutter .silueta');
    assert.ok(Math.abs(shutter.w - 69.8) <= 1 && Math.abs(shutter.h - 56) <= 1 && Math.abs(silhouette.h - 56) <= 1, 'el disparador conserva su zona de toque y la mascota usa la altura de la banda');
    assert.ok(Math.abs(silhouette.x + silhouette.w / 2 - shutter.x - shutter.w / 2) <= 1, 'mascota centrada en el disparador');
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
    await page.evaluate(() => _setCamFamily('VFD', 'STD')); await page.waitForTimeout(250);
    const bandKey = page.locator('#navRail [data-nav-open="variants"]');
    const band = { variante: await bandKey.getAttribute('aria-label') };
    assert.equal(await page.locator('#navPicker').isVisible(), false, 'el cajón empieza cerrado');
    const before = await box(page, '#display');
    await bandKey.click();
    assert.equal(await bandKey.getAttribute('aria-expanded'), 'true');
    const drawer = page.locator('#navPicker[open]');
    assert.equal(await drawer.locator('[data-filtro]').count(), 0, 'el cajón no repite los filtros');
    const variants = drawer.locator('[data-nav-variant]');
    assert.equal(await variants.count(), 6);
    for (const k of await variants.all()) assert.ok((await k.boundingBox()).height >= 44);
    assert.equal(band.variante, 'Versión STD de VFD · Cambiar');
    assert.equal(await page.locator('#lcdLook').textContent(), 'VFD · STD');
    assert.equal(await drawer.locator('[aria-current="true"]').innerText(), 'STD');
    assert.deepEqual(await box(page, '#display'), before, 'abrir el cajón conserva el visor');
    await page.keyboard.press('Escape');
    await page.evaluate(() => _setCamFamily('DSI', 'STD')); await page.waitForTimeout(250);
    await page.locator('#cameraVersions [data-version="LGCY"]').click();
    assert.equal(await page.locator('#lcdLook').textContent(), 'DSi · LGCY');
    await abreCamaras(page, 'digital');
    const fila = await page.locator('#cameraFamily [role="tab"]').evaluateAll(keys => ({
      teclas: keys.map(key => key.dataset.group),
      activas: keys.filter(key => key.getAttribute('aria-selected') === 'true').map(key => key.dataset.group),
      medidas: keys.map(key => [key.offsetWidth, key.offsetHeight]),
      // (v166 · la bandeja: abajo van ‹ (44) las tres pestañas a partes iguales y, v181, «todas» (52): (banda − 44 − 52 − 32) / 3)
      ancho: (document.getElementById('cameraContext').getBoundingClientRect().width - 44 - 52 - 32) / 3,
      enteras: keys.every(key => key.scrollWidth <= key.clientWidth && key.getBoundingClientRect().width > 0),
    }));
    assert.deepEqual(fila.teclas, ['film', 'digital', 'custom']);
    assert.deepEqual(fila.activas, ['digital'], 'una sola familia encendida');
    assert.ok(fila.enteras && fila.medidas.every(([w, h]) => Math.abs(w - fila.ancho) <= 1 && h === 44),
      'FILM · DIGITAL · CUSTOM a la vista, a partes iguales y 44 de alto, con su rótulo entero: ' + JSON.stringify(fila));
    await aReposo(page);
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

    // El magenta distingue el material de la tinta y de la imagen ya compuestas.
    const grain = await page.evaluate(() => { const style = getComputedStyle(document.querySelector('#shellTop > .grano')); return { on: document.body.dataset.grano, tesela: style.backgroundImage.includes('brand/silueta/grano.webp') }; });
    assert.deepEqual(grain, { on: 'si', tesela: true }, 'grano de película en la piel nueva (la ficha dice lo que está puesto)');
    const dye = await page.addStyleTag({ content: `
      html body[data-piel] .grano.grano { background: #f0f !important; opacity: 1 !important; }
      body[data-piel].si-grano-piezas:not([data-grano="no"]) {
        --si-g-tinta: linear-gradient(#f0f, #f0f) !important;
        --si-g-tecla: linear-gradient(#f0f, #f0f) !important;
        --si-g-banda-ficha: linear-gradient(#f0f, #f0f) !important;
        --si-g-masc-verde: linear-gradient(#f0f, #f0f) !important;
        --si-g-masc-rojo: linear-gradient(#f0f, #f0f) !important;
        --si-g-masc-azul: linear-gradient(#f0f, #f0f) !important;
        --si-g-tinta-sola: linear-gradient(#f0f, #f0f) !important;
        --si-g-banda-tecla: linear-gradient(#f0f, #f0f) !important;
        --si-grano-op: 1 !important;
      }
      body[data-piel] .si-grano-cuerpo { fill: #f0f; }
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
    const cover = {
      barra: await magenta('#shellLcd', 8),
      disparador: await magenta('#deckShutter .silueta', 11),
      teclas: await magenta('#deckAdjust'),
      banda: await magenta('#cameraContext'),
      ojos: await magenta('#deckShutter .silueta .ojo circle', 5),
      imagen: await magenta('#display', 6),
      toma: await magenta('#deckGallery b', 6),
    };
    await abreCamaras(page, 'digital');
    cover.grupos = await magenta('#cameraFamily [aria-selected="true"]', 3);
    await abreCatalogo(page, 'digital');
    await aLaVista(page, '#navStrip [data-strip-family="DSI"]:not([data-nav-previous])');
    cover.miniatura = await magenta('#navStrip [data-strip-family="DSI"]:not([data-nav-previous]) i', 5);
    await page.keyboard.press('Escape');
    // (v157: la tecla TOMA vacía es una mancha de tecla y lleva su grano; con una toma, la foto va limpia)
    const tomaVacia = await page.evaluate(() => !document.getElementById('deckGallery').classList.contains('has-shot'));
    for (const name of ['barra', 'disparador', 'teclas', 'banda', 'grupos', ...(tomaVacia ? ['toma'] : [])]) {
      assert.ok(cover[name] > 0.1 && cover[name] < 0.995, 'grano debajo de la tinta en ' + name + ': ' + JSON.stringify(cover));
    }
    for (const name of ['ojos', 'imagen', 'miniatura', ...(tomaVacia ? [] : ['toma'])]) {
      assert.equal(cover[name], 0, 'ni una mota sobre ' + name + ': ' + JSON.stringify(cover));
    }
    await page.evaluate(() => flipGrano.set(false));
    assert.equal(await magenta('#shellTop'), 0, 'SIN GRANO lo quita');
    await page.evaluate(() => flipGrano.set(true));
    await dye.evaluate(node => node.remove());
    step('grano opcional debajo de la tinta y fuera de la imagen', cover);

    // ── Cambiar de piel, sin recargar, y que se recuerde ──
    await page.locator('#shellModule').click();
    await ponApariencia(page, { piel: 'objeto' });
    await page.waitForTimeout(500);
    const objeto = await page.evaluate(() => ({ piel: document.body.dataset.piel, marco: getComputedStyle(document.getElementById('lcd')).display !== 'none', silueta: getComputedStyle(document.querySelector('#deckShutter .silueta')).display,
      bandaNueva: document.querySelector('#cameraContext').getBoundingClientRect().height >= 44,
      banda: getComputedStyle(document.querySelector('.si-banda-cabeza')).display }));
    assert.deepEqual(objeto, { piel: 'objeto', marco: true, silueta: 'none', bandaNueva: true, banda: 'none' }, 'la piel OBJETO conserva la nueva banda y su carcasa');
    // En OBJETO el riel de reposo (cuadro, estrella, VARIOS) no lleva tecla clara debajo: va impreso sobre el
    // cuerpo. Con el tema oscuro el cuerpo es azul marino y su tinta tiene que ser clara; con el claro, oscura.
    // (luz de 0 a 100, ya contada la transparencia de la tinta)
    const tintaRiel = tema => page.evaluate(tema => {
      const antes = document.body.dataset.tema; document.body.dataset.tema = tema;
      const luz = sel => { const m = getComputedStyle(document.querySelector(sel)).color.match(/[\d.]+/g).map(Number); return Math.round((0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 2.55 * (m[3] ?? 1)); };
      const r = { enReposo: !!document.querySelector('#cameraHome #gesRiel #gesCuadro'), cuadro: luz('#gesCuadro'), estrella: luz('#gesRiel .ges-estrella') };
      if (antes === undefined) delete document.body.dataset.tema; else document.body.dataset.tema = antes;
      return r;
    }, tema);
    const rielOscuro = await tintaRiel('oscuro'), rielClaro = await tintaRiel('principal');
    assert.ok(rielOscuro.enReposo && rielOscuro.cuadro >= 85 && rielOscuro.estrella >= 55, 'OBJETO oscuro: el cuadro y la estrella se leen sobre el cuerpo azul: ' + JSON.stringify(rielOscuro));
    assert.ok(rielClaro.cuadro <= 20 && rielClaro.estrella <= 45, 'OBJETO claro: tinta oscura sobre el cuerpo crema: ' + JSON.stringify(rielClaro));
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
