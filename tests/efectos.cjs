// Pruebas dirigidas del motor de efectos de ESTUDIO II (docs/efectos.js). Incluye los de capa sola: PÍXEL (bloques de
// borde limpio, tramado, centelleo discreto), GRANO (quieto, se come la orilla) y CASETE con caja (las ráfagas se ven
// fuera de la letra, dentro de su caja, y solo en su momento).
// Uso: FLIP_URL=http://127.0.0.1:8811 node tests/efectos.cjs
'use strict';
const assert = require('node:assert/strict');
const { launch } = require('./lib/harness.cjs');

const BASE_URL = (process.env.FLIP_URL || 'http://127.0.0.1:8811').replace(/\/$/, '');

async function run() {
  const browser = await launch({
    args: ['--use-gl=angle', '--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(String(e && e.message || e)));
    page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()); });

    await page.setContent(
      '<!doctype html><html><head><link rel="icon" href="data:,"></head>' +
      '<body><canvas id="c" width="512" height="640"></canvas></body></html>'
    );
    await page.addScriptTag({ url: BASE_URL + '/efectos.js' });

    const res = await page.evaluate(() => {
      const api = window.flipEfectos;
      if (!api) throw new Error('window.flipEfectos no existe');

      // 1 · Contrato público lista()
      const list = api.lista();
      const expectedIds = [
        'malla', 'lineas', 'desfase', 'estirar', 'escurrir',
        'engordar', 'fluir', 'tritono', 'casete', 'acabado', 'pixel', 'grano',
      ];
      const ids = list.map(e => e.id);
      const mandosOk = list.every(e =>
        typeof e.id === 'string' &&
        typeof e.nombre === 'string' &&
        Array.isArray(e.mandos) &&
        e.mandos.length >= 1 && e.mandos.length <= 3 &&
        e.mandos.every(m =>
          typeof m.id === 'string' && typeof m.nombre === 'string' &&
          typeof m.min === 'number' && typeof m.max === 'number' &&
          typeof m.def === 'number' && m.min <= m.def && m.def <= m.max
        )
      );
      // Inmutabilidad de lista()
      list[0].mandos[0].def = 999;
      const list2 = api.lista();
      const immutableOk = list2[0].mandos[0].def !== 999;

      const canvas = document.getElementById('c');
      const gl = canvas.getContext('webgl2', {
        alpha: true, antialias: false, depth: false, stencil: false,
        premultipliedAlpha: false, preserveDrawingBuffer: true,
      });
      if (!gl) throw new Error('WebGL 2 no disponible');

      const renderer = (() => {
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      })();

      // Instrumentación de recursos GPU para verificar suelta() sin fugas
      const live = {
        tex: new Set(), fbo: new Set(), prog: new Set(),
        sh: new Set(), vao: new Set(), buf: new Set(),
      };
      let track = false;
      const wrap = (cName, dName, set) => {
        const oc = gl[cName].bind(gl);
        const od = gl[dName].bind(gl);
        gl[cName] = (...a) => { const o = oc(...a); if (track) set.add(o); return o; };
        gl[dName] = o => { set.delete(o); return od(o); };
      };
      wrap('createTexture', 'deleteTexture', live.tex);
      wrap('createFramebuffer', 'deleteFramebuffer', live.fbo);
      wrap('createProgram', 'deleteProgram', live.prog);
      wrap('createShader', 'deleteShader', live.sh);
      wrap('createVertexArray', 'deleteVertexArray', live.vao);
      wrap('createBuffer', 'deleteBuffer', live.buf);

      // Recursos centinela del llamador para comprobar restauración de estado WebGL 2
      const mkHostTex = () => {
        const t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 4, 4, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        return t;
      };
      const hostTex = [mkHostTex(), mkHostTex(), mkHostTex(), mkHostTex()];
      const hostFbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, hostFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, hostTex[0], 0);
      const hostVao = gl.createVertexArray();
      const hostVbo = gl.createBuffer();
      const mkHostProg = () => {
        const vs = gl.createShader(gl.VERTEX_SHADER);
        gl.shaderSource(vs, '#version 300 es\nvoid main(){gl_Position=vec4(0.0);}');
        gl.compileShader(vs);
        const fs = gl.createShader(gl.FRAGMENT_SHADER);
        gl.shaderSource(fs, '#version 300 es\nprecision lowp float;out vec4 o;void main(){o=vec4(1.0);}');
        gl.compileShader(fs);
        const p = gl.createProgram();
        gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p);
        gl.deleteShader(vs); gl.deleteShader(fs);
        return p;
      };
      const hostProg = mkHostProg();

      function applySentinelState() {
        gl.bindFramebuffer(gl.FRAMEBUFFER, hostFbo);
        gl.viewport(7, 11, 213, 179);
        gl.useProgram(hostProg);
        gl.bindVertexArray(hostVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, hostVbo);
        for (let u = 0; u < 4; u++) {
          gl.activeTexture(gl.TEXTURE0 + u);
          gl.bindTexture(gl.TEXTURE_2D, hostTex[u]);
        }
        gl.activeTexture(gl.TEXTURE2);
        gl.enable(gl.BLEND);
        gl.enable(gl.DEPTH_TEST);
        gl.enable(gl.SCISSOR_TEST);
        gl.enable(gl.CULL_FACE);
        gl.colorMask(true, false, true, false);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 2);
      }

      function readGLState() {
        const activeTex = gl.getParameter(gl.ACTIVE_TEXTURE);
        const tex2d = [];
        for (let u = 0; u < 4; u++) {
          gl.activeTexture(gl.TEXTURE0 + u);
          tex2d.push(gl.getParameter(gl.TEXTURE_BINDING_2D));
        }
        gl.activeTexture(activeTex);
        return {
          fbo: gl.getParameter(gl.FRAMEBUFFER_BINDING),
          viewport: Array.from(gl.getParameter(gl.VIEWPORT)),
          prog: gl.getParameter(gl.CURRENT_PROGRAM),
          vao: gl.getParameter(gl.VERTEX_ARRAY_BINDING),
          vbo: gl.getParameter(gl.ARRAY_BUFFER_BINDING),
          activeTex,
          tex2d,
          blend: gl.isEnabled(gl.BLEND),
          depth: gl.isEnabled(gl.DEPTH_TEST),
          scissor: gl.isEnabled(gl.SCISSOR_TEST),
          cull: gl.isEnabled(gl.CULL_FACE),
          colorMask: Array.from(gl.getParameter(gl.COLOR_WRITEMASK)),
          unpackAlign: gl.getParameter(gl.UNPACK_ALIGNMENT),
        };
      }

      function sameState(a, b) {
        return (
          a.fbo === b.fbo &&
          a.prog === b.prog &&
          a.vao === b.vao &&
          a.vbo === b.vbo &&
          a.activeTex === b.activeTex &&
          a.blend === b.blend &&
          a.depth === b.depth &&
          a.scissor === b.scissor &&
          a.cull === b.cull &&
          a.unpackAlign === b.unpackAlign &&
          JSON.stringify(a.viewport) === JSON.stringify(b.viewport) &&
          JSON.stringify(a.colorMask) === JSON.stringify(b.colorMask) &&
          a.tex2d.every((t, i) => t === b.tex2d[i])
        );
      }

      // 2 · crea(gl) conserva el estado GL intacto
      applySentinelState();
      const beforeCrea = readGLState();
      track = true;
      const motor = api.crea(gl);
      track = false;
      const afterCrea = readGLState();
      const creaStateOk = sameState(beforeCrea, afterCrea);

      // Texturas de entrada y FBO de salida para pruebas funcionales (320×400 rápido y nítido)
      const TW = 320, TH = 400;
      const inCanvas = document.createElement('canvas');
      inCanvas.width = TW; inCanvas.height = TH;
      const ctx = inCanvas.getContext('2d');
      ctx.clearRect(0, 0, TW, TH);
      ctx.fillStyle = '#f6f4ee';
      ctx.font = '900 84px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('FLiP', TW * 0.5, TH * 0.42);

      const srcTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, srcTex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, inCanvas);

      const dstTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, dstTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, TW, TH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      const dstFbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, dstFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, dstTex, 0);

      function renderPixels(id, ajustes, t) {
        applySentinelState();
        const stBefore = readGLState();
        track = true;
        motor.aplica(srcTex, TW, TH, id, ajustes, t, dstFbo);
        track = false;
        const stAfter = readGLState();
        const stateOk = sameState(stBefore, stAfter);

        // Verificar parámetros intactos de srcTex
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, srcTex);
        const texParamsOk =
          gl.getTexParameter(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S) === gl.REPEAT &&
          gl.getTexParameter(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T) === gl.REPEAT &&
          gl.getTexParameter(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER) === gl.NEAREST &&
          gl.getTexParameter(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER) === gl.NEAREST;

        gl.bindFramebuffer(gl.FRAMEBUFFER, dstFbo);
        gl.pixelStorei(gl.PACK_ALIGNMENT, 4);
        const px = new Uint8Array(TW * TH * 4);
        gl.readPixels(0, 0, TW, TH, gl.RGBA, gl.UNSIGNED_BYTE, px);
        return { px, stateOk, texParamsOk };
      }

      function maxDiff(a, b) {
        let m = 0;
        for (let i = 0; i < a.length; i++) {
          const d = Math.abs(a[i] - b[i]);
          if (d > m) m = d;
        }
        return m;
      }

      function meanDiff(a, b) {
        let s = 0;
        for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
        return s / a.length;
      }

      const palDark = ['#0d0f16', '#f5f2ea', '#ff2878', '#14e0c8', '#fff0b8'];
      const palLight = ['#f4f1e8', '#161b2e', '#ff2d55', '#0084ff', '#ffd046'];

      // Alfa de la entrada para verificar transparencia fuera de la forma
      const inData = ctx.getImageData(0, 0, TW, TH).data;
      const inAlphaGl = new Uint8Array(TW * TH);
      for (let y = 0; y < TH; y++) {
        const srcY = TH - 1 - y;
        for (let x = 0; x < TW; x++) {
          inAlphaGl[y * TW + x] = inData[(srcY * TW + x) * 4 + 3];
        }
      }

      const perEffect = {};
      const strictAlphaIds = new Set(['malla', 'tritono', 'acabado']);

      for (const id of expectedIds) {
        const aj = { paleta: palDark, semilla: 42, capaId: 'test-capa' };
        const r0 = renderPixels(id, aj, 0.0);
        const r0b = renderPixels(id, aj, 0.0);
        const r1 = renderPixels(id, aj, 1.0);
        const rMid = renderPixels(id, aj, id === 'casete' ? 0.16 : 0.50);
        const tCheck = id === 'casete' ? 0.16 : 0.0;
        const rBasePal = id === 'casete' ? rMid : r0;
        const rAlt = renderPixels(id, { paleta: palLight, semilla: 42, capaId: 'test-capa' }, tCheck);

        const detDiff = maxDiff(r0.px, r0b.px);
        const loopDiff = maxDiff(r0.px, r1.px);
        const animDiff = meanDiff(r0.px, rMid.px);
        const palDiff = meanDiff(rBasePal.px, rAlt.px);
        const palMaxDiff = maxDiff(rBasePal.px, rAlt.px);

        // Comprobar transparencia exterior
        let strictAlphaLeak = 0;
        if (strictAlphaIds.has(id)) {
          for (let i = 0; i < TW * TH; i++) {
            if (inAlphaGl[i] === 0 && r0.px[i * 4 + 3] > 0) strictAlphaLeak++;
          }
        }
        // Esquinas lejanas (8×8 en las 4 esquinas): ningún efecto debe pintar fuera de su alcance
        let cornerAlphaMax = 0;
        const corners = [
          [0, 0], [TW - 8, 0], [0, TH - 8], [TW - 8, TH - 8],
        ];
        for (const [cx, cy] of corners) {
          for (let dy = 0; dy < 8; dy++) {
            for (let dx = 0; dx < 8; dx++) {
              const a = r0.px[((cy + dy) * TW + (cx + dx)) * 4 + 3];
              if (a > cornerAlphaMax) cornerAlphaMax = a;
            }
          }
        }

        // Comprobar que el efecto pintó píxeles no vacíos dentro de la capa
        let nonZeroAlpha = 0;
        for (let i = 0; i < TW * TH; i++) if (r0.px[i * 4 + 3] > 10) nonZeroAlpha++;

        perEffect[id] = {
          stateOk: r0.stateOk && rMid.stateOk,
          texParamsOk: r0.texParamsOk && rMid.texParamsOk,
          detDiff,
          loopDiff,
          animDiff: +animDiff.toFixed(4),
          palDiff: +palDiff.toFixed(4),
          palMaxDiff,
          strictAlphaLeak,
          cornerAlphaMax,
          nonZeroAlpha,
        };
      }

      // PÍXEL: alfa limpia (0 o 255), bloques parejos (B = 6 px con alto 70), y el centelleo cambia pocos bloques
      const B = 6, pA = renderPixels('pixel', { paleta: palDark, semilla: 42, alto: 70 }, 0.0), pB = renderPixels('pixel', { paleta: palDark, semilla: 42, alto: 70 }, 0.25);
      let pixelAlfaSucia = 0, pixelBloquesDisparejos = 0, pixelDentro = 0, pixelCambian = 0;
      for (let i = 0; i < TW * TH; i++) { const a = pA.px[i * 4 + 3]; if (a !== 0 && a !== 255) pixelAlfaSucia++; if (a) pixelDentro++; if (pA.px[i * 4] !== pB.px[i * 4] || pA.px[i * 4 + 1] !== pB.px[i * 4 + 1] || pA.px[i * 4 + 2] !== pB.px[i * 4 + 2]) pixelCambian++; }
      for (let by = 0; by + B <= TH; by += B) for (let bx = 0; bx + B <= TW; bx += B) {
        const a0 = pA.px[(by * TW + bx) * 4 + 3];
        for (let y = by; y < by + B; y++) for (let x = bx; x < bx + B; x++) if (pA.px[(y * TW + x) * 4 + 3] !== a0) { pixelBloquesDisparejos++; y = by + B; break; }
      }
      // GRANO: quieto (igual en todo el bucle y sin tiempo), se come la orilla y mueve la luz de dentro
      const aj = { semilla: 42, cantidad: 0.6, tam: 0.5 }, g0 = renderPixels('grano', aj, 0.0), g1 = renderPixels('grano', aj, 0.5), gq = renderPixels('grano', { ...aj, quieto: true }, null);
      const granoQuieto = Math.max(maxDiff(g0.px, g1.px), maxDiff(g0.px, gq.px));
      let granoOrilla = 0, lum = [];
      for (let i = 0; i < TW * TH; i++) {
        if (Math.abs(g0.px[i * 4 + 3] - inAlphaGl[i]) > 40) granoOrilla++;
        if (inAlphaGl[i] === 255 && g0.px[i * 4 + 3] === 255) lum.push(g0.px[i * 4] * .3 + g0.px[i * 4 + 1] * .59 + g0.px[i * 4 + 2] * .11);
      }
      const media = lum.reduce((a, b) => a + b, 0) / lum.length, granoLuz = Math.sqrt(lum.reduce((a, b) => a + (b - media) ** 2, 0) / lum.length);
      // CASETE con caja (la de la palabra, en uv): en la ráfaga hay franjas fuera de la letra, dentro de la caja; fuera
      // de la ráfaga solo el corrimiento de color de siempre (el mismo que sin caja)
      const caja = [0.05, 0.42, 0.95, 0.74], fuera = r => { let n = 0; for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) { const i = y * TW + x, u = x / TW, v = y / TH; if (inAlphaGl[i] === 0 && r.px[i * 4 + 3] > 0 && u > caja[0] + .08 && u < caja[2] - .08 && v > caja[1] + .02 && v < caja[3] - .02) n++; } return n; };
      const caseteCaja = { rafaga: fuera(renderPixels('casete', { paleta: palDark, semilla: 42, caja }, 0.16)), calma: fuera(renderPixels('casete', { paleta: palDark, semilla: 42, caja }, 0.5)), sinCaja: fuera(renderPixels('casete', { paleta: palDark, semilla: 42 }, 0.5)) };

      // Verificar casete quieto vs t=0 (sin ráfagas) y ráfaga activa en t=0.16
      const casQuiet = renderPixels('casete', { paleta: palDark, semilla: 42, quieto: true }, null);
      const casT0 = renderPixels('casete', { paleta: palDark, semilla: 42 }, 0.0);
      const caseteQuietMatch = maxDiff(casQuiet.px, casT0.px);

      // Errores esperados (id desconocido)
      let unknownThrew = false;
      try {
        motor.aplica(srcTex, TW, TH, 'inexistente', {}, 0, dstFbo);
      } catch (_) { unknownThrew = true; }

      // 3 · Costo por cuadro a 1080×1350 (presupuesto ≤ 8 ms en esta Mac, sincronía real readPixels 1×1)
      const BW = 1080, BH = 1350;
      const benchCanvas = document.createElement('canvas');
      benchCanvas.width = BW; benchCanvas.height = BH;
      const bctx = benchCanvas.getContext('2d');
      bctx.fillStyle = '#f5f4f0';
      bctx.font = '900 260px sans-serif';
      bctx.textAlign = 'center';
      bctx.textBaseline = 'middle';
      bctx.fillText('FLiP', BW * 0.5, BH * 0.36);

      const bSrc = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, bSrc);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, benchCanvas);

      const bDst = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, bDst);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, BW, BH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      const bFbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, bFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, bDst, 0);

      const syncPx = new Uint8Array(4);
      const bench1080 = {};
      for (const id of expectedIds) {
        const aj = { paleta: palDark, semilla: 42, capaId: 'bench-1080' };
        track = true;
        motor.aplica(bSrc, BW, BH, id, aj, 0.25, bFbo);
        track = false;
        gl.bindFramebuffer(gl.FRAMEBUFFER, bFbo);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, syncPx);

        const N = 11;
        const ts = [];
        for (let i = 0; i < N; i++) {
          const t0 = performance.now();
          track = true;
          motor.aplica(bSrc, BW, BH, id, aj, i / N, bFbo);
          track = false;
          gl.bindFramebuffer(gl.FRAMEBUFFER, bFbo);
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, syncPx);
          ts.push(performance.now() - t0);
        }
        ts.sort((a, b) => a - b);
        bench1080[id] = +ts[Math.floor(ts.length / 2)].toFixed(2);
      }

      const glErrBeforeDispose = gl.getError();

      // 4 · suelta() sin fugas e idempotencia
      const liveBeforeDispose = {
        tex: live.tex.size, fbo: live.fbo.size, prog: live.prog.size,
        sh: live.sh.size, vao: live.vao.size, buf: live.buf.size,
      };
      motor.suelta();
      motor.suelta(); // segunda llamada segura
      const liveAfterDispose = {
        tex: live.tex.size, fbo: live.fbo.size, prog: live.prog.size,
        sh: live.sh.size, vao: live.vao.size, buf: live.buf.size,
      };

      let afterDisposeThrew = false;
      try {
        motor.aplica(srcTex, TW, TH, 'malla', {}, 0, dstFbo);
      } catch (_) { afterDisposeThrew = true; }

      const glErrAfterDispose = gl.getError();

      // Limpiar recursos de la prueba
      gl.deleteFramebuffer(bFbo); gl.deleteTexture(bDst); gl.deleteTexture(bSrc);
      gl.deleteFramebuffer(dstFbo); gl.deleteTexture(dstTex); gl.deleteTexture(srcTex);
      gl.deleteFramebuffer(hostFbo); hostTex.forEach(t => gl.deleteTexture(t));
      gl.deleteVertexArray(hostVao); gl.deleteBuffer(hostVbo); gl.deleteProgram(hostProg);

      return {
        renderer,
        ids,
        expectedIds,
        mandosOk,
        immutableOk,
        creaStateOk,
        perEffect,
        caseteQuietMatch,
        pixel: { pixelAlfaSucia, pixelBloquesDisparejos, pixelDentro, pixelCambian },
        grano: { granoQuieto, granoOrilla, granoLuz: +granoLuz.toFixed(2) },
        caseteCaja,
        unknownThrew,
        afterDisposeThrew,
        bench1080,
        liveBeforeDispose,
        liveAfterDispose,
        glErrBeforeDispose,
        glErrAfterDispose,
      };
    });

    assert.deepEqual(errors, [], 'Errores en página: ' + errors.join('; '));
    assert.deepEqual(res.ids, res.expectedIds, 'Catálogo de 12 efectos');
    assert.equal(res.mandosOk, true, 'Mandos válidos (1..3 por efecto)');
    assert.equal(res.immutableOk, true, 'lista() devuelve copias frescas');
    assert.equal(res.creaStateOk, true, 'crea(gl) preserva estado WebGL 2');
    assert.equal(res.unknownThrew, true, 'id desconocido lanza error');
    assert.equal(res.afterDisposeThrew, true, 'aplica tras suelta() lanza error');
    assert.equal(res.caseteQuietMatch, 0, 'casete quieto == t=0 sin ráfagas');
    assert.equal(res.glErrBeforeDispose, 0, 'Sin gl.getError() durante ejecución');
    assert.equal(res.glErrAfterDispose, 0, 'Sin gl.getError() tras suelta()');

    for (const id of res.expectedIds) {
      const e = res.perEffect[id];
      assert.equal(e.stateOk, true, `${id}: estado WebGL 2 intacto`);
      assert.equal(e.texParamsOk, true, `${id}: parámetros de textura de entrada intactos`);
      assert.equal(e.detDiff, 0, `${id}: determinista por semilla`);
      assert.ok(e.loopDiff < 0.5, `${id}: bucle cerrado t=0 vs t=1 (${e.loopDiff} >= 0.5)`);
      assert.equal(e.strictAlphaLeak, 0, `${id}: transparencia exterior estricta`);
      assert.equal(e.cornerAlphaMax, 0, `${id}: esquinas fuera de la forma transparentes (got ${e.cornerAlphaMax})`);
      assert.ok(e.nonZeroAlpha > 200, `${id}: produce píxeles visibles`);
      if (id === 'acabado') {
        assert.ok(e.palMaxDiff >= 2, `${id}: polvo/papel responde a cambio de paleta (maxDiff=${e.palMaxDiff})`);
      } else if (id === 'grano') {
        assert.equal(e.palMaxDiff, 0, `${id}: el grano no tiñe (es de la capa, no de la paleta)`);
      } else {
        assert.ok(e.palDiff > 0.1, `${id}: responde a cambio de paleta (diff=${e.palDiff})`);
      }
    }
    // Comprobar movimiento real en los efectos animados principales
    for (const id of ['malla', 'escurrir', 'engordar', 'fluir']) {
      assert.ok(res.perEffect[id].animDiff > 0.05, `${id}: cambia con t (diff=${res.perEffect[id].animDiff})`);
    }

    // PÍXEL, GRANO y CASETE con caja
    assert.equal(res.pixel.pixelAlfaSucia, 0, 'pixel: borde limpio, sin alfa a medias');
    assert.equal(res.pixel.pixelBloquesDisparejos, 0, 'pixel: cada bloque es parejo');
    assert.ok(res.pixel.pixelCambian > 0 && res.pixel.pixelCambian < res.pixel.pixelDentro * 0.08, 'pixel: el centelleo cambia pocos bloques: ' + JSON.stringify(res.pixel));
    assert.equal(res.grano.granoQuieto, 0, 'grano: quieto (misma semilla en todos los cuadros)');
    assert.ok(res.grano.granoOrilla > 150 && res.grano.granoLuz > 2, 'grano: se come la orilla y mueve la luz: ' + JSON.stringify(res.grano));
    assert.ok(res.caseteCaja.rafaga > res.caseteCaja.calma + 50 && res.caseteCaja.calma <= res.caseteCaja.sinCaja * 1.2 + 20, 'casete con caja: ráfagas fuera de la letra solo en su momento: ' + JSON.stringify(res.caseteCaja));

    // Cero fugas tras suelta()
    assert.ok(res.liveBeforeDispose.prog >= 10, 'Se compilaron programas GPU');
    assert.deepEqual(
      res.liveAfterDispose,
      { tex: 0, fbo: 0, prog: 0, sh: 0, vao: 0, buf: 0 },
      'suelta() libera todos los recursos GPU sin fugas'
    );

    // Presupuesto ≤ 8 ms a 1080 en la Mac
    for (const id of res.expectedIds) {
      assert.ok(
        res.bench1080[id] <= 8.0,
        `${id}: costo a 1080 (${res.bench1080[id]} ms) supera presupuesto de 8 ms`
      );
    }

    console.log('OK · tests/efectos.cjs (' + res.renderer + ')');
    console.log('  12 efectos · contrato, estado GL, determinismo, bucle (0/255), transparencia, paletas, suelta() 0 fugas');
    console.log('  píxel:', JSON.stringify(res.pixel), '· grano:', JSON.stringify(res.grano), '· casete con caja:', JSON.stringify(res.caseteCaja));
    console.log('  Costo mediana @ 1080×1350:', res.bench1080);
  } finally {
    await browser.close();
  }
}

run().catch(err => {
  console.error('FAIL · tests/efectos.cjs:', err);
  process.exit(1);
});
