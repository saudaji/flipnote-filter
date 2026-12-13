// SONO · computadora: las dos pieles (A y B, docs/sono-pieles.js) cableadas a la máquina real. La fábrica queda
// idéntica a la de antes (mismos píxeles y mismas teclas) salvo «Ver», que abre el selector de apariencia: la X y
// Escape cancelan, un toque elige y cierra, la elección se recuerda al recargar y cambiar de apariencia no toca lo que
// suena (pista, tiempo, volumen, pausa). En cada piel: la entrada de archivos con sus fases dentro del dibujo (sin el
// diálogo del base), guardar, sonar, pausa, alto (noche) y despertar, siguiente y anterior, la lista (toque, doble
// toque y arrastre), posición, volumen, patrón ‹ › y su banco, ampliar y volver, Biblioteca (carpeta y abrir
// selección), MESA entrar y salir, nada se mueve sin música, y las teclas ≥ 44 px sin encimarse a 741 × 395,
// 395 × 741 y 803 × 227. Al final, el préstamo de la casetera. Cero errores de página. Los nombres propios de las
// pieles se leen del módulo (MOD), nunca se escriben aquí.
// Uso: FLIP_URL=http://127.0.0.1:8760 node tests/sono-mods.cjs   (SONO_MODS_FOTOS=<carpeta> guarda capturas)
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { launch } = require('./lib/harness.cjs');
const { abrir, entrar } = require('./lib/sono-local.cjs');

const paso = t => console.log('✓ ' + t);
const FOTOS = process.env.SONO_MODS_FOTOS || '';
if (FOTOS) fs.mkdirSync(FOTOS, { recursive: true });
// La computadora de antes de las apariencias (para comparar la fábrica píxel a píxel).
const ANTES = '3a85a71';
const viejo = execFileSync('git', ['show', ANTES + ':docs/sono-computadora.js'], { cwd: path.join(__dirname, '..'), encoding: 'utf8', maxBuffer: 1 << 24 });

