// El vídeo que sale de FLIP tiene que poder importarse en otra app (Instagram, WhatsApp, el
// carrete). MediaRecorder lo escribe fragmentado (sin índice de cuadros) y, en muchas tomas
// largas, con duración 0 en la cabecera; docs/mp4-flat.js lo deja como un MP4 de una pieza. Aquí se graba
// con la tubería real y se comprueba el archivo que llega a Descargas:
//   · sin tramos (moof/mvex), con el índice completo y la duración verdadera en la cabecera
//   · los mismos cuadros y el mismo sonido que salieron del codificador, bit a bit
//   · tipo «video/mp4» limpio y medidas pares
//   · y que el conversor devuelve el original ante un archivo que no entiende o cortado
//   · FILM graba a 24 cuadros por segundo y su archivo lo declara así (cadencia constante), con los
//     mismos cuadros y el sonido a su sitio
//   FLIP_URL=http://127.0.0.1:8760 node tests/video-file.cjs [carpeta-de-salida]
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { launch, openFlip } = require('./lib/harness.cjs');
const { inspect } = require('./lib/mp4-boxes.cjs');
const { flatten, steady } = require('../docs/mp4-flat.js');

const out = path.resolve(process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'flip-video-')));
fs.mkdirSync(out, { recursive: true });
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const packets = file => execFileSync('ffmpeg', ['-v', 'error', '-xerror', '-i', file, '-map', '0', '-c', 'copy', '-f', 'framemd5', '-'], { maxBuffer: 1 << 28 })
  .toString().split('\n').filter(line => line && line[0] !== '#').map(line => line.split(',').map(cell => cell.trim()));
const streams = file => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries',
  'format=duration:stream=codec_type,codec_name,width,height,nb_read_packets', '-count_packets', '-of', 'json', file]).toString());

// El arranque mudo del AAC, declarado en muestras, en segundos de esa toma.
const segundosMudos = shot => shot.ficha.archivo.cebado / JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=sample_rate', '-of', 'json', shot.saved]).toString()).streams[0].sample_rate;
async function take(page, name, seconds) {
  await page.waitForFunction(() => !_flipRecBusy());              // (la toma anterior ya se cerró del todo)
  await page.locator('#deckShutter').click();
  await page.waitForFunction(() => recorder && recorder.state === 'recording', null, { timeout: 15000 });
  const started = Date.now();
  await page.waitForTimeout(seconds * 1000);
  const wall = (Date.now() - started) / 1000;                     // (lo grabado, hasta que se para: cerrar y sellar no es toma)
  const [file] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.locator('#deckShutter').click()]);
  const saved = path.join(out, name + path.extname(file.suggestedFilename()));
  await file.saveAs(saved);
  const raw = await page.evaluate(async () => {
    const bytes = new Uint8Array(await lastBlob.arrayBuffer());
    let text = '';
    for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
    const sealed = _flipSealed.get(lastBlob);
    return { b64: btoa(text), type: lastBlob.type, sealedType: sealed && sealed.type, sealedSize: sealed && sealed.size };
  });
  const rawFile = path.join(out, name + '-crudo.mp4');
  fs.writeFileSync(rawFile, Buffer.from(raw.b64, 'base64'));
  await page.waitForFunction(() => !recorder);
  // (la ficha de la toma: con qué cadencia se selló y cuántos cuadros recuperó tarde el bucle de la toma)
  const ficha = await page.evaluate(() => (window.flipUltimaToma ? JSON.parse(JSON.stringify(flipUltimaToma)) : null));
  return { saved, rawFile, raw, wall, suggested: file.suggestedFilename(), ficha };
}

