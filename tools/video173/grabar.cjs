// Auditoría de video v173: graba tomas con la tubería real de FLIP (cámara de escena) y deja, por toma,
// el MP4 que baja la app, una instantánea del visor a media toma, la foto del mismo look y los datos
// que la página sabe de la grabación (medidas del lienzo, fuente, grabador, micrófono).
//   FLIP_URL=http://127.0.0.1:8793 node tools/video173/grabar.cjs <salida> <sesion> [repeticion]
// Sesiones: vertical, horizontal, luz, larga, claqueta.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { launch, openFlip } = require('../../tests/lib/harness.cjs');

const out = path.resolve(process.argv[2] || 'salida');
const sesion = process.argv[3] || 'vertical';
const rep = process.argv[4] || '1';
fs.mkdirSync(out, { recursive: true });
const carga = () => os.loadavg().map(v => +v.toFixed(2));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

// La escena: lo que pinta la cámara de mentira, con extras de esta auditoría (rampa de luz y claqueta).
function extras() {
  // (corre antes que todo: la claqueta reemplaza el micrófono por clics sintéticos)
  window.__clics = [];
  const md = navigator.mediaDevices, real = md.getUserMedia.bind(md);
  md.getUserMedia = async c => {
    if (window.__claqueta && c && c.audio && !c.video) {
      const ctx = new AudioContext({ sampleRate: 48000 }), osc = ctx.createOscillator(), g = ctx.createGain(), dst = ctx.createMediaStreamDestination();
      osc.frequency.value = 1000; g.gain.value = 0; osc.connect(g); g.connect(dst); osc.start();
      window.__clic = () => { const t = ctx.currentTime; g.gain.setValueAtTime(0.8, t); g.gain.setValueAtTime(0, t + 0.012); window.__clics.push(performance.now()); };
      return dst.stream;
    }
    return real(c);
  };
  let parche = false;
  const ponParche = () => {
    if (parche || !window.FlipScenes) return;
    parche = true;
    const draw = FlipScenes.draw;
    let ultimo = -1;
    FlipScenes.draw = function (ctx, w, h, name, t, o) {
      draw.call(this, ctx, w, h, name, t, o);
      const now = performance.now();
      if (window.__luz) {           // rampa lenta de luz: de 0 a 55 % de sombra y de vuelta, periodo 12 s
        const a = 0.55 * (0.5 - 0.5 * Math.cos(2 * Math.PI * (now - window.__luz) / 12000));
        ctx.fillStyle = 'rgba(0,0,0,' + a.toFixed(4) + ')'; ctx.fillRect(0, 0, w, h);
      }
      if (window.__escalon) {       // escalón de luz: 35 % de sombra de golpe de 4 a 10 s de cada 14 s
        const k = ((now - window.__escalon) / 1000) % 14;
        if (k >= 4 && k < 10) { ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(0, 0, w, h); }
      }
      if (window.__claqueta) {      // destello blanco de 100 ms cada segundo, con su clic al empezar
        const s = Math.floor(now / 1000), dentro = now - s * 1000 < 100;
        if (dentro) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); }
        if (dentro && s !== ultimo) { ultimo = s; window.__clic && window.__clic(); }
      }
    };
  };
  const timer = setInterval(() => { ponParche(); if (parche) clearInterval(timer); }, 5);
}

