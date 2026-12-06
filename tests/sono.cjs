// SONO y WMP: el oído en octavas y los dos visualizadores en la gráfica (docs/sono.js). Con sonido
// sintético dentro de la página (tonos puros y una «música» de sierra, triángulo y ruido con golpes)
// se comprueba con números:
//   · OÍDO: un barrido de 40 a 8000 Hz cae en la banda que le toca: la posición del pico sigue al
//     logaritmo de la frecuencia (R² ≥ 0,995 en el análisis, ≥ 0,99 en la barra más alta de FIRE) y los
//     graves de 20 a 250 Hz ocupan una cuarta parte de las bandas o más (antes, 11 de 256);
//   · WMP en la gráfica: ninguna visualización crea degradados ni sombras de lienzo por cuadro, pinta a
//     su ritmo y la estela se apaga hasta el fondo (sin velo: lo que queda tras la música es el fondo);
//   · SONO reacciona al espectro: el mismo nivel y el mismo tono dominante con otro espectro (un tono
//     solo contra un acorde) ya no da el mismo cuadro;
//   · el trazo X-Y: un tono dibuja un círculo redondo (de 60 Hz a 6 kHz) de radio proporcional a su
//     amplitud, y el campo lo lleva en tinta;
//   · TONO: con el giro a 120° la foto sale girada, igual que drawHued sobre la misma imagen sin girar,
//     la pantalla no lo gira dos veces y el video sale como la foto;
//   · sin gráfica (respaldo en el procesador) los dos siguen pintando y la foto también sale girada.
//   FLIP_URL=http://127.0.0.1:8760 node tests/sono.cjs [--shots carpeta]
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launch, openFlip, ENGINE } = require('./lib/harness.cjs');

const at = process.argv.indexOf('--shots');
const shots = at >= 0 ? path.resolve(process.argv[at + 1]) : '';
if (shots) fs.mkdirSync(shots, { recursive: true });
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));

// Dentro de la página: el sonido de prueba y unas cuantas medidas.
function kit() {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const an = ctx.createAnalyser(); an.fftSize = 2048; an.smoothingTimeConstant = 0.75;
  const music = ctx.createGain(); music.gain.value = 0; music.connect(an);
  const add = (type, f, g) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; const k = ctx.createGain(); k.gain.value = g; o.connect(k).connect(music); o.start(); };
  add('sawtooth', 55, 0.35); add('triangle', 220, 0.25); add('square', 660, 0.08); add('sine', 1760, 0.06);
  const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
  let s = 12345;
  for (let i = 0; i < len; i++) { s = (Math.imul(s, 1103515245) + 12345) >>> 0; d[i] = ((s / 4294967296) * 2 - 1) * 0.25 * ((i % (ctx.sampleRate / 2)) < ctx.sampleRate * 0.06 ? 1 : 0.15); }
  const noise = ctx.createBufferSource(); noise.buffer = buf; noise.loop = true; noise.connect(music); noise.start();
  const tone = (f) => { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f; const g = ctx.createGain(); g.gain.value = 0; o.connect(g).connect(an); o.start(); return { o, g }; };
  const T = window.__T = { ctx, an, music, a: tone(440), b: tone(3000) };
  extMicOnlyMode = true; extAnalyser = an;
  T.wait = ms => new Promise(r => setTimeout(r, ms));
  T.set = (music, a, fa, b, fb) => { T.music.gain.value = music; T.a.g.gain.value = a; if (fa) T.a.o.frequency.value = fa; T.b.g.gain.value = b; if (fb) T.b.o.frequency.value = fb; };
  T.slider = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
  T.fit = (xs, ys) => { const n = xs.length, mx = xs.reduce((a, b) => a + b) / n, my = ys.reduce((a, b) => a + b) / n; let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; } return +((sxy * sxy) / (sxx * syy)).toFixed(4); };
  T.pixels = (canvas, w, h) => { const c = document.createElement('canvas'); c.width = w || canvas.width; c.height = h || canvas.height; const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingEnabled = false; x.drawImage(canvas, 0, 0, c.width, c.height); return x.getImageData(0, 0, c.width, c.height).data; };
  // SONO quieto: un cuadro con un sonido congelado y un reloj fijo (para comparar cuadro contra cuadro).
  T.freezeSono = () => { const a = analyzeAudio(); T.frozen = { ...a, timeData: new Uint8Array(a.timeData), bands: a.bands ? new Float32Array(a.bands) : undefined }; T.realAnalyze = analyzeAudio; analyzeAudio = () => T.frozen; sonoRunning = false; };
  T.thawSono = () => { if (T.realAnalyze) analyzeAudio = T.realAnalyze; T.realAnalyze = null; sonoRunning = true; sonoLastRAF = 0; scheduleFrame(sonoLoop); };
  T.sonoFrame = () => { sonoT = 5; sonoLastRAF = 0; sonoRunning = true; sonoLoop(1000); sonoRunning = false; };
  return ctx.state;
}

