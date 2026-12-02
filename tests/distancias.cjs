// Rutas táctiles en los dos tamaños y las dos pieles. Node, en la raíz del repo:
//   FLIP_URL=http://127.0.0.1:8793 FLIP_NAV=base,a,b node tests/distancias.cjs > distancias.jsonl
// FLIP_SIZE=360|395, FLIP_PIEL=interfaz|objeto, FLIP_CAPTURAS=<carpeta>.
// FLIP_NAV=default comprueba la futura navegación de fábrica.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { URL: FLIP_URL, ENGINE, launch, openFlip } = require('./lib/harness.cjs');
const sizes = [[360, 640], [395, 741]].filter(([w]) => !process.env.FLIP_SIZE || w === +process.env.FLIP_SIZE);
const skins = ['interfaz', 'objeto'].filter(skin => !process.env.FLIP_PIEL || skin === process.env.FLIP_PIEL);
const modes = (process.env.FLIP_NAV || 'base,a,b').split(',');
const quick = process.env.FLIP_QUICK === '1';
const timing = process.env.FLIP_TIMING === '1';
const capture = process.env.FLIP_CAPTURAS;
const checkpointPath = process.env.FLIP_CHECKPOINT;
const rail = '#deckLooks', row = '#deckVariants', content = '.nav-content';
const currentKey = '[data-nav-open="variants"]';
const key = (family, variant) => family + ':' + variant;
const tile = ({ family, separate, variant }) => rail + ' [data-family="' + family + '"]' + (separate ? '[data-variant="' + variant + '"]' : '');
const option = ({ family, variant }) => '[data-nav-family="' + family + '"]' + (variant ? '[data-nav-variant="' + variant + '"]' : ':not([data-nav-variant])');
const groupKey = group => '#deckGroups [data-group="' + group + '"]';
const filterKey = filter => '#deckGroups [data-filtro="' + filter + '"]';
const seq = () => ({ toques: 0, deslizamientos: 0, pasos: [] });

