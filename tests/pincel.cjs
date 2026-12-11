'use strict';

const assert = require('node:assert/strict');
const { launch } = require('./lib/harness.cjs');

const { sirveRaiz } = require('./lib/raiz.cjs');

// EL PINCEL dentro de la página de ESTUDIO (docs/estudio2), con su banda: PUNTA (fichas dibujadas, la fila viva y
// ▦ TODAS), GROSOR, COLOR, RELLENO (tecla que cicla) y ✓ LISTO.
// FLIP_PINCEL_URL: la raíz del repositorio ya servida; sin ella, la prueba levanta su propio servidor.
let ruta = process.env.FLIP_PINCEL_URL ? new URL('/docs/estudio2/', process.env.FLIP_PINCEL_URL).href : null;
const texturas = ['neon', 'puntos', 'trama', 'seco', 'cuadros'];
const linea = [[.18, .25], [.28, .25], [.4, .25], [.48, .55]];
const forma = [[.29, .25], [.67, .25], [.67, .62], [.29, .62], [.29, .25]];

async function traza(page, puntos) {
  const r = await page.locator('#art').boundingBox();
  const at = ([x, y]) => [r.x + r.width * x, r.y + r.height * y];
  await page.mouse.move(...at(puntos[0]));
  await page.mouse.down();
  for (const p of puntos.slice(1)) await page.mouse.move(...at(p), { steps: 3 });
  await page.mouse.up();
}

const capas = (page) => page.evaluate(() => structuredClone(Lienzo.api.doc().objects));
const pulsa = async (page, sel) => { await page.locator(sel).filter({ visible: true }).first().click(); await page.waitForTimeout(120); };
// (PINCEL en AÑADIR; con una capa de trazo elegida, su pestaña PINCEL › SEGUIR DIBUJANDO)
const PINCEL = '#rail [data-k=pincel], #rail [data-k=seguir]', LISTO = '#rail [data-k=listo]';
// Una punta: en la fila viva si está a la vista; si no, en ▦ TODAS (la hoja se cierra después).
async function punta(page, id) {
  const enFila = page.locator('#rail [data-k="op-' + id + '"]').filter({ visible: true });
  if (await enFila.count()) { await enFila.first().click(); return; }
  await pulsa(page, '#rail [data-k=todas]');
  await pulsa(page, '#mobileTools [data-k="op-' + id + '"]');
  await pulsa(page, '#mobileTools [data-k=cerrar]');
}

async function relleno(page, deseado) {
  const b = page.locator('#rail [data-k=tab-relleno]');
  if ((await b.getAttribute('aria-pressed') === 'true') !== deseado) await b.click();
}

async function cuadro(page, capa, ancho = 400, fase = null, punto = [.3, .25]) {
  return page.evaluate(async ({ capa, ancho, fase, punto }) => {
    const canvas = new OffscreenCanvas(ancho, Math.round(ancho * 1.25));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const w = canvas.width, h = canvas.height;
    const env = { w, h, u: Math.min(w, h) / 1000, doc: { objects: [capa] }, paleta: Lienzo.api.entorno().paleta, vista: false, sinFondo: false, imagen: () => null };
    // (la capa sola, como la dibuja la pieza: su lugar, su giro y su escala)
    ctx.save(); ctx.translate(capa.x * w, capa.y * h); ctx.rotate(capa.giro || 0);
    const k = env.u * (capa.escala || 1); ctx.scale(k, k); ctx.globalAlpha *= capa.opacidad ?? 1;
    Lienzo.tipo(capa.tipo).dibuja(ctx, capa, fase, env); ctx.restore();
    const bytes = ctx.getImageData(0, 0, w, h).data;
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)).join('.');
    let minX = w, minY = h, maxX = 0, maxY = 0, tinta = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (bytes[(y * w + x) * 4 + 3] < 32) continue;
      tinta++;
      minX = Math.min(x, minX);
      minY = Math.min(y, minY);
      maxX = Math.max(x, maxX);
      maxY = Math.max(y, maxY);
    }
    const alfa = bytes[(Math.round(punto[1] * h) * w + Math.round(punto[0] * w)) * 4 + 3];
    return { hash, tinta, alfa, caja: [minX / w, minY / h, maxX / w, maxY / h] };
  }, { capa, ancho, fase, punto });
}

