// Contrato de GRÁFICOS (docs/graficos.js → flipGraficos), con el módulo solo en una página en blanco.
//
// · lista(): cada generador con su id, su nombre y hasta tres mandos con rango válido.
// · pinta(): cada generador dibuja algo, lo mismo con los mismos datos, distinto con otra semilla, cierra su bucle
//   (t = 0 y t = 1 son el mismo cuadro), no se sale de su caja y deja el lienzo como lo encontró.
// · Los colores salen de la paleta que se le da: con otra paleta, otros colores.
// · kit(): una identidad gráfica entera de una llamada, con su acomodo y sus cajas dentro de la caja pedida.
//   No necesita servidor.   node tests/graficos.cjs
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { launch } = require('./lib/harness.cjs');

const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const IDS = ['reticula', 'reticula-curva', 'puntos', 'barras', 'capsula', 'sellos', 'visor', 'marco', 'umbral', 'ventana', 'burbujas', 'ramas', 'texto-reparto',
  'motivo-iris', 'motivo-abanico', 'motivo-anillos', 'motivo-orbital', 'motivo-estratos', 'motivo-onda', 'motivo-pliegue', 'motivo-prisma'];

(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
    const errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    await page.setContent('<!doctype html><meta charset="utf-8"><body style="margin:0;background:#888">');
    await page.addScriptTag({ path: path.join(__dirname, '..', 'docs', 'graficos.js') });

    const lista = await page.evaluate(() => flipGraficos.lista());
    assert.deepEqual(lista.map(g => g.id), IDS, 'los generadores y su orden');
    for (const g of lista) {
      assert.ok(g.nombre && Array.isArray(g.mandos) && g.mandos.length <= 3, g.id + ': nombre y hasta tres mandos');
      for (const m of g.mandos) assert.ok(m.id && m.nombre && (Array.isArray(m.opciones) ? m.opciones.length > 1 : m.min <= m.def && m.def <= m.max), g.id + '.' + m.id + ': rango válido');
    }
    assert.ok(Number(await page.evaluate(() => flipGraficos.version)) >= 1, 'dice su versión');
    step('el catálogo', { generadores: lista.length });

    const medidas = await page.evaluate(ids => {
      const W = 360, H = 300, CAJA = { x: 60, y: 50, w: 240, h: 200 };
      const PAL = ['#10131a', '#f2efe4', '#ff3f6c', '#28b8ff', '#ffe9b0'], PAL2 = ['#f4f0e6', '#1c2430', '#1f8a4c', '#e8a41c', '#ffffff'];
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const g = c.getContext('2d', { willReadFrequently: true });
      // (lo que algunos piden para tener qué dibujar: un texto y una imagen de fondo, aquí un degradado con una mancha)
      const foto = document.createElement('canvas'); foto.width = 160; foto.height = 120;
      { const f = foto.getContext('2d'), d = f.createLinearGradient(0, 0, 160, 120); d.addColorStop(0, '#111'); d.addColorStop(1, '#eee'); f.fillStyle = d; f.fillRect(0, 0, 160, 120); f.fillStyle = '#c33'; f.beginPath(); f.arc(60, 50, 30, 0, 7); f.fill(); }
      const DATOS = { texto: 'UMBRAL NOCHE 27', fuente: foto };
      // (fondo transparente: lo que quede pintado es del generador)
      const pinta = (id, pal, semilla, t, ajustes) => { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); flipGraficos.pinta(g, id, ajustes || DATOS, CAJA, pal, semilla, t); return g.getImageData(0, 0, W, H).data; };
      const firma = px => { let h = 7; for (let i = 0; i < px.length; i += 4) h = (Math.imul(h, 31) + px[i] + px[i + 1] * 3 + px[i + 2] * 5 + px[i + 3] * 7) >>> 0; return h; };
      const out = {};
      for (const id of ids) {
        const r = out[id] = {};
        try {
          // (el estado del lienzo, con valores que no son los de fábrica: deben seguir ahí después de pintar)
          g.save(); g.globalAlpha = .9; g.lineWidth = 3; g.fillStyle = '#123456';
          const antes = [g.globalAlpha, g.lineWidth, g.fillStyle, g.globalCompositeOperation].join();
          pinta(id, PAL, 7, .25);
          r.estado = [g.globalAlpha, g.lineWidth, g.fillStyle, g.globalCompositeOperation].join() === antes;
          g.restore();
          const a = pinta(id, PAL, 7, .25);
          let pintados = 0, fuera = 0;
          for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (a[(y * W + x) * 4 + 3] > 8) { pintados++; if (x < CAJA.x - 30 || x > CAJA.x + CAJA.w + 30 || y < CAJA.y - 30 || y > CAJA.y + CAJA.h + 30) fuera++; }
          r.pintados = pintados; r.fuera = fuera;
          const fa = firma(a);
          r.igual = firma(pinta(id, PAL, 7, .25)) === fa;
          r.semilla = [11, 23, 99].some(s => firma(pinta(id, PAL, s, .25)) !== fa);
          r.bucle = firma(pinta(id, PAL, 7, 0)) === firma(pinta(id, PAL, 7, 1));
          r.paleta = firma(pinta(id, PAL2, 7, .25)) !== fa;
        } catch (e) { r.error = String(e).slice(0, 200); }
      }
      return out;
    }, IDS);
    for (const id of IDS) {
      const r = medidas[id];
      assert.equal(r.error, undefined, id + ': ' + r.error);
      assert.ok(r.pintados > 200, id + ': dibuja algo (' + r.pintados + ' px)');
      assert.ok(r.fuera <= r.pintados * .02, id + ': no se sale de su caja (' + r.fuera + ' de ' + r.pintados + ' px)');
      assert.equal(r.igual, true, id + ': con los mismos datos, el mismo dibujo');
      assert.equal(r.semilla, true, id + ': otra semilla, otro dibujo');
      assert.equal(r.bucle, true, id + ': el bucle cierra');
      assert.equal(r.paleta, true, id + ': los colores salen de la paleta');
      assert.equal(r.estado, true, id + ': deja el lienzo como lo encontró');
    }
    step('cada generador dibuja, repite, varía, cierra su bucle y respeta su caja', { generadores: IDS.length });

    const kit = await page.evaluate(() => {
      const c = document.createElement('canvas'); c.width = 400; c.height = 500;
      const g = c.getContext('2d', { willReadFrequently: true }), caja = { x: 20, y: 20, w: 360, h: 460 };
      const acomodos = new Set(), fallos = [];
      for (let s = 1; s <= 12; s++) {
        g.clearRect(0, 0, 400, 500);
        const r = flipGraficos.kit(g, caja, ['#10131a', '#f2efe4', '#ff3f6c', '#28b8ff', '#ffe9b0'], s, .3, { titulo: 'UMBRAL' });
        acomodos.add(r.acomodo);
        const cajas = Array.isArray(r.cajas) ? r.cajas : Object.values(r.cajas || {});
        if (!cajas.length) fallos.push('semilla ' + s + ': sin cajas');
        for (const b of cajas) if (b && (b.x < caja.x - 2 || b.y < caja.y - 2 || b.x + b.w > caja.x + caja.w + 2 || b.y + b.h > caja.y + caja.h + 2)) fallos.push('semilla ' + s + ': caja fuera ' + JSON.stringify(b));
        const px = g.getImageData(0, 0, 400, 500).data; let n = 0; for (let i = 3; i < px.length; i += 4) if (px[i] > 8) n++;
        if (n < 2000) fallos.push('semilla ' + s + ': casi no dibuja (' + n + ')');
      }
      return { acomodos: [...acomodos], fallos };
    });
    assert.deepEqual(kit.fallos, [], 'el kit: ' + kit.fallos.join(' | '));
    assert.ok(kit.acomodos.length >= 2, 'el kit cambia de acomodo con la semilla: ' + kit.acomodos);
    step('el kit arma una identidad gráfica de una llamada', kit.acomodos);

    assert.deepEqual(errors, [], 'sin errores de página: ' + errors.join(' | '));
    console.log('PASS · GRÁFICOS');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
