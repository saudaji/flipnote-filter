// VFD en la gráfica (docs/vfd.js): STD, THRML, CRT, NEÓN y POLVO, medidos en lo que se ve.
//   · pinta la gráfica (WebGL 2, luz lineal) y, si la gráfica se pierde o se apaga, el procesador;
//   · CRT: el surco entre líneas llega a negro en las sombras y se cierra en las luces; los haces se
//     separan hacia las esquinas y no en el centro; el vidrio dobla la trama; la subportadora de color
//     es la de verdad (188 ciclos por línea, fase invertida de una línea a la siguiente y de un cuadro
//     al siguiente); el resplandor nace de lo muy claro y se apaga lejos (sin velo); sin señal, negro;
//   · STD: la malla hexagonal y los filamentos están en la imagen; la paleta manda; el orden tonal sigue;
//   · THRML: imagen continua (sin las siete bandas), sin borde pintado, con ruido de patrón fijo por
//     columnas que cae tras la calibración;
//   · NEÓN y POLVO: lejos de la luz el negro es cero; el núcleo de NEÓN no se recorta a 255;
//   · la foto en alta es el visor, en las cinco variantes; y el coste por cuadro.
//   FLIP_URL=http://127.0.0.1:8760 node tests/vfd.cjs [carpeta-de-salida]
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launch, openFlip, ENGINE } = require('./lib/harness.cjs');

const out = process.argv[2] ? path.resolve(process.argv[2]) : '';
if (out) fs.mkdirSync(out, { recursive: true });
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));

// Utilidades de página: se inyectan una vez.
const KIT = () => {
  const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  window.__vfd = {
    lin,
    // Espera a que la gráfica tenga compilados los programas de la variante (mientras, pinta el procesador).
    warm(variant) {
      const src = FlipKit.paint('roomLit', 0.5, { w: 640, h: 480 }), t0 = performance.now();
      let ok = false;
      while (!ok && performance.now() - t0 < 4000) ok = flipVfd.render(src, 640, 480, ctxD, false, variant, { now: 1, sampleW: DSI_W, sampleH: DSI_H });
      return ok;
    },
    // Tubo con señal de prueba (solo pruebas: el colorizador se sustituye por un campo uniforme).
    tube(test, now = 5e6) {
      const src = FlipKit.paint('flat', 0, { value: 0, w: 64, h: 48 });
      const ok = flipVfd.render(src, 64, 48, ctxD, false, 'CRT', { now, sampleW: DSI_W, sampleH: DSI_H, outW: display.width, outH: display.height, test });
      return { ok, d: ctxD.getImageData(0, 0, display.width, display.height).data };
    },
    // Perfil vertical por canal (en lineal) promediado en columnas x0..x1.
    profile(d, x0, x1, y0, y1) {
      const W = display.width, outp = [[], [], []];
      for (let y = y0; y < y1; y++) {
        const acc = [0, 0, 0];
        for (let x = x0; x < x1; x++) { const i = (y * W + x) * 4; for (let c = 0; c < 3; c++) acc[c] += lin(d[i + c]); }
        for (let c = 0; c < 3; c++) outp[c].push(acc[c] / (x1 - x0));
      }
      return outp;
    },
  };
};

