// CLON a prueba de verdad: estilos de los que se conoce la receta.
//
// Una referencia sintética normal dice «esta imagen lleva tal trama», pero no dice cómo se vería OTRA
// escena con ese mismo look. Aquí sí: cada estilo es una función que convierte cualquier escena en
// su versión estilizada. Entonces se puede medir el clon contra la verdad:
//
//     referencia = estilo(escena A)          lo que se le enseña a CLON
//     clon(A)    frente a  estilo(A)         ¿reconstruye la referencia desde su escena?
//     clon(B)    frente a  estilo(B)         ¿y deja otra escena como la dejaría el estilo?
//
// Los estilos están hechos aparte de CLON (cuentas en JavaScript sobre los puntos, no su
// sombreador), para que la prueba no se dé la razón a sí misma. Se cargan en la página.
(function () {
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const mix = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const lin = v => Math.pow(v / 255, 2.2), enc = v => 255 * Math.pow(clamp(v, 0, 1), 1 / 2.2);
  function toLab(r, g, b) {
    const lr = lin(r), lg = lin(g), lb = lin(b);
    const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb), m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb), s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  }
  function toLin(L, a, b) {
    const l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3), m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3), s = Math.pow(L - 0.0894841775 * a - 1.291485548 * b, 3);
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  }
  // Desenfoque gaussiano (tres pasadas de caja) sobre un plano de n × n.
  function blur(plane, n, sigma) {
    if (sigma < 0.3) return plane;
    const r = Math.max(1, Math.round(Math.sqrt(sigma * sigma * 4 + 1) / 2 - 0.5)), tmp = new Float32Array(n * n);
    let src = plane;
    for (let pass = 0; pass < 3; pass++) {
      for (let y = 0; y < n; y++) { let s = 0; for (let x = -r; x <= r; x++) s += src[y * n + clamp(x, 0, n - 1)]; for (let x = 0; x < n; x++) { tmp[y * n + x] = s / (2 * r + 1); s += src[y * n + clamp(x + r + 1, 0, n - 1)] - src[y * n + clamp(x - r, 0, n - 1)]; } }
      const out = new Float32Array(n * n);
      for (let x = 0; x < n; x++) { let s = 0; for (let y = -r; y <= r; y++) s += tmp[clamp(y, 0, n - 1) * n + x]; for (let y = 0; y < n; y++) { out[y * n + x] = s / (2 * r + 1); s += tmp[clamp(y + r + 1, 0, n - 1) * n + x] - tmp[clamp(y - r, 0, n - 1) * n + x]; } }
      src = out;
    }
    return src;
  }
  let seed = 11;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296; };

  // ── Escenas (sin estilo): lienzos de n × n ──
  const canvas = n => { const c = document.createElement('canvas'); c.width = c.height = n; return c; };
  const scenes = {
    // un retrato: fondo en degradado, pelo oscuro, cara con luz de un lado, hombros, una lámpara
    retrato(n = 384) {
      const c = canvas(n), x = c.getContext('2d'), k = n / 384;
      const bg = x.createLinearGradient(0, 0, n, n); bg.addColorStop(0, '#8fa3b8'); bg.addColorStop(1, '#2a2f3a'); x.fillStyle = bg; x.fillRect(0, 0, n, n);
      x.fillStyle = '#1b1512'; x.beginPath(); x.ellipse(192 * k, 170 * k, 100 * k, 120 * k, 0, 0, 7); x.fill();
      const sk = x.createLinearGradient(110 * k, 0, 280 * k, 0); sk.addColorStop(0, '#f3c7a2'); sk.addColorStop(1, '#7a4f3a'); x.fillStyle = sk; x.beginPath(); x.ellipse(192 * k, 190 * k, 78 * k, 104 * k, 0, 0, 7); x.fill();
      x.fillStyle = '#30405f'; x.beginPath(); x.ellipse(192 * k, 400 * k, 170 * k, 110 * k, 0, Math.PI, 0); x.fill();
      x.fillStyle = '#fff'; x.beginPath(); x.arc(320 * k, 60 * k, 22 * k, 0, 7); x.fill();
      return c;
    },
    // un cuarto: pared fría, ventana clara, una lámpara cálida con su mancha de luz, una figura y el piso
    cuarto(n = 384) {
      const c = canvas(n), x = c.getContext('2d'), k = n / 384;
      const wall = x.createLinearGradient(0, 0, 0, n); wall.addColorStop(0, '#3b4a5c'); wall.addColorStop(1, '#1d222b'); x.fillStyle = wall; x.fillRect(0, 0, n, n);
      const win = x.createLinearGradient(0, 30 * k, 0, 170 * k); win.addColorStop(0, '#dfeaf5'); win.addColorStop(1, '#8fb2d6'); x.fillStyle = win; x.fillRect(36 * k, 36 * k, 110 * k, 140 * k);
      const lamp = x.createRadialGradient(300 * k, 120 * k, 4 * k, 300 * k, 120 * k, 120 * k); lamp.addColorStop(0, '#ffe2a8'); lamp.addColorStop(0.25, '#e9a45c'); lamp.addColorStop(1, 'rgba(120,60,30,0)'); x.fillStyle = lamp; x.fillRect(170 * k, 0, 214 * k, 250 * k);
      const floor = x.createLinearGradient(0, 270 * k, 0, n); floor.addColorStop(0, '#5a4636'); floor.addColorStop(1, '#2b1f18'); x.fillStyle = floor; x.fillRect(0, 270 * k, n, 114 * k);
      x.fillStyle = '#c98f6b'; x.beginPath(); x.ellipse(200 * k, 170 * k, 34 * k, 42 * k, 0, 0, 7); x.fill();
      x.fillStyle = '#7d2f3a'; x.beginPath(); x.moveTo(140 * k, 330 * k); x.quadraticCurveTo(200 * k, 180 * k, 262 * k, 330 * k); x.fill();
      x.fillStyle = '#2f8f86'; x.fillRect(40 * k, 250 * k, 70 * k, 60 * k);
      return c;
    },
    // afuera: cielo azul, nubes, un sol, pasto, un árbol con hojas (detalle de tamaño medio), una persona
    // (pelo negro, cara con luz de un lado, camisa roja) y una pelota amarilla
    exterior(n = 384) {
      const c = canvas(n), x = c.getContext('2d'), k = n / 384;
      const sky = x.createLinearGradient(0, 0, 0, 240 * k); sky.addColorStop(0, '#2a64c8'); sky.addColorStop(1, '#8ec0ee'); x.fillStyle = sky; x.fillRect(0, 0, n, 240 * k);
      x.fillStyle = '#eef3f8'; for (const [cx, cy, rx, ry] of [[90, 80, 50, 18], [130, 68, 34, 20], [60, 74, 26, 14]]) { x.beginPath(); x.ellipse(cx * k, cy * k, rx * k, ry * k, 0, 0, 7); x.fill(); }
      x.fillStyle = '#fffdf2'; x.beginPath(); x.arc(300 * k, 64 * k, 16 * k, 0, 7); x.fill();
      const grass = x.createLinearGradient(0, 240 * k, 0, n); grass.addColorStop(0, '#5c9a3c'); grass.addColorStop(1, '#24481c'); x.fillStyle = grass; x.fillRect(0, 240 * k, n, n - 240 * k);
      x.fillStyle = '#4a3322'; x.fillRect(322 * k, 200 * k, 16 * k, 70 * k);
      x.fillStyle = '#1f4f2a'; x.beginPath(); x.arc(330 * k, 180 * k, 52 * k, 0, 7); x.fill();
      seed = 5; x.fillStyle = '#4f8f3e'; for (let i = 0; i < 90; i++) { const a = rnd() * 6.283, r = Math.sqrt(rnd()) * 46; x.beginPath(); x.arc((330 + Math.cos(a) * r) * k, (180 + Math.sin(a) * r) * k, (2 + rnd() * 3) * k, 0, 7); x.fill(); }
      x.fillStyle = '#120d0b'; x.beginPath(); x.ellipse(150 * k, 178 * k, 52 * k, 62 * k, 0, 0, 7); x.fill();
      const sk = x.createLinearGradient(110 * k, 0, 190 * k, 0); sk.addColorStop(0, '#f0b892'); sk.addColorStop(1, '#9b6648'); x.fillStyle = sk; x.beginPath(); x.ellipse(150 * k, 194 * k, 38 * k, 50 * k, 0, 0, 7); x.fill();
      x.fillStyle = '#c0302a'; x.beginPath(); x.ellipse(150 * k, 400 * k, 110 * k, 130 * k, 0, Math.PI, 0); x.fill();
      x.fillStyle = '#f2c230'; x.beginPath(); x.arc(276 * k, 334 * k, 20 * k, 0, 7); x.fill();
      return c;
    },
    // la playa: otro cielo, el mar, la arena, una persona de otro tono de piel con camiseta azul
    playa(n = 384) {
      const c = canvas(n), x = c.getContext('2d'), k = n / 384;
      const sky = x.createLinearGradient(0, 0, 0, 170 * k); sky.addColorStop(0, '#3570d8'); sky.addColorStop(1, '#b5d6f2'); x.fillStyle = sky; x.fillRect(0, 0, n, 170 * k);
      x.fillStyle = '#1d5d8f'; x.fillRect(0, 170 * k, n, 70 * k);
      const sand = x.createLinearGradient(0, 240 * k, 0, n); sand.addColorStop(0, '#e2c592'); sand.addColorStop(1, '#a8875a'); x.fillStyle = sand; x.fillRect(0, 240 * k, n, n - 240 * k);
      x.fillStyle = '#fbfbf6'; x.beginPath(); x.ellipse(290 * k, 60 * k, 60 * k, 16 * k, 0, 0, 7); x.fill();
      x.fillStyle = '#2b1d16'; x.beginPath(); x.ellipse(230 * k, 160 * k, 44 * k, 52 * k, 0, 0, 7); x.fill();
      const sk = x.createLinearGradient(196 * k, 0, 262 * k, 0); sk.addColorStop(0, '#e8b08a'); sk.addColorStop(1, '#8a5a40'); x.fillStyle = sk; x.beginPath(); x.ellipse(230 * k, 176 * k, 32 * k, 42 * k, 0, 0, 7); x.fill();
      x.fillStyle = '#2f4fa8'; x.beginPath(); x.ellipse(230 * k, 380 * k, 96 * k, 140 * k, 0, Math.PI, 0); x.fill();
      x.fillStyle = '#d8402c'; x.fillRect(40 * k, 300 * k, 80 * k, 40 * k);
      return c;
    },
  };

  // ── Estilos: receta(escena) → lienzo estilizado ──
  // Cada uno pinta, por punto, a partir de la luz (L de OKLab) y de lo cálido que es el punto frente
  // al resto de la escena; luego, según el estilo: desenfoque, resplandor (suma de luz emborronada) y grano.
  function styled(scene, recipe) {
    const n = scene.width, d = scene.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, n, n).data, N = n * n;
    const L = new Float32Array(N), W = new Float32Array(N);
    let ma = 0, mb = 0;
    const labs = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { const p = toLab(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]); labs.set(p, i * 3); ma += p[1]; mb += p[2]; }
    ma /= N; mb /= N;
    for (let i = 0; i < N; i++) { L[i] = labs[i * 3]; W[i] = clamp(0.5 + ((labs[i * 3 + 1] - ma) * 0.7071 + (labs[i * 3 + 2] - mb) * 0.7071) / 0.16, 0, 1); }
    let R = new Float32Array(N), G = new Float32Array(N), B = new Float32Array(N);
    if (recipe.clarity) {
      // claridad: a la luz se le suma «gain» veces su diferencia con la luz emborronada (contraste local)
      const [gain, sigma] = recipe.clarity, P = new Float32Array(N * 3), Lp = new Float32Array(N);
      for (let i = 0; i < N; i++) { const p = recipe.color(L[i], W[i], labs[i * 3 + 1], labs[i * 3 + 2]); P.set(p, i * 3); Lp[i] = p[0]; }
      const Lb = blur(Lp.slice(), n, sigma * n);
      for (let i = 0; i < N; i++) { const c = toLin(clamp(Lp[i] + gain * (Lp[i] - Lb[i]), 0, 1), P[i * 3 + 1], P[i * 3 + 2]); R[i] = Math.max(0, c[0]); G[i] = Math.max(0, c[1]); B[i] = Math.max(0, c[2]); }
    } else for (let i = 0; i < N; i++) { const p = recipe.color(L[i], W[i], labs[i * 3 + 1], labs[i * 3 + 2]), c = toLin(p[0], p[1], p[2]); R[i] = Math.max(0, c[0]); G[i] = Math.max(0, c[1]); B[i] = Math.max(0, c[2]); }
    if (recipe.soft) { const s = recipe.soft * n; R = blur(R, n, s); G = blur(G, n, s); B = blur(B, n, s); }
    if (recipe.ca) {
      // aberración cromática lateral: el rojo, ampliado desde el centro; el azul, reducido. «ca» es lo que
      // se corre cada uno en la esquina, en fracción del ancho
      const k = recipe.ca * n / (n / Math.SQRT2), at = (P, s, x, y) => { const u = clamp((x - n / 2 + 0.5) / s + n / 2 - 0.5, 0, n - 1.001), v = clamp((y - n / 2 + 0.5) / s + n / 2 - 0.5, 0, n - 1.001), x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0, o = y0 * n + x0; return mix(mix(P[o], P[o + 1], fx), mix(P[o + n], P[o + n + 1], fx), fy); };
      const R2 = new Float32Array(N), B2 = new Float32Array(N);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { R2[y * n + x] = at(R, 1 + k, x, y); B2[y * n + x] = at(B, 1 - k, x, y); }
      R = R2; B = B2;
    }
    if (recipe.glow) {
      // (la cantidad puede ser una por canal: la halación de una película es roja)
      const [amount, sigma, from] = recipe.glow, s = sigma * n, hr = new Float32Array(N), hg = new Float32Array(N), hb = new Float32Array(N), A = Array.isArray(amount) ? amount : [amount, amount, amount];
      for (let i = 0; i < N; i++) { const y = 0.2126 * R[i] + 0.7152 * G[i] + 0.0722 * B[i], k = smooth(from, from * 2, y); hr[i] = R[i] * k; hg[i] = G[i] * k; hb[i] = B[i] * k; }
      const br = blur(hr, n, s), bg = blur(hg, n, s), bb = blur(hb, n, s);
      for (let i = 0; i < N; i++) { R[i] += A[0] * br[i]; G[i] += A[1] * bg[i]; B[i] += A[2] * bb[i]; }
    }
    const out = canvas(n), ox = out.getContext('2d'), im = ox.createImageData(n, n);
    if (recipe.print) {
      // impresión a cuatro tintas: cada separación con su trama de puntos y su ángulo, sobre papel; donde
      // dos tintas caen juntas, la luz que devuelve el papel es el producto de las dos
      const { cells, angles, inks, paper } = recipe.print, P = paper.map(lin), T = inks.map(ink => ink.map((v, c) => lin(v) / P[c]));
      const screen = (x, y, deg) => { const a = deg * Math.PI / 180, u = (Math.cos(a) * x + Math.sin(a) * y) / n * cells * 2 * Math.PI, v = (-Math.sin(a) * x + Math.cos(a) * y) / n * cells * 2 * Math.PI; return 0.5 + 0.25 * (Math.cos(u) + Math.cos(v)); };
      for (let i = 0; i < N; i++) {
        const x = i % n, y = (i / n) | 0, r = enc(R[i]) / 255, g = enc(G[i]) / 255, b = enc(B[i]) / 255;
        const k0 = Math.min(1 - r, 1 - g, 1 - b), k = 0.8 * k0, cover = [(1 - r - k) / (1 - k), (1 - g - k) / (1 - k), (1 - b - k) / (1 - k), k];
        const o = [P[0], P[1], P[2]];
        for (let s = 0; s < 4; s++) if (screen(x + 0.5, y + 0.5, angles[s]) < clamp(cover[s], 0, 1)) for (let c = 0; c < 3; c++) o[c] *= T[s][c];
        im.data[i * 4] = enc(o[0]); im.data[i * 4 + 1] = enc(o[1]); im.data[i * 4 + 2] = enc(o[2]); im.data[i * 4 + 3] = 255;
      }
      ox.putImageData(im, 0, 0);
      return out;
    }
    let grain = null;
    if (recipe.grain) {                                            // grano en grumos de «cells» puntos, sobre la luz
      // (con «tone», su fuerza depende de la luz del punto: una película no tiene grano en el negro)
      const [amount, cell, tone] = recipe.grain, m = Math.ceil(n / cell) + 2, g = new Float32Array(m * m);
      seed = 23; for (let i = 0; i < g.length; i++) g[i] = rnd() - 0.5;
      grain = (x, y) => { const fx = x / cell, fy = y / cell, ix = fx | 0, iy = fy | 0; let tx = fx - ix, ty = fy - iy; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty); return 1.5 * amount * mix(mix(g[iy * m + ix], g[iy * m + ix + 1], tx), mix(g[(iy + 1) * m + ix], g[(iy + 1) * m + ix + 1], tx), ty); };
      if (tone) { const flat = grain; grain = (x, y, Lp) => flat(x, y) * tone(Lp); }
    }
    for (let i = 0; i < N; i++) {
      let r = enc(R[i]), g = enc(G[i]), b = enc(B[i]);
      if (grain) { const p = toLab(r, g, b), q = toLin(clamp(p[0] + grain(i % n, (i / n) | 0, p[0]), 0, 1), p[1], p[2]); r = enc(q[0]); g = enc(q[1]); b = enc(q[2]); }
      im.data[i * 4] = r; im.data[i * 4 + 1] = g; im.data[i * 4 + 2] = b; im.data[i * 4 + 3] = 255;
    }
    ox.putImageData(im, 0, 0);
    return out;
  }
  const stops = (list, t) => { let k = 0; while (k < list.length - 2 && t > list[k + 1][0]) k++; const A = list[k], B = list[k + 1], u = clamp((t - A[0]) / (B[0] - A[0]), 0, 1); return [mix(A[1], B[1], u), mix(A[2], B[2], u), mix(A[3], B[3], u)]; };
  const recipes = {
    // negro absoluto; lo claro se enciende: cian lo frío, rosa lo cálido; con resplandor
    neon: { color: (L, w) => { const v = smooth(0.42, 0.9, L), c = [mix(0.84, 0.72, w), mix(-0.13, 0.23, w), mix(-0.09, -0.04, w)]; return [v * c[0], v * c[1], v * c[2]]; }, glow: [0.7, 0.03, 0.12] },
    // mapa de calor: del violeta al rosa, naranja, amarillo y verde según la luz; suave
    termico: { color: L => stops([[0, 0.5, 0.04, -0.16], [0.4, 0.56, 0.06, -0.15], [0.55, 0.68, 0.17, -0.04], [0.7, 0.75, 0.12, 0.12], [0.85, 0.9, -0.01, 0.17], [1, 0.87, -0.15, 0.13]], L), soft: 0.012 },
    // del negro al cian y al blanco; desenfocado y con grano gordo
    cian: { color: L => stops([[0, 0, 0, 0], [0.25, 0.04, -0.005, -0.01], [0.7, 0.76, -0.1, -0.08], [1, 0.98, -0.02, -0.01]], L), soft: 0.016, grain: [0.09, 3] },
    // cianotipo: del azul al crema, con grano fino
    cianotipo: { color: L => stops([[0, 0.3, -0.01, -0.11], [0.5, 0.52, -0.03, -0.1], [1, 0.95, 0.0, 0.045]], L), grain: [0.035, 1.5] },
    // cartel a tres tintas planas
    cartel: { color: L => (L < 0.42 ? [0.2, 0.01, -0.03] : L < 0.68 ? [0.6, 0.19, 0.1] : [0.93, 0.0, 0.05]) },
    // foto con dominante: los colores de la escena siguen ahí, con menos color y corridos a verde; pie levantado
    dominante: { color: (L, w) => [0.12 + 0.8 * L, mix(-0.07, 0.02, w), mix(-0.01, 0.07, w)], grain: [0.03, 1.5] },
  };

  // ── Comparar dos lienzos: cuánto se apartan, en OKLab ──
  //   lejos: la imagen reducida a 32 × 32 (¿quedan los colores y los tonos donde estaban?)
  //   cerca: a 128 × 128 (¿y las formas, el resplandor, el borde?)
  //   reparto: los colores de una y otra, ordenados y emparejados (¿es la misma paleta en las mismas cantidades?)
  function small(c, m) { const o = canvas(m), x = o.getContext('2d', { willReadFrequently: true }); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; let cur = c; while (cur.width > m * 2) { const h = canvas(cur.width >> 1); const hx = h.getContext('2d'); hx.imageSmoothingEnabled = true; hx.drawImage(cur, 0, 0, h.width, h.height); cur = h; } x.drawImage(cur, 0, 0, m, m); return x.getImageData(0, 0, m, m).data; }
  function apart(a, b) {
    const at = m => { const da = small(a, m), db = small(b, m); let s = 0; for (let i = 0; i < m * m; i++) { const p = toLab(da[i * 4], da[i * 4 + 1], da[i * 4 + 2]), q = toLab(db[i * 4], db[i * 4 + 1], db[i * 4 + 2]); s += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); } return s / (m * m); };
    const da = small(a, 64), db = small(b, 64), dirs = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0.58, 0.58, 0.58], [0.58, -0.58, 0.58], [0.58, 0.58, -0.58], [0.58, -0.58, -0.58]];
    let spread = 0;
    for (const dir of dirs) {
      const pa = new Float32Array(4096), pb = new Float32Array(4096);
      for (let i = 0; i < 4096; i++) { const p = toLab(da[i * 4], da[i * 4 + 1], da[i * 4 + 2]), q = toLab(db[i * 4], db[i * 4 + 1], db[i * 4 + 2]); pa[i] = p[0] * dir[0] + p[1] * dir[1] + p[2] * dir[2]; pb[i] = q[0] * dir[0] + q[1] * dir[1] + q[2] * dir[2]; }
      pa.sort(); pb.sort();
      let s = 0; for (let i = 0; i < 4096; i++) s += Math.abs(pa[i] - pb[i]);
      spread += s / 4096;
    }
    return { lejos: at(32), cerca: at(128), reparto: spread / dirs.length };
  }

  // ── Estilos que hoy no se pueden copiar (cada uno con su escena de referencia A y otra escena B) ──
  // (los ángulos de matiz son los de OKLab: el azul de un cielo anda por −100°, la piel por 55°)
  const hueGap = (x, y) => { let t = Math.abs(x - y) % (2 * Math.PI); return t > Math.PI ? 2 * Math.PI - t : t; };
  const nuevos = {
    // película: negro aplastado a negro absoluto, un tinte cálido en las luces; halación ROJA alrededor de
    // lo que brilla (sobre un fondo cualquiera, no solo negro) y grano que depende de la luz (nada en el negro)
    pelicula: { A: 'retrato', B: 'cuarto', recipe: {
      color: (L, w, a, b) => { const v = clamp((L - 0.3) / 0.66, 0, 1), t = v * v * (3 - 2 * v) * 0.55 + v * 0.45, c = Math.min(1, t * 5); return [t, (a * 0.82 + 0.012 * t) * c, (b * 0.82 + 0.03 * t - 0.012 * (1 - t)) * c]; },
      glow: [[0.9, 0.32, 0.08], 0.022, 0.42], grain: [0.055, 1.5, L => smooth(0.02, 0.32, L) * (1 - 0.5 * smooth(0.6, 1, L))] } },
    // la luz depende del matiz: el azul (cielo, mar) se oscurece y la piel se levanta
    cielo: { A: 'exterior', B: 'playa', recipe: {
      color: (L, w, a, b) => { const C = Math.hypot(a, b), h = Math.atan2(b, a), blue = smooth(0.02, 0.07, C) * Math.exp(-((hueGap(h, -1.75) / 0.6) ** 2)), skin = smooth(0.02, 0.06, C) * Math.exp(-((hueGap(h, 0.95) / 0.35) ** 2)); return [clamp(L - 0.22 * blue + 0.12 * skin, 0, 1), a * (1 + 0.15 * blue) + 0.01 * skin, b * (1 + 0.15 * blue) + 0.015 * skin]; } } },
    // claridad +100 %: contraste local doblado a la escala del 1,2 % del ancho
    claridad: { A: 'exterior', B: 'retrato', recipe: { color: (L, w, a, b) => [L, a * 0.9, b * 0.9 + 0.005], clarity: [1, 0.012] } },
    // aberración cromática lateral: 2,5 puntos de 384 en las esquinas
    aberracion: { A: 'exterior', B: 'cuarto', recipe: { color: (L, w, a, b) => [0.04 + 0.92 * L, a, b], ca: 2.5 / 384 } },
    // impresión a cuatro tintas (cian 15°, magenta 75°, amarillo 0°, negro 45°), 48 celdas a lo ancho
    imprenta: { A: 'exterior', B: 'retrato', recipe: { color: (L, w, a, b) => [0.06 + 0.9 * L, a * 1.05, b * 1.05], print: { cells: 48, angles: [15, 75, 0, 45], inks: [[0, 158, 224], [226, 0, 122], [255, 236, 0], [26, 24, 28]], paper: [248, 244, 234] } } },
  };

  // ── Medidas de cada cosa por separado ──
  const pixels = c => c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data;
  // Cuánto se apartan dos lienzos en una zona (inside(x, y) con x, y de 0 a 1), en OKLab, reducidos a m × m.
  function region(a, b, inside, m = 64) {
    const da = small(a, m), db = small(b, m);
    let s = 0, c = 0;
    for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) { if (!inside((x + 0.5) / m, (y + 0.5) / m)) continue; const i = y * m + x, p = toLab(da[i * 4], da[i * 4 + 1], da[i * 4 + 2]), q = toLab(db[i * 4], db[i * 4 + 1], db[i * 4 + 2]); s += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); c++; }
    return c ? s / c : 0;
  }
  // Lo más claro (el canal mayor, 0…255) de una zona.
  function brightest(cv, inside) {
    const d = pixels(cv), n = cv.width; let top = 0;
    for (let y = 0; y < cv.height; y++) for (let x = 0; x < n; x++) if (inside((x + 0.5) / n, (y + 0.5) / cv.height)) { const i = 4 * (y * n + x); top = Math.max(top, d[i], d[i + 1], d[i + 2]); }
    return top;
  }
  // El grano por nivel de luz: lo que se aparta cada punto de sus vecinos en las zonas lisas, en cuatro
  // tramos de luz (0–0,15, 0,15–0,45, 0,45–0,75, 0,75–1). En luz de OKLab.
  function grainByTone(cv) {
    const d = pixels(cv), n = cv.width, Lp = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) Lp[i] = toLab(d[i * 4], d[i * 4 + 1], d[i * 4 + 2])[0];
    const sm = blur(Lp.slice(), n, 3), res = [[], [], [], []];
    for (let y = 4; y < n - 4; y++) for (let x = 4; x < n - 4; x++) {
      const i = y * n + x;
      if (Math.abs(sm[i + 3] - sm[i - 3]) + Math.abs(sm[i + 3 * n] - sm[i - 3 * n]) > 0.04) continue;
      const r = Lp[i] - (Lp[i - 1] + Lp[i + 1] + Lp[i - n] + Lp[i + n]) / 4, at = sm[i] < 0.15 ? 0 : sm[i] < 0.45 ? 1 : sm[i] < 0.75 ? 2 : 3;
      res[at].push(Math.abs(r));
    }
    return res.map(list => { if (list.length < 200) return null; list.sort((p, q) => p - q); return +(1.4826 * list[list.length >> 1]).toFixed(4); });
  }
  // Transformada de Fourier (n potencia de dos), en el sitio.
  function fft(re, im, n, start, stride) {
    for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { const a = start + i * stride, b = start + j * stride; let t = re[a]; re[a] = re[b]; re[b] = t; t = im[a]; im[a] = im[b]; im[b] = t; } }
    for (let len = 2; len <= n; len <<= 1) { const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang); for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) { const a = start + (i + k) * stride, b = start + (i + k + len / 2) * stride, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr; re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } } }
  }
  // El espectro de la luz del recorte central de 256: la energía en seis octavas (de 2 a 128 puntos por
  // ciclo; fracción del total) y los cuatro picos más altos (celdas a lo ancho del lienzo y ángulo en grados).
  function spectrum(cv) {
    const N = 256, d = pixels(cv), w = cv.width, h = cv.height, x0 = (w - N) >> 1, y0 = (h - N) >> 1, re = new Float32Array(N * N), im = new Float32Array(N * N);
    let mean = 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = 4 * ((y + y0) * w + x + x0); re[y * N + x] = toLab(d[i], d[i + 1], d[i + 2])[0]; mean += re[y * N + x]; }
    mean /= N * N;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) re[y * N + x] = (re[y * N + x] - mean) * (0.5 - 0.5 * Math.cos(2 * Math.PI * (y + 0.5) / N)) * (0.5 - 0.5 * Math.cos(2 * Math.PI * (x + 0.5) / N));
    for (let y = 0; y < N; y++) fft(re, im, N, y * N, 1);
    for (let x = 0; x < N; x++) fft(re, im, N, x, N);
    const P = (u, v) => { const i = ((v + N) % N) * N + ((u + N) % N); return re[i] * re[i] + im[i] * im[i]; }, bands = new Float64Array(6), cand = [];
    let total = 0;
    for (let v = -N / 2; v < N / 2; v++) for (let u = -N / 2; u < N / 2; u++) {
      const r = Math.hypot(u, v); if (r < 2 || r >= N / 2) continue;
      const e = P(u, v), at = Math.min(5, Math.floor(Math.log2(r / 2))); bands[at] += e; total += e;
      if (u >= 0 && r >= 12) { let top = true; for (let dv = -2; dv <= 2 && top; dv++) for (let du = -2; du <= 2; du++) if ((du || dv) && P(u + du, v + dv) > e) { top = false; break; } if (top) cand.push([e, u, v]); }
    }
    cand.sort((p, q) => q[0] - p[0]);
    return { bands: Array.from(bands, b => +(b / total).toFixed(4)), peaks: cand.slice(0, 4).map(([e, u, v]) => ({ cells: +(Math.hypot(u, v) * w / N).toFixed(1), deg: +(((Math.atan2(v, u) * 180 / Math.PI) % 180 + 180) % 180).toFixed(1), share: +(e / total).toFixed(4) })) };
  }
  // Qué tan distintos son dos espectros por octavas: la media de |log10| del cociente (0 = iguales).
  const bandsApart = (a, b) => +(a.bands.reduce((s, v, i) => s + Math.abs(Math.log10((v + 1e-4) / (b.bands[i] + 1e-4))), 0) / a.bands.length).toFixed(3);
  // Aberración cromática lateral: cuánto (en puntos, en la esquina) hay que correr el rojo y el azul para
  // que sus bordes caigan sobre los del verde. Se prueban escalas desde el centro y se queda la que mejor casa.
  function fringe(cv) {
    const d = pixels(cv), n = cv.width, R = new Float32Array(n * n), G = new Float32Array(n * n), B = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) { R[i] = d[i * 4] / 255; G[i] = d[i * 4 + 1] / 255; B[i] = d[i * 4 + 2] / 255; }
    const rc = n / Math.SQRT2, grad = P => { const gx = new Float32Array(n * n), gy = new Float32Array(n * n); for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) { const i = y * n + x; gx[i] = P[i + 1] - P[i - 1]; gy[i] = P[i + n] - P[i - n]; } return [gx, gy]; };
    const [gxG, gyG] = grad(G), pts = [];
    for (let y = 2; y < n - 2; y += 1) for (let x = 2; x < n - 2; x += 1) { const dx = x - n / 2 + 0.5, dy = y - n / 2 + 0.5, r = Math.hypot(dx, dy); if (r < 0.45 * rc) continue; const i = y * n + x, gr = (gxG[i] * dx + gyG[i] * dy) / r; if (Math.abs(gr) > 0.08) pts.push(i); }
    const best = P => {
      let top = -2, at = 0;
      for (let s = -4; s <= 4.001; s += 0.25) {
        const k = 1 + s / rc;   // el canal se lee en c + (x − c)·k: un canal ampliado k > 1 vuelve a su sitio
        let sab = 0, saa = 0, sbb = 0;
        for (const i of pts) {
          const x = i % n, y = (i / n) | 0, u = clamp((x - n / 2 + 0.5) * k + n / 2 - 0.5, 1, n - 2.001), v = clamp((y - n / 2 + 0.5) * k + n / 2 - 0.5, 1, n - 2.001);
          const x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0, o = y0 * n + x0;
          const val = (Q, o) => mix(mix(Q[o], Q[o + 1], fx), mix(Q[o + n], Q[o + n + 1], fx), fy);
          const dx = x - n / 2 + 0.5, dy = y - n / 2 + 0.5, r = Math.hypot(dx, dy);
          const a = ((val(P, o + 1) - val(P, o - 1)) * dx + (val(P, o + n) - val(P, o - n)) * dy) / r, b = (gxG[i] * dx + gyG[i] * dy) / r;
          sab += a * b; saa += a * a; sbb += b * b;
        }
        const c = sab / Math.sqrt(saa * sbb + 1e-12);
        if (c > top) { top = c; at = s; }
      }
      return at;
    };
    return { rojo: best(R), azul: best(B), puntos: pts.length };
  }
  window.clonEstilos = { scenes, recipes, styled, apart, names: Object.keys(recipes), nuevos, region, brightest, grainByTone, spectrum, bandsApart, fringe };
})();
