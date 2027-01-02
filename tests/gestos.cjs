// GESTOS del visor de CÁMARA y FAVORITOS (v136): lo que pidió un usuario real («el zoom con knob es muy torpe»,
// «el cuadro, al momento», «muchos clics para varios filtros de un mismo momento») y el sonido de las teclas.
//   1 · pellizco con dos dedos de verdad (toques del navegador; en WebKit, punteros de la página): continuo,
//       el punto entre los dedos se queda quieto, factor que sale y se va, tope elástico, dos toques 1×↔2×;
//       con zoom del sensor (de mentira): el sensor hasta su tope y recorte después; la perilla sigue de mando
//       fino; la rueda en computadora; con PÍXEL FINO el trazo a medias se deshace y manda el zoom;
//   2 · el zoom sale igual en el visor, en la foto (y en la toma del sensor) y en un cuadro de video; a 1× la
//       imagen es la de siempre punto por punto;
//   3 · el cuadro cambia con un toque en su ficha (y con F), al instante y sincronizado con AJUSTES y el engrane;
//   4 · favoritos: la estrella marca la cámara puesta con sus ajustes; la de CLON es la de su galería;
//       deslizar el visor y las flechas recorren lo que la banda enseña (v166): en reposo, solo los looks del
//       cajón de la cámara puesta (FILM, DIGITAL o CUSTOM), con vuelta y aunque haya favoritos de otros cajones
//       (la tira de Cámaras enseña los mismos); con Favoritos abierto, los favoritos; sin favoritos, de variante;
//       deslizar seguido mientras una cámara carga no se atora ni se salta ninguna;
//   5 · VARIOS: elegir en la tira (toque y toque largo) y UNA pulsación guarda N fotos del mismo cuadro;
//       ESCÁNER no se deja elegir; en video, deslizar cambia de look sin cortar la toma;
//   6 · el sonido de las teclas: su tecla en la barra (y M) lo apaga y lo enciende, con las pastillas al día;
//   7 · las dos pieles y las dos medidas; cuenta de toques antes / ahora; sin errores; lo que cuesta el recorte;
//   8 · (v137) CUADRO, la estrella, los favoritos y VARIOS van en un riel del marco (al lado o, si la imagen llena el
//       ancho, tendido debajo): ninguna de sus teclas cruza la imagen y la imagen no es menor que la de la v136 por
//       culpa de los rieles en ningún cuadro (el detector de encimados de toda la pantalla: tests/encimados.cjs).
//   FLIP_URL=http://127.0.0.1:8760 node tests/gestos.cjs [--shots carpeta]
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launch, openFlip, pickCamera, abreFavoritos, abreCamaras, abreCatalogo, aReposo: aReposoEn, ENGINE, probe } = require('./lib/harness.cjs');

const at = process.argv.indexOf('--shots');
const shots = at >= 0 ? path.resolve(process.argv[at + 1]) : '';
if (shots) fs.mkdirSync(shots, { recursive: true });
const REFS = path.join(__dirname, 'lib', 'clon-refs.js');
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const SCENE = { scene: 'roomLit', w: 1280, h: 720, fps: 30 };
const WEBKIT = ENGINE === 'webkit';
// La cuenta de toques de antes (camino de siempre, medida con la app sin estos cambios; ver la hoja).
// (zoom: AJUSTES › CUADRO › perilla › LISTO, y solo con zoom del sensor; look de CLON: INTERFAZ / OBJETO; tres looks
//  del mismo momento: INTERFAZ / OBJETO, en tres instantes; sonido: engrane › desplazar › Sonido › cerrar)
const ANTES = { zoom: 4, zoomSinSensor: null, cuadroIda: 4, cuadroVuelta: 4, clonLook: [3, 1], variosTel: [9, 5], sonido: 4 };

// ── Dedos ────────────────────────────────────────────────────────────────────
// Chromium: toques de verdad por el protocolo del navegador (pasan por touch-action, captura, cancelación).
// WebKit no lo tiene: punteros de la página sobre lo que haya en ese punto (mismo recorrido de eventos).
async function dedos(page, context) {
  if (!WEBKIT) {
    const cdp = await context.newCDPSession(page);
    return async (type, pts) => cdp.send('Input.dispatchTouchEvent', { type: { start: 'touchStart', move: 'touchMove', end: 'touchEnd' }[type], touchPoints: type === 'end' ? [] : pts.map((p, i) => ({ x: p.x, y: p.y, id: p.id == null ? i : p.id, radiusX: 4, radiusY: 4, force: 1 })) });
  }
  // WebKit no expone el protocolo táctil. Un deslizamiento sintético se entrega en la página de una vez.
  const sequence = events => page.evaluate(events => {
    const live = window.__gesDedos || (window.__gesDedos = new Map());
    const fire = (kind, p, id) => {
      const element = document.elementFromPoint(p.x, p.y) || document.body;
      const target = live.get(id)?.cap || element;
      target.dispatchEvent(new PointerEvent(kind, {
        pointerId: 100 + id, pointerType: 'touch', isPrimary: id === 0 && (kind !== 'pointerdown' || live.size === 0),
        clientX: p.x, clientY: p.y, bubbles: true, cancelable: true, composed: true, button: 0, buttons: kind === 'pointerup' ? 0 : 1,
      }));
      return element;
    };
    for (const [type, points] of events) {
      if (type === 'end') {
        for (const [id, state] of live) fire('pointerup', state.last, id);
        live.clear();
        continue;
      }
      for (const [i, point] of points.entries()) {
        const id = point.id ?? i;
        if (type === 'start' && !live.has(id)) {
          const cap = fire('pointerdown', point, id);
          live.set(id, { cap, last: point });
        } else if (type === 'move' && live.has(id)) {
          fire('pointermove', point, id);
          live.get(id).last = point;
        }
      }
    }
  }, events);
  return Object.assign((type, points) => sequence([[type, points]]), { sequence });
}
// (v137) Las teclas de los rieles, fuera de la imagen y de 44 × 44 o más. Devuelve cuántas se vieron.
const cruzan = (a, b) => !!a && !!b && a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;
// (v137) La imagen nunca se encoge por los rieles si una disposición le deja su tamaño de la v136 (el cuadro llenando
// el cristal): los rieles se tienden en el margen. Si ninguna puede (1:1 en 395 × 741), gana la que deja más imagen.
function tamanos(G, a, colores) {
  const R = 44, L = colores ? R : 0;
  const v136 = Math.min(G.w, G.h * a);                                   // ancho de la imagen sin rieles
  const F = 44, T = colores ? F : 0, lateral = Math.min(G.w - L - R, G.h * a), franja = Math.min(G.h - T - F, G.w / a) * a;   // (de lado 44 de ancho; tendidos, 44 de alto)
  const mixta = colores ? Math.min(G.w - R, (G.h - F) * a) : 0;   // (COLOR de lado, CUADRO tendido debajo)
  return { v136, lateral, franja, mixta, mejor: Math.max(lateral, franja, mixta), cabe: Math.max(lateral, franja, mixta) >= v136 - 1 };
}
async function rielesFuera(page, donde) {
  const r = await page.evaluate(() => ({ id: _getCurrentAspectId(), a: OUT_W / OUT_H, ...flipGestos.rieles() }));
  const t = tamanos(r.cristal, r.a, !!r.izq);
  assert.ok(r.imagen.w >= t.mejor - 1.5 && (!t.cabe || r.imagen.w >= t.v136 - 1.5), donde + ' · ' + r.id + ': la imagen no se encoge por los rieles (' + r.modo + '): ' + JSON.stringify({ imagen: r.imagen, ...t }));
  const vistas = r.teclas.filter(t => cruzan(t.caja, t.riel === 'der' ? r.der : r.izq));
  assert.ok(r.imagen && r.der && vistas.length >= 2, donde + ' · ' + r.id + ': el riel derecho y sus teclas: ' + JSON.stringify(r));
  for (const t of vistas) assert.ok(!cruzan(t.caja, r.imagen) && t.caja.w >= 44 && t.caja.h >= 44, donde + ' · ' + r.id + ': ' + t.que + ' sobre la imagen o chica: ' + JSON.stringify({ t, imagen: r.imagen }));
  return { cuadro: r.id, modo: r.modo, teclas: vistas.length, imagen: [r.imagen.w, r.imagen.h], v136: Math.round(t.v136) };
}
const rectOf = (page, sel) => page.evaluate(s => { const b = document.querySelector(s).getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; }, sel);
async function pellizco(touch, page, u, d0, d1, steps = 12, opts = {}) {
  const r = await rectOf(page, '#display'), cx = r.x + r.w * u.x, cy = r.y + r.h * u.y;
  const pts = d => [{ x: cx - d / 2, y: cy, id: 0 }, { x: cx + d / 2, y: cy, id: 1 }];
  await touch('start', [pts(d0)[0]]);
  await page.waitForTimeout(25);
  await touch('start', pts(d0));
  const zs = [];
  for (let i = 1; i <= steps; i++) {
    const distance = d0 + (d1 - d0) * i / steps;
    await touch('move', pts(distance));
    if (opts.esperePaso) await page.waitForFunction(zoom => Math.abs(flipGestos.estado().z - zoom) < .025, distance / d0);
    else await page.waitForTimeout(12);
    zs.push(await page.evaluate(() => flipGestos.estado().z));
  }
  if (opts.hold) return { zs, end: () => touch('end', []) };
  await touch('end', []);
  return { zs };
}
async function desliza(touch, page, dx) {
  const r = await rectOf(page, '#display'), y = r.y + r.h * 0.55, x0 = r.x + r.w * (dx < 0 ? 0.78 : 0.22);
  const events = [['start', [{ x: x0, y, id: 0 }]]];
  for (let i = 1; i <= 6; i++) events.push(['move', [{ x: x0 + dx * i / 6, y: y + i, id: 0 }]]);
  events.push(['end', []]);
  if (touch.sequence) await touch.sequence(events);
  else for (const [type, points] of events) await touch(type, points);
  await page.waitForTimeout(260);
}
// Los looks de un cajón por la regla, sin pasar por la tira (v166): cada película de FILM y cada variante a la vista de
// las demás cámaras, en el orden de CAM_FAMILIES; CLON · NUEVO es «crear uno», no un look. Con el rótulo de su ficha.
const anillo = (page, grupo) => page.evaluate(g => Object.entries(CAM_FAMILIES).filter(([, c]) => (c.grupo || 'digital') === g)
  .flatMap(([f, c]) => (c.porVariante ? c.variants : c.variants.filter(v => !v.oculta)).map(v => ({ k: f + ':' + v.id, nombre: c.porVariante ? v.label : (c.displayLabel || c.label) + ' · ' + v.label })))
  .filter(l => l.k !== 'CLON:NUEVO'), grupo);
