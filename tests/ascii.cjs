// ASCII en la gráfica (docs/ascii.js): lo que tiene que seguir siendo verdad.
//   1 · el visor de ASCII lo pinta la gráfica (WebGL 2), sin el trabajador de fillText;
//   2 · el carácter sigue la FORMA: una X fina sale con / y \ y un anillo fino gana dirección frente
//       al procesador de siempre (promedio de 9 corrimientos de la figura dentro de la celda);
//   3 · lo que se exporta es lo que se ve: cada celda pintada se reconoce contra el atlas y es el
//       carácter del texto, y el .txt de TXT es ese texto;
//   4 · foto y video salen como el visor;
//   5 · juegos, colores, marco, densidad de espacio y los modos CHARS y CODE se respetan; en CODE, o sin
//       WebGL 2, pinta el procesador de siempre;
//   6 · el teléfono (IS_ANDROID) llega a 160 columnas en vivo; costo por cuadro a 72, 120 y 160.
//   FLIP_URL=http://127.0.0.1:8760 node tests/ascii.cjs        (con FLIP_ENGINE=webkit, el otro motor)
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { launch, openFlip, openModule, ENGINE } = require('./lib/harness.cjs');
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));

// Figuras sintéticas en la muestra de ASCII (512 × 384) y el conteo de dirección de las celdas de
// borde. Se inyecta en la página.
function shapeKit() {
  const SW = 512, SH = 384;
  const CLASS = {};
  for (const c of '-_=~') CLASS[c] = 'H';
  for (const c of '|![](){}lI1i') CLASS[c] = 'V';
  CLASS['/'] = 'D';   // sube hacia la derecha
  CLASS['\\'] = 'B';  // baja hacia la derecha
  const classOf = ang => {
    let a = ang % Math.PI; if (a < 0) a += Math.PI;
    const deg = a * 180 / Math.PI;
    return deg < 22.5 || deg >= 157.5 ? 'H' : deg < 67.5 ? 'B' : deg < 112.5 ? 'V' : 'D';
  };
  const grid = cols => {
    const fw = OUT_W - 2 * acFrameVal, fh = OUT_H - 2 * acFrameVal, rows = Math.max(1, Math.round(cols * fh / fw));
    return { cols, rows, cw: SW / cols, ch: SH / rows };
  };
  // Trazo fino (un tercio de celda, como el de un carácter), con bordes suaves (4 × 4 tomas por píxel).
  function figure(kind, g, inkBright, ox, oy) {
    const px = new Uint8ClampedArray(SW * SH * 4);
    const cx = SW / 2 + ox * g.cw, cy = SH / 2 + oy * g.ch, R = SH * 0.38, L = SH * 0.40;
    const w = Math.max(1, Math.min(g.cw, g.ch) * 0.3);
    const inside = (x, y) => {
      if (kind === 'ring') return Math.abs(Math.hypot(x - cx, y - cy) - R) < w / 2;
      if (Math.abs(x - cx) > L || Math.abs(y - cy) > L) return false;
      return Math.min(Math.abs((x - cx) - (y - cy)), Math.abs((x - cx) + (y - cy))) / Math.SQRT2 < w / 2;
    };
    for (let y = 0; y < SH; y++) for (let x = 0; x < SW; x++) {
      let n = 0;
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) n += inside(x + (i + 0.5) / 4, y + (j + 0.5) / 4) ? 1 : 0;
      const v = Math.round(255 * (inkBright ? n / 16 : 1 - n / 16)), p = (y * SW + x) * 4;
      px[p] = px[p + 1] = px[p + 2] = v; px[p + 3] = 255;
    }
    return { px, cx, cy, R, L };
  }
  // Celdas de borde: su centro a menos de 0,45 celdas del trazo (en la X, lejos del cruce).
  function truth(kind, g, f) {
    const cells = [], half = Math.max(g.cw, g.ch) / 2;
    for (let r = 0; r < g.rows; r++) for (let c = 0; c < g.cols; c++) {
      const x = (c + 0.5) * g.cw, y = (r + 0.5) * g.ch, dx = x - f.cx, dy = y - f.cy;
      if (kind === 'ring') {
        if (Math.abs(Math.hypot(dx, dy) - f.R) > half * 0.9) continue;
        const deg = ((Math.atan2(dy, dx) * 180 / Math.PI) % 90 + 90) % 90;
        cells.push({ r, c, cls: classOf(Math.atan2(dy, dx) + Math.PI / 2), diag: deg > 22.5 && deg < 67.5 });
      } else {
        if (Math.abs(dx) > f.L - half || Math.abs(dy) > f.L - half || Math.hypot(dx, dy) < half * 3) continue;
        const d1 = Math.abs(dx - dy) / Math.SQRT2, d2 = Math.abs(dx + dy) / Math.SQRT2;
        if (Math.min(d1, d2) > half * 0.9) continue;
        cells.push({ r, c, cls: d1 < d2 ? 'B' : 'D', diag: true });
      }
    }
    return cells;
  }
  window.__asciiShape = (cols, kind, shifts) => {
    const g = grid(cols), inkBright = _getAsciiClassicColors(false).invertMap;
    let cells = 0, ok = 0, diag = 0, audit = 0;
    for (const [ox, oy] of shifts) {
      const f = figure(kind, g, inkBright, ox, oy);
      _renderASCIISync(f.px, SW, SH, cols, false);
      const lines = lastAsciiText.split('\n');
      for (const cell of truth(kind, g, f)) {
        const ch = (lines[cell.r] || '')[cell.c] || ' ';
        cells++;
        if (CLASS[ch] === cell.cls) ok++;
        if (cell.diag) { diag++; if ('/\\()'.includes(ch)) audit++; }
      }
    }
    return { cells, correct: +(ok / Math.max(1, cells)).toFixed(3), diag45: diag ? +(audit / diag).toFixed(3) : null };
  };
  // Lienzo → gris de 128 × 96 promediando cajas a la resolución propia de la imagen (reducir con
  // drawImage mezcla de forma distinta según la fuente y la letra fina sale con muaré distinto).
  window.__asciiThumb = src => {
    const W = src.width, H = src.height, c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(src, 0, 0);
    const d = x.getImageData(0, 0, W, H).data, sum = new Float64Array(128 * 96), n = new Float64Array(128 * 96);
    for (let y = 0; y < H; y++) for (let xx = 0; xx < W; xx++) {
      const i = (y * W + xx) * 4, k = Math.floor(y * 96 / H) * 128 + Math.floor(xx * 128 / W);
      sum[k] += d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114; n[k]++;
    }
    return Array.from(sum, (s, k) => Math.round(s / n[k]));
  };
}

