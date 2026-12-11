// SALIDA de FILM, exportación del cubo y revelado de fotos en el carrete.
// FLIP_URL=http://127.0.0.1:8772 node tests/film-archivos.cjs
'use strict';
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { launch, openFlip, pickCamera, abreSeccion } = require('./lib/harness.cjs');
const { cube } = require('../docs/film-lut.js');
const { parse, trilinear } = require('./film-lut.cjs');

const stock = 'RETRATO400', look = { stock, ev: 1 / 3, luces: 4, paper: 3, light: 2, cyan: 13, magenta: -9, yellow: 16, copy: 2 / 3, grain: false };
const shades = [[170, 210, 56], [71, 132, 155]];

function attachOrientation(jpeg) {
  // APP1 Exif con un directorio TIFF little endian y una entrada Orientation = 6.
  const app1 = Buffer.from('ffe1002245786966000049492a0008000000010012010300010000000600000000000000', 'hex');
  assert.equal(jpeg.subarray(0, 2).toString('hex'), 'ffd8');
  return Buffer.concat([jpeg.subarray(0, 2), app1, jpeg.subarray(2)]);
}
async function fixture(page, name, w, h, exif = false) {
  const file = await page.evaluate(({ w, h, colors, type }) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    colors.forEach((rgb, i) => { ctx.fillStyle = 'rgb(' + rgb.join(',') + ')'; ctx.fillRect(i * Math.floor(w / 2), 0, w, h); });
    return c.toDataURL(type, 0.98).split(',')[1];
  }, { w, h, colors: shades, type: exif ? 'image/jpeg' : 'image/png' });
  const bytes = Buffer.from(file, 'base64');
  return { name, mimeType: exif ? 'image/jpeg' : 'image/png', buffer: exif ? attachOrientation(bytes) : bytes };
}