const SESIONES = {
  // teléfono en vertical (cámara 720 × 1280), escena quieta y congelada: el parpadeo solo puede ser de FLIP
  vertical: { cam: { scene: 'roomLit', w: 720, h: 1280, fps: 30, freeze: 1.0 }, tomas: [
    { id: 'dsi-916', fam: 'DSI', variant: 'STD', aspect: '9:16', res: 'high', s: 10, audio: false },
    { id: 'film-916', fam: 'FILM', variant: 'RETRATO400', aspect: '9:16', res: 'high', s: 12, audio: true, foto: true },
    { id: 'clon-pelicula-916', fam: 'CLON', look: 'pelicula', aspect: '9:16', res: 'high', s: 12, audio: true, foto: true },
    { id: 'clon-neon-916', fam: 'CLON', look: 'neon', aspect: '9:16', res: 'high', s: 10, audio: false, foto: true },
    { id: 'clon-cian-916', fam: 'CLON', look: 'cian', aspect: '9:16', res: 'high', s: 10, audio: false, foto: true },
    { id: 'clon-pelicula-916-media', fam: 'CLON', look: 'pelicula', aspect: '9:16', res: 'medium', s: 10, audio: false },
    { id: 'clon-pelicula-169-vertical', fam: 'CLON', look: 'pelicula', aspect: '16:9', res: 'high', s: 10, audio: false },
  ] },
  // teléfono en horizontal (cámara 1280 × 720, pantalla acostada)
  horizontal: { cam: { scene: 'roomLit', w: 1280, h: 720, fps: 30, freeze: 1.0 }, viewport: { width: 880, height: 396 }, tomas: [
    { id: 'clon-pelicula-169-h', fam: 'CLON', look: 'pelicula', aspect: '16:9', res: 'high', s: 12, audio: true, foto: true },
    { id: 'film-169-h', fam: 'FILM', variant: 'RETRATO400', aspect: '16:9', res: 'high', s: 10, audio: false },
  ] },
  // luz que cambia despacio (sombra de 0 a 55 % y de vuelta, en 12 s), escena sin ruido
  luz: { cam: { scene: 'roomLit', w: 720, h: 1280, fps: 30, options: { hand: false, noise: false } }, luz: true, tomas: [
    { id: 'luz-film', fam: 'FILM', variant: 'RETRATO400', aspect: '9:16', res: 'high', s: 16, audio: false },
    { id: 'luz-dsi', fam: 'DSI', variant: 'STD', aspect: '9:16', res: 'high', s: 16, audio: false },
    { id: 'luz-clon-pelicula', fam: 'CLON', look: 'pelicula', aspect: '9:16', res: 'high', s: 16, audio: false },
    { id: 'luz-clon-cian', fam: 'CLON', look: 'cian', aspect: '9:16', res: 'high', s: 16, audio: false },
  ] },
  // la mano se mueve sin parar (cámara a 30): ¿cada cuadro del archivo trae un cuadro nuevo de la cámara?
  movimiento: { cam: { scene: 'roomLit', w: 720, h: 1280, fps: 30 }, tomas: [
    { id: 'mov-clon-pelicula', fam: 'CLON', look: 'pelicula', aspect: '9:16', res: 'high', s: 10, audio: false },
    { id: 'mov-film', fam: 'FILM', variant: 'RETRATO400', aspect: '9:16', res: 'high', s: 10, audio: false },
    { id: 'mov-auto03', fam: 'AUTO03', variant: 'DAY', aspect: '9:16', res: 'high', s: 10, audio: false },
  ] },
  // toma larga con ruido de sensor y exposición que respira (±2,5 % a 0,7 Hz)
  larga: { cam: { scene: 'roomNoise', w: 720, h: 1280, fps: 30 }, tomas: [
    { id: 'larga-clon-pelicula', fam: 'CLON', look: 'pelicula', aspect: '9:16', res: 'high', s: 65, audio: true },
  ] },
  // escalón de luz (se apaga una lámpara): ¿la imagen se queda, o se «reexpone» sola después?
  escalon: { cam: { scene: 'roomLit', w: 720, h: 1280, fps: 30, options: { hand: false, noise: false } }, escalon: true, tomas: [
    { id: 'esc-film', fam: 'FILM', variant: 'RETRATO400', aspect: '9:16', res: 'high', s: 15, audio: false },
    { id: 'esc-clon-pelicula', fam: 'CLON', look: 'pelicula', aspect: '9:16', res: 'high', s: 15, audio: false },
    { id: 'esc-clon-cian', fam: 'CLON', look: 'cian', aspect: '9:16', res: 'high', s: 15, audio: false },
    { id: 'esc-clon-neon', fam: 'CLON', look: 'neon', aspect: '9:16', res: 'high', s: 15, audio: false },
  ] },
  // ruido de sensor y exposición que respira: CLON contra FILM, 20 s cada una
  ruido: { cam: { scene: 'roomNoise', w: 720, h: 1280, fps: 30 }, tomas: [
    { id: 'ruido-film', fam: 'FILM', variant: 'RETRATO400', aspect: '9:16', res: 'high', s: 20, audio: false },
    { id: 'ruido-clon-pelicula', fam: 'CLON', look: 'pelicula', aspect: '9:16', res: 'high', s: 20, audio: false },
  ] },
  // experimento: la misma toma con ruido, con y sin el render del visor mientras se graba (CLON pinta dos veces)
  unRender: { cam: { scene: 'roomNoise', w: 720, h: 1280, fps: 30 }, tomas: [
    { id: 'doble-clon-pelicula', fam: 'CLON', look: 'pelicula', aspect: '9:16', res: 'high', s: 15, audio: false },
    { id: 'uno-clon-pelicula', fam: 'CLON', look: 'pelicula', aspect: '9:16', res: 'high', s: 15, audio: false, unRender: true },
    { id: 'doble2-clon-pelicula', fam: 'CLON', look: 'pelicula', aspect: '9:16', res: 'high', s: 15, audio: false },
  ] },
  // ¿la pérdida de cuadros depende del tamaño de salida?
  tamano: { cam: { scene: 'roomNoise', w: 720, h: 1280, fps: 30 }, tomas: [
    { id: 'tam-alta-clon-pelicula', fam: 'CLON', look: 'pelicula', aspect: '9:16', res: 'high', s: 12, audio: false },
    { id: 'tam-media-clon-pelicula', fam: 'CLON', look: 'pelicula', aspect: '9:16', res: 'medium', s: 12, audio: false },
    { id: 'tam-baja-clon-pelicula', fam: 'CLON', look: 'pelicula', aspect: '9:16', res: 'low', s: 12, audio: false },
    { id: 'tam-alta-film', fam: 'FILM', variant: 'RETRATO400', aspect: '9:16', res: 'high', s: 12, audio: false },
  ] },
  // claqueta larga: deriva del sonido contra la imagen en 65 s
  claquetaLarga: { cam: { scene: 'roomLit', w: 720, h: 1280, fps: 30, options: { hand: false, noise: false } }, claqueta: true, tomas: [
    { id: 'claqueta-larga-clon', fam: 'CLON', look: 'pelicula', aspect: '9:16', res: 'high', s: 65, audio: true },
  ] },
  // repetición de cadencia con escena barata
  cadencia: { cam: { scene: 'roomLit', w: 720, h: 1280, fps: 30, freeze: 1.0 }, tomas: [
    { id: 'cad-clon-pelicula', fam: 'CLON', look: 'pelicula', aspect: '9:16', res: 'high', s: 12, audio: true },
    { id: 'cad-film', fam: 'FILM', variant: 'RETRATO400', aspect: '9:16', res: 'high', s: 12, audio: true },
    { id: 'cad-clon-cian', fam: 'CLON', look: 'cian', aspect: '9:16', res: 'high', s: 12, audio: false },
  ] },
  // destello + clic cada segundo: desfase sonido/imagen
  claqueta: { cam: { scene: 'roomLit', w: 720, h: 1280, fps: 30, options: { hand: false, noise: false } }, claqueta: true, tomas: [
    { id: 'claqueta-clon', fam: 'CLON', look: 'pelicula', aspect: '9:16', res: 'high', s: 12, audio: true },
    { id: 'claqueta-film', fam: 'FILM', variant: 'RETRATO400', aspect: '9:16', res: 'high', s: 12, audio: true },
  ] },
};

