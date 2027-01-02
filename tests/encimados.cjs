// ENCIMADOS de la pantalla de CÁMARA (v137): lo que se pidió («nada debe estorbar sobre la imagen», «que no se
// esté encimando información entre botones y pills que afecte legibilidad o acceso a función»).
//   1 · los dos rieles del marco (gestos.js, colores.js): ninguna caja de sus teclas cruza la imagen, cada tecla
//       mide al menos 44 × 44. COLOR se abre en la banda inferior solo en cámaras con muestras. En las dos
//       pieles, en 395 × 821 (el teléfono de verdad) y 395 × 741 (la batería), de pie y apaisado, y en 1280 × 800;
//       en los cuatro cuadros (de pie, 821) o en 4:3 y 9:16;
//   2 · el detector (tests/lib/encimados.js) recorre todas las cámaras —una variante de cada una— y las variantes
//       con fila de teclas propia (CLON, REACCIÓN, PÍXEL FINO, PASEO, ESCÁNER, TEJIDO, el sello, la película de
//       nombre largo): ninguna tecla ni texto visible se cruza con otro ni queda cortado, y nada (fuera de los
//       avisos de un instante) está sobre la imagen;
//   3 · el riel de COLOR hace lo de AJUSTES › COLOR (los mismos mandos): una muestra de fábrica, el color libre,
//       guardar en una ranura y volver; VFD con las suyas; TEJIDO con tres tintas; sin colores no sale y la imagen
//       recupera su sitio;
//   4 · el visor y la captura conservan sus cajas, y cada banda admite como máximo una tira con fichas enteras.
//   FLIP_URL=http://127.0.0.1:8760 node tests/encimados.cjs [--shots carpeta]
//   --auditoria archivo.json [--shots carpeta] [--bandas carpeta]: censo de cámara y evidencia visual, sin aserciones.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launch, openFlip, cierraPrimera, ENGINE } = require('./lib/harness.cjs');

const at = process.argv.indexOf('--shots');
const shots = at >= 0 ? path.resolve(process.argv[at + 1]) : '';
const auditAt = process.argv.indexOf('--auditoria');
const auditoria = auditAt >= 0 ? path.resolve(process.argv[auditAt + 1]) : '';
const bandsAt = process.argv.indexOf('--bandas');
const bandas = bandsAt >= 0 ? path.resolve(process.argv[bandsAt + 1]) : process.env.FLIP_BANDAS;
const rutaMedidas = auditoria || process.env.FLIP_MEDIDAS_CAMARA;
if (shots) fs.mkdirSync(shots, { recursive: true });
if (bandas) fs.mkdirSync(bandas, { recursive: true });
const RECORTES = new Set(['reposo', 'digital-reposo', 'color', 'camaras-film', 'camaras-digital', 'camaras-custom',
  'variantes', 'parametros-frame', 'secciones', 'clon', 'reaccion', 'pixel-fino', 'paseo', 'escaner']);
