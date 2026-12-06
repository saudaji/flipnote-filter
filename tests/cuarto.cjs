// El motor CUARTO (escenas en 3D de 32 bits con tu imagen en su pantalla: DORMITORIO, OFICINA, AZOTEA,
// TORRE, AUTOBUS, AUTOCINEMA, ESCAPARATE y TAQUERIA). Con escenas dibujadas aquí, pasadas por el motor en
// un lienzo propio, se comprueba con números:
//   · cuarto oscuro con pantalla que brilla (≥ 70 % del cuadro con luz < 0,15 y percentil 99 > 0,7 en
//     las tres primeras; en las nuevas ≥ 55 % en el de presentación y ≥ 60 % en el paseo, con la
//     pantalla clara y la mediana ≥ 0,04: de noche, pero con las cosas a la vista);
//   · la pantalla muestra la cámara (fuente roja → pantalla roja; azul → azul) y su luz tiñe el cuarto;
//   · imagen a bloques de la resolución interna (también en la foto grande); la señal de la consola a 5
//     bits (≤ 32 niveles por canal) y el halo encima, como lo pone el televisor: liso, sin el tramado
//     de los 5 bits (alta frecuencia del halo < 2 niveles; con el halo antes de los 5 bits daba 3–4),
//     y solo suma luz;
//   · el paseo cambia el cuadro y vuelve al inicio al cabo del ciclo; con giro 0 se queda quieto;
//   · las tres escenas son distintas; la pantalla es la protagonista del plano (≥ 25 % del ancho en
//     el de presentación, ≥ 35 % el anuncio de la AZOTEA) en vertical y en horizontal, y grande en la
//     mayor parte del paseo;
//   · espejo: se espeja lo que sale en la pantalla, no el cuarto;
//   · la textura va sin corrección de perspectiva y los vértices saltan a la rejilla;
//   · paseo: false lleva la cámara (sin salto) al plano de pantalla y la deja quieta, con la pantalla
//     entera y grande (≥ 45 % del ancho en vertical, ≥ 35 % en horizontal); al volver, sin salto;
//   · ESCAPARATE: seis teles o más con la imagen, desfasadas, y la más grande ≥ 25 % del ancho en el
//     plano de pantalla; AUTOCINEMA: cámara fija y una persona que llega caminando, deja el café, se
//     sube, se recuesta y toma el café; acostada es la protagonista (≥ 20 % del ancho en vertical,
//     ≥ 15 % en horizontal), mira hacia la pantalla (coseno ≥ 0,95 en planta) y ella y el auto tapan
//     ≤ 2 % de la pantalla, que entra entera, en 9:16, 3:4, 4:3 y 16:9; TORRE: el frente de la losa
//     ancho como en la foto (ancho/alto 0,7–1,0) y la pantalla apaisada ~3/4 de ese ancho;
//   · imagen completa (TORRE y AUTOCINEMA): la pantalla es SIEMPRE apaisada y enseña entero el CUADRO
//     elegido: con el teléfono parado, la cámara recortada a la proporción de la salida (con 16:9 la
//     película es apaisada y llena la pantalla; con 9:16, vertical); una fuente que ya viene apaisada
//     va entera con cualquier cuadro. Las cuatro esquinas de colores de ese cuadro se ven dentro de la pantalla,
//     que entra entera en las ocho combinaciones (2 fuentes × 4 salidas), y la película ocupa de la
//     pantalla el ancho que le toca a su cuadro (16:9 toda; 4:3 tres cuartos; 9:16 un tercio); lo que sobra
//     de pantalla va lleno (la misma imagen desenfocada: nada negro), nada la tapa (≤ 2 %), la cara
//     no se quema (mediana de la luz < 0,85) y la escena no se rehace al cambiar de fuente;
//   · sonido, costo por cuadro, soltar y rehacer, pérdida de la gráfica;
//   · y, si la app ya las registra (en VIRTUAL —CONSOLA— o en CUARTO), en el visor y en su foto.
//   FLIP_URL=http://127.0.0.1:8760 node tests/cuarto.cjs [--shots carpeta]
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { launch, openFlip, pickCamera, pickVariant, saveDataUrl, encodeClip } = require('./lib/harness.cjs');

const at = process.argv.indexOf('--shots');
const shots = at >= 0 ? path.resolve(process.argv[at + 1]) : '';
if (shots) fs.mkdirSync(shots, { recursive: true });
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const VARS = ['DORMITORIO', 'OFICINA', 'AZOTEA'];
const NUEVAS = ['TORRE', 'AUTOBUS', 'AUTOCINEMA', 'ESCAPARATE', 'TAQUERIA'];
const TODAS = [...VARS, ...NUEVAS];
const SIZES = [[540, 960], [1024, 576]];

const KIT = () => {
  const paint = {
    roomLit: (g, w, h) => FlipScenes.draw(g, w, h, 'roomLit', 0),
    retrato: (g, w, h) => FlipScenes.draw(g, w, h, 'portrait', 0),
    rojo: (g, w, h) => { g.fillStyle = '#e8241c'; g.fillRect(0, 0, w, h); },
    azul: (g, w, h) => { g.fillStyle = '#2048ee'; g.fillRect(0, 0, w, h); },
    mitad: (g, w, h) => { g.fillStyle = '#e8241c'; g.fillRect(0, 0, w / 2, h); g.fillStyle = '#2048ee'; g.fillRect(w / 2, 0, w / 2, h); },
  };
  function scene(name, w = 1280, h = 720) { const c = document.createElement('canvas'); c.width = w; c.height = h; paint[name](c.getContext('2d'), w, h); return c; }
  // Varios cuadros seguidos (la luz de la pantalla se asienta en unos diez) y el último en el lienzo.
  function run(src, W, H, { variant = 'DORMITORIO', frames = 12, start = 1000, opts = {}, mirror = false } = {}) {
    const out = document.createElement('canvas'); out.width = W; out.height = H;
    const ctx = out.getContext('2d', { willReadFrequently: true });
    let ok = true;
    for (let i = 0; i < frames; i++) ok = renderCuarto(src, src.width, src.height, ctx, mirror, variant, { now: start + i * 33.333, ...opts }) && ok;
    out.ok = ok; out.st = flipCuarto.state();
    return out;
  }
  const px = c => c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height).data;
  function luz(c) {
    const d = px(c), n = d.length / 4, L = new Float32Array(n);
    for (let i = 0; i < n; i++) L[i] = (0.299 * d[4 * i] + 0.587 * d[4 * i + 1] + 0.114 * d[4 * i + 2]) / 255;
    let dark = 0; for (const v of L) dark += v < 0.15;
    L.sort();
    return { oscuro: +(dark / n).toFixed(3), mediana: +L[n >> 1].toFixed(3), p90: +L[Math.floor(n * 0.9)].toFixed(3), p99: +L[Math.floor(n * 0.99)].toFixed(3) };
  }
  function niveles(c) { const d = px(c), s = [new Set(), new Set(), new Set()]; for (let i = 0; i < d.length; i += 4) { s[0].add(d[i]); s[1].add(d[i + 1]); s[2].add(d[i + 2]); } return s.map(x => x.size); }
  // Cuántas columnas (y filas) distintas tiene la imagen y cuánto mide el bloque típico.
  function bloques(c) {
    const d = px(c), W = c.width, H = c.height;
    const colDiff = x => { for (let y = 0; y < H; y++) { const a = (y * W + x) * 4, b = a - 4; if (d[a] !== d[b] || d[a + 1] !== d[b + 1] || d[a + 2] !== d[b + 2]) return true; } return false; };
    const rowDiff = y => { for (let x = 0; x < W; x++) { const a = (y * W + x) * 4, b = a - W * 4; if (d[a] !== d[b] || d[a + 1] !== d[b + 1] || d[a + 2] !== d[b + 2]) return true; } return false; };
    const runs = (n, diff) => { const r = []; let len = 1; for (let i = 1; i < n; i++) { if (diff(i)) { r.push(len); len = 1; } else len++; } r.push(len); return r; };
    const rc = runs(W, colDiff), rr = runs(H, rowDiff), med = a => a.slice().sort((p, q) => p - q)[a.length >> 1];
    return { columnas: rc.length, filas: rr.length, bloqueX: med(rc), bloqueY: med(rr) };
  }
  const inRect = (x, y, r) => r && x >= r[0] && x < r[0] + r[2] && y >= r[1] && y < r[1] + r[3];
  function media(c, rect, fuera) {
    const d = px(c), W = c.width, H = c.height, s = [0, 0, 0];
    let n = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { if (inRect(x, y, rect) === !!fuera) continue; const k = (y * W + x) * 4; s[0] += d[k]; s[1] += d[k + 1]; s[2] += d[k + 2]; n++; }
    return s.map(v => +(v / Math.max(1, n)).toFixed(1));
  }
  function dif(a, b, fuera) {
    const p = px(a), q = px(b), W = a.width, H = a.height;
    let s = 0, n = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { if (inRect(x, y, fuera)) continue; const k = (y * W + x) * 4; s += Math.abs(p[k] - q[k]) + Math.abs(p[k + 1] - q[k + 1]) + Math.abs(p[k + 2] - q[k + 2]); n += 3; }
    return +(s / n).toFixed(2);
  }
  // Rectángulo dentro de la pantalla (su caja, encogida) y alrededor (su caja, agrandada).
  function interior(st, f = 0.25) { const [x, y, w, h] = st.pantalla.rect; return [Math.round(x + w * f), Math.round(y + h * f), Math.round(w * (1 - 2 * f)), Math.round(h * (1 - 2 * f))]; }
  function caja(st, f = 0.3) { const [x, y, w, h] = st.pantalla.rect; return [Math.round(x - w * f), Math.round(y - h * f), Math.round(w * (1 + 2 * f)), Math.round(h * (1 + 2 * f))]; }
  window.CK = { scene, run, px, luz, niveles, bloques, media, dif, interior, caja };
};

