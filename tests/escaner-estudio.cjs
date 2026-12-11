// Del escáner al editor, y texto para hacer flyers (ticket 48).
//   1 · teléfono: escanear una PÁGINA → la foto cae al carrete y, junto a la tira, EDITAR la lleva al editor en un
//       toque: el escaneo es LA FOTO que se edita (en su proporción), con su encuadre (LLENAR, AJUSTAR, formato,
//       arrastrarla, DESHACER), un FILTRO de verdad encima, y dos textos en dos familias (PÍXEL y SERIF, uno de
//       dos renglones); el disparador de siempre la guarda y la foto del carrete trae el escaneo a su resolución
//       y el texto nítido (comparado con el bloque compuesto a esa misma medida);
//   2 · las cinco familias pintan; PÍXEL y VIDEO a pixel exacto (sin suavizado, puntos enteros); PÍXEL es la misma
//       letra que la de CONSOLA · PÍXEL FINO; VIDEO trae mayúsculas, minúsculas, cifras, puntuación y el español;
//   3 · un TEXTO guardado antes de las familias se ve igual (SHA-256 contra el dibujo de antes) y vuelve igual;
//   4 · computadora: EDITAR desde la galería, y la rueda escala la imagen.
//   (estudio-uno: la tecla EDITAR lleva a la página de ESTUDIO; aquí se prueba el motor de CAPAS entrando por programa)
//   FLIP_URL=http://127.0.0.1:8793 node tests/escaner-estudio.cjs
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launch, openFlip, pickCamera, ENGINE } = require('./lib/harness.cjs');
const ESC = path.join(__dirname, 'lib', 'texturas-escenas.js');
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const SHOTS = process.env.FLIP_CAPTURAS || '';
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

async function escanearPagina(page, desk) {
  await page.addScriptTag({ path: ESC });
  await page.evaluate(() => {
    texEscenas.instalar();
    Object.assign(window.__flipSceneCamera, { scene: 'superficie', freeze: 0, options: { tex: 'tela', lleno: true, repite: 3, aspecto: 1 } });
    window.__altas = 0; addEventListener('flip-texturas', e => { if (e.detail.tipo === 'add') window.__altas++; });
  });
  await pickCamera(page, 'ESCANER');
  await page.waitForFunction(() => camFamily === 'ESCANER' && flipEscaner.state().frame > 20, null, { timeout: 20000 });
  await page.waitForTimeout(600);
  const carrete0 = await page.evaluate(async () => (await flipCarrete.stats()).count);
  await (desk ? page.locator('#deckShutter').click() : page.locator('#deckShutter').tap());
  await page.waitForFunction(() => window.__altas >= 1 && !flipEscaner.escaneando(), null, { timeout: 20000 });
  await page.waitForTimeout(600);
  return page.evaluate(async c0 => { const c = (await flipTexturas.list())[0]; return { id: c.id, w: c.w, h: c.h, continua: c.continua, carrete: (await flipCarrete.stats()).count - c0 }; }, carrete0);
}

// El escaneo, la fuente y el lienzo de ESTUDIO.
const estado = page => page.evaluate(() => ({ tab: activeTab, fuente: JSON.parse(JSON.stringify(editSource)), lienzo: [editCanvas.width, editCanvas.height], es: flipEstudio.estado(), pila: editSteps.map(s => s.engine) }));

