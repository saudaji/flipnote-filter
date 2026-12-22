'use strict';

// OSCAM · VECTOR: la escena, trazada por el haz de un osciloscopio. (Las variantes X–Y, FFT, TIEMPO
// y LGCY se retiraron en noviembre de 2026; «mode» se conserva en la firma por quien la llama.)
const opticalScopes = new WeakMap();
// Los estados vivos, para poder soltar sus capas cuando OSCAM lleva un rato sin pintarse.
const opticalScopeRefs = [];
function releaseOpticalScopes() {
  for (let i = opticalScopeRefs.length - 1; i >= 0; i--) {
    const state = opticalScopeRefs[i].deref();
    if (!state) { opticalScopeRefs.splice(i, 1); continue; }
    const V = state.vector;
    if (!V) continue;
    for (const frame of V.frames || []) if (frame.layer) { frame.layer.width = 0; frame.layer.height = 0; }
    for (const layer of V.pool || []) { layer.width = 0; layer.height = 0; }
    if (V.frames) V.frames.length = 0;
    if (V.pool) V.pool.length = 0;
    if (V.drawn) V.drawn.fill(0);
    V.primed = false;
  }
  beamRelease();
}
// El estado de un visor: lo crea plotOpticalScope y lo llena plotVectorBeam (state.vector).
function createOpticalScope() {
  return {};
}

// ── VECTOR ───────────────────────────────────────────────────────────
// Referencia: osciloscopio analógico en X-Y con fósforo P31 y blanking por el eje Z.
// La escena se convierte en trazos que un haz recorre uno tras otro:
//   1. La luminancia se promedia en el tiempo solo donde no hay movimiento: el ruido del
//      sensor no llega al contorno y un objeto que se mueve responde en el mismo cuadro.
//   2. Un borde es el cruce por cero de una diferencia de gaussianas. Cada borde da un
//      único trazo con posición subpíxel, sin escalones ni líneas dobles.
//   3. Los cruces se enlazan en cadenas. Se dibujan las más largas y contrastadas hasta
//      agotar el recorrido que el haz puede cubrir en un cuadro.
//   4. Un haz recorre los trazos (ver «El haz», más abajo): su brillo sale de su velocidad, el
//      amplificador lo sigue con retraso y un sobreimpulso suave, y entre trazos queda un retorno
//      tenue. Cuanto más recorrido tiene la escena, menos brillo por trazo.
//   5. El fósforo guarda la luz en lineal con una cola rápida y una larga, y se satura hacia blanco
//      donde se acumula. Lo que sigue quieto acumula luz; lo que se va, se desvanece despacio.
// Rejilla de análisis de VECTOR: hasta 320 columnas y unas 92 000 celdas, para que en 9:16 no
// se dispare el coste. Con 192 columnas se perdían el texto de una pantalla o una rejilla.
const VECTOR_CELLS = 92000, VECTOR_MAX_COLS = 320;
function vectorGrid(w, h) {
  const cols = Math.max(160, Math.min(VECTOR_MAX_COLS, Math.round(Math.sqrt(VECTOR_CELLS * w / h))));
  return [cols, Math.max(48, Math.round(cols * h / w))];
}

function createVectorState(cols, rows) {
  const n = cols * rows, blockCols = Math.ceil(cols / 8), blockRows = Math.ceil(rows / 8);
  const localCount = new Uint8Array(blockCols * blockRows);
  for (let y = 0; y < blockRows; y++) for (let x = 0; x < blockCols; x++) {
    localCount[y * blockCols + x] = Math.min(8, cols - x * 8) * Math.min(8, rows - y * 8);
  }
  return {
    cols, rows,
    smooth: new Float32Array(n), fine: new Float32Array(n), wide: new Float32Array(n),
    tmp: new Float32Array(n), grad: new Float32Array(n),
    seen: new Uint8Array(n), drawn: new Uint8Array(n),
    blockCols, local: new Float32Array(localCount.length), localCount, density: new Uint16Array(localCount.length), hist: new Uint32Array(64),
    px: new Float32Array(2 * n), py: new Float32Array(2 * n), strength: new Float32Array(2 * n),
    linkA: new Int32Array(2 * n).fill(-1), linkB: new Int32Array(2 * n).fill(-1), used: new Uint8Array(2 * n),
    // el anclaje del haz: la posición filtrada de cada cruce, su velocidad y el cuadro en que se vio
    fx: new Float32Array(2 * n), fy: new Float32Array(2 * n), fvx: new Float32Array(2 * n), fvy: new Float32Array(2 * n), fAt: new Int32Array(2 * n).fill(-9),
    frameNo: 0, highS: 0, held: [],
    active: [], frames: [], chains: [], primed: false,
  };
}

// Binomial separable [1 4 6 4 1] / 16, σ ≈ 1 celda.
function vectorBlur(src, dst, tmp, cols, rows) {
  for (let y = 0; y < rows; y++) {
    const row = y * cols, innerStart = Math.min(2, cols), innerEnd = Math.max(innerStart, cols - 2);
    for (let x = 0; x < innerStart; x++) {
      const i = row + x;
      tmp[i] = (src[row] + src[row + Math.min(cols - 1, x + 2)]
        + 4 * (src[row + Math.max(0, x - 1)] + src[row + Math.min(cols - 1, x + 1)]) + 6 * src[i]) * 0.0625;
    }
    for (let i = row + innerStart; i < row + innerEnd; i++) {
      tmp[i] = (src[i - 2] + src[i + 2] + 4 * (src[i - 1] + src[i + 1]) + 6 * src[i]) * 0.0625;
    }
    for (let x = innerEnd; x < cols; x++) {
      const i = row + x, last = row + cols - 1;
      tmp[i] = (src[i - 2] + src[last] + 4 * (src[i - 1] + src[Math.min(i + 1, last)]) + 6 * src[i]) * 0.0625;
    }
  }
  for (let y = 0; y < rows; y++) {
    const u2 = (y > 1 ? y - 2 : 0) * cols, u1 = (y > 0 ? y - 1 : 0) * cols;
    const d1 = (y < rows - 1 ? y + 1 : rows - 1) * cols, d2 = (y < rows - 2 ? y + 2 : rows - 1) * cols, row = y * cols;
    for (let x = 0; x < cols; x++) {
      dst[row + x] = (tmp[u2 + x] + tmp[d2 + x] + 4 * (tmp[u1 + x] + tmp[d1 + x]) + 6 * tmp[row + x]) * 0.0625;
    }
  }
}

function vectorGradients(V) {
  const { cols, rows, smooth, fine, wide, tmp, grad, hist, local, localCount, blockCols } = V;
  vectorBlur(smooth, fine, tmp, cols, rows);
  vectorBlur(fine, wide, tmp, cols, rows);
  vectorBlur(wide, wide, tmp, cols, rows);
  // wide pasa a ser la diferencia de gaussianas; su cruce por cero marca el borde.
  hist.fill(0);
  local.fill(0);
  for (let y = 0; y < rows; y++) {
    const up = (y > 0 ? y - 1 : y) * cols, dn = (y < rows - 1 ? y + 1 : y) * cols, row = y * cols;
    const blockRow = (y >> 3) * blockCols;
    for (let x = 0; x < cols; x++) {
      const p = row + x, f = fine[p];
      const gx = (x < cols - 1 ? fine[p + 1] : f) - (x > 0 ? fine[p - 1] : f);
      const gy = fine[dn + x] - fine[up + x];
      const g = Math.sqrt(gx * gx + gy * gy) * 0.5;
      grad[p] = g;
      hist[g >= 0.063 ? 63 : (g * 1000) | 0]++;
      // Media del gradiente por bloques: lo que es textura (un estuco, una tela) tiene borde por todas partes.
      local[blockRow + (x >> 3)] += g;
      wide[p] = f - wide[p];
    }
  }
  for (let b = 0; b < local.length; b++) local[b] /= localCount[b];
}

