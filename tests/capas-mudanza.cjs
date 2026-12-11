// La mudanza de CAPAS a ESTUDIO (docs/capas-mudanza.js; estudio-uno, CONTRATO §4 y §7). Lo que alguien dejó armado en
// CAPAS —que ya no tiene puerta— se vuelve UNA vez un proyecto «CAPAS (anterior)» de ESTUDIO, en reposo después del
// arranque, y las llaves de CAPAS quedan como estaban.
//   a) un documento como el de la v167 (foto + FILTRO + ETIQUETA + TEXTO + DIBUJO): tras arrancar y esperar el reposo
//      hay UN proyecto con sus capas, y flipSettings.editPipeline, flip.trazo, flip-estudio › fuente y
//      flip.capas.identidad siguen byte a byte;
//   b) la página de ESTUDIO de verdad lo tiene en sus proyectos, lo abre, la pieza no queda en blanco, el texto es el
//      mismo, y tras recargar la página sus fotos siguen en la base (su limpieza no las toca);
//   c) parecido medido contra la foto del motor viejo (SNAP de CAPAS) del mismo documento;
//   d) segunda corrida y recargas: sin duplicados, la misma marca;
//   e) un fallo a media escritura: sin marca, sin proyecto y sin fotos sueltas; la siguiente corrida sí muda;
//   f) sin documento (instalación nueva): marca con id null y ningún proyecto;
//   g) fuente video: el proyecto lleva medio:'video' y el archivo idéntico, byte a byte.
//   FLIP_URL=http://127.0.0.1:8760 node tests/capas-mudanza.cjs
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { launch, openFlip, entraCapas, URL } = require('./lib/harness.cjs');
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'flip-capas-mudanza-'));
const SCENE = { scene: 'roomLit', w: 1280, h: 720, fps: 30 };
const ID = 'capas-anterior';

// La mudanza no arranca sola mientras se siembra (localStorage 'prueba.mudanza.manual' ≠ '0'); con '0', como siempre.
const manual = ctx => ctx.addInitScript(() => { try { window.flipMudanzaManual = localStorage.getItem('prueba.mudanza.manual') !== '0'; } catch (_) {} });
const abre = (browser, extra = {}) => openFlip(browser, { sceneCamera: SCENE, context: { serviceWorkers: 'block' }, setupContext: manual, ...extra });

// Lo de CAPAS, tal cual: su documento dentro de flipSettings, sus dibujos, su fuente (con la huella de su archivo) y el paso de IDENTIDAD.
const capasGuardado = page => page.evaluate(async () => {
  const fuente = await new Promise(ok => {
    const r = indexedDB.open('flip-estudio');
    r.onupgradeneeded = () => { r.transaction.abort(); ok(null); };
    r.onsuccess = () => { const db = r.result; try { const q = db.transaction('fuente').objectStore('fuente').get('ultima'); q.onsuccess = async () => { db.close(); const v = q.result; if (!v) return ok(null); const b = v.blob || (v.bytes && new Blob([v.bytes])); const h = b ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await b.arrayBuffer()))).map(x => x.toString(16).padStart(2, '0')).join('') : ''; ok({ ...Object.fromEntries(Object.entries(v).filter(([k]) => k !== 'blob' && k !== 'bytes')), sha: h, bytes: b ? b.size : 0 }); }; q.onerror = () => { db.close(); ok(null); }; } catch (_) { db.close(); ok(null); } };
    r.onerror = () => ok(null);
  });
  return { pipe: JSON.stringify(JSON.parse(localStorage.getItem('flipSettings') || '{}').editPipeline), trazo: localStorage.getItem('flip.trazo'), fuente: JSON.stringify(fuente), identidad: sessionStorage.getItem('flip.capas.identidad') };
});
// Lo que hay en flip-estudio2: los proyectos (sin su miniatura) y cuántas fotos, con la huella de las pedidas.
const estudio2 = (page, ids = []) => page.evaluate(async ids => {
  const db = await new Promise(ok => { const r = indexedDB.open('flip-estudio2'); r.onupgradeneeded = () => { r.transaction.abort(); ok(null); }; r.onsuccess = () => ok(r.result); r.onerror = () => ok(null); });
  if (!db) return { proyectos: [], fotos: 0, huellas: {} };
  const todos = (s, op) => new Promise(ok => { const q = db.transaction(s).objectStore(s)[op](); q.onsuccess = () => ok(q.result); q.onerror = () => ok([]); });
  const proyectos = (await todos('proyectos', 'getAll')).map(p => ({ ...p, mini: null }));
  const fotos = await todos('fotos', 'getAll'), huellas = {};
  for (const f of fotos) if (ids.includes(f.id)) huellas[f.id] = { bytes: f.blob.size, type: f.blob.type, sha: Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await f.blob.arrayBuffer()))).map(x => x.toString(16).padStart(2, '0')).join('') };
  db.close();
  return { proyectos, fotos: fotos.length, ids: fotos.map(f => f.id), huellas };
}, ids);
const fotosDe = doc => JSON.stringify(doc).match(/"fotoId":"[^"]+"/g)?.map(s => s.slice(10, -1)) || [];
const marca = page => page.evaluate(() => localStorage.getItem('flip.capas.migrado'));
const esperaMarca = page => page.waitForFunction(() => localStorage.getItem('flip.capas.migrado'), null, { timeout: 45000 });