async function telefono(browser) {
  const { page, errors, context } = await openFlip(browser, { context: { viewport: { width: 395, height: 821 } }, sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 30 } });
  const cdp = await context.newCDPSession(page);
  const tap = sel => page.locator(sel).first().tap();
  const shot = n => (SHOTS ? page.screenshot({ path: path.join(SHOTS, 'prueba-' + n + '.jpg'), type: 'jpeg', quality: 70, scale: 'css' }) : null);
  const arrastra = async pts => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: pts[0][0], y: pts[0][1], id: 1 }] });
    for (let i = 1; i < pts.length; i++) { await page.waitForTimeout(16); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: pts[i][0], y: pts[i][1], id: 1 }] }); }
    await page.waitForTimeout(16);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  const fotos = [];
  page.on('download', d => fotos.push(d.suggestedFilename()));

  // 1 · escanear una PÁGINA: la foto ya está en el carrete y EDITAR espera junto a la tira
  const esc = await escanearPagina(page, false);
  assert.ok(!esc.continua && esc.carrete === 1, 'la PÁGINA cae al carrete como foto: ' + JSON.stringify(esc));
  const tecla = await page.evaluate(() => { const b = [...document.querySelectorAll('[data-tex="editar"]')].find(x => x.offsetParent && !x.closest('#texGaleria')); if (!b) return null; const r = b.getBoundingClientRect(), v = display.getBoundingClientRect(); return { texto: b.textContent.trim(), icono: !!b.querySelector('svg'), w: r.width, h: r.height, sobreVisor: r.bottom > v.top + 1 && r.top < v.bottom - 1 && r.right > v.left + 1 && r.left < v.right - 1 }; });
  assert.ok(tecla && tecla.texto === 'EDITAR' && tecla.icono, 'junto a la tira: EDITAR, con su lápiz: ' + JSON.stringify(tecla));
  assert.ok(tecla.h >= 36 && !tecla.sobreVisor, 'EDITAR no tapa el visor: ' + JSON.stringify(tecla));
  await shot('1-escaneada');
  step('escanear PÁGINA: foto en el carrete y EDITAR junto a la tira', { tecla });

  // 2 · el editor (motor de CAPAS) con el escaneo como LA FOTO que se edita, en su proporción. (estudio-uno: la tecla
  //     EDITAR lleva ahora a la página de ESTUDIO —tests/escaner.cjs y tests/estudio-entrada.cjs—; el motor de CAPAS
  //     se sigue probando aquí, entrando por programa con el EDITAR de antes)
  await page.evaluate(id => flipTexturas.editarEnCapas(id, { origen: 'tira' }), esc.id);
  await page.waitForFunction(id => activeTab === 'edit' && editSource.type === 'photo' && flipEstudio.estado().escaneo === id, esc.id, { timeout: 15000 });
  await page.waitForTimeout(700);
  let e = await estado(page);
  const asp = (e.lienzo[0] / e.lienzo[1]) / (esc.w / esc.h);
  assert.ok(Math.abs(asp - 1) < 0.03, 'el lienzo, en la proporción del escaneo: ' + JSON.stringify({ lienzo: e.lienzo, escaneo: [esc.w, esc.h] }));
  assert.equal(await page.locator('#estudioTira [data-es="fuente"] span').textContent(), 'FOTO', 'la miniatura de abajo dice FOTO');
  const grande = await page.evaluate(() => { const r = editCanvas.getBoundingClientRect(); return { w: r.width, h: r.height, area: r.width * r.height / (innerWidth * innerHeight) }; });
  assert.ok(grande.area > 0.28, 'el lienzo, grande: ' + JSON.stringify(grande));
  await shot('2-editor');
  step('EDITAR: el escaneo entra como la foto que se edita', { lienzo: e.lienzo, css: grande });

  // 3 · encuadre: su hoja (LLENAR, AJUSTAR, GIRAR, formato), arrastrarla y DESHACER
  await tap('#estudioTira [data-es="fuente"]');
  await page.waitForFunction(() => flipEstudio.estado().hoja === 'fondo');
  assert.ok(await page.locator('#estudioFondo .es-fondo-enc').isVisible(), 'la hoja de la foto empieza por su encuadre');
  await shot('3-encuadre');
  await tap('#estudioFondo [data-enc="formato"][data-val="1:1"]');
  await page.waitForTimeout(500);
  e = await estado(page);
  assert.ok(e.fuente.enc && e.fuente.enc.formato === '1:1' && Math.abs(e.lienzo[0] - e.lienzo[1]) <= 2, 'formato 1:1: el lienzo, cuadrado: ' + JSON.stringify(e.lienzo));
  await tap('#estudioFondo [data-enc="modo"][data-val="ajustar"]');
  await page.waitForTimeout(300);
  const ajusta = await page.evaluate(() => FlipKit.stats(editCanvas, [0, 0.0, 1, 0.04]));
  e = await estado(page);
  assert.ok(e.fuente.enc.modo === 'ajustar', 'AJUSTAR');
  await tap('#estudioFondo [data-enc="formato"][data-val="original"]');
  await tap('#estudioFondo [data-enc="modo"][data-val="llenar"]');
  await page.waitForTimeout(400);
  e = await estado(page);
  assert.ok(e.fuente.enc.formato === 'original' && e.fuente.enc.modo === 'llenar' && Math.abs((e.lienzo[0] / e.lienzo[1]) / (esc.w / esc.h) - 1) < 0.03, 'de vuelta: ORIGINAL y LLENAR');
  await tap('#estudioTira [data-es="fuente"]');   // (la hoja se va)
  await page.waitForTimeout(300);
  const R = await page.evaluate(() => { const r = editCanvas.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; });
  await arrastra(Array.from({ length: 9 }, (_, i) => [R[0] + R[2] * 0.5 + i * 6, R[1] + R[3] * 0.6 + i * 2]));
  await page.waitForTimeout(400);
  e = await estado(page);
  assert.ok(e.fuente.enc && e.fuente.enc.x > 0.05, 'arrastrar la foto la mueve: ' + JSON.stringify(e.fuente.enc));
  await tap('#estudioDeshacer');
  await page.waitForTimeout(400);
  e = await estado(page);
  assert.ok(e.fuente.type === 'photo' && (!e.fuente.enc || Math.abs(e.fuente.enc.x) < 1e-6), 'DESHACER la devuelve a su sitio: ' + JSON.stringify(e.fuente.enc));
  step('encuadre: formato, AJUSTAR/LLENAR, arrastrar y deshacer', { ajustar: ajusta });

  // 4 · un FILTRO de verdad (no el escáner)
  await tap('#estudioMas');
  await tap('#btnEditAddCam');
  await page.waitForTimeout(500);
  const filtro = await page.evaluate(() => { const s = editSteps[editSteps.length - 1]; return { engine: s.engine, family: s.family }; });
  assert.ok(filtro.engine === 'cam' && filtro.family && filtro.family !== 'ESCANER', 'FILTRO: una cámara de verdad sobre el escaneo: ' + JSON.stringify(filtro));
  if (await page.evaluate(() => flipEstudio.estado().hoja === 'capa')) await tap('#estudioTira [data-es="fuente"]'), await tap('#estudioTira [data-es="fuente"]');
  step('FILTRO sobre el escaneo', filtro);

  // 5 · dos textos en dos familias: PÍXEL (rojo) y SERIF en dos renglones
  const nuevoTexto = async (txt, fam) => {
    await tap('#estudioMas'); await tap('#btnEditAddTexto');
    await page.waitForSelector('#estudioTexto textarea[data-campo="t"]', { state: 'visible' });
    const vis = await page.evaluate(() => { const r = document.querySelector('#estudioTexto').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: innerHeight }; });
    assert.ok(vis.bottom <= vis.h && vis.top >= 0, 'el campo, a la vista: ' + JSON.stringify(vis));
    for (const [k, l] of txt.split('\n').entries()) { if (k) await page.keyboard.press('Enter'); await page.keyboard.type(l); }
    await tap(`#estudioTexto [data-fam="${fam}"]`);
    assert.ok(await page.locator('#estudioTexto textarea').evaluate(el => el === document.activeElement), 'elegir la letra no cierra el teclado');
    await page.waitForTimeout(250);
    await shot('5-texto-' + fam);
    await tap('#estudioTexto [data-es-ac="listo"]');
    await page.waitForTimeout(300);
    return page.evaluate(() => { const s = editSteps[editSteps.length - 1]; return { engine: s.engine, params: s.params, xf: s.xf }; });
  };
  const t1 = await nuevoTexto('FLIP 1985', 'pixel');
  assert.ok(t1.engine === 'texto' && t1.params.f === 'pixel' && t1.params.t === 'FLIP 1985', 'texto PÍXEL: ' + JSON.stringify(t1));
  // a la hoja: rojo y arriba
  await page.evaluate(() => { const s = editSteps[editSteps.length - 1]; s.params = Object.assign({}, s.params, { c: '#e03a2f' }); s.xf = Object.assign({}, s.xf, { y: -0.28, s: 1.4 }); _editPersist(); });
  const t2 = await nuevoTexto('Noche\nde cine', 'serif');
  assert.ok(t2.params.f === 'serif' && t2.params.t === 'Noche\nde cine', 'texto SERIF en dos renglones (Intro hace renglón): ' + JSON.stringify(t2.params));
  // un toque sobre un texto lo escribe ahí mismo
  const tp = await page.evaluate(() => { const st = editSteps[editSteps.length - 1], c = editCanvas, r = c.getBoundingClientRect(), k = r.width / c.width; return [r.left + (c.width / 2 + st.xf.x * c.width) * k, r.top + (c.height / 2 + st.xf.y * c.height) * k]; });
  await page.touchscreen.tap(tp[0], tp[1]);
  await page.waitForTimeout(300);
  assert.ok(await page.locator('#estudioTexto textarea[data-campo="t"]').isVisible(), 'un toque sobre el texto lo abre para escribir');
  await tap('#estudioTexto [data-es-ac="listo"]');
  await page.waitForTimeout(300);
  // Del objeto a las miniaturas y a la hoja del texto.
  await tap('#cartelRiel [data-cartel="salir"]');
  await tap('#estudioTira .es-tile[data-i]:last-child');
  await page.waitForTimeout(400);
  const mandos = await page.evaluate(() => ({ fams: document.querySelectorAll('#editLayersList .es-texto-panel .es-fam').length, al: document.querySelectorAll('#editLayersList [data-es-ac="tal"]').length, tr: [...document.querySelectorAll('#editLayersList [data-es-ac="ttr"]')].map(b => b.textContent), rangos: [...document.querySelectorAll('#editLayersList [data-es-rango]')].map(b => b.dataset.esRango), may: !!document.querySelector('#editLayersList [data-es-ac="tmay"]') }));
  assert.ok(mandos.fams === 5 && mandos.al === 3 && mandos.tr.join() === 'LISO,CONTORNO,PLACA' && mandos.rangos.join() === 'tam,lh,ls' && mandos.may, 'sus mandos: familia, alineación, acabado, tamaño, interlineado, espaciado, mayúsculas: ' + JSON.stringify(mandos));
  await shot('5-hoja-texto');
  await tap('#editLayersList [data-es-ac="ttr"][data-val="contorno"]');
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => editSteps[editSteps.length - 1].params.tr), 'contorno', 'CONTORNO');
  await tap('#estudioTira .es-tile[data-i]:last-child');   // (la hoja se va)
  step('dos textos en PÍXEL y SERIF, con sus mandos', { t1: t1.params, t2: t2.params, mandos });

  // 6 · guardar con el disparador de siempre: la foto trae el escaneo a su resolución y el texto nítido
  const c0 = await page.evaluate(async () => (await flipCarrete.stats()).count);
  await page.locator('#deckShutter').tap();   // (el disparador de siempre)
  // (el predicado de waitForFunction no espera promesas: se pregunta aquí, cada cuarto de segundo)
  for (let t = 0; t < 120 && (await page.evaluate(async () => (await flipCarrete.stats()).count)) <= c0; t++) await page.waitForTimeout(250);
  const foto = await page.evaluate(async () => {
    const c = (await flipCarrete.list())[0], g = await flipCarrete.get(c.id), blob = g && (g.blob || g);
    const bm = await createImageBitmap(blob), W = bm.width, H = bm.height;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d', { willReadFrequently: true }); x.drawImage(bm, 0, 0);
    const got = x.getImageData(0, 0, W, H).data;
    // el texto PÍXEL compuesto a esta misma medida, sobre transparente
    const st = editSteps.find(s => s.engine === 'texto' && s.params.f === 'pixel'), ref = document.createElement('canvas'); ref.width = W; ref.height = H;
    const vacio = document.createElement('canvas'); vacio.width = W; vacio.height = H;
    FLIP_STEP_ENGINES.texto.renderStep(vacio, ref.getContext('2d'), Object.assign({}, st.params, { xf: st.xf }));
    const want = ref.getContext('2d').getImageData(0, 0, W, H).data;
    const rojo = i => Math.abs(got[i] - 224) + Math.abs(got[i + 1] - 58) + Math.abs(got[i + 2] - 47) < 90;
    const mask = new Uint8Array(W * H); let n = 0;
    for (let i = 0; i < W * H; i++) if (want[i * 4 + 3] === 255 && want[i * 4] === 224 && want[i * 4 + 1] === 58) { mask[i] = 1; n++; }
    // dentro (dos puntos hacia adentro del borde) y el anillo de fuera (de 3 a 4 puntos del borde)
    const cerca = (i, r) => { const X = i % W, Y = (i / W) | 0; for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const xx = X + dx, yy = Y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; if (mask[yy * W + xx]) return true; } return false; };
    let dentro = 0, dentroOk = 0, anillo = 0, anilloRojo = 0;
    for (let i = 0; i < W * H; i += 1) {
      if (mask[i]) { const X = i % W, Y = (i / W) | 0; if (mask[i - 2] && mask[i + 2] && mask[i - 2 * W] && mask[i + 2 * W] && X > 2 && Y > 2) { dentro++; if (rojo(i * 4)) dentroOk++; } }
      else if ((i % 7 === 0) && cerca(i, 4) && !cerca(i, 2)) { anillo++; if (rojo(i * 4)) anilloRojo++; }
    }
    bm.close && bm.close();
    return { W, H, tipo: blob.type, n, dentro, dentroOk, anillo, anilloRojo };
  });
  const esperado = await page.evaluate(([w, h]) => _estudioMedida(w, h, 'foto'), [esc.w, esc.h]);
  assert.ok(Math.abs(foto.W - esperado.w) <= 2 && Math.abs(foto.H - esperado.h) <= 2, 'la foto, a la resolución del escaneo: ' + JSON.stringify({ foto: [foto.W, foto.H], esperado }));
  assert.ok(foto.n > 2000 && foto.dentroOk / foto.dentro > 0.9, 'el texto está donde y como se compuso, a la medida de la foto: ' + JSON.stringify(foto));
  assert.ok(foto.anilloRojo / Math.max(1, foto.anillo) < 0.12, 'y nítido (sin halo rojo alrededor): ' + JSON.stringify(foto));
  step('guardar: la foto del carrete trae el escaneo y el texto nítido', foto);
  assert.deepEqual(errors, []);
  await context.close();
}