// Devuelve las cadenas de contorno del cuadro, ya filtradas y en el orden del haz.
// stab (0…1) es el mando ESTABILIDAD. A 1 el trazo se ancla (diagnóstico y recetas de una auditoría
// externa, comprobados aquí con la cámara de un teléfono: el trazo se movía 0,13 celdas por cuadro con
// el teléfono quieto y aparecían y desaparecían trazos):
//   · la luz de cada celda se promedia en el tiempo con una rampa continua (los tres escalones de
//     antes hacían saltar el cruce cuando el ruido rozaba un corte), y más cuanto más estabilidad;
//   · el umbral sigue a la escena despacio y con zona muerta (antes saltaba de golpe con la exposición);
//   · cada cruce del contorno con la rejilla recuerda dónde estaba y se filtra en el tiempo (filtro
//     «1 €»: quieto, casi no se mueve; si la figura se mueve, la sigue en el mismo cuadro);
//   · un trazo que falta un cuadro en una zona quieta se sostiene un momento en vez de parpadear;
//   · el haz no invierte trazos ni cambia de punto de arranque de un cuadro al siguiente.
function vectorContours(V, luma, sensitivity, detail, firstFrame, stab = 1, dt = 1 / 30) {
  const { cols, rows, smooth, wide, grad, px, py, strength, linkA, linkB, used, hist, local, blockCols } = V;
  const n = cols * rows;
  if (firstFrame) { smooth.set(luma); V.fAt.fill(-9); V.held.length = 0; V.highS = 0; }
  else {
    const floor = 0.51 + (0.06 - 0.51) * stab;
    for (let p = 0; p < n; p++) {
      const d = luma[p] - smooth[p], ad = d < 0 ? -d : d;
      let k = (ad - 0.014) / 0.041; k = k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k);
      smooth[p] += d * (floor + (1 - floor) * k);
    }
  }
  const frameNo = ++V.frameNo;
  vectorGradients(V);
  // Umbral: un suelo absoluto que fija SENSITIVITY y otro relativo a la textura de la escena.
  let acc = 0, median = 0;
  while (median < 63 && (acc += hist[median]) < n / 2) median++;
  // (la mediana, afinada dentro de su cubeta: entera, un 2 % de exposición la hacía saltar un escalón)
  const inside = hist[median] ? 1 - (acc - n / 2) / hist[median] : 0.5;
  const raw = Math.max(0.0105 * (1.9 - 1.5 * sensitivity), (median + inside) * 0.001 * 3.2);
  if (!V.highS || firstFrame) V.highS = raw;
  else if (globalThis.flipToma && globalThis.flipToma.activa > 0) { /* grabando: el umbral del arranque de la toma */ }
  else { const d = raw - V.highS, dead = stab > 0.5 ? 0.0012 : 0; if (Math.abs(d) > dead) V.highS += (d - Math.sign(d) * dead) * (0.12 + 0.88 * (1 - stab)); }
  const high = V.highS;
  const low = high * 0.42;

  for (const e of V.active) { linkA[e] = -1; linkB[e] = -1; used[e] = 0; }
  const active = V.active; active.length = 0;
  // Cruces por bloque: donde hay borde por todas partes (estuco, tela, follaje) es textura.
  const density = V.density;
  density.fill(0);
  function cross(e) {
    if (linkA[e] !== -1) return;
    const p = e >> 1, q = e & 1 ? p + cols : p + 1;
    const a = wide[p], b = wide[q], t = a / (a - b);
    const x = p % cols, y = (p / cols) | 0;
    density[(y >> 3) * blockCols + (x >> 3)]++;
    if (e & 1) { px[e] = x; py[e] = y + t; } else { px[e] = x + t; py[e] = y; }
    strength[e] = grad[p] + (grad[q] - grad[p]) * t;
    active.push(e);
  }
  function link(a, b) {
    cross(a); cross(b);
    if (linkA[a] === -1) linkA[a] = b; else linkB[a] = b;
    if (linkA[b] === -1) linkA[b] = a; else linkB[b] = a;
  }
  for (let y = 0; y < rows - 1; y++) {
    for (let x = 0; x < cols - 1; x++) {
      const p = y * cols + x;
      if (grad[p] < low && grad[p + 1] < low && grad[p + cols] < low && grad[p + cols + 1] < low) continue;
      const a = wide[p] > 0, b = wide[p + 1] > 0, c = wide[p + cols + 1] > 0, d = wide[p + cols] > 0;
      if (a === b && b === c && c === d) continue;
      const top = 2 * p, right = 2 * (p + 1) + 1, bottom = 2 * (p + cols), left = 2 * p + 1;
      const t = a !== b, r = b !== c, m = c !== d, l = d !== a;
      if (t && r && m && l) {
        const centre = wide[p] + wide[p + 1] + wide[p + cols] + wide[p + cols + 1] > 0;
        if (a === centre) { link(top, right); link(bottom, left); } else { link(top, left); link(right, bottom); }
      } else if (t && r) link(top, right);
      else if (t && m) link(top, bottom);
      else if (t && l) link(top, left);
      else if (r && m) link(right, bottom);
      else if (r && l) link(right, left);
      else if (m && l) link(bottom, left);
    }
  }
  // El anclaje: cada cruce se filtra contra su posición del cuadro anterior (la suya, o la de un
  // vecino si el borde se corrió de celda). Corte bajo cuando está quieto, alto cuando se mueve.
  if (!firstFrame) {
    const { fx, fy, fvx, fvy, fAt } = V, last = frameNo - 1;
    const aD = 1 / (1 + (1 / (6.2832 * 1.5)) / dt), fMin = 0.55 + 4.5 * (1 - stab), beta = 0.22, TAU = 6.2832;
    const near = [0, 2, -2, 2 * cols, -2 * cols, 1, -1, 2 * cols + 1, -2 * cols + 1, 2 * cols - 1, -2 * cols - 1, 3, -3];
    for (const e of active) {
      const x = px[e], y = py[e];
      let from = -1, best = 2.6;                                          // (1,6 celdas)²
      for (let k = 0; k < near.length; k++) {
        const o = e + near[k];
        if (o < 0 || o >= fAt.length || fAt[o] !== last) continue;
        const d = (fx[o] - x) * (fx[o] - x) + (fy[o] - y) * (fy[o] - y);
        if (d < best) { best = d; from = o; if (k === 0 && d < 0.6) break; }
      }
      if (from < 0) { fvx[e] = 0; fvy[e] = 0; continue; }                 // sin historia: borde nuevo o figura en movimiento
      const hx = fx[from], hy = fy[from];
      const vx = fvx[from] + ((x - hx) / dt - fvx[from]) * aD, vy = fvy[from] + ((y - hy) / dt - fvy[from]) * aD;
      const speed = Math.hypot(vx, vy), dist = Math.sqrt(best);
      // quieto del todo (menos de un tercio de celda y sin velocidad): el corte baja aún más y el hormigueo se congela
      const fc = stab > 0.02 && dist < 0.35 && speed < 6 ? fMin * (1 - 0.75 * stab) + beta * speed * 0.3 : fMin + beta * speed;
      const alpha = 1 / (1 + (1 / (TAU * fc)) / dt);
      px[e] = hx + (x - hx) * alpha; py[e] = hy + (y - hy) * alpha;
      fvx[e] = vx; fvy[e] = vy;
    }
    for (const e of active) { fx[e] = px[e]; fy[e] = py[e]; fAt[e] = frameNo; }
  } else for (const e of active) { V.fx[e] = px[e]; V.fy[e] = py[e]; V.fvx[e] = 0; V.fvy[e] = 0; V.fAt[e] = frameNo; }
  // Recorre las cadenas: primero las abiertas desde un extremo, después los lazos.
  const chains = [];
  const scale = cols / 192;
  const minLength = (5 + (1 - detail) * 9) * scale;
  const minDetail = (2.6 + (1 - detail) * 5) * scale;
  const { seen, drawn } = V;
  function walk(start, closed) {
    const points = [];
    let e = start, length = 0, peak = 0, sum = 0, kept = 0, lastX = 0, lastY = 0;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, textured = 0, alongC = 0, alongS = 0;
    while (e !== -1 && !used[e]) {
      used[e] = 1;
      const x = px[e], y = py[e];
      if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (points.length) {
        const dx = x - lastX, dy = y - lastY, step = Math.hypot(dx, dy);
        if (step > 1e-6) { length += step; alongC += (dx * dx - dy * dy) / step; alongS += (2 * dx * dy) / step; }
      }
      points.push(x, y); lastX = x; lastY = y;
      const s = strength[e];
      sum += s; if (s > peak) peak = s;
      if (drawn[(y | 0) * cols + (x | 0)]) kept++;
      if (density[((y | 0) >> 3) * blockCols + ((x | 0) >> 3)] > 16) textured++;
      const a = linkA[e], b = linkB[e];
      e = a !== -1 && !used[a] ? a : b !== -1 && !used[b] ? b : -1;
    }
    const count = points.length / 2;
    if (count < 3) return;
    if (closed) length += Math.hypot(points[0] - lastX, points[1] - lastY);
    // Un contorno que ya estaba en pantalla se mantiene con menos contraste: no parpadea en el umbral.
    const steady = kept > count * 0.45;
    const mean = sum / count;
    // Estructura: bordes largos y firmes. Detalle: trazos cortos o suaves que destacan sobre la
    // textura que los rodea (el texto de una pantalla, una rejilla, un cable), nunca la textura misma.
    // Dentro de una textura solo pasa lo que tiene forma limpia: un renglón, un canto, un cable.
    // El grano mismo da lazos y garabatos que recorren mucho más de lo que abarcan.
    const reach = Math.hypot(maxX - minX, maxY - minY);
    const winding = closed ? length / (2 * (maxX - minX + maxY - minY) + 1e-6) : length / (reach + 1e-6);
    // Excepción: los trazos que van todos en la misma dirección (renglones de texto, una rejilla,
    // un rayado) son dibujo, no grano, aunque serpenteen de un renglón al siguiente.
    const aligned = Math.hypot(alongC, alongS) / (length + 1e-6);
    const inTexture = textured > count * 0.4;
    if (inTexture && !(mean > high * 1.8 && length > 40 * scale)) {
      if ((closed ? winding > 1.18 : winding > 1.45) && aligned < 0.5) return;
    }
    // Estructura: largo, firme en todo su recorrido (no por un solo punto fuerte) y sin enmarañar.
    const firm = mean >= high * (steady ? 0.75 : 1);
    const structure = length >= minLength && peak >= (steady ? high * 0.68 : high) && firm && (closed || winding < 4.2);
    let level = 0;
    if (!structure) {
      if (length < minDetail || peak < high * (steady ? 0.36 : 0.5)) return;
      let around = 0;
      for (let i = 0; i < count; i += 4) around += local[((points[2 * i + 1] | 0) >> 3) * V.blockCols + ((points[2 * i] | 0) >> 3)];
      around /= Math.ceil(count / 4);
      // Un trazo largo y alineado con los suyos (un renglón entre renglones) no tiene que destacar
      // sobre lo que lo rodea: lo que lo rodea es el mismo dibujo.
      const stroke = aligned >= 0.5 && length >= 12 * scale;
      if (!stroke && mean < around * (steady ? 1.45 : 1.9) + high * 0.12) return;
      // Un garabato (el grano de una pared) recorre mucho para lo poco que abarca; un renglón,
      // un cable o el canto de un objeto abarcan casi todo lo que recorren.
      if ((closed ? winding > 1.4 : winding > (steady ? 2.4 : 2.0)) && aligned < 0.5) return;
      level = 1;
    }
    chains.push({ points, closed, length, peak, mean, level, texture: textured / count, reach, aligned, box: [minX, minY, maxX, maxY], score: length * mean * (steady ? 1.3 : 1) * (level ? 0.75 : 1) });
  }
  for (const e of active) if (!used[e] && linkB[e] === -1) walk(e, false);
  for (const e of active) if (!used[e]) walk(e, true);

  // Presupuesto del haz: primero lo más largo y contrastado.
  chains.sort((a, b) => b.score - a.score);
  const budget = (1500 + detail * 6200) * scale;
  let total = 0, keep = 0, structureLength = 0;
  while (keep < chains.length && keep < 900 && total + chains[keep].length <= budget) { total += chains[keep].length; if (!chains[keep].level) structureLength += chains[keep].length; keep++; }
  chains.length = keep;
  seen.fill(0);
  for (const chain of chains) {
    const pts = chain.points, count = pts.length / 2;
    // Suaviza el temblor de la rejilla sin redondear las esquinas: un punto donde el trazo gira
    // de verdad (mirando tres puntos a cada lado) se queda en su sitio.
    const pinned = V.pinned && V.pinned.length >= count ? V.pinned : (V.pinned = new Uint8Array(Math.max(256, count * 2)));
    const span = 3;
    for (let i = 0; i < count; i++) {
      let turn = 0;
      const before = chain.closed ? (i - span + count) % count : i - span, after = chain.closed ? (i + span) % count : i + span;
      if (before >= 0 && after < count) {
        const ax = pts[2 * i] - pts[2 * before], ay = pts[2 * i + 1] - pts[2 * before + 1];
        const bx = pts[2 * after] - pts[2 * i], by = pts[2 * after + 1] - pts[2 * i + 1];
        turn = (ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by) + 1e-6) < 0.72 ? 1 : 0;
      } else turn = 1;
      pinned[i] = turn;
    }
    for (let pass = 0; pass < 4; pass++) {
      let prevX = pts[chain.closed ? pts.length - 2 : 0], prevY = pts[chain.closed ? pts.length - 1 : 1];
      const firstX = pts[0], firstY = pts[1];
      for (let i = chain.closed ? 0 : 1; i < (chain.closed ? count : count - 1); i++) {
        const x = pts[2 * i], y = pts[2 * i + 1];
        if (!pinned[i]) {
          const nextX = i === count - 1 ? firstX : pts[2 * i + 2], nextY = i === count - 1 ? firstY : pts[2 * i + 3];
          pts[2 * i] = (prevX + 2 * x + nextX) * 0.25; pts[2 * i + 1] = (prevY + 2 * y + nextY) * 0.25;
        }
        prevX = x; prevY = y;
      }
    }
    for (let i = 0; i < count; i++) {
      const cx = pts[2 * i] | 0, cy = pts[2 * i + 1] | 0;
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const x = cx + ox, y = cy + oy;
        if (x >= 0 && y >= 0 && x < cols && y < rows) seen[y * cols + x] = 1;
      }
    }
    if (chain.closed) {
      // Un lazo se recorre siempre en el mismo sentido y empieza en su punto más arriba a la izquierda
      // (el extremo en una dirección oblicua: en un cuadrado, su esquina; «el más alto» a secas, en un
      // borde horizontal, cambiaba de un cuadro al siguiente por una milésima de celda).
      let area = 0;
      for (let i = 0; i < count; i++) { const j = (i + 1) % count; area += pts[2 * i] * pts[2 * j + 1] - pts[2 * j] * pts[2 * i + 1]; }
      if (area < 0) { for (let i = 0, j = count - 1; i < j; i++, j--) { const x = pts[2 * i], y = pts[2 * i + 1]; pts[2 * i] = pts[2 * j]; pts[2 * i + 1] = pts[2 * j + 1]; pts[2 * j] = x; pts[2 * j + 1] = y; } }
      let best = 0, bestA = Infinity;
      for (let i = 0; i < count; i++) { const a = pts[2 * i] + 1.3 * pts[2 * i + 1]; if (a < bestA) { bestA = a; best = i; } }
      if (best) chain.points = pts.slice(2 * best).concat(pts.slice(0, 2 * best));
    } else if (pts[0] + 0.001 * pts[1] > pts[pts.length - 2] + 0.001 * pts[pts.length - 1]) {
      // Una cadena abierta va siempre de izquierda a derecha: su sentido no depende de dónde terminó la anterior.
      for (let i = 0, j = count - 1; i < j; i++, j--) { const x = pts[2 * i], y = pts[2 * i + 1]; pts[2 * i] = pts[2 * j]; pts[2 * i + 1] = pts[2 * j + 1]; pts[2 * j] = x; pts[2 * j + 1] = y; }
    }
  }
  // Un trazo que estaba y este cuadro no salió, en una zona donde nada se mueve, se sostiene unos
  // cuadros (más cuanta más estabilidad): parpadear es peor que tardar un instante en irse.
  const grace = Math.round(4 * stab);
  if (grace > 0 && !firstFrame) {
    const keepers = [];
    for (const old of V.held) {
      const pts = old.points, count = pts.length / 2;
      let covered = 0, moving = 0;
      for (let i = 0; i < count; i += 2) { const p = (pts[2 * i + 1] | 0) * cols + (pts[2 * i] | 0); if (seen[p]) covered++; if (Math.abs(luma[p] - smooth[p]) > 0.04) moving++; }
      const tested = Math.ceil(count / 2);
      if (covered > tested * 0.35) continue;                              // sigue ahí (con otro nombre): no hace falta sostenerlo
      if (moving > tested * 0.12 || old.missed >= grace) continue;        // la zona se mueve, o ya se le dio su tiempo
      old.missed++; keepers.push(old);
    }
    for (const old of keepers) { chains.push(old); total += old.length; }
  }
  V.held = chains.map(c => (c.missed ? c : { points: c.points, closed: c.closed, length: c.length, level: c.level, peak: c.peak, mean: c.mean, box: c.box, missed: 0, score: c.score }));
  for (const c of chains) if (c.missed) { const pts = c.points; for (let i = 0; i < pts.length; i += 2) { const x = pts[i] | 0, y = pts[i + 1] | 0; if (x >= 0 && y >= 0 && x < cols && y < rows) seen[y * cols + x] = 1; } }
  V.drawn.set(seen);
  // Orden del haz: desde donde quedó, al arranque más cercano del siguiente trazo (sin invertirlos).
  const ordered = [];
  let beamX = cols / 2, beamY = rows / 2;
  const many = chains.length;
  if (!V.orderX || V.orderX.length < many) { V.orderX = new Float64Array(many + 256); V.orderY = new Float64Array(many + 256); V.orderNext = new Int32Array(many + 256); }
  const ox = V.orderX, oy = V.orderY, next = V.orderNext;            // (el arranque de cada trazo y el siguiente que falta por trazar)
  for (let i = 0; i < many; i++) { ox[i] = chains[i].points[0]; oy[i] = chains[i].points[1]; next[i] = i + 1; }
  let head = 0;
  while (head < many) {
    let best = head, before = -1, bestD = Infinity;
    for (let i = head, prev = -1; i < many; prev = i, i = next[i]) {
      const dx = ox[i] - beamX, dy = oy[i] - beamY, d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = i; before = prev; }
    }
    if (before < 0) head = next[best]; else next[before] = next[best];
    const chain = chains[best], end = chain.closed ? 0 : chain.points.length - 2;
    beamX = chain.points[end]; beamY = chain.points[end + 1];
    ordered.push(chain);
  }
  V.high = high; V.total = total; V.structure = structureLength; V.crossings = active.length;
  return ordered;
}

