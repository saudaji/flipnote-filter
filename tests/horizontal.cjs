// HORIZONTAL (v173): con el teléfono acostado la toma es la protagonista. Lo que se pidió: «en modo horizontal debe haber
// protagonismo de la toma … botones a la derecha y la toma a la izquierda, o botones izquierda y derecha y toma al
// centro». Antes (v172) iba la pila de pie —cabecera y dos bandas debajo— y la imagen quedaba en un 17 % de la pantalla.
//   1 · el visor en reposo (#display) a 821×395, 880×396, 741×395 y 640×360, en las dos pieles: 16:9 → alto ≥ 84 % de la
//       ventana o ancho ≥ 78 % (lo que tope primero) y, a 821×395, área ≥ 58 %; 4:3, 9:16, 3:4 y 1:1 → alto ≥ 88 %;
//   2 · las reglas de la casa, en cada cuadro: cada tecla ≥ 44 × 44, ≥ 8 px entre mandos y contra el marco de la imagen,
//       nada encima de la imagen, ningún texto cortado ni cajas cruzadas (tests/lib/encimados.js); Modos y el contexto a
//       la izquierda, la captura a la derecha con el disparador centrado en vertical;
//   3 · las bandejas (Cámaras, Variantes, Favoritos, Parámetros, COLOR) se abren en la columna de la izquierda: la imagen
//       entera a la vista, nada encima y con ≥ 60 % de su área de reposo; al cerrar vuelve a su caja, al píxel;
//   4 · grabando video: el tiempo se ve fuera de la imagen (bajo Modos) y detener queda en su sitio;
//   5 · de pie y en computadora no cambia nada: las cajas del visor y de cada tecla, al píxel, en reposo y con Cámaras y
//       Parámetros abiertos, contra las grabadas (v180) (tests/lib/horizontal-de-pie.json).
//   FLIP_URL=http://127.0.0.1:8760 node tests/horizontal.cjs [--capturas carpeta]
//   FLIP_URL=<servidor de la v172> node tests/horizontal.cjs --graba   (vuelve a tomar las cajas de pie de referencia)
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launch, openFlip, cierraPrimera, abreFavoritos, ENGINE } = require('./lib/harness.cjs');

const GRABA = process.argv.includes('--graba');
const at = process.argv.indexOf('--capturas');
const capturas = at >= 0 ? path.resolve(process.argv[at + 1]) : '';
if (capturas) fs.mkdirSync(capturas, { recursive: true });
const REF = path.join(__dirname, 'lib', 'horizontal-de-pie.json');
const DET = path.join(__dirname, 'lib', 'encimados.js');
const SCENE = { scene: 'roomLit', w: 1280, h: 720, fps: 30 };
const PIELES = ['interfaz', 'objeto'];
const ACOSTADO = [[821, 395], [880, 396], [741, 395], [640, 360]];
const DE_PIE = [[395, 741], [395, 821], [1280, 800]];
const CUADROS = ['16:9', '4:3', '9:16', '3:4', '1:1'];
// (los avisos de un instante no cuentan: salen y se van solos)
const IGNORAR = ['#osdHint', '.ges-zoom', '.ges-nombre', '.flip-toast-container', '.flip-toast', '.rollo-matriz'];
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const pct = (a, b) => Math.round(1000 * a / b) / 10;

async function abre(browser, [w, h], piel, todoCargado = false) {
  const desktop = w >= 1024;
  const context = { viewport: { width: w, height: h }, deviceScaleFactor: desktop ? 1 : 2, ...(desktop ? { isMobile: false, hasTouch: false } : { isMobile: true, hasTouch: true }) };
  const r = await openFlip(browser, { piel, desktop, sceneCamera: SCENE, context, todoCargado });
  await cierraPrimera(r.page);
  await r.page.addScriptTag({ path: DET });
  await r.page.waitForFunction(() => window.flipGestos && window.flipColores && window.flipFavoritos && window.flipShell, null, { timeout: 10000 });
  await r.page.evaluate(() => { _setCamFamily('DSI'); camVariant = 'STD'; _applyCamState(); });
  await quieto(r.page);
  return r;
}
// Dos cuadros sin que se mueva nada de la cámara (la bandeja se mide en el cuadro siguiente a abrirse).
async function quieto(page) {
  await page.waitForFunction(() => {
    const cajas = [...document.querySelectorAll('#display, #osd, #cameraContext, #shellTop, .deck-main, #siMarcoVisor')]
      .map(n => { const r = n.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(v => Math.round(v * 10)).join(','); }).join('|');
    const w = window.__quieto ||= { cajas: '', n: 0 };
    if (w.cajas !== cajas) { w.cajas = cajas; w.n = 0; }
    return ++w.n >= 4;
  }, null, { timeout: 5000, polling: 'raf' });
  await page.evaluate(() => { window.__quieto = null; });
}
const aspecto = async (page, a) => {
  await page.evaluate(a => { const [w, h] = a.split(':').map(Number); applyCamAspect(w, h); }, a);
  await quieto(page);
};