// El documento de CAPAS hecho con su motor: una foto (por su selector), FILTRO, ETIQUETA, TEXTO y DIBUJO.
async function siembra(page, { video = false } = {}) {
  await entraCapas(page);
  await page.waitForFunction(() => window.flipEstudio && window.flipTrazo && activeTab === 'edit', null, { timeout: 15000 });
  const datos = await page.evaluate(async video => {
    const c = document.createElement('canvas'); c.width = 900; c.height = 1200; const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 900, 1200); grad.addColorStop(0, '#3a6a8a'); grad.addColorStop(1, '#d9a050'); g.fillStyle = grad; g.fillRect(0, 0, 900, 1200);
    g.fillStyle = '#f0d080'; g.beginPath(); g.arc(450, 760, 220, 0, 7); g.fill(); g.fillStyle = '#20304a'; g.fillRect(120, 980, 660, 90);
    if (!video) return { foto: c.toDataURL('image/jpeg', 0.9).split(',')[1] };
    const v = document.createElement('canvas'); v.width = 360; v.height = 480; const x = v.getContext('2d');
    const rec = new MediaRecorder(v.captureStream(24), { mimeType: 'video/webm' }), trozos = [];
    rec.ondataavailable = e => e.data.size && trozos.push(e.data);
    const fin = new Promise(ok => { rec.onstop = ok; }); rec.start(100);
    for (let i = 0; i < 24; i++) { x.drawImage(c, 0, 0, 360, 480); x.fillStyle = 'hsl(' + i * 15 + ',70%,50%)'; x.fillRect(20 + i * 10, 200, 60, 60); await new Promise(r => setTimeout(r, 42)); }
    rec.stop(); await fin;
    const u = new Uint8Array(await new Blob(trozos).arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
    return { video: btoa(s) };
  }, video);
  const archivo = path.join(out, video ? 'capas-v167.webm' : 'capas-v167.jpg');
  fs.writeFileSync(archivo, Buffer.from(video ? datos.video : datos.foto, 'base64'));
  await page.setInputFiles('#editFileInput', archivo);
  await page.waitForFunction(v => (v ? editSource.type === 'video' && editVideoEl.videoWidth : editSource.type === 'photo' && _editPhotoImg), video, { timeout: 15000 });
  await page.evaluate(() => {
    editSteps.push({ engine: 'cam', on: true, family: 'FILM', variant: 'RETRATO400' });
    editSteps.push({ engine: 'etiqueta', on: true, params: flipEtiqueta.clamp({ ...flipEtiqueta.defaults(), nombre: 'CAPAS v167', mesa: 'IMAGEN' }) });
    window._editRefresh();
    flipEstudio.addTexto('NADA SE PIERDE');
    document.getElementById('btnEditAddTrazo').click();
    const tz = editSteps.filter(s => s.engine === 'trazo').at(-1);
    // (en fracción del lado corto, desde el centro: a 900 × 1200, dentro del cuadro)
    flipTrazo.add(tz.params.id, { b: 'neon', c: 3, z: 5, p: [-0.34, 0.18, -0.12, 0.3, 0.1, 0.16, 0.32, 0.28] });
    window._editTrazoRefresh();
  });
  await page.waitForTimeout(900);
  await page.evaluate(() => { flipTrazo.saveNow(); saveSettings(); });
  await page.waitForTimeout(500);
  // (como lo dejó una v167 que ya volvió a abrir la app: al cargar, CAPAS ordena sus parámetros y así los guarda)
  await page.evaluate(() => flipShell.goModule('cam'));
  await page.reload();
  await page.waitForFunction(() => window.flipSesion && typeof saveSettings === 'function', null, { timeout: 15000 });
  await page.evaluate(() => saveSettings());
  await page.waitForTimeout(300);
  return archivo;
}
const mudaYa = (page, opciones) => page.evaluate(o => _flipEnsure(['capas-mudanza.js']).then(() => flipCapasMudanza.muda(o)).then(r => ({ ok: true, r }), e => ({ ok: false, e: String(e && e.message || e) })), opciones || null);