// Quita los puntos que no cambian la forma (Douglas-Peucker): una recta queda en dos puntos
// y el haz la traza limpia; una curva conserva los que necesita.
function vectorPixels(V, pts, sx, sy) {
  const count = pts.length / 2;
  let keep = null, points = count;
  if (count >= 4) {
    keep = V.simplifyKeep;
    if (!keep || keep.length < count) keep = V.simplifyKeep = new Uint8Array(count * 2);
    keep.fill(0, 0, count);
    keep[0] = keep[count - 1] = 1;
    points = 2;
    const stack = V.simplifyStack || (V.simplifyStack = []);
    stack.push(0, count - 1);
    const limit = 0.16 * 0.16;
    while (stack.length) {
      const b = stack.pop(), a = stack.pop();
      if (b - a < 2) continue;
      const ax = pts[2 * a], ay = pts[2 * a + 1], dx = pts[2 * b] - ax, dy = pts[2 * b + 1] - ay, len2 = dx * dx + dy * dy;
      let worst = 0, at = -1;
      for (let i = a + 1; i < b; i++) {
        const qx = pts[2 * i] - ax, qy = pts[2 * i + 1] - ay;
        const cross = qx * dy - qy * dx;
        const d = len2 < 1e-6 ? qx * qx + qy * qy : (cross * cross) / len2;
        if (d > worst) { worst = d; at = i; }
      }
      if (at > 0 && worst > limit) { keep[at] = 1; points++; stack.push(a, at, at, b); }
    }
  }
  const out = new Float32Array(points * 2);
  for (let i = 0, j = 0; i < count; i++) {
    if (keep && !keep[i]) continue;
    out[j++] = pts[2 * i] * sx;
    out[j++] = pts[2 * i + 1] * sy;
  }
  return out;
}