(async () => {
  const browser = await launch();
  try {
    const { page, errors } = await openFlip(browser, { boot: false });
    // Las teclas se pulsan desde la página (el mismo manejador que un toque): con la sesión de la
    // computadora bloqueada, el navegador de prueba no encuentra nada bajo el dedo y el toque cae en <html>.
    const press = sel => page.evaluate(sel => document.querySelector(sel).click(), sel);
    const openModule = async (_, key) => { await press('#shellModule'); await press('#shellLauncher [data-module="' + key + '"]'); };
    await press('#btnSplashOriginal');
    await page.waitForFunction(() => vid.videoWidth > 0, null, { timeout: 15000 });
    await page.evaluate(kit);
    // (en un motor el sonido espera un toque de verdad para correr)
    await page.evaluate(() => { document.addEventListener('pointerdown', () => window.__T.ctx.resume(), { once: true }); });
    await page.mouse.click(4, 4);
    await page.waitForFunction(() => window.__T.ctx.state === 'running', null, { timeout: 5000 });

    // ── 1 · OÍDO + WMP FIRE: barrido de 40 a 8000 Hz ──
    await openModule(page, 'wmp');
    await page.waitForFunction(() => activeTab === 'wmp' && wmpRunning, null, { timeout: 10000 });
    assert.ok(await page.evaluate(() => !!window.flipSono), 'sono.js cargado al entrar en WMP');
    const sweep = await page.evaluate(async () => {
      const T = window.__T;
      if (wmpRandom) document.getElementById('btnWmpRandom').click();
      document.querySelector('.wmp-preset-btn[data-preset="1"]').click();
      T.set(0, 0.012, 440, 0); // (−52 dB: la cresta del tono no llega al techo del analizador, −30 dB)
      const pts = [];
      for (let k = 0; k <= 16; k++) {
        const f = 40 * Math.pow(200, k / 16);
        T.a.o.frequency.value = f;
        await T.wait(650);
        const { freqData } = sampleAudio(T.an);
        const b = flipSono.bands(freqData, T.ctx.sampleRate, 2048, 256);
        const W = wmpCvs.width, H = wmpCvs.height, d = T.pixels(wmpCvs), col = new Float64Array(W);
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; if (d[i] > 110 && d[i] > d[i + 2] + 40) col[x]++; }
        let best = 0; for (let x = 1; x < W; x++) if (col[x] > col[best]) best = x;
        let s = 0, sw = 0; for (let x = Math.max(0, best - 12); x <= Math.min(W - 1, best + 12); x++) { s += x * col[x]; sw += col[x]; }
        pts.push({ f, band: flipSono.peakOf(b) / 256, x: s / sw / W });
      }
      const p = flipSono.plan(256, T.ctx.sampleRate, 2048);
      let bass = 0; for (let j = 0; j < 256; j++) if (p.fc[j] >= 20 && p.fc[j] <= 250) bass++;
      const lg = pts.map(q => Math.log2(q.f));
      return { sr: T.ctx.sampleRate, r2Band: T.fit(lg, pts.map(q => q.band)), r2Screen: T.fit(lg, pts.map(q => q.x)), bassShare: bass / 256,
        at: Object.fromEntries([0, 4, 8, 12, 16].map(k => [Math.round(pts[k].f) + ' Hz', +pts[k].x.toFixed(3)])), pts: pts.map(q => [Math.round(q.f), +q.band.toFixed(3), +q.x.toFixed(3)]) };
    });
    if (process.env.SONO_DEBUG) console.log(JSON.stringify(sweep.pts));
    assert.ok(sweep.r2Band >= 0.995, 'el pico del análisis sigue al logaritmo de la frecuencia: R² ' + sweep.r2Band);
    assert.ok(sweep.r2Screen >= 0.99, 'la barra más alta de FIRE también: R² ' + sweep.r2Screen);
    assert.ok(sweep.bassShare >= 0.25, 'los graves (20–250 Hz) ocupan una cuarta parte o más: ' + sweep.bassShare);
    step('barrido de 40 a 8000 Hz: el pico cae en su octava', sweep);

    // ── 2 · WMP en la gráfica: sin degradados ni sombras de lienzo, a su ritmo ──
    const wmpCost = await page.evaluate(async () => {
      const T = window.__T, P = CanvasRenderingContext2D.prototype, n = { grad: 0, shadow: 0 };
      const lin = P.createLinearGradient, rad = P.createRadialGradient, desc = Object.getOwnPropertyDescriptor(P, 'shadowBlur');
      P.createLinearGradient = function () { if (this === ctxWmp) n.grad++; return lin.apply(this, arguments); };
      P.createRadialGradient = function () { if (this === ctxWmp) n.grad++; return rad.apply(this, arguments); };
      Object.defineProperty(P, 'shadowBlur', { configurable: true, get() { return desc.get.call(this); }, set(v) { if (this === ctxWmp && v > 0) n.shadow++; desc.set.call(this, v); } });
      T.set(0.6, 0, 0, 0, 0);
      const rows = {};
      const run = async (name, pick) => {
        pick(); await T.wait(700);
        n.grad = 0; n.shadow = 0;
        const s0 = flipSono.state().wmp.frames, t0 = performance.now();
        await T.wait(1500);
        const frames = flipSono.state().wmp.frames - s0, secs = (performance.now() - t0) / 1000;
        rows[name] = { fps: +(frames / secs).toFixed(1), degradados: n.grad, sombras: n.shadow, ms: flipSono.state().wmp.ms };
      };
      for (const [p, name] of [[0, 'SCOPE'], [1, 'FIRE'], [2, 'OCEAN'], [3, 'ALCHEMY']]) await run(name, () => { if (wmpRandom) document.getElementById('btnWmpRandom').click(); document.querySelector('.wmp-preset-btn[data-preset="' + p + '"]').click(); });
      await run('RANDOM', () => { if (!wmpRandom) document.getElementById('btnWmpRandom').click(); });
      if (wmpRandom) document.getElementById('btnWmpRandom').click();
      P.createLinearGradient = lin; P.createRadialGradient = rad; Object.defineProperty(P, 'shadowBlur', desc);
      return { rows, state: flipSono.state().wmp };
    });
    assert.equal(wmpCost.state.gl, true, 'WMP pinta en la gráfica');
    for (const [name, r] of Object.entries(wmpCost.rows)) {
      assert.equal(r.degradados + r.sombras, 0, name + ': ni degradados ni sombras de lienzo por cuadro (' + JSON.stringify(r) + ')');
      assert.ok(r.fps >= 45, name + ' pinta a su ritmo: ' + r.fps);
    }
    step('WMP en la gráfica: cero degradados y cero sombras por cuadro', { luzLineal: wmpCost.state.lin, ...wmpCost.rows });

    // ── 3 · Sin velo: tras la música, la estela se apaga hasta el fondo ──
    const veil = await page.evaluate(async () => {
      const T = window.__T;
      T.slider('wmpTrails', 90);
      // La franja donde pasa la ola con música y no queda nada en silencio, a los lados (fuera del pulso
      // de reposo, que late en el centro).
      const band = () => { const d = T.pixels(wmpCvs); let s = 0, n = 0; for (let y = 160; y < 240; y++) for (let x = 0; x < 1024; x += 2) { if (x >= 150 && x < 874) continue; const i = (y * 1024 + x) * 4; s += d[i] + d[i + 1] + d[i + 2]; n += 3; } return s / n; };
      T.set(0, 0, 0, 0, 0);
      document.querySelector('.wmp-preset-btn[data-preset="2"]').click();
      await T.wait(2500);
      const clean = band();
      T.set(0.9, 0, 0, 0, 0); await T.wait(2500);
      const loud = band();
      T.set(0, 0, 0, 0, 0); await T.wait(3500);
      const after = band();
      T.slider('wmpTrails', 30);
      return { limpio: +clean.toFixed(2), conMusica: +loud.toFixed(2), trasLaMusica: +after.toFixed(2), velo: +(after - clean).toFixed(2) };
    });
    assert.ok(veil.conMusica > veil.limpio + 3, 'la música sí pasa por la franja: ' + JSON.stringify(veil));
    assert.ok(Math.abs(veil.velo) <= 0.6, 'la estela vuelve al fondo (velo ≤ 0,6 niveles): ' + JSON.stringify(veil));
    step('OCEAN con estela al 90: sin velo tras la música', veil);

    // ── 4 · SONO reacciona al espectro, y su trazo X-Y ──
    await openModule(page, 'sono');
    await page.waitForFunction(() => activeTab === 'sono' && sonoRunning, null, { timeout: 10000 });
    const spec = await page.evaluate(async () => {
      const T = window.__T;
      document.querySelector('.sono-preset-btn[data-preset="0"]').click();
      T.slider('sonoMix', 0); T.slider('sonoChaos', 0); T.slider('sonoHue', 0);
      const frame = async (a, b) => { T.thawSono(); T.set(0, a, 440, b, 3000); await T.wait(700); T.freezeSono(); T.sonoFrame(); const px = T.pixels(sonoCvs, 256, 192); T.thawSono(); return px; };
      const one = await frame(0.5, 0), chord = await frame(0.4, 0.3), again = await frame(0.5, 0);
      let diff = 0, same = 0;
      for (let i = 0; i < one.length; i += 4) for (let c = 0; c < 3; c++) { diff += Math.abs(one[i + c] - chord[i + c]); same += Math.abs(one[i + c] - again[i + c]); }
      return { distinto: +(diff / (one.length * 0.75)).toFixed(2), igual: +(same / (one.length * 0.75)).toFixed(2), gpu: flipSono.state().sono.gl };
    });
    assert.equal(spec.gpu, true, 'SONO pinta en la gráfica');
    assert.ok(spec.distinto > 4 && spec.distinto > spec.igual * 4, 'otro espectro, otro cuadro (antes: 0): ' + JSON.stringify(spec));
    step('SONO: mismo nivel y mismo tono dominante, otro espectro → otro cuadro', spec);

    const xy = await page.evaluate(async () => {
      const T = window.__T, out = { redondez: {}, };
      const curve = async (amp, f) => { T.set(0, amp, f, 0); await T.wait(600); const a = analyzeAudio(); return flipSono.curve(a, 256, 192); };
      const radii = c => { const r = []; for (let k = 0; k < c.n; k++) r.push(Math.hypot(c.pts[k * 2] - 128, c.pts[k * 2 + 1] - 96)); const m = r.reduce((a, b) => a + b) / r.length; return { m, cv: Math.sqrt(r.reduce((a, b) => a + (b - m) ** 2, 0) / r.length) / m }; };
      for (const f of [60, 330, 2000, 6000]) { const c = await curve(0.4, f); const r = radii(c); out.redondez[f + ' Hz'] = +r.cv.toFixed(4); }
      const small = radii(await curve(0.2, 330)), big = radii(await curve(0.4, 330));
      out.proporcion = +(big.m / small.m).toFixed(3);
      // En el campo: la tinta sobre el círculo contra la de alrededor (la trama deja papel a la mitad).
      T.freezeSono(); T.sonoFrame();
      const c = flipSono.curve(T.frozen, 256, 192), R = radii(c).m, pal = _getPal(false), d = T.pixels(sonoCvs);
      const W = sonoCvs.width, ink = (x, y) => { const i = ((4 * y + 2) * W + 4 * x + 1) * 4; return Math.abs(d[i] - pal.ink[0]) + Math.abs(d[i + 1] - pal.ink[1]) + Math.abs(d[i + 2] - pal.ink[2]) < 40; };
      // En cada punto del trazo, y a 5 px hacia dentro y hacia fuera.
      const share = dr => { let n = 0, k = 0; for (let i = 0; i < c.n; i++) { const x = c.pts[i * 2], y = c.pts[i * 2 + 1], r = Math.hypot(x - 128, y - 96) || 1, f = (r + dr) / r; n++; if (ink(Math.round(128 + (x - 128) * f), Math.round(96 + (y - 96) * f))) k++; } return k / n; };
      out.tintaEnElTrazo = +share(0).toFixed(3); out.tintaAlLado = +((share(-5) + share(5)) / 2).toFixed(3); out.radio = +R.toFixed(1);
      T.thawSono();
      return out;
    });
    for (const [f, cv] of Object.entries(xy.redondez)) assert.ok(cv < 0.05, 'un tono de ' + f + ' dibuja un círculo: variación del radio ' + cv);
    assert.ok(Math.abs(xy.proporcion - 2) < 0.12, 'el radio sigue a la amplitud (doble amplitud, doble radio): ' + xy.proporcion);
    assert.ok(xy.tintaEnElTrazo >= 0.9 && xy.tintaEnElTrazo > xy.tintaAlLado + 0.15, 'el campo lleva el trazo en tinta: ' + JSON.stringify(xy));
    step('trazo X-Y: un tono es un círculo de radio proporcional, en tinta', xy);

    // ── 5 · TONO a 120°: foto y video ──
    const photo = async () => {
      const [shot] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => document.getElementById('btnSonoCapture').click())]);
      return 'data:image/png;base64,' + fs.readFileSync(await shot.path()).toString('base64');
    };
    await page.evaluate(async () => { const T = window.__T; T.set(0.6, 0, 0, 0, 0); document.querySelector('.sono-preset-btn[data-preset="0"]').click(); T.slider('sonoChaos', 60); T.slider('sonoMix', 0); await T.wait(700); T.freezeSono(); T.slider('sonoHue', 0); T.sonoFrame(); });
    const plain = await photo();
    await page.evaluate(() => { window.__T.slider('sonoHue', 120); window.__T.sonoFrame(); });
    const turned = await photo();
    const hue = await page.evaluate(async ([a, b]) => {
      const load = src => new Promise((ok, ko) => { const im = new Image(); im.onload = () => ok(im); im.onerror = ko; im.src = src; });
      const A = await load(a), B = await load(b), W = A.width, H = A.height;
      const pa = window.__T.pixels(A), pb = window.__T.pixels(B);
      // drawHued sobre la foto sin girar: lo que la foto girada tiene que ser.
      const ref = document.createElement('canvas'); ref.width = W; ref.height = H;
      drawHued(ref.getContext('2d'), A, 120, 0, 0, W, H, 0, 0, W, H);
      const pr = window.__T.pixels(ref);
      let off = 0, maxd = 0;
      for (let i = 0; i < pb.length; i += 4) { const d = Math.max(Math.abs(pb[i] - pr[i]), Math.abs(pb[i + 1] - pr[i + 1]), Math.abs(pb[i + 2] - pr[i + 2])); if (d > 2) off++; if (d > maxd) maxd = d; }
      const hueOf = (r, g, b) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), c = mx - mn; if (c < 40) return null; let h = mx === r ? ((g - b) / c) % 6 : mx === g ? (b - r) / c + 2 : (r - g) / c + 4; return (h * 60 + 360) % 360; };
      const shifts = [];
      for (let i = 0; i < pa.length; i += 4 * 7) { const h0 = hueOf(pa[i], pa[i + 1], pa[i + 2]), h1 = hueOf(pb[i], pb[i + 1], pb[i + 2]); if (h0 !== null && h1 !== null) shifts.push((h1 - h0 + 360) % 360); }
      shifts.sort((x, y) => x - y);
      let sx = 0, sy = 0; for (const s of shifts) { sx += Math.cos(s * Math.PI / 180); sy += Math.sin(s * Math.PI / 180); }
      return { size: [W, H], fueraDeDrawHued: +(off / (pb.length / 4)).toFixed(5), maxDif: maxd, matizMediana: +shifts[shifts.length >> 1].toFixed(1), matizMedio: +((Math.atan2(sy, sx) * 180 / Math.PI + 360) % 360).toFixed(1), muestras: shifts.length,
        cocido: flipSono.hueBaked(), filtroPantalla: sonoCvs.style.filter || '' };
    }, [plain, turned]);
    assert.equal(hue.cocido, true, 'el giro va dentro del cuadro');
    assert.equal(hue.filtroPantalla, '', 'la pantalla no lo gira otra vez');
    assert.ok(hue.fueraDeDrawHued <= 0.01 && hue.maxDif <= 6, 'la foto girada es drawHued de la foto sin girar: ' + JSON.stringify(hue));
    assert.ok(Math.abs(hue.matizMediana - 120) <= 15, 'el matiz se corre unos 120°: ' + JSON.stringify(hue));
    step('TONO 120°: la foto sale girada como drawHued, sin doble giro en pantalla', hue);
    if (shots) fs.writeFileSync(path.join(shots, 'sono-tono120.png'), Buffer.from(turned.split(',')[1], 'base64'));

    // Video del mismo cuadro quieto: tiene que salir como la foto girada.
    const canRecord = await page.evaluate(() => typeof MediaRecorder === 'function' && typeof sonoCvs.captureStream === 'function');
    if (canRecord) {
      const [clip] = await Promise.all([
        page.waitForEvent('download', { timeout: 30000 }),
        (async () => { await page.evaluate(() => document.getElementById('btnSonoRec').click()); await page.waitForTimeout(1600); await page.evaluate(() => document.getElementById('btnSonoRec').click()); })(),
      ]);
      const name = clip.suggestedFilename(), bytes = fs.readFileSync(await clip.path());
      const video = await page.evaluate(async ([b64, type, still]) => {
        const blob = new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type });
        const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.src = URL.createObjectURL(blob);
        await new Promise((ok, ko) => { v.onloadeddata = ok; v.onerror = () => ko(new Error('no se decodifica')); setTimeout(() => ko(new Error('tiempo')), 8000); });
        await new Promise(ok => { v.onseeked = ok; v.currentTime = Math.min(0.6, (v.duration || 1) / 2); setTimeout(ok, 1500); });
        const im = await new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.src = still; });
        const w = 160, h = Math.round(160 * im.height / im.width), pv = window.__T.pixels(v, w, h), pp = window.__T.pixels(im, w, h);
        let s = 0; for (let i = 0; i < pv.length; i += 4) s += Math.abs(pv[i] - pp[i]) + Math.abs(pv[i + 1] - pp[i + 1]) + Math.abs(pv[i + 2] - pp[i + 2]);
        const mean = p => { let r = 0, g = 0, b = 0; for (let i = 0; i < p.length; i += 4) { r += p[i]; g += p[i + 1]; b += p[i + 2]; } const n = p.length / 4; return [r / n | 0, g / n | 0, b / n | 0]; };
        return { difMedia: +(s / (pv.length * 0.75)).toFixed(2), colorVideo: mean(pv), colorFoto: mean(pp) };
      }, [bytes.toString('base64'), /\.mp4$/.test(name) ? 'video/mp4' : 'video/webm', turned]);
      assert.ok(video.difMedia < 14, 'el video sale como la foto girada: ' + JSON.stringify(video));
      step('TONO 120°: el video sale como la foto', { archivo: name, ...video });
    } else step('TONO 120°: este motor no graba video desde un lienzo; queda la foto');
    await page.evaluate(() => { window.__T.thawSono(); window.__T.slider('sonoHue', 0); window.__T.slider('sonoChaos', 0); });

    // ── 6 · Respaldo sin gráfica ──
    const cpu = await page.evaluate(async () => {
      const T = window.__T;
      flipSono.debug.off = true;
      T.set(0.6, 0, 0, 0, 0);
      T.slider('sonoChaos', 60);
      await T.wait(600);
      T.freezeSono(); T.slider('sonoHue', 0); T.sonoFrame();
      const a = sonoShown(), pa = T.pixels(a);
      T.slider('sonoHue', 120); T.sonoFrame();
      const filter = sonoCvs.style.filter, b = sonoShown(), pb = T.pixels(b);
      const ref = document.createElement('canvas'); ref.width = a.width; ref.height = a.height;
      drawHued(ref.getContext('2d'), a, 120, 0, 0, a.width, a.height, 0, 0, a.width, a.height);
      const pr = T.pixels(ref);
      let off = 0; for (let i = 0; i < pb.length; i += 4) if (Math.max(Math.abs(pb[i] - pr[i]), Math.abs(pb[i + 1] - pr[i + 1]), Math.abs(pb[i + 2] - pr[i + 2])) > 2) off++;
      T.thawSono(); T.slider('sonoHue', 0); T.slider('sonoChaos', 0);
      const f0 = flipSono.state().sono.frames; await T.wait(500);
      return { girada: +(off / (pb.length / 4)).toFixed(5), filtro: filter, gpu: flipSono.hueBaked(), quieta: flipSono.state().sono.frames === f0 };
    });
    assert.equal(cpu.gpu, false, 'sin gráfica no hay giro cocido');
    assert.ok(cpu.girada <= 0.01, 'sin gráfica la foto sale girada igual (drawHued): ' + JSON.stringify(cpu));
    assert.match(cpu.filtro, /hue-rotate\(120deg\)/, 'y la pantalla gira con el filtro');
    await openModule(page, 'wmp');
    await page.waitForFunction(() => activeTab === 'wmp' && wmpRunning, null, { timeout: 10000 });
    const cpuWmp = await page.evaluate(async () => {
      const T = window.__T; document.querySelector('.wmp-preset-btn[data-preset="1"]').click();
      T.set(0, 0.012, 110, 0); await T.wait(800);
      const d = T.pixels(wmpCvs), W = wmpCvs.width, H = wmpCvs.height, col = new Float64Array(W);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; if (d[i] > 110 && d[i] > d[i + 2] + 40) col[x]++; }
      let best = 0; for (let x = 1; x < W; x++) if (col[x] > col[best]) best = x;
      flipSono.debug.off = false;
      return { pico: +(best / W).toFixed(3), barra: col[best], esperado: +(Math.log(110 / 30) / Math.log(16000 / 30)).toFixed(3) };
    });
    assert.ok(cpuWmp.barra > 40 && Math.abs(cpuWmp.pico - cpuWmp.esperado) < 0.03, 'sin gráfica FIRE también reparte en octavas (110 Hz): ' + JSON.stringify(cpuWmp));
    step('respaldo sin gráfica: SONO gira la foto con drawHued y FIRE reparte en octavas', { ...cpu, fire: cpuWmp });

    // ── 7 · Soltar la gráfica al salir ──
    await openModule(page, 'cam');
    const freed = await page.evaluate(() => flipSono.state());
    assert.deepEqual([freed.sono.alive, freed.wmp.alive], [false, false], 'fuera de SONO y WMP no queda gráfica viva');
    step('fuera de los dos módulos se suelta la gráfica');

    assert.deepEqual(errors, [], 'sin errores de página');
    console.log('SONO PASS · ' + ENGINE);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