async function ponLook(page, nombre) {
  return page.evaluate(nombre => {
    const E = clonEstilos, n = 384;
    const receta = nombre === 'pelicula' ? E.nuevos.pelicula.recipe : E.recipes[nombre];
    const escena = nombre === 'pelicula' ? E.scenes.retrato(n) : E.scenes.retrato(n);
    const ref = E.styled(escena, receta);
    const look = flipClon.keep(flipClon.learn(ref, n, n));
    if (typeof _setCamFamily === 'function') _setCamFamily('CLON');
    flipClon.use(look.id); flipClon.aim(false);
    camVariant = look.id; _applyCamState();
    const l = flipClon.looks().find(x => x.id === look.id);
    return { id: look.id, nombre: l.name, grano: l.grain, soft: l.soft, glow: l.glow, limited: l.limited };
  }, nombre);
}

async function prepara(page, t) {
  if (t.fam === 'CLON') t.lookInfo = await ponLook(page, t.look);
  else await page.evaluate(({ fam, variant }) => { _setCamFamily(fam); camVariant = variant; _applyCamState(); }, t);
  await page.evaluate(({ aspect, res, audio }) => {
    flipAudioSettings.aspectRatio = aspect; const [a, b] = aspect.split(':').map(Number); applyCamAspect(a, b);
    flipAudioSettings.resolution = res; flipAudioSettings.audioMode = audio ? 'on' : 'off'; saveFlipAudioSettings();
  }, t);
  await page.waitForFunction(fam => camFamily === fam && !(typeof _flipPendingCamera === 'function' && _flipPendingCamera(fam)), t.fam, { timeout: 20000 });
  await page.waitForTimeout(2500);   // (que el look se asiente y la escena se mida)
}

