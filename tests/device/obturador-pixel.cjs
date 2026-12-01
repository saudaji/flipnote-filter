// Medición en FILM · FOTO. cameraPhoto entrega un JPEG en memoria.
'use strict';
const P = require('./pixel-lib.cjs');
(async () => {
  const pages = (await P.targets()).filter(t => t.type === 'page' && (!process.env.PIXEL_URL || t.url.startsWith(process.env.PIXEL_URL)));
  if (pages.length !== 1) throw Error('Indica una sola pestaña de prueba con PIXEL_URL');
  const c = await P.connect(pages[0]);
  const pick = obj => Object.fromEntries(['exposureMode','exposureTime','iso','exposureCompensation','frameRate','width','height'].map(k=>[k,obj[k] ?? null]));
  let anterior, despertares = 0;
  async function despierta() {
    if (await c.evaluate('!!window.flipRest?.state().resting')) {
      await c.tap('#restVeil');
      despertares++;
    }
    const fin = Date.now()+8000;
    while (!await c.evaluate("!!vid.videoWidth && vid.srcObject?.getVideoTracks()[0]?.readyState === 'live' && !window.flipRest?.state().paused")) {
      if (Date.now()>fin) throw Error('No volvió la pista de cámara');
      await P.sleep(100);
    }
  }
  try {
    await despierta();
    const out = await c.evaluate(`(() => {
      if (camFamily !== 'FILM' || camMode !== 'foto' || activeTab !== 'cam' || _photoBusy)
        throw Error('Abre FILM en FOTO con la cámara encendida');
      if (flipObturador.state().doble || flipFavoritos.estado().varios || flipCaptura.state().proteger || flipPortal?.active)
        throw Error('Para la medición, apaga DOBLE, VARIOS, PROTEGER y PORTAL');
      const track = vid.srcObject.getVideoTracks()[0], pick = ${pick};
      return {anterior:flipFilm.settings().velocidad, soportado:flipFilm.admiteHorquilla(),
        caps:pick(track.getCapabilities?.() || {}), antes:pick(track.getSettings()), tomas:[]};
    })()`);
    anterior = out.anterior;
    if (!out.soportado) throw Error('La pista no admite el acumulador: '+JSON.stringify(out.caps));
    for (const velocidad of [0,3,4,4,0]) {
      await despierta();
      out.tomas.push(await c.evaluate(`(async () => {
        const pick = ${pick}, track = vid.srcObject.getVideoTracks()[0], v = ${velocidad};
        flipFilm.set({velocidad:v});
        const antes = pick(track.getSettings()), inicio = performance.now();
        const blob = await cameraPhoto();
        if (!blob) throw Error('No se obtuvo el JPEG con VELOCIDAD '+v);
        const ms = Math.round(performance.now()-inicio);
        const shot = v ? flipObturador.state().lastShot : null;
        if (v && shot?.modo !== (v===3 ? '1/2' : '1s')) throw Error('El disparador no aplicó VELOCIDAD '+v);
        const bm = await createImageBitmap(blob);
        try {
          const k = document.createElement('canvas'); k.width = k.height = 64;
          const ctx = k.getContext('2d',{willReadFrequently:true});
          ctx.drawImage(bm,0,0,64,64);
          const d = ctx.getImageData(0,0,64,64).data;
          let suma = 0;
          for (let i=0;i<d.length;i+=4) suma += .2126*d[i]+.7152*d[i+1]+.0722*d[i+2];
          return {velocidad:v,ms,antes, fuente:flipPhotoInfo().from, foto:{w:bm.width,h:bm.height,media:+(suma/4096).toFixed(2)},
            shot, despues:pick(track.getSettings()), pista:track.readyState};
        } finally { bm.close(); }
      })()`,{timeout:15000}));
      await P.sleep(1500);
    }
    out.despertares = despertares;
    out.final = await c.evaluate(`(() => {const track=vid.srcObject?.getVideoTracks()[0];return track ? {pista:track.readyState,...(${pick})(track.getSettings())} : {pista:null};})()`);
    console.log(JSON.stringify(out,null,2));
    if (out.final.pista !== 'live' || out.final.exposureMode === 'manual' || Math.abs(out.final.exposureCompensation || 0)>.05) process.exitCode=1;
  } finally {
    try { if (anterior !== undefined) await c.evaluate('flipFilm.set({velocidad:'+JSON.stringify(anterior)+'})'); }
    finally { c.close(); }
  }
})().catch(e=>{console.error(e.message);process.exitCode=1;});
