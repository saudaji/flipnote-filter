'use strict';
// ESTUDIO · LO DE FUERA Y LA MESA (v176: ajustes.js, crudo.js, foto-mandos.js, video-pista.js, mesa.js)
//   a · «FOTO O VIDEO» en el teléfono: la foto abre en su proporción, sin recorte; sus cuatro teclas a la vista; AJUSTES
//       cambia la pieza, se deshace, se guarda, ANTES enseña la de fábrica y la salida lleva lo ajustado a tamaño completo
//   b · un RAW (TIFF con una miniatura, un JPEG sin pérdida y la foto grande, girado): entra la grande y derecha; uno sin foto lo dice
//   c · un video: CORTE, velocidad y silencio llegan al archivo que sale (ffprobe)
//   d · la computadora: soltar un archivo, teclas de una letra, acercar al cursor, recorrer con espacio, encajar, CAPAS y
//       la pista siempre a la vista; teclas ≥ 44 sin encimados ni desplazamiento lateral a 1280 × 800 y 1440 × 900
//   e · teléfono chico (360 × 640): AJUSTES entero sin desplazarse   ·   node tests/estudio-mesa.cjs
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { execFileSync } = require('node:child_process');
const { launch } = require('./lib/harness.cjs');
const URL_ = process.env.FLIP_URL || 'http://127.0.0.1:8760';
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'flip-estudio-mesa-'));
const step = (n, d) => console.log('✓ ' + n + (d ? ' · ' + JSON.stringify(d) : ''));
const ff = (n, a) => { const f = path.join(DIR, n); execFileSync('ffmpeg', ['-loglevel', 'error', '-y', ...a, f]); return f; };
function material() {
  const foto = ff('playa.jpg', ['-f', 'lavfi', '-i', 'testsrc2=size=3000x2000:rate=1:duration=1', '-vf', 'eq=contrast=0.45', '-frames:v', '1', '-q:v', '3']);
  const mini = ff('mini.jpg', ['-i', foto, '-vf', 'scale=330:-1']);
  const ifd = Buffer.alloc(64); ifd.writeUInt16LE(1, 0); ifd.writeUInt16LE(0x112, 2); ifd.writeUInt16LE(3, 4); ifd.writeUInt32LE(1, 6); ifd.writeUInt16LE(6, 10);
  const cab = Buffer.from([0x49, 0x49, 0x2A, 0, 8, 0, 0, 0]), falso = Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xC3, 0, 17, 14, 0x20, 0, 0x20, 0, 3, 1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0]), Buffer.alloc(5000)]);
  const raw = path.join(DIR, 'IMG_0042.DNG'), mudo = path.join(DIR, 'nada.NEF');
  fs.writeFileSync(raw, Buffer.concat([cab, ifd, fs.readFileSync(mini), Buffer.alloc(999), falso, fs.readFileSync(foto), Buffer.alloc(4000)]));
  fs.writeFileSync(mudo, Buffer.concat([cab, ifd, falso]));
  const video = ff('ola.mp4', ['-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=4', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4:sample_rate=48000', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'veryfast', '-c:a', 'aac', '-shortest']);
  return { foto, raw, mudo, video };
}
// Teclas a la vista de menos de 44 px, encimadas o fuera de la ventana.
const TECLAS = () => {
  const l = [...document.querySelectorAll('#editor button, #editor .mando-foto')].filter(b => { const r = b.getBoundingClientRect(); if (!r.width || !r.height) return false; const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return e && (b === e || b.contains(e)); }).map(b => ({ n: b.dataset.k || b.id || b.getAttribute('aria-label'), r: b.getBoundingClientRect(), b })), mal = [];
  for (const a of l) { if (a.r.width < 43.5 || a.r.height < 43.5) mal.push(a.n + ' ' + a.r.width.toFixed(0) + '×' + a.r.height.toFixed(0)); if (a.r.right > innerWidth + 1 || a.r.left < -1) mal.push(a.n + ' fuera'); }
  // (lo que una lista recorta al desplazarse no cuenta: solo la parte que se ve)
  const V = o => { let { left, right, top, bottom } = o.r; for (let e = o.b.parentElement; e && e !== document.body; e = e.parentElement) if (/auto|scroll|hidden/.test(getComputedStyle(e).overflowY)) { const q = e.getBoundingClientRect(); top = Math.max(top, q.top); bottom = Math.min(bottom, q.bottom); } return { left, right, top, bottom }; };
  for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { const a = V(l[i]), b = V(l[j]); if (l[i].b.contains(l[j].b) || l[j].b.contains(l[i].b)) continue; if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) mal.push(l[i].n + ' × ' + l[j].n); }
  if (document.documentElement.scrollWidth > innerWidth + 1) mal.push('la página se desliza');
  return mal;
};
// La media de la pieza a la vista.
const TONO = () => { const c = document.createElement('canvas'); c.width = c.height = 24; const x = c.getContext('2d'); x.drawImage(art, 0, 0, 24, 24); const d = x.getImageData(0, 0, 24, 24).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2]; return s / (24 * 24 * 3); };