function check(name, shot, wantAudio) {
  assert.match(shot.suggested, /\.mp4$/, 'se guarda como .mp4');
  assert.equal(shot.raw.sealedType, 'video/mp4', 'tipo limpio, sin coletilla de códecs');
  assert.equal(fs.statSync(shot.saved).size, shot.raw.sealedSize, 'lo descargado es la toma sellada');
  const before = inspect(shot.rawFile).info, after = inspect(shot.saved).info;
  assert.equal(before.fragmented, true, 'el grabador sigue escribiendo por tramos (si deja de hacerlo, esta prueba sobra)');
  assert.deepEqual(after.top, ['ftyp', 'moov', 'mdat'], 'una pieza: cabecera, índice y datos');
  assert.equal(after.fragmented, false);
  const probe = streams(shot.saved);
  const video = probe.streams.find(s => s.codec_type === 'video'), audio = probe.streams.find(s => s.codec_type === 'audio');
  assert.equal(video.codec_name, 'h264');
  assert.ok(video.width % 2 === 0 && video.height % 2 === 0, 'medidas pares: ' + video.width + '×' + video.height);
  assert.equal(!!audio, wantAudio, 'pista de sonido');
  if (audio) assert.equal(audio.codec_name, 'aac', 'el sonido va en AAC');
  for (const track of after.tracks) {
    const stream = track.handler === 'vide' ? video : audio;
    assert.equal(track.samplesInTable, Number(stream.nb_read_packets), 'índice completo de ' + track.handler);
    assert.ok(track.duration > 0, 'duración de pista');
  }
  assert.ok(Math.abs(after.mvhd.seconds - shot.wall) < 1.2, 'duración en la cabecera ≈ lo grabado: ' + after.mvhd.seconds + ' s de ' + shot.wall.toFixed(2));
  assert.ok(Math.abs(Number(probe.format.duration) - after.mvhd.seconds) < 0.05, 'cabecera y contenido coinciden');
  const a = packets(shot.rawFile), b = packets(shot.saved);
  assert.equal(a.length, b.length, 'mismo número de paquetes');
  // (v173: toda toma de cámara se sella a la cadencia fija de su cámara —ver mp4-flat.js, steady—: sus cuadros
  //  vuelven a su hueco y cambian de hora; el contenido, en el mismo orden, y el sonido, como estaba)
  const fija = shot.ficha && shot.ficha.archivo && shot.ficha.archivo.cadencia;
  if (!fija) for (let i = 0; i < a.length; i++) assert.ok(a[i][0] === b[i][0] && a[i][2] === b[i][2] && a[i][5] === b[i][5], 'paquete ' + i + ' idéntico (pista, tiempo y contenido)');
  else retimed(shot, a, b, fija.fps);
  // El arranque: la imagen empieza con el sonido (no medio segundo después) y con un solo fotograma
  // clave. Si el flujo de vídeo se abre antes de que el sonido esté listo, el grabador recibe un
  // primer cuadro suelto por otro camino: en un teléfono Chrome avisa de que «la descripción del
  // códec cambia» y el vídeo arranca tarde, con dos fotogramas clave seguidos.
  const start = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,start_time,duration:packet=stream_index,pts_time,flags', '-of', 'json', shot.saved], { encoding: 'utf8', maxBuffer: 1 << 26 }));
  const picture = start.streams.findIndex(s => s.codec_type === 'video'), sound = start.streams.find(s => s.codec_type === 'audio');
  const keys = start.packets.filter(p => p.stream_index === picture && /K/.test(p.flags) && Number(p.pts_time) < 0.5).length;
  const lead = Number(start.streams[picture].start_time) || 0, seconds = Number(start.streams[picture].duration);
  assert.equal(keys, 1, 'un solo fotograma clave en el arranque');
  if (sound) assert.ok(lead < 0.25 && Math.abs(seconds - Number(sound.duration)) < 0.4, 'la imagen empieza con el sonido: imagen desde ' + lead + ' s, ' + seconds + ' s de imagen y ' + sound.duration + ' s de sonido');
  execFileSync('ffmpeg', ['-v', 'error', '-xerror', '-i', shot.saved, '-f', 'null', '-']);
  step(name, { arranque: lead,  antes: before.top.join(' '), cabeceraAntes: before.mvhd.seconds, ahora: after.top.join(' '), segundos: after.mvhd.seconds, paquetes: b.length, sonido: audio ? audio.codec_name : 'sin' });
}

