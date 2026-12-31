'use strict';
// ESTUDIO con un DNG de verdad (sintético, de valores conocidos): entra a tamaño del sensor, se revela desde él y sale igual.
//   FLIP_URL=http://127.0.0.1:87xx node tests/estudio-crudo.cjs
const assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), { launch } = require('./lib/harness.cjs'), { dng } = require('./util/dng-sintetico.cjs');
(async () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'flip-crudo-')), 'PXL_1.dng');
  // mitad izquierda: gris de 18 %; derecha: naranja 3 pasos arriba (en un JPEG ya no cabría)
  fs.writeFileSync(f, dng(u => (u < .5 ? [.18, .18, .18] : [2.9, 1.04, .24]), { w: 1536, h: 1024, ev: -2.5, giro: 6 }));
  const b = await launch(), err = [];
  try {
    const p = await (await b.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' })).newPage(); p.on('pageerror', e => err.push(e.message)); p.on('console', m => m.type() === 'error' && !/ERR_NAME_NOT_RESOLVED/.test(m.text()) && err.push(m.text()));
    await p.goto((process.env.FLIP_URL || 'http://127.0.0.1:8760').replace(/\/$/, '') + '/estudio2/'); await p.waitForFunction(() => !document.body.hasAttribute('data-cargando'));
    const [k] = await Promise.all([p.waitForEvent('filechooser'), p.locator('#abrirFuera').click()]); await k.setFiles(f);
    await p.waitForFunction(() => state.view === 'editor' && !!state.doc.fondo?.crudo, null, { timeout: 20000 });
    const m = await p.evaluate(() => { const i = Dibujo.fotos.get(state.doc.fondo.fotoId); return [i.naturalWidth, i.naturalHeight]; }); assert.deepEqual(m, [1024, 1536]); console.log('✓ entra a su tamaño y derecha', m);
    const mira = () => p.evaluate(async () => { const c = document.createElement('canvas'); c.width = 400; c.height = 600; Dibujo.draw(c, state.doc, null, 0); const x = c.getContext('2d'), q = (u, v) => [...x.getImageData(u, v, 1, 1).data].slice(0, 3); return { gris: q(200, 120), naranja: q(200, 480), ultimo: Revelado.medida.ultimo }; });
    const pone = async (id, quita) => { await p.evaluate(async ([id, quita]) => { if (quita) { globalThis.__c = state.doc.fondo.crudo; delete state.doc.fondo.crudo; } else if (globalThis.__c) state.doc.fondo.crudo = __c; await Revelado.cargaFilm(); await flipFilm.ready(id, 0, 1, 0, 0); state.doc.style.revelado = { id, foto: true }; await flipProyectos.prepara(state); }, [id, quita]); return mira(); };
    const jpg = await pone('RETRATO400', true), raw = await pone('RETRATO400', false); console.log('  desde la foto', JSON.stringify(jpg), '\n  desde el RAW ', JSON.stringify(raw));
    assert.notDeepEqual(raw.naranja, jpg.naranja); assert(Math.max(...raw.gris) - Math.min(...raw.gris) < 14); console.log('✓ la película se revela desde el sensor');
    const con = await p.evaluate(async () => { state.doc.objects.push(Lienzo.crea('forma', {}, state.doc)); const c = document.createElement('canvas'); c.width = 400; c.height = 600; Dibujo.draw(c, state.doc, null, 0); const q = c.getContext('2d').getImageData(200, 580, 1, 1).data; state.doc.objects.pop(); return [...q].slice(0, 3); });
    const sin = await p.evaluate(async () => { const c = document.createElement('canvas'); c.width = 400; c.height = 600; Dibujo.draw(c, state.doc, null, 0); return [...c.getContext('2d').getImageData(200, 580, 1, 1).data].slice(0, 3); });
    assert(con.every((v, i) => Math.abs(v - sin[i]) < 12), con + ' ' + sin); console.log('✓ con algo encima, la foto sigue siendo la del RAW', con, sin);
    await p.evaluate(() => { saved(); return flipProyectos.guardaYa?.(); }); await p.waitForTimeout(1500);
    const id = await p.evaluate(() => state.id); await p.reload(); await p.waitForFunction(() => !document.body.hasAttribute('data-cargando'));
    const vive = await p.evaluate(async id => { const r = await flipProyectos.lee(id), c = r?.doc?.fondo?.crudo; await flipProyectos.limpia?.(); const b = c && await flipProyectos.foto(c.fotoId); return b?.size || 0; }, id); assert.equal(vive, fs.statSync(f).size); console.log('✓ el RAW se guarda con el proyecto', vive);
    assert.deepEqual(err, []); console.log('TODO PASA');
  } catch (e) { console.log(e.message, err); process.exitCode = 1; } finally { await b.close(); }
})();
