// FLIP · CLON: una cámara que aprende el look de cualquier imagen.
//
// Se le enseña una referencia —un cartel al que se apunta, una portada, una foto que se abre— y
// arma con ella una cámara nueva que funciona en vivo. No elige «la cámara de FLIP que más se
// parece»: mide la referencia y construye un look a su medida. Todo ocurre en el aparato: es
// estadística de la imagen y un sombreador (el único modelo es el detector de personas de la tecla
// FIGURA, opcional: también corre en el aparato, y se descarga la primera vez que se usa).
//
// Tres pasos:
//
//   1 · APRENDER (analyze). De la referencia se miden, por separado:
//       · la paleta, agrupando sus colores en un espacio perceptual (OKLab); y si es una paleta
//         cerrada (un cartel a tres tintas, un píxel art) o color continuo (una foto);
//       · la curva de tonos (cuánta imagen hay en cada nivel de luz);
//       · cómo depende el color de la luz (en un duotono, la luz decide el color entero);
//       · la trama: con una transformada de Fourier se busca un pico periódico; da cuántas celdas
//         caben a lo ancho, a qué ángulo, y si son puntos (dos picos en cruz) o líneas (uno);
//       · la rejilla de píxel (bloques planos con saltos a intervalos fijos) y su tramado;
//       · el grano (ruido fino en las zonas lisas) y cuánto hay en cada tramo de luz (en el negro, nada),
//         las líneas de tinta y la viñeta;
//       · el reparto de color entero (una nube de muestras), para cuando a una misma luz hay varios
//         colores —un neón cian y rosa, una foto con dominante—;
//       · la suavidad (qué tan desenfocados están sus bordes más nítidos) o, al revés, el contraste
//         local (bordes reforzados), y el resplandor (la luz que lo que brilla derrama alrededor, sobre
//         fondo oscuro o sobre cualquier imagen, con su color: la halación de una película es roja), que
//         se le quita antes de medir lo demás.
//
//   2 · APLICAR (renderClon). Un sombreador pinta la cámara en vivo: iguala los tonos de la escena a
//       los de la referencia (los de TU escena, medidos cada pocos cuadros), lleva el color hacia el
//       suyo, y si la paleta es cerrada encaja cada punto en sus tintas con el tramado que tenía
//       (puntos, líneas, ordenado o ruido), sobre su rejilla de píxel si la había; luego contorno,
//       grano y viñeta. En color continuo, el color sale de llevar la nube de colores de la escena a
//       la de la referencia (transporte por rebanadas, en una tabla de 16³), y con él la luz que depende
//       del color (un cielo más oscuro, una piel más clara). Antes de todo eso la escena se desenfoca si
//       la referencia era suave (o se le refuerza el contraste local), y al final se suma el resplandor.
//
//   3 · PONERSE A PRUEBA (fit). Para no fiarse de las medidas: a la referencia se le quita el estilo
//       (se emborrona hasta dejar solo sus manchas de color), se la vuelve a estilizar con lo
//       aprendido y se compara con la original —en color, tonos, espectro y contornos—. Los mandos
//       continuos se ajustan hasta que la reconstrucción se parece lo más posible, y esa distancia
//       final es el «parecido» que se enseña. Un look que no sabe reconstruir su propia referencia
//       saca mala nota, y se ve.
//
// Lo que clona: color, tonos, trama, píxel, grano, contorno, suavidad, contraste local y resplandor.
// Lo que no: el dibujo (el trazo de una ilustración, la tipografía, el contenido), que pediría un
// modelo generativo; ni todavía los filos de color de una lente ni una impresión a cuatro tintas (la
// trama se toma como una sola).
// (los colores van en OKLab con potencia 2,2, no con la curva exacta de sRGB: se probó la exacta y el
//  parecido medido empeoraba —los umbrales del negro y del resplandor están puestos en esta—)
// Qué parte de la escena es «la figura» solo lo sabe con la tecla FIGURA (looks de fondo liso), que
// usa el detector de personas de FLIP; sin ella, o si no hay una persona, el look se reparte por luz.
// Se prueba contra la verdad en tests/clon.cjs: estilos de receta conocida (tests/lib/clon-estilos.js).
//
// Los looks se guardan en este aparato (hasta 50, en una galería por orden alfabético) y se PASAN a
// otra persona sin servidor: el look viaja dentro de un enlace (~1 KB) o de su QR (docs/qr.js), y
// quien lo abre lo recibe en su galería. Ver «Pasar un look a otra persona» (se prueba en tests/pase.cjs).
(function () {
  'use strict';
  const KEY = 'flip.clon', MAX_LOOKS = 50, A_MANO = 4, REVEAL_MS = 760, FFT_N = 256, FIT_N = 128, COLOR_FAR = 0.1;
  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const $ = id => document.getElementById(id);

  // ── Color: OKLab con gamma 2,2 (la misma aproximación en el sombreador, para que casen) ──
  const LIN = new Float32Array(256);
  for (let i = 0; i < 256; i++) LIN[i] = Math.pow(i / 255, 2.2);
  function toLab(r, g, b, out, o) {
    const lr = LIN[r], lg = LIN[g], lb = LIN[b];
    const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
    const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
    const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
    out[o] = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
    out[o + 1] = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    out[o + 2] = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  }
  function fromLab(L, a, b) {
    const l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3), m = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3), s = Math.pow(L - 0.0894841775 * a - 1.291485548 * b, 3);
    const enc = v => Math.round(255 * Math.pow(clamp(v, 0, 1), 1 / 2.2));
    return [enc(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), enc(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), enc(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)];
  }
  function labImage(data, n) {
    const lab = new Float32Array(n * 3);
    for (let i = 0, p = 0; i < n; i++, p += 4) toLab(data[p], data[p + 1], data[p + 2], lab, i * 3);
    return lab;
  }

  // ── Transformada de Fourier en dos dimensiones (potencia de dos), en el sitio ──
  function fft1(re, im, n, start, stride) {
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { const a = start + i * stride, b = start + j * stride; let t = re[a]; re[a] = re[b]; re[b] = t; t = im[a]; im[a] = im[b]; im[b] = t; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < len / 2; k++) {
          const a = start + (i + k) * stride, b = start + (i + k + len / 2) * stride;
          const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
          const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
        }
      }
    }
  }
  // Espectro de potencia de una luminancia n × n (con ventana, sin la media).
  function spectrum(lum, n) {
    const re = new Float32Array(n * n), im = new Float32Array(n * n);
    let mean = 0;
    for (let i = 0; i < n * n; i++) mean += lum[i];
    mean /= n * n;
    for (let y = 0; y < n; y++) {
      const wy = 0.5 - 0.5 * Math.cos(2 * Math.PI * (y + 0.5) / n);
      for (let x = 0; x < n; x++) re[y * n + x] = (lum[y * n + x] - mean) * wy * (0.5 - 0.5 * Math.cos(2 * Math.PI * (x + 0.5) / n));
    }
    for (let y = 0; y < n; y++) fft1(re, im, n, y * n, 1);
    for (let x = 0; x < n; x++) fft1(re, im, n, x, n);
    const pow = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) pow[i] = re[i] * re[i] + im[i] * im[i];
    return pow;
  }

  // ── Paleta: k-medias en OKLab, con semilla fija (la misma referencia da siempre la misma paleta) ──
  function palette(lab, n) {
    const step = Math.max(1, Math.floor(n / 4096)), pts = [];
    for (let i = 0; i < n; i += step) pts.push(i * 3);
    let seed = 0x1F2E3D4C;
    const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296; };
    const dist = (p, c) => { const dl = lab[p] - c[0], da = lab[p + 1] - c[1], db = lab[p + 2] - c[2]; return dl * dl + da * da + db * db; };
    const K = 8, cents = [[lab[pts[0]], lab[pts[0] + 1], lab[pts[0] + 2]]];
    const near = new Float32Array(pts.length).fill(1e9);
    while (cents.length < K) {                                    // k-medias++: el siguiente centro, lejos de los que ya hay
      let total = 0;
      for (let i = 0; i < pts.length; i++) { const d = dist(pts[i], cents[cents.length - 1]); if (d < near[i]) near[i] = d; total += near[i]; }
      if (total < 1e-7) break;
      let pick = rnd() * total, at = 0;
      for (; at < pts.length - 1; at++) { pick -= near[at]; if (pick <= 0) break; }
      cents.push([lab[pts[at]], lab[pts[at] + 1], lab[pts[at] + 2]]);
    }
    const own = new Int8Array(pts.length);
    let counts = [];
    for (let it = 0; it < 12; it++) {
      const sum = cents.map(() => [0, 0, 0, 0]);
      for (let i = 0; i < pts.length; i++) {
        let best = 0, bd = 1e9;
        for (let k = 0; k < cents.length; k++) { const d = dist(pts[i], cents[k]); if (d < bd) { bd = d; best = k; } }
        own[i] = best;
        const s = sum[best], p = pts[i];
        s[0] += lab[p]; s[1] += lab[p + 1]; s[2] += lab[p + 2]; s[3]++;
      }
      counts = sum.map(s => s[3]);
      for (let k = 0; k < cents.length; k++) if (sum[k][3]) cents[k] = [sum[k][0] / sum[k][3], sum[k][1] / sum[k][3], sum[k][2] / sum[k][3]];
    }
    // Dos centros casi iguales son la misma tinta; uno con muy pocos puntos es ruido.
    let list = cents.map((c, k) => ({ c, w: counts[k] / pts.length })).filter(e => e.w > 0);
    for (let merged = true; merged && list.length > 2;) {
      merged = false;
      let bi = -1, bj = -1, bd = 0.065 * 0.065;
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const a = list[i].c, b = list[j].c, d = (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
        if (d < bd) { bd = d; bi = i; bj = j; }
      }
      if (bi >= 0) {
        const a = list[bi], b = list[bj], w = a.w + b.w;
        a.c = [0, 1, 2].map(k => (a.c[k] * a.w + b.c[k] * b.w) / w); a.w = w;
        list.splice(bj, 1); merged = true;
      }
    }
    list = list.filter(e => e.w >= 0.008);                         // (una tinta de verdad puede ocupar el 1 % de la imagen)
    list.sort((x, y) => x.c[0] - y.c[0]);
    // Cuánto se aparta la imagen de su paleta: poco = paleta cerrada (tintas planas).
    let err = 0;
    for (let i = 0; i < pts.length; i++) { let bd = 1e9; for (const e of list) { const d = dist(pts[i], e.c); if (d < bd) bd = d; } err += Math.sqrt(bd); }
    return { colors: list.map(e => e.c), shares: list.map(e => e.w), error: err / pts.length };
  }

  // ── Rejilla de píxel ────────────────────────────────────────────────────────
  // Un píxel art tiene sus saltos de luz en una rejilla: cada p puntos, en columnas y en filas. Se
  // busca así: el perfil de saltos por columna (y por fila) se correlaciona consigo mismo; su primer
  // pico da el periodo, que no tiene por qué ser entero (una imagen reescalada, una pantalla
  // fotografiada). Como la rejilla puede venir algo girada, se prueban nueve inclinaciones y se queda
  // la que mejor la alinea. Y para no confundirla con otras cosas periódicas:
  //   · los saltos tienen que estar CONCENTRADOS en la rejilla (dentro de un bloque no pasa nada): eso
  //     descarta las tramas de puntos;
  //   · tienen que ser saltos de verdad: los bloques de 8 × 8 de una foto en JPEG también forman
  //     rejilla, pero sus saltos son mínimos.
  function pixelGrid(lum, N) {
    const axis = vertical => {
      let best = null;
      for (let s = -4; s <= 4; s++) {
        const tan = Math.tan(s * Math.PI / 180), g = new Float32Array(N);
        for (let a = 0; a < N - 1; a++) {
          const off = (a - N / 2) * tan;
          for (let b = 0; b < N - 1; b++) {
            const d = vertical ? Math.abs(lum[a * N + b + 1] - lum[a * N + b]) : Math.abs(lum[(b + 1) * N + a] - lum[b * N + a]);
            const at = Math.round(b - off);
            if (at >= 0 && at < N) g[at] += d;
          }
        }
        let mean = 0;
        for (let i = 8; i < N - 8; i++) mean += g[i];
        mean /= N - 16;
        let varg = 0;
        for (let i = 8; i < N - 8; i++) varg += (g[i] - mean) ** 2;
        if (varg < 1e-9) continue;
        const r = new Float32Array(82);
        let rmax = 0;
        for (let lag = 3; lag <= 80; lag++) { let acc = 0; for (let i = 8; i < N - 8 - lag; i++) acc += (g[i] - mean) * (g[i + lag] - mean); r[lag] = acc / varg; if (r[lag] > rmax) rmax = r[lag]; }
        let lag = 0;
        for (let k = 4; k < 80; k++) if (r[k] > r[k - 1] && r[k] >= r[k + 1] && r[k] > 0.3 && r[k] >= 0.6 * rmax) { lag = k; break; }   // el primer pico fuerte: el periodo, no un múltiplo
        if (!lag) continue;
        const den = r[lag - 1] - 2 * r[lag] + r[lag + 1], p = lag + (Math.abs(den) > 1e-9 ? clamp(0.5 * (r[lag - 1] - r[lag + 1]) / den, -0.5, 0.5) : 0);
        // ¿Cuánto de los saltos cae en la rejilla (con su mejor arranque)?
        // (con ventana estrecha si el periodo es corto; y se mide lo que EXCEDE del azar: con periodos
        //  cortos la ventana ya cubre media rejilla y cualquier cosa «se concentra»)
        const win = p >= 8 ? 1.5 : p >= 5 ? 1 : 0.5;
        let total = 0, top = 0, teeth = 0;
        for (let i = 8; i < N - 8; i++) total += g[i];
        for (let ph = 0; ph < p; ph += 0.5) {
          let on = 0, n = 0;
          for (let i = 8; i < N - 8; i++) { const d = ((i - ph) % p + p) % p; if (Math.min(d, p - d) <= win) on += g[i]; }
          for (let t = ph; t < N - 8; t += p) if (t >= 8) n++;
          if (on > top) { top = on; teeth = n; }
        }
        const cover = Math.min(0.95, (2 * win + 1) / p), raw = total > 0 ? top / total : 0, conc = Math.max(0, (raw - cover) / (1 - cover));
        const jump = teeth ? top / (teeth * (N - 1)) : 0, quality = r[lag] * conc;
        if (!best || quality > best.quality) best = { p, r: r[lag], conc, jump, shear: s, quality };
      }
      return best;
    };
    const x = axis(true), y = axis(false);
    if (!x || !y) return null;
    const period = (x.p + y.p) / 2, jump = (x.jump + y.jump) / 2;
    if (Math.abs(x.p - y.p) / period > 0.08 || x.conc < 0.45 || y.conc < 0.45) return null;
    if (jump < 0.03 || (Math.abs(period - 8) < 0.3 && jump < 0.06)) return null;      // bloques de compresión, no píxeles
    return { period, jump: +jump.toFixed(3), conc: +Math.min(x.conc, y.conc).toFixed(2), shear: [x.shear, y.shear] };
  }

  // Los bloques finos a escala fraccionaria alternan anchos enteros. Medir
  // la fase en todo el perfil evita confundir un período de 6,25 con 6.
  function fineGrid(lum, n) {
    const measure = (vertical, shear) => {
      const slope = Math.tan(shear*Math.PI/180);
      const g = new Float32Array(n);
      for (let y=1; y<n-1; y++) for (let x=1; x<n-1; x++) {
        const i=y*n+x, jump=Math.abs(lum[i]-lum[i+(vertical?1:n)]);
        const pos = Math.round((vertical?x:y) - slope*((vertical?y:x)-n/2));
        if (pos>=0 && pos<n) g[pos] += Math.max(0,jump-0.025);
      }
      const sorted = g.slice().sort(), cap = sorted[Math.floor(n*0.94)];
      if (cap < 0.65) return null;
      let energy=0;
      for (let i=0; i<n; i++) { g[i]=Math.min(cap,g[i]); energy+=g[i]; }
      let best=0, period=0;
      for (let cycles=n/18; cycles<n/3.4; cycles+=0.10) {
        const angle=2*Math.PI*cycles/n, c=Math.cos(angle), v=Math.sin(angle);
        let re=0, im=0, co=1, si=0;
        for (let i=0; i<n; i++) {
          re+=g[i]*co; im+=g[i]*si;
          const next=co*c-si*v; si=co*v+si*c; co=next;
        }
        const concentration=Math.hypot(re,im)/energy;
        if (concentration > best+0.006) { best=concentration; period=n/cycles; }
      }
      return best>(shear ? 0.52 : 0.69) ? {period, best} : null;
    };
    for (const shear of [0,-2,2,-3,3,-1,1,-4,4]) {
      const x=measure(true,shear);
      if (!x) continue;
      const y=measure(false,-shear);
      if (y && Math.abs(x.period-y.period)<0.025*x.period) {
        const period=(x.period+y.period)*Math.cos(shear*Math.PI/180)/2;
        return { period, conc:Math.min(x.best,y.best), shear:[shear,-shear] };
      }
    }
    return null;
  }

  // ── Luz desigual ────────────────────────────────────────────────────────────
  // Un cartel fotografiado casi nunca está iluminado por igual: de un lado sale más claro que del
  // otro, y entonces cada tinta parece dos o tres. Se busca un plano de luz: los puntos de un mismo
  // color (misma cromaticidad, que no cambia con la luz) deberían tener la misma luminosidad, así que
  // lo que varíe dentro de cada color, de un lado a otro de la imagen, es la luz. Se ajusta ese plano
  // (en logaritmo, con pesos que ignoran lo que se sale) y solo se usa si de verdad explica la
  // variación; y quien lo llama solo lo acepta si la paleta mejora. Así no «aplana» un duotono ni una foto.
  // pts: [x, y, r, g, b] por muestra, con x e y de −0,5 a 0,5.
  function lightPlane(pts, n) {
    const groups = new Map();
    for (let i = 0; i < n; i++) {
      const o = i * 5, r = LIN[pts[o + 2]], g = LIN[pts[o + 3]], b = LIN[pts[o + 4]], sum = r + g + b;
      if (sum < 0.04 || (pts[o + 2] > 250 && pts[o + 3] > 250 && pts[o + 4] > 250)) continue;         // ni lo negro (sin color que medir) ni un reflejo quemado
      const key = (Math.min(11, (r / sum * 12) | 0) << 4) | Math.min(11, (g / sum * 12) | 0);
      let arr = groups.get(key);
      if (!arr) { arr = []; groups.set(key, arr); }
      arr.push(pts[o], pts[o + 1], Math.log(0.2126 * r + 0.7152 * g + 0.0722 * b + 1e-4));
    }
    const obs = [];
    for (const a of groups.values()) {
      const m = a.length / 3;
      if (m < 20) continue;
      let mx = 0, my = 0, ml = 0, minX = 1, maxX = -1, minY = 1, maxY = -1;
      for (let i = 0; i < a.length; i += 3) { mx += a[i]; my += a[i + 1]; ml += a[i + 2]; if (a[i] < minX) minX = a[i]; if (a[i] > maxX) maxX = a[i]; if (a[i + 1] < minY) minY = a[i + 1]; if (a[i + 1] > maxY) maxY = a[i + 1]; }
      if (maxX - minX < 0.25 && maxY - minY < 0.25) continue;      // un color que solo está en un rincón no dice nada de la luz
      mx /= m; my /= m; ml /= m;
      for (let i = 0; i < a.length; i += 3) obs.push(a[i] - mx, a[i + 1] - my, a[i + 2] - ml);
    }
    if (obs.length < 450) return null;
    let bx = 0, by = 0;
    for (let it = 0; it < 5; it++) {
      let sxx = 0, sxy = 0, syy = 0, sxl = 0, syl = 0;
      for (let i = 0; i < obs.length; i += 3) {
        const dx = obs[i], dy = obs[i + 1], dl = obs[i + 2], res = Math.abs(dl - (bx * dx + by * dy)), wt = it === 0 || res < 0.08 ? 1 : 0.08 / res;
        sxx += wt * dx * dx; sxy += wt * dx * dy; syy += wt * dy * dy; sxl += wt * dx * dl; syl += wt * dy * dl;
      }
      const det = sxx * syy - sxy * sxy;
      if (Math.abs(det) < 1e-9) return null;
      bx = (syy * sxl - sxy * syl) / det; by = (sxx * syl - sxy * sxl) / det;
    }
    let ssT = 0, ssR = 0;
    for (let i = 0; i < obs.length; i += 3) { ssT += obs[i + 2] ** 2; ssR += (obs[i + 2] - bx * obs[i] - by * obs[i + 1]) ** 2; }
    const r2 = ssT > 1e-6 ? 1 - ssR / ssT : 0;
    if (r2 < 0.65 || Math.exp(0.5 * (Math.abs(bx) + Math.abs(by))) < 1.12) return null;
    return { bx, by, r2: +r2.toFixed(2) };
  }
  // Lo que hay que multiplicar un valor (0…255) en (x, y) para deshacer esa luz.
  const lightGain = (plane, x, y) => clamp(Math.exp(-(plane.bx * x + plane.by * y) / 2.2), 0.55, 1.9);

  // ── El análisis ─────────────────────────────────────────────────────────────
  // thumb: { data, width, height } de la referencia reducida (lado mayor ≤ 256).
  // fine: { lum (Float32Array n × n, 0…1), n, span } un recorte central SIN reducir (n píxeles de lado
  //       sobre una referencia de «span» píxeles de ancho): ahí se ven la trama y la rejilla de píxel.
  // sparse: { data, n } toda la referencia muestreada SIN suavizar (un punto de cada tantos): de ahí salen
  //         la paleta (reducir suavizando mezcla las tintas e inventa colores intermedios).
  // soft: { data, n } la referencia muy reducida promediando: de ahí salen los tonos. Una trama o un
  //       tramado representan un tono continuo con puntos de dos tintas; la curva que hay que copiar es
  //       la de ese tono, no la de los puntos (que solo tiene dos valores).
  // back: { rgb, share, samples } si la referencia tiene fondo liso («samples»: cuántas de las muestras de
  //       «sparse» son del fondo). Con fondo, lo que se mide es la figura: el fondo no diluye el color
  //       ni decide si la paleta es cerrada, y en los tonos cuenta como mucho por la mitad (la cámara
  //       no se queda negra en sus tres cuartas partes porque la referencia lo fuera).
  // ── Llevar un reparto de color a otro (transporte por rebanadas, Pitié y otros, 2005) ──
  // Dos nubes de puntos en OKLab: la escena (ya con los tonos de la referencia) y la referencia. Se
  // busca cómo mover cada color de la escena para que su nube quede como la de la referencia,
  // moviendo lo menos posible: lo cálido y claro de la escena va a lo cálido y claro de la referencia,
  // lo frío a lo frío. Se hace por rebanadas: se miran las dos nubes a lo largo de una dirección, se
  // igualan sus repartos en esa dirección (como una curva de tonos), y se repite con otras direcciones
  // hasta que casan desde todas. Lo mismo que se le hace a la nube se le hace a una rejilla de 16³
  // colores, y esa rejilla es la tabla con la que el sombreador mueve cada punto de la imagen.
  const OT_M = 600, OT_N = 16, OT_KNOTS = 40, OT_SPAN = 0.32, OT_TURNS = 10, OT_JITTER = 0.012, OT_SMOOTH = 1, OT_LUMA = 0.25, OT_LUMA_NOISE = 0.01;
  // (los puestos en que se comparan los dos repartos: más juntos en los extremos, que es donde viven
  //  los brillos y las sombras pequeñas —una lámpara, un reflejo—; repartidos por igual, se los comía el vecino)
  const OT_AT = Array.from({ length: OT_KNOTS + 1 }, (_, j) => 0.5 * (1 - Math.cos(Math.PI * j / OT_KNOTS)));
  const OT_BASES = (() => {                                       // direcciones fijas (las mismas siempre: la tabla no baila)
    const list = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]]];
    let seed = 0x9e3779b9;
    const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 - 0.5; };
    while (list.length < OT_TURNS) {
      const u = [rnd(), rnd(), rnd()], v = [rnd(), rnd(), rnd()], nu = Math.hypot(u[0], u[1], u[2]);
      for (let i = 0; i < 3; i++) u[i] /= nu;
      const d = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
      for (let i = 0; i < 3; i++) v[i] -= d * u[i];
      const nv = Math.hypot(v[0], v[1], v[2]);
      if (nv < 0.2) continue;
      for (let i = 0; i < 3; i++) v[i] /= nv;
      list.push([u, v, [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]]);
    }
    return list;
  })();
  const OT_NOISE = (() => { const out = new Float32Array(2048); let seed = 77; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }; for (let i = 0; i < out.length; i++) out[i] = (rnd() + rnd() + rnd() + rnd() - 2) * 1.732; return out; })();
  // Cuánto se usa el reparto. Si en la referencia la luz decide el color (un duotono, un mapa de
  // calor), nada: cada punto toma el color medio de su nivel de luz, sea cálido o frío en la escena
  // (ahí la nube de la referencia es un hilo, y llevar una nube a un hilo no dice nada del color). Si
  // a una misma luz hay varios colores, entero.
  // «EL COLOR ES EL LOOK.» CLON copia la referencia: sus colores son lo que hay que poner. Conservar los
  // colores de la escena (una foto de muchos colores pasada por un revelado) solo vale cuando la referencia
  // enseña colores a los dos lados del gris. Si cae entera de un lado (un duotono, una foto virada, una luz
  // de gel: la media de su croma pesa tanto como su dispersión), o es toda color sobre una sola línea entre
  // dos tintas, no dice nada de cómo pasarían por ella los demás colores: se le ponen los suyos.
  // (los tipos de «grade» que dejan el croma de la escena: 1 y 7 emulsión, 8–10 dominante, 11 lente)
  const KEEPS_HUE = [1, 7, 8, 9, 10, 11];
  const ownColor = look => {
    if (look.own) return true;
    const m = look.mean ? Math.hypot(look.mean[0], look.mean[1]) : 0;
    return m >= 0.045 && m >= (look.chroma || 0);
  };
  // (al aprender, con la imagen delante: además, las dos tintas que no dependen solo de la luz)
  function ownColorOf(look, image) {
    if (look.limited || look.print) return false;                  // (las tintas cerradas ya se copian tal cual)
    if (ownColor(look)) return true;
    const lab = new Float32Array(3), stride = Math.max(1, Math.ceil(image.length / (4 * 6000)));
    let n = 0, colored = 0, sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
    for (let i = 0; i < image.length; i += 4 * stride) {
      toLab(image[i], image[i + 1], image[i + 2], lab, 0);
      if (lab[0] <= 0.12 || lab[0] >= 0.97) continue;
      const a = lab[1], b = lab[2];
      n++; if (Math.hypot(a, b) > 0.035) colored++;
      sa += a; sb += b; saa += a * a; sbb += b * b; sab += a * b;
    }
    if (n < 200 || colored < 0.9 * n) return false;
    const ma = sa / n, mb = sb / n, A = saa / n - ma * ma, B = sbb / n - mb * mb, C = sab / n - ma * mb;
    const half = (A + B) / 2, root = Math.sqrt(Math.max(0, half * half - (A * B - C * C))), major = half + root, minor = Math.max(0, half - root);
    return major > 0.04 * 0.04 && minor < 0.04 * major;            // (el eje menor, menos de la quinta parte del mayor)
  }
  // «CLONA EL REPARTO.» En una referencia de color propio —o en la que la luz decide el color: un duotono, un
  // mapa de degradado— también el reparto de la luz es el look: una referencia oscura con dos luces naranjas
  // tiene que salir oscura y con lo más claro de la escena en naranja, sea cual sea la luz de la escena. Ahí la
  // luz de la escena se lleva, puesto a puesto, al reparto de la referencia (ver «cloneCurve»); el modelo de
  // «luz tal cual» de las emulsiones dejaba la escena con su clave y el color salía claro y lavado.
  // (los tipos de «grade» que pintan según la luz: 2 rampa, 6 dos tintas. 3 emisor, 4 virado y 5 imprenta siguen con su modelo)
  // (y una referencia con aberración de lente es una FOTO tomada con un objetivo: su look es el objetivo, y la
  //  escena conserva su color y su luz, como hasta ahora)
  const BY_LIGHT = [2, 6];
  const clones = look => !look.limited && !look.print && !look.pixel && !look.transferV && !look.bandPal && !look.ca && !(look.ground && look.back)
    && (ownColor(look) ? !look.grade || KEEPS_HUE.includes(look.grade[0]) || BY_LIGHT.includes(look.grade[0])
      : look.byLight >= 0.75 && look.chroma > 0.03 && (!look.grade || BY_LIGHT.includes(look.grade[0])));
  // Los tonos de la referencia, finos: los de sus muestras de color (600 puntos sin suavizar, los mismos a los
  // que se lleva el color). Los 33 cuantiles de «cdf» salen de la referencia muy reducida: una lámpara pequeña
  // se promedia con lo que la rodea y deja de ser lo más claro.
  function cloneTones(look) {
    if (look._tones && look._tones.from === (look.ot || look.cdf)) return look._tones.q;
    let q;
    if (look.ot) { const M = look.ot.length / 6; q = new Float32Array(M); for (let i = 0; i < M; i++) q[i] = parseInt(look.ot.substr(i * 6, 2), 16) / 255; q.sort(); }
    else q = Float32Array.from(look.cdf);
    Object.defineProperty(look, '_tones', { value: { from: look.ot || look.cdf, q }, enumerable: false, configurable: true, writable: true });   // (no se guarda con el look)
    return q;
  }
  // (y si la referencia se midió como de dos tintas o de rampa por la luz, el color sale solo de la luz: el
  //  reparto de color no entra, que por él se colaba el matiz de la escena —una camisa roja, salmón en un magenta—)
  const otUse = look => (look.grade && BY_LIGHT.includes(look.grade[0]) && clones(look) ? 0 : otKeep(look));
  const otKeep = look => { const t = clamp(((look.byLight == null ? 0 : look.byLight) - 0.75) / 0.15, 0, 1); return 1 - t * t * (3 - 2 * t); };
  const otNode = i => { const t = (2 * (i + 0.5) / OT_N - 1); return OT_SPAN * t * Math.abs(t); };   // más fina cerca del gris
  // Las muestras de la referencia, ya ordenadas a lo largo de cada dirección (se hace una vez por look).
  function otTarget(look) {
    if (look._ot && look._ot.from === look.ot) return look._ot;
    const M = look.ot.length / 6, pts = new Float32Array(M * 3);
    for (let i = 0; i < M; i++) { pts[i * 3] = parseInt(look.ot.substr(i * 6, 2), 16) / 255; pts[i * 3 + 1] = parseInt(look.ot.substr(i * 6 + 2, 2), 16) / 255 - 0.5; pts[i * 3 + 2] = parseInt(look.ot.substr(i * 6 + 4, 2), 16) / 255 - 0.5; }
    const knots = [];
    for (const basis of OT_BASES) for (const e of basis) {
      const line = new Float32Array(M);
      for (let i = 0; i < M; i++) line[i] = pts[i * 3] * e[0] + pts[i * 3 + 1] * e[1] + pts[i * 3 + 2] * e[2];
      line.sort();
      const k = new Float32Array(OT_KNOTS + 1);
      for (let j = 0; j <= OT_KNOTS; j++) k[j] = line[Math.round(OT_AT[j] * (M - 1))];
      knots.push(k);
    }
    Object.defineProperty(look, '_ot', { value: { from: look.ot, knots }, enumerable: false, configurable: true, writable: true });   // (no se guarda con el look)
    return look._ot;
  }
  // scene: Float32Array de (luz ya con la curva del look, a, b) por muestra. Devuelve la tabla: por
  // cada nudo de la rejilla (16 de luz × 16 × 16 de color), cuánto se mueven su a y su b.
  const otWork = { grid: null, line: null, from: new Float32Array(OT_KNOTS + 1) };
  function transport(look, scene, count) {
    const target = otTarget(look), G3 = OT_N * OT_N * OT_N, X = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) { X[i * 3] = scene[i * 3]; X[i * 3 + 1] = scene[i * 3 + 1] + OT_JITTER * OT_NOISE[(i * 2) & 2047]; X[i * 3 + 2] = scene[i * 3 + 2] + OT_JITTER * OT_NOISE[(i * 2 + 1) & 2047]; }
    if (!otWork.grid) { otWork.grid = new Float32Array(G3 * 3); otWork.home = new Float32Array(G3 * 3); for (let z = 0, o = 0; z < OT_N; z++) for (let y = 0; y < OT_N; y++) for (let x = 0; x < OT_N; x++, o += 3) { otWork.home[o] = z / (OT_N - 1); otWork.home[o + 1] = otNode(x); otWork.home[o + 2] = otNode(y); } }
    const grid = otWork.grid, from = otWork.from, line = otWork.line && otWork.line.length === count ? otWork.line : (otWork.line = new Float32Array(count));
    grid.set(otWork.home);
    // (v, a lo largo de «e»: de su puesto en la escena al valor que ocupa ese puesto en la referencia)
    const shift = (v, to) => {
      if (v <= from[0]) return to[0] - from[0];
      if (v >= from[OT_KNOTS]) return to[OT_KNOTS] - from[OT_KNOTS];
      let lo = 0, hi = OT_KNOTS;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (from[mid] <= v) lo = mid; else hi = mid; }
      const span = from[hi] - from[lo], t = span > 1e-7 ? (v - from[lo]) / span : 0.5;
      return to[lo] + (to[hi] - to[lo]) * t - v;
    };
    for (let turn = 0; turn < OT_TURNS; turn++) for (let axis = 0; axis < 3; axis++) {
      const e = OT_BASES[turn][axis], to = target.knots[turn * 3 + axis];
      for (let i = 0; i < count; i++) line[i] = X[i * 3] * e[0] + X[i * 3 + 1] * e[1] + X[i * 3 + 2] * e[2];
      const sorted = line.slice().sort();
      for (let j = 0; j <= OT_KNOTS; j++) from[j] = sorted[Math.round(OT_AT[j] * (count - 1))];
      for (let i = 0; i < count; i++) { const d = shift(line[i], to); X[i * 3] += d * e[0]; X[i * 3 + 1] += d * e[1]; X[i * 3 + 2] += d * e[2]; }
      for (let o = 0; o < G3 * 3; o += 3) { const d = shift(grid[o] * e[0] + grid[o + 1] * e[1] + grid[o + 2] * e[2], to); grid[o] += d * e[0]; grid[o + 1] += d * e[1]; grid[o + 2] += d * e[2]; }
    }
    let out = new Float32Array(G3 * 3);
    for (let i = 0; i < G3; i++) { out[i * 3] = grid[i * 3 + 1] - otWork.home[i * 3 + 1]; out[i * 3 + 1] = grid[i * 3 + 2] - otWork.home[i * 3 + 2]; out[i * 3 + 2] = grid[i * 3] - otWork.home[i * 3]; }
    // La luz también se mueve, pero solo lo que depende del COLOR: un cielo que la referencia tiene más
    // oscuro que el resto de lo que está a su misma luz, una piel más clara. Lo que la luz se mueve por
    // igual en todo un nivel ya lo hace la curva de tonos (con sus topes, para que la imagen no salte):
    // eso se le quita, nivel a nivel —la mediana de lo que se mueven los nudos donde hay escena, sin
    // pesar por cuánta escena tienen: un cielo que ocupa media imagen no decide él solo el nivel—.
    if (OT_LUMA) {
      const used = new Uint8Array(G3), node = a => { const t = clamp(a / OT_SPAN, -1, 1), w = 0.5 + 0.5 * Math.sign(t) * Math.sqrt(Math.abs(t)); return clamp(Math.round(w * OT_N - 0.5), 0, OT_N - 1); };
      for (let i = 0; i < count; i++) used[(clamp(Math.round(scene[i * 3] * (OT_N - 1)), 0, OT_N - 1) * OT_N + node(scene[i * 3 + 2])) * OT_N + node(scene[i * 3 + 1])] = 1;
      const level = new Float32Array(OT_N).fill(NaN);
      for (let z = 0; z < OT_N; z++) { const list = []; for (let i = z * OT_N * OT_N; i < (z + 1) * OT_N * OT_N; i++) if (used[i]) list.push(out[i * 3 + 2]); if (list.length) { list.sort((p, q) => p - q); level[z] = list[list.length >> 1]; } }
      for (let z = 0; z < OT_N; z++) if (isNaN(level[z])) { let lo = z - 1, hi = z + 1; while (lo >= 0 && isNaN(level[lo])) lo--; while (hi < OT_N && isNaN(level[hi])) hi++; level[z] = lo >= 0 ? (hi < OT_N ? level[lo] + (level[hi] - level[lo]) * (z - lo) / (hi - lo) : level[lo]) : hi < OT_N ? level[hi] : 0; }
      // (y lo que se mueve muy poco se toma por ruido de las rebanadas —se igualan con pocos puntos— y no se mueve)
      // Y no se deja nudo a nudo: se resume en cuánto se mueve la luz según el MATIZ (doce sectores, con
      // lo que da cada nudo donde hay escena, pesado por cuánto color tiene) y solo en los colores con
      // color —en un gris el matiz no dice nada, y lo que la luz se moviera ahí sería lo que la escena
      // tiene de distinto a la referencia, una pared gris frente a un cielo—. Así la luz no se pega al
      // ruido de las rebanadas, y quien recibe el look por un enlace (con 200 muestras y no 600) llega a la
      // misma tabla.
      const SECT = 12, sum = new Float64Array(SECT), wsum = new Float64Array(SECT), sector = i => (Math.atan2(otWork.home[i * 3 + 2], otWork.home[i * 3 + 1]) / (2 * Math.PI) + 1) % 1 * SECT;
      const colorful = i => { const t = clamp((Math.hypot(otWork.home[i * 3 + 1], otWork.home[i * 3 + 2]) - 0.03) / 0.05, 0, 1); return t * t * (3 - 2 * t); };
      for (let i = 0; i < G3; i++) {
        if (!used[i]) continue;
        const wt = colorful(i);
        if (wt <= 0) continue;
        const at = sector(i) - 0.5, k0 = Math.floor(at), f = at - k0, d = out[i * 3 + 2] - level[Math.floor(i / (OT_N * OT_N))];
        for (const [k, q] of [[k0, 1 - f], [k0 + 1, f]]) { const j = (k % SECT + SECT) % SECT; sum[j] += q * wt * d; wsum[j] += q * wt; }
      }
      const byHue = Float64Array.from(sum, (v, k) => (wsum[k] > 0.5 ? v / wsum[k] : 0));
      for (let i = 0; i < G3; i++) {
        const at = sector(i) - 0.5, k0 = Math.floor(at), f = at - k0, d = byHue[(k0 % SECT + SECT) % SECT] * (1 - f) + byHue[((k0 + 1) % SECT + SECT) % SECT] * f;
        out[i * 3 + 2] = clamp(Math.sign(d) * Math.max(0, Math.abs(d) - OT_LUMA_NOISE), -OT_LUMA, OT_LUMA) * colorful(i);
      }
    } else for (let i = 0; i < G3; i++) out[i * 3 + 2] = 0;
    // La tabla se alisa (cada nudo con sus vecinos, en las tres direcciones): las rebanadas se igualan
    // con pocos puntos, y sin alisar dos colores casi iguales de la escena podían irse a tintes
    // distintos —bandas de color en un degradado oscuro—.
    for (let pass = 0; pass < OT_SMOOTH; pass++) for (const stride of [1, OT_N, OT_N * OT_N]) {
      const next = new Float32Array(G3 * 3);
      for (let i = 0; i < G3; i++) {
        const at = Math.floor(i / stride) % OT_N, lo = at > 0 ? i - stride : i, hi = at < OT_N - 1 ? i + stride : i;
        for (let c = 0; c < 3; c++) next[i * 3 + c] = 0.25 * out[lo * 3 + c] + 0.5 * out[i * 3 + c] + 0.25 * out[hi * 3 + c];
      }
      out = next;
    }
    return out;
  }
  // ── Suavidad y resplandor: lo que le pasa a la luz, no al color ──
  // Desenfoque gaussiano de un plano (tres pasadas de caja), en el sitio.
  function blurPlane(plane, w, h, sigma) {
    if (sigma < 0.3) return plane;
    const r = Math.max(1, Math.round(Math.sqrt(sigma * sigma * 4 + 1) / 2 - 0.5)), tmp = new Float32Array(w * h), k = 1 / (2 * r + 1);
    for (let pass = 0; pass < 3; pass++) {
      for (let y = 0; y < h; y++) { let sum = 0; const o = y * w; for (let x = -r; x <= r; x++) sum += plane[o + clamp(x, 0, w - 1)]; for (let x = 0; x < w; x++) { tmp[o + x] = sum * k; sum += plane[o + Math.min(w - 1, x + r + 1)] - plane[o + Math.max(0, x - r)]; } }
      for (let x = 0; x < w; x++) { let sum = 0; for (let y = -r; y <= r; y++) sum += tmp[clamp(y, 0, h - 1) * w + x]; for (let y = 0; y < h; y++) { plane[y * w + x] = sum * k; sum += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x]; } }
    }
    return plane;
  }
  // ¿Qué tan suave es la referencia? En sus bordes más marcados se compara el salto de luz visto de
  // cerca (dos cajas de 2 puntos, una a cada lado) con el salto visto de lejos (cajas de 8): en un
  // borde nítido son iguales; en uno desenfocado, de cerca apenas hay salto. El cociente dice el
  // ancho del desenfoque (y el grano no lo engaña: se promedia dentro de las cajas). Devuelve la
  // desviación del desenfoque en fracción del ancho, o 0 si la imagen es nítida.
  const SOFT_F = u => 2 * (0.5 * (1 + erf(u / Math.SQRT2)) + (Math.exp(-u * u / 2) - 1) * 0.3989423 / u - 0.5);
  function erf(x) { const t = 1 / (1 + 0.3275911 * Math.abs(x)), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x < 0 ? -y : y; }
  // out (opcional): ahí deja { clarity: { gain, size } } si los bordes, en vez de suaves, salen REFORZADOS
  // (ver «clarityFit»).
  function softOf(L, w, h, out, quantile) {
    if (w < 48 || h < 48) return 0;
    const W1 = w + 1, sat = new Float64Array(W1 * (h + 1));
    for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += L[y * w + x]; sat[(y + 1) * W1 + x + 1] = sat[y * W1 + x + 1] + row; } }
    const box = (x0, y0, x1, y1) => (sat[y1 * W1 + x1] - sat[y0 * W1 + x1] - sat[y1 * W1 + x0] + sat[y0 * W1 + x0]) / ((x1 - x0) * (y1 - y0));
    // el salto entre dos cajas de lado s pegadas en (x, y), en horizontal (dir 0) o vertical (dir 1)
    const jump = (x, y, s, dir) => (dir ? box(x - (s >> 1), y, x + (s >> 1), y + s) - box(x - (s >> 1), y - s, x + (s >> 1), y) : box(x, y - (s >> 1), x + s, y + (s >> 1)) - box(x - s, y - (s >> 1), x, y + (s >> 1)));
    const far = [];
    for (let dir = 0; dir < 2; dir++) for (let y = 12; y < h - 12; y += 2) for (let x = 12; x < w - 12; x += 2) { const d = Math.abs(jump(x, y, 8, dir)); if (d >= 0.08) far.push([d, x, y, dir]); }
    if (far.length < 40) return 0;
    far.sort((p, q) => q[0] - p[0]);
    // (el grano también da saltos de cerca: se mide en las zonas lisas —donde de lejos no hay salto— y se descuenta)
    const calm = [];
    for (let y = 12; y < h - 12; y += 3) for (let x = 12; x < w - 12; x += 3) if (Math.abs(jump(x, y, 8, 0)) < 0.02 && Math.abs(jump(x, y, 8, 1)) < 0.02) calm.push(Math.abs(jump(x, y, 2, 0)));
    calm.sort((p, q) => p - q);
    const noise = calm.length > 20 ? calm[calm.length >> 1] / 0.6745 : 0;
    const top = far.slice(0, Math.max(40, Math.round(far.length * 0.25))), ratios = [], mid = [], big = [];
    for (const [, x, y, dir] of top) {
      let near = 0, wide = 0, four = 0, broad = 0;
      for (let k = -3; k <= 3; k++) { const xx = dir ? x : x + k, yy = dir ? y + k : y; near = Math.max(near, Math.abs(jump(xx, yy, 2, dir))); wide = Math.max(wide, Math.abs(jump(xx, yy, 8, dir))); four = Math.max(four, Math.abs(jump(xx, yy, 4, dir))); }
      const r = Math.sqrt(Math.max(0, near * near - 4 * noise * noise)) / wide;
      ratios.push(r);
      // (y a 4 y a 16: con eso se sabe de qué ancho es el refuerzo; a 16 hace falta margen)
      if (x >= 22 && y >= 22 && x < w - 22 && y < h - 22) { for (let k = -4; k <= 4; k++) { const xx = dir ? x : x + k, yy = dir ? y + k : y; broad = Math.max(broad, Math.abs(jump(xx, yy, 16, dir))); } mid.push([r, four / wide, broad / wide]); }
    }
    ratios.sort((p, q) => p - q);
    // (los bordes más nítidos de la imagen son los que dicen su nitidez: la parte alta del cociente)
    const r = ratios[Math.floor(ratios.length * (quantile ?? (noise > 0.01 ? 0.6 : 0.75)))];
    if (out && ratios[ratios.length >> 1] > CLARITY_FROM && mid.length >= 30) {
      const med = k => { const v = mid.map(e => e[k]).sort((p, q) => p - q); return v[v.length >> 1]; };
      const c = clarityFit(med(0), med(1));
      if (c) out.clarity = { gain: c.gain, size: +(c.sigma / w).toFixed(4) };
    }
    let sigma = 0.3;
    while (sigma < 8 && SOFT_F(2 / sigma) / SOFT_F(8 / sigma) > r) sigma *= 1.06;
    return sigma >= SOFT_MIN ? +(Math.min(sigma, 6) / w).toFixed(4) : 0;
  }
  // Contraste local («claridad», acutancia): a la luz se le suma «gain» veces su diferencia con la luz
  // emborronada a «sigma». Es lo contrario de la suavidad: en un borde reforzado, el salto visto de cerca
  // es MAYOR que el visto de lejos. Un borde de verdad nunca es un escalón perfecto (la reducción ya lo
  // suaviza medio punto), así que el salto entre cajas de lado s es F(s / ½) + gain · (F(s / ½) −
  // F(s / √(¼ + sigma²))), con F la de la suavidad; con el de 2 y el de 4 puntos (frente al de 8) se busca
  // el par que mejor los da. (El de 16 no sirve: a esa distancia ya hay otras cosas de la imagen.)
  const CLARITY_FROM = 1.06, EDGE_SOFT = 0.5;
  function clarityFit(r2, r4) {
    let best = null;
    const j = (s, gain, sigma) => SOFT_F(s / EDGE_SOFT) + gain * (SOFT_F(s / EDGE_SOFT) - SOFT_F(s / Math.hypot(EDGE_SOFT, sigma)));
    for (let sigma = 0.8; sigma < 12; sigma *= 1.04) for (let gain = 0.025; gain <= 3; gain += 0.025) {
      const j8 = j(8, gain, sigma), e = (j(2, gain, sigma) / j8 - r2) ** 2 + (j(4, gain, sigma) / j8 - r4) ** 2;
      if (!best || e < best.e) best = { e, sigma, gain };
    }
    return best && best.gain >= 0.15 && best.e < 0.002 ? { gain: +best.gain.toFixed(2), sigma: best.sigma } : null;
  }
  // ¿Tiene resplandor? Sobre fondo oscuro, lo que brilla derrama luz a su alrededor. Se prueba el
  // modelo que luego pinta la cámara —imagen + cantidad × (lo que brilla, emborronado)— con varios
  // anchos: en los puntos oscuros que rodean a lo que brilla, la luz que hay dividida entre la que
  // el modelo pondría debe dar lo mismo cerca que lejos (esa es la cantidad). Una figura nítida sin
  // resplandor da cero (alrededor está negro); una mancha desenfocada da un cociente que cambia con
  // la distancia. Devuelve la cantidad, el ancho (fracción del ancho de la imagen) y la referencia
  // SIN su resplandor («bare»), que es de la que se miden los tonos y el color.
  const GLOW_FROM = 0.1, GLOW_SIZES = [0.012, 0.015, 0.019, 0.024, 0.03, 0.038, 0.048, 0.06], SOFT_MIN = 1.5;
  const GLOW_FROMS = [0.2, 0.3, 0.42, 0.6];                       // (sin fondo oscuro: a qué luz empieza a derramar, en luz lineal)
  // Los cuatro tramos de luz del grano (0–0,15, 0,15–0,45, 0,45–0,75 y 0,75–1, en la luz de OKLab).
  const GRAIN_TONE = L => (L < 0.15 ? 0 : L < 0.45 ? 1 : L < 0.75 ? 2 : 3);
  // «Grano por octavas.» GRAIN_SEES[k][j]: lo que el residuo medido a la escala k (1, 2, 4 y 8 puntos) ve de
  // una capa de grano de tamaño j dibujada con peso 1 (medido con el propio sombreador, a un punto de la
  // referencia por punto de la salida). Las capas son independientes: suman en energía. De las cuatro medidas
  // de la referencia salen los cuatro pesos (mínimos cuadrados sin negativos, por pasos).
  const GRAIN_SEES = [[1.0303, 0.7339, 0.3454, 0.1219], [0.5152, 0.6906, 0.5942, 0.3125], [0.2589, 0.4288, 0.6462, 0.5844], [0.1294, 0.233, 0.4172, 0.6569]], GRAIN_COLOR_SEES = 0.6915;
  // (las dos medidas gruesas pesan menos: ahí el residuo ya no es solo grano —la imagen misma ondula—, y un
  //  grumo de más se ve mucho peor que uno de menos)
  const GRAIN_TRUST = [1, 1, 0.5, 0.25];
  function grainWeights(sd) {
    const A = [0, 0, 0, 0], P = sd.map(v => v * v), M2 = GRAIN_SEES.map(r => r.map(v => v * v));
    for (let it = 0; it < 400; it++) for (let j = 0; j < 4; j++) {
      let num = 0, den = 0;
      for (let k = 0; k < 4; k++) { let rest = P[k]; for (let i = 0; i < 4; i++) if (i !== j) rest -= M2[k][i] * A[i]; const t = GRAIN_TRUST[k] / (P[k] * P[k] + 1e-12); num += M2[k][j] * rest * t; den += M2[k][j] * M2[k][j] * t; }
      A[j] = den > 0 ? Math.max(0, num / den) : 0;
    }
    return A.map(v => Math.sqrt(v));
  }
  // (un look sin «oct» —los de antes, o los que llegan por un pase— sigue con el grano de una sola capa)
  // Lo que las capas dejan sin explicar del residuo medido (0 = lo clavan), con el mismo peso por escala.
  // (un grumo suave de dos puntos y medio cae entre dos capas: 0,115 de resto, y con ellas salía más grueso que el suyo)
  const GRAIN_MISS = 0.1;
  // El reparto de un grano de película fino (la media de varias fotos de película a 960 puntos de ancho), para
  // la referencia que llegó reescalada; y cuánta escala fina le queda a una así frente a su escala más fuerte.
  const GRAIN_TYPICAL = [1, 1.187, 0.193, 0.204], GRAIN_TYPICAL_FINE = 960, GRAIN_RESAMPLED = 0.4, GRAIN_RESAMPLED_GAIN = 2;
  function grainMiss(sd, A) {
    let e = 0, w = 0;
    for (let k = 0; k < 4; k++) { let p = 0; for (let j = 0; j < 4; j++) p += (GRAIN_SEES[k][j] * A[j]) ** 2; e += GRAIN_TRUST[k] * (Math.sqrt(p) / Math.max(1e-6, sd[k]) - 1) ** 2; w += GRAIN_TRUST[k]; }
    return Math.sqrt(e / w);
  }
  function grainOctaves(look) {
    const g = look.grain;
    if (!g || !(g.amount > 0) || !Array.isArray(g.oct) || g.oct.length !== 4 || !(g.fine > 0) || look.limited || look.pixel || (look.screen && look.screen.type !== 'none')) return null;
    // (los pesos van relativos a la cantidad con que se midieron: si el ajuste baja la cantidad, bajan con ella)
    const k = g.amount / (g.was || g.amount);
    return { a: g.oct.map(v => v * k), fine: g.fine, color: (g.color || 0) * k };
  }
  // (lo que brilla: lo que pasa de «from» de luz, entrando poco a poco hasta el doble)
  const glowSource = (R, G, B, n, from) => { const out = [new Float32Array(n), new Float32Array(n), new Float32Array(n)]; for (let i = 0; i < n; i++) { const y = 0.2126 * R[i] + 0.7152 * G[i] + 0.0722 * B[i], t = clamp((y - from) / from, 0, 1), k = t * t * (3 - 2 * t); out[0][i] = R[i] * k; out[1][i] = G[i] * k; out[2][i] = B[i] * k; } return out; };
  // En una escena sin fondo oscuro (de día, un interior) no hay «lo que rodea está negro»: alrededor de
  // lo que brilla hay imagen, y no se sabe cuánta luz es suya. Pero esa imagen cambia a su manera y el
  // halo a la suya —siempre igual: más cerca de lo que brilla, más luz, con la forma del emborronado—.
  // Así que se mira en ventanas pequeñas (unos tres anchos de halo): dentro de cada una lo de detrás
  // es casi parejo, y lo que suba la luz al acercarse a lo que brilla, en proporción al halo que el
  // modelo pondría, es resplandor. La cantidad es la mediana de lo que da cada ventana, pesada por lo
  // que el halo cambia dentro de ella; si las ventanas no se ponen de acuerdo, no hay resplandor
  // (es la imagen, no la luz). Se busca a media resolución: a qué luz empieza a derramar (from) y con
  // qué ancho. Devuelve { amount, size, from, spread } o null.
  function glowLit(Y, w, h, top, softSigma) {
    const w2 = w >> 1, h2 = h >> 1, n2 = w2 * h2, y2 = new Float32Array(n2);
    for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) { const i = 2 * y * w + 2 * x; y2[y * w2 + x] = (Y[i] + Y[i + 1] + Y[i + w] + Y[i + w + 1]) / 4; }
    let best = null;
    for (const from of GLOW_FROMS) {
      if (from > 0.7 * top) continue;
      const S = new Float32Array(n2);
      let src = 0;
      for (let i = 0; i < n2; i++) { const t = clamp((y2[i] - from) / from, 0, 1); S[i] = y2[i] * t * t * (3 - 2 * t); if (t > 0.5) src++; }
      if (src < n2 * 0.002 || src > n2 * 0.4) continue;            // nada que brille, o brilla media imagen (eso es luz de la escena)
      for (const size of GLOW_SIZES) {
        if (softSigma && size < softSigma * 2.2) continue;
        const m = glowWindows(y2, blurPlane(S.slice(), w2, h2, size * w2), w2, h2, from, Math.max(5, Math.round(3 * size * w2)));
        if (m && (!best || m.score > best.score)) best = { ...m, size, from };
      }
    }
    // (más exigente que con fondo oscuro: aquí lo de detrás también cambia, y un degradado de la imagen, un
    //  borde desenfocado o los filos de color de una lente también suben la luz junto a lo que brilla. Un
    //  halo de verdad explica casi todo lo que cambia la luz en sus ventanas, y en todas por igual)
    if (!best || best.amount < 0.15 || best.amount > 3 || best.spread > 0.35 || best.gain < 0.6) return null;
    return best;
  }
  // La pendiente luz ~ halo en cada ventana de lado «side» (solo en los puntos que no brillan), y lo
  // que el halo explica de lo que varía la luz dentro de las ventanas.
  function glowWindows(V, H, w, h, from, side) {
    const list = [];
    let hmax = 0;
    for (let i = 0; i < V.length; i++) if (H[i] > hmax) hmax = H[i];
    if (hmax < 1e-4) return null;
    let varAll = 0, varLeft = 0;
    for (let y0 = 0; y0 + side <= h; y0 += side) for (let x0 = 0; x0 + side <= w; x0 += side) {
      let c = 0, sh = 0, sv = 0, shh = 0, shv = 0, svv = 0;
      for (let y = y0; y < y0 + side; y++) for (let x = x0; x < x0 + side; x++) {
        const i = y * w + x;
        if (V[i] >= from * 0.5 || H[i] < 0.03 * hmax) continue;
        c++; sh += H[i]; sv += V[i]; shh += H[i] * H[i]; shv += H[i] * V[i]; svv += V[i] * V[i];
      }
      if (c < side * side * 0.3) continue;
      const vh = shh / c - (sh / c) ** 2, vv = svv / c - (sv / c) ** 2;
      if (vh < 1e-7) continue;
      const slope = (shv / c - (sh / c) * (sv / c)) / vh, wt = vh * c;
      list.push([slope, wt]);
      varAll += vv * c; varLeft += Math.max(0, vv - slope * slope * vh) * c;
    }
    if (list.length < 4) return null;
    list.sort((p, q) => p[0] - q[0]);
    let total = 0;
    for (const e of list) total += e[1];
    const at = q => { let acc = 0; for (const e of list) { acc += e[1]; if (acc >= q * total) return e[0]; } return list[list.length - 1][0]; };
    const amount = at(0.5), spread = (at(0.75) - at(0.25)) / Math.max(Math.abs(amount), 1e-3), gain = varAll > 1e-9 ? 1 - varLeft / varAll : 0;
    return { amount, spread, gain, score: gain - 0.5 * spread };
  }
  // La halación tiene color aunque lo que brille sea blanco (en una película, roja): con el ancho y el
  // umbral ya elegidos, la cantidad se mide en cada canal por separado. tint: lo que cada canal lleva
  // frente a la cantidad en luz (de media, pesando como la luz, 1). Null si los tres casi coinciden.
  function glowTint(planes, Yfull, wf, hf, best) {
    // (a media resolución, como la búsqueda: sobra para tres números)
    const w = wf >> 1, h = hf >> 1, n = w * h, half = P => { const o = new Float32Array(n); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = 2 * y * wf + 2 * x; o[y * w + x] = (P[i] + P[i + 1] + P[i + wf] + P[i + wf + 1]) / 4; } return o; };
    const Y = half(Yfull), k = new Float32Array(n), out = [];
    for (let i = 0; i < n; i++) { const t = clamp((Y[i] - best.from) / best.from, 0, 1); k[i] = t * t * (3 - 2 * t); }
    for (const full of planes) {
      const P = half(full), H = blurPlane(Float32Array.from(P, (v, i) => v * k[i]), w, h, best.size * w);
      // (cada canal con su propia barrera: un punto que no brilla en luz puede tener un canal alto)
      const m = glowWindows(Float32Array.from(P, (v, i) => (Y[i] < best.from ? v : 1e3)), H, w, h, 1e2, Math.max(5, Math.round(3 * best.size * w)));
      out.push(m ? Math.max(0, m.amount) : best.amount);
    }
    const mean = 0.2126 * out[0] + 0.7152 * out[1] + 0.0722 * out[2];
    if (mean < 1e-3) return null;
    const tint = out.map(v => v / mean);
    return tint.some(v => Math.abs(v - 1) > 0.2) ? tint.map(v => +clamp(v, 0, 4).toFixed(2)) : null;
  }
  function glowOf(data, w, h, softSigma) {
    const n = w * h, R = new Float32Array(n), Gc = new Float32Array(n), B = new Float32Array(n), Y = new Float32Array(n);
    for (let i = 0; i < n; i++) { R[i] = LIN[data[i * 4]]; Gc[i] = LIN[data[i * 4 + 1]]; B[i] = LIN[data[i * 4 + 2]]; Y[i] = 0.2126 * R[i] + 0.7152 * Gc[i] + 0.0722 * B[i]; }
    const sorted = Y.slice().sort(), top = sorted[Math.floor(0.995 * (n - 1))], ground = sorted[Math.floor(0.05 * (n - 1))];
    if (top < 0.2) return null;                                       // sin nada que brille
    const luma = planes => { const out = new Float32Array(n); for (let i = 0; i < n; i++) out[i] = 0.2126 * planes[0][i] + 0.7152 * planes[1][i] + 0.0722 * planes[2][i]; return out; };
    const measure = (source, size) => {
      const H = blurPlane(luma(source), w, h, size * w), ratios = [];
      for (let i = 0; i < n; i++) if (Y[i] < GLOW_FROM && H[i] > 0.02 * top) ratios.push((Y[i] - ground) / H[i]);
      if (ratios.length < n * 0.015) return null;
      ratios.sort((p, q) => p - q);
      const at = q => ratios[Math.floor(q * (ratios.length - 1))], amount = at(0.25);
      return { amount, size, spread: (at(0.45) - at(0.1)) / Math.max(amount, 1e-3) };
    };
    // Con oscuro alrededor (un neón, una figura sobre negro): la luz de los puntos oscuros que rodean a
    // lo que brilla, dividida entre la que el modelo pondría. Sin él: por ventanas (glowLit).
    let best = null, from = GLOW_FROM, dark = sorted[Math.floor(0.25 * (n - 1))] <= 0.02;
    if (dark) {
      const source = glowSource(R, Gc, B, n, from);
      for (const size of GLOW_SIZES) {
        if (softSigma && size < softSigma * 2.2) continue;            // (un borde desenfocado no es resplandor)
        const m = measure(source, size);
        if (m && (!best || m.spread < best.spread)) best = m;
      }
      if (best && (best.amount < 0.08 || best.amount > 3 || best.spread > 0.6)) best = null;
      if (best) best.from = from;
    }
    // (y si con fondo oscuro no casa —lo que brilla está sobre una parte clara de la imagen—, por ventanas)
    if (!best) { dark = false; best = glowLit(Y, w, h, top, softSigma); if (best) from = best.from; }
    if (!best) return null;
    const tint = glowTint([R, Gc, B], Y, w, h, best) || [1, 1, 1];
    // Quitarlo: imagen − cantidad × halo. Lo que brilla se midió con el resplandor puesto, así que se
    // repite una vez con la imagen ya limpia.
    let source = glowSource(R, Gc, B, n, from), halo = null;
    const gain = c => best.amount * tint[c];
    for (let pass = 0; pass < 2; pass++) {
      halo = source.map(plane => blurPlane(plane.slice(), w, h, best.size * w));
      if (pass === 0) {
        source = glowSource(R.map((v, i) => Math.max(0, v - gain(0) * halo[0][i])), Gc.map((v, i) => Math.max(0, v - gain(1) * halo[1][i])), B.map((v, i) => Math.max(0, v - gain(2) * halo[2][i])), n, from);
        if (dark) { const again = measure(source, best.size); if (again && again.amount > 0) best.amount = again.amount; }
      }
    }
    const enc = v => Math.round(255 * Math.pow(clamp(v, 0, 1), 1 / 2.2)), bare = new Uint8ClampedArray(data);
    for (let i = 0; i < n; i++) {
      // (donde casi toda la luz era resplandor, lo que queda al quitarlo es el error de la medida, no
      //  imagen: ese punto era fondo)
      const g = 0.2126 * gain(0) * halo[0][i] + 0.7152 * gain(1) * halo[1][i] + 0.0722 * gain(2) * halo[2][i], left = Y[i] - g, k = left < 0.3 * g ? ground / Math.max(Y[i] - g, 1e-6) : 1, cut = left < 0.3 * g && left <= 0 ? 0 : k;
      bare[i * 4] = enc((R[i] - gain(0) * halo[0][i]) * cut); bare[i * 4 + 1] = enc((Gc[i] - gain(1) * halo[1][i]) * cut); bare[i * 4 + 2] = enc((B[i] - gain(2) * halo[2][i]) * cut);
    }
    const out = {
      amount: +best.amount.toFixed(3), size: best.size, spread: +best.spread.toFixed(2), bare,
      // (lo que el resplandor le suma, en luz lineal, a un punto cualquiera de la referencia: x, y de 0 a 1)
      at: (x, y) => { const i = clamp(Math.floor(y * h), 0, h - 1) * w + clamp(Math.floor(x * w), 0, w - 1); return [gain(0) * halo[0][i], gain(1) * halo[1][i], gain(2) * halo[2][i]]; },
    };
    if (from !== GLOW_FROM) out.from = from;
    if (tint[0] !== 1 || tint[1] !== 1 || tint[2] !== 1) out.tint = tint;
    return out;
  }
  const hex2 = v => (256 + Math.round(clamp(v + 0.5, 0, 1) * 255)).toString(16).slice(1);
  // mid: la referencia a media reducción (unos 128 puntos de lado), para los tonos de una imagen de
  // color continuo sin trama.
  const FINE = { lum: null, grid: null, pow: null, res: null, color: 0 };
  function analyze(thumb, fine, sparse, soft, back, mid) {
    const n = thumb.width * thumb.height, lab = labImage(thumb.data, n);
    const sn2 = sparse ? sparse.n : n, slab = sparse ? labImage(sparse.data, sn2) : lab;
    const pal = palette(slab, sn2);
    const behind = back ? (data, i) => Math.abs(data[i] - back.rgb[0]) + Math.abs(data[i + 1] - back.rgb[1]) + Math.abs(data[i + 2] - back.rgb[2]) <= 36 : () => false;
    // (las muestras del fondo casan con su tinta sin error: el error que cuenta es el de la figura)
    if (back && back.samples && back.samples < sn2) pal.error *= sn2 / (sn2 - back.samples);
    // (y las partes de cada tinta vuelven a ser las de verdad: el fondo entró con menos muestras de las suyas)
    if (back && back.samples && pal.colors.length > 1) {
      const g = new Float32Array(3); toLab(back.rgb[0], back.rgb[1], back.rgb[2], g, 0);
      let at = 0, bd = 1e9;
      pal.colors.forEach((c, k) => { const d = Math.hypot(c[0] - g[0], c[1] - g[1], c[2] - g[2]); if (d < bd) { bd = d; at = k; } });
      const rest = 1 - pal.shares[at];
      if (bd < 0.12 && rest > 1e-6) pal.shares = pal.shares.map((w, k) => (k === at ? back.share : w * (1 - back.share) / rest));
    }
    // ¿Paleta cerrada? Pocas tintas y la imagen pegada a ellas. «Pegada» se mide contra lo que separa
    // a las tintas entre sí: una foto de poco contraste también se queda en tres o cuatro centros y con
    // poco error absoluto, pero sus centros están casi tan cerca unos de otros como los puntos de ellos.
    const K = pal.colors.length;
    let gap = 1e9;
    for (let i = 0; i < K; i++) for (let j = i + 1; j < K; j++) gap = Math.min(gap, Math.hypot(pal.colors[i][0] - pal.colors[j][0], pal.colors[i][1] - pal.colors[j][1], pal.colors[i][2] - pal.colors[j][2]));
    const limited = K <= 6 && pal.error < 0.04 && pal.error < 0.2 * gap;

    // Tonos: los cuantiles de la luz de la referencia.
    const Ls = new Float32Array(n);
    for (let i = 0; i < n; i++) Ls[i] = lab[i * 3];
    const tones = from => {
      let tn = from ? from.n : sn2;
      const tlab = from ? labImage(from.data, tn) : slab;
      let sorted = new Float32Array(tn), fig = null;
      if (back && from) {
        const own = [], rest = [];
        for (let i = 0; i < tn; i++) (behind(from.data, i * 4) ? rest : own).push(tlab[i * 3]);
        const room = Math.min(rest.length, own.length);                     // el fondo: como mucho la mitad de los tonos
        if (own.length >= 16) {
          sorted = Float32Array.from(own.concat(rest.slice(0, room))); tn = sorted.length;
          // (y los tonos de la figura sola, para cuando la cámara sabe qué es figura: tecla FIGURA)
          const mine = Float32Array.from(own).sort();
          fig = []; for (let i = 0; i <= 32; i++) fig.push(+mine[Math.min(mine.length - 1, Math.round(i / 32 * (mine.length - 1)))].toFixed(4));
        }
        else for (let i = 0; i < tn; i++) sorted[i] = tlab[i * 3];
      } else for (let i = 0; i < tn; i++) sorted[i] = tlab[i * 3];
      sorted.sort();
      const cdf = [];
      for (let i = 0; i <= 32; i++) cdf.push(+sorted[Math.min(tn - 1, Math.round(i / 32 * (tn - 1)))].toFixed(4));
      return { tn, sorted, cdf, fig };
    };
    const { tn, sorted } = tones(soft);
    let { cdf, fig: cdfFig } = tones(soft);

    // Color según la luz: el color medio de cada nivel, y cuánto explica la luz el color.
    const bins = 32, sa = new Float32Array(bins), sb = new Float32Array(bins), sn = new Float32Array(bins);     // (los looks de antes traen 16 niveles)
    let ma = 0, mb = 0, nf = 0;
    const skip = back ? new Uint8Array(n) : null;                  // los puntos del fondo
    if (skip) { let rest = 0; for (let i = 0; i < n; i++) if (behind(thumb.data, i * 4)) { skip[i] = 1; rest++; } if (n - rest < 64) skip.fill(0); }
    for (let i = 0; i < n; i++) { const k = Math.min(bins - 1, (lab[i * 3] * bins) | 0); sa[k] += lab[i * 3 + 1]; sb[k] += lab[i * 3 + 2]; sn[k]++; if (skip && skip[i]) continue; ma += lab[i * 3 + 1]; mb += lab[i * 3 + 2]; nf++; }
    ma /= nf; mb /= nf;
    const ramp = [];
    for (let k = 0; k < bins; k++) ramp.push(sn[k] > nf * 0.002 ? [sa[k] / sn[k], sb[k] / sn[k]] : null);
    for (let k = 0; k < bins; k++) if (!ramp[k]) {                // niveles sin imagen: se rellenan con los vecinos
      let lo = k - 1, hi = k + 1;
      while (lo >= 0 && !ramp[lo]) lo--;
      while (hi < bins && !ramp[hi]) hi++;
      const A = lo >= 0 ? ramp[lo] : (hi < bins ? ramp[hi] : [ma, mb]), B = hi < bins && ramp[hi] ? ramp[hi] : A, t = lo >= 0 && hi < bins ? (k - lo) / (hi - lo) : 0;
      ramp[k] = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t];
    }
    let total = 0, resid = 0;
    for (let i = 0; i < n; i++) {
      if (skip && skip[i]) continue;
      const k = Math.min(bins - 1, (lab[i * 3] * bins) | 0), da = lab[i * 3 + 1] - ma, db = lab[i * 3 + 2] - mb, ra = lab[i * 3 + 1] - ramp[k][0], rb = lab[i * 3 + 2] - ramp[k][1];
      total += da * da + db * db; resid += ra * ra + rb * rb;
    }
    const chroma = Math.sqrt(total / nf);                          // cuánto color tiene la figura (0 = gris)
    const explained = total > 1e-6 ? clamp(1 - resid / total, 0, 1) : 1;
    // El reparto de color de la referencia, en muestras: OT_M puntos (luz, a, b) tomados de toda ella.
    // Con el color medio de cada nivel de luz, una referencia con dos colores a la misma luz (un neón
    // cian y rosa, un mapa de calor) salía apagada —cian + rosa = lavanda—. Con las muestras, la cámara
    // lleva el reparto de color de la escena al de la referencia entero (ver «transport»). El fondo
    // liso entra como en los tonos: sin pasar de la mitad.
    let ot, otOwn = 0;
    if (!limited) {
      const own = [], rest = [];
      for (let i = 0; i < n; i++) (skip && skip[i] ? rest : own).push(i);
      const take = Math.min(rest.length, own.length), list = own.concat(rest.filter((_, j) => Math.floor(j * take / Math.max(1, rest.length)) !== Math.floor((j - 1) * take / Math.max(1, rest.length))));
      ot = '';
      for (let k = 0; k < OT_M; k++) { const at = Math.min(list.length - 1, Math.floor((k + 0.5) * list.length / OT_M)), i = list[at]; if (at < own.length) otOwn++; ot += hex2(lab[i * 3] - 0.5) + hex2(lab[i * 3 + 1]) + hex2(lab[i * 3 + 2]); }
    }
    // (con varias tintas de distinto color, el color de la escena sigue contando algo: tope 0,8)
    // (una figura luminosa sobre fondo liso es un mapa de degradado: del fondo al color y al blanco
    //  según la luz; ahí manda la luz aunque dos colores compartan nivel)
    const rampMix = chroma < 0.012 ? 1 : Math.max(back && !limited ? 0.75 : 0, Math.min(clamp((explained - 0.35) / 0.5, 0, 1), limited && K > 2 ? 0.8 : 1));

    // Lo fino: rejilla de píxel y trama, sobre el recorte sin reducir.
    const N = fine.n, lum = fine.lum, perWidth = fine.span / N;    // cuántas veces cabe el recorte a lo ancho
    // (la rejilla, el espectro y el grano solo dependen del recorte fino: si se vuelve a medir la misma
    //  referencia —sin su resplandor—, se reutilizan)
    if (FINE.lum !== lum) { FINE.lum = lum; FINE.grid = pixelGrid(lum, N); FINE.pow = spectrum(lum, N); FINE.res = null; }
    let grid = FINE.grid;
    if (limited && pal.colors.length >= 3 && (!grid || grid.period < 13)) {
      const finer = fineGrid(lum, N);
      if (finer && (!grid || Math.abs(finer.period-grid.period)<0.7)) grid = finer;
    }
    // (una referencia pequeña se amplió sin suavizar para medirla: esos «bloques» son del ampliado, no suyos)
    if (grid && fine.zoom > 1 && grid.period <= fine.zoom * 1.25) grid = null;
    let pixel = 0, period = 0;
    if (grid) { period = grid.period; pixel = clamp(Math.round(fine.span / period), 8, 320); }

    const pow = FINE.pow;
    let ac = 0;
    for (let i = 1; i < N * N; i++) ac += pow[i];
    const P = (u, v) => pow[((v + N) % N) * N + ((u + N) % N)];
    const screen = { type: 'none', freq: 0, angle: 0, strength: 0 };
    if (!pixel && ac > 1e-6) {
      let top = 0, tu = 0, tv = 0;
      for (let v = -N / 2; v < N / 2; v++) for (let u = 0; u < N / 2; u++) {      // medio plano: el espectro es simétrico
        const r = Math.hypot(u, v);
        // (de 12 para arriba: una trama repite cada 21 puntos o menos. Más abajo lo que se repite son
        //  COSAS de la imagen —las teclas de un teclado, unas baldosas, una persiana—, no una trama: con
        //  7, apuntar a un teclado daba «trama de puntos» y le ponía un velo de cuadros a la cámara)
        if (r < 12 || r > N * 0.42) continue;
        const p = P(u, v);
        if (p > top) { top = p; tu = u; tv = v; }
      }
      // ¿Sobresale ese pico de lo que hay a su misma distancia del centro? Se compara con la MEDIANA
      // del anillo: una media se la comen el propio pico, su pareja en cruz y las otras tramas de
      // una impresión a varias tintas, y entonces una trama clarísima parecía no sobresalir.
      const r0 = Math.hypot(tu, tv), ring = [];
      let lobe = 0;
      for (let v = -N / 2; v < N / 2; v++) for (let u = -N / 2; u < N / 2; u++) {
        const r = Math.hypot(u, v);
        if (Math.abs(r - r0) < 3) ring.push(P(u, v));
        if (Math.hypot(u - tu, v - tv) <= 3 || Math.hypot(u + tu, v + tv) <= 3) lobe += P(u, v);   // radio 3: una foto en perspectiva ensancha el pico
      }
      ring.sort((a, b) => a - b);
      const prominence = top / Math.max(1e-9, ring[ring.length >> 1]), share = lobe / ac;
      // ¿Y es la frecuencia BASE, o un armónico de algo más grande? Una fila de teclas (o de ventanas,
      // o de baldosas) tiene bordes duros: repite cada mucho, pero deja picos al doble y al triple de
      // su frecuencia, que caen donde caería una trama. Una trama de verdad no tiene nada a la mitad
      // ni a un tercio de su pico.
      let harmonic = false;
      for (const k of [2, 3]) {
        const su = tu / k, sv = tv / k, sr = Math.hypot(su, sv), around = [];
        if (sr < 3) continue;
        let sub = 0;
        for (let v = -N / 2; v < N / 2; v++) for (let u = -N / 2; u < N / 2; u++) {
          if (Math.abs(Math.hypot(u, v) - sr) < 2) around.push(P(u, v));
          if (Math.hypot(u - su, v - sv) <= 1.6) sub = Math.max(sub, P(u, v));
        }
        around.sort((a, b) => a - b);
        if (sub > 0.35 * top && sub > 15 * around[around.length >> 1]) harmonic = true;
      }
      if (prominence > 45 && share > 0.008 && !harmonic) {
        // ¿Hay otro pico en cruz? Entonces son puntos. Se busca con holgura (±12°, ±15 % de radio):
        // en una foto con algo de perspectiva la cruz no cae a 90° exactos.
        const a0 = Math.atan2(tv, tu) + Math.PI / 2;
        let cross = 0, cu = 0, cv = 0;
        for (let v = -N / 2; v < N / 2; v++) for (let u = -N / 2; u < N / 2; u++) {
          const r = Math.hypot(u, v);
          if (r < r0 * 0.85 || r > r0 * 1.15) continue;
          let da = Math.abs(Math.atan2(v, u) - a0) % Math.PI;
          if (da > Math.PI / 2) da = Math.PI - da;
          if (da < 0.21) { const p = P(u, v); if (p > cross) { cross = p; cu = u; cv = v; } }
        }
        // El pico afinado por debajo de la celda del espectro (parábola sobre el logaritmo de sus vecinos).
        const fineAt = (m, c, pl) => { const a = Math.log(m + 1e-12), b = Math.log(c + 1e-12), d = Math.log(pl + 1e-12), den = a - 2 * b + d; return Math.abs(den) > 1e-9 ? clamp(0.5 * (a - d) / den, -0.5, 0.5) : 0; };
        const fu = tu + fineAt(P(tu - 1, tv), top, P(tu + 1, tv)), fv = tv + fineAt(P(tu, tv - 1), top, P(tu, tv + 1));
        screen.type = cross > top * 0.15 ? 'dot' : 'line';
        let radius = Math.hypot(fu, fv);
        if (screen.type === 'dot') {
          const cx = cu + fineAt(P(cu-1,cv),cross,P(cu+1,cv));
          const cy = cv + fineAt(P(cu,cv-1),cross,P(cu,cv+1));
          // En perspectiva los dos ejes se proyectan a escalas distintas.
          radius = Math.sqrt(radius*Math.hypot(cx,cy));
        }
        screen.freq = +(radius * perWidth).toFixed(2);
        screen.angle = +Math.atan2(fv, fu).toFixed(4);
        screen.strength = limited ? 1 : +clamp(Math.sqrt(share) * 2.2, 0.15, 1).toFixed(3);
        period = N / r0;
      }
    }
    // Con rejilla de píxel y paleta cerrada: ¿alternan los vecinos? Entonces hay tramado ordenado.
    if (pixel && limited) {
      const cells = Math.max(2, Math.floor(N / period)), idx = new Int8Array(cells * cells);
      for (let cy = 0; cy < cells; cy++) for (let cx = 0; cx < cells; cx++) {
        const v = lum[Math.min(N - 1, Math.round((cy + 0.5) * period)) * N + Math.min(N - 1, Math.round((cx + 0.5) * period))];
        let best = 0, bd = 1e9;
        for (let k = 0; k < K; k++) { const d = Math.abs(v - pal.colors[k][0]); if (d < bd) { bd = d; best = k; } }
        idx[cy * cells + cx] = best;
      }
      let differ = 0, pairs = 0;
      for (let cy = 0; cy < cells - 1; cy++) for (let cx = 0; cx < cells - 1; cx++) { pairs += 2; if (idx[cy * cells + cx] !== idx[cy * cells + cx + 1]) differ++; if (idx[cy * cells + cx] !== idx[(cy + 1) * cells + cx]) differ++; }
      const alt = differ / Math.max(1, pairs);
      if (alt > 0.22) { screen.type = 'bayer'; screen.freq = pixel; screen.strength = +clamp(alt * 2.2, 0.4, 1).toFixed(3); }
    }

    // Grano: lo que queda al quitarle a cada punto la media de sus vecinos, solo en zonas lisas (las
    // zonas se eligen sobre la imagen suavizada: si no, un grano fuerte se excluiría a sí mismo).
    // Se mide a dos escalas, porque hay que separar el grano de la REFERENCIA del ruido de la cámara
    // que la fotografía: el ruido de sensor no tiene tamaño (cada punto va por su cuenta: al promediar
    // de 2 × 2 cae a la mitad), y el grano de película sí (va en grumos: al promediar apenas baja).
    const grain = { amount: 0, cells: 0 };
    if (!pixel && screen.type === 'none') {
      const residual = (img, n) => {
        const soft = new Float32Array(n * n);
        for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) { const i = y * n + x; soft[i] = (img[i] * 4 + (img[i - 1] + img[i + 1] + img[i - n] + img[i + n]) * 2 + img[i - n - 1] + img[i - n + 1] + img[i + n - 1] + img[i + n + 1]) / 16; }
        let sum = 0, sum2 = 0, cnt = 0, lag = 0, prev = 0, had = false;
        const all = new Float32Array(n * n), tone = new Uint8Array(n * n);
        for (let y = 3; y < n - 3; y++) { had = false; for (let x = 3; x < n - 3; x++) {
          const i = y * n + x;
          if (Math.abs(soft[i + 2] - soft[i - 2]) + Math.abs(soft[i + 2 * n] - soft[i - 2 * n]) > 0.05) { had = false; continue; }
          const r = img[i] - (img[i - 1] + img[i + 1] + img[i - n] + img[i + n] + img[i - n - 1] + img[i - n + 1] + img[i + n - 1] + img[i + n + 1]) / 8;
          sum += r; sum2 += r * r; tone[cnt] = GRAIN_TONE(soft[i]); all[cnt++] = Math.abs(r);
          if (had) lag += r * prev;
          prev = r; had = true;
        } }
        if (cnt < n) return null;
        // La fuerza sale de la MEDIANA del residuo, no de su media: el grano está en todas partes; el
        // borde de una línea de tinta deja residuos enormes en unos pocos puntos, y con la media un
        // cartel de tinta plana «tenía grano».
        // (y la de cada tramo de luz por separado: el grano de una película no es igual en la sombra que
        //  en las luces, y en el negro no hay)
        // (se calcula solo para la escala que gana: ver «byTone»)
        const kept = all.slice(0, cnt), varr = Math.max(0, sum2 / cnt - (sum / cnt) ** 2), sorted = all.subarray(0, cnt).sort();
        return { sd: 1.4826 * sorted[cnt >> 1], cnt, rho: varr > 1e-9 ? lag / cnt / varr : 0, byTone: () => {
          const many = new Int32Array(4);
          for (let k = 0; k < cnt; k++) many[tone[k]]++;
          const bucket = Array.from(many, m => new Float32Array(m)), at = new Int32Array(4);
          for (let k = 0; k < cnt; k++) bucket[tone[k]][at[tone[k]]++] = kept[k];
          return bucket.map(list => (list.length < Math.max(60, cnt * 0.03) ? null : { sd: 1.4826 * list.sort()[list.length >> 1], n: list.length }));
        } };
      };
      // (varios recortes —el del centro y los de los cuartos— dan una sola medida: cada uno pesa lo que midió)
      const pooled = parts => {
        parts = parts.filter(Boolean);
        if (!parts.length) return null;
        let w = 0, s2 = 0, rho = 0;
        for (const r of parts) { w += r.cnt; s2 += r.cnt * r.sd * r.sd; rho += r.cnt * r.rho; }
        return { sd: Math.sqrt(s2 / w), cnt: w, rho: rho / w, byTone: () => {
          const each = parts.map(r => r.byTone());
          return [0, 1, 2, 3].map(t => { let n = 0, q = 0; for (const e of each) if (e[t]) { n += e[t].n; q += e[t].n * e[t].sd * e[t].sd; } return n ? Math.sqrt(q / n) : null; });
        } };
      };
      const halved = (img, n) => {
        const m = n >> 1, out = new Float32Array(m * m);
        for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) out[y * m + x] = (img[2 * y * n + 2 * x] + img[2 * y * n + 2 * x + 1] + img[(2 * y + 1) * n + 2 * x] + img[(2 * y + 1) * n + 2 * x + 1]) / 4;
        return out;
      };
      // Cuatro escalas (1, 2, 4 y 8 puntos): el grano se ve más fuerte en la escala de su tamaño.
      // (y se mide en el centro y en los cuatro cuartos de la referencia: con solo el centro, una figura a
      //  contraluz ahí —negro, donde no hay grano— dejaba toda la imagen con la mitad del suyo)
      if (!FINE.res) {
        const crops = [{ lum, rgb: fine.rgb }].concat(fine.more ? fine.more() : []);
        const per = crops.map(c => { const out = []; let img = c.lum, n = N; for (let k = 0; k < 4; k++) { if (k) { img = halved(img, n); n >>= 1; } out.push(residual(img, n)); } return out; });
        FINE.res = [0, 1, 2, 3].map(k => pooled(per.map(p => p[k])));
        // «Grano por octavas»: cuánto del grano es de color (medido a dos puntos: la compresión de la foto ya
        // promedió el color de dos en dos).
        let q = 0, w = 0;
        for (const c of crops) if (c.rgb) {
          const m = N >> 1, pa = new Float32Array(m * m), pb = new Float32Array(m * m), t3 = new Float32Array(3), d = c.rgb;
          for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) {
            let a = 0, b = 0;
            for (let j = 0; j < 4; j++) { const i = 4 * ((2 * y + (j >> 1)) * N + 2 * x + (j & 1)); toLab(d[i], d[i + 1], d[i + 2], t3, 0); a += t3[1]; b += t3[2]; }
            pa[y * m + x] = 0.5 + a / 4; pb[y * m + x] = 0.5 + b / 4;       // (+0,5: «residual» mira su entorno como si fuera luz)
          }
          const ra = residual(pa, m), rb = residual(pb, m);
          if (ra && rb) { q += ra.cnt * (ra.sd * ra.sd + rb.sd * rb.sd) / 2; w += ra.cnt; }
        }
        FINE.color = w ? Math.sqrt(q / w) : 0;
      }
      const res = FINE.res, sd = res.map(r => (r ? r.sd : 0)), one = res[0], two = res[1];
      let top = 0;
      for (let k = 1; k < 4; k++) if (sd[k] > sd[top]) top = k;
      if (analyze.debug) analyze.debug.grain = { sd: sd.map(v => +v.toFixed(4)), rho: res.map(r => (r ? +r.rho.toFixed(2) : null)) };
      if (one && two && sd[top] > 0.008) {
        // (el residuo contra los vecinos sale anticorrelado de por sí: se corrige antes de juzgar)
        const ratio = two.sd / Math.max(1e-6, one.sd), rho = clamp((one.rho + 0.125) / 1.125, 0, 0.95);
        const sensor = top === 0 && ratio < 0.62 && rho < 0.12 && one.sd < 0.034;
        if (sensor) grain.sensor = +one.sd.toFixed(3);       // ruido de la cámara que la retrató: no es del look
        if (!sensor) {
          // El tamaño: la escala donde más se ve, afinada con sus dos vecinas (parábola sobre el logaritmo).
          const y0 = Math.log(Math.max(1e-5, sd[Math.max(0, top - 1)])), y1 = Math.log(sd[top]), y2 = Math.log(Math.max(1e-5, sd[Math.min(3, top + 1)]));
          const bend = y0 - 2 * y1 + y2, shift = top > 0 && top < 3 && bend < -1e-6 ? clamp(0.5 * (y0 - y2) / bend, -0.5, 0.5) : top === 0 ? clamp((y2 - y1 + 0.69) * 0.7, 0, 0.5) : 0;
          const size = Math.pow(2, top + shift);
          // La fuerza: la de todas las escalas juntas (un grano grueso reparte su energía entre varias;
          // con solo la mayor se quedaba en dos tercios). 1,328 = 1 + ¼ + 1/16 + 1/64: lo que suma el ruido blanco.
          const all = Math.sqrt((sd[0] * sd[0] + sd[1] * sd[1] + sd[2] * sd[2] + sd[3] * sd[3]) / 1.328);
          // Para grumos correlacionados el residuo respecto de los vecinos
          // pierde amplitud. Se compensa solo la parte con correlación medida.
          grain.amount = +clamp(all * 3.2 * (1 + 0.28*rho), 0, 0.5).toFixed(3);
          grain.cells = Math.round(fine.span / size);
          grain.ratio = +ratio.toFixed(2); grain.rho = +rho.toFixed(2);
          // «Grano por octavas»: el peso de cada tamaño de punto, y cuánto del grano es de color.
          // (si las capas de punto vivo no explican lo medido —grumos suaves, mayores que el punto: su residuo
          //  cae hacia lo fino más de lo que cae el de ninguna capa—, se queda el grano de una octava suave)
          const oct = grainWeights(sd), miss = grainMiss(sd, oct);
          grain.miss = +miss.toFixed(3); grain.hf = +(sd[0] / sd[top]).toFixed(2); grain.top = top;
          // «Referencia reescalada»: una imagen chica ampliada (la miniatura de una red, un repost) trae su grano
          // convertido en grumos suaves de 4 a 8 puntos, sin nada en la escala más fina. Ese tamaño es del
          // reescalado, no de la película: copiarlo daba un grano gigante. Su tamaño real se perdió, así que se
          // dibuja con el reparto de un grano de película fino, con la energía que sí se midió.
          // (va antes que las capas medidas: las nubes sí saben dibujar un grumo suave, y lo copiarían tal cual)
          if (top >= 2 && sd[0] < GRAIN_RESAMPLED * sd[top]) {
            let got = 0, typical = 0;
            for (let k = 0; k < 4; k++) { got += sd[k] * sd[k]; for (let j = 0; j < 4; j++) typical += (GRAIN_SEES[k][j] * GRAIN_TYPICAL[j]) ** 2; }
            // (y con el doble de lo medido: al achicar la imagen su grano se promedió —las mismas fotos, enteras,
            //  miden entre 1,9 y 2,7 veces más—, y un punto fino necesita más contraste que un grumo para verse igual)
            const gain = GRAIN_RESAMPLED_GAIN * Math.sqrt(got / typical);
            grain.amount = +clamp(grain.amount * GRAIN_RESAMPLED_GAIN, 0, 0.5).toFixed(3);
            grain.oct = GRAIN_TYPICAL.map(v => +(v * gain).toFixed(4)); grain.fine = GRAIN_TYPICAL_FINE; grain.was = grain.amount;
            grain.cells = Math.round(GRAIN_TYPICAL_FINE / 1.5); grain.resampled = 1;
          }
          else if (miss < GRAIN_MISS) { grain.oct = oct.map(v => +v.toFixed(4)); grain.fine = Math.round(fine.span); grain.was = grain.amount; }
          if (FINE.color > 0) grain.color = +(FINE.color / GRAIN_COLOR_SEES).toFixed(4);
          // Por tramos de luz, relativo al de toda la imagen (1 = como la media). Un tramo sin zonas lisas
          // toma el de su vecino. Solo se guarda si de verdad cambia con la luz (un
          // grano parejo da ±15 % de un tramo a otro solo por cómo se mide).
          const bt = res[top] && res[top].byTone(), base = res[top] ? res[top].sd : 0;
          if (bt && base > 1e-5 && bt.filter(v => v != null).length >= 2) {
            const w = bt.map(v => (v == null ? null : clamp(v / base, 0, 2.5)));
            for (let pass = 0; pass < 3; pass++) for (let k = 0; k < 4; k++) if (w[k] == null) w[k] = k > 0 && w[k - 1] != null ? w[k - 1] : k < 3 && w[k + 1] != null ? w[k + 1] : null;
            if (w.every(v => v != null) && w.some(v => Math.abs(v - 1) > 0.3)) grain.tone = w.map(v => +v.toFixed(2));
          }
        }
      }
    }
    if (limited && screen.type === 'none' && grain.amount > 0.05) { screen.type = 'noise'; screen.strength = +clamp(grain.amount * 4, 0.3, 1).toFixed(3); screen.freq = grain.cells; }

    // Líneas de tinta: puntos bastante más oscuros que su entorno, sobre la referencia reducida. Se mira
    // a dos distancias (una línea desenfocada es más ancha) y el umbral sigue al contraste de la imagen.
    const w = thumb.width, h = thumb.height;
    const spread = sorted[Math.round((tn - 1) * 0.9)] - sorted[Math.round((tn - 1) * 0.1)], dip = Math.max(0.11, 0.22 * spread);
    let ink = 0, inkN = 0;
    for (let y = 4; y < h - 4; y += 2) for (let x = 4; x < w - 4; x += 2) {
      const i = y * w + x, near = (Ls[i - 2] + Ls[i + 2] + Ls[i - 2 * w] + Ls[i + 2 * w]) / 4, far = (Ls[i - 4] + Ls[i + 4] + Ls[i - 4 * w] + Ls[i + 4 * w]) / 4, around = Math.max(near, far);
      inkN++;
      if (Ls[i] < around - dip && around > 0.35) ink++;
    }
    const inkShare = ink / Math.max(1, inkN);
    const edge = !pixel && (screen.type === 'none' || screen.type === 'noise') && inkShare > 0.012 ? +clamp(inkShare * 9, 0.25, 1).toFixed(3) : 0;

    // Viñeta: esquinas más oscuras que el centro.
    const box = (x0, y0, x1, y1) => { let s = 0, c = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { s += Ls[y * w + x]; c++; } return s / Math.max(1, c); };
    const cw = Math.max(2, (w * 0.14) | 0), ch = Math.max(2, (h * 0.14) | 0);
    const four = [box(0, 0, cw, ch), box(w - cw, 0, w, ch), box(0, h - ch, cw, h), box(w - cw, h - ch, w, h)];
    const corners = (four[0] + four[1] + four[2] + four[3]) / 4, centre = box((w * 0.3) | 0, (h * 0.3) | 0, (w * 0.7) | 0, (h * 0.7) | 0);
    // Una viñeta oscurece las cuatro esquinas por igual; si unas sí y otras no, es el contenido de la imagen.
    const even = Math.max(...four) - Math.min(...four) < 0.4 * (centre - corners);
    const vignette = !limited && even && centre > 0.2 && (centre - corners) / centre > 0.16 ? +clamp((centre - corners) / centre * 0.9, 0, 0.6).toFixed(3) : 0;

    // Los tonos salen de la referencia muy reducida cuando lleva trama, píxel o tintas planas (ahí un
    // punto es tinta o papel, y el tono es su mezcla). En color continuo esa reducción se come lo fino:
    // las líneas claras de un neón, los brillos, el negro pegado a una figura. Ahí se miden a media
    // reducción (lo justo para promediar el grano).
    if (mid && !limited && !pixel && screen.type === 'none') { const fine = tones(mid); cdf = fine.cdf; cdfFig = fine.fig; }
    const look = {
      v: 1, palette: pal.colors.map(c => c.map(v => +v.toFixed(4))), shares: pal.shares.map(v => +v.toFixed(3)), limited, error: +pal.error.toFixed(4),
      back: back ? +back.share.toFixed(3) : 0,                       // cuánto de la referencia es fondo liso (0 = no lo tiene)
      // (su color, solo si es un extremo —negro o blanco casi absolutos—: ahí el tramo del fondo se copia
      //  entero y sin tinte. Un fondo de color medio es una tinta más del cartel y se trata como las otras.)
      ground: back ? (() => { const g = new Float32Array(3); toLab(back.rgb[0], back.rgb[1], back.rgb[2], g, 0); return g[0] <= 0.15 || g[0] >= 0.92 ? [+g[0].toFixed(4), +g[1].toFixed(4), +g[2].toFixed(4)] : null; })() : null,
      cdf, ramp: ramp.map(p => [+p[0].toFixed(4), +p[1].toFixed(4)]), rampMix: +rampMix.toFixed(3), mean: [+ma.toFixed(4), +mb.toFixed(4)], chroma: +chroma.toFixed(4),
      ot, byLight: +explained.toFixed(3),
      // (para la tecla FIGURA: el color del fondo liso, los tonos de la figura sola y cuántas de las
      //  muestras —las primeras— son de la figura)
      backdrop: back ? (() => { const g = new Float32Array(3); toLab(back.rgb[0], back.rgb[1], back.rgb[2], g, 0); return [+g[0].toFixed(4), +g[1].toFixed(4), +g[2].toFixed(4)]; })() : null, cdfFig: back && cdfFig ? cdfFig : null, otOwn,
      pixel, screen, grain, edge, vignette, tone: 1, sat: 1, score: null,
    };
    look.name = nameOf(look);
    return look;
  }

  // ¿Duotono? La luz decide el color entero (un solo color por nivel). Los looks de antes solo traen la mezcla.
  const duo = look => (look.byLight != null ? clamp((look.byLight - 0.35) / 0.5, 0, 1) : look.rampMix) > 0.75;
  // Un nombre que diga qué es: el tipo de imagen y su color dominante.
  function nameOf(look) {
    let hue = 'GRIS', best = 0.035;
    look.palette.forEach((c, i) => {
      const chroma = Math.hypot(c[1], c[2]) * (0.35 + look.shares[i]);
      if (chroma <= best) return;
      best = chroma;
      const deg = (Math.atan2(c[2], c[1]) * 180 / Math.PI + 360) % 360;
      hue = deg < 20 ? 'ROSA' : deg < 50 ? 'ROJO' : deg < 78 ? 'NARANJA' : deg < 108 ? 'ÁMBAR' : deg < 135 ? 'LIMA' : deg < 172 ? 'VERDE' : deg < 215 ? 'TURQUESA' : deg < 275 ? 'AZUL' : deg < 320 ? 'VIOLETA' : 'ROSA';
    });
    const kind = look.pixel ? 'PÍXEL' : look.screen.type === 'dot' ? 'TRAMA' : look.screen.type === 'line' ? 'LÍNEAS' : look.limited ? (look.palette.length <= 2 ? 'TINTA' : 'CARTEL') : duo(look) ? 'DUOTONO' : 'FOTO';
    return kind + ' ' + hue;
  }
  function describe(look) {
    const parts = [look.limited ? look.palette.length + ' tintas' : 'color continuo'];
    if (look.pixel) parts.push('píxel de ' + look.pixel + ' a lo ancho');
    if (look.screen.type === 'dot') parts.push('trama de puntos a ' + Math.round(((look.screen.angle * 180 / Math.PI) % 90 + 90) % 90) + '°');
    else if (look.screen.type === 'line') parts.push('trama de líneas');
    else if (look.screen.type === 'bayer') parts.push('tramado ordenado');
    else if (look.screen.type === 'noise') parts.push('tramado de ruido');
    if (look.grain.amount > 0.03 && look.screen.type !== 'noise') parts.push('grano');
    if (look.figure && (look.ground || (look.limited && look.backdrop))) parts.push('figura recortada');
    if (look.soft) parts.push('suave');
    if (look.clarity) parts.push('contraste local');
    if (look.glow) parts.push('resplandor');
    if (look.edge) parts.push('línea de tinta');
    if (look.vignette) parts.push('viñeta');
    return parts.join(' · ') + (look.score != null ? ' · parecido ' + look.score + ' %' : '');
  }

  // ── El sombreador ───────────────────────────────────────────────────────────
  const VERT = 'attribute vec2 aPos; varying vec2 vUv; void main() { vUv = vec2(aPos.x * .5 + .5, .5 - aPos.y * .5); gl_Position = vec4(aPos, 0., 1.); }';
  // «Base y detalle» de CLON (ver local81): tamaño de la zona en fracción del ancho; varianza desde la que un
  // borde es borde, donde la curva aplasta y donde estira; y ganancia del dibujo.
  const LOCAL81 = { size: .012, eps: .03, noise: .002, gain: 1.55 };
  const FRAG = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    varying vec2 vUv;
    uniform sampler2D uSrc, uTone, uRamp;
    uniform float uSoftDetail;
    uniform vec4 uCrop;            // de dónde se lee la fuente: origen y tamaño, en sus coordenadas
    uniform vec2 uRes;             // tamaño de la salida, en píxeles
    uniform float uMirror, uCells, uScale, uSeed, uReveal, uAim, uLimited, uEdge, uVig, uSat, uRampMix, uPalN, uFlat;
    uniform vec3 uPal[8];
    uniform vec3 uPalRgb[8];       // las mismas tintas, ya en RGB de pantalla
    uniform float uBand, uNatural, uCA, uOutline, uPrint;
    uniform vec4 uGrade, uGradeColor;
    uniform float uHeadroom;
    uniform vec3 uCold, uWarm;
    uniform vec4 uResponse;
    uniform vec3 uBandRange;
    uniform vec2 uBandModel;
    uniform vec4 uAngles;
    uniform vec3 uPaper, uProcess[4];
    uniform vec3 uInk;
    uniform vec4 uDither;          // tipo (0 nada, 1 ordenado, 2 puntos, 3 líneas, 4 ruido), celdas a lo ancho, ángulo, fuerza
    uniform vec2 uGrain;           // cantidad, celdas a lo ancho
    uniform vec4 uGrainTone;       // su fuerza en cada tramo de luz (1 = la cantidad tal cual)
    uniform vec4 uGrainOct;        // «grano por octavas»: lo que suma cada tamaño de punto (1, 2, 4 y 8 puntos de la referencia)
    uniform vec2 uGrainFine;       // celdas a lo ancho del punto más fino (0 = el grano de una sola capa, el de antes), y cuánto es de color
    uniform vec4 uChroma;          // color medio de la escena (a, b) y de la referencia (a, b)
    uniform vec4 uGround;          // el fondo liso de la referencia: (luz, a, b, ¿lo tiene?)
    uniform sampler2D uLut;        // cuánto se mueve el color (a, b) y la luz de cada punto: 16 rebanadas de luz, cada una de 16 × 16
    uniform sampler2D uMask;       // dónde hay una persona (0…1), sobre el mismo recorte que la fuente
    uniform vec4 uBack;            // tecla FIGURA: el color del fondo de la referencia (luz, a, b) y ¿va puesta?
    uniform sampler2D uBlur;       // la escena emborronada al ancho del contraste local (si el look lo lleva)
    uniform float uClarity;        // cuánto contraste local se le suma (0 = nada)
    uniform float uClarityMax;     // tope de lo que suma (0 = sin tope): ver «CLONA EL REPARTO»
    uniform vec2 uOt;              // ¿el look trae su reparto de color? (los de antes, no: van con el color medio por nivel); y cuánto cuenta el color de la escena
    vec3 lab(vec3 c) {
      vec3 l = pow(clamp(c, 0., 1.), vec3(2.2));
      vec3 m = pow(vec3(dot(l, vec3(.4122214708, .5363325363, .0514459929)), dot(l, vec3(.2119034982, .6806995451, .1073969566)), dot(l, vec3(.0883024619, .2817188376, .6299787005))), vec3(1. / 3.));
      return vec3(dot(m, vec3(.2104542553, .793617785, -.0040720468)), dot(m, vec3(1.9779984951, -2.428592205, .4505937099)), dot(m, vec3(.0259040371, .7827717662, -.808675766)));
    }
    vec3 rgb(vec3 c) {
      vec3 m = vec3(c.x + .3963377774 * c.y + .2158037573 * c.z, c.x - .1055613458 * c.y - .0638541728 * c.z, c.x - .0894841775 * c.y - 1.291485548 * c.z);
      m = m * m * m;
      vec3 l = vec3(dot(m, vec3(4.0767416621, -3.3077115913, .2309699292)), dot(m, vec3(-1.2684380046, 2.6097574011, -.3413193965)), dot(m, vec3(-.0041960863, -.7034186147, 1.707614701)));
      return pow(clamp(uHeadroom>.5 ? l*.5 : l, 0., 1.), vec3(1. / 2.2));
    }
    float hash(vec2 p) { p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
    // (un valor en campana, de dos tiradas: el punto de una película no se reparte parejo)
    float bell(vec2 c) { return clamp(sqrt(-2. * log(max(hash(c), 1e-4))) * cos(6.2831853 * hash(c + 7.31)), -3.5, 3.5); }
    // «Grano que no sabe de píxeles.» Una capa de grano es una nube continua: valores en campana en los vértices
    // de una malla de triángulos, mezclados con un peso que deja la MISMA fuerza en todos sus puntos (dividir
    // entre la raíz de la suma de los pesos al cuadrado). Así el grano vive en fracción del cuadro: la foto más
    // ancha que la referencia lo enseña más grande y redondo —la referencia ampliada—, nunca en cuadros; y como
    // la fuerza no depende de dónde caiga el píxel en la malla, un tamaño que no es múltiplo del píxel no late.
    float cloud(vec2 p, float salt) {
      const float F2 = .36602540378, G2 = .21132486540;
      vec2 i = floor(p + (p.x + p.y) * F2), x0 = p - i + (i.x + i.y) * G2;
      vec2 i1 = x0.x > x0.y ? vec2(1., 0.) : vec2(0., 1.);
      vec2 x1 = x0 - i1 + G2, x2 = x0 - 1. + 2. * G2;
      vec3 d = max(vec3(.5) - vec3(dot(x0, x0), dot(x1, x1), dot(x2, x2)), 0.), w = d * d;
      return dot(w, vec3(bell(i + salt), bell(i + i1 + salt), bell(i + 1. + salt))) * inversesqrt(max(dot(w, w), 1e-6));
    }
    // (g: el punto, en celdas de la capa; cpx: cuántos píxeles de la salida mide una celda. Más fina que el
    //  píxel no hay nube que dibujar: es un valor por píxel, con lo que queda de ella al promediar)
    float grainLayer(vec2 g, float cpx, float salt) {
      float t = smoothstep(.75, 1.45, cpx), v = 0.;
      if (t > .001) v += t * cloud(g, salt);
      if (t < .999) v += (1. - t) * bell(floor(gl_FragCoord.xy) + salt + 37.3);
      return v * inversesqrt(t * t + (1. - t) * (1. - t)) * min(1., cpx);
    }
    // (mod 4 antes de elevar al cuadrado: con precisión media, 300² ya desborda y saldría negro)
    float bayer2(vec2 a) { a = mod(floor(a), 4.); return fract(a.x / 2. + a.y * a.y * .75); }
    float bayer4(vec2 a) { return bayer2(.5 * a) * .25 + bayer2(a); }
    vec3 source(vec2 q) { return texture2D(uSrc, uCrop.xy + vec2(uMirror > .5 ? 1. - q.x : q.x, q.y) * uCrop.zw).rgb; }
    ${shader81()}
    void main() {
      float aspect = uRes.x / uRes.y;
      vec2 uv = vUv, q = uv;
      float cells = uCells * uScale;
      vec2 grid = vec2(cells, max(1., floor(cells / aspect + .5)));
      vec2 cellIndex=floor((uBandModel.x>1.5 ? max(vec2(0.),uv-.5/uRes+vec2(.0000001)) : uv)*grid);
      if (cells > 0.) q = (cellIndex + .5) / grid;
      vec3 src = source(q), raw = src;
      if (uSoftDetail > .5) {
        // uBlur ya tiene el recorte aplicado. Solo queda el espejo.
        vec2 pos = vec2(uMirror > .5 ? 1. - q.x : q.x, q.y);
        src = texture2D(uBlur, pos).rgb;
      }

      if (uCA != 0. && uAim < .5) {
        src.r = source(.5 + (q-.5)/(1.+uCA)).r;
        src.b = source(.5 + (q-.5)/(1.-uCA)).b;
      }
      vec3 separated = src;
      if (uAim > .5) {                                             // apuntando: la cámara tal cual, con su encuadre
        vec2 d = abs(uv - .5);
        float inside = step(d.x, .38) * step(d.y, .38);
        float rim = inside * (1. - step(d.x, .38 - 2.5 / uRes.x) * step(d.y, .38 - 2.5 / uRes.y));
        gl_FragColor = vec4(mix(src * .42, src, inside) + rim * vec3(.0, .5, .28), 1.);
        return;
      }
      // Tinta plana sin trama: el ruido de la cámara haría bailar el borde entre dos tintas. Se lee la
      // escena un poco emborronada (nueve puntos) y las manchas salen limpias.
      if (uFlat > .5 && cells <= 0.) {
        vec2 b = vec2(.0034, .0034 * aspect) / uScale, a = vec2(.0056, .0056 * aspect) / uScale;   // en fracción del ancho: igual en la vista que en la foto
        src = (src * 2. + source(q + vec2(b.x, b.y)) + source(q + vec2(-b.x, b.y)) + source(q + vec2(b.x, -b.y)) + source(q + vec2(-b.x, -b.y))
          + source(q + vec2(a.x, 0.)) + source(q - vec2(a.x, 0.)) + source(q + vec2(0., a.y)) + source(q - vec2(0., a.y))) / 10.;
      }
      vec3 cellLab=vec3(0.);
      if(uBandModel.x>1.5 && uBandRange.y>0. && cells>0.){
        vec4 cell=texture2D(uBlur,vec2(uMirror>.5 ? 1.-q.x : q.x,q.y));
        cellLab=vec3(dot(cell.rg,vec2(1.,1./255.)),cell.ba-.5);
      }else if (uBandRange.y > 0. && cells > 0.) {
        // Integra el interior de la celda, en vez de decidir su tinta con un único píxel.
        vec3 sum=vec3(0.);
        for(int y=0;y<3;y++) for(int x=0;x<3;x++)
          sum += source(q+(vec2(float(x),float(y))-1.)/(3.*grid));
        src = sum/9.;
        if(uBandModel.x>.5){
          for(int y=0;y<4;y++)for(int x=0;x<4;x++)
            cellLab+=lab(source(q+(vec2(float(x),float(y))-1.5)/(4.*grid)))/16.;
        }
      }
      vec3 p = lab(src), inputColor=p;
      if (uSoftDetail > .5) {
        // Conservar el centro de un borde sin añadir tinta. El color
        // procede de la misma ventana difusa que el resto de la óptica.
        float center = lab(raw).x;
        float delta = abs(center - p.x);
        float keep = mix(.06, .68, smoothstep(.012, .082, delta));
        p.x = mix(p.x, center, keep);
        // El grado y el transporte parten de esta misma luz.
        // No se añade luz después de colorear la salida.
        inputColor = p;
      }
      if(cells>0. && uBandModel.x>.5)p=cellLab;
      bool prefiltered=uBandModel.x>1.5 && cells<=0. && uDither.x<.5;
      if(prefiltered)p.x=dot(texture2D(uBlur,vec2(uMirror>.5 ? 1.-q.x : q.x,q.y)).rg,vec2(1.,1./255.));
      float rangeLevel = clamp((p.x-uBandRange.x)*uBandRange.y,0.,1.);
      if(uBandModel.x>1.5 && uDither.x>1.5){
        if(rangeLevel<.001)rangeLevel=0.;if(rangeLevel>.999)rangeLevel=1.;
      }
      float monoLight = -1.;
      if (uResponse.y > 0.) {
        // Respuesta espectral de una emulsión monocroma. Sobre grises
        // la mezcla de canales es neutra, también por debajo del umbral.
        float chroma = length(p.yz);
        vec2 hue = p.yz / max(chroma, .00001);
        float red = pow(max(0.,dot(hue, normalize(vec2(.88,.48)))), 6.);
        float blue = pow(max(0.,dot(hue, normalize(vec2(-.2,-1.)))), 6.);
        p.x += uResponse.z * smoothstep(.015,.08,chroma) * (.15*blue-.20*red);
        float light = clamp((p.x-uResponse.x)/(uResponse.y-uResponse.x),0.,1.);
        light = mix(light,light*light*(3.-2.*light),uResponse.w);
        monoLight = light;
      }
      // Tonos: la luz de la escena, llevada a la distribución de la referencia.
      p.x = texture2D(uTone, vec2(clamp(p.x, .002, .998), .5)).r;
      float inkLevel = uBandRange.y > 0. ? rangeLevel : p.x;
      // Contraste local: la luz se aparta de la de su entorno (emborronado) «uClarity» veces más.
      if (uClarity > 0.) {
        float lb = texture2D(uTone, vec2(clamp(lab(texture2D(uBlur, vec2(uMirror > .5 ? 1. - q.x : q.x, q.y)).rgb).x, .002, .998), .5)).r;
        float lift = uClarity * (p.x - lb);
        if (uClarityMax > 0.) lift = uClarityMax * lift / (uClarityMax + abs(lift));
        p.x = clamp(p.x + lift, 0., 1.);
      }
      // Contorno, medido en la fuente.
      float e = 0., eg = 0.;
      if (uEdge > 0.) {
        // (el paso va en fracción del ancho: la línea pesa lo mismo en la vista que en la foto; y la
        //  diferencia se mide en luma con raíz, sin pasar cuatro veces por OKLab)
        vec2 st = cells > 0. ? 1. / grid : vec2(.0024, .0024 * aspect) / uScale;
        vec3 Y = vec3(.299, .587, .114);
        float lx = sqrt(dot(source(q + vec2(st.x, 0.)), Y)) - sqrt(dot(source(q - vec2(st.x, 0.)), Y)), ly = sqrt(dot(source(q + vec2(0., st.y)), Y)) - sqrt(dot(source(q - vec2(0., st.y)), Y));
        eg = smoothstep(.07, .2, length(vec2(lx, ly)));
        e = eg * uEdge;
      }
      // Color: el de la escena, desplazado al de la referencia; y cuanto más mande la luz en ella,
      // más sale del color que la referencia le pone a cada nivel.
      vec2 ab = (p.yz - uChroma.xy) * uSat + uChroma.zw;
      vec2 ramped = texture2D(uRamp, vec2(clamp(p.x, .03, .97), .5)).rg - .5;
      if (uOt.x > .5 && uPhoto81 < 1.5) {
        vec2 t = clamp(p.yz / ${OT_SPAN}, -1., 1.), w = clamp(.5 + .5 * sign(t) * sqrt(abs(t)), .03125, .96875);
        float z = clamp(p.x, 0., 1.) * 15., z0 = floor(z), z1 = min(15., z0 + 1.);
        vec3 dm = mix(texture2D(uLut, vec2((z0 + w.x) / 16., w.y)).rgb, texture2D(uLut, vec2((z1 + w.x) / 16., w.y)).rgb, z - z0) - .5;
        vec2 moved = p.yz + dm.xy;
        vec2 original = p.yz;
        p.yz = mix(ramped, uChroma.zw + (moved - uChroma.zw) * uSat, uOt.y);
        if (uNatural > 0.) p.yz = mix(p.yz, original + .25 * uChroma.zw, uNatural);
        p.x = clamp(p.x + (dm.z + .5 - 128. / 255.) * .5 * uOt.y, 0., 1.);                   // (la luz que depende del color: un cielo más oscuro, una piel más clara)
      } else p.yz = mix(ab, ramped, uRampMix);
      // Con fondo liso: lo que cae en su tono toma su color (un negro absoluto no lleva el tinte de la figura).
      if (uGround.w > .5) p.yz = mix(uGround.yz, p.yz, smoothstep(.02, .2, abs(p.x - uGround.x)));
      // FIGURA: lo que no es persona es fondo, y toma el color del fondo de la referencia.
      // (el corte va por DENTRO del borde de la máscara: el detector la da un pelo holgada, y con el
      //  corte centrado en su borde asomaba un filo del cuarto de detrás —una raya roja alrededor del pelo—)
      if (uBack.w > .5) p = mix(uBack.xyz, p, smoothstep(.5, .92, texture2D(uMask, vec2(uMirror > .5 ? 1. - q.x : q.x, q.y)).r));
      if (uGrade.x > .5 && uGrade.x < 6.5) {
        float L=inputColor.x;
        float t=clamp((L-.14)/.84,-.22,1.08);
        float graded=mix(uGrade.y,uGrade.z,t);
        vec2 hue=inputColor.yz/max(length(inputColor.yz),.00001);
        float chroma=smoothstep(.025,.085,length(inputColor.yz));
        float blue=pow(max(0.,dot(hue,normalize(vec2(-.2,-1.)))),6.)*chroma;
        float skin=pow(max(0.,dot(hue,normalize(vec2(.6,.8)))),9.)*chroma;
        float warm=clamp(.5+dot(inputColor.yz-uChroma.xy,vec2(.7071))/.16,0.,1.);
        if(uGrade.x<1.5 || uGrade.x>4.5) {
          if (uGrade.x>4.5) {
            float linear=clamp((L-uGrade.y)/(uGrade.z-uGrade.y),0.,1.);
            graded=mix(linear,linear*linear*(3.-2.*linear),uGrade.w);
          }
          if(uGrade.x>1.1 && uGrade.x<1.5){
            float v=clamp(L,0.,1.);
            graded=mix(graded,v*v*(3.-2.*v),.38);
          }
          p.x=graded+uGradeColor.z*blue+uGradeColor.w*skin;
          p.yz=inputColor.yz*(uGrade.x>4.5 ? .94 : uGrade.w)+uGradeColor.xy;
          if(uGrade.x>5.5) p.yz=inputColor.yz*uCold.x+uGradeColor.xy*(.17+.65*clamp(graded,0.,1.));
          if (uClarity>0.) {
            vec3 env=texture2D(uBlur,vec2(uMirror>.5 ? 1.-q.x : q.x,q.y)).rgb;
            p.x=clamp(p.x+uClarity*(L-lab(env).x),0.,1.);
          }
        } else if(uGrade.x<2.5) {
          if(uGrade.x>2.1){
            float f=2.*abs(L-.5);
            p=vec3(mix(.5+uGradeColor.z,L<.5 ? uGrade.y : uGrade.z,f),
                   mix(uGradeColor.xy,L<.5 ? uCold.yz : uWarm.yz,f));
          }else{
          graded=mix(uGrade.y,uGrade.z,L)+uGradeColor.z*(1.-abs(2.*L-1.));
          p.x=graded;
          p.yz=texture2D(uRamp,vec2(clamp(graded,.02,.98),.5)).rg-.5;
          }
        } else if(uGrade.x<3.5) {
          p=smoothstep(uGrade.x>3.1 ? uGrade.y : .4,uGrade.x>3.1 ? uGrade.z : .9,L)*mix(uCold,uWarm,warm);
        } else {
          p=vec3(graded,mix(uCold.yz,uWarm.yz,warm));
        }
        e=0.;
      }
      if(uGrade.x>7.5){
        float L=inputColor.x;
        p.x=mix(uGrade.y,uGrade.z,pow(max(L,0.),uGrade.w));
        if(uGrade.x>10.5)p.x=clamp((L-uGrade.y)/max(.01,uGrade.z-uGrade.y),0.,1.);
        p.yz=inputColor.yz*uCold.x+uGradeColor.xy;
        if(uGrade.x<8.5){
          float C=length(inputColor.yz),h=atan(inputColor.z,inputColor.y);
          float cool=acos(clamp(cos(h+1.75),-1.,1.))/.60;
          float warm=acos(clamp(cos(h-.95),-1.,1.))/.36;
          cool=exp(-cool*cool)*smoothstep(.02,.07,C);
          warm=exp(-warm*warm)*smoothstep(.02,.06,C);
          p.x+=uGradeColor.z*cool+uGradeColor.w*warm;
          p.yz+=inputColor.yz*uCold.y*cool+uWarm.xy*warm;
        }else p.yz+=uWarm.xy*L;
        if(uGrade.x>10.5)p.yz=inputColor.yz;
        if(uGrade.x>9.5 && uClarity>0.){
          vec3 env=texture2D(uBlur,vec2(uMirror>.5 ? 1.-q.x : q.x,q.y)).rgb;
          p.x+=uClarity*(L-lab(env).x)*(uGrade.z-uGrade.y);
        }
        e=0.;
      }
      if (monoLight >= 0.) { p = vec3(monoLight,0.,0.); e = 0.; }
      if (uPhoto81 > .5) { response81(p, inputColor, q, raw); e = 0.; }
      vec2 c = uv - .5;
      p.x *= 1. - uVig * dot(c, c) * 2.2;
      float gcells = uGrain.y * uScale;
      if (uGrain.x > 0. && uGrainFine.x > 0.) {
        // «Grano por octavas.» El grano de una película no tiene un tamaño: tiene puntos vivos de un punto de
        // ancho, y grumos de dos, de cuatro y de ocho. Una sola capa de grumos suaves medía lo mismo en conjunto,
        // pero a la vista era otra cosa (gusanitos grises): aquí cada tamaño lleva la energía que se le midió a
        // la referencia. Cada capa es una nube continua (ver «cloud»), girada respecto a las demás para que
        // las mallas no coincidan: a su tamaño de origen el punto fino es de un píxel, vivo; en una salida más
        // ancha crece redondo, sin cuadros. Y parte del grano es de color (las nubes de tinte no caen juntas
        // en las tres capas).
        float fine = uGrainFine.x * uScale, px = uRes.x / fine;
        vec2 g0 = uv * vec2(fine, fine / aspect);
        float g = uGrainOct.x * grainLayer(g0, px, uSeed + 3.1)
          + uGrainOct.y * grainLayer(mat2(.9397, -.3420, .3420, .9397) * g0 * .5, px * 2., uSeed + 17.7)
          + uGrainOct.z * grainLayer(mat2(.7660, -.6428, .6428, .7660) * g0 * .25, px * 4., uSeed + 31.3)
          + uGrainOct.w * grainLayer(mat2(.5, -.8660, .8660, .5) * g0 * .125, px * 8., uSeed + 53.9);
        float gl = clamp(p.x, 0., 1.);
        float gt = gl < .3 ? mix(uGrainTone.x, uGrainTone.y, clamp((gl - .075) / .225, 0., 1.)) : gl < .6 ? mix(uGrainTone.y, uGrainTone.z, (gl - .3) / .3) : mix(uGrainTone.z, uGrainTone.w, clamp((gl - .6) / .275, 0., 1.));
        // En la salida anclada, la conversión a pantalla vuelve a amplificar el ruido.
        float hold = min(uGrain.x * gt, gl * 1.2) / uGrain.x * (uSoftDetail > .5 && uPhoto81 > 1.5 ? .36 : 1.);
        p.x += g * hold;
        if (uGrainFine.y > 0.) {
          vec2 ca = mat2(.9848, -.1736, .1736, .9848) * g0 * .5;
          p.yz += vec2(grainLayer(ca, px * 2., uSeed + 71.1), grainLayer(ca, px * 2., uSeed + 97.3)) * uGrainFine.y * hold;
        }
      } else if (uGrain.x > 0.) {
        // (grumos redondos, no cuadros: el valor de cada esquina de la celda, mezclado con suavidad; el
        //  1.5 devuelve la fuerza que la mezcla quita)
        vec2 gp = uv * vec2(gcells, gcells / aspect), gi = floor(gp), gf = gp - gi;
        gf = gf * gf * (3. - 2. * gf);
        float g = mix(mix(hash(gi + uSeed), hash(gi + vec2(1., 0.) + uSeed), gf.x), mix(hash(gi + vec2(0., 1.) + uSeed), hash(gi + vec2(1., 1.) + uSeed), gf.x), gf.y);
        // (su fuerza según la luz del punto, por los cuatro tramos medidos —centros en .075, .3, .6 y
        //  .875—; y nunca más de lo que el punto tiene de luz: en el negro absoluto no hay grano, y el
        //  grano no lo levanta —recortado en el negro, sumaba de media y el negro salía lechoso—)
        float gl = clamp(p.x, 0., 1.);
        float gt = gl < .3 ? mix(uGrainTone.x, uGrainTone.y, clamp((gl - .075) / .225, 0., 1.)) : gl < .6 ? mix(uGrainTone.y, uGrainTone.z, (gl - .3) / .3) : mix(uGrainTone.z, uGrainTone.w, clamp((gl - .6) / .275, 0., 1.));
        p.x += (g - .5) * min(uGrain.x * gt, gl * 1.2) * 1.5;
      }
      // El umbral del tramado en este punto.
      float thr = .5, fr = uDither.y * uScale;
      vec2 w = uv * vec2(1., 1. / aspect);
      if (uBandRange.y > 0. && cells <= 0.) w -= .5 / uRes.x;
      vec2 r = vec2(cos(uDither.z) * w.x + sin(uDither.z) * w.y, -sin(uDither.z) * w.x + cos(uDither.z) * w.y) * fr * 6.2831853;
      if (uDither.x > 3.5) thr = hash(floor(uv * vec2(fr, fr / aspect)) + uSeed * .37);
      // (los umbrales tienen que repartirse por igual entre 0 y 1: solo así un tono t deja tinta en la
      //  fracción t de la superficie. Un coseno no lo hace —pasa más tiempo cerca de sus extremos—: las
      //  líneas van con onda triangular y los puntos con la suma de cosenos pasada por su propio reparto)
      else if (uDither.x > 2.5) thr = abs(2. * fract(r.x / 6.2831853 + .137) - 1.);   // (el desfase evita que un tono caiga justo sobre un umbral)
      else if (uDither.x > 1.5) { float s = .5 * (cos(r.x) + cos(r.y)), s2 = s * s; thr = .5 + .5 * s * (1.5288 + s2 * (-1.0589 + .5301 * s2)); }
      else if (uDither.x > .5) thr = bayer4(cells > 0. ? cellIndex : floor(uv * vec2(fr, fr / aspect))) + .03125;
      vec3 col;
      if (uLimited > .5) {
        // Paleta cerrada: las tintas más cercanas (en OKLab, que es como se parecen los colores), y el
        // tramado decide entre ellas. CUÁNTA superficie ocupa cada una se calcula en RGB de pantalla:
        // así el promedio de la trama es el tono pedido, igual que en la referencia (en OKLab, que es
        // curvo, las rayas y los puntos salían más delgados que los de la imagen copiada).
        float d1 = 100., d2 = 100., d3 = 100.;                       // (100 y no 1e9: cabe en precisión media)
        vec3 k1 = uPalRgb[0], k2 = uPalRgb[0], k3 = uPalRgb[0];
        for (int i = 0; i < 8; i++) {
          if (float(i) >= uPalN) break;
          vec3 dd = p - uPal[i];
          float d = dot(dd, dd);
          if (d < d1) { d3 = d2; k3 = k2; d2 = d1; k2 = k1; d1 = d; k1 = uPalRgb[i]; }
          else if (d < d2) { d3 = d2; k3 = k2; d2 = d; k2 = uPalRgb[i]; }
          else if (d < d3) { d3 = d; k3 = uPalRgb[i]; }
        }
        vec3 e1 = k2 - k1, e2 = k3 - k1, rr = rgb(p) - k1;
        float g11 = dot(e1, e1), g12 = dot(e1, e2), g22 = dot(e2, e2), det = g11 * g22 - g12 * g12;
        if (uPalN > 2.5 && det > 1e-5) {
          // Con tres tintas o más, un color que cae ENTRE tres (una piel entre rojo, amarillo y azul) se
          // reparte entre las tres según su posición en ese triángulo; con solo las dos más cercanas se
          // perdía la tercera y el tono se torcía.
          float r1 = dot(rr, e1), r2 = dot(rr, e2);
          float w2 = clamp((g22 * r1 - g12 * r2) / det, 0., 1.), w3 = clamp((g11 * r2 - g12 * r1) / det, 0., 1.);
          float w1 = max(0., 1. - w2 - w3), s = max(w1 + w2 + w3, 1e-5);
          w1 /= s; w2 /= s;
          float t1 = mix(step(.5, w1), w1, uDither.w), t2 = mix(step(.5, w1 + w2), w1 + w2, uDither.w);
          col = thr < t1 ? k1 : (thr < t2 ? k2 : k3);
        } else {
          float t = clamp(dot(rr, e1) / max(g11, 1e-5), 0., 1.);
          col = t > mix(.5, thr, uDither.w) ? k2 : k1;
        }
        if (uBand > .5) {
          float level = clamp(inkLevel, 0., 1.);
          float first = step(.000001, uOutline), count = uPalN - first;
          float index = first + floor(min(level, .9999) * count);
          if(uBandModel.x>.5 && uDither.x<.5 && cells<=0. && uPalN<2.5) index=step(uBandModel.y,level);
          if (uDither.x > .5) {
            float shade = level * (uPalN - 1.);
            float threshold = thr;
            if (uDither.x > 2.5 && uDither.x < 3.5) threshold = .5 + .5 * cos(r.x);
            if (uDither.x > 1.5 && uDither.x < 2.5) threshold = .5 + .25 * (cos(r.x) + cos(r.y));
            index = floor(shade) + step(threshold, fract(shade));
          }
          if (cells>0. && uDither.x<.5) {
            vec3 inputLab=uBandModel.x>.5 ? cellLab : lab(raw);
            float nearest=10.;
            for (int i=0; i<8; i++) {
              if (float(i)>=uPalN) break;
              vec3 delta=vec3(level,inputLab.yz)-uPal[i];
              float dist=4.*delta.x*delta.x+dot(delta.yz,delta.yz);
              if(dist<nearest){nearest=dist;index=float(i);}
            }
          }
          for (int i = 0; i < 8; i++) if (abs(float(i) - min(uPalN - 1., index)) < .5) col = uPalRgb[i];
        }
        // (con tinta plana la línea está o no está: «uEdge» dice a partir de qué salto de luz se pinta
        //  —con poco, solo los bordes más marcados—; antes se comparaba fuerza × salto con ½, y una
        //  referencia con líneas medidas por debajo de 0,5 no pintaba ninguna)
        if (uOutline > 0.) {
          vec2 offset = vec2(uOutline, uOutline*aspect)/uScale;
          float count = uPalN-1., band = floor(min(inkLevel,.9999)*count);
          float border = 0.;
          for (int i=0; i<8; i++) {
            if(i>=4 && !prefiltered)break;
            vec2 signUV = vec2(i==0 || i==2 ? -1. : 1., i<2 ? -1. : 1.);
            if(i>=4)signUV=i==4 ? vec2(-1.,0.) : i==5 ? vec2(1.,0.) : i==6 ? vec2(0.,-1.) : vec2(0.,1.);
            vec2 sideUV=q+signUV*offset;
            vec3 side = source(sideUV);
            float other = texture2D(uTone, vec2(clamp(lab(side).x,.002,.998),.5)).r;
            if (uBandRange.y > 0.) other=clamp((lab(side).x-uBandRange.x)*uBandRange.y,0.,1.);
            if(prefiltered){
              float light=dot(texture2D(uBlur,vec2(uMirror>.5 ? 1.-sideUV.x : sideUV.x,sideUV.y)).rg,vec2(1.,1./255.));
              other=clamp((light-uBandRange.x)*uBandRange.y,0.,1.);
            }
            if (abs(floor(min(other,.9999)*count)-band)>.5 || (uBandRange.y<=0. && length(side-src)>.24)) border=1.;
          }
          col = mix(col, uPalRgb[0], border);
        } else col = mix(col, uPalRgb[0], uEdge > 0. ? step(mix(.7, .12, uEdge), eg) : 0.);
      } else {
        // Color continuo: la trama, si la hay, modula la luz.
        p.x += (thr - .5) * uDither.w * .34 * step(.5, uDither.x);
        col = rgb(mix(p, uInk, e)); if (uPhoto81 > 1.5) col = display81(col);
      }
      if (uBandRange.z > 0.) col *= uBandRange.z;
      if (uCA != 0. && uGrade.x < .5) col = mix(separated, col, .35);
      if (uPrint > .5) {
        if(uGrade.x>6.5){
          vec3 dye=lab(src);
          dye.x=mix(uGrade.y,uGrade.z,dye.x); dye.yz*=uGrade.w;
          src=rgb(dye);
        }
        float black = .8*(1.-max(src.r,max(src.g,src.b)));
        vec4 cover = vec4(clamp((1.-src-black)/max(.01,1.-black),0.,1.),black);
        col = uPaper;
        for (int i=0; i<4; i++) {
          vec2 axis = vec2(cos(uAngles[i]),sin(uAngles[i]));
          vec2 phase = vec2(dot(w,axis),dot(w,vec2(-axis.y,axis.x)))*fr*6.2831853;
          float wave = .5 + .25*(cos(phase.x)+cos(phase.y));
          if (wave < cover[i]) col *= uProcess[i]/max(uPaper,vec3(.02));
        }
      }
      if (uReveal < 1.) {                                          // el revelado: la cámara de antes se va por la derecha
        float edge = uReveal * 1.08 - .04;
        col = mix(col, raw, step(edge, uv.x));
        col += vec3(.75, 1., .85) * smoothstep(.012, 0., abs(uv.x - edge));
      }
      gl_FragColor = vec4(col, 1.);
    }`;

  // Las pasadas de la luz (suavidad antes de pintar el look, resplandor después): copiar reduciendo,
  // quedarse con lo que brilla, desenfocar a lo largo de un eje y sumar. Todo en luz lineal.
  const VERT2 = 'attribute vec2 aPos; varying vec2 vT; void main() { vT = aPos * .5 + .5; gl_Position = vec4(aPos, 0., 1.); }';
  const FRAG2 = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    varying vec2 vT;
    uniform sampler2D uA, uB;
    uniform vec4 uBox;             // qué parte de la entrada se copia: origen y tamaño
    uniform vec2 uStep;            // al copiar, lo que mide un punto de la salida en la entrada; al desenfocar, el paso
    uniform float uMode, uFrom, uEnergy;
    uniform vec3 uGain;            // al sumar el resplandor: cuánto de cada canal (la halación puede ser roja)
    uniform float uK[5];           // los pesos del desenfoque (centro y cuatro a cada lado)
    vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }
    vec3 enc(vec3 c) { return pow(clamp(c, 0., 1.), vec3(1. / 2.2)); }
    vec3 perceptual(vec3 c){
      c=lin(c);
      vec3 m=pow(vec3(dot(c,vec3(.41222147,.53633254,.05144599)),dot(c,vec3(.21190350,.68069955,.10739696)),
                       dot(c,vec3(.08830246,.28171884,.62997870))),vec3(1./3.));
      return vec3(dot(m,vec3(.21045426,.79361779,-.00407205)),dot(m,vec3(1.9779985,-2.4285922,.4505937)),dot(m,vec3(.025904,.782772,-.808676)));
    }
    void main() {
      vec3 s = vec3(0.);
      if(uMode>5.5){
        vec2 cell=floor(vT*uGain.xy),pixels=uBox.zw/uStep;
        vec2 start=ceil(cell*pixels/uGain.xy-.0001),end=ceil((cell+1.)*pixels/uGain.xy-.0001);
        vec2 span=max(end-start,vec2(1.)),steps=min(span,vec2(16.));
        vec3 sum=vec3(0.);
        for(int y=0;y<16;y++){if(float(y)>=steps.y)break;
          for(int x=0;x<16;x++){if(float(x)>=steps.x)break;
            vec2 at=start+floor((vec2(float(x),float(y))+.5)*span/steps)+.5;
            sum+=perceptual(texture2D(uA,uBox.xy+at*uStep).rgb);
          }
        }
        vec3 p=sum/(steps.x*steps.y);
        float z=clamp(p.x,0.,1.)*255.;gl_FragColor=vec4(floor(z)/255.,fract(z),p.yz+.5);return;
      }
      if(uMode>3.5){
        float value=0.;
        for(int i=-3;i<=3;i++){
          float j=abs(float(i)),weight=j<.5 ? 7. : j<1.5 ? 6. : j<2.5 ? 3. : 1.;
          vec3 c=texture2D(uA,uBox.xy+vT*uBox.zw+float(i)*uStep).rgb;
          value+=weight*(uMode<4.5 ? perceptual(c).x : dot(c.rg,vec2(1.,1./255.)));
        }
        float scaled=clamp(value/27.,0.,1.)*255.;
        gl_FragColor=vec4(floor(scaled)/255.,fract(scaled),0.,1.);return;
      }
      ${shoulder81()}
      if (uMode > .5 && uMode < 1.5) {
        s = lin(texture2D(uA, vT).rgb) * uK[0];
        for (int i = 1; i < 5; i++) s += (lin(texture2D(uA, vT + uStep * float(i)).rgb) + lin(texture2D(uA, vT - uStep * float(i)).rgb)) * uK[i];
      } else {
        vec2 q = uBox.xy + vT * uBox.zw;
        for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
          vec3 c = lin(texture2D(uA, q + (vec2(float(i), float(j)) - 1.5) * .25 * uStep).rgb);
          if (uMode > 1.5) c *= smoothstep(uFrom, 2. * uFrom, uEnergy * dot(c, vec3(.2126, .7152, .0722)));
          s += c;
        }
        s /= 16.;
      }
      gl_FragColor = vec4(enc(s), 1.);
    }`;
  const G = { canvas: null, gl: null, u: null, src: null, tone: null, ramp: null, failed: false, lost: 0 };
  function ensureGl() {
    if (G.gl) return true;
    if (G.failed) return false;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 16;
      const opts = { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'low-power' };   // (lo pintado se lee en el mismo turno: no hace falta conservarlo)
      const gl = canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
      if (!gl) throw new Error('CLON: sin WebGL');
      canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); G.lost++; G.gl = null; G.canvas = null; G.look = null; });
      const shader = (type, text) => { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('CLON: ' + gl.getShaderInfoLog(s)); return s; };
      const program = (vert, frag) => {
        const pr = gl.createProgram();
        gl.attachShader(pr, shader(gl.VERTEX_SHADER, vert)); gl.attachShader(pr, shader(gl.FRAGMENT_SHADER, frag));
        gl.bindAttribLocation(pr, 0, 'aPos');
        gl.linkProgram(pr);
        if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error('CLON: ' + gl.getProgramInfoLog(pr));
        return pr;
      };
      const prog = program(VERT, FRAG), post = program(VERT2, FRAG2), v = {};
      gl.useProgram(post);
      for (const name of ['uA', 'uB', 'uBox', 'uStep', 'uMode', 'uGain', 'uFrom', 'uEnergy', 'uK']) v[name] = gl.getUniformLocation(post, name);
      gl.uniform1i(v.uA, 4); gl.uniform1i(v.uB, 5);
      gl.useProgram(prog);
      G.quad = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, G.quad);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      const tex = (unit, filter) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
      G.colors81 = tex(4, gl.LINEAR); G.src = tex(0, gl.LINEAR); G.tone = tex(1, gl.LINEAR); G.ramp = tex(2, gl.LINEAR); G.lut = tex(3, gl.LINEAR); G.table = null; G.mask = tex(7, gl.LINEAR); G.maskSeq = -1;
      const u = {};
      for (const name of ['uLocal81','uDetail81','uBase81','uKey81','uColors81','uPhoto81','uSoftDetail','uHeadroom','uGrade','uGradeColor','uCold','uWarm','uBandModel','uBandRange', 'uResponse', 'uCA', 'uOutline', 'uPrint', 'uAngles', 'uPaper', 'uProcess', 'uNatural', 'uClarityMax', 'uGrainOct', 'uGrainFine', 'uBand', 'uSrc', 'uTone', 'uRamp', 'uCrop', 'uRes', 'uMirror', 'uCells', 'uScale', 'uSeed', 'uReveal', 'uAim', 'uLimited', 'uEdge', 'uVig', 'uSat', 'uRampMix', 'uGround', 'uLut', 'uOt', 'uMask', 'uBack', 'uPalN', 'uFlat', 'uPal', 'uPalRgb', 'uInk', 'uDither', 'uGrain', 'uGrainTone', 'uChroma', 'uBlur', 'uClarity']) u[name] = gl.getUniformLocation(prog, name);
      gl.uniform1i(u.uSrc, 0); gl.uniform1i(u.uTone, 1); gl.uniform1i(u.uRamp, 2); gl.uniform1i(u.uLut, 3); gl.uniform1i(u.uMask, 7); gl.uniform1i(u.uBlur, 5); gl.uniform1i(u.uLocal81, 3);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      G.canvas = canvas; G.gl = gl; G.u = u; G.look = null; G.sceneAt = -1; G.prog = prog; G.post = post; G.v = v; G.fb = {}; G.program = program; G.env81 = null;
      return true;
    } catch (error) { G.failed = true; G.gl = null; G.canvas = null; console.warn(String(error && error.message || error)); return false; }
  }
  function release() {
    if (G.gl) { const ext = G.gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); }
    G.gl = null; G.canvas = null; G.look = null;
  }

  // La curva de tonos: a cada nivel de luz de la escena, el de la referencia que ocupa su mismo puesto.
  const TYPES = { none: 0, bayer: 1, dot: 2, line: 3, noise: 4 };
  // Con una sola referencia se conocen las tintas y su orden, pero no la exposición
  // original. En tinta plana anclamos el rango a las sombras y luces de la escena.
  // En color continuo conservamos la exposición y solo acercamos sus extremos.
  function transferCurve(look, hist, out) {
    const sum = hist.reduce((a, b) => a + b, 0);
    const quantile = q => {
      let cum = 0;
      for (let i = 0; i < hist.length; i++) {
        if (hist[i] && cum + hist[i] >= q * sum) return (i + (q * sum - cum) / hist[i]) / hist.length;
        cum += hist[i];
      }
      return q;
    };
    const lo = quantile(0.03), hi = quantile(0.97);
    const black = look.cdf[0], white = look.cdf[32];
    const clipped = look.chroma < 0.012 && black < 0.035 && white > 0.95;
    for (let i = 0; i < 256; i++) {
      const L = i / 255;
      let t;
      if (look.bandPal) {
        t = (L - lo) / Math.max(0.34, hi - lo);
      } else if (clipped) {
        // Una copia de clave alta conserva unos medios mucho más claros que
        // un negativo de contraste duro al que se le han cortado las sombras.
        const knee = look.cdf[8] < 0.055 ? 0.30 : 0.21;
        t = clamp((L - knee) / (1 - 2*knee), 0, 1);
        t = t * t * (3 - 2 * t);
        if (look.cdf[3]>0.12 && look.cdf[16]>0.62)
          t = clamp((L-0.10)/0.74,0,1);
      } else {
        const low = clamp(black - 0.13, -0.12, 0.18);
        const high = clamp(white - 0.96, -0.22, 0.04);
        t = L + low * (1 - L) + high * L;
        if (black<0.06 && white<0.9 && look.cdf[28]<0.8 &&
            (look.cdf[3]<0.025 || (look.glow && look.cdf[3]-black<0.11))) {
          t = clamp((L - 0.39) / 0.51, 0, 1);
          t = white * t * t * (3 - 2 * t);
        }
        t += 0.05 * (L - 0.5 * (lo + hi)) * L * (1 - L);
      }
      out[i] = Math.round(255 * clamp(t, 0, 1));
    }
    return out;
  }

  // La luz de la escena se lleva a la de la referencia por NUEVE puestos de su reparto (el más oscuro, el 2 %,
  // 10 %, 25 %, la mitad, 75 %, 90 %, 98 % y el más claro), con rectas entre ellos. Puesto a puesto del todo
  // (los 600) copiaba también la COMPOSICIÓN de la referencia: una mancha plana suya es un escalón en la curva,
  // y un degradado suave de la escena salía en bandas. Con nueve, la curva lleva la clave, el contraste y las
  // luces de la referencia, y no sus manchas.
  // Dónde cae cada puesto en la escena: casi del todo donde cae en una escena corriente (fijo: la imagen no
  // bombea al mover la cámara, y lo claro de verdad sale más claro), y una cuarta parte donde cae en la escena
  // que hay delante (su 2 %, su mitad…: un cuarto en penumbra no sale todo en la sombra de la referencia).
  // Y la curva ni salta ni se aplana del todo: donde la referencia tiene un hueco entre dos tonos (el morado
  // y el naranja de una lámpara) el paso se da en rampa, y donde es casi plana la escena conserva algo de su
  // relieve. Los dos topes van centrados (la media de limitar hacia arriba y hacia abajo): el paso no se corre.
  const CLONE = { scene: 0.25, max: 4, min: 0.2, clarity: 0.1 };
  const CLONE_AT = [0, 0.02, 0.1, 0.25, 0.5, 0.75, 0.9, 0.98, 1];
  // (una escena corriente: su luz repartida en campana entre .02 y .98; aquí, la luz de cada puesto)
  const CLONE_USUAL = CLONE_AT.map(r => 0.02 + 0.96 * (0.5 - Math.sin(Math.asin(1 - 2 * r) / 3)));
  const cloneWork = { t: new Float32Array(256), f: new Float32Array(256), b: new Float32Array(256), x: new Float32Array(9), y: new Float32Array(9) };
  function cloneCurve(look, sceneHist, out, follow) {
    const scene = follow == null ? CLONE.scene : follow;
    const bins = sceneHist.length, cum = new Float32Array(bins + 1), { t, f, b, x, y } = cloneWork, K = CLONE_AT.length;
    for (let k = 0; k < bins; k++) cum[k + 1] = cum[k] + 0.25 * sceneHist[Math.max(0, k - 1)] + 0.5 * sceneHist[k] + 0.25 * sceneHist[Math.min(bins - 1, k + 1)];
    const total = cum[bins], q = cloneTones(look), top = q.length - 1;
    for (let j = 0, k = 0; j < K; j++) {
      // (los dos extremos de la escena, sin su 0,2 % más oscuro ni más claro: un punto suelto no es el negro)
      const want = clamp(CLONE_AT[j], 0.002, 0.998) * total;
      while (k < bins - 1 && cum[k + 1] < want) k++;
      const here = total > 0 ? (k + (cum[k + 1] > cum[k] ? (want - cum[k]) / (cum[k + 1] - cum[k]) : 0.5)) / bins : CLONE_USUAL[j];
      x[j] = CLONE_USUAL[j] + (here - CLONE_USUAL[j]) * scene;
      if (j && x[j] < x[j - 1] + 0.004) x[j] = x[j - 1] + 0.004;
      const pos = CLONE_AT[j] * top, lo = Math.min(top - 1, pos | 0);
      y[j] = q[lo] + (q[lo + 1] - q[lo]) * (pos - lo);
    }
    for (let i = 0, j = 0; i < 256; i++) {
      const L = i / 255;
      while (j < K - 2 && L > x[j + 1]) j++;
      t[i] = y[j] + (y[j + 1] - y[j]) * clamp((L - x[j]) / (x[j + 1] - x[j]), 0, 1);
    }
    const up = CLONE.max / 255, down = CLONE.min / 255;
    f[0] = t[0]; for (let i = 1; i < 256; i++) f[i] = Math.min(t[i], f[i - 1] + up);
    b[255] = t[255]; for (let i = 254; i >= 0; i--) b[i] = Math.max(t[i], b[i + 1] - up);
    for (let i = 0; i < 256; i++) t[i] = 0.5 * (f[i] + b[i]) - down * i;
    f[0] = t[0]; for (let i = 1; i < 256; i++) f[i] = Math.max(t[i], f[i - 1]);
    b[255] = t[255]; for (let i = 254; i >= 0; i--) b[i] = Math.min(t[i], b[i + 1]);
    for (let i = 0; i < 256; i++) out[i] = Math.round(255 * clamp(0.5 * (f[i] + b[i]) + down * i, 0, 1));
    return out;
  }
  function toneCurve(look, sceneHist, amount, out) {
    if (!look.exact && clones(look)) return cloneCurve(look, sceneHist, out);
    if (look.absoluteTone && !look.exact) return transferCurve(look, sceneHist, out);
    const bins = sceneHist.length, cum = new Float32Array(bins + 1);
    // El histograma de la escena sale de pocos puntos: se suaviza un paso antes de acumularlo.
    for (let k = 0; k < bins; k++) cum[k + 1] = cum[k] + 0.25 * sceneHist[Math.max(0, k - 1)] + 0.5 * sceneHist[k] + 0.25 * sceneHist[Math.min(bins - 1, k + 1)];
    const total = cum[bins], cdf = look.cdf;
    const at = q => { const pos = clamp(q, 0, 1) * 32, lo = Math.min(31, pos | 0); return cdf[lo] + (cdf[lo + 1] - cdf[lo]) * (pos - lo); };
    // Una referencia casi toda de un tono (un cartel blanco con poca tinta) no se copia nivel a nivel:
    // lavaría la escena entera. Se copian solo sus extremos, y la escena conserva su propio reparto.
    const p05 = at(0.05), p50 = at(0.5), p95 = at(0.95), extreme = p95 - p50 < 0.06 || p50 - p05 < 0.06, lo02 = at(0.02), hi98 = at(0.98);
    const m = new Float32Array(256), flatOk = new Uint8Array(256), ground = look.ground && look.back ? look.ground[0] : null;
    // (en la prueba de parecido la «escena» es la propia referencia sin estilo: se copia nivel a nivel, sin topes)
    if (look.exact) {
      for (let i = 0; i < 256; i++) { const pos = i / 255 * bins, k = Math.min(bins - 1, pos | 0); out[i] = Math.round(255 * clamp(total > 0 ? at((cum[k] + (cum[k + 1] - cum[k]) * (pos - k)) / total) : i / 255, 0, 1)); }
      return out;
    }
    let first = 0, last = 255;
    for (let i = 0; i < 256; i++) {
      // el puesto de este nivel en la escena: 0 para el negro, 1 para el blanco (sin levantar el negro)
      const pos = i / 255 * bins, k = Math.min(bins - 1, pos | 0);
      const rank = total > 0 ? (cum[k] + (cum[k + 1] - cum[k]) * (pos - k)) / total : i / 255;
      const matched = extreme ? lo02 + (hi98 - lo02) * Math.pow(rank, 0.9) : at(rank);
      // (el tramo que en la referencia es fondo —negro o blanco absoluto— va entero a ese tono: si se
      //  quedara a medias, el negro salía gris azulado)
      // (o más allá: con fondo negro, todo lo que caiga por debajo de él también es fondo)
      const onGround = ground != null && (Math.abs(matched - ground) < 0.03 || (ground < 0.5 ? matched < ground : matched > ground));
      m[i] = i / 255 + (matched - i / 255) * (onGround ? 1 : amount);
      flatOk[i] = onGround ? 1 : 0;
      if (rank < 0.002) first = i; if (rank < 0.998) last = i;
    }
    // Tope de pendiente: ningún tramo de la curva se estira más de 2,4× ni se aplasta por debajo de
    // 0,35× (sin él, una escena con un pico en su histograma daba saltos de 20× y la imagen parpadeaba).
    // El suelo solo cuenta entre el tono más oscuro y el más claro de la escena: fuera no hay nada que
    // aplastar, y darle pendiente a esos tramos se la quitaba a los que sí tienen imagen.
    const span = m[255] - m[0], mean = span / 255, min = Math.min(0.35 / 255, mean * 0.6), max = Math.max(2.4 / 255, mean * 1.4), d = new Float32Array(255);
    // El tramo del fondo no entra en el reparto: es plano y se queda plano. (Antes, cuando el tope
    // dejaba la curva corta, lo que faltaba se repartía entre todos los tramos, el del fondo incluido,
    // y un negro absoluto salía gris oscuro.) Si con el tope no se llega arriba, con fondo se afloja el
    // tope: ahí importa más que el negro sea negro y la figura llegue a su luz.
    const onRun = i => flatOk[i] && flatOk[i + 1], floor = i => (i >= first && i <= last && !onRun(i) ? min : 0);
    let cap = max;
    for (let widen = 0; widen < 5; widen++) {
      for (let i = 0; i < 255; i++) d[i] = onRun(i) ? 0 : clamp(m[i + 1] - m[i], floor(i), cap);
      let sum = 0;
      for (let pass = 0; pass < 4; pass++) {
        let room = 0;
        sum = 0;
        for (let i = 0; i < 255; i++) sum += d[i];
        const need = span - sum;
        if (Math.abs(need) < 1e-5) break;
        for (let i = 0; i < 255; i++) room += onRun(i) ? 0 : need > 0 ? cap - d[i] : d[i] - floor(i);
        if (room < 1e-7) break;
        const k = Math.min(1, Math.abs(need) / room);
        for (let i = 0; i < 255; i++) if (!onRun(i)) d[i] += need > 0 ? (cap - d[i]) * k : -(d[i] - floor(i)) * k;
      }
      sum = 0;
      for (let i = 0; i < 255; i++) sum += d[i];
      if (ground == null || span - sum < 0.01) break;
      cap *= 1.6;
    }
    for (let i = 0, v = m[0]; i < 256; i++) {
      out[i] = Math.round(255 * clamp(v, 0, 1));
      if (i < 255) v += d[i];
    }
    return out;
  }
  function loadLook(look) {
    const gl = G.gl, u = G.u, K = Math.min(8, look.palette.length);
    const pal = new Float32Array(24);
    for (let k = 0; k < K; k++) pal.set(look.palette[k], k * 3);
    gl.uniform3fv(u.uPal, pal);
    const palRgb = new Float32Array(24);
    for (let k = 0; k < K; k++) { const c = fromLab(look.palette[k][0], look.palette[k][1], look.palette[k][2]); palRgb[k * 3] = c[0] / 255; palRgb[k * 3 + 1] = c[1] / 255; palRgb[k * 3 + 2] = c[2] / 255; }
    gl.uniform3fv(u.uPalRgb, palRgb);
    gl.uniform4f(u.uGrade,0,0,0,0);
    gl.uniform3f(u.uBandRange,0,0,0);
    gl.uniform2f(u.uBandModel,0,.5);
    gl.uniform4f(u.uResponse, 0, 0, 0, 0);
    gl.uniform1f(u.uPalN, K);
    gl.uniform3fv(u.uInk, look.palette[0]);
    gl.uniform1f(u.uLimited, look.limited ? 1 : 0);
    // En una foto policroma la mezcla de colores depende también del sujeto.
    // Conservar el croma de entrada evita importar el cielo de otra escena.
    const natural = look.absoluteTone && !look.limited && look.chroma > 0.035 && !look.ground && !ownColor(look)
      ? clamp((0.78 - look.byLight) * 2.8, 0, 0.95) : 0;
    // (quien clona el reparto pone sus colores: la croma de la escena no asoma)
    const cloned = clones(look);
    gl.uniform1f(u.uNatural, cloned ? 0 : look.ca ? Math.max(0.9, natural) : natural);
    gl.uniform1f(u.uCA, look.ca || 0);
    gl.uniform1f(u.uOutline, look.edgeW || 0);
    gl.uniform1f(u.uPrint, look.print && look.screen.type === 'cmyk' ? 1 : 0);
    if (look.print) {
      gl.uniform4fv(u.uAngles, look.print.angles);
      gl.uniform3fv(u.uPaper, look.print.paper.map(v => v/255));
      gl.uniform3fv(u.uProcess, look.print.inks.flat().map(v => v/255));
    }
    gl.uniform1f(u.uBand, look.bandPal ? 1 : 0);
    gl.uniform1f(u.uFlat, look.limited && look.screen.type === 'none' ? 1 : 0);
    gl.uniform1f(u.uCells, look.pixel || 0);
    gl.uniform4f(u.uDither, TYPES[look.screen.type] || 0, look.screen.freq || 0, look.screen.angle || 0, look.screen.strength || 0);
    gl.uniform2f(u.uGrain, look.grain.amount || 0, look.grain.cells || 300);
    const gt = Array.isArray(look.grain.tone) && look.grain.tone.length === 4 ? look.grain.tone : [1, 1, 1, 1];
    gl.uniform4f(u.uGrainTone, gt[0], gt[1], gt[2], gt[3]);
    // («grano por octavas»: solo en imagen de tono continuo; con tintas contadas o píxel el grano hace de trama)
    const go = grainOctaves(look);
    gl.uniform4f(u.uGrainOct, go ? go.a[0] : 0, go ? go.a[1] : 0, go ? go.a[2] : 0, go ? go.a[3] : 0);
    gl.uniform2f(u.uGrainFine, go ? go.fine : 0, go ? go.color : 0);
    gl.uniform1f(u.uEdge, look.edge || 0);
    gl.uniform1f(u.uVig, look.vignette || 0);
    gl.uniform1f(u.uSat, look.sat == null ? 1 : look.sat);
    // (quien clona y tiene el color decidido por la luz lo toma entero de su rampa: con «rampMix» a .8 —el tope
    //  de las referencias de varias tintas— un quinto del color seguía siendo el de la escena)
    gl.uniform1f(u.uRampMix, cloned && (look.byLight >= 0.9 || (look.grade && BY_LIGHT.includes(look.grade[0]))) ? 1 : look.rampMix);
    if (look.ground && look.back) gl.uniform4f(u.uGround, look.ground[0], look.ground[1], look.ground[2], 1); else gl.uniform4f(u.uGround, 0, 0, 0, 0);
    gl.uniform2f(u.uOt, look.ot && !look.limited ? 1 : 0, otUse(look));
    const ramp = new Uint8Array(look.ramp.length * 4);
    look.ramp.forEach((p, k) => { ramp[k * 4] = Math.round(clamp(p[0] + 0.5, 0, 1) * 255); ramp[k * 4 + 1] = Math.round(clamp(p[1] + 0.5, 0, 1) * 255); ramp[k * 4 + 3] = 255; });
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, G.ramp);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, look.ramp.length, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, ramp);
  }
  // Pinta «source» con el look en el lienzo del sombreador (w × h). scene: histograma de luz y color medio.
  const toneBytes = new Uint8Array(256), cloudBytes = new Uint8Array(256), lutBytes = new Uint8Array(OT_N * OT_N * OT_N * 4);
  // Un lienzo intermedio (textura + su marco), del tamaño pedido.
  function target(name, w, h) {
    const gl = G.gl;
    let t = G.fb[name];
    if (!t) { t = G.fb[name] = { tex: gl.createTexture(), fb: gl.createFramebuffer(), w: 0, h: 0 }; gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, t.tex); for (const [k, val] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, val); }
    if (t.w !== w || t.h !== h) {
      gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, t.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
      t.w = w; t.h = h;
    }
    return t;
  }
  // Una pasada de la luz: de la textura «from» (y «plus», al sumar) al lienzo «to» (o a la salida).
  const kernel = new Float32Array(5);
  function pass(mode, from, to, w, h, o) {
    const gl = G.gl, v = G.v;
    gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.fb : null);
    gl.viewport(0, 0, w, h);
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, from);
    // (la segunda entrada se suelta cuando no se usa: si se quedara puesta la de un cuadro anterior y
    //  resultara ser el lienzo al que ahora se pinta, WebGL lo toma por leer y escribir a la vez y no pinta)
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, o.plus || null);
    const box = o.box || [0, 0, 1, 1];
    gl.uniform4f(v.uBox, box[0], box[1], box[2], box[3]);
    gl.uniform2f(v.uStep, o.step[0], o.step[1]);
    const gn = o.gain || 0; gl.uniform1f(v.uMode, mode); gl.uniform1f(v.uEnergy, o.energy || 1); gl.uniform3f(v.uGain, gn[0] == null ? gn : gn[0], gn[1] == null ? gn : gn[1], gn[2] == null ? gn : gn[2]); gl.uniform1f(v.uFrom, o.from || GLOW_FROM);
    if (o.sigma) { let sum = 0; for (let i = 0; i < 5; i++) { kernel[i] = Math.exp(-i * i / (2 * o.sigma * o.sigma)); sum += i ? 2 * kernel[i] : kernel[i]; } for (let i = 0; i < 5; i++) kernel[i] /= sum; gl.uniform1fv(v.uK, kernel); }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  // Cuando vuelve el mismo encuadre sí hay correspondencia entre los tonos.
  // Comparar el orden de los promedios locales evita confundirlo con otra
  // escena que simplemente tenga el mismo histograma global.
  function sceneLayout(data, w, h) {
    const sums = new Float32Array(36), edges = new Float32Array(36), counts = new Uint16Array(36);
    for (let y=0; y<h; y++) for (let x=0; x<w; x++) {
      const i=4*(y*w+x), k=Math.floor(6*y/h)*6+Math.floor(6*x/w);
      const dx=x+1<w?4:0, dy=y+1<h?4*w:0;
      let gradient=0;
      for(let c=0;c<3;c++) gradient=Math.max(gradient,Math.abs(data[i+c]-data[i+c+dx]),Math.abs(data[i+c]-data[i+c+dy]));
      edges[k]+=Math.min(100,gradient);
      sums[k]+=0.21*data[i]+0.72*data[i+1]+0.07*data[i+2]; counts[k]++;
    }
    const ranks = (sums,tolerance) => {
      const values=Array.from(sums,(v,i)=>v/Math.max(1,counts[i]));
      return values.map(v=>Math.round(15*values.reduce((n,t)=>n+(v>t+tolerance?1:v<t-tolerance?0:0.5),0)/36));
    };
    const luma=ranks(sums,2), shape=ranks(edges,0.4);
    return luma.map((v,i)=>(v<<4)|shape[i]);
  }
  function sameLayout(a,b) {
    const corr = shift => {
      let ab=0, aa=0, bb=0;
      for (let i=0;i<a.length;i++) {
        const x=((a[i]>>shift)&15)-7.5,y=((b[i]>>shift)&15)-7.5;
        ab+=x*y; aa+=x*x; bb+=y*y;
      }
      return aa>20 && bb>20 ? ab/Math.sqrt(aa*bb) : 0;
    };
    const luma=corr(4), shape=corr(0);
    return luma>0.82 || shape>0.82 || (luma>0.60 && shape>0.65);
  }
  const rangeProbe = {canvas:null, ctx:null};
  // La exposición se calcula sobre la misma superficie que se cuantiza:
  // luz filtrada para contornos, promedio perceptual por celda para mosaicos.
  function plateRange(source,crop,cells,contour,preview){
    const sw=source.videoWidth||source.naturalWidth||source.width,sh=source.videoHeight||source.naturalHeight||source.height;
    const length=Math.max(sw*crop[2],sh*crop[3]);
    // El visor sólo necesita los percentiles de exposición. La captura mide la placa completa.
    const cap=preview && !cells ? 96 : length>480 ? Math.min(480,Math.max(224,4*(cells||0))) : 480;
    const scale=Math.min(1,cap/length);
    const width=Math.max(1,Math.round(sw*crop[2]*scale)),height=Math.max(1,Math.round(sh*crop[3]*scale));
    const {ctx}=surface(rangeProbe,width,height);ctx.imageSmoothingEnabled=scale<1;
    ctx.drawImage(source,sw*crop[0],sh*crop[1],sw*crop[2],sh*crop[3],0,0,width,height);
    const data=ctx.getImageData(0,0,width,height).data,lab=new Float32Array(3);
    const nx=cells ? clamp(Math.round(cells),1,width) : width,ny=cells ? clamp(Math.round(cells*height/width),1,height) : height;
    const values=new Float32Array(nx*ny),counts=cells ? new Uint32Array(nx*ny) : null;
    for(let y=0,i=0;y<height;y++)for(let x=0;x<width;x++,i++){
      toLab(data[i*4],data[i*4+1],data[i*4+2],lab,0);
      if(cells){const j=Math.floor(y*ny/height)*nx+Math.floor(x*nx/width);values[j]+=lab[0];counts[j]++;}
      else values[i]=lab[0];
    }
    if(cells)for(let j=0;j<values.length;j++)values[j]/=Math.max(1,counts[j]);
    if(contour)blurPlane(values,width,height,1.2*scale);
    const bins=new Uint32Array(8192);
    for(const L of values)bins[clamp(Math.round(L*8191),0,8191)]++;
    const tail=Math.floor((cells ? .04 : .03)*values.length);
    let lo=0,hi=8191,left=0,right=0;
    while(lo<hi && left+bins[lo]<=tail)left+=bins[lo++];
    while(hi>lo && right+bins[hi]<tail)right+=bins[hi--];
    return [lo/8191,hi/8191];
  }

  function bandRange(source,crop,cells,precise) {
    const w=source.videoWidth || source.naturalWidth || source.width;
    const h=source.videoHeight || source.naturalHeight || source.height;
    const width=Math.round(cells || (precise ? Math.min(192,w) : 96)), height=Math.max(1,Math.round(width*h*crop[3]/(w*crop[2])));
    const {ctx}=surface(rangeProbe,width,Math.min(height,precise ? 200 : 160));
    ctx.imageSmoothingEnabled=!!cells;
    if (cells) ctx.imageSmoothingQuality='high';
    ctx.drawImage(source,w*crop[0],h*crop[1],w*crop[2],h*crop[3],0,0,width,ctx.canvas.height);
    const d=ctx.getImageData(0,0,width,ctx.canvas.height).data, levels=new Uint32Array(512);
    const lab=new Float32Array(3);
    for(let i=0;i<d.length;i+=4) {
      toLab(d[i],d[i+1],d[i+2],lab,0);
      levels[clamp(Math.round(lab[0]*511),0,511)]++;
    }
    const tail=(cells ? .04 : .03)*d.length/4;
    let lo=0,hi=511,below=0,above=0;
    while(lo<511 && below+levels[lo]<=tail) below+=levels[lo++];
    while(hi>0 && above+levels[hi]<=tail) above+=levels[hi--];
    return [lo/511,hi/511];
  }
  function draw(look, source, crop, w, h, scene, extra) {
    if (look.absoluteTone) {
      // La decisión se actualiza junto con la sonda (tres veces por segundo).
      if (G.layoutOf !== look || G.layoutAt !== scene.version) {
        G.layoutOf=look; G.layoutAt=scene.version;
        G.sourceHasColor=!!((look.transferV===2 || look.transferV===6) && !look.bandPal && scene.samples
          && scene.samples.some((v,i)=>i%3 && Math.abs(v)>.05));
        G.layoutMatches=!!(look.layout && scene.layout && sameLayout(look.layout,scene.layout));
        G.paired=G.layoutMatches;
        if (!G.paired && scene.samples && !look.print && !look.ca) {
          // Si la entrada ya está en las tintas medidas, el mapa por bandas
          // las cuantizaría por segunda vez. Evaluar en el espacio de color.
          const samples=scene.samples, stride=3*Math.max(1,Math.ceil(samples.length/192));
          let error=0, refError=0, count=0;
          const chromaBins=new Float32Array(24);
          let energy=0;
          for(let i=0;i<samples.length;i+=stride) {
            const L=samples[i], a=samples[i+1], b=samples[i+2];
            const index=clamp(Math.floor(L*look.ramp.length),0,look.ramp.length-1);
            const tint=look.ramp[index], bin=Math.min(7,Math.floor(L*8))*3;
            chromaBins[bin]+=a; chromaBins[bin+1]+=b; chromaBins[bin+2]++;
            energy+=a*a+b*b;
            error+=Math.hypot(a-tint[0],b-tint[1]);
            let nearest=Infinity;
            for(const ink of look.palette) nearest=Math.min(nearest,Math.hypot(L-ink[0],a-ink[1],b-ink[2]));
            refError+=nearest; count++;
          }
          for(let i=0;i<24;i+=3) if(chromaBins[i+2])
            energy-=(chromaBins[i]**2+chromaBins[i+1]**2)/chromaBins[i+2];
          const needsColor=!look.limited && look.chroma>0.04 && look.byLight<0.7 && energy/count < 0.45*look.chroma**2*(1-look.byLight);
          G.paired=needsColor || error/count<0.024 || refError/count<Math.max(0.023,look.error*1.3);
        }
      }
    }
    const gl = G.gl, u = G.u;
    if (G.canvas.width !== w || G.canvas.height !== h) { G.canvas.width = w; G.canvas.height = h; }
    gl.useProgram(G.prog);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, G.src);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    // El look y la curva de tonos solo se vuelven a subir cuando cambian (la escena se mide tres veces
    // por segundo, no treinta).
    const monochrome = (look.transferV === 2 || look.transferV === 6) && !look.bandPal && !look.exact && !extra.aim && !extra.back && !extra.mask
      && (G.sourceHasColor || look.transferV===6 && !G.layoutMatches);
    const paired = !!(look.absoluteTone && !monochrome && (look.exact || G.paired));
    // (un look aprendido con la v150 de una referencia de color propio trae un «grade» que deja el croma de
    //  la escena: no se le hace caso)
    const graded = !!(look.grade && scene.layout && look.layout && !look.exact && !extra.aim && !extra.mask
      && !G.layoutMatches && !(KEEPS_HUE.includes(look.grade[0]) && ownColor(look)) && !clones(look));
    if (G.graded!==graded || G.look !== look || G.pairedActive !== paired || G.monochrome !== monochrome) {
      loadLook(look);
      if (paired) { gl.uniform1f(u.uNatural,0); gl.uniform1f(u.uBand,0); gl.uniform1f(u.uOutline,0); }
      if (monochrome) {
        const q = look.cdf;
        // En una copia de alto contraste predominan los extremos; en una
        // copia de clave alta con negros separados suele sobrevivir el pie.
        const highKey = clamp((q[3]-.12)/.09,0,1)*clamp((q[16]-.52)/.16,0,1);
        const clipped = clamp((.15-q[8])/.12,0,1);
        const toe = (1-highKey)*(.23+.08*clipped)+highKey*.16;
        const shoulder = (1-highKey)*(.78-.11*clipped)+highKey*.84;
        if(look.transferV===6){
          const shadow=q.filter(v=>v<.018).length/q.length, paper=q.filter(v=>v>.982).length/q.length;
          gl.uniform4f(u.uResponse,.08+.10*Math.sqrt(shadow),.92-.10*Math.sqrt(paper),0,.35);
        }
        else gl.uniform4f(u.uResponse,toe,shoulder,highKey,1-highKey);
      }
      if (graded) {
        const d=look.grade, unit=i=>d[i]/255, op=i=>(unit(i)-.5)*.8;
        gl.uniform4f(u.uGrade,d[0],unit(1),unit(2),.5+unit(5));
        gl.uniform4f(u.uGradeColor,op(3)*.5,op(4)*.5,op(6)*.625,op(7)*.625);
        if(d[0]===7)gl.uniform4f(u.uGrade,1.25,unit(1),unit(2),.5+unit(5));
        if(d[0]===6) gl.uniform4f(u.uGrade,2.25,unit(1),unit(2),1);
        if(d[0]===5) gl.uniform4f(u.uGrade,7,unit(1),unit(2),.5+unit(5));
        if(look.linearLight && d[0]===3){

          const dark=look.cdf.filter(l=>l<.045).length/look.cdf.length;
          const spread=Math.hypot(op(9)-op(12),op(10)-op(13));
          const toe=.402+.05*clamp((.27-spread)/.18,0,1)+.022*(dark-.15);
          gl.uniform4f(u.uGrade,3.25,toe,toe+.47,1);
        }
        if(d[0]===1 && look.cdf[0]<.11 && look.cdf[16]<.45 && look.cdf[32]>.90 && (look.ca || look.glow || look.grain.amount>.03)){
          const strength=clamp(1-look.cdf[0]*4,.5,1);
          const toe=look.ca ? .085 : .18+.045*strength;
          const shoulder=look.ca ? .95 : look.linearLight ? .96 : .975;
          gl.uniform4f(u.uGrade,look.linearLight ? 6 : 5,toe,shoulder,look.ca ? .94 : .47);
        }
        gl.uniform3f(u.uCold,look.linearLight && d[0]===1 ? clamp(.5+unit(5),.82,1.12) : unit(8),op(9),op(10));
        gl.uniform3f(u.uWarm,unit(11),op(12),op(13));
        if(d[0]===11){
          gl.uniform1f(u.uVig,0);
          gl.uniform1f(u.uClarity,0);
        }
        if(d[0]>=8){
          gl.uniform4f(u.uGrade,d[0],unit(1),unit(2),.7+unit(8));
          gl.uniform3f(u.uCold,.5+unit(5),unit(9)*.40,0);
          gl.uniform3f(u.uWarm,op(12)*.25,op(13)*.25,0);
        }
      }
      G.graded=graded;
      G.monochrome=monochrome;
      G.look = look; G.pairedActive = paired; G.sceneAt = -1;
    }
    const anchored = !look.exact && !extra.plain && !extra.aim && !extra.mask && !!scene.samples && anchored81(look);
    if (G.sceneAt !== scene.version || scene.version == null || anchored !== G.anchored81) {
      // (otro look, u otra ruta, ya escribió en las texturas de luz y color: hay que volver a subirlas)
      if (G.sceneAt === -1 || anchored !== G.anchored81) G.sent81=null;
      G.anchored81 = anchored;
      if (look.transferV >= 2 && look.bandPal && !paired && !extra.mask && !extra.aim) {
        const precise=look.transferV>=3;
        const contour=look.transferV>=4 && !look.pixel && look.screen.type==='none';
        const [lo,hi] = look.transferV>=4 ? plateRange(source,crop,look.pixel,contour,extra.preview && look.transferV>=5) : bandRange(source,crop,look.pixel,precise);
        if(precise){
          const binary=!look.pixel && look.screen.type==='none' && look.palette.length===2;
          const threshold=binary ? clamp((look.palette[0][0]**1.36+look.palette[1][0]**1.36)*.5,.43,.55) : .5;
          gl.uniform2f(u.uBandModel,look.transferV>=4 ? 2 : 1,look.transferV>=4 ? .72*threshold+.28*.5 : threshold);
        }
        gl.uniform3f(u.uBandRange,lo,1/Math.max(.05,hi-lo),look.inkLift ? Math.pow(1+look.inkLift/255,3/2.2) : 1);
      }
      if (!anchored) updateTone(look, scene, paired);
      G.sceneAt = scene.version == null ? -1 : scene.version;
      if (!anchored && look.ot && !look.limited && scene.samples && otUse(look) > 0.01) {
        // El transporte usa la nube llevada por completo a la luz de la referencia.
        // Así la tabla aprende el color de cada nivel, sin importar el área que
        // ocupa en la escena. En vivo la tabla sigue gradualmente la nueva medida.
        const count = scene.samples.length / 3, cloud = new Float32Array(count * 3);
        const toneOf = !look.exact && clones(look) ? cloneCurve(look, scene.hist, cloudBytes, 1) : toneBytes;
        for (let i = 0; i < count; i++) { cloud[i * 3] = toneOf[Math.round(clamp(scene.samples[i * 3], 0, 1) * 255)] / 255; cloud[i * 3 + 1] = scene.samples[i * 3 + 1]; cloud[i * 3 + 2] = scene.samples[i * 3 + 2]; }
        const fresh = transport(look, cloud, count), follow = extra.follow == null || !G.table || G.tableOf !== look.ot ? 1 : extra.follow;
        if (follow >= 1) G.table = fresh; else for (let i = 0; i < fresh.length; i++) G.table[i] += (fresh[i] - G.table[i]) * follow;
        G.tableOf = look.ot;
        const bytes = lutBytes;
        // (en el tercer canal, cuánto se mueve la luz —ver «transport»—, al doble y con su cero en 128: el
        //  medio exacto de un byte no existe, y con .5 toda la imagen subía un poco de luz)
        for (let z = 0; z < OT_N; z++) for (let y = 0; y < OT_N; y++) for (let x = 0; x < OT_N; x++) { const i = ((z * OT_N + y) * OT_N + x) * 3, o = (y * OT_N * OT_N + z * OT_N + x) * 4; bytes[o] = Math.round(clamp(G.table[i] + 0.5, 0, 1) * 255); bytes[o + 1] = Math.round(clamp(G.table[i + 1] + 0.5, 0, 1) * 255); bytes[o + 2] = Math.round(clamp(128 + G.table[i + 2] * 510, 0, 255)); bytes[o + 3] = 255; }
        gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, G.lut);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, OT_N * OT_N, OT_N, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
      }
    }
    if (anchored) live81(look, source, crop, scene, extra);
    // Pasada óptica a escala reducida, con σ de unos dos puntos en ese lienzo.
    const radialOnly=graded && look.grade[0]===11;
    const plain = extra.aim || extra.plain, soft = !plain && !radialOnly && look.soft > 0 ? look.soft : 0;
    let glow = !plain && !radialOnly && look.glow && look.glow.amount > 0 && !(graded && look.ca && look.glow.tint
      && Math.max(...look.glow.tint)>3) ? look.glow : null;
    if(graded && glow && look.grade[0]===10 && look.ca && glow.size<Math.abs(look.ca)*1.65)glow=null;
    if(graded && glow && look.transferLight){
      glow={...glow};
      if(look.grade[0]===3 && glow.amount>.70){
        // La estimación en luminancia incluye parte de la fuente en el borde.
        // La contaminación aumenta cuando domina un único primario.
        const green=clamp((128-look.grade[9])/60,0,1);
        glow.amount=.70+(glow.amount-.70)*(.12-.10*green);
        if(!glow.from){
          const range=Math.hypot(look.grade[12]-look.grade[9],look.grade[13]-look.grade[10])/255;
          const gate=GLOW_FROM*(1.20+.30*clamp(range,0,1)-.18*green);
          glow.from=gate*(1+2*glow.amount);
        }
      }
      if(look.grade[0]===1 && glow.tint && look.cdf[0]<.10 && look.grain.tone){
        const spread=Math.max(...glow.tint)-Math.min(...glow.tint);
        if(spread>.5)glow.tint=glow.tint.map(v=>Math.max(.035,v-.24*spread));
      }
    }
    let from = G.src;
    const film = !plain && globalThis.flipClonFilm, treatment = film && film.treatmentOf(look);
    const printing = film && film.hasPost(look, treatment);
    const textured = !!(printing && look.textura && window.flipTexturas);
    const after = printing && !textured ? target('filmOut', w, h) : null;
    if (film && film.hasPre(treatment, extra.capture, extra.hdr)) {
      from = film.pre(G, target('filmIn', w, h), crop, w, h, look, treatment || {}, extra.capture, extra.hdr);
      crop = [0, 0, 1, 1];
    }
    const detail = soft && softDetail(look);
    let diffuse = null;
    if (soft) {
      const aw = Math.max(32, Math.min(w, Math.round(2 / soft))), ah = Math.max(8, Math.round(aw * h / w)), a = target('a', aw, ah), b = target('b', aw, ah);
      gl.useProgram(G.post);
      pass(0, from, a, aw, ah, { box: crop, step: [crop[2] / aw, crop[3] / ah] });
      pass(1, a.tex, b, aw, ah, { step: [1 / aw, 0], sigma: soft * aw });
      pass(1, b.tex, a, aw, ah, { step: [0, 1 / ah], sigma: soft * aw });
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, null);
      gl.useProgram(G.prog);
      if (detail) diffuse = a.tex;
      else { crop = [0, 0, 1, 1]; from = a.tex; }
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, from);
    }
    const local = anchored ? local81(look, from, crop, w, h) : null;
    // Contraste local limitado para no reforzar los saltos de la curva.
    const cloning = !plain && !look.exact && clones(look);
    const clar = !plain && look.clarity && look.clarity.gain > 0 && look.clarity.size > 0
      && !(cloning && look.grade && BY_LIGHT.includes(look.grade[0])) ? look.clarity : null;
    gl.uniform1f(u.uSoftDetail, detail ? 1 : 0);
    gl.uniform1f(u.uPhoto81, anchored ? 2 : 0);
    gl.uniform1i(u.uColors81, anchored ? 4 : 0);
    if (anchored) { gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, G.colors81); }
    if (local) { gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, local); }
    let blurred = diffuse;
    if (clar) {
      const cw = Math.max(32, Math.min(w, Math.round(2 / clar.size))), ch = Math.max(8, Math.round(cw * h / w)), c1 = target('c1', cw, ch), c2 = target('c2', cw, ch);
      gl.useProgram(G.post);
      pass(0, from, c1, cw, ch, { box: crop, step: [crop[2] / cw, crop[3] / ch] });
      pass(1, c1.tex, c2, cw, ch, { step: [1 / cw, 0], sigma: clar.size * cw });
      pass(1, c2.tex, c1, cw, ch, { step: [0, 1 / ch], sigma: clar.size * cw });
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, null);
      gl.useProgram(G.prog);
      blurred = c1.tex;
    }
    if(!plain && !paired && !extra.mask && look.transferV>=4 && look.bandPal && !look.pixel && look.screen.type==='none'){
      const bw=Math.min(w,Math.round(512*(extra.scale||1))),bh=Math.max(1,Math.round(bw*h/w));
      const a=target('bandH',bw,bh),b=target('bandV',bw,bh);
      gl.useProgram(G.post);
      pass(4,from,a,bw,bh,{box:crop,step:[crop[2]/bw,0]});
      pass(5,a.tex,b,bw,bh,{step:[0,1/bh]});
      gl.useProgram(G.prog);blurred=b.tex;
    }
    if(!plain && !paired && !extra.mask && look.transferV>=4 && look.bandPal && look.pixel){
      const nx=Math.max(1,Math.round(look.pixel*(extra.scale||1))),ny=Math.max(1,Math.round(nx*h/w));
      const cell=target('bandCells',nx,ny);
      const sw=source.videoWidth||source.naturalWidth||source.width,sh=source.videoHeight||source.naturalHeight||source.height;
      gl.useProgram(G.post);
      pass(6,from,cell,nx,ny,{box:crop,step:[1/sw,1/sh],gain:[nx,ny,0]});
      gl.useProgram(G.prog);blurred=cell.tex;
    }
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, blurred);
    gl.uniform1f(u.uClarity, clar ? clar.gain : 0);
    gl.uniform1f(u.uClarityMax, clar && cloning ? CLONE.clarity : 0);
    const headroom=graded && look.linearLight && !!glow;
    gl.uniform1f(u.uHeadroom,headroom ? 1 : 0);
    const main = glow ? target('m', w, h) : after;
    gl.bindFramebuffer(gl.FRAMEBUFFER, main ? main.fb : null);
    gl.viewport(0, 0, w, h);
    gl.uniform4f(u.uCrop, crop[0], crop[1], crop[2], crop[3]);
    gl.uniform2f(u.uRes, w, h);
    gl.uniform1f(u.uMirror, extra.mirror ? 1 : 0);
    gl.uniform1f(u.uScale, extra.scale || 1);
    gl.uniform1f(u.uSeed, extra.seed || 0);
    gl.uniform1f(u.uReveal, extra.reveal == null ? 2 : extra.reveal);
    gl.uniform1f(u.uAim, extra.aim ? 1 : 0);
    gl.uniform4f(u.uChroma, scene.mean[0], scene.mean[1], look.mean[0], look.mean[1]);
    const mask = !plain && extra.mask && extra.back ? extra.mask : null;
    if (mask) {
      if (mask.seq == null || mask.seq !== G.maskSeq) {
        const count = mask.width * mask.height;
        if (!G.maskBytes || G.maskBytes.length !== count) G.maskBytes = new Uint8Array(count);
        for (let i = 0; i < count; i++) G.maskBytes[i] = mask.data[i] * 255;
        gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, G.mask);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, mask.width, mask.height, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, G.maskBytes);
        G.maskSeq = mask.seq == null ? -1 : mask.seq;
      }
      gl.uniform4f(u.uBack, extra.back[0], extra.back[1], extra.back[2], 1);
    } else gl.uniform4f(u.uBack, 0, 0, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (local) { gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, G.lut); }
    // El resplandor: lo que brilla en la imagen ya pintada, emborronado y sumado encima.
    if (glow) {
      const gw = Math.max(32, Math.min(Math.max(32, w >> 1), Math.round((headroom ? 1.45 : 2.4) / glow.size))), gh = Math.max(8, Math.round(gw * h / w)), g1 = target('g1', gw, gh), g2 = target('g2', gw, gh);
      gl.useProgram(G.post);
      pass(2, main.tex, g1, gw, gh, { step: [1 / gw, 1 / gh], from: headroom && glow.from ? glow.from/(1+glow.amount*(look.grade[0]===3 ? 2.0 : look.cdf[0]<.10 && glow.from>.5 ? .66 : .12)) : glow.from, energy:headroom ? 2 : 1 });
      pass(1, g1.tex, g2, gw, gh, { step: [1 / gw, 0], sigma: glow.size * gw });
      pass(1, g2.tex, g1, gw, gh, { step: [0, 1 / gh], sigma: glow.size * gw });
      let tint = Array.isArray(glow.tint) && glow.tint.length === 3 ? glow.tint : [1, 1, 1];
      if(headroom && look.grade[0]===3){
        const green=clamp((128-look.grade[9])/60,0,1);
        tint=tint.map(v=>1+(v-1)*(.16+.22*green));
      }
      pass(3, main.tex, after, w, h, { step: [0, 0], plus: g1.tex, from: anchored ? -look.luz81[2] : null, energy:headroom ? 2 : 1, gain: [glow.amount * tint[0], glow.amount * tint[1], glow.amount * tint[2]] });
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, null);
      gl.useProgram(G.prog);
    }
    if (after) film.post(G, after.tex, w, h, look, treatment);
    if (textured) film.postTexture(G, w, h, look, treatment);
    return textured;
  }

  // ── Medir una imagen (para comparar dos): color, tonos, espectro y contornos ──
  // El color se compara como REPARTO, sin casillas: las mismas M muestras de las dos imágenes,
  // proyectadas sobre 13 direcciones de OKLab y ordenadas (transporte por rebanadas). Con casillas, un
  // tono que cae justo en una frontera cambia de casilla por nada y la nota salta.
  const DIRS = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0], [1, -1, 0], [1, 0, 1], [1, 0, -1], [0, 1, 1], [0, 1, -1], [1, 1, 1], [1, -1, 1], [1, 1, -1], [1, -1, -1]]
    .map(d => { const m = Math.hypot(d[0], d[1], d[2]); return [d[0] / m, d[1] / m, d[2] / m]; });
  const SAMPLES = 4096, WEDGES = 12, picks = {};
  function pick(count) {
    if (picks[count]) return picks[count];
    const out = new Uint32Array(SAMPLES);
    let seed = 0x2545f491;
    for (let i = 0; i < SAMPLES; i++) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; out[i] = seed % count; }
    return (picks[count] = out);
  }
  // flip: la imagen viene de abajo arriba (lo que se lee de WebGL); solo cambia el sentido de los ángulos.
  function features(data, n, flip) {
    const lab = labImage(data, n * n), lum = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) lum[i] = lab[i * 3];
    const idx = pick(n * n), slices = [];
    for (const d of DIRS) {
      const line = new Float32Array(SAMPLES);
      for (let i = 0; i < SAMPLES; i++) { const o = idx[i] * 3; line[i] = lab[o] * d[0] + lab[o + 1] * d[1] + lab[o + 2] * d[2]; }
      slices.push(line.sort());
    }
    // El espectro, de dos maneras: por tamaño del detalle (10 bandas) y por DIRECCIÓN (12 cuñas de 15°):
    // sin las cuñas, unas rayas horizontales y las mismas en vertical miden igual.
    const pow = spectrum(lum, n), bands = new Float32Array(10), wedges = new Float32Array(WEDGES);
    for (let v = -n / 2; v < n / 2; v++) for (let u = -n / 2; u < n / 2; u++) {
      const r = Math.hypot(u, v);
      if (r < 1.5 || r >= n / 2) continue;
      const e = pow[((v + n) % n) * n + ((u + n) % n)];
      bands[Math.min(9, (Math.log2(r / 1.5) / Math.log2(n / 3) * 10) | 0)] += e;
      if (r >= 6) { let t = Math.atan2(flip ? -v : v, u); if (t < 0) t += Math.PI; wedges[Math.round(t / (Math.PI / WEDGES)) % WEDGES] += e; }
    }
    let fineE = 0, allE = 0, wedgeE = 0;
    for (let i = 0; i < 10; i++) { allE += bands[i]; if (i >= 6) fineE += bands[i]; }
    for (let i = 0; i < WEDGES; i++) wedgeE += wedges[i];
    if (wedgeE > 0) for (let i = 0; i < WEDGES; i++) wedges[i] /= wedgeE;
    let edge = 0;
    for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) edge += Math.abs(lum[y * n + x + 1] - lum[y * n + x - 1]) + Math.abs(lum[(y + 1) * n + x] - lum[(y - 1) * n + x]);
    // texture (0…1): qué parte de la energía está en el detalle fino (trama, píxel, grano).
    return { slices, bands, wedges, edge: edge / (n * n), texture: clamp(((allE > 0 ? fineE / allE : 0) - 0.05) / 0.2, 0, 1) };
  }
  // Cada parte va de 0 (igual) a 1 (nada que ver). Con textura fina en CUALQUIERA de las dos, el
  // espectro y su dirección pesan (si la referencia lleva trama y el look no la trae, o al revés, tiene
  // que notarse); sin ella, la imagen es color y tonos, y el detalle fino lo pone la escena.
  function distance(a, b) {
    let color = 0, spec = 0, turn = 0;
    const tone = (() => { let t = 0; for (let i = 0; i < SAMPLES; i++) t += Math.abs(a.slices[0][i] - b.slices[0][i]); return t / SAMPLES; })();
    for (let d = 0; d < DIRS.length; d++) { let t = 0; const x = a.slices[d], y = b.slices[d]; for (let i = 0; i < SAMPLES; i++) t += Math.abs(x[i] - y[i]); color += t / SAMPLES; }
    color /= DIRS.length;
    // (una banda casi vacía en las dos no cuenta: se compara por encima de un suelo proporcional a la energía total)
    let ea = 0, eb = 0;
    for (let i = 0; i < 10; i++) { ea += a.bands[i]; eb += b.bands[i]; }
    const floor = 0.004 * (ea + eb) / 2 + 1e-5;
    for (let i = 0; i < 10; i++) spec += Math.min(2, Math.abs(Math.log10((a.bands[i] + floor) / (b.bands[i] + floor))));
    for (let i = 0; i < WEDGES; i++) turn += Math.abs(a.wedges[i] - b.wedges[i]);
    const edge = Math.abs(a.edge - b.edge) / Math.max(0.02, a.edge, b.edge);
    const c = Math.min(1, color / COLOR_FAR), t = Math.min(1, tone * 4), s = Math.min(1, spec / 20 * 3), o = Math.min(1, turn / 2), e = Math.min(1, edge);
    const k = Math.max(a.texture, b.texture);
    return { color: c, tone: t, spec: s, turn: o, edge: e, texture: k, total: (0.56 - 0.18 * k) * c + (0.2 - 0.08 * k) * t + (0.1 + 0.06 * k) * s + 0.2 * k * o + 0.14 * e };
  }
  function sceneOf(data, n, bins) {
    const hist = new Float32Array(bins || 64), tmp = new Float32Array(3), top = hist.length - 1;
    let a = 0, b = 0;
    // (y hasta 1024 de sus puntos, repartidos por toda ella: la nube de color que se lleva a la de la referencia)
    const step = Math.max(1, Math.ceil(n / 1024)), samples = new Float32Array(Math.ceil(n / step) * 3);
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      toLab(data[p], data[p + 1], data[p + 2], tmp, 0); hist[Math.min(top, (tmp[0] * (top + 1)) | 0)]++; a += tmp[1]; b += tmp[2];
      if (i % step === 0) samples.set(tmp, (i / step) * 3);
    }
    return { hist, mean: [a / n, b / n], samples };
  }

  // Reducir promediando: a mitades, hasta que el lado mayor no pase de «max» (reducir de golpe no
  // promedia: se salta puntos y deja la trama dentro).
  function halve(canvas, max) {
    let cur = canvas;
    while (Math.max(cur.width, cur.height) > max) {
      const next = surface({ canvas: null, ctx: null }, Math.max(1, Math.round(cur.width / 2)), Math.max(1, Math.round(cur.height / 2)));
      next.ctx.imageSmoothingEnabled = true; next.ctx.drawImage(cur, 0, 0, next.canvas.width, next.canvas.height);
      cur = next.canvas;
    }
    return cur;
  }

  // ── Ponerse a prueba: quitarle el estilo a la referencia, volver a ponérselo y comparar ──
  const pad = { canvas: null, ctx: null };
  const surface = (slot, w, h) => { if (!slot.canvas) { slot.canvas = document.createElement('canvas'); slot.ctx = slot.canvas.getContext('2d', { willReadFrequently: true }); } if (slot.canvas.width !== w || slot.canvas.height !== h) { slot.canvas.width = w; slot.canvas.height = h; } return slot; };
  // Dos comparaciones, porque miden cosas distintas:
  //   · con la referencia ENTERA, reducida: ¿quedan sus colores y sus tonos donde estaban? (bloque a
  //     bloque, con la curva y el color del look tal cual: un look ajeno los cambia y se nota);
  //   · con un recorte SIN reducir: ¿son las mismas tintas, la misma textura, los mismos contornos?
  // own: el look medido de ESTA referencia, si el que se prueba es otro (la versión sin estilo la
  // decide la referencia: con el look que se prueba, cada candidato se medía contra una base distinta).
  // bare: la referencia sin su resplandor, si lo tiene (es la «escena» de la que se parte en la entera).
  function fit(look, ref, span, whole, own, bare) {
    if (!ensureGl()) return look;
    // (con píxel gordo los bloques van al doble: en uno pequeño caben dos o tres celdas del tramado y su
    //  color medio depende de cuáles tocaron)
    const n = FIT_N, gl = G.gl, B = (own || look).pixel ? 8 : 16;
    const blocks = data => {                                      // color medio de cada bloque (B × B bloques), en OKLab
      const out = new Float32Array(B * B * 3), tmp = new Float32Array(3), s = n / B;
      for (let i = 0, p = 0; i < n * n; i++, p += 4) { toLab(data[p], data[p + 1], data[p + 2], tmp, 0); const o = (Math.floor(Math.floor(i / n) / s) * B + Math.floor((i % n) / s)) * 3; out[o] += tmp[0]; out[o + 1] += tmp[1]; out[o + 2] += tmp[2]; }
      for (let i = 0; i < out.length; i++) out[i] /= s * s;
      return out;
    };
    const all = surface({ canvas: null, ctx: null }, n, n), allSoft = surface({ canvas: null, ctx: null }, n, n);
    let allBlocks = null, allScene = null;
    if (whole) {
      all.ctx.imageSmoothingEnabled = true; all.ctx.imageSmoothingQuality = 'high';
      all.ctx.drawImage(halve(whole, n * 2), 0, 0, n, n);
      allSoft.ctx.imageSmoothingEnabled = true; allSoft.ctx.imageSmoothingQuality = 'high'; allSoft.ctx.drawImage(halve(bare || all.canvas, 16), 0, 0, n, n);
      allBlocks = blocks(all.ctx.getImageData(0, 0, n, n).data);
      allScene = sceneOf(allSoft.ctx.getImageData(0, 0, n, n).data, n * n);
    }
    // La referencia a su tamaño (un recorte central de n de lado) y su versión sin estilo: reducida
    // hasta que no quede trama ni píxel, y vuelta a ampliar con suavizado.
    const crop = surface({ canvas: null, ctx: null }, n, n), soft = surface({ canvas: null, ctx: null }, n, n);
    const side = Math.min(n, ref.width, ref.height);
    crop.ctx.drawImage(ref, (ref.width - side) / 2, (ref.height - side) / 2, side, side, 0, 0, n, n);
    // Cuánto se emborrona: hasta borrar la trama, el píxel o el ruido si los hay; si es tinta plana,
    // solo lo justo para perder las líneas (las formas tienen que seguir ahí).
    const base = own || look, patterned = !!base.pixel || base.screen.type !== 'none';
    // Sin trama, antes se quitan las líneas de tinta con una mediana (a mitad de tamaño, 9 × 9: se lleva
    // líneas de hasta 9 píxeles): emborronada, una línea negra se queda en un surco gris que el look
    // pinta con otra tinta. Y si es tinta plana (un cartel), no se emborrona más: las manchas tienen que
    // conservar su borde, que es donde el look vuelve a poner la línea (emborronada, la línea no se
    // podía probar). El precio: de una imagen posterizada SIN líneas, su versión sin estilo es casi ella
    // misma, y un look de color continuo la reproduce casi igual de bien; ahí la nota separa poco.
    let plain = crop.canvas;
    const flat = !patterned && base.limited && !(base.grain.amount > 0.03);
    if (!patterned) {
      const h = n >> 1, small = surface({ canvas: null, ctx: null }, h, h);
      small.ctx.imageSmoothingEnabled = true; small.ctx.drawImage(crop.canvas, 0, 0, h, h);
      const im = small.ctx.getImageData(0, 0, h, h), src = new Uint8ClampedArray(im.data), win = new Uint8Array(81);
      for (let c = 0; c < 3; c++) for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) {
        let q = 0;
        for (let dy = -4; dy <= 4; dy++) { const yy = clamp(y + dy, 0, h - 1) * h; for (let dx = -4; dx <= 4; dx++) win[q++] = src[(yy + clamp(x + dx, 0, h - 1)) * 4 + c]; }
        win.sort(); im.data[(y * h + x) * 4 + c] = win[40];
      }
      small.ctx.putImageData(im, 0, 0);
      plain = small.canvas;
    }
    soft.ctx.imageSmoothingEnabled = true; soft.ctx.imageSmoothingQuality = 'high'; soft.ctx.drawImage(flat && !fit.blur ? plain : halve(plain, fit.blur || (patterned ? 8 : 16)), 0, 0, n, n);
    // Si la referencia venía con ruido de cámara (no es parte del look), se compara contra ella un poco
    // alisada: el look no lo pone, y no tiene por qué perder nota por no ponerlo.
    let goal = crop;
    if (base.grain.sensor) {
      const h = surface({ canvas: null, ctx: null }, n >> 1, n >> 1);
      h.ctx.imageSmoothingEnabled = true; h.ctx.drawImage(crop.canvas, 0, 0, n >> 1, n >> 1);
      goal = surface({ canvas: null, ctx: null }, n, n);
      goal.ctx.imageSmoothingEnabled = true; goal.ctx.drawImage(h.canvas, 0, 0, n, n);
    }
    const target = features(goal.ctx.getImageData(0, 0, n, n).data, n);
    // Los tonos a los que se lleva el recorte son los suyos propios, sin estilo (la curva del look es
    // la de la imagen entera, que puede tener zonas que aquí no salen): la prueba mide si la paleta,
    // la trama y el grano reconstruyen la imagen, no la curva.
    const softData = soft.ctx.getImageData(0, 0, n, n).data, cropL = new Float32Array(n * n), tmp = new Float32Array(3);
    for (let i = 0, p = 0; i < n * n; i++, p += 4) { toLab(softData[p], softData[p + 1], softData[p + 2], tmp, 0); cropL[i] = tmp[0]; }
    cropL.sort();
    const cropCdf = [];
    for (let i = 0; i <= 32; i++) cropCdf.push(cropL[Math.min(n * n - 1, Math.round(i / 32 * (n * n - 1)))]);
    const scene = sceneOf(softData, n * n, 256);
    const scale = side / span, px = new Uint8Array(n * n * 4);
    // (y lo mismo su reparto de color: el del recorte, no el de la referencia entera)
    let cropOt;
    if (look.ot) {
      const cd = crop.ctx.getImageData(0, 0, n, n).data;
      cropOt = '';
      for (let k = 0; k < OT_M; k++) { const i = Math.floor((k + 0.5) * n * n / OT_M) * 4; toLab(cd[i], cd[i + 1], cd[i + 2], tmp, 0); cropOt += hex2(tmp[0] - 0.5) + hex2(tmp[1]) + hex2(tmp[2]); }
    }
    const crisp = candidate => {
      draw({ ...candidate, cdf: cropCdf, ot: cropOt, mean: scene.mean, vignette: 0, exact: true }, soft.canvas, [0, 0, 1, 1], n, n, scene, { scale, seed: 0.37, plain: true });
      gl.readPixels(0, 0, n, n, gl.RGBA, gl.UNSIGNED_BYTE, px);
    };
    const score = candidate => {
      // (la viñeta y el color medio son de la imagen entera: en un recorte no se pueden juzgar)
      crisp(candidate);
      const d = distance(features(px, n, true), target);
      d.place = 0;
      if (allBlocks) {
        draw({ ...candidate, soft: 0 }, allSoft.canvas, [0, 0, 1, 1], n, n, allScene, { scale: n / whole.width, seed: 0.37 });
        gl.readPixels(0, 0, n, n, gl.RGBA, gl.UNSIGNED_BYTE, px);
        const got = blocks(px);
        let err = 0;
        for (let by = 0; by < B; by++) for (let bx = 0; bx < B; bx++) {          // (lo leído viene de abajo arriba)
          const a = (by * B + bx) * 3, b = ((B - 1 - by) * B + bx) * 3;
          err += Math.hypot(allBlocks[a] - got[b], allBlocks[a + 1] - got[b + 1], allBlocks[a + 2] - got[b + 2]);
        }
        d.place = Math.min(1, err / (B * B) / 0.2);
        d.total = 0.72 * d.total + 0.28 * d.place;
      }
      return d;
    };
    // Los mandos continuos, de uno en uno: se prueba alrededor de lo medido y se queda el que más acerca.
    const knobs = [
      ['sat', l => l.sat, (l, v) => { l.sat = v; }, look.limited || look.ot || look.rampMix > 0.9 ? [1] : [0.6, 0.8, 1, 1.25, 1.5]],
      // (con paleta cerrada, la trama de puntos o de líneas es lo que da los tonos: va entera)
      ['strength', l => l.screen.strength, (l, v) => { l.screen.strength = v; }, look.screen.type === 'none' || (look.limited && (look.screen.type === 'dot' || look.screen.type === 'line')) ? [look.screen.strength] : [0.5, 0.75, 1].map(k => +(clamp(look.screen.strength * k, 0, 1)).toFixed(3)).concat(look.screen.strength < 1 ? [+clamp(look.screen.strength * 1.3, 0, 1).toFixed(3)] : [])],
      ['grain', l => l.grain.amount, (l, v) => { l.grain.amount = v; }, // (el grano no se sube por encima de lo medido: subiría para imitar el detalle que el emborronado quitó)
      // (ni se ajusta contra una referencia reescalada: sus grumos no son el grano que se va a dibujar; ni
      //  cuando las capas clavan lo medido: la base de esta prueba —la referencia alisada— conserva parte de sus
      //  grumos gruesos, el grano entero «sobraba» contra ella y salía recortado un tercio frente al de verdad)
      look.grain.amount && !look.grain.resampled && !look.grain.oct ? [0.4, 0.7, 1].map(k => +(look.grain.amount * k).toFixed(3)) : [look.grain.amount || 0]],
      ['edge', l => l.edge, (l, v) => { l.edge = v; }, look.edge ? [0, 0.5, 1, 1.6, 2.5].map(k => +clamp(look.edge * k, 0, 1).toFixed(3)).filter((v, i, a) => a.indexOf(v) === i) : [0]],
    ];
    const best = JSON.parse(JSON.stringify(look));
    let d = score(best), runs = 1;
    for (let pass = 0; pass < 2; pass++) for (const [, get, set, values] of knobs) {
      if (values.length < 2) continue;
      const keep = get(best);
      let top = keep, topD = d;
      for (const v of values) { if (v === keep) continue; set(best, v); const dv = score(best); runs++; if (dv.total < topD.total - 0.002) { top = v; topD = dv; } }
      set(best, top); d = topD;
    }
    if (fit.debug) { crisp(best); const c = document.createElement('canvas'); c.width = c.height = n; const im = c.getContext('2d').createImageData(n, n); im.data.set(px); c.getContext('2d').putImageData(im, 0, 0); fit.debug = { synth: c.toDataURL(), target: crop.canvas.toDataURL(), soft: soft.canvas.toDataURL(), plain: plain.toDataURL() }; }
    best.score = Math.round(100 * Math.exp(-1.5 * d.total));
    best.fit = { texture: +d.texture.toFixed(2), turn: +d.turn.toFixed(3), place: +d.place.toFixed(3), color: +d.color.toFixed(3), tone: +d.tone.toFixed(3), spec: +d.spec.toFixed(3), edge: +d.edge.toFixed(3), runs };
    G.look = null;
    return best;
  }

  // ── Los looks guardados ─────────────────────────────────────────────────────
  const S = { looks: [], aim: false, revealAt: 0, frame: 0, ms: 0, scene: { hist: new Float32Array(64).fill(1), mean: [0, 0], samples: null, follow: 1 }, sceneAt: -1e9, last: null, busy: false };
  try { const saved = JSON.parse(localStorage.getItem(KEY) || '[]'); if (Array.isArray(saved)) S.looks = saved.filter(l => l && l.v === 1 && l.id && Array.isArray(l.palette)); } catch (_) {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S.looks)); } catch (_) { say('Este navegador ya no tiene sitio para guardar looks · borra alguno', 5200); } };
  const family = () => (typeof CAM_FAMILIES !== 'undefined' ? CAM_FAMILIES.CLON : null);
  // Caben MAX_LOOKS looks; a la mano, en la fila de variantes, van A_MANO: el que está puesto, luego
  // los favoritos y luego los últimos. Los demás siguen siendo variantes válidas (se eligen en la
  // galería), pero la fila no los pinta («oculta»). Quiénes van a la mano solo se recalcula al tocar
  // la galería, no al pasar de uno a otro en la fila: si no, las teclas bailarían bajo el dedo.
  // (v167: la estrella es «lo quiero a la mano»: todo look con estrella va a la mano, pasen o no de A_MANO.
  //  La fila, la tira de Cámaras y el deslizamiento del visor salen de aquí: con más de cuatro favoritos
  //  se alcanzan todos sin salir de CUSTOM)
  function syncVariants() {
    const fam = family();
    if (!fam) return;
    const cur = typeof camVariant !== 'undefined' ? camVariant : '';
    const hand = new Set(S.looks.slice().sort((a, b) => (b.id === cur) - (a.id === cur) || (!!b.fav) - (!!a.fav) || (b.at || 0) - (a.at || 0)).slice(0, A_MANO).map(l => l.id));
    for (const l of S.looks) if (l.fav) hand.add(l.id);
    fam.variants = S.looks.length ? S.looks.map(l => ({ id: l.id, label: l.name, hint: l.name + ' · ' + describe(l), oculta: !hand.has(l.id) })) : [{ id: 'NUEVO', label: 'NUEVO', hint: 'CLON · apunta a una imagen y toca COPIAR, o abre una con ABRIR: FLIP arma una cámara con su look.' }];
  }
  syncVariants();
  const current = () => S.looks.find(l => l.id === (typeof camVariant !== 'undefined' ? camVariant : '')) || null;
  const mine = () => typeof camFamily !== 'undefined' && camFamily === 'CLON';
  // (y se anota en los ajustes cuál quedó puesto: si no, al volver a abrir FLIP la cámara arrancaba apuntando)
  const apply = () => { if (typeof _applyCamState === 'function') _applyCamState(); if (typeof saveSettings === 'function') saveSettings(); };
  const say = (text, ms) => { if (window.flipShell && flipShell.hint) flipShell.hint(text, ms || 2600); };

  // Aprender de una imagen (lienzo, imagen o cuadro de cámara): mide, se pone a prueba y guarda.
  // El fondo de una referencia, si lo tiene: un color liso (sin cambios entre vecinos) que ocupa al
  // menos un cuarto de ella. cand: [cambio con sus vecinos, x, y] por muestra; full: sus puntos (RGBA).
  function backdrop(cand, full, W) {
    // negro absoluto o blanco absoluto: basta con que ocupen un quinto (aunque traigan el ruido de un JPEG)
    const dark = [0, 0, 0, 0], light = [0, 0, 0, 0];
    for (const [, x, y] of cand) {
      const i = 4 * (y * W + x), hi = Math.max(full[i], full[i + 1], full[i + 2]), lo = Math.min(full[i], full[i + 1], full[i + 2]);
      const to = hi <= 22 ? dark : lo >= 233 ? light : null;
      if (to) { to[0] += full[i]; to[1] += full[i + 1]; to[2] += full[i + 2]; to[3]++; }
    }
    const end = dark[3] >= light[3] ? dark : light;
    // (en niveles enteros: la conversión de color va por tabla, y con decimales no encuentra el nivel)
    if (end[3] >= cand.length * 0.2) return { rgb: [Math.round(end[0] / end[3]), Math.round(end[1] / end[3]), Math.round(end[2] / end[3])], share: 0 };
    const bins = new Map();
    for (const [g, x, y] of cand) if (g <= 24) {
      const i = 4 * (y * W + x), key = (full[i] >> 4) << 8 | (full[i + 1] >> 4) << 4 | full[i + 2] >> 4;
      let b = bins.get(key); if (!b) bins.set(key, b = [0, 0, 0, 0]);
      b[0] += full[i]; b[1] += full[i + 1]; b[2] += full[i + 2]; b[3]++;
    }
    let top = null;
    for (const b of bins.values()) if (!top || b[3] > top[3]) top = b;
    if (!top || top[3] < cand.length * 0.25) return null;
    return { rgb: [Math.round(top[0] / top[3]), Math.round(top[1] / top[3]), Math.round(top[2] / top[3])], share: 0 };
  }
  // de escaner.js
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
  // de escaner.js
  function squareToQuad(q) {
    const [x0, y0, x1, y1, x2, y2, x3, y3] = q;
    const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
    if (Math.abs(dx3) < 1e-9 && Math.abs(dy3) < 1e-9) return [x1 - x0, x3 - x0, x0, y1 - y0, y3 - y0, y0, 0, 0];
    const den = dx1 * dy2 - dx2 * dy1, g = (dx3 * dy2 - dx2 * dy3) / den, hh = (dx1 * dy3 - dx3 * dy1) / den;
    return [x1 - x0 + g * x1, x3 - x0 + hh * x3, x0, y1 - y0 + g * y1, y3 - y0 + hh * y3, y0, g, hh];
  }

  // Si el borde del papel quedó fuera de la foto, dos familias de líneas
  // largas y perpendiculares aún pueden dar el giro. Se exige que inclinar
  // ambas proyecciones concentre su energía más que dejarlas horizontales.
  function tiltOf(data,w,h) {
    if (Math.min(w,h)<48) return null;
    const points=[[],[]];
    for(let y=2;y<h-2;y++) for(let x=2;x<w-2;x++){
      const i=4*(y*w+x);
      const diff=step=>Math.abs(data[i+step]-data[i-step])+Math.abs(data[i+1+step]-data[i+1-step])+Math.abs(data[i+2+step]-data[i+2-step]);
      const dx=diff(4), dy=diff(4*w);
      if (dx>95 && dx>3*dy) points[0].push([x,y,Math.min(240,dx)]);
      if (dy>95 && dy>3*dx) points[1].push([y,x,Math.min(240,dy)]);
    }
    if(points.some(a=>a.length<60)) return null;
    const power=(axis,slope)=>{
      const g=new Float32Array((axis?h:w)+24);
      for(const [x,y,weight] of points[axis]) {
        const f=12+x-slope*(y-(axis?w:h)/2), i=Math.floor(f), t=f-i;
        g[i]+=weight*(1-t); g[i+1]+=weight*t;
      }
      return g.reduce((sum,x)=>sum+x*x,0);
    };
    const zero=[power(0,0),power(1,0)];
    let best=1.09, angle=0;
    for(let deg=-5;deg<=5;deg+=0.5) {
      if(Math.abs(deg)<1) continue;
      const a=deg*Math.PI/180, slope=Math.tan(a);
      const score=Math.min(power(0,-slope)/zero[0],power(1,slope)/zero[1]);
      if(score>best){best=score;angle=a;}
    }
    if(!angle) return null;
    const c=Math.cos(angle), v=Math.sin(angle);
    return [[-0.5,-0.5],[0.5,-0.5],[0.5,0.5],[-0.5,0.5]].flatMap(([x,y])=>
      [0.5+c*x-v*y*h/w,0.5+v*x*w/h+c*y]);
  }

  // Un reflejo suma el mismo nivel a rojo, verde y azul. En el interior de
  // materiales distintos deja un campo de gradientes que converge en la luz.
  function specularVeil(data,w,h){
    const tiles=[], hop=Math.max(4,Math.round(Math.min(w,h)/38));
    const arm=Math.max(2,Math.round(Math.min(w,h)*.014));
    const sample=(x,y,c)=>{
      const j=4*(y*w+x)+c;
      return (data[j]*2+data[j-4]+data[j+4]+data[j-4*w]+data[j+4*w])/6;
    };
    for(let y=arm+1;y<h-arm-1;y+=hop)for(let x=arm+1;x<w-arm-1;x+=hop){
      const changes=[], center=[];
      for(let c=0;c<3;c++){
        const mid=sample(x,y,c),left=sample(x-arm,y,c),right=sample(x+arm,y,c);
        const low=sample(x,y-arm,c),high=sample(x,y+arm,c);
        if(Math.max(mid,left,right,low,high)>251)break;
        if(Math.abs(left+right-2*mid)>8 || Math.abs(low+high-2*mid)>8)break;
        center.push(mid);changes.push([right-left,high-low]);
      }
      if(changes.length!==3)continue;
      const dx=changes.map(d=>d[0]),dy=changes.map(d=>d[1]);
      if(Math.max(...dx)-Math.min(...dx)>6 || Math.max(...dy)-Math.min(...dy)>6)continue;
      const chroma=Math.round((center[0]-center[1])/24)*32+Math.round((center[2]-center[1])/24);
      tiles.push([x/w,y/h,(dx[0]+dx[1]+dx[2])/3,(dy[0]+dy[1]+dy[2])/3,chroma]);
    }
    if(tiles.length<75)return null;
    const active=tiles.filter(t=>t[2]*t[2]+t[3]*t[3]>50);
    if(active.length<8)return null;
    let best=null;
    function fit(cx,cy,radius){
      const inv=1/(radius*radius),range=radius*1.7;
      let cross=0,energy=0,obs=0;const points=[];
      for(const t of tiles){
        const x=t[0]-cx,y=t[1]-cy,d=x*x+y*y;
        if(d>range*range)continue;
        const scale=-4*arm*inv*Math.exp(-d*inv),gx=scale*x/w,gy=scale*y/h;
        cross+=gx*t[2]+gy*t[3];energy+=gx*gx+gy*gy;obs+=t[2]**2+t[3]**2;
        points.push([gx,gy,t]);
      }
      if(points.length<14 || energy<.01 || cross<0 || cross*cross<.67*energy*obs)return;
      const amount=cross/energy;
      if(amount<28 || amount>200)return;
      let hit=0,active=0,loss=0;const regions=new Set(),colors=new Set();
      for(const [x,y,t] of points){
        const px=x*amount,py=y*amount,mag=Math.hypot(px,py),error=Math.hypot(t[2]-px,t[3]-py);
        loss+=Math.min(error,30);
        if(mag<6)continue;active++;
        if(error>.45*mag+3)continue;
        hit++;regions.add((t[0]>cx?1:0)+(t[1]>cy?2:0));colors.add(t[4]);
      }
      if(hit<9 || hit<active*.72 || regions.size<4 || colors.size<3)return;
      const score=(cross*cross/energy)/(1+loss/points.length);
      if(!best || score>best.score)best={cx,cy,radius,amount,score};
    }
    // Cada ventana de búsqueda necesita pendientes radiales en los cuatro cuadrantes.
    for(let y=.12;y<.9;y+=.05)for(let x=.12;x<.9;x+=.05){
      if(!active.some(p=>Math.abs(p[0]-x)<.08 && Math.abs(p[1]-y)<.08))continue;
      for(const r of [.075,.105,.14,.18])fit(x,y,r);
    }
    if(best){
      const {cx,cy,radius}=best;
      for(const dx of [-.016,0,.016])for(const dy of [-.016,0,.016])for(const scale of [.88,1,1.12])fit(cx+dx,cy+dy,radius*scale);
      const fine=best;
      for(const dx of [-.007,0,.007])for(const dy of [-.007,0,.007])for(const scale of [.94,1,1.06])fit(fine.cx+dx,fine.cy+dy,fine.radius*scale);
    }
    if(best){
      // Luz aditiva: ningún canal puede estar por debajo de la luz estimada.
      // Conserva las lámparas dibujadas sobre pigmentos planos.
      const floors=[],hues=new Set();
      const step=Math.max(2,Math.round(Math.min(w,h)/95));
      for(let y=1;y<h;y+=step)for(let x=1;x<w;x+=step){
        const r=((x/w-best.cx)**2+(y/h-best.cy)**2)/(best.radius**2);
        if(r>2.8)continue;
        const i=4*(y*w+x), a=data[i]-data[i+1],b=data[i+2]-data[i+1];
        if(Math.hypot(a,b)>18)hues.add(Math.round(Math.atan2(b,a)*3/Math.PI));
        floors.push((Math.min(data[i],data[i+1],data[i+2])+4)*Math.exp(r));
      }
      floors.sort((a,b)=>a-b);
      const bound=floors[Math.floor(floors.length*.04)];
      if(hues.size<2)return null;
      // Un centro sobre un borde oscuro tiene un soporte espacial más estrecho.
      // Ajustar las colas antes de reducir la amplitud de toda la mancha.
      if(bound<best.amount*.9) best.radius*=.91;
    }
    return best;
  }

  function photoSurface(ref) {
    const w = ref.canvas.width, h = ref.canvas.height;
    if (Math.min(w, h) < 32) return null;
    const probe = halve(ref.canvas, 112), pw = probe.width, ph = probe.height;
    const tiny = probe.getContext('2d').getImageData(0, 0, pw, ph).data;
    const page = detectarQuad(tiny, pw, ph, true), q = page.quad;
    // Los cuatro lados de la hoja deben rodear el motivo. Una ventana dentro
    // de la escena no basta para recortar la referencia.
    const framed = q && page.score > 0.79 && Math.max(q[0], q[1], 1-q[2], q[3], 1-q[4], 1-q[5], q[6], 1-q[7]) < 0.21
        && Math.min(...q.map(v => Math.min(v, 1-v))) > 0.008;
    const corners = framed ? q : tiltOf(tiny,pw,ph);
    if (corners) {
      const H = squareToQuad(corners);
      const src = ref.ctx.getImageData(0, 0, w, h).data, im = ref.ctx.createImageData(w, h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const u = (x + 0.5) / w, v = (y + 0.5) / h, z = H[6]*u + H[7]*v + 1;
        const xx = clamp((H[0]*u + H[1]*v + H[2]) / z * w - 0.5, 0, w-1.001);
        const yy = clamp((H[3]*u + H[4]*v + H[5]) / z * h - 0.5, 0, h-1.001);
        const j = ((yy|0)*w + (xx|0))*4, fx = xx%1, fy = yy%1, o = (y*w+x)*4;
        for (let k = 0; k < 3; k++) im.data[o+k] = (1-fy)*((1-fx)*src[j+k]+fx*src[j+k+4])
          + fy*((1-fx)*src[j+k+w*4]+fx*src[j+k+w*4+4]);
        im.data[o+3] = 255;
      }
      ref.ctx.putImageData(im, 0, 0);
    }
    const im = ref.ctx.getImageData(0, 0, w, h), d = im.data;
    const veil=specularVeil(d,w,h);
    if(veil){
      const {cx,cy,radius,amount}=veil, row=new Float32Array(w);
      for(let x=0;x<w;x++)row[x]=amount*Math.exp(-((((x+.5)/w-cx)/radius)**2));
      for(let y=0;y<h;y++){
        const scale=Math.exp(-((((y+.5)/h-cy)/radius)**2));
        for(let x=0;x<w;x++){
          const i=4*(y*w+x), v=row[x]*scale;
          for(let c=0;c<3;c++)d[i+c]=Math.max(0,d[i+c]-v);
        }
      }
      ref.ctx.putImageData(im,0,0);
    }
    const residual = [], jumps = new Float64Array(8), counts = new Uint32Array(8);
    const stride = Math.max(1, Math.ceil(Math.sqrt(w*h / 14000))) | 1;
    const offsets = new Map();
    const key = i => (Math.round((d[i]-d[i+1])/10)+26)*64 + Math.round((d[i+1]-d[i+2])/10)+26;
    for (let y = 1; y < h-1; y += stride) for (let x = 1; x < w-1; x += stride) {
      const i = (y*w+x)*4, j = i+w*4;
      // Las diferencias entre canales separan el ruido de sensor del grano monocromo.
      const mixed = k => d[i+k]-d[i+4+k]-d[j+k]+d[j+4+k];
      residual.push(Math.abs(mixed(0)-mixed(1)));
      for (const [o,phase] of [[i-4,x&7],[i-4*w,y&7]]) {
        jumps[phase] += Math.min(16, Math.abs(d[i+1]-d[o+1])); counts[phase]++;
      }
      const bin = key(i);
      let samples = offsets.get(bin);
      if (!samples) { samples = []; offsets.set(bin, samples); }
      samples.push(Math.min(d[i],d[i+1],d[i+2]));
    }
    residual.sort((a,b)=>a-b);
    const sigma = residual[residual.length>>1] / 1.91;
    const diffs = Array.from(jumps,(v,i)=>v/Math.max(1,counts[i]));
    const jpeg = diffs[0] > 1 && diffs[0] > 2.2 * diffs.slice(1).sort((a,b)=>a-b)[3];
    const noise = sigma >= 2 && sigma <= 17;
    const glare = new Map();
    for (const [bin, samples] of offsets) {
      // El brillo de una zona gris no separa un reflejo de un blanco real.
      if (samples.length < 90 || Math.max(Math.abs((bin >> 6)-26), Math.abs((bin & 63)-26)) < 4) continue;
      samples.sort((a,b)=>a-b);
      const low = samples[samples.length>>2], mid = samples[samples.length>>1];
      const upper = samples[Math.floor(samples.length*0.8)], peak = samples[Math.floor(samples.length*0.99)];
      if (upper-low < 9 && peak-upper > 29 && peak-mid < 160) glare.set(bin, mid);
    }
    if (glare.size < 2) glare.clear();
    if (!noise && !jpeg && !glare.size) return null;
    const src = new Uint8ClampedArray(d), radius = noise ? clamp(sigma*3, 9, 40) : 12;
    if (noise) ref.noisyPixels=src;
    for (let y=1; y<h-1; y++) for (let x=1; x<w-1; x++) {
      const i=(y*w+x)*4;
      const base = glare.get(key(i));
      const veil = base == null ? 0 : Math.max(0,Math.min(src[i],src[i+1],src[i+2])-base-12)*0.8;
      let nr=0, ng=0, nb=0, n=0;
      if (noise || (jpeg && (x%8===0 || x%8===7 || y%8===0 || y%8===7))) {
        for (const j of [i-4,i+4,i-4*w,i+4*w]) {
          if (Math.max(Math.abs(src[i]-src[j]),Math.abs(src[i+1]-src[j+1]),Math.abs(src[i+2]-src[j+2])) > radius) continue;
          nr+=src[j]; ng+=src[j+1]; nb+=src[j+2]; n++;
        }
      }
      // El promedio correlaciona el ruido de luminancia y simula grumos de
      // película. En ruido de sensor se limpia primero el croma.
      const oldY = 0.2126*src[i] + 0.7152*src[i+1] + 0.0722*src[i+2];
      const newY = (2*oldY + 0.2126*nr + 0.7152*ng + 0.0722*nb)/(2+n);
      const restore = noise ? oldY-newY : 0;
      d[i]=(2*src[i]+nr)/(2+n)-veil+restore;
      d[i+1]=(2*src[i+1]+ng)/(2+n)-veil+restore;
      d[i+2]=(2*src[i+2]+nb)/(2+n)-veil+restore;
    }
    ref.ctx.putImageData(im,0,0);
    return noise ? sigma / 255 : null;
  }

  // Compara los gradientes periféricos del rojo y azul con el verde. El
  // desplazamiento radial tiene que crecer hacia la esquina y ser de signo opuesto.
  function lateralCA(data, w, h) {
    const edges = [], rc = Math.hypot(w, h) / 2;
    const step = Math.max(1, Math.ceil(Math.sqrt(w*h/24000)));
    for (let y = 4; y < h-4; y += step) for (let x = 4; x < w-4; x += step) {
      const dx = x+0.5-w/2, dy = y+0.5-h/2, r = Math.hypot(dx, dy);
      if (r < rc*0.43) continue;
      const j = 4*(y*w+x)+1, nx = dx/r, ny = dy/r;
      const g = (data[j+4]-data[j-4])*nx + (data[j+4*w]-data[j-4*w])*ny;
      if (Math.abs(g) > 28) edges.push({x,y,nx,ny,g,dx:dx/rc,dy:dy/rc});
    }
    if (edges.length < 36) return 0;
    const spacing = Math.max(1, Math.floor(edges.length/900));
    const score = (ch, shift) => {
      let cross=0, aa=0, bb=0;
      for (let k=0; k<edges.length; k+=spacing) {
        const e=edges[k], x=clamp(e.x+shift*e.dx,1,w-2.001), y=clamp(e.y+shift*e.dy,1,h-2.001);
        const i=((y|0)*w+(x|0))*4+ch, fx=x%1, fy=y%1;
        const grad=j=>(data[j+4]-data[j-4])*e.nx + (data[j+w*4]-data[j-w*4])*e.ny;
        const a=(1-fy)*((1-fx)*grad(i)+fx*grad(i+4))+fy*((1-fx)*grad(i+4*w)+fx*grad(i+4*w+4));
        aa+=a*a; bb+=e.g*e.g; cross+=a*e.g;
      }
      return cross/Math.sqrt(aa*bb+1);
    };
    const red=score(0,0), blue=score(2,0);
    let top=0, shift=0;
    for (let t=-3.5; t<=3.5; t+=0.25) {
      if (Math.abs(t)<0.5) continue;
      const a=score(0,t)-red, b=score(2,-t)-blue, gain=(a+b)/2;
      if (a>0.012 && b>0.012 && gain>Math.max(0.04,top)) { top=gain; shift=t; }
    }
    return shift/rc;
  }

  // Ancho de la tinta oscura que separa dos rellenos distintos. Una sombra
  // ancha y una mancha negra aislada no forman una serie de trazos cortos.
  // Lee la tinta entre dos rellenos desde ambos lados del trazo. Las sombras
  // de una foto y los puntos de una trama no forman una cadena de rellenos.
  function tracedInks(data, w, h, look) {
    if (look.print || look.pixel || look.palette.length < 3 || look.chroma < .024
        || !look.limited && look.error > .022) return null;
    const rgb = look.palette.map(p => fromLab(...p));
    const stride = Math.max(1,Math.ceil(Math.sqrt(w*h/30000)));
    const darkSamples=[];
    for(let y=1;y<h-1;y+=stride) for(let x=1;x<w-1;x+=stride) {
      const i=(y*w+x)*4, peak=Math.max(data[i],data[i+1],data[i+2]);
      if(peak<82 && peak-Math.min(data[i],data[i+1],data[i+2])<32) darkSamples.push(i);
    }
    if (darkSamples.length<.008*w*h/(stride*stride)) return null;
    const sum=i=>data[i]+data[i+1]+data[i+2];
    darkSamples.sort((a,b)=>sum(a)-sum(b));
    const mid=darkSamples[Math.floor(.32*darkSamples.length)];
    const ink=[data[mid],data[mid+1],data[mid+2]];
    const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
    const keep=rgb.map((p,j)=>distance(p,ink)>60 && look.shares[j]>.016);
    const colors=rgb.filter((_,j)=>keep[j]), labs=look.palette.filter((_,j)=>keep[j]);
    if(colors.length<2 || colors.length>7) return null;
    const label=i=>{
      let best=Infinity,index=-1;
      for(let j=0;j<colors.length;j++) {
        const c=colors[j],d=(c[0]-data[i])**2+(c[1]-data[i+1])**2+(c[2]-data[i+2])**2;
        if(d<best){best=d;index=j;}
      }
      return index;
    };
    const widths=[];
    let count=0, hit=0;
    for(const vertical of [false,true]) {
      const length=vertical?h:w, lines=vertical?w:h, step=vertical?4*w:4;
      for(let u=1;u<lines-1;u+=3) {
        const start=vertical?4*u:4*w*u;
        let begin=-1;
        for(let v=1;v<length-1;v++) {
          const i=start+v*step;
          if(Math.max(Math.abs(data[i]-ink[0]),Math.abs(data[i+1]-ink[1]),Math.abs(data[i+2]-ink[2]))<32) {
            count++; if(begin<0) begin=v;
          } else if(begin>=0) {
            const width=v-begin;
            if(begin>=3 && v+2<length && width<=Math.max(6,Math.round(w*.025))) {
              const a=label(start+(begin-3)*step), b=label(i+2*step);
              if(a!==b) { widths.push(width);hit+=width; }
            }
            begin=-1;
          }
        }
      }
    }
    if(widths.length<24 || hit<.39*count || count > .23*2*w*h/3) return null;
    widths.sort((a,b)=>a-b);
    const pigment=new Float32Array(3); toLab(...ink,pigment,0);
    const weights=look.shares.filter((_,j)=>keep[j]);
    const mass=Math.min(.2,count*1.5/(w*h));
    const total=weights.reduce((a,b)=>a+b,0);
    return {palette:[Array.from(pigment),...labs],
      shares:[mass,...weights.map(v=>v*(1-mass)/total)],
      width:Math.max(1,widths[Math.floor(widths.length*.28)]*.5)/w};
  }

  function outlineWidth(data, w, h, look) {
    if (look.pixel || look.screen.type!=='none' || look.palette.length<3
        || look.palette[0][0]>0.34 || look.shares[0]>0.18 || look.palette[1][0]-look.palette[0][0]<0.16) return 0;
    if (!look.limited && (look.error>0.014 || Math.hypot(...look.palette[0].slice(1))>0.036)) return 0;
    const ink=fromLab(...look.palette[0]), widths=[];
    let darkPixels=0, inLines=0;
    const dark=i=>Math.max(Math.abs(data[i]-ink[0]), Math.abs(data[i+1]-ink[1]), Math.abs(data[i+2]-ink[2]))<32;
    for (const vertical of [false,true]) {
      const length=vertical?h:w, lines=vertical?w:h, step=vertical?4*w:4;
      for (let a=1; a<lines-1; a+=3) {
        const start=vertical?4*a:4*w*a;
        let begin=-1;
        for (let b=1; b<length-1; b++) {
          const i=start+b*step;
          if (dark(i)) { darkPixels++; if(begin<0) begin=b; continue; }
          if (begin>=2 && b-begin<=12) {
            const j=start+(begin-1)*step;
            if (Math.max(...[0,1,2].map(k=>Math.abs(data[j+k]-data[i+k])))>32) { widths.push(b-begin); inLines+=b-begin; }
          }
          begin=-1;
        }
      }
    }
    if (widths.length<10 || inLines < darkPixels*0.42) return 0;
    widths.sort((a,b)=>a-b);
    return Math.max(1,widths[Math.floor(widths.length*0.28)]*0.5)/w;
  }

  // En una roseta cada separación absorbe un canal y forma su propia cruz
  // espectral; un damero y una trama a una tinta solo tienen una orientación.
  function printScreen(data, n, look, span) {
    if (!['line','dot'].includes(look.screen.type) || look.chroma<0.035) return null;
    const radius=look.screen.freq*n/span;
    if (radius<8 || radius>n*0.44) return null;
    const colors=new Map();
    for (let i=0;i<data.length;i+=12) {
      const r=data[i],g=data[i+1],b=data[i+2], key=(r>>4)*256+(g>>4)*16+(b>>4);
      let bin=colors.get(key);
      if (!bin) { bin=[0,0,0,0]; colors.set(key,bin); }
      bin[0]+=r; bin[1]+=g; bin[2]+=b; bin[3]++;
    }
    const bins=[...colors.values()].filter(c=>c[3]>=8).map(c=>c.map((v,i)=>i<3?Math.round(v/c[3]):v));
    if (!bins.length) return null;
    const select=fn=>bins.reduce((a,b)=>fn(a)>fn(b)?a:b).slice(0,3);
    const paper=select(c=>Math.min(c[0],c[1],c[2]));
    const inks=[0,1,2].map(k=>select(c=>Math.min(c[(k+1)%3],c[(k+2)%3])-c[k]+0.15*Math.max(c[(k+1)%3],c[(k+2)%3])));
    if (inks.some((c,k)=>Math.min(c[(k+1)%3],c[(k+2)%3])-c[k]<26)) return null;
    const grey=bins.filter(c=>Math.max(...c.slice(0,3))<78 && Math.max(...c.slice(0,3))-Math.min(...c.slice(0,3))<25);
    inks.push(grey.length?grey.reduce((a,b)=>Math.min(...a.slice(0,3))>Math.min(...b.slice(0,3))?a:b).slice(0,3):[25,25,25]);
    // Una sobreimpresión hace bajar varios canales. Reconstruir las 16
    // combinaciones antes de la FFT evita asignar el pico del cian al amarillo.
    const mixtures=Array.from({length:16}, (_,mask)=>paper.map((v,ch)=>{
      let ink=v;
      for (let k=0;k<4;k++) if(mask & (1<<k)) ink*=inks[k][ch]/Math.max(1,v);
      return ink;
    }));
    const fields=Array.from({length:4},()=>new Float32Array(n*n)), labels=new Map();
    for (let i=0;i<n*n;i++) {
      const o=4*i, r=data[o],g=data[o+1],b=data[o+2], bin=(r>>3)*1024+(g>>3)*32+(b>>3);
      let mask=labels.get(bin);
      if(mask===undefined) {
        let best=Infinity;
        for(let k=0;k<16;k++){
          const c=mixtures[k], err=(c[0]-r)**2+(c[1]-g)**2+(c[2]-b)**2;
          if(err<best){best=err;mask=k;}
        }
        labels.set(bin,mask);
      }
      for(let k=0;k<4;k++) fields[k][i]=(mask>>k)&1;
    }
    const angles=[], radii=[];
    for (const field of fields) {
      const power=spectrum(field,n);
      let top=0, fx=0, fy=0, sum=0, count=0;
      for(let y=0;y<n/2;y++) for(let x=0;x<n/2;x++) {
        const r=Math.hypot(x,y);
        if(Math.abs(r-radius)>Math.max(2,radius*0.10)) continue;
        const energy=power[y*n+x]+power[((x+n)%n)*n+(n-y)%n];
        sum+=energy;count++;
        if(energy>top){top=energy;fx=x;fy=y;}
      }
      if(top<8*sum/Math.max(1,count) || !top) return null;
      const at=(x,y)=>power[((y+n)%n)*n+(x+n)%n];
      const offset=(a,b,c)=>{
        a=Math.log(a+1e-10); b=Math.log(b+1e-10); c=Math.log(c+1e-10);
        return clamp((a-c)/(2*(a-2*b+c)||1),-0.5,0.5);
      };
      const dx=offset(at(fx-1,fy),at(fx,fy),at(fx+1,fy));
      const dy=offset(at(fx,fy-1),at(fx,fy),at(fx,fy+1));
      fx+=dx;fy+=dy;
      angles.push((Math.atan2(fy,fx)+Math.PI/2)%(Math.PI/2));
      radii.push(Math.hypot(fx,fy));
    }
    const distinct=[];
    for(const a of angles) if(distinct.every(b=>Math.min(Math.abs(a-b),Math.PI/2-Math.abs(a-b))>0.095)) distinct.push(a);
    if(distinct.length<3) return null;
    return {paper, inks, angles, freq:radii.sort((a,b)=>a-b)[2]*span/n};
  }

  // Estimar una respuesta fotográfica en coordenadas de color. Los extremos
  // se miden en la referencia; el gris, la saturación y la exposición del
  // motivo nuevo no deben copiar las proporciones espaciales del original.
  // La covarianza a un píxel separa grano fino y cuantización del sensor.
  // Se descartan los bordes y se resta una superficie bilineal en cada parche.
  function sharedGrain(data,w,h) {
    // El ruido independiente de los canales desaparece en su covarianza.
    // Dos separaciones distinguen grano correlacionado de una pendiente.
    const widths=[], hop=Math.max(10,Math.ceil(Math.sqrt(w*h/340)));
    for(let y=3;y<h-12;y+=hop) for(let x=3;x<w-12;x+=hop){
      let near=0,far=0,low=255,high=0;
      for(let j=0;j<8;j++) for(let k=0;k<8;k++){
        const i=4*((y+j)*w+x+k);
        const lum=(data[i]+2*data[i+1]+data[i+2])/4;
        low=Math.min(low,lum); high=Math.max(high,lum);
        const step=k%2 ? 4 : w*4;
        for(const lag of [1,3]){
          const z=i+step*lag, r=data[i]-data[z], g=data[i+1]-data[z+1], b=data[i+2]-data[z+2];
          const shared=(r*g+g*b+r*b)/6;
          if(lag===1) near+=shared; else far+=shared;
        }
      }
      if(low>32 && high<225 && high-low<38) widths.push([far/64,near/64]);
    }
    if(widths.length<40) return null;
    widths.sort((a,b)=>a[0]-b[0]);
    const mid=widths.slice(Math.floor(widths.length*.35),Math.ceil(widths.length*.65));
    const distant=mid.reduce((sum,v)=>sum+v[0],0)/mid.length;
    const close=mid.reduce((sum,v)=>sum+v[1],0)/mid.length;
    if(distant<2.2 || close<.14*distant || close>.89*distant) return null;
    return {amount:+clamp(Math.sqrt(distant)*.0125,.008,.11).toFixed(4),
      cells:Math.round(w/clamp(1+.95*(distant-close)/distant,1,2.2))};
  }

  function fineGrain(data,w,h) {
    if(Math.min(w,h)<48) return null;
    const stats=[], tmp=new Float32Array(3), tile=new Float32Array(64);
    const hop=Math.max(10,Math.floor(Math.sqrt(w*h/240)));
    for(let y=2;y<h-9;y+=hop) for(let x=2;x<w-9;x+=hop){
      let sum=0, lo=1, hi=0, colorNoise=0, grayNoise=0;
      for(let j=0;j<8;j++) for(let k=0;k<8;k++) {
        const i=4*((y+j)*w+x+k);
        toLab(data[i],data[i+1],data[i+2],tmp,0);
        const v=tile[j*8+k]=tmp[0];
        sum+=v;lo=Math.min(lo,v);hi=Math.max(hi,v);
        if(k){
          const dr=data[i]-data[i-4], dg=data[i+1]-data[i-3], db=data[i+2]-data[i-2];
          grayNoise+=(dr+dg+db)**2/9;
          colorNoise+=((dr-dg)**2+(db-dg)**2)/2;
        }
      }
      if(sum/64<.18 || sum/64>.88 || hi-lo>.11 || colorNoise>grayNoise*.28) continue;
      let xx=0,yy=0;
      for(let j=0;j<8;j++)for(let k=0;k<8;k++){xx+=(k-3.5)*tile[j*8+k];yy+=(j-3.5)*tile[j*8+k];}
      for(let j=0;j<8;j++)for(let k=0;k<8;k++)tile[j*8+k]-=sum/64+(xx*(k-3.5)+yy*(j-3.5))/336;
      let v=0,c=0;
      for(let j=1;j<8;j++)for(let k=1;k<8;k++){
        const t=j*8+k;v+=tile[t]*tile[t];c+=tile[t]*(tile[t-1]+tile[t-8])*.5;
      }
      stats.push([Math.sqrt(v/49),c/(v+1e-10)]);
    }
    if(stats.length<18) return null;
    stats.sort((a,b)=>a[0]-b[0]);
    const med=stats[Math.floor(stats.length*.55)][0];
    if(med<.0017 || med>.034) return null;
    const middle=stats.slice(stats.length*.30,stats.length*.76).sort((a,b)=>a[1]-b[1]);
    const corr=middle[middle.length>>1][1];
    if(corr<.06 || corr>.84) return null;
    const period=clamp(.95+1.8*corr,1,3);
    return {amount:+(med*3.7).toFixed(4),cells:Math.round(w/period)};
  }

  // Busca el gradiente que comparten materiales de diferente color. Una pared
  // degradada por sí sola no acredita que toda la fotografía tenga esa luz.
  function illumination(data,w,h) {
    if(Math.min(w,h)<72) return null;
    const span=Math.max(6,Math.round(Math.min(w,h)*.045)), points=[], votes=new Map();
    const stride=Math.max(7,Math.ceil(Math.sqrt(w*h/1100)));
    const sample=(x,y)=>{
      const j=4*(y*w+x), sum=[0,0,0];
      for(const k of [j,j-4,j+4,j-4*w,j+4*w])for(let c=0;c<3;c++)sum[c]+=data[k+c]/5;
      const total=sum[0]+sum[1]+sum[2]+1;
      return [Math.log(total),sum[0]/total,sum[2]/total,total];
    };
    for(let y=span+2;y<h-span-2;y+=stride)for(let x=span+2;x<w-span-2;x+=stride){
      const mid=sample(x,y), left=sample(x-span,y),right=sample(x+span,y);
      const up=sample(x,y-span),down=sample(x,y+span);
      const sides=[left,right,up,down];
      if(mid[3]<120 || sides.some(v=>v[3]<100 || Math.hypot(v[1]-mid[1],v[2]-mid[2])>.019))continue;
      if(Math.abs(left[0]+right[0]-2*mid[0])>.06 || Math.abs(up[0]+down[0]-2*mid[0])>.06)continue;
      const gx=(right[0]-left[0])*w/(2*span),gy=(down[0]-up[0])*h/(2*span);
      if(Math.max(Math.abs(gx),Math.abs(gy))>1.15)continue;
      const key=Math.round(gx/.10)*32+Math.round(gy/.10);
      votes.set(key,(votes.get(key)||0)+1);
      points.push([gx,gy,Math.floor(mid[1]*18)*32+Math.floor(mid[2]*18), (x>w/2?1:0)+(y>h/2?2:0),key]);
    }
    if(points.length<55 || !votes.size)return null;
    const key=Array.from(votes).sort((a,b)=>b[1]-a[1])[0][0];
    const seed=points.find(p=>p[4]===key);
    const group=points.filter(p=>Math.hypot(p[0]-seed[0],p[1]-seed[1])<.17);
    if(group.length<points.length*.25 || new Set(group.map(v=>v[2])).size<3 || new Set(group.map(v=>v[3])).size<3)return null;
    const gx=group.reduce((s,p)=>s+p[0],0)/group.length, gy=group.reduce((s,p)=>s+p[1],0)/group.length;
    return Math.hypot(gx,gy)>.17 ? [gx,gy] : null;
  }

  // La confianza en una dominante se mide en zonas de diferente luminosidad.
  // Cada banda aporta un neutro representativo; una pared no gana por su área.
  function neutralCast(image) {
    const bins=Array.from({length:8},()=>[]),lab=new Float32Array(3);
    for(let i=0;i<image.length;i+=4*Math.ceil(image.length/6000)){
      toLab(image[i],image[i+1],image[i+2],lab,0);
      const [l,a,b]=lab,c=Math.hypot(a,b);
      if(l>.12 && l<.94 && c<.13)bins[Math.floor(l*8)].push([c,a,b]);
    }
    const points=[];
    for(const bin of bins){
      if(bin.length<5)continue;
      bin.sort((a,b)=>a[0]-b[0]);
      points.push(bin[Math.floor(bin.length*.20)]);
    }
    if(points.length<3)return [0,0];
    return [1,2].map(ch=>{
      const vals=points.map(p=>p[ch]).sort((a,b)=>a-b);
      const lo=vals[Math.floor((vals.length-1)*.20)],hi=vals[Math.ceil((vals.length-1)*.80)];
      return lo*hi>0 ? Math.sign(lo)*Math.min(Math.abs(lo),Math.abs(hi)) : 0;
    });
  }

  function colorResponse(look, image,lit,originalImage) {
    if (look.limited || look.pixel || look.print || look.screen.type!=='none'
        || look.soft>.009 || !look.absoluteTone || look.transferV===2 || look.transferV===6) return null;
    const lab=new Float32Array(3), pts=[], hue=[], sky=[], skin=[];
    const stride=Math.ceil(image.length/(4*2400));
    for(let i=0;i<image.length;i+=4*stride) {
      toLab(image[i],image[i+1],image[i+2],lab,0);
      const [L,a,b]=lab;
      pts.push([L,a,b]);
      if(L>.15 && L<.97) hue.push(Math.hypot(a,b));
      if(b<-.055 && b< -Math.abs(a)*1.3) sky.push(L);
      if(a>.018 && b>.015 && b>a*.55 && b<a*1.8) skin.push(L);
    }
    const ordered=a=>a.sort((x,y)=>x-y);
    const q=(a,f)=>a[Math.min(a.length-1,Math.floor(f*a.length))];
    const light=ordered(pts.map(p=>p[0])); ordered(hue); ordered(sky); ordered(skin);
    const black=q(light,look.clarity ? .025 : .004), white=q(light,look.clarity ? .975 : .996);
    if (white-black<.22 || !hue.length) return null;
    const emit=!look.ca && look.glow && look.cdf[0]<.065 && look.cdf[32]<.9 && look.cdf[16]<.30;
    const ramp=!emit && (look.byLight>.86 || look.chroma<.034 && Math.hypot(...look.mean)>.045
      || look.byLight>.76 && look.chroma>.043);
    const tinted=!emit && !ramp && look.chroma<.04 && Math.hypot(...look.mean)>.022;
    const kind=emit?3:ramp?2:tinted?4:1;
    const fraction=Math.min(.22,Math.max(.05,.12*(white-black)));
    const neutral=pts.filter(([l,a,b])=>l>white-fraction && Math.hypot(a,b)<.14);
    const avg=(a,j)=>a.reduce((s,p)=>s+p[j],0)/Math.max(1,a.length);
    const bias = neutral.length>8 ? [avg(neutral,1),avg(neutral,2)] : [0,0];
    const whites=pts.filter(p=>p[0]>.76 && p[0]<.965 && Math.hypot(p[1],p[2])<.105);
    if(whites.length>12 && kind===1){
      for(let k=0;k<2;k++){
        const values=ordered(whites.map(p=>p[k+1]));
        const mid=q(values,.5);
        if(q(values,.8)-q(values,.2)<.055) bias[k]=.55*bias[k]+.45*mid;
      }
    }
    // En una imagen de dos tintas, el eje principal de croma separa los dos
    // pigmentos incluso cuando su luminancia es parecida.
    const glareSensitive=emit && look.glow.tint && Math.max(...look.glow.tint)>1.3;
    const samples=emit ? pts.filter(p=>glareSensitive ? p[0]>Math.max(.09,white*.2) && p[0]<white*.94 : p[0]>Math.max(.045,white*.08)).map(([l,a,b])=>[l,a/l,b/l])
                       : pts.filter(p=>p[0]>.18 && p[0]<.9);
    const meanA=avg(samples,1),meanB=avg(samples,2);
    let aa=0,bb=0,ab=0;
    for(const [,a,b] of samples){ aa+=(a-meanA)**2; bb+=(b-meanB)**2; ab+=(a-meanA)*(b-meanB); }
    const theta=.5*Math.atan2(2*ab,aa-bb);
    let x=Math.cos(theta), y=Math.sin(theta);
    if(x+.28*y<0){x=-x;y=-y;}
    const ranked=samples.slice().sort((p,q)=>(p[1]-q[1])*x+(p[2]-q[2])*y);
    const count=Math.max(1,Math.floor(ranked.length*(emit ? .12 : .13)));
    const cold=ranked.slice(0,count),warm=ranked.slice(-count);
    const endpoint=arr=>{
      const peak=emit && arr.length ? q(ordered(arr.map(p=>p[0])),.98) : 1;
      const l=emit ? (glareSensitive ? clamp(.74*look.cdf[32]+.26*peak+.04,0,1) : .88*look.cdf[32]+.12*peak) : 1;
      return [l,avg(arr,1)*l,avg(arr,2)*l];
    };
    const c=endpoint(cold), t=endpoint(warm);
    if(emit) {
      for(let k=1;k<=2;k++){
        const center=(c[k]+t[k])/2, delta=.49*(t[k]-c[k]);
        c[k]=center-delta;t[k]=center+delta;
      }
    }
    // Las dominantes por matiz se miden solo con suficiente cobertura de
    // color. La mediana de un cielo azul saturado da una señal más estable
    // que el promedio de luz de todo el encuadre.
    const pronounced=sky.length>pts.length*.14 && q(sky,.55)<.52 && look.chroma>.10 && look.cdf[0]>.06 && !look.ca
      && Math.hypot(...bias)<.032 && Math.abs(look.mean[0])+Math.abs(look.mean[1])>.019;
    let shift=pronounced ? clamp((q(sky,.55)-.64)*1.2,-.21,0) : 0;
    let warmth=pronounced && skin.length>pts.length*.035 ? clamp((q(skin,.70)-.66)*.8,.025,.105) : 0;
    if(pronounced && lit && skin.length>pts.length*.035)
      warmth=clamp(.62*warmth+.38*Math.abs(shift)*.55,.025,.13);
    const sat=clamp(.55+.45*q(hue,.85)/.15,.82,1.16);
    const lift=lit ? clamp(.975/white,1,1.09) : 1;
    let high=kind===1 ? .65*white*lift+.35*.975 : Math.min(1,white*lift);
    if(kind===2 && high>.95) high=Math.min(.97,q(light,.985)+.035);
    let low=kind===1 ? .62*black*lift+.38*.14 : black*lift;
    if(kind===4){
      low=.48*low+.52*clamp(black,.17,.20);
      high=.26*high+.74*.98;
      // La saturación por exposición sólo alcanza el borde en alguna muestra.
      // Extrapolar el extremo menos poblado desde la nube de cromaticidad.
      high=.74*high+.26*.87;
      for(let j=1;j<3;j++){const gap=t[j]-c[j];c[j]-=.22*gap;t[j]+=.05*gap;}
    }
    if(kind===2){
      // Las tintas frías densas alcanzan la frontera de la gama en las sombras.
      // La pendiente de su croma distingue una tinta oscura de una virada clara.
      const darkPts=pts.filter(p=>p[0]<black+.055),midPts=pts.filter(p=>Math.abs(p[0]-(black+.16))<.045);
      const C=v=>Math.hypot(avg(v,1),avg(v,2));
      const chromaSlope=(C(midPts)-C(darkPts))/.14;
      const dense=clamp((C(darkPts)-.045)/.065,0,1)*clamp((.24-chromaSlope)/.24,0,1);
      low=clamp(black-.16+.095*dense-.05*clamp(chromaSlope,0,1),.08,.29);
      high=clamp(white+.05*(1-clamp((white-.85)/.12,0,1)),.85,.98);
    }
    if(kind===2){
      // Detectar el punto de quiebre de una virada con tres tintas a partir
      // de su croma por luminancia. Si el eje es recto, basta interpolar.
      const ramp=look.ramp, count=ramp.length;
      const first=clamp(Math.round((black+.02)*count),0,count-2);
      const last=clamp(Math.floor((white-.03)*count),first+1,count-1);
      let best=Infinity,knot=0,straight=0;
      for(let j=first+1;j<last;j++){
        const f=(j-first)/(last-first);
        straight+=(ramp[j][0]-(1-f)*ramp[first][0]-f*ramp[last][0])**2
                +(ramp[j][1]-(1-f)*ramp[first][1]-f*ramp[last][1])**2;
      }
      for(let m=first+3;m<last-2;m++){
        let error=0;
        for(let j=first+1;j<last;j++){
          const a=j<m?first:m,b=j<m?m:last,t=(j-a)/(b-a);
          for(let ch=0;ch<2;ch++) error+=(ramp[j][ch]-(1-t)*ramp[a][ch]-t*ramp[b][ch])**2;
        }
        if(error<best){best=error;knot=(m+.5)/count;}
      }
      shift=straight>.001 && best<straight*.24 ? clamp(knot-.5*(low+high),-.07,.07) : 0;
    }
    if(kind===2){
      // Ajustar dos segmentos continuos al croma observado, con el mismo
      // quiebre en ambos canales. Cada intervalo de luminancia tiene un voto.
      const bins=Array.from({length:24},()=>[]);
      for(const p of pts)bins[Math.min(23,Math.floor(24*p[0]))].push(p);
      const points=bins.filter(v=>v.length>=5).map(v=>[0,1,2].map(k=>q(ordered(v.map(p=>p[k])),.5)));
      let best=null;
      const center=.5*(low+high);
      for(let knot=center-.09;knot<=center+.095;knot+=.015){
        const M=Array.from({length:3},()=>[0,0,0,0,0]);
        for(const [L,a,b] of points){
          const f=(L-knot)/(L<knot?knot-low:high-knot);
          const basis=[Math.max(0,-f),1-Math.abs(f),Math.max(0,f)];
          for(let j=0;j<3;j++){
            for(let k=0;k<3;k++)M[j][k]+=basis[j]*basis[k];
            M[j][3]+=basis[j]*a; M[j][4]+=basis[j]*b;
          }
        }
        for(let j=0;j<3;j++){
          const d=M[j][j]+.001;
          for(let k=j;k<5;k++)M[j][k]/=d;
          for(let t=0;t<3;t++)if(t!==j){
            const v=M[t][j];for(let k=j;k<5;k++)M[t][k]-=v*M[j][k];
          }
        }
        let error=0;
        for(const [L,a,b] of points){
          const f=(L-knot)/(L<knot?knot-low:high-knot),end=M[L<knot?0:2];
          for(let ch=3;ch<5;ch++){
            const guess=M[1][ch]+Math.abs(f)*(end[ch]-M[1][ch]);
            error+=(guess-(ch===3?a:b))**2;
          }
        }
        error+=.001*(knot-center)**2;
        if(!best || error<best.error)best={error,knot,M};
      }
      if(best && points.length>=8){
        const {M,knot}=best,byte=(v,lo,hi)=>Math.round(clamp((v-lo)/(hi-lo),0,1)*255);
        const fraction=(knot-low)/(high-low),bend=Math.hypot(...[3,4].map(ch=>M[1][ch]-(1-fraction)*M[0][ch]-fraction*M[2][ch]));
        const reliable=clamp((bend-.013)/.035,0,1)*clamp(1-best.error/(points.length*.001),0,1);
        if(reliable>.08) return [6,byte(low,0,1),byte(high,0,1),byte(M[1][3],-.2,.2),byte(M[1][4],-.2,.2),128,
          byte(center+clamp(reliable+.25,.35,1)*(knot-center)-.5,-.25,.25),128,255,byte(M[0][3],-.4,.4),byte(M[0][4],-.4,.4),
          255,byte(M[2][3],-.4,.4),byte(M[2][4],-.4,.4)];
      }
    }
    if(kind===3 && lit){
      // El velo especular suma una componente común a las tintas y lava su
      // separación. La cromaticidad se estima lejos del máximo del reflejo.
      const ratio=clamp(look.cdf[32]/Math.max(white,.1),.82,1);
      for(const end of [c,t]) for(let k=0;k<3;k++) end[k]*=ratio;
    }
    if(kind===3){
      // Si un extremo está cerca del neutro, la mezcla de las dos tintas
      // desatura la cola poco representada. Prolongar el eje en esa cola.
      const weak=Math.hypot(c[1],c[2]),strong=Math.hypot(t[1],t[2]);
      const extension=clamp((strong-1.8*weak)/.20,0,.5);
      for(let ch=1;ch<=2;ch++)c[ch]+=extension*(c[ch]-t[ch]);
      for(const point of [c,t]){
        const [L,a,b]=point;
        const l=(L+.3963377774*a+.2158037573*b)**3,m=(L-.1055613458*a-.0638541728*b)**3;
        const s=(L-.0894841775*a-1.291485548*b)**3;
        const rgb=[4.0767416621*l-3.3077115913*m+.2309699292*s,
          -1.2684380046*l+2.6097574011*m-.3413193965*s,-.0041960863*l-.7034186147*m+1.707614701*s];
        const peak=Math.max(...rgb), primary=rgb.indexOf(peak);
        let gain=clamp(1+.45*(1/Math.cbrt(Math.max(.05,peak))-1),.95,1.15);
        // Cuando un canal se recorta, los otros dos aún conservan información
        // de exposición. Solo cuentan muestras con la proporción de esta tinta.
        const j=(primary+1)%3,k=(primary+2)%3, norm=rgb[j]**2+rgb[k]**2;
        const levels=[], raw=originalImage || image;
        for(let i=0;norm>.001 && i<raw.length;i+=4*stride){
          if(raw[i+primary]<248 || raw[i+j]>244 || raw[i+k]>244)continue;
          const u=LIN[raw[i+j]],v=LIN[raw[i+k]],scale=(u*rgb[j]+v*rgb[k])/norm;
          if(scale>0 && Math.hypot(u-scale*rgb[j],v-scale*rgb[k])<.45*Math.hypot(u,v))
            levels.push(scale);
        }
        if(levels.length>=8){
          const measured=Math.cbrt(q(ordered(levels),.88)/(1+.58*Math.min(look.glow.amount,.8)));
          gain+=.80*clamp(measured-gain,0,.23);
        }
        for(let ch=0;ch<3;ch++)point[ch]*=gain;
      }
    }
    if(kind===1 && look.glow && look.grain.amount>.035){
      // Un halo cálido tiñe el blanco medido; esa componente ya se suma en el pase óptico.
      const tint=look.glow.tint||[1,1,1],color=Math.max(...tint)-Math.min(...tint);
      const wash=clamp(color*look.glow.amount*.95,0,.8);
      for(let ch=0;ch<2;ch++)bias[ch]*=1-wash;
      if(black>.13 && look.grain.amount>.055)low=.35*low+.65*.125;
    }
    if(kind===1){
      bias[0]=Math.abs(bias[0])<.008 ? 0 : bias[0]*.86;
      bias[1]=Math.abs(bias[1])<.008 ? 0 : bias[1]*.86;
    }
    const byte=(v,lo,hi)=>Math.round(255*clamp((v-lo)/(hi-lo),0,1));
    if(kind===1 && pronounced && shift<-.06 && warmth>0){
      // Una separación cálido-frío conserva la exposición de los neutros.
      // En una foto, la amplitud del brazo cálido es más sensible a la iluminación.
      const warm=clamp(.19*warmth+.81*Math.abs(shift)*.56,.025,.16);
      const chromaGain=clamp(.44*(sat-1)+.34*Math.abs(shift),.03,.25);
      return [8,0,255,128,128,128,byte(shift,-.25,.25),byte(warm,-.25,.25),
        byte(1,.7,1.7),byte(chromaGain,0,.4),0,0,byte(.08*warm,-.1,.1),byte(.12*warm,-.1,.1)];
    }
    if(kind===1 && look.glow && look.grain.amount>.043 && look.cdf[0]>.12 && look.chroma<.085){
      // Con grano grueso, los extremos del histograma incluyen las colas del ruido.
      // La densidad del negro se estima antes de ajustar una curva de potencia.
      const noise=look.grain.amount, gamma=1+clamp((noise-.032)*3.9,0,.24);
      const toe=clamp(.48*(black-.14)+.15*noise,.012,.065), shoulder=clamp(high+.012,.925,.99);
      const tint=look.glow.tint||[1,1,1], heat=clamp((tint[0]-tint[2])*look.glow.amount,.0,.65);
      const drift=clamp(heat*.065,0,.04);
      return [9,byte(toe,0,1),byte(shoulder,0,1),byte(.20*bias[0]-.017*heat,-.2,.2),
        byte(.18*bias[1]-.42*drift,-.2,.2),byte(sat-.5*noise,.5,1.5),128,128,
        byte(gamma,.7,1.7),0,0,0,128,byte(drift,-.1,.1)];
    }
    if(kind===1 && !pronounced && (look.ca && (look.cdf[0]>.11 || look.cdf[0]>.09 && !look.glow) || look.clarity ||
       !look.ca && (!look.glow || look.glow.amount<.30) && (Math.hypot(...bias)>.019 || look.grain.amount>.035) && sat<1.05)){
      // El sesgo de los neutros se mide también en sombras y medios tonos.
      const dark=pts.filter(p=>p[0]<black+.055 && Math.hypot(p[1],p[2])<.09);
      const mids=pts.filter(p=>p[0]>black+.055 && p[0]<black+.20 && Math.hypot(p[1],p[2])<.075);
      for(let k=0;k<2;k++){
        const mid=dark.length>=8 ? q(ordered(dark.map(p=>p[k+1])),.5) : bias[k];
        if(look.clarity || !look.ca && look.grain.amount>.035)bias[k]=.55*bias[k]+.45*mid;
        if(look.ca && !look.glow && mids.length>20 && Math.hypot(...bias)>.02)bias[k]=.75*bias[k]+.25*mid;
      }
      const cast=Math.hypot(...bias);
      const noisyStock=!look.clarity && !look.ca && look.grain.amount>.035;
      const toe=clamp(.035+.40*(black-.13)+.20*cast+(noisyStock ? .38*look.grain.amount : 0),.022,.10);
      const top=clamp((noisyStock ? .12 : .28)*(white-.956)+.956-.14*cast,.92,.973);
      const sat=clamp(1-(look.ca ? 1.35 : 2.4)*cast-(look.clarity ? .10 : look.grain.amount>.035 ? .035 : 0),.81,1.02);
      const strength=look.ca ? .75 : look.clarity ? 1.02 : 1.30;
      return [10,byte(toe,0,1),byte(top,0,1),byte(bias[0]*strength,-.2,.2),byte(bias[1]*strength,-.2,.2),
        byte(sat,.5,1.5),128,128,byte(1,.7,1.7),0,0,0,128,128];
    }
    return [kind,byte(low,0,1),byte(high,0,1),byte(bias[0],-.2,.2),byte(bias[1],-.2,.2),
      byte(sat,.5,1.5),byte(shift,-.25,.25),byte(warmth,-.25,.25),
      byte(c[0],0,1),byte(c[1],-.4,.4),byte(c[2],-.4,.4),
      byte(t[0],0,1),byte(t[1],-.4,.4),byte(t[2],-.4,.4)];
  }

  // El papel y el negro de proceso delimitan la gama reflectante. Sobre un
  // soporte menos blanco se reduce también la separación posible entre tintas.
  function pressResponse(print){
    const paper=Math.min(...print.paper)/255, black=Math.min(...print.inks[3])/255;
    const toe=clamp(.47*(1-paper)+.17*black,.018,.16);
    const shoulder=clamp(.992-.48*toe,.89,.99);
    const saturation=clamp(1.20-2.65*toe,.82,1.17);
    const byte=x=>Math.round(clamp(x,0,1)*255);
    return [5,byte(toe),byte(shoulder),128,128,byte(saturation-.5),128,128,255,128,128,255,128,128];
  }

  // El soporte sin tinta aparece en los huecos de cada roseta. Ajustar su
  // exposición local antes de estimar las densidades de los primarios.
  function paperIllumination(data,w,h){
    const tile=Math.max(10,Math.round(Math.min(w,h)/18)),samples=[];
    for(let y=0;y<h;y+=tile)for(let x=0;x<w;x+=tile){
      const values=[];
      for(let j=y;j<Math.min(y+tile,h);j+=2)for(let i=x;i<Math.min(x+tile,w);i+=2){
        const p=(j*w+i)*4,lo=Math.min(data[p],data[p+1],data[p+2]),hi=Math.max(data[p],data[p+1],data[p+2]);
        if(lo>110 && hi-lo<58)values.push((data[p]+2*data[p+1]+data[p+2])*.25);
      }
      if(values.length<10)continue;
      values.sort((a,b)=>a-b);
      const v=values[Math.floor((values.length-1)*.83)];
      if(v<250)samples.push([(x+.5*tile)/w-.5,(y+.5*tile)/h-.5,Math.log(v)]);
    }
    if(samples.length<24)return null;
    let gain=[Math.log(225),0,0],error=0;
    for(let it=0;it<5;it++){
      const M=Array.from({length:3},()=>[0,0,0,0]);error=0;
      for(const [x,y,z] of samples){
        const r=z-gain[0]-gain[1]*x-gain[2]*y;
        const weight=it ? Math.min(1,(r<0?.025:.06)/Math.max(.001,Math.abs(r))) : 1;
        const row=[1,x,y,z];error+=Math.min(.14,Math.abs(r));
        for(let i=0;i<3;i++)for(let j=0;j<4;j++)M[i][j]+=weight*row[i]*row[j];
      }
      for(let i=0;i<3;i++){const v=M[i][i];if(v<.0001)return null;
        for(let k=i;k<4;k++)M[i][k]/=v;
        for(let j=0;j<3;j++)if(i!==j){const d=M[j][i];for(let k=i;k<4;k++)M[j][k]-=d*M[i][k];}}
      gain=M.map(row=>row[3]);
    }
    const length=Math.hypot(gain[1],gain[2]);
    return length>.10 && length<.95 && error/samples.length<.058 ? gain.slice(1) : null;
  }

  function processPigments(data,w,h,screen) {
    const illum=paperIllumination(data,w,h);
    if(illum){
      const corrected=new Uint8ClampedArray(data.length),[gx,gy]=illum, lift=.19*(Math.abs(gx)+Math.abs(gy));
      const columns=Array.from({length:w},(_,x)=>Math.exp(lift-gx*(x/w-.5)));
      for(let y=0;y<h;y++){
        const v=Math.exp(-gy*(y/h-.5));
        for(let x=0;x<w;x++){
          const j=(y*w+x)*4,g=columns[x]*v;
          for(let k=0;k<3;k++)corrected[j+k]=data[j+k]*g;
        }
      }
      data=corrected;
    }
    const bins=new Map(), stride=Math.max(1,Math.ceil(Math.sqrt(w*h/70000)));
    for(let y=1;y<h-1;y+=stride) for(let x=1;x<w-1;x+=stride) {
      const i=4*(y*w+x), r=data[i],g=data[i+1],b=data[i+2];
      const k=(r>>3)*1024+(g>>3)*32+(b>>3);
      let v=bins.get(k);
      if(!v){v=[0,0,0,0];bins.set(k,v);}
      v[0]+=r;v[1]+=g;v[2]+=b;v[3]++;
    }
    const colors=Array.from(bins.values()).filter(b=>b[3]>=(illum ? 2 : 6)).map(b=>[b[0]/b[3],b[1]/b[3],b[2]/b[3],b[3]]);
    const pick=(pool,criterion,fraction)=>{
      if(!pool.length) return null;
      pool.sort((a,b)=>criterion(b)-criterion(a));
      const lim=pool.reduce((s,b)=>s+b[3],0)*fraction;
      let count=0; const mix=[0,0,0];
      for(const c of pool){
        const weight=Math.min(c[3],Math.max(1,lim-count));
        for(let j=0;j<3;j++) mix[j]+=c[j]*weight;
        count+=weight; if(count>=lim) break;
      }
      return mix.map(x=>Math.round(x/count));
    };
    // Con luz desigual la mediana de los píxeles de papel queda en sombra.
    // La concentración en los 16 colores de sobreimpresión distingue una copia digital.
    const counts=colors.map(v=>v[3]).sort((a,b)=>b-a);
    const flatMass=counts.slice(0,16).reduce((a,b)=>a+b,0)/counts.reduce((a,b)=>a+b,0);
    const photographed=flatMass<.72;
    const neutral=colors.filter(c=>Math.max(c[0],c[1],c[2])-Math.min(c[0],c[1],c[2])<49);
    const averagePaper=pick(neutral.filter(c=>Math.min(c[0],c[1],c[2])>155),c=>Math.min(c[0],c[1],c[2]),.35);
    let paper=pick(neutral.filter(c=>Math.min(c[0],c[1],c[2])>155),c=>Math.min(c[0],c[1],c[2]),photographed ? .065 : .35);
    const dyes=[];
    for(let ch=0;ch<3;ch++) {
      const c1=(ch+1)%3,c2=(ch+2)%3;
      const diff=c=>Math.min(c[c1],c[c2])-c[ch];
      const candidates=colors.filter(c=>diff(c)>55 && Math.max(c[c1],c[c2])>140);
      const rank=c=>diff(c)+.56*Math.max(c[c1],c[c2])-.20*c[ch];
      const ink=pick(candidates,rank,.20);
      if(illum && ink && paper){
        const candidates=colors.filter(c=>{
          const d1=c[c1]-c[ch],d2=c[c2]-c[ch];
          return Math.min(d1,d2)>32 && Math.min(d1,d2)>.18*Math.max(d1,d2);
        });
        const score=c=>(c[c1]+c[c2]-2*c[ch])+.35*Math.max(c[c1],c[c2])-.30*c[ch];
        const core=pick(candidates,score,.035);
        if(core)for(let i=0;i<3;i++)ink[i]=Math.round(.28*ink[i]+.72*core[i]);
      }
      dyes.push(ink);
    }
    const black=neutral.filter(c=>Math.min(c[0],c[1],c[2])>12 && Math.max(c[0],c[1],c[2])<61);
    if(photographed && averagePaper && paper){
      const residual=Math.max(...dyes.map((d,i)=>d?d[i]:0));
      // En papeles mates las tintas conservan reflectancia aun en el núcleo.
      // La cola más clara puede ser un reflejo y no el blanco del soporte.
      const confidence=clamp(1-(residual-18)/42,0,1)*clamp((245-Math.min(...averagePaper))/20,0,1);
      paper=paper.map((v,i)=>Math.round(averagePaper[i]+confidence*(v-averagePaper[i])));
    }
    if(illum && photographed && averagePaper && paper){
      // En bordes blanqueados por JPEG se conserva mejor la proporción entre canales del soporte.
      const bright=colors.filter(c=>c[0]>165 && c[1]>158 && c[2]>144 && Math.max(...c.slice(0,3))<249 && c[3]>=3);
      const ratio=(c,k)=>c[k]/c[0];
      const select=bright.filter(c=>c[0]>=c[1] && c[1]>=c[2] && c[0]-c[2]<52);
      if(select.length>5){
        const median=k=>{const a=select.slice().sort((a,b)=>ratio(a,k)-ratio(b,k)),n=a.reduce((s,p)=>s+p[3],0);let sum=0;for(const p of a){sum+=p[3];if(sum>=n*.42)return ratio(p,k);}return 1;};
        for(const k of [1,2])paper[k]=Math.round(.22*paper[k]+.78*paper[0]*median(k));
      }
    }
    if(paper)screen.paper=paper;
    for(let i=0;i<3;i++) if(dyes[i]) screen.inks[i]=dyes[i];
    screen.inks[3]=pick(black,c=>Math.log(c[3])+Math.min(...c.slice(0,3))*.025,.3)||screen.inks[3];
  }

  // Las aristas de una cuadrícula comparten fase en dos ejes. Votar en toda la
  // miniatura permite medir también si el centro de la referencia es una pared lisa.
  // En un original de tintas planas cada píxel pertenece a un pigmento.
  // Los tramos oscuros y estrechos que separan dos rellenos distintos miden
  // el contorno incluso cuando una de las tintas apenas ocupa superficie.
  function exactPlate(data,w,h) {
    const key=p=>(data[p]<<16)|(data[p+1]<<8)|data[p+2];
    const counts=new Map(),stride=Math.max(1,Math.ceil(w*h/45000));
    for(let i=0;i<data.length;i+=4*stride){
      const k=key(i);counts.set(k,(counts.get(k)||0)+1);
      if(counts.size>8)return null;
    }
    if(counts.size<3)return null;
    const inks=Array.from(counts,([k,count])=>{
      const lab=new Float32Array(3);
      toLab(k>>16,(k>>8)&255,k&255,lab,0);
      return {k,lab:Array.from(lab),count};
    }).sort((a,b)=>a.lab[0]-b.lab[0]);
    const widths=[],dark=inks[0].k;
    let runs=0;
    for(const vertical of [false,true]){
      const n=vertical?h:w,lines=vertical?w:h,step=vertical?w:1;
      for(let a=1;a<lines;a+=3){
        const start=vertical?a:a*w;
        let from=-1,previous=-1;
        for(let v=0;v<n;v++){
          const k=key((start+v*step)*4);
          if(k===dark){if(from<0)from=v;}
          else{
            if(from>=0 && previous>=0){
              runs++;
              if(k!==previous && v-from<=Math.max(4,.03*w))widths.push(v-from);
            }
            from=-1;previous=k;
          }
        }
      }
    }
    widths.sort((a,b)=>a-b);
    const width=widths.length>=12 && widths.length>runs*.48
      ? Math.max(1,Math.floor(widths[Math.floor(widths.length*.25)]*.5))/w : 0;
    const total=inks.reduce((n,i)=>n+i.count,0);
    return {width,palette:inks.map(i=>i.lab),shares:inks.map(i=>i.count/total)};
  }

  function inkGrid(data,w,h,look) {
    const axes=[[],[]], inks=look.palette.map(p=>fromLab(...p));
    for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
      const i=4*(y*w+x);
      for(let a=0;a<2;a++){
        const j=i+(a?4*w:4);
        const difference=Math.max(Math.abs(data[i]-data[j]),Math.abs(data[i+1]-data[j+1]),Math.abs(data[i+2]-data[j+2]));
        if(difference>20)axes[a].push([x+.5+(a?0:.5)-w/2,y+.5+(a ? .5 : 0)-h/2,Math.min(100,difference-16)]);
      }
    }
    if(axes.some(v=>v.length<60))return null;
    function project(points,a,c,s){
      const n=a?h:w, hist=new Float64Array(n);
      for(const [x,y,weight] of points){
        const pos=(a?-s*x+c*y:c*x+s*y)+n/2, i=Math.floor(pos), f=pos-i;
        if(i>=0 && i+1<n){hist[i]+=(1-f)*weight;hist[i+1]+=f*weight;}
      }
      const cap=hist.slice().sort()[Math.floor(n*.97)];let sum=0;
      for(let i=0;i<n;i++){hist[i]=Math.min(cap,hist[i]);sum+=hist[i];}
      return {hist,sum};
    }
    // El módulo mide la repetición. El argumento sitúa el centro de una celda.
    function phase({hist,sum},freq){
      const angle=2*Math.PI*freq/w, c=Math.cos(angle),s=Math.sin(angle);
      let re=0,im=0,x=1,y=0;
      for(const weight of hist){
        re+=weight*x;im+=weight*y;
        const t=x*c-y*s;y=x*s+y*c;x=t;
      }
      return [Math.hypot(re,im)/Math.max(1,sum),Math.atan2(im,re)/(2*Math.PI)];
    }
    const max=Math.min(100,w/3);
    let best=null;
    for(let deg=-4.5;deg<=4.5;deg+=.5){
      const angle=deg*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
      const projected=axes.map((v,i)=>project(v,i,c,s));
      for(let f=12;f<=max;f++){
        const x=phase(projected[0],f);
        if(x[0]<.24)continue;
        const y=phase(projected[1],f), strength=Math.min(y[0],x[0]);
        if(strength>.24 && (!best || strength>best.strength+.004))best={deg,f,strength,projected};
      }
    }
    if(!best)return null;
    const {deg,projected}=best;
    let freq=best.f, quality=0,px=0,py=0;
    for(let f=best.f-.9;f<=best.f+.91;f+=.1){
      const x=phase(projected[0],f),y=phase(projected[1],f),q=Math.min(x[0],y[0]);
      if(q>quality){quality=q;freq=f;px=x[1];py=y[1];}
    }
    if(quality<.32)return null;
    const theta=deg*Math.PI/180,c=Math.cos(theta),s=Math.sin(theta),step=w/freq;
    const rows=Math.ceil(h/step),cols=Math.ceil(freq),labels=new Int16Array(rows*cols).fill(-1);
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
      const u=(i+px+.5)*step-w/2,v=(j+py+.5)*step-h/2;
      const x=Math.floor(c*u-s*v+w/2),y=Math.floor(s*u+c*v+h/2);
      if(x<0||x>=w||y<0||y>=h)continue;
      const k=(y*w+x)*4;let min=Infinity;
      for(let t=0;t<inks.length;t++){
        const rgb=inks[t],d=(data[k]-rgb[0])**2+(data[k+1]-rgb[1])**2+(data[k+2]-rgb[2])**2;
        if(d<min){min=d;labels[j*cols+i]=t;}
      }
    }
    // Un damero alterna en diagonal incluso después de rectificar la toma.
    let cross=0,tiles=0;
    for(let j=1;j<rows;j++)for(let i=1;i<cols;i++){
      const k=j*cols+i,a=labels[k],b=labels[k-1],c=labels[k-cols],d=labels[k-cols-1];
      if(Math.min(a,b,c,d)<0 || a===b && a===c && a===d)continue;
      tiles++;
      if(a===d && b===c && a!==b)cross++;
    }
    if(tiles<28)return null;
    return {cells:Math.round(freq*(Math.abs(s)+c)),bayer:cross/tiles>.065};
  }

  function learn(source, sw, sh, region) {
    const r = region || [0, 0, sw, sh];
    const long = Math.max(r[2], r[3]), k = Math.min(1, 256 / long);
    const tw = Math.max(16, Math.round(r[2] * k)), th = Math.max(16, Math.round(r[3] * k));
    const thumb = surface({ canvas: null, ctx: null }, tw, th);
    thumb.ctx.imageSmoothingEnabled = true; thumb.ctx.imageSmoothingQuality = 'high';
    // El recorte fino, sin reducir: FFT_N de lado del centro de la referencia (o toda, si es pequeña).
    const side = Math.min(FFT_N, Math.floor(Math.min(r[2], r[3])));
    const ref = surface({ canvas: null, ctx: null }, Math.round(r[2]), Math.round(r[3]));
    ref.ctx.drawImage(source, r[0], r[1], r[2], r[3], 0, 0, ref.canvas.width, ref.canvas.height);
    const sensorNoise = photoSurface(ref);
    thumb.ctx.drawImage(ref.canvas, 0, 0, tw, th);
    const fineCanvas = surface({ canvas: null, ctx: null }, FFT_N, FFT_N);
    fineCanvas.ctx.imageSmoothingEnabled = false;
    fineCanvas.ctx.drawImage(ref.canvas, (ref.canvas.width - side) / 2, (ref.canvas.height - side) / 2, side, side, 0, 0, FFT_N, FFT_N);
    const fd = fineCanvas.ctx.getImageData(0, 0, FFT_N, FFT_N).data, lum = new Float32Array(FFT_N * FFT_N), tmp = new Float32Array(3);
    for (let i = 0, p = 0; i < lum.length; i++, p += 4) { toLab(fd[p], fd[p + 1], fd[p + 2], tmp, 0); lum[i] = tmp[0]; }
    // (si la referencia es más pequeña que el recorte, se amplió sin suavizar: las medidas se corrigen con «span»)
    const span = ref.canvas.width * (FFT_N / side);
    // «Grano»: cuatro recortes más, en los cuartos de la referencia (si es bastante mayor que el recorte).
    const moreCrops = () => {
      const w = ref.canvas.width, h = ref.canvas.height, out = [];
      if (side < FFT_N || Math.min(w, h) < 1.5 * side) return out;
      const extra = surface({ canvas: null, ctx: null }, FFT_N, FFT_N), t = new Float32Array(3);
      for (const [fx, fy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
        extra.ctx.drawImage(ref.canvas, clamp(Math.round(w * fx - side / 2), 0, w - side), clamp(Math.round(h * fy - side / 2), 0, h - side), side, side, 0, 0, FFT_N, FFT_N);
        const d = extra.ctx.getImageData(0, 0, FFT_N, FFT_N).data, l = new Float32Array(FFT_N * FFT_N);
        for (let i = 0, p = 0; i < l.length; i++, p += 4) { toLab(d[p], d[p + 1], d[p + 2], t, 0); l[i] = t[0]; }
        out.push({ lum: l, rgb: d });
      }
      extra.canvas.width = extra.canvas.height = 0;
      return out;
    };
    // La paleta sale de la referencia a su tamaño, pero solo de sus puntos «de interior»: los que
    // se parecen a sus cuatro vecinos. Un borde desenfocado es una mezcla de dos tintas, y contarlo
    // inventa tintas que no existen.
    const W = ref.canvas.width, H = ref.canvas.height, full = ref.ctx.getImageData(0, 0, W, H).data;
    const stride = Math.max(1, Math.round(Math.sqrt(W * H / 20000))), cand = [];
    for (let y = 1; y < H - 1; y += stride) for (let x = 1; x < W - 1; x += stride) {
      const i = 4 * (y * W + x);
      let g = 0;
      for (let c = 0; c < 3; c++) g += Math.abs(full[i + c] - full[i + c + 4]) + Math.abs(full[i + c] - full[i + c - 4]) + Math.abs(full[i + c] - full[i + c + 4 * W]) + Math.abs(full[i + c] - full[i + c - 4 * W]);
      cand.push([g, x, y]);
    }
    // ¿Fondo liso? Una figura sobre negro absoluto (o blanco, o un color plano) es casi toda fondo: sus
    // puntos «de interior» —los más lisos— eran TODOS del fondo, y la figura se quedaba fuera de la
    // paleta (un esqueleto azul y rosa sobre negro salía «dos tintas: negro y azul»). Si un solo color,
    // liso, ocupa buena parte de la referencia, es el fondo: lo liso se busca en lo que NO es fondo, y
    // el fondo entra en la paleta como una tinta más, sin pasar de la mitad de las muestras (para que
    // las tintas de la figura no se queden por debajo de lo que cuenta como tinta).
    const back = backdrop(cand, full, W);
    const isBack = back ? i => Math.abs(full[i] - back.rgb[0]) + Math.abs(full[i + 1] - back.rgb[1]) + Math.abs(full[i + 2] - back.rgb[2]) <= 36 : () => false;
    const figure = back ? cand.filter(c => !isBack(4 * (c[2] * W + c[1]))) : cand;
    const flat = figure.map(c => c[0]).sort((p, q) => p - q)[Math.floor(figure.length * 0.55)];
    let kept = figure.filter(c => c[0] <= flat), backN = 0;
    if (back) {
      const behind = cand.filter(c => isBack(4 * (c[2] * W + c[1])));
      back.share = +(behind.length / cand.length).toFixed(3);
      backN = Math.min(behind.length, kept.length);                // el fondo, como mucho la mitad de las muestras
      const step = behind.length / Math.max(1, backN);
      for (let k = 0; k < backN; k++) kept.push(behind[Math.floor(k * step)]);
    }
    if (!kept.length) kept=cand;
    const sn = kept.length, pts = new Float32Array(sn * 5), sparse = new Uint8ClampedArray(sn * 4);
    kept.forEach(([, x, y], k) => { const i = 4 * (y * W + x); pts.set([x / W - 0.5, y / H - 0.5, full[i], full[i + 1], full[i + 2]], k * 5); sparse.set([full[i], full[i + 1], full[i + 2], 255], k * 4); });
    const thumbData = thumb.ctx.getImageData(0, 0, tw, th).data;
    const low = halve(ref.canvas, 40);
    const lowData = low.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, low.width, low.height).data;
    // ¿Luz desigual? Si un plano de luz la explica Y al deshacerlo la paleta mejora, se deshace (en
    // las muestras de la paleta, en la miniatura y en la imagen de los tonos).
    let light = null;
    const plane = lightPlane(pts, sn), asIs = plane ? { thumb: new Uint8ClampedArray(thumbData), low: new Uint8ClampedArray(lowData), sparse: new Uint8ClampedArray(sparse) } : null;
    if (plane) {
      const fixed = new Uint8ClampedArray(sn * 4);
      for (let k = 0; k < sn; k++) { const gain = lightGain(plane, pts[k * 5], pts[k * 5 + 1]); fixed[k * 4] = sparse[k * 4] * gain; fixed[k * 4 + 1] = sparse[k * 4 + 1] * gain; fixed[k * 4 + 2] = sparse[k * 4 + 2] * gain; fixed[k * 4 + 3] = 255; }
      const before = palette(labImage(sparse, sn), sn), after = palette(labImage(fixed, sn), sn);
      if (after.error < before.error * 0.65 || after.colors.length < before.colors.length) {
        light = plane;
        sparse.set(fixed);
        const undo = (data, w, h) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = 4 * (y * w + x), gain = lightGain(plane, (x + 0.5) / w - 0.5, (y + 0.5) / h - 0.5); data[i] *= gain; data[i + 1] *= gain; data[i + 2] *= gain; } };
        undo(thumbData, tw, th); undo(lowData, low.width, low.height);
      }
    }
    // (una imagen a la mitad, promediando de 2 × 2)
    const half = t => { const w2 = tw >> 1, h2 = th >> 1, out = new Uint8ClampedArray(w2 * h2 * 4); for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) for (let c = 0; c < 3; c++) { const i = 4 * (2 * y * tw + 2 * x) + c; out[4 * (y * w2 + x) + c] = (t[i] + t[i + 4] + t[i + 4 * tw] + t[i + 4 * tw + 4] + 2) >> 2; } return { data: out, n: w2 * h2 }; };
    const measure = (t, l, sp) => analyze({ data: t, width: tw, height: th }, { lum, n: FFT_N, span, zoom: FFT_N / side, rgb: fd, more: moreCrops }, { data: sp, n: sn }, { data: l, n: low.width * low.height }, back ? { rgb: back.rgb, share: back.share, samples: backN } : null, half(t));
    let look = measure(thumbData, lowData, sparse);
    // (la luz desigual solo se deshace en un cartel: tintas planas que la luz del cuarto aclara de un
    //  lado. En una imagen de color continuo, un degradado es de la imagen —un cielo, un fondo de
    //  estudio—: deshacerlo le aplanaba los tonos y le cambiaba los colores)
    if (light && !look.limited) { light = null; look = measure(asIs.thumb, asIs.low, asIs.sparse); }
    if (light) {
      // Corregir también la imagen de trabajo y su recorte fino antes de medir
      // textura y contorno. La ganancia del plano se separa en dos ejes.
      const image = ref.ctx.getImageData(0, 0, W, H);
      const gx = Float32Array.from({length: W}, (_, x) => Math.exp(-light.bx*((x+0.5)/W-0.5)/2.2));
      for (let y = 0; y < H; y++) {
        const gy = Math.exp(-light.by*((y+0.5)/H-0.5)/2.2);
        for (let x = 0; x < W; x++) {
          const i = (y*W+x)*4, gain = clamp(gx[x]*gy, 0.55, 1.9);
          for (let c = 0; c < 3; c++) image.data[i+c] *= gain;
        }
      }
      ref.ctx.putImageData(image, 0, 0);
      fineCanvas.ctx.drawImage(ref.canvas, (W-side)/2, (H-side)/2, side, side, 0, 0, FFT_N, FFT_N);
      fd.set(fineCanvas.ctx.getImageData(0, 0, FFT_N, FFT_N).data);
      for (let i = 0; i < lum.length; i++) {
        toLab(fd[4*i], fd[4*i+1], fd[4*i+2], tmp, 0);
        lum[i] = tmp[0];
      }
      FINE.lum = null;
      look = measure(thumbData, lowData, sparse);
      look.light = { bx: +light.bx.toFixed(3), by: +light.by.toFixed(3), r2: light.r2 };
    }
    // Suavidad y resplandor (solo en color continuo sin trama ni píxel: en un cartel, el borde es el look).
    let bare = null;
    if (!look.limited && !look.pixel && look.screen.type === 'none') {
      const t = light ? thumbData : asIs ? asIs.thumb : thumbData, sp = light ? sparse : asIs ? asIs.sparse : sparse, L = new Float32Array(tw * th), tmp3 = new Float32Array(3);
      for (let i = 0; i < tw * th; i++) { toLab(t[i * 4], t[i * 4 + 1], t[i * 4 + 2], tmp3, 0); L[i] = tmp3[0]; }
      const edges = {}, soft = softOf(L, tw, th, edges), glow = glowOf(t, tw, th, soft);
      if (glow) {
        // Los tonos, el color y la paleta se miden otra vez sobre la referencia sin su resplandor: si
        // no, el halo contaba como tonos de la imagen y la cámara lo ponía dos veces.
        bare = surface({ canvas: null, ctx: null }, tw, th);
        const im = bare.ctx.createImageData(tw, th); im.data.set(glow.bare); bare.ctx.putImageData(im, 0, 0);
        const low2 = halve(bare.canvas, 40), lowBare = low2.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, low2.width, low2.height).data, spBare = new Uint8ClampedArray(sp);
        for (let k = 0; k < sn; k++) { const g = glow.at(pts[k * 5] + 0.5, pts[k * 5 + 1] + 0.5); for (let c = 0; c < 3; c++) spBare[k * 4 + c] = Math.round(255 * Math.pow(Math.max(0, LIN[sp[k * 4 + c]] - g[c]), 1 / 2.2)); }
        look = analyze({ data: glow.bare, width: tw, height: th }, { lum, n: FFT_N, span, zoom: FFT_N / side, rgb: fd, more: moreCrops }, { data: spBare, n: sn }, { data: lowBare, n: low2.width * low2.height }, back ? { rgb: back.rgb, share: back.share, samples: backN } : null, half(glow.bare));
        look.glow = { amount: glow.amount, size: glow.size };
        if (glow.from) look.glow.from = glow.from;
        if (glow.tint) look.glow.tint = glow.tint;
      }
      if (soft) look.soft = soft;
      // (con contraste local no hay línea de tinta: lo que parecía línea era su borde oscuro)
      if (edges.clarity) { look.clarity = edges.clarity; look.edge = 0; }
    }
    // Un degradado continuo puede agruparse en pocos centros bien separados.
    // Las tintas planas, en cambio, dejan un error interior cercano a cero.
    if (light && look.limited && look.palette.length > 2) {
      // Un reflejo deja a veces una copia muy poco frecuente de la misma tinta.
      const keep = look.palette.map((c,i) => look.shares[i] > 0.024 || !look.palette.some((d,j) =>
        j !== i && look.shares[j] > 0.08 && Math.abs(c[0]-d[0]) < 0.12 && Math.hypot(c[1]-d[1],c[2]-d[2]) < 0.026));
      if (keep.filter(Boolean).length >= 2) {
        look.palette = look.palette.filter((_,i) => keep[i]);
        look.shares = look.shares.filter((_,i) => keep[i]);
      }
    }
    if (!look.limited && look.chroma < 0.04 && ['dot','line'].includes(look.screen.type)) {
      const a = look.palette[0], b = look.palette[look.palette.length-1];
      const groups = [[],[]];
      look.palette.forEach((c,i) => groups[+(c[0] > (a[0]+b[0])/2)].push([c,look.shares[i]]));
      const compact = groups.every(g => {
        const major=g.filter(x=>x[1]>=0.04);
        return major.length && major.at(-1)[0][0]-major[0][0][0]<0.22;
      });
      if (b[0]-a[0] > 0.42 && compact) {
        const shares = groups.map(g=>g.reduce((sum,x)=>sum+x[1],0));
        look.palette = groups.map((g,i)=>[0,1,2].map(k=>g.reduce((sum,x)=>sum+x[0][k]*x[1],0)/shares[i]));
        look.shares = shares; look.limited = true; look.screen.strength = 1;
      }
    }
    // En una trama el punto más claro todavía mezcla papel y tinta.
    if (light && look.limited && look.screen.type === 'none') {
      const paper=look.palette.at(-1);
      if (paper[0]>0.76 && paper[0]<0.94 && Math.hypot(paper[1],paper[2])<0.075) {
        // En un impreso el papel más iluminado conserva mejor el blanco. Subir
        // solo la fracción que cabe sin quemarlo, con la inclinación observada.
        const gain=Math.min(0.965/paper[0],Math.exp(Math.hypot(light.bx,light.by)*0.09));
        for (const ink of look.palette) for(let i=0;i<3;i++) ink[i]=+(ink[i]*gain).toFixed(4);
      }
    }
    if (sensorNoise && !look.grain.amount) look.grain.sensor = +sensorNoise.toFixed(3);
    if(look.limited && !look.pixel && look.screen.type==='none' && !sensorNoise && look.error>.006
        && look.byLight>.85 && look.chroma<.065){
      // En el interior de una tinta plana se repite el mismo RGB. Un degradado
      // puede tener pocos centros de color pero no concentra sus muestras en ellos.
      const counts=new Map();
      let n=0;
      for(let i=0;i<full.length;i+=4*Math.max(1,Math.ceil(W*H/8000))){
        if(isBack(i))continue;
        const key=(full[i]<<16)|(full[i+1]<<8)|full[i+2];
        counts.set(key,(counts.get(key)||0)+1);n++;
      }
      const top=Array.from(counts.values()).sort((a,b)=>b-a).slice(0,look.palette.length);
      if(n>=48 && top.reduce((sum,v)=>sum+v,0)<.5*n)look.limited=false;
    }
    const inkPlate=look.limited && (look.pixel || ['line','dot'].includes(look.screen.type)
      || look.palette.length>=3 && look.error<.012);
    if (inkPlate || !look.ground || look.back < 0.55 || (!look.limited && ((look.chroma < 0.018 && Math.hypot(...look.mean)<0.02) || look.glow))) {
      look.absoluteTone = true;
      const inks = look.palette;
      const separated = inks.every((c, i) => !i || c[0] - inks[i - 1][0] > 0.065);
      if (look.limited && look.screen.type!=='noise' && (inkPlate || separated || look.pixel || look.screen.type !== 'none')) look.bandPal = true;
    }
    const flatPlate=!look.pixel && look.screen.type==='none' ? exactPlate(full,W,H) : null;
    const trace=flatPlate?.width ? flatPlate : tracedInks(full,W,H,look);
    const lineWidth = trace ? trace.width : look.error < 0.025 ? outlineWidth(full, W, H, look) : 0;
    const rosette = printScreen(fd, FFT_N, look, span);
    if (rosette) {
      processPigments(full,W,H,rosette);
      look.screen.type = 'cmyk';
      look.screen.freq = Math.abs(rosette.freq-Math.round(rosette.freq))<.06 ? Math.round(rosette.freq) : rosette.freq;
      look.print = { paper: rosette.paper, inks: rosette.inks, angles: rosette.angles };
    } else if (lineWidth) {
      if (trace) {
        look.screen = {type:'none',freq:0,angle:0,strength:0};
        look.palette=trace.palette; look.shares=trace.shares;
      }
      look.edgeW = +(Math.max(1,Math.floor(lineWidth*W+(light && !sensorNoise && look.palette.at(-1)[0]<.86 ? .65 : .25)))/W).toFixed(5);
      look.bandPal = true; look.absoluteTone = true; look.limited = true;
    } else if (!look.limited && !look.pixel && look.screen.type === 'none' && look.chroma > 0.02) {
      const shift = lateralCA(thumbData, tw, th);
      if (shift) look.ca = +shift.toFixed(5);
    }
    if (!look.print && !look.edgeW && look.palette.length>=3 && look.limited
        && (look.chroma>.012 || look.error<.003)) {
      const grid=inkGrid(thumbData,tw,th,look);
      if(grid){
        look.pixel=grid.cells;
        look.screen={type:grid.bayer?'bayer':'none',freq:grid.bayer?grid.cells:0,angle:0,strength:grid.bayer?1:0};
        look.limited=true;look.bandPal=true;look.absoluteTone=true;
      }
    }
    if (look.bandPal && !look.pixel && ['dot','line'].includes(look.screen.type)){
      const step=Math.PI/12, angle=look.screen.angle;
      const nearest=Math.round(angle/step)*step, skew=angle-nearest;
      if(Math.abs(skew)<.055 && (Math.abs(skew)<.004 || light || sensorNoise || look.grain.sensor)) {
        look.screen.freq*=Math.cos(skew)+Math.abs(Math.sin(skew));
        look.screen.angle=nearest;
      }
      if(Math.abs(look.screen.freq-Math.round(look.screen.freq))<(look.screen.type==="line" ? .34 : .18)) look.screen.freq=Math.round(look.screen.freq);
    }
    if(look.edgeW && look.palette.length>4) {
      const keep=look.shares.map((v,i)=>i===0 || v>.016);
      if(keep.filter(Boolean).length>=3){
        look.shares=look.shares.filter((_,i)=>keep[i]);
        look.palette=look.palette.filter((_,i)=>keep[i]);
      }
    }
    if (look.limited && look.ot) { delete look.ot; look.otOwn = 0; }
    if (look.absoluteTone && !look.print && !look.edgeW && !look.ca && !look.pixel && look.screen.type === 'none') {
      const stamp=surface({canvas:null,ctx:null},32,24);
      stamp.ctx.drawImage(ref.canvas,0,0,32,24);
      look.layout=sceneLayout(stamp.ctx.getImageData(0,0,32,24).data,32,24);
    }
    if (look.bandPal && look.limited && (look.pixel || look.edgeW || ['dot','line'].includes(look.screen.type))) {
      const paper=look.palette.reduce((a,b)=>a[0]>b[0]?a:b);
      if(paper[0]>.72 && paper[0]<.935 && (Math.hypot(paper[1],paper[2])<.08 || look.edgeW && light)) {
        const amp=light ? Math.hypot(light.bx,light.by) : 0;
        const pale=[];
        const prgb=fromLab(...paper), min=Math.min(...prgb)*.88;
        for(let i=0;i<full.length;i+=4*Math.ceil(W*H/9000)) {
          const r=full[i],g=full[i+1],b=full[i+2];
          if(Math.min(r,g,b)>min && Math.max(r,g,b)-Math.min(r,g,b)<55)
            pale.push((r+g+b)/3);
        }
        pale.sort((a,b)=>a-b);
        const spread=pale.length>=40?pale[Math.floor(pale.length*.81)]/Math.max(1,pale[pale.length>>1])-1:0;
        const possible=Math.min(.965/paper[0]-1,Math.max(amp*.105,spread*.95));
        const limit=light && look.edgeW ? clamp(amp*.12,.025,.14) : .16;
        if(possible>.006){
          // En un grabado de dos tintas la separación deja muestras directas de papel.
          const screened=look.screen.type==='line' && look.palette.length===2;
          const lift=screened ? Math.min(.965/paper[0]-1,1.25*possible) : possible;
          look.inkLift=Math.round(Math.min(limit,lift)*255);
        }
      }
    }
    if (!look.pixel && !look.print && !look.edgeW && look.screen.type==='none'
        && look.chroma<.009 && Math.hypot(...look.mean)<.008) {
      const levels=new Uint32Array(256);
      for(let i=0;i<full.length;i+=16)levels[full[i+1]]++;
      const occupied=levels.filter(n=>n>=4).length;
      if(occupied>=12 && (!look.limited || look.error>.008 || occupied>=32)){
        look.absoluteTone=true;look.limited=false;delete look.bandPal;
        if(look.cdf[0]>=.06 || look.cdf[32]<=.88)look.transferV=6;
      }
    }
    if (look.bandPal || !look.transferV && look.absoluteTone && !look.limited && !look.pixel && !look.ca && !look.print
        && look.screen.type === 'none' && !look.glow && look.chroma < .016
        && Math.hypot(...look.mean) < .012 && look.cdf[0]<.06 && look.cdf[32]>.88)
      look.transferV = look.bandPal ? 5 : 2;
    if (!look.limited && !look.pixel && !look.grain.amount && look.screen.type==='none'){
      const fine=sensorNoise ? sharedGrain(ref.noisyPixels,W,H) : fineGrain(full,W,H);
      if(fine) Object.assign(look.grain,fine);
    }
    let gradeImage=bare ? bare.ctx.getImageData(0,0,tw,th).data : asIs && !light ? asIs.thumb : thumbData;
    const lamp=!look.limited && !look.pixel && !look.print && !look.transferV ? illumination(full,W,H) : null;
    if(lamp){
      gradeImage=new Uint8ClampedArray(gradeImage);
      const boost=.18*Math.hypot(...lamp);
      for(let y=0;y<th;y++)for(let x=0;x<tw;x++){
        const offset=4*(y*tw+x);

        const gain=Math.exp(boost-lamp[0]*((x+.5)/tw-.5)-lamp[1]*((y+.5)/th-.5));
        for(let ch=0;ch<3;ch++)gradeImage[offset+ch]*=.4+.6*gain;
      }
    }
    let response = look.print ? pressResponse(look.print) : colorResponse(look,gradeImage,!!lamp || !!sensorNoise || !!plane,asIs && !light ? asIs.thumb : thumbData);
    // El color es el look: a una referencia de color propio no se le busca la respuesta de una emulsión.
    const own = ownColorOf(look, asIs && !light ? asIs.thumb : thumbData);
    if (own && response && KEEPS_HUE.includes(response[0])) response = null;
    const weakTone=!own && !look.limited && !look.print && !look.pixel && !look.transferV && !look.edgeW
      && look.screen.type==='none' && look.byLight<.72 && look.chroma>.025 && !look.glow
      && look.back>.40;
    const established=response && (response[0]===10 || look.glow);
    const radial=!own && look.ca && (look.back>.25 || !established);
    if(radial || weakTone){
      look.absoluteTone=true;
      const cast=look.ca ? [0,0] : neutralCast(gradeImage);
      const bias=x=>Math.round(255*clamp(.5+x/.4,0,1));
      const black=look.ca ? .06*clamp((.14-look.cdf[0])/.14,0,1) : .30*clamp(look.cdf[0]-.04,0,.22);
      const white=look.ca ? 1-.06*clamp((look.cdf[32]-.90)/.10,0,1) : 1-.30*clamp(.98-look.cdf[32],0,.22);
      // Sin una exposición conocida, el contraste de la lente mantiene el gris medio.
      const radialToe=(black+1-white)/2;
      response=[look.ca?11:10,Math.round(255*(look.ca?radialToe:black)),Math.round(255*(look.ca?1-radialToe:white)),bias(cast[0]),bias(cast[1]),128,128,128,77,0,0,0,128,128];
    }
    if(!radial && !weakTone && response && (response[0]===1 || response[0]===10) && lamp) {
      // La compensación de luces modifica la exposición; el color de los
      // neutros se lee antes de que el canal más claro llegue a saturarse.
      const original=colorResponse(look,asIs && !light ? asIs.thumb : thumbData,false);
      if(original && original[0]===10 && response[0]===1)response=original;
      else if(original && (original[0]===1 || original[0]===10)) {
        response[3]=original[3];response[4]=original[4];
        response[1]=Math.round(.6*response[1]+.4*original[1]);
        response[2]=Math.round(.6*response[2]+.4*original[2]);
      }
    }
    const studioBackdrop=look.ground && look.back>.4 && (look.ground[0]<.05 || look.ground[0]>.95);
    if (response && !(studioBackdrop && look.glow && response[0]===2)) {
      if(response[0]===1 && !look.ca && !look.clarity && response[6]===128 && look.grain.amount>.018
          && response[5]>140 && Math.hypot(response[3]-128,response[4]-128)<26){
        // Una emulsión de alta saturación con grano fino conserva los extremos
        // y concentra el contraste en los tonos medios.
        response[0]=7;
        response[5]=Math.min(186,Math.round(response[5]+.40*(response[5]-128)));
        for(const ch of [3,4])response[ch]=Math.round(128+.38*(response[ch]-128));
      }
      if(response[0]===1 && look.glow && look.glow.tint && look.cdf[0]<.10 && look.grain.tone){
        // En halación cálida con sombras recortadas, la luz que llega al canal
        // menos sensible incluye fuga del núcleo. Descontarla antes de componer.
        const t=look.glow.tint,spread=Math.max(...t)-Math.min(...t);
        if(spread>.5){
          for(const ch of [3,4])response[ch]=Math.round(128+.65*(response[ch]-128));
        }
      }
      if(response[0]===10 && !look.ca && !look.clarity && look.grain.amount>.035 && look.grain.rho!=null){
        // A baja correlación el ruido del sensor acorta artificialmente el tamaño del grumo.
        const grain=look.grain, noise=clamp((.35-grain.rho)/.35,0,1);
        grain.cells=Math.round(grain.cells/(1+.52*noise));
        grain.amount=+(grain.amount*(1-.12*noise)).toFixed(4);
      }
      if(response[0]===3 && look.glow && !look.glow.tint){
        const a=response[9]-128,b=response[10]-128,c=response[12]-128,d=response[13]-128;
        const similar=clamp((a*c+b*d)/Math.max(1,Math.hypot(a,b)*Math.hypot(c,d)),0,1);
        if(similar>.80 && Math.min(Math.hypot(a,b),Math.hypot(c,d))>20){
          const rgb=fromLab(.7,(a+c)*.4/255,(b+d)*.4/255),y=.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
          look.glow.tint=rgb.map(v=>+clamp(.3+.7*v/Math.max(1,y),.4,1.5).toFixed(2));
          response[8]=Math.round(.40*response[8]+.60*response[11]);
        }
      }
      if(response[0]===10 && look.clarity)look.clarity.gain=+(look.clarity.gain*.82).toFixed(3);
      if(response[0]===4){
        response[1]=Math.round(.42*response[1]+.58*60);
        response[2]=Math.round(.43*response[2]+.57*230);
        for(const k of [9,10])response[k]=Math.round(response[k]-.065*(response[k+3]-response[k]));
      }
      look.grade = response;
      look.linearLight = true;
      if(look.glow)look.transferLight=true;
      if(response[0]!==5 && (lamp || plane || sensorNoise) && !look.grain.tone && look.grain.amount<.024
          && (look.ca || look.clarity || response[0]===2 || response[0]===6 || response[0]===1 && !look.glow)){
        look.grain.amount=0;look.grain.cells=0;
      }
      if((response[0]===2 || response[0]===6) && !look.grain.tone && look.grain.amount<.019){
        look.grain.amount=0;look.grain.cells=0;
      }
      if(response[0]===3 && look.grain.amount<.02 && (sensorNoise || look.grain.cells>100)){
        look.grain.amount=0; look.grain.cells=0;
      }
      if (!look.layout) {
        const stamp=surface({canvas:null,ctx:null},32,24);
        stamp.ctx.drawImage(ref.canvas,0,0,32,24);
        look.layout=sceneLayout(stamp.ctx.getImageData(0,0,32,24).data,32,24);
      }
    }
    if (own && !look.grade && !ownColor(look)) look.own = true;       // (lo que no se deduce de sus números viaja con el look)
    softPhoto(look, lum, span);
    look = fit(look, fineCanvas.canvas, span, ref.canvas, undefined, bare && bare.canvas);
    measure81(look, full);
    look.name = nameOf(look);
    // «texturas»: los rasgos de la textura de la referencia (su detalle fino, sin el color: el color es el
    // de su dibujo), para buscarle una parecida en la biblioteca (texturas.js). No se guarda con el look.
    if (window.flipTexturas && flipTexturas.rasgos) { try { Object.defineProperty(look, '_tex', { value: { rasgos: flipTexturas.rasgos(fd, FFT_N, FFT_N, { sinColor: true }), lado: side / ref.canvas.width }, enumerable: false, configurable: true, writable: true }); } catch (_) {} }
    // La miniatura para la galería: el centro de la referencia, 96 × 96 (unos 3 KB; no sale del teléfono).
    try {
      const mini = surface({ canvas: null, ctx: null }, 96, 96), m = Math.min(tw, th);
      mini.ctx.imageSmoothingEnabled = true; mini.ctx.imageSmoothingQuality = 'high';
      mini.ctx.drawImage(thumb.canvas, (tw - m) / 2, (th - m) / 2, m, m, 0, 0, 96, 96);
      look.thumb = mini.canvas.toDataURL('image/jpeg', 0.72);
    } catch (_) {}
    return look;
  }
  // «Detalle sobre lo difuso» (K5-A): el look lo lleva solo si lo aprendió así (campo en true, con su
  // suavidad medida de hasta el 0,25 % del ancho). Ausente, de otro tipo o fuera de escala: la ruta de
  // siempre. Lo mismo decide el render y el enlace (pack), así la copia pinta como el original.
  function softDetail(look) {
    return look.softDetail === true && look.soft > 0 && look.soft <= 0.0025 && !look.clarity && !look.transferV && !look.limited;
  }
  // En una foto con grano fuerte y una dominante, un valle de luz puede ser pelo o
  // ruido, no tinta. Buscamos además bordes anchos a escala nativa: en la miniatura
  // de 256 ya no se distingue un desenfoque de uno o dos píxeles del original.
  function softPhoto(look, lum, span) {
    const g = look.grain;
    if (!look.edge || look.edgeW || look.limited || look.print || look.pixel || look.transferV ||
        look.bandPal || look.ca || look.ground || look.screen.type !== 'none' || look.glow ||
        look.clarity || look.soft || !look.ot || (look.grade && look.grade[0] !== 10) ||
        !g.oct || !g.tone || g.resampled || g.amount < .055 || look.byLight >= .75 ||
        look.chroma < .045 || Math.hypot(...look.mean) < .045) return;
    const base = look.palette[look.shares.indexOf(Math.max(...look.shares))];
    if (base[0] < .5 || Math.hypot(base[1], base[2]) < .08) return;
    const width = softOf(lum, FFT_N, FFT_N, null, .25) * FFT_N;
    if (!width) return;
    // El cuartil de bordes más suaves recoge también profundidad de campo.
    // No extender todo ese desenfoque a los detalles del plano enfocado.
    look.soft = +Math.min(.0025, width / span).toFixed(5);
    look.softDetail = true;
    look.edge = 0;
    // Limitar el contraste RMS de las octavas y el peso de la más gruesa,
    // donde también entra la textura de la escena. Amortiguar picos por luz.
    g.oct[3] = +(g.oct[3] * .15).toFixed(4);
    const rms = Math.hypot(...g.oct);
    g.amount = +Math.min(g.amount, (g.was || g.amount) * .0085 / Math.max(rms, .0001)).toFixed(4);
    g.tone = g.tone.map(v => +Math.sqrt(v).toFixed(3));
  }
  // Fotografía continua con dominante y evidencia óptica. No inferir este
  // tratamiento en tiempo de dibujo: un look antiguo conserva su respuesta.
  // (el grano por tamaños se pierde al reducir la foto: basta el grano medido, para que la misma foto a otro
  // tamaño dé el mismo look; por lo mismo vale la respuesta 1, vecina de la 10)
  function photo81(l) {
    return l.absoluteTone && !l.limited && !l.print && !l.pixel && !l.transferV && !l.bandPal &&
      !l.ca && !l.edgeW && !l.ground && l.screen.type === 'none' && !l.clarity && !(l.soft >= .009) &&
      (!l.grade || l.grade[0] === 10 || l.grade[0] === 1) && (l.grain.oct || l.glow || l.grain.amount >= .02) && l.byLight < .82 &&
      l.chroma > .018 && Math.hypot(...l.mean) > .025 && l.ot;
  }
  const linear81 = Float32Array.from({ length: 256 }, (_, k) => {
    const v = k / 255;
    return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
  });
  function measure81(look, data) {
    if (!photo81(look)) return;
    // La referencia tal como se ve, incluido su velo. Cotas de muestreo
    // independientes de la resolución y de la cuadrícula del JPEG.
    const bands = new Float64Array(20), count = Math.min(65536, data.length / 4), lights = new Float32Array(count);
    for (let k = 0; k < count; k++) {
      const i = 4 * Math.floor((k + .5) * data.length / (4 * count));
      const r = linear81[data[i]], g = linear81[data[i+1]], b = linear81[data[i+2]];
      const l = Math.cbrt(.4122214708*r + .5363325363*g + .0514459929*b);
      const m = Math.cbrt(.2119034982*r + .6806995451*g + .1073969566*b);
      const s = Math.cbrt(.0883024619*r + .2817188376*g + .6299787005*b);
      const L = .2104542553*l + .793617785*m - .0040720468*s;
      const A = 1.9779984951*l - 2.428592205*m + .4505937099*s;
      const B = .0259040371*l + .7827717662*m - .808675766*s;
      lights[k] = clamp(L,0,1);
      const j = 4 * clamp(Math.floor(5*L), 0, 4);
      bands[j] += A; bands[j+1] += B; bands[j+2] += Math.hypot(A,B); bands[j+3]++;
    }
    lights.sort();
    look.luz81 = [.01,.5,.99].map(q=>+lights[Math.ceil(q*count)-1].toFixed(6));
    look.color81 = Array.from(bands, (v, i) =>
      +(v / (i % 4 === 3 ? count : bands[i - i%4 + 3] || 1)).toFixed(6));
  }
  function color81(l) {
    const a = l.color81;
    if (!Array.isArray(a) || a.length !== 20 || !photo81(l) || typeof l.ot !== 'string' ||
        l.ot.length < 6 || l.ot.length > OT_M * 6 || l.ot.length % 6 || /[^a-f0-9]/i.test(l.ot)) return false;
    let mass = 0;
    for (let j = 0; j < 20; j += 4) {
      if (!Number.isFinite(a[j]) || !Number.isFinite(a[j+1]) || !Number.isFinite(a[j+2]) ||
          !Number.isFinite(a[j+3]) || a[j+2] > .5 || a[j+2] < 0 || a[j+3] < 0 || a[j+3] > 1 ||
          Math.hypot(a[j], a[j+1]) > a[j+2] + .0001) return false;
      mass += a[j+3];
    }
    return Math.abs(mass - 1) < .01;
  }

  // «Color y luz de la foto» (K1-A y K2-A): los dos campos van juntos o no va ninguno. Si falta uno, es de
  // otro tipo o está fuera de escala, la ruta de siempre. Lo mismo decide el render y el enlace (pack).
  function anchored81(look) { return color81(look) && light81(look); }

  // Transporte condicional. En cada banda, el eje cálido/frío ordena el
  // residuo de escena. El orden elige un cuantil de la nube de la foto,
  // nunca una cantidad sin límite del color de entrada.
  const colorCache81 = new WeakMap(), NX81 = 48, NY81 = 64;
  function distribution81(look) {
    const old = colorCache81.get(look);
    if (old && old.ot === look.ot && old.bands === look.color81) return old;
    // (con las mismas muestras que viajan en el enlace: así la copia de un look pinta como el original)
    const bands = look.color81, cloud = [], sectors = new Uint16Array(24), ot = thinned(look).ot;
    for (let i = 0; i < ot.length; i += 6) {
      const L = parseInt(ot.slice(i,i+2),16) / 255;
      const a = parseInt(ot.slice(i+2,i+4),16) / 255 - .5;
      const b = parseInt(ot.slice(i+4,i+6),16) / 255 - .5;
      const h = Math.floor((Math.atan2(b,a) * 12 / Math.PI + 24) % 24);
      if (a*a+b*b > .0004) sectors[h]++;
      cloud.push({ L, a, b, h, v: .8*a + .6*b });
    }
    // Rejilla polar con vecindad circular. No proyectar la imagen hacia
    // los tonos aislados de una mota o un reflejo.
    const allowed = Array.from(sectors, (n,i) => n + .5*(sectors[(i+23)%24] + sectors[(i+1)%24]) >= .03*cloud.length);
    const support = cloud.filter(p => allowed[p.h] || p.a*p.a+p.b*p.b < .000324);
    const sorted = (support.length > cloud.length/3 ? support : cloud).sort((p,q)=>p.L-q.L);
    const rows = [];
    for (let y = 0; y < NY81; y++) {
      const L = (y+.5)/NY81, j = 4*Math.floor(5*L);
      let lo = 0, hi = sorted.length;
      while (lo < hi && sorted[lo].L < L-.056) lo++;
      while (hi > lo && sorted[hi-1].L > L+.056) hi--;
      const need = Math.min(sorted.length, Math.max(12, Math.round(sorted.length*.06)));
      if (hi-lo < need) {
        lo = clamp(Math.round((lo+hi-need)/2),0,sorted.length-need);
        hi = lo+need;
      }
      const group = sorted.slice(lo,hi).sort((p,q)=>p.v-q.v);
      const center = [0,0], pos = 5*L - j/4;
      const neighbor = clamp(j + (pos < .5 ? -4 : 4),0,16);
      const blend = Math.max(0,.5-1.6*Math.min(pos,1-pos));
      const band = k => bands[j+k] + blend*(bands[neighbor+k]-bands[j+k]);
      const radius = band(2);
      for (const p of group) { center[0] += p.a/group.length; center[1] += p.b/group.length; }
      const confidence = Math.min(1, band(3)*40);
      // El halo diluye la croma, mientras que una nube unidireccional
      // casi no la pierde al promediar los cuantiles vecinos.
      const concentration = Math.hypot(band(0),band(1))/Math.max(.001,radius);
      const lift = look.glow ? 1.12 : 1 - .06*clamp((concentration-.8)*8,0,1);
      const A = center[0] + .25*confidence*(band(0)-center[0]);
      const B = center[1] + .25*confidence*(band(1)-center[1]);
      const samples = [];
      for (let k = 0; k < NX81; k++) {
        const idx = (k+.5)*group.length/NX81, half = Math.max(1, Math.round(group.length*.04));
        let a = 0, b = 0, n = 0;
        for (let t=Math.max(0,Math.floor(idx)-half); t<=Math.min(group.length-1,Math.floor(idx)+half); t++) {
          a+=group[t].a; b+=group[t].b; n++;
        }
        samples.push([a/n-center[0], b/n-center[1]]);
      }
      // Bisección sobre el radio medio. Una nube plana no inventa textura.
      let lower = .75, upper = 1.55;
      for (let t=0; t<6; t++) {
        const g = (lower+upper)/2;
        let c = 0;
        for (const [a,b] of samples) c += Math.sqrt((A+g*a)**2+(B+g*b)**2);
        if (c/NX81 < radius) lower=g; else upper=g;
      }
      const g = 1 + confidence*((lower+upper)/2-1);
      // Recentrar la amplitud tras acotar el residuo. En una banda con
      // muy pocas muestras la estimación local tiene más peso.
      const points = samples.map(([a,b])=>[A+g*a,B+g*b]);
      let average = 0;
      for (const p of points) average += Math.hypot(...p)/NX81;
      rows.push(points.map(([a,b]) => {
        const local = Math.hypot(a,b);
        const gain = 1 + confidence*(clamp(radius/Math.max(.004,.55*average+.45*local),.52,1.45)-1);
        return [a*gain*lift,b*gain*lift];
      }));
    }
    const table = { ot: look.ot, bands, rows };
    colorCache81.set(look,table);
    return table;
  }
  // Dos promedios de caja dan un núcleo triangular. Trabajar en luz de
  // entrada impide que la pendiente de la curva estreche el filtro de color.
  function smooth81(src, dst, step, lines, count, radius) {
    const stride = step === 2 ? 2*count : 2;
    for (let j=0; j<lines; j++) {
      const start=j*stride, end=start+(count-1)*step;
      let a=0, b=0;
      for (let i=-radius; i<=radius; i++) {
        const p=start+Math.max(0,i)*step;
        a+=src[p]; b+=src[p+1];
      }
      for (let p=start; p<=end; p+=step) {
        dst[p]=a/(2*radius+1); dst[p+1]=b/(2*radius+1);
        const l=Math.max(start,p-radius*step), r=Math.min(end,p+(radius+1)*step);
        a+=src[r]-src[l]; b+=src[r+1]-src[l+1];
      }
    }
  }
  function colors81(look, d, tone) {
    const {rows}=distribution81(look);
    const bins=Array.from({length:5},()=>new Float32Array(NX81));
    const column=v=>clamp((.5+v/.4)*NX81-.5,0,NX81-1);
    for (let i=0;i<d.length;i+=3) {
      const l=tone[clamp(Math.round(d[i]*255),0,255)]/255;
      const t=clamp(5*l-.5,0,4), j=Math.floor(t), k=column(.8*d[i+1]+.6*d[i+2]), x=Math.floor(k);
      for (let h=j;h<=Math.ceil(t);h++) {
        const w=1-Math.abs(h-t);
        bins[h][x]+=(1-(k-x))*w;
        bins[h][Math.ceil(k)]+=(k-x)*w;
      }
    }
    for (const bin of bins) {
      let n=0;
      for(let k=0;k<NX81;k++){ const v=bin[k]; bin[k]=n+.5*v; n+=v; }
      for(let k=0;k<NX81;k++) {
        const prior=clamp(.5+((k+.5)/NX81-.5)*2.5,0,1);
        bin[k]=(bin[k]+32*prior)/(n+32);
      }
    }
    const grid=new Float32Array(2*NX81*NY81), tmp=new Float32Array(grid.length);
    // Interpolar los cuantiles y las dos distribuciones condicionales.
    for (let y=0;y<NY81;y++) {
      const L=tone[Math.floor((y+.5)*256/NY81)]/255;
      const t=clamp(5*L-.5,0,4), j=Math.floor(t), next=Math.min(j+1,4);
      const v=clamp(L*NY81-.5,0,NY81-1), a=rows[Math.floor(v)], b=rows[Math.ceil(v)], fy=v-Math.floor(v);
      for (let x=0;x<NX81;x++) {
        const q=bins[j][x]+(t-j)*(bins[next][x]-bins[j][x]);
        const u=clamp(q*NX81-.5,0,NX81-1), l=Math.floor(u), r=Math.ceil(u), fx=u-l;
        for(let c=0;c<2;c++) {
          const p=a[l][c]+fx*(a[r][c]-a[l][c]), s=b[l][c]+fx*(b[r][c]-b[l][c]);
          grid[2*(y*NX81+x)+c]=p+fy*(s-p);
        }
      }
    }
    for (let pass=0;pass<2;pass++) {
      smooth81(grid,tmp,2,NY81,NX81,5);
      smooth81(tmp,grid,2*NX81,NX81,NY81,4);
    }
    // En un reflejo la exposición varía sin cambiar de material.
    // Ampliar el promedio vertical hacia las luces, sin desaturar el negro.
    smooth81(grid,tmp,2*NX81,NX81,NY81,10);
    for (let i=0;i<grid.length;i++) {
      const L=(Math.floor(i/(2*NX81))+.5)/NY81;
      const warmth=(Math.floor(i/2)%NX81+.5)/NX81-.5;
      grid[i]+=clamp((L-.40)*3,0,.85)*clamp(.35+4*warmth,0,1)*(tmp[i]-grid[i]);
    }
    // La mezcla de matices distintos reduce el radio medio. Restituirlo
    // con una sola ganancia para que no reaparezcan saltos entre bandas.
    let radius=0, target=0;
    for (let i=0;i<d.length;i+=3) {
      const x=Math.round(column(.8*d[i+1]+.6*d[i+2]));
      const p=2*(NX81*clamp(Math.floor(d[i]*NY81),0,NY81-1)+x);
      radius+=Math.sqrt(grid[p]**2+grid[p+1]**2);
    }
    for (let j=0;j<20;j+=4) target+=look.color81[j+2]*look.color81[j+3];
    const gain=clamp(target*d.length/(3*Math.max(.001,radius)),.82,1.5)*(look.glow?1.04:1.00);
    for(let i=0;i<grid.length;i++)grid[i]*=gain;
    return grid;
  }
  function sendColors81(colors) {
    const bytes=new Uint8Array(NX81*NY81*4);
    for(let i=0;i<colors.length;i+=2) {
      bytes[i*2]=clamp(Math.round(128+400*colors[i]),0,255);
      bytes[i*2+1]=clamp(Math.round(128+400*colors[i+1]),0,255);
    }
    const gl=G.gl;
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D,G.colors81);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,NX81,NY81,0,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
  }
  function light81(look) {
    const q = look.luz81;
    return Array.isArray(q) && q.length === 3 && q.every(Number.isFinite) &&
      q[0] >= 0 && q[0] <= q[1] && q[1] <= q[2] && q[2] <= 1;
  }
  function updateTone(look, scene, paired) {
    const gl=G.gl;
    if (!look.exact && clones(look)) cloneCurve(look, scene.hist, toneBytes, paired ? 1 : null);
    else toneCurve(paired ? {...look, absoluteTone:false} : look, scene.hist, look.tone == null ? 0.8 : look.tone, toneBytes);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, G.tone);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 256, 1, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, toneBytes);
  }
  // Memoria de la luz (K2-C). Cada sonda de la escena vuelve a medir el cuadro, en luz absoluta, y da la
  // META: la curva, la tabla de color y sus ajustes. Lo que se pinta camina hacia ella en cada cuadro, nunca
  // más de STEP81 niveles de luz, y siempre llega: tras un cambio de exposición o de escena la imagen acaba
  // siendo la de una medida fresca. Con la cámara quieta la meta tiembla con el ruido: ahí se sigue despacio.
  // · Primera medida, otro look, o cámara que vuelve de una pausa: directo a la meta.
  // · Foto fija: con la medida de su propio cuadro, sin tocar lo que lleva el visor.
  // · Grabando no hay sondas (flipToma): la meta es la del arranque, y si el visor iba a medio camino, la
  //   toma empieza ya en ella; después no se mueve nada.
  const STEP81 = 1.9, meter81 = {canvas:null,ctx:null};
  function live81(look, source, crop, scene, extra) {
    let mem=G.live81;
    if (extra.now == null || extra.still && !extra.frozen) {
      send81(measure81Scene(look,source,crop,extra));
      G.sent81=null;
      return;
    }
    if (!mem || mem.look!==look || mem.color!==look.color81 || extra.now-mem.t>1500 || extra.now<mem.t) {
      const goal=measure81Scene(look,source,crop,extra);
      mem=G.live81={look,color:look.color81,goal,tints:goal.tints,at:scene.at,t:extra.now,frozen:!!extra.frozen,
        curve:goal.curve.slice(),colors:goal.colors.slice(),key:goal.key.slice()};
      G.sent81=null;
    }
    if (scene.at!==mem.at) { mem.goal=measure81Scene(look,source,crop,extra); mem.at=scene.at; }
    const {goal}=mem;
    // El tope manda sobre la luz media; las puntas de la curva, con el doble de margen.
    let gap=0;
    for (let k=goal.range[0];k<=goal.range[2];k++) gap=Math.max(gap,Math.abs(goal.curve[k]-mem.curve[k])*(k===goal.range[1] ? 1 : .5));
    const dt=Math.min(100,extra.now-mem.t), tau=120+780*(1-clamp(gap/4,0,1));
    // (muy lejos de la meta la salida está pegada al blanco o al negro, y la misma zancada se ve la mitad)
    const pace=STEP81*(1+.25*clamp((gap-94)/16,0,1))*Math.max(1,dt/34);
    let step=Math.min(1-Math.exp(-dt/tau),pace/Math.max(gap,.001));
    if (extra.frozen) step=!mem.frozen && gap>4 ? 1 : 0;
    mem.t=extra.now; mem.frozen=!!extra.frozen;
    if (step>0) for (const field of ['curve','colors','key']) {
      const to=goal[field], now=mem[field];
      for (let i=0;i<now.length;i++) now[i]+=(to[i]-now[i])*step;
    }
    if (step>0 || G.sent81!==mem) send81(mem);
    G.sent81=mem;
  }
  function send81({curve,colors,key,tints}) {
    const {gl,u}=G, bytes=new Uint8Array(512);
    // La interpolación de las dos partes reconstruye niveles fraccionarios.
    for (let k=0;k<256;k++) {
      bytes[2*k]=curve[k];
      bytes[2*k+1]=Math.round(255*(curve[k]-bytes[2*k]));
    }
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D,G.tone);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.LUMINANCE_ALPHA,256,1,0,gl.LUMINANCE_ALPHA,gl.UNSIGNED_BYTE,bytes);
    sendColors81(colors);
    gl.uniform3f(u.uKey81,key[0],key[1],key[2]);
    gl.uniform4f(u.uBase81,tints[0],tints[1],tints[2],tints[3]);
  }
  // La medida completa de un cuadro: 96 × 96 puntos sin mezclar zonas de luz distinta (el 1 % de la sonda de
  // 32 × 24 son ocho puntos), con la misma corrección de exposición de captura que lleva la sonda.
  function measure81Scene(look, source, crop, extra) {
    const n=96, m=surface(meter81,n,n), w=source.videoWidth||source.naturalWidth||source.width;
    const h=source.videoHeight||source.naturalHeight||source.height;
    m.ctx.imageSmoothingEnabled=false;
    m.ctx.drawImage(source,crop[0]*w,crop[1]*h,crop[2]*w,crop[3]*h,0,0,n,n);
    const data=m.ctx.getImageData(0,0,n,n).data;
    if (extra.capture || extra.hdr) globalThis.flipClonFilm?.compensateProbe(data,extra.capture,extra.hdr);
    const samples=new Float32Array(3*n*n);
    for(let i=0,j=0;i<data.length;i+=4,j+=3)toLab(data[i],data[i+1],data[i+2],samples,j);
    const goal=curve81(look,samples,crop[3]*h/(crop[2]*w));
    // (la nube de color, con unos mil puntos: su reparto pesa contra un peso previo fijo)
    const cloud=new Float32Array(3*Math.ceil(n*n/9));
    for(let i=0;i<cloud.length;i+=3)cloud.set(samples.subarray(9*i,9*i+3),i);
    goal.colors=colors81(look,cloud,goal.curve);
    return goal;
  }
  function curve81(look, samples, tall) {
    const out=new Float32Array(256), hist=new Uint32Array(256), total=samples.length/3;
    let sumC=0;
    for(let i=0;i<samples.length;i+=3){
      sumC += Math.hypot(samples[i+1],samples[i+2]);
      hist[clamp(Math.floor(samples[i]*256),0,255)]++;
    }
    const target=look.luz81.slice(), anchors=[.01,.5,.99], x=[], q=look.cdf;
    const wish=new Float64Array(256);
    for(let k=0, sum=0; k<256; k++){
      const p=(sum+.5*hist[k])/total, f=p*(q.length-1), a=Math.min(q.length-2,Math.floor(f));
      wish[k]=255*(q[a]+(q[a+1]-q[a])*(f-a));
      sum+=hist[k];
      while(x.length<3 && sum>=anchors[x.length]*total)x.push(k);
    }
    // La curva puede repartir más contraste en escenas desaturadas
    // o con sombras comprimidas. En esas zonas se filtra la entrada.
    const neutral=clamp((.056-sumC/total)*100,0,1.45);
    const shadows=clamp((.24-(x[1]-x[0])/255)/.105,0,1);
    // Una pendiente alta se ve en los degradados y la textura, no en los planos. Se mide cuánta escena
    // los tiene (entre 1 y 5 puntos de luz de un punto de la medida al siguiente) y ahí la curva se conforma con menos.
    const local=zones81(samples,tall);
    let mild=0;
    for (let y=1;y<95;y++) for (let x=1;x<95;x++) {
      const i=3*(96*y+x), g=.5*Math.hypot(samples[i+3]-samples[i-3],samples[i+288]-samples[i-288]);
      mild+=clamp((g-.007)/.006,0,1)*clamp((.065-g)/.03,0,1)/(94*94);
    }
    const slope=Math.min(4.45,Math.max(2.32-.58*clamp((mild-.10)/.18,0,1)+neutral+2.1*shadows,
      255*(target[1]-target[0])/Math.max(1,x[1]-x[0]),
      255*(target[2]-target[1])/Math.max(1,x[2]-x[1])));

    const raw=wish.slice();
    for(let k=0;k<256;k++) {
      let sum=0;
      for(let j=-3;j<=3;j++)sum+=(4-Math.abs(j))*raw[clamp(k+j,0,255)];
      wish[k]=sum/16;
    }
    // Si el sujeto con color ocupa una parte pequeña de una escena neutra,
    // alinear solo los extremos en su interior. La mediana del fondo no
    // debe comprimir los rasgos del sujeto. El peso no depende de su posición.
    const avg = sumC/total, span = (x[2]-x[0])/255;
    const compress = (target[2]-target[1]) / Math.max(.01,(x[2]-x[1])/255);
    const preserve = softDetail(look) ? clamp((.036-avg)/.014,0,1)*clamp((.95-compress)/.25,0,1) : 0;
    const gain = Math.min(2,(target[2]-target[0])/Math.max(.05,span));
    const key=[preserve,gain,target[0]-gain*x[0]/255];
    const dark = look.palette[0], base = look.palette[look.shares.indexOf(Math.max(...look.shares))];
    const accent = look.palette.reduce((p,q) => q[0] < base[0] &&
      Math.hypot(q[1],q[2]) > Math.hypot(p[1],p[2]) ? q : p, dark);
    const tints=[.68*dark[1]+.32*accent[1], .68*dark[2]+.32*accent[2], base[1],base[2]];
    // Reservar espacio para las colas que añade el grano al final.
    const grain = grainOctaves(look);
    if (grain) {
      const sigma = Math.hypot(...grain.a)*(softDetail(look) ? .55 : 1);
      target[0] += Math.min(.5*(target[1]-target[0]),.95*sigma);
      target[2] -= Math.min(.5*(target[2]-target[1]),.4*sigma);
    }
    if (look.glow) target[1] -= Math.min(.012*look.glow.amount,.4*(target[1]-target[0]));
    // Los rasgos que pasan por fuera de la curva corren los cuantiles de la salida. Se ensaya la curva
    // sobre la misma medida y se corrige el blanco de cada ancla por lo que le faltó.
    const aim=target.slice();
    for (let turn=0;turn<3;turn++) {
      bend81(wish,x,aim,slope,preserve,out);
      if (turn<2) trial81(samples,local,out,look.luz81,anchors).forEach((v,i)=>{
        aim[i]=clamp(aim[i]+.9*(target[i]-v),target[i]-.07,target[i]+(i===2 ? .05 : .07));
      });
    }
    return {curve:out,key,tints,range:x};
  }
  function bend81(wish, x, target, slope, preserve, out) {
    const t=wish.slice(), y=[];
    // Error mínimo en norma infinito de los tres anclajes. Dos anclas
    // coincidentes no pueden separar dos tonos por más que se estire.
    let err=0;
    for(let i=0;i<3;i++)for(let j=i+1;j<3;j++)
      err=Math.max(err,(255*(target[j]-target[i])-slope*(x[j]-x[i]))*.5);
    for(let i=0;i<3;i++){
      let lo=0, hi=255;
      for(let j=0;j<3;j++){
        lo=Math.max(lo,255*target[j]-err-slope*Math.max(0,x[j]-x[i]));
        hi=Math.min(hi,255*target[j]+err+slope*Math.max(0,x[i]-x[j]));
      }
      y.push(clamp(target[i]*255,lo,hi));
    }
    // Limitar la curva de cuantiles con los conos de las anclas.
    // La media de los dos barridos centra la transición.
    const fwd=new Float64Array(256);
    for(let k=0;k<256;k++){
      for(let j=0;j<3;j++)t[k]=clamp(t[k],y[j]-slope*Math.max(0,x[j]-k),y[j]+slope*Math.max(0,k-x[j]));
      if (preserve && k>x[0] && k<x[2]) {
        const j=k<=x[1]?0:1;
        const line=y[j]+(y[j+1]-y[j])*(k-x[j])/(x[j+1]-x[j]);
        t[k]+=.72*preserve*(line-t[k]);
      }
      // Reducir la amplificación del ruido cerca de la mediana.
      const dist=Math.abs(k-x[1]);
      const weight=.65*Math.max(0,1-dist/10);
      if (dist>0 && weight>0 && k>x[0] && k<x[2]) {
        const delta=t[k]-y[1];
        t[k]+=weight*(clamp(delta,-.8*dist,.8*dist)-delta);
      }
      fwd[k]=k?clamp(t[k],fwd[k-1],fwd[k-1]+slope):t[k];
    }
    let back=t[255];
    for(let k=255;k>=0;k--){
      back=clamp(t[k],back-slope,back);
      out[k]=.5*(fwd[k]+back);
    }
  }
  // Lo mismo que hace el sombreador con la luz de cada zona (ver LOCAL81), en la medida de 96 × 96.
  function zones81(samples, tall) {
    const n=96, m=new Float32Array(n*n), v=new Float32Array(n*n), tmp=new Float32Array(n*n);
    for (let i=0;i<n*n;i++) { m[i]=samples[3*i]; v[i]=m[i]*m[i]; }
    for (const [step,sigma] of [[1,LOCAL81.size*n],[n,LOCAL81.size*n/tall]]) {
      const k=[0,1,2,3].map(i=>Math.exp(-i*i/(2*sigma*sigma))), sum=k[0]+2*(k[1]+k[2]+k[3]);
      for (const f of [m,v]) {
        tmp.set(f);
        for (let i=0;i<n*n;i++) {
          const at=step===1 ? i%n : Math.floor(i/n);
          let s=k[0]*tmp[i];
          for (let j=1;j<4;j++) s+=k[j]*(tmp[i-Math.min(at,j)*step]+tmp[i+Math.min(n-1-at,j)*step]);
          f[i]=s/sum;
        }
      }
    }
    for (let i=0;i<n*n;i++) v[i]=Math.max(0,v[i]-m[i]*m[i]);
    return {m,v};
  }
  function trial81(samples, {m,v}, curve, [black,,white], anchors) {
    const n=m.length, bins=new Uint32Array(1024), out=[];
    const tone=L=>{ const p=clamp(L*256-.5,0,255), a=Math.floor(p), b=Math.min(255,a+1); return (curve[a]+(curve[b]-curve[a])*(p-a))/255; };
    for (let i=0;i<n;i++) {
      const L=samples[3*i], s=clamp(((tone(L+.02)-tone(L-.02))*25-.9)/1.1,0,1), steep=s*s*(3-2*s);
      const limit=LOCAL81.eps+(LOCAL81.noise-LOCAL81.eps)*steep, drawing=limit/(v[i]+limit)*(L-m[i]);
      const p=tone(L-drawing), e=clamp((Math.abs(drawing)-.004)/.026,0,1), line=drawing*(1+(LOCAL81.gain-1)*e*e*(3-2*e)), room=Math.max(.0001,line<0 ? p-black : white-p);
      bins[clamp(Math.floor(1024*(p+line*room/(room+Math.abs(line)))),0,1023)]++;
    }
    // (cada cuantil, promediado con sus vecinos: un reflejo que ronda el 1 % del cuadro no lo hace saltar)
    for (const q of anchors) {
      let sum=0, mass=0, at=0;
      for (let k=0;k<1024;k++) {
        const part=Math.max(0,Math.min(sum+bins[k],(q+.005)*n)-Math.max(sum,(q-.005)*n));
        mass+=part; at+=part*(k+.5)/1024; sum+=bins[k];
      }
      out.push(at/mass);
    }
    return out;
  }
  // Base y detalle (K5-C). La curva anclada aplana las luces —donde vive una cara— y estira las sombras; si se
  // aplica igual a todo, borra ojos y boca y amplifica el ruido. Se separa la luz de cada zona (su promedio,
  // que respeta los bordes fuertes: a = varianza / (varianza + EPS)) de su dibujo: la curva mueve la zona y el
  // dibujo pasa con ganancia propia. Dos momentos de la luz, a escala reducida y en 16 bits por valor.
  const FRAG81 = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    varying vec2 vT;
    uniform sampler2D uA;
    uniform vec4 uBox;
    uniform vec2 uStep;
    uniform float uK[5];           // uK[0] = 0: reducir; si no, desenfocar
    float light(vec3 c) {
      c = pow(c, vec3(2.2));
      return dot(pow(vec3(dot(c,vec3(.41222147,.53633254,.05144599)),dot(c,vec3(.21190350,.68069955,.10739696)),
        dot(c,vec3(.08830246,.28171884,.62997870))),vec3(1./3.)), vec3(.21045426,.79361779,-.00407205));
    }
    vec2 two(vec2 q) { vec4 t = texture2D(uA, q); return t.xz + t.yw/255.; }
    void main() {
      vec2 s = vec2(0.);
      if (uK[0] > 0.) {
        s = two(vT)*uK[0];
        for (int i = 1; i < 5; i++) s += (two(vT + uStep*float(i)) + two(vT - uStep*float(i)))*uK[i];
      } else for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
        float L = light(texture2D(uA, uBox.xy + vT*uBox.zw + (vec2(float(i),float(j)) - 1.5)*.25*uStep).rgb);
        s += vec2(L, L*L)/16.;
      }
      s = clamp(s, 0., 1.)*255.;
      gl_FragColor = vec4(floor(s.x)/255., fract(s.x), floor(s.y)/255., fract(s.y));
    }`;
  function local81(look, from, crop, w, h) {
    const gl=G.gl, cw=Math.min(w,Math.round(2/LOCAL81.size)), ch=Math.max(8,Math.round(cw*h/w));
    if (!G.env81) {
      const prog=G.program(VERT2,FRAG81), at=name=>gl.getUniformLocation(prog,name);
      G.env81={prog,box:at('uBox'),step:at('uStep'),k:at('uK'),weights:new Float32Array(5)};
      gl.useProgram(prog); gl.uniform1i(at('uA'),4);
    }
    const a=target('l81a',cw,ch), b=target('l81b',cw,ch), P=G.env81, k=P.weights;
    const run=(tex,to,x,y)=>{
      gl.bindFramebuffer(gl.FRAMEBUFFER,to.fb);
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D,tex);
      gl.uniform2f(P.step,x,y); gl.uniform1fv(P.k,k);
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    };
    gl.useProgram(P.prog); gl.viewport(0,0,cw,ch);
    gl.uniform4f(P.box,crop[0],crop[1],crop[2],crop[3]);
    k.fill(0); run(from,a,crop[2]/cw,crop[3]/ch);
    const sigma=LOCAL81.size*cw;
    let sum=0;
    for (let i=0;i<5;i++) { k[i]=Math.exp(-i*i/(2*sigma*sigma)); sum+=i?2*k[i]:k[i]; }
    for (let i=0;i<5;i++) k[i]/=sum;
    run(a.tex,b,1/cw,0); run(b.tex,a,0,1/ch);
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D,null);
    gl.useProgram(G.prog);
    gl.uniform4f(G.u.uDetail81,LOCAL81.eps,LOCAL81.gain,look.luz81[0],look.luz81[2]);
    return a.tex;
  }
  // En la mezcla final uFrom negativo lleva el techo de L. Conservar la
  // expresión original para no alterar el redondeo de los looks anteriores.
  function shoulder81() {
    return `
      if (uMode > 2.5 && uFrom < 0.) {
        vec3 base = lin(texture2D(uA, vT).rgb);
        vec3 halo = uGain * lin(texture2D(uB, vT).rgb);
        float ceiling = pow(-uFrom, 3.);
        float level = dot(base, vec3(.2126,.7152,.0722));
        halo *= (.24 + .60*smoothstep(0.,.45*ceiling,level)) * (1. - smoothstep(.4*ceiling, ceiling, level));
        gl_FragColor = vec4(enc(uEnergy * (base + halo)), 1.);
        return;
      }
      if (uMode > 2.5) { gl_FragColor = vec4(enc(uEnergy * (lin(texture2D(uA, vT).rgb) + uGain * lin(texture2D(uB, vT).rgb))), 1.); return; }
`;
  }
  function shader81() {
    return `
      uniform sampler2D uColors81;
      uniform float uPhoto81;
      vec3 display81(vec3 c) {
        vec3 l = pow(c,vec3(2.2));
        return mix(12.92*l,1.055*pow(l,vec3(1./2.4))-.055,step(vec3(.0031308),l));
      }
      uniform sampler2D uLocal81;    // luz media de la zona y media de su cuadrado, dos bytes cada una
      uniform vec4 uDetail81;        // varianza a partir de la que un borde es borde, ganancia del dibujo, negro y blanco de la referencia
      uniform vec4 uBase81;
      // Promediar solo vecinos de tono parecido, sin atravesar bordes.
      float near81(vec2 q, vec3 center) {
        vec3 d = lab(source(q))-center;
        return d.x * (1.-smoothstep(.006,.022,length(d)));
      }
      float tone81(float L) { return dot(texture2D(uTone,vec2(L,.5)).ra, vec2(1.,1./255.)); }
      uniform vec3 uKey81;
      void response81(inout vec3 p, vec3 inputColor, vec2 at, vec3 raw) {
        float keep = 0.;
        if (uPhoto81 > 1.5 && uKey81.x > 0.) {
          // El entorno se mide en el propio cuadro, también en movimiento.
          vec2 pos = vec2(uMirror > .5 ? 1.-at.x : at.x,at.y);
          vec2 dx = vec2(.011,0.), dy = vec2(0.,.011*uRes.x/uRes.y);
          vec3 nearRGB = texture2D(uBlur,pos+dx).rgb + texture2D(uBlur,pos-dx).rgb
                       + texture2D(uBlur,pos+dy).rgb + texture2D(uBlur,pos-dy).rgb;
          float local = length(lab(nearRGB*.25).yz);
          keep = uKey81.x * smoothstep(.009,.045,mix(length(inputColor.yz),local,.74));
        }
        vec3 sides = vec3(0.);         // luz de los dos lados de un borde y cuánto es borde
        // Un borde lejano no debe teñir una superficie lisa. Acotar
        // la contribución de la ventana óptica en el espacio de la tabla.
        vec3 key = inputColor;
        if (uSoftDetail > .5) {
          vec3 center = lab(raw), d = inputColor-center;
          key = center + d * inversesqrt(1. + 62500.*dot(d,d));
        }
        if (uPhoto81 > 1.5) {
          float L = lab(raw).x;
          vec4 t = texture2D(uLocal81,vec2(uMirror > .5 ? 1.-at.x : at.x,at.y));
          vec2 zone = t.xz + t.yw/255.;
          float spread = max(0.,zone.y-zone.x*zone.x);
          float reach = sqrt(spread);
          sides = vec3(zone.x-reach,zone.x+reach,spread/(spread+.003));
          // Donde la curva aplasta, el dibujo son los rasgos: pasa entero. Donde estira es ruido: se
          // aparta solo lo pequeño, sin halo.
          float slope = (tone81(L+.02)-tone81(L-.02))*25.;
          float steep = smoothstep(.9,2.,slope);
          if (steep > 0.) {
            vec2 dx = vec2(1./uRes.x,0.), dy = vec2(0.,1./uRes.y);
            vec3 center = lab(raw);
            L += .20*steep*(near81(at+dx,center)+near81(at-dx,center)+near81(at+dy,center)+near81(at-dy,center));
          }
          float limit = mix(uDetail81.x,${LOCAL81.noise},steep);
          float drawing = limit/(spread+limit)*(L-zone.x);
          p.x = tone81(L-drawing);
          float line = drawing*mix(1.,uDetail81.y,smoothstep(.004,.03,abs(drawing))), room = max(.0001,line < 0. ? p.x-uDetail81.z : uDetail81.w-p.x);
          p.x += line*room/(room+abs(line));
          L = mix(key.x,inputColor.x,uKey81.x);
          p.x = mix(p.x,clamp(uKey81.y*L+uKey81.z,0.,1.),keep);
        }
        float warm = dot(key.yz,vec2(.8,.6));
        vec2 uv = vec2(.5+warm/.4, key.x);
        p.yz = (texture2D(uColors81,uv).rg*255.-128.)/400.;
        if (sides.z > .02) {
          // Un borde es mezcla de sus dos lados, no una tercera materia: sin esto los medios que hay
          // entre un pelo oscuro y una cara clara toman el color de los medios de la referencia.
          vec2 one = (texture2D(uColors81,vec2(uv.x,sides.x)).rg*255.-128.)/400.;
          vec2 two = (texture2D(uColors81,vec2(uv.x,sides.y)).rg*255.-128.)/400.;
          p.yz = mix(p.yz,mix(one,two,clamp((key.x-sides.x)/max(.001,sides.y-sides.x),0.,1.)),sides.z);
        }
        if (uPhoto81 > 1.5 && uKey81.x > 0.) {
          vec2 light = (texture2D(uColors81,vec2(.56,.84)).rg*255.-128.)/400.;
          vec2 base = mix(uBase81.xy,uBase81.zw,smoothstep(.20,.65,p.x));
          base = mix(base,light,smoothstep(.71,.87,p.x));
          p.yz = mix(p.yz,base,.98*uKey81.x);
          vec2 tint = light * .62 + .3*uBase81.xy;
          p.yz = mix(p.yz,tint,keep*.91);
        }
      }`;
  }
  function keep(look) {
    let n = 1;
    const used = new Set(S.looks.map(l => l.id));
    while (used.has('C' + n)) n++;
    look.id = 'C' + n;
    look.at = Date.now();
    if (S.looks.some(l => l.name === look.name)) { let k = 2; while (S.looks.some(l => l.name === look.name + ' ' + k)) k++; look.name += ' ' + k; }
    // Llena de favoritos: una estrella no se pisa sin permiso. No se guarda, y se dice por qué.
    S.out = null; S.full = false;
    if (S.looks.length >= MAX_LOOKS && S.looks.every(l => l.fav)) { S.full = true; return null; }
    S.looks.push(look);
    // Llena: sale el más viejo sin estrella, y queda en la mano unos segundos por si se quiere de vuelta.
    while (S.looks.length > MAX_LOOKS) { const i = S.looks.findIndex(l => !l.fav && l !== look); S.out = S.looks.splice(i, 1)[0]; S.undo = { look: S.out, at: i, was: false, added: look.id }; }
    if (mine()) camVariant = look.id;
    save(); syncVariants();
    if (mine()) apply();
    paint();
    return look;
  }
  // Borrar deja el look en la mano un momento, por si fue sin querer (restore lo devuelve a su sitio).
  function forget(id) {
    const at = S.looks.findIndex(l => l.id === id);
    if (at < 0) return null;
    const was = current() && current().id === id, look = S.looks.splice(at, 1)[0];
    S.undo = { look, at, was };
    if (mine() && was) camVariant = S.looks.length ? S.looks[Math.min(at, S.looks.length - 1)].id : 'NUEVO';
    save(); syncVariants();
    if (mine()) apply();
    paint();
    return look;
  }
  function restore() {
    const u = S.undo;
    if (!u || (S.looks.length >= MAX_LOOKS && !u.added)) return null;
    S.undo = null;
    if (u.added) { const i = S.looks.findIndex(l => l.id === u.added); if (i >= 0) S.looks.splice(i, 1); }      // el que entró en su lugar se va
    S.looks.splice(Math.min(u.at, S.looks.length), 0, u.look);
    if (mine() && (u.was || u.added)) camVariant = u.look.id;
    save(); syncVariants();
    if (mine()) apply();
    paint();
    return u.look;
  }
  function rename(id, text) {
    const look = S.looks.find(l => l.id === id), name = String(text == null ? '' : text).replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 18);
    if (!look || !name || name === look.name) return look ? look.name : null;
    look.name = name; look.named = true;
    save(); syncVariants();
    if (mine()) apply();
    paint();
    return name;
  }
  function fav(id, on) {
    const look = S.looks.find(l => l.id === id);
    if (!look) return false;
    look.fav = on == null ? !look.fav : !!on;
    save(); syncVariants();
    if (mine()) apply();
    paint();
    return look.fav;
  }
  function use(id) {
    if (!S.looks.some(l => l.id === id)) return false;
    if (typeof camFamily !== 'undefined' && camFamily !== 'CLON' && typeof _setCamFamily === 'function') _setCamFamily('CLON');
    camVariant = id; S.aim = false;
    syncVariants(); apply(); paint();
    return true;
  }
  // Aprender, guardar y revelar; con la mascota «mirando» mientras tanto.
  function adopt(source, sw, sh, region) {
    if (S.busy) return Promise.resolve(null);
    S.busy = true;
    const shutter = $('deckShutter');
    if (shutter) shutter.classList.add('mirando');
    say('Mirando la referencia…', 4000);
    return new Promise(resolve => setTimeout(() => {
      let look = null;
      try {
        look = keep(learn(source, sw, sh, region));
        if (look) { S.aim = false; S.revealAt = performance.now(); entered(look); texturaBusca(look); }   // («texturas»)
        else if (S.full) { say(MAX_LOOKS + ' favoritos · quita una estrella o borra uno para guardar otro look', 6500); gallery(true); }
      }
      catch (error) { console.warn('CLON:', error); say('No pude leer esa imagen', 2600); }
      S.busy = false;
      if (shutter) shutter.classList.remove('mirando');
      paint();
      resolve(look);
    }, 60));
  }

  // ── «texturas»: una textura guardada parecida a la de la referencia, como el grano del look ──
  // Si la biblioteca de texturas (texturas.js, la llena ESCÁNER) tiene una cuyo detalle casa con el de
  // la referencia, el look la usa en lugar de su grano de ruido: su relieve va encima de la imagen, a la
  // escala y con la fuerza del detalle de la referencia. Se ve en una ficha con su nombre, que la quita
  // (y vuelve el grano de antes). Solo si la referencia tiene detalle repartido por todas partes (una
  // textura, no los bordes de un dibujo), sin píxel, y si es de tintas contadas, sin trama (un cartel de
  // semitono a dos tintas: su trama es el look, y una trama de puntos se parece a un tejido). En color
  // continuo, una trama que CLON creyó ver es la de la superficie (un tejido regular): la textura la
  // sustituye, y también vuelve al quitarla. Sin biblioteca o sin una parecida, el look es el de siempre.
  const TEX_UMBRAL = 0.3, TEX_HOMOGENEO = 0.5, TEX_DETALLE = 0.01;
  const TEX_SIN_TRAMA = { type: 'none', freq: 0, angle: 0, strength: 0 };
  function texturaBusca(look) {
    const t = look && look._tex, lib = window.flipTexturas;
    if (!t || !t.rasgos || !lib || typeof lib.parecida !== 'function') return Promise.resolve(null);
    if (t.rasgos.homogeneidad < TEX_HOMOGENEO || t.rasgos.detalle < TEX_DETALLE || look.pixel || (look.limited && look.screen && look.screen.type !== 'none')) return Promise.resolve(null);
    return lib.parecida(t.rasgos, TEX_UMBRAL).then(m => {
      if (!m || !S.looks.includes(look) || look.textura) return null;
      const grano = m.rasgos && m.rasgos.grano > 0 ? m.rasgos.grano : 0.1;
      look.textura = { id: m.id, nombre: m.nombre, lado: +clamp(t.rasgos.grano * t.lado / grano, 0.03, 2).toFixed(4), fuerza: +clamp(t.rasgos.detalle / 0.081, 0.15, 1).toFixed(3), grano: (look.grain && look.grain.amount) || 0, distancia: m.distancia };
      look.grain = { ...look.grain, amount: 0 };
      if (look.screen && look.screen.type !== 'none') { look.textura.trama = look.screen; look.screen = { ...TEX_SIN_TRAMA }; }
      G.look = null; save(); if (mine()) apply(); paint();
      return look.textura;
    }).catch(() => null);
  }
  // El look tal como era sin la textura (para quitarla y para pasarlo a otra persona).
  const texturaFuera = look => (look.textura ? { ...look, grain: { ...look.grain, amount: look.textura.grano || 0 }, screen: look.textura.trama || look.screen } : look);
  function texturaQuita(id) {
    const look = S.looks.find(l => l.id === id);
    if (!look || !look.textura) return false;
    const was = texturaFuera(look);
    look.grain = was.grain; look.screen = was.screen;
    delete look.textura;
    G.look = null; save(); if (mine()) apply(); paint();
    return true;
  }
  // «texturas»: poner a mano una textura de la biblioteca como el grano de un look (la tecla CLON de la
  // galería de texturas): el look puesto, o el último; a la escala y la fuerza del detalle de su
  // referencia si las midió, y si no, las de siempre. La ficha la quita igual. Se va a CLON a verlo.
  // c: { id, nombre, rasgos } de la textura. → true, o false si no hay ningún look.
  function texturaPon(id, c) {
    const look = (id && S.looks.find(l => l.id === id)) || current() || S.looks[S.looks.length - 1];
    if (!look || !c || c.id == null) return false;
    if (look.textura) texturaQuita(look.id);
    const t = look._tex, grano = c.rasgos && c.rasgos.grano > 0 ? c.rasgos.grano : 0.1;
    look.textura = { id: +c.id, nombre: String(c.nombre || ''), entera: c.continua === false, lado: t && t.rasgos ? +clamp(t.rasgos.grano * t.lado / grano, 0.03, 2).toFixed(4) : 0.25, fuerza: t && t.rasgos ? +clamp(t.rasgos.detalle / 0.081, 0.15, 1).toFixed(3) : 0.6, grano: (look.grain && look.grain.amount) || 0, distancia: 0, mano: true };
    look.grain = { ...look.grain, amount: 0 };
    if (look.screen && look.screen.type !== 'none') { look.textura.trama = look.screen; look.screen = { ...TEX_SIN_TRAMA }; }
    G.look = null; save();
    use(look.id); paint();
    return true;
  }
  // (si la textura se borra de la biblioteca, el look vuelve a su grano)
  addEventListener('flip-texturas', e => { const d = e.detail || {}; if (d.tipo === 'remove') for (const l of S.looks.slice()) if (l.textura && +l.textura.id === +d.id) texturaQuita(l.id); });

  // ── FIGURA: la cámara sabe qué es persona y qué es fondo ─────────────────────
  // Sin esto, «una figura clara sobre negro» se traduce por luz: lo claro de la escena brilla y lo
  // oscuro se va a negro, sea persona o pared. Con la tecla FIGURA (en looks de fondo liso) se usa el
  // detector de personas de FLIP —el mismo de STAGE y FLOW; corre en el teléfono—, y solo cuenta la
  // persona a la que se le ve la cara (ver «confirmFigure»): lo que no es
  // persona toma el color del fondo de la referencia, y la persona recibe los tonos y los colores de la
  // FIGURA de la referencia (medidos sin su fondo), repartidos según la luz y el color de la persona
  // sola. Si no hay nadie en cuadro, o el detector aún no carga, la cámara sigue como siempre.
  // (solo con un fondo inconfundible: negro o blanco absolutos, o el fondo plano de un cartel. La pared
  //  lisa de una foto también «ocupa un cuarto de la imagen», y no es un fondo de estudio)
  const backOf = look => (look ? look.ground || (look.limited && look.backdrop) || null : null);
  function figureLook(look) {
    if (look._fig && look._fig.from === look.ot && look._fig.sat === look.sat && look._fig.film === look.film) return look._fig.look;
    const own = look.otOwn >= 60 && look.ot ? look.ot.slice(0, look.otOwn * 6) : look.ot;
    const fig = { ...look, cdf: look.cdfFig || look.cdf, ot: own, back: 0, ground: null };
    Object.defineProperty(look, '_fig', { value: { from: look.ot, sat: look.sat, film: look.film, look: fig }, enumerable: false, configurable: true, writable: true });
    return fig;
  }
  // La figura confirmada. El detector de personas es un modelo de selfies: sin nadie cerca toma por
  // persona un sillón, una cortina, una lámpara. Así que de su máscara solo cuentan las manchas que
  // TOCAN UNA CARA (el detector de caras va junto, en el mismo cuadro): se rellena la mancha desde la
  // cara y lo demás se tira. Si la persona se da la vuelta, la mancha se sigue unos segundos por donde
  // estaba; sin cara y sin rastro, no hay figura y la cámara reparte el look por luz, como siempre.
  // El borde se difumina (un 1,5 % del ancho) y se mezcla con el de la máscara anterior: recortado
  // en seco sobre un fondo liso, parece una calcomanía.
  const FIG = { seq: -1, out: null, last: null, lastW: 0, lastH: 0, faceAt: -1e9 };
  function confirmFigure(mask, now) {
    if (!mask) return null;
    if (mask.seq != null && mask.seq === FIG.seq) return FIG.out;
    FIG.seq = mask.seq == null ? -1 : mask.seq;
    const w = mask.width, h = mask.height, n = w * h, data = mask.data, keep = new Uint8Array(n), stack = [];
    const seed = i => { if (!keep[i] && data[i] > 0.5) { keep[i] = 1; stack.push(i); } };
    const faces = (mask.faces || []).filter(f => f[4] >= 0.5);
    for (const f of faces) {
      // (la cara y un poco más abajo: el cuello y los hombros, por si la máscara deja un hueco en la cara)
      const x0 = Math.max(0, Math.floor(f[0] * w)), x1 = Math.min(w - 1, Math.ceil(f[2] * w)), y0 = Math.max(0, Math.floor(f[1] * h)), y1 = Math.min(h - 1, Math.ceil((f[3] + (f[3] - f[1]) * 0.4) * h));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) seed(y * w + x);
    }
    if (faces.length) FIG.faceAt = now;
    else if (FIG.last && FIG.lastW === w && FIG.lastH === h && now - FIG.faceAt < 4000) for (let i = 0; i < n; i++) if (FIG.last[i] > 0.6) seed(i);
    while (stack.length) {
      const i = stack.pop(), x = i % w;
      if (x > 0) seed(i - 1); if (x < w - 1) seed(i + 1); if (i >= w) seed(i - w); if (i < n - w) seed(i + w);
    }
    let count = 0;
    for (let i = 0; i < n; i++) count += keep[i];
    if (count < n * 0.02) { FIG.last = null; return (FIG.out = null); }
    const soft = feather(Float32Array.from(keep, (k, i) => (k ? data[i] : 0)), w, h);
    if (FIG.last && FIG.lastW === w && FIG.lastH === h) for (let i = 0; i < n; i++) soft[i] = 0.75 * soft[i] + 0.25 * FIG.last[i];
    FIG.last = soft; FIG.lastW = w; FIG.lastH = h;
    return (FIG.out = { data: soft, width: w, height: h, seq: mask.seq, share: count / n });
  }
  const feather = (plane, w, h) => blurPlane(plane, w, h, Math.max(0.8, w * 0.015));
  // Los puntos de una imagen (RGBA) que caen sobre la persona; null si casi no hay persona.
  function figurePixels(data, w, h, mask) {
    const out = new Uint8ClampedArray(w * h * 4);
    let count = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const m = mask.data[Math.min(mask.height - 1, Math.floor((y + 0.5) / h * mask.height)) * mask.width + Math.min(mask.width - 1, Math.floor((x + 0.5) / w * mask.width))];
      if (m > 0.5) { const i = 4 * (y * w + x); out[count * 4] = data[i]; out[count * 4 + 1] = data[i + 1]; out[count * 4 + 2] = data[i + 2]; out[count * 4 + 3] = 255; count++; }
    }
    return count >= Math.max(12, w * h * 0.02) ? { data: out.subarray(0, count * 4), count, share: count / (w * h) } : null;
  }
  function figureKey() {
    const look = current();
    if (!look || !backOf(look) || S.busy) return;
    look.figure = !look.figure;
    S.figSaid = '';
    if (look.figure && typeof flipSilhouette !== 'undefined') flipSilhouette.start();
    save(); syncVariants(); paint();
    say(look.figure ? 'FIGURA · la persona toma el look y lo demás se va al fondo' : 'FIGURA apagada · el look se reparte por luz', 3200);
  }

  // ── La cámara ───────────────────────────────────────────────────────────────
  const probe = { canvas: null, ctx: null };
  function renderClon(source, srcW, srcH, ctx, mirror, variant, options) {
    const started = performance.now(), opts = options || {};
    const film = globalThis.flipClonFilm, ownCamera = opts.own && mine() && variant === camVariant && film?.capturaActiva();
    const capMod = ownCamera ? globalThis.flipCaptura : null, still = opts.path === 'capture' && !opts.motion;
    if (opts.path !== 'capture' && capMod?.enHorquilla()) return true;
    const cap = !capMod ? null : still ? capMod.active() : capMod.tick(source, srcW, srcH, started);
    if (cap?.falsoColor && capMod.inspeccion2D(source, srcW, srcH, ctx, mirror, opts,
      (current().film?.ev || 0) - cap.camEv)) return true;
    if (!ensureGl()) return false;
    const outW = Math.max(1, Math.round(opts.outW || ctx.canvas.width)), outH = Math.max(1, Math.round(opts.outH || ctx.canvas.height));
    const look = S.looks.find(l => l.id === variant) || null;
    const aim = (!look || (S.aim && (opts.own || mine() && activeTab === 'cam' && !window.flipPortal?.active))) && opts.path !== 'capture';
    // Resolución interna: la de la salida, con tope (la vista previa no necesita más; la foto, sí).
    const limit = opts.path === 'capture' ? 2560 : 900, k = Math.min(1, limit / Math.max(outW, outH));
    const w = Math.max(16, Math.round(outW * k)), h = Math.max(16, Math.round(outH * k));
    const [sx, sy, sw, sh] = typeof cropCoordsForDims === 'function' ? cropCoordsForDims(srcW, srcH, w, h) : [0, 0, srcW, srcH];
    const crop = [sx / srcW, sy / srcH, sw / srcW, sh / srcH];
    S.last = { source, srcW, srcH, sx, sy, sw, sh };
    // FIGURA: se le ofrece el cuadro al detector de personas y se toma su última máscara.
    let mask = null;
    if (look && look.figure && backOf(look) && !aim && typeof flipSilhouette !== 'undefined') {
      flipSilhouette.start();
      flipSilhouette.push(source, sx, sy, sw, sh, false, { faces: true });
      const raw = flipSilhouette.latest(1200);
      mask = confirmFigure(raw, started);
      // (y se dice qué pasa, una vez por cambio: cargando, sin conexión, o que no hay una cara a la vista)
      const phase = raw ? (mask ? 'ready' : raw.faces ? 'nobody' : 'loading') : flipSilhouette.status().phase;
      if (phase !== S.figSaid && opts.path !== 'capture' && !(phase === 'nobody' && started - (S.figSaidAt || 0) < 6000)) {
        S.figSaid = phase; S.figSaidAt = started;
        if (phase === 'failed') say('FIGURA necesita conexión la primera vez', 4200);
        else if (phase === 'nobody') say('FIGURA · no veo una cara: el look va por luz', 3000);
        else if (phase !== 'ready') say('Cargando el recorte de figura…', 2600);
      }
    }
    // La escena se mide de vez en cuando (su luz y su color medio) y se sigue despacio.
    // Grabando video (flipToma.activa) la medida se queda la del arranque de la toma: la curva, la tabla de
    // color y lo que sale de ellas no se mueven, y la toma no se reexpone sola a saltos. Solo FIGURA sigue
    // midiendo a quién recorta (la máscara y si hay persona), sin tocar la escena. (Sin medida todavía —un
    // look recién puesto—, se mide una vez.)
    const quieta = !!(globalThis.flipToma && globalThis.flipToma.activa > 0) && S.scene.version != null && !opts.hdr;
    if (quieta && !mask) { S.figOn = false; S.figMask = false; }
    else if (started - S.sceneAt > 330 || !!mask !== !!S.figMask || !!opts.hdr) {
      surface(probe, 32, 24);
      probe.ctx.drawImage(source, sx, sy, sw, sh, 0, 0, 32, 24);
      // (con FIGURA, la escena que cuenta es la persona sola; si no hay nadie en cuadro, todo como siempre)
      const all = probe.ctx.getImageData(0, 0, 32, 24).data;
      if (cap || opts.hdr) film?.compensateProbe(all, cap, opts.hdr);
      const own = mask ? figurePixels(all, 32, 24, mask) : null, was = S.figOn;
      S.figOn = !!own; S.figShare = own ? +own.share.toFixed(3) : 0; S.figMask = !!mask;
      const fresh = own ? sceneOf(own.data, own.count) : sceneOf(all, 32 * 24), cold = started - S.sceneAt > 1500 || S.scene.version == null || was !== S.figOn;
      // Cuánto cambió la escena (0 nada, 1 todo). Por debajo de un 4 % es ruido de la cámara o pulso de
      // la mano: no se toca nada y la imagen no parpadea. Un cambio grande se sigue rápido; uno
      // normal, despacio.
      let moved = 0;
      for (let i = 0; i < 64; i++) moved += Math.abs(fresh.hist[i] - S.scene.hist[i]);
      moved /= 2 * 32 * 24;
      const mix = quieta ? 0 : cold ? 1 : moved < 0.04 ? 0 : moved > 0.3 ? 0.55 : 0.16;
      if (mix > 0) {
        for (let i = 0; i < 64; i++) S.scene.hist[i] += (fresh.hist[i] - S.scene.hist[i]) * mix;
        S.scene.mean[0] += (fresh.mean[0] - S.scene.mean[0]) * mix; S.scene.mean[1] += (fresh.mean[1] - S.scene.mean[1]) * mix;
        S.scene.layout = !own && look && look.layout ? sceneLayout(all,32,24) : null;
        S.scene.samples = fresh.samples; S.scene.follow = mix;
        S.scene.version = (S.scene.version || 0) + 1;
      }
      S.sceneAt = S.scene.at = started;
    }
    const reveal = started - S.revealAt < REVEAL_MS && opts.path !== 'capture' ? (started - S.revealAt) / REVEAL_MS : 2;
    const cut = mask && S.figOn;
    // El grano: en el visor y en la foto, como siempre (cambia cada 66 ms). Grabando, una semilla por cuadro
    // de la toma, de su número (opts.cuadro): con el reloj, la mitad de los cuadros repetía el grano del
    // anterior y el dibujo entero volvía cada 6,4 s. La sucesión de Weyl (cuadro × φ, su parte decimal)
    // no se repite nunca y deja lejos dos cuadros cercanos; el ×64 separa las semillas lo bastante para
    // que el sorteo del grano no se parezca ni entre cuadros a minutos de distancia.
    const seed = opts.path === 'capture' && opts.motion && Number.isFinite(opts.cuadro) ? ((opts.cuadro * 0.6180339887498949) % 1) * 64 : (Math.floor(started / 66) % 97) / 97;
    const textured = draw(cut ? figureLook(look) : look || NEUTRAL, source, crop, w, h, S.scene, { mirror, aim, reveal, seed, follow: S.scene.follow, now: started, still, frozen: quieta, mask: cut ? mask : null, back: cut ? backOf(look) : null, capture: cap, hdr: opts.hdr, preview: opts.path !== 'capture' });
    ctx.save();
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none';
    ctx.imageSmoothingEnabled = !(look && (look.pixel || look.limited));
    ctx.drawImage(G.canvas, 0, 0, outW, outH);
    ctx.restore();
    if (look && look.textura && !textured && !aim && window.flipTexturas) flipTexturas.sobre(ctx, look.textura, outW, outH);   // «texturas»
    S.frame++;
    S.ms += (performance.now() - started - S.ms) * 0.1;
    return true;
  }
  const NEUTRAL = { palette: [[0, 0, 0], [1, 0, 0]], limited: false, cdf: Array.from({ length: 33 }, (_, i) => i / 32), ramp: Array.from({ length: 16 }, () => [0, 0]), rampMix: 0, mean: [0, 0], pixel: 0, screen: { type: 'none', freq: 0, angle: 0, strength: 0 }, grain: { amount: 0, cells: 300 }, edge: 0, vignette: 0, tone: 0, sat: 1 };

  // ── Sus teclas: COPIAR (con la cámara) y ABRIR (una imagen) ─────────────────
  // En la piel INTERFAZ van en la banda; en OBJETO, en una fila bajo las variantes.
  let band = null, row = null, picker = null;
  function capture() {
    const f = S.last;
    if (!f) { say('Todavía no hay imagen de la cámara', 2200); return Promise.resolve(null); }
    // Solo lo de dentro del encuadre (el 76 % central): lo de alrededor no es la referencia.
    const rw = f.sw * 0.76, rh = f.sh * 0.76, learnIt = () => adopt(f.source, f.srcW, f.srcH, [f.sx + (f.sw - rw) / 2, f.sy + (f.sh - rh) / 2, rw, rh]);
    // (si en el encuadre hay un QR de FLIP, es un look que alguien enseña en su pantalla: se recibe tal cual)
    return scanPass(f.source).then(text => (text && arrive(text)) || learnIt());
  }
  // Un QR con un look dentro, en una imagen (donde el navegador sabe leer códigos: Chrome en Android y en Mac).
  function scanPass(source) {
    if (typeof BarcodeDetector === 'undefined' || S.busy || S.scanning) return Promise.resolve(null);
    S.scanning = true;
    return Promise.resolve().then(() => { S.codes = S.codes || new BarcodeDetector({ formats: ['qr_code'] }); return S.codes.detect(source); })
      .then(found => { for (const code of found) if (readPass(code.rawValue)) return code.rawValue; return null; })
      .catch(() => null).then(text => { S.scanning = false; return text; });
  }
  function copyKey() {
    if (S.busy) return;
    if (S.aim || !current()) { capture(); return; }               // ya se está apuntando (o no hay ningún look todavía)
    S.aim = true; paint();
    say('Encuadra la imagen que quieras copiar y toca CAPTURAR', 4200);
  }
  function openKey() {
    if (!picker) {
      picker = document.createElement('input');
      picker.type = 'file'; picker.accept = 'image/*'; picker.id = 'clonArchivo'; picker.hidden = true;
      document.body.appendChild(picker);
      picker.addEventListener('change', () => {
        const file = picker.files && picker.files[0];
        picker.value = '';
        if (file) openFile(file);
      });
    }
    picker.click();
  }
  // Un archivo de imagen, venga de ABRIR o (referencias.js) pegado, soltado o compartido a FLIP: todos
  // por aquí, para que el análisis sea el mismo. Devuelve el look que entró (o null).
  function openFile(file) {
    return new Promise(resolve => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => {
        // Una referencia enorme se reduce (la trama fina de un escaneo gigante no cabría en vivo de todos modos).
        const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)), c = surface({ canvas: null, ctx: null }, Math.max(16, Math.round(img.naturalWidth * k)), Math.max(16, Math.round(img.naturalHeight * k)));
        c.ctx.drawImage(img, 0, 0, c.canvas.width, c.canvas.height);
        URL.revokeObjectURL(url);
        scanPass(c.canvas).then(text => (text && arrive(text)) || adopt(c.canvas, c.canvas.width, c.canvas.height)).then(resolve, () => resolve(null));   // (una captura del QR de un look: se recibe tal cual)
      };
      img.onerror = () => { URL.revokeObjectURL(url); say('No pude abrir esa imagen', 2400); resolve(null); };
      img.src = url;
    });
  }
  // ── La galería: todos los looks guardados (diseño de tarjeta, gestos, tacto y mascota: Gemini Neon) ──
  // Una hoja que sube desde abajo y deja el visor a la vista: al tocar un look se pone en la cámara
  // y se ve en vivo arriba, sin cerrarla. Arriba de la rejilla, el look elegido: estrella a la
  // izquierda, nombre en medio, BORRAR a la derecha (lejos una de otro: un dedazo no borra un favorito).
  let sheet = null, pill = null, undoTimer = 0, sureTimer = 0, pillTimer = 0, openedWith = '';
  const html = text => String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ink = c => 'rgb(' + fromLab(c[0], c[1], c[2]).join(',') + ')';
  const tap = (kind, x) => { if (window.flipFeel && flipFeel.tap) flipFeel.tap(kind, 'down', x); };
  // La mascota acusa recibo (una clase un momento); nunca se mueve sola.
  function mascot(cls, ms) { const b = $('deckShutter'); if (!b) return; b.classList.add(cls); setTimeout(() => b.classList.remove(cls), ms); }
  function doubleWink() { const b = $('deckShutter'); if (!b) return; b.classList.add('guino'); setTimeout(() => b.classList.remove('guino'), 90); setTimeout(() => b.classList.add('guino'), 170); setTimeout(() => b.classList.remove('guino'), 260); }
  // Qué clase de look es (su sello en la tarjeta) y con qué pinta (su franja de color).
  const kindOf = l => (l.pixel ? 'pixel' : l.screen && l.screen.type === 'dot' ? 'trama' : l.screen && l.screen.type === 'line' ? 'lineas' : l.limited ? 'cartel' : duo(l) ? 'duotono' : 'foto');
  const SEALS = {
    trama: '<circle cx="3" cy="3" r="1.6"/><circle cx="7.4" cy="3" r="1.6"/><circle cx="3" cy="7.4" r="1.6"/><circle cx="7.4" cy="7.4" r="1.6"/>',
    lineas: '<path d="M0 4.2 5 1.3M0 8 10 2.2M5 9.4 10 6.5" fill="none" stroke="currentColor" stroke-width="1.5"/>',
    pixel: '<path d="M0 6h3V3h3V0h4v4H7v3H4v3H0z"/>',
    cartel: '<path d="M0 0h6.5v6.5H0z"/><path d="M4 4h6v6H4z" opacity=".55"/>',
    duotono: '<path d="M5 0a5 5 0 0 0 0 10z"/><path d="M5 0a5 5 0 0 1 0 10z" opacity=".5"/>',
    foto: '<path d="M0.6 9.2C4.6 9.2 5.4 0.8 9.4 0.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  };
  const KIND_ORDER = ['trama', 'lineas', 'pixel', 'cartel', 'duotono', 'foto'];
  function signature(l) {
    if (l.limited) {                                                // tintas planas: bloques según lo que ocupa cada una
      const pal = l.palette.slice(0, 6), w = pal.map((_, i) => Math.max(0.12, (l.shares && l.shares[i]) || 0)), sum = w.reduce((a, b) => a + b, 0);
      let at = 0;
      return 'linear-gradient(90deg,' + pal.map((c, i) => { const from = at; at += w[i] / sum * 100; return ink(c) + ' ' + from.toFixed(1) + '% ' + (at - 0.7).toFixed(1) + '%, #0B0C14 ' + (at - 0.7).toFixed(1) + '% ' + at.toFixed(1) + '%'; }).join(',') + ')';
    }
    // color continuo: del más oscuro al más claro, con el color que la referencia le pone a cada nivel de luz
    return 'linear-gradient(90deg,' + [2, 6, 10, 14].map(k => { const r = (l.ramp && l.ramp[Math.floor(k * l.ramp.length / 16)]) || [0, 0], m = l.rampMix == null ? 1 : l.rampMix, mean = l.mean || [0, 0]; return ink([(k + 0.5) / 16, mean[0] + (r[0] - mean[0]) * Math.max(0.35, m), mean[1] + (r[1] - mean[1]) * Math.max(0.35, m)]); }).join(',') + ')';
  }
  // De fábrica, por nombre (con 50 looks, es como se encuentra uno); el chip pasa a los otros órdenes.
  // (la preferencia guardada antes de que existiera el orden por nombre no cuenta: era «recientes» por omisión)
  const ORDERS = ['a-z', 'recientes', 'tipo', 'parecido'], ORDER_LABEL = { 'a-z': 'A – Z' };
  let order = 'a-z';
  try { const o = localStorage.getItem(KEY + '.orden'); if (ORDERS.includes(o) && localStorage.getItem(KEY + '.ordenV') === '2') order = o; } catch (_) {}
  const byName = (a, b) => String(a.name).localeCompare(String(b.name), 'es', { numeric: true, sensitivity: 'base' }) || (a.at || 0) - (b.at || 0);
  function sorted() {
    const recent = (a, b) => (!!b.fav) - (!!a.fav) || (b.at || 0) - (a.at || 0);
    const list = S.looks.slice();
    if (order === 'a-z') list.sort(byName);
    else if (order === 'tipo') list.sort((a, b) => KIND_ORDER.indexOf(kindOf(a)) - KIND_ORDER.indexOf(kindOf(b)) || recent(a, b));
    else if (order === 'parecido') list.sort((a, b) => (b.score || 0) - (a.score || 0) || recent(a, b));
    else list.sort(recent);
    return list.map(l => l.id);
  }
  // El orden a la vista se fija al abrir (o al tocar el chip): marcar una estrella no manda la tarjeta
  // a otro sitio bajo el dedo; se recoloca la próxima vez.
  function arrange(fresh) {
    const ids = S.looks.map(l => l.id);
    if (fresh || !S.shown) S.shown = sorted();
    S.shown = S.shown.filter(id => ids.includes(id));
    // uno nuevo entra arriba; por nombre, en su sitio (detrás del que le precede en el alfabeto)
    const now = sorted();
    now.forEach((id, k) => { if (S.shown.includes(id)) return; if (order !== 'a-z') S.shown.unshift(id); else S.shown.splice(k ? S.shown.indexOf(now[k - 1]) + 1 : 0, 0, id); });
    if (S.undo && !S.undo.added) { /* el borrado, si vuelve, vuelve a su sitio: arrange(false) lo recoloca al restaurar */ }
  }
  function galleryPaint() {
    if (!sheet) return;
    arrange(false);
    const cur = current(), n = S.looks.length;
    const count = sheet.querySelector('#clonCuenta');
    count.textContent = n + ' / ' + MAX_LOOKS;
    count.classList.toggle('is-casi', n >= MAX_LOOKS - 2);
    sheet.classList.toggle('is-vacia', !n);
    const chip = sheet.querySelector('[data-clon="orden"]');
    chip.hidden = n < 6; chip.textContent = ORDER_LABEL[order] || order.toUpperCase(); chip.setAttribute('aria-label', 'Orden: ' + (order === 'a-z' ? 'por nombre' : order) + '. Toca para cambiarlo');
    sheet.querySelector('#clonRejilla').innerHTML = S.shown.map(id => {
      const l = S.looks.find(x => x.id === id);
      // la miniatura de la referencia; un look antiguo sin ella enseña sus tintas
      const back = l.thumb && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(l.thumb) ? 'background-image:url(' + l.thumb + ')' : 'background:linear-gradient(135deg,' + l.palette.map(ink).join(',') + ')';
      const on = !!(cur && cur.id === l.id), kind = kindOf(l);
      return `<button class="hw clon-carta${on ? ' is-on' : ''}${l.fav ? ' is-fav' : ''}" type="button" role="option" aria-selected="${on}" data-id="${html(l.id)}" data-feel="slide" aria-label="${html(l.name)}${l.fav ? ', favorito' : ''}"><i class="clon-mini" style="${back}"><svg class="clon-tipo" viewBox="0 0 10 10" aria-hidden="true" data-tipo="${kind}">${SEALS[kind]}</svg>${l.fav ? '<em class="clon-estrellita" aria-hidden="true">★</em>' : ''}</i><span class="clon-firma" style="background:${signature(l)}"></span><b>${html(l.name)}</b></button>`;
    }).join('') + (n >= MAX_LOOKS ? '<p class="clon-llena">Galería llena · el próximo look reemplaza al más viejo sin estrella.</p>' : '') + '<button class="hw clon-recibe" type="button" data-clon="recibir" data-feel="key">＋ RECIBIR UN LOOK QUE TE PASARON</button>';
    const bar = sheet.querySelector('.clon-elegido'), name = sheet.querySelector('#clonNombre');
    bar.hidden = !cur;
    if (cur && document.activeElement !== name) name.value = cur.name;
    const star = sheet.querySelector('[data-clon="fav"]');
    star.setAttribute('aria-pressed', String(!!(cur && cur.fav))); star.classList.toggle('is-on', !!(cur && cur.fav));
    const del = sheet.querySelector('[data-clon="borrar"]'), sure = !!cur && S.sure === cur.id;
    del.textContent = sure ? '¿BORRAR?' : 'BORRAR'; del.classList.toggle('is-seguro', sure);
    sheet.querySelector('#clonDice').textContent = cur ? describe(cur) : '';
    const un = sheet.querySelector('.clon-deshacer');
    un.hidden = !S.undo;
    if (S.undo) un.querySelector('span').textContent = S.undo.added ? 'Salió «' + S.undo.look.name + '» para hacer sitio' : 'BORRADO · ' + S.undo.look.name;
  }
  // Deshacer dura seis segundos, con la galería abierta o cerrada (cerrada, en una píldora sobre el visor).
  function undoArm(ms) {
    clearTimeout(undoTimer);
    S.undoUntil = performance.now() + (ms || 6000);
    undoTimer = setTimeout(() => { S.undo = null; pillHide('deshacer'); if (sheet && !sheet.hidden) galleryPaint(); }, ms || 6000);
    if (sheet) { const line = sheet.querySelector('.clon-tiempo'); line.style.animation = 'none'; void line.offsetWidth; line.style.animation = 'clonTiempo ' + (ms || 6000) + 'ms linear forwards'; }
  }
  function undoNow(x) {
    clearTimeout(undoTimer);
    const back = restore();
    pillHide('deshacer');
    if (back) { tap('lookUndo', x); mascot('guino', 230); mascot('retroceso', 160); say('Volvió «' + back.name + '»', 2200); arrange(false); }
    if (sheet && !sheet.hidden) { galleryPaint(); const card = sheet.querySelector('.clon-carta.is-on'); if (card) { card.classList.add('vuelve'); setTimeout(() => card.classList.remove('vuelve'), 320); } }
    return back;
  }
  function removeNow(x) {
    const cur = current();
    if (!cur) return;
    if (cur.fav && S.sure !== cur.id) {                              // un favorito pide dos toques (sin diálogo)
      S.sure = cur.id; tap('stop', x);
      clearTimeout(sureTimer); sureTimer = setTimeout(() => { S.sure = ''; if (sheet && !sheet.hidden) galleryPaint(); }, 3000);
      galleryPaint();
      return;
    }
    S.sure = ''; clearTimeout(sureTimer);
    forget(cur.id);
    tap('lookTrash', x); mascot('sobresalto', 260);
    undoArm(6000);
    galleryPaint();
  }
  // La píldora sobre el visor: lo que acaba de pasar y, si acaso, una tecla.
  function pillShow(kind, text, key, ms, thumb) {
    if (!pill) return;
    clearTimeout(pillTimer);
    pill.dataset.kind = kind;
    pill.innerHTML = (thumb ? `<i style="background-image:url(${thumb})"></i>` : '<i class="clon-cara"></i>') + `<span>${html(text)}</span>` + (key ? `<button class="hw" type="button" data-pildora="${key[0]}" data-feel="${key[2] || 'key'}">${key[1]}</button>` : '');
    const view = $('display'), r = view ? view.getBoundingClientRect() : { left: 0, right: innerWidth, bottom: innerHeight * 0.6 };
    pill.style.left = Math.round(r.left + 10) + 'px'; pill.style.right = Math.round(innerWidth - r.right + 10) + 'px'; pill.style.top = Math.round(Math.max(60, r.bottom - 52)) + 'px';
    pill.hidden = false;
    pillTimer = setTimeout(() => pillHide(), ms || 5200);
  }
  function pillHide(kind) { if (pill && !pill.hidden && (!kind || pill.dataset.kind === kind)) { pill.hidden = true; clearTimeout(pillTimer); } }
  // Un look recién aprendido entra a la galería: a medio revelado la tecla de la galería da un sello.
  function entered(look, arrived) {
    const b = $('deckShutter');
    if (S.looks.length === MAX_LOOKS && !S.out) { setTimeout(doubleWink, 0); setTimeout(() => mascot('llena', 160), 260); }
    else if (b) mascot('guino', 230);
    setTimeout(() => {
      tap('lookSeat');
      for (const host of [band, row]) { const k = host && host.querySelector('[data-clon="galeria"]'); if (k) { k.classList.remove('clon-sello'); void k.offsetWidth; k.classList.add('clon-sello'); } }
    }, 500);
    if (S.out) { undoArm(6000); pillShow('deshacer', 'Salió «' + S.out.name + '» para hacer sitio', ['deshacer', 'DESHACER', 'none'], 6000); }
    else pillShow('guardado', arrived ? 'LLEGÓ · ' + look.name : look.name + ' · ' + (look.score == null ? '' : look.score + ' %'), ['renombrar', 'RENOMBRAR'], arrived ? 6500 : 5200, look.thumb);
    say(S.looks.length === MAX_LOOKS ? MAX_LOOKS + ' / ' + MAX_LOOKS + ' · galería llena' : arrived ? 'Te pasaron «' + look.name + '» · ya está en tus looks' : look.name + ' · ' + describe(look), 4200);
  }
  // ── Pasar un look a otra persona ────────────────────────────────────────────
  // FLIP no tiene servidor ni cuentas, así que el look VIAJA DENTRO del enlace (detrás de «#», la
  // parte de una dirección que el navegador no le manda a nadie). Quien lo abre —desde un chat, o
  // leyendo el QR con la cámara de su celular— lo recibe en su galería. Viaja lo que hace falta para
  // pintar igual: tintas, tonos, trama, grano, halo y el reparto de color en 200 muestras de las 600
  // (la diferencia medida es de 0,5 sobre 100: la cuarta parte de lo que se alcanza a notar). No
  // viajan la miniatura de la referencia (puede ser la foto de alguien) ni la estrella. Son ~1 KB.
  // Lo que llega es de fuera: se lee con formato fijo, cada número con su tope, y si algo no cuadra
  // no entra nada.
  const PASS_V = 1, PASS_M = 200, A41 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-/+.:';
  // (la segunda versión trae, detrás de lo de la primera, el grano por tramos de luz, a qué luz empieza el
  //  resplandor y su color, y el contraste local. Un look que no lleva nada de eso se sigue pasando en la
  //  primera: así lo leen también los FLIP de antes)
  const PASS_V2 = 2, PASS_V3 = 3, PASS_NUMS2 = ['grain.tone.0', 'grain.tone.1', 'grain.tone.2', 'grain.tone.3', 'glow.from', 'glow.tint.0', 'glow.tint.1', 'glow.tint.2', 'clarity.gain', 'clarity.size'];
  const pathOf = (look, path) => path.split('.').reduce((o, k) => (o == null ? null : o[k]), look);
  const PASS_NUMS = ['error', 'back', 'rampMix', 'chroma', 'byLight', 'tone', 'sat', 'edge', 'vignette', 'pixel', 'soft', 'score', 'screen.freq', 'screen.angle', 'screen.strength', 'grain.amount', 'grain.cells', 'glow.amount', 'glow.size', 'mean.0', 'mean.1', 'ground.0', 'ground.1', 'ground.2', 'backdrop.0', 'backdrop.1', 'backdrop.2'];
  const SCREEN_TYPES = ['none', 'bayer', 'dot', 'line', 'noise', 'cmyk'];
  // Las muestras de color, entresacadas: las de la figura (las primeras) y las del fondo, cada grupo por su lado.
  function thinned(look) {
    const N = look.ot ? Math.floor(look.ot.length / 6) : 0;
    if (!N) return { ot: '', own: 0 };
    const own = Math.round(clamp(look.otOwn || 0, 0, N));
    if (N <= PASS_M) return { ot: look.ot.slice(0, N * 6), own };
    const kOwn = Math.round(PASS_M * own / N), part = (from, count, keep) => { let out = ''; for (let k = 0; k < keep; k++) out += look.ot.substr((from + Math.min(count - 1, Math.floor((k + 0.5) * count / keep))) * 6, 6); return out; };
    return { ot: (kOwn ? part(0, own, kOwn) : '') + (PASS_M - kOwn ? part(own, N - own, PASS_M - kOwn) : ''), own: kOwn };
  }
  // El bloque de «color y luz de la foto» (142): 20 números de color, 3 de luz y, si el look los midió, los del
  // grano por tamaños (4 pesos, finura, cantidad con que se midieron y color). Van en f32 y se guardan con seis
  // decimales: vuelven exactos.
  function block81(look) {
    if (!anchored81(look)) return null;
    const g = grainOctaves(look) && look.grain;
    return look.color81.concat(look.luz81, g ? [...g.oct, g.fine, g.was || g.amount, g.color || 0] : []);
  }
  function unblock81(look, list) {
    const g = list.slice(23), was = { ...look.grain };
    if (list.some(v => !Number.isFinite(v))) return;
    if (g.length) {
      if (g.some(v => v < 0) || g.slice(0, 4).some(v => v > 1) || !(g[4] >= 1 && g[4] <= 8192) || !(g[5] > 0 && g[5] <= 10) || g[6] > 1) return;
      Object.assign(look.grain, { oct: g.slice(0, 4), fine: g[4], was: g[5], color: g[6] });
    }
    look.color81 = list.slice(0, 20); look.luz81 = list.slice(20, 23);
    if (!anchored81(look)) { delete look.color81; delete look.luz81; look.grain = was; }
  }
  // («bare»: sin nombre ni lo que cada quien le pone —la figura—; para saber si dos looks son el mismo)
  function pack(look, bare) {
    look = texturaFuera(look);   // «texturas»: la textura es de este teléfono; el look viaja con su grano (y su trama)
    const name = new TextEncoder().encode(bare ? '' : String(look.name || '').slice(0, 18)), K = Math.min(8, look.palette.length), t = thinned(look);
    const cdf = look.cdf || [], fig = look.cdfFig || [], ramp = look.ramp || [], M = t.ot.length / 6;
    const extra = PASS_NUMS2.map(path => { const v = pathOf(look, path); return typeof v === 'number' && isFinite(v) ? v : NaN; }), v2 = extra.some(v => !isNaN(v));
    const treatment = globalThis.flipClonFilm?.pack(look) || [], v3 = treatment.length > 0;
    const optics = !!(look.ca || look.edgeW);
    const layout = look.layout?.length === 36 ? look.layout : null;
    const ownTag = !!look.own && !look.grade && !look.inkLift && !(look.transferV >= 2);
    const photo = block81(look);
    const buf = new DataView(new ArrayBuffer((photo ? 2 + photo.length * 4 : 0) + (look.grade ? 15 : look.inkLift ? 2 : look.transferV >= 2 || ownTag ? 1 : 0) + (softDetail(look) ? 1 : 0) + (layout ? 37 : 0) + (look.print ? 23 : 0) + (optics ? 8 : 0) + treatment.length + 4 + name.length + K * 8 + 1 + (PASS_NUMS.length + (v2 ? PASS_NUMS2.length : 0)) * 4 + 3 + (cdf.length + fig.length + ramp.length * 2) * 2 + 4 + M * 3 + 1));
    let o = 0;
    const u8 = v => { buf.setUint8(o, v); o += 1; }, u16 = v => { buf.setUint16(o, clamp(Math.round(v), 0, 65535)); o += 2; }, i16 = v => { buf.setInt16(o, clamp(Math.round(v), -32767, 32767)); o += 2; }, f32 = v => { buf.setFloat32(o, v); o += 4; };
    u8(v3 ? PASS_V3 : v2 ? PASS_V2 : PASS_V); u8((look.limited ? 1 : 0) | (look.figure && !bare ? 2 : 0) | (look.named && !bare ? 4 : 0) | (v3 && v2 ? 8 : 0) | (look.absoluteTone ? 16 : 0) | (look.bandPal ? 32 : 0) | (look.print ? 64 : 0) | (optics ? 128 : 0)); u8(K); u8(name.length);
    name.forEach(u8);
    for (let k = 0; k < K; k++) { const c = look.palette[k]; u16(c[0] * 10000); i16(c[1] * 10000); i16(c[2] * 10000); u16(((look.shares && look.shares[k]) || 0) * 10000); }
    u8(Math.max(0, SCREEN_TYPES.indexOf(look.screen && look.screen.type)));
    for (const path of PASS_NUMS) { const [a, b] = path.split('.'), v = b == null ? look[a] : look[a] == null ? null : look[a][b]; f32(typeof v === 'number' && isFinite(v) ? +v.toFixed(5) : NaN); }
    if (v2) extra.forEach(v => f32(isNaN(v) ? NaN : +v.toFixed(5)));
    u8(cdf.length); cdf.forEach(v => u16(v * 10000));
    u8(fig.length); fig.forEach(v => u16(v * 10000));
    u8(ramp.length); ramp.forEach(p => { i16(p[0] * 10000); i16(p[1] * 10000); });
    u16(M); u16(t.own);
    for (let k = 0; k < M * 3; k++) u8(parseInt(t.ot.substr(k * 2, 2), 16));
    treatment.forEach(u8);
    if (look.print) {
      look.print.paper.forEach(u8);
      look.print.inks.flat().forEach(u8);
      look.print.angles.forEach(a => u16(a*10000));
    }
    if (optics) { f32(look.ca || 0); f32(look.edgeW || 0); }
    if (layout) { u8(36); layout.forEach(u8); }
    if(look.grade) {u8(look.transferLight ? 134 : look.linearLight ? 131 : 130);look.grade.forEach(u8);} else if (look.inkLift) { u8(look.transferV===5 ? 138 : look.transferV===4 ? 136 : look.transferV===3 ? 133 : 129); u8(look.inkLift); } else if (look.transferV >= 2) u8(look.transferV===6 ? 139 : look.transferV===5 ? 137 : look.transferV===4 ? 135 : look.transferV===3 ? 132 : 128);
    else if (ownTag) u8(140);                                       // «el color es el look»
    if (softDetail(look)) u8(141);                                  // «detalle sobre lo difuso» (K5-A): solo el look que lo lleva; los demás enlaces no cambian
    if (photo) { u8(142); u8(photo.length); photo.forEach(f32); }    // «color y luz de la foto» (K1-A y K2-A): igual, solo el look que los lleva
    u8(0);                                                          // el cierre (con él, el texto acaba en letra o número: un chat no le come el final)
    return new Uint8Array(buf.buffer);
  }
  function unpack(bytes) {
    try {
      const buf = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      let o = 0;
      const u8 = () => buf.getUint8(o++), u16 = () => { o += 2; return buf.getUint16(o - 2); }, i16 = () => { o += 2; return buf.getInt16(o - 2); }, f32 = () => { o += 4; return buf.getFloat32(o - 4); };
      const version = u8();
      if (version !== PASS_V && version !== PASS_V2 && (version !== PASS_V3 || !globalThis.flipClonFilm)) return null;
      const flags = u8(), K = u8(), nameLen = u8();
      if (K < 2 || K > 8 || o + nameLen > bytes.length) return null;
      const rawName = new TextDecoder().decode(bytes.subarray(o, o + nameLen));
      o += nameLen;
      const palette = [], shares = [];
      for (let k = 0; k < K; k++) { palette.push([Math.min(1, u16() / 10000), clamp(i16() / 10000, -0.5, 0.5), clamp(i16() / 10000, -0.5, 0.5)]); shares.push(Math.min(1, u16() / 10000)); }
      const type = SCREEN_TYPES[u8()];
      if (!type) return null;
      const num = {};
      for (const path of PASS_NUMS) { const v = f32(); num[path] = isFinite(v) ? +v.toFixed(5) : null; }
      if (version === PASS_V2 || (version === PASS_V3 && (flags & 8))) for (const path of PASS_NUMS2) { const v = f32(); num[path] = isFinite(v) ? +v.toFixed(5) : null; }
      const list = (read, pairs) => { const n = u8(), out = []; for (let k = 0; k < n; k++) out.push(pairs ? [clamp(read() / 10000, -0.5, 0.5), clamp(read() / 10000, -0.5, 0.5)] : Math.min(1, read() / 10000)); return out; };
      const cdf = list(u16), cdfFig = list(u16), ramp = list(i16, true);
      if (cdf.length !== 33 || (cdfFig.length && cdfFig.length !== 33) || (ramp.length !== 16 && ramp.length !== 32)) return null;
      const M = u16(), own = u16();
      if (M > 600 || own > M) return null;
      let ot = '';
      for (let k = 0; k < M * 3; k++) ot += (256 + u8()).toString(16).slice(1);
      const treatment = version === PASS_V3 ? flipClonFilm.unpack(u8) : null;
      const rgb = () => [u8(), u8(), u8()];
      const print = flags & 64 ? { paper: rgb(), inks: Array.from({length:4}, rgb), angles: Array.from({length:4}, () => u16()/10000) } : null;
      if (!!print !== (type === 'cmyk')) return null;
      const ca = flags & 128 ? f32() : 0, width = flags & 128 ? f32() : 0;
      if (!Number.isFinite(ca) || Math.abs(ca)>0.2 || !Number.isFinite(width) || width<0 || width>0.2) return null;
      let ext = u8();
      const layout = ext === 36 ? Array.from({length:36}, u8) : null;
      if (layout) ext = u8();
      const transferLight=ext===134;
      const linearLight=ext===131 || transferLight;
      const grade = ext===130 || linearLight ? Array.from({length:14},u8) : null;
      if (grade && (grade[0]<1 || grade[0]>(linearLight ? 11 : 4))) return null;
      const inkLift = ext===129 || ext===133 || ext===136 || ext===138 ? u8() : 0;
      if ((ext===129 || ext===133 || ext===136 || ext===138) && (!inkLift || inkLift>41)) return null;
      const transferV=ext===139 ? 6 : ext===137 || ext===138 ? 5 : ext===135 || ext===136 ? 4 : ext===132 || ext===133 ? 3 : ext===128 || ext===129 ? 2 : 0;
      const ownHue = ext===140;
      if (transferV || grade || ownHue) ext = u8();
      // (un FLIP de antes de K5-A no conoce el 141: no lee ese enlace —no entra nada— y sigue como estaba)
      const detail = ext===141;
      if (detail) ext = u8();
      let photo = null;                                             // (el 142, igual: un FLIP anterior no lee ese enlace)
      if (ext===142) {
        const count = u8();
        if (count !== 23 && count !== 30) return null;
        photo = Array.from({length:count}, () => +f32().toFixed(6));
        ext = u8();
      }
      if (ext !== 0 || o!==bytes.length) return null;
      const n = (key, def, lo, hi) => (num[key] == null ? def : clamp(num[key], lo, hi));
      const three = key => (num[key + '.0'] == null || num[key + '.1'] == null || num[key + '.2'] == null ? null : [clamp(num[key + '.0'], 0, 1), clamp(num[key + '.1'], -0.5, 0.5), clamp(num[key + '.2'], -0.5, 0.5)]);
      const look = {
        v: 1, palette, shares, limited: !!(flags & 1), error: n('error', 0, 0, 10), back: n('back', 0, 0, 1), ground: three('ground'),
        cdf, ramp, rampMix: n('rampMix', 0, 0, 1), mean: [n('mean.0', 0, -0.5, 0.5), n('mean.1', 0, -0.5, 0.5)], chroma: n('chroma', 0, 0, 1),
        byLight: n('byLight', 1, 0, 1), backdrop: three('backdrop'), cdfFig: cdfFig.length ? cdfFig : null, otOwn: own,
        pixel: Math.round(n('pixel', 0, 0, 320)), screen: { type, freq: n('screen.freq', 0, 0, 1000), angle: n('screen.angle', 0, -1000, 1000), strength: n('screen.strength', 0, 0, 10) },
        grain: { amount: n('grain.amount', 0, 0, 10), cells: n('grain.cells', 0, 0, 1000) }, edge: n('edge', 0, 0, 10), vignette: n('vignette', 0, 0, 1), tone: n('tone', 1, 0, 1), sat: n('sat', 1, 0, 4),
        score: num.score == null ? null : Math.round(clamp(num.score, 0, 100)),
      };
      if (layout) look.layout = layout;
      if (transferV) look.transferV = transferV;
      if (inkLift) look.inkLift=inkLift;
      if (grade) look.grade=grade;
      if (ownHue) look.own=true;
      if (linearLight) look.linearLight=true;
      if(transferLight)look.transferLight=true;
      if (print) look.print = print;
      if (ca) look.ca = ca;
      if (width) look.edgeW = width;
      if (flags & 16) look.absoluteTone = true;
      if (flags & 32) look.bandPal = true;
      if (M && !look.limited) look.ot = ot;
      if (num.soft != null) look.soft = clamp(num.soft, 0, 0.2);
      if (num['glow.amount'] != null) look.glow = { amount: clamp(num['glow.amount'], 0, 3), size: n('glow.size', 0.03, 0.001, 0.2) };
      const all = (key, k) => { const out = []; for (let i = 0; i < k; i++) { if (num[key + '.' + i] == null) return null; out.push(num[key + '.' + i]); } return out; };
      const tone = all('grain.tone', 4), tint = all('glow.tint', 3);
      if (tone) look.grain.tone = tone.map(v => clamp(v, 0, 2.5));
      if (look.glow && num['glow.from'] != null) look.glow.from = clamp(num['glow.from'], 0.05, 1);
      if (look.glow && tint) look.glow.tint = tint.map(v => clamp(v, 0, 4));
      if (num['clarity.gain'] != null && num['clarity.size'] != null) look.clarity = { gain: clamp(num['clarity.gain'], 0, 3), size: clamp(num['clarity.size'], 0.001, 0.2) };
      if (detail) { look.softDetail = true; if (!softDetail(look)) delete look.softDetail; }   // (sin suavidad válida no hay nada que recuperar: ruta de siempre)
      if (photo) unblock81(look, photo);
      if (treatment) look.film = treatment;
      if (flags & 2) look.figure = true;
      const name = rawName.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 18);
      look.name = name || nameOf(look);
      if (flags & 4 && name) look.named = true;
      return look;
    } catch (_) { return null; }
  }
  // En texto. Para un chat, base64 de dirección web. Para el QR, un alfabeto de 41 signos que el QR
  // escribe en su modo corto (2 bytes en 3 signos): el código sale un tercio más pequeño.
  const b64url = bytes => btoa(String.fromCharCode.apply(null, bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64url = text => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  function b41(bytes) {
    let out = '';
    for (let i = 0; i < bytes.length; i += 2) { const two = i + 1 < bytes.length, v = bytes[i] + (two ? bytes[i + 1] * 256 : 0); out += A41[v % 41] + A41[Math.floor(v / 41) % 41] + (two ? A41[Math.floor(v / 1681)] : ''); }
    return out;
  }
  function unb41(text) {
    const out = [];
    for (let i = 0; i < text.length; i += 3) {
      const a = A41.indexOf(text[i]), b = i + 1 < text.length ? A41.indexOf(text[i + 1]) : -1, c = i + 2 < text.length ? A41.indexOf(text[i + 2]) : -2;
      if (a < 0 || b < 0 || c === -1) return null;
      const v = a + b * 41 + (c < 0 ? 0 : c * 1681);
      if (v > (c < 0 ? 255 : 65535)) return null;
      out.push(v & 255); if (c >= 0) out.push(v >> 8);
    }
    return Uint8Array.from(out);
  }
  const passBase = () => location.origin + location.pathname.replace(/[^/]*$/, '');
  const passLink = look => passBase() + '#clon=' + b64url(pack(look));
  const passQr = look => (typeof flipQR === 'undefined' ? null : flipQR.make([{ mode: 'byte', text: passBase() + '#' }, { mode: 'alnum', text: 'CLON:' + b41(pack(look)) }]));
  function readPass(text) {
    const find = s => {
      let m = /#clon=([A-Za-z0-9_-]{24,8000})/.exec(s);
      try { if (m) return unpack(unb64url(m[1])); m = /#CLON:([0-9A-Z\-\/+.:]{24,12000})/.exec(s); if (m) { const bytes = unb41(m[1]); return bytes && unpack(bytes); } } catch (_) {}
      return null;
    };
    const s = String(text == null ? '' : text).slice(0, 20000);
    let look = find(s);
    if (!look && s.includes('%')) { try { look = find(decodeURIComponent(s)); } catch (_) {} }
    return look;
  }
  // La miniatura de un look que llega: el look puesto sobre una escena de muestra (un atardecer con
  // de todo: cielo, sol, sombra y un par de colores vivos). La de la referencia no viaja.
  function previewOf(look) {
    try {
      const src = document.createElement('canvas'), out = document.createElement('canvas');
      src.width = src.height = out.width = out.height = 96;
      const c = src.getContext('2d'), sky = c.createLinearGradient(0, 0, 0, 60), land = c.createLinearGradient(0, 58, 0, 96);
      sky.addColorStop(0, '#1F3F86'); sky.addColorStop(0.6, '#D98E6A'); sky.addColorStop(1, '#F6D58E');
      land.addColorStop(0, '#3E5A3C'); land.addColorStop(1, '#0C120E');
      c.fillStyle = sky; c.fillRect(0, 0, 96, 60);
      c.fillStyle = '#FFF6DC'; c.beginPath(); c.arc(66, 40, 10, 0, 7); c.fill();
      c.fillStyle = '#232B45'; c.beginPath(); c.moveTo(0, 60); c.lineTo(0, 50); c.lineTo(20, 32); c.lineTo(38, 50); c.lineTo(54, 42); c.lineTo(96, 58); c.lineTo(96, 60); c.fill();
      c.fillStyle = land; c.fillRect(0, 58, 96, 38);
      c.fillStyle = '#C8402E'; c.fillRect(12, 60, 20, 24); c.fillStyle = '#F1E2C2'; c.fillRect(17, 66, 5, 6); c.fillRect(24, 66, 5, 6);
      c.fillStyle = '#2FA7B8'; c.beginPath(); c.arc(74, 78, 9, 0, 7); c.fill();
      return renderOn(look, src, out) ? out.toDataURL('image/jpeg', 0.72) : '';
    } catch (_) { return ''; }
  }
  const afterSplash = run => {
    const splash = $('splash');
    if (!splash || splash.classList.contains('hidden')) { run(); return; }
    const mo = new MutationObserver(() => { if (splash.classList.contains('hidden')) { mo.disconnect(); setTimeout(run, 350); } });
    mo.observe(splash, { attributes: true, attributeFilter: ['class'] });
  };
  // Llega un look (de un enlace, de un texto pegado o de un QR en el encuadre): entra a la galería y
  // se pone en la cámara. Si ya estaba, no se duplica: se pone y ya.
  function arrive(text) {
    const got = readPass(text);
    if (!got) return null;
    const same = String(pack(got, true)), had = S.looks.find(l => { try { return String(pack(l, true)) === same; } catch (_) { return false; } });
    if (had) {
      use(had.id); S.aim = false; paint();
      afterSplash(() => { pillShow('guardado', 'YA LO TENÍAS · ' + had.name, null, 4200, had.thumb); say('«' + had.name + '» ya estaba en tus looks', 3200); });
      return had;
    }
    got.thumb = previewOf(got);
    if (typeof camFamily !== 'undefined' && camFamily !== 'CLON' && typeof _setCamFamily === 'function') _setCamFamily('CLON');
    const look = keep(got);
    if (!look) { afterSplash(() => { say(MAX_LOOKS + ' favoritos · quita una estrella o borra uno para recibir otro look', 6500); gallery(true); }); return null; }
    S.aim = false; paint();
    afterSplash(() => { S.revealAt = performance.now(); entered(look, true); });
    return look;
  }
  // El enlace con el que se abrió FLIP (o al que se saltó con FLIP abierto) trae un look: se recibe y se quita de la dirección.
  function arriveFromUrl() {
    if (!/#(clon=|CLON:)/.test(location.hash)) return null;
    const whole = !!readPass(location.hash), look = whole ? arrive(location.hash) : null;
    try { history.replaceState(null, '', location.pathname + location.search); } catch (_) {}
    if (!whole) afterSplash(() => say('Ese enlace no trae un look completo · pide que te lo manden otra vez', 5200));
    return look;
  }
  // La capa sobre la galería: PASAR (el QR y el enlace) o RECIBIR (pegar un enlace).
  function layer(mode) {
    if (!sheet) return;
    const capa = sheet.querySelector('#clonCapa'), link = sheet.querySelector('#clonEnlace');
    capa.hidden = !mode;
    if (mode) { const head = sheet.querySelector('.clon-cabeza'); capa.dataset.modo = mode; capa.style.top = (head.offsetTop + head.offsetHeight - 2) + 'px'; }   // (justo bajo la cabecera, mida lo que mida en cada piel; dos puntos antes, que no asome lo de debajo)
    else if (document.activeElement === link) link.blur();
    sheet.classList.toggle('pasando', mode === 'pasar');
    sheet.style.transform = '';
  }
  function passOpen(look) {
    const qr = passQr(look), canvas = sheet.querySelector('#clonQr');
    S.passing = look.id;
    canvas.hidden = !qr;
    if (qr) flipQR.paint(canvas, qr, 8);
    sheet.querySelector('#clonPaseNombre').textContent = '«' + look.name + '»';
    sheet.querySelector('#clonPaseDice').textContent = qr ? 'Que lo lean con la cámara de su celular, o mándales el enlace.' : 'Mándales el enlace: al abrirlo, el look entra a su FLIP.';
    layer('pasar');
  }
  function passSend() {
    const look = S.looks.find(l => l.id === S.passing) || current();
    if (!look) return Promise.resolve(false);
    const url = passLink(look), copied = () => { say('Enlace copiado · pégalo en un chat', 3600); mascot('guino', 230); return true; };
    const byHand = () => {                                          // sin portapapeles moderno (o sin permiso): a la antigua
      const area = document.createElement('textarea');
      area.value = url; area.setAttribute('readonly', ''); area.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
      document.body.appendChild(area); area.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (_) {}
      area.remove();
      if (ok) return copied();
      say('No pude copiar el enlace', 2600);
      return false;
    };
    const copy = () => (navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(url).then(copied, byHand) : Promise.resolve(byHand()));
    if (!navigator.share) return copy();
    return navigator.share({ title: 'FLIP · ' + look.name, text: 'Te paso mi look «' + look.name + '» para la cámara de FLIP', url }).then(() => true, error => (error && error.name === 'AbortError' ? false : copy()));
  }
  // RECIBIR: si lo copiado ya es un enlace de look, entra de un toque; si no, un campo donde pegarlo.
  function receiveKey() {
    const ask = text => {
      sheet.querySelector('#clonEnlace').value = '';
      sheet.querySelector('#clonLlegaDice').textContent = text ? 'Lo que tienes copiado no es un look de FLIP. Copia el enlace que te mandaron y pégalo aquí.' : 'Copia el enlace que te mandaron y pégalo aquí.';
      layer('recibir');
    };
    const got = text => { if (text && arrive(text)) { layer(null); landed(); } else ask(text); };
    if (!navigator.clipboard || !navigator.clipboard.readText) { ask(''); return Promise.resolve(); }
    return navigator.clipboard.readText().then(got, () => ask(''));
  }
  function landed() { if (!sheet || sheet.hidden) return; arrange(false); galleryPaint(); const on = sheet.querySelector('.clon-carta.is-on'); if (on) on.scrollIntoView({ block: 'nearest' }); }
  function gallery(open, focusName) {
    if (!sheet) return false;
    const want = open == null ? sheet.hidden : !!open;
    if (want === !sheet.hidden) { if (want && focusName) sheet.querySelector('#clonNombre').focus(); return want; }
    sheet.hidden = !want;
    sheet.style.transform = '';
    document.body.classList.toggle('clon-galeria-abierta', want);
    const b = $('deckShutter');
    if (b) b.classList.toggle('hojea', want);
    if (want) {
      openedWith = current() ? current().id : '';
      pillHide();
      syncVariants(); arrange(true); galleryPaint();
      const on = sheet.querySelector('.clon-carta.is-on'); if (on) on.scrollIntoView({ block: 'nearest' });
      if (focusName) setTimeout(() => sheet.querySelector('#clonNombre').focus(), 60);
    } else {
      sheet.classList.remove('escribiendo'); S.sure = ''; layer(null);
      if (document.activeElement && sheet.contains(document.activeElement)) document.activeElement.blur();
      if ((current() ? current().id : '') !== openedWith) mascot('guino', 230);            // se llevó otro look: acusa recibo
      // lo borrado sigue pudiéndose deshacer los segundos que le queden
      if (S.undo) pillShow('deshacer', S.undo.added ? 'Salió «' + S.undo.look.name + '»' : 'BORRADO · ' + S.undo.look.name, ['deshacer', 'DESHACER', 'none'], Math.max(800, (S.undoUntil || 0) - performance.now()));
    }
    paint();
    return want;
  }
  function galleryBuild() {
    sheet = flipShell.el('div', { class: 'clon-galeria', id: 'clonGaleria', role: 'dialog', 'aria-label': 'Galería de looks', hidden: '' }, `
      <header class="clon-cabeza"><i class="clon-asa" aria-hidden="true"></i><small>LOOKS</small><b id="clonCuenta"></b><button class="hw clon-tecla clon-orden" type="button" data-clon="orden" data-feel="key" aria-label="Cambiar el orden" hidden></button><button class="hw clon-tecla" type="button" data-clon="cerrar" data-feel="key">LISTO</button></header>
      <div class="clon-elegido"><button class="hw clon-tecla clon-estrella" type="button" data-clon="fav" data-feel="switch" aria-pressed="false" aria-label="Favorito">★</button><input id="clonNombre" type="text" maxlength="18" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="done" aria-label="Nombre del look"><button class="hw clon-tecla clon-pasa" type="button" data-clon="pasar" data-feel="drawerOpen" aria-label="Pasar este look a otra persona">PASAR</button><button class="hw clon-tecla clon-borra" type="button" data-clon="borrar" data-feel="none">BORRAR</button><p id="clonDice"></p></div>
      <div class="clon-rejilla" id="clonRejilla" role="listbox" aria-label="Looks guardados"></div>
      <div class="clon-vacio"><i class="clon-cara" aria-hidden="true"></i><b>TODAVÍA NO HAY LOOKS</b><p>Apunta a un cartel, una portada o abre una foto. Aquí caben hasta ${MAX_LOOKS} cámaras tuyas.</p><div><button class="hw clon-tecla is-acento" type="button" data-clon="copiar-camara" data-feel="primary">COPIAR CON CÁMARA</button><button class="hw clon-tecla" type="button" data-clon="abrir-foto" data-feel="key">ABRIR FOTO</button></div><button class="hw clon-recibe" type="button" data-clon="recibir" data-feel="key">＋ RECIBIR UN LOOK QUE TE PASARON</button></div>
      <div class="clon-deshacer" hidden><i class="clon-cara" aria-hidden="true"></i><span></span><button class="hw clon-tecla" type="button" data-clon="deshacer" data-feel="none">DESHACER</button><u class="clon-tiempo" aria-hidden="true"></u></div>
      <div class="clon-capa" id="clonCapa" hidden>
        <div class="clon-pase"><canvas id="clonQr" width="8" height="8" role="img" aria-label="Código QR con el look"></canvas><p><b id="clonPaseNombre"></b><span id="clonPaseDice"></span></p><div><button class="hw clon-tecla is-acento" type="button" data-clon="enviar" data-feel="primary">ENVIAR ENLACE</button><button class="hw clon-tecla" type="button" data-clon="capa-cerrar" data-feel="key">VOLVER</button></div></div>
        <div class="clon-llega"><i class="clon-cara" aria-hidden="true"></i><b>RECIBIR UN LOOK</b><p id="clonLlegaDice"></p><input id="clonEnlace" type="text" inputmode="url" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="PEGA AQUÍ EL ENLACE" aria-label="Enlace del look"><div><button class="hw clon-tecla" type="button" data-clon="capa-cerrar" data-feel="key">VOLVER</button></div></div>
      </div>`);
    sheet.hidden = true;
    document.body.appendChild(sheet);
    pill = flipShell.el('div', { class: 'clon-pildora', id: 'clonPildora', role: 'status', hidden: '' }, '');
    pill.hidden = true;
    document.body.appendChild(pill);
    pill.addEventListener('click', event => {
      const key = event.target.closest('[data-pildora]');
      if (!key) return;
      if (key.dataset.pildora === 'deshacer') undoNow(event.clientX);
      else if (key.dataset.pildora === 'renombrar') { pillHide(); gallery(true, true); }
    });
    const name = sheet.querySelector('#clonNombre');
    sheet.addEventListener('click', event => {
      const card = event.target.closest('.clon-carta'), act = event.target.closest('[data-clon]'), cur = current();
      if (card) { S.sure = ''; use(card.dataset.id); galleryPaint(); return; }
      if (!act) return;
      const what = act.dataset.clon;
      if (what === 'cerrar') gallery(false);
      else if (what === 'orden') { order = ORDERS[(ORDERS.indexOf(order) + 1) % ORDERS.length]; try { localStorage.setItem(KEY + '.orden', order); localStorage.setItem(KEY + '.ordenV', '2'); } catch (_) {} arrange(true); galleryPaint(); sheet.querySelector('#clonRejilla').scrollTop = 0; }
      else if (what === 'fav' && cur) { fav(cur.id); galleryPaint(); }
      else if (what === 'borrar') removeNow(event.clientX);
      else if (what === 'deshacer') undoNow(event.clientX);
      else if (what === 'copiar-camara') { gallery(false); S.aim = true; paint(); say('Encuadra la imagen que quieras copiar y toca CAPTURAR', 4200); }
      else if (what === 'abrir-foto') { gallery(false); openKey(); }
      else if (what === 'pasar' && cur) passOpen(cur);
      else if (what === 'enviar') passSend();
      else if (what === 'recibir') receiveKey();
      else if (what === 'capa-cerrar') layer(null);
    });
    // el campo donde se pega un enlace: en cuanto trae un look, entra
    const link = sheet.querySelector('#clonEnlace');
    const tryLink = () => {
      const text = link.value.trim();
      if (!text) return;
      if (arrive(text)) { link.value = ''; layer(null); landed(); }
      else if (text.length > 12) sheet.querySelector('#clonLlegaDice').textContent = 'Ese texto no trae un look de FLIP. Copia el enlace completo y pégalo otra vez.';
    };
    link.addEventListener('input', tryLink);
    link.addEventListener('focus', () => sheet.classList.add('escribiendo'));
    link.addEventListener('blur', () => sheet.classList.remove('escribiendo'));
    link.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); tryLink(); } else if (event.key === 'Escape') layer(null); event.stopPropagation(); });
    const commit = () => { const cur = current(); if (cur) { const before = cur.name, set = rename(cur.id, name.value); name.value = set || cur.name; if (set && set !== before) { sheet.classList.add('nombrado'); setTimeout(() => sheet.classList.remove('nombrado'), 160); } } galleryPaint(); };
    name.addEventListener('focus', () => { sheet.classList.add('escribiendo'); name.select(); tap('soft'); });
    name.addEventListener('blur', () => { sheet.classList.remove('escribiendo'); commit(); });
    name.addEventListener('input', () => { const at = name.selectionStart, up = name.value.toUpperCase(); if (up !== name.value) { name.value = up; try { name.setSelectionRange(at, at); } catch (_) {} } });
    name.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); tap('key'); name.blur(); } else if (event.key === 'Escape') { const cur = current(); name.value = cur ? cur.name : ''; name.blur(); } event.stopPropagation(); });
    addEventListener('keydown', event => { if (event.key !== 'Escape' || sheet.hidden) return; if (!sheet.querySelector('#clonCapa').hidden) layer(null); else gallery(false); });
    // tocar fuera (el visor) la cierra
    addEventListener('pointerdown', event => { if (!sheet.hidden && !event.target.closest('#clonGaleria, #clonPildora, [data-clon="galeria"]')) { tap('soft', event.clientX); gallery(false); } }, true);
    // y deslizar la cabecera hacia abajo: la hoja sigue al dedo y, pasado un tramo, se va
    const head = sheet.querySelector('.clon-cabeza');
    let pull = null;
    head.addEventListener('pointerdown', event => { if (event.target.closest('button')) return; pull = { y: event.clientY, t: performance.now(), id: event.pointerId }; try { head.setPointerCapture(event.pointerId); } catch (_) {} });
    head.addEventListener('pointermove', event => { if (!pull || event.pointerId !== pull.id) return; const dy = Math.max(0, event.clientY - pull.y); sheet.style.transform = dy ? 'translateY(' + dy + 'px)' : ''; });
    const drop = event => { if (!pull) return; const dy = Math.max(0, event.clientY - pull.y), v = dy / Math.max(1, performance.now() - pull.t); pull = null; if (event.type === 'pointerup' && (dy > 48 || v > 0.45)) { tap('stop', event.clientX); gallery(false); } else sheet.style.transform = ''; };
    head.addEventListener('pointerup', drop); head.addEventListener('pointercancel', drop);
    // al disparar, la píldora de «guardado» se quita de en medio
    const shutter = $('deckShutter'); if (shutter) shutter.addEventListener('pointerdown', () => pillHide('guardado'));
  }
  function paint() {
    const on = mine();
    document.body.classList.toggle('con-rapidas-clon', on);
    if (!on && S.aim) S.aim = false;
    if (!on && sheet && !sheet.hidden) gallery(false);
    const label = S.busy ? 'MIRANDO…' : S.aim || (on && !current()) ? 'CAPTURAR' : 'COPIAR';
    for (const host of [band, row]) {
      if (!host) continue;
      host.hidden = !on;
      const key = host.querySelector('[data-clon="copiar"]');
      key.lastChild.textContent = label;
      key.classList.toggle('is-on', S.aim || (on && !current()));
      const shelf = host.querySelector('[data-clon="galeria"]');
      shelf.querySelector('em').textContent = String(S.looks.length);
      shelf.classList.toggle('is-on', !!sheet && !sheet.hidden); shelf.classList.toggle('tiene', S.looks.length > 0);
      shelf.setAttribute('aria-label', 'Galería: ' + S.looks.length + ' looks guardados');
      // FIGURA solo existe en los looks de fondo liso (una figura sobre negro, sobre blanco, sobre un color)
      const cut = host.querySelector('[data-clon="figura"]'), cur = current();
      cut.hidden = !(on && cur && backOf(cur) && !S.aim);
      cut.classList.toggle('is-on', !!(cur && cur.figure)); cut.setAttribute('aria-pressed', cur && cur.figure ? 'true' : 'false');
      cut.setAttribute('aria-label', 'Figura: la persona toma el look y lo demás se va al fondo');
      const tx = host.querySelector('[data-clon="textura"]'), seg = host.querySelector('[data-clon="tex-modo"]');   // «texturas»: ficha + mando ENTERA | REPETIDA
      if (tx) {
        const t = on && cur && !S.aim ? cur.textura : null;
        tx.hidden = !t;
        if (t) { tx.lastChild.textContent = t.nombre + ' ✕'; tx.setAttribute('aria-label', 'Quitar la textura ' + t.nombre); }
        if (seg) {
          seg.hidden = !t;
          if (t) {
            const ent = !!t.entera;
            const bE = seg.querySelector('[data-val="entera"]'), bR = seg.querySelector('[data-val="repetida"]');
            if (bE) { bE.classList.toggle('is-on', ent); bE.setAttribute('aria-pressed', String(ent)); }
            if (bR) { bR.classList.toggle('is-on', !ent); bR.setAttribute('aria-pressed', String(!ent)); }
          }
        }
      }
    }
    if (sheet && !sheet.hidden) galleryPaint();
    globalThis.flipClonFilm?.onClonState();
  }
  function mount() {
    if (!window.flipShell || band) return;
    const keys = '<button class="hw KEY" type="button" data-clon="copiar"><span>COPIAR</span></button><button class="hw KEY" type="button" data-clon="abrir"><span>ABRIR</span></button><button class="hw KEY clon-abre-galeria" type="button" data-clon="galeria" data-feel="drawerOpen" aria-haspopup="dialog"><span>LOOKS</span><em>0</em></button><button class="hw KEY clon-figura" type="button" data-clon="figura" data-feel="switch" aria-pressed="false" hidden><span>FIGURA</span></button>';
    const head = document.querySelector('.si-banda-cabeza'), tray = document.querySelector('#camDeck .deck-groups') || document.querySelector('#camDeck .deck-looks');
    if (head) { band = flipShell.el('div', { class: 'si-rapidas clon-rapidas', role: 'group', 'aria-label': 'Clonar un look' }, keys.replace(/KEY/g, 'si-chip')); head.insertBefore(band, head.querySelector('.si-abrir')); }
    if (tray) { row = flipShell.el('div', { class: 'deck-variants reaccion-teclas clon-teclas', role: 'group', 'aria-label': 'Clonar un look' }, keys.replace(/KEY/g, 'hw-keycap')); tray.before(row); }
    galleryBuild();
    for (const host of [band, row]) {
      if (!host) continue;
      host.querySelector('[data-clon="copiar"]').addEventListener('click', copyKey);
      host.querySelector('[data-clon="abrir"]').addEventListener('click', openKey);
      host.querySelector('[data-clon="galeria"]').addEventListener('click', () => gallery());
      host.querySelector('[data-clon="figura"]').addEventListener('click', figureKey);
      // «texturas»: ficha para quitar + mismo mando ENTERA | REPETIDA que galería y ESTUDIO
      host.insertAdjacentHTML('beforeend', '<button class="hw ' + (host === band ? 'si-chip' : 'hw-keycap') + ' clon-textura is-on" type="button" data-clon="textura" data-feel="switch" hidden><span>TEXTURA</span></button>' +
        '<div class="tex-modo-seg clon-tex-modo" data-clon="tex-modo" role="group" aria-label="Encuadre de textura" hidden><button type="button" data-val="entera" aria-pressed="false">ENTERA</button><button type="button" data-val="repetida" aria-pressed="true" class="is-on">REPETIDA</button></div>');
      host.querySelector('[data-clon="textura"]').addEventListener('click', () => { const c = current(); if (c) texturaQuita(c.id); });
      host.querySelector('[data-clon="tex-modo"]').addEventListener('click', e => {
        const b = e.target.closest('button[data-val]'), c = current();
        if (!b || !c || !c.textura) return;
        c.textura.entera = b.dataset.val === 'entera';
        G.look = null; save(); if (mine()) apply(); paint();
      });
    }
    for (const id of ['deckLooks', 'deckVariants']) { const node = $(id); if (node) new MutationObserver(() => queueMicrotask(() => { if (mine() && !current() && S.looks.length) { camVariant = S.looks[S.looks.length - 1].id; apply(); } paint(); })).observe(node, { subtree: true, attributes: true, attributeFilter: ['class'] }); }
    // Al abrir FLIP los ajustes se leen antes de que este archivo cargue, cuando CLON aún no tiene sus
    // looks: el que estaba puesto no pasaba la comprobación y la cámara arrancaba apuntando. Se repone aquí.
    if (mine() && !current() && S.looks.length) {
      let saved = '';
      try { saved = JSON.parse(localStorage.getItem('flipSettings') || '{}').camVariant || ''; } catch (_) {}
      camVariant = S.looks.some(l => l.id === saved) ? saved : S.looks[S.looks.length - 1].id;
      syncVariants(); apply();
    } else syncVariants();                   // ya se sabe qué look estaba puesto: que quede a la mano
    paint();
    arriveFromUrl();
    addEventListener('hashchange', arriveFromUrl);
  }
  if (document.readyState === 'complete') mount(); else addEventListener('load', mount);

  // Pone un look sobre una imagen suelta y lo deja en «out» (las pruebas, y la miniatura de un look que llega).
  function renderOn(look, source, out, mask) {
    if (!ensureGl()) return false;
    surface(probe, 32, 24); probe.ctx.drawImage(source, 0, 0, 32, 24);
    if (mask) { FIG.seq = -1; FIG.last = null; mask = mask.faces === undefined ? { data: feather(Float32Array.from(mask.data), mask.width, mask.height), width: mask.width, height: mask.height } : confirmFigure({ ...mask, seq: null }, performance.now()); }
    const all = probe.ctx.getImageData(0, 0, 32, 24).data, own = mask && backOf(look) ? figurePixels(all, 32, 24, mask) : null;
    const scene = own ? sceneOf(own.data, own.count) : sceneOf(all, 32 * 24); scene.version = Math.random();
    if (!own && look.layout) scene.layout = sceneLayout(all,32,24);
    G.look = null;
    const textured = draw(own ? figureLook(look) : look, source, [0, 0, 1, 1], out.width, out.height, scene, { mirror: false, aim: false, reveal: 2, seed: 0.3, mask: own ? mask : null, back: own ? backOf(look) : null });
    out.getContext('2d').drawImage(G.canvas, 0, 0, out.width, out.height);
    if (look.textura && !textured && window.flipTexturas) flipTexturas.sobre(out.getContext('2d'), look.textura, out.width, out.height);   // «texturas»
    return true;
  }

  window.renderClon = renderClon;
  window.flipClon = {
    analyze, describe, nameOf, release, _fit: fit, _transport: transport, _scene: sceneOf, _tone: (look, hist, amount) => Array.from(toneCurve(look, hist, amount == null ? 0.8 : amount, new Uint8Array(256))),
    // (pruebas) pone un look sobre una imagen suelta y lo deja en «out»
    // (con «mask» —{ data, width, height }, 1 donde hay persona— y un look de fondo liso, como con la
    //  tecla FIGURA. Si la máscara trae «faces», se confirma como en vivo: solo lo que toca una cara)
    _render: renderOn, _clone: CLONE, _clones: clones,
    learn: (source, w, h, region) => learn(source, w || source.width, h || source.height, region),
    adopt: (source, w, h, region) => adopt(source, w || source.width, h || source.height, region),
    openFile,                              // referencias: una imagen pegada, soltada o compartida entra como con ABRIR
    keep, forget, restore, rename, fav, use, gallery, capture, current, save, duotone: duo, MAX: MAX_LOOKS,
    // «texturas»: buscarle al look una textura parecida en la biblioteca (lo hace solo al aprender) y quitársela
    textura: { busca: id => texturaBusca(S.looks.find(l => l.id === id)), quita: texturaQuita, pon: texturaPon, rasgos: id => { const l = S.looks.find(x => x.id === id); return l && l._tex ? l._tex : null; } },
    // pasar un look: su enlace, su QR, leer uno de un texto, y recibirlo (entra a la galería y se pone)
    pass: { link: id => { const l = S.looks.find(x => x.id === id); return l ? passLink(l) : ''; }, qr: id => { const l = S.looks.find(x => x.id === id); return l ? passQr(l) : null; }, qrText: id => { const l = S.looks.find(x => x.id === id); return l ? passBase() + '#CLON:' + b41(pack(l)) : ''; }, read: readPass, pack, unpack, send: passSend },
    arrive, order: () => order, shown: () => (S.shown || []).slice(),
    looks: () => JSON.parse(JSON.stringify(S.looks)),
    // (el motor de ESTUDIO: un look que viene en un proyecto, sin guardarlo entre los de nadie)
    presta(look) { const i = S.looks.findIndex(l => l.id === look.id); if (i >= 0) S.looks[i] = look; else S.looks.push(look); syncVariants(); },
    aim(on) { if (on != null) { S.aim = !!on; paint(); } return S.aim; },
    state: () => ({ looks: S.looks.length, aim: S.aim, busy: S.busy, frame: S.frame, ms: +S.ms.toFixed(2), escena: S.scene.version == null ? null : S.scene.version, gl: !!G.gl, failed: G.failed, lost: G.lost, current: current() ? current().id : null, figure: current() && backOf(current()) ? { on: !!current().figure, cut: !!S.figOn, share: S.figShare || 0, faces: typeof flipSilhouette !== 'undefined' ? flipSilhouette.status().faces : '' } : null }),
  };
})();
