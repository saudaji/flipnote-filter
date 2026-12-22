// CLON · «detalle sobre lo difuso» (K5-A, look.softDetail) sobrevive al guardado y al enlace.
// Un look que lo lleva se guarda en flip.clon, vuelve tras recargar y viaja en el enlace y en el QR con
// un byte propio (141) delante del cierre; los looks que no lo llevan salen byte a byte como antes. Un
// campo ausente, de otro tipo o sin suavidad válida deja la ruta de siempre.
//
//   FLIP_URL=http://127.0.0.1:8760 node tests/clon-softdetail.cjs
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { launch, openFlip } = require('./lib/harness.cjs');

const step = (text, data) => console.log('✓ ' + text + (data ? ' · ' + JSON.stringify(data) : ''));

(async () => {
  const browser = await launch();
  try {
    const { page, errors } = await openFlip(browser, { boot: false, todoCargado: true, context: { serviceWorkers: 'block' } });
    await page.addScriptTag({ path: path.join(__dirname, 'lib', 'clon-estilos.js') });
    // Un look de foto con dominante, llevado a la forma que deja softPhoto (no hay referencia sintética
    // que la dispare: el banco no la toca). Con y sin el campo, para ver que el campo decide.
    const r = await page.evaluate(async () => {
      const E = clonEstilos, n = 256, A = E.scenes.retrato(n), B = E.scenes.exterior(n), P = flipClon.pass;
      const hash = async c => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data))).map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 20);
      const now = performance.now;
      const paint = async (look, src) => { const c = document.createElement('canvas'); c.width = c.height = n; performance.now = () => 4242; try { if (!flipClon._render(look, src, c)) throw Error('render'); } finally { performance.now = now; } return hash(c); };
      const base = flipClon.learn(E.styled(A, E.recipes.dominante), n, n);
      const plain = { ...JSON.parse(JSON.stringify(base)), soft: 0.0022, edge: 0, sat: 1.6, rampMix: 0.5, own: true, otOwn: 0 };
      delete plain.ot; delete plain.grade; delete plain.linearLight; delete plain.clarity;
      const detail = { ...plain, softDetail: true };
      const out = { pinta: {}, invalidos: {} };
      out.pinta.con = [await paint(detail, A), await paint(detail, B)];
      out.pinta.sin = [await paint(plain, A), await paint(plain, B)];
      // inválidos: de otro tipo, sin suavidad o fuera de escala → como sin el campo
      for (const [k, l] of Object.entries({ texto: { ...plain, softDetail: 'true' }, uno: { ...plain, softDetail: 1 }, sinSuave: { ...detail, soft: 0 }, ancho: { ...detail, soft: 0.01 } })) {
        const ref = { ...l }; delete ref.softDetail;
        out.invalidos[k] = { igual: (await paint(l, A)) === (await paint(ref, A)), byte141: P.pack(l).at(-2) === 141 };
      }
      // enlace: ida y vuelta, el byte 141 solo en el que lo lleva, y la copia pinta igual
      const bd = P.pack(detail), bp = P.pack(plain), cd = P.unpack(bd), cp = P.unpack(bp);
      out.enlace = { largo: [bd.length, bp.length], cola: [Array.from(bd.slice(-3)), Array.from(bp.slice(-3))], vuelta: String(P.pack(cd)) === String(bd), vueltaSin: String(P.pack(cp)) === String(bp),
        campo: [cd && cd.softDetail, cp && cp.softDetail], pinta: [await paint(cd, A), await paint(cd, B)], pintaSin: [await paint(cp, A), await paint(cp, B)] };
      // el mismo look sin el campo sale byte a byte igual que antes de K5-A: solo cambia el byte 141
      out.enlace.soloElByte = String(Array.from(bd.slice(0, -2)).concat(0)) === String(Array.from(bp));
      // un enlace con 141 en un look sin suavidad entra, pero sin el campo (ruta de siempre)
      const forged = Uint8Array.from([...bp.slice(0, -1), 141, 0]), noSoft = { ...plain, soft: 0 }, bn = P.pack(noSoft), fn = Uint8Array.from([...bn.slice(0, -1), 141, 0]);
      out.forjado = { conSuave: !!P.unpack(forged)?.softDetail, sinSuave: (() => { const l = P.unpack(fn); return l ? 'softDetail' in l : null; })() };
      // y con dos 141 o cualquier byte de más, no entra nada
      out.forjado.doble = P.unpack(Uint8Array.from([...bd.slice(0, -1), 141, 0]));
      // guardado: keep → flip.clon → (recarga) → vuelve con el campo; enlace y QR desde la galería
      const kept = flipClon.keep(JSON.parse(JSON.stringify(detail)));
      out.guardado = { id: kept.id, enDisco: JSON.parse(localStorage.getItem('flip.clon')).find(l => l.id === kept.id).softDetail, pinta: await paint(kept, A) };
      const link = P.link(kept.id), qr = P.qrText(kept.id);
      out.guardado.enlace = P.read(link)?.softDetail === true && P.read(qr)?.softDetail === true;
      return out;
    });
    assert.notDeepEqual(r.pinta.con, r.pinta.sin, 'el campo decide la ruta: con él, otra imagen');
    for (const [k, v] of Object.entries(r.invalidos)) assert.ok(v.igual && !v.byte141, k + ': campo inválido = ruta de siempre y sin byte en el enlace ' + JSON.stringify(v));
    step('campo ausente o inválido: ruta de siempre', r.invalidos);
    assert.equal(r.enlace.largo[0], r.enlace.largo[1] + 1, 'un byte más, solo en el look que lo lleva');
    assert.deepEqual(r.enlace.cola[0].slice(-2), [141, 0]);
    assert.notEqual(r.enlace.cola[1].at(-2), 141);
    assert.ok(r.enlace.vuelta && r.enlace.vueltaSin, 'ida y vuelta del enlace, con y sin el campo');
    assert.deepEqual(r.enlace.campo, [true, undefined]);
    assert.deepEqual(r.enlace.pinta, r.pinta.con, 'la copia del enlace pinta como el original');
    assert.deepEqual(r.enlace.pintaSin, r.pinta.sin);
    assert.ok(r.enlace.soloElByte, 'fuera del byte 141, el enlace es el de siempre');
    assert.ok(r.forjado.conSuave && r.forjado.sinSuave === false && r.forjado.doble === null, 'enlaces forjados: ' + JSON.stringify(r.forjado));
    step('enlace: byte 141 delante del cierre, ida y vuelta y copia idéntica', { bytes: r.enlace.largo });
    assert.equal(r.guardado.enDisco, true);
    assert.ok(r.guardado.enlace, 'el enlace y el QR de la galería llevan el campo');
    // recargar: el look vuelve de flip.clon con el campo y pinta igual
    await page.reload();
    await page.evaluate(() => window.__flipFixtureReady);
    await page.addScriptTag({ path: path.join(__dirname, 'lib', 'clon-estilos.js') });
    const back = await page.evaluate(async id => {
      const look = flipClon.looks().find(l => l.id === id), n = 256, c = document.createElement('canvas'); c.width = c.height = n;
      const now = performance.now; performance.now = () => 4242;
      try { flipClon._render(look, clonEstilos.scenes.retrato(n), c); } finally { performance.now = now; }
      const h = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, n, n).data))).map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 20);
      return { softDetail: look && look.softDetail, pinta: h };
    }, r.guardado.id);
    assert.equal(back.softDetail, true, 'vuelve de flip.clon con el campo');
    assert.equal(back.pinta, r.guardado.pinta, 'y pinta igual que antes de recargar');
    step('guardado: flip.clon → recarga → mismo look, misma imagen');
    assert.deepEqual(errors, []);
    console.log('CLON SOFTDETAIL PASS');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
