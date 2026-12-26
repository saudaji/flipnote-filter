// FILM · mandos del cuerpo. La luz y el enfoque pertenecen a la pista real, no al revelado.
(() => {
  'use strict';

  const flashKey = document.getElementById('btnFilmFlash');
  const focus = document.getElementById('filmFocus');
  const focusValue = document.getElementById('vFilmFocus');
  const exposure = () => window.flipCaptura;
  const settleLimit = 1800, settleMin = 900, settleWindow = 240;
  let camera, shot, last;

  function active() {
    return typeof camFamily !== 'undefined' && camFamily === 'FILM' && activeTab === 'cam'
      && !window.flipPortal?.active && !document.hidden;
  }

  function focusStops(caps) {
    const { min, max, step } = caps.focusDistance || {};
    if (!['manual', 'continuous'].every(mode => caps.focusMode?.includes(mode))
      || !Number.isFinite(min) || !(max > min)) return [];
    const far = max === Infinity ? Math.max(1000, min) : max;
    const marks = [min, .3, .5, 1, 2, 5, far].filter(m => m >= min && m <= far);
    return [...new Set(marks.map(m => +(step > 0
      ? Math.min(max, min + Math.round((m - min) / step) * step) : m).toFixed(6)))].sort((a, b) => a - b);
  }

  function sync() {
    const { flash, stops = [], focusAt = 0 } = camera || {};
    const distance = stops[focusAt - 1];
    const label = distance == null ? 'AUTO'
      : distance === stops.at(-1) ? '∞'
      : (distance >= .1 ? +distance.toFixed(1) : +distance.toPrecision(2)) + ' m';
    // (con el cuerpo en manual, ISO y VELOCIDAD mandan en la exposición: FLASH se aparta y se apaga)
    const manual = !!window.flipManual?.activo();
    if (manual && camera?.flash) camera.flash = false;
    flashKey.hidden = !hasLight(camera) || manual;
    flashKey.classList.toggle('is-on', !!flash && !manual);
    flashKey.setAttribute('aria-pressed', String(!!flash));
    focus.closest('.film-ctrl-row').hidden = !stops.length;
    focus.max = stops.length;
    focus.value = focusAt;
    if (focusValue.textContent !== label) focusValue.textContent = label;
    focus.setAttribute('aria-valuetext', label);
    window.flipConsole?.knob(focus.id)?.setAttribute('aria-valuetext', label);
  }

  function timed(promise, ms, signal) {
    return new Promise((resolve, reject) => {
      const cancel = () => finish(reject, new DOMException('Captura cancelada', 'AbortError'));
      const timer = setTimeout(() => finish(reject, new DOMException('La cámara tardó de más', 'TimeoutError')), ms);
      function finish(done, value) {
        clearTimeout(timer);
        signal?.removeEventListener('abort', cancel);
        done(value);
      }
      Promise.resolve(promise).then(value => finish(resolve, value), error => finish(reject, error));
      if (signal?.aborted) cancel();
      else signal?.addEventListener('abort', cancel, { once: true });
    });
  }

  // Usar la misma cola que PROTEGER: ninguna orden devuelve una configuración vieja de la pista.
  function apply(state, patch, keys, guarded = () => true) {
    const { track } = state;
    return exposure().ordenar(track, async () => {
      if (track.readyState !== 'live' || !guarded()) return false;
      const strip = entry => {
        const copy = { ...entry };
        for (const key of keys) delete copy[key];
        return copy;
      };
      const base = strip(track.getConstraints?.() || {});
      const advanced = (base.advanced || []).map(strip).filter(entry => Object.keys(entry).length);
      // El zoom persistente de la pista puede estar restringido al ocultar el documento.
      if (document.hidden) {
        delete base.zoom;
        for (const entry of advanced) delete entry.zoom;
      }
      for (const constraints of [{ ...base, advanced: [...advanced, patch] }, { ...base, advanced, ...patch }]) {
        try {
          await timed(track.applyConstraints(constraints), 360);
          const reported = track.getSettings?.() || {};
          if (Object.entries(patch).every(([key, value]) => reported[key] === undefined
            || reported[key] === value || (key === 'focusDistance' && Math.abs(reported[key] - value) < 1e-5))) return true;
        } catch (error) {
          if (error.name === 'TimeoutError') {
            track.stop();
            return false;
          }
        }
      }
      return false;
    });
  }

  function restoreFocus(state) {
    if (!state || !state.manual) return;
    if (state.restoringFocus) return state.restoringFocus;
    state.restoringFocus = apply(state, { focusMode: 'continuous' }, ['focusMode', 'focusDistance'])
      .then(ok => {
        if (!ok && state.track.readyState === 'live') state.track.stop();
        state.manual = false;
      }).finally(() => { state.restoringFocus = null; });
    state.focusAt = 0;
    return state.restoringFocus;
  }

  async function setFocus(index) {
    const state = camera;
    if (!active() || !state?.stops.length || !Number.isInteger(index) || index < 0 || index > state.stops.length) return false;
    const turn = ++state.focusTurn;
    state.focusAt = index;
    sync();
    if (!index) {
      await restoreFocus(state);
      return true;
    }
    await state.restoringFocus;
    const current = () => camera === state && turn === state.focusTurn && active();
    if (!current()) return false;
    state.manual = true;
    const ok = await apply(state, { focusMode: 'manual', focusDistance: state.stops[index - 1] },
      ['focusMode', 'focusDistance'], current);
    if (!ok && current()) { await restoreFocus(state); sync(); }
    return ok;
  }

  function dreamFocus(on) {
    const state = camera, distance = state?.stops[state.focusAt - 1];
    if (!state?.manual || distance == null) return;
    const turn = ++state.focusTurn;
    const patch = on ? { focusMode: 'continuous' } : { focusMode: 'manual', focusDistance: distance };
    return apply(state, patch, ['focusMode', 'focusDistance'], () => camera === state && turn === state.focusTurn);
  }

  function lightOff(job) {
    if (!job.lit) return;
    if (!job.off) job.off = apply(job.state, { torch: false }, ['torch']).then(ok => {
      if (ok && job.torchStarted != null) job.torchMs = Math.round(performance.now() - job.torchStarted);
      if (!ok && job.state.track.readyState === 'live') {
        job.state.track.stop();
        flipToast('Desactiva la luz desde los controles de la cámara.');
      } else if (!ok && job.state.track.getSettings?.().torch === true) {
        flipToast('Desactiva la luz desde los controles de la cámara.');
      }
    });
    return job.off;
  }

  function deactivate(state = camera) {
    if (!state) return;
    state.flash = false;
    state.focusTurn++;
    const job = shot?.state === state ? shot : null;
    job?.abort.abort();
    return [job && lightOff(job), restoreFocus(state)].filter(Boolean);
  }

  function onRelease(track) {
    if (!camera || track !== camera.track) return [];
    const pending = deactivate(camera);
    camera = null;
    sync();
    return pending;
  }

  function onTrack(track) {
    if (track === camera?.track) return;
    onRelease(camera?.track);
    if (track?.readyState !== 'live') return;
    let caps = {};
    try { caps = track.getCapabilities?.() || {}; } catch (_) {}
    const front = (track.getSettings?.().facingMode || caps.facingMode?.[0]) === 'user';
    const torch = !front && (caps.torch === true || caps.torch?.includes?.(true));
    camera = { track, torch, destello: false, flash: false, front, stops: focusStops(caps), focusAt: 0, focusTurn: 0 };
    sync();
    if (active()) probe(camera);
  }

  async function probe(state) {
    if (state.probed || state.front || typeof ImageCapture !== 'function') return;
    state.probed = true;
    try {
      const ic = new ImageCapture(state.track);
      if (typeof ic.getPhotoCapabilities !== 'function') return;
      state.photoCaps = await timed(ic.getPhotoCapabilities(), 450);
      state.destello = !!state.photoCaps?.fillLightMode?.includes('flash');
      if (state === camera) sync();
    } catch (_) {}
  }

  function hasLight(state) {
    if (window.flipLuz?.on()) return false;   // (la luz ya está encendida: el destello de una toma sobra)
    return state?.torch || (state?.destello && !state.rejectedFlash && state.photoCaps.fillLightMode.includes('off'));
  }

  function onCamState() {
    if (active() && camera) probe(camera);
    else if (camera?.flash || camera?.focusAt || shot) { deactivate(); sync(); }
  }

  function onSwitch(track) {
    if (track && camera?.track === track) { deactivate(); sync(); }
  }

  flashKey.addEventListener('click', () => {
    if (!active() || !hasLight(camera) || window.flipManual?.activo()) return;
    camera.flash = !camera.flash;
    sync();
  });
  focus.addEventListener('input', () => setFocus(Number(focus.value)));
  document.addEventListener('visibilitychange', () => { if (document.hidden) onCamState(); }, true);
  window.addEventListener('pagehide', () => { deactivate(); sync(); });

  const meter = document.createElement('canvas');
  meter.width = 24;
  meter.height = 16;
  const meterCtx = meter.getContext('2d', { willReadFrequently: true });
  const linear = Float32Array.from({ length: 256 }, (_, i) => {
    const v = i / 255;
    return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
  });
  function mean(video) {
    meterCtx.drawImage(video, 0, 0, meter.width, meter.height);
    const { data } = meterCtx.getImageData(0, 0, meter.width, meter.height);
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += .2126 * linear[data[i]] + .7152 * linear[data[i + 1]] + .0722 * linear[data[i + 2]];
    return sum * 4 / data.length;
  }

  // La primera meseta puede ser el sobrepaso de la exposición. Se mide una ventana
  // de cuadros nuevos cerca del final de la respuesta del automático.
  function settle(video, signal) {
    return new Promise(resolve => {
      const start = performance.now();
      const native = typeof video.requestVideoFrameCallback === 'function';
      let frame, time = video.currentTime, samples = 0;
      const recent = [];
      const next = () => { frame = native ? video.requestVideoFrameCallback(tick) : setTimeout(tick, 38); };
      const timer = setTimeout(() => finish(false), settleLimit);
      function finish(stable) {
        if (native) video.cancelVideoFrameCallback(frame);
        else clearTimeout(frame);
        clearTimeout(timer);
        signal.removeEventListener('abort', cancel);
        resolve({ stable, ms: Math.min(settleLimit, Math.round(performance.now() - start)), samples });
      }
      const cancel = () => finish(false);
      function tick(now = performance.now()) {
        if (!native && video.currentTime === time) { next(); return; }
        time = video.currentTime;
        let value;
        try { value = mean(video); } catch (_) { finish(false); return; }
        const delta = Math.max(.0006, value * .045);
        samples++;
        recent.push({ now, value });
        while (recent.length > 4 && now - recent[1].now >= settleWindow) recent.shift();
        const values = recent.map(entry => entry.value);
        if (now - start >= settleMin && recent.length >= 4 && now - recent[0].now >= settleWindow
          && Math.max(...values) - Math.min(...values) <= delta) finish(true);
        else next();
      }
      if (signal.aborted) { finish(false); return; }
      signal.addEventListener('abort', cancel, { once: true });
      next();
    });
  }

  // Mismo recorte central y razón en pasos que la medición en el teléfono.
  const lightMap = document.createElement('canvas');
  lightMap.width = 12;
  lightMap.height = 16;
  const lightCtx = lightMap.getContext('2d', { willReadFrequently: true });
  function mapaLuz(source) {
    const w = source.videoWidth || source.width, h = source.videoHeight || source.height;
    const sw = Math.min(w, h * .75), sh = sw / .75;
    lightCtx.drawImage(source, (w - sw) / 2, (h - sh) / 2, sw, sh, 0, 0, lightMap.width, lightMap.height);
    const { data } = lightCtx.getImageData(0, 0, lightMap.width, lightMap.height);
    return Array.from({ length: lightMap.width * lightMap.height }, (_, i) => {
      const p = i * 4;
      const y = (.2126 * data[p] + .7152 * data[p + 1] + .0722 * data[p + 2]) / 255;
      return y ** 2.2 + .002;
    });
  }

  function compararLuz(con, sin, referencia) {
    const mapa = con.map((value, i) => Math.log2(value / sin[i]));
    const average = values => values.reduce((sum, value) => sum + value, 0) / values.length;
    const media = average(mapa);
    const desviacion = Math.sqrt(average(mapa.map(value => (value - media) ** 2)));
    const fraccionIluminada = mapa.filter(value => value >= .5).length / mapa.length;
    let correlacion = null;
    if (referencia) {
      const ref = average(referencia);
      const sd = Math.sqrt(average(referencia.map(value => (value - ref) ** 2)));
      if (sd > 0 && desviacion > 0)
        correlacion = average(mapa.map((value, i) => (value - media) * (referencia[i] - ref))) / (desviacion * sd);
    }
    return { media, desviacion, fraccionIluminada, correlacion, mapa };
  }

  function crop(source, fit, shot) {
    if (shot) shot.toma = [source.videoWidth || source.width, source.videoHeight || source.height];
    const k = Math.min(1, flipFilm.photoCap / Math.max(fit.sw, fit.sh));
    const canvas = _photoCanvas(Math.max(2, Math.round(fit.sw * k)), Math.max(2, Math.round(fit.sh * k)), shot);
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, fit.sx, fit.sy, fit.sw, fit.sh, 0, 0, canvas.width, canvas.height);
    return { source: canvas, srcW: canvas.width, srcH: canvas.height };
  }

  async function encender(job, video) {
    const { state, abort: { signal } } = job;
    job.lit = true; // incluso una orden rechazada puede haber cambiado el dispositivo
    if (!await apply(state, { torch: true }, ['torch'], () => !signal.aborted)) throw Error('Linterna no disponible');
    job.torchStarted = performance.now();
    return settle(video, signal);
  }

  async function medirLinterna(video) {
    if (shot || !active() || !camera?.torch || !video.videoWidth) return null;
    const job = shot = { state: camera, lit: false, abort: new AbortController() };
    try {
      await exposure().prepararFlash(job.state.track);
      return await encender(job, video);
    } finally { await lightOff(job); shot = null; }
  }

  async function takePhoto(video, matchFraming, samples, diagnostic) {
    if (shot || !wantsFlash() || !video.videoWidth) return null;
    const state = camera, job = shot = { state, lit: false, abort: new AbortController() };
    const { track, photoCaps } = state;
    const { signal } = job.abort;
    const info = last = { from: null, settled: null, torchMs: null };
    const check = () => {
      if (signal.aborted || camera !== state || track.readyState !== 'live' || !active()) throw Error('Captura cancelada');
    };
    let bitmap;
    try {
      await exposure().prepararFlash(track);
      check();
      const settings = {};
      if (photoCaps?.imageWidth?.max) settings.imageWidth = photoCaps.imageWidth.max;
      if (photoCaps?.imageHeight?.max) settings.imageHeight = photoCaps.imageHeight.max;
      const ic = typeof ImageCapture === 'function' ? new ImageCapture(track) : null;
      if (samples) samples.videoAntes = mapaLuz(video);
      if (!state.torch) {
        const ambient = await timed(ic.takePhoto({ ...settings, fillLightMode: 'off' }), 3500, signal);
        check();
        const control = await createImageBitmap(ambient);
        let sin;
        try {
          sin = mapaLuz(control);
        } finally { control.close(); }
        check();
        const blob = await timed(ic.takePhoto({ ...settings, fillLightMode: 'flash' }), 3500, signal);
        check();
        bitmap = await createImageBitmap(blob);
        check();
        const { media, desviacion, fraccionIluminada } = compararLuz(mapaLuz(bitmap), sin);
        info.verificacion = { media, desviacion, fraccionIluminada };
        if (media < .35 || fraccionIluminada < .25) {
          state.rejectedFlash = true;
          state.flash = false;
          sync();
          flipToast('El destello no iluminó la foto.');
          throw Error('El destello no iluminó la foto');
        }
        info.from = 'destello';
      } else {
        info.settled = await encender(job, video);
        check();
        if (samples) samples.videoLinterna = mapaLuz(video);
        info.from = 'linterna';
        if (ic) {
          let blob;
          if (photoCaps?.fillLightMode?.includes('off')) settings.fillLightMode = 'off';
          try {
            blob = await timed(ic.takePhoto(settings), 3500, signal);
          } catch (error) {
            if (!['TypeError', 'OverconstrainedError', 'NotSupportedError'].includes(error.name)) throw error;
          }
          if (blob?.size) {
            await lightOff(job);
            check();
            bitmap = await createImageBitmap(blob);
          }
        }
      }
      check();
      if (samples) {
        samples.foto = mapaLuz(bitmap || video);
        samples.origenFoto = bitmap ? 'sensor' : 'video';
      }
      if (!bitmap) return crop(video, { sx: 0, sy: 0, sw: video.videoWidth, sh: video.videoHeight }, diagnostic);
      const fit = matchFraming(bitmap, video);
      if (fit?.score >= .5) return crop(bitmap, fit, diagnostic);
      // Con destello cambia el reparto de luz respecto al visor. Conservar la toma aunque la
      // correlación falle y usar el recorte central con las proporciones del vídeo.
      const sw = Math.min(bitmap.width, bitmap.height * video.videoWidth / video.videoHeight);
      const sh = sw * video.videoHeight / video.videoWidth;
      return crop(bitmap, { sx: (bitmap.width - sw) / 2, sy: (bitmap.height - sh) / 2, sw, sh }, diagnostic);
    } catch (error) {
      info.error = error.message;
      return null;
    } finally {
      bitmap?.close();
      await lightOff(job);
      info.torchMs = job.torchMs ?? null;
      shot = null;
    }
  }

  function wantsFlash() {
    return !!camera?.flash && !!hasLight(camera) && camera.track.readyState === 'live' && active() && !window.flipManual?.activo();
  }
  window.flipFilmCuerpo = {
    onTrack, onRelease, onCamState, onSwitch, wantsFlash, takePhoto, syncUI: sync,
    busy: () => !!shot, setFocus, dreamFocus, medirLinterna, mapaLuz, compararLuz,
    zoom: (track, value) => camera?.track === track && (camera.manual || shot)
      ? apply(camera, { zoom: value }, ['zoom']) : null,
    state: () => ({ torch: !!camera?.torch, destello: !!camera?.destello, flash: !!camera?.flash,
      fillLightMode: camera?.photoCaps?.fillLightMode || [], distances: camera?.stops || [], focus: camera?.focusAt || 0, last }),
  };
  sync();
})();