// Lo de la cámara acostada, medido en la página: la imagen, su marco, las teclas a la vista y las columnas.
function mide() {
  const R = el => { const b = el.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
  const visible = el => {
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity < .08) return false;
    }
    return el.getClientRects().length > 0;
  };
  // (lo que recortan las tiras que se deslizan: de una tecla cuenta solo lo que asoma)
  const recorte = el => {
    let c = { l: 0, t: 0, r: innerWidth, b: innerHeight }, desliza = false;
    for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (s.display === 'contents' || (s.overflowX === 'visible' && s.overflowY === 'visible')) continue;
      const b = R(n);
      c = { l: Math.max(c.l, b.l), t: Math.max(c.t, b.t), r: Math.min(c.r, b.r), b: Math.min(c.b, b.b) };
      if (n.scrollHeight > n.clientHeight + 1 || n.scrollWidth > n.clientWidth + 1) desliza = true;
    }
    return { c, desliza };
  };
  const img = R(document.getElementById('display'));
  const marco = parseFloat(getComputedStyle(document.body).getPropertyValue('--cam-marco')) || 0;
  const frame = { l: img.l - marco, t: img.t - marco, r: img.r + marco, b: img.b + marco };
  const zona = '#shellTop, #camDeck';
  const CTL = 'button, [role="button"], label, input:not([type="hidden"]), .cs-wheel';
  const teclas = [];
  for (const el of document.querySelectorAll(CTL)) {
    if (!el.closest(zona) || !visible(el) || el.parentElement.closest('button, label, .cs-wheel')) continue;
    if (el.matches('input') && el.closest('label')) continue;
    const b = R(el), { c, desliza } = recorte(el);
    const v = { l: Math.max(b.l, c.l), t: Math.max(b.t, c.t), r: Math.min(b.r, c.r), b: Math.min(b.b, c.b) };
    if (v.r - v.l < 2 || v.b - v.t < 2) continue;                       // (fuera de su tira: no se ve)
    const entera = v.l <= b.l + .5 && v.r >= b.r - .5 && v.t <= b.t + .5 && v.b >= b.b - .5;
    const nombre = el.id ? '#' + el.id : (el.getAttribute('aria-label') || el.textContent || el.className || el.tagName).toString().trim().replace(/\s+/g, ' ').slice(0, 28);
    teclas.push({ nombre, caja: b, vista: v, entera, desliza });
  }
  const ctx = document.getElementById('cameraContext'), top = document.getElementById('shellTop'), main = document.querySelector('#camDeck .deck-main');
  const shutter = document.getElementById('deckShutter');
  return {
    vw: innerWidth, vh: innerHeight, img, frame, teclas, vista: ctx?.dataset.vista, cristal: R(document.getElementById('osd')),
    contexto: ctx && R(ctx), modos: R(top), captura: main && R(main), disparador: R(shutter),
    bandeja: window.flipShell?.bandejaMedida, grabando: document.body.classList.contains('is-recording'),
  };
}

