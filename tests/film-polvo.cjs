// FILM · POLVO (v172): motas e hilos de copia sobre la foto, y la película de la casa que los trae de fábrica.
//   · el campo (film-polvo.js, sin página): nivel 0 no hace nada, la misma semilla da el mismo polvo, subir de
//     nivel conserva las marcas que ya estaban, nunca tapa más del 0,8 % del cuadro y va en milímetros de película
//     (la misma foto a otro tamaño lleva las mismas marcas en el mismo sitio);
//   · en la foto: con POLVO en 0 no cambia ni un punto; el polvo solo toca donde hay marca; aclara en negativos y en
//     blanco y negro (el blanco del papel), oscurece en diapositiva; con y sin pasada de papel; es repetible;
//   · el visor no lleva polvo (es de la copia: solo la foto);
//   · el mando: cada película guarda el suyo; OCASO 400 trae 4 de fábrica y las demás 0, y se recuerda al volver.
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { launch, openFlip } = require('./lib/harness.cjs');

// ── el campo, en Node ──
const P = require(path.join(__dirname, '..', 'docs', 'film-polvo.js'));
{
  assert.equal(P.NIVELES.length, 11, 'once niveles, del 0 al 10');
  assert.equal(P.campo({ seed: 713, w: 1024, h: 768, nivel: 0, mm: 36 }), null, 'nivel 0: nada');
  const igual = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  const a = P.campo({ seed: 713, w: 1024, h: 768, nivel: 6, mm: 36 }), b = P.campo({ seed: 713, w: 1024, h: 768, nivel: 6, mm: 36 }), c = P.campo({ seed: 714, w: 1024, h: 768, nivel: 6, mm: 36 });
  assert.ok(igual(a.data, b.data) && !igual(a.data, c.data), 'la misma semilla, el mismo polvo; otra semilla, otro');
  let prev = null;
  for (let nivel = 1; nivel <= 10; nivel++) for (const mm of nivel === 6 || nivel === 10 ? [24, 36, 70, 127] : [36]) {
    const f = P.campo({ seed: 713, w: 1024, h: 768, nivel, mm });
    if (!f) continue;
    let tapa = 0; for (const v of f.data) tapa += v;                // (lo que tapa: la cobertura sumada, no el contorno suavizado)
    assert.ok(tapa / 255 / f.data.length <= 0.008, `nivel ${nivel} a ${mm} mm: el polvo tapa como mucho el 0,8 % del cuadro: ${tapa / 255 / f.data.length}`);
    if (mm === 36) { if (prev) assert.ok(f.data.every((v, i) => v + 1 >= prev[i]), `nivel ${nivel}: conserva las marcas del nivel anterior`); prev = f.data; }
  }
  // la misma foto a otro tamaño: mismas marcas, mismo sitio (centro de masa y cobertura)
  const masa = (w, h) => { const f = P.campo({ seed: 713, w, h, nivel: 6, mm: 36 }); let s = 0, sx = 0, sy = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = f.data[y * w + x]; if (v) { s += v; sx += v * x / w; sy += v * y / h; } } return [s / 255 / (w * h), sx / s, sy / s, f.motas, f.fibras]; };
  const chica = masa(1024, 768), grande = masa(2560, 1920);
  assert.ok(Math.abs(chica[0] / grande[0] - 1) < 0.05 && Math.abs(chica[1] - grande[1]) < 0.004 && Math.abs(chica[2] - grande[2]) < 0.004 && chica[3] === grande[3] && chica[4] === grande[4], 'a otro tamaño, las mismas marcas en el mismo sitio: ' + JSON.stringify([chica, grande]));
}

function enPagina() {
  const fuente = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, 'rgb(40,70,140)'); g.addColorStop(1, 'rgb(190,150,120)'); x.fillStyle = g; x.fillRect(0, 0, w, h); return c; };
  const out = {};
  const revela = async (c, o) => { await flipFilm.ready(o.stock, 0, o.paper == null ? 1 : o.paper, 0, o.toner || 0); if (!flipFilm.develop(c, { format: 3, push: 0, paper: 1, ev: 0, grain: true, seed: 7.31, live: false, ...o })) throw Error('sin GPU'); return flipFilm.read().data; };
  return (async () => {
    for (const [nombre, w, h, o] of [['negativo con papel', 2048, 1536, { stock: 'OCASO400' }], ['negativo sin papel', 1024, 768, { stock: 'RETRATO400' }], ['copia de sala', 2048, 1536, { stock: 'OCASO400', paper: 3 }], ['diapositiva', 2048, 1536, { stock: 'VIVA50' }], ['blanco y negro virado', 2048, 1536, { stock: 'BNCLASICO400', toner: 1 }]]) {
      const c = fuente(w, h), campo = flipFilmPolvo.campo({ seed: 713, w, h, nivel: 6, mm: 36 }).data;
      const limpia = await revela(c, o), cero = await revela(c, { ...o, polvo: 0 }), con = await revela(c, { ...o, polvo: 6, polvoSeed: 713 }), otra = await revela(c, { ...o, polvo: 6, polvoSeed: 713 });
      const visor = await revela(c, { ...o, live: true }), visorCon = await revela(c, { ...o, live: true, polvo: 6, polvoSeed: 713 });
      const r = { ceroDistintos: 0, repetibleDistintos: 0, cambian: 0, fuera: 0, aclaran: 0, oscurecen: 0, visorDistintos: 0, soporte: 0 };
      for (let i = 0, p = 0; i < limpia.length; i += 4, p++) {
        if (campo[p]) r.soporte++;
        if (limpia[i] !== cero[i] || limpia[i + 1] !== cero[i + 1] || limpia[i + 2] !== cero[i + 2]) r.ceroDistintos++;
        if (con[i] !== otra[i] || con[i + 1] !== otra[i + 1] || con[i + 2] !== otra[i + 2]) r.repetibleDistintos++;
        if (visor[i] !== visorCon[i]) r.visorDistintos++;
        const d = (con[i] - limpia[i]) * 0.2126 + (con[i + 1] - limpia[i + 1]) * 0.7152 + (con[i + 2] - limpia[i + 2]) * 0.0722;
        if (con[i] !== limpia[i] || con[i + 1] !== limpia[i + 1] || con[i + 2] !== limpia[i + 2]) { r.cambian++; if (!campo[p]) r.fuera++; if (d > 0) r.aclaran++; else if (d < 0) r.oscurecen++; }
      }
      out[nombre] = r;
    }
    return out;
  })();
}

