// FLIP · ESCÁNER: el teléfono como escáner de texturas.
//
// Se apunta a una superficie —una tela, un papel, una pared, madera, una lámina impresa— y el visor ya
// enseña lo que se va a guardar: la superficie de frente, sin la perspectiva, con la luz pareja y el
// detalle afinado. Se dispara y la textura queda en la biblioteca (texturas.js), lista para CLON y
// ESTUDIO; la foto cae al carrete como cualquier otra.
//
// Cómo, en cuatro pasos (lo mismo que hace una app de escanear documentos, aplicado a texturas):
//
//   1 · LA ZONA. En una copia chica del cuadro (192 de lado largo, en un hilo aparte) se buscan los
//       bordes rectos con una transformada de Hough guiada por la dirección del borde, y de las rectas
//       se arma el cuadrilátero que mejor respaldan sus cuatro lados (un recorte de tela sobre la mesa,
//       una hoja, una loseta). Si no hay ninguno —la textura llena el cuadro, como una pared—, la zona
//       es el cuadro entero. La zona se sigue con suavidad de un cuadro al otro (no tiembla).
//   2 · DE FRENTE. Con las cuatro esquinas sale la homografía que lleva el cuadrilátero a un
//       rectángulo, y la proporción real de ese rectángulo (que la perspectiva esconde) se calcula con la
//       distancia focal que se deduce de las propias esquinas (o la de un teléfono típico): la textura
//       queda a una sola escala en todo el recorte, sin estirarse.
//   3 · LUZ PAREJA (campo plano). La luz de un cuarto cae más de un lado y el teléfono deja su sombra:
//       se mide la luz de la superficie en una rejilla de 24 × 24, se suaviza y se divide (canal por
//       canal: también un tinte que cambia de un lado a otro). La ganancia tiene tope (×0,55 a ×1,8):
//       una mancha de verdad oscura no se convierte en ruido. Luego se afina el detalle (máscara de
//       enfoque de un punto).
//   4 · LA TESELA. Del recorte se arma una versión que se repite sin costura: se busca el periodo de la
//       textura (el corrimiento con el que su borde derecho mejor continúa al izquierdo), y en esa franja
//       se corta por el camino donde las dos copias más se parecen (programación dinámica, como en la
//       síntesis por parches), con un fundido de dos puntos. La costura se mide: el salto en el borde de
//       la tesela contra el salto típico entre dos puntos vecinos del interior.
//
// El visor (variante PLANA): la superficie enderezada a pantalla completa y, en una esquina, la mirilla
// con lo que ve la cámara y la zona que encontró. CONTINUA: la misma superficie ya repetida (con un
// fundido en el sombreador, para que vaya en vivo; la tesela que se guarda usa el corte bueno).
// Sin gráfica (WebGL) devuelve false y la cámara cae a AUTO 03, como las demás.
//
//   renderEscaner(fuente, w, h, ctx, espejo, variante, opciones)    la cámara (opciones.luz, .detalle)
//   flipEscaner.escanear(imagen)   → { rect, tesela, quad, aspecto, costura, rasgos }   un disparo entero
//   flipEscaner.detectar(rgba, w, h) · .tesela(rgba, w, h) · .costura(rgba, w, h) · .state() · .release()
(function () {
  'use strict';
  const DET_LONG = 192, GRID = 24, GAIN_MIN = 0.55, GAIN_MAX = 1.8, LIB_LONG = 1280, PREVIEW_CAP = 900, PHOTO_CAP = 2560;
  const TILE_OV = 0.16, LIVE_OV = 0.14;
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

  // ══ 1 · LA ZONA ════════════════════════════════════════════════════════════
  // Autocontenida (sin nada de fuera): se manda tal cual al hilo aparte. px: RGBA de w × h. Devuelve
  // { quad: [x0,y0, x1,y1, x2,y2, x3,y3] en fracciones del cuadro (arriba izq., arriba der., abajo der.,
  //   abajo izq.) o null, score, lines }.
  function detectarQuad(px, w, h) {
    const n = w * h, R = new Float32Array(n), Gc = new Float32Array(n), B = new Float32Array(n);
    for (let i = 0; i < n; i++) { R[i] = px[i * 4]; Gc[i] = px[i * 4 + 1]; B[i] = px[i * 4 + 2]; }
    const tmp = new Float32Array(n);
    const blur = c => {                                  // [1 2 1]/4 en x y en y, dos veces (σ ≈ 1)
      for (let k = 0; k < 2; k++) {
        for (let y = 0; y < h; y++) { const o = y * w; for (let x = 0; x < w; x++) { const l = x ? c[o + x - 1] : c[o + x], r = x < w - 1 ? c[o + x + 1] : c[o + x]; tmp[o + x] = (l + 2 * c[o + x] + r) * 0.25; } }
        for (let y = 0; y < h; y++) { const o = y * w, u = y ? o - w : o, d = y < h - 1 ? o + w : o; for (let x = 0; x < w; x++) c[o + x] = (tmp[u + x] + 2 * tmp[o + x] + tmp[d + x]) * 0.25; }
      }
    };
    blur(R); blur(Gc); blur(B);
    // Borde de color: en cada punto, el canal que más cambia (un borde de puro color también cuenta).
    const gx = new Float32Array(n), gy = new Float32Array(n), mag = new Float32Array(n);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      let best = 0, bx = 0, by = 0;
      for (const c of [R, Gc, B]) {
        const sx = (c[i - w + 1] + 2 * c[i + 1] + c[i + w + 1]) - (c[i - w - 1] + 2 * c[i - 1] + c[i + w - 1]);
        const sy = (c[i + w - 1] + 2 * c[i + w] + c[i + w + 1]) - (c[i - w - 1] + 2 * c[i - w] + c[i - w + 1]);
        const m = sx * sx + sy * sy;
        if (m > best) { best = m; bx = sx; by = sy; }
      }
      gx[i] = bx; gy[i] = by; mag[i] = Math.sqrt(best) * 0.25;
    }
    // Umbral: lo más fuerte del cuadro (el 18 % de arriba), y nunca por debajo de un borde visible.
    const hist = new Uint32Array(256);
    for (let i = 0; i < n; i++) hist[Math.min(255, mag[i] | 0)]++;
    let acc = 0, top = 255;
    for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= n * 0.18) { top = v; break; } }
    const T = Math.max(10, top);
    // La «energía de textura»: cuánto borde hay alrededor de cada punto (el borde emborronado). Dentro
    // de una madera o una tela es pareja aunque haya rayas; en el filo entre la superficie y la mesa
    // salta. Su propio borde (ex, ey) encuentra el filo de una textura sobre un fondo liso aunque el
    // filo sea oscuro contra oscuro, y no ve las rayas de la textura.
    const E = Float32Array.from(mag);
    for (let k = 0; k < 3; k++) {
      for (let y = 0; y < h; y++) { const o = y * w; for (let x = 0; x < w; x++) { let s = 0, c = 0; for (let d = -2; d <= 2; d++) { const xx = x + d; if (xx < 0 || xx >= w) continue; s += E[o + xx]; c++; } tmp[o + x] = s / c; } }
      for (let y = 0; y < h; y++) { const o = y * w; for (let x = 0; x < w; x++) { let s = 0, c = 0; for (let d = -2; d <= 2; d++) { const yy = y + d; if (yy < 0 || yy >= h) continue; s += tmp[yy * w + x]; c++; } E[o + x] = s / c; } }
    }
    const ex = new Float32Array(n), ey = new Float32Array(n), em = new Float32Array(n);
    let emTop = 0;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      ex[i] = (E[i - w + 1] + 2 * E[i + 1] + E[i + w + 1]) - (E[i - w - 1] + 2 * E[i - 1] + E[i + w - 1]);
      ey[i] = (E[i + w - 1] + 2 * E[i + w] + E[i + w + 1]) - (E[i - w - 1] + 2 * E[i - w] + E[i - w + 1]);
      em[i] = Math.hypot(ex[i], ey[i]) * 0.25;
      if (em[i] > emTop) emTop = em[i];
    }
    // (se lleva a la escala del borde de luz: su máximo pesa como un borde fuerte)
    const TE = Math.max(1.5, emTop * 0.25), kE = T * 1.6 / Math.max(1e-3, emTop);
    // Dos vueltas: primero solo con los bordes de luz (son los más precisos); si así no sale una
    // superficie, otra vez sumando los bordes de textura.
    function search(useE) {
      // Hough: cada punto de borde vota solo en los ángulos cercanos a la dirección de su borde (de luz y de textura).
      const NT = 180, cx = w / 2, cy = h / 2, D = Math.ceil(Math.hypot(w, h) / 2) + 2, NR = 2 * D + 1;
      const H = new Float32Array(NT * NR), COS = new Float32Array(NT), SIN = new Float32Array(NT);
      for (let t = 0; t < NT; t++) { COS[t] = Math.cos(t * Math.PI / NT); SIN[t] = Math.sin(t * Math.PI / NT); }
      let edges = 0;
      const vote = (x, y, ax, ay, m) => {
        let phi = Math.atan2(ay, ax); if (phi < 0) phi += Math.PI;
        const t0 = Math.round(phi * NT / Math.PI);
        for (let dt = -3; dt <= 3; dt++) {
          const t = (t0 + dt + NT) % NT, rho = (x - cx) * COS[t] + (y - cy) * SIN[t];
          H[t * NR + Math.round(rho) + D] += m * (dt === 0 ? 1 : dt === 1 || dt === -1 ? 0.85 : 0.6);
        }
      };
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (mag[i] >= T) { edges++; vote(x, y, gx[i], gy[i], mag[i]); }
        if (useE && em[i] >= TE) vote(x, y, ex[i], ey[i], em[i] * kE);
      }
      if (edges < 40) return { quad: null, score: 0, lines: 0 };
      // Picos (máximos locales), los más fuertes primero; dos rectas casi iguales cuentan como una.
      const peaks = [];
      for (let t = 0; t < NT; t++) for (let r = 2; r < NR - 2; r++) {
        const v = H[t * NR + r];
        if (v <= 0) continue;
        let top = true;
        for (let dt = -2; dt <= 2 && top; dt++) { const tt = t + dt; if (tt < 0 || tt >= NT) continue; for (let dr = -2; dr <= 2; dr++) { if ((dt || dr) && H[tt * NR + r + dr] > v) { top = false; break; } } }
        if (top) peaks.push([v, t, r - D]);
      }
      peaks.sort((a, b) => b[0] - a[0]);
      const short = Math.min(w, h), minVotes = Math.max(peaks.length ? peaks[0][0] * 0.06 : 0, T * short * 0.07);
      // (con tope por dirección: en una madera o un tejido las rayas de la propia textura, todas hacia el
      //  mismo lado, se comerían los huecos, y los bordes de través de la superficie no entrarían)
      const lines = [], perDir = new Uint8Array(6);
      for (const [v, t, rho] of peaks) {
        if (v < minVotes) break;
        const th = t * Math.PI / NT, dir = Math.min(5, Math.floor(((t + 15) % NT) / 30));
        if (perDir[dir] >= 6) continue;
        let dup = false;
        for (const L of lines) {
          let dth = Math.abs(th - L.th), drho = Math.abs(rho - L.rho);
          if (dth > Math.PI / 2) { dth = Math.PI - dth; drho = Math.abs(rho + L.rho); }
          if (dth < 0.09 && drho < short * 0.05) { dup = true; break; }
        }
        if (dup) continue;
        lines.push({ th, rho, c: Math.cos(th), s: Math.sin(th), v });
        perDir[dir]++;
        if (lines.length >= 20) break;
      }
      if (lines.length < 4) return { quad: null, score: 0, lines: lines.length };
      // Parejas de rectas «opuestas» (casi paralelas, bien separadas).
      const angd = (a, b) => { let d = Math.abs(a - b) % Math.PI; return d > Math.PI / 2 ? Math.PI - d : d; };
      const pairs = [];
      for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
        const a = lines[i], b = lines[j];
        if (angd(a.th, b.th) > 0.52) continue;
        const flip = Math.abs(a.th - b.th) > Math.PI / 2, gap = Math.abs(a.rho - (flip ? -b.rho : b.rho));
        if (gap < short * 0.16) continue;
        let mean = (a.th + (flip ? (b.th > a.th ? b.th - Math.PI : b.th + Math.PI) : b.th)) / 2;
        mean = ((mean % Math.PI) + Math.PI) % Math.PI;
        pairs.push({ a, b, th: mean });
      }
      const cross = (p, q) => {
        const det = p.c * q.s - p.s * q.c;
        if (Math.abs(det) < 1e-6) return null;
        return [(p.rho * q.s - q.rho * p.s) / det + cx, (p.c * q.rho - q.c * p.rho) / det + cy];
      };
      // Qué tan respaldado está un lado: puntos a lo largo con un borde fuerte y en su dirección.
      const support = (x0, y0, x1, y1) => {
        const len = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / len, ny = (x1 - x0) / len, K = Math.max(16, Math.round(len / 2));
        let hits = 0;
        for (let k = 0; k < K; k++) {
          const f = 0.08 + 0.84 * (k + 0.5) / K, qx = x0 + (x1 - x0) * f, qy = y0 + (y1 - y0) * f;
          // (un borde de luz en su sitio cuenta entero; uno de textura —más ancho, emborronado— cuenta 0,6:
          //  así una recta de luz bien puesta gana a una de textura que pasa más o menos por ahí)
          let got = 0;
          for (const d of [0, -1, 1, -2, 2]) {
            const X = Math.round(qx + nx * d), Y = Math.round(qy + ny * d);
            if (X < 1 || Y < 1 || X >= w - 1 || Y >= h - 1) continue;
            const i = Y * w + X;
            if (mag[i] >= T * 0.7 && Math.abs(gx[i] * nx + gy[i] * ny) / (Math.hypot(gx[i], gy[i]) || 1) > 0.86) { got = 1; break; }
            if (useE && !got && Math.abs(d) <= 1 && em[i] >= TE && Math.abs(ex[i] * nx + ey[i] * ny) / (Math.hypot(ex[i], ey[i]) || 1) > 0.9) got = 0.6;
          }
          hits += got;
        }
        return hits / K;
      };
      // Qué tan distintos son los dos lados de un lado: la energía de textura y el color, en franjas de 4 a
      // 10 puntos hacia dentro y hacia fuera. Una raya de la propia textura tiene lo mismo a los dos lados;
      // el filo de la superficie, no. (n apunta hacia dentro: las esquinas van en el sentido del reloj)
      const sample = (c, x, y) => { const X = Math.max(0, Math.min(w - 1, Math.round(x))), Y = Math.max(0, Math.min(h - 1, Math.round(y))); return c[Y * w + X]; };
      const region = (x0, y0, x1, y1) => {
        const len = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / len, ny = (x1 - x0) / len;
        let ei = 0, eo = 0, dc = 0, cnt = 0;
        for (let k = 0; k < 20; k++) {
          const f = 0.15 + 0.7 * (k + 0.5) / 20, qx = x0 + (x1 - x0) * f, qy = y0 + (y1 - y0) * f;
          let ri = 0, gi = 0, bi = 0, ro = 0, go = 0, bo = 0;
          for (const d of [4, 6, 8, 10]) {
            ei += sample(E, qx + nx * d, qy + ny * d); eo += sample(E, qx - nx * d, qy - ny * d);
            ri += sample(R, qx + nx * d, qy + ny * d); gi += sample(Gc, qx + nx * d, qy + ny * d); bi += sample(B, qx + nx * d, qy + ny * d);
            ro += sample(R, qx - nx * d, qy - ny * d); go += sample(Gc, qx - nx * d, qy - ny * d); bo += sample(B, qx - nx * d, qy - ny * d);
          }
          dc += (Math.abs(ri - ro) + Math.abs(gi - go) + Math.abs(bi - bo)) / 12; cnt++;
        }
        return Math.max(Math.abs(ei - eo) / (ei + eo + 1e-3 + cnt * 4 * 2), (dc / cnt) / 40);
      };
      let best = null;
      for (let i = 0; i < pairs.length; i++) for (let j = i + 1; j < pairs.length; j++) {
        const P = pairs[i], Q = pairs[j];
        if (angd(P.th, Q.th) < 0.6) continue;
        if (P.a === Q.a || P.a === Q.b || P.b === Q.a || P.b === Q.b) continue;
        const cs = [cross(P.a, Q.a), cross(P.a, Q.b), cross(P.b, Q.b), cross(P.b, Q.a)];
        if (cs.some(c => !c)) continue;
        if (cs.some(([x, y]) => x < -0.03 * w || x > 1.03 * w || y < -0.03 * h || y > 1.03 * h)) continue;
        // en orden de giro alrededor del centro, empezando por la esquina de arriba a la izquierda
        const mx = (cs[0][0] + cs[1][0] + cs[2][0] + cs[3][0]) / 4, my = (cs[0][1] + cs[1][1] + cs[2][1] + cs[3][1]) / 4;
        cs.sort((p, q) => Math.atan2(p[1] - my, p[0] - mx) - Math.atan2(q[1] - my, q[0] - mx));
        let tl = 0;
        for (let k = 1; k < 4; k++) if (cs[k][0] + cs[k][1] < cs[tl][0] + cs[tl][1]) tl = k;
        const q = [0, 1, 2, 3].map(k => cs[(tl + k) % 4]);
        // convexo, de área suficiente, sin ángulos imposibles ni lados mínimos
        let area = 0, convex = true, sign = 0, angOk = true, sideOk = true;
        for (let k = 0; k < 4; k++) {
          const p0 = q[k], p1 = q[(k + 1) % 4], p2 = q[(k + 2) % 4];
          area += p0[0] * p1[1] - p1[0] * p0[1];
          const ax = p1[0] - p0[0], ay = p1[1] - p0[1], bx = p2[0] - p1[0], by = p2[1] - p1[1], z = ax * by - ay * bx;
          if (sign === 0) sign = Math.sign(z); else if (Math.sign(z) !== sign) convex = false;
          const cosT = -(ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by) || 1);
          if (cosT > 0.87 || cosT < -0.87) angOk = false;            // entre 30° y 150°
          if (Math.hypot(ax, ay) < short * 0.14) sideOk = false;
        }
        area = Math.abs(area) / 2;
        if (!convex || !angOk || !sideOk || area < w * h * 0.08) continue;
        const sup = [0, 1, 2, 3].map(k => support(q[k][0], q[k][1], q[(k + 1) % 4][0], q[(k + 1) % 4][1]));
        const mean = (sup[0] + sup[1] + sup[2] + sup[3]) / 4, min = Math.min(...sup);
        if (min < 0.32 || mean < 0.5) continue;
        const reg = [0, 1, 2, 3].map(k => region(q[k][0], q[k][1], q[(k + 1) % 4][0], q[(k + 1) % 4][1])), regMin = Math.min(...reg);
        if (regMin < 0.25) continue;
        const score = mean * Math.sqrt(min) * (0.72 + 0.28 * Math.min(1, Math.sqrt(area / (w * h) / 0.5))) * (0.4 + 0.6 * Math.min(1, regMin / 0.35));
        if (!best || score > best.score) best = { score, q, sup, reg };
      }
      if (!best) return { quad: null, score: 0, lines: lines.length };
      const out = [];
      for (const [x, y] of best.q) out.push(Math.min(1, Math.max(0, x / w)), Math.min(1, Math.max(0, y / h)));
      return { quad: out, score: +best.score.toFixed(3), lines: lines.length, sup: best.sup.map(v => +v.toFixed(2)), reg: best.reg.map(v => +v.toFixed(2)), textura: useE };
    }
    const first = search(false);
    if (first.quad) return first;
    const second = search(true);
    return second.quad ? second : first;
  }

  // Afinar las esquinas en una imagen más grande (la de la foto): cada lado se vuelve a medir punto por
  // punto —el máximo del borde a lo largo de su perpendicular, con precisión de fracción de punto— y se
  // ajusta una recta por mínimos cuadrados (dos vueltas, sin los puntos que se apartan). Las esquinas
  // salen de cruzar las rectas. Si algo se mueve demasiado, se queda la zona de antes.
  function refinar(px, w, h, quad) {
    const n = w * h, L = new Float32Array(n), T = new Float32Array(n);
    for (let i = 0; i < n; i++) L[i] = px[i * 4] * 0.299 + px[i * 4 + 1] * 0.587 + px[i * 4 + 2] * 0.114;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; T[i] = (L[i - (x > 0 ? 1 : 0)] + 2 * L[i] + L[i + (x < w - 1 ? 1 : 0)]) * 0.25; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; L[i] = (T[i - (y > 0 ? w : 0)] + 2 * T[i] + T[i + (y < h - 1 ? w : 0)]) * 0.25; }
    const at = (x, y) => { const X = Math.max(0, Math.min(w - 2, x)), Y = Math.max(0, Math.min(h - 2, y)), x0 = X | 0, y0 = Y | 0, fx = X - x0, fy = Y - y0, i = y0 * w + x0; return L[i] * (1 - fx) * (1 - fy) + L[i + 1] * fx * (1 - fy) + L[i + w] * (1 - fx) * fy + L[i + w + 1] * fx * fy; };
    const P = [0, 1, 2, 3].map(k => [quad[k * 2] * w, quad[k * 2 + 1] * h]), short = Math.min(w, h), R = Math.max(4, Math.round(short * 0.016));
    const lines = [];
    // (el borde de una superficie separa dos zonas: se busca con un escalón de cajas de 4 puntos, que
    //  responde a «un lado más claro que el otro» y casi nada a una raya fina de la propia textura; y con
    //  el mismo signo en todo el lado: de dentro hacia fuera, la luz cambia siempre igual)
    const box = (qx, qy, nx, ny, from, to) => { let s = 0; for (let t = from; t <= to; t++) s += at(qx + nx * t, qy + ny * t); return s / (to - from + 1); };
    for (let k = 0; k < 4; k++) {
      const [x0, y0] = P[k], [x1, y1] = P[(k + 1) % 4], len = Math.hypot(x1 - x0, y1 - y0), nx = -(y1 - y0) / len, ny = (x1 - x0) / len;
      let sgn = 0;
      for (let m = 0; m < 16; m++) { const f = 0.1 + 0.8 * (m + 0.5) / 16, qx = x0 + (x1 - x0) * f, qy = y0 + (y1 - y0) * f; sgn += box(qx, qy, nx, ny, 2, 10) - box(qx, qy, nx, ny, -10, -2); }
      sgn = sgn >= 0 ? 1 : -1;
      const pts = [];
      for (let m = 0; m < 48; m++) {
        const f = 0.1 + 0.8 * (m + 0.5) / 48, qx = x0 + (x1 - x0) * f, qy = y0 + (y1 - y0) * f;
        const g = d => sgn * (box(qx, qy, nx, ny, d + 1, d + 4) - box(qx, qy, nx, ny, d - 4, d - 1));
        let best = 0, bd = 0;
        for (let d = -R; d <= R; d++) { const v = g(d); if (v > best) { best = v; bd = d; } }
        if (best < 6) continue;
        const a = g(bd - 1), c = g(bd + 1), den = a - 2 * best + c, off = den < 0 ? 0.5 * (a - c) / den : 0;
        const d = bd + Math.max(-0.5, Math.min(0.5, off));
        pts.push([qx + nx * d, qy + ny * d]);
      }
      // (un lado que no se deja medir —un filo oscuro contra una mesa oscura— se queda como venía)
      const coarse = { mx: (x0 + x1) / 2, my: (y0 + y1) / 2, dx: (x1 - x0) / len, dy: (y1 - y0) / len, coarse: true };
      if (pts.length < 12) { lines.push(coarse); continue; }
      // recta por mínimos cuadrados (componentes principales), dos vueltas
      let use = pts, line = null;
      for (let it = 0; it < 2; it++) {
        let mx = 0, my = 0; for (const [x, y] of use) { mx += x; my += y; } mx /= use.length; my /= use.length;
        let sxx = 0, sxy = 0, syy = 0; for (const [x, y] of use) { sxx += (x - mx) * (x - mx); sxy += (x - mx) * (y - my); syy += (y - my) * (y - my); }
        const th = 0.5 * Math.atan2(2 * sxy, sxx - syy), dx = Math.cos(th), dy = Math.sin(th);
        line = { mx, my, dx, dy };
        const dist = ([x, y]) => Math.abs(-(x - mx) * dy + (y - my) * dx);
        const keep = use.filter(p => dist(p) < 1.5);
        if (keep.length < 10) break;
        use = keep;
      }
      // (si la recta medida se aparta de la de antes más de un 3 % en sus extremos, se fió de otra raya)
      const off = ([x, y]) => Math.abs(-(x - line.mx) * line.dy + (y - line.my) * line.dx);
      lines.push(use.length < 0.4 * pts.length || Math.max(off(P[k]), off(P[(k + 1) % 4])) > short * 0.03 ? coarse : line);
    }
    if (lines.every(l => l.coarse)) return null;
    const out = [];
    for (let k = 0; k < 4; k++) {
      const a = lines[(k + 3) % 4], b = lines[k], det = a.dx * b.dy - a.dy * b.dx;
      if (Math.abs(det) < 1e-6) return null;
      const t = ((b.mx - a.mx) * b.dy - (b.my - a.my) * b.dx) / det, x = a.mx + a.dx * t, y = a.my + a.dy * t;
      if (Math.hypot(x - P[k][0], y - P[k][1]) > short * 0.05) return null;
      out.push(x / w, y / h);
    }
    return out;
  }

  // El hilo aparte (sin archivo propio: se arma desde el texto de la función). Si no se puede, va aquí.
  const W = { worker: null, busy: false, failed: false, onDone: null };
  function workerReady() {
    if (W.worker || W.failed) return !!W.worker;
    try {
      const code = 'const detectarQuad = ' + detectarQuad.toString() + ';\nself.onmessage = e => { const d = e.data; const t0 = performance.now(); const r = detectarQuad(d.px, d.w, d.h); r.ms = performance.now() - t0; r.seq = d.seq; self.postMessage(r); };';
      const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
      W.worker = new Worker(url);
      URL.revokeObjectURL(url);
      W.worker.onmessage = e => { W.busy = false; if (W.onDone) W.onDone(e.data); };
      W.worker.onerror = () => { W.failed = true; W.busy = false; try { W.worker.terminate(); } catch (_) {} W.worker = null; };
    } catch (_) { W.failed = true; W.worker = null; }
    return !!W.worker;
  }

  // ══ 2 · DE FRENTE ══════════════════════════════════════════════════════════
  // La homografía del cuadrado unidad al cuadrilátero q (en las unidades que traiga q).
  // x = (a u + b v + c) / (g u + h v + 1), y = (d u + e v + f) / (g u + h v + 1).
  function squareToQuad(q) {
    const [x0, y0, x1, y1, x2, y2, x3, y3] = q;
    const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
    if (Math.abs(dx3) < 1e-9 && Math.abs(dy3) < 1e-9) return [x1 - x0, x3 - x0, x0, y1 - y0, y3 - y0, y0, 0, 0];
    const den = dx1 * dy2 - dx2 * dy1, g = (dx3 * dy2 - dx2 * dy3) / den, hh = (dx1 * dy3 - dx3 * dy1) / den;
    return [x1 - x0 + g * x1, x3 - x0 + hh * x3, x0, y1 - y0 + g * y1, y3 - y0 + hh * y3, y0, g, hh];
  }
  const mapH = (H, u, v) => { const z = H[6] * u + H[7] * v + 1; return [(H[0] * u + H[1] * v + H[2]) / z, (H[3] * u + H[4] * v + H[5]) / z]; };
  // La proporción real (ancho / alto) del rectángulo que se ve como q (en puntos de una imagen de
  // iw × ih, centro óptico en el medio). Con la focal que dan las esquinas si es creíble; si no (los
  // lados casi paralelos no la dicen), la de un teléfono: 0,8 del lado largo.
  function aspectOf(q, iw, ih) {
    const P = k => [q[k * 2] - iw / 2, q[k * 2 + 1] - ih / 2, 1];
    const m1 = P(0), m2 = P(1), m4 = P(2), m3 = P(3);
    const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const c14 = crs(m1, m4), k2 = dot(c14, m3) / dot(crs(m2, m4), m3), k3 = dot(c14, m2) / dot(crs(m3, m4), m2);
    const n2 = [k2 * m2[0] - m1[0], k2 * m2[1] - m1[1], k2 * m2[2] - m1[2]], n3 = [k3 * m3[0] - m1[0], k3 * m3[1] - m1[1], k3 * m3[2] - m1[2]];
    const long = Math.max(iw, ih);
    let f = 0.8 * long, from = 'tipica';
    const zz = n2[2] * n3[2];
    if (Math.abs(zz) > 1e-9) {
      const f2 = -(n2[0] * n3[0] + n2[1] * n3[1]) / zz;
      if (f2 > 0) { const fe = Math.sqrt(f2); if (fe > 0.45 * long && fe < 1.8 * long) { f = fe; from = 'esquinas'; } }
    }
    const num = (n2[0] * n2[0] + n2[1] * n2[1]) / (f * f) + n2[2] * n2[2], den = (n3[0] * n3[0] + n3[1] * n3[1]) / (f * f) + n3[2] * n3[2];
    const a = Math.sqrt(num / den);
    return { aspect: Number.isFinite(a) && a > 0.1 && a < 10 ? a : 1, f: Math.round(f), from };
  }
  // El cuadrilátero de toda la zona visible (sin un borde de un 3 %): cuando no hay una superficie recortada.
  const FULL = [0.03, 0.03, 0.97, 0.03, 0.97, 0.97, 0.03, 0.97];
  // Una superficie recortada se toma un 2,5 % por dentro de sus bordes (como hace un escáner): el borde
  // mismo trae la mesa de alrededor, y en la tesela sería una raya.
  const INSET = 0.025;
  function inset(quad, m) {
    const H = squareToQuad(quad), out = [];
    for (const [u, v] of [[m, m], [1 - m, m], [1 - m, 1 - m], [m, 1 - m]]) out.push(...mapH(H, u, v));
    return out;
  }

  // ══ 3 · LUZ PAREJA ═════════════════════════════════════════════════════════
  // De la imagen chica (RGBA dw × dh, la zona visible) y el cuadrilátero (fracciones), la ganancia de
  // cada nodo de una rejilla GRID × GRID sobre el rectángulo: media / luz local, con tope. RGB intercalado.
  function gainsOf(px, dw, dh, quad) {
    const Hq = squareToQuad(quad.map((v, i) => v * (i % 2 ? dh : dw))), cell = new Float32Array(GRID * GRID * 3);
    const S = 3;
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
        const [x, y] = mapH(Hq, (i + (sx + 0.5) / S) / GRID, (j + (sy + 0.5) / S) / GRID);
        const X = clamp(Math.round(x), 0, dw - 1), Y = clamp(Math.round(y), 0, dh - 1), o = (Y * dw + X) * 4;
        r += px[o]; g += px[o + 1]; b += px[o + 2];
      }
      const o = (j * GRID + i) * 3; cell[o] = r / (S * S); cell[o + 1] = g / (S * S); cell[o + 2] = b / (S * S);
    }
    // luz = la rejilla suavizada (gaussiana de 1,8 celdas —un 7,5 % del lado—, normalizada en los bordes):
    // lo que cambia más despacio que eso es luz; lo que se repite más seguido (la veta, el tejido), textura
    const sig = 1.8, K = 6, ker = [];
    for (let k = -K; k <= K; k++) ker.push(Math.exp(-k * k / (2 * sig * sig)));
    const pass = (from, dx, dy) => {
      const out = new Float32Array(from.length);
      for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
        let r = 0, g = 0, b = 0, wsum = 0;
        for (let k = -K; k <= K; k++) {
          const ii = i + k * dx, jj = j + k * dy;
          if (ii < 0 || jj < 0 || ii >= GRID || jj >= GRID) continue;
          const wk = ker[k + K], o = (jj * GRID + ii) * 3;
          r += from[o] * wk; g += from[o + 1] * wk; b += from[o + 2] * wk; wsum += wk;
        }
        const o = (j * GRID + i) * 3; out[o] = r / wsum; out[o + 1] = g / wsum; out[o + 2] = b / wsum;
      }
      return out;
    };
    const light = pass(pass(cell, 1, 0), 0, 1), mean = [0, 0, 0];
    for (let k = 0; k < GRID * GRID; k++) for (let c = 0; c < 3; c++) mean[c] += light[k * 3 + c];
    for (let c = 0; c < 3; c++) mean[c] /= GRID * GRID;
    const gain = new Float32Array(GRID * GRID * 3);
    for (let k = 0; k < GRID * GRID; k++) for (let c = 0; c < 3; c++) gain[k * 3 + c] = clamp(mean[c] / Math.max(4, light[k * 3 + c]), GAIN_MIN, GAIN_MAX);
    return gain;
  }

  // Segunda pasada, ya en el recorte (al disparar, en la CPU): la misma idea a más resolución (rejilla
  // de 32, gaussiana de 1,5 celdas —un 4,7 % del lado—), con un tope más corto (×0,75 a ×1,33). Lo que la
  // primera dejó de una sombra chica se va; la veta y el tejido, que se repiten más seguido, se quedan.
  function aplanar(d, w, h) {
    const N2 = 32, cell = new Float32Array(N2 * N2 * 3), cnt = new Float32Array(N2 * N2);
    for (let y = 0; y < h; y++) { const cy = Math.min(N2 - 1, (y * N2 / h) | 0); for (let x = 0; x < w; x++) { const cx = Math.min(N2 - 1, (x * N2 / w) | 0), k = cy * N2 + cx, i = (y * w + x) * 4; cell[k * 3] += d[i]; cell[k * 3 + 1] += d[i + 1]; cell[k * 3 + 2] += d[i + 2]; cnt[k]++; } }
    for (let k = 0; k < N2 * N2; k++) for (let c = 0; c < 3; c++) cell[k * 3 + c] /= Math.max(1, cnt[k]);
    const sig = 1.5, K = 5, ker = [];
    for (let k = -K; k <= K; k++) ker.push(Math.exp(-k * k / (2 * sig * sig)));
    const pass = (from, dx, dy) => {
      const out = new Float32Array(from.length);
      for (let j = 0; j < N2; j++) for (let i = 0; i < N2; i++) {
        const acc = [0, 0, 0]; let ws = 0;
        for (let k = -K; k <= K; k++) { const ii = i + k * dx, jj = j + k * dy; if (ii < 0 || jj < 0 || ii >= N2 || jj >= N2) continue; const wk = ker[k + K], o = (jj * N2 + ii) * 3; acc[0] += from[o] * wk; acc[1] += from[o + 1] * wk; acc[2] += from[o + 2] * wk; ws += wk; }
        const o = (j * N2 + i) * 3; out[o] = acc[0] / ws; out[o + 1] = acc[1] / ws; out[o + 2] = acc[2] / ws;
      }
      return out;
    };
    const light = pass(pass(cell, 1, 0), 0, 1), mean = [0, 0, 0];
    for (let k = 0; k < N2 * N2; k++) for (let c = 0; c < 3; c++) mean[c] += light[k * 3 + c] / (N2 * N2);
    const gain = new Float32Array(N2 * N2 * 3);
    for (let k = 0; k < N2 * N2; k++) for (let c = 0; c < 3; c++) gain[k * 3 + c] = clamp(mean[c] / Math.max(4, light[k * 3 + c]), 0.75, 1.33);
    for (let y = 0; y < h; y++) {
      const gy = clamp((y + 0.5) * N2 / h - 0.5, 0, N2 - 1), y0 = Math.min(N2 - 2, gy | 0), fy = gy - y0;
      for (let x = 0; x < w; x++) {
        const gx = clamp((x + 0.5) * N2 / w - 0.5, 0, N2 - 1), x0 = Math.min(N2 - 2, gx | 0), fx = gx - x0, i = (y * w + x) * 4;
        for (let c = 0; c < 3; c++) {
          const a = gain[(y0 * N2 + x0) * 3 + c], b = gain[(y0 * N2 + x0 + 1) * 3 + c], e = gain[((y0 + 1) * N2 + x0) * 3 + c], f = gain[((y0 + 1) * N2 + x0 + 1) * 3 + c];
          d[i + c] = d[i + c] * ((a * (1 - fx) + b * fx) * (1 - fy) + (e * (1 - fx) + f * fx) * fy);
        }
      }
    }
    return d;
  }

  // ══ 4 · LA TESELA ══════════════════════════════════════════════════════════
  // De un recorte RGBA (w × h) a una tesela continua: { data, w, h, ov:[x, y], periodo:[x, y] }.
  function tesela(src, w, h) {
    const lum = (d, i) => d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
    // El corrimiento S en [w − 2·ov0, w − ov0] con el que la franja de la derecha mejor sigue a la izquierda.
    const bestShift = (d, W, H, horiz, ov0) => {
      const step = Math.max(1, Math.round(Math.min(W, H) / 160)), len = horiz ? W : H;
      let best = len - ov0, bestE = Infinity;
      for (let S = len - 2 * ov0; S <= len - ov0; S++) {
        let e = 0, cnt = 0;
        for (let a = 0; a < ov0; a += step) for (let b = 0; b < (horiz ? H : W); b += step) {
          const i = horiz ? (b * W + a) * 4 : (a * W + b) * 4, j = horiz ? (b * W + a + S) * 4 : ((a + S) * W + b) * 4;
          const dl = lum(d, i) - lum(d, j); e += dl * dl; cnt++;
        }
        e /= cnt;
        if (e < bestE * 0.995) { bestE = e; best = S; }             // (a igual error, el más largo: se guarda más textura)
      }
      return best;
    };
    // Una pasada: corta la franja [0, ov) de la dirección dada por el camino de menor diferencia entre
    // la copia corrida (A) y la propia (B). Devuelve la imagen de largo S en esa dirección.
    const wrap = (d, W, H, horiz) => {
      const ov0 = Math.max(6, Math.round(TILE_OV * Math.min(W, H)));
      const S = bestShift(d, W, H, horiz, ov0), ov = (horiz ? W : H) - S, other = horiz ? H : W;
      // e(a, b): a a lo largo de la franja (0..ov), b a lo largo del corte (0..other)
      const E = new Float32Array(ov * other), from = new Int8Array(ov * other);
      const err = (a, b) => {
        const i = horiz ? (b * W + a) * 4 : (a * W + b) * 4, j = horiz ? (b * W + a + S) * 4 : ((a + S) * W + b) * 4;
        const dr = d[i] - d[j], dg = d[i + 1] - d[j + 1], db = d[i + 2] - d[j + 2];
        return dr * dr + dg * dg + db * db;
      };
      const lo = 2, hi = ov - 3;                                      // (el corte nunca toca los extremos)
      const run = start => {
        for (let b = 0; b < other; b++) for (let a = 0; a < ov; a++) {
          const k = b * ov + a;
          if (a < lo || a > hi) { E[k] = Infinity; continue; }
          const e = err(a, b);
          if (b === 0) { E[k] = start == null ? e : (Math.abs(a - start) <= 1 ? e : Infinity); from[k] = 0; continue; }
          let m = E[k - ov], f = 0;
          if (a > lo && E[k - ov - 1] < m) { m = E[k - ov - 1]; f = -1; }
          if (a < hi && E[k - ov + 1] < m) { m = E[k - ov + 1]; f = 1; }
          E[k] = e + m; from[k] = f;
        }
        let a = lo, m = Infinity;
        const last = (other - 1) * ov;
        for (let x = lo; x <= hi; x++) { const v = E[last + x] + (start == null ? 0 : Math.abs(x - start) * 1e3); if (v < m) { m = v; a = x; } }
        const cut = new Int32Array(other);
        for (let b = other - 1; b >= 0; b--) { cut[b] = a; a += from[b * ov + a]; }
        return cut;
      };
      // (en la segunda vuelta el corte empieza donde acabó la primera: así cierra también en la esquina)
      const first = run(null), cut = run(first[other - 1]);
      const OW = horiz ? S : W, OH = horiz ? H : S, out = new Uint8ClampedArray(OW * OH * 4);
      for (let y = 0; y < OH; y++) for (let x = 0; x < OW; x++) {
        const a = horiz ? x : y, b = horiz ? y : x, o = (y * OW + x) * 4, own = (y * W + x) * 4;
        if (a >= ov) { out[o] = d[own]; out[o + 1] = d[own + 1]; out[o + 2] = d[own + 2]; out[o + 3] = 255; continue; }
        const far = horiz ? (y * W + x + S) * 4 : ((y + S) * W + x) * 4;
        // a la izquierda del corte, la copia corrida; a la derecha, la propia; dos puntos de fundido
        const t = clamp((a - cut[b] + 1.5) / 3, 0, 1);
        for (let c = 0; c < 3; c++) out[o + c] = d[far + c] * (1 - t) + d[own + c] * t;
        out[o + 3] = 255;
      }
      return { data: out, w: OW, h: OH, ov, S };
    };
    const a = wrap(src, w, h, true), b = wrap(a.data, a.w, a.h, false);
    return { data: b.data, w: b.w, h: b.h, ov: [a.ov, b.ov], periodo: [a.S, b.S] };
  }
  // La costura de una imagen repetida: el salto medio a través de su borde (derecho con izquierdo y de
  // abajo con arriba) dividido entre el salto medio entre vecinos del interior. 1 = no se nota.
  // También en franjas de 6 puntos (la costura «de bulto»: un cambio de luz o de tono de un lado al otro).
  function costura(d, w, h) {
    const L = (x, y) => { const i = (y * w + x) * 4; return d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114; };
    let edge = 0, inner = 0, ne = 0, ni = 0;
    for (let y = 0; y < h; y++) { edge += Math.abs(L(w - 1, y) - L(0, y)); ne++; for (let x = 0; x < w - 1; x += 7) { inner += Math.abs(L(x + 1, y) - L(x, y)); ni++; } }
    for (let x = 0; x < w; x++) { edge += Math.abs(L(x, h - 1) - L(x, 0)); ne++; for (let y = 0; y < h - 1; y += 7) { inner += Math.abs(L(x, y + 1) - L(x, y)); ni++; } }
    const band = (x0, horiz) => { let s = 0, c = 0; for (let k = 0; k < 6; k++) for (let t = 0; t < (horiz ? h : w); t += 2) { s += horiz ? L((x0 + k + w) % w, t) : L(t, (x0 + k + h) % h); c++; } return s / c; };
    let bandEdge = 0, bandIn = 0, nb = 0;
    for (const horiz of [true, false]) {
      const len = horiz ? w : h;
      bandEdge += Math.abs(band(-6, horiz) - band(0, horiz));
      for (let k = 1; k <= 6; k++) { const at = Math.round(len * k / 7); bandIn += Math.abs(band(at - 6, horiz) - band(at, horiz)); nb++; }
    }
    return { salto: +((edge / ne) / Math.max(1e-3, inner / ni)).toFixed(3), franja: +((bandEdge / 2) / Math.max(0.05, bandIn / nb)).toFixed(3), bordeL: +(edge / ne).toFixed(2), interiorL: +(inner / ni).toFixed(2) };
  }

  // ══ La gráfica ═════════════════════════════════════════════════════════════
  const VERT = 'attribute vec2 aPos; varying vec2 vUv; void main() { vUv = vec2(aPos.x * .5 + .5, .5 - aPos.y * .5); gl_Position = vec4(aPos, 0., 1.); }';
  const FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 vUv;