// Una toma sellada a cadencia fija: cada pista con sus cuadros idénticos y en el mismo orden, el sonido sin
// moverse y cada cuadro de imagen cerca de donde lo puso el grabador (mediana ≤ medio cuadro; ninguno más de un
// cuadro, o de tres si el bucle de la toma recuperó cuadros tarde: esos vuelven a su hueco, más atrás).
function retimed(shot, a, b, fps) {
  const pick = (rows, stream) => rows.filter(r => r[0] === stream);
  for (const stream of new Set(a.map(r => r[0]))) {
    const ra = pick(a, stream), rb = pick(b, stream);
    assert.equal(ra.length, rb.length);
    for (let i = 0; i < ra.length; i++) assert.equal(ra[i][5], rb[i][5], 'paquete ' + i + ' de la pista ' + stream + ' idéntico');
  }
  const times = (file, kind) => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', kind, '-show_entries', 'packet=pts_time', '-of', 'json', file]).toString()).packets.map(p => +p.pts_time).sort((x, y) => x - y);
  const va = times(shot.rawFile, 'v'), vb = times(shot.saved, 'v'), aa = times(shot.rawFile, 'a'), ab = times(shot.saved, 'a');
  // (el arranque mudo del AAC se declara al sellar: el sonido queda ese tanto antes que en el crudo, a propósito)
  const cebado = aa.length ? segundosMudos(shot) : 0;
  if (aa.length) assert.ok(cebado > 0 && cebado < 0.09, 'el arranque mudo del AAC va declarado: ' + cebado);
  const off = aa.length ? ab[0] - aa[0] + cebado : va.slice(1).map((t, i) => vb[i + 1] - t).sort((x, y) => x - y)[(va.length - 1) >> 1];   // (sin sonido: el corrimiento típico)
  if (aa.length) assert.ok(Math.max(...aa.map((t, i) => Math.abs((ab[i] - ab[0]) - (t - aa[0])) * 1000)) < 1, 'el sonido queda como estaba');
  const shifts = va.slice(1).map((t, i) => Math.abs(vb[i + 1] - off - t) * 1000).sort((x, y) => x - y);
  // (la entrega espera al cuadro de la cámara hasta 0,75 de hueco —ESPERA, index.html—; el desfase con el sonido lo mide la claqueta de video-pro)
  const tope = (shot.ficha && shot.ficha.recuperados ? 3 : 1.75) * 1000 / fps + 2;
  assert.ok(shifts[Math.floor(shifts.length / 2)] <= Math.min(20, 500 / fps) && shifts[shifts.length - 1] < tope, 'cada cuadro, junto a su sonido de antes (mediana ≤ medio cuadro, ninguno más de ' + tope.toFixed(1) + ' ms): ' + JSON.stringify([shifts[Math.floor(shifts.length / 2)], shifts[shifts.length - 1]]));
}

// La cadencia fija, con horas inventadas (escala de 30000, como la de Chrome): un cuadro por hueco de
// 1/24 s, entregado con los refrescos de una pantalla de 60 Hz (a la hora o 8,3 ms tarde) y ruido.
function cadence() {
  const d = 1250, noise = k => ((k * 7919) % 61) - 30;
  const track = (stamps) => {
    const durations = stamps.map((t, i) => (i < stamps.length - 1 ? stamps[i + 1] - t : 0));
    return { sizes: stamps.map(() => 1), durations, anyCts: false, handler: 'vide', timescale: 30000, start: 9000, mdhd: new Uint8Array(44) };
  };
  const grid = (slots, late = k => (k % 2 ? 250 : 0) + noise(k)) => [slots[0] * d + 700, ...slots.slice(1).map(k => k * d + late(k))].map(Math.round);
  const run = (slots, late) => { const t = track(grid(slots, late)); return { r: steady(t, 24), t }; };
  const plain = run(Array.from({ length: 120 }, (_, i) => 100 + i));
  assert.ok(plain.r && plain.r.gaps === 0 && plain.t.durations.every(v => v === d), 'a 60 Hz: cadencia constante, sin huecos: ' + JSON.stringify(plain.r));
  assert.ok(plain.r.moved90 <= 10, 'cada cuadro se mueve poco (9 de cada 10, ≤ 10 ms): ' + plain.r.moved90);
  const holed = run(Array.from({ length: 120 }, (_, i) => 100 + i + (i >= 60 ? 1 : 0)));
  assert.ok(holed.r && holed.r.gaps === 1 && holed.t.durations[59] === 2 * d && holed.t.durations.filter(v => v !== d).length === 1, 'un hueco que la página se saltó sigue siendo hueco (ese cuadro dura dos): ' + JSON.stringify(holed.r));
  const tardy = run(Array.from({ length: 120 }, (_, i) => 100 + i), k => (k === 150 ? 1150 : (k % 2 ? 250 : 0)) + noise(k));
  assert.ok(tardy.r && tardy.r.gaps === 0 && tardy.t.durations.every(v => v === d), 'un cuadro suelto que llegó tarde vuelve a su hueco: ' + JSON.stringify(tardy.r));
  const thirty = track(Array.from({ length: 120 }, (_, i) => i * 1000 + noise(i)));
  assert.equal(steady(thirty, 24), null, 'una toma a 30 por segundo no se hace pasar por una de 24');
  step('la cadencia fija, con horas inventadas', { constante: plain.r, hueco: holed.r, tarde: tardy.r });
}

