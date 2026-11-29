// TEXTURAS · ESCÁNER: el teléfono como escáner de texturas (docs/escaner.js), la biblioteca de texturas
// (docs/texturas.js) y sus dos usos: CLON (cuando la referencia trae una textura parecida) y ESTUDIO
// (la capa TEXTURA). Se prueba con superficies sintéticas de las que se sabe la verdad
// (tests/lib/texturas-escenas.js): un rectángulo con textura, inclinado y proyectado con una cámara de
// verdad, con la luz de un lado y la sombra del teléfono, sobre una mesa. Lo que tiene que seguir siendo verdad:
//   · DE FRENTE: encuentra la superficie (esquinas a menos de un 1,2 % de las de verdad), la endereza a
//     su proporción real (a menos de un 4 %) y lo que sale casa con la textura limpia (correlación del
//     detalle > 0,7; el recorte sin enderezar no pasa de 0,35);
//   · LUZ PAREJA: un papel liso con un lado claro, otro oscuro y la sombra sale parejo (la variación de
//     la luz baja más de cinco veces);
//   · SIN COSTURA: la tesela repetida no tiene salto en su borde (el salto a través del borde es como el
//     de dos vecinos del interior), y el recorte tal cual sí lo tendría;
//   · SIN SUPERFICIE: si la textura llena el cuadro (una pared), la zona es el cuadro entero;
//   · LA BIBLIOTECA guarda, lista, da la imagen a un tamaño, renombra, borra y avisa; y parecida()
//     encuentra la textura correcta entre varias aunque la segunda foto sea de otro ángulo, con otra luz
//     y a otra distancia; y no inventa una que no está;
//   · EN LA APP: la cámara ESCÁNER enseña la superficie enderezada y la mirilla; al disparar la textura
//     entra a la biblioteca (y la foto sale); la tira y la galería la enseñan; ESTUDIO la recibe como capa;
//   · CLON sin biblioteca (o sin parecido) sale idéntico; con una textura parecida la usa como su grano,
//     lo enseña en una ficha que la quita, y no confunde una trama de semitono con una tela.
//   FLIP_URL=http://127.0.0.1:8760 node tests/texturas.cjs
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launch, openFlip, pickCamera, saveDataUrl, ENGINE } = require('./lib/harness.cjs');
const ESC = path.join(__dirname, 'lib', 'texturas-escenas.js');
const REFS = path.join(__dirname, 'lib', 'clon-refs.js');
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
// Las hojas de evidencia van a la carpeta de evidencia si existe (no al repositorio).
const EVID = process.env.TEXTURAS_EVIDENCIA || path.join(__dirname, '..', '..', 'alpha2-evidence', 'v135', 'texturas');
const shots = fs.existsSync(path.dirname(EVID)) ? (fs.mkdirSync(EVID, { recursive: true }), EVID) : null;
const tag = ENGINE === 'webkit' ? '-webkit' : '';

// Vistas: A (la que se guarda) y B (otra foto de la misma superficie: otro ángulo, otra luz, más lejos).
const VISTA_A = { aspecto: 1.25, cabeceo: 28, guinada: 12, giro: 6, tam: 1.1, repite: 3 };
const VISTA_B = { aspecto: 1.1, cabeceo: -20, guinada: -15, giro: -9, tam: 1.0, repite: 4, luz: 0.4, sombra: 0.2 };

