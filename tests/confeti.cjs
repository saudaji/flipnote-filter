// CONFETI (ticket 82): el estilo con las láminas «Confeti» de Astra; de fábrica abre en su tono SOBRIO. Lo que se afirma:
//   0 · primera vez, sin nada guardado: la app abre con SOBRIO (<html data-estilo="confeti" data-tono="sobrio">), pasa la portada y el
//       recorrido y llega a la cámara; un aparato con piel, paleta y tema guardados los conserva bajo CONFETI (y sus
//       fichas toman la paleta);
//   1 · en 395×821, 395×741, 360×640, 1280×800 y 821×395, en las dos pieles y en claro y noche: la cámara en reposo con
//       las reglas de la casa (teclas ≥ 44, nada encimado, nada cortado, nada sobre la imagen: tests/lib/encimados.js)
//       y CON LAS MISMAS CAJAS que con CLÁSICO (CONFETI solo repinta);
//   2 · Modos: los nueve destinos en rejilla, cada uno ≥ 44 × 44 y dentro de la pantalla, el puesto marcado, el pie con
//       piel, paleta (INTERFAZ), tema, grano y la ficha Estilo; nada encimado ni cortado;
//   3 · Estilo, la vuelta completa desde la ficha de Modos (CONFETI → SOBRIO → CLÁSICO → CONFETI): SOBRIO es la misma hoja
//       con data-tono="sobrio", sin degradado ni título grande y con las mismas cajas; la app queda como estaba (mismas cajas, mismo estado guardado);
//   4 · Modos › Cámaras abre la bandeja de Cámaras; se elige una película, una digital con variante y CLON;
//   5 · cada destino de Modos llega de verdad (el módulo puesto; ESTUDIO abre su página);
//   6 · las cuatro paletas de INTERFAZ cambian las fichas.
//   FLIP_URL=http://127.0.0.1:8797 node tests/confeti.cjs [--capturas carpeta] [--solo 395x741]
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launch, openFlip, cierraPrimera, abreCamaras, aLaVista, pickCamera, aReposo, esperaBanda, ponApariencia } = require('./lib/harness.cjs');

const at = process.argv.indexOf('--capturas');
const capturas = at >= 0 ? path.resolve(process.argv[at + 1]) : '';
if (capturas) fs.mkdirSync(capturas, { recursive: true });
const solo = process.argv.includes('--solo') ? process.argv[process.argv.indexOf('--solo') + 1] : '';
const DET = path.join(__dirname, 'lib', 'encimados.js');
const SCENE = { scene: 'roomLit', w: 1280, h: 720, fps: 30 };
const IGNORAR = ['#osdHint', '.ges-zoom', '.ges-nombre', '.flip-toast-container', '.flip-toast', '.rollo-matriz'];
// (cada tamaño en las dos pieles; el tema se alterna para que cada piel pase por claro y por noche)
const COMBOS = [
  [395, 821, 'interfaz', 'principal'], [395, 821, 'objeto', 'oscuro'],
  [395, 741, 'interfaz', 'oscuro'], [395, 741, 'objeto', 'principal'],
  [360, 640, 'interfaz', 'principal'], [360, 640, 'objeto', 'oscuro'],
  [1280, 800, 'interfaz', 'oscuro'], [1280, 800, 'objeto', 'principal'],
  [821, 395, 'interfaz', 'principal'], [821, 395, 'objeto', 'oscuro'],
].filter(([w, h]) => !solo || solo === w + 'x' + h);
const DESTINOS = [['portal', 'Portal'], ['ascii', 'ASCII'], ['sflow', 'Flow'], ['scrash', 'Glitch'], ['stage', 'Stage'], ['sono', 'Ondas'], ['wmp', 'Escenas']];
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));

