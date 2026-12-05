import { openVideo, renderFile } from './render.js';

const id = name => document.getElementById(name);
const source = id('source'), preview = id('preview'), camera = id('camera');
const status = value => { id('status').textContent = value; };
let job, input, fileUrl, resultUrl, version = 0, aspect, film;

async function engine() {
  if (camera.contentDocument?.readyState !== 'complete') await new Promise(resolve => camera.addEventListener('load', resolve, { once: true }));
  const core = camera.contentWindow;
  if (typeof core._renderCamEngineFrame !== 'function' || !core.flipFilm?.archiveRenderer) throw Error('No cargó el motor de foto de la copia v148');
  return core;
}

function painter(core, { mode, cell, ev, grain }) {
  if (mode === 'none') return null;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { alpha: false });
  if (mode === 'film') film ||= core.flipFilm.archiveRenderer();
  return (frame, width, height, now) => {
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    if (mode === 'film') {
      ctx.drawImage(frame, 0, 0, width, height);
      if (Math.max(width, height) > core.flipFilm.photoCap) throw Error(`FILM · MÁXIMA llega a ${core.flipFilm.photoCap} px en esta versión`);
      // Cadencia del grano de FILM a 24 Hz, evaluada en el tiempo del archivo.
      const seed = (Math.floor(now * 24 / 1000) % 211) * 1.37;
      const look = { ...core.flipFilm.settings(), ev, grain, stock: 'RETRATO400', w: width, h: height, seed };
      const painted = film.develop(canvas, { ...look, luces: look.luces / 10 });
      if (!painted) throw Error('FILM requiere WebGL 2 con su revelador disponible');
      return painted;
    }
    const ratio = width / height;
    if (aspect !== ratio) { core.applyCamAspect(width, height); aspect = ratio; }
    core.eval(`dsiCeldaVal = ${cell}`);
    core._renderCamEngineFrame(frame, width, height, ctx, false, {
      path: 'capture', family: 'DSI', variant: 'STD', now, resolution: 'max', outW: width, outH: height,
    });
    return canvas;
  };
}

const settings = () => ({ mode: id('look').value, cell: id('cell').valueAsNumber, ev: id('ev').valueAsNumber / 3, grain: id('grain').checked });

async function paintPreview() {
  if (job || source.readyState < 2 || source.seeking) return;
  const { videoWidth: width, videoHeight: height, currentTime: time } = source;
  const current = version;
  const core = await engine();
  if (current !== version || job) return;
  const render = painter(core, settings());
  if (preview.width !== width || preview.height !== height) { preview.width = width; preview.height = height; }
  preview.getContext('2d', { alpha: false }).drawImage(render ? render(source, width, height, time * 1000) : source, 0, 0, width, height);
  preview.hidden = false;
  id('time').value = `${Math.floor(time / 60)}:${(time % 60).toFixed(3).padStart(6, '0')}`;
}

function clearResult() {
  id('result').hidden = true;
  if (resultUrl) { URL.revokeObjectURL(resultUrl); resultUrl = null; }
}

async function choose(file) {
  if (!file || job) return;
  const current = ++version;
  input = null;
  preview.hidden = true;
  clearResult();
  id('render').disabled = id('seek').disabled = true;
  id('seek').value = '0';
  id('progress').value = 0;
  id('media').textContent = 'Leyendo medidas y pistas…';
  status('Leyendo el índice del archivo…');
  if (fileUrl) URL.revokeObjectURL(fileUrl);
  fileUrl = URL.createObjectURL(file);
  source.src = fileUrl;
  try {
    const opened = await openVideo(file);
    if (current !== version) return;
    input = opened;
    id('render').disabled = false;
    id('media').textContent = `${opened.width} × ${opened.height} · ${opened.video.count} cuadros · ${opened.audio ? 'con audio' : 'sin audio'}`;
    status('Listo para renderizar.');
  } catch (error) {
    if (current !== version) return;
    id('media').textContent = 'Archivo fuera del prototipo';
    status(`${error.message}. Para otros archivos usa el flujo actual de FLIP.`);
  }
}

source.addEventListener('loadeddata', () => {
  id('seek').max = Math.max(0, source.duration - 0.001);
  id('seek').disabled = false;
  paintPreview().catch(error => status(error.message));
});
source.addEventListener('seeked', () => paintPreview().catch(error => status(error.message)));
id('seek').addEventListener('input', event => { source.currentTime = event.target.valueAsNumber; });
id('file').addEventListener('change', event => choose(event.target.files[0]));
id('drop').addEventListener('dragover', event => { event.preventDefault(); event.currentTarget.classList.add('drag'); });
id('drop').addEventListener('dragleave', event => event.currentTarget.classList.remove('drag'));
id('drop').addEventListener('drop', event => { event.preventDefault(); event.currentTarget.classList.remove('drag'); choose(event.dataTransfer.files[0]); });

function showSettings() {
  const { mode, cell, ev } = settings();
  id('cellRow').hidden = mode !== 'dsi';
  id('evRow').hidden = id('grainRow').hidden = mode !== 'film';
  id('evValue').value = `${ev.toFixed(2)} EV`;
  id('cellValue').value = cell;
  paintPreview().catch(error => status(error.message));
}
for (const control of ['look', 'cell', 'ev', 'grain']) id(control).addEventListener('input', showSettings);
id('diskRow').hidden = !(typeof showSaveFilePicker === 'function' && navigator.storage?.getDirectory);
id('cancel').addEventListener('click', () => job?.abort());

id('render').addEventListener('click', async () => {
  if (!input || job) return;
  job = new AbortController();
  const controls = ['file', 'look', 'cell', 'ev', 'grain', 'disk', 'seek', 'render'];
  for (const control of controls) id(control).disabled = true;
  id('cancel').disabled = false;
  clearResult();
  id('progress').value = 0;
  const look = settings(), name = `${input.file.name.replace(/\.[^.]*$/, '')}-${look.mode}.mp4`;
  let last = 0;
  try {
    const handle = id('disk').checked ? await showSaveFilePicker({ suggestedName: name,
      types: [{ description: 'Video MP4', accept: { 'video/mp4': ['.mp4'] } }] }) : null;
    const core = await engine();
    core._resetCamEngineState('capture');
    status('Preparando el render…');
    const result = await renderFile(input, { paint: painter(core, look), handle, signal: job.signal,
      progress(done, count, eta) {
        if (done < count && performance.now() - last < 140) return;
        last = performance.now();
        id('progress').value = done / count;
        status(done === count ? 'Escribiendo el índice del MP4…' : `${done} de ${count} cuadros · quedan unos ${Math.ceil(eta)} s`);
      },
    });
    if (result.blob) {
      resultUrl = URL.createObjectURL(result.blob);
      Object.assign(id('result'), { href: resultUrl, download: name, hidden: false });
    }
    const belowSource = result.bitrate < input.video.total * 8 / input.duration;
    status(`${handle ? 'Guardado' : 'Listo'} · ${result.frames} cuadros · ${(result.frames / result.seconds).toFixed(1)} cuadros/s · ${result.seconds.toFixed(2)} s${belowSource ? ' · tasa de video menor que la fuente' : ''}`);
  } catch (error) { status(error.name === 'AbortError' || job.signal.aborted ? 'Render cancelado.' : error.message); }
  finally {
    job = null;
    for (const control of controls) id(control).disabled = false;
    id('cancel').disabled = true;
  }
});
