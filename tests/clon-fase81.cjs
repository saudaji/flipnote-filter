// CLON · «color y luz de la foto» (K1-A y K2-A, look.color81 y look.luz81) sobreviven al guardado y al enlace.
// Los dos campos van juntos: un look que los lleva se guarda en flip.clon, vuelve tras recargar y viaja en el
// enlace y en el QR en un bloque propio (142) delante del cierre, con su grano por tamaños; la copia pinta
// idéntica. Los looks que no los llevan salen byte a byte como antes. Un campo solo, de otro tipo o fuera de
// escala deja la ruta de siempre. Además, la memoria de luz (K2-C): tras un cambio de luz el visor llega a lo
// que da una medida fresca, sin brincos, y grabando no se vuelve a medir.
//
//   FLIP_URL=http://127.0.0.1:8760 node tests/clon-fase81.cjs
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
    const r = await page.evaluate(async () => {
      const E = clonEstilos, n = 256, P = flipClon.pass, scenes = ['retrato', 'exterior', 'cuarto'].map(k => E.scenes[k](n));
      const hash = async c => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data))).map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 20);
      const now = performance.now;
      const paint = async look => { const out = []; for (const src of scenes) { const c = document.createElement('canvas'); c.width = c.height = n; performance.now = () => 4242; try { if (!flipClon._render(look, src, c)) throw Error('render'); } finally { performance.now = now; } out.push(await hash(c)); } return String(out); };
      const copy = l => JSON.parse(JSON.stringify(l));
      // Ninguna referencia sintética del banco dispara esta ruta (nace de fotos reales, que no viven aquí): se
      // lleva una con dominante a la forma de una foto, con el color por bandas y la luz de su propia nube.
      const plain = { ...copy(flipClon.learn(E.styled(scenes[0], E.recipes.dominante), n, n)), absoluteTone: true, own: true, edge: 0,
        glow: { amount: 0.3, size: 0.03, from: 0.5, tint: [1, 0.8, 0.7] }, grain: { amount: 0.03, cells: 200, tone: [1, 1, 0.8, 0.5] } };
      for (const k of ['grade', 'linearLight', 'transferLight', 'clarity', 'soft', 'ca', 'edgeW', 'ground', 'bandPal', 'transferV', 'inkLift', 'print']) delete plain[k];
      const bands = new Float64Array(20), lights = [];
      for (let i = 0; i < plain.ot.length; i += 6) {
        const [L, a, b] = [0, 2, 4].map((o, k) => parseInt(plain.ot.substr(i + o, 2), 16) / 255 - (k ? 0.5 : 0)), j = 4 * Math.min(4, Math.floor(5 * L));
        lights.push(L); bands[j] += a; bands[j + 1] += b; bands[j + 2] += Math.hypot(a, b); bands[j + 3]++;
      }
      lights.sort((a, b) => a - b);
      const color81 = Array.from(bands, (v, i) => +(v / (i % 4 === 3 ? lights.length : bands[i - i % 4 + 3] || 1)).toFixed(6));
      const luz81 = [0.01, 0.5, 0.99].map(q => +lights[Math.floor(q * (lights.length - 1))].toFixed(6));
      const photo = { ...copy(plain), color81, luz81 };
      const grain = copy(photo); Object.assign(grain.grain, { oct: [0.0102, 0.0106, 0, 0.0023], fine: 410, was: 0.031, color: 0.0045 });
      // La misma foto reducida pierde el grano por tamaños: basta el grano medido (≥ 0,02) para seguir en la ruta.
      const small = copy(photo), smallPlain = copy(plain), faint = copy(photo), faintPlain = copy(plain);
      for (const l of [small, smallPlain]) delete l.glow;
      for (const l of [faint, faintPlain]) { delete l.glow; l.grain.amount = 0.01; }
      const out = { invalidos: {}, looks: {} };
      out.reducida = { ancla: (await paint(small)) !== (await paint(smallPlain)), tenue: (await paint(faint)) === (await paint(faintPlain)) };
      out.sin = await paint(plain); out.con = await paint(photo);
      const change = (key, fn) => { const l = copy(photo); fn(l); return [key, l]; };
      for (const [k, l] of [
        change('soloColor', l => { delete l.luz81; }), change('soloLuz', l => { delete l.color81; }),
        change('texto', l => { l.luz81 = '0.1,0.5,0.9'; }), change('textos', l => { l.color81 = l.color81.map(String); }),
        change('corto', l => { l.color81.pop(); }), change('nulo', l => { l.color81[4] = null; }),
        change('alReves', l => { l.luz81.reverse(); }), change('claroDeMas', l => { l.luz81[2] = 1.2; }),
        change('masa', l => { l.color81[3] += 0.5; }), change('croma', l => { l.color81[2] = 0.9; }),
      ]) out.invalidos[k] = { igual: (await paint(l)) === out.sin, mismosBytes: String(P.pack(l)) === String(P.pack(plain)) };
      for (const [k, l] of Object.entries({ photo, grain, small })) {
        const bytes = P.pack(l), back = P.unpack(bytes);
        out.looks[k] = { largo: bytes.length, vuelta: String(P.pack(back)) === String(bytes), campos: JSON.stringify([back.color81, back.luz81]) === JSON.stringify([color81, luz81]),
          oct: back.grain.oct, misma: (await paint(back)) === (await paint(l)) };
      }
      const bytes = P.pack(photo), bare = P.pack(plain), at = bare.length - 1;
      out.largoSin = bare.length; out.marca = [bytes[at], bytes[at + 1], bytes.at(-1)];
      out.soloElBloque = String([...bytes.slice(0, at), 0]) === String(Array.from(bare));
      out.vueltaSin = (l => l.color81 === undefined && l.luz81 === undefined && String(P.pack(l)) === String(bare))(P.unpack(bare));
      // forjados: números fuera de escala entran sin los campos; un bloque roto, repetido o de otro largo no entra
      const forge = (i, v) => { const b = P.pack(grain), d = new DataView(b.buffer); d.setFloat32(at + 2 + 4 * i, v); return P.unpack(b); };
      out.forjados = {};
      for (const [k, i, v] of [['luzNaN', 20, NaN], ['luzGrande', 22, 9], ['colorInfinito', 0, Infinity], ['granoGrande', 23, 50], ['finuraCero', 27, 0]]) {
        const l = forge(i, v);
        out.forjados[k] = !!l && !('color81' in l) && !('luz81' in l) && !('oct' in l.grain) && (await paint(l)) === (await paint(P.unpack(bare)));
      }
      const block = Array.from(bytes.slice(at, -1));
      out.noEntran = [[...bytes.slice(0, -1), ...block, 0], [...bytes.slice(0, at + 1), 22, ...bytes.slice(at + 2)], Array.from(bytes.slice(0, -9)), [...bare.slice(0, -1), 142, 0]].map(b => P.unpack(Uint8Array.from(b)));
      // guardado, enlace y QR desde la galería
      const kept = flipClon.keep(copy(grain)), saved = JSON.parse(localStorage.getItem('flip.clon')).find(l => l.id === kept.id);
      out.guardado = { id: kept.id, disco: JSON.stringify([saved.color81, saved.luz81]) === JSON.stringify([color81, luz81]), pinta: await paint(kept) };
      out.guardado.enlace = [P.read(P.link(kept.id)), P.read(P.qrText(kept.id))].map(l => JSON.stringify([l && l.color81, l && l.luz81]) === JSON.stringify([color81, luz81]));
      out.guardado.qr = !!P.qr(kept.id);
      return out;
    });
    assert.notEqual(r.con, r.sin, 'los campos deciden la ruta: con ellos, otra imagen');
    for (const [k, v] of Object.entries(r.invalidos)) assert.ok(v.igual && v.mismosBytes, k + ': campo inválido = ruta de siempre y el enlace de siempre ' + JSON.stringify(v));
    assert.deepEqual(r.reducida, { ancla: true, tenue: true }, 'sin grano por tamaños ni halo, decide el grano medido');
    step('campos ausentes, solos o inválidos: ruta de siempre', Object.keys(r.invalidos));
    assert.deepEqual(r.marca, [142, 23, 0]);
    assert.equal(r.looks.photo.largo, r.largoSin + 2 + 23 * 4);
    assert.equal(r.looks.grain.largo, r.largoSin + 2 + 30 * 4);
    assert.ok(r.soloElBloque && r.vueltaSin, 'fuera del bloque 142, el enlace es el de siempre');
    for (const [k, v] of Object.entries(r.looks)) assert.ok(v.vuelta && v.campos && v.misma, k + ': la copia del enlace pinta como el original ' + JSON.stringify(v));
    assert.deepEqual(r.looks.grain.oct, [0.0102, 0.0106, 0, 0.0023]);
    step('enlace: bloque 142 delante del cierre, ida y vuelta y copia idéntica', { sin: r.largoSin, con: r.looks.photo.largo, conGrano: r.looks.grain.largo });
    assert.ok(Object.values(r.forjados).every(Boolean), 'forjados fuera de escala: ' + JSON.stringify(r.forjados));
    assert.deepEqual(r.noEntran, [null, null, null, null], 'bloques rotos o repetidos: no entra nada');
    step('enlaces forjados');
    assert.ok(r.guardado.disco && r.guardado.qr, 'flip.clon y QR');
    assert.deepEqual(r.guardado.enlace, [true, true], 'el enlace y el QR de la galería llevan los campos');

    await page.reload();
    await page.evaluate(() => window.__flipFixtureReady);
    await page.addScriptTag({ path: path.join(__dirname, 'lib', 'clon-estilos.js') });
    const back = await page.evaluate(async id => {
      const look = flipClon.looks().find(l => l.id === id), n = 256, out = [], now = performance.now;
      for (const k of ['retrato', 'exterior', 'cuarto']) {
        const c = document.createElement('canvas'); c.width = c.height = n;
        performance.now = () => 4242;
        try { flipClon._render(look, clonEstilos.scenes[k](n), c); } finally { performance.now = now; }
        out.push(Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, n, n).data))).map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 20));
      }
      return String(out);
    }, r.guardado.id);
    assert.equal(back, r.guardado.pinta, 'y pinta igual que antes de recargar');
    step('guardado: flip.clon → recarga → misma imagen');

    // Memoria de luz: el visor cuadro a cuadro, con el reloj en la mano. El grano cambia de semilla cada 66 ms y
    // da la vuelta en 6402 ms: la medida fresca se toma con la misma semilla, dos vueltas después.
    const m = await page.evaluate(id => {
      const n = 180, E = clonEstilos, out = document.createElement('canvas'), x = out.getContext('2d', { willReadFrequently: true }), now = performance.now, S = k => E.scenes[k](n);
      out.width = out.height = n;
      const dim = (src, g) => { const c = document.createElement('canvas'), k = c.getContext('2d'); c.width = c.height = n; k.filter = 'brightness(' + g + ')'; k.drawImage(src, 0, 0); return c; };
      const draw = (src, t, opts) => { performance.now = () => t; try { if (!renderClon(src, n, n, x, false, id, opts || {})) throw Error('render'); } finally { performance.now = now; } return x.getImageData(0, 0, n, n).data; };
      const mid = d => { const v = []; for (let i = 0; i < d.length; i += 4) v.push(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]); return v.sort((a, b) => a - b)[v.length >> 1] / 2.55; };
      const far = (a, b) => { let sum = 0; for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]); return +(sum / a.length * 4 / 3).toFixed(3); };
      const res = {}, cases = { escena: [S('exterior'), S('cuarto')], subeLuz: [dim(S('retrato'), 0.5), S('retrato')], bajaLuz: [S('retrato'), dim(S('retrato'), 0.72)] };
      let T = 5e6;
      for (const [k, [a, b]] of Object.entries(cases)) {
        T += 1e6; let last = null, jump = 0, still;
        for (let f = 0; f < 135; f++) {
          const t = T + 33.33 * f, d = draw(f < 30 ? a : b, t), L = mid(d);
          if (f > 30) jump = Math.max(jump, Math.abs(L - last)); last = L;
          if (f === 42) still = [draw(b, t + 5, { path: 'capture' }).slice(), t + 5];
          if (f === 134) res[k] = { fin: far(d, draw(b, t + 12804)), salto: +jump.toFixed(2), foto: far(still[0], draw(b, still[1] + 51216, { path: 'capture' })) };
        }
      }
      // Grabando: la escena cambia y nadie vuelve a medir.
      T += 1e6; const toma = window.flipToma, seen = new Set();
      for (let f = 0; f < 12; f++) draw(S('retrato'), T + 33.33 * f);
      window.flipToma = { ...(toma || {}), activa: true };
      try { for (let f = 12; f < 72; f++) { draw(S(f < 30 ? 'retrato' : 'exterior'), T + 33.33 * f); seen.add(flipClon.state().escena); } } finally { window.flipToma = toma; }
      res.medidasGrabando = seen.size - 1;
      return res;
    }, r.guardado.id);
    for (const k of ['escena', 'subeLuz', 'bajaLuz']) assert.ok(m[k].fin <= 1.5 && m[k].salto <= 1.5 && m[k].foto <= 0.5, k + ': el visor llega a la medida fresca, sin brincos, y la foto va al día ' + JSON.stringify(m[k]));
    assert.equal(m.medidasGrabando, 0, 'grabando no se vuelve a medir');
    step('memoria de luz: llega a la medida fresca (sobre 255) y grabando no se mueve', m);
    assert.deepEqual(errors, []);
    console.log('CLON FASE81 PASS');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