(async () => {
  const browser = await launch();
  try {
    const { page, errors } = await openFlip(browser, { todoCargado: true, context: { serviceWorkers: 'block' } });
    assert.equal(await page.evaluate(() => typeof flipFilmPolvo), 'object', 'el módulo del polvo está cargado');
    const m = await page.evaluate(enPagina);
    for (const [nombre, r] of Object.entries(m)) {
      assert.equal(r.ceroDistintos, 0, nombre + ': con POLVO en 0 la foto no cambia ni un punto');
      assert.equal(r.repetibleDistintos, 0, nombre + ': la misma semilla, la misma foto');
      assert.equal(r.visorDistintos, 0, nombre + ': el visor no lleva polvo');
      assert.equal(r.fuera, 0, nombre + ': el polvo solo toca donde hay marca');
      assert.ok(r.cambian > 0.6 * r.soporte, nombre + ': el polvo se ve: ' + JSON.stringify(r));
      if (nombre === 'diapositiva') assert.ok(r.oscurecen > 0.98 * r.cambian, nombre + ': sobre una diapositiva el polvo es negro: ' + JSON.stringify(r));
      else assert.ok(r.aclaran > 0.98 * r.cambian, nombre + ': sobre un negativo el polvo es blanco: ' + JSON.stringify(r));
    }
    // el mando, por película
    const mando = await page.evaluate(async () => {
      const poner = v => { const el = document.getElementById('filmPolvo'); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
      const leer = () => ({ valor: +document.getElementById('filmPolvo').value, texto: document.getElementById('vFilmPolvo').textContent, ajuste: flipFilm.settings().polvo });
      const a = { fila: !!document.getElementById('filmPolvo').closest('.film-ctrl-row'), etiqueta: document.getElementById('filmPolvo').closest('.film-ctrl-row').querySelector('.film-lbl').textContent };
      camFamily = 'FILM'; camVariant = 'OCASO400'; flipFilm.syncUI(); a.ocaso = leer();
      camVariant = 'RETRATO400'; flipFilm.syncUI(); a.retrato = leer();
      poner(3); a.retrato3 = leer();
      camVariant = 'OCASO400'; flipFilm.syncUI(); a.ocasoSigue = leer();
      poner(0); a.ocaso0 = leer();
      camVariant = 'RETRATO400'; flipFilm.syncUI(); a.retratoSigue = leer();
      a.guardado = JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => /film/i.test(k) && /polvos/.test(localStorage.getItem(k))) || '') || 'null')?.polvos || null;
      flipFilm.set({ polvo: 0 }); camVariant = 'OCASO400'; flipFilm.set({ polvo: 4 }); a.alFinal = [flipFilm.settings().polvo, (camVariant = 'RETRATO400', flipFilm.settings().polvo)];
      return a;
    });
    assert.ok(mando.fila && mando.etiqueta === 'POLVO', 'POLVO tiene su fila en los mandos de FILM');
    assert.deepEqual([mando.ocaso.valor, mando.ocaso.texto, mando.ocaso.ajuste], [4, '4', 4], 'OCASO 400 trae POLVO 4 de fábrica');
    assert.deepEqual([mando.retrato.valor, mando.retrato.ajuste], [0, 0], 'las demás salen limpias de fábrica');
    assert.deepEqual([mando.retrato3.valor, mando.ocasoSigue.valor, mando.ocaso0.valor, mando.retratoSigue.valor], [3, 4, 0, 3], 'cada película guarda su polvo');
    assert.deepEqual(mando.guardado, { RETRATO400: 3, OCASO400: 0 }, 'y se guarda por película: ' + JSON.stringify(mando.guardado));
    assert.deepEqual(mando.alFinal, [4, 0]);
    assert.deepEqual(errors, [], 'sin errores de página');
    console.log('✓ el polvo: solo en la foto, blanco en negativo y negro en diapositiva, y cada película guarda el suyo');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
