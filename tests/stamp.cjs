// El sello postal de PRENSA/PRINT (docs/stamp.js y, desde v136, docs/estampilla.js).
// v136 · LAS TRES VARIANTES SON ESTAMPILLAS del género de las etiquetas de cinta de video (CREMA, NEGRA y
// SOL; ids ENGR, INK e ISSUE): rótulo, número, valor, franjas, dentado y desgaste, con la imagen de la
// cámara impresa dentro en pocas tintas planas. El aspecto cambia a propósito: no se fija ninguna imagen
// de antes. Lo que se compara ahora, con escenas y semillas fijas:
//   · el visor en vivo pinta la estampilla por la gráfica, y el video se graba con el objeto quieto;
//   · las tres composiciones, en horizontal y en vertical: dónde cae la imagen (CREMA en recuadro a la
//     derecha o abajo, NEGRA de fondo y oscura, SOL en un disco de colores cálidos); que la imagen está
//     impresa en las tintas de la estampilla (casi todos sus puntos son una de ellas) y que se sigue
//     leyendo la escena (su luz se correlaciona con la de la escena); que las tres son distintas;
//   · quietud: con la escena en movimiento, fuera de la ventana de la imagen no cambia nada;
//   · la foto (ALTA) sale como el visor; la ruta del procesador da la misma imagen a grandes rasgos;
//     si el sistema retira la gráfica, ese cuadro va por el procesador y la gráfica vuelve;
//   · NOMBRE y FRANJAS del panel cambian lo que tocan; mesa, dientes y sombra como en v135;
//   · en una página sin WebGL, la estampilla sale por el procesador.
// EL GRABADO A BURIL de antes queda detrás de STAMP_BURIL_CLASICO (apagado); sus comprobaciones de
// siempre siguen, con flipStamp.clasico(true):
//   · que con WebGL 2 la plancha —y la sombra de la rejilla— va por la gráfica; que la gráfica da la misma
//     imagen que el procesador (tres variantes, cinco escenas, dos formatos, otra paleta, sin marco y con
//     los mandos movidos), también por la ruta mixta; la foto en ALTA y en MÁXIMA como el visor; quietud;
//     la cuña de grises; la pérdida de la gráfica; cambiar de tamaño; soltar las capas; el buril que sigue
//     la forma (apagado de fábrica); el objeto de v135; y sin WebGL 2, por el procesador e igual.
// Mide además, en esta máquina, lo que cuesta un cuadro (la estampilla y el grabado; no es un teléfono).
//   FLIP_URL=http://127.0.0.1:8760 node tests/stamp.cjs [--shots carpeta]
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { launch, openFlip, saveDataUrl, probe, ENGINE } = require('./lib/harness.cjs');
// Con la sesión de la Mac bloqueada el WebKit de Playwright no acepta toques («html intercepts pointer
// events»): allí la tecla se pulsa con su evento de clic, que es lo que escuchan.
const tap = (page, selector) => ENGINE === 'webkit' ? page.locator(selector).dispatchEvent('click') : page.locator(selector).click();

const at = process.argv.indexOf('--shots');
const shots = at >= 0 ? path.resolve(process.argv[at + 1]) : '';
if (shots) fs.mkdirSync(shots, { recursive: true });
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));

// En la página: pinta una escena por el sello, por la ruta pedida, en un lienzo propio.
const KIT = () => {
  window.StampKit = {
    set(o = {}) {
      stampPaletteMode = o.palette || 'ARCOIRIS'; stampFrameMode = o.frame || 'ON'; stampNameText = o.name || '';
      stampInkVal = o.ink ?? 58; stampPaperVal = o.paper ?? 28; stampEngraveVal = o.engrave ?? 62; stampDetailVal = o.detail ?? 54;
      stampWearVal = o.wear ?? 50; stampPostmarkMode = o.post || 'ON';
    },
    render(via, c) {
      FlipKit.hold();
      StampKit.set(c);
      flipStamp.clasico(!!StampKit.clasico);
      flipStamp.ruta(via);
      flipEstampilla.ruta(via === 'cpu' ? 'cpu' : 'gpu');
      flipStamp.buril(!!c.buril);
      const out = document.createElement('canvas'); out.width = c.w; out.height = c.h;
      const ctx = out.getContext('2d');
      for (let i = 0; i < (c.frames || 1); i++) {
        const src = c.field != null ? StampKit.field(c.field) : c.scene === 'esfera' ? StampKit.sphere() : FlipKit.paint(c.scene, c.still ? 0 : i / 24, null);
        _renderCamEngineFrame(src, src.width, src.height, ctx, false, { path: 'capture', family: 'PRENSA', variant: c.v, now: 1e6 + i * 41, outW: c.w, outH: c.h });
      }
      const st = StampKit.clasico ? flipStamp.state() : flipEstampilla.state();
      flipStamp.ruta('gpu');
      flipEstampilla.ruta('gpu');
      flipStamp.buril();
      StampKit.set();
      return { canvas: out, via: st.via, buril: st.buril };
    },
    // Una esfera sombreada, con la luz arriba a la izquierda.
    sphere() {
      const c = StampKit._sphere || (StampKit._sphere = document.createElement('canvas'));
      c.width = 640; c.height = 480;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.fillStyle = '#8a8478'; g.fillRect(0, 0, 640, 480);
      const grad = g.createRadialGradient(250, 160, 8, 320, 240, 175);
      grad.addColorStop(0, '#f4f1ea'); grad.addColorStop(0.55, '#9a958c'); grad.addColorStop(1, '#1d1c1a');
      g.fillStyle = grad; g.beginPath(); g.arc(320, 240, 175, 0, 7); g.fill();
      return c;
    },
    // Orientación por casillas (tensor de estructura): ángulo del gradiente dominante, su fuerza y su coherencia.
    orient(canvas, cell) {
      const w = canvas.width, h = canvas.height, d = canvas.getContext('2d').getImageData(0, 0, w, h).data;
      const L = new Float32Array(w * h);
      for (let i = 0, p = 0; p < L.length; i += 4, p++) L[p] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const cols = Math.floor(w / cell), rows = Math.floor(h / cell), out = [];
      for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) {
        let a = 0, b = 0, c2 = 0;
        for (let y = cy * cell + 1; y < (cy + 1) * cell - 1; y++) for (let x = cx * cell + 1; x < (cx + 1) * cell - 1; x++) {
          const gx = L[y * w + x + 1] - L[y * w + x - 1], gy = L[(y + 1) * w + x] - L[(y - 1) * w + x];
          a += gx * gx; b += gx * gy; c2 += gy * gy;
        }
        const tr = a + c2, root = Math.sqrt((a - c2) ** 2 + 4 * b * b);
        out.push({ angle: 0.5 * Math.atan2(2 * b, a - c2), energy: Math.sqrt(tr / (cell * cell)), coherence: tr > 0 ? root / tr : 0 });
      }
      return out;
    },
    // Cuánto se apartan las líneas de tinta de las isofotas de la escena (media ponderada, en grados).
    follow(output, source, cell = 32) {
      const scaled = document.createElement('canvas'); scaled.width = output.width; scaled.height = output.height;
      const g = scaled.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(source, 0, 0, scaled.width, scaled.height);
      const ink = StampKit.orient(output, cell), scene = StampKit.orient(scaled, cell);
      let sum = 0, weight = 0;
      for (let i = 0; i < ink.length; i++) {
        const s0 = scene[i], k = ink[i];
        if (s0.energy < 0.6 || s0.coherence < 0.5 || k.coherence < 0.3) continue;
        let dev = k.angle - s0.angle; dev -= Math.PI * Math.round(dev / Math.PI);
        const w = s0.energy * s0.coherence;
        sum += Math.abs(dev) * w; weight += w;
      }
      return +(sum / (weight || 1) * 180 / Math.PI).toFixed(1);
    },
    field(gray) {
      const c = StampKit._field || (StampKit._field = document.createElement('canvas'));
      c.width = 640; c.height = 480;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.fillStyle = `rgb(${gray},${gray},${gray})`; g.fillRect(0, 0, 640, 480);
      return c;
    },
    data(canvas) { return canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data; },
    // Luminancia de dos imágenes del mismo tamaño: correlación, diferencia media, media absoluta,
    // proporción de píxeles idénticos y la mayor diferencia de un canal.
    diff(a, b) {
      const da = a.data ? a.data : StampKit.data(a), db = b.data ? b.data : StampKit.data(b);
      let sum = 0, abs = 0, same = 0, max = 0, sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
      const n = da.length / 4;
      for (let i = 0; i < da.length; i += 4) {
        const la = 0.299 * da[i] + 0.587 * da[i + 1] + 0.114 * da[i + 2], lb = 0.299 * db[i] + 0.587 * db[i + 1] + 0.114 * db[i + 2];
        const dd = Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2]));
        if (dd === 0) same++; if (dd > max) max = dd;
        sum += lb - la; abs += Math.abs(lb - la); sa += la; sb += lb; saa += la * la; sbb += lb * lb; sab += la * lb;
      }
      const ma = sa / n, mb = sb / n, va = saa / n - ma * ma, vb = sbb / n - mb * mb;
      return { corr: +(va * vb > 0 ? (sab / n - ma * mb) / Math.sqrt(va * vb) : 1).toFixed(6), mean: +(sum / n).toFixed(4), abs: +(abs / n).toFixed(4), same: +(same / n).toFixed(4), max };
    },
    // Luminancia media por casillas (media de verdad, no un muestreo).
    coarse(canvas, cols, rows) {
      const w = canvas.width, h = canvas.height, d = StampKit.data(canvas);
      const sum = new Float64Array(cols * rows), count = new Float64Array(cols * rows);
      for (let y = 0; y < h; y++) {
        const row = Math.min(rows - 1, Math.floor(y * rows / h)) * cols;
        for (let x = 0; x < w; x++) { const i = 4 * (y * w + x), k = row + Math.min(cols - 1, Math.floor(x * cols / w)); sum[k] += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; count[k]++; }
      }
      return Array.from(sum, (v, i) => v / count[i]);
    },
    mean(canvas, box) {
      const [x, y, w, h] = box.map((v, i) => Math.round(v * (i % 2 ? canvas.height : canvas.width)));
      const d = canvas.getContext('2d').getImageData(x, y, w, h).data;
      let s = 0; for (let i = 0; i < d.length; i += 4) s += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      return s / (d.length / 4);
    },
    small(canvas, w = 480) {
      const c = document.createElement('canvas'); c.width = w; c.height = Math.round(w * canvas.height / canvas.width);
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(canvas, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.85);
    },
  };
};

