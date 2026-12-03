// Dispara desde el mando, vuelve a leer el JPEG del carrete y mide sus píxeles.
// El límite simulado solo afecta a los lienzos 2D de captura, nunca al sensor simulado.
'use strict';
const assert = require('node:assert/strict');
const { launch, openFlip, pickCamera } = require('./lib/harness.cjs');

(async () => {
  const browser = await launch();
  try {
    const { page, errors } = await openFlip(browser, {
      carrete: true, sceneCamera: { scene: 'roomLit', w: 720, h: 1280, fps: 30 },
    });
    await page.evaluate(async () => {
      const input = document.createElement('canvas');
      const images = [];
      for (const [w,h] of [[3024,4032], [4284,5712], [6048,8064]]) {
        input.width = w; input.height = h;
        const x = input.getContext('2d');
        x.fillStyle = '#777'; x.fillRect(0, 0, w, h);
        x.drawImage(vid, (w - h * 9 / 16) / 2, 0, h * 9 / 16, h);
        const blob = await new Promise(done => input.toBlob(done, 'image/jpeg', .9));
        if (!blob?.size) throw Error('No se pudo preparar la toma simulada');
        images.push(blob);
      }
      input.width = input.height = 0;
      window.ImageCapture = class { async takePhoto() { return images[window.__entrada]; } };
      flipAudioSettings.resolution = 'max';
      const encode = HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob = function (...args) {
        if (window.__modo === 'jpeg') {
          window.__modo = '';
          const black = document.createElement('canvas');
          black.width = 32; black.height = 24;
          black.getContext('2d').fillRect(0,0,32,24);
          return encode.apply(black,args);
        }
        return encode.apply(this,args);
      };
      const original = _getCamRecordingOptions;
      const proto = CanvasRenderingContext2D.prototype;
      const read = proto.getImageData;
      proto.getImageData = function (...args) {
        if (window.__modo === 'limite' && this.canvas.width * this.canvas.height > 2e6)
          return new ImageData(args[2], args[3]);
        return read.apply(this, args);
      };
      _getCamRecordingOptions = function () {
        const opts = original();
        const draw = opts.renderFrame;
        opts.renderFrame = frame => {
          if (window.__modo === 'plana' || window.__modo === 'negra' ||
              (window.__modo === 'limite' && frame.width * frame.height > 2e6)) {
            frame.ctx.fillStyle = window.__modo === 'plana' ? '#777' : '#000';
            frame.ctx.fillRect(0, 0, frame.width, frame.height);
          } else draw(frame);
        };
        return opts;
      };
      window.__muestra = source => {
        const c = document.createElement('canvas');
        c.width = 32; c.height = 24;
        const x = c.getContext('2d');
        x.drawImage(source, 0, 0, c.width, c.height);
        const data = x.getImageData(0, 0, c.width, c.height).data;
        const px = [];
        for (let i = 0; i < data.length; i += 4) px.push(.299*data[i]+.587*data[i+1]+.114*data[i+2]);
        c.width = c.height = 0;
        return { luz: +(px.reduce((a,b) => a+b,0)/px.length).toFixed(1), rango: Math.max(...px)-Math.min(...px), px };
      };
      // El mismo instante que lee el disparador, antes de la toma del sensor.
      btnCap.addEventListener('click', () => { window.__visor = window.__muestra(display); }, true);
    });
    const cameras = [];
    for (const group of ['film','digital','custom']) {
      await page.locator('#deckGroups [data-group="'+group+'"]').click();
      await page.waitForFunction(g => document.querySelector('#deckGroups .is-on')?.dataset.group === g, group);
      const tiles = await page.locator('#deckLooks [data-family]:visible').evaluateAll(nodes =>
        nodes.map(n => [n.dataset.family, n.dataset.variant || '']));
      assert.ok(tiles.length);
      cameras.push(...tiles);
    }
    assert.equal(cameras.length, 32, 'deben recorrerse las 32 cámaras');
    const failures = [];
    async function shoot(family, variant, entrada, mode) {
      await page.evaluate(([i,m]) => { window.__entrada=i; window.__modo=m; }, [entrada,mode]);
      // El mando principal de ESCÁNER guarda una textura. Su acción FOTO comparte btnCapture.
      if (family === 'ESCANER') await page.evaluate(() => btnCap.click());
      else await page.locator('#deckShutter').click();
      const deadline = Date.now() + 25000;
      while (!(await page.evaluate(async () => !_photoBusy && (await flipCarrete.list()).length))) {
        if (Date.now() > deadline) throw Error('No llegó al carrete ' + JSON.stringify(await page.evaluate(() => ({ info: flipPhotoInfo(), fotos: window.flipBitacora?.fotos?.().slice(-1), camFamily, camMode }))));
        await page.waitForTimeout(70);
      }
      const r = await page.evaluate(async () => {
        const [card] = await flipCarrete.list();
        const {blob} = await flipCarrete.get(card.id);
        const bmp = await createImageBitmap(blob);
        const photo = window.__muestra(bmp), visor = window.__visor;
        const diff = photo.px.reduce((sum, val, i) => sum+Math.abs(val-visor.px[i]),0)/photo.px.length;
        const size = [bmp.width,bmp.height];
        bmp.close(); await flipCarrete.remove([card.id]);
        const log = JSON.parse(localStorage.getItem('flip.bitacora') || '[]').filter(d => d.que === 'foto').pop();
        return { size, luz: photo.luz, rango: Math.round(photo.rango), visor: visor.luz, diff, red: log?.red, camino: flipPhotoInfo()?.from, tope: log?.tope, toma:log?.toma };
      });
      let ok = r.luz > 5 && r.rango > 4;
      if (mode === 'limite') ok &&= r.size[0]*r.size[1] <= 2e6 && r.size[0]*r.size[1] > 1.95e6 && r.red === false;
      if (['negra','plana','jpeg'].includes(mode)) ok &&= r.diff < 6 && r.red && r.camino === 'visor';
      const label = [family,variant,[12,24,48][entrada],mode].join(' ');
      console.log(ok ? 'OK' : 'FALLO', label, JSON.stringify(r));
      if (!ok) failures.push(label);
    }
    for (const [family, variant] of cameras) {
      await pickCamera(page, family, variant || undefined);
      await page.waitForFunction(([f,v]) => camFamily === f && (!v || camVariant === v), [family,variant]);
      await page.waitForTimeout(400);
      for (const i of [0,1,2]) await shoot(family,variant,i,'limite');
    }
    await pickCamera(page, 'FILM', 'RETRATO400');
    await page.waitForTimeout(550);
    for (const mode of ['negra','plana','jpeg']) await shoot('FILM','RETRATO400',0,mode);
    await pickCamera(page, 'ESCANER');
    await page.waitForTimeout(500);
    for (const i of [0,1,2]) {
      const previous = await page.evaluate(n => { window.__entrada=n; window.__modo='limite'; return flipEscaner.state().lastSave?.id; }, i);
      await page.locator('#deckShutter').click();
      await page.waitForFunction(id => !flipEscaner.escaneando() && flipEscaner.state().lastSave?.id != null && flipEscaner.state().lastSave.id !== id, previous ?? null);
      const texture = await page.evaluate(async () => {
        const row = await flipTexturas.get(flipEscaner.state().lastSave.id);
        const image = await createImageBitmap(row.blob);
        const {luz,rango} = window.__muestra(image); image.close();
        return {luz,rango};
      });
      assert.ok(texture.luz > 5 && texture.rango > 4);
      console.log('TEXTURA', [12,24,48][i], JSON.stringify(texture));
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(failures, []);
    console.log('FOTO-RESCATE PASS');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode=1; });
