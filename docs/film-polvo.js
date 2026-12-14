// FILM · Polvo de copia. Geometría en micras de película, salida de cobertura lineal.
// La polaridad y el blanco del soporte los resuelve la copia, no la máscara.
(function () {
  'use strict';
  const NIVELES = Object.freeze([0, 2, 5, 9, 13, 17, 20, 30, 45, 68, 100]);
  const AREA = 36000 * 26000;                 // µm² del cuadro de referencia
  const LIMITE = 0.008;
  const TAU = 2 * Math.PI;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

  function azar(seed) {
    // Conservar las semillas enteras del banco y distinguir las fases fraccionarias.
    let n = (seed >>> 0) ^ Math.imul(Math.trunc((seed % 1) * 4294967296), 0x85ebca6b);
    return () => {
      n = (n + 0x9e3779b9) >>> 0;
      let z = Math.imul(n ^ (n >>> 16), 0x21f0aaad);
      z = Math.imul(z ^ (z >>> 15), 0x735a2d97);
      return (((z ^ (z >>> 15)) >>> 0) + 0.5) / 4294967296;
    };
  }

  // Suavizar el ángulo desenrollado, no las coordenadas. Al integrar la tangente
  // se conserva la longitud de arco y no hay saltos al atravesar 2π.
  function marca(u, ancho, alto) {
    const normal = () => Math.sqrt(-2 * Math.log(u())) * Math.cos(TAU * u());
    const lognormal = (m, s, lo, hi) => clamp(m * Math.exp(s * normal()), lo, hi);
    const fibra = u() < 0.32;
    const x = ancho * u(), y = alto * u();
    let d = fibra ? lognormal(20, 0.18, 13, 34) : lognormal(35, 0.26, 17, 85);
    const opacidad = clamp(0.91 + (fibra ? 0.13 : 0.06) * normal(), 0.42, 1);
    const largo = fibra ? lognormal(995, 0.72, 165, 2800) : d * 0.85 * u();
    // La pelusa corta es más ancha que los hilos largos.
    if (fibra) d *= 1 + 0.80 * clamp((950 - largo) / 500, 0, 1);
    const persistencia = fibra ? lognormal(385, 0.6, 115, 2200) : Infinity;
    const n = fibra ? Math.ceil(largo / 22) : 1, ds = largo / n;
    let angulo = TAU * u(), grosor = 1;
    const theta = [], puntos = [[0, 0, d]];
    for (let i = 0; i < n; i++) {
      angulo += Math.sqrt(ds / persistencia) * normal();
      theta.push(angulo);
      if (fibra) grosor = clamp(0.9 * grosor + 0.1 + 0.022 * normal(), 0.88, 1.12);
      puntos.push([0, 0, d * grosor]);
    }
    const tangente = [];
    let media = 0;
    for (let i = 0; i < n; i++) {
      let t = 0;
      for (let j = -5; j <= 5; j++) t += (6 - Math.abs(j)) * theta[clamp(i + j, 0, n - 1)];
      tangente.push(t / 36);
      media += t / (36 * n);
    }
    // Evitar bucles. Con desviación angular ≤ 0,84 rad, la proyección
    // sobre la dirección media mide al menos 1 − 0,84²/2 veces el arco.
    let varianza = 0;
    for (const t of tangente) varianza += (t - media) ** 2 / n;
    const escala = varianza > 0.84 ** 2 ? 0.84 / Math.sqrt(varianza) : 1;
    for (let i = 0; i < n; i++) {
      const t = media + escala * (tangente[i] - media);
      puntos[i + 1][0] = puntos[i][0] + ds * Math.cos(t);
      puntos[i + 1][1] = puntos[i][1] + ds * Math.sin(t);
    }
    const a = puntos[Math.floor(n / 2)], b = puntos[Math.ceil(n / 2)];
    const dx = x - (a[0] + b[0]) / 2, dy = y - (a[1] + b[1]) / 2;
    for (const p of puntos) { p[0] += dx; p[1] += dy; }
    return { fibra, puntos, opacidad };
  }

  // Caja local R8. En un codo se toma el máximo de los tramos, sin sumar dos
  // veces la opacidad. Contar el soporte completo antes de tocar la salida.
  function traza(m, nx, ny, cupo, celda) {
    let x0 = nx, y0 = ny, x1 = 0, y1 = 0;
    for (const [x, y, d] of m.puntos) {
      const r = 1.35 * d;
      x0 = Math.min(x0, Math.floor((x - r) / celda));
      y0 = Math.min(y0, Math.floor((y - r) / celda));
      x1 = Math.max(x1, Math.ceil((x + r) / celda));
      y1 = Math.max(y1, Math.ceil((y + r) / celda));
    }
    x0 = Math.max(0, x0); y0 = Math.max(0, y0);
    x1 = Math.min(nx, x1); y1 = Math.min(ny, y1);
    const stride = x1 - x0, alfa = new Uint8Array(stride * (y1 - y0));
    // En una fibra diagonal casi toda la caja está vacía. Guardar los límites
    // ocupados de cada fila para no integrar ceros, sobre todo en placa.
    const inicio = new Int32Array(y1 - y0).fill(x1), fin = new Int32Array(y1 - y0);
    let area = 0;
    for (let i = 1; i < m.puntos.length; i++) {
      const [x, y, a] = m.puntos[i - 1], [X, Y, b] = m.puntos[i];
      const dx = X - x, dy = Y - y, rr = Math.max(1e-12, dx * dx + dy * dy);
      const r = 1.35 * Math.max(a, b);
      const left = Math.max(x0, Math.floor((Math.min(x, X) - r) / celda));
      const right = Math.min(x1, Math.ceil((Math.max(x, X) + r) / celda));
      const top = Math.max(y0, Math.floor((Math.min(y, Y) - r) / celda));
      const bottom = Math.min(y1, Math.ceil((Math.max(y, Y) + r) / celda));
      for (let j = top; j < bottom; j++) for (let k = left; k < right; k++) {
        const px = (k + 0.5) * celda - x, py = (j + 0.5) * celda - y;
        const t = clamp((px * dx + py * dy) / rr, 0, 1), d = a + t * (b - a);
        const r2 = ((px - t * dx) ** 2 + (py - t * dy) ** 2) / (d * d);
        if (r2 > 1.35 ** 2) continue;
        const index = (j - y0) * stride + k - x0;
        if (!alfa[index]) {
          if (++area > cupo) return null;
          inicio[j - y0] = Math.min(inicio[j - y0], k);
          fin[j - y0] = Math.max(fin[j - y0], k + 1);
        }
        const v = Math.round(255 * m.opacidad * Math.exp(-4 * Math.LN2 * r2));
        if (v > alfa[index]) alfa[index] = v;
      }
    }
    return { x0, y0, y1, stride, alfa, area, inicio, fin };
  }

  // Integrar por el solape exacto de celda y píxel. Entre marcas, multiplicar
  // transmitancias. Redondear hacia abajo conserva el presupuesto de área.
  function integra(data, w, h, paso, caja) {
    const { x0, y0, y1, stride, alfa, inicio, fin } = caja;
    const bottom = Math.min(h, Math.ceil(y1 / paso));
    for (let j = Math.floor(y0 / paso); j < bottom; j++) {
      const y = j * paso, Y = y + paso;
      const top = Math.max(y0, Math.floor(y)), end = Math.min(y1, Math.ceil(Y));
      let desde = x0 + stride, hasta = x0;
      for (let l = top; l < end; l++) {
        desde = Math.min(desde, inicio[l - y0]);
        hasta = Math.max(hasta, fin[l - y0]);
      }
      const right = Math.min(w, Math.ceil(hasta / paso));
      for (let i = Math.floor(desde / paso); i < right; i++) {
        const x = i * paso, X = x + paso;
        const left = Math.max(desde, Math.floor(x)), last = Math.min(hasta, Math.ceil(X));
        let suma = 0;
        for (let l = top; l < end; l++) {
          const dy = Math.min(l + 1, Y) - Math.max(l, y), offset = (l - y0) * stride - x0;
          for (let k = left; k < last; k++) suma += alfa[offset + k] * dy * (Math.min(k + 1, X) - Math.max(k, x));
        }
        const index = j * w + i, previo = data[index];
        data[index] = Math.min(255, previo + (255 - previo) * suma / (255 * paso * paso));
      }
    }
  }

  function campo(o) {
    if (o.nivel === 0) return null;
    const { seed, w, h, nivel, mm = 36 } = o;
    if (!Number.isFinite(seed) || !Number.isInteger(nivel) || nivel < 1 || nivel >= NIVELES.length ||
        !Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || w * h > 32000000 ||
        !Number.isFinite(mm) || mm < 1 || mm > 150) throw RangeError('Campo de polvo fuera de dominio');
    const lado = Math.max(w, h), ancho = 1000 * mm * (w / lado), alto = 1000 * mm * (h / lado);
    // Paso físico fijo por formato, independiente del tamaño de salida. En placa
    // bastan cuatro celdas por píxel de una foto de 4096, en rollo usar 5 µm.
    const celda = Math.max(5, 1000 * mm / (4 * 4096));
    const area = ancho * alto, nx = Math.ceil(ancho / celda), ny = Math.ceil(alto / celda);
    const lambda = NIVELES[nivel] * area / AREA, u = azar(seed);
    const data = new Uint8Array(w * h);
    let cupo = Math.floor(LIMITE * area / (celda * celda)), motas = 0, fibras = 0;
    // Llegadas del mismo proceso de Poisson. El nivel solo decide dónde parar.
    for (let t = -Math.log(u()); t <= lambda; t -= Math.log(u())) {
      const m = marca(u, ancho, alto), caja = traza(m, nx, ny, cupo, celda);
      if (!caja) break;
      cupo -= caja.area;
      integra(data, w, h, 1000 * mm / (lado * celda), caja);
      if (m.fibra) fibras++; else motas++;
    }
    return { w, h, data, motas, fibras };
  }

  const api = { campo, NIVELES };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  globalThis.flipFilmPolvo = api;
})();