// Medidas dentro de la página: correlación del detalle con la verdad y la luz que queda.
const KIT = () => {
  window.TK = {
    // la textura limpia en la geometría del rectángulo (con el 2,5 % de margen que toma el escáner)
    verdad(o, W, Hh, m) {
      const tc = document.createElement('canvas'); tc.width = W; tc.height = Hh; const tx = tc.getContext('2d', { willReadFrequently: true });
      const T = texEscenas.textura(o.tex, 512), pat = tx.createPattern(T, 'repeat');
      const su = (1 - 2 * m) * o.repite * 512 / W, sv = (1 - 2 * m) * o.repite * 512 / o.aspecto / Hh;
      tx.imageSmoothingEnabled = true;
      tx.setTransform(1 / su, 0, 0, 1 / sv, -m * o.repite * 512 / su, -m * o.repite * 512 / o.aspecto / sv);
      tx.fillStyle = pat; tx.fillRect(-W * su, -Hh * sv, 4 * W * su, 4 * Hh * sv); tx.setTransform(1, 0, 0, 1, 0, 0);
      return tc;
    },
    lum(cv, W, Hh) { const c = document.createElement('canvas'); c.width = W; c.height = Hh; const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingEnabled = true; try { x.imageSmoothingQuality = 'high'; } catch (_) {} x.drawImage(cv, 0, 0, W, Hh); const d = x.getImageData(0, 0, W, Hh).data, L = new Float32Array(W * Hh); for (let i = 0; i < L.length; i++) L[i] = d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114; return L; },
    box(a, W, Hh, R) { const o = new Float32Array(a.length); for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) { let s = 0, n = 0; for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= Hh) continue; s += a[Y * W + X]; n++; } o[y * W + x] = s / n; } return o; },
    // correlación del detalle (pasa banda), la mejor con un corrimiento de hasta 4 puntos
    ncc(cv, truth, W, Hh) {
      const bp = a => { const lo = TK.box(a, W, Hh, 1), hi = TK.box(a, W, Hh, 6); return lo.map((v, i) => v - hi[i]); };
      const A = bp(TK.lum(cv, W, Hh)), B = bp(TK.lum(truth, W, Hh));
      let best = -1;
      for (let sy = -4; sy <= 4; sy++) for (let sx = -4; sx <= 4; sx++) { let ab = 0, aa = 0, bb = 0; for (let y = 10; y < Hh - 10; y++) for (let x = 10; x < W - 10; x++) { const a = A[y * W + x], b = B[(y + sy) * W + x + sx]; ab += a * b; aa += a * a; bb += b * b; } best = Math.max(best, ab / Math.sqrt(aa * bb)); }
      return +best.toFixed(3);
    },
    // variación de la luz: el coeficiente de variación de la imagen en 8 × 8 casillas
    cv(cv) { const c = document.createElement('canvas'); c.width = c.height = 8; const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingEnabled = true; try { x.imageSmoothingQuality = 'high'; } catch (_) {} x.drawImage(cv, 0, 0, 8, 8); const d = x.getImageData(0, 0, 8, 8).data, a = []; for (let i = 0; i < 64; i++) a.push(d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114); const m = a.reduce((p, q) => p + q) / 64; return +(Math.sqrt(a.reduce((p, q) => p + (q - m) ** 2, 0) / 64) / m).toFixed(4); },
    std(cv) { const L = TK.lum(cv, Math.min(cv.width, 320), Math.round(Math.min(cv.width, 320) * cv.height / cv.width)); let s = 0, q = 0; for (const v of L) { s += v; q += v * v; } const m = s / L.length; return Math.sqrt(Math.max(0, q / L.length - m * m)); },
    // hoja «antes / escaneada / repetida 3 × 3»
    hoja(antes, rect, tile, alto) {
      const H2 = alto || 300, W1 = Math.round(H2 * antes.width / antes.height), W2 = Math.round(H2 * rect.width / rect.height), W3 = H2, gap = 10;
      const sh = document.createElement('canvas'); sh.width = W1 + W2 + W3 + 2 * gap; sh.height = H2; const x = sh.getContext('2d');
      x.fillStyle = '#16171a'; x.fillRect(0, 0, sh.width, sh.height);
      x.imageSmoothingEnabled = true; try { x.imageSmoothingQuality = 'high'; } catch (_) {}
      x.drawImage(antes, 0, 0, W1, H2); x.drawImage(rect, W1 + gap, 0, W2, H2);
      const k = (W3 / 3) / tile.width, pat = x.createPattern(tile, 'repeat');
      x.save(); x.beginPath(); x.rect(W1 + W2 + 2 * gap, 0, W3, H2); x.clip(); x.translate(W1 + W2 + 2 * gap, 0); x.scale(k, k); x.fillStyle = pat; x.fillRect(0, 0, W3 / k, H2 / k); x.restore();
      return sh.toDataURL('image/jpeg', 0.84);
    },
    blobUrl: blob => new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob); }),
  };
};

