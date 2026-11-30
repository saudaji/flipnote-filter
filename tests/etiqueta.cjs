// ETIQUETA (EDIT · docs/etiqueta.js): gráficos de etiqueta de cinta de video de los 80 y 90, impresos
// como sello con el mismo papel viejo, tinta gastada, dentado y matasellos que los sellos de PRINT
// (FlipSello, en stamp.js). Se comprueba, medido en píxeles:
//   1 · la capa existe en EDIT (en la computadora): «+ CAPA ETIQUETA» la añade con su panel abierto; las teclas cambian la
//       plantilla y el papel, lo que se escribe llega a la etiqueta y se guarda (y vuelve al recargar)
//   2 · la estructura: mesa oscura en las esquinas, el papel claro, un agujero por diente a lo largo del
//       canto (con BORDE RECTO, ninguno), las franjas con sus colores donde la plantilla las pone, el
//       fondo NEGRO oscuro, el DESGASTE levanta la tinta (a 0 casi nada), el MATASELLOS solo cambia su
//       esquina, el desgaste muerde también la letra y las franjas (no solo el fondo), cada plantilla
//       (DIAGONAL, CURVA, ESCALÓN, SOL, HORIZONTE, ESPACIO, PRISMA) y formato pinta otra cosa
//   3 · quietud: sin foto, dos cuadros seguidos son idénticos; con foto, al cambiar la imagen solo
//       cambia lo de dentro de la ventana (el papel y el desgaste no se mueven); SOBRE LA IMAGEN, la mesa
//       deja ver la imagen
//   4 · la foto (tecla de toma de EDIT) sale a la medida de la fuente, con la etiqueta; el video también
//   5 · sin errores de página; y lo que cuesta un cuadro en esta máquina
//   FLIP_URL=http://127.0.0.1:8760 node tests/etiqueta.cjs [--shots carpeta]      (FLIP_ENGINE=webkit para Safari)
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { launch, openFlip, openModule, probe, saveDataUrl, ENGINE } = require('./lib/harness.cjs');

const at = process.argv.indexOf('--shots');
const shots = at >= 0 ? path.resolve(process.argv[at + 1]) : '';
if (shots) fs.mkdirSync(shots, { recursive: true });
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'flip-etiqueta-'));
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
// Con la sesión de la Mac bloqueada el WebKit de Playwright no acepta toques: ahí se manda el clic.
const tap = (page, selector) => ENGINE === 'webkit' ? page.locator(selector).first().dispatchEvent('click') : page.locator(selector).first().click();

// En la página: pinta etiquetas con semilla fija en lienzos propios y las mide.
const KIT = () => {
  window.EtqKit = {
    p(over) { return flipEtiqueta.clamp(Object.assign(flipEtiqueta.defaults(), { seed: 424242 }, over || {})); },
    paint(over, src, w = 1024, h = 768) {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      flipEtiqueta.render(src || null, c.getContext('2d'), EtqKit.p(over));
      return c;
    },
    luma(d, i) { return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; },
    mean(c, box) {
      const [x, y, w, h] = box.map(Math.round), d = c.getContext('2d').getImageData(x, y, Math.max(1, w), Math.max(1, h)).data;
      let s = 0; for (let i = 0; i < d.length; i += 4) s += EtqKit.luma(d, i);
      return s / (d.length / 4);
    },
    rgb(c, x, y, r = 2) {
      const d = c.getContext('2d').getImageData(Math.round(x - r), Math.round(y - r), 2 * r + 1, 2 * r + 1).data;
      const m = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) { m[0] += d[i]; m[1] += d[i + 1]; m[2] += d[i + 2]; }
      return m.map(v => v / (d.length / 4));
    },
    // Una escena de prueba (gradiente y un disco), para la foto dentro de la etiqueta.
    scene(hue) {
      const c = document.createElement('canvas'); c.width = 640; c.height = 480;
      const g = c.getContext('2d'), grad = g.createLinearGradient(0, 0, 640, 480);
      grad.addColorStop(0, `hsl(${hue},70%,30%)`); grad.addColorStop(1, `hsl(${hue + 120},70%,70%)`);
      g.fillStyle = grad; g.fillRect(0, 0, 640, 480);
      g.fillStyle = '#fff'; g.beginPath(); g.arc(320 + hue % 100, 240, 90, 0, 7); g.fill();
      return c;
    },
    small(c, w = 640) {
      const s = document.createElement('canvas'); s.width = w; s.height = Math.round(w * c.height / c.width);
      const g = s.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, s.width, s.height);
      return s.toDataURL('image/jpeg', 0.86);
    },
  };
};

