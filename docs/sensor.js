// Lectura rápida de la cámara.
//
// En Chrome para Android, llevar un cuadro de la cámara a un canvas (drawImage, createImageBitmap,
// texImage2D) cuesta entre 20 y 30 ms por cuadro en un Pixel 10: el navegador convierte el cuadro
// completo a RGB. Copiar sus planos nativos con WebCodecs cuesta menos de 1 ms. Este módulo copia
// los planos, reduce el cuadro y lo convierte a RGB solo en los píxeles que hacen falta, y lo deja
// en un canvas pequeño que los motores usan como fuente en vez del elemento de vídeo.
//
//   flipSensor.prime(video)          pide el cuadro siguiente (asíncrono, no bloquea)
//   flipSensor.current(video, edad)  último cuadro convertido si es reciente: { canvas, width, height }
//   flipSensor.read(video)           promesa del cuadro convertido, o null si no hay vía rápida
//   flipSensor.reset(video)          cámara nueva: se vuelve a probar el formato
//   flipSensor.fino(video, sí)       los cuadros siguientes, a su tamaño entero (los convierte la gráfica)
//   flipSensor.toma(video, sí)       grabando: se convierte cada cuadro de la cámara al llegar, uno a uno
//   flipSensor.llegado(video)        { n, paso }: el último cuadro ya listo de la toma y cada cuánto llegan (ms), o null
//
// Cada elemento de vídeo tiene su propio estado. Si el navegador no tiene VideoFrame, el formato
// no es conocido o algo falla tres veces seguidas, devuelve null y quien llama sigue usando el
// vídeo como antes.
//
// En iPhone y iPad (WebKit) NO se usa: allí leer el vídeo no cuesta, y los planos nativos vienen
// como los da el sensor —acostados—, con el giro como dato aparte: copiados tal cual, la imagen
// salía girada un cuarto de vuelta, como con el teléfono en horizontal.
const flipSensor = (() => {
  'use strict';
  // Lado corto del cuadro reducido. Los motores muestrean como mucho a 320 × 240.
  const SHORT_SIDE = 360;
  const KINDS = { I420: 'planar', I420A: 'planar', NV12: 'biplanar', RGBA: 'rgb', RGBX: 'rgb', BGRA: 'bgr', BGRX: 'bgr' };
  const states = new WeakMap();
  const tableCache = new Map();

  function stateOf(video) {
    let state = states.get(video);
    if (!state) {
      state = {
        canvas: null, ctx: null, image: null, raw: null,
        width: 0, height: 0, at: -Infinity,
        busy: false, fails: 0, disabled: false, why: '', info: null,
      };
      states.set(video, state);
    }
    return state;
  }

  // Coeficientes de YCbCr a RGB en coma fija (×64), por matriz y rango.
  function tablesFor(matrix, full) {
    const hd = matrix === 'bt709' || matrix === 'bt2020-ncl';
    const key = (hd ? '709' : '601') + (full ? 'f' : 'l');
    let t = tableCache.get(key);
    if (t) return t;
    const c = full
      ? (hd ? [1.5748, -0.187324, -0.468124, 1.8556] : [1.402, -0.344136, -0.714136, 1.772])
      : (hd ? [1.792741, -0.213249, -0.532909, 2.112402] : [1.596027, -0.391762, -0.812968, 2.017232]);
    const scale = full ? 1 : 255 / 219, offset = full ? 0 : 16;
    t = { y: new Int32Array(256), rv: new Int32Array(256), gu: new Int32Array(256), gv: new Int32Array(256), bu: new Int32Array(256) };
    for (let i = 0; i < 256; i++) {
      t.y[i] = Math.round(64 * scale * (i - offset)) + 32;
      t.rv[i] = Math.round(64 * c[0] * (i - 128));
      t.gu[i] = Math.round(64 * c[1] * (i - 128));
      t.gv[i] = Math.round(64 * c[2] * (i - 128));
      t.bu[i] = Math.round(64 * c[3] * (i - 128));
    }
    tableCache.set(key, t);
    return t;
  }

  // Planos Y, U, V (I420) o Y, UV intercalado (NV12) → RGBA reducido k veces.
  function fromYuv(raw, layout, k, d, ow, oh, t, biplanar) {
    const yo = layout[0].offset, ys = layout[0].stride;
    const uo = layout[1].offset, us = layout[1].stride;
    const vo = biplanar ? uo + 1 : layout[2].offset, vs = biplanar ? us : layout[2].stride;
    const cstep = biplanar ? 2 : 1, half = k >> 1;
    const ty = t.y, trv = t.rv, tgu = t.gu, tgv = t.gv, tbu = t.bu;
    // ow y oh se redondean hacia abajo: la última muestra + half sigue dentro del plano.
    let o = 0;
    for (let y = 0, sy = 0; y < oh; y++, sy += k) {
      const sy1 = sy + half;
      const row0 = yo + sy * ys, row1 = yo + sy1 * ys;
      const crow = sy1 >> 1;
      const urow = uo + crow * us, vrow = vo + crow * vs;
      for (let x = 0, sx = 0; x < ow; x++, sx += k) {
        const sx1 = sx + half;
        const luma = half
          ? (raw[row0 + sx] + raw[row0 + sx1] + raw[row1 + sx] + raw[row1 + sx1] + 2) >> 2
          : raw[row0 + sx];
        const cx = (sx1 >> 1) * cstep;
        const u = raw[urow + cx], v = raw[vrow + cx], yy = ty[luma];
        d[o] = (yy + trv[v]) >> 6;
        d[o + 1] = (yy + tgu[u] + tgv[v]) >> 6;
        d[o + 2] = (yy + tbu[u]) >> 6;
        o += 4;
      }
    }
  }

  function fromRgb(raw, layout, k, d, ow, oh, swap) {
    const base = layout[0].offset, stride = layout[0].stride;
    const r = swap ? 2 : 0, b = swap ? 0 : 2;
    let o = 0;
    for (let y = 0; y < oh; y++) {
      const row = base + y * k * stride;
      for (let x = 0; x < ow; x++) {
        const p = row + x * k * 4;
        d[o] = raw[p + r]; d[o + 1] = raw[p + 1]; d[o + 2] = raw[p + b];
        o += 4;
      }
    }
  }

  // ¿El cuadro nativo viene girado respecto a lo que el vídeo enseña? Lo dice él mismo (rotation,
  // flip) o se le nota: sus lados son los del vídeo, cambiados.
  function turned(frame, video) {
    if (frame.rotation || frame.flip) return true;
    const vw = video && video.videoWidth, vh = video && video.videoHeight;
    return !!vw && vw !== vh && frame.displayWidth === vh && frame.displayHeight === vw;
  }

  // ── El cuadro entero, convertido en la gráfica ────────────────────────────
  // Las cámaras de imagen fina (FILM, CLON) graban a 1080 de lado corto y con la copia reducida su fuente
  // eran 360 líneas estiradas. Mientras graban, los mismos planos se suben enteros y un sombreador los pasa
  // a RGB: sin la conversión lenta del navegador y sin recorrer un millón de puntos en el procesador. Solo
  // durante la toma: quien mide la escena leyendo puntos prefiere la copia chica, que vive en el procesador.
  // (preserveDrawingBuffer: el cuadro se lee en vueltas posteriores a la que lo pintó.)
  const FINO_FS = `#version 300 es
precision highp float; precision highp int;
uniform sampler2D uA, uU, uV; uniform int uKind; uniform mat3 uM; uniform vec3 uOff; in vec2 vP; out vec4 o;
void main(){ vec3 c;
  if (uKind >= 3) { c = texture(uA, vP).rgb; if (uKind == 4) c = c.bgr; }
  else c = uM * (vec3(texture(uA, vP).r, uKind == 1 ? vec2(texture(uU, vP).r, texture(uV, vP).r) : texture(uU, vP).rg) - uOff);
  o = vec4(clamp(c, 0., 1.), 1.); }`;
  function finoGpu(state) {
    if (state.gpu) return state.gpu.lost ? null : state.gpu;
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    if (!gl) { state.gpu = { lost: true }; return null; }
    const G = state.gpu = { canvas, gl, lost: false, size: {}, u: {} };
    canvas.addEventListener('webglcontextlost', () => { G.lost = true; });
    const prog = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, `#version 300 es
out vec2 vP; void main(){ vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1); vP = vec2(p.x, 1. - p.y); gl_Position = vec4(p * 2. - 1., 0., 1.); }`], [gl.FRAGMENT_SHADER, FINO_FS]]) {
      const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh); gl.attachShader(prog, sh);
    }
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { G.lost = true; return null; }
    gl.useProgram(prog);
    for (const n of ['uKind', 'uM', 'uOff']) G.u[n] = gl.getUniformLocation(prog, n);
    G.tex = ['uA', 'uU', 'uV'].map((n, i) => {
      gl.uniform1i(gl.getUniformLocation(prog, n), i);
      const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      return t;
    });
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    return G;
  }
  function finoSuelta(state) {
    const G = state.gpu;
    state.gpu = null;
    if (G && G.gl) { try { G.gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch (_) {} G.canvas.width = G.canvas.height = 1; }
  }
  function finoPinta(state, kind, layout, w, h, space) {
    const G = finoGpu(state);
    if (!G || G.gl.isContextLost()) return false;
    const gl = G.gl, cw = (w + 1) >> 1, ch = (h + 1) >> 1;
    if (G.canvas.width !== w || G.canvas.height !== h) { G.canvas.width = w; G.canvas.height = h; }
    const sube = (i, internal, format, tw, th, bytes) => {
      const key = internal + ':' + tw + 'x' + th, l = layout[i];
      gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, G.tex[i]);
      gl.pixelStorei(gl.UNPACK_ROW_LENGTH, l.stride / bytes);
      if (G.size[i] !== key) { G.size[i] = key; gl.texImage2D(gl.TEXTURE_2D, 0, internal, tw, th, 0, format, gl.UNSIGNED_BYTE, state.raw, l.offset); }
      else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, tw, th, format, gl.UNSIGNED_BYTE, state.raw, l.offset);
    };
    if (kind === 'planar') { sube(0, gl.R8, gl.RED, w, h, 1); sube(1, gl.R8, gl.RED, cw, ch, 1); sube(2, gl.R8, gl.RED, cw, ch, 1); }
    else if (kind === 'biplanar') { sube(0, gl.R8, gl.RED, w, h, 1); sube(1, gl.RG8, gl.RG, cw, ch, 2); }
    else sube(0, gl.RGBA8, gl.RGBA, w, h, 4);
    const k = coefficients(space.matrix, space.fullRange === true);
    gl.uniform1i(G.u.uKind, kind === 'planar' ? 1 : kind === 'biplanar' ? 2 : kind === 'bgr' ? 4 : 3);
    gl.uniformMatrix3fv(G.u.uM, false, [k.scale, k.scale, k.scale, 0, k.gu, k.bu, k.rv, k.gv, 0]);
    gl.uniform3f(G.u.uOff, k.offset, 128 / 255, 128 / 255);
    gl.viewport(0, 0, w, h); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    state.canvas = G.canvas;
    state.width = w; state.height = h;
    return true;
  }
  // Coeficientes de YCbCr a RGB para un sombreador: { offset, scale, rv, gu, gv, bu }.
  function coefficients(matrix, full) {
    const hd = matrix === 'bt709' || matrix === 'bt2020-ncl';
    const c = full
      ? (hd ? [1.5748, -0.187324, -0.468124, 1.8556] : [1.402, -0.344136, -0.714136, 1.772])
      : (hd ? [1.792741, -0.213249, -0.532909, 2.112402] : [1.596027, -0.391762, -0.812968, 2.017232]);
    return { offset: full ? 0 : 16 / 255, scale: full ? 1 : 255 / 219, rv: c[0], gu: c[1], gv: c[2], bu: c[3] };
  }

  // Convierte un VideoFrame al canvas de un estado. Devuelve false si no sabe leerlo.
  async function convertInto(state, frame, video) {
    const kind = KINDS[frame.format];
    if (!kind) { state.why = 'formato ' + frame.format; return false; }
    if (turned(frame, video)) { state.why = 'cuadro con orientación'; return false; }
    const rect = frame.visibleRect;
    const w = rect.width, h = rect.height;
    if (frame.displayWidth !== w || frame.displayHeight !== h) { state.why = 'píxel no cuadrado'; return false; }
    const size = frame.allocationSize();
    if (!state.raw || state.raw.length < size) state.raw = new Uint8Array(size);
    const layout = await frame.copyTo(state.raw);
    state.plano = { kind, layout, w, h, full: (frame.colorSpace || {}).fullRange === true };
    const k = Math.max(1, Math.floor(Math.min(w, h) / SHORT_SIDE));
    if (state.fino && k > 1 && finoPinta(state, kind, layout, w, h, frame.colorSpace || {})) {
      const c = frame.colorSpace || {};
      state.info = { format: frame.format, source: [w, h], reduced: [w, h], factor: 1, fino: true, matrix: c.matrix || null, fullRange: c.fullRange === true };
      return true;
    }
    const ow = Math.floor(w / k), oh = Math.floor(h / k);
    if (!state.chica) {
      state.chica = document.createElement('canvas');
      state.ctx = state.chica.getContext('2d', { willReadFrequently: true });
    }
    state.canvas = state.chica;
    if (state.canvas.width !== ow || state.canvas.height !== oh || !state.image) {
      state.canvas.width = ow; state.canvas.height = oh;
      state.image = state.ctx.createImageData(ow, oh);
      state.image.data.fill(255);
    }
    const d = state.image.data;
    const space = frame.colorSpace || {};
    if (kind === 'rgb' || kind === 'bgr') {
      fromRgb(state.raw, layout, k, d, ow, oh, kind === 'bgr');
    } else {
      // Sin metadatos, las cámaras entregan BT.601 de rango limitado.
      fromYuv(state.raw, layout, k, d, ow, oh, tablesFor(space.matrix, space.fullRange === true), kind === 'biplanar');
    }
    state.ctx.putImageData(state.image, 0, 0);
    if (state.gpu && !state.fino) finoSuelta(state);
    state.width = ow; state.height = oh;
    state.info = { format: frame.format, source: [w, h], reduced: [ow, oh], factor: k, matrix: space.matrix || null, fullRange: space.fullRange === true };
    return true;
  }

  function fail(state, reason) {
    if (reason) state.why = String(reason && reason.message || reason);
    // Tres fallos seguidos: se deja de intentar hasta que cambie la cámara.
    if (++state.fails >= 3) state.disabled = true;
  }

  const APPLE = /iPhone|iPad|iPod/i.test(navigator.userAgent) || /Apple/i.test(navigator.vendor || '');
  const supported = typeof VideoFrame === 'function' && !APPLE;

  async function read(video) {
    if (!supported || !video || !video.videoWidth) return null;
    const state = stateOf(video);
    if (state.disabled || state.busy) return null;
    state.busy = true;
    let frame = null;
    try {
      frame = new VideoFrame(video);
      const sampledAt = performance.now();
      if (!(await convertInto(state, frame, video))) { fail(state); return null; }
      state.sampledAt = sampledAt;
      state.at = performance.now();
      state.fails = 0;
      return state;
    } catch (error) {
      fail(state, error);
      return null;
    } finally {
      try { if (frame) frame.close(); } catch (_) {}
      state.busy = false;
    }
  }

  // (en una toma los cuadros se convierten al llegar, ver toma(): pedir otro aquí solo le quitaría el turno al siguiente)
  function prime(video) {
    if (supported && video && !(tomas.get(video) && !(states.get(video) || {}).disabled)) read(video);
  }

  // ── La toma: ningún cuadro de la cámara repetido ni perdido ───────────────
  // El visor pide un cuadro a la cámara cuando le toca pintar, y la grabación tomaba el último que hubiera: tres
  // relojes a 30 por segundo sin ponerse de acuerdo. Según cómo cayeran, hasta uno de cada cinco cuadros del
  // archivo repetía el movimiento del anterior y el siguiente daba un salto doble (un paneo a tirones, con el
  // grano nuevo en cada cuadro). Grabando, el paso lo marca la cámara: cada cuadro suyo se convierte al llegar y se
  // cuenta; la grabación espera al siguiente dentro de su hueco (index.html, _createRecordingCanvasStream).
  const tomas = new WeakMap();
  function toma(video, si) {
    if (!video || typeof video.requestVideoFrameCallback !== 'function') return;
    const antes = tomas.get(video);
    if (!si) { if (antes) { antes.viva = false; try { video.cancelVideoFrameCallback(antes.id); } catch (_) {} tomas.delete(video); } return; }
    if (antes) return;
    const T = { viva: true, id: 0, visto: 0, listo: 0, medio: null, paso: 0 };
    tomas.set(video, T);
    const llega = (now, meta) => {
      if (!T.viva) return;
      T.id = video.requestVideoFrameCallback(llega);
      const at = meta && Number.isFinite(meta.mediaTime) ? meta.mediaTime * 1000 : now, d = T.medio == null ? 0 : at - T.medio;
      if (T.medio != null && d === 0) return;                             // (el mismo cuadro, vuelto a presentar)
      T.medio = at;
      if (d > 5 && d < 500) T.paso += (d - T.paso) * (T.paso ? 0.1 : 1);
      const n = ++T.visto, st = supported ? stateOf(video) : null;
      if (!st || st.disabled) { T.listo = n; return; }                    // (sin copia rápida: el propio vídeo ya enseña este cuadro)
      copia();
    };
    // (si el cuadro anterior aún se está copiando, este se copia en cuanto termine: no se salta)
    const copia = () => {
      const st = stateOf(video), n = T.visto;
      if (!T.viva || st.busy) return;
      read(video).then(ok => {
        if (ok || st.disabled) T.listo = Math.max(T.listo, n);
        if (T.visto > n && !st.disabled) copia();
      });
    };
    T.id = video.requestVideoFrameCallback(llega);
  }
  function llegado(video) {
    const T = video && tomas.get(video);
    return T && T.listo ? { n: T.listo, paso: T.paso } : null;
  }

  function current(video, maxAge = 150) {
    const state = video && states.get(video);
    if (!state || state.disabled || !state.width) return null;
    return performance.now() - state.at <= maxAge ? state : null;
  }

  // Luz media del último cuadro copiado, de una rejilla de n × n puntos de sus propios datos (0 a 1; «lut» la hace
  // lineal). Grabando a 1080, sacarla del lienzo cuesta ~100 ms en un Pixel 10 —hay que esperar a la gráfica—; así, nada.
  function luz(video, lut, n = 48) {
    const st = current(video), p = st && st.plano;
    if (!p) return null;
    const raw = st.raw, { offset, stride } = p.layout[0], rgb = p.kind === 'rgb' || p.kind === 'bgr';
    let s = 0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const px = Math.floor((x + 0.5) * p.w / n), i = offset + Math.floor((y + 0.5) * p.h / n) * stride + (rgb ? px * 4 + 1 : px);
      const v = raw[i];
      s += lut[rgb || p.full ? v : Math.max(0, Math.min(255, Math.round((v - 16) * 255 / 219)))];
    }
    return s / (n * n);
  }

  // Al terminar, el cuadro entero sigue siendo el vigente hasta que llegue la primera copia chica, y entonces
  // la gráfica se suelta (los teléfonos cuentan los contextos vivos).
  function fino(video, si) {
    if (!supported || !video) return;
    const state = stateOf(video);
    if (!!si !== !!state.fino) state.fino = !!si;
  }

  function reset(video) {
    const state = video && states.get(video);
    if (!state) return;
    state.fails = 0; state.disabled = false; state.why = '';
    state.at = -Infinity; state.info = null; state.width = 0; state.height = 0;
    const raw = planeStates.get(video);
    if (raw) { raw.fails = 0; raw.disabled = false; raw.out = null; raw.why = ''; }
  }

  // ── Planos nativos para la GPU (STAGE) ────────────────────────────────────
  // Copia el cuadro tal cual sale de la cámara (Y, U, V…) sin convertirlo: el sombreador lo pasa
  // a RGB a resolución completa. Dos búferes alternos para no pisar el que se está subiendo.
  //   flipSensor.planes(video)        pide el cuadro siguiente (no bloquea)
  //   flipSensor.latestPlanes(video)  { kind, width, height, data, layout, matrix, fullRange, seq } o null
  const planeStates = new WeakMap();
  function planes(video) {
    if (!supported || !video || !video.videoWidth) return;
    let st = planeStates.get(video);
    if (!st) planeStates.set(video, st = { bufs: [null, null], turn: 0, busy: false, fails: 0, disabled: false, out: null, seq: 0, why: '' });
    if (st.disabled || st.busy) return;
    st.busy = true;
    let frame = null;
    (async () => {
      try {
        frame = new VideoFrame(video);
        const kind = KINDS[frame.format], rect = frame.visibleRect;
        if (!kind || turned(frame, video) || frame.displayWidth !== rect.width || frame.displayHeight !== rect.height) {
          st.disabled = true; st.why = kind ? 'cuadro con orientación' : 'formato ' + frame.format; st.out = null;
          return;
        }
        const size = frame.allocationSize();
        const slot = st.turn ^= 1;
        if (!st.bufs[slot] || st.bufs[slot].length < size) st.bufs[slot] = new Uint8Array(size);
        const layout = await frame.copyTo(st.bufs[slot]);
        const space = frame.colorSpace || {};
        st.out = { kind, format: frame.format, width: rect.width, height: rect.height, data: st.bufs[slot], layout, matrix: space.matrix || null, fullRange: space.fullRange === true, seq: ++st.seq, at: performance.now() };
        st.fails = 0;
      } catch (error) {
        st.why = String(error && error.message || error);
        if (++st.fails >= 3) { st.disabled = true; st.out = null; }
      } finally {
        try { if (frame) frame.close(); } catch (_) {}
        st.busy = false;
      }
    })();
  }
  function latestPlanes(video, maxAge = 400) {
    const st = video && planeStates.get(video);
    return st && st.out && performance.now() - st.out.at <= maxAge ? st.out : null;
  }

  return {
    read, prime, current, reset, planes, latestPlanes,
    planesUsable: video => supported && !(video && planeStates.get(video) && planeStates.get(video).disabled),
    coefficients,
    fino, toma, llegado, luz,
    // Para pruebas: convierte un VideoFrame suelto y devuelve su canvas.
    // («video»: opcional, lo que el vídeo dice medir; sirve para notar un cuadro girado)
    async convertFrame(frame, video, fino = false) {
      const state = { canvas: null, ctx: null, image: null, raw: null, width: 0, height: 0, why: '', info: null, fino };
      return (await convertInto(state, frame, video)) ? state : { failed: true, why: state.why };
    },
    usable: video => supported && !(video && states.get(video) && states.get(video).disabled),
    pending: video => !!(video && states.get(video) && states.get(video).busy),
    status(video) {
      const state = video && states.get(video);
      if (!state) return { active: false, disabled: !supported, why: supported ? 'sin cuadros' : APPLE ? 'no hace falta en WebKit' : 'sin VideoFrame', info: null };
      return { active: !state.disabled && !!state.info, disabled: state.disabled, why: state.why, info: state.info };
    },
  };
})();
