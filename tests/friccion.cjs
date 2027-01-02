'use strict';
const assert = require('node:assert/strict');
const { launch, openFlip, cierraPrimera, ENGINE, abreCamaras, aLaVista, esperaBanda, aReposo } = require('./lib/harness.cjs');

// Cuenta blancos de acción que pueden recibir un toque. La ventana desplazable de
// la tira es un contenedor. El selector de color libre sí cuenta como mando fijo.
function inventario() {
  const hit = (n) => {
    const r = n.getBoundingClientRect();
    return (
      r.width && r.height && !n.disabled && n.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
    );
  };
  const name = (n) => n.id || n.getAttribute('aria-label') || n.innerText;
  const controls = [
    ...document.querySelectorAll('button,select,input,label,a[href],[role=button],[role=switch]'),
  ].filter(hit);
  const deck = controls.filter((n) => n.closest('#camDeck'));
  const distances = [];
  for (const [i, node] of deck.entries()) {
    const a = node.getBoundingClientRect();
    assertSize(node, a);
    for (const other of deck.slice(i + 1)) {
      const b = other.getBoundingClientRect();
      const dx = Math.max(0, a.left - b.right, b.left - a.right);
      const dy = Math.max(0, a.top - b.bottom, b.top - a.bottom);
      // El final de una tira recortada no extiende el blanco fuera de su ventana.
      const clip = (n) => n.closest('.nav-strip-items')?.getBoundingClientRect();
      const ca = clip(node),
        cb = clip(other);
      const horizontal = Math.max(
        dx,
        (cb ? Math.max(cb.left, b.left) : b.left) - (ca ? Math.min(ca.right, a.right) : a.right),
        (ca ? Math.max(ca.left, a.left) : a.left) - (cb ? Math.min(cb.right, b.right) : b.right)
      );
      // (v181: STD y LGCY son un solo mando de dos posiciones: van pegadas, cada una de 44 o más)
      if (node.closest('#cameraVersions') && other.closest('#cameraVersions')) continue;
      distances.push({ a: name(node), b: name(other), px: Math.hypot(horizontal, dy) });
    }
  }
  function assertSize(n, r) {
    if (Math.min(r.width, r.height) < 43.99) throw Error(name(n) + ' mide ' + r.width + ' × ' + r.height);
  }
  return {
    fixed: controls.filter((n) => !n.matches('.nav-strip-tile,.ges-muestra')).map(name),
    closest: distances.sort((a, b) => a.px - b.px)[0],
    variants: deck.filter((n) => /variant/i.test(n.getAttribute('aria-label') || n.textContent)).length,
    // El nombre de la cámara puesta, a la vista una sola vez entre la cabecera y la botonera.
    names: ['#shellTop', '#camDeck']
      .map((sel) => document.querySelector(sel).innerText)
      .join(' ')
      .split(/\s+/)
      .filter((n) => n.toLowerCase() === 'dsi').length,
  };
}
async function comprobar(browser, piel, width, height) {
  const {
    page: p,
    context,
    errors,
  } = await openFlip(browser, {
    piel,
    sceneCamera: { scene: 'roomLit', w: 640, h: 480 },
    context: { viewport: { width, height }, serviceWorkers: 'block' },
  });
  try {
    await cierraPrimera(p);
    // Lo que queda fuera de su tira llega deslizando, como lo haría una persona, y se cuenta.
    let swipes = 0;
    const tap = async (selector) => {
      const key = await aLaVista(p, selector, { onSwipe: () => swipes++ });
      await key.tap();
    };
    await p.locator('#lcdLook').waitFor();
    const result = await p.evaluate(inventario);
    assert.ok(result.fixed.length <= 14, result.fixed.join(', '));
    assert.ok(result.closest.px >= 7.99, JSON.stringify(result.closest));
    // (v181: las versiones de DSi, las dos a la vista, y su color; sin abrir nada)
    assert.deepEqual(await p.locator('#cameraVersions [data-version]').allInnerTexts().then(t => t.map(x => x.trim())), ['STD', 'LGCY']);
    assert.equal(result.names, 1, 'en reposo el nombre DSi se ve una vez');
    assert.deepEqual(await p.locator('#cameraFamily [data-group]').evaluateAll((ns) => ns.map((n) => n.dataset.group)), [
      'film',
      'digital',
      'custom',
    ]);
    assert.equal(await p.locator('#camDeck [data-module],#camDeck [data-filtro]').count(), 0);
    await p.evaluate(() => {
      window.toquesDePrueba = 0;
      document.addEventListener(
        'pointerdown',
        (event) => {
          if (event.isTrusted && event.pointerType === 'touch') window.toquesDePrueba++;
        },
        true
      );
    });
    const routes = [];
    // Cada contacto cuenta para el tope: los toques y los deslizamientos que traen una ficha a la vista.
    const route = async (selectors, check, limit) => {
      const before = await p.evaluate(() => window.toquesDePrueba);
      const swipesBefore = swipes;
      for (const selector of selectors) await tap(selector);
      await p.waitForFunction(check);
      const contacts = (await p.evaluate(() => window.toquesDePrueba)) - before;
      const routeSwipes = swipes - swipesBefore;
      assert.equal(contacts, selectors.length + routeSwipes, 'cada acción debe llegar con un toque físico');
      assert.ok(contacts <= limit, selectors.join(' → ') + ' · ' + routeSwipes + ' deslizamientos');
      routes.push(contacts);
    };
    await route(['#navCameraToggle', '[data-strip-family="AUTO03"]:not([data-strip-variant])'], () => camFamily === 'AUTO03', 2);
    await abreCamaras(p, 'digital', tap);
    await tap('[data-strip-family="DSI"]:not([data-strip-variant])');
    await esperaBanda(p);
    await p.locator('#cameraColorOpen').waitFor();
    const withPrevious = await p.evaluate(inventario);
    assert.ok(withPrevious.fixed.length <= 14, withPrevious.fixed.join(', '));
    assert.equal(withPrevious.names, 1, 'con cámara anterior el nombre DSi se ve una vez');
    await abreCamaras(p, 'digital', tap);
    assert.equal(await p.locator('#navStrip [data-nav-previous]').innerText(), 'Anterior');
    assert.match(await p.locator('#navStrip [data-nav-previous]').getAttribute('aria-label'), /La anterior/);
    assert.equal(await p.locator('#navPicker [data-nav-variants],#navPicker [data-nav-variant]').count(), 0);
    await tap('#navStrip [data-nav-previous]');
    assert.equal(await p.evaluate(() => camFamily), 'AUTO03');
    // (v181 · a la mano: una versión, un toque; un color, dos; los mandos de DREAMCAM, uno)
    await route(['#cameraVersions [data-version="FLASH"]'], () => camVariant === 'FLASH', 1);
    await route(['#navCameraToggle', '[data-strip-family="VFD"]:not([data-nav-previous])'], () => camFamily === 'VFD', 2);
    await route(['[data-nav-open="variants"]', '[data-nav-variant="NEON"]'], () => camVariant === 'NEON', 2);
    await tap('[data-nav-open="variants"]');
    await route(['[data-nav-back]'], () => !document.querySelector('#navPicker').open, 1);
    await route(['#navCameraToggle', '[data-strip-family="DSI"]:not([data-nav-previous])'], () => camFamily === 'DSI', 2);
    await route(['#cameraVersions [data-version="LGCY"]'], () => camVariant === 'LGCY', 1);
    await route(['#cameraVersions [data-version="STD"]'], () => camVariant === 'STD', 1);
    await p.evaluate(() => { window.colorAntes = JSON.stringify(flipGestos.estado()) + document.querySelector('#cameraColorOpen').innerHTML; });
    await route(['#cameraColorOpen', '#cameraColor .ges-muestra:nth-of-type(4)'], () => document.querySelector('#cameraColorOpen').innerHTML !== window.colorAntes, 2);
    await aReposo(p, tap);
    await route(['#navCameraToggle', '#cameraFamily [data-group="film"]', '[data-strip-variant="OCASO400"]:not([data-nav-previous])'], () => camVariant === 'OCASO400', 3);
    await route(['#cameraDream'], () => window.flipDream?.active() && document.body.classList.contains('cam-edit-open') && ['ENFOQUE', 'BARRIDO', 'DESTELLO'].every(n => flipConsole.state().knobs.some(k => k.label === n)), 1);
    await p.locator('#btnDreamOff').tap();
    await p.waitForFunction(() => !flipDream.active());
    await aReposo(p, tap);
    assert.equal(swipes, 0, 'nada de esto pide deslizar');
    await tap('#deckAdjust');
    await route(['#btnCamEditClose'], () => !document.body.classList.contains('cam-edit-open'), 1);
    await route(['#navCameraToggle', '#cameraFamily [data-group="custom"]', '[data-strip-family="CLON"]:not([data-strip-variant])'], () => camFamily === 'CLON', 3);
    assert.equal(await p.locator('[data-nav-open="variants"]').isVisible(), false);
    for (const [id, label] of [
      ['portal', 'PORTAL'],
      ['ascii', 'ASCII'],
      ['sflow', 'FLOW'],
      ['scrash', 'GLITCH'],
    ]) {
      await route(['#shellModule', '#shellLauncher [data-module="' + id + '"]'], () => flipShell.module() !== 'cam', 2);
      assert.equal(await p.locator('#shellModuleName').textContent(), label);
      assert.ok((await p.locator('#lcdLook').textContent()).includes(label));
      if (id === 'portal') {
        assert.ok(await p.locator('#portalHelp').isVisible());
        assert.equal(await p.locator('#deckLooks button:visible').count(), 0);
        const visor = await p.locator('#display').boundingBox();
        // Una mano controlada por la prueba abre la ventana real del módulo.
        await p.evaluate(() => {
          const hand = new Float32Array(42);
          for (let i = 0; i < 21; i++) {
            hand[i * 2] = 0.5;
            hand[i * 2 + 1] = 0.65;
          }
          hand[1] = 0.85;
          hand[8] = 0.7;
          hand[17] = 0.3;
          flipPortal.use(() => [hand]);
        });
        await p.locator('#deckLooks [data-look="ASCII"]').waitFor();
        for (const family of ['DSI', 'FILM', 'CLON'])
          assert.ok(
            await p
              .locator('#deckLooks [data-family="' + family + '"]')
              .first()
              .isVisible()
          );
        assert.deepEqual(await p.locator('#display').boundingBox(), visor, 'abrir una ventana no mueve el visor');
        await tap('#deckLooks [data-look="ASCII"]');
        assert.ok((await p.locator('#lcdLook').textContent()).includes('ASCII'));
        await p.evaluate(() => flipPortal.use(() => []));
        await p.locator('#deckLooks [data-look="ASCII"]').waitFor({ state: 'hidden' });
      }
      await route(['#shellBack'], () => flipShell.module() === 'cam', 1);
    }
    assert.deepEqual(errors, []);
    console.log(
      ENGINE,
      piel,
      width + '×' + height,
      result.fixed.length + ' mandos',
      withPrevious.fixed.length + ' con anterior',
      result.closest.px.toFixed(2) + ' px',
      'contactos (misma, variante, volver, parámetros, otro grupo, cuatro módulos ida/vuelta)',
      routes.join('/'),
      swipes + ' deslizamientos en total'
    );
  } finally {
    await context.close();
  }
}
(async () => {
  const b = await launch();
  try {
    for (const piel of ['interfaz', 'objeto'])
      for (const [w, h] of [
        [395, 741],
        [360, 640],
      ])
        await comprobar(b, piel, w, h);
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