// Una rejilla de color de una imagen (dataURL o lienzo), recortada al centro a la proporción pedida: para comparar.
const REJ = [40, 50];
const rejilla = (page, url, aspecto) => page.evaluate(async ([url, aspecto, [gw, gh]]) => {
  const im = await createImageBitmap(await (await fetch(url)).blob());
  let sw = im.width, sh = im.height;
  if (sw / sh > aspecto) sw = sh * aspecto; else sh = sw / aspecto;
  const c = document.createElement('canvas'); c.width = gw; c.height = gh; const x = c.getContext('2d');
  x.imageSmoothingQuality = 'high'; x.drawImage(im, (im.width - sw) / 2, (im.height - sh) / 2, sw, sh, 0, 0, gw, gh);
  return { px: Array.from(x.getImageData(0, 0, gw, gh).data), recorte: [(im.width - sw) / 2 / im.width, (im.height - sh) / 2 / im.height, sw / im.width, sh / im.height] };
}, [url, aspecto, REJ]);
function compara(a, b, mascara) {
  let s = 0, n = 0; const la = [], lb = [];
  for (let i = 0; i < REJ[0] * REJ[1]; i++) {
    if (mascara && mascara[i]) continue;
    for (let k = 0; k < 3; k++) { s += Math.abs(a[4 * i + k] - b[4 * i + k]); n++; }
    la.push(.2126 * a[4 * i] + .7152 * a[4 * i + 1] + .0722 * a[4 * i + 2]); lb.push(.2126 * b[4 * i] + .7152 * b[4 * i + 1] + .0722 * b[4 * i + 2]);
  }
  const m = v => v.reduce((t, x) => t + x, 0) / v.length, ma = m(la), mb = m(lb);
  let c = 0, va = 0, vb = 0; for (let i = 0; i < la.length; i++) { c += (la[i] - ma) * (lb[i] - mb); va += (la[i] - ma) ** 2; vb += (lb[i] - mb) ** 2; }
  return { mae: +(s / n).toFixed(2), r: +(c / Math.sqrt(va * vb)).toFixed(3), celdas: la.length };
}

