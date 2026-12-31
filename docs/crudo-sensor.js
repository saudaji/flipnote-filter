'use strict';
// CRUDO DEL SENSOR: revela un DNG desde los números del sensor, sin pasar por el JPEG del teléfono, y entrega luz lineal
// (sRGB D65 sin recortar: puede pasar de 1 y bajar de 0) para que la película la exponga con todo su rango.
//   flipSensorCrudo.lee(ArrayBuffer)            → {w, h, cfa|rgb, …} números ya sin negro, 1 = sensor lleno
//   flipSensorCrudo.luz(gl, crudo, w, h, {ev})  → {tex, w, h} textura RGBA16F, lista para flipFilm (hdr.accumTex)
// Entiende CFA Bayer y DNG lineal, sin comprimir o en JPEG sin pérdida (SOF3). Lo demás falla con codigo 'NO_SOPORTADO'
// y quien llama se queda con la vista JPEG (estudio2/crudo.js). Colores según la especificación DNG de Adobe.
globalThis.flipSensorCrudo = (() => {
  const no = t => Object.assign(new Error(t), { codigo: 'NO_SOPORTADO' });
  const TAM = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8, 4];
  // ── TIFF ──
  function etiquetas(v, le, off) {
    const t = new Map(), n = v.getUint16(off, le);
    for (let k = 0; k < n; k++) {
      const e = off + 2 + k * 12, id = v.getUint16(e, le), tipo = v.getUint16(e + 2, le), c = v.getUint32(e + 4, le), z = (TAM[tipo] || 1) * c, p = z <= 4 ? e + 8 : v.getUint32(e + 8, le);
      if (p + z > v.byteLength) continue;
      const lee = i => { const q = p + i * TAM[tipo]; switch (tipo) { case 3: return v.getUint16(q, le); case 4: case 13: return v.getUint32(q, le); case 5: return v.getUint32(q, le) / (v.getUint32(q + 4, le) || 1); case 6: return v.getInt8(q); case 8: return v.getInt16(q, le); case 9: return v.getInt32(q, le); case 10: return v.getInt32(q, le) / (v.getInt32(q + 4, le) || 1); case 11: return v.getFloat32(q, le); case 12: return v.getFloat64(q, le); default: return v.getUint8(q); } };
      t.set(id, { c, p, z, get val() { return Array.from({ length: Math.min(c, 1 << 17) }, (_, i) => lee(i)); } });
    }
    return t;
  }
  const uno = (t, id, d) => (t.has(id) ? t.get(id).val[0] : d), todos = (t, id, d) => (t.has(id) ? t.get(id).val : d);
  // ── JPEG sin pérdida (SOF3): devuelve las muestras seguidas ──
  function sinPerdida(b) {
    let p = 2, W = 0, H = 0, nc = 0, bits = 0, sel = null, pred = 1, pt = 0, reinicio = 0; const tablas = [];
    for (;;) {
      if (b[p] !== 0xFF) throw no('JPEG sin pérdida dañado');
      const m = b[p + 1], n = b[p + 2] << 8 | b[p + 3], q = p + 4;
      if (m === 0xC3) { bits = b[q]; H = b[q + 1] << 8 | b[q + 2]; W = b[q + 3] << 8 | b[q + 4]; nc = b[q + 5]; for (let i = 0; i < nc; i++) if (b[q + 7 + i * 3] !== 0x11) throw no('submuestreo'); }
      else if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xCC) throw no('JPEG con pérdida');
      else if (m === 0xC4) { let r = q; while (r < p + 2 + n) { const id = b[r++] & 15, L = b.subarray(r, r + 16); r += 16; let cod = 0, k = 0; const rap = new Uint16Array(65536); for (let l = 1; l <= 16; l++) { for (let i = 0; i < L[l - 1]; i++) { const s = b[r + k++], a = cod << (16 - l); rap.fill(l << 8 | s, a, a + (1 << (16 - l))); cod++; } cod <<= 1; } r += k; tablas[id] = rap; } }
      else if (m === 0xDD) reinicio = b[q] << 8 | b[q + 1];
      else if (m === 0xDA) { sel = Array.from({ length: b[q] }, (_, i) => b[q + 2 + i * 2] >> 4); pred = b[q + 1 + b[q] * 2]; pt = b[q + 3 + b[q] * 2] & 15; p += 2 + n; break; }
      p += 2 + n;
    }
    if (!W || sel.length !== nc) throw no('exploración parcial');
    const fila = W * nc, o = new Uint16Array(fila * H), fin = b.length; let ac = 0, hay = 0;
    const llena = () => { while (hay <= 16) { let x = p < fin ? b[p] : 0; if (x === 0xFF) { if (b[p + 1] === 0) p += 2; else x = 0; } else p++; ac = (ac << 8 | x) >>> 0 & 0x1FFFFFFF; hay += 8; } };
    const T = sel.map(s => tablas[s]);
    if (T.some(t => !t)) throw no('sin tabla');
    const dif = t => {
      llena(); const c = t[ac >>> (hay - 16) & 0xFFFF], l = c >> 8, s = c & 255; if (!l) throw no('código inválido'); hay -= l;
      if (!s) return 0; if (s === 16) return 32768;
      llena(); const x = ac >>> (hay - s) & (1 << s) - 1; hay -= s; return x < 1 << (s - 1) ? x - (1 << s) + 1 : x;
    };
    let nuevo = true, cuenta = reinicio;
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (reinicio && cuenta === 0) { hay = 0; ac = 0; while (p < fin && !(b[p] === 0xFF && b[p + 1] >= 0xD0 && b[p + 1] <= 0xD7)) p++; p += 2; cuenta = reinicio; nuevo = true; }
      for (let c = 0; c < nc; c++, i++) {
        let P; const a = i - nc, s = i - fila;
        if (nuevo) P = 1 << (bits - pt - 1); else if (y === 0) P = o[a]; else if (x === 0) P = o[s];
        else switch (pred) { case 1: P = o[a]; break; case 2: P = o[s]; break; case 3: P = o[s - nc]; break; case 4: P = o[a] + o[s] - o[s - nc]; break; case 5: P = o[a] + (o[s] - o[s - nc] >> 1); break; case 6: P = o[s] + (o[a] - o[s - nc] >> 1); break; default: P = o[a] + o[s] >> 1; }
        o[i] = P + dif(T[c]);
      }
      nuevo = false; if (reinicio) cuenta--;
    }
    if (pt) for (let i = 0; i < o.length; i++) o[i] <<= pt;
    return o;
  }
  function empacado(b, n, bits, le, porFila) {
    const o = new Uint16Array(n);
    if (bits === 16) { for (let i = 0, p = 0; i < n; i++, p += 2) o[i] = le ? b[p] | b[p + 1] << 8 : b[p] << 8 | b[p + 1]; return o; }
    if (bits === 8) { o.set(b.subarray(0, n)); return o; }
    for (let i = 0, p = 0; i < n;) { let ac = 0, hay = 0; for (let x = 0; x < porFila && i < n; x++) { while (hay < bits) { ac = ac << 8 | b[p++]; hay += 8; } hay -= bits; o[i++] = ac >> hay & (1 << bits) - 1; ac &= (1 << hay) - 1; } }
    return o;
  }
  // ── Matrices ──
  const mul = (a, b) => [0, 1, 2].flatMap(i => [0, 1, 2].map(j => a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]));
  const por = (a, v) => [0, 1, 2].map(i => a[i * 3] * v[0] + a[i * 3 + 1] * v[1] + a[i * 3 + 2] * v[2]), diag = v => [v[0], 0, 0, 0, v[1], 0, 0, 0, v[2]];
  function inv(m) { const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = a * A + b * B + c * C; return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map(v => v / D); }
  const BR = [0.8951, 0.2664, -0.1614, -0.7502, 1.7135, 0.0367, 0.0389, -0.0685, 1.0296], D50 = [0.9642, 1, 0.8249];
  const adapta = (de, a) => { const x = por(BR, de), y = por(BR, a); return mul(inv(BR), mul(diag(y.map((v, i) => v / x[i])), BR)); };
  const XYZ50_SRGB = [3.1338561, -1.6168667, -0.4906146, -0.9787684, 1.9161415, 0.0334540, 0.0719453, -0.2289914, 1.4052427];
  const ILUM = { 1: 5500, 2: 4150, 3: 2850, 4: 5500, 9: 5500, 10: 6500, 11: 7500, 12: 6430, 13: 5000, 14: 4230, 15: 3450, 17: 2856, 18: 4874, 19: 6774, 20: 5503, 21: 6504, 22: 7504, 23: 5003, 24: 3200 };
  const cct = ([X, Y, Z]) => { const s = X + Y + Z, n = (X / s - 0.3320) / (0.1858 - Y / s); return 449 * n ** 3 + 3525 * n ** 2 + 6823.3 * n + 5520.33; };
  function color(t) {
    const m = id => todos(t, id, null), C1 = m(50721); if (!C1 || C1.length !== 9) throw no('sin matriz de color de tres canales');
    const C2 = m(50722), F1 = m(50964), F2 = m(50965), K1 = m(50723) || diag([1, 1, 1]), K2 = m(50724) || K1, AB = diag(m(50727) || [1, 1, 1]);
    const T1 = ILUM[uno(t, 50778, 21)] || 5000, T2 = ILUM[uno(t, 50779, 21)] || 6504;
    const mez = (a, b, T) => { if (!b || T1 === T2) return a; const w = Math.min(1, Math.max(0, (1 / T - 1 / T2) / (1 / T1 - 1 / T2))); return a.map((v, i) => v * w + b[i] * (1 - w)); };
    let neutro = m(50728), T = 5000, blanco;
    if (!neutro) { const xy = m(50729) || [0.3457, 0.3585]; blanco = [xy[0] / xy[1], 1, (1 - xy[0] - xy[1]) / xy[1]]; neutro = por(mul(AB, mul(mez(K1, K2, cct(blanco)), mez(C1, C2, cct(blanco)))), blanco); }
    for (let k = 0; k < 30; k++) { blanco = por(inv(mul(AB, mul(mez(K1, K2, T), mez(C1, C2, T)))), neutro); const n = Math.min(25000, Math.max(1700, cct(blanco) || 5000)); if (Math.abs(n - T) < 0.5) break; T = (T + n) / 2; }
    const mx = Math.max(...neutro); neutro = neutro.map(v => v / mx); blanco = blanco.map(v => v / blanco[1]);
    // cámara ya balanceada (un gris = 1,1,1) → XYZ D50 → sRGB lineal
    let M;
    if (F1 && F1.length === 9) { const Q = inv(mul(AB, mez(K1, K2, T))), r = por(Q, neutro); M = mul(mez(F1, F2 && F2.length === 9 ? F2 : null, T), mul(diag(r.map(v => 1 / v)), mul(Q, diag(neutro)))); }
    else M = mul(adapta(blanco, D50), mul(inv(mul(AB, mul(mez(K1, K2, T), mez(C1, C2, T)))), diag(neutro)));
    const S = mul(XYZ50_SRGB, M), g = por(S, [1, 1, 1]), y = 0.2126 * g[0] + 0.7152 * g[1] + 0.0722 * g[2];
    return { neutro, T: Math.round(T), aSrgb: S.map(v => v / y) };
  }
  // ── Listas de operaciones: mapa de ganancia (sombreado de la lente) y corrección de distorsión ──
  function operaciones(v, e) {
    const r = []; if (!e || e.z < 4) return r;
    let p = e.p; const n = v.getUint32(p), fin = e.p + e.z; p += 4;
    for (let k = 0; k < n && p + 16 <= fin; k++) {
      const id = v.getUint32(p), opc = v.getUint32(p + 8) & 1, z = v.getUint32(p + 12), q = p + 16, u = i => v.getUint32(q + i * 4), d = o => v.getFloat64(q + o);
      if (id === 9) { const g = { id, y0: u(0), x0: u(1), y1: u(2), x1: u(3), plano: u(4), planos: u(5), py: u(6), px: u(7), nv: u(8), nh: u(9), sv: d(40), sh: d(48), ov: d(56), oh: d(64), np: u(18) }; g.g = Float32Array.from({ length: g.nv * g.nh * g.np }, (_, i) => v.getFloat32(q + 76 + i * 4)); r.push(g); }
      else if (id === 1) { const m = u(0); r.push({ id, k: Array.from({ length: m }, (_, i) => Array.from({ length: 6 }, (_, j) => d(4 + (i * 6 + j) * 8))), cx: d(4 + m * 48), cy: d(12 + m * 48) }); }
      else r.push({ id, opc: !!opc, ignorada: true });
      p = q + z;
    }
    return r;
  }
  function gana(a, W, H, c, m) {
    for (let y = m.y0; y < Math.min(m.y1, H); y += m.py) {
      const fy = Math.min(m.nv - 1, Math.max(0, ((y + 0.5) / H - m.ov) / (m.sv || 1))), y0 = Math.min(m.nv - 1, Math.floor(fy)), y1 = Math.min(m.nv - 1, y0 + 1), ty = fy - y0;
      for (let x = m.x0; x < Math.min(m.x1, W); x += m.px) {
        const fx = Math.min(m.nh - 1, Math.max(0, ((x + 0.5) / W - m.oh) / (m.sh || 1))), x0 = Math.min(m.nh - 1, Math.floor(fx)), x1 = Math.min(m.nh - 1, x0 + 1), tx = fx - x0;
        for (let q = m.plano; q < Math.min(c, m.plano + m.planos); q++) { const z = Math.min(q - m.plano, m.np - 1), G = (i, j) => m.g[(i * m.nh + j) * m.np + z]; a[(y * W + x) * c + q] *= (G(y0, x0) * (1 - tx) + G(y0, x1) * tx) * (1 - ty) + (G(y1, x0) * (1 - tx) + G(y1, x1) * tx) * ty; }
      }
    }
  }
  function lee(buf) {
    const v = new DataView(buf), b = new Uint8Array(buf), le = b[0] === 0x49;
    if (buf.byteLength < 16 || !(le && b[1] === 0x49 || b[0] === 0x4D && b[1] === 0x4D) || v.getUint16(2, le) !== 42) throw no('no es un DNG');
    const t0 = etiquetas(v, le, v.getUint32(4, le)); if (!t0.has(50706)) throw no('es un RAW, pero no un DNG');
    const dirs = [t0, ...todos(t0, 330, []).map(o => etiquetas(v, le, o))].filter(t => (uno(t, 254, 0) & 1) === 0 && [32803, 34892].includes(uno(t, 262, 0)));
    const t = dirs.sort((x, y) => uno(y, 256, 0) * uno(y, 257, 0) - uno(x, 256, 0) * uno(x, 257, 0))[0]; if (!t) throw no('sin datos de sensor');
    const W = uno(t, 256), H = uno(t, 257), c = uno(t, 277, 1), bits = uno(t, 258, 16), comp = uno(t, 259, 1), cfa = uno(t, 262) === 32803;
    if (uno(t, 339, 1) !== 1 || bits > 16) throw no('números de punto flotante'); if (![1, 7].includes(comp)) throw no('compresión ' + comp); if (cfa ? c !== 1 : c !== 3) throw no('canales ' + c); if (uno(t, 284, 1) !== 1) throw no('planos separados');
    let patron = null;
    if (cfa) { const d = todos(t, 33421, [2, 2]); patron = todos(t, 33422, []); if (d[0] !== 2 || d[1] !== 2 || [...patron].sort().join() !== '0,1,1,2') throw no('mosaico que no es Bayer'); }
    const crudo = new Uint16Array(W * H * c), mos = t.has(322), tw = mos ? uno(t, 322) : W, th = mos ? uno(t, 323) : uno(t, 278, H), off = todos(t, mos ? 324 : 273), len = todos(t, mos ? 325 : 279), nx = Math.ceil(W / tw);
    for (let i = 0; i < off.length; i++) {
      const X = i % nx * tw, Y = Math.floor(i / nx) * th; if (Y >= H) break;
      const alto = mos ? th : Math.min(th, H - Y), d = b.subarray(off[i], off[i] + len[i]), s = comp === 7 ? sinPerdida(d) : empacado(d, tw * alto * c, bits, le, tw * c);
      if (s.length < tw * alto * c) throw no('bloque corto');
      for (let y = 0; y < Math.min(alto, H - Y); y++) crudo.set(s.subarray(y * tw * c, y * tw * c + Math.min(tw, W - X) * c), ((Y + y) * W + X) * c);
    }
    // negro, blanco y tabla de linealización → 1 = sensor lleno
    const [ay0, ax0, ay1, ax1] = todos(t, 50829, [0, 0, H, W]), w = ax1 - ax0, h = ay1 - ay0, lin = t.has(50712) ? todos(t, 50712) : null;
    const [nr, nc] = todos(t, 50713, [1, 1]), negro = todos(t, 50714, [0]), bl = todos(t, 50717, [(1 << bits) - 1]), dv = todos(t, 50716, null), dh = todos(t, 50715, null), a = new Float32Array(w * h * c);
    const nMax = Array.from({ length: c }, (_, q) => Math.max(...negro.filter((_, i) => i % c === q || negro.length < c)));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let q = 0; q < c; q++) {
      const s = crudo[((y + ay0) * W + x + ax0) * c + q], N = (negro[((y % nr) * nc + x % nc) * c + q] ?? negro[0]) + (dv ? dv[y] || 0 : 0) + (dh ? dh[x] || 0 : 0), B = bl[q] ?? bl[0];
      a[(y * w + x) * c + q] = ((lin ? lin[Math.min(s, lin.length - 1)] : s) - N) / (B - nMax[q]);
    }
    // (lo recortado se marca ANTES del mapa de ganancia: después, un borde aclarado parecería lleno)
    const lleno = Math.min(...bl) > 0 ? 0.985 : 1, op2 = operaciones(v, t.get(51009)), op3 = operaciones(v, t.get(51022)), corte = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) for (let q = 0; q < c; q++) if (a[i * c + q] >= lleno) corte[i] = 255;
    for (const o of op2) if (o.id === 9) gana(a, w, h, c, o);
    const co = todos(t, 50719, [0, 0]), cs = todos(t, 50720, [w, h]);
    // (el patrón se declara desde el área activa)
    return { w, h, canales: c, datos: a, corte, patron, recorte: [co[0], co[1], cs[0], cs[1]], giro: uno(t0, 274, 1), evBase: uno(t0, 50730, 0), ruido: (n => (n && n.length >= 6 ? n.slice(0, 6) : n && n.length === 2 ? [...n, ...n, ...n] : null))(todos(t, 51041, null) || todos(t0, 51041, null)), warp: op3.find(o => o.id === 1) || null, ignoradas: [...op2, ...op3].filter(o => o.ignorada).map(o => o.id), camara: [t0.get(272)].map(e => e ? new TextDecoder().decode(b.subarray(e.p, e.p + e.z)).replace(/\0.*$/s, '') : '')[0], ...color(t0) };
  }
  // El fotómetro: media geométrica de la escena, con más peso al centro, llevada al gris de 18 %. No sigue el
  // procesado del teléfono; las luces fuertes y lo casi negro cuentan poco, como en un medidor de aguja.
  function mide(r) {
    // (si el teléfono anotó con cuánta luz pensaba esta toma, se le cree: un fotómetro ciego vuelve día una noche. El medio
    //  paso es lo que su foto queda por encima de esa nota, medido en cinco tomas de un Pixel 10 Pro XL)
    if (r.evBase) return r.evBase + 0.55;
    const [cx, cy, cw, ch] = r.recorte, n = 96, L = []; let s = 0, S = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = Math.floor(cx + (i + 0.5) / n * (cw - 4)) & ~1, y = Math.floor(cy + (j + 0.5) / n * (ch - 4)) & ~1, q = [0, 0, 0], k = [0, 0, 0];
      if (r.patron) for (let v = 0; v < 2; v++) for (let u = 0; u < 2; u++) { const c = r.patron[v * 2 + u]; q[c] += r.datos[(y + v) * r.w + x + u]; k[c]++; } else for (let c = 0; c < 3; c++) { q[c] = r.datos[(y * r.w + x) * 3 + c]; k[c] = 1; }
      const l = por(r.aSrgb, q.map((v, c) => v / k[c] / r.neutro[c])), Y = Math.max(0, 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2]), d = Math.hypot(i / n - 0.5, j / n - 0.5); L.push([Y, Math.exp(-d * d * 5)]);
    }
    const o = L.map(v => v[0]).sort((a, b) => a - b), lo = Math.max(1e-5, o[Math.floor(o.length * 0.05)]), hi = Math.max(lo * 2, o[Math.floor(o.length * 0.95)]);
    for (const [Y, p] of L) { s += p * Math.log2(Math.min(hi, Math.max(lo, Y))); S += p; }
    return Math.min(8, Math.max(-3, Math.log2(0.18) - s / S));
  }
  // ── En la gráfica: mosaico → color → luz lineal al tamaño pedido ──
  const VS = '#version 300 es\nin vec2 aPos; out vec2 vUv; void main(){vUv=aPos*.5+.5;gl_Position=vec4(aPos,0.,1.);}';
  // Mosaico → color en dos pasos. Primero el verde, a lo largo de la orilla y no a través de ella (Hamilton–Adams, con el
  // peso repartido entre las dos direcciones); luego rojo y azul como diferencia contra ese verde, que es lo que cambia
  // despacio en una escena. Así una orilla dura no inventa colores.
  const COMUN = `#version 300 es
  precision highp float; precision highp int; out vec4 o; uniform highp sampler2D uCfa, uCorte; uniform ivec4 uPat; uniform ivec2 uTam; uniform vec3 uBal; uniform int uBin, uRgb;
  int col(ivec2 p){int k=(p.y&1)*2+(p.x&1);return k==0?uPat.x:k==1?uPat.y:k==2?uPat.z:uPat.w;}
  ivec2 esp(ivec2 p){p=abs(p);return p-2*max(p-(uTam-1),ivec2(0));}`;
  const FS_VERDE = COMUN + `
  float s(ivec2 p){p=esp(p);return texelFetch(uCfa,p,0).r*uBal[col(p)];}
  float cr(ivec2 p){return texelFetch(uCorte,esp(p),0).r;}
  void main(){
    ivec2 p=ivec2(gl_FragCoord.xy);
    if(uRgb==1){o=vec4(texelFetch(uCfa,p,0).rgb*uBal,cr(p));return;}
    if(uBin==1){p*=2;vec3 a=vec3(0.),n=vec3(0.);float c=0.;for(int y=0;y<2;y++)for(int x=0;x<2;x++){ivec2 q=p+ivec2(x,y);int k=col(q);a[k]+=s(q);n[k]+=1.;c=max(c,cr(q));}o=vec4(a/n,c);return;}
    float C=s(p),z=0.; for(int y=-1;y<2;y++)for(int x=-1;x<2;x++)z=max(z,cr(p+ivec2(x,y)));
    if(col(p)==1){o=vec4(C,z,0.,1.);return;}
    // (la dirección se decide en una vecindad, no en un punto: el ruido no la voltea)
    float dh=1e-4,dv=1e-4;
    for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ivec2 q=p+ivec2(x,y);float w=(x==0&&y==0)?4.:(x==0||y==0)?2.:1.;dh+=w*(abs(s(q+ivec2(1,0))-s(q+ivec2(-1,0)))+.5*abs(2.*s(q)-s(q+ivec2(2,0))-s(q+ivec2(-2,0))));dv+=w*(abs(s(q+ivec2(0,1))-s(q+ivec2(0,-1)))+.5*abs(2.*s(q)-s(q+ivec2(0,2))-s(q+ivec2(0,-2))));}
    float E=s(p+ivec2(1,0)),W=s(p+ivec2(-1,0)),N=s(p+ivec2(0,-1)),S=s(p+ivec2(0,1));
    float gh=clamp(.5*(E+W)+.25*(2.*C-s(p+ivec2(2,0))-s(p+ivec2(-2,0))),min(E,W),max(E,W)),gv=clamp(.5*(N+S)+.25*(2.*C-s(p+ivec2(0,2))-s(p+ivec2(0,-2))),min(N,S),max(N,S));
    float a=dv*dv*dv,b=dh*dh*dh; o=vec4((gh*a+gv*b)/(a+b),z,0.,1.);
  }`;
  const FS_MOSAICO = COMUN + `
  uniform highp sampler2D uVerde;
  // (la mediana de las diferencias vecinas, no su promedio: una orilla mal adivinada queda en minoría y no pinta)
  float med(float a[9],int n){for(int i=1;i<n;i++){float v=a[i];int j=i-1;for(int k=0;k<9;k++){if(j<0||a[j]<=v)break;a[j+1]=a[j];j--;}a[j+1]=v;}return n<1?0.:.5*(a[(n-1)/2]+a[n/2]);}
  void main(){
    ivec2 p=ivec2(gl_FragCoord.xy); vec2 t=texelFetch(uVerde,p,0).rg; float R[9],B[9]; int nr=0,nb=0;
    for(int y=-2;y<3;y++)for(int x=-2;x<3;x++){ivec2 q=esp(p+ivec2(x,y));int k=col(q);if(k==1)continue;float d=texelFetch(uCfa,q,0).r*uBal[k]-texelFetch(uVerde,q,0).r;if(k==0){if(nr<9)R[nr++]=d;}else if(nb<9)B[nb++]=d;}
    o=vec4(t.x+med(R,nr),t.x,t.x+med(B,nb),t.y);
  }`;
  // La exposición de la película desde esta luz: sin recortar a sRGB (un color más puro que la pantalla llega entero a la
  // matriz de la emulsión) y sin adivinar luces altas, porque aquí son de verdad.
  const FS_EXPONE = `#version 300 es
  precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D uSrc,uOpt; uniform mat3 uE; uniform float uGan,uHay; uniform vec2 uOptK;
  void main(){vec3 c=texture(uSrc,vUv).rgb; if(uHay>.5){vec3 s=texture(uOpt,vUv).rgb;if(uOptK.y>0.)s=uOptK.y*s*s;c=c*uOptK.x+s;} o=vec4(max(uE*c,0.)*uGan,1.);}`;
  const FS_OCHO = `#version 300 es
  precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D uSrc; void main(){o=vec4(pow(clamp(texture(uSrc,vUv).rgb,0.,1.),vec3(1./2.2)),1.);}`;
  // Donde un canal se llenó ya no hay color fiable: se completa con lo que dicen los otros dos y, si se llenaron todos,
  // queda blanco (nunca magenta). La luz perdida no se inventa.
  const FS_LUZ = `#version 300 es
  precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec4 uRec; uniform vec2 uTam; uniform mat2 uGiro; uniform mat3 uM; uniform vec3 uTope; uniform float uGan,uLod; uniform int uWarp; uniform vec4 uK[3]; uniform vec2 uKt[3],uCen; uniform sampler2D uZona; uniform float uQuema,uAlza,uProm; uniform vec3 uS,uO;
  vec2 dob(vec2 p,int i){vec2 c=uCen*uTam;float m=length(max(c,uTam-c));vec2 d=(p-c)/m;float r=dot(d,d),f=uK[i].x+r*(uK[i].y+r*(uK[i].z+r*uK[i].w));vec2 t=vec2(uKt[i].x*2.*d.x*d.y+uKt[i].y*(r+2.*d.x*d.x),uKt[i].y*2.*d.x*d.y+uKt[i].x*(r+2.*d.y*d.y));return c+m*(d*f+t);}
  vec4 lee(vec2 p){return textureLod(uTex,p/uTam,uLod);}
  void main(){
    vec2 q=uGiro*(vec2(vUv.x,1.-vUv.y)-.5)+.5,p=uRec.xy+q*uRec.zw; vec4 t;
    if(uWarp>0){vec4 g=lee(dob(p,uWarp>1?1:0));t=uWarp>1?vec4(lee(dob(p,0)).r,g.g,lee(dob(p,2)).b,g.a):g;}else t=lee(p);
    vec3 c=t.rgb; vec3 f=smoothstep(vec3(.93),vec3(.995),c/uTope)*smoothstep(.0,.35,t.a);
    float lib=max(1.-f.r,max(1.-f.g,1.-f.b)); vec3 v=1.-f; float est=dot(c,v)/max(v.r+v.g+v.b,1e-4);
    vec3 z=mix(c,max(c,vec3(est)),f); float bl=max(z.r,max(z.g,z.b)); z=mix(z,vec3(bl),1.-lib);
    vec3 L=uM*z*uGan; float g=1.;
    if(uQuema>0.||uAlza>0.){   // la luz de su zona: a·I+b, sin halos en las orillas
      vec2 ab=texture(uZona,(uWarp>0?dob(p,uWarp>1?1:0):p)/uTam).rg; float I=clamp(log2(max(dot(L,vec3(.2126,.7152,.0722)),1e-4)/.18),-8.,8.),B=ab.x*I+ab.y,x=max(B-1.2,0.);
      // (y ESQUIVAR, su pareja: algo más de luz a las sombras medias, unos tres pasos abajo del gris; lo negro se queda negro)
      float y=max(-.8-B,0.); y*=y;
      g=exp2(-uQuema*x*x/(x+.8)+uAlza*y/(y+2.)*exp(-y/16.));
    }
    // (en el alfa, la varianza que el sensor declara para este punto, ya promediada y en estas unidades)
    vec3 va=(uS*max(c,0.)+uO)*uGan*uGan*g*g/uProm; mat3 M2=matrixCompMult(uM,uM);
    o=vec4(L*g,dot(M2*va,vec3(1./3.)));
  }`;
  // QUEMAR, como en la ampliadora: a la zona que pasó de largo se le da menos luz, no más contraste. La zona se separa
  // con un filtro guiado por la propia imagen (He, Sun y Tang), a baja resolución: el dibujo fino de adentro no se aplana.
  const FS_LOG = `#version 300 es
  precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform mat3 uM; uniform float uGan,uLod;
  void main(){float I=clamp(log2(max(dot(uM*textureLod(uTex,vUv,uLod).rgb,vec3(.2126,.7152,.0722))*uGan,1e-4)/.18),-8.,8.);o=vec4(I,I*I,0.,1.);}`;
  const FS_CAJA = `#version 300 es
  precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec2 uPaso; uniform int uCoef;
  void main(){vec2 s=vec2(0.);float n=0.;for(int i=-14;i<15;i++){float w=exp(-float(i*i)/98.);s+=w*texture(uTex,vUv+uPaso*float(i)).rg;n+=w;}s/=n;
    if(uCoef==1){float v=max(s.y-s.x*s.x,0.),a=v/(v+.6);s=vec2(a,s.x*(1.-a));} o=vec4(s,0.,1.);}`;
  // Los puntos de color de las sombras: solo se promedia el COLOR, solo entre vecinos de la misma luz y solo hasta donde
  // la diferencia cabe en el ruido que el sensor declara. La luminancia, que es el detalle, no se toca.
  const FS_COLOR = `#version 300 es
  precision highp float; out vec4 o; uniform sampler2D uTex; uniform ivec2 uTam;
  const vec3 Y=vec3(.2126,.7152,.0722);
  void main(){ivec2 p=ivec2(gl_FragCoord.xy);vec4 t=texelFetch(uTex,p,0);float y=dot(t.rgb,Y);vec3 c=t.rgb-y,s=vec3(0.);float n=0.,v=max(t.a,1e-12);
    // (la referencia de color es la media de 3×3: comparar contra un solo punto ruidoso lo dejaría intacto)
    vec3 m=vec3(0.);float ym=0.;for(int j=-1;j<2;j++)for(int i=-1;i<2;i++){vec3 q=texelFetch(uTex,clamp(p+ivec2(i,j),ivec2(0),uTam-1),0).rgb;float a=dot(q,Y);m+=q-a;ym+=a;}m/=9.;ym/=9.;
    for(int j=-4;j<5;j++)for(int i=-4;i<5;i++){vec3 q=texelFetch(uTex,clamp(p+ivec2(i,j)*2,ivec2(0),uTam-1),0).rgb;float a=dot(q,Y);vec3 k=q-a,d=k-m;float e=a-ym,w=exp(-float(i*i+j*j)/16.-e*e/(8.*v)-dot(d,d)/(24.*v));s+=w*k;n+=w;}
    vec3 r=s/max(n,1e-6); o=vec4(y+r,1.);}`;
  const FS_NEUTRA = `#version 300 es
  precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D uSrc;
  void main(){vec3 c=max(texture(uSrc,vUv).rgb,0.);float m=max(c.r,max(c.g,c.b)),t=m<.4?m:.4+.6*(1.-exp(-(m-.4)/.6));c*=t/max(m,1e-5);o=vec4(mix(12.92*c,1.055*pow(max(c,1e-6),vec3(1./2.4))-.055,step(.0031308,c)),1.);}`;
  const graf = new WeakMap();
  function programas(gl) {
    let g = graf.get(gl); if (g && gl.isProgram(g.a.p)) return g;
    const hace = fs => { const p = gl.createProgram(); for (const [k, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]]) { const x = gl.createShader(k); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error('CRUDO: ' + gl.getShaderInfoLog(x)); gl.attachShader(p, x); gl.deleteShader(x); } gl.bindAttribLocation(p, 0, 'aPos'); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('CRUDO: ' + gl.getProgramInfoLog(p)); return { p, u: new Proxy({}, { get: (o, n) => o[n] ??= gl.getUniformLocation(p, n) }) }; };
    const q = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, q); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    g = { v: hace(FS_VERDE), a: hace(FS_MOSAICO), b: hace(FS_LUZ), l: hace(FS_LOG), z: hace(FS_CAJA), c: hace(FS_COLOR), e: hace(FS_EXPONE), o: hace(FS_OCHO), n: hace(FS_NEUTRA), q }; graf.set(gl, g); return g;
  }
  // cómo se lee la imagen enderezada: (u,v) de salida → (u,v) del sensor
  const GIRO = { 1: [1, 0, 0, 1], 2: [-1, 0, 0, 1], 3: [-1, 0, 0, -1], 4: [1, 0, 0, -1], 5: [0, 1, 1, 0], 6: [0, 1, -1, 0], 7: [0, -1, -1, 0], 8: [0, -1, 1, 0] };
  const medida = r => (r.giro >= 5 ? { w: r.recorte[3], h: r.recorte[2] } : { w: r.recorte[2], h: r.recorte[3] });
  function luz(gl, r, w, h, { ev = null, dest = null, quema = 0.75, alza = 0, limpia = true } = {}) {
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw no('gráfica sin medio punto flotante');
    const g = programas(gl), max = gl.getParameter(gl.MAX_TEXTURE_SIZE); if (Math.max(r.w, r.h) > max) throw no('sensor más grande que la gráfica');
    const bin = r.patron && r.w * r.h > 26e6 ? 1 : 0, W = bin ? r.w >> 1 : r.w, H = bin ? r.h >> 1 : r.h, tex = [], fb = gl.createFramebuffer();
    const T = (iw, ih, int, fmt, tipo, d, fil) => { const t = gl.createTexture(); tex.push(t); gl.bindTexture(gl.TEXTURE_2D, t); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, fil || gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, fil ? gl.LINEAR : gl.NEAREST); gl.texImage2D(gl.TEXTURE_2D, 0, int, iw, ih, 0, fmt, tipo, d); return t; };
    const pinta = (t, a, b) => { gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw no('la gráfica no guarda luz lineal'); gl.viewport(0, 0, a, b); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
    let sale = null;
    try {
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
      gl.activeTexture(gl.TEXTURE0); const c = r.patron ? T(r.w, r.h, gl.R32F, gl.RED, gl.FLOAT, r.datos) : T(r.w, r.h, gl.RGB32F, gl.RGB, gl.FLOAT, r.datos), k = T(r.w, r.h, gl.R8, gl.RED, gl.UNSIGNED_BYTE, r.corte), m = T(W, H, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, null, gl.LINEAR_MIPMAP_LINEAR);
      gl.bindBuffer(gl.ARRAY_BUFFER, g.q); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      const bal = r.neutro.map(v => 1 / v), dos = r.patron && !bin, vd = dos ? T(W, H, gl.RG16F, gl.RG, gl.HALF_FLOAT, null) : m; let u;
      for (const [P, a] of dos ? [[g.v, vd], [g.a, m]] : [[g.v, m]]) {
        u = P.u; gl.useProgram(P.p);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, c); gl.uniform1i(u.uCfa, 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, k); gl.uniform1i(u.uCorte, 1);
        if (P === g.a) { gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, vd); gl.uniform1i(u.uVerde, 2); }
        gl.uniform4iv(u.uPat, r.patron || [0, 1, 1, 2]); gl.uniform2i(u.uTam, r.w, r.h); gl.uniform3fv(u.uBal, bal); gl.uniform1i(u.uBin, bin); gl.uniform1i(u.uRgb, r.patron ? 0 : 1); pinta(a, W, H);
      }
      const e = bin ? 0.5 : 1, R = r.recorte.map(v => v * e), md = medida(r), lod = Math.max(0, Math.log2(md.w * e / w));
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, m); gl.generateMipmap(gl.TEXTURE_2D);
      if (dest) sale = dest; else { sale = T(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, null, gl.LINEAR); tex.pop(); }
      const EV = ev ?? mide(r), s = r.aSrgb, Mg = [s[0], s[3], s[6], s[1], s[4], s[7], s[2], s[5], s[8]];
      let zona = null;
      if (quema > 0 || alza > 0) {
        const f = Math.min(1, 512 / Math.max(W, H)), zw = Math.max(1, Math.round(W * f)), zh = Math.max(1, Math.round(H * f)), A = T(zw, zh, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, null, gl.LINEAR), B = T(zw, zh, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, null, gl.LINEAR);
        gl.bindTexture(gl.TEXTURE_2D, m); u = g.l.u; gl.useProgram(g.l.p); gl.uniform1i(u.uTex, 0); gl.uniformMatrix3fv(u.uM, false, Mg); gl.uniform1f(u.uGan, 2 ** EV); gl.uniform1f(u.uLod, Math.max(0, -Math.log2(f))); pinta(A, zw, zh);
        u = g.z.u; gl.useProgram(g.z.p); gl.uniform1i(u.uTex, 0);
        for (const [de, a, x, y, k] of [[A, B, 1, 0, 0], [B, A, 0, 1, 1], [A, B, 1, 0, 0], [B, A, 0, 1, 0]]) { gl.bindTexture(gl.TEXTURE_2D, de); gl.uniform2f(u.uPaso, x / zw, y / zh); gl.uniform1i(u.uCoef, k); pinta(a, zw, zh); }
        zona = A;
      }
      const lava = limpia && r.ruido, paso = lava ? T(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, null) : sale;
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, zona || m); gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, m); u = g.b.u; gl.useProgram(g.b.p); gl.uniform1i(u.uZona, 1); gl.uniform1f(u.uQuema, zona ? quema : 0); gl.uniform1f(u.uAlza, zona ? alza : 0);
      { const N = r.ruido || [0, 0, 0, 0, 0, 0]; gl.uniform3f(u.uS, N[0] * bal[0], N[2] * bal[1], N[4] * bal[2]); gl.uniform3f(u.uO, N[1] * bal[0] ** 2, N[3] * bal[1] ** 2, N[5] * bal[2] ** 2); gl.uniform1f(u.uProm, Math.max(1, (md.w / w) ** 2 / (r.patron ? 4 : 1))); } gl.uniform1i(u.uTex, 0); gl.uniform4fv(u.uRec, R); gl.uniform2f(u.uTam, W, H); const q = GIRO[r.giro] || GIRO[1]; gl.uniformMatrix2fv(u.uGiro, false, [q[0], q[2], q[1], q[3]]);
      gl.uniformMatrix3fv(u.uM, false, Mg); gl.uniform3fv(u.uTope, bal); gl.uniform1f(u.uGan, 2 ** EV); gl.uniform1f(u.uLod, lod);
      const wp = r.warp; gl.uniform1i(u.uWarp, wp ? (wp.k.length >= 3 ? 3 : 1) : 0);
      if (wp) { const K = [0, 1, 2].map(i => wp.k[Math.min(i, wp.k.length - 1)]); gl.uniform4fv(u['uK[0]'], K.flatMap(x => x.slice(0, 4))); gl.uniform2fv(u['uKt[0]'], K.flatMap(x => x.slice(4, 6))); gl.uniform2f(u.uCen, wp.cx, wp.cy); }
      pinta(paso, w, h);
      if (lava) { u = g.c.u; gl.useProgram(g.c.p); gl.bindTexture(gl.TEXTURE_2D, paso); gl.uniform1i(u.uTex, 0); gl.uniform2i(u.uTam, w, h); pinta(sale, w, h); }
      return { tex: sale, w, h, ev: EV };
    } finally { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); for (const t of tex) gl.deleteTexture(t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.activeTexture(gl.TEXTURE0); }
  }
  // Lo que FILM recibe en options.hdr: la luz y cómo exponerla. suelta() devuelve la memoria al terminar.
  const ALZA = 1.2;   // cuánto se esquivan las sombras del RAW: a lo más 0.63 pasos
  function paraFilm(gl, r, w, h, op) {
    const L = luz(gl, r, w, h, { alza: ALZA, ...op }), g = programas(gl); let ocho = null;
    const listo = P => { gl.bindBuffer(gl.ARRAY_BUFFER, g.q); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.useProgram(P.p); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, L.tex); gl.uniform1i(P.u.uSrc, 1); };
    return { accumTex: L.tex, ev: L.ev,
      expone(E, opt, gan) { const P = g.e, u = P.u; listo(P); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, opt ? opt.tex : L.tex); gl.uniform1i(u.uOpt, 7); gl.uniform1f(u.uHay, opt ? 1 : 0); gl.uniform2f(u.uOptK, opt ? opt.keep : 1, opt ? opt.enc : 0); gl.uniformMatrix3fv(u.uE, false, [0, 1, 2].flatMap(j => [0, 1, 2].map(i => E[i][j]))); gl.uniform1f(u.uGan, gan); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); },
      optica() { if (!ocho) { ocho = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, ocho); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, ocho, 0); gl.viewport(0, 0, w, h); listo(g.o); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); } return ocho; },
      suelta() { gl.deleteTexture(L.tex); if (ocho) gl.deleteTexture(ocho); } };
  }
  // Una foto neutra (sin película), para trabajar cuando el RAW no trae una vista a su tamaño: curva suave en luces.
  function imagen(r, tope, ev = null) {
    const m = medida(r), k = Math.min(1, tope / Math.max(m.w, m.h)), w = Math.round(m.w * k), h = Math.round(m.h * k), c = document.createElement('canvas'); c.width = w; c.height = h;
    const gl = c.getContext('webgl2', { alpha: false, preserveDrawingBuffer: true }); if (!gl) throw no('sin WebGL 2');
    const L = luz(gl, r, w, h, { ev }), g = programas(gl); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.bindBuffer(gl.ARRAY_BUFFER, g.q); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.useProgram(g.n.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, L.tex); gl.uniform1i(g.n.u.uSrc, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.deleteTexture(L.tex);
    const o = document.createElement('canvas'); o.width = w; o.height = h; o.getContext('2d').drawImage(c, 0, 0); gl.getExtension('WEBGL_lose_context')?.loseContext(); return o;
  }
  // La exposición que iguala los tonos medios de la foto del teléfono (mediana: su mapa local de tonos no la arrastra).
  function casa(r, foto) {
    const N = 96, gl = document.createElement('canvas').getContext('webgl2'); if (!gl) return mide(r);
    try {
      const c = document.createElement('canvas'); c.width = c.height = N; const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(foto, 0, 0, N, N);
      const j = x.getImageData(0, 0, N, N).data, L = luz(gl, r, N, N, { ev: 0 }), fb = gl.createFramebuffer(), p = new Float32Array(N * N * 4), D = [], li = v => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), Y = (a, i, f) => 0.2126 * f(a[i]) + 0.7152 * f(a[i + 1]) + 0.0722 * f(a[i + 2]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, L.tex, 0); gl.readPixels(0, 0, N, N, gl.RGBA, gl.FLOAT, p);
      for (let v = 0; v < N; v++) for (let u = 0; u < N; u++) { const a = Y(j, (v * N + u) * 4, li), b = Y(p, ((N - 1 - v) * N + u) * 4, z => z); if (a > 0.02 && a < 0.5 && b > 1e-5) D.push(Math.log2(a / b)); }
      return D.length < 200 ? mide(r) : D.sort((a, b) => a - b)[D.length >> 1];
    } finally { gl.getExtension('WEBGL_lose_context')?.loseContext(); }
  }
  return { imagen, casa, lee: b => { try { return lee(b); } catch (e) { throw e.codigo || !(e instanceof RangeError || e instanceof TypeError) ? e : no('DNG dañado: ' + e.message); } }, luz, paraFilm, mide, medida, sinPerdida };
})();
// (como hilo aparte: recibe el archivo y devuelve los números del sensor)
if (typeof window === 'undefined' && typeof self !== 'undefined' && typeof importScripts === 'function') self.onmessage = e => { try { const r = flipSensorCrudo.lee(e.data); self.postMessage({ r }, [r.datos.buffer, r.corte.buffer]); } catch (x) { self.postMessage({ mal: x.message, codigo: x.codigo }); } };
if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.flipSensorCrudo;