// 2 y 3 · las familias, a pixel exacto, y lo de antes, igual
async function familias(browser) {
  const { page, errors, context } = await openFlip(browser, { sceneCamera: { scene: 'roomLit', w: 640, h: 480, fps: 30 } });
  await page.evaluate(() => _flipEnsure(_flipModuleAssets.edit));
  await page.evaluate(() => flipLetras.listas());
  // cada familia pinta, con el español completo
  const pinta = await page.evaluate(() => flipLetras.FAMILIAS.map(f => {
    const c = document.createElement('canvas'); c.width = 900; c.height = 600;
    const x = c.getContext('2d'), src = document.createElement('canvas'); src.width = 900; src.height = 600; const sx = src.getContext('2d'); sx.fillStyle = '#000'; sx.fillRect(0, 0, 900, 600);
    FLIP_STEP_ENGINES.texto.renderStep(src, x, { t: 'ÁÉÍÓÚÜÑ ¿sí? ¡ñu!\nabc XYZ 0189', f: f.id, c: '#ffffff', xf: { x: 0, y: 0, s: 1, r: 0 } });
    const d = x.getImageData(0, 0, 900, 600).data; let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 200) n++;
    return { id: f.id, nombre: f.nombre, tinta: n, lista: flipLetras.lista(f.id), provisional: !!f.provisional };
  }));
  for (const f of pinta) assert.ok(f.tinta > 1500 && f.lista, 'la familia ' + f.nombre + ' pinta (y su letra está cargada): ' + JSON.stringify(f));
  step('las cinco familias pintan', pinta);
  // PÍXEL y VIDEO: a pixel exacto (solo sus colores, en bloques enteros alineados)
  const exacto = await page.evaluate(() => ['pixel', 'video'].map(id => {
    const W = 800, H = 500, c = document.createElement('canvas'); c.width = W; c.height = H;
    const src = document.createElement('canvas'); src.width = W; src.height = H; const sx = src.getContext('2d'); sx.fillStyle = '#000000'; sx.fillRect(0, 0, W, H);
    const p = { t: 'Añil 27 ¿sí?\nFLIP', f: id, c: '#ffffff', xf: { x: 0.013, y: -0.021, s: 1.3, r: 0 } };
    FLIP_STEP_ENGINES.texto.renderStep(src, c.getContext('2d'), p);
    const d = c.getContext('2d').getImageData(0, 0, W, H).data, colores = new Set();
    let x0 = W, y0 = H;
    for (let i = 0; i < W * H; i++) { const k = d[i * 4] + ',' + d[i * 4 + 1] + ',' + d[i * 4 + 2]; colores.add(k); if (k !== '0,0,0') { x0 = Math.min(x0, i % W); y0 = Math.min(y0, (i / W) | 0); } }
    const q = flipLetras.unidad(id, Math.min(W, H) * 0.085 * 1.3);
    let roto = 0;
    for (let y = y0; y + q <= H; y += q) for (let x = x0; x + q <= W; x += q) {
      const i0 = (y * W + x) * 4;
      for (let yy = 0; yy < q; yy++) for (let xx = 0; xx < q; xx++) { const i = ((y + yy) * W + x + xx) * 4; if (d[i] !== d[i0] || d[i + 1] !== d[i0 + 1] || d[i + 2] !== d[i0 + 2]) roto++; }
    }
    return { id, q, colores: [...colores].sort(), roto };
  }));
  const permitidos = { pixel: ['0,0,0', '255,255,255'], video: ['0,0,0', '17,17,17', '255,255,255'] };
  for (const x of exacto) {
    assert.ok(x.colores.every(k => permitidos[x.id].includes(k)), x.id + ': sin suavizado, solo sus colores: ' + JSON.stringify(x.colores));
    assert.ok(x.q >= 2 && x.roto === 0, x.id + ': cada punto, un bloque entero de ' + x.q + ' × ' + x.q + ': ' + x.roto + ' puntos fuera de su bloque');
  }
  step('PÍXEL y VIDEO a pixel exacto', exacto.map(x => ({ id: x.id, q: x.q, colores: x.colores.length })));
  // PÍXEL = la letra de CONSOLA · PÍXEL FINO, punto por punto
  await page.evaluate(() => _flipEnsure(['pixelart.js']));
  const ESP = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,:;!¡?¿\'"-_()/+=*#&%$·|<>[]°@—ÁÉÍÓÚÜÑáéíóúüñ';
  const paridad = await page.evaluate(s => [...s].filter(ch => JSON.stringify(flipPixel._glifo(ch)) !== JSON.stringify(flipLetras.glifo('pixel', ch))), ESP);
  assert.deepEqual(paridad, [], 'PÍXEL dibuja igual que pixelart.js');
  // VIDEO: todo el alfabeto con su propio glifo (nada cae en «?»)
  const faltan = await page.evaluate(s => { const q = JSON.stringify(flipLetras.glifo('video', '?').px); return [...s].filter(ch => ch !== '?' && JSON.stringify(flipLetras.glifo('video', ch).px) === q); }, ESP + '▶◀●■');
  assert.deepEqual(faltan, [], 'VIDEO tiene glifo propio para todo el alfabeto, cifras, puntuación y español');
  const acentos = await page.evaluate(() => ['Á', 'á', 'Ñ', 'ñ', 'Ü', 'í'].map(ch => { const g = flipLetras.glifo('video', ch), b = flipLetras.glifo('video', ch.normalize('NFD')[0]); return g.px.length > b.px.length || ch === 'í'; }));
  assert.ok(acentos.every(Boolean), 'los acentos se dibujan');
  step('PÍXEL igual a la de PÍXEL FINO; VIDEO con español completo', { glifos: ESP.length });

  // 3 · un TEXTO de antes (sin familia): mismo dibujo (SHA-256) y vuelve igual al recargar
  const igual = await page.evaluate(async () => {
    // (el dibujo de la v137, tal cual)
    const LETRA = () => (typeof STAMP_SANS === 'string' ? STAMP_SANS : 'system-ui, sans-serif');
    let medidor = null;
    function txtMedida(p, S, s) { if (!medidor) medidor = document.createElement('canvas').getContext('2d'); const fs = Math.max(4, S * 0.085 * (s || 1)), lines = String(p.t || '').split('\n').slice(0, 3); medidor.font = `800 ${fs}px ${LETRA()}`; let w = 0; for (const l of lines) w = Math.max(w, medidor.measureText(l || ' ').width); const lh = fs * 1.2, pad = p.caja ? fs * 0.4 : fs * 0.14; return { fs, lines, lh, pad, w: Math.max(w, fs) + pad * 2, h: lines.length * lh + pad * 2 }; }
    const claro = hex => { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255 > 0.6; };
    function redondo(ctx, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
    function viejo(src, ctx, params) {
      const W = ctx.canvas.width, H = ctx.canvas.height; ctx.drawImage(src, 0, 0, W, H); const p = params || {}; if (!String(p.t || '').trim()) return;
      const xf = p.xf || { x: 0, y: 0, s: 1, r: 0 }, m = txtMedida(p, Math.min(W, H), xf.s), col = /^#[0-9a-f]{6}$/i.test(p.c) ? p.c : '#ffffff';
      ctx.save(); ctx.translate(W / 2 + (xf.x || 0) * W, H / 2 + (xf.y || 0) * H); ctx.rotate(xf.r || 0); ctx.font = `800 ${m.fs}px ${LETRA()}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const y0 = -(m.lines.length - 1) / 2 * m.lh;
      if (p.caja) { ctx.fillStyle = col; redondo(ctx, -m.w / 2, -m.h / 2, m.w, m.h, m.fs * 0.3); ctx.fill(); ctx.fillStyle = claro(col) ? '#141414' : '#ffffff'; }
      else { ctx.lineJoin = 'round'; ctx.lineWidth = m.fs * 0.16; ctx.strokeStyle = claro(col) ? 'rgba(0,0,0,.4)' : 'rgba(255,255,255,.55)'; m.lines.forEach((l, k) => ctx.strokeText(l, 0, y0 + k * m.lh)); ctx.fillStyle = col; }
      m.lines.forEach((l, k) => ctx.fillText(l, 0, y0 + k * m.lh)); ctx.restore();
    }
    const src = document.createElement('canvas'); src.width = 640; src.height = 480; const sx = src.getContext('2d'), g = sx.createLinearGradient(0, 0, 640, 480); g.addColorStop(0, '#203040'); g.addColorStop(1, '#d0b070'); sx.fillStyle = g; sx.fillRect(0, 0, 640, 480);
    const sha = async c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const h = await crypto.subtle.digest('SHA-256', d); return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join(''); };
    const casos = [{ t: 'Hola\nmundo', c: '#f5d23a', caja: false, xf: { x: 0.1, y: -0.2, s: 1.3, r: 0.2 } }, { t: 'Placa', c: '#3466d6', caja: true, xf: { x: -0.1, y: 0.15, s: 0.8, r: -0.1 } }];
    const out = [];
    for (const p of casos) {
      const a = document.createElement('canvas'), b = document.createElement('canvas'); a.width = b.width = 640; a.height = b.height = 480;
      viejo(src, a.getContext('2d'), p); FLIP_STEP_ENGINES.texto.renderStep(src, b.getContext('2d'), p);
      out.push({ antes: await sha(a), ahora: await sha(b) });
    }
    const vuelve = _editClampTexto({ t: 'Hola', c: '#f5d23a', caja: true });
    return { out, vuelve };
  });
  for (const o of igual.out) assert.equal(o.ahora, o.antes, 'un TEXTO de antes, el mismo dibujo (SHA-256)');
  assert.deepEqual(igual.vuelve, { t: 'Hola', c: '#f5d23a', caja: true }, 'y al recargar vuelve tal cual (sin campos nuevos)');
  step('un TEXTO de antes se ve igual (SHA-256) y vuelve igual', { sha: igual.out.map(o => o.ahora.slice(0, 12)) });
  assert.deepEqual(errors, []);
  await context.close();
}

// 4 · computadora: EDITAR desde la galería, y la rueda escala la imagen
async function computadora(browser) {
  const { page, errors, context } = await openFlip(browser, { desktop: true, sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 30 } });
  const esc = await escanearPagina(page, true);
  await page.locator('[data-tex="galeria"]:visible').first().click();
  await page.waitForSelector('#texGaleria:not([hidden])');
  const acciones = await page.evaluate(() => [...document.querySelectorAll('#texGaleria .tex-usar button')].map(b => b.textContent.trim()));
  assert.deepEqual(acciones, ['EDITAR', 'CLON', 'EXPORTAR'], 'la galería: EDITAR primero');
  await page.evaluate(id => flipTexturas.editarEnCapas(id, { origen: 'galeria' }), esc.id);   // (estudio-uno: el motor de CAPAS, por programa)
  await page.waitForFunction(id => activeTab === 'edit' && editSource.type === 'photo' && flipEstudio.estado().escaneo === id, esc.id, { timeout: 15000 });
  await page.waitForTimeout(500);
  assert.ok(await page.locator('#estudioFondo .es-fondo-enc').isVisible(), 'en la consola, el encuadre de la foto a la vista');
  const r = await page.evaluate(() => { const b = editCanvas.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
  await page.mouse.move(r[0], r[1]);
  await page.mouse.wheel(0, -300);
  await page.waitForTimeout(500);
  const s = await page.evaluate(() => editSource.enc && editSource.enc.s);
  assert.ok(s > 1.2, 'la rueda acerca la foto: ' + s);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'prueba-computadora.jpg'), type: 'jpeg', quality: 70 });
  step('computadora: EDITAR desde la galería, la rueda acerca la foto', { s });
  assert.deepEqual(errors, []);
  await context.close();
}

(async () => {
  if (ENGINE === 'webkit') console.log('(motor de Safari: solo las familias y lo de antes)');
  const browser = await launch();
  try {
    if (ENGINE !== 'webkit') await telefono(browser);
    await familias(browser);
    if (ENGINE !== 'webkit') await computadora(browser);
    console.log('ESCANER-ESTUDIO PASS');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
