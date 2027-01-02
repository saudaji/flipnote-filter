// CLON: la cámara que aprende el look de una imagen (docs/clon.js). Se prueba con referencias
// sintéticas de las que se sabe exactamente qué llevan (tests/lib/clon-refs.js). Lo que tiene que
// seguir siendo verdad:
//   · MIDE bien: la trama (celdas a lo ancho, ángulo, puntos o líneas), la rejilla de píxel y su
//     tramado, la paleta (cuántas tintas y cuáles), el grano, la línea de tinta; y no ve lo que no hay;
//   · ENTIENDE UNA FIGURA SOBRE FONDO ABSOLUTO: con negro o blanco puros ocupando casi toda la
//     referencia, mide la figura (sus tintas, su degradado) y en la cámara el negro sale negro;
//   · AGUANTA UNA FOTO: la referencia casi nunca llega limpia (luz desigual, desenfoque, ruido de
//     sensor, JPEG, un poco girada, a otro tamaño): tiene que medir lo mismo, y no inventarse un
//     píxel gordo por los bloques del JPEG ni un grano por el ruido de la cámara;
//   · SE PONE A PRUEBA: reconstruye su propia referencia con buena nota, y la nota baja si el look
//     que se le pone es el de otra imagen, o el mismo girado (la nota distingue, no regala);
//   · LA CURVA DE TONOS no da saltos: una escena de un solo tono no estira la imagen veinte veces;
//   · APLICA: con una paleta cerrada, lo que sale por la cámara solo lleva esas tintas; con píxel,
//     los bloques son del tamaño medido; la foto sale igual que la vista;
//   · SE USA: la cámara CLON arranca apuntando; COPIAR/CAPTURAR aprende de lo que ve la cámara,
//     ABRIR de un archivo; los looks se guardan (hasta cincuenta) en una galería donde se usan, se
//     nombran, se marcan favoritos y se borran (con deshacer); cuatro van a la mano como variantes;
//     en las dos pieles.
//   FLIP_URL=http://127.0.0.1:8760 node tests/clon.cjs
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const perfilesArchivados = require('./lib/clon-v149-pases.js');
const path = require('node:path');
const { launch, pickCamera, openFlip, aLaVista } = require('./lib/harness.cjs');
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const REFS = path.join(__dirname, 'lib', 'clon-refs.js');
// Las tintas de las referencias, en RGB.
const INK = { rosa: [226, 62, 120], crema: [244, 236, 214] };

