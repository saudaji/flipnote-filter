// DREAMCAM por las rutas reales de FILM · FOTO y del carrete, con una cámara de lienzo.
'use strict';
const assert = require('node:assert/strict');
const { launch, openFlip, cierraPrimera, pickCamera } = require('./lib/harness.cjs');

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
    await page.locator('#btnFilmDream').click();
    const dream = await panel();
    assert.equal(dream.section, 'film-body');
    assert.deepEqual(dream.knobs.map(knob => knob.label), ['ENFOQUE', 'BARRIDO', 'DESTELLO']);
    assert.deepEqual(dream.sections, ordinary.sections);
    await page.locator('#csSections [data-sec="cam"]').click();
    assert.deepEqual((await panel()).knobs.map(knob => knob.id), ordinary.knobs.map(knob => knob.id));
    await page.locator('#btnFilmDream').click();
    const after = await page.evaluate(async () => ({ velocidad: flipFilm.settings().velocidad, hash: (await dreamBench.photo()).hash }));
    assert.equal(after.velocidad, 2);
    assert.equal(after.hash, before);
    console.log('✓ Consola, pestañas y foto restaurada SHA-256', after.hash);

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
