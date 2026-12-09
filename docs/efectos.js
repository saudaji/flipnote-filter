// FLIP · ESTUDIO II · EFECTOS: motor WebGL 2 de efectos de letra y de pieza.
//
// Convierte una capa plana ya dibujada con su transparencia (una palabra, un número,
// una forma o una foto) en los acabados de cartel y animación de ESTUDIO II.
//
// Contrato público (window.flipEfectos):
//   lista() → [{ id, nombre, anima, alcance, mandos: [{ id, nombre, min, max, def }] }]
//   crea(gl) → motor sobre un contexto WebGL 2 ajeno (no crea el suyo)
//     motor.aplica(textura, ancho, alto, id, ajustes, t, destino)
//       · textura : WebGLTexture RGBA de entrada (convención WebGL: y=0 abajo, y=1 arriba)
//       · ancho, alto : dimensiones en píxeles de la salida
//       · id : 'malla' | 'lineas' | 'desfase' | 'estirar' | 'escurrir' |
//              'engordar' | 'fluir' | 'tritono' | 'casete' | 'acabado' | 'pixel' | 'grano'
//       · ajustes : mandos del efecto + paleta (5 colores: fondo, tinta, acento, apoyo, luz)
//                   + semilla (+ capaId opcional para compartir caché de SDF entre efectos)
//                   + caja opcional [x0, y0, x1, y1] en uv de la textura (la de una capa sola: casete y
//                     pixel reparten ráfagas, franjas y degradado dentro de ella; sin caja, el lienzo entero)
//                   + alto opcional (px de la letra: de ahí sale el bloque de pixel)
//       · t : fase de animación en [0, 1] (cierra en bucle exacto: t=0 y t=1 son idénticos)
//       · destino : WebGLFramebuffer o null (canvas principal)
//     motor.invalida(textura) → invalida cachés de SDF/perfil si la textura se sobreescribió
//     motor.suelta() → libera todos los recursos GPU sin fugas
//
// Garantías:
//   · Sin colores fijos en el código: todo tinte nace de la paleta de 5 y/o la capa de entrada.
//   · Campo de distancias con signo (SDF subpíxel 16 bits) calculado una vez por capa y reusado
//     entre efectos (lineas, engordar) mientras la capa no cambie.
//   · Estado WebGL 2 guardado y restaurado íntegramente en finally (como docs/comic.js).
(function (root) {
  'use strict';

  const DEFAULT_PALETTE = [
    [0.06, 0.06, 0.08], // fondo
    [0.95, 0.94, 0.90], // tinta
    [1.00, 0.20, 0.50], // acento
    [0.14, 0.72, 1.00], // apoyo
    [1.00, 0.92, 0.76], // luz
  ];

  const CATALOG = [
    {
      id: 'malla',
      nombre: 'Malla',
      anima: true,
      alcance: 'capa',
      mandos: [
        { id: 'mezcla', nombre: 'Mezcla', min: 0, max: 1, def: 0.55 },
        { id: 'grano', nombre: 'Grano', min: 0, max: 1, def: 0.52 },
        { id: 'deriva', nombre: 'Deriva', min: 0, max: 1, def: 0.55 },
      ],
    },
    {
      id: 'lineas',
      nombre: 'Líneas',
      anima: true,
      alcance: 'capa',
      mandos: [
        { id: 'densidad', nombre: 'Densidad', min: 0, max: 1, def: 0.65 },
        { id: 'grosor', nombre: 'Grosor', min: 0, max: 1, def: 0.36 },
        { id: 'forma', nombre: 'Concéntrico', min: 0, max: 1, def: 0.88 },
      ],
    },
    {
      id: 'desfase',
      nombre: 'Desfase',
      anima: true,
      alcance: 'capa',
      mandos: [
        { id: 'desfase', nombre: 'Desfase', min: 0, max: 1, def: 0.62 },
        { id: 'desenfoque', nombre: 'Desenfoque', min: 0, max: 1, def: 0.70 },
        { id: 'foco', nombre: 'Foco', min: 0, max: 1, def: 0.48 },
      ],
    },
    {
      id: 'estirar',
      nombre: 'Estirar',
      anima: true,
      alcance: 'capa',
      mandos: [
        { id: 'largo', nombre: 'Largo', min: 0, max: 1, def: 0.82 },
        { id: 'cuantas', nombre: 'Cuántas', min: 0, max: 1, def: 0.32 },
        { id: 'calor', nombre: 'Calor', min: 0, max: 1, def: 0.70 },
      ],
    },
    {
      id: 'escurrir',
      nombre: 'Escurrir',
      anima: true,
      alcance: 'capa',
      mandos: [
        { id: 'recorrido', nombre: 'Recorrido', min: 0, max: 1, def: 0.78 },
        { id: 'bandas', nombre: 'Bandas', min: 0, max: 1, def: 0.50 },
        { id: 'grano', nombre: 'Grano', min: 0, max: 1, def: 0.68 },
      ],
    },
    {
      id: 'engordar',
      nombre: 'Engordar',
      anima: true,
      alcance: 'capa',
      mandos: [
        { id: 'grosor', nombre: 'Grosor', min: 0, max: 1, def: 0.68 },
        { id: 'halo', nombre: 'Halo', min: 0, max: 1, def: 0.48 },
        { id: 'ritmo', nombre: 'Ritmo', min: 0, max: 1, def: 0.50 },
      ],
    },
    {
      id: 'fluir',
      nombre: 'Fluir',
      anima: true,
      alcance: 'capa',
      mandos: [
        { id: 'largo', nombre: 'Largo', min: 0, max: 1, def: 0.80 },
        { id: 'onda', nombre: 'Ondulación', min: 0, max: 1, def: 0.72 },
        { id: 'brillo', nombre: 'Resplandor', min: 0, max: 1, def: 0.68 },
      ],
    },
    {
      id: 'tritono',
      nombre: 'Tritono',
      anima: true,
      alcance: 'pieza',
      mandos: [
        { id: 'contraste', nombre: 'Contraste', min: 0, max: 1, def: 0.58 },
        { id: 'balance', nombre: 'Balance', min: 0, max: 1, def: 0.50 },
        { id: 'grano', nombre: 'Grano', min: 0, max: 1, def: 0.72 },
      ],
    },
    {
      id: 'casete',
      nombre: 'Casete',
      anima: true,
      alcance: 'pieza',
      mandos: [
        { id: 'corrimiento', nombre: 'Corrimiento', min: 0, max: 1, def: 0.68 },
        { id: 'rafagas', nombre: 'Ráfagas', min: 0, max: 1, def: 0.78 },
        { id: 'desgaste', nombre: 'Desgaste', min: 0, max: 1, def: 0.45 },
      ],
    },
    {
      id: 'acabado',
      nombre: 'Acabado',
      anima: true,
      alcance: 'pieza',
      mandos: [
        { id: 'grano', nombre: 'Grano', min: 0, max: 1, def: 0.55 },
        { id: 'polvo', nombre: 'Polvo y rayones', min: 0, max: 1, def: 0.55 },
        { id: 'papel', nombre: 'Papel arrugado', min: 0, max: 1, def: 0.58 },
      ],
    },
    {
      id: 'pixel',
      nombre: 'Píxel',
      anima: true,
      alcance: 'capa',
      mandos: [
        { id: 'bloque', nombre: 'Bloque', min: 0, max: 1, def: 0.45 },
        { id: 'tramado', nombre: 'Tramado', min: 0, max: 1, def: 0.70 },
        { id: 'centelleo', nombre: 'Centelleo', min: 0, max: 1, def: 0.50 },
      ],
    },
    {
      id: 'grano',
      nombre: 'Grano',
      anima: false,
      alcance: 'capa',
      mandos: [
        { id: 'cantidad', nombre: 'Cantidad', min: 0, max: 1, def: 0.40 },
        { id: 'tam', nombre: 'Tamaño', min: 0, max: 1, def: 0.30 },
        { id: 'orilla', nombre: 'Orilla', min: 0, max: 1, def: 0.60 },
      ],
    },
  ];

  const CATALOG_MAP = Object.create(null);
  for (let i = 0; i < CATALOG.length; i++) CATALOG_MAP[CATALOG[i].id] = CATALOG[i];

  function lista() {
    return CATALOG.map(item => ({
      id: item.id,
      nombre: item.nombre,
      anima: item.anima,
      alcance: item.alcance,
      mandos: item.mandos.map(m => ({
        id: m.id,
        nombre: m.nombre,
        min: m.min,
        max: m.max,
        def: m.def,
      })),
    }));
  }

  // ── Utilidades de color (CPU para ordenar focos de malla por matiz OKLCH sin cruzar gris) ──
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const toLinJS = c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

  function rgbToOklabJS(rgb) {
    const lr = toLinJS(rgb[0]), lg = toLinJS(rgb[1]), lb = toLinJS(rgb[2]);
    const l = Math.cbrt(Math.max(0, 0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb));
    const m = Math.cbrt(Math.max(0, 0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb));
    const s = Math.cbrt(Math.max(0, 0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb));
    return [
      0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
    ];
  }

  function parseColor(input, fallback) {
    if (input == null || input === false || input === '') return fallback.slice();
    if (Array.isArray(input) && input.length >= 3) {
      const mx = Math.max(input[0], input[1], input[2]);
      const sc = mx > 1.001 ? 1 / 255 : 1;
      return [clamp(input[0] * sc, 0, 1), clamp(input[1] * sc, 0, 1), clamp(input[2] * sc, 0, 1)];
    }
    if (typeof input === 'string') {
      let s = input.trim();
      if (s[0] === '#') s = s.slice(1);
      if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
      if (/^[0-9a-fA-F]{6}$/.test(s)) {
        return [
          parseInt(s.slice(0, 2), 16) / 255,
          parseInt(s.slice(2, 4), 16) / 255,
          parseInt(s.slice(4, 6), 16) / 255,
        ];
      }
      const m = s.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
      if (m) return [clamp(+m[1] / 255, 0, 1), clamp(+m[2] / 255, 0, 1), clamp(+m[3] / 255, 0, 1)];
    }
    return fallback.slice();
  }

  function normalizePalette(paleta) {
    const out = new Float32Array(15);
    const src = Array.isArray(paleta) ? paleta : [];
    for (let i = 0; i < 5; i++) {
      const c = parseColor(src[i], DEFAULT_PALETTE[i]);
      out[i * 3] = c[0];
      out[i * 3 + 1] = c[1];
      out[i * 3 + 2] = c[2];
    }
    return out;
  }

  // Ordena los 4 focos cromáticos (paleta[1..4]) en orden circular de matiz OKLCH
  // para que focos vecinos en la malla sean vecinos en la rueda de color (nunca cruzan gris)
  function sortHueFoci(palFloat) {
    const items = [];
    for (let i = 1; i <= 4; i++) {
      const rgb = [palFloat[i * 3], palFloat[i * 3 + 1], palFloat[i * 3 + 2]];
      const lab = rgbToOklabJS(rgb);
      const chroma = Math.hypot(lab[1], lab[2]);
      let hue = Math.atan2(lab[2], lab[1]);
      if (hue < 0) hue += Math.PI * 2;
      items.push({ rgb, chroma, hue });
    }
    items.sort((a, b) => a.hue - b.hue);
    const out = new Float32Array(12);
    for (let i = 0; i < 4; i++) {
      out[i * 3] = items[i].rgb[0];
      out[i * 3 + 1] = items[i].rgb[1];
      out[i * 3 + 2] = items[i].rgb[2];
    }
    return out;
  }

  function readMandos(def, ajustes) {
    const a = ajustes && typeof ajustes === 'object' ? ajustes : {};
    const vals = [0, 0, 0];
    for (let i = 0; i < def.mandos.length; i++) {
      const m = def.mandos[i];
      const raw = a[m.id];
      const v = typeof raw === 'number' && Number.isFinite(raw) ? raw : m.def;
      vals[i] = clamp(v, m.min, m.max);
    }
    return vals;
  }

  function normSeed(ajustes) {
    const s = ajustes && typeof ajustes.semilla === 'number' && Number.isFinite(ajustes.semilla)
      ? ajustes.semilla : 1;
    const iv = Math.abs(Math.trunc(s)) % 65536;
    return iv === 0 ? 1 : iv;
  }

  function normT(t) {
    if (typeof t !== 'number' || !Number.isFinite(t)) return 0;
    let f = t % 1;
    if (f < 0) f += 1;
    if (f <= 1e-6 || f >= 1 - 1e-6) return 0;
    return f;
  }

  // ── Preservación completa del estado WebGL 2 ──
  function saveGLState(gl) {
    const activeTex = gl.getParameter(gl.ACTIVE_TEXTURE);
    const tex2d = [null, null, null, null];
    for (let u = 0; u < 4; u++) {
      gl.activeTexture(gl.TEXTURE0 + u);
      tex2d[u] = gl.getParameter(gl.TEXTURE_BINDING_2D);
    }
    gl.activeTexture(activeTex);
    return {
      fbo: gl.getParameter(gl.FRAMEBUFFER_BINDING),
      viewport: gl.getParameter(gl.VIEWPORT),
      prog: gl.getParameter(gl.CURRENT_PROGRAM),
      vao: gl.getParameter(gl.VERTEX_ARRAY_BINDING),
      vbo: gl.getParameter(gl.ARRAY_BUFFER_BINDING),
      activeTex,
      tex2d,
      blend: gl.isEnabled(gl.BLEND),
      depth: gl.isEnabled(gl.DEPTH_TEST),
      scissor: gl.isEnabled(gl.SCISSOR_TEST),
      cull: gl.isEnabled(gl.CULL_FACE),
      colorMask: gl.getParameter(gl.COLOR_WRITEMASK),
      unpackAlign: gl.getParameter(gl.UNPACK_ALIGNMENT),
    };
  }

  function restoreGLState(gl, st) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, st.fbo);
    gl.viewport(st.viewport[0], st.viewport[1], st.viewport[2], st.viewport[3]);
    gl.useProgram(st.prog);
    gl.bindVertexArray(st.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, st.vbo);
    for (let u = 0; u < 4; u++) {
      gl.activeTexture(gl.TEXTURE0 + u);
      gl.bindTexture(gl.TEXTURE_2D, st.tex2d[u]);
    }
    gl.activeTexture(st.activeTex);
    if (st.blend) gl.enable(gl.BLEND); else gl.disable(gl.BLEND);
    if (st.depth) gl.enable(gl.DEPTH_TEST); else gl.disable(gl.DEPTH_TEST);
    if (st.scissor) gl.enable(gl.SCISSOR_TEST); else gl.disable(gl.SCISSOR_TEST);
    if (st.cull) gl.enable(gl.CULL_FACE); else gl.disable(gl.CULL_FACE);
    gl.colorMask(st.colorMask[0], st.colorMask[1], st.colorMask[2], st.colorMask[3]);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, st.unpackAlign);
  }

  // ── Bloques GLSL compartidos ──
  const VERT_SRC = `#version 300 es
precision highp float;
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

  const GLSL_COMMON = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;

const float PI = 3.14159265359;
const float TAU = 6.28318530718;

vec3 toLin(vec3 c) {
  return mix(c * (1.0 / 12.92), pow((max(c, 0.0) + 0.055) * (1.0 / 1.055), vec3(2.4)), step(0.04045, c));
}
vec3 toSrgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
vec3 rgbToOklab(vec3 c) {
  vec3 lin = toLin(clamp(c, 0.0, 1.0));
  float l = pow(max(0.0, 0.4122214708 * lin.r + 0.5363325363 * lin.g + 0.0514459929 * lin.b), 1.0 / 3.0);
  float m = pow(max(0.0, 0.2119034982 * lin.r + 0.6806995451 * lin.g + 0.1073969566 * lin.b), 1.0 / 3.0);
  float s = pow(max(0.0, 0.0883024619 * lin.r + 0.2817188376 * lin.g + 0.6299787005 * lin.b), 1.0 / 3.0);
  return vec3(
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
  );
}
vec3 oklabToRgb(vec3 lab) {
  float l_ = lab.x + 0.3963377774 * lab.y + 0.2158037573 * lab.z;
  float m_ = lab.x - 0.1055613458 * lab.y - 0.0638541728 * lab.z;
  float s_ = lab.x - 0.0894841775 * lab.y - 1.2914855480 * lab.z;
  float l = l_ * l_ * l_;
  float m = m_ * m_ * m_;
  float s = s_ * s_ * s_;
  return toSrgb(vec3(
    +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s
  ));
}
vec3 mixOklab(vec3 a, vec3 b, float t) {
  return oklabToRgb(mix(rgbToOklab(a), rgbToOklab(b), clamp(t, 0.0, 1.0)));
}
// Mezcla en OKLCH conservando el croma por el arco más corto (jamás pasa por gris)
vec3 mixOklch(vec3 a, vec3 b, float t) {
  float k = clamp(t, 0.0, 1.0);
  vec3 la = rgbToOklab(a);
  vec3 lb = rgbToOklab(b);
  float ca = length(la.yz);
  float cb = length(lb.yz);
  float L = mix(la.x, lb.x, k);
  float C = mix(ca, cb, k);
  float ha = atan(la.z, la.y);
  float hb = atan(lb.z, lb.y);
  float dh = hb - ha;
  if (dh > PI) dh -= TAU;
  if (dh < -PI) dh += TAU;
  // Si uno es casi acromático, usar el matiz del cromático
  float h = (ca < 0.015) ? hb : ((cb < 0.015) ? ha : (ha + dh * k));
  return oklabToRgb(vec3(L, C * cos(h), C * sin(h)));
}
// Rota el matiz de un color en OKLCH (para derivar puentes armónicos sin colores fijos)
vec3 shiftHueOklch(vec3 c, float dHue, float lShift, float cMult) {
  vec3 lab = rgbToOklab(c);
  float C = length(lab.yz) * cMult;
  float h = atan(lab.z, lab.y) + dHue;
  float L = clamp(lab.x + lShift, 0.02, 0.99);
  return oklabToRgb(vec3(L, C * cos(h), C * sin(h)));
}
float luma(vec3 c) {
  return dot(toLin(clamp(c, 0.0, 1.0)), vec3(0.2126, 0.7152, 0.0722));
}
float lumaSrgb(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

// Empaque 16 bits en dos canales RGBA8 (0..1)
vec2 pack16(float v) {
  float x = clamp(v, 0.0, 1.0) * 65535.0;
  float hi = floor(x / 256.0);
  float lo = x - hi * 256.0;
  return vec2(hi, lo) * (1.0 / 255.0);
}
float unpack16(vec2 rg) {
  float hi = floor(rg.x * 255.0 + 0.5);
  float lo = floor(rg.y * 255.0 + 0.5);
  return (hi * 256.0 + lo) * (1.0 / 65535.0);
}

// Muestreo bilineal manual de alta precisión (16 bits) sobre la textura compartida de SDF:
// devuelve distancia con signo en [-1, +1] (negativa adentro, positiva afuera, 0 en el borde exacto).
float sampleSdf(sampler2D sdfTex, vec2 sdfSize, vec2 uv) {
  vec2 pos = clamp(uv, 0.0, 1.0) * sdfSize - 0.5;
  vec2 f = fract(pos);
  ivec2 i0 = ivec2(floor(pos));
  ivec2 maxI = ivec2(sdfSize) - 1;
  ivec2 p00 = clamp(i0, ivec2(0), maxI);
  ivec2 p10 = clamp(i0 + ivec2(1, 0), ivec2(0), maxI);
  ivec2 p01 = clamp(i0 + ivec2(0, 1), ivec2(0), maxI);
  ivec2 p11 = clamp(i0 + ivec2(1, 1), ivec2(0), maxI);
  float d00 = unpack16(texelFetch(sdfTex, p00, 0).rg);
  float d10 = unpack16(texelFetch(sdfTex, p10, 0).rg);
  float d01 = unpack16(texelFetch(sdfTex, p01, 0).rg);
  float d11 = unpack16(texelFetch(sdfTex, p11, 0).rg);
  float m = mix(mix(d00, d10, f.x), mix(d01, d11, f.x), f.y);
  return (m - 0.5) * 2.0;
}
`;

  // Receta de grano de FLIP (docs/film.js · NUBE y cloudOf)
  const GLSL_GRAIN = `
vec2 gnSorteo(vec2 cell, float salt) {
  uvec2 q = uvec2(ivec2(floor(cell)) + ivec2(131072)) * uvec2(1597334677u, 3812015801u);
  uint s = uint(floor(salt * 1009.0) + 17.0) * 747796405u;
  uint n = (q.x ^ q.y ^ s) * 277803737u;
  n = (n >> ((n >> 28u) + 4u)) ^ n;
  n *= 277803737u;
  uint a = n ^ (n >> 22u);
  uint b = a * 747796405u + 2891336453u;
  b = ((b >> ((b >> 28u) + 4u)) ^ b) * 277803737u;
  b ^= (b >> 22u);
  return vec2(float(a & 0x00ffffffu), float(b & 0x00ffffffu)) * (1.0 / 16777216.0);
}
float gnMuestra(vec2 cell, float salt, float chispa, float sesgo) {
  vec2 u = clamp(gnSorteo(cell, salt), 0.0005, 0.9995);
  float g = mix(sqrt(-2.0 * log(u.x)) * cos(TAU * u.y), log(u.x / (1.0 - u.x)) * 0.551329, chispa);
  return (g + sesgo * (g * g - 1.0)) * inversesqrt(1.0 + 2.0 * sesgo * sesgo);
}
float gnNube(vec2 p, float salt, float chispa, float sesgo) {
  const float F2 = 0.36602540378;
  const float G2 = 0.21132486540;
  vec2 i = floor(p + (p.x + p.y) * F2);
  vec2 x0 = p - i + (i.x + i.y) * G2;
  vec2 i1 = x0.x > x0.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec2 x1 = x0 - i1 + G2;
  vec2 x2 = x0 - 1.0 + 2.0 * G2;
  vec3 d = max(vec3(0.5) - vec3(dot(x0, x0), dot(x1, x1), dot(x2, x2)), 0.0);
  vec3 w = d * d;
  return dot(w, vec3(
    gnMuestra(i, salt, chispa, sesgo),
    gnMuestra(i + i1, salt, chispa, sesgo),
    gnMuestra(i + 1.0, salt, chispa, sesgo)
  )) * inversesqrt(max(dot(w, w), 1e-6));
}
float gnCapa(vec2 px, float lado, mat2 giro, float salt, float chispa, float sesgo) {
  float t = smoothstep(0.75, 1.45, lado);
  float v = 0.0;
  if (t > 0.001) v += t * gnNube(giro * px / lado, salt, chispa, sesgo);
  if (t < 0.999) v += (1.0 - t) * gnMuestra(floor(px), salt + 37.3, chispa, sesgo);
  return v * inversesqrt(t * t + (1.0 - t) * (1.0 - t)) * lado * inversesqrt(lado * lado + 1.3);
}
float gnFilm(vec2 px, float ancho, float tamRef, float salt, float chispa, float sesgo) {
  float m = max(0.85, tamRef * (ancho / 1080.0));
  float o1 = gnCapa(px, 0.463 * m, mat2(0.9914449, -0.1305262, 0.1305262, 0.9914449), salt + 1.1, chispa, sesgo);
  float o2 = gnCapa(px, 1.000 * m, mat2(0.9238795, -0.3826834, 0.3826834, 0.9238795), salt + 17.7, chispa * 0.85, sesgo * 0.7);
  float o3 = gnCapa(px, 2.220 * m, mat2(0.7933533, -0.6087614, 0.6087614, 0.7933533), salt + 53.3, chispa * 0.55, sesgo * 0.35);
  return 0.52 * o1 + 0.36 * o2 + 0.24 * o3;
}
vec3 gnFilmColor(vec2 px, float ancho, float tamRef, float salt, float chispa) {
  float m = max(0.95, tamRef * (ancho / 1080.0));
  float cr = gnCapa(px, m * 1.087, mat2(0.6087614, -0.7933533, 0.7933533, 0.6087614), salt + 109.1, chispa * 0.5, 0.0);
  float cg = gnCapa(px, m * 1.087, mat2(0.9914449, -0.1305262, 0.1305262, 0.9914449), salt + 151.3, chispa * 0.5, 0.0);
  float cb = gnCapa(px, m * 1.351, mat2(0.7933533, -0.6087614, 0.6087614, 0.7933533), salt + 193.7, chispa * 0.4, 0.0);
  return vec3(cr, cg, cb);
}
`;

  // ── Pasadas auxiliares compartidas (SDF subpíxel reutilizable, desenfoque separable, perfil de columna) ──

  // JFA Init con refinamiento subpíxel del cruce alfa=0.5 a lo largo del gradiente (elimina escalones!)
  const FRAG_JFA_INIT = GLSL_COMMON + `
uniform sampler2D uSrc;
uniform vec2 uTexSize;
uniform float uMode; // 0.0 = semillas exteriores (para dist interior), 1.0 = semillas interiores (para dist exterior)
void main() {
  vec2 inv = 1.0 / uTexSize;
  float a  = texture(uSrc, vUv).a;
  float aL = texture(uSrc, vUv - vec2(inv.x, 0.0)).a;
  float aR = texture(uSrc, vUv + vec2(inv.x, 0.0)).a;
  float aD = texture(uSrc, vUv - vec2(0.0, inv.y)).a;
  float aU = texture(uSrc, vUv + vec2(0.0, inv.y)).a;

  bool inside = (a >= 0.5);
  bool isSeed = (uMode < 0.5) ? (!inside) : inside;
  if (!isSeed) {
    outColor = vec4(0.0);
    return;
  }

  vec2 seedUv = vUv;
  // Si somos un píxel de frontera, desplazamos la semilla al cruce exacto alfa=0.5 (subpíxel)
  bool nearEdge = ((aL >= 0.5) != inside) || ((aR >= 0.5) != inside) ||
                  ((aD >= 0.5) != inside) || ((aU >= 0.5) != inside);
  if (nearEdge) {
    vec2 grad = vec2(aR - aL, aU - aD) * 0.5;
    float gLen = length(grad);
    if (gLen > 0.02) {
      float shift = clamp((0.5 - a) / gLen, -0.65, 0.65);
      seedUv = vUv + (grad / gLen) * shift * inv;
    }
  }
  vec2 s = clamp(seedUv, vec2(1.0 / 65535.0), vec2(1.0));
  outColor = vec4(pack16(s.x), pack16(s.y));
}`;

  const FRAG_JFA_STEP = GLSL_COMMON + `
uniform sampler2D uJfa;
uniform vec2 uTexSize;
uniform vec2 uAspect;
uniform float uStep;
void main() {
  vec2 inv = 1.0 / uTexSize;
  float bestD2 = 1e9;
  vec4 bestVal = vec4(0.0);
  for (int dy = -1; dy <= 1; dy++) {
    for (int dx = -1; dx <= 1; dx++) {
      vec2 suv = vUv + vec2(float(dx), float(dy)) * uStep * inv;
      if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) continue;
      vec4 c = texture(uJfa, suv);
      if (c.r + c.g + c.b + c.a <= 0.0001) continue;
      vec2 seed = vec2(unpack16(c.rg), unpack16(c.ba));
      vec2 diff = (seed - vUv) * uAspect;
      float d2 = dot(diff, diff);
      if (d2 < bestD2) {
        bestD2 = d2;
        bestVal = c;
      }
    }
  }
  outColor = bestVal;
}`;

  // Combina JFA interior y exterior en una sola textura SDF de 16 bits con signo [-1, +1]
  const FRAG_SDF_BAKE = GLSL_COMMON + `
uniform sampler2D uSrc;
uniform sampler2D uJfaIn;
uniform sampler2D uJfaOut;
uniform vec2 uAspect;
void main() {
  float a = texture(uSrc, vUv).a;
  vec4 cIn  = texture(uJfaIn, vUv);
  vec4 cOut = texture(uJfaOut, vUv);

  float dIn = 1.0;
  if (cIn.r + cIn.g + cIn.b + cIn.a > 0.0001) {
    vec2 s = vec2(unpack16(cIn.rg), unpack16(cIn.ba));
    dIn = length((vUv - s) * uAspect);
  }
  float dOut = 1.0;
  if (cOut.r + cOut.g + cOut.b + cOut.a > 0.0001) {
    vec2 s = vec2(unpack16(cOut.rg), unpack16(cOut.ba));
    dOut = length((vUv - s) * uAspect);
  }

  // Distancia con signo: negativa dentro de la forma, positiva fuera
  float sd = (a >= 0.5) ? -dIn : dOut;
  float enc = clamp(sd * 0.5 + 0.5, 0.0, 1.0);
  outColor = vec4(pack16(enc), pack16(enc));
}`;

  // Pulido mínimo 3×3 sobre el SDF de 16 bits (elimina micro-temblor numérico de cuantización)
  const FRAG_SDF_SMOOTH = GLSL_COMMON + `
uniform sampler2D uSdf;
uniform vec2 uSdfSize;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 mx = ivec2(uSdfSize) - 1;
  float c = unpack16(texelFetch(uSdf, clamp(p, ivec2(0), mx), 0).rg);
  float n = unpack16(texelFetch(uSdf, clamp(p + ivec2(0, 1), ivec2(0), mx), 0).rg);
  float s = unpack16(texelFetch(uSdf, clamp(p + ivec2(0, -1), ivec2(0), mx), 0).rg);
  float e = unpack16(texelFetch(uSdf, clamp(p + ivec2(1, 0), ivec2(0), mx), 0).rg);
  float w = unpack16(texelFetch(uSdf, clamp(p + ivec2(-1, 0), ivec2(0), mx), 0).rg);
  float ne = unpack16(texelFetch(uSdf, clamp(p + ivec2(1, 1), ivec2(0), mx), 0).rg);
  float nw = unpack16(texelFetch(uSdf, clamp(p + ivec2(-1, 1), ivec2(0), mx), 0).rg);
  float se = unpack16(texelFetch(uSdf, clamp(p + ivec2(1, -1), ivec2(0), mx), 0).rg);
  float sw = unpack16(texelFetch(uSdf, clamp(p + ivec2(-1, -1), ivec2(0), mx), 0).rg);
  float sm = (4.0 * c + 2.0 * (n + s + e + w) + (ne + nw + se + sw)) * (1.0 / 16.0);
  outColor = vec4(pack16(sm), pack16(c));
}`;

  // Desenfoque gaussiano separable de 9 muestras en alfa premultiplicada
  const FRAG_BLUR = GLSL_COMMON + `
uniform sampler2D uSrc;
uniform vec2 uDir;
uniform float uPremultIn;
uniform float uPremultOut;
void main() {
  const float w0 = 0.2270270270;
  const float w1 = 0.1945945946;
  const float w2 = 0.1216216216;
  const float w3 = 0.0540540541;
  const float w4 = 0.0162162162;

  vec4 c0 = texture(uSrc, vUv);
  if (uPremultIn < 0.5) c0.rgb *= c0.a;
  vec4 acc = c0 * w0;

  vec4 cp, cm;
  cp = texture(uSrc, clamp(vUv + uDir * 1.0, 0.0, 1.0)); if (uPremultIn < 0.5) cp.rgb *= cp.a;
  cm = texture(uSrc, clamp(vUv - uDir * 1.0, 0.0, 1.0)); if (uPremultIn < 0.5) cm.rgb *= cm.a;
  acc += (cp + cm) * w1;

  cp = texture(uSrc, clamp(vUv + uDir * 2.0, 0.0, 1.0)); if (uPremultIn < 0.5) cp.rgb *= cp.a;
  cm = texture(uSrc, clamp(vUv - uDir * 2.0, 0.0, 1.0)); if (uPremultIn < 0.5) cm.rgb *= cm.a;
  acc += (cp + cm) * w2;

  cp = texture(uSrc, clamp(vUv + uDir * 3.0, 0.0, 1.0)); if (uPremultIn < 0.5) cp.rgb *= cp.a;
  cm = texture(uSrc, clamp(vUv - uDir * 3.0, 0.0, 1.0)); if (uPremultIn < 0.5) cm.rgb *= cm.a;
  acc += (cp + cm) * w3;

  cp = texture(uSrc, clamp(vUv + uDir * 4.0, 0.0, 1.0)); if (uPremultIn < 0.5) cp.rgb *= cp.a;
  cm = texture(uSrc, clamp(vUv - uDir * 4.0, 0.0, 1.0)); if (uPremultIn < 0.5) cm.rgb *= cm.a;
  acc += (cp + cm) * w4;

  if (uPremultOut < 0.5) {
    if (acc.a > 0.001) acc.rgb /= acc.a;
    else acc = vec4(0.0);
  }
  outColor = clamp(acc, 0.0, 1.0);
}`;

  // Perfil de columna compartido (ancho × 2, 16-bit yBot en fila 0, 16-bit yTop en fila 1, colAlpha en .b)
  const FRAG_COL_PROFILE = GLSL_COMMON + `
uniform sampler2D uSrc;
void main() {
  float x = vUv.x;
  bool wantTop = (vUv.y >= 0.5);

  float yMin = 1.0;
  float yMax = 0.0;
  float maxA = 0.0;
  const int SAMPLES = 128;
  for (int i = 0; i < SAMPLES; i++) {
    float y = (float(i) + 0.5) / float(SAMPLES);
    float a = texture(uSrc, vec2(x, y)).a;
    if (a > maxA) maxA = a;
    if (a > 0.14) {
      if (y < yMin) yMin = y;
      if (y > yMax) yMax = y;
    }
  }
  if (maxA > 0.14) {
    float stepY = 1.0 / float(SAMPLES);
    for (int j = 1; j <= 4; j++) {
      float f = float(j) * 0.25 * stepY;
      if (yMin - f >= 0.0 && texture(uSrc, vec2(x, yMin - f)).a > 0.25) yMin -= f;
      if (yMax + f <= 1.0 && texture(uSrc, vec2(x, yMax + f)).a > 0.25) yMax += f;
    }
  } else {
    yMin = 0.0;
    yMax = 0.0;
  }
  float val = wantTop ? yMax : yMin;
  outColor = vec4(pack16(val), clamp(maxA, 0.0, 1.0), 1.0);
}`;

  // ── 1 · MALLA (Ref 12: degradado de malla ultra-saturado en OKLCH sin pasar por gris + orilla que se disuelve al fondo + grano fino) ──
  const FRAG_MALLA = GLSL_COMMON + GLSL_GRAIN + `
uniform sampler2D uSrc;
uniform vec2 uRes;
uniform vec3 uPal[5];
uniform vec3 uHueCols[4]; // paleta[1..4] ordenados circularmente por matiz OKLCH
uniform vec3 uMandos;     // x=mezcla, y=grano, z=deriva
uniform float uSeed;
uniform float uT;

vec2 hash2(float k) {
  return gnSorteo(vec2(k * 13.7, uSeed * 0.37 + k * 5.3), uSeed * 0.017 + k);
}

void main() {
  vec4 src = texture(uSrc, vUv);
  if (src.a <= 0.002) {
    outColor = vec4(0.0);
    return;
  }

  float mezcla = uMandos.x;
  float granoAmt = uMandos.y;
  float deriva = uMandos.z;
  float ang = TAU * uT;

  float asp = uRes.x / max(uRes.y, 1.0);
  vec2 p = (vUv - 0.5) * vec2(asp, 1.0);

  // Deformación suave y curvilínea del dominio (bucle exacto en t)
  vec2 phaseA = vec2(cos(ang), sin(ang)) * (0.24 * deriva);
  vec2 phaseB = vec2(cos(ang * 2.0 + 1.1), sin(ang * 2.0 + 1.1)) * (0.12 * deriva);
  vec2 s0 = (hash2(1.0) - 0.5) * 3.4;
  vec2 wp = p;
  float warpStr = 0.08 + 0.14 * mezcla;
  wp.x += warpStr * (sin(p.y * 2.7 + s0.x + phaseA.x * 2.5) + 0.40 * cos(p.x * 2.1 - p.y * 1.9 + phaseB.x * 2.0));
  wp.y += warpStr * (cos(p.x * 2.4 + s0.y + phaseA.y * 2.5) + 0.40 * sin(p.y * 2.3 + p.x * 1.7 + phaseB.y * 2.0));

  // 4 focos cromáticos ordenados por matiz OKLCH alrededor del perímetro:
  // cada foco SOLO colinda con matices vecinos → transiciones vibrantes sin cruzar nunca el gris
  vec2 bases[4];
  bases[0] = vec2(-0.14,  0.28); // arriba-izq
  bases[1] = vec2( 0.06, -0.06); // centro-der
  bases[2] = vec2( 0.34, -0.34); // abajo-der
  bases[3] = vec2(-0.40,  0.02); // borde izq

  float rotA = (hash2(9.0).x - 0.5) * 0.50;
  mat2 rot = mat2(cos(rotA), -sin(rotA), sin(rotA), cos(rotA));

  // Softmax firme + conservación explícita de croma OKLCH a medio camino
  float sharpness = mix(24.0, 10.5, mezcla);
  vec3 labSum = vec3(0.0);
  float cSum = 0.0;
  float wSum = 0.0;

  for (int i = 0; i < 4; i++) {
    vec2 r = hash2(float(i) * 3.1 + 2.0);
    vec2 jit = (r - 0.5) * 0.13;
    float phi = r.x * TAU;
    float psi = r.y * TAU;
    float orbit = 0.06 + 0.14 * deriva;
    vec2 drift = vec2(cos(ang + phi), sin(ang + psi)) * orbit;
    vec2 center = rot * (bases[i] + jit) * vec2(asp * 0.96, 0.96) + drift;

    vec3 labI = rgbToOklab(uHueCols[i]);
    float d = length(wp - center);
    float localSharp = sharpness * (i == 3 ? 1.35 : 1.0);
    float w = exp(-d * d * localSharp) + 1e-6;
    labSum += labI * w;
    cSum += length(labI.yz) * w;
    wSum += w;
  }

  vec3 lab = labSum / max(wSum, 1e-6);
  float targetC = cSum / max(wSum, 1e-6);
  float curC = length(lab.yz);
  // Recuperación de croma OKLCH: evita que los pasos intermedios caigan a gris/rosa viejo
  if (curC > 0.005 && targetC > 0.02) {
    float boost = clamp(targetC / curC, 1.0, 2.2);
    lab.yz *= mix(1.0, boost, 0.92);
  }

  // Grano fino estilo FLIP (film.js simplex clouds): palpable en los pasos de color como ref 12
  float g = gnFilm(gl_FragCoord.xy, uRes.x, 1.75, uSeed + 31.0, 0.54, 0.10);
  if (granoAmt > 0.001) {
    float gFine = gnCapa(gl_FragCoord.xy, max(0.85, 1.05 * (uRes.x / 1080.0)),
                         mat2(0.9914449, -0.1305262, 0.1305262, 0.9914449), uSeed + 71.0, 0.56, 0.06);
    float amp = granoAmt * 0.060;
    lab.x = clamp(lab.x + (0.58 * g + 0.42 * gFine) * amp, 0.0, 1.0);
    vec3 gc = gnFilmColor(gl_FragCoord.xy, uRes.x, 1.9, uSeed + 101.0, 0.45);
    lab.y += gc.r * amp * 0.22;
    lab.z += gc.b * amp * 0.16;
  }

  vec3 rgb = oklabToRgb(lab);

  // Una orilla/esquina de la forma se disuelve suavemente al papel/fondo (como abajo-izq del 2 en ref 12)
  // Usando transparencia + grano de aerógrafo: se disuelve al blanco en paleta clara y al negro en paleta oscura.
  vec2 dissolveCorner = rot * vec2(-0.32, -0.44) * vec2(asp, 1.0) + vec2(cos(ang + 2.1), sin(ang + 2.1)) * (0.04 * deriva);
  float dDissolve = length(wp - dissolveCorner);
  float dissolveMask = smoothstep(0.10, 0.40, dDissolve + g * (0.045 * granoAmt));
  // Dejar un sutil desvanecido de alfa (conservando la lectura del contorno)
  float outA = src.a * mix(0.10, 1.0, dissolveMask);
  // En la transición hacia la disolución, acercar ligeramente el tono al papel (uPal[0]) para fundido cremoso
  rgb = mix(uPal[0], rgb, smoothstep(0.0, 0.55, dissolveMask));

  if (outA <= 0.002) {
    outColor = vec4(0.0);
    return;
  }
  outColor = vec4(clamp(rgb, 0.0, 1.0), clamp(outA, 0.0, 1.0));
}`;

  // ── 2 · LÍNEAS (Ref 13: anillos y paralelas finísimos sin dientes por SDF subpíxel + cambio de color + velo de luz) ──
  const FRAG_LINEAS = GLSL_COMMON + GLSL_GRAIN + `
uniform sampler2D uSrc;
uniform sampler2D uSdf;
uniform vec2 uSdfSize;
uniform vec2 uRes;
uniform vec3 uPal[5];
uniform vec3 uMandos; // x=densidad, y=grosor, z=forma (0=paralelas, 1=concéntricas)
uniform float uSeed;
uniform float uT;

void main() {
  vec4 src = texture(uSrc, vUv);
  float minDim = min(uRes.x, uRes.y);
  vec2 asp = uRes / minDim;

  // Distancia con signo suave de 16 bits desde la caché compartida de SDF (negativa adentro, positiva afuera)
  float sd = sampleSdf(uSdf, uSdfSize, vUv);
  float distIn = max(0.0, -sd);
  float distOut = max(0.0, sd);

  // Velo de luz suave alrededor de la forma llena de líneas (como el resplandor exterior de B/O/K en ref 13)
  float veilR = 0.022;
  float veil = 0.0;
  if (distOut > 0.0 && distOut < veilR * 3.2) {
    veil = exp(-distOut / (veilR * 0.42)) * (1.0 - smoothstep(veilR * 2.0, veilR * 3.2, distOut)) * 0.28;
  }

  if (src.a <= 0.002 && veil <= 0.002) {
    outColor = vec4(0.0);
    return;
  }

  float densidad = uMandos.x;
  float grosor = uMandos.y;
  float forma = uMandos.z;

  // Respiración muy sutil en bucle exacto (t=0 y t=1 idénticos)
  float breath = 0.35 * sin(TAU * uT);

  // Coordenada paralela (ángulo determinista por semilla)
  vec2 r = gnSorteo(vec2(uSeed, 7.0), uSeed * 0.013 + 3.1);
  float angChoices[4];
  angChoices[0] = 0.0;
  angChoices[1] = PI * 0.5;
  angChoices[2] = 0.12;
  angChoices[3] = -0.12;
  int idx = int(floor(r.x * 4.0)) & 3;
  float baseAng = angChoices[idx];
  vec2 dirP = vec2(sin(baseAng), cos(baseAng));
  float coordPar = dot((vUv - 0.5) * asp, dirP) + 0.5;

  // Líneas más finas y juntas como ref 13 (invariantes al escalar 1080 ↔ 2560)
  float freq = mix(92.0, 245.0, densidad);
  float duty = mix(0.16, 0.52, grosor);
  float halfDuty = 0.5 * duty;

  float phaseC = distIn * freq + breath;
  float phaseP = coordPar * freq + breath;

  // Suavizado analítico real por derivadas de pantalla (dFdx/dFdy) → anillos sedosos al 100 %
  float fwC = max(length(vec2(dFdx(phaseC), dFdy(phaseC))), freq / minDim);
  float fwP = max(length(vec2(dFdx(phaseP), dFdy(phaseP))), freq / minDim);
  float aaC = fwC * 1.15;
  float aaP = fwP * 1.15;

  float fC = abs(fract(phaseC + 0.5) - 0.5);
  float fP = abs(fract(phaseP + 0.5) - 0.5);

  float lineC = 1.0 - smoothstep(halfDuty - aaC, halfDuty + aaC, fC);
  float lineP = 1.0 - smoothstep(halfDuty - aaP, halfDuty + aaP, fP);

  // Atenuación anti-aliasing cuando la frecuencia roza Nyquist (evita muaré digital en escalas chicas)
  lineC = mix(lineC, duty, smoothstep(0.45, 0.95, fwC));
  lineP = mix(lineP, duty, smoothstep(0.45, 0.95, fwP));

  float lineMask;
  if (forma >= 0.82) {
    lineMask = lineC;
  } else if (forma <= 0.18) {
    lineMask = lineP;
  } else {
    float blend = (forma - 0.18) / 0.64;
    float wC = smoothstep(0.0, 0.55, blend);
    float wP = 1.0 - smoothstep(0.45, 1.0, blend);
    lineMask = clamp(max(lineC * wC, lineP * wP) + 0.30 * lineC * lineP * min(wC, wP), 0.0, 1.0);
  }

  // Cambio de color a lo largo de la forma (como el cian→verde de B y oliva→naranja del círculo en ref 13)
  float sweep = clamp(vUv.x * 0.55 + (1.0 - vUv.y) * 0.45 + 0.08 * sin(TAU * uT), 0.0, 1.0);
  vec3 palColor = mixOklch(uPal[3], uPal[2], smoothstep(0.08, 0.92, sweep));
  palColor = mixOklch(palColor, uPal[4], smoothstep(0.06, 0.0, distIn) * 0.32);

  // Si la capa ya trae color cromático propio, conservarlo y modular su matiz suavemente a lo largo
  vec3 srcLab = rgbToOklab(src.rgb);
  float srcChroma = length(srcLab.yz);
  vec3 tintedSrc = mixOklch(src.rgb, shiftHueOklch(src.rgb, 0.55, 0.05, 1.08), sweep * 0.75);
  tintedSrc = mixOklch(tintedSrc, uPal[4], smoothstep(0.045, 0.0, distIn) * 0.28);
  vec3 lineRgb = mix(palColor, tintedSrc, smoothstep(0.05, 0.14, srcChroma));

  // Filo luminoso sutil justo en el contorno exterior de la forma
  float rim = smoothstep(1.25 / freq, 0.0, distIn) * 0.55 * src.a;
  float insideA = src.a * clamp(max(lineMask, rim), 0.0, 1.0);

  // Velo exterior de luz en color de las líneas (usa uPal[3]/uPal[2] cuando src.a == 0)
  vec3 veilRgb = mix(palColor, lineRgb, smoothstep(0.0, 0.4, src.a));
  float outA = clamp(max(insideA, veil), 0.0, 1.0);
  if (outA <= 0.002) {
    outColor = vec4(0.0);
    return;
  }

  vec3 finalRgb = mix(veilRgb, lineRgb, smoothstep(0.0, 0.35, insideA / max(outA, 0.01)));
  float g = gnFilm(gl_FragCoord.xy, uRes.x, 1.35, uSeed + 19.0, 0.42, 0.05);
  finalRgb = clamp(finalRgb + g * 0.018, 0.0, 1.0);

  outColor = vec4(finalRgb, outA);
}`;

  // ── 3 · DESFASE (Ref 13: tintas traslúcidas saturadas sin quemar a blanco + barrido direccional en una zona + convive con líneas) ──
  const FRAG_DESFASE = GLSL_COMMON + GLSL_GRAIN + `
uniform sampler2D uSrc;
uniform vec2 uRes;
uniform vec3 uPal[5];
uniform vec3 uMandos; // x=desfase, y=desenfoque, z=foco
uniform float uSeed;
uniform float uT;

// Barrido direccional tipo exposición movida (13 muestras ponderadas a lo largo de sweepVec; 1 muestra exacta si blurAmt≈0)
vec4 sampleSweep(vec2 uv, vec2 sweepVec, float blurAmt, float jit) {
  vec2 cUv = clamp(uv, 0.0, 1.0);
  if (blurAmt <= 0.004) return texture(uSrc, cUv);
  vec4 acc = vec4(0.0);
  float wSum = 0.0;
  const int TAPS = 13;
  for (int i = 0; i < TAPS; i++) {
    // Arrastramos la figura hacia un lado (0..1) con una leve cola hacia atrás (-0.18..1.0)
    float u = (float(i) + jit) / float(TAPS);
    float s = mix(-0.18, 1.0, u);
    // Perfil asimétrico de exposición movida: fuerte cerca de la posición y cae en cola suave
    float w = exp(-abs(s) * 1.85) * (1.0 - 0.35 * u);
    vec2 suv = clamp(uv + sweepVec * s, 0.0, 1.0);
    vec4 c = texture(uSrc, suv);
    // Acumular en alfa premultiplicada para no meter halos negros en líneas finas
    acc += vec4(c.rgb * c.a, c.a) * w;
    wSum += w;
  }
  acc /= max(wSum, 1e-5);
  if (acc.a > 0.001) acc.rgb /= acc.a;
  else acc = vec4(0.0);
  return clamp(acc, 0.0, 1.0);
}

// Mezcla de tintas traslúcidas saturadas sobre fondo oscuro (nunca quema a blanco/crema)
vec3 mixInksDark(vec3 c1, float a1, vec3 c2, float a2, vec3 c3, float a3) {
  // Pesos de presencia de cada tinta
  float w1 = a1, w2 = a2, w3 = a3;
  float sumW = w1 + w2 + w3 + 1e-5;

  // Color dominante cuando hay una sola tinta
  vec3 singleCol = (c1 * w1 + c2 * w2 + c3 * w3) / sumW;

  // Mezclas secundarias saturadas por pares (tinta traslúcida en OKLCH, croma preservado y luminancia acotada!)
  // c1+c2 (rosa + cian → azul-violeta eléctrico), c2+c3 (cian + amarillo → verde-esmeralda), c1+c3 (rosa + amarillo → naranja-coral)
  vec3 p12 = mixOklch(c1, c2, 0.50);
  vec3 p23 = mixOklch(c2, c3, 0.50);
  vec3 p13 = mixOklch(c1, c3, 0.50);
  // Bajar ligeramente L y subir croma en traslapes para que sea un NUEVO color saturado (como ref 13), jamás blanco
  vec3 l12 = rgbToOklab(p12); l12.x = min(l12.x * 0.90, 0.66); l12.yz *= 1.24; p12 = oklabToRgb(l12);
  vec3 l23 = rgbToOklab(p23); l23.x = min(l23.x * 0.92, 0.72); l23.yz *= 1.18; p23 = oklabToRgb(l23);
  vec3 l13 = rgbToOklab(p13); l13.x = min(l13.x * 0.90, 0.70); l13.yz *= 1.20; p13 = oklabToRgb(l13);

  float o12 = a1 * a2;
  float o23 = a2 * a3;
  float o13 = a1 * a3;
  float oSum = o12 + o23 + o13;

  vec3 col = singleCol;
  if (oSum > 0.002) {
    vec3 pairCol = (p12 * o12 + p23 * o23 + p13 * o13) / oSum;
    col = mix(singleCol, pairCol, smoothstep(0.05, 0.85, clamp(oSum, 0.0, 1.0)));
  }

  // Traslape triple: tono joya profundo y saturado (mezcla sustractiva + toque cromático, NUNCA crema blanco)
  float o3 = a1 * a2 * a3;
  if (o3 > 0.002) {
    vec3 deepJewel = shiftHueOklch(mixOklch(p12, p13, 0.42), 0.15, -0.06, 1.25);
    vec3 ld = rgbToOklab(deepJewel);
    ld.x = clamp(ld.x, 0.34, 0.62);
    deepJewel = oklabToRgb(ld);
    col = mix(col, deepJewel, smoothstep(0.08, 0.85, o3) * 0.88);
  }
  return clamp(col, 0.0, 1.0);
}

void main() {
  float desfase = uMandos.x;
  float blurMax = uMandos.y;
  float foco = uMandos.z;

  vec2 r = gnSorteo(vec2(uSeed, 19.0), uSeed * 0.021 + 5.7);
  // Eje del barrido: una zona nítida (blur=0) y el otro costado se arrastra direccionalmente (exposición movida)
  float tilt = (r.x - 0.5) * 0.36;
  vec2 sweepDir = normalize(vec2(cos(tilt), sin(tilt)));
  float focusLine = mix(-0.34, 0.34, foco) + 0.035 * sin(TAU * uT);
  float signedD = dot(vUv - 0.5, sweepDir) - focusLine;

  // Zona nítida de un lado, barrido direccional creciente hacia el otro lado (ref 13)
  float blurZone = smoothstep(-0.06, 0.30, signedD);
  float blurAmt = blurZone * blurMax;

  float minDim = min(uRes.x, uRes.y);
  vec2 pxScale = vec2(minDim / uRes.x, minDim / uRes.y);
  float shiftDist = (0.005 + desfase * 0.085) * (1.0 + 0.07 * sin(TAU * uT));
  vec2 dirA = sweepDir * pxScale;
  vec2 dirB = vec2(-sweepDir.y, sweepDir.x) * pxScale;

  // 3 copias bien separadas: rosa (acento), cian (apoyo) y amarillo (luz)
  vec2 off1 = -dirA * shiftDist + dirB * (shiftDist * 0.18);
  vec2 off2 =  dirA * shiftDist - dirB * (shiftDist * 0.16);
  vec2 off3 =  dirA * (shiftDist * 0.10) - dirB * (shiftDist * 0.46);

  // Longitud del barrido direccional en la zona borrosa (hasta ~13 % del ancho)
  vec2 sweepVec = dirA * (blurAmt * 0.135);
  float jit = gnSorteo(gl_FragCoord.xy, uSeed * 0.017 + 7.1).x;

  vec4 s1 = sampleSweep(vUv + off1,  sweepVec, blurAmt, jit);
  vec4 s2 = sampleSweep(vUv + off2, -sweepVec * 0.72, blurAmt * 0.85, fract(jit + 0.37));
  vec4 s3 = sampleSweep(vUv + off3,  sweepVec * 0.55, blurAmt * 0.65, fract(jit + 0.71));

  float a1 = s1.a;
  float a2 = s2.a;
  float a3 = s3.a;

  float unionA = clamp(1.0 - (1.0 - a1) * (1.0 - a2) * (1.0 - a3), 0.0, 1.0);
  if (unionA <= 0.002) {
    outColor = vec4(0.0);
    return;
  }

  // Si la entrada ya trae color propio (p. ej. tras aplicar 'lineas'), se funde armónicamente con las 3 tintas
  vec3 c1 = mix(uPal[2], mixOklch(uPal[2], s1.rgb, 0.40), smoothstep(0.06, 0.20, length(rgbToOklab(s1.rgb).yz)));
  vec3 c2 = mix(uPal[3], mixOklch(uPal[3], s2.rgb, 0.40), smoothstep(0.06, 0.20, length(rgbToOklab(s2.rgb).yz)));
  vec3 c3 = mix(uPal[4], mixOklch(uPal[4], s3.rgb, 0.40), smoothstep(0.06, 0.20, length(rgbToOklab(s3.rgb).yz)));

  // Sobre fondo claro: tintas traslúcidas multiplicativas (sobreimpresión). Sobre oscuro: geles saturados sin blanco.
  float isLightBg = smoothstep(0.42, 0.62, lumaSrgb(uPal[0]));
  vec3 multLight = mix(vec3(1.0), c1, a1 * 0.85) * mix(vec3(1.0), c2, a2 * 0.85) * mix(vec3(1.0), c3, a3 * 0.82);
  vec3 darkGel = mixInksDark(c1, a1, c2, a2, c3, a3);
  vec3 rgb = mix(darkGel, multLight, isLightBg);

  float g = gnFilm(gl_FragCoord.xy, uRes.x, 1.55, uSeed + 41.0, 0.45, 0.06);
  rgb = clamp(rgb + g * (0.014 + 0.024 * blurAmt), 0.0, 1.0);

  // Alfa limpia: traslúcida donde va una sola copia, firme donde se sobreponen
  float overlap = clamp(a1 * a2 + a2 * a3 + a1 * a3, 0.0, 1.0);
  float outA = clamp(unionA * mix(0.80, 0.96, overlap), 0.0, 1.0);
  outColor = vec4(clamp(rgb, 0.0, 1.0), outA);
}`;

  // ── 4 · ESTIRAR (Ref 14: agujas muy delgadas hasta el borde + último tercio en gas azul-violeta traslúcido + sin escalones + halo concentrado en columnas estiradas) ──
  const FRAG_ESTIRAR_H = GLSL_COMMON + `
uniform sampler2D uSrc;
uniform vec2 uRes;
void main() {
  float a0 = texture(uSrc, vUv).a;
  // Perfil estrecho (cada asta) + domo puntiagudo + halo ancho suave para el gas azul-violeta del último tercio
  float accN = a0 * 0.30, wN = 0.30;
  float accD = a0 * 0.24, wD = 0.24;
  float accG = a0 * 0.18, wG = 0.18;
  for (int i = 1; i <= 5; i++) {
    float fi = float(i) / 5.0;
    float w1 = exp(-fi * fi * 3.0);
    float dx1 = fi * 0.0045;
    accN += (texture(uSrc, vec2(clamp(vUv.x + dx1, 0.0, 1.0), vUv.y)).a +
             texture(uSrc, vec2(clamp(vUv.x - dx1, 0.0, 1.0), vUv.y)).a) * w1;
    wN += 2.0 * w1;

    float w2 = 1.0 - fi * 0.86;
    float dx2 = fi * 0.017;
    accD += (texture(uSrc, vec2(clamp(vUv.x + dx2, 0.0, 1.0), vUv.y)).a +
             texture(uSrc, vec2(clamp(vUv.x - dx2, 0.0, 1.0), vUv.y)).a) * w2;
    wD += 2.0 * w2;

    float w3 = exp(-fi * fi * 1.6);
    float dx3 = fi * 0.026;
    accG += (texture(uSrc, vec2(clamp(vUv.x + dx3, 0.0, 1.0), vUv.y)).a +
             texture(uSrc, vec2(clamp(vUv.x - dx3, 0.0, 1.0), vUv.y)).a) * w3;
    wG += 2.0 * w3;
  }
  float narrow = accN / wN;
  float dome = accD / wD;
  float gasProf = accG / wG;
  float needle = clamp(narrow * (0.18 + 0.90 * dome), 0.0, 1.0);
  outColor = vec4(a0, gasProf, needle, 1.0);
}`;

  // Pasada 2: agujas muy delgadas y largas (80 pasos con sub-desplazamiento continuo → cero escalones!) + gas traslúcido en el último tercio
  const FRAG_ESTIRAR_V = GLSL_COMMON + GLSL_GRAIN + `
uniform sampler2D uProf;
uniform sampler2D uCol;
uniform vec2 uRes;
uniform vec3 uMandos; // x=largo, y=cuantas, z=calor
uniform float uSeed;
uniform float uT;

vec2 wordSpanX() {
  float xMin = 1.0;
  float xMax = 0.0;
  for (int i = 0; i < 32; i++) {
    float x = (float(i) + 0.5) / 32.0;
    float a = texture(uCol, vec2(x, 0.25)).b;
    if (a > 0.15) {
      xMin = min(xMin, x);
      xMax = max(xMax, x);
    }
  }
  if (xMax <= xMin) return vec2(0.25, 0.75);
  return vec2(xMin, xMax);
}

// Selección fina de columnas: agujas delgadas (no velas gordas); el resto casi no se estira
float spireSelector(float x, vec2 span, float cuantas, float isUp) {
  float u = (x - span.x) / max(span.y - span.x, 0.08);
  if (u < -0.04 || u > 1.04) return 0.0;

  float nSpire = mix(1.2, 5.0, cuantas);
  float width = mix(0.028, 0.068, cuantas);

  float flip = (gnSorteo(vec2(uSeed, 17.0), uSeed * 0.019 + 2.3).x > 0.30) ? 0.0 : 1.0;
  float sideLeft = (isUp > 0.5) ? (1.0 - flip) : flip;

  float best = 0.0;
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float isOn = clamp(nSpire - fi, 0.0, 1.0);
    if (isOn <= 0.01) continue;
    vec2 r = gnSorteo(vec2(fi * 7.1 + isUp * 19.0, uSeed), uSeed * 0.013 + fi * 3.7 + isUp * 5.1);
    float pos;
    if (i == 0) {
      pos = (sideLeft > 0.5) ? mix(0.07, 0.17, r.x) : mix(0.82, 0.93, r.x);
    } else if (i == 1) {
      pos = (sideLeft > 0.5) ? mix(0.23, 0.35, r.x) : mix(0.64, 0.76, r.x);
    } else {
      pos = mix(0.10, 0.90, r.x);
    }
    float amp = mix(0.78, 1.0, r.y) * isOn * (i < 2 ? 1.0 : 0.74);
    float w = exp(-pow((u - pos) / width, 2.0)) * amp;
    best = max(best, w);
  }
  return best;
}

void main() {
  float largo = uMandos.x;
  float cuantas = uMandos.y;
  float pulse = 1.0 + 0.04 * sin(TAU * uT);
  float maxReach = mix(0.26, 0.92, largo) * pulse;

  vec2 span = wordSpanX();
  float selUp = spireSelector(vUv.x, span, cuantas, 1.0);
  float selDn = spireSelector(vUv.x, span, cuantas, 0.0);
  float selAny = max(selUp, selDn);

  float envUp = maxReach * max(selUp, 0.015);
  float envDn = maxReach * max(selDn, 0.015);

  vec3 here = texture(uProf, vUv).rgb;
  float yBot = unpack16(texture(uCol, vec2(vUv.x, 0.25)).rg);
  float yTop = unpack16(texture(uCol, vec2(vUv.x, 0.75)).rg);
  float colA = texture(uCol, vec2(vUv.x, 0.25)).b;
  float allowUp = (colA > 0.16 && yTop > 0.005) ? smoothstep(yTop - 0.042, yTop - 0.004, vUv.y) : 1.0;
  float allowDn = (colA > 0.16 && yBot > 0.005) ? smoothstep(yBot + 0.042, yBot + 0.004, vUv.y) : 1.0;

  float coreUp = 0.0, coreDn = 0.0;
  float gasUp  = 0.0, gasDn  = 0.0;

  // 80 pasos con sub-desplazamiento determinista por píxel (elimina cualquier escalón al 100 %!)
  const int STEPS = 80;
  float jit = gnSorteo(gl_FragCoord.xy, uSeed * 0.011 + 4.1).x;

  for (int i = 0; i < STEPS; i++) {
    float frac = (float(i) + jit) / float(STEPS);
    float u = frac * frac * 0.35 + frac * 0.65;

    // Estirado hacia ARRIBA
    if (selUp > 0.02 && allowUp > 0.01) {
      float yBelow = vUv.y - u * envUp;
      if (yBelow >= 0.0) {
        vec3 sp = texture(uProf, vec2(vUv.x, yBelow)).rgb;
        if (sp.g > 0.005) {
          // Núcleo aguja muy delgado (se apaga antes del último tercio, dejando espacio al gas azul-violeta!)
          float needleTaper = pow(clamp(sp.b, 0.0, 1.0), 1.45 + u * 5.2);
          float coreDecay = pow(max(0.0, 1.0 - u / 0.74), 1.55) * step(u, 0.74);
          coreUp = max(coreUp, needleTaper * coreDecay * allowUp);

          // Gas azul-violeta traslúcido que domina el último tercio hasta el borde del cartel
          float gasTaper = pow(clamp(sp.g, 0.0, 1.0), 0.95 + u * 1.45);
          float gasDecay = pow(max(0.0, 1.0 - u), 1.05);
          gasUp = max(gasUp, gasTaper * gasDecay * allowUp * smoothstep(0.04, 0.30, selUp));
        }
      }
    }

    // Estirado hacia ABAJO
    if (selDn > 0.02 && allowDn > 0.01) {
      float yAbove = vUv.y + u * envDn;
      if (yAbove <= 1.0) {
        vec3 sp = texture(uProf, vec2(vUv.x, yAbove)).rgb;
        if (sp.g > 0.005) {
          float needleTaper = pow(clamp(sp.b, 0.0, 1.0), 1.45 + u * 5.2);
          float coreDecay = pow(max(0.0, 1.0 - u / 0.74), 1.55) * step(u, 0.74);
          coreDn = max(coreDn, needleTaper * coreDecay * allowDn);

          float gasTaper = pow(clamp(sp.g, 0.0, 1.0), 0.95 + u * 1.45);
          float gasDecay = pow(max(0.0, 1.0 - u), 1.05);
          gasDn = max(gasDn, gasTaper * gasDecay * allowDn * smoothstep(0.04, 0.30, selDn));
        }
      }
    }
  }

  float core = max(coreUp, coreDn);
  float gas  = max(gasUp, gasDn);
  // El borde térmico en la letra se concentra SOLO cerca de las columnas estiradas (no rodea parejo toda la palabra!)
  float localRim = here.g * (0.04 + 0.42 * smoothstep(0.05, 0.55, selAny));
  float heat = clamp(max(core * 0.92 + gas * 0.26, max(gas * 0.34, localRim)), 0.0, 1.0);

  // R = calor total (núcleo + gas), G = componente gaseosa traslúcida del último tercio, B = peso de columna estirada
  outColor = vec4(heat, clamp(gas, 0.0, 1.0), clamp(selAny, 0.0, 1.0), 1.0);
}`;

  // Pasada 3: aguja blanca delgada → capas finas naranja/rojo/azul → gas azul-violeta traslúcido que se pierde
  const FRAG_ESTIRAR_FINAL = GLSL_COMMON + GLSL_GRAIN + `
uniform sampler2D uSrc;
uniform sampler2D uHeat;
uniform vec2 uRes;
uniform vec3 uPal[5];
uniform vec3 uMandos; // x=largo, y=cuantas, z=calor
uniform float uSeed;

vec3 thermalRamp(float h, float calor) {
  vec3 cApoyo  = uPal[3];
  vec3 cAcento = uPal[2];
  vec3 cLuz    = uPal[4];
  vec3 cViolet = shiftHueOklch(mixOklch(cApoyo, cAcento, 0.48), 0.0, -0.22, 1.18);
  vec3 cWarm   = shiftHueOklch(cAcento, 0.60, 0.14, 1.10);
  cWarm = mixOklch(cWarm, cLuz, 0.18);

  // Capas finas alrededor del núcleo blanco delgado:
  // 0.00..0.24 violeta → 0.24..0.42 azul → 0.42..0.56 rojo → 0.56..0.76 naranja → 0.76..0.95 blanco aguja
  float t = clamp(pow(clamp(h, 0.0, 1.0), mix(1.12, 0.84, calor)), 0.0, 1.0);
  vec3 col = cViolet;
  col = mixOklch(col, cApoyo,  smoothstep(0.08, 0.30, t));
  col = mixOklch(col, cAcento, smoothstep(0.32, 0.50, t));
  col = mixOklch(col, cWarm,   smoothstep(0.50, 0.72, t));
  col = mixOklch(col, cLuz,    smoothstep(0.74, 0.94, t));
  return col;
}

void main() {
  vec4 src = texture(uSrc, vUv);
  vec3 hf = texture(uHeat, vUv).rgb;
  float calor = uMandos.z;

  float g = gnFilm(gl_FragCoord.xy, uRes.x, 1.30, uSeed + 61.0, 0.44, 0.05);
  float heat = clamp(hf.r + g * 0.012 * smoothstep(0.03, 0.22, hf.r), 0.0, 1.0);
  float gas = hf.g;
  float selW = hf.b;

  // Alfa gaseosa suave en el último tercio (azul-violeta traslúcido que se desvanece en el fondo)
  float coreA = smoothstep(0.24, 0.55, heat);
  float gasA  = smoothstep(0.025, 0.38, max(heat, gas * 0.92)) * mix(0.62, 0.96, coreA);
  float outA = clamp(max(src.a, gasA), 0.0, 1.0);
  if (outA <= 0.002) {
    outColor = vec4(0.0);
    return;
  }

  vec3 thermRgb = thermalRamp(heat, calor);

  // Letra blanca limpia sin contorno; el calor entra sutilmente solo en las columnas estiradas
  float innerHeat = smoothstep(0.28, 0.82, heat) * smoothstep(0.15, 0.75, selW) * (1.0 - smoothstep(0.78, 1.0, src.a));
  vec3 letterRgb = mix(src.rgb, mix(src.rgb, thermRgb, 0.32), innerHeat);
  float srcOnTop = smoothstep(0.14, 0.80, src.a);
  vec3 finalRgb = mix(thermRgb, letterRgb, srcOnTop);
  finalRgb = clamp(finalRgb + g * 0.010 * (1.0 - srcOnTop * 0.85), 0.0, 1.0);

  outColor = vec4(finalRgb, outA);
}`;

  // ── 5 · ESCURRIR (Ref 15 + mov-ref15-8fps: perfil lejano difuminado + bruma azul larga junto a la palabra + aerógrafo fino + encendido desde el extremo lejano) ──
  const FRAG_ESCURRIR_FINAL = GLSL_COMMON + GLSL_GRAIN + `
uniform sampler2D uSrc;
uniform sampler2D uBlur; // silueta suavizada para el borde lejano fiel al perfil de la letra
uniform sampler2D uCol;
uniform vec2 uRes;
uniform vec3 uPal[5];
uniform vec3 uMandos; // x=recorrido, y=bandas, z=grano
uniform float uSeed;
uniform float uT;
uniform float uStatic;

float easeInOut(float x) {
  float c = clamp(x, 0.0, 1.0);
  return c * c * (3.0 - 2.0 * c);
}

// Evalúa la estela en una dirección:
// dFar = distancia desde el extremo lejano (0 en el borde lejano, travel junto a la palabra).
// farSil = silueta difuminada de la letra en su posición lejana (evita medias lunas artificiales).
vec4 evalTrail(float dFar, float travel, float colAlpha, float colThick, float farSil, float ignite, float bandFreq, float granoAmt, vec2 px) {
  if (colAlpha <= 0.004 || travel <= 0.002) return vec4(0.0);
  if (dFar < -0.025 || dFar > travel + 0.025) return vec4(0.0);

  // Grano de aerógrafo fino y suave (familia film.js, sin punteado duro)
  float gFine = gnFilm(px, uRes.x, 1.20, uSeed + 23.0, 0.44, 0.05);
  float gSoft = gnFilm(px, uRes.x, 2.05, uSeed + 89.0, 0.38, 0.04);
  float air = (0.62 * gFine + 0.38 * gSoft) * (0.20 + 0.80 * granoAmt);

  // Extremo lejano: conserva el perfil exacto de la letra en su posición anterior, difuminado suave
  float edgeFromDist = smoothstep(-0.012, 0.028, dFar + air * 0.008);
  float edgeFar = clamp(max(edgeFromDist, farSil * smoothstep(-0.025, 0.008, dFar)), 0.0, 1.0);
  float uSpan = clamp(dFar / max(travel, 0.001), 0.0, 1.0);

  // Bruma base del fantasma (azul/lavanda apenas más clara que el fondo, 100 % desde la paleta)
  vec3 cMist = mixOklab(uPal[0], uPal[4], 0.38);
  cMist = mixOklab(cMist, uPal[3], 0.14);

  // Tintas de bandas (todas de la paleta): rojo-naranja (acento), rosa (apoyo), lavanda (puente de fondo+luz)
  vec3 cRed  = uPal[2];
  vec3 cPink = uPal[3];
  vec3 cLav  = mixOklab(uPal[0], uPal[4], 0.54);
  cLav = mixOklab(cLav, uPal[3], 0.24);

  // Distribución NO uniforme (como ref 15):
  // · Bruma azul/lavanda LARGA junto a la palabra (uSpan ∈ [0.64..1.0], ~36 % superior!)
  // · Bandas calientes concentradas hacia el extremo lejano (uSpan ∈ [0.0..0.68])
  // · Ancho y fase ligeramente distintos en cada columna según el grosor real del glifo (colThick)
  float colVar = mix(0.88, 1.18, clamp(colThick * 3.8, 0.0, 1.0));
  float uNonLin = pow(uSpan, 0.78) * colVar;
  float mistZone = smoothstep(0.56, 0.94, uSpan + air * 0.06);

  // Encendido estricto desde el extremo lejano (dFar = 0 → uSpan = 0) hacia la palabra (uSpan = 1):
  // 1) ignite ∈ [0..0.30]: primero aparece el fantasma/bruma azul suave
  // 2) ignite ∈ [0.22..1.0]: frente de encendido barre desde uSpan = 0 hacia uSpan = 1,
  //    entrando primero lavanda, luego rosa y finalmente rojo vivo desde el borde lejano!
  float ghostA = edgeFar * smoothstep(1.02, 0.18, uSpan + air * 0.06) * 0.38;
  float front = mix(-0.14, 1.08, smoothstep(0.10, 1.0, ignite));
  float litMask = 1.0 - smoothstep(front - 0.22, front + 0.12, uSpan + air * 0.05);

  // Las bandas rojas entran rodando desde el extremo lejano al encenderse
  float slideIn = (1.0 - ignite) * 0.55;
  float ph = fract(uNonLin * bandFreq - slideIn + air * (0.045 * granoAmt));

  // Orden desde el extremo lejano (ph ≈ 0): rojo → rosa → azul lavanda → rosa → rojo
  vec3 bandCol;
  float bandA;
  if (ph < 0.25) {
    float k = smoothstep(0.05, 0.25, ph);
    bandCol = mixOklch(cRed, cPink, k);
    bandA = mix(0.95, 0.88, k);
  } else if (ph < 0.56) {
    float k = smoothstep(0.25, 0.54, ph);
    bandCol = mixOklab(cPink, cLav, k);
    bandA = mix(0.88, 0.55, k);
  } else if (ph < 0.80) {
    float k = smoothstep(0.56, 0.78, ph);
    bandCol = mixOklab(cLav, cPink, k);
    bandA = mix(0.55, 0.88, k);
  } else {
    float k = smoothstep(0.80, 0.98, ph);
    bandCol = mixOklch(cPink, cRed, k);
    bandA = mix(0.88, 0.95, k);
  }

  // Junto a la palabra, las bandas calientes se funden en la bruma azul larga (como ref 15)
  bandCol = mixOklab(bandCol, cMist, mistZone * 0.92);
  bandA = mix(bandA, 0.42 * (1.0 - smoothstep(0.84, 1.02, uSpan + air * 0.05)), mistZone);

  // Progresión cromática del encendido: bruma → lavanda → rosa → bandas rojas entrando desde el extremo lejano
  vec3 stageCol = cMist;
  stageCol = mixOklab(stageCol, cLav, smoothstep(0.08, 0.36, ignite));
  stageCol = mixOklab(stageCol, mixOklab(cLav, cPink, smoothstep(0.15, 0.75, bandA)), smoothstep(0.22, 0.60, ignite));
  stageCol = mixOklab(stageCol, bandCol, smoothstep(0.42, 0.88, ignite));

  // Aerógrafo fino y sedoso (nunca granulado duro)
  stageCol = clamp(stageCol + air * (0.062 * granoAmt), 0.0, 1.0);

  float litA = edgeFar * bandA * litMask;
  float totalA = max(ghostA * smoothstep(0.0, 0.15, ignite + 0.15), litA) * colAlpha;
  vec3 finalRgb = mix(cMist, stageCol, smoothstep(0.05, 0.42, litA / max(totalA, 0.01)));
  float softAirA = clamp(totalA + air * (0.045 * granoAmt) * smoothstep(0.0, 0.35, totalA), 0.0, 1.0);
  return vec4(clamp(finalRgb, 0.0, 1.0), softAirA);
}

void main() {
  float recorrido = uMandos.x;
  float bandFreq = mix(1.05, 2.25, uMandos.y);
  float granoAmt = uMandos.z;

  vec4 cBot = texture(uCol, vec2(vUv.x, 0.25));
  vec4 cTop = texture(uCol, vec2(vUv.x, 0.75));
  float yBot = unpack16(cBot.rg);
  float yTop = unpack16(cTop.rg);
  float colAlpha = cBot.b;
  float colThick = max(0.0, yTop - yBot);

  float travel = (recorrido <= 0.001) ? 0.54 : mix(0.20, 0.56, recorrido);

  // 4 tiempos exactos en bucle t ∈ [0, 1]:
  // 0.00..0.22 : Reposo arriba (estela abajo llena → igual a ref 15 fija)
  // 0.22..0.38 : Baja (atraviesa y acorta la estela abajo; deja fantasma arriba)
  // 0.38..0.68 : Reposo abajo (el fantasma arriba se enciende DESDE el extremo lejano superior)
  // 0.68..0.84 : Sube (atraviesa y acorta la estela arriba; deja fantasma abajo)
  // 0.84..1.00 : Reposo arriba (el fantasma abajo se enciende DESDE el extremo lejano inferior hasta empatar t=0)
  float wordDy = 0.0;
  float downTrailOn = 0.0, downIgnite = 0.0;
  float upTrailOn = 0.0,   upIgnite = 0.0;

  if (uStatic > 0.5 || recorrido <= 0.001) {
    wordDy = 0.0;
    downTrailOn = 1.0;
    downIgnite = 1.0;
  } else {
    float t = uT;
    if (t < 0.22) {
      wordDy = 0.0;
      downTrailOn = 1.0; downIgnite = 1.0;
    } else if (t < 0.38) {
      float p = easeInOut((t - 0.22) / 0.16);
      wordDy = -travel * p;
      downTrailOn = 1.0; downIgnite = 1.0;
      upTrailOn = smoothstep(0.08, 0.35, p);
      upIgnite = smoothstep(0.42, 1.0, p) * 0.22;
    } else if (t < 0.68) {
      float p = (t - 0.38) / 0.30;
      wordDy = -travel;
      upTrailOn = 1.0;
      upIgnite = clamp(0.22 + 0.78 * easeInOut(min(p / 0.74, 1.0)), 0.0, 1.0);
    } else if (t < 0.84) {
      float p = easeInOut((t - 0.68) / 0.16);
      wordDy = -travel * (1.0 - p);
      upTrailOn = 1.0; upIgnite = 1.0;
      downTrailOn = smoothstep(0.08, 0.35, p);
      downIgnite = smoothstep(0.42, 1.0, p) * 0.22;
    } else {
      float p = (t - 0.84) / 0.16;
      wordDy = 0.0;
      downTrailOn = 1.0;
      downIgnite = clamp(0.22 + 0.78 * easeInOut(min(p / 0.84, 1.0)), 0.0, 1.0);
    }
  }

  vec4 trail = vec4(0.0);

  // Estela INFERIOR (extremo lejano en la posición inferior: yBot - travel)
  if (downTrailOn > 0.001 && colAlpha > 0.004) {
    float farY = yBot - travel;
    float nearY = yBot + wordDy;
    float span = max(0.0, nearY - farY);
    if (span > 0.004 && vUv.y >= farY - 0.025 && vUv.y <= nearY + 0.025) {
      float dFar = vUv.y - farY;
      // Silueta difuminada de la letra en su posición inferior lejana
      vec2 farUv = vec2(vUv.x, clamp(vUv.y + travel, 0.0, 1.0));
      float farSil = texture(uBlur, farUv).a;
      vec4 tDn = evalTrail(dFar, travel, colAlpha, colThick, farSil, downIgnite, bandFreq, granoAmt, gl_FragCoord.xy);
      tDn.a *= downTrailOn * (1.0 - smoothstep(nearY - 0.006, nearY + 0.015, vUv.y));
      trail = tDn;
    }
  }

  // Estela SUPERIOR (extremo lejano en la posición superior: yTop)
  if (upTrailOn > 0.001 && colAlpha > 0.004) {
    float farY = yTop;
    float nearY = yTop + wordDy;
    float span = max(0.0, farY - nearY);
    if (span > 0.004 && vUv.y <= farY + 0.025 && vUv.y >= nearY - 0.025) {
      float dFar = farY - vUv.y;
      float farSil = texture(uBlur, vUv).a;
      vec4 tUp = evalTrail(dFar, travel, colAlpha, colThick, farSil, upIgnite, bandFreq, granoAmt, gl_FragCoord.xy);
      tUp.a *= upTrailOn * (1.0 - smoothstep(nearY + 0.006, nearY - 0.015, vUv.y));
      if (tUp.a > trail.a) trail = tUp;
    }
  }

  // Palabra desplazada nítida encima (con leve grano orgánico)
  vec2 wordUv = vec2(vUv.x, vUv.y - wordDy);
  vec4 word = (wordUv.y >= 0.0 && wordUv.y <= 1.0) ? texture(uSrc, wordUv) : vec4(0.0);
  if (word.a > 0.002 && granoAmt > 0.001) {
    float gw = gnFilm(gl_FragCoord.xy, uRes.x, 1.35, uSeed + 131.0, 0.40, 0.05);
    word.rgb = clamp(word.rgb + gw * 0.024 * granoAmt, 0.0, 1.0);
  }

  float outA = word.a + trail.a * (1.0 - word.a);
  if (outA <= 0.002) {
    outColor = vec4(0.0);
    return;
  }
  vec3 premul = word.rgb * word.a + trail.rgb * trail.a * (1.0 - word.a);
  outColor = vec4(clamp(premul / outA, 0.0, 1.0), clamp(outA, 0.0, 1.0));
}`;

  // ── 6 · ENGORDAR (Ref 18 + mov-ref18-5fps: serif gruesa legible con contraformas protegidas + ligera apertura horizontal + halo a la mitad) ──
  const FRAG_ENGORDAR = GLSL_COMMON + GLSL_GRAIN + `
uniform sampler2D uSrc;
uniform sampler2D uSdf;
uniform vec2 uSdfSize;
uniform vec2 uRes;
uniform vec3 uPal[5];
uniform vec3 uMandos; // x=grosor, y=halo, z=ritmo
uniform float uSeed;
uniform float uT;
uniform float uStatic;

void main() {
  float grosor = uMandos.x;
  float haloAmt = uMandos.y;
  float ritmo = uMandos.z;

  float bloom;
  if (uStatic > 0.5 || ritmo <= 0.001) {
    bloom = grosor;
  } else {
    float cycles = (ritmo > 0.75) ? 2.0 : 1.0;
    float p = fract(uT * cycles);
    float grow = pow(clamp(p / 0.88, 0.0, 1.0), 0.90);
    float snap = 1.0 - smoothstep(0.95, 0.995, p);
    bloom = grosor * grow * snap;
  }

  // Abre ligeramente el espaciado horizontal conforme engorda (~3.4 % en el pico, como Superbloom en ref 18)
  vec2 uv = vec2(0.5 + (vUv.x - 0.5) / (1.0 + bloom * 0.036), vUv.y);
  if (uv.x < 0.0 || uv.x > 1.0) {
    outColor = vec4(0.0);
    return;
  }

  vec4 src = texture(uSrc, uv);
  float minDim = min(uRes.x, uRes.y);
  float pxNorm = 1.0 / minDim;

  // Distancia con signo compartida (negativa dentro, positiva fuera)
  float sd = sampleSdf(uSdf, uSdfSize, uv);
  float distOut = max(0.0, sd);

  // Protección topológica de contraformas (los ojos de e/o/a/p/b nunca se cierran ni se funden):
  // Muestreamos un anillo alrededor en el SDF; dentro de una contraforma pequeña, el máximo exterior local es pequeño.
  vec2 ringR = vec2(0.011 * (minDim / uRes.x), 0.011 * (minDim / uRes.y));
  float ringMax = distOut;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * (TAU / 8.0);
    vec2 suv = uv + vec2(cos(a), sin(a)) * ringR;
    ringMax = max(ringMax, max(0.0, sampleSdf(uSdf, uSdfSize, suv)));
  }

  // Radio base calibrado para serif gruesa legible (jamás mancha), recortado en contraformas para mantener ojo mínimo abierto
  float rawExpandR = bloom * 0.0112;
  float minCounterHole = 0.0032; // mínimo de contraforma abierta garantizado
  float isConfined = 1.0 - smoothstep(0.0045, 0.0135, ringMax);
  float maxAllowedHere = mix(rawExpandR, max(0.0, ringMax - minCounterHole), isConfined);
  float expandR = min(rawExpandR, maxAllowedHere);

  float aa = max(pxNorm * 1.25, 0.0005 + haloAmt * 0.0009 * (0.3 + 0.7 * bloom));

  float dilatedA;
  if (expandR <= pxNorm * 0.25) {
    dilatedA = src.a;
  } else {
    float sdfA = 1.0 - smoothstep(expandR - aa, expandR + aa, distOut);
    dilatedA = max(src.a, sdfA);
  }

  // Halo reducido a la mitad: halación cinematográfica apenas perceptible (no neón!)
  float haloR = (0.003 + haloAmt * 0.013) * (0.45 + 0.55 * clamp(bloom / max(grosor, 0.01), 0.0, 1.0));
  float dOut = max(0.0, distOut - expandR);
  float haloA = 0.0;
  if (haloAmt > 0.001 && dOut < haloR * 3.8) {
    float fall = exp(-dOut / max(haloR * 0.42, pxNorm));
    float cut = 1.0 - smoothstep(haloR * 2.6, haloR * 3.8, dOut);
    haloA = fall * cut * haloAmt * (0.14 + 0.18 * bloom);
  }

  float outA = clamp(max(dilatedA, haloA), 0.0, 1.0);
  if (outA <= 0.002) {
    outColor = vec4(0.0);
    return;
  }

  // Color base: dilata con la tinta propia de la capa (uPal[1], respeta tanto paletas oscuras como claras!)
  vec3 inkCol = uPal[1];
  vec3 baseRgb = (src.a > 0.25) ? src.rgb : inkCol;
  vec3 coreRgb = mix(inkCol, baseRgb, smoothstep(0.25, 0.85, src.a));
  float peak = smoothstep(0.50, 0.96, bloom);
  vec3 peakTint = mixOklab(inkCol, uPal[3], 0.16);
  vec3 bloomRgb = mix(coreRgb, peakTint, peak * (0.10 + 0.22 * (1.0 - dilatedA)));

  float g = gnFilm(gl_FragCoord.xy, uRes.x, 1.55, uSeed + 113.0, 0.42, 0.05);
  bloomRgb = clamp(bloomRgb + g * 0.016 * (0.35 + 0.65 * haloAmt), 0.0, 1.0);

  outColor = vec4(bloomRgb, outA);
}`;

  // ── 7 · FLUIR (Ref 16: cada hebra serpentea por su cuenta → se juntan en cuello angosto a media altura → se abren en bruma; blanco caliente baja profundo por el centro; el pie de las letras se derrite dentro de la hebra) ──
  const FRAG_FLUIR_TRACE = GLSL_COMMON + GLSL_GRAIN + `
uniform sampler2D uSrc;
uniform sampler2D uBlur1;
uniform sampler2D uBlur2;
uniform sampler2D uCol;
uniform vec2 uRes;
uniform vec3 uMandos; // x=largo, y=onda, z=brillo
uniform float uSeed;
uniform float uT;

// Campo de flujo en 3 actos (ref 16):
// 1) Cada hebra serpentea independiente (fase modulada fuertemente en x → las vecinas ondulan fuera de fase)
// 2) Se juntan todas hacia un cuello angosto a media altura (frac ≈ 0.46)
// 3) Pasado el cuello se abren en bruma ancha curvando hacia la esquina inferior
vec2 flowField(vec2 p, float distFall, float onda, float ang, vec2 sr) {
  float dir = (sr.x > 0.30) ? 1.0 : -1.0;
  float xNeck = 0.54 + 0.05 * dir;

  // Cuello angosto a media altura (tira hacia xNeck en frac ∈ [0.04..0.52]) y apertura en abanico después (frac > 0.52)
  float pinchEnv = sin(clamp(distFall / 0.56, 0.0, 1.0) * PI);
  float fanEnv   = smoothstep(0.48, 0.94, distFall);
  float pull = (xNeck - p.x) * (1.65 * pinchEnv - 0.82 * fanEnv);

  // Curva elegante hacia abajo-derecha al salir del cuello
  float sweep = dir * (0.20 + 0.85 * onda) * pow(smoothstep(0.28, 0.98, distFall), 1.30);

  // Serpenteo independiente por hebra: la fase cambia rápido con x para que cada asta culebree por su cuenta!
  float xPhase = sin(p.x * 22.0 + sr.x * TAU) * 2.8 + cos(p.x * 37.0 - sr.y * TAU) * 1.4;
  float a1 = p.y * 21.0 + xPhase + ang;
  float a2 = p.y * 34.0 - xPhase * 1.3 - ang + sr.y * TAU;
  float da1_dx = 22.0 * 2.8 * cos(p.x * 22.0 + sr.x * TAU) - 37.0 * 1.4 * sin(p.x * 37.0 - sr.y * TAU);

  float snakeGrow = smoothstep(0.01, 0.50, distFall) * (1.0 - 0.35 * fanEnv);
  float amp = onda * (0.08 + 0.34 * snakeGrow);
  float vx = pull + sweep + amp * (0.64 * sin(a1) + 0.36 * sin(a2));
  float dvx = -(1.65 * pinchEnv - 0.82 * fanEnv) + amp * (0.64 * cos(a1) - 0.36 * 1.3 * cos(a2)) * (da1_dx * 0.08);
  return vec2(vx, dvx);
}

void main() {
  float largo = uMandos.x;
  float onda = uMandos.y;
  float ang = TAU * uT;
  vec2 sr = gnSorteo(vec2(uSeed, 73.0), uSeed * 0.017 + 8.3);

  vec4 cBot = texture(uCol, vec2(vUv.x, 0.25));
  float yBot = unpack16(cBot.rg);
  float colA = cBot.b;
  // El pie de las letras se derrite suave dentro de la hebra (transición ondulada sobre los últimos ~4 % del pie!)
  float meltWave = 0.009 * sin(vUv.x * 38.0 + ang + sr.x * TAU) + 0.005 * cos(vUv.x * 74.0 - ang);
  float belowBase = (colA > 0.16 && yBot > 0.005)
    ? smoothstep(yBot + 0.018 + meltWave, yBot - 0.006 + meltWave, vUv.y)
    : 1.0;

  float maxReach = mix(0.28, 0.80, largo);
  const int STEPS = 72;
  float dy = maxReach / float(STEPS);
  float subJit = gnSorteo(gl_FragCoord.xy, uSeed * 0.013 + 2.7).x;

  vec2 p = vUv;
  float logComp = 0.0;

  float strandAcc = 0.0;
  float mistAcc = 0.0;
  float distNum = 0.0;
  float distDen = 0.0;
  float ridgePeak = 0.0;
  float hotCore = 0.0;

  vec2 f0 = flowField(p, 0.02, onda, ang, sr);
  p.x -= f0.x * dy * subJit;
  p.y += dy * subJit;

  vec2 px = 1.5 / uRes;

  if (belowBase > 0.01) {
    for (int i = 0; i < STEPS; i++) {
      float frac = (float(i) + subJit) / float(STEPS);
      vec2 fl = flowField(p, frac, onda, ang, sr);
      p.x -= fl.x * dy;
      p.y += dy;
      logComp += clamp(-fl.y * dy, -0.05, 0.09);
      if (p.y > 1.0 || p.x < 0.0 || p.x > 1.0) break;

      float aC = texture(uSrc, p).a;
      float aMed = texture(uBlur1, p).a;
      float aWide = texture(uBlur2, p).a;

      if (aC > 0.01 || aMed > 0.01) {
        // Filamentos individuales finos que serpentean con su propia fase
        float rib1 = 0.5 + 0.5 * sin(p.x * 112.0 + sr.x * TAU);
        float rib2 = 0.5 + 0.5 * sin(p.x * 192.0 - sr.y * TAU);
        float edgeStem = abs(texture(uBlur1, vec2(clamp(p.x + px.x * 2.4, 0.0, 1.0), p.y)).a -
                             texture(uBlur1, vec2(clamp(p.x - px.x * 2.4, 0.0, 1.0), p.y)).a);
        float filament = mix(0.20 + 0.80 * pow(0.60 * rib1 + 0.40 * rib2, 1.55) + edgeStem * 0.95, 1.0, smoothstep(0.32, 0.80, frac));

        float pinch = clamp(exp(logComp * 1.35), 0.42, 2.65);
        float decay = exp(-frac * mix(2.05, 1.02, largo)) * (1.0 - smoothstep(0.78, 1.0, frac));

        float aStrand = mix(aC, aMed, smoothstep(0.03, 0.42, frac));
        float cStrand = aStrand * filament * pinch * decay;
        strandAcc += cStrand * (1.62 / float(STEPS));
        ridgePeak = max(ridgePeak, cStrand * (0.82 + 0.34 * pinch));

        // Hebra blanca-rosa dominante que baja profundo por el centro-cuello (como bajo G y S en ref 16)
        float centralMask = exp(-pow((p.x - 0.58) / 0.14, 2.0));
        float centralRun = aStrand * centralMask * pow(0.55 * rib1 + 0.45 * rib2, 1.2) * pinch * exp(-frac * 1.15);
        hotCore = max(hotCore, centralRun);

        distNum += frac * cStrand;
        distDen += cStrand;
      }

      // Bruma ancha que se abre DESPUÉS del cuello (frac > 0.45)
      if (aWide > 0.005) {
        float mistEnv = smoothstep(0.32, 0.74, frac) * (1.0 - smoothstep(0.84, 1.0, frac));
        float cMist = aWide * mistEnv * 1.55;
        mistAcc += cMist * (1.75 / float(STEPS));
        distNum += frac * cMist * 0.80;
        distDen += cMist * 0.80;
      }
    }
  }

  float intensity = clamp((strandAcc * 0.78 + ridgePeak * 0.48 + mistAcc * 0.62) * belowBase, 0.0, 1.0);
  float avgDist = (distDen > 0.0001) ? clamp(distNum / distDen, 0.0, 1.0) : 1.0;
  float srcA = texture(uSrc, vUv).a;
  float glowSrc = clamp(max(srcA, max(intensity * (1.0 - 0.30 * avgDist), hotCore * 0.95)), 0.0, 1.0);

  // R = intensidad, G = distancia media, B = emisor de resplandor, A = hebra blanca caliente central
  outColor = vec4(intensity, avgDist, glowSrc, clamp(hotCore * belowBase, 0.0, 1.0));
}`;

  const FRAG_FLUIR_FINAL = GLSL_COMMON + `
uniform sampler2D uSrc;
uniform sampler2D uTrace;
uniform sampler2D uBloom;
uniform sampler2D uCol;
uniform vec2 uRes;
uniform vec3 uPal[5];
uniform vec3 uMandos; // x=largo, y=onda, z=brillo
uniform float uSeed;
uniform float uT;

void main() {
  vec4 src = texture(uSrc, vUv);
  vec4 tr = texture(uTrace, vUv);
  vec3 bl = texture(uBloom, vUv).rgb;
  float brillo = uMandos.z;

  float intensity = tr.r;
  float dist = tr.g;
  float bloom = bl.b * brillo;
  float hotCore = tr.a;

  // Color por distancia (blanco caliente → rosa → violeta → transparencia), luz pura sin grano grueso
  vec3 cHot    = uPal[4];
  vec3 cPink   = uPal[2];
  vec3 cViolet = shiftHueOklch(mixOklch(uPal[2], uPal[3], 0.58), 0.0, -0.24, 1.05);

  // La hebra central caliente mantiene blanco-rosa casi hasta abajo (como ref 16)
  float dCol = clamp(dist - smoothstep(0.45, 0.95, intensity) * 0.28 - smoothstep(0.28, 0.88, hotCore) * 0.52, 0.0, 1.0);

  vec3 lightCol = cHot;
  lightCol = mixOklch(lightCol, cPink,   smoothstep(0.04, 0.28, dCol));
  lightCol = mixOklch(lightCol, cViolet, smoothstep(0.42, 0.88, dCol));

  vec3 glowCol = mixOklch(cViolet, cPink, smoothstep(0.06, 0.55, bloom));

  float streamA = smoothstep(0.015, 0.40, intensity) * (1.0 - smoothstep(0.86, 1.0, dist) * 0.50);
  float glowA = smoothstep(0.015, 0.62, bloom) * 0.68 * brillo;
  float underA = clamp(max(streamA, glowA), 0.0, 1.0);

  // Derretido orgánico del pie de cada letra dentro de la hebra (sin corte horizontal recto!)
  vec4 cBot = texture(uCol, vec2(vUv.x, 0.25));
  float yBot = unpack16(cBot.rg);
  float colA = cBot.b;
  float meltUndul = 0.008 * sin(vUv.x * 38.0 + TAU * uT) + 0.004 * cos(vUv.x * 74.0 - TAU * uT);
  float footMelt = (colA > 0.16 && yBot > 0.005)
    ? smoothstep(yBot - 0.004 + meltUndul, yBot + 0.018 + meltUndul, vUv.y)
    : 1.0;

  // En el pie de la letra, el trazo blanco se funde suave con el arranque luminoso de la hebra
  float meltedSrcA = src.a * mix(0.45 + 0.55 * smoothstep(0.05, 0.45, intensity), 1.0, footMelt);
  float outA = clamp(max(meltedSrcA, underA), 0.0, 1.0);
  if (outA <= 0.002) {
    outColor = vec4(0.0);
    return;
  }

  vec3 underRgb = mix(glowCol, lightCol, smoothstep(0.02, 0.36, streamA));
  underRgb = clamp(underRgb + glowCol * bloom * 0.34 + cHot * (pow(intensity, 2.4) * 0.32 + pow(hotCore, 1.6) * 0.45), 0.0, 1.0);

  vec3 letterRgb = mix(src.rgb, cHot, 0.24 * brillo + (1.0 - footMelt) * 0.35);
  // Mezcla fluida en el pie derretido (cero escalón recto!)
  float topW = src.a * mix(0.55, 1.0, footMelt);
  vec3 premul = letterRgb * topW + underRgb * underA * (1.0 - topW);
  float denom = max(topW + underA * (1.0 - topW), 0.002);
  outColor = vec4(clamp(premul / denom, 0.0, 1.0), outA);
}`;

  // ── 8 · TRITONO (Ref 17: mapa de degradado de tres tintas en OKLab + grano grueso vivo en bucle, soporta paletas claras y oscuras) ──
  const FRAG_TRITONO = GLSL_COMMON + GLSL_GRAIN + `
uniform sampler2D uSrc;
uniform vec2 uRes;
uniform vec3 uPal[5];
uniform vec3 uMandos; // x=contraste, y=balance, z=grano
uniform float uSeed;
uniform float uT;
uniform float uStatic;

void main() {
  vec4 src = texture(uSrc, vUv);
  if (src.a <= 0.002) {
    outColor = vec4(0.0);
    return;
  }

  float contraste = uMandos.x;
  float balance = uMandos.y;
  float granoAmt = uMandos.z;

  // Selección inteligente de sombras / medios / luces para que funcione con CUALQUIER paleta (clara u oscura)
  vec3 inkDark = uPal[0];
  vec3 inkHi   = uPal[4];
  if (lumaSrgb(uPal[1]) < lumaSrgb(inkDark)) inkDark = uPal[1];
  if (lumaSrgb(uPal[0]) > lumaSrgb(inkHi) && lumaSrgb(uPal[0]) > 0.72) inkHi = uPal[0];
  vec3 inkMid  = uPal[2];
  vec3 inkMid2 = uPal[3];

  float y = pow(clamp(luma(src.rgb), 0.0, 1.0), 0.45);
  float cPow = mix(0.78, 1.65, contraste);
  float yS = (y < 0.5)
    ? 0.5 * pow(2.0 * y, cPow)
    : 1.0 - 0.5 * pow(2.0 * (1.0 - y), cPow);

  // Grano grueso vivo en bucle exacto (12 pasos periódicos cuando anima, fijo si quieta)
  float gStep = (uStatic > 0.5) ? 0.0 : mod(floor(uT * 12.0 + 1e-4), 12.0);
  float gCoarse = gnFilm(gl_FragCoord.xy, uRes.x, 3.0, uSeed + 17.0 + gStep * 7.3, 0.56, 0.14);
  float gFine   = gnFilm(gl_FragCoord.xy, uRes.x, 1.4, uSeed + 67.0 + gStep * 5.1, 0.50, 0.08);
  float grainPre = (0.68 * gCoarse + 0.32 * gFine) * (0.092 * granoAmt);

  float t = clamp(yS + grainPre, 0.0, 1.0);
  float midPt = mix(0.28, 0.72, balance);

  vec3 col;
  if (t < midPt) {
    float k = t / max(midPt, 0.001);
    col = mixOklab(inkDark, inkMid, smoothstep(0.0, 1.0, k));
  } else {
    float k = (t - midPt) / max(1.0 - midPt, 0.001);
    vec3 upper = mixOklab(inkMid, inkMid2, smoothstep(0.05, 0.58, k));
    col = mixOklab(upper, inkHi, smoothstep(0.45, 0.98, k));
  }

  if (granoAmt > 0.001) {
    vec3 gc = gnFilmColor(gl_FragCoord.xy, uRes.x, 2.7, uSeed + 127.0 + gStep * 3.7, 0.48);
    float postAmp = 0.050 * granoAmt;
    col = clamp(col + (0.65 * gCoarse + 0.35 * gFine) * postAmp + gc * (postAmp * 0.22), 0.0, 1.0);
  }

  outColor = vec4(clamp(col, 0.0, 1.0), src.a);
}`;

  // ── 9 · CASETE (Video gif-c: ráfagas por FRANJAS de media pantalla con bordes rotos durante 2-3 cuadros; el rótulo conserva su tinta y solo tiembla/se corre) ──
  const FRAG_CASETE = GLSL_COMMON + GLSL_GRAIN + `
uniform sampler2D uSrc;
uniform vec2 uRes;
uniform vec3 uPal[5];
uniform vec3 uMandos; // x=corrimiento, y=rafagas, z=desgaste
uniform float uSeed;
uniform float uT;
uniform float uStatic;
uniform vec4 uCaja;   // caja de una capa sola (uv); vacía = la pieza entera, como siempre

vec3 rgb2yiq(vec3 c) {
  return vec3(
    0.299 * c.r + 0.587 * c.g + 0.114 * c.b,
    0.596 * c.r - 0.274 * c.g - 0.322 * c.b,
    0.211 * c.r - 0.523 * c.g + 0.312 * c.b
  );
}
vec3 yiq2rgb(vec3 y) {
  return vec3(
    y.x + 0.956 * y.y + 0.621 * y.z,
    y.x - 0.272 * y.y - 0.647 * y.z,
    y.x - 1.106 * y.y + 1.703 * y.z
  );
}

// Dos ráfagas cortas (2–3 cuadros cada una sobre 24 cuadros), estrictamente 0 en t=0 y t=1
float burstEnvelope(float t) {
  float b1 = exp(-pow((t - 0.16) / 0.036, 2.0));
  float b2 = exp(-pow((t - 0.75) / 0.038, 2.0));
  float ends = smoothstep(0.0, 0.04, t) * smoothstep(1.0, 0.96, t);
  return clamp(max(b1, b2) * ends, 0.0, 1.0);
}

void main() {
  float corr = uMandos.x;
  float rafagas = uMandos.y;
  float desgaste = uMandos.z;

  float burst = (uStatic > 0.5 || uT <= 0.0001 || uT >= 0.9999) ? 0.0 : burstEnvelope(uT) * rafagas;
  float frameStep = mod(floor(uT * 24.0 + 1e-4), 24.0);
  // Con caja (una palabra sola), las franjas, las ráfagas y el filo se reparten dentro de su caja: q es la posición
  // en ella. Sin caja q = vUv y todo sale como siempre.
  bool capa = uCaja.z > uCaja.x + 1e-5 && uCaja.w > uCaja.y + 1e-5;
  vec2 q = capa ? (vUv - uCaja.xy) / (uCaja.zw - uCaja.xy) : vUv;
  float rowIdx = floor(q.y * 240.0);

  // Pequeño temblor en el filo inferior (head-switching)
  float headBand = smoothstep(0.05, 0.0, q.y);
  float headRand = gnSorteo(vec2(rowIdx, frameStep * 7.0 + uSeed), uSeed * 0.013 + 9.1).x - 0.5;
  float headShift = headBand * headRand * (0.010 * desgaste + 0.020 * burst);

  // FRANJA DE RÁFAGA (ocupa ~media pantalla con bordes rotos en tiras horizontales, NO toda la pieza)
  float tearX = 0.0;
  float streakNoise = 0.0;
  float streakOut = 0.0;
  if (burst > 0.02) {
    // La franja principal vive en la mitad superior (y ∈ [0.46..0.98]) con borde roto por tiras HORIZONTALES (no bloques verticales)
    vec2 fRng = gnSorteo(vec2(frameStep, uSeed), uSeed * 0.017 + 1.1);
    float bandLow = 0.46 + 0.08 * fRng.x;
    float stripIdx = floor(q.y * 85.0);
    vec2 stripRng = gnSorteo(vec2(stripIdx, frameStep * 17.0 + uSeed), uSeed * 0.023 + 2.3);
    // Cerca del borde inferior de la franja, las tiras horizontales se acortan y se rompen irregularmente
    float bandT = clamp((q.y - (bandLow - 0.14)) / 0.24, 0.0, 1.0);
    float tearKeep = smoothstep(1.0 - bandT, 1.0, stripRng.x * 0.85 + 0.15 * sin(q.x * 7.0 + stripRng.y * TAU));
    float inMainBand = smoothstep(bandLow - 0.14, bandLow + 0.10, q.y) * max(smoothstep(0.65, 1.0, bandT), tearKeep);
    // Franja angosta rota muy abajo (como las motas de arrastre al pie de gif-c)
    float inFootBand = smoothstep(0.18, 0.03, q.y) * smoothstep(0.45, 0.92, stripRng.y) * 0.48;
    float zoneMask = clamp(max(inMainBand, inFootBand), 0.0, 1.0);

    vec2 rowRng = gnSorteo(vec2(floor(q.y * 120.0), frameStep * 13.0 + uSeed), uSeed * 0.031 + 1.7);
    float rowOn = smoothstep(1.0 - burst * 0.88, 1.0, rowRng.x);

    float cellX1 = floor(q.x * 12.0 + rowRng.y * 4.0);
    float cellX2 = floor(q.x * 34.0 + rowRng.x * 9.0);
    float h1 = gnSorteo(vec2(cellX1, floor(q.y * 110.0) + frameStep * 31.0), uSeed * 0.023 + 3.3).x;
    float h2 = gnSorteo(vec2(cellX2, floor(q.y * 200.0) + frameStep * 53.0), uSeed * 0.029 + 7.1).x;

    float longBar = smoothstep(0.46 - burst * 0.30, 0.86 - burst * 0.18, h1) * rowOn;
    float shortBar = smoothstep(0.56 - burst * 0.28, 0.92 - burst * 0.14, h2) * burst;
    streakNoise = clamp((longBar * 0.92 + shortBar * 0.58) * zoneMask, 0.0, 1.0);

    // Temblor horizontal sutil (en el rótulo solo tiembla un poco, sin destrozarlo)
    tearX = (rowRng.y - 0.5) * (0.012 + 0.022 * zoneMask) * burst * rowOn * (capa ? uCaja.z - uCaja.x : 1.0);
    // (una palabra sola: las franjas de la ráfaga también se ven fuera de la letra, dentro de su caja)
    if (capa) {
      vec2 dentro = smoothstep(vec2(-0.06), vec2(0.02), q) * smoothstep(vec2(1.06), vec2(0.98), q);
      streakOut = clamp(streakNoise * dentro.x * dentro.y, 0.0, 1.0);
    }
  }

  vec2 uvLuma = vec2(clamp(vUv.x + headShift + tearX, 0.0, 1.0), vUv.y);
  vec4 srcL = texture(uSrc, uvLuma);

  // Corrimiento de crominancia VHS (siempre activo, incluso quieto)
  float minDim = min(uRes.x, uRes.y);
  float cShift = (0.0025 + corr * 0.012) * (minDim / uRes.x);
  float cBlur  = (0.0018 + corr * 0.006) * (minDim / uRes.x);

  vec4 c0 = texture(uSrc, vec2(clamp(uvLuma.x - cShift, 0.0, 1.0), uvLuma.y));
  vec4 c1 = texture(uSrc, vec2(clamp(uvLuma.x - cShift - cBlur, 0.0, 1.0), uvLuma.y));
  vec4 c2 = texture(uSrc, vec2(clamp(uvLuma.x - cShift + cBlur, 0.0, 1.0), uvLuma.y));
  vec4 c3 = texture(uSrc, vec2(clamp(uvLuma.x + cShift * 0.55, 0.0, 1.0), uvLuma.y));

  float outA = max(srcL.a, max(c0.a * 0.85, c3.a * 0.55));
  if (outA <= 0.002 && streakOut <= 0.005) {
    outColor = vec4(0.0);
    return;
  }

  vec3 yiqL = rgb2yiq(srcL.rgb);
  vec3 yiqC = rgb2yiq(c0.rgb) * 0.44 + rgb2yiq(c1.rgb) * 0.24 + rgb2yiq(c2.rgb) * 0.20 + rgb2yiq(c3.rgb) * 0.12;

  float lLeft  = lumaSrgb(texture(uSrc, vec2(clamp(uvLuma.x - cBlur * 0.85, 0.0, 1.0), uvLuma.y)).rgb);
  float lRight = lumaSrgb(texture(uSrc, vec2(clamp(uvLuma.x + cBlur * 0.85, 0.0, 1.0), uvLuma.y)).rgb);
  float ring = (yiqL.x - 0.5 * (lLeft + lRight)) * (0.28 + 0.58 * corr);

  vec3 yiqOut = vec3(
    clamp(yiqL.x + ring * 0.45, 0.0, 1.0),
    yiqC.y * (1.0 + 0.16 * corr),
    yiqC.z * (1.0 + 0.16 * corr)
  );
  vec3 rgb = clamp(yiq2rgb(yiqOut), 0.0, 1.0);

  // Corrimiento de color en bordes de alto contraste (tinte de apoyo/acento de la paleta)
  float edgeDiff = lLeft - lRight;
  rgb = clamp(rgb + uPal[2] * max(edgeDiff, 0.0) * 0.32 * corr + uPal[3] * max(-edgeDiff, 0.0) * 0.42 * corr, 0.0, 1.0);

  if (desgaste > 0.001) {
    float scan = 0.5 + 0.5 * sin(vUv.y * 240.0 * TAU);
    rgb *= 1.0 - desgaste * (capa ? 0.30 : 0.08) * (1.0 - scan);   // (en una palabra las líneas se ven, como en la cinta)
    float gn = gnFilm(gl_FragCoord.xy, uRes.x, 1.5, uSeed + frameStep * 3.0 + 19.0, 0.48, 0.0);
    rgb = clamp(rgb + gn * (0.020 * desgaste), 0.0, 1.0);
  }

  // El rótulo (zonas con tinta distinta al fondo uPal[0] o con contraste alto) CONSERVA su tinta durante la ráfaga!
  float distFromBg = length(rgbToOklab(srcL.rgb) - rgbToOklab(uPal[0]));
  float protectLabel = smoothstep(0.14, 0.34, distFromBg);

  if (streakNoise > 0.005) {
    vec2 sRng = gnSorteo(vec2(floor(vUv.x * 24.0), floor(vUv.y * 110.0) + frameStep * 19.0), uSeed * 0.011 + 5.0);
    // Error de fase VHS derivado de la paleta (tinta de acento/fase desplazada, cero colores fijos)
    vec3 phaseShift = mixOklch(shiftHueOklch(rgb, -0.55, -0.08, 1.12), uPal[2], 0.58);
    vec3 tapeTear = mix(phaseShift, mixOklab(uPal[2], uPal[4], 0.32), smoothstep(0.86, 0.99, sRng.x));
    float applyNoise = streakNoise * (1.0 - protectLabel * 0.84);
    if (capa && srcL.a < 0.5) {
      // (fuera de la letra no hay imagen que correr: la franja nace de la tinta de la palabra)
      vec3 fase = mixOklch(shiftHueOklch(uPal[1], -0.55, -0.08, 1.12), uPal[2], 0.58);
      tapeTear = mix(fase, mixOklab(uPal[2], uPal[4], 0.32), smoothstep(0.86, 0.99, sRng.x));
      rgb = mix(rgb, tapeTear, clamp(1.0 - srcL.a * 2.0, 0.0, 1.0));
      outA = max(outA, streakOut * 0.82);
    }
    rgb = mix(rgb, tapeTear, clamp(applyNoise * 0.90, 0.0, 0.92));
  }

  outColor = vec4(clamp(rgb, 0.0, 1.0), outA);
}`;

  // ── 10 · ACABADO (Refs 13, 14, 16: grano vivo + polvo/rayones + papel arrugado más legible, 100 % sintético, cero colores fijos) ──
  const FRAG_ACABADO = GLSL_COMMON + GLSL_GRAIN + `
uniform sampler2D uSrc;
uniform vec2 uRes;
uniform vec3 uPal[5];
uniform vec3 uMandos; // x=grano, y=polvo, z=papel
uniform float uSeed;
uniform float uT;
uniform float uStatic;

float segDist(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  return length(pa - ba * h);
}
float fiberDist(vec2 p, vec2 a, vec2 b, vec2 c) {
  vec2 mid = 0.25 * a + 0.5 * b + 0.25 * c;
  return min(segDist(p, a, mid), segDist(p, mid, c));
}

// Pliegues de papel arrugado claramente legibles sobre hoja plana (sin cráteres Voronoi)
vec2 paperCreases(vec2 p, float salt) {
  vec2 warp = vec2(
    gnNube(p * 1.65, salt + 1.3, 0.15, 0.0),
    gnNube(p * 1.65 + vec2(3.8, -2.7), salt + 5.7, 0.15, 0.0)
  ) * 0.10;
  vec2 wp = p + warp;

  float ridgeSum = 0.0;
  float shadeSum = 0.0;

  // 9 dobleces largos y medios con cresta fina + salto de plano + micro-sombra de pliegue
  for (int i = 0; i < 9; i++) {
    vec2 r1 = gnSorteo(vec2(float(i) * 3.7 + 1.0, salt), salt * 0.017 + float(i) * 2.1);
    vec2 r2 = gnSorteo(vec2(float(i) * 7.3 + 5.0, salt + 9.0), salt * 0.023 + float(i) * 4.7);
    float ang = r1.x * PI;
    vec2 nrm = vec2(cos(ang), sin(ang));
    vec2 tanDir = vec2(-nrm.y, nrm.x);
    vec2 anchor = vec2(r1.y * 1.15, r2.x * 1.35);

    float d = dot(wp - anchor, nrm);
    float along = dot(wp - anchor, tanDir);
    float segMask = smoothstep(0.98, 0.12, abs(along) / (0.48 + 0.65 * r2.y));
    float wCrease = (i < 4) ? 0.0105 : 0.0058;
    float strength = (i < 4) ? 1.05 : 0.62;

    float ridge = exp(-abs(d) / wCrease) * segMask * strength;
    float planeStep = tanh(d / 0.042) * segMask * strength * 0.36;
    float microShadow = exp(-pow((d - wCrease * 1.7) / (wCrease * 1.8), 2.0)) * segMask * strength * 0.45;

    ridgeSum = max(ridgeSum, ridge);
    shadeSum += planeStep - microShadow;
  }

  float gentleWave = gnNube(p * 1.25, salt + 41.0, 0.1, 0.0) * 0.22;
  return vec2(ridgeSum, clamp(shadeSum * 0.38 + gentleWave, -0.6, 0.6));
}

float dustLayer(vec2 p, float cells, float density, float salt, float pxSize) {
  vec2 g = p * cells;
  vec2 cell = floor(g);
  vec2 f = fract(g);
  vec2 r1 = gnSorteo(cell, salt);
  if (r1.x > density) return 0.0;
  vec2 r2 = gnSorteo(cell + 17.3, salt + 3.7);
  vec2 center = 0.18 + 0.64 * r2;
  vec2 d = f - center;
  float ang = r1.y * TAU;
  mat2 rot = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
  vec2 dr = rot * d * vec2(1.0, 1.2 + 0.9 * r2.x);
  float rad = (0.018 + 0.052 * r1.y) * max(1.0, pxSize * cells * 0.9);
  float bright = 0.35 + 0.65 * fract(r1.x * 91.7);
  return (1.0 - smoothstep(rad * 0.35, rad, length(dr))) * bright;
}

float lintAndScratches(vec2 p, float cells, float density, float salt, float pxSize) {
  vec2 g = p * cells;
  vec2 cell = floor(g);
  vec2 f = fract(g);
  vec2 r1 = gnSorteo(cell, salt);
  if (r1.x > density) return 0.0;
  vec2 r2 = gnSorteo(cell + 29.1, salt + 7.3);
  vec2 r3 = gnSorteo(cell + 53.7, salt + 13.1);

  vec2 a = 0.15 + 0.70 * r2;
  float ang = r1.y * TAU;
  float len = 0.18 + 0.45 * r3.x;
  vec2 dir = vec2(cos(ang), sin(ang));
  vec2 nrm = vec2(-dir.y, dir.x);
  vec2 c = a + dir * len;
  vec2 b = 0.5 * (a + c) + nrm * ((r3.y - 0.5) * len * 0.65);

  float d = fiberDist(f, a, b, c);
  float w = max(pxSize * cells * 1.15, 0.008);
  return (1.0 - smoothstep(w * 0.35, w, d)) * (0.40 + 0.55 * r3.x);
}

void main() {
  vec4 src = texture(uSrc, vUv);
  if (src.a <= 0.002) {
    outColor = vec4(0.0);
    return;
  }

  float granoAmt = uMandos.x;
  float polvoAmt = uMandos.y;
  float papelAmt = uMandos.z;

  float minDim = min(uRes.x, uRes.y);
  vec2 p = vUv * (uRes / minDim);
  float pxNorm = 1.0 / minDim;

  vec3 rgb = src.rgb;
  // Tinte claro y oscuro para polvo/pliegues derivado 100 % de la paleta (cero colores fijos)
  vec3 hiTint = (lumaSrgb(uPal[4]) >= lumaSrgb(uPal[1])) ? uPal[4] : uPal[1];
  if (lumaSrgb(uPal[0]) > lumaSrgb(hiTint)) hiTint = uPal[0];
  vec3 loTint = (lumaSrgb(uPal[0]) <= lumaSrgb(uPal[1])) ? uPal[0] : uPal[1];
  float baseL = lumaSrgb(rgb);

  // 1 · PAPEL ARRUGADO (subido para leerse con nitidez sobre oscuro y sobre claro)
  if (papelAmt > 0.001) {
    vec2 pc = paperCreases(p, uSeed + 3.1);
    float ridge = pc.x;
    float plane = pc.y;
    float tooth = gnFilm(gl_FragCoord.xy, uRes.x, 1.5, uSeed + 97.0, 0.35, 0.0) * 0.018;
    // En fondos oscuros las arrugas atrapan luz rasante clara; en fondos claros marcan sombra/relieve suaves
    vec3 creaseHi = mix(hiTint, loTint, smoothstep(0.65, 0.92, baseL));
    float sheenAmt = mix(0.24, 0.16, smoothstep(0.18, 0.78, baseL));
    rgb = rgb + vec3(plane * 0.095 * papelAmt) + (creaseHi - rgb) * (ridge * sheenAmt * papelAmt) + vec3(tooth * papelAmt);
    rgb = clamp(rgb, 0.0, 1.0);
  }

  // 2 · GRANO DE PELÍCULA (familia film.js · vivo en bucle de 12 pasos cuando anima)
  if (granoAmt > 0.001) {
    float gStep = (uStatic > 0.5) ? 0.0 : mod(floor(uT * 12.0 + 1e-4), 12.0);
    float g = gnFilm(gl_FragCoord.xy, uRes.x, 2.0, uSeed + 41.0 + gStep * 9.7, 0.52, 0.14);
    vec3 gc = gnFilmColor(gl_FragCoord.xy, uRes.x, 2.15, uSeed + 109.0 + gStep * 5.3, 0.45);
    float amp = 0.066 * granoAmt;
    rgb = clamp(rgb + vec3(g * amp) + gc * (amp * 0.18), 0.0, 1.0);
  }

  // 3 · POLVO Y RAYONES (motas a 3 escalas + pelusas curvas + rayones finos verticales)
  if (polvoAmt > 0.001) {
    float dFine = dustLayer(p, 42.0, 0.055 * polvoAmt, uSeed + 13.7, pxNorm);
    float dMed  = dustLayer(p + vec2(0.37, 0.19), 18.0, 0.085 * polvoAmt, uSeed + 29.3, pxNorm);
    float dBig  = dustLayer(p + vec2(0.71, 0.63), 8.5, 0.065 * polvoAmt, uSeed + 51.9, pxNorm);
    float lint  = lintAndScratches(p + vec2(0.11, 0.44), 7.0, 0.14 * polvoAmt, uSeed + 77.1, pxNorm);
    float lint2 = lintAndScratches(p + vec2(0.62, 0.23), 13.0, 0.08 * polvoAmt, uSeed + 103.5, pxNorm);

    float scratch = 0.0;
    for (int i = 0; i < 2; i++) {
      vec2 sr = gnSorteo(vec2(float(i) + 1.0, uSeed), uSeed * 0.017 + float(i) * 4.3);
      float xPos = 0.18 + 0.68 * sr.x;
      float wobble = gnNube(vec2(vUv.y * 3.5, float(i) * 9.0), uSeed + 141.0, 0.1, 0.0) * 0.0012;
      float dx = abs(vUv.x - (xPos + wobble));
      float wLine = max(pxNorm * 1.15, 0.0009);
      float lineMask = 1.0 - smoothstep(wLine * 0.3, wLine * 1.4, dx);
      float modY = smoothstep(-0.15, 0.55, gnNube(vec2(vUv.y * 5.2, sr.y * 17.0), uSeed + 163.0, 0.2, 0.0));
      scratch = max(scratch, lineMask * (0.28 + 0.52 * modY) * (i == 0 ? 1.0 : 0.55));
    }

    float sm = smoothstep(0.62, 0.92, gnNube(p * 6.5, uSeed + 181.0, 0.4, 0.2)) *
               smoothstep(0.55, 0.88, gnNube(p * 14.0 + 3.1, uSeed + 199.0, 0.3, 0.1));

    float speckTotal = clamp(
      max(max(dFine * 0.72, dMed * 0.85), max(dBig * 0.92, max(lint * 0.75, lint2 * 0.65))) +
      scratch * 0.34 * polvoAmt + sm * 0.16 * polvoAmt,
      0.0, 1.0
    );

    vec3 scrRgb = 1.0 - (1.0 - rgb) * (1.0 - hiTint * speckTotal * 0.82);
    vec3 lightBgRgb = mix(rgb, loTint, speckTotal * 0.32);
    rgb = mix(scrRgb, lightBgRgb, smoothstep(0.70, 0.94, baseL));
  }

  outColor = vec4(clamp(rgb, 0.0, 1.0), src.a);
}`;

  // ── 11 · PÍXEL (video del dueño: escena de píxel gordo con tramado ordenado de pocos tonos y destellos que
  // centellean). La capa se vuelve bloques: cada bloque está o no está (borde limpio, sin suavizado), su tono sale de
  // la tinta de la capa y de los tonos de la paleta más claro y más oscuro que ella, repartidos con una matriz
  // ordenada de 4 × 4 a lo alto de la caja (puntos que se espesan hacia arriba y hacia abajo, banda lisa al centro), y
  // con una sombra de un bloque abajo a la derecha. En movimiento unos pocos bloques destellan un instante (dos veces
  // por bucle cada uno, a su hora). Sin colores fijos. ──
  const FRAG_PIXEL = GLSL_COMMON + GLSL_GRAIN + `
uniform sampler2D uSrc;
uniform vec2 uRes;
uniform vec3 uPal[5];
uniform vec3 uMandos; // x=bloque, y=tramado, z=centelleo
uniform float uSeed;
uniform float uT;
uniform float uStatic;
uniform vec4 uCaja;   // caja de la capa en uv (vacía: el lienzo entero)
uniform float uAlto;  // alto de la letra en px (0: se deduce del lienzo)

float orden4(vec2 c) {
  vec2 a = mod(floor(c), 4.0);
  int i = int(a.x) + 4 * int(a.y);
  float m[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
  return (m[i] + 0.5) / 16.0;
}
// Cobertura y color medio de un bloque (4 × 4 tomas): la letra está en el bloque si cubre la mitad.
vec4 bloqueEn(vec2 cel, float B) {
  vec4 acc = vec4(0.0);
  for (int j = 0; j < 4; j++) {
    for (int i = 0; i < 4; i++) {
      vec2 p = (cel + (vec2(float(i), float(j)) + 0.5) / 4.0) * B;
      vec4 s = texture(uSrc, p / uRes);
      acc += vec4(s.rgb * s.a, s.a);
    }
  }
  acc /= 16.0;
  return vec4(acc.a > 0.001 ? acc.rgb / acc.a : vec3(0.0), acc.a);
}

void main() {
  float bloque = uMandos.x;
  float tramado = uMandos.y;
  float centelleo = uMandos.z;
  float alto = uAlto > 0.5 ? uAlto : min(uRes.x, uRes.y) * 0.12;
  float B = max(2.0, floor(alto * mix(1.0 / 22.0, 1.0 / 8.0, bloque) + 0.5));

  bool capa = uCaja.z > uCaja.x + 1e-5 && uCaja.w > uCaja.y + 1e-5;
  vec4 caja = capa ? uCaja : vec4(0.0, 0.0, 1.0, 1.0);
  // (la rejilla nace en la esquina de la caja: la palabra cae siempre igual en sus bloques)
  vec2 origen = floor(caja.xy * uRes);
  vec2 cel = floor((gl_FragCoord.xy - origen) / B);
  vec2 base = origen / B;
  vec4 aqui = bloqueEn(cel + base, B);
  bool dentro = aqui.a >= 0.5;
  // La sombra: el bloque de arriba a la izquierda tiene letra y este no.
  bool sombra = false;
  if (!dentro) {
    vec4 vecino = bloqueEn(cel + base + vec2(-1.0, 1.0), B);
    sombra = vecino.a >= 0.5;
    if (!sombra) { outColor = vec4(0.0); return; }
  }

  // Los tonos, como en una rampa de píxel: la tinta de la capa y, de la paleta (sin el fondo, uPal[0]), el tono vecino
  // más claro y el vecino más oscuro: el que se distingue en luz y queda más cerca en color (mismo matiz); si ninguno
  // queda cerca, se deriva de la tinta. La sombra va en el más oscuro de la paleta.
  vec3 tinta = dentro ? aqui.rgb : uPal[1];
  vec3 lt = rgbToOklab(tinta);
  vec3 claro = shiftHueOklch(tinta, 0.0, 0.16, 0.85), oscuro = shiftHueOklch(tinta, 0.0, -0.2, 1.05), negro = oscuro;
  float pc = 0.34, po = 0.34, Ln = rgbToOklab(oscuro).x;
  for (int k = 1; k < 5; k++) {
    vec3 l = rgbToOklab(uPal[k]);
    float dL = l.x - lt.x, dab = length(l.yz - lt.yz) * 2.2;
    if (dL > 0.1 && abs(dL - 0.22) + dab < pc) { pc = abs(dL - 0.22) + dab; claro = uPal[k]; }
    if (dL < -0.1 && abs(-dL - 0.22) + dab < po) { po = abs(-dL - 0.22) + dab; oscuro = uPal[k]; }
    if (l.x < Ln) { Ln = l.x; negro = uPal[k]; }
  }
  bool hayClaro = lt.x < 0.9;
  if (Ln > lt.x - 0.12) negro = shiftHueOklch(tinta, 0.0, -0.42, 1.0);
  if (sombra) { outColor = vec4(negro, 1.0); return; }

  // El degradado tramado a lo alto de la caja: v = 0 abajo, 1 arriba (convención WebGL).
  float v = clamp(((cel.y + 0.5) * B + origen.y - caja.y * uRes.y) / max(1.0, (caja.w - caja.y) * uRes.y), 0.0, 1.0);
  // Nivel: positivo pide puntos claros (arriba), negativo puntos oscuros (abajo), en escalones de 1/8 y a lo más uno
  // de cada dos (bandas limpias, la de en medio lisa). Una tinta casi blanca solo lleva puntos oscuros, de abajo.
  float nivel = hayClaro ? (v - 0.5) * 2.0 : -(1.0 - v);
  nivel = sign(nivel) * floor(max(0.0, abs(nivel) - 0.2) / 0.8 * 4.0 * tramado + 0.35) / 8.0;
  float umbral = orden4(cel);
  vec3 col = tinta;
  if (nivel > 0.0 && nivel > umbral) col = claro;
  else if (nivel < 0.0 && -nivel > umbral) col = oscuro;

  // Destellos: pocos bloques, dos veces por bucle cada uno, a su hora (cierra exacto en t = 0 y t = 1).
  if (uStatic < 0.5 && centelleo > 0.001) {
    vec2 h = gnSorteo(cel + base, uSeed * 0.013 + 4.7);
    if (h.x < 0.07 * centelleo) {
      float f = fract(uT * 2.0 + h.y);
      if (f < 0.09) col = hayClaro ? claro : mixOklab(tinta, uPal[4], 0.7);
    }
  }
  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

  // ── 12 · GRANO de capa: la letra impresa junto con la foto. El mismo grano de FLIP (película) modula la luz de la
  // capa y se come su orilla: la orilla se vuelve a trazar sobre la capa suavizada con un umbral que mueve el grano
  // (alfa con ruido en el borde), con una suavidad mínima de ~0,6 px a 1080. Quieto: no depende de t. ──
  const FRAG_GRANO = GLSL_COMMON + GLSL_GRAIN + `