// Las reglas de la casa sobre lo medido (acostado).
function reglas(m, donde, { encimados }) {
  const fallas = [];
  const { img, frame } = m;
  for (const t of m.teclas) {
    // (una tecla a medio asomar en una tira que se desliza se mide entera: su caja, no lo que asoma)
    if (t.caja.w < 44 - .01 || t.caja.h < 44 - .01) fallas.push('mide menos de 44: ' + t.nombre + ' ' + JSON.stringify([t.caja.w, t.caja.h]));
    const v = t.vista;
    const dx = Math.max(frame.l - v.r, v.l - frame.r), dy = Math.max(frame.t - v.b, v.t - frame.b);
    const d = dx <= 0 && dy <= 0 ? Math.max(dx, dy) : Math.hypot(Math.max(0, dx), Math.max(0, dy));
    if (d < 8 - .5) fallas.push('a menos de 8 px del marco: ' + t.nombre + ' (' + d.toFixed(1) + ')');
  }
  for (let i = 0; i < m.teclas.length; i++) for (let j = i + 1; j < m.teclas.length; j++) {
    const a = m.teclas[i].vista, b = m.teclas[j].vista;
    const dx = Math.max(b.l - a.r, a.l - b.r), dy = Math.max(b.t - a.b, a.t - b.b);
    const sep = Math.max(dx, dy);
    if (sep < 8 - .5) fallas.push('mandos a menos de 8 px: ' + m.teclas[i].nombre + ' · ' + m.teclas[j].nombre + ' (' + sep.toFixed(1) + ')');
  }
  if (encimados.sobreImagen.length) fallas.push('sobre la imagen: ' + JSON.stringify(encimados.sobreImagen.slice(0, 4)));
  if (encimados.cruces.length) fallas.push('cruces: ' + JSON.stringify(encimados.cruces.slice(0, 4)));
  if (encimados.cortes.length) fallas.push('cortes: ' + JSON.stringify(encimados.cortes.slice(0, 4)));
  // Columnas: el contexto y Modos a la izquierda del marco, la captura a su derecha; el disparador, centrado en vertical.
  if (!(m.modos.r <= frame.l - 8 + .5)) fallas.push('Modos no está a la izquierda: ' + JSON.stringify(m.modos));
  if (m.contexto && !(m.contexto.r <= frame.l - 8 + .5)) fallas.push('el contexto no está a la izquierda: ' + JSON.stringify(m.contexto));
  if (!(m.captura.l >= frame.r + 8 - .5)) fallas.push('la captura no está a la derecha: ' + JSON.stringify(m.captura));
  const cy = (m.disparador.t + m.disparador.b) / 2;
  if (Math.abs(cy - m.vh / 2) > 1) fallas.push('el disparador no va centrado en vertical: ' + cy.toFixed(1) + ' de ' + m.vh);
  if (m.disparador.l < frame.r) fallas.push('el disparador no va a la derecha');
  assert.deepEqual(fallas, [], donde);
}

// (v181: acostado, Cámaras abre con todas a la vista encima de la imagen; ahí solo cuenta que nada se pise entre sí)
async function revisa(page, donde, permitidos = []) {
  const m = await page.evaluate(mide);
  if (await page.locator('#cameraContext[data-rejilla-canto]').count()) {
    const { cruces, cortes } = await page.evaluate(o => __encimados(o), { ignorar: IGNORAR, permitidos: [...permitidos, '#cameraContext'] });
    assert.deepEqual({ cruces, cortes }, { cruces: [], cortes: [] }, donde);
    return m;
  }
  const encimados = await page.evaluate(o => __encimados(o), { ignorar: IGNORAR, permitidos });
  reglas(m, donde, { encimados });
  return m;
}
const caja = m => [m.img.l, m.img.t, m.img.w, m.img.h].map(v => Math.round(v * 10) / 10);
const area = m => m.img.w * m.img.h;

// Cifras del punto 1 (reposo).
function cifras(m, a, [w, h], donde) {
  const alto = pct(m.img.h, h), ancho = pct(m.img.w, w), superficie = pct(area(m), w * h);
  if (a === '16:9') {
    // (lo que tope primero: si la imagen llena el alto del cristal, el alto; si llena su ancho, el ancho)
    const topaAlto = Math.abs(m.img.h - m.cristal.h) < 1;
    if (topaAlto) assert.ok(alto >= 84, donde + ': 16:9 topa en alto y no llega al 84 %: ' + alto);
    else assert.ok(ancho >= 78, donde + ': 16:9 topa en ancho y no llega al 78 %: ' + ancho);
    if (w === 821 && h === 395) assert.ok(superficie >= 58, donde + ': 16:9 · área ' + superficie + ' % (≥ 58)');
  } else assert.ok(alto >= 88, donde + ': ' + a + ' · alto ' + alto + ' % (≥ 88)');
  return { alto, ancho, area: superficie };
}

