// SONO · la entrada de archivos dentro del aparato (gancho maquina.entrada del base). Sin gancho, el diálogo de
// siempre. Con un gancho que la toma: fases en orden leyendo → confirmar → copiando → null sin abrir el diálogo,
// avance por archivo, ELEGIR MENOS y VOLVER por sus acciones (las de una entrada terminada no hacen nada); Escape,
// otro módulo u otro aparato a media lectura la cancelan sin tareas huérfanas. Si el gancho dice que no, el diálogo.
'use strict';
const assert = require('node:assert/strict');
const { launch } = require('./lib/harness.cjs');
const { abrir, onda, entrar } = require('./lib/sono-local.cjs');

// PCM en silencio de más de 1 MiB: la huella se lee en varios trozos.
function largo(segundos = 140) {
  const tasa = 16000, n = tasa * segundos, b = Buffer.alloc(44 + 2 * n);
  b.write('RIFF'); b.writeUInt32LE(b.length - 8, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(tasa, 24); b.writeUInt32LE(2 * tasa, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36);
  b.writeUInt32LE(2 * n, 40);
  return { name: 'largo.wav', mimeType: 'audio/wav', buffer: b };
}

// Todo aparato que se registre desde ahora trae un gancho de prueba. Se cuentan los diálogos del estante que se
// abren y los trozos de huella que se piden (con __lento, cada uno tarda).
function sonda() {
  Object.assign(window, { __fases: [], __toma: true, __abiertos: 0, __huellas: 0, __lento: 0, __e: null });
  const registrar = flipSonoAparatos.registrar;
  flipSonoAparatos.registrar = def => registrar({ ...def, crear(lienzo, mando) {
    const maquina = def.crear(lienzo, mando);
    maquina.entrada = e => {
      __fases.push({ ap: def.id, fase: e.fase, avance: e.avance, fraccion: e.fraccion, temporal: e.temporal });
      __e = e;
      return __toma;
    };
    return maquina;
  } });
  const showModal = HTMLDialogElement.prototype.showModal;
  HTMLDialogElement.prototype.showModal = function () { if (this.id === 'sonoEstante') __abiertos++; return showModal.call(this); };
  const digest = crypto.subtle.digest.bind(crypto.subtle);
  crypto.subtle.digest = async (...a) => { __huellas++; if (__lento) await new Promise(r => setTimeout(r, __lento)); return digest(...a); };
}

(async () => {
  const browser = await launch();
  try {
    const { page, errors } = await abrir(browser);
    let elegidos = 0;
    page.on('filechooser', () => elegidos++);
    const listo = id => page.locator('#sonoPlayer[data-aparato="' + id + '"][data-listo="si"]').waitFor({ timeout: 20000 });
    const esperar = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 20000 });
    const entrada = () => page.evaluate(() => flipSonoAparatos.datos()?.entrada ?? null);
    async function elegir(archivos, como = () => page.locator('#sonoArchivos').click()) {
      const [selector] = await Promise.all([page.waitForEvent('filechooser'), como()]);
      await selector.setFiles(archivos);
    }
    const limpiar = () => page.evaluate(() => { __fases.length = 0; });
    const fases = () => page.evaluate(() => __fases.map(f => f.fase));
    const sinDialogo = () => page.evaluate(() => ({ abiertos: __abiertos, abierto: !!document.querySelector('#sonoEstante')?.open }));
    const cerca = (a, b) => Math.abs(a - b) < .05;

    // 0 · Sin gancho, el diálogo de siempre (y la base sabe en qué fase va).
    await listo('casetera');
    await elegir([onda()]);
    await page.locator('#sonoGuardar').waitFor();
    assert.equal(await entrada(), 'confirmar');
    await page.locator('#sonoVolver').click();
    await esperar(() => !document.querySelector('#sonoEstante').open && flipSonoAparatos.datos().entrada === null);
    console.log('✓ sin gancho: el diálogo de siempre');

    // 1 · El gancho entra con el código del aparato: se suelta y se vuelve a pedir al cambiar.
    await page.evaluate(sonda);
    await page.evaluate(() => flipSonoAparatos.cambiar('estereo'));
    await listo('estereo');
    await page.evaluate(() => flipSonoAparatos.cambiar('casetera'));
    await listo('casetera');

    // 2 · El aparato toma la lectura y la decisión: el diálogo no se abre.
    await elegir([onda(), onda(550)]);
    await esperar(() => __fases.some(f => f.fase === 'confirmar'));
    const decide = await page.evaluate(() => ({ fases: __fases.map(f => [f.fase, f.avance, f.fraccion]),
      e: { ...__e, acciones: Object.keys(__e.acciones) } }));
    assert.deepEqual(decide.fases, [['leyendo', null, 0], ['leyendo', { archivo: 0, fraccion: 1 }, .5],
      ['leyendo', { archivo: 1, fraccion: 1 }, 1], ['confirmar', { archivo: 1, fraccion: 1 }, 1]]);
    const { archivos, ...resto } = decide.e;
    assert.deepEqual(archivos.map(a => [a.nombre, a.bytes, cerca(a.duracion, 24)]), [['tono-330.wav', 768044, true], ['tono-550.wav', 768044, true]]);
    assert.deepEqual(resto, { fase: 'confirmar', lugar: 1, bytes: 1536088, avance: { archivo: 1, fraccion: 1 }, fraccion: 1,
      titulo: 'tono-330', pistas: 2, anterior: null, motivo: '', fallida: false, libre: 1024 ** 3, copia: 1536088,
      puede: { guardar: true, sesion: true }, acciones: ['guardar', 'sesion', 'menos', 'cancelar'] });
    assert.deepEqual(await sinDialogo(), { abiertos: 0, abierto: false });
    assert.equal(await entrada(), 'confirmar');
    console.log('✓ lectura con avance por archivo y decisión dentro del aparato, sin diálogo');

    // 3 · ELEGIR MENOS por su acción: termina esa entrada y empieza otra con el lote nuevo.
    await limpiar();
    await elegir([onda(440)], () => page.evaluate(() => __e.acciones.menos()));
    await esperar(() => __fases.some(f => f.fase === 'confirmar'));
    const menos = await page.evaluate(() => ({ fases: __fases.map(f => f.fase), nombres: __e.archivos.map(a => a.nombre), pistas: __e.pistas, lugar: __e.lugar }));
    assert.deepEqual(menos, { fases: [null, 'leyendo', 'leyendo', 'confirmar'], nombres: ['tono-440.wav'], pistas: 1, lugar: 1 });
    console.log('✓ ELEGIR MENOS desde el aparato');

    // 4 · Guardar por su acción: copiando y al terminar null, con la carpeta en la mano; nunca el diálogo.
    await page.evaluate(() => { window.__viejo = __e; __e.acciones.guardar(); });
    await page.locator('#sonoPlayer[data-puerta="mano"]').waitFor();
    const copia = await page.evaluate(async () => ({ fases: __fases.map(f => f.fase), temporal: __fases.find(f => f.fase === 'copiando')?.temporal,
      pista: (await flipSonoEstante.lista())[0].pistas.map(p => [p.titulo, Math.round(p.duracion)]) }));
    const unicas = copia.fases.filter((f, i, a) => f !== a[i - 1]);
    assert.deepEqual(unicas, [null, 'leyendo', 'confirmar', 'copiando', null]);
    assert.deepEqual(copia.pista, [['tono-440', 24]]);
    assert.equal(copia.temporal, false);
    assert.deepEqual(await sinDialogo(), { abiertos: 0, abierto: false });
    assert.equal(await entrada(), null);
    // Las acciones de una entrada terminada no hacen nada.
    const antes = [elegidos, (await fases()).length];
    await page.evaluate(() => { const a = __viejo.acciones; a.guardar(); a.sesion(); a.menos(); a.cancelar(); });
    await page.waitForTimeout(400);
    assert.deepEqual([elegidos, (await fases()).length], antes);
    assert.equal(await page.locator('#sonoPlayer[data-puerta="mano"]').count(), 1);
    console.log('✓ leyendo → confirmar → copiando → null; acciones viejas sin efecto');

    // 5 · VOLVER por su acción, al decidir: nada se guarda.
    await page.keyboard.press('Escape');   // (la carpeta vuelve al estante)
    await page.locator('#sonoArchivos').waitFor();
    await limpiar();
    await elegir([onda(550)]);
    await esperar(() => __fases.some(f => f.fase === 'confirmar'));
    assert.equal(await page.evaluate(() => __e.lugar), 2);
    await page.evaluate(() => __e.acciones.cancelar());
    await esperar(() => __fases.at(-1).fase === null);
    assert.deepEqual(await page.evaluate(async () => [(await flipSonoEstante.lista())[1], flipSonoAparatos.datos().entrada]), [null, null]);
    assert.deepEqual(await sinDialogo(), { abiertos: 0, abierto: false });
    console.log('✓ cancelar desde el aparato');

    // 6 · A media lectura (trozos lentos): Escape, otro módulo y otro aparato cancelan; la lectura se detiene.
    async function aMedias(fn, comoSigue) {
      await page.evaluate(() => { __fases.length = 0; __lento = 300; });
      await elegir([largo()]);
      await esperar(() => __fases.some(f => f.fase === 'leyendo' && f.avance));
      const h0 = await page.evaluate(() => __huellas);
      await fn();
      await esperar(() => __fases.at(-1).fase === null);
      await page.waitForTimeout(1500);
      const r = await page.evaluate(h0 => ({ extra: __huellas - h0, fases: [...new Set(__fases.map(f => f.ap + ':' + f.fase))],
        abierto: !!document.querySelector('dialog[open]'), abiertos: __abiertos }), h0);
      assert.ok(r.extra <= 1, comoSigue + ': la lectura siguió (' + r.extra + ' trozos de más)');
      assert.deepEqual(r.fases, ['casetera:leyendo', 'casetera:null'], comoSigue);
      assert.deepEqual([r.abierto, r.abiertos], [false, 0], comoSigue + ': sin diálogos');
      await page.evaluate(() => { __lento = 0; });
    }
    await aMedias(() => page.keyboard.press('Escape'), 'Escape');
    assert.equal(await entrada(), null);
    await aMedias(async () => {
      await page.evaluate(() => flipShell.goModule('cam'));
      await esperar(() => flipShell.module() === 'cam' && !flipSonoAparatos.datos());
    }, 'otro módulo');
    await entrar(page);
    await listo('casetera');
    await aMedias(async () => {
      await page.evaluate(() => flipSonoAparatos.cambiar('estereo'));
      await listo('estereo');
    }, 'otro aparato');
    assert.equal(await entrada(), null);
    assert.deepEqual(await page.evaluate(async () => (await flipSonoEstante.lista()).map(c => c?.titulo ?? null)), ['tono-440', null, null, null, null, null]);
    console.log('✓ Escape, otro módulo y otro aparato a media lectura: sin tareas huérfanas ni diálogos');

    // 7 · Si el gancho dice que no, el diálogo de siempre; el aparato igual se entera de cada fase.
    await page.evaluate(() => flipSonoAparatos.cambiar('casetera'));
    await listo('casetera');
    await page.evaluate(() => { __fases.length = 0; __toma = false; });
    await elegir([onda()]);
    await page.locator('#sonoGuardar').waitFor();
    assert.ok((await page.evaluate(() => __abiertos)) >= 1);
    await page.locator('#sonoVolver').click();
    await esperar(() => __fases.at(-1).fase === null && !document.querySelector('#sonoEstante').open);
    assert.deepEqual((await fases()).filter((f, i, a) => f !== a[i - 1]), ['leyendo', 'confirmar', null]);
    console.log('✓ gancho que responde falso: el diálogo de siempre');

    assert.deepEqual(errors, []);
    console.log('SONO · entrada de archivos dentro del aparato: fases, acciones y cancelación limpia');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