uniform sampler2D uSrc, uGain;
uniform mat3 uH;          // del rectángulo (0..1) a la fuente (0..1)
uniform vec2 uFit, uOff;  // qué parte del rectángulo enseña la salida
uniform vec2 uPx;         // un punto de la salida, en unidades del rectángulo
uniform vec2 uReps;       // CONTINUA: cuántas teselas caben
uniform float uFlat, uSharp, uMode, uMirror, uOv;
vec2 srcUv(vec2 r) { vec3 p = uH * vec3(r, 1.0); return p.xy / p.z; }
vec3 lit(vec2 r) {
  vec3 c = texture2D(uSrc, srcUv(r)).rgb;
  vec3 g = texture2D(uGain, r).rgb * 2.0;
  return c * mix(vec3(1.0), g, uFlat);
}
void main() {
  vec2 o = vec2(uMirror > 0.5 ? 1.0 - vUv.x : vUv.x, vUv.y);
  vec3 c;
  if (uMode < 0.5) {
    vec2 r = uOff + o * uFit;
    c = lit(r);
    if (uSharp > 0.0) {
      vec3 n = lit(r + vec2(uPx.x, 0.0)) + lit(r - vec2(uPx.x, 0.0)) + lit(r + vec2(0.0, uPx.y)) + lit(r - vec2(0.0, uPx.y));
      c += uSharp * (c - n * 0.25);
    }
  } else {
    // repetida: cada tesela cubre [0, 1 − ov] del rectángulo y su principio se funde con lo que sigue a su final
    vec2 t = fract(o * uReps) * (1.0 - uOv);
    vec2 a = clamp(t / uOv, 0.0, 1.0);
    vec2 f = t + (1.0 - uOv);
    vec3 own = mix(lit(vec2(f.x, t.y)), lit(t), a.x);
    vec3 far = mix(lit(f), lit(vec2(t.x, f.y)), a.x);
    c = mix(far, own, a.y);
  }
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;
  const G = { canvas: null, gl: null, prog: null, u: null, src: null, gain: null, failed: false, lost: 0 };
  function ensureGl() {
    if (G.gl && !G.gl.isContextLost()) return true;
    if (G.failed) return false;
    try {
      const canvas = G.canvas || document.createElement('canvas');
      if (!G.canvas) {
        canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); G.lost++; G.gl = null; }, false);
        G.canvas = canvas;
      }
      const gl = canvas.getContext('webgl', { premultipliedAlpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false }) || canvas.getContext('experimental-webgl');
      if (!gl) { G.failed = true; return false; }
      const sh = (type, text) => { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
      const prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
      gl.bindAttribLocation(prog, 0, 'aPos');
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
      gl.useProgram(prog);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      const tex = unit => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
      G.src = tex(0); G.gain = tex(1);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      const u = {};
      for (const name of ['uSrc', 'uGain', 'uH', 'uFit', 'uOff', 'uPx', 'uReps', 'uFlat', 'uSharp', 'uMode', 'uMirror', 'uOv']) u[name] = gl.getUniformLocation(prog, name);
      gl.uniform1i(u.uSrc, 0); gl.uniform1i(u.uGain, 1);
      Object.assign(G, { gl, prog, u, gainKey: null });
      return true;
    } catch (error) { console.warn('ESCÁNER: sin gráfica', error); G.failed = true; G.gl = null; return false; }
  }
  function release() {
    const gl = G.gl;
    if (gl) { const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); }
    G.gl = null; G.canvas = null; G.gainKey = null;
    if (W.worker) { try { W.worker.terminate(); } catch (_) {} W.worker = null; W.busy = false; }
  }
  const gainBytes = new Uint8Array(GRID * GRID * 4);
  function uploadGain(gain) {
    const gl = G.gl;
    if (G.gainKey === gain) return;
    for (let k = 0; k < GRID * GRID; k++) { for (let c = 0; c < 3; c++) gainBytes[k * 4 + c] = Math.round(clamp(gain[k * 3 + c] / 2, 0, 1) * 255); gainBytes[k * 4 + 3] = 255; }
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, G.gain);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, GRID, GRID, 0, gl.RGBA, gl.UNSIGNED_BYTE, gainBytes);
    G.gainKey = gain;
  }
  const FLAT_GAIN = (() => { const g = new Float32Array(GRID * GRID * 3); g.fill(1); return g; })();
  // Pinta en el lienzo de la gráfica (w × h) el rectángulo enderezado. o: { quad (fracciones de la zona
  // visible), crop [sx, sy, sw, sh] en puntos de la fuente, aspect, gain, flat, sharp, mode, mirror, fit }.
  function drawRect(source, srcW, srcH, w, h, o) {
    const gl = G.gl, u = G.u;
    if (G.canvas.width !== w || G.canvas.height !== h) { G.canvas.width = w; G.canvas.height = h; }
    gl.useProgram(G.prog);
    gl.viewport(0, 0, w, h);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, G.src);
    if (o.upload !== false) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    uploadGain(o.gain || FLAT_GAIN);
    const [sx, sy, sw, sh] = o.crop, q = o.quad;
    const Hs = squareToQuad(q.map((v, i) => i % 2 ? (sy + v * sh) / srcH : (sx + v * sw) / srcW));
    // (mat3 en columnas: (a, d, g), (b, e, h), (c, f, 1))
    gl.uniformMatrix3fv(u.uH, false, new Float32Array([Hs[0], Hs[3], Hs[6], Hs[1], Hs[4], Hs[7], Hs[2], Hs[5], 1]));
    const fit = o.fit || [1, 1], off = [(1 - fit[0]) / 2, (1 - fit[1]) / 2];
    gl.uniform2f(u.uFit, fit[0], fit[1]); gl.uniform2f(u.uOff, off[0], off[1]);
    gl.uniform2f(u.uPx, fit[0] / w, fit[1] / h);
    gl.uniform2f(u.uReps, o.reps ? o.reps[0] : 1, o.reps ? o.reps[1] : 1);
    gl.uniform1f(u.uFlat, o.flat == null ? 1 : o.flat);
    gl.uniform1f(u.uSharp, o.sharp || 0);
    gl.uniform1f(u.uMode, o.mode || 0);
    gl.uniform1f(u.uMirror, o.mirror ? 1 : 0);
    gl.uniform1f(u.uOv, LIVE_OV);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  // (cover) qué fracción del rectángulo (de proporción ar) cabe en una salida de proporción outA
  const coverFit = (ar, outA) => (ar > outA ? [outA / ar, 1] : [1, ar / outA]);

  // ══ La cámara ══════════════════════════════════════════════════════════════
  // Un estado por fuente (la cámara del visor, o la imagen que se le pase): la zona que se sigue.
  const states = new WeakMap();
  const S = { frame: 0, ms: 0, detMs: 0, dets: 0, found: false, own: null, saved: 0, lastSave: null, worker: false };
  const det = { canvas: null, ctx: null };
  function detImage(source, crop) {
    const [sx, sy, sw, sh] = crop, k = DET_LONG / Math.max(sw, sh), dw = Math.max(8, Math.round(sw * k)), dh = Math.max(8, Math.round(sh * k));
    if (!det.canvas) { det.canvas = document.createElement('canvas'); det.ctx = det.canvas.getContext('2d', { willReadFrequently: true }); }
    if (det.canvas.width !== dw || det.canvas.height !== dh) { det.canvas.width = dw; det.canvas.height = dh; }
    det.ctx.imageSmoothingEnabled = true; try { det.ctx.imageSmoothingQuality = 'medium'; } catch (_) {}
    det.ctx.drawImage(source, sx, sy, sw, sh, 0, 0, dw, dh);
    return { px: det.ctx.getImageData(0, 0, dw, dh).data, w: dw, h: dh };
  }
  // Las esquinas afinadas en la imagen grande (lado largo 1024 de la zona visible), o null.
  const big = { canvas: null, ctx: null };
  function refineFrom(source, crop, quad) {
    const [sx, sy, sw, sh] = crop, k = Math.min(1, 1024 / Math.max(sw, sh)), bw = Math.max(16, Math.round(sw * k)), bh = Math.max(16, Math.round(sh * k));
    if (!big.canvas) { big.canvas = document.createElement('canvas'); big.ctx = big.canvas.getContext('2d', { willReadFrequently: true }); }
    if (big.canvas.width !== bw || big.canvas.height !== bh) { big.canvas.width = bw; big.canvas.height = bh; }
    big.ctx.drawImage(source, sx, sy, sw, sh, 0, 0, bw, bh);
    let q = null;
    try { q = refinar(big.ctx.getImageData(0, 0, bw, bh).data, bw, bh, quad); } catch (_) { q = null; }
    big.canvas.width = big.canvas.height = 1;
    return q;
  }
  // Un estado afinado para una toma (sin tocar el que sigue el visor).
  function sharpened(st, source, crop) {
    if (!st.found) return st;
    const q = refineFrom(source, crop, st.quad);
    if (!q) return st;
    const img = detImage(source, crop), view = inset(q, st.rough ? INSET * 2 : INSET);
    return { ...st, quad: q, view, gain: gainsOf(img.px, img.w, img.h, view), refined: true };
  }
  // La zona que se sigue: se acerca a la nueva sin brincar; si se pierde un rato, vuelve al cuadro entero.
  function follow(st, result, px, dw, dh) {
    const want = result && result.quad ? result.quad : null;
    if (want) { st.miss = 0; st.hits = (st.hits || 0) + 1; st.rough = !!result.textura; } else { st.miss = (st.miss || 0) + 1; st.hits = 0; }
    let target = st.target || FULL;
    if (want) {
      const far = st.target ? Math.max(...want.map((v, i) => Math.abs(v - st.target[i]))) : 1;
      // una zona nueva muy distinta se acepta cuando se repite (una sola vez puede ser un reflejo)
      if (far < 0.12 || st.hits >= 2 || !st.found) target = want;
      st.found = true;
    } else if (st.miss >= 6) { target = FULL; st.found = false; }
    st.target = target;
    st.quad = st.quad ? st.quad.map((v, i) => v + (target[i] - v) * 0.45) : target.slice();
    // (una superficie hallada por su textura —filo oscuro contra oscuro— trae las esquinas menos finas: más margen)
    st.view = st.found ? inset(st.quad, st.rough ? INSET * 2 : INSET) : st.quad;
    if (px) st.gain = gainsOf(px, dw, dh, st.view);
    st.detAt = performance.now();
  }
  function detectNow(st, source, crop) {
    const img = detImage(source, crop), t0 = performance.now();
    const r = detectarQuad(img.px, img.w, img.h);
    S.detMs += (performance.now() - t0 - S.detMs) * 0.2; S.dets++;
    follow(st, r, img.px, img.w, img.h);
    st.last = r;
    return r;
  }
  function detectLive(st, source, crop) {
    if (!workerReady()) { detectNow(st, source, crop); return; }
    if (W.busy) return;
    const img = detImage(source, crop), px = new Uint8ClampedArray(img.px);
    const keep = { px: new Uint8ClampedArray(img.px), w: img.w, h: img.h };
    W.busy = true; S.worker = true;
    W.onDone = r => { S.detMs += ((r.ms || 0) - S.detMs) * 0.2; S.dets++; st.last = r; follow(st, r, keep.px, keep.w, keep.h); };
    W.worker.postMessage({ px, w: img.w, h: img.h, seq: S.dets }, [px.buffer]);
  }
  const mirilla = { canvas: null };
  function renderEscaner(source, srcW, srcH, ctx, mirror, variant, options) {
    if (!ensureGl()) return false;
    const t0 = performance.now(), o = options || {}, capture = o.path === 'capture';
    const outW = Math.max(1, Math.round(o.outW || ctx.canvas.width)), outH = Math.max(1, Math.round(o.outH || ctx.canvas.height));
    const crop = typeof cropCoordsForDims === 'function' ? cropCoordsForDims(srcW, srcH, outW, outH) : [0, 0, srcW, srcH];
    const flat = o.luz == null ? 1 : clamp(+o.luz, 0, 1), sharp = (o.detalle == null ? 0.45 : clamp(+o.detalle, 0, 1)) * 0.9;
    // La zona: en el visor se sigue; en la foto de la cámara propia, la última que se vio en el visor.
    let st = states.get(source);
    if (capture && o.own && S.own && performance.now() - S.own.detAt < 3000) st = S.own;
    if (!st) { st = {}; if (!capture) states.set(source, st); }
    if (!st.quad) detectNow(st, source, crop);
    else if (!capture && performance.now() - (st.detAt || 0) > 90) detectLive(st, source, crop);
    if (o.own && !capture) S.own = st;
    if (capture && o.own && !o.motion) st = sharpened(st, source, crop);   // (la foto: las esquinas afinadas en la toma grande)
    S.found = !!st.found;
    const quad = st.view || st.quad, dims = (() => { const [, , sw, sh] = crop; return aspectOf(quad.map((v, i) => v * (i % 2 ? sh : sw)), sw, sh); })();
    const ar = dims.aspect, cap = capture ? PHOTO_CAP : PREVIEW_CAP, k = Math.min(1, cap / Math.max(outW, outH));
    const w = Math.max(16, Math.round(outW * k)), h = Math.max(16, Math.round(outH * k));
    const tiled = variant === 'CONTINUA';
    const reps = tiled ? (() => { const across = 2, tw = w / across, th = tw / ar; return [across, h / th]; })() : null;
    drawRect(source, srcW, srcH, w, h, { quad, crop, gain: st.gain, flat, sharp, mode: tiled ? 1 : 0, mirror, fit: tiled ? [1, 1] : coverFit(ar, w / h), reps });
    ctx.save();
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(G.canvas, 0, 0, outW, outH);
    ctx.restore();
    // La mirilla: lo que ve la cámara y la zona encontrada (solo en el visor de la cámara propia).
    if (!capture && o.own) drawMirilla(ctx, source, crop, st.quad, st.found, mirror, outW, outH);
    // Una foto de la cámara propia: la textura entra a la biblioteca (la toma no espera a que se guarde).
    if (capture && o.own && !o.motion) { try { keepShot(source, srcW, srcH, crop, st, flat, sharp, ar); } catch (error) { console.warn('ESCÁNER: no se guardó la textura', error); } }
    S.frame++;
    S.ms += (performance.now() - t0 - S.ms) * 0.1;
    return true;
  }
  function drawMirilla(ctx, source, crop, quad, found, mirror, W, H) {
    const [sx, sy, sw, sh] = crop, side = Math.round(Math.min(W, H) * 0.3), mw = side, mh = Math.round(side * sh / sw);
    const pad = Math.round(Math.min(W, H) * 0.035), x0 = pad, y0 = Math.round(H * 0.11);
    ctx.save();
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(x0 - 2, y0 - 2, mw + 4, mh + 4);
    if (mirror) { ctx.translate(x0 * 2 + mw, 0); ctx.scale(-1, 1); }
    ctx.drawImage(source, sx, sy, sw, sh, x0, y0, mw, mh);
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(x0, y0, mw, mh);
    ctx.beginPath();
    for (let k = 0; k < 4; k++) { const X = x0 + quad[k * 2] * mw, Y = y0 + quad[k * 2 + 1] * mh; if (k) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); }
    ctx.closePath();
    ctx.save(); ctx.clip(); ctx.drawImage(source, sx, sy, sw, sh, x0, y0, mw, mh); ctx.restore();
    ctx.lineWidth = Math.max(1.5, side / 90); ctx.strokeStyle = found ? 'rgba(255,255,255,.95)' : 'rgba(255,255,255,.45)';
    ctx.stroke();
    if (found) { ctx.fillStyle = '#fff'; for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.arc(x0 + quad[k * 2] * mw, y0 + quad[k * 2 + 1] * mh, Math.max(2, side / 40), 0, Math.PI * 2); ctx.fill(); } }
    ctx.restore();
  }

  // ══ El disparo ═════════════════════════════════════════════════════════════
  // El rectángulo enderezado a la medida de la biblioteca (lado largo hasta LIB_LONG, sin pasar del
  // detalle que la fuente tiene de verdad), leído de la gráfica: { data, w, h }.
  function rectPixels(source, srcW, srcH, crop, quad, gain, flat, sharp, ar, upload) {
    const [, , sw, sh] = crop;
    const q = quad.map((v, i) => v * (i % 2 ? sh : sw)), side = (a, b) => Math.hypot(q[a * 2] - q[b * 2], q[a * 2 + 1] - q[b * 2 + 1]);
    const span = Math.max(side(0, 1), side(3, 2), side(0, 3), side(1, 2));
    const long = Math.round(clamp(span, 64, LIB_LONG)), w = ar >= 1 ? long : Math.max(16, Math.round(long * ar)), h = ar >= 1 ? Math.max(16, Math.round(long / ar)) : long;
    drawRect(source, srcW, srcH, w, h, { quad, crop, gain, flat, sharp, mode: 0, mirror: false, fit: [1, 1], upload });
    const gl = G.gl, raw = new Uint8Array(w * h * 4), data = new Uint8ClampedArray(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, raw);
    for (let y = 0; y < h; y++) data.set(raw.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);   // (la gráfica lee de abajo arriba)
    return { data, w, h };
  }
  const toCanvas = img => { const c = document.createElement('canvas'); c.width = img.w; c.height = img.h; const x = c.getContext('2d'); const im = x.createImageData(img.w, img.h); im.data.set(img.data); x.putImageData(im, 0, 0); return c; };
  // Un escaneo entero de una imagen suelta (pruebas, y la foto): zona, de frente, luz, tesela, rasgos.
  function escanear(source, opts) {
    const o = opts || {};
    if (!ensureGl()) return null;
    const srcW = source.videoWidth || source.width, srcH = source.videoHeight || source.height, crop = o.crop || [0, 0, srcW, srcH];
    const t0 = performance.now();
    let st0 = {};
    if (o.quad) { st0.quad = o.quad.slice(); st0.found = true; st0.view = inset(st0.quad, INSET); const img = detImage(source, crop); st0.gain = gainsOf(img.px, img.w, img.h, st0.view); }
    else detectNow(st0, source, crop);
    const st = o.afinar === false ? st0 : sharpened(st0, source, crop);
    const [, , sw, sh] = crop, asp = aspectOf(st.view.map((v, i) => v * (i % 2 ? sh : sw)), sw, sh);
    const flat = o.luz == null ? 1 : o.luz, sharp = (o.detalle == null ? 0.45 : o.detalle) * 0.9;
    const rect = rectPixels(source, srcW, srcH, crop, st.view, st.gain, flat, sharp, asp.aspect, true);
    if (flat > 0) aplanar(rect.data, rect.w, rect.h);
    const t1 = performance.now(), tile = tesela(rect.data, rect.w, rect.h), t2 = performance.now();
    const rasgos = window.flipTexturas && flipTexturas.rasgos ? flipTexturas.rasgos(tile.data, tile.w, tile.h) : null;
    return {
      quad: st.quad.map(v => +v.toFixed(4)), found: !!st.found, afinada: !!st.refined, deteccion: st0.last || null, aspecto: +asp.aspect.toFixed(3), focal: asp.from,
      rect: o.canvas === false ? rect : toCanvas(rect), tesela: o.canvas === false ? tile : toCanvas(tile),
      costura: { cruda: costura(rect.data, rect.w, rect.h), tesela: costura(tile.data, tile.w, tile.h) }, periodo: tile.periodo,
      rasgos, ms: { rect: Math.round(t1 - t0), tesela: Math.round(t2 - t1) },
    };
  }
  // La foto de ESCÁNER: el rectángulo y la tesela se arman ya (en el mismo toque, de la toma) y se
  // guardan en la biblioteca sin hacer esperar a la foto.
  function keepShot(source, srcW, srcH, crop, st, flat, sharp, ar) {
    if (S.lastSave && Date.now() - S.lastSave.at < 700) return;     // (una foto que se pinta dos veces entra una vez)
    const rect = rectPixels(source, srcW, srcH, crop, st.view || st.quad, st.gain, flat, sharp, ar, false);
    if (flat > 0) aplanar(rect.data, rect.w, rect.h);
    const tile = tesela(rect.data, rect.w, rect.h);
    const lib = window.flipTexturas;
    S.lastSave = { at: Date.now(), w: tile.w, h: tile.h, found: !!st.found, aspect: +ar.toFixed(3) };
    if (!lib || typeof lib.add !== 'function') return;
    const rasgos = lib.rasgos ? lib.rasgos(tile.data, tile.w, tile.h) : null;
    const rc = toCanvas(rect), tc = toCanvas(tile);
    Promise.all([lib.encode(tc), lib.encode(rc)])
      .then(([blob, cruda]) => lib.add({ blob, cruda, continua: true, rasgos }))
      .then(id => { S.saved++; S.lastSave.id = id; rc.width = rc.height = tc.width = tc.height = 0; })
      .catch(error => { if (!error || error.code !== 'llena') console.warn('ESCÁNER: no se guardó la textura', error); });   // (llena: lo dice la ficha)
  }

  window.renderEscaner = renderEscaner;
  window.flipEscaner = {
    escanear, release, tesela, costura, squareToQuad, aspectOf,
    detectar: (px, w, h) => detectarQuad(px, w, h),
    VARIANTES: ['PLANA', 'CONTINUA'],
    state: () => ({ frame: S.frame, ms: +S.ms.toFixed(2), detMs: +S.detMs.toFixed(2), dets: S.dets, found: S.found, worker: S.worker && !!W.worker, gl: !!G.gl, failed: G.failed, lost: G.lost, saved: S.saved, lastSave: S.lastSave, quad: S.own && S.own.quad ? S.own.quad.map(v => +v.toFixed(3)) : null }),
  };
})();
