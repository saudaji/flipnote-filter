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
    const report = await client.evaluate(`(async () => {
      if (camFamily !== 'FILM' || activeTab !== 'cam' || document.hidden || !vid.videoWidth)
        throw Error('Abre FILM en primer plano con la cámara encendida');
      if (!window.flipFilmCuerpo || !window.flipFilmAcutancia) throw Error('La pestaña no trae los mandos del ticket');
      const track = vid.srcObject.getVideoTracks()[0], caps = track.getCapabilities();
      let fillLightMode = null, errorFoto = null;
      try {
        if (typeof ImageCapture === 'function') fillLightMode = (await new ImageCapture(track).getPhotoCapabilities()).fillLightMode;
      } catch (error) { errorFoto = error.message; }
      const out = { capacidades: { torch: caps.torch ?? null, fillLightMode, focusMode: caps.focusMode ?? null,
        focusDistance: caps.focusDistance ?? null }, errorFoto };
      try {
        out.asentamiento = await flipFilmCuerpo.medirLinterna(vid);
      } catch (error) { out.errorLinterna = error.message; }
      finally {
        await flipFilmCuerpo.setFocus(0);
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
    })()`);
    console.log(JSON.stringify(report, null, 2));
  } finally { client.close(); }
})().catch(error => { console.error('FALLO', error.message); process.exitCode = 1; });