// Las cajas que no deben moverse de pie y en computadora: el visor y cada tecla a la vista de la cámara.
function cajasDePie() {
  const visible = el => {
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (s.display === 'none' || s.visibility === 'hidden') return false;
    }
    return el.getClientRects().length > 0;
  };
  const r = el => { const b = el.getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map(v => Math.round(v * 10) / 10); };
  const out = {};
  for (const sel of ['#display', '#osd', '#shellTop', '#camDeck', '#cameraContext', '#lcd', '#siMarcoVisor']) {
    const el = document.querySelector(sel);
    if (el && visible(el)) out[sel] = r(el);
  }
  const vistos = new Map();
  for (const el of document.querySelectorAll('#shellTop :is(button, label, [role="button"]), #camDeck :is(button, label, [role="button"], .cs-wheel)')) {
    if (!visible(el)) continue;
    const base = el.id ? '#' + el.id : (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 32) || el.className;
    const n = (vistos.get(base) || 0) + 1;
    vistos.set(base, n);
    out[base + (n > 1 ? ' ·' + n : '')] = r(el);
  }
  return out;
}

async function dePie(browser) {
  const cajas = {};
  for (const vp of DE_PIE) for (const piel of PIELES) {
    const k = vp.join('x') + ' ' + piel;
    const { context, page, errors } = await abre(browser, vp, piel);
    try {
      cajas[k] = { reposo: await page.evaluate(cajasDePie) };
      await page.locator('#navCameraToggle').click();
      await quieto(page);
      cajas[k].camaras = await page.evaluate(cajasDePie);
      await page.locator('#navCameraToggle').click();
      await quieto(page);
      await page.locator('#deckAdjust').click();
      await quieto(page);
      cajas[k].parametros = await page.evaluate(cajasDePie);
      await page.evaluate(() => _toggleCamEdit(false));
      await quieto(page);
      cajas[k].cerrada = await page.evaluate(cajasDePie);
      assert.deepEqual(errors.filter(e => !/ResizeObserver loop/.test(e)), [], k + ': sin errores de página');
    } finally { await context.close(); }
  }
  return cajas;
}

const sinNuevas = cajas => { delete cajas['#camZoomKey']; delete cajas['#camLuzKey']; return cajas; };

