// Sonda de memoria de imagen para FLIP (ticket 47). Se inyecta ANTES que la app (addInitScript).
// Lleva la cuenta, en bytes, de:
//   · lienzos (HTMLCanvasElement y OffscreenCanvas) con contexto: ancho × alto × 4 (los WebGL, su búfer de dibujo, 1×);
//   · ImageBitmap vivos (createImageBitmap) hasta close() o hasta que se transfieren;
//   · texturas y renderbuffers de WebGL / WebGL 2: ancho × alto (× fondo) × bytes del formato, × 4/3 con mipmaps.
// Cada alta, baja o cambio de tamaño recalcula el total y guarda el pico con su desglose.
//   __mem.reset()         empieza una medida (pico = lo vivo ahora)
//   __mem.snap()          { total, lienzos, bitmaps, gl, glBuffers, … } vivos ahora
//   __mem.peak()          el pico desde reset() con su desglose y las piezas mayores en ese instante
(function () {
  'use strict';
  const MB = 1048576;
  const canvases = new Set();          // WeakRef de cada lienzo con contexto
  const bitmaps = new Set();           // WeakRef de cada ImageBitmap vivo
  const ctxs = new Set();              // WeakRef de cada contexto WebGL
  const info = new WeakMap();          // lienzo → { kind, where }
  const texInfo = new WeakMap();       // textura/renderbuffer → { bytes, mips, w, h, fmt, where }
  const ctxTex = new WeakMap();        // contexto → Set de texturas vivas
  let peak = null, armed = false, events = 0;

  const where = () => {
    const st = String(new Error().stack || '').split('\n').slice(2)
      .filter(l => !/sonda-memoria|<anonymous>/.test(l))
      .map(l => (l.match(/at (?:async )?([^\s(]+)/) || [])[1] || '?')
      .filter(n => n && n !== 'Object.<anonymous>' && n !== 'new');
    return st.slice(0, 3).join('<');
  };

  // ── lienzos ──
  const sizeOf = c => {
    const i = info.get(c);
    if (!i || !i.kind) return 0;
    const w = c.width | 0, h = c.height | 0;
    return w * h * 4;
  };
  function patchCanvas(Proto, label) {
    if (!Proto) return;
    const getContext = Proto.getContext;
    Proto.getContext = function (type, ...rest) {
      const ctx = getContext.call(this, type, ...rest);
      if (ctx) {
        let i = info.get(this);
        if (!i) { i = { label, where: where() }; info.set(this, i); }
        if (!i.kind) { i.kind = String(type); canvases.add(new WeakRef(this)); }
        if (/webgl/.test(type) && !ctx.__memSeen) { ctx.__memSeen = true; ctxs.add(new WeakRef(ctx)); ctxTex.set(ctx, new Set()); }
        changed();
      }
      return ctx;
    };
    for (const prop of ['width', 'height']) {
      const d = Object.getOwnPropertyDescriptor(Proto, prop);
      if (!d || !d.set) continue;
      Object.defineProperty(Proto, prop, {
        configurable: true, enumerable: d.enumerable, get: d.get,
        set(v) { d.set.call(this, v); if (info.get(this)?.kind) changed(); },
      });
    }
  }
  patchCanvas(window.HTMLCanvasElement && HTMLCanvasElement.prototype, 'canvas');
  if (typeof OffscreenCanvas === 'function') {
    patchCanvas(OffscreenCanvas.prototype, 'offscreen');
    const transfer = OffscreenCanvas.prototype.transferToImageBitmap;
    if (transfer) OffscreenCanvas.prototype.transferToImageBitmap = function () { const b = transfer.call(this); track(b); return b; };
  }

  // ── ImageBitmap ──
  function track(b) { if (b && b.width) { texInfo.set(b, { where: where() }); bitmaps.add(new WeakRef(b)); changed(); } return b; }
  if (typeof createImageBitmap === 'function') {
    const cib = window.createImageBitmap;
    window.createImageBitmap = function (...args) { return cib.apply(this, args).then(track); };
    const close = ImageBitmap.prototype.close;
    ImageBitmap.prototype.close = function () { close.call(this); changed(); };
  }

  // ── WebGL ──
  const BPP = {
    0x8058: 4, 0x1908: 4, 0x8C43: 4, 0x881A: 8, 0x8814: 16, 0x8D7C: 4, 0x8D70: 16, 0x8D76: 8, 0x8D8E: 4,     // RGBA8, RGBA, SRGB8_A8, RGBA16F, RGBA32F, RGBA8UI, RGBA32UI, RGBA16UI, RGBA8I
    0x8051: 4, 0x1907: 4, 0x881B: 8, 0x8815: 16, 0x8C3A: 4, 0x8C3D: 4, 0x8059: 4,                               // RGB8, RGB, RGB16F, RGB32F, R11F_G11F_B10F, RGB9_E5, RGB10_A2
    0x8229: 1, 0x822D: 2, 0x822E: 4, 0x822B: 2, 0x822F: 4, 0x8230: 8, 0x1903: 1, 0x1909: 1, 0x190A: 2, 0x1906: 1, // R8, R16F, R32F, RG8, RG16F, RG32F, RED, LUMINANCE, LUMINANCE_ALPHA, ALPHA
    0x81A5: 2, 0x81A6: 4, 0x8CAC: 4, 0x88F0: 4, 0x8CAD: 8, 0x8D48: 1, 0x1902: 4, 0x84F9: 4,                      // DEPTH16, DEPTH24, DEPTH32F, DEPTH24_STENCIL8, DEPTH32F_S8, STENCIL8, DEPTH_COMPONENT, DEPTH_STENCIL
  };
  const NAME = { 0x8058: 'RGBA8', 0x1908: 'RGBA', 0x881A: 'RGBA16F', 0x8814: 'RGBA32F', 0x8229: 'R8', 0x822D: 'R16F', 0x822E: 'R32F', 0x8051: 'RGB8', 0x1907: 'RGB' };
  const bppOf = (internal, type) => {
    // (WebGL 1: formato sin tamaño; el tipo decide: FLOAT 4 B, HALF_FLOAT_OES 2 B por canal)
    if (internal === 0x1908 || internal === 0x1907) { if (type === 0x1406) return 16; if (type === 0x8D61 || type === 0x140B) return 8; return 4; }
    return BPP[internal] || 4;
  };
  const dimsOf = s => s ? [s.videoWidth || s.displayWidth || s.naturalWidth || s.codedWidth || s.width || 0, s.videoHeight || s.displayHeight || s.naturalHeight || s.codedHeight || s.height || 0] : [0, 0];
  function patchGl(Proto) {
    if (!Proto) return;
    const g = Proto;
    const unit = ctx => ctx.__memUnit || 0;
    const bound = (ctx, target) => (ctx.__memBind || {})[unit(ctx) + ':' + (target === 0x8513 || (target >= 0x8515 && target <= 0x851A) ? 0x8513 : target)];
    const activeTexture = g.activeTexture;
    g.activeTexture = function (u) { this.__memUnit = u - 0x84C0; return activeTexture.call(this, u); };
    const bindTexture = g.bindTexture;
    g.bindTexture = function (target, tex) { (this.__memBind || (this.__memBind = {}))[unit(this) + ':' + target] = tex; return bindTexture.call(this, target, tex); };
    const setTex = (ctx, tex, bytes, w, h, fmt, face) => {
      if (!tex) return;
      let r = texInfo.get(tex);
      if (!r) { r = { faces: {}, mips: false, where: '' }; texInfo.set(tex, r); }
      r.faces[face || 0] = bytes; r.w = w; r.h = h; r.fmt = NAME[fmt] || ('0x' + fmt.toString(16)); r.where = where();
      r.bytes = Object.values(r.faces).reduce((a, b) => a + b, 0);
      if (!ctxTex.has(ctx)) { ctxTex.set(ctx, new Set()); ctxs.add(new WeakRef(ctx)); }
      ctxTex.get(ctx).add(tex);
      changed();
    };
    const texImage2D = g.texImage2D;
    g.texImage2D = function (target, level, internal, ...rest) {
      const out = texImage2D.call(this, target, level, internal, ...rest);
      if (level === 0) {
        let w, h, type;
        if (rest.length === 3) { [w, h] = dimsOf(rest[2]); type = rest[1]; }          // (target, level, internal, format, type, source)
        else { w = rest[0]; h = rest[1]; type = rest[4]; }
        const face = target >= 0x8515 && target <= 0x851A ? target : 0;
        setTex(this, bound(this, target), w * h * bppOf(internal, type), w, h, internal, face);
      }
      return out;
    };
    const texImage3D = g.texImage3D;
    if (texImage3D) g.texImage3D = function (target, level, internal, w, h, d, border, format, type, ...rest) {
      const out = texImage3D.call(this, target, level, internal, w, h, d, border, format, type, ...rest);
      if (level === 0) setTex(this, bound(this, target), w * h * d * bppOf(internal, type), w, h, internal, 0);
      return out;
    };
    const texStorage2D = g.texStorage2D;
    if (texStorage2D) g.texStorage2D = function (target, levels, internal, w, h) {
      const out = texStorage2D.call(this, target, levels, internal, w, h);
      let bytes = 0; for (let l = 0, ww = w, hh = h; l < levels; l++, ww = Math.max(1, ww >> 1), hh = Math.max(1, hh >> 1)) bytes += ww * hh * bppOf(internal);
      setTex(this, bound(this, target), bytes, w, h, internal, 0);
      return out;
    };
    const generateMipmap = g.generateMipmap;
    g.generateMipmap = function (target) { const r = texInfo.get(bound(this, target)); if (r && !r.mips) { r.mips = true; changed(); } return generateMipmap.call(this, target); };
    const deleteTexture = g.deleteTexture;
    g.deleteTexture = function (tex) { ctxTex.get(this)?.delete(tex); const out = deleteTexture.call(this, tex); changed(); return out; };
    const bindRenderbuffer = g.bindRenderbuffer;
    g.bindRenderbuffer = function (target, rb) { this.__memRb = rb; return bindRenderbuffer.call(this, target, rb); };
    const rbs = g.renderbufferStorage;
    g.renderbufferStorage = function (target, internal, w, h) { const out = rbs.call(this, target, internal, w, h); setTex(this, this.__memRb, w * h * bppOf(internal), w, h, internal, 0); return out; };
    const rbsm = g.renderbufferStorageMultisample;
    if (rbsm) g.renderbufferStorageMultisample = function (target, samples, internal, w, h) { const out = rbsm.call(this, target, samples, internal, w, h); setTex(this, this.__memRb, w * h * bppOf(internal) * Math.max(1, samples), w, h, internal, 0); return out; };
    const deleteRb = g.deleteRenderbuffer;
    g.deleteRenderbuffer = function (rb) { ctxTex.get(this)?.delete(rb); const out = deleteRb.call(this, rb); changed(); return out; };
    const getExtension = g.getExtension;
    g.getExtension = function (name) {
      const ext = getExtension.call(this, name);
      if (ext && name === 'WEBGL_lose_context' && !ext.__mem) {
        ext.__mem = true;
        const lose = ext.loseContext.bind(ext);
        ext.loseContext = () => { lose(); changed(); };
      }
      return ext;
    };
  }
  patchGl(window.WebGLRenderingContext && WebGLRenderingContext.prototype);
  patchGl(window.WebGL2RenderingContext && WebGL2RenderingContext.prototype);

  // ── cuenta ──
  function live(set) { const out = []; for (const ref of set) { const v = ref.deref(); if (v === undefined) set.delete(ref); else out.push(v); } return out; }
  function measure(detail) {
    let c2d = 0, cgl = 0, nC = 0, bm = 0, nB = 0, tex = 0, nT = 0;
    const parts = [];
    for (const c of live(canvases)) {
      const b = sizeOf(c); if (!b) continue;
      const i = info.get(c), gl = /webgl/.test(i.kind);
      if (gl) cgl += b; else c2d += b;
      nC++;
      if (detail && b >= MB) parts.push([(gl ? 'búfer ' : 'lienzo ') + c.width + '×' + c.height, b, i.where]);
    }
    for (const b of live(bitmaps)) {
      const n = (b.width | 0) * (b.height | 0) * 4; if (!n) { continue; }
      bm += n; nB++;
      if (detail && n >= MB) parts.push(['bitmap ' + b.width + '×' + b.height, n, texInfo.get(b)?.where || '']);
    }
    let nCtx = 0;
    for (const ctx of live(ctxs)) {
      if (ctx.isContextLost && ctx.isContextLost()) continue;
      if (ctx.canvas && ctx.canvas.width * ctx.canvas.height > 1) nCtx++;
      for (const t of ctxTex.get(ctx) || []) {
        const r = texInfo.get(t); if (!r || !r.bytes) continue;
        const n = r.mips ? Math.round(r.bytes * 4 / 3) : r.bytes;
        tex += n; nT++;
        if (detail && n >= MB) parts.push(['textura ' + r.fmt + ' ' + r.w + '×' + r.h + (r.mips ? '+mips' : ''), n, r.where]);
      }
    }
    const total = c2d + cgl + bm + tex;
    const out = { total, lienzos2d: c2d, bufGl: cgl, bitmaps: bm, texturas: tex, n: { lienzos: nC, bitmaps: nB, texturas: nT, contextosGl: nCtx } };
    if (detail) out.piezas = parts.sort((a, b) => b[1] - a[1]).slice(0, 14).map(([q, n, w]) => [q, +(n / MB).toFixed(1), w]);
    return out;
  }
  function changed() {
    events++;
    if (!armed) return;
    const m = measure(false);
    if (!peak || m.total > peak.total) { peak = measure(true); peak.at = performance.now(); }
  }
  window.__mem = {
    reset() { armed = true; peak = measure(true); peak.at = performance.now(); return peak; },
    stop() { armed = false; },
    snap: (detail = true) => measure(detail),
    peak: () => peak,
    events: () => events,
    MB,
  };
})();
