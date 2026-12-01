// Con FILM y la cámara trasera abiertas, centra un borde contrastado y quieto.
// adb forward tcp:9333 localabstract:chrome_devtools_remote
// PIXEL_URL=http://127.0.0.1:8787 node tests/device/cuerpo-pixel.cjs
'use strict';
const P = require('./pixel-lib.cjs');

(async () => {
  const pages = (await P.targets()).filter(t => t.type === 'page'
    && (!process.env.PIXEL_URL || t.url.startsWith(process.env.PIXEL_URL)));
  if (pages.length !== 1) throw Error('Abre una pestaña de FLIP y selecciónala con PIXEL_URL');
  const client = await P.connect(pages[0]);
  try {
    const resting = await client.evaluate(`(() => {
      if (camFamily !== 'FILM' || activeTab !== 'cam' || document.hidden)
        throw Error('Abre FILM en primer plano');
      return !!window.flipRest?.state().resting;
    })()`);
    if (resting) await client.tap('#restVeil');
    const ready = `vid.readyState >= 2 && vid.videoWidth > 0
      && vid.srcObject?.getVideoTracks()[0]?.readyState === 'live'`;
    for (let tries = 0; tries < 40 && !await client.evaluate(ready); tries++) await P.sleep(150);
    if (!await client.evaluate(ready)) throw Error('La cámara no volvió al visor de FILM');
    if (resting) await P.sleep(1200);

    const report = await client.evaluate(`(async () => {
      const cuerpo = window.flipFilmCuerpo;
      if (!cuerpo?.mapaLuz || !window.flipFilmAcutancia) throw Error('La pestaña no trae la corrección del ticket 21C');
      const track = vid.srcObject.getVideoTracks()[0], caps = track.getCapabilities();
      const out = { despertoPorToque: ${resting}, capacidades: { torch: caps.torch ?? null,
        focusMode: caps.focusMode ?? null, focusDistance: caps.focusDistance ?? null } };
      const flash = document.getElementById('btnFilmFlash');
      const armed = cuerpo.state().flash;
      const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
      async function withDeadline(promise, ms = 3500) {
        let timer;
        try {
          return await Promise.race([promise, new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error('La cámara tardó de más')), ms);
          })]);
        } finally { clearTimeout(timer); }
      }
      try {
        await cuerpo.setFocus(0);
        flipCaptura.set({ proteger: false });
        await flipCaptura.ordenar(track, () => {});
        if (typeof ImageCapture !== 'function') throw Error('El navegador no ofrece la captura de fotos de la pista');
        const ic = new ImageCapture(track);
        const { fillLightMode, imageWidth, imageHeight } = await withDeadline(ic.getPhotoCapabilities());
        out.capacidades.fillLightMode = fillLightMode ?? [];
        async function sample(fill) {
          const options = {};
          if (imageWidth?.max) options.imageWidth = imageWidth.max;
          if (imageHeight?.max) options.imageHeight = imageHeight.max;
          if (fill) options.fillLightMode = fill;
          const bitmap = await createImageBitmap(await withDeadline(ic.takePhoto(options)));
          try { return cuerpo.mapaLuz(bitmap); } finally { bitmap.close(); }
        }
        const off = fillLightMode?.includes('off') ? 'off' : undefined;
        const ambient = await sample(off);
        let native;
        if (fillLightMode?.includes('flash')) {
          try { native = await sample('flash'); }
          catch (error) { out.errorDestello = error.message; }
          await pause(700);
        }
        const ambient2 = await sample(off);
        if (!armed) flash.click();
        if (!cuerpo.wantsFlash()) throw Error('FLASH no está disponible en la pista actual');
        const samples = {};
        const illuminated = await cuerpo.takePhoto(vid, _matchStillFraming, samples);
        out.captura = cuerpo.state().last;
        const stats = (con, sin, ref) => {
          const { mapa, ...resumen } = cuerpo.compararLuz(con, sin, ref);
          return resumen;
        };
        const torch = samples.videoLinterna && cuerpo.compararLuz(samples.videoLinterna, samples.videoAntes);
        if (torch) out.linternaVideo = stats(samples.videoLinterna, samples.videoAntes);
        out.dosFotosSinLuz = stats(ambient2, ambient, torch?.mapa);
        if (native) out.destelloAnunciado = stats(native, ambient, torch?.mapa);
        if (!illuminated || !samples.foto) throw Error(out.captura?.error || 'FLASH no devolvió una toma');
        out.fotoConFlash = { origen: samples.origenFoto, ...stats(samples.foto, ambient2, torch?.mapa) };
      } catch (error) { out.errorFoto = error.message; }
      finally {
        if (!armed && cuerpo.state().flash) flash.click();
        await cuerpo.setFocus(0);
        flipCaptura.set({ proteger: false });
        await flipCaptura.ordenar(track, () => {});
        const s = track.getSettings();
        out.final = { pista: track.readyState, torch: s.torch ?? null, focusMode: s.focusMode ?? null,
          exposureMode: s.exposureMode ?? null, exposureCompensation: s.exposureCompensation ?? null };
      }
      if (track.readyState === 'live' && vid.videoWidth) {
        const src = document.createElement('canvas'), w = src.width = vid.videoWidth, h = src.height = vid.videoHeight;
        const ctx = src.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(vid, 0, 0, w, h);
        const rect = [Math.floor(w * .35), Math.floor(h * .3), Math.floor(w * .3), Math.floor(h * .4)];
        out.sobrepaso = { rect, borde: flipFilmAcutancia.measure(ctx.getImageData(0, 0, w, h), rect) };
      }
      return out;
    })()`, { timeout: 60000 });
    console.log(JSON.stringify(report, null, 2));
    if (report.errorFoto) process.exitCode = 1;
  } finally { client.close(); }
})().catch(error => { console.error('FALLO', error.message); process.exitCode = 1; });
