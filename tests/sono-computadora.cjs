// SONO · computadora: la Biblioteca (el estante) vive dentro de la ventana y la abre CARPETAS sin diálogo; ritual
// (elegir archivos → selección resaltada → Abrir selección → lista → Reproducir) por toque y por teclado; la lista con
// sus pistas reales, selección visible, doble toque e Intro para sonar; anterior, siguiente, buscar, volumen y
// contador; el visual son las cintas de luz de la lámina movidas por el transporte (pulso con el tono, casi quietas en
// el silencio grabado, congeladas en pausa), el selector ‹ › cambia de variante y F lo amplía a los cuatro bordes con Escape para volver; reposo con el reloj, sin cuadros periódicos;
// teclas ≥ 44 px sin encimarse en cuatro tamaños y vertical con las pestañas arriba; sin micrófono; al cambiar de
// aparato suelta sus lienzos; nunca usa los motores de sono.js; la sesión restaurada vuelve a la computadora con la carpeta puesta.
'use strict';
const assert = require('node:assert/strict');
const { launch } = require('./lib/harness.cjs');
const { abrir, onda, elegir } = require('./lib/sono-local.cjs');

const preparar = c => c.addInitScript(() => {
  try { localStorage.setItem('flip.sono.aparato', 'computadora'); } catch (_) {}
  const md = navigator.mediaDevices;
  if (md && md.getUserMedia) { const o = md.getUserMedia.bind(md); window.__micro = 0; md.getUserMedia = (...a) => { window.__micro++; return o(...a); }; }
});

