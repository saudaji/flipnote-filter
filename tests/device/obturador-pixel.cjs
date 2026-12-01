// Con la página de prueba abierta en FILM · FOTO y la cámara encendida.
'use strict';
const P = require('./pixel-lib.cjs');
(async () => {
  const pages = (await P.targets()).filter(t => t.type === 'page' && (!process.env.PIXEL_URL || t.url.startsWith(process.env.PIXEL_URL)));
  if (pages.length !== 1) throw Error('Indica una sola pestaña de prueba con PIXEL_URL');
  const c = await P.connect(pages[0]);
  try {
    const result = await c.evaluate(`(async () => {
      const track = vid.srcObject?.getVideoTracks()[0];
      if (!track || camFamily !== 'FILM' || camMode !== 'foto' || activeTab !== 'cam' || _photoBusy)
        throw Error('Abre FILM en FOTO con la cámara encendida');
      if (flipObturador.state().doble || flipFavoritos.estado().varios || flipCaptura.state().proteger || flipPortal?.active)
        throw Error('Para la medición, apaga DOBLE, VARIOS, PROTEGER y PORTAL');
      const pick = obj => Object.fromEntries(['exposureMode','exposureTime','iso','exposureCompensation','frameRate','width','height'].map(k=>[k,obj[k] ?? null]));
      const prev = flipFilm.settings().velocidad;
      const caps = pick(track.getCapabilities?.() || {}), antes = pick(track.getSettings());
      if (!flipFilm.admiteHorquilla()) return {caps, antes, soportado:false};
      try {
        flipFilm.set({velocidad:4});
        const blob=await cameraPhoto(), shot=flipObturador.state().lastShot;
        if (!blob || shot?.modo !== '1s') throw Error('No se obtuvo la toma de un segundo');
        return {caps,antes,cuadros:shot.cuadros,intervaloMs:shot.intervaloMedioMs,exposicionMs:shot.exposureTimeMs,
          iso:shot.iso,manual:shot.manualUsado,hueco:shot.hueco,final:pick(track.getSettings()),pista:track.readyState};
      } finally { flipFilm.set({velocidad:prev}); }
    })()`);
    console.log(JSON.stringify(result,null,2));
    if (result.soportado === false || result.pista !== 'live' || result.final.exposureMode === 'manual' || Math.abs(result.final.exposureCompensation || 0) > .05) process.exitCode=1;
  } finally { c.close(); }
})().catch(e=>{console.error(e.message);process.exitCode=1;});
