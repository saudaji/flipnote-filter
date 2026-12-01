// FLASH y ENFOQUE con el obturador real de la app y una pista simulada.
'use strict';
const assert = require('node:assert/strict');
const { launch, openFlip, ENGINE } = require('./lib/harness.cjs');

(async () => {
  const browser = await launch();
  try {
    const { page, errors } = await openFlip(browser, {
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
          ...capabilities(), torch: mode === 'sin' ? [false] : [false, true],
          ...(withFocus ? { focusMode: ['manual', 'continuous'], focusDistance: { min: .3, max: 30, step: .1 } } : {}),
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
            const y = controls.unstable ? 90 + 39 * Math.sin(ms / 24)
              : 74 + Math.min(1, ms / 220) * 88;
            this.fillStyle = 'rgb(' + [y, y, y].join(',') + ')';
            this.fillRect(0, 0, this.canvas.width, this.canvas.height);
            return;
          }
        }
        return draw.call(this, source, ...args);
      };
      window.ImageCapture = class {
        constructor(track) { this.track = track; }
        async getPhotoCapabilities() {
          return { fillLightMode: this.track.flashSim.mode === 'destello' ? ['off', 'flash'] : ['off'] };
        }
        async takePhoto(options) {
          const { track } = this, { snap } = track.flashSim;
          controls.photos.push({ mode: options?.fillLightMode, torch: snap.torch, fromTorch: performance.now() - snap.turnedOn });
          await new Promise(resolve => setTimeout(resolve, controls.delay));
          if (controls.failure) throw Error('Fallo simulado');
          const canvas = document.createElement('canvas');
          canvas.width = 480;
          canvas.height = 360;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#1f2623';
          ctx.fillRect(0, 0, 480, 360);
          ctx.fillStyle = options?.fillLightMode === 'flash' || snap.torch ? '#d9d2b9' : '#5a554a';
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
    await page.waitForFunction(() => document.getElementById('btnFilmFlash').offsetWidth > 0);
    await page.waitForTimeout(380);
    const layout = await page.evaluate(() => {
      const slots = [...document.querySelectorAll('#filmEditPanel .cs-slot:not([hidden])')].filter(el => el.offsetWidth);
      const keys = document.getElementById('filmCapturaKeys');
      const buttons = [...keys.querySelectorAll('button:not([hidden])')];
      const textFits = [...buttons, ...slots.flatMap(slot => [...slot.querySelectorAll('.film-lbl,.film-val')])].every(el => {
        const rg = document.createRange(); rg.selectNodeContents(el);
        const text = rg.getBoundingClientRect(), box = el.closest('.cs-slot,button').getBoundingClientRect();
        return rg.getClientRects().length === 1 && text.left >= box.left - 1 && text.right <= box.right + 1
          && text.bottom <= box.bottom + 1;
      });
      return { textFits, knobs: slots.slice(-2).map(slot => slot.querySelector('input').id),
        noOverlap: slots.every(slot => slot.getBoundingClientRect().bottom <= keys.getBoundingClientRect().top + 1) };
    });
    assert.deepEqual(layout, { textFits: true, knobs: ['filmAcutancia', 'filmFocus'], noOverlap: true });
    await page.evaluate(() => _toggleCamEdit(false));
    const shot = () => page.evaluate(async () => ({ ok: !!await cameraPhoto(), info: flipPhotoInfo(), body: flipFilmCuerpo.state() }));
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
    assert.deepEqual(nativeReads, [['flash', false]], 'una sola toma con el destello anunciado');
    assert.deepEqual(await torchCommands(), []);
    assert.equal(await page.evaluate(() => flipCaptura.state().proteger), true);
    await page.evaluate(() => flipCaptura.set({ proteger: false }));
    console.log('✓ destello nativo · una toma · sin linterna · PROTEGER sigue puesta');

    await reopen('linterna');
    await arm();
    const lit = await shot();
    assert.equal(lit.ok, true);
    assert.equal(lit.info.from, 'linterna');
    assert.equal(lit.body.last.settled.stable, true, JSON.stringify(lit.body.last));
    assert.ok(lit.body.last.settled.ms >= 220 && lit.body.last.settled.ms < 600, JSON.stringify(lit.body.last));
    const torchPhoto = await page.evaluate(() => cuerpoPrueba.photos.at(-1));
    assert.equal(torchPhoto.torch, true);
    assert.ok(torchPhoto.fromTorch >= 220);
    assert.deepEqual(await torchCommands(), [true, false]);
    assert.equal((await settings()).torch, false);
    await page.evaluate(() => { cuerpoPrueba.unstable = true; });
    const timed = await shot();
    assert.equal(timed.ok, true);
    assert.equal(timed.body.last.settled.stable, false);
    assert.ok(timed.body.last.settled.ms >= 590 && timed.body.last.settled.ms <= 600);
    console.log('✓ linterna · asentamiento ' + lit.body.last.settled.ms + ' ms · tope ' + timed.body.last.settled.ms + ' ms');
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
      const { distances } = flipFilmCuerpo.state(), actual = [];
      const input = document.getElementById('filmFocus');
      const track = stream.getVideoTracks()[0];
      for (let i = 1; i <= distances.length; i++) {
        input.value = i;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        for (let frame = 0; frame < 4 && track.getSettings().focusDistance !== distances[i - 1]; frame++)
          await new Promise(requestAnimationFrame);
        actual.push(track.getSettings().focusDistance);
      }
      return { distances, actual, label: document.getElementById('vFilmFocus').textContent };
    });
    assert.deepEqual(focus.distances, [.3, .5, 1, 2, 5, 30]);
    assert.deepEqual(focus.actual, focus.distances);
    assert.equal(focus.label, '∞');
    await page.evaluate(() => { _setCamFamily('DSI'); _applyCamState(); });
    await page.waitForFunction(() => stream.getVideoTracks()[0].getSettings().focusMode === 'continuous');
    await reopen('sin', 'environment', false);
    assert.equal(await page.locator('#btnFilmFlash').getAttribute('hidden'), '');
    assert.equal(await page.locator('div:has(> #filmFocus)').getAttribute('hidden'), '');
    assert.deepEqual(errors, []);
    console.log('FILM CUERPO OK · ' + ENGINE);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
