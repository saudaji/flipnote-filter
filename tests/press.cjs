// La cámara PRENSA (semitono de imprenta): CMYK, DIARIO y RISO. Con campos planos pintados aquí
// (sin cámara de por medio) se comprueba, tirada a tirada:
//   · que reproduce el tono: más tinta cuanto más oscuro, del papel limpio al casi negro;
//   · que el color sobrevive a la separación (un rojo sale rojo; un gris, gris) y que DIARIO es
//     de una sola tinta;
//   · medido en luz, como lo ve el ojo de lejos: que en RISO cada tinta de cada par sale sola y
//     llena, que en CMYK el gris medio sale neutro y con su tono y el verde y el azul guardan su
//     croma, que DIARIO da el gris con su luz y que la fibra del papel no levanta el negro;
//   · que la perilla PUNTO cambia el tamaño del punto, y que el punto es proporcional a la imagen
//     (la foto grande es el visor ampliado, no otra trama);
//   · que REGISTRO descuadra las planchas (aparecen flecos de color en un borde negro);
//   · que el espejo es espejo y que, con la imagen quieta, dos cuadros son idénticos;
// y en la app: bandeja y consola (mandos por variante, pantallita), foto como el visor, ajustes que
// se conservan, la gráfica que se suelta y vuelve, y el punto a una tinta si no hay WebGL.
//   FLIP_URL=http://127.0.0.1:8760 node tests/press.cjs [--shots carpeta]
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launch, openFlip, pickCamera } = require('./lib/harness.cjs');

const at = process.argv.indexOf('--shots');
const shots = at >= 0 ? path.resolve(process.argv[at + 1]) : '';
if (shots) fs.mkdirSync(shots, { recursive: true });
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));

