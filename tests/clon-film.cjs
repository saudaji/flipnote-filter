// CLON: igualdad con la versión publicada, física, transporte y captura.
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { readFileSync } = require('node:fs');
const { createHash } = require('node:crypto');
const { launch, openFlip, ENGINE } = require('./lib/harness.cjs');
const sceneCamera = { scene: 'roomLit', w: 640, h: 480, fps: 30, rango: true, interior: true, fotoMs: 95 };
// «Antes»: la última versión publicada SIN el revelado de FILM en los clones (v139). Contra ella se compara
// que de fábrica nada cambió y que un FLIP viejo no se rompe con un look tratado. No puede ser origin/main:
// desde v140 lo publicado ya trae la función.

async function opened(browser, opts = {}) {
  // (lee motores por su global, sin pasar por la interfaz: los pide ya cargados)
  const r = await openFlip(browser, { todoCargado: true, boot: false, sceneCamera, context: {
    serviceWorkers: 'block', viewport: { width: 395, height: 821 }, ...opts.context,
  }, ...opts });
  await r.page.addScriptTag({ path: path.join(__dirname, 'lib', 'clon-refs.js') });
  return r;
}

function published(browser) {
  return { async newContext(opts) {
    const context = await browser.newContext({ ...opts, serviceWorkers: 'block' });
    const source = readFileSync(path.join(__dirname, 'lib', 'clon-v139.js'));
    assert.equal(createHash('sha256').update(source).digest('hex'),
      '7e68c3d3b72c51e20d6034dadd64a9f9f8b634511fe2cff10ac33e6e5a6c9962', 'el motor archivado es el publicado en v139');
    await context.route('**/clon.js', route => route.fulfill({contentType:'text/javascript',body:source}));
    await context.route('**/clon-film.js', route => route.fulfill({contentType:'text/javascript',body:''}));
    return context;
  } };
}

async function factory(looks) {
  const src = clonRefs.clean(256), W = 320, H = 240, out = document.createElement('canvas');
  out.width = W; out.height = H;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  const width = 16, height = 16, seq = 1, faces = [[.33, .22, .58, .45, 1]];
  const data = Float32Array.from({ length: width * height }, (_, i) => +(i % width > 3 && i % width < 11 && (i >> 4) > 2));
  window.rolloFijo = { width, height, seq, faces, data };
  const saved = { ...flipSilhouette }, clock = performance.now.bind(performance);
  Object.assign(flipSilhouette, { start() {}, push() {}, latest: () => window.rolloFijo, status: () => ({ phase: 'ready' }) });
  let ms = 3300;
  performance.now = () => ms;
  const sha = async () => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',
    ctx.getImageData(0, 0, W, H).data)), x => x.toString(16).padStart(2, '0')).join('').slice(0, 16);
  const results = [];
  try {
    for (const input of looks) {
      const look = flipClon.keep(input);
      flipClon.use(look.id);
      ms += 3300;
      const cases = [];
      for (const route of [{ path: 'preview' }, { path: 'capture' }, { path: 'capture', motion: true }]) {
        if (!renderClon(src, src.width, src.height, ctx, true, look.id, route)) throw Error('CLON sin gráfica');
        cases.push(await sha());
      }
      results.push({ cases, limited: look.limited, figure: flipClon.state().figure });
    }
  } finally { performance.now = clock; Object.assign(flipSilhouette, saved); }
  return results;
}