(async () => {
  const browser = await launch();
  // (en la computadora: en el teléfono, ESTUDIO añade la etiqueta como pegatina que se toca y se mueve con
  //  los dedos —lo prueba estudio-tacto.cjs—; su panel de teclas, el que se mide aquí, es el de la computadora)
  const opened = await openFlip(browser, { boot: ENGINE !== 'webkit', desktop: true });
  const { context, page, errors } = opened;
  try {
    if (ENGINE === 'webkit') { await tap(page, '#btnSplashOriginal'); await page.waitForFunction(() => vid.videoWidth > 0, null, { timeout: 15000 }); }
    await page.evaluate(KIT);
    await page.evaluate(async () => { await document.fonts.ready; });
    const ready = await page.evaluate(() => ({ api: typeof flipEtiqueta === 'object', engine: !!(FLIP_STEP_ENGINES && FLIP_STEP_ENGINES.etiqueta), sello: typeof FlipSello === 'object' }));
    assert.deepEqual(ready, { api: true, engine: true, sello: true }, 'la etiqueta está cargada y registrada como capa');

    // ── 1 · La capa en EDIT, como la usa una persona ──
    if (ENGINE === 'webkit') { await tap(page, '#shellModule'); await tap(page, '#shellLauncher [data-module="edit"]'); } else await openModule(page, 'edit');
    await page.waitForFunction(() => typeof editRunning !== 'undefined' && editRunning, null, { timeout: 10000 });
    await page.evaluate(() => { editSteps.forEach(s => { s.on = false; }); });
    // (v136 · ESTUDIO al tacto: en el teléfono «+ CAPA ETIQUETA» vive en la hoja de «+», y la etiqueta nueva llega
    //  elegida, como pegatina sobre la imagen y a media medida, con sus mandos en AJUSTES. La prueba los abre y la
    //  pone en la mesa negra y entera, que es lo que mide desde siempre.)
    const movil = await page.evaluate(() => !!(window.flipEstudio && flipEstudio.estado().movil));
    if (movil) await tap(page, '#estudioMas');
    await tap(page, '#btnEditAddEtiqueta');
    await page.waitForFunction(() => editSteps.some(s => s.engine === 'etiqueta'), null, { timeout: 5000 });
    // (v137: la etiqueta nueva llega elegida con sus acciones pegadas; AJUSTES abre su hoja con sus mandos)
    if (movil) await tap(page, '#estudioAcciones [data-ac="ajustes"]');
    await page.waitForFunction(() => document.querySelector('.edit-etq-panel'), null, { timeout: 5000 });
    await tap(page, '.edit-etq-panel [data-etq="mesa"][data-val="NEGRA"]');
    await page.evaluate(() => { const s = editSteps.find(x => x.engine === 'etiqueta'); delete s.xf; window._editPersist(); });
    await tap(page, '.edit-etq-panel [data-etq="plantilla"][data-val="CURVA"]');
    await tap(page, '.edit-etq-panel [data-etq="papel"][data-val="NEGRO"]');
    const nameBox = page.locator('.edit-etq-panel input[data-etq-text="nombre"]');
    await nameBox.scrollIntoViewIfNeeded();
    await nameBox.fill('Lumenta');
    await page.waitForTimeout(700);
    const ui = await page.evaluate(() => {
      const s = editSteps.find(x => x.engine === 'etiqueta');
      const saved = JSON.parse(localStorage.getItem('flipSettings')).editPipeline.steps.find(x => x.engine === 'etiqueta');
      return { label: document.querySelector('#editLayersList .edit-layer-name:last-of-type') && [...document.querySelectorAll('#editLayersList .edit-layer-name')].map(e => e.textContent), plantilla: s.params.plantilla, papel: s.params.papel, nombre: s.params.nombre,
        saved: saved && { plantilla: saved.params.plantilla, nombre: saved.params.nombre }, canvas: [editCanvas.width, editCanvas.height] };
    });
    assert.ok(ui.label.includes('ETIQUETA'), 'la fila de la capa dice ETIQUETA: ' + ui.label);
    assert.deepEqual([ui.plantilla, ui.papel, ui.nombre], ['CURVA', 'NEGRO', 'Lumenta'], 'las teclas y el texto llegan a la capa');
    assert.deepEqual(ui.saved, { plantilla: 'CURVA', nombre: 'Lumenta' }, 'y se guardan');
    // la vista de EDIT pinta la etiqueta: mesa negra en las esquinas, el sello claro en su canto
    // (ESTUDIO la añade como pegatina chica sobre la imagen; aquí, con su mesa negra y en su sitio de siempre)
    await page.evaluate(() => { const s = editSteps.find(x => x.engine === 'etiqueta'); s.params = flipEtiqueta.clamp(Object.assign({}, s.params, { mesa: 'NEGRA' })); delete s.xf; window._editPersist(); });
    const view = await page.evaluate(async () => {
      await new Promise(r => setTimeout(r, 600));
      const w = editCanvas.width, h = editCanvas.height, R = flipEtiqueta.geometry(w, h, 'VERTICAL');
      return { corner: EtqKit.mean(editCanvas, [0, 0, w * 0.04, h * 0.04]), margin: EtqKit.mean(editCanvas, [R.x + R.w * 0.3, R.y + R.w * 0.025, R.w * 0.4, R.w * 0.012]), field: EtqKit.mean(editCanvas, [R.x + R.w * 0.6, R.y + R.h * 0.62, R.w * 0.05, R.h * 0.04]) };
    });
    assert.ok(view.corner < 30 && view.margin > 140, 'la vista de EDIT muestra la etiqueta sobre la mesa: ' + JSON.stringify(view));
    step('EDIT: «+ CAPA ETIQUETA», sus teclas y su texto llegan, se guardan y se ven', { ...ui, vista: view });

    // ── 2 · Estructura, medida ──
    const shape = await page.evaluate(() => {
      const r = {};
      const W = 1024, Hh = 768;
      // mesa, papel y dentado en las tres hechuras
      for (const formato of ['VERTICAL', 'CUADRADO', 'HORIZONTAL']) {
        const c = EtqKit.paint({ formato, matasellos: 'NO', desgaste: 0 }), d = c.getContext('2d').getImageData(0, 0, W, Hh).data;
        const R = flipEtiqueta.geometry(W, Hh, formato), u = Math.min(R.w, R.h) / 100;
        const o = FlipSello.outline(R, { u, seed: 424242, perf: true });
        let holes = 0, dark = false;
        for (let x = R.x + o.radius * 1.5; x < R.x + R.w - o.radius * 1.5; x++) {
          const isDark = EtqKit.luma(d, 4 * (Math.round(R.y + o.radius * 0.4) * W + Math.round(x))) < 70;
          if (isDark && !dark) holes++;
          dark = isDark;
        }
        const recto = EtqKit.paint({ formato, borde: 'RECTO', matasellos: 'NO', desgaste: 0 }), dr = recto.getContext('2d').getImageData(0, 0, W, Hh).data;
        let rectoHoles = 0; dark = false;
        for (let x = R.x + o.radius * 1.5; x < R.x + R.w - o.radius * 1.5; x++) {
          const isDark = EtqKit.luma(dr, 4 * (Math.round(R.y + o.radius * 0.4) * W + Math.round(x))) < 70;
          if (isDark && !dark) rectoHoles++;
          dark = isDark;
        }
        r[formato] = { corner: +EtqKit.mean(c, [0, 0, 20, 20]).toFixed(1), paper: +EtqKit.mean(c, [R.x + 2.2 * u, R.y + R.h * 0.4, 1.4 * u, R.h * 0.1]).toFixed(1), holes, teeth: o.nw, rectoHoles };
      }
      // las franjas: en DIAGONAL (vertical) cada banda tiene su color, medido a lo largo de su eje
      const cols = flipEtiqueta.paletas().ARCOIRIS.c.map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));
      const L = flipEtiqueta.layout('VERTICAL'), R = flipEtiqueta.geometry(W, Hh, 'VERTICAL');
      const diag = EtqKit.paint({ matasellos: 'NO', desgaste: 0 });
      const a = L.angulo * Math.PI / 180, bw = L.banda * R.w;
      r.bands = cols.map((c, k) => {
        // centro de la banda k, a la altura del 70 % del sello
        const nx = Math.sin(a), ny = Math.cos(a), ox = R.x + R.w * L.ancla[0] + nx * bw * (k + 0.5), oy = R.y + R.h * L.ancla[1] + ny * bw * (k + 0.5);
        const y = R.y + R.h * 0.7, t = (y - oy) / Math.sin(a), x = ox - Math.cos(a) * t;
        const got = EtqKit.rgb(diag, x, y, 3);
        return +Math.hypot(got[0] - c[0], got[1] - c[1], got[2] - c[2]).toFixed(1);
      });
      // el desgaste muerde la letra y las franjas (no solo el fondo): de la tinta del nombre y de la franja
      // del medio con desgaste 0, qué parte queda en papel con desgaste 70 (cantos comidos y motas dentro)
      {
        const a0 = EtqKit.paint({ matasellos: 'NO', desgaste: 0 }), a1 = EtqKit.paint({ matasellos: 'NO', desgaste: 70 });
        const lifted = (x, y, w, h) => {
          const d0 = a0.getContext('2d').getImageData(Math.round(x), Math.round(y), Math.round(w), Math.round(h)).data, d1 = a1.getContext('2d').getImageData(Math.round(x), Math.round(y), Math.round(w), Math.round(h)).data;
          let ink = 0, up = 0;
          for (let i = 0; i < d0.length; i += 4) {
            const l0 = EtqKit.luma(d0, i), far = Math.hypot(d0[i] - 236, d0[i + 1] - 224, d0[i + 2] - 199);
            if (far < 70) continue;
            ink++; if (EtqKit.luma(d1, i) > l0 + 40) up++;
          }
          return +(up / Math.max(1, ink)).toFixed(4);
        };
        const nameBase = R.y + R.h * L.nombre[1];
        const nx = Math.sin(a), ny = Math.cos(a), k = 2, ox = R.x + R.w * L.ancla[0] + nx * bw * (k + 0.5), oy = R.y + R.h * L.ancla[1] + ny * bw * (k + 0.5);
        const by = R.y + R.h * 0.7, bt = (by - oy) / Math.sin(a), bx = ox - Math.cos(a) * bt;
        r.bite = { nombre: lifted(R.x + R.w * 0.1, nameBase - R.h * 0.085, R.w * 0.6, R.h * 0.085), franja: lifted(bx - bw * 1.5, by - bw * 1.5, bw * 3, bw * 3) };
      }
      // fondo NEGRO: oscuro donde no hay letra ni franjas (con SOL, a la izquierda del sol, bajo las tiras)
      const negro = EtqKit.paint({ papel: 'NEGRO', plantilla: 'SOL', matasellos: 'NO', desgaste: 0 });
      r.negro = +EtqKit.mean(negro, [R.x + R.w * 0.11, R.y + R.h * 0.6, R.w * 0.16, R.h * 0.22]).toFixed(1);
      // desgaste: en ese mismo trozo de fondo negro, cuánto papel asoma con 0, 50 y 100
      const lifted = desgaste => {
        const c = EtqKit.paint({ papel: 'NEGRO', plantilla: 'SOL', matasellos: 'NO', desgaste });
        const d = c.getContext('2d').getImageData(Math.round(R.x + R.w * 0.11), Math.round(R.y + R.h * 0.6), Math.round(R.w * 0.16), Math.round(R.h * 0.22)).data;
        let n = 0; for (let i = 0; i < d.length; i += 4) if (EtqKit.luma(d, i) > 110) n++;
        return +(n / (d.length / 4)).toFixed(4);
      };
      r.wear = [lifted(0), lifted(50), lifted(100)];
      // matasellos: SÍ frente a NO, solo en la esquina de abajo a la derecha (arcos del formato vertical)
      const on = EtqKit.paint({ matasellos: 'SI' }), off = EtqKit.paint({ matasellos: 'NO' });
      const da = on.getContext('2d').getImageData(0, 0, W, Hh).data, db = off.getContext('2d').getImageData(0, 0, W, Hh).data;
      let changed = 0, outside = 0;
      for (let y = 0, i = 0; y < Hh; y++) for (let x = 0; x < W; x++, i += 4) {
        if (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]) < 24) continue;
        changed++;
        if (!(x > R.x + R.w * 0.55 && y > R.y + R.h * 0.68)) outside++;
      }
      r.post = { changed: +(changed / (W * Hh)).toFixed(4), outside };
      // cada plantilla y hechura pinta otra cosa
      const kinds = [];
      for (const plantilla of ['DIAGONAL', 'CURVA', 'ESCALON', 'SOL', 'HORIZONTE', 'ESPACIO', 'PRISMA']) for (const formato of ['VERTICAL', 'CUADRADO', 'HORIZONTAL'])
        kinds.push([plantilla + ' ' + formato, FlipKit.luma(EtqKit.paint({ plantilla, formato, matasellos: 'NO' }), null, [64, 48])]);
      let same = 0;
      for (let i = 0; i < kinds.length; i++) for (let j = i + 1; j < kinds.length; j++) if (FlipKit.correlation(kinds[i][1], kinds[j][1]) > 0.995) same++;
      r.distinct = { count: kinds.length, alike: same };
      return r;
    });
    for (const f of ['VERTICAL', 'CUADRADO', 'HORIZONTAL']) {
      const r = shape[f];
      assert.ok(r.corner < 25, f + ': las esquinas son mesa oscura ' + r.corner);
      assert.ok(r.paper > 170, f + ': el papel del margen es claro ' + r.paper);
      assert.ok(Math.abs(r.holes - (r.teeth - 1)) <= 1, f + ': un agujero por diente a lo largo del canto ' + JSON.stringify(r));
      assert.equal(r.rectoHoles, 0, f + ': con BORDE RECTO no hay agujeros');
    }
    shape.bands.forEach((d, k) => assert.ok(d < 60, 'la franja ' + (k + 1) + ' tiene su color (distancia ' + d + ')'));
    assert.ok(shape.negro < 70, 'el fondo NEGRO es tinta oscura: ' + shape.negro);
    assert.ok(shape.bite.nombre > 0.01 && shape.bite.franja > 0.01, 'el desgaste muerde la letra y las franjas: ' + JSON.stringify(shape.bite));
    assert.ok(shape.wear[0] < 0.004 && shape.wear[1] > shape.wear[0] && shape.wear[2] > shape.wear[0] + 0.01, 'el desgaste levanta la tinta del fondo: ' + shape.wear);
    assert.ok(shape.post.changed > 0.0005 && shape.post.outside < 40, 'el matasellos se ve, y solo en su esquina: ' + JSON.stringify(shape.post));
    assert.equal(shape.distinct.alike, 0, 'cada plantilla y formato pinta otra cosa: ' + JSON.stringify(shape.distinct));
    step('estructura: mesa, papel, dientes (y sin ellos en RECTO), franjas con su color, NEGRO, desgaste, matasellos, 21 composiciones', shape);

    // ── 3 · Quietud: el papel y el desgaste no hierven; la foto entra solo por su ventana ──
    const still = await page.evaluate(() => {
      const r = {};
      const W = 1024, Hh = 768, diff = (a, b) => { const da = a.getContext('2d').getImageData(0, 0, W, Hh).data, db = b.getContext('2d').getImageData(0, 0, W, Hh).data; let n = 0; for (let i = 0; i < da.length; i += 4) if (da[i] !== db[i] || da[i + 1] !== db[i + 1] || da[i + 2] !== db[i + 2]) n++; return n; };
      // sin foto: un cuadro y el siguiente, idénticos (en el mismo lienzo, como en EDIT)
      const c = document.createElement('canvas'); c.width = W; c.height = Hh; const ctx = c.getContext('2d'), p = EtqKit.p({});
      flipEtiqueta.render(null, ctx, p); const a = document.createElement('canvas'); a.width = W; a.height = Hh; a.getContext('2d').drawImage(c, 0, 0);
      flipEtiqueta.render(EtqKit.scene(40), ctx, p);
      r.sinFoto = diff(a, c);
      // con foto: al cambiar la imagen, lo de fuera de la ventana no se mueve
      for (const plantilla of ['SOL', 'DIAGONAL']) {
        const papel = plantilla === 'DIAGONAL' ? 'NEGRO' : 'CREMA', formato = plantilla === 'DIAGONAL' ? 'HORIZONTAL' : 'VERTICAL';
        const x = EtqKit.paint({ plantilla, papel, formato, foto: 'SI' }, EtqKit.scene(20)), y = EtqKit.paint({ plantilla, papel, formato, foto: 'SI' }, EtqKit.scene(200));
        const item = flipEtiqueta.build(W, Hh, EtqKit.p({ plantilla, papel, formato, foto: 'SI' })), B = item.window.box;
        const dx = x.getContext('2d').getImageData(0, 0, W, Hh).data, dy = y.getContext('2d').getImageData(0, 0, W, Hh).data;
        let inside = 0, outside = 0, inN = 0;
        for (let yy = 0, i = 0; yy < Hh; yy++) for (let xx = 0; xx < W; xx++, i += 4) {
          const changed = Math.abs(dx[i] - dy[i]) + Math.abs(dx[i + 1] - dy[i + 1]) + Math.abs(dx[i + 2] - dy[i + 2]) > 30;
          const isIn = xx >= B.x - 2 && xx <= B.x + B.w + 2 && yy >= B.y - 2 && yy <= B.y + B.h + 2;
          if (isIn) { inN++; if (changed) inside++; } else if (changed) outside++;
        }
        r[plantilla] = { dentro: +(inside / inN).toFixed(3), fuera: outside };
        FlipSello.cache && item.over && (item.over.width = item.patina.width = 0);
      }
      // SOBRE LA IMAGEN: las esquinas son la imagen (clara en la esquina de abajo a la derecha de la escena)
      const sticker = EtqKit.paint({ mesa: 'IMAGEN' }, EtqKit.scene(30));
      r.sobre = +EtqKit.mean(sticker, [W - 24, Hh - 24, 20, 20]).toFixed(1);
      return r;
    });
    assert.equal(still.sinFoto, 0, 'sin foto, la etiqueta no cambia de un cuadro a otro');
    for (const k of ['SOL', 'DIAGONAL']) {
      assert.ok(still[k].dentro > 0.2, k + ': la foto se ve en su ventana ' + JSON.stringify(still[k]));
      assert.ok(still[k].fuera < 60, k + ': fuera de la ventana nada se mueve ' + JSON.stringify(still[k]));
    }
    assert.ok(still.sobre > 60, 'SOBRE LA IMAGEN, la imagen queda alrededor: ' + still.sobre);
    step('quietud: sin foto no cambia nada; con foto solo cambia su ventana; sobre la imagen la deja ver', still);

    // ── 4 · Foto y video desde EDIT ──
    await page.evaluate(() => {
      const s = editSteps.find(x => x.engine === 'etiqueta');
      s.params = flipEtiqueta.clamp(Object.assign({}, s.params, { plantilla: 'DIAGONAL', papel: 'CREMA', foto: 'NO', mesa: 'NEGRA' }));
      window._editPersist();
    });
    await page.waitForTimeout(500);
    const download = async (action, name) => {
      const [file] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), action()]);
      const target = path.join(out, name + path.extname(file.suggestedFilename()));
      await file.saveAs(target);
      return target;
    };
    const look = file => page.evaluate(async ({ b64, mime }) => {
      const bm = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: mime }));
      const c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height; c.getContext('2d').drawImage(bm, 0, 0);
      const R = flipEtiqueta.geometry(bm.width, bm.height, 'VERTICAL');
      return { w: bm.width, h: bm.height, corner: +EtqKit.mean(c, [0, 0, bm.width * 0.03, bm.height * 0.03]).toFixed(1), name: +EtqKit.mean(c, [R.x + R.w * 0.3, R.y + R.w * 0.025, R.w * 0.4, R.w * 0.012]).toFixed(1) };
    }, { b64: fs.readFileSync(file).toString('base64'), mime: /\.png$/.test(file) ? 'image/png' : 'image/jpeg' });
    const nat = await page.evaluate(() => _editSourceDims());
    const photo = await look(await download(() => tap(page, '#deckShutter'), 'etiqueta-foto'));
    const k = Math.min(1, 4096 / Math.max(nat.w, nat.h)), even = n => Math.max(2, Math.round(n / 2) * 2);
    assert.deepEqual([photo.w, photo.h], [even(nat.w * k), even(nat.h * k)], 'la foto sale a la medida de la fuente');
    assert.ok(photo.corner < 30 && photo.name > 140, 'y lleva la etiqueta sobre la mesa: ' + JSON.stringify(photo));
    await tap(page, '#deckModeSwitch');
    await page.waitForTimeout(300);
    await tap(page, '#deckShutter');
    await page.waitForFunction(() => _editRecDims && editCanvas.width === _editRecDims.w, null, { timeout: 10000 });
    await page.waitForTimeout(2200);
    const clip = await download(() => tap(page, '#deckShutter'), 'etiqueta-video');
    const info = probe(clip), v = info.streams.find(s => s.codec_type === 'video');
    assert.ok(v && v.width > 0 && +v.nb_read_frames > 10, 'el video sale con cuadros: ' + JSON.stringify(v));
    await page.waitForFunction(() => !_editRecDims, null, { timeout: 10000 });
    await tap(page, '#deckModeSwitch');
    step('foto y video desde EDIT', { foto: photo, video: { w: v.width, h: v.height, cuadros: +v.nb_read_frames, s: +(+info.format.duration).toFixed(2) } });

    // ── 5 · Recargar: la capa y su texto vuelven ──
    await page.reload();
    if (ENGINE === 'webkit') await tap(page, '#btnSplashOriginal'); else await page.locator('#btnSplashOriginal').click();
    await page.waitForFunction(() => typeof editSteps !== 'undefined' && editSteps.some(s => s.engine === 'etiqueta'), null, { timeout: 15000 });
    const back = await page.evaluate(() => { const s = editSteps.find(x => x.engine === 'etiqueta'); return { nombre: s.params.nombre, papel: s.params.papel }; });
    assert.deepEqual(back, { nombre: 'Lumenta', papel: 'CREMA' }, 'al recargar vuelve la capa con su texto');
    step('al recargar, la capa vuelve con lo escrito', back);

    // ── Costo y evidencia ──
    await page.evaluate(KIT);
    const cost = await page.evaluate(() => {
      const med = a => { a.sort((x, y) => x - y); return +a[a.length >> 1].toFixed(2); };
      const c = document.createElement('canvas'); c.width = 1024; c.height = 768; const ctx = c.getContext('2d');
      flipEtiqueta.release();
      const src = EtqKit.scene(60), p = EtqKit.p({ plantilla: 'SOL', foto: 'SI' });
      let t0 = performance.now(); flipEtiqueta.render(src, ctx, p); ctx.getImageData(0, 0, 1, 1);
      const build = +(performance.now() - t0).toFixed(1), ms = [];
      for (let i = 0; i < 24; i++) { t0 = performance.now(); flipEtiqueta.render(src, ctx, p); ctx.getImageData(0, 0, 1, 1); ms.push(performance.now() - t0); }
      return { 'armar (una vez)': build, 'cuadro con foto': med(ms) };
    });
    step('ms por cuadro en esta máquina (no un teléfono), 1024 × 768', cost);
    if (shots) {
      const pics = await page.evaluate(() => [
        ['etiqueta-1-diagonal', {}],
        ['etiqueta-2-curva-negro', { plantilla: 'CURVA', papel: 'NEGRO', paleta: 'ATARDECER', nombre: 'Solenta', numero: 'T-180' }],
        ['etiqueta-3-sol-cuadrado', { plantilla: 'SOL', formato: 'CUADRADO', paleta: 'ATARDECER', nombre: 'Aurora', numero: 'E-240' }],
        ['etiqueta-4-horizonte', { plantilla: 'HORIZONTE', paleta: 'ATARDECER', nombre: 'Valle', numero: 'T-120' }],
        ['etiqueta-5-escalon-negro', { plantilla: 'ESCALON', papel: 'NEGRO', paleta: 'NEON', nombre: 'Nocturna', numero: 'T-180' }],
        ['etiqueta-6-horizontal-negro', { formato: 'HORIZONTAL', papel: 'NEGRO', paleta: 'MAR', nombre: 'Marea', numero: 'V-240' }],
        ['etiqueta-7-espacio-vertical', { plantilla: 'ESPACIO', nombre: 'Cosmos', numero: 'V-240' }],
        ['etiqueta-8-espacio-horizontal', { plantilla: 'ESPACIO', formato: 'HORIZONTAL', paleta: 'NEON', nombre: 'Órbita', numero: 'T-180' }],
        ['etiqueta-9-prisma', { plantilla: 'PRISMA', nombre: 'Prisma', numero: 'T-60' }],
      ].map(([n, o]) => [n, EtqKit.small(EtqKit.paint(o), 1024)]));
      for (const [n, url] of pics) saveDataUrl(path.join(shots, n + '.jpg'), url);
      step('capturas en ' + shots);
    }
    assert.deepEqual(errors, [], 'sin errores de página');
    console.log('PASS · etiqueta (' + ENGINE + ')');
  } finally {
    await context.close();
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
