// FAVORITOS A LA MANO EN CUSTOM (v167). La queja de un usuario real a la v166: «en custom ya no tengo a la mano mis
// favoritos… solo puedo scrollear entre 4 y la textura escaneada». En CUSTOM los looks de CLON a la mano eran cuatro
// (el puesto, los favoritos, los últimos): con más de cuatro looks con estrella, el deslizamiento del visor y la tira
// de Cámaras dejaban fuera a los demás. Ahora la estrella es «a la mano»: todo look de CLON con estrella va en el
// recorrido y en la tira, sin salir de CUSTOM (deslizar dentro de un cajón no salta a otro: v166).
//   1 · con 6 looks de CLON con estrella (y favoritos de FILM y DIGITAL), deslizar el visor en reposo pasa por los 6
//       y por ESCÁNER, en orden, sin repetir, con vuelta, sin salir de CUSTOM y con la banda en reposo;
//   2 · la tira de Cámaras enseña los mismos, cada ficha se toca (44 px o más) y pone su look;
//   3 · la vista de Favoritos sigue llevando todos los favoritos, de cualquier cajón;
//   4 · quitarle la estrella a uno (que no está puesto ni es de los últimos) lo saca del recorrido: manda la estrella;
//   5 · en las cuatro combinaciones de piel × tema, sin errores.
//   FLIP_URL=http://127.0.0.1:8760 node tests/favoritos-custom.cjs
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { launch, openFlip, pickCamera, abreFavoritos, abreCamaras, aReposo, aLaVista, ENGINE } = require('./lib/harness.cjs');

const REFS = path.join(__dirname, 'lib', 'clon-refs.js');
const SCENE = { scene: 'roomLit', w: 1280, h: 720, fps: 30 };
const NOMBRES = ['pixel', 'poster', 'dots', 'lines', 'duotone', 'banded'];
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));

// Un dedo de verdad sobre el visor (toques del navegador); en WebKit, que no expone el protocolo táctil, las flechas
// del teclado, que pasan por el mismo camino (flipShell.pasoLook).
async function deslizador(page, context) {
  if (ENGINE === 'webkit') return async dir => { await page.keyboard.press(dir > 0 ? 'ArrowRight' : 'ArrowLeft'); await page.waitForTimeout(260); };
  const cdp = await context.newCDPSession(page);
  const toque = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(p => ({ x: p.x, y: p.y, id: 0, radiusX: 4, radiusY: 4, force: 1 })) });
  return async dir => {
    const r = await page.locator('#display').boundingBox(), dx = dir > 0 ? -140 : 140;
    const y = r.y + r.height * 0.55, x0 = r.x + r.width * (dx < 0 ? 0.78 : 0.22);
    await toque('touchStart', [{ x: x0, y }]);
    for (let i = 1; i <= 6; i++) await toque('touchMove', [{ x: x0 + dx * i / 6, y: y + i }]);
    await toque('touchEnd', []);
    await page.waitForTimeout(260);
  };
}
const puesta = page => page.evaluate(() => ({ k: camFamily + ':' + camVariant, grupo: CAM_FAMILIES[camFamily].grupo || 'digital',
  reposo: !document.getElementById('cameraHome').hidden && document.getElementById('cameraFavorites').hidden }));