function physical() {
  const W = 320, H = 240, out = document.createElement('canvas'), src = document.createElement('canvas'), bright = document.createElement('canvas');
  for (const c of [out, src, bright]) { c.width = W; c.height = H; }
  const ctx = src.getContext('2d'), bc = bright.getContext('2d'), dst = out.getContext('2d', { willReadFrequently: true });
  const look = flipClon.current(), paperWhite = [1, 1, 1];
  Object.assign(look, { tone: 0, sat: 1, grain: { amount: 0 }, rampMix: 0, back: 0, ground: null,
    mean: [0, 0], byLight: 0, ot: null, figure: false, limited: false, edge: 0, vignette: 0, soft: 0, glow: null, clarity: null });
  const gray = v => 'rgb(' + v + ',' + v + ',' + v + ')';
  function row(cols, target = ctx) {
    cols.forEach((v, i) => { target.fillStyle = typeof v === 'string' ? v : gray(v); target.fillRect(i * W / cols.length, 0, W / cols.length + 1, H); });
  }
  const encode = v => Math.round(Math.max(0, Math.min(1, v)) ** (1 / 2.2) * 255);
  const srgb = v => v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055;
  const lin = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
  const clock = performance.now.bind(performance);
  let ms = 9900;
  function paint(input = src, options = {}) {
    if (!renderClon(input, W, H, dst, false, look.id, { path: 'capture', ...options })) throw Error('CLON no pintó');
    return dst.getImageData(0, 0, W, H).data;
  }
  const points = (data, n, y = 120) => Array.from({ length: n }, (_, i) => {
    const p = (W * y + Math.floor((i + .5) * W / n)) * 4;
    return Array.from(data.slice(p, p + 3));
  });
  const diff = (a, b) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;
  function set(values) { flipClonFilm.set(look, { ...Object.fromEntries(Object.keys(look.film || {}).map(k => [k, undefined])), ...values }); }
  const ordinary = [30, 64, 103, 136, 168, 183];
  performance.now = () => ms;
  try {
    row(ordinary); row(ordinary.map(v => encode(2 * (v / 255) ** 2.2)), bc);
    set({}); paint();
    set({ ev: 1 }); const ev = paint();
    set({}); const inputEV = paint(bright);
    row(ordinary.map(v => encode(.5 * (v / 255) ** 2.2)), bc);
    const lut = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2.2);
    const corrected = paint(bright, { hdr: { dark: bright, gainDark: 2, lut } });
    const showSource = paint();
    const probe = new Uint8ClampedArray([64, 64, 64, 255]);
    flipClonFilm.compensateProbe(probe, { camEv: -1, crf: lut });
    row([134, 156, 178, 200, 222, 238]);
    set({ ev: 2 }); const clipped = points(paint(), 6).map(p => p[0]);
    set({ ev: 2, luces: 10 }); const detailed = points(paint(), 6).map(p => p[0]);

    row([66, 66, 66, 66, 66, 66]);
    ctx.fillStyle = '#e0e0e0'; ctx.fillRect(79, 31, 48, 50);
    ctx.fillStyle = '#a7a7a7'; ctx.fillRect(185, 179, 79, 34);
    const energy = d => d.reduce((n, v, i) => n + (i % 4 === 0 ? (v / 255) ** 2.2 : 0), 0);
    const pixel = (d, x, y) => d[4 * (y * W + x)];
    set({}); const clean = paint();
    set({ resplandor: 7 }); const glow = paint();
    set({ difusion: 8 }); const soft = paint();
    const steps = [{}, { resplandor: 7 }, { difusion: 8 }, { cyan: 9 }, { resplandor: 7, copy: -1 }, {}];
    const sequential = [];
    for (let repeat = 0; repeat < 3; repeat++) {
      for (const adjust of steps) { set(adjust); sequential.push(paint().reduce((h, x) => (Math.imul(h, 31) + x) | 0, 19)); }
    }

    row(['#ef1b1b', '#18def0', '#83365a', '#808080', '#d0d0d0', '#38485a']);
    set({}); const base = points(paint(), 6);
    set({ cyan: 1 }); const plus = points(paint(), 6);
    set({ cyan: -1 }); const minus = points(paint(), 6);
    set({ cyan: 20 }); const head = points(paint(), 6);
    set({ light: 1 }); const tungsten = points(paint(), 6);
    const maxStep = p => Math.max(...p.flatMap((v, i) => v.map((x, c) => Math.abs(x - base[i][c]))));

    // El negativo monocromo comparte exactamente la cuña y el virado de FILM.
    look.palette = [[0, 0, 0], [1, 0, 0]];
    row(['#cd5741', '#345dce', '#909090']);
    set({}); const unfiltered = points(paint(), 3);
    set({ filter: 3 }); const filtered = points(paint(), 3);
    const film = flipFilm.physics.prepare('BNCLASICO400'), plain = flipFilm.physics.monoPrint(film, 1, 0);
    const pencil = [40, 70, 95, 127, 156, 197, 224, 241];
    row(pencil); set({});
    const neutral = points(paint(), pencil.length);
    set({ paper: 2, toner: 1 }); ms += 4000;
    const print = flipFilm.physics.monoPrint(film, flipFilm.physics.PAPERS[2].grade, 1);
    const table = flipClonFilm._monochrome(flipFilm.physics.PAPERS[2].grade, 1);
    const tableErrors = [];
    const treated = points(paint(), pencil.length), maxErrors = neutral.map(([code], i) => {
      let lo = 0, hi = 1;
      const wanted = lin(code / 255);
      for (let k = 0; k < 24; k++) {
        const n = (lo + hi) / 2;
        if (plain.print(paperWhite.map(x => x * n))[0] < wanted) lo = n;
        else hi = n;
      }
      const want = print.print(paperWhite.map(x => x * (lo + hi) / 2)).map(v => Math.round(255 * srgb(Math.max(0, Math.min(1, v)))));
      tableErrors.push(Math.max(...want.map((v, c) => Math.abs(v - table[code * 4 + c]))));
      return Math.max(...want.map((v, c) => Math.abs(v - treated[i][c])));
    });
    const texture = flipTexturas.sobre;
    let texturePixel, textureCalls = 0;
    try {
      flipTexturas.sobre = (target, detail, w, h) => {
        textureCalls++;
        target.fillStyle = '#979797'; target.fillRect(0, 0, w, h / 2);
      };
      look.textura = { id: 123, lado: .25, fuerza: .6 };
      texturePixel = points(paint(), 1, 30)[0];
    } finally { delete look.textura; flipTexturas.sobre = texture; }
    return { ev: diff(ev, inputEV), cameraGain: diff(corrected, showSource),
      meterGain: Math.abs(probe[0] - encode(2 * (64 / 255) ** 2.2)), clipped, detailed,
      glow: energy(glow) / energy(clean), soft: energy(soft) / energy(clean),
      orientation: [pixel(glow, 75, 48), pixel(glow, 75, H - 48), pixel(clean, 75, 48)],
      sequence: sequential, neon: [maxStep(plus), maxStep(minus)], head: [base[3], head[3]],
      light: [base[3], tungsten[3]], filter: [unfiltered, filtered], grayErrors: maxErrors, tableErrors,
      texture: { texturePixel, textureCalls, expected: Array.from(table.slice(151 * 4, 151 * 4 + 3)) } };
  } finally { performance.now = clock; set({}); }
}