async function main() {
  const browser = await launch();
  try {
    // Las muestras usan FlipKit y el estado interno de las variantes VFD.
    const { page, errors } = await openFlip(browser, { todoCargado: true, sceneCamera: { scene: 'roomLit', w: 1280, h: 720 } });
    await page.waitForFunction(() => vid.videoWidth > 0 && window.flipVfd);
    await page.evaluate(KIT);
    await page.evaluate(() => { FlipKit.hold(); applyCamAspect(4, 3); });

    // ── 1 · Las cinco variantes pintan en la gráfica ──
    const gpu = await page.evaluate(() => {
      const rows = {};
      for (const v of ['STD', 'THRML', 'CRT', 'NEON', 'DUST']) {
        FlipKit.select('VFD', v);
        const warm = __vfd.warm(v), before = flipVfd.state().frames;
        FlipKit.frame('roomLit', 0.5, 6e6, { w: 1280, h: 720 });
        const s = flipVfd.state();
        rows[v] = { warm, pinta: s.frames > before && s.variant === v, flotante: s.half, rejilla: s.grid.join('x') };
      }
      return rows;
    });
    for (const [v, r] of Object.entries(gpu)) assert.ok(r.warm && r.pinta, v + ' pinta en la gráfica: ' + JSON.stringify(r));
    step('las cinco variantes pintan en la gráfica', Object.fromEntries(Object.entries(gpu).map(([v, r]) => [v, r.flotante ? 'lineal 16F' : 'lineal 8 bits'])));

    // ── 2 · CRT · el haz: surco negro en sombras, líneas cerradas en luces ──
    const beam = await page.evaluate(() => {
      FlipKit.select('VFD', 'CRT');
      const W = display.width, H = display.height, pitch = H / DSI_H, rows = [];
      for (const s of [0.15, 0.3, 0.5, 0.75, 1]) {
        const { d } = __vfd.tube({ level: [s, s, s] });
        const g = __vfd.profile(d, W / 2 - 40, W / 2 + 40, Math.round(H / 2 - 6 * pitch), Math.round(H / 2 + 6 * pitch))[1];
        const peak = Math.max(...g), groove = Math.min(...g);
        rows.push({ s, pico: +peak.toFixed(4), surco: +groove.toFixed(5), surcoPico: +(groove / peak).toFixed(3), anchoMedio: +(g.filter(v => v >= peak / 2).length / g.length).toFixed(2) });
      }
      return { pitch, rows };
    });
    const dark = beam.rows[0], bright = beam.rows[beam.rows.length - 1];
    assert.ok(dark.surco < 0.004, 'en sombras el surco llega a negro (lineal < 0,004): ' + JSON.stringify(dark));
    assert.ok(dark.surcoPico < 0.06, 'en sombras el surco es menos del 6 % del pico: ' + JSON.stringify(dark));
    assert.ok(bright.surcoPico > 0.85, 'en luces las líneas se cierran: ' + JSON.stringify(bright));
    assert.ok(bright.anchoMedio >= 1.6 * dark.anchoMedio, 'el haz engorda con la luz (ancho a media altura ×1,6 o más): ' + JSON.stringify([dark, bright]));
    for (let i = 1; i < beam.rows.length; i++) assert.ok(beam.rows[i].surcoPico >= beam.rows[i - 1].surcoPico, 'el surco se cierra poco a poco con la luz');
    step('CRT · el haz', beam.rows.map(r => [r.s, r.surco, r.surcoPico, r.anchoMedio]));

    // ── 3 · CRT · los haces se separan hacia las esquinas, no en el centro ──
    const conv = await page.evaluate(() => {
      const W = display.width, H = display.height, out = {};
      // una sola línea encendida (una fila de la señal): centro de masas del rojo menos el del azul
      for (const [name, fx, fy] of [['centro', 0.5, 0.5], ['arribaIzq', 0.1, 0.1], ['arribaDer', 0.9, 0.1], ['abajoIzq', 0.1, 0.9], ['abajoDer', 0.9, 0.9]]) {
        const row = Math.round(fy * DSI_H);
        const { d } = __vfd.tube({ level: [0.4, 0.4, 0.4], box: [fx - 0.04, row / DSI_H, fx + 0.04, (row + 1) / DSI_H] });
        const cx = Math.round(fx * W), cy = Math.round(fy * H);
        const p = __vfd.profile(d, cx - 10, cx + 10, cy - 14, cy + 14);
        const mass = a => { let s = 0, m = 0; a.forEach((v, i) => { s += v; m += v * i; }); return m / (s || 1); };
        out[name] = +(mass(p[0]) - mass(p[2])).toFixed(2);
      }
      return out;
    });
    assert.ok(Math.abs(conv.centro) < 0.2, 'en el centro los haces coinciden: ' + JSON.stringify(conv));
    for (const k of ['arribaIzq', 'arribaDer', 'abajoIzq', 'abajoDer']) assert.ok(Math.abs(conv[k]) >= 2, 'en las esquinas los haces se separan 2 puntos o más: ' + JSON.stringify(conv));
    assert.ok(conv.arribaIzq > 0 && conv.abajoDer < 0, 'y se separan hacia fuera (el rojo hacia el centro, el azul hacia el borde)');
    step('CRT · convergencia (rojo − azul, puntos de visor)', conv);

    // ── 4 · CRT · el vidrio curvo dobla la trama ──
    const curve = await page.evaluate(() => {
      const W = display.width, H = display.height, { d } = __vfd.tube({ level: [0.8, 0.8, 0.8] });
      const firstLit = x => { for (let y = 0; y < H / 2; y++) { const i = (y * W + x) * 4; if (d[i + 1] > 40) return y; } return -1; };
      return { centro: firstLit(W >> 1), lado: firstLit(Math.round(W * 0.06)), esquina: d[1] + d[2] + d[0] };
    });
    assert.ok(curve.lado - curve.centro >= 3, 'el borde de arriba se curva: ' + JSON.stringify(curve));
    assert.ok(curve.esquina === 0, 'la esquina queda fuera de la trama (negro del marco)');
    step('CRT · curvatura', curve);

    // ── 5 · CRT · la subportadora de verdad ──
    const sub = await page.evaluate(() => {
      const W = display.width, H = display.height, pitch = H / DSI_H;
      const line = (d, k) => { const y = Math.round((k + 0.5) * pitch - 0.5), row = []; for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; row.push(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]); } return row; };
      const dft = (row, f) => { let re = 0, im = 0; const n = row.length, m = row.reduce((a, b) => a + b, 0) / n; row.forEach((v, x) => { const a = 2 * Math.PI * f * x / n; re += (v - m) * Math.cos(a); im -= (v - m) * Math.sin(a); }); return [re, im]; };
      const frame = 1001, now = frame * 33.4 + 5;
      const a = __vfd.tube({ level: [1, 0.1, 1] }, now).d, b = __vfd.tube({ level: [1, 0.1, 1] }, now + 33.4).d;
      const k = Math.round(DSI_H / 2);   // (188 ciclos en la línea visible, que ocupa el ancho en la línea del centro)
      const mag = (d, kk, ff) => Math.hypot(...dft(line(d, kk), ff));
      const peak = mag(a, k, 188), near = Math.max(mag(a, k, 181), mag(a, k, 195));
      const ang = (d, kk) => Math.atan2(dft(line(d, kk), 188)[1], dft(line(d, kk), 188)[0]);
      const dLine = Math.cos(ang(a, k + 1) - ang(a, k)), dFrame = Math.cos(ang(b, k) - ang(a, k));
      return { pico: +peak.toFixed(0), vecinos: +near.toFixed(0), lineaSiguiente: +dLine.toFixed(2), cuadroSiguiente: +dFrame.toFixed(2) };
    });
    assert.ok(sub.pico > 5 * sub.vecinos, 'el puntillado de la subportadora está en 188 ciclos por línea: ' + JSON.stringify(sub));
    assert.ok(sub.lineaSiguiente < -0.8, 'su fase se invierte de una línea a la siguiente: ' + JSON.stringify(sub));
    assert.ok(sub.cuadroSiguiente < -0.8, 'y de un cuadro al siguiente: ' + JSON.stringify(sub));
    step('CRT · subportadora', sub);

    // ── 6 · CRT · resplandor sin velo, y sin señal negro ──
    const glow = await page.evaluate(() => {
      const W = display.width, H = display.height;
      const lum = (d, x0, x1, y0, y1) => { let s = 0, n = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * W + x) * 4; s += 0.2126 * __vfd.lin(d[i]) + 0.7152 * __vfd.lin(d[i + 1]) + 0.0722 * __vfd.lin(d[i + 2]); n++; } return s / n; };
      const at = (d, dd) => lum(d, Math.round(0.6 * W) + dd - 2, Math.round(0.6 * W) + dd + 2, Math.round(H * 0.45), Math.round(H * 0.55));
      const white = __vfd.tube({ level: [1, 1, 1], box: [0.4, 0.4, 0.6, 0.6] }).d, mid = __vfd.tube({ level: [0.5, 0.5, 0.5], box: [0.4, 0.4, 0.6, 0.6] }).d;
      const zero = __vfd.tube({ level: [0, 0, 0] }).d;
      let max = 0; for (let i = 0; i < zero.length; i += 4) max = Math.max(max, zero[i], zero[i + 1], zero[i + 2]);
      return { blanco8: +at(white, 8).toFixed(4), blanco32: +at(white, 32).toFixed(4), blanco128: +at(white, 128).toFixed(5), medio32: +at(mid, 32).toFixed(5), negroMax: max };
    });
    assert.ok(glow.blanco8 > 0.01 && glow.blanco32 > glow.blanco128, 'lo muy claro resplandece y el resplandor se apaga con la distancia: ' + JSON.stringify(glow));
    assert.ok(glow.blanco128 < 0.0005, 'lejos de la luz no hay velo: ' + JSON.stringify(glow));
    assert.ok(glow.medio32 < 0.0005, 'un gris medio no resplandece (solo lo muy claro): ' + JSON.stringify(glow));
    assert.ok(glow.negroMax <= 2, 'sin señal, negro (la rejilla no levanta el negro): ' + glow.negroMax);
    step('CRT · resplandor y negro', glow);

    // ── 7 · STD · la malla y los filamentos; la paleta manda ──
    const std = await page.evaluate(() => {
      FlipKit.select('VFD', 'STD');
      const W = display.width, H = display.height, cs = W / DSI_W;
      for (let i = 0; i < 4; i++) FlipKit.frame('flat', 0, 7e6 + i * 33, { value: 255 });
      const d = ctxD.getImageData(0, 0, W, H).data, L = (x, y) => { const i = (y * W + x) * 4; return 0.2126 * __vfd.lin(d[i]) + 0.7152 * __vfd.lin(d[i + 1]) + 0.0722 * __vfd.lin(d[i + 2]); };
      // filamentos: la fila del hilo frente a las de alrededor (en el centro, sin viñeta)
      const rowMean = y => { let s = 0; for (let x = W * 0.35 | 0; x < W * 0.65; x++) s += L(x, y); return s / (W * 0.3); };
      const fy = Math.round(48 * cs * 2), wire = Math.min(rowMean(fy), rowMean(fy - 1)), around = (rowMean(fy - 6) + rowMean(fy + 6)) / 2;
      // malla: el patrón hexagonal da un pico en la frecuencia de la celda a lo largo de una fila
      const y0 = Math.round(H / 2 + 7), row = []; for (let x = 0; x < W; x++) row.push(L(x, y0));
      const dft = f => { let re = 0, im = 0; const m = row.reduce((a, b) => a + b, 0) / W; row.forEach((v, x) => { const a = 2 * Math.PI * f * x / W; re += (v - m) * Math.cos(a); im -= (v - m) * Math.sin(a); }); return Math.hypot(re, im); };
      const cell = W / (1.4 * cs), fm = Math.round(cell);
      let meshPeak = 0; for (let f = fm - 3; f <= fm + 3; f++) meshPeak = Math.max(meshPeak, dft(f));
      const meshFloor = (dft(Math.round(cell * 0.62)) + dft(Math.round(cell * 0.81))) / 2;
      // la paleta: con la de ámbar, el color medio se va a rojo
      const keep = vfdActivePal;
      const tint = () => { for (let i = 0; i < 3; i++) FlipKit.frame('portrait', 0, 7.1e6 + i * 33); const s = FlipKit.stats(display); return [Math.round(s.r), Math.round(s.g), Math.round(s.b)]; };
      vfdActivePal = 0; const cyan = tint();
      vfdActivePal = 2; const amber = tint();
      vfdActivePal = keep;
      return { hilo: +(wire / around).toFixed(3), malla: +(meshPeak / (meshFloor || 1e-9)).toFixed(1), cian: cyan, ambar: amber };
    });
    assert.ok(std.hilo < 0.85, 'el filamento cruza la imagen (su fila queda más oscura): ' + JSON.stringify(std));
    assert.ok(std.malla > 4, 'la malla hexagonal está en la imagen: ' + JSON.stringify(std));
    assert.ok(std.cian[1] > std.cian[0] && std.ambar[0] > std.ambar[2] && std.ambar[0] > std.cian[0], 'la paleta manda: ' + JSON.stringify(std));
    step('STD · malla, filamentos y paleta', std);

    // ── 8 · THRML · continua, sin borde pintado, con su patrón fijo ──
    const th = await page.evaluate(() => {
      FlipKit.select('VFD', 'THRML');
      const W = display.width, H = display.height;
      // cuña continua de negro a blanco: cuántos colores distintos salen a lo largo de una fila y el salto mayor
      const src = FlipKit.source(640, 480), ctx = FlipKit.sctx;
      const g = ctx.createLinearGradient(0, 0, 640, 0); g.addColorStop(0, '#000'); g.addColorStop(1, '#fff');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 640, 480);
      for (let i = 0; i < 4; i++) _renderCamEngineFrame(src, 640, 480, ctxD, false, { path: 'preview', now: 8e6 + i * 33 });
      let d = ctxD.getImageData(0, 0, W, H).data;
      const y = H >> 1, seen = new Set();
      let jump = 0;
      for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; seen.add(d[i] + ',' + d[i + 1] + ',' + d[i + 2]); if (x) jump = Math.max(jump, Math.abs(d[i] - d[i - 4]) + Math.abs(d[i + 1] - d[i - 3]) + Math.abs(d[i + 2] - d[i - 2])); }
      // borde: mitad oscura, mitad clara; alrededor del borde la luz no pasa de la de la mitad clara
      ctx.fillStyle = '#303030'; ctx.fillRect(0, 0, 640, 480); ctx.fillStyle = '#b0b0b0'; ctx.fillRect(320, 0, 320, 480);
      for (let i = 0; i < 4; i++) _renderCamEngineFrame(src, 640, 480, ctxD, false, { path: 'preview', now: 9e6 + i * 33 });
      d = ctxD.getImageData(0, 0, W, H).data;
      // (la temperatura que enseña cada color: su sitio en la paleta, mediana de 40 filas)
      const temp = x => { const t = []; for (let yy = y - 20; yy < y + 20; yy++) { const i = (yy * W + x) * 4; t.push(flipVfd.thermIndex(d[i], d[i + 1], d[i + 2])); } t.sort((a, b) => a - b); return t[20]; };
      let edgeMax = 0, back = 0; const prof = [];
      for (let x = W / 2 - 40; x < W / 2 + 40; x += 2) prof.push(temp(x));
      prof.forEach((t, i) => { edgeMax = Math.max(edgeMax, t); if (i) back = Math.max(back, prof[i - 1] - t); });
      const brightSide = temp(Math.round(W * 0.7));
      // patrón fijo por columnas: escena lisa, medias de columna (en el centro) menos su media móvil
      const fpn = now => {
        ctx.fillStyle = '#7a7a7a'; ctx.fillRect(0, 0, 640, 480);
        _renderCamEngineFrame(src, 640, 480, ctxD, false, { path: 'preview', now });
        const e = ctxD.getImageData(0, 0, W, H).data, col = [];
        for (let x = 0; x < W; x++) { let s = 0; for (let yy = Math.round(H * 0.3); yy < H * 0.7; yy++) { const i = (yy * W + x) * 4; s += e[i] + e[i + 1] + e[i + 2]; } col.push(s); }
        let v = 0, n = 0; for (let x = 12; x < W - 12; x++) { let m = 0; for (let k = -12; k <= 12; k++) m += col[x + k]; m /= 25; v += (col[x] - m) ** 2; n++; }
        return Math.sqrt(v / n);
      };
      const nuc = 20000 * 600;
      fpn(nuc - 1500); const before = fpn(nuc - 100);
      fpn(nuc + 50); const after = fpn(nuc + 100);
      return { colores: seen.size, saltoMax: jump, bordeMax: +edgeMax.toFixed(3), ladoClaro: +brightSide.toFixed(3), retroceso: +back.toFixed(3), fpnAntes: +before.toFixed(1), fpnDespues: +after.toFixed(1), sensor: flipVfd.state().sensor };
    });
    assert.ok(th.colores > 60, 'la paleta es continua (más de 60 colores en una cuña; antes, 7 bandas): ' + JSON.stringify(th));
    assert.ok(th.saltoMax < 40, 'sin escalones duros a lo largo de la cuña: ' + JSON.stringify(th));
    assert.ok(th.bordeMax <= th.ladoClaro + 0.03 && th.retroceso < 0.03, 'sin borde pintado: a través del contorno la temperatura sube sin pasarse de la zona caliente: ' + JSON.stringify(th));
    assert.ok(th.fpnAntes > 0 && th.fpnDespues < 0.6 * th.fpnAntes, 'hay patrón fijo por columnas y cae tras la calibración: ' + JSON.stringify(th));
    step('THRML · continua, sin borde y con patrón fijo', th);

    // ── 9 · NEÓN y POLVO · lejos de la luz el negro es cero; NEÓN no se recorta ──
    const black = await page.evaluate(() => {
      const W = display.width, H = display.height, src = FlipKit.source(640, 480), ctx = FlipKit.sctx, out = {};
      for (const v of ['NEON', 'DUST']) {
        FlipKit.select('VFD', v);
        // una ventana clara en una esquina y el resto negro
        for (let i = 0; i < 4; i++) {
          ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 640, 480); ctx.fillStyle = '#fff'; ctx.fillRect(40, 40, 120, 90);
          ctx.fillStyle = '#c8c8c8'; ctx.fillRect(60, 60, 80, 50);
          _renderCamEngineFrame(src, 640, 480, ctxD, false, { path: 'preview', now: 9.5e6 + i * 33 });
        }
        const d = ctxD.getImageData(0, 0, W, H).data;
        let far = 0, farN = 0, clip = 0, lit = 0;
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          const i = (y * W + x) * 4, s = d[i] + d[i + 1] + d[i + 2];
          if (x > W * 0.55 && y > H * 0.5) { farN++; if (s > 0) far++; }
          if (s > 60) { lit++; if (d[i] === 255 || d[i + 1] === 255 || d[i + 2] === 255) clip++; }
        }
        out[v] = { lejosNoCero: far, lejos: farN, recortados: +(clip / (lit || 1)).toFixed(3) };
      }
      return out;
    });
    assert.equal(black.NEON.lejosNoCero, 0, 'NEÓN: lejos de la luz, negro exacto: ' + JSON.stringify(black.NEON));
    assert.equal(black.DUST.lejosNoCero, 0, 'POLVO: lejos de la luz, negro exacto: ' + JSON.stringify(black.DUST));
    assert.ok(black.NEON.recortados < 0.02, 'NEÓN: el núcleo se aclara sin recortarse a 255: ' + JSON.stringify(black.NEON));
    step('NEÓN y POLVO · el negro es cero', black);

    // ── 10 · La foto en alta es el visor, en las cinco variantes; coste por cuadro ──
    const shots = await page.evaluate(() => {
      const rows = {};
      for (const v of ['STD', 'THRML', 'CRT', 'NEON', 'DUST']) {
        FlipKit.select('VFD', v);
        const base = 1.1e7 + Object.keys(rows).length * 1e5, src = FlipKit.paint('portrait', 0.5);
        const ms = [];
        for (let i = 0; i < 40; i++) {
          const t0 = performance.now();
          _renderCamEngineFrame(src, src.width, src.height, ctxD, false, { path: 'preview', now: base + i * 1000 / 30 });
          if (i >= 10) ms.push(performance.now() - t0);
        }
        ms.sort((a, b) => a - b);
        const visor = FlipKit.luma(display, null, [DSI_W, DSI_H]);
        const shot = FlipKit.exportFrame('portrait', 0.5, base + 39 * 1000 / 30, null, 'high');
        rows[v] = { foto: shot.width + 'x' + shot.height, visor: +FlipKit.correlation(visor, FlipKit.luma(shot, null, [DSI_W, DSI_H])).toFixed(3), ms: +ms[ms.length >> 1].toFixed(2), msP95: +ms[Math.floor(ms.length * 0.95)].toFixed(2), gpu: flipVfd.state().variant === v };
      }
      return rows;
    });
    for (const [v, r] of Object.entries(shots)) {
      assert.ok(r.gpu, v + ': la foto la pinta la gráfica');
      assert.ok(r.visor > 0.9, v + ': la foto en alta es el visor: ' + JSON.stringify(r));
    }
    step('foto en alta = visor; coste por cuadro (ms, esta máquina)', shots);

    // ── 11 · Respaldo: la gráfica se pierde y pinta el procesador; vuelve sola; apagada, el procesador ──
    const fall = await page.evaluate(async () => {
      FlipKit.select('VFD', 'CRT');
      const frame = now => { FlipKit.frame('roomLit', 0.5, now, { w: 1280, h: 720 }); return FlipKit.stats(display).mean; };
      frame(1.2e7);
      const lose = flipVfd.lose();
      await new Promise(ok => setTimeout(ok, 50));
      const f0 = flipVfd.state().frames, meanLost = frame(1.2e7 + 100), whileLost = flipVfd.state();
      await new Promise(ok => setTimeout(ok, 1200));
      __vfd.warm('CRT');
      const back = flipVfd.state();
      flipVfd.off = true;
      const f1 = back.frames, meanOff = frame(1.2e7 + 200), offFrames = flipVfd.state().frames;
      flipVfd.off = false;
      return { lose, meanLost: +meanLost.toFixed(1), lostFrames: whileLost.frames - f0, perdidas: whileLost.lost, vuelve: back.ready && back.frames > 0, meanOff: +meanOff.toFixed(1), offFrames: offFrames - f1 };
    });
    assert.ok(fall.lose && fall.perdidas >= 1, 'la gráfica se pierde: ' + JSON.stringify(fall));
    assert.ok(fall.lostFrames === 0 && fall.meanLost > 5, 'mientras falta, pinta el procesador: ' + JSON.stringify(fall));
    assert.ok(fall.vuelve, 'y la gráfica vuelve sola: ' + JSON.stringify(fall));
    assert.ok(fall.offFrames === 0 && fall.meanOff > 5, 'apagada, pinta el procesador: ' + JSON.stringify(fall));
    step('respaldo del procesador', fall);

    if (out) {
      // Hoja chica: visor de cada variante (la gráfica) junto a lo que pinta el procesador.
      const pics = await page.evaluate(() => {
        const res = {};
        for (const v of ['STD', 'THRML', 'CRT', 'NEON', 'DUST']) {
          FlipKit.select('VFD', v);
          for (const off of [true, false]) {
            flipVfd.off = off;
            for (let i = 0; i < 4; i++) FlipKit.frame('roomLit', 0.5, 1.3e7 + i * 33, { w: 1280, h: 720 });
            const c = document.createElement('canvas'); c.width = 384; c.height = 288;
            const x = c.getContext('2d'); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.drawImage(display, 0, 0, 384, 288);
            res[v + (off ? '-procesador' : '-grafica')] = c.toDataURL('image/jpeg', 0.8);
          }
        }
        flipVfd.off = false;
        return res;
      });
      for (const [k, url] of Object.entries(pics)) fs.writeFileSync(path.join(out, k + '.jpg'), Buffer.from(url.split(',')[1], 'base64'));
    }
    assert.deepEqual(errors, []);
    console.log('PASS · VFD en la gráfica (' + ENGINE + ')');
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