function hit(selector) {
  const el = document.querySelector(selector);
  if (!el || !el.getClientRects().length || getComputedStyle(el).visibility === 'hidden') return null;
  const r = el.getBoundingClientRect();
  const point = [.5, .28, .72].flatMap(fx => [.5, .3, .7].map(fy => [r.left + r.width * fx, r.top + r.height * fy]))
    .find(([x, y]) => { const top = document.elementFromPoint(x, y); return top && (top === el || el.contains(top)); });
  if (!r.width || !r.height || !point) return null;
  const root = el.closest('.hw-labeled') || el;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const labels = [];
  while (walker.nextNode()) {
    const text = walker.currentNode, parent = text.parentElement, label = text.textContent.trim();
    if (!/[\p{L}\p{N}]/u.test(label) || parent.closest('[aria-hidden="true"]') || getComputedStyle(parent).visibility === 'hidden') continue;
    const range = document.createRange();
    range.selectNodeContents(text);
    if ([...range.getClientRects()].some(box => {
      const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return top && (root === top || root.contains(top));
    })) labels.push(label);
  }
  const nav = el.matches('.nav-rail button, .nav-dialog button');
  return { point, rotulo: labels.join(' ') || null, nav, size: [r.width, r.height],
    accessible: (el.getAttribute('aria-label') || el.textContent).trim() };
}
function geometry() {
  const controls = [...document.querySelectorAll('button,[role="button"],input,select,a[href]')];
  const front = n => {
    const r = n.getBoundingClientRect(), top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return r.width > 0 && r.height > 0 && top && (top === n || n.contains(top) || top.contains(n));
  };
  const visor = document.querySelector('#display').getBoundingClientRect();
  return { mandos: controls.filter(front).length, visor: [visor.width, visor.height].map(n => Math.round(n * 10) / 10) };
}
async function probe(browser, mode, piel, width, height) {
  const url = new URL(FLIP_URL);
  url.searchParams.delete('medir');
  if (mode === 'a' || mode === 'b') url.searchParams.set('nav', mode);
  else url.searchParams.delete('nav');
  const { page, context, errors } = await openFlip(browser, {
    // Mobile WebKit expone taps, pero rechaza wheel. Playwright no ofrece arrastre táctil
    // para ese motor. En WebKit conservamos viewport y taps y usamos rueda/ratón para los arrastres.
    url: url.href, piel, context: {
      viewport: { width, height }, serviceWorkers: 'block', ...(ENGINE === 'webkit' ? { isMobile: false } : {}),
    },
    sceneCamera: { scene: 'roomLit', w: 640, h: 480, fps: 30 }, carrete: true,
  });
  let input, out;
  page.setDefaultTimeout(5500);
  try {
    if (ENGINE === 'chromium') input = await context.newCDPSession(page);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(350);
    const nav = await page.evaluate(() => document.querySelector('#navRail')?.hidden === false ?
      (document.querySelector('[data-nav-open="all"]') ? 'a' : 'b') : 'base');
    const baseline = nav === 'base';
    const interfaceSkin = piel === 'interfaz';
    const opened = await page.evaluate(geometry);
    const inventory = await page.evaluate(() => {
      const cameras = [...document.querySelectorAll('#deckLooks [data-family]')].map(n => ({
        family: n.dataset.family, group: n.dataset.group, variant: n.dataset.variant, nombre: n.querySelector('span').textContent,
      }));
      const looks = cameras.flatMap(camera => CAM_FAMILIES[camera.family].variants
        .filter(v => !v.oculta && (!camera.variant || v.id === camera.variant))
        .map(v => ({ ...camera, variant: v.id, rotulo: v.label, separate: !!camera.variant })));
      const filters = [...document.querySelectorAll('#deckGroups [data-filtro]:not([data-filtro="cam"])')].map(n => [n.dataset.filtro, n.textContent.trim()]);
      return { cameras, looks, filters, start: [camFamily, camVariant] };
    });
    assert.equal(inventory.cameras.length, 32);
    assert.equal(inventory.looks.length, 66);
    assert.equal(inventory.filters.length, 4);
    const boot = inventory.looks.find(l => key(l.family, l.variant) === inventory.start.join(':'));
    const defaults = new Map(inventory.cameras.map(c => [c.group, inventory.looks.find(l => l.group === c.group)]));
    defaults.set(boot.group, boot);
    const bounds = await page.evaluate(() => [innerWidth, innerHeight, document.body.dataset.piel]);
    assert.deepEqual(bounds, [width, height, piel]);
    out = { modo: mode, nav, pantalla: [width, height], piel, motor: ENGINE, arranque: key(...inventory.start),
      ...opened, camaras: [], looks: [], variantes: [], adyacentes: [], filtros: [], mandosPorLook: [], atajos: [], latencia: [], errores: errors };

    function checkpoint(stage) {
      if (!checkpointPath || timing) return;
      fs.mkdirSync(checkpointPath, { recursive: true });
      const file = path.join(checkpointPath, [ENGINE, mode, piel, width].join('-') + '.json');
      const temp = file + '.tmp';
      fs.writeFileSync(temp, JSON.stringify({ ...out, etapa: stage }));
      fs.renameSync(temp, file);
    }
    async function shooting(selector) {
      const target = await page.evaluate(hit, selector);
      if (!target) return false;
      await page.touchscreen.tap(...target.point);
      return target;
    }
    async function tap(selector, route) {
      let target;
      for (let retry = 0; retry < 4 && !target; retry++) {
        if (retry) await page.waitForTimeout(50);
        target = await shooting(selector);
      }
      assert.ok(target, selector + ' no está al alcance' + (route?.pasos.length ? ' después de ' + JSON.stringify(route.pasos) : ''));
      if (target.nav) {
        assert.ok(target.accessible, 'sin nombre accesible: ' + selector);
        assert.ok(target.size.every(n => n >= 44), 'caja menor de 44 px: ' + selector);
      }
      if (route) {
        route.toques++;
        route.pasos.push({ toque: selector, rotulo: target.rotulo });
      }
    }
    const actual = () => page.evaluate(() => camFamily + ':' + camVariant);
    async function expectLook(target) {
      assert.equal(await actual(), key(target.family, target.variant));
    }
    async function settled(selector) {
      await page.evaluate(selector => new Promise(resolve => {
        const node = document.querySelector(selector), start = performance.now();
        if (!node) return resolve();
        let quiet = 0, old;
        function frame(now) {
          const state = node.scrollLeft + ':' + node.scrollTop;
          quiet = state === old ? quiet + 1 : 0;
          old = state;
          if (now - start >= 450 || (now - start >= 85 && quiet >= 4)) resolve();
          else requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
      }), selector);
    }
    async function nudge(selector, axis, direction, route) {
      const box = await page.locator(selector).boundingBox();
      assert.ok(box, selector);
      const cx = Math.min(width - 16, Math.max(16, box.x + box.width / 2));
      const cy = Math.min(height - 16, Math.max(16, box.y + box.height / 2));
      const distance = Math.round((axis === 'x' ? Math.min(box.width, width) : Math.min(box.height, height)) * .89);
      if (input) {
        const sx = axis === 'x' ? (direction > 0 ? Math.min(width - 12, cx + distance / 2) : Math.max(12, cx - distance / 2)) : cx;
        const sy = axis === 'y' ? (direction > 0 ? Math.min(height - 12, cy + distance / 2) : Math.max(12, cy - distance / 2)) : cy;
        await input.send('Input.synthesizeScrollGesture', {
          x: sx, y: sy, xDistance: axis === 'x' ? -direction * distance : 0, yDistance: axis === 'y' ? -direction * distance : 0,
          gestureSourceType: 'touch', preventFling: true, speed: 1600,
        });
      } else {
        await page.mouse.move(cx, cy);
        await page.mouse.wheel(axis === 'x' ? direction * distance : 0, axis === 'y' ? direction * distance : 0);
        await page.waitForTimeout(90);
      }
      route.deslizamientos++;
      route.pasos.push({ deslizamiento: selector, eje: axis, direccion: direction });
      await settled(selector);
    }
    async function reveal(selector, scroller, axis, route) {
      for (let moves = 0; moves < 12; moves++) {
        if (await page.evaluate(hit, selector)) return;
        const direction = await page.evaluate(({ selector, scroller, axis }) => {
          const node = document.querySelector(selector), host = document.querySelector(scroller);
          if (!node?.getClientRects().length || !host?.getClientRects().length) return 0;
          const r = node.getBoundingClientRect(), h = host.getBoundingClientRect();
          return axis === 'x' ? (r.left + r.width / 2 > h.left + h.width / 2 ? 1 : -1) : (r.top + r.height / 2 > h.top + h.height / 2 ? 1 : -1);
        }, { selector, scroller, axis });
        assert.ok(direction, 'control oculto ' + selector + ' en ' + await actual());
        await nudge(scroller, axis, direction, route);
      }
      assert.fail('No llegué a ' + selector);
    }
    // Solo la preparación queda fuera del contador. Cada ruta empieza con el look e interfaz indicados.
    async function setup(look, resetGroup = false) {
      await page.evaluate(({ look, initial }) => {
        const pick = source => {
          if (camFamily !== source.family) _setCamFamily(source.family);
          if (camVariant !== source.variant) { camVariant = source.variant; _applyCamState(); }
        };
        if (document.querySelector('.nav-dialog[open]')) throw new Error('Diálogo de una ruta anterior');
        if (document.body.classList.contains('banda-abierta')) flipPiel.drawer(false);
        if (initial) pick(initial);
        pick(look);
        const strip = document.querySelector('#deckLooks'), selected = strip.querySelector('.look.is-on');
        if (selected && strip.clientWidth) {
          const r = selected.getBoundingClientRect(), h = strip.getBoundingClientRect();
          strip.scrollTo({ left: strip.scrollLeft + r.left + r.width / 2 - h.left - h.width / 2, behavior: 'instant' });
        }
      }, { look, initial: resetGroup && look.group !== resetGroup ? defaults.get(resetGroup) : null });
    }
    async function selectCamera(camera, route) {
      const state = await page.evaluate(() => [camFamily, camVariant, document.querySelector('#deckGroups [data-group].is-on')?.dataset.group]);
      if (state[0] === camera.family && (!camera.variant || state[1] === camera.variant)) return;
      if (baseline) {
        if (state[2] !== camera.group) {
          await tap(groupKey(camera.group), route);
          await settled(rail);
          const selected = await page.locator(tile({ ...camera, separate: !!camera.variant })).evaluate(n => n.classList.contains('is-on'));
          if (selected) return;
        }
        const target = tile({ ...camera, separate: !!camera.variant });
        await reveal(target, rail, 'x', route);
        await tap(target, route);
      } else if (nav === 'a') {
        await tap('[data-nav-open="all"]', route);
        const all = inventory.looks.filter(l => l.family === camera.family);
        const entry = camera.variant ? camera : { ...camera, variant: all.length > 1 ? all[0].variant : undefined };
        const target = option(entry);
        await reveal(target, content, 'y', route);
        await tap(target, route);
      } else {
        await tap('[data-nav-open="' + camera.group + '"]', route);
        await tap(option(camera), route);
      }
      const expected = { family: camera.family, variant: camera.variant };
      await page.waitForFunction(({ family, variant }) => camFamily === family && (!variant || camVariant === variant), expected, { timeout: 1200 });
    }
    async function variant(target, route, pathKind) {
      const expected = key(target.family, target.variant);
      if (await actual() === expected) return;
      const exposed = async (selector, scroller) => {
        if (scroller === rail) await settled(rail);
        if (scroller === row) await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        await reveal(selector, scroller, 'x', route);
        await tap(selector, route);
      };
      if (!baseline) {
        await tap(currentKey, route);
        await tap(option(target), route);
      } else if (target.separate) {
        const dest = tile(target);
        await exposed(dest, rail);
      } else if (interfaceSkin && pathKind === 'tecla') {
        for (let n = 0; n < 16 && await actual() !== expected; n++) await tap('.si-variante', route);
      } else {
        if (interfaceSkin) {
          await tap('.si-abrir', route);
          await page.waitForFunction(() => document.body.classList.contains('banda-abierta'));
        }
        const dest = row + ' [data-variant="' + target.variant + '"]';
        await exposed(dest, row);
      }
      await expectLook(target);
    }
    async function selectLook(target, route, pathKind = 'normal') {
      const source = (await actual()).split(':')[0];
      if (baseline || target.family === source) {
        const camera = inventory.cameras.find(c => c.family === target.family && (!c.variant || c.variant === target.variant));
        await selectCamera(camera, route);
        await variant(target, route, pathKind);
      } else if (nav === 'a') {
        const choices = inventory.looks.filter(l => l.family === target.family);
        const selector = option(choices.length > 1 ? target : { family: target.family });
        await tap('[data-nav-open="all"]', route);
        await reveal(selector, content, 'y', route);
        await tap(selector, route);
      } else {
        const choices = inventory.looks.filter(l => l.family === target.family);
        if (target.separate || choices.length === 1) {
          await selectCamera({ ...target, variant: target.separate ? target.variant : undefined }, route);
        } else {
          await tap('[data-nav-open="' + target.group + '"]', route);
          await tap('[data-nav-variants="' + target.family + '"]', route);
          await tap(option(target), route);
        }
      }
      await expectLook(target);
    }
    async function gesturesBand(direction) {
      const box = await page.locator(currentKey).boundingBox();
      const y = box.y + box.height / 2, start = box.x + box.width * (direction > 0 ? .7 : .3), dx = -direction * 62;
      if (!input) {
        await page.mouse.move(start, y);
        await page.mouse.down();
        await page.mouse.move(start + dx, y, { steps: 5 });
        await page.mouse.up();
        return;
      }
      await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: start, y }] });
      for (let i = 1; i <= 6; i++) await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: start + dx * i / 6, y }] });
      await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    async function snapshot(name) {
      if (capture && width === 395) {
        fs.mkdirSync(capture, { recursive: true });
        await page.evaluate(() => Promise.all([...document.querySelectorAll('.nav-dialog[open] .nav-option i')].map(node => {
          const source = node.style.backgroundImage.match(/^url\(["']?(.*?)["']?\)$/)?.[1];
          if (!source) return;
          const image = new Image();
          image.src = source;
          return image.decode().catch(() => {});
        })));
        await page.screenshot({ path: path.join(capture, mode + '-' + piel + '-' + name + '.png'), animations: 'disabled' });
      }
    }

    async function measureFrames() {
      await page.evaluate(() => {
        const original = _renderCamEngineFrame;
        window.__sampleFrame = null;
        window.__paintCosts = [];
        _renderCamEngineFrame = function (...args) {
          if (args[5]?.path !== 'preview') return original.apply(this, args);
          const start = performance.now();
          const answer = original.apply(this, args);
          const ended = performance.now();
          window.__paintCosts.push(ended - start);
          const sample = window.__sampleFrame;
          if (sample && sample.start !== undefined && sample.ms === undefined && sample.key === camFamily + ':' + camVariant) {
            sample.ms = ended - sample.start;
          }
          return answer;
        };
        addEventListener('click', event => {
          const sample = window.__sampleFrame;
          if (sample && event.isTrusted && event.target.closest(sample.selector)) sample.start = performance.now();
        }, true);
      });
      async function sample(type, source, target, preface, selector) {
        await setup(source);
        await preface();
        await page.evaluate(({ selector, key }) => { window.__sampleFrame = { selector, key }; }, { selector, key: key(target.family, target.variant) });
        await tap(selector);
        await page.waitForFunction(() => window.__sampleFrame.ms !== undefined);
        out.latencia.push({ tipo: type, desde: key(source.family, source.variant), hacia: key(target.family, target.variant), ms: await page.evaluate(() => +window.__sampleFrame.ms.toFixed(2)) });
      }
      const legacy = inventory.looks.find(l => l.family === 'DSI' && l.variant === 'LGCY');
      const auto = inventory.looks.find(l => l.family === 'AUTO03');
      for (let i = 0; i < 10; i++) {
        let selector;
        if (baseline) {
          selector = interfaceSkin ? '.si-variante' : row + ' [data-variant="LGCY"]';
          await sample('variante', boot, legacy, async () => {}, selector);
          await sample('cámara', boot, auto, async () => {}, tile(auto));
        } else {
          await sample('variante', boot, legacy, async () => tap(currentKey), option(legacy));
          if (nav === 'a') {
            await sample('cámara', boot, auto, async () => tap('[data-nav-open="all"]'), option(auto));
          } else {
            await sample('cámara', boot, auto, async () => tap('[data-nav-open="digital"]'), option({ family: auto.family }));
          }
        }
      }
      await setup(boot);
      await page.evaluate(() => { window.__paintCosts = []; });
      await page.waitForTimeout(900);
      out.costoCuadro = await page.evaluate(() => window.__paintCosts.map(n => +n.toFixed(2)));
    }
    await snapshot('inicio');
    if (timing) {
      await measureFrames();
      return out;
    }
    if (!baseline) {
      await tap(nav === 'a' ? '[data-nav-open="all"]' : '[data-nav-open="digital"]');
      await snapshot('indice');
      assert.deepEqual((await page.evaluate(() => {
        const r = document.querySelector('#display').getBoundingClientRect();
        return [r.width, r.height].map(n => Math.round(n * 10) / 10);
      })), opened.visor, 'el diálogo conserva el visor');
      await page.touchscreen.tap(width / 2, 20);
      assert.equal(await page.locator('.nav-dialog').evaluate(n => n.open), false);
    }
    // Las rutas verifican selección y eventos; los cuadros se miden aparte con el visor en vivo.
    await page.evaluate(() => pauseFrames(true));
    const from = key(boot.family, boot.variant);
    const stage = name => {
      console.error(mode + ' ' + piel + ' ' + width + ' · ' + name);
      checkpoint(name);
    };
    const deepest = inventory.looks.filter(l => l.family === 'CONSOLA').at(-1);
    const sources = baseline ? [boot] : [boot, deepest, inventory.looks.filter(l => l.separate).at(-1), inventory.looks.at(-1)];
    for (const camera of inventory.cameras) {
      if (quick && !camera.variant && !['DSI', 'PRENSA', 'CONSOLA', 'ESCANER'].includes(camera.family)) continue;
      await setup(boot, camera.group);
      const route = seq();
      const item = { desde: from, hacia: camera.family + (camera.variant ? ':' + camera.variant : ''), nombre: camera.nombre };
      try { await selectCamera(camera, route); }
      catch (error) {
        if (!baseline) throw error;
        item.alcanzable = false;
        item.error = error.message;
      }
      out.camaras.push({ ...item, ...route });
    }
    stage(out.camaras.length + ' rutas a cámaras y películas');
    for (const source of sources) {
      for (const target of inventory.looks) {
        if (quick && !['DSI', 'FILM', 'CONSOLA'].includes(target.family)) continue;
        await setup(source, baseline ? target.group : false);
        const route = seq();
        const routeItem = { desde: key(source.family, source.variant), hacia: key(target.family, target.variant), nombre: target.rotulo };
        try { await selectLook(target, route, baseline ? 'tecla' : 'normal'); }
        catch (error) {
          if (!baseline) throw error;
          routeItem.alcanzable = false;
          routeItem.error = error.message;
        }
        out.looks.push({ ...routeItem, ...route });
        if (baseline && interfaceSkin && !target.separate && inventory.looks.filter(l => l.family === target.family).length > 1) {
          await setup(source, target.group);
          const alternative = seq();
          const item = { desde: from, hacia: key(target.family, target.variant), nombre: target.rotulo, via: 'cajón de variantes' };
          try { await selectLook(target, alternative, 'cajon'); }
          catch (error) { item.alcanzable = false; item.error = error.message; }
          out.looks.push({ ...item, ...alternative });
        }
      }
    }
    stage(out.looks.length + ' rutas a looks');
    if (!baseline && deepest) {
      await setup(deepest);
      if (capture && width === 395) {
        await page.evaluate(() => pauseFrames(false));
        await page.waitForTimeout(200);
      }
      await tap(currentKey);
      await snapshot('variantes');
      await page.touchscreen.tap(width / 2, 20);
      await page.evaluate(() => pauseFrames(true));
    }
    for (const source of inventory.looks) {
      const siblings = inventory.looks.filter(v => v.family === source.family);
      if (quick && !(source === boot || source === deepest)) continue;
      for (const target of siblings) {
        if (source === target) continue;
        const kinds = baseline && interfaceSkin && !source.separate ? ['tecla', 'cajon'] : ['directo'];
        for (const kind of kinds) {
          await setup(source);
          const route = seq();
          const item = { desde: key(source.family, source.variant), hacia: key(target.family, target.variant), via: kind };
          try { await variant(target, route, kind); }
          catch (error) {
            if (!baseline) throw error;
            item.alcanzable = false;
            item.error = error.message;
            if (quick) console.error('ruta de fábrica', item.desde, item.hacia, kind, item.error);
          }
          out.variantes.push({ ...item, ...route });
        }
      }
      if (!baseline && siblings.length > 1) {
        for (const dir of [-1, 1]) {
          await setup(source);
          const target = siblings[(siblings.indexOf(source) + siblings.length + dir) % siblings.length];
          await gesturesBand(dir);
          await expectLook(target);
          assert.equal(await page.locator('.nav-dialog').evaluate(n => n.open), false, 'deslizar no abre variantes');
          out.adyacentes.push({ desde: key(source.family, source.variant), hacia: key(target.family, target.variant), toques: 0, deslizamientos: 1 });
        }
      }
    }
    stage(out.variantes.length + ' rutas entre variantes');
    await page.evaluate(() => pauseFrames(false));
    for (const [filter, label] of inventory.filters) {
      await setup(boot);
      const ida = seq(), regreso = seq();
      await reveal(filterKey(filter), '#deckGroups', 'x', ida);
      await tap(filterKey(filter), ida);
      await page.waitForFunction(f => flipShell.module() === f, filter);
      await tap(filterKey('cam'), regreso);
      await page.waitForFunction(() => flipShell.module() === 'cam');
      await expectLook(boot);
      out.filtros.push({ filtro: label, ida, regreso });
    }

    await setup(boot);
    const emptyRoll = seq();
    await tap('#deckGallery', emptyRoll);
    await page.waitForFunction(() => [...document.querySelectorAll('.flip-toast')].some(n => n.textContent.includes('Aquí aparecerán')));
    out.atajos.push({ hacia: 'carrete vacío (aviso)', ...emptyRoll });
    await tap('#deckShutter');
    await page.waitForFunction(() => document.querySelector('#deckGallery').classList.contains('has-shot'), null, { timeout: 15000 });
    for (const look of quick ? [boot, deepest] : inventory.looks) {
      await setup(look);
      for (const [name, selector] of [['Cuadro', '#gesCuadro'], ['Girar', '#deckFlip'], ['Ajustes', '#deckAdjust'], ['Carrete', '#deckGallery'], ['Favoritos', '.ges-estrella']]) {
        const route = seq();
        const before = await page.evaluate(({ name, selector }) => {
          if (name === 'Cuadro') return document.querySelector(selector)?.getAttribute('aria-label');
          if (name === 'Girar') return facingMode;
          if (name === 'Ajustes') return camEditOpen;
          return document.querySelector(selector)?.getAttribute('aria-pressed');
        }, { name, selector });
        if (await page.locator(selector).isDisabled()) {
          out.mandosPorLook.push({ look: key(look.family, look.variant), mando: name, disponible: false });
          continue;
        }
        try {
          if (name === 'Girar') await page.waitForFunction(() => !cameraRequest);
          await tap(selector, route);
          if (name === 'Cuadro') {
            await page.waitForFunction(prior => document.querySelector('#gesCuadro').getAttribute('aria-label') !== prior, before);
            // Repone la relación de aspecto inicial sin contar los toques de preparación.
            for (let n = 0; n < 12 && await page.locator(selector).getAttribute('aria-label') !== before; n++) await tap(selector);
          }
          if (name === 'Girar') await page.waitForFunction(prior => facingMode !== prior, before);
          if (name === 'Ajustes') {
            await page.waitForFunction(prior => camEditOpen !== prior, before);
            // La consola puede tapar AJUSTES. Cerrarla es preparación para la siguiente medición.
            await page.evaluate(() => _toggleCamEdit(false));
          }
          if (name === 'Carrete') {
            await page.waitForFunction(() => document.querySelector('#shellViewer').classList.contains('is-open'));
            await tap('#viewerClose');
          }
          if (name === 'Favoritos') {
            await page.waitForFunction(prior => document.querySelector('.ges-estrella').getAttribute('aria-pressed') !== prior, before);
            await tap(selector);
          }
        } catch (error) {
          out.mandosPorLook.push({ look: key(look.family, look.variant), mando: name, alcanzable: false, error: error.message, ...route });
          await page.evaluate(() => {
            if (camEditOpen) _toggleCamEdit(false);
            if (document.querySelector('#shellViewer').classList.contains('is-open')) flipShell.openViewer(false);
          });
          continue;
        }
        out.mandosPorLook.push({ look: key(look.family, look.variant), mando: name, ...route });
      }
    }
    stage(out.mandosPorLook.length + ' rutas a mandos');
    await setup(boot);
    const favorite = seq();
    try {
      // El acceso parte de un favorito ya guardado. Marcarlo con la estrella se mide arriba.
      const id = await page.evaluate(() => {
        flipFavoritos.marcar(true);
        return flipFavoritos.actual()?.id;
      });
      assert.ok(id, 'favorito para preparar el arranque');
      await setup(deepest);
      await tap('#gesTira [data-fav=' + JSON.stringify(id) + ']', favorite);
      await expectLook(boot);
      out.atajos.push({ hacia: 'favorito', ...favorite });
    } catch (error) {
      out.atajos.push({ hacia: 'favorito', alcanzable: false, error: error.message, ...favorite });
    }
    if (!baseline) {
      await setup(boot);
      await setup(deepest);
      const previous = seq();
      await tap('[data-nav-previous]', previous);
      await expectLook(boot);
      out.atajos.push({ hacia: 'cámara anterior', ...previous });
      const targets = await page.evaluate(() => {
        const all = [...document.querySelectorAll('.nav-rail button,.nav-dialog[open] button')];
        return all.filter(n => n.getClientRects().length).filter(n => {
          const r = n.getBoundingClientRect();
          return r.width < 44 || r.height < 44 || !((n.getAttribute('aria-label') || n.textContent).trim());
        }).map(n => n.textContent);
      });
      assert.deepEqual(targets, [], 'cajas de toque y nombres');
    }
    if (baseline) {
      const summary = await page.evaluate(() => Object.fromEntries(['film', 'digital', 'custom'].map(g => [g, document.querySelectorAll('#deckLooks [data-group="' + g + '"]').length])));
      out.inventario = summary;
    }
    console.error(mode + ' ' + piel + ' ' + width + ' listo, ' + out.looks.length + ' rutas a looks, ' + out.variantes.length + ' entre variantes');
    return out;
  } catch (error) {
    if (out && checkpointPath) {
      const file = path.join(checkpointPath, [ENGINE, mode, piel, width, 'error'].join('-') + '.json');
      fs.mkdirSync(checkpointPath, { recursive: true });
      fs.writeFileSync(file, JSON.stringify({ ...out, error: error.message }));
    }
    throw error;
  } finally {
    await context.close();
  }
}

function violations(out, prior) {
  if (out.nav === 'base') return [];
  const problems = [];
  for (const [list, t, d, rule] of [[out.variantes, 2, 0, 'C1'], [out.camaras, 2, 1, 'C2'], [out.looks, 3, 1, 'C3'], [out.atajos, 1, 0, 'C2']]) {
    for (const route of list) {
      if (route.alcanzable === false || route.toques > t || route.deslizamientos > d) problems.push({ regla: rule, ...route });
    }
  }
  if (out.mandos > Math.min(31, prior?.mandos ?? 31) || (prior && out.visor.some((n, i) => n + .25 < prior.visor[i]))) {
    problems.push({ regla: 'C4', antes: prior && [prior.mandos, prior.visor], despues: [out.mandos, out.visor] });
  }
  return problems;
}

(async () => {
  assert.ok(sizes.length && skins.length);
  assert.ok(modes.every(mode => ['base', 'a', 'b', 'default'].includes(mode)));
  const browser = await launch();
  const failures = [];
  try {
    for (const [w, h] of sizes) for (const piel of skins) {
      let baseline;
      for (const mode of modes) {
        let result;
        try {
          result = await probe(browser, mode, piel, w, h);
          if (mode === 'base') baseline = result;
          result.incumplimientos = violations(result, baseline);
          if (mode === 'default' && result.nav === 'base') result.incumplimientos.push({ regla: 'C8', problema: 'La navegación de fábrica aún no está integrada' });
          if (result.incumplimientos.length) failures.push(...result.incumplimientos.map(f => ({ modo: mode, piel, pantalla: w, ...f })));
          console.log(JSON.stringify(result));
        } catch (error) {
          failures.push({ modo: mode, piel, pantalla: w, error: error.message });
          console.error(mode, piel, w, error.stack);
        }
      }
    }
  } finally { await browser.close(); }
  console.error(failures.length ? 'FAIL · distancias · ' + failures.length + ' incidencias' : 'PASS · distancias');
  if (failures.length) process.exitCode = 1;
})().catch(error => { console.error(error); process.exitCode = 1; });