async function routes(page) {
  const active = await page.evaluate(() => {
    const l = flipClon.keep(flipClon.learn(clonRefs.clean(256)));
    flipClon.use(l.id);
    flipClonFilm.set(l, { ev: -2 });
    _toggleCamEdit(true);
    return l.id;
  });
  await page.waitForFunction(() => flipConsole.state().knobs.some(k => k.id === 'filmEv'));
  const consoleState = await page.evaluate(() => ({
    ids: flipConsole.state().knobs.map(k => k.id), lut: document.getElementById('filmLut').hidden,
    ev: document.getElementById('vFilmEv').textContent,
  }));
  assert.ok(consoleState.lut && consoleState.ev === '-2');
  for (const k of ['filmPush', 'filmFormat', 'filmGrain']) assert.ok(!consoleState.ids.includes(k));
  const flat = await page.evaluate(() => {
    flipClon.use(flipClon.looks().find(l => l.limited).id);
    const hidden = id => document.getElementById(id).closest('.film-ctrl-row').hidden;
    return [hidden('filmEv'), hidden('filmResplandor'), hidden('filmCyan'), hidden('filmPaper'), hidden('filmToner')];
  });
  assert.deepEqual(flat, [false, false, true, true, true]);
  await page.evaluate(id => flipClon.use(id), active);
  const panels = await page.evaluate(() => {
    const canvas = document.createElement('canvas'), src = clonRefs.clean(256);
    canvas.width = 240; canvas.height = 180;
    const ctx = canvas.getContext('2d', { willReadFrequently: true }), l = flipClon.current();
    const time = performance.now.bind(performance);
    performance.now = () => 500000;
    const measure = () => ctx.getImageData(0, 0, canvas.width, canvas.height).data.reduce((sum, x) => sum + x, 0);
    try {
      _renderCamEngineFrame(src, src.width, src.height, ctx, false, { family: 'CLON', variant: l.id, path: 'capture' });
      const cam = measure();
      _estudioPasoCam(src, ctx, { family: 'CLON', variant: l.id }, null, 500000, {});
      return [cam, measure()];
    } finally { performance.now = time; }
  });
  assert.equal(panels[0], panels[1], 'ESTUDIO y CÁMARA pintan el mismo revelado');

  await page.evaluate(() => {
    _toggleCamEdit(false);
    const mk = (x, dx) => {
      const p = new Float32Array(42);
      for (let i = 0; i < 21; i++) { p[2*i] = x; p[2*i+1] = .7; }
      p[0] = x; p[1] = .87; p[18] = x; p[19] = .67;
      p[4] = p[10] = x; p[5] = p[11] = .65;
      p[8] = x + dx; p[9] = .65; p[16] = x; p[17] = .30;
      p[24] = p[32] = x; p[25] = p[33] = .77;
      return p;
    };
    const fixed = [mk(.25, .08), mk(.75, -.08)];
    flipPortal.use(() => fixed);
    flipPortal.tune({ dwell: false });
    window.portalClon = {};
    window.renderCamOriginal = _renderCamEngineFrame;
    _renderCamEngineFrame = (source, sw, sh, target, mirror, opts) => {
      const result = window.renderCamOriginal(source, sw, sh, target, mirror, opts);
      if (flipPortal.active && opts.family === 'CLON') {
        const key = flipClon.current().film?.ev || 0;
        if (!(key in window.portalClon)) {
          const c = document.createElement('canvas'); c.width = c.height = 12;
          const ctx = c.getContext('2d');
          ctx.drawImage(target.canvas, 0, 0, 12, 12);
          const rgba = ctx.getImageData(0, 0, 12, 12).data;
          const mean = rgba.reduce((sum, v, i) => sum + (i % 4 === 3 ? 0 : v), 0) / (12 * 12 * 3);
          window.portalClon[key] = { id: opts.variant, mean };
        }
      }
      return result;
    };
    flipPortal.enter();
  });
  await page.waitForFunction(() => !!window.portalClon[-2], null, { timeout: 9000 });
  await page.evaluate(() => flipClonFilm.set(flipClon.current(), { ev: 0 }));
  await page.waitForFunction(() => !!window.portalClon[0], null, { timeout: 9000 });
  const portal = await page.evaluate(() => {
    const got = window.portalClon;
    flipPortal.exit(); _renderCamEngineFrame = window.renderCamOriginal;
    return got;
  });
  assert.deepEqual([portal[-2].id, portal[0].id], [active, active]);
  assert.ok(portal[0].mean > portal[-2].mean + 8, JSON.stringify(portal));

  const file = await page.evaluate(() => clonRefs.clean(256).toDataURL('image/png').split(',')[1]);
  const capture = page.waitForEvent('download');
  await page.locator('#filmFilePicker').setInputFiles({ name: 'muestra.png', mimeType: 'image/png', buffer: Buffer.from(file, 'base64') });
  const image = await capture;
  assert.match(image.suggestedFilename(), /\.jpg$/);
  assert.equal(await image.failure(), null);
}

