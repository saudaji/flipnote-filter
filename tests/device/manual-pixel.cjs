// Medición del cuerpo manual de FILM (ISO y velocidades rápidas) en el teléfono conectado por USB.
// Antes: adb forward tcp:9333 localabstract:chrome_devtools_remote ; abre FLIP en FILM · FOTO con la cámara trasera,
// en una pestaña del navegador que esté AL FRENTE (con la app instalada delante, la pestaña no dibuja y no llegan cuadros).
//   PIXEL_URL=<origen de la pestaña de FLIP> node tests/device/manual-pixel.cjs
// Imprime los rangos de la pista y, para 1/1000, 1/250 y 1/30 con ISO en AUTO y con ISO 400 fijo: las órdenes que
// se mandaron, los cuadros hasta que la luz del visor se asienta, la luz del visor y la de la foto, de dónde salió la
// foto, los milisegundos de la pulsación a la captura y cómo quedó la cámara. No guarda ninguna foto (cameraPhoto
// devuelve el JPEG en memoria). Al terminar deja ISO y VELOCIDAD como estaban y comprueba que la pista volvió a
// continuo con compensación 0 (si no, sale con código 1).
'use strict';
const P = require('./pixel-lib.cjs');
const CASOS = [[-1000, 0], [-250, 0], [-30, 0], [-1000, 400], [-250, 400], [-30, 400]];
(async () => {
  const pages = (await P.targets()).filter(t => t.type === 'page' && (!process.env.PIXEL_URL || t.url.startsWith(process.env.PIXEL_URL)));
  if (pages.length !== 1) throw Error('Indica una sola pestaña de prueba con PIXEL_URL');
  const c = await P.connect(pages[0]);
  const pick = obj => Object.fromEntries(['exposureMode', 'exposureTime', 'iso', 'exposureCompensation', 'frameRate', 'width', 'height'].map(k => [k, obj[k] ?? null]));
  let anterior = null;
  async function despierta() {
    // (un «toque» que solo reinicia el contador de inactividad: la medición dura más que la espera del reposo)
    await c.evaluate("window.dispatchEvent(new Event('pointerdown'))");
    if (await c.evaluate('!!window.flipRest?.state().resting')) await c.tap('#restVeil');
    const fin = Date.now() + 8000;
    while (!await c.evaluate("!!vid.videoWidth && vid.srcObject?.getVideoTracks()[0]?.readyState === 'live' && !window.flipRest?.state().paused")) {
      if (Date.now() > fin) throw Error('No volvió la pista de cámara');
      await P.sleep(100);
    }
  }
  try {
    await despierta();
    const out = await c.evaluate(`(() => {
      if (camFamily !== 'FILM' || camMode !== 'foto' || activeTab !== 'cam' || _photoBusy)
        throw Error('Abre FILM en FOTO con la cámara encendida');
      if (flipObturador.state().doble || flipFavoritos.estado().varios || flipPortal?.active)
        throw Error('Para la medición, apaga DOBLE, VARIOS y PORTAL');
      const track = vid.srcObject.getVideoTracks()[0], caps = track.getCapabilities?.() || {}, pick = ${pick};
      return { anterior: { iso: flipManual.state().iso, velocidad: flipFilm.settings().velocidad },
        rangos: { exposureMode: caps.exposureMode || null, exposureTime: caps.exposureTime || null, iso: caps.iso || null, exposureCompensation: caps.exposureCompensation || null },
        soporte: flipManual.state().soporte, isos: flipManual.isos(), rapidas: flipManual.rapidas(), antes: pick(track.getSettings()), casos: [] };
    })()`);
    anterior = out.anterior;
    if (!out.soporte) { console.log(JSON.stringify(out, null, 2)); throw Error('Esta pista no admite exposición manual con tiempo e ISO'); }
    for (const [velocidad, iso] of CASOS) {
      await despierta();
      out.casos.push(await c.evaluate(`(async () => {
        const pick = ${pick}, v = ${velocidad}, iso = ${iso}, track = vid.srcObject.getVideoTracks()[0];
        const wait = ms => new Promise(ok => setTimeout(ok, ms));
        const k = document.createElement('canvas'); k.width = 64; k.height = 48;
        const kx = k.getContext('2d', { willReadFrequently: true });
        const luz = () => { kx.drawImage(vid, 0, 0, 64, 48); const d = kx.getImageData(0, 0, 64, 48).data, lut = flipCaptura.crf(); let s = 0;
          for (let i = 0; i < d.length; i += 4) s += .2126 * lut[d[i]] + .7152 * lut[d[i + 1]] + .0722 * lut[d[i + 2]]; return s / (d.length / 4); };
        // Cada cuadro de la cámara, con su luz, desde que se mueven las perillas hasta que el cuerpo se asienta.
        const serie = [], t0 = performance.now(), ordenes0 = flipManual.state().ordenes;
        let vivo = true;
        const cuadro = () => { if (!vivo) return; serie.push([performance.now() - t0, luz()]); vid.requestVideoFrameCallback(cuadro); };
        vid.requestVideoFrameCallback(cuadro);
        flipManual.set({ iso, velocidad: v });
        const fin = performance.now() + 8000;
        while (performance.now() < fin) {
          const s = flipManual.state();
          if (s.enManual && !s.tomando && !s.afinando && s.log.length && performance.now() - s.log.at(-1).t > 900) break;
          window.dispatchEvent(new Event('pointerdown'));
          await wait(50);
        }
        vivo = false;
        const st = flipManual.state(), ordenes = st.log.filter(o => o.t >= t0 - 1).map(o => ({ ms: Math.round(o.t - t0), exposureTime: o.exposureTime, iso: o.iso, motivo: o.motivo }));
        // Cuadros desde la última orden hasta tres lecturas seguidas que no se apartan más de un 3 %.
        const ultima = ordenes.length ? ordenes.at(-1).ms : 0, tras = serie.filter(([t]) => t >= ultima);
        let asentado = null;
        for (let i = 2; i < tras.length && asentado == null; i++) {
          const tres = tras.slice(i - 2, i + 1).map(x => x[1]);
          if (Math.max(...tres) - Math.min(...tres) <= .03 * Math.max(...tres, 1e-4)) asentado = i - 2;
        }
        const visor = serie.slice(-6).reduce((a, x) => a + x[1], 0) / Math.max(1, Math.min(6, serie.length));
        const t1 = performance.now(), blob = await cameraPhoto(), msFoto = Math.round(performance.now() - t1);
        if (!blob) throw Error('No se obtuvo el JPEG con VELOCIDAD ' + v + ' e ISO ' + iso);
        const shot = flipObturador.state().lastShot;
        return { velocidad: v === -1000 ? '1/1000' : v === -250 ? '1/250' : '1/30', iso: iso || 'AUTO',
          ordenes, nOrdenes: st.ordenes - ordenes0, cuadrosHastaAsentar: asentado, cuadrosVistos: serie.length,
          objetivo: st.objetivo, luzVisor: +visor.toFixed(5), par: st.par,
          foto: { fuente: shot.fuente, msCaptura: shot.msCaptura, msTotal: msFoto, luzVisor: shot.luzVisor, luzFoto: shot.luzFoto,
            tiempoPedido: shot.tiempoPedido, isoPedido: shot.isoPedido, ajusteEv: shot.ajusteEv ?? 0, sensor: shot.sensor, bytes: blob.size },
          despues: pick(track.getSettings()), pista: track.readyState };
      })()`, { timeout: 30000 }));
      console.error('CASO ' + JSON.stringify(out.casos.at(-1)));
      await P.sleep(800);
    }
    // ISO y VELOCIDAD como estaban: la pista vuelve a continuo si los dos quedan en AUTO (o en un tiempo lento).
    await c.evaluate(`(async () => { flipManual.set(${JSON.stringify(anterior)}); await new Promise(ok => setTimeout(ok, 1500)); })()`);
    out.final = await c.evaluate(`(() => { const t = vid.srcObject?.getVideoTracks()[0]; return t ? { pista: t.readyState, cuerpo: flipManual.state().enManual, ...(${pick})(t.getSettings()) } : { pista: null }; })()`);
    anterior = null;
    console.log(JSON.stringify(out, null, 2));
    const dejado = await c.evaluate('flipManual.state().activo');
    if (out.final.pista !== 'live' || (!dejado && (out.final.exposureMode !== 'continuous' || Math.abs(out.final.exposureCompensation || 0) > .05))) process.exitCode = 1;
  } finally {
    try { if (anterior) await c.evaluate('flipManual.set(' + JSON.stringify(anterior) + ')'); }
    finally { c.close(); }
  }
})().catch(e => { console.error(e.message); process.exitCode = 1; });
