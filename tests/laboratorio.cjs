// ESTAMPILLAS después de estudio-uno: el laboratorio ya no es un modo (su diseñador vive en ESTUDIO, docs/estudio2/).
// De docs/laboratorio.js queda lo que usa la cámara, y llega a demanda con PRINT:
//   1 · no hay tarjeta ESTAMPILLAS en MODOS y pedir el módulo por programa deja la cámara; el archivo no se baja al
//       arrancar (va en los motores de PRINT)
//   2 · PRINT · TUYA pinta el diseño guardado para la cámara (flip.estampillas.camara), como antes
//   3 · DISEÑAR (panel de PRINT) manda a ESTUDIO la estampilla de esa variante —la NEGRA de fábrica con sus ajustes, o
//       la de TUYA— por el contrato ({que:'estampilla', design}); aquí la salida se anota en vez de navegar (la llegada
//       de verdad la prueba tests/estudio-entrada.cjs)
//   4 · el papel de la estampilla: relieve, luz estable y perforaciones reales, con un horneado por objeto
//   (Lo que probaba la sección de antes —su lanzador, sus mandos de teléfono y de computadora, la colección, su foto y
//    su video— se retiró con ella.)
//   FLIP_URL=http://127.0.0.1:8760 node tests/laboratorio.cjs      (FLIP_ENGINE=webkit para Safari)
'use strict';
const assert = require('node:assert/strict');
const { launch, openFlip, ENGINE } = require('./lib/harness.cjs');

const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const WK = ENGINE === 'webkit';
// Con la sesión de la Mac bloqueada el WebKit de Playwright no acepta toques («html intercepts pointer
// events»): ahí se manda el clic al elemento.
const tap = (page, selector) => WK ? page.locator(selector).first().dispatchEvent('click') : page.locator(selector).first().click();
const KIT = () => {
  window.LabKit = {
    diff(a, b) { let s = 0, n = 0; for (let i = 0; i < a.length; i += 4) { s += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); n += 3; } return +(s / n).toFixed(2); },
  };
};

