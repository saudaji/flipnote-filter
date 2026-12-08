'use strict';

const assert = require('node:assert/strict');
const { launch } = require('./lib/harness.cjs');

const { sirveRaiz } = require('./lib/raiz.cjs');

// FLIP_PINCEL_URL: la raíz del repositorio ya servida; sin ella, la prueba levanta su propio servidor.
let ruta = process.env.FLIP_PINCEL_URL ? new URL('/tools/pincel/', process.env.FLIP_PINCEL_URL).href : null;
const texturas = ['NEÓN', 'PUNTOS', 'TRAMA', 'SECO', 'CUADROS'];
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
const pulsa = (page, nombre) => page.getByRole('button', { name: nombre, exact: true }).click();

async function relleno(page, deseado) {
  const b = page.getByRole('button', { name: 'RELLENO', exact: true });
  if ((await b.getAttribute('aria-pressed') === 'true') !== deseado) await b.click();
}

async function cuadro(page, capa, ancho = 400, fase = null, punto = [.3, .25]) {
  return page.evaluate(async ({ capa, ancho, fase, punto }) => {
    const canvas = new OffscreenCanvas(ancho, Math.round(ancho * 1.25));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const env = BancoPincel.entorno(canvas, { objects: [capa] });
    BancoPincel.capa(ctx, capa, env, fase);
    const { w, h } = env;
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

async function vigilaCuadros(page, ms) {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  return page.evaluate((ms) => new Promise((resolve) => {
    const proto = CanvasRenderingContext2D.prototype;
    const clear = proto.clearRect;
    let cuadros = 0;
    proto.clearRect = function (...args) {
      if (this.canvas.id === 'art') cuadros++;
      return clear.apply(this, args);
    };
    setTimeout(() => {
      proto.clearRect = clear;
      resolve(cuadros);
    }, ms);
  }), ms);
}

(async () => {
  const propio = ruta ? null : await sirveRaiz();
  if (propio) ruta = propio.url + '/tools/pincel/';
  const browser = await launch();
  try {
    const context = await browser.newContext({ viewport: { width: 395, height: 741 }, hasTouch: true });
    const page = await context.newPage();
    const errores = [];
    page.on('pageerror', (e) => errores.push(e.message));
    await page.goto(ruta);
    await pulsa(page, 'PINCEL');
    assert.equal((await capas(page)).length, 1, 'PINCEL elige una capa provisional');
    await pulsa(page, '✓ LISTO');
    assert.equal((await capas(page)).length, 0, 'salir sin tinta quita la capa');
    await pulsa(page, 'PINCEL');
    const alto = await page.locator('.pincel-fila').boundingBox();
    assert.ok(alto.height <= 56);
    assert.deepEqual(await page.locator('.pincel-puntas button').allTextContents(),
      ['PLUMA', 'MARC.', 'NEÓN', 'PUNTOS', 'TRAMA', 'SECO', 'CUADROS', 'BORRA']);
    assert.ok(await page.locator('.pincel-puntas').evaluate((e) => e.scrollWidth > e.clientWidth));
    await traza(page, linea);
    const [primera] = await capas(page);
    assert.equal(primera.tipo, 'trazo');
    assert.ok(JSON.stringify(primera).length < 6000);
    assert.ok((await cuadro(page, primera)).alfa > 200);
    await traza(page, [[.2, .7], [.55, .7]]);
    assert.equal((await capas(page))[0].trazos.length, 2);
    await pulsa(page, 'Deshacer');
    assert.deepEqual((await capas(page))[0].trazos, primera.trazos);
    await pulsa(page, 'Deshacer');
    assert.equal((await capas(page)).length, 0, 'el primer trazo y su capa salen en el mismo paso');
    await pulsa(page, 'Rehacer');
    assert.deepEqual((await capas(page))[0].trazos, primera.trazos);
    console.log('✓ Capa provisional, fila táctil y un paso por trazo');

    await page.evaluate((id) => Lienzo.api.elige(id), primera.id);
    await pulsa(page, 'PINCEL');
    await pulsa(page, 'BORRADOR');
    await traza(page, [[.3, .21], [.3, .30]]);
    const [borrada] = await capas(page);
    assert.equal((await cuadro(page, borrada)).alfa, 0);
    assert.ok((await cuadro(page, borrada, 400, null, [.23, .25])).alfa > 200);
    const antes = await cuadro(page, borrada);
    await pulsa(page, '✓ LISTO');
    assert.equal((await cuadro(page, (await capas(page))[0])).hash, antes.hash);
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
    await pulsa(page, 'PINCEL');
    await pulsa(page, 'PLUMA');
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
    await pulsa(page, '✓ LISTO');
    const [final] = await capas(page);
    assert.equal((await cuadro(page, final, 1080)).hash, (await cuadro(page, structuredClone(final),1080)).hash);
    const a = await cuadro(page, final, 1080);
    const b = await cuadro(page, final, 2560);
    assert.ok(a.caja.every((x,i) => Math.abs(x-b.caja[i]) < .004), 'misma forma a 1080 y 2560');
    console.log('✓ Borrador, toque con holgura, recentrado y continuación transformada');

    for (const punta of texturas) {
      await page.evaluate(() => {
        const api = Lienzo.api;
        for (const capa of api.doc().objects) api.quita(capa.id, { sinPaso: true });
      });
      await pulsa(page, 'PINCEL');
      await pulsa(page, punta);
      await relleno(page, false);
      await traza(page, forma);
      const [abierta] = await capas(page);
      const fase0 = await cuadro(page, abierta, 400, 0);
      const fase1 = await cuadro(page, abierta, 400, 1);
      const mitad = await cuadro(page, abierta, 400, .237);
      assert.ok(fase0.tinta > 50, punta + ' dibuja');
      assert.equal(fase0.hash, fase1.hash, punta + ' cierra el bucle');
      assert.equal(fase0.hash, (await cuadro(page, abierta)).hash, punta + ' en pausa queda en fase 0');
      assert.notEqual(fase0.hash, mitad.hash, punta + ' cambia durante el bucle');
      await relleno(page, true);
      await traza(page, forma);
      const [cerrada] = await capas(page);
      assert.ok(cerrada.trazos[1].relleno);
      const solo = { ...cerrada, trazos: [cerrada.trazos[1]] };
      assert.notEqual((await cuadro(page, solo)).hash, fase0.hash, punta + ' cambia con RELLENO');
      await traza(page, [[.8,.71]]);
      const [marca] = await capas(page);
      assert.ok((await cuadro(page, { ...marca, trazos: [marca.trazos[2]] })).tinta > 0, punta + ' deja marca al toque');
      await pulsa(page, '✓ LISTO');
      assert.ok(await vigilaCuadros(page, 260) > 0, punta + ' pide cuadros mientras se mueve');
    }
    assert.deepEqual(errores, []);
    console.log('✓ Los cinco pinceles de CAPAS, marcas al toque, RELLENO y cierre de fase 0/1');
  } finally {
    await browser.close();
    if (propio) await propio.cierra();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