async function modo(page, quiere) {
  if (await page.evaluate(q => camMode !== q, quiere)) await page.locator('#deckModeSwitch').click();
  await page.waitForFunction(q => camMode === q, quiere);
}

async function visor(page, file) {
  const url = await page.evaluate(() => display.toDataURL('image/png'));
  fs.writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
  return page.evaluate(() => [display.width, display.height]);
}

async function toma(page, t) {
  const meta = { ...t, cargaAntes: carga(), rep };
  await modo(page, 'video');
  await page.waitForFunction(() => !_flipRecBusy(), null, { timeout: 15000 });
  meta.planeado = await page.evaluate(() => {
    const o = _getCamRecordingOptions(), dims = _getFlipRecordDimensions(display, o);
    const fps = o.cine || (camFpsEnabled ? Math.max(1, camFpsTarget) : 30);
    const s = flipSensor.current(vid, 1000);
    return { dims, fps, cine: !!o.cine, bitrate: _getFlipVideoBitrate(6000000, dims, fps), video: [vid.videoWidth, vid.videoHeight],
      sensor: s ? [s.width, s.height] : null, visor: [display.width, display.height], camFpsTarget, camFpsEnabled };
  });
  await page.locator('#deckShutter').click();
  await page.waitForFunction(() => recorder && recorder.state === 'recording', null, { timeout: 20000 });
  const t0 = Date.now();
  if (t.escalon) await page.evaluate(() => { window.__escalon = performance.now(); });
  meta.grabador = await page.evaluate(() => {
    const tr = recorder.stream.getVideoTracks()[0], au = recorder.stream.getAudioTracks()[0];
    const mic = flipAudioEngine.micStream && flipAudioEngine.micStream.getAudioTracks()[0];
    return { mime: recorder.mimeType, vbps: recorder.videoBitsPerSecond, abps: recorder.audioBitsPerSecond, contentHint: tr && tr.contentHint,
      pista: tr && tr.getSettings(), audio: au ? au.getSettings() : null, micro: mic ? mic.getSettings() : null,
      ctx: flipAudioEngine.ctx ? { sr: flipAudioEngine.ctx.sampleRate, base: flipAudioEngine.ctx.baseLatency, estado: flipAudioEngine.ctx.state } : null };
  });
  const muestras = [];
  const mitad = Math.round(t.s * 500);
  let hecho = false;
  while (Date.now() - t0 < t.s * 1000) {
    await page.waitForTimeout(1000);
    const m = await page.evaluate(() => ({ clon: window.flipClon ? flipClon.state().ms : null, clonFrame: window.flipClon ? flipClon.state().frame : null,
      film: window.flipFilm ? (s => ({ ms: s.ms, frame: s.frame, scale: s.scale, tier: s.tier, gap: s.gap, reel: s.reel }))(flipFilm.state()) : null }));
    muestras.push({ t: Date.now() - t0, carga: carga()[0], ...m });
    if (!hecho && Date.now() - t0 >= mitad) { hecho = true; meta.visorMedio = await visor(page, path.join(out, t.id + '-r' + rep + '-visor.png')); meta.visorMedioT = Date.now() - t0; }
  }
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.locator('#deckShutter').click()]);
  meta.pared = (Date.now() - t0) / 1000;
  const file = path.join(out, t.id + '-r' + rep + '.mp4');
  await dl.saveAs(file);
  meta.archivo = file;
  meta.muestras = muestras;
  meta.cargaDespues = carga();
  if (t.claqueta || page.__claqueta) meta.clics = await page.evaluate(() => window.__clics.slice());
  await page.waitForFunction(() => !recorder && !_flipRecBusy(), null, { timeout: 15000 });
  if (t.foto) {
    await modo(page, 'foto');
    await page.waitForTimeout(800);
    await visor(page, path.join(out, t.id + '-r' + rep + '-visor-foto.png'));
    const [f] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.locator('#deckShutter').click()]);
    const foto = path.join(out, t.id + '-r' + rep + '-foto.jpg');
    await f.saveAs(foto);
    meta.foto = foto;
    meta.fotoInfo = await page.evaluate(() => flipPhotoInfo());
    await modo(page, 'video');
  }
  fs.writeFileSync(path.join(out, t.id + '-r' + rep + '.json'), JSON.stringify(meta, null, 1));
  log('toma', t.id, 'pared', meta.pared, 's', 'carga', meta.cargaAntes.join('/'), '→', meta.cargaDespues.join('/'));
  return meta;
}