(async () => {
  const browser = await launch();
  try {
    const { page, errors } = await openFlip(browser, {
      sceneCamera: { scene: 'roomLit', freeze: 1.4, w: 720, h: 1280, fps: 30 },
      context: { viewport: { width: 395, height: 821 }, screen: { width: 395, height: 821 }, serviceWorkers: 'block' },
    });
    await pickCamera(page, 'FILM', stock);
    await page.waitForFunction(() => flipFilm.state().frame > 3);
    await page.evaluate(values => {
      flipAudioSettings.saveMode = 'roll';
      flipFilm.set(values);
    }, look);
    const edit = page.locator('#deckAdjust');
    const fileKey = page.locator('#filmFiles'), lutKey = page.locator('#filmLut');
    await edit.click();
    await abreSeccion(page, 'film-out');
    for (const height of [821, 741]) {
      await page.setViewportSize({ width: 395, height });
      await page.waitForFunction(h => innerHeight === h, height);
      const measured = await page.evaluate(() => {
        // (v166 · la bandeja: #palettes va con display:contents —su caja mide 0 × 0— y la placa es #cameraContext)
        const host = document.getElementById('palettes');
        const plate = (getComputedStyle(host).display === 'contents' ? document.getElementById('cameraContext') : host).getBoundingClientRect();
        const view = display.getBoundingClientRect();
        // (las teclas de la página SALIDA: desde la v166 las pestañas de sección van a la vista en la fila de abajo)
        const keys = [...host.querySelectorAll('.cs-pane .cs-key')].filter(button => button.offsetParent);
        const rects = keys.map(button => button.getBoundingClientRect());
        const pane = document.getElementById('filmEditPanel'), rail = pane.getBoundingClientRect(), start = pane.scrollLeft;
        const inside = keys.every(key => {
          pane.scrollLeft += key.getBoundingClientRect().left - rail.left;
          const r = key.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          return r.left >= rail.left - 1 && r.right <= rail.right + 1 && r.top >= plate.top - 1 && r.bottom <= plate.bottom + 1 && key.contains(hit);
        });
        pane.scrollLeft = start;
        const disjoint = rects.every((a, i) => rects.slice(i + 1).every(b => a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1));
        return { screen: [innerWidth, innerHeight], captions: keys.map(k => k.textContent), inside, disjoint, below: plate.top >= view.bottom - 1 };
      });
      assert.deepEqual(measured.screen, [395, height]);
      assert.ok(measured.captions.includes('ARCHIVOS') && measured.captions.includes('LUT'));
      assert.ok(measured.inside && measured.disjoint && measured.below, JSON.stringify(measured));
      console.log('✓ SALIDA sin encimados · 395 × ' + height);
    }

    const [download] = await Promise.all([page.waitForEvent('download'), lutKey.click()]);
    assert.equal(download.suggestedFilename(), 'flip-retrato-400.cube');
    const text = readFileSync(await download.path(), 'utf8'), data = parse(text);
    assert.match(text, /^TITLE "FLIP - RETRATO 400"/);
    assert.equal(text, cube({ ...look, calibracion: 'v138' }), 'descarga con el look calibrado activo');
    await page.evaluate(() => flipFilm.calibracion('fabrica'));
    const [factoryDownload] = await Promise.all([page.waitForEvent('download'), lutKey.click()]);
    const factoryText = readFileSync(await factoryDownload.path(), 'utf8');
    assert.equal(factoryText, cube({ ...look, calibracion: 'fabrica' }));
    assert.notEqual(factoryText, text, 'la descarga usa el modo de calibración activo');
    await page.evaluate(() => flipFilm.calibracion('normal'));
    assert.equal((await page.evaluate(() => flipCarrete.list())).length, 0, 'un cubo no es una toma');
    console.log('✓ la tecla LUT descarga 35 937 filas con el look activo');

    const first = await fixture(page, '01.png', 137, 89);
    const large = await fixture(page, '02.png', 3001, 1291);
    const tilted = await fixture(page, '03.jpg', 84, 52, true);
    const bad = { name: 'rota.jpeg', mimeType: 'image/jpeg', buffer: Buffer.from('archivo ilegible') };
    const choose = async files => {
      const [selector] = await Promise.all([page.waitForEvent('filechooser'), fileKey.click()]);
      assert.equal(selector.isMultiple(), true);
      await selector.setFiles(files);
    };
    await page.evaluate(() => {
      const key = document.getElementById('filmFiles'), send = Worker.prototype.postMessage;
      const make = flipFilm.archiveRenderer;
      window.fileCheck = { runs: [], seed: [], main: 0, cancelAt: '' };
      Worker.prototype.postMessage = function (job, ...args) {
        if (job?.file instanceof File) fileCheck.seed.push(job.seed);
        return send.call(this, job, ...args);
      };
      flipFilm.archiveRenderer = function () {
        const engine = make();
        return { ...engine, develop(...args) { fileCheck.main++; return engine.develop(...args); } };
      };
      let start = null;
      new MutationObserver(() => {
        const label = key.textContent, frame = flipFilm.state().frame;
        if (label.startsWith('0/')) start = frame;
        if (label === 'ARCHIVOS' && start !== null) { fileCheck.runs.push(frame - start); start = null; }
        if (label === fileCheck.cancelAt) { fileCheck.cancelAt = ''; key.click(); }
      }).observe(key, { childList: true });
    });

    await choose([first, bad, large, tilted]);
    await page.waitForFunction(() => fileCheck.runs.length === 1, null, { timeout: 30000 });
    const original = await page.evaluate(async ({ values, rgb }) => {
      const blobPixels = async card => {
        const { blob } = await flipCarrete.get(card.id), image = await createImageBitmap(blob);
        const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(image, 0, 0);
        image.close();
        return { size: [canvas.width, canvas.height], at: (u, v) => [...ctx.getImageData(Math.floor(u * canvas.width), Math.floor(v * canvas.height), 1, 1).data].slice(0, 3) };
      };
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const ctx = c.getContext('2d');
      const patch = (color, calibracion) => {
        ctx.fillStyle = 'rgb(' + color.join(',') + ')'; ctx.fillRect(0, 0, 64, 64);
        flipFilm.develop(c, { ...values, luces: values.luces / 10, calibracion, seed: 5 });
        const { data } = flipFilm.read(), i = 4 * (32 * 64 + 32);
        return [...data.slice(i, i + 3)];
      };
      const points = rgb.map(color => patch(color, 'v138')), factory = rgb.map(color => patch(color, 'fabrica'));
      const cards = (await flipCarrete.list()).sort((a, b) => a.filename.localeCompare(b.filename)), data = [];
      for (const [i, card] of cards.entries()) {
        const photo = await blobPixels(card);
        const pixels = i === 2 ? [photo.at(0.5, 0.22), photo.at(0.5, 0.78)] : [photo.at(0.22, 0.5), photo.at(0.78, 0.5)];
        data.push({ size: photo.size, pixels, filename: card.filename });
      }
      return { photos: data, points, factory, frames: fileCheck.runs[0], jobs: fileCheck.seed.length, main: fileCheck.main };
    }, { values: look, rgb: shades });
    assert.deepEqual(original.photos.map(photo => photo.size), [[137, 89], [2560, Math.floor(1291 * 2560 / 3001)], [52, 84]]);
    assert.deepEqual(original.photos.map(photo => Number(photo.filename.match(/_(\d+)\.jpg$/)[1])), [1, 3, 4], 'la cola se salta la foto ilegible');
    for (const photo of original.photos) photo.pixels.forEach((pixel, i) => {
      assert.ok(pixel.every((v, channel) => Math.abs(v - original.points[i][channel]) <= 4), 'parche revelado y orientado ' + pixel + ' frente a ' + original.points[i]);
    });
    const lutErrors = shades.map((rgb, i) => Math.max(...trilinear(data, rgb.map(v => v / 255))
      .map((v, c) => Math.abs(v * 255 - original.points[i][c]))));
    assert.ok(lutErrors.every(err => err < 2), 'LUT descargada frente al revelado calibrado: ' + lutErrors);
    const profileGap = Math.max(...original.points.flatMap((rgb, i) => rgb.map((v, c) => Math.abs(v - original.factory[i][c]))));
    assert.ok(profileGap > 8, 'al menos un parche separa la copia calibrada y la de fábrica: ' + profileGap);
    console.log('✓ LUT/revelado calibrado · error de parches', lutErrors.map(v => v.toFixed(2)), '· separación de fábrica', profileGap);
    assert.ok(original.frames >= 4, 'el visor siguió revelando durante la cola: ' + original.frames);
    assert.deepEqual([original.jobs, original.main], [4, 0], 'las fotos válidas se revelaron en el trabajador');
    console.log('✓ tres fotos en el carrete, una girada por EXIF y una reducida al tope · ' + original.frames + ' cuadros del visor');

    await page.evaluate(() => { flipFilm.set({ grain: true }); fileCheck.cancelAt = '2/4'; });
    await choose(Array.from({ length: 4 }, (_, i) => ({ ...large, name: 'repetida-' + i + '.png' })));
    await page.waitForFunction(() => fileCheck.runs.length === 2);
    const stop = await page.evaluate(async () => {
      const cards = (await flipCarrete.list()).slice(0, 2);
      const imageBytes = await Promise.all(cards.map(async card => (await flipCarrete.get(card.id)).blob.arrayBuffer()));
      const same = imageBytes[0].byteLength === imageBytes[1].byteLength && new Uint8Array(imageBytes[0]).every((v, i) => v === new Uint8Array(imageBytes[1])[i]);
      return { photos: (await flipCarrete.list()).length, seeds: fileCheck.seed.slice(4), same, frames: fileCheck.runs[1] };
    });
    assert.equal(stop.photos, 5, 'cancelar a la mitad deja las dos fotos hechas');
    assert.equal(stop.seeds.length, 2);
    assert.notEqual(stop.seeds[0], stop.seeds[1], 'una semilla por archivo');
    assert.equal(stop.same, false, 'el mismo archivo revelado dos veces tiene grano distinto');
    assert.ok(stop.frames >= 4, 'el visor avanza también mientras se revela con grano');
    console.log('✓ cancelado en 2/4, dos semillas y ' + stop.frames + ' cuadros del visor');

    // Cuando el trabajador no tiene gráfica, la foto se revela en un contexto distinto al visor.
    await page.evaluate(() => {
      const RealWorker = window.Worker;
      flipAudioSettings.saveMode = 'files';
      window.Worker = class extends RealWorker {
        constructor(url, ...opts) {
          if (url === './film-archivos.js') throw new Error('trabajador indisponible');
          super(url, ...opts);
        }
      };
    });
    const [saved] = await Promise.all([page.waitForEvent('download'), choose([first])]);
    assert.match(saved.suggestedFilename(), /^flip_film_.*\.jpg$/);
    await page.waitForFunction(() => fileCheck.runs.length === 3);
    assert.equal((await page.evaluate(() => flipCarrete.list())).length, 6);
    assert.equal(await page.evaluate(() => fileCheck.main), 1);
    assert.equal(await fileKey.isVisible(), true, 'la descarga automática deja visible SALIDA');
    await page.keyboard.press('Escape');
    await pickCamera(page, 'FILM', 'BNCLASICO400');
    await edit.click();
    await abreSeccion(page, 'film-out');
    assert.equal(await lutKey.isVisible(), false, 'el negativo de plata oculta la LUT');
    assert.equal(await fileKey.isVisible(), true, 'el negativo de plata puede revelar archivos');
    assert.deepEqual(errors, []);
    console.log('FILM ARCHIVOS PASS');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
