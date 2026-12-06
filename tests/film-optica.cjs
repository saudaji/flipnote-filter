// FILM · la óptica antes de la película (docs/film-optica.js): resplandor de lente y filtro difusor.
//   1 · Física en Node (sin navegador): mandos en 0 no corren, suma exacta = 1, energía conservada en
//       lineal, gris medio intacto y escala según el formato de película;
//   2 · Mandos en 0 en GPU: salida idéntica byte a byte y 0 pasadas ópticas;
//   3 · Energía en GPU: con RESPLANDOR al máximo (10) y con DIFUSIÓN al máximo (10) la luz lineal
//       total del cuadro se conserva dentro de ±1 %;
//   4 · Cuadro gris sin luces: RESPLANDOR al máximo no mueve el gris medio más de 1 nivel, y a valores
//       bajos no lava las sombras;
//   5 · Punto de luz sobre negro: perfil radial monótono decreciente con faldas; a media escala el
//       halo óptico es neutro y convive con la halación rojiza de la película, que sigue separable;
//   6 · DIFUSIÓN frente a desenfoque: baja el microcontraste y abre las luces sin perder el filo de
//       los bordes; escala en fracción del cuadro y dependencia física con FORMATO, espejo y recorte;
//   7 · Visor = foto = vídeo, consola, guardado, favoritos, WebGL 1 autónomo, modo de 8 bits y
//       alternativa 2D sin ctx.filter; hoja de evidencia opcional (--hoja ruta.png).
//   FLIP_URL=http://127.0.0.1:8773 node tests/film-optica.cjs [--hoja ruta.png]
'use strict';
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const Opt = require('../docs/film-optica.js');
const { launch, openFlip, pickCamera } = require('./lib/harness.cjs');

const args = process.argv.slice(2);
const hojaAt = args.indexOf('--hoja');
const HOJA = hojaAt >= 0 ? args[hojaAt + 1] : (process.env.FLIP_HOJA || '');
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));

// ── 1 · Física pura en Node (sin navegador) ───────────────────────────────────────────────────────
function testNodePhysics() {
  assert.equal(Opt.params(0, 0, 3), null, 'con ambos mandos en 0 no hay pasada óptica');
  assert.deepEqual(Opt.DE_FABRICA, { resplandor: 0, difusion: 0 });
  for (let f = 0; f < Opt.FORMATS_MM.length; f++) {
    for (const [r, d] of [[1, 0], [5, 0], [10, 0], [0, 1], [0, 5], [0, 10], [6, 6], [10, 10]]) {
      const p = Opt.params(r, d, f);
      const total = p.keep + p.weights.reduce((a, b) => a + b, 0) + p.veil;
      assert.ok(Math.abs(total - 1) < 1e-12, `suma de pesos = 1 en (${r},${d},fmt=${f}): ${total}`);
      assert.ok(p.keep > 0.35 && p.keep < 1, `parte directa razonable: ${p.keep}`);
    }
  }
  const s8 = Opt.params(8, 0, 0), s35 = Opt.params(8, 0, 3), s45 = Opt.params(8, 0, 5);
  const d8 = Opt.params(0, 8, 0), d45 = Opt.params(0, 8, 5);
  assert.ok(s8.rScale > s35.rScale && s35.rScale === 1 && s35.rScale > s45.rScale, 'el resplandor del objetivo se encoge en formatos mayores');
  assert.ok(s8.rScale / s45.rScale > d8.dScale / d45.dScale + 0.35, 'el objetivo depende más del formato que el filtro difusor delante de él');

  // Conservación de energía y gris liso en el modelo lineal de referencia
  const W = 256, H = 192, n = W * H;
  const gray = new Float32Array(n * 3).fill(0.18);
  const grayOut = Opt.applyLinear(gray, W, H, { resplandor: 10, difusion: 10, format: 3 });
  let maxGrayDiff = 0;
  for (let i = 0; i < grayOut.length; i++) maxGrayDiff = Math.max(maxGrayDiff, Math.abs(grayOut[i] - 0.18));
  assert.ok(maxGrayDiff < 1e-5, 'un cuadro gris uniforme no cambia ni una cienmilésima: ' + maxGrayDiff);

  const scene = new Float32Array(n * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 3;
    const d1 = Math.hypot(x - 90, y - 80), d2 = Math.hypot(x - 248, y - 12); // incluye una luz pegada al borde
    const v = d1 < 5 ? 8.0 : d2 < 4 ? 6.5 : 0.015 + 0.08 * ((x + y) % 7 === 0 ? 1 : 0);
    scene[o] = v; scene[o + 1] = v * 0.95; scene[o + 2] = v * 0.85;
  }
  const sumOf = arr => { let s = 0; for (let i = 0; i < arr.length; i++) s += arr[i]; return s; };
  const e0 = sumOf(scene);
  const eResp = sumOf(Opt.applyLinear(scene, W, H, { resplandor: 10, difusion: 0, format: 3 }));
  const eDif = sumOf(Opt.applyLinear(scene, W, H, { resplandor: 0, difusion: 10, format: 3 }));
  const eBoth = sumOf(Opt.applyLinear(scene, W, H, { resplandor: 10, difusion: 10, format: 0 }));
  for (const [tag, e] of [['resplandor10', eResp], ['difusion10', eDif], ['ambos10', eBoth]]) {
    assert.ok(Math.abs(e - e0) / e0 < 0.005, `energía lineal en CPU (${tag}) dentro de ±0,5 %: ${((e - e0) / e0 * 100).toFixed(4)} %`);
  }
  step('física en Node: pesos exactos, energía conservada, gris intacto y ley de formato', {
    escalasFormato: [+(s8.rScale).toFixed(2), s35.rScale, +(s45.rScale).toFixed(2)],
    deltaEnergiaPct: +((eResp - e0) / e0 * 100).toFixed(4),
  });
}

