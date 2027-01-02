// La ampliadora de color y la copia de proyección. La física se puede correr sola con --fisica.
// FLIP_URL=http://127.0.0.1:8772 node tests/film-cabezal.cjs
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const P = require('../docs/film.js');

const cero = { cyan: 0, magenta: 0, yellow: 0, copy: 0 };

function oklab([r, g, b]) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
const displayLab = rgb => oklab(rgb.map(v => P.clamp(v, 0, 1)));

function fisica() {
  for (const paper of P.PAPERS) {
    const film = P.prepare('RETRATO400');
    const tabla = opts => P.printTable(film, 8, paper.grade, 0, { half: true, cine: paper.cine, ...opts });
    const base = tabla(), point = (t, ev = 0, v = 0.18) => P.develop(film, t, [v, v, v], ev);
    const mid = point(base), [L0, a0, b0] = displayLab(mid.print);
    assert.deepEqual(tabla(cero).data, base.data, paper.name + ': cero explícito = sin ajuste');
    const cc10 = {};
    for (const [control, primary] of [['cyan', [1, 0, 0]], ['magenta', [0, 1, 0]], ['yellow', [0, 0, 1]]]) {
      const [, a, b] = oklab(primary), norm = Math.hypot(a, b);
      const amounts = [-50, -30, -10, 0, 10, 30, 50];
      const hue = amounts.map(cc => {
        const [, x, y] = displayLab(point(tabla({ [control]: cc })).print);
        return ((x - a0) * a + (y - b0) * b) / norm;
      });
      for (let i = 1; i < hue.length; i++) assert.ok(hue[i] > hue[i - 1], paper.name + ' · ' + control + ': proyección OKLab monótona ' + hue);
      assert.ok(hue[2] < -0.02 && hue[4] > 0.02, paper.name + ' · ' + control + ': primer plano del color a ±10 CC ' + hue);
      cc10[control] = [hue[2], hue[4]].map(v => +v.toFixed(4));
    }

    for (const n of [-50, -10, 10, 50]) {
      const neutral = tabla({ cyan: n, magenta: n, yellow: n });
      const equivalent = tabla({ copy: -n / 100 / Math.log10(2) });
      assert.deepEqual(neutral.data, equivalent.data, paper.name + ': la tabla completa equivale a cambiar solo el tiempo');
      const [L, a, b] = displayLab(point(neutral).print);
      assert.ok((L - L0) * n > 0 && Math.hypot(a - a0, b - b0) < 0.009, paper.name + ': los tres CC iguales mueven la luz y conservan el gris');
    }

    const minus = tabla({ copy: -1 }), plus = tabla({ copy: 1 });
    for (const table of [minus, base, plus]) {
      const wedge = [-4, -3, -2, -1, 0, 1, 2].map(ev => displayLab(point(table, 0, 0.18 * 2 ** ev).print)[0]);
      for (let i = 1; i < wedge.length; i++) assert.ok(wedge[i] > wedge[i - 1], paper.name + ': COPIA conserva el orden tonal ' + wedge);
    }
    const lighter = displayLab(point(minus).print)[0], darker = displayLab(point(plus).print)[0];
    assert.ok(lighter > L0 + 0.15 && darker < L0 - 0.15, paper.name + ': más COPIA oscurece el gris');
    const printed = point(plus), exposed = point(base, 1);
    for (const k of ['H', 'D', 'n']) assert.deepEqual(printed[k], mid[k], 'COPIA conserva el negativo · ' + k);
    assert.notDeepEqual(exposed.D, mid.D, 'EXPOSICIÓN cambia la densidad del negativo');
    assert.ok(Math.abs(displayLab(exposed.print)[0] - L0) < 0.0001, 'la ampliadora sigue centrando EXPOSICIÓN');
    console.log('✓ ' + paper.name + ' · Δ OKLab a −10/+10 CC', cc10, '· COPIA −1/0/+1, L', [lighter, L0, darker].map(v => +v.toFixed(4)));
  }

  for (const key of ['VIVA50', 'BNCLASICO400']) {
    const film = P.prepare(key);
    const table = opts => P.printTable(film, 8, 1, 0, { half: true, ...opts }).data;
    assert.deepEqual(table(cero), table({ cyan: 50, magenta: -50, yellow: 17, copy: 2 }), 'la diapositiva y la plata conservan su copia');
  }
  console.log('FÍSICA CABEZAL PASS');
}