async function abre(browser, [w, h], piel, tema, extra = {}) {
  const desktop = w >= 1024;
  const context = { viewport: { width: w, height: h }, deviceScaleFactor: desktop ? 1 : 2, ...(desktop ? { isMobile: false, hasTouch: false } : { isMobile: true, hasTouch: true }) };
  const r = await openFlip(browser, { piel, desktop, sceneCamera: SCENE, context, estilo: 'confeti',
    setupContext: ctx => ctx.addInitScript(t => { try { if (!sessionStorage.getItem('flip.prueba.tema')) { localStorage.setItem('flip.rollo.carcasa', t); sessionStorage.setItem('flip.prueba.tema', '1'); } } catch (_) {} }, tema),
    ...extra });
  await cierraPrimera(r.page);
  await r.page.addScriptTag({ path: DET });
  await r.page.waitForFunction(() => window.flipGestos && window.flipShell && window.flipEstilo && window.flipPiel, null, { timeout: 10000 });
  await quieto(r.page);
  return r;
}
async function quieto(page) {
  await page.waitForFunction(() => {
    const cajas = [...document.querySelectorAll('#display, #osd, #cameraContext, #shellTop, .deck-main, #shellLauncher')]
      .map(n => { const r = n.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(v => Math.round(v * 10)).join(','); }).join('|');
    const q = window.__quieto ||= { cajas: '', n: 0 };
    if (q.cajas !== cajas) { q.cajas = cajas; q.n = 0; }
    return ++q.n >= 4;
  }, null, { timeout: 6000, polling: 'raf' });
  await page.evaluate(() => { window.__quieto = null; });
}
// Las cajas de la pantalla de cámara: visor y cada tecla a la vista.
const cajas = page => page.evaluate(() => {
  const r = n => { const b = n.getBoundingClientRect(); return [b.x, b.y, b.width, b.height].map(v => Math.round(v * 10) / 10); };
  const out = { display: r(document.getElementById('display')) };
  for (const n of document.querySelectorAll('#shellTop button, #camDeck button')) {
    if (!n.getClientRects().length || getComputedStyle(n).visibility === 'hidden') continue;
    out[(n.id || n.className || n.textContent.trim()).slice(0, 40) + '@' + Object.keys(out).length] = r(n);
  }
  return out;
});
async function reglasCamara(page, donde) {
  const d = await page.evaluate(o => __encimados(o), { ignorar: IGNORAR });
  assert.deepEqual(d.cruces, [], donde + ': nada encimado');
  assert.deepEqual(d.cortes, [], donde + ': nada cortado');
  assert.deepEqual(d.sobreImagen, [], donde + ': nada sobre la imagen');
  const chicas = await page.evaluate(() => [...document.querySelectorAll('#shellTop button, #camDeck button')].filter(n => {
    if (!n.getClientRects().length || getComputedStyle(n).visibility === 'hidden') return false;
    const b = n.getBoundingClientRect();
    return b.right > 0 && b.left < innerWidth && b.bottom > 0 && b.top < innerHeight && (b.width < 43.5 || b.height < 43.5);
  }).map(n => (n.id || n.className) + ' ' + Math.round(n.getBoundingClientRect().width) + '×' + Math.round(n.getBoundingClientRect().height)));
  assert.deepEqual(chicas, [], donde + ': teclas ≥ 44 × 44');
}
// El título del cartel: solo en el hueco entre la imagen y los mandos; si no cabe, no sale.
const cartel = page => page.evaluate(() => {
  const vivos = [...document.querySelectorAll('#cfCartel :is(.cf-titulo, .cf-frase).cf-hay')].filter(n => n.getClientRects().length);
  if (!vivos.length) return 'sin título';
  const otras = [...document.querySelectorAll('#display, #shellTop button, #camDeck button')].filter(n => n.getClientRects().length && getComputedStyle(n).visibility !== 'hidden').map(n => n.getBoundingClientRect());
  return vivos.some(n => { const a = n.getBoundingClientRect(); return otras.some(b => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1); }) ? 'encimado' : 'libre';
});
async function abreModos(page) {
  await (await aLaVista(page, '#shellModule')).click();
  await page.locator('#shellLauncher.is-open').waitFor();
  await page.waitForTimeout(320);   // (la entrada dura ≤ 300 ms)
}
async function reglasModos(page, piel, donde) {
  const m = await page.evaluate(() => {
    const L = document.getElementById('shellLauncher');
    const fichas = [...L.querySelectorAll('.launcher-grid :is(.launcher-sub, button.launcher-card)')].filter(n => n.getClientRects().length);
    const caja = n => { const b = n.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
    const nombre = n => getComputedStyle(n, '::before').content.replace(/"/g, '');
    const pie = L.querySelectorAll('.si-personal, #flipPiel, #flipPaleta, #rolloTema, #rolloGrano, #flipEstilo').length;
    const cabeza = [...L.querySelectorAll('#launcherClose, .guia-enlaces button, #shellSettings')].filter(n => n.getClientRects().length).map(n => ({ rotulo: n.textContent.trim(), ...caja(n) }));
    return { fichas: fichas.map(n => ({ nombre: nombre(n), on: n.classList.contains('is-on'), ...caja(n) })), pie, cabeza, W: innerWidth, H: innerHeight,
      estilo: document.documentElement.dataset.estilo, grid: getComputedStyle(L).display };
  });
  assert.equal(m.estilo, 'confeti');
  assert.equal(m.grid, 'grid', donde + ': Modos con la rejilla de CONFETI');
  assert.deepEqual([...m.fichas.map(f => f.nombre)].sort(), ['ASCII', 'Cámaras', 'Escenas', 'Estudio', 'Flow', 'Glitch', 'Música', 'Ondas', 'Portal', 'Stage'], donde + ': los diez destinos');
  for (const f of [...m.fichas, ...m.cabeza]) {
    assert.ok(f.w >= 43.5 && f.h >= 43.5, donde + ': ≥ 44 × 44 · ' + JSON.stringify(f));
    assert.ok(f.l >= -0.5 && f.t >= -0.5 && f.r <= m.W + 0.5 && f.b <= m.H + 0.5, donde + ': dentro de la pantalla · ' + JSON.stringify(f));
  }
  // (las fichas van giradas un grado: se miden sin el giro, con 8 px de aire entre vecinas menos lo que gira la esquina)
  const sueltas = m.fichas.flatMap((a, i) => m.fichas.slice(i + 1).filter(b => a.l < b.r - 4 && b.l < a.r - 4 && a.t < b.b - 4 && b.t < a.b - 4).map(b => a.nombre + '×' + b.nombre));
  assert.deepEqual(sueltas, [], donde + ': fichas sin encimarse');
  assert.equal(m.fichas.filter(f => f.on).map(f => f.nombre).join(), 'Cámaras', donde + ': el destino puesto, marcado');
  assert.equal(m.pie, 0, donde + ': la apariencia ya no va al pie');
  assert.ok(['Guía', 'Plantillas', 'Apariencia'].every(t => m.cabeza.some(c => c.rotulo.startsWith(t))), donde + ': la cabecera · ' + JSON.stringify(m.cabeza.map(c => c.rotulo)));
  const d = await page.evaluate(o => __encimados(o), { ignorar: [...IGNORAR, '#cfCartel', '#shellTop', '#camDeck', '#osd', '#lcd', '#display'], permitidos: ['#shellLauncher'] });
  assert.deepEqual(d.cruces, [], donde + ': Modos sin encimados');
  assert.deepEqual(d.cortes, [], donde + ': Modos sin cortes');
  return m;
}
async function tocaFicha(page, sel) {
  await page.locator('#shellLauncher ' + sel).click();
  await page.locator('#shellLauncher.is-open').waitFor({ state: 'hidden' });
}

(async () => {
  const browser = await launch();
  let falla = 0;
  try {
    // ── 0 · primera vez y aparato con apariencia guardada ──
    if (!solo) {
      // (carrete: true abre como un aparato recién estrenado: sin ajustes guardados, con el recorrido de la primera vez)
      const { context, page, errors } = await openFlip(browser, { sceneCamera: SCENE, estilo: null, boot: false, carrete: true });
      assert.equal(await page.evaluate(() => document.documentElement.dataset.estilo + ',' + document.documentElement.dataset.tono), 'confeti,sobrio', 'de fábrica, SOBRIO');
      await page.locator('#btnSplashOriginal').click();
      await page.waitForFunction(() => vid.videoWidth > 0, null, { timeout: 15000 });
      const tour = await page.evaluate(() => !!window.flipPrimeraSesion && !localStorage.getItem('flip.primera.vista'));
      if (tour) await page.locator('#recorrido').waitFor();
      await cierraPrimera(page);
      await page.waitForFunction(() => window.flipShell && flipShell.module() === 'cam' && !document.getElementById('shellLauncher').classList.contains('is-open'));
      const est = await page.evaluate(() => ({ estilo: document.documentElement.dataset.estilo, tono: document.documentElement.dataset.tono, ficha: flipEstilo.get(), guardado: localStorage.getItem('flip.estilo'), modulo: getComputedStyle(document.getElementById('shellModule')).backgroundColor }));
      assert.equal(est.estilo, 'confeti');
      assert.deepEqual([est.tono, est.ficha, est.guardado], ['sobrio', 'sobrio', null], 'SOBRIO sin haberlo elegido');
      assert.notEqual(est.modulo, 'rgb(255, 131, 169)', 'la tecla de Modos sin el rosa de CONFETI');
      assert.deepEqual(errors, []);
      step('primera vez: portada → recorrido → cámara con SOBRIO', { recorrido: tour, ...est });
      await context.close();
      const r = await openFlip(browser, { sceneCamera: SCENE, estilo: null, setupContext: ctx => ctx.addInitScript(() => {
        if (sessionStorage.getItem('flip.prueba.ya')) return;
        localStorage.setItem('flip.estilo', 'confeti'); localStorage.setItem('flip.piel', 'interfaz'); localStorage.setItem('flip.paleta', 'barro'); localStorage.setItem('flip.rollo.carcasa', 'oscuro');
        localStorage.setItem('flip.primera.vista', '1'); sessionStorage.setItem('flip.prueba.ya', '1');
      }) });
      await cierraPrimera(r.page);
      const g = await r.page.evaluate(() => ({ estilo: document.documentElement.dataset.estilo, piel: document.body.dataset.piel, paleta: document.body.dataset.paleta, tema: document.body.dataset.tema,
        hondo: getComputedStyle(document.body).getPropertyValue('--cf-hondo').trim(), fondo: getComputedStyle(document.body).backgroundColor }));
      assert.deepEqual([g.estilo, g.piel, g.paleta, g.tema], ['confeti', 'interfaz', 'barro', 'oscuro'], 'apariencia guardada intacta');
      assert.equal(g.hondo, '#af3222', 'las fichas toman la paleta BARRO');
      assert.equal(g.fondo, 'rgb(24, 29, 49)', 'papel de noche');
      assert.deepEqual(r.errors, []);
      step('aparato con piel, paleta y tema guardados: los conserva bajo CONFETI', g);
      await r.context.close();
    }

    for (const [w, h, piel, tema] of COMBOS) {
      const donde = `${w}x${h} ${piel} ${tema === 'oscuro' ? 'noche' : 'claro'}`;
      const { context, page, errors } = await abre(browser, [w, h], piel, tema);
      try {
        await page.evaluate(() => { _setCamFamily('DSI'); camVariant = 'STD'; _applyCamState(); });
        await quieto(page);
        const foto = name => capturas && page.screenshot({ path: path.join(capturas, `${w}x${h}-${piel}-${tema}-${name}.png`), scale: 'css' });
        // 1 · reposo
        await reglasCamara(page, donde + ' reposo');
        const conConfeti = await cajas(page);
        assert.notEqual(await cartel(page), 'encimado', donde + ': el título del cartel no pisa la imagen ni las teclas');
        await foto('0-camara');
        // 2 · Modos
        await abreModos(page);
        await reglasModos(page, piel, donde);
        await foto('1-modos');
        // 3 · Estilo ida y vuelta
        await ponApariencia(page, { estilo: 'sobrio' });
        const estado = () => page.evaluate(() => [document.documentElement.dataset.estilo, document.documentElement.dataset.tono || '-', localStorage.getItem('flip.estilo')].join());
        assert.equal(await estado(), 'confeti,sobrio,sobrio');
        await page.waitForTimeout(320);
        await reglasModos(page, piel, donde + ' (SOBRIO)');
        await page.locator('#launcherClose').click();
        await quieto(page);
        assert.deepEqual(await cajas(page), conConfeti, donde + ': SOBRIO y CONFETI con las mismas cajas de cámara');
        await reglasCamara(page, donde + ' reposo (SOBRIO)');
        assert.equal(await cartel(page), 'sin título', donde + ': SOBRIO sin título grande');
        await foto('0-camara-sobrio');
        await abreModos(page);
        await ponApariencia(page, { estilo: 'pastel' });
        assert.equal(await estado(), 'confeti,pastel,pastel');
        await page.locator('#launcherClose').click();
        await quieto(page);
        const conPastel = await cajas(page);
        assert.deepEqual(conPastel, conConfeti, donde + ': CONFETI y PASTEL con las mismas cajas de cámara');
        await abreModos(page);
        await ponApariencia(page, { estilo: 'confeti' });
        assert.equal(await estado(), 'confeti,-,confeti');
        await page.waitForTimeout(320);   // (al volver a CONFETI, Modos repite su entrada)
        await reglasModos(page, piel, donde + ' (de vuelta)');
        // 4 · Modos › Cámaras abre la bandeja; película, digital con variante y CLON
        await tocaFicha(page, '.launcher-sub[data-module="cam"]');
        await page.locator('#cameraChoose').waitFor();
        await esperaBanda(page);
        await foto('2-camaras');
        await reglasCamara(page, donde + ' Cámaras').catch(async e => {
          // (con la bandeja abierta encima de la imagen, solo ella puede pisarla, como en tests/encimados.cjs)
          const tapa = await page.evaluate(() => document.getElementById('cameraContext').matches('[data-tapa="si"], [data-rejilla-canto]'));
          if (!tapa || !/sobre la imagen/.test(e.message)) throw e;
        });
        await page.locator('#cameraFamily [data-group="film"]').click();
        await (await aLaVista(page, '#navStrip [data-strip-family="FILM"][data-strip-variant="CALIDO200"]')).click();
        await page.waitForFunction(() => camFamily === 'FILM' && camVariant === 'CALIDO200');
        await pickCamera(page, 'AUTO03', 'FLASH');
        assert.equal(await page.evaluate(() => camFamily + ':' + camVariant), 'AUTO03:FLASH');
        await pickCamera(page, 'CLON');
        assert.equal(await page.evaluate(() => camFamily), 'CLON');
        await aReposo(page);
        await reglasCamara(page, donde + ' tras elegir');
        step(donde + ' · cámara, Modos, estilo ida y vuelta y catálogo', { teclas: Object.keys(conConfeti).length - 1 });
        // 5 · los destinos
        const llegadas = [];
        for (const [key, nombre] of DESTINOS) {
          await abreModos(page);
          await tocaFicha(page, '.launcher-sub[data-module="' + key + '"], .launcher-card[data-module="' + key + '"]');
          await page.waitForFunction(k => flipShell.module() === k, key, { timeout: 15000 });
          llegadas.push(nombre);
        }
        await abreModos(page);
        await context.route(/\/estudio2\/$/, route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><meta charset="utf-8"><title>ESTUDIO (doble de prueba)</title>' }));
        await Promise.all([page.waitForURL(/\/estudio2\/$/), page.locator('#shellLauncher .launcher-card[data-mode="estudio"]').click()]);
        llegadas.push('Estudio');
        assert.deepEqual(errors, [], donde + ': sin errores de página');
        step(donde + ' · cada destino llega', llegadas);
      } catch (error) {
        falla++;
        console.error('✗ ' + donde + ' · ' + error.message.split('\n')[0]);
        if (capturas) await page.screenshot({ path: path.join(capturas, `${w}x${h}-${piel}-${tema}-FALLA.png`), scale: 'css' }).catch(() => {});
        if (!process.env.SIGUE) throw error;
      } finally {
        await context.close();
      }
    }

    // ── 6 · las cuatro paletas ──
    if (!solo || solo === '395x741') {
      const { context, page } = await abre(browser, [395, 741], 'interfaz', 'principal');
      const vistas = [];
      await abreModos(page);
      for (let i = 0; i < 4; i++) {
        vistas.push(await page.evaluate(() => [document.body.dataset.paleta, getComputedStyle(document.querySelector('#shellLauncher .launcher-sub[data-module="scrash"]')).backgroundColor]));
        if (i < 3) await ponApariencia(page, { paleta: ['barro', 'petroleo', 'anil'][i] });
      }
      assert.deepEqual(vistas.map(v => v[0]), ['olivo', 'barro', 'petroleo', 'anil']);
      assert.equal(new Set(vistas.map(v => v[1])).size, 4, 'cada paleta, su azul hondo');
      step('las cuatro paletas cambian las fichas', vistas);
      await context.close();
    }
  } finally {
    await browser.close();
  }
  if (falla) { console.error(falla + ' combinaciones en rojo'); process.exit(1); }
  console.log('CONFETI en verde');
})().catch(error => { console.error(error); process.exit(1); });
