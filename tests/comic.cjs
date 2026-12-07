// Pruebas dirigidas del motor COMIC (docs/comic.js).
// Uso: FLIP_URL=http://127.0.0.1:8801 node tests/comic.cjs
'use strict';
const assert = require('node:assert/strict');
const { launch } = require('./lib/harness.cjs');

const BASE_URL = (process.env.FLIP_URL || 'http://127.0.0.1:8801').replace(/\/$/, '');

async function run() {
  const browser = await launch({ args: ['--enable-webgl', '--ignore-gpu-blocklist'] });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(String(e && e.message || e)));
    page.on('console', m => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()); });

    // Carga solo comic.js sobre una página mínima servida desde docs/
    await page.setContent(`<!doctype html><html><head><link rel="icon" href="data:,"></head><body><canvas id="c" width="640" height="360"></canvas></body></html>`);
    await page.addScriptTag({ url: BASE_URL + '/comic.js' });

    const res = await page.evaluate(() => {
      const out = {};

      // 1. Contrato público
      const api = window.flipComic;
      if (!api) throw new Error('window.flipComic no existe');
      out.modos = api.MODOS;
      const defTinta = api.ajustes('TINTA');
      const defSketch = api.ajustes('SKETCH');
      out.defTintaKeys = Object.keys(defTinta).sort();
      out.defSketchKeys = Object.keys(defSketch).sort();
      out.sketchColores = defSketch.colores;
      out.sketchContorno = defSketch.contorno;

      const canvas = document.getElementById('c');
      const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false });
      if (!gl) throw new Error('WebGL 2 no disponible');

      // Contadores de recursos para verificar que suelta() no deja fugas
      const liveTex = new Set();
      const liveFbo = new Set();
      const liveProg = new Set();
      const liveVao = new Set();
      const liveBuf = new Set();
      const origCreateTex = gl.createTexture.bind(gl);
      const origDelTex = gl.deleteTexture.bind(gl);
      const origCreateFbo = gl.createFramebuffer.bind(gl);
      const origDelFbo = gl.deleteFramebuffer.bind(gl);
      const origCreateProg = gl.createProgram.bind(gl);
      const origDelProg = gl.deleteProgram.bind(gl);
      const origCreateVao = gl.createVertexArray.bind(gl);
      const origDelVao = gl.deleteVertexArray.bind(gl);
      const origCreateBuf = gl.createBuffer.bind(gl);
      const origDelBuf = gl.deleteBuffer.bind(gl);

      gl.createTexture = () => { const t = origCreateTex(); liveTex.add(t); return t; };
      gl.deleteTexture = t => { liveTex.delete(t); return origDelTex(t); };
      gl.createFramebuffer = () => { const f = origCreateFbo(); liveFbo.add(f); return f; };
      gl.deleteFramebuffer = f => { liveFbo.delete(f); return origDelFbo(f); };
      gl.createProgram = () => { const p = origCreateProg(); liveProg.add(p); return p; };
      gl.deleteProgram = p => { liveProg.delete(p); return origDelProg(p); };
      gl.createVertexArray = () => { const v = origCreateVao(); liveVao.add(v); return v; };
      gl.deleteVertexArray = v => { liveVao.delete(v); return origDelVao(v); };
      gl.createBuffer = () => { const b = origCreateBuf(); liveBuf.add(b); return b; };
      gl.deleteBuffer = b => { liveBuf.delete(b); return origDelBuf(b); };

      // 2. Estado ajeno en el contexto WebGL 2 antes de crea(gl) y dibuja(...)
      const foreignTex0 = origCreateTex();
      const foreignTex1 = origCreateTex();
      const foreignVao = origCreateVao();
      const foreignBuf = origCreateBuf();
      const foreignFbo = origCreateFbo();
      const fboColTex = origCreateTex();
      gl.bindTexture(gl.TEXTURE_2D, fboColTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 640, 360, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.bindFramebuffer(gl.FRAMEBUFFER, foreignFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, fboColTex, 0);

      // Fija estado ajeno distintivo
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(7, 11, 321, 199);
      gl.bindVertexArray(foreignVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, foreignBuf);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, foreignTex0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, foreignTex1);
      gl.activeTexture(gl.TEXTURE2);
      gl.enable(gl.BLEND);
      gl.enable(gl.SCISSOR_TEST);
      gl.colorMask(true, true, false, true);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

      function checkForeignState(tag) {
        const vp = Array.from(gl.getParameter(gl.VIEWPORT));
        if (vp.join(',') !== '7,11,321,199') throw new Error(tag + ': VIEWPORT cambió a ' + vp);
        if (gl.getParameter(gl.FRAMEBUFFER_BINDING) !== null) throw new Error(tag + ': FBO cambió');
        if (gl.getParameter(gl.VERTEX_ARRAY_BINDING) !== foreignVao) throw new Error(tag + ': VAO cambió');
        if (gl.getParameter(gl.ARRAY_BUFFER_BINDING) !== foreignBuf) throw new Error(tag + ': VBO cambió');
        if (gl.getParameter(gl.ACTIVE_TEXTURE) !== gl.TEXTURE2) throw new Error(tag + ': ACTIVE_TEXTURE cambió');
        gl.activeTexture(gl.TEXTURE0);
        if (gl.getParameter(gl.TEXTURE_BINDING_2D) !== foreignTex0) throw new Error(tag + ': TEX0 cambió');
        gl.activeTexture(gl.TEXTURE1);
        if (gl.getParameter(gl.TEXTURE_BINDING_2D) !== foreignTex1) throw new Error(tag + ': TEX1 cambió');
        gl.activeTexture(gl.TEXTURE2);
        if (!gl.isEnabled(gl.BLEND)) throw new Error(tag + ': BLEND desactivado');
        if (!gl.isEnabled(gl.SCISSOR_TEST)) throw new Error(tag + ': SCISSOR_TEST desactivado');
        const cm = Array.from(gl.getParameter(gl.COLOR_WRITEMASK));
        if (cm.join(',') !== 'true,true,false,true') throw new Error(tag + ': COLOR_WRITEMASK cambió');
        if (gl.getParameter(gl.UNPACK_ALIGNMENT) !== 1) throw new Error(tag + ': UNPACK_ALIGNMENT cambió');
      }

      const motor = api.crea(gl);
      checkForeignState('crea');
      out.statePreservedCrea = true;

      // Dibuja escena de prueba con degradados continuos, foco cromático vivo y ruido opcional
      function makeSceneTex(w, h, noiseSeed) {
        const sc = document.createElement('canvas');
        sc.width = w; sc.height = h;
        const ctx = sc.getContext('2d');
        const bg = ctx.createLinearGradient(0, 0, w, h);
        bg.addColorStop(0, '#101520');
        bg.addColorStop(0.45, '#466c9e');
        bg.addColorStop(0.78, '#4e8a52');
        bg.addColorStop(1, '#141c16');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);
        // Esfera con degradado continuo
        const g = ctx.createRadialGradient(w * 0.36, h * 0.44, w * 0.02, w * 0.40, h * 0.50, w * 0.24);
        g.addColorStop(0, '#d8e4f4');
        g.addColorStop(0.5, '#5878a8');
        g.addColorStop(1, '#10141c');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(w * 0.40, h * 0.50, w * 0.22, 0, Math.PI * 2);
        ctx.fill();
        // Foco pequeño muy vivo (acento rojo-amarillo en la derecha)
        ctx.fillStyle = '#ff2838';
        ctx.beginPath();
        ctx.arc(w * 0.76, h * 0.45, Math.min(w, h) * 0.065, 0, Math.PI * 2);
        ctx.fill();
        if (noiseSeed) {
          const img = ctx.getImageData(0, 0, w, h);
          const d = img.data;
          let s = noiseSeed >>> 0;
          for (let i = 0; i < d.length; i += 4) {
            s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
            const n = (((s >>> 16) / 65536) - 0.5) * 20;
            d[i] = Math.max(0, Math.min(255, d[i] + n));
            d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
            d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
          }
          ctx.putImageData(img, 0, 0);
        }
        const tex = origCreateTex();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sc);
        // Restaura estado ajeno tras subir la textura de prueba
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, foreignTex0);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, foreignTex1);
        gl.activeTexture(gl.TEXTURE2);
        return tex;
      }

      const src640 = makeSceneTex(640, 360, 0);

      // 3. Verifica dibuja() hacia framebuffer destino sin alterar estado ajeno
      const cfgTinta = Object.assign(api.ajustes('TINTA'), {
        tintas: ['#242e1f', '#567ab4', '#37af3d'],
        acento: '#ef3e51',
        sombreado: 'punteado',
        tamano: 0.004,
        papel: { color: '#ffffff', moteado: 0 },
        semilla: 42,
      });
      motor.dibuja(src640, 640, 360, cfgTinta, foreignFbo);
      checkForeignState('dibuja_fbo');
      out.statePreservedDibuja = true;

      // Lee píxeles del FBO destino
      function readFbo(fbo, w, h) {
        const buf = new Uint8Array(w * h * 4);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        return buf;
      }

      function uniqueColors(buf) {
        const set = new Set();
        for (let i = 0; i < buf.length; i += 4) {
          set.add((buf[i] << 16) | (buf[i + 1] << 8) | buf[i + 2]);
        }
        return set;
      }

      // 4. Solo salen las tintas pedidas (cuenta exacta de colores con moteado=0)
      const pxTinta = readFbo(foreignFbo, 640, 360);
      const colsTinta = uniqueColors(pxTinta);
      out.tintaColorCount = colsTinta.size;
      const expectedTinta = new Set([0x242e1f, 0x567ab4, 0x37af3d, 0xef3e51]);
      out.tintaOnlyRequested = Array.from(colsTinta).every(c => expectedTinta.has(c));

      // 5. El acento ocupa poco y cae en el foco rojo (x ≈ 0.76, y ≈ 0.55 en coordenadas OpenGL invertidas)
      let accCount = 0, accX = 0, accY = 0;
      for (let y = 0; y < 360; y++) {
        for (let x = 0; x < 640; x++) {
          const o = (y * 640 + x) * 4;
          if (pxTinta[o] === 0xef && pxTinta[o + 1] === 0x3e && pxTinta[o + 2] === 0x51) {
            accCount++;
            accX += x / 640;
            accY += 1 - y / 360; // pasa a top-down
          }
        }
      }
      out.accentFrac = +(accCount / (640 * 360)).toFixed(4);
      out.accentCx = accCount ? +(accX / accCount).toFixed(3) : -1;
      out.accentCy = accCount ? +(accY / accCount).toFixed(3) : -1;

      // 6. Todos los sombreados de TINTA y el modo SKETCH pintan correctamente
      const cfgRay = Object.assign({}, cfgTinta, { sombreado: 'rayado', tamano: 0.0075, acento: null });
      motor.dibuja(src640, 640, 360, cfgRay, foreignFbo);
      const colsRay = uniqueColors(readFbo(foreignFbo, 640, 360));
      out.rayadoColors = colsRay.size;

      const cfgTram = Object.assign({}, cfgTinta, { sombreado: 'tramado', tamano: 0.0036, acento: null });
      motor.dibuja(src640, 640, 360, cfgTram, foreignFbo);
      const colsTram = uniqueColors(readFbo(foreignFbo, 640, 360));
      out.tramadoColors = colsTram.size;

      const cfgSketch = Object.assign(api.ajustes('SKETCH'), {
        colores: 10,
        papel: { color: '#ffffff', moteado: 0 },
        semilla: 42,
      });
      motor.dibuja(src640, 640, 360, cfgSketch, foreignFbo);
      const pxSketch = readFbo(foreignFbo, 640, 360);
      out.sketchColorCount = uniqueColors(pxSketch).size;

      // 7. Dos cuadros seguidos de una escena quieta dan el MISMO punteado (0 píxeles distintos)
      motor.dibuja(src640, 640, 360, cfgTinta, foreignFbo);
      const f1 = readFbo(foreignFbo, 640, 360);
      motor.dibuja(src640, 640, 360, cfgTinta, foreignFbo);
      const f2 = readFbo(foreignFbo, 640, 360);
      let stillDiff = 0;
      for (let i = 0; i < f1.length; i += 4) {
        if (f1[i] !== f2[i] || f1[i + 1] !== f2[i + 1] || f1[i + 2] !== f2[i + 2]) stillDiff++;
      }
      out.stillDiffPixels = stillDiff;

      // 8. Dos cuadros con ruido de sensor distinto cambian < 3 % de los puntos
      const srcN1 = makeSceneTex(640, 360, 1001);
      const srcN2 = makeSceneTex(640, 360, 2002);
      function noiseFlipPct(cfg) {
        motor.dibuja(srcN1, 640, 360, cfg, foreignFbo);
        const a = readFbo(foreignFbo, 640, 360);
        motor.dibuja(srcN2, 640, 360, cfg, foreignFbo);
        const b = readFbo(foreignFbo, 640, 360);
        let d = 0;
        for (let i = 0; i < a.length; i += 4) {
          if (Math.abs(a[i] - b[i]) > 24 || Math.abs(a[i + 1] - b[i + 1]) > 24 || Math.abs(a[i + 2] - b[i + 2]) > 24) d++;
        }
        return +(d / (640 * 360) * 100).toFixed(2);
      }
      out.noiseFlipTintaPct = noiseFlipPct(cfgTinta);
      out.noiseFlipSketchPct = noiseFlipPct(cfgSketch);

      // 9. Visor (640×360) y foto (1280×720) dan el mismo tamaño relativo de punto (en fracción del ancho)
      function meanMicroRunFrac(buf, w, h) {
        const maxMicro = Math.max(6, Math.round(0.02 * w));
        let sum = 0, cnt = 0;
        for (let r = 0; r < 18; r++) {
          const y = Math.floor((r + 0.5) * h / 18);
          let prev = buf[(y * w) * 4] < 60;
          let run = 1;
          for (let x = 1; x < w; x++) {
            const cur = buf[(y * w + x) * 4] < 60;
            if (cur === prev) run++;
            else {
              if (run <= maxMicro) { sum += run; cnt++; }
              prev = cur; run = 1;
            }
          }
        }
        return cnt ? (sum / cnt) / w : 0;
      }

      const cfgDot = Object.assign({}, cfgTinta, { sombreado: 'tramado', tamano: 0.006, acento: null });
      motor.dibuja(src640, 640, 360, cfgDot, foreignFbo);
      const dotVisor = meanMicroRunFrac(readFbo(foreignFbo, 640, 360), 640, 360);

      // Foto 2× (1280×720) sobre destino FBO grande
      const bigFbo = origCreateFbo();
      const bigTex = origCreateTex();
      gl.bindTexture(gl.TEXTURE_2D, bigTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1280, 720, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.bindFramebuffer(gl.FRAMEBUFFER, bigFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, bigTex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);

      motor.dibuja(src640, 1280, 720, cfgDot, bigFbo);
      const dotFoto = meanMicroRunFrac(readFbo(bigFbo, 1280, 720), 1280, 720);
      out.dotVisorW = +dotVisor.toFixed(5);
      out.dotFotoW = +dotFoto.toFixed(5);
      out.dotRatio = dotFoto > 0 ? +(dotVisor / dotFoto).toFixed(3) : 0;

      // 10. Estructura: línea de tinta sobre bordes principales, limpieza sin cortes inventados,
      //     protección de piel y estabilidad temporal (< 1% en zona quieta con objeto móvil).
      function makeUploadTex(sc) {
        const tex = origCreateTex();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sc);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, foreignTex0);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, foreignTex1);
        gl.activeTexture(gl.TEXTURE2);
        return tex;
      }

      // Escena estructural: pared lisa neutra, rostro de piel con ojos y boca, y franja de pasto opcional
      function makeStructCanvas(w, h, withGrass, handPhase, noiseSeed) {
        const sc = document.createElement('canvas'); sc.width = w; sc.height = h;
        const ctx = sc.getContext('2d');
        ctx.fillStyle = '#a49b8f'; ctx.fillRect(0, 0, w, h);
        if (withGrass) {
          ctx.fillStyle = '#4e9c38'; ctx.fillRect(0, h * 0.72, w, h * 0.28);
        }
        // Cabello y hombros oscuros para dar masa de sombra real (como en retrato / exterior / roomLit)
        ctx.fillStyle = '#181412';
        ctx.beginPath(); ctx.ellipse(w * 0.35, h * 0.38, w * 0.16, h * 0.28, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(w * 0.35, h * 0.78, w * 0.22, h * 0.16, 0, Math.PI, 0); ctx.fill();
        // Rostro cálido de piel con luz lateral y rasgos interiores (ojos y boca)
        const sk = ctx.createLinearGradient(w * 0.22, 0, w * 0.48, 0);
        sk.addColorStop(0, '#f0c2a0'); sk.addColorStop(1, '#a06c50');
        ctx.fillStyle = sk;
        ctx.beginPath(); ctx.ellipse(w * 0.35, h * 0.42, w * 0.12, h * 0.24, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#181412';
        ctx.beginPath(); ctx.arc(w * 0.31, h * 0.38, w * 0.012, 0, Math.PI * 2); ctx.arc(w * 0.39, h * 0.38, w * 0.012, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#6c2e28'; ctx.lineWidth = Math.max(2, w * 0.006);
        ctx.beginPath(); ctx.arc(w * 0.35, h * 0.46, w * 0.045, 0.2 * Math.PI, 0.8 * Math.PI); ctx.stroke();
        // Objeto móvil en el extremo derecho para prueba de video
        if (handPhase != null) {
          const hx = w * (0.80 + 0.07 * Math.sin(handPhase));
          const hy = h * (0.52 + 0.04 * Math.cos(handPhase * 2));
          ctx.fillStyle = '#d9a583';
          ctx.fillRect(hx - w * 0.04, hy - h * 0.14, w * 0.08, h * 0.28);
        }
        if (noiseSeed) {
          const img = ctx.getImageData(0, 0, w, h), d = img.data;
          let s = noiseSeed >>> 0;
          for (let i = 0; i < d.length; i += 4) {
            s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
            const n = (((s >>> 16) / 65536) - 0.5) * 4;
            d[i] = Math.max(0, Math.min(255, d[i] + n));
            d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
            d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
          }
          ctx.putImageData(img, 0, 0);
        }
        return sc;
      }

      const cfgStruct3 = Object.assign(api.ajustes('TINTA'), {
        tintas: ['#242e1f', '#567ab4', '#37af3d'],
        acento: null,
        sombreado: 'tramado',
        tamano: 0.0036,
        contorno: 0.65,
        sombras: 0.48,
        papel: { color: '#ffffff', moteado: 0 },
        semilla: 105,
      });

      // 10a. Con pasto: la piel NUNCA recibe verde, el pasto SÍ recibe verde, la pared lisa NO se parte
      const texWithGrass = makeUploadTex(makeStructCanvas(640, 360, true, null, 0));
      motor.dibuja(texWithGrass, 640, 360, cfgStruct3, foreignFbo);
      const pxGrass = readFbo(foreignFbo, 640, 360);
      const isGreen = (buf, o) => buf[o] === 0x37 && buf[o + 1] === 0xaf && buf[o + 2] === 0x3d;
      const isBlue = (buf, o) => buf[o] === 0x56 && buf[o + 1] === 0x7a && buf[o + 2] === 0xb4;
      const isDarkPx = (buf, o) => buf[o] === 0x24 && buf[o + 1] === 0x2e && buf[o + 2] === 0x1f;
      // Nota: readPixels va de abajo (y=0) hacia arriba (y=359)
      let skinTot = 0, skinGreen = 0, grassTot = 0, grassGreen = 0, wallTot = 0, wallGreen = 0;
      let contourHits = 0, contourChecks = 0;
      for (let y = 0; y < 360; y++) {
        const yTop = 359 - y;
        for (let x = 0; x < 640; x++) {
          const o = (y * 640 + x) * 4;
          // Interior del rostro (piel)
          const dx = (x - 640 * 0.35) / (640 * 0.09);
          const dy = (yTop - 360 * 0.42) / (360 * 0.18);
          if (dx * dx + dy * dy < 0.7 && yTop > 360 * 0.48) {
            skinTot++;
            if (isGreen(pxGrass, o)) skinGreen++;
          }
          // Franja de pasto (abajo)
          if (yTop > 360 * 0.80 && yTop < 360 * 0.94 && x > 40 && x < 600) {
            grassTot++;
            if (isGreen(pxGrass, o)) grassGreen++;
          }
          // Pared lisa superior derecha
          if (yTop > 360 * 0.08 && yTop < 360 * 0.62 && x > 640 * 0.56 && x < 640 * 0.94) {
            wallTot++;
            if (isGreen(pxGrass, o)) wallGreen++;
          }
        }
      }
      // Comprueba línea de tinta en el contorno del óvalo del rostro (tolerancia ±3 px)
      for (let k = 0; k < 48; k++) {
        const ang = (k / 48) * Math.PI * 2;
        const cx = Math.round(640 * (0.35 + 0.12 * Math.cos(ang)));
        const cyTop = Math.round(360 * (0.42 + 0.24 * Math.sin(ang)));
        const cy = 359 - cyTop;
        contourChecks++;
        let hit = false;
        for (let dy = -3; dy <= 3 && !hit; dy++) {
          for (let dx = -3; dx <= 3 && !hit; dx++) {
            const nx = cx + dx, ny = cy + dy;
            if (nx >= 0 && nx < 640 && ny >= 0 && ny < 360 && isDarkPx(pxGrass, (ny * 640 + nx) * 4)) hit = true;
          }
        }
        if (hit) contourHits++;
      }
      out.skinThirdPct = +(skinGreen / Math.max(1, skinTot) * 100).toFixed(2);
      out.grassThirdPct = +(grassGreen / Math.max(1, grassTot) * 100).toFixed(2);
      out.wallNoSplitGreenPct = +(wallGreen / Math.max(1, wallTot) * 100).toFixed(2);
      out.contourRecall = +(contourHits / Math.max(1, contourChecks)).toFixed(3);

      // 10b. Sin pasto (solo pared lisa neutra + piel): no inventa corte de 3ª tinta en la pared
      const texWallOnly = makeUploadTex(makeStructCanvas(640, 360, false, null, 0));
      motor.dibuja(texWallOnly, 640, 360, cfgStruct3, foreignFbo);
      const pxWallOnly = readFbo(foreignFbo, 640, 360);
      let woTot = 0, woGreen = 0;
      for (let i = 0; i < pxWallOnly.length; i += 4) {
        woTot++;
        if (isGreen(pxWallOnly, i)) woGreen++;
      }
      out.flatSceneThirdPct = +(woGreen / Math.max(1, woTot) * 100).toFixed(2);

      // 10c. Estabilidad temporal en video animado (12 cuadros con objeto móvil a la derecha + ruido)
      const vidTexs = [];
      let prevVid = null, maxStaticVidFlip = 0;
      for (let f = 0; f < 12; f++) {
        const vt = makeUploadTex(makeStructCanvas(640, 360, true, f * 0.45, 500 + f * 37));
        vidTexs.push(vt);
        motor.dibuja(vt, 640, 360, cfgStruct3, foreignFbo);
        const cur = readFbo(foreignFbo, 640, 360);
        if (prevVid) {
          let stTot = 0, stFlip = 0;
          // Mitad izquierda (lejos del objeto móvil en x >= 0.68)
          for (let y = 0; y < 360; y++) {
            for (let x = 0; x < 384; x++) {
              stTot++;
              const o = (y * 640 + x) * 4;
              if (Math.abs(cur[o] - prevVid[o]) > 24 || Math.abs(cur[o + 1] - prevVid[o + 1]) > 24 || Math.abs(cur[o + 2] - prevVid[o + 2]) > 24) {
                stFlip++;
              }
            }
          }
          const pct = stFlip / stTot * 100;
          if (pct > maxStaticVidFlip) maxStaticVidFlip = pct;
        }
        prevVid = cur;
      }
      out.videoMaxStaticFlipPct = +maxStaticVidFlip.toFixed(2);

      // 11. suelta() libera TODAS las texturas, FBOs, programas, VAOs y VBOs reservados por el motor
      motor.suelta();
      out.leakedTextures = liveTex.size;
      out.leakedFbos = liveFbo.size;
      out.leakedPrograms = liveProg.size;
      out.leakedVaos = liveVao.size;
      out.leakedBuffers = liveBuf.size;

      // Limpieza de recursos propios de la prueba
      [src640, srcN1, srcN2, texWithGrass, texWallOnly, ...vidTexs, foreignTex0, foreignTex1, fboColTex, bigTex].forEach(t => origDelTex(t));
      [foreignFbo, bigFbo].forEach(f => origDelFbo(f));
      origDelVao(foreignVao);
      origDelBuf(foreignBuf);
      return out;
    });

    console.log('COMIC TESTS:', JSON.stringify(res, null, 2));

    assert.equal(errors.length, 0, 'Errores en consola/página: ' + errors.join('; '));
    assert.deepEqual(res.modos, ['TINTA', 'SKETCH']);
    assert.ok(res.sketchColores >= 8 && res.sketchColores <= 12, 'SKETCH debe usar 8..12 colores por defecto');
    assert.equal(res.sketchContorno, 0, 'SKETCH no debe llevar línea de tinta por defecto');
    assert.equal(res.statePreservedCrea, true, 'crea(gl) debe preservar el estado WebGL 2 ajeno');
    assert.equal(res.statePreservedDibuja, true, 'dibuja() debe preservar el estado WebGL 2 ajeno');
    assert.equal(res.tintaOnlyRequested, true, 'TINTA con moteado=0 solo debe emitir las tintas pedidas');
    assert.ok(res.tintaColorCount >= 2 && res.tintaColorCount <= 4, 'Cuenta de colores TINTA fuera de rango');
    assert.ok(res.rayadoColors >= 2 && res.rayadoColors <= 3, 'rayado debe pintar con las tintas pedidas');
    assert.ok(res.tramadoColors >= 2 && res.tramadoColors <= 3, 'tramado debe pintar con las tintas pedidas');
    assert.ok(res.sketchColorCount >= 5 && res.sketchColorCount <= 10, 'SKETCH debe pintar con su paleta extraída (<=10)');
    assert.ok(res.accentFrac > 0.002 && res.accentFrac < 0.06, 'El acento debe ocupar poco: ' + res.accentFrac);
    assert.ok(Math.abs(res.accentCx - 0.76) < 0.14 && Math.abs(res.accentCy - 0.45) < 0.14, `El acento debe caer en el foco vivo (cx=${res.accentCx}, cy=${res.accentCy})`);
    assert.equal(res.stillDiffPixels, 0, 'Dos cuadros seguidos de una escena quieta deben ser idénticos');
    assert.ok(res.noiseFlipTintaPct < 3.0, `Hervido TINTA con ruido distinto >= 3%: ${res.noiseFlipTintaPct}%`);
    assert.ok(res.noiseFlipSketchPct < 3.0, `Hervido SKETCH con ruido distinto >= 3%: ${res.noiseFlipSketchPct}%`);
    assert.ok(res.dotRatio >= 0.80 && res.dotRatio <= 1.25, `Tamaño relativo de punto visor/foto distinto: ratio=${res.dotRatio}`);
    assert.ok(res.contourRecall >= 0.70, `El contorno de tinta debe cubrir el borde principal: recall=${res.contourRecall}`);
    assert.ok(res.skinThirdPct < 1.0, `La 3ª tinta no debe caer sobre piel: ${res.skinThirdPct}%`);
    assert.ok(res.grassThirdPct > 35.0, `La 3ª tinta debe cubrir la región cromática separada (pasto): ${res.grassThirdPct}%`);
    assert.ok(res.wallNoSplitGreenPct < 3.0, `La pared lisa neutra no debe partirse con la 3ª tinta: ${res.wallNoSplitGreenPct}%`);
    assert.ok(res.flatSceneThirdPct < 1.0, `Sin región distinta de la piel no debe inventar 3ª tinta: ${res.flatSceneThirdPct}%`);
    assert.ok(res.videoMaxStaticFlipPct < 1.0, `Video animado: cambio en zona estática >= 1%: ${res.videoMaxStaticFlipPct}%`);
    assert.equal(res.leakedTextures, 0, 'suelta() dejó texturas sin liberar');
    assert.equal(res.leakedFbos, 0, 'suelta() dejó FBOs sin liberar');
    assert.equal(res.leakedPrograms, 0, 'suelta() dejó programas sin liberar');
    assert.equal(res.leakedVaos, 0, 'suelta() dejó VAOs sin liberar');
    assert.equal(res.leakedBuffers, 0, 'suelta() dejó búferes sin liberar');

    console.log('OK · tests/comic.cjs (13/13 comprobaciones en verde)');
  } finally {
    await browser.close();
  }
}

run().catch(err => {
  console.error('FAIL:', err);
  process.exit(1);
});
