// ESTUDIO (CAPAS y FUSIÓN) a la medida de su fuente.
//   1 · cada cámara pinta un cuadro 3:2 y uno 9:16 sin recortar ni estirar (vista y toma), y CÁMARA
//       queda como estaba (las de siempre toman prestada la rejilla del cuadro y la devuelven)
//   2 · CAPAS: una foto de 2400 × 1600 se ve en 3:2 al costo de antes y sale de 2400 × 1600
//   3 · CAPAS: un video vertical de 720 × 1280 sale vertical, de 720 × 1280
//   4 · FUSIÓN: la foto sale a la medida de la cámara
//   5 · CAPAS: las fuentes SONO y WMP las pinta sono.js (los modos de verdad) cuando hay gráfica
//   FLIP_URL=http://127.0.0.1:8760 node tests/estudio.cjs [carpeta]      (FLIP_ENGINE=webkit para Safari)
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { launch, openFlip, openModule, probe, saveDataUrl, ENGINE } = require('./lib/harness.cjs');

const out = path.resolve(process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'flip-estudio-')));
fs.mkdirSync(out, { recursive: true });
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
// Con la sesión de la Mac bloqueada el WebKit de Playwright no acepta toques («html intercepts pointer
// events»): allí la tecla se pulsa con su evento de clic, que es lo que escuchan.
const tap = (page, selector) => ENGINE === 'webkit' ? page.locator(selector).dispatchEvent('click') : page.locator(selector).click();
async function open(browser) {
  // (lee motores por su global, sin pasar por la interfaz: los pide ya cargados)
  const opened = await openFlip(browser, { todoCargado: true, boot: ENGINE !== 'webkit' });
  if (ENGINE === 'webkit') {
    await tap(opened.page, '#btnSplashOriginal');
    await opened.page.waitForFunction(() => vid.videoWidth > 0, null, { timeout: 15000 });
  }
  return opened;
}
async function module(page, key) {
  if (ENGINE !== 'webkit') return openModule(page, key);
  await tap(page, '#shellModule');
  await tap(page, '#shellLauncher [data-module="' + key + '"]');
}

async function download(page, action, name) {
  const [file] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), action()]);
  const target = path.join(out, name + path.extname(file.suggestedFilename()));
  await file.saveAs(target);
  return target;
}
// Medidas y luminancia (rejilla chica) de una imagen en disco, medidas dentro de la página.
const look = (page, file) => page.evaluate(async ({ b64, mime }) => {
  const bm = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: mime }));
  const c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height; c.getContext('2d').drawImage(bm, 0, 0);
  return { w: bm.width, h: bm.height, luma: Array.from(FlipKit.luma(c, null, [48, 32])) };
}, { b64: fs.readFileSync(file).toString('base64'), mime: /\.png$/.test(file) ? 'image/png' : 'image/jpeg' });

