// FLIP · CAPTURA (rango extendido para FILM).
//
// Cuando la cámara del teléfono permite mover su exposición (exposureCompensation), FILM puede
// pedirle una señal con las luces a salvo en vez de recibir vídeo de 8 bits ya quemado:
//   · PROTEGER: mide el recorte del cuadro de cámara en una muestra chica (64 × 36, cada varios
//     cuadros), baja la exposición de la cámara lo justo (hasta −2 pasos, con histéresis para no
//     respirar) y compensa esos pasos en luz lineal dentro del motor (film.js). Al apagarla, salir
//     de FILM, cambiar de cámara u ocultarse la página, la cámara vuelve siempre a 0.
//   · Horquilla en FOTO (con PROTEGER encendida): dos tomas con takePhoto —la protegida y otra
//     +2 pasos para las sombras—, midiendo la tendencia óptica; alinea por traslación global
//     (si la escena se movió de más cae a la protegida sin dobles contornos), usa la respuesta medida en el primer
//     barrido de cinco exposiciones o la curva genérica de respaldo, y entrega las zonas compatibles al sombreador flotante (RGBA16F) de film.js.
//   · FALSO COLOR (en cualquier teléfono, solo visor de FILM): enseña la luz que entra a la película
//     por zonas (quemado, a punto de quemarse, gris medio, sombras hundidas). Nunca sale en foto ni
//     en vídeo y se apaga sola al salir de FILM.
//
// Todo arranca APAGADO de fábrica para no alterar un solo punto del revelado por defecto.
(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const round = (v, d = 3) => (Number.isFinite(v) ? Number(v.toFixed(d)) : v);

  const CRF_KEY = 'flip.captura.crf';
  const MAX_PROTECT_EV = -2.0;          // tope de subexposición para proteger luces
  const CLIP_TARGET = 0.005;            // 0,5 % de píxeles recortados
  const CLIP_SAFE = 0.0005;             // 0,05 % para empezar a recuperar
  const MARGEN_SEGURO = 200;                 // margen de ~0,7 pasos bajo el blanco antes de subir
  const SAFE_HOLD_MS = 1500;            // quietud mínima antes de subir exposición
  const CMD_COOLDOWN_MS = 240;          // margen mínimo entre órdenes a la cámara
  const METER_EVERY_MS = 110;           // ~9 Hz de muestreo ligero
  const METER_W = 64, METER_H = 36;     // 2304 puntos
  const MAX_STILL_SIDE = 2560;          // mismo tope de foto que film.js
  const SWEEP_MAX_MS = 2850;            // tope del barrido al encender, por reloj de pared, pase lo que pase
  const SWEEP_RETRY_MS = 3400;          // tope de un reintento oportunista (escena quieta, ya protegida)
  const SWEEP_FIRST_MS = 450;           // si el barrido no ha bajado la exposición para entonces, manda el control
  const ALIGN_MAX_SHIFT = 0.12;         // traslación máxima entre las dos fotos (fracción del encuadre)
  const ALIGN_MIN_SCORE = 0.62;         // coincidencia mínima (media de correlación logarítmica y mapa de mediana)

  // Inversa exacta de sRGB (256 entradas, 0..1).
  const SRGB_LUT = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const c = i / 255;
    SRGB_LUT[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }

  // Valores decodificados de pantalla en cinco exposiciones. La luz absoluta es
  // indeterminada: se fija p50 a .18 y p90 a .79 para enlazar las dos series.
  const GENERIC=Float32Array.from(SRGB_LUT, value=>{
    const knots=[[0,0],[.0161,.045],[.0426,.18*2**-1.5],[.0797,.09],
      [.1093,.18*2**-.5],[.1629,.18],[.1741,.79/4],[.2585,.79*2**-1.5],
      [.2637,.79/2],[.3075,.79*2**-.5],[.373,.79],[1,1.25]];
    let i=1;
    while(i<knots.length-1 && knots[i][0]<value) i++;
    const [x,a]=knots[i-1], [y,b]=knots[i];
    return (a+(b-a)*(value-x)/(y-x))/1.25;
  });
  const genericInfo=()=>({origen:'generica',fiable:false});

  // Estilo acotado de las teclas de captura dentro de la consola de FILM (en OBJETO e INTERFAZ):
  // dos filas de perillas (2 × 74 = 148) + fila de teclas (46) = 194 ≤ 198 de la hoja.
  const style = document.createElement('style');
  style.id = 'flipCapturaStyle';
  style.textContent = `
    #filmCapturaKeys {
      display: flex; gap: 6px; margin-top: 4px;
    }
    #filmCapturaKeys button[hidden] { display: none !important; }
    body[data-tab="cam"] #palettes #filmEditPanel.cs-pane[data-cs-rows="2"] { --cs-k: 50 !important; }
    body[data-tab="cam"] #palettes #filmEditPanel.cs-pane[data-cs-rows="2"] .cs-slot { height: calc(74 * var(--cu)) !important; }
    body[data-tab="cam"] #palettes #filmEditPanel.cs-pane[data-cs-rows="2"] .cs-slot > .film-lbl { margin-top: calc(1 * var(--cu)) !important; }
    body[data-tab="cam"] #palettes #filmEditPanel.cs-pane[data-cs-rows="2"] .cs-slot > .film-val { margin-top: calc(1.5 * var(--cu)) !important; }
    body[data-tab="cam"] #palettes #filmEditPanel #filmCapturaKeys.cs-keys {
      order: 5; flex: 1 1 100%; height: calc(46 * var(--cu)) !important;
      padding: calc(2 * var(--cu)) calc(3 * var(--cu)) calc(2 * var(--cu)) !important;
      align-items: center; justify-content: center; gap: calc(6 * var(--cu)) !important;
    }
    body[data-tab="cam"] #palettes #filmEditPanel #filmCapturaKeys.cs-keys::after { display: none !important; }
    body[data-tab="cam"] #palettes #filmEditPanel #filmCapturaKeys.cs-keys > button {
      height: calc(42 * var(--cu)) !important;
    }
  `;
  document.head.appendChild(style);

  // Estado del módulo (todo apagado de fábrica).
  const S = {
    proteger: false,
    falsoColor: false,
    track: null,
    cap: null,                          // { min, max, step } de exposureCompensation o null
    devKey: '',
    needsSweep: false,
    sweeping: false,
    attempted: false,
    sweepTask: null,
    sweepId: 0,
    sweepStart: 0,
    sweepSeen: 0,
    reintento: false,
    sweepRetry: false,
    zeroAt: 0,
    heldHigh: 0,
    targetEv: 0,
    appliedEv: 0,
    camBusy: false,
    lastCmdAt: 0,
    safeSince: 0,
    lastMeterAt: 0,
    lastClip: 0,
    lastP99: 0,
    lastP50: 0,
    lastLuma: 0,
    pending: null,                      // { fromEv, toEv, baseP50, baseLuma, at }
    busyPhoto: false,
    lastBracket: null,
    crf: GENERIC,
    crfInfo: genericInfo(),
    retryAt:0, retryDelay:15000, quietSince:0, retryFrames:[], lastProbe:0,
    cmdCount: 0,
    meterMs: 0,
  };

  // Lienzo reutilizable para medir el cuadro sin ctx.filter.
  const mCanvas = document.createElement('canvas');
  mCanvas.width = METER_W;
  mCanvas.height = METER_H;
  const mCtx = mCanvas.getContext('2d', { willReadFrequently: true });

  const isFilmActive = () => (typeof camFamily !== 'undefined' && (camFamily === 'FILM' || globalThis.flipClonFilm?.capturaActiva?.()))
    && !window.flipPortal?.active
    && (typeof activeTab === 'undefined' || activeTab === 'cam');

  // El elemento de vídeo de la pista. En Android el visor de FILM recibe el cuadro reducido del
  // sensor rápido (un canvas, sin videoWidth): el barrido necesita los cuadros del propio vídeo.
  function videoDe(source) {
    if (source && source.videoWidth) return source;
    const v = typeof vid !== 'undefined' ? vid : null;
    if (!v || !v.videoWidth || !S.track) return null;
    try { return v.srcObject?.getVideoTracks?.()[0] === S.track ? v : null; } catch (_) { return null; }
  }

  function snapStep(value, cap) {
    if (!cap || value === 0) return 0;
    let v = clamp(value, cap.min, cap.max);
    if (cap.step > 0) {
      v = cap.min + Math.round((v - cap.min) / cap.step) * cap.step;
      v = clamp(v, cap.min, cap.max);
    }
    return Math.abs(v) < 1e-4 ? 0 : round(v, 4);
  }

  function devKeyOf(track) {
    const label = track.getSettings?.().deviceId || (track.label || '').trim().slice(0, 60);
    const plat = (navigator.platform || '').slice(0, 24);
    return label ? label+'|'+plat : '';
  }

  // g(c) = log2(luz). Ajustamos diferencias entre el mismo punto a distintas EV.
  // Los nudos corrigen suavemente la inversa inicial; sólo la escala absoluta es libre.
  function fitResponse(frames) {
    const base = frames[0], n = 33, prior = c => Math.log2(Math.max(SRGB_LUT[c], 1e-6));
    const matrix = Array.from({length:n}, () => new Float64Array(n + 1));
    function equation(terms, target, weight) {
      for (const [i,a] of terms) {
        for (const [j,b] of terms) matrix[i][j] += weight*a*b;
        matrix[i][n] += weight*a*target;
      }
    }
    const basis = (c,sign) => {
      const x = c*(n-1)/255, k = Math.min(n-2,Math.floor(x)), f = x-k;
      return [[k,sign*(1-f)],[k+1,sign*f]];
    };
    const zone = i => (Math.floor(i/METER_W) >> 3)*4 + ((i%METER_W) >> 4);
    const held = i => ((i%METER_W >> 2) + (Math.floor(i/METER_W) >> 2)) % 3 === 0;
    let count = 0;
    for (const frame of frames.slice(1)) {
      // En una escena quieta se conserva el orden entre vecinos suficientemente distintos,
      // incluso cuando la pendiente tonal cambia. Evitar guardar el movimiento como curva.
      let votes=0, agree=0;
      for (let y=0;y<METER_H-2;y+=2) for (let x=0;x<METER_W-2;x+=2) {
        const i=y*METER_W+x;
        for (const offset of [2,2*METER_W]) {
          const a=base.codes[i]-base.codes[i+offset], b=frame.codes[i]-frame.codes[i+offset];
          if (!base.stable[blockOf(i)] || !frame.stable[blockOf(i)] || !frame.stable[blockOf(i+offset)]) continue;
          if (Math.abs(a)<5 || Math.abs(b)<5) continue;
          votes++;
          if (a*b>0) agree++;
        }
      }
      if (votes<24 || agree/votes<.72) return null;
      for (let i=0;i<base.codes.length;i++) {
        const k=4*i+(i%3), a=base.rgba[k], b=frame.rgba[k];
        if (!base.stable[blockOf(i)] || !frame.stable[blockOf(i)] || held(i) || b<5 || a>248 || a<=b) continue;
        equation([...basis(a,-1),...basis(b,1)],frame.ev-prior(b)+prior(a),1);
        count++;
      }
    }
    // El centro también mide la conservación del gris. Su mediana
    // aporta una restricción por EV sólo si las dos observaciones son estables.
    for(const frame of frames.slice(1)) {
      const a=base.innerRing, b=frame.innerRing;
      if(a<=b || b<8 || a>244 || base.centerSpread>4 || frame.centerSpread>4) continue;
      equation([...basis(a,-1),...basis(b,1)],frame.ev-prior(b)+prior(a),60);
    }
    if (count<150 || base.p90-base.p10<30 || frames.length<4) return null;
    for (let i=0;i<n;i++) {
      equation([[i,1]],0,.08);
      if (i>1) equation([[i,1],[i-1,-2],[i-2,1]],0,6);
    }
    for (let k=0;k<n;k++) {
      const row=matrix[k], diag=row[k];
      for (let j=k;j<=n;j++) row[j]/=diag;
      for (let i=0;i<n;i++) if (i!==k) {
        const f=matrix[i][k];
        for (let j=k;j<=n;j++) matrix[i][j]-=f*row[j];
      }
    }
    const lut=new Float32Array(256);
    for (let c=1;c<256;c++) {
      const correction=basis(c,1).reduce((v,[k,w])=>v+w*matrix[k][n],0);
      lut[c]=Math.max(lut[c-1]*1.001,2**(prior(c)+correction));
    }
    const top=lut[255];
    for(let i=1;i<256;i++) lut[i]/=top;
    const pct=(v,p)=>v.sort((a,b)=>a-b)[Math.floor((v.length-1)*p)];
    const rows=[];
    for (const frame of frames) {
      const a=[], b=[], rawA=[], rawB=[], zones=Array.from({length:20},()=>[]);
      const luma=(rgb,k,table)=>.2126*table[rgb[k]]+.7152*table[rgb[k+1]]+.0722*table[rgb[k+2]];
      for (let i=0;i<base.codes.length;i++) {
        if (!held(i) || !base.stable[blockOf(i)] || !frame.stable[blockOf(i)]) continue;
        const k=i*4, aY=luma(base.rgba,k,lut), bY=luma(frame.rgba,k,lut);
        a.push(aY); b.push(bY);
        rawA.push(luma(base.rgba,k,SRGB_LUT)); rawB.push(luma(frame.rgba,k,SRGB_LUT));
        if (base.codes[i]<248 && frame.codes[i]>=5 && aY>0 && bY>0)
          zones[zone(i)].push(Math.log2(bY/aY)-frame.ev);
      }
      const ratio=(p,u,v)=>round(pct(v,p)/pct(u,p),4);
      rows.push({ev:frame.ev,p50:ratio(.5,a,b),p90:ratio(.9,a,b),
        srgb50:ratio(.5,rawA,rawB),srgb90:ratio(.9,rawA,rawB),
        zonasEV:zones.map(v=>v.length>=8?round(pct(v,.5)):null)});
    }
    const residual=Math.max(...rows.flatMap(r=>r.zonasEV.filter(Number.isFinite).map(Math.abs)));
    const error=Math.max(...rows.flatMap(r=>[r.p50,r.p90].map(v=>Math.abs(v/2**r.ev-1))));
    if (!Number.isFinite(error) || !Number.isFinite(residual)) return null;
    const reliable=error<=.10 && residual<=.20;
    const excess=Math.max(0,...rows.flatMap(r=>[r.p50,r.p90].map(v=>Math.log2(v)-r.ev)));
    return {lut,info:{origen:'medida',fiable:reliable,pares:count,filas:rows,
      errorRel:round(error),residuoZonaEV:round(residual),margenEV:round(Math.max(residual,excess))}};
  }

  function loadDeviceCrf(key) {
    try {
      const entry=JSON.parse(localStorage.getItem(CRF_KEY)).byDev[key];
      if (!entry?.info?.fiable || entry.modelo!==3 || entry.lut?.length!==256 || !entry.info?.filas?.length ||
          !entry.lut.every((v,i,a)=>Number.isFinite(v) && (i ? v>a[i-1] : v===0)) ||
          entry.lut[255]!==1) return null;
      return {lut:Float32Array.from(entry.lut),info:{...entry.info,origen:'medida',cache:true}};
    } catch (_) { return null; }
  }

  function saveDeviceCrf(key, result) {
    try {
      const byDev=JSON.parse(localStorage.getItem(CRF_KEY))?.byDev || {};
      byDev[key]={modelo:3,lut:Array.from(result.lut),info:result.info};
      const keys=Object.keys(byDev);
      if(keys.length>8) delete byDev[keys.find(k=>k!==key)];
      localStorage.setItem(CRF_KEY,JSON.stringify({byDev}));
    } catch (_) {}
  }

  function readCap(track) {
    if (!track || track.readyState !== 'live' || typeof track.getCapabilities !== 'function' || typeof track.applyConstraints !== 'function') {
      return null;
    }
    try {
      const caps = track.getCapabilities();
      const ec = caps && caps.exposureCompensation;
      if (!ec || typeof ec !== 'object') return null;
      const min = Number(ec.min), max = Number(ec.max), step = Number(ec.step) > 0 ? Number(ec.step) : 1 / 6;
      if (!Number.isFinite(min) || !Number.isFinite(max) || !(max > min) || !(min < -0.1) || max < 0) return null;
      return { min, max, step };
    } catch (_) {
      return null;
    }
  }

  async function conPlazo(promesa, ms) {
    let timer;
    try {
      return await Promise.race([promesa,new Promise((_,no)=>{
        timer=setTimeout(()=>no(new DOMException('El controlador tardó demasiado','TimeoutError')),ms);
      })]);
    } finally { clearTimeout(timer); }
  }

  // Un único escritor por pista. Una orden lenta nunca puede llegar después del cero de salida.
  const colas = new WeakMap();
  let sesion = 0;
  function ordenar(track, aplicar) {
    const anterior = colas.get(track);
    const orden = anterior ? anterior.then(aplicar, aplicar) : Promise.resolve().then(aplicar);
    colas.set(track, orden);
    const limpiar = () => { if (colas.get(track) === orden) colas.delete(track); };
    orden.then(limpiar, limpiar);
    return orden;
  }
  const conPista = ordenar;   // (el obturador lento usa la misma cola con su nombre)
  function sendEv(track, cap, ev) {
    async function aplicar() {
      if (!track || track.readyState !== 'live' || !cap) return false;
      const valor = ev === 0 ? 0 : snapStep(ev, cap);
      const actual = track.getConstraints?.() || {};
      const base = { ...actual };
      delete base.exposureCompensation;
      const avanzadas = (actual.advanced || []).map(a => {
        const copia = { ...a }; delete copia.exposureCompensation; return copia;
      }).filter(a => Object.keys(a).length);
      const ajuste = { exposureCompensation: valor };
      if (valor === 0 && track.getCapabilities?.().exposureMode?.includes('continuous'))
        ajuste.exposureMode = 'continuous';
      for (const constraints of [{ ...base, advanced: [...avanzadas, ajuste] },
                                { ...base, advanced: avanzadas, ...ajuste }]) {
        try {
          await conPlazo(track.applyConstraints(constraints),800);
          const v = track.getSettings?.().exposureCompensation;
          const modo = track.getSettings?.().exposureMode;
          if ((!Number.isFinite(v) || Math.abs(v - valor) <= cap.step / 2) &&
              (!ajuste.exposureMode || !modo || modo === ajuste.exposureMode)) return true;
        } catch (error) {
          if (error.name === 'TimeoutError') {
            // La promesa nativa podría aplicar su EV tarde. Una pista detenida ya no afecta a la siguiente.
            track.stop();
            if (track === S.track) onRelease();
            return false;
          }
        }
      }
      if (valor === 0 && track.readyState === 'live') {
        // Quitar la restricción de exposición; si el controlador retiene una exposición manual,
        // soltar la pista antes de devolverla al resto de la app.
        try {
          delete base.exposureMode;
          await conPlazo(track.applyConstraints({...base,advanced:avanzadas.map(a=>{
            const c={...a}; delete c.exposureMode; return c;
          })}),800);
          const ajustes=track.getSettings();
          if (Math.abs(ajustes.exposureCompensation || 0) < cap.step / 2 && ajustes.exposureMode !== 'manual') return true;
        } catch (_) {}
        track.stop();
      }
      return false;
    }
    return ordenar(track, aplicar);
  }

  function resetExposure(track = S.track) {
    ++sesion;
    const restaurar = track && S.cap && (S.proteger || S.targetEv || S.appliedEv || S.busyPhoto || colas.has(track));
    S.targetEv = S.appliedEv = S.safeSince = S.lastCmdAt = 0;
    if (S.sweeping) S.attempted=false;
    S.sweepId++; S.reintento=false;
    S.retryFrames=[]; S.pending = null; S.sweeping=false; S.needsSweep=false; S.heldHigh=0;
    if (restaurar) {
      S.zeroAt=performance.now(); S.cmdCount++;
      return sendEv(track, S.cap, 0);
    }
    return track && colas.get(track);
  }

  // ── UI de la consola de FILM ──────────────────────────────────────────────────
  const rowKeys = $('filmCapturaKeys');
  const btnProt = $('btnFilmProteger');
  const btnFalso = $('btnFilmFalso');
  if (rowKeys) rowKeys.classList.add('cs-keys');

  function syncUI() {
    if (btnProt) {
      // (con el cuerpo en manual, ISO y VELOCIDAD mandan en la exposición: PROTEGER se aparta)
      btnProt.hidden = !S.cap || !!window.flipManual?.activo();
      btnProt.classList.toggle('is-on', S.proteger);
      btnProt.setAttribute('aria-pressed', String(S.proteger));
    }
    if (btnFalso) {
      btnFalso.classList.toggle('is-on', S.falsoColor);
      btnFalso.setAttribute('aria-pressed', String(S.falsoColor));
    }
    if (rowKeys && btnProt && btnFalso) {
      rowKeys.hidden = btnProt.hidden && btnFalso.hidden;
    }
  }

  function feelTap(event) {
    try { if (window.flipFeel && flipFeel.tap) flipFeel.tap('switch', 'down', event ? event.clientX : undefined); } catch (_) {}
  }
  function readout(name, on) {
    try { if (window.flipShell && flipShell.readout) flipShell.readout(name, on ? 'SÍ' : 'NO', null); } catch (_) {}
  }

  function setProteger(on, event) {
    const want = !!on && !!S.cap && isFilmActive() && !window.flipManual?.activo();
    if (want === S.proteger) {

      syncUI();
      return S.proteger;
    }
    if (!want) {
      resetExposure();
      S.proteger = false;
    } else {
      ++sesion;
      S.proteger = true;
      S.needsSweep=S.crfInfo.origen==='generica' && !S.attempted;
      S.lastMeterAt = 0;
      S.lastCmdAt = 0;
      S.safeSince = 0;
      S.pending = null;
    }
    syncUI();
    if (event) { feelTap(event); readout('PROTEGER', S.proteger); }
    return S.proteger;
  }

  function setFalsoColor(on, event) {
    const want = !!on && isFilmActive();
    if (want === S.falsoColor) { syncUI(); return S.falsoColor; }
    S.falsoColor = want;
    syncUI();
    if (event) { feelTap(event); readout('FALSO COLOR', S.falsoColor); }
    return S.falsoColor;
  }

  if (btnProt) btnProt.addEventListener('click', e => setProteger(!S.proteger, e));
  if (btnFalso) btnFalso.addEventListener('click', e => setFalsoColor(!S.falsoColor, e));

  // ── Ciclo de vida de cámara y página ──────────────────────────────────────────
  function onTrack(track) {
    if (track === S.track) return;
    if (S.track) onRelease();

    S.track = track || null; S.zeroAt=0; S.attempted=false; S.retryAt=0; S.retryDelay=15000; S.quietSince=0; S.sweepTask=null;
    S.track?.addEventListener('ended', () => { if (S.track === track) onRelease(); }, {once:true});
    window.flipFilmCuerpo?.onTrack(S.track);
    window.flipObturador?.onTrack(S.track);
    S.cap = readCap(S.track);
    S.devKey = S.track ? devKeyOf(S.track) : '';
    const cached = S.devKey ? loadDeviceCrf(S.devKey) : null;
    if (cached) {
      S.crf = cached.lut;
      S.crfInfo = cached.info;
    } else {
      S.crf = GENERIC;
      S.crfInfo = genericInfo();
    }
    if (!S.cap && S.proteger) {
      S.proteger = false;
      S.targetEv = 0;
      S.appliedEv = 0;
      S.pending = null;
    }
    syncUI();
  }

  function onRelease(oldStream) {
    const tr = oldStream && oldStream.getVideoTracks ? oldStream.getVideoTracks()[0] : S.track;
    if (tr !== S.track) return tr && colas.get(tr);
    const cuerpo = window.flipFilmCuerpo?.onRelease(tr);
    const lenta = window.flipObturador?.onRelease(tr);
    const restaurada = resetExposure(tr);
    S.proteger = S.falsoColor = false;
    S.track = S.cap = null;
    syncUI();
    const extras = [...(cuerpo || []), ...(lenta ? [lenta] : [])];
    return extras.length ? Promise.allSettled([restaurada, ...extras]) : restaurada;
  }

  function desactivar() {
    window.flipObturador?.desactivar();
    if (S.proteger) setProteger(false);
    if (S.falsoColor) setFalsoColor(false);
  }
  function onCamState() {
    if (!isFilmActive()) desactivar();
    else if (typeof stream !== 'undefined' && stream) onTrack(stream.getVideoTracks()[0]);
    window.flipFilmCuerpo?.onCamState();
    if (isFilmActive()) window.flipObturador?.onCamState();
    else window.flipObturador?.syncDream();
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') desactivar();
  }, true);
  for (const evento of ['pagehide', 'error', 'unhandledrejection']) window.addEventListener(evento, desactivar);

  // ── Medición rápida del cuadro de cámara y lazo de PROTEGER ───────────────────
  function measureSource(source, sw, sh, sample=false) {
    if (!source || !sw || !sh || !mCtx) return null;
    const t0 = performance.now();
    let d;
    try {
      mCtx.imageSmoothingEnabled=false;
      mCtx.drawImage(source, 0, 0, METER_W, METER_H);
      d=mCtx.getImageData(0,0,METER_W,METER_H).data;
    } catch (_) { desactivar(); return null; }
    const n = METER_W * METER_H;
    const hMax = new Uint32Array(256);
    const hY = new Uint32Array(256);
    const codes=sample ? new Uint8Array(n) : null;
    let clip = 0, sumY = 0;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      const mx = r > g ? (r > b ? r : b) : (g > b ? g : b);
      if (mx >= 252) clip++;
      hMax[mx]++;
      const y = Math.min(255, Math.max(0, Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b)));
      hY[y]++;
      if (codes) codes[i>>2]=g;
      sumY += y;
    }
    const pct = (hist, frac) => {
      const goal = n * frac;
      let acc = 0;
      for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= goal) return v; }
      return 255;
    };
    const ms = performance.now() - t0;
    S.meterMs += (ms - S.meterMs) * (S.meterMs ? 0.15 : 1);
    return {
      codes, rgba:sample ? d : null, p10:sample && pct(hY,.1), p90:sample && pct(hY,.9),
      clipFrac: clip / n,
      p99: pct(hMax, 0.99),
      margen: pct(hMax, 1 - CLIP_TARGET),
      p50: pct(hY, 0.5),
      meanLuma: sumY / n,
    };
  }

  function observedEv(p, code) {
    const before=S.crf[p.baseP50], after=S.crf[code], span=p.toEv-p.fromEv;
    if (!span || before<=1e-6 || after<=1e-6) return Math.max(p.fromEv,p.toEv);
    const fraction=clamp(Math.log2(after/before)/span,0,1);
    // Una tolerancia de cuantización al final de la transición.
    return fraction>=.98 ? p.toEv : p.fromEv+fraction*span;
  }

  function applyProtectedEv(nextEv, now, baseP50, baseLuma) {
    if (!S.track || !S.cap || S.camBusy) return;
    const cap = S.cap;
    const limite = cap.min + Math.ceil((MAX_PROTECT_EV-cap.min)/cap.step-1e-6)*cap.step;
    const snapped = nextEv >= 0 ? 0 : Math.min(0,snapStep(Math.max(nextEv,limite),cap));
    if (Math.abs(snapped - S.targetEv) < 1e-4) return;
    const prevEv = S.appliedEv;
    S.targetEv = snapped;
    S.lastCmdAt = now;
    S.camBusy = true;
    S.cmdCount++;
    S.pending = { fromEv: prevEv, toEv: snapped, baseP50: Math.max(1, baseP50), baseLuma: Math.max(1, baseLuma), at: now };
    const turno = sesion;
    sendEv(S.track, S.cap, snapped).then(ok => {
      if (!ok && turno === sesion) desactivar();
    }).finally(() => { S.camBusy = false; });
  }

  function startSweep(source) {
    if (!S.needsSweep) return;
    S.needsSweep=false;
    const video=videoDe(source);
    // Sin vídeo propio no hay barrido ahora: el control sigue con la curva que hay y se reintenta luego.
    if (!video) { S.retryAt=performance.now()+S.retryDelay; return; }
    S.attempted=true;
    S.sweepTask=commission(video,S.reintento);
    S.reintento=false;
  }

  // Suelta la cámara al control: el barrido en curso queda invalidado en su siguiente espera,
  // aunque esa espera no vuelva nunca. La curva se queda como estaba y se reintenta más tarde.
  function cortarBarrido(motivo) {
    if (!S.sweeping) return;
    S.sweepId++; S.sweeping=false;
    S.crfInfo={...S.crfInfo,motivo};
    S.retryAt=performance.now()+S.retryDelay;
    S.retryDelay=Math.min(300000,2*S.retryDelay);
    S.lastCmdAt=0;
  }

  async function commission(video,reintento=false) {
    const id=++S.sweepId, session=sesion, track=S.track, cap=S.cap, key=S.devKey;
    const plazo=reintento ? SWEEP_RETRY_MS : SWEEP_MAX_MS;
    const start=performance.now(), deadline=start+plazo;
    const valid=()=>id===S.sweepId && session===sesion && S.proteger && track===S.track;
    S.sweeping=true; S.sweepStart=start; S.sweepRetry=reintento;
    // Tope por reloj de pared: no depende de que lleguen cuadros ni de que resuelva ninguna promesa.
    const tope=setTimeout(()=>{ if(id===S.sweepId) cortarBarrido('Tope de calibración'); },plazo);
    const initialEv=S.targetEv, frames=[];
    let previous, current=initialEv, reason='Sin cobertura tonal estable';
    try {
      if (colas.has(track)) await colas.get(track);
      while (valid() && performance.now()-(S.zeroAt || -Infinity)<650) await esperarCuadroVideo(video,100);
      if (!valid()) return;
      previous=(await esperarAsentado(video,null,0,valid,deadline)).sample;
      if (!valid()) return;
      if (!previous) throw Error('Sin cuadros de referencia');
      frames.push({...previous,ev:current});
      const grid=[...new Set([0,-2,-1.5,-.5,-1].map(v=>snapStep(v,cap)))];
      if(initialEv && !grid.includes(initialEv)) {
        const nearest=grid.filter(Boolean).sort((a,b)=>Math.abs(a-initialEv)-Math.abs(b-initialEv))[0];
        grid[grid.indexOf(nearest)]=initialEv;
      }
      const steps=grid.filter(v=>v!==initialEv);
      for(const ev of steps) {
        if(!valid() || performance.now()>deadline-350) break;
        S.targetEv=ev;
        S.pending={fromEv:current,toEv:ev,baseP50:previous.p50,baseLuma:previous.meanLuma,at:performance.now()};
        S.cmdCount++;
        if(!await sendEv(track,cap,ev)) throw Error('Orden rechazada');
        if(!valid()) return;
        const step=await esperarAsentado(video,previous,ev-current,valid,deadline);
        if(!valid()) return;
        current=ev;
        if(!step.ok) { reason='Tendencia óptica sin confirmar'; break; }
        previous=step.sample;
        frames.push({...previous,ev});
        S.appliedEv=ev; S.pending=null;
      }
      if (!valid()) return;
      const base=frames.find(f=>f.ev===0);
      const ordered=base && [base,...frames.filter(f=>f!==base)];
      const result=ordered?.length===grid.length ? fitResponse(ordered) : null;
      const safe=frames.filter(f=>f.clipFrac<CLIP_TARGET).sort((a,b)=>b.ev-a.ev)[0];
      const chosen=safe?.ev ?? Math.max(-2,cap.min);
      // El error de percentiles de todo el encuadre no certifica un gris concreto.
      // Comprobar la vuelta a la señal de referencia y la incertidumbre temporal del centro.
      if(result && base.center>=16 && base.center<=235) {
        let error=0,uncertainty=base.centerSpread/Math.sqrt(base.n);
        for(const frame of frames) {
          if(frame.ev!==chosen || frame.center<8 || frame.center>244) continue;
          const reference=result.lut[frame.center]*2**(-frame.ev);
          let code=0;while(code<255 && result.lut[code]<reference) code++;
          error=Math.max(error,Math.abs(code-base.center));
          uncertainty=Math.max(uncertainty,frame.centerSpread/Math.sqrt(frame.n));
        }
        result.info.errorCentro=error; result.info.incertidumbreCentro=round(uncertainty);
        if(error>3 || uncertainty>2) result.info.fiable=false;
      }
      const diag={ms:round(performance.now()-start,1),pasos:frames.map(f=>({ev:f.ev,n:f.n,ruido:f.ruido,
        bloques:f.stable.filter(Boolean).length})),objetivoEv:chosen,clipInicial:base?.clipFrac,margenInicial:base?.margen};
      if(result?.info.fiable) {
        Object.assign(result.info,diag);
        S.crf=result.lut; S.crfInfo=result.info;
        if(key) saveDeviceCrf(key,result);
      } else {
        S.crf=GENERIC;
        S.crfInfo={...genericInfo(),...diag,motivo:result ? 'Residuo fuera de tolerancia' : reason,
          errorCentro:result?.info.errorCentro,incertidumbreCentro:result?.info.incertidumbreCentro,
          errorRel:result?.info.errorRel,residuoZonaEV:result?.info.residuoZonaEV};
        S.retryAt=performance.now()+S.retryDelay;
        S.retryDelay=Math.min(300000,2*S.retryDelay);
      }
      const last=blockSample(video);
      if (S.pending) S.appliedEv=observedEv(S.pending,last.p50);
      applyProtectedEv(chosen,performance.now(),last.p50,last.meanLuma);
      S.heldHigh=(safe || last).margen;
    } catch(error) {
      if(!valid()) return;
      // Una orden rechazada es de la cámara: sin control de exposición no hay PROTEGER.
      // Cualquier otro fallo es de la calibración, y la calibración nunca apaga el control.
      if(String(error.message)==='Orden rechazada') { S.crfInfo={...genericInfo(),motivo:String(error)}; desactivar(); }
      else cortarBarrido(String(error.message || error));
    } finally { clearTimeout(tope); if(id===S.sweepId) S.sweeping=false; }
  }

  function probeForRetry(source,m,now) {
    if (!S.retryAt || now<S.retryAt || now-S.lastProbe<250) return;
    source=videoDe(source);
    if (!source) return;
    S.lastProbe=now;
    const recording=(typeof recorder!=='undefined' && recorder && recorder.state!=='inactive') ||
      (typeof _flipRecBusy==='function' && _flipRecBusy());
    if(recording || S.camBusy || S.pending || m.p99-m.p50<35) {
      S.retryFrames=[]; S.quietSince=0; return;
    }
    S.retryFrames.push(blockSample(source));
    if(S.retryFrames.length<6) return;
    if(S.retryFrames.length>6) S.retryFrames.shift();
    const stats=windowStats(S.retryFrames);
    if(!stats.converged || stats.noise>1.8 || stats.stable.filter(Boolean).length<.8*BLOCKS) {
      S.quietSince=0; return;
    }
    if(!S.quietSince) S.quietSince=now;
    if(now-S.quietSince>=1200) {
      S.needsSweep=true; S.reintento=true; S.retryAt=S.quietSince=0; S.retryFrames=[];
    }
  }

  function tick(source, srcW, srcH, now) {
    if (!S.proteger && !S.falsoColor) return null;
    if (!isFilmActive()) { onCamState(); return null; }

    // Si la pista cambió sin pasar por onTrack, reconocerla aquí.
    if (!S.track && typeof stream !== 'undefined' && stream && stream.getVideoTracks) {
      const tr = stream.getVideoTracks()[0] || null;
      if (tr) onTrack(tr);
    }

    if (window.flipFilmCuerpo?.busy()) return active();
    if (window.flipObturador?.ocupado() || window.flipDream?.active()) return active();
    if (S.proteger) startSweep(source);
    // El medidor no se detiene nunca con PROTEGER encendida: ni la calibración ni su espera lo frenan.
    if (S.proteger && S.cap && !S.busyPhoto) {
      // Si el barrido aún no protege las luces cuando ya debería, el control toma la cámara.
      // (un reintento parte ya protegido y visita el cero a propósito)
      if (S.sweeping && !S.sweepRetry && S.targetEv >= 0 && S.lastClip >= CLIP_TARGET && now - S.sweepStart > SWEEP_FIRST_MS)
        cortarBarrido('Barrido sin respuesta a tiempo');
      const due = S.lastMeterAt === 0 || (now - S.lastMeterAt >= METER_EVERY_MS) || (S.pending && !S.sweeping);
      if (due) {
        S.lastMeterAt = now;
        const m = measureSource(source, srcW, srcH);
        if (m) {
          S.lastClip = m.clipFrac;
          S.lastP99 = m.p99;
          S.lastP50 = m.p50;
          S.lastLuma = m.meanLuma;
        }
        if (m && S.sweeping) {
          // El barrido manda en la cámara; la imagen sigue su transición aunque el barrido no reciba cuadros.
          if (S.pending && now - S.sweepSeen > 200) S.appliedEv = observedEv(S.pending, m.p50);
        } else if (m) {
          probeForRetry(source,m,now);

          // Seguir la transición óptica real en la imagen para no pegar saltos de brillo.
          if (S.pending) {
            const p = S.pending;
            const dEv = p.toEv - p.fromEv;
            const elapsed = now - p.at;
            const measured=observedEv(p,m.p50);
            const frac=dEv ? (measured-p.fromEv)/dEv : 1;
            if (frac >= 0.99 || elapsed >= 700) {
              S.appliedEv = measured;
              S.pending = null; S.heldHigh=m.margen;
            } else {
              S.appliedEv = measured;
            }
          }

          // Decisión de exposición con histéresis (baja rápido, sube lento solo con mucho margen).
          // (grabando video no se le cambia la exposición a la cámara: la toma se queda con la del arranque;
          //  una transición ya pedida sí termina, y la imagen la sigue)
          const readyCmd = !S.camBusy && !S.pending && !(globalThis.flipToma && globalThis.flipToma.activa > 0) && (S.lastCmdAt === 0 || now - S.lastCmdAt >= CMD_COOLDOWN_MS);
          if (readyCmd) {
            const minEv = Math.max(S.cap.min, MAX_PROTECT_EV);
            if (m.clipFrac >= CLIP_TARGET && S.targetEv > minEv + 0.01) {
              S.safeSince = 0;
              const learned=S.crfInfo;
              const similar=S.targetEv===0 && learned.objetivoEv<0 &&
                Math.abs(m.clipFrac-learned.clipInicial)<Math.max(.003,.35*m.clipFrac) &&
                Math.abs(m.margen-learned.margenInicial)<8;
              const next=similar ? learned.objetivoEv :
                S.targetEv - (m.margen>=252 ? Math.min(2,1+Math.log2(1+m.clipFrac/CLIP_TARGET)) : .5);
              applyProtectedEv(Math.max(minEv,next),now,m.p50,m.meanLuma);
            } else if (m.clipFrac <= CLIP_SAFE && m.margen <= MARGEN_SEGURO && m.margen < S.heldHigh-12 && S.targetEv < -0.01) {
              if (!S.safeSince) S.safeSince = now;
              else if (now - S.safeSince >= SAFE_HOLD_MS) {
                S.safeSince = now;
                applyProtectedEv(Math.min(0, S.targetEv + Math.max(1 / 3, S.cap.step)), now, m.p50, m.meanLuma);
              }
            } else {
              S.safeSince = 0;
            }
          }
        }
      }
    }

    return {
      camEv: S.proteger ? S.appliedEv : 0,
      falsoColor: S.falsoColor && !(window.flipDream?.active() && window.flipObturador?.ocupado()),
      crf: S.proteger ? S.crf : null,
    };
  }

  // ── Horquilla de 2 tomas en FOTO (protegida + +2 EV para sombras) ─────────────
  function esperarCuadroVideo(video, ms) {
    return new Promise(ok => {
      const rvfc = typeof video.requestVideoFrameCallback === 'function';
      let id;
      const t = setTimeout(() => {
        if (rvfc) video.cancelVideoFrameCallback(id); else cancelAnimationFrame(id);
        ok(false);
      }, ms);
      const fin = () => { clearTimeout(t); ok(true); };
      id = rvfc ? video.requestVideoFrameCallback(fin) : requestAnimationFrame(fin);
    });
  }
  const BLOCKS=48;
  const blockOf=i=>((i%METER_W)>>3)+8*Math.floor(Math.floor(i/METER_W)/6);
  const median=a=>a.slice().sort((x,y)=>x-y)[a.length>>1];

  function blockSample(video) {
    const f=measureSource(video,video.videoWidth || video.width,video.videoHeight || video.height,true);
    if (!f) throw Error('Sin cuadro de cámara');
    const bins=Array.from({length:BLOCKS},()=>[]);
    for(let i=0;i<f.codes.length;i++) bins[blockOf(i)].push(f.codes[i]);
    f.blocks=bins.map(median);
    const center=[], ring=[];
    for(let y=16;y<20;y++) for(let x=26;x<38;x++) {
      (x>=28 && x<36 ? center : ring).push(f.codes[y*METER_W+x]);
    }
    f.innerRing=median(ring);
    f.center=median(center);
    return f;
  }

  // Comparar las dos mitades en el tiempo. Una banda puede cambiar la señal de una
  // fila sin cambiar la tendencia del conjunto. La dispersión entre cuadros y entre
  // bloques fija la tolerancia; la lámpara y la pantalla quedan fuera del ajuste.
  function windowStats(frames) {
    const half=frames.length>>1, drift=[], sigma=[];
    for(let b=0;b<BLOCKS;b++) {
      const v=frames.map(f=>f.blocks[b]), mean=v.reduce((a,x)=>a+x,0)/v.length;
      sigma.push(Math.sqrt(v.reduce((a,x)=>a+(x-mean)**2,0)/v.length));
      const avg=a=>a.reduce((s,x)=>s+x,0)/a.length;
      drift.push(avg(v.slice(half))-avg(v.slice(0,half)));
    }
    const noise=median(sigma), limit=Math.max(3,noise+3*median(sigma.map(x=>Math.abs(x-noise))));
    const stable=sigma.map(v=>v<=limit);
    const kept=drift.filter((_,b)=>stable[b]);
    const trend=median(kept), tolerance=Math.max(.75,Math.min(3,.45*noise));
    return {stable,noise,trend,converged:Math.abs(trend)<=tolerance &&
      median(kept.map(Math.abs))<=Math.max(1.25,noise*1.15)};
  }

  function averageSample(frames,stats) {
    const last=frames.at(-1), rgba=new Uint8ClampedArray(last.rgba.length);
    for(let k=0;k<rgba.length;k++) {
      let value=0;
      for(const f of frames) value+=f.rgba[k];
      rgba[k]=value/frames.length;
    }
    const codes=Uint8Array.from(last.codes,(_,i)=>rgba[i*4+1]);
    return {...last,rgba,codes,stable:stats.stable,blocks:last.blocks.map((_,b)=>median(frames.map(f=>f.blocks[b]))),
      p50:median(frames.map(f=>f.p50)),clipFrac:median(frames.map(f=>f.clipFrac)),
      innerRing:median(frames.map(f=>f.innerRing)),center:median(frames.map(f=>f.center)),
      centerSpread:Math.max(...frames.map(f=>f.center))-Math.min(...frames.map(f=>f.center)),
      ruido:round(stats.noise),n:frames.length};
  }

  async function esperarAsentado(video,base,deltaEv,vigente,deadline=Infinity) {
    const dir=Math.sign(deltaEv);
    const start=performance.now(), end=Math.min(deadline,start+(dir ? 830 : 260));
    const frames=[];
    let prevTime=-1;
    while(performance.now()<end && vigente()) {
      if(!await esperarCuadroVideo(video,end-performance.now()) || !vigente()) break;
      if(prevTime===video.currentTime) continue;
      prevTime=video.currentTime;
      const frame=blockSample(video);
      if(S.sweeping && S.pending) { S.appliedEv=observedEv(S.pending,frame.p50); S.sweepSeen=performance.now(); }
      frames.push(frame);
      if(frames.length>8) frames.shift();
      const elapsed=performance.now()-start;
      if(frames.length<(dir ? 4 : 6) || (dir && elapsed<555)) continue;
      let window=frames.slice(dir ? -4 : -6);
      let stats=windowStats(window);
      if(dir && stats.noise>1) {
        if(frames.length<6) continue;
        window=frames.slice(stats.noise>3 ? -8 : -6);
        stats=windowStats(window);
      }
      const movement=[];
      if(dir && base.blocks) for(let b=0;b<BLOCKS;b++) {
        const a=base.blocks[b], v=frame.blocks[b];
        if(stats.stable[b] && a>8 && a<245 && v>6 && v<248)
          movement.push(Math.log2(S.crf[v]/S.crf[a])*dir);
      }
      const moved=!dir || (movement.length>=6 ? median(movement)>Math.max(.12,.45*Math.abs(deltaEv)) :
        (frame.p50-base.p50)*dir>Math.max(3,stats.noise*1.5));
      if(moved && stats.converged) return {ok:true,ms:round(elapsed,1),sample:averageSample(window,stats)};
    }
    const sample=frames.length>=3 ? averageSample(frames,windowStats(frames)) : null;
    return {ok:false,ms:round(performance.now()-start,1),sample};
  }

  async function takePhotoSafe(ic, ajustes,deadline) {
    const disparo = async () => {
      if (ajustes) {
        try { return await ic.takePhoto(ajustes); }
        catch (e) { if (!['TypeError','OverconstrainedError','NotSupportedError'].includes(e.name)) throw e; }
      }
      return ic.takePhoto();
    };
    const left=deadline-performance.now();
    if(left<=0) throw Error('Tiempo de captura agotado');
    return conPlazo(disparo(),left);
  }

  // Dibuja un bitmap recortado a canvas (sin tocar su brillo).
  function cropToCanvas(bmp, fit, w, h, shot) {
    const c = _photoCanvas(w, h, shot);
    const cx = c.getContext('2d');
    cx.imageSmoothingEnabled = true;
    try { cx.imageSmoothingQuality = 'high'; } catch (_) {}
    cx.drawImage(bmp, fit.sx, fit.sy, fit.sw, fit.sh, 0, 0, c.width, c.height);
    return c;
  }

  // Reduce una imagen a una rejilla chica promediando por área. drawImage reduce sin promediar
  // (también en el navegador del teléfono un salto grande toma unos pocos píxeles sueltos por celda): se
  // reduce a mitades, cada mitad promedia 2 × 2, y el último paso es menor que el doble.
  function reducirLienzo(source, w, h) {
    let c = source, cw = source.width, ch = source.height;
    while (cw / 2 >= w && ch / 2 >= h) {
      const n = document.createElement('canvas');
      n.width = Math.round(cw / 2); n.height = Math.round(ch / 2);
      const nx = n.getContext('2d');
      nx.imageSmoothingEnabled = true;
      nx.drawImage(c, 0, 0, n.width, n.height);
      if (c !== source) c.width = c.height = 1;
      c = n; cw = n.width; ch = n.height;
    }
    const f = document.createElement('canvas');
    f.width = w; f.height = h;
    const fx = f.getContext('2d', { willReadFrequently: true });
    fx.imageSmoothingEnabled = true;
    try { fx.imageSmoothingQuality = 'high'; } catch (_) {}
    fx.drawImage(c, 0, 0, w, h);
    if (c !== source) c.width = c.height = 1;
    return f;
  }
  const rgbaDe = c => c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data;

  // Rejilla con la forma de la foto: lado largo `lado`, lado corto múltiplo de 12 (parches del
  // detector de movimiento de 4 × 3).
  function rejilla(w, h, lado) {
    const corto = Math.max(12, Math.round(lado * Math.min(w, h) / Math.max(w, h) / 12) * 12);
    return w >= h ? [lado, corto] : [corto, lado];
  }

  // Lo que la alineación compara de cada exposición: log2 de la luminancia (una ganancia de
  // exposición es un desplazamiento), qué puntos tienen señal (ni recortados ni hundidos en negro)
  // y la mediana. El mapa de mediana (de qué lado de su propia mediana cae cada punto) no depende
  // de la exposición ni del mapa de tonos del teléfono mientras este conserve el orden.
  function registroDe(rgba, w, h) {
    const n = w * h, L = new Float32Array(n), ok = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const r = rgba[4 * i], g = rgba[4 * i + 1], b = rgba[4 * i + 2];
      const y = .2126 * r + .7152 * g + .0722 * b, mx = r > g ? (r > b ? r : b) : (g > b ? g : b);
      L[i] = Math.log2(y + 4);
      if (mx < 250 && y > 6) ok[i] = 1;
    }
    return { w, h, L, ok, med: L.slice().sort()[n >> 1] };
  }

  // Coincidencia entre la oscura y la clara movida (dx, dy): media de la correlación de log2 de la
  // luminancia en los puntos con señal en ambas y del acuerdo del mapa de mediana (fuera de una banda
  // de ±0,12 pasos alrededor de cada mediana).
  function coincidencia(a, b, dx, dy) {
    const { w, h } = a;
    let n = 0, sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0, votos = 0, acuerdo = 0;
    const y0 = Math.max(0, -dy), y1 = Math.min(h, h - dy), x0 = Math.max(0, -dx), x1 = Math.min(w, w - dx);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = y * w + x, j = (y + dy) * w + x + dx;
        const u = a.L[i] - a.med, v = b.L[j] - b.med;
        if (Math.abs(u) >= .12 && Math.abs(v) >= .12) { votos++; if ((u > 0) === (v > 0)) acuerdo++; }
        if (!a.ok[i] || !b.ok[j]) continue;
        const p = a.L[i], q = b.L[j];
        n++; sa += p; sb += q; saa += p * p; sbb += q * q; sab += p * q;
      }
    }
    const area = (y1 - y0) * (x1 - x0);
    const mapa = votos >= .2 * area ? 2 * acuerdo / votos - 1 : 0;
    const varianza = Math.sqrt(Math.max(0, saa - sa * sa / n) * Math.max(0, sbb - sb * sb / n));
    const corr = n >= .12 * w * h && varianza > 0 ? (sab - sa * sb / n) / varianza : null;
    return { s: corr == null ? mapa : (corr + mapa) / 2, corr, mapa };
  }

  // Registro por traslación global entre dos exposiciones distintas. Antes se votaba con el signo de
  // los bordes en una rejilla muestreada sin promediar: en el teléfono el muestreo tomaba píxeles
  // sueltos y las bandas del parpadeo LED cambiaban de una foto a otra, y un par quieto puntuaba 0,3.
  function alinearTomas(srcDark, srcBright) {
    const W = srcDark.width, H = srcDark.height;
    // Tres niveles (lado largo 48, 96 y 192): búsqueda amplia en el chico, afinado en los otros.
    const [fw, fh] = rejilla(W, H, 192);
    const nivel = lado => [Math.max(8, Math.round(lado * W / Math.max(W, H))), Math.max(8, Math.round(lado * H / Math.max(W, H)))];
    const finoD = reducirLienzo(srcDark, fw, fh), finoB = reducirLienzo(srcBright, fw, fh);
    const rgbaD = rgbaDe(finoD), rgbaB = rgbaDe(finoB);
    const mejor = (a, b, xs, ys, cx = 0, cy = 0) => {
      let best = null;
      for (let dy = cy - ys; dy <= cy + ys; dy++) for (let dx = cx - xs; dx <= cx + xs; dx++) {
        const c = coincidencia(a, b, dx, dy);
        if (!best || c.s > best.s + 1e-9 || (Math.abs(c.s - best.s) <= 1e-9 && dx * dx + dy * dy < best.dx * best.dx + best.dy * best.dy))
          best = { ...c, dx, dy };
      }
      return best;
    };
    let paso = null, pw = 0, ph = 0;
    for (const lado of [48, 96]) {
      const [w, h] = nivel(lado);
      const a = registroDe(rgbaDe(reducirLienzo(finoD, w, h)), w, h), b = registroDe(rgbaDe(reducirLienzo(finoB, w, h)), w, h);
      paso = paso ? mejor(a, b, 2, 2, Math.round(paso.dx * w / pw), Math.round(paso.dy * h / ph))
        : mejor(a, b, Math.ceil(ALIGN_MAX_SHIFT * w) + 1, Math.ceil(ALIGN_MAX_SHIFT * h) + 1);
      pw = w; ph = h;
    }
    const fino = mejor(registroDe(rgbaD, fw, fh), registroDe(rgbaB, fw, fh), 2, 2,
      Math.round(paso.dx * fw / pw), Math.round(paso.dy * fh / ph));
    finoD.width = finoD.height = finoB.width = finoB.height = 1;
    const fdx = fino.dx, fdy = fino.dy;
    const base = { dx: fdx, dy: fdy, corr: round(fino.s, 3), lum: fino.corr == null ? null : round(fino.corr, 3),
      mapa: round(fino.mapa, 3), fw, fh, rgbaD, rgbaB };

    const shiftFrac = Math.hypot(fdx / fw, fdy / fh);
    if (shiftFrac > ALIGN_MAX_SHIFT) {
      return { ...base, ok: false, motivo: 'desplazamiento grande (' + round(shiftFrac * 100, 1) + ' %)' };
    }
    if (fino.s < ALIGN_MIN_SCORE) {
      return { ...base, ok: false, motivo: 'baja coincidencia global (' + round(fino.s, 2) + ')' };
    }
    return {
      ...base,
      ok: true,
      dxUv: fdx / fw,
      dyUv: -fdy / fh,                  // en WebGL con UNPACK_FLIP_Y la Y va hacia arriba
    };
  }

  // Razón efectiva real entre la toma clara y la protegida en tonos medios no recortados.
  function razonEfectiva(al, lut) {
    const { fw, fh, dx, dy, rgbaD, rgbaB } = al;
    const x0 = Math.max(2, -dx + 2), x1 = Math.min(fw - 2, fw - 2 - dx);
    const y0 = Math.max(2, -dy + 2), y1 = Math.min(fh - 2, fh - 2 - dy);
    const ratios=Array.from({length:24},()=>[]);
    for (let y = y0; y < y1; y += 2) {
      const ra = y * fw, rb = (y + dy) * fw + dx;
      for (let x = x0; x < x1; x += 2) {
        const pa = (ra + x) * 4, pb = (rb + x) * 4;
        const g1 = rgbaD[pa + 1], g2 = rgbaB[pb + 1];
        if (g1 < 20 || g1 > 165 || g2 < 30 || g2 > 235) continue;
        const l1 = lut[g1], l2 = lut[g2];
        if (l1 > 0.003) ratios[Math.floor(y*4/fh)*6+Math.floor(x*6/fw)].push(l2/l1);
      }
    }
    const byZone=ratios.filter(v=>v.length>=8).map(median);
    return byZone.length>=3 ? median(byZone) : null;
  }

  // Por encima de CLARA_UTIL la clara apenas entra en la fusión (el sombreador la desvanece desde
  // 0,68 y su hombro ya no sigue la curva); por debajo de SOMBRA_UTIL la protegida es casi ruido.
  const CLARA_UTIL = 205, SOMBRA_UTIL = 24;

  // Medir el desacuerdo después de registrar y normalizar la exposición real.
  // El teléfono revela cada foto con su propio mapa de tonos local: la razón entre la clara y la
  // protegida no es una sola en todo el encuadre (en el teléfono de pruebas, con +2 pasos, va de −0,8 a +1,8 pasos
  // según la zona en una escena quieta). Con una razón global casi todo parecía movimiento. Aquí la
  // razón es un campo suave por celdas y canales, que también usa el sombreador para igualar la
  // clara; el movimiento es lo que se aparta de ese campo. Un cambio cromático o una pérdida de
  // estructura también cuenta como movimiento.
  function motionMask(al,lut,ratio) {
    const {fw,fh,dx,dy,rgbaD,rgbaB}=al, [w,h]=fw>=fh ? [16,12] : [12,16];
    const patchWidth=4, patchHeight=3, pitch=fw/patchWidth;
    // Sin sumar un piso: un piso fijo sesga hacia abajo la razón de los tonos oscuros y la fusión
    // saldría más clara. La protegida solo cuenta desde SOMBRA_UTIL, donde ya tiene señal.
    const lr=(u,v)=>Math.log2(Math.max(lut[v],1e-4)/Math.max(lut[u],1e-4));
    const dentro=(x,y)=>x+dx>=0 && x+dx<fw && y+dy>=0 && y+dy<fh;
    const celda=(x,y)=>Math.floor(y*h/fh)*w+Math.floor(x*w/fw);
    // 1 · Razón de cada celda y canal (mediana de los puntos con señal en ambas tomas). Por canal:
    // el teléfono equilibra el color de cada toma por su cuenta y las tiras de luz tiñen zonas enteras.
    const minCoverage=.50*(fw/w)*(fh/h), global=Math.log2(ratio);
    const muestras=[0,1,2].map(()=>Array.from({length:w*h},()=>[]));
    for(let y=1;y<fh-1;y++) for(let x=1;x<fw-1;x++) {
      if(!dentro(x,y)) continue;
      const a=4*(y*fw+x), b=4*((y+dy)*fw+x+dx), k=celda(x,y);
      for(let c=0;c<3;c++) {
        const u=rgbaD[a+c], v=rgbaB[b+c];
        if(u>=SOMBRA_UTIL && u<=245 && v<=CLARA_UTIL) muestras[c][k].push(lr(u,v));
      }
    }
    const salto=new Float32Array(w*h);
    const campos=muestras.map(porCelda=>{
      const propia=porCelda.map(m=>m.length>=minCoverage ? median(m) : null);
      const aparte=propia.map((m,i)=>{
        if(m==null) return 0;
        const x=i%w, y=Math.floor(i/w), v=[];
        for(let j=-1;j<=1;j++) for(let k=-1;k<=1;k++) {
          const yy=y+j, xx=x+k;
          if((j||k) && yy>=0 && yy<h && xx>=0 && xx<w && propia[yy*w+xx]!=null) v.push(propia[yy*w+xx]);
        }
        return v.length>=3 ? Math.abs(m-median(v)) : 0;
      });
      aparte.forEach((v,i)=>{ if(v>salto[i]) salto[i]=v; });
      // 2 · Campo suave: mediana 3 × 3 sin las celdas que se apartan; los huecos toman a sus vecinas.
      let campo=propia.map((_,i)=>{
        const x=i%w, y=Math.floor(i/w), v=[];
        for(let j=-1;j<=1;j++) for(let k=-1;k<=1;k++) {
          const yy=y+j, xx=x+k, q=yy*w+xx;
          if(yy>=0 && yy<h && xx>=0 && xx<w && propia[q]!=null && aparte[q]<=.5) v.push(propia[q]);
        }
        return v.length ? median(v) : null;
      });
      for(let vuelta=0;vuelta<w+h && campo.some(v=>v==null);vuelta++) {
        campo=campo.map((v,i)=>{
          if(v!=null) return v;
          const x=i%w, y=Math.floor(i/w), n=[];
          for(const [xx,yy] of [[x-1,y],[x+1,y],[x,y-1],[x,y+1]])
            if(yy>=0 && yy<h && xx>=0 && xx<w && campo[yy*w+xx]!=null) n.push(campo[yy*w+xx]);
          return n.length ? n.reduce((a,b)=>a+b,0)/n.length : null;
        });
      }
      return campo.map(v=>clamp(v==null ? global : v,global-3,global+1.5));
    });
    // Interpolación bilineal entre centros de celda, como la textura del sombreador.
    const enCampo=(c,x,y)=>{
      const campo=campos[c];
      const cx=clamp((x+.5)*w/fw-.5,0,w-1), cy=clamp((y+.5)*h/fh-.5,0,h-1);
      const x0=Math.floor(cx), y0=Math.floor(cy), x1=Math.min(w-1,x0+1), y1=Math.min(h-1,y0+1), ax=cx-x0, ay=cy-y0;
      return (1-ay)*((1-ax)*campo[y0*w+x0]+ax*campo[y0*w+x1])+ay*((1-ax)*campo[y1*w+x0]+ax*campo[y1*w+x1]);
    };
    // 3 · Error frente al campo, por punto y canal.
    const changed=new Uint8Array(pitch*(fh/patchHeight));
    const cells=Array.from({length:w*h},()=>({errors:[],n:0,x:0,y:0,xx:0,yy:0,xy:0}));
    for(let y=1;y<fh-1;y++) for(let x=1;x<fw-1;x++) {
      if(!dentro(x,y)) continue;
      const a=4*(y*fw+x),b=4*((y+dy)*fw+x+dx);
      const cell=cells[celda(x,y)];
      let error=0,usable=false;
      for(let c=0;c<3;c++) {
        const u=rgbaD[a+c];
        if(u>245) continue;
        // Lo que la clara debería mostrar según la protegida y el campo, con la holgura del ruido de
        // la protegida (±4 códigos). En la sombra honda el pie del revelado aplasta el negro: un código
        // bajo de la protegida solo dice «a lo sumo esto», y solo cuenta un cambio grande (una
        // pantalla que se enciende), no el ruido ni el negro aplastado.
        const r=2**enCampo(c,x,y), lo=Math.max(lut[Math.max(0,u-4)]*r,1e-4);
        const hi=Math.max(lut[Math.min(255,Math.max(u+4,2*SOMBRA_UTIL))]*r,1e-4);
        const fuera=v=>{
          // Cerca del blanco la clara solo dice «al menos esto».
          if(v>CLARA_UTIL) return Math.max(0,Math.log2(lut[CLARA_UTIL]/hi));
          const visto=Math.max(lut[v],1e-4);
          return Math.max(0,Math.log2(visto/hi),Math.log2(lo/visto));
        };
        // Tolerar un punto de holgura: en un borde muy marcado (una tira de luz) un tercio de punto
        // de registro ya da un error enorme, y eso no es movimiento.
        let mejor=fuera(rgbaB[b+c]);
        for(let oy=-1;oy<=1 && mejor>.2;oy++) for(let ox=-1;ox<=1;ox++) {
          const yy=y+dy+oy, xx=x+dx+ox;
          if((!ox && !oy) || yy<0 || yy>=fh || xx<0 || xx>=fw) continue;
          mejor=Math.min(mejor,fuera(rgbaB[4*(yy*fw+xx)+c]));
        }
        error=Math.max(error,mejor);
        usable=true;
      }
      if(usable) {
        cell.errors.push(error);
        if(error>.7) changed[Math.floor(y/patchHeight)*pitch+Math.floor(x/patchWidth)]++;
      }
      const u=rgbaD[a+1],v=rgbaB[b+1];
      if(u<8 || v>245) continue;
      cell.n++; cell.x+=u;cell.y+=v;cell.xx+=u*u;cell.yy+=v*v;cell.xy+=u*v;
    }
    const errors=cells.map(c=>c.errors.length>=minCoverage ? median(c.errors) : 0);
    const typical=median(errors), limit=Math.max(.55,typical+3*median(errors.map(e=>Math.abs(e-typical))));
    const moving=cells.map((c,i)=>{
      const vx=c.xx-c.x*c.x/c.n, vy=c.yy-c.y*c.y/c.n;
      const lowCorr=c.n>=20 && vx>25*c.n && vy>25*c.n &&
        (c.xy-c.x*c.y/c.n)/Math.sqrt(vx*vy)<.57;
      return (lowCorr && errors[i]>.20) || errors[i]>limit;
    });
    // Un objeto delgado puede cambiar sólo una fracción de la celda. Exigir
    // desacuerdo en casi todo un parche 4 × 3 descarta ruido y bordes de un píxel.
    // Una celda cuya razón se aparta de sus vecinas sin desacuerdo general (una tira de luz que
    // parpadea, un reflejo) se trata como lo delgado.
    const delgado=Uint8Array.from(salto,v=>v>.5 ? 1 : 0);
    for(let i=0;i<changed.length;i++) if(changed[i]>=10) {
      const x=(i%pitch)*patchWidth,y=Math.floor(i/pitch)*patchHeight;
      delgado[celda(x,y)]=1;
    }
    const data=new Uint8Array(w*h).fill(255);
    // Proteger los dos contornos del objeto, incluido un bloque de margen. Lo delgado (una tira de
    // luz que parpadea, el borde de un objeto) se protege con su cruz de vecinas.
    for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
      if(moving[y*w+x]) {
        for(let j=Math.max(0,y-1);j<=Math.min(h-1,y+1);j++)
          data.fill(0,j*w+Math.max(0,x-1),j*w+Math.min(w,x+2));
      } else if(delgado[y*w+x]) {
        for(const [xx,yy] of [[x,y],[x-1,y],[x+1,y],[x,y-1],[x,y+1]])
          if(xx>=0 && xx<w && yy>=0 && yy<h) data[yy*w+xx]=0;
      }
    }
    // El campo viaja al sombreador en 8 bits por canal: log2 de la razón entre −4 y +4 pasos.
    const razon={w,h,data:new Uint8Array(4*w*h).fill(255)};
    for(let i=0;i<w*h;i++) for(let c=0;c<3;c++) razon.data[4*i+c]=Math.round(255*clamp((campos[c][i]+4)/8,0,1));
    const todos=campos.flat();
    return {w,h,data,protected:data.filter(x=>!x).length,razon,
      campoEV:[round(Math.min(...todos),2),round(Math.max(...todos),2)]};
  }

  function wantsBracket() {
    return S.proteger && !!S.cap && !S.busyPhoto && !window.flipDream?.active() && !window.flipFilmCuerpo?.wantsFlash()
      && isFilmActive() && typeof ImageCapture === 'function' && !!S.track && S.track.readyState === 'live';
  }

  function prepararFlash(track) {
    cortarBarrido('Se disparó con flash');
    return colas.get(track);
  }

  async function bracketPhoto(ctx) {
    const started = performance.now();
    const video = ctx && ctx.video;
    const track = S.track || (video && video.srcObject && video.srcObject.getVideoTracks && video.srcObject.getVideoTracks()[0]) || null;
    if (!track || track.readyState !== 'live' || !S.cap || typeof ImageCapture !== 'function' || !video || !video.videoWidth) {
      return null;
    }
    if (S.busyPhoto) return null;
    S.busyPhoto = true;
    // El obturador tiene prioridad. Invalidar el barrido antes de su siguiente orden.
    if (S.sweeping || S.needsSweep) {
      ++sesion; S.sweepId++; S.sweeping=S.needsSweep=false;
      S.retryAt=performance.now()+S.retryDelay;
      const canceledAt=sesion;
      await colas.get(track);
      if(sesion!==canceledAt) { S.busyPhoto=false; return null; }
    }
    if (track!==S.track || !S.proteger) { S.busyPhoto=false; return null; }

    const evBase = snapStep(S.targetEv, S.cap);
    const evBright = snapStep(Math.min(S.cap.max, evBase + 2.0), S.cap);
    const dEvNom = evBright - evBase;
    const info = { ok: false, modo: 'respaldo', crf:S.crfInfo, evBase, evBright, dEvNom: round(dEvNom, 3) };

    const turno = sesion, cap = S.cap;
    const vigente = () => turno === sesion && S.proteger && track === S.track && isFilmActive();
    const verificar = () => { if (!vigente()) throw Error('Captura cancelada'); };
    let bmpDark, bmpBright, brightCanvas, oscura, cambio=false, restoring=null, darkMeter;
    function returnToBase() {
      if(!cambio || !vigente() || restoring) return;
      const m=measureSource(video,video.videoWidth,video.videoHeight);
      if(!m || !vigente()) return;
      const fromEv=observedEv({fromEv:evBase,toEv:evBright,baseP50:darkMeter.p50},m.p50);
      S.appliedEv=fromEv;
      S.pending={fromEv,toEv:evBase,baseP50:m.p50,baseLuma:m.meanLuma,at:performance.now()};
      restoring=sendEv(track,cap,evBase).then(ok=>{if(!ok && vigente()) desactivar();});
    }
    try {
      if (S.pending) {
        const p = S.pending;
        await esperarAsentado(video,{p50:p.baseP50},Math.sign(p.toEv-p.fromEv),vigente,
          Math.min(started+360,p.at+650));
        verificar();
        const m=measureSource(video,video.videoWidth,video.videoHeight);
        verificar();
        S.appliedEv=observedEv(p,m.p50); S.pending=null;
      }
      const ic = new ImageCapture(track);
      let photoSettings = null;
      try {
        const pc = typeof ic.getPhotoCapabilities === 'function' ? await conPlazo(ic.getPhotoCapabilities(),250) : null;
        if (pc) {
          photoSettings = {};
          if (Array.isArray(pc.fillLightMode) && pc.fillLightMode.includes('off')) photoSettings.fillLightMode = 'off';
          if (pc.imageWidth && pc.imageWidth.max) photoSettings.imageWidth = pc.imageWidth.max;
          if (pc.imageHeight && pc.imageHeight.max) photoSettings.imageHeight = pc.imageHeight.max;
          if (!Object.keys(photoSettings).length) photoSettings = null;
        }
      } catch (_) { photoSettings = null; }

      // 1) Toma protegida (la cámara ya está asentada en evBase).
      darkMeter = blockSample(video);
      verificar();
      const t1 = performance.now();
      info.msAntesToma1=round(t1-started,1);
      const blobDark = await takePhotoSafe(ic, photoSettings,started+2170);
      info.msToma1 = round(performance.now() - t1, 1);
      if (!blobDark || !blobDark.size) throw new Error('toma protegida vacía');
      verificar();
      bmpDark = await createImageBitmap(blobDark);
      verificar();

      // Encuadre compartido con el visor (igual que sensorStill).
      const bw = bmpDark.width, bh = bmpDark.height;
      if (ctx.shot) ctx.shot.toma = [bw, bh];
      const fit = ctx.matchFraming(bmpDark, video);
      if (!fit || fit.score < 0.45) {
        info.motivo = 'La toma protegida no coincide con el encuadre del visor';
        return null;
      }
      const scale = Math.min(1, MAX_STILL_SIDE / Math.max(fit.sw, fit.sh));
      const canvasDark = cropToCanvas(bmpDark, fit, Math.max(2, Math.round(fit.sw * scale)), Math.max(2, Math.round(fit.sh * scale)), ctx.shot);
      const { width: outW, height: outH } = canvasDark;
      bmpDark.close(); bmpDark = null;
      info.dimensiones = [outW, outH];

      const gainDark = Math.pow(2, -S.appliedEv);
      oscura = {source:canvasDark,srcW:outW,srcH:outH,
        hdr:{dark:canvasDark,bright:null,gainDark,lut:S.crf}};
      const protegida = motivo => {
        Object.assign(info,{ok:true,modo:'protegida',motivo,msTotal:round(performance.now()-started,1)});
        return oscura;
      };
      if (dEvNom < 0.4) return protegida('Sin margen de exposición');
      cambio = true;
      if (!await sendEv(track,cap,evBright)) throw Error('La cámara rechazó la exposición');
      verificar();
      // Reservar tiempo para la segunda foto, el revelado y el JPEG final.
      const until=started+2400-info.msToma1-350;
      const asento = await esperarAsentado(video,darkMeter,dEvNom,vigente,until);
      info.visorEstable=asento.ok;
      info.msAsentar = asento.ms;
      verificar();

      const t2 = performance.now();
      const blobBright = await takePhotoSafe(ic, photoSettings,started+2170);
      info.msToma2 = round(performance.now()-t2,1);
      verificar();
      if (!blobBright || !blobBright.size) throw new Error('toma de sombras vacía');
      returnToBase(); // el controlador vuelve mientras se decodifica y revela el JPEG
      bmpBright = await createImageBitmap(blobBright);
      verificar();

      const tProc = performance.now();
      const fitB = (bmpBright.width === bw && bmpBright.height === bh)
        ? fit
        : {
            sx: fit.sx * bmpBright.width / bw,
            sy: fit.sy * bmpBright.height / bh,
            sw: fit.sw * bmpBright.width / bw,
            sh: fit.sh * bmpBright.height / bh,
          };
      const canvasBright = brightCanvas = cropToCanvas(bmpBright, fitB, outW, outH, ctx.shot);
      bmpBright.close(); bmpBright = null;
      if (canvasBright.width !== outW || canvasBright.height !== outH) return protegida('Sin superficie para las dos tomas');

      // 3) Alinear y rechazar movimiento excesivo.
      const al = alinearTomas(canvasDark, canvasBright);
      info.alineacion = { ok: al.ok, dx: al.dx, dy: al.dy, corr: al.corr, lum: al.lum, mapa: al.mapa, rejilla: [al.fw, al.fh], motivo: al.motivo || null };

      if (!al.ok) return protegida(al.motivo);

      // 4) Medir la razón de las dos fotos con la misma curva que usa el visor.
      const rNom = Math.pow(2, dEvNom);
      const rMed = razonEfectiva(al, S.crf);
      const rEff = rMed && rMed >= 1.25 && rMed <= rNom * 1.8 ? rMed : null;
      info.rMed=rMed==null ? null : round(rMed);
      info.rNom = round(rNom, 3);
      info.rEff = rEff ? round(rEff, 3) : null;

      if (!rEff) return protegida('Separación de exposición insuficiente o sin confirmar en las fotos');
      const mask=motionMask(al,S.crf,rEff);
      info.zonas={protegidas:mask.protected,total:mask.w*mask.h,campoEV:mask.campoEV};
      if(mask.protected===mask.data.length) return protegida('Movimiento en todo el encuadre');
      const gainBright = gainDark / rEff;
      brightCanvas = null; // el revelado recibe esta superficie
      info.ok = true;
      info.modo = 'horquilla';
      info.msProceso = round(performance.now() - tProc, 1);
      info.msTotal = round(performance.now() - started, 1);
      S.lastBracket = info;

      return {
        source: canvasDark,
        srcW: outW,
        srcH: outH,
        hdr: {
          dark: canvasDark,
          bright: canvasBright,
          mask,
          razon: mask.razon,
          dxUv: al.dxUv,
          dyUv: al.dyUv,
          gainDark,
          gainBright,
          lut: S.crf,
        },
      };
    } catch (err) {
      info.error = String(err.message || err);
      if (vigente()) {
        const gananciaPrevia = 2**(-S.appliedEv);
        desactivar();
        if (!oscura && !cambio && video.videoWidth && video.videoHeight) {
          const w=video.videoWidth, h=video.videoHeight;
          const imagen=cropToCanvas(video,{sx:0,sy:0,sw:w,sh:h},w,h,ctx.shot);
          oscura={source:imagen,srcW:imagen.width,srcH:imagen.height,hdr:{dark:imagen,bright:null,gainDark:gananciaPrevia,lut:S.crf}};
          info.fuente='cuadro de video';
        }
        if (oscura) { info.ok=true; info.modo='protegida'; }
        return oscura || null;
      }
      return null;
    } finally {
      _dropCanvas(brightCanvas);
      bmpDark?.close(); bmpBright?.close();
      returnToBase();
      if(restoring) await restoring;
      info.msTotal=round(performance.now()-started,1);
      S.lastBracket=info;
      S.busyPhoto = false;
    }
  }

  // Inicializar si ya hay pista de cámara abierta al cargarse el guion.
  try {
    if (typeof stream !== 'undefined' && stream && stream.getVideoTracks) {
      const tr = stream.getVideoTracks()[0] || null;
      if (tr) onTrack(tr);
    }
  } catch (_) {}
  syncUI();

  function active() {
    if (!S.proteger && !S.falsoColor) return null;
    if (!isFilmActive()) return null;
    return {
      camEv: S.proteger ? S.appliedEv : 0,
      falsoColor: S.falsoColor,
      crf: S.proteger ? S.crf : null,
    };
  }

  let zonas;
  function inspeccion2D(source, sw, sh, ctx, mirror, opts, ev) {
    if (!S.falsoColor || opts?.path === 'capture' || !isFilmActive()) return false;
    const w=opts?.outW || ctx.canvas.width, h=opts?.outH || ctx.canvas.height;
    const escala=Math.min(1,256/Math.max(w,h));
    if (!zonas) zonas=document.createElement('canvas');
    const zw=Math.max(1,Math.round(w*escala)), zh=Math.max(1,Math.round(h*escala));
    if (zonas.width!==zw || zonas.height!==zh) { zonas.width=zw; zonas.height=zh; }
    const z=zonas.getContext('2d',{willReadFrequently:true});
    z.drawImage(source,...cropCoordsForDims(sw,sh,w,h),0,0,zw,zh);
    const im=z.getImageData(0,0,zw,zh), p=im.data, ganancia=2**ev;
    for (let i=0;i<p.length;i+=4) {
      const r=p[i],g=p[i+1],b=p[i+2],max=Math.max(r,g,b);
      const y=(.2126*SRGB_LUT[r]+.7152*SRGB_LUT[g]+.0722*SRGB_LUT[b])*ganancia;
      const gris=255*(Math.min(1,y)**(1/2.2)*.78+.08);
      let rgb;
      if (max>=252) rgb=0xe02e29;
      else if (max>=230 || y>=.72) rgb=0xebad29;
      else if (y>=.145 && y<=.225) rgb=0x52ad70;
      else if (y<=.015 || max<=15) rgb=0x3857ad;
      if (rgb) { p[i]=rgb>>16; p[i+1]=(rgb>>8)&255; p[i+2]=rgb&255; }
      else p[i]=p[i+1]=p[i+2]=gris;
    }
    z.putImageData(im,0,0);ctx.save();
    if (mirror) {ctx.translate(w,0);ctx.scale(-1,1);}
    ctx.drawImage(zonas,0,0,w,h);ctx.restore();return true;
  }

  window.flipCaptura = {
    tick,
    inspeccion2D,
    active,
    onTrack,
    onRelease,
    onCamState,
    desactivar,
    syncUI,
    wantsBracket,
    crf: () => S.crf, conPista,
    prepararObturador(track) { cortarBarrido('Obturador abierto'); return colas.get(track); },
    enHorquilla: () => S.busyPhoto,
    bracketPhoto,
    resetExposure,
    ordenar,
    prepararFlash,
    set(opts = {}) {
      if (opts.proteger != null) setProteger(!!opts.proteger);
      if (opts.falsoColor != null) setFalsoColor(!!opts.falsoColor);
      return this.state();
    },
    state: () => ({
      supported: !!S.cap,
      cap: S.cap ? { ...S.cap } : null,
      proteger: S.proteger,
      falsoColor: S.falsoColor,
      targetEv: S.targetEv,
      appliedEv: round(S.appliedEv, 3),
      clipPct: round(S.lastClip * 100, 2),
      p99: S.lastP99,
      p50: S.lastP50,
      meanLuma: round(S.lastLuma, 2),
      cmdCount: S.cmdCount,
      ocupada: S.busyPhoto,
      calibrando: !!(S.needsSweep || S.sweeping),
      msBarrido: S.sweeping ? round(performance.now() - S.sweepStart, 0) : null,
      meterMs: round(S.meterMs, 3),
      crf: S.crfInfo,
      lastBracket: S.lastBracket,
    }),
  };
})();