// ── El haz ────────────────────────────────────────────────────────────
// El trazo no se pinta: lo deposita un haz que recorre la lista de tramos como lo haría un
// generador de vectores conectado a las placas de un osciloscopio.
//   · Cada tramo dura un tiempo fijo, salvo que sea tan largo que el amplificador no llegue: ahí lo
//     limita su velocidad máxima (BEAM.knee, en celdas de una rejilla de 192). La luz que deja cada
//     tramo por unidad de largo es la corriente por el tiempo entre el largo: un tramo corto (una
//     curva cerrada, el giro de una esquina) va despacio y brilla; uno del doble de largo, por debajo
//     del codo, deja la mitad por unidad de largo. Nada de puntos pegados en los vértices.
//   · El amplificador de deflexión es de segundo orden (ζ = 0,62): sigue al generador con un retraso
//     proporcional a la velocidad, redondea apenas los quiebres rápidos y se pasa un poco de largo.
//     Al arrancar y al terminar un trazo el haz parte del reposo y frena: ahí se demora y brilla.
//   · Entre trazo y trazo el haz se apaga (eje Z), pero no del todo: el salto deja un retorno tenue.
//   · El fósforo guarda la luz en coma flotante y en luz lineal, con dos colas (una rápida y una
//     larga): lo que se va se desvanece despacio, sin escalones de 8 bits. Su emisión se satura por
//     canal: donde se acumula luz (cruces, esquinas, trazos quietos) el color vira solo hacia blanco.
//   · El halo del vidrio sale de esa misma luz, en lineal: donde no hay trazo cerca el negro sigue negro.
const BEAM = {
  knee: 6,        // codo: por debajo, tiempo fijo por tramo (celdas de 192); por encima, velocidad máxima
  lag: 0.9,       // retraso del amplificador a velocidad máxima (celdas de 192)
  zeta: 0.62,     // amortiguamiento: sobreimpulso suave en los quiebres
  jump: 2.5,      // el salto apagado va a 2,5 veces la velocidad máxima
  blank: 0.012,   // lo que deja pasar el apagado: el retorno tenue entre trazos
  settle: 2.2,    // espera apagada en el arranque de cada trazo (en 1/ωn)
  hold: 1.4,      // demora encendida al final de cada trazo, mientras el haz se asienta (en 1/ωn)
  step: 1.6,      // largo máximo de un paso del haz mientras el amplificador no se ha asentado (px)
  fast: 0.9,      // parte de la luz de un trazo quieto que vive en la cola rápida (el resto, en la larga)
};

// Recorre los trazos con el haz y devuelve los pasos que deposita: x0, y0, x1, y1, energía, σ (px).
// lines: [{ line (px, simplificada), closed, current, sigma }] en el orden del haz. unit: px de una celda de 192.
function vectorBeamDrive(V, lines, unit, sigmaRef) {
  const zeta = BEAM.zeta, vmax = BEAM.knee * unit;
  const wn = 2 * zeta * BEAM.knee / BEAM.lag, sd = zeta * wn, wd = wn * Math.sqrt(1 - zeta * zeta), lagK = 2 * zeta / wn;
  // Energía de un paso: corriente × tiempo × K. Con K así, un trazo largo y quieto a corriente 1 deja
  // en su centro una luz de 1 (antes de las colas del fósforo).
  const K = vmax * 2.5066283 * sigmaRef;
  // El paso libre del amplificador (q, q') → (q, q') para un tiempo h, exacto.
  const freeMap = (h, m) => {
    const e = Math.exp(-sd * h), c = Math.cos(wd * h), s = Math.sin(wd * h);
    m[0] = e * (c + sd / wd * s); m[1] = e * s / wd; m[2] = -e * wn * wn / wd * s; m[3] = e * (c - sd / wd * s);
    return m;
  };
  const table = V.beamTable && V.beamTable.wn === wn ? V.beamTable : (V.beamTable = { wn, h: [0.25, 0.4, 0.63, 1].map(k => k / wn), m: [0.25, 0.4, 0.63, 1].map(k => freeMap(k / wn, new Float64Array(4))) });
  const tmp = new Float64Array(4);
  let buf = V.beamBuf || (V.beamBuf = new Float32Array(6 * 4096)), n = 0;
  // estado: posición y velocidad del haz (px, px por unidad de tiempo) y lo que manda el generador
  // (en un arreglo de números y no en variables compartidas con «ramp»: el motor del navegador guarda cada escritura
  //  de una variable compartida como un objeto nuevo, y a miles de pasos por cuadro el recolector se lo cobraba)
  const st = V.beamState || (V.beamState = new Float64Array(7));     // px, py, vx, vy, ux, uy, tiempo
  st.fill(0);
  let steps = 0;
  const hs = table.h, h0 = hs[0], h1 = hs[1], h2 = hs[2], h3 = hs[3];
  // El generador va de (ux, uy) a (bx, by) en un tiempo T, con la corriente I; el haz lo sigue.
  const ramp = (bx, by, T, I, sg) => {
    const ux = st[4], uy = st[5];
    let px = st[0], py = st[1], out = buf, o = 6 * n, done = 0;
    const rx = (bx - ux) / T, ry = (by - uy) / T, lx = lagK * rx, ly = lagK * ry;
    // coordenadas propias: el haz menos su respuesta forzada (la rampa con su retraso)
    let qx = px - (ux - lx), qy = py - (uy - ly), qvx = st[2] - rx, qvy = st[3] - ry, t = 0;
    const e0 = I * K;
    while (t < T - 1e-9) {
      const left = T - t;
      const settled = Math.abs(qx) + Math.abs(qy) + (Math.abs(qvx) + Math.abs(qvy)) / wn < 0.12;   // (px: muy por debajo del ancho del haz)
      let m, h;
      if (settled) { h = left; m = freeMap(h, tmp); }
      else {
        const speed = Math.abs(rx + qvx) + Math.abs(ry + qvy) + 1e-6, want = BEAM.step / speed;
        const k = h3 <= want ? 3 : h2 <= want ? 2 : h1 <= want ? 1 : 0, hk = k === 3 ? h3 : k === 2 ? h2 : k === 1 ? h1 : h0;
        if (hk >= left) { h = left; m = freeMap(h, tmp); } else { h = hk; m = table.m[k]; }
      }
      const m0 = m[0], m1 = m[1], m2 = m[2], m3 = m[3];
      const nqx = m0 * qx + m1 * qvx, nqvx = m2 * qx + m3 * qvx;
      const nqy = m0 * qy + m1 * qvy, nqvy = m2 * qy + m3 * qvy;
      qx = nqx; qvx = nqvx; qy = nqy; qvy = nqvy; t += h;
      const nx = ux + rx * t - lx + qx, ny = uy + ry * t - ly + qy;
      if (I > 0) {
        if (o + 6 > out.length) { const grown = new Float32Array(out.length * 2); grown.set(out); out = buf = V.beamBuf = grown; }
        out[o] = px; out[o + 1] = py; out[o + 2] = nx; out[o + 3] = ny; out[o + 4] = e0 * h; out[o + 5] = sg;
        o += 6;
      }
      px = nx; py = ny; done++;
    }
    n = o / 6; steps += done;
    st[0] = px; st[1] = py; st[2] = rx + qvx; st[3] = ry + qvy; st[4] = bx; st[5] = by; st[6] += T;
  };
  const tramo = L => Math.sqrt(1 + (L / vmax) * (L / vmax));   // tiempo fijo, o el que pide la velocidad máxima
  let first = true;
  for (const item of lines) {
    const pts = item.line, count = pts.length / 2;
    if (count < 2) continue;
    if (first) { st[0] = st[4] = pts[0]; st[1] = st[5] = pts[1]; st[2] = st[3] = 0; first = false; }
    else {
      const L = Math.hypot(pts[0] - st[4], pts[1] - st[5]);
      ramp(pts[0], pts[1], Math.max(0.25, L / (BEAM.jump * vmax)), BEAM.blank * item.current, sigmaRef);
      ramp(pts[0], pts[1], BEAM.settle / wn, BEAM.blank * item.current, sigmaRef);
    }
    for (let i = 1; i <= (item.closed ? count : count - 1); i++) {
      const j = i % count, bx = pts[2 * j], by = pts[2 * j + 1];
      ramp(bx, by, tramo(Math.hypot(bx - st[4], by - st[5])), item.current, item.sigma);
    }
    ramp(st[4], st[5], BEAM.hold / wn, item.current, item.sigma);
  }
  V.beamSteps = steps; V.beamTime = st[6];
  return { data: buf, count: n };
}