const DET = path.join(__dirname, 'lib', 'encimados.js');
const REFS = path.join(__dirname, 'lib', 'clon-refs.js');
const SCENE = { scene: 'roomLit', w: 1280, h: 720, fps: 30 };
const WEBKIT = ENGINE === 'webkit';
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
// (los avisos de un instante —el aviso del visor, el factor de zoom, el nombre del favorito, los avisos de la
//  app y el letrero de la pantallita al cambiar de modo— no cuentan: salen y se van solos)
const IGNORAR = ['#osdHint', '.ges-zoom', '.ges-nombre', '.flip-toast-container', '.flip-toast', '.rollo-matriz'];
const CONFIGS = [
  { n: '395×821', vp: [395, 821], touch: true, aspectos: ['4:3', '9:16', '1:1', '16:9'] },
  { n: '395×741', vp: [395, 741], touch: true, aspectos: ['9:16', '4:3', '1:1', '16:9'] },
  { n: '821×395', vp: [821, 395], touch: true, aspectos: ['4:3', '9:16'] },
  { n: '1280×800', vp: [1280, 800], touch: false, aspectos: ['4:3', '9:16'] },
];
const CON_COLOR = new Set(['DSI:STD', 'DSI:LGCY', 'VFD:STD', 'TESELA:TEJIDO']);
const MARCOS = [[360, 740], [395, 741], [395, 821], [395, 880], [1280, 800]];
const FILAS_PROPIAS = [
  ['CLON', null, 'clon'], ['VFD', 'REAC', 'reaccion'], ['CONSOLA', 'PIXEL', 'pixel-fino'],
  ['CONSOLA', 'DORMITORIO', 'paseo'], ['ESCANER', 'CONTINUA', 'escaner'],
  ['TESELA', 'TEJIDO', 'tejido'], ['PRENSA', 'ENGR', 'sello'], ['FILM', 'BNNOCHE3200', 'pelicula-larga'],
];
const cruza = (a, b) => !!a && !!b && a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;
// (v166 · la bandeja) Abierta, la bandeja crece hacia arriba y, si no cabe en el hueco, va ENCIMA de la imagen. Solo ella
// puede pisarla, y con este tope exacto (±2 px): lo que tapa de la imagen (flipShell.bandejaMedida.tapa, con el suelo de
// 8 px sobre la bandeja) en 9:16, el cuadro del censo, por pantalla y piel: [fichas grandes —Cámaras, «Ver todas»,
// Variantes, Favoritos—, Parámetros con rueda (la compacta)]. Medido el 10-dic sobre e099269. En reposo, y al cerrarla,
// nada sobre la imagen (0).
const TOPES_BANDEJA = {
  '360x740': { interfaz: [65, 51], objeto: [64, 50] },
  '395x741': { interfaz: [81, 51], objeto: [80, 50] },
  '395x821': { interfaz: [81, 51], objeto: [80, 50] },
  '395x880': { interfaz: [81, 51], objeto: [79, 49] },
  '1280x800': { interfaz: [81, 51], objeto: [80, 50] },
};
const claseBandeja = estado => /^camaras-|^todas$|^variantes$|^favoritos/.test(estado) ? 0 : /parametros|^secciones$/.test(estado) ? 1 : null;

async function abre(browser, cfg, piel, medir = false) {
  const context = { viewport: { width: cfg.vp[0], height: cfg.vp[1] } };
  if (!cfg.touch && !WEBKIT) Object.assign(context, { isMobile: false, hasTouch: false, deviceScaleFactor: 1 });
  if (bandas && medir) context.deviceScaleFactor = 2;
  // (lee motores por su global, sin pasar por la interfaz: los pide ya cargados)
  const setupContext = medir ? context => context.addInitScript(() => {
    addEventListener('click', event => {
      if (!event.target.closest('#btnSplashOriginal')) return;
      const inicio = performance.now();
      const cuadro = () => {
        if (document.getElementById('vid').videoWidth) window.__primerCuadroCamara = performance.now() - inicio;
        else requestAnimationFrame(cuadro);
      };
      requestAnimationFrame(cuadro);
    }, true);
  }) : undefined;
  const r = await openFlip(browser, { todoCargado: true, piel, desktop: !cfg.touch, sceneCamera: SCENE, context, setupContext });
  await r.page.addScriptTag({ path: DET });
  await r.page.addScriptTag({ path: REFS });
  await r.page.waitForFunction(() => window.flipGestos && window.flipColores && window.flipFavoritos, null, { timeout: 10000 });
  await r.page.waitForTimeout(500);
  // dos looks de CLON (su fila de teclas sale con un look puesto) y tres favoritos (la tira con miniaturas y VARIOS)
  await r.page.evaluate(() => {
    for (const k of ['pixel', 'poster']) flipClon.keep(flipClon.learn(clonRefs[k]()));
    flipFavoritos.marcar(true); _setCamFamily('AUTO03'); flipFavoritos.marcar(true);
    _setCamFamily('FILM'); camVariant = 'RETRATO400'; _applyCamState(); flipFavoritos.marcar(true);
    _setCamFamily('DSI'); camVariant = 'STD'; _applyCamState();
  });
  return r;
}
const pon = async (page, f, v) => { await page.evaluate(([f, v]) => { if (f === 'CLON') { _setCamFamily('CLON'); flipClon.use(v); } else { _setCamFamily(f); camVariant = v; _applyCamState(); } }, [f, v]); await page.waitForTimeout(WEBKIT ? 320 : 230); };
const aspecto = async (page, a) => { await page.evaluate(a => { const [w, h] = a.split(':').map(Number); applyCamAspect(w, h); }, a); await page.waitForTimeout(WEBKIT ? 380 : 280); };

