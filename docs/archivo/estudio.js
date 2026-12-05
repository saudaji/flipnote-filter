import { openVideo, outputSize } from './render.js';
import { makeMotor, settingsFrom, renderWithLook } from './motor.js';

const THEME = new URL('./estudio.css', import.meta.url);
const READY = 'Archivo listo';
const groups = [['film', 'FILM'], ['digital', 'DIGITAL'], ['custom', 'CUSTOM']];
const fileTypes = 'image/*,video/*,.mov,.mp4,.m4v,.webm';
const fpsTime = seconds => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(2).padStart(5, '0')}`;
const item = (tag, css, label) => Object.assign(document.createElement(tag), { className: css, textContent: label || '' });

function button(label, run, css = '') {
  const node = item('button', css, label);
  node.type = 'button';
  node.addEventListener('click', run);
  return node;
}

export function mount({ legacy, showRoll }) {
  const sheet = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: THEME });
  document.head.append(sheet);
  const dialog = document.createElement('dialog');
  dialog.id = 'estudioArchivo';
  dialog.setAttribute('aria-labelledby', 'archivoHeading');
  dialog.innerHTML = `
    <div class="ar-workspace">
      <header class="ar-top">
        <button type="button" data-ar="close">‹ Cámaras</button>
        <img class="ar-brand" src="./brand/rollo-en-anil/marca/logotipo.svg" alt="FLIP">
        <span class="ar-mascot" aria-hidden="true"></span>
        <h1 id="archivoHeading">Procesar archivo</h1>
        <button type="button" data-ar="roll">Carrete</button>
      </header>
      <div class="ar-desk">
        <aside class="ar-library" aria-label="Cámaras y variantes">
          <h2>Cámaras</h2><div class="ar-groups" data-ar="groups"></div>
          <label class="ar-field">Cámara <select data-ar="family" aria-label="Cámara"></select></label>
          <div class="ar-sheet-label"><b>Variantes</b><output data-ar="variantCount"></output></div>
          <div class="ar-contact" data-ar="variants"></div>
        </aside>
        <article class="ar-view" aria-label="Visor de archivo">
          <div class="ar-viewhead"><div><span>Visor de archivo</span> <h2 data-ar="look"></h2></div><small data-ar="dimensions"></small></div>
          <div class="ar-well" data-ar="well"><canvas data-ar="preview" aria-label="Vista previa del video procesado" hidden></canvas><p data-ar="empty">Cargando video…</p></div>
          <div class="ar-transport">
            <div class="ar-seekrow">
              <button type="button" data-ar="play" aria-label="Reproducir">▶</button>
              <input type="range" data-ar="seek" min="0" max="0" step="0.001" value="0" aria-label="Tiempo del video">
              <output data-ar="time">0:00.00</output>
              <span>/</span><span data-ar="duration">0:00.00</span>
            </div>
            <div class="ar-actions">
              <button type="button" data-ar="open">Abrir archivo</button>
              <button type="button" data-ar="audio" aria-pressed="true" aria-label="Activar sonido de la vista previa">Sin sonido</button>
              <button type="button" data-ar="legacy" hidden>Usar exportación anterior</button>
              <label class="ar-disk" data-ar="diskLabel" hidden><input type="checkbox" data-ar="disk"> Guardar en disco</label>
              <button type="button" class="ar-primary" data-ar="render" disabled>Renderizar</button>
              <button type="button" data-ar="cancel" hidden>Cancelar</button>
              <a class="ar-primary" data-ar="save" hidden>Guardar video</a>
            </div>
            <div class="ar-job"><progress data-ar="progress" value="0" max="1" aria-label="Progreso del render" hidden></progress>
              <p role="status" data-ar="status">Abriendo archivo…</p></div>
          </div>
        </article>
        <aside class="ar-inspector" aria-label="Parámetros de cámara">
          <h2>Parámetros</h2><select data-ar="section" aria-label="Sección de parámetros"></select>
          <div class="ar-controls" data-ar="controls"></div>
        </aside>
      </div>
      <footer><span data-ar="filename"></span><span data-ar="drop">Suelta un video para reemplazarlo</span><button type="button" data-ar="help" aria-expanded="false">? Atajos</button></footer>
      <div class="ar-help" data-ar="keys" hidden><p><kbd>Espacio</kbd> Reproducir o pausar</p><p><kbd>←</kbd> <kbd>→</kbd> Mover un cuadro</p><p><kbd>⌘/Ctrl + O</kbd> Abrir archivo</p><p><kbd>⌘/Ctrl + S</kbd> Guardar el render</p><p><kbd>Esc</kbd> Volver a Cámaras</p></div>
      <video data-ar="source" preload="auto" muted playsinline hidden></video>
      <input type="file" data-ar="picker" hidden>
    </div>`;
  document.body.append(dialog);
  const ui = Object.fromEntries(Array.from(dialog.querySelectorAll('[data-ar]'), node => [node.dataset.ar, node]));
  ui.picker.accept = fileTypes;
  const previewCtx = ui.preview.getContext('2d', { alpha: false });
  const source = ui.source;
  let origin, chosen, previewMotor, engine, families, file, input, opened, job, available;
  let sourceUrl, resultUrl, raf, pendingPreview, currentGroup = 'film';
  let controls = [], section = 'Cámara';
  const silenced = Object.freeze({ bass: 0, mid: 0, treble: 0, beat: 0, beats: 0 });

  function invalidate() {
    if (!ui.save.hidden) ui.status.textContent = 'Renderiza de nuevo para guardar los cambios.';
    ui.save.hidden = true;
    ui.render.hidden = false;
    ui.render.disabled = !input || !available;
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    resultUrl = null;
  }

  function paint() {
    pendingPreview = 0;
    if (!engine || !available || job || source.readyState < 2 || !dialog.open) return;
    const scale = Math.min(1, 1024 / Math.max(source.videoWidth, source.videoHeight));
    const w = Math.max(2, Math.round(source.videoWidth * scale)), h = Math.max(2, Math.round(source.videoHeight * scale));
    if (ui.preview.width !== w || ui.preview.height !== h) { ui.preview.width = w; ui.preview.height = h; }
    try {
      const painted = engine.paint(source, w, h, source.currentTime * 1000, silenced, file.lastModified);
      previewCtx.drawImage(painted, 0, 0, w, h);
      ui.preview.hidden = false;
      ui.empty.hidden = true;
    } catch (error) { ui.status.textContent = error.message; }
    ui.seek.value = source.currentTime;
    ui.time.value = fpsTime(source.currentTime);
  }

  const schedulePaint = () => { pendingPreview ||= requestAnimationFrame(paint); };
  function playback() {
    if (source.paused || !dialog.open) return;
    paint();
    raf = source.requestVideoFrameCallback ? source.requestVideoFrameCallback(playback) : requestAnimationFrame(playback);
  }
  function stopPlayback() {
    if (source.cancelVideoFrameCallback) source.cancelVideoFrameCallback(raf);
    else cancelAnimationFrame(raf);
    ui.play.textContent = '▶';
    ui.play.setAttribute('aria-label', 'Reproducir');
  }
  source.addEventListener('play', () => { ui.play.textContent = 'Ⅱ'; ui.play.setAttribute('aria-label', 'Pausar'); playback(); });
  source.addEventListener('pause', stopPlayback);
  source.addEventListener('ended', stopPlayback);
  source.addEventListener('seeked', schedulePaint);
  source.addEventListener('loadeddata', () => {
    ui.seek.max = Math.max(0, source.duration - 0.001);
    ui.duration.textContent = fpsTime(source.duration);
    ui.play.disabled = ui.seek.disabled = false;
    schedulePaint();
  });
  source.addEventListener('error', () => { if (sourceUrl) ui.empty.textContent = 'El navegador no pudo mostrar este video'; });

  const library = () => families.filter(entry => entry.group === currentGroup);
  function look(family, variant) {
    const focused = ui.variants.contains(document.activeElement);
    chosen = { family, variant };
    available = engine.choose(family, variant);
    invalidate();
    const config = families.find(entry => entry.id === family);
    const info = config.variants.find(entry => entry.id === variant);
    if (input) explainChoice();
    ui.look.textContent = family === 'none' ? 'Sin efecto' : `${family === 'FILM' ? '' : config.label + ' · '}${info.label}`;
    ui.variantCount.value = config.variants.length;
    ui.variants.replaceChildren(...config.variants.map(entry => {
      const key = button('', () => look(family, entry.id), 'ar-tile');
      key.setAttribute('aria-pressed', String(entry.id === variant));
      if (entry.hint) key.title = entry.hint;
      if (family !== 'none') {
        const thumb = item('img');
        thumb.src = `./body/look-${encodeURIComponent(family)}-${encodeURIComponent(entry.id)}.webp`;
        thumb.alt = '';
        thumb.loading = 'lazy';
        thumb.addEventListener('error', () => thumb.remove(), { once: true });
        key.append(thumb);
      }
      key.append(item('span', '', entry.label));
      return key;
    }));
    controls = engine.items();
    renderControls();
    if (focused) ui.variants.querySelector('[aria-pressed="true"]')?.focus();
    schedulePaint();
  }

  function explainChoice() {
    ui.legacy.hidden = !!available;
    ui.render.disabled = !available;
    const size = outputSize(input, chosen.family);
    if (!available) {
      ui.status.textContent = 'Esta cámara todavía se graba, no se renderiza';
      ui.preview.hidden = true;
      ui.empty.hidden = false;
      ui.empty.textContent = ui.status.textContent;
    } else {
      ui.status.textContent = size ? `FILM limita el archivo a ${size.width} × ${size.height} px antes de renderizar.`
        : 'Elige cámara y ajustes para renderizar.';
    }
  }

  function selectGroup(group, family, variant) {
    currentGroup = group;
    for (const key of ui.groups.children) key.setAttribute('aria-pressed', String(key.dataset.group === group));
    const cameras = library();
    ui.family.parentElement.hidden = cameras.length < 2;
    ui.family.replaceChildren(...cameras.map(entry => new Option(entry.label, entry.id)));
    const config = cameras.find(entry => entry.id === family) || cameras[0];
    if (!config) return;
    ui.family.value = config.id;
    look(config.id, config.variants.find(entry => entry.id === variant)?.id || config.variants[0].id);
  }
  ui.family.addEventListener('change', () => { const config = library().find(entry => entry.id === ui.family.value); look(config.id, config.variants[0].id); });

  function renderControls() {
    const sections = [...new Set(controls.map(control => control.section))];
    if (!sections.includes(section)) section = sections[0];
    ui.section.replaceChildren(...sections.map(name => new Option(name, name)));
    ui.section.value = section || '';
    ui.section.hidden = !section;
    ui.controls.replaceChildren(...controls.filter(control => control.section === section).map(control => {
      const row = item('label', 'ar-control');
      const caption = control.label[0] + control.label.slice(1).toLocaleLowerCase('es');
      const label = item('b', '', caption), value = item('output', '', control.shown);
      row.append(label, value);
      let field;
      if (control.options) {
        field = document.createElement('select');
        field.replaceChildren(...control.options.map(option => new Option(option.label, option.value)));
        value.hidden = true;
      } else {
        field = document.createElement('input');
        Object.assign(field, { type: control.kind, min: control.min, max: control.max, step: control.step });
        if (control.key === 'filmEv') row.classList.add('ar-ev');
      }
      field.value = control.value;
      field.setAttribute('aria-label', caption);
      const update = () => {
        control.value = field.value;
        value.value = engine.change(control.key, field.value);
        field.style.setProperty('--position', `${100 * (field.valueAsNumber - Number(field.min)) / (Number(field.max) - Number(field.min))}%`);
        invalidate();
        schedulePaint();
      };
      field.addEventListener('input', update);
      if (field.type === 'range') {
        field.style.setProperty('--position', `${100 * (field.valueAsNumber - Number(field.min)) / (Number(field.max) - Number(field.min))}%`);
        field.addEventListener('wheel', event => {
          if (event.ctrlKey || event.metaKey || !event.deltaY) return;
          event.preventDefault();
          if (event.deltaY < 0) field.stepUp(); else field.stepDown();
          update();
        }, { passive: false });
        field.addEventListener('dblclick', () => { field.value = control.initial; update(); });
      }
      row.append(field);
      return row;
    }));
    if (!controls.length) ui.controls.append(item('p', 'ar-muted', 'Esta variante conserva sus ajustes de fábrica.'));
  }
  ui.section.addEventListener('change', () => { section = ui.section.value; renderControls(); });

  function release() {
    opened?.abort();
    previewMotor?.close();
    engine = null;
    source.pause();
    source.removeAttribute('src');
    source.load();
    if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    sourceUrl = null;
    invalidate();
  }

  async function open(next, before = origin) {
    if (job) return;
    if (!dialog.open) { origin = before; dialog.showModal(); window.flipRest?.hold('archivo'); }
    release();
    opened = new AbortController();
    const signal = opened.signal;
    file = next;
    input = null;
    ui.filename.textContent = file.name;
    ui.look.textContent = '';
    ui.dimensions.textContent = '';
    ui.play.disabled = ui.seek.disabled = ui.render.disabled = true;
    ui.legacy.hidden = true;
    ui.preview.hidden = true;
    ui.empty.hidden = false;
    ui.empty.textContent = 'Cargando video…';
    ui.status.textContent = 'Leyendo el índice del video…';
    ui.progress.hidden = true;
    ui.progress.value = 0;
    ui.time.value = ui.duration.textContent = '0:00.00';
    ui.diskLabel.hidden = !(typeof showSaveFilePicker === 'function' && navigator.storage?.getDirectory);
    source.muted = true;
    ui.audio.setAttribute('aria-pressed', 'true');
    ui.audio.textContent = 'Sin sonido';
    sourceUrl = URL.createObjectURL(file);
    source.src = sourceUrl;
    previewMotor = makeMotor(dialog, settingsFrom(localStorage), file.size, signal);
    try {
      engine = await previewMotor.api;
      signal.throwIfAborted();
      families = [...engine.familyList(), { id: 'none', label: 'Sin efecto', group: 'digital', variants: [{ id: 'none', label: 'Sin efecto', available: true }] }];
      const selected = chosen || engine.setup();
      const group = families.find(entry => entry.id === selected.family)?.group || 'film';
      ui.groups.replaceChildren(...groups.map(([id, label]) => {
        const key = button(label, () => selectGroup(id));
        key.dataset.group = id;
        return key;
      }));
      selectGroup(group, selected.family, selected.variant);
      const candidate = await openVideo(file);
      signal.throwIfAborted();
      input = candidate;
      ui.dimensions.textContent = `${input.width} × ${input.height} · ${input.audio ? 'Con audio' : 'Sin audio'}`;
      ui.dimensions.textContent += input.transcode ? ` · AAC a ${input.transcode.config.bitrate / 1000} kb/s al guardar` : '';
      explainChoice();
    } catch (error) {
      if (signal.aborted) return;
      ui.status.textContent = error.message;
      ui.legacy.hidden = false;
    }
  }

  function close() {
    if (job) return;
    dialog.close();
    release();
    cancelAnimationFrame(pendingPreview);
    pendingPreview = 0;
    window.flipRest?.release('archivo');
    origin?.focus();
  }

  function working(on) {
    for (const field of dialog.querySelectorAll('.ar-library button, .ar-library select, .ar-inspector input, .ar-inspector select')) field.disabled = on;
    for (const key of ['play', 'seek', 'open', 'disk', 'close', 'roll', 'render']) ui[key].disabled = on;
    ui.render.hidden = on;
    ui.cancel.hidden = ui.progress.hidden = !on;
  }

  async function render() {
    if (!input || !available || job) return;
    job = new AbortController();
    const signal = job.signal;
    const settings = { ...chosen };
    const name = `${file.name.replace(/\.[^.]+$/, '')}-FLIP-${settings.variant}.mp4`;
    source.pause();
    invalidate();
    working(true);
    ui.progress.value = 0;
    ui.status.textContent = 'Preparando render…';
    let last = 0;
    try {
      const handle = ui.disk.checked ? await showSaveFilePicker({ suggestedName: name,
        types: [{ description: 'Video MP4', accept: { 'video/mp4': ['.mp4'] } }] }) : null;
      const stored = settingsFrom(previewMotor.frame.contentWindow.localStorage);
      const result = await renderWithLook(input, settings, { host: dialog, stored, controls, handle, signal,
        progress(done, count, eta) {
          if (done < count && performance.now() - last < 120) return;
          last = performance.now();
          ui.progress.value = done / count;
          ui.status.textContent = done === count ? 'Escribiendo el MP4…' : `${done} de ${count} cuadros · quedan unos ${Math.ceil(eta)} s`;
        },
      });
      if (result.blob) {
        resultUrl = URL.createObjectURL(result.blob);
        Object.assign(ui.save, { href: resultUrl, download: name, hidden: false });
      }
      ui.status.textContent = `${handle ? 'Video guardado' : READY} · ${result.frames} cuadros`;
    } catch (error) {
      ui.status.textContent = signal.aborted || error.name === 'AbortError' ? 'Render cancelado. Puedes seguir ajustando el video.' : error.message;
      ui.legacy.hidden = signal.aborted || error.name === 'AbortError';
    } finally {
      job = null;
      working(false);
      if (!ui.save.hidden) ui.save.focus();
    }
  }

  const chooseFile = () => ui.picker.click();
  function read(next) {
    if (!next || job) return;
    if (next.type.startsWith('image/')) legacy(next);
    else open(next);
  }
  const seek = () => { if (source.readyState >= 2) source.currentTime = ui.seek.valueAsNumber; };
  const play = () => { if (source.paused) source.play().catch(error => { ui.status.textContent = error.message; }); else source.pause(); };
  ui.seek.addEventListener('input', seek);
  ui.play.addEventListener('click', play);
  ui.audio.addEventListener('click', () => {
    source.muted = !source.muted;
    ui.audio.textContent = source.muted ? 'Sin sonido' : 'Con sonido';
    ui.audio.setAttribute('aria-pressed', String(source.muted));
  });
  ui.open.addEventListener('click', chooseFile);
  ui.picker.addEventListener('change', () => { read(ui.picker.files[0]); ui.picker.value = ''; });
  ui.legacy.addEventListener('click', () => legacy(file));
  ui.close.addEventListener('click', close);
  ui.roll.addEventListener('click', () => { close(); showRoll(); });
  ui.render.addEventListener('click', render);
  ui.cancel.addEventListener('click', () => job?.abort());
  ui.help.addEventListener('click', () => { ui.keys.hidden = !ui.keys.hidden; ui.help.setAttribute('aria-expanded', String(!ui.keys.hidden)); });
  dialog.addEventListener('cancel', event => { event.preventDefault(); if (!ui.keys.hidden) ui.help.click(); else if (!job) close(); });
  dialog.addEventListener('dragover', event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); });
  dialog.addEventListener('drop', event => { event.preventDefault(); read(event.dataTransfer.files[0]); });
  dialog.addEventListener('keydown', event => {
    if (job || event.defaultPrevented) return;
    const key = event.key.toLowerCase();
    if (event.metaKey || event.ctrlKey) {
      if (key === 'o') { event.preventDefault(); chooseFile(); }
      if (key === 's' && !ui.save.hidden) { event.preventDefault(); ui.save.click(); }
      return;
    }
    if (event.target.closest('button,input,select,a') || source.readyState < 2) return;
    if (key === ' ') { event.preventDefault(); play(); }
    if (key === 'arrowleft' || key === 'arrowright') {
      event.preventDefault();
      const step = input ? input.duration / input.video.count : 1 / 30;
      source.currentTime = Math.max(0, Math.min(source.duration, source.currentTime + (key === 'arrowright' ? step : -step)));
    }
  });
  return { open, close, isOpen: () => dialog.open };
}