async function frameCost(page, adjustable) {
  return page.evaluate(adjustable => {
    const src = clonRefs.clean(384), look = flipClon.keep(flipClon.learn(src));
    flipClon.use(look.id);
    const out = document.createElement('canvas');
    out.width = 800; out.height = 600;
    const ctx = out.getContext('2d', { willReadFrequently: true });
    const controls = { fabrica: {}, ev: { ev: 1 }, luces: { luces: 7 }, resplandor: { resplandor: 7 },
      difusion: { difusion: 7 }, luz: { light: 1 }, filtro: { filter: 1 }, papel: { paper: 2 }, virado: { toner: 1 },
      cian: { cyan: 20 }, magenta: { magenta: 20 }, amarillo: { yellow: 20 }, copia: { copy: 1 } };
    const values = {};
    for (const [name, patch] of Object.entries(controls)) {
      if (!adjustable && name !== 'fabrica') break;
      if (adjustable) flipClonFilm.set(look, { ...Object.fromEntries(Object.keys(look.film || {}).map(k => [k, undefined])), ...patch });
      const original = look.palette;
      if (name === 'filtro') look.palette = [[0, 0, 0], [1, 0, 0]];
      const frame = () => {
        renderClon(src, src.width, src.height, ctx, false, look.id, { path: 'preview' });
        ctx.getImageData(400, 300, 1, 1);
      };
      const cold = performance.now(); frame(); const startup = performance.now() - cold;
      for (let i = 0; i < 4; i++) frame();
      const sample = [];
      for (let i = 0; i < 18; i++) { const t = performance.now(); frame(); sample.push(performance.now() - t); }
      sample.sort((a, b) => a - b);
      values[name] = [+(sample[8] + sample[9]).toFixed(2) / 2, +sample[16].toFixed(2), +startup.toFixed(2)];
      look.palette = original;
    }
    return values;
  }, adjustable);
}

