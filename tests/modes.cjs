// Cuatro modos en vez de once módulos: lo que tiene que seguir siendo verdad.
//   · el lanzador enseña cuatro tarjetas (CÁMARA, SONO, ESTUDIO, STAGE) que caben sin desplazar;
//   · los módulos del motor siguen a un toque, como variantes dentro de su modo;
//   · (estudio-uno) ESTUDIO es UNA herramienta, su propia página: la tarjeta es de un toque, se ve y mide como las
//     demás de un toque (en las dos pieles y los dos temas) y lleva a estudio2/ guardando antes la sesión; no hay
//     teclas CAPAS ni FUSIÓN ni tarjeta ESTAMPILLAS;
//   · la tecla de arriba dice el modo y la pantallita, la variante;
//   · la tarjeta de un modo lleva a la última variante que se usó en él, y se recuerda;
//   · un solo color de acento: los iconos de las tarjetas van en la misma tinta y solo la
//     tarjeta en uso va en añil.
//   FLIP_URL=http://127.0.0.1:8760 node tests/modes.cjs
'use strict';
const assert = require('node:assert/strict');
const { launch, openFlip, openModule } = require('./lib/harness.cjs');
require('./lib/harness.cjs').BASE = true;   // mide la capa base, debajo de los estilos
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const EXPECTED = { camara: ['cam', 'portal', 'ascii', 'sflow', 'scrash'], sono: ['sono', 'wmp'], estudio: [], stage: ['stage'] };
const NAMES = { camara: 'CÁMARA', sono: 'SONO', estudio: 'ESTUDIO', stage: 'STAGE' };

// Lo que se ve de una tarjeta de un toque: su caja, su relleno, su letra y su icono (para cotejar ESTUDIO con STAGE).
const ficha = sel => {
  const card = document.querySelector(sel), cs = getComputedStyle(card), em = card.querySelector('em'), strong = card.querySelector('strong');
  const r = card.getBoundingClientRect(), es = getComputedStyle(em), ss = getComputedStyle(strong);
  return {
    tag: card.tagName, h: Math.round(r.height), w: Math.round(r.width),
    caja: [cs.display, cs.gridTemplateColumns, cs.paddingTop, cs.paddingLeft, cs.borderTopWidth, cs.borderRadius, cs.backgroundColor, cs.backgroundImage, cs.borderImageSource, cs.color, cs.boxShadow, cs.textAlign, cs.textDecorationLine, cs.cursor].join('|'),
    icono: [Math.round(em.getBoundingClientRect().width), Math.round(em.getBoundingClientRect().height), es.backgroundColor, es.color].join('|'),
    letra: [ss.fontFamily, ss.fontSize, ss.fontWeight, ss.letterSpacing, ss.color, ss.textTransform].join('|'),
  };
};