(async () => {
  const browser = await launch();
  try {
    const { page, errors } = await openFlip(browser, { sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 30 } });
    await pickCamera(page, 'CLON');
    await pickCamera(page, 'DSI');
    await page.addScriptTag({ path: REFS });
    await page.evaluate(() => localStorage.removeItem('flip.clon'));

    // ── 1 · Medir ──
    const looks = await page.evaluate(() => {
      const out = {};
      for (const [key, name, args] of [['dots', 'dots', []], ['dots60', 'dots', [400, 60, 45]], ['lines', 'lines', []], ['pixel', 'pixel', []], ['pixel64', 'pixel', [384, 64]], ['duotone', 'duotone', []], ['grainy', 'grainy', []], ['clean', 'clean', []], ['poster', 'poster', []]]) {
        const t0 = performance.now(), look = flipClon.learn(clonRefs[name](...args));
        look.ms = Math.round(performance.now() - t0);
        // la paleta en RGB, para compararla con las tintas de verdad
        const c = document.createElement('canvas'); c.width = c.height = 1;
        out[key] = look;
      }
      return out;
    });
    const deg = look => ((look.screen.angle * 180 / Math.PI) % 180 + 180) % 180;
    const L = looks;
    assert.deepEqual([L.dots.screen.type, L.dots.limited, L.dots.palette.length, L.dots.pixel], ['dot', true, 2, 0], 'trama de puntos a dos tintas: ' + JSON.stringify(L.dots.screen));
    assert.ok(Math.abs(L.dots.screen.freq - 40) < 1.5 && Math.abs(deg(L.dots) % 90 - 30) < 3, '40 celdas a 30°: midió ' + L.dots.screen.freq + ' a ' + deg(L.dots).toFixed(1) + '°');
    assert.ok(Math.abs(L.dots60.screen.freq - 60) < 2 && Math.abs(deg(L.dots60) % 90 - 45) < 3 && L.dots60.screen.type === 'dot', '60 celdas a 45°: midió ' + L.dots60.screen.freq + ' a ' + deg(L.dots60).toFixed(1) + '°');
    assert.ok(L.lines.screen.type === 'line' && Math.abs(L.lines.screen.freq - 50) < 1.5 && Math.abs(deg(L.lines) - 90) < 3, 'líneas horizontales, 50 a lo alto: ' + JSON.stringify(L.lines.screen));
    assert.deepEqual([L.pixel.pixel, L.pixel.palette.length, L.pixel.limited, L.pixel.screen.type], [40, 4, true, 'bayer'], 'píxel de 40 a cuatro tintas con tramado ordenado');
    assert.equal(L.pixel64.pixel, 64, 'píxel de 64');
    assert.deepEqual([L.duotone.limited, L.duotone.pixel, L.duotone.screen.type, L.duotone.grain.amount, L.duotone.edge], [false, 0, 'none', 0, 0], 'un duotono suave no tiene trama, píxel, grano ni tinta');
    assert.ok(L.duotone.rampMix > 0.9, 'en un duotono la luz decide el color: ' + L.duotone.rampMix);
    assert.ok(L.grainy.grain.amount > 0.06 && L.clean.grain.amount === 0, 've el grano donde lo hay (' + L.grainy.grain.amount + ') y no donde no (' + L.clean.grain.amount + ')');
    // El tamaño del grano: grumos de 2 puntos en 400 son unas 200 celdas a lo ancho; de 4, unas 100.
    const grumos = await page.evaluate(() => [2, 4, 6].map(c => flipClon.learn(clonRefs.grainy(400, 34, c)).grain));
    // (los de 4 y 6 puntos son grumos suaves sin nada en la escala fina: así llega una imagen chica ampliada, y
    //  ese tamaño es del reescalado, no del grano. Se dibujan como grano fino de película, no como grano gigante)
    assert.ok(grumos[0].cells > 150 && grumos[0].cells < 300 && !grumos[0].resampled, 'mide el tamaño del grano: ' + JSON.stringify(grumos.map(g => g.cells)));
    assert.ok(grumos[1].resampled === 1 && grumos[2].resampled === 1 && grumos[1].cells >= 500 && grumos[2].cells >= 500 && grumos[2].fine === 960 && grumos[2].oct[0] + grumos[2].oct[1] > 4 * (grumos[2].oct[2] + grumos[2].oct[3]), 'un grumo suave sin escala fina es una referencia reescalada: grano fino, no gigante: ' + JSON.stringify(grumos.slice(1)));
    assert.ok(grumos[0].amount > 0.07 && grumos[0].amount < 0.16 && grumos.slice(1).every(g => g.amount > 0.16 && g.amount < 0.28) && Math.abs(grumos[1].amount - grumos[2].amount) < 0.03, 'y su fuerza no depende del tamaño (la del reescalado, al doble: achicar la imagen promedió su grano): ' + JSON.stringify(grumos.map(g => g.amount)));
    // «Grano por octavas»: el grano se guarda por capas (1, 2, 4 y 8 puntos) y así se dibuja. Las capas son nubes
    // continuas: explican tanto el punto vivo como el grumo suave de 2 o 3 puntos, cada uno con su tamaño.
    const vivo = await page.evaluate(() => flipClon.learn(clonRefs.grainy(400, 34, 1)).grain);
    assert.ok(Array.isArray(vivo.oct) && vivo.oct.length === 4 && vivo.oct[0] > 0.02 && vivo.oct[0] > 4 * Math.max(vivo.oct[1], vivo.oct[2], vivo.oct[3]) && vivo.fine === 400, 'el grano de un punto es casi todo de la capa fina: ' + JSON.stringify(vivo));
    const medio = await page.evaluate(() => flipClon.learn(clonRefs.grainy(400, 34, 3)).grain);
    assert.ok(Array.isArray(grumos[0].oct) && Array.isArray(medio.oct) && medio.oct[2] > 2 * Math.max(medio.oct[0], medio.oct[1], medio.oct[3]) && !medio.resampled && medio.cells > 100 && medio.cells < 200, 'el grumo de 3 puntos, por capas (casi todo en la de 4 puntos) y con su tamaño: ' + JSON.stringify(medio));
    assert.ok(L.grainy.rampMix < 0.5 && !L.grainy.limited, 'una foto a color no es un duotono ni una paleta cerrada');
    assert.deepEqual([L.poster.limited, L.poster.palette.length, L.poster.screen.type, L.poster.pixel], [true, 4, 'none', 0], 'cartel: cuatro tintas planas');
    assert.ok(L.poster.edge > 0.2, 'y línea de tinta: ' + L.poster.edge);
    // Las tintas medidas son las de verdad (la rosa y la crema de la trama).
    const tintas = await page.evaluate(pal => pal.map(c => { const l = Math.pow(c[0] + 0.3963377774 * c[1] + 0.2158037573 * c[2], 3), m = Math.pow(c[0] - 0.1055613458 * c[1] - 0.0638541728 * c[2], 3), s = Math.pow(c[0] - 0.0894841775 * c[1] - 1.291485548 * c[2], 3), e = v => Math.round(255 * Math.pow(Math.max(0, Math.min(1, v)), 1 / 2.2)); return [e(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s), e(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s), e(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)]; }), L.dots.palette);
    const lejos = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
    assert.ok(lejos(tintas[0], INK.rosa) < 10 && lejos(tintas[1], INK.crema) < 10, 'las tintas medidas son las de la referencia: ' + JSON.stringify(tintas));
    assert.deepEqual([L.dots.name, L.pixel.name, L.poster.name, L.duotone.name], ['TRAMA ROSA', 'PÍXEL TURQUESA', 'CARTEL ROJO', 'DUOTONO AZUL'], 'cada look se nombra por lo que es');
    step('mide: trama, píxel, paleta, grano y tinta', { trama: [L.dots.screen.freq, +deg(L.dots).toFixed(1)], pixel: L.pixel.pixel, tintas: L.dots.palette.length, grano: L.grainy.grain.amount, ms: Math.max(...Object.values(L).map(l => l.ms)) });

    const uniformes = await page.evaluate(() => ['#fff','#f4eacd'].map(color => {
      const c=document.createElement('canvas');c.width=c.height=192;
      const x=c.getContext('2d');x.fillStyle=color;x.fillRect(0,0,c.width,c.height);
      const look=flipClon.learn(c);
      return look.palette.length>0 && Number.isFinite(look.score);
    }));
    assert.deepEqual(uniformes,[true,true],'un fondo que ocupa toda la referencia conserva muestras');

    // ── 1b · Una figura sobre negro o blanco absolutos ──
    // (el fondo es casi toda la imagen: si manda él en las medidas, la figura no se entiende. Antes: un
    //  resplandor azul y rosa sobre negro salía «cuatro tintas, 28 %», y una tinta degradada sobre
    //  blanco, «una tinta: blanco»)
    const figuras = await page.evaluate(() => {
      const refs = {
        roja: clonRefs.silueta(512, '#fff', '#d6233a'), cian: clonRefs.silueta(512, '#000', '#19d3e6'),
        resplandor: clonRefs.resplandor(), degradada: clonRefs.silueta(512, '#fff', (x, k) => { const g = x.createLinearGradient(0, 80 * k, 0, 440 * k); g.addColorStop(0, '#1a2a8a'); g.addColorStop(1, '#e03a8c'); return g; }),
      };
      // una escena con luces y sombras: fondo oscuro, una cara clara
      const scene = document.createElement('canvas'); scene.width = scene.height = 256; const c = scene.getContext('2d');
      c.fillStyle = '#0c0d10'; c.fillRect(0, 0, 256, 256);
      const sk = c.createLinearGradient(70, 0, 190, 0); sk.addColorStop(0, '#f3d7c2'); sk.addColorStop(1, '#6a4f3a'); c.fillStyle = sk; c.beginPath(); c.ellipse(128, 120, 52, 70, 0, 0, 7); c.fill();
      c.fillStyle = '#8a93a8'; c.beginPath(); c.ellipse(128, 266, 113, 73, 0, Math.PI, 0); c.fill();
      const out = {};
      for (const [name, ref] of Object.entries(refs)) {
        const look = flipClon.learn(ref), o = document.createElement('canvas'); o.width = o.height = 256;
        flipClon._render(look, scene, o);
        const d = o.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, 256, 256).data, seen = new Set();
        let black = 0, white = 0, colour = 0;
        for (let i = 0; i < d.length; i += 4) { const hi = Math.max(d[i], d[i + 1], d[i + 2]), lo = Math.min(d[i], d[i + 1], d[i + 2]); if (hi <= 10) black++; else if (lo >= 245) white++; else if (hi - lo > 60) colour++; seen.add((d[i] >> 3) << 10 | (d[i + 1] >> 3) << 5 | d[i + 2] >> 3); }
        const n = d.length / 4;
        out[name] = { nota: look.score, cerrada: look.limited, tintas: look.palette.length, partes: look.shares, fondo: look.back, suelo: look.ground && +look.ground[0].toFixed(2), nombre: look.name, negro: +(black / n).toFixed(2), blanco: +(white / n).toFixed(2), color: +(colour / n).toFixed(2), tonos: seen.size };
      }
      return out;
    });
    for (const k of ['roja', 'cian']) {
      const f = figuras[k];
      assert.ok(f.cerrada && f.tintas === 2 && f.nota >= 78, k + ': dos tintas planas (el fondo y la figura), bien reconstruida: ' + JSON.stringify(f));
      assert.ok(Math.abs(f.fondo - 0.775) < 0.03 && Math.abs(Math.max(...f.partes) - 0.775) < 0.03, k + ': el fondo ocupa lo que ocupa (tres cuartos): ' + JSON.stringify(f));
      assert.ok(f.tonos <= 6, k + ': puesta en la cámara, solo lleva sus dos tintas: ' + f.tonos);
    }
    assert.ok(figuras.cian.suelo < 0.1 && figuras.cian.negro > 0.3 && figuras.cian.color > 0.15, 'sobre negro: el negro sale negro absoluto y la figura, de su color: ' + JSON.stringify(figuras.cian));
    assert.ok(figuras.roja.suelo > 0.95 && figuras.roja.blanco > 0.15 && figuras.roja.color > 0.3, 'sobre blanco: el blanco sale blanco y lo oscuro, de su color: ' + JSON.stringify(figuras.roja));
    assert.ok(!figuras.resplandor.cerrada && figuras.resplandor.tintas >= 5 && figuras.resplandor.nota >= 80, 'un resplandor sobre negro es color continuo, no «cuatro tintas»: ' + JSON.stringify(figuras.resplandor));
    assert.ok(figuras.resplandor.negro > 0.25 && figuras.resplandor.color > 0.1 && figuras.resplandor.tonos > 40, 'y puesto en la cámara: negro absoluto en lo oscuro y el degradado de colores en lo claro: ' + JSON.stringify(figuras.resplandor));
    assert.ok(!figuras.degradada.cerrada && figuras.degradada.tintas >= 3 && figuras.degradada.nota >= 60, 'una tinta degradada sobre blanco se ve entera (antes: «una tinta: blanco»): ' + JSON.stringify(figuras.degradada));
    step('una figura sobre negro o blanco absolutos se entiende', Object.fromEntries(Object.entries(figuras).map(([k, f]) => [k, { nota: f.nota, tintas: f.tintas, fondo: f.fondo, nombre: f.nombre }])));

    // ── 1c · Contra la verdad: estilos de receta conocida (tests/lib/clon-estilos.js) ──
    // referencia = estilo(escena A). El clon puesto sobre A tiene que reconstruirla, y puesto sobre otra
    // escena debe acercarla a la verdad de esa escena. Las distancias son en OKLab × 100
    // (2 apenas se nota). Antes de esta tanda: neón 11,5 (sin resplandor, cian + rosa promediados, el
    // negro en gris), foto con dominante 5,2 (su degradado tomado por luz desigual y aplanado).
    await page.addScriptTag({ path: path.join(__dirname, 'lib', 'clon-estilos.js') });
    const verdad = await page.evaluate(() => {
      const E = clonEstilos, n = 384, A = E.scenes.retrato(n), B = E.scenes.cuarto(n), out = {};
      for (const name of E.names) {
        const rA = E.styled(A, E.recipes[name]), look = flipClon.learn(rA, n, n);
        const cA = document.createElement('canvas'), cB = document.createElement('canvas'); cA.width = cA.height = cB.width = cB.height = n;
        flipClon._render(look, A, cA); flipClon._render(look, B, cB);
        const f = v => +(v * 100).toFixed(1), dA = E.apart(cA, rA), px = (c, x, y) => Math.max(...c.getContext('2d', { willReadFrequently: true }).getImageData(x, y, 1, 1).data.slice(0, 3));
        const rB = E.styled(B, E.recipes[name]);
        const distanciaEnB = E.apart(cB, rB).reparto;
        out[name] = { lejos: f(dA.lejos), cerca: f(dA.cerca), distanciaEnB: distanciaEnB * 100, otra: f(distanciaEnB), piso: f(E.apart(B, rB).reparto), cerrada: look.limited, suave: look.soft || 0, resplandor: look.glow || null, hombro: px(cA, 192, 350), halo: [px(rA, 348, 60), px(cA, 348, 60)], dice: flipClon.describe(look) };
      }
      return out;
    });
    const V = verdad;
    assert.ok(V.neon.resplandor && Math.abs(V.neon.resplandor.amount - 0.7) < 0.25 && V.neon.resplandor.size >= 0.024 && V.neon.resplandor.size <= 0.038, 'el resplandor del neón se mide (cantidad 0,7, ancho 3 %): ' + JSON.stringify(V.neon.resplandor));
    assert.ok(Math.abs(V.neon.halo[0] - V.neon.halo[1]) <= 14, 'y se pinta: junto a la lámpara hay la misma luz que en la referencia: ' + V.neon.halo);
    assert.ok(V.neon.hombro <= 2, 'el negro absoluto sale negro absoluto (antes, gris 10): ' + V.neon.hombro);
    assert.ok(V.neon.lejos < 4, 'el neón se reconstruye (antes 11,5): ' + V.neon.lejos);
    assert.ok(V.termico.suave > 0.009 && V.termico.suave < 0.017 && V.cian.suave > 0.009 && V.cian.suave < 0.021, 'la suavidad se mide (1,2 % y 1,6 % del ancho): ' + V.termico.suave + ' / ' + V.cian.suave);
    assert.ok(!V.termico.resplandor && !V.cian.resplandor && !V.cianotipo.resplandor && !V.dominante.resplandor && !V.cartel.resplandor, 'sin resplandor donde no lo hay');
    assert.ok(!V.neon.suave && !V.cianotipo.suave && !V.dominante.suave && !V.cartel.suave, 'sin suavidad donde la imagen es nítida');
    assert.ok(V.termico.lejos < 4 && V.cian.lejos < 4.5 && V.cianotipo.lejos < 2.5 && V.cartel.lejos < 3.5, 'los demás se reconstruyen: ' + JSON.stringify([V.termico.lejos, V.cian.lejos, V.cianotipo.lejos, V.cartel.lejos]));
    assert.ok(V.dominante.lejos < 2.2, 'una foto con dominante conserva los colores de la escena, corridos (antes 5,2): ' + V.dominante.lejos);
    assert.ok(V.cartel.cerrada && !V.neon.cerrada && !V.dominante.cerrada, 'el cartel sigue siendo de tintas planas; lo demás, color continuo');
    // En 231c0db los dos virados desenfocados ya dan 5,6 y 3,3 en B.
    // Se conserva un techo por estilo además de exigir superar el piso de esa escena.
    // (v152: los virados clonan la clave de la referencia —ver «clona el reparto»—. Sobre su propia escena
    //  mejoran (térmico 2,9 → 2,2; cian 3,5 → 2,4; cianotipo 1,5 → 0,6) y el térmico también en B (5,6 → 3,1);
    //  el cian en B, un cuarto en penumbra, queda en 4,5: ya no sale tan oscuro como la receta sobre esa escena,
    //  sino con la clave de su referencia.)
    const limiteEnB = { neon: 3, termico: 4.2, cian: 4.8, cianotipo: 3, dominante: 3 };
    for (const [name, limite] of Object.entries(limiteEnB)) {
      assert.ok(V[name].distanciaEnB < limite && V[name].otra < V[name].piso,
        name + ': distancia a la verdad de B menor que ' + limite + ' y que el piso: ' + JSON.stringify(V[name]));
    }
    assert.ok(/resplandor/.test(V.neon.dice) && /suave/.test(V.cian.dice), 'y lo dice: ' + V.neon.dice + ' / ' + V.cian.dice);
    step('contra la verdad: reconstruye estilos de receta conocida', Object.fromEntries(Object.entries(V).map(([k, v]) => [k, [v.lejos, v.cerca, v.otra]])));

    // ── 1e · Lo que antes no se copiaba: halación roja y grano por tonos, luz según el matiz, contraste
    //        local, aberración cromática y una impresión a cuatro tintas (clonEstilos.nuevos) ──
    // (cada uno con su escena A —la de la referencia— y otra B. Antes de esta tanda: la película salía
    //  sin halo —rojo menos verde junto a la lámpara −3,7 contra 12,5 de la referencia— y con grano en
    //  el negro; el cielo oscurecido, a 13 de distancia —20,5 en el cielo—; la claridad, 4,1 y con una
    //  «línea de tinta» que no existe)
    const nuevos = await page.evaluate(async () => {
      const E = clonEstilos, n = 384, f = v => +(v * 100).toFixed(1), out = {};
      const paint = (look, src) => { const c = document.createElement('canvas'); c.width = c.height = n; flipClon._render(look, src, c); return c; };
      for (const [name, def] of Object.entries(E.nuevos)) {
        const A = E.scenes[def.A](n), B = E.scenes[def.B](n), rA = E.styled(A, def.recipe), rB = E.styled(B, def.recipe), look = flipClon.learn(rA, n, n), cA = paint(look, A), cB = paint(look, B), dA = E.apart(cA, rA);
        const r = out[name] = { lejos: f(dA.lejos), cerca: f(dA.cerca), otra: f(E.apart(cB, rB).lejos), resplandor: look.glow || null, suave: look.soft || 0, claridad: look.clarity || null, tinta: look.edge, grano: look.grain, trama: look.screen, dice: flipClon.describe(look) };
        if (name === 'pelicula') {
          // el negro absoluto (abajo a la derecha, lejos de lo que brilla), el rojo del halo junto a la lámpara y el grano por tonos
          const black = (x, y) => x + y > 1.86 && ((x - 0.5) / 0.4427) ** 2 + ((y - 1.0417) / 0.2865) ** 2 > 1.15;
          r.negro = [E.brightest(rA, black), E.brightest(cA, black)];
          const ring = (x, y) => { const d = Math.hypot(x - 320 / 384, y - 60 / 384); return d > 25 / 384 && d < 45 / 384; };
          const redness = c => { const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, n, n).data; let s = 0, k = 0; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (ring((x + 0.5) / n, (y + 0.5) / n)) { s += d[4 * (y * n + x)] - d[4 * (y * n + x) + 1]; k++; } return +(s / k).toFixed(1); };
          r.rojo = [redness(rA), redness(cA)];
          r.halo = f(E.region(cA, rA, ring, 128));
          r.granoTonos = [E.grainByTone(rA), E.grainByTone(cA)];
        }
        if (name === 'cielo') r.cielo = f(E.region(cA, rA, (x, y) => y < 0.6 && !(Math.hypot((x - 0.39) / 0.16, (y - 0.47) / 0.2) < 1) && !(x > 0.7 && y > 0.3) && !(Math.hypot(x - 0.78, y - 0.17) < 0.06) && !(x < 0.45 && y < 0.3 && y > 0.1)));
        if (name === 'claridad' || name === 'imprenta') r.espectro = E.bandsApart(E.spectrum(cA), E.spectrum(rA));
        if (name === 'aberracion') { const t = E.fringe(rA), c = E.fringe(cA); r.franja = [[t.rojo, t.azul], [c.rojo, c.azul]]; }
        if (name === 'imprenta') r.picos = E.spectrum(rA).peaks.map(p => p.deg % 90);
        // y viaja en un enlace (los looks con lo nuevo, en la segunda versión) y la copia pinta igual
        const P = flipClon.pass, bytes = P.pack(look), copy = P.unpack(bytes);
        r.pase = { version: bytes[0], bytes: bytes.length, igual: String(P.pack(copy)) === String(bytes), lejos: [A, B].map(src => f(E.apart(paint(copy, src), paint(look, src)).lejos)), qr: !!P.read('#CLON:' + (() => { const A41 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-/+.:'; let t = ''; for (let i = 0; i < bytes.length; i += 2) { const two = i + 1 < bytes.length, v = bytes[i] + (two ? bytes[i + 1] * 256 : 0); t += A41[v % 41] + A41[Math.floor(v / 41) % 41] + (two ? A41[Math.floor(v / 1681)] : ''); } return t; })()) };
      }
      // un enlace hecho por la versión anterior (v131) se sigue leyendo, y pinta como el mismo look aprendido hoy
      const enlace = "#clon=AQAICUZPVE8gUk9TQQAwAAP__BIWBPMAbf-ZBiwIswAU_zgEOAn7AyL_cgEiDEUAE_7mBGAPmATY_x4A0hCDAAL-gQI6GdoGUf4RAggAPS1CxD7tDlY_QAAAPYvg3z8qfvo_gAAAP4AAAAAAAAAAAAAAAAAAAH_AAABCqAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA_RFodPPXCjz1FBIG801qGPQXwbzuWu5m7RJumPQXwbzuWu5m7RJumIQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACsAYECywO4BKwFfQZZBzgIRwk4Ck8LLwwgDPYOAQ88EIgSRBV7GMYeAyEEmwUVBX8F9wZZBs4HPwfJCEcIsQk4CcgKTwq8Cy8LmQwgDKAM9g17DgEOmw88D-EQiBGBEkQTfxV7F3UYxhlFHgMgAAD__gAk_90AQv--AF3_rQB2_5EAiP92AKr_WgC9_0AAvf8kALX_BwEZ_vYBEv7bAZ7-zQGP_rACmf6uAxr-ogWb_soGlv7KBvX-uAdM_qoHcP4qBwj9zwWj_csEPv3IAtr9xALa_cQC2v3EAtr9xALa_cQC2v3EAtr9xALa_cQAyABkP4B5H4B9Y4B3P4B6gIB0XYB3OIB6e391V4B4MoB7aIB2OIB6Y4B2M4B7WoB3KIB8TIB4cH91QIB6b4B1QYB6eH91TYB5w5JxS4B5ZIB2w5Jww5NvI4B-w5Nvw5JwYYB3SIB5VYB4aYB2UJh7R4B5YYB3SIB5Y556YYB3UoB4RYB5l653e6Z4Y556TJd7PJJ8Lo59IYp-WYB4VYB4UYB4ToB4S4B5SIB5SIB5RoB5RoB5RIB6RYB5RoB5SIB5SIB5S4B5S4B5IYp-LI19N5F8TJd7Wpx7Z596dqR5i6t4m7B3orF0oq5xLYd-KIB8K4B7L4B7NIB7N4B6IIl-Mo99R5V7Wpx7aKB6dKN5cKJ5TJd7MYB7orF2Mo99d6V5hKh4X516f6d4J4B8JIB8HYB9AICAAICAAICAAICAAICAAICAFICAAICAAICADoF_AICAAICAAICAAICAGH9-AICABICABICABICAHYN8AICAAICAB4CAAICAHIl-CoCAAn9-AICABYB-AICAAICAAICAAICAAICAD4R_AICAEYV-AICAAICAAICAAICAAICAAICAAICAAICAAICAAICAAICAAICAAICAAICAAICAAICAAICAAICAAICAEYB-AICAAICAAICAAICAHYB9AICAGIB9AICAF4B9AICAGIB9AICAHYB9AICAAICAAICAAICAAICAAICAHIB9AICAAICAAICAAICAAICAAICAAICAFYB9AICAAICAAICAAICAAICAAICAAICAD4B-AICAAICAAICAAICAAICAAICAAA";
      const old = flipClon.pass.read(enlace);
      out.viejo = old && { nombre:old.name, resplandor:old.glow, version:flipClon.pass.pack(old)[0], enlace };
      return out;
    });
    const N = nuevos;
    // película: halación ROJA alrededor de la lámpara (sobre un fondo cualquiera, no negro) y grano que cae a cero en el negro
    assert.ok(N.pelicula.resplandor && N.pelicula.resplandor.tint && N.pelicula.resplandor.tint[0] > 1.4 && N.pelicula.resplandor.tint[0] > 2 * N.pelicula.resplandor.tint[2], 'la halación se mide por canal (roja; la receta: 2,1 · 0,75 · 0,19): ' + JSON.stringify(N.pelicula.resplandor));
    assert.ok(N.pelicula.rojo[1] > 5 && Math.abs(N.pelicula.rojo[1] - N.pelicula.rojo[0]) < 10 && N.pelicula.halo < 5, 'y se pinta: junto a la lámpara, el rojo de la referencia (antes −3,7 contra 12,5): ' + JSON.stringify([N.pelicula.rojo, N.pelicula.halo]));
    assert.ok(N.pelicula.negro[0] <= 2 && N.pelicula.negro[1] <= 2, 'con grano, el negro absoluto sigue negro (nada de velo lechoso): ' + JSON.stringify(N.pelicula.negro));
    const gt = N.pelicula.granoTonos[1];
    assert.ok(N.pelicula.grano.tone && gt[0] != null && gt[2] != null && gt[0] <= 0.5 * gt[2], 'el grano depende de la luz: casi nada en la sombra, todo en los medios (antes, parejo): ' + JSON.stringify(N.pelicula.granoTonos));
    // cielo: la luz depende del matiz
    assert.ok(N.cielo.lejos < 10.5 && N.cielo.cielo < 14, 'un cielo oscurecido se copia (antes 13 de distancia, 20,5 en el cielo): ' + JSON.stringify([N.cielo.lejos, N.cielo.cielo]));
    // claridad: contraste local medido y puesto, sin inventar línea de tinta
    assert.ok(N.claridad.claridad && N.claridad.claridad.gain > 0.6 && N.claridad.claridad.gain < 1.6 && N.claridad.claridad.size > 0.007 && N.claridad.claridad.size < 0.018 && !N.claridad.tinta, 'el contraste local se mide (×1 a 1,2 % del ancho) y no se toma por línea de tinta: ' + JSON.stringify([N.claridad.claridad, N.claridad.tinta]));
    assert.ok(N.claridad.lejos < 4.8 && N.claridad.espectro < 0.1, 'y se reconstruye, con su detalle (antes: 4,1 en Chrome y 5,0 en Safari, y espectro a 0,13–0,14): ' + JSON.stringify([N.claridad.lejos, N.claridad.espectro]));
    // La aberración desplaza los canales en sentidos opuestos. La imprenta tiene cuatro separaciones.
    assert.ok(Math.abs(N.aberracion.franja[0][0] - 2.5) <= 0.5 && Math.abs(N.aberracion.franja[0][1] + 2.5) <= 0.5, 'el banco ve los filos de color de la referencia: ' + JSON.stringify(N.aberracion.franja));
    assert.ok(N.aberracion.franja[1][0] > 1 && N.aberracion.franja[1][1] < -1, 'el render reproduce los filos opuestos: ' + JSON.stringify(N.aberracion.franja));
    assert.ok(!N.aberracion.resplandor && !N.aberracion.suave && N.aberracion.lejos < 2.4, 'y el clon no los toma por resplandor ni por suavidad: ' + JSON.stringify(N.aberracion));
    assert.ok(N.imprenta.trama.type === 'cmyk' && Math.abs(N.imprenta.trama.freq - 48) < 2 && N.imprenta.lejos < 8, 'la impresión se reconstruye con cuatro separaciones a 48: ' + JSON.stringify(N.imprenta.trama));
    for (const k of ['cielo', 'claridad', 'aberracion', 'imprenta']) assert.ok(!N[k].resplandor, k + ': sin resplandor donde no lo hay');
    // los looks nuevos viajan, y los de antes siguen llegando
    // (la copia lleva 200 de las 600 muestras de color: con estos estilos, de mucho color, la versión
    //  anterior ya pintaba la copia a 1,5–1,8 del original —el cielo y la impresión—; en pase.cjs, con
    //  los de siempre, se sigue pidiendo menos de 1,2)
    for (const [k, v] of Object.entries(N)) if (v.pase) assert.ok(v.pase.igual && v.pase.bytes < 1250 && Math.max(...v.pase.lejos) < (k === 'pelicula' ? 1.2 : 2.3) && v.pase.qr, k + ': el enlace lleva lo nuevo y la copia pinta igual: ' + JSON.stringify(v.pase));
    assert.ok(N.pelicula.pase.version === 2 && N.claridad.pase.version === 2 && N.cielo.pase.version === 1, 'solo los looks con lo nuevo van en la segunda versión del enlace: ' + JSON.stringify([N.pelicula.pase.version, N.claridad.pase.version, N.cielo.pase.version]));
    assert.ok(N.viejo && N.viejo.nombre === 'FOTO ROSA' && N.viejo.resplandor && N.viejo.version === 1);
    // Comparar el mismo enlace histórico con la versión que lo mostraba antes.
    const archivePixels = async enlace => {
      const look=flipClon.pass.read(enlace), result=[];
      for (const scene of ['retrato','cuarto']) {
        const src=clonEstilos.scenes[scene](384), out=document.createElement('canvas');
        out.width=out.height=384;
        if (!flipClon._render(look,src,out)) throw Error('No se renderizó el enlace v131');
        const data=out.getContext('2d').getImageData(0,0,384,384).data;
        result.push(Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)), v => v.toString(16).padStart(2,'0')).join(''));
      }
      return result;
    };
    // Salida de ce3c07e sobre el enlace v131, en retrato y cuarto respectivamente.
    assert.deepEqual(await page.evaluate(archivePixels,N.viejo.enlace), [
      'aaaf4cc9fee259fd6e404593f00d906c97a682bc6241f09adf53a7455279d91f',
      '4947cb9c7134780bfa0cb1d76ef951a9b7e95c43b414c0f9cf7b3154ee7a273e',
    ], 'el enlace v131 mantiene sus píxeles en las dos escenas');
    const distribution = await page.evaluate(looks => Object.entries(looks).map(([name,base64]) => {
      const E=clonEstilos, src=E.scenes.cuarto(384), out=document.createElement('canvas');
      out.width=out.height=384;
      const look=flipClon.pass.unpack(Uint8Array.from(atob(base64),c=>c.charCodeAt(0)));
      if(!look || !flipClon._render(look,src,out))throw Error('Pase v149 ilegible: '+name);
      return E.apart(out,E.styled(E.scenes.retrato(384),E.recipes[name])).reparto*100;
    }),perfilesArchivados);
    assert.ok(distribution.every(v=>v<3),'los looks archivados conservan su reparto: '+JSON.stringify(distribution));
    step('lo que antes no se copiaba: halación, grano por tonos, luz por matiz, contraste local', Object.fromEntries(Object.entries(N).filter(([k]) => k !== 'viejo').map(([k, v]) => [k, [v.lejos, v.cerca, v.otra]])));

    // ── 1c″ · EL COLOR ES EL LOOK: una referencia de color propio se copia con SUS colores ──
    // (un duotono morado y naranja donde el color no depende solo de la luz: lo cálido de la escena va en
    //  naranja y lo demás en morado. La v150 lo tomaba por una foto de muchos colores pasada por un revelado
    //  y dejaba los colores de la escena: el pasto verde seguía verde. Lo mismo con dos tintas opuestas, que
    //  no caen de un solo lado del gris: ahí lo que manda es que todo el color va sobre una línea.)
    const propio = await page.evaluate(() => {
      const E = clonEstilos, n = 384, HUE = [1, 7, 8, 9, 10, 11];
      const dos = (src, corte, banda, A0, A1, B0, B1) => {
        const o = document.createElement('canvas'); o.width = o.height = n; const x = o.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0, n, n);
        const d = x.getImageData(0, 0, n, n);
        for (let i = 0; i < d.data.length; i += 4) {
          const r = d.data[i], g = d.data[i + 1], b = d.data[i + 2], y = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255, t = Math.max(0, Math.min(1, ((r - b) / 255 - corte) / banda));
          for (let j = 0; j < 3; j++) { const a = A0[j] + (A1[j] - A0[j]) * y, c = B0[j] + (B1[j] - B0[j]) * y; d.data[i + j] = a + (c - a) * t; }
        }
        x.putImageData(d, 0, 0); return o;
      };
      // cuánto de la imagen es verde de pasto o rojo de camisa: colores que ninguna de las dos referencias trae
      const ajeno = c => { const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, n, n).data; let k = 0; for (let i = 0; i < d.length; i += 4) { const r = d[i], g = d[i + 1], b = d[i + 2]; if ((g > r * 1.15 && g > b * 1.15 && g > 60) || (r > 150 && g < 60 && b < 60)) k++; } return +(100 * k / (n * n)).toFixed(2); };
      const pinta = (look, src) => { const o = document.createElement('canvas'); o.width = o.height = n; if (!flipClon._render(look, src, o)) throw Error('sin render'); return o; };
      const escena = E.scenes.exterior(n), out = { escena: ajeno(escena) };
      const refs = {
        morado: dos(E.scenes.exterior(n), 0.25, 0.25, [40, 20, 90], [190, 90, 255], [120, 50, 10], [255, 160, 70]),
        opuestas: dos(E.scenes.playa(n), 0.02, 0.04, [14, 30, 96], [120, 165, 255], [110, 45, 10], [255, 150, 60]),
      };
      for (const k in refs) {
        const look = flipClon.learn(refs[k], n, n), ida = flipClon.pass.unpack(flipClon.pass.pack(look));
        // como lo dejó guardado la v150: con el «grade» de una emulsión, que deja el croma de la escena
        const viejo = { ...JSON.parse(JSON.stringify(look)), grade: [7, 27, 195, 128, 128, 176, 128, 128, 255, 134, 64, 255, 148, 106], linearLight: true };
        out[k] = { deja: !!(look.grade && HUE.includes(look.grade[0])), own: !!look.own, r: +(Math.hypot(...look.mean) / look.chroma).toFixed(2), sale: ajeno(pinta(look, escena)), pase: !!ida && !!ida.own === !!look.own ? ajeno(pinta(ida, escena)) : -1, v150: ajeno(pinta(viejo, escena)) };
      }
      // y una foto de muchos colores sigue pasando sus colores: ahí el look es el revelado
      const foto = flipClon.learn(E.scenes.cuarto(n), n, n);
      out.foto = { deja: !!(foto.grade && HUE.includes(foto.grade[0])), own: !!foto.own, sale: ajeno(pinta(foto, escena)) };
      return out;
    });
    assert.ok(propio.escena > 20, 'la escena de prueba trae pasto verde y una camisa roja: ' + propio.escena + ' %');
    for (const k of ['morado', 'opuestas']) {
      assert.ok(!propio[k].deja, k + ': a una referencia de color propio no se le pone la respuesta de una emulsión');
      assert.ok(propio[k].sale < 1, k + ': en la cámara no queda verde de pasto ni rojo de camisa: ' + propio[k].sale + ' %');
      assert.ok(propio[k].pase >= 0 && propio[k].pase < 1, k + ': el look pasado por enlace sale igual: ' + propio[k].pase + ' %');
    }
    assert.ok(propio.morado.r >= 1 && propio.morado.v150 < 1, 'un look guardado con la v150 de una referencia de un solo lado del gris ya sale con sus colores: ' + JSON.stringify(propio.morado));
    assert.ok(propio.opuestas.r < 1 && propio.opuestas.own, 'dos tintas opuestas: lo dice la imagen, y viaja con el look: ' + JSON.stringify(propio.opuestas));
    assert.ok(propio.foto.deja && !propio.foto.own && propio.foto.sale > 20, 'una foto de muchos colores sigue dejando pasar los colores de la escena: ' + JSON.stringify(propio.foto));
    step('el color es el look: una referencia de color propio se copia con sus colores', propio);

    // ── 1c‴ · CLONA EL REPARTO: una referencia oscura con dos luces de color sale oscura y con sus luces ──
    // (un mapa de degradado morado con las luces altas en naranja, sobre una escena: casi toda la imagen es
    //  morado oscuro y solo lo más claro es naranja. La v151 le ponía sus colores pero dejaba la luz de la
    //  escena tal cual: una escena corriente salía clara y con medio cuadro naranja o lavanda. Ahora la luz se
    //  lleva a la de la referencia —su clave, su contraste, sus luces— con una curva suave y casi fija.)
    const reparto = await page.evaluate(() => {
      const E = clonEstilos, n = 384;
      const mapa = stops => src => {
        const o = document.createElement('canvas'); o.width = o.height = n; const x = o.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0, n, n);
        const d = x.getImageData(0, 0, n, n);
        for (let i = 0; i < d.data.length; i += 4) {
          const y = (0.2126 * d.data[i] + 0.7152 * d.data[i + 1] + 0.0722 * d.data[i + 2]) / 255;
          let k = 1; while (k < stops.length - 1 && stops[k][0] < y) k++;
          const a = stops[k - 1], b = stops[k], t = Math.min(1, Math.max(0, (y - a[0]) / (b[0] - a[0])));
          for (let j = 0; j < 3; j++) d.data[i + j] = a[1][j] + (b[1][j] - a[1][j]) * t;
        }
        x.putImageData(d, 0, 0); return o;
      };
      const noche = mapa([[0, [10, 6, 40]], [0.35, [58, 30, 150]], [0.62, [96, 60, 235]], [0.74, [200, 80, 150]], [0.86, [255, 120, 30]], [1, [255, 190, 90]]]);
      // la luz media de una imagen (0…1) y cuánto de ella es naranja
      const mide = c => { const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, n, n).data; let luz = 0, nar = 0; for (let i = 0; i < d.length; i += 4) { luz += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255; if (d[i] > 170 && d[i] > d[i + 2] * 1.5) nar++; } return { luz: +(luz / (n * n)).toFixed(3), naranja: +(100 * nar / (n * n)).toFixed(1) }; };
      const pinta = (look, src) => { const o = document.createElement('canvas'); o.width = o.height = n; if (!flipClon._render(look, src, o)) throw Error('sin render'); return o; };
      const ref = noche(E.scenes.exterior(n)), look = flipClon.learn(ref, n, n);
      const out = { clona: flipClon._clones(look), ref: mide(ref), propia: +(E.apart(pinta(look, E.scenes.exterior(n)), ref).lejos * 100).toFixed(1) };
      for (const k of ['retrato', 'cuarto', 'playa']) { const src = E.scenes[k](n), o = pinta(look, src); out[k] = { ...mide(o), aRef: +(E.apart(o, ref).reparto * 100).toFixed(1), sinLook: +(E.apart(src, ref).reparto * 100).toFixed(1), aVerdad: +(E.apart(o, noche(src)).reparto * 100).toFixed(1) }; }
      // la curva: con una escena de pared lisa (casi toda en un tono) y con una repartida, casi la misma, y sin saltos
      const lisa = new Float32Array(64).fill(1); lisa[30] = 600; const pareja = new Float32Array(64).fill(10);
      const a = flipClon._tone(look, lisa), b = flipClon._tone(look, pareja);
      let salto = 0, baja = false, aparte = 0;
      for (let i = 1; i < 256; i++) { salto = Math.max(salto, a[i] - a[i - 1], b[i] - b[i - 1]); if (a[i] < a[i - 1] || b[i] < b[i - 1]) baja = true; }
      for (let i = 0; i < 256; i++) aparte = Math.max(aparte, Math.abs(a[i] - b[i]));
      out.curva = { salto, baja, aparte };
      // y una foto de muchos colores no entra: ahí el look sigue siendo el revelado
      out.foto = flipClon._clones(flipClon.learn(E.scenes.cuarto(n), n, n));
      return out;
    });
    // (en la v151: sobre su propia escena 8,3; la playa con luz .41 y el 44 % en naranja, a 9 de la referencia)
    assert.ok(reparto.clona === true && reparto.foto === false, 'la referencia de color por luz clona su reparto y la foto de muchos colores no: ' + JSON.stringify([reparto.clona, reparto.foto]));
    assert.ok(reparto.propia < 3, 'puesta sobre su propia escena sale ella misma: ' + reparto.propia);
    for (const k of ['retrato', 'cuarto', 'playa']) {
      const r = reparto[k];
      assert.ok(Math.abs(r.luz - reparto.ref.luz) < 0.07, k + ': sale con la clave de la referencia (' + reparto.ref.luz + '): ' + JSON.stringify(r));
      assert.ok(r.naranja > 0.5 && r.naranja < 12, k + ': el naranja solo en lo más claro (en la referencia, el ' + reparto.ref.naranja + ' %): ' + JSON.stringify(r));
      assert.ok(r.aRef < 3.5 && r.aRef < r.sinLook / 3, k + ': el reparto de color queda junto al de la referencia: ' + JSON.stringify(r));
    }
    assert.ok(!reparto.curva.baja && reparto.curva.salto <= 5 && reparto.curva.aparte <= 60, 'la curva no baja, no salta y casi no depende de la escena: ' + JSON.stringify(reparto.curva));
    step('clona el reparto: una referencia oscura con luces de color sale con su clave y sus luces', reparto);

    // ── 1d · FIGURA: con la máscara de una persona, ella toma el look y lo demás se va al fondo ──
    // (sin máscara el look se reparte por luz: la ventana, que es lo más claro del cuarto, se enciende
    //  igual que la cara. La máscara aquí es conocida: la cabeza y el cuerpo de la escena «cuarto»)
    const figura = await page.evaluate(() => {
      const E = clonEstilos, n = 384, A = E.scenes.retrato(n), B = E.scenes.cuarto(n), look = flipClon.learn(E.styled(A, E.recipes.neon), n, n);
      const m = 96, mc = document.createElement('canvas'); mc.width = mc.height = m; const mx = mc.getContext('2d', { willReadFrequently: true }), k = m / 384;
      mx.fillStyle = '#000'; mx.fillRect(0, 0, m, m); mx.fillStyle = '#fff';
      mx.beginPath(); mx.ellipse(200 * k, 170 * k, 34 * k, 42 * k, 0, 0, 7); mx.fill();
      mx.beginPath(); mx.moveTo(140 * k, 330 * k); mx.quadraticCurveTo(200 * k, 180 * k, 262 * k, 330 * k); mx.fill();
      const md = mx.getImageData(0, 0, m, m).data, mask = { data: Float32Array.from({ length: m * m }, (_, i) => md[i * 4] / 255), width: m, height: m };
      const run = withMask => { const o = document.createElement('canvas'); o.width = o.height = n; flipClon._render(look, B, o, withMask ? mask : undefined); const d = o.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, n, n).data; return (x, y) => Math.max(d[4 * (y * n + x)], d[4 * (y * n + x) + 1], d[4 * (y * n + x) + 2]); };
      const plain = run(false), cut = run(true);
      const pts = { ventana: [90, 100], lampara: [300, 120], cara: [200, 170], piso: [60, 350], junto: [200, 121] }, out = {};
      for (const key in pts) out[key] = [plain(...pts[key]), cut(...pts[key])];
      // sin nadie en cuadro (máscara vacía) todo sigue como sin FIGURA
      const none = { data: new Float32Array(m * m), width: m, height: m }, o = document.createElement('canvas'); o.width = o.height = n; flipClon._render(look, B, o, none);
      const dn = o.getContext('2d', { willReadFrequently: true }).getImageData(90, 100, 1, 1).data;
      // El detector de verdad es un modelo de selfies y a veces toma un mueble por persona. Aquí su
      // máscara trae a la persona Y a la caja verde del cuarto; con las caras del cuadro, solo cuenta
      // la mancha que toca una cara. Y sin ninguna cara, nada es figura.
      mx.fillRect(40 * k, 250 * k, 70 * k, 60 * k);
      const md2 = mx.getImageData(0, 0, m, m).data, both = Float32Array.from({ length: m * m }, (_, i) => md2[i * 4] / 255), face = [[166 / 384, 128 / 384, 234 / 384, 212 / 384, 0.9]];
      const read = extra => { const c = document.createElement('canvas'); c.width = c.height = n; flipClon._render(look, B, c, { data: both, width: m, height: m, ...extra }); const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, n, n).data; return (x, y) => Math.max(d[4 * (y * n + x)], d[4 * (y * n + x) + 1], d[4 * (y * n + x) + 2]); };
      const trusted = read({}), faced = read({ faces: face }), faceless = read({ faces: [] });
      // el borde: de la persona al fondo se pasa poco a poco (cuántos puntos tarda en caer del 80 % al 20 %)
      let from = -1, to = -1; const top = faced(200, 170); for (let x = 200; x < 300; x++) { const v = faced(x, 170); if (from < 0 && v < top * 0.8) from = x; if (to < 0 && v < top * 0.2) { to = x; break; } }
      // el filo: justo por fuera de la cabeza, del lado de la lámpara (el cuarto ahí es claro), no asoma el cuarto.
      // (se mira sin el resplandor del look, que sí pone luz ahí)
      const bare = document.createElement('canvas'); bare.width = bare.height = n; flipClon._render({ ...look, glow: null }, B, bare, { data: both, width: m, height: m, faces: face });
      const bd = bare.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, n, n).data, edgeAt = (x, y) => Math.max(bd[4 * (y * n + x)], bd[4 * (y * n + x) + 1], bd[4 * (y * n + x) + 2]);
      out.filo = [edgeAt(237, 170), edgeAt(240, 160), edgeAt(200, 124), edgeAt(226, 170)];
      return { ...out, mueble: [trusted(75, 280), faced(75, 280)], caraConCara: faced(200, 170), sinCara: [faceless(90, 100), faceless(200, 170)], borde: to - from, vacia: Math.max(dn[0], dn[1], dn[2]), datos: [!!look.backdrop, !!look.cdfFig, look.otOwn], dice: flipClon.describe({ ...look, figure: true }) };
    });
    assert.ok(figura.datos[0] && figura.datos[1] && figura.datos[2] >= 60, 'el look de fondo liso guarda el color de su fondo y los tonos y muestras de la figura sola: ' + figura.datos);
    assert.ok(figura.ventana[0] > 90 && figura.ventana[1] <= 3 && figura.lampara[1] <= 6 && figura.piso[1] <= 3, 'con FIGURA, lo que no es persona se va al negro del fondo (la ventana: ' + figura.ventana + ', la lámpara: ' + figura.lampara + ')');
    assert.ok(figura.cara[1] > 140, 'y la persona se enciende con la luz de la figura: ' + figura.cara);
    assert.ok(figura.junto[1] > 4 && figura.junto[1] < figura.cara[1], 'con su resplandor derramado sobre el fondo: ' + figura.junto);
    assert.ok(Math.abs(figura.vacia - figura.ventana[0]) <= 2, 'sin nadie en cuadro, la cámara sigue como siempre: ' + figura.vacia + ' / ' + figura.ventana[0]);
    assert.ok(/figura recortada/.test(figura.dice), 'y lo dice: ' + figura.dice);
    assert.ok(figura.mueble[0] > 12 && figura.mueble[1] <= 3 && figura.caraConCara > 140, 'lo que el detector toma por persona sin serlo (un mueble) no cuenta: solo la mancha que toca una cara: ' + JSON.stringify([figura.mueble, figura.caraConCara]));
    assert.ok(Math.abs(figura.sinCara[0] - figura.ventana[0]) <= 2, 'sin ninguna cara a la vista nada es figura: el look va por luz: ' + figura.sinCara);
    assert.ok(figura.filo.slice(0, 3).every(v => v <= 8) && figura.filo[3] > 60, 'por fuera del borde no asoma el cuarto de detrás (antes, una raya de color alrededor de la persona), y por dentro sí hay persona: ' + figura.filo);
    assert.ok(figura.borde >= 4, 'y el borde no corta en seco: de la persona al fondo se pasa en ' + figura.borde + ' puntos');
    step('FIGURA: la persona toma el look y lo demás se va al fondo', figura);

    // ── 2 · Ponerse a prueba ──
    const notas = Object.fromEntries(Object.entries(L).map(([k, l]) => [k, l.score]));
    for (const [k, nota] of Object.entries(notas)) assert.ok(nota >= 74, 'reconstruye su referencia (' + k + '): ' + nota + ' %');
    assert.ok(notas.dots >= 85 && notas.lines >= 85 && notas.pixel >= 78 && notas.grainy >= 84, 'trama, líneas, píxel y grano, casi calcados: ' + [notas.dots, notas.lines, notas.pixel, notas.grainy].join(' / '));
    // Un look ajeno no reconstruye la imagen: la nota tiene que caer.
    const NOMBRES = ['dots', 'lines', 'pixel', 'poster', 'duotone', 'grainy', 'clean'];
    const cruzadas = await page.evaluate(names => {
      const refs = {}, looks = {}, out = {};
      for (const k of names) { refs[k] = clonRefs[k](); looks[k] = flipClon.learn(refs[k]); }
      const fine = c => { const f = document.createElement('canvas'); f.width = f.height = 256; const x = f.getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(c, (c.width - 256) / 2, (c.height - 256) / 2, 256, 256, 0, 0, 256, 256); return f; };
      // (el quinto argumento es el look de la propia referencia: decide su versión sin estilo, la misma para todos)
      for (const ref of names) for (const look of names) out[ref + '←' + look] = flipClon._fit(JSON.parse(JSON.stringify(looks[look])), fine(refs[ref]), 400, refs[ref], looks[ref]).score;
      // las mismas rayas, giradas un cuarto de vuelta: mismas tintas, mismo grosor, otra dirección
      const girado = JSON.parse(JSON.stringify(looks.lines));
      girado.screen.angle = 0;
      out.giradas = flipClon._fit(girado, fine(refs.lines), 400, refs.lines, looks.lines).score;
      return out;
    }, NOMBRES);
    let margen = 100;
    for (const ref of NOMBRES) for (const look of NOMBRES) if (ref !== look) {
      margen = Math.min(margen, cruzadas[ref + '←' + ref] - cruzadas[ref + '←' + look]);
      assert.ok(cruzadas[ref + '←' + ref] >= cruzadas[ref + '←' + look] + 15, 'la nota distingue: ' + ref + ' con su look ' + cruzadas[ref + '←' + ref] + ', con el de ' + look + ' ' + cruzadas[ref + '←' + look]);
    }
    assert.ok(cruzadas['lines←lines'] >= cruzadas.giradas + 12, 'y ve la dirección de la trama: rayas con su look ' + cruzadas['lines←lines'] + ', con el mismo girado ' + cruzadas.giradas);
    step('se pone a prueba: reconstruye su referencia y la nota distingue', { propias: notas, margen, giradas: [cruzadas['lines←lines'], cruzadas.giradas] });

    // ── 2b · La referencia, fotografiada ──
    const fotos = await page.evaluate(async () => {
      const out = {};
      for (const [key, name, o] of [
        ['puntosLuz', 'dots', { light: [0.55, 1.15] }], ['puntosFoco', 'dots', { blur: 0.9 }], ['puntosTodo', 'dots', { rot: 3, light: [0.65, 1.15], blur: 0.9, jpeg: 0.5, noise: 7 }],
        ['cartelLuz', 'poster', { light: [0.55, 1.15] }], ['cartelReflejo', 'poster', { light: [0.55, 1.15], glare: true }], ['cartelRuido', 'poster', { blur: 1, noise: 8 }],
        ['pixelFoco', 'pixel', { blur: 0.8 }], ['pixelTamano', 'pixel', { size: 370 }], ['pixelGiro', 'pixel', { rot: 2 }],
        ['fotoJpeg', 'clean', { jpeg: 0.12 }], ['fotoRuido', 'clean', { noise: 6 }], ['fotoLuz', 'clean', { light: [0.55, 1.15] }], ['rayasRuido', 'lines', { blur: 0.8, noise: 6 }],
      ]) {
        const l = flipClon.learn(await clonDegrade(clonRefs[name](), o));
        out[key] = { k: l.palette.length, lim: l.limited, px: l.pixel, tipo: l.screen.type, celdas: l.screen.freq, grados: ((l.screen.angle * 180 / Math.PI) % 90 + 90) % 90, grano: l.grain.amount, sensor: l.grain.sensor || 0, tinta: l.edge, nota: l.score };
      }
      return out;
    });
    const F = fotos, dice = k => k + ' ' + JSON.stringify(F[k]);
    for (const k of ['puntosLuz', 'puntosFoco']) assert.ok(F[k].lim && F[k].k === 2 && F[k].tipo === 'dot' && Math.abs(F[k].celdas - 40) < 1.5 && Math.abs(F[k].grados - 30) < 3 && !F[k].px, 'la trama de puntos, con mala luz o desenfocada, sigue siendo dos tintas a 40 y 30°: ' + dice(k));
    assert.ok(F.puntosTodo.tipo === 'dot' && Math.abs(F.puntosTodo.celdas - 40) < 3 && !F.puntosTodo.px, 'y con todo a la vez sigue siendo una trama de puntos de ese tamaño: ' + dice('puntosTodo'));
    for (const k of ['cartelLuz', 'cartelReflejo', 'cartelRuido']) assert.ok(F[k].lim && F[k].k === 4 && F[k].tipo === 'none' && !F[k].px && F[k].tinta > 0.2 && F[k].grano === 0, 'el cartel sigue siendo cuatro tintas planas con línea: ' + dice(k));
    for (const k of ['pixelFoco', 'pixelTamano', 'pixelGiro']) assert.ok(Math.abs(F[k].px - 40) <= 2 && F[k].lim, 'el píxel gordo se sigue midiendo desenfocado, a otro tamaño o girado 2°: ' + dice(k));
    assert.ok(!F.fotoJpeg.px && F.fotoJpeg.tipo === 'none' && !F.fotoJpeg.lim, 'los bloques del JPEG no son píxel gordo: ' + dice('fotoJpeg'));
    assert.ok(F.fotoRuido.grano === 0 && F.fotoRuido.sensor > 0 && !F.fotoRuido.lim && F.fotoRuido.tipo === 'none', 'el ruido del sensor no es grano de la referencia: ' + dice('fotoRuido'));
    assert.ok(!F.fotoLuz.lim && F.fotoLuz.tipo === 'none', 'una foto con luz desigual sigue siendo una foto: ' + dice('fotoLuz'));
    assert.ok(F.rayasRuido.tipo === 'line' && Math.abs(F.rayasRuido.celdas - 50) < 2, 'las rayas, desenfocadas y con ruido: ' + dice('rayasRuido'));
    // Cosas que se repiten en la escena (visto en el teléfono: un teclado daba «trama de puntos»).
    const teclado = await page.evaluate(async () => [clonRefs.keyboard(), clonRefs.keyboard(400, 12, 8), await clonDegrade(clonRefs.keyboard(400, 7, 40), { blur: 1.2, noise: 5 })].map(c => { const l = flipClon.learn(c); return { tipo: l.screen.type, px: l.pixel, lim: l.limited }; }));
    assert.deepEqual(teclado.map(t => t.tipo + '/' + t.px), ['none/0', 'none/0', 'none/0'], 'un teclado no es una trama ni un píxel gordo: ' + JSON.stringify(teclado));
    for (const k of Object.keys(F)) assert.ok(F[k].nota >= 55, 'y la reconstruye con nota: ' + dice(k));
    step('aguanta una referencia fotografiada', { notas: Object.fromEntries(Object.entries(F).map(([k, v]) => [k, v.nota])) });

    // ── 2c · La curva de tonos ──
    const curva = await page.evaluate(() => {
      const look = flipClon.learn(clonRefs.clean()), pico = new Float32Array(64), llano = new Float32Array(64).fill(1);
      pico[20] = 1000; pico[21] = 40;                                  // una pared: casi todo de un solo tono
      const a = flipClon._tone(look, pico), b = flipClon._tone(look, llano);
      const salto = c => Math.max(...c.slice(1).map((v, i) => v - c[i])), baja = c => c.slice(1).some((v, i) => v < c[i]);
      return { saltoPico: salto(a), saltoLlano: salto(b), baja: baja(a) || baja(b), negro: [a[0], b[0]], minRef: Math.round(look.cdf[0] * 255) };
    });
    assert.ok(curva.saltoPico <= 4 && curva.saltoLlano <= 4 && !curva.baja, 'la curva sube sin escalones (antes, una pared daba saltos de 20 niveles): ' + JSON.stringify(curva));
    step('la curva de tonos no da saltos', curva);

    // ── 3 · La cámara arranca apuntando; CAPTURAR aprende de lo que ve ──
    await pickCamera(page, 'CLON');
    await page.waitForFunction(() => camFamily === 'CLON');
    await page.waitForTimeout(700);
    const inicio = await page.evaluate(() => ({ st: flipClon.state(), keys: [...document.querySelectorAll('.si-rapidas.clon-rapidas [data-clon]:not([hidden])')].map(k => k.textContent.trim()), variante: camVariant, banda: document.body.classList.contains('con-rapidas-clon') }));
    assert.deepEqual([inicio.st.looks, inicio.keys, inicio.variante, inicio.banda, inicio.st.gl], [0, ['CAPTURAR', 'ABRIR', 'LOOKS0'], 'NUEVO', true, true], 'sin looks, apunta y ofrece CAPTURAR y ABRIR (y la galería, vacía)');
    // apuntando se ve la cámara tal cual (con color), no un look
    const crudo = await page.evaluate(() => { const g = document.createElement('canvas'); g.width = 64; g.height = 48; const c = g.getContext('2d', { willReadFrequently: true }); c.drawImage(display, 0, 0, 64, 48); const d = c.getImageData(0, 0, 64, 48).data, set = new Set(); for (let i = 0; i < d.length; i += 4) set.add((d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4)); return set.size; });
    assert.ok(crudo > 20, 'apuntando se ve la cámara: ' + crudo + ' colores');
    await require('./lib/harness.cjs').aOpciones(page, '.clon-rapidas [data-clon="copiar"]');
    await page.locator('.clon-rapidas [data-clon="copiar"]').click();
    await page.waitForFunction(() => flipClon.state().looks === 1 && !flipClon.state().busy, null, { timeout: 15000 });
    await page.waitForTimeout(1300);
    const capturado = await page.evaluate(() => ({ st: flipClon.state(), look: flipClon.looks()[0], keys: [...document.querySelectorAll('.clon-rapidas [data-clon]:not([hidden])')].map(k => k.textContent.trim()), variantes: [...document.querySelectorAll('#deckVariants [data-variant]')].map(k => k.textContent.trim()), lcd: document.getElementById('lcdLook').textContent, guardado: JSON.parse(localStorage.getItem('flip.clon')).length }));
    assert.deepEqual([capturado.st.aim, capturado.st.current, capturado.keys, capturado.guardado], [false, 'C1', ['COPIAR', 'ABRIR', 'LOOKS1'], 1], 'tras capturar, el look queda puesto y guardado');
    assert.match(capturado.look.thumb || '', /^data:image\/jpeg;base64,/, 'con su miniatura para la galería');
    assert.ok(capturado.variantes.length === 1 && capturado.variantes[0] === capturado.look.name, 'y es una variante con su nombre: ' + capturado.look.name + ' / ' + JSON.stringify(capturado.variantes));
    assert.ok(capturado.look.score >= 45, 'aprendido de la cámara, con nota: ' + capturado.look.score);
    step('la cámara: apunta, captura y el look queda como variante', { nombre: capturado.look.name, nota: capturado.look.score });

    // ── 4 · ABRIR: de un archivo ──
    const file = path.join(os.tmpdir(), 'flip-clon-ref-' + process.pid + '.png');
    fs.writeFileSync(file, Buffer.from((await page.evaluate(() => clonRefs.dots().toDataURL('image/png'))).split(',')[1], 'base64'));
    await require('./lib/harness.cjs').aOpciones(page, '.clon-rapidas [data-clon="abrir"]');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.clon-rapidas [data-clon="abrir"]').click()]);
    await chooser.setFiles(file);
    await page.waitForFunction(() => flipClon.state().looks === 2 && !flipClon.state().busy, null, { timeout: 15000 });
    fs.unlinkSync(file);
    await page.waitForTimeout(1400);
    const abierto = await page.evaluate(() => ({ look: flipClon.looks()[1], st: flipClon.state() }));
    assert.deepEqual([abierto.look.name, abierto.look.screen.type, abierto.st.current], ['TRAMA ROSA', 'dot', 'C2'], 'el archivo abierto se clona y queda puesto');
    assert.match(await page.evaluate(() => document.getElementById('lcdLook').textContent), /^TRAMA ROSA$/, 'y la pantallita dice cuál es');
    assert.ok(Math.abs(abierto.look.screen.freq - 40) < 1.5, 'con su trama: ' + abierto.look.screen.freq);

    // ── 5 · Aplicar: por la cámara solo salen sus tintas, con su trama ──
    const salida = await page.evaluate(pal => {
      const g = document.createElement('canvas'); g.width = display.width; g.height = display.height;
      const c = g.getContext('2d', { willReadFrequently: true }); c.drawImage(display, 0, 0);
      const d = c.getImageData(0, 0, g.width, g.height).data;
      let hit = 0, n = 0, ink = 0;
      for (let i = 0; i < d.length; i += 4 * 7) { n++; const near = pal.map(p => Math.max(Math.abs(d[i] - p[0]), Math.abs(d[i + 1] - p[1]), Math.abs(d[i + 2] - p[2]))); if (Math.min(...near) < 26) hit++; if (near[0] < 26) ink++; }
      return { tintas: +(hit / n).toFixed(3), rosa: +(ink / n).toFixed(3), w: g.width, h: g.height };
    }, [INK.rosa, INK.crema]);
    assert.ok(salida.tintas > 0.9, 'la imagen de la cámara solo lleva las dos tintas: ' + JSON.stringify(salida));
    assert.ok(salida.rosa > 0.08 && salida.rosa < 0.92, 'y las dos, repartidas por la trama: ' + salida.rosa);
    // La foto sale con el mismo look.
    await page.evaluate(() => { window.__shot = null; window._downloadBlob = function (blob) { window.__shot = blob; }; });
    await page.locator('#deckShutter').click();
    await page.waitForFunction(() => window.__shot, null, { timeout: 15000 });
    const foto = await page.evaluate(async pal => {
      const bmp = await createImageBitmap(window.__shot), g = document.createElement('canvas'); g.width = bmp.width; g.height = bmp.height;
      const c = g.getContext('2d', { willReadFrequently: true }); c.drawImage(bmp, 0, 0);
      const d = c.getImageData(0, 0, g.width, g.height).data; let hit = 0, n = 0;
      for (let i = 0; i < d.length; i += 4 * 11) { n++; if (Math.min(...pal.map(p => Math.max(Math.abs(d[i] - p[0]), Math.abs(d[i + 1] - p[1]), Math.abs(d[i + 2] - p[2])))) < 30) hit++; }
      return { w: bmp.width, h: bmp.height, tintas: +(hit / n).toFixed(3) };
    }, [INK.rosa, INK.crema]);
    assert.ok(foto.tintas > 0.85 && foto.w >= 640, 'la foto lleva el look: ' + JSON.stringify(foto));
    step('aplica: solo sus tintas, en la vista y en la foto', { vista: salida.tintas, foto: foto.tintas, fotoPx: [foto.w, foto.h], ms: (await page.evaluate(() => flipClon.state().ms)) });

    // ── 6 · COPIAR otra vez vuelve a apuntar; los looks no pasan de cuatro; se recuerdan ──
    await require('./lib/harness.cjs').aOpciones(page, '.clon-rapidas [data-clon="copiar"]');
    await page.locator('.clon-rapidas [data-clon="copiar"]').click();
    await page.waitForTimeout(250);
    assert.deepEqual(await page.evaluate(() => [flipClon.state().aim, document.querySelector('.clon-rapidas [data-clon="copiar"]').textContent.trim()]), [true, 'CAPTURAR'], 'COPIAR vuelve a apuntar');
    await page.evaluate(() => { flipClon.aim(false); for (const n of ['pixel', 'poster', 'duotone']) flipClon.keep(flipClon.learn(clonRefs[n]())); });
    await page.waitForTimeout(500);
    const cuatro = await page.evaluate(() => ({ n: flipClon.looks().length, nombres: flipClon.looks().map(l => l.name), actual: camVariant, variantes: [...document.querySelectorAll('#deckVariants [data-variant]')].map(k => k.textContent.trim()), puesto: document.querySelector('#deckVariants [data-variant].is-on')?.textContent.trim() }));
    assert.deepEqual([cuatro.n, cuatro.nombres.slice(1), cuatro.variantes.length, cuatro.puesto], [5, ['TRAMA ROSA', 'PÍXEL TURQUESA', 'CARTEL ROJO', 'DUOTONO AZUL'], 4, 'DUOTONO AZUL'], 'se guardan todos; a la mano, en la fila, van cuatro (con el que está puesto): ' + JSON.stringify(cuatro));
    // el píxel por la cámara: bloques del tamaño medido
    await page.evaluate(() => { camVariant = flipClon.looks().find(l => l.name === 'PÍXEL TURQUESA').id; _applyCamState(); });
    await page.waitForTimeout(900);
    const bloques = await page.evaluate(() => { const g = document.createElement('canvas'); g.width = display.width; g.height = 1; const c = g.getContext('2d', { willReadFrequently: true }); c.drawImage(display, 0, Math.floor(display.height / 2), display.width, 1, 0, 0, display.width, 1); const d = c.getImageData(0, 0, g.width, 1).data; let runs = 0; for (let x = 1; x < g.width; x++) if (Math.abs(d[4 * x] - d[4 * x - 4]) + Math.abs(d[4 * x + 1] - d[4 * x - 3]) + Math.abs(d[4 * x + 2] - d[4 * x - 2]) > 24) runs++; return { cambios: runs, ancho: g.width }; });
    assert.ok(bloques.cambios >= 4 && bloques.cambios <= 40, 'una fila de la imagen cambia de color como mucho una vez por bloque (40 a lo ancho): ' + JSON.stringify(bloques));
    await page.reload();
    await page.waitForFunction(() => window.flipClon && window.flipShell, null, { timeout: 20000 });
    assert.equal(await page.evaluate(() => flipClon.looks().length), 5, 'los looks se recuerdan al recargar');
    step('los looks se guardan y se recuerdan; el píxel sale a su tamaño', { nombres: cuatro.nombres, bloques });

    // ── 6b · La galería: usar, nombrar, marcar, borrar y deshacer; caben cincuenta ──
    // (tras recargar: pasar la portada y volver a CLON, que es donde estaba)
    if (await page.evaluate(() => !document.getElementById('splash').classList.contains('hidden'))) await page.locator('#btnSplashOriginal').click();
    await page.waitForFunction(() => typeof vid !== 'undefined' && vid.videoWidth > 0, null, { timeout: 20000 });
    assert.equal(await page.evaluate(() => camFamily), 'CLON', 'y la cámara que estaba puesta');
    await page.waitForFunction(() => { const k = document.querySelector('.clon-rapidas [data-clon="galeria"]'); return !!k && (k.getBoundingClientRect().width > 0 || document.getElementById('cameraOptionsOpen').offsetWidth > 0); }, null, { timeout: 15000 });
    await page.waitForTimeout(700);
    await require('./lib/harness.cjs').aOpciones(page, '.clon-rapidas [data-clon="galeria"]');
    await page.locator('.clon-rapidas [data-clon="galeria"]').click();
    await page.waitForFunction(() => { const g = document.getElementById('clonGaleria'); return g && !g.hidden && g.getAnimations().every(a => a.playState !== 'running'); }, null, { timeout: 5000 });
    await page.waitForTimeout(150);
    const hoja = () => page.evaluate(() => { const g = document.getElementById('clonGaleria'), r = g.getBoundingClientRect(), v = document.getElementById('display').getBoundingClientRect(); return { abierta: !g.hidden, cuenta: document.getElementById('clonCuenta').textContent, cartas: [...g.querySelectorAll('.clon-carta')].map(c => c.querySelector('b').textContent + (c.classList.contains('is-on') ? '*' : '') + (c.classList.contains('is-fav') ? '★' : '')), nombre: document.getElementById('clonNombre').value, visorLibre: Math.round(r.top - v.top), cabe: r.left >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1, deshacer: !g.querySelector('.clon-deshacer').hidden, actual: camVariant, lcd: document.getElementById('lcdLook').textContent, fila: [...document.querySelectorAll('#deckVariants [data-variant]')].map(k => k.textContent.trim()) }; });
    let g = await hoja();
    assert.deepEqual([g.abierta, g.cuenta, g.cartas.length, g.cabe], [true, '5 / 50', 5, true], 'la galería se abre con todos los looks: ' + JSON.stringify(g));
    assert.ok(g.visorLibre > 120, 'y deja el visor a la vista (' + g.visorLibre + ' px): lo que se toca se ve en vivo');
    assert.ok(g.cartas.filter(c => c.endsWith('*')).length === 1 && g.nombre === g.cartas.find(c => c.endsWith('*')).slice(0, -1), 'el que está puesto va marcado y con su nombre arriba: ' + JSON.stringify(g.cartas));
    // cada tarjeta dice de qué clase es (su sello) y con qué pinta (su franja); la estrella no es un botón de la tarjeta
    const cartas = await page.evaluate(() => [...document.querySelectorAll('.clon-carta')].map(c => ({ nombre: c.querySelector('b').textContent, tipo: c.querySelector('.clon-tipo').dataset.tipo, firma: /gradient/.test(c.querySelector('.clon-firma').style.background), botones: c.querySelectorAll('button').length, alto: Math.round(c.getBoundingClientRect().height) })));
    assert.deepEqual(Object.fromEntries(cartas.map(c => [c.nombre, c.tipo])), { [cuatro.nombres[0]]: cartas.find(c => c.nombre === cuatro.nombres[0]).tipo, 'TRAMA ROSA': 'trama', 'PÍXEL TURQUESA': 'pixel', 'CARTEL ROJO': 'cartel', 'DUOTONO AZUL': 'duotono' }, 'cada tarjeta lleva el sello de su clase');
    assert.ok(cartas.every(c => c.firma && c.botones === 0 && c.alto > 100 && c.alto < 160), 'con su franja de color, y sin botones dentro: ' + JSON.stringify(cartas.map(c => c.alto)));
    // usar uno que no estaba a la mano: se pone en la cámara y pasa a la fila
    const viejo = cuatro.nombres[0];
    assert.ok(!g.fila.includes(viejo), 'el más viejo no estaba en la fila');
    await page.locator('.clon-carta', { hasText: viejo }).click();
    await page.waitForTimeout(350);
    g = await hoja();
    assert.ok(g.abierta && g.lcd.includes(viejo) && g.fila.includes(viejo) && g.fila.length === 4 && g.nombre === viejo, 'tocar un look lo pone en la cámara sin cerrar la galería: ' + JSON.stringify(g));
    // nombrarlo
    await page.locator('#clonNombre').fill('mi cartel favorito de siempre');
    await page.locator('#clonNombre').press('Enter');
    await page.waitForTimeout(300);
    g = await hoja();
    assert.ok(g.nombre === 'MI CARTEL FAVORITO' && g.lcd.includes('MI CARTEL FAVORITO') && g.cartas.includes('MI CARTEL FAVORITO*'), 'el nombre se cambia (en mayúsculas y recortado a 18): ' + JSON.stringify([g.nombre, g.lcd]));
    await page.locator('#clonNombre').fill('   ');
    await page.locator('#clonNombre').press('Enter');
    assert.equal((await hoja()).nombre, 'MI CARTEL FAVORITO', 'un nombre vacío no borra el que tenía');
    // favorito: la estrella está en el inspector, lejos de BORRAR; la tarjeta no salta de sitio hasta reabrir
    const hueco = await page.evaluate(() => { const a = document.querySelector('[data-clon="fav"]').getBoundingClientRect(), b = document.querySelector('[data-clon="borrar"]').getBoundingClientRect(); return Math.round(b.left - a.right); });
    assert.ok(hueco > 150, 'la estrella y BORRAR, separados (' + hueco + ' px)');
    const antesFav = (await hoja()).cartas.map(c => c.replace(/[*★]/g, ''));
    await page.locator('.clon-carta', { hasText: 'PÍXEL TURQUESA' }).click();
    await page.locator('[data-clon="fav"]').click();
    await page.waitForTimeout(250);
    g = await hoja();
    assert.deepEqual(g.cartas.map(c => c.replace(/[*★]/g, '')), antesFav, 'al marcarla, la tarjeta no salta de sitio bajo el dedo');
    assert.ok(g.cartas.includes('PÍXEL TURQUESA*★'), 'y lleva su estrella: ' + JSON.stringify(g.cartas));
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    await require('./lib/harness.cjs').aOpciones(page, '.clon-rapidas [data-clon="galeria"]');
    await page.locator('.clon-rapidas [data-clon="galeria"]').click(); await page.waitForTimeout(300);
    // de fábrica, por nombre: con cincuenta looks es como se encuentra uno (la estrella no cambia el sitio)
    g = await hoja();
    assert.deepEqual(g.cartas, ['CARTEL ROJO', 'DUOTONO AZUL', 'MI CARTEL FAVORITO', 'PÍXEL TURQUESA*★', 'TRAMA ROSA'], 'al reabrir, en orden alfabético: ' + JSON.stringify(g.cartas));
    // borrar un favorito pide dos toques (sin diálogo); deshacer lo devuelve
    await page.locator('[data-clon="borrar"]').click();
    await page.waitForTimeout(200);
    g = await hoja();
    assert.ok(g.cuenta === 'LOOKS · 5 / 50'.replace('LOOKS · ', '') && (await page.locator('[data-clon="borrar"]').textContent()) === '¿BORRAR?', 'un favorito no se borra al primer toque: ' + JSON.stringify(g.cuenta));
    await page.locator('[data-clon="borrar"]').click();
    await page.waitForTimeout(300);
    g = await hoja();
    assert.ok(g.cuenta === '4 / 50' && g.deshacer && !g.cartas.some(c => c.startsWith('PÍXEL')) && g.actual !== 'NUEVO', 'el segundo toque lo borra y ofrece deshacer: ' + JSON.stringify(g));
    // se cierra la galería con el borrado pendiente: se puede deshacer desde la píldora del visor
    await page.keyboard.press('Escape'); await page.waitForTimeout(250);
    const pildora = await page.evaluate(() => { const p = document.getElementById('clonPildora'), r = p.getBoundingClientRect(), v = document.getElementById('display').getBoundingClientRect(); return { visible: !p.hidden, texto: p.textContent, dentro: r.top >= v.top && r.bottom <= v.bottom + 2 && r.left >= 0 && r.right <= innerWidth }; });
    assert.ok(pildora.visible && /BORRADO · PÍXEL TURQUESA/.test(pildora.texto) && /DESHACER/.test(pildora.texto) && pildora.dentro, 'cerrada la galería, deshacer sigue a la mano sobre el visor: ' + JSON.stringify(pildora));
    await page.locator('#clonPildora [data-pildora="deshacer"]').click();
    await page.waitForTimeout(300);
    assert.deepEqual(await page.evaluate(() => [flipClon.looks().length, flipClon.looks().some(l => l.name === 'PÍXEL TURQUESA' && l.fav), document.getElementById('lcdLook').textContent.includes('PÍXEL TURQUESA'), document.getElementById('clonPildora').hidden]), [5, true, true, true], 'deshacer lo devuelve, con su estrella y puesto');
    // un look sin estrella se borra de un toque
    await require('./lib/harness.cjs').aOpciones(page, '.clon-rapidas [data-clon="galeria"]');
    await page.locator('.clon-rapidas [data-clon="galeria"]').click(); await page.waitForTimeout(300);
    await page.locator('.clon-carta', { hasText: 'DUOTONO AZUL' }).click();
    await page.locator('[data-clon="borrar"]').click();
    await page.waitForTimeout(300);
    g = await hoja();
    assert.ok(g.cuenta === '4 / 50' && g.deshacer, 'sin estrella, un toque: ' + JSON.stringify(g.cuenta));
    await page.locator('#clonGaleria [data-clon="deshacer"]').click();
    await page.waitForTimeout(300);
    g = await hoja();
    assert.ok(g.cuenta === '5 / 50' && !g.deshacer && g.cartas.includes('DUOTONO AZUL*'), 'y deshacer lo devuelve, puesto: ' + JSON.stringify(g));
    // caben cincuenta; al llegar el 51 sale el más viejo sin estrella (y se puede deshacer); si todos son favoritos, no se pisa ninguno
    const lleno = await page.evaluate(() => {
      const base = flipClon.looks().find(l => l.name === 'CARTEL ROJO');
      const copia = nombre => { const c = JSON.parse(JSON.stringify(base)); c.name = nombre; c.fav = false; return c; };
      for (let i = 0; i < 45; i++) flipClon.keep(copia('COPIA ' + i));
      const antes = flipClon.looks().map(l => l.name);
      flipClon.fav(flipClon.looks()[0].id, true);                    // el más viejo, protegido
      const entra = flipClon.keep(copia('EL 51'));
      const ahora = flipClon.looks().map(l => l.name);
      const vuelve = flipClon.restore(), tras = flipClon.looks().map(l => l.name);
      for (const l of flipClon.looks()) flipClon.fav(l.id, true);
      const sinSitio = flipClon.keep(copia('EL QUE NO CABE'));
      for (const l of flipClon.looks().slice(2)) flipClon.fav(l.id, false);
      return { max: flipClon.MAX, antes: antes.length, ahora: ahora.length, salio: antes.filter(n => !ahora.includes(n)), primero: ahora[0], ultimo: ahora[ahora.length - 1], entra: !!entra, vuelve: vuelve && vuelve.name, tras: [tras.length, tras.includes('EL 51'), tras.includes('TRAMA ROSA')], sinSitio, total: flipClon.looks().length, fila: [...document.querySelectorAll('#deckVariants [data-variant]')].length, bytes: localStorage.getItem('flip.clon').length };
    });
    assert.deepEqual([lleno.max, lleno.antes, lleno.ahora, lleno.ultimo, lleno.fila], [50, 50, 50, 'EL 51', 4], 'caben cincuenta y la fila sigue con cuatro: ' + JSON.stringify(lleno));
    assert.ok(lleno.salio.length === 1 && lleno.salio[0] === 'TRAMA ROSA' && lleno.primero === 'MI CARTEL FAVORITO', 'al llegar el 51 sale el más viejo sin estrella: ' + JSON.stringify(lleno.salio));
    assert.deepEqual([lleno.vuelve, lleno.tras], ['TRAMA ROSA', [50, false, true]], 'y deshacer devuelve al que salió y quita al que entró');
    assert.deepEqual([lleno.sinSitio, lleno.total], [null, 50], 'con cincuenta favoritos no se pisa ninguno: el nuevo no se guarda');
    assert.ok(lleno.bytes < 600000, 'cincuenta looks con miniatura pesan poco: ' + lleno.bytes + ' caracteres');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
    assert.equal((await hoja()).abierta, false, 'Escape la cierra');
    // la mascota mira hacia arriba mientras la galería está abierta
    await require('./lib/harness.cjs').aOpciones(page, '.clon-rapidas [data-clon="galeria"]');
    await page.locator('.clon-rapidas [data-clon="galeria"]').click(); await page.waitForTimeout(250);
    assert.equal(await page.evaluate(() => document.getElementById('deckShutter').classList.contains('hojea')), true, 'con la galería abierta, la mascota la mira');
    await page.keyboard.press('Escape'); await page.waitForTimeout(250);
    assert.equal(await page.evaluate(() => document.getElementById('deckShutter').classList.contains('hojea')), false);
    step('la galería: usar, nombrar, favorito, borrar y deshacer; cincuenta looks, por nombre', { cuenta: lleno.ahora, pesa: lleno.bytes, visorLibre: g.visorLibre });

    // ── 7 · En la piel OBJETO: sus teclas, en una fila del aparato ──
    const objeto = await openFlip(browser, { piel: 'objeto', sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 30 } });
    await objeto.page.waitForTimeout(600);
    await pickCamera(objeto.page, 'CLON');
    await objeto.page.waitForFunction(() => camFamily === 'CLON');
    await objeto.page.waitForTimeout(600);
    const fila = await objeto.page.evaluate(() => {
      const row = document.querySelector('.clon-teclas');
      const keys = [...row.querySelectorAll('button')].filter(k => k.getBoundingClientRect().width);
      const boxes = keys.map(k => k.getBoundingClientRect());
      return { visible: boxes.length > 0 && boxes.every(r => r.height > 20 && Math.abs(r.top - boxes[0].top) <= 1),
        teclas: keys.map(k => k.textContent.trim()), cabe: boxes.every(r => r.right <= innerWidth + 1),
        banda: [...document.querySelectorAll('.clon-rapidas button')].some(k => k.getBoundingClientRect().width) ? 'visible' : 'none'  };
    });
    // (BUSCAR la pone referencias.js junto a ABRIR: buscar una referencia fuera de FLIP; la prueba en referencias.cjs)
    assert.deepEqual(fila, { visible: true, teclas: ['CAPTURAR', 'ABRIR', 'BUSCAR', 'LOOKS0'], cabe: true, banda: 'none' }, 'en OBJETO, sus teclas en una fila del aparato');
    await require('./lib/harness.cjs').aOpciones(objeto.page, '.clon-teclas [data-clon="copiar"]');
    await objeto.page.locator('.clon-teclas [data-clon="copiar"]').click();
    await objeto.page.waitForFunction(() => flipClon.state().looks === 1 && !flipClon.state().busy, null, { timeout: 15000 });
    await require('./lib/harness.cjs').aOpciones(objeto.page, '.clon-teclas [data-clon="galeria"]');
    await objeto.page.locator('.clon-teclas [data-clon="galeria"]').click();
    await objeto.page.waitForTimeout(350);
    const charola = await objeto.page.evaluate(() => { const g = document.getElementById('clonGaleria'), r = g.getBoundingClientRect(); return { abierta: !g.hidden, cartas: g.querySelectorAll('.clon-carta').length, cabe: r.left >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1, redonda: parseFloat(getComputedStyle(g).borderTopLeftRadius) > 10 }; });
    assert.deepEqual(charola, { abierta: true, cartas: 1, cabe: true, redonda: true }, 'y la galería, con la piel del aparato');
    // la tecla FIGURA: no existe en un look sin fondo liso; en uno con fondo aparece, cabe y recorta en vivo
    await objeto.page.evaluate(() => flipClon.gallery(false));
    await objeto.page.waitForTimeout(450);
    await objeto.page.addScriptTag({ path: path.join(__dirname, 'lib', 'clon-estilos.js') });
    const sinFondo = await objeto.page.evaluate(() => ({ oculta: document.querySelector('.clon-teclas [data-clon="figura"]').hidden, figura: flipClon.state().figure }));
    assert.deepEqual(sinFondo, { oculta: true, figura: null }, 'en un look sin fondo liso no hay tecla FIGURA');
    await objeto.page.evaluate(() => {
      const E = clonEstilos, look = flipClon.keep(flipClon.learn(E.styled(E.scenes.retrato(384), E.recipes.neon), 384, 384));
      flipClon.use(look.id);
      // (un detector de mentira: «hay una persona» en el centro del cuadro)
      window.__cara = true;
      flipSilhouette.use(input => { const w = 64, h = Math.max(8, Math.round(64 * input.height / input.width)), data = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (((x / w - 0.5) / 0.22) ** 2 + ((y / h - 0.5) / 0.34) ** 2 < 1) data[y * w + x] = 1; return { data, width: w, height: h, faces: window.__cara ? [[0.42, 0.3, 0.58, 0.46, 0.9]] : [] }; });
    });
    await objeto.page.waitForTimeout(500);
    await aLaVista(objeto.page, '.clon-teclas [data-clon="figura"]');
    const antes = await objeto.page.evaluate(() => { const row = document.querySelector('.clon-teclas'), key = row.querySelector('[data-clon="figura"]'), r = row.closest('#cameraQuick').getBoundingClientRect(), kr = key.getBoundingClientRect(); return { visible: !key.hidden && kr.width > 20 && kr.height > 20, cabe: r.right <= innerWidth + 1 && kr.right <= innerWidth + 1, puesta: key.getAttribute('aria-pressed'), figura: (({ on, cut, share }) => ({ on, cut, share }))(flipClon.state().figure) }; });
    assert.deepEqual(antes, { visible: true, cabe: true, puesta: 'false', figura: { on: false, cut: false, share: 0 } }, 'en un look de fondo liso, la tecla FIGURA aparece (apagada) y cabe: ' + JSON.stringify(antes));
    await require('./lib/harness.cjs').aOpciones(objeto.page, '.clon-teclas [data-clon="figura"]');
    await objeto.page.locator('.clon-teclas [data-clon="figura"]').click();
    await objeto.page.waitForFunction(() => { const f = flipClon.state().figure; return f && f.on && f.cut; }, null, { timeout: 8000 });
    const puesta = await objeto.page.evaluate(() => {
      const g = document.createElement('canvas'); g.width = 64; g.height = 48; const c = g.getContext('2d', { willReadFrequently: true }); c.drawImage(display, 0, 0, 64, 48);
      const d = c.getImageData(0, 0, 64, 48).data, at = (x, y) => Math.max(d[4 * (y * 64 + x)], d[4 * (y * 64 + x) + 1], d[4 * (y * 64 + x) + 2]);
      let centro = 0; for (let y = 16; y < 32; y++) for (let x = 26; x < 38; x++) centro = Math.max(centro, at(x, y));
      return { figura: flipClon.state().figure, tecla: document.querySelector('.clon-teclas [data-clon="figura"]').getAttribute('aria-pressed'), esquinas: [at(2, 2), at(61, 2), at(2, 45), at(61, 45)], centro, guardada: JSON.parse(localStorage.getItem('flip.clon')).some(l => l.figure) };
    });
    assert.ok(puesta.tecla === 'true' && puesta.guardada && puesta.figura.share > 0.05, 'al tocarla queda puesta, guardada con el look, y hay persona en cuadro: ' + JSON.stringify(puesta.figura));
    assert.ok(puesta.esquinas.every(v => v <= 6) && puesta.centro > 60, 'en el visor, fuera de la persona está el negro del fondo y dentro hay imagen: ' + JSON.stringify([puesta.esquinas, puesta.centro]));
    // la persona se va (ya no hay cara): se la sigue unos segundos y luego la cámara vuelve a repartir por luz
    await objeto.page.evaluate(() => { window.__cara = false; });
    await objeto.page.waitForTimeout(1500);
    const siguiendo = await objeto.page.evaluate(() => flipClon.state().figure.cut);
    await objeto.page.waitForFunction(() => !flipClon.state().figure.cut, null, { timeout: 9000 });
    assert.equal(siguiendo, true, 'sin cara un momento (se dio la vuelta), la figura se sigue');
    await objeto.page.evaluate(() => { window.__cara = true; });
    await objeto.page.waitForFunction(() => flipClon.state().figure.cut, null, { timeout: 6000 });
    assert.deepEqual(objeto.errors, []);
    step('piel OBJETO: captura con sus teclas y abre su galería; FIGURA aparece solo con fondo liso y recorta en vivo', { ...fila, figura: puesta.figura });

    assert.deepEqual(errors, []);
    console.log('CLON PASS');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