(async () => {
  const browser = await launch();
  try {
    const { page, errors, context } = await openFlip(browser, { sceneCamera: { scene: 'roomLit', w: 720, h: 1280, fps: 30 } });
    await page.addScriptTag({ path: ESC });
    await page.addScriptTag({ path: REFS });
    await page.evaluate(KIT);
    assert.ok(await page.evaluate(() => !!(window.flipEscaner && window.flipTexturas && window.renderEscaner && CAM_FAMILIES.ESCANER)), 'ESCÁNER y la biblioteca cargan y la cámara está registrada');

    // ── 1 · De frente y con la luz pareja ──
    const motor = await page.evaluate(([A]) => {
      const out = {};
      // papel liso: la luz sola
      const liso = texEscenas.vista(1280, 960, { tex: 'liso', ...A, aspecto: 1.3 });
      const conLuz = flipEscaner.escanear(liso.canvas), sinLuz = flipEscaner.escanear(liso.canvas, { luz: 0 });
      out.liso = { antes: TK.cv(sinLuz.rect), despues: TK.cv(conLuz.rect), err: Math.max(...conLuz.quad.map((v, i) => Math.abs(v - liso.quad[i]))) };
      for (const tex of ['tela', 'grano', 'puntos', 'veta']) {
        const o = { tex, ...A }, v = texEscenas.vista(1280, 960, o), t0 = performance.now(), r = flipEscaner.escanear(v.canvas), ms = performance.now() - t0;
        const W = 320, Hh = Math.round(320 * r.rect.height / r.rect.width), truth = TK.verdad(o, W, Hh, 0.025);
        // el recorte sin enderezar: la caja que encierra la superficie, tal cual
        const xs = v.quad.filter((_, i) => i % 2 === 0), ys = v.quad.filter((_, i) => i % 2 === 1), bx = Math.min(...xs) * 1280, by = Math.min(...ys) * 960, bw = (Math.max(...xs) - Math.min(...xs)) * 1280, bh = (Math.max(...ys) - Math.min(...ys)) * 960;
        const raw = document.createElement('canvas'); raw.width = Math.round(bw); raw.height = Math.round(bh); raw.getContext('2d').drawImage(v.canvas, bx, by, bw, bh, 0, 0, raw.width, raw.height);
        out[tex] = {
          found: r.found, afinada: r.afinada, err: +Math.max(...r.quad.map((q, i) => Math.abs(q - v.quad[i]))).toFixed(4), aspecto: r.aspecto, verdad: o.aspecto,
          ncc: TK.ncc(r.rect, truth, W, Hh), nccCrudo: TK.ncc(raw, truth, W, Hh), costura: r.costura, periodo: r.periodo, ms: Math.round(ms), tam: [r.rect.width, r.rect.height], tesela: [r.tesela.width, r.tesela.height],
          hoja: TK.hoja(v.canvas, r.rect, r.tesela),
        };
      }
      // una madera con su filo derecho a oscuras sobre una mesa del mismo tono (como en el visor de un
      // teléfono en vertical: el cuadro de 720 × 1280 recortado a 4:3): el filo solo se ve por la textura
      const oscura = { tex: 'veta', aspecto: 1.0, cabeceo: 22, guinada: -8, giro: 4, tam: 0.8, z: 2.2, repite: 2 }, vo = texEscenas.vista(720, 1280, oscura);
      const recorte = document.createElement('canvas'); recorte.width = 720; recorte.height = 540; recorte.getContext('2d').drawImage(vo.canvas, 0, 370, 720, 540, 0, 0, 720, 540);
      const ro = flipEscaner.escanear(recorte), verdadO = vo.quad.map((q, i) => i % 2 ? (q * 1280 - 370) / 540 : q);
      out.oscura = { found: ro.found, porTextura: !!(ro.deteccion && ro.deteccion.textura), err: +Math.max(...ro.quad.map((q, i) => Math.abs(q - verdadO[i]))).toFixed(4), hoja: TK.hoja(recorte, ro.rect, ro.tesela) };
      // la textura llena el cuadro: no hay bordes de superficie
      const lleno = texEscenas.vista(1280, 960, { tex: 'grano', lleno: true, repite: 3, aspecto: 1 }), rl = flipEscaner.escanear(lleno.canvas);
      out.lleno = { found: rl.found, quad: rl.quad, w: rl.rect.width, h: rl.rect.height };
      return out;
    }, [VISTA_A]);
    assert.ok(motor.liso.err < 0.012, 'encuentra el papel liso: ' + motor.liso.err);
    assert.ok(motor.liso.antes > 0.08 && motor.liso.despues < motor.liso.antes / 5, 'la luz despareja sale pareja (variación ' + motor.liso.antes + ' → ' + motor.liso.despues + ')');
    step('luz pareja', { antes: motor.liso.antes, despues: motor.liso.despues, veces: +(motor.liso.antes / motor.liso.despues).toFixed(1) });
    for (const tex of ['tela', 'grano', 'puntos']) {
      const m = motor[tex];
      assert.ok(m.found && m.err < 0.012, tex + ': encuentra la superficie (error de esquina ' + m.err + ')');
      assert.ok(Math.abs(m.aspecto / m.verdad - 1) < 0.04, tex + ': su proporción real ' + m.verdad + ', midió ' + m.aspecto);
      assert.ok(m.ncc > 0.7 && m.nccCrudo < 0.35, tex + ': sale de frente (correlación con la textura limpia ' + m.ncc + '; sin enderezar ' + m.nccCrudo + ')');
      assert.ok(m.costura.tesela.salto < 1.3 && m.costura.tesela.franja < 1.6, tex + ': la tesela no tiene costura: ' + JSON.stringify(m.costura.tesela));
      assert.ok(m.costura.cruda.salto > 1.8, tex + ': (y el recorte tal cual sí la tendría: ' + m.costura.cruda.salto + ')');
    }
    // (la veta, con el borde derecho a oscuras sobre una mesa del mismo tono, es el caso difícil: se pide menos)
    assert.ok(motor.veta.found && motor.veta.err < 0.02 && motor.veta.ncc > 0.45 && motor.veta.costura.tesela.salto < 1.3, 'veta: ' + JSON.stringify({ err: motor.veta.err, ncc: motor.veta.ncc, costura: motor.veta.costura.tesela }));
    // (con menos precisión: el borde de textura sale emborronado; en Chromium ~3 %, con el motor de Safari ~8 %)
    assert.ok(motor.oscura.found && motor.oscura.porTextura && motor.oscura.err < 0.09, 'un filo oscuro contra una mesa oscura se encuentra por la textura: ' + JSON.stringify({ ...motor.oscura, hoja: undefined }));
    if (shots) saveDataUrl(path.join(shots, 'hoja-veta-oscura' + tag + '.jpg'), motor.oscura.hoja);
    assert.ok(!motor.lleno.found && Math.abs(motor.lleno.quad[0] - 0.03) < 0.01 && Math.abs(motor.lleno.quad[4] - 0.97) < 0.01, 'si la textura llena el cuadro, la zona es el cuadro entero: ' + JSON.stringify(motor.lleno));
    step('de frente, a su proporción y sin costura', Object.fromEntries(['tela', 'grano', 'puntos', 'veta'].map(t => [t, { esquina: motor[t].err, prop: motor[t].aspecto + '/' + motor[t].verdad, ncc: motor[t].ncc + ' (crudo ' + motor[t].nccCrudo + ')', costura: motor[t].costura.tesela.salto + ' (cruda ' + motor[t].costura.cruda.salto + ')', ms: motor[t].ms }]).concat([['vetaOscura', { esquina: motor.oscura.err, porTextura: motor.oscura.porTextura }]])));
    if (shots) for (const tex of ['tela', 'grano', 'puntos', 'veta']) saveDataUrl(path.join(shots, 'hoja-' + tex + tag + '.jpg'), motor[tex].hoja);

    // ── 2 · La biblioteca ──
    const lib = await page.evaluate(async ([A, B]) => {
      const out = { eventos: [] };
      addEventListener('flip-texturas', e => out.eventos.push(e.detail.tipo));
      out.vacia = (await flipTexturas.list()).length;
      const ids = {};
      for (const tex of ['tela', 'veta', 'grano', 'puntos']) {
        const r = flipEscaner.escanear(texEscenas.vista(1280, 960, { tex, ...A }).canvas);
        ids[tex] = await flipTexturas.add({ blob: await flipTexturas.encode(r.tesela), cruda: await flipTexturas.encode(r.rect), continua: true, rasgos: r.rasgos });
      }
      const list = await flipTexturas.list();
      out.lista = list.map(c => ({ id: c.id, nombre: c.nombre, w: c.w, h: c.h, continua: c.continua, rasgos: !!c.rasgos, thumb: c.thumb.length > 100 }));
      const full = await flipTexturas.get(ids.tela);
      out.get = { tipo: full.blob.type, cruda: full.cruda && full.cruda.type, size: full.blob.size };
      const bm = await flipTexturas.bitmap(ids.veta, 256);
      out.bitmap = [bm.width, bm.height];
      out.bitmapCache = (await flipTexturas.bitmap(ids.veta, 256)) === bm;
      out.renombre = await flipTexturas.rename(ids.grano, 'cemento del patio');
      out.trasRenombre = (await flipTexturas.list()).find(c => c.id === ids.grano).nombre;
      // parecida: otra foto (otro ángulo, otra luz, más lejos) de cada una
      out.parecida = {};
      for (const tex of ['tela', 'veta', 'grano', 'puntos', 'ladrillo']) {
        const r = flipEscaner.escanear(texEscenas.vista(1280, 960, { tex, ...B }).canvas), m = await flipTexturas.parecida(r.rasgos);
        out.parecida[tex] = m ? { id: m.id, d: m.distancia, bien: m.id === ids[tex] } : null;
      }
      await flipTexturas.remove(ids.puntos);
      out.trasBorrar = (await flipTexturas.list()).map(c => c.id);
      out.ids = ids;
      return out;
    }, [VISTA_A, VISTA_B]);
    assert.equal(lib.vacia, 0, 'la biblioteca empieza vacía');
    assert.equal(lib.lista.length, 4, 'guarda cuatro');
    assert.deepEqual(lib.lista.map(c => c.id), [lib.ids.puntos, lib.ids.grano, lib.ids.veta, lib.ids.tela], 'la más nueva primero');
    assert.ok(lib.lista.every(c => c.continua && c.rasgos && c.thumb && c.w > 200 && c.h > 150 && /^[A-Z]+ \d+$/.test(c.nombre)), 'cada una con su tamaño, sus rasgos, su miniatura y un nombre: ' + JSON.stringify(lib.lista));
    assert.ok(/^image\/(webp|png)$/.test(lib.get.tipo) && /^image\/(webp|png)$/.test(lib.get.cruda) && lib.get.size > 1000, 'la tesela y el recorte se guardan como imagen: ' + JSON.stringify(lib.get));
    assert.ok(Math.max(...lib.bitmap) === 256 && lib.bitmapCache, 'bitmap(id, 256) da la tesela a ese lado (y la segunda vez, la misma): ' + lib.bitmap);
    assert.equal(lib.trasRenombre, 'CEMENTO DEL PATIO', 'renombra');
    for (const tex of ['tela', 'veta', 'grano', 'puntos']) assert.ok(lib.parecida[tex] && lib.parecida[tex].bien, 'parecida() encuentra ' + tex + ' en otra foto: ' + JSON.stringify(lib.parecida[tex]));
    assert.equal(lib.parecida.ladrillo, null, 'y no inventa una que no está (ladrillo): ' + JSON.stringify(lib.parecida.ladrillo));
    assert.ok(!lib.trasBorrar.includes(lib.ids.puntos) && lib.trasBorrar.length === 3, 'borra');
    assert.deepEqual(lib.eventos, ['add', 'add', 'add', 'add', 'rename', 'remove'], 'avisa cada cambio (flip-texturas)');
    step('la biblioteca guarda, lista, da, renombra, borra, avisa y encuentra la parecida', { nombres: lib.lista.map(c => c.nombre), parecida: Object.fromEntries(Object.entries(lib.parecida).map(([k, v]) => [k, v ? v.d : null])) });
    // exportar: el archivo sale por la vía normal
    const [descarga] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.evaluate(id => flipTexturas.exportar(id), lib.ids.tela)]);
    assert.ok(/^flip_textura_.*\.(webp|png)$/.test(descarga.suggestedFilename()), 'GUARDAR saca la textura como archivo: ' + descarga.suggestedFilename());
    step('exporta la textura', { archivo: descarga.suggestedFilename() });

    // ── 3 · En la app: la cámara ESCÁNER ──
    await page.evaluate(() => { texEscenas.instalar(); Object.assign(window.__flipSceneCamera, { scene: 'superficie', freeze: 0, options: { tex: 'tela', aspecto: 1.25, cabeceo: 26, guinada: 10, giro: 5, tam: 0.75, z: 2.2, repite: 3 } }); });
    await pickCamera(page, 'ESCANER');
    await page.waitForFunction(() => camFamily === 'ESCANER' && flipEscaner.state().found && flipEscaner.state().frame > 30, null, { timeout: 20000 });
    await page.waitForTimeout(1200);
    await page.evaluate(() => { window.__escMs = []; const t = setInterval(() => window.__escMs.push(flipEscaner.state().ms), 100); setTimeout(() => clearInterval(t), 3000); });
    await page.waitForTimeout(3200);
    const visor = await page.evaluate(() => {
      const st = flipEscaner.state(), ms = window.__escMs.slice().sort((a, b) => a - b);
      return { st, ms: ms[Math.floor(ms.length / 2)], fps: typeof camFpsTarget !== 'undefined' ? camFpsTarget : null, band: !!document.querySelector('.tex-rapidas:not([hidden]), .tex-teclas:not([hidden])'), std: TK.std(display) };
    });
    assert.ok(visor.st.gl && visor.st.found && visor.std > 4, 'el visor enseña la superficie enderezada: ' + JSON.stringify({ st: visor.st, std: visor.std }));
    assert.ok(visor.band, 'las teclas de la biblioteca están a la vista en ESCÁNER');
    step('ESCÁNER en el visor', { quad: visor.st.quad, msCuadro: visor.ms, msDeteccion: visor.st.detMs, hilo: visor.st.worker });
    if (shots) await page.screenshot({ path: path.join(shots, 'app-escaner' + tag + '.jpg'), scale: 'css', type: 'jpeg', quality: 82 });
    // (un predicado asíncrono en waitForFunction se da por bueno al instante: se cuenta con el aviso de la biblioteca)
    await page.evaluate(() => { window.__texAltas = 0; addEventListener('flip-texturas', e => { if (e.detail.tipo === 'add') window.__texAltas++; }); });
    const [foto] = await Promise.all([page.waitForEvent('download', { timeout: 25000 }), page.locator('#deckShutter').click()]);
    await page.waitForFunction(() => window.__texAltas === 1, null, { timeout: 15000 });
    const nueva = await page.evaluate(async () => { const all = await flipTexturas.list(), c = all[0], st = flipEscaner.state(); return { ids: all.map(x => x.id), c: { id: c.id, nombre: c.nombre, w: c.w, h: c.h, continua: c.continua }, last: st.lastSave, tira: document.querySelectorAll('.tex-rapidas .tex-mini-tecla, .tex-teclas .tex-mini-tecla').length }; });
    assert.equal(nueva.c.id, nueva.last.id, 'la nueva es la primera de la lista: ' + JSON.stringify(nueva));
    assert.ok(nueva.c.continua && nueva.c.w > 100 && nueva.tira >= 1, 'al disparar, la textura entra a la biblioteca y a la tira: ' + JSON.stringify(nueva));
    assert.ok(/\.jpe?g$/.test(foto.suggestedFilename()), 'y la foto sale como cualquier otra: ' + foto.suggestedFilename());
    step('disparar guarda la textura (y la foto)', { textura: nueva.c, afinada: nueva.last, foto: foto.suggestedFilename() });
    // la galería y el paso a ESTUDIO
    await page.locator('.tex-rapidas [data-tex="galeria"], .tex-teclas [data-tex="galeria"]').first().click();
    await page.waitForFunction(() => { const s = document.getElementById('texGaleria'); return s && !s.hidden && s.querySelectorAll('.clon-carta').length > 0; }, null, { timeout: 5000 });
    await page.waitForTimeout(500);
    const gal = await page.evaluate(() => ({ cartas: document.querySelectorAll('#texGaleria .clon-carta').length, elegida: document.querySelector('#texGaleria .clon-carta.is-on') && document.querySelector('#texGaleria .clon-carta.is-on b').textContent }));
    if (shots) await page.screenshot({ path: path.join(shots, 'app-galeria' + tag + '.jpg'), scale: 'css', type: 'jpeg', quality: 82 });
    assert.ok(gal.cartas === 4 && gal.elegida === nueva.c.nombre, 'la galería tiene las cuatro y la nueva elegida: ' + JSON.stringify(gal));
    await page.locator('#texGaleria [data-tex="estudio"]').click();
    await page.waitForFunction(() => activeTab === 'edit' && editSteps.some(s => s.engine === 'textura'), null, { timeout: 8000 });
    const estudio = await page.evaluate(id => {
      const step = editSteps.find(s => s.engine === 'textura');
      return { id: step.params.id, fila: [...document.querySelectorAll('#editLayersList .edit-layer-name')].map(n => n.textContent), panel: !!document.querySelector('#editLayersList .tex-capa-panel'), add: !!document.getElementById('btnEditAddTextura') && !document.getElementById('btnEditAddTextura').hidden };
    }, nueva.c.id);
    assert.ok(estudio.id === nueva.c.id && estudio.fila.some(t => t === 'TEXTURA · ' + nueva.c.nombre) && estudio.panel && estudio.add, 'ESTUDIO recibe la textura como capa (con su panel y la tecla + CAPA TEXTURA): ' + JSON.stringify(estudio));
    // la capa pinta: relieve sobre gris, tinta, fondo
    await page.waitForTimeout(400);
    const capa = await page.evaluate(async id => {
      await flipTexturas.bitmap(id, 384); await flipTexturas.bitmap(id, 512);
      const src = document.createElement('canvas'); src.width = 480; src.height = 360; const sx = src.getContext('2d'); sx.fillStyle = '#808080'; sx.fillRect(0, 0, 480, 360);
      const out = {};
      for (const modo of ['relieve', 'tinta', 'fondo']) {
        const dst = document.createElement('canvas'); dst.width = 480; dst.height = 360;
        for (let k = 0; k < 20; k++) { FLIP_STEP_ENGINES.textura.renderStep(src, dst.getContext('2d'), { id, modo, escala: 'media', fuerza: 100 }); await new Promise(r => setTimeout(r, 30)); }
        out[modo] = +TK.std(dst).toFixed(2);
      }
      return out;
    }, nueva.c.id);
    assert.ok(capa.relieve > 4 && capa.tinta > 4 && capa.fondo > 4, 'la capa TEXTURA pinta la textura en sus tres modos: ' + JSON.stringify(capa));
    step('la galería la pasa a ESTUDIO como capa', { capa: estudio.fila, desviacion: capa });
    await page.evaluate(() => { const i = editSteps.findIndex(s => s.engine === 'textura'); if (i >= 0) editSteps.splice(i, 1); if (window._editRefresh) window._editRefresh(); });
    await page.locator('#shellModule').click();
    await page.locator('#shellLauncher [data-module="cam"]').click();
    await page.waitForFunction(() => activeTab === 'cam' && vid.videoWidth > 0, null, { timeout: 10000 });
    // CONTINUA: la superficie ya repetida
    await page.evaluate(() => { camVariant = 'CONTINUA'; _applyCamState(); });
    await page.waitForTimeout(900);
    const continua = await page.evaluate(() => ({ v: camVariant, std: TK.std(display), st: flipEscaner.state().frame }));
    assert.ok(continua.v === 'CONTINUA' && continua.std > 4, 'CONTINUA pinta la superficie repetida: ' + JSON.stringify(continua));
    if (shots) await page.screenshot({ path: path.join(shots, 'app-continua' + tag + '.jpg'), scale: 'css', type: 'jpeg', quality: 82 });
    await page.evaluate(() => { camVariant = 'PLANA'; _applyCamState(); });
    await page.waitForTimeout(600);

    // ── 3b · Llena: no se pierde ninguna ──
    // Con el tope bajado a las que hay, un disparo saca la foto, la textura no entra y no sale ninguna;
    // la ficha dice LLENA y abre la galería, donde borrar una deja sitio. Lo mismo si el aparato se queda
    // sin sitio antes del tope.
    await page.evaluate(() => { window.__texLlena = 0; addEventListener('flip-texturas', e => { if (e.detail.tipo === 'llena') window.__texLlena++; }); });
    const idsAntes = await page.evaluate(async () => { const l = await flipTexturas.list(); flipTexturas._tope(l.length); return l.map(c => c.id); });
    const [foto2] = await Promise.all([page.waitForEvent('download', { timeout: 25000 }), page.locator('#deckShutter').click()]);
    await page.waitForFunction(() => window.__texLlena >= 1, null, { timeout: 15000 });
    await page.waitForTimeout(300);
    const llena = await page.evaluate(async () => {
      const key = [...document.querySelectorAll('.tex-rapidas [data-tex="galeria"], .tex-teclas [data-tex="galeria"]')].find(k => k.offsetParent);
      let codigo = null;
      try { await flipTexturas.add({ blob: new Blob([new Uint8Array(64)], { type: 'image/png' }), continua: true, rasgos: null }); } catch (error) { codigo = error.code; }
      return { ids: (await flipTexturas.list()).map(c => c.id), ficha: key.textContent, clase: key.classList.contains('is-llena'), estado: await flipTexturas.estado(), codigo, emergentes: document.querySelectorAll('.flip-toast-container > *').length };
    });
    assert.deepEqual(llena.ids, idsAntes, 'llena: no desaparece ninguna y la nueva no entra');
    assert.ok(/LLENA/.test(llena.ficha) && llena.clase && llena.estado.llena, 'la ficha enseña que está llena: ' + JSON.stringify({ ficha: llena.ficha, clase: llena.clase, estado: llena.estado }));
    assert.equal(llena.codigo, 'llena', 'add() rechaza con code «llena»');
    assert.ok(/\.jpe?g$/.test(foto2.suggestedFilename()), 'y la foto sí sale: ' + foto2.suggestedFilename());
    if (shots) await page.screenshot({ path: path.join(shots, 'app-llena' + tag + '.jpg'), scale: 'css', type: 'jpeg', quality: 82 });
    // sin sitio en el aparato antes del tope: igual, no se borra nada
    const cuota = await page.evaluate(async () => {
      flipTexturas._tope();
      const real = IDBObjectStore.prototype.add;
      IDBObjectStore.prototype.add = function () { throw new DOMException('sin sitio', 'QuotaExceededError'); };
      let codigo = null;
      try { await flipTexturas.add({ blob: new Blob([new Uint8Array(64)], { type: 'image/png' }), continua: true, rasgos: null }); } catch (error) { codigo = error.code; }
      IDBObjectStore.prototype.add = real;
      await new Promise(r => setTimeout(r, 100));
      const key = [...document.querySelectorAll('.tex-rapidas [data-tex="galeria"], .tex-teclas [data-tex="galeria"]')].find(k => k.offsetParent);
      return { codigo, ids: (await flipTexturas.list()).map(c => c.id), llena: (await flipTexturas.estado()).llena, ficha: key.textContent };
    });
    assert.ok(cuota.codigo === 'llena' && cuota.llena && /LLENA/.test(cuota.ficha), 'sin sitio en el aparato: llena igual: ' + JSON.stringify(cuota));
    assert.deepEqual(cuota.ids, idsAntes, 'sin sitio en el aparato: no desaparece ninguna');
    // la ficha abre la galería; borrar una ahí deja guardar otra vez
    await page.locator('.tex-rapidas [data-tex="galeria"], .tex-teclas [data-tex="galeria"]').first().click();
    await page.waitForFunction(() => { const s = document.getElementById('texGaleria'); return s && !s.hidden; }, null, { timeout: 5000 });
    const cabeza = await page.evaluate(() => document.querySelector('#texGaleria .tex-cuenta').textContent);
    await page.locator('#texGaleria [data-tex="borrar"]').click();
    await page.locator('#texGaleria [data-tex="borrar"]').click();
    await page.waitForFunction(n => document.querySelectorAll('#texGaleria .clon-carta').length === n - 1, idsAntes.length, { timeout: 5000 });
    await page.locator('#texGaleria [data-tex="cerrar"]').click();
    const libre = await page.evaluate(async () => { const key = [...document.querySelectorAll('.tex-rapidas [data-tex="galeria"], .tex-teclas [data-tex="galeria"]')].find(k => k.offsetParent); return { ficha: key.textContent, clase: key.classList.contains('is-llena'), llena: (await flipTexturas.estado()).llena }; });
    assert.ok(/LLENA/.test(cabeza) && !libre.clase && !libre.llena && /TEXTURAS/.test(libre.ficha), 'la galería dice que está llena y, al borrar una, la ficha vuelve: ' + JSON.stringify({ cabeza, libre }));
    step('llena: no se borra ninguna, la ficha lo enseña y la galería deja borrar', { ficha: llena.ficha, cuota: cuota.codigo, cabeza, despues: libre.ficha, emergentes: llena.emergentes });
    assert.deepEqual(errors, [], 'sin errores de página: ' + errors.join(' | '));
    await context.close();

    // ── 4 · CLON ──
    // Una referencia «impresa en tela»: un cartel suave multiplicado por la textura; otra, el mismo
    // cartel sin textura; y una trama de semitono (que se parece a un tejido y no lo es).
    const app = await openFlip(browser, { sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 30 } });
    await app.page.addScriptTag({ path: ESC });
    await app.page.addScriptTag({ path: REFS });
    await app.page.evaluate(KIT);
    await app.page.evaluate(() => {
      localStorage.removeItem('flip.clon');
      window.poster = (tex, k, scale) => {
        const c = document.createElement('canvas'); c.width = 800; c.height = 600; const x = c.getContext('2d');
        const g = x.createLinearGradient(0, 0, 800, 600); g.addColorStop(0, '#1d3557'); g.addColorStop(0.5, '#e63946'); g.addColorStop(1, '#f1faee'); x.fillStyle = g; x.fillRect(0, 0, 800, 600);
        x.fillStyle = '#f4a261'; x.beginPath(); x.arc(400, 300, 160, 0, 7); x.fill();
        if (tex) { const T = texEscenas.textura(tex, 512), p = x.createPattern(T, 'repeat'); x.save(); x.globalCompositeOperation = 'multiply'; x.globalAlpha = k; x.scale(scale, scale); x.fillStyle = p; x.fillRect(0, 0, 800 / scale, 600 / scale); x.restore(); }
        return c;
      };
      // pinta un look sobre la escena de prueba y devuelve sus puntos
      window.pinta = (look, n) => { const src = document.createElement('canvas'); src.width = 480; src.height = 360; FlipScenes.draw(src.getContext('2d'), 480, 360, 'roomLit', 0, {}); const out = document.createElement('canvas'); out.width = 480; out.height = 360; flipClon._render(look, src, out); return out; };
      window.puntos = c => Array.from(c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data);
    });
    const clonVacia = await app.page.evaluate(async () => {
      const ref = poster('tela', 0.6, 0.5), pura = flipClon.learn(ref);
      const look = await flipClon.adopt(ref);
      await new Promise(r => setTimeout(r, 600));
      const guardado = flipClon.looks().find(l => l.id === look.id);
      const a = puntos(pinta(guardado)), b = puntos(pinta(pura));
      let diff = 0; for (let i = 0; i < a.length; i++) diff = Math.max(diff, Math.abs(a[i] - b[i]));
      const strip = l => { const o = { ...l }; for (const k of ['id', 'at', 'name', 'named', 'thumb', 'fav', 'ms']) delete o[k]; return JSON.stringify(o); };
      return { textura: guardado.textura || null, igualJson: strip(guardado) === strip(JSON.parse(JSON.stringify(pura))), diff, rasgos: !!flipClon.textura.rasgos(look.id) };
    });
    assert.ok(!clonVacia.textura && clonVacia.igualJson && clonVacia.diff === 0, 'CLON sin biblioteca sale idéntico (mismo look y los mismos puntos): ' + JSON.stringify(clonVacia));
    step('CLON sin biblioteca: idéntico', clonVacia);
    const clon = await app.page.evaluate(async ([A]) => {
      const ids = {};
      for (const tex of ['tela', 'grano', 'veta']) {
        const r = flipEscaner.escanear(texEscenas.vista(1280, 960, { tex, ...A }).canvas);
        ids[tex] = await flipTexturas.add({ blob: await flipTexturas.encode(r.tesela), continua: true, rasgos: r.rasgos });
      }
      const out = { ids };
      // la referencia impresa en tela
      const ref = poster('tela', 0.6, 0.5), pura = flipClon.learn(ref);
      const look = await flipClon.adopt(ref);
      for (let k = 0; k < 40 && !(flipClon.looks().find(l => l.id === look.id) || {}).textura; k++) await new Promise(r => setTimeout(r, 100));
      const conTex = flipClon.looks().find(l => l.id === look.id);
      out.textura = conTex.textura || null;
      out.granoCero = conTex.grain.amount === 0 && conTex.screen.type === 'none';
      out.tramaVista = pura.screen.type;
      flipClon.use(look.id);
      await new Promise(r => setTimeout(r, 400));
      out.ficha = [...document.querySelectorAll('[data-clon="textura"]')].filter(b => !b.hidden).map(b => b.textContent);
      pinta(conTex); await new Promise(r => setTimeout(r, 500));           // (el relieve se prepara la primera vez)
      const c1 = pinta(conTex), c0 = pinta(pura), a = puntos(c1), b = puntos(c0);
      let sum = 0; for (let i = 0; i < a.length; i += 4) sum += Math.abs(a[i] - b[i]);
      out.cambio = +(sum / (a.length / 4)).toFixed(2);
      // la hoja: la referencia, el look sin la textura y con ella
      out.antesDespues = (() => { const sh = document.createElement('canvas'); sh.width = 1500; sh.height = 360; const x = sh.getContext('2d'); x.fillStyle = '#16171a'; x.fillRect(0, 0, 1500, 360); x.drawImage(ref, 0, 0, 480, 360); x.drawImage(c0, 500, 0); x.drawImage(c1, 1000, 0); return sh.toDataURL('image/jpeg', 0.85); })();
      // la ficha la quita (y vuelve el grano de antes)
      const ficha = [...document.querySelectorAll('[data-clon="textura"]')].find(b => !b.hidden && b.offsetParent);
      if (ficha) ficha.click(); else flipClon.textura.quita(look.id);
      await new Promise(r => setTimeout(r, 200));
      const quitada = flipClon.looks().find(l => l.id === look.id), q = puntos(pinta(quitada));
      let back = 0; for (let i = 0; i < q.length; i++) back = Math.max(back, Math.abs(q[i] - b[i]));
      out.quitada = { textura: quitada.textura || null, grano: quitada.grain.amount, trama: quitada.screen.type, ficha: [...document.querySelectorAll('[data-clon="textura"]')].filter(b => !b.hidden).length, igualQueSin: back === 0 };
      out.tocoFicha = !!ficha;
      // otras referencias: el mismo cartel sin textura, impreso en cemento y una trama de semitono
      const liso = await flipClon.adopt(poster(null)), cemento = await flipClon.adopt(poster('grano', 0.7, 0.6)), trama = await flipClon.adopt(clonRefs.dots());
      await new Promise(r => setTimeout(r, 900));
      const get = l => flipClon.looks().find(x => x.id === l.id);
      out.liso = get(liso).textura || null;
      out.cemento = get(cemento).textura ? get(cemento).textura.id : null;
      out.trama = get(trama).textura || null;
      return out;
    }, [VISTA_A]);
    assert.ok(clon.textura && clon.textura.id === clon.ids.tela && clon.granoCero, 'CLON reconoce la tela de la referencia y la usa en vez de su grano (y de la trama que creyó ver: ' + clon.tramaVista + '): ' + JSON.stringify(clon.textura));
    assert.ok(clon.ficha.length >= 1 && clon.ficha.every(t => t.includes(clon.textura.nombre)), 'y lo enseña en una ficha con su nombre: ' + JSON.stringify(clon.ficha));
    assert.ok(clon.cambio > 1.5, 'la textura se ve en la imagen (cambio medio ' + clon.cambio + ' niveles)');
    assert.ok(!clon.quitada.textura && clon.quitada.grano === clon.textura.grano && clon.quitada.trama === clon.tramaVista && clon.quitada.ficha === 0 && clon.quitada.igualQueSin, 'la ficha la quita y el look vuelve a ser el de antes, punto por punto: ' + JSON.stringify({ quitada: clon.quitada, textura: clon.textura, trama: clon.tramaVista }));
    assert.equal(clon.liso, null, 'un cartel sin textura no se la inventa');
    assert.equal(clon.cemento, clon.ids.grano, 'un cartel impreso en cemento encuentra el cemento');
    assert.equal(clon.trama, null, 'una trama de semitono no es una tela');
    if (shots) saveDataUrl(path.join(shots, 'clon-sin-con-textura' + tag + '.jpg'), clon.antesDespues);
    step('CLON usa la textura parecida, la enseña y la quita', { textura: { nombre: clon.textura.nombre, lado: clon.textura.lado, fuerza: clon.textura.fuerza, distancia: clon.textura.distancia }, cambio: clon.cambio, fichaTocada: clon.tocoFicha });
    assert.deepEqual(app.errors, [], 'sin errores de página (CLON): ' + app.errors.join(' | '));
    await app.context.close();

    console.log('\nTEXTURAS: todo en orden');
  } finally { await browser.close(); }
})().catch(error => { console.error('\n✗ ' + (error && error.stack || error)); process.exit(1); });
