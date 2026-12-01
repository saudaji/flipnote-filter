// FILM · Corrección del sobrepaso del sensor y adyacencia durante el revelado.
(() => {
  'use strict';

  const radiusUm = 42;
  const strength = (level, push) => .32 * level / 10 * (1 + .23 * push);
  const decode = x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4;
  const luma = ([r, g, b]) => .2126 * r + .7152 * g + .0722 * b;
  // Mismo estimador que en el sombreador. a y b son las mesetas; p está a un lado
  // del salto y q al otro. Un salto limpio no se sale de ninguna de sus mesetas.
  function ringing(p, q, a, b) {
    const edge = b - a;
    if (Math.abs(edge) < .035) return 0;
    const side = (p - a) / edge, other = (q - b) / edge;
    return side < -.008 && side >= -.42 && other > .008 && other <= .42 ? -side : 0;
  }

  // Diagnóstico en luz lineal, con el mayor par de lóbulos que pasa la misma prueba.
  // La sonda puede darle un cuadro original y un rectángulo alrededor del borde.
  function measure({ data, width, height }, rect = [4, 4, width - 8, height - 8]) {
    const table = Float32Array.from({ length: 256 }, (_, i) => decode(i / 255));
    const [x0, y0, w, h] = rect;
    const sample = i => luma([table[data[i * 4]], table[data[i * 4 + 1]], table[data[i * 4 + 2]]]);
    let best = null;
    for (let y = Math.max(4, y0); y < Math.min(height - 4, y0 + h); y++) {
      for (let x = Math.max(4, x0); x < Math.min(width - 4, x0 + w); x++) {
        const i = y * width + x, p = sample(i);
        for (const offset of [1, -1, width, -width]) {
          let q = sample(i + offset);
          const a = sample(i - 4 * offset), b = sample(i + 4 * offset);
          if ((q - a) * (b - a) < 0) q = sample(i + 2 * offset);
          const fraction = ringing(p, q, a, b);
          if (fraction && (!best || fraction * Math.abs(b - a) > best.amplitude))
            best = { x, y, fraction, amplitude: Math.abs(p - a), opposite: Math.abs(q - b), step: Math.abs(b - a) };
        }
      }
    }
    return best;
  }

  const cleanShader = `#version 300 es
    precision highp float;
    in vec2 vUv; out vec4 o;
    uniform sampler2D uTex; uniform vec2 uPixel; uniform float uAmount;
    const vec3 Y = vec3(.2126, .7152, .0722);
    vec3 decode(vec3 c) { return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); }
    vec3 encode(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }
    vec3 lin(vec2 d) { return decode(texture(uTex, vUv + d).rgb); }
    vec4 lobe(float p, vec2 toward, vec3 a, vec3 b) {
      float edge = dot(b - a, Y);
      if (abs(edge) < .035) return vec4(0.);
      float side = (p - dot(a, Y)) / edge;
      if (side >= -.008 || side < -.42) return vec4(0.);
      float q = dot(lin(toward), Y);
      if ((q - dot(a, Y)) * edge < 0.) q = dot(lin(2. * toward), Y);
      float other = (q - dot(b, Y)) / edge;
      if (other <= .008 || other > .42) return vec4(0.);
      return vec4((a - b) * side, abs(edge));
    }
    vec4 axis(float p, vec2 d) {
      vec3 a = lin(-4. * d), b = lin(4. * d);
      float lo = min(dot(a,Y), dot(b,Y)), hi = max(dot(a,Y), dot(b,Y));
      if (p >= lo && p <= hi) return vec4(0.);
      return lobe(p, d, a, b) + lobe(p, -d, b, a);
    }
    void main() {
      vec3 c = texture(uTex, vUv).rgb, p = decode(c);
      float y = dot(p, Y);
      vec4 x = axis(y, vec2(uPixel.x, 0.));
      vec4 h = axis(y, vec2(0., uPixel.y));
      vec4 best = x.a >= h.a ? x : h;
      o = vec4(best.a > 0. ? encode(clamp(p + uAmount * best.rgb, 0., 1.)) : c, 1.);
    }`;

  // Anillo muestreado cada 45° en el negativo del primer baño, por capa. La
  // diferencia con el centro tiene suma cero. El grano aún no se ha generado.
  const uniforms = `
    uniform sampler2D uAdjTex; uniform vec2 uAdjRadius; uniform float uAdjStrength;
    vec3 adyacencia() {
      vec2 d = uAdjRadius, a = d * .70710678;
      vec3 axial = texture(uAdjTex, vUv + vec2(d.x, 0.)).rgb + texture(uAdjTex, vUv - vec2(d.x, 0.)).rgb
                 + texture(uAdjTex, vUv + vec2(0., d.y)).rgb + texture(uAdjTex, vUv - vec2(0., d.y)).rgb;
      vec3 diagonal = texture(uAdjTex, vUv + a).rgb + texture(uAdjTex, vUv - a).rgb
                    + texture(uAdjTex, vUv + vec2(a.x, -a.y)).rgb + texture(uAdjTex, vUv + vec2(-a.x, a.y)).rgb;
      return uAdjStrength * (texture(uAdjTex, vUv).rgb - (axial + diagonal) * .125);
    }`;

  const states = new WeakMap();
  function state(gl) {
    if (!states.has(gl)) states.set(gl, {});
    return states.get(gl);
  }

  function target(gl, name, w, h, floating) {
    const cache = state(gl);
    if (!cache[name]) cache[name] = { tex: gl.createTexture(), fbo: gl.createFramebuffer(), w: 0, h: 0 };
    const slot = cache[name];
    gl.bindFramebuffer(gl.FRAMEBUFFER, slot.fbo);
    if (slot.w !== w || slot.h !== h) {
      gl.bindTexture(gl.TEXTURE_2D, slot.tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, floating ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA,
        floating ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, slot.tex, 0);
      slot.w = w;
      slot.h = h;
    }
    gl.viewport(0, 0, w, h);
    return slot.tex;
  }

  function clean(gl, program, input, source, level, slot) {
    const w = source.videoWidth || source.naturalWidth || source.width;
    const h = source.videoHeight || source.naturalHeight || source.height;
    const cache = state(gl);
    const P = cache.clean || (cache.clean = program(gl, cleanShader));
    gl.activeTexture(gl.TEXTURE1);
    const output = target(gl, slot, w, h, false);
    gl.useProgram(P.p);
    gl.bindTexture(gl.TEXTURE_2D, input);
    gl.uniform1i(P.u.uTex, 1);
    gl.uniform2f(P.u.uPixel, 1 / w, 1 / h);
    gl.uniform1f(P.u.uAmount, level / 10);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return output;
  }

  function bind(gl, prog, texture, w, h, upp, level, push) {
    gl.activeTexture(gl.TEXTURE8);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(prog.u.uAdjTex, 8);
    gl.uniform2f(prog.u.uAdjRadius, radiusUm / (upp * w), radiusUm / (upp * h));
    gl.uniform1f(prog.u.uAdjStrength, strength(level, push));
  }

  globalThis.flipFilmAcutancia = Object.freeze({ clean, target, bind, uniforms, measure, radiusUm, strength });
})();
