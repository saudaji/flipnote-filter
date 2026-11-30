// FLIP · CAPTURA (rango extendido para FILM).
//
// Cuando la cámara del teléfono permite mover su exposición (exposureCompensation), FILM puede
// pedirle una señal con las luces a salvo en vez de recibir vídeo de 8 bits ya quemado:
//   · PROTEGER: mide el recorte del cuadro de cámara en una muestra chica (64 × 36, cada varios
//     cuadros), baja la exposición de la cámara lo justo (hasta −2 pasos, con histéresis para no
//     respirar) y compensa esos pasos en luz lineal dentro del motor (film.js). Al apagarla, salir
//     de FILM, cambiar de cámara u ocultarse la página, la cámara vuelve siempre a 0.
//   · Horquilla en FOTO (con PROTEGER encendida): dos tomas con takePhoto —la protegida y otra
//     +2 pasos para las sombras—, esperando a que el visor se asiente; alinea por traslación global
//     (si la escena se movió de más cae a la protegida sin dobles contornos), usa la respuesta medida en el primer
//     barrido de cinco exposiciones de esa cámara, y entrega ambas al sombreador flotante (RGBA16F) de film.js.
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

  // Inversa exacta de sRGB (256 entradas, 0..1).
  const SRGB_LUT = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const c = i / 255;
    SRGB_LUT[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }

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
    crf: SRGB_LUT,
    crfInfo: { origen: 'srgb', motivo: 'sin estimar todavía' },
    cmdCount: 0,
    meterMs: 0,
  };

  // Lienzo reutilizable para medir el cuadro sin ctx.filter.
  const mCanvas = document.createElement('canvas');
  mCanvas.width = METER_W;
  mCanvas.height = METER_H;
  const mCtx = mCanvas.getContext('2d', { willReadFrequently: true });

  const isFilmActive = () => (typeof camFamily !== 'undefined' && camFamily === 'FILM')
    && !window.flipPortal?.active
    && (typeof activeTab === 'undefined' || activeTab === 'cam');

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
          if (Math.abs(a)<5 || Math.abs(b)<5) continue;
          votes++;
          if (a*b>0) agree++;
        }
      }
      if (votes<24 || agree/votes<.72) return null;
      for (let i=0;i<base.codes.length;i++) {
        const k=4*i+(i%3), a=base.rgba[k], b=frame.rgba[k];
        if (held(i) || b<5 || a>248 || a<=b) continue;
        equation([...basis(a,-1),...basis(b,1)],frame.ev-prior(b)+prior(a),1);
        count++;
      }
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
        if (!held(i)) continue;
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
    return {lut,info:{origen:'barrido',fiable:reliable,pares:count,filas:rows,
      errorRel:round(error),residuoZonaEV:round(residual),margenEV:round(Math.max(residual,excess))}};
  }

  function loadDeviceCrf(key) {
    try {
      const entry=JSON.parse(localStorage.getItem(CRF_KEY)).byDev[key];
      if (entry?.modelo!==3 || entry.lut?.length!==256 || !entry.info?.filas?.length ||
          !entry.lut.every((v,i,a)=>Number.isFinite(v) && (i ? v>a[i-1] : v===0)) ||
          entry.lut[255]!==1) return null;
      return {lut:Float32Array.from(entry.lut),info:{...entry.info,origen:'cache'}};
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
    const anterior = colas.get(track);
    const orden = anterior ? anterior.then(aplicar, aplicar) : aplicar();
    colas.set(track, orden);
    orden.finally(() => { if (colas.get(track) === orden) colas.delete(track); });
    return orden;
  }

  function resetExposure(track = S.track) {
    ++sesion;
    const restaurar = track && S.cap && (S.proteger || S.targetEv || S.appliedEv || S.busyPhoto || colas.has(track));
    S.targetEv = S.appliedEv = S.safeSince = S.lastCmdAt = 0;
    if (S.sweeping) S.attempted=false;
    S.pending = null; S.sweeping=false; S.needsSweep=false; S.heldHigh=0;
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
      btnProt.hidden = !S.cap;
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
    const want = !!on && !!S.cap && isFilmActive();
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
      S.needsSweep=S.crfInfo.origen==='srgb' && !S.attempted;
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

    S.track = track || null; S.zeroAt=0; S.attempted=false; S.sweepTask=null;
    S.track?.addEventListener('ended', () => { if (S.track === track) onRelease(); }, {once:true});
    S.cap = readCap(S.track);
    S.devKey = S.track ? devKeyOf(S.track) : '';
    const cached = S.devKey ? loadDeviceCrf(S.devKey) : null;
    if (cached) {
      S.crf = cached.lut;
      S.crfInfo = cached.info;
    } else {
      S.crf = SRGB_LUT;
      S.crfInfo = { origen: 'srgb', motivo: 'sin estimar todavía' };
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
    const restaurada = resetExposure(tr);
    S.proteger = S.falsoColor = false;
    S.track = S.cap = null;
    syncUI();
    return restaurada;
  }

  function desactivar() {
    if (S.proteger) setProteger(false);
    if (S.falsoColor) setFalsoColor(false);
  }
  function onCamState() {
    if (!isFilmActive()) desactivar();
    else if (typeof stream !== 'undefined' && stream) onTrack(stream.getVideoTracks()[0]);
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
    if (S.needsSweep && source?.videoWidth) {
      S.needsSweep=false;
      S.attempted=true;
      S.sweepTask=commission(source);
    }
  }

  async function commission(video) {
    const session=sesion, track=S.track, cap=S.cap, key=S.devKey;
    const start=performance.now(), deadline=start+2960;
    const valid=()=>session===sesion && S.proteger && track===S.track;
    S.sweeping=true;
    const timer=setTimeout(()=>{if(valid() && S.sweeping) desactivar();},deadline-start);
    try {
      // El cero debe ser óptico incluso si el usuario acaba de apagar y encender.
      if (colas.has(track)) await colas.get(track);
      while (valid() && performance.now()-(S.zeroAt || -Infinity)<650) await esperarCuadroVideo(video,100);
      if (!valid()) return;
      let previous=measureSource(video,video.videoWidth,video.videoHeight,true);
      if (!previous) throw Error('Sin imagen');
      const frames=[{...previous,ev:0}];
      const steps=[...new Set([-2,-1.5,-.5,-1].map(v=>snapStep(v,cap)))].filter(Boolean);
      for (const ev of steps) {
        if (!valid()) return;
        S.cmdCount++;
        if (!await sendEv(track,cap,ev)) throw Error('Orden rechazada');
        if (!valid()) return;
        const settled=await esperarAsentado(video,previous.meanLuma,Math.sign(ev-frames.at(-1).ev),valid,deadline);
        if (!valid()) return;
        if (!settled.ok) break;
        previous=measureSource(video,video.videoWidth,video.videoHeight,true);
        frames.push({...previous,ev});
      }
      if (!valid()) return;
      const result=frames.length===steps.length+1 && fitResponse(frames);
      if (performance.now()>=deadline) { desactivar(); return; }
      const safe=frames.filter(f=>f.clipFrac<CLIP_TARGET).sort((a,b)=>b.ev-a.ev)[0];
      const chosen=safe?.ev ?? steps[0] ?? 0;
      if (result) {
        Object.assign(result.info,{objetivoEv:chosen,clipInicial:frames[0].clipFrac,
          margenInicial:frames[0].margen,ms:round(performance.now()-start,1)});
        S.crf=result.lut; S.crfInfo=result.info;
        if (key) saveDeviceCrf(key,result);
      } else S.crfInfo={origen:'srgb',fiable:false,motivo:'barrido sin textura estable, cobertura o meseta'};
      const last=frames.at(-1);
      S.targetEv=S.appliedEv=last.ev;
      S.sweeping=false;
      if (frames.length!==steps.length+1) { desactivar(); return; }
      applyProtectedEv(chosen,performance.now(),last.p50,last.meanLuma);
      S.heldHigh=(safe || last).margen;
    } catch (error) { if(valid()) { S.crfInfo={origen:'srgb',motivo:String(error)}; desactivar(); } }
    finally { clearTimeout(timer); if(session===sesion) S.sweeping=false; }
  }

  // Sin medida no se amplifica. Con residuo espacial, descontar el peor exceso observado.
  function compensated(ev) {
    if (!S.crfInfo.filas) return Math.max(0,ev);
    return ev>=0 || S.crfInfo.fiable ? ev : Math.min(0,ev+(S.crfInfo.margenEV ?? S.crfInfo.residuoZonaEV));
  }

  function tick(source, srcW, srcH, now) {
    if (!S.proteger && !S.falsoColor) return null;
    if (!isFilmActive()) { onCamState(); return null; }

    // Si la pista cambió sin pasar por onTrack, reconocerla aquí.
    if (!S.track && typeof stream !== 'undefined' && stream && stream.getVideoTracks) {
      const tr = stream.getVideoTracks()[0] || null;
      if (tr) onTrack(tr);
    }

    startSweep(source);
    if (S.proteger && S.cap && !S.busyPhoto && !S.sweeping && !S.needsSweep) {
      const due = S.lastMeterAt === 0 || (now - S.lastMeterAt >= METER_EVERY_MS) || S.pending;
      if (due) {
        S.lastMeterAt = now;
        const m = measureSource(source, srcW, srcH);
        if (m) {
          S.lastClip = m.clipFrac;
          S.lastP99 = m.p99;
          S.lastP50 = m.p50;
          S.lastLuma = m.meanLuma;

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
          const readyCmd = !S.camBusy && !S.pending && (S.lastCmdAt === 0 || now - S.lastCmdAt >= CMD_COOLDOWN_MS);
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
      camEv: S.proteger ? compensated(S.appliedEv) : 0,
      falsoColor: S.falsoColor,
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
  // Exigir movimiento y después una meseta óptica de varios cuadros nuevos.
  async function esperarAsentado(video, base, dir, vigente, deadline=Infinity) {
    const inicio = performance.now(), limite = Math.min(deadline,inicio + 700);
    let movio = false, muestras = [], anterior = -1;
    while (performance.now() < limite && vigente()) {
      if (!await esperarCuadroVideo(video, limite-performance.now())) break;
      if (anterior === video.currentTime) continue;
      anterior = video.currentTime;
      const m = measureSource(video, video.videoWidth, video.videoHeight);
      if (!m) break;
      if ((m.meanLuma-base)*dir >= Math.max(1.5,base*.025)) movio = true;
      if (!movio) continue;
      const ahora=performance.now();
      muestras.push({t:ahora,y:m.meanLuma});
      while (muestras.length>2 && muestras[1].t < ahora-80) muestras.shift();
      const valores=muestras.map(p=>p.y);
      if (muestras.length>=3 && ahora-muestras[0].t>=65 && Math.max(...valores)-Math.min(...valores)<1.2)
        return {ok:true, ms:round(ahora-inicio,1)};
    }
    return {ok:false, ms:round(performance.now()-inicio,1)};
  }

  async function takePhotoSafe(ic, ajustes) {
    const disparo = async () => {
      if (ajustes) {
        try { return await ic.takePhoto(ajustes); }
        catch (e) { if (!['TypeError','OverconstrainedError','NotSupportedError'].includes(e.name)) throw e; }
      }
      return ic.takePhoto();
    };
    return conPlazo(disparo(),2500);
  }

  // Dibuja un bitmap recortado a canvas (sin tocar su brillo).
  function cropToCanvas(bmp, fit, w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const cx = c.getContext('2d');
    cx.imageSmoothingEnabled = true;
    try { cx.imageSmoothingQuality = 'high'; } catch (_) {}
    cx.drawImage(bmp, fit.sx, fit.sy, fit.sw, fit.sh, 0, 0, w, h);
    return c;
  }

  // Muestrea una imagen a una rejilla chica RGBA para alinear y estimar la curva.
  function sampleRgba(source, w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const cx = c.getContext('2d', { willReadFrequently: true });
    cx.drawImage(source, 0, 0, w, h);
    return cx.getImageData(0, 0, w, h).data;
  }

  function lumaAndGrad(rgba, w, h) {
    const n = w * h;
    const y = new Float32Array(n);
    const mx = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2];
      y[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      mx[i] = r > g ? (r > b ? r : b) : (g > b ? g : b);
    }
    const gx = new Float32Array(n), gy = new Float32Array(n);
    for (let j = 1; j < h - 1; j++) {
      const row = j * w;
      for (let i = 1; i < w - 1; i++) {
        const p = row + i;
        gx[p] = y[p + 1] - y[p - 1];
        gy[p] = y[p + w] - y[p - w];
      }
    }
    return { y, mx, gx, gy };
  }

  // Registrar por el signo de los bordes compartidos. Los bordes que sólo ve una de las
  // exposiciones y la amplitud que les da el procesado de cada toma no votan el desplazamiento.
  function alinearTomas(srcDark, srcBright) {
    const cw = 96, ch = 54, fw = 192, fh = 108;
    const dC = lumaAndGrad(sampleRgba(srcDark, cw, ch), cw, ch);
    const bC = lumaAndGrad(sampleRgba(srcBright, cw, ch), cw, ch);

    const scoreShift = (a, b, w, h, dx, dy) => {
      const x0 = Math.max(2, -dx + 2), x1 = Math.min(w - 2, w - 2 - dx);
      const y0 = Math.max(2, -dy + 2), y1 = Math.min(h - 2, h - 2 - dy);
      let dot = 0, cnt = 0;
      for (let y = y0; y < y1; y++) {
        const ra = y * w, rb = (y + dy) * w + dx;
        for (let x = x0; x < x1; x++) {
          const pa = ra + x, pb = rb + x;
          if (b.mx[pb] >= 248 && a.mx[pa] >= 248) continue;
          const ax = a.gx[pa], ay = a.gy[pa], bx = b.gx[pb], by = b.gy[pb];
          if (Math.abs(ax)>2 && Math.abs(bx)>2) { dot+=Math.sign(ax*bx); cnt++; }
          if (Math.abs(ay)>2 && Math.abs(by)>2) { dot+=Math.sign(ay*by); cnt++; }
        }
      }
      return cnt>=Math.max(64,w*h*.025) ? dot/cnt : 0;
    };

    let bestDx = 0, bestDy = 0, bestC = -2;
    for (let dy = -6; dy <= 6; dy++) {
      for (let dx = -10; dx <= 10; dx++) {
        const s = scoreShift(dC, bC, cw, ch, dx, dy);
        if (s > bestC || (s===bestC && dx*dx+dy*dy<bestDx*bestDx+bestDy*bestDy)) { bestC = s; bestDx = dx; bestDy = dy; }
      }
    }

    const rgbaD = sampleRgba(srcDark, fw, fh);
    const rgbaB = sampleRgba(srcBright, fw, fh);
    const dF = lumaAndGrad(rgbaD, fw, fh);
    const bF = lumaAndGrad(rgbaB, fw, fh);

    let fdx = bestDx * 2, fdy = bestDy * 2, fCorr = -2;
    for (let dy = bestDy * 2 - 2; dy <= bestDy * 2 + 2; dy++) {
      for (let dx = bestDx * 2 - 2; dx <= bestDx * 2 + 2; dx++) {
        const s = scoreShift(dF, bF, fw, fh, dx, dy);
        if (s > fCorr || (s===fCorr && dx*dx+dy*dy<fdx*fdx+fdy*fdy)) { fCorr = s; fdx = dx; fdy = dy; }
      }
    }

    const shiftFrac = Math.hypot(fdx / fw, fdy / fh);
    if (shiftFrac > 0.06) {
      return { ok: false, motivo: 'desplazamiento grande (' + round(shiftFrac * 100, 1) + ' %)', dx: fdx, dy: fdy, corr: round(fCorr, 3), fw, fh, rgbaD, rgbaB };
    }
    if (fCorr < 0.72) {
      return { ok: false, motivo: 'baja coincidencia global (' + round(fCorr, 2) + ')', dx: fdx, dy: fdy, corr: round(fCorr, 3), fw, fh, rgbaD, rgbaB };
    }

    // Revisar movimiento local por bloques (4 × 4): atrapa objetos que se movieron aunque la cámara esté quieta.
    const cols = 4, rows = 4;
    const tw = Math.floor(fw / cols), th = Math.floor(fh / rows);
    let textured = 0, badTiles = 0, minTile = 1;
    for (let ty = 0; ty < rows; ty++) {
      for (let tx = 0; tx < cols; tx++) {
        const x0 = Math.max(2, tx * tw, -fdx + 2), x1 = Math.min(fw - 2, (tx + 1) * tw, fw - 2 - fdx);
        const y0 = Math.max(2, ty * th, -fdy + 2), y1 = Math.min(fh - 2, (ty + 1) * th, fh - 2 - fdy);
        if (x1 - x0 < 8 || y1 - y0 < 8) continue;
        let sumA = 0, sumB = 0, n = 0, sat = 0, tot = 0;
        for (let y = y0; y < y1; y++) {
          const ra = y * fw, rb = (y + fdy) * fw + fdx;
          for (let x = x0; x < x1; x++) {
            tot++;
            const pa = ra + x, pb = rb + x;
            if (bF.mx[pb] >= 246 || dF.mx[pa] <= 3) { sat++; continue; }
            sumA += dF.y[pa]; sumB += bF.y[pb]; n++;
          }
        }
        if (n < 24 || sat / tot > 0.55) continue;
        const mA = sumA / n, mB = sumB / n;
        let dot = 0, vA = 0, vB = 0;
        for (let y = y0; y < y1; y++) {
          const ra = y * fw, rb = (y + fdy) * fw + fdx;
          for (let x = x0; x < x1; x++) {
            const pa = ra + x, pb = rb + x;
            if (bF.mx[pb] >= 246 || dF.mx[pa] <= 3) continue;
            const da = dF.y[pa] - mA, db = bF.y[pb] - mB;
            dot += da * db; vA += da * da; vB += db * db;
          }
        }
        const stdA = Math.sqrt(vA / n), stdB = Math.sqrt(vB / n);
        if (stdA < 4 || stdB < 4) continue;
        textured++;
        const tc = dot / Math.sqrt(vA * vB);
        if (tc < minTile) minTile = tc;
        if (tc < 0.58) badTiles++;
      }
    }
    if (textured >= 2 && (badTiles >= 2 || badTiles / textured > 0.20 || minTile < 0.25)) {
      return {
        ok: false,
        motivo: 'movimiento en la escena (bloques: ' + badTiles + '/' + textured + ', min ' + round(minTile, 2) + ')',
        dx: fdx, dy: fdy, corr: round(fCorr, 3), fw, fh, rgbaD, rgbaB,
      };
    }

    return {
      ok: true,
      dx: fdx, dy: fdy,
      dxUv: fdx / fw,
      dyUv: -fdy / fh,                  // en WebGL con UNPACK_FLIP_Y la Y va hacia arriba
      corr: round(fCorr, 3),
      minTile: round(minTile, 3),
      fw, fh, rgbaD, rgbaB,
    };
  }

  // Razón efectiva real entre la toma clara y la protegida en tonos medios no recortados.
  function razonEfectiva(al, lut) {
    const { fw, fh, dx, dy, rgbaD, rgbaB } = al;
    const x0 = Math.max(2, -dx + 2), x1 = Math.min(fw - 2, fw - 2 - dx);
    const y0 = Math.max(2, -dy + 2), y1 = Math.min(fh - 2, fh - 2 - dy);
    const ratios = [];
    for (let y = y0; y < y1; y += 2) {
      const ra = y * fw, rb = (y + dy) * fw + dx;
      for (let x = x0; x < x1; x += 2) {
        const pa = (ra + x) * 4, pb = (rb + x) * 4;
        const g1 = rgbaD[pa + 1], g2 = rgbaB[pb + 1];
        if (g1 < 20 || g1 > 165 || g2 < 30 || g2 > 235) continue;
        const l1 = lut[g1], l2 = lut[g2];
        if (l1 > 0.01 && l2 > l1) ratios.push(l2 / l1);
      }
    }
    if (ratios.length < 20) return null;
    ratios.sort((a, b) => a - b);
    return ratios[ratios.length >> 1];
  }

  function wantsBracket() {
    return S.proteger && !!S.cap && !S.busyPhoto && isFilmActive() && typeof ImageCapture === 'function' && !!S.track && S.track.readyState === 'live';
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
    const initialSession=sesion;
    startSweep(video);
    if (S.sweeping) await S.sweepTask;
    if (initialSession!==sesion || !S.proteger) { S.busyPhoto=false; return null; }

    const evBase = snapStep(S.targetEv, S.cap);
    const evBright = snapStep(Math.min(S.cap.max, evBase + 2.0), S.cap);
    const dEvNom = evBright - evBase;
    const info = { ok: false, modo: 'respaldo', crf:S.crfInfo, evBase, evBright, dEvNom: round(dEvNom, 3) };

    const turno = sesion, cap = S.cap;
    const vigente = () => turno === sesion && S.proteger && track === S.track && isFilmActive();
    const verificar = () => { if (!vigente()) throw Error('Captura cancelada'); };
    let bmpDark, bmpBright, oscura, cambio = false;
    try {
      if (S.pending) {
        const p = S.pending;
        const estable = await esperarAsentado(video,p.baseLuma,Math.sign(p.toEv-p.fromEv),vigente);
        verificar();
        if (!estable.ok) throw Error('La protegida no se asentó');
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
      const mBase = measureSource(video, video.videoWidth, video.videoHeight);
      const lumaBase = mBase ? mBase.meanLuma : 80;
      verificar();
      const t1 = performance.now();
      const blobDark = await takePhotoSafe(ic, photoSettings);
      info.msToma1 = round(performance.now() - t1, 1);
      if (!blobDark || !blobDark.size) throw new Error('toma protegida vacía');
      verificar();
      bmpDark = await createImageBitmap(blobDark);
      verificar();

      // Encuadre compartido con el visor (igual que sensorStill).
      const bw = bmpDark.width, bh = bmpDark.height;
      const fit = ctx.matchFraming(bmpDark, video);
      if (!fit || fit.score < 0.45) {
        info.motivo = 'La toma protegida no coincide con el encuadre del visor';
        return null;
      }
      const scale = Math.min(1, MAX_STILL_SIDE / Math.max(fit.sw, fit.sh));
      const outW = Math.max(2, Math.round(fit.sw * scale));
      const outH = Math.max(2, Math.round(fit.sh * scale));
      const canvasDark = cropToCanvas(bmpDark, fit, outW, outH);
      info.dimensiones = [outW, outH];

      const gainDark = Math.pow(2, -compensated(S.appliedEv));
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
      const asento = await esperarAsentado(video,lumaBase,1,vigente);
      info.msAsentar = asento.ms;
      verificar();
      if (!asento.ok) return protegida('El visor no se asentó');
      const t2 = performance.now();
      const blobBright = await takePhotoSafe(ic, photoSettings);
      info.msToma2 = round(performance.now()-t2,1);
      verificar();
      if (!blobBright || !blobBright.size) throw new Error('toma de sombras vacía');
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
      const canvasBright = cropToCanvas(bmpBright, fitB, outW, outH);

      // 3) Alinear y rechazar movimiento excesivo.
      const al = alinearTomas(canvasDark, canvasBright);
      info.alineacion = { ok: al.ok, dx: al.dx, dy: al.dy, corr: al.corr, motivo: al.motivo || null };

      if (!al.ok) return protegida(al.motivo);

      // 4) Medir la razón de las dos fotos con la misma curva que usa el visor.
      const rNom = Math.pow(2, dEvNom);
      const rMed = razonEfectiva(al, S.crf);
      const rEff = rMed && rMed >= 1.25 && rMed <= rNom * 1.8 ? rMed : null;
      info.rNom = round(rNom, 3);
      info.rEff = rEff ? round(rEff, 3) : null;

      if (!rEff) return protegida('Las tomas tienen la misma luz');
      const gainBright = gainDark / rEff;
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
        const gananciaPrevia = 2**(-compensated(S.appliedEv));
        desactivar();
        if (!oscura && !cambio && video.videoWidth && video.videoHeight) {
          const w=video.videoWidth, h=video.videoHeight;
          const imagen=cropToCanvas(video,{sx:0,sy:0,sw:w,sh:h},w,h);
          oscura={source:imagen,srcW:w,srcH:h,hdr:{dark:imagen,bright:null,gainDark:gananciaPrevia,lut:S.crf}};
          info.fuente='cuadro de video';
        }
        if (oscura) { info.ok=true; info.modo='protegida'; }
        return oscura || null;
      }
      return null;
    } finally {
      bmpDark?.close(); bmpBright?.close();
      if (cambio && vigente()) {
        const m = measureSource(video,video.videoWidth,video.videoHeight);
        if (vigente()) {
          const restaurada = await sendEv(track,cap,evBase);
          if (vigente() && !restaurada) desactivar();
          else if (vigente() && m) {
            S.pending={fromEv:evBright,toEv:evBase,baseP50:m.p50,baseLuma:m.meanLuma,at:performance.now()};
            S.appliedEv=evBright;
          }
        }
      }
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
      camEv: S.proteger ? compensated(S.appliedEv) : 0,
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
    enHorquilla: () => S.busyPhoto,
    bracketPhoto,
    resetExposure,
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
      meterMs: round(S.meterMs, 3),
      crf: S.crfInfo,
      lastBracket: S.lastBracket,
    }),
  };
})();