// En la página: pinta un campo y lo pasa por PRENSA en un lienzo propio.
const KIT = () => {
  window.PressKit = {
    field(paint, w = 640, h = 480) {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d');
      if (typeof paint === 'string') { g.fillStyle = paint; g.fillRect(0, 0, w, h); } else paint(g, w, h);
      return c;
    },
    print(source, variant, { w = 720, h = 540, mirror = false, path = 'preview' } = {}) {
      const out = document.createElement('canvas'); out.width = w; out.height = h;
      const ctx = out.getContext('2d', { willReadFrequently: true });
      _renderCamEngineFrame(source, source.width, source.height, ctx, mirror, { path, family: 'PRENSA', variant, outW: w, outH: h, now: 1000 });
      return out;
    },
    // Media en luz (lo que ve el ojo de lejos: la trama se promedia en luz, no en valores sRGB),
    // de la caja central si no se dice otra.
    LIN: Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }),
    light(canvas, box) {
      const [x, y, w, h] = box || [Math.round(canvas.width * 0.2), Math.round(canvas.height * 0.2), Math.round(canvas.width * 0.6), Math.round(canvas.height * 0.6)];
      const d = canvas.getContext('2d').getImageData(x, y, w, h).data, L = PressKit.LIN, n = d.length / 4;
      let r = 0, g = 0, b = 0;
      for (let i = 0; i < d.length; i += 4) { r += L[d[i]]; g += L[d[i + 1]]; b += L[d[i + 2]]; }
      return [r / n, g / n, b / n];
    },
    oklab([r, g, b]) {
      const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
      return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
    },
    // Media de color, luminancia, proporción de píxeles «de tinta» y de píxeles con color.
    stats(canvas, box) {
      const [x, y, w, h] = box || [0, 0, canvas.width, canvas.height];
      const d = canvas.getContext('2d').getImageData(x, y, w, h).data;
      let r = 0, g = 0, b = 0, dark = 0, mid = 0, vivid = 0;
      const n = d.length / 4;
      for (let i = 0; i < d.length; i += 4) {
        r += d[i]; g += d[i + 1]; b += d[i + 2];
        const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        if (l < 90) dark++; else if (l < 190) mid++;
        if (Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) > 70) vivid++;
      }
      return { rgb: [Math.round(r / n), Math.round(g / n), Math.round(b / n)], luma: +((0.299 * r + 0.587 * g + 0.114 * b) / n / 255).toFixed(3), dark: +(dark / n).toFixed(3), mid: +(mid / n).toFixed(3), vivid: +(vivid / n).toFixed(3) };
    },
    // Longitud media de los tramos de tinta o de papel a lo largo de las filas.
    run(canvas) {
      const w = canvas.width, h = canvas.height, d = canvas.getContext('2d').getImageData(0, 0, w, h).data;
      let runs = 0, cells = 0;
      for (let y = 8; y < h - 8; y += 3) for (let x = 8; x < w - 8; x++) {
        const i = 4 * (y * w + x), ink = d[i] + d[i + 1] + d[i + 2] < 390, before = d[i - 4] + d[i - 3] + d[i - 2] < 390;
        cells++; if (x === 8 || ink !== before) runs++;
      }
      return +(cells / runs).toFixed(2);
    },
    // Luminancia media por casillas (media de verdad: reducir con drawImage se salta píxeles y, con
    // una trama de puntos, eso es ruido).
    coarse(canvas, cols = 48, rows = 36, flip = false) {
      const w = canvas.width, h = canvas.height, d = canvas.getContext('2d').getImageData(0, 0, w, h).data;
      const sum = new Float64Array(cols * rows), count = new Float64Array(cols * rows);
      for (let y = 0; y < h; y++) {
        const row = Math.min(rows - 1, Math.floor(y * rows / h)) * cols;
        for (let x = 0; x < w; x++) {
          const col = Math.min(cols - 1, Math.floor(x * cols / w)), i = 4 * (y * w + x), at = row + (flip ? cols - 1 - col : col);
          sum[at] += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; count[at]++;
        }
      }
      return Array.from(sum, (v, i) => v / count[i]);
    },
    corr(a, b) {
      const n = a.length, ma = a.reduce((s, v) => s + v, 0) / n, mb = b.reduce((s, v) => s + v, 0) / n;
      let sab = 0, saa = 0, sbb = 0;
      for (let i = 0; i < n; i++) { sab += (a[i] - ma) * (b[i] - mb); saa += (a[i] - ma) ** 2; sbb += (b[i] - mb) ** 2; }
      return +(sab / Math.sqrt(saa * sbb || 1)).toFixed(4);
    },
    // Una escena con forma: degradado, disco oscuro a la izquierda y bandas de color a la derecha.
    scene(g, w, h) {
      const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#e9e4d8'); sky.addColorStop(1, '#6d7a86');
      g.fillStyle = sky; g.fillRect(0, 0, w, h);
      g.fillStyle = '#1b1d22'; g.beginPath(); g.arc(w * 0.28, h * 0.5, h * 0.28, 0, 7); g.fill();
      ['#d6402f', '#e8b23a', '#2f9a5a', '#2d5fc4'].forEach((color, i) => { g.fillStyle = color; g.fillRect(w * 0.62, h * (0.14 + i * 0.19), w * 0.3, h * 0.15); });
    },
    set(values) { for (const [id, value] of Object.entries(values)) { const el = document.getElementById(id); el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); } },
  };
};
const DEFAULTS = { pressDot: 3, pressInk: 50, pressPaper: 35, pressReg: 0, pressPair: 0 };