// (las veces que la pieza se vuelve a pintar en ms milisegundos)
async function vigilaCuadros(page, ms) {
  await page.waitForTimeout(150);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  return page.evaluate((ms) => new Promise((resolve) => {
    const pinta = Gestos.pinta;
    let cuadros = 0;
    Gestos.pinta = (t) => { cuadros++; pinta(t); };
    setTimeout(() => { Gestos.pinta = pinta; resolve(cuadros); }, ms);
  }), ms);
}

(async () => {
  const propio = ruta ? null : await sirveRaiz();
  if (propio) ruta = propio.url + '/docs/estudio2/';
  const browser = await launch();
  try {
    const context = await browser.newContext({ viewport: { width: 395, height: 741 }, hasTouch: true, serviceWorkers: 'block' });
    const page = await context.newPage();
    const errores = [];
    page.on('pageerror', (e) => errores.push(e.message));
    await page.goto(ruta);
    await page.waitForFunction(() => !document.body.dataset.cargando, null, { timeout: 20000 });
    await pulsa(page, '#enBlanco');
    await page.waitForFunction(() => state.view === 'editor' && art.width > 100);
    await pulsa(page, PINCEL);
    assert.equal((await capas(page)).length, 1, 'PINCEL elige una capa provisional');
    await pulsa(page, LISTO);
    assert.equal((await capas(page)).length, 0, 'salir sin tinta quita la capa');
    await pulsa(page, PINCEL);
    // su banda: dos filas (la de la pestaña abierta y las pestañas), sin desplazamiento lateral; las puntas, dibujadas
    const banda = await page.evaluate(() => {
      const viva = document.querySelector('#rail .viva'), tabs = document.querySelector('#rail .pestanas');
      return { viva: viva.getBoundingClientRect().height, tabs: tabs.getBoundingClientRect().height, filas: document.querySelectorAll('#rail > *').length,
        lateral: viva.scrollWidth > viva.clientWidth + 1 || tabs.scrollWidth > tabs.clientWidth + 1, pestanas: [...tabs.children].map((b) => b.dataset.k),
        dibujadas: [...viva.querySelectorAll('.ficha')].every((b) => b.querySelector('canvas')) };
    });
    assert.ok(banda.viva <= 56 && banda.tabs <= 52 && banda.filas === 2 && !banda.lateral && banda.dibujadas, 'la banda del pincel: dos filas, sin desplazamiento lateral, puntas dibujadas: ' + JSON.stringify(banda));
    assert.deepEqual(banda.pestanas, ['tab-punta', 'tab-grosor', 'tab-color', 'tab-relleno', 'listo']);
    await pulsa(page, '#rail [data-k=todas]');
    assert.deepEqual(await page.locator('#mobileTools .rejilla:not(.recientes) .ficha span').allTextContents(),
      ['PLUMA', 'MARCADOR', 'NEÓN', 'PUNTOS', 'TRAMA', 'SECO', 'CUADROS', 'BORRADOR']);
    assert.ok(await page.locator('#mobileTools .cuerpo-hoja').evaluate((e) => e.scrollWidth <= e.clientWidth + 1), 'TODAS las puntas sin desplazamiento lateral');
    await pulsa(page, '#mobileTools [data-k=cerrar]');
    await traza(page, linea);
    const [primera] = await capas(page);
    assert.equal(primera.tipo, 'trazo');
    assert.ok(JSON.stringify(primera).length < 6000);
    assert.ok((await cuadro(page, primera)).alfa > 200);
    await traza(page, [[.2, .7], [.55, .7]]);
    assert.equal((await capas(page))[0].trazos.length, 2);
    await pulsa(page, '#undo');
    assert.deepEqual((await capas(page))[0].trazos, primera.trazos);
    await pulsa(page, '#undo');
    assert.equal((await capas(page)).length, 0, 'el primer trazo y su capa salen en el mismo paso');
    await pulsa(page, '#redo');
    assert.deepEqual((await capas(page))[0].trazos, primera.trazos);
    console.log('✓ Capa provisional, banda táctil sin desplazamiento lateral y un paso por trazo');

    await page.evaluate((id) => Lienzo.api.elige(id), primera.id);
    await pulsa(page, PINCEL);
    await punta(page, 'borrador');
    await traza(page, [[.3, .21], [.3, .30]]);
    const [borrada] = await capas(page);
    assert.equal((await cuadro(page, borrada)).alfa, 0);
    assert.ok((await cuadro(page, borrada, 400, null, [.23, .25])).alfa > 200);
    const antes = await cuadro(page, borrada);
    await pulsa(page, LISTO);
    assert.equal((await cuadro(page, (await capas(page))[0])).hash, antes.hash);
    await page.evaluate((id) => Lienzo.api.elige(id), borrada.id);   // (✓ LISTO suelta la capa: se vuelve a elegir para medirla)
    const seleccion = await page.evaluate(() => {
      const api = Lienzo.api, o = api.elegida(), e = api.entorno(), d = Lienzo.tipo('trazo');
      const toca = (x, y, holgura) => {
        const p = api.aLocal(o, { px: x * e.w, py: y * e.h });
        return d.toca(o, p.x, p.y, e, holgura);
      };
      return [toca(.3,.25,0), toca(.23,.25,0), toca(.23,.265,18), toca(.26,.47,18)];
    });
    assert.deepEqual(seleccion, [false, true, true, false], 'el borrado, la holgura y el hueco');
    assert.equal(await vigilaCuadros(page, 260), 0, 'una capa quieta no pide cuadros entre cambios');

    await page.evaluate(() => {
      const api = Lienzo.api, o = api.elegida();
      api.cambia(() => { o.x += .12; o.y -= .04; o.giro = .41; o.escala = .76; });
    });
    await pulsa(page, PINCEL);
    await punta(page, 'pluma');
    await traza(page, [[.76, .72], [.83, .73]]);
    const [girada] = await capas(page);
    assert.ok((await cuadro(page, girada, 400, null, [.80,.726])).alfa > 200);
    const cruda = await page.evaluate((c) => {
      const e = Lienzo.api.entorno(), k = e.u * c.escala;
      const [x, y] = c.origen, co = Math.cos(c.giro), si = Math.sin(c.giro);
      return { ...c, origen: [0, 0], x: c.x - k * (x * co - y * si) / e.w,
        y: c.y - k * (x * si + y * co) / e.h };
    }, girada);
    const cajaGirada = (await cuadro(page, girada)).caja;
    const cajaCruda = (await cuadro(page, cruda)).caja;
    assert.ok(cajaGirada.every((x,i) => Math.abs(x-cajaCruda[i]) < .002), 'recentrar conserva el encuadre');
    await pulsa(page, LISTO);
    const [final] = await capas(page);
    assert.equal((await cuadro(page, final, 1080)).hash, (await cuadro(page, structuredClone(final),1080)).hash);
    const a = await cuadro(page, final, 1080);
    const b = await cuadro(page, final, 2560);
    assert.ok(a.caja.every((x,i) => Math.abs(x-b.caja[i]) < .004), 'misma forma a 1080 y 2560');
    console.log('✓ Borrador, toque con holgura, recentrado y continuación transformada');

    for (const textura of texturas) {
      await page.evaluate(() => {
        const api = Lienzo.api;
        for (const capa of api.doc().objects) api.quita(capa.id, { sinPaso: true });
      });
      await pulsa(page, PINCEL);
      await punta(page, textura);
      await relleno(page, false);
      await traza(page, forma);
      const [abierta] = await capas(page);
      const fase0 = await cuadro(page, abierta, 400, 0);
      const fase1 = await cuadro(page, abierta, 400, 1);
      const mitad = await cuadro(page, abierta, 400, .237);
      assert.ok(fase0.tinta > 50, textura + ' dibuja');
      assert.equal(fase0.hash, fase1.hash, textura + ' cierra el bucle');
      assert.equal(fase0.hash, (await cuadro(page, abierta)).hash, textura + ' en pausa queda en fase 0');
      assert.notEqual(fase0.hash, mitad.hash, textura + ' cambia durante el bucle');
      await relleno(page, true);
      await traza(page, forma);
      const [cerrada] = await capas(page);
      assert.ok(cerrada.trazos[1].relleno);
      const solo = { ...cerrada, trazos: [cerrada.trazos[1]] };
      assert.notEqual((await cuadro(page, solo)).hash, fase0.hash, textura + ' cambia con RELLENO');
      await traza(page, [[.8,.71]]);
      const [marca] = await capas(page);
      assert.ok((await cuadro(page, { ...marca, trazos: [marca.trazos[2]] })).tinta > 0, textura + ' deja marca al toque');
      await pulsa(page, LISTO);
      assert.ok(await vigilaCuadros(page, 260) > 0, textura + ' pide cuadros mientras se mueve');
    }
    assert.deepEqual(errores, []);
    console.log('✓ Los cinco pinceles de textura, marcas al toque, RELLENO y cierre de fase 0/1');
  } finally {
    await browser.close();
    if (propio) await propio.cierra();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