(async () => {
  const browser = await launch();
  try {
    // La sonda monta el mundo 3D desde el global de CUARTO.
    const { page, errors } = await openFlip(browser, { todoCargado: true, boot: false, desktop: true });
    await page.waitForFunction(() => document.readyState === 'complete');
    if (await page.evaluate(() => typeof window.renderCuarto) !== 'function') await page.addScriptTag({ path: path.join(__dirname, '..', 'docs', 'cuarto.js') });
    await page.evaluate(KIT);
    const intro = await page.evaluate(() => ({ fn: typeof renderCuarto, api: !!window.flipCuarto, variantes: flipCuarto.VARIANTES, fabrica: flipCuarto.FABRICA, ciclo: flipCuarto.cycle() }));
    assert.equal(intro.fn, 'function', 'el motor expone renderCuarto');
    assert.ok(intro.api, 'y flipCuarto');
    assert.deepEqual(intro.variantes, TODAS);
    assert.equal(intro.fabrica.paseo, true, 'paseo de fábrica: sí');
    step('el motor expone renderCuarto y flipCuarto', intro);

    // ── 1 · Cuarto oscuro con pantalla que brilla, en vertical y horizontal ──
    // (el plano de presentación —giro 0— y, para saber, la media de cinco momentos del paseo)
    const oscuro = await page.evaluate(([TODAS, SIZES]) => {
      const src = CK.scene('roomLit'), out = {};
      for (const v of TODAS) for (const [W, H] of SIZES) {
        const quieto = CK.run(src, W, H, { variant: v, opts: { giro: 0 } }), m0 = CK.media(quieto, CK.interior(quieto.st));
        const paseo = [0, 0.2, 0.4, 0.6, 0.8].map(f => CK.luz(CK.run(src, W, H, { variant: v, frames: 8, start: 5000 + f * flipCuarto.cycle(0.35, v), opts: { giro: 0.35 } })));
        const m = k => +(paseo.reduce((a, s) => a + s[k], 0) / paseo.length).toFixed(3);
        out[v + ' ' + W + '×' + H] = { presentacion: { ...CK.luz(quieto), pantalla: +((0.299 * m0[0] + 0.587 * m0[1] + 0.114 * m0[2]) / 255).toFixed(3) }, paseo: { oscuro: m('oscuro'), p99: m('p99') }, ok: quieto.ok };
      }
      return out;
    }, [TODAS, SIZES]);
    for (const [k, r] of Object.entries(oscuro)) {
      assert.ok(r.ok, k + ': pinta');
      if (VARS.includes(k.split(' ')[0])) assert.ok(r.presentacion.oscuro >= 0.7 && r.presentacion.p99 > 0.7, k + ': cuarto oscuro con pantalla que brilla: ' + JSON.stringify(r));
      // (en el escaparate la «pantalla» es el muro entero, con huecos oscuros entre tele y tele: ahí vale el p99)
      else {
        assert.ok(r.presentacion.oscuro >= 0.55 && (r.presentacion.pantalla > 0.45 || r.presentacion.p99 > 0.7), k + ': escena oscura con la pantalla clara: ' + JSON.stringify(r));
        assert.ok(r.presentacion.mediana >= 0.04, k + ': pero no negra: lo que hay se ve (mediana ≥ 0,04): ' + JSON.stringify(r));
      }
      assert.ok(r.paseo.oscuro >= (VARS.includes(k.split(' ')[0]) ? 0.65 : 0.6), k + ': y oscura a lo largo del paseo: ' + JSON.stringify(r));
    }
    step('oscuro (≥ 70 % bajo 0,15; en las nuevas ≥ 55 % y mediana ≥ 0,04) con pantalla que brilla (p99 > 0,7; luz media de la pantalla en las nuevas)', oscuro);

    // ── 2 · La pantalla muestra la cámara y su luz tiñe el cuarto ──
    const tinte = await page.evaluate(([TODAS, VARS]) => {
      const out = {};
      for (const v of TODAS) {
        const r = {};
        for (const name of ['rojo', 'azul']) {
          const c = CK.run(CK.scene(name), 540, 960, { variant: v, frames: 30, opts: VARS.includes(v) ? { giro: 0 } : { paseo: false } }), st = c.st;   // (un segundo: la luz de la pantalla sigue a la imagen con un poco de retraso)
          r[name] = { pantalla: CK.media(c, CK.interior(st)), alrededor: CK.media(c, CK.caja(st), true) };
        }
        const rb = m => m[0] - m[2];
        r.tinte = +(rb(r.rojo.alrededor) - rb(r.azul.alrededor)).toFixed(1);
        out[v] = r;
      }
      return out;
    }, [TODAS, VARS]);
    for (const [v, r] of Object.entries(tinte)) {
      const [R1, G1, B1] = r.rojo.pantalla, [R2, G2, B2] = r.azul.pantalla;
      assert.ok(R1 > 1.8 * B1 && R1 > 1.8 * G1 && R1 > 90, v + ': con la cámara roja, la pantalla es roja: ' + JSON.stringify(r));
      assert.ok(B2 > 1.8 * R2 && B2 > 1.4 * G2 && B2 > 90, v + ': con la cámara azul, la pantalla es azul: ' + JSON.stringify(r));
      assert.ok(r.rojo.alrededor[0] > r.azul.alrededor[0] + 1 && r.azul.alrededor[2] > r.rojo.alrededor[2] + 1 && r.tinte > 3, v + ': y la luz de la pantalla tiñe el cuarto: ' + JSON.stringify(r));
    }
    step('la pantalla muestra la cámara y su luz tiñe el cuarto (R−B alrededor, rojo menos azul)', Object.fromEntries(Object.entries(tinte).map(([v, r]) => [v, { pantallaRoja: r.rojo.pantalla, pantallaAzul: r.azul.pantalla, alrededorRojo: r.rojo.alrededor, alrededorAzul: r.azul.alrededor, tinte: r.tinte }])));

    // ── 3 · Píxel gordo y 5 bits: en el visor y en una foto 4 veces más grande ──
    // (los niveles se cuentan en la señal de la consola, sin el halo del televisor, que va encima y es liso)
    const pixel = await page.evaluate(() => {
      const src = CK.scene('roomLit'), out = {};
      for (const [W, H, extra] of [[540, 960, {}], [1024, 576, {}], [2160, 3840, { path: 'capture', outW: 2160, outH: 3840 }]]) {
        const c = CK.run(src, W, H, { variant: 'DORMITORIO', frames: 6, opts: { giro: 0, ...extra } });
        const senal = CK.run(src, W, H, { variant: 'DORMITORIO', frames: 6, opts: { giro: 0, ...extra, _resplandor: false } });
        out[W + '×' + H] = { interna: c.st.size, ...CK.bloques(c), niveles: CK.niveles(senal), nivelesConHalo: CK.niveles(c) };
      }
      return out;
    });
    for (const [k, r] of Object.entries(pixel)) {
      const [W, H] = k.split('×').map(Number);
      assert.ok(r.interna[0] <= 320 && r.interna[1] <= 320 && Math.max(...r.interna) === 320, k + ': imagen interna de 320 de lado largo: ' + JSON.stringify(r));
      assert.ok(r.columnas <= r.interna[0] + 1 && r.filas <= r.interna[1] + 1 && r.columnas > r.interna[0] * 0.6, k + ': la imagen sale a bloques de la resolución interna: ' + JSON.stringify(r));
      assert.ok(Math.abs(r.bloqueX - W / r.interna[0]) <= 1 && Math.abs(r.bloqueY - H / r.interna[1]) <= 1, k + ': y el bloque mide lo que toca: ' + JSON.stringify(r));
      assert.ok(r.niveles.every(n => n <= 32 && n >= 12), k + ': la señal de la consola, ≤ 32 niveles por canal: ' + JSON.stringify(r));
    }
    assert.deepEqual(pixel['2160×3840'].interna, pixel['540×960'].interna, 'la foto grande no sube la resolución interna');
    step('píxel gordo (también en la foto) y la señal a ≤ 32 niveles por canal (con el halo encima, más)', pixel);

    // ── 3b · El resplandor va DESPUÉS de los 5 bits (lo pone el televisor): el halo sale liso ──
    // A la resolución interna (un punto de la consola, un píxel), con y sin halo: de las dos se saca el halo
    // de cada punto (la mezcla de pantalla, al revés) y se mide su alta frecuencia (cada punto menos la
    // media de sus cuatro vecinos) donde el halo pesa (≥ 5 %) sobre lo oscuro (luz de la señal ≤ 0,35).
    const halo = await page.evaluate(([TODAS]) => {
      const src = CK.scene('roomLit'), out = {};
      const lum = c => { const d = CK.px(c), L = new Float32Array(d.length / 4); for (let i = 0; i < L.length; i++) L[i] = 0.299 * d[4 * i] + 0.587 * d[4 * i + 1] + 0.114 * d[4 * i + 2]; return { d, L }; };
      for (const v of TODAS) for (const [W, H] of [[180, 320], [320, 180]]) {
        const con = lum(CK.run(src, W, H, { variant: v, frames: 14, opts: { giro: 0 } })), sin = lum(CK.run(src, W, H, { variant: v, frames: 14, opts: { giro: 0, _resplandor: false } }));
        const G = sin.L.map((q, i) => (q < 250 ? 255 * (1 - (255 - con.L[i]) / (255 - q)) : 0));
        let n = 0, hf = 0, oscurece = 0;
        for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
          const i = y * W + x;
          for (let k = 0; k < 3; k++) if (con.d[4 * i + k] < sin.d[4 * i + k]) oscurece++;
          if (G[i] >= 0.05 * 255 && sin.L[i] <= 0.35 * 255) { n++; const e = G[i] - (G[i - 1] + G[i + 1] + G[i - W] + G[i + W]) / 4; hf += e * e; }
        }
        let suma = 0; for (let i = 0; i < con.L.length; i++) suma += con.L[i] - sin.L[i];
        out[v + ' ' + W + '×' + H] = { halo: +(n / (W * H)).toFixed(3), tramadoDelHalo: +Math.sqrt(hf / Math.max(1, n)).toFixed(2), oscurece, sumaMedia: +(suma / con.L.length).toFixed(2) };
      }
      return out;
    }, [TODAS]);
    for (const [k, r] of Object.entries(halo)) {
      assert.ok(r.halo > 0.003, k + ': hay halo alrededor de lo que brilla: ' + JSON.stringify(r));
      assert.ok(r.tramadoDelHalo < 2, k + ': y es liso, sin el tramado de los 5 bits (alta frecuencia < 2 niveles; un escalón de 5 bits son 8): ' + JSON.stringify(r));
      assert.equal(r.oscurece, 0, k + ': el halo solo suma luz: ' + JSON.stringify(r));
    }
    step('el halo, encima de la señal ya cuantizada: liso (alta frecuencia del halo en niveles; luz que suma, media del cuadro)', halo);

    // ── 4 · El paseo: cambia en el tiempo, vuelve al inicio al cabo del ciclo; giro 0 lo deja quieto ──
    const paseo = await page.evaluate(() => {
      const src = CK.scene('roomLit'), out = {};
      for (const v of ['DORMITORIO', 'OFICINA', 'AZOTEA', 'TORRE', 'AUTOBUS', 'ESCAPARATE', 'TAQUERIA']) {
        const C = flipCuarto.cycle(0.35, v), t0 = 20000;
        const f = t => CK.run(src, 360, 640, { variant: v, frames: 10, start: t, opts: { giro: 0.35 } });
        const a = f(t0), b = f(t0 + C / 4), m = f(t0 + C / 2), z = f(t0 + C);
        const q1 = CK.run(src, 360, 640, { variant: v, frames: 10, start: 30000, opts: { giro: 0 } }), q2 = CK.run(src, 360, 640, { variant: v, frames: 10, start: 47000, opts: { giro: 0 } });
        out[v] = {
          ciclo: C, cuarto: CK.dif(a, b), medio: CK.dif(a, m), vuelta: CK.dif(a, z),
          ojo: [a.st.eye, z.st.eye], quieto: CK.dif(q1, q2), ojoQuieto: [q1.st.eye, q2.st.eye],
          fases: [a.st.phase, b.st.phase, m.st.phase, z.st.phase],
        };
      }
      return out;
    });
    for (const [v, r] of Object.entries(paseo)) {
      assert.ok(r.cuarto > 6 && r.medio > 6, v + ': el paseo cambia el cuadro: ' + JSON.stringify(r));
      // (lo ambiental —la ropa tendida, el trompo, la calle que pasa, alguien que cruza— sigue vivo)
      // (en el autobús, el vaivén del camino mece la cámara unos centímetros: también es ambiental)
      const tol = v === 'AUTOBUS' ? 0.05 : 2e-3, igual = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < tol);
      assert.ok(igual(r.ojo[0], r.ojo[1]) && r.vuelta < Math.min(r.cuarto, r.medio) * 0.35, v + ': y vuelve al inicio al cabo del ciclo: ' + JSON.stringify(r));
      // (en el autobús el vaivén mueve todo un píxel y la calle pasa por las ventanas: ahí basta con que
      // el ojo no se vaya —unos centímetros— y que la diferencia quede muy por debajo de la del paseo)
      assert.ok(igual(r.ojoQuieto[0], r.ojoQuieto[1]) && r.quieto < (VARS.includes(v) ? 1.5 : v === 'AUTOBUS' ? Math.min(16, 0.5 * Math.min(r.cuarto, r.medio)) : 6), v + ': con giro 0 se queda quieto: ' + JSON.stringify(r));
    }
    step('paseo cerrado y determinista; giro 0 quieto (diferencia media en niveles)', paseo);

    // ── 5 · Las tres escenas son distintas; vertical y horizontal encuadran la pantalla ──
    const escenas = await page.evaluate(([TODAS, SIZES]) => {
      const src = CK.scene('roomLit'), c = TODAS.map(v => CK.run(src, 360, 640, { variant: v, frames: 6, opts: { giro: 0 } }));
      const pares = {};
      for (let i = 0; i < TODAS.length; i++) for (let j = i + 1; j < TODAS.length; j++) pares[TODAS[i] + '·' + TODAS[j]] = CK.dif(c[i], c[j]);
      const encuadre = {};
      for (const v of TODAS) for (const [W, H] of SIZES) {
        const hero = CK.run(src, W, H, { variant: v, frames: 3, opts: { giro: 0 } }).st.pantalla;
        let grande = 0;
        const anchos = [];
        for (let k = 0; k < 8; k++) { const p = CK.run(src, W, H, { variant: v, frames: 2, start: 80000 + k / 8 * flipCuarto.cycle(0.35, v), opts: { giro: 0.35 } }).st.pantalla; const a = p.visible ? p.rect[2] / W : 0; anchos.push(+a.toFixed(2)); if (a >= 0.18) grande++; }
        const dentro = hero.visible && hero.quad.every(([x, y]) => x >= 0 && x <= W && y >= 0 && y <= H);
        encuadre[v + ' ' + W + '×' + H] = { entera: dentro, visible: hero.visible ? hero.entera : 0, ancho: hero.visible ? +(hero.rect[2] / W).toFixed(3) : 0, paseo: anchos, grandeEnElPaseo: grande + '/8' };
      }
      return { pares, encuadre, triangulos: flipCuarto.state().triangulos };
    }, [TODAS, SIZES]);
    assert.ok(Object.values(escenas.pares).every(d => d > 10), 'las ocho escenas son distintas: ' + JSON.stringify(escenas.pares));
    for (const [k, e] of Object.entries(escenas.encuadre)) {
      if (!VARS.includes(k.split(' ')[0])) continue;                   // (en las nuevas manda el plano de pantalla: abajo)
      const azotea = k.startsWith('AZOTEA');
      // (el anuncio, como en la referencia, puede salirse un poco por el borde; la tele y el monitor, no)
      assert.ok(azotea ? e.visible >= 0.7 : e.entera, k + ': en el plano de presentación la pantalla se ve: ' + JSON.stringify(e));
      assert.ok(e.ancho >= (azotea ? 0.35 : 0.25), k + ': y es la protagonista del plano (ancho): ' + JSON.stringify(e));
      assert.ok(parseInt(e.grandeEnElPaseo, 10) >= 5, k + ': y sale grande (≥ 18 % del ancho) en la mayor parte del paseo: ' + JSON.stringify(e));
    }
    assert.ok(Object.values(escenas.triangulos).every(n => n < 3500), 'pocos triángulos: ' + JSON.stringify(escenas.triangulos));
    step('ocho escenas distintas; la pantalla, protagonista en vertical y horizontal (ancho en fracción del cuadro)', escenas);

    // ── 6 · Espejo: se espeja la imagen de la pantalla, no el cuarto ──
    const espejo = await page.evaluate(() => {
      const src = CK.scene('mitad'), out = {};
      for (const v of ['DORMITORIO', 'OFICINA']) {
        const a = CK.run(src, 540, 960, { variant: v, frames: 14, opts: { giro: 0 } }), b = CK.run(src, 540, 960, { variant: v, frames: 14, opts: { giro: 0 }, mirror: true });
        const [x, y, w, h] = CK.interior(a.st, 0.2), izq = [x, y, Math.round(w / 3), h], der = [x + Math.round(w * 2 / 3), y, Math.round(w / 3), h];
        out[v] = { normal: { izq: CK.media(a, izq), der: CK.media(a, der) }, espejo: { izq: CK.media(b, izq), der: CK.media(b, der) }, cuarto: CK.dif(a, b, CK.caja(a.st, 0.35)) };
      }
      return out;
    });
    for (const [v, r] of Object.entries(espejo)) {
      assert.ok(r.normal.izq[0] > r.normal.izq[2] && r.normal.der[2] > r.normal.der[0], v + ': sin espejo, rojo a la izquierda y azul a la derecha: ' + JSON.stringify(r));
      assert.ok(r.espejo.izq[2] > r.espejo.izq[0] && r.espejo.der[0] > r.espejo.der[2], v + ': con espejo, al revés: ' + JSON.stringify(r));
      assert.ok(r.cuarto < 1, v + ': y el cuarto no se espeja: ' + JSON.stringify(r));
    }
    step('espejo en la pantalla, no en el cuarto', espejo);

    // ── 7 · Textura sin corrección de perspectiva y vértices a la rejilla ──
    const tecnica = await page.evaluate(() => {
      const src = CK.scene('roomLit'), out = {};
      for (const v of ['DORMITORIO', 'AZOTEA']) {
        const base = CK.run(src, 540, 960, { variant: v, frames: 4, opts: { giro: 0 } });
        const persp = CK.run(src, 540, 960, { variant: v, frames: 4, opts: { giro: 0, _perspectiva: true } });
        const liso = CK.run(src, 540, 960, { variant: v, frames: 4, opts: { giro: 0, temblor: 0 } });
        out[v] = { afinContraPerspectiva: CK.dif(base, persp), rejillaContraLiso: CK.dif(base, liso) };
      }
      return out;
    });
    for (const [v, r] of Object.entries(tecnica)) {
      assert.ok(r.afinContraPerspectiva > 0.3, v + ': la textura va afín (distinta de la corregida): ' + JSON.stringify(r));
      assert.ok(r.rejillaContraLiso > 0.3, v + ': los vértices saltan a la rejilla: ' + JSON.stringify(r));
    }
    step('textura afín y vértices a la rejilla (diferencias medias en niveles)', tecnica);

    // ── 8 · Sonido: el golpe hace destellar la pantalla; los graves empujan el paseo ──
    const sonido = await page.evaluate(() => {
      const src = CK.scene('roomLit');
      const scr = audio => { const c = CK.run(src, 540, 960, { variant: 'DORMITORIO', frames: 10, start: 90000, opts: { giro: 0, audio } }); const m = CK.media(c, CK.interior(c.st)); return +(0.299 * m[0] + 0.587 * m[1] + 0.114 * m[2]).toFixed(1); };
      const avance = audio => { const c = document.createElement('canvas'); c.width = 270; c.height = 480; const ctx = c.getContext('2d'); renderCuarto(src, 1280, 720, ctx, false, 'OFICINA', { now: 100000, audio }); const p0 = flipCuarto.state().phase; for (let i = 1; i <= 30; i++) renderCuarto(src, 1280, 720, ctx, false, 'OFICINA', { now: 100000 + i * 33.3, audio }); return +(((flipCuarto.state().phase - p0) % 1 + 1) % 1).toFixed(5); };
      return { pantallaQuieta: scr(null), pantallaGolpe: scr({ bass: 0, mid: 0, treble: 0, beat: 1 }), avanceQuieto: avance({ bass: 0, mid: 0, treble: 0, beat: 0 }), avanceGraves: avance({ bass: 1, mid: 0, treble: 0, beat: 0 }), dice: flipCuarto.state().audio };
    });
    assert.ok(sonido.pantallaGolpe > sonido.pantallaQuieta * 1.15, 'el golpe hace destellar la pantalla: ' + JSON.stringify(sonido));
    assert.ok(sonido.avanceGraves > sonido.avanceQuieto * 1.6, 'los graves empujan el paseo: ' + JSON.stringify(sonido));
    step('sonido', sonido);

    // ── 8b · paseo: false: de paseo a plano de pantalla y vuelta, sin saltos; quieta en medio ──
    const quieta = await page.evaluate(([TODAS, SIZES]) => {
      const src = CK.scene('roomLit'), out = {};
      const ang = (a, b) => { const n = v => { const l = Math.hypot(...v); return v.map(x => x / l); }; const d = n(a).reduce((s, x, i) => s + x * n(b)[i], 0); return Math.acos(Math.min(1, d)) * 180 / Math.PI; };
      for (const v of TODAS) for (const [W, H] of SIZES) {
        const c = document.createElement('canvas'); c.width = W; c.height = H;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        let t = 200000 + W, prev = null, salto = { ojo: 0, mira: 0, fov: 0 };
        const paso = paseo => {
          renderCuarto(src, 1280, 720, ctx, false, v, { now: t, paseo }); t += 33.333;
          const st = flipCuarto.state(), dir = st.look.map((x, i) => x - st.eye[i]);
          if (prev) { salto.ojo = Math.max(salto.ojo, Math.hypot(...st.eye.map((x, i) => x - prev.eye[i]))); salto.mira = Math.max(salto.mira, ang(dir, prev.dir)); salto.fov = Math.max(salto.fov, Math.abs(st.fov - prev.fov)); }
          prev = { eye: st.eye, dir, fov: st.fov };
          return st;
        };
        for (let i = 0; i < 15; i++) paso(true);
        const andando = flipCuarto.state().eye;
        for (let i = 0; i < 40; i++) paso(false);                    // la transición dura ≤ 1 s (30 cuadros)
        const a = paso(false), A = document.createElement('canvas'); A.width = W; A.height = H; A.getContext('2d').drawImage(c, 0, 0);
        for (let i = 0; i < 30; i++) paso(false);                    // un segundo después
        const b = paso(false), Bc = document.createElement('canvas'); Bc.width = W; Bc.height = H; Bc.getContext('2d').drawImage(c, 0, 0);
        const entrada = { ...salto };
        salto = { ojo: 0, mira: 0, fov: 0 };
        for (let i = 0; i < 45; i++) paso(true);                     // de vuelta al paseo
        const vuelta = flipCuarto.state();
        const q = a.pantalla.quad || [];
        out[v + ' ' + W + '×' + H] = {
          quieta: a.eye.join() === b.eye.join() && a.look.join() === b.look.join() && a.fov === b.fov, difUnSegundo: CK.dif(A, Bc),
          esquinasDentro: q.length === 4 && q.every(([x, y]) => x >= 0 && x <= W && y >= 0 && y <= H), ancho: a.pantalla.visible ? +(a.pantalla.rect[2] / W).toFixed(3) : 0,
          entrada: { ojo: +entrada.ojo.toFixed(3), mira: +entrada.mira.toFixed(2), fov: +entrada.fov.toFixed(2) }, salida: { ojo: +salto.ojo.toFixed(3), mira: +salto.mira.toFixed(2), fov: +salto.fov.toFixed(2) },
          sigue: v === 'AUTOCINEMA' ? true : Math.hypot(...vuelta.eye.map((x, i) => x - a.eye[i])) > 0.02 || Math.hypot(...andando.map((x, i) => x - a.eye[i])) < 0.02, postura: a.persona && a.persona.postura,
        };
      }
      return out;
    }, [TODAS, SIZES]);
    for (const [k, r] of Object.entries(quieta)) {
      const vertical = k.endsWith('540×960');
      assert.ok(r.quieta, k + ': con paseo: false la cámara se queda quieta: ' + JSON.stringify(r));
      assert.ok(r.esquinasDentro && r.ancho >= (vertical ? 0.45 : 0.35), k + ': la pantalla entera y grande en el plano de pantalla: ' + JSON.stringify(r));
      for (const [n, s] of [['entrada', r.entrada], ['salida', r.salida]]) assert.ok(s.ojo < 0.35 && s.mira < 9 && s.fov < 6, k + ': sin salto en la ' + n + ' (máximo por cuadro): ' + JSON.stringify(r));
      assert.ok(r.sigue, k + ': al volver, retoma el paseo: ' + JSON.stringify(r));
      if (k.startsWith('AUTOCINEMA')) assert.equal(r.postura, 'acostada', k + ': quieta, la persona está acostada viendo la película');
    }
    step('paseo: false (plano de pantalla quieto, sin saltos al ir y al volver; saltos = lo más que cambia en un cuadro)', quieta);

    // ── 8c · ESCAPARATE: seis teles o más con la imagen, cada una con su retraso ──
    const muro = await page.evaluate(() => {
      const rojo = CK.scene('rojo'), azul = CK.scene('azul'), W = 540, H = 960, c = document.createElement('canvas'); c.width = W; c.height = H;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      for (let i = 0; i < 14; i++) renderCuarto(rojo, 1280, 720, ctx, false, 'ESCAPARATE', { now: 300000 + i * 33.3, paseo: false });
      const cuenta = () => { const st = flipCuarto.state(); let rojas = 0, azules = 0; st.pantallas.forEach(p => { if (!p.visible || p.entera < 0.95) return; const [x, y, w, h] = p.rect, m = CK.media(c, [Math.round(x + w * 0.3), Math.round(y + h * 0.3), Math.max(1, Math.round(w * 0.4)), Math.max(1, Math.round(h * 0.4))]); if (m[0] > 1.5 * m[2] && m[0] > 80) rojas++; else if (m[2] > 1.4 * m[0] && m[2] > 80) azules++; }); return { teles: st.pantallas.length, vistas: st.pantallas.filter(p => p.visible).length, rojas, azules }; };
      const antes = cuenta(), mayor = +(Math.max(...flipCuarto.state().pantallas.map(p => p.visible ? p.rect[2] : 0)) / W).toFixed(3);
      renderCuarto(azul, 1280, 720, ctx, false, 'ESCAPARATE', { now: 300000 + 14 * 33.3, paseo: false });
      return { conRojo: antes, alPasarAAzul: cuenta(), teleMayor: mayor };
    });
    assert.ok(muro.conRojo.rojas >= 6, 'ESCAPARATE: seis teles o más enseñan la imagen: ' + JSON.stringify(muro));
    assert.ok(muro.alPasarAAzul.azules >= 1 && muro.alPasarAAzul.rojas >= 1, 'y van desfasadas (al cambiar la imagen, unas ya cambiaron y otras no): ' + JSON.stringify(muro));
    assert.ok(muro.teleMayor >= 0.25, 'ESCAPARATE: la tele más grande ≥ 25 % del ancho en el plano de pantalla: ' + JSON.stringify(muro));
    step('ESCAPARATE: muro de teles con la imagen y desfase', muro);

    // TAQUERÍA en 4:3: la tele conserva la señal a lo largo de un paseo entero.
    const tacos = await page.evaluate(() => {
      const width = 512, height = 384, variant = 'TAQUERIA', giro = 0.35;
      const ciclo = flipCuarto.cycle(giro, variant);
      const start = Math.ceil(600000 / ciclo) * ciclo;
      const source = CK.scene('azul'), output = document.createElement('canvas');
      output.width = width; output.height = height;
      const ctx = output.getContext('2d', { willReadFrequently: true });
      return Array.from({ length: 40 }, (_, i) => {
        renderCuarto(source, source.width, source.height, ctx, false, variant,
          { now: start + i * ciclo / 40, giro, paseo: true });
        const { phase, pantalla } = flipCuarto.state();
        if (!pantalla.rect) return { phase, pantalla };
        const [x, y, w, h] = pantalla.rect;
        const rgb = CK.media(output, [Math.round(x + 0.4 * w), Math.round(y + 0.4 * h), Math.round(0.2 * w), Math.round(0.2 * h)]);
        return { phase, pantalla, rgb };
      });
    });
    const obscured = tacos.filter(({ pantalla, rgb }) => !pantalla.visible || pantalla.entera < 0.99
      || pantalla.rect[2] < 30 || !rgb || rgb[2] <= Math.max(rgb[0], rgb[1]) * 1.25 || rgb[2] < 110);
    assert.deepEqual(obscured, [], 'TAQUERÍA 4:3 · la tele entra entera y enseña la cámara en todos los planos');
    step('TAQUERÍA 4:3 · la tele conserva la señal durante todo el paseo', { fases: tacos.length,
      anchoMinimo: Math.min(...tacos.map(s => s.pantalla.rect[2])) });

    // ── 8d · AUTOCINEMA: cámara fija; la persona llega, se sube y se acuesta ──
    let cine = await page.evaluate(() => {
      const src = CK.scene('roomLit'), C = flipCuarto.cycle(0.35, 'AUTOCINEMA'), out = [], t0 = Math.ceil(400000 / C) * C;
      let ref = null;
      for (const f of [0.3, 0.45, 0.56, 0.6, 0.63, 0.66, 0.69, 0.72, 0.88, 0.895, 0.91, 0.93, 0.945, 0.965, 0.98, 0.995]) {
        const c = CK.run(src, 540, 960, { variant: 'AUTOCINEMA', frames: 2, start: t0 + f * C, opts: { giro: 0.35 } });
        const p = c.st.persona;
        // fondo: el tercio de arriba del cuadro (cielo y lo alto de la pantalla), lejos de la persona
        const fondo = document.createElement('canvas'); fondo.width = 540; fondo.height = 300; fondo.getContext('2d').drawImage(c, 0, 0, 540, 300, 0, 0, 540, 300);
        if (!ref) ref = fondo;
        out.push({ fase: f, ojo: c.st.eye.join(), postura: p && p.postura, alto: p ? p.alto : 0, fondo: CK.dif(ref, fondo) });
      }
      // acostada (plano quieto), en 9:16, 3:4, 4:3 y 16:9: hacia dónde mira, qué tanto de la pantalla tapan
      // ella y el auto (con la cámara toda roja: dentro del cuadrilátero de la pantalla, encogido 4 %,
      // lo que no es rojo de pantalla), y la pantalla entera y grande
      const tam = {}, rojo = CK.scene('rojo');
      for (const [W, H] of [[540, 960], [480, 640], [640, 480], [1024, 576]]) {
        const r = CK.run(rojo, W, H, { variant: 'AUTOCINEMA', frames: 20, start: 900000, opts: { paseo: false } }), q = r.st.pantalla.quad, d = CK.px(r);
        const cx = q.reduce((a, p) => a + p[0], 0) / 4, cy = q.reduce((a, p) => a + p[1], 0) / 4, qq = q.map(([x, y]) => [cx + (x - cx) * 0.96, cy + (y - cy) * 0.96]);
        const dentro = (x, y) => { let sg = 0; for (let k = 0; k < 4; k++) { const [ax, ay] = qq[k], [bx, by] = qq[(k + 1) % 4], cr = (bx - ax) * (y - ay) - (by - ay) * (x - ax); if (cr) { if (!sg) sg = Math.sign(cr); else if (Math.sign(cr) !== sg) return false; } } return true; };
        let n = 0, tapa = 0;
        for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) { if (!dentro(x + 0.5, y + 0.5)) continue; n++; const i = (y * W + x) * 4; if (!(d[i] > 80 && d[i] > 1.8 * d[i + 1] && d[i] > 1.8 * d[i + 2])) tapa++; }
        const c = CK.run(src, W, H, { variant: 'AUTOCINEMA', frames: 12, start: 910000, opts: { paseo: false } }), p = c.st.persona;
        tam[W + '×' + H] = { postura: p && p.postura, mira: p && p.mira, haciaPantalla: p && p.haciaPantalla, tapado: +(tapa / Math.max(1, n)).toFixed(3), pantallaEntera: q.every(([x, y]) => x >= 0 && x <= W && y >= 0 && y <= H), pantallaAncho: +(c.st.pantalla.rect[2] / W).toFixed(3), personaAncho: p ? +(p.ancho / W).toFixed(3) : 0 };
      }
      return { out, tam };
    });
    for (const [k, t] of Object.entries(cine.tam)) {
      const vertical = +k.split('×')[0] < +k.split('×')[1];
      assert.ok(t.postura === 'acostada' && t.haciaPantalla >= 0.95, 'AUTOCINEMA ' + k + ': acostada, mira hacia la pantalla (coseno en planta ≥ 0,95): ' + JSON.stringify(t));
      assert.ok(t.tapado <= 0.02, 'AUTOCINEMA ' + k + ': ni ella ni el auto tapan la pantalla (≤ 2 %): ' + JSON.stringify(t));
      assert.ok(t.pantallaEntera && t.pantallaAncho >= (vertical ? 0.45 : 0.35), 'AUTOCINEMA ' + k + ': la pantalla entera y grande: ' + JSON.stringify(t));
      // (≥ 20 % en vertical: ya no puede encimarse en la pantalla, así que el cuadro la lleva al lado, entera)
      assert.ok(t.personaAncho >= (vertical ? 0.2 : 0.15), 'AUTOCINEMA ' + k + ': la persona es la protagonista (≥ 20 % del ancho en vertical, ≥ 15 % en horizontal): ' + JSON.stringify(t));
    }
    const tam = cine.tam;
    cine = cine.out;
    const ojos = new Set(cine.map(x => x.ojo)), acostada = cine.filter(x => x.postura === 'acostada').map(x => x.alto), dePie = cine.filter(x => ['caminando', 'se va', 'se baja', 'deja el café', 'se voltea'].includes(x.postura)).map(x => x.alto);
    assert.equal(ojos.size, 1, 'AUTOCINEMA: la cámara no se mueve: ' + JSON.stringify(cine));
    assert.ok(cine.every(x => x.fondo < 3), 'AUTOCINEMA: el fondo no cambia: ' + JSON.stringify(cine.map(x => x.fondo)));
    assert.ok(acostada.length && dePie.length && Math.max(...dePie) > 1.4 * Math.max(...acostada), 'AUTOCINEMA: la persona pasa de estar de pie (alta) a acostada (baja): ' + JSON.stringify(cine));
    assert.ok(['caminando', 'deja el café', 'se sube', 'se recuesta', 'toma el café', 'acostada'].every(p => cine.some(x => x.postura === p)), 'AUTOCINEMA: llega caminando, deja el café, se sube, se recuesta, toma el café y se queda acostada: ' + JSON.stringify(cine.map(x => x.postura)));
    step('AUTOCINEMA: cámara fija, la persona llega y se acuesta (alto de su silueta en px); acostada: protagonista, mira a la pantalla y la deja ver', { fases: cine.map(({ fase, postura, alto, fondo }) => ({ fase, postura, alto, fondo })), acostada: tam });

    // ── 8e · TORRE: proporciones de la foto (losa ancha y maciza; pantalla ~3/4 del frente) ──
    // (igual con fuente apaisada que vertical: la pantalla no cambia de forma)
    const torre = await page.evaluate(() => {
      const apaisada = CK.scene('roomLit'), vertical = CK.scene('retrato', 720, 1280), out = {};
      for (const [src, fk] of [[apaisada, 'apaisada'], [vertical, 'vertical']]) for (const [W, H, opts, tag] of [[540, 960, { paseo: false }, 'pantalla 540×960'], [1024, 576, { paseo: false }, 'pantalla 1024×576'], [540, 960, { giro: 0 }, 'presentación 540×960']]) {
        const c = CK.run(src, W, H, { variant: 'TORRE', frames: 3, start: 700000 + W, opts });
        const f = c.st.medidas.frente, p = c.st.pantalla, q = f.quad, yMid = p.rect[1] + p.rect[3] / 2, xAt = (a, b) => a[0] + (b[0] - a[0]) * (yMid - a[1]) / (b[1] - a[1]);
        out[fk + ' · ' + tag] = { anchoSobreAlto: +(f.rect[2] / f.rect[3]).toFixed(2), pantallaSobreFrente: +(p.rect[2] / (xAt(q[1], q[2]) - xAt(q[0], q[3]))).toFixed(2), altoSobreFrente: +(p.rect[3] / (f.quad[3] && f.quad[0] ? Math.abs(f.quad[0][1] - f.quad[3][1]) : f.rect[3])).toFixed(2) };
      }
      return out;
    });
    // (el ancho/alto se compara en vertical, como la foto; en horizontal el pie de la torre queda fuera del cuadro)
    for (const [k, r] of Object.entries(torre)) {
      const losa = k.includes('1024') || (r.anchoSobreAlto >= 0.7 && r.anchoSobreAlto <= 1.0);
      assert.ok(losa && r.pantallaSobreFrente >= 0.65 && r.pantallaSobreFrente <= 0.85, 'TORRE ' + k + ': losa ancha (frente visible ancho/alto 0,7–1,0; en la foto ≈ 0,85) y pantalla apaisada ~3/4 del frente (en la foto ≈ 0,73): ' + JSON.stringify(r));
    }
    step('TORRE: proporciones (foto: ancho/alto del frente visible ≈ 0,85; pantalla apaisada/frente ≈ 0,73), con fuente apaisada y vertical', torre);

    // ── 8f · Imagen completa en la pantalla apaisada de TORRE y AUTOCINEMA, con fuente vertical (teléfono) y apaisada ──
    const completa = await page.evaluate(() => {
      // una fuente con marco rojo y cuatro esquinas de colores distintos (para ver si algo se pierde)
      // (el marco y las esquinas van en el CUADRO elegido: el recorte centrado de la fuente a la proporción «a» de la salida)
      const marcada = (W0, H0, a) => { const c = document.createElement('canvas'); c.width = W0; c.height = H0; const g = c.getContext('2d'); FlipScenes.draw(g, W0, H0, 'portrait', 0);
        const w = W0 / H0 > a ? Math.round(H0 * a) : W0, h = W0 / H0 > a ? H0 : Math.round(W0 / a), x0 = Math.round((W0 - w) / 2), y0 = Math.round((H0 - h) / 2);
        g.strokeStyle = '#ff2a2a'; g.lineWidth = Math.round(Math.min(w, h) * 0.03); g.strokeRect(x0 + g.lineWidth / 2, y0 + g.lineWidth / 2, w - g.lineWidth, h - g.lineWidth);
        const m = Math.round(Math.min(w, h) * 0.14); [['#ffe600', 0, 0], ['#00e0ff', w - m, 0], ['#39ff14', 0, h - m], ['#ff00d0', w - m, h - m]].forEach(([col, x, y]) => { g.fillStyle = col; g.fillRect(x0 + x, y0 + y, m, m); }); return c; };
      const lisa = (w, h, col) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); if (col) { g.fillStyle = col; g.fillRect(0, 0, w, h); } else FlipScenes.draw(g, w, h, 'portrait', 0); return c; };
      const dentroDe = (q, f) => { const cx = q.reduce((a, p) => a + p[0], 0) / 4, cy = q.reduce((a, p) => a + p[1], 0) / 4, qq = q.map(([x, y]) => [cx + (x - cx) * f, cy + (y - cy) * f]); return (x, y) => { let sg = 0; for (let k = 0; k < 4; k++) { const [ax, ay] = qq[k], [bx, by] = qq[(k + 1) % 4], cr = (bx - ax) * (y - ay) - (by - ay) * (x - ax); if (cr) { if (!sg) sg = Math.sign(cr); else if (Math.sign(cr) !== sg) return false; } } return true; }; };
      const out = {};
      for (const v of ['TORRE', 'AUTOCINEMA']) for (const [fk, fw, fh] of [['vertical', 720, 1280], ['apaisada', 1280, 720]]) {
        const R = lisa(fw, fh, '#e8241c'), P = lisa(fw, fh);
        for (const [W, H] of [[540, 960], [480, 640], [640, 480], [1024, 576]]) {
          const M = marcada(fw, fh, Math.max(fw / fh, W / H));
          const a = CK.run(M, W, H, { variant: v, frames: 16, start: 800000 + W, opts: { paseo: false } }), q = a.st.pantalla.quad, d = CK.px(a), ins = dentroDe(q, 1.02);
          const esq = { amarillo: 0, cian: 0, verde: 0, magenta: 0 }; let xa = 1e9, xc = -1e9;
          for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { if (!ins(x + 0.5, y + 0.5)) continue; const i = (y * W + x) * 4, r = d[i], g = d[i + 1], b = d[i + 2];
            if (r > 150 && g > 130 && b < 100) { esq.amarillo++; if (x < xa) xa = x; } else if (g > 120 && b > 140 && r < 110) { esq.cian++; if (x > xc) xc = x; } else if (g > 140 && r < 120 && b < 100) esq.verde++; else if (r > 140 && b > 120 && g < 100) esq.magenta++; }
          const rr = CK.run(R, W, H, { variant: v, frames: 16, start: 810000 + W, opts: { paseo: false } }), d2 = CK.px(rr), in2 = dentroDe(rr.st.pantalla.quad, 0.96);
          let n = 0, tapa = 0; for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) { if (!in2(x + 0.5, y + 0.5)) continue; n++; const i = (y * W + x) * 4; if (!(d2[i] > 80 && d2[i] > 1.8 * d2[i + 1] && d2[i] > 1.8 * d2[i + 2])) tapa++; }
          const pp = CK.run(P, W, H, { variant: v, frames: 16, start: 820000 + W, opts: { paseo: false } }), d3 = CK.px(pp), in3 = dentroDe(pp.st.pantalla.quad, 0.9), L = [];
          for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) { if (!in3(x + 0.5, y + 0.5)) continue; const i = (y * W + x) * 4; L.push((0.299 * d3[i] + 0.587 * d3[i + 1] + 0.114 * d3[i + 2]) / 255); }
          L.sort((x, y) => x - y);
          const r = pp.st.pantalla.rect, per = pp.st.persona;
          out[v + ' · fuente ' + fk + ' · ' + W + '×' + H] = { esquinas: esq, pelicula: +((xc - xa) / a.st.pantalla.rect[2]).toFixed(2), debida: +Math.min(1, Math.max(fw / fh, W / H) / (16 / 9)).toFixed(2), entera: q.every(([x, y]) => x >= 0 && x <= W && y >= 0 && y <= H), ancho: +(r[2] / W).toFixed(3), negro: +(L.filter(l => l < 0.06).length / Math.max(1, L.length)).toFixed(3), proporcion: +pp.st.pantalla.rect.length && +(Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) / Math.hypot(q[3][0] - q[0][0], q[3][1] - q[0][1])).toFixed(2), tapado: +(tapa / Math.max(1, n)).toFixed(3), medianaLuz: +L[L.length >> 1].toFixed(3), persona: per && { ancho: +(per.ancho / W).toFixed(3), haciaPantalla: per.haciaPantalla } };
        }
        // en el paseo (TORRE lo tiene; el autocinema es de cámara fija): ¿cuántas veces entra entera?
        if (v === 'TORRE') for (const [W, H] of [[540, 960], [1024, 576]]) {
          const c = document.createElement('canvas'); c.width = W; c.height = H; const ctx = c.getContext('2d'), C = flipCuarto.cycle(0.35, v), M = marcada(fw, fh, Math.max(fw / fh, W / H)); let ok = 0;
          for (let k = 0; k < 24; k++) { for (let j = 0; j < 2; j++) renderCuarto(M, fw, fh, ctx, false, v, { now: 900000 + k * C / 24 + j * 33.3, giro: 0.35 }); const q = flipCuarto.state().pantalla.quad; if (q && q.every(([x, y]) => x >= 0 && x <= W && y >= 0 && y <= H)) ok++; }
          out[v + ' · fuente ' + fk + ' · paseo ' + W + '×' + H] = { enteraEnElPaseo: +(ok / 24).toFixed(2) };
        }
      }
      // la escena no se rehace al cambiar la proporción de la fuente (la pantalla es la misma)
      const V = lisa(720, 1280), Hz = lisa(1280, 720), c = document.createElement('canvas'); c.width = 270; c.height = 480; const ctx = c.getContext('2d');
      const paso = (src, n) => { for (let i = 0; i < n; i++) renderCuarto(src, src.width, src.height, ctx, false, 'AUTOCINEMA', { now: 950000 + i * 33.3, paseo: false }); return flipCuarto.state(); };
      const s0 = paso(V, 3), s1 = paso(V, 30), s2 = paso(Hz, 3), s3 = paso(V, 3);
      out.rehacer = { construidasAlEstarQuieta: s1.construidas - s0.construidas, alCambiarAApaisada: s2.construidas - s1.construidas, alVolverAVertical: s3.construidas - s2.construidas, vbosAntes: s1.vbos, vbosDespues: s3.vbos };
      return out;
    });
    for (const [k, r] of Object.entries(completa)) {
      if (k === 'rehacer') continue;
      if ('enteraEnElPaseo' in r) { assert.ok(r.enteraEnElPaseo >= 0.8, k + ': la pantalla entra entera en la mayor parte del paseo: ' + JSON.stringify(r)); continue; }
      assert.ok(Object.values(r.esquinas).every(n => n >= 20), k + ': las cuatro esquinas del cuadro elegido se ven dentro de la pantalla (nada de él se recorta): ' + JSON.stringify(r));
      assert.ok(Math.abs(r.pelicula - r.debida) <= 0.1, k + ': la película tiene la proporción del cuadro elegido (ancho de la película sobre el de la pantalla): ' + JSON.stringify(r));
      assert.ok(r.proporcion >= 1.3, k + ': la pantalla es apaisada (ancho/alto ≥ 1,3), venga como venga la fuente: ' + JSON.stringify(r));
      assert.ok(r.entera && r.ancho >= 0.35, k + ': la pantalla entra entera y grande (≥ 35 % del ancho del cuadro): ' + JSON.stringify(r));
      assert.ok(r.negro <= 0.02, k + ': lo que sobra de pantalla va lleno, sin franjas negras (≤ 2 % de puntos negros): ' + JSON.stringify(r));
      assert.ok(r.tapado <= 0.02, k + ': nada tapa la pantalla (≤ 2 %): ' + JSON.stringify(r));
      assert.ok(r.medianaLuz < 0.85, k + ': la cara no se quema (mediana de la luz dentro de la pantalla < 0,85): ' + JSON.stringify(r));
      if (k.startsWith('AUTOCINEMA')) assert.ok(r.persona && r.persona.haciaPantalla >= 0.95 && r.persona.ancho >= 0.15, k + ': la persona, protagonista (≥ 15 % del ancho), mira a la pantalla: ' + JSON.stringify(r));
    }
    const rh = completa.rehacer;
    assert.ok(rh.construidasAlEstarQuieta === 0 && rh.alCambiarAApaisada === 0 && rh.alVolverAVertical === 0 && rh.vbosDespues <= rh.vbosAntes, 'la escena no se rehace al cambiar de fuente ni deja búferes de más: ' + JSON.stringify(rh));
    step('imagen completa en pantalla apaisada (TORRE y AUTOCINEMA; fuente vertical y apaisada × 9:16, 3:4, 4:3, 16:9)', completa);

    // ── 9 · Costo por cuadro, soltar y rehacer, pérdida de la gráfica ──
    const costo = await page.evaluate(async () => {
      const ms = {};
      for (const v of flipCuarto.VARIANTES) for (const [W, H] of [[540, 960], [1024, 576]]) {
        const src = CK.scene('roomLit'), c = document.createElement('canvas'); c.width = W; c.height = H;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        for (let i = 0; i < 5; i++) renderCuarto(src, 1280, 720, ctx, false, v, { now: 110000 + i * 33.3 });
        ctx.getImageData(0, 0, 1, 1);
        const t0 = performance.now();
        for (let i = 0; i < 40; i++) renderCuarto(src, 1280, 720, ctx, false, v, { now: 111000 + i * 33.3 });
        ctx.getImageData(0, 0, 1, 1);
        ms[v + ' ' + W + '×' + H] = +((performance.now() - t0) / 40).toFixed(2);
      }
      const src = CK.scene('roomLit'), ctx = document.createElement('canvas').getContext('2d');
      const before = flipCuarto.state().gl;
      flipCuarto.release();
      const released = flipCuarto.state().gl;
      const again = renderCuarto(src, 1280, 720, ctx, false, 'DORMITORIO', { now: 120000 });
      const lost0 = flipCuarto.state().lost;
      const perdio = flipCuarto._perder();
      await new Promise(r => setTimeout(r, 60));
      const c = CK.run(src, 540, 960, { variant: 'DORMITORIO', frames: 12, start: 121000, opts: { giro: 0 } });
      return { msPorCuadro: ms, suelta: [before, released, again, flipCuarto.state().gl], perdida: { provocada: perdio, antes: lost0, despues: flipCuarto.state().lost, repinta: c.ok, luz: CK.luz(c) } };
    });
    assert.deepEqual(costo.suelta, [true, false, true, true], 'la gráfica se suelta y se rehace al volver a pintar');
    assert.ok(costo.perdida.provocada && costo.perdida.despues === costo.perdida.antes + 1 && costo.perdida.repinta && costo.perdida.luz.p99 > 0.7, 'tras perder la gráfica, se rehace y vuelve a pintar: ' + JSON.stringify(costo.perdida));
    assert.ok(Object.values(costo.msPorCuadro).every(ms => ms < 60), 'costo por cuadro razonable: ' + JSON.stringify(costo.msPorCuadro));
    step('costo por cuadro (ms, con el volcado al lienzo), soltar y rehacer, pérdida de la gráfica', costo);

    // ── 10 · Hojas de contacto (con --shots) ──
    if (shots) {
      const hojas = await page.evaluate(([VARS]) => {
        const src = CK.scene('roomLit'), moments = [0, 0.22, 0.47, 0.72], out = {};
        for (const [W, H, tag, s] of [[540, 960, 'vertical', 0.5], [1024, 576, 'horizontal', 0.5]]) {
          const cw = Math.round(W * s), chh = Math.round(H * s), sheet = document.createElement('canvas');
          sheet.width = cw * moments.length; sheet.height = chh * VARS.length;
          const g = sheet.getContext('2d'); g.imageSmoothingEnabled = false;
          VARS.forEach((v, row) => moments.forEach((f, col) => g.drawImage(CK.run(src, W, H, { variant: v, frames: 12, start: 200000 + f * flipCuarto.cycle(), opts: { giro: 0.35 } }), col * cw, row * chh, cw, chh)));
          out[tag] = sheet.toDataURL('image/png');
        }
        // cada escena en su plano de presentación, a tamaño real
        for (const v of VARS) out['plano-' + v] = CK.run(src, 540, 960, { variant: v, opts: { giro: 0 } }).toDataURL('image/png');
        // la luz de la pantalla tiñe el cuarto: rojo, verde, azul
        const tin = document.createElement('canvas'); tin.width = 270 * 3; tin.height = 480 * VARS.length;
        const tg = tin.getContext('2d'); tg.imageSmoothingEnabled = false;
        const colores = ['#e8241c', '#22c040', '#2048ee'];
        VARS.forEach((v, row) => colores.forEach((col, k) => { const s2 = document.createElement('canvas'); s2.width = 1280; s2.height = 720; const g2 = s2.getContext('2d'); g2.fillStyle = col; g2.fillRect(0, 0, 1280, 720); tg.drawImage(CK.run(s2, 540, 960, { variant: v, frames: 14, opts: { giro: 0 } }), k * 270, row * 480, 270, 480); }));
        out.tinte = tin.toDataURL('image/png');
        return out;
      }, [VARS]);
      saveDataUrl(path.join(shots, 'cuarto-vertical.png'), hojas.vertical);
      saveDataUrl(path.join(shots, 'cuarto-horizontal.png'), hojas.horizontal);
      saveDataUrl(path.join(shots, 'cuarto-tinte-rojo-verde-azul.png'), hojas.tinte);
      for (const v of VARS) saveDataUrl(path.join(shots, 'plano-' + v + '.png'), hojas['plano-' + v]);
      // Referencia al lado de lo nuestro: recortes de las hojas de referencia (solo evidencia, no van al repo).
      const refDir = process.env.FLIP_REF_DIR || '';   // carpeta con las hojas de referencia (fuera del repositorio); sin ella no se arma la comparación
      if (fs.existsSync(path.join(refDir, 'efectos-hoja-2.jpg'))) {
        const b64 = f => fs.readFileSync(path.join(refDir, f)).toString('base64');
        const vs = await page.evaluate(async ([h2, h3]) => {
          const load = async b => createImageBitmap(new Blob([Uint8Array.from(atob(b), c => c.charCodeAt(0))], { type: 'image/jpeg' }));
          const H2 = await load(h2), H3 = await load(h3), k = 2240 / 2043;
          const refs = [[H3, 0, 62, 408, 826], [H3, 1226, 62, 1634, 826], [H2, 1226, 970, 1634, 1736], [H2, 0, 970, 408, 1736], [H3, 409, 972, 817, 1736]];
          const src = CK.scene('roomLit'), cyc = flipCuarto.cycle();
          const mine = [['DORMITORIO', 0], ['DORMITORIO', 0.6], ['OFICINA', 0], ['AZOTEA', 0], ['OFICINA', 0.8]];
          const cw = 300, chh = 540, sheet = document.createElement('canvas'); sheet.width = cw * refs.length; sheet.height = chh * 2;
          const g = sheet.getContext('2d');
          refs.forEach(([img, x0, y0, x1, y1], i) => { g.imageSmoothingEnabled = true; g.drawImage(img, x0 * k, y0 * k, (x1 - x0) * k, (y1 - y0) * k, i * cw, 0, cw, chh); });
          g.imageSmoothingEnabled = false;
          mine.forEach(([v, f], i) => g.drawImage(CK.run(src, 540, 960, { variant: v, frames: 12, start: 300000 + f * cyc, opts: { giro: f ? 0.35 : 0 } }), i * cw, chh, cw, chh));
          return sheet.toDataURL('image/png');
        }, [b64('efectos-hoja-2.jpg'), b64('efectos-hoja-3.jpg')]);
        saveDataUrl(path.join(shots, 'referencia-vs-cuarto.png'), vs);
      }
      // Las escenas nuevas en cuatro momentos (vertical y horizontal) y los ocho planos de pantalla.
      const nuevas = await page.evaluate(([NUEVAS, TODAS]) => {
        const src = CK.scene('roomLit'), moments = [0.05, 0.3, 0.55, 0.8], out = {};
        for (const [W, H, tag] of [[540, 960, 'vertical'], [1024, 576, 'horizontal']]) {
          const cw = W / 2, chh = H / 2, sheet = document.createElement('canvas'); sheet.width = cw * moments.length; sheet.height = chh * NUEVAS.length;
          const g = sheet.getContext('2d'); g.imageSmoothingEnabled = false;
          // (en el autocinema, cuatro momentos de la persona: acostada, se baja, se sube, toma el café)
          NUEVAS.forEach((v, row) => { const C = flipCuarto.cycle(0.35, v), t0 = Math.ceil(600000 / C) * C; (v === 'AUTOCINEMA' ? [0.3, 0.69, 0.93, 0.985] : moments).forEach((f, col) => g.drawImage(CK.run(src, W, H, { variant: v, frames: 12, start: t0 + f * C, opts: { giro: 0.35 } }), col * cw, row * chh, cw, chh)); });
          out[tag] = sheet.toDataURL('image/png');
        }
        const pv = document.createElement('canvas'); pv.width = 270 * 4; pv.height = 480 * 2; const gv = pv.getContext('2d'); gv.imageSmoothingEnabled = false;
        const ph = document.createElement('canvas'); ph.width = 512 * 4; ph.height = 288 * 2; const gh = ph.getContext('2d'); gh.imageSmoothingEnabled = false;
        TODAS.forEach((v, i) => { gv.drawImage(CK.run(src, 540, 960, { variant: v, frames: 14, start: 700000, opts: { paseo: false } }), (i % 4) * 270, Math.floor(i / 4) * 480, 270, 480); gh.drawImage(CK.run(src, 1024, 576, { variant: v, frames: 14, start: 710000, opts: { paseo: false } }), (i % 4) * 512, Math.floor(i / 4) * 288, 512, 288); });
        out.planosV = pv.toDataURL('image/png'); out.planosH = ph.toDataURL('image/png');
        out.torre = CK.run(src, 540, 960, { variant: 'TORRE', frames: 14, start: 720000, opts: { paseo: false } }).toDataURL('image/png');
        return out;
      }, [NUEVAS, TODAS]);
      saveDataUrl(path.join(shots, 'nuevas-vertical.png'), nuevas.vertical);
      saveDataUrl(path.join(shots, 'nuevas-horizontal.png'), nuevas.horizontal);
      saveDataUrl(path.join(shots, 'planos-de-pantalla-vertical.png'), nuevas.planosV);
      saveDataUrl(path.join(shots, 'planos-de-pantalla-horizontal.png'), nuevas.planosH);
      // la foto de la torre que mandó el dueño, al lado de nuestro plano de pantalla de TORRE
      if (fs.existsSync(path.join(refDir, 'ref-torre-de-noche.jpg'))) {
        const vs = await page.evaluate(async ([foto, nuestra]) => {
          const load = async (b, type) => createImageBitmap(new Blob([Uint8Array.from(atob(b), c => c.charCodeAt(0))], { type }));
          const F = await load(foto, 'image/jpeg'), N = await load(nuestra, 'image/png'), H = 960, wf = Math.round(F.width * H / F.height);
          const c = document.createElement('canvas'); c.width = wf + 540; c.height = H; const g = c.getContext('2d');
          g.drawImage(F, 0, 0, wf, H); g.drawImage(N, wf, 0, 540, H);
          return c.toDataURL('image/png');
        }, [fs.readFileSync(path.join(refDir, 'ref-torre-de-noche.jpg')).toString('base64'), nuevas.torre.slice(nuevas.torre.indexOf(',') + 1)]);
        saveDataUrl(path.join(shots, 'torre-foto-vs-plano.png'), vs);
      }
      // Un trozo del paseo de cada escena en video (si hay ffmpeg), y el autocinema: la persona llega y se acuesta.
      try {
        const clip = async (nombre, v, n, start, opts) => {
          const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuarto-clip-'));
          for (let k = 0; k < n; k += 30) {
            const frames = await page.evaluate(([v, k, n, start, opts]) => { const src = CK.scene('roomLit'), c = document.createElement('canvas'); c.width = 540; c.height = 960; const ctx = c.getContext('2d'); const out = []; for (let i = k; i < Math.min(n, k + 30); i++) { renderCuarto(src, 1280, 720, ctx, false, v, { now: start + i * 33.333, ...opts }); out.push(c.toDataURL('image/png')); } return out; }, [v, k, n, start, opts]);
            frames.forEach((u, i) => saveDataUrl(path.join(dir, 'f_' + String(k + i).padStart(4, '0') + '.png'), u));
          }
          encodeClip(dir, path.join(shots, nombre + '.mp4'), 30);
        };
        // (con giro 0,7 el ciclo dura 30 s: del 0,80 al 1,05 es cuando llega, deja el café, se sube,
        // se recuesta, toma el café y fuma)
        const C7 = await page.evaluate(() => flipCuarto.cycle(0.7, 'AUTOCINEMA'));
        await clip('autocinema-llega-y-se-acuesta', 'AUTOCINEMA', 225, Math.ceil(1e6 / C7) * C7 + 0.8 * C7, { giro: 0.7 });
        for (const v of NUEVAS.filter(x => x !== 'AUTOCINEMA')) await clip('paseo-' + v, v, 90, 800000, { giro: 0.6 });
      } catch (error) { console.log('· (sin video de las nuevas: ' + String(error && error.message || error).split('\n')[0] + ')'); }
      // Un trozo del paseo en video, para ver el temblor de vértices y texturas (si hay ffmpeg).
      try {
        for (const v of VARS) {
          const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cuarto-clip-'));
          for (let k = 0; k < 120; k += 30) {
            const frames = await page.evaluate(([v, k]) => { const src = CK.scene('roomLit'), c = document.createElement('canvas'); c.width = 540; c.height = 960; const ctx = c.getContext('2d'); const out = []; for (let i = k; i < k + 30; i++) { renderCuarto(src, 1280, 720, ctx, false, v, { now: 400000 + i * 33.333, giro: 0.6 }); out.push(c.toDataURL('image/png')); } return out; }, [v, k]);
            frames.forEach((u, i) => saveDataUrl(path.join(dir, 'f_' + String(k + i).padStart(4, '0') + '.png'), u));
          }
          encodeClip(dir, path.join(shots, 'paseo-' + v + '.mp4'), 30);
        }
      } catch (error) { console.log('· (sin video del paseo: ' + String(error && error.message || error).split('\n')[0] + ')'); }
    }

    // ── 11 · En la app (si ya la registra): el visor, el cambio de escena y la foto ──
    // (las escenas viven como variantes de VIRTUAL —CONSOLA—; antes eran su propia familia, CUARTO)
    const familia = await page.evaluate(() => {
      if (typeof CAM_FAMILIES === 'undefined') return null;
      if (CAM_FAMILIES.CONSOLA && (CAM_FAMILIES.CONSOLA.variants || []).some(v => v.id === 'DORMITORIO')) return 'CONSOLA';
      return CAM_FAMILIES.CUARTO ? 'CUARTO' : null;
    });
    if (!familia) console.log('· (la app todavía no registra las escenas: el paso dentro de la app queda escrito y sin correr)');
    else {
      const app = await openFlip(browser, { sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 30 } });
      await app.page.evaluate(KIT);
      await pickCamera(app.page, familia);
      if (familia === 'CONSOLA') await pickVariant(app.page, 'DORMITORIO');
      await app.page.waitForFunction(f => camFamily === f && camVariant === 'DORMITORIO' && flipCuarto.state().variant === 'DORMITORIO' && flipCuarto.state().frames > 10, familia, { timeout: 15000 });
      await app.page.waitForTimeout(800);
      const visor = await app.page.evaluate(() => ({ st: flipCuarto.state(), luz: CK.luz(display), size: [display.width, display.height] }));
      assert.ok(visor.st.gl && visor.st.variant === 'DORMITORIO' && visor.luz.oscuro >= 0.5, 'el visor pinta la escena: ' + JSON.stringify({ luz: visor.luz, st: { variant: visor.st.variant, size: visor.st.size, out: visor.st.out, ms: visor.st.ms } }));
      if (shots) await app.page.screenshot({ path: path.join(shots, 'cuarto-app.png') });
      // una escena nueva en el visor, y su foto
      await pickVariant(app.page, 'AUTOCINEMA');
      await app.page.waitForFunction(() => flipCuarto.state().variant === 'AUTOCINEMA', null, { timeout: 10000 });
      await app.page.waitForTimeout(500);
      if (shots) await app.page.screenshot({ path: path.join(shots, 'autocinema-app.png') });
      const [download] = await Promise.all([app.page.waitForEvent('download', { timeout: 20000 }), app.page.locator('#deckShutter').click()]);
      const bytes = fs.readFileSync(await download.path());
      const photo = await app.page.evaluate(async b64 => {
        const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: 'image/jpeg' }));
        const c = document.createElement('canvas'); c.width = bitmap.width; c.height = bitmap.height; c.getContext('2d').drawImage(bitmap, 0, 0);
        // ¿sale a bloques de la imagen interna? Se rehace la foto con el centro de cada bloque y se
        // compara; si la rejilla de bloques es de verdad, se parece mucho más que con la rejilla corrida
        // medio bloque (la compresión deja algo de ruido dentro del bloque: por eso se compara así)
        const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, W = c.width, H = c.height, [iw, ih] = flipCuarto.state().size;
        // (cuenta los píxeles que se equivocan de verdad, > 30 entre los tres canales: el ruido de la compresión no llega)
        const rehecha = shift => { let s = 0, n = 0; for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) { const bx = Math.min(W - 1, Math.floor((Math.floor(x * iw / W + shift) + 0.5 - shift) * W / iw)), by = Math.min(H - 1, Math.floor((Math.floor(y * ih / H + shift) + 0.5 - shift) * H / ih)); const a = (y * W + x) * 4, b = (Math.max(0, by) * W + Math.max(0, bx)) * 4; s += Math.abs(d[a] - d[b]) + Math.abs(d[a + 1] - d[b + 1]) + Math.abs(d[a + 2] - d[b + 2]) > 30; n++; } return +(s / n).toFixed(4); };
        return { size: [W, H], luz: CK.luz(c), conSuRejilla: rehecha(0), conRejillaCorrida: rehecha(0.5), st: { variant: flipCuarto.state().variant, size: flipCuarto.state().size, out: flipCuarto.state().out } };
      }, bytes.toString('base64'));
      if (shots) fs.writeFileSync(path.join(shots, 'cuarto-foto.jpg'), bytes);
      assert.ok(photo.size[0] >= 540 && photo.luz.oscuro >= 0.5, 'la foto sale a su tamaño y oscura: ' + JSON.stringify(photo));
      assert.ok(photo.st.size[0] <= 320 && photo.conSuRejilla < photo.conRejillaCorrida * 0.5, 'y a bloques de la imagen interna (píxeles que no casan al rehacerla con su rejilla y con la rejilla corrida): ' + JSON.stringify(photo));
      step('en la app (' + familia + '): visor con DORMITORIO, cambio a AUTOCINEMA y su foto', { visor: { luz: visor.luz, out: visor.st.out, interna: visor.st.size, ms: visor.st.ms }, foto: photo });
      assert.deepEqual(app.errors, [], 'sin errores de página en la app: ' + app.errors.join(' | '));
      await app.context.close();
    }

    assert.deepEqual(errors, [], 'sin errores de página: ' + errors.join(' | '));
    console.log('\nCUARTO: todo en orden');
  } finally { await browser.close(); }
})().catch(error => { console.error('\n✗ ' + (error && error.stack || error)); process.exit(1); });