async function esperaBanda(page) {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function costoEnReposo(context, page) {
  const costo = await page.evaluate(() => ({
    cargaMs: performance.getEntriesByType('navigation')[0]?.domComplete,
    primerCuadroMs: window.__primerCuadroCamara,
  }));
  if (WEBKIT) return costo;
  const sesion = await context.newCDPSession(page);
  await sesion.send('Performance.enable');
  const lee = async () => Object.fromEntries((await sesion.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
  const antes = await lee();
  await page.waitForTimeout(900);
  const despues = await lee();
  await sesion.detach();
  return { ...costo, ventanaMs: 1000 * (despues.Timestamp - antes.Timestamp),
    acomodos: despues.LayoutCount - antes.LayoutCount, acomodoMs: 1000 * (despues.LayoutDuration - antes.LayoutDuration) };
}

async function censaCamara(browser) {
  const pantallas = [];
  for (const [w, h] of MARCOS) for (const piel of ['interfaz', 'objeto']) {
    const tamano = w + 'x' + h;
    const { context, page, errors } = await abre(browser, { vp: [w, h], touch: w < 768 }, piel, true);
    try {
      await cierraPrimera(page);
      await page.evaluate(() => {
        for (const [family, variant] of [['FILM', 'CALIDO200'], ['FILM', 'CINE500T'], ['VFD', 'STD']]) {
          if (!CAM_FAMILIES[family].variants.some(v => v.id === variant)) continue;
          _setCamFamily(family, variant);
          flipFavoritos.marcar(true);
        }
      });
      let referencia, capturaBase;
      const estado = async (id, imagen = false, extra = {}) => {
        await esperaBanda(page);
        // (con la bandeja abierta encima de la imagen, solo ella puede pisarla: lo suyo no cuenta como «sobre la imagen»
        //  y su tope se afirma aparte, exacto)
        const bandeja = await page.evaluate(() => {
          const x = flipShell.bandejaMedida, ctx = document.getElementById('cameraContext');
          const img = document.getElementById('display').getBoundingClientRect(), c = ctx.getBoundingClientRect();
          return { vista: x.vista, tapa: x.tapa, compacta: !!x.compacta, tapaSi: ctx.dataset.tapa === 'si', geometria: Math.max(0, Math.round(img.bottom - (c.top - 8))) };
        });
        const dato = await page.evaluate(opts => __encimados(opts), {
          ignorar: IGNORAR, permitidos: bandeja.tapaSi ? ['#cameraContext'] : [],
          camara: { referencia, capturaBase, minimo: h === 741 ? 71 : h === 880 ? 68 : 0, bandejaEncima: bandeja.tapaSi },
        });
        pantallas.push({ tamano, piel, estado: id, ...dato, bandeja, ...extra });
        if (imagen && shots) await page.screenshot({ path: path.join(shots, [tamano, piel, id].join('-') + '.jpg'),
          type: 'jpeg', quality: 83, scale: 'css', animations: 'disabled' });
        referencia ||= dato.camara.imagen;
        capturaBase ||= dato.camara.caras;
        const movil = tamano === '360x740' || tamano === '395x821';
        if (bandas && ((movil && RECORTES.has(id)) || (w === 1280 && piel === 'interfaz' && id === 'camaras-digital'))) {
          if (piel === 'interfaz') await page.waitForFunction(() => document.body.classList.contains('si-bordes-listos'));
          await page.evaluate(() => document.activeElement?.blur());
          const hi = await page.locator('#cameraContext').boundingBox();
          const lo = await page.locator('.deck-main').boundingBox();
          const y = Math.floor(hi.y);
          await page.screenshot({ path: path.join(bandas, [tamano, piel, id].join('-') + '.jpg'),
            type: 'jpeg', quality: 94, scale: 'device', animations: 'disabled',
            clip: { x: 0, y, width: w, height: Math.ceil(lo.y + lo.height) - y } });
        }
      };
      const clickVisible = async selector => {
        const key = page.locator(selector).first();
        if (!await key.isVisible()) return false;
        await key.click();
        return true;
      };
      const ajustes = async (id, imagen = false, secciones = false) => {
        await clickVisible('#deckAdjust');
        await page.waitForFunction(() => document.body.classList.contains('cam-edit-open'));
        await page.locator('#palettes').evaluate(el => Promise.allSettled(el.getAnimations().map(a => a.finished)));
        await estado(id, imagen);
        if (secciones) {
          // (v166: en la bandeja compacta la lista de secciones se abre con su tecla, como en la v165; en la completa
          //  las pestañas ya están a la vista en la fila de abajo)
          const lista = await page.locator('#cameraSection').isVisible();
          if (lista) await page.locator('#cameraSection').click();
          await estado('secciones');
          const sections = await page.evaluate(() => flipConsole.state().sections);
          for (const sec of sections) {
            await page.locator('#csSections [data-sec="' + sec + '"]').click();
            await estado('parametros-' + sec);
            if (lista) await page.locator('#cameraSection').click();
          }
        }
        await page.evaluate(() => _toggleCamEdit(false));
      };
      await pon(page, 'FILM', 'RETRATO400');
      await aspecto(page, '9:16');
      await page.waitForFunction(() => !document.querySelector('#osdHint.is-on'), null, { timeout: 4000 }).catch(() => {});
      const costo = await costoEnReposo(context, page);
      await estado('reposo', true, { costo });
      await page.locator('#navCameraToggle').click();
      for (const grupo of ['film', 'digital', 'custom']) {
        if (await page.locator('#cameraFamily').getAttribute('data-family') !== grupo) {
          await page.locator('#cameraFamily [data-group="' + grupo + '"]').click();
        }
        await page.waitForFunction(grupo => document.querySelector('#cameraFamily').dataset.family === grupo, grupo);
        await estado('camaras-' + grupo, true);
      }
      await page.locator('#cameraFamily [data-group="film"]').click();
      await page.locator('#cameraChoose [data-nav-all]').click();   // (abre con todas; la tecla las recoge en tira)
      await estado('tira', true);
      await page.locator('#cameraChoose [data-nav-all]').click();
      await page.locator('#navCameraToggle').click();
      await ajustes('parametros', true, true);
      await pon(page, 'DSI', 'STD');
      await estado('digital-reposo');
      await page.locator('#cameraColorOpen').click();
      await estado('color');
      await page.locator('#gesColor .ges-libre').click();
      await estado('color-libre');
      await page.locator('#gesColor .ges-libre').click();
      await page.locator('#navCameraToggle').click();
      await pon(page, 'VFD', 'STD');
      await page.locator('#navRail [data-nav-open="variants"]').click();
      await estado('variantes', true);
      await page.keyboard.press('Escape');
      const clon = await page.evaluate(() => flipClon.looks()[0]?.id);
      for (const [f, v, nombre] of FILAS_PROPIAS) {
        const variante = f === 'CLON' ? clon : v;
        if (!variante) throw new Error('Falta la referencia de ' + nombre);
        const sello = nombre === 'sello' && await page.evaluate(() => ({
          papel: flipPapel.state().frames, plano: flipEstampilla.state().frames,
        }));
        await pon(page, f, variante);
        if (sello) await page.waitForFunction(antes => flipPapel.state().frames > antes.papel ||
          (flipEstampilla.state().frames > antes.plano && flipEstampilla.state().papel === 'plano'), sello, { timeout: 15000 });
        await estado(nombre, true);
        await ajustes(nombre + '-parametros');
        if (nombre === 'clon') {
          await page.locator('#navCameraToggle').click();
          await page.locator('#navStrip .nav-strip-action', { hasText: 'Favoritos' }).click();
          await estado('favoritos-en-camaras');
          await page.locator('#navCameraToggle').click();
          await page.locator('#navCameraToggle').click();
        }
      }
      const families = await page.evaluate(() => Object.entries(CAM_FAMILIES)
        .filter(([id]) => id !== 'CLON').map(([id, { variants }]) => [id, variants[0].id]));
      for (const [family, variant] of families) {
        await pon(page, family, variant);
        const id = family + ':' + variant;
        await estado(id);
        await ajustes(id + '-parametros');
      }
      console.log(tamano + ' ' + piel + ' · ' + pantallas.filter(p => p.tamano === tamano && p.piel === piel).length + ' estados medidos');
      if (errors.length) {
        const mensajes = [...new Set(errors)];
        pantallas.find(p => p.tamano === tamano && p.piel === piel).errores = mensajes;
        console.error(tamano + ' ' + piel, mensajes);
      }
      if (rutaMedidas) fs.writeFileSync(rutaMedidas, JSON.stringify(pantallas, null, 2) + '\n');
    } finally { await context.close(); }
  }
  return pantallas;
}

// Si los rieles viven en el cristal, comprueba que se use el mayor
// espacio posible. En la banda fija se aprovecha todo el cristal.
function tamanos(G, a, colores) {
  const R = 44, L = colores ? R : 0;
  const F = 44, T = colores ? F : 0;   // (de lado, 44 de ancho; tendidos, 44 de alto)
  const v136 = Math.min(G.w, G.h * a), lateral = Math.min(G.w - L - R, G.h * a), franja = Math.min(G.h - T - F, G.w / a) * a;
  const mixta = colores ? Math.min(G.w - R, (G.h - F) * a) : 0;   // (COLOR de lado, CUADRO tendido debajo)
  return { v136, lateral, franja, mixta, mejor: Math.max(lateral, franja, mixta), cabe: Math.max(lateral, franja, mixta) >= v136 - 1 };
}
function revisaRieles(r, donde, conColor, objetoAncho) {
  const I = r.imagen, G = r.cristal;
  // En el teléfono vertical la franja es fija y la imagen aprovecha todo el
  // cristal entre los rieles. El resto de las superficies elige la mejor disposición.
  const t = r.bandaFija || r.vertical ? { mejor: Math.min(G.w, (G.h - r.reserva.t - r.reserva.b) * r.a) } : tamanos(G, r.a, conColor);
  assert.ok(I.w >= t.mejor - 1.5 && (!t.cabe || I.w >= t.v136 - 1.5), donde + ': la imagen no se encoge por los rieles (' + r.modo + '): ' + JSON.stringify({ imagen: I, ...t }));
  assert.ok(I && G && r.der, donde + ': imagen, cristal y riel derecho: ' + JSON.stringify(r));
  assert.equal(r.bandaFija ? r.color : !!r.izq, conColor, donde + ': el riel de COLOR sale ' + (conColor ? 'con' : 'sin') + ' colores: ' + JSON.stringify(r.izq));
  for (const riel of [r.der, r.izq]) {
    if (!riel) continue;
    assert.ok(!cruza(riel, I), donde + ': un riel cruza la imagen: ' + JSON.stringify({ riel, I }));
    if (r.bandaFija) {
      // (v173 · acostado, la banda de contexto va de canto en la columna de la izquierda: el riel, a la izquierda del
      //  cristal; de pie y en computadora, debajo)
      const fuera = r.acostado ? riel.x + riel.w <= G.x + 0.5 : riel.y >= G.y + G.h - 0.5;
      assert.ok(fuera && riel.x >= 0 && riel.x + riel.w <= r.ancho + 0.5 && riel.y >= 0 && riel.y + riel.h <= r.alto + 0.5,
        donde + ': el riel sale de su banda: ' + JSON.stringify({ riel, G }));
    } else {
      const margenColor = objetoAncho && r.modo !== 'franja' && riel === r.izq;
      const limite = margenColor ? Math.max(G.y + G.h, r.consola) : G.y + G.h;
      assert.ok(riel.x >= G.x - 0.5 && riel.x + riel.w <= G.x + G.w + 0.5 && riel.y >= G.y - 0.5 && riel.y + riel.h <= limite + 0.5, donde + ': un riel sale de su sitio: ' + JSON.stringify({ riel, G, limite }));
    }
  }
  const vistas = r.teclas.filter(t => cruza(t.caja, t.riel === 'der' ? r.der : r.izq));   // (las que se deslizaron fuera de su riel no se ven)
  assert.ok(vistas.length >= 2, donde + ': teclas en los rieles: ' + JSON.stringify(r.teclas));
  for (const t of vistas) {
    assert.ok(!cruza(t.caja, I), donde + ': ' + t.que + ' está sobre la imagen: ' + JSON.stringify({ t, I }));
    assert.ok(t.caja.w >= 44 && t.caja.h >= 44, donde + ': ' + t.que + ' mide menos de 44 px: ' + JSON.stringify(t.caja));
  }
  return vistas.length;
}

(async () => {
  const browser = await launch();
  const allErrors = [];
  const medidas = {};
  let revisadas = 0;
  try {
    const censo = await censaCamara(browser);
    if (auditoria) return;
    const fallas = censo.filter(p => p.camara.fallas.length || p.cruces.length || p.cortes.length || p.sobreImagen.length || p.errores);
    assert.equal(fallas.length, 0, 'geometría de las dos bandas · ' + JSON.stringify(fallas.slice(0, 6)));
    // (v166 · la bandeja) Lo que tapa: solo con la bandeja abierta y con su tope exacto; en reposo y al cerrarla, nada.
    const tapados = censo.filter(p => {
      const { tapa, tapaSi, geometria, vista } = p.bandeja, clase = claseBandeja(p.estado), tope = TOPES_BANDEJA[p.tamano]?.[p.piel];
      if (!tapaSi) return tapa !== 0;
      if (vista === 'reposo' || clase === null || Math.abs(geometria - tapa) > 1) return true;
      return !tope || Math.abs(tapa - tope[clase]) > 2;
    }).map(p => ({ tamano: p.tamano, piel: p.piel, estado: p.estado, bandeja: p.bandeja, tope: TOPES_BANDEJA[p.tamano]?.[p.piel] }));
    assert.deepEqual(tapados.slice(0, 8), [], 'solo la bandeja abierta pisa la imagen, y con su tope exacto (±2 px) · ' + tapados.length);
    step('Censo de las dos bandas', { pantallas: censo.length });
    for (const cfg of CONFIGS) for (const piel of ['interfaz', 'objeto']) {
      const k = cfg.n + ' ' + piel;
      const { context, page, errors } = await abre(browser, cfg, piel);
      allErrors.push(errors);
      const lista = await page.evaluate(() => {
        const out = [];
        for (const [f, c] of Object.entries(CAM_FAMILIES)) { if (f === 'CLON') { const l = flipClon.looks()[0]; if (l) out.push([f, l.id]); } else out.push([f, c.variants[0].id]); }
        // las variantes con fila de teclas propia (o colores propios, o rótulo largo)
        for (const x of [['VFD', 'REAC'], ['CONSOLA', 'PIXEL'], ['CONSOLA', 'DORMITORIO'], ['ESCANER', 'CONTINUA'], ['TESELA', 'TEJIDO'], ['PRENSA', 'ENGR'], ['FILM', 'BNNOCHE3200'], ['DSI', 'LGCY'], ['CASKIA', 'SEIKO']]) if (CAM_FAMILIES[x[0]] && CAM_FAMILIES[x[0]].variants.some(v => v.id === x[1])) out.push(x);
        return out;
      });
      const problemas = [];
      const objetoAncho = piel === 'objeto' && cfg.vp[0] >= 768 && cfg.vp[1] >= 541;
      medidas[k] = {};
      for (const a of cfg.aspectos) {
        await aspecto(page, a);
        let referencia;
        for (const [f, v] of lista) {
          await pon(page, f, v);
          const donde = k + ' · ' + a + ' · ' + f + ':' + v;
          const [d, r] = await page.evaluate(o => [__encimados(o), {
            vertical: matchMedia('(max-width: 1023px) and (orientation: portrait)').matches, a: OUT_W / OUT_H, consola: document.getElementById('camDeck').getBoundingClientRect().top, ...flipGestos.rieles(),
            color: !document.getElementById('cameraColorOpen').hidden,
            bandaFija: document.body.classList.contains('camara-un-nivel'), ancho: innerWidth, alto: innerHeight,
            acostado: matchMedia('(orientation: landscape) and (max-height: 540px)').matches,
          }], { ignorar: IGNORAR });
          referencia ||= d.imagen;
          assert.deepEqual(d.imagen, referencia, donde + ': el cuadro no cambia entre cámaras');
          revisaRieles(r, donde, CON_COLOR.has(f + ':' + v), objetoAncho);
          if (d.cruces.length || d.cortes.length || d.sobreImagen.length) problemas.push({ donde, cruces: d.cruces.slice(0, 4), cortes: d.cortes.slice(0, 4), sobreImagen: d.sobreImagen.slice(0, 4) });
          // (antes —v136, sin rieles— la imagen llenaba el cristal: es la cuenta de relayout sobre el mismo cristal)
          if (f === 'DSI' && v === 'STD') { const [aw, ah] = a.split(':').map(Number), G = r.cristal, w = Math.min(G.w, G.h * aw / ah); medidas[k][a] = { cristal: [G.w, G.h], antes: [Math.floor(w), Math.floor(w * ah / aw)], conColor: [r.imagen.w, r.imagen.h], modoCon: r.modo }; }
          if (f === 'AUTO03') { medidas[k][a].sinColor = [r.imagen.w, r.imagen.h]; medidas[k][a].modoSin = r.modo; }
          if (shots && ((f === 'DSI' && v === 'STD') || f === 'CLON')) await page.waitForFunction(() => !document.querySelector('#osdHint.is-on'), null, { timeout: 4000 }).catch(() => {});
          if (shots && ((f === 'DSI' && v === 'STD') || f === 'CLON')) await page.screenshot({ path: path.join(shots, ('ahora-' + k + '-' + a + '-' + f).replace(/[^\w.-]+/g, '_') + (WEBKIT ? '-webkit' : '') + '.jpg'), type: 'jpeg', quality: 55, scale: 'css' });
          revisadas++;
        }
      }
      assert.deepEqual(problemas, [], k + ': nada encimado, cortado ni sobre la imagen');
      step(k + ': rieles fuera de la imagen y nada encimado, cortado ni sobre la imagen', { cuadros: cfg.aspectos, camaras: lista.length, imagen: medidas[k] });
      if (objetoAncho) {
        await aspecto(page, '4:3');
        await pon(page, 'DSI', 'STD');
        await page.locator('#cameraColorOpen').click();
        const color = await page.locator('#gesColor .ges-muestras').evaluate(fila => {
          const riel = fila.getBoundingClientRect();
          return [...fila.querySelectorAll('.ges-muestra')].filter(b => {
            const tecla = b.getBoundingClientRect();
            return tecla.width >= 44 && tecla.left >= riel.left - 0.5 && tecla.right <= riel.right + 0.5;
          }).length;
        });
        assert.equal(color, 10, k + ': las diez muestras de DSi se ven enteras en computadora');
        await page.locator('#navCameraToggle').click();
      }

      // ── 3 · el riel de COLOR (una vez por piel, en el teléfono de verdad) ──
      if (cfg.n === '395×821') {
        await aspecto(page, '9:16');
        await pon(page, 'DSI', 'STD');
        await page.locator('#cameraColorOpen').click();
        const c0 = await page.evaluate(() => flipColores.estado());
        assert.ok(c0.visible && c0.muestras === 10 && !c0.libre, piel + ' · DSi: sus diez colores de fábrica en el riel: ' + JSON.stringify(c0));
        await page.locator('#gesColor .ges-muestra').nth(3).click();
        await page.waitForTimeout(150);
        const c1 = await page.evaluate(() => ({ e: flipColores.estado(), activePal, ajustes: [...document.querySelectorAll('#palSwatches .pal-swatch')].findIndex(s => s.classList.contains('active')) }));
        assert.ok(c1.activePal === 3 && c1.ajustes === 3 && c1.e.puesta === 3, piel + ' · un toque en una muestra la pone (la misma de AJUSTES › COLOR): ' + JSON.stringify(c1));
        await page.locator('#gesColor .ges-libre').click();
        await page.waitForTimeout(150);
        const c2 = await page.evaluate(() => ({ e: flipColores.estado(), campos: [...document.querySelectorAll('#gesColor .ges-campo')].filter(c => !c.hidden).map(c => c.querySelector('small').textContent) }));
        assert.ok(c2.e.libre && c2.campos.length === 2, piel + ' · COLOR LIBRE: sus dos tintas en el riel: ' + JSON.stringify(c2));
        await page.locator('#gesColor .ges-campo[data-campo="palFreeInk"] input').evaluate(i => { i.value = '#ff2200'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); });
        await page.waitForTimeout(120);
        const c3 = await page.evaluate(() => ({ ink: camCustomPal && camCustomPal.ink, orig: document.getElementById('palFreeInk').value }));
        assert.ok(c3.orig === '#ff2200' && c3.ink && c3.ink.join(',') === '255,34,0', piel + ' · el selector del riel pone el color libre: ' + JSON.stringify(c3));
        const llenas0 = await page.evaluate(() => document.querySelectorAll('#palCustomSlots .pcs-slot.filled').length);
        await page.locator('#gesColor .ges-guarda').click();
        await page.waitForTimeout(150);
        const c4 = await page.evaluate(() => ({ llenas: document.querySelectorAll('#palCustomSlots .pcs-slot.filled').length, riel: flipColores.estado().ranuras }));
        assert.ok(c4.llenas === llenas0 + 1 && c4.riel === c4.llenas, piel + ' · «+» guarda el par en una ranura (y sale en el riel): ' + JSON.stringify({ llenas0, c4 }));
        await page.locator('#gesColor .ges-libre').click();
        await page.waitForTimeout(150);
        const c5 = await page.evaluate(() => ({ e: flipColores.estado(), custom: camCustomPal, activePal }));
        assert.ok(!c5.e.libre && c5.custom === null && c5.activePal === 3 && c5.e.puesta === 3, piel + ' · otro toque al aro vuelve a los de fábrica: ' + JSON.stringify(c5));
        await page.locator('#navCameraToggle').click();
        await pon(page, 'VFD', 'STD');
        await page.locator('#cameraColorOpen').click();
        const vfd = await page.evaluate(() => flipColores.estado());
        await page.locator('#navCameraToggle').click();
        await pon(page, 'TESELA', 'TEJIDO');
        await page.locator('#cameraColorOpen').click();
        await page.locator('#gesColor .ges-libre').click();
        await page.waitForTimeout(150);
        const tej = await page.evaluate(() => ({ e: flipColores.estado(), campos: [...document.querySelectorAll('#gesColor .ges-campo')].filter(c => !c.hidden).map(c => c.querySelector('small').textContent) }));
        await page.locator('#gesColor .ges-libre').click();
        await page.locator('#navCameraToggle').click();
        await aspecto(page, '4:3');
        await pon(page, 'AUTO03', 'DAY');
        const sin = await page.evaluate(() => ({ e: flipColores.estado(), r: flipGestos.rieles() }));
        assert.ok(vfd.visible && vfd.muestras === 4 && tej.e.muestras === 6 && tej.campos.length === 3, piel + ' · VFD con sus cuatro; TEJIDO con sus seis y tres tintas: ' + JSON.stringify({ vfd, tej }));
        assert.ok(!sin.e.visible && sin.r.izq === null && sin.r.reserva.l === 0, piel + ' · sin colores no hay riel de COLOR ni sitio para él: ' + JSON.stringify(sin));
        step(piel + ' · el riel de COLOR: muestra, color libre, guardar, volver; VFD y TEJIDO con los suyos; sin colores no sale', { muestra: c1.activePal, libre: c2.campos, ranuras: c4.llenas, vfd: vfd.muestras, tejido: tej.campos });
      }
      await context.close();
    }
    const errs = allErrors.flat().filter(e => !/ResizeObserver loop/.test(e));
    assert.deepEqual(errs, [], 'sin errores de página');
    console.log('MEDIDAS ' + JSON.stringify(medidas));
    console.log('PASS encimados (' + revisadas + ' pantallas)' + (WEBKIT ? ' (WebKit)' : ''));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