// La gráfica del haz: un lienzo WebGL 2 compartido. Cada visor (el de la pantalla, el de la foto,
// el del video) tiene su fósforo propio: R la cola rápida, G la larga, en coma flotante de 16 bits
// (RG16F; RGBA16F donde no se pueda pintar en dos canales).
const beamGL = { gl: null, canvas: null, failed: false, lost: 0, prog: null, targets: new Map(), bigAt: 0 };
const BEAM_QUAD = `#version 300 es
layout(location = 0) in vec2 aCorner;
out vec2 vUv;
void main() { vUv = aCorner * 0.5 + 0.5; gl_Position = vec4(aCorner, 0.0, 1.0); }`;
// Cada paso es un rectángulo alrededor del tramo; dentro, la integral exacta de un haz gaussiano a lo
// largo del tramo: los pasos consecutivos se suman en una línea continua, sin juntas ni bolitas.
const BEAM_SEG_VS = `#version 300 es
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aSeg;
layout(location = 2) in vec2 aES;
uniform vec2 uSize;
out vec2 vLocal;
flat out vec3 vLES;
void main() {
  vec2 a = aSeg.xy, d = aSeg.zw - aSeg.xy;
  float len = length(d);
  vec2 dir = len > 1e-4 ? d / len : vec2(1.0, 0.0), nrm = vec2(-dir.y, dir.x);
  float R = 3.3 * aES.y;
  float s = mix(-R, len + R, aCorner.x * 0.5 + 0.5), t = aCorner.y * R;
  vec2 p = a + dir * s + nrm * t;
  vLocal = vec2(s, t); vLES = vec3(len, aES);
  gl_Position = vec4(p.x / uSize.x * 2.0 - 1.0, 1.0 - p.y / uSize.y * 2.0, 0.0, 1.0);
}`;
const BEAM_SEG_FS = `#version 300 es
precision highp float;
in vec2 vLocal;
flat in vec3 vLES;
uniform vec2 uDep;
out vec4 o;
float erfA(float x) { float x2 = x * x; return sign(x) * sqrt(max(0.0, 1.0 - exp(-x2 * (1.2732395 + 0.147 * x2) / (1.0 + 0.147 * x2)))); }
void main() {
  float len = vLES.x, e = vLES.y, sg = vLES.z, s = vLocal.x, t = vLocal.y, k = 0.70710678 / sg;
  float across = exp(-0.5 * t * t / (sg * sg)) * 0.39894228 / sg;
  float along = len > 0.02 * sg ? 0.5 * (erfA(s * k) - erfA((s - len) * k)) / len : exp(-0.5 * s * s / (sg * sg)) * 0.39894228 / sg;
  o = vec4(e * across * along * uDep, 0.0, 0.0);
}`;
const BEAM_DECAY_FS = `#version 300 es
precision highp float;
uniform vec2 uDecay;
out vec4 o;
void main() { o = vec4(uDecay, 1.0, 1.0); }`;
// La emisión del fósforo: luz lineal que se satura por canal hacia el color caliente (casi blanco).
const BEAM_EMIT = `
uniform vec2 uMix; uniform float uGain; uniform vec3 uHot; uniform vec3 uRatio;
vec3 emit(vec2 P) { return uHot * (1.0 - exp(-uGain * max(0.0, dot(P, uMix)) * uRatio)); }`;
const BEAM_DOWN_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uP; uniform vec2 uTexel;
${BEAM_EMIT}
out vec4 o;
void main() {
  vec2 d = uTexel;
  vec3 c = emit(texture(uP, vUv + vec2(-d.x, -d.y)).rg) + emit(texture(uP, vUv + vec2(d.x, -d.y)).rg)
         + emit(texture(uP, vUv + vec2(-d.x, d.y)).rg) + emit(texture(uP, vUv + vec2(d.x, d.y)).rg);
  o = vec4(c * 0.25, 1.0);
}`;
const BEAM_BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uT; uniform vec2 uStep;
out vec4 o;
void main() {
  vec3 c = texture(uT, vUv).rgb * 0.227027;
  c += (texture(uT, vUv + uStep * 1.384615).rgb + texture(uT, vUv - uStep * 1.384615).rgb) * 0.316216;
  c += (texture(uT, vUv + uStep * 3.230769).rgb + texture(uT, vUv - uStep * 3.230769).rgb) * 0.070270;
  o = vec4(c, 1.0);
}`;
// La composición, toda en lineal: fondo + retícula + fósforo + halo, y al final la codificación de
// pantalla con un tramado de ±1 nivel solo donde hay luz (la cola larga no se escalona).
const BEAM_FINAL_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uP; uniform sampler2D uB; uniform vec2 uSize; uniform float uHalo; uniform vec3 uBg; uniform vec3 uGridC;
${BEAM_EMIT}
out vec4 o;
float grid() {
  vec2 c = floor(vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y));
  float kx = floor(c.x * 10.0 / uSize.x + 0.5), ky = floor(c.y * 8.0 / uSize.y + 0.5), g = 0.0;
  if (kx >= 1.0 && kx <= 9.0 && c.x == floor(uSize.x * kx / 10.0 + 0.5)) g = 1.0;
  if (ky >= 1.0 && ky <= 7.0 && c.y == floor(uSize.y * ky / 8.0 + 0.5)) g = 1.0;
  vec2 m = c + 0.5, mid = uSize * 0.5;
  float tick = uSize.y * 0.006;
  if (abs(m.y - mid.y) <= tick) { float x = uSize.x / 50.0, k = floor(m.x / x + 0.5); if (k >= 1.0 && k <= 49.0) g = max(g, clamp(1.0 - abs(m.x - k * x), 0.0, 1.0)); }
  if (abs(m.x - mid.x) <= tick) { float y = uSize.y / 40.0, k = floor(m.y / y + 0.5); if (k >= 1.0 && k <= 39.0) g = max(g, clamp(1.0 - abs(m.y - k * y), 0.0, 1.0)); }
  return g;
}
float hash(uvec2 p) { p = p * uvec2(1597334673u, 3812015801u); uint n = (p.x ^ p.y) * 1597334673u; return float(n) * 2.3283064e-10; }
void main() {
  vec3 em = emit(texture(uP, vUv).rg);
  vec3 light = em + texture(uB, vUv).rgb * uHalo;
  vec3 lin = clamp(uBg + uGridC * grid() + light, 0.0, 1.0);
  vec3 enc = mix(lin * 12.92, 1.055 * pow(max(lin, vec3(1e-6)), vec3(0.41666667)) - 0.055, step(0.0031308, lin));
  uvec2 q = uvec2(gl_FragCoord.xy);
  enc += (hash(q) + hash(q + uvec2(7u, 131u)) - 1.0) / 255.0 * smoothstep(0.0, 0.003, dot(light, vec3(0.3333)));
  o = vec4(enc, 1.0);
}`;

function beamInit() {
  if (beamGL.gl) return !beamGL.gl.isContextLost();
  if (beamGL.failed || typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 16;
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('OSCAM: sin WebGL 2');
    if (!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) throw new Error('OSCAM: sin destinos de coma flotante');
    const compile = (vs, fs) => {
      const p = gl.createProgram();
      for (const [type, text] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('OSCAM: ' + gl.getShaderInfoLog(s));
        gl.attachShader(p, s);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('OSCAM: ' + gl.getProgramInfoLog(p));
      const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(p, i).name; u[name] = gl.getUniformLocation(p, name); }
      return { p, u };
    };
    const prog = { seg: compile(BEAM_SEG_VS, BEAM_SEG_FS), decay: compile(BEAM_QUAD, BEAM_DECAY_FS), down: compile(BEAM_QUAD, BEAM_DOWN_FS), blur: compile(BEAM_QUAD, BEAM_BLUR_FS), final: compile(BEAM_QUAD, BEAM_FINAL_FS) };
    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const full = gl.createVertexArray();
    gl.bindVertexArray(full);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const inst = gl.createBuffer(), segs = gl.createVertexArray();
    gl.bindVertexArray(segs);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, inst);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 24, 0); gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 24, 16); gl.vertexAttribDivisor(2, 1);
    gl.bindVertexArray(null);
    // ¿Se puede pintar y sumar en coma flotante de 16 bits? El fósforo solo necesita dos canales (las
    // dos colas): RG16F gasta la mitad que RGBA16F. Si ninguno se puede, queda el trazo de lienzo 2D.
    const renders = (internal, format) => {
      const probe = gl.createTexture(), fb = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, probe);
      gl.texImage2D(gl.TEXTURE_2D, 0, internal, 4, 4, 0, format, gl.HALF_FLOAT, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, probe, 0);
      const ok = gl.getError() === gl.NO_ERROR && gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.deleteTexture(probe);
      return ok;
    };
    if (!renders(gl.RGBA16F, gl.RGBA)) throw new Error('OSCAM: sin destinos de coma flotante');
    const two = renders(gl.RG16F, gl.RG) ? [gl.RG16F, gl.RG] : [gl.RGBA16F, gl.RGBA];
    canvas.addEventListener('webglcontextlost', event => {
      event.preventDefault();
      if (beamGL.canvas !== canvas) return;                                       // (un contexto ya soltado avisa tarde: no toca al nuevo)
      beamGL.lost++; beamGL.gl = null; beamGL.canvas = null; beamGL.targets.clear();
    });
    const dims = gl.getParameter(gl.MAX_VIEWPORT_DIMS), tmax = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    const maxSide = Math.min(tmax || 4096, dims ? Math.min(dims[0], dims[1]) : 4096);
    Object.assign(beamGL, { gl, canvas, prog, quad, full, inst, segs, instCap: 0, two, maxSide });
    return true;
  } catch (error) {
    console.warn(String(error && error.message || error));
    beamGL.failed = true; beamGL.gl = null; beamGL.canvas = null;
    return false;
  }
}
function beamRelease() {
  const gl = beamGL.gl;
  beamGL.targets.clear();
  if (!gl) return;
  const lose = gl.getExtension('WEBGL_lose_context');
  const canvas = beamGL.canvas;
  beamGL.gl = null; beamGL.canvas = null;
  try { if (lose) lose.loseContext(); } catch (_) {}
  if (canvas) { canvas.width = 1; canvas.height = 1; }
}
// El fósforo de un visor (y su halo a un cuarto). Tres a la vez como mucho: se va el que lleva más sin usarse.
function beamTarget(state, w, h, now) {
  const gl = beamGL.gl;
  let T = beamGL.targets.get(state);
  if (T && (T.w !== w || T.h !== h)) { beamDropTarget(T); beamGL.targets.delete(state); T = null; }
  if (!T) {
    if (beamGL.targets.size >= 3) {
      let old = null;
      for (const [key, t] of beamGL.targets) if (!old || t.at < old[1].at) old = [key, t];
      beamDropTarget(old[1]); beamGL.targets.delete(old[0]);
    }
    const make = (tw, th, fmt) => {
      const tex = gl.createTexture(), fbo = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, fmt[0], tw, th, 0, fmt[1], gl.HALF_FLOAT, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      return { tex, fbo, w: tw, h: th };
    };
    const bw = Math.max(4, Math.ceil(w / 4)), bh = Math.max(4, Math.ceil(h / 4));
    const rgba = [gl.RGBA16F, gl.RGBA];
    T = { w, h, P: make(w, h, beamGL.two), B: [make(bw, bh, rgba), make(bw, bh, rgba)], fresh: true, at: now };
    beamGL.targets.set(state, T);
  }
  T.at = now;
  // el de una foto o un video que ya terminó no se queda ocupando memoria de la gráfica
  for (const [key, t] of beamGL.targets) if (t !== T && now - t.at > 3000) { beamDropTarget(t); beamGL.targets.delete(key); }
  return T;
}
function beamDropTarget(T) {
  const gl = beamGL.gl;
  if (!gl || !T) return;
  for (const t of [T.P, ...T.B]) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); }
}
const srgbToLinear = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };

// Pinta el cuadro con el haz en la gráfica. Devuelve false si no hay gráfica (queda el lienzo 2D).
function drawBeamGL(state, V, lines, ctx, w, h, now, dt, reset, energy, palette, core) {
  if (!beamInit() || w > beamGL.maxSide || h > beamGL.maxSide) return false;     // (más grande que lo que admite la gráfica: lienzo 2D)
  const gl = beamGL.gl, canvas = beamGL.canvas, P = beamGL.prog;
  const t0 = performance.now();
  const unit = w / 192, sigma = core * 0.38;
  const items = [];
  for (const l of lines) items.push({ line: l.line, closed: l.closed, current: energy * (l.echo ? 0.22 * l.echo : l.level ? 0.55 : 1), sigma: l.level ? sigma * 0.7 : sigma });
  const beam = vectorBeamDrive(V, items, unit, sigma);
  // La luz por cuadro no depende de la cadencia de la cámara: a más cuadros por segundo, menos por cuadro.
  const pace = Math.max(0.5, Math.min(2, dt * 30));
  V.pace = reset || !V.pace ? pace : V.pace + (pace - V.pace) * 0.2;
  const presence = typeof oscamPresenceVal === 'number' ? oscamPresenceVal : 62;
  const tau1 = 15 + presence * 0.4, tau2 = 40 + presence * 1.2;                  // ms: cola rápida y cola larga
  const S1 = 1 / (1 - Math.exp(-33.33 / tau1)), S2 = 1 / (1 - Math.exp(-33.33 / tau2));
  const clock = performance.now();
  const T = beamTarget(state, w, h, clock);
  const fresh = reset || T.fresh;
  T.fresh = false;
  if (canvas.width < w || canvas.height < h) { canvas.width = Math.max(canvas.width, w); canvas.height = Math.max(canvas.height, h); }
  if (w * h >= 0.6 * canvas.width * canvas.height) beamGL.bigAt = clock;
  gl.disable(gl.DEPTH_TEST);
  // 1 · el fósforo se apaga (o, en un cuadro sin historia, se borra)
  gl.bindFramebuffer(gl.FRAMEBUFFER, T.P.fbo);
  gl.viewport(0, 0, w, h);
  if (fresh) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
  else {
    const ms = dt * 1000;
    gl.enable(gl.BLEND); gl.blendFunc(gl.ZERO, gl.SRC_COLOR);
    gl.useProgram(P.decay.p); gl.uniform2f(P.decay.u.uDecay, Math.exp(-ms / tau1), Math.exp(-ms / tau2));
    gl.bindVertexArray(beamGL.full); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  // 2 · el haz deposita su luz (un cuadro sin historia recibe la de un trazo quieto ya asentado)
  if (beam.count) {
    gl.bindBuffer(gl.ARRAY_BUFFER, beamGL.inst);
    const bytes = beam.count * 24;
    if (bytes > beamGL.instCap) { beamGL.instCap = Math.max(bytes, beamGL.instCap * 2, 65536); gl.bufferData(gl.ARRAY_BUFFER, beamGL.instCap, gl.DYNAMIC_DRAW); }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, beam.data, 0, beam.count * 6);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(P.seg.p);
    gl.uniform2f(P.seg.u.uSize, w, h);
    gl.uniform2f(P.seg.u.uDep, (fresh ? S1 : 1) * V.pace, (fresh ? S2 : 1) * V.pace);
    gl.bindVertexArray(beamGL.segs);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, beam.count);
  }
  gl.disable(gl.BLEND);
  // 3 · el halo: la emisión a un cuarto, emborronada (σ ≈ 6 px de salida: ceñido al trazo)
  const lin = c => c.map(srgbToLinear);
  const hot = lin(palette.hot), base = lin(palette.base), bg = lin(palette.bg);
  const ratio = base.map((v, k) => v / Math.max(1e-4, hot[k]));
  const mix = [BEAM.fast / S1, (1 - BEAM.fast) / S2];
  const gain = 1.8;
  const emitUniforms = p => { gl.uniform2f(p.u.uMix, mix[0], mix[1]); gl.uniform1f(p.u.uGain, gain); gl.uniform3fv(p.u.uHot, hot); gl.uniform3fv(p.u.uRatio, ratio); };
  const [B0, B1] = T.B;
  gl.bindVertexArray(beamGL.full);
  gl.bindFramebuffer(gl.FRAMEBUFFER, B0.fbo); gl.viewport(0, 0, B0.w, B0.h);
  gl.useProgram(P.down.p); emitUniforms(P.down);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, T.P.tex); gl.uniform1i(P.down.u.uP, 0);
  gl.uniform2f(P.down.u.uTexel, 1 / w, 1 / h);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  gl.useProgram(P.blur.p); gl.uniform1i(P.blur.u.uT, 0);
  for (const [from, to, ax, ay] of [[B0, B1, 1, 0], [B1, B0, 0, 1]]) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.fbo);
    gl.bindTexture(gl.TEXTURE_2D, from.tex);
    gl.uniform2f(P.blur.u.uStep, ax / B0.w, ay / B0.h);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  // 4 · composición en lineal, a la esquina inferior izquierda del lienzo de la gráfica
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, w, h);
  gl.useProgram(P.final.p); emitUniforms(P.final);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, T.P.tex); gl.uniform1i(P.final.u.uP, 0);
  gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, B0.tex); gl.uniform1i(P.final.u.uB, 1);
  gl.activeTexture(gl.TEXTURE0);
  const glow = (typeof oscamTraceVal === 'number' ? oscamTraceVal : 48) / 100;
  gl.uniform2f(P.final.u.uSize, w, h);
  gl.uniform1f(P.final.u.uHalo, 0.08 * glow);
  gl.uniform3fv(P.final.u.uBg, bg);
  // la retícula: el mismo verde al 16 % sobre el fondo que antes, ahora sumado en lineal
  gl.uniform3fv(P.final.u.uGridC, palette.bg.map((v, k) => srgbToLinear(v + (palette.base[k] - v) * 0.16) - bg[k]));
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  gl.bindVertexArray(null);
  ctx.save();
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  if (ctx.filter !== 'none') ctx.filter = 'none';
  ctx.drawImage(canvas, 0, canvas.height - h, w, h, 0, 0, w, h);
  ctx.restore();
  // un lienzo que creció para una foto vuelve a su tamaño cuando ya nadie lo usa tan grande
  if (w * h < 0.6 * canvas.width * canvas.height && clock - beamGL.bigAt > 1500) { canvas.width = w; canvas.height = h; }
  V.beam = { mode: 'gl', segments: beam.count, steps: V.beamSteps, time: +V.beamTime.toFixed(1), ms: performance.now() - t0, tau: [tau1, tau2] };
  return true;
}

// Solo pruebas: la luz lineal del fósforo de un visor (E = mezcla de las dos colas), leída de la gráfica.
function opticalScopeEnergy(ctx) {
  const state = opticalScopes.get(ctx), T = state && beamGL.targets.get(state), gl = beamGL.gl;
  if (!T || !gl) return null;
  const raw = new Float32Array(T.w * T.h * 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, T.P.fbo);
  gl.readPixels(0, 0, T.w, T.h, gl.RGBA, gl.FLOAT, raw);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const presence = typeof oscamPresenceVal === 'number' ? oscamPresenceVal : 62;
  const S1 = 1 / (1 - Math.exp(-33.33 / (15 + presence * 0.4))), S2 = 1 / (1 - Math.exp(-33.33 / (40 + presence * 1.2)));
  const a = BEAM.fast / S1, b = (1 - BEAM.fast) / S2, out = new Float32Array(T.w * T.h);
  // (fila 0 de la gráfica = abajo de la imagen: se voltea para que la fila 0 sea la de arriba)
  for (let y = 0; y < T.h; y++) for (let x = 0; x < T.w; x++) { const i = 4 * ((T.h - 1 - y) * T.w + x); out[y * T.w + x] = a * raw[i] + b * raw[i + 1]; }
  return { w: T.w, h: T.h, e: out };
}

function plotVectorBeam(state, luma, cols, rows, ctx, w, h, now, reset) {
  let V = state.vector;
  if (!V || V.cols !== cols || V.rows !== rows) V = state.vector = createVectorState(cols, rows);
  if (!V.pool) V.pool = [];
  if (reset) { for (const old of V.frames) V.pool.push(old.layer); V.frames.length = 0; V.drawn.fill(0); V.primed = false; }
  const palette = _oscamColorBasis();
  const stab = Math.max(0, Math.min(1, (typeof oscamStabilityVal === 'number' ? oscamStabilityVal : 100) / 100));
  const dt = V.primed && now > V.lastNow ? Math.max(1 / 60, Math.min(0.1, (now - V.lastNow) / 1000)) : 1 / 30;
  V.lastNow = now;
  const t0 = performance.now();
  const chains = vectorContours(V, luma, oscamIntensityVal / 100, oscamDefinitionVal / 100, !V.primed, stab, dt);
  V.msTrace = (V.msTrace || 0) * 0.9 + (performance.now() - t0) * 0.1;         // cuánto cuesta trazar (media móvil), para las pruebas
  V.primed = true;
  V.chains = chains;
  const sx = w / (cols - 1), sy = h / (rows - 1);
  const core = Math.max(1.1, w / 850) * (0.55 + oscamDetailVal / 65);
  // ESTABILIDAD por debajo de 100: el trazo, ya anclado, «se suelta» como el de un osciloscopio que
  // pierde el enganche. Se suma al dibujar, nunca al estado del filtro: al volver a 100 se queda
  // quieto al instante. En celdas de la rejilla.
  //   100 → 75  zumbido de la fuente (un vaivén lento) y el imán de inclinar el teléfono;
  //    75 → 40  cada trazo deriva entero y una onda lo recorre;
  //    40 → 0   el barrido se desliza y aparece un segundo trazo tenue. Con tope: la figura se reconoce.
  const u = 1 - stab, loose = u > 0.004;
  const w1 = Math.min(1, u / 0.25), w2 = Math.max(0, Math.min(1, (u - 0.25) / 0.35)), w3 = Math.max(0, Math.min(1, (u - 0.6) / 0.4));
  const tilt = loose && window.flipLight && typeof flipLight.tilt === 'function' ? (+flipLight.tilt() || 0) : 0;
  const PI2 = 6.2832;
  const wobble = (x, y, arc, nx, ny, phase, t, out) => {
    let dx = 0.55 * w1 * Math.sin(PI2 * 1.15 * t + 2.4 * y / rows), dy = 0.35 * w1 * Math.cos(PI2 * 0.73 * t + 1.8 * x / cols);
    if (tilt) { const rx = (x / cols - 0.5) * 2, ry = (y / rows - 0.5) * 2; dx += 14 * Math.pow(u, 1.4) * (0.3 + 0.7 * (rx * rx + ry * ry) * 0.5) * tilt; }
    if (w2) {
      dx += 2.8 * w2 * (0.65 * Math.sin(PI2 * 2.1 * t + phase) + 0.35 * Math.sin(PI2 * 5.3 * t + 1.7 * phase));
      dy += 2.2 * w2 * (0.65 * Math.cos(PI2 * 1.7 * t + 1.3 * phase) + 0.35 * Math.sin(PI2 * 4.6 * t + phase));
      const wave = 2.4 * w2 * Math.sin(0.13 * arc - PI2 * 3.8 * t + phase);
      dx += nx * wave; dy += ny * wave;
    }
    if (w3) dx += 6.5 * w3 * Math.sin(PI2 * 0.85 * t) * (1 + 0.45 * Math.sin(PI2 * 3.7 * t));
    const m = Math.hypot(dx, dy);
    if (m > 1e-6) { const k = 12 * Math.tanh(m / 12) / m; dx *= k; dy *= k; }
    out[0] = x + dx; out[1] = y + dy;
  };
  // Los trazos del cuadro, en píxeles y ya sin los puntos que no cambian la forma (en el orden del haz).
  // El segundo barrido tenue (ESTABILIDAD muy baja) va al final, como una pasada aparte.
  const lines = [], echoes = [], moved = [0, 0], time = now / 1000;
  for (const chain of chains) {
    const count = chain.points.length / 2;
    let pts = chain.points;
    if (loose) {
      // (la fase de cada trazo sale de dónde está, a saltos de 12 celdas: es suya mientras no se mude)
      const box = chain.box || [pts[0], pts[1], pts[0], pts[1]];
      const phase = ((Math.round((box[0] + box[2]) / 24) * 0.618 + Math.round((box[1] + box[3]) / 24) * 0.414) % 1) * PI2;
      const live = new Array(pts.length), late = w3 > 0.1 && !chain.level ? new Array(pts.length) : null;
      let arc = 0;
      for (let i = 0; i < count; i++) {
        const a = i > 0 ? i - 1 : (chain.closed ? count - 1 : 0), b = i < count - 1 ? i + 1 : (chain.closed ? 0 : count - 1);
        const tx = pts[2 * b] - pts[2 * a], ty = pts[2 * b + 1] - pts[2 * a + 1], tl = Math.hypot(tx, ty) || 1;
        if (i) arc += Math.hypot(pts[2 * i] - pts[2 * i - 2], pts[2 * i + 1] - pts[2 * i - 1]);
        wobble(pts[2 * i], pts[2 * i + 1], arc, -ty / tl, tx / tl, phase, time, moved);
        live[2 * i] = moved[0]; live[2 * i + 1] = moved[1];
        if (late) { wobble(pts[2 * i], pts[2 * i + 1], arc, -ty / tl, tx / tl, phase, time - 0.045, moved); late[2 * i] = moved[0]; late[2 * i + 1] = moved[1]; }
      }
      pts = live;
      if (late) echoes.push({ line: vectorPixels(V, late, sx, sy), closed: chain.closed, level: 0, echo: w3 });
    }
    lines.push({ line: vectorPixels(V, pts, sx, sy), closed: chain.closed, level: chain.level, pts });
  }
  // Energía por unidad de recorrido: una escena cargada se dibuja más tenue.
  const energyNow = Math.max(0.62, Math.min(1, Math.sqrt((1000 * cols) / 192 / Math.max(1, V.structure || V.total))));
  // (suavizado en el tiempo: cuando entra o sale un trazo largo, el brillo de toda la pantalla no pulsa)
  const energy = V.energy = reset || !V.energy ? energyNow : V.energy + (energyNow - V.energy) * (0.18 + 0.82 * (1 - stab));
  let drawn = false;
  try { drawn = drawBeamGL(state, V, echoes.length ? lines.concat(echoes) : lines, ctx, w, h, now, dt, reset, energy, palette, core); } catch (error) { console.warn(String(error && error.message || error)); beamGL.failed = true; }
  if (!drawn) drawBeam2D(V, lines, echoes, ctx, w, h, now, reset, energy, palette, core, sx, sy);
  ctx.save();
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  if (ctx.filter !== 'none') ctx.filter = 'none';
  ctx.fillStyle = 'rgb(' + palette.hot.join(',') + ')';
  ctx.font = Math.max(11, w / 57) + 'px monospace';
  ctx.fillText('VECTOR  ·  CONTORNO', w * 0.028, h * 0.065);
  ctx.restore();
}

// Sin WebGL 2 de coma flotante: el trazo de siempre en lienzo 2D (capas por cuadro que se apagan con
// el tiempo, puntos de permanencia en extremos y esquinas, halo por reducción).
function drawBeam2D(V, lines, echoes, ctx, w, h, now, reset, energy, palette, core, sx, sy) {
  const path = new Path2D(), detail = new Path2D(), dots = new Path2D(), flare = new Path2D();
  const dot = (x, y, r) => { dots.moveTo(x + r, y); dots.arc(x, y, r, 0, 6.2832); flare.moveTo(x + r * 2.6, y); flare.arc(x, y, r * 2.6, 0, 6.2832); };
  const echo = echoes.length ? new Path2D() : null;
  for (const e of echoes) { const l = e.line; echo.moveTo(l[0], l[1]); for (let i = 2; i < l.length; i += 2) echo.lineTo(l[i], l[i + 1]); if (e.closed) echo.closePath(); }
  const w3 = echoes.length ? echoes[0].echo : 0;
  for (const item of lines) {
    const line = item.line, target = item.level ? detail : path, pts = item.pts, count = pts.length / 2;
    target.moveTo(line[0], line[1]);
    for (let i = 2; i < line.length; i += 2) target.lineTo(line[i], line[i + 1]);
    if (item.closed) target.closePath();
    if (item.level) continue;
    dot(pts[0] * sx, pts[1] * sy, core * 0.85);
    if (!item.closed) dot(pts[pts.length - 2] * sx, pts[pts.length - 1] * sy, core * 0.85);
    for (let i = 3; i < count - 3; i++) {
      const ax = pts[2 * i] - pts[2 * i - 6], ay = pts[2 * i + 1] - pts[2 * i - 5];
      const bx = pts[2 * i + 6] - pts[2 * i], by = pts[2 * i + 7] - pts[2 * i + 1];
      const cos = (ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by) + 1e-6);
      if (cos < 0.42) { dot(pts[2 * i] * sx, pts[2 * i + 1] * sy, core * 0.68); i += 5; }
    }
  }
  const tauFast = 18 + oscamPresenceVal * 0.5, tauSlow = 40 + oscamPresenceVal * 1.2;
  const glow = oscamTraceVal / 100;
  const frames = V.frames;
  // Una toma suelta (foto) no tiene historia: se le da la luz acumulada de un trazo quieto.
  const settled = frames.length ? 1 : 2;
  const base = palette.base.join(','), hot = palette.hot.join(',');
  // Cada cuadro se traza una sola vez en su propia capa; el resplandor de los cuadros anteriores se
  // compone con imágenes (volver a trazar toda la historia en cada cuadro costaba un tercio de los
  // cuadros en un teléfono). Las capas se reducen en lienzos grandes para acotar la memoria.
  const layerScale = Math.min(1, Math.sqrt(520000 / (w * h)));
  const lw = Math.max(1, Math.round(w * layerScale)), lh = Math.max(1, Math.round(h * layerScale));
  const layer = V.pool.pop() || document.createElement('canvas');
  if (layer.width !== lw || layer.height !== lh) { layer.width = lw; layer.height = lh; }
  const pen = layer.getContext('2d');
  pen.setTransform(lw / w, 0, 0, lh / h, 0, 0);
  pen.globalCompositeOperation = 'source-over';
  pen.globalAlpha = 1;
  pen.clearRect(0, 0, w, h);
  pen.globalCompositeOperation = 'lighter';
  pen.lineCap = 'round';
  pen.lineJoin = 'round';
  pen.strokeStyle = 'rgb(' + base + ')';
  pen.lineWidth = Math.max(core * 0.9, 1.05 / layerScale);
  pen.stroke(path);
  if (echo) { pen.globalAlpha = 0.22 * w3; pen.stroke(echo); }        // el segundo barrido, tenue
  pen.globalAlpha = 0.6;
  pen.lineWidth = Math.max(core * 0.56, 0.9 / layerScale);
  pen.stroke(detail);
  pen.globalAlpha = 1;
  pen.fillStyle = 'rgba(' + hot + ',0.893)';
  pen.fill(dots);
  frames.push({ time: now, path, dots, energy, layer });

  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';
  ctx.fillStyle = 'rgb(' + palette.bg.join(',') + ')';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(' + palette.base.join(',') + ',0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let k = 1; k < 10; k++) { const x = Math.round((w * k) / 10) + 0.5; ctx.moveTo(x, 0); ctx.lineTo(x, h); }
  for (let k = 1; k < 8; k++) { const y = Math.round((h * k) / 8) + 0.5; ctx.moveTo(0, y); ctx.lineTo(w, y); }
  // Divisiones menores sobre los ejes centrales, como la retícula interna de un osciloscopio de laboratorio.
  for (let k = 1; k < 50; k++) { const x = (w * k) / 50; ctx.moveTo(x, h / 2 - h * 0.006); ctx.lineTo(x, h / 2 + h * 0.006); }
  for (let k = 1; k < 40; k++) { const y = (h * k) / 40; ctx.moveTo(w / 2 - h * 0.006, y); ctx.lineTo(w / 2 + h * 0.006, y); }
  ctx.stroke();

  ctx.globalCompositeOperation = 'lighter';
  // El trazo nuevo es del color del fósforo; el blanco del núcleo sale de la luz que se acumula.
  const fresh = palette.base.map((v, k) => Math.round(v + (palette.hot[k] - v) * 0.35)).join(',');
  let first = 0;
  const smooth = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = true;
  for (let i = 0; i < frames.length - 1; i++) {
    const frame = frames[i], age = now - frame.time;
    const weight = age <= 0 ? 1 : 0.8 * Math.exp(-age / tauFast) + 0.2 * Math.exp(-age / tauSlow);
    if (weight < 0.02) { first = i + 1; continue; }
    ctx.globalAlpha = Math.min(1, 0.56 * weight * frame.energy);
    ctx.drawImage(frame.layer, 0, 0, w, h);
  }
  ctx.imageSmoothingEnabled = smooth;
  ctx.globalAlpha = 1;
  {
    const level = energy * settled;
    if (glow > 0) {
      // Halo del vidrio y dispersión del fósforo: la capa del cuadro, reducida a la mitad tres
      // veces y devuelta a su tamaño. Dos trazos anchos costaban más que todo lo demás.
      const bloom = V.bloom || (V.bloom = [0, 1, 2].map(() => document.createElement('canvas')));
      let from = layer, bw = lw, bh = lh;
      for (const small of bloom) {
        bw = Math.max(1, bw >> 1); bh = Math.max(1, bh >> 1);
        if (small.width !== bw || small.height !== bh) { small.width = bw; small.height = bh; }
        const g = small.getContext('2d');
        g.globalCompositeOperation = 'copy';
        g.imageSmoothingEnabled = true;
        g.drawImage(from, 0, 0, bw, bh);
        from = small;
      }
      const soft = ctx.imageSmoothingEnabled;
      ctx.imageSmoothingEnabled = true;
      ctx.globalAlpha = Math.min(1, 0.67 * glow * level);
      ctx.drawImage(bloom[2], 0, 0, w, h);
      ctx.drawImage(bloom[0], 0, 0, w, h);
      ctx.globalAlpha = 1;
      ctx.imageSmoothingEnabled = soft;
    }
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(' + fresh + ',' + Math.min(1, 0.56 * level).toFixed(3) + ')';
    ctx.lineWidth = core;
    ctx.stroke(path);
    ctx.strokeStyle = 'rgba(' + base + ',' + Math.min(1, 0.44 * level).toFixed(3) + ')';
    ctx.lineWidth = Math.max(0.8, core * 0.58);
    ctx.stroke(detail);
    ctx.fillStyle = 'rgba(' + hot + ',' + Math.min(1, 0.5 * level).toFixed(3) + ')';
    ctx.fill(dots);
    ctx.fillStyle = 'rgba(' + base + ',' + Math.min(1, 0.26 * (0.4 + glow) * level).toFixed(3) + ')';
    ctx.fill(flare);
  }
  if (first) for (const old of frames.splice(0, first)) V.pool.push(old.layer);
  ctx.restore();
  V.beam = { mode: '2d' };
}

function opticalScopeState(ctx) {
  let state = opticalScopes.get(ctx);
  if (!state) {
    state = createOpticalScope();
    opticalScopes.set(ctx, state);
    if (typeof WeakRef === 'function') {
      // Los que ya no existen dejan su sitio; uno vivo (el del visor es el más antiguo) no se olvida.
      if (opticalScopeRefs.length >= 12) for (let i = opticalScopeRefs.length - 1; i >= 0; i--) if (!opticalScopeRefs[i].deref()) opticalScopeRefs.splice(i, 1);
      opticalScopeRefs.push(new WeakRef(state));
    }
  }
  return state;
}
function sizeOpticalInput(state, cols, rows) {
  if (!state.vectorInput || state.vectorInput.canvas.height !== rows || state.vectorInput.canvas.width !== cols) {
    const canvas = document.createElement('canvas');
    canvas.width = cols; canvas.height = rows;
    state.vectorInput = canvas.getContext('2d', { willReadFrequently: true });
    state.vectorInput.imageSmoothingEnabled = true;
    state.vectorInput.imageSmoothingQuality = 'high';
    state.vectorLuma = new Float32Array(cols * rows);
  }
}
function warmOpticalScope(ctx) {
  const { width: w, height: h } = ctx.canvas;
  const state = opticalScopeState(ctx);
  const [cols, rows] = vectorGrid(w, h);
  sizeOpticalInput(state, cols, rows);
  if (!state.vector || state.vector.cols !== cols || state.vector.rows !== rows) {
    const V = state.vector = createVectorState(cols, rows);
    vectorGradients(V);
  }
  if (beamInit() && w <= beamGL.maxSide && h <= beamGL.maxSide) {
    beamGL.canvas.width = Math.max(beamGL.canvas.width, w);
    beamGL.canvas.height = Math.max(beamGL.canvas.height, h);
    beamTarget(state, w, h, performance.now());
  }
}

function plotOpticalScope(source, srcW, srcH, ctx, mirror, mode, now) {
  const { width: w, height: h } = ctx.canvas;
  const state = opticalScopeState(ctx);
  const [cols, rows] = vectorGrid(w, h);
  sizeOpticalInput(state, cols, rows);
  const pen = state.vectorInput, luma = state.vectorLuma;
  pen.setTransform(mirror ? -1 : 1, 0, 0, 1, mirror ? cols : 0, 0);
  pen.drawImage(source, ...cropCoordsForDims(srcW, srcH, w, h), 0, 0, cols, rows);
  const pixels = pen.getImageData(0, 0, cols, rows).data;
  for (let j = 0, i = 0; j < luma.length; j++, i += 4) {
    luma[j] = (0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2]) / 255;
  }
  const key = 'STD' + oscamColorMode + w + 'x' + h;
  const reset = state.mode !== key || state.source !== source || now - state.last > 650 || now < state.last;
  state.mode = key; state.source = source; state.last = now;
  plotVectorBeam(state, luma, cols, rows, ctx, w, h, now, reset);
}