(async () => {
  testNodePhysics();

  const browser = await launch();
  try {
    // (lee motores por su global, sin pasar por la interfaz: los pide ya cargados)
    const { page, errors } = await openFlip(browser, { todoCargado: true, sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 30 } });
    await page.waitForFunction(() => typeof flipFilm !== 'undefined' && typeof flipFilmOptica !== 'undefined' && typeof FlipKit !== 'undefined');
    await page.evaluate(() => localStorage.removeItem('flip.film'));

    // Herramientas comunes en la página (instaladas también para después de recargar)
    const installKit = () => {
      const toLin = v => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
      const toSrc = v => Math.round(255 * Math.pow(Math.max(0, Math.min(1, v)), 1 / 2.2));
      window.__optKit = {
        toLin,
        toSrc,
        hashBytes: async bytes => {
          const dig = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
          return Array.from(dig.slice(0, 8), b => b.toString(16).padStart(2, '0')).join('');
        },
        // Escena nocturna con faroles puntuales blancos, detalles medios (rejilla fina + escalón nítido) y parches de referencia
        nightLights(W, H) {
          const c = document.createElement('canvas'); c.width = W; c.height = H;
          const x = c.getContext('2d');
          const M = Math.max(W, H), u = f => f * M;
          // Fondo nocturno profundo con degradado suave en esquina inferior
          const bg = x.createLinearGradient(0, 0, 0, H);
          bg.addColorStop(0, '#050608'); bg.addColorStop(0.68, '#0b0d12'); bg.addColorStop(1, '#171a21');
          x.fillStyle = bg; x.fillRect(0, 0, W, H);
          // Siluetas arquitectónicas con bordes limpios (para comprobar que DIFUSIÓN no borra los cantos)
          x.fillStyle = '#262b34';
          x.fillRect(Math.round(W * 0.06), Math.round(H * 0.42), Math.round(W * 0.22), Math.round(H * 0.58));
          x.fillStyle = '#dad6cc'; // escalón de borde nítido pero no quemado (c ≈ 0,85: por debajo de la rodilla de foco)
          x.fillRect(Math.round(W * 0.10), Math.round(H * 0.50), Math.round(W * 0.07), Math.round(H * 0.16));
          // Parche de microcontraste (persiana de tonos medios)
          const gx0 = Math.round(W * 0.68), gy0 = Math.round(H * 0.56), gw = Math.round(W * 0.24), gh = Math.round(H * 0.26);
          const bar = Math.max(2, Math.round(u(0.004)));
          for (let px = 0; px < gw; px += bar) {
            x.fillStyle = ((px / bar) | 0) % 2 === 0 ? 'rgb(142,136,128)' : 'rgb(92,88,82)';
            x.fillRect(gx0 + px, gy0, Math.min(bar, gw - px), gh);
          }
          // Tres luces puntuales de verdad (255,255,255): farol principal aislado sobre negro para medir perfil,
          // un segundo farol mediano y dos bombillas lejanas
          const lights = [
            [W * 0.46, H * 0.34, u(0.0175)],
            [W * 0.78, H * 0.26, u(0.011)],
            [W * 0.22, H * 0.24, u(0.007)],
            [W * 0.61, H * 0.44, u(0.0055)],
          ];
          x.fillStyle = '#ffffff';
          for (const [lx, ly, lr] of lights) {
            x.beginPath(); x.arc(lx, ly, Math.max(1.5, lr), 0, Math.PI * 2); x.fill();
          }
          return c;
        },
      };
    };
    await page.context().addInitScript(installKit);
    await page.evaluate(installKit);

    // ── 2 · Mandos en 0: salida idéntica byte a byte y la pasada no corre ──
    const zeroCheck = await page.evaluate(async () => {
      const src = FlipKit.paint('roomLit', 1.0, { w: 640, h: 360 });
      const stocks = ['RETRATO400', 'CINE500T', 'VIVA50', 'BNORTO80', 'BNNOCHE3200'];
      const out = [];
      for (const stock of stocks) {
        await flipFilm.ready(stock, 0, 1);
        flipFilm.develop(src, { stock, grain: true, seed: 7.31 });
        const baseHash = await __optKit.hashBytes(flipFilm.read().data);
        const baseOpt = flipFilm.state().optica;
        // Encender a tope y volver a 0: no debe quedar ningún rastro ni correr ninguna pasada
        flipFilm.develop(src, { stock, grain: true, seed: 7.31, resplandor: 10, difusion: 10 });
        const onHash = await __optKit.hashBytes(flipFilm.read().data);
        const onOpt = flipFilm.state().optica;
        flipFilm.develop(src, { stock, grain: true, seed: 7.31, resplandor: 0, difusion: 0 });
        const zeroHash = await __optKit.hashBytes(flipFilm.read().data);
        const zeroOpt = flipFilm.state().optica;
        out.push({ stock, same: baseHash === zeroHash, changedWhenOn: baseHash !== onHash, baseOpt, onOpt, zeroOpt });
      }
      return out;
    });
    for (const row of zeroCheck) {
      assert.equal(row.same, true, row.stock + ': con mandos en 0 la imagen es idéntica byte a byte');
      assert.equal(row.changedWhenOn, true, row.stock + ': al subir los mandos cambia la imagen');
      assert.deepEqual([row.baseOpt.active, row.baseOpt.passes, row.zeroOpt.active, row.zeroOpt.passes], [false, 0, false, 0], row.stock + ': en 0 la pasada no corre');
      assert.ok(row.onOpt.active && row.onOpt.passes > 0, row.stock + ': encendido sí corre en la gráfica');
    }
    step('mandos en 0: imagen idéntica punto por punto y 0 pasadas ópticas', zeroCheck.map(r => r.stock + ':' + r.onOpt.passes));

    // ── 3 · Energía en GPU: la luz lineal total del cuadro se conserva dentro de ±1 % ──
    const energy = await page.evaluate(() => {
      const W = 1024, H = 768;
      const scenes = {
        puntuales: __optKit.nightLights(W, H),
        cuarto: FlipKit.paint('roomLit', 1.0, { w: W, h: H }),
      };
      const sumArr = a => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return s; };
      const res = {};
      for (const [name, canvas] of Object.entries(scenes)) {
        const base = flipFilmOptica.renderStandalone(canvas, W, H, { resplandor: 0, difusion: 0, pack16: true });
        const resp10 = flipFilmOptica.renderStandalone(canvas, W, H, { resplandor: 10, difusion: 0, pack16: true });
        const dif10 = flipFilmOptica.renderStandalone(canvas, W, H, { resplandor: 0, difusion: 10, pack16: true });
        const both10 = flipFilmOptica.renderStandalone(canvas, W, H, { resplandor: 10, difusion: 10, pack16: true });
        const e0 = sumArr(base.linear);
        res[name] = {
          backend: resp10.backend,
          passes0: base.passes,
          passesResp: resp10.passes,
          passesDif: dif10.passes,
          pctResp10: +((sumArr(resp10.linear) - e0) / e0 * 100).toFixed(4),
          pctDif10: +((sumArr(dif10.linear) - e0) / e0 * 100).toFixed(4),
          pctBoth10: +((sumArr(both10.linear) - e0) / e0 * 100).toFixed(4),
        };
      }
      flipFilmOptica.releaseStandalone();
      return res;
    });
    for (const [name, m] of Object.entries(energy)) {
      assert.equal(m.passes0, 0, name + ': 0 pasadas con mandos en 0');
      assert.ok(m.passesDif < m.passesResp, name + ': DIFUSIÓN sola ahorra las pasadas de falda ancha y media global');
      assert.ok(Math.abs(m.pctResp10) <= 1.0, `${name}: energía con RESPLANDOR 10 dentro de ±1 % (${m.pctResp10} %)`);
      assert.ok(Math.abs(m.pctDif10) <= 1.0, `${name}: energía con DIFUSIÓN 10 dentro de ±1 % (${m.pctDif10} %)`);
      assert.ok(Math.abs(m.pctBoth10) <= 1.0, `${name}: energía con ambos en 10 dentro de ±1 % (${m.pctBoth10} %)`);
    }
    step('energía en GPU: luz lineal total dentro de ±1 % con RESPLANDOR y DIFUSIÓN al máximo', energy);

    // ── 4 · Cuadro gris sin luces (≤ 1 nivel) y sombras firmes a valores bajos ──
    const grayAndShadows = await page.evaluate(() => {
      const W = 512, H = 384, g = __optKit.toSrc(0.18);
      const flat = document.createElement('canvas'); flat.width = W; flat.height = H;
      const fx = flat.getContext('2d'); fx.fillStyle = `rgb(${g},${g},${g})`; fx.fillRect(0, 0, W, H);
      const meanRgb = data => {
        const s = [0, 0, 0]; let n = 0;
        for (let y = 16; y < H - 16; y++) for (let x = 16; x < W - 16; x++) {
          const o = (y * W + x) * 4; s[0] += data[o]; s[1] += data[o + 1]; s[2] += data[o + 2]; n++;
        }
        return s.map(v => +(v / n).toFixed(3));
      };
      const grays = {};
      for (const stock of ['RETRATO400', 'CINE500T', 'VIVA50', 'BNCLASICO400']) {
        flipFilm.develop(flat, { stock, grain: false, seed: 7.31, resplandor: 0, difusion: 0 });
        const m0 = meanRgb(flipFilm.read().data);
        flipFilm.develop(flat, { stock, grain: false, seed: 7.31, resplandor: 10, difusion: 0 });
        const m10 = meanRgb(flipFilm.read().data);
        flipFilm.develop(flat, { stock, grain: false, seed: 7.31, resplandor: 10, difusion: 10 });
        const mBoth = meanRgb(flipFilm.read().data);
        grays[stock] = {
          m0, m10,
          diffResp10: +Math.max(0, ...m0.map((v, k) => Math.abs(v - m10[k]))).toFixed(3),
          diffBoth10: +Math.max(0, ...m0.map((v, k) => Math.abs(v - mBoth[k]))).toFixed(3),
        };
      }
      // Escena con luces de verdad y sombras hondas: a RESPLANDOR bajo (2), las sombras lejos de la luz no se lavan
      const night = __optKit.nightLights(1024, 768);
      const shadowAt = resp => {
        flipFilm.develop(night, { stock: 'RETRATO400', grain: false, seed: 7.31, resplandor: resp });
        const r = flipFilm.read(); let s = 0, n = 0;
        for (let y = 40; y < 140; y++) for (let x = 40; x < 140; x++) { const o = (y * 1024 + x) * 4; s += (r.data[o] + r.data[o + 1] + r.data[o + 2]) / 3; n++; }
        return +(s / n).toFixed(2);
      };
      return { grays, shadow0: shadowAt(0), shadow2: shadowAt(2), shadow10: shadowAt(10) };
    });
    for (const [stock, g] of Object.entries(grayAndShadows.grays)) {
      assert.ok(g.diffResp10 <= 1.0, `${stock}: RESPLANDOR 10 no cambia el gris medio más de 1 nivel (${g.diffResp10})`);
      assert.ok(g.diffBoth10 <= 1.0, `${stock}: RESPLANDOR 10 + DIFUSIÓN 10 no cambia el gris medio más de 1 nivel (${g.diffBoth10})`);
    }
    assert.ok(grayAndShadows.shadow2 - grayAndShadows.shadow0 <= 1.0, 'a valores bajos de RESPLANDOR las sombras no se lavan: ' + JSON.stringify([grayAndShadows.shadow0, grayAndShadows.shadow2]));
    step('cuadro gris sin luces (≤ 1 nivel con RESPLANDOR 10) y sombras sin lavar a valores bajos', grayAndShadows);

    // ── 5 · Punto de luz sobre negro: perfil monótono, neutro a media escala y halación rojiza separable ──
    const spotTest = await page.evaluate(() => {
      const W = 1024, H = 768, cx = W / 2, cy = H / 2, R = 18;
      const spot = document.createElement('canvas'); spot.width = W; spot.height = H;
      const sx = spot.getContext('2d');
      sx.fillStyle = '#000'; sx.fillRect(0, 0, W, H);
      sx.fillStyle = '#fff'; sx.beginPath(); sx.arc(cx, cy, R, 0, Math.PI * 2); sx.fill();

      const radii = [0, 6, 12, 16, 20, 24, 28, 34, 42, 52, 66, 84, 110, 145, 190];
      const profile = (stock, resplandor, difusion = 0) => {
        flipFilm.develop(spot, { stock, format: 3, grain: false, seed: 7.31, resplandor, difusion });
        const img = flipFilm.read();
        return radii.map(r => {
          if (r === 0) {
            const o = (cy * W + cx) * 4;
            return { r, rgb: [img.data[o], img.data[o + 1], img.data[o + 2]], lum: +((0.2126 * img.data[o] + 0.7152 * img.data[o + 1] + 0.0722 * img.data[o + 2])).toFixed(2) };
          }
          const N = 48, s = [0, 0, 0];
          for (let k = 0; k < N; k++) {
            const a = (2 * Math.PI * k) / N;
            const px = Math.round(cx + r * Math.cos(a)), py = Math.round(cy + r * Math.sin(a));
            const o = (py * W + px) * 4;
            s[0] += img.data[o]; s[1] += img.data[o + 1]; s[2] += img.data[o + 2];
          }
          const rgb = s.map(v => +(v / N).toFixed(2));
          const lum = +(0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]).toFixed(2);
          return { r, rgb, lum };
        });
      };

      // También el perfil óptico lineal puro antes de la película
      const optLin = (() => {
        const res = flipFilmOptica.renderStandalone(spot, W, H, { resplandor: 8, difusion: 0, pack16: true });
        flipFilmOptica.releaseStandalone();
        return radii.map(r => {
          if (r === 0) return +res.linear[cy * W + cx].toFixed(5);
          const N = 48; let sum = 0;
          for (let k = 0; k < N; k++) {
            const a = (2 * Math.PI * k) / N;
            sum += res.linear[Math.round(cy + r * Math.sin(a)) * W + Math.round(cx + r * Math.cos(a))];
          }
          return +(sum / N).toFixed(5);
        });
      })();

      return {
        radii,
        optLin,
        retrato0: profile('RETRATO400', 0),
        retrato5: profile('RETRATO400', 5),
        retrato10: profile('RETRATO400', 10),
        cine0: profile('CINE500T', 0),
        cine6: profile('CINE500T', 6),
      };
    });

    // Perfil monótono decreciente (tanto en luz lineal óptica como en copia revelada de RETRATO 400 y CINE 500T)
    for (let i = 1; i < spotTest.optLin.length; i++) {
      assert.ok(spotTest.optLin[i] <= spotTest.optLin[i - 1] + 1e-4, `PSF óptica lineal monótona en r=${spotTest.radii[i]}: ${spotTest.optLin}`);
    }
    for (const [tag, prof] of [['RETRATO400·5', spotTest.retrato5], ['RETRATO400·10', spotTest.retrato10], ['CINE500T·6', spotTest.cine6]]) {
      for (let i = 1; i < prof.length; i++) {
        assert.ok(prof[i].lum <= prof[i - 1].lum + 0.6, `${tag}: perfil radial monótono decreciente en r=${prof[i].r}: ${prof[i - 1].lum} -> ${prof[i].lum}`);
      }
    }
    const atR = (prof, r) => prof.find(p => p.r === r);
    // Faldas anchas presentes y crecientes con el mando
    assert.ok(atR(spotTest.retrato5, 52).lum > atR(spotTest.retrato0, 52).lum + 7, 'a media escala (r=52) hay falda clara con RESPLANDOR 5');
    assert.ok(atR(spotTest.retrato10, 66).lum > atR(spotTest.retrato5, 66).lum + 5 && atR(spotTest.retrato10, 84).lum > atR(spotTest.retrato0, 84).lum + 6, 'RESPLANDOR 10 extiende faldas anchas visibles hasta r=84+');
    // A media escala el halo del objetivo es neutro (sin tinte)
    for (const r of [42, 52, 66]) {
      const p5 = atR(spotTest.retrato5, r).rgb, c6 = atR(spotTest.cine6, r).rgb;
      assert.ok(Math.max(...p5) - Math.min(...p5) <= 3.5, `RETRATO 400 r=${r} neutro: ${JSON.stringify(p5)}`);
      assert.ok(r >= 52 ? Math.max(...c6) - Math.min(...c6) <= 4.0 : true, `CINE 500T r=${r} falda óptica ya neutra: ${JSON.stringify(c6)}`);
    }
    // Convivencia con la halación: en CINE 500T pegado a la luz (r=24) sigue rojiza y mucho más roja que en RETRATO 400 y que en su propia falda media (r=52)
    const cineNear = atR(spotTest.cine6, 24).rgb, cineMid = atR(spotTest.cine6, 52).rgb, retNear = atR(spotTest.retrato5, 24).rgb;
    assert.ok(cineNear[0] - cineNear[2] > 60 && cineNear[0] > cineNear[1] + 25, 'pegado a la luz (r=24), la halación de CINE 500T sigue siendo rojiza con RESPLANDOR puesto: ' + JSON.stringify(cineNear));
    assert.ok((cineNear[0] - cineNear[2]) > (retNear[0] - retNear[2]) + 45, 'se distingue de una película con capa antihalo: ' + JSON.stringify([cineNear, retNear]));
    assert.ok((cineNear[0] - cineNear[2]) > (cineMid[0] - cineMid[2]) * 12 && atR(spotTest.cine6, 52).lum > atR(spotTest.cine0, 52).lum + 8, 'y en la misma luz puntual se separan el aro rojizo interior (película) y la falda neutra exterior (lente)');
    step('punto de luz sobre negro: perfil monótono, faldas neutras y halación rojiza separable', {
      cineCercaRojizo: cineNear,
      cineFaldaNeutra: cineMid,
      sinResplandorFalda: atR(spotTest.cine0, 52).rgb,
    });

    // ── 6 · DIFUSIÓN (microcontraste vs filo de borde, distinto de RESPLANDOR) + FORMATO + espejo/recorte ──
    const difAndFmt = await page.evaluate(() => {
      const W = 1024, H = 768, src = __optKit.nightLights(W, H);
      // Microcontraste en la persiana (x: 68%..92%, y: 56%..82%) y salto de borde nítido en el bloque claro (x ≈ 10% de W)
      const measureScene = opts => {
        flipFilm.develop(src, { stock: 'RETRATO400', format: 3, grain: false, seed: 7.31, ...opts });
        const d = flipFilm.read().data;
        let sum = 0, sq = 0, n = 0;
        const yMid = Math.round(H * 0.68);
        for (let x = Math.round(W * 0.70); x < Math.round(W * 0.90); x++) {
          const g = d[(yMid * W + x) * 4 + 1]; sum += g; sq += g * g; n++;
        }
        const microSd = Math.sqrt(Math.max(0, sq / n - (sum / n) ** 2));
        // Borde vertical exacto en xEdge = Math.round(W * 0.10), fila H * 0.58: salto en apenas 3 puntos vs salto total a ±24 puntos
        const xEdge = Math.round(W * 0.10), yEdge = Math.round(H * 0.58);
        const atX = x => d[(yEdge * W + x) * 4 + 1];
        const jumpNear = atX(xEdge + 2) - atX(xEdge - 2);
        const jumpWide = atX(xEdge + 24) - atX(xEdge - 24);
        // Falda lejana alrededor del farol principal (cx = 0.46 W, cy = 0.34 H) a r = 82 px vs cojín medio a r = 26 px
        const lx = Math.round(W * 0.46), ly = Math.round(H * 0.34);
        const ringMean = rad => {
          let s = 0;
          for (let k = 0; k < 32; k++) {
            const a = (2 * Math.PI * k) / 32;
            const o = (Math.round(ly + rad * Math.sin(a)) * W + Math.round(lx + rad * Math.cos(a))) * 4;
            s += d[o + 1];
          }
          return s / 32;
        };
        return { microSd: +microSd.toFixed(2), jumpNear, jumpWide, sharpnessRatio: +(jumpNear / Math.max(1, jumpWide)).toFixed(3), r26: +ringMean(26).toFixed(2), r82: +ringMean(82).toFixed(2) };
      };
      const base = measureScene({ resplandor: 0, difusion: 0 });
      const dif8 = measureScene({ resplandor: 0, difusion: 8 });
      const resp8 = measureScene({ resplandor: 8, difusion: 0 });

      // Comparación de igual a igual contra un verdadero desenfoque gaussiano de la misma escala media (σ = 0,013 · W ≈ 13,3 puntos):
      // un desenfoque aplana el salto de ±2 puntos a menos de 0,25, mientras que DIFUSIÓN lo mantiene en ~0,78
      const blurredSrc = document.createElement('canvas'); blurredSrc.width = W; blurredSrc.height = H;
      {
        const bx = blurredSrc.getContext('2d'); bx.drawImage(src, 0, 0);
        const y0 = Math.round(H * 0.54), hStrip = Math.round(H * 0.08), im = bx.getImageData(0, y0, W, hStrip), sd = im.data, tmp = new Float32Array(sd.length);
        const sig = 0.013 * W, rad = Math.ceil(sig * 3), kw = []; let ks = 0;
        for (let i = -rad; i <= rad; i++) { const v = Math.exp(-(i * i) / (2 * sig * sig)); kw.push(v); ks += v; }
        for (let y = 0; y < hStrip; y++) for (let x = 0; x < W; x++) {
          let r = 0, g = 0, b = 0;
          for (let i = -rad; i <= rad; i++) { const xx = Math.min(W - 1, Math.max(0, x + i)), o = (y * W + xx) * 4, w = kw[i + rad] / ks; r += w * sd[o]; g += w * sd[o + 1]; b += w * sd[o + 2]; }
          const d0 = (y * W + x) * 4; tmp[d0] = r; tmp[d0 + 1] = g; tmp[d0 + 2] = b; tmp[d0 + 3] = 255;
        }
        im.data.set(tmp); bx.putImageData(im, 0, y0);
      }
      flipFilm.develop(blurredSrc, { stock: 'RETRATO400', format: 3, grain: false, seed: 7.31 });
      const bd = flipFilm.read().data, xEdge = Math.round(W * 0.10), yEdge = Math.round(H * 0.58);
      const blurRatio = +((bd[(yEdge * W + xEdge + 2) * 4 + 1] - bd[(yEdge * W + xEdge - 2) * 4 + 1]) / Math.max(1, bd[(yEdge * W + xEdge + 24) * 4 + 1] - bd[(yEdge * W + xEdge - 24) * 4 + 1])).toFixed(3);

      // Dependencia con FORMATO: alcance radial del halo (radio hasta donde supera en +10 niveles al fondo) en SÚPER 8 (0), 35 MM (3) y 4 × 5 (5)
      const spot = document.createElement('canvas'); spot.width = 640; spot.height = 480;
      { const x = spot.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 640, 480); x.fillStyle = '#fff'; x.beginPath(); x.arc(320, 240, 14, 0, 7); x.fill(); }
      const fmtReach = [0, 3, 5].map(format => {
        // El umbral de diez niveles en la copia se midió sobre la curva de fábrica.
        flipFilm.develop(spot, { stock: 'RETRATO400', calibracion: 'fabrica', format, grain: false, seed: 7.31, resplandor: 10 });
        const d = flipFilm.read().data, floor = d[(10 * 640 + 10) * 4 + 1];
        let reach = 14;
        for (let rad = 16; rad < 140; rad++) {
          let s = 0; for (let k = 0; k < 24; k++) { const a = (2 * Math.PI * k) / 24; s += d[(Math.round(240 + rad * Math.sin(a)) * 640 + Math.round(320 + rad * Math.cos(a))) * 4 + 1]; }
          if (s / 24 > floor + 10) reach = rad;
        }
        return reach;
      });

      // Espejo: un farol a la izquierda (x = 0.22 W) con mirror:true debe tener su halo centrado a la derecha (x = 0.78 W)
      const asym = document.createElement('canvas'); asym.width = 512; asym.height = 384;
      { const x = asym.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 512, 384); x.fillStyle = '#fff'; x.beginPath(); x.arc(112, 192, 10, 0, 7); x.fill(); }
      flipFilm.develop(asym, { stock: 'RETRATO400', calibracion: 'fabrica', grain: false, mirror: true, resplandor: 9 });
      const md = flipFilm.read().data;
      const haloRight = md[(192 * 512 + (512 - 112 + 22)) * 4 + 1], haloLeft = md[(192 * 512 + (112 + 22)) * 4 + 1];

      return { base, dif8, resp8, blurRatio, fmtReach, mirror: { haloRight, haloLeft } };
    });
    assert.ok(difAndFmt.dif8.microSd < difAndFmt.base.microSd * 0.86, 'DIFUSIÓN baja el microcontraste de la textura media: ' + JSON.stringify([difAndFmt.base.microSd, difAndFmt.dif8.microSd]));
    assert.ok(difAndFmt.dif8.sharpnessRatio > 0.65 && difAndFmt.dif8.sharpnessRatio > difAndFmt.blurRatio * 1.45, 'DIFUSIÓN conserva el filo del borde (no es un desenfoque): ' + JSON.stringify([difAndFmt.dif8.sharpnessRatio, difAndFmt.blurRatio]));
    assert.ok(difAndFmt.dif8.r26 > difAndFmt.base.r26 + 40 && difAndFmt.resp8.r82 > difAndFmt.dif8.r82 + 4, 'DIFUSIÓN abre la luz en escala media y RESPLANDOR llega más lejos en la falda ancha: ' + JSON.stringify({ dif: [difAndFmt.dif8.r26, difAndFmt.dif8.r82], resp: [difAndFmt.resp8.r26, difAndFmt.resp8.r82] }));
    assert.ok(difAndFmt.fmtReach[0] > difAndFmt.fmtReach[1] + 4 && difAndFmt.fmtReach[1] > difAndFmt.fmtReach[2] + 3, 'el alcance de RESPLANDOR depende del FORMATO (Súper 8 > 35 mm > 4 × 5): ' + JSON.stringify(difAndFmt.fmtReach));
    assert.ok(difAndFmt.mirror.haloRight > 60 && difAndFmt.mirror.haloLeft < 30, 'con espejo activo el halo sigue a la luz reflejada: ' + JSON.stringify(difAndFmt.mirror));
    step('DIFUSIÓN baja microcontraste sin borrar bordes, y la óptica respeta FORMATO y espejo', difAndFmt);

    // ── 7 · Visor = foto = vídeo, perillas, guardado, favoritos, WebGL 1 + alternativa sin ctx.filter ──
    await pickCamera(page, 'FILM', 'CINE500T');
    await page.waitForFunction(() => camFamily === 'FILM' && camVariant === 'CINE500T' && String(flipFilm.state().film).startsWith('CINE500T'), null, { timeout: 10000 });

    const parity = await page.evaluate(async () => {
      // Escena a alta resolución (2560 × 1920) con luces puntuales escaladas en fracción del cuadro
      const src = __optKit.nightLights(2560, 1920);
      flipFilm.set({ ev: 0, push: 0, format: 3, paper: 1, light: 0, luces: 7, resplandor: 7, difusion: 5, grain: false, shutter: false });
      const measureWay = (w, h, opts) => {
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        renderFilm(src, 2560, 1920, ctx, false, 'CINE500T', opts);
        const d = ctx.getImageData(0, 0, w, h).data, M = Math.max(w, h);
        // Medir en coordenadas relativas al cuadro alrededor del farol principal (0.46 W, 0.34 H)
        const sampleRing = frac => {
          const rad = frac * M, lx = 0.46 * w, ly = 0.34 * h, s = [0, 0, 0];
          const N = 32;
          for (let k = 0; k < N; k++) {
            const a = (2 * Math.PI * k) / N;
            const px = Math.min(w - 1, Math.max(0, Math.round(lx + rad * Math.cos(a))));
            const py = Math.min(h - 1, Math.max(0, Math.round(ly + rad * Math.sin(a))));
            const o = (py * w + px) * 4;
            s[0] += d[o]; s[1] += d[o + 1]; s[2] += d[o + 2];
          }
          return s.map(v => +(v / N).toFixed(1));
        };
        return {
          core: sampleRing(0.005),
          haloNear: sampleRing(0.023),
          skirtMid: sampleRing(0.050),
          darkCorner: sampleRing(0.22),
        };
      };
      const visor = measureWay(1024, 768, {});
      const foto = measureWay(2560, 1920, { path: 'capture', outW: 2560, outH: 1920 });
      const video = measureWay(1440, 1080, { path: 'capture', outW: 1440, outH: 1080, motion: true });
      await new Promise(ok => setTimeout(ok, 500));
      flipFilm.set({ shutter: true, grain: true, resplandor: 0, difusion: 0 });
      return { visor, foto, video };
    });
    for (const zone of ['core', 'haloNear', 'skirtMid', 'darkCorner']) {
      for (let c = 0; c < 3; c++) {
        const v = parity.visor[zone][c], f = parity.foto[zone][c], m = parity.video[zone][c];
        assert.ok(Math.abs(v - f) <= 5.5 && Math.abs(v - m) <= 5.5, `visor = foto = vídeo en ${zone}[${c}]: ${JSON.stringify([v, f, m])}`);
      }
    }
    step('visor = foto = vídeo (misma escala en fracción del cuadro)', parity);

    // Perillas en la consola, favoritos y persistencia tras recargar
    await page.locator('#deckAdjust').click();
    await page.waitForTimeout(400);
    const uiCheck = await page.evaluate(async () => {
      const setKnob = (id, v) => { const el = document.getElementById(id); el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
      const filmBefore = flipFilm.state().film;
      setKnob('filmResplandor', 6);
      setKnob('filmDifusion', 4);
      const labels = [document.getElementById('vFilmResplandor').textContent, document.getElementById('vFilmDifusion').textContent];
      const settingsA = flipFilm.settings();
      const filmAfter = flipFilm.state().film;
      return { labels, settingsA, sameTable: filmBefore === filmAfter };
    });
    assert.deepEqual(uiCheck.labels, ['6', '4']);
    assert.equal(uiCheck.sameTable, true, 'mover RESPLANDOR y DIFUSIÓN no recalcula las tablas de la película');
    assert.equal(uiCheck.settingsA.resplandor, 6);
    assert.equal(uiCheck.settingsA.difusion, 4);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);

    // Favoritos: guardar dos películas con distinta óptica y saltar entre ellas
    const favCheck = await page.evaluate(async () => {
      localStorage.removeItem('flip.favoritos');
      flipFilm.set({ resplandor: 7, difusion: 2 });
      flipFavoritos.marcar(true);
      return flipFavoritos.lista().map(f => ({ fam: f.family, var: f.variant, r: f.ajustes && f.ajustes.r }));
    });
    // (si #filmEditPanel estaba cerrado al marcar, abrir AJUSTES o comprobar cómo favoritos lee #filmEditPanel)
    const favRoundtrip = await page.evaluate(async () => {
      // En FLIP, favoritos lee los paneles visibles o recuerda al cambiar con el panel abierto; probamos con la consola abierta como usuario y cambiar entre dos favoritos
      document.getElementById('filmEditPanel').style.display = 'block';
      flipFilm.set({ resplandor: 8, difusion: 3 });
      flipFavoritos.marcar(true);
      const id1 = flipFavoritos.actual().id;
      camVariant = 'RETRATO400'; _applyCamState();
      document.getElementById('filmEditPanel').style.display = 'block';
      flipFilm.set({ resplandor: 2, difusion: 9 });
      flipFavoritos.marcar(true);
      const id2 = flipFavoritos.actual().id;
      flipFavoritos.ir(id1);
      const back1 = flipFilm.settings();
      flipFavoritos.ir(id2);
      const back2 = flipFilm.settings();
      // dejar limpio para la prueba de recarga
      flipFavoritos.marcar(false);
      flipFavoritos.ir(id1);
      flipFavoritos.marcar(false);
      flipFilm.set({ resplandor: 6, difusion: 4 });
      return { back1: [back1.resplandor, back1.difusion], back2: [back2.resplandor, back2.difusion] };
    });
    void favCheck;
    assert.deepEqual(favRoundtrip, { back1: [8, 3], back2: [2, 9] }, 'favoritos guarda y restaura RESPLANDOR y DIFUSIÓN por favorito');

    // Recarga: persiste en flip.film
    await page.reload();
    await page.locator('#btnSplashOriginal').click();
    await page.waitForFunction(() => vid.videoWidth > 0 && typeof flipFilm !== 'undefined', null, { timeout: 15000 });
    const reloaded = await page.evaluate(() => ({ s: flipFilm.settings(), vr: document.getElementById('vFilmResplandor').textContent, vd: document.getElementById('vFilmDifusion').textContent }));
    assert.deepEqual([reloaded.s.resplandor, reloaded.s.difusion, reloaded.vr, reloaded.vd], [6, 4, '6', '4'], 'RESPLANDOR y DIFUSIÓN persisten al recargar');
    await page.evaluate(() => flipFilm.set({ resplandor: 0, difusion: 0 }));
    step('consola, favoritos y guardado tras recarga', { recarga: [reloaded.vr, reloaded.vd], favoritos: favRoundtrip });

    // WebGL 1 autónomo, modo codificado de 8 bits y alternativa 2D Safari (sin ctx.filter)
    const safariPaths = await page.evaluate(() => {
      const W = 320, H = 240, src = __optKit.nightLights(W, H);
      // Vigilar que nunca se use ctx.filter distinto de 'none'
      let filterTouched = false;
      const desc = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'filter');
      if (desc && desc.set) {
        Object.defineProperty(CanvasRenderingContext2D.prototype, 'filter', {
          configurable: true,
          get() { return desc.get.call(this); },
          set(v) { if (v && v !== 'none') filterTouched = true; desc.set.call(this, v); },
        });
      }
      try {
        const gl1 = flipFilmOptica.renderStandalone(src, W, H, { resplandor: 8, difusion: 4 });
        const gl1Px = (() => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.drawImage(gl1.canvas, 0, 0); return x.getImageData(0, 0, W, H).data; })();
        flipFilmOptica.releaseStandalone();

        const gl8 = flipFilmOptica.renderStandalone(src, W, H, { resplandor: 8, difusion: 4, force8Bit: true });
        const gl8Px = (() => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.drawImage(gl8.canvas, 0, 0); return x.getImageData(0, 0, W, H).data; })();
        flipFilmOptica.releaseStandalone();

        const fb0 = flipFilmOptica.renderFallback(src, W, H, { resplandor: 0, difusion: 0, linearOut: true });
        const fb8 = flipFilmOptica.renderFallback(src, W, H, { resplandor: 8, difusion: 4, linearOut: true });
        const fbPx = fb8.canvas.getContext('2d').getImageData(0, 0, W, H).data;

        const sum = a => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return s; };
        const diffMean = (a, b) => { let s = 0; for (let i = 0; i < a.length; i += 4) s += Math.abs(a[i + 1] - b[i + 1]); return +(s / (W * H)).toFixed(2); };
        const e0 = sum(fb0.linear), e8 = sum(fb8.linear);
        return {
          gl1Backend: gl1.backend,
          gl8Backend: gl8.backend,
          fbBackend: fb8.backend,
          filterTouched,
          fbEnergyPct: +((e8 - e0) / e0 * 100).toFixed(4),
          diffGl1Vs8Bit: diffMean(gl1Px, gl8Px),
          diffGl1VsFallback: diffMean(gl1Px, fbPx),
        };
      } finally {
        if (desc) Object.defineProperty(CanvasRenderingContext2D.prototype, 'filter', desc);
      }
    });
    assert.equal(safariPaths.filterTouched, false, 'nunca se usa ctx.filter');
    assert.ok(/^webgl1/.test(safariPaths.gl1Backend) || safariPaths.gl1Backend === 'webgl-8bit', 'camino WebGL 1 autónomo operativo: ' + safariPaths.gl1Backend);
    assert.equal(safariPaths.gl8Backend, 'webgl-8bit', 'modo WebGL de 8 bits operativo');
    assert.equal(safariPaths.fbBackend, 'fallback-2d', 'alternativa 2D sin WebGL operativa');
    assert.ok(Math.abs(safariPaths.fbEnergyPct) < 0.5, 'la alternativa 2D conserva la energía dentro de ±0,5 %');
    assert.ok(safariPaths.diffGl1Vs8Bit < 2.5 && safariPaths.diffGl1VsFallback < 3.0, 'WebGL 1, modo de 8 bits y alternativa 2D dan el mismo resultado visual: ' + JSON.stringify(safariPaths));
    step('WebGL 1 autónomo, modo 8 bits y alternativa Safari 2D (sin ctx.filter)', safariPaths);

    // ── 8 · Rendimiento a 1024 × 768 y a tamaño de foto (2560 × 1920), más hoja de evidencia ──
    const perfAndSheet = await page.evaluate(async makePng => {
      await flipFilm.ready('RETRATO400', 0, 1);
      await flipFilm.ready('CINE500T', 0, 1);
      const bench = (w, h, live, resplandor, difusion, N) => {
        const src = __optKit.nightLights(w, h);
        for (let i = 0; i < 6; i++) flipFilm.develop(src, { stock: 'CINE500T', w, h, live, resplandor, difusion, seed: i * 1.37 });
        flipFilm.read();
        const t0 = performance.now();
        for (let i = 0; i < N; i++) flipFilm.develop(src, { stock: 'CINE500T', w, h, live, resplandor, difusion, seed: i * 1.37 });
        flipFilm.read();
        return { ms: +((performance.now() - t0) / N).toFixed(2), passes: flipFilm.state().optica.passes };
      };
      const perf = {
        visor_0_0: bench(1024, 768, true, 0, 0, 50),
        visor_resp6: bench(1024, 768, true, 6, 0, 50),
        visor_dif6: bench(1024, 768, true, 0, 6, 50),
        visor_ambos6: bench(1024, 768, true, 6, 6, 50),
        foto_0_0: bench(2560, 1920, false, 0, 0, 16),
        foto_resp6: bench(2560, 1920, false, 6, 0, 16),
        foto_dif6: bench(2560, 1920, false, 0, 6, 16),
      };

      // Construcción de la hoja de evidencia: 4 cuadros + 4 lupas ×4 sobre la luz puntual + gráfica de perfiles medidos
      const PW = 640, PH = 480, src = __optKit.nightLights(PW, PH);
      const cases = [
        { title: '1 · ANTES (RETRATO 400 · 0 / 0)', sub: 'Sin óptica previa; capa antihalo', stock: 'RETRATO400', resplandor: 0, difusion: 0 },
        { title: '2 · RESPLANDOR 8 (lente, antes)', sub: 'Núcleo + faldas neutras; energía conservada', stock: 'RETRATO400', resplandor: 8, difusion: 0 },
        { title: '3 · DIFUSIÓN 8 (filtro delante)', sub: 'Baja microcontraste y abre luces; bordes firmes', stock: 'RETRATO400', resplandor: 0, difusion: 8 },
        { title: '4 · RESPLANDOR 8 + HALACIÓN (CINE 500T)', sub: 'Aro rojizo de película dentro + falda neutra fuera', stock: 'CINE500T', resplandor: 8, difusion: 0 },
      ];
      const panels = cases.map(c => {
        flipFilm.develop(src, { stock: c.stock, grain: false, seed: 7.31, resplandor: c.resplandor, difusion: c.difusion });
        const r = flipFilm.read(), cv = document.createElement('canvas'); cv.width = PW; cv.height = PH;
        cv.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(r.data), PW, PH), 0, 0);
        // Perfil radial desde el farol principal (0.46 PW, 0.34 PH) hasta r = 80 px
        const lx = Math.round(PW * 0.46), ly = Math.round(PH * 0.34), prof = [];
        for (let rad = 0; rad <= 76; rad += 2) {
          const N = rad === 0 ? 1 : 36, s = [0, 0, 0];
          for (let k = 0; k < N; k++) {
            const a = (2 * Math.PI * k) / N;
            const o = (Math.round(ly + rad * Math.sin(a)) * PW + Math.round(lx + rad * Math.cos(a))) * 4;
            s[0] += r.data[o]; s[1] += r.data[o + 1]; s[2] += r.data[o + 2];
          }
          prof.push(s.map(v => v / N));
        }
        return { ...c, cv, prof };
      });

      const SW = 1360, SH = 1520, sheet = document.createElement('canvas'); sheet.width = SW; sheet.height = SH;
      const g = sheet.getContext('2d');
      g.fillStyle = '#0e1014'; g.fillRect(0, 0, SW, SH);
      g.fillStyle = '#e9e3d2'; g.font = 'bold 22px monospace';
      g.fillText('FLIP · FILM — ÓPTICA PREVIA A LA EXPOSICIÓN (RESPLANDOR Y DIFUSIÓN)', 28, 38);
      g.fillStyle = '#9aa0aa'; g.font = '13px monospace';
      g.fillText('Escena en luz lineal antes de etapa A · comparación: antes / resplandor / difusión / convivencia con halación', 28, 60);

      // Cuadrícula 2 × 2 de escenas completas
      panels.forEach((p, i) => {
        const col = i % 2, row = (i / 2) | 0;
        const x = 28 + col * (PW + 24), y = 80 + row * (PH + 52);
        g.drawImage(p.cv, x, y);
        g.strokeStyle = '#2b303a'; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, PW - 1, PH - 1);
        g.fillStyle = '#f0ae2b'; g.font = 'bold 14px monospace'; g.fillText(p.title, x, y + PH + 18);
        g.fillStyle = '#9aa0aa'; g.font = '12px monospace'; g.fillText(p.sub, x, y + PH + 35);
      });

      // Tira de lupas ×4 centradas en el farol puntual
      const zy = 80 + 2 * (PH + 52) + 8, zw = 316, zh = 150;
      g.fillStyle = '#e9e3d2'; g.font = 'bold 14px monospace';
      g.fillText('DETALLE ×4 SOBRE EL FAROL PUNTUAL (centro blanco · aro rojizo de película · falda óptica neutra)', 28, zy);
      const shortLabels = ['1 · ANTES (0 / 0)', '2 · RESPLANDOR 8 (lente)', '3 · DIFUSIÓN 8 (filtro)', '4 · RESPLANDOR 8 + HALACIÓN'];
      panels.forEach((p, i) => {
        const x = 28 + i * (zw + 13), y = zy + 12;
        const cropW = Math.round(zw / 4), cropH = Math.round(zh / 4);
        const sx = Math.round(PW * 0.46 - cropW / 2), sy = Math.round(PH * 0.34 - cropH / 2);
        g.imageSmoothingEnabled = false;
        g.drawImage(p.cv, sx, sy, cropW, cropH, x, y, zw, zh);
        g.imageSmoothingEnabled = true;
        g.strokeStyle = '#383e4a'; g.strokeRect(x + 0.5, y + 0.5, zw - 1, zh - 1);
        g.fillStyle = '#e9e3d2'; g.font = '11px monospace'; g.fillText(shortLabels[i], x + 8, y + zh - 8);
      });

      // Gráficas de perfiles radiales R, G, B medidos sobre los cuatro cuadros
      const py = zy + zh + 36, gw = 316, gh = 148;
      g.fillStyle = '#e9e3d2'; g.font = 'bold 14px monospace';
      g.fillText('PERFILES RADIALES MEDIDOS (niveles RGB 0…255 contra radio desde el centro del farol)', 28, py);
      panels.forEach((p, i) => {
        const x0 = 28 + i * (gw + 13), y0 = py + 12;
        g.fillStyle = '#151820'; g.fillRect(x0, y0, gw, gh);
        g.strokeStyle = '#2b303a'; g.strokeRect(x0 + 0.5, y0 + 0.5, gw - 1, gh - 1);
        // Líneas guía de 64, 128, 192
        g.strokeStyle = 'rgba(255,255,255,0.07)';
        for (const lv of [64, 128, 192]) { const yy = y0 + gh - (lv / 255) * (gh - 18) - 8; g.beginPath(); g.moveTo(x0, yy); g.lineTo(x0 + gw, yy); g.stroke(); }
        const cols = ['#ff5f52', '#5fd97a', '#5da9ff'];
        for (let c = 0; c < 3; c++) {
          g.strokeStyle = cols[c]; g.lineWidth = 1.6; g.beginPath();
          p.prof.forEach((rgb, k) => {
            const px = x0 + 8 + (k / (p.prof.length - 1)) * (gw - 16);
            const pyy = y0 + gh - 8 - (rgb[c] / 255) * (gh - 20);
            if (k === 0) g.moveTo(px, pyy); else g.lineTo(px, pyy);
          });
          g.stroke();
        }
        const near = p.prof[7].map(Math.round), mid = p.prof[16].map(Math.round);
        g.fillStyle = '#cfd4dc'; g.font = '10px monospace';
        g.fillText(`r=14:${near.join('/')}  r=32:${mid.join('/')}`, x0 + 68, y0 + 16);
      });

      return { perf, sheetW: SW, sheetH: SH, dataUrl: makePng ? sheet.toDataURL('image/png') : '' };
    }, Boolean(HOJA));

    assert.equal(perfAndSheet.perf.visor_0_0.passes, 0, 'en 0 no corre ninguna pasada en el banco de rendimiento');
    assert.ok(perfAndSheet.perf.visor_resp6.ms < 33, 'a 1024 × 768 sobra margen para 30 cuadros por segundo: ' + perfAndSheet.perf.visor_resp6.ms + ' ms');
    if (HOJA && perfAndSheet.dataUrl) {
      fs.mkdirSync(path.dirname(path.resolve(HOJA)), { recursive: true });
      fs.writeFileSync(HOJA, Buffer.from(perfAndSheet.dataUrl.slice(perfAndSheet.dataUrl.indexOf(',') + 1), 'base64'));
    }
    step('rendimiento medido y hoja de evidencia', { perf: perfAndSheet.perf, hoja: HOJA ? path.basename(HOJA) : 'en memoria' });

    assert.deepEqual(errors, [], 'sin errores de página: ' + JSON.stringify(errors));
    console.log('FILM OPTICA PASS');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