(async () => {
  const browser = await launch();
  try {
    const { page, errors } = await openFlip(browser, { sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 30 } });
    await page.waitForTimeout(600);
    await page.locator('#shellModule').click();
    await page.waitForTimeout(500);
    assert.equal(await page.locator('#shellModule').getAttribute('aria-expanded'), 'true');
    assert.ok(await page.locator('#launcherClose').evaluate(n => n === document.activeElement));
    await page.keyboard.press('Shift+Tab');
    assert.ok(await page.locator('#shellLauncher').evaluate(n => n.contains(document.activeElement)));
    await page.keyboard.press('Tab');
    assert.ok(await page.locator('#launcherClose').evaluate(n => n === document.activeElement));
    const launcher = await page.evaluate(() => {
      const grid = document.querySelector('.launcher-grid');
      return {
        title: document.querySelector('#shellLauncher h2').textContent,
        cards: [...document.querySelectorAll('.launcher-card')].map(card => ({ mode: card.dataset.mode, name: card.querySelector('strong').textContent, on: card.classList.contains('is-on'),
          subs: card.dataset.module ? [card.dataset.module] : [...card.querySelectorAll('button.launcher-sub[data-module]')].map(sub => sub.dataset.module), puerta: card.dataset.puerta || '', enlaces: card.querySelectorAll('a').length,
          tone: getComputedStyle(card.querySelector('em')).backgroundColor, touch: Math.min(...[...card.querySelectorAll('button'), ...(card.tagName === 'BUTTON' ? [card] : [])].map(b => Math.round(b.getBoundingClientRect().height))) })),
        fits: grid.scrollHeight <= grid.clientHeight + 1,
        retiradas: [...document.querySelectorAll('#shellLauncher [data-module="edit"], #shellLauncher [data-module="fusion"], #shellLauncher [data-module="estampillas"], #shellLauncher [data-mode="estampillas"]')].length,
        textos: [...document.querySelectorAll('#shellLauncher button, #shellLauncher a')].map(b => b.textContent.trim()).filter(t => /CAPAS|FUSI|ESTAMPILLAS|LABORATORIO|IDENTIDAD/.test(t)),
      };
    });
    assert.equal(launcher.title, 'MODOS');
    assert.deepEqual(launcher.cards.map(card => card.mode), ['camara', 'sono', 'estudio', 'stage'], 'cuatro tarjetas');
    for (const card of launcher.cards) {
      assert.equal(card.name, NAMES[card.mode]);
      assert.deepEqual(card.subs, card.mode === 'estudio' ? [] : EXPECTED[card.mode], card.mode + ': sus variantes');
      assert.equal(card.puerta, card.mode === 'estudio' ? './estudio2/' : '', card.mode + ': su puerta a otra página');
      assert.equal(card.enlaces, 0, card.mode + ': sin enlaces sueltos dentro de la tarjeta');
      assert.ok(card.touch >= 44, card.mode + ': teclas que se pueden tocar (' + card.touch + ' px)');
    }
    assert.equal(launcher.retiradas, 0, 'sin teclas CAPAS, FUSIÓN ni ESTAMPILLAS');
    assert.deepEqual(launcher.textos, [], 'ningún rótulo CAPAS, FUSIÓN, ESTAMPILLAS, LABORATORIO ni IDENTIDAD');
    assert.ok(launcher.fits, 'las cuatro caben sin desplazar');
    assert.deepEqual(launcher.cards.filter(card => card.on).map(card => card.mode), ['camara'], 'solo la tarjeta en uso va marcada');
    const tones = new Set(launcher.cards.filter(card => !card.on).map(card => card.tone));
    assert.equal(tones.size, 1, 'los iconos de los demás modos van todos en la misma tinta: ' + [...tones].join(' '));
    await page.locator('#launcherClose').click();
    step('lanzador: cuatro modos, ESTUDIO de un toque, sin CAPAS/FUSIÓN/ESTAMPILLAS y un solo acento', { variantes: launcher.cards.map(card => card.subs.length).join('+') });

    // ── ESTUDIO se ve y se mide como STAGE (la otra de un toque), en las dos pieles y los dos temas, y a dos medidas ──
    const medidas = {};
    for (const [w, h] of [[395, 821], [360, 640]]) {
      await page.setViewportSize({ width: w, height: h });
      for (const piel of ['interfaz', 'objeto']) for (const tema of ['principal', 'oscuro']) {
        await page.evaluate(([piel, tema]) => { flipPiel.set(piel); flipRollo.setTheme(tema); }, [piel, tema]);
        await page.waitForFunction(([piel, tema]) => document.body.dataset.piel === piel && (document.body.dataset.tema || 'principal') === tema && (piel !== 'interfaz' || flipPiel.bordes().listo), [piel, tema], { timeout: 8000 });
        await page.waitForTimeout(300);
        await page.locator('#shellModule').click();
        await page.waitForTimeout(450);
        const m = await page.evaluate(ficha => {
          const f = new Function('return ' + ficha)();
          const grid = document.querySelector('.launcher-grid'), cards = [...document.querySelectorAll('.launcher-card')].map(c => c.getBoundingClientRect());
          const encimadas = cards.some((a, i) => cards.some((b, j) => j > i && a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5));
          return { estudio: f('[data-mode="estudio"]'), stage: f('[data-mode="stage"]'), cabe: grid.scrollHeight <= grid.clientHeight + 1, lateral: grid.scrollWidth > grid.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(grid).overflowX), encimadas };
        }, ficha.toString());
        const tag = w + 'x' + h + ' ' + piel + '/' + tema;
        assert.equal(m.estudio.tag, 'BUTTON', tag + ': ESTUDIO es una tecla');
        assert.ok(Math.abs(m.estudio.h - m.stage.h) <= 1 && Math.abs(m.estudio.w - m.stage.w) <= 1, tag + ': ESTUDIO mide como STAGE ' + JSON.stringify([m.estudio.w, m.estudio.h, m.stage.w, m.stage.h]));
        assert.ok(m.estudio.h >= 44, tag + ': ESTUDIO se puede tocar (' + m.estudio.h + ' px)');
        assert.equal(m.estudio.caja, m.stage.caja, tag + ': la misma caja');
        assert.equal(m.estudio.icono, m.stage.icono, tag + ': el mismo icono');
        assert.equal(m.estudio.letra, m.stage.letra, tag + ': la misma letra');
        assert.ok(m.cabe && !m.lateral && !m.encimadas, tag + ': las cuatro caben, sin desplazar ni encimarse ' + JSON.stringify(m));
        medidas[tag] = m.estudio.h;
        await page.locator('#launcherClose').click();
        await page.waitForTimeout(200);
      }
    }
    await page.evaluate(() => { flipPiel.set('interfaz'); flipRollo.setTheme('principal'); });
    await page.setViewportSize({ width: 395, height: 741 });
    step('ESTUDIO: se ve y mide como STAGE en las cuatro combinaciones de piel y tema, a 395×821 y 360×640', medidas);

    // ── Los módulos siguen a un toque; la tecla dice el modo y la pantallita la variante ──
    const seen = {};
    for (const [mode, keys] of Object.entries(EXPECTED)) {
      for (const key of keys) {
        await openModule(page, key);
        await page.waitForTimeout(500);
        const state = await page.evaluate(() => ({ module: flipShell.module(), mode: flipShell.mode(), key: document.getElementById('shellModuleName').textContent, body: document.body.dataset.modo }));
        assert.deepEqual(state, { module: key, mode, key: ({portal:'PORTAL',ascii:'ASCII',sflow:'FLOW',scrash:'GLITCH',sono:'ONDAS',wmp:'ESCENAS'})[key] || NAMES[mode], body: mode }, key + ' → ' + JSON.stringify(state));
        seen[key] = state.key;
      }
    }
    step('los módulos, cada uno bajo su modo', seen);

    // La cabecera y la subtecla comparten módulo, pero tienen pantallas y rótulos distintos.
    async function ruta(module, key, selector) {
      await page.locator(selector).waitFor({state:'visible'});
      const state = await page.evaluate(() => ({module:flipShell.module(),mode:flipShell.mode(),
        key:document.querySelector('#shellModuleName').textContent,body:document.body.dataset.modo}));
      assert.deepEqual(state,{module,mode:'sono',key,body:'sono'});
    }
    for (const vuelta of [1,2]) {
      await page.locator('#shellModule').click();
      await page.locator('#launcherSono').click();
      await ruta('sono','SONO','#sonoPlayer[data-puerta="abierta"] #sonoArchivos');
      assert.equal(await page.locator('#sonoArchivos').innerText(),'+ ARCHIVOS');
      if (vuelta===1) {
        await openModule(page,'sono');
        await ruta('sono','ONDAS','#sonoArea.visible');
      } else {
        await page.locator('#sonoEscenas').click();
        await ruta('wmp','ESCENAS','#wmpArea.visible');
      }
      assert.equal(await page.locator('#sonoPlayer').count(),0);
    }
    step('SONO → ONDAS → SONO sin cambiar pestaña, después ESCENAS');

    // ── Lo retirado no abre nada: quien lo pida por programa cae a la cámara, sin errores ──
    for (const key of ['fusion', 'estampillas']) {
      await page.evaluate(k => flipShell.goModule(k), key);
      await page.waitForTimeout(300);
      assert.deepEqual(await page.evaluate(() => [flipShell.module(), activeTab]), ['cam', 'cam'], key + ' cae a la cámara');
    }
    step('FUSIÓN y ESTAMPILLAS ya no son módulos: piden la cámara');

    // ── La subtecla recordada abre la última herramienta de su grupo ──
    await openModule(page, 'scrash');
    await openModule(page, 'sono');
    await page.locator('#shellModule').click();
    const last = page.locator('[data-mode="camara"] [data-last-mode]');
    assert.equal(await last.getAttribute('data-module'), 'scrash');
    await last.click();
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => flipShell.module()), 'scrash', 'CÁMARA vuelve a GLITCH, la última que se usó');
    assert.equal(await page.evaluate(() => localStorage.getItem('flip.modo.camara')), 'scrash');
    step('Modos señala la última herramienta de cada grupo y la abre en un toque');

    // ── ESTUDIO, un toque: guarda la sesión y abre su página (sin encargo) ──
    await openModule(page, 'cam');
    await page.evaluate(() => { localStorage.removeItem('flip.sesion'); sessionStorage.removeItem('flip.estudio2.entra'); });
    await page.locator('#shellModule').click();
    await page.waitForTimeout(400);
    await Promise.all([page.waitForURL(/\/estudio2\/$/, { timeout: 8000 }), page.locator('#shellLauncher [data-mode="estudio"]').click()]);
    const llegada = await page.evaluate(() => ({ ruta: location.pathname.replace(/^.*\/(estudio2\/)$/, '$1'), sesion: JSON.parse(localStorage.getItem('flip.sesion') || 'null'), entra: sessionStorage.getItem('flip.estudio2.entra') }));
    assert.equal(llegada.ruta, 'estudio2/');
    assert.ok(llegada.sesion && llegada.sesion.modulo === 'cam', 'la sesión quedó guardada antes de irse: ' + JSON.stringify(llegada.sesion));
    assert.equal(llegada.entra, null, 'sin encargo: la página abre como siempre');
    assert.deepEqual(errors, [], 'sin errores');
    step('ESTUDIO: un toque, la sesión guardada y su página abierta', { ruta: llegada.ruta, modulo: llegada.sesion.modulo });
    console.log('MODES PASS');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
