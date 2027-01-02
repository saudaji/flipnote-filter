// FLASH y ENFOQUE con el obturador real de la app y una pista simulada.
'use strict';
const assert = require('node:assert/strict');
const { launch, openFlip, ENGINE } = require('./lib/harness.cjs');

(async () => {
  const browser = await launch();
  try {
    // (lee motores por su global, sin pasar por la interfaz: los pide ya cargados)
    const { page, errors } = await openFlip(browser, { todoCargado: true,
      boot: false, piel: process.env.FLIP_PIEL,
      sceneCamera: { scene: 'diagonal', w: 480, h: 360, fps: 30, torch: true, rango: true },
      context: { viewport: { width: 395, height: 821 } },
    });
    await page.evaluate(() => {
      const real = navigator.mediaDevices.getUserMedia;
      const controls = window.cuerpoPrueba = { mode: 'destello', focus: true, delay: 70, commands: [], photos: [], tracks: [], failure: false };
      navigator.mediaDevices.getUserMedia = async constraints => {
        const media = await real(constraints), track = media.getVideoTracks()[0];
        if (!track) return media;
        const mode = controls.mode, withFocus = controls.focus;
        const settings = track.getSettings, capabilities = track.getCapabilities, apply = track.applyConstraints, stop = track.stop;
        const snap = { focusMode: 'continuous', focusDistance: 1, torch: false, turnedOn: -Infinity };
        track.getCapabilities = () => ({
          ...capabilities(), torch: ['linterna', 'destello-sin-luz'].includes(mode) ? [false, true] : [false],
          ...(withFocus ? { focusMode: ['manual', 'continuous'], focusDistance: { min: .105, max: 5.905, step: .02 } } : {}),
        });
        track.getSettings = () => ({ ...settings(), torch: snap.torch, focusMode: snap.focusMode, focusDistance: snap.focusDistance });
        track.applyConstraints = async config => {
          await apply({ ...config, advanced: config.advanced?.map(({ torch, ...entry }) => entry) });
          const requested = Object.assign({}, config, ...config.advanced || []);
          if (requested.focusMode && (requested.focusMode !== snap.focusMode || requested.focusDistance !== snap.focusDistance)) {
            snap.focusMode = requested.focusMode;
            if (requested.focusDistance != null) snap.focusDistance = requested.focusDistance;
            controls.commands.push({ focus: snap.focusMode, distance: requested.focusDistance, track: track.id });
          }
          if ('torch' in requested && requested.torch !== snap.torch) {
            snap.torch = requested.torch;
            if (snap.torch) snap.turnedOn = performance.now();
            controls.commands.push({ torch: snap.torch, track: track.id });
          }
        };
        track.stop = () => { snap.torch = false; snap.focusMode = 'continuous'; stop(); };
        track.flashSim = { mode, snap };
        controls.tracks.push(track);
        return media;
      };
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function (source, ...args) {
        if (typeof vid !== 'undefined' && source === vid) {
          const snap = source.srcObject?.getVideoTracks()[0]?.flashSim?.snap;
          if (snap?.torch && this.canvas.width === 24) {
            const ms = performance.now() - snap.turnedOn;
            const trace = [[0, 48], [150, 73], [300, 100], [430, 100], [600, 66], [1000, 61], [1450, 56]];
            const next = trace.findIndex(([at]) => at > ms);
            let y = 56;
            if (next > 0) {
              const [start, low] = trace[next - 1], [end, high] = trace[next];
              y = low + (high - low) * (ms - start) / (end - start);
            }
            if (controls.unstable) y = 90 + 39 * Math.sin(ms / 24);
            this.fillStyle = 'rgb(' + Array(3).fill(Math.round(y)).join(',') + ')';
            this.fillRect(0, 0, this.canvas.width, this.canvas.height);
            return;
          }
        }
        return draw.call(this, source, ...args);
      };
      window.ImageCapture = class {
        constructor(track) { this.track = track; }
        async getPhotoCapabilities() {
          return { fillLightMode: this.track.flashSim.mode.includes('destello') ? ['off', 'auto', 'flash'] : ['off'] };
        }
        async takePhoto(options) {
          const { track } = this, { mode, snap } = track.flashSim;
          controls.photos.push({ mode: options?.fillLightMode, torch: snap.torch, fromTorch: performance.now() - snap.turnedOn });
          await new Promise(resolve => setTimeout(resolve, controls.delay));
          if (controls.failure) throw Error('Fallo simulado');
          const canvas = document.createElement('canvas');
          canvas.width = 480;
          canvas.height = 360;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#1f2623';
          ctx.fillRect(0, 0, 480, 360);
          const lit = (options?.fillLightMode === 'flash' && mode === 'destello') || snap.torch;
          ctx.fillStyle = lit ? '#d9d2b9' : '#5a554a';
          ctx.fillRect(40, 40, 280, 200);
          return new Promise(resolve => canvas.toBlob(resolve));
        }
      };
    });
    await page.locator('#btnSplashOriginal').click();
    await page.waitForFunction(() => vid.videoWidth > 0);
    await page.evaluate(() => { _setCamFamily('FILM'); _applyCamState(); });
    await page.waitForFunction(() => flipFilmCuerpo.state().destello && flipFilm.state().gl);
    await page.evaluate(() => _toggleCamEdit(true));
    // (v166: FLASH y las demás teclas de captura viven en la pestaña TOMA de Parámetros; ACUTANCIA y ENFOQUE,
    //  en CUERPO. La rueda va en su propia fila, bajo la tira: las cajas se separan 8 px a lo ancho o a lo alto)
    await page.evaluate(() => flipConsole.section('film-body'));
    await page.waitForFunction(() => document.getElementById('btnFilmFlash').offsetWidth > 0);
    await page.waitForTimeout(380);
    const mideSeccion = () => page.evaluate(() => {
      const shown = el => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
      const bank = document.querySelector('#filmEditPanel .cs-bank');
      const chips = [...bank.querySelectorAll('.cs-chip[data-input]')].filter(shown);
      const keys = document.getElementById('filmCapturaKeys');
      const buttons = [...keys.querySelectorAll('button:not([hidden])')].filter(shown);
      const labels = chips.flatMap(chip => [...chip.querySelectorAll('.cs-name,.cs-number')]);
      const textFits = [...buttons,...labels].every(el => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const text = range.getBoundingClientRect(), box = el.closest('button').getBoundingClientRect();
        return range.getClientRects().length === 1 && text.left >= box.left - 1 && text.right <= box.right + 1
          && text.top >= box.top - 1 && text.bottom <= box.bottom + 1;
      });
      const wheel = [...bank.querySelectorAll('[role="slider"]')].find(shown);
      const rects = [...(wheel ? [wheel] : []), ...chips, ...buttons].map(el => el.getBoundingClientRect());
      const apart = (a, b) => b.left >= a.right + 7.99 || a.left >= b.right + 7.99 || b.top >= a.bottom + 7.99 || a.top >= b.bottom + 7.99;
      return {textFits, controls:chips.slice(-2).map(chip => chip.dataset.input), botones: buttons.map(b => b.id), rueda: !!wheel,
        noOverlap:rects.every((a, i) => rects.slice(i + 1).every(b => apart(a, b)))};
    });
    const toma = await mideSeccion();
    assert.ok(toma.botones.includes('btnFilmFlash') && toma.textFits && toma.noOverlap,
      'CUERPO: FLASH y las teclas de captura enteras y sin cruzarse: ' + JSON.stringify(toma));
    // (v140: ACUTANCIA y ENFOQUE viven en la página CUERPO de la consola)
    await page.evaluate(() => flipConsole.section('film-body'));
    await page.locator('#filmEditPanel .cs-chip[data-input="filmAcutancia"]').waitFor();
    await page.waitForTimeout(200);
    const layout = await mideSeccion();
    assert.deepEqual(layout, {textFits:true,controls:['filmFocus','filmAcutancia'],botones:['btnFilmDream','btnFilmProteger','btnFilmDoble','btnFilmFalso','btnFilmFlash'],rueda:true,noOverlap:true});
    await page.evaluate(() => { flipConsole.section('cam'); _toggleCamEdit(false); });
    const shot = (measure = false) => page.evaluate(async measure => {
      const takePhoto = flipFilmCuerpo.takePhoto, samples = {};
      if (measure) flipFilmCuerpo.takePhoto = (video, matchFraming) => takePhoto(video, matchFraming, samples);
      try {
        const ok = !!await cameraPhoto();
        return { ok, info: flipPhotoInfo(), body: flipFilmCuerpo.state(), samples };
      } finally { flipFilmCuerpo.takePhoto = takePhoto; }
    }, measure);
    const arm = () => page.evaluate(() => document.getElementById('btnFilmFlash').click());
    const reopen = (mode, facing = 'environment', focus = true) => page.evaluate(async ([mode, facing, focus]) => {
      Object.assign(cuerpoPrueba, { mode, focus, failure: false, delay: 70, unstable: false });
      await startCamera(facing);
      _setCamFamily('FILM');
      _applyCamState();
    }, [mode, facing, focus]);
    const settings = () => page.evaluate(() => cuerpoPrueba.tracks.at(-1).getSettings());
    const torchCommands = () => page.evaluate(() => cuerpoPrueba.commands.filter(c => 'torch' in c).map(c => c.torch));
    assert.deepEqual(await page.evaluate(() => [flipFilmCuerpo.state().flash, flipFilm.settings().acutancia, flipFilmCuerpo.state().focus]), [false, 0, 0]);

    await arm();
    assert.deepEqual(await torchCommands(), [], 'la tecla no altera el visor');
    assert.equal((await settings()).torch, false);
    assert.equal(await page.evaluate(() => {
      flipCaptura.set({ proteger: true });
      return flipCaptura.wantsBracket();
    }), false);
    const native = await shot();
    assert.equal(native.ok, true);
    assert.equal(native.info.from, 'destello');
    const nativeReads = await page.evaluate(() => cuerpoPrueba.photos.map(p => [p.mode, p.torch]));
    assert.deepEqual(nativeReads, [['off', false], ['flash', false]], 'control sin luz y toma iluminada');
    assert.ok(native.body.last.verificacion.media > 1);
    assert.deepEqual(await torchCommands(), []);
    assert.equal(await page.evaluate(() => flipCaptura.state().proteger), true);
    await page.evaluate(() => flipCaptura.set({ proteger: false }));
    console.log('✓ destello nativo comprobado en la foto · sin linterna · PROTEGER sigue puesta');

    await reopen('solo-destello-sin-luz');
    await page.waitForFunction(() => flipFilmCuerpo.state().destello);
    await arm();
    const rejected = await shot();
    assert.equal(rejected.ok, false);
    assert.equal(rejected.body.last.verificacion.media, 0);
    assert.equal(rejected.body.flash, false);
    assert.equal(await page.locator('#btnFilmFlash').getAttribute('hidden'), '');

    await reopen('destello-sin-luz');
    await page.waitForFunction(() => flipFilmCuerpo.state().destello);
    const ambient = await page.evaluate(async () => {
      const ic = new ImageCapture(cuerpoPrueba.tracks.at(-1));
      async function read(fillLightMode) {
        const bitmap = await createImageBitmap(await ic.takePhoto({ fillLightMode }));
        try { return flipFilmCuerpo.mapaLuz(bitmap); } finally { bitmap.close(); }
      }
      return { off: await read('off'), flash: await read('flash'), start: cuerpoPrueba.photos.length };
    });
    assert.deepEqual(ambient.flash, ambient.off, 'el destello anunciado produce exactamente la foto sin luz');
    await arm();
    const lit = await shot(true);
    assert.equal(lit.ok, true);
    assert.equal(lit.info.from, 'linterna');
    assert.equal(lit.samples.origenFoto, 'sensor');
    assert.equal(lit.body.last.settled.stable, true, JSON.stringify(lit.body.last));
    assert.ok(lit.body.last.settled.ms >= 1400 && lit.body.last.settled.ms < 1800, JSON.stringify(lit.body.last));
    const read = await page.evaluate(start => cuerpoPrueba.photos.slice(start), ambient.start);
    assert.deepEqual(read.map(p => [p.mode, p.torch]), [['off', true]]);
    assert.ok(read[0].fromTorch >= 1400);
    assert.ok(lit.body.last.torchMs >= read[0].fromTorch);
    const light = await page.evaluate(([on, off]) => flipFilmCuerpo.compararLuz(on, off), [lit.samples.foto, ambient.off]);
    assert.ok(light.media > 1 && light.mapa[6 + 12 * 7] > 2, 'la foto que entra al revelado tiene luz');
    assert.equal(light.mapa.at(-1), 0, 'el fondo queda oscuro');
    assert.deepEqual(await torchCommands(), [true, false]);
    assert.equal((await settings()).torch, false);
    await page.evaluate(() => { cuerpoPrueba.unstable = true; });
    const timed = await shot();
    assert.equal(timed.ok, true);
    assert.equal(timed.body.last.settled.stable, false);
    assert.ok(timed.body.last.settled.ms >= 1790 && timed.body.last.settled.ms <= 1800);
    console.log('✓ anuncio falso · foto +' + light.media.toFixed(2) + ' EV · fondo 0 EV · asentamiento '
      + lit.body.last.settled.ms + ' ms · luz ' + lit.body.last.torchMs + ' ms · tope ' + timed.body.last.settled.ms + ' ms');
    await page.evaluate(() => { cuerpoPrueba.unstable = false; window.cuerpoIC = window.ImageCapture; window.ImageCapture = undefined; });
    const videoFlash = await shot();
    assert.equal(videoFlash.ok, true);
    assert.equal(videoFlash.info.from, 'linterna');
    assert.equal((await settings()).torch, false);
    await page.evaluate(() => { window.ImageCapture = window.cuerpoIC; });

    await page.evaluate(() => Object.assign(cuerpoPrueba, { failure: true, unstable: false }));
    assert.equal((await shot()).ok, false);
    assert.equal((await settings()).torch, false);
    assert.deepEqual((await torchCommands()).slice(-2), [true, false]);

    const interrupt = async action => {
      await page.evaluate(() => {
        cuerpoPrueba.delay = 900;
        document.getElementById('btnFilmFlash').click();
        window.cuerpoDisparo = cameraPhoto();
      });
      await page.waitForFunction(() => cuerpoPrueba.tracks.at(-1).getSettings().torch);
      const heldTrack = await page.evaluateHandle(() => cuerpoPrueba.tracks.at(-1));
      await action();
      assert.equal(await page.evaluate(async () => !!await window.cuerpoDisparo), false);
      assert.equal(await heldTrack.evaluate(t => t.getSettings().torch), false);
      assert.equal(await heldTrack.evaluate(t => t.getSettings().focusMode), 'continuous');
      await heldTrack.dispose();
    };
    const manual = () => page.evaluate(() => flipFilmCuerpo.setFocus(2));
    await reopen('linterna');
    await manual();
    await interrupt(() => page.evaluate(() => { _setCamFamily('DSI'); _applyCamState(); }));
    await reopen('linterna');
    await manual();
    await interrupt(() => page.evaluate(() => startCamera('user')));
    assert.equal(await page.locator('#btnFilmFlash').getAttribute('hidden'), '');
    await reopen('linterna');
    await manual();
    await interrupt(() => page.evaluate(() => {
      Object.defineProperties(document, { hidden: { configurable: true, value: true },
        visibilityState: { configurable: true, value: 'hidden' } });
      document.dispatchEvent(new Event('visibilitychange'));
    }));
    await page.evaluate(() => { delete document.hidden; delete document.visibilityState; });
    await reopen('linterna');
    await manual();
    await interrupt(() => page.evaluate(() => {
      const track = stream.getVideoTracks()[0];
      track.stop();
      track.dispatchEvent(new Event('ended'));
    }));
    console.log('✓ linterna apagada con fallo, salida de FILM, cambio de cámara, bloqueo y pérdida de pista');

    await reopen('linterna');
    const focus = await page.evaluate(async () => {
      const { distances } = flipFilmCuerpo.state(), actual = [], labels = [];
      const input = document.getElementById('filmFocus');
      const track = stream.getVideoTracks()[0];
      for (let i = 1; i <= distances.length; i++) {
        input.value = i;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        for (let frame = 0; frame < 4 && track.getSettings().focusDistance !== distances[i - 1]; frame++)
          await new Promise(requestAnimationFrame);
        actual.push(track.getSettings().focusDistance);
        labels.push(document.getElementById('vFilmFocus').textContent);
      }
      return { distances, actual, labels };
    });
    assert.equal(focus.distances[2], .505);
    assert.equal(focus.distances.at(-1), 5.905);
    assert.deepEqual(focus.actual, focus.distances);
    assert.deepEqual(focus.labels, ['0.1 m', '0.3 m', '0.5 m', '1 m', '2 m', '5 m', '∞']);
    await page.evaluate(() => { _setCamFamily('DSI'); _applyCamState(); });
    await page.waitForFunction(() => stream.getVideoTracks()[0].getSettings().focusMode === 'continuous');
    await reopen('sin', 'environment', false);
    assert.equal(await page.locator('#btnFilmFlash').getAttribute('hidden'), '');
    assert.equal(await page.locator('div:has(> #filmFocus)').getAttribute('hidden'), '');
    assert.deepEqual(errors, []);
    console.log('FILM CUERPO OK · ' + ENGINE);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
