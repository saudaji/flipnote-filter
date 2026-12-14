// SALIDA de FILM. El mismo archivo atiende el selector y revela una foto por mensaje en el trabajador.
((root) => {
  'use strict';
  const inWorker = typeof window === 'undefined';

  async function decode(file) {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch (error) {
      if (inWorker) throw error;
      const url = URL.createObjectURL(file), image = new Image();
      try { image.src = url; await image.decode(); return image; }
      finally { URL.revokeObjectURL(url); }
    }
  }

  async function reveal(file, look, seed, maxPixels, photoCap, engine) {
    const decoded = await decode(file);
    const srcW = decoded.naturalWidth || decoded.width, srcH = decoded.naturalHeight || decoded.height;
    // Conserva el encuadre original. La toma MÁXIMA de FILM marca el tope de área y de lado.
    const scale = Math.min(1, photoCap / Math.max(srcW, srcH), Math.sqrt(maxPixels / (srcW * srcH)));
    const w = Math.max(1, Math.floor(srcW * scale)), h = Math.max(1, Math.floor(srcH * scale));
    const source = inWorker ? new OffscreenCanvas(w, h) : document.createElement('canvas');
    if (!inWorker) { source.width = w; source.height = h; }
    try {
      // Subir un lienzo mantiene la orientación al hacer el giro de filas para WebGL.
      try {
        const ctx = source.getContext('2d', { alpha: false });
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(decoded, 0, 0, w, h);
      } finally { if (decoded.close) decoded.close(); }
      // (el polvo de un archivo sale de él: la misma foto, las mismas motas)
      const canvas = engine.develop(source, { ...look, seed, luces: look.luces / 10, polvoSeed: ((file.size || 0) % 65521) * 131 + w * 7 + h });
      if (!canvas) return null;
      const quality = w * h > 2500000 ? 0.95 : 0.92;
      if (inWorker) return await canvas.convertToBlob({ type: 'image/jpeg', quality });
      return await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
    } finally { source.width = source.height = 1; }
  }

  if (inWorker) {
    root.flipFilmArchiveWorker = true;
    importScripts('./film-optica.js', './film.js');
    const engine = root.flipFilmArchive;
    root.onmessage = async ({ data: { file, look, seed, maxPixels } }) => {
      if (!engine.available()) { root.postMessage({ unavailable: true }); return; }
      try {
        const blob = await reveal(file, look, seed, maxPixels, engine.photoCap, engine);
        root.postMessage(blob ? { blob } : { unavailable: true });
      } catch (_) { root.postMessage({ blob: null }); }
    };
    return;
  }

  const filesKey = document.getElementById('filmFiles'), picker = document.getElementById('filmFilePicker');
  const lutKey = document.getElementById('filmLut');
  const currentLook = () => ({ stock: camVariant, calibracion: flipFilm.calibracion(), ...flipFilm.settings() });
  const yieldToCamera = () => new Promise(resolve => {
    if (document.hidden) setTimeout(resolve);
    else requestAnimationFrame(() => setTimeout(resolve));
  });
  function startWorker(file) {
    try { return new Worker(file); } catch (_) { return null; }
  }

  function askWorker(worker, job, signal) {
    return new Promise(resolve => {
      const finish = result => {
        signal.removeEventListener('abort', cancel);
        worker.onmessage = worker.onerror = worker.onmessageerror = null;
        resolve(result);
      };
      const cancel = () => finish(null);
      signal.addEventListener('abort', cancel, { once: true });
      worker.onmessage = ({ data }) => finish(data);
      worker.onerror = worker.onmessageerror = event => {
        event.preventDefault();
        finish({ unavailable: true });
      };
      try { worker.postMessage(job); } catch (_) { finish({ unavailable: true }); }
    });
  }

  let batch = null, sequence = 0;
  filesKey.addEventListener('click', () => {
    if (batch) { batch.abort(); return; }
    picker.click();
  });
  picker.addEventListener('change', async () => {
    const files = Array.from(picker.files);
    picker.value = '';
    if (!files.length || batch) return;
    const clone = window.flipClonFilm?.archiveLook();
    const look = clone || currentLook(), abort = batch = new AbortController(), signal = abort.signal;
    const { width, height } = _getFlipRecordDimensions(null, { resolution: 'max', aspectRatio: '16:9', photo: true });
    const maxPixels = width * height;
    const startSeed = Math.random() * 211, name = `flip_film_${_flipTs()}_${++sequence}`;
    let worker = clone ? null : startWorker('./film-archivos.js'), fallback = null;
    const show = n => {
      filesKey.textContent = n + '/' + files.length;
      filesKey.setAttribute('aria-label', 'Cancelar revelado. ' + n + ' de ' + files.length);
    };
    filesKey.classList.add('is-on');
    show(0);
    try {
      for (let i = 0; i < files.length; i++) {
        await yieldToCamera();
        if (signal.aborted) break;
        const file = files[i], seed = startSeed + i * 1.37;
        try {
          let blob;
          if (worker) {
            const result = await askWorker(worker, { file, look, seed, maxPixels }, signal);
            if (signal.aborted) break;
            if (result.unavailable) { worker.terminate(); worker = null; }
            blob = result.blob;
          }
          // El decodificador de imagen de la página puede abrir archivos que el trabajador no leyó.
          if (!blob) {
            fallback ||= clone ? flipClonFilm.archiveRenderer() : flipFilm.archiveRenderer();
            blob = await reveal(file, look, seed, maxPixels, flipFilm.photoCap, fallback);
          }
          if (signal.aborted) break;
          if (blob) await saveBlob(blob, `${name}_${i + 1}.jpg`);
        } catch (_) { /* Un archivo ilegible no interrumpe la cola. */ }
        show(i + 1);
      }
    } finally {
      if (worker) worker.terminate();
      if (fallback) fallback.close();
      batch = null;
      filesKey.classList.remove('is-on');
      filesKey.removeAttribute('aria-label');
      filesKey.textContent = 'ARCHIVOS';
    }
  });

  lutKey.addEventListener('click', async () => {
    const look = currentLook(), stock = flipFilm.physics.STOCKS[look.stock];
    if (!stock || stock.kind === 'mono') return;
    const worker = startWorker('./film-lut.js');
    lutKey.disabled = true;
    try {
      const request = worker && await askWorker(worker, look, new AbortController().signal);
      const cube = typeof request === 'string' ? request : flipFilmLut.cube(look);
      const name = stock.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-');
      _downloadBlob(new Blob([cube], { type: 'text/plain' }), `flip-${name}.cube`);
    } finally {
      if (worker) worker.terminate();
      lutKey.disabled = false;
    }
  });
})(globalThis);