const CASES = [];
for (const v of ['ENGR', 'INK', 'ISSUE']) for (const scene of ['portrait', 'ramp', 'roomLit', 'cup', 'hand']) {
  CASES.push({ v, scene, w: 1024, h: 768 });
  CASES.push({ v, scene, w: 768, h: 1024, frames: 6 });
}
for (const v of ['ENGR', 'INK', 'ISSUE']) {
  CASES.push({ v, scene: 'roomLit', w: 1024, h: 768, frames: 4, palette: 'NOIR', frame: 'OFF' });
  CASES.push({ v, scene: 'cup', w: 1024, h: 768, frames: 4, palette: 'COBALT', ink: 90, paper: 80, engrave: 20, detail: 90 });
}
const label = c => `${c.v} ${c.scene} ${c.w}x${c.h}${c.frames > 1 ? ' ×' + c.frames : ''}${c.palette ? ' ' + c.palette : ''}${c.frame ? ' sin marco' : ''}${c.ink ? ' mandos' : ''}`;

(async () => {
  const browser = await launch();
  try {
    // (lee motores por su global, sin pasar por la interfaz: los pide ya cargados)
    const { page, errors } = await openFlip(browser, { todoCargado: true, boot: ENGINE !== 'webkit' });
    if (ENGINE === 'webkit') { await tap(page, '#btnSplashOriginal'); await page.waitForFunction(() => vid.videoWidth > 0, null, { timeout: 15000 }); }
    await page.addInitScript(KIT);
    await page.evaluate(KIT);
    // El cursor queda donde estuvo la puerta de entrada. Si cae sobre el visor, el papel enciende la lámpara
    // del cursor. Las medidas de esta prueba son con la luz de fábrica.
    await page.evaluate(() => window.flipPapel && flipPapel.luz('fija'));
    await page.evaluate(async () => { await document.fonts.ready; await new Promise(r => setTimeout(r, 200)); });

    // ── 1 · El visor en vivo, con la cámara de verdad encendida ──
    const live = await page.evaluate(async () => {
      FlipKit.select('PRENSA', 'ENGR');
      const from = flipEstampilla.state().frames;
      await new Promise(r => setTimeout(r, 1500));
      const st = flipEstampilla.state();
      return { frames: st.frames - from, via: st.via, out: st.out, display: [display.width, display.height] };
    });
    assert.ok(live.frames >= 5, 'el visor en vivo pinta el sello: ' + JSON.stringify(live));
    assert.equal(live.via, 'gpu', 'el visor en vivo, por la gráfica');
    step('el visor en vivo pinta la estampilla por la gráfica', live);

    // ── 1b · Video en vivo (v135): se graba, y el sello como objeto no hierve de un cuadro a otro ──
    // Dos cuadros del video, lejos uno del otro: la esquina de arriba a la izquierda (mesa, dentado,
    // rótulos, papel y desgaste; la ventana de la imagen va a la derecha) sale igual aunque la cámara se
    // mueva en su ventana; las esquinas son mesa.
    await tap(page, '#deckModeSwitch');
    await page.waitForFunction(() => camMode === 'video', null, { timeout: 8000 });
    await tap(page, '#deckShutter');
    await page.waitForTimeout(2600);
    const [rec] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), tap(page, '#deckShutter')]);
    const clipPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'flip-stamp-')), 'sello' + path.extname(rec.suggestedFilename()));
    await rec.saveAs(clipPath);
    await tap(page, '#deckModeSwitch');
    const info = probe(clipPath), vs = info.streams.find(x => x.codec_type === 'video');
    const grab = at => execFileSync('ffmpeg', ['-loglevel', 'error', '-ss', String(at), '-i', clipPath, '-frames:v', '1', '-vf', 'scale=256:-2', '-f', 'rawvideo', '-pix_fmt', 'gray', '-']);
    const fa = grab(0.4), fb = grab(Math.max(0.9, +info.format.duration - 0.4)), cw = 256, ch = fa.length / cw;
    let band = 0, n = 0, inside = 0, m = 0;
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
      const d = Math.abs(fa[y * cw + x] - fb[y * cw + x]);
      if (y < ch * 0.12 && x < cw * 0.33) { band += d; n++; } else if (y > ch * 0.3 && y < ch * 0.7 && x > cw * 0.45 && x < cw * 0.9) { inside += d; m++; }
    }
    const video = { size: vs.width + 'x' + vs.height, cuadros: +vs.nb_read_frames, franja: +(band / n).toFixed(2), ventana: +(inside / m).toFixed(2), esquina: fa[2 * cw + 2] };
    assert.ok(video.cuadros > 20, 'el video del sello se graba: ' + JSON.stringify(video));
    assert.ok(video.franja < 3, 'la esquina de arriba (mesa, dentado, rótulos, papel, desgaste) no hierve: ' + JSON.stringify(video));
    assert.ok(video.esquina < 40, 'las esquinas del video son mesa: ' + JSON.stringify(video));
    step('video del sello: se graba y el objeto no hierve (diferencia media de la franja de arriba entre dos cuadros)', video);

    // ── E1 · Las tres estampillas (v136), en horizontal y en vertical ──
    const est = await page.evaluate(() => {
      const luma = (d, i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const out = {}, coarse = {};
      for (const v of ['ENGR', 'INK', 'ISSUE']) for (const [w, h] of [[1024, 768], [768, 1024]]) {
        const id = v + ' ' + (w > h ? 'h' : 'v');
        StampKit.set();
        const r = StampKit.render('gpu', { v, scene: 'roomLit', w, h, frames: 8, still: true });
        const c = r.canvas, W = flipEstampilla.windowOf(v, w, h), B = W.box, R = W.R, u = Math.min(R.w, R.h) / 100;
        const { inks, cols } = flipEstampilla.inksOf(v);
        const allowed = inks.concat(cols, [[236, 224, 199], [30, 27, 25], [24, 22, 21]]);
        // dentro de la ventana (un recuadro interior, lejos del canto): ¿son tintas de la estampilla?
        const ix = Math.round(B.x + B.w * 0.18), iy = Math.round(B.y + B.h * 0.18), iw = Math.round(B.w * 0.64), ih = Math.round(B.h * 0.64);
        const d = c.getContext('2d').getImageData(ix, iy, iw, ih).data;
        let near = 0, warm = 0, darkPx = 0;
        for (let i = 0; i < d.length; i += 4) {
          let best = 1e9;
          for (const k of allowed) { const dd = Math.hypot(d[i] - k[0] * 0.93, d[i + 1] - k[1] * 0.9, d[i + 2] - k[2] * 0.85); if (dd < best) best = dd; }
          if (best < 62) near++;
          warm += d[i] - d[i + 2];
          if (luma(d, i) < 60) darkPx++;
        }
        const n = d.length / 4;
        // ¿se lee la escena? la imagen impresa sola (sin marco: sin rótulos ni franjas encima) contra la
        // escena recortada igual, en 24 × 18 casillas
        const bare = StampKit.render('gpu', { v, scene: 'roomLit', w, h, frames: 8, still: true, frame: 'OFF' }).canvas;
        const src = FlipKit.paint('roomLit', 0, null), a = w / h;
        let sw = src.width, sh = src.height; if (sw / sh > a) sw = sh * a; else sh = sw / a;
        const crop = document.createElement('canvas'); crop.width = w; crop.height = h;
        crop.getContext('2d').drawImage(src, (src.width - sw) / 2, (src.height - sh) / 2, sw, sh, 0, 0, w, h);
        const legible = FlipKit.correlation(StampKit.coarse(bare, 24, 18), StampKit.coarse(crop, 24, 18));
        coarse[id] = StampKit.coarse(c, 32, 24);
        out[id] = { via: r.via, box: [B.x / w, B.y / h, B.w / w, B.h / h].map(x => +x.toFixed(2)), tintas: +(near / n).toFixed(3), legible: +legible.toFixed(3),
          calido: +(warm / n).toFixed(1), oscuro: +(darkPx / n).toFixed(3), papel: +StampKit.mean(c, [(R.x + 2.5 * u) / w, (R.y + 2.5 * u) / h, 0.02, 0.02]).toFixed(1) };
      }
      let alike = 0;
      for (const o of ['h', 'v']) for (const [x, y] of [['ENGR', 'INK'], ['ENGR', 'ISSUE'], ['INK', 'ISSUE']]) if (FlipKit.correlation(coarse[x + ' ' + o], coarse[y + ' ' + o]) > 0.95) alike++;
      return { out, alike };
    });
    for (const [id, r] of Object.entries(est.out)) {
      assert.equal(r.via, 'gpu', id + ': por la gráfica');
      assert.ok(r.tintas > 0.85, id + ': la imagen está impresa en las tintas de la estampilla ' + JSON.stringify(r));
      assert.ok(r.legible > 0.55, id + ': y se sigue leyendo la escena ' + JSON.stringify(r));
      assert.ok(r.papel > 120, id + ': el margen es papel ' + JSON.stringify(r));
      const [bx, by, bw, bh] = r.box;
      if (id.startsWith('ENGR')) assert.ok(id.endsWith('h') ? bx > 0.3 && bw > 0.45 : by > 0.35 && bw > 0.75, id + ': CREMA, la imagen en su recuadro ' + JSON.stringify(r));
      if (id.startsWith('INK')) assert.ok(bw > 0.8 && bh > 0.8 && r.oscuro > 0.35, id + ': NEGRA, la imagen de fondo y oscura ' + JSON.stringify(r));
      if (id.startsWith('ISSUE')) assert.ok(Math.abs(bw * (id.endsWith('h') ? 4 / 3 : 3 / 4) - bh) < 0.02 && r.calido > 30, id + ': SOL, en un disco de colores cálidos ' + JSON.stringify(r));
    }
    assert.equal(est.alike, 0, 'las tres estampillas son distintas entre sí');
    step('las tres estampillas: ventana, tintas, se lee la escena, distintas (horizontal y vertical)', est.out);

    // ── E2 · Quietud, foto como el visor, procesador, pérdida de la gráfica, panel ──
    const est2 = await page.evaluate(async () => {
      const r = {};
      // con la escena en movimiento: fuera de la ventana no cambia nada
      r.quieto = {};
      for (const v of ['ENGR', 'INK', 'ISSUE']) {
        FlipKit.hold(); StampKit.set();
        const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 768;
        const cx = cv.getContext('2d'), frames = [];
        for (let i = 0; i < 6; i++) {
          const src = FlipKit.paint('roomLit', i / 4, null);
          _renderCamEngineFrame(src, src.width, src.height, cx, false, { path: 'capture', family: 'PRENSA', variant: v, now: 7e6 + i * 41, outW: 1024, outH: 768 });
          frames.push(cx.getImageData(0, 0, 1024, 768).data);
        }
        const B = flipEstampilla.windowOf(v, 1024, 768).box;
        let outside = 0, inside = 0, nIn = 0;
        for (let y = 0, i = 0; y < 768; y++) for (let x = 0; x < 1024; x++, i += 4) {
          const isIn = x >= B.x - 2 && x <= B.x + B.w + 2 && y >= B.y - 2 && y <= B.y + B.h + 2;
          const ch = frames[5][i] !== frames[0][i] || frames[5][i + 1] !== frames[0][i + 1] || frames[5][i + 2] !== frames[0][i + 2];
          if (isIn) { nIn++; if (ch) inside++; } else if (ch) outside++;
        }
        r.quieto[v] = { fuera: outside, dentro: +(inside / nIn).toFixed(3) };
      }
      // la foto (ALTA) como el visor
      r.foto = {};
      for (const v of ['ENGR', 'INK', 'ISSUE']) {
        FlipKit.hold(); StampKit.set(); FlipKit.select('PRENSA', v);
        for (let i = 0; i < 20; i++) FlipKit.frame('roomLit', 0, 3e6 + i * 41);
        const visor = StampKit.coarse(display, 64, 48);
        const shot = FlipKit.exportFrame('roomLit', 0, 3e6 + 21 * 41, null, 'high');
        r.foto[v] = { size: shot.width + 'x' + shot.height, corr: +FlipKit.correlation(visor, StampKit.coarse(shot, 64, 48)).toFixed(4) };
      }
      // el procesador, contra la gráfica
      r.cpu = {};
      for (const v of ['ENGR', 'INK', 'ISSUE']) {
        const g = StampKit.render('gpu', { v, scene: 'roomLit', w: 1024, h: 768, still: true, frames: 3 }), c = StampKit.render('cpu', { v, scene: 'roomLit', w: 1024, h: 768, still: true, frames: 3 });
        r.cpu[v] = { via: c.via, corr: +FlipKit.correlation(StampKit.coarse(g.canvas, 64, 48), StampKit.coarse(c.canvas, 64, 48)).toFixed(4) };
      }
      // si el sistema retira la gráfica: ese cuadro por el procesador, y vuelve
      FlipKit.hold(); StampKit.set();
      const lc = document.createElement('canvas'); lc.width = 1024; lc.height = 768;
      const lx = lc.getContext('2d'), frame = i => { const src = FlipKit.paint('cup', 0, null); _renderCamEngineFrame(src, src.width, src.height, lx, false, { path: 'capture', family: 'PRENSA', variant: 'ENGR', now: 9e6 + i * 41, outW: 1024, outH: 768 }); return flipEstampilla.state().via; };
      frame(0);
      const lost = flipEstampilla.lose(), during = frame(1);
      await new Promise(res => setTimeout(res, 150));
      r.perdida = { lost, during, after: frame(2) };
      // el panel: NOMBRE cambia el rótulo (y nada fuera de él), FRANJAS cambia las franjas
      const base = StampKit.render('gpu', { v: 'ENGR', scene: 'roomLit', w: 1024, h: 768, still: true });
      const named = StampKit.render('gpu', { v: 'ENGR', scene: 'roomLit', w: 1024, h: 768, still: true, name: 'Zafiro' });
      const mar = StampKit.render('gpu', { v: 'ENGR', scene: 'roomLit', w: 1024, h: 768, still: true, palette: 'MAR' });
      const R = flipEstampilla.windowOf('ENGR', 1024, 768).R, u = Math.min(R.w, R.h) / 100;
      const band = [R.x / 1024, (R.y + 16 * u) / 768, 0.36, 18 * u / 768];
      const diffIn = (a, b, box) => { const [x, y, w, h] = box.map((v2, i) => Math.round(v2 * (i % 2 ? 768 : 1024))); const da = a.getContext('2d').getImageData(x, y, w, h).data, db = b.getContext('2d').getImageData(x, y, w, h).data; let n = 0; for (let i = 0; i < da.length; i += 4) if (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]) > 40) n++; return +(n / (da.length / 4)).toFixed(4); };
      r.panel = { nombre: diffIn(base.canvas, named.canvas, band), fueraDelNombre: diffIn(base.canvas, named.canvas, [0.5, 0.05, 0.45, 0.4]), franjas: diffIn(base.canvas, mar.canvas, [0.75, 0.6, 0.2, 0.3]) };
      StampKit.set();
      return r;
    });
    for (const [v, q] of Object.entries(est2.quieto)) assert.ok(q.fuera === 0 && q.dentro > 0.01, v + ': fuera de la ventana nada se mueve; dentro, la imagen ' + JSON.stringify(q));
    for (const [v, f] of Object.entries(est2.foto)) assert.ok(f.corr > 0.95, v + ': la foto sale como el visor ' + JSON.stringify(f));
    for (const [v, c] of Object.entries(est2.cpu)) assert.ok(c.via === 'cpu' && c.corr > 0.9, v + ': el procesador da la misma estampilla ' + JSON.stringify(c));
    assert.ok(est2.perdida.lost && est2.perdida.during === 'cpu' && est2.perdida.after === 'gpu', 'si se pierde la gráfica, el procesador y luego vuelve: ' + JSON.stringify(est2.perdida));
    assert.ok(est2.panel.nombre > 0.03 && est2.panel.fueraDelNombre < 0.002 && est2.panel.franjas > 0.05, 'NOMBRE y FRANJAS cambian lo suyo: ' + JSON.stringify(est2.panel));
    step('quietud, foto como el visor, procesador, pérdida de la gráfica y panel', est2);

    // ── E3 · El objeto, como en v135: mesa, un agujero por diente, sombra ──
    const obj = await page.evaluate(() => {
      const luma = (d, i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2], out = {};
      for (const v of ['ENGR', 'INK', 'ISSUE']) for (const [w, h] of [[1024, 768], [768, 1024]]) {
        const c = StampKit.render('gpu', { v, scene: 'roomLit', w, h, still: true }).canvas, d = StampKit.data(c);
        const R = _stampPaperRect(w, h, true), u = Math.min(R.w, R.h) / 100;
        const shape = FlipSello.outline(R, { u, seed: _camEngineCore.sessionSeed >>> 0, perf: true });
        let holes = 0, dark = false;
        for (let x = R.x + shape.radius * 1.5; x < R.x + R.w - shape.radius * 1.5; x++) {
          const isDark = luma(d, 4 * (Math.round(R.y + shape.radius * 0.4) * w + Math.round(x))) < 60;
          if (isDark && !dark) holes++;
          dark = isDark;
        }
        out[v + ' ' + w + 'x' + h] = { corners: +Math.max(...[[0.005, 0.005], [0.985, 0.985]].map(([fx, fy]) => StampKit.mean(c, [fx, fy, 0.01, 0.01]))).toFixed(1), holes, teeth: shape.nw };
      }
      return out;
    });
    for (const [id, r] of Object.entries(obj)) {
      assert.ok(r.corners < 26, id + ': las esquinas son mesa ' + JSON.stringify(r));
      assert.ok(Math.abs(r.holes - (r.teeth - 1)) <= 1, id + ': un agujero por diente ' + JSON.stringify(r));
    }
    step('el objeto: mesa y dentado', obj);

    // ── Desde aquí, el GRABADO CLÁSICO (STAMP_BURIL_CLASICO, apagado de fábrica): sus pruebas de siempre ──
    await page.evaluate(() => { StampKit.clasico = true; flipStamp.clasico(true); });

    // ── 2 · Con WebGL 2, la plancha y la rejilla van por la gráfica ──
    const first = await page.evaluate(() => { StampKit.render('gpu', { v: 'ENGR', scene: 'portrait', w: 1024, h: 768 }); return flipStamp.state(); });
    assert.ok(first.ready && !first.failed, 'el sello tiene gráfica: ' + JSON.stringify(first));
    assert.equal(first.via, 'gpu', 'la plancha y la sombra de la rejilla se pintan en la gráfica: ' + first.via);
    step('la plancha y la rejilla, en la gráfica', { canvas: first.canvas, baked: first.baked });

    // ── 3 · Gráfica = procesador ──
    const worst = { corr: 1, abs: 0, same: 1, max: 0 };
    for (const via of ['gpu', 'mixta']) {
      const rows = await page.evaluate(({ cases, via }) => cases.map(c => {
        const a = StampKit.render('cpu', c), b = StampKit.render(via, c);
        return { c, viaA: a.via, viaB: b.via, ...StampKit.diff(a.canvas, b.canvas) };
      }), { cases: CASES, via });
      for (const r of rows) {
        const id = label(r.c) + ' · ' + via;
        assert.equal(r.viaA, 'cpu', id + ': la referencia va por el procesador');
        assert.equal(r.viaB, via === 'gpu' ? 'gpu' : 'gpu+rejilla', id + ': la ruta pedida');
        assert.ok(r.corr >= 0.9999, id + ': correlación ' + r.corr);
        assert.ok(r.abs <= 0.05 && Math.abs(r.mean) <= 0.02, id + ': diferencia media ' + r.abs + ' / ' + r.mean);
        assert.ok(r.same >= 0.99, id + ': píxeles idénticos ' + r.same);
        worst.corr = Math.min(worst.corr, r.corr); worst.abs = Math.max(worst.abs, r.abs); worst.same = Math.min(worst.same, r.same); worst.max = Math.max(worst.max, r.max);
      }
    }
    step('la gráfica da la misma imagen que el procesador (' + CASES.length * 2 + ' casos, lo peor)', worst);

    // ── 4 · La foto en ALTA y en MÁXIMA, como el visor ──
    // Por las dos rutas: la gráfica tiene que dejar la foto tan cerca del visor como el procesador.
    const photo = await page.evaluate(() => {
      const out = {};
      for (const v of ['ENGR', 'INK', 'ISSUE']) for (const via of ['cpu', 'gpu']) {
        FlipKit.hold();
        flipStamp.ruta(via);
        FlipKit.select('PRENSA', v);
        const base = 3e6;
        for (let i = 0; i < 40; i++) FlipKit.frame('portrait', 0, base + i * 41);           // (los niveles del visor, ya asentados)
        // (luminancia media de verdad por casillas: el rayado del buril, a 256 × 192, cae cerca del paso de
        //  muestreo y un muestreo con drawImage lo convierte en muaré, distinto en cada tamaño; desde que el
        //  sello lleva mesa alrededor la ventana es más chica y el rayado más fino, y ese muaré ya tumbaba la
        //  correlación aunque la foto sea el visor ampliado. La media de verdad compara la imagen.)
        const visor = StampKit.coarse(display, 256, 192), visorMean = FlipKit.stats(display).mean;
        // ALTA como la pide la app (lado corto 1080) y MÁXIMA (lado corto 1440), por la ruta de la foto
        for (const res of ['high', 'max']) {
          let shot;
          if (res === 'high') shot = FlipKit.exportFrame('portrait', 0, base + 41 * 41, null, 'high');
          else {
            shot = document.createElement('canvas'); shot.width = 1920; shot.height = 1440;
            const src = FlipKit.paint('portrait', 0, null);
            _renderCamEngineFrame(src, src.width, src.height, shot.getContext('2d'), false, { path: 'capture', now: base + 42 * 41, resolution: 'max', outW: 1920, outH: 1440 });
          }
          const got = flipStamp.state().via;
          // a la medida del visor, punto a punto: el rayado de la foto es el del visor ampliado
          const big = document.createElement('canvas'); big.width = display.width; big.height = display.height;
          const g = big.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(shot, 0, 0, big.width, big.height);
          out[v + ' ' + res + ' ' + via] = { size: shot.width + 'x' + shot.height, via: got, corr: +FlipKit.correlation(visor, StampKit.coarse(shot, 256, 192)).toFixed(4),
            full: StampKit.diff(display, big).corr, delta: +(FlipKit.stats(shot).mean - visorMean).toFixed(2) };
        }
      }
      flipStamp.ruta('gpu');
      return out;
    });
    for (const v of ['ENGR', 'INK', 'ISSUE']) for (const res of ['high', 'max']) {
      const g = photo[v + ' ' + res + ' gpu'], c = photo[v + ' ' + res + ' cpu'], id = v + ' ' + res;
      assert.equal(g.via, 'gpu', id + ': la foto también va por la gráfica');
      assert.equal(c.via, 'cpu', id + ': la referencia, por el procesador');
      // corr: medias de verdad (la imagen); full: punto a punto a la medida del visor (el rayado, con su muaré)
      assert.ok(g.corr > 0.97 && g.full > 0.82, id + ': la foto es el visor ampliado ' + JSON.stringify(g));
      assert.ok(Math.abs(g.corr - c.corr) < 0.003 && Math.abs(g.full - c.full) < 0.003, id + ': tan cerca del visor como con el procesador ' + JSON.stringify([g, c]));
      assert.ok(Math.abs(g.delta) < 3, id + ': mismo nivel que el visor ' + g.delta);
    }
    step('la foto en ALTA y en MÁXIMA sale como el visor, igual que con el procesador', photo);

    // ── 5 · Imagen quieta: dos cuadros seguidos idénticos ──
    const still = await page.evaluate(() => ['ENGR', 'INK', 'ISSUE'].map(v => {
      const a = StampKit.render('gpu', { v, scene: 'portrait', still: true, w: 1024, h: 768, frames: 30 });
      const b = StampKit.render('gpu', { v, scene: 'portrait', still: true, w: 1024, h: 768, frames: 31 });
      return [v, StampKit.diff(a.canvas, b.canvas).same];
    }));
    for (const [v, same] of still) assert.equal(same, 1, v + ': con la imagen quieta el cuadro no cambia ' + same);
    step('con la imagen quieta, la línea no tiembla', Object.fromEntries(still));

    // ── 6 · Cuña de grises: del papel a la tinta llena, y el negro no se levanta ──
    const wedge = await page.evaluate(() => Object.fromEntries(['ENGR', 'INK', 'ISSUE'].map(v => {
      const deep = _getStampPalette().deep, deepLuma = 0.299 * deep[0] + 0.587 * deep[1] + 0.114 * deep[2];
      const steps = [255, 204, 153, 102, 51, 0].map(g => {
        const gpu = StampKit.render('gpu', { v, field: g, w: 1024, h: 768 }).canvas, cpu = StampKit.render('cpu', { v, field: g, w: 1024, h: 768 }).canvas;
        return [+StampKit.mean(gpu, [0.3, 0.3, 0.4, 0.4]).toFixed(1), +StampKit.mean(cpu, [0.3, 0.3, 0.4, 0.4]).toFixed(1)];
      });
      return [v, { gpu: steps.map(s => s[0]), cpu: steps.map(s => s[1]), deep: +deepLuma.toFixed(1) }];
    })));
    for (const [v, w] of Object.entries(wedge)) {
      // (TINTA llena de tinta las sombras hondas: ahí dos grises seguidos pueden dar ya la tinta plena; la
      //  tinta plena es la del negro, con lo que el desgaste le levanta: ya no la tinta honda pelada)
      for (let i = 1; i < w.gpu.length; i++) assert.ok(w.gpu[i] < w.gpu[i - 1] - 4 || (w.gpu[i] <= w.gpu[w.gpu.length - 1] + 1.5 && w.gpu[i] <= w.gpu[i - 1]), v + ': cada gris más oscuro lleva más tinta ' + w.gpu);
      for (let i = 0; i < w.gpu.length; i++) assert.ok(Math.abs(w.gpu[i] - w.cpu[i]) < 0.3, v + ': mismo tono que el procesador ' + w.gpu + ' / ' + w.cpu);
      assert.ok(w.gpu[0] > 200, v + ': el blanco es papel ' + w.gpu[0]);
      assert.ok(w.gpu[5] < w.deep + 32, v + ': el negro no se levanta (' + w.gpu[5] + ', tinta honda ' + w.deep + ')');
    }
    step('cuña: del papel a la tinta, el negro en su sitio', wedge);

    // ── 7 · El sistema retira la gráfica ──
    const loss = await page.evaluate(async () => {
      const c = { v: 'ISSUE', scene: 'cup', still: true, w: 1024, h: 768 };
      FlipKit.hold(); StampKit.set(c);
      const out = document.createElement('canvas'); out.width = c.w; out.height = c.h;
      const ctx = out.getContext('2d');
      const frame = i => { const src = FlipKit.paint('cup', 0, null); _renderCamEngineFrame(src, src.width, src.height, ctx, false, { path: 'capture', family: 'PRENSA', variant: c.v, now: 2e6 + i * 41, outW: c.w, outH: c.h }); return { data: StampKit.data(out), via: flipStamp.state().via }; };
      for (let i = 0; i < 20; i++) frame(i);
      const before = frame(20), lostBefore = flipStamp.state().lost;
      const lost = flipStamp.lose();
      const during = frame(21);
      await new Promise(r => setTimeout(r, 120));
      const after = frame(22);
      const st = flipStamp.state();
      StampKit.set();
      return { lost, lostBefore, before: before.via, during: during.via, after: after.via, count: st.lost, ready: st.ready, same: StampKit.diff(before, during), back: StampKit.diff(before, after) };
    });
    assert.ok(loss.lost, 'se pudo retirar la gráfica (WEBGL_lose_context)');
    assert.equal(loss.before, 'gpu');
    assert.equal(loss.during, 'cpu', 'sin gráfica, el cuadro va por el procesador');
    assert.equal(loss.after, 'gpu', 'la gráfica vuelve al cuadro siguiente');
    assert.equal(loss.count, loss.lostBefore + 1, 'la pérdida se cuenta una vez');
    assert.ok(loss.same.corr > 0.999 && loss.back.corr > 0.999, 'el cuadro sale igual sin gráfica y al volver: ' + JSON.stringify([loss.same, loss.back]));
    step('si el sistema retira la gráfica, el cuadro sale igual y la gráfica vuelve', { durante: loss.same, despues: loss.back });

    // ── 8 · Cambiar de tamaño (visor, foto ALTA, foto MÁXIMA, grabación) no rehace la gráfica ──
    const sizes = await page.evaluate(() => {
      const before = flipStamp.state();
      for (const [w, h] of [[1024, 768], [1440, 1080], [1920, 1440], [1024, 768], [768, 1024], [1440, 1080]]) StampKit.render('gpu', { v: 'ISSUE', scene: 'cup', w, h });
      const after = flipStamp.state();
      return { before: [before.inits, before.lost], after: [after.inits, after.lost], ready: after.ready };
    });
    assert.ok(sizes.ready && sizes.after[0] === sizes.before[0] && sizes.after[1] === sizes.before[1], 'la gráfica no se suelta ni se rehace al cambiar de tamaño: ' + JSON.stringify(sizes));
    step('cambiar de tamaño no rehace la gráfica', sizes);

    // ── 9 · Soltar las capas de la cámara suelta la gráfica; al pintar, vuelve ──
    const park = await page.evaluate(() => {
      StampKit.render('gpu', { v: 'ENGR', scene: 'portrait', w: 1024, h: 768 });
      const before = flipStamp.state().ready;
      _parkCamLayers(_camLayerSets.stamp);
      const parked = flipStamp.state();
      _camLayerSets.stamp.parked = false;
      const again = StampKit.render('gpu', { v: 'ENGR', scene: 'portrait', w: 1024, h: 768 });
      return { before, parked: parked.ready, canvas: parked.canvas, again: again.via, ready: flipStamp.state().ready };
    });
    assert.ok(park.before && !park.parked && park.canvas === null, 'al soltar las capas de STAMP se suelta su gráfica: ' + JSON.stringify(park));
    assert.ok(park.ready && park.again === 'gpu', 'y vuelve al pintar');
    step('la cámara sin usar suelta la gráfica y la recupera', park);

    // ── 9b · El sello como objeto (v135): mesa, dentado, sombra, desgaste, matasellos, quietud ──
    const object = await page.evaluate(() => {
      const luma = (d, i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const out = {};
      for (const v of ['ENGR', 'INK', 'ISSUE']) for (const [w, h] of [[1024, 768], [768, 1024]]) {
        const id = v + ' ' + w + 'x' + h, r = {};
        const c = StampKit.render('gpu', { v, scene: 'portrait', w, h }).canvas, d = StampKit.data(c);
        const at = (x, y) => luma(d, 4 * (Math.round(y) * w + Math.round(x)));
        // mesa: las cuatro esquinas, oscuras
        r.corners = Math.max(...[[0.005, 0.005], [0.985, 0.005], [0.005, 0.985], [0.985, 0.985]].map(([fx, fy]) => StampKit.mean(c, [fx, fy, 0.01, 0.01])));
        // dentado: una fila justo dentro del canto de arriba cruza un agujero por cada diente
        const R = _stampPaperRect(w, h, true), u = Math.min(R.w, R.h) / 100;
        const shape = FlipSello.outline(R, { u, seed: _camEngineCore.sessionSeed >>> 0, perf: true });
        let runs = 0, dark = false;
        for (let x = R.x + shape.radius * 1.5; x < R.x + R.w - shape.radius * 1.5; x++) {
          const isDark = at(x, R.y + shape.radius * 0.4) < 60;
          if (isDark && !dark) runs++;
          dark = isDark;
        }
        r.holes = runs; r.teeth = shape.nw;
        // sombra: la mesa junto al canto derecho y el de abajo, más oscura que lejos del sello
        const far = StampKit.mean(c, [0.002, 0.3, 0.008, 0.4]);
        const near = (StampKit.mean(c, [(R.x + R.w + 0.25 * u) / w, 0.3, 0.6 * u / w, 0.4]) + StampKit.mean(c, [0.3, (R.y + R.h + 0.35 * u) / h, 0.4, 0.6 * u / h])) / 2;
        r.shadow = +(far - near).toFixed(1);
        out[id] = r;
      }
      // desgaste: campo negro en la ventana, con desgaste 0, 50 y 100 (la tinta que salta deja ver el papel)
      const lifted = wear => {
        const c = StampKit.render('gpu', { v: 'INK', field: 0, w: 1024, h: 768, wear, post: 'OFF' }).canvas;   // (TINTA llena el negro de tinta plena)
        const d = c.getContext('2d').getImageData(Math.round(1024 * 0.3), Math.round(768 * 0.3), Math.round(1024 * 0.4), Math.round(768 * 0.4)).data;
        let n = 0; for (let i = 0; i < d.length; i += 4) if (luma(d, i) > 120) n++;
        return n / (d.length / 4);
      };
      out.wear = [0, 50, 100].map(v => +lifted(v).toFixed(4));
      // matasellos: SÍ frente a NO solo cambia su esquina
      out.post = {};
      for (const v of ['ENGR', 'ISSUE']) {
        const on = StampKit.render('gpu', { v, scene: 'portrait', still: true, w: 1024, h: 768, post: 'ON' }).canvas;
        const off = StampKit.render('gpu', { v, scene: 'portrait', still: true, w: 1024, h: 768, post: 'OFF' }).canvas;
        const a = StampKit.data(on), b = StampKit.data(off);
        let changed = 0, outside = 0;
        for (let y = 0, i = 0; y < 768; y++) for (let x = 0; x < 1024; x++, i += 4) {
          if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) < 24) continue;
          changed++;
          const corner = v === 'ISSUE' ? x > 1024 * 0.45 && y < 768 * 0.55 : x > 1024 * 0.6 && y > 768 * 0.5;
          if (!corner) outside++;
        }
        out.post[v] = { changed: +(changed / (1024 * 768)).toFixed(4), outside };
      }
      // quietud: con la escena en movimiento, el marco y su textura (la franja de arriba) no cambian
      FlipKit.hold(); StampKit.set({ v: 'INK' });
      const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 768;
      const cx = cv.getContext('2d'), bands = [];
      for (let i = 0; i < 8; i++) {
        const src = FlipKit.paint('handWave', i / 12, null);
        _renderCamEngineFrame(src, src.width, src.height, cx, false, { path: 'capture', family: 'PRENSA', variant: 'INK', now: 7e6 + i * 41, outW: 1024, outH: 768 });
        bands.push(cx.getImageData(0, 0, 1024, Math.round(768 * 0.12)).data);
      }
      let moved = 0;
      for (let k = 1; k < bands.length; k++) for (let i = 0; i < bands[k].length; i++) if (bands[k][i] !== bands[0][i]) moved++;
      out.still = moved;
      // sin marco: ni mesa ni dentado (la imagen llega al canto)
      const bare = StampKit.render('gpu', { v: 'ENGR', field: 255, w: 1024, h: 768, frame: 'OFF' }).canvas;
      out.bare = +StampKit.mean(bare, [0, 0, 0.01, 0.01]).toFixed(1);
      StampKit.set();
      return out;
    });
    for (const [id, r] of Object.entries(object)) {
      if (!/x/.test(id)) continue;
      assert.ok(r.corners < 26, id + ': las esquinas son mesa oscura ' + r.corners);
      assert.ok(Math.abs(r.holes - (r.teeth - 1)) <= 1, id + ': un agujero por diente a lo largo del canto ' + JSON.stringify(r));
      assert.ok(r.shadow > 2, id + ': la sombra del sello junto a su canto ' + r.shadow);
    }
    assert.ok(object.wear[0] < 0.01 && object.wear[2] > object.wear[0] + 0.02 && object.wear[1] > object.wear[0], 'el desgaste levanta la tinta: ' + object.wear);
    for (const [v, p] of Object.entries(object.post)) {
      assert.ok(p.changed > 0.001, v + ': el matasellos se ve ' + JSON.stringify(p));
      assert.ok(p.outside < 40, v + ': y solo en su esquina ' + JSON.stringify(p));
    }
    assert.equal(object.still, 0, 'con la escena en movimiento, el marco y su textura no se mueven');
    assert.ok(object.bare > 150, 'sin marco no hay mesa: ' + object.bare);
    step('el sello como objeto: mesa, un agujero por diente, sombra, desgaste, matasellos en su esquina, quieto', object);

    // ── 10 · Costo por cuadro en esta máquina (fuente en un lienzo del procesador, como la del sensor rápido) ──
    const cost = await page.evaluate(async () => {
      const med = a => { a.sort((x, y) => x - y); return +a[a.length >> 1].toFixed(2); };
      const srcs = [0, 1, 2, 3].map(i => { const s = FlipKit.paint('portrait', i / 24, null); const c = document.createElement('canvas'); c.width = s.width; c.height = s.height; c.getContext('2d', { willReadFrequently: true }).drawImage(s, 0, 0); return c; });
      const out = {};
      for (const [name, w, h] of [['visor', 1024, 768], ['ALTA 3:4', 1080, 1440]]) for (const via of ['cpu', 'gpu']) {
        FlipKit.hold(); flipStamp.ruta(via);
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const ctx = c.getContext('2d');
        const frame = i => _renderCamEngineFrame(srcs[i & 3], 640, 480, ctx, false, { path: 'capture', family: 'PRENSA', variant: 'ENGR', now: 4e6 + i * 41, outW: w, outH: h });
        for (let i = 0; i < 6; i++) frame(i);
        await new Promise(r => setTimeout(r, 20));
        const ms = [];
        for (let i = 6; i < 30; i++) { const t0 = performance.now(); frame(i); ms.push(performance.now() - t0); }
        out[name + ' ' + via] = med(ms);
      }
      flipStamp.ruta('gpu');
      // (el sello como objeto: armarlo, una vez por tamaño y ajustes; componerlo, en cada cuadro; con una
      //  lectura de un punto para que el dibujo de verdad se haga dentro de la medida)
      const c = document.createElement('canvas'); c.width = 1024; c.height = 768;
      const ctx = c.getContext('2d');
      _stampReleaseFrames();
      let t0 = performance.now();
      const obj = _stampObject('ENGR', 'POSTAL', STAMP_PALETTES.POSTAL, 1024, 768, 1234, true);
      obj.over.getContext('2d').getImageData(0, 0, 1, 1); obj.patina.getContext('2d').getImageData(0, 0, 1, 1);
      out['objeto: armar (visor, una vez)'] = +(performance.now() - t0).toFixed(1);
      const ms = [];
      for (let i = 0; i < 24; i++) { t0 = performance.now(); FlipSello.compose(ctx, obj, 1024, 768); ctx.getImageData(0, 0, 1, 1); ms.push(performance.now() - t0); }
      out['objeto: componer (visor, cada cuadro)'] = med(ms);
      _stampReleaseFrames();
      // la estampilla (v136) contra el grabado, por la gráfica: lo que tarda el hilo de la página y, con una
      // lectura de un punto al final (que obliga a terminar el dibujo), el cuadro entero
      for (const clasico of [true, false]) {
        flipStamp.clasico(clasico);
        for (const [name, w, h] of [['visor', 1024, 768], ['ALTA 3:4', 1080, 1440]]) {
          FlipKit.hold();
          const c2 = document.createElement('canvas'); c2.width = w; c2.height = h;
          const ctx2 = c2.getContext('2d');
          const frame = i => _renderCamEngineFrame(srcs[i & 3], 640, 480, ctx2, false, { path: 'capture', family: 'PRENSA', variant: 'ENGR', now: 5e6 + i * 41, outW: w, outH: h });
          for (let i = 0; i < 6; i++) frame(i);
          const a = [], b = [];
          for (let i = 6; i < 30; i++) { let t1 = performance.now(); frame(i); a.push(performance.now() - t1); t1 = performance.now(); frame(i); ctx2.getImageData(0, 0, 1, 1); b.push(performance.now() - t1); }
          out[(clasico ? 'grabado ' : 'estampilla ') + name + ' (hilo / con lectura)'] = [med(a), med(b)];
        }
      }
      flipStamp.clasico(true);
      return out;
    });
    assert.ok(cost['visor gpu'] < cost['visor cpu'] * 0.6, 'la gráfica descarga el hilo de la página: ' + JSON.stringify(cost));
    step('ms del hilo de la página por cuadro (esta máquina, no un teléfono)', cost);

    if (shots) {
      const pics = await page.evaluate(() => ['ENGR', 'INK', 'ISSUE'].flatMap(v => ['cpu', 'gpu'].map(via => [v + '-' + via, StampKit.small(StampKit.render(via, { v, scene: 'portrait', w: 1024, h: 768 }).canvas)])));
      for (const [name, url] of pics) saveDataUrl(path.join(shots, 'stamp-' + name + '.jpg'), url);
      step('capturas en ' + shots);
    }

    // ── 11 · Fase 2: el buril que sigue la forma (apagado de fábrica) ──
    const two = await page.evaluate(() => {
      const out = { factory: STAMP_BURIL_FORMA, factoryRender: StampKit.render('gpu', { v: 'ENGR', scene: 'portrait', w: 1024, h: 768 }).buril };
      for (const v of ['ENGR', 'INK', 'ISSUE']) {
        const r = { };
        const on = StampKit.render('gpu', { v, scene: 'portrait', w: 1024, h: 768, frames: 6, buril: true });
        r.via = on.via; r.buril = on.buril;
        // tono: cuña de campos planos, fase 1 frente a fase 2
        const grays = [230, 204, 153, 102, 51, 0];
        r.wedge = grays.map(g => [1, 2].map(f => +StampKit.mean(StampKit.render('gpu', { v, field: g, w: 1024, h: 768, buril: f === 2 }).canvas, [0.3, 0.3, 0.4, 0.4]).toFixed(1)));
        // imagen quieta
        const a = StampKit.render('gpu', { v, scene: 'portrait', still: true, w: 1024, h: 768, frames: 30, buril: true });
        const b = StampKit.render('gpu', { v, scene: 'portrait', still: true, w: 1024, h: 768, frames: 31, buril: true });
        r.still = StampKit.diff(a.canvas, b.canvas).same;
        // foto como el visor
        FlipKit.hold(); flipStamp.buril(true); FlipKit.select('PRENSA', v);
        for (let i = 0; i < 40; i++) FlipKit.frame('portrait', 0, 6e6 + i * 41);
        const visor = StampKit.coarse(display, 256, 192), visorMean = FlipKit.stats(display).mean;
        const shot = FlipKit.exportFrame('portrait', 0, 6e6 + 41 * 41, null, 'high');
        r.photo = { corr: +FlipKit.correlation(visor, StampKit.coarse(shot, 256, 192)).toFixed(4), delta: +(FlipKit.stats(shot).mean - visorMean).toFixed(2), buril: flipStamp.state().buril };
        flipStamp.buril();
        // ¿sigue la forma? esfera sin marco (la ventana es el cuadro entero)
        const f1 = StampKit.render('gpu', { v, scene: 'esfera', w: 1024, h: 768, frames: 6, frame: 'OFF' }).canvas;
        const f2 = StampKit.render('gpu', { v, scene: 'esfera', w: 1024, h: 768, frames: 6, frame: 'OFF', buril: true }).canvas;
        r.follow = [StampKit.follow(f1, StampKit.sphere()), StampKit.follow(f2, StampKit.sphere())];
        out[v] = r;
      }
      out.after = StampKit.render('gpu', { v: 'ENGR', scene: 'portrait', w: 1024, h: 768 }).buril;
      return out;
    });
    assert.equal(two.factory, false, 'el buril que sigue la forma viene apagado de fábrica');
    assert.equal(two.factoryRender, false, 'y de fábrica se pinta la fase 1');
    assert.equal(two.after, false, 'y vuelve a la fase 1 al terminar');
    for (const v of ['ENGR', 'INK', 'ISSUE']) {
      const r = two[v];
      assert.ok(r.via === 'gpu' && r.buril, v + ': la fase 2 va por la gráfica ' + JSON.stringify([r.via, r.buril]));
      r.wedge.forEach(([f1, f2], i) => assert.ok(Math.abs(f2 - f1) <= (i === 0 ? 10 : 4), v + ': la fase 2 guarda el tono de la fase 1 ' + JSON.stringify(r.wedge)));
      assert.ok(r.wedge[5][1] <= r.wedge[5][0] + 1, v + ': el negro no se levanta ' + JSON.stringify(r.wedge[5]));
      assert.equal(r.still, 1, v + ': con la imagen quieta la fase 2 no cambia ' + r.still);
      assert.ok(r.photo.buril && r.photo.corr > 0.9 && Math.abs(r.photo.delta) < 3, v + ': la foto con la fase 2 es el visor ' + JSON.stringify(r.photo));
      assert.ok(r.follow[1] < r.follow[0] - 5, v + ': las líneas de la fase 2 siguen la forma (desvío frente a las isofotas, fase 1 / fase 2, en grados): ' + r.follow);
    }
    step('fase 2 (apagada de fábrica): tono, negro, quietud, foto y forma (desvío de las isofotas en grados, f1 → f2)', Object.fromEntries(['ENGR', 'INK', 'ISSUE'].map(v => [v, { forma: two[v].follow, foto: two[v].photo.corr, cuña: two[v].wedge }])));

    // ── 12 · Sin WebGL 2: el procesador, con la misma imagen ──
    const refs = await page.evaluate(cases => cases.map(c => StampKit.render('gpu', c).canvas.toDataURL('image/png')), CASES.slice(0, 4));
    assert.deepEqual(errors, [], 'sin errores en la página');
    // (lee motores por su global, sin pasar por la interfaz: los pide ya cargados)
    const bare = await openFlip(browser, { todoCargado: true, context: { serviceWorkers: 'block' }, boot: false });
    // (sin WebGL 2 ni WebGL: el grabado y la estampilla, por el procesador)
    await bare.context.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return kind === 'webgl2' || kind === 'webgl' ? null : original.call(this, kind, ...rest); };
    });
    await bare.page.reload();
    await tap(bare.page, '#btnSplashOriginal');
    await bare.page.waitForFunction(() => vid.videoWidth > 0, null, { timeout: 15000 });
    await bare.page.evaluate(KIT);
    await bare.page.evaluate(async () => { await document.fonts.ready; await new Promise(r => setTimeout(r, 200)); });
    const fallback = await bare.page.evaluate(async ({ cases, refs }) => {
      StampKit.clasico = true; flipStamp.clasico(true);
      const out = [];
      for (let i = 0; i < cases.length; i++) {
        const img = new Image(); img.src = refs[i]; await img.decode();
        const ref = document.createElement('canvas'); ref.width = cases[i].w; ref.height = cases[i].h;
        ref.getContext('2d').drawImage(img, 0, 0);
        const r = StampKit.render('gpu', cases[i]);
        out.push({ via: r.via, ...StampKit.diff(ref, r.canvas) });
      }
      return { out, st: flipStamp.state() };
    }, { cases: CASES.slice(0, 4), refs });
    assert.ok(fallback.st.failed && !fallback.st.ready, 'sin WebGL 2 la gráfica no se intenta más: ' + JSON.stringify(fallback.st));
    for (const r of fallback.out) {
      assert.equal(r.via, 'cpu', 'sin WebGL 2, por el procesador');
      assert.ok(r.corr >= 0.9999 && r.same >= 0.99, 'y con la misma imagen que la gráfica: ' + JSON.stringify(r));
    }
    assert.deepEqual(bare.errors, [], 'sin errores en la página sin WebGL 2');
    step('sin WebGL 2, el sello sale por el procesador e igual', fallback.out);
    const bareEst = await bare.page.evaluate(() => {
      StampKit.clasico = false; flipStamp.clasico(false);
      const r = StampKit.render('gpu', { v: 'INK', scene: 'roomLit', w: 1024, h: 768, still: true, frames: 3 });
      const B = flipEstampilla.windowOf('INK', 1024, 768).box;
      return { via: r.via, oscuro: +StampKit.mean(r.canvas, [B.x / 1024 + 0.1, B.y / 768 + 0.55, 0.2, 0.15]).toFixed(1) };
    });
    assert.ok(bareEst.via === 'cpu', 'sin WebGL, la estampilla sale por el procesador: ' + JSON.stringify(bareEst));
    assert.deepEqual(bare.errors, [], 'sin errores en la página sin WebGL');
    step('sin WebGL, la estampilla sale por el procesador', bareEst);
    await bare.context.close();
    console.log('PASS · stamp');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