async function principal(browser) {
  const { context, page, errors } = await abre(browser);
  await siembra(page);
  const antes = await capasGuardado(page);
  assert.ok(JSON.parse(antes.pipe).steps.length === 4 && JSON.parse(antes.fuente).bytes > 1000 && JSON.parse(antes.trazo).layers, 'el documento sembrado');
  assert.equal(await marca(page), null, 'mientras se siembra no se muda');
  // a) arranca como siempre y, en reposo, muda
  await page.evaluate(() => localStorage.setItem('prueba.mudanza.manual', '0'));
  await page.reload();
  await page.locator('#btnSplashOriginal').click().catch(() => {});
  const t0 = Date.now();
  await esperaMarca(page);
  const espera = Date.now() - t0;
  const m1 = JSON.parse(await marca(page));
  const e1 = await estudio2(page);
  const p = e1.proyectos.find(x => x.id === ID), tipos = p ? p.doc.objects.map(o => o.tipo + (o.oculta ? '·oculta' : '')) : [];
  assert.deepEqual([m1.v, m1.id, typeof m1.t], [1, ID, 'number'], 'la marca: ' + JSON.stringify(m1));
  assert.equal(e1.proyectos.filter(x => x.nombre === 'CAPAS (anterior)').length, 1, 'UN proyecto «CAPAS (anterior)»');
  assert.deepEqual(tipos, ['estampilla', 'texto', 'imagen'], 'sus capas: la estampilla, el texto y el dibujo: ' + JSON.stringify({ tipos, notas: p && p.aux }));
  assert.equal(p.doc.fondo.tipo, 'imagen', 'la foto, de fondo');
  assert.deepEqual(p.aux.capas.aplanadas, ['cam:FILM·RETRATO400'], 'el filtro, aplanado en el fondo');
  const texto = p.doc.objects.find(o => o.tipo === 'texto');
  assert.deepEqual([texto.texto, texto.letra, texto.deCapas && texto.deCapas.tr], ['NADA SE PIERDE', 'LECTURA', 'liso'], 'el texto, con su letra de CAPAS por id y lo que no tiene par en deCapas (CONTRATO §8)');
  const est = p.doc.objects.find(o => o.tipo === 'estampilla');
  assert.equal(est.e.nombre, 'CAPAS v167', 'la estampilla lleva los ajustes de su ETIQUETA');
  assert.deepEqual(fotosDe(p.doc).filter(id => !e1.ids.includes(id)), [], 'cada foto del proyecto está en la base');
  const despues = await capasGuardado(page);
  for (const k of ['pipe', 'trazo', 'fuente', 'identidad']) assert.equal(despues[k], antes[k], k + ': lo de CAPAS queda intacto, byte a byte');
  step('a) en reposo, UN proyecto «CAPAS (anterior)» con sus capas; lo de CAPAS, intacto', { capas: tipos, fondo: p.doc.fondo.tipo, formato: p.doc.format, aplanadas: p.aux.capas.aplanadas, ms: espera });

  // c) (primero) la foto del motor viejo, del mismo documento
  await entraCapas(page);
  await page.waitForFunction(() => editSource.type === 'photo' && _editPhotoImg, null, { timeout: 15000 });
  await page.waitForTimeout(1200);
  const [bajada] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.locator('#btnEditSnap').dispatchEvent('click')]);
  const snap = path.join(out, 'snap-capas.jpg'); await bajada.saveAs(snap);
  const snapUrl = 'data:image/jpeg;base64,' + fs.readFileSync(snap).toString('base64');
  const zonas = await page.evaluate(() => {
    const st = editSteps.find(s => s.engine === 'etiqueta'), R = flipEtiqueta.geometry(900, 1200, st.params.formato || 'VERTICAL');
    const tx = editSteps.find(s => s.engine === 'texto'), xf = tx.xf || { x: 0, y: 0, s: 1 }, fs = 900 * 0.085 * (xf.s || 1), w = tx.params.t.length * fs * 0.7, h = fs * 1.6;
    return { sello: { x: R.x / 900, y: R.y / 1200, w: R.w / 900, h: R.h / 1200 }, texto: { x: (450 + xf.x * 900 - w / 2) / 900, y: (600 + xf.y * 1200 - h / 2) / 1200, w: w / 900, h: h / 1200 } };
  });
  const fotoUrl = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(out, 'capas-v167.jpg')).toString('base64');
  await page.evaluate(() => flipShell.goModule('cam'));
  await page.waitForTimeout(400);
  assert.deepEqual(await capasGuardado(page).then(d => d.pipe === antes.pipe), true, 'ver la foto del motor viejo no cambia el documento');

  // b) la página de ESTUDIO de verdad
  await page.evaluate(id => sessionStorage.setItem('flip.estudio2.abrir', id), ID);
  await page.goto(URL + '/estudio2/');
  await page.waitForFunction(id => typeof state !== 'undefined' && state.view === 'editor' && state.id === id, ID, { timeout: 20000 });
  await page.waitForTimeout(3000);   // (sus letras de fuera llegan a demanda)
  const vista = await page.evaluate(() => {
    const art = document.getElementById('art'), x = art.getContext('2d').getImageData(0, 0, art.width, art.height).data;
    let s = 0, s2 = 0, n = 0; for (let i = 0; i < x.length; i += 4 * 13) { const l = (x[i] + x[i + 1] + x[i + 2]) / 3; s += l; s2 += l * l; n++; }
    return { lista: typeof proyectos !== 'undefined' && proyectos.has('capas-anterior'), nombre: proyectos.get('capas-anterior')?.nombre, texto: state.doc.objects.find(o => o.tipo === 'texto')?.texto,
      desv: Math.sqrt(s2 / n - (s / n) ** 2), aspecto: art.width / art.height, url: art.toDataURL('image/png') };
  });
  assert.ok(vista.lista && vista.nombre === 'CAPAS (anterior)', 'el proyecto está entre los de ESTUDIO');
  assert.equal(vista.texto, 'NADA SE PIERDE', 'el texto es el mismo');
  assert.ok(vista.desv > 20, 'la pieza no queda en blanco (desviación ' + vista.desv.toFixed(1) + ')');
  const verLista = await page.locator('#verProyectos').count();
  if (verLista) {   // (en la página de la v167: la lista de proyectos lo enseña)
    await page.evaluate(() => { if (typeof sale === 'function') sale('proyectos'); });
    await page.waitForSelector('#lista [data-id="capas-anterior"]', { timeout: 8000 });
  }
  await page.reload();
  await page.waitForLoadState('load');
  await page.waitForTimeout(2500);   // (la página limpia, al abrir, las fotos que ningún proyecto usa)
  const e2 = await estudio2(page);
  assert.deepEqual(fotosDe(p.doc).filter(id => !e2.ids.includes(id)), [], 'tras recargar la página, sus fotos siguen en la base');
  assert.ok(errors.length === 0, 'sin errores: ' + errors.join(' | '));
  step('b) la página lo tiene, lo abre, no en blanco, el mismo texto; sus fotos siguen tras recargar', { desviacion: +vista.desv.toFixed(1), fotos: fotosDe(p.doc).length, enLaLista: !!verLista });

  // c) parecido: la pieza mudada contra la foto de CAPAS, en la proporción de la pieza. Aparte, la estampilla (la página
  //    de la v167 no la dibuja: llega con la nueva) y el texto (su letra de CAPAS llega con la pieza de letras: aquí cae
  //    a la de fábrica): el umbral se afirma sin los dos y el texto se informa. Control: la foto sin filtro ni capas.
  const aspecto = vista.aspecto;
  const viejo = await rejilla(page, snapUrl, aspecto), nuevo = await rejilla(page, vista.url, aspecto), control = await rejilla(page, fotoUrl, aspecto);
  const [rx, ry, rw, rh] = viejo.recorte, dentro = (z, fx, fy, pad = .03) => fx > z.x - pad && fx < z.x + z.w + pad && fy > z.y - pad && fy < z.y + z.h + pad;
  const sinSello = [], sinNada = [];
  for (let j = 0; j < REJ[1]; j++) for (let i = 0; i < REJ[0]; i++) {
    const fx = rx + (i + .5) / REJ[0] * rw, fy = ry + (j + .5) / REJ[1] * rh, s = dentro(zonas.sello, fx, fy);
    sinSello.push(s); sinNada.push(s || dentro(zonas.texto, fx, fy));
  }
  const medida = { sinSelloNiTexto: compara(nuevo.px, viejo.px, sinNada), sinSello: compara(nuevo.px, viejo.px, sinSello), todo: compara(nuevo.px, viejo.px, null),
    control: compara(control.px, viejo.px, sinNada) };
  fs.writeFileSync(path.join(out, 'parecido.json'), JSON.stringify(medida));
  // (medido: 0,37 de 255 y r = 1,000; la foto sin el filtro ni las capas queda a 8,95. El tope, 3: la pieza debe traer al
  //  menos dos tercios de lo que el filtro cambia, con holgura para el JPEG y el cambio de medida)
  assert.ok(medida.sinSelloNiTexto.mae <= 3 && medida.sinSelloNiTexto.r >= 0.98, 'fuera de la estampilla y del texto la pieza se parece a la de CAPAS: ' + JSON.stringify(medida));
  assert.ok(medida.sinSelloNiTexto.mae <= medida.control.mae * 0.35, 'y mucho más que la foto sin el filtro ni las capas: ' + JSON.stringify(medida));
  step('c) parecido con la foto del motor viejo', medida);

  // d) otra corrida y recargas: sin duplicados, la misma marca
  await page.goto(URL);
  await page.waitForFunction(() => window.flipSesion, null, { timeout: 15000 });
  const otra = await mudaYa(page);
  await page.reload(); await page.waitForTimeout(5500);
  const e3 = await estudio2(page), m3 = JSON.parse(await marca(page));
  assert.deepEqual(otra.r, { estado: 'ya', id: ID }, 'otra corrida no hace nada');
  assert.equal(e3.proyectos.filter(x => x.nombre === 'CAPAS (anterior)').length, 1, 'sigue habiendo uno');
  assert.deepEqual(m3, m1, 'la misma marca');
  step('d) otra corrida y una recarga: uno solo, la misma marca');
  await context.close();
}

