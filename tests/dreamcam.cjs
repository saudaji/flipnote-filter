// DREAMCAM por las rutas reales de FILM · FOTO y del carrete, con una cámara de lienzo.
// (v166) DREAMCAM no es un interruptor: tocarlo encendido lleva a sus mandos (y Parámetros vuelve a abrir en ellos);
// se apaga con APAGAR, junto a sus mandos, que se lee entero y es un blanco de toque en las dos pieles y los dos temas.
// (v166 · la bandeja) DREAMCAM, con las demás teclas de captura de FILM, vive solo en la pestaña TOMA de Parámetros;
// APAGAR, solo en CUERPO, la primera de la tira de sus mandos.
'use strict';
const assert = require('node:assert/strict');
const { launch, openFlip, cierraPrimera, pickCamera, abreSeccion, aReposo } = require('./lib/harness.cjs');

// DREAMCAM y sus mandos, como se ven: encendido, la sección, sus perillas en la tira y si ENFOQUE se ve sin deslizarla.
const estadoDream = page => page.evaluate(() => {
  const st = flipConsole.state(), chip = flipConsole.knob('dreamFocus'), row = chip && chip.closest('[data-cam-tira]');
  const a = chip && chip.getBoundingClientRect(), r = row && row.getBoundingClientRect();
  return { activo: flipDream.active(), pulsada: document.getElementById('btnFilmDream').getAttribute('aria-pressed'), seccion: st.section,
    mandos: st.knobs.map(knob => knob.label), enfoqueALaVista: !!a && a.width > 0 && a.left >= r.left - 1 && a.right <= r.right + 1 };
});
const tocaDream = async page => {
  await aReposo(page);
  await page.locator('#cameraDream').click();
};
const conMandos = { activo: true, pulsada: 'true', seccion: 'film-body', mandos: ['ENFOQUE', 'BARRIDO', 'DESTELLO'], enfoqueALaVista: true };

const width = 320, height = 240;

function sceneCamera() {
  addEventListener('DOMContentLoaded', () => {
    const draw = FlipScenes.draw;
    FlipScenes.draw = (ctx, w, h, scene, time, options) => {
      if (scene !== 'dreamcam') return draw(ctx, w, h, scene, time, options);
      const fixture = window.dreamFixture || { type: 'frame' };
      ctx.fillStyle = '#0b0a0c';
      ctx.fillRect(0, 0, w, h);
      // Una carta asimétrica para detectar un recorte, un reflejo o franjas en los bordes.
      if (fixture.type === 'frame') {
        for (let i = 0; i < 8; i++) {
          ctx.fillStyle = i % 2 ? '#4f575c' : '#b18b5d';
          ctx.fillRect(i * w / 8, 0, w / 8 + 1, h);
        }
        ctx.fillStyle = '#2b4d81';
        ctx.fillRect(0, 0, w, h * .18);
        ctx.fillStyle = '#234a38';
        ctx.fillRect(0, h * .8, w, h);
        return;
      }
      // Dos medios tonos pequeños fuera de las zonas medidas conservan el relieve del fondo
      // y evitan activar el rescate de una foto negra o plana.
      ctx.fillStyle = '#45404a';
      ctx.fillRect(.05 * w, .07 * h, .17 * w, .14 * h);
      ctx.fillStyle = '#252730';
      ctx.fillRect(.75 * w, .78 * h, .19 * w, .16 * h);
      const position = fixture.type === 'moving'
        ? .25 + .5 * Math.min(1, Math.max(0, (performance.now() - fixture.start) / 2000))
        : .5;
      ctx.fillStyle = fixture.type === 'flare' ? '#ff964a' : '#fff3de';
      ctx.beginPath();
      ctx.arc(position * w, h * .5, (fixture.type === 'flare' ? .038 : .023) * w, 0, Math.PI * 2);
      ctx.fill();
    };
  }, { once: true });
}