async function navegador() {
  const { launch, openFlip, pickCamera, abreSeccion } = require('./lib/harness.cjs');
  const browser = await launch();
  try {
    const { page, errors } = await openFlip(browser, {
      sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 30 },
      context: { viewport: { width: 395, height: 821 }, screen: { width: 395, height: 821 }, serviceWorkers: 'block' },
    });
    const stock = 'RETRATO400', clave = stock + ':0:1:0:0:v138';
    const ajustes = (keys = Object.keys(cero)) => page.evaluate(keys => Object.fromEntries(keys.map(k => [k, flipFilm.settings()[k]])), keys);
    const edit = page.locator('#deckAdjust');
    await pickCamera(page, 'FILM', stock);
    await page.waitForFunction(id => flipFilm.state().film?.replace(/@.*/, '') === id && flipFilm.state().waiting === 0, clave, { timeout: 20000 });
    assert.deepEqual(await ajustes(), cero);

    await edit.click();
    await abreSeccion(page, 'head');
    await page.addScriptTag({ path: path.join(__dirname, 'lib/encimados.js') });
    const checkLayout = async tab => {
      const { unidades, cruces, cortes, sobreImagen } = await page.evaluate(() => __encimados({
        ignorar: [':not(#palettes, #palettes *, :has(#palettes))'],
      }));
      assert.ok(unidades >= 5, 'el detector mide la consola');
      // (v181: a 741 de alto los diez mandos suben un renglón sobre la imagen mientras están abiertos, con su suelo)
      const sobre = await page.evaluate(() => innerHeight < 800 && document.getElementById('cameraContext').dataset.tapa === 'si') ? [] : sobreImagen;
      assert.deepEqual({ cruces, cortes, sobre }, { cruces: [], cortes: [], sobre: [] }, tab);
    };
    // (v166 · la bandeja) Parámetros completa a 395 px en INTERFAZ (821 y 741 de alto, 4:3): arriba la tira de fichas
    // —tres enteras y el asomo de la cuarta, o todas si caben—, en medio UNA rueda a todo el ancho de la banda
    // (381 × 56) y abajo ‹ con las pestañas de sección a la vista. La tecla de sección (#cameraSection) es de la
    // compacta: aquí no sale. #palettes va con display:contents: la placa es #cameraContext.
    const RUEDA = { ancho: 381, alto: 56 };
    const measure = () => page.evaluate(RUEDA => {
      const panel = document.getElementById('filmEditPanel'), host = document.getElementById('palettes');
      panel.scrollLeft = 0;   // (la tira en reposo: lo que quedó a la izquierda no se cruza con la tecla de sección)
      const plate = (getComputedStyle(host).display === 'contents' ? document.getElementById('cameraContext') : host).getBoundingClientRect();
      const view = display.getBoundingClientRect(), strip = panel.getBoundingClientRect();
      const slots = [...panel.querySelectorAll('.cs-chip')];
      const labels = slots.map(s => s.querySelector('.cs-name').textContent);
      const knobs = [panel.querySelector('.cs-wheel').getBoundingClientRect()];
      const controls = [knobs[0], ...slots.map(slot => slot.getBoundingClientRect())];
      const text = slots.flatMap(s => [...s.querySelectorAll('.cs-name, .cs-number')].map(el => el.getBoundingClientRect()));
      // Las pestañas de sección (#csSections) van a la vista en la fila de abajo, junto a ‹ (#btnCamEditClose).
      const tabs = [...host.querySelectorAll('#csSections .cs-key')].filter(el => el.offsetParent);
      const sectionKey = document.getElementById('cameraSection'), close = document.getElementById('btnCamEditClose');
      const boxes = [close.getBoundingClientRect(), ...tabs.map(el => el.getBoundingClientRect()),
        ...(sectionKey.offsetParent ? [sectionKey.getBoundingClientRect()] : [])];
      const inside = r => r.top >= plate.top - 1 && r.bottom <= plate.bottom + 1;
      const disjoint = rects => rects.every((a, i) => rects.slice(i + 1).every(b => a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1));
      const wheel = knobs[0];
      const encloses = (a, b) => a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom;
      const detalle = { dentro: [...controls, ...text, ...boxes].every(inside),
        rueda: Math.abs(wheel.height - RUEDA.alto) <= 1 && Math.abs(wheel.width - RUEDA.ancho) <= 1 && Math.abs(wheel.left - plate.left) <= 1
          && wheel.top >= strip.bottom - parseFloat(getComputedStyle(panel).paddingBottom) + 7 && wheel.bottom <= Math.min(...tabs.map(t => t.getBoundingClientRect().top)) - 7,
        rotulos: slots.every((slot, i) => slot.scrollWidth <= slot.clientWidth + 1 &&
          [...slot.querySelectorAll('.cs-name, .cs-number')].every(label => encloses(label.getBoundingClientRect(), controls[i + 1]))),
        mandos: disjoint([...controls, ...boxes]), letra: disjoint([wheel, ...text, ...boxes]), // (v181: con los diez mandos a la vista, a 741 de alto sube un renglón sobre la imagen mientras está abierta)
        bajoImagen: plate.top >= view.bottom - (innerHeight < 800 ? 60 : 1) };
      return { viewport: [innerWidth, innerHeight], labels, knobSize: wheel.width,
        secciones: tabs.length, numSecciones: flipConsole.state().sections.length,
        enteras: slots.filter(s => { const r = s.getBoundingClientRect(); return r.left >= strip.left - .5 && r.right <= strip.right + .5; }).length,
        teclaSeccion: sectionKey.offsetParent ? [sectionKey.getBoundingClientRect().width, sectionKey.getBoundingClientRect().height] : null,
        detalle, clear: Object.values(detalle).every(Boolean) };
    }, RUEDA);
    for (const height of [821, 741]) {
      await page.setViewportSize({ width: 395, height });
      await abreSeccion(page, 'cam');
      await page.waitForFunction(h => innerHeight === h, height);
      const before = await measure();
      assert.deepEqual(before.labels, ['EXPOSICIÓN', 'LUCES', 'RESPLANDOR', 'DIFUSIÓN', 'EMPUJE', 'FORMATO', 'PAPEL', 'LUZ', 'GRANO', 'POLVO']);
      assert.ok(before.clear, 'CÁMARA cabe · ' + JSON.stringify(before));
      assert.ok(before.enteras >= 3, 'CÁMARA abre con tres fichas enteras o más: ' + JSON.stringify(before));
      assert.ok(before.numSecciones >= 2 && before.secciones === before.numSecciones, 'las pestañas de sección van en la fila de abajo de la bandeja: ' + JSON.stringify(before));
      assert.equal(before.teclaSeccion, null, 'en la bandeja completa no sale la tecla de sección (es de la compacta)');
      await checkLayout('CÁMARA');
      await abreSeccion(page, 'head');
      const copyPage = await measure();
      assert.deepEqual(copyPage.viewport, [395, height]);
      assert.deepEqual(copyPage.labels, ['CIAN', 'MAGENTA', 'AMARILLO', 'COPIA']);
      assert.ok(copyPage.clear, 'CABEZAL cabe · ' + JSON.stringify(copyPage));
      assert.ok(copyPage.enteras >= 3, 'CABEZAL abre con tres fichas enteras o más: ' + JSON.stringify(copyPage));
      assert.ok(copyPage.secciones === copyPage.numSecciones, 'las pestañas de sección van en la fila de abajo de la bandeja: ' + JSON.stringify(copyPage));
      assert.equal(copyPage.teclaSeccion, null, 'en la bandeja completa no sale la tecla de sección (es de la compacta)');
      await checkLayout('CABEZAL');
      await abreSeccion(page, 'film-out');
      await checkLayout('SALIDA');
      await abreSeccion(page, 'cam');
      assert.equal((await measure()).knobSize, before.knobSize, 'CÁMARA conserva el tamaño');
      console.log('✓ consola sin encimados · 395 × ' + height);
    }

    await abreSeccion(page, 'head');
    const cyanKnob = page.getByRole('slider', { name: 'CIAN', exact: true });
    await cyanKnob.press('Home');
    assert.equal((await ajustes()).cyan, -50);
    await cyanKnob.press('End');
    assert.equal((await ajustes()).cyan, 50);
    await page.locator('.cs-chip[data-input="filmCopy"]').click();
    const copyKnob = page.getByRole('slider', { name: 'COPIA', exact: true });
    await copyKnob.press('Home');
    assert.equal((await ajustes()).copy, -2);
    await copyKnob.press('End');
    assert.equal((await ajustes()).copy, 2);
    await page.evaluate(c => flipFilm.set({ ...c, grain: false, shutter: false }), cero);
    await page.keyboard.press('Escape');
    await page.waitForFunction(id => flipFilm.state().film?.replace(/@.*/, '') === id && flipFilm.state().waiting === 0, clave, { timeout: 12000 });

    await page.evaluate(() => {
      const src = document.createElement('canvas'); src.width = 320; src.height = 240;
      const x = src.getContext('2d');
      for (const [i, rgb] of ['#323232', '#757575', '#bcbcbc', '#97645a'].entries()) {
        x.fillStyle = rgb; x.fillRect(i * 80, 0, 80, 240);
      }
      const out = document.createElement('canvas'); out.width = 320; out.height = 240;
      const ctx = out.getContext('2d', { willReadFrequently: true });
      window.copiaTest = {
        src,
        draw(o = {}) {
          _renderCamEngineFrame(src, 320, 240, ctx, false, { path: 'preview', own: true, family: 'FILM', variant: 'RETRATO400', outW: 320, outH: 240, ...o });
          return ctx.getImageData(0, 0, 320, 240).data;
        },
        calls: [],
      };
      const send = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (id, ...args) { copiaTest.calls.push(id); return send.call(this, id, ...args); };
    });
    const turned = { cyan: 11, magenta: -13, yellow: 17, copy: 1 };
    for (const paper of [1, 3]) {
      await page.evaluate(async p => {
        flipFilm.set({ cyan: 0, magenta: 0, yellow: 0, copy: 0, paper: p });
        await flipFilm.ready('RETRATO400');
        copiaTest.base = copiaTest.draw();
      }, paper);
      await page.evaluate(({ values, sweep }) => {
        const input = (id, value) => { const el = document.getElementById(id); el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); };
        copiaTest.calls.length = 0;
        if (sweep) for (const cc of [3, 4, 5, 6, 7, 8, 9]) { input('filmCyan', cc); copiaTest.draw(); }
        input('filmCyan', values.cyan);
        input('filmMagenta', values.magenta);
        input('filmYellow', values.yellow);
        input('filmCopy', 3 * values.copy);
        copiaTest.draw();
      }, { values: turned, sweep: paper === 1 });
      const target = stock + ':0:' + paper + ':0:0:v138:11:-13:17:1';
      await page.waitForFunction(id => flipFilm.state().film?.replace(/@.*/, '') === id, target, { timeout: 12000 });
      const compare = await page.evaluate(({ cyan, magenta, yellow, copy }) => {
        const { base, draw, src, calls } = copiaTest;
        const preview = draw(), photo = draw({ path: 'capture' }), video = draw({ path: 'capture', motion: true });
        const gap = (a, b) => a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i])), 0);
        const reel = gap(video, draw());
        const negative = opts => {
          flipFilm.develop(src, { stock: 'RETRATO400', mode: 1, seed: 5, ...opts });
          return flipFilm.read().data;
        };
        const { paper } = flipFilm.settings(), n = negative({ paper });
        return {
          worker: flipFilm.state().worker, calls: calls.filter(id => typeof id === 'string' && id.startsWith('RETRATO400:')).map(id => id.replace(/@.*/, '')),
          seen: gap(base, preview), photo: gap(preview, photo), video: gap(preview, video), reel,
          negative: gap(n, negative({ paper, cyan, magenta, yellow, copy })), grain: gap(n, negative({ paper, grain: false })),
        };
      }, turned);
      assert.ok(compare.worker && compare.calls.includes(target), 'la tabla ajustada se pidió al trabajador');
      if (paper === 1) assert.ok(compare.calls.length <= 2, 'el trabajador recibe la posición en proceso y la última: ' + compare.calls);
      // El ruido triangular de salida abarca dos escalones y la semilla depende de la toma.
      assert.ok(compare.seen > 25 && compare.photo <= 2 && compare.video <= 2, 'mismo ajuste en visor, foto y vídeo: ' + JSON.stringify(compare));
      assert.equal(compare.reel, 0, 'al grabar, el visor muestra cada byte del cuadro del rollo');
      assert.equal(compare.negative, 0, 'el negativo con grano conserva cada byte');
      assert.ok(compare.grain > 0, 'la prueba del negativo compara con grano presente');
      console.log('✓ ' + P.PAPERS[paper].name + ' · visor/foto/vídeo y grano', compare);
      await page.waitForFunction(() => !flipFilm.state().filming);
    }

    const combined = await page.evaluate(({ stock, turned }) => {
      const src = document.createElement('canvas'); src.width = 320; src.height = 240;
      const ctx = src.getContext('2d');
      ctx.fillStyle = '#20242a'; ctx.fillRect(0, 0, src.width, src.height);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(125, 85, 70, 70);
      ctx.fillStyle = '#997053'; ctx.fillRect(225, 20, 70, 100);
      const render = options => {
        flipFilm.develop(src, { stock, grain: false, seed: 5, paper: 1, ...turned, ...options });
        const { film, optica } = flipFilm.state();
        return { film, optica, data: flipFilm.read().data };
      };
      const gap = (a, b) => a.data.reduce((m, v, i) => Math.max(m, Math.abs(v - b.data[i])), 0);
      const normal = render({}), explicit = render({ calibracion: 'v138' }), factory = render({ calibracion: 'fabrica' });
      const glow = render({ resplandor: 8 }), diffusion = render({ difusion: 9 });
      return {
        keys: [normal.film, explicit.film, factory.film, glow.film, diffusion.film],
        passes: [normal.optica.passes, glow.optica.passes, diffusion.optica.passes],
        defaultProfile: gap(normal, explicit), factory: gap(normal, factory),
        glow: gap(normal, glow), diffusion: gap(normal, diffusion),
      };
    }, { stock, turned });
    const normalId = clave + ':11:-13:17:1', factoryId = normalId.replace(':v138:', ':fabrica:');
    assert.deepEqual(combined.keys.map(id => id.replace(/@.*/, '')), [normalId, normalId, factoryId, normalId, normalId]);
    assert.equal(combined.defaultProfile, 0);
    assert.ok(combined.factory > 4 && combined.glow > 2 && combined.diffusion > 2, JSON.stringify(combined));
    assert.ok(combined.passes[0] === 0 && combined.passes.slice(1).every(n => n > 0));
    console.log('✓ calibración y óptica con cabezal activo · diferencias', { fabrica: combined.factory, resplandor: combined.glow, difusion: combined.diffusion });

    const optics = { luces: 4, resplandor: 6, difusion: 7 };
    const savedLook = { ...turned, ...optics }, keys = Object.keys(savedLook);
    const fav = await page.evaluate(values => { flipFilm.set(values); flipFavoritos.marcar(true); return flipFavoritos.actual(); }, optics);
    const ranges = { filmCyan: '11', filmMagenta: '-13', filmYellow: '17', filmCopy: '3', filmLuces: '4', filmResplandor: '6', filmDifusion: '7' };
    for (const [key, value] of Object.entries(ranges)) assert.equal(fav.ajustes.r[key], value, 'Favoritos toma ' + key + ' con la consola cerrada');
    await page.evaluate(() => {
      const data = JSON.parse(localStorage.getItem('flip.favoritos'));
      data.favs.push({ id: 'anterior', family: 'FILM', variant: 'CINE500T', ajustes: { r: { filmEv: '0', filmLuces: '7' }, b: [], pal: null } });
      localStorage.setItem('flip.favoritos', JSON.stringify(data));
    });
    await page.reload();
    await page.locator('#btnSplashOriginal').click();
    await page.waitForFunction(() => camFamily === 'FILM' && flipFilm.state().frame > 2);
    assert.deepEqual(await ajustes(keys), savedLook, 'los ajustes sobreviven a la recarga');
    await page.evaluate(() => flipFavoritos.ir('anterior'));
    assert.deepEqual(await ajustes(keys), { ...cero, luces: 7, resplandor: 0, difusion: 0 }, 'favorito anterior a la unión recupera los ceros');
    await page.evaluate(id => flipFavoritos.ir(id), fav.id);
    assert.deepEqual(await ajustes(keys), savedLook, 'el favorito nuevo recupera el look completo');

    for (const key of ['VIVA50', 'BNCLASICO400']) {
      await pickCamera(page, 'FILM', key);
      await edit.click();
      assert.equal(await page.evaluate(() => flipConsole.state().sections.includes('head')), false, key + ': sin pestaña de cabezal');
      assert.equal(await page.locator('#filmEditPanel [data-film-copy]:visible').count(), 0);
      await page.keyboard.press('Escape');
    }
    await page.evaluate(() => localStorage.setItem('flip.film', JSON.stringify({ v: 2, ev: 0, push: 0, format: 3, paper: 1 })));
    await page.reload();
    await page.waitForFunction(() => window.flipFilm);
    assert.deepEqual(await ajustes(), cero, 'un flip.film anterior arranca en cero');
    assert.deepEqual(errors, []);
    console.log('✓ ajustes, favoritos y variantes');
  } finally { await browser.close(); }
}

(async () => {
  fisica();
  if (!process.argv.includes('--fisica')) await navegador();
  console.log('FILM CABEZAL PASS');
})().catch(error => { console.error(error); process.exitCode = 1; });