// La toma de FILM: 24 cuadros por segundo, declarados así, con los cuadros y el sonido del grabador.
function checkFilm(name, shot) {
  assert.match(shot.suggested, /\.mp4$/, 'se guarda como .mp4');
  assert.equal(shot.raw.sealedType, 'video/mp4');
  const after = inspect(shot.saved).info, probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,r_frame_rate,avg_frame_rate,start_time,duration', '-of', 'json', shot.saved]).toString());
  const video = probe.streams.find(s => s.codec_type === 'video'), audio = probe.streams.find(s => s.codec_type === 'audio');
  assert.deepEqual(after.top, ['ftyp', 'moov', 'mdat']);
  assert.equal(video.codec_name, 'h264');
  assert.ok(audio && audio.codec_name === 'aac', 'con sonido AAC');
  assert.deepEqual([video.r_frame_rate, video.avg_frame_rate], ['24/1', '24/1'], 'cadencia constante de 24: ' + JSON.stringify(video));
  assert.equal(after.tracks.find(t => t.handler === 'vide').sttsEntries, 1, 'una sola duración para todos los cuadros');
  const a = packets(shot.rawFile), b = packets(shot.saved);
  assert.equal(a.length, b.length, 'mismo número de paquetes');
  const pick = (rows, stream) => rows.filter(r => r[0] === stream);
  // (la pista de vídeo y la de sonido, cada una con sus cuadros idénticos, en el mismo orden)
  for (const stream of new Set(a.map(r => r[0]))) {
    const ra = pick(a, stream), rb = pick(b, stream);
    assert.equal(ra.length, rb.length);
    for (let i = 0; i < ra.length; i++) assert.equal(ra[i][5], rb[i][5], 'paquete ' + i + ' de la pista ' + stream + ' idéntico');
  }
  // los cuadros se mueven poco de donde los puso el grabador, y el sonido no se mueve
  const times = (file, kind) => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', kind, '-show_entries', 'packet=pts_time', '-of', 'json', file]).toString()).packets.map(p => +p.pts_time).sort((x, y) => x - y);
  const va = times(shot.rawFile, 'v'), vb = times(shot.saved, 'v'), aa = times(shot.rawFile, 'a'), ab = times(shot.saved, 'a');
  const shifts = va.slice(1).map((t, i) => Math.abs(vb[i + 1] - (ab[0] - aa[0] + segundosMudos(shot)) - t) * 1000).sort((x, y) => x - y);
  const audioShift = Math.max(...aa.map((t, i) => Math.abs((ab[i] - ab[0]) - (t - aa[0])) * 1000));
  assert.ok(audioShift < 1, 'el sonido queda como estaba: ' + audioShift);
  // (v173: un cuadro que el bucle de la toma recuperó tarde vuelve a su hueco, hasta tres cuadros atrás)
  assert.ok(shifts[Math.floor(shifts.length / 2)] <= 20 && shifts[shifts.length - 1] < (shot.ficha && shot.ficha.recuperados ? 3 : 1.75) * 1000 / 24 + 2, 'cada cuadro, junto a su sonido de antes (mediana ≤ medio cuadro, ninguno más de un cuadro): ' + JSON.stringify([shifts[Math.floor(shifts.length / 2)], shifts[shifts.length - 1]]));
  const lead = Number(video.start_time) || 0;
  assert.ok(lead < 0.25 && Math.abs(Number(video.duration) - Number(audio.duration)) < 0.4, 'la imagen empieza con el sonido: ' + JSON.stringify([video.start_time, video.duration, audio.start_time, audio.duration]));
  // la caja de color sigue en el archivo y dice lo que hay: primarios y matriz BT.709, rango completo
  // (así lo escribe el codificador; la curva es la de sRGB, la del lienzo)
  const bytes = fs.readFileSync(shot.saved), at = bytes.indexOf('colrnclx', 0, 'latin1');
  assert.ok(at > 0, 'lleva caja de color (colr nclx)');
  const colr = [bytes.readUInt16BE(at + 8), bytes.readUInt16BE(at + 10), bytes.readUInt16BE(at + 12), bytes[at + 14] >> 7];
  assert.ok(colr[0] === 1 && colr[2] === 1, 'BT.709: ' + colr);
  execFileSync('ffmpeg', ['-v', 'error', '-xerror', '-i', shot.saved, '-f', 'null', '-']);
  step(name, { cuadros: vb.length, cadencia: video.r_frame_rate, color: colr.join('/'), movidoMs: { mediana: +shifts[Math.floor(shifts.length / 2)].toFixed(1), max: +shifts[shifts.length - 1].toFixed(1) }, sonidoDesde: audio.start_time });
}