(async () => {
  const browser = await launch();
  try {
    // (lee motores por su global, sin pasar por la interfaz: los pide ya cargados)
    let { page, errors } = await openFlip(browser, { todoCargado: true, sceneCamera: { scene: 'portrait', w: 1280, h: 720, fps: 30 } });
    await page.addInitScript(KIT);
    await page.evaluate(KIT);
    await page.evaluate(values => PressKit.set(values), DEFAULTS);
    const todas = await page.evaluate(() => CAM_FAMILIES.PRENSA.variants.map(v => v.id));
    const variants = todas.slice(0, 3);                                 // las de imprenta: lo que esta prueba mide (el sello va en material-audit)
    assert.deepEqual(todas, ['CMYK', 'DIARIO', 'RISO', 'ENGR', 'INK', 'ISSUE', 'MIA'], 'PRINT: tres de imprenta (press.js), las tres estampillas (stamp.js) y la TUYA del laboratorio (estampillas)');
    assert.deepEqual(await page.evaluate(() => ['CMYK', 'RISO', 'ENGR', 'ISSUE'].map(v => [_getCamEngineProfile('PRENSA', v).renderer, _esSello('PRENSA', v)])), [['press', false], ['press', false], ['stamp', true], ['stamp', true]], 'cada variante, con su motor');
    const first = await page.evaluate(() => { PressKit.print(PressKit.field('#808080'), 'CMYK'); return flipPress.state(); });
    assert.ok(first.ready && !first.failed, 'PRENSA pinta en la gráfica: ' + JSON.stringify(first));

    // ── 1 · Tono ──
    const tone = await page.evaluate(vs => Object.fromEntries(vs.map(v => [v, [255, 204, 153, 102, 51, 0].map(g => PressKit.stats(PressKit.print(PressKit.field(`rgb(${g},${g},${g})`), v)).luma)])), variants);
    for (const v of variants) {
      const ls = tone[v];
      for (let i = 1; i < ls.length; i++) assert.ok(ls[i] < ls[i - 1] - 0.02, v + ': cada gris más oscuro lleva más tinta ' + ls);
      assert.ok(ls[0] > 0.8, v + ': el blanco es papel limpio ' + ls[0]);
      assert.ok(ls[5] < (v === 'RISO' ? 0.42 : 0.2), v + ': el negro se llena de tinta ' + ls[5]);
    }
    step('tono: del papel limpio a la tinta llena, sin saltos', tone);

    // ── 2 · Color ──
    const colour = await page.evaluate(() => {
      const mean = (c, v) => PressKit.stats(PressKit.print(PressKit.field(c), v));
      return { red: mean('#d02a20', 'CMYK'), green: mean('#28a048', 'CMYK'), blue: mean('#2848c8', 'CMYK'), yellow: mean('#f0d020', 'CMYK'), gray: mean('#808080', 'CMYK'), paper: mean('#ffffff', 'CMYK'),
        news: mean('#808080', 'DIARIO'), risoWarm: mean('#e0a080', 'RISO'), risoCool: mean('#5078a0', 'RISO') };
    });
    const [rr, rg, rb] = colour.red.rgb, [gr, gg, gb] = colour.green.rgb, [br, bg, bb] = colour.blue.rgb, [yr, yg, yb] = colour.yellow.rgb, [nr, ng, nb] = colour.gray.rgb, [pr, pg, pb] = colour.paper.rgb;
    assert.ok(rr > rg + 50 && rr > rb + 50, 'un rojo sale rojo: ' + colour.red.rgb);
    assert.ok(gg > gr + 25 && gg > gb + 25, 'un verde sale verde: ' + colour.green.rgb);
    assert.ok(bb > br + 40 && bb > bg + 15, 'un azul sale azul: ' + colour.blue.rgb);
    assert.ok(yr > yb + 80 && yg > yb + 80, 'un amarillo sale amarillo: ' + colour.yellow.rgb);
    // El gris no se tiñe más de lo que tiñe el papel.
    assert.ok(Math.abs((nr - nb) - (pr - pb) * nr / pr) < 26 && Math.abs(nr - ng) < 22, 'un gris sale gris: ' + colour.gray.rgb + ' sobre papel ' + colour.paper.rgb);
    assert.ok(colour.news.vivid < 0.01, 'DIARIO es de una tinta: sin píxeles de color (' + colour.news.vivid + ')');
    assert.ok(colour.news.dark > 0.25 && colour.news.dark < 0.75 && colour.news.mid < 0.3, 'DIARIO, a medio gris: tinta o papel, poco intermedio ' + JSON.stringify(colour.news));
    assert.ok(colour.risoWarm.rgb[0] > colour.risoWarm.rgb[2] + 15 && colour.risoCool.rgb[2] > colour.risoCool.rgb[0] + 15, 'RISO: lo cálido tira a la tinta viva y lo frío a la oscura ' + colour.risoWarm.rgb + ' / ' + colour.risoCool.rgb);
    step('color: los primarios sobreviven a la separación; DIARIO, una tinta', { rojo: colour.red.rgb, verde: colour.green.rgb, azul: colour.blue.rgb, gris: colour.gray.rgb, papel: colour.paper.rgb });

    // ── 2b · La separación, medida en luz ──
    // Lo ideal en un papel es el color de la cámara multiplicado por el del papel (el blanco es
    // papel). RISO: cada tinta de cada par, dada tal cual, sale sola y llena (sin velo de la otra).
    // CMYK: el gris medio sale neutro y con su tono; verde y azul guardan su croma hasta donde
    // llegan las tintas de offset (el azul de cobalto queda fuera de su gama: a tinta llena, cian
    // y magenta dan como mucho dos tercios de su croma). DIARIO: el gris sale con su luz.
    const truth = await page.evaluate(() => {
      const toLin = v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      const css = rgb => 'rgb(' + rgb.join(',') + ')';
      const dE = (p, q) => 100 * Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
      const riso = flipPress.PAIRS.flatMap((pair, i) => {
        PressKit.set({ pressPair: i });
        const paper = PressKit.light(PressKit.print(PressKit.field('#ffffff'), 'RISO'));
        return [['A', pair.a], ['B', pair.b]].map(([ink, colour]) => {
          const rgb = colour.map(v => Math.round(v * 255));
          const got = PressKit.light(PressKit.print(PressKit.field(css(rgb)), 'RISO'));
          const solid = rgb.map((v, c) => toLin(v / 255) * paper[c]);
          return { par: pair.id, tinta: ink, dE: +dE(PressKit.oklab(got), PressKit.oklab(solid)).toFixed(2) };
        });
      });
      PressKit.set({ pressPair: 0 });
      const judge = (rgb, variant) => {
        const paper = PressKit.light(PressKit.print(PressKit.field('#ffffff'), variant));
        const got = PressKit.light(PressKit.print(PressKit.field(css(rgb)), variant)), ideal = rgb.map((v, c) => toLin(v / 255) * paper[c]);
        const g = PressKit.oklab(got), w = PressKit.oklab(ideal), Y = v => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
        return { da: +(g[1] - w[1]).toFixed(4), db: +(g[2] - w[2]).toFixed(4), dL: +(g[0] - w[0]).toFixed(4), croma: +(Math.hypot(g[1], g[2]) / Math.hypot(w[1], w[2])).toFixed(3), ev: +Math.log2(Y(got) / Y(ideal)).toFixed(3) };
      };
      // Una tinta llena (el negro de DIARIO; en RISO, la oscura dada con su propio color): la fibra
      // del papel no levanta ningún píxel (ni un velo claro ni motas). En CMYK el negro rico lleva la
      // trama de cian, magenta y amarillo bajo el negro: esa textura es de la imprenta, no del papel.
      const black = (variant, colour) => { const c = PressKit.print(PressKit.field(colour), variant), d = c.getContext('2d').getImageData(72, 54, 576, 432).data, ys = [];
        for (let i = 0; i < d.length; i += 4) ys.push(0.2126 * PressKit.LIN[d[i]] + 0.7152 * PressKit.LIN[d[i + 1]] + 0.0722 * PressKit.LIN[d[i + 2]]);
        ys.sort((a, b) => a - b); const mean = ys.reduce((s, v) => s + v, 0) / ys.length; return +(ys[Math.floor(ys.length * 0.999)] / mean).toFixed(3); };
      return { riso, gris: judge([128, 128, 128], 'CMYK'), verde: judge([0, 180, 70], 'CMYK'), azul: judge([30, 80, 210], 'CMYK'), diario: judge([128, 128, 128], 'DIARIO'), negro: { DIARIO: black('DIARIO', '#000000'), RISO: black('RISO', css(flipPress.PAIRS[0].a.map(v => Math.round(v * 255)))) } };
    });
    for (const r of truth.riso) assert.ok(r.dE < 3.5, 'RISO: la tinta pura sale sola y llena: ' + JSON.stringify(r));
    assert.ok(Math.abs(truth.gris.da) < 0.008 && Math.abs(truth.gris.db) < 0.008, 'CMYK: el gris medio sale neutro sobre su papel: ' + JSON.stringify(truth.gris));
    assert.ok(Math.abs(truth.gris.dL) < 0.025, 'CMYK: el gris medio sale con su tono: ' + JSON.stringify(truth.gris));
    assert.ok(truth.verde.croma > 0.72, 'CMYK: el verde guarda su croma: ' + JSON.stringify(truth.verde));
    assert.ok(truth.azul.croma > 0.5, 'CMYK: el azul guarda su croma hasta el borde de la gama: ' + JSON.stringify(truth.azul));
    assert.ok(Math.abs(truth.diario.ev) < 0.4, 'DIARIO: el gris medio sale con su luz (en papel prensa el negro no llega a negro): ' + JSON.stringify(truth.diario));
    assert.ok(truth.negro.DIARIO < 1.3 && truth.negro.RISO < 1.3, 'el grano del papel no levanta la tinta llena: ' + JSON.stringify(truth.negro));
    step('separación en luz: tintas puras, gris neutro, croma', { riso: truth.riso.map(r => r.dE), gris: truth.gris, verde: truth.verde.croma, azul: truth.azul.croma, diario: truth.diario.ev, negro: truth.negro });

    // ── 3 · El punto ──
    const dot = await page.evaluate(() => {
      const gray = PressKit.field('#808080');
      const runs = [2, 6].map(size => { PressKit.set({ pressDot: size }); return PressKit.run(PressKit.print(gray, 'DIARIO')); });
      PressKit.set({ pressDot: 3 });
      const scene = PressKit.field(PressKit.scene, 1280, 960);
      const small = PressKit.print(scene, 'CMYK', { w: 720, h: 540 }), big = PressKit.print(scene, 'CMYK', { w: 1440, h: 1080, path: 'capture' });
      const again = PressKit.print(scene, 'CMYK', { w: 720, h: 540 });
      const a = small.getContext('2d').getImageData(0, 0, 720, 540).data, b = again.getContext('2d').getImageData(0, 0, 720, 540).data;
      let same = 0; for (let i = 0; i < a.length; i += 4) if (a[i] === b[i] && a[i + 1] === b[i + 1] && a[i + 2] === b[i + 2]) same++;
      return { runs, cells: [flipPress.cell(3, 'CMYK', 720), flipPress.cell(3, 'CMYK', 1440)], photo: PressKit.corr(PressKit.coarse(small, 180, 135), PressKit.coarse(big, 180, 135)), runSmall: PressKit.run(small), runBig: PressKit.run(big), same: same / (a.length / 4),
        faithful: PressKit.corr(PressKit.coarse(small), PressKit.coarse(scene)), state: flipPress.state() };
    });
    assert.ok(dot.runs[1] > dot.runs[0] * 1.5, 'PUNTO más alto, punto más grande: ' + dot.runs);
    assert.ok(Math.abs(dot.cells[1] / dot.cells[0] - 2) < 0.01, 'el punto es proporcional al ancho de la imagen');
    assert.ok(dot.photo > 0.9, 'la foto grande es el visor ampliado: ' + dot.photo);
    assert.ok(dot.runBig > dot.runSmall * 1.6, 'en la foto grande el punto mide el doble de píxeles: ' + dot.runSmall + ' → ' + dot.runBig);
    assert.equal(dot.same, 1, 'con la imagen quieta, dos cuadros son idénticos');
    assert.ok(dot.faithful > 0.85, 'la imagen impresa se parece a la escena: ' + dot.faithful);
    step('punto: sigue a la perilla, es proporcional y no baila', { tramos: dot.runs, foto: dot.photo, parecido: dot.faithful });

    // ── 4 · Registro y espejo ──
    const reg = await page.evaluate(() => {
      const edge = PressKit.field((g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#000'; g.fillRect(w * 0.4, 0, w * 0.2, h); });
      const fringe = value => { PressKit.set({ pressReg: value }); return PressKit.stats(PressKit.print(edge, 'CMYK')).vivid; };
      const out = { square: fringe(0), off: fringe(100) };
      PressKit.set({ pressReg: 0 });
      const scene = PressKit.field(PressKit.scene);
      out.mirror = PressKit.corr(PressKit.coarse(PressKit.print(scene, 'DIARIO', { mirror: true })), PressKit.coarse(PressKit.print(scene, 'DIARIO'), 48, 36, true));
      out.notSame = PressKit.corr(PressKit.coarse(PressKit.print(scene, 'DIARIO', { mirror: true })), PressKit.coarse(PressKit.print(scene, 'DIARIO')));
      return out;
    });
    // A registro solo queda el gris del propio borde, que se imprime con puntos de color.
    assert.ok(reg.square < 0.02, 'con las planchas a registro, un borde negro apenas tiene color: ' + reg.square);
    assert.ok(reg.off > reg.square * 2.5 && reg.off > reg.square + 0.015, 'descuadradas, asoman las tintas: ' + reg.square + ' → ' + reg.off);
    assert.ok(reg.mirror > 0.97 && reg.notSame < 0.9, 'el espejo es espejo: ' + reg.mirror + ' / ' + reg.notSame);
    step('registro y espejo', reg);

    // ── 5 · En la app: bandeja, consola y pantallita ──
    await page.evaluate(values => PressKit.set(values), DEFAULTS);
    await page.locator('#deckGroups [data-nav-open="digital"]').click();
    await page.locator('[data-nav-all]').click();
    const tile = page.locator('#navPicker[open] [data-nav-family="PRENSA"]');
    const thumb = await tile.locator('i').evaluate(n => getComputedStyle(n).backgroundImage);
    await tile.click();
    await page.waitForFunction(() => camFamily === 'PRENSA' && flipPress.state().mode === 'CMYK');
    await page.waitForTimeout(500);
    const live = await page.evaluate(() => ({ lcd: document.getElementById('lcdLook').textContent, stats: PressKit.stats(display), fps: camFpsTarget }));
    assert.match(live.lcd, /PRINT/i);
    assert.match(thumb, /look-PRENSA\.webp/);
    assert.ok(live.stats.vivid > 0.05, 'el visor está impreso a color: ' + JSON.stringify(live.stats));
    if (shots) await page.screenshot({ path: path.join(shots, 'prensa-cmyk.png') });
    await page.locator('#deckAdjust').click();
    await page.waitForFunction(() => flipConsole.state().open);
    const knobsOf = () => page.evaluate(() => flipConsole.state().knobs.filter(k => /^press/.test(k.id)).map(k => k.label));
    assert.deepEqual(await knobsOf(), ['PUNTO', 'TINTA', 'PAPEL', 'REGISTRO'], 'CMYK: cuatro perillas');
    const knob = page.locator('#palettes .cs-wheel:visible');
    const box = await knob.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2, { steps: 8 });
    const lcd = await page.evaluate(() => document.getElementById('lcdParam').textContent + ' ' + document.getElementById('lcdValue').textContent);
    await page.mouse.up();
    const turned = await page.evaluate(() => pressDotVal);
    assert.ok(turned > 3, 'girar PUNTO lo sube: ' + turned);
    assert.match(lcd, /^PUNTO /, 'la pantallita dice qué se mueve: ' + lcd);
    await page.keyboard.press('Escape');
    await page.evaluate(() => { camVariant = 'DIARIO'; _applyCamState(); flipConsole.sync && flipConsole.sync(); });
    await page.locator('#deckAdjust').click();
    await page.waitForFunction(() => flipConsole.state().open);
    assert.deepEqual(await knobsOf(), ['PUNTO', 'TINTA', 'PAPEL'], 'DIARIO: sin registro (una sola plancha)');
    await page.keyboard.press('Escape');
    await page.evaluate(() => { camVariant = 'RISO'; _applyCamState(); });
    await page.locator('#deckAdjust').click();
    await page.waitForFunction(() => flipConsole.state().open);
    assert.deepEqual(await knobsOf(), ['PUNTO', 'TINTA', 'PAPEL', 'REGISTRO', 'TINTAS'], 'RISO: además, el par de tintas');
    const pairs = await page.evaluate(() => { const seen = []; for (let i = 0; i < 4; i++) { PressKit.set({ pressPair: i }); seen.push(document.getElementById('vPressPair').textContent); } return seen; });
    assert.equal(new Set(pairs).size, 4, 'cuatro pares de tintas: ' + pairs);
    await page.keyboard.press('Escape');
    if (shots) { await page.waitForTimeout(400); await page.screenshot({ path: path.join(shots, 'prensa-riso.png') }); }
    step('bandeja, consola y pantallita', { pantallita: lcd, cadencia: live.fps, pares: pairs });

    // ── 6 · La foto sale como el visor ──
    await page.evaluate(() => { PressKit.set({ pressPair: 0, pressDot: 4 }); camVariant = 'CMYK'; _applyCamState(); });
    await page.waitForTimeout(600);
    const visor = await page.evaluate(() => PressKit.coarse(display, 64, 48));
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.locator('#deckShutter').click()]);
    const match = await page.evaluate(async ({ bytes, visor }) => {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(bytes), c => c.charCodeAt(0))], { type: 'image/jpeg' }));
      const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
      canvas.getContext('2d').drawImage(bitmap, 0, 0);
      return { corr: PressKit.corr(visor, PressKit.coarse(canvas, 64, 48)), size: [bitmap.width, bitmap.height], vivid: PressKit.stats(canvas).vivid };
    }, { bytes: fs.readFileSync(await download.path()).toString('base64'), visor });
    assert.ok(match.corr > 0.9 && match.vivid > 0.05, 'la foto coincide con el visor: ' + JSON.stringify(match));
    step('la foto sale como el visor', match);

    // ── 7 · Se conserva; la gráfica se suelta y vuelve; sin WebGL, punto a una tinta ──
    await page.evaluate(() => PressKit.set({ pressPaper: 80, pressReg: 40, pressPair: 2 }));
    await page.reload();
    await page.locator('#btnSplashOriginal').click();
    await page.waitForFunction(() => vid.videoWidth > 0, null, { timeout: 15000 });
    await page.waitForTimeout(600);
    const kept = await page.evaluate(() => ({ family: camFamily, variant: camVariant, dot: pressDotVal, paper: pressPaperVal, reg: pressRegVal, pair: pressPairVal, label: document.getElementById('vPressPair').textContent }));
    assert.deepEqual(kept, { family: 'PRENSA', variant: 'CMYK', dot: 4, paper: 80, reg: 40, pair: 2, label: 'VERDE·NARANJA' }, 'el ajuste se conserva');
    const back = await page.evaluate(async () => {
      flipPress.release();
      const released = flipPress.state().ready;
      await new Promise(resolve => setTimeout(resolve, 400));
      return { released, ready: flipPress.state().ready, vivid: PressKit.stats(display).vivid };
    });
    assert.ok(!back.released && back.ready && back.vivid > 0.05, 'la gráfica se suelta y se rehace sola: ' + JSON.stringify(back));
    const plain = await page.evaluate(async () => {
      const real = window.renderPress;
      window.renderPress = () => false;
      await new Promise(resolve => setTimeout(resolve, 500));
      const stats = PressKit.stats(display);
      const d = ctxD.getImageData(0, 0, display.width, display.height).data, colours = new Set();
      for (let i = 0; i < d.length; i += 16) colours.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
      window.renderPress = real;
      return { vivid: stats.vivid, colours: colours.size, trama: dsiTramaVal };
    });
    // (el motor de DSi: papel, tinta y lo que añade su rejilla; la impresión en gráfica tiene miles de tonos)
    assert.ok(plain.colours <= 8, 'sin WebGL queda el punto a una tinta: ' + JSON.stringify(plain));
    step('se conserva; la gráfica vuelve; sin WebGL, punto a una tinta', { ...kept, sinGrafica: plain.colours + ' colores' });

    // Cadencia del visor vertical, con el reloj real y la cámara simulada a 30 cuadros/s.
    await page.evaluate(() => applyCamAspect(9, 16));
    await page.waitForFunction(() => !cameraRequest && vid.videoWidth > 0);
    for (const variant of ['CMYK', 'ENGR']) {
      const papelAntes = await page.evaluate(() => flipPapel.state().frames);
      await pickCamera(page, 'PRENSA', variant);
      if (variant === 'ENGR') {
        await page.waitForFunction(n => flipPapel.state().frames > n, papelAntes, { timeout: 12000 });
      } else {
        await page.waitForFunction(() => flipPress.state().mode === 'CMYK' && flipPress.state().ready);
      }
      const ritmo = await page.evaluate(() => new Promise(done => {
        const original = _renderCamEngineFrame, inicio = performance.now();
        const papel = flipPapel.state().frames;
        let cuadros = 0;
        _renderCamEngineFrame = function (source, w, h, ctx, mirror, options) {
          const result = original.apply(this, arguments);
          if (ctx.canvas === display && options?.path === 'preview') cuadros++;
          return result;
        };
        setTimeout(() => {
          _renderCamEngineFrame = original;
          done({ esperado: camFpsTarget, fps: +(cuadros * 1000 / (performance.now() - inicio)).toFixed(2),
            papel: flipPapel.state().frames - papel, cuadros });
        }, 4500);
      }));
      assert.equal(ritmo.esperado, 24, variant + ' declara 24 cuadros/s');
      assert.ok(ritmo.fps >= 20.4, variant + ' · al menos el 85 % de la cadencia en 9:16: ' + JSON.stringify(ritmo));
      if (variant === 'ENGR') assert.ok(ritmo.papel >= ritmo.cuadros * 0.98, 'el papel de CREMA entrega cuadros nuevos');
      step(variant + ' · cadencia real en 9:16', ritmo);
    }

    await page.evaluate(values => { PressKit.set(values); _setCamFamily('DSI'); }, { ...DEFAULTS, pressReg: 15 });
    assert.deepEqual(errors, [], 'sin errores de página');
    console.log('PRESS PASS');
  } finally { await browser.close(); }
})().catch(error => { console.error('PRESS FAIL\n', error); process.exit(1); });