async function fallo(browser) {
  const { context, page, errors } = await abre(browser);
  await siembra(page);
  const antes = await estudio2(page);
  const r = await mudaYa(page, { falla: 'escribir' });
  const tras = await estudio2(page);
  assert.equal(r.ok, false, 'la corrida falla: ' + JSON.stringify(r));
  assert.equal(await marca(page), null, 'sin marca');
  assert.deepEqual([tras.proyectos.length, tras.fotos], [antes.proyectos.length, antes.fotos], 'sin proyecto a medias ni fotos sueltas');
  const r2 = await mudaYa(page);
  const ya = await estudio2(page);
  assert.deepEqual([r2.ok, r2.r && r2.r.estado, JSON.parse(await marca(page)).id], [true, 'hecha', ID], 'la siguiente corrida sí muda: ' + JSON.stringify(r2));
  assert.equal(ya.proyectos.filter(x => x.id === ID).length, 1);
  assert.deepEqual(errors, [], 'sin errores');
  step('e) un fallo a media escritura no deja nada; la siguiente sí muda', { antes: [antes.proyectos.length, antes.fotos], tras: [tras.proyectos.length, tras.fotos], despues: [ya.proyectos.length, ya.fotos] });
  await context.close();
}

async function nueva(browser) {
  const { context, page, errors } = await abre(browser, { setupContext: ctx => ctx.addInitScript(() => { try { localStorage.setItem('prueba.mudanza.manual', '0'); } catch (_) {} window.flipMudanzaManual = false; }) });
  await esperaMarca(page);
  const m = JSON.parse(await marca(page)), e = await estudio2(page);
  assert.deepEqual([m.v, m.id], [1, null], 'sin nada que mudar: marca con id null');
  assert.equal(e.proyectos.length, 0, 'y ningún proyecto');
  assert.deepEqual(errors, [], 'sin errores');
  step('f) instalación nueva: marca con id null, ningún proyecto', m);
  await context.close();
}

