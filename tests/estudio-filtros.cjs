'use strict';
// ESTUDIO · FILTROS (v177: camaras.js, filtros.js, archivo/camaras.js): todas las cámaras de FLIP sobre una foto o un video
//   a · el catálogo: están todas las cámaras, cada variante dibuja, y repetirla da el mismo dibujo
//   b · el teléfono: tocar VFD la pone y abre su bandeja; variante, colores de fábrica y a mano, un mando, DE FÁBRICA,
//       deshacer paso a paso, teclas de 44 sin encimados (395 × 741 y 360 × 640)
//   c · SOBRE: solo la foto deja nítido lo de encima; lo de encima deja la foto; guardar y reabrir da la misma pieza
//   d · un look de CLON viaja en el proyecto aunque se borre de la cámara
//   e · la película con un mando en fábrica es la misma de siempre; lo que sale (sin abrir FILTROS) lleva su filtro
//   f · un video se ve con su filtro y sale con él y con su sonido   ·   node tests/estudio-filtros.cjs
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { execFileSync } = require('node:child_process');
const { launch } = require('./lib/harness.cjs');
const URL_ = process.env.FLIP_URL || 'http://127.0.0.1:8760';
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'flip-estudio-filtros-'));
const PARTE = n => !process.env.FLIP_PARTE || process.env.FLIP_PARTE === n;   // (FLIP_PARTE=1, 2 o 3: por separado)
const step = (n, d) => console.log('✓ ' + n + (d ? ' · ' + JSON.stringify(d) : ''));
const ff = (n, a) => { const f = path.join(DIR, n); execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...a, f]); return f; };
const TECLAS = () => {
  const l = [...document.querySelectorAll('#editor button, #editor .mando-foto')].filter(b => { const r = b.getBoundingClientRect(); if (!r.width) return false; const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return e && (b === e || b.contains(e)); });
  const mal = [];
  for (const b of l) { const r = b.getBoundingClientRect(), n = b.dataset.k || b.id; if (r.width < 43.5 || r.height < 43.5) mal.push(n + ' ' + r.width.toFixed(0) + '×' + r.height.toFixed(0)); if (r.right > innerWidth + 1 || r.left < -1) mal.push(n + ' fuera'); }
  if (document.documentElement.scrollWidth > innerWidth + 1) mal.push('la página se desliza');
  return mal;
};
async function abre(browser, w, h, movil, archivo) {
  const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: movil ? 2 : 1, isMobile: movil, hasTouch: movil, acceptDownloads: true, serviceWorkers: 'block' });
  await context.route(u => /cloudflareinsights\.com$/.test(u.hostname), r => r.fulfill({ contentType: 'text/javascript', headers: { 'Access-Control-Allow-Origin': '*' }, body: 'top.__visitas = (top.__visitas || 0) + 1;' }));
  const page = await context.newPage(), errores = []; page.on('pageerror', e => errores.push(e.message));
  await page.addInitScript(() => {
    // (promedio exacto por bloques: encoger de un tirón un lienzo y una imagen no da lo mismo)
    window.FIRMA = c => { const k = document.createElement('canvas'); k.width = c.width; k.height = c.height; const x = k.getContext('2d', { willReadFrequently: true }); x.drawImage(c, 0, 0); const d = x.getImageData(0, 0, k.width, k.height).data, N = 24, s = new Float64Array(N * N * 3), n = new Float64Array(N * N); for (let y = 0; y < k.height; y++) for (let i = 0; i < k.width; i++) { const q = (y * N / k.height | 0) * N + (i * N / k.width | 0), p = (y * k.width + i) * 4; n[q]++; s[q * 3] += d[p]; s[q * 3 + 1] += d[p + 1]; s[q * 3 + 2] += d[p + 2]; } return Array.from(s, (v, i) => v / n[i / 3 | 0]); };
    window.DIF = (a, b) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length;
    window.DIBUJA = async (r, w = 540, objetos) => { const d = structuredClone(state.doc); if (r) d.style.revelado = r; else delete d.style.revelado; if (objetos) d.objects = objetos; if (r && Camaras.mia(r)) await Camaras.pide(r, d); else if (r && r.id !== 'DSI') { await Revelado.cargaFilm(); await flipFilm.ready(r.id, 0, 1, 0, 0); } const c = document.createElement('canvas'); c.width = w; c.height = Math.round(w / Dibujo.formats[d.format][2]); Dibujo.draw(c, d, photo, 0); return FIRMA(c); };
  });
  await page.goto(URL_ + '/estudio2/'); await page.waitForSelector('body:not([data-cargando])');
  const toca = async q => { const l = page.locator(q).first(); await l.waitFor({ timeout: 9000 }); await l.scrollIntoViewIfNeeded(); await (movil ? l.tap() : l.click()); };
  const [ch] = await Promise.all([page.waitForEvent('filechooser'), toca('#abrirFuera')]); await ch.setFiles(archivo); await page.waitForFunction(() => Foto.hay() && (!Foto.esVideo() || VideoFondo));

  return { context, page, errores, toca };
}
async function main() {
  const foto = ff('foto.jpg', ['-f', 'lavfi', '-i', 'mandelbrot=size=1200x1500:rate=1:start_scale=0.6', '-frames:v', '1', '-q:v', '3']);
  const video = ff('v.mp4', ['-f', 'lavfi', '-i', 'testsrc2=size=640x800:rate=30:duration=2', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest']);
  const browser = await launch();
  try {
    let context, page, errores, toca;
    if (PARTE('1')) {
    ({ context, page, errores, toca } = await abre(browser, 395, 741, true, foto));
    // a
    const cat = await page.evaluate(async () => {
      await Camaras.abre(); const sin = await DIBUJA(null), mal = [], cams = Camaras.catalogo(), app = Object.keys(document.querySelector('iframe[data-archivo-motor]').contentWindow.eval('CAM_FAMILIES')); let n = 0;
      for (const f of cams) if (f.id !== 'FILM') for (const v of f.variantes) { n++; const id = Camaras.idDe(f.id, v.id), r = { id, foto: true }, a = await DIBUJA(r), b = await DIBUJA(r), d = DIF(sin, a), q = DIF(a, b); if (d < 1) mal.push(id + ' no cambia (' + d.toFixed(2) + ')'); if (q > (v.id === 'REAC' ? 6 : 1.5)) mal.push(id + ' no se repite (' + q.toFixed(2) + ')'); }
      return { mal, n, faltan: app.filter(x => !cams.some(c => c.id === x)), lista: cams.filter(c => c.grupo === 'digital').map(c => c.id).join() === Filtros.DIGITALES.map(x => x[0]).join(), primeras: Filtros.DIGITALES.every(([c, , v]) => cams.find(x => x.id === c).variantes.some(x => x.id === v)), visitas: window.__visitas };
    });
    assert.deepEqual(cat.mal, []); assert.deepEqual(cat.faltan, ['ESCANER'], 'solo ESCÁNER se queda fuera (no es un look)'); assert.ok(cat.lista && cat.primeras, 'la rejilla lleva las mismas cámaras que la app');
    assert.ok(cat.n >= 50 && cat.visitas === 1, 'el motor no cuenta como otra visita: ' + JSON.stringify(cat));
    step('todas las cámaras dibujan y se repiten', { variantes: cat.n });
    // b
    const pasos = () => page.evaluate(() => previous.length), rev = () => page.evaluate(() => JSON.stringify(state.doc.style.revelado || null)), p0 = await pasos();
    await toca('[data-k=pelicula]'); await toca('.ficha[data-cam=VFD]'); await page.waitForSelector('.bandeja-filtro .variantes .ficha');
    assert.equal(await page.locator('.bandeja-filtro .variantes .ficha').count(), 6); assert.deepEqual(await page.evaluate(TECLAS), []);
    await toca('[data-k=va-CRT]'); assert.equal(await rev(), '{"id":"VFD:CRT","foto":true}');
    await toca('.ficha[data-cam=DSI]'); await toca('[data-k=va-LGCY]'); assert.match(await rev(), /"DSI:LGCY"/);
    const piezaTinta = await page.evaluate(() => DIBUJA(state.doc.style.revelado));
    await toca('[data-k=fc-3]'); assert.match(await rev(), /"color":"#[0-9a-f]{6}#[0-9a-f]{6}"/);
    await toca('[data-k=va-STD]'); assert.match(await rev(), /^\{"id":"DSI","m":\{"color"/, 'al cambiar de variante se conserva el color');
    assert.ok(await page.evaluate(async a => DIF(a, await DIBUJA(state.doc.style.revelado)) > 5, piezaTinta));
    await toca('[data-k=fl-0]'); await page.locator('.bandeja-filtro .campo-hex').fill('#ff0000'); await page.keyboard.press('Enter'); await page.waitForFunction(() => /^#ff0000/.test(state.doc.style.revelado.m.color));
    assert.deepEqual(await page.evaluate(TECLAS), []);
    await toca('[data-k=mandos-filtro]'); await toca('[data-k^="fo-dsiTrama-3"]'); assert.match(await rev(), /"dsiTrama":"3"/); assert.deepEqual(await page.evaluate(TECLAS), []);
    await toca('[data-k=de-fabrica]'); assert.equal(await rev(), '{"id":"DSI","foto":true}');
    const n = await pasos() - p0; assert.equal(n, 9, 'cada toque, un paso de deshacer');
    await page.evaluate(n => { for (let i = 0; i < n; i++) document.getElementById('undo').click(); }, n); assert.equal(await rev(), 'null');
    step('teléfono: cámara, variante, colores, mandos y deshacer', { pasos: n });
    // c
    const c3 = await page.evaluate(async () => {
      const L = [{ id: 'x1', tipo: 'texto', texto: 'HOLA', font: 0, color: '#ffffff', x: .5, y: .5, giro: 0, escala: 2.4 }], id = 'COMIC:GRABADO', sin = await DIBUJA(null, 540, L), solo = await DIBUJA({ id, en: 'foto' }, 540, L), todo = await DIBUJA({ id, foto: true }, 540, L), enc = await DIBUJA({ id }, 540, L), nada = await DIBUJA(null, 540, []), limpio = await DIBUJA({ id, foto: true }, 540, []);
      const letra = nada.map((v, i) => Math.abs(v - sin[i]) > 12), en = (a, b, q) => { let s = 0, k = 0; a.forEach((v, i) => { if (letra[i] === q) { s += Math.abs(v - b[i]); k++; } }); return +(s / k).toFixed(2); };
      return { fotoIgualAlFiltro: en(solo, limpio, false), encimaDejaFoto: en(enc, sin, false), todoCambiaFoto: en(todo, sin, false), distintos: DIF(solo, todo) };
    });
    assert.ok(c3.fotoIgualAlFiltro < 6 && c3.encimaDejaFoto < 6 && c3.todoCambiaFoto > 15 && c3.distintos > .05, JSON.stringify(c3));
    step('SOBRE: todo, solo foto o lo de encima', c3);
    if (!await page.locator('.ficha[data-cam=COMIC]').count()) await toca('[data-k=pelicula]');
    await toca('.ficha[data-cam=COMIC]'); await page.waitForFunction(() => state.doc.style.revelado?.id === 'COMIC:GRABADO' && Camaras.lista(state.doc.style.revelado)); await toca('[data-k=cerrar]');
    const antes = await page.evaluate(() => DIBUJA(state.doc.style.revelado)); await page.waitForTimeout(900); await page.evaluate(() => typeof cola !== 'undefined' && cola);
    // d
    await page.evaluate(() => { const l = { id: 'k1', v: 1, name: 'PRUEBA', palette: [], thumb: 'data:,' }; localStorage.setItem('flip.clon', JSON.stringify([l])); });
    assert.deepEqual(await page.evaluate(() => { const r = Camaras.para('CLON:k1'); localStorage.removeItem('flip.clon'); const q = Camaras.para('CLON:k1', r); return [r.look?.name, 'thumb' in r.look, q.look?.name]; }), ['PRUEBA', false, 'PRUEBA']);
    step('un look de CLON viaja en el proyecto');
    await page.reload(); await page.waitForFunction(() => typeof state !== 'undefined' && !document.body.hasAttribute('data-cargando'));
    if (await page.evaluate(() => state.view !== 'editor')) await toca('#lista button');
    await page.waitForFunction(() => Foto.hay() && Dibujo.imagen(state.doc.fondo.fotoId)); 
    // e · recién abierto y sin tocar FILTROS: sale con su filtro
    const sale = await page.evaluate(async () => { const g = await Carrete.make(state.doc, photo, () => {}), im = await createImageBitmap(g.files[0].blob); return FIRMA(im); });
    const d = antes.reduce((s, v, i) => s + Math.abs(v - sale[i]), 0) / antes.length; assert.ok(d < 6, 'lo que sale es lo que se veía: ' + d);
    assert.deepEqual(errores, []); await context.close(); step('guardar, reabrir y sacar', { diferencia: +d.toFixed(2) });
    }
    if (PARTE('2')) {
    ({ context, page, errores, toca } = await abre(browser, 1280, 800, false, foto));
    const film = await page.evaluate(async () => DIF(await DIBUJA({ id: 'RETRATO400', foto: true }), await DIBUJA({ id: 'RETRATO400', foto: true, m: { nada: '1' } }))); assert.ok(film < .5, 'la película con sus mandos en fábrica es la de siempre: ' + film);
    await toca('[data-k=col-pelicula]'); await toca('[data-k=cajon-film]'); await toca('[data-k=op-CINE500T]'); await page.waitForSelector('[data-k=fm-filmEv]');
    const r = await page.locator('[data-k=fm-filmEv] i').boundingBox(); await page.mouse.click(r.x + r.width * .8, r.y + 2); await page.waitForFunction(() => +state.doc.style.revelado.m?.filmEv > 1);
    assert.deepEqual(await page.evaluate(TECLAS), []); assert.deepEqual(errores, []); await context.close(); step('computadora: película con mandos', { film: +film.toFixed(3) });
    }
    if (PARTE('3')) {
    ({ context, page, errores, toca } = await abre(browser, 360, 640, true, video));
    await toca('[data-k=pelicula]'); await toca('.ficha[data-cam=ESPECTRO]'); await page.waitForSelector('.cab-mandos'); assert.deepEqual(await page.evaluate(TECLAS), []);
    const cps = await page.evaluate(async () => { const n = Camaras.medida.n; await new Promise(ok => setTimeout(ok, 1000)); return Camaras.medida.n - n; }); assert.ok(cps >= 10, 'el video corre con su filtro: ' + cps);
    const b64 = await page.evaluate(async () => { const g = await Carrete.make(state.doc, photo, () => {}), f = g.files.find(x => /mp4|webm/.test(x.name)), u = new Uint8Array(await f.blob.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 30000) s += String.fromCharCode(...u.subarray(i, i + 30000)); return btoa(s); });
    const f = path.join(DIR, 'sale.mp4'); fs.writeFileSync(f, Buffer.from(b64, 'base64'));
    const tipos = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', f]).toString(); assert.ok(/video/.test(tipos) && /audio/.test(tipos), tipos);
    assert.deepEqual(errores, []); await context.close(); step('video con filtro, a la vista y en lo que sale', { cps });
    }
  } finally { await browser.close(); }
}
main().then(() => console.log('ESTUDIO · FILTROS: bien'), e => { console.error('✗ ' + (e.stack || e)); process.exit(1); });
