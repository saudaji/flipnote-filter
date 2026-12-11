// TESELA · TEJIDO: la imagen tejida a dos hilos sobre negro. Lo que tiene que seguir siendo verdad,
// medido en píxeles:
//   · DOS HILOS SOBRE NEGRO: todo punto encendido es del matiz del HILO 1 o del HILO 2 (de lo hondo a lo
//     claro del mismo hilo); el resto, el fondo; con REPARTO · FIGURA, la persona va en el HILO 1 y lo
//     demás en el HILO 2, y cada puntada es de un solo hilo;
//   · LA HEBRA: la luz plegada sobre la rejilla dibuja columnas claras con una raya oscura entre una y
//     otra, y a lo largo de la columna el hilo sigue sin junta entre puntada y puntada (no cuadritos
//     apilados); en TRAMA, la raya oscura entre pasada y pasada;
//   · LOS HUECOS DEL PUNTO: dentro de lo lleno, puntitos oscuros chicos en rejilla regular (cada dos
//     columnas y cada tres pasadas, alternados) con alguna falta; ninguna puntada entera falta;
//   · DENSIDAD, NO TRANSPARENCIA: en un degradado, lo que sube con el tono es cuántas puntadas hay, de
//     forma continua; las claras, aun pocas, salen igual de claras;
//   · LA NIEBLA: una luz que se apaga hacia arriba se deshace en puntadas cada vez más ralas y más hondas
//     a lo largo de muchas pasadas (sin escalón), y lo ralo sale en hebras verticales de varias puntadas;
//   · BORDES DENTADOS: un borde horizontal cae en puntadas enteras y a distinta altura en cada columna;
//   · SUELTOS: en lo negro hay motas e hilos sueltos, cambian a saltos (el tejido respira) y con
//     SUELTOS 0 no hay ninguno; sin sueltos y con la escena quieta, nada cambia;
//   · HALO: el hilo alumbra un poco el negro de al lado;
//   · COLORES PROPIOS: con otros dos hilos y otro fondo, la salida los sigue;
//   · como cámara: TESELA · TEJIDO se elige, pinta, sus mandos están en la consola, la página COLOR
//     ofrece las muestras de hilos y el color libre con FONDO, y foto y video se guardan; SILUETA y
//     TOTAL conservan sus mandos.
//   FLIP_URL=http://127.0.0.1:8760 node tests/tejido.cjs
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { launch, openFlip, pickCamera, pickVariant, saveDataUrl, probe, ENGINE, abreSeccion, aLaVista } = require('./lib/harness.cjs');
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const EVIDENCE = process.env.FLIP_EVIDENCE || path.join(__dirname, '..', '..', 'alpha2-evidence', 'v135', 'tejido');
// Las teclas (.cs-key) a la vista en la página COLOR de TEJIDO: con las muestras y con el color libre.
// (las pestañas de sección viven en su lista plegada y no están a la vista en la página)
const TECLAS_COLOR = {
  muestras: ['btnPalClassic', 'btnPalFree'],
  libre: ['btnPalClassic', 'btnPalFree', 'btnSlotSave', 'btnSlotReplace', 'btnSlotDelete'],
};