async function video(browser) {
  const { context, page, errors } = await abre(browser);
  const archivo = await siembra(page, { video: true });
  const r = await mudaYa(page);
  const p = (await estudio2(page)).proyectos.find(x => x.id === ID);
  const fondo = p && p.doc.fondo, h = await estudio2(page, [fondo && fondo.fotoId]);
  const original = require('node:crypto').createHash('sha256').update(fs.readFileSync(archivo)).digest('hex');
  assert.equal(r.ok && r.r.estado, 'hecha', JSON.stringify(r));
  assert.deepEqual([fondo.tipo, fondo.medio], ['imagen', 'video'], 'el fondo es el video (medio:"video")');
  assert.deepEqual([h.huellas[fondo.fotoId].sha, h.huellas[fondo.fotoId].bytes], [original, fs.statSync(archivo).size], 'el archivo, idéntico byte a byte');
  assert.deepEqual(p.aux.capas.omitidas.filter(x => x.startsWith('cam')), ['cam (sobre video)'], 'el filtro sobre video se omite y se anota');
  assert.deepEqual(errors, [], 'sin errores');
  step('g) fuente video: medio:"video" y el archivo idéntico', { bytes: h.huellas[fondo.fotoId].bytes, type: h.huellas[fondo.fotoId].type, omitidas: p.aux.capas.omitidas });
  await context.close();
}

(async () => {
  const browser = await launch();
  try {
    await principal(browser);
    await fallo(browser);
    await nueva(browser);
    await video(browser);
    console.log('CAPAS-MUDANZA PASS');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