async function caso(browser, piel, tema) {
  const donde = piel + ' · ' + tema;
  const { context, page, errors } = await openFlip(browser, { todoCargado: true, piel, sceneCamera: SCENE });
  try {
    await page.addScriptTag({ path: REFS });
    await page.waitForFunction(() => window.flipGestos && window.flipFavoritos && window.flipShell?.pasoLook, null, { timeout: 15000 });
    if (tema !== 'principal') await page.evaluate(t => flipRollo.setTheme(t), tema);
    await page.waitForTimeout(400);
    const desliza = await deslizador(page, context);

    // favoritos de los otros cajones: DSi (digital) y una película
    await page.evaluate(() => flipFavoritos.marcar(true));
    await pickCamera(page, 'FILM', 'RETRATO400');
    await page.evaluate(() => flipFavoritos.marcar(true));
    // seis looks de CLON, cada uno con su estrella (la de la cámara puesta, como la tecla ★ del riel)
    await pickCamera(page, 'CLON');
    const looks = await page.evaluate(nombres => nombres.map(n => { const l = flipClon.keep(flipClon.learn(clonRefs[n]())); flipClon.rename(l.id, n.toUpperCase()); return l.id; }), NOMBRES);
    for (const id of looks) { await page.evaluate(id => { flipClon.use(id); flipFavoritos.marcar(true); }, id); await page.waitForTimeout(120); }
    await page.evaluate(id => flipClon.use(id), looks[0]);
    await aReposo(page);
    await page.waitForTimeout(300);
    const estado = await page.evaluate(() => ({ favoritos: flipFavoritos.visibles().map(f => f.family + ':' + f.variant), estrellas: flipClon.looks().filter(l => l.fav).length }));
    assert.equal(estado.estrellas, 6, donde + ': seis looks de CLON con estrella');
    assert.equal(estado.favoritos.length, 8, donde + ': ocho favoritos (seis de CLON, DSi y una película): ' + JSON.stringify(estado.favoritos));

    // ── 1 · deslizar en reposo: todos los looks con estrella, y ESCÁNER, sin salir de CUSTOM ──
    const esperado = [...looks.map(id => 'CLON:' + id), 'ESCANER:PLANA', 'ESCANER:CONTINUA'], n = esperado.length;
    await page.evaluate(() => pauseFrames(true));
    const ida = [];
    for (let i = 0; i < n + 1; i++) { await desliza(1); ida.push(await puesta(page)); }
    const atras = [];
    for (let i = 0; i < 2; i++) { await desliza(-1); atras.push(await puesta(page)); }
    await page.evaluate(() => pauseFrames(false));
    assert.deepEqual([...ida, ...atras].filter(s => s.grupo !== 'custom' || !s.reposo), [], donde + ': deslizar nunca sale de CUSTOM y la banda sigue en reposo');
    assert.deepEqual(ida.map(s => s.k), Array.from({ length: n + 1 }, (_, i) => esperado[(i + 1) % n]), donde + ': ' + (n + 1) + ' deslizamientos pasan por los ' + n + ' looks en orden y vuelven al inicio');
    for (const id of looks) assert.ok(ida.some(s => s.k === 'CLON:' + id), donde + ': el deslizamiento alcanza el look con estrella ' + id);
    assert.deepEqual(atras.map(s => s.k), [esperado[0], esperado[n - 1]], donde + ': hacia atrás, el anterior y el de antes');
    step(donde + ' · deslizar en CUSTOM pasa por los 6 looks de CLON con estrella y ESCÁNER, con vuelta y sin salir del cajón', { looks: n });

    // ── 2 · la tira de Cámaras enseña los mismos; cada ficha se toca y pone su look ──
    await page.evaluate(id => flipClon.use(id), looks[0]);
    await abreCamaras(page);
    await page.waitForTimeout(250);
    const tira = await page.evaluate(() => [...document.querySelectorAll('#navStrip [data-strip-family][data-strip-variant]')]
      .filter(t => (CAM_FAMILIES[t.dataset.stripFamily].grupo || 'digital') === 'custom' && t.dataset.stripVariant !== 'NUEVO')
      .map(t => { const r = t.getBoundingClientRect(); return { k: t.dataset.stripFamily + ':' + t.dataset.stripVariant, w: Math.round(r.width), h: Math.round(r.height) }; }));
    // (v181: ESCÁNER es una ficha, como toda cámara; sus dos versiones están a un toque en su fila)
    assert.ok(await page.locator('#navStrip [data-strip-family="ESCANER"]:not([data-nav-previous])').count() === 1, donde + ': ESCÁNER está en la tira');
    assert.deepEqual(tira.map(t => t.k).sort(), esperado.filter(k => !k.startsWith('ESCANER')).sort(), donde + ': la tira de Cámaras enseña los mismos looks que recorre el deslizamiento');
    assert.deepEqual(tira.filter(t => t.w < 44 || t.h < 44), [], donde + ': cada ficha mide 44 px o más');
    const ultima = looks[looks.length - 1];
    await (await aLaVista(page, '#navStrip [data-strip-family="CLON"][data-strip-variant="' + ultima + '"]')).click();
    await page.waitForFunction(v => camFamily === 'CLON' && camVariant === v, ultima);
    step(donde + ' · la tira de Cámaras lleva los 6 looks con estrella; el sexto se toca y queda puesto', { fichas: tira.length, ficha: [tira[0].w, tira[0].h] });

    // ── 3 · la vista de Favoritos sigue llevando todos, de cualquier cajón ──
    await abreFavoritos(page);
    const vista = await page.evaluate(() => [...document.querySelectorAll('#cameraFavorites .ges-fav')].length);
    assert.equal(vista, 8, donde + ': la vista de Favoritos lleva los ocho');
    await aReposo(page);
    step(donde + ' · la vista de Favoritos lleva los 8 favoritos de los tres cajones');

    // ── 4 · manda la estrella: sin ella, un look que no está puesto ni es de los últimos sale del recorrido ──
    const fuera = looks[1];
    await page.evaluate(id => flipClon.use(id), looks[0]);
    await page.evaluate(id => flipClon.fav(id, false), fuera);
    await page.waitForTimeout(200);
    const mano = await page.evaluate(() => CAM_FAMILIES.CLON.variants.filter(v => !v.oculta).map(v => v.id));
    assert.deepEqual(mano.slice().sort(), looks.filter(id => id !== fuera).sort(), donde + ': a la mano quedan los cinco con estrella');
    await page.evaluate(() => pauseFrames(true));
    const sin = [];
    for (let i = 0; i < n; i++) { await desliza(1); sin.push((await puesta(page)).k); }
    await page.evaluate(() => pauseFrames(false));
    assert.ok(!sin.includes('CLON:' + fuera) && new Set(sin).size === n - 1, donde + ': el look sin estrella ya no sale al deslizar: ' + JSON.stringify(sin));
    step(donde + ' · quitar la estrella saca el look del recorrido', { looks: n - 1 });

    assert.deepEqual(errors, [], donde + ': sin errores');
  } finally { await context.close(); }
}

(async () => {
  const browser = await launch();
  try {
    for (const piel of ['interfaz', 'objeto']) for (const tema of ['principal', 'oscuro']) await caso(browser, piel, tema);
    console.log('PASS · favoritos-custom · ' + ENGINE + ' · 4 combinaciones de piel × tema');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