uniform sampler2D uSrc;
uniform vec2 uRes;
uniform vec3 uMandos; // x=cantidad, y=tamaño, z=orilla
uniform float uSeed;
uniform float uAlto;  // alto de la letra en px (0: no se sabe); una letra chica pierde menos orilla

void main() {
  float cantidad = uMandos.x;
  float k = uRes.x / 1080.0;
  float tam = 0.85 * pow(14.0, uMandos.y);                 // de 0,85 a 12 (el de película de FLIP, a 1080)
  float rb = max(0.75, (0.55 + 0.6 * min(tam, 5.0)) * k);  // radio de la orilla que el grano puede comer
  vec2 px = 1.0 / uRes;
  vec4 c = texture(uSrc, vUv);
  // Alfa suavizada (disco de 12 tomas) y el color de la tinta cercana (para la orilla que crece).
  float aSum = c.a * 2.0, wSum = 2.0;
  vec3 rgbSum = c.rgb * c.a * 2.0;
  for (int i = 0; i < 12; i++) {
    float fi = float(i);
    float r = rb * sqrt((fi + 0.5) / 12.0);
    float an = fi * 2.39996323;
    vec4 s = texture(uSrc, vUv + vec2(cos(an), sin(an)) * r * px);
    aSum += s.a; wSum += 1.0; rgbSum += s.rgb * s.a;
  }
  float aB = aSum / wSum;
  if (aB <= 0.001 && c.a <= 0.001) { outColor = vec4(0.0); return; }
  vec3 tinta = c.a > 0.02 ? c.rgb : rgbSum / max(1e-4, aSum);

  // El grano (película de FLIP, quieto): uno solo para la luz y para la orilla, como la tinta que no agarró.
  float g = gnFilm(gl_FragCoord.xy, uRes.x, tam, uSeed + 7.0, 0.25, 0.10);
  // La orilla: la capa suavizada con un umbral que el grano mueve, y un ancho mínimo de ~0,6 px a 1080.
  float hondo = (0.45 + 0.90 * uMandos.z) * cantidad * (uAlto > 0.5 ? clamp(uAlto / (70.0 * k), 0.35, 1.0) : 1.0);
  float w = clamp((0.6 * k + 0.6) / (4.0 * rb), 0.03, 0.5);
  float a = smoothstep(0.5 - w, 0.5 + w, aB + g * hondo);
  // Lejos de la orilla la capa conserva su alfa (una capa con transparencia propia no se vuelve opaca).
  float interior = smoothstep(0.92, 1.0, aB);
  a = mix(a, min(a, c.a), interior);
  a = min(a, max(c.a, aB) * 1.25);
  // La luz: se suma en L de OKLab (parejo en claros y oscuros); en una tinta casi blanca o casi negra el grano solo
  // puede ir hacia un lado, y se le da más para que se vea igual que en un gris. Un poco de color, como la película.
  vec3 lab = rgbToOklab(tinta);
  float extremo = smoothstep(0.55, 1.0, abs(2.0 * lab.x - 1.0));
  lab.x = clamp(lab.x + g * cantidad * 0.16 * (1.0 + 1.2 * extremo), 0.0, 1.0);
  vec3 col = oklabToRgb(lab);
  vec3 gc = gnFilmColor(gl_FragCoord.xy, uRes.x, tam * 1.1, uSeed + 61.0, 0.3);
  col += gc * cantidad * 0.018;
  outColor = vec4(clamp(col, 0.0, 1.0), clamp(a, 0.0, 1.0));
}`;

  // ── Compilación y gestión de recursos WebGL 2 ──
  function compileShader(gl, type, src, label) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh) || 'error desconocido';
      gl.deleteShader(sh);
      throw new Error('flipEfectos [' + label + ']: ' + log);
    }
    return sh;
  }

  function createProgram(gl, fragSrc, label, vertShader) {
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc, label);
    const prog = gl.createProgram();
    gl.attachShader(prog, vertShader);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog) || 'error de enlace';
      gl.deleteProgram(prog);
      throw new Error('flipEfectos link [' + label + ']: ' + log);
    }
    const u = Object.create(null);
    const count = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const info = gl.getActiveUniform(prog, i);
      if (!info) continue;
      const name = info.name.replace(/\[0\]$/, '');
      u[name] = gl.getUniformLocation(prog, info.name);
    }
    return { prog, u };
  }

  function makeTarget(gl, w, h, filter) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fbo, w, h, filter };
  }

  function resizeTarget(gl, t, w, h) {
    if (t.w === w && t.h === h) return;
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    t.w = w;
    t.h = h;
  }

  function freeTarget(gl, t) {
    if (!t) return;
    if (t.fbo) gl.deleteFramebuffer(t.fbo);
    if (t.tex) gl.deleteTexture(t.tex);
  }

  function crea(gl) {
    if (!gl || typeof gl.createProgram !== 'function') {
      throw new Error('flipEfectos.crea requiere un contexto WebGL2RenderingContext');
    }
    const stInit = saveGLState(gl);
    let vao = null;
    let vbo = null;
    let vertShader = null;
    let disposed = false;

    const progs = Object.create(null);
    const targets = Object.create(null);
    // Caché LRU por capa para el campo de distancias con signo (SDF) y el perfil de columna
    const MAX_SDF_CACHE = 16;   // (una tira de miniaturas son ocho capas a la vez: con cuatro se rehacía el campo de cada una en cada vuelta)
    const sdfCache = [];
    const colCache = [];

    try {
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      vertShader = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC, 'vert');
      vao = gl.createVertexArray();
      vbo = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    } catch (err) {
      if (vbo) gl.deleteBuffer(vbo);
      if (vao) gl.deleteVertexArray(vao);
      if (vertShader) gl.deleteShader(vertShader);
      throw err;
    } finally {
      restoreGLState(gl, stInit);
    }

    const SHADERS = {
      jfaInit: FRAG_JFA_INIT,
      jfaStep: FRAG_JFA_STEP,
      sdfBake: FRAG_SDF_BAKE,
      sdfSmooth: FRAG_SDF_SMOOTH,
      blur: FRAG_BLUR,
      colProfile: FRAG_COL_PROFILE,
      malla: FRAG_MALLA,
      lineas: FRAG_LINEAS,
      desfase: FRAG_DESFASE,
      estirarH: FRAG_ESTIRAR_H,
      estirarV: FRAG_ESTIRAR_V,
      estirar: FRAG_ESTIRAR_FINAL,
      escurrir: FRAG_ESCURRIR_FINAL,
      engordar: FRAG_ENGORDAR,
      fluirTrace: FRAG_FLUIR_TRACE,
      fluir: FRAG_FLUIR_FINAL,
      tritono: FRAG_TRITONO,
      casete: FRAG_CASETE,
      acabado: FRAG_ACABADO,
      pixel: FRAG_PIXEL,
      grano: FRAG_GRANO,
    };

    function getProg(name) {
      if (!progs[name]) progs[name] = createProgram(gl, SHADERS[name], name, vertShader);
      return progs[name];
    }

    function getTarget(name, w, h, filter) {
      const f = filter || gl.LINEAR;
      if (!targets[name]) {
        targets[name] = makeTarget(gl, w, h, f);
      } else {
        resizeTarget(gl, targets[name], w, h);
      }
      return targets[name];
    }

    function drawQuad(fbo, w, h) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo || null);
      gl.viewport(0, 0, w, h);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    function bindTex(unit, tex) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
    }

    function runJFADir(srcTex, jw, jh, mode, targetA, targetB) {
      const pInit = getProg('jfaInit');
      gl.useProgram(pInit.prog);
      bindTex(0, srcTex);
      gl.uniform1i(pInit.u.uSrc, 0);
      gl.uniform2f(pInit.u.uTexSize, jw, jh);
      gl.uniform1f(pInit.u.uMode, mode);
      drawQuad(targetA.fbo, jw, jh);

      const pStep = getProg('jfaStep');
      gl.useProgram(pStep.prog);
      gl.uniform1i(pStep.u.uJfa, 0);
      gl.uniform2f(pStep.u.uTexSize, jw, jh);
      const minD = Math.min(jw, jh);
      gl.uniform2f(pStep.u.uAspect, jw / minD, jh / minD);

      let step = 1;
      while (step * 2 < Math.max(jw, jh)) step *= 2;
      let readT = targetA;
      let writeT = targetB;
      while (step >= 1) {
        bindTex(0, readT.tex);
        gl.uniform1f(pStep.u.uStep, step);
        drawQuad(writeT.fbo, jw, jh);
        const tmp = readT; readT = writeT; writeT = tmp;
        step = step >> 1;
      }
      // JFA+1 para exactitud en esquinas
      bindTex(0, readT.tex);
      gl.uniform1f(pStep.u.uStep, 1);
      drawQuad(writeT.fbo, jw, jh);
      return writeT;
    }

    // Campo de distancias con signo (SDF subpíxel 16 bits): se calcula UNA vez por capa y se reusa entre efectos
    function getSDF(srcTex, ancho, alto, capaKey) {
      for (let i = 0; i < sdfCache.length; i++) {
        const e = sdfCache[i];
        if (e.srcTex === srcTex && e.ancho === ancho && e.alto === alto && e.capaKey === capaKey) {
          // Mover al frente (LRU)
          if (i > 0) { sdfCache.splice(i, 1); sdfCache.unshift(e); }
          return e.target;
        }
      }

      const maxDim = Math.max(ancho, alto);
      const scale = maxDim > 640 ? 640 / maxDim : 1;
      const jw = Math.max(32, Math.round(ancho * scale));
      const jh = Math.max(32, Math.round(alto * scale));
      const minD = Math.min(jw, jh);

      const tA = getTarget('jfaA', jw, jh, gl.NEAREST);
      const tB = getTarget('jfaB', jw, jh, gl.NEAREST);
      const tInRes = getTarget('jfaInRes', jw, jh, gl.NEAREST);
      const tBake = getTarget('sdfBakeTmp', jw, jh, gl.NEAREST);

      // 1 · JFA interior (semillas exteriores)
      const resIn = runJFADir(srcTex, jw, jh, 0.0, tA, tB);
      // Copiar resultado interior a tInRes si quedó en tA/tB (o reusar el par distinto)
      // Más limpio: correr exterior en tA/tB usando el buffer que NO es resIn como destino aparte
      // Para cero copia extra: usamos un 3er buffer tC y así resIn permanece intacto!
      const tC = getTarget('jfaC', jw, jh, gl.NEAREST);
      const resOut = runJFADir(srcTex, jw, jh, 1.0, (resIn === tA ? tB : tA), tC);
      void tInRes;

      // 2 · Combinar en SDF con signo [-1, +1] de 16 bits
      const pBake = getProg('sdfBake');
      gl.useProgram(pBake.prog);
      bindTex(0, srcTex);
      bindTex(1, resIn.tex);
      bindTex(2, resOut.tex);
      gl.uniform1i(pBake.u.uSrc, 0);
      gl.uniform1i(pBake.u.uJfaIn, 1);
      gl.uniform1i(pBake.u.uJfaOut, 2);
      gl.uniform2f(pBake.u.uAspect, jw / minD, jh / minD);
      drawQuad(tBake.fbo, jw, jh);

      // 3 · Pulido mínimo 3×3 en un target cacheado propio
      let entry;
      if (sdfCache.length >= MAX_SDF_CACHE) {
        entry = sdfCache.pop();
        resizeTarget(gl, entry.target, jw, jh);
      } else {
        entry = { target: makeTarget(gl, jw, jh, gl.NEAREST) };
      }
      entry.srcTex = srcTex;
      entry.ancho = ancho;
      entry.alto = alto;
      entry.capaKey = capaKey;

      const pSm = getProg('sdfSmooth');
      gl.useProgram(pSm.prog);
      bindTex(0, tBake.tex);
      gl.uniform1i(pSm.u.uSdf, 0);
      gl.uniform2f(pSm.u.uSdfSize, jw, jh);
      drawQuad(entry.target.fbo, jw, jh);

      sdfCache.unshift(entry);
      return entry.target;
    }

    // Perfil de columna compartido (estirar + escurrir), cacheado por capa
    function getColProfile(srcTex, ancho, alto, capaKey) {
      for (let i = 0; i < colCache.length; i++) {
        const e = colCache[i];
        if (e.srcTex === srcTex && e.ancho === ancho && e.alto === alto && e.capaKey === capaKey) {
          if (i > 0) { colCache.splice(i, 1); colCache.unshift(e); }
          return e.target;
        }
      }
      const cw = Math.min(ancho, 1080);
      let entry;
      if (colCache.length >= MAX_SDF_CACHE) {
        entry = colCache.pop();
        resizeTarget(gl, entry.target, cw, 2);
      } else {
        entry = { target: makeTarget(gl, cw, 2, gl.NEAREST) };
      }
      entry.srcTex = srcTex;
      entry.ancho = ancho;
      entry.alto = alto;
      entry.capaKey = capaKey;

      const pCol = getProg('colProfile');
      gl.useProgram(pCol.prog);
      bindTex(0, srcTex);
      gl.uniform1i(pCol.u.uSrc, 0);
      drawQuad(entry.target.fbo, cw, 2);

      colCache.unshift(entry);
      return entry.target;
    }

    function invalida(textura) {
      if (disposed) return;
      for (let i = sdfCache.length - 1; i >= 0; i--) {
        if (!textura || sdfCache[i].srcTex === textura) {
          sdfCache[i].srcTex = null;
        }
      }
      for (let i = colCache.length - 1; i >= 0; i--) {
        if (!textura || colCache[i].srcTex === textura) {
          colCache[i].srcTex = null;
        }
      }
    }

    // Desenfoque gaussiano separable H+V
    function runBlur(srcTex, w, h, targetTmpName, targetOutName, radiusPx, premultIn, premultOut, passes) {
      const pBlur = getProg('blur');
      const tTmp = getTarget(targetTmpName, w, h, gl.LINEAR);
      const tOut = getTarget(targetOutName, w, h, gl.LINEAR);
      gl.useProgram(pBlur.prog);
      gl.uniform1i(pBlur.u.uSrc, 0);

      const n = passes || 1;
      let inTex = srcTex;
      let inPremult = premultIn ? 1.0 : 0.0;
      for (let i = 0; i < n; i++) {
        const isLast = (i === n - 1);
        const r = radiusPx * (i === 0 ? 1.0 : 1.35);
        bindTex(0, inTex);
        gl.uniform2f(pBlur.u.uDir, r / w, 0.0);
        gl.uniform1f(pBlur.u.uPremultIn, inPremult);
        gl.uniform1f(pBlur.u.uPremultOut, 1.0);
        drawQuad(tTmp.fbo, w, h);

        bindTex(0, tTmp.tex);
        gl.uniform2f(pBlur.u.uDir, 0.0, r / h);
        gl.uniform1f(pBlur.u.uPremultIn, 1.0);
        gl.uniform1f(pBlur.u.uPremultOut, isLast ? (premultOut ? 1.0 : 0.0) : 1.0);
        drawQuad(tOut.fbo, w, h);

        inTex = tOut.tex;
        inPremult = 1.0;
      }
      return tOut;
    }

    function setCommonUniforms(p, ancho, alto, pal, mandos, seed, tf, isStatic) {
      if (p.u.uRes) gl.uniform2f(p.u.uRes, ancho, alto);
      if (p.u.uPal) gl.uniform3fv(p.u.uPal, pal);
      if (p.u.uMandos) gl.uniform3f(p.u.uMandos, mandos[0], mandos[1], mandos[2]);
      if (p.u.uSeed) gl.uniform1f(p.u.uSeed, seed);
      if (p.u.uT) gl.uniform1f(p.u.uT, tf);
      if (p.u.uStatic) gl.uniform1f(p.u.uStatic, isStatic ? 1.0 : 0.0);
    }

    function aplica(textura, ancho, alto, id, ajustes, t, destino) {
      if (disposed) throw new Error('flipEfectos: motor ya liberado con suelta()');
      const def = CATALOG_MAP[id];
      if (!def) throw new Error('flipEfectos: efecto desconocido "' + id + '"');
      const W = Math.max(1, Math.round(ancho));
      const H = Math.max(1, Math.round(alto));
      const pal = normalizePalette(ajustes && ajustes.paleta);
      const mandos = readMandos(def, ajustes);
      const seed = normSeed(ajustes);
      const isStatic = (t == null || !Number.isFinite(t) || !!(ajustes && ajustes.quieto));
      const tf = isStatic ? 0 : normT(t);
      const capaKey = ajustes && ajustes.capaId != null ? ajustes.capaId : 0;

      const st = saveGLState(gl);
      let srcWrapS = null, srcWrapT = null, srcMinF = null, srcMagF = null;
      try {
        gl.disable(gl.BLEND);
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.SCISSOR_TEST);
        gl.disable(gl.CULL_FACE);
        gl.colorMask(true, true, true, true);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
        gl.bindVertexArray(vao);

        bindTex(0, textura);
        srcWrapS = gl.getTexParameter(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S);
        srcWrapT = gl.getTexParameter(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T);
        srcMinF = gl.getTexParameter(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER);
        srcMagF = gl.getTexParameter(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

        if (id === 'malla') {
          const p = getProg('malla');
          gl.useProgram(p.prog);
          bindTex(0, textura);
          gl.uniform1i(p.u.uSrc, 0);
          gl.uniform3fv(p.u.uHueCols, sortHueFoci(pal));
          setCommonUniforms(p, W, H, pal, mandos, seed, tf, isStatic);
          drawQuad(destino, W, H);
        } else if (id === 'tritono' || id === 'casete' || id === 'acabado' || id === 'pixel' || id === 'grano') {
          const p = getProg(id);
          gl.useProgram(p.prog);
          bindTex(0, textura);
          gl.uniform1i(p.u.uSrc, 0);
          setCommonUniforms(p, W, H, pal, mandos, seed, tf, isStatic);
          // (la caja y el alto de una capa sola: siempre se ponen, para que no quede la de la llamada anterior)
          const caja = ajustes && Array.isArray(ajustes.caja) && ajustes.caja.length === 4 && ajustes.caja.every(Number.isFinite) ? ajustes.caja : [0, 0, 0, 0];
          if (p.u.uCaja) gl.uniform4f(p.u.uCaja, caja[0], caja[1], caja[2], caja[3]);
          if (p.u.uAlto) gl.uniform1f(p.u.uAlto, ajustes && Number.isFinite(ajustes.alto) ? Math.max(0, ajustes.alto) : 0);
          drawQuad(destino, W, H);
        } else if (id === 'lineas' || id === 'engordar') {
          const sdf = getSDF(textura, W, H, capaKey);
          const p = getProg(id);
          gl.useProgram(p.prog);
          bindTex(0, textura);
          bindTex(1, sdf.tex);
          gl.uniform1i(p.u.uSrc, 0);
          gl.uniform1i(p.u.uSdf, 1);
          gl.uniform2f(p.u.uSdfSize, sdf.w, sdf.h);
          setCommonUniforms(p, W, H, pal, mandos, seed, tf, isStatic);
          drawQuad(destino, W, H);
        } else if (id === 'desfase') {
          const p = getProg('desfase');
          gl.useProgram(p.prog);
          bindTex(0, textura);
          gl.uniform1i(p.u.uSrc, 0);
          setCommonUniforms(p, W, H, pal, mandos, seed, tf, isStatic);
          drawQuad(destino, W, H);
        } else if (id === 'estirar') {
          const hw = Math.max(32, Math.round(W * 0.5));
          const hh = Math.max(32, Math.round(H * 0.5));
          const tCol = getColProfile(textura, W, H, capaKey);
          const tProf = getTarget('estProf', hw, hh, gl.LINEAR);
          const tHeat = getTarget('estHeat', hw, hh, gl.LINEAR);

          const pH = getProg('estirarH');
          gl.useProgram(pH.prog);
          bindTex(0, textura);
          gl.uniform1i(pH.u.uSrc, 0);
          gl.uniform2f(pH.u.uRes, hw, hh);
          drawQuad(tProf.fbo, hw, hh);

          const pV = getProg('estirarV');
          gl.useProgram(pV.prog);
          bindTex(0, tProf.tex);
          bindTex(1, tCol.tex);
          gl.uniform1i(pV.u.uProf, 0);
          gl.uniform1i(pV.u.uCol, 1);
          setCommonUniforms(pV, hw, hh, pal, mandos, seed, tf, isStatic);
          drawQuad(tHeat.fbo, hw, hh);

          // Suavizado fino del campo térmico (1.4 px) para eliminar por completo cualquier diente al 100 %
          const bHeat = runBlur(tHeat.tex, hw, hh, 'blurTmp1', 'blurOut1', 1.35, true, true, 1);

          const pF = getProg('estirar');
          gl.useProgram(pF.prog);
          bindTex(0, textura);
          bindTex(1, bHeat.tex);
          gl.uniform1i(pF.u.uSrc, 0);
          gl.uniform1i(pF.u.uHeat, 1);
          setCommonUniforms(pF, W, H, pal, mandos, seed, tf, isStatic);
          drawQuad(destino, W, H);
        } else if (id === 'escurrir') {
          const tCol = getColProfile(textura, W, H, capaKey);
          // Silueta suavizada a media resolución para el borde lejano fiel al contorno de la letra
          const hw = Math.max(32, Math.round(W * 0.5));
          const hh = Math.max(32, Math.round(H * 0.5));
          const bSil = runBlur(textura, hw, hh, 'blurTmp1', 'blurOut1', Math.max(1.8, Math.min(hw, hh) * 0.014), false, false, 1);

          const pF = getProg('escurrir');
          gl.useProgram(pF.prog);
          bindTex(0, textura);
          bindTex(1, bSil.tex);
          bindTex(2, tCol.tex);
          gl.uniform1i(pF.u.uSrc, 0);
          gl.uniform1i(pF.u.uBlur, 1);
          gl.uniform1i(pF.u.uCol, 2);
          setCommonUniforms(pF, W, H, pal, mandos, seed, tf, isStatic);
          drawQuad(destino, W, H);
        } else if (id === 'fluir') {
          const hw = Math.max(32, Math.round(W * 0.5));
          const hh = Math.max(32, Math.round(H * 0.5));
          const qw = Math.max(32, Math.round(W * 0.25));
          const qh = Math.max(32, Math.round(H * 0.25));

          // Dos escalas de suavizado: medio para hebras suaves y ancho para la bruma luminosa final
          const bMed = runBlur(textura, hw, hh, 'blurTmp1', 'blurOut1', Math.max(1.6, Math.min(hw, hh) * 0.012), false, false, 1);
          const bWide = runBlur(bMed.tex, qw, qh, 'blurTmp2', 'blurOut2', Math.max(3.0, Math.min(qw, qh) * 0.048), false, false, 3);

          const tCol = getColProfile(textura, W, H, capaKey);
          const tTrace = getTarget('fluTrace', hw, hh, gl.LINEAR);
          const pT = getProg('fluirTrace');
          gl.useProgram(pT.prog);
          bindTex(0, textura);
          bindTex(1, bMed.tex);
          bindTex(2, bWide.tex);
          bindTex(3, tCol.tex);
          gl.uniform1i(pT.u.uSrc, 0);
          gl.uniform1i(pT.u.uBlur1, 1);
          gl.uniform1i(pT.u.uBlur2, 2);
          gl.uniform1i(pT.u.uCol, 3);
          setCommonUniforms(pT, hw, hh, pal, mandos, seed, tf, isStatic);
          drawQuad(tTrace.fbo, hw, hh);

          // Resplandor ancho suave alrededor de las letras y las hebras
          const bBloom = runBlur(tTrace.tex, qw, qh, 'blurTmp3', 'blurOut3', Math.max(2.4, Math.min(qw, qh) * 0.036), true, true, 2);

          const pF = getProg('fluir');
          gl.useProgram(pF.prog);
          bindTex(0, textura);
          bindTex(1, tTrace.tex);
          bindTex(2, bBloom.tex);
          bindTex(3, tCol.tex);
          gl.uniform1i(pF.u.uSrc, 0);
          gl.uniform1i(pF.u.uTrace, 1);
          gl.uniform1i(pF.u.uBloom, 2);
          gl.uniform1i(pF.u.uCol, 3);
          setCommonUniforms(pF, W, H, pal, mandos, seed, tf, isStatic);
          drawQuad(destino, W, H);
        }
      } finally {
        if (srcWrapS !== null) {
          bindTex(0, textura);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, srcWrapS);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, srcWrapT);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, srcMinF);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, srcMagF);
        }
        restoreGLState(gl, st);
      }
    }

    function suelta() {
      if (disposed) return;
      disposed = true;
      const st = saveGLState(gl);
      try {
        for (let i = 0; i < sdfCache.length; i++) freeTarget(gl, sdfCache[i].target);
        sdfCache.length = 0;
        for (let i = 0; i < colCache.length; i++) freeTarget(gl, colCache[i].target);
        colCache.length = 0;
        for (const k in targets) {
          freeTarget(gl, targets[k]);
          delete targets[k];
        }
        for (const k in progs) {
          if (progs[k] && progs[k].prog) gl.deleteProgram(progs[k].prog);
          delete progs[k];
        }
        if (vbo) { gl.deleteBuffer(vbo); vbo = null; }
        if (vao) { gl.deleteVertexArray(vao); vao = null; }
        if (vertShader) { gl.deleteShader(vertShader); vertShader = null; }
      } finally {
        restoreGLState(gl, st);
      }
    }

    return { aplica, invalida, suelta };
  }

  const api = { lista, crea };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.flipEfectos = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