(async () => {
  const S = SESIONES[sesion];
  if (!S) throw Error('sesión desconocida ' + sesion);
  const browser = await launch();
  try {
    const { page, errors } = await openFlip(browser, {
      todoCargado: true, sceneCamera: S.cam,
      context: S.viewport ? { viewport: S.viewport } : {},
      setupContext: async ctx => { await ctx.addInitScript(extras); },
    });
    page.on('console', m => { if (m.type() === 'error') errors.push('consola: ' + m.text()); });
    await page.addScriptTag({ path: path.join(__dirname, '..', '..', 'tests', 'lib', 'clon-estilos.js') });
    if (S.luz) await page.evaluate(() => { window.__luz = performance.now(); });
    if (S.claqueta) await page.evaluate(() => { window.__claqueta = true; });
    if (S.escalon) await page.evaluate(() => { window.__escalon = performance.now(); });
    for (const t of S.tomas) {
      try { await prepara(page, t);
        await page.evaluate(on => { if (!window.__renderClonReal) window.__renderClonReal = window.renderClon;
          window.renderClon = on ? function (s, w, h, c, m, v, o) { if (o && o.path !== 'capture' && typeof recorder !== 'undefined' && recorder && recorder.state === 'recording') return true; return window.__renderClonReal.apply(this, arguments); } : window.__renderClonReal; }, !!t.unRender);
        await toma(page, { ...t, claqueta: !!S.claqueta, escalon: !!S.escalon }); }
      catch (e) { log('FALLA', t.id, String(e && e.message || e).slice(0, 300)); }
    }
    fs.writeFileSync(path.join(out, 'errores-' + sesion + '-r' + rep + '.json'), JSON.stringify(errors, null, 1));
    log('errores de página', errors.length);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