(async () => {
  const browser = await launch();
  try {
    const now = await opened(browser), old = await opened(published(browser));
    const { page } = now;
    // Generar los looks guardados con el aprendiz publicado, incluido su esquema original.
    const looks = await old.page.evaluate(() => ['clean', 'dots', 'silueta'].map(kind => {
      const l = flipClon.learn(clonRefs[kind](384));
      if (kind === 'silueta') l.figure = true;
      return l;
    }));
    assert.equal(looks[0].limited, false);
    assert.equal(looks[1].limited, true);
    const actual = await page.evaluate(factory, looks), previous = await old.page.evaluate(factory, looks);
    assert.deepEqual(actual.map(row => row.cases), previous.map(row => row.cases));
    assert.ok(actual[2].figure?.cut && previous[2].figure?.cut);
    console.log('✓ Fábrica idéntica a la versión anterior (v139) en visor, foto y cuadro de video · continuo, tintas y FIGURA');

    await page.evaluate(() => flipClon.use(flipClon.looks()[0].id));
    const physics = await page.evaluate(physical);
    console.log('FÍSICA ' + JSON.stringify(physics));
    assert.ok(physics.ev < 1.5);
    assert.ok(physics.cameraGain < 1.5 && physics.meterGain <= 1);
    assert.ok(new Set(physics.detailed).size > new Set(physics.clipped).size);
    assert.ok(Math.abs(physics.glow - 1) < .055 && Math.abs(physics.soft - 1) < .055);
    assert.ok(physics.orientation[0] > physics.orientation[1] && physics.orientation[0] > physics.orientation[2]);
    assert.deepEqual(physics.sequence.slice(0, 6), physics.sequence.slice(6, 12));
    assert.deepEqual(physics.sequence.slice(0, 6), physics.sequence.slice(12, 18));
    assert.equal(physics.sequence[0], physics.sequence[5]);
    assert.ok(Math.max(...physics.neon) <= 5);
    assert.ok(physics.head[1][0] > physics.head[0][0]);
    assert.notDeepEqual(physics.light[0], physics.light[1]);
    assert.ok(physics.filter[1][0][0] > physics.filter[0][0][0] && physics.filter[1][1][2] < physics.filter[0][1][2]);
    assert.deepEqual(physics.filter[1][2], physics.filter[0][2]);
    assert.ok(Math.max(...physics.grayErrors) <= 1);
    assert.ok(physics.tableErrors.every(e => e === 0));
    assert.deepEqual(physics.texture.texturePixel, physics.texture.expected);
    assert.equal(physics.texture.textureCalls, 1);
    const alternating = await page.evaluate(() => {
      const src = clonRefs.clean(384), chosen = flipClon.keep(flipClon.learn(src));
      const out = document.createElement('canvas'); out.width = 320; out.height = 240;
      const ctx = out.getContext('2d', { willReadFrequently: true }), t = performance.now.bind(performance);
      performance.now = () => 25000;
      const rows = [];
      try {
        for (let i = 0; i < 10; i++) {
          flipClonFilm.set(chosen, { resplandor: i % 2 ? 7 : 0, difusion: i % 2 ? 8 : 0, cyan: i % 2 ? 8 : 0 });
          renderClon(src, src.width, src.height, ctx, false, chosen.id, { path: 'capture' });
          rows.push(ctx.getImageData(0, 0, 320, 240).data.reduce((h, x) => (Math.imul(h, 31) + x) | 0, 19));
        }
      } finally {
        flipClonFilm.set(chosen, { resplandor: 0, difusion: 0, cyan: 0 });
        performance.now = t;
      }
      return { rows, transport: !!chosen.ot };
    });
    assert.ok(alternating.transport && alternating.rows[0] !== alternating.rows[1]);
    assert.deepEqual(alternating.rows, Array.from({ length: 10 }, (_, i) => alternating.rows[i % 2]));
    console.log('✓ EV antes del fotómetro del clon · hombro, óptica, cabezal y cuña · 18 cuadros alternados');

    const archive = await page.evaluate(() => {
      const learned = flipClon.learn(clonRefs.clean(384));
      const look = flipClon.keep(flipClon.pass.unpack(flipClon.pass.pack(learned)));
      flipClon.use(look.id); flipClon.fav(look.id, true);
      const bare = flipClon.pass.pack(look, true), before = localStorage.getItem('flip.film');
      const input = document.getElementById('filmEv');
      input.value = '3'; input.dispatchEvent(new Event('input', { bubbles: true }));
      const one = flipClon.pass.pack(look, true), link = flipClon.pass.link(look.id);
      const qr = flipClon.pass.qrText(look.id);
      const all = { ev: -1, luces: 4, resplandor: 5, difusion: 6, paper: 2, filter: 1, toner: 1, light: 1, cyan: 7, magenta: -8, yellow: 9, copy: -1 };
      flipClonFilm.set(look, all);
      const packed = flipClon.pass.pack(look, true);
      const max = [packed.length - bare.length, flipClon.pass.unpack(packed).film];
      if (flipClon.pass.unpack(packed.subarray(0, -1))) throw Error('Aceptó un enlace truncado');
      for (const key of Object.keys(all)) all[key] = undefined;
      flipClonFilm.set(look, { ...all, ev: 1 });
      const look2 = flipClon.arrive(link);
      const changed = structuredClone(look);
      flipClonFilm.set(changed, { ev: -1 });
      const other = flipClon.keep(changed);
      const src = clonRefs.clean(256), out = document.createElement('canvas'); out.width = out.height = 144;
      flipClon._render(look, src, out);
      return { one: one.length - bare.length, version: one[0], max,
        fav: look2.fav, same: look2.id === look.id, ids: [look.id, other.id],
        untouched: before === localStorage.getItem('flip.film'), linkHash: new URL(link).hash, qrHash: new URL(qr).hash,
        packed: Array.from(flipClon.pass.pack(look, true)), image: out.toDataURL(),
        snapshot: flipClon.looks().filter(l => l.film).map(l => l.film.ev).sort() };
    });
    assert.deepEqual([archive.one, archive.version, archive.max[0]], [3, 3, 14]);
    assert.ok(archive.fav && archive.same && archive.untouched);
    assert.equal(archive.max[1].magenta, -8);
    assert.notEqual(...archive.ids);
    const before = await old.page.evaluate(() => flipClon.looks().length);
    assert.equal(await old.page.evaluate(hash => flipClon.arrive(hash), archive.linkHash), null);
    await old.page.evaluate(hash => { location.hash = hash; }, archive.linkHash);
    await old.page.waitForFunction(() => !location.hash);
    assert.equal(await old.page.evaluate(() => flipClon.looks().length), before);

    const incoming = await opened(browser);
    const roundTrip = await incoming.page.evaluate(({ linkHash, qrHash, packed, image }) => {
      const imported = flipClon.arrive(linkHash), qr = flipClon.arrive(qrHash);
      const src = clonRefs.clean(256), out = document.createElement('canvas'); out.width = out.height = 144;
      flipClon._render(imported, src, out);
      return { gear: imported?.film, dedup: qr?.id === imported?.id,
        identical: String(flipClon.pass.pack(imported, true)) === String(packed), image: out.toDataURL() === image };
    }, archive);
    assert.deepEqual(roundTrip, { gear: { ev: 1 }, dedup: true, identical: true, image: true });
    const bundle = await page.evaluate(async () => {
      const { archivo, cerrar } = await flipMudanza.guardar();
      try {
        return await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result.split(',')[1]);
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(archivo);
        });
      } finally { await cerrar(); }
    });
    const merges = await incoming.page.evaluate(async base64 => {
      const blob = new Blob([Uint8Array.from(atob(base64), c => c.charCodeAt(0))]);
      await flipMudanza.abrir(blob);
      const treated = () => JSON.parse(localStorage.getItem('flip.clon')).filter(l => l.film).map(l => l.film.ev).sort();
      const once = treated();
      await flipMudanza.abrir(blob);
      const twice = treated();
      return { once, twice };
    }, bundle);
    assert.deepEqual(merges, { once: archive.snapshot, twice: archive.snapshot });
    console.log('✓ v3 +3/+14 bytes · enlace, QR y favorito · rechazo limpio en v139 · respaldo y fusión conservan las copias');

    await page.locator('#btnSplashOriginal').click();
    await page.waitForFunction(() => vid.videoWidth > 0);
    await page.evaluate(() => {
      flipClon.use(flipClon.looks().find(l => !l.limited).id);
      flipCaptura.set({ proteger: true });
    });
    await page.waitForFunction(() => flipCaptura.state().appliedEv < -.25, null, { timeout: 15000 });
    const light = await page.evaluate(async () => {
      const oldTrack = stream.getVideoTracks()[0], before = flipCaptura.state().appliedEv;
      const bracket = flipCaptura.wantsBracket(), still = await cameraPhoto();
      const shot = flipPhotoInfo(), lowered = oldTrack.getSettings().exposureCompensation;
      _setCamFamily('DSI');
      return { before, bracket, still: !!still, lowered, shot };
    });
    assert.ok(light.before < -.25 && light.lowered < 0 && light.bracket && light.still, JSON.stringify(light));
    await page.waitForFunction(() => stream.getVideoTracks()[0].getSettings().exposureCompensation === 0);
    assert.equal(await page.evaluate(() => stream.getVideoTracks()[0].getSettings().exposureMode), 'continuous');
    console.log('✓ PROTEGER compensa con CLON y restaura exposición continua y EV 0 al salir · ' + light.shot.from);
    await routes(page);
    console.log('✓ consola compartida, PORTAL, ESTUDIO y lote ARCHIVOS');

    // Los cuatro papeles de un look de color, también la copia de proyección (el cuarto), en visor y en foto.
    const papers = await page.evaluate(() => {
      const src = clonRefs.clean(384), look = flipClon.keep(flipClon.learn(src));
      flipClon.use(look.id);
      const out = document.createElement('canvas');
      out.width = src.width; out.height = src.height;
      const ctx = out.getContext('2d', { willReadFrequently: true });
      const mean = route => {
        ctx.clearRect(0, 0, out.width, out.height);
        const painted = renderClon(src, src.width, src.height, ctx, false, look.id, { path: route });
        const d = ctx.getImageData(0, 0, out.width, out.height).data, sum = [0, 0, 0];
        for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) sum[c] += d[i + c];
        return { painted: !!painted, rgb: sum.map(v => +(v / (d.length / 4)).toFixed(2)) };
      };
      const result = flipFilmPhysics.PAPERS.map((grade, paper) => {
        flipClonFilm.set(look, { paper });
        return { name: grade.name, cine: !!grade.cine, preview: mean('preview'), capture: mean('capture') };
      });
      flipClonFilm.set(look, { paper: 1 });
      return result;
    });
    console.log('PAPELES ' + JSON.stringify(papers.map(p => [p.name, p.preview.rgb, p.capture.rgb])));
    assert.equal(papers.length, 4);
    assert.ok(papers.some(p => p.cine), 'hay una copia de proyección entre los papeles');
    for (const p of papers) {
      assert.ok(p.preview.painted && p.capture.painted, p.name + ' pinta en visor y en foto');
      for (const v of [...p.preview.rgb, ...p.capture.rgb]) assert.ok(v > 8 && v < 247, p.name + ' no sale negro ni quemado');
    }
    const normal = papers[1], cine = papers.find(p => p.cine);
    assert.ok(cine.capture.rgb.some((v, c) => Math.abs(v - normal.capture.rgb[c]) > .5), 'la copia de proyección no es la de papel normal');
    console.log('✓ Los cuatro papeles de un look de color pintan en visor y en foto, también la copia de proyección');

    if (process.argv.includes('--medir')) console.log('COSTO [mediana, p95, primer cuadro] '
      + JSON.stringify({ base: await frameCost(old.page, false), tratado: await frameCost(page, true) }));
    assert.deepEqual(now.errors, []);
    assert.deepEqual(old.errors, []);
    assert.deepEqual(incoming.errors, []);
    console.log('CLON FILM PASS · ' + ENGINE);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