async function main() {
  const browser = await launch({ args: ['--ignore-gpu-blocklist'] });
  try {
    const { page, errors } = await openFlip(browser, {
      carrete: true,
      todoCargado: true,
      sceneCamera: { scene: 'dreamcam', w: width, h: 300, fps: 30 },
      setupContext: context => context.addInitScript(sceneCamera),
      context: { serviceWorkers: 'block', viewport: { width: 395, height: 821 } },
    });
    await cierraPrimera(page);
    await pickCamera(page, 'FILM', 'CINE500T');
    await page.evaluate(async ({ width, height }) => {
      await flipFilm.ready('CINE500T');
      const dims = _getFlipRecordDimensions;
      _getFlipRecordDimensions = (canvas, options) => options?.photo ? { width, height } : dims(canvas, options);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const set = (focus, sweep, flare) => {
        ['dreamFocus', 'dreamSweep', 'dreamFlare'].forEach((id, i) => {
          const knob = document.getElementById(id);
          knob.value = [focus, sweep, flare][i];
          knob.dispatchEvent(new Event('input', { bubbles: true }));
        });
      };
      const tick = () => new Promise(resolve => vid.requestVideoFrameCallback(resolve));
      async function photo(type = 'frame') {
        const fixture = window.dreamFixture = { type, start: Infinity };
        await tick();
        await tick();
        fixture.start = performance.now();
        const blob = await cameraPhoto();
        if (!blob) throw Error('Faltó el JPG de FILM');
        const bitmap = await createImageBitmap(blob);
        ctx.drawImage(bitmap, 0, 0);
        bitmap.close();
        const data = ctx.getImageData(0, 0, width, height).data;
        const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())),
          byte => byte.toString(16).padStart(2, '0')).join('');
        return { data, hash, shot: flipObturador.state().lastShot, path: flipPhotoInfo()?.from };
      }
      const colorAt = (data, x, y) => {
        const i = (y * width + x) * 4;
        return [data[i], data[i + 1], data[i + 2]].map(v => (v / 255) ** 2.2);
      };
      const luma = rgb => .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2];
      function mean(data, x0 = 0, x1 = width, y0 = 0, y1 = height) {
        let total = 0;
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) total += luma(colorAt(data, x, y));
        }
        return total / ((x1 - x0) * (y1 - y0));
      }
      const peak = (data, left, right) => {
        let value = 0;
        for (let x = Math.ceil(left); x < right; x++) value = Math.max(value, mean(data, x - 1, x + 2, height / 2 - 1, height / 2 + 2));
        return value;
      };
      const sharpness = data => {
        let energy = 0;
        for (let x = 1; x < width - 1; x++) {
          const a = luma(colorAt(data, x - 1, height / 2)), b = luma(colorAt(data, x + 1, height / 2));
          energy += (a - b) ** 2;
        }
        return energy;
      };
      window.dreamBench = { set, photo, mean, colorAt, peak, sharpness, width, height };
    }, { width, height });

    await page.locator('#deckAdjust').click();
    const panel = () => page.evaluate(() => flipConsole.state());
    const ordinary = await panel();
    const before = await page.evaluate(async () => {
      flipFilm.set({ velocidad: 2 });
      return (await dreamBench.photo()).hash;
    });
    // (v181: las teclas de captura van en CUERPO; DREAMCAM, además, en la banda a un toque)
    assert.equal(await page.locator('#btnFilmDream').isVisible(), false, 'DREAMCAM no sale en CÁMARA: vive en CUERPO');
    await abreSeccion(page, 'film-body');
    const toma = await panel();
    assert.equal(toma.section, 'film-body');
    await page.locator('#btnFilmDream').click();
    const dream = await panel();
    assert.equal(dream.section, 'film-body');
    assert.deepEqual(dream.knobs.map(knob => knob.label), ['ENFOQUE', 'BARRIDO', 'DESTELLO']);
    assert.deepEqual(dream.sections, ordinary.sections);
    // Un segundo toque, encendido (en TOMA, donde vive), no lo apaga: lo deja en sus mandos.
    await tocaDream(page);   // (v181: la tecla de la banda, a un toque)
    assert.deepEqual(await estadoDream(page), conMandos, 'un segundo toque a DREAMCAM encendido lo deja activo y con sus tres mandos a la vista');
    // La queja: encender, cerrar Parámetros para disparar, volver a abrirlos y tocar DREAMCAM para seguir ajustando.
    await page.locator('#btnCamEditClose').click();
    await page.waitForFunction(() => !document.body.classList.contains('cam-edit-open'));
    await page.locator('#deckAdjust').click();
    await page.waitForFunction(() => document.body.classList.contains('cam-edit-open'));
    await page.waitForTimeout(200);
    const reabierto = await estadoDream(page);
    await tocaDream(page);   // (v181: la tecla de la banda, a un toque)
    const tocado = await estadoDream(page);
    assert.deepEqual({ reabierto, tocado }, { reabierto: conMandos, tocado: conMandos }, 'al reabrir Parámetros con DREAMCAM encendido caen sus mandos, y tocarlo para seguir ajustando no lo apaga');
    await abreSeccion(page, 'cam');
    assert.deepEqual((await panel()).knobs.map(knob => knob.id), ordinary.knobs.map(knob => knob.id));
    const fueraDeSusMandos = await page.evaluate(() => document.getElementById('btnDreamOff').getBoundingClientRect().width);
    assert.equal(fueraDeSusMandos, 0, 'APAGAR vive junto a sus mandos: no sale en la sección CÁMARA');
    // Desde otra sección (CÁMARA → TOMA), tocarlo encendido también lleva a sus mandos; en TOMA tampoco sale APAGAR.
    await abreSeccion(page, 'film-body');
    assert.deepEqual(await estadoDream(page), conMandos, 'su pestaña, con DREAMCAM encendido, lleva a sus mandos');
    await tocaDream(page);
    assert.deepEqual(await estadoDream(page), conMandos, 'desde CÁMARA, por TOMA, DREAMCAM encendido lleva a sus mandos');
    // APAGAR lo apaga, vuelve a la sección de antes y la foto vuelve a ser la de siempre.
    await page.locator('#btnDreamOff').click();
    const apagado = await page.evaluate(() => ({ activo: flipDream.active(), pulsada: document.getElementById('btnFilmDream').getAttribute('aria-pressed'), apagar: document.getElementById('btnDreamOff').hidden, seccion: flipConsole.state().section }));
    assert.deepEqual(apagado, { activo: false, pulsada: 'false', apagar: true, seccion: toma.section }, 'APAGAR lo apaga, se esconde y vuelve a la sección de antes (TOMA, desde donde se encendió)');
    assert.deepEqual((await panel()).knobs.map(knob => knob.id), toma.knobs.map(knob => knob.id));
    const after = await page.evaluate(async () => ({ velocidad: flipFilm.settings().velocidad, hash: (await dreamBench.photo()).hash }));
    assert.equal(after.velocidad, 2);
    assert.equal(after.hash, before);
    console.log('✓ Consola, pestañas, segundo toque, reabrir y APAGAR; foto restaurada SHA-256', after.hash);

    const optical = await page.evaluate(async () => {
      const { set, photo, mean, colorAt, peak, sharpness, width: w, height: h } = dreamBench;
      flipFilm.set({ velocidad: 0, grain: false });
      const normal = await photo();
      document.getElementById('btnFilmDream').click();
      set(0, 2, 0);
      const sharp = await photo();
      set(10, 0, 0);
      const soft = await photo();
      // El primer y último octavo llegan al borde. Las transiciones de la carta
      // dan la posición del recorte aun cuando el revelado cambie su luminosidad.
      const edgeRatios = [normal, sharp].flatMap(({ data }) => [[1, 10], [w - 2, w - 11]]
        .map(([edge, inside]) => mean(data, edge, edge + 1, 55, 150) / mean(data, inside, inside + 1, 55, 150)));
      function landmark(data, boundary) {
        let best = { x: boundary, gradient: 0 };
        for (let x = boundary - 7; x <= boundary + 7; x++) {
          const gradient = Math.abs(mean(data, x, x + 1, 55, 150) - mean(data, x - 1, x, 55, 150));
          if (gradient > best.gradient) best = { x, gradient };
        }
        return best.x;
      }
      const framingOffset = Math.max(...[1, 2, 3, 4, 5, 6, 7].map(i =>
        Math.abs(landmark(normal.data, w * i / 8) - landmark(sharp.data, w * i / 8))));
      set(0, 0, 0);
      const short = await photo('quiet');
      set(0, 4, 0);
      const long = await photo('quiet');
      set(0, 3, 0);
      const moving = await photo('moving');
      const quietPeak = peak(long.data, .4 * w, .6 * w);
      const movingPeak = peak(moving.data, .35 * w, .65 * w);
      const quietSide = peak(long.data, .34 * w, .43 * w);
      set(0, 0, 0);
      const without = await photo('flare');
      set(0, 0, 10);
      const withFlare = await photo('flare');
      const light = (data, x) => colorAt(data, Math.round(w * x), h / 2);
      const halo = light(withFlare.data, .75).map((v, i) => v - light(without.data, .75)[i]);
      const far = mean(withFlare.data, .94 * w | 0, .97 * w | 0, 116, 125) -
        mean(without.data, .94 * w | 0, .97 * w | 0, 116, 125);
      return {
        sharpness: sharpness(soft.data) / sharpness(sharp.data),
        edgeRatios, framingOffset,
        relativeMean: mean(long.data) / mean(short.data),
        quietPeak, movingPeak, quietSide, halo, far,
        one: sharp.shot, moving: moving.shot, route: moving.path,
      };
    });
    console.log('Medidas de DREAMCAM', JSON.stringify(optical));
    assert.ok(optical.framingOffset <= 2 && optical.edgeRatios.every(ratio => ratio > .80 && ratio < 1.25), 'mismo encuadre sin franjas');
    assert.ok(optical.sharpness < .65, 'ENFOQUE máximo reduce la nitidez');
    assert.ok(Math.abs(optical.relativeMean - 1) <= .03, 'exposición media quieta entre ¼ s y 4 s');
    assert.ok(optical.movingPeak / optical.quietPeak >= .60, 'pico de la estela ≥ 60 % de la luz quieta');
    assert.ok(optical.quietSide < optical.movingPeak * .20, 'la luz quieta no produce estela');
    assert.ok(optical.halo[0] > .002 && optical.halo[0] > optical.halo[1] * 1.3 &&
      optical.halo[0] > optical.halo[2] * 1.3, 'halo cálido a un cuarto del ancho');
    assert.ok(optical.far < .02, 'el negro lejano conserva su nivel');
    assert.equal(optical.route, 'dreamcam-2s');
    assert.ok(Math.abs(optical.one.segundos - 1) <= .05 && optical.one.cuadros >= 10, 'acumulación de 1 s');

    // APAGAR, junto a los mandos de DREAMCAM: un blanco de toque de 44 × 44 o más, su rótulo entero en un renglón a
    // 360 px de ancho, con la misma ficha que DREAMCAM y letra legible sobre su tecla en las dos pieles y los dos temas.
    {
      const vista = page.viewportSize();
      const antes = await page.evaluate(() => ({ piel: flipPiel.get(), tema: document.body.dataset.tema }));
      await page.setViewportSize({ width: 360, height: 740 });
      const medidas = [];
      for (const piel of ['interfaz', 'objeto']) for (const tema of ['principal', 'oscuro']) {
        await page.evaluate(([p, t]) => { flipPiel.set(p); flipRollo.setTheme(t); }, [piel, tema]);
        await page.waitForTimeout(350);
        // (con DREAMCAM encendido, Parámetros abre en sus mandos)
        if (!await page.evaluate(() => document.body.classList.contains('cam-edit-open'))) await page.locator('#deckAdjust').click();
        if ((await panel()).section !== 'film-body') await abreSeccion(page, 'film-body');
        await page.locator('#btnDreamOff').scrollIntoViewIfNeeded();
        await page.waitForTimeout(150);
        medidas.push(await page.evaluate(donde => {
          const b = document.getElementById('btnDreamOff'), d = document.getElementById('btnFilmDream');
          // (v166: DREAMCAM no sale en CUERPO; APAGAR se mide contra la tecla de captura apagada —FALSO COLOR, su misma
          //  tecla sin pulsar— y contra la ficha de sus mandos —ENFOQUE—, que es la de la tira)
          const f = document.getElementById('btnFilmFalso'), enfoque = flipConsole.knob('dreamFocus');
          const r = b.getBoundingClientRect(), row = b.closest('[data-cam-tira]').getBoundingClientRect();
          const rango = document.createRange(); rango.selectNodeContents(b);
          const t = rango.getBoundingClientRect(), cs = getComputedStyle(b), ds = getComputedStyle(d), fs = getComputedStyle(f);
          const rgb = text => (text.match(/[\d.]+/g) || []).map(Number);
          const opaco = c => c.length >= 3 && (c.length < 4 || c[3] > .5);
          // (el fondo de la letra: la mancha de la tecla —su ::before en INTERFAZ— o el primer fondo opaco de la cadena)
          let fondo = getComputedStyle(b, '::before').content !== 'none' && opaco(rgb(getComputedStyle(b, '::before').backgroundColor))
            ? rgb(getComputedStyle(b, '::before').backgroundColor) : null;
          for (let n = b; n && !fondo; n = n.parentElement) { const c = rgb(getComputedStyle(n).backgroundColor); if (opaco(c)) fondo = c; }
          const lum = c => { const [x, y, z] = c.slice(0, 3).map(v => v / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * x + .7152 * y + .0722 * z; };
          const l1 = lum(rgb(cs.color)), l2 = lum(fondo || [255, 255, 255]), l3 = lum(rgb(ds.color)), er = enfoque.getBoundingClientRect();
          // (la misma tecla y letra que DREAMCAM —su fondo, el de la tecla de captura sin pulsar— y la ficha de la tira)
          return { donde, texto: b.textContent.trim(), w: +r.width.toFixed(1), h: +r.height.toFixed(1), renglones: rango.getClientRects().length,
            cabe: t.left >= r.left - 1 && t.right <= r.right + 1 && t.top >= r.top - 1 && t.bottom <= r.bottom + 1,
            aLaVista: r.left >= row.left - 1 && r.right <= row.right + 1,
            comoDream: cs.backgroundColor === fs.backgroundColor && getComputedStyle(b, '::before').backgroundColor === getComputedStyle(f, '::before').backgroundColor
              && cs.fontSize === ds.fontSize && cs.fontWeight === ds.fontWeight && cs.fontSize === fs.fontSize && cs.fontWeight === fs.fontWeight
              && er.width > 0 && Math.abs(r.height - er.height) < .5 && Math.abs(r.width - er.width) < .5,
            contraste: +((Math.max(l1, l2) + .05) / (Math.min(l1, l2) + .05)).toFixed(2),
            contrasteDream: +((Math.max(l3, l2) + .05) / (Math.min(l3, l2) + .05)).toFixed(2) };
        }, piel + '/' + tema));
      }
      console.log('APAGAR a 360 px', JSON.stringify(medidas));
      for (const m of medidas) {
        assert.ok(m.texto === 'APAGAR' && m.w >= 44 && m.h >= 44 && m.renglones === 1 && m.cabe && m.aLaVista && m.comoDream && m.contraste >= 4.5,
          'APAGAR en ' + m.donde + ': 44 × 44 o más, rótulo entero, como DREAMCAM y legible: ' + JSON.stringify(m));
      }
      await page.evaluate(([p, t]) => { flipPiel.set(p); if (t) flipRollo.setTheme(t); }, [antes.piel, antes.tema]);
      await page.setViewportSize(vista);
      await page.waitForTimeout(300);
      console.log('✓ APAGAR medido en las dos pieles y los dos temas');
    }

    await page.locator('#btnCamEditClose').click();
    const count = await page.evaluate(async () => {
      dreamFixture = { type: 'frame' };
      dreamBench.set(5, 4, 5);
      return (await flipCarrete.stats()).count;
    });
    await page.locator('#deckShutter').click();
    await page.locator('#dreamGuide').waitFor();
    await page.waitForFunction(() => flipObturador.state().cuadros >= 3);
    await page.locator('#deckShutter').click();
    await page.locator('#dreamGuide').waitFor({ state: 'hidden' });
    await page.waitForFunction(async previous => (await flipCarrete.stats()).count > previous, count);
    const cut = await page.evaluate(() => flipObturador.state().lastShot);
    assert.ok(cut.segundos > 0 && cut.segundos < 3 && cut.cuadros >= 3);
    assert.deepEqual(errors, []);
    console.log('✓ Guía, corte al toque y foto en carrete', cut.segundos, 's');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
