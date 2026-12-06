// CLON · La luz de escena entra al look y su imagen pasa por la copia.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const P = flipFilmPhysics;
  const clamp = (v, min = 0, max = 1) => Math.max(min, Math.min(max, v));
  const Y = [.2126, .7152, .0722];
  const luma = rgb => Y.reduce((sum, k, i) => sum + k * rgb[i], 0);
  const srgb = v => v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055;
  const linear = v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
  const byte = v => Math.round(255 * clamp(v));
  const gray = n => [n, n, n];
  const signed = (v, thirds) => (v > 0 ? '+' : '') + (thirds && v % 1 ? v.toFixed(1) : String(v));
  // El orden es parte del formato de enlaces v3. Los tercios de paso viajan como enteros.
  const knobs = [
    ['ev', 'Ev', -6, 6, 0, 3], ['luces', 'Luces', 0, 10, 0, 1],
    ['resplandor', 'Resplandor', 0, 10, 0, 1], ['difusion', 'Difusion', 0, 10, 0, 1],
    ['paper', 'Paper', 0, 3, 1, 1], ['filter', 'Filter', 0, 4, 0, 1],
    ['toner', 'Toner', 0, 4, 0, 1], ['light', 'Light', 0, 4, 0, 1],
    ['cyan', 'Cyan', -50, 50, 0, 1], ['magenta', 'Magenta', -50, 50, 0, 1],
    ['yellow', 'Yellow', -50, 50, 0, 1], ['copy', 'Copy', -6, 6, 0, 3],
  ];
  const ticks = (v, min, max, def, scale) => Number.isFinite(v) ? clamp(Math.round(v * scale), min, max) : def;
  function values(raw) {
    const out = {};
    for (const [key, , min, max, def, scale] of knobs) {
      const n = ticks(raw?.[key], min, max, def, scale);
      if (n !== def) out[key] = n / scale;
    }
    return out;
  }
  const treatments = new WeakMap();
  function treatmentOf(look) {
    const source = look?.film;
    if (!source || typeof source !== 'object') return null;
    if (!treatments.has(source)) treatments.set(source, values(source));
    return treatments.get(source);
  }
  function pack(look) {
    if (!look.film) return [];
    const entries = [];
    let bits = 0;
    knobs.forEach(([key, , min, max, def, scale], i) => {
      const n = ticks(look.film[key], min, max, def, scale);
      if (n !== def) { bits |= 1 << i; entries.push(n & 255); }
    });
    return bits ? [bits >> 8, bits & 255, ...entries] : [];
  }
  function unpack(u8) {
    const bits = u8() * 256 + u8(), out = {};
    if (!bits || bits >> knobs.length) throw Error('Mandos de CLON inválidos');
    knobs.forEach(([key, , min, max, def, scale], i) => {
      if (!(bits & (1 << i))) return;
      const v = (u8() << 24) >> 24;
      if (v < min || v > max || v === def) throw Error('Mando de CLON fuera de escala');
      out[key] = v / scale;
    });
    return out;
  }

  const current = () => typeof camFamily !== 'undefined' && camFamily === 'CLON'
    && window.flipClon && !flipClon.aim() ? flipClon.current() : null;
  const mono = look => flipClon.duotone(look) || look.palette.every(c => Math.hypot(c[1], c[2]) < .025);
  const postKeys = new Set(['paper', 'toner', 'cyan', 'magenta', 'yellow', 'copy']);
  function visible(key, look, bw) {
    if (key === 'filter') return bw;
    if (key === 'light') return !bw;
    return !look.limited || !postKeys.has(key);
  }
  const panel = $('filmEditPanel');
  let panelOn = false;
  function syncUI() {
    const look = current();
    if (!look) return;
    const bw = mono(look), film = treatmentOf(look) || {}, names = { paper: P.PAPERS, filter: P.FILTERS, toner: P.TONERS, light: P.LIGHTS };
    const paperMax = bw ? 2 : P.PAPERS.length - 1;
    if (+$('filmPaper').max !== paperMax) $('filmPaper').max = paperMax;
    $('filmLut').hidden = true;
    for (const row of panel.querySelectorAll('.film-ctrl-row')) {
      const input = row.querySelector('input');
      const spec = knobs.find(k => 'film' + k[1] === input?.id);
      const hide = !spec || !visible(spec[0], look, bw);
      if (row.hidden !== hide) row.hidden = hide;
      if (hide) continue;
      const [key, id, min, max, def, scale] = spec, n = ticks(film[key], min, +input.max, def, scale);
      if (+input.value !== n) input.value = n;
      const text = names[key]?.[n]?.name ?? signed(n / scale, scale === 3);
      const label = $('vFilm' + id);
      if (label.textContent !== text) label.textContent = text;
    }
  }
  // APUNTAR cambia dentro de CLON, sin cambiar de familia ni variante.
  function onClonState() {
    if (typeof camFamily === 'undefined' || camFamily !== 'CLON') { panelOn = false; return; }
    const next = !!current();
    if (panelOn !== next) {
      panelOn = next;
      panel.style.display = next ? 'block' : 'none';
      flipCaptura.onCamState();
    }
    if (next) syncUI();
  }
  function set(look, patch) {
    const film = values({ ...look.film, ...patch });
    if (Object.keys(film).length) look.film = film;
    else delete look.film;
    flipClon.save();
    if (look === current()) syncUI();
    return film;
  }
  for (const [key, id, , , , scale] of knobs) $('film' + id).addEventListener('input', event => {
    const look = current();
    if (look && visible(key, look, mono(look))) set(look, { [key]: Number(event.target.value) / scale });
  });

  const srgbLut = Float32Array.from({ length: 256 }, (_, i) => linear(i / 255));
  const curveCache = new WeakMap();
  function curves(lut) {
    const src = lut?.length === 256 ? lut : srgbLut;
    let cached = curveCache.get(src);
    if (cached) return cached;
    const inverse = new Float32Array(256), packed = new Uint8Array(4 * 256);
    let code = 1;
    for (let i = 0; i < 256; i++) {
      const x = (i / 255) ** 2;
      while (code < 255 && src[code] < x) code++;
      const c = code - 1 + (x - src[code - 1]) / Math.max(1e-8, src[code] - src[code - 1]);
      const t = Math.min(1, c / 96), blend = t * t * (3 - 2 * t);
      inverse[i] = (c / 255) ** 2.2 * blend + x * (96 / 255) ** 2.2 / Math.max(1e-8, src[96]) * (1 - blend);
      const a = Math.round(65535 * clamp(src[i])), b = Math.round(65535 * clamp(inverse[i]));
      packed.set([a >> 8, a & 255, b >> 8, b & 255], i * 4);
    }
    cached = { src, inverse, packed };
    curveCache.set(src, cached);
    return cached;
  }
  const gainOf = (cap, hdr) => hdr?.gainDark || 2 ** (-(cap?.camEv || 0));
  function compensateProbe(data, cap, hdr) {
    const gain = gainOf(cap, hdr);
    if (Math.abs(gain - 1) < .003 && !hdr) return;
    const { src, inverse } = curves(hdr?.lut || cap?.crf);
    const transfer = Uint8Array.from(src, value => {
      const v = value * gain, p = Math.sqrt(clamp(v)) * 255, i = Math.min(254, p | 0);
      return byte((inverse[i] + (inverse[i + 1] - inverse[i]) * (p - i) + Math.max(0, v - 1)) ** (1 / 2.2));
    });
    for (let i = 0; i < data.length; i += 4) {
      data[i] = transfer[data[i]];
      data[i + 1] = transfer[data[i + 1]];
      data[i + 2] = transfer[data[i + 2]];
    }
  }

  let stock;
  const colorStock = () => stock || (stock = P.prepare('RETRATO400'));
  let silver;
  const monoStock = () => silver || (silver = P.prepare('BNCLASICO400'));
  const preKeys = ['ev', 'luces', 'resplandor', 'difusion', 'filter', 'light'];
  const hasPre = (film, cap, hdr) => !!hdr || Math.abs(cap?.camEv || 0) > .005
    || !!film && preKeys.some(k => film[k]);
  const hasPost = (look, film) => !!film && !look.limited
    && (film.paper != null && film.paper !== 1 || film.toner || film.cyan || film.magenta || film.yellow || film.copy);
  const unit = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const spectra = new Map();
  function spectral(film, bw) {
    const filter = bw && film.filter || 0, light = !bw && film.light || 0, key = filter + ':' + light;
    if (!filter && !light) return unit;
    if (spectra.has(key)) return spectra.get(key);
    let matrix;
    if (filter) {
      const weight = P.prepare('BNCLASICO400', { filter }).E[0];
      // El filtro cambia luminancia y conserva el color relativo para la selección de tintas.
      const white = weight.reduce((a, b) => a + b);
      matrix = weight.flatMap((v, i) => [0, 1, 2].map(j => v / white - Y[i] + Number(i === j)));
    } else {
      const daylight = P.viewer(P.D65), spd = P.LIGHTS[light].spd;
      const columns = [0, 1, 2].map(c => daylight(P.upsample([0, 1, 2].map(i => Number(c === i))).map((v, i) => v * spd[i])));
      const white = columns.reduce((y, c) => y + luma(c), 0);
      matrix = columns.flatMap(c => c.map(v => v / white));
    }
    spectra.set(key, matrix);
    return matrix;
  }

  const vert = 'attribute vec2 aPos; varying vec2 uv; void main(){ uv=aPos*.5+.5; gl_Position=vec4(aPos,0.,1.); }';
  const head = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\nvarying vec2 uv;\n';
  const preShader = head + `
    uniform sampler2D dark, bright, crf, mask, ratio, optics;
    uniform vec4 crop;
    uniform vec2 shift, opt;
    uniform vec3 flags, gains, shoulder;
    uniform mat3 spectral;
    float maximum(vec3 c){return max(c.r,max(c.g,c.b));}
    float decode(vec2 c){return dot(c,vec2(256./257.,1./257.));}
    vec4 knot(float x){return texture2D(crf,vec2((255.*x+.5)/256.,.5));}
    vec3 toScene(vec3 c){return vec3(decode(knot(c.r).rg),decode(knot(c.g).rg),decode(knot(c.b).rg));}
    float toFilm(float x){return decode(knot(sqrt(clamp(x,0.,1.))).ba)+max(0.,x-1.);}
    void main(){
      vec2 q=crop.xy+uv*crop.zw;
      vec3 raw=texture2D(dark,q).rgb, c=pow(raw,vec3(2.2));
      if(gains.x>0.){
        c=toScene(raw)*gains.x;
        vec2 b=q+shift;
        if(gains.y>0. && all(greaterThanEqual(b,vec2(0.))) && all(lessThanEqual(b,vec2(1.)))){
          vec3 z=texture2D(bright,b).rgb;
          vec3 rg=flags.y>.5 ? vec3(gains.x)/exp2(texture2D(ratio,q).rgb*8.-4.) : vec3(gains.y);
          float w=1.-smoothstep(.68,.90,maximum(z));
          if(flags.x>.5) w*=texture2D(mask,q).r;
          c=mix(c,toScene(z)*rg,w);
        }
        c=vec3(toFilm(c.r),toFilm(c.g),toFilm(c.b));
      }
      if(flags.z>.5){
        vec3 haze=texture2D(optics,uv).rgb;
        if(opt.y>0.) haze*=haze*opt.y;
        c=c*opt.x+haze*max(1.,gains.x);
      }
      c=max(vec3(0.),spectral*c*gains.z);
      if(shoulder.x>0.){
        float m=maximum(c), purity=1.-pow(min(c.r,min(c.g,c.b))/max(m,1e-6),1./2.2);
        float b=m+(dot(c,vec3(.2126,.7152,.0722))-m)*shoulder.z*(1.-smoothstep(.65,.85,purity));
        // El clon recibe RGB acotado: el hombro de salida conserva la transición del rollo.
        float t=max(0.,b-shoulder.x);
        if(t>0.) c*=(shoulder.x+t/(1.+t/shoulder.y))/b;
        c/=max(1.,maximum(c));
      }
      gl_FragColor=vec4(pow(clamp(c,0.,1.),vec3(1./2.2)),1.);
    }`;

  const states = new WeakMap();
  function glState(gl) {
    if (!states.has(gl)) states.set(gl, {});
    return states.get(gl);
  }
  function shaderProgram(gl, vs, fs) {
    const program = gl.createProgram();
    for (const [type, code] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, code); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
      gl.attachShader(program, s); gl.deleteShader(s);
    }
    gl.bindAttribLocation(program, 0, 'aPos'); gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    const uniforms = {};
    for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
      const { name } = gl.getActiveUniform(program, i);
      uniforms[name] = gl.getUniformLocation(program, name);
    }
    return { program, uniforms };
  }
  function bind(gl, unit, tex, uniform) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (uniform != null) gl.uniform1i(uniform, unit);
  }
  function texture(gl, state, name, unit) {
    if (!state[name]) {
      state[name] = gl.createTexture();
      bind(gl, unit, state[name]);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    } else bind(gl, unit, state[name]);
    return state[name];
  }
  function restore(G, from) {
    const gl = G.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, G.quad);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    bind(gl, 1, G.tone); bind(gl, 2, G.ramp); bind(gl, 3, G.lut); bind(gl, 0, from);
    gl.useProgram(G.prog);
  }
  function pre(G, target, crop, w, h, look, treatment, cap, hdr) {
    const gl = G.gl, state = glState(gl), [x, y, cw, ch] = crop;
    const bw = mono(look), lu = treatment.luces ? P.lucesOf(colorStock(), treatment.luces / 10) : null;
    // La fuente de CLON está de arriba abajo. El recorte compensado hace que la
    // textura óptica tenga esa misma orientación para la siguiente pasada.
    const opt = (treatment.resplandor || treatment.difusion) && flipFilmOptica.run(gl, G.src, w, h,
      { ...treatment, format: 3, crop: [x, 1 - y - ch, cw, ch] });
    const PGL = state.pre || (state.pre = shaderProgram(gl, vert, preShader)), u = PGL.uniforms;
    restore(G, G.src);
    gl.useProgram(PGL.program);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fb); gl.viewport(0, 0, w, h);
    gl.uniform1i(u.dark, 0); gl.uniform4f(u.crop, x, y, cw, ch);
    for (const [name, unit] of [['bright', 1], ['crf', 2], ['mask', 3], ['ratio', 4], ['optics', 5]]) bind(gl, unit, G.src, u[name]);
    const gain = gainOf(cap, hdr), useCapture = !!hdr || Math.abs(gain - 1) > .003;
    if (useCapture) {
      const c = curves(hdr?.lut || cap?.crf);
      texture(gl, state, 'curveTex', 2);
      if (state.curveRef !== c) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, c.packed);
        state.curveRef = c;
      }
      if (hdr?.bright) {
        texture(gl, state, 'brightTex', 1);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, hdr.bright);
        for (const [data, name, unit, fmt] of [[hdr.mask, 'maskTex', 3, gl.LUMINANCE], [hdr.razon, 'ratioTex', 4, gl.RGBA]]) {
          if (!data) continue;
          texture(gl, state, name, unit);
          gl.texImage2D(gl.TEXTURE_2D, 0, fmt, data.w, data.h, 0, fmt, gl.UNSIGNED_BYTE, data.data);
        }
      }
    }
    if (opt) bind(gl, 5, opt.tex, u.optics);
    gl.uniform2f(u.shift, hdr?.dxUv || 0, -(hdr?.dyUv || 0));
    gl.uniform3f(u.flags, hdr?.mask ? 1 : 0, hdr?.razon ? 1 : 0, opt ? 1 : 0);
    gl.uniform3f(u.gains, useCapture ? gain : 0, hdr?.bright ? hdr.gainBright || 1 : 0, 2 ** (treatment.ev || 0));
    gl.uniform2f(u.opt, opt?.keep ?? 1, opt?.enc || 0);
    gl.uniform3f(u.shoulder, lu?.k || 0, lu?.w || 1, lu?.look || 0);
    gl.uniformMatrix3fv(u.spectral, false, spectral(treatment, bw));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    restore(G, target.tex);
    return target.tex;
  }

  const SIZE = 17, LAST = SIZE - 1;
  const rgbTable = new Map(), grayTable = new Map();
  let inverseGrid;
  function bisect(fn, target, n = 20) {
    let a = 0, b = 1;
    for (let i = 0; i < n; i++) {
      const m = (a + b) / 2;
      if (fn(m) < target) a = m;
      else b = m;
    }
    return (a + b) / 2;
  }
  function cached(map, key, create) {
    if (map.has(key)) return map.get(key);
    const data = create();
    if (map.size >= 16) map.delete(map.keys().next().value);
    map.set(key, data);
    return data;
  }
  let monoBase, colorBase;
  const monoD = v => bisect(n => luma((monoBase ||= P.monoPrint(monoStock(), 1, 0)).print(gray(n))), v);
  function monochrome(grade, tone) {
    return cached(grayTable, grade + ':' + tone, () => {
      const target = P.monoPrint(monoStock(), grade, tone), out = new Uint8Array(256 * 4);
      for (let k = 0; k < 256; k++) {
        const y = linear(k / 255), n = monoD(y);
        const rgb = target.print(gray(n));
        const residual = y - luma(monoBase.print(gray(n)));
        out.set([...rgb.map(c => byte(srgb(clamp(c + residual)))), 255], k * 4);
      }
      return out;
    });
  }
  const index = (r, g, b) => 3 * ((g * SIZE + b) * SIZE + r);
  function eachCell(run) {
    for (let g = 0; g < SIZE; g++) for (let b = 0; b < SIZE; b++) for (let r = 0; r < SIZE; r++) run(r, g, b, index(r, g, b));
  }
  function inverseNodes() {
    if (inverseGrid) return inverseGrid;
    colorBase ||= P.negativePrint(colorStock(), 1, {});
    const table = new Float32Array(SIZE ** 3 * 3);
    eachCell((r, g, b, i) => table.set(colorBase.print([r / LAST, g / LAST, b / LAST]), i));
    const predict = (n, ch) => {
      const x = n[0] * LAST, y = n[1] * LAST, z = n[2] * LAST;
      const r = Math.min(x | 0, LAST - 1), g = Math.min(y | 0, LAST - 1), b = Math.min(z | 0, LAST - 1);
      const fx = x - r, fy = y - g, fz = z - b, i = index(r, g, b) + ch, bStep = SIZE * 3, gStep = SIZE * bStep;
      const mix = (a, b, f) => a + (b - a) * f;
      const rx = p => mix(table[p], table[p + 3], fx);
      return mix(mix(rx(i), rx(i + bStep), fz), mix(rx(i + gStep), rx(i + gStep + bStep), fz), fy);
    };
    const densities = new Float32Array(table.length), matches = new Float32Array(table.length);
    eachCell((r, g, b, i) => {
      const desired = [r, g, b].map(c => linear(c / LAST)), n = [.5, .5, .5];
      for (let pass = 0; pass < 8; pass++) for (let c = 0; c < 3; c++)
        n[c] = bisect(v => { n[c] = v; return predict(n, c); }, desired[c], 11);
      densities.set(n, i);
      // La corrección se calcula con la copia espectral, aun donde el punto cae fuera del papel.
      matches.set(colorBase.print(n), i);
    });
    inverseGrid = { densities, matches };
    return inverseGrid;
  }
  function colorTable(paper, controls) {
    const key = [paper, controls.cyan || 0, controls.magenta || 0, controls.yellow || 0, controls.copy || 0].join(':');
    return cached(rgbTable, key, () => {
      const { densities, matches } = inverseNodes(), grade = P.PAPERS[paper];
      const target = grade.cine ? P.cinePrint(colorStock(), controls) : P.negativePrint(colorStock(), grade.grade, controls);
      const out = new Uint8Array(SIZE ** 3 * 4);
      eachCell((r, g, b, i) => {
        const rgb = [r, g, b].map(c => linear(c / LAST)), result = target.print(densities.subarray(i, i + 3));
        const miss = Math.max(...rgb.map((v, c) => Math.abs(v - matches[i + c])));
        // Lejos de la gama del papel, una corrección pequeña no debe levantarse
        // por un denominador cercano al negro. La transición a la gama es continua.
        const follow = .14 / (.14 + Math.max(0, miss - .01));
        for (let c = 0; c < 3; c++) {
          const base = matches[i + c], after = result[c];
          const carried = (rgb[c] - base) * (Math.max(0, after) + .02) / (Math.max(0, base) + .02);
          out[(i / 3) * 4 + c] = byte(srgb(clamp(rgb[c] + follow * (after + carried - rgb[c]))));
        }
        out[i / 3 * 4 + 3] = 255;
      });
      return out;
    });
  }
  const postShader = head + `
    uniform sampler2D src, cube, grayLut;
    uniform vec2 enabled;
    vec3 lin(vec3 c){return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c));}
    vec3 enc(vec3 c){return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(vec3(.0031308),c));}
    vec3 slice(vec3 p,float z){return texture2D(cube,vec2((p.r+z*17.+.5)/289.,(p.g+.5)/17.)).rgb;}
    void main(){
      vec3 c=texture2D(src,uv).rgb;
      if(enabled.x>.5){
        vec3 p=c*16.; float z=floor(p.b);
        c=mix(slice(p,z),slice(p,min(z+1.,16.)),p.b-z);
      }
      if(enabled.y>.5){
        vec3 rgb=lin(c);
        float y=dot(rgb,vec3(.2126,.7152,.0722)), code=enc(vec3(y)).r;
        vec3 toned=lin(texture2D(grayLut,vec2((255.*code+.5)/256.,.5)).rgb);
        c=enc(clamp(toned+(rgb-y),0.,1.));
      }
      gl_FragColor=vec4(c,1.);
    }`;
  function post(G, input, w, h, look, treatment) {
    const gl = G.gl, state = glState(gl), bw = mono(look), paper = treatment.paper ?? 1, grade = P.PAPERS[paper];
    const color = treatment.cyan || treatment.magenta || treatment.yellow || treatment.copy || paper !== 1 && (!bw || grade.cine);
    const tone = treatment.toner || bw && paper !== 1 && !grade.cine;
    const PGL = state.post || (state.post = shaderProgram(gl, vert, postShader)), u = PGL.uniforms;
    gl.useProgram(PGL.program); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h);
    bind(gl, 0, input, u.src);
    for (const [on, name, unit, key, data, tw, th] of [
      [color, 'colorTex', 1, u.cube, color && colorTable(bw && !grade.cine ? 1 : paper, treatment), SIZE * SIZE, SIZE],
      [tone, 'grayTex', 2, u.grayLut, tone && monochrome(bw && !grade.cine ? grade.grade : 1, treatment.toner || 0), 256, 1],
    ]) {
      if (!on) { bind(gl, unit, input, key); continue; }
      texture(gl, state, name, unit); gl.uniform1i(key, unit);
      if (state[name + 'Data'] !== data) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, tw, th, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
        state[name + 'Data'] = data;
      }
    }
    gl.uniform2f(u.enabled, color ? 1 : 0, tone ? 1 : 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    restore(G, G.src);
  }

  function postTexture(G, w, h, look, treatment) {
    const gl = G.gl, state = glState(gl);
    const canvas = state.relief ||= document.createElement('canvas');
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const ctx = canvas.getContext('2d');
    ctx.drawImage(G.canvas, 0, 0);
    flipTexturas.sobre(ctx, look.textura, w, h);
    const from = texture(gl, state, 'reliefTex', 0);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    post(G, from, w, h, look, treatment);
  }

  function archiveRenderer() {
    const out = document.createElement('canvas');
    return {
      develop(source, look) {
        out.width = source.width; out.height = source.height;
        return flipClon._render(look, source, out) ? out : null;
      },
      close() { out.width = out.height = 1; },
    };
  }
  window.flipClonFilm = {
    tieneConsola: () => !!current(),
    capturaActiva: () => !!current(),
    archiveLook: () => current() && JSON.parse(JSON.stringify(current())),
    archiveRenderer, onClonState, syncUI, set, pack, unpack, treatmentOf, hasPre, hasPost, pre, post, postTexture, compensateProbe,
    _monochrome: monochrome,
  };
})();