const puesta = page => page.evaluate(() => { const nombre = document.getElementById('gesNombre'); return { k: camFamily + ':' + camVariant, grupo: CAM_FAMILIES[camFamily].grupo || 'digital', nombre: nombre.textContent, visible: nombre.classList.contains('is-on'), reposo: !document.getElementById('cameraHome').hidden && document.getElementById('cameraFavorites').hidden }; });
// Recorre un cajón con el dedo, la banda en reposo: tantos deslizamientos como looks tiene más uno (todos, en orden, sin
// repetir, y de vuelta al inicio) y dos hacia atrás. Nunca sale del cajón; cada paso dice el nombre de su ficha.
async function recorre(touch, page, grupo) {
  const ring = await anillo(page, grupo), n = ring.length, desde = (await puesta(page)).k, i0 = ring.findIndex(l => l.k === desde);
  assert.ok(n >= 2 && i0 >= 0, grupo + ': la cámara puesta es un look de su cajón: ' + JSON.stringify({ desde, ring: ring.map(l => l.k) }));
  const ida = [], vuelta = [];
  for (let i = 1; i <= n + 1; i++) { await desliza(touch, page, -140); ida.push(await puesta(page)); }
  for (let i = 1; i <= 2; i++) { await desliza(touch, page, 140); vuelta.push(await puesta(page)); }
  const tras = d => ring[((i0 + d) % n + n) % n];
  assert.deepEqual([...ida, ...vuelta].filter(s => s.grupo !== grupo || !s.reposo), [], grupo + ': deslizar nunca sale del cajón (y la banda sigue en reposo)');
  assert.deepEqual(ida.map(s => s.k), Array.from({ length: n + 1 }, (_, i) => tras(i + 1).k), grupo + ': ' + (n + 1) + ' deslizamientos pasan por sus ' + n + ' looks en orden y vuelven al inicio');
  assert.ok(new Set(ida.slice(0, n).map(s => s.k)).size === n && ida[n - 1].k === desde, grupo + ': sin repetir ninguno, y el ' + n + '.º es el de partida: ' + JSON.stringify(ida.map(s => s.k)));
  assert.deepEqual(ida.map(s => [s.nombre, s.visible]), Array.from({ length: n + 1 }, (_, i) => [tras(i + 1).nombre, true]), grupo + ': cada paso dice el nombre de su ficha un instante');
  assert.deepEqual(vuelta.map(s => s.k), [tras(n).k, tras(n - 1).k], grupo + ': hacia atrás, el anterior y el de antes');
  return { looks: n, desde, ida: ida.map(s => s.k), vuelta: vuelta.map(s => s.k) };
}
async function dosToques(touch, page, u) {
  const r = await rectOf(page, '#display'), p = { x: r.x + r.w * u.x, y: r.y + r.h * u.y, id: 0 };
  for (let i = 0; i < 2; i++) { await touch('start', [p]); await touch('end', []); }
  await page.waitForTimeout(320);
}

// En la página: luminancia reducida de una imagen y su correlación con otra.
const KIT = () => {
  window.__ges = {
    luma(src, w = 48, h = 36) { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, w, h); const d = x.getImageData(0, 0, w, h).data, o = new Float32Array(w * h); for (let i = 0; i < o.length; i++) o[i] = d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11; return o; },
    corr(a, b) { let ma = 0, mb = 0; for (let i = 0; i < a.length; i++) { ma += a[i]; mb += b[i]; } ma /= a.length; mb /= b.length; let n = 0, da = 0, db = 0; for (let i = 0; i < a.length; i++) { const x = a[i] - ma, y = b[i] - mb; n += x * y; da += x * x; db += y * y; } return da > 1 && db > 1 ? n / Math.sqrt(da * db) : 0; },
    dif(a, b) { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; },
    async img(dataUrl) { const b = await (await fetch(dataUrl)).blob(); return createImageBitmap(b); },
    // la fuente bajo un punto del visor, con el zoom puesto (la misma cuenta que gestos.js)
    bajo(u) { const e = flipGestos.estado(), sa = vid.videoWidth / vid.videoHeight, oa = display.width / display.height, fx = sa > oa ? oa / sa : 1, fy = sa > oa ? 1 : sa / oa, ux = camMirror() ? 1 - u.x : u.x; return { x: e.c[0] + (ux - 0.5) * fx / e.digital, y: e.c[1] + (u.y - 0.5) * fy / e.digital }; },
  };
};
async function descarga(page, fn, n = 1, ms = 30000) {
  const got = [];
  const on = d => got.push(d);
  page.on('download', on);
  await fn();
  const t0 = Date.now();
  while (got.length < n && Date.now() - t0 < ms) await page.waitForTimeout(100);
  page.off('download', on);
  const out = [];
  for (const d of got) { const p = await d.path(); out.push({ name: d.suggestedFilename(), file: p, url: 'data:image/jpeg;base64,' + fs.readFileSync(p).toString('base64') }); }
  return out;
}
async function hoja(page, name) { if (shots) await page.screenshot({ path: path.join(shots, name + (WEBKIT ? '-webkit' : '') + '.jpg'), type: 'jpeg', quality: 58, scale: 'css' }); }