(async () => {
  const browser = await launch();
  try {
    const { page, errors } = await abrir(browser, { setupContext: preparar });
    await page.evaluate(() => { window.__micro = 0; });
    const tecla = id => page.locator('#sonoPlayer [data-tecla="' + id + '"]');
    const datos = () => page.evaluate(() => flipSonoAparatos.datos());
    const puerta = s => page.locator('#sonoPlayer[data-puerta="' + s + '"]').waitFor({ timeout: 8000 });
    const estado = s => page.locator('#sonoPlayer[data-transporte="' + s + '"]').waitFor({ timeout: 8000 });
    const foco = () => page.evaluate(() => document.activeElement?.dataset.tecla || document.activeElement?.id);
    const cuando = (fn, arg, timeout = 6000) => page.waitForFunction(fn, arg, { timeout });
    // Punto CSS de unas coordenadas del dibujo.
    const punto = ([x, y]) => page.evaluate(([x, y]) => {
      const m = flipSonoAparatos.datos().marco, r = document.querySelector('#sonoComputadora').getBoundingClientRect();
      return [r.left + m[0] + x * m[2], r.top + m[1] + y * m[2]];
    }, [x, y]);
    // Los motores de sono.js (ONDAS y ESCENAS) no pintan esta ventana: ni vivos ni con cuadros nuevos.
    const viejos = () => page.evaluate(() => window.flipSono ? [flipSono.state().sono.alive, flipSono.state().wmp.alive, flipSono.state().sono.frames + flipSono.state().wmp.frames] : [false, false, 0]);
    assert.equal((await datos()).aparato, 'computadora', 'SONO abre el último aparato');
    await puerta('vacio');
    assert.deepEqual(await page.evaluate(() => performance.getEntriesByType('resource').map(r => r.name)
      .filter(n => /sono-(casete|tocadiscos|computadora)\.js/.test(n)).map(n => n.split('/').pop())), ['sono-computadora.js']);
    assert.equal(await foco(), 'sonoArchivos');
    // ── La Biblioteca es el estante, dentro de la ventana: CARPETAS la muestra sin abrir el diálogo ──
    let d = await datos();
    assert.equal(d.biblio, true, 'vacía, la ventana enseña la Biblioteca');
    await page.locator('#sonoCintas').click();
    await cuando(() => document.activeElement?.dataset.tecla === 'carpetas');
    assert.equal(await page.evaluate(() => document.querySelector('#sonoEstante').open), false, 'sin diálogo aparte');
    assert.equal(await page.locator('#sonoCintas').innerText(), 'CARPETAS');
    // «Abrir…» abre el selector de archivos igual que «Elegir archivos…»: con la ventana vacía no puede quedarse quieto.
    const [selector] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }), tecla('abrir').click()]);
    assert.equal(selector.isMultiple(), true);
    await selector.setFiles([]);
    assert.equal(await tecla('abrir').getAttribute('aria-label'), 'ABRIR ARCHIVOS');
    // ── Ritual: elegir archivos, la carpeta queda resaltada; Escape la devuelve; doble toque la abre ──
    await elegir(page, [onda(), onda(550), onda(660)]);
    await page.locator('#sonoGuardar').click();
    await puerta('seleccion');
    assert.equal(await foco(), 'abrirsel');
    assert.equal(await page.locator('#sonoCintas').innerText(), 'ABRIR SELECCIÓN');
    assert.equal(await tecla('abrirsel').getAttribute('aria-label'), 'ABRIR SELECCIÓN · TONO-330');
    assert.equal((await datos()).lugar, 1);
    await page.keyboard.press('Escape');
    await puerta('vacio');
    d = await datos();
    const celda = [d.geo.vx + 8 + (d.geo.vw - 16) / 4, d.geo.vy + d.geo.gridTop + d.geo.step / 2];
    let [x, y] = await punto(celda);
    await page.mouse.click(x, y);
    await page.waitForTimeout(80);
    await page.mouse.click(x, y);
    await puerta('lista'); await estado('lista');
    assert.equal(await foco(), 'play');
    d = await datos();
    assert.deepEqual([d.biblio, d.pestana, d.sel], [false, 0, 0], 'la lista en curso, la primera pista elegida');
    assert.equal(await tecla('lista').getAttribute('aria-label'), 'LISTA EN CURSO · 01 DE 03 · TONO-330');
    // ── Reproducir por teclado; el visual son las cintas de la lámina (NÁCAR), movidas por el tono ──
    const v0 = await viejos();
    await page.keyboard.press('Enter');
    await estado('marcha');
    assert.equal((await datos()).nombre, 'NÁCAR');
    let c0 = (await datos()).visuales;
    await page.waitForTimeout(700);
    d = await datos();
    assert.ok(d.visuales > c0 + 10 && d.param.beat > .1 && d.param.fase > 0, 'las cintas se mueven con la música: ' + JSON.stringify(d.param));
    // ── El selector ‹ › recorre las variantes de la misma técnica (y se recuerda) ──
    await tecla('patronMas').click();
    assert.equal((await datos()).nombre, 'MAREA');
    await tecla('patronMenos').click(); await tecla('patronMenos').click();
    assert.equal((await datos()).nombre, 'ÓPALO');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('flip.sono.computadora')).escenas), 3);
    c0 = (await datos()).visuales; await page.waitForTimeout(400);
    assert.ok((await datos()).visuales > c0 + 5, 'ÓPALO pinta');
    // ── Pestaña Ondas: las mismas cintas de lado a lado ──
    await tecla('ondas').click();
    await cuando(() => flipSonoAparatos.datos().familia === 'ondas');
    assert.equal((await datos()).nombre, 'SEDA');
    c0 = (await datos()).visuales; await page.waitForTimeout(400);
    assert.ok((await datos()).visuales > c0 + 5, 'SEDA pinta');
    await tecla('patronMas').click();
    assert.equal((await datos()).nombre, 'TRENZA');
    assert.equal(await tecla('ondas').getAttribute('aria-pressed'), 'true');
    await tecla('escenas').click();
    await cuando(() => flipSonoAparatos.datos().familia === 'escenas');
    assert.equal((await datos()).nombre, 'ÓPALO');
    // ── En pausa las cintas se quedan quietas: ni cuadros nuevos ni deriva ──
    await tecla('play').click(); await estado('pausa');
    await page.waitForTimeout(200);
    const q0 = await datos(); await page.waitForTimeout(700); const q1 = await datos();
    assert.deepEqual([q1.visuales, q1.param.fase], [q0.visuales, q0.param.fase], 'en pausa el visual no se dibuja');
    await tecla('play').click(); await estado('marcha');
    // ── F amplía el visual a los cuatro bordes; Escape vuelve; un toque también ──
    await page.keyboard.press('f');
    await cuando(() => flipSonoAparatos.datos().full && document.body.classList.contains('sono-ampliado'));
    await cuando(() => { const v = flipSonoAparatos.datos().visual; return v && v[0] === 0 && v[1] === 0 && Math.abs(v[2] - innerWidth) < 1 && Math.abs(v[3] - innerHeight) < 1; });
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#sonoPlayer [data-tecla]:not([hidden])')].map(b => b.dataset.tecla)), ['visual']);
    await page.keyboard.press('Escape');
    await cuando(() => !flipSonoAparatos.datos().full && !document.body.classList.contains('sono-ampliado'));
    await tecla('visual').click();
    await cuando(() => flipSonoAparatos.datos().full);
    await tecla('visual').click();
    await cuando(() => !flipSonoAparatos.datos().full && !document.body.classList.contains('sono-ampliado'));
    // ── La lista: flechas mueven la selección, Intro suena esa pista; doble toque en una fila ──
    await tecla('lista').focus();
    await page.keyboard.press('ArrowDown');
    await cuando(() => flipSonoAparatos.datos().sel === 1);
    await page.keyboard.press('Enter');
    await cuando(() => flipSonoAparatos.datos().indice === 1 && flipSonoAparatos.datos().estado === 'marcha');
    d = await datos();
    [x, y] = await punto([d.geo.lx + 60, d.geo.ly + 31 + d.geo.fila * 2.5]);
    await page.mouse.dblclick(x, y);
    await cuando(() => flipSonoAparatos.datos().indice === 2 && flipSonoAparatos.datos().estado === 'marcha');
    assert.equal(await tecla('next').isDisabled(), true, 'sin siguiente en la última pista');
    // ── Anterior y siguiente ──
    await tecla('prev').click();
    await cuando(() => flipSonoAparatos.datos().indice === 1 && flipSonoAparatos.datos().estado === 'marcha');
    await tecla('next').click();
    await cuando(() => flipSonoAparatos.datos().indice === 2);
    await tecla('prev').click(); await cuando(() => flipSonoAparatos.datos().indice === 1);
    await estado('marcha');
    // ── Buscar: un toque a media barra, flechas ±10 s; volumen; contador ──
    d = await datos();
    const [bx, by, bw] = d.geo.barra, z = d.zonas.seek;
    // En el silencio grabado (6–12 s) el pulso se apaga y la deriva casi se detiene.
    [x, y] = await punto([bx + bw * 8 / 24, z[1] + z[3] / 2]);
    await page.mouse.click(x, y);
    await cuando(() => Math.abs(flipSonoAparatos.datos().tiempoAudio - 8) < .6);
    await page.waitForTimeout(500);
    const s0 = await datos(); await page.waitForTimeout(500); const s1 = await datos();
    assert.ok(s1.param.beat < .02 && s1.param.fase - s0.param.fase < .1 && s1.visuales > s0.visuales, 'silencio: quieto o casi ' + JSON.stringify([s0.param, s1.param]));
    [x, y] = await punto([bx + bw * .5, z[1] + z[3] / 2]);
    await page.mouse.click(x, y);
    await cuando(() => Math.abs(flipSonoAparatos.datos().tiempoAudio - 12) < .6);
    await tecla('seek').focus(); await page.keyboard.press('ArrowRight');
    await cuando(() => flipSonoAparatos.datos().tiempoAudio > 21);
    const [vx0, vw0] = d.geo.vol, zv = d.zonas.volume;
    [x, y] = await punto([vx0 + vw0 * .25, zv[1] + zv[3] / 2]);
    await page.mouse.click(x, y);
    await cuando(() => Math.abs(flipSonoAparatos.datos().volumen - .25) < .04);
    await tecla('counter').click();
    assert.equal(await tecla('counter').getAttribute('aria-pressed'), 'true');
    await tecla('counter').click();
    // Inicio e Intro en la lista: la primera pista otra vez.
    await tecla('lista').focus(); await page.keyboard.press('Home'); await page.keyboard.press('Enter');
    await cuando(() => flipSonoAparatos.datos().indice === 0 && flipSonoAparatos.datos().estado === 'marcha' && flipSonoAparatos.datos().tiempoAudio < 5);
    // ── Teclas a la vista, ≥ 44 px, sin encimarse, en cuatro tamaños (lista y Biblioteca); vertical: pestañas arriba ──
    const visibles = () => page.evaluate(() => {
      const elementos = [...document.querySelectorAll('#sonoPlayer [data-tecla]:not([hidden]), #sonoNav button, #sonoAparato, #shellModule')];
      const mal = [];
      for (const [i, b] of elementos.entries()) {
        const a = b.getBoundingClientRect(), id = b.id || b.dataset.tecla;
        const centro = document.elementFromPoint(a.x + a.width / 2, a.y + a.height / 2);
        if (a.width < 44 || a.height < 44 || a.left < 0 || a.right > innerWidth + .01 || a.top < 0 || a.bottom > innerHeight + .01 ||
            !b.contains(centro) || b.disabled || getComputedStyle(b).visibility !== 'visible') mal.push([id, a.toJSON()]);
        for (const otro of elementos.slice(i + 1)) {
          const r = otro.getBoundingClientRect();
          if (Math.min(a.right, r.right) > Math.max(a.left, r.left) + .01 && Math.min(a.bottom, r.bottom) > Math.max(a.top, r.top) + .01) mal.push([id, otro.id || otro.dataset.tecla]);
        }
      }
      const caja = id => { const e = document.querySelector('[data-tecla="' + id + '"]'); return e.hidden ? null : e.getBoundingClientRect(); };
      const centro = caja('visual') || caja('carpetas');
      return { n: elementos.length, mal, ids: elementos.map(b => b.dataset.tecla).filter(Boolean),
        arriba: caja('ahora').bottom <= centro.top + .01, listaAbajo: caja('lista').top >= centro.bottom - .01 };
    });
    for (const [width, height] of [[741, 395], [1280, 800], [395, 741], [360, 640]]) {
      const n = (await datos()).horneados;
      await page.setViewportSize({ width, height });
      await cuando(n => { const d = flipSonoAparatos.datos(); return d.ready && d.horneados > n; }, n, 20000);
      await page.waitForTimeout(150);
      let v = await visibles();
      // (23: las de siempre más «Ver» de la barra de menús, que abre la apariencia)
      assert.deepEqual([v.n, v.mal], [23, []], width + 'x' + height + ' ' + JSON.stringify(v.mal));
      assert.ok(v.ids.includes('ver'), '«Ver» es una tecla viva');
      assert.equal((await datos()).vertical, width < height);
      if (width < height) assert.ok(v.arriba && v.listaAbajo, 'en vertical las pestañas arriba y la lista bajo el visual: ' + width + 'x' + height);
      else assert.ok(!v.listaAbajo, 'en horizontal la lista al lado del visual');
      await tecla('biblio').click();
      await cuando(() => flipSonoAparatos.datos().biblio);
      v = await visibles();
      assert.deepEqual([v.n, v.mal], [26, []], 'Biblioteca ' + width + 'x' + height + ' ' + JSON.stringify(v.mal));
      assert.ok(['abrirsel', 'carpetas', 'elegir', 'editar'].every(id => v.ids.includes(id)) && !v.ids.includes('visual'));
      if (width < height) assert.ok(v.arriba && v.listaAbajo, 'Biblioteca en vertical: ' + width + 'x' + height);
      // Escape cierra la Biblioteca y vuelve a la lista en curso (no sale a MODOS).
      await page.keyboard.press('Escape');
      await cuando(() => !flipSonoAparatos.datos().biblio);
      assert.equal(await page.evaluate(() => document.querySelector('#shellLauncher').classList.contains('is-open')), false);
    }
    await page.setViewportSize({ width: 741, height: 395 });
    await cuando(() => flipSonoAparatos.datos().ready);
    // ── Reposo: ALTO deja el reloj con el visual atenuado, sin cuadros periódicos; un toque vuelve ──
    await tecla('alto').click();
    await cuando(() => { const d = flipSonoAparatos.datos(); return d.noche && d.detenido && d.estado === 'lista'; });
    d = await datos();
    assert.deepEqual(d.visual.slice(0, 4).map(Math.round), [0, 0, 741, 349], 'el visual atenuado detrás del reloj');
    assert.ok(/^\d\d:\d\d$/.test(d.display));
    // (lejos del cambio de minuto, que sí repinta el reloj)
    const seg = await page.evaluate(() => new Date().getSeconds());
    await page.waitForTimeout(seg > 56 ? (61 - seg) * 1000 : 300);
    const r0 = await datos();
    await page.waitForTimeout(1200);
    const r1 = await datos();
    assert.deepEqual([r1.cuadros, r1.visuales], [r0.cuadros, r0.visuales], 'en reposo no se dibuja por cuadro');
    await page.evaluate(() => document.body.setAttribute('data-sono-atenuado', ''));
    await cuando(() => flipSonoAparatos.datos().apagado);
    await page.evaluate(() => document.body.removeAttribute('data-sono-atenuado'));
    await tecla('visual').click();
    await cuando(() => !flipSonoAparatos.datos().noche);
    assert.equal(await foco(), 'play');
    assert.equal(await page.evaluate(() => window.__micro), 0, 'la computadora no pide micrófono ni cámara');
    const v1 = await viejos();
    assert.deepEqual([v1[0], v1[1], v1[2] - v0[2]], [false, false, 0], 'los motores de sono.js no pintan la computadora');
    // ── Cambiar de aparato sonando: la música sigue; sus lienzos, capas y motores se sueltan ──
    await tecla('play').click(); await estado('marcha');
    await page.locator('#sonoAparato').click();
    await page.locator('#sonoEstante [data-aparato="tocadiscos"]').click();
    await page.locator('#sonoPlayer[data-aparato="tocadiscos"][data-listo="si"]').waitFor({ timeout: 20000 });
    assert.deepEqual(await page.evaluate(() => [document.querySelectorAll('#sonoComputadora, #sonoPlayer .sonoCapa').length,
      !!window.flipSono?.state().sono.alive, !!window.flipSono?.state().wmp.alive, flipSonoAparatos.datos().estado,
      [...document.querySelectorAll('script[data-sono-aparato]')].map(s => s.dataset.sonoAparato)]), [0, false, false, 'marcha', ['tocadiscos']]);
    await page.locator('#sonoAparato').click();
    await page.locator('#sonoEstante [data-aparato="computadora"]').click();
    await page.locator('#sonoPlayer[data-aparato="computadora"][data-listo="si"][data-puerta="lista"]').waitFor({ timeout: 20000 });
    assert.equal((await datos()).estado, 'marcha');
    await cuando(() => flipSonoAparatos.datos().visuales > 10);
    // Ondas para la sesión: se recuerda la familia.
    await tecla('ondas').click();
    await cuando(() => flipSonoAparatos.datos().familia === 'ondas');
    assert.deepEqual(errors, []);
    // ── Sesión restaurada: la computadora, la carpeta puesta, detenida, en reposo; la familia elegida ──
    const r = await abrir(browser, { setupContext: async c => { await preparar(c); await c.addInitScript(() => { window.__flipSesionPrueba = true; }); } });
    const vp = r.page;
    await elegir(vp, [onda()]);
    await vp.locator('#sonoGuardar').click();
    await vp.locator('#sonoPlayer[data-puerta="seleccion"]').waitFor();
    await vp.locator('#sonoPlayer [data-tecla="abrirsel"]').click();
    await vp.locator('#sonoPlayer[data-puerta="lista"][data-transporte="lista"]').waitFor();
    await vp.locator('#sonoPlayer [data-tecla="ondas"]').click();
    await vp.locator('#sonoPlayer [data-tecla="play"]').click();
    await vp.locator('#sonoPlayer[data-transporte="marcha"]').waitFor();
    await vp.waitForFunction(() => flipSonoAparatos.datos().tiempoAudio > 1.5);
    await vp.evaluate(() => flipSesion.guarda());
    await vp.reload();
    await vp.locator('#sonoPlayer[data-aparato="computadora"][data-listo="si"][data-puerta="lista"][data-transporte="lista"]').waitFor({ timeout: 15000 });
    await vp.waitForFunction(() => { const d = flipSonoAparatos.datos(); return d.detenido && d.noche && d.familia === 'ondas' && d.tiempoAudio > 1; }, null, { timeout: 6000 });
    assert.deepEqual(await vp.evaluate(() => [flipShell.module(), document.querySelector('#shellModuleName').textContent,
      document.querySelector('#sonoArea').classList.contains('visible')]), ['sono', 'SONO', false]);
    assert.deepEqual(r.errors, []);
    console.log('SONO · computadora: Biblioteca en la ventana, ritual, lista, transporte, visual de ESCENAS y ONDAS, F, cuatro tamaños, reposo, aparato y sesión');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