(async () => {
  cadence();
  const browser = await launch();
  try {
    // (lee motores por su global, sin pasar por la interfaz: los pide ya cargados)
    const { page, errors } = await openFlip(browser, { todoCargado: true, sceneCamera: { scene: 'roomLit', w: 720, h: 1280, fps: 30 } });
    await page.locator('#deckModeSwitch').click();
    check('toma corta sin sonido', await take(page, 'corta', 3.5), false);

    // Con sonido y lo bastante larga para que el grabador cierre varios tramos: es el caso en
    // que la cabecera original declara duración 0.
    await page.evaluate(() => { flipAudioSettings.audioMode = 'on'; });
    const long = await take(page, 'larga', 13);
    check('toma larga con sonido', long, true);
    // El original, según cuántos tramos haya cerrado el grabador, declara su duración o declara 0.
    // No depende de FLIP, así que solo se anota; lo que se exige es cómo queda el archivo guardado.
    const rawInfo = inspect(long.rawFile).info;
    step('el original largo, tal como lo escribe el navegador', { tramos: rawInfo.fragments, duracionDeclarada: rawInfo.mvhd.seconds, cuadrosEnElIndice: rawInfo.tracks.map(t => t.samplesInTable) });
    assert.deepEqual(errors, [], 'sin errores de página');

    // ── El conversor no pierde tomas ──
    const raw = fs.readFileSync(long.rawFile), flat = fs.readFileSync(long.saved);
    const again = await flatten(new Blob([flat], { type: 'video/mp4' }));
    assert.equal(again.info.changed, false, 'un MP4 de una pieza se deja como está');
    const junk = new Blob([Buffer.from('esto no es un vídeo, ni lo parece'.repeat(40))], { type: 'video/mp4' });
    assert.equal((await flatten(junk)).blob, junk, 'un archivo ilegible vuelve tal cual');
    // Cortado a media escritura (la página se cerró): se salva lo que esté entero.
    const cut = await flatten(new Blob([raw.subarray(0, Math.round(raw.length * 0.6))], { type: 'video/mp4' }));
    const cutFile = path.join(out, 'cortado.mp4');
    fs.writeFileSync(cutFile, Buffer.from(await cut.blob.arrayBuffer()));
    if (cut.info.changed) {
      execFileSync('ffmpeg', ['-v', 'error', '-xerror', '-i', cutFile, '-f', 'null', '-']);
      assert.deepEqual(inspect(cutFile).info.top, ['ftyp', 'moov', 'mdat']);
    }
    step('conversor: deja en paz lo que ya está bien, lo ilegible y lo cortado', { cortado: cut.info.changed ? cut.info.seconds + ' s rescatados' : cut.info.reason });

    // ── Una grabación a la vez ──
    // Dos toques seguidos al disparador (al empezar o al parar) arrancaban dos grabaciones; la que nadie
    // paraba seguía viva y entregaba sus tramos a las tomas siguientes. Se cuentan los grabadores.
    await page.evaluate(() => {
      const Real = window.MediaRecorder; window.__recs = [];
      window.MediaRecorder = class extends Real { constructor(...args) { super(...args); window.__recs.push(this); } };
      window.MediaRecorder.isTypeSupported = Real.isTypeSupported.bind(Real);
    });
    const recorders = () => page.evaluate(() => ({ made: window.__recs.length, live: window.__recs.filter(r => r.state !== 'inactive').length, current: recorder ? recorder.state : null }));
    const tapTwice = () => page.evaluate(() => { const shutter = document.getElementById('deckShutter'); shutter.click(); shutter.click(); });
    await page.waitForFunction(() => !_flipRecBusy(), null, { timeout: 8000 });   // (la toma anterior acaba de cerrarse: durante ese cierre el disparador no arranca otra, a propósito)
    await tapTwice();                                             // dos toques al empezar: una sola grabación
    await page.waitForFunction(() => recorder && recorder.state === 'recording', null, { timeout: 15000 });
    await page.waitForTimeout(2500);
    assert.deepEqual(await recorders(), { made: 1, live: 1, current: 'recording' }, 'dos toques al empezar arrancan una sola grabación');
    const [twiceFile] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), tapTwice()]);   // dos toques al parar: se para y no arranca otra
    await page.waitForTimeout(1500);
    assert.deepEqual(await recorders(), { made: 1, live: 0, current: null }, 'dos toques al parar no arrancan otra grabación');
    const twiceSaved = path.join(out, 'dos-toques.mp4');
    await twiceFile.saveAs(twiceSaved);
    execFileSync('ffmpeg', ['-v', 'error', '-xerror', '-i', twiceSaved, '-f', 'null', '-']);
    assert.deepEqual(inspect(twiceSaved).info.top, ['ftyp', 'moov', 'mdat']);
    const after = await take(page, 'despues', 3);                 // y la toma siguiente sale limpia
    assert.deepEqual(inspect(after.rawFile).info.top.filter(type => type === 'ftyp' || type === 'moov'), ['ftyp', 'moov'], 'la toma siguiente trae una sola grabación');
    assert.deepEqual(await recorders(), { made: 2, live: 0, current: null });
    step('una grabación a la vez: ni dos toques al empezar ni dos al parar dejan otra viva', await recorders());

    // ── El sonido de la toma ──
    // Sin salida física mientras nadie escucha (donde el navegador lo ofrece): es lo que evita la toma muda
    // al volver a grabar a los pocos segundos en Android. Con el monitor puesto vuelve la salida normal.
    const sink = () => page.evaluate(() => { const ctx = flipAudioEngine.ctx; return !ctx || typeof ctx.setSinkId !== 'function' ? null : (ctx.sinkId && ctx.sinkId.type) || String(ctx.sinkId); });
    const mudo = await sink();
    if (mudo !== null) {
      const enReposo = await page.evaluate(() => IS_ANDROID) ? 'none' : '';      // (v173: solo en Android; en lo demás ese reloj perdía sonido)
      assert.equal(mudo, enReposo, 'el motor de sonido graba con la salida que toca');
      await page.evaluate(() => flipAudioEngine._setMonitoring(true)); await page.waitForTimeout(300);
      assert.equal(await sink(), '', 'con el monitor puesto, la salida normal');
      await page.evaluate(() => flipAudioEngine._setMonitoring(false)); await page.waitForTimeout(300);
      assert.equal(await sink(), enReposo);
    }
    // Si el micrófono se queda colgado, la toma arranca igual (sin sonido) y el disparador no se traba.
    await page.evaluate(() => { window.__prepara = flipAudioEngine.prepareForRecording; flipAudioEngine.prepareForRecording = () => new Promise(() => {}); });
    await page.waitForFunction(() => !_flipRecBusy());
    const hungAt = Date.now();
    await page.locator('#deckShutter').click();
    await page.waitForFunction(() => recorder && recorder.state === 'recording', null, { timeout: 9000 });
    const hungMs = Date.now() - hungAt;
    assert.ok(hungMs >= 3500 && hungMs < 7000, 'arranca al vencer la espera del sonido: ' + hungMs + ' ms');
    await page.waitForTimeout(1200);
    const [hungFile] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.locator('#deckShutter').click()]);
    const hungSaved = path.join(out, 'sin-microfono.mp4');
    await hungFile.saveAs(hungSaved);
    assert.equal(streams(hungSaved).streams.some(s => s.codec_type === 'audio'), false, 'esa toma va sin sonido');
    await page.evaluate(() => { flipAudioEngine.prepareForRecording = window.__prepara; });
    await page.waitForFunction(() => !recorder && !_flipRecBusy());
    step('sonido: sin salida física al grabar, y un micrófono colgado no traba el disparador', { salida: mudo, arrancaA: hungMs });

    // ── Tramos de otra grabación dentro del archivo ──
    // Lo que escribían las tomas con una grabación viva de más: sus tramos intercalados, con su propio
    // reloj y su propia numeración. El conversor se queda con la grabación de la imagen y sale el mismo
    // archivo que sin intrusos.
    const boxes = buffer => { const list = []; for (let off = 0; off + 8 <= buffer.length;) { const size = buffer.readUInt32BE(off); if (size < 8) break; list.push({ type: buffer.toString('latin1', off + 4, off + 8), bytes: buffer.subarray(off, off + size) }); off += size; } return list; };
    const pairs = list => { const found = []; list.forEach((box, i) => { if (box.type === 'moof' && list[i + 1] && list[i + 1].type === 'mdat') found.push(Buffer.concat([box.bytes, list[i + 1].bytes])); }); return found; };
    const mineBoxes = boxes(raw), mine = pairs(mineBoxes), others = pairs(boxes(fs.readFileSync(after.rawFile)));
    assert.ok(mine.length >= 1 && others.length >= 1, 'hay tramos que mezclar');   // (según el navegador, la toma larga sale en uno o en varios tramos)
    const mixed = [others[0], ...mineBoxes.filter(box => box.type === 'ftyp' || box.type === 'moov').map(box => box.bytes)];
    for (let i = 0; i < Math.max(mine.length, others.length - 1); i++) { if (mine[i]) mixed.push(mine[i]); if (others[i + 1]) mixed.push(others[i + 1]); }
    // (con la misma cadencia fija con que se selló la toma larga: así sale idéntica a ella)
    const sello = long.ficha && long.ficha.archivo && long.ficha.archivo.cadencia ? { fps: long.ficha.archivo.cadencia.fps, faltaron: long.ficha.faltaron, cebado: long.ficha.archivo.cebado } : {};
    const sorted = await flatten(new Blob([Buffer.concat(mixed)], { type: 'video/mp4' }), sello);
    assert.equal(sorted.info.changed, true);
    assert.equal(sorted.info.foreign, others.length, 'los tramos de la otra grabación se dejan fuera');
    const sortedFile = path.join(out, 'mezclado.mp4');
    fs.writeFileSync(sortedFile, Buffer.from(await sorted.blob.arrayBuffer()));
    assert.deepEqual(packets(sortedFile), packets(long.saved), 'sale la misma toma, cuadro por cuadro, que sin intrusos');
    assert.equal((await flatten(new Blob([raw], { type: 'video/mp4' }))).info.foreign, 0, 'una toma normal no tiene tramos ajenos');
    step('conversor: aparta los tramos de otra grabación', { ajenos: sorted.info.foreign, propios: sorted.info.fragments });

    // ── FILM: 24 cuadros por segundo, a paso fijo ──
    await page.evaluate(() => { _setCamFamily('FILM'); camVariant = 'RETRATO400'; _applyCamState(); });
    await page.waitForFunction(() => camFamily === 'FILM' && flipFilm.state().frame > 5, null, { timeout: 20000 });
    const film = await take(page, 'film', 4);
    checkFilm('FILM a 24 cuadros por segundo, declarados así', film);
    assert.deepEqual(errors, [], 'sin errores de página');
    console.log('VIDEO-FILE PASS');
  } finally { await browser.close(); }
})().catch(error => { console.error('VIDEO-FILE FAIL\n', error); process.exit(1); });
