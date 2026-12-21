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
// v136 (ESCÁNER II), cada pieza con su llave en CFG: §0 la gravedad (enderezar sin bordes, MESA/PARED,
// focal recordada), §3 luz pareja sin tinte que baja sola fuera de texturas (y la de linterna), §4b la
// tesela de una textura al azar, §5 el barrido (mantener pulsado), §6 el disparador escanea y la LUZ.
//
// v137 (lo que se ve es lo que se escanea): el visor ya no busca bordes ni endereza en vivo. Enseña la
// cámara tal cual (con la luz pareja) y esa es la zona: lo visible entero, o el recuadro que la persona
// marque a mano (§7: arrastrar en diagonal sobre el visor; se mueve, se escala y se quita; nunca se mueve
// solo). La gravedad endereza en el momento de escanear, no en el visor. Sin fichas que cambien solas.
// (El cuadrilátero automático —§1— queda solo para quien lo pida a escanear() con { detectar: true }.)
//
//   renderEscaner(fuente, w, h, ctx, espejo, variante, opciones)    la cámara (opciones.luz, .detalle)
//   flipEscaner.escanear(imagen)   → { rect, tesela, quad, aspecto, costura, rasgos }   un disparo entero
//   flipEscaner.detectar(rgba, w, h) · .tesela(rgba, w, h) · .costura(rgba, w, h) · .state() · .release()
(function () {
  'use strict';
  const DET_LONG = 192, GRID = 24, GAIN_MIN = 0.55, GAIN_MAX = 1.8, LIB_LONG = 1280, PREVIEW_CAP = 900, PHOTO_CAP = 2560;
  const TILE_OV = 0.16, LIVE_OV = 0.14;
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  // Las piezas de la v136, cada una con su llave (false = como en la v135):
  //   gravedad     enderezar sin bordes con la gravedad del teléfono (MESA y PARED)
  //   luzSinTinte  la luz pareja con una sola ganancia para los tres canales (no cambia el color)
  //   mideTextura  la luz pareja baja sola hasta cero si lo que se ve no es una textura
  //   teselaAzar   la tesela de una textura al azar: periódica + suave y mezcla que conserva el histograma
  //   barrido      mantener pulsado y pasar el teléfono: una textura más grande que un cuadro
  //   escanea     el disparador escanea (pasada de luz, la textura vuela a la tira; sin foto al carrete)
  //   linterna    la tecla LUZ y la luz pareja de linterna
  //   tomaSensor  escanear de la toma completa del sensor (si la cámara la da) en vez del cuadro del visor
  //   recuadro    (v137) el recuadro a mano sobre el visor; sin él, siempre lo visible entero
  const CFG = { gravedad: true, luzSinTinte: true, mideTextura: true, teselaAzar: true, barrido: true, escanea: true, linterna: true, tomaSensor: true, recuadro: true };

  // ══ 1 · LA ZONA ════════════════════════════════════════════════════════════
  // Autocontenida (sin nada de fuera): se manda tal cual al hilo aparte. px: RGBA de w × h. Devuelve
  // { quad: [x0,y0, x1,y1, x2,y2, x3,y3] en fracciones del cuadro (arriba izq., arriba der., abajo der.,
  //   abajo izq.) o null, score, lines }.
  function detectarQuad(px, w, h, sinTextura) {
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
    if (first.quad || sinTextura) return first;                      // (con la linterna, su caída no es un filo: sin la vuelta por textura)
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
      const code = 'const detectarQuad = ' + detectarQuad.toString() + ';\nself.onmessage = e => { const d = e.data; const t0 = performance.now(); const r = detectarQuad(d.px, d.w, d.h, d.sinTextura); r.ms = performance.now() - t0; r.seq = d.seq; self.postMessage(r); };';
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
    // (sin esquinas que la digan, la focal recordada de otros cuadriláteros: v136; antes, siempre la típica)
    let f = (CFG.gravedad ? focal() : 0.8) * long, from = 'tipica';
    const zz = n2[2] * n3[2];
    if (Math.abs(zz) > 1e-9) {
      const f2 = -(n2[0] * n3[0] + n2[1] * n3[1]) / zz;
      if (f2 > 0) { const fe = Math.sqrt(f2); if (fe > 0.45 * long && fe < 1.8 * long) { f = fe; from = 'esquinas'; } }
    }
    const num = (n2[0] * n2[0] + n2[1] * n2[1]) / (f * f) + n2[2] * n2[2], den = (n3[0] * n3[0] + n3[1] * n3[1]) / (f * f) + n3[2] * n3[2];
    const a = Math.sqrt(num / den);
    // la inclinación de la superficie (grados): con poca, las esquinas no dicen bien la focal
    const nn = cross3([n2[0] / f, n2[1] / f, n2[2]], [n3[0] / f, n3[1] / f, n3[2]]), tilt = Math.acos(Math.min(1, Math.abs(nn[2]) / (Math.hypot(nn[0], nn[1], nn[2]) || 1))) * 180 / Math.PI;
    return { aspect: Number.isFinite(a) && a > 0.1 && a < 10 ? a : 1, f: Math.round(f), k: f / long, from, tilt: Number.isFinite(tilt) ? +tilt.toFixed(1) : 0 };
  }
  // ══ 0 · LA GRAVEDAD ════════════════════════════════════════════════════════
  // Hacia dónde queda «arriba» en el teléfono, en los ejes del aparato como los da el navegador (x a la
  // derecha, y hacia lo alto de la pantalla, z saliendo de la pantalla; en reposo, boca arriba, (0, 0, 1)).
  // Una sola capa: GravitySensor donde existe (Chrome de Android: ya viene filtrada), devicemotion donde
  // no (Safari de iPhone, con el permiso pedido dentro del toque con que se entra a ESCÁNER o se dispara).
  // El signo de devicemotion no se da por sabido: se vota contra deviceorientation (beta y gamma dicen
  // dónde está arriba sin ambigüedad) y, mientras no hay votos, se toma la pose de escanear más probable
  // (la cámara mira hacia abajo o al frente; el teléfono no va de cabeza).
  const SEN = { up: null, at: 0, n: 0, fuente: 'ninguna', permiso: '', sign: 0, votos: 0, pose: 0, raw: null, rawAt: 0, gs: null, motion: false, fake: false, on: false };
  const SEN_TAU = 0.12;                                           // (s: el filtro de devicemotion, que trae la sacudida de la mano)
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  function senFeed(raw, t, filtered) {
    const m = Math.hypot(raw[0], raw[1], raw[2]);
    if (!(m > 1)) return;                                         // (m/s²: por debajo de 1 no es la gravedad)
    SEN.raw = raw; SEN.rawAt = t;
    // el signo: votado contra la orientación; si no, el de la pose probable (y + z ≥ 0 con el signo bueno)
    const p = (raw[1] + raw[2]) / m;
    if (Math.abs(p) > 0.5) SEN.pose += (Math.sign(p) - SEN.pose) * 0.1;
    const sign = SEN.sign || (SEN.fuente === 'gravedad' ? 1 : SEN.pose < 0 ? -1 : 1);
    const u = [sign * raw[0] / m, sign * raw[1] / m, sign * raw[2] / m];
    if (!SEN.up || filtered || t - SEN.at > 500) SEN.up = u;
    else {
      const a = 1 - Math.exp(-Math.max(0.001, (t - SEN.at) / 1000) / SEN_TAU), v = SEN.up.map((x, i) => x + (u[i] - x) * a), k = Math.hypot(v[0], v[1], v[2]) || 1;
      SEN.up = [v[0] / k, v[1] / k, v[2] / k];
    }
    SEN.at = t; SEN.n++;
  }
  function onMotion(e) {
    if (SEN.fake) return;
    const a = e && e.accelerationIncludingGravity;
    if (!a || a.x == null || a.y == null || a.z == null) return;
    if (SEN.fuente === 'ninguna') SEN.fuente = 'movimiento';
    if (SEN.fuente === 'movimiento') senFeed([+a.x, +a.y, +a.z], now(), false);
  }
  function onOrientation(e) {
    if (SEN.fake || !e || e.beta == null || e.gamma == null || !SEN.raw || now() - SEN.rawAt > 250 || SEN.sign) return;
    const b = e.beta * Math.PI / 180, g = e.gamma * Math.PI / 180, up = [-Math.cos(b) * Math.sin(g), Math.sin(b), Math.cos(b) * Math.cos(g)];
    const r = SEN.raw, d = (r[0] * up[0] + r[1] * up[1] + r[2] * up[2]) / Math.hypot(r[0], r[1], r[2]);
    if (Math.abs(d) > 0.6) SEN.votos += Math.sign(d);
    if (Math.abs(SEN.votos) >= 3) SEN.sign = Math.sign(SEN.votos);
  }
  // (iPhone: el permiso solo se puede pedir dentro de un toque; se sabe desde que carga la página)
  const NEEDS_ASK = typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function';
  if (NEEDS_ASK && typeof GravitySensor !== 'function') SEN.permiso = 'pedir';
  function startMotion() {
    if (SEN.motion || typeof addEventListener !== 'function') return;
    if (typeof DeviceMotionEvent === 'undefined') { SEN.permiso = SEN.permiso || 'no hay'; return; }
    if (NEEDS_ASK && SEN.permiso !== 'si') { if (SEN.permiso !== 'no' && SEN.permiso !== 'pidiendo') SEN.permiso = 'pedir'; return; }
    addEventListener('devicemotion', onMotion);
    addEventListener('deviceorientation', onOrientation);
    SEN.motion = true;
  }
  function startGravity() {
    if (typeof GravitySensor !== 'function') return false;
    try {
      const s = new GravitySensor({ frequency: 60 });
      s.addEventListener('reading', () => { if (SEN.fake || s.x == null) return; SEN.fuente = 'gravedad'; senFeed([s.x, s.y, s.z], now(), true); });
      // (sin sensor de verdad o sin permiso: devicemotion)
      s.addEventListener('error', () => { try { s.stop(); } catch (_) {} if (SEN.gs === s) SEN.gs = null; if (SEN.fuente === 'gravedad') SEN.fuente = 'ninguna'; startMotion(); });
      s.start();
      SEN.gs = s;
      return true;
    } catch (_) { return false; }
  }
  function sensorOn() {
    if (SEN.on) return;
    SEN.on = true; FICHA.since = 0;
    if (!CFG.gravedad) return;
    startGravity();
    startMotion();                                                // (las dos: la orientación vota el signo también con GravitySensor)
  }
  function sensorOff() {
    if (!SEN.on) return;
    SEN.on = false;
    if (SEN.gs) { try { SEN.gs.stop(); } catch (_) {} SEN.gs = null; }
    if (SEN.motion) { removeEventListener('devicemotion', onMotion); removeEventListener('deviceorientation', onOrientation); SEN.motion = false; }
    if (!SEN.fake) { SEN.up = null; if (SEN.fuente !== 'ninguna') SEN.fuente = 'ninguna'; }
  }
  function askPermission() {
    if (SEN.permiso !== 'pedir' || !NEEDS_ASK) return;
    SEN.permiso = 'pidiendo';
    let asks;
    try {
      asks = [DeviceMotionEvent.requestPermission()];
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') asks.push(DeviceOrientationEvent.requestPermission().catch(() => 'denied'));
    } catch (_) { SEN.permiso = 'no'; return; }
    Promise.all(asks).then(([m]) => { SEN.permiso = m === 'granted' ? 'si' : 'no'; if (SEN.permiso === 'si' && SEN.on) startMotion(); }).catch(() => { SEN.permiso = 'no'; });
  }
  // El toque con que se entra a ESCÁNER (su diapositiva), se dispara en ESCÁNER o se toca su ficha.
  if (typeof addEventListener === 'function') {
    const onTap = e => {
      if (SEN.permiso !== 'pedir') return;
      const t = e.target && e.target.closest ? e.target : null;
      if (t && (t.closest('[data-family="ESCANER"], .esc-ficha') || (t.closest('#deckShutter') && typeof camFamily !== 'undefined' && camFamily === 'ESCANER'))) askPermission();
    };
    addEventListener('click', onTap, true);
    addEventListener('touchend', onTap, true);
  }
  // El giro de la pantalla respecto a los ejes del sensor (la imagen de la cámara gira con ella).
  // (window.orientation primero: en un teléfono va contra su posición natural, como los ejes del sensor;
  //  screen.orientation.angle va contra la del monitor, y el motor de Safari en una Mac dice 90 en vertical)
  function screenAngle() {
    if (typeof window.orientation === 'number') return window.orientation;
    try { if (screen.orientation && typeof screen.orientation.angle === 'number') return screen.orientation.angle; } catch (_) {}
    return 0;
  }
  // «Arriba» en los ejes de la cámara de atrás (x a la derecha de la imagen, y hacia abajo, z hacia la
  // escena), o null (sin sensor, sin lectura reciente o con la cámara de frente: sus ejes no se dan por sabidos).
  function upCamara(dev, mirror) {
    if (!dev || mirror) return null;
    const a = screenAngle() * Math.PI / 180, ix = dev[0] * Math.cos(a) - dev[1] * Math.sin(a), iu = dev[0] * Math.sin(a) + dev[1] * Math.cos(a);
    const m = Math.hypot(ix, iu, dev[2]) || 1;
    return [ix / m, -iu / m, -dev[2] / m];
  }
  // (la persona puede apagar el nivel con la ficha; se recuerda)
  const NIVEL_KEY = 'flip.escaner.nivel';
  // (v137: ya no hay ficha que lo apague —la gravedad solo endereza al escanear y no mueve el visor—; un «apagado»
  //  guardado por la v136 no se respeta, porque ya no habría cómo volver a encenderlo)
  const nivelOn = true;
  const liveUp = () => (CFG.gravedad && nivelOn && SEN.up && (SEN.fake || now() - SEN.at < 1500) ? SEN.up : null);

  // La focal (fracción del lado largo): la que deducen los cuadriláteros con perspectiva clara se
  // recuerda (mediana de las últimas 9); sin ninguna, la de un teléfono típico (0,8).
  const FOCAL_KEY = 'flip.escaner.focal', FOCAL_TIPICA = 0.8;
  let focalList = null;
  function focales() {
    if (focalList) return focalList;
    try { const v = JSON.parse(localStorage.getItem(FOCAL_KEY) || 'null'); focalList = v && Array.isArray(v.k) ? v.k.filter(x => x > 0.4 && x < 1.9).slice(-9) : []; } catch (_) { focalList = []; }
    return focalList;
  }
  function focal() {
    const l = focales().slice().sort((a, b) => a - b);
    return l.length ? l[l.length >> 1] : FOCAL_TIPICA;
  }
  function recordFocal(k) {
    if (!(k > 0.4 && k < 1.9)) return;
    const l = focales(); l.push(+k.toFixed(4)); while (l.length > 9) l.shift();
    try { localStorage.setItem(FOCAL_KEY, JSON.stringify({ k: l })); } catch (_) {}
  }

  // 3 × 3 (filas)
  const mul3 = (A, B) => { const C = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]; return C; };
  const tr3 = A => [A[0], A[3], A[6], A[1], A[4], A[7], A[2], A[5], A[8]];
  const app3 = (H, x, y) => { const w = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w, w]; };
  const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit3 = a => { const m = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / m, a[1] / m, a[2] / m]; };
  // La rotación de la cámara que la deja mirando de frente a la superficie. MESA (la cámara mira hacia
  // abajo o hacia arriba: |z·arriba| > 0,72): la normal es la gravedad, giro mínimo (Rodrigues). PARED
  // (|z·arriba| < 0,6): la normal es horizontal, la de la dirección en que mira la cámara; se corrigen el
  // cabeceo y el alabeo (lo vertical sale vertical) y el giro que queda (mirar la pared de lado) se deja.
  // Entre las dos, la de antes. → { R, modo } (R por filas: los ejes nuevos en los de la cámara).
  function rotacionGravedad(upc, antes, guinada) {
    const c = upc[2], ac = Math.abs(c);
    const modo = ac > 0.72 ? 'mesa' : ac < 0.6 ? 'pared' : antes === 'mesa' || antes === 'pared' ? antes : ac > 0.66 ? 'mesa' : 'pared';
    if (modo === 'pared' && guinada) {
      // (el giro que queda, medido en una textura que se repite: se gira la cámara de frente sobre la vertical)
      const r = rotacionGravedad(upc, 'pared', 0).R, cs = Math.cos(guinada), sn = Math.sin(guinada);
      return { R: mul3([cs, 0, sn, 0, 1, 0, -sn, 0, cs], r), modo };
    }
    if (modo === 'mesa') {
      const n = c < 0 ? [-upc[0], -upc[1], -upc[2]] : upc.slice();          // (hacia la superficie)
      const v = cross3(n, [0, 0, 1]), k = 1 / (1 + n[2]);
      const Vx = [0, -v[2], v[1], v[2], 0, -v[0], -v[1], v[0], 0], V2 = mul3(Vx, Vx);
      return { R: [1, 0, 0, 0, 1, 0, 0, 0, 1].map((x, i) => x + Vx[i] + V2[i] * k), modo };
    }
    const n = unit3([-c * upc[0], -c * upc[1], 1 - c * upc[2]]), Y = [-upc[0], -upc[1], -upc[2]], X = cross3(Y, n);
    return { R: [X[0], X[1], X[2], Y[0], Y[1], Y[2], n[0], n[1], n[2]], modo };
  }
  // La homografía de la imagen de la fuente a la de la cámara girada (misma focal y centro).
  function homografiaGravedad(R, f, cx, cy) {
    const K = [f, 0, cx, 0, f, cy, 0, 0, 1], Ki = [1 / f, 0, -cx / f, 0, 1 / f, -cy / f, 0, 0, 1];
    return { H: mul3(mul3(K, R), Ki), Hi: mul3(mul3(K, tr3(R)), Ki) };
  }
  // La zona de frente que da la gravedad: el mayor rectángulo de la vista girada que cabe en lo visible
  // (centrado donde cae el centro de lo visible), llevado de vuelta a la fuente. srcW × srcH la fuente
  // (centro óptico al medio, focal kf · lado largo), crop lo visible. → { quad (fracciones de crop), aspect, modo, H, f } o null.
  function zonaGravedad(upc, srcW, srcH, crop, antes, kf, guinada) {
    if (!upc) return null;
    const { R, modo } = rotacionGravedad(upc, antes, guinada), f = (kf || focal()) * Math.max(srcW, srcH);
    const { H, Hi } = homografiaGravedad(R, f, srcW / 2, srcH / 2);
    const [sx, sy, sw, sh] = crop, eps = 0.08;
    // lo visible, recortado donde la vista girada lo vería por detrás (o casi en el horizonte)
    let poly = [[sx, sy], [sx + sw, sy], [sx + sw, sy + sh], [sx, sy + sh]];
    const wOf = p => H[6] * p[0] + H[7] * p[1] + H[8];
    const clip = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], wa = wOf(a) - eps, wb = wOf(b) - eps;
      if (wa >= 0) clip.push(a);
      if ((wa >= 0) !== (wb >= 0)) { const t = wa / (wa - wb); clip.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    }
    if (clip.length < 3) return null;
    poly = clip.map(p => app3(H, p[0], p[1]));
    const ctr = app3(H, sx + sw / 2, sy + sh / 2);
    if (!(ctr[2] > eps)) return null;
    let area = 0;
    for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; area += a[0] * b[1] - b[0] * a[1]; }
    const sg = area >= 0 ? 1 : -1;
    const inside = (x, y) => { for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; if (sg * ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) < 0) return false; } return true; };
    const fits = (a, t) => inside(ctr[0] - a * t, ctr[1] - t) && inside(ctr[0] + a * t, ctr[1] - t) && inside(ctr[0] + a * t, ctr[1] + t) && inside(ctr[0] - a * t, ctr[1] + t);
    let best = null;
    const lim = 4 * Math.max(sw, sh);
    for (let k = 0; k <= 32; k++) {
      const a = Math.pow(2, -2 + 4 * k / 32);
      if (!fits(a, 1)) continue;
      let lo = 1, hi = lim / Math.max(1, a);
      for (let it = 0; it < 26; it++) { const m = (lo + hi) / 2; if (fits(a, m)) lo = m; else hi = m; }
      if (!best || a * lo * lo > best.a * best.t * best.t) best = { a, t: lo };
    }
    if (!best) return null;
    const t = best.t * 0.97, a = best.a, quad = [];
    for (const [ux, uy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const p = app3(Hi, ctr[0] + ux * a * t, ctr[1] + uy * t);
      quad.push((p[0] - sx) / sw, (p[1] - sy) / sh);
    }
    return { quad, aspect: a, modo, H, Hi, f, kf: f / Math.max(srcW, srcH), rect: [ctr[0], ctr[1], a * t, t], cx: srcW / 2, guinada: modo === 'pared' ? guinada || 0 : 0 };
  }
  // PARED: el giro que queda (mirar la pared de lado), solo en una textura que se repite hacia arriba
  // (ladrillo, azulejo, tela, papel tapiz). Con la cámara ya derecha, cada columna de la pared está a una
  // sola distancia, y el periodo vertical en la imagen crece en línea recta de un lado al otro:
  // p(u) ∝ cos ψ + sen ψ · u (u = (x − cx) / f). Se mide en cinco franjas (autocorrelación vertical) y
  // tan ψ = pendiente / ordenada. Sin un periodo claro y parejo en las cinco, null: no se inventa.
  // lum(x, y): la luz en un punto de la fuente; g: la zona de la gravedad sin giro.
  const YAWDBG = { last: null };
  function guinadaPeriodica(lum, g, rows) {
    if (!g || g.modo !== 'pared') return null;
    const NY = rows || 128, [rcx, rcy, hw, hh] = g.rect, NX = Math.max(40, Math.round(NY * hw / hh)), L = new Float32Array(NX * NY);
    // (cuatro muestras por punto: sin el falso periodo de las rayas finas)
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      let s = 0;
      for (const [a, b] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) { const p = app3(g.Hi, rcx - hw + 2 * hw * (i + a) / NX, rcy - hh + 2 * hh * (j + b) / NY); s += lum(p[0], p[1]); }
      L[j * NX + i] = s / 4;
    }
    // sin lo que cambia despacio (la luz que quedó): menos su media en una ventana de 1/6 del alto
    const Rb = Math.max(3, Math.round(NY / 12)), Hp = new Float32Array(NX * NY);
    for (let i = 0; i < NX; i++) for (let j = 0; j < NY; j++) { let s = 0, c = 0; for (let d = -Rb; d <= Rb; d++) { const y = j + d; if (y < 0 || y >= NY) continue; s += L[y * NX + i]; c++; } Hp[j * NX + i] = L[j * NX + i] - s / c; }
    // la autocorrelación vertical de cada franja (normalizada) y su u
    const K = 7, sw = Math.floor(NX / K), top = NY >> 1, R = [], us = [];
    for (let k = 0; k < K; k++) {
      const x0 = k * sw, x1 = x0 + sw, r = new Float32Array(top + 1);
      for (let d = 0; d <= top; d++) { let s = 0; for (let j = 0; j + d < NY; j++) for (let i = x0; i < x1; i++) s += Hp[j * NX + i] * Hp[(j + d) * NX + i]; r[d] = s / ((NY - d) * sw); }
      if (!(r[0] > 1e-6)) return null;
      for (let d = top; d >= 0; d--) r[d] /= r[0];
      R.push(r); us.push((rcx - hw + 2 * hw * (x0 + sw / 2) / NX - g.cx) / g.f);
    }
    const at = (r, d) => { if (d < 1 || d >= top) return -1; const i = d | 0, f = d - i; return r[i] * (1 - f) + r[i + 1] * f; };
    const um = us.reduce((s, v) => s + v, 0) / K;
    // para cada giro y cada periodo en el centro, el periodo que tocaría en cada franja; la nota: la
    // autocorrelación media allí y en sus armónicos (todos dicen el mismo giro, y los lejanos lo afinan)
    const score = (P0, psi) => {
      const c = Math.cos(psi), sn = Math.sin(psi), base = c + sn * um;
      let s = 0, n = 0, low = 1, half = 0;
      for (let k = 0; k < K; k++) {
        const p = P0 * (c + sn * us[k]) / base;
        if (!(p > 2)) return null;
        const r1 = at(R[k], p); low = Math.min(low, r1);
        let v = 1; for (const q of [0.2, 0.35, 0.5, 0.65, 0.8]) v = Math.min(v, at(R[k], p * q)); half += v;
        for (let h = 1; h * p < top - 1 && h <= 4; h++) { s += at(R[k], h * p); n++; }
      }
      return n ? { s: s / n, low, half: half / K } : null;
    };
    let best = null;
    for (let P0 = 3; P0 <= NY / 4; P0 += 0.25) for (let deg = -36; deg <= 36; deg += 1) {
      const m = score(P0, deg * Math.PI / 180);
      if (m && (!best || m.s > best.s)) best = { ...m, P0, deg };
    }
    YAWDBG.last = best ? { s: +best.s.toFixed(3), low: +best.low.toFixed(3), half: +best.half.toFixed(3), P0: best.P0, deg: best.deg } : null;
    // un periodo de verdad: alto en todas las franjas y un valle hondo dentro de cada periodo
    if (!best || best.s < 0.4 || best.low < 0.3 || best.half > best.s - 0.35) return null;
    // fino: el giro en pasos de 0,1° alrededor (con el periodo libre cerca)
    let fine = best;
    for (let deg = best.deg - 1.5; deg <= best.deg + 1.5; deg += 0.1) for (let P0 = best.P0 - 0.5; P0 <= best.P0 + 0.5; P0 += 0.05) { const m = score(P0, deg * Math.PI / 180); if (m && m.s > fine.s) fine = { ...m, P0, deg }; }
    // que el giro se note: lejos de él la nota baja (con pocos periodos, el giro no se deja ver)
    const side = Math.max(...[-6, 6].map(dd => { let b = -1; for (let P0 = fine.P0 * 0.9; P0 <= fine.P0 * 1.1; P0 += 0.1) { const m = score(P0, (fine.deg + dd) * Math.PI / 180); if (m) b = Math.max(b, m.s); } return b; }));
    Object.assign(YAWDBG.last, { fino: +fine.deg.toFixed(2), lado: +side.toFixed(3) });
    if (fine.s - side < 0.04) return null;
    const psi = fine.deg * Math.PI / 180;
    return Math.abs(psi) > 0.62 ? null : psi;
  }
  // Con un cuadrilátero hallado: su proporción vista de frente por la gravedad (solo si, de frente, sus
  // esquinas salen rectas: la superficie es la mesa y no un libro inclinado sobre ella). → aspect o null.
  function aspectoGravedad(g, quad, crop) {
    if (!g || g.modo !== 'mesa') return null;
    const [sx, sy, sw, sh] = crop, P = [0, 1, 2, 3].map(k => app3(g.H, sx + quad[k * 2] * sw, sy + quad[k * 2 + 1] * sh));
    if (P.some(p => !(p[2] > 0))) return null;
    for (let k = 0; k < 4; k++) {
      const a = P[(k + 3) % 4], b = P[k], c = P[(k + 1) % 4], ux = a[0] - b[0], uy = a[1] - b[1], vx = c[0] - b[0], vy = c[1] - b[1];
      const cs = (ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1);
      if (Math.abs(cs) > 0.1) return null;                         // (más de ~6° fuera de escuadra)
    }
    const d = (i, j) => Math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1]);
    return (d(0, 1) + d(3, 2)) / (d(0, 3) + d(1, 2));
  }

  // El cuadrilátero de toda la zona visible (sin un borde de un 3 %): cuando no hay una superficie recortada.
  const FULL = [0.03, 0.03, 0.97, 0.03, 0.97, 0.97, 0.03, 0.97];
  // (v137) Lo visible entero, sin margen: lo que se ve es lo que se escanea.
  const ENTERO = [0, 0, 1, 0, 1, 1, 0, 1];
  // Una superficie recortada se toma un 2,5 % por dentro de sus bordes (como hace un escáner): el borde
  // mismo trae la mesa de alrededor, y en la tesela sería una raya.
  const INSET = 0.025;
  function inset(quad, m) {
    const H = squareToQuad(quad), out = [];
    for (const [u, v] of [[m, m], [1 - m, m], [1 - m, 1 - m], [m, 1 - m]]) out.push(...mapH(H, u, v));
    return out;
  }

  // (la linterna encendida: la luz viene del teléfono; escanear() la puede fingir con opts.linterna)
  let TORCH_FORZADA = null;
  const linterna = () => CFG.linterna && (TORCH_FORZADA != null ? TORCH_FORZADA : typeof LUZ !== 'undefined' && LUZ.on);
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
    // v136: la luz es la luminancia, la misma ganancia para los tres canales (la v135 dividía canal por
    // canal: donde una cosa de color ocupaba una casilla, teñía de su contrario)
    const lumCells = CFG.luzSinTinte;
    if (lumCells) for (let k = 0; k < GRID * GRID; k++) { const y = cell[k * 3] * 0.299 + cell[k * 3 + 1] * 0.587 + cell[k * 3 + 2] * 0.114; cell[k * 3] = cell[k * 3 + 1] = cell[k * 3 + 2] = y; }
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
    if (lumCells && !linterna()) return boundedGains(light, cell);
    for (let k = 0; k < GRID * GRID; k++) for (let c = 0; c < 3; c++) mean[c] += light[k * 3 + c];
    for (let c = 0; c < 3; c++) mean[c] /= GRID * GRID;
    const gain = new Float32Array(GRID * GRID * 3);
    const gmin = linterna() ? 0.25 : GAIN_MIN, gmax = linterna() ? 4 : GAIN_MAX;       // (con la linterna la luz cae mucho más: más recorrido)
    for (let k = 0; k < GRID * GRID; k++) for (let c = 0; c < 3; c++) gain[k * 3 + c] = clamp(mean[c] / Math.max(4, light[k * 3 + c]), gmin, gmax);
    if (lumCells) keepMean(gain, cell, GRID * GRID);
    return gain;
  }
  // (que el brillo medio no cambie: Σ ganancia · luz = Σ luz; y = la luminancia por casilla, repetida en los 3)
  function keepMean(gain, y, n) {
    let num = 0, den = 0;
    for (let k = 0; k < n; k++) { num += gain[k * 3] * y[k * 3]; den += y[k * 3]; }
    const m = num > 0 ? den / num : 1;
    for (let k = 0; k < n * 3; k++) gain[k] *= m;
  }
  // Primera rejilla sin linterna. Las tres componentes ya tienen la misma luminancia.
  // Normalizar cambia los extremos. Acercarse a 1 lo mínimo para respetar ambos topes
  // conserva la media ponderada, pues tanto 1 como la ganancia normalizada la conservan.
  function boundedGains(light, cell) {
    const gain = new Float32Array(light.length);
    let mean = 0, sum = 0, weighted = 0, lo = GAIN_MAX, hi = GAIN_MIN;
    for (let i = 0; i < light.length; i += 3) mean += light[i];
    mean /= light.length / 3;
    for (let i = 0; i < light.length; i += 3) {
      gain[i] = clamp(mean / Math.max(4, light[i]), GAIN_MIN, GAIN_MAX);
      const g = gain[i];
      sum += cell[i]; weighted += cell[i] * g;
      if (g < lo) lo = g;
      if (g > hi) hi = g;
    }
    const m = weighted > 0 ? sum / weighted : 1;
    const t = Math.min(1, hi * m > GAIN_MAX ? (GAIN_MAX - 1) / (hi * m - 1) : 1,
      lo * m < GAIN_MIN ? (1 - GAIN_MIN) / (1 - lo * m) : 1);
    for (let i = 0; i < gain.length; i += 3) gain[i] = gain[i + 1] = gain[i + 2] = 1 + t * (m * gain[i] - 1);
    return gain;
  }
  // ¿Es una textura? En 6 × 6 casillas de la zona: el color de cada una (cromaticidad: la luz no la
  // cambia) y su detalle relativo (el salto de luz al vecino entre la luz: la sombra tampoco lo cambia).
  // En una textura las casillas se parecen; en un escritorio con cosas, no. La luz pareja se aplica por
  // k: 1 en una textura, baja sola hasta 0 en lo que no lo es. → { k, color, detalle }
  const TEX_C0 = 0.022, TEX_D0 = 0.55, TEX_B0 = 0.85, TEX_B1 = 1.35;
  function texturaDe(px, dw, dh, quad) {
    const NC = 6, NS = 8, Hq = squareToQuad(quad.map((v, i) => v * (i % 2 ? dh : dw))), D = new Float32Array(NC * NC), CR = new Float32Array(NC * NC), CG = new Float32Array(NC * NC), soft = linterna() ? 3 : 12;
    const L = o => px[o] * 0.299 + px[o + 1] * 0.587 + px[o + 2] * 0.114;
    for (let j = 0; j < NC; j++) for (let i = 0; i < NC; i++) {
      let d = 0, cr = 0, cg = 0;
      for (let sy = 0; sy < NS; sy++) for (let sx = 0; sx < NS; sx++) {
        const [x, y] = mapH(Hq, (i + (sx + 0.5) / NS) / NC, (j + (sy + 0.5) / NS) / NC);
        const X = clamp(Math.round(x), 0, dw - 2), Y = clamp(Math.round(y), 0, dh - 2), o = (Y * dw + X) * 4, l = L(o);
        d += (Math.abs(l - L(o + 4)) + Math.abs(l - L(o + dw * 4))) / (l + soft);
        const s = px[o] + px[o + 1] + px[o + 2] + 12; cr += (px[o] + 4) / s; cg += (px[o + 1] + 4) / s;
      }
      const c = j * NC + i; D[c] = d / (NS * NS); CR[c] = cr / (NS * NS); CG[c] = cg / (NS * NS);
    }
    const n = NC * NC, avg = a => a.reduce((s, v) => s + v, 0) / n, sd = (a, m) => Math.sqrt(a.reduce((s, v) => s + (v - m) * (v - m), 0) / n);
    const dm = avg(D), detalle = sd(D, dm) / Math.max(1e-4, dm), color = Math.hypot(sd(CR, avg(CR)), sd(CG, avg(CG)));
    // (casi sin detalle —un papel liso— su reparto es ruido: no cuenta)
    // (con la linterna, su brillo al centro destiñe esas casillas: el color pesa menos)
    const bad = Math.max(color / (TEX_C0 * (linterna() ? 2.5 : 1)), detalle / TEX_D0 * clamp((dm - 0.012) / 0.02, 0, 1));
    return { k: clamp((TEX_B1 - bad) / (TEX_B1 - TEX_B0), 0, 1), color: +color.toFixed(4), detalle: +detalle.toFixed(3), medio: +dm.toFixed(4), mal: +bad.toFixed(2) };
  }

  // Aplanado de documento (modo PÁGINA): estima la iluminación suave del papel (percentil 90 local,
  // rellenando por difusión las zonas oscuras de fotos embebidas para no lavarlas) y empareja la luz
  // sin apagar el contraste del texto ni los colores de la foto.
  function aplanarDocumento(d, w, h, fuerza) {
    const s = fuerza == null ? 1 : clamp(fuerza, 0, 1);
    if (!(s > 0)) return d;
    const GX = 20, GY = Math.max(8, Math.round(GX * h / Math.max(1, w)));
    const grid = new Float32Array(GX * GY), valid = new Uint8Array(GX * GY);
    const step = Math.max(1, Math.floor(Math.max(w, h) / 600));
    const vals = [];
    for (let cy = 0; cy < GY; cy++) {
      const y0 = Math.floor(cy * h / GY), y1 = Math.max(y0 + 1, Math.floor((cy + 1) * h / GY));
      for (let cx = 0; cx < GX; cx++) {
        const x0 = Math.floor(cx * w / GX), x1 = Math.max(x0 + 1, Math.floor((cx + 1) * w / GX));
        vals.length = 0;
        for (let y = y0; y < y1; y += step) {
          for (let x = x0; x < x1; x += step) {
            const i = (y * w + x) * 4;
            if (d[i + 3] < 200) continue;
            vals.push(d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114);
          }
        }
        if (vals.length >= 4) {
          vals.sort((a, b) => a - b);
          grid[cy * GX + cx] = vals[Math.min(vals.length - 1, Math.floor(vals.length * 0.92))];
          valid[cy * GX + cx] = 1;
        }
      }
    }
    const all = [];
    for (let i = 0; i < GX * GY; i++) if (valid[i]) all.push(grid[i]);
    if (all.length < 4) return d;
    all.sort((a, b) => a - b);
    const pRef = all[Math.min(all.length - 1, Math.floor(all.length * 0.82))];
    if (!(pRef > 28)) return d;
    // Celdas muy por debajo del papel (fotos/dibujos oscuros): se difunden desde las celdas de papel vecinas
    for (let i = 0; i < GX * GY; i++) if (!valid[i] || grid[i] < pRef * 0.58) valid[i] = 0;
    const est = Float32Array.from(grid);
    for (let i = 0; i < GX * GY; i++) if (!valid[i]) est[i] = pRef;
    for (let it = 0; it < 12; it++) {
      for (let cy = 0; cy < GY; cy++) for (let cx = 0; cx < GX; cx++) {
        const idx = cy * GX + cx;
        if (valid[idx]) continue;
        let acc = 0, cnt = 0;
        if (cx > 0) { acc += est[idx - 1]; cnt++; }
        if (cx < GX - 1) { acc += est[idx + 1]; cnt++; }
        if (cy > 0) { acc += est[idx - GX]; cnt++; }
        if (cy < GY - 1) { acc += est[idx + GX]; cnt++; }
        if (cnt) est[idx] = acc / cnt;
      }
    }
    // Suavizado gaussiano separable (sig = 2.0 celdas) para campo estrictamente suave
    const sig = 2.0, K = 5, ker = [];
    for (let k = -K; k <= K; k++) ker.push(Math.exp(-k * k / (2 * sig * sig)));
    const tmp = new Float32Array(GX * GY), light = new Float32Array(GX * GY);
    for (let cy = 0; cy < GY; cy++) for (let cx = 0; cx < GX; cx++) {
      let a = 0, ws = 0;
      for (let k = -K; k <= K; k++) { const x = cx + k; if (x < 0 || x >= GX) continue; const wk = ker[k + K]; a += est[cy * GX + x] * wk; ws += wk; }
      tmp[cy * GX + cx] = a / ws;
    }
    for (let cy = 0; cy < GY; cy++) for (let cx = 0; cx < GX; cx++) {
      let a = 0, ws = 0;
      for (let k = -K; k <= K; k++) { const y = cy + k; if (y < 0 || y >= GY) continue; const wk = ker[k + K]; a += tmp[y * GX + cx] * wk; ws += wk; }
      light[cy * GX + cx] = a / ws;
    }
    const target = pRef < 235 ? Math.min(244, Math.max(pRef, pRef * 1.15)) : pRef;
    const gain = new Float32Array(GX * GY);
    for (let i = 0; i < GX * GY; i++) {
      const g = clamp(target / Math.max(20, light[i]), 0.72, 1.95);
      gain[i] = 1 + (g - 1) * s;
    }
    const gxI = new Int32Array(w), gxF = new Float32Array(w);
    for (let x = 0; x < w; x++) {
      let gx = (x + 0.5) * GX / w - 0.5;
      if (gx < 0) gx = 0; else if (gx > GX - 1) gx = GX - 1;
      const x0 = Math.min(GX - 2, gx | 0);
      gxI[x] = x0; gxF[x] = gx - x0;
    }
    for (let y = 0; y < h; y++) {
      let gy = (y + 0.5) * GY / h - 0.5;
      if (gy < 0) gy = 0; else if (gy > GY - 1) gy = GY - 1;
      const y0 = Math.min(GY - 2, gy | 0), fy = gy - y0, fy1 = 1 - fy;
      const r0 = y0 * GX, r1 = (y0 + 1) * GX, row = y * w;
      for (let x = 0; x < w; x++) {
        const i = (row + x) * 4;
        if (d[i + 3] < 200) continue;
        const x0 = gxI[x], fx = gxF[x], fx1 = 1 - fx;
        const g = (gain[r0 + x0] * fx1 + gain[r0 + x0 + 1] * fx) * fy1 + (gain[r1 + x0] * fx1 + gain[r1 + x0 + 1] * fx) * fy;
        d[i] = d[i] * g; d[i + 1] = d[i + 1] * g; d[i + 2] = d[i + 2] * g;
      }
    }
    return d;
  }

  // Segunda pasada, ya en el recorte (al disparar, en la CPU): la misma idea a más resolución (rejilla
  // de 32, gaussiana de 1,5 celdas —un 4,7 % del lado—), con un tope más corto (×0,75 a ×1,33). Lo que la
  // primera dejó de una sombra chica se va; la veta y el tejido, que se repiten más seguido, se quedan.
  function aplanar(d, w, h, fuerza) {
    const N2 = 32, cell = new Float32Array(N2 * N2 * 3), cnt = new Float32Array(N2 * N2), s = fuerza == null ? 1 : fuerza;
    if (!(s > 0)) return d;
    for (let y = 0; y < h; y++) { const cy = Math.min(N2 - 1, (y * N2 / h) | 0); for (let x = 0; x < w; x++) { const cx = Math.min(N2 - 1, (x * N2 / w) | 0), k = cy * N2 + cx, i = (y * w + x) * 4; cell[k * 3] += d[i]; cell[k * 3 + 1] += d[i + 1]; cell[k * 3 + 2] += d[i + 2]; cnt[k]++; } }
    for (let k = 0; k < N2 * N2; k++) for (let c = 0; c < 3; c++) cell[k * 3 + c] /= Math.max(1, cnt[k]);
    if (CFG.luzSinTinte) for (let k = 0; k < N2 * N2; k++) { const y = cell[k * 3] * 0.299 + cell[k * 3 + 1] * 0.587 + cell[k * 3 + 2] * 0.114; cell[k * 3] = cell[k * 3 + 1] = cell[k * 3 + 2] = y; }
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
    const amin = linterna() ? 0.5 : 0.75, amax = linterna() ? 2 : 1.33;
    for (let k = 0; k < N2 * N2; k++) for (let c = 0; c < 3; c++) gain[k * 3 + c] = clamp(mean[c] / Math.max(4, light[k * 3 + c]), amin, amax);
    if (CFG.luzSinTinte) keepMean(gain, cell, N2 * N2);
    if (s < 1) for (let k = 0; k < N2 * N2 * 3; k++) gain[k] = 1 + (gain[k] - 1) * s;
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

  // Con la linterna: su brillo al centro es luz blanca SUMADA (destiñe, no solo aclara) y la luz pareja,
  // que multiplica, no lo quita. En casillas, cada una es «a · el color de la superficie +
  // s · blanco» (modelo dicromático; en 64 × 64): se resuelve s por casilla, mediana de 3 × 3, y se resta en luz lineal.
  // Solo en una superficie con color (en una gris, blanco y superficie no se distinguen: se deja).
  function quitaBrillo(d, w, h) {
    const N = 64, LIN = v => Math.pow(v / 255, 2.2), cell = new Float32Array(N * N * 3), cnt = new Float32Array(N * N);
    for (let y = 0; y < h; y++) { const cy = Math.min(N - 1, (y * N / h) | 0); for (let x = 0; x < w; x++) { const k = cy * N + Math.min(N - 1, (x * N / w) | 0), i = (y * w + x) * 4; cell[k * 3] += LIN(d[i]); cell[k * 3 + 1] += LIN(d[i + 1]); cell[k * 3 + 2] += LIN(d[i + 2]); cnt[k]++; } }
    for (let k = 0; k < N * N; k++) for (let c = 0; c < 3; c++) cell[k * 3 + c] /= Math.max(1, cnt[k]);
    // el color de la superficie: la mediana de la cromaticidad de las casillas, de la mitad más saturada
    const sat = [], chrom = [];
    for (let k = 0; k < N * N; k++) { const r = cell[k * 3], g = cell[k * 3 + 1], b = cell[k * 3 + 2], m = r + g + b + 1e-6; sat.push([(Math.max(r, g, b) - Math.min(r, g, b)) / m, k]); }
    sat.sort((p, q) => q[0] - p[0]);
    for (const [, k] of sat.slice(0, (N * N) >> 1)) { const m = cell[k * 3] + cell[k * 3 + 1] + cell[k * 3 + 2] + 1e-6; chrom.push([cell[k * 3] / m, cell[k * 3 + 1] / m, cell[k * 3 + 2] / m]); }
    const med = c => chrom.map(v => v[c]).sort((p, q) => p - q)[chrom.length >> 1], cb = [med(0), med(1), med(2)], cs = cb[0] + cb[1] + cb[2];
    for (let c = 0; c < 3; c++) cb[c] /= cs;
    if (Math.max(...cb) - Math.min(...cb) < 0.12) return false;          // (casi gris: no se puede separar)
    // por casilla: m = a·cb + s·(1,1,1) por mínimos cuadrados (a, s ≥ 0)
    const sF = new Float32Array(N * N), c2 = cb[0] * cb[0] + cb[1] * cb[1] + cb[2] * cb[2], c1 = cb[0] + cb[1] + cb[2], det = c2 * 3 - c1 * c1;
    for (let k = 0; k < N * N; k++) {
      const m0 = cell[k * 3], m1 = cell[k * 3 + 1], m2 = cell[k * 3 + 2], mc = m0 * cb[0] + m1 * cb[1] + m2 * cb[2], ms = m0 + m1 + m2;
      sF[k] = Math.max(0, (c2 * ms - c1 * mc) / det);
    }
    // (solo lo que sobresale del blanco de fondo: el nivel típico de s no es brillo)
    const base = Array.from(sF).sort((p, q) => p - q)[(N * N * 0.5) | 0];
    const sm = new Float32Array(N * N);
    // (la mediana de 3 × 3: quita el ruido de una casilla suelta sin ensanchar el brillo)
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const v = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= N || Y >= N) continue; v.push(sF[Y * N + X]); } v.sort((p, q) => p - q); sm[y * N + x] = Math.max(0, v[v.length >> 1] - base); }
    if (Math.max(...sm) < 0.01) return false;
    const ENC = v => 255 * Math.pow(Math.max(0, v), 1 / 2.2);
    for (let y = 0; y < h; y++) {
      const gy = clamp((y + 0.5) * N / h - 0.5, 0, N - 1.001), y0 = gy | 0, fy = gy - y0;
      for (let x = 0; x < w; x++) {
        const gx = clamp((x + 0.5) * N / w - 0.5, 0, N - 1.001), x0 = gx | 0, fx = gx - x0, i = (y * w + x) * 4;
        const sv = (sm[y0 * N + x0] * (1 - fx) + sm[y0 * N + x0 + 1] * fx) * (1 - fy) + (sm[(y0 + 1) * N + x0] * (1 - fx) + sm[(y0 + 1) * N + x0 + 1] * fx) * fy;
        if (sv <= 0) continue;
        for (let c = 0; c < 3; c++) d[i + c] = ENC(LIN(d[i + c]) - sv);
      }
    }
    return true;
  }
  // ══ 4 · LA TESELA ══════════════════════════════════════════════════════════
  // De un recorte RGBA (w × h) a una tesela continua: { data, w, h, ov:[x, y], periodo:[x, y], rama }.
  // v136: se elige sola la rama. Una textura que se repite, que corre hacia un lado o con elementos
  // grandes (tela, puntos, ladrillo, madera) va por el periodo y el corte (4a); una al azar de grano
  // fino (cemento, piel de fruta, arena), por la mezcla que conserva el histograma (4b).
  function tesela(src, w, h) {
    const clase = CFG.teselaAzar ? claseDe(src, w, h) : null;
    const t = clase && clase.azar ? teselaAzar(src, w, h) : teselaPeriodo(src, w, h);
    t.rama = t.rama || 'periodo'; t.clase = clase;
    return t;
  }
  // ¿Al azar? Con los rasgos de la biblioteca (periodicidad, coherencia de la dirección, tamaño del grano).
  const AZAR_PER = 0.3, AZAR_COH = 0.4, AZAR_GRANO = 0.07;
  function claseDe(src, w, h) {
    const lib = typeof window !== 'undefined' && window.flipTexturas;
    if (!lib || typeof lib.rasgos !== 'function') return null;
    let r = null;
    try { r = lib.rasgos(src, w, h); } catch (_) { return null; }
    return { azar: r.periodicidad < AZAR_PER && r.coherencia < AZAR_COH && r.grano < AZAR_GRANO, periodicidad: r.periodicidad, coherencia: r.coherencia, grano: r.grano };
  }
  // 4a · por el periodo y el corte (la de la v135).
  function teselaPeriodo(src, w, h) {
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
  // ══ 4b · LA TESELA DE UNA TEXTURA AL AZAR (v136) ═════════════════════════════
  // Cemento, piel de fruta, arena, yeso: no tienen periodo, y el corte por el periodo deja ver la costura
  // y la repetición. Aquí, en tres pasos:
  //   1 · PERIÓDICA + SUAVE. La parte suave de la imagen que hace que sus bordes opuestos no casen (el
  //       escalón de luz de un lado al otro) se calcula como en la descomposición periódica + suave —la
  //       solución de Poisson cuyo laplaciano es el salto en los bordes— en una copia de 256 × 256 con
  //       una FFT propia, y se resta, agrandada. Es suave por construcción: el grano no se toca.
  //   2 · COLOR DECORRELADO. Los tres canales se llevan a sus ejes propios (componentes principales de
  //       la covarianza del color): lo que se haga en cada eje no mete tintes.
  //   3 · MEZCLA QUE CONSERVA EL HISTOGRAMA. La tesela es la imagen por dentro y, cerca de sus bordes, la
  //       misma imagen corrida media vuelta (cuyo borde es el centro de la original: continuo). En la
  //       banda donde se pasa de una a otra, cada eje se lleva a una gaussiana por su propio histograma,
  //       se mezcla con pesos que conservan la varianza ((w·a + (1 − w)·b) / √(w² + (1 − w)²)) y se
  //       devuelve por el mismo histograma: ni «cruz borrosa» ni grano lavado. La frontera de la banda
  //       se ondula con un ruido lento, para que no sea una raya.
  // FFT de base 2 en su sitio (re, im de largo n, potencia de 2); inv: la inversa sin dividir.
  function fft2(re, im, n, inv) {
    for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = (inv ? 2 : -2) * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang), half = len >> 1;
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < half; k++) {
          const a = i + k, b = a + half, tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
          re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
          const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
        }
      }
    }
  }
  // La parte suave (Moisan) de una imagen N × N periódica en el sentido del toro: s con Δs = v (v, el
  // salto de cada borde con el opuesto). u: Float32Array N·N. Devuelve s.
  function suaveDe(u, N) {
    const re = new Float64Array(N * N), im = new Float64Array(N * N);
    for (let y = 0; y < N; y++) { const a = u[y * N + N - 1] - u[y * N]; re[y * N] += a; re[y * N + N - 1] -= a; }
    for (let x = 0; x < N; x++) { const a = u[(N - 1) * N + x] - u[x]; re[x] += a; re[(N - 1) * N + x] -= a; }
    const rr = new Float64Array(N), ri = new Float64Array(N);
    const pass = (rows, inv) => {
      for (let k = 0; k < N; k++) {
        for (let t = 0; t < N; t++) { const i = rows ? k * N + t : t * N + k; rr[t] = re[i]; ri[t] = im[i]; }
        fft2(rr, ri, N, inv);
        for (let t = 0; t < N; t++) { const i = rows ? k * N + t : t * N + k; re[i] = rr[t]; im[i] = ri[t]; }
      }
    };
    pass(true, false); pass(false, false);
    const cs = new Float64Array(N); for (let k = 0; k < N; k++) cs[k] = 2 * Math.cos(2 * Math.PI * k / N);
    for (let ky = 0; ky < N; ky++) for (let kx = 0; kx < N; kx++) {
      const i = ky * N + kx, d = cs[kx] + cs[ky] - 4;
      if (!kx && !ky) { re[i] = im[i] = 0; continue; }
      re[i] /= d; im[i] /= d;
    }
    pass(true, true); pass(false, true);
    const s = new Float32Array(N * N), k = 1 / (N * N);
    for (let i = 0; i < N * N; i++) s[i] = re[i] * k;
    return s;
  }
  // La inversa de la normal acumulada (aproximación racional por tramos) y la normal acumulada.
  function probit(p) {
    const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
    const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
    const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
    const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
    const q0 = Math.min(Math.max(p, 1e-7), 1 - 1e-7);
    if (q0 < 0.02425) { const q = Math.sqrt(-2 * Math.log(q0)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    if (q0 > 1 - 0.02425) { const q = Math.sqrt(-2 * Math.log(1 - q0)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    const q = q0 - 0.5, r = q * q;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }
  function normalCdf(x) {
    const t = 1 / (1 + 0.2316419 * Math.abs(x)), d = 0.3989422804014327 * Math.exp(-x * x / 2);
    const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    return x >= 0 ? 1 - p : p;
  }
  // Los ejes propios de una covarianza 3 × 3 (Jacobi): filas de E.
  function ejes3(C) {
    const A = C.slice(), V = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    for (let sweep = 0; sweep < 30; sweep++) {
      let off = Math.abs(A[1]) + Math.abs(A[2]) + Math.abs(A[5]);
      if (off < 1e-12) break;
      for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
        const apq = A[p * 3 + q];
        if (Math.abs(apq) < 1e-15) continue;
        const th = (A[q * 3 + q] - A[p * 3 + p]) / (2 * apq), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < 3; k++) { const akp = A[k * 3 + p], akq = A[k * 3 + q]; A[k * 3 + p] = c * akp - s * akq; A[k * 3 + q] = s * akp + c * akq; }
        for (let k = 0; k < 3; k++) { const apk = A[p * 3 + k], aqk = A[q * 3 + k]; A[p * 3 + k] = c * apk - s * aqk; A[q * 3 + k] = s * apk + c * aqk; }
        for (let k = 0; k < 3; k++) { const vkp = V[k * 3 + p], vkq = V[k * 3 + q]; V[k * 3 + p] = c * vkp - s * vkq; V[k * 3 + q] = s * vkp + c * vkq; }
      }
    }
    return [V[0], V[3], V[6], V[1], V[4], V[7], V[2], V[5], V[8]];   // (columnas de V → filas)
  }
  // La tesela al azar. src RGBA w × h → { data, w, h, ov:[banda, banda], periodo:[w, h], rama:'azar', banda }
  function teselaAzar(src, w, h, lineal) {
    const n = w * h, NS = 256, K = 3;
    // 1 · la parte suave, en 256 × 256 (cajas), restada agrandada (bilineal, dando la vuelta)
    const ch = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
    for (let i = 0; i < n; i++) { ch[0][i] = src[i * 4]; ch[1][i] = src[i * 4 + 1]; ch[2][i] = src[i * 4 + 2]; }
    for (let c = 0; c < K; c++) {
      const u = new Float32Array(NS * NS), cnt = new Float32Array(NS * NS), a = ch[c];
      for (let y = 0; y < h; y++) { const cy = Math.min(NS - 1, (y * NS / h) | 0); for (let x = 0; x < w; x++) { const k = cy * NS + Math.min(NS - 1, (x * NS / w) | 0); u[k] += a[y * w + x]; cnt[k]++; } }
      for (let k = 0; k < NS * NS; k++) u[k] /= Math.max(1, cnt[k]);
      const s = suaveDe(u, NS);
      for (let y = 0; y < h; y++) {
        const gy = (y + 0.5) * NS / h - 0.5, y0 = Math.floor(gy), fy = gy - y0, ya = ((y0 % NS) + NS) % NS, yb = (ya + 1) % NS;
        for (let x = 0; x < w; x++) {
          const gx = (x + 0.5) * NS / w - 0.5, x0 = Math.floor(gx), fx = gx - x0, xa = ((x0 % NS) + NS) % NS, xb = (xa + 1) % NS;
          a[y * w + x] -= (s[ya * NS + xa] * (1 - fx) + s[ya * NS + xb] * fx) * (1 - fy) + (s[yb * NS + xa] * (1 - fx) + s[yb * NS + xb] * fx) * fy;
        }
      }
    }
    // 2 · ejes propios del color
    const mu = [0, 0, 0], C = new Array(9).fill(0), step = Math.max(1, Math.floor(n / 65536));
    let m = 0;
    for (let i = 0; i < n; i += step) { for (let c = 0; c < 3; c++) mu[c] += ch[c][i]; m++; }
    for (let c = 0; c < 3; c++) mu[c] /= m;
    for (let i = 0; i < n; i += step) { const d = [ch[0][i] - mu[0], ch[1][i] - mu[1], ch[2][i] - mu[2]]; for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) C[r * 3 + q] += d[r] * d[q] / m; }
    const E = ejes3(C), P = [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
    for (let i = 0; i < n; i++) { const d0 = ch[0][i] - mu[0], d1 = ch[1][i] - mu[1], d2 = ch[2][i] - mu[2]; for (let e = 0; e < 3; e++) P[e][i] = E[e * 3] * d0 + E[e * 3 + 1] * d1 + E[e * 3 + 2] * d2; }
    // la máscara: 0 en el borde (la copia corrida), 1 por dentro (la imagen); banda de un 12 % del lado
    // corto que se ondula con un ruido lento
    const B = Math.max(6, Math.round(0.12 * Math.min(w, h))), wm = new Float32Array(n);
    const ruido = (x, y) => 0.5 + 0.25 * Math.sin(x * 0.021 + 1.7 * Math.sin(y * 0.013)) + 0.25 * Math.sin(y * 0.017 + 1.3 * Math.sin(x * 0.011 + 2));
    let bandN = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const d = Math.min(x, w - 1 - x, y, h - 1 - y), d0 = 1 + 0.6 * B * ruido(x, y), t = clamp((d - d0) / B, 0, 1), v = t * t * (3 - 2 * t);
      wm[y * w + x] = v; if (v > 0 && v < 1) bandN++;
    }
    // 3 · cada eje: su histograma (tabla de 4096 tramos) a una gaussiana y de vuelta
    const out = new Uint8ClampedArray(n * 4), hw = w >> 1, hh = h >> 1, Q = [];
    for (let e = 0; e < 3; e++) {
      const a = P[e], sample = new Float32Array(Math.ceil(n / step));
      let lo = Infinity, hi = -Infinity, j = 0;
      for (let i = 0; i < n; i += step) { sample[j++] = a[i]; if (a[i] < lo) lo = a[i]; if (a[i] > hi) hi = a[i]; }
      for (let i = 0; i < n; i++) { if (a[i] < lo) lo = a[i]; if (a[i] > hi) hi = a[i]; }
      const sorted = sample.subarray(0, j).sort(), NB = 4096, span = Math.max(1e-6, hi - lo), cdf = new Float32Array(NB + 1);
      let r = 0;
      for (let b = 0; b <= NB; b++) { const v = lo + span * b / NB; while (r < j && sorted[r] <= v) r++; cdf[b] = probit((r + 0.5) / (j + 1)); }
      const toG = v => { const g = (v - lo) / span * NB, b = Math.min(NB - 1, Math.max(0, g | 0)), f = clamp(g - b, 0, 1); return cdf[b] * (1 - f) + cdf[b + 1] * f; };
      const fromG = g => { const p = normalCdf(clamp(g, -3.2, 3.2)) * (j - 1), i0 = Math.min(j - 2, Math.max(0, p | 0)), f = clamp(p - i0, 0, 1); return sorted[i0] * (1 - f) + sorted[i0 + 1] * f; };
      const res = new Float32Array(n);
      for (let y = 0; y < h; y++) { const ys = (y + hh) % h; for (let x = 0; x < w; x++) {
        const i = y * w + x, v = wm[i], b = a[ys * w + (x + hw) % w];
        if (v >= 1) res[i] = a[i]; else if (v <= 0) res[i] = b;
        else if (lineal) res[i] = v * a[i] + (1 - v) * b;                                   // (pruebas: la mezcla de siempre)
        else { const g = (v * toG(a[i]) + (1 - v) * toG(b)) / Math.sqrt(v * v + (1 - v) * (1 - v)); res[i] = fromG(g); }
      } }
      Q.push(res);
    }
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) out[i * 4 + c] = mu[c] + E[c] * Q[0][i] + E[3 + c] * Q[1][i] + E[6 + c] * Q[2][i];
    for (let i = 0; i < n; i++) out[i * 4 + 3] = 255;
    // (fuera de la banda va el original sin la parte suave; la banda queda para las pruebas)
    const banda = new Uint8Array(n); for (let i = 0; i < n; i++) banda[i] = wm[i] >= 1 ? 2 : wm[i] > 0 ? 1 : 0;
    return { data: out, w, h, ov: [B, B], periodo: [w, h], rama: 'azar', banda, bandaN: bandN };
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
uniform float uFlat, uSharp, uMode, uMirror, uOv, uDim, uGk;
vec2 srcUv(vec2 r) { vec3 p = uH * vec3(r, 1.0); return p.xy / p.z; }
vec3 lit(vec2 r) {
  vec3 c = texture2D(uSrc, srcUv(r)).rgb;
  vec3 g = texture2D(uGain, r).rgb * uGk;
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
    // (lo que queda fuera de la zona que se va a guardar, en penumbra: la zona se ve sin letreros)
    if (uDim > 0.0 && (r.x < 0.0 || r.y < 0.0 || r.x > 1.0 || r.y > 1.0)) c *= uDim;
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
      for (const name of ['uSrc', 'uGain', 'uH', 'uFit', 'uOff', 'uPx', 'uReps', 'uFlat', 'uSharp', 'uMode', 'uMirror', 'uOv', 'uDim', 'uGk']) u[name] = gl.getUniformLocation(prog, name);
      gl.uniform1i(u.uSrc, 0); gl.uniform1i(u.uGain, 1);
      Object.assign(G, { gl, prog, u, gainKey: null });
      return true;
    } catch (error) { console.warn('ESCÁNER: sin gráfica', error); G.failed = true; G.gl = null; return false; }
  }
  function release() {
    const gl = G.gl;
    if (gl) { const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); }
    G.gl = null; G.canvas = null; G.gainKey = null; G.fbo = null;
    if (W.worker) { try { W.worker.terminate(); } catch (_) {} W.worker = null; W.busy = false; }
    sensorOff();
    try { document.body.classList.remove('con-rapidas-esc'); } catch (_) {}
  }
  const gainBytes = new Uint8Array(GRID * GRID * 4);
  function uploadGain(gain) {
    const gl = G.gl;
    if (G.gainKey === gain) { gl.uniform1f(G.u.uGk, G.gk || 2); return; }
    // (en 8 bits: ganancias hasta ×2 de fábrica; con la linterna, hasta ×4 —la escala va al sombreador—)
    let top = 0; for (let k = 0; k < GRID * GRID * 3; k++) if (gain[k] > top) top = gain[k];
    G.gk = top > 1.99 ? 4 : 2;
    gl.uniform1f(G.u.uGk, G.gk);
    for (let k = 0; k < GRID * GRID; k++) { for (let c = 0; c < 3; c++) gainBytes[k * 4 + c] = Math.round(clamp(gain[k * 3 + c] / G.gk, 0, 1) * 255); gainBytes[k * 4 + 3] = 255; }
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, G.gain);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, GRID, GRID, 0, gl.RGBA, gl.UNSIGNED_BYTE, gainBytes);
    G.gainKey = gain;
  }
  const FLAT_GAIN = (() => { const g = new Float32Array(GRID * GRID * 3); g.fill(1); return g; })();
  // Pinta en el lienzo de la gráfica (w × h) el rectángulo enderezado. o: { quad (fracciones de la zona
  // visible), crop [sx, sy, sw, sh] en puntos de la fuente, aspect, gain, flat, sharp, mode, mirror, fit }.
  function drawRect(source, srcW, srcH, w, h, o) {
    const gl = G.gl, u = G.u;
    // (o.fbo: a un búfer aparte del tamaño que sea, sin tocar el lienzo del visor: el barrido)
    gl.bindFramebuffer(gl.FRAMEBUFFER, o.fbo || null);
    if (!o.fbo && (G.canvas.width !== w || G.canvas.height !== h)) { G.canvas.width = w; G.canvas.height = h; }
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
    gl.uniform1f(u.uDim, o.dim || 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  // (cover) qué fracción del rectángulo (de proporción ar) cabe en una salida de proporción outA
  const coverFit = (ar, outA) => (ar > outA ? [outA / ar, 1] : [1, ar / outA]);
  // (v136, el visor de PLANA: el rectángulo entero a la vista, con un margen en penumbra alrededor)
  const containFit = (ar, outA, m) => (ar > outA ? [m, m * ar / outA] : [m * outA / ar, m]);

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
  // La zona visible a lado largo «long» (RGBA), para medir en grande.
  function imagenGrande(source, crop, long) {
    const [sx, sy, sw, sh] = crop, k = Math.min(1, long / Math.max(sw, sh)), bw = Math.max(16, Math.round(sw * k)), bh = Math.max(16, Math.round(sh * k));
    const c = document.createElement('canvas'); c.width = bw; c.height = bh;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(source, sx, sy, sw, sh, 0, 0, bw, bh);
    const px = x.getImageData(0, 0, bw, bh).data; c.width = c.height = 1;
    return { px, w: bw, h: bh };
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
    // (PARED: el giro que queda, si la textura se repite; cada 0,6 s en el visor)
    if (px && st.geo && !st.found && (!st.yawAt || performance.now() - st.yawAt > 600)) { st.yawAt = performance.now(); medirGuinada(st, sampler(px, dw, dh, st.geo.crop), 128); }
    // (la luz se mide en la zona con que se va a pintar: sin cuadrilátero, la de la gravedad si la hay)
    if (px) {
      const z = st.geo ? zona(st, st.geo.srcW, st.geo.srcH, st.geo.crop, st.geo.mirror, st.geo.up) : null, view = z ? z.view : st.view;
      st.gain = gainsOf(px, dw, dh, view);
      // (¿es una textura? la luz pareja va por k, que se mueve sin brincos)
      const t = texturaDe(px, dw, dh, view); st.tex = t; st.k = st.k == null ? t.k : st.k + (t.k - st.k) * 0.35;
    }
    st.detAt = performance.now();
  }
  // La luz (bilineal) de una imagen RGBA dw × dh que cubre crop, en puntos de la fuente.
  function sampler(px, dw, dh, crop) {
    const [sx, sy, sw, sh] = crop, kx = dw / sw, ky = dh / sh;
    return (x, y) => {
      const X = clamp((x - sx) * kx - 0.5, 0, dw - 1.001), Y = clamp((y - sy) * ky - 0.5, 0, dh - 1.001), x0 = X | 0, y0 = Y | 0, fx = X - x0, fy = Y - y0;
      const l = i => px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114, i0 = (y0 * dw + x0) * 4;
      return (l(i0) * (1 - fx) + l(i0 + 4) * fx) * (1 - fy) + (l(i0 + dw * 4) * (1 - fx) + l(i0 + dw * 4 + 4) * fx) * fy;
    };
  }
  // El giro de PARED de st (st.guinada, radianes; 0 si no se deja medir).
  function medirGuinada(st, lum, rows) {
    const geo = st.geo, upc = upCamara(geo.up, geo.mirror);
    const g0 = upc ? zonaGravedad(upc, geo.srcW, geo.srcH, geo.crop, st.modoG, null, 0) : null;
    const m = g0 && g0.modo === 'pared' ? guinadaPeriodica(lum, g0, rows) : null, psi = m == null ? null : -m;   // (el giro que la deshace)
    if (psi == null) { st.yawMiss = (st.yawMiss || 0) + 1; if (st.yawMiss >= 2 || !st.guinada) st.guinada = 0; }
    else { st.yawMiss = 0; st.guinada = st.guinada ? st.guinada + (psi - st.guinada) * 0.5 : psi; }
    return psi;
  }
  // La zona con que se pinta: el cuadrilátero si lo hay (manda; si sus esquinas no dicen la focal, su
  // proporción sale de la gravedad); si no, la de la gravedad; si no, el cuadro entero.
  // → { view, aspect, modo: 'bordes' | 'mesa' | 'pared' | 'libre', from, dims, g }
  function zona(st, srcW, srcH, crop, mirror, up) {
    const [, , sw, sh] = crop;
    const g = CFG.gravedad ? zonaGravedad(upCamara(up, mirror), srcW, srcH, crop, st.modoG, null, st.guinada || 0) : null;
    if (g) st.modoG = g.modo;
    if (st.found || !g) {
      const view = st.view || st.quad, dims = aspectOf(view.map((v, i) => v * (i % 2 ? sh : sw)), sw, sh);
      let aspect = dims.aspect, from = dims.from;
      if (st.found && from === 'tipica' && g) { const ag = aspectoGravedad(g, view, crop); if (ag) { aspect = ag; from = 'gravedad'; } }
      return { view, aspect, modo: st.found ? 'bordes' : 'libre', from, dims, g };
    }
    return { view: g.quad, aspect: g.aspect, modo: g.modo, from: 'gravedad', dims: null, g };
  }
  // Una toma con esquinas afinadas y perspectiva clara enseña la focal (se recuerda para la gravedad).
  function learnFocal(st, z, srcW, srcH, crop) {
    if (CFG.gravedad && st.found && st.refined && z && z.dims && z.dims.from === 'esquinas' && z.dims.tilt >= 15) recordFocal(z.dims.k * Math.max(crop[2], crop[3]) / Math.max(srcW, srcH));
  }
  function detectNow(st, source, crop) {
    const img = detImage(source, crop), t0 = performance.now();
    const r = detectarQuad(img.px, img.w, img.h, linterna());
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
    W.worker.postMessage({ px, w: img.w, h: img.h, seq: S.dets, sinTextura: linterna() }, [px.buffer]);
  }
  // v137: el visor enseña la cámara tal cual —lo visible, sin buscar bordes ni enderezar— con la luz pareja
  // y el detalle afinado, y eso es lo que se escanea. CONTINUA: la zona (lo visible o el recuadro) repetida.
  // Lo único que se pinta encima de la imagen responde a un toque: la pasada al escanear, la textura
  // elegida con la galería abierta y la guía mientras se barre. El recuadro va en su capa (§7).
  function renderEscaner(source, srcW, srcH, ctx, mirror, variant, options) {
    if (!ensureGl()) return false;
    const t0 = performance.now(), o = options || {}, capture = o.path === 'capture';
    const outW = Math.max(1, Math.round(o.outW || ctx.canvas.width)), outH = Math.max(1, Math.round(o.outH || ctx.canvas.height));
    const crop = typeof cropCoordsForDims === 'function' ? cropCoordsForDims(srcW, srcH, outW, outH) : [0, 0, srcW, srcH];
    const flat = o.luz == null ? 1 : clamp(+o.luz, 0, 1), sharp = (o.detalle == null ? 0.45 : clamp(+o.detalle, 0, 1)) * 0.9;
    let st = states.get(source);
    if (!st) { st = {}; if (!capture) states.set(source, st); }
    if (!capture && o.own) { sensorOn(); tick(); }
    const tiled = variant === 'CONTINUA' || variant === 'TEXTURA', zq = o.own && REC.on ? recQuad(mirror) : ENTERO, quad = tiled ? zq : ENTERO;
    // (la luz se mide en lo que se pinta cada LUZ_MS y se acerca sin brincos: con la cámara quieta, nada cambia)
    // (grabando video, la del arranque de la toma: solo una zona nueva se mide)
    const tomaQuieta = !!(globalThis.flipToma && globalThis.flipToma.activa > 0);
    if (!st.gain || st.quadKey !== quad.join() || (!tomaQuieta && performance.now() - (st.detAt || 0) > LUZ_MS)) medirLuz(st, source, srcW, srcH, crop, quad, mirror);
    const kTex = st.k == null ? 1 : st.k, flatK = flat * (CFG.mideTextura ? kTex : 1);
    if (o.own) { S.modo = st.modoG || 'libre'; S.from = st.modoG ? 'gravedad' : null; S.k = kTex; S.flat = flat; S.sharp = sharp; }
    const cap = capture ? PHOTO_CAP : PREVIEW_CAP, k = Math.min(1, cap / Math.max(outW, outH));
    const w = Math.max(16, Math.round(outW * k)), h = Math.max(16, Math.round(outH * k));
    const ar = zoneAspect(quad, crop), reps = tiled ? (() => { const across = 2, tw = w / across, th = tw / ar; return [across, h / th]; })() : null;
    // (con la galería de texturas abierta, el visor enseña la elegida grande y repetida)
    const viendo = !capture && o.own && window.flipTexturas && typeof flipTexturas._mirando === 'function' ? flipTexturas._mirando() : null;
    drawRect(source, srcW, srcH, w, h, { quad, crop, gain: st.gain, flat: flatK, sharp, mode: tiled ? 1 : 0, mirror, fit: [1, 1], reps, dim: 0 });
    ctx.save();
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(G.canvas, 0, 0, outW, outH);
    ctx.restore();
    if (viendo) drawVista(ctx, viendo, outW, outH);
    // (la pasada de luz al escanear recorre lo que se escanea: el recuadro, o lo visible)
    const zr = !tiled && o.own && REC.on ? [REC.x * outW, REC.y * outH, (REC.x + REC.w) * outW, (REC.y + REC.h) * outH] : [0, 0, outW, outH];
    const tp = SCAN.at && !capture && o.own ? (performance.now() - SCAN.at) / SCAN_MS : 9;
    if (tp < 1.25 && !viendo) drawPasada(ctx, zr, tp);
    // (en un barrido: cada dos cuadros, uno al mosaico; arriba a la izquierda, lo que ya se juntó)
    if (!capture && o.own && BAR.on && (BAR.skip ^= 1)) { try { barAlimenta(source, srcW, srcH, crop, mirror, liveUp()); } catch (error) { console.warn('ESCÁNER: barrido', error); } }
    if (!capture && o.own && !viendo && BAR.on && BAR.keys.length) drawGuia(ctx, outW, outH);
    if (!capture && o.own && REC.on) recPlace();
    // (sin la llave escanea —como en la v135—, una foto de la cámara propia deja la textura de su zona)
    if (capture && o.own && !o.motion && !CFG.escanea) { try { keepShot(source, srcW, srcH, crop, { gain: st.gain, view: zq, quad: zq, found: false }, flatK, sharp, zoneAspect(zq, crop)); } catch (error) { console.warn('ESCÁNER: no se guardó la textura', error); } }
    S.frame++;
    S.ms += (performance.now() - t0 - S.ms) * 0.1;
    return true;
  }
  // La proporción de una zona sin perspectiva (un rectángulo de lo visible), en puntos de la fuente.
  const zoneAspect = (q, crop) => Math.max(1e-3, (q[2] - q[0]) * crop[2]) / Math.max(1e-3, (q[5] - q[1]) * crop[3]);
  // La luz pareja del visor: la ganancia de la rejilla sobre lo que se pinta, acercada a la de antes (una
  // zona nueva empieza de cero), y si es una textura (k). Y, solo para decirlo, lo que hará la gravedad al escanear.
  const LUZ_MS = 140;
  function medirLuz(st, source, srcW, srcH, crop, quad, mirror) {
    const img = detImage(source, crop), g = gainsOf(img.px, img.w, img.h, quad), t = texturaDe(img.px, img.w, img.h, quad), key = quad.join(), same = !!st.gain && st.quadKey === key;
    if (same) for (let i = 0; i < g.length; i++) g[i] = st.gain[i] + (g[i] - st.gain[i]) * 0.35;
    // (la misma ganancia que ya está —cámara quieta—: se deja la de antes y la gráfica no la vuelve a subir)
    let moved = !same;
    if (same) for (let i = 0; i < g.length && !moved; i++) if (Math.abs(g[i] - st.gain[i]) > 1e-4) moved = true;
    if (moved) st.gain = g;
    st.quadKey = key; st.tex = t;
    st.k = st.k == null || !same ? t.k : Math.abs(t.k - st.k) < 1e-3 ? st.k : st.k + (t.k - st.k) * 0.35;
    st.detAt = performance.now();
    const zg = CFG.gravedad ? zonaGravedad(upCamara(liveUp(), mirror), srcW, srcH, crop, st.modoG, null, 0) : null;
    st.modoG = zg ? zg.modo : null;
  }
  // Cada 200 ms mientras ESCÁNER pinta: el disparador dice ESCANEAR, la LUZ al día, el recuadro en su sitio.
  // (v137: ya no hay ficha de estado —MESA, PARED, BORDES, NIVEL— que cambie sola)
  const FICHA = { key: '', since: 0, at: 0 };
  function tick() {
    const t = now();
    escVivo();
    if (t - FICHA.at < 200) return;
    FICHA.at = t;
    escBoton(true); luzSync(); recSync();
    if (!document.body.classList.contains('con-rapidas-esc') && document.querySelector('.tex-rapidas, .tex-teclas')) bandaCss();
  }
  // (con las teclas de ESCÁNER en la banda, el nombre de la variante cede sitio como con las teclas rápidas de otras cámaras)
  function bandaCss() {
    if (!document.getElementById('escFichaCss')) {
      const css = document.createElement('style'); css.id = 'escFichaCss';
      css.textContent = 'body[data-piel="interfaz"].con-rapidas-esc .si-banda-cabeza{grid-template-columns:minmax(56px,1fr) 0 auto auto;column-gap:8px}' +
        'body[data-piel="interfaz"].con-rapidas-esc .si-variante{min-width:0}body[data-piel="interfaz"].con-rapidas-esc .si-variante b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
        'body[data-piel="interfaz"].con-rapidas-esc .si-abrir span{display:none}body[data-piel="interfaz"].con-rapidas-esc .si-abrir{min-width:40px;justify-content:center}' +
        '@media (orientation:landscape) and (max-height:540px){body[data-piel="interfaz"].con-rapidas-esc .si-banda-cabeza{grid-template-columns:1fr auto auto}body[data-piel="interfaz"].con-rapidas-esc .si-abrir{grid-column:3}}';
      document.head.appendChild(css);
    }
    document.body.classList.add('con-rapidas-esc');
  }

  // ══ El disparo ═════════════════════════════════════════════════════════════
  const esPaginaVar = v => v !== 'CONTINUA' && v !== 'TEXTURA';
  // El rectángulo enderezado a la medida de la biblioteca (lado largo hasta maxLong, sin pasar del
  // detalle que la fuente tiene de verdad), leído de la gráfica: { data, w, h }.
  function rectPixels(source, srcW, srcH, crop, quad, gain, flat, sharp, ar, upload, mirror, maxLong) {
    const [, , sw, sh] = crop;
    const q = quad.map((v, i) => v * (i % 2 ? sh : sw)), side = (a, b) => Math.hypot(q[a * 2] - q[b * 2], q[a * 2 + 1] - q[b * 2 + 1]);
    const span = Math.max(side(0, 1), side(3, 2), side(0, 3), side(1, 2));
    const long = Math.round(clamp(span, 64, maxLong || LIB_LONG)), w = ar >= 1 ? long : Math.max(16, Math.round(long * ar)), h = ar >= 1 ? Math.max(16, Math.round(long / ar)) : long;
    // (mirror: como la ve el visor de la cámara de frente)
    drawRect(source, srcW, srcH, w, h, { quad, crop, gain, flat, sharp, mode: 0, mirror: !!mirror, fit: [1, 1], upload });
    const gl = G.gl, raw = new Uint8Array(w * h * 4), data = new Uint8ClampedArray(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, raw);
    for (let y = 0; y < h; y++) data.set(raw.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);   // (la gráfica lee de abajo arriba)
    return { data, w, h };
  }
  // Los rasgos con que la biblioteca la describe (y CLON la busca): los de la tesela por el periodo, como
  // en la v135, también cuando la imagen guardada es la de la rama al azar (la misma textura; así lo que
  // encuentra parecida() no cambia).
  function rasgosDe(lib, tile, rect) {
    const t = tile.rama === 'azar' ? teselaPeriodo(rect.data, rect.w, rect.h) : tile;
    return lib.rasgos(t.data, t.w, t.h);
  }
  const toCanvas = img => { const c = document.createElement('canvas'); c.width = img.w; c.height = img.h; const x = c.getContext('2d'); const im = x.createImageData(img.w, img.h); im.data.set(img.data); x.putImageData(im, 0, 0); return c; };
  // Un escaneo entero de una imagen suelta (pruebas, y la foto): zona, de frente, luz, tesela, rasgos.
  function escanear(source, opts) {
    const o = opts || {};
    if (!ensureGl()) return null;
    const srcW = source.videoWidth || source.width, srcH = source.videoHeight || source.height;
    let crop = o.crop || [0, 0, srcW, srcH];
    // (v137) opts.recuadro [x, y, ancho, alto] en fracciones de lo visible: solo esa zona
    if (Array.isArray(o.recuadro) && o.recuadro.length === 4) { const [rx, ry, rw, rh] = o.recuadro; crop = [crop[0] + rx * crop[2], crop[1] + ry * crop[3], rw * crop[2], rh * crop[3]]; }
    const t0 = performance.now();
    // la gravedad: la que se le pase (opts.arriba, en los ejes del aparato; null, ninguna) o la del sensor
    const up = o.arriba !== undefined ? o.arriba : liveUp(), mirror = !!o.espejo;
    TORCH_FORZADA = o.linterna == null ? null : !!o.linterna;
    try { return escanearCon(source, o, srcW, srcH, crop, t0, up, mirror); } finally { TORCH_FORZADA = null; }
  }
  function escanearCon(source, o, srcW, srcH, crop, t0, up, mirror) {
    const pagina = o.modo === 'pagina' || o.continua === false;
    let st0 = { geo: { srcW, srcH, crop, mirror, up } };
    if (o.quad) { st0.quad = o.quad.slice(); st0.found = true; st0.view = pagina ? st0.quad.slice() : inset(st0.quad, INSET); const img = detImage(source, crop); st0.gain = gainsOf(img.px, img.w, img.h, st0.view); }
    // (v137: el cuadrilátero automático solo si se pide; si no, lo visible entero —o el recuadro—, como en el visor)
    else if (o.detectar === true) detectNow(st0, source, crop);
    else { const q = o.detectar === false ? FULL : ENTERO; st0.quad = q.slice(); st0.view = st0.quad; st0.found = false; const img = detImage(source, crop); st0.gain = gainsOf(img.px, img.w, img.h, st0.view); }
    const st = (o.afinar === false || (pagina && o.quad && o.afinar !== true)) ? st0 : sharpened(st0, source, crop);
    // (PARED: el giro que queda, medido otra vez en la imagen grande)
    if (!st.found && CFG.gravedad && up && !mirror) { const b = imagenGrande(source, crop, 1024); st.guinada = 0; st.yawMiss = 0; medirGuinada(st, sampler(b.px, b.w, b.h, crop), 256); }
    const z = zona(st, srcW, srcH, crop, mirror, up), img = detImage(source, crop);
    const gain = !st.found && z.g ? gainsOf(img.px, img.w, img.h, z.view) : st.gain, tex = texturaDe(img.px, img.w, img.h, z.view);
    if (o.aprende !== false) learnFocal(st, z, srcW, srcH, crop);
    const luzReq = o.luz == null ? 1 : o.luz;
    const flat = luzReq * (CFG.mideTextura ? tex.k : 1), sharp = (o.detalle == null ? 0.45 : o.detalle) * 0.9;
    // En PÁGINA: si es documento (tex.k < 0.5), se usa aplanado de documento (sin apagar luz por k=0 ni lavar fotos);
    // si es textura homogénea encuadrada en plano (tex.k >= 0.5), se conserva el aplanado v149 para que al pasarla
    // a REPETIDA en la galería dé la misma tesela que PLANA en v149 (±1 nivel).
    const esDoc = pagina && tex.k < 0.5;
    const maxLong = pagina ? (tex.k >= 0.5 ? LIB_LONG : PHOTO_CAP) : LIB_LONG;
    const rect = rectPixels(source, srcW, srcH, crop, z.view, gain, esDoc ? 0 : flat, sharp, z.aspect, true, !!o.espejoSalida, maxLong);
    if (flat > 0 && linterna()) quitaBrillo(rect.data, rect.w, rect.h);
    if (esDoc) { if (luzReq > 0) aplanarDocumento(rect.data, rect.w, rect.h, luzReq); }
    else if (flat > 0) aplanar(rect.data, rect.w, rect.h, flat);
    const t1 = performance.now();
    const tile = pagina && o.sinTesela ? null : tesela(rect.data, rect.w, rect.h);
    const t2 = performance.now();
    const rasgos = window.flipTexturas && flipTexturas.rasgos ? (tile ? rasgosDe(flipTexturas, tile, rect) : flipTexturas.rasgos(rect.data, rect.w, rect.h)) : null;
    return {
      quad: st.quad.map(v => +v.toFixed(4)), vista: z.view.map(v => +v.toFixed(5)), modo: z.modo, guinada: +((st.guinada || 0) * 180 / Math.PI).toFixed(2), found: !!st.found, afinada: !!st.refined, deteccion: st0.last || null,
      aspecto: +z.aspect.toFixed(4), focal: z.from, textura: tex, kf: z.g ? +z.g.kf.toFixed(4) : z.dims ? +z.dims.k.toFixed(4) : null,
      rect: o.canvas === false ? rect : toCanvas(rect), tesela: tile ? (o.canvas === false ? tile : toCanvas(tile)) : null,
      continua: !pagina,
      costura: { cruda: costura(rect.data, rect.w, rect.h), tesela: tile ? costura(tile.data, tile.w, tile.h) : null }, periodo: tile ? tile.periodo : null, rama: tile ? (tile.rama || null) : 'pagina',
      rasgos, crop: crop.map(v => +v.toFixed(2)), ms: { rect: Math.round(t1 - t0), tesela: Math.round(t2 - t1) },
    };
  }
  // La foto de ESCÁNER: el rectángulo y la tesela se arman ya (en el mismo toque, de la toma) y se
  // guardan en la biblioteca sin hacer esperar a la foto.
  function keepShot(source, srcW, srcH, crop, st, flat, sharp, ar) {
    if (S.lastSave && Date.now() - S.lastSave.at < 700) return;     // (una foto que se pinta dos veces entra una vez)
    const rect = rectPixels(source, srcW, srcH, crop, st.view || st.quad, st.gain, flat, sharp, ar, false);
    if (flat > 0) aplanar(rect.data, rect.w, rect.h, flat);
    const tile = tesela(rect.data, rect.w, rect.h);
    const lib = window.flipTexturas;
    S.lastSave = { at: Date.now(), w: tile.w, h: tile.h, found: !!st.found, aspect: +ar.toFixed(3) };
    if (!lib || typeof lib.add !== 'function') return;
    const rasgos = lib.rasgos ? rasgosDe(lib, tile, rect) : null;
    const rc = toCanvas(rect), tc = toCanvas(tile);
    Promise.all([lib.encode(tc), lib.encode(rc)])
      .then(([blob, cruda]) => lib.add({ blob, cruda, continua: true, rasgos }))
      .then(id => { S.saved++; S.lastSave.id = id; rc.width = rc.height = tc.width = tc.height = 0; })
      .catch(error => { if (!error || error.code !== 'llena') console.warn('ESCÁNER: no se guardó la textura', error); });   // (llena: lo dice la ficha)
  }

  // ══ 5 · EL BARRIDO (v136) ══════════════════════════════════════════════════
  // Mantener pulsado el disparador en ESCÁNER y pasar el teléfono sobre la superficie, como un escáner de
  // mano. Cada cuadro sale enderezado (la misma zona que el visor: gravedad, bordes o el cuadro entero) a
  // 720 de lado largo, a un búfer aparte de la gráfica; en una copia a un cuarto se registra contra el
  // cuadro clave vigente: la traslación por correlación de fase (FFT propia; de sus picos, el que casa con
  // lo que predice la velocidad: en una trama no salta un periodo) y luego traslación, giro, escala,
  // ganancia y nivel por Gauss-Newton. Un cuadro movido (nitidez < 70 % de la mejor reciente) o que no
  // casa se descarta. Cuando el cuadro se aleja del clave (un tercio del lado, un 8 % de escala o 6° de
  // giro) pasa a ser el clave nuevo, con su lugar en el mosaico a la escala del primero.
  // Al soltar, cada clave se registra también contra los que se le enciman (no solo el anterior) y todos
  // los lugares se resuelven a la vez por mínimos cuadrados (el error de cierre se reparte). El mosaico,
  // hasta 2048 de lado, se arma punto por punto con una media recortada por la luz: fuera la cuarta parte
  // más oscura de lo que vieron los claves en ese punto (la sombra del teléfono, que se mueve con él) y la
  // ══ 5 · EL BARRIDO (v150): escáner de mano completo ════════════════════════
  // Claves compactas en YCbCr 4:2:0 (1,5 B/px → 48 claves de 800 ≈ 34 MB, bajo el tope de 120 MB),
  // rechazo relativo de desenfoque (sin BAR.best global que fallaba en zonas lisas/cielo), registro
  // multiescala con reenganche, cierre global de vueltas y mezcla por teselas 64×64 (≤ 3 s a ×4).
  const BAR_KEY = 800, BAR_F = 4, BAR_KEYS = 48, BAR_OUT = 2240, BAR_HOLD = 380;
  const BAR = { on: false, keys: [], K: null, T: null, Tp: null, n: 0, usados: 0, movidos: 0, perdidos: 0, lastNit: 0, estadoCur: 'sigue', ms: 0, msMax: 0, skip: 0, zona0: null, last: null, arm: 0, mute: 0, uniendo: false, resultado: null };
  const ID = { a: 1, b: 0, x: 0, y: 0 };
  const simC = (S, R) => ({ a: S.a * R.a - S.b * R.b, b: S.a * R.b + S.b * R.a, x: S.a * R.x - S.b * R.y + S.x, y: S.b * R.x + S.a * R.y + S.y });
  const simI = S => { const d = S.a * S.a + S.b * S.b, a = S.a / d, b = -S.b / d; return { a, b, x: -(a * S.x - b * S.y), y: -(b * S.x + a * S.y) }; };
  const simP = (S, x, y) => [S.a * x - S.b * y + S.x, S.b * x + S.a * y + S.y];
  const simK = (S, k) => ({ a: S.a, b: S.b, x: S.x * k, y: S.y * k });               // (las mismas coordenadas a otra escala)
  const pow2 = n => { let p = 1; while (p < n) p <<= 1; return p; };
  function packYuv420(rgba, w, h) {
    const cw = (w + 1) >> 1, ch = (h + 1) >> 1;
    const Y = new Uint8Array(w * h), Cb = new Uint8Array(cw * ch), Cr = new Uint8Array(cw * ch);
    for (let y = 0; y < h; y++) {
      const row = y * w;
      for (let x = 0; x < w; x++) {
        const i = (row + x) * 4, r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
        Y[row + x] = (77 * r + 150 * g + 29 * b + 128) >> 8;
      }
    }
    for (let cy = 0; cy < ch; cy++) {
      const y0 = cy * 2, y1 = Math.min(h - 1, y0 + 1);
      for (let cx = 0; cx < cw; cx++) {
        const x0 = cx * 2, x1 = Math.min(w - 1, x0 + 1);
        const i00 = (y0 * w + x0) * 4, i10 = (y0 * w + x1) * 4, i01 = (y1 * w + x0) * 4, i11 = (y1 * w + x1) * 4;
        const r = (rgba[i00] + rgba[i10] + rgba[i01] + rgba[i11]) * 0.25;
        const g = (rgba[i00 + 1] + rgba[i10 + 1] + rgba[i01 + 1] + rgba[i11 + 1]) * 0.25;
        const b = (rgba[i00 + 2] + rgba[i10 + 2] + rgba[i01 + 2] + rgba[i11 + 2]) * 0.25;
        const o = cy * cw + cx;
        Cb[o] = clamp(Math.round(128 - 0.168736 * r - 0.331264 * g + 0.5 * b), 0, 255);
        Cr[o] = clamp(Math.round(128 + 0.5 * r - 0.418688 * g - 0.081312 * b), 0, 255);
      }
    }
    return { Y, Cb, Cr, cw, ch };
  }
  function miniOf(rgba, w, h) {
    const k = Math.min(1, 96 / Math.max(w, h)), mw = Math.max(8, Math.round(w * k)), mh = Math.max(8, Math.round(h * k));
    const c = document.createElement('canvas'); c.width = mw; c.height = mh;
    const x = c.getContext('2d'), im = x.createImageData(mw, mh), d = im.data;
    for (let j = 0; j < mh; j++) {
      const sy = Math.min(h - 1, Math.floor((j + 0.5) / k));
      for (let i = 0; i < mw; i++) {
        const sx = Math.min(w - 1, Math.floor((i + 0.5) / k)), si = (sy * w + sx) * 4, di = (j * mw + i) * 4;
        d[di] = rgba[si]; d[di + 1] = rgba[si + 1]; d[di + 2] = rgba[si + 2]; d[di + 3] = 255;
      }
    }
    x.putImageData(im, 0, 0);
    return c;
  }
  function fft2d(re, im, W, H, inv) {
    const rr = new Float64Array(Math.max(W, H)), ri = new Float64Array(Math.max(W, H));
    for (let y = 0; y < H; y++) { const o = y * W; for (let x = 0; x < W; x++) { rr[x] = re[o + x]; ri[x] = im[o + x]; } fft2(rr, ri, W, inv); for (let x = 0; x < W; x++) { re[o + x] = rr[x]; im[o + x] = ri[x]; } }
    const cr = new Float64Array(H), ci = new Float64Array(H);
    for (let x = 0; x < W; x++) { for (let y = 0; y < H; y++) { cr[y] = re[y * W + x]; ci[y] = im[y * W + x]; } fft2(cr, ci, H, inv); for (let y = 0; y < H; y++) { re[y * W + x] = cr[y]; im[y * W + x] = ci[y]; } }
  }
  // La luz a un cuarto (cajas de 4 × 4), su gradiente y su nitidez.
  function grisDe(d, w, h) {
    const gw = Math.floor(w / BAR_F), gh = Math.floor(h / BAR_F), g = new Float32Array(gw * gh);
    let sumL = 0;
    for (let y = 0; y < gh; y++) {
      const yBase = y * BAR_F;
      for (let x = 0; x < gw; x++) {
        const xBase = x * BAR_F;
        let s = 0;
        for (let j = 0; j < BAR_F; j++) {
          let o = ((yBase + j) * w + xBase) * 4;
          for (let i = 0; i < BAR_F; i++, o += 4) s += d[o] * 0.299 + d[o + 1] * 0.587 + d[o + 2] * 0.114;
        }
        const v = s * (1 / (BAR_F * BAR_F));
        g[y * gw + x] = v;
        sumL += v;
      }
    }
    let nit = 0;
    for (let y = 1; y < gh - 1; y++) {
      const r = y * gw;
      for (let x = 1; x < gw - 1; x++) { const i = r + x; nit += Math.abs(g[i + 1] - g[i - 1]) + Math.abs(g[i + gw] - g[i - gw]); }
    }
    // Luz normalizada en vecindad (quita sombra del teléfono que no se mueve con la hoja)
    const box = (a, R) => {
      const t = new Float32Array(gw * gh), o = new Float32Array(gw * gh);
      for (let y = 0; y < gh; y++) {
        const r = y * gw; let s = 0, c = 0;
        for (let x = 0; x <= R && x < gw; x++) { s += a[r + x]; c++; }
        for (let x = 0; x < gw; x++) {
          t[r + x] = s / c;
          const xo = x - R, xi = x + R + 1;
          if (xo >= 0) { s -= a[r + xo]; c--; }
          if (xi < gw) { s += a[r + xi]; c++; }
        }
      }
      for (let x = 0; x < gw; x++) {
        let s = 0, c = 0;
        for (let y = 0; y <= R && y < gh; y++) { s += t[y * gw + x]; c++; }
        for (let y = 0; y < gh; y++) {
          o[y * gw + x] = s / c;
          const yo = y - R, yi = y + R + 1;
          if (yo >= 0) { s -= t[yo * gw + x]; c--; }
          if (yi < gh) { s += t[yi * gw + x]; c++; }
        }
      }
      return o;
    };
    const m = box(g, 6), dv = new Float32Array(gw * gh);
    for (let i = 0; i < gw * gh; i++) { const dd = g[i] - m[i]; dv[i] = dd * dd; }
    const v = box(dv, 6), gn = new Float32Array(gw * gh);
    for (let i = 0; i < gw * gh; i++) gn[i] = (g[i] - m[i]) / Math.sqrt(v[i] + 4);
    const gx = new Float32Array(gw * gh), gy = new Float32Array(gw * gh);
    for (let y = 1; y < gh - 1; y++) {
      const r = y * gw;
      for (let x = 1; x < gw - 1; x++) { const i = r + x; gx[i] = (gn[i + 1] - gn[i - 1]) * 0.5; gy[i] = (gn[i + gw] - gn[i - gw]) * 0.5; }
    }
    return { g: gn, luz: g, gx, gy, w: gw, h: gh, nit: nit / 2 / Math.max(1, (gw - 2) * (gh - 2)), mean: sumL / Math.max(1, gw * gh), fft: null };
  }
  // Nitidez relativa en la zona que comparten F y K (distingue desenfoque real de zonas lisas como cielo o márgenes).
  // rx, ry: la misma razón por eje. Un cuadro movido pierde detalle en un eje y no lo gana en el otro; un cuadro
  // bueno que solo cambió de contenido pierde en uno y gana en el otro.
  function overlapSharp(F, K, T4) {
    let nf = 0, nk = 0, cnt = 0, xf = 0, yf = 0, xk = 0, yk = 0;
    const Fl = F.luz, Kl = K.luz, Fw = F.w, Kw = K.w, Kh = K.h;
    for (let y = 2; y < F.h - 2; y += 3) for (let x = 2; x < Fw - 2; x += 3) {
      const qx = T4.a * x - T4.b * y + T4.x, qy = T4.b * x + T4.a * y + T4.y;
      if (qx < 2 || qy < 2 || qx >= Kw - 2 || qy >= Kh - 2) continue;
      const fi = y * Fw + x, ki = ((qy | 0) * Kw) + (qx | 0);
      const dxf = Math.abs(Fl[fi + 1] - Fl[fi - 1]), dyf = Math.abs(Fl[fi + Fw] - Fl[fi - Fw]);
      const dxk = Math.abs(Kl[ki + 1] - Kl[ki - 1]), dyk = Math.abs(Kl[ki + Kw] - Kl[ki - Kw]);
      nf += dxf + dyf; nk += dxk + dyk; xf += dxf; yf += dyf; xk += dxk; yk += dyk;
      cnt++;
    }
    if (cnt < 40) return null;
    // (un eje casi sin detalle en la clave no dice nada: cuenta como igual)
    return { nf: nf / (2 * cnt), nk: nk / (2 * cnt), rx: xk / cnt > 1.5 ? xf / xk : 1, ry: yk / cnt > 1.5 ? yf / yk : 1, cnt };
  }
  // La correlación de fase de F contra K (a un cuarto): los picos { x, y, v } con F(p) ≈ K(p + (x, y)).
  function fftDe(A, PW, PH) {
    const re = new Float64Array(PW * PH), im = new Float64Array(PW * PH);
    let m = 0; for (let i = 0; i < A.g.length; i++) m += A.g[i]; m /= A.g.length;
    for (let y = 0; y < A.h; y++) { const wy = 0.5 - 0.5 * Math.cos(2 * Math.PI * (y + 0.5) / A.h); for (let x = 0; x < A.w; x++) re[y * PW + x] = (A.g[y * A.w + x] - m) * wy * (0.5 - 0.5 * Math.cos(2 * Math.PI * (x + 0.5) / A.w)); }
    fft2d(re, im, PW, PH, false);
    return { re, im, PW, PH };
  }
  function fase(F, K) {
    const PW = pow2(Math.max(F.w, K.w)), PH = pow2(Math.max(F.h, K.h));
    if (!K.fft || K.fft.PW !== PW || K.fft.PH !== PH) K.fft = fftDe(K, PW, PH);
    const f = fftDe(F, PW, PH), k = K.fft, n = PW * PH, re = new Float64Array(n), im = new Float64Array(n);
    for (let i = 0; i < n; i++) { const r = k.re[i] * f.re[i] + k.im[i] * f.im[i], q = k.im[i] * f.re[i] - k.re[i] * f.im[i], m = Math.hypot(r, q) || 1; re[i] = r / m; im[i] = q / m; }
    fft2d(re, im, PW, PH, true);
    const peaks = [];
    for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) {
      const v = re[y * PW + x]; if (v <= 0) continue;
      let top = true;
      for (let dy = -1; dy <= 1 && top; dy++) for (let dx = -1; dx <= 1; dx++) { if ((dx || dy) && re[((y + dy + PH) % PH) * PW + (x + dx + PW) % PW] > v) { top = false; break; } }
      if (top) peaks.push({ x: x > PW / 2 ? x - PW : x, y: y > PH / 2 ? y - PH : y, v });
    }
    return peaks.sort((a, b) => b.v - a.v).slice(0, 6).map(p => ({ ...p, v: p.v / n }));
  }
  // Gauss-Newton: el semejante T (de F a K, a un cuarto) más ganancia y nivel, desde T0. → { T, alfa, ncc, n }
  function afina(F, K, T0, iters) {
    const cx = F.w / 2, cy = F.h / 2;
    let a = T0.a, b = T0.b, [tx, ty] = simP(T0, cx, cy), al = 1, be = 0;
    const Kw = K.w, Kh = K.h, Kg = K.g, Kgx = K.gx, Kgy = K.gy, Fg = F.g, Fw = F.w, Fh = F.h;
    const H = new Float64Array(36), g = new Float64Array(6), J = new Float64Array(6);
    let n = 0;
    for (let it = 0; it < (iters || 10); it++) {
      H.fill(0); g.fill(0); n = 0;
      for (let y = 2; y < Fh - 2; y += 2) {
        const uy = y - cy, fRow = y * Fw;
        for (let x = 2; x < Fw - 2; x += 2) {
          const ux = x - cx, qx = a * ux - b * uy + tx, qy = b * ux + a * uy + ty;
          if (qx < 1 || qy < 1 || qx > Kw - 2 || qy > Kh - 2) continue;
          const x0 = qx | 0, y0 = qy | 0, fx = qx - x0, fy = qy - y0, i = y0 * Kw + x0, i2 = i + Kw;
          const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
          const kv = Kg[i] * w00 + Kg[i + 1] * w10 + Kg[i2] * w01 + Kg[i2 + 1] * w11;
          const kx = Kgx[i] * w00 + Kgx[i + 1] * w10 + Kgx[i2] * w01 + Kgx[i2 + 1] * w11;
          const ky = Kgy[i] * w00 + Kgy[i + 1] * w10 + Kgy[i2] * w01 + Kgy[i2 + 1] * w11;
          const r = al * kv + be - Fg[fRow + x];
          J[0] = al * kx; J[1] = al * ky; J[2] = al * (kx * ux + ky * uy); J[3] = al * (ky * ux - kx * uy); J[4] = kv; J[5] = 1;
          const wr = Math.abs(r) < 1 ? 1 : 1 / Math.abs(r);                  // (Huber: un brillo no tira del resto)
          for (let p = 0; p < 6; p++) { const wj = wr * J[p]; g[p] += wj * r; for (let q = p; q < 6; q++) H[p * 6 + q] += wj * J[q]; }
          n++;
        }
      }
      if (n < 50) return null;
      for (let p = 0; p < 6; p++) for (let q = 0; q < p; q++) H[p * 6 + q] = H[q * 6 + p];
      // Regularización suave de escala/giro (evita deriva de escala acumulada en barridos largos con perspectiva leve)
      const reg = n * 0.0015;
      H[2 * 6 + 2] += reg; g[2] += reg * (a - 1);
      H[3 * 6 + 3] += reg; g[3] += reg * b;
      const d = resuelve(H, g.map(v => -v), 6);
      if (!d) return null;
      tx += d[0]; ty += d[1]; a += d[2]; b += d[3]; al += d[4]; be += d[5];
      if (Math.abs(d[0]) + Math.abs(d[1]) < 0.01 && Math.abs(d[2]) + Math.abs(d[3]) < 1e-4) break;
    }
    let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0; n = 0;
    for (let y = 2; y < Fh - 2; y += 2) {
      const uy = y - cy, fRow = y * Fw;
      for (let x = 2; x < Fw - 2; x += 2) {
        const ux = x - cx, qx = a * ux - b * uy + tx, qy = b * ux + a * uy + ty;
        if (qx < 1 || qy < 1 || qx > Kw - 2 || qy > Kh - 2) continue;
        const x0 = qx | 0, y0 = qy | 0, fx = qx - x0, fy = qy - y0, i = y0 * Kw + x0, i2 = i + Kw;
        const u = Fg[fRow + x], v = (Kg[i] * (1 - fx) + Kg[i + 1] * fx) * (1 - fy) + (Kg[i2] * (1 - fx) + Kg[i2 + 1] * fx) * fy;
        sa += u; sb += v; saa += u * u; sbb += v * v; sab += u * v; n++;
      }
    }
    if (n < 40) return null;
    const cov = sab / n - sa * sb / (n * n), ncc = cov / Math.sqrt(Math.max(1e-9, (saa / n - sa * sa / (n * n)) * (sbb / n - sb * sb / (n * n))));
    return { T: { a, b, x: tx - (a * cx - b * cy), y: ty - (b * cx + a * cy) }, alfa: al, ncc, n };
  }
  // Ax = y (Gauss con pivote), A n × n por filas; null si es singular.
  function resuelve(A0, y0, n) {
    const A = Float64Array.from(A0), y = Float64Array.from(y0);
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r * n + c]) > Math.abs(A[p * n + c])) p = r;
      if (Math.abs(A[p * n + c]) < 1e-12) return null;
      if (p !== c) { for (let k = 0; k < n; k++) { const t = A[c * n + k]; A[c * n + k] = A[p * n + k]; A[p * n + k] = t; } const t = y[c]; y[c] = y[p]; y[p] = t; }
      for (let r = c + 1; r < n; r++) { const f = A[r * n + c] / A[c * n + c]; if (!f) continue; for (let k = c; k < n; k++) A[r * n + k] -= f * A[c * n + k]; y[r] -= f * y[c]; }
    }
    const x = new Float64Array(n);
    for (let r = n - 1; r >= 0; r--) { let s = y[r]; for (let k = r + 1; k < n; k++) s -= A[r * n + k] * x[k]; x[r] = s / A[r * n + r]; }
    return x;
  }
  // F contra K desde una predicción Tp (de F a K, en puntos del clave): intenta Gauss-Newton directo
  // desde la predicción (sin FFT cuando el movimiento es fluido); si no engancha, usa fase con ventana amplia.
  function registra(F, K, Tp, forcePhase) {
    const T4 = simK(Tp, 1 / BAR_F);
    let r = !forcePhase ? afina(F, K, T4, 8) : null;
    if (r && r.ncc >= 0.72) { r.T = simK(r.T, BAR_F); return r; }
    const want = simP(T4, 0, 0), peaks = fase(F, K), sig = 0.38 * Math.max(F.w, F.h);
    const ranked = peaks.map(p => ({ p, s: p.v * Math.exp(-((p.x - want[0]) ** 2 + (p.y - want[1]) ** 2) / (2 * sig * sig)) }))
      .sort((u, v) => v.s - u.s).slice(0, 3);
    const c = [F.w / 2, F.h / 2];
    for (const item of ranked) {
      const at = [c[0] + item.p.x, c[1] + item.p.y];
      const T0 = { a: T4.a, b: T4.b, x: at[0] - (T4.a * c[0] - T4.b * c[1]), y: at[1] - (T4.b * c[0] + T4.a * c[1]) };
      const cand = afina(F, K, T0, 10);
      if (cand && (!r || cand.ncc > r.ncc)) r = cand;
      if (r && r.ncc >= 0.78) break;
    }
    if (!r) return null;
    r.T = simK(r.T, BAR_F);
    return r;
  }
  function barEmpieza() {
    if (!CFG.barrido || BAR.on) return false;
    Object.assign(BAR, { on: true, keys: [], K: null, T: null, Tp: null, n: 0, usados: 0, movidos: 0, perdidos: 0, lastNit: 0, estadoCur: 'sigue', ms: 0, msMax: 0, skip: 0, zona0: null, last: null, resultado: null, pool: null });
    return true;
  }
  // Un cuadro del barrido (RGBA w × h ya enderezado). → 'clave' | 'sigue' | 'movido' | 'perdido' | 'lleno'
  function barProcesa(data, w, h) {
    const t0 = performance.now(), F = grisDe(data, w, h);
    BAR.n++;
    let out = 'sigue';
    if (!BAR.K) {
      if (F.mean < 12 && F.nit < 1.2) { BAR.perdidos++; out = 'perdido'; }
      else { barClave(data, w, h, F, ID, null); BAR.lastNit = F.nit; out = 'clave'; }
    } else if (F.mean < 12 && F.nit < 1.2) {
      BAR.perdidos++; out = 'perdido';
    } else {
      const Tp = BAR.Tp ? simC(BAR.T, simC(simI(BAR.Tp), BAR.T)) : BAR.T;
      let refK = BAR.K, r = registra(F, refK.F, Tp, false);
      // Reenganche: si el clave actual no enganchó, probar los últimos claves recientes con fase
      if (!r || r.ncc < 0.52) {
        const start = Math.max(0, BAR.keys.length - 5);
        for (let ki = BAR.keys.length - 1; ki >= start; ki--) {
          const candK = BAR.keys[ki];
          if (candK === refK) continue;
          const r2 = registra(F, candK.F, ID, true);
          if (r2 && r2.ncc >= 0.58 && (!r || r2.ncc > r.ncc)) { r = r2; refK = candK; }
        }
      }
      if (!r || r.ncc < 0.52) {
        if (BAR.lastNit > 2.2 && F.nit < 0.45 * BAR.lastNit) { BAR.movidos++; out = 'movido'; }
        else { BAR.perdidos++; out = 'perdido'; }
      } else {
        // Rechazo relativo de desenfoque en el solape exacto (cielo/márgenes lisos pasan con ratio ≈ 1)
        const ov = overlapSharp(F, refK.F, simK(r.T, 1 / BAR_F));
        const s = Math.hypot(r.T.a, r.T.b);
        // (movido en todo el cuadro, o movido en una dirección: un eje bajo 0.68 sin que el otro pase de 0.95)
        const movido = ov && ((ov.nk > 2.2 && ov.nf < 0.58 * ov.nk) || (Math.min(ov.rx, ov.ry) < 0.68 && Math.max(ov.rx, ov.ry) < 0.95));
        if (movido || s < 0.8 || s > 1.25) {
          BAR.movidos++; out = 'movido';
        } else {
          if (refK !== BAR.K) { BAR.K = refK; BAR.Tp = null; }
          BAR.Tp = BAR.T; BAR.T = r.T; BAR.usados++; BAR.lastNit = F.nit;
          BAR.last = { data, w, h, F, T: r.T, alfa: r.alfa };
          const K = BAR.K, c = simP(r.T, w / 2, h / 2), ang = Math.abs(Math.atan2(r.T.b, r.T.a));
          if (Math.abs(c[0] - K.w / 2) > K.w * 0.30 || Math.abs(c[1] - K.h / 2) > K.h * 0.30 || Math.abs(s - 1) > 0.06 || ang > 0.08) {
            if (BAR.keys.length < BAR_KEYS) { barClave(data, w, h, F, simC(K.M, r.T), { de: K.id, T: r.T, alfa: r.alfa }); out = 'clave'; } else out = 'lleno';
          }
        }
      }
    }
    BAR.estadoCur = out;
    const ms = performance.now() - t0; BAR.ms += (ms - BAR.ms) * 0.2; BAR.msMax = Math.max(BAR.msMax, ms);
    return out;
  }
  function barClave(data, w, h, F, M, link) {
    const yuv = packYuv420(data, w, h), mini = miniOf(data, w, h);
    const k = { id: BAR.keys.length, n: BAR.n, yuv, mini, w, h, F, M, link, gan: 1 };
    if (BAR.K && link) BAR.Tp = simC(simI(link.T), BAR.Tp || ID);
    BAR.keys.push(k); BAR.K = k; BAR.T = ID; BAR.last = null;
    // Liberar caché FFT de claves viejos para mantener la memoria baja (se rehace solo en cierre si toca)
    if (BAR.keys.length > 5) { const old = BAR.keys[BAR.keys.length - 6]; if (old && old.F) old.F.fft = null; }
    return k;
  }
  // Al soltar: el cierre, los lugares de todos, y el mosaico por teselas 64×64 (rápido y bajo 120 MB).
  async function barTermina() {
    if (!BAR.on) return null;
    BAR.on = false;
    const t0 = performance.now(), keys = BAR.keys;
    if (BAR.last && BAR.lastN === BAR.n && keys.length < BAR_KEYS + 1) {
      const L = BAR.last, c = simP(L.T, L.w / 2, L.h / 2);
      if (Math.hypot(c[0] - BAR.K.w / 2, c[1] - BAR.K.h / 2) > BAR.K.w * 0.08) barClave(L.data, L.w, L.h, L.F, simC(BAR.K.M, L.T), { de: BAR.K.id, T: L.T, alfa: L.alfa });
    }
    if (!keys.length) return null;
    const edges = keys.filter(k => k.link).map(k => ({ i: k.link.de, j: k.id, T: k.link.T, alfa: k.link.alfa || 1, w: 1.5 }));
    // 1 · cierre de vueltas y vecinos entre filas (solo Gauss-Newton directo sin FFT, máx 3 enlaces por clave, ncc > 0.72)
    let extra = 0;
    for (let j = 2; j < keys.length; j++) {
      let foundJ = 0;
      for (let i = j - 2; i >= 0 && foundJ < 3; i--) {
        const Ki = keys[i], Kj = keys[j], Tij = simC(simI(Ki.M), Kj.M), c = simP(Tij, Kj.w / 2, Kj.h / 2);
        if (Math.abs(c[0] - Ki.w / 2) > Ki.w * 0.58 || Math.abs(c[1] - Ki.h / 2) > Ki.h * 0.58) continue;
        const r = afina(Kj.F, Ki.F, simK(Tij, 1 / BAR_F), 8);
        if (r && r.ncc > 0.72 && r.n >= 180) {
          const T = simK(r.T, BAR_F), s = Math.hypot(T.a, T.b);
          if (s > 0.92 && s < 1.08) { edges.push({ i, j, T, alfa: r.alfa || 1, w: r.ncc * r.ncc }); extra++; foundJ++; }
        }
      }
    }
    // Liberar FFTs temporales antes de resolver
    for (const k of keys) if (k.F) k.F.fft = null;
    // 2 · todos los lugares a la vez (el primero fijo): M_j = M_i ∘ T_ij, ponderado por confianza del enlace
    const N = keys.length;
    if (N > 1) {
      const nu = 4 * (N - 1), A = new Float64Array(nu * nu), y = new Float64Array(nu), L = BAR_KEY, KNOWN = [1, 0, 0, 0];
      for (const e of edges) {
        const { a: ta, b: tb, x: tx, y: ty } = e.T, i = e.i, j = e.j, ew = e.w || 1;
        const eqs = [[[[j, 0], 1], [[i, 0], -ta], [[i, 1], tb]], [[[j, 1], 1], [[i, 0], -tb], [[i, 1], -ta]], [[[j, 2], 1], [[i, 0], -tx], [[i, 1], ty], [[i, 2], -1]], [[[j, 3], 1], [[i, 1], -tx], [[i, 0], -ty], [[i, 3], -1]]];
        eqs.forEach((terms, q) => {
          const w2 = (q < 2 ? L * L : 1) * ew, coef = []; let rhs = 0;
          for (const [[k, c], v] of terms) { if (k === 0) rhs -= v * KNOWN[c]; else coef.push([4 * (k - 1) + c, v]); }
          for (const [p1, v1] of coef) { y[p1] += w2 * v1 * rhs; for (const [p2, v2] of coef) A[p1 * nu + p2] += w2 * v1 * v2; }
        });
      }
      const z = resuelve(A, y, nu);
      if (z) for (let k = 1; k < N; k++) keys[k].Mg = { a: z[4 * (k - 1)], b: z[4 * (k - 1) + 1], x: z[4 * (k - 1) + 2], y: z[4 * (k - 1) + 3] };
      // 2b · ganancia global en el grafo (evita deriva multiplicativa de exposición en cadenas largas)
      const Ag = new Float64Array(N * N), yg = new Float64Array(N);
      for (let k = 0; k < N; k++) Ag[k * N + k] += 0.35; // ancla suave hacia log(gan)=0
      for (const e of edges) {
        const al = clamp(e.alfa || 1, 0.78, 1.28), lg = Math.log(al), w = e.w || 1;
        Ag[e.j * N + e.j] += w; Ag[e.i * N + e.i] += w;
        Ag[e.j * N + e.i] -= w; Ag[e.i * N + e.j] -= w;
        yg[e.j] += w * lg; yg[e.i] -= w * lg;
      }
      const zg = resuelve(Ag, yg, N);
      if (zg) for (let k = 0; k < N; k++) keys[k].gan = clamp(Math.exp(zg[k]), 0.80, 1.25);
    }
    for (const k of keys) k.Mf = k.Mg || k.M;
    // 3 · límites y escala de salida (hasta BAR_OUT px en el lado largo)
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const k of keys) for (const [u, v] of [[0, 0], [k.w, 0], [k.w, k.h], [0, k.h]]) { const p = simP(k.Mf, u, v); x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    const so = Math.min(1, BAR_OUT / Math.max(x1 - x0, y1 - y0)), OW = Math.max(16, Math.ceil((x1 - x0) * so)), OH = Math.max(16, Math.ceil((y1 - y0) * so));
    const inv = keys.map(k => simI(k.Mf));
    const box = keys.map(k => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [u, v] of [[0, 0], [k.w, 0], [k.w, k.h], [0, k.h]]) { const p = simP(k.Mf, u, v); a = Math.min(a, (p[0] - x0) * so); b = Math.min(b, (p[1] - y0) * so); c = Math.max(c, (p[0] - x0) * so); d = Math.max(d, (p[1] - y0) * so); } return [a, b, c, d]; });
    // 3a · mapa de sombra/luz fija al teléfono (24×GY en 1/16 de resolución para rapidez)
    const GX = 24, GY = Math.max(4, Math.round(24 * keys[0].h / keys[0].w)), gmap = new Float32Array(GX * GY).fill(1);
    if (!BAR.media && keys.length >= 3) {
      const q4 = so / (BAR_F * 4), LW = Math.max(8, Math.ceil(OW / (BAR_F * 4))), LH = Math.max(8, Math.ceil(OH / (BAR_F * 4))), Lm = new Float32Array(LW * LH), tmp = new Float32Array(keys.length);
      const lumAt = (K, qx, qy) => { const A = K.F.luz, w = K.F.w, X = clamp(qx / BAR_F - 0.5, 0, w - 1.001), Y = clamp(qy / BAR_F - 0.5, 0, K.F.h - 1.001), xi = X | 0, yi = Y | 0, fx = X - xi, fy = Y - yi, i = yi * w + xi; return ((A[i] * (1 - fx) + A[i + 1] * fx) * (1 - fy) + (A[i + w] * (1 - fx) + A[i + w + 1] * fx) * fy) / (K.gan || 1); };
      for (let py = 0; py < LH; py++) for (let px = 0; px < LW; px++) {
        const mx = (px + 0.5) / q4 + x0, my = (py + 0.5) / q4 + y0; let n = 0;
        for (let k = 0; k < keys.length; k++) { const K = keys[k], S = inv[k], qx = S.a * mx - S.b * my + S.x, qy = S.b * mx + S.a * my + S.y; if (qx < 2 || qy < 2 || qx > K.w - 3 || qy > K.h - 3) continue; tmp[n++] = lumAt(K, qx, qy); }
        if (!n) { Lm[py * LW + px] = -1; continue; }
        const t = Array.from(tmp.subarray(0, n)).sort((u, v) => u - v); Lm[py * LW + px] = n % 2 ? t[n >> 1] : (t[n / 2 - 1] + t[n / 2]) / 2;
      }
      const cells = Array.from({ length: GX * GY }, () => []);
      for (const K of keys) {
        const M = K.Mf;
        for (let cy = 0; cy < GY; cy++) for (let cx = 0; cx < GX; cx++) for (const [su, sv] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
          const qx = (cx + su) * K.w / GX, qy = (cy + sv) * K.h / GY, m = simP(M, qx, qy), lx = Math.floor((m[0] - x0) * q4), ly = Math.floor((m[1] - y0) * q4);
          if (lx < 0 || ly < 0 || lx >= LW || ly >= LH) continue;
          const ref = Lm[ly * LW + lx]; if (!(ref > 8)) continue;
          cells[cy * GX + cx].push(lumAt(K, qx, qy) / ref);
        }
      }
      for (let c = 0; c < GX * GY; c++) { const l = cells[c].sort((u, v) => u - v); gmap[c] = l.length >= 3 ? l[l.length >> 1] : 1; }
      const sm = new Float32Array(GX * GY);
      for (let cy = 0; cy < GY; cy++) for (let cx = 0; cx < GX; cx++) { let t = 0, n = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = cx + dx, Y = cy + dy; if (X < 0 || Y < 0 || X >= GX || Y >= GY) continue; t += gmap[Y * GX + X]; n++; } sm[cy * GX + cx] = t / n; }
      const md = Array.from(sm).sort((u, v) => u - v)[sm.length >> 1] || 1;
      for (let c = 0; c < GX * GY; c++) gmap[c] = clamp(sm[c] / md, 0.4, 2.5);
    }
    const ginv = new Float32Array(GX * GY);
    for (let c = 0; c < GX * GY; c++) ginv[c] = 1 / gmap[c];
    // Liberar búferes de registro F y miniaturas antes de reservar el lienzo final (baja el pico de memoria ~20 MB)
    for (const k of keys) { k.F = null; k.mini = null; }
    BAR.last = null; BAR.pool = null; BAR.raw = null;
    // 3b · mezcla rápida por teselas 64×64 (solo visita los 1..6 claves que tocan cada bloque, peso cúbico suave)
    const out = new Uint8ClampedArray(OW * OH * 4), NK = keys.length, invSo = 1 / so;
    const TS = 64, TW = Math.ceil(OW / TS), TH = Math.ceil(OH / TS);
    const med = !!BAR.media;
    const sr = new Float32Array(12), sg = new Float32Array(12), sb = new Float32Array(12), sl = new Float32Array(12), sw = new Float32Array(12), ord = new Int32Array(12);
    const kData = keys.map((K, k) => {
      const S = inv[k], kw = K.w, kh = K.h;
      return {
        sa: S.a, sb: S.b, sx: S.x - 0.5, sy: S.y - 0.5,
        kw, kh, kw1: kw - 1.001, kh1: kh - 1.001,
        Y: K.yuv.Y, Cb: K.yuv.Cb, Cr: K.yuv.Cr, cw: K.yuv.cw,
        invG: 1 / (K.gan || 1),
        eSpan: 1 / (0.18 * (kw < kh ? kw : kh)),
        gxMul: GX / kw, gyMul: GY / kh,
      };
    });
    const gxMax = GX - 1.001, gyMax = GY - 1.001;
    let tick = performance.now();
    for (let ty = 0; ty < TH; ty++) {
      const py0 = ty * TS, py1 = Math.min(OH, py0 + TS);
      for (let tx = 0; tx < TW; tx++) {
        const px0 = tx * TS, px1 = Math.min(OW, px0 + TS);
        const list = [];
        for (let k = 0; k < NK; k++) {
          const bx = box[k];
          if (px1 >= bx[0] && px0 <= bx[2] && py1 >= bx[1] && py0 <= bx[3]) list.push(kData[k]);
        }
        const ln = list.length;
        if (!ln) continue;
        for (let py = py0; py < py1; py++) {
          const my = (py + 0.5) * invSo + y0, rowOff = py * OW;
          for (let px = px0; px < px1; px++) {
            const mx = (px + 0.5) * invSo + x0;
            let n = 0;
            for (let li = 0; li < ln && n < 12; li++) {
              const kd = list[li];
              const qx = kd.sa * mx - kd.sb * my + kd.sx;
              if (qx < 0 || qx > kd.kw1) continue;
              const qy = kd.sb * mx + kd.sa * my + kd.sy;
              if (qy < 0 || qy > kd.kh1) continue;
              const xi = qx | 0, yi = qy | 0, fx = qx - xi, fy = qy - yi;
              const kw = kd.kw, Y = kd.Y, i0 = yi * kw + xi, i1 = i0 + kw;
              const yVal = (Y[i0] + (Y[i0 + 1] - Y[i0]) * fx) * (1 - fy) + (Y[i1] + (Y[i1 + 1] - Y[i1]) * fx) * fy;
              const ci = (yi >> 1) * kd.cw + (xi >> 1);
              const cb = kd.Cb[ci] - 128, cr = kd.Cr[ci] - 128;
              let gk = kd.invG;
              if (!med) {
                let gx = qx * kd.gxMul - 0.5; if (gx < 0) gx = 0; else if (gx > gxMax) gx = gxMax;
                let gy = qy * kd.gyMul - 0.5; if (gy < 0) gy = 0; else if (gy > gyMax) gy = gyMax;
                const gxi = gx | 0, gyi = gy | 0, gfx = gx - gxi, gfy = gy - gyi, gi = gyi * GX + gxi;
                const g0 = ginv[gi] + (ginv[gi + 1] - ginv[gi]) * gfx;
                const g1 = ginv[gi + GX] + (ginv[gi + GX + 1] - ginv[gi + GX]) * gfx;
                gk *= g0 + (g1 - g0) * gfy;
              }
              let rv = yVal + 1.402 * cr; if (rv < 0) rv = 0; else if (rv > 255) rv = 255;
              let gv = yVal - 0.344136 * cb - 0.714136 * cr; if (gv < 0) gv = 0; else if (gv > 255) gv = 255;
              let bv = yVal + 1.772 * cb; if (bv < 0) bv = 0; else if (bv > 255) bv = 255;
              sr[n] = rv * gk; sg[n] = gv * gk; sb[n] = bv * gk; sl[n] = yVal * gk;
              let dEdge = qx;
              const d1 = kw - 1 - qx, d2 = qy, d3 = kd.kh - 1 - qy;
              if (d1 < dEdge) dEdge = d1; if (d2 < dEdge) dEdge = d2; if (d3 < dEdge) dEdge = d3;
              let fe = dEdge * kd.eSpan; if (fe < 0.01) fe = 0.01; else if (fe > 1) fe = 1;
              sw[n] = fe * fe * fe;
              ord[n] = n; n++;
            }
            if (!n) continue;
            const o = (rowOff + px) * 4;
            if (n === 1) {
              out[o] = sr[0]; out[o + 1] = sg[0]; out[o + 2] = sb[0]; out[o + 3] = 255;
            } else if (n === 2 || med) {
              let r = 0, g = 0, b = 0, ws = 0;
              for (let i = 0; i < n; i++) { const w = sw[i]; r += sr[i] * w; g += sg[i] * w; b += sb[i] * w; ws += w; }
              const iw = 1 / ws;
              out[o] = r * iw; out[o + 1] = g * iw; out[o + 2] = b * iw; out[o + 3] = 255;
            } else {
              for (let i = 1; i < n; i++) { const v = ord[i]; let j = i - 1; while (j >= 0 && sl[ord[j]] > sl[v]) { ord[j + 1] = ord[j]; j--; } ord[j + 1] = v; }
              const medL = sl[ord[n >> 1]];
              let r = 0, g = 0, b = 0, ws = 0;
              for (let i = 0; i < n; i++) {
                const dl = (sl[i] - medL) * (1 / 28);
                const w = sw[i] / (1 + dl * dl);
                r += sr[i] * w; g += sg[i] * w; b += sb[i] * w; ws += w;
              }
              const iw = 1 / ws;
              out[o] = r * iw; out[o + 1] = g * iw; out[o + 2] = b * iw; out[o + 3] = 255;
            }
          }
        }
      }
      if (performance.now() - tick > 40) { await new Promise(ok => setTimeout(ok, 0)); tick = performance.now(); }
    }
    const res = { data: out, w: OW, h: OH, mapaLuz: { w: GX, h: GY, min: +Math.min(...gmap).toFixed(3), max: +Math.max(...gmap).toFixed(3) }, poses: keys.map(k => ({ n: k.n, w: k.w, h: k.h, M: k.M, Mf: k.Mf })), zona0: BAR.zona0, origen: [x0, y0], claves: N, cierres: extra, cuadros: BAR.n, usados: BAR.usados, movidos: BAR.movidos, perdidos: BAR.perdidos, msCuadro: +BAR.ms.toFixed(2), msMax: +BAR.msMax.toFixed(1), msUnir: Math.round(performance.now() - t0), escala: so };
    BAR.resultado = res;
    return res;
  }
  // El búfer aparte de la gráfica (BAR_KEY × BAR_KEY) donde se endereza cada cuadro del barrido.
  function barFbo() {
    const gl = G.gl;
    if (G.fbo && G.fboGl === gl) return G.fbo;
    G.fbo = null;
    try {
      const tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, BAR_KEY, BAR_KEY, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (ok) { G.fbo = fb; G.fboGl = gl; }
    } catch (_) { G.fbo = null; }
    return G.fbo;
  }
  // Un cuadro enderezado del barrido (sin luz pareja: la del mosaico va al final). → { data, w, h }
  function barGrab(source, srcW, srcH, crop, quad, ar) {
    const w = ar >= 1 ? BAR_KEY : Math.max(16, Math.round(BAR_KEY * ar)), h = ar >= 1 ? Math.max(16, Math.round(BAR_KEY / ar)) : BAR_KEY;
    const fbo = barFbo(), gl = G.gl;
    drawRect(source, srcW, srcH, w, h, { quad, crop, gain: FLAT_GAIN, flat: 0, sharp: 0, mode: 0, mirror: false, fit: [1, 1], fbo: fbo || undefined });
    if (!BAR.raw || BAR.raw.length !== w * h * 4) BAR.raw = new Uint8Array(w * h * 4);
    const data = BAR.pool && BAR.pool.length === w * h * 4 ? BAR.pool : new Uint8ClampedArray(w * h * 4);
    BAR.pool = null;
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, BAR.raw);
    if (fbo) gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    for (let y = 0; y < h; y++) data.set(BAR.raw.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    return { data, w, h };
  }
  // La zona del barrido: la de la gravedad (sin cuadriláteros: la superficie no cabe en un cuadro) o el
  // cuadro entero; fija desde el primer cuadro en su forma (lo que cambie lo absorbe el registro).
  function barZona(srcW, srcH, crop, mirror, up) {
    const g = CFG.gravedad ? zonaGravedad(upCamara(up, mirror), srcW, srcH, crop, BAR.modoG, null, 0) : null;
    if (g) { BAR.modoG = g.modo; return { view: g.quad, aspect: g.aspect, modo: g.modo }; }
    const [, , sw, sh] = crop;
    return { view: FULL, aspect: aspectOf(FULL.map((v, i) => v * (i % 2 ? sh : sw)), sw, sh).aspect, modo: 'libre' };
  }
  // Un cuadro: endereza, registra y, si toca, lo vuelve clave.
  function barAlimenta(source, srcW, srcH, crop, mirror, up) {
    const z = barZona(srcW, srcH, crop, mirror, up);
    if (!BAR.zona0) BAR.zona0 = { view: z.view.slice(), aspect: z.aspect, crop: crop.slice(), modo: z.modo };
    const f = barGrab(source, srcW, srcH, crop, z.view, z.aspect), r = barProcesa(f.data, f.w, f.h);
    if (r !== 'clave') BAR.pool = f.data;
    if (r === 'sigue' || r === 'clave') BAR.lastN = BAR.n;
    return r;
  }
  // La guía viva del barrido, en la mirilla (solo mientras se mantiene pulsado): pinta la miniatura real
  // de lo ya cubierto y el marco del cuadro actual (blanco enganchado, ámbar movido, rojo perdido).
  function drawGuia(ctx, W, H) {
    const side = Math.round(Math.min(W, H) * 0.30), pad = Math.round(Math.min(W, H) * 0.035), x0 = pad, y0 = Math.round(H * 0.05), keys = BAR.keys;
    if (!keys.length) return;
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    const foot = k => [[0, 0], [k.w, 0], [k.w, k.h], [0, k.h]].map(([u, v]) => simP(k.M, u, v));
    const cur = BAR.K && BAR.T ? [[0, 0], [BAR.K.w, 0], [BAR.K.w, BAR.K.h], [0, BAR.K.h]].map(([u, v]) => simP(simC(BAR.K.M, BAR.T), u, v)) : null;
    for (const p of [].concat(...keys.map(foot), cur || [])) { a = Math.min(a, p[0]); b = Math.min(b, p[1]); c = Math.max(c, p[0]); d = Math.max(d, p[1]); }
    const inner = side - 12, k = inner / Math.max(1, c - a, d - b), ox = x0 + (side - (c - a) * k) / 2, oy = y0 + (side - (d - b) * k) / 2;
    ctx.save();
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(14,16,14,.76)';
    if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(x0, y0, side, side, 10); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,.22)'; ctx.lineWidth = 1.5; ctx.stroke(); }
    else ctx.fillRect(x0, y0, side, side);
    ctx.save();
    ctx.beginPath(); ctx.rect(x0 + 4, y0 + 4, side - 8, side - 8); ctx.clip();
    for (const kk of keys) {
      if (kk.mini) {
        const M = kk.M;
        ctx.save();
        ctx.setTransform(M.a * k, M.b * k, -M.b * k, M.a * k, ox + (M.x - a) * k, oy + (M.y - b) * k);
        ctx.drawImage(kk.mini, 0, 0, kk.w, kk.h);
        ctx.restore();
      }
    }
    const path = pts => { ctx.beginPath(); pts.forEach(([x, y], i) => { const X = ox + (x - a) * k, Y = oy + (y - b) * k; if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); }); ctx.closePath(); };
    ctx.strokeStyle = 'rgba(144,224,129,.75)'; ctx.lineWidth = 1;
    for (const kk of keys) { path(foot(kk)); ctx.stroke(); }
    if (cur) {
      path(cur);
      ctx.lineWidth = Math.max(2, side / 75);
      ctx.strokeStyle = BAR.estadoCur === 'perdido' ? '#F54846' : BAR.estadoCur === 'movido' ? '#F0B852' : '#FFFFFF';
      ctx.stroke();
    }
    ctx.restore();
    ctx.restore();
  }
  async function aCarrete(canvas) {
    if (typeof saveBlob !== 'function' || !canvas || !canvas.width) return false;
    const blob = await new Promise(ok => canvas.toBlob(b => ok(b), 'image/jpeg', 0.94));
    if (!blob || !blob.size) return false;
    const name = typeof _flipName === 'function' ? _flipName('escaner', 'jpg') : 'flip_escaner_' + Date.now() + '.jpg';
    await saveBlob(blob, name);
    return true;
  }
  // Soltar: en PÁGINA entrega la hoja entera (al carrete y biblioteca como entera); en TEXTURA, tesela sin costura.
  async function barTerminaYGuarda(guardar, opts) {
    BAR.uniendo = true; FICHA.key = '';
    const o = opts || {};
    const pagina = o.modo ? o.modo === 'pagina' : esPaginaVar(typeof camVariant !== 'undefined' ? camVariant : 'PLANA');
    try {
      const r = await barTermina();
      if (!r) return null;
      const small = escala(r.data, r.w, r.h, DET_LONG), k = CFG.mideTextura ? texturaDe(small.data, small.w, small.h, FULL).k : 1;
      const luzReq = S.flat == null ? 1 : S.flat;
      if (pagina && k < 0.5) { if (luzReq > 0) aplanarDocumento(r.data, r.w, r.h, luzReq); }
      else { const flat = luzReq * k; if (flat > 0) aplanar(r.data, r.w, r.h, flat); }
      const tile = pagina && o.sinTesela ? null : (!pagina ? tesela(r.data, r.w, r.h) : null);
      r.tesela = tile; r.k = k; r.continua = !pagina;
      S.lastSweep = { at: Date.now(), w: r.w, h: r.h, claves: r.claves, continua: !pagina, tesela: tile ? [tile.w, tile.h] : [r.w, r.h], rama: tile ? tile.rama : 'pagina' };
      const lib = window.flipTexturas;
      if (guardar !== false) {
        const rect = { data: r.data, w: r.w, h: r.h }, rc = toCanvas(rect);
        if (pagina) {
          try { await aCarrete(rc); } catch (error) { console.warn('ESCÁNER: carrete barrido', error); }
          if (lib && typeof lib.add === 'function') {
            const rasgos = lib.rasgos ? lib.rasgos(rect.data, rect.w, rect.h) : null;
            try {
              const cruda = await lib.encode(rc);
              S.lastSweep.id = await lib.add({ blob: cruda, cruda, continua: false, rasgos });
              S.saved++;
              if (typeof lib.llega === 'function') await lib.llega(S.lastSweep.id);
            } catch (error) { if (!error || error.code !== 'llena') console.warn('ESCÁNER: no se guardó el barrido', error); }
          }
          rc.width = rc.height = 0;
        } else if (lib && typeof lib.add === 'function') {
          const tOut = tile || tesela(r.data, r.w, r.h);
          r.tesela = tOut;
          const rasgos = lib.rasgos ? rasgosDe(lib, tOut, rect) : null, tc = toCanvas(tOut);
          try {
            const [blob, cruda] = await Promise.all([lib.encode(tc), lib.encode(rc)]);
            S.lastSweep.id = await lib.add({ blob, cruda, continua: true, rasgos });
            S.saved++;
            if (typeof lib.llega === 'function') await lib.llega(S.lastSweep.id);
          } catch (error) { if (!error || error.code !== 'llena') console.warn('ESCÁNER: no se guardó el barrido', error); }
          rc.width = rc.height = tc.width = tc.height = 0;
        } else {
          rc.width = rc.height = 0;
        }
      }
      return r;
    } finally { BAR.uniendo = false; BAR.keys = []; BAR.K = null; BAR.pool = null; BAR.last = null; FICHA.key = ''; }
  }
  // (una copia chica de una imagen RGBA, por cajas)
  function escala(d, w, h, long) {
    const k = Math.min(1, long / Math.max(w, h)), ow = Math.max(8, Math.round(w * k)), oh = Math.max(8, Math.round(h * k)), out = new Uint8ClampedArray(ow * oh * 4);
    const st = Math.max(1, Math.floor(1 / (k * 2)));
    for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) {
      const X0 = Math.floor(x / k), X1 = Math.max(X0 + 1, Math.floor((x + 1) / k)), Y0 = Math.floor(y / k), Y1 = Math.max(Y0 + 1, Math.floor((y + 1) / k));
      let r = 0, g = 0, b = 0, n = 0;
      for (let yy = Y0; yy < Math.min(h, Y1); yy += st) for (let xx = X0; xx < Math.min(w, X1); xx += st) { const i = (yy * w + xx) * 4; r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
      const o = (y * ow + x) * 4; out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255;
    }
    return { data: out, w: ow, h: oh };
  }
  // El gesto: mantener pulsado el disparador en ESCÁNER (foto, no video) empieza el barrido; soltar lo
  // termina (y ese toque ya no saca la foto suelta). Un toque corto es una foto, como siempre.
  function barridoPuede() {
    return CFG.barrido && !!G.gl && !BAR.uniendo && typeof camFamily !== 'undefined' && camFamily === 'ESCANER' && typeof activeTab !== 'undefined' && activeTab === 'cam' && !(document.body && document.body.classList.contains('cam-video'));
  }
  if (typeof addEventListener === 'function') {
    addEventListener('pointerdown', e => {
      if (!e.target || !e.target.closest || !e.target.closest('#deckShutter') || !barridoPuede()) return;
      clearTimeout(BAR.arm);
      BAR.arm = setTimeout(() => { BAR.arm = 0; if (barEmpieza()) { BAR.vivo = true; FICHA.key = ''; } }, BAR_HOLD);
    }, true);
    const suelta = () => {
      if (BAR.arm) { clearTimeout(BAR.arm); BAR.arm = 0; }
      if (BAR.on && BAR.vivo) { BAR.vivo = false; BAR.mute = performance.now() + 900; barTerminaYGuarda(); }
    };
    addEventListener('pointerup', suelta, true);
    addEventListener('pointercancel', suelta, true);
    addEventListener('click', e => { if (BAR.mute && performance.now() < BAR.mute && e.target && e.target.closest && e.target.closest('#deckShutter')) { BAR.mute = 0; e.stopImmediatePropagation(); e.preventDefault(); } }, true);
    addEventListener('contextmenu', e => { if ((BAR.on || BAR.arm) && e.target && e.target.closest && e.target.closest('#deckShutter')) e.preventDefault(); }, true);
  }

  // ══ 6 · ESCANEAR (v136): el disparador escanea ═════════════════════════════
  // En ESCÁNER el disparador no toma una foto: escanea. Se ve en el botón (la mascota mira hacia abajo, a
  // la superficie, y el rótulo de al lado dice ESCANEAR) y en lo que pasa al tocarlo: una línea de luz
  // recorre la zona (en el visor y en la mirilla), con la vibración del disparo; la textura aparece y
  // vuela a su sitio en la tira, donde queda elegida, con su nombre en la píldora. Lo que se guarda es la
  // TEXTURA (en la biblioteca); al carrete no va ninguna foto (exportarla es a propósito, desde la galería).
  const SCAN = { at: 0, busy: false, n: 0 }, SCAN_MS = 560;
  const escActivo = () => typeof camFamily !== 'undefined' && camFamily === 'ESCANER' && typeof activeTab !== 'undefined' && activeTab === 'cam' && !document.hidden && !(document.body && document.body.classList.contains('is-resting'));
  function escaneaPuede() {
    return CFG.escanea && !!G.gl && escActivo() && !(document.body.classList.contains('cam-video') || document.body.classList.contains('is-recording')) && typeof vid !== 'undefined' && vid && vid.videoWidth > 0;
  }
  if (typeof addEventListener === 'function') addEventListener('click', e => {
    if (!e.target || !e.target.closest || !e.target.closest('#deckShutter') || !escaneaPuede()) return;
    e.stopImmediatePropagation(); e.preventDefault();
    escanearAhora(e.clientX);
  }, true);
  // La toma (sensor o visor): en PÁGINA guarda la hoja entera al carrete y biblioteca (continua: false);
  // en TEXTURA guarda la tesela sin costura en biblioteca (continua: true).
  function capturaTextura(source, srcW, srcH, outW, outH, mirror) {
    const pagina = esPaginaVar(typeof camVariant !== 'undefined' ? camVariant : 'PLANA');
    const crop = zonaVista(srcW, srcH, outW, outH, mirror);
    const r = escanearCon(source, { modo: pagina ? 'pagina' : 'textura', sinTesela: pagina, luz: S.flat == null ? 1 : S.flat, detalle: S.sharp == null ? 0.45 : S.sharp / 0.9, espejoSalida: mirror }, srcW, srcH, crop, performance.now(), liveUp(), mirror);
    const lib = window.flipTexturas, rc = r.rect, tc = r.tesela || rc;
    S.lastSave = { at: Date.now(), w: tc.width, h: tc.height, found: false, aspect: r.aspecto, modo: r.modo, continua: !pagina, rama: r.rama, recuadro: REC.on, crop: r.crop, vista: r.vista };
    const guardar = async () => {
      if (pagina) { try { await aCarrete(rc); } catch (error) { console.warn('ESCÁNER: carrete', error); } }
      if (!lib || typeof lib.add !== 'function') return null;
      if (pagina) {
        const cruda = await lib.encode(rc);
        const id = await lib.add({ blob: cruda, cruda, continua: false, rasgos: r.rasgos });
        S.saved++; S.lastSave.id = id;
        return id;
      }
      const [blob, cruda] = await Promise.all([lib.encode(tc), lib.encode(rc)]);
      const id = await lib.add({ blob, cruda, continua: true, rasgos: r.rasgos });
      S.saved++; S.lastSave.id = id;
      return id;
    };
    return { tc, rc, guardar, modo: r.modo, pagina };
  }
  // Lo visible del visor en puntos de la fuente (la cámara entera, sin el zoom): el recorte centrado de los
  // motores, el zoom de dos dedos (docs/gestos.js recorta la fuente antes del motor; aquí, lo mismo con su
  // estado) y, si lo hay, el recuadro (en el visor; con la cámara de frente el visor va espejado).
  function zonaVista(srcW, srcH, outW, outH, mirror) {
    let [sx, sy, sw, sh] = typeof cropCoordsForDims === 'function' ? cropCoordsForDims(srcW, srcH, outW, outH) : [0, 0, srcW, srcH];
    let g = null; try { g = window.flipGestos && typeof flipGestos.estado === 'function' ? flipGestos.estado() : null; } catch (_) { g = null; }
    const d = g && +g.digital > 1.0005 ? +g.digital : 1;
    if (d > 1 && Array.isArray(g.c)) {
      const fx = sw / srcW, fy = sh / srcH, hx = fx / 2 - fx / (2 * d), hy = fy / 2 - fy / (2 * d);
      const cx = clamp(+g.c[0], 0.5 - hx, 0.5 + hx), cy = clamp(+g.c[1], 0.5 - hy, 0.5 + hy), w = sw / d, h = sh / d;
      sx = clamp(cx * srcW - w / 2, 0, srcW - w); sy = clamp(cy * srcH - h / 2, 0, srcH - h); sw = w; sh = h;
    }
    if (REC.on) { const fx = mirror ? 1 - REC.x - REC.w : REC.x; sx += fx * sw; sy += REC.y * sh; sw *= REC.w; sh *= REC.h; }
    return [sx, sy, sw, sh];
  }
  async function escanearAhora(x) {
    if (SCAN.busy) return null;
    SCAN.busy = true; SCAN.at = performance.now(); SCAN.n++;
    const b = document.getElementById('deckShutter');
    if (b) b.classList.add('mirando');
    if (window.flipFeel && flipFeel.tap) { try { flipFeel.tap('shutter', 'fire', x); } catch (_) {} }
    let res = null;
    try {
      let still = null;
      if (CFG.tomaSensor && typeof sensorStill === 'function') { try { still = await sensorStill(); } catch (_) { still = null; } }
      const source = still ? still.source : vid, srcW = still ? still.srcW : vid.videoWidth, srcH = still ? still.srcH : vid.videoHeight;
      const disp = document.getElementById('display'), outW = disp && disp.width ? disp.width : srcW, outH = disp && disp.height ? disp.height : srcH;
      res = capturaTextura(source, srcW, srcH, outW, outH, typeof camMirror === 'function' ? camMirror() : false);
      if (still && still.source) still.source.width = still.source.height = 0;
      const left = SCAN_MS - (performance.now() - SCAN.at);           // (la pasada dura lo suyo aunque la cuenta sea más rápida)
      if (left > 0) await new Promise(ok => setTimeout(ok, left));
      await vuela(res.tc);
      const id = await res.guardar();
      if (id != null && window.flipTexturas && typeof flipTexturas.llega === 'function') await flipTexturas.llega(id);
      res.id = id;
    } catch (error) {
      if (error && error.code === 'llena') { if (window.flipShell && flipShell.hint) flipShell.hint('Texturas llena · borra una para guardar otra', 3600); if (window.flipTexturas) flipTexturas.gallery(true); }
      else console.warn('ESCÁNER: no se guardó la textura', error);
    } finally {
      SCAN.busy = false;
      if (b) { b.classList.remove('mirando'); b.classList.add('guino'); setTimeout(() => b.classList.remove('guino'), 230); }
      if (res) { res.rc.width = res.rc.height = 0; res.tc.width = res.tc.height = 0; }
    }
    return res;
  }
  // La textura aparece sobre el visor y vuela a su sitio en la tira (o a la tecla TEXTURAS).
  function vuela(tc) {
    return new Promise(ok => {
      const disp = document.getElementById('display'), dr = disp && disp.getBoundingClientRect();
      const strip = [...document.querySelectorAll('.tex-rapidas .tex-tira, .tex-teclas .tex-tira, .tex-rapidas [data-tex="galeria"], .tex-teclas [data-tex="galeria"]')].find(n => n.offsetParent && n.getBoundingClientRect().width > 8);
      const tr = strip && strip.getBoundingClientRect();
      let quieto = false; try { quieto = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) {}
      if (!dr || !tr || !tc.width || quieto) { ok(); return; }
      const side = Math.min(dr.width, dr.height) * 0.62, k = side / Math.max(tc.width, tc.height), w = Math.round(tc.width * k), h = Math.round(tc.height * k);
      const el = document.createElement('canvas'), kk = Math.min(1, 360 / Math.max(tc.width, tc.height));
      el.width = Math.max(1, Math.round(tc.width * kk)); el.height = Math.max(1, Math.round(tc.height * kk)); el.getContext('2d').drawImage(tc, 0, 0, el.width, el.height);
      el.className = 'esc-vuela';
      const x0 = dr.left + (dr.width - w) / 2, y0 = dr.top + (dr.height - h) / 2;
      el.style.cssText = `position:fixed;left:${x0}px;top:${y0}px;width:${w}px;height:${h}px;z-index:360;border-radius:12px;box-shadow:0 10px 30px rgba(0,0,0,.45);transform-origin:0 0;transform:scale(.86);opacity:0;transition:transform .22s cubic-bezier(.2,.9,.3,1.2),opacity .16s linear;pointer-events:none`;
      document.body.appendChild(el);
      requestAnimationFrame(() => { el.style.transform = 'scale(1)'; el.style.opacity = '1'; });
      setTimeout(() => {
        const s = Math.min(tr.width, tr.height) / Math.max(w, h);
        el.style.transition = 'transform .46s cubic-bezier(.55,0,.25,1),opacity .46s ease-in';
        el.style.transform = `translate(${tr.left + tr.width / 2 - x0 - w * s / 2}px,${tr.top + tr.height / 2 - y0 - h * s / 2}px) scale(${s})`;
        el.style.opacity = '.75';
      }, 420);
      setTimeout(() => { el.remove(); ok(); }, 420 + 470);
    });
  }
  // La pasada: una línea de luz que recorre la zona (r: su rectángulo en el visor), y un destello al final.
  function drawPasada(ctx, r, t) {
    const v = Math.min(1, t), e = v < 0.5 ? 2 * v * v : 1 - Math.pow(-2 * v + 2, 2) / 2, y = r[1] + (r[3] - r[1]) * e, band = Math.max(10, (r[3] - r[1]) * 0.06);
    ctx.save();
    ctx.beginPath(); ctx.rect(r[0], r[1], r[2] - r[0], r[3] - r[1]); ctx.clip();
    ctx.globalCompositeOperation = 'lighter';
    if (t < 1) {
      ctx.fillStyle = 'rgba(255,255,255,0.07)'; ctx.fillRect(r[0], r[1], r[2] - r[0], y - r[1]);
      const g = ctx.createLinearGradient(0, y - band, 0, y + band); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(r[0], y - band, r[2] - r[0], band * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.fillRect(r[0], y - 1.5, r[2] - r[0], 3);
    } else { ctx.fillStyle = 'rgba(255,255,255,' + (0.28 * Math.max(0, 1 - (t - 1) * 4)).toFixed(3) + ')'; ctx.fillRect(r[0], r[1], r[2] - r[0], r[3] - r[1]); }
    ctx.restore();
  }
  // Con la galería abierta: si es ENTERA la muestra completa ajustada al cuadro; si es REPETIDA, en mosaico.
  function drawVista(ctx, vista, W, H) {
    const tile = vista && vista.canvas ? vista.canvas : vista, entera = !!(vista && vista.entera);
    if (!tile || !tile.width) return;
    ctx.save(); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    if (entera) {
      ctx.fillStyle = '#191c18'; ctx.fillRect(0, 0, W, H);
      const pad = Math.min(W, H) * 0.06, k = Math.min((W - pad * 2) / tile.width, (H - pad * 2) / tile.height);
      const dw = tile.width * k, dh = tile.height * k;
      ctx.drawImage(tile, (W - dw) / 2, (H - dh) / 2, dw, dh);
    } else {
      const side = Math.min(W, H) * 0.46, k = side / Math.min(tile.width, tile.height), pat = ctx.createPattern(tile, 'repeat');
      ctx.translate(W / 2, H / 2); ctx.scale(k, k); ctx.translate(-tile.width / 2, -tile.height / 2);
      ctx.fillStyle = pat; ctx.fillRect(-W / k, -H / k, 3 * W / k, 3 * H / k);
    }
    ctx.restore();
  }
  // El botón y su rótulo en ESCÁNER (y de vuelta al salir).
  let fotoLabel = null;
  function escBoton(on) {
    const body = document.body; if (!body) return;
    body.classList.toggle('escaner-activo', !!on);
    const label = document.querySelector('[data-mode-label="foto"]'), b = document.getElementById('deckShutter');
    if (label) { if (on && label.textContent !== 'ESCANEAR') { fotoLabel = fotoLabel || label.textContent; label.textContent = 'ESCANEAR'; } else if (!on && label.textContent === 'ESCANEAR') label.textContent = fotoLabel || 'FOTO'; }
    if (b && on && !body.classList.contains('cam-video') && !body.classList.contains('is-recording') && b.getAttribute('aria-label') !== 'Escanear') b.setAttribute('aria-label', 'Escanear');
    if (b && !on && b.getAttribute('aria-label') === 'Escanear') b.setAttribute('aria-label', 'Tomar foto');
    if (on && !document.getElementById('escBotonCss')) {
      const css = document.createElement('style'); css.id = 'escBotonCss';
      css.textContent = 'body.escaner-activo:not(.tex-galeria-abierta) #deckShutter:not(.mirando){--mira-y:1.7px}' +
        '.esc-luz[hidden],.esc-ficha[hidden]{display:none !important}' +
        '.esc-luz.is-on,body[data-piel="interfaz"] .esc-luz.is-on{--si-m:var(--si-acento,#008048);color:var(--si-sobre-acento,#FFF3DF) !important}' +
        '.esc-luz span::before{content:"";display:inline-block;width:8px;height:8px;margin-right:6px;border-radius:50%;background:currentColor;opacity:.45;vertical-align:1px}.esc-luz.is-on span::before{opacity:1;box-shadow:0 0 6px currentColor}' +
        // (v137, piel OBJETO: ESCANEAR es más largo que FOTO y se pegaba a VIDEO en la serigrafía de 62 px)
        'body.escaner-activo:not([data-piel="interfaz"]) .deck-mode .hw-print{width:auto;gap:7px;letter-spacing:.06em}';
      document.head.appendChild(css);
    }
  }

  // ── LUZ: la linterna del teléfono, para escanear de cerca como un escáner de mano ──
  // Solo si la cámara de atrás la ofrece (getCapabilities().torch; en iPhone, Safari no la da). Se
  // enciende y apaga con su tecla; se apaga sola al salir de ESCÁNER, con la cámara de frente, al
  // descansar la app o al ocultarse la página, y vuelve sola al volver a ESCÁNER si estaba encendida.
  const LUZ_KEY = 'flip.escaner.luz';
  const LUZ = { quiere: false, on: false, track: null, puede: false, busy: false, nodes: [], paint: '', timer: 0, vivo: 0 };
  try { LUZ.quiere = localStorage.getItem(LUZ_KEY) === '1'; } catch (_) {}
  function luzTrack() { try { const s = typeof vid !== 'undefined' && vid && vid.srcObject, t = s && s.getVideoTracks ? s.getVideoTracks()[0] : null; return t && t.readyState === 'live' ? t : null; } catch (_) { return null; } }
  function luzPuede(t) { try { return !!(CFG.linterna && t && typeof t.getCapabilities === 'function' && t.getCapabilities().torch) && !(typeof facingMode !== 'undefined' && facingMode === 'user'); } catch (_) { return false; } }
  async function luzPon(on) {
    const t = luzTrack();
    if (!t || LUZ.busy) { if (!t) LUZ.on = false; return false; }
    if (on && !luzPuede(t)) { LUZ.on = false; return false; }
    LUZ.busy = true;
    try {
      const prev = typeof t.getConstraints === 'function' ? t.getConstraints() || {} : {};
      await t.applyConstraints({ ...prev, advanced: [...((prev.advanced || []).filter(a => !a || !('torch' in a))), { torch: !!on }] });
      LUZ.on = !!on; LUZ.track = t;
    } catch (_) { LUZ.on = false; }
    finally { LUZ.busy = false; luzPaint(); }
    return LUZ.on;
  }
  function luzMount() {
    if (LUZ.nodes.length && LUZ.nodes[0].isConnected) return true;
    const hosts = document.querySelectorAll('.tex-rapidas, .tex-teclas');
    if (!hosts.length) return false;
    LUZ.nodes = [];
    for (const host of hosts) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'hw ' + (host.classList.contains('si-rapidas') ? 'si-chip' : 'hw-keycap') + ' esc-luz'; b.dataset.feel = 'switch'; b.hidden = true;
      b.innerHTML = '<span>LUZ</span>'; b.setAttribute('aria-pressed', 'false'); b.setAttribute('aria-label', 'Linterna');
      b.addEventListener('click', () => { LUZ.quiere = !LUZ.quiere; try { localStorage.setItem(LUZ_KEY, LUZ.quiere ? '1' : '0'); } catch (_) {} luzSync(); });
      host.appendChild(b);
      LUZ.nodes.push(b);
    }
    return true;
  }
  function luzPaint() {
    if (!luzMount()) return;
    const key = LUZ.puede + '|' + LUZ.on + '|' + LUZ.quiere;
    if (key === LUZ.paint) return;
    LUZ.paint = key;
    for (const b of LUZ.nodes) { b.hidden = !LUZ.puede; b.classList.toggle('is-on', LUZ.on); b.setAttribute('aria-pressed', LUZ.on ? 'true' : 'false'); b.setAttribute('aria-label', LUZ.on ? 'Linterna encendida' : 'Linterna'); }
  }
  function luzSync() {
    const t = luzTrack(), activo = escActivo();
    LUZ.puede = luzPuede(t);
    if (!LUZ.busy) {
      if ((!LUZ.puede || !activo) && LUZ.on) luzPon(false);
      else if (LUZ.puede && activo && LUZ.quiere && (!LUZ.on || LUZ.track !== t)) luzPon(true);
      else if (LUZ.puede && !LUZ.quiere && LUZ.on) luzPon(false);
    }
    luzPaint();
  }
  // Mientras ESCÁNER pinta, cada 0,4 s se mira si se salió (otra cámara, otro módulo, descanso, página
  // oculta, la cámara de frente): la linterna se apaga y el botón vuelve a ser el de foto.
  function escVivo() {
    LUZ.vivo = performance.now();
    if (LUZ.timer) return;
    LUZ.timer = setInterval(() => {
      const fuera = performance.now() - LUZ.vivo > 700 || !escActivo();
      if (fuera) {
        if (LUZ.on) luzPon(false);
        LUZ.puede = false; luzPaint();
        if (REC.layer && !REC.layer.hidden) REC.layer.hidden = true;        // (v137: el recuadro se queda guardado, sin verse fuera de ESCÁNER)
        if (performance.now() - LUZ.vivo > 700 || typeof camFamily === 'undefined' || camFamily !== 'ESCANER') { escBoton(false); clearInterval(LUZ.timer); LUZ.timer = 0; }
      }
    }, 400);
  }
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.hidden && LUZ.on) luzPon(false); });

  // ══ 7 · EL RECUADRO (v137) ═════════════════════════════════════════════════
  // De fábrica se escanea lo que se ve, entero. Si se quiere una zona, se marca a mano, y es opcional:
  // arrastrar en diagonal sobre el visor dibuja un recuadro; arrastrarlo por dentro lo mueve; de una
  // esquina, o con dos dedos, cambia de tamaño; la × lo quita. Nunca se mueve solo: queda donde la persona
  // lo dejó (en fracciones del visor) hasta que lo cambie o lo quite. Vive en una capa sobre el visor (no
  // se pinta en la imagen: no sale en un video); fuera de él, la imagen en penumbra.
  // Con los gestos de docs/gestos.js (sin tocar ese archivo, por sus eventos): un deslizar de lado sigue
  // siendo de los favoritos y dos dedos fuera del recuadro, del zoom. El recuadro empieza solo cuando el dedo
  // va en diagonal (los dos ejes pasan de REC_GO), y ese dedo ya no llega a los gestos al soltarse; si entra
  // un segundo dedo (el zoom), el dibujo se deshace. Un dedo sobre el recuadro es del recuadro.
  const REC = { on: false, x: 0, y: 0, w: 0, h: 0, layer: null, box: null, pend: null, draw: false, prev: null, grab: null, pins: new Map(), pos: '', box0: '' };
  const REC_MIN = 72, REC_GO = 14;
  const recQuad = mirror => { const x0 = mirror ? 1 - REC.x - REC.w : REC.x; return [x0, REC.y, x0 + REC.w, REC.y, x0 + REC.w, REC.y + REC.h, x0, REC.y + REC.h]; };
  const visorEl = () => document.getElementById('display');
  const recFeel = (kind, x) => { try { if (window.flipFeel && flipFeel.tap) flipFeel.tap(kind, 'down', x); } catch (_) {} };
  function recPuede() {
    const b = document.body;
    return !!(CFG.recuadro && b && escActivo() && !b.classList.contains('tex-galeria-abierta') && !b.classList.contains('cam-video') && !b.classList.contains('is-recording') && !BAR.on && !BAR.uniendo);
  }
  function recMount() {
    if (REC.layer && REC.layer.isConnected) return true;
    if (!document.body) return false;
    if (!document.getElementById('escRecCss')) {
      const css = document.createElement('style'); css.id = 'escRecCss';
      css.textContent = '.esc-marco{position:fixed;left:0;top:0;width:0;height:0;z-index:5;overflow:hidden;pointer-events:none}.esc-marco[hidden]{display:none !important}' +
        '.esc-recuadro{position:absolute;box-sizing:border-box;border:1.5px solid rgba(255,255,255,.95);border-radius:3px;box-shadow:0 0 0 200vmax rgba(8,9,10,.46);pointer-events:auto;touch-action:none;cursor:move;-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none}' +
        '.esc-asa{position:absolute;width:44px;height:44px;touch-action:none}.esc-asa::before{content:"";position:absolute;width:16px;height:16px;border:0 solid #fff}' +
        '.esc-asa[data-asa="0"]{left:-22px;top:-22px;cursor:nwse-resize}.esc-asa[data-asa="0"]::before{left:20px;top:20px;border-width:3.5px 0 0 3.5px}' +
        '.esc-asa[data-asa="1"]{right:-22px;top:-22px;cursor:nesw-resize}.esc-asa[data-asa="1"]::before{right:20px;top:20px;border-width:3.5px 3.5px 0 0}' +
        '.esc-asa[data-asa="2"]{right:-22px;bottom:-22px;cursor:nwse-resize}.esc-asa[data-asa="2"]::before{right:20px;bottom:20px;border-width:0 3.5px 3.5px 0}' +
        '.esc-asa[data-asa="3"]{left:-22px;bottom:-22px;cursor:nesw-resize}.esc-asa[data-asa="3"]::before{left:20px;bottom:20px;border-width:0 0 3.5px 3.5px}' +
        '.esc-quita{position:absolute;top:-40px;left:50%;width:30px;height:30px;margin-left:-15px;padding:0;border:0;border-radius:50%;background:rgba(8,9,10,.62);color:#F4F1EA;font:700 17px/30px var(--si-fuente,var(--font-ui,system-ui));text-align:center;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent}' +
        '.esc-recuadro.quita-abajo .esc-quita{top:auto;bottom:-40px}.esc-recuadro.quita-dentro .esc-quita{top:6px}' +
        '.esc-recuadro.dibujando .esc-asa,.esc-recuadro.dibujando .esc-quita{display:none}';
      document.head.appendChild(css);
    }
    const layer = document.createElement('div');
    layer.id = 'escMarco'; layer.className = 'esc-marco'; layer.hidden = true;
    layer.innerHTML = '<div class="esc-recuadro" role="group" aria-label="Recuadro que se escanea">' + [0, 1, 2, 3].map(k => '<i class="esc-asa" data-asa="' + k + '" aria-hidden="true"></i>').join('') + '<button class="esc-quita" type="button" data-feel="key" aria-label="Quitar el recuadro">×</button></div>';
    document.body.appendChild(layer);
    const box = layer.firstChild;
    REC.layer = layer; REC.box = box;
    box.addEventListener('pointerdown', e => {
      if (e.target.closest('.esc-quita') || (e.pointerType === 'mouse' && e.button !== 0)) return;
      e.preventDefault(); e.stopPropagation();
      try { box.setPointerCapture(e.pointerId); } catch (_) {}
      REC.pins.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const asa = e.target.closest('[data-asa]');
      recAgarra(asa && REC.pins.size === 1 ? +asa.dataset.asa : null);
    });
    box.addEventListener('pointermove', e => { const p = REC.pins.get(e.pointerId); if (!p || !REC.grab) return; p.x = e.clientX; p.y = e.clientY; recMueve(); if (e.cancelable) e.preventDefault(); });
    const suelta = e => { if (!REC.pins.delete(e.pointerId)) return; if (REC.pins.size) recAgarra(null); else REC.grab = null; };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) box.addEventListener(type, suelta);
    box.querySelector('.esc-quita').addEventListener('click', e => { e.stopPropagation(); recQuita(e.clientX); });
    return true;
  }
  // La capa justo encima de la imagen del visor y el recuadro en sus fracciones (solo se escribe si cambió).
  function recPlace() {
    if (!REC.on && (!REC.layer || REC.layer.hidden)) return;
    if (!recMount()) return;
    const show = REC.on && recPuede();
    if (REC.layer.hidden === show) REC.layer.hidden = !show;
    if (!show) return;
    const v = visorEl();
    if (!v) return;
    const r = v.getBoundingClientRect(), pos = [r.left, r.top, r.width, r.height].map(n => Math.round(n * 100) / 100), key = pos.join(',');
    if (key !== REC.pos) { REC.pos = key; Object.assign(REC.layer.style, { left: pos[0] + 'px', top: pos[1] + 'px', width: pos[2] + 'px', height: pos[3] + 'px' }); }
    const bx = [REC.x * r.width, REC.y * r.height, REC.w * r.width, REC.h * r.height].map(n => Math.round(n * 100) / 100), bk = bx.join(',');
    if (bk !== REC.box0) {
      REC.box0 = bk; Object.assign(REC.box.style, { left: bx[0] + 'px', top: bx[1] + 'px', width: bx[2] + 'px', height: bx[3] + 'px' });
      // (la × va FUERA del recuadro —arriba; si no cabe, abajo—: dentro, un dedo que mueve o escala la tocaría)
      const arriba = bx[1] >= 40, abajo = !arriba && r.height - bx[1] - bx[3] >= 40;
      REC.box.classList.toggle('quita-abajo', abajo); REC.box.classList.toggle('quita-dentro', !arriba && !abajo);
    }
  }
  function recSync() { if (REC.on || (REC.layer && !REC.layer.hidden)) recPlace(); }
  function recAgarra(asa) {
    const v = visorEl();
    if (!v) return;
    const pts = [...REC.pins.values()].map(p => ({ x: p.x, y: p.y }));
    REC.grab = { r: v.getBoundingClientRect(), pts, rect: { x: REC.x, y: REC.y, w: REC.w, h: REC.h }, asa: pts.length === 1 ? asa : null, modo: pts.length >= 2 ? 'pinza' : asa != null ? 'asa' : 'mueve' };
  }
  function recMueve() {
    const g = REC.grab, r = g.r, W = r.width, H = r.height, pts = [...REC.pins.values()], mw = Math.min(1, REC_MIN / W), mh = Math.min(1, REC_MIN / H);
    let { x, y, w, h } = g.rect;
    if (g.modo === 'mueve' || pts.length < 2 && g.modo === 'pinza') {
      x = clamp(x + (pts[0].x - g.pts[0].x) / W, 0, 1 - w); y = clamp(y + (pts[0].y - g.pts[0].y) / H, 0, 1 - h);
    } else if (g.modo === 'asa') {
      // (la esquina contraria queda quieta; la que se toma sigue al dedo, sin voltearse ni bajar del mínimo)
      const cs = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], mc = cs[g.asa], fc = cs[(g.asa + 2) % 4];
      let nx = clamp(mc[0] + (pts[0].x - g.pts[0].x) / W, 0, 1), ny = clamp(mc[1] + (pts[0].y - g.pts[0].y) / H, 0, 1);
      nx = mc[0] >= fc[0] ? clamp(Math.max(nx, fc[0] + mw), 0, 1) : clamp(Math.min(nx, fc[0] - mw), 0, 1);
      ny = mc[1] >= fc[1] ? clamp(Math.max(ny, fc[1] + mh), 0, 1) : clamp(Math.min(ny, fc[1] - mh), 0, 1);
      x = Math.min(fc[0], nx); y = Math.min(fc[1], ny); w = Math.abs(nx - fc[0]); h = Math.abs(ny - fc[1]);
    } else {
      // (dos dedos: escala alrededor de su medio, que se puede llevar a otro lado)
      const d0 = Math.max(8, Math.hypot(g.pts[0].x - g.pts[1].x, g.pts[0].y - g.pts[1].y)), d1 = Math.max(8, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)), s = d1 / d0;
      const pw = clamp(w * W * s, Math.min(W, REC_MIN), W), ph = clamp(h * H * s, Math.min(H, REC_MIN), H);
      const cx = (x + w / 2) * W + ((pts[0].x + pts[1].x) - (g.pts[0].x + g.pts[1].x)) / 2, cy = (y + h / 2) * H + ((pts[0].y + pts[1].y) - (g.pts[0].y + g.pts[1].y)) / 2;
      w = pw / W; h = ph / H; x = clamp(cx / W - w / 2, 0, 1 - w); y = clamp(cy / H - h / 2, 0, 1 - h);
    }
    Object.assign(REC, { x, y, w, h });
    recPlace();
  }
  // (lo que había antes del dibujo, si el dibujo no siguió)
  function recVuelve() { if (REC.prev) Object.assign(REC, REC.prev, { on: true }); else REC.on = false; REC.prev = null; }
  function recCancela() { if (REC.draw) recVuelve(); REC.pend = null; REC.draw = false; if (REC.box) REC.box.classList.remove('dibujando'); recPlace(); }
  // (un recuadro dibujado chico crece hasta el mínimo alrededor de su centro; un toque —casi nada— no deja ninguno)
  function recMinimo() {
    const v = visorEl(), r = v ? v.getBoundingClientRect() : null;
    if (!r || !r.width) return;
    const mw = Math.min(1, REC_MIN / r.width), mh = Math.min(1, REC_MIN / r.height);
    if (REC.w * r.width < 24 && REC.h * r.height < 24) { recVuelve(); return; }
    if (REC.w < mw) { const c = REC.x + REC.w / 2; REC.w = mw; REC.x = clamp(c - mw / 2, 0, 1 - mw); }
    if (REC.h < mh) { const c = REC.y + REC.h / 2; REC.h = mh; REC.y = clamp(c - mh / 2, 0, 1 - mh); }
  }
  function recQuita(x) {
    REC.on = false; REC.prev = null; REC.grab = null; REC.pins.clear();
    if (REC.layer) REC.layer.hidden = true;
    recFeel('key', x);
  }
  if (typeof addEventListener === 'function') {
    // (estos tres van en captura en window y se registran antes que los de docs/gestos.js: ven el dedo primero)
    addEventListener('pointerdown', e => {
      const t = e.target;
      // un segundo dedo mientras uno agarra el recuadro: los dos son del recuadro (se escala), no del zoom
      if (REC.grab && REC.pins.size === 1 && !REC.pins.has(e.pointerId) && t && t.id === 'display' && REC.box) {
        e.stopImmediatePropagation(); if (e.cancelable) e.preventDefault();
        try { REC.box.setPointerCapture(e.pointerId); } catch (_) {}
        REC.pins.set(e.pointerId, { x: e.clientX, y: e.clientY }); recAgarra(null);
        return;
      }
      if (REC.pend) { if (e.pointerId !== REC.pend.id) recCancela(); return; }   // (un segundo dedo: es del zoom)
      if (!CFG.recuadro || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
      if (!t || t.id !== 'display' || !recPuede()) return;
      if (typeof camStickerSelId !== 'undefined' && camStickerSelId !== null) return;
      REC.pend = { id: e.pointerId, x0: e.clientX, y0: e.clientY };
    }, true);
    addEventListener('pointermove', e => {
      const p = REC.pend;
      if (!p || e.pointerId !== p.id) return;
      if (document.body.classList.contains('ges-pellizco')) { recCancela(); return; }
      const dx = e.clientX - p.x0, dy = e.clientY - p.y0;
      if (!REC.draw) {
        if (Math.abs(dx) < REC_GO || Math.abs(dy) < REC_GO) return;
        REC.draw = true; REC.prev = REC.on ? { x: REC.x, y: REC.y, w: REC.w, h: REC.h } : null;
        if (recMount()) REC.box.classList.add('dibujando');
        recFeel('soft', e.clientX);
      }
      const v = visorEl();
      if (!v) return;
      const r = v.getBoundingClientRect(), fx = X => clamp((X - r.left) / r.width, 0, 1), fy = Y => clamp((Y - r.top) / r.height, 0, 1);
      const ax = fx(p.x0), ay = fy(p.y0), bx = fx(e.clientX), by = fy(e.clientY);
      Object.assign(REC, { on: true, x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(bx - ax), h: Math.abs(by - ay) });
      recPlace();
      if (e.cancelable) e.preventDefault();
    }, true);
    const fin = e => {
      const p = REC.pend;
      if (!p || e.pointerId !== p.id) return;
      REC.pend = null;
      if (!REC.draw) return;
      REC.draw = false;
      if (REC.box) REC.box.classList.remove('dibujando');
      if (e.type === 'pointercancel') recVuelve(); else { recMinimo(); REC.prev = null; }
      e.stopImmediatePropagation();                  // (ese dedo no sigue a los gestos: no es un deslizar entre favoritos ni un toque)
      recPlace();
    };
    addEventListener('pointerup', fin, true);
    addEventListener('pointercancel', fin, true);
    addEventListener('resize', () => recSync());
  }
  // (pruebas y quien lo necesite) el recuadro en fracciones del visor
  function recPon(x, y, w, h) {
    const v = visorEl(), r = v ? v.getBoundingClientRect() : { width: 400, height: 300 }, mw = Math.min(1, REC_MIN / r.width), mh = Math.min(1, REC_MIN / r.height);
    const W = clamp(+w || 0, mw, 1), H = clamp(+h || 0, mh, 1);
    Object.assign(REC, { on: true, w: W, h: H, x: clamp(+x || 0, 0, 1 - W), y: clamp(+y || 0, 0, 1 - H), prev: null });
    recPlace();
    return recEstado();
  }
  function recEstado() {
    const b = REC.box && REC.layer && !REC.layer.hidden ? REC.box.getBoundingClientRect() : null;
    return { on: REC.on, x: +REC.x.toFixed(4), y: +REC.y.toFixed(4), w: +REC.w.toFixed(4), h: +REC.h.toFixed(4), visible: !!b, caja: b ? [b.left, b.top, b.width, b.height].map(n => +n.toFixed(2)) : null };
  }

  window.renderEscaner = renderEscaner;
  window.flipEscaner = {
    escanear, release, tesela, teselaPeriodo, teselaAzar, costura, squareToQuad, aspectOf, refinar, aplanarDocumento, esPagina: esPaginaVar,
    // (pruebas) escanear como el disparador; la linterna
    escaneaAhora: x => escanearAhora(x), escaneando: () => SCAN.busy, luz: { estado: () => ({ quiere: LUZ.quiere, on: LUZ.on, puede: LUZ.puede }), pon: on => { LUZ.quiere = !!on; try { localStorage.setItem(LUZ_KEY, on ? '1' : '0'); } catch (_) {} luzSync(); return LUZ.quiere; } },
    detectar: (px, w, h) => detectarQuad(px, w, h),
    // (v137) el recuadro a mano: pon(x, y, ancho, alto) en fracciones del visor · quita() · estado() · zona(): lo que se escanearía, en puntos de la fuente
    recuadro: { pon: recPon, quita: () => { recQuita(); return recEstado(); }, estado: recEstado, zona: () => { const d = document.getElementById('display'); return typeof vid !== 'undefined' && vid && vid.videoWidth ? zonaVista(vid.videoWidth, vid.videoHeight, d ? d.width : vid.videoWidth, d ? d.height : vid.videoHeight, typeof camMirror === 'function' ? camMirror() : false).map(v => +v.toFixed(2)) : null; } },
    VARIANTES: ['PLANA', 'CONTINUA'],
    CFG, _yaw: YAWDBG,
    // (pruebas) el costo de cada pieza nueva sobre una imagen (ms por vez)
    _costos(source, up) {
      const srcW = source.videoWidth || source.width, srcH = source.videoHeight || source.height, crop = [0, 0, srcW, srcH], img = detImage(source, crop), upc = upCamara(up || [0, 0.5, 0.86], false);
      const t = (fn, n) => { const t0 = performance.now(); for (let i = 0; i < n; i++) fn(); return +((performance.now() - t0) / n).toFixed(3); };
      const g = zonaGravedad(upc, srcW, srcH, crop, null, null, 0), gp = zonaGravedad(upCamara([0, 1, 0.15], false), srcW, srcH, crop, null, null, 0), lum = sampler(img.px, img.w, img.h, crop);
      const big = imagenGrande(source, crop, 720), f = { data: big.px, w: big.w, h: big.h };
      return {
        zonaGravedad: t(() => zonaGravedad(upc, srcW, srcH, crop, null, null, 0), 200), luzGanancia: t(() => gainsOf(img.px, img.w, img.h, g.quad), 50), textura: t(() => texturaDe(img.px, img.w, img.h, g.quad), 50),
        giroPared128: t(() => guinadaPeriodica(lum, gp, 128), 5), barridoGris: t(() => grisDe(f.data, f.w, f.h), 10),
        barridoRegistro: (() => { const F = grisDe(f.data, f.w, f.h), K = grisDe(f.data, f.w, f.h); return t(() => registra(F, K, { a: 1, b: 0, x: 8, y: 4 }), 10); })(),
      };
    },
    // la zona de la gravedad suelta (pruebas): arriba en ejes del aparato
    zonaGravedad: (arriba, srcW, srcH, crop, kf, espejo) => zonaGravedad(upCamara(arriba, !!espejo), srcW, srcH, crop || [0, 0, srcW, srcH], null, kf),
    // La capa de sensores. simula(v): lecturas falsas (v en ejes del aparato, como la gravedad del
    // navegador; null: se quita); evento(tipo, datos): un devicemotion / deviceorientation de mentira.
    sensor: {
      simula(v) {
        if (v == null) { SEN.fake = false; SEN.up = null; SEN.fuente = 'ninguna'; return null; }
        const m = Math.hypot(v[0], v[1], v[2]) || 1;
        SEN.fake = true; SEN.fuente = 'simulada'; SEN.up = [v[0] / m, v[1] / m, v[2] / m]; SEN.at = now();
        return SEN.up.slice();
      },
      evento(tipo, datos) {
        const keep = SEN.fake; SEN.fake = false;
        try { if (tipo === 'devicemotion') onMotion(datos); else if (tipo === 'deviceorientation') onOrientation(datos); } finally { SEN.fake = keep; }
        return SEN.up ? SEN.up.slice() : null;
      },
      reinicia() { Object.assign(SEN, { up: null, at: 0, n: 0, sign: 0, votos: 0, pose: 0, raw: null, rawAt: 0, fake: false }); if (SEN.fuente !== 'gravedad') SEN.fuente = 'ninguna'; },
      estado: () => ({ fuente: SEN.fuente, permiso: SEN.permiso, signo: SEN.sign, votos: SEN.votos, pose: +SEN.pose.toFixed(2), arriba: SEN.up ? SEN.up.map(v => +v.toFixed(4)) : null, lecturas: SEN.n, on: SEN.on, gravedad: !!SEN.gs, movimiento: SEN.motion }),
    },
    focal: { valor: focal, lista: () => focales().slice(), borra() { focalList = []; try { localStorage.removeItem(FOCAL_KEY); } catch (_) {} } },
    // El barrido sin el gesto (pruebas): empieza(); cuadro(fuente, { arriba, espejo, crop }) por cuadro;
    // termina({ guardar }) → Promise del mosaico { data, w, h, tesela, poses, … }.
    barrido: {
      empieza: () => (ensureGl() ? barEmpieza() : false),
      cuadro(source, o) { o = o || {}; if (!BAR.on) return null; const srcW = source.videoWidth || source.width, srcH = source.videoHeight || source.height; return barAlimenta(source, srcW, srcH, o.crop || [0, 0, srcW, srcH], !!o.espejo, o.arriba !== undefined ? o.arriba : liveUp()); },
      termina: async o => { BAR.media = !!(o && o.media); try { return await barTerminaYGuarda(!(o && o.guardar === false), o); } finally { BAR.media = false; } },
      estado: () => ({ on: BAR.on, uniendo: BAR.uniendo, claves: BAR.keys.length, cuadros: BAR.n, usados: BAR.usados, movidos: BAR.movidos, perdidos: BAR.perdidos, ms: +BAR.ms.toFixed(2), msMax: +BAR.msMax.toFixed(1), ultimo: S.lastSweep || null }),
      HOLD: BAR_HOLD,
    },
    state: () => ({ frame: S.frame, ms: +S.ms.toFixed(2), detMs: +S.detMs.toFixed(2), dets: S.dets, found: S.found, modo: S.modo || 'libre', from: S.from || null, k: S.k == null ? null : +S.k.toFixed(3), worker: S.worker && !!W.worker, gl: !!G.gl, failed: G.failed, lost: G.lost, saved: S.saved, lastSave: S.lastSave, quad: S.own && S.own.quad ? S.own.quad.map(v => +v.toFixed(3)) : null }),
  };
})();
