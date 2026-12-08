// Contrato, salidas y cancelación de MOVIMIENTO, con el módulo aislado del editor.
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { launch, URL: base } = require('./lib/harness.cjs');
const { lista, estado, exporta } = require('../docs/movimiento.js');
const { lee: leeGif } = require('../docs/gif.js');

const rutaModulo = path.join(__dirname, '..', 'docs', 'movimiento.js');
const MiB = 1024 * 1024;
const paso = mensaje => console.log('✓ ' + mensaje);
const campos = ['dx', 'dy', 'escala', 'giro', 'opacidad', 'recorte', 'ajustesEfecto', 'ejes', 'mascaras', 'ecos', 'envolverX'];
const salida = new URL('__movimiento_prueba__', base.replace(/\/?$/, '/')).href;

function contrato() {
  const ids = ['flotar', 'deslizar', 'latir', 'rebotar', 'entrar', 'temblar', 'crecer', 'efecto', 'ola', 'respirar', 'rastro', 'barrido'];
  assert.equal(typeof exporta, 'function');
  assert.deepEqual(lista().map(({ id }) => id), ids);
  for (const { id, nombre, mandos } of lista()) {
    assert.ok(nombre && mandos.length <= 2, id);
    for (const mando of mandos) assert.ok(mando.min <= mando.def && mando.def <= mando.max && mando.paso > 0, id);
  }
  const ajustes = Object.freeze({ cantidad: .82, ritmo: 2, eje: 'ancho', forma: 'circular' });
  const mixto = Object.freeze([
    'flotar', Object.freeze({ id: 'ola', ajustes: Object.freeze({ eje: 'peso' }) }),
    'barrido', 'efecto', 'rastro',
  ]);
  for (const mov of [...ids, mixto]) {
    for (const i of [0, 1, 4, 13]) {
      assert.deepEqual(estado(mov, ajustes, 0, i), estado(mov, ajustes, 1, i), String(mov));
      const muestra = estado(mov, ajustes, .213, i);
      assert.deepEqual(Object.keys(muestra).sort(), [...campos].sort());
      estado(mov, ajustes, .97, i + 1);
      assert.deepEqual(estado(mov, ajustes, .213, i), muestra, String(mov));
      assert.notEqual(estado(mov, ajustes, .213, i), muestra);
    }
  }
  assert.equal(estado('desconocido', {}, 0).opacidad, 1);
  assert.notEqual(estado('flotar', {}, .3, 0).dy, estado('flotar', {}, .3, 1).dy);
  assert.equal(estado('rebotar', {}, 0).dy, estado('rebotar', {}, .25).dy, 'reposo');
  assert.ok(estado('rebotar', {}, .389).dy > estado('rebotar', {}, .5).dy, 'rebase');
  assert.equal(estado('entrar', {}, .11, 4).opacidad, 0, 'entrada desfasada');
  assert.equal(estado('entrar', {}, .80, 0).opacidad, estado('entrar', {}, .80, 4).opacidad, 'salida simultánea');
  assert.equal(estado('entrar', {}, .91, 4).opacidad, 0);
  assert.equal(estado('crecer', {}, 0).recorte, 0);
  assert.equal(estado('crecer', {}, .61).recorte, 1);
  assert.equal(estado('efecto', {}, .3).ajustesEfecto.t, .3);
  paso('catálogo, bucles exactos, pureza, reposo, rebase y salida simultánea');

  const t = .24, i = 2;
  const baseMov = mixto.slice(0, -1);
  const e = estado(mixto, undefined, t, i);
  const flota = estado('flotar', undefined, t, i);
  assert.equal(e.dx, flota.dx);
  assert.equal(e.dy, flota.dy);
  assert.equal(e.giro, flota.giro);
  assert.deepEqual(e.ejes, estado('ola', { eje: 'peso' }, t, i).ejes);
  assert.deepEqual(e.mascaras, estado('barrido', undefined, t, i).mascaras);
  assert.deepEqual(e.ajustesEfecto, estado('efecto', undefined, t, i).ajustesEfecto);
  assert.equal(estado(['ola', 'ola'], { cantidad: 1, eje: 'ancho' }, 0, 0).ejes.ancho, 1);
  assert.notEqual(estado('ola', ajustes, t, 0).ejes.ancho, estado('ola', ajustes, t, 1).ejes.ancho);
  assert.equal(estado('respirar', ajustes, t, 0).ejes.peso, estado('respirar', ajustes, t, 7).ejes.peso);
  assert.equal(e.ecos.length, 5);
  assert.equal(e.ecos.at(-1).opacidad, .45);
  assert.ok(e.ecos[3].opacidad < .2 && e.ecos[2].opacidad < .08);
  e.ecos.forEach(({ t: retrasado, opacidad, ...copia }, j) => {
    const { opacidad: original, ...referencia } = estado(baseMov, undefined, retrasado, i);
    assert.deepEqual(copia, referencia);
    assert.ok(opacidad < original && (j === 0 || e.ecos[j - 1].opacidad < opacidad));
  });
  assert.equal(estado('barrido', { forma: 'recta' }, .3).mascaras[0].forma, 'recta');
  assert.equal(estado('deslizar', {}, .3).envolverX, true);
  assert.equal(estado(['deslizar', 'flotar'], {}, .99).envolverX, true);
  paso('composición, ejes por letra, geometría y cinco ecos con su propio tiempo');
}

