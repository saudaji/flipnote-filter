'use strict';
// Costo de GRABAR, cámara por cámara: visor y toma se pintan por turnos, como en una grabación, y se cuenta cuántas veces
// por cuadro cambia de tamaño un lienzo o se aparta una textura nueva (lo que en el teléfono para el hilo) y cuánto tarda.
// Con --igual no mide: compara las dos versiones punto por punto (visor y toma, 8 cuadros), con el reloj y el azar fijos
// desde que se abre la cámara y la misma escena. Conviene pasar primero la misma URL dos veces: es el control.
// Con --sin-visor solo se pinta la toma (el visor la copia, como graba COMIC desde la rama de video).
//   node tools/motor/toma.cjs URL_A [URL_B] [--solo COMIC,ESPECTRO] [--cuadros 24] [--toma 1080x1920] [--sin-visor] [--igual] [--json salida.json]
const { launch, openFlip } = require('../../tests/lib/harness.cjs');
const fs = require('node:fs');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i < 0 ? d : process.argv[i + 1]; };
const urls = process.argv.slice(2).filter(a => /^https?:/.test(a)), solo = arg('--solo', '').split(',').filter(Boolean), N = +arg('--cuadros', 24);
const SIN = process.argv.includes('--sin-visor'), IGUAL = process.argv.includes('--igual');
const [TW, TH] = arg('--toma', '1080x1920').split('x').map(Number);
(async () => {
  const browser = await launch(), pages = [], out = {};
  try {
    for (const url of urls) {
      const o = await openFlip(browser, { url, sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 30 } });
      await o.page.evaluate(async () => {
        await _flipAllLoaded(); cameraRunning = false;
        const M = window.__medida = { lienzo: 0, textura: 0 };
        for (const lado of ['width', 'height']) {
          const d = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, lado);
          Object.defineProperty(HTMLCanvasElement.prototype, lado, { ...d, set(v) { if (d.get.call(this) !== v) M.lienzo++; d.set.call(this, v); } });
        }
        for (const G of [WebGLRenderingContext, WebGL2RenderingContext]) {
          const f = G.prototype.texImage2D;
          G.prototype.texImage2D = function (...a) { if (a.length === 9 && a[8] === null) M.textura++; return f.apply(this, a); };
        }
      });
      pages.push(o.page);
    }
    const list = await pages[0].evaluate(solo => Object.entries(CAM_FAMILIES).flatMap(([f, c]) => c.variants.map(v => [f, v.id])).filter(([f]) => f !== 'SLHT' && (!solo.length || solo.includes(f))), solo);
    const mide = (page, f, v) => page.evaluate(async ([f, v, N, TW, TH, SIN, IGUAL]) => {
      const pn = performance.now, mr = Math.random; let reloj = 1e6, azar = 7;
      if (IGUAL) { performance.now = () => reloj; Math.random = () => (azar = (azar * 16807) % 2147483647) / 2147483647; if (window._camEngineCore) _camEngineCore.sessionSeed = 7; }
      _setCamFamily(f); camVariant = v; _applyCamState(); cameraRunning = false;
      // escena quieta, igual en las dos versiones
      const src = document.createElement('canvas'); src.width = 720; src.height = 1280; const g = src.getContext('2d');
      const grad = g.createLinearGradient(0, 0, 720, 1280); grad.addColorStop(0, '#e8c9a0'); grad.addColorStop(0.5, '#4a6fa5'); grad.addColorStop(1, '#161a20');
      g.fillStyle = grad; g.fillRect(0, 0, 720, 1280);
      for (let i = 0; i < 60; i++) { g.fillStyle = `hsl(${i * 47 % 360} 60% ${20 + i * 13 % 60}%)`; g.beginPath(); g.arc(i * 131 % 720, i * 197 % 1280, 20 + i * 7 % 70, 0, 7); g.fill(); }
      const toma = document.createElement('canvas'); toma.width = TW; toma.height = TH; const tc = toma.getContext('2d');
      const antesToma = globalThis.flipToma;
      const pinta = (cual, t, k) => cual
        ? _renderCamEngineFrame(src, 720, 1280, tc, false, { path: 'capture', now: t, outW: TW, outH: TH, motion: true, own: true, cuadro: k })
        : _renderCamEngineFrame(src, 720, 1280, ctxD, false, { path: 'preview', now: t, own: true });
      const huella = c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 2166136261; for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i], 16777619); return h >>> 0; };
      const uno = k => { const t = performance.now(); if (!SIN) pinta(0, t, k); pinta(1, t, k); const js = performance.now() - t; ctxD.getImageData(0, 0, 1, 1); tc.getImageData(0, 0, 1, 1); return [js, performance.now() - t]; };
      if (IGUAL) {
        const huellas = [];
        globalThis.flipToma = { ...(antesToma || {}), activa: 0 };
        try {
          for (let i = 0; i < 3; i++) { reloj += 40; pinta(0, reloj, 0); await new Promise(r => setTimeout(r, 20)); }
          flipToma.activa = 1;
          for (let i = 0; i < 8; i++) { reloj += 40; if (!SIN) pinta(0, reloj, i); pinta(1, reloj, i); huellas.push(huella(display), huella(toma)); await new Promise(r => setTimeout(r, 20)); }
          flipToma.activa = 0; reloj += 40; pinta(0, reloj, 0); huellas.push(huella(display));      // (el visor al cerrar la toma)
        } finally { globalThis.flipToma = antesToma; performance.now = pn; Math.random = mr; }
        return { huellas };
      }
      for (let i = 0; i < 3; i++) { pinta(0, performance.now(), 0); await new Promise(r => setTimeout(r, 34)); }
      globalThis.flipToma = { ...(antesToma || {}), activa: 1 };
      const m = l => +l.sort((a, b) => a - b)[l.length >> 1].toFixed(2), js = [], total = [];
      let cuenta;
      try {
        for (let i = 0; i < 4; i++) { uno(i); await new Promise(r => setTimeout(r, 34)); }
        const a = { ...__medida };
        for (let i = 0; i < N; i++) { const [x, y] = uno(i + 4); js.push(x); total.push(y); await new Promise(r => setTimeout(r, 4)); }
        cuenta = [(__medida.lienzo - a.lienzo) / N, (__medida.textura - a.textura) / N];
      } finally { globalThis.flipToma = antesToma; }
      return { js: m(js), total: m(total), lienzo: cuenta[0], textura: cuenta[1], visor: [display.width, display.height] };
    }, [f, v, N, TW, TH, SIN, IGUAL]);
    if (IGUAL) console.log('cámara'.padEnd(26) + 'cuadros distintos (visor y toma)');
    else console.log('cámara'.padEnd(26) + urls.map((u, i) => ('AB'[i] + ' js / total ms · lienzo/textura').padStart(38)).join(''));
    for (const [f, v] of list) {
      const r = []; for (const p of pages) r.push(await mide(p, f, v));
      out[f + '/' + v] = r;
      if (IGUAL) { const n = r[0].huellas.filter((h, i) => h !== r[1].huellas[i]).length; console.log((f + '/' + v).padEnd(26) + (n ? n + ' de ' + r[0].huellas.length : 'idéntica')); }
      else console.log((f + '/' + v).padEnd(26) + r.map(x => (x.js + ' / ' + x.total + ' · ' + x.lienzo.toFixed(1) + '/' + x.textura.toFixed(1)).padStart(38)).join(''));
    }
    if (arg('--json')) fs.writeFileSync(arg('--json'), JSON.stringify(out, null, 1));
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