(async () => {
  const browser = await launch();
  try {
    // (lee motores por su global, sin pasar por la interfaz: los pide ya cargados)
    const { page, errors } = await openFlip(browser, { todoCargado: true, sceneCamera: { scene: 'portrait', w: 720, h: 1280, fps: 30 } });
    await page.waitForFunction(() => typeof renderTejido === 'function' && vid.videoWidth > 0);

    // En la página: fuentes dibujadas, una persona de prueba y las medidas.
    await page.evaluate(() => {
      const W = 720, H = 1280;
      const canvasOf = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; };
      // una persona: cabeza y hombros en el centro (máscara de 64 × 112)
      const figure = () => { const w = 64, h = 112, d = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const hx = (x - 32) / 14, hy = (y - 40) / 18; d[y * w + x] = (hx * hx + hy * hy < 1) || (y > 62 && Math.abs(x - 32) < 9 + (y - 62) * 0.55) ? 1 : 0; } return { data: d, width: w, height: h }; };
      const fig = figure();
      const hueOf = (r, g, b) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (d < 1) return { h: 0, s: 0 }; let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; if (h < 0) h += 360; return { h, s: d / mx }; };
      const hueDist = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
      window.__tj = {
        W, H, fig,
        sources: {
          portrait: canvasOf(W, H, (c, w, h) => FlipScenes.draw(c, w, h, 'portrait', 0, {})),
          // como la pieza: negro, la persona clara (la misma figura de la máscara), un marco de puerta rojo y
          // un escalón; abajo a la izquierda, una luz azulada que sube y se desvanece
          pieza: canvasOf(W, H, (c, w, h) => {
            c.fillStyle = '#000'; c.fillRect(0, 0, w, h);
            const g = c.createLinearGradient(0, h, 0, h * 0.45); g.addColorStop(0, 'rgba(120,160,200,0.9)'); g.addColorStop(1, 'rgba(20,30,50,0)');
            c.fillStyle = g; c.fillRect(0, h * 0.45, w * 0.55, h * 0.55);
            c.fillStyle = '#c03028'; c.fillRect(w * 0.72, h * 0.1, w * 0.23, h * 0.65); c.fillStyle = '#000'; c.fillRect(w * 0.77, h * 0.15, w * 0.13, h * 0.6);
            c.fillStyle = '#b02a24'; c.fillRect(0, h * 0.86, w * 0.4, h * 0.14);
            c.fillStyle = '#c8c8c8';
            c.beginPath(); c.ellipse(w * 0.5, h * 40 / 112, w * 14 / 64, h * 18 / 112, 0, 0, Math.PI * 2); c.fill();
            c.beginPath(); c.moveTo(w * (32 - 9) / 64, h * 62 / 112); c.lineTo(w * (32 + 9) / 64, h * 62 / 112); c.lineTo(w * (32 + 9 + 50 * 0.55) / 64, h); c.lineTo(w * (32 - 9 - 50 * 0.55) / 64, h); c.fill();
          }),
          ramp: canvasOf(W, H, (c, w, h) => FlipScenes.draw(c, w, h, 'ramp', 0, {})),
          // mitad clara (izquierda) y mitad negra: la puntada llena, el negro y lo suelto
          half: canvasOf(W, H, (c, w, h) => { c.fillStyle = '#000'; c.fillRect(0, 0, w, h); c.fillStyle = '#e8e8e8'; c.fillRect(0, 0, w / 2, h); }),
          // arriba negro, abajo claro: el borde horizontal
          // un degradado de negro a blanco, de lado a lado y de arriba abajo (muchas pasadas por franja)
          rampa: canvasOf(W, H, (c, w, h) => { const g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, '#000'); g.addColorStop(1, '#fff'); c.fillStyle = g; c.fillRect(0, 0, w, h); }),
          // la niebla: una luz azulada abajo que se apaga hacia arriba, hasta el negro
          niebla: canvasOf(W, H, (c, w, h) => { const g = c.createLinearGradient(0, h, 0, 0); g.addColorStop(0, 'rgb(150,190,225)'); g.addColorStop(0.25, 'rgb(60,85,120)'); g.addColorStop(0.7, 'rgb(0,0,0)'); g.addColorStop(1, 'rgb(0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); }),
          edge: canvasOf(W, H, (c, w, h) => { c.fillStyle = '#000'; c.fillRect(0, 0, w, h); c.fillStyle = '#d8d8d8'; c.fillRect(0, h * 0.5, w, h * 0.5); }),
        },
        run(srcName, opts, now, size) {
          const src = __tj.sources[srcName], c = document.createElement('canvas');
          c.width = (size && size[0]) || W; c.height = (size && size[1]) || H;
          for (let i = 0; i < 3; i++) renderTejido(src, src.width, src.height, c.getContext('2d'), false, 'TEJIDO', { path: 'prueba-' + srcName, ...opts, now: (now || 100000) + i * 33 });
          return c;
        },
        pixels: c => c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data,
        hueOf, hueDist,
        // clase de cada punto: 0 fondo, 1 HILO 1, 2 HILO 2, 3 otro (ni uno ni otro: mezcla del halo, mota gris)
        classify(d, i, h1, h2, black) {
          const r = d[i], g = d[i + 1], b = d[i + 2];
          if (Math.max(r, g, b) < black) return 0;
          const q = hueOf(r, g, b);
          if (q.s < 0.2) return 3;
          const a = hueDist(q.h, h1), z = hueDist(q.h, h2);
          return Math.min(a, z) > 32 ? 3 : a < z ? 1 : 2;
        },
        inFig(x, y, W2, H2) { const u = x / W2, v = y / H2; return fig.data[Math.min(fig.height - 1, Math.floor(v * fig.height)) * fig.width + Math.min(fig.width - 1, Math.floor(u * fig.width))] > 0.5; },
        // la luz plegada sobre la rejilla: «bx» casillas en x (la columna) y «by» en y (la pasada)
        fold(c, x0, x1, y0, y1, colPx, rowPx, bx, by) {
          const d = __tj.pixels(c), acc = new Float64Array(bx * by), n = new Float64Array(bx * by);
          for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
            const fx = ((x + 0.5) / colPx) % 1, fy = ((y + 0.5) / rowPx) % 1, k = Math.min(by - 1, Math.floor(fy * by)) * bx + Math.min(bx - 1, Math.floor(fx * bx)), i = 4 * (y * c.width + x);
            acc[k] += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; n[k]++;
          }
          return Array.from(acc, (v, k) => v / Math.max(1, n[k]));
        },
      };
      flipSilhouette.use(figure);
    });
    const hilos = await page.evaluate(() => flipTejido.presets[0]);

    // ── 1 · Dos hilos sobre negro; FIGURA: la persona en el HILO 1, lo demás en el HILO 2 ──
    const split = await page.evaluate(() => {
      const c = __tj.run('pieza', { reparto: 'FIGURA', puntadas: 90 });
      const st = flipTejido.state(), d = __tj.pixels(c), W = c.width, H = c.height;
      const p = flipTejido.presets[0], hx = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
      const h1 = __tj.hueOf(...hx(p.ink)).h, h2 = __tj.hueOf(...hx(p.paper)).h;
      const count = [0, 0, 0, 0], fig = [0, 0, 0, 0], rest = [0, 0, 0, 0];
      // cada puntada, de un solo hilo
      const cw = st.cells[0], ch = st.cells[1], cell = new Int32Array(cw * ch * 3);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const k = __tj.classify(d, 4 * (y * W + x), h1, h2, 40);
        count[k]++;
        // (lejos del borde de la figura: dos puntadas hacia dentro o hacia fuera)
        const a = __tj.inFig(x, y, W, H), sure = [[-16, 0], [16, 0], [0, -14], [0, 14]].every(([dx, dy]) => __tj.inFig(Math.max(0, Math.min(W - 1, x + dx)), Math.max(0, Math.min(H - 1, y + dy)), W, H) === a);
        if (sure) (a ? fig : rest)[k]++;
        if (k === 1 || k === 2) { const j = Math.floor(y / st.rowPx) * cw + Math.floor(x / st.colPx); cell[j * 3 + k]++; cell[j * 3]++; }
      }
      let cells = 0, mixed = 0;
      for (let j = 0; j < cw * ch; j++) { const n = cell[j * 3]; if (n < 6) continue; cells++; if (Math.min(cell[j * 3 + 1], cell[j * 3 + 2]) > 0.08 * n) mixed++; }
      const N = W * H, lit = (a) => a[1] + a[2] + a[3];
      return { negro: +(count[0] / N).toFixed(3), hilo1: +(count[1] / N).toFixed(3), hilo2: +(count[2] / N).toFixed(3), otros: +(count[3] / N).toFixed(3),
        figuraEnHilo1: +(fig[1] / Math.max(1, lit(fig))).toFixed(3), restoEnHilo2: +(rest[2] / Math.max(1, lit(rest))).toFixed(3),
        puntadas: cells, mezcladas: mixed, persona: st.usePerson, rejilla: st.cells, colPx: st.colPx,
        // y NEGRO manda cuánto se va a negro (en el retrato de fondo claro)
        negroSegunMando: [0.1, 0.9].map(negro => { const k = __tj.run('portrait', { reparto: 'FIGURA', puntadas: 90, negro }), q = __tj.pixels(k); let n = 0; for (let i = 0; i < q.length; i += 4) if (Math.max(q[i], q[i + 1], q[i + 2]) < 40) n++; return +(n / (q.length / 4)).toFixed(3); }) };
    });
    assert.equal(split.persona, true, 'con la persona de prueba, FIGURA usa su máscara');
    assert.ok(split.negro >= 0.45, 'en una escena como la pieza, el negro manda (en la pieza, 64–77 %; aquí la luz azul de abajo se deshace en niebla): ' + JSON.stringify(split));
    assert.ok(split.negroSegunMando[1] >= split.negroSegunMando[0] + 0.15, 'NEGRO manda cuánto se va a negro: ' + JSON.stringify(split.negroSegunMando));
    assert.ok(split.hilo1 > 0.03 && split.hilo2 > 0.03, 'hay de los dos hilos: ' + JSON.stringify(split));
    assert.ok(split.otros <= 0.04, 'casi nada fuera de los dos hilos y el fondo: ' + JSON.stringify(split));
    assert.ok(split.figuraEnHilo1 >= 0.9 && split.restoEnHilo2 >= 0.9, 'la persona en el HILO 1, lo demás en el HILO 2: ' + JSON.stringify(split));
    assert.ok(split.mezcladas <= 0.03 * split.puntadas, 'cada puntada, de un solo hilo: ' + JSON.stringify(split));
    step('dos hilos sobre negro; la persona en el HILO 1 y lo demás en el HILO 2', split);

    // ── 2 · La hebra y los huecos del punto (mitad clara a 720 × 1280 con 90 puntadas: columna de 8 puntos) ──
    const stitch = await page.evaluate(() => {
      const res = {};
      for (const punto of ['MEDIA', 'TRAMA']) {
        const c = __tj.run('half', { reparto: 'TONO', puntadas: 90, punto, sueltos: 0, halo: 0 });
        const st = flipTejido.state();
        const f = __tj.fold(c, 16, 344, 40, 1240, st.colPx, st.rowPx, 8, 8);
        const at = (bx, by) => f[by * 8 + bx], max = Math.max(...f);
        const colProf = [0, 1, 2, 3, 4, 5, 6, 7].map(bx => [0, 1, 2, 3, 4, 5, 6, 7].reduce((a, by) => a + at(bx, by), 0) / 8);
        // a lo largo de la columna, sobre las piernas (sin el centro, donde caen los huecos)
        const rowProf = [0, 1, 2, 3, 4, 5, 6, 7].map(by => [1, 2, 5, 6].reduce((a, bx) => a + at(bx, by), 0) / 4);
        res[punto] = { colPx: st.colPx, rowPx: +st.rowPx.toFixed(2), columna: colProf.map(v => +(v / max).toFixed(2)), pasada: rowProf.map(v => +(v / max).toFixed(2)) };
      }
      // los huecos: en la rejilla de dos columnas por tres pasadas, el centro de la columna a media puntada
      const c = __tj.run('half', { reparto: 'TONO', puntadas: 90, sueltos: 0, halo: 0 });
      const st = flipTejido.state(), d = __tj.pixels(c), W = c.width;
      const lum = (x, y) => { const i = 4 * (Math.round(y) * W + Math.round(x)); return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; };
      let sites = 0, dark = 0, others = 0, othersDark = 0, cells = 0, missing = 0;
      for (let cy = 3; cy < st.cells[1] - 3; cy++) for (let cx = 2; cx < Math.floor(344 / st.colPx); cx++) {
        const x = (cx + 0.5) * st.colPx - 0.5, y = (cy + 0.55) * st.rowPx;
        const site = cx % 2 === 0 && (cy + 2 * (Math.floor(cx / 2) % 2)) % 3 === 0;
        const leg = Math.max(lum(x - st.colPx * 0.2, y), lum(x + st.colPx * 0.2, y));
        const v = lum(x, y) / Math.max(1, leg);
        if (site) { sites++; if (v < 0.6) dark++; } else { others++; if (v < 0.6) othersDark++; }
        // ninguna puntada entera que falte: lo más claro de cada celda sigue encendido
        let m = 0; for (let yy = Math.ceil(cy * st.rowPx); yy < (cy + 1) * st.rowPx - 0.5; yy++) for (let xx = Math.ceil(cx * st.colPx); xx < (cx + 1) * st.colPx - 0.5; xx++) m = Math.max(m, lum(xx, yy));
        cells++; if (m < 25) { missing++; (res.faltan = res.faltan || []).push([cx, cy, Math.round(m)]); }
      }
      res.huecos = { enRejilla: +(dark / sites).toFixed(2), fueraDeRejilla: +(othersDark / others).toFixed(3), puntadasQueFaltan: missing, celdas: cells, donde: (res.faltan || []).slice(0, 5) };
      return res;
    });
    const col = stitch.MEDIA.columna, row = stitch.MEDIA.pasada;
    assert.ok(Math.max(col[0], col[7]) <= 0.5 * Math.min(col[2], col[3], col[4], col[5]), 'MEDIA: columnas de hilo claras separadas por una raya oscura: ' + JSON.stringify(stitch.MEDIA));
    assert.ok((Math.max(...row) - Math.min(...row)) / Math.max(...row) <= 0.2, 'MEDIA: a lo largo de la columna el hilo sigue sin junta (no cuadritos apilados): ' + JSON.stringify(stitch.MEDIA));
    assert.ok(Math.min(...stitch.TRAMA.pasada) <= 0.5 * Math.max(...stitch.TRAMA.pasada) && Math.min(...stitch.TRAMA.columna) <= 0.75 * Math.max(...stitch.TRAMA.columna),
      'TRAMA: la raya oscura entre pasada y pasada, y la junta entre cuadrito y cuadrito: ' + JSON.stringify(stitch.TRAMA));
    assert.ok(stitch.huecos.enRejilla >= 0.75 && stitch.huecos.enRejilla <= 0.95 && stitch.huecos.fueraDeRejilla <= 0.03 && stitch.huecos.puntadasQueFaltan === 0,
      'los huecos del punto: puntitos en rejilla regular con alguna falta, y ninguna puntada entera que falte: ' + JSON.stringify(stitch.huecos));
    step('la hebra continua entre rayas oscuras (MEDIA), las pasadas (TRAMA) y los huecos del punto en rejilla', { MEDIA: stitch.MEDIA, TRAMA: { pasada: stitch.TRAMA.pasada }, huecos: stitch.huecos });

    // ── 3 · Densidad, no transparencia (un degradado de lado a lado, con un solo hilo) ──
    const density = await page.evaluate(() => {
      const uno = [220, 60, 40];
      const c = __tj.run('rampa', { reparto: 'TONO', puntadas: 90, sueltos: 0, halo: 0, hilos: { ink: uno, paper: uno, fondo: [0, 0, 0] } });
      const st = flipTejido.state(), d = __tj.pixels(c), W = c.width;
      const bands = 16, cover = [], clara = [], picoClara = [];
      const y1 = Math.floor(1280 / st.rowPx) - 1;                  // pasadas enteras
      for (let b = 0; b < bands; b++) {
        let on = 0, lite = 0, n = 0, pl = 0;
        const c0 = Math.ceil(b * W / bands / st.colPx), c1 = Math.floor((b + 1) * W / bands / st.colPx);
        for (let cy = 1; cy < y1; cy++) for (let cx = c0; cx < c1; cx++) {
          let m = 0;
          for (let y = Math.ceil(cy * st.rowPx); y < (cy + 1) * st.rowPx - 0.5; y++) for (let x = Math.ceil(cx * st.colPx); x < (cx + 1) * st.colPx - 0.5; x++) { const i = 4 * (y * W + x); m = Math.max(m, d[i]); }
          n++;
          if (m > 30) { on++; if (m > 185) { lite++; pl += m; } }
        }
        cover.push(+(on / n).toFixed(2)); clara.push(+(lite / n).toFixed(2)); picoClara.push(lite ? Math.round(pl / lite) : 0);
      }
      return { cover, clara, picoClara };
    });
    const up = a => a.every((v, i) => i === 0 || v >= a[i - 1] - 0.05);
    const firstLite = density.clara.findIndex(v => v >= 0.05);
    assert.ok(up(density.cover) && density.cover[0] <= 0.2 && density.cover[15] >= 0.9 && density.cover.every((v, i) => i === 0 || v - density.cover[i - 1] <= 0.6), 'cuántas puntadas hay sube con el tono, de forma continua: ' + JSON.stringify(density));
    assert.ok(density.clara.every((v, i) => i === 0 || v >= density.clara[i - 1] - 0.2) && density.clara[15] >= 0.4 && density.clara[15] >= density.clara[7] + 0.3, 'y sobre lo hondo sube el claro (en hebras: a saltos chicos): ' + JSON.stringify(density));
    assert.ok(firstLite > 0 && density.clara[firstLite] <= 0.5 && density.picoClara[firstLite] >= 0.8 * density.picoClara[15], 'las pocas puntadas claras salen igual de claras (densidad, no transparencia): ' + JSON.stringify(density));
    step('el tono se hace con cuántas puntadas, de forma continua, no con transparencia', density);

    // ── 3b · La niebla: la luz que se apaga hacia arriba se deshace en puntadas ralas y hondas ──
    const fog = await page.evaluate(() => {
      const c = __tj.run('niebla', { reparto: 'TONO', puntadas: 90, sueltos: 0, halo: 0 });
      const st = flipTejido.state(), d = __tj.pixels(c), W = c.width, cw = st.cells[0], ch = st.cells[1];
      // cada puntada: encendida o no, y su brillo (lo más claro de la celda)
      const on = new Uint8Array(cw * ch), peak = new Float32Array(cw * ch);
      for (let cy = 0; cy < ch - 1; cy++) for (let cx = 0; cx < cw - 1; cx++) {
        let m = 0;
        for (let y = Math.ceil(cy * st.rowPx); y < Math.min(1280, (cy + 1) * st.rowPx - 0.5); y++) for (let x = Math.ceil(cx * st.colPx); x < (cx + 1) * st.colPx - 0.5; x++) { const i = 4 * (y * W + x); m = Math.max(m, d[i], d[i + 1], d[i + 2]); }
        peak[cy * cw + cx] = m; on[cy * cw + cx] = m > 24 ? 1 : 0;
      }
      // por franjas de 4 pasadas, de abajo arriba: cuántas encendidas y qué tan claras
      const share = [], bright = [];
      for (let y0 = ch - 5; y0 >= 0; y0 -= 4) {
        let n = 0, k = 0, b = 0;
        for (let cy = y0; cy < y0 + 4; cy++) for (let cx = 0; cx < cw - 1; cx++) { n++; if (on[cy * cw + cx]) { k++; b += peak[cy * cw + cx]; } }
        share.push(+(k / n).toFixed(3)); bright.push(k ? Math.round(b / k) : 0);
      }
      // hebras: en lo ralo (franjas con 5–40 % encendidas), cuánto miden los tramos verticales encendidos
      let runs = 0, len = 0;
      const sparseRow = cy => { const i = Math.floor((ch - 5 - cy) / 4); return i >= 0 && i < share.length && share[i] >= 0.05 && share[i] <= 0.4; };
      for (let cx = 0; cx < cw - 1; cx++) { let r = 0; for (let cy = 0; cy < ch - 1; cy++) { if (on[cy * cw + cx] && sparseRow(cy)) r++; else { if (r) { runs++; len += r; } r = 0; } } if (r) { runs++; len += r; } }
      const full = share.findIndex(v => v < 0.9), gone = share.findIndex(v => v < 0.05);
      let maxStep = 0; for (let i = 1; i < share.length; i++) maxStep = Math.max(maxStep, share[i - 1] - share[i]);
      const mid = share.findIndex(v => v <= 0.3);
      return { franjas: share.length, deLlenoANegro: [full, gone], pasadas: (gone - full) * 4, tramo: +((gone - full) * 4 * st.rowPx / 1280).toFixed(2), escalonMayor: +maxStep.toFixed(3), brilloLleno: bright[Math.max(0, full - 1)], brilloRalo: bright[mid], hebra: +(len / Math.max(1, runs)).toFixed(2), share };
    });
    // (el mayor salto entre franjas vecinas baila de una corrida a otra —0,13 a 0,21 medido—, porque lo ralo
    //  cambia con el tiempo; un escalón de verdad, como el de antes, pasaba de 0,4)
    assert.ok(fog.pasadas >= 24 && fog.escalonMayor <= 0.3, 'la niebla se deshace a lo largo de muchas pasadas (dos docenas o más), sin escalón: ' + JSON.stringify(fog));
    assert.ok(fog.brilloRalo <= 0.75 * fog.brilloLleno, 'en lo ralo el hilo va más hondo (se hunde antes de desaparecer): ' + JSON.stringify(fog));
    assert.ok(fog.hebra >= 2.5, 'lo ralo sale en hebras verticales de varias puntadas: ' + JSON.stringify(fog));
    step('la niebla: de lleno a negro en un tramo largo, más rala y más honda, en hebras verticales', { ...fog, share: undefined });

    // ── 4 · Borde horizontal dentado por columnas, con saltos irregulares ──
    const edge = await page.evaluate(() => {
      const c = __tj.run('edge', { reparto: 'TONO', puntadas: 90, sueltos: 0, halo: 0 });
      const st = flipTejido.state(), d = __tj.pixels(c), W = c.width;
      const rows = [];
      for (let cx = 1; cx < st.cells[0] - 1; cx++) {
        // la primera pasada encendida de la columna (con al menos dos seguidas debajo)
        const lit = cy => { let m = 0; for (let y = Math.ceil(cy * st.rowPx); y < (cy + 1) * st.rowPx - 0.5; y++) for (let x = Math.ceil(cx * st.colPx); x < (cx + 1) * st.colPx - 0.5; x++) { const i = 4 * (y * W + x); m = Math.max(m, d[i], d[i + 1], d[i + 2]); } return m > 40; };
        let first = -1;
        for (let cy = 0; cy < st.cells[1] - 2; cy++) if (lit(cy) && lit(cy + 1) && lit(cy + 2)) { first = cy; break; }
        rows.push(first);
      }
      const ok = rows.filter(r => r >= 0), mean = ok.reduce((a, v) => a + v, 0) / ok.length;
      const sd = Math.sqrt(ok.reduce((a, v) => a + (v - mean) ** 2, 0) / ok.length);
      let steps = 0; for (let i = 1; i < ok.length; i++) if (ok[i] !== ok[i - 1]) steps++;
      return { columnas: ok.length, pasadaMedia: +mean.toFixed(2), bordeEsperado: +(640 / st.rowPx).toFixed(2), desviacion: +sd.toFixed(2), saltos: steps, distintas: new Set(ok).size };
    });
    assert.ok(Math.abs(edge.pasadaMedia - edge.bordeEsperado) <= 1.5, 'el borde cae donde está: ' + JSON.stringify(edge));
    assert.ok(edge.desviacion >= 0.35 && edge.saltos >= 0.25 * edge.columnas && edge.distintas >= 2, 'dentado por columnas, a distinta altura en cada una: ' + JSON.stringify(edge));
    step('borde dentado por columnas, con saltos verticales irregulares', edge);

    // ── 5 · Sueltos: motas e hilos en lo negro, que respiran; con SUELTOS 0, ninguno ──
    const loose = await page.evaluate(() => {
      const count = c => { const d = __tj.pixels(c), W = c.width; let n = 0; for (let y = 0; y < c.height; y++) for (let x = 440; x < W; x++) { const i = 4 * (y * W + x); if (Math.max(d[i], d[i + 1], d[i + 2]) > 30) n++; } return n; };
      const key = (c, x0, x1) => { const d = __tj.pixels(c), W = c.width; let h = 2166136261; for (let y = 0; y < c.height; y++) for (let x = x0; x < x1; x++) { const i = 4 * (y * W + x); h ^= d[i] | d[i + 1] << 8 | d[i + 2] << 16; h = Math.imul(h, 16777619); } return h >>> 0; };
      const a = __tj.run('half', { reparto: 'TONO', puntadas: 90, sueltos: 1, halo: 0 }, 200000);
      const b = __tj.run('half', { reparto: 'TONO', puntadas: 90, sueltos: 1, halo: 0 }, 200500);
      // (en lo tejido solo cambia lo suelto que cae en algún punto que falta: muy poco)
      const changed = (p, q, x0, x1) => { const da = __tj.pixels(p), db = __tj.pixels(q), W = p.width; let n = 0, all = 0; for (let y = 0; y < p.height; y++) for (let x = x0; x < x1; x++) { const i = 4 * (y * W + x); all++; if (da[i] !== db[i] || da[i + 1] !== db[i + 1] || da[i + 2] !== db[i + 2]) n++; } return n / all; };
      const z = __tj.run('half', { reparto: 'TONO', puntadas: 90, sueltos: 0 }, 200000);
      const z2 = __tj.run('half', { reparto: 'TONO', puntadas: 90, sueltos: 0 }, 200500);
      const area = (720 - 440) * 1280;
      // con ESCUCHA, en el golpe se sueltan más
      const quiet = __tj.run('half', { reparto: 'TONO', puntadas: 90, sueltos: 0.5, halo: 0, audio: { bass: 0, mid: 0, treble: 0, beat: 0, beats: 7 } }, 201000);
      const hit = __tj.run('half', { reparto: 'TONO', puntadas: 90, sueltos: 0.5, halo: 0, audio: { bass: 0, mid: 0, treble: 0, beat: 1, beats: 8 } }, 201000);
      return { sinGolpe: +(count(quiet) / area).toFixed(4), enElGolpe: +(count(hit) / area).toFixed(4), conSueltos: +(count(a) / area).toFixed(4), otroSalto: +(count(b) / area).toFixed(4), respira: key(a, 440, 720) !== key(b, 440, 720),
        llenoCambia: +changed(a, b, 16, 344).toFixed(4), sinSueltos: count(z), sinSueltosQuieto: key(z, 0, 720) === key(z2, 0, 720) };
    });
    assert.ok(loose.conSueltos > 0.0005 && loose.conSueltos < 0.03, 'en lo negro, pocas motas e hilos sueltos: ' + JSON.stringify(loose));
    assert.ok(loose.respira && loose.llenoCambia < 0.01, 'lo suelto cambia a saltos; lo tejido se queda: ' + JSON.stringify(loose));
    assert.ok(loose.sinSueltos === 0 && loose.sinSueltosQuieto, 'con SUELTOS 0, nada suelto, y con la escena quieta nada cambia: ' + JSON.stringify(loose));
    assert.ok(loose.enElGolpe >= 2 * loose.sinGolpe, 'con ESCUCHA, el golpe suelta hilos: ' + JSON.stringify(loose));
    step('motas e hilos sueltos en lo negro, que respiran', loose);

    // ── 6 · Halo: el hilo alumbra el negro de al lado ──
    const halo = await page.evaluate(() => {
      const near = c => { const d = __tj.pixels(c), W = c.width; let s = 0, n = 0; for (let y = 100; y < 1180; y++) for (let x = 364; x < 384; x++) { const i = 4 * (y * W + x); s += d[i] + d[i + 1] + d[i + 2]; n++; } return s / n / 3; };
      const off = __tj.run('half', { reparto: 'TONO', puntadas: 90, sueltos: 0, halo: 0 }), on = __tj.run('half', { reparto: 'TONO', puntadas: 90, sueltos: 0, halo: 1 });
      const bajo = __tj.run('half', { reparto: 'TONO', puntadas: 90, sueltos: 0, audio: { bass: 1, mid: 0, treble: 0, beat: 0, beats: 0 } }), quieto = __tj.run('half', { reparto: 'TONO', puntadas: 90, sueltos: 0, audio: { bass: 0, mid: 0, treble: 0, beat: 0, beats: 0 } });
      return { sinHalo: +near(off).toFixed(2), conHalo: +near(on).toFixed(2), deFabrica: +near(quieto).toFixed(2), conBajo: +near(bajo).toFixed(2) };
    });
    assert.ok(halo.conHalo >= halo.sinHalo + 3 && halo.conHalo < 90, 'con halo, el negro junto al hilo se alumbra (poco): ' + JSON.stringify(halo));
    assert.ok(halo.deFabrica > halo.sinHalo && halo.conBajo >= halo.deFabrica + 3, 'de fábrica, un halo leve; con ESCUCHA, el bajo lo enciende: ' + JSON.stringify(halo));
    step('el halo del hilo sobre el negro', halo);

    // ── 7 · Colores propios: dos hilos y un fondo cualesquiera ──
    const custom = await page.evaluate(() => {
      const hilos = { ink: [60, 200, 90], paper: [240, 200, 40], fondo: [230, 222, 205] };
      const c = __tj.run('portrait', { reparto: 'FIGURA', puntadas: 90, hilos, negro: 0.35 });
      const d = __tj.pixels(c), W = c.width, H = c.height;
      const h1 = __tj.hueOf(...hilos.ink).h, h2 = __tj.hueOf(...hilos.paper).h;
      let n1 = 0, n2 = 0, fondo = 0, otros = 0;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], g = d[i + 1], b = d[i + 2];
        // el fondo tejido: el crudo, de su tono hondo (0,6) a entero
        const k = [r / 230, g / 222, b / 205];
        if (Math.max(...k) - Math.min(...k) < 0.08 && k[0] >= 0.55 && k[0] <= 1.04) { fondo++; continue; }
        const q = __tj.hueOf(r, g, b);
        if (q.s >= 0.2 && __tj.hueDist(q.h, h1) <= 32) n1++; else if (q.s >= 0.2 && __tj.hueDist(q.h, h2) <= 32) n2++; else otros++;
      }
      const N = d.length / 4;
      return { fondo: +(fondo / N).toFixed(3), hilo1: +(n1 / N).toFixed(3), hilo2: +(n2 / N).toFixed(3), otros: +(otros / N).toFixed(3), st: flipTejido.state().hilos };
    });
    assert.ok(custom.fondo >= 0.2 && custom.hilo1 > 0.03 && custom.hilo2 > 0.03 && custom.otros <= 0.08, 'con otros hilos y fondo crudo, la salida los sigue: ' + JSON.stringify(custom));
    step('colores propios: dos hilos y un fondo cualesquiera', custom);

    // ── 8 · Como cámara: variante, mandos, página COLOR, foto y video ──
    await pickCamera(page, 'TESELA');
    await page.waitForFunction(() => camFamily === 'TESELA', null, { timeout: 15000 });
    const silueta = await page.evaluate(() => [...document.querySelectorAll('#fxEditPanel .fx-ctrl-row:not([hidden])')].map(r => r.dataset.fxId));
    assert.deepEqual(silueta, ['baldosa', 'rotura', 'saltos'], 'SILUETA conserva sus mandos');
    await pickVariant(page, 'TEJIDO');
    await page.waitForFunction(() => camVariant === 'TEJIDO' && flipTejido.state().slots.some(k => k.startsWith('cam:')) && flipTejido.state().frames > 10, null, { timeout: 15000 });
    const cam = await page.evaluate(() => ({ st: flipTejido.state(), mandos: [...document.querySelectorAll('#fxEditPanel .fx-ctrl-row:not([hidden])')].map(r => r.dataset.fxId), contexto: _getVisiblePaletteContext(), muestras: document.querySelectorAll('#palSwatches .pal-swatch').length, teselaSuelta: !flipTesela.state().ready }));
    assert.deepEqual(cam.mandos, ['puntadas', 'punto', 'reparto', 'negro', 'sueltos']);
    assert.equal(cam.contexto, 'TEJIDO', 'la página COLOR va con el contexto de TEJIDO');
    assert.equal(cam.muestras, 6, 'seis muestras de hilos');
    assert.equal(cam.st.usePerson, true, 'en la cámara, FIGURA recorta a la persona (detector de prueba): ' + JSON.stringify(cam.st));
    assert.ok(cam.st.msAvg < 12, 'tiempo por cuadro (hilo principal, ms): ' + cam.st.msAvg);
    // la consola: perillas a la vista y la página COLOR con FONDO
    await page.locator('#deckAdjust').click();
    await page.waitForFunction(() => document.body.classList.contains('cam-edit-open'));
    const consola = await page.evaluate(() => { const s = flipConsole.state(); return { secciones: s.sections, perillas: s.knobs.map(k => k.id) }; });
    assert.ok(consola.secciones.includes('color'), 'la consola tiene página COLOR: ' + JSON.stringify(consola));
    assert.ok(['puntadas', 'punto', 'reparto', 'negro', 'sueltos'].every(id => consola.perillas.includes('fxTESELATEJIDO' + id)), 'una perilla por mando: ' + JSON.stringify(consola));
    await abreSeccion(page, 'color');
    await page.waitForTimeout(250);
    // (como en tests/console.cjs: lo de la página cabe en la placa y nada se desplaza)
    const fijas = () => page.evaluate(() => {
      const nodes = document.querySelectorAll('#display, #deckShutter, #deckModeSwitch, #deckAdjust, #deckFlip, #deckGallery');
      return Array.from(nodes, node => {
        const b = node.getBoundingClientRect();
        return [b.x, b.y, b.width, b.height];
      });
    });
    const antesColor = await fijas();
    // Las teclas de la página (.cs-key): cada una entera en su tira y alcanzable.
    const teclasEnteras = async etiqueta => {
      // (las de la página: v166 deja las pestañas de sección a la vista en la fila de abajo, y no son de la página)
      const keys = await page.locator('#palettes .cs-pane .cs-key:visible').all();
      const names = [];
      for (const key of keys) {
        await aLaVista(page, key);
        const layout = await key.evaluate(el => {
          // (v166 · la bandeja: #palettes va con display:contents —su caja mide 0 × 0— y la placa es #cameraContext)
          const host = document.getElementById('palettes');
          const r = el.getBoundingClientRect(), plate = (getComputedStyle(host).display === 'contents' ? document.getElementById('cameraContext') : host).getBoundingClientRect();
          const pane = (el.closest('[data-cam-tira]') || el.closest('.cs-pane') || document.getElementById('palettes')).getBoundingClientRect();
          return { tecla: el.id || el.dataset.sec || el.textContent.trim(),
            entera: r.left >= pane.left - 1 && r.right <= pane.right + 1 && r.top >= pane.top - 1 && r.bottom <= pane.bottom + 1
              && r.left >= plate.left - 1 && r.right <= plate.right + 1 && r.top >= plate.top - 1 && r.bottom <= plate.bottom + 1
              && el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) };
        });
        assert.ok(layout.entera, 'COLOR · ' + etiqueta + ' · tecla ' + layout.tecla + ' entera en su tira y en la placa');
        names.push(layout.tecla);
      }
      return names;
    };
    const teclas = { muestras: await teclasEnteras('muestras') };
    const swatches = page.locator('#palSwatches .pal-swatch');
    assert.equal(await swatches.count(), 6, 'las seis muestras de TEJIDO');
    for (let i = 0; i < await swatches.count(); i++) {
      const sample = await aLaVista(page, '#palSwatches .pal-swatch:nth-child(' + (i + 1) + ')');
      assert.ok(await sample.evaluate(el => {
        const r = el.getBoundingClientRect(), p = el.closest('.cs-pane').getBoundingClientRect();
        return r.left >= p.left - 1 && r.right <= p.right + 1 && r.top >= p.top - 1 && r.bottom <= p.bottom + 1
          && el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
      }), 'COLOR · muestra ' + (i + 1) + ' entera y alcanzable en su tira');
    }
    await page.locator('#palSwatches .pal-swatch').nth(3).click();
    const preset = await page.evaluate(() => { const st0 = flipTejido.colores(); return new Promise(done => setTimeout(() => done({ elegida: st0, pintada: flipTejido.state().hilos, muestra: flipTejido.presets[3] }), 300)); });
    assert.equal(preset.elegida.index, 3);
    assert.deepEqual(preset.pintada, { ink: preset.muestra.ink, paper: preset.muestra.paper, fondo: preset.muestra.fondo }, 'el visor pinta con la muestra elegida: ' + JSON.stringify(preset));
    // (como en DSi, elegir una muestra cierra la consola: se vuelve a abrir en COLOR)
    if (!(await page.evaluate(() => document.body.classList.contains('cam-edit-open')))) {
      await page.locator('#deckAdjust').click();
      await page.waitForFunction(() => document.body.classList.contains('cam-edit-open'));
      await abreSeccion(page, 'color');
      await page.waitForTimeout(250);
    }
    await page.locator('#btnPalFree').click();
    const free = await page.evaluate(() => {
      const field = document.getElementById('palFreeFondoField');
      const set = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
      set('palFreeInk', '#33cc66'); set('palFreePaper', '#ffcc22'); set('palFreeFondo', '#101828');
      return { fondoVisible: !!field && !field.hidden && field.offsetParent !== null, etiquetas: [document.getElementById('palFreeInkLabel').textContent, document.getElementById('palFreePaperLabel').textContent], colores: flipTejido.colores() };
    });
    assert.ok(free.fondoVisible, 'en el color libre de TEJIDO se ve el campo FONDO');
    // una ranura guarda los tres colores, y todo queda guardado para la próxima vez
    await page.locator('#btnSlotSave').click();
    const kept = await page.evaluate(() => ({ ranura: customSlots.TEJIDO && customSlots.TEJIDO.find(Boolean), guardado: JSON.parse(localStorage.getItem('flip.tejido.hilos')), guardadas: (JSON.parse(localStorage.getItem('flipCustomSlots')) || {}).TEJIDO, dsi: (customSlots.DSI || []).filter(Boolean).length,
      escucha: { dice: flipEscucha.mapa.TESELA.dice, mandos: flipEscucha.mapa.TESELA.mandos.length } }));
    assert.deepEqual(kept.ranura, { ink: '#33cc66', paper: '#ffcc22', fondo: '#101828' }, 'la ranura de TEJIDO guarda los tres colores: ' + JSON.stringify(kept));
    assert.ok(kept.guardadas && kept.guardadas.some(Boolean) && kept.dsi === 0, 'las ranuras de TEJIDO se guardan aparte de las de DSi: ' + JSON.stringify(kept));
    assert.deepEqual(kept.guardado.custom, { ink: [0x33, 0xcc, 0x66], paper: [0xff, 0xcc, 0x22], fondo: [0x10, 0x18, 0x28] }, 'los hilos quedan guardados: ' + JSON.stringify(kept.guardado));
    assert.ok(kept.escucha.mandos === 0 && /halo/.test(kept.escucha.dice), 'con ESCUCHA, TEJIDO lo hace en el motor (el bajo, el halo; el golpe, los sueltos): ' + JSON.stringify(kept.escucha));
    assert.deepEqual(free.etiquetas, ['HILO 1', 'HILO 2']);
    assert.deepEqual([free.colores.libre, free.colores.ink, free.colores.paper, free.colores.fondo], [true, '#33cc66', '#ffcc22', '#101828'], 'el color libre fija los tres: ' + JSON.stringify(free.colores));
    for (const id of ['palFreeInk', 'palFreePaper', 'palFreeFondo', 'btnSlotSave',
      ...await page.locator('#palCustomSlots .pcs-slot:visible').evaluateAll(nodes => nodes.map(n => n.id).filter(Boolean))]) {
      const input = page.locator('#' + id);
      await aLaVista(page, id.startsWith('palFree') ? input.locator('..') : input);
      const control = input;
      const layout = await control.evaluate(el => {
        const r = el.getBoundingClientRect(), pane = el.closest('.cs-pane').getBoundingClientRect();
        const field = (el.closest('.pal-free-field') || el).getBoundingClientRect();
        const reaches = field.left >= pane.left - 1 && field.right <= pane.right + 1
          && field.top >= pane.top - 1 && field.bottom <= pane.bottom + 1
          && el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        return { reaches, control: r.toJSON(), field: field.toJSON(), pane: pane.toJSON() };
      });
      assert.ok(layout.reaches, 'COLOR · libre con FONDO: ' + id + ' cabe entero en su tira ' + JSON.stringify(layout));
    }
    teclas.libre = await teclasEnteras('libre con FONDO');
    assert.deepEqual(teclas, TECLAS_COLOR, 'COLOR · las teclas de la página, enteras en su tira');
    assert.deepEqual(await fijas(), antesColor, 'COLOR · recorrer las muestras y abrir FONDO no desplaza visor ni captura');
    saveDataUrl(path.join(EVIDENCE, 'tejido-consola-color.jpg'), 'data:image/jpeg;base64,' + (await page.screenshot({ scale: 'css', type: 'jpeg', quality: 70 })).toString('base64'));
    step('TESELA · TEJIDO como cámara: mandos, consola y página COLOR con tres colores', { visor: cam.st.size, ms: cam.st.msAvg, consola: consola.secciones, libre: free.colores });

    // (con NEGRO más alto, como lo subiría una persona, se ve el fondo elegido)
    await page.evaluate(() => { const el = document.getElementById('fxTESELATEJIDOnegro'); el.value = 40; el.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.waitForTimeout(400);
    const photo = await page.evaluate(async () => {
      const blob = await renderCameraPhoto(), bmp = await createImageBitmap(blob);
      const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; c.getContext('2d').drawImage(bmp, 0, 0);
      const st = flipTejido.state(), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      // los hilos elegidos (verde y amarillo) y el fondo marino: lo encendido, del matiz de uno de los dos
      // hilos; lo oscuro, azulado (el fondo #101828), no negro
      const h1 = __tj.hueOf(0x33, 0xcc, 0x66).h, h2 = __tj.hueOf(0xff, 0xcc, 0x22).h;
      let lit = 0, match = 0, dark = 0, dr = 0, db = 0;
      for (let i = 0; i < d.length; i += 16) {
        const r = d[i], g = d[i + 1], b = d[i + 2], q = __tj.hueOf(r, g, b);
        if (Math.max(r, g, b) < 34) { dark++; dr += r; db += b; continue; }
        if (q.s < 0.35 || Math.max(r, g, b) < 90) continue;
        lit++; if (Math.min(__tj.hueDist(q.h, h1), __tj.hueDist(q.h, h2)) <= 30) match++;
      }
      return { size: [bmp.width, bmp.height], drawn: st.size, cells: st.cells, colPx: st.colPx, hilos: +(match / Math.max(1, lit)).toFixed(3), fondoAzul: dark ? +((db - dr) / dark).toFixed(1) : 0, url: c.toDataURL('image/jpeg', 0.72) };
    });
    saveDataUrl(path.join(EVIDENCE, 'tejido-foto.jpg'), photo.url);
    assert.deepEqual(photo.drawn, photo.size, 'la foto se pinta a su tamaño: ' + JSON.stringify({ ...photo, url: undefined }));
    assert.equal(Math.round(Math.min(...photo.size) / photo.colPx), 120, 'con 120 columnas de puntada en el lado corto, como el visor: ' + JSON.stringify({ size: photo.size, colPx: photo.colPx }));
    assert.ok(photo.hilos >= 0.85 && photo.fondoAzul >= 6, 'la foto lleva los hilos y el fondo elegidos: ' + JSON.stringify({ hilos: photo.hilos, fondoAzul: photo.fondoAzul }));
    step('foto a tamaño completo, con los colores elegidos', { size: photo.size, colPx: photo.colPx, hilos: photo.hilos, fondoAzul: photo.fondoAzul });

    // video por la vía de la cámara
    const out = fs.mkdtempSync(path.join(os.tmpdir(), 'flip-tejido-'));
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.body.classList.contains('cam-edit-open'));
    await page.locator('#deckModeSwitch').click();                  // FOTO → VIDEO
    await page.locator('#deckShutter').click();
    await page.waitForFunction(() => recorder && recorder.state === 'recording', null, { timeout: 10000 });
    await page.waitForTimeout(2200);
    const [file] = await Promise.all([page.waitForEvent('download', { timeout: 25000 }), page.locator('#deckShutter').click()]);
    const video = path.join(out, 'tejido' + path.extname(file.suggestedFilename()));
    await file.saveAs(video);
    await page.waitForFunction(() => !recorder, null, { timeout: 10000 });
    const info = probe(video), vs = info.streams.find(s => s.codec_type === 'video');
    assert.ok(vs && Number(vs.nb_read_frames) >= 20, 'el video se guarda con cuadros: ' + JSON.stringify(vs));
    step('video por la vía de la cámara', { codec: vs.codec_name, size: vs.width + 'x' + vs.height, frames: Number(vs.nb_read_frames), duration: +Number(info.format.duration).toFixed(2) });

    // de vuelta a SILUETA: sus baldosas, y TEJIDO suelta su gráfica
    await page.locator('#deckModeSwitch').click();
    await pickVariant(page, 'SILUETA');
    await page.waitForFunction(() => camVariant === 'SILUETA' && flipTesela.state().frames > 0, null, { timeout: 8000 });
    await page.waitForFunction(() => !flipTejido.state().ready, null, { timeout: 8000 });
    const back = await page.evaluate(() => ({ mandos: [...document.querySelectorAll('#fxEditPanel .fx-ctrl-row:not([hidden])')].map(r => r.dataset.fxId), contexto: _getVisiblePaletteContext(), tejido: flipTejido.state().ready }));
    assert.deepEqual(back.mandos, ['baldosa', 'rotura', 'saltos']);
    assert.equal(back.contexto, null, 'SILUETA no tiene página COLOR');
    // en DSi, el color libre sigue con sus dos campos (FONDO es solo de TEJIDO)
    const dsi = await page.evaluate(() => { _setCamFamily('DSI'); _toggleCamEdit(true); const f = document.getElementById('palFreeFondoField'), g = document.querySelector('#palFreeBox .pal-free-grid'); const r = { contexto: _getVisiblePaletteContext(), fondo: getComputedStyle(f).display, tres: g.classList.contains('tejido-tres'), etiquetas: [document.getElementById('palFreeInkLabel').textContent, document.getElementById('palFreePaperLabel').textContent] }; _toggleCamEdit(false); return r; });
    assert.deepEqual(dsi, { contexto: 'DSI', fondo: 'none', tres: false, etiquetas: ['INK', 'PAPER'] }, 'DSi conserva su color libre: ' + JSON.stringify(dsi));
    step('de vuelta a SILUETA: sus mandos, sin COLOR, y TEJIDO suelta su gráfica', back);

    assert.deepEqual(errors, [], 'sin errores de página');
    console.log('TEJIDO PASS' + (ENGINE === 'webkit' ? ' (webkit)' : ''));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