(async () => {
  const browser = await launch();
  const allErrors = [];
  const ahora = {};
  try {
    // ════ Teléfono, piel INTERFAZ ════════════════════════════════════════════
    // (lee motores por su global, sin pasar por la interfaz: los pide ya cargados)
    const { context, page, errors } = await openFlip(browser, { todoCargado: true, piel: 'interfaz', sceneCamera: SCENE });
    allErrors.push(errors);
    await page.addScriptTag({ path: REFS });
    await page.evaluate(KIT);
    await page.waitForFunction(() => window.flipGestos && window.flipFavoritos && !document.getElementById('gesCapa').hidden, null, { timeout: 10000 });
    await page.waitForTimeout(500);
    const touch = await dedos(page, context);
    await hoja(page, 'gestos-0-camara');

    // ── 1 · pellizco ──
    await page.evaluate(() => pauseFrames(true));
    const u = { x: 0.35, y: 0.45 };
    const s0 = await page.evaluate(u => __ges.bajo(u), u);
    const p1 = await pellizco(touch, page, u, 60, 180, 12, { hold: true, esperePaso: true });
    const vivo = await page.evaluate(() => flipGestos.estado());
    const s1 = await page.evaluate(u => __ges.bajo(u), u);
    await p1.end();
    await page.waitForTimeout(80);
    const zs = p1.zs;
    assert.ok(Math.abs(vivo.z - 3) < 0.12, 'dos dedos de 60 a 180 px: 3×: ' + JSON.stringify(vivo));
    // sin saltos: cada lectura es la de una posición de los dedos (el zoom sigue la distancia entre ellos, paso a paso;
    // con la Mac cargada una lectura puede llegar uno o dos pasos tarde, nunca adelantada ni entre medias)
    const pasoDe = z => (z * 60 - 60) / 10;
    assert.ok(zs.every((z, i) => (!i || z >= zs[i - 1] - 1e-6) && Math.abs(pasoDe(z) - Math.round(pasoDe(z))) < 0.02 && Math.round(pasoDe(z)) <= i + 1 && Math.round(pasoDe(z)) >= i - 2), 'sin saltos (cada lectura es una posición de los dedos): ' + zs.map(z => z.toFixed(2)).join(' '));
    assert.ok(Math.hypot(s1.x - s0.x, s1.y - s0.y) < 0.004, 'el punto entre los dedos se queda quieto: ' + JSON.stringify({ s0, s1 }));
    assert.equal(vivo.indicador, '3×', 'el factor sale mientras se pellizca');
    await page.waitForTimeout(1400);
    assert.equal(await page.evaluate(() => flipGestos.estado().indicador), '', 'y se va solo');
    await hoja(page, 'gestos-1-zoom3');
    // tope elástico: pasado 8× cede un poco y al soltar vuelve a 8×
    const p2 = await pellizco(touch, page, { x: 0.5, y: 0.5 }, 40, 220, 10, { hold: true });
    const sobre = await page.evaluate(() => flipGestos.estado().z);
    await p2.end();
    await page.waitForTimeout(450);
    const tope = await page.evaluate(() => flipGestos.estado().z);
    assert.ok(sobre > 8.05 && sobre < 9.6 && Math.abs(tope - 8) < 0.02, 'tope elástico: pasa un poco de 8× y vuelve: ' + JSON.stringify({ sobre, tope }));
    // pellizcar hacia dentro vuelve a 1× sin salto y deja la imagen sin recorte
    await pellizco(touch, page, { x: 0.6, y: 0.4 }, 240, 20, 14);
    await page.waitForTimeout(450);
    const uno = await page.evaluate(() => flipGestos.estado());
    assert.ok(uno.z === 1 && uno.digital === 1 && uno.c[0] === 0.5 && uno.c[1] === 0.5, 'de vuelta a 1×, centrado: ' + JSON.stringify(uno));
    // dos toques: 1× → 2× en ese punto → 1×
    await dosToques(touch, page, { x: 0.3, y: 0.3 });
    const dos = await page.evaluate(() => flipGestos.estado().z);
    await dosToques(touch, page, { x: 0.3, y: 0.3 });
    const otraVez = await page.evaluate(() => flipGestos.estado().z);
    assert.ok(Math.abs(dos - 2) < 0.02 && Math.abs(otraVez - 1) < 0.02, 'dos toques alternan 1× y 2×: ' + JSON.stringify({ dos, otraVez }));
    // también si los dedos caen en la franja del cristal fuera de la imagen (debajo de ella, en 4:3)
    // (v137: en esas franjas pueden ir los rieles tendidos; se busca un renglón del marco que sea cristal libre)
    const fy = await page.evaluate(() => { const g = document.getElementById('osd').getBoundingClientRect(), r = display.getBoundingClientRect(), cx = r.left + r.width / 2; const libre = y => [-50, -25, 0, 25, 50].every(dx => { const e = document.elementFromPoint(cx + dx, y); return e && e.id === 'gesVidrio'; }); for (let y = Math.ceil(r.bottom) + 4; y < g.bottom - 4; y += 2) if (libre(y)) return (y - r.top) / r.height; for (let y = Math.floor(r.top) - 4; y > g.top + 4; y -= 2) if (libre(y)) return (y - r.top) / r.height; return null; });
    let franja = null;
    if (fy != null) {
      await pellizco(touch, page, { x: 0.5, y: fy }, 50, 100, 8);
      franja = await page.evaluate(() => flipGestos.estado().z);
      assert.ok(Math.abs(franja - 2) < 0.08, 'un pellizco en la franja del cristal, fuera de la imagen, también acerca: ' + JSON.stringify({ fy, franja }));
    }
    await page.evaluate(() => flipGestos.zoom(1));
    await page.evaluate(() => pauseFrames(false));
    step('pellizco con dos dedos: continuo, punto quieto, factor que se va, tope elástico, dos toques, también en la franja', { pasos: zs.map(z => +z.toFixed(2)), puntoQuieto: +Math.hypot(s1.x - s0.x, s1.y - s0.y).toFixed(5), sobre: +sobre.toFixed(2), tope, dos: +dos.toFixed(2), franja: franja == null ? 'sin franja' : +franja.toFixed(2), punteros: WEBKIT ? 'de la página' : 'toques del navegador' });

    // ── 1d · PÍXEL FINO: el trazo del primer dedo se deshace cuando llega el segundo ──
    await page.evaluate(() => { _setCamFamily('CONSOLA'); camVariant = 'PIXEL'; _applyCamState(); flipPixel._borraTrazos(); flipPixel._lamina({ modo: 'firma' }); });
    await page.waitForTimeout(500);
    const antesT = await page.evaluate(() => flipPixel.state().lamina.grupos);
    {
      const r = await rectOf(page, '#display'), a = { x: r.x + r.w * 0.4, y: r.y + r.h * 0.5, id: 0 }, b = { x: r.x + r.w * 0.6, y: r.y + r.h * 0.5, id: 1 };
      await touch('start', [a]); await page.waitForTimeout(40);
      await touch('move', [{ ...a, x: a.x - 6 }]); await page.waitForTimeout(30);
      const durante = await page.evaluate(() => flipPixel.state().lamina.grupos);
      await touch('start', [{ ...a, x: a.x - 6 }, b]);
      for (let i = 1; i <= 8; i++) { await touch('move', [{ ...a, x: a.x - 6 - i * 8 }, { ...b, x: b.x + i * 8 }]); await page.waitForTimeout(12); }
      await touch('end', []);
      await page.waitForTimeout(200);
      const st = await page.evaluate(() => ({ g: flipPixel.state().lamina.grupos, z: flipGestos.estado().z }));
      assert.ok(durante === antesT + 1 && st.g === antesT && st.z > 1.5, 'un dedo firma; con el segundo, el trazo se deshace y manda el zoom: ' + JSON.stringify({ antesT, durante, st }));
      await page.evaluate(() => { flipPixel._lamina({ modo: null }); flipGestos.zoom(1); });
      step('PÍXEL FINO: un dedo firma, dos dedos son del zoom (el trazo a medias se deshace)', { trazos: [antesT, durante, st.g], z: +st.z.toFixed(2) });
    }
    await page.evaluate(() => _setCamFamily('DSI'));
    await page.waitForTimeout(300);

    // ── 2 · el mismo zoom en el visor, la foto y el video ──
    const igual = await page.evaluate(async () => {
      FlipKit.hold();
      const out = {};
      const src = FlipKit.paint('roomLit', 0.4, { w: 1280, h: 720 });
      const dims = _getFlipRecordDimensions(display, { aspectRatio: _getCurrentAspectId(), resolution: 'medium', photo: true });
      const cap = (fam, variant, extra) => { const c = document.createElement('canvas'); c.width = dims.width; c.height = dims.height; _resetCamEngineState('capture'); _renderCamEngineFrame(src, src.width, src.height, c.getContext('2d'), false, { path: 'capture', family: fam, variant, now: 1000, resolution: 'medium', outW: c.width, outH: c.height, own: true, ...(extra || {}) }); return c; };
      const pre = (fam, variant) => { _resetCamEngineState('preview'); const c = document.createElement('canvas'); c.width = display.width; c.height = display.height; _renderCamEngineFrame(src, src.width, src.height, c.getContext('2d'), false, { path: 'preview', family: fam, variant, now: 1000, own: true }); return c; };
      for (const [fam, variant] of [['DSI', 'STD'], ['AUTO03', 'DAY'], ['DLPHN', 'STD'], ['FILM', 'RETRATO400']]) {
        flipGestos.zoom(1);
        const p1 = __ges.luma(pre(fam, variant)), c1 = __ges.luma(cap(fam, variant));
        flipGestos.zoom(2.5, { x: 0.3, y: 0.6 });
        const p2 = __ges.luma(pre(fam, variant)), c2 = __ges.luma(cap(fam, variant)), v2 = __ges.luma(cap(fam, variant, { motion: true }));
        // la verdad: la escena recortada a mano (lo que se ve a 1× es el recorte centrado; se toma su parte) y pasada por el motor a 1×
        const e = flipGestos.estado(), sa = src.width / src.height, oa = display.width / display.height, fx = sa > oa ? oa / sa : 1, fy = sa > oa ? 1 : sa / oa;
        const w = src.width * fx / e.digital, h = src.height * fy / e.digital, man = document.createElement('canvas'); man.width = Math.round(w); man.height = Math.round(h);
        man.getContext('2d').drawImage(src, e.c[0] * src.width - w / 2, e.c[1] * src.height - h / 2, w, h, 0, 0, man.width, man.height);
        flipGestos.zoom(1);
        _resetCamEngineState('capture');
        const t = document.createElement('canvas'); t.width = dims.width; t.height = dims.height; _renderCamEngineFrame(man, man.width, man.height, t.getContext('2d'), false, { path: 'capture', family: fam, variant, now: 1000, resolution: 'medium', outW: t.width, outH: t.height, own: true });
        const verdad = __ges.luma(t);
        out[fam] = { vistaFoto: +__ges.corr(p2, c2).toFixed(3), vistaVideo: +__ges.corr(p2, v2).toFixed(3), fotoVerdad: +__ges.corr(c2, verdad).toFixed(3), sinZoom: +__ges.corr(c1, c2).toFixed(3), a1: +__ges.corr(p1, c1).toFixed(3) };
      }
      cameraRunning = true; scheduleFrame(cameraLoop);
      return out;
    });
    for (const [fam, m] of Object.entries(igual)) {
      assert.ok(m.vistaFoto > 0.8 && m.vistaVideo > 0.8, fam + ': el zoom de la foto y del video es el del visor: ' + JSON.stringify(m));
      assert.ok(m.fotoVerdad > 0.9, fam + ': y es el recorte que toca (frente a la escena recortada a mano): ' + JSON.stringify(m));
      assert.ok(m.sinZoom < m.fotoVerdad - 0.1, fam + ': y no es la foto sin zoom: ' + JSON.stringify(m));
    }
    // a 1× la imagen es la de siempre: el envoltorio no toca nada (mismos puntos que el motor solo)
    const intacta = await page.evaluate(() => {
      FlipKit.hold(); flipGestos.zoom(1);
      const src = FlipKit.paint('roomLit', 0.2, { w: 1280, h: 720 }), a = document.createElement('canvas'), b = document.createElement('canvas');
      a.width = b.width = display.width; a.height = b.height = display.height;
      _resetCamEngineState(); _renderCamEngineFrame(src, src.width, src.height, a.getContext('2d'), false, { path: 'preview', now: 500, own: true });
      _resetCamEngineState(); _renderCamEngineFrame(src, src.width, src.height, b.getContext('2d'), false, { path: 'preview', now: 500, own: true, sinZoom: true });
      const da = a.getContext('2d').getImageData(0, 0, a.width, a.height).data, db = b.getContext('2d').getImageData(0, 0, b.width, b.height).data;
      let diff = 0; for (let i = 0; i < da.length; i++) if (da[i] !== db[i]) diff++;
      cameraRunning = true; scheduleFrame(cameraLoop);
      return diff;
    });
    assert.equal(intacta, 0, 'a 1× el visor sale punto por punto como siempre');
    // de punta a punta: una foto de verdad con el disparador, a 2× y a 1× (AUTO 03: imagen continua)
    await page.evaluate(() => _setCamFamily('AUTO03'));
    const disparo = async z => {
      await page.evaluate(z => flipGestos.zoom(z, { x: 0.5, y: 0.5 }), z);
      await page.waitForTimeout(700);
      const vista = await page.evaluate(() => Array.from(__ges.luma(display)));
      const [foto] = await descarga(page, () => page.locator('#deckShutter').click(), 1);
      return { vista, foto: foto.url };
    };
    const D2 = await disparo(2), D1 = await disparo(1);
    const e2e = await page.evaluate(async ([a, b]) => { const fa = __ges.luma(await __ges.img(a.foto)), fb = __ges.luma(await __ges.img(b.foto)), va = Float32Array.from(a.vista), vb = Float32Array.from(b.vista); return { a2x: +__ges.corr(fa, va).toFixed(3), a1x: +__ges.corr(fb, vb).toFixed(3), cruzada: +__ges.corr(fb, va).toFixed(3) }; }, [D2, D1]);
    assert.ok(e2e.a2x > 0.7 && Math.abs(e2e.a2x - e2e.a1x) < 0.2 && e2e.a2x > e2e.cruzada + 0.1, 'la foto del disparador a 2× es lo que enseñaba el visor (igual de parecida que a 1×, y no es la de 1×): ' + JSON.stringify(e2e));
    await page.evaluate(() => _setCamFamily('DSI'));
    step('el zoom es el mismo en el visor, la foto y el video; a 1× nada cambia', { ...igual, intacta, disparador: e2e });

    // ── 3 · el cuadro, con un toque ──
    let n = 0;
    const toca = async sel => { await page.locator(sel).first().click(); n++; await page.waitForTimeout(160); };
    // Banda única bajo la imagen: las miniaturas y VARIOS viven en reposo si caben; si no, en Favoritos (su tecla ★
    // en reposo o, si no cabe, deslizar hacia arriba la tecla de Cámaras: el camino del arnés).
    const aLaVista = async sel => {
      const visible = () => page.evaluate(s => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 4 && r.height > 4 && getComputedStyle(e).visibility !== 'hidden'; }, sel);
      await page.waitForTimeout(300);     // la banda se reparte un instante después de cambiar de cámara
      if (await visible()) return;
      await abreFavoritos(page);
      await page.waitForTimeout(250);
      assert.ok(await visible(), sel + ' queda a la vista en Favoritos');
    };
    const aReposo = async () => {
      for (let i = 0; i < 3 && await page.evaluate(() => document.getElementById('cameraHome').hidden); i++) { await page.locator('#navCameraToggle').click(); await page.waitForTimeout(200); }
    };
    const cierraFavoritos = aReposo;
    await toca('#gesCuadro');
    await page.waitForTimeout(400);
    const c916 = await page.evaluate(() => ({ id: _getCurrentAspectId(), ficha: document.querySelector('#gesCuadro span').textContent, ajustes: flipAudioSettings.aspectRatio, boton: document.querySelector('#camAspect .asp-btn.active') && document.querySelector('#camAspect .asp-btn.active').textContent, lienzo: display.width / display.height, css: display.getBoundingClientRect().width / display.getBoundingClientRect().height }));
    assert.ok(c916.id === '9:16' && c916.ficha === '9:16' && c916.ajustes === '9:16' && c916.boton === '9:16' && Math.abs(c916.css - 9 / 16) < 0.03, 'un toque: 9:16, el visor se acomoda y AJUSTES lo sabe: ' + JSON.stringify(c916));
    await hoja(page, 'gestos-3-cuadro916');
    const ida = n; n = 0;
    const enRiel = [await rielesFuera(page, 'teléfono INTERFAZ')];
    while ((await page.evaluate(() => _getCurrentAspectId())) !== '4:3' && n < 6) { await toca('#gesCuadro'); await page.waitForTimeout(250); enRiel.push(await rielesFuera(page, 'teléfono INTERFAZ')); }
    ahora.cuadro = { ida, vuelta: n };
    await page.waitForTimeout(400);
    step('el cuadro cambia con un toque en su ficha, al instante, y AJUSTES queda igual', { ...c916, toques: ahora.cuadro });
    step('el riel derecho (cuadro, estrella, favoritos) queda fuera de la imagen en los cuatro cuadros', enRiel);

    // ── 4 · favoritos ──
    await page.evaluate(() => { for (const k of ['pixel', 'poster']) flipClon.keep(flipClon.learn(clonRefs[k]())); });
    // sin favoritos, deslizar recorre las variantes
    await page.evaluate(() => pauseFrames(true));
    const v0 = await page.evaluate(() => camVariant);
    await desliza(touch, page, -140);
    const v1 = await page.evaluate(() => ({ v: camVariant, nombre: document.getElementById('gesNombre').textContent }));
    await desliza(touch, page, 140);
    assert.ok(v0 === 'STD' && v1.v === 'LGCY' && (await page.evaluate(() => camVariant)) === 'STD', 'sin favoritos, deslizar pasa de variante: ' + JSON.stringify({ v0, v1 }));
    await page.evaluate(() => pauseFrames(false));
    // marcar: DSI (con su trama), AUTO 03, FILM, y un look de CLON
    n = 0;
    await page.evaluate(() => { const s = document.getElementById('dsiTrama') || null; return s; });
    await toca('#gesTira .ges-estrella');
    const marcaToques = n;
    await pickCamera(page, 'AUTO03'); await toca('#gesTira .ges-estrella');
    await pickCamera(page, 'FILM', 'RETRATO400'); await toca('#gesTira .ges-estrella');
    await pickCamera(page, 'CLON');
    const looks = await page.evaluate(() => flipClon.looks().map(l => l.id));
    await page.evaluate(id => flipClon.use(id), looks[0]);
    await page.waitForTimeout(250);
    await toca('#gesTira .ges-estrella');
    const favs1 = await page.evaluate(() => ({ lista: flipFavoritos.visibles().map(f => f.family + ':' + f.variant), clonFav: flipClon.looks().filter(l => l.fav).map(l => l.id), tira: document.querySelectorAll('#camDeck .ges-fav').length, estrella: document.querySelector('#gesTira .ges-estrella').getAttribute('aria-pressed') }));
    assert.deepEqual([favs1.lista, favs1.clonFav, favs1.tira, favs1.estrella], [['DSI:STD', 'AUTO03:DAY', 'FILM:RETRATO400', 'CLON:' + looks[0]], [looks[0]], 4, 'true'], 'la estrella marca lo puesto; en CLON es la estrella del look: ' + JSON.stringify(favs1));
    // la estrella de la galería de CLON es la misma: marcar otro allí lo pone en la tira; quitarla, lo quita
    await page.evaluate(id => { flipClon.gallery(true); }, null);
    await page.waitForTimeout(300);
    await page.locator('#clonGaleria .clon-carta[data-id="' + looks[1] + '"]').click();
    await page.locator('#clonGaleria [data-clon="fav"]').click();
    await page.locator('#clonGaleria [data-clon="cerrar"]').click();
    await page.waitForTimeout(300);
    const conB = await page.evaluate(() => flipFavoritos.visibles().map(f => f.variant));
    assert.ok(conB.includes(looks[1]), 'un look con estrella en su galería sale en la tira: ' + JSON.stringify(conB));
    await page.evaluate(() => flipClon.gallery(true)); await page.waitForTimeout(250);
    await page.locator('#clonGaleria .clon-carta[data-id="' + looks[1] + '"]').click();
    await page.locator('#clonGaleria [data-clon="fav"]').click();
    await page.locator('#clonGaleria [data-clon="cerrar"]').click();
    await page.waitForTimeout(300);
    assert.ok(!(await page.evaluate(() => flipFavoritos.visibles().map(f => f.variant))).includes(looks[1]), 'y quitarle la estrella allí lo quita de aquí');
    await hoja(page, 'gestos-4-tira');
    const conTira = await rielesFuera(page, 'teléfono INTERFAZ con 4 favoritos');
    // ── 4b · (v166) deslizar recorre lo que la banda enseña: en reposo, solo los looks del cajón de la cámara puesta ──
    // (la queja: parado en FILM · CINE 500T, deslizar llevaba a DSi · STD, un favorito de otro cajón)
    const otros = await page.evaluate(() => flipFavoritos.visibles().map(f => CAM_FAMILIES[f.family].grupo || 'digital'));
    assert.ok(otros.includes('digital') && otros.includes('custom'), 'hay favoritos de otros cajones a la mano: ' + JSON.stringify(otros));
    const cajones = {};
    for (const [grupo, pon] of [['film', () => pickCamera(page, 'FILM', 'CINE500T')], ['digital', () => pickCamera(page, 'DSI', 'STD')],
      ['custom', async () => { await pickCamera(page, 'CLON'); await page.evaluate(id => flipClon.use(id), looks[0]); }]]) {
      await pon();
      await aReposo();
      await page.waitForTimeout(250);
      await page.evaluate(() => pauseFrames(true));
      cajones[grupo] = await recorre(touch, page, grupo);
      await page.evaluate(() => pauseFrames(false));
    }
    // la tira de Cámaras (entera) enseña los mismos looks que recorre el dedo: salen de la misma lista
    const enTira = [], familias = [];
    for (const g of ['film', 'digital', 'custom']) {
      await abreCamaras(page, g);
      enTira.push(...(await page.evaluate(() => [...document.querySelectorAll('#navStrip [data-strip-family][data-strip-variant]')].map(t => ({ k: t.dataset.stripFamily + ':' + t.dataset.stripVariant, g: CAM_FAMILIES[t.dataset.stripFamily].grupo || 'digital' })))));
      familias.push(...await page.evaluate(() => [...document.querySelectorAll('#navStrip [data-strip-family]')].map(t => t.dataset.stripFamily)));
    }
    await aReposo();
    // (v181: una ficha por cámara —sus versiones van en la banda—; en FILM y en CLON, una por look)
    for (const g of ['film', 'custom']) assert.deepEqual([...new Set(enTira.filter(t => t.g === g && t.k !== 'CLON:NUEVO').map(t => t.k))].sort(), (await anillo(page, g)).map(l => l.k).filter(k => !k.startsWith('ESCANER')).sort(), g + ': Cámaras enseña los mismos looks que recorre el deslizamiento');
    for (const { k } of await anillo(page, 'digital')) assert.ok(familias.includes(k.split(':')[0]), k + ' tiene su ficha en Cámaras');
    step('en reposo, deslizar recorre solo el cajón de la cámara puesta, con vuelta y con el nombre de su ficha (con favoritos de otros cajones a la mano); la tira enseña los mismos', Object.fromEntries(Object.entries(cajones).map(([g, c]) => [g, { looks: c.looks, desde: c.desde, primeros: c.ida.slice(0, 3), vuelta: c.vuelta }])));
    // con la vista de Favoritos abierta, deslizar recorre los favoritos (de cualquier cajón): siguiente / anterior,
    // con su nombre un instante
    await page.evaluate(id => flipClon.use(id), looks[0]);
    await page.waitForTimeout(200);
    await abreFavoritos(page);
    n = 0;
    await desliza(touch, page, -140); n++;
    const tras1 = await page.evaluate(() => ({ cam: camFamily + ':' + camVariant, nombre: document.getElementById('gesNombre').textContent, visible: document.getElementById('gesNombre').classList.contains('is-on'), favoritos: !document.getElementById('cameraFavorites').hidden }));
    await desliza(touch, page, 140); n++;
    const tras2 = await page.evaluate(() => camFamily + ':' + camVariant);
    assert.ok(tras1.cam === 'DSI:STD' && tras1.visible && /DSi/i.test(tras1.nombre) && tras1.favoritos && tras2 === 'CLON:' + looks[0], 'con Favoritos abierto, deslizar pasa al favorito siguiente (y vuelve), con su nombre un instante: ' + JSON.stringify({ tras1, tras2 }));
    // tocar una miniatura salta directo
    await aLaVista('.ges-fav');
    await page.locator('#camDeck .ges-fav').nth(2).click();
    await page.waitForTimeout(250);
    assert.equal(await page.evaluate(() => camFamily + ':' + camVariant), 'FILM:RETRATO400', 'tocar una miniatura salta a ella');
    // sus ajustes: dos favoritos de la misma cámara, cada uno con lo suyo
    await page.evaluate(() => { const s = document.getElementById('filmEv'); s.value = s.max; s.dispatchEvent(new Event('input', { bubbles: true })); flipFavoritos.marcar(true); });
    const evAlto = await page.evaluate(() => document.getElementById('filmEv').value);
    await cierraFavoritos(); await pickCamera(page, 'FILM', 'CALIDO200');
    await page.evaluate(() => { const s = document.getElementById('filmEv'); s.value = s.min; s.dispatchEvent(new Event('input', { bubbles: true })); flipFavoritos.marcar(true); });
    const evBajo = await page.evaluate(() => document.getElementById('filmEv').value);
    const fi = await page.evaluate(() => flipFavoritos.visibles().map(f => f.family + ':' + f.variant));
    await aLaVista('.ges-fav');
    await page.locator('#camDeck .ges-fav').nth(fi.indexOf('FILM:RETRATO400')).click(); await page.waitForTimeout(200);
    const evA = await page.evaluate(() => document.getElementById('filmEv').value);
    await aLaVista('.ges-fav');
    await page.locator('#camDeck .ges-fav').nth(fi.indexOf('FILM:CALIDO200')).click(); await page.waitForTimeout(200);
    const evB = await page.evaluate(() => document.getElementById('filmEv').value);
    assert.ok(evA === evAlto && evB === evBajo && evAlto !== evBajo, 'cada favorito vuelve con sus ajustes: ' + JSON.stringify({ evAlto, evBajo, evA, evB }));
    await page.evaluate(() => { const s = document.getElementById('filmEv'); s.value = '0'; s.dispatchEvent(new Event('input', { bubbles: true })); flipFavoritos.marcar(false); });
    ahora.favorito = { marcar: marcaToques, pasar: 1, saltar: 1 };
    step('favoritos: estrella (la de CLON es la misma), tira, deslizar con nombre, saltar, y cada uno con sus ajustes', { lista: favs1.lista, tras1, ev: [evA, evB], riel: conTira });

    // ── 5 · VARIOS: N fotos del mismo cuadro ──
    await cierraFavoritos(); await pickCamera(page, 'ESCANER'); await page.waitForTimeout(200);
    await page.evaluate(() => flipFavoritos.marcar(true));
    await cierraFavoritos(); await pickCamera(page, 'DSI');
    n = 0;
    await aLaVista('.ges-varios');
    await toca('#camDeck .ges-varios');
    const lista5 = await page.evaluate(() => flipFavoritos.visibles().map(f => ({ id: f.id, k: f.family + ':' + f.variant })));
    const idx = k => lista5.findIndex(f => f.k === k);
    // DSI (el puesto) ya va; se eligen AUTO 03 y FILM con un toque, y CLON con un toque largo
    await aLaVista('.ges-fav');
    await toca('#camDeck .ges-fav:nth-child(' + (idx('AUTO03:DAY') + 1) + ')');
    await aLaVista('.ges-fav');
    await toca('#camDeck .ges-fav:nth-child(' + (idx('FILM:RETRATO400') + 1) + ')');
    {
      await aLaVista('.ges-fav');
      const b = page.locator('#camDeck .ges-fav').nth(idx('CLON:' + looks[0]));
      await b.scrollIntoViewIfNeeded();
      const r = await b.boundingBox();
      const p = { x: r.x + r.width / 2, y: r.y + r.height / 2, id: 0 };
      await touch('start', [p]); await page.waitForTimeout(620); await touch('end', []); n++;
      await page.waitForTimeout(200);
    }
    // ESCÁNER no se deja elegir
    await aLaVista('.ges-fav');
    await page.locator('#camDeck .ges-fav').nth(idx('ESCANER:' + (await page.evaluate(() => CAM_FAMILIES.ESCANER.variants[0].id)))).click();
    const sel = await page.evaluate(() => ({ e: flipFavoritos.estado(), badge: document.querySelector('#deckShutter .ges-rafaga').textContent, noRafaga: document.querySelectorAll('#camDeck .ges-fav.no-rafaga').length }));
    assert.ok(sel.e.elegidos.length === 4 && sel.badge === '×4' && sel.noRafaga === 1, 'cuatro elegidos (toque y toque largo), ESCÁNER no se deja, y el disparador dice ×4: ' + JSON.stringify(sel));
    await hoja(page, 'gestos-5-varios');
    // la pulsación: cuántas fuentes distintas recibe el motor durante la ráfaga (debe ser UNA)
    await page.evaluate(() => { window.__fuentes = []; const m = _renderCamEngineFrame; window.__motorAntes = m; _renderCamEngineFrame = function (s, w, h, c, mi, o) { if (o && o.path === 'capture' && o.family) window.__fuentes.push({ s, fam: o.family }); return m.apply(this, arguments); }; });
    const t0 = Date.now();
    const fotos = await descarga(page, () => toca('#deckShutter'), 4, 40000);
    const rafagaMs = Date.now() - t0;
    const r5 = await page.evaluate(async urls => {
      const imgs = await Promise.all(urls.map(u => __ges.img(u))), L = imgs.map(i => __ges.luma(i)), pares = [];
      for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) pares.push(+__ges.dif(L[i], L[j]).toFixed(1));
      const fuentes = new Set(window.__fuentes.map(f => f.s)).size, fams = window.__fuentes.map(f => f.fam);
      _renderCamEngineFrame = window.__motorAntes;
      return { pares, fuentes, fams, info: flipFavoritos.estado().ultimaRafaga, medidas: imgs.map(i => i.width + 'x' + i.height) };
    }, fotos.map(f => f.url));
    const sello = new Set(fotos.map(f => f.name.replace(/_\d+-[^.]*\.jpg$/, ''))).size;
    assert.ok(fotos.length === 4 && sello === 1 && r5.fuentes === 1 && r5.pares.every(d => d > 6), 'una pulsación: 4 fotos, mismo instante (un solo cuadro para todas), cada una con su look: ' + JSON.stringify({ nombres: fotos.map(f => f.name), ...r5 }));
    ahora.varios = { primeraVez: n, siguientes: 1 };
    step('VARIOS: una pulsación guarda N fotos del mismo cuadro, cada una con su favorito', { nombres: fotos.map(f => f.name), fuentes: r5.fuentes, difs: r5.pares, ms: rafagaMs, info: r5.info, toques: ahora.varios });
    await aLaVista('.ges-varios');
    await toca('#camDeck .ges-varios');
    await aReposo();
    assert.equal(await page.evaluate(() => document.querySelector('#deckShutter .ges-rafaga').hidden), true, 'sin VARIOS el disparador vuelve a ser de una foto');

    // revelar en frío con otra cámara puesta sale igual que la foto de siempre (el DSi tomaba la paleta del VFD)
    const frio = {};
    for (const [fam, v] of [['DSI', 'STD'], ['VFD', 'STD'], ['CASKIA', 'E-INK'], ['TESELA', 'SILUETA']]) {
      // Instala el detector de prueba antes de activar SILUETA y toma las dos fotos con su misma máscara.
      if (fam === 'TESELA') await page.evaluate(() => {
        const width = 64, height = 112, data = new Float32Array(width * height);
        for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
          const head = Math.hypot((x - 32) / 13, (y - 35) / 24);
          const shoulders = Math.hypot((x - 32) / 24, (y - 88) / 27);
          data[y * width + x] = Math.min(head, shoulders) < 1 ? 1 : 0;
        }
        const mask = { width, height, data };
        flipSilhouette.use(() => mask);
      });
      await page.evaluate(([fam, v]) => { _setCamFamily(fam); camVariant = v; _applyCamState(); }, [fam, v]);
      await page.waitForTimeout(650);
      if (fam === 'TESELA') await page.waitForFunction(() => !!flipSilhouette.latest());
      frio[fam + ':' + v] = await page.evaluate(async ([fam, v]) => {
        const src = document.createElement('canvas'); src.width = vid.videoWidth; src.height = vid.videoHeight; src.getContext('2d').drawImage(vid, 0, 0);
        const dims = _getFlipRecordDimensions(display, { aspectRatio: _getCurrentAspectId(), resolution: 'medium', photo: true }), T = performance.now() + 40;
        const a = document.createElement('canvas'), b = document.createElement('canvas'); a.width = b.width = dims.width; a.height = b.height = dims.height;
        const o = _getCamRecordingOptions(); o.renderFrame({ ctx: a.getContext('2d'), width: a.width, height: a.height, now: T, still: { source: src, srcW: src.width, srcH: src.height } }); o.onStop();
        _setCamFamily(fam === 'DSI' ? 'VFD' : 'DSI');
        await new Promise(r => setTimeout(r, 150));
        _resetCamEngineState('capture');
        flipFavoritos._revela({ family: fam, variant: v, ajustes: null }, { source: src, srcW: src.width, srcH: src.height }, b.getContext('2d'), b.width, b.height, 'medium', T);
        _resetCamEngineState('capture');
        const la = __ges.luma(a), lb = __ges.luma(b);
        return { corr: +__ges.corr(la, lb).toFixed(3), dif: +__ges.dif(la, lb).toFixed(1), elegible: flipFavoritos.elegible({ family: fam, variant: v }) };
      }, [fam, v]);
    }
    for (const [k, m] of Object.entries(frio)) assert.ok(m.dif < 3 && m.corr > 0.97, k + ': revelado en frío, con otra cámara puesta, igual que su foto de siempre: ' + JSON.stringify(frio));
    step('la ráfaga revela cada favorito como si estuviera puesto (misma foto que la de siempre)', frio);
    await page.evaluate(() => _setCamFamily('DSI'));

    // ── 5b · video: deslizar cambia de look sin cortar la toma (v166: en reposo, dos looks más allá dentro de DIGITAL) ──
    if (!WEBKIT) {
      await page.evaluate(() => flipFavoritos.ir(flipFavoritos.visibles()[0].id));
      await aReposo();
      const digital = (await anillo(page, 'digital')).map(l => l.k);
      await page.locator('#deckModeSwitch').click();
      await page.waitForTimeout(300);
      const camAntes = await page.evaluate(() => camFamily + ':' + camVariant);
      const vids = await descarga(page, async () => {
        await page.locator('#deckShutter').click();
        await page.waitForTimeout(1300);
        await desliza(touch, page, -140);
        await page.waitForTimeout(1300);
        await desliza(touch, page, -140);
        await page.waitForTimeout(900);
        await page.locator('#deckShutter').click();
      }, 1, 20000);
      const camDespues = await page.evaluate(() => camFamily + ':' + camVariant);
      fs.renameSync(vids[0].file, vids[0].file + '.mp4');
      const info = probe(vids[0].file + '.mp4'), vs = info.streams.find(s => s.codec_type === 'video');
      const esperada = digital[(digital.indexOf(camAntes) + 2) % digital.length];
      assert.ok(vids.length === 1 && camAntes === 'DSI:STD' && camDespues === esperada && camAntes.split(':')[0] !== camDespues.split(':')[0] && +info.format.duration > 2.8 && +vs.nb_read_frames >= 20, 'una sola toma, entera, aunque se pasó dos veces de look (de cámara, dentro de DIGITAL): ' + JSON.stringify({ camAntes, camDespues, esperada, dur: info.format.duration, cuadros: vs.nb_read_frames }));
      await page.locator('#deckModeSwitch').click();
      step('video: deslizar a otro look mientras se graba no corta la toma', { de: camAntes, a: camDespues, s: +(+info.format.duration).toFixed(2), cuadros: +vs.nb_read_frames });
    }

    // ── 6 · el sonido de las teclas ──
    async function sonidoTeclas(page){
      await page.locator('#shellModule').tap();
      await page.locator('#shellSettings').tap();
      await page.locator('#flipSegFormat').tap();
      await page.locator('[data-feel-pref="sound"]').tap();
      await page.locator('#flipSettingsBackdrop').tap({position:{x:8,y:8}});
    }
    const suena = async () => { await page.evaluate(() => flipFeel.log(true)); await page.locator('#deckFlip').click(); await page.waitForTimeout(80); await page.locator('#gesCuadro').click(); await page.waitForTimeout(500); await page.locator('#deckModeSwitch').click(); await page.waitForTimeout(80); await page.locator('#deckModeSwitch').click(); await page.waitForTimeout(120); return page.evaluate(() => flipFeel.log(true).filter(e => e.phase === 'down')); };
    n = 0;
    await sonidoTeclas(page);
    const off = await page.evaluate(() => ({ pref: flipFeel.prefs().sound, pastilla: (() => { const p = document.querySelector('#flipFeelPills [data-feel-pref="sound"]'); return p ? p.getAttribute('aria-pressed') : 'sin panel'; })(), tecla: document.querySelector('[data-feel-pref="sound"]').getAttribute('aria-pressed') }));
    const mudo = await suena();
    await sonidoTeclas(page);
    const con = await suena();
    assert.ok(off.pref === false && off.tecla === 'false' && off.pastilla !== 'true' && mudo.length > 0 && mudo.every(e => !e.sound), 'apagado: ninguna tecla suena (y la pastilla del panel lo sabe): ' + JSON.stringify({ off, mudo }));
    assert.ok(con.some(e => e.sound), 'encendido: suenan: ' + JSON.stringify(con));
    ahora.sonido = { abrirModos: 1, abrirFormato: 1, cambiar: 1 };
    step('el sonido de las teclas: un toque lo apaga (nada suena), otro lo enciende; el panel sincronizado', { mudo: mudo.length, con: con.filter(e => e.sound).length });

    // ── 7 · cuenta de toques en esta medida ──
    ahora.zoom = { gesto: 1, dosToques: 1 };
    step('toques ahora (teléfono)', ahora);
    const caro = await page.evaluate(() => flipGestos.estado());
    step('lo que cuesta el recorte del zoom por cuadro (aquí)', { ms: caro.recorteMs, cuadros: caro.recortes });
    await context.close();

    // ════ Teléfono, piel OBJETO: lo mismo a la vista ═════════════════════════
    {
      // (lee motores por su global, sin pasar por la interfaz: los pide ya cargados)
      const { context, page, errors } = await openFlip(browser, { todoCargado: true, piel: 'objeto', sceneCamera: SCENE });
      allErrors.push(errors);
      await page.waitForFunction(() => window.flipGestos && !document.getElementById('gesCapa').hidden, null, { timeout: 10000 });
      await page.waitForTimeout(400);
      const touch = await dedos(page, context);
      await pellizco(touch, page, { x: 0.5, y: 0.5 }, 60, 150, 8);
      const z = await page.evaluate(() => flipGestos.estado().z);
      await page.locator('#gesCuadro').click(); await page.waitForTimeout(300);
      await page.locator('#gesTira .ges-estrella').click();
      const ui = await page.evaluate(() => { const vis = s => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(); return r.width > 20 && r.top >= 0 && r.bottom <= innerHeight && getComputedStyle(e).visibility !== 'hidden'; }; if (!document.querySelector('#flipFeelPills')) { _toggleFlipSettings(true); _toggleFlipSettings(false); } /* (Ajustes se arma al abrirse) */ return { cuadro: _getCurrentAspectId(), ficha: vis('#gesCuadro'), tira: vis('#gesTira'), sonidoEnPreferencias: !!document.querySelector('#flipFeelPills [data-feel-pref="sound"]'), favs: flipFavoritos.visibles().length }; });
      await hoja(page, 'gestos-objeto');
      const rielO = await rielesFuera(page, 'teléfono OBJETO');
      await sonidoTeclas(page);
      const offO = await page.evaluate(() => flipFeel.prefs().sound);
      await sonidoTeclas(page);
      assert.ok(Math.abs(z - 2.5) < 0.1 && ui.cuadro === '9:16' && ui.ficha && ui.tira && ui.sonidoEnPreferencias && ui.favs === 1 && offO === false, 'OBJETO: pellizco, cuadro, estrella y sonido a la vista: ' + JSON.stringify({ z, ui, offO }));
      step('piel OBJETO en el teléfono: pellizco, ficha de cuadro, tira y tecla de sonido (en el riel, fuera de la imagen)', { z: +z.toFixed(2), ...ui, riel: rielO });
      await context.close();
    }

    // ════ Computadora: rueda, flechas, F y M, en las dos pieles ══════════════
    for (const piel of ['interfaz', 'objeto']) {
      // (lee motores por su global, sin pasar por la interfaz: los pide ya cargados)
      const { context, page, errors } = await openFlip(browser, { todoCargado: true, piel, desktop: true, sceneCamera: SCENE });
      allErrors.push(errors);
      await page.evaluate(KIT);
      await page.waitForFunction(() => window.flipGestos && !document.getElementById('gesCapa').hidden, null, { timeout: 10000 });
      await page.waitForTimeout(400);
      const r = await rectOf(page, '#display'), u = { x: 0.7, y: 0.3 };
      await page.mouse.move(r.x + r.w * u.x, r.y + r.h * u.y);
      const sA = await page.evaluate(u => __ges.bajo(u), u);
      let zW = 1;
      // (la rueda del motor de Safari no la mueve Playwright: ahí va una rueda de la página, por el mismo camino)
      const rueda = async dy => { if (!WEBKIT) return page.mouse.wheel(0, dy); await page.evaluate(([x, y, dy]) => document.elementFromPoint(x, y).dispatchEvent(new WheelEvent('wheel', { deltaY: dy, deltaMode: 0, clientX: x, clientY: y, bubbles: true, cancelable: true })), [r.x + r.w * u.x, r.y + r.h * u.y, dy]); };
      {
        for (let i = 0; i < 4; i++) { await rueda(-100); await page.waitForTimeout(40); }
        zW = await page.evaluate(() => flipGestos.estado().z);
        const sB = await page.evaluate(u => __ges.bajo(u), u);
        assert.ok(zW > 2 && zW < 2.8 && Math.hypot(sB.x - sA.x, sB.y - sA.y) < 0.004, piel + ' · la rueda acerca hacia el cursor: ' + JSON.stringify({ zW, sA, sB }));
        for (let i = 0; i < 8; i++) { await rueda(100); await page.waitForTimeout(30); }
        assert.equal(await page.evaluate(() => flipGestos.estado().z), 1, piel + ' · y aleja hasta 1×');
      }
      await page.evaluate(() => { flipFavoritos.marcar(true); _setCamFamily('AUTO03'); flipFavoritos.marcar(true); _setCamFamily('VFD'); flipFavoritos.marcar(true); });
      await page.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => {});
      // (v166) en reposo, ← → recorren el cajón de la cámara puesta, como deslizar: VFD · STD → VFD · THRML; ← ← → CASKIA · CUARZO
      await page.keyboard.press('ArrowRight');
      const k1 = await page.evaluate(() => camFamily + ':' + camVariant);
      await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft');
      const k2 = await page.evaluate(() => camFamily + ':' + camVariant);
      // con Favoritos abierto (por «Ver todas» › Favoritos), ← → pasan de favorito, de cualquier cajón: VFD → DSI; ← ← → AUTO 03
      await page.evaluate(() => _setCamFamily('VFD', 'STD'));
      await abreCatalogo(page);
      await page.locator('#navStrip .nav-strip-action', { hasText: 'Favoritos' }).first().click();
      await page.locator('#cameraFavorites').waitFor();
      await page.evaluate(() => document.activeElement && document.activeElement.blur && document.activeElement.blur());
      await page.keyboard.press('ArrowRight');
      const f1 = await page.evaluate(() => camFamily);
      await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft');
      const f2 = await page.evaluate(() => camFamily);
      await aReposoEn(page);
      await page.keyboard.press('f'); await page.waitForTimeout(300);
      const kf = await page.evaluate(() => _getCurrentAspectId());
      await page.keyboard.press('m');
      const km = await page.evaluate(() => flipFeel.prefs().sound);
      await page.keyboard.press('m');
      assert.ok(k1 === 'VFD:THRML' && k2 === 'CASKIA:SEIKO' && f1 === 'DSI' && f2 === 'AUTO03' && kf === '9:16' && km === false, piel + ' · teclas: → ← look del cajón (con Favoritos abierto, favorito), F cuadro, M sonido: ' + JSON.stringify({ k1, k2, f1, f2, kf, km }));
      const rielPc = await rielesFuera(page, 'computadora ' + piel);
      await page.keyboard.press('f'); await page.keyboard.press('f'); await page.keyboard.press('f');
      await hoja(page, 'gestos-pc-' + piel);
      step('computadora · ' + piel + ': rueda hacia el cursor, flechas por el cajón (y entre favoritos con Favoritos abierto), F cuadro, M sonido; riel fuera de la imagen', { rueda: +zW.toFixed(2), k1, k2, f1, f2, kf, km, riel: rielPc });
      await context.close();
    }

    // ════ (v166) Deslizar seguido mientras una cámara carga: el siguiente sale del destino, sin atorarse ════
    // (los motores de CHISPA y BRASA se retienen hasta el final: esos pasos se dan con su cámara aún cargando)
    {
      let suelta;
      const retenidos = new Promise(resolve => { suelta = resolve; });
      const { context, page, errors } = await openFlip(browser, { piel: 'interfaz', sceneCamera: SCENE, context: { serviceWorkers: 'block' },
        setupContext: ctx => ctx.route(/\/(chispa|brasa)\.js(\?|$)/, async route => { await retenidos; await route.continue(); }) });
      allErrors.push(errors);
      await page.waitForFunction(() => window.flipGestos && !document.getElementById('gesCapa').hidden, null, { timeout: 10000 });
      await page.waitForTimeout(400);
      const touch = await dedos(page, context);
      await page.evaluate(() => _setCamFamily('TESELA', 'TEJIDO'));
      await page.waitForFunction(() => !_flipPendingCamera('TESELA'), null, { timeout: 15000 });
      await page.waitForTimeout(250);
      const digital = await anillo(page, 'digital'), i0 = digital.findIndex(l => l.k === 'TESELA:TEJIDO');
      const pasos = [];
      for (let i = 0; i < 4; i++) {
        await desliza(touch, page, -140);
        pasos.push(await page.evaluate(() => ({ k: camFamily + ':' + camVariant, cargando: _flipPendingCamera(camFamily), nombre: document.getElementById('gesNombre').textContent })));
      }
      suelta();
      await page.waitForFunction(() => !_flipPendingCamera('CHISPA') && !_flipPendingCamera('BRASA') && !_flipPendingCamera(camFamily), null, { timeout: 15000 });
      await page.waitForTimeout(300);
      const fin = await page.evaluate(() => camFamily + ':' + camVariant);
      const esperados = digital.slice(i0 + 1, i0 + 5);
      assert.deepEqual(pasos.map(p => [p.k, p.nombre]), esperados.map(l => [l.k, l.nombre]), 'deslizar seguido mientras su motor carga: cada paso sale del destino, sin atorarse ni saltarse uno: ' + JSON.stringify(pasos));
      assert.deepEqual(pasos.slice(0, 3).map(p => p.cargando), [true, true, true], 'esos pasos se dieron con la cámara aún cargando: ' + JSON.stringify(pasos));
      assert.equal(fin, esperados[3].k, 'al llegar los motores, la cámara se queda donde iba');
      step('deslizar seguido mientras una cámara carga: no se atora ni se salta ninguna', { pasos: pasos.map(p => p.k + (p.cargando ? ' (cargando)' : '')), fin });
      await context.close();
    }

    // ════ Zoom del sensor (de mentira, 1–4×): sensor hasta su tope, recorte después ════
    if (!WEBKIT) {
      // (con la cámara de mentira del navegador: la de escena pone sus propias capacidades a cada pista)
      // (lee motores por su global, sin pasar por la interfaz: los pide ya cargados)
      const { context, page, errors } = await openFlip(browser, { todoCargado: true, piel: 'interfaz', boot: false });
      allErrors.push(errors);
      await context.addInitScript(() => {
        const P = MediaStreamTrack.prototype, gc = P.getCapabilities, gs = P.getSettings, ac = P.applyConstraints;
        P.getCapabilities = function () { const c = gc ? gc.call(this) : {}; if (this.kind === 'video') c.zoom = { min: 1, max: 4, step: 0.1 }; return c; };
        P.getSettings = function () { const s = gs ? gs.call(this) : {}; if (this.kind === 'video') s.zoom = this.__z || 1; return s; };
        P.applyConstraints = function (c) { const z = c && c.advanced && c.advanced.find(a => a && 'zoom' in a); if (z) { this.__z = z.zoom; (window.__zoomPedido = window.__zoomPedido || []).push(z.zoom); return new Promise(r => setTimeout(r, 30)); } return ac.call(this, c); };
      });
      await page.reload();
      await page.locator('#btnSplashOriginal').click();
      await page.waitForFunction(() => vid.videoWidth > 0 && window.flipGestos, null, { timeout: 15000 });
      await page.waitForTimeout(500);
      const touch = await dedos(page, context);
      await pellizco(touch, page, { x: 0.5, y: 0.5 }, 40, 240, 14);
      await page.waitForTimeout(400);
      const hw = await page.evaluate(() => ({ e: flipGestos.estado(), pedidos: (window.__zoomPedido || []).length, ultimo: (window.__zoomPedido || []).slice(-1)[0], slider: document.getElementById('camZoomSlider').value }));
      assert.ok(Math.abs(hw.e.z - 6) < 0.15 && hw.e.sensor === 4 && Math.abs(hw.e.digital - 1.5) < 0.05 && hw.ultimo === 4 && hw.pedidos >= 3, 'con zoom del sensor: el sensor hasta 4× (pedido varias veces, sin esperar a soltar) y recorte después: ' + JSON.stringify(hw));
      // la perilla de AJUSTES sigue de mando fino: lo que marca, lo toma el gesto
      await page.evaluate(() => { const s = document.getElementById('camZoomSlider'); s.value = '2.5'; s.dispatchEvent(new Event('input', { bubbles: true })); });
      await page.waitForTimeout(150);
      const perilla = await page.evaluate(() => flipGestos.estado());
      assert.ok(perilla.z === 2.5 && perilla.digital === 1, 'la perilla sigue de mando fino: ' + JSON.stringify(perilla));
      step('zoom del sensor: el sensor hasta su tope (en el gesto) y recorte después; la perilla, de mando fino', { z: hw.e.z, sensor: hw.e.sensor, digital: hw.e.digital, pedidos: hw.pedidos });
      await context.close();
    }

    const errs = allErrors.flat().filter(e => !/ResizeObserver loop/.test(e));
    assert.deepEqual(errs, [], 'sin errores de página');
    console.log('TOQUES ' + JSON.stringify({ antes: ANTES, ahora }));
    console.log('PASS gestos' + (WEBKIT ? ' (WebKit)' : ''));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