(async () => {
  const browser = await launch();
  const tabla = [];
  try {
    if (GRABA) {
      // (un renglón por pantalla y estado: el diff de una regrabación se lee)
      const cajas = await dePie(browser);
      for (const estados of Object.values(cajas)) for (const c of Object.values(estados)) sinNuevas(c);
      const lineas = Object.entries(cajas).map(([k, estados]) => ' ' + JSON.stringify(k) + ': {\n' +
        Object.entries(estados).map(([e, c]) => '  ' + JSON.stringify(e) + ': ' + JSON.stringify(c)).join(',\n') + '\n }');
      fs.writeFileSync(REF, '{\n' + lineas.join(',\n') + '\n}\n');
      console.log('Cajas de pie grabadas en ' + path.relative(process.cwd(), REF));
      return;
    }
    // ── 5 · de pie y en computadora, al píxel contra lo grabado (v180) ──
    const ref = JSON.parse(fs.readFileSync(REF, 'utf8'));
    const ahora = await dePie(browser);
    // (v175: el zoom y el rayito son teclas nuevas en la barra; todo lo demás, donde estaba)
    for (const estados of Object.values(ahora)) for (const cajas of Object.values(estados)) sinNuevas(cajas);
    for (const [k, estados] of Object.entries(ref)) for (const [estado, cajas] of Object.entries(estados)) {
      assert.deepEqual(ahora[k]?.[estado], cajas, k + ' · ' + estado + ': de pie y en computadora las cajas no cambian');
    }
    step('De pie y en computadora nada cambia (visor y teclas, al píxel, contra lo grabado (v180))', { pantallas: Object.keys(ref) });

    // ── girar el teléfono y volver: acostado cumple, y de pie todo vuelve a su caja (con favoritos en la fila) ──
    for (const piel of PIELES) {
      const { context, page, errors } = await abre(browser, [395, 741], piel);
      try {
        await page.setViewportSize({ width: 821, height: 395 });
        await quieto(page);
        const m = await revisa(page, piel + ' · girado a 821×395');
        assert.ok(pct(m.img.h, 395) >= 88, piel + ' · girado: 4:3 a todo el alto: ' + pct(m.img.h, 395));
        await page.locator('#navCameraToggle').click();
        await quieto(page);
        await revisa(page, piel + ' · girado, con Cámaras abierta');
        await page.setViewportSize({ width: 395, height: 741 });
        await quieto(page);
        await page.locator('#navCameraToggle').click();
        await quieto(page);
        assert.deepEqual(sinNuevas(await page.evaluate(cajasDePie)), ref['395x741 ' + piel].reposo, piel + ' · de vuelta de pie, las cajas de siempre');
        assert.deepEqual(errors.filter(e => !/ResizeObserver loop/.test(e)), [], piel + ' · girar: sin errores de página');
      } finally { await context.close(); }
    }
    step('Girar y volver: acostado cumple y de pie todo vuelve a su caja');

    // ── 1 a 4 · acostado ──
    for (const vp of ACOSTADO) for (const piel of PIELES) {
      const k = vp.join('×') + ' ' + piel;
      const { context, page, errors } = await abre(browser, vp, piel, true);
      try {
        const reposo = {};
        for (const a of CUADROS) {
          await aspecto(page, a);
          const m = await revisa(page, k + ' · ' + a + ' · reposo');
          reposo[a] = m;
          const c = cifras(m, a, vp, k);
          tabla.push({ pantalla: vp.join('×'), piel, cuadro: a, estado: 'reposo', display: caja(m).slice(2), ...c });
          if (capturas && (a === '16:9' || a === '4:3')) await page.screenshot({ path: path.join(capturas, ['h', vp.join('x'), piel, a.replace(':', 'x'), 'reposo'].join('-') + '.png'), scale: 'css' });
        }
        step(k + ': reposo, cifras y reglas en los cinco cuadros', Object.fromEntries(CUADROS.map(a => [a, caja(reposo[a]).slice(2)])));

        // ── las cámaras con teclas propias en la columna (y su bandeja de Parámetros), en la más ancha y la más angosta ──
        if (vp[0] === 821 || vp[0] === 640) {
          await aspecto(page, '16:9');
          await page.addScriptTag({ path: path.join(__dirname, 'lib', 'clon-refs.js') });
          const clon = await page.evaluate(() => { for (const k of ['pixel', 'poster']) flipClon.keep(flipClon.learn(clonRefs[k]())); return flipClon.looks()[0]?.id; });
          for (const [f, v] of [['CLON', clon], ['VFD', 'REAC'], ['CONSOLA', 'PIXEL'], ['CONSOLA', 'DORMITORIO'], ['ESCANER', 'CONTINUA'], ['TESELA', 'TEJIDO'], ['PRENSA', 'ENGR'], ['FILM', 'BNNOCHE3200']]) {
            await page.evaluate(([f, v]) => { if (f === 'CLON') { _setCamFamily('CLON'); flipClon.use(v); } else { _setCamFamily(f); camVariant = v; _applyCamState(); } }, [f, v]);
            await page.waitForFunction(() => typeof _flipPendingCamera !== 'function' || !_flipPendingCamera(camFamily), null, { timeout: 8000 });
            await quieto(page);
            await revisa(page, k + ' · ' + f + ':' + v + ' · reposo');
            await page.locator('#deckAdjust').click();
            await quieto(page);
            await revisa(page, k + ' · ' + f + ':' + v + ' · parámetros');
            await page.locator('#btnCamEditClose').click();
            await quieto(page);
          }
          await page.evaluate(() => { _setCamFamily('DSI'); camVariant = 'STD'; _applyCamState(); });
          await quieto(page);
          step(k + ': las cámaras con teclas propias, en reposo y con Parámetros abierta');
        }

        // ── 3 · bandejas, en 16:9 (el cuadro que más pierde) y en 4:3 ──
        await page.evaluate(() => {
          flipFavoritos.marcar(true); _setCamFamily('AUTO03'); flipFavoritos.marcar(true);
          _setCamFamily('FILM'); camVariant = 'RETRATO400'; _applyCamState(); flipFavoritos.marcar(true);
          _setCamFamily('DSI'); camVariant = 'STD'; _applyCamState();
        });
        await quieto(page);
        for (const a of ['16:9', '4:3']) {
          await aspecto(page, a);
          const base = await page.evaluate(mide);
          const bandejas = [
            ['camaras', () => page.locator('#navCameraToggle').click(), () => page.locator('#navCameraToggle').click()],
            // (v181: DSi, con dos versiones, pasa de una a otra sin hoja; la hoja es de las que tienen más)
            ['variantes', async () => { await page.evaluate(() => _setCamFamily('VFD', 'STD')); await quieto(page); await page.locator('#navRail [data-nav-open="variants"]').click(); },
              async () => { await page.keyboard.press('Escape'); await page.evaluate(() => _setCamFamily('DSI', 'STD')); await quieto(page); }],
            ['favoritos', () => abreFavoritos(page), () => page.locator('#navCameraToggle').click()],
            ['parametros', () => page.locator('#deckAdjust').click(), () => page.locator('#btnCamEditClose').click()],
            ['color', () => page.locator('#cameraColorOpen').click(), () => page.locator('#navCameraToggle').click()],
          ];
          for (const [nombre, abrir, cerrar] of bandejas) {
            await abrir();
            await quieto(page);
            const m = await revisa(page, k + ' · ' + a + ' · ' + nombre);
            assert.notEqual(m.vista, 'reposo', k + ' · ' + nombre + ': la bandeja se abrió');
            const conserva = pct(area(m), area(base));
            assert.ok(conserva >= 60, k + ' · ' + a + ' · ' + nombre + ': la imagen conserva ' + conserva + ' % de su área (≥ 60)');
            assert.ok(m.contexto.l >= 0 && m.contexto.r <= m.frame.l - 8 + .5, k + ' · ' + nombre + ': la bandeja va en la columna de la izquierda, fuera de la imagen');
            assert.equal(m.bandeja?.tapa, 0, k + ' · ' + nombre + ': la bandeja no tapa la imagen');
            tabla.push({ pantalla: vp.join('×'), piel, cuadro: a, estado: nombre, display: caja(m).slice(2), conserva });
            if (capturas && a === '16:9' && vp[0] === 821) await page.screenshot({ path: path.join(capturas, ['h', vp.join('x'), piel, '16x9', nombre].join('-') + '.png'), scale: 'css' });
            await cerrar();
            await quieto(page);
            const vuelta = await page.evaluate(mide);
            assert.equal(vuelta.vista, 'reposo', k + ' · ' + nombre + ': se cierra');
            assert.deepEqual(caja(vuelta), caja(base), k + ' · ' + a + ' · ' + nombre + ': al cerrar la imagen vuelve a su caja');
          }
        }
        step(k + ': las cinco bandejas en la columna de la izquierda, la imagen entera y ≥ 60 % de su área');

        // ── 4 · grabando ──
        await aspecto(page, '16:9');
        await page.locator('#deckModeSwitch').click();
        await page.waitForFunction(() => document.body.classList.contains('cam-video'));
        await page.locator('#deckShutter').click();
        await page.waitForFunction(() => document.body.classList.contains('is-recording'), null, { timeout: 5000 });
        await page.waitForFunction(() => /^\d\d:\d\d$/.test(document.getElementById('deckRecTime').textContent) && document.getElementById('deckRecTime').textContent !== '00:00', null, { timeout: 5000 });
        await quieto(page);
        const g = await revisa(page, k + ' · grabando');
        const rec = await page.evaluate(() => {
          const r = document.getElementById('deckRec').getBoundingClientRect(), s = getComputedStyle(document.getElementById('deckRec'));
          const osd = getComputedStyle(document.getElementById('osdRec'));
          return { caja: [r.left, r.top, r.right, r.bottom], ve: s.display !== 'none' && r.width > 20, texto: document.getElementById('deckRecTime').textContent, osdRec: osd.display };
        });
        assert.ok(rec.ve && /^\d\d:\d\d$/.test(rec.texto), k + ': grabando, el tiempo se ve: ' + JSON.stringify(rec));
        assert.ok(rec.caja[2] <= g.frame.l - 8 + .5, k + ': grabando, el tiempo va fuera de la imagen: ' + JSON.stringify(rec));
        assert.equal(rec.osdRec, 'none', k + ': grabando, nada sobre la imagen');
        assert.deepEqual(caja(g), caja(reposo['16:9']), k + ': grabando, la imagen no cambia de caja');
        if (capturas && vp[0] === 821) await page.screenshot({ path: path.join(capturas, ['h', vp.join('x'), piel, '16x9', 'grabando'].join('-') + '.png'), scale: 'css' });
        await page.locator('#deckShutter').click();
        await page.waitForFunction(() => !document.body.classList.contains('is-recording'), null, { timeout: 8000 });
        step(k + ': grabando, el tiempo bajo Modos y detener en su sitio', { tiempo: rec.texto });
        assert.deepEqual(errors.filter(e => !/ResizeObserver loop/.test(e)), [], k + ': sin errores de página');
      } finally { await context.close(); }
    }
    console.log('TABLA ' + JSON.stringify(tabla));
    console.log('PASS horizontal' + (ENGINE === 'webkit' ? ' (WebKit)' : ''));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
