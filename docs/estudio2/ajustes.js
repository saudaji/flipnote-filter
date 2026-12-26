'use strict';
// AJUSTES: la luz y el color de una foto o de un video, sin tocar el archivo. Son números en la pieza (campo AÑADIDO
// `ajustes`: en doc.fondo para la foto o el video de fondo, en la capa para una foto encima); sin el campo, o todo en
// cero, la foto se dibuja como siempre, punto por punto.
//   luz · contraste · altas · sombras · calor · tinte · color · nitidez · vineta    (de −100 a 100)
// Se calculan en la gráfica al dibujar, a la medida del destino: la vista y lo que se saca pasan por las mismas cuentas.
// Módulo sin página (como lienzo.js): también lo carga la capa IDENTIDAD de la app. Sin WebGL, la foto sale sin ajustes.
const Ajustes = (() => {
  const CAMPOS = [['luz', 'LUZ'], ['contraste', 'CONTRASTE'], ['altas', 'ALTAS LUCES'], ['sombras', 'SOMBRAS'], ['calor', 'CALOR'], ['tinte', 'TINTE'], ['color', 'COLOR'], ['nitidez', 'NITIDEZ'], ['vineta', 'VIÑETA']];
  const activo = a => !!a && CAMPOS.some(([k]) => +a[k]);
  const VS = '#version 300 es\nin vec2 p;out vec2 q;uniform vec4 r;void main(){q=p*.5+.5;gl_Position=vec4(p,0.,1.);q=vec2(r.x+q.x*r.z,r.y+(1.-q.y)*r.w);}';
  const FS = `#version 300 es
precision highp float;in vec2 q;out vec4 o;uniform sampler2D s;uniform vec4 a,b;uniform float v;uniform vec4 r;uniform vec2 px;uniform float asp;
const vec3 L=vec3(.2126,.7152,.0722);
vec3 lin(vec3 c){return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c));}
vec3 gam(vec3 c){c=max(c,0.);return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}
void main(){
  vec4 t=texture(s,q);vec3 c=t.rgb;
  if(b.w!=0.){vec3 m=(texture(s,q+vec2(px.x,0.)).rgb+texture(s,q-vec2(px.x,0.)).rgb+texture(s,q+vec2(0.,px.y)).rgb+texture(s,q-vec2(0.,px.y)).rgb)*.25;
    float d=dot(c-m,L);c=b.w>0.?c+clamp(d*b.w*2.2,-.18,.18):mix(c,m,-b.w*.85);c=clamp(c,0.,1.);}
  vec3 x=lin(c);
  if(b.x!=0.||b.y!=0.){vec3 g=vec3(1.+b.x*.34+b.y*.10,1.-b.y*.22,1.-b.x*.40+b.y*.10);x*=g/dot(g,L);}
  float g=exp2(a.x*2.3);
  if(g!=1.){x*=g;if(g>1.)x=x*(1.+x/(g*g))/(1.+x)*mix(1.,1.35,smoothstep(1.,4.,g));}
  c=clamp(gam(x),0.,1.);
  float y=dot(c,L),y0=y;
  if(a.w!=0.)y=mix(y,pow(max(y,1e-4),exp2(-a.w*.85)),1.-smoothstep(.12,.62,y));
  if(a.z!=0.)y=mix(y,1.-pow(max(1.-y,1e-4),exp2(a.z*.85)),smoothstep(.38,.9,y));
  if(y!=y0){float k=y/max(y0,1e-4);c=k>1.?mix(c*k,c+(y-y0),.35):c*k;}
  if(a.y!=0.){vec3 e=a.y>0.?mix(c,c*c*(3.-2.*c),a.y*1.15):mix(c,vec3(.5)+(c-.5)*.35,-a.y);c=e;}
  if(b.z!=0.){float l=dot(c,L),sa=max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b));float k=b.z>0.?1.+b.z*1.1*(1.-sa*.65):1.+b.z;c=l+(c-l)*k;}
  if(v!=0.){vec2 z=(q-r.xy)/r.zw*2.-1.;z.x*=mix(1.,asp,.5);float d=smoothstep(.45,1.75,length(z));c=v<0.?mix(c,vec3(1.),d*-v*.8):c*(1.-d*v*.88);}
  o=vec4(clamp(c,0.,1.)*t.a,t.a);
}`;
  let G = null, roto = false;
  const texturas = new Map(), TOPE_TEX = 4;
  function motor() {
    if (G && !G.gl.isContextLost()) return G;
    if (roto) return null;
    texturas.clear(); G = null;
    try {
      const c = document.createElement('canvas'), gl = c.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, preserveDrawingBuffer: true });
      if (!gl) { roto = true; return null; }
      const pr = gl.createProgram();
      for (const [t, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(pr, s); }
      gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
      gl.useProgram(pr); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const l = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0);
      const u = {}; for (const n of ['a', 'b', 'v', 'r', 'px', 'asp']) u[n] = gl.getUniformLocation(pr, n);
      G = { c, gl, u, max: gl.getParameter(gl.MAX_TEXTURE_SIZE) }; return G;
    } catch (err) { console.error(err); roto = true; return null; }
  }
  // La textura de una foto se sube una vez (con sus reducciones, para que una de 12 MP se vea limpia en chico); la de un
  // video, en cada cuadro.
  function textura(g, im) {
    const gl = g.gl, video = im instanceof HTMLVideoElement, W = im.videoWidth || im.naturalWidth || im.width, H = im.videoHeight || im.naturalHeight || im.height;
    let e = texturas.get(im);
    if (e) { texturas.delete(im); texturas.set(im, e); gl.bindTexture(gl.TEXTURE_2D, e.t); if (!video) return e; }
    else {
      while (texturas.size >= TOPE_TEX) { const [k, v] = texturas.entries().next().value; gl.deleteTexture(v.t); texturas.delete(k); }
      e = { t: gl.createTexture() }; texturas.set(im, e); gl.bindTexture(gl.TEXTURE_2D, e.t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, video ? gl.LINEAR : gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    }
    let fuente = im, paso = null;
    if (Math.max(W, H) > g.max) { const k = g.max / Math.max(W, H); paso = document.createElement('canvas'); paso.width = Math.floor(W * k); paso.height = Math.floor(H * k); paso.getContext('2d').drawImage(im, 0, 0, paso.width, paso.height); fuente = paso; }
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, fuente);
    if (!video) gl.generateMipmap(gl.TEXTURE_2D);
    if (paso) { paso.width = 0; paso.height = 0; }
    return e;
  }
  // Dibuja en c (contexto 2D) el recorte sx,sy,sw,sh de la imagen en x,y,w,h, con los ajustes. pw × ph: los puntos de
  // verdad que ocupa (el contexto puede venir escalado). Devuelve false si no se pudo: quien llama dibuja la de siempre.
  function dibuja(c, im, sx, sy, sw, sh, x, y, w, h, aj) {
    if (api.antes || !activo(aj)) return false;
    const g = motor(); if (!g) return false;
    try {
      const W = im.videoWidth || im.naturalWidth || im.width, H = im.videoHeight || im.naturalHeight || im.height, gl = g.gl, m = c.getTransform();
      const pw = Math.max(1, Math.min(g.max, 4096, Math.round(w * Math.hypot(m.a, m.b)))), ph = Math.max(1, Math.min(g.max, 4096, Math.round(h * Math.hypot(m.c, m.d))));
      textura(g, im);
      if (g.c.width < pw || g.c.height < ph || g.c.width * g.c.height > 9e6 && pw * ph < 2e6) { g.c.width = pw; g.c.height = ph; }
      gl.viewport(0, g.c.height - ph, pw, ph); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, g.c.height - ph, pw, ph); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.BLEND);
      const n = k => Math.max(-1, Math.min(1, (+aj[k] || 0) / 100)), u = g.u;
      gl.uniform4f(u.a, n('luz'), n('contraste'), n('altas'), n('sombras')); gl.uniform4f(u.b, n('calor'), n('tinte'), n('color'), n('nitidez')); gl.uniform1f(u.v, n('vineta'));
      gl.uniform4f(u.r, sx / W, sy / H, sw / W, sh / H); gl.uniform1f(u.asp, w / h);
      // (el radio de la nitidez va con la pieza, no con la medida de salida: la vista y el archivo se ven igual)
      const rad = Math.max(1, Math.max(pw, ph) / 1350); gl.uniform2f(u.px, sw / W / pw * rad, sh / H / ph * rad);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      c.drawImage(g.c, 0, 0, pw, ph, x, y, w, h); return true;
    } catch (err) { console.error(err); return false; }
  }
  // AUTO: lee la foto (en chico) y propone luz, contraste, luces, sombras y calor. Moderado a propósito: corrige, no inventa.
  function auto(im) {
    const c = document.createElement('canvas'), W = im.videoWidth || im.naturalWidth || im.width, H = im.videoHeight || im.naturalHeight || im.height, k = 160 / Math.max(W, H);
    c.width = Math.max(1, Math.round(W * k)); c.height = Math.max(1, Math.round(H * k)); c.__capa = 'ajustes:auto';
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, c.width, c.height);
    const d = x.getImageData(0, 0, c.width, c.height).data, h = new Uint32Array(256); let n = 0, r = 0, g = 0, b = 0, gn = 0, sat = 0;
    for (let i = 0; i < d.length; i += 4) {
      const R = d[i], V = d[i + 1], B = d[i + 2], y = R * .2126 + V * .7152 + B * .0722, M = Math.max(R, V, B), s = M - Math.min(R, V, B); h[y | 0]++; n++; sat += s;
      if (y > 40 && y < 225 && s < 60) { r += R; g += V; b += B; gn++; }   // (el blanco se busca en lo casi gris)
    }
    c.width = 0; c.height = 0;
    const en = p => { let a = 0; for (let i = 0; i < 256; i++) { a += h[i]; if (a >= p * n) return i / 255; } return 1; };
    const lo = en(.01), p25 = en(.25), med = en(.5), p90 = en(.9), hi = en(.99), lim = (v, t) => Math.round(Math.max(-t, Math.min(t, v)));
    const out = {}, pon = (q, v) => { if (Math.abs(v) >= 3) out[q] = v; };
    pon('luz', lim(Math.log2(.46 / Math.max(.08, med)) * 2.2 / 2.3 * 45, 42));
    pon('contraste', lim((.88 - (hi - lo)) * 90, 30));
    pon('sombras', lim((.24 - p25) * 110, 35)); pon('altas', lim((.84 - p90) * 110, 35));
    if (gn > n * .08) { pon('calor', lim((b - r) / Math.max(1, r + b) * 260, 28)); pon('tinte', lim((g - (r + b) / 2) / Math.max(1, g) * 200, 18)); }
    pon('color', lim((52 - sat / n) * .5, 20));
    return out;
  }
  const api = { CAMPOS, activo, dibuja, auto, antes: false, hay: () => !!motor() };
  return api;
})();
Dibujo.ajusta = Ajustes.dibuja;