(async () => {
  const M = material(), browser = await launch(), errores = [];
  const pagina = async (w, h, tel) => {
    const c = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: tel, serviceWorkers: 'block' }), p = await c.newPage();
    p.on('pageerror', e => errores.push(e.message));
    await p.goto(URL_.replace(/\/$/, '') + '/estudio2/'); await p.waitForFunction(() => !document.body.hasAttribute('data-cargando'));
    p.cierra = () => c.close(); return p;
  };
  const abre = async (p, f) => { const [k] = await Promise.all([p.waitForEvent('filechooser'), p.locator('#abrirFuera').click()]); await k.setFiles(f); };
  const abierta = p => p.waitForFunction(() => state.view === 'editor' && !!state.doc.fondo?.fotoId && art.width > 100, null, { timeout: 15000 });
  // a
  const a = async () => {
    const p = await pagina(395, 821, true); await abre(p, M.foto); await abierta(p); await p.waitForTimeout(500);
    const e = await p.evaluate(() => ({ f: D.formats[state.doc.format][1], n: document.getElementById('docTitle').textContent, filas: [...document.querySelectorAll('#rail button')].map(b => b.dataset.k) }));
    assert.equal(e.f, '3:2'); assert.equal(e.n, 'playa');
    assert.deepEqual(e.filas.slice(0, 4), ['ajustes', 'pelicula', 'auto', 'encuadrar'], 'las cuatro teclas de la foto a la vista: ' + e.filas);
    assert.deepEqual(await p.evaluate(TECLAS), [], 'teléfono, foto abierta');
    const t0 = await p.evaluate(TONO), pasos = await p.evaluate(() => previous.length);
    await p.locator('#rail [data-k=ajustes]').tap(); await p.waitForTimeout(300);
    assert.deepEqual(await p.evaluate(TECLAS), [], 'teléfono, AJUSTES');
    const r = await p.locator('[data-k=aj-luz]').boundingBox(); await p.mouse.move(r.x + r.width / 2, r.y + 24); await p.mouse.down(); await p.mouse.move(r.x + r.width * .7, r.y + 24, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(250);
    const t1 = await p.evaluate(TONO), luz = await p.evaluate(() => state.doc.fondo.ajustes.luz);
    assert.ok(luz > 20 && t1 > t0 + 8, 'LUZ aclara la pieza: ' + [luz, t0, t1]);
    assert.equal(await p.evaluate(() => previous.length), pasos + 1, 'un gesto, un paso de deshacer');
    await p.evaluate(() => Foto.ponAntes(true)); await p.waitForTimeout(250); const tA = await p.evaluate(TONO);
    await p.evaluate(() => Foto.ponAntes(false)); await p.waitForTimeout(250);
    assert.ok(Math.abs(tA - t0) < 1 && Math.abs(await p.evaluate(TONO) - t1) < 1, 'ANTES enseña la foto como entró, y se regresa');
    await p.locator('#undo').tap(); await p.waitForTimeout(250); assert.ok(Math.abs(await p.evaluate(TONO) - t0) < 1, 'DESHACER'); await p.locator('#redo').tap();
    const g = await p.evaluate(async () => { sucio = true; await persiste(); return (await flipProyectos.lee(state.id)).doc.fondo.ajustes.luz; }); assert.equal(g, luz, 'se guarda en el proyecto');
    await p.locator('#out').tap(); await p.waitForFunction(() => /EN EL CARRETE/.test(document.getElementById('aviso').textContent), null, { timeout: 40000 });
    const s = await p.evaluate(async () => { const f = game.files[0], b = f.blob || f, i = await createImageBitmap(b), c = document.createElement('canvas'); c.width = c.height = 24; const x = c.getContext('2d'); x.drawImage(i, 0, 0, 24, 24); const d = x.getImageData(0, 0, 24, 24).data; let t = 0; for (let k = 0; k < d.length; k += 4) t += d[k] + d[k + 1] + d[k + 2]; return { w: i.width, h: i.height, t: t / 1728, n: game.files.length }; });
    assert.ok(s.w === 3000 && s.h === 2000 && Math.abs(s.t - t1) < 3, 'la salida: el tamaño de la foto y lo ajustado: ' + JSON.stringify([s, t1]));
    step('una foto de fuera en el teléfono: abre en 3:2, AJUSTES, ANTES, DESHACER, guardada, y sale a 3000 × 2000', { luz, tonos: [t0, t1, s.t].map(Math.round) }); await p.cierra();
  };
  // b
  const b = async () => {
    const p = await pagina(395, 821, true); await abre(p, M.raw); await abierta(p);
    const e = await p.evaluate(() => { const i = D.fotos.get(state.doc.fondo.fotoId); return { f: D.formats[state.doc.format][1], w: i.naturalWidth, h: i.naturalHeight, n: document.getElementById('docTitle').textContent }; });
    assert.deepEqual([e.f, e.w, e.h], ['2:3', 2000, 3000], 'la foto grande del RAW, derecha: ' + JSON.stringify(e));
    await p.locator('#back').tap(); await p.waitForFunction(() => state.view === 'home'); await abre(p, M.mudo);
    await p.waitForFunction(() => /RAW NO TRAE/.test(document.body.innerText), null, { timeout: 8000 }); assert.equal(await p.evaluate(() => state.view), 'home');
    step('RAW: entra su foto grande y derecha; uno sin foto lo dice', e); await p.cierra();
  };
  // c
  const c = async () => {
    const p = await pagina(395, 821, true); await abre(p, M.video); await abierta(p); await p.waitForFunction(() => VideoFondo.pista.vivo()); await p.waitForTimeout(500);
    await p.locator('#rail [data-k=corte]').tap(); await p.waitForTimeout(700); assert.deepEqual(await p.evaluate(TECLAS), [], 'teléfono, CORTE');
    const r = await p.locator('.pista-riel').boundingBox(), arr = async (x, x2) => { await p.mouse.move(x, r.y + 26); await p.mouse.down(); await p.mouse.move(x2, r.y + 26, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(150); };
    await arr(r.x - 5, r.x + r.width * .25); await arr(r.x + r.width + 5, r.x + r.width * .75);
    const t = await p.evaluate(() => state.doc.fondo.tramo); assert.ok(t && Math.abs(t[0] - 1) < .2 && Math.abs(t[1] - 3) < .2, 'las orillas cortan: ' + t);
    await p.locator('[data-k=pista-vel]').tap(); const vel = await p.evaluate(() => state.doc.fondo.vel || 1); await p.locator('[data-k=pista-mudo]').tap(); assert.equal(await p.evaluate(() => !!state.doc.fondo.mudo), true);
    await p.evaluate(() => { state.doc.fondo.vel = 2; saved(); });
    await p.locator('.hoja2 [data-k=cerrar]').tap(); await p.locator('#out').tap(); await p.waitForFunction(() => /EN EL CARRETE/.test(document.getElementById('aviso').textContent), null, { timeout: 60000 });
    const b64 = await p.evaluate(async () => { const f = game.files.find(x => /video/.test((x.blob || x).type)), u = new Uint8Array(await (f.blob || f).arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); });
    const f = path.join(DIR, 'sale.bin'); fs.writeFileSync(f, Buffer.from(b64, 'base64'));
    const pk = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', f]).toString().trim().split('\n').map(parseFloat), dur = Math.max(...pk) - Math.min(...pk);
    const audio = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', f]).toString().trim();
    const esp = (t[1] - t[0]) / 2; assert.ok(Math.abs(dur - esp) < .35, 'dura el corte a ×2: ' + [dur, esp]); assert.equal(audio, '', 'SIN SONIDO sale sin sonido');
    step('un video de fuera: CORTE, velocidad y silencio llegan al archivo', { tramo: t, vel, dura: +dur.toFixed(2), esperado: esp }); await p.cierra();
  };
  // d
  const d = async (w, h) => {
    const p = await pagina(w, h, false);
    const suelta = async f => { const dt = await p.evaluateHandle(([b, n, t]) => { const x = new DataTransfer(); x.items.add(new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], n, { type: t })); return x; }, [fs.readFileSync(f).toString('base64'), path.basename(f), /mp4$/.test(f) ? 'video/mp4' : 'image/jpeg']); await p.dispatchEvent('body', 'drop', { dataTransfer: dt }); };
    await suelta(M.foto); await abierta(p); await p.waitForTimeout(500);
    const L = () => p.evaluate(() => { const g = s => { const r = document.querySelector(s)?.getBoundingClientRect(); return r && r.width ? [r.left, r.top, r.right, r.bottom].map(Math.round) : null; }; return { art: g('#art'), rail: g('#rail'), desk: g('#desk'), capas: g('#mesaCapas .pila'), aj: g('#deskPanel .mandos-foto'), hist: g('.histograma'), pista: g('#mesaPista .pista'), z: zoom }; });
    let l = await L(); assert.ok(l.rail[2] <= l.art[0] && l.art[2] <= l.desk[0] && l.capas && l.aj && l.hist, 'herramientas · pieza · ajustes y capas: ' + JSON.stringify(l));
    const pct = (l.art[2] - l.art[0]) * (l.art[3] - l.art[1]) / w / h; assert.ok(pct > .45, 'la pieza manda: ' + pct);
    assert.deepEqual(await p.evaluate(TECLAS), [], w + ' · AJUSTES');
    for (const [k, s] of [['l', '#deskPanel .rejilla.filtros [data-cam=VFD]'], ['c', '#deskPanel [data-k=formato-5]'], ['p', '#deskPanel .pestanas'], ['f', '#deskPanel [data-k=tab-foto]'], ['g', '#deskPanel .bj-hoja'], ['a', '#deskPanel [data-k=aj-luz]']]) { await p.keyboard.press(k); await p.waitForSelector(s, { timeout: 6000 }); await p.waitForTimeout(250); assert.deepEqual(await p.evaluate(TECLAS), [], w + ' · tecla ' + k); }
    // acercar al cursor: el punto de la pieza bajo el cursor no se mueve
    const cx = l.art[0] + 200, cy = l.art[1] + 150, donde = () => p.evaluate(([x, y]) => { const r = art.getBoundingClientRect(); return [(x - r.left) / r.width, (y - r.top) / r.height]; }, [cx, cy]), q0 = await donde();
    await p.mouse.move(cx, cy); await p.keyboard.down('Control'); for (let i = 0; i < 6; i++) await p.mouse.wheel(0, -40); await p.keyboard.up('Control'); await p.waitForTimeout(250);
    const q1 = await donde(), z = await p.evaluate(() => zoom); assert.ok(z > 1.8 && Math.hypot(q1[0] - q0[0], q1[1] - q0[1]) < .01, 'acercar deja quieto lo que está bajo el cursor: ' + [z, q0, q1]);
    const x0 = (await L()).art[0]; await p.keyboard.down(' '); await p.mouse.down(); await p.mouse.move(cx - 90, cy - 20, { steps: 5 }); await p.mouse.up(); await p.keyboard.up(' '); assert.ok(Math.abs((await L()).art[0] - x0 + 90) < 3, 'espacio y arrastrar recorre');
    await p.keyboard.press('Meta+0'); assert.equal(await p.evaluate(() => zoom), 1);
    // texto: se escribe, y su columna, CAPAS y la barra se quedan; una letra dentro del texto no es un atajo
    await p.keyboard.press('t'); await p.waitForFunction(() => !!writing); await p.keyboard.type('gala'); await p.keyboard.press('Escape'); await p.waitForFunction(() => !writing); await p.waitForTimeout(400);
    assert.equal(await p.evaluate(() => state.doc.objects.map(o => o.texto ?? o.text).join()), 'gala'); assert.deepEqual(await p.evaluate(TECLAS), [], w + ' · texto elegido');
    const vis = await p.evaluate(() => ['out', 'back', 'undo', 'formato', 'soltarCapa'].filter(i => !document.getElementById(i).getClientRects().length)); assert.deepEqual(vis, [], 'con una capa elegida la barra sigue entera');
    await p.keyboard.press('?'); await p.waitForSelector('#hojaAtajos'); await p.keyboard.press('Escape'); assert.equal(await p.locator('#hojaAtajos').count(), 0);
    await p.keyboard.press('Escape'); await suelta(M.video); await p.waitForFunction(() => VideoFondo.pista.vivo(), null, { timeout: 15000 }); await p.waitForTimeout(900);
    l = await L(); assert.ok(l.pista && l.pista[1] >= l.art[3] && l.capas, 'el video trae su pista bajo la pieza: ' + JSON.stringify(l)); assert.deepEqual(await p.evaluate(TECLAS), [], w + ' · video');
    step('la mesa a ' + w + ' × ' + h, { pieza: +pct.toFixed(2), zoom: +z.toFixed(2) }); await p.cierra();
  };
  // e
  const e = async () => {
    const p = await pagina(360, 640, true); await abre(p, M.foto); await abierta(p); await p.waitForTimeout(400); assert.deepEqual(await p.evaluate(TECLAS), [], '360, foto');
    await p.locator('#rail [data-k=ajustes]').tap(); await p.waitForTimeout(300); assert.deepEqual(await p.evaluate(TECLAS), [], '360, AJUSTES');
    const m = await p.evaluate(() => { const c = document.querySelector('.hoja-ajustes .cuerpo-hoja'), r = art.getBoundingClientRect(), h = document.querySelector('.hoja-ajustes').getBoundingClientRect(); return { sobra: c.scrollHeight - c.clientHeight, pieza: Math.round(r.height), tapa: r.bottom > h.top + 1 }; });
    assert.ok(m.sobra <= 1 && !m.tapa && m.pieza > 120, 'AJUSTES cabe entero y no tapa la foto: ' + JSON.stringify(m)); step('360 × 640: AJUSTES entero', m); await p.cierra();
  };
  try { const r = await Promise.allSettled([a(), b(), c(), d(1440, 900), d(1280, 800), e()]); const mal = r.filter(x => x.status === 'rejected'); for (const x of mal) console.error(x.reason); assert.equal(mal.length, 0, mal.length + ' bloques en rojo'); assert.deepEqual(errores, []); console.log('PASS · ESTUDIO: lo de fuera y la mesa'); }
  finally { await browser.close(); fs.renameSync(DIR, DIR + '-hecho'); }
})().catch(e => { console.error(e.message); process.exit(1); });