// Música sintética: graves, medios, agudos y ruido, para que los medidores de las pieles tengan qué medir.
function musica(base = 70, segundos = 24, nombre) {
  const tasa = 16000, n = tasa * segundos, b = Buffer.alloc(44 + 2 * n);
  b.write('RIFF'); b.writeUInt32LE(b.length - 8, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(tasa, 24); b.writeUInt32LE(2 * tasa, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36);
  b.writeUInt32LE(2 * n, 40);
  let semilla = 7;
  const azar = () => ((semilla = (1664525 * semilla + 1013904223) >>> 0) / 4294967296) - .5;
  for (let i = 0; i < n; i++) {
    const t = i / tasa, pulso = .55 + .45 * Math.sin(2 * Math.PI * 2 * t) ** 2;
    const v = pulso * (.3 * Math.sin(2 * Math.PI * base * t) + .16 * Math.sin(2 * Math.PI * 610 * t) + .1 * Math.sin(2 * Math.PI * 3900 * t)) + .12 * azar();
    b.writeInt16LE(Math.round(32767 * Math.max(-1, Math.min(1, v))), 44 + 2 * i);
  }
  return { name: (nombre || 'musica-' + base) + '.wav', mimeType: 'audio/wav', buffer: b };
}

// Antes de cargar la página: la computadora a la vista; los diálogos del estante contados; la huella, lenta a pedido
// (para ver la lectura); y la primera vez que se pide sono-computadora.js, la de antes.
const preparar = async c => {
  await c.addInitScript(() => {
    try { if (!sessionStorage.getItem('__sonoModsVisto')) { localStorage.setItem('flip.sono.aparato', 'computadora'); sessionStorage.setItem('__sonoModsVisto', '1'); } } catch (_) {}
    window.__abiertos = 0; window.__lento = 0;
    // (espacio de sobra, también tras recargar)
    try { Object.defineProperty(navigator.storage, 'estimate', { configurable: true, value: async () => ({ quota: 1024 ** 3, usage: 0 }) }); } catch (_) {}
    const showModal = HTMLDialogElement.prototype.showModal;
    HTMLDialogElement.prototype.showModal = function () { if (this.id === 'sonoEstante') window.__abiertos++; return showModal.call(this); };
    const digest = crypto.subtle.digest.bind(crypto.subtle);
    crypto.subtle.digest = async (...a) => { if (window.__lento) await new Promise(r => setTimeout(r, window.__lento)); return digest(...a); };
  });
};

(async () => {
  const browser = await launch();
  try {
    let servirViejo = true;
    const { page, errors } = await abrir(browser, { context: { serviceWorkers: 'block' }, setupContext: async c => {
      await preparar(c);
      await c.route(/\/sono-computadora\.js(\?|$)/, async r => {
        if (!servirViejo) return r.continue();
        servirViejo = false;
        await r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: viejo });
      });
    } });
    const datos = () => page.evaluate(() => flipSonoAparatos.datos());
    const piel = () => page.evaluate(() => flipSonoAparatos.datos()?.piel);
    const tecla = id => page.locator('#sonoPlayer [data-tecla="' + id + '"]');
    const cuando = (fn, arg, timeout = 10000) => page.waitForFunction(fn, arg, { timeout });
    const estado = s => cuando(s => flipSonoAparatos.datos()?.piel?.estado === s, s);
    const transporte = s => page.locator('#sonoPlayer[data-transporte="' + s + '"]').waitFor({ timeout: 10000 });
    const foto = async n => { if (FOTOS) await page.screenshot({ path: path.join(FOTOS, n + '.jpg'), type: 'jpeg', quality: 58 }); };
    const visiblesIds = () => page.evaluate(() => [...document.querySelectorAll('#sonoPlayer [data-tecla]:not([hidden])')].map(b => b.dataset.tecla));
    // Un área de la piel en coordenadas de la página.
    const zona = id => page.evaluate(id => {
      const z = flipSonoAparatos.datos().piel?.zonas[id], r = document.querySelector('#sonoComputadora').getBoundingClientRect();
      return z ? [r.left + z[0], r.top + z[1], z[2], z[3]] : null;
    }, id);
    async function tocar(id, fx = .5, fy = .5, doble = false) {
      const z = await zona(id);
      assert.ok(z, 'sin área ' + id + ' en ' + JSON.stringify((await piel())?.estado));
      const x = z[0] + z[2] * fx, y = z[1] + z[3] * fy;
      if (doble) await page.mouse.dblclick(x, y); else await page.mouse.click(x, y);
    }
    // El centro de la fila j de la lista (filas de 30 unidades bajo su encabezado; 4/3 desde 1100 px).
    async function fila(j, doble = false) {
      const p = await piel(), z = await zona('lista'), k = p.esc * (p.ancho >= 1100 ? 4 / 3 : 1);
      const y = z[1] + (1 + (j - p.desde + .5) * 30) * k;
      if (doble) await page.mouse.dblclick(z[0] + z[2] * .5, y); else await page.mouse.click(z[0] + z[2] * .5, y);
    }
    // Las teclas visibles: ≥ 44 × 44, dentro de la pantalla, que reciben su centro y sin encimarse (con la barra).
    // (margen: en MESA el conjunto mide 2 px de más por lado y se corre 1–2 px cada minuto, a propósito)
    const encimados = (margen = 0) => page.evaluate(margen => {
      const elementos = [...document.querySelectorAll('#sonoPlayer [data-tecla]:not([hidden]), #sonoArchivos:not([hidden]), #sonoNav button, #sonoAparato, #sonoMesa, #shellModule')]
        .filter(b => b.getClientRects().length && getComputedStyle(b).visibility === 'visible');
      const mal = [];
      for (const [i, b] of elementos.entries()) {
        const a = b.getBoundingClientRect(), id = b.id || b.dataset.tecla;
        const centro = document.elementFromPoint(a.x + a.width / 2, a.y + a.height / 2);
        if (a.width < 43.99 || a.height < 43.99 || a.left < -.01 - margen || a.right > innerWidth + .01 + margen || a.top < -.01 - margen || a.bottom > innerHeight + .01 + margen ||
            !b.contains(centro))
          mal.push([id, Math.round(a.x), Math.round(a.y), Math.round(a.width), Math.round(a.height)]);
        for (const otro of elementos.slice(i + 1)) {
          const r = otro.getBoundingClientRect();
          if (Math.min(a.right, r.right) > Math.max(a.left, r.left) + .01 && Math.min(a.bottom, r.bottom) > Math.max(a.top, r.top) + .01) mal.push([id, otro.id || otro.dataset.tecla]);
        }
      }
      return { n: elementos.length, mal };
    }, margen);
    // Huella de lo que se ve de la computadora: píxeles de sus lienzos (con su lugar) y teclas visibles con su caja.
    const huella = () => page.evaluate(() => {
      const h = c => { if (!c.width || c.style.display === 'none') return null;
        const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let a = 2166136261;
        for (let i = 0; i < d.length; i += 4) a = Math.imul(a ^ (d[i] | d[i + 1] << 8 | d[i + 2] << 16 | d[i + 3] << 24), 16777619);
        return [c.width, c.height, c.style.left, c.style.top, c.style.width, c.style.height, c.style.opacity, a >>> 0]; };
      const lienzos = [document.querySelector('#sonoComputadora'), ...document.querySelectorAll('#sonoPlayer .sonoCapa')].map(h);
      const teclas = Object.fromEntries([...document.querySelectorAll('#sonoPlayer [data-tecla]:not([hidden])')].map(b => {
        const r = b.getBoundingClientRect(); return [b.dataset.tecla, [r.x, r.y, r.width, r.height].map(v => Math.round(v * 100) / 100)]; }));
      return { lienzos, teclas, minuto: new Date().getMinutes() };
    });
    const MOD = () => page.evaluate(() => { const M = window.flipSonoPieles?.MOD; return M && { a: M.a.nombre, b: M.b.nombre, f: M.f.nombre }; });

    // ── 1 · La fábrica de antes y la de ahora: mismos píxeles y mismas teclas; sólo se suma «Ver» ──
    await page.setViewportSize({ width: 741, height: 395 });
    await page.locator('#sonoPlayer[data-aparato="computadora"][data-listo="si"]').waitFor({ timeout: 20000 });
    assert.equal(servirViejo, false, 'la primera computadora es la de antes');
    assert.equal(await page.evaluate(() => !!window.flipSonoPieles), false, 'la fábrica no pide sono-pieles.js');
    const [sel0] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#sonoArchivos').click()]);
    await sel0.setFiles([musica(70, 24, 'bahia'), musica(90, 24, 'isla'), musica(55, 24, 'nubes')]);
    await page.locator('#sonoGuardar').click();
    await page.locator('#sonoPlayer[data-puerta="seleccion"]').waitFor();
    await tecla('abrirsel').click();
    await transporte('lista');
    await tecla('seek').focus(); await page.keyboard.press('ArrowRight');
    await cuando(() => Math.abs(flipSonoAparatos.datos().tiempoAudio - 10) < .6);
    await page.evaluate(() => { window.__flipSonoFase = { fase: 1.7, beat: .35 }; });
    const comparar = async () => {
      await page.waitForTimeout(500);
      const lista = await huella();
      await tecla('biblio').click();
      await cuando(() => flipSonoAparatos.datos().biblio);
      await page.waitForTimeout(400);
      const biblio = await huella();
      await page.keyboard.press('Escape');
      await cuando(() => !flipSonoAparatos.datos().biblio);
      return { lista, biblio };
    };
    let antes = await comparar(), ahora;
    for (let intento = 0; intento < 2; intento++) {
      await page.evaluate(() => flipSonoAparatos.cambiar('estereo'));
      await page.locator('#sonoPlayer[data-aparato="estereo"][data-listo="si"]').waitFor({ timeout: 20000 });
      await page.evaluate(() => flipSonoAparatos.cambiar('computadora'));
      await page.locator('#sonoPlayer[data-aparato="computadora"][data-listo="si"]').waitFor({ timeout: 20000 });
      ahora = await comparar();
      if (ahora.lista.minuto === antes.lista.minuto && ahora.biblio.minuto === antes.biblio.minuto) break;
      // (el reloj de la ventana cambió de minuto entre las dos: otra vez la de antes, ya sin esperar)
      servirViejo = true;
      await page.evaluate(() => flipSonoAparatos.cambiar('estereo'));
      await page.locator('#sonoPlayer[data-aparato="estereo"][data-listo="si"]').waitFor({ timeout: 20000 });
      await page.evaluate(() => flipSonoAparatos.cambiar('computadora'));
      await page.locator('#sonoPlayer[data-aparato="computadora"][data-listo="si"]').waitFor({ timeout: 20000 });
      antes = await comparar();
    }
    for (const vista of ['lista', 'biblio']) {
      assert.deepEqual(ahora[vista].lienzos, antes[vista].lienzos, vista + ': los lienzos de la fábrica cambiaron');
      const { ver, ...resto } = ahora[vista].teclas;
      assert.deepEqual(resto, antes[vista].teclas, vista + ': las teclas de la fábrica cambiaron');
      assert.ok(ver && ver[2] >= 44 && ver[3] >= 44, vista + ': «Ver» es una tecla de 44 px o más');
    }
    assert.equal(await page.evaluate(() => !!window.flipSonoPieles), false, 'la fábrica sigue sin pedir sono-pieles.js');
    await page.evaluate(() => { delete window.__flipSonoFase; });
    paso('fábrica idéntica a la de antes (lista y Biblioteca, píxel a píxel, mismas teclas) más «Ver»');

    // ── 2 · «Ver» abre el selector sobre la fábrica: cuatro teclas; la X y Escape cancelan ──
    const v0 = await encimados();
    assert.deepEqual(v0.mal, [], 'fábrica 741 × 395: ' + JSON.stringify(v0.mal));
    async function abrirSelector(desde = 'ver') {
      await tecla(desde).click();
      await cuando(() => flipSonoAparatos.datos().selector?.pielB);
      assert.deepEqual((await visiblesIds()).sort(), ['cerrarSel', 'pielA', 'pielB', 'pielF']);
      assert.deepEqual((await encimados()).mal, []);
    }
    await abrirSelector();
    await foto('741x395-f-selector');
    const nombres = await MOD();
    assert.ok(nombres.a && nombres.b, 'los nombres viven en el módulo');
    assert.equal(await tecla('pielA').getAttribute('aria-label'), 'APARIENCIA · ' + nombres.a.toUpperCase());
    assert.equal(await tecla('pielF').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.evaluate(() => document.activeElement?.dataset.tecla), 'pielF');
    await tecla('cerrarSel').click();
    await cuando(() => !flipSonoAparatos.datos().selector);
    assert.equal((await datos()).apariencia, 'f');
    assert.equal(await page.evaluate(() => document.activeElement?.dataset.tecla), 'ver');
    assert.equal(await page.locator('#sonoPlayer .sonoCapa').count(), 2, 'la capa del selector se suelta');
    await abrirSelector();
    await page.keyboard.press('Escape');
    await cuando(() => !flipSonoAparatos.datos().selector);
    assert.deepEqual([(await datos()).apariencia, await page.evaluate(() => document.querySelector('#shellLauncher').classList.contains('is-open'))], ['f', false]);
    paso('«Ver» abre el selector (cuatro teclas, ≥ 44 px); la X y Escape cancelan y dejan la fábrica');

    // ── 3 · Elegir la piel A: se ve, sigue la música y se recuerda al recargar ──
    await abrirSelector();
    await tecla('pielA').click();
    await estado('lista');
    let d = await datos();
    assert.deepEqual([d.apariencia, d.selector, d.estado, d.indice, Math.round(d.tiempoAudio)], ['a', null, 'lista', 0, 10]);
    assert.equal(JSON.parse(await page.evaluate(() => localStorage.getItem('flip.sono.computadora'))).apariencia, 'a');
    assert.equal(await page.evaluate(() => document.activeElement?.dataset.tecla), 'ver');
    await page.reload();
    await page.waitForFunction(() => window.flipShell && (document.querySelector('#btnSplashOriginal')?.offsetParent || flipShell.module()), null, { timeout: 20000 });
    if (await page.locator('#btnSplashOriginal').isVisible()) await page.locator('#btnSplashOriginal').click();
    if (await page.evaluate(() => flipShell.module() !== 'sono')) await entrar(page);
    await page.locator('#sonoPlayer[data-aparato="computadora"][data-listo="si"]').waitFor({ timeout: 20000 });
    await cuando(() => flipSonoAparatos.datos()?.piel);
    d = await datos();
    assert.equal(d.apariencia, 'a', 'la piel A se recuerda al recargar');
    // (la sesión vuelve con la carpeta puesta y detenida: la noche de la piel)
    await estado('noche');
    await tecla('visual').click();
    await estado('lista');
    paso('elegir la piel A: un toque elige y cierra; se recuerda al recargar (vuelve en reposo y despierta)');

    // ── 4 · A → B con la pista en pausa: misma pista, tiempo y volumen ──
    await tecla('next').click();
    await cuando(() => flipSonoAparatos.datos().indice === 1);
    await tecla('play').click(); await transporte('marcha');
    await cuando(() => flipSonoAparatos.datos().tiempoAudio > 1.2);
    await tecla('play').click(); await transporte('pausa');
    await tecla('volume').focus(); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown');
    const enA = await datos();
    await abrirSelector();
    await foto('741x395-a-selector');
    assert.equal(await tecla('pielA').getAttribute('aria-pressed'), 'true');
    await tecla('pielB').click();
    await estado('pausa');
    const enB = await datos();
    assert.deepEqual([enB.apariencia, enB.estado, enB.indice, enB.tiempoAudio, enB.volumen], ['b', 'pausa', enA.indice, enA.tiempoAudio, enA.volumen]);
    paso('de A a B con una pista en pausa: misma pista, tiempo y volumen');

    // ── 5 · Volver a fábrica desde B ──
    await abrirSelector();
    await foto('741x395-b-selector');
    await tecla('pielF').click();
    await cuando(() => flipSonoAparatos.datos().apariencia === 'f' && flipSonoAparatos.datos().ready && !flipSonoAparatos.datos().piel);
    d = await datos();
    assert.deepEqual([d.estado, d.indice, d.tiempoAudio, d.volumen], ['pausa', enA.indice, enA.tiempoAudio, enA.volumen]);
    assert.ok((await visiblesIds()).includes('ver') && !(await visiblesIds()).includes('monitor'));
    assert.ok(d.visual, 'la capa del visual de fábrica vuelve');
    paso('de B a fábrica: la misma música, las teclas de fábrica');

    // ── 6 · Cada piel, con la máquina real ──
    let carpetaNueva = 2;
    for (const p of ['a', 'b']) {
      const P = p.toUpperCase();
      await page.setViewportSize({ width: 741, height: 395 });
      await abrirSelector();
      await tecla('piel' + P).click();
      await cuando(p => flipSonoAparatos.datos().apariencia === p && flipSonoAparatos.datos().piel, p);
      // Entrada de archivos dentro de la piel: lectura (lenta), decisión, copia; sin el diálogo del base.
      const abiertos = await page.evaluate(() => window.__abiertos);
      await page.evaluate(() => { window.__lento = 260; });
      const [sel] = await Promise.all([page.waitForEvent('filechooser'), tecla('copiar').click()]);
      await sel.setFiles([musica(p === 'a' ? 80 : 85, 40, 'marea-' + p), musica(p === 'a' ? 60 : 66, 24, 'coral-' + p)]);
      await estado('leyendo');
      await cuando(() => flipSonoAparatos.datos().piel.entrada === 'leyendo' && document.querySelector('#sonoPlayer [data-tecla="copiar"]').getAttribute('aria-pressed') === 'true');
      await page.waitForTimeout(700);
      await foto('741x395-' + p + '-leyendo');
      await page.evaluate(() => { window.__lento = 0; });
      await estado('confirmar');
      assert.deepEqual((await visiblesIds()).filter(k => ['guardar', 'sesion', 'menos', 'volver'].includes(k)).sort(), ['guardar', 'menos', 'sesion']);
      assert.equal(await page.locator('#sonoArchivos').isVisible(), false, '+ ARCHIVOS no estorba en la entrada');
      await foto('741x395-' + p + '-confirmar');
      assert.deepEqual((await encimados()).mal, [], p + ' confirmar 741');
      await tecla('guardar').click();
      await cuando(n => { const d = flipSonoAparatos.datos(); return d.entrada === null && d.piel?.estado === 'biblioteca' && d.lugar === n; }, carpetaNueva);
      assert.deepEqual(await page.evaluate(() => [window.__abiertos, !!document.querySelector('#sonoEstante').open]), [abiertos, false], p + ': sin el diálogo del base');
      await foto('741x395-' + p + '-biblioteca');
      assert.deepEqual((await encimados()).mal, [], p + ' biblioteca 741');
      // La Biblioteca: elegir la carpeta 01 y abrir la selección.
      await tocar('carpeta-01');
      await cuando(() => flipSonoAparatos.datos().lugar === 1);
      await tecla('abrirsel').click();
      await cuando(() => { const d = flipSonoAparatos.datos(); return d.piel.estado === 'lista' && d.puerta === 'lista' && d.indice === 0; });
      paso(p + ': entrada en la piel (leyendo, confirmar, copiando) sin diálogo; Biblioteca: carpeta y abrir selección');
      // Sonar, pausa, alto (reposo) y despertar.
      await tecla('play').click(); await transporte('marcha'); await estado('sonando');
      await cuando(() => flipSonoAparatos.datos().tiempoAudio > 1);
      await foto('741x395-' + p + '-sonando');
      assert.deepEqual((await encimados()).mal, [], p + ' sonando 741');
      d = await piel();
      assert.ok(d.vivasSonando > 5, p + ': la pasada viva corre sonando');
      await tecla('play').click(); await transporte('pausa'); await estado('pausa');
      await tecla('alto').click(); await estado('noche');
      await tecla('visual').click(); await estado('lista');
      // Siguiente y anterior.
      await tecla('next').click(); await cuando(() => flipSonoAparatos.datos().indice === 1);
      await tecla('prev').click(); await cuando(() => flipSonoAparatos.datos().indice === 0);
      // La lista: un toque elige la pista (en pausa sigue en pausa), el doble toque la hace sonar.
      await fila(2); await cuando(() => flipSonoAparatos.datos().indice === 2);
      assert.notEqual((await datos()).estado, 'marcha');
      await fila(1, true);
      await cuando(() => flipSonoAparatos.datos().indice === 1 && flipSonoAparatos.datos().estado === 'marcha');
      // Posición y volumen por toque.
      await tocar('posicion', .5);
      await cuando(() => Math.abs(flipSonoAparatos.datos().tiempoAudio - 12) < 1.2);
      await tocar('volumen', .5);
      const vol = (await datos()).volumen;
      await tocar('volumen', .9);
      await cuando(v => flipSonoAparatos.datos().volumen > v + .1, vol);
      // Patrón siguiente y anterior; el banco elige y vuelve.
      await tecla('patronMas').click(); await cuando(() => flipSonoAparatos.datos().piel.patron === 'MAREA');
      await tecla('patronMenos').click(); await cuando(() => flipSonoAparatos.datos().piel.patron === 'NÁCAR');
      await tecla('familia').click(); await estado('patrones');
      await foto('741x395-' + p + '-patrones');
      assert.deepEqual((await encimados()).mal, [], p + ' patrones 741');
      await tocar('patron-4');
      await cuando(() => { const d = flipSonoAparatos.datos(); return d.piel.patron === 'SEDA' && d.familia === 'ondas' && d.piel.estado === 'sonando'; });
      await tecla('patronMas').click(); await cuando(() => flipSonoAparatos.datos().piel.patron === 'TRENZA');
      await tecla('patronMas').click(); await cuando(() => flipSonoAparatos.datos().piel.patron === 'NÁCAR' && flipSonoAparatos.datos().familia === 'escenas');
      // Ampliar el visual y volver.
      await tecla('visual').click(); await estado('ampliado');
      assert.ok(await page.evaluate(() => document.body.classList.contains('sono-ampliado')));
      assert.deepEqual(await visiblesIds(), ['visual']);
      await tecla('visual').click(); await estado('sonando');
      // MESA: entrar con la tecla de la barra, salir con la de la piel.
      await page.locator('#sonoMesa').click(); await estado('mesa');
      assert.ok(await page.evaluate(() => document.body.hasAttribute('data-sono-mesa')));
      await page.waitForTimeout(300);
      await foto('741x395-' + p + '-mesa');
      assert.deepEqual((await encimados(4)).mal, [], p + ' mesa 741');
      await tecla('salirMesa').click();
      await cuando(() => !document.body.hasAttribute('data-sono-mesa') && flipSonoAparatos.datos().piel.estado === 'sonando');
      paso(p + ': sonar, pausa, alto y despertar, siguiente y anterior, lista (toque y doble), posición, volumen, patrón ‹ › y banco, ampliar, MESA');
      // Sin música, ningún cuadro ni píxel nuevo.
      await tecla('play').click(); await transporte('pausa');
      await page.waitForTimeout(400);
      const q0 = await huella(), c0 = await piel();
      await page.waitForTimeout(900);
      const q1 = await huella(), c1 = await piel();
      if (q0.minuto === q1.minuto) assert.deepEqual(q1.lienzos, q0.lienzos, p + ': en pausa cambió un píxel');
      assert.deepEqual([c1.marcos, c1.vivas], [c0.marcos, c0.vivas], p + ': en pausa se pintó un cuadro');
      paso(p + ': en pausa, dos cuadros iguales y ninguna pasada');
      // Tamaños: lista y Biblioteca (y lo que haya) sin teclas chicas ni encimadas.
      for (const [width, height] of [[395, 741], [803, 227], [741, 395]]) {
        await page.setViewportSize({ width, height });
        await cuando(([w, h]) => { const d = flipSonoAparatos.datos(); return d.ready && Math.abs(d.piel.ancho * d.piel.esc - w) < 1; }, [width, height - 46]);
        await page.waitForTimeout(250);
        let v = await encimados();
        assert.deepEqual(v.mal, [], p + ' ' + width + 'x' + height + ' lista: ' + JSON.stringify(v.mal));
        if (width === 395) await foto('395x741-' + p + '-pausa');
        await tecla('biblio').click(); await estado('biblioteca');
        await page.waitForTimeout(200);
        v = await encimados();
        assert.deepEqual(v.mal, [], p + ' ' + width + 'x' + height + ' Biblioteca: ' + JSON.stringify(v.mal));
        if (width === 395) await foto('395x741-' + p + '-biblioteca');
        await page.keyboard.press('Escape'); await estado('pausa');
        await tecla('familia').click(); await estado('patrones');
        v = await encimados();
        assert.deepEqual(v.mal, [], p + ' ' + width + 'x' + height + ' patrones: ' + JSON.stringify(v.mal));
        await page.keyboard.press('Escape'); await estado('pausa');
      }
      paso(p + ': teclas ≥ 44 px sin encimarse a 395 × 741, 803 × 227 y 741 × 395 (lista, Biblioteca, patrones)');
      carpetaNueva++;
    }

    // ── 7 · Lectura en curso al cambiar de piel, y de piel a fábrica (la fase pasa al diálogo de siempre) ──
    await page.setViewportSize({ width: 395, height: 741 });
    await page.evaluate(() => { window.__lento = 300; });
    const [sel2] = await Promise.all([page.waitForEvent('filechooser'), tecla('copiar').click()]);
    await sel2.setFiles([musica(75, 60, 'lago')]);
    await estado('leyendo');
    await page.waitForTimeout(600);
    await foto('395x741-b-leyendo');
    await abrirSelector();
    await tecla('pielA').click();
    await estado('leyendo');
    await foto('395x741-a-leyendo');
    assert.equal((await datos()).entrada, 'leyendo', 'la lectura sigue al cambiar de piel');
    await page.evaluate(() => { window.__lento = 0; });
    await estado('confirmar');
    await foto('395x741-a-confirmar');
    assert.deepEqual((await encimados()).mal, [], 'a confirmar 395');
    // Escape con el selector encima de la entrada cierra sólo el selector.
    await abrirSelector();
    await page.keyboard.press('Escape');
    await cuando(() => !flipSonoAparatos.datos().selector);
    assert.equal((await datos()).entrada, 'confirmar', 'Escape cerró el selector, no la entrada');
    await abrirSelector();
    await tecla('pielF').click();
    await page.locator('#sonoGuardar').waitFor({ timeout: 8000 });
    assert.equal((await datos()).entrada, 'confirmar');
    await page.locator('#sonoVolver').click();
    await cuando(() => flipSonoAparatos.datos().entrada === null && !document.querySelector('#sonoEstante').open);
    paso('una lectura sigue de B a A; Escape con el selector encima sólo lo cierra; a fábrica, la decisión pasa al diálogo de siempre');

    // ── 8 · Préstamo: una cinta de la casetera suena en la piel ──
    assert.equal((await datos()).apariencia, 'f');
    await abrirSelector();
    await tecla('pielB').click();
    await cuando(() => flipSonoAparatos.datos().piel);
    await page.evaluate(() => flipSonoAparatos.cambiar('casetera'));
    await page.locator('#sonoPlayer[data-aparato="casetera"][data-listo="si"]').waitFor({ timeout: 20000 });
    // (expulsar abre la caja de la casetera, dibujada en su lienzo: la cuna 01 vacía elige archivos)
    await page.locator('#sonoPlayer [data-tecla="eject"]').click();
    await page.locator('#sonoPlayer[data-puerta="abierta"] [data-tecla="lugar1"]:not([hidden])').waitFor();
    const [sel3] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#sonoPlayer [data-tecla="lugar1"]').click()]);
    await sel3.setFiles([musica(65, 24, 'cinta')]);
    await page.locator('#sonoGuardar').click();
    await page.locator('#sonoPlayer[data-puerta="mano"]').waitFor();
    for (const s of ['apoyada', 'cerrada']) {
      await page.locator('#sonoPlayer [data-tecla="door"]').click();
      await page.locator('#sonoPlayer[data-puerta="' + s + '"]').waitFor();
    }
    await page.evaluate(() => flipSonoAparatos.cambiar('computadora'));
    await page.locator('#sonoPlayer[data-aparato="computadora"][data-listo="si"]').waitFor({ timeout: 20000 });
    await estado('prestamo');
    assert.equal(await page.locator('#sonoCintas').innerText(), 'CARPETAS · P');
    await tecla('play').click(); await transporte('marcha');
    await estado('prestamo');
    await page.waitForTimeout(400);
    await foto('395x741-b-prestamo');
    assert.deepEqual((await encimados()).mal, [], 'préstamo 395');
    paso('préstamo de la casetera en la piel');
    assert.deepEqual(errors, []);

    // ── 9 · Estante vacío con la piel B ya elegida: + ARCHIVOS sobre su tecla, un error de lectura dentro de la piel,
    // ocho pistas (orden de la vista y arrastre), y EDITAR a media lectura termina la entrada limpia ──
    const otra = await abrir(browser, { context: { serviceWorkers: 'block' }, setupContext: async c => {
      await preparar(c);
      await c.addInitScript(() => { try { if (!localStorage.getItem('flip.sono.computadora')) localStorage.setItem('flip.sono.computadora', JSON.stringify({ apariencia: 'b' })); } catch (_) {} });
    } });
    const q = otra.page, qd = () => q.evaluate(() => flipSonoAparatos.datos());
    const qt = id => q.locator('#sonoPlayer [data-tecla="' + id + '"]');
    const qc = (fn, arg, timeout = 10000) => q.waitForFunction(fn, arg, { timeout });
    const qzona = id => q.evaluate(id => {
      const z = flipSonoAparatos.datos().piel?.zonas[id], r = document.querySelector('#sonoComputadora').getBoundingClientRect();
      return z ? [r.left + z[0], r.top + z[1], z[2], z[3]] : null;
    }, id);
    await q.setViewportSize({ width: 741, height: 395 });
    await qc(() => { const p = flipSonoAparatos.datos()?.piel; return p?.estado === 'vacio' && p.ancho === 741; }, null, 20000);
    // (sin nada en la máquina «Elegir archivos…» es la tecla común, encima del botón que dibuja la piel)
    const caja = await q.locator('#sonoArchivos').boundingBox(), dibujo = await qzona('archivos');
    assert.ok(caja && Math.abs(caja.x + caja.width / 2 - (dibujo[0] + dibujo[2] / 2)) < 1 && Math.abs(caja.y + caja.height / 2 - (dibujo[1] + dibujo[3] / 2)) < 1, '+ ARCHIVOS sobre el botón de la piel');
    assert.equal(await qt('elegir').isHidden(), true, 'sin tecla duplicada');
    let [s9] = await Promise.all([q.waitForEvent('filechooser'), q.locator('#sonoArchivos').click()]);
    await s9.setFiles([{ name: 'nota.txt', mimeType: 'text/plain', buffer: Buffer.from('sin audio') }]);
    await qc(() => flipSonoAparatos.datos().piel.estado === 'error');
    assert.equal(await q.locator('#sonoAviso').innerText(), 'ELIGE ARCHIVOS DE AUDIO');
    const teclasError = await q.evaluate(() => [...document.querySelectorAll('#sonoPlayer [data-tecla]:not([hidden])')].map(b => b.dataset.tecla));
    assert.ok(teclasError.includes('volver') && teclasError.includes('menos') && !teclasError.includes('sesion') && !teclasError.includes('guardar'), JSON.stringify(teclasError));
    await qt('volver').click();
    await qc(() => flipSonoAparatos.datos().piel.estado === 'vacio' && flipSonoAparatos.datos().entrada === null);
    const ocho = ['ocaso', 'brisa', 'duna', 'alba', 'grava', 'cima', 'faro', 'eco'].map((n, i) => musica(50 + 7 * i, 24, n));
    [s9] = await Promise.all([q.waitForEvent('filechooser'), q.locator('#sonoArchivos').click()]);
    await s9.setFiles(ocho);
    await qc(() => flipSonoAparatos.datos().piel.estado === 'confirmar', null, 20000);
    await qt('guardar').click();
    await qc(() => flipSonoAparatos.datos().piel.estado === 'biblioteca' && flipSonoAparatos.datos().puerta === 'seleccion');
    await qt('abrirsel').click();
    await qc(() => flipSonoAparatos.datos().piel?.estado === 'lista');
    // Orden de la vista: Nº es el de la carpeta; Nombre ordena la vista (otra vez, al revés); lo que suena no cambia.
    await q.evaluate(() => flipSonoAparatos.cambiar('estereo'));
    await q.locator('#sonoPlayer[data-aparato="estereo"][data-listo="si"]').waitFor({ timeout: 20000 });
    await q.evaluate(() => flipSonoAparatos.cambiar('computadora'));
    await qc(() => flipSonoAparatos.datos()?.piel?.estado === 'lista', null, 20000);
    assert.equal((await qd()).apariencia, 'b');
    // (la piel A trae los encabezados)
    await qt('ver').click(); await qc(() => flipSonoAparatos.datos().selector?.pielA);
    await qt('pielA').click(); await qc(() => flipSonoAparatos.datos().piel?.estado === 'lista' && flipSonoAparatos.datos().apariencia === 'a');
    const toca9 = async (id, fx = .5, fy = .5) => { const z = await qzona(id); await q.mouse.click(z[0] + z[2] * fx, z[1] + z[3] * fy); };
    const ordenada = [...ocho.map(f => f.name.replace('.wav', ''))].sort((a, b) => a.localeCompare(b, 'es'));
    await toca9('orden-1');
    await qc(n => JSON.stringify(flipSonoAparatos.datos().piel.pistas) === n, JSON.stringify(ordenada));
    await toca9('orden-1');
    await qc(n => JSON.stringify(flipSonoAparatos.datos().piel.pistas) === n, JSON.stringify([...ordenada].reverse()));
    await toca9('orden-0');
    await qc(n => JSON.stringify(flipSonoAparatos.datos().piel.pistas) === n, JSON.stringify(ocho.map(f => f.name.replace('.wav', ''))));
    assert.equal((await qd()).indice, 0, 'ordenar la vista no cambia la pista');
    // Arrastre: la lista se desplaza dos filas sin cambiar de pista.
    const zl = await qzona('lista');
    await q.mouse.move(zl[0] + zl[2] / 2, zl[1] + zl[3] * .7);
    await q.mouse.down();
    for (let i = 1; i <= 6; i++) await q.mouse.move(zl[0] + zl[2] / 2, zl[1] + zl[3] * .7 - i * 11);
    await q.mouse.up();
    await qc(() => flipSonoAparatos.datos().piel.desde === 2);
    assert.equal((await qd()).indice, 0, 'arrastrar la lista no cambia la pista');
    paso('estante vacío en la piel B: + ARCHIVOS sobre su botón, error de lectura en la piel; la vista se ordena (A) y se arrastra');
    // EDITAR a media lectura: la entrada termina (sin lectura huérfana) y vuelve la Biblioteca.
    await q.evaluate(() => { window.__lento = 800; });
    [s9] = await Promise.all([q.waitForEvent('filechooser'), qt('copiar').click()]);
    await s9.setFiles([musica(61, 90, 'largo')]);
    await qc(() => flipSonoAparatos.datos().piel.estado === 'leyendo');
    await qt('biblio').click();
    await qc(() => flipSonoAparatos.datos().piel.estado === 'biblioteca' && flipSonoAparatos.datos().entrada === 'leyendo');
    await toca9('carpeta-01');
    await qt('editar').click();
    await q.locator('#sonoEstante[open]').waitFor();
    await qc(() => flipSonoAparatos.datos().entrada === null);
    await q.locator('#sonoVolver').click();
    await qc(() => !document.querySelector('#sonoEstante').open && flipSonoAparatos.datos().piel?.estado === 'biblioteca');
    await q.evaluate(() => { window.__lento = 0; });
    assert.deepEqual(otra.errors, []);
    paso('EDITAR a media lectura: la entrada termina limpia y la piel vuelve a la Biblioteca');
    // Una carpeta de antes (sin duraciones guardadas): la lista dice raya hasta que el reproductor las conoce, y
    // entonces se anotan en el estante.
    await q.evaluate(() => new Promise((res, rej) => {
      const r = indexedDB.open('flip-sono', 1);
      r.onerror = () => rej(r.error);
      r.onsuccess = () => {
        const db = r.result, tx = db.transaction('soportes', 'readwrite'), st = tx.objectStore('soportes'), g = st.get('computadora-1');
        g.onsuccess = () => { const c = g.result; for (const p of c.pistas) delete p.duracion; st.put(c, 'computadora-1'); };
        tx.oncomplete = () => { db.close(); res(); }; tx.onerror = () => rej(tx.error);
      };
    }));
    await q.reload();
    await q.waitForFunction(() => window.flipShell && (document.querySelector('#btnSplashOriginal')?.offsetParent || flipShell.module()), null, { timeout: 20000 });
    if (await q.locator('#btnSplashOriginal').isVisible()) await q.locator('#btnSplashOriginal').click();
    if (await q.evaluate(() => flipShell.module() !== 'sono')) await entrar(q);
    await qc(() => ['noche', 'lista'].includes(flipSonoAparatos.datos()?.piel?.estado), null, 20000);
    if ((await qd()).piel.estado === 'noche') await qt('visual').click();
    const guardadas = () => q.evaluate(async () => (await flipSonoEstante.de('computadora').lista())[0].pistas.map(p => p.duracion > 0 ? Math.round(p.duracion) : null));
    await qc(() => { const d = flipSonoAparatos.datos().piel; return d.estado === 'lista' && d.duraciones[0] > 0; });
    assert.deepEqual((await qd()).piel.duraciones.slice(1), Array(7).fill(null), 'sin duración guardada, raya');
    // (un predicado asíncrono en waitForFunction se daría por bueno de inmediato: se pregunta desde aquí)
    const hasta = async (fn, etiqueta) => { const fin = Date.now() + 10000; while (!await fn()) { assert.ok(Date.now() < fin, etiqueta); await q.waitForTimeout(150); } };
    await hasta(async () => (await guardadas())[0] === 24, 'se anota la duración de la primera pista');
    await qt('next').click();
    await hasta(async () => (await guardadas())[1] === 24, 'se anota la duración de la segunda pista');
    assert.deepEqual(await guardadas(), [24, 24, null, null, null, null, null, null]);
    assert.deepEqual((await qd()).piel.duraciones.slice(0, 3).map(v => v && Math.round(v)), [24, 24, null]);
    assert.deepEqual(otra.errors, []);
    paso('carpeta sin duraciones: raya en la lista y anotarDuracion al conocerlas');
    await otra.context.close();

    assert.deepEqual(errors, []);
    console.log('SONO · apariencias de la computadora: fábrica intacta más «Ver», selector, dos pieles cableadas a la máquina real');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