async function pagina(browser, sonda = false) {
  const context = await browser.newContext();
  if (sonda) await context.addInitScript({ path: path.join(__dirname, 'lib', 'sonda-memoria.js') });
  const page = await context.newPage();
  const errores = [];
  page.on('pageerror', error => errores.push(error.message));
  await page.route(salida, route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Movimiento</title>' }));
  await page.goto(salida);
  await page.addScriptTag({ path: rutaModulo });
  return { page, context, errores };
}

function ffmpeg(bytes, formato) {
  return execFileSync('ffmpeg', [
    '-v', 'error', '-xerror', '-i', 'pipe:0', '-fps_mode', 'passthrough',
    '-threads', '1', '-pix_fmt', formato, '-f', 'rawvideo', 'pipe:1',
  ], { input: bytes, maxBuffer: 16 * MiB });
}

async function rinde(page, opciones, grabador = '') {
  const r = await page.evaluate(async ({ opciones, grabador }) => {
    const cuadros = [], progreso = [], grabaciones = [];
    const nativo = window.MediaRecorder, encoder = window.VideoEncoder;
    if (grabador) window.VideoEncoder = undefined;
    window.MediaRecorder = class extends nativo {
      static isTypeSupported(tipo) {
        return (grabador !== 'webm' || tipo.startsWith('video/webm')) && nativo.isTypeSupported(tipo);
      }
      constructor(stream, config) {
        super(stream, config);
        grabaciones.push({ recorder: this, stream });
      }
    };
    try {
      const blob = await flipMovimiento.exporta((ctx, t, medida) => {
        const { ancho, alto, indice } = medida;
        cuadros.push({ t, indice, ancho, alto, duracion: medida.duracion });
        if (!opciones.transparente) {
          ctx.fillStyle = '#314c68';
          ctx.fillRect(0, 0, ancho, alto);
        }
        ctx.fillStyle = indice % 2 ? '#9ae1b1' : '#f4cc83';
        ctx.fillRect(Math.floor(4 + (ancho - 23) * t), 7, 13, alto - 20);
        ctx.fillStyle = '#ca5872';
        ctx.fillRect(Math.floor(ancho * .43), alto - 10, 9, 4);
      }, { ...opciones, onProgreso: p => progreso.push(p) });
      const bytes = await new Promise((resolve, reject) => {
        const lector = new FileReader();
        lector.onload = () => resolve(lector.result.split(',')[1]);
        lector.onerror = reject;
        lector.readAsDataURL(blob);
      });
      return {
        bytes, tipo: blob.type, cuadros, progreso,
        grabaciones: grabaciones.map(({ recorder, stream }) => ({
          mime: recorder.mimeType, estado: recorder.state, pistas: stream.getTracks().map(pista => pista.readyState),
        })),
      };
    } finally {
      window.VideoEncoder = encoder;
      window.MediaRecorder = nativo;
    }
  }, { opciones, grabador });
  assert.equal(r.progreso[0], 0);
  assert.equal(r.progreso.at(-1), 1);
  assert.ok(r.progreso.every((p, i, s) => p >= 0 && p <= 1 && (!i || p >= s[i - 1])));
  return { ...r, bytes: Buffer.from(r.bytes, 'base64') };
}

function compruebaCuadros(r, opciones) {
  const { ancho, alto, cps, duracion, tipo } = opciones;
  const n = tipo === 'imagen' ? 1 : Math.round(cps * duracion);
  const ultimos = r.cuadros.slice(-n);
  assert.equal(ultimos.length, n);
  for (let i = 0; i < n; i++) assert.deepEqual(ultimos[i], { t: i / n, indice: i, ancho, alto, duracion });
}

async function imagenYGif(page) {
  const medidas = { ancho: 64, alto: 40, cps: 20, duracion: 2.35 };
  const imagen = await rinde(page, { ...medidas, tipo: 'imagen' });
  assert.equal(imagen.tipo, 'image/png');
  assert.equal(imagen.bytes.readUInt32BE(16), medidas.ancho);
  assert.equal(imagen.bytes.readUInt32BE(20), medidas.alto);
  assert.equal(ffmpeg(imagen.bytes, 'rgba').length, medidas.ancho * medidas.alto * 4);
  compruebaCuadros(imagen, { ...medidas, tipo: 'imagen' });

  for (const transparente of [false, true]) {
    const gif = await rinde(page, { ...medidas, tipo: 'gif', transparente });
    const cabecera = leeGif(gif.bytes);
    assert.equal(gif.tipo, 'image/gif');
    assert.deepEqual([cabecera.w, cabecera.h], [medidas.ancho, medidas.alto]);
    assert.equal(cabecera.cuadros, 47);
    assert.equal(cabecera.bucle, true);
    assert.equal(cabecera.retardos.reduce((suma, espera) => suma + espera, 0), 235);
    assert.ok(cabecera.retardos.every(espera => espera === 5));
    compruebaCuadros(gif, { ...medidas, tipo: 'gif' });
    const rgba = ffmpeg(gif.bytes, 'rgba');
    const largo = medidas.ancho * medidas.alto * 4;
    assert.equal(rgba.length, largo * 47);
    const alfas = new Set();
    for (let j = 3; j < rgba.length; j += 4) alfas.add(rgba[j]);
    assert.deepEqual([...alfas].sort((a, b) => a - b), transparente ? [0, 255] : [255]);
    if (transparente) {
      const origen = 4 * (medidas.ancho * 10 + 5);
      assert.equal(rgba[origen + 3], 255, 'el primer cuadro pinta allí');
      assert.equal(rgba[largo * 46 + origen + 3], 0, 'el último borra la silueta anterior');
    }
  }
  paso('PNG a t=0 y decodificación de 47 cuadros GIF opacos y pegatina, 2.35 s y alfa de un bit');
}

function cajasMp4(bytes) {
  const cajas = [];
  for (let p = 0; p < bytes.length;) {
    assert.ok(p + 8 <= bytes.length);
    const longitud = bytes.readUInt32BE(p);
    assert.ok(longitud >= 8 && longitud <= bytes.length - p);
    cajas.push(bytes.toString('ascii', p + 4, p + 8));
    p += longitud;
  }
  return cajas;
}

function compruebaVideo(r, medidas, via) {
  const datos = JSON.parse(execFileSync('ffprobe', [
    '-v', 'error', '-count_frames', '-show_entries', 'format=duration:stream=codec_name,width,height,pix_fmt,nb_read_frames',
    '-of', 'json', 'pipe:0',
  ], { input: r.bytes, encoding: 'utf8' }));
  const pista = datos.streams[0], cuadros = Number(pista.nb_read_frames);
  assert.equal(datos.streams.length, 1);
  assert.deepEqual([pista.width, pista.height], [medidas.ancho, medidas.alto]);
  assert.match(pista.pix_fmt, /^yuv420p/);
  assert.ok(Math.abs(Number(datos.format.duration) - medidas.duracion) < .001, via);
  const plan = Math.round(medidas.cps * medidas.duracion);
  assert.ok(via === 'WebCodecs' ? cuadros === plan : cuadros >= Math.ceil(plan * .75) && cuadros <= plan + 1,
    `cuadros por ${via}: ${cuadros} de ${plan}`);
  if (r.tipo === 'video/mp4') {
    assert.deepEqual(cajasMp4(r.bytes), ['ftyp', 'moov', 'mdat']);
  } else {
    assert.equal(r.tipo, 'video/webm');
    const clave = r.bytes.indexOf(Buffer.from([0x44, 0x89, 0x88]));
    const cluster = r.bytes.indexOf(Buffer.from([0x1f, 0x43, 0xb6, 0x75]));
    assert.ok(clave >= 0 && clave < cluster);
    assert.equal(r.bytes.readDoubleBE(clave + 3), medidas.duracion * 1000);
  }
  const plano = ffmpeg(r.bytes, 'rgb24');
  const largo = medidas.ancho * medidas.alto * 3;
  assert.equal(plano.length, cuadros * largo);
  assert.ok(!plano.subarray(0, largo).equals(plano.subarray(plano.length - largo)), 'la pieza cambia de cuadro');
  return { via, tipo: r.tipo, codec: pista.codec_name, cuadros, duracion: Number(datos.format.duration), bytes: r.bytes.length };
}

async function videos(page) {
  const medidas = { tipo: 'video', ancho: 192, alto: 112, cps: 10, duracion: 3.2 };
  assert.ok(await page.evaluate(() => typeof VideoEncoder === 'function'));
  const principal = await rinde(page, medidas);
  compruebaCuadros(principal, medidas);
  assert.deepEqual(principal.grabaciones, []);
  const resultados = [compruebaVideo(principal, medidas, 'WebCodecs')];
  for (const formato of ['preferido', 'webm']) {
    const video = await rinde(page, medidas, formato);
    const [grabada] = video.grabaciones;
    assert.equal(video.grabaciones.length, 1, 'se usó MediaRecorder real con WebCodecs deshabilitado');
    assert.equal(grabada.estado, 'inactive');
    assert.deepEqual(grabada.pistas, ['ended']);
    if (formato === 'webm') assert.match(grabada.mime, /^video\/webm/);
    resultados.push(compruebaVideo(video, medidas, 'MediaRecorder ' + formato));
  }
  paso('video cuadro por cuadro y respaldo nativo MediaRecorder, pistas cerradas');
  return resultados;
}

async function cancela(browser) {
  const { page, context, errores } = await pagina(browser, true);
  const cdp = await context.newCDPSession(page);
  try {
    async function mide() {
      await cdp.send('HeapProfiler.collectGarbage');
      const h = await cdp.send('Runtime.getHeapUsage');
      const { total, lienzos2d } = await page.evaluate(() => __mem.snap(false));
      return { lienzos: lienzos2d, imagen: total, heap: h.usedSize, buffers: h.backingStorageSize || 0 };
    }
    const antes = await mide();
    await page.evaluate(() => {
      const control = new AbortController();
      const muestra = { control, progreso: 0 };
      window.cancelacion = muestra;
      __mem.reset();
      muestra.salida = flipMovimiento.exporta((ctx, t) => {
        muestra.lienzo = ctx.canvas;
        const { width, height } = ctx.canvas;
        ctx.fillStyle = '#154265';
        ctx.fillRect(0, 0, width, height);
        ctx.fillStyle = '#f2c989';
        ctx.fillRect(Math.round(t * (width - 200)), 30, 199, height - 60);
        if (muestra.progreso >= .50) {
          muestra.pausa = true;
          return new Promise(() => {});
        }
      }, { tipo: 'gif', ancho: 1080, alto: 1920, cps: 20, duracion: 3,
        signal: control.signal, onProgreso: p => { muestra.progreso = p; } })
        .then(() => 'resuelta', error => error.name);
    });
    await page.waitForFunction(() => window.cancelacion.pausa);
    const durante = await mide();
    const cancelada = await page.evaluate(async () => {
      const muestra = window.cancelacion;
      muestra.control.abort();
      const nombre = await muestra.salida;
      __mem.stop();
      const picoLienzos = __mem.peak().lienzos2d;
      return { nombre, progreso: muestra.progreso, medidas: [muestra.lienzo.width, muestra.lienzo.height], picoLienzos };
    });
    const despues = await mide();
    assert.equal(cancelada.nombre, 'AbortError');
    assert.ok(cancelada.progreso >= .50 && cancelada.progreso < 1);
    assert.deepEqual(cancelada.medidas, [0, 0]);
    assert.ok(durante.lienzos - antes.lienzos >= 1080 * 1920 * 4, 'el lienzo estaba tomado a mitad');
    assert.ok(durante.buffers - antes.buffers > 8 * MiB, 'el codificador tenía búferes a mitad');
    assert.equal(despues.imagen, antes.imagen, 'los lienzos vuelven al nivel de partida');
    assert.ok(despues.buffers <= antes.buffers + MiB, 'los búferes de exportación se liberan tras GC');
    assert.deepEqual(errores, []);
    paso('cancelación a mitad de 1080 × 1920, lienzo liberado y búferes devueltos');
    return { antes, durante, despues, ...cancelada };
  } finally { await context.close(); }
}

(async () => {
  contrato();
  const browser = await launch();
  try {
    const memoria = await cancela(browser);
    const { page, context, errores } = await pagina(browser);
    const video = await (async () => {
      try {
        await imagenYGif(page);
        const mediciones = await videos(page);
        assert.deepEqual(errores, []);
        return mediciones;
      } finally { await context.close(); }
    })();
    const resultado = process.env.FLIP_MOVIMIENTO_RESULTADOS;
    if (resultado) fs.writeFileSync(resultado, JSON.stringify({ chrome: browser.version(), memoria, video }, null, 2));
    console.log('MOVIMIENTO PASS');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