const diff = (a, b) => +(a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length).toFixed(2);
// Con la sesión del Mac bloqueada el WebKit de Playwright pinta pero no acepta toques: entonces las
// teclas se pulsan desde la página (el mismo manejador, sin el puntero).
function screenLocked() {
  if (process.platform !== 'darwin') return false;
  try { return /"CGSSessionScreenIsLocked"\s*=\s*Yes/.test(execFileSync('ioreg', ['-n', 'Root', '-d1'], { encoding: 'utf8' })); } catch (_) { return false; }
}
const NO_TOUCH = ENGINE === 'webkit' && screenLocked();
async function goModule(page, key) {
  if (!NO_TOUCH) return openModule(page, key);
  await page.evaluate(k => { document.getElementById('shellModule').click(); document.querySelector('#shellLauncher [data-module="' + k + '"]').click(); }, key);
}
const SHIFTS = [0, 1 / 3, 2 / 3].flatMap(a => [0, 1 / 3, 2 / 3].map(b => [a, b]));

(async () => {
  const browser = await launch();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'flip-ascii-'));
  try {
    const { page, errors } = await openFlip(browser, { sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 30, freeze: 2 }, boot: !NO_TOUCH });
    if (NO_TOUCH) {
      console.log('  AVISO · sesión del Mac bloqueada: WebKit no acepta toques; las teclas se pulsan desde la página');
      await page.evaluate(() => document.getElementById('btnSplashOriginal').click());
      await page.waitForFunction(() => vid.videoWidth > 0, null, { timeout: 15000 });
    }
    await page.addScriptTag({ content: '(' + shapeKit.toString() + ')()' });
    await goModule(page, 'ascii');
    await page.waitForFunction(() => asciiRunning && window.flipAscii && flipAscii.last, null, { timeout: 15000 });
    await page.waitForTimeout(800);

    // ── 1 · El visor lo pinta la gráfica ──
    const live = await page.evaluate(() => ({ ready: flipAscii.ready(), last: flipAscii.last, worker: _asciiWorkerBusy, error: flipAscii.error, rows: lastAsciiText.split('\n').length, cols: lastAsciiText.split('\n')[0].length }));
    assert.ok(live.ready && live.last, 'la gráfica pinta el visor: ' + JSON.stringify(live));
    assert.equal(live.worker, false, 'sin el trabajador de fillText');
    assert.deepEqual([live.rows, live.cols], [live.last.rows, live.last.cols], 'el texto tiene la rejilla pintada');
    step('el visor de ASCII lo pinta la gráfica', { cols: live.last.cols, filas: live.last.rows, ms: live.last.ms });

    // Del aquí en adelante, cuadros fijos: el bucle en vivo se detiene y cada prueba pinta el suyo.
    await page.evaluate(() => { asciiRunning = false; window.__cam = new Uint8ClampedArray(ctxAS.getImageData(0, 0, 512, 384).data); });

    // ── 2 · Forma: X y anillo finos, antes (procesador) y después (gráfica) ──
    const shape = {};
    for (const cols of [72, 120, 160]) {
      shape[cols] = await page.evaluate(([cols, shifts]) => {
        const run = off => { flipAscii.off = off; const r = { x0: __asciiShape(cols, 'x', [[0, 0]]), x: __asciiShape(cols, 'x', shifts), ring: __asciiShape(cols, 'ring', shifts) }; flipAscii.off = false; return r; };
        return { antes: run(true), despues: run(false) };
      }, [cols, SHIFTS]);
      const { antes, despues } = shape[cols];
      console.log(`  forma @${cols}: X centrada ${antes.x0.correct} → ${despues.x0.correct} · X corrida ${antes.x.correct} → ${despues.x.correct} · anillo ${antes.ring.correct} → ${despues.ring.correct} · anillo 45° (/ \\ ( )) ${antes.ring.diag45} → ${despues.ring.diag45}`);
      assert.ok(despues.x0.correct >= 0.9, `@${cols}: la X centrada sale con / y \\ (${despues.x0.correct})`);
      assert.ok(despues.x.correct >= antes.x.correct + 0.15, `@${cols}: la X corrida gana dirección (${antes.x.correct} → ${despues.x.correct})`);
      assert.ok(despues.ring.correct >= antes.ring.correct + 0.1, `@${cols}: el anillo gana dirección (${antes.ring.correct} → ${despues.ring.correct})`);
    }
    step('el carácter sigue la forma');

    // ── 3 · Lo que se exporta es lo que se ve ──
    // Con 64 columnas la celda mide 16 × 16 px exactos: cada celda del lienzo es una casilla del atlas
    // entre papel y tinta. Se reconoce cuál y se compara con el texto.
    const ocr = await page.evaluate(() => {
      const keep = acFrameVal; acFrameVal = 0;
      _renderASCIISync(__cam, 512, 384, 64, false);
      acFrameVal = keep;
      const text = lastAsciiText.split('\n'), info = flipAscii.inspect(), a = info.atlas, cw = OUT_W / 64, rows = text.length, ch = OUT_H / rows;
      if (cw !== 16 || ch !== 16) return { skip: [cw, ch] };
      const col = _getAsciiClassicColors(false), ink = col.ink.split(',').map(Number), paper = col.paper.split(',').map(Number);
      const dv = ink.map((v, i) => v - paper[i]), dd = dv.reduce((s, v) => s + v * v, 0);
      const img = ctxAscii.getImageData(0, 0, OUT_W, OUT_H).data;
      const tiles = [...info.chars].map((chr, s) => {
        const t = new Float32Array(256), ox = (s % a.perRow) * a.stride[0] + 1, oy = Math.floor(s / a.perRow) * a.stride[1] + 1;
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) t[y * 16 + x] = a.cov[(oy + y) * a.size[0] + ox + x] / 255;
        return { chr, t };
      });
      tiles.push({ chr: ' ', t: new Float32Array(256) });
      let wrong = 0, worst = 0;
      const bad = [];
      for (let r = 0; r < rows; r++) for (let c = 0; c < 64; c++) {
        const cov = new Float32Array(256);
        for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
          const p = ((r * 16 + y) * OUT_W + c * 16 + x) * 4;
          cov[y * 16 + x] = ((img[p] - paper[0]) * dv[0] + (img[p + 1] - paper[1]) * dv[1] + (img[p + 2] - paper[2]) * dv[2]) / dd;
        }
        const ssd = t => { let s = 0; for (let i = 0; i < 256; i++) { const e = cov[i] - t[i]; s += e * e; } return s; };
        let best = Infinity;
        for (const tile of tiles) best = Math.min(best, ssd(tile.t));
        const mine = tiles.find(tile => tile.chr === text[r][c]);
        const err = mine ? ssd(mine.t) : Infinity;
        worst = Math.max(worst, err);
        if (!(err <= best + 1e-3) || err > 0.5) { wrong++; if (bad.length < 4) bad.push([r, c, text[r][c], err, best]); }
      }
      return { cells: rows * 64, wrong, worst: +worst.toFixed(4), bad };
    });
    assert.ok(!ocr.skip, 'celda de 16 px: ' + JSON.stringify(ocr));
    assert.equal(ocr.wrong, 0, 'cada celda pintada es el carácter del texto: ' + JSON.stringify(ocr));
    // TXT: el botón de siempre baja ese mismo texto.
    const shown = await page.evaluate(() => { _renderASCIISync(__cam, 512, 384, 120, false); return lastAsciiText; });
    const [txt] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.evaluate(() => document.getElementById('acTxt').click())]);
    const txtFile = path.join(tmp, 'ascii.txt');
    await txt.saveAs(txtFile);
    const exported = fs.readFileSync(txtFile, 'utf8');
    assert.equal(exported, shown, 'el .txt es el texto pintado');
    assert.equal(exported.split('\n')[0].length, 120, '120 columnas en el .txt');
    step('lo que se exporta es lo que se ve', { celdas: ocr.cells, distintas: ocr.wrong, txt: exported.length + ' caracteres' });

    // ── 4 · Foto y video salen como el visor ──
    // En el teléfono el visor se quedaba en 72 y la foto volvía a pintar a la densidad pedida; ahora el
    // visor ya va a 120 y la foto es ese mismo cuadro.
    await page.evaluate(() => { _setAsciiModeCols(120); asciiRunning = true; scheduleFrame(asciiLoop); });
    await page.waitForFunction(() => flipAscii.last && flipAscii.last.cols === 120, null, { timeout: 8000 });
    await page.waitForTimeout(500);
    await page.evaluate(() => { asciiRunning = false; });
    await page.waitForTimeout(200);
    const visor = await page.evaluate(() => __asciiThumb(asciiCvs));
    const [shot] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.evaluate(() => document.getElementById('btnAsciiCapture').click())]);
    const shotFile = path.join(tmp, 'foto' + path.extname(shot.suggestedFilename() || '.jpg'));
    await shot.saveAs(shotFile);
    const foto = await page.evaluate(async b64 => { const blob = await (await fetch('data:image/jpeg;base64,' + b64)).blob(); return __asciiThumb(await createImageBitmap(blob)); }, fs.readFileSync(shotFile).toString('base64'));
    const dFoto = diff(visor, foto);
    assert.ok(dFoto < 4, 'la foto es el visor: diferencia media ' + dFoto);
    let dVideo = null;
    const canRecord = await page.evaluate(() => typeof MediaRecorder !== 'undefined');
    if (canRecord) {
      await page.evaluate(() => { asciiRunning = true; scheduleFrame(asciiLoop); document.getElementById('btnAsciiMode').click(); });
      await page.evaluate(() => document.getElementById('btnAsciiCapture').click());
      await page.waitForTimeout(2500);
      const [clip] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.evaluate(() => document.getElementById('btnAsciiCapture').click())]);
      const clipFile = path.join(tmp, 'clip' + path.extname(clip.suggestedFilename() || '.mp4'));
      await clip.saveAs(clipFile);
      const frameFile = path.join(tmp, 'cuadro.png');
      execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-ss', '1.2', '-i', clipFile, '-frames:v', '1', frameFile]);
      await page.evaluate(() => { asciiRunning = false; });
      await page.waitForTimeout(200);
      const visor2 = await page.evaluate(() => __asciiThumb(asciiCvs));
      const cuadro = await page.evaluate(async b64 => { const blob = await (await fetch('data:image/png;base64,' + b64)).blob(); return __asciiThumb(await createImageBitmap(blob)); }, fs.readFileSync(frameFile).toString('base64'));
      dVideo = diff(visor2, cuadro);
      assert.ok(dVideo < 8, 'el video es el visor: diferencia media ' + dVideo);
      await page.evaluate(() => document.getElementById('btnAsciiMode').click());
    } else {
      console.log('  AVISO · este motor no graba (sin MediaRecorder): el video no se comprueba aquí');
    }
    step('foto y video salen como el visor', { foto: dFoto, video: dVideo });

    // ── 5 · Juegos, colores, marco, densidad de espacio, modos CHARS y CODE, y respaldo ──
    const sets = await page.evaluate(() => {
      const out = {}, keep = acGradientVal;
      for (const key of Object.keys(ASCII_GRADIENTS)) {
        acGradientVal = key;
        _renderASCIISync(__cam, 512, 384, 72, false);
        const allowed = new Set([...ASCII_GRADIENTS[key], ' ', ...(ASCII_GRADIENTS[key].includes('/') ? ['\\'] : [])]);
        const used = new Set(lastAsciiText.replace(/\n/g, ''));
        out[key] = { used: used.size, foreign: [...used].filter(c => !allowed.has(c)).join('') };
      }
      acGradientVal = keep;
      return out;
    });
    for (const [key, s] of Object.entries(sets)) assert.equal(s.foreign, '', key + ': solo caracteres de su juego');
    // misma luz que el procesador en zonas lisas: luz media del lienzo, gráfica frente a procesador
    const light = await page.evaluate(() => {
      const mean = () => { const t = __asciiThumb(asciiCvs); return t.reduce((s, v) => s + v, 0) / t.length; };
      const out = {};
      for (const key of Object.keys(ASCII_GRADIENTS)) {
        acGradientVal = key;
        flipAscii.off = true; _renderASCIISync(__cam, 512, 384, 72, false); const a = mean();
        flipAscii.off = false; _renderASCIISync(__cam, 512, 384, 72, false); const b = mean();
        out[key] = [+a.toFixed(1), +b.toFixed(1)];
      }
      acGradientVal = 'normal';
      return out;
    });
    for (const [key, [a, b]] of Object.entries(light)) assert.ok(Math.abs(a - b) < 12, key + ': la luz media se conserva (' + a + ' → ' + b + ')');
    const look = await page.evaluate(() => {
      const keep = [asciiInkKey, asciiPaperKey, acFrameVal, acSpaceVal];
      asciiInkKey = 'orange'; asciiPaperKey = 'navy'; acFrameVal = 20;
      _renderASCIISync(__cam, 512, 384, 72, false);
      const px = (x, y) => [...ctxAscii.getImageData(x, y, 1, 1).data].slice(0, 3);
      const corner = px(5, 5), img = ctxAscii.getImageData(20, 20, OUT_W - 40, OUT_H - 40).data;
      let orange = 0;
      for (let i = 0; i < img.length; i += 4) if (img[i] > 200 && img[i + 1] > 80 && img[i + 1] < 130 && img[i + 2] < 80) orange++;
      // densidad de espacio: los primeros puestos del gradiente no se pintan y en el texto son espacio
      acFrameVal = 0; acSpaceVal = 1;
      _renderASCIISync(__cam, 512, 384, 72, false); const blank1 = (lastAsciiText.match(/ /g) || []).length;
      acSpaceVal = 30;
      _renderASCIISync(__cam, 512, 384, 72, false); const blank30 = (lastAsciiText.match(/ /g) || []).length;
      const leaked = [...new Set(lastAsciiText.replace(/[\n ]/g, ''))].filter(c => ASCII_GRADIENTS.normal.indexOf(c === '\\' ? '/' : c) < 30).join('');
      [asciiInkKey, asciiPaperKey, acFrameVal, acSpaceVal] = keep;
      return { corner, orange, blank1, blank30, leaked };
    });
    assert.deepEqual(look.corner, [13, 27, 42], 'el marco es del color del papel (navy): ' + look.corner);
    assert.ok(look.orange > 500, 'la tinta naranja pinta: ' + look.orange);
    assert.ok(look.blank30 > look.blank1 && look.leaked === '', 'densidad de espacio: ' + JSON.stringify(look));
    const py = await page.evaluate(() => {
      const before = flipAscii.last;
      pySubMode = 'chars'; pyPalIdx = 0;
      _renderASCIISync(__cam, 512, 384, 72, false);
      const chars = flipAscii.last !== before, bg = [...ctxAscii.getImageData(1, 1, 1, 1).data].slice(0, 3);
      const palette = new Set(PY_PALETTES[0].chars.map(c => c.join(',')));
      const img = ctxAscii.getImageData(0, 0, OUT_W, OUT_H).data, seen = new Set();
      for (let i = 0; i < img.length; i += 4) { const k = img[i] + ',' + img[i + 1] + ',' + img[i + 2]; if (palette.has(k)) seen.add(k); }
      const mark = flipAscii.last;
      pySubMode = 'code';
      _renderASCIISync(__cam, 512, 384, 72, false);
      const code = { gl: flipAscii.last !== mark, ready: flipAscii.ready(), text: lastAsciiText.length };
      pySubMode = 'off';
      flipAscii.off = true;
      const mark2 = flipAscii.last;
      _renderASCIISync(__cam, 512, 384, 72, false);
      const fallback = { gl: flipAscii.last !== mark2, rows: lastAsciiText.split('\n').length };
      flipAscii.off = false;
      return { chars, bg, palette: seen.size, code, fallback };
    });
    assert.ok(py.chars && py.palette >= 3, 'el modo CHARS pinta en la gráfica con los colores de su paleta: ' + JSON.stringify(py));
    assert.deepEqual(py.bg, [5, 5, 16], 'CHARS: fondo de su paleta');
    assert.ok(!py.code.gl && !py.code.ready && py.code.text > 0, 'CODE pinta el procesador: ' + JSON.stringify(py.code));
    assert.ok(!py.fallback.gl && py.fallback.rows === 54, 'sin la gráfica pinta el procesador: ' + JSON.stringify(py.fallback));
    // Otro formato: el lienzo de la gráfica sigue al visor y la rejilla, al formato.
    const tall = await page.evaluate(() => {
      applyCamAspect(9, 16);
      _renderASCIISync(__cam, 512, 384, 72, false);
      const t = __asciiThumb(asciiCvs), mean = t.reduce((s, v) => s + v, 0) / t.length, spread = Math.max(...t) - Math.min(...t);
      const r = { out: [OUT_W, OUT_H], last: flipAscii.last, rows: lastAsciiText.split('\n').length, spread };
      applyCamAspect(4, 3);
      return r;
    });
    assert.equal(tall.last.rows, Math.round(72 * tall.out[1] / tall.out[0]), '9:16: filas según el formato');
    assert.equal(tall.rows, tall.last.rows, '9:16: el texto tiene esas filas');
    assert.ok(tall.spread > 20, '9:16: el visor pinta (contraste ' + tall.spread + ')');
    step('juegos, colores, marco, espacio, CHARS y CODE, formato y respaldo', { juegos: Object.keys(sets).join('/'), luz: light, '9:16': tall.out.join('×') + ' · ' + tall.last.cols + '×' + tall.last.rows });

    // ── 6 · Columnas en teléfono y costo por cuadro ──
    const android = await page.evaluate(() => ({ android: IS_ANDROID, max: ASCII_DEV_MAX, slider: +document.getElementById('acChars').max }));
    if (android.android) {
      assert.equal(android.max, 160, 'el teléfono llega a 160 columnas');
      await page.evaluate(() => { _setAsciiModeCols(160); asciiRunning = true; scheduleFrame(asciiLoop); });
      await page.waitForFunction(() => flipAscii.last && flipAscii.last.cols === 160, null, { timeout: 8000 });
      await page.evaluate(() => { asciiRunning = false; _setAsciiModeCols(_getAsciiDefaultCols()); });
    }
    const cost = await page.evaluate(() => {
      const out = {};
      for (const cols of [72, 120, 160]) {
        const row = {};
        for (const off of [true, false]) {
          flipAscii.off = off;
          const t = [];
          for (let i = 0; i < 3; i++) _renderASCIISync(__cam, 512, 384, cols, false);
          for (let i = 0; i < 20; i++) { const a = performance.now(); _renderASCIISync(__cam, 512, 384, cols, false); t.push(performance.now() - a); }
          t.sort((a, b) => a - b);
          row[off ? 'procesador' : 'grafica'] = { mediana: +t[10].toFixed(1), media: +(t.reduce((s, v) => s + v, 0) / t.length).toFixed(1) };
        }
        out[cols] = row;
      }
      flipAscii.off = false;
      return out;
    });
    for (const [cols, row] of Object.entries(cost)) {
      console.log(`  costo @${cols}: procesador ${row.procesador.media} ms (mediana ${row.procesador.mediana}) · gráfica ${row.grafica.media} ms (mediana ${row.grafica.mediana})`);
      assert.ok(row.grafica.mediana < 12, `@${cols}: la gráfica cabe de sobra en el cuadro (${row.grafica.mediana} ms)`);
    }
    assert.ok(cost[160].grafica.media < cost[160].procesador.media, 'a 160 columnas la gráfica cuesta menos que el procesador');
    step('columnas en teléfono y costo por cuadro', { telefono: android.android ? android.max : 'no (otro tope)', slider: android.slider });

    // ── Suelta la gráfica al dejar de usarse ──
    await goModule(page, 'cam');
    await page.waitForFunction(() => !flipAscii.inspect().atlas, null, { timeout: 12000 });
    step('suelta su contexto a los seis segundos sin uso');

    assert.deepEqual(errors, [], 'sin errores');
    console.log('ASCII PASS · ' + ENGINE);
  } finally {
    await browser.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exit(1); });