(async () => {
  const browser = await launch();
  const { context, page, errors } = await open(browser);

  // 1 · Rejilla: dos marcas blancas (14 % y 86 % de cada eje) sobre gris; la diferencia entre el cuadro
  // con marcas y sin ellas dice dónde quedaron. Recortar o estirar las movería (o las sacaría).
  const grid = await page.evaluate(async () => {
    FlipKit.hold();
    const before = Array.from(FlipKit.luma(FlipKit.frame('room', 1.0, 1000), null, [64, 48]));
    const cams = ['DSI:STD', 'AUTO03:DAY', 'DLPHN:STD', 'CASKIA:STD', 'CASKIA:SEIKO', 'VFD:STD', 'VFD:CRT', 'OSCAM:STD', 'MATRIZ:FOSFORO', 'FILM:RETRATO400'];
    const mk = (w, h, marks) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const x = c.getContext('2d'); x.fillStyle = '#7a7a7a'; x.fillRect(0, 0, w, h);
      if (marks) { const s = Math.round(Math.min(w, h) * 0.08); x.fillStyle = '#fff';
        for (const [mx, my] of [[0.14, 0.14], [0.86, 0.86]]) x.fillRect(Math.round(mx * w - s / 2), Math.round(my * h - s / 2), s, s); }
      return c;
    };
    // (el cristal líquido de CASKIA sigue a la imagen con ~110 ms de respuesta y la toma no lleva reloj
    // propio: entre cuadro y cuadro de prueba se le deja más de medio segundo, como entre dos fotos)
    // (lo mismo el fósforo de VFD: su estela sigue al reloj, así que sus cuadros de prueba van espaciados)
    const slow = fam => fam === 'CASKIA' || fam === 'VFD';
    const settle = fam => slow(fam) ? new Promise(r => setTimeout(r, 560)) : null;
    const paint = async (src, w, h, fam, variant, toma) => {
      const t = document.createElement('canvas'); t.width = w; t.height = h;
      const ctx = t.getContext('2d', { willReadFrequently: true });
      _resetCamEngineState(); _estudioTrasToma();
      // (cuatro cuadros: las que tienen memoria —fósforo, cristal líquido— se asientan)
      for (let k = 0; k < 4; k++) {
        _estudioPasoCam(src, ctx, { family: fam, variant }, null, performance.now(), toma);
        if (slow(fam)) await new Promise(r => setTimeout(r, 120));
      }
      return ctx.getImageData(0, 0, w, h).data;
    };
    const centroid = (d0, d1, w, h) => {
      const col = new Float64Array(w), row = new Float64Array(h), diff = new Float32Array(w * h);
      let peak = 0;
      for (let p = 0; p < w * h; p++) { const i = p * 4;
        diff[p] = Math.abs(d1[i] - d0[i]) + Math.abs(d1[i + 1] - d0[i + 1]) + Math.abs(d1[i + 2] - d0[i + 2]); if (diff[p] > peak) peak = diff[p]; }
      // (umbral relativo: hay cámaras de poco contraste, como el cristal líquido de CASKIA)
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = diff[y * w + x]; if (v > peak * 0.35) { col[x] += v; row[y] += v; } }
      const c = (arr, a, b) => { let s = 0, m = 0; for (let i = Math.floor(a * arr.length); i < Math.floor(b * arr.length); i++) { s += arr[i]; m += arr[i] * i; } return s ? m / s / arr.length : -1; };
      return [c(col, 0, 0.5), c(col, 0.5, 1), c(row, 0, 0.5), c(row, 0.5, 1)];
    };
    const rows = [];
    for (const key of cams) {
      const [fam, variant] = key.split(':');
      for (const [w, h] of [[600, 400], [360, 640]]) for (const toma of [null, { foto: true }]) {
        await settle(fam);
        const plain = await paint(mk(w, h, false), w, h, fam, variant, toma);
        await settle(fam);
        const pos = centroid(plain, await paint(mk(w, h, true), w, h, fam, variant, toma), w, h);
        rows.push({ cam: key, size: w + 'x' + h, path: toma ? 'toma' : 'vista', worst: Math.max(...pos.map((p, i) => Math.abs(p - (i % 2 ? 0.86 : 0.14)))) });
      }
    }
    const after = Array.from(FlipKit.luma(FlipKit.frame('room', 1.0, 1000), null, [64, 48]));
    return { rows, cam: FlipKit.correlation(Float32Array.from(before), Float32Array.from(after)),
      intact: small.width === DSI_W && small.height === DSI_H && lowBuf.length === DSI_W * DSI_H * 4 && OUT_W === DSI_W * SCALE && OUT_H === DSI_H * SCALE };
  });
  for (const r of grid.rows) assert.ok(r.worst < 0.04, `${r.cam} ${r.size} (${r.path}): marcas fuera de sitio por ${r.worst.toFixed(3)}`);
  assert.ok(grid.intact, 'CÁMARA recupera su rejilla');
  assert.ok(grid.cam > 0.995, 'CÁMARA pinta igual después de ESTUDIO: ' + grid.cam);
  step('cada cámara en 3:2 y 9:16 sin recorte ni estirón; CÁMARA intacta', { casos: grid.rows.length, peor: +Math.max(...grid.rows.map(r => r.worst)).toFixed(3), camara: +grid.cam.toFixed(4) });

  // 2 · CAPAS con una foto de 2400 × 1600 (3:2) y la cadena CAM DSi + GLITCH.
  const photo = path.join(out, 'marcas-2400x1600.jpg');
  saveDataUrl(photo, await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 2400; c.height = 1600; const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 2400, 1600); g.addColorStop(0, '#2a4d7a'); g.addColorStop(1, '#c9823a');
    x.fillStyle = g; x.fillRect(0, 0, 2400, 1600);
    x.lineWidth = 40; x.strokeStyle = '#fff'; x.beginPath(); x.arc(1200, 800, 520, 0, Math.PI * 2); x.stroke();
    x.fillStyle = '#fff'; for (const [mx, my] of [[0.06, 0.08], [0.94, 0.08], [0.06, 0.92], [0.94, 0.92]]) x.fillRect(mx * 2400 - 60, my * 1600 - 60, 120, 120);
    return c.toDataURL('image/jpeg', 0.9);
  }));
  await module(page, 'edit');
  await page.waitForTimeout(500);
  await page.evaluate(() => { editSteps = [{ engine: 'cam', on: false, family: 'DSI' }, { engine: 'glitch', on: false, params: Object.assign(_editDefaultGlitchParams(), { chroma: 12, wave: 6 }) }]; });
  await page.setInputFiles('#editFileInput', photo);
  await page.waitForFunction(() => editSource.type === 'photo' && editCanvas.width !== 1024, null, { timeout: 10000 });
  await page.waitForTimeout(400);
  const view = await page.evaluate(() => ({ w: editCanvas.width, h: editCanvas.height, cssW: parseFloat(editCanvas.style.width), cssH: parseFloat(editCanvas.style.height) }));
  assert.ok(Math.abs(view.w / view.h - 1.5) < 0.01, 'la vista previa va en 3:2: ' + JSON.stringify(view));
  assert.ok(view.w * view.h <= 640 * 480 * 1.02, 'la vista previa no cuesta más que antes: ' + JSON.stringify(view));
  assert.ok(Math.abs(view.cssW / view.cssH - 1.5) < 0.02, 'el lienzo visible conserva la proporción');
  // Sin pasos: la foto exportada es la fuente entera (ni recorte ni estirón).
  const plain = await look(page, await download(page, () => tap(page, '#deckShutter'), 'capas-sin-pasos'));
  const source = await look(page, photo);
  const same = await page.evaluate(([a, b]) => FlipKit.correlation(Float32Array.from(a), Float32Array.from(b)), [plain.luma, source.luma]);
  assert.deepEqual([plain.w, plain.h], [2400, 1600], 'sin pasos sale de 2400 × 1600');
  assert.ok(same > 0.98, 'sin pasos sale la fuente entera: ' + same);
  await page.evaluate(() => editSteps.forEach(s => { s.on = true; }));
  await page.waitForTimeout(500);
  const t0 = Date.now();
  const shot = await look(page, await download(page, () => tap(page, '#deckShutter'), 'capas-dsi-glitch'));
  const ms = Date.now() - t0;
  assert.deepEqual([shot.w, shot.h], [2400, 1600], 'CAM DSi + GLITCH sale de 2400 × 1600');
  step('CAPAS: 2400 × 1600 entra en 3:2 y sale de 2400 × 1600', { vista: view.w + 'x' + view.h, sinPasos: +same.toFixed(3), foto: shot.w + 'x' + shot.h, ms });

  // 3 · CAPAS con un video vertical.
  const vert = path.join(out, 'vertical-720x1280.mp4');
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=720x1280:rate=30', '-t', '4', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', vert]);
  await page.setInputFiles('#editFileInput', vert);
  // (el motor de Safari tarda unos segundos en abrir un MP4 importado)
  await page.waitForFunction(() => editSource.type === 'video' && editCanvas.height > editCanvas.width, null, { timeout: 40000 });
  const vview = await page.evaluate(() => [editCanvas.width, editCanvas.height]);
  await tap(page, '#deckModeSwitch');
  await page.waitForTimeout(300);
  await tap(page, '#deckShutter');
  await page.waitForFunction(() => _editRecDims && editCanvas.width === _editRecDims.w, null, { timeout: 10000 });
  await page.waitForTimeout(2200);
  const clip = await download(page, () => tap(page, '#deckShutter'), 'capas-vertical');
  const info = probe(clip), v = info.streams.find(s => s.codec_type === 'video');
  assert.deepEqual([v.width, v.height], [720, 1280], 'el video vertical sale vertical, de 720 × 1280');
  await page.waitForFunction(() => !_editRecDims && editCanvas.width < 720, null, { timeout: 10000 });
  await tap(page, '#deckModeSwitch');
  step('CAPAS: video vertical 720 × 1280 sale de 720 × 1280', { vista: vview.join('x'), video: v.width + 'x' + v.height, cuadros: +v.nb_read_frames, s: +(+info.format.duration).toFixed(2) });

  // 5 · Fuentes SONO y WMP: las pinta la gráfica de sono.js (WMP oye un tono de prueba).
  const real = await page.evaluate(async () => {
    const ac = new AudioContext(), osc = ac.createOscillator(), an = ac.createAnalyser();
    an.fftSize = 2048; osc.frequency.value = 220; osc.connect(an); osc.start();
    wmpAnalyser = an;
    const out = {};
    for (const kind of ['sono', 'wmp']) {
      document.getElementById(kind === 'sono' ? 'editSrcSono' : 'editSrcWmp').click();
      await new Promise(r => setTimeout(r, 900));
      const st = window.flipSono ? flipSono.state()[kind] : {};
      const s = FlipKit.stats(_editSrcCanvas, [0, 0, 1, 1]);
      out[kind] = { gpu: !!st.alive, frames: st.frames || st.n || 0, luma: +((s.r + s.g + s.b) / 3).toFixed(1), real: kind === 'sono' ? _editSonoReal(document.createElement('canvas').getContext('2d')) : null };
    }
    document.getElementById('editSrcCam').click();
    await new Promise(r => setTimeout(r, 300));
    out.released = window.flipSono ? !flipSono.state().sono.alive && !flipSono.state().wmp.alive : true;
    osc.stop(); ac.close(); wmpAnalyser = null;
    return out;
  });
  if (real.sono.gpu || real.wmp.gpu) {
    assert.ok(real.sono.gpu && real.wmp.gpu, 'SONO y WMP de verdad en CAPAS: ' + JSON.stringify(real));
    assert.ok(real.released, 'la gráfica de SONO/WMP se suelta al cambiar de fuente');
  }
  step('CAPAS: fuentes SONO y WMP ' + (real.sono.gpu ? 'de sono.js' : 'de respaldo (sin gráfica)'), real);

  // 4 · FUSIÓN: la foto a la medida de la cámara.
  await page.evaluate(() => switchTab('fusion'));
  await page.waitForFunction(() => fusionRunning && fusionCanvas.width !== 1024, null, { timeout: 10000 });
  const cam = await page.evaluate(() => ({ cam: [vid.videoWidth, vid.videoHeight], view: [fusionCanvas.width, fusionCanvas.height] }));
  assert.ok(Math.abs(cam.view[0] / cam.view[1] - cam.cam[0] / cam.cam[1]) < 0.01, 'FUSIÓN va a la proporción de la cámara: ' + JSON.stringify(cam));
  const fshot = await look(page, await download(page, () => tap(page, '#deckShutter'), 'fusion'));
  const k = Math.min(1, 4096 / Math.max(...cam.cam)), even = n => Math.max(2, Math.round(n / 2) * 2);
  assert.deepEqual([fshot.w, fshot.h], [even(cam.cam[0] * k), even(cam.cam[1] * k)], 'la foto de FUSIÓN sale a la medida de la cámara');
  step('FUSIÓN: foto a la medida de la cámara', { camara: cam.cam.join('x'), vista: cam.view.join('x'), foto: fshot.w + 'x' + fshot.h });

  assert.deepEqual(errors, [], 'errores de página');
  console.log('ESTUDIO ' + ENGINE + ': todo en orden · ' + out);
  await context.close(); await browser.close();
})().catch(error => { console.error(error); process.exit(1); });