(async () => {
  const browser = await launch();
  try {
    const { context, page, errors } = await openFlip(browser, { boot: !WK, sceneCamera: { scene: 'roomLit', w: 720, h: 1280, fps: 30 } });
    if (WK) { await tap(page, '#btnSplashOriginal'); await page.waitForFunction(() => vid.videoWidth > 0, null, { timeout: 15000 }); }
    await page.evaluate(() => { try { localStorage.removeItem('flip.estampillas.lab'); localStorage.removeItem('flip.estampillas.coleccion'); localStorage.removeItem('flip.estampillas.camara'); } catch (_) {} });

    // ── 1 · Ya no es un modo; llega a demanda con PRINT ──
    const arranque = await page.evaluate(async () => ({
      tarjeta: !!document.querySelector('#shellLauncher [data-mode="estampillas"], #shellLauncher [data-module="estampillas"]'),
      enLaPagina: /src="\.\/laboratorio\.js"/.test(await (await fetch('./index.html', { cache: 'no-store' })).text()),
      conPrint: _flipCameraAssets.PRENSA.includes('laboratorio.js'),
    }));
    await page.evaluate(() => flipShell.goModule('estampillas'));
    await page.waitForTimeout(400);
    const pedido = await page.evaluate(() => ({ modulo: flipShell.module(), tab: activeTab, activo: !!(window.flipLab && flipLab.active) }));
    assert.deepEqual(arranque, { tarjeta: false, enLaPagina: false, conPrint: true }, 'sin tarjeta; laboratorio.js no va en el arranque sino con PRINT');
    assert.deepEqual(pedido, { modulo: 'cam', tab: 'cam', activo: false }, 'pedir ESTAMPILLAS deja la cámara');
    step('1 · ESTAMPILLAS ya no es un modo y laboratorio.js llega con PRINT', { arranque, pedido });

    // ── 2 · PRINT · TUYA pinta el diseño mandado a la cámara ──
    const design = await page.evaluate(() => ({ pliego: 'HOJA', sel: 0, stamps: ['DIAGONAL', 'ESCALON', 'SOL', 'HORIZONTE', 'ESPACIO', 'PRISMA'].map((plantilla, i) => ({ ...flipEtiqueta.defaults(), plantilla, nombre: 'TUYA ' + i, seed: 90 + i })) }));
    await page.evaluate(d => { localStorage.setItem('flip.estampillas.camara', JSON.stringify(d)); _setCamFamily('PRENSA', 'MIA'); }, design);
    await page.waitForFunction(() => window.flipLab && window.flipEstampilla && camFamily === 'PRENSA' && camVariant === 'MIA', null, { timeout: 15000 });
    await page.waitForFunction(() => flipEstampilla.state().via === 'tuya', null, { timeout: 10000 });
    const cam = await page.evaluate(() => ({ modulo: flipShell.module(), variante: camFamily + '·' + camVariant, rotulo: (_getCamFamilyConfig('PRENSA').variants.find(v => v.id === 'MIA') || {}).label, via: flipEstampilla.state().via }));
    assert.deepEqual(cam, { modulo: 'cam', variante: 'PRENSA·MIA', rotulo: 'TUYA', via: 'tuya' }, 'el diseño va a la cámara y PRINT · TUYA lo pinta');
    step('2 · PRINT · TUYA pinta el diseño guardado para la cámara', cam);

    // ── 3 · DISEÑAR: la estampilla de la variante, a ESTUDIO ──
    await page.evaluate(() => { window.__aEstudio = []; flipShell.abreEstudio = entra => window.__aEstudio.push(entra); });
    const disena = async variante => {
      await page.evaluate(v => { _setCamFamily('PRENSA', v); }, variante);
      const n = await page.evaluate(() => window.__aEstudio.length + 1);
      await page.locator('#stampLab').dispatchEvent('click');
      await page.waitForFunction(n => window.__aEstudio.length === n, n, { timeout: 10000 });
      return page.evaluate(() => window.__aEstudio[window.__aEstudio.length - 1]);
    };
    const negra = await disena('INK');
    assert.equal(negra.que, 'estampilla');
    assert.deepEqual([negra.design.pliego, negra.design.stamps.length, negra.design.stamps[0].plantilla, negra.design.stamps[0].papel, negra.design.stamps[0].nombre], ['1', 1, 'CURVA', 'NEGRO', 'Nocturna'], 'DISEÑAR manda la NEGRA de fábrica');
    const tuya = await disena('MIA');
    assert.deepEqual([tuya.que, tuya.design.pliego, tuya.design.stamps.map(s => s.nombre)], ['estampilla', 'HOJA', design.stamps.map(s => s.nombre)], 'desde TUYA, DISEÑAR manda el diseño de la cámara');
    assert.equal(await page.evaluate(() => flipShell.module()), 'cam', 'sin pasar por un laboratorio');
    step('3 · DISEÑAR manda a ESTUDIO la estampilla de la variante', { negra: negra.design.stamps[0].plantilla + '·' + negra.design.stamps[0].papel, tuya: tuya.design.pliego });

    await page.evaluate(KIT);
    // ── 4 · Una estampilla y una hoja de seis, con la misma luz y un horneado por diseño ──
    const paper = await page.evaluate(() => {
      const c = document.createElement('canvas'); c.width = 840; c.height = 1080;
      const g = c.getContext('2d', { willReadFrequently: true });
      const templates = ['DIAGONAL', 'ESCALON', 'SOL', 'HORIZONTE', 'ESPACIO', 'PRISMA'];
      const stamps = templates.map((plantilla, i) => ({ ...flipEtiqueta.defaults(), plantilla, seed: 62 + i, desgaste: 0, foto: 'NO' }));
      const probe = pliego => {
        const d = { pliego, stamps }, n0 = flipPapel.state().horneado.n;
        flipPapel.luz({ az: 40, el: 24 });
        const L = flipLab.paint(g, c.width, c.height, d, null);
        const R = L.rects[0], x = Math.round(R.x + R.w * 0.37), y = Math.round(R.y + R.h * 0.37);
        const ht = flipPapel.textura('alt', [x, y, 36, 36]), nr = flipPapel.textura('nrm', [x, y, 36, 36]);
        const values = new Set(), da = g.getImageData(x, y, 36, 36).data;
        let pendiente = 0, vecino = 0, lejano = 0;
        for (let i = 0; i < ht.data.length; i += 4) {
          const h = 256 * ht.data[i] + ht.data[i + 1];
          values.add(h);
          if ((i / 4) % 36 < 35) vecino += Math.abs(h - 256 * ht.data[i + 4] - ht.data[i + 5]);
          const j = (i + 4 * 379) % ht.data.length;
          lejano += Math.abs(h - 256 * ht.data[j] - ht.data[j + 1]);
          pendiente += Math.hypot(nr.data[i] - 128, nr.data[i + 1] - 128);
        }
        flipLab.paint(g, c.width, c.height, d, null);
        const quieta = LabKit.diff(da, g.getImageData(x, y, 36, 36).data);
        flipPapel.luz({ az: 220, el: 24 });
        flipLab.paint(g, c.width, c.height, d, null);
        const luz = LabKit.diff(da, g.getImageData(x, y, 36, 36).data);
        let agujeros = null;
        if (L.sheet) {
          const S = L.sheet, u = Math.min(R.w, R.h) / 100;
          const sy = S.h / Math.max(3, Math.round(S.h / (5.6 * u)));
          const p = flipPapel.textura('alt', [Math.round(S.x + R.w), Math.round(S.y + 2 * sy), 1, 1]);
          const q = flipPapel.textura('alt', [Math.round(S.x + R.w + sy * 0.49), Math.round(S.y + 2 * sy), 1, 1]);
          agujeros = [p.data[2], q.data[2]];
        }
        return { horneados: flipPapel.state().horneado.n - n0, via: flipPapel.state().via, alturas: values.size, pendiente: +(pendiente / (36 * 36)).toFixed(2), fibra: +(vecino / lejano).toFixed(2), quieta, luz, agujeros };
      };
      flipPapel.olvidar();
      return [probe('1'), probe('HOJA')];
    });
    for (const p of paper) assert.ok(p.horneados === 1 && p.via === 'laboratorio' && p.alturas > 140 && p.pendiente > 0.5 && p.fibra < 0.95 && p.quieta === 0 && p.luz > 0.35, JSON.stringify(p));
    assert.ok(paper[1].agujeros[0] < 25 && paper[1].agujeros[1] > 230, 'los agujeros perforan el papel continuo: ' + JSON.stringify(paper[1]));
    step('relieve, luz estable y perforaciones reales, con un horneado por objeto', paper);
    assert.deepEqual(errors, [], 'sin errores de página');
    await context.close();
    console.log('PASS · laboratorio (' + ENGINE + ')');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
