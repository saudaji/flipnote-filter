// FILM: la película revelada paso a paso (docs/film.js): negativos de color y de plata copiados en
// papel, diapositivas vistas a contraluz y películas experimentales. Se prueba con cartas de las que
// se sabe qué tienen que dar. Lo que tiene que seguir siendo verdad:
//   · LA ESCALA DE GRISES sale gris de punta a punta, con el gris medio en el 18 %, y la gráfica da
//     lo mismo que la cuenta de referencia (la física, sin GPU);
//   · EL MARGEN: con EXPOSICIÓN de −2 a +2 pasos el gris medio no se mueve (la ampliadora lo centra)
//     y las luces no se queman de golpe;
//   · EL COLOR: un color puro no se deslava ni cambia de familia, y la piel no se va al amarillo;
//   · LA HALACIÓN: una luz sobre negro deja un halo, rojo antes que verde y azul; mucho en la película
//     de cine sin capa antihalo y casi nada en las otras; y no inventa luz (lo que da, lo quita);
//   · EL GRANO: se ve, es mayor cuanto más chico el formato, cambia con la densidad y se puede quitar;
//   · NEGRO HONDO Y GRANO PROFUNDO: las de color dejan el negro tan hondo como las de blanco y negro,
//     y su grano mueve la luz más que el color (las capas lo comparten);
//   · CINE CHICO (SÚPER 8 y SÚPER 16): el cuadro es tan pequeño que el grano se dibuja cristal a
//     cristal (sueltos donde llegó poca luz), la emulsión quita nitidez, y el tono no se mueve;
//   · EL OBTURADOR DE CINE (vídeo): lo que se mueve deja estela a lo largo de su camino, lo quieto no
//     cambia y el ruido del sensor no se toma por movimiento;
//   · EMPUJE y PAPEL mueven el contraste hacia donde dicen; en color el empuje cruza las capas (sombras
//     frías, luces cálidas) y la diapositiva empujada pierde negro;
//   · LUZ (solo color): la luz de la escena expone cada capa de más o de menos; el blanco y negro no la tiene;
//   · LUCES (solo color): las luces ruedan hacia el blanco sin brincar, la piel que la cámara recortó no se
//     vuelve blanco plano ni se va al amarillo, lo blanco sigue blanco y el gris en su sitio; LUCES 0 deja las
//     duras de antes; vale igual en visor, foto y vídeo, se guarda, y el blanco y negro no cambia ni un punto;
//   · LA HALACIÓN EN ANILLO (color): alrededor de una luz chica, un aro del radio del rebote en el soporte;
//   · PAPEL · SALA (negativos de color): la copia de proyección deja el gris al 18 % y no aplasta −2 pasos;
//   · NITIDEZ POR CAPA de ½ CUADRO en adelante (color, en foto): la capa roja es la más suave;
//   · EL GRANO baja con el formato en los seis, a tamaño de visor y de foto, y en color no levanta el negro;
//   · CADA PELÍCULA ES LO QUE DICE: el blanco y negro no tiene color y cambia con FILTRO y VIRADO; la
//     ortocromática no ve el rojo; la diapositiva tiene más color y EXPOSICIÓN la aclara de verdad; la
//     que no se blanqueó casi no tiene color; la cruzada tiñe luces y sombras al revés; el rollo al
//     revés sale naranja; y la de colores cambiados vuelve púrpura el verde;
//   · LOS CAJONES: la tira de cámaras va en tres (FILM · DIGITAL · CUSTOM); cada uno enseña solo las
//     suyas y recuerda su última cámara; en FILM cada película es una diapositiva;
//   · LA CÁMARA: sus películas y sus perillas (cada película enseña las que le tocan); lo ajustado se
//     guarda; toma la foto; grabando vídeo revela una sola vez por cuadro; y al cambiar de cámara
//     suelta la gráfica.
//   FLIP_URL=http://127.0.0.1:8760 node tests/film.cjs
'use strict';
const assert = require('node:assert/strict');
const { launch, openFlip, cierraPrimera, pickCamera, abreCatalogo } = require('./lib/harness.cjs');
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));

(async () => {
  const browser = await launch();
  try {
    const { page, errors } = await openFlip(browser, { sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 30 } });
    await page.waitForTimeout(600);
    await page.evaluate(() => localStorage.removeItem('flip.film'));
    await cierraPrimera(page);
    await pickCamera(page, 'FILM', 'RETRATO400');
    await page.waitForFunction(() => window.flipFilm && !_flipPendingCamera('FILM'));
    await pickCamera(page, 'DSI', 'STD');
    // El equipo de medida, en la página: cartas de parches y lectura del revelado en luz lineal.
    await page.evaluate(() => {
      const toLin = v => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
      const toSrc = v => Math.round(255 * Math.pow(Math.max(0, Math.min(1, v)), 1 / 2.2));       // (codificación histórica de esta carta, también al ensayar sRGB)
      window.filmKit = {
        toLin, toSrc,
        // Una carta de parches (colores en luz lineal), cada uno de 40 × 40.
        chart(colors) { const c = document.createElement('canvas'); c.width = 40 * colors.length; c.height = 40; const x = c.getContext('2d'); colors.forEach((rgb, i) => { x.fillStyle = 'rgb(' + rgb.map(toSrc).join(',') + ')'; x.fillRect(i * 40, 0, 40, 40); }); return c; },
        // Revela y devuelve la media (lineal) del centro de cada parche.
        patches(colors, options) {
          flipFilm.develop(this.chart(colors), { grain: false, ...options });
          const r = flipFilm.read();
          return colors.map((_, i) => { const sum = [0, 0, 0]; let n = 0; for (let y = 12; y < 28; y++) for (let x = i * 40 + 12; x < i * 40 + 28; x++) { const o = (y * r.w + x) * 4; for (let c = 0; c < 3; c++) sum[c] += toLin(r.data[o + c]); n++; } return sum.map(v => +(v / n).toFixed(4)); });
        },
        gray: ev => { const v = Math.min(1, 0.18 * Math.pow(2, ev)); return [v, v, v]; },
        oklab([r, g, b]) { const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b); return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]; },
      };
    });

    // ── 1 · La escala de grises ──
    const wedge = await page.evaluate(() => {
      const evs = [-5, -4, -3, -2, -1, 0, 1, 2], P = flipFilm.physics, out = {};
      for (const stock of Object.keys(P.STOCKS)) {
        const film = P.prepare(stock, { push: 0 }), table = P.printTable(film);
        // El canvas entrega códigos de cámara. A +2 EV el gris de plata ya
        // activa el rescate de altas luces, ausente en la entrada lineal.
        const colors = evs.map(filmKit.gray);
        const ref = colors.map(rgb => {
          const point = P.F83?.entrada || P.F83?.foco
            ? P.developCode(film, table, rgb.map(v => filmKit.toSrc(v) / 255), 0)
            : P.develop(film, table, rgb, 0);
          return point.print.map(v => +v.toFixed(4));
        });
        out[stock] = { gpu: filmKit.patches(colors, { stock }), ref };
      }
      return { evs, out, srgb: !!P.F83?.entrada, state: flipFilm.state() };
    });
    assert.ok(wedge.state.gl && wedge.state.float && !wedge.state.failed, 'revela en la gráfica, con precisión flotante: ' + JSON.stringify(wedge.state));
    // Las que tiñen el gris a propósito (es su carácter) y la que ni siquiera lo centra (el rollo al revés).
    const TINTED = ['CALIDO200', 'CALLE400', 'AMBAR160', 'CRUZADO100', 'REVES200'];
    const SLIDES = ['VIVA50', 'REPORTAJE64'];
    assert.equal(Object.keys(wedge.out).length, 17, 'las diecisiete películas');
    for (const [stock, { gpu, ref }] of Object.entries(wedge.out)) {
      const mid = gpu[5], lum = gpu.map(p => (p[0] + p[1] + p[2]) / 3);
      if (stock !== 'REVES200') assert.ok(Math.abs(lum[5] - 0.18) < 0.02, stock + ': el gris medio sale al 18 %: ' + mid);
      // (en los negros más hondos de una diapositiva ya no queda escalón de 8 bits que los separe)
      for (let i = 1; i < lum.length; i++) assert.ok(i < 3 ? lum[i] >= lum[i - 1] : lum[i] > lum[i - 1], stock + ': la escala sube siempre: ' + lum.map(v => v.toFixed(3)));
      // gris de punta a punta
      // (en los tonos más oscuros un escalón de 8 bits ya es un 5 %: ahí se mira la diferencia absoluta)
      const tint = Math.max(...gpu.map(p => (Math.max(...p) - Math.min(...p)) / Math.max(0.06, (p[0] + p[1] + p[2]) / 3)));
      // (una diapositiva no tiene máscara ni copia que la limpie: sus sombras se van un pelo al cian)
      if (!TINTED.includes(stock)) assert.ok(tint < (SLIDES.includes(stock) ? 0.12 : 0.07), stock + ': los grises no se tiñen: ' + tint.toFixed(3) + ' ' + JSON.stringify(gpu));
      // la gráfica y la cuenta de referencia dan lo mismo (la referencia, recortada a lo que una pantalla enseña)
      const gap = Math.max(...gpu.map((p, i) => Math.max(...p.map((v, c) => Math.abs(v - Math.min(1, Math.max(0, ref[i][c])))))));
      assert.ok(gap < 0.02, stock + ': la gráfica coincide con la referencia: ' + gap.toFixed(4));
      // contraste: de −1 a +1 pasos, más de lo que entra salvo en la película de cine suave
      // (FILM 83 lee la carta como sRGB: entre esos dos grises hay 1,95 pasos de luz, no 2; se divide entre los que hay)
      const luz = v => { const c = Math.round(255 * v ** (1 / 2.2)) / 255; return wedge.srgb ? (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4) : v; };
      const gamma = Math.log(lum[6] / lum[4]) / Math.log(luz(0.36) / luz(0.09));
      // (FINO 100: 1,72 de la copia; con el negro de laboratorio —que ancla el 18 % y baja lo de abajo— queda en 1,80)
      assert.ok(stock === 'BNFINO100' ? Math.abs(gamma - 1.80) < 0.04 : gamma > 0.85 && gamma < 1.7, stock + ': contraste razonable: ' + gamma.toFixed(2));
    }
    step('la escala de grises sale gris, con el gris medio al 18 %, y la gráfica coincide con la referencia', Object.fromEntries(Object.entries(wedge.out).map(([k, v]) => [k, v.gpu.map(p => +((p[0] + p[1] + p[2]) / 3).toFixed(3))])));

    // ── 2 · El margen de exposición ──
    const latitude = await page.evaluate(() => [-2, -1, 0, 1, 2].map(ev => ({ ev, p: filmKit.patches([filmKit.gray(-3), filmKit.gray(0), filmKit.gray(1.5), filmKit.gray(2.4)], { stock: 'RETRATO400', ev }) })));
    for (const { ev, p } of latitude) {
      assert.ok(Math.abs(p[1][1] - 0.18) < 0.025, 'con ' + ev + ' pasos el gris medio sigue al 18 %: ' + p[1]);
      assert.ok(p[3][1] > p[2][1] + 0.03, 'con ' + ev + ' pasos las luces aún se distinguen: ' + [p[2][1], p[3][1]]);
      assert.ok(p[0][1] < 0.07, 'con ' + ev + ' pasos las sombras siguen oscuras: ' + p[0][1]);
    }
    // sobreexponer abre las sombras (el negativo las saca del pie); subexponer las aplasta
    assert.ok(latitude[0].p[0][1] > latitude[4].p[0][1] * 1.4, 'subexpuesto, el negro se levanta (la copia tira del pie): ' + [latitude[0].p[0][1], latitude[4].p[0][1]]);
    step('con EXPOSICIÓN de −2 a +2 el gris medio no se mueve y las luces aguantan', latitude.map(l => l.ev + ': ' + l.p.map(p => p[1].toFixed(3)).join(' ')));

    // ── 3 · El color ──
    const colour = await page.evaluate(() => {
      const lin = rgb => rgb.map(v => Math.pow(v / 255, 2.2));
      const P = { rojo: [175, 54, 60], verde: [70, 148, 73], azul: [56, 61, 150], amarillo: [231, 199, 31], magenta: [187, 86, 149], piel: [194, 150, 130], pielOscura: [115, 82, 68], follaje: [87, 108, 67], naranja: [214, 126, 44] };
      const ins = Object.values(P).map(lin), out = {};
      for (const stock of ['RETRATO400', 'CALIDO200', 'CINE500T']) {
        const got = filmKit.patches(ins, { stock });
        out[stock] = Object.keys(P).map((name, i) => { const a = filmKit.oklab(ins[i]), b = filmKit.oklab(got[i]); return { name, chroma: +(Math.hypot(b[1], b[2]) / Math.hypot(a[1], a[2])).toFixed(2), hue: Math.round(((Math.atan2(b[2], b[1]) - Math.atan2(a[2], a[1])) * 180 / Math.PI + 540) % 360 - 180) }; });
      }
      return out;
    });
    for (const [stock, rows] of Object.entries(colour)) {
      for (const row of rows) {
        assert.ok(row.chroma > 0.8 && row.chroma < 1.6, stock + ' · ' + row.name + ': ni deslavado ni chillón: ×' + row.chroma);
        assert.ok(Math.abs(row.hue) < (stock === 'CALIDO200' ? 20 : 14), stock + ' · ' + row.name + ': sigue siendo su color: ' + row.hue + '°');
      }
    }
    const mean = stock => colour[stock].reduce((s, r) => s + r.chroma, 0) / colour[stock].length;
    assert.ok(mean('CALIDO200') > mean('RETRATO400') + 0.04, 'la película de diario tiene más color que la de retrato: ' + [mean('CALIDO200'), mean('RETRATO400')].map(v => v.toFixed(2)));
    step('los colores puros no se deslavan ni cambian de familia; la piel no se va al amarillo', Object.fromEntries(Object.entries(colour).map(([k, rows]) => [k, rows.map(r => r.name + ' ×' + r.chroma + ' ' + r.hue + '°').join(', ')])));

    // ── 4 · La halación ──
    const halo = await page.evaluate(() => {
      const W = 480, H = 320, c = document.createElement('canvas'); c.width = W; c.height = H;
      const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, W, H); x.fillStyle = '#fff'; x.beginPath(); x.arc(W / 2, H / 2, 40, 0, 7); x.fill();
      const out = {};
      for (const stock of ['CINE500T', 'RETRATO400']) {
        // (modo 2: la exposición que le llega a cada capa, en log10 H; 0…1 son −3…+3)
        flipFilm.develop(c, { stock, grain: false, format: 3, mode: 2 });
        const e = flipFilm.read(), at = r => { const o = ((H / 2) * W + Math.round(W / 2 + r)) * 4; return [0, 1, 2].map(k => +(e.data[o + k] / 255 * 6 - 3).toFixed(2)); };
        flipFilm.develop(c, { stock, grain: false, format: 3 });
        const p = flipFilm.read(), ring = r => { const o = ((H / 2) * W + Math.round(W / 2 + r)) * 4; return [0, 1, 2].map(k => +filmKit.toLin(p.data[o + k]).toFixed(4)); };
        out[stock] = { expo: { near: at(46), far: at(120) }, print: { near: ring(46), mid: ring(52), far: ring(150), centre: ring(0) } };
      }
      return out;
    });
    const cine = halo.CINE500T, retrato = halo.RETRATO400;
    assert.ok(cine.expo.near[0] > cine.expo.near[1] + 0.3 && cine.expo.near[1] > cine.expo.near[2] + 0.3, 'el halo llega más a la capa roja, luego a la verde, luego a la azul: ' + cine.expo.near);
    assert.ok(cine.print.near[0] > 0.045 && cine.print.near[0] > cine.print.near[1] * 1.6 && cine.print.near[0] > cine.print.near[2] * 2.5, 'pegado a la luz, el halo es rojo: ' + cine.print.near);
    assert.ok(cine.print.far[0] < 0.03, 'lejos de la luz no hay halo: ' + cine.print.far);
    assert.ok(retrato.print.near[0] < cine.print.near[0] * 0.5, 'la película con capa antihalo casi no lo tiene: ' + [retrato.print.near[0], cine.print.near[0]]);
    assert.ok(cine.print.centre.every(v => v > 0.85), 'la luz sigue blanca en su centro: ' + cine.print.centre);
    step('la halación: halo rojo alrededor de la luz en CINE 500T, casi nada en RETRATO 400', { cine: cine.print, retrato: retrato.print.near });

    // ── 5 · El grano ──
    const grain = await page.evaluate(() => {
      // (una tira de 1024 de ancho: en medio cuadro —el formato 2— cada punto son 23 micras de película, como en una foto)
      const W = 1024, H = 256, flat = v => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); const s = Math.round(255 * Math.pow(v, 1 / 2.2)); x.fillStyle = `rgb(${s},${s},${s})`; x.fillRect(0, 0, W, H); return c; };
      const sd = (canvas, options) => {
        flipFilm.develop(canvas, { stock: 'RETRATO400', ...options });
        const r = flipFilm.read(); let n = 0, sum = 0, sq = 0;
        for (let y = 20; y < H - 20; y++) for (let x = 20; x < W - 20; x++) { const v = r.data[(y * W + x) * 4 + 1] / 255; sum += v; sq += v * v; n++; }
        return +Math.sqrt(Math.max(0, sq / n - (sum / n) ** 2)).toFixed(4);
      };
      const mid = flat(0.18);
      return {
        off: sd(mid, { grain: false, format: 3 }), formats: [2, 3, 4, 5].map(format => sd(mid, { grain: true, format })),
        tones: [0.01, 0.18, 0.7].map(v => sd(flat(v), { grain: true, format: 2 })),
        pushed: sd(mid, { grain: true, format: 2, push: 2 }), plain: sd(mid, { grain: true, format: 2, push: 0 }),
        seeds: [1.1, 2.2].map(seed => { flipFilm.develop(mid, { stock: 'RETRATO400', format: 2, seed }); const r = flipFilm.read(); return r.data[(128 * W + 128) * 4 + 1]; }),
      };
    });
    assert.ok(grain.off < 0.004, 'sin grano, un gris liso sale liso: ' + grain.off);
    assert.ok(grain.formats[0] > 0.012, 'en medio cuadro el grano se ve: ' + grain.formats[0]);
    for (let i = 1; i < 4; i++) assert.ok(grain.formats[i] < grain.formats[i - 1] * 0.85, 'cuanto mayor el formato, menos grano: ' + grain.formats);
    assert.ok(grain.tones[1] > grain.tones[0] * 1.3, 'el grano cambia con la densidad (más en los medios que en el negro de la copia): ' + grain.tones);
    assert.ok(grain.pushed > grain.plain * 1.15, 'empujar agranda el grano: ' + [grain.plain, grain.pushed]);
    step('el grano: se ve, baja con el formato, cambia con el tono y sube al empujar', grain);

    // ── 5b · Negro hondo y grano profundo (las de color, a la altura de las de blanco y negro) ──
    const deep = await page.evaluate(() => {
      const P = flipFilm.physics, lum = p => 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2];
      // el negro de la escena (ocho pasos bajo el gris medio), película por película
      const black = Object.fromEntries(Object.keys(P.STOCKS).map(stock => [stock, +lum(filmKit.patches([filmKit.gray(-8), filmKit.gray(0)], { stock })[0]).toFixed(4)]));
      // un gris liso con grano: cuánto se mueve la luminancia, cuánto el color, y cuánto van juntas las capas
      const W = 1024, H = 256, flat = v => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); const s = Math.round(255 * Math.pow(v, 1 / 2.2)); x.fillStyle = `rgb(${s},${s},${s})`; x.fillRect(0, 0, W, H); return c; };
      const stats = (stock, v, format = 2) => {
        flipFilm.develop(flat(v), { stock, format, grain: true }); const r = flipFilm.read();
        let n = 0; const m = [0, 0, 0], q = [0, 0, 0]; let rg = 0, d = 0, d2 = 0;
        for (let y = 20; y < H - 20; y++) for (let x = 20; x < W - 20; x++) { const o = (y * W + x) * 4, R = r.data[o], G = r.data[o + 1], B = r.data[o + 2]; m[0] += R; m[1] += G; m[2] += B; q[0] += R * R; q[1] += G * G; q[2] += B * B; rg += R * G; d += R - G; d2 += (R - G) * (R - G); n++; }
        const sd = k => Math.sqrt(Math.max(0, q[k] / n - (m[k] / n) ** 2));
        return { luz: +sd(1).toFixed(2), color: +Math.sqrt(Math.max(0, d2 / n - (d / n) ** 2)).toFixed(2), juntas: +((rg / n - m[0] * m[1] / n / n) / Math.max(1e-6, sd(0) * sd(1))).toFixed(2), media: Math.round(m[1] / n) };
      };
      // el relieve del baño: un escalón de gris oscuro a gris claro, a tamaño de foto (el revelador
      // gastado alcanza unas 95 micras: en 35 mm, a 1024 puntos, no llega a tres)
      const stepOf = (stock, EW = 2560) => {
        const c = document.createElement('canvas'); c.width = EW; c.height = 64; const x = c.getContext('2d'), s = v => { const k = Math.round(255 * Math.pow(v, 1 / 2.2)); return `rgb(${k},${k},${k})`; };
        x.fillStyle = s(0.06); x.fillRect(0, 0, EW / 2, 64); x.fillStyle = s(0.40); x.fillRect(EW / 2, 0, EW / 2, 64);
        flipFilm.develop(c, { stock, grain: false }); const r = flipFilm.read(), at = px => r.data[(32 * EW + px) * 4 + 1], near = Math.round(EW / 850), mid = Math.round(EW / 20);
        const far = Math.round(EW / 5); return { oscuroLejos: at(EW / 2 - far), oscuroCerca: at(EW / 2 - Math.max(3, near)), claroCerca: at(EW / 2 + Math.max(3, near)), claroMedio: at(EW / 2 + mid), claroLejos: at(EW / 2 + far) };
      };
      const blotch = (() => {
        flipFilm.develop(flat(0.18), { stock: 'RETRATO400', format: 0, grain: true }); const r = flipFilm.read();
        const d = (x, y) => { const o = (y * W + x) * 4; return r.data[o] - r.data[o + 2]; };
        let n = 0, m = 0, q = 0; for (let y = 32; y < H - 32; y++) for (let x = 32; x < W - 32; x++) { const v = d(x, y); m += v; q += v * v; n++; }
        const fino = Math.sqrt(q / n - (m / n) ** 2);
        let bn = 0, bm = 0, bq = 0; for (let y = 32; y + 16 < H - 32; y += 16) for (let x = 32; x + 16 < W - 32; x += 16) { let a = 0; for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) a += d(x + i, y + j); a /= 256; bm += a; bq += a * a; bn++; }
        return { fino: +fino.toFixed(2), ancho: +Math.sqrt(Math.max(0, bq / bn - (bm / bn) ** 2)).toFixed(2) };
      })();
      return {
        blotch, black, retrato: stats('RETRATO400', 0.18), cine: stats('CINE500T', 0.18), mono: stats('BNORTO80', 0.18),
        slide: { luces: stats('VIVA50', 0.9), medios: stats('VIVA50', 0.12) }, negative: { sombras: stats('RETRATO400', 0.012), medios: stats('RETRATO400', 0.18) },
        edge: { retrato: stepOf('RETRATO400'), viva: stepOf('VIVA50'), orto: stepOf('BNORTO80', 1024) }, noche: { super8: stats('BNNOCHE3200', 0.18, 0), super16: stats('BNNOCHE3200', 0.18, 1), medio: stats('BNNOCHE3200', 0.18, 2) }, csf: [P.csfOf(P.STOCKS.RETRATO400), P.csfOf(P.STOCKS.VIVA50), P.csfOf(P.STOCKS.BNORTO80)], tie: [P.tieOf(P.STOCKS.RETRATO400), P.tieOf(P.STOCKS.BNORTO80)],
      };
    });
    const COLOUR_NEGATIVES = ['RETRATO400', 'CALIDO200', 'CINE500T', 'CALLE400', 'AMBAR160', 'CINE250D', 'CRUZADO100', 'PLATA200', 'REVES200', 'PURPURA400'];
    // El blanco y negro lleva nivel de laboratorio: su negro baja a 7 de 255 (0,0021 de luminancia), como una copia
    // de plata de verdad. Las de color conservan el negro de su papel y se miden contra su propio tope.
    const monoBlack = ['BNFINO100', 'BNCLASICO400', 'BNORTO80', 'BNNOCHE3200'].map(k => deep.black[k]);
    assert.ok(Math.max(...monoBlack) < 0.003 && Math.min(...monoBlack) > 0.0015, 'el negro del blanco y negro, al nivel de laboratorio (ni gris ni cero): ' + monoBlack);
    for (const stock of COLOUR_NEGATIVES) {
      // (antes: 0,019 de luminancia —un gris oscuro, L* 15—; el del blanco y negro anda por 0,011)
      assert.ok(deep.black[stock] < (stock === 'CINE250D' ? 0.0135 : 0.0115), stock + ': el negro de la escena sale negro, no gris: ' + deep.black[stock]);
    }
    for (const [name, g] of [['RETRATO 400', deep.retrato], ['CINE 500T', deep.cine]]) {
      assert.ok(g.juntas > 0.6, name + ': las capas llevan el grano juntas (grano de luminancia, no confeti): ' + JSON.stringify(g));
      assert.ok(g.color < g.luz * 0.8, name + ': el grano mueve más la luz que el color: ' + JSON.stringify(g));
      assert.ok(g.color > g.luz * 0.15, name + ': y aun así cada capa lleva algo propio (el color respira): ' + JSON.stringify(g));
    }
    assert.ok(deep.cine.luz > deep.retrato.luz * 1.15, 'la de cine rápida tiene más grano que la de retrato: ' + [deep.retrato.luz, deep.cine.luz]);
    assert.ok(deep.retrato.luz > deep.mono.luz * 0.9, 'el grano de color llega al nivel del de blanco y negro: ' + [deep.retrato.luz, deep.mono.luz]);
    assert.deepEqual(deep.tie, [0.86, 1], 'cuánto grano comparten las capas: casi todo en color, todo en blanco y negro');
    assert.ok(deep.slide.luces.luz < deep.slide.medios.luz * 0.5, 'donde una diapositiva queda limpia (los blancos) no hay grano: ' + JSON.stringify(deep.slide));
    assert.ok(deep.negative.sombras.luz < deep.negative.medios.luz * 0.5, 'en la copia de un negativo el negro queda limpio: ' + JSON.stringify(deep.negative));
    for (const name of ['retrato', 'viva']) {
      const e = deep.edge[name];
      assert.ok(e.claroCerca >= e.claroLejos + 2 && e.oscuroCerca <= e.oscuroLejos, name + ': junto a un borde lo claro se aclara y lo oscuro no se levanta (el relieve del baño y el de las capas): ' + JSON.stringify(e));
      assert.ok(e.claroCerca - e.claroLejos < 22 && Math.abs(e.claroMedio - e.claroLejos) <= 1, name + ': un relieve fino, no un halo ancho (a un vigésimo del cuadro ya no queda nada): ' + JSON.stringify(e));
    }
    assert.ok(Math.abs(deep.edge.orto.claroCerca - deep.edge.orto.claroLejos) <= 2 && Math.abs(deep.edge.orto.oscuroCerca - deep.edge.orto.oscuroLejos) <= 2, 'el blanco y negro se queda como estaba: ' + JSON.stringify(deep.edge.orto));
    // el color del grano va a la escala del grano: en un gris liso no quedan manchas anchas de color
    assert.deepEqual(deep.csf, [[0.45, 0.28], [0.58, 0.36], [0, 0]], 'cuánto color fino queda: menos el azul-amarillo que el rojo-verde, algo más en diapositiva, nada en blanco y negro');
    assert.ok(deep.blotch.ancho < deep.blotch.fino * 0.5, 'el color del grano es fino: promediado en bloques de 16 puntos casi desaparece: ' + JSON.stringify(deep.blotch));
    // la película más rápida, contenida en el cuadro más chico: fuerte, pero no una tormenta
    // (con el negro de laboratorio la mitad oscura del grano se estira un 3 %: 31,5 → 32,4)
    assert.ok(deep.noche.super8.luz < 33 && deep.noche.super8.luz > deep.noche.super16.luz && deep.noche.super16.luz > deep.noche.medio.luz, 'NOCHE 3200: en SÚPER 8 sigue siendo la de más grano, sin reventar la imagen: ' + JSON.stringify(deep.noche));
    step('negro hondo y grano profundo: las de color, a la altura de las de blanco y negro', { negro: deep.black, retrato: deep.retrato, cine: deep.cine, orto: deep.mono, diapositiva: deep.slide, borde: deep.edge });

    // ── 5c · Cine chico: SÚPER 8 y SÚPER 16 ──
    const small = await page.evaluate(() => {
      const P = flipFilm.physics, W = 1024, H = 256;
      const flat = v => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); const s = Math.round(255 * Math.pow(v, 1 / 2.2)); x.fillStyle = `rgb(${s},${s},${s})`; x.fillRect(0, 0, W, H); return c; };
      const stat = (stock, v, format, extra) => {
        flipFilm.develop(flat(v), { stock, format, ...extra }); const r = flipFilm.read(); let n = 0, m = 0, q = 0, t = 0;
        for (let y = 20; y < H - 20; y++) for (let x = 20; x < W - 20; x++) { const g = r.data[(y * W + x) * 4 + 1]; m += g; q += g * g; t += g * g * g; n++; }
        m /= n; const va = Math.max(1e-9, q / n - m * m), sd = Math.sqrt(va);
        // «grueso»: lo que queda del grano al promediar bloques de 4 × 4 puntos (un grano fino se borra; uno gordo, no)
        let bn = 0, bm = 0, bq = 0; for (let y = 20; y + 4 <= H - 20; y += 4) for (let x = 20; x + 4 <= W - 20; x += 4) { let a = 0; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) a += r.data[((y + j) * W + x + i) * 4 + 1]; a /= 16; bm += a; bq += a * a; bn++; }
        return { media: +m.toFixed(1), sd: +sd.toFixed(2), grueso: +Math.sqrt(Math.max(0, bq / bn - (bm / bn) ** 2)).toFixed(2), sesgo: +((t / n - 3 * m * va - m * m * m) / (sd * sd * sd)).toFixed(2) };
      };
      // cuántos puntos tarda un borde en pasar de oscuro a claro (del 10 % al 90 % del salto), a tamaño de foto
      const edge = format => {
        const EW = 2560, c = document.createElement('canvas'); c.width = EW; c.height = 64; const x = c.getContext('2d'), s = v => { const k = Math.round(255 * Math.pow(v, 1 / 2.2)); return `rgb(${k},${k},${k})`; };
        x.fillStyle = s(0.06); x.fillRect(0, 0, EW / 2, 64); x.fillStyle = s(0.40); x.fillRect(EW / 2, 0, EW / 2, 64);
        flipFilm.develop(c, { stock: 'RETRATO400', format, grain: false }); const r = flipFilm.read(), at = px => r.data[(32 * EW + px) * 4 + 1], lo = at(EW / 2 - 500), hi = at(EW / 2 + 500);
        let width = 0; for (let px = EW / 2 - 40; px < EW / 2 + 40; px++) { const v = at(px); if (v > lo + 0.1 * (hi - lo) && v < lo + 0.9 * (hi - lo)) width++; }
        return width;
      };
      return {
        names: P.FORMATS.map(f => f.name), small: P.FORMATS.map(f => !!f.small), f35: P.F35,
        formats: [0, 1, 2, 3, 4, 5].map(f => stat('RETRATO400', 0.18, f)), clean: [0, 3].map(f => stat('RETRATO400', 0.18, f, { grain: false })),
        // el negativo (no la copia) de una zona casi sin exponer: ahí los cristales revelados son pocos
        thin: { super8: stat('BNNOCHE3200', 0.004, 0, { mode: 1 }), mm35: stat('BNNOCHE3200', 0.004, 3, { mode: 1 }) },
        slide: { luces: stat('VIVA50', 0.9, 0), medios: stat('VIVA50', 0.12, 0) },
        edges: [edge(0), edge(1), edge(3)], live: stat('RETRATO400', 0.18, 0, { live: true }), state: flipFilm.state(),
      };
    });
    assert.deepEqual(small.names, ['SÚPER 8', 'SÚPER 16', '½ CUADRO', '35 MM', '6 × 7', '4 × 5'], 'los formatos, de menor a mayor');
    assert.deepEqual([small.small, small.f35], [[true, true, false, false, false, false], 3], 'los dos de cine chico, y 35 mm de fábrica');
    for (let i = 1; i < 6; i++) assert.ok(small.formats[i].sd < small.formats[i - 1].sd * 0.95, 'cuanto mayor el formato, menos grano (del súper 8 al 4 × 5): ' + small.formats.map(f => f.sd));
    assert.ok(small.formats[0].sd > small.formats[3].sd * 2.2, 'en súper 8 el grano es cosa seria: ' + [small.formats[0].sd, small.formats[3].sd]);
    for (const f of small.formats) assert.ok(Math.abs(f.media - small.formats[3].media) < 3, 'el formato no mueve el tono: ' + small.formats.map(g => g.media));
    assert.ok(Math.abs(small.clean[0].media - small.clean[1].media) < 2 && small.clean[0].sd < 1, 'sin grano, el súper 8 sale liso y con el mismo gris: ' + JSON.stringify(small.clean));
    assert.ok(small.thin.super8.sesgo > 0.5 && Math.abs(small.thin.mm35.sesgo) < 0.3, 'donde llegó poca luz los cristales se ven sueltos (en 35 mm son demasiados por punto para verse uno a uno): ' + JSON.stringify(small.thin));
    assert.ok(small.slide.luces.sd < small.slide.medios.sd * 0.5, 'la diapositiva en súper 8 también deja limpios los blancos: ' + JSON.stringify(small.slide));
    assert.ok(small.edges[0] > small.edges[1] && small.edges[1] >= small.edges[2] && small.edges[0] >= small.edges[2] + 2, 'la emulsión quita nitidez cuando el cuadro es chico: ' + small.edges);
    assert.ok(Math.abs(small.live.sd - small.formats[0].sd) < small.formats[0].sd * 0.15 && Math.abs(small.live.media - small.formats[0].media) < 2, 'la vista previa (menos huecos por celda) da el mismo grano que la foto: ' + JSON.stringify([small.live, small.formats[0]]));
    assert.equal(small.state.tier, 0, 'sin haber ido lenta, la vista previa dibuja todos sus cristales');
    step('cine chico: SÚPER 8 y SÚPER 16 dibujan el grano cristal a cristal', { grano: small.formats.map(f => f.sd), sueltos: small.thin, borde: small.edges });

    // ── 5d · El obturador de cine (vídeo): lo que se mueve deja estela, y lo quieto no cambia ──
    const shutter = await page.evaluate(() => {
      const W = 1024, H = 768;
      // fondo con textura, una barra clara y un punto de luz; «noise» le pone el ruido de un sensor
      const scene = (bx, by, pan = 0, noise = 0) => {
        const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true });
        x.fillStyle = '#3a4148'; x.fillRect(0, 0, W, H);
        for (let i = 0; i < 60; i++) { const px = ((i * 197 + pan) % (W + 80)) - 40, py = (i * 113) % H; x.fillStyle = i % 3 ? '#4d565e' : '#2b3036'; x.fillRect(px, py, 46, 30); }
        x.fillStyle = '#e9e6dc'; x.fillRect(400 + bx, 150 + by, 60, 380);
        if (noise) { const im = x.getImageData(0, 0, W, H), d = im.data; let sd = noise * 7919 + 1; for (let i = 0; i < d.length; i += 4) { sd = (sd * 1664525 + 1013904223) >>> 0; const n = ((sd >>> 16) % 13) - 6; d[i] += n; d[i + 1] += n; d[i + 2] += n; } x.putImageData(im, 0, 0); }
        return c;
      };
      const spanX = y => { const r = flipFilm.read(), at = px => r.data[(y * W + px) * 4 + 1]; let lo = 255, hi = 0; for (let px = 300; px < 600; px++) { lo = Math.min(lo, at(px)); hi = Math.max(hi, at(px)); } let a = 0, b = 0; for (let px = 300; px < 600; px++) { const v = (at(px) - lo) / (hi - lo); if (v > 0.1) a++; if (v > 0.9) b++; } return [a, b]; };
      const spanY = x0 => { const r = flipFilm.read(), at = py => r.data[(py * W + x0) * 4 + 1]; let lo = 255, hi = 0; for (let py = 60; py < 620; py++) { lo = Math.min(lo, at(py)); hi = Math.max(hi, at(py)); } let a = 0, b = 0; for (let py = 60; py < 620; py++) { const v = (at(py) - lo) / (hi - lo); if (v > 0.1) a++; if (v > 0.9) b++; } return [a, b]; };
      // El ancho de la barra y de lo que lleve pegado, contado desde su centro: las motas de ruido sueltas
      // en el fondo no son estela y no cuentan (con el umbral al 10 % bastaba un nivel para que entraran).
      const pegadoX = (y, centro) => { const r = flipFilm.read(), at = px => r.data[(y * W + px) * 4 + 1]; let lo = 255, hi = 0; for (let px = 300; px < 600; px++) { lo = Math.min(lo, at(px)); hi = Math.max(hi, at(px)); } const pasa = px => (at(px) - lo) / (hi - lo) > 0.1; let a = centro, b = centro; while (a > 300 && pasa(a - 1)) a--; while (b < 599 && pasa(b + 1)) b++; return b - a + 1; };
      const run = (dx, dy, amount, pan = 0, noise = 0) => {
        flipFilm.forgetMotion();
        flipFilm.develop(scene(0, 0, 0, noise && 1), { stock: 'RETRATO400', grain: false, shutter: { fresh: true, amount } });
        flipFilm.develop(scene(dx, dy, pan, noise && 2), { stock: 'RETRATO400', grain: false, shutter: { fresh: true, amount } });
        return { ancho: spanX(300 + dy), alto: spanY(430 + dx), pegado: pegadoX(300 + dy, 430 + dx) };
      };
      flipFilm.develop(scene(24, 0), { stock: 'RETRATO400', grain: false });
      const plain = { ancho: spanX(300), alto: spanY(454), pegado: pegadoX(300, 454) };
      // un cuadro repetido (el visor repinta el mismo): la estela se queda como estaba
      flipFilm.forgetMotion();
      for (const dx of [0, 24]) flipFilm.develop(scene(dx, 0), { stock: 'RETRATO400', grain: false, shutter: { fresh: true, amount: 0.625 } });
      flipFilm.develop(scene(24, 0), { stock: 'RETRATO400', grain: false, shutter: { fresh: false, amount: 0.625 } });
      const repeated = { ancho: spanX(300), alto: spanY(454) };
      return { plain, still: run(0, 0, 0.625), noisy: run(0, 0, 0.625, 0, 1), right: run(24, 0, 0.625), fast: run(48, 0, 0.625), left: run(-24, 0, 0.625), down: run(0, 24, 0.625), pan: run(24, 0, 0.625, 24), closed: run(24, 0, 0), repeated };
    });
    assert.deepEqual(shutter.still.ancho, shutter.plain.ancho, 'lo que no se mueve no cambia: ' + JSON.stringify([shutter.still, shutter.plain]));
    assert.ok(Math.abs(shutter.noisy.pegado - shutter.plain.pegado) <= 2 && shutter.noisy.ancho[1] === shutter.plain.ancho[1], 'el ruido del sensor no se toma por movimiento: ' + JSON.stringify([shutter.noisy, shutter.plain]));
    assert.ok(shutter.right.ancho[0] >= shutter.plain.ancho[0] + 9 && shutter.right.ancho[0] <= shutter.plain.ancho[0] + 19 && shutter.right.ancho[1] < shutter.plain.ancho[1], 'una barra que se movió 24 puntos deja una estela de unos 15 (1/48 de segundo de cada 1/30): ' + JSON.stringify(shutter.right));
    assert.ok(shutter.fast.ancho[0] > shutter.right.ancho[0] + 8, 'el doble de rápido, el doble de estela: ' + JSON.stringify([shutter.right.ancho, shutter.fast.ancho]));
    assert.ok(Math.abs(shutter.left.ancho[0] - shutter.right.ancho[0]) <= 3, 'igual hacia la izquierda: ' + JSON.stringify(shutter.left));
    assert.ok(Math.abs(shutter.down.ancho[0] - shutter.plain.ancho[0]) <= 2 && shutter.down.alto[0] >= shutter.plain.alto[0] + 7, 'si baja, la estela es vertical y a lo ancho no cambia: ' + JSON.stringify([shutter.down, shutter.plain]));
    assert.ok(shutter.pan.ancho[0] >= shutter.plain.ancho[0] + 9, 'un paneo (se mueve todo) también deja estela: ' + JSON.stringify(shutter.pan));
    assert.deepEqual(shutter.closed.ancho, shutter.plain.ancho, 'con el obturador en cero, nada: ' + JSON.stringify(shutter.closed));
    assert.ok(Math.abs(shutter.repeated.ancho[0] - shutter.right.ancho[0]) <= 2, 'un cuadro repetido conserva su estela (no parpadea): ' + JSON.stringify(shutter.repeated));
    step('el obturador de cine: lo que se mueve deja estela', { quieto: shutter.still.ancho, ruido: shutter.noisy.ancho, derecha24: shutter.right.ancho, derecha48: shutter.fast.ancho, abajo24: shutter.down.alto, repetido: shutter.repeated.ancho });

    // ── 5e · El cuadro de cine a su hora (24 por segundo; la cámara da 30): el cuadro de la cámara se
    //    corre ENTERO lo que se movió el conjunto, sin deformarse. Si barre la cámara, llega al instante
    //    pedido; si solo se mueve algo dentro del cuadro, no se corre nada (antes cada punto iba con su
    //    flujo y la imagen se bamboleaba por secciones) ──
    const lead = await page.evaluate(() => {
      const W = 1024, H = 768;
      // «bx»: lo que se corre la barra; «todo»: lo que se corre el cuadro entero (barrido de cámara)
      const scene = (bx, todo = 0) => {
        const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true });
        x.fillStyle = '#3a4148'; x.fillRect(0, 0, W, H);
        for (let i = 0; i < 60; i++) { x.fillStyle = i % 3 ? '#4d565e' : '#2b3036'; const px = ((i * 197) % W + todo + W) % W; x.fillRect(px, (i * 113) % H, 46, 30); x.fillRect(px - W, (i * 113) % H, 46, 30); }
        x.fillStyle = '#e9e6dc'; x.fillRect(400 + bx + todo, 150, 60, 380);
        return c;
      };
      // la barra en la fila 300: centro (media ponderada de lo claro), ancho (puntos por encima de la mitad) y tramos
      const bar = () => {
        const r = flipFilm.read(), at = px => r.data[(300 * W + px) * 4 + 1]; let lo = 255, hi = 0;
        for (let px = 300; px < 620; px++) { lo = Math.min(lo, at(px)); hi = Math.max(hi, at(px)); }
        let sw = 0, sx = 0, wide = 0, runs = 0, inside = false;
        for (let px = 300; px < 620; px++) { const v = (at(px) - lo) / (hi - lo); if (v > 0.5) { wide++; if (!inside) runs++; inside = true; } else inside = false; if (v > 0.2) { sw += v; sx += v * px; } }
        return { centro: +(sx / sw).toFixed(1), ancho: wide, tramos: runs };
      };
      // (barrido de 8 puntos por cuadro: dentro del tope de corrimiento, 1,2 % del cuadro)
      const at = (s, barre, amount = 0) => {
        flipFilm.forgetMotion();
        flipFilm.develop(scene(0, 0), { stock: 'RETRATO400', grain: false, shutter: { fresh: true, amount } });
        flipFilm.develop(barre ? scene(0, 8) : scene(24, 0), { stock: 'RETRATO400', grain: false, shutter: { fresh: true, amount, lead: s } });
        return bar();
      };
      // ¿se deforma? Dos filas lejos una de otra tienen que correrse lo mismo
      return { barrido: { cero: at(0, true), antes: at(-1, true), mitad: at(-0.5, true), despues: at(0.5, true) }, suelto: { cero: at(0, false), antes: at(-1, false), mitad: at(-0.5, false), estela: at(-0.5, false, 0.625) } };
    });
    const moved = (g, k) => +(lead[g][k].centro - lead[g].cero.centro).toFixed(1);
    assert.ok(Math.abs(moved('barrido', 'antes') + 8) <= 1.5 && Math.abs(moved('barrido', 'mitad') + 4) <= 1.5 && Math.abs(moved('barrido', 'despues') - 4) <= 1.5, 'cuando barre la cámara, el cuadro entero llega al instante pedido (un paso atrás, medio, medio adelante): ' + JSON.stringify([moved('barrido', 'antes'), moved('barrido', 'mitad'), moved('barrido', 'despues')]));
    assert.ok(Math.abs(moved('suelto', 'antes')) <= 1.5 && Math.abs(moved('suelto', 'mitad')) <= 1.5, 'cuando solo se mueve algo dentro del cuadro, nada se corre (el fondo quieto no se arrastra): ' + JSON.stringify([moved('suelto', 'antes'), moved('suelto', 'mitad')]));
    assert.ok(['barrido', 'suelto'].every(g => Object.keys(lead[g]).every(k => k === 'estela' || (lead[g][k].tramos === 1 && Math.abs(lead[g][k].ancho - lead[g].cero.ancho) <= 3))), 'una sola barra, del mismo ancho: el cuadro se corre entero, no se deforma ni se funde con otro: ' + JSON.stringify(lead));
    assert.ok(Math.abs(lead.suelto.estela.centro - lead.suelto.cero.centro) <= 16, 'con el obturador abierto la estela se queda con la barra (su forma la cuida la prueba del obturador): ' + JSON.stringify(lead.suelto.estela));
    step('el cuadro de cine a su hora: se corre entero con el barrido, sin deformarse', { barrido: [moved('barrido', 'antes'), moved('barrido', 'mitad'), moved('barrido', 'despues')], suelto: [moved('suelto', 'antes'), moved('suelto', 'mitad')], ancho: lead.barrido.cero.ancho });

    // ── 6 · EMPUJE y PAPEL ──
    const contrast = await page.evaluate(() => {
      const ratio = options => { const p = filmKit.patches([filmKit.gray(-1), filmKit.gray(0), filmKit.gray(1)], { stock: 'RETRATO400', ...options }); return { gamma: +(Math.log(p[2][1] / p[0][1]) / Math.log(4)).toFixed(3), mid: p[1][1] }; };
      return { papers: [0, 1, 2].map(paper => ratio({ paper })), push: [-1, 0, 1, 2].map(push => ratio({ push, ev: 0 })) };
    });
    assert.ok(contrast.papers[0].gamma < contrast.papers[1].gamma - 0.08 && contrast.papers[1].gamma < contrast.papers[2].gamma - 0.08, 'papel suave, normal y duro: ' + contrast.papers.map(p => p.gamma));
    for (const p of contrast.papers) assert.ok(Math.abs(p.mid - 0.18) < 0.02, 'cada papel deja el gris medio en su sitio: ' + p.mid);
    for (let i = 1; i < 4; i++) assert.ok(contrast.push[i].gamma > contrast.push[i - 1].gamma + 0.03, 'empujar sube el contraste: ' + contrast.push.map(p => p.gamma));
    step('EMPUJE y PAPEL mueven el contraste', { papel: contrast.papers.map(p => p.gamma), empuje: contrast.push.map(p => p.gamma) });

    // ── 6b · Cada película es lo que dice ──
    const kinds = await page.evaluate(() => {
      const lin = rgb => rgb.map(v => Math.pow(v / 255, 2.2)), lum = p => 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2];
      const C = { rojo: [175, 54, 60], verde: [70, 148, 73], azul: [56, 61, 150], amarillo: [231, 199, 31], piel: [194, 150, 130], follaje: [87, 108, 67], cielo: [98, 122, 157] };
      const ins = Object.values(C).map(lin), names = Object.keys(C);
      const chroma = (stock, options) => { const got = filmKit.patches(ins, { stock, ...options }); return +(got.reduce((s, p, i) => { const a = filmKit.oklab(ins[i]), b = filmKit.oklab(p); return s + Math.hypot(b[1], b[2]) / Math.hypot(a[1], a[2]); }, 0) / ins.length).toFixed(3); };
      const tones = (stock, options) => Object.fromEntries(filmKit.patches(ins, { stock, ...options }).map((p, i) => [names[i], +lum(p).toFixed(3)]));
      const grays = (stock, options) => filmKit.patches([filmKit.gray(-2), filmKit.gray(0), filmKit.gray(2)], { stock, ...options });
      return {
        chroma: Object.fromEntries(['RETRATO400', 'CINE250D', 'VIVA50', 'REPORTAJE64', 'PLATA200', 'BNFINO100', 'BNCLASICO400', 'BNORTO80', 'BNNOCHE3200'].map(k => [k, chroma(k)])),
        pan: tones('BNCLASICO400'), orto: tones('BNORTO80'), red: tones('BNCLASICO400', { filter: 3 }), green: tones('BNCLASICO400', { filter: 4 }),
        toners: [0, 1, 2, 3, 4].map(toner => grays('BNFINO100', { toner })),
        slide: [-1, 0, 1].map(ev => +lum(grays('VIVA50', { ev })[1]).toFixed(3)), negative: [-1, 0, 1].map(ev => +lum(grays('RETRATO400', { ev })[1]).toFixed(3)),
        slidePaper: [0, 2].map(paper => grays('VIVA50', { paper })),
        cross: grays('CRUZADO100'), flipped: grays('REVES200'), amber: grays('AMBAR160'),
        swap: filmKit.patches(ins, { stock: 'PURPURA400' }).map(p => p.map(v => +v.toFixed(3))),
        lists: { filters: flipFilm.physics.FILTERS.map(f => f.name), toners: flipFilm.physics.TONERS.map(t => t.name) },
      };
    });
    // blanco y negro: sin color; la ortocromática no ve el rojo; los filtros cambian el tono de cada color
    for (const k of ['BNFINO100', 'BNCLASICO400', 'BNORTO80', 'BNNOCHE3200']) assert.ok(kinds.chroma[k] < 0.03, k + ': sin color: ' + kinds.chroma[k]);
    assert.ok(kinds.orto.rojo < kinds.pan.rojo * 0.6 && kinds.orto.azul > kinds.pan.azul, 'la ortocromática oscurece el rojo y aclara el azul: ' + JSON.stringify([kinds.pan, kinds.orto]));
    assert.ok(kinds.red.rojo > kinds.pan.rojo * 1.5 && kinds.red.azul < kinds.pan.azul * 0.6 && kinds.red.cielo < kinds.pan.cielo * 0.85, 'el filtro rojo aclara el rojo y oscurece el azul y el cielo: ' + JSON.stringify([kinds.pan, kinds.red]));
    assert.ok(kinds.green.verde > kinds.pan.verde * 1.1 && kinds.green.rojo < kinds.pan.rojo * 0.8, 'el filtro verde aclara el verde y oscurece el rojo: ' + JSON.stringify([kinds.pan, kinds.green]));
    assert.deepEqual(kinds.lists, { filters: ['SIN', 'AMARILLO', 'NARANJA', 'ROJO', 'VERDE'], toners: ['NEUTRO', 'CÁLIDO', 'SELENIO', 'SEPIA', 'CIANOTIPO'] });
    // los virados: el gris medio sigue en su sitio; sepia y cálido tiran al rojo, el cianotipo al azul, y el selenio enfría las sombras
    const lumOf = p => 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2];
    for (const [i, t] of kinds.toners.entries()) assert.ok(Math.abs(lumOf(t[1]) - 0.18) < 0.02, 'virado ' + i + ': el gris medio no se mueve: ' + t[1]);
    assert.ok(kinds.toners[0].every(p => Math.max(...p) - Math.min(...p) < 0.012), 'sin virar, la copia es neutra: ' + JSON.stringify(kinds.toners[0]));
    assert.ok(kinds.toners[1][1][0] > kinds.toners[1][1][2] * 1.08 && kinds.toners[3][1][0] > kinds.toners[3][1][2] * 1.5 && kinds.toners[3][1][0] > kinds.toners[1][1][0], 'cálido y sepia tiran al rojo, la sepia más: ' + JSON.stringify([kinds.toners[1][1], kinds.toners[3][1]]));
    assert.ok(kinds.toners[4][1][2] > kinds.toners[4][1][0] * 2, 'el cianotipo es azul: ' + kinds.toners[4][1]);
    assert.ok(kinds.toners[2][0][1] < kinds.toners[2][0][0] && kinds.toners[2][0][1] < kinds.toners[2][0][2] && Math.max(...kinds.toners[2][2]) - Math.min(...kinds.toners[2][2]) < 0.03, 'el selenio vira las sombras y deja las luces: ' + JSON.stringify(kinds.toners[2]));
    // color: la diapositiva viva tiene más que la de reportero y que el negativo; la de cine suave y la sin blanquear, menos
    assert.ok(kinds.chroma.VIVA50 > kinds.chroma.RETRATO400 + 0.1 && kinds.chroma.VIVA50 > kinds.chroma.REPORTAJE64 + 0.15, 'la diapositiva viva es la de más color: ' + JSON.stringify(kinds.chroma));
    assert.ok(kinds.chroma.CINE250D < kinds.chroma.RETRATO400 - 0.15 && kinds.chroma.PLATA200 < 0.7, 'la de cine suave y la sin blanquear llevan menos color: ' + JSON.stringify(kinds.chroma));
    // en diapositiva no hay copia que corrija: EXPOSICIÓN aclara y oscurece; en negativo, no; y el PAPEL no le hace nada
    assert.ok(kinds.slide[2] > kinds.slide[1] * 1.6 && kinds.slide[0] < kinds.slide[1] * 0.65, 'la diapositiva se aclara y oscurece con la exposición: ' + kinds.slide);
    assert.ok(Math.abs(kinds.negative[2] - kinds.negative[0]) < 0.02, 'el negativo, no (la copia lo centra): ' + kinds.negative);
    assert.deepEqual(kinds.slidePaper[0], kinds.slidePaper[1], 'una diapositiva no lleva papel');
    // proceso cruzado: luces sin azul (verde-amarillas) y sombras azuladas
    assert.ok(kinds.cross[2][2] < kinds.cross[2][1] - 0.08 && kinds.cross[2][1] >= kinds.cross[2][0] && kinds.cross[0][2] >= kinds.cross[0][0], 'la cruzada tiñe las luces de verde-amarillo y las sombras de azul: ' + JSON.stringify(kinds.cross));
    assert.ok(kinds.amber[2][0] > kinds.amber[2][2] + 0.1, 'ÁMBAR: luces ámbar: ' + kinds.amber[2]);
    // rollo al revés: rojo, luego verde, y casi nada de azul
    assert.ok(kinds.flipped[1][0] > kinds.flipped[1][1] * 2 && kinds.flipped[1][2] < 0.04 && kinds.flipped[2][0] > 0.6 && kinds.flipped[2][2] < 0.05, 'el rollo al revés sale naranja: ' + JSON.stringify(kinds.flipped));
    // colores cambiados: el verde sale púrpura (más azul y rojo que verde) y el rojo sigue rojo
    const [swapRed, swapGreen, , swapYellow] = kinds.swap;
    assert.ok(swapGreen[2] > swapGreen[1] * 1.5 && swapRed[0] > swapRed[1] * 2 && swapRed[0] > swapRed[2] * 2 && swapYellow[2] > swapYellow[1] * 1.5, 'PÚRPURA: el verde y el amarillo cambian de sitio; el rojo, no: ' + JSON.stringify(kinds.swap.slice(0, 4)));
    step('cada película es lo que dice: blanco y negro con filtros y virados, diapositivas, y las experimentales', { croma: kinds.chroma, diapositiva: kinds.slide, alReves: kinds.flipped[1], cruzada: kinds.cross[2] });

    // ── 6c · LUZ: la luz de la escena (solo color) ──
    const light = await page.evaluate(() => {
      const P = flipFilm.physics, g = m => m.map(r => r[0] + r[1] + r[2]);
      // cuánto recibe de más o de menos cada capa (en pasos), frente a la luz para la que está hecha la película
      const ev = (stock, opts) => { const a = g(P.prepare(stock, {}).E), b = g(P.prepare(stock, opts).E); return b.map((v, i) => +Math.log2(v / a[i]).toFixed(2)); };
      const mid = (stock, light) => filmKit.patches([filmKit.gray(0)], { stock, light })[0];
      return {
        names: P.LIGHTS.map(l => l.name),
        retrato: [0, 1, 2, 3, 4].map(l => mid('RETRATO400', l)), cine: [0, 1, 2, 3, 4].map(l => mid('CINE500T', l)), viva: mid('VIVA50', 1),
        mono: [0, 3].map(l => filmKit.patches([filmKit.gray(-2), filmKit.gray(0), filmKit.gray(2)], { stock: 'BNORTO80', light: l })), monoE: ev('BNORTO80', { light: 1 }),
        fluor: ev('RETRATO400', { light: 2 }), warmBody: ev('RETRATO400', { scene: 4150 }), cineDay: ev('CINE500T', { light: 3 }), retratoTungsten: ev('RETRATO400', { light: 1 }),
      };
    });
    assert.deepEqual(light.names, ['AUTO', 'TUNGSTENO', 'FLUOR', 'DÍA', 'SOMBRA']);
    assert.deepEqual(light.retrato[3], light.retrato[0], 'una película de día bajo luz de día es AUTO');
    assert.deepEqual(light.cine[1], light.cine[0], 'la de tungsteno bajo tungsteno es AUTO');
    assert.ok(light.retrato[0].every(v => Math.abs(v - 0.18) < 0.01), 'AUTO deja el gris gris: ' + light.retrato[0]);
    assert.ok(light.retrato[1][0] > light.retrato[1][2] * 3, 'la de día bajo tungsteno sale ámbar: ' + light.retrato[1]);
    assert.ok(light.cine[3][2] > light.cine[3][0] * 3, 'la de tungsteno a la luz del día sale azul: ' + light.cine[3]);
    assert.ok(light.retrato[4][2] > light.retrato[4][0] * 1.4, 'a la sombra, fría: ' + light.retrato[4]);
    assert.ok(light.viva[0] > light.viva[2] * 5, 'la diapositiva no tiene copia que lo corrija: bajo tungsteno, naranja: ' + light.viva);
    // (la exposición por capa: los mismos pasos que corrige un filtro de conversión de verdad, unos 1,8 entre rojo y azul)
    assert.ok(light.cineDay[2] - light.cineDay[0] > 1.6 && light.cineDay[2] - light.cineDay[0] < 2.0 && light.retratoTungsten[0] - light.retratoTungsten[2] > 1.6, 'tungsteno contra día: unos 1,8 pasos entre la capa roja y la azul: ' + JSON.stringify([light.cineDay, light.retratoTungsten]));
    // el tubo fluorescente: sus rayas de mercurio le dan a la capa verde lo que un cuerpo negro del mismo tono no le da
    const green = e => e[1] - (e[0] + e[2]) / 2;
    assert.ok(green(light.fluor) > green(light.warmBody) + 0.15, 'FLUOR tira al verde: ' + JSON.stringify([light.fluor, light.warmBody]));
    assert.deepEqual(light.mono[1], light.mono[0], 'el blanco y negro no tiene LUZ');
    assert.deepEqual(light.monoE, [0, 0, 0]);
    step('LUZ: la luz de la escena cambia la exposición de cada capa (solo en color)', { retratoTungsteno: light.retrato[1], cineDia: light.cine[3], fluor: light.fluor });

    // ── 6c2 · LUCES (solo color): las luces ruedan hacia el blanco, sin brincar y sin perder el matiz ──
    // Cuñas en 8 bits de cámara: una neutra (170…255, el último tercio) y una de piel clara cada vez más
    // iluminada (×0,35 … ×1,6; la cámara recorta el rojo desde ×1). El matiz de la piel se mide contra el
    // que entregó la cámara en ese punto (ella también lo gira al recortar), con cero en la piel bien expuesta.
    const luces = await page.evaluate(() => {
      const P = flipFilm.physics, toSrc = v => Math.round(255 * Math.pow(Math.max(0, Math.min(1, v)), 1 / 2.2)), sk = [224, 166, 136].map(v => Math.pow(v / 255, 2.2)), skm = Math.max(...sk);
      const lin8 = v => filmKit.toLin(v), lab = p => filmKit.oklab(p.map(lin8)), hue = p => { const q = lab(p); return Math.atan2(q[2], q[1]) * 180 / Math.PI; }, chroma = p => { const q = lab(p); return Math.hypot(q[1], q[2]); };
      const dE = (p, q) => { const a = lab(p), b = lab(q); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); };
      const NEUTRAL = Array.from({ length: 86 }, (_, i) => [170 + i, 170 + i, 170 + i]), KS = Array.from({ length: 64 }, (_, i) => 0.35 + i * 1.25 / 63), SKIN = KS.map(k => sk.map(v => toSrc(v / skm * k)));
      const read = (list, opts) => {
        const c = document.createElement('canvas'); c.width = 16 * 24; c.height = Math.ceil(list.length / 16) * 24; const x = c.getContext('2d');
        list.forEach((p, i) => { x.fillStyle = 'rgb(' + p.join(',') + ')'; x.fillRect((i % 16) * 24, Math.floor(i / 16) * 24, 24, 24); });
        flipFilm.develop(c, { grain: false, ...opts }); const r = flipFilm.read();
        return list.map((_, i) => { const s = [0, 0, 0]; for (let y = 8; y < 16; y++) for (let xx = 8; xx < 16; xx++) { const o = ((Math.floor(i / 16) * 24 + y) * r.w + (i % 16) * 24 + xx) * 4; for (let k = 0; k < 3; k++) s[k] += r.data[o + k]; } return s.map(v => v / 64); });
      };
      const measure = (stock, luces) => {
        const n = read(NEUTRAL, { stock, luces }), s = read(SKIN, { stock, luces }), iRef = KS.findIndex(k => k >= 0.6);
        let step = 0, skinStep = 0, drift = 0; for (let i = 1; i < n.length; i++) step = Math.max(step, dE(n[i], n[i - 1]));
        const rel = i => ((hue(s[i]) - hue(SKIN[i]) + 540) % 360) - 180, h0 = rel(iRef);
        for (let i = iRef; i < KS.length; i++) { if (i > iRef) skinStep = Math.max(skinStep, dE(s[i], s[i - 1])); if (KS[i] <= 1.0001 && chroma(s[i]) > 0.02) drift = Math.max(drift, Math.abs(rel(i) - h0)); }
        const at = k => s[KS.findIndex(x => x >= k - 1e-9)];
        return { niveles: new Set(n.map(p => Math.round(p[1]))).size, salto: +step.toFixed(4), pielSalto: +skinStep.toFixed(4), desvio: +drift.toFixed(1), pielNiveles: new Set(s.filter((_, i) => KS[i] >= 0.9).map(p => p.map(Math.round).join(','))).size,
          croma1: +chroma(at(1.0)).toFixed(3), croma12: +chroma(at(1.2)).toFixed(3), n224: Math.round(n[224 - 170][1]), n255: Math.round(n[85][1]), gris: filmKit.patches([filmKit.gray(0)], { stock, luces })[0].map(v => +v.toFixed(3)) };
      };
      const out = { fabrica: P.LUCES, mono: [P.lucesOf(P.prepare('BNORTO80', {}), 1), P.lucesOf(P.prepare('BNNOCHE3200', {}))], stocks: {} };
      for (const stock of ['RETRATO400', 'CALIDO200', 'CINE500T', 'CALLE400', 'VIVA50']) out.stocks[stock] = { 0: measure(stock, 0), 7: measure(stock, undefined), 10: measure(stock, 1) };
      // el blanco y negro no lleva LUCES: con cualquier valor sale lo mismo, byte a byte
      const bright = document.createElement('canvas'); bright.width = bright.height = 64;
      { const x = bright.getContext('2d'); x.fillStyle = 'rgb(255,199,163)'; x.fillRect(0, 0, 64, 64); x.fillStyle = '#fff'; x.fillRect(20, 20, 12, 12); }
      const bw = [0, 1].map(luces => { flipFilm.develop(bright, { stock: 'BNORTO80', luces }); return Array.from(flipFilm.read().data).join(','); });
      // la referencia de la física (sin GPU) sigue a la gráfica también con LUCES
      const film = P.prepare('RETRATO400', {}), table = P.printTable(film), skinIn = [255, 199, 163].map(lin8);
      const gpu = read([[255, 199, 163]], { stock: 'RETRATO400' })[0].map(v => lin8(v)), ref = P.develop(film, table, skinIn, 0).print;
      return { ...out, bwIgual: bw[0] === bw[1], gap: +Math.max(...gpu.map((v, k) => Math.abs(v - Math.min(1, Math.max(0, ref[k]))))).toFixed(4) };
    });
    assert.deepEqual(luces.fabrica, { negative: 0.7, reversal: 0.7, mono: 0 }, 'LUCES de fábrica: 7 en color, nada en blanco y negro');
    assert.deepEqual(luces.mono, [null, null], 'el blanco y negro no lleva LUCES');
    assert.ok(luces.bwIgual, 'en blanco y negro, LUCES no cambia ni un punto');
    assert.ok(luces.gap < 0.02, 'con LUCES, la gráfica coincide con la referencia de la física: ' + luces.gap);
    for (const [stock, m] of Object.entries(luces.stocks)) {
      const slide = stock === 'VIVA50';
      // de fábrica: las luces ruedan (muchos niveles en el último tercio, ningún brinco) y la piel no salta a blanco
      assert.ok(m[7].niveles >= (slide ? 48 : 64) && m[7].niveles >= m[0].niveles, stock + ': de fábrica quedan niveles en el último tercio: ' + [m[0].niveles, m[7].niveles]);
      assert.ok(m[7].salto < 0.007 && m[7].salto < m[0].salto * 0.6, stock + ': de fábrica ningún nivel brinca (antes, sí): ' + [m[0].salto, m[7].salto]);
      assert.ok(m[7].pielSalto < 0.02 && m[0].pielSalto > 0.04, stock + ': la piel iluminada sube sin brincar a blanco (con LUCES 0, brinca): ' + [m[0].pielSalto, m[7].pielSalto]);
      assert.ok(m[7].pielNiveles >= 30 && m[0].pielNiveles <= 18, stock + ': la piel recortada por la cámara aún tiene tono: ' + [m[0].pielNiveles, m[7].pielNiveles]);
      assert.ok(m[7].desvio < (slide ? 11 : 5) && (stock === 'CALLE400' ? m[7].desvio + 3 < m[0].desvio : m[0].desvio > 12), stock + ': el matiz de la piel se conserva al subir (con LUCES 0 se iba al amarillo): ' + [m[0].desvio, m[7].desvio] + '°');
      assert.ok(m[7].croma12 > 0.03 && m[0].croma12 < 0.012, stock + ': la piel recortada conserva su color (con LUCES 0, blanco plano): ' + [m[0].croma12, m[7].croma12]);
      // sin apagar la imagen: lo blanco sigue llegando al blanco, y el gris medio no se mueve
      assert.ok(m[7].n255 >= (slide ? 254 : 248) && m[10].n255 >= m[7].n255 - 1, stock + ': lo blanco sigue blanco: ' + [m[0].n255, m[7].n255, m[10].n255]);
      for (const L of [0, 7, 10]) assert.ok(Math.abs(m[L].gris.reduce((a, b) => a + b) / 3 - 0.18) < 0.02, stock + ': con LUCES ' + L + ' el gris medio sigue al 18 %: ' + m[L].gris);
      // la perilla hace lo que dice: de 0 (las duras de antes) a 10 (el hombro más largo: las luces más abiertas)
      assert.ok(m[0].n224 <= m[7].n224 && m[7].n224 <= m[10].n224 && m[10].n224 > m[0].n224 + 4, stock + ': más LUCES, luces más abiertas: ' + [m[0].n224, m[7].n224, m[10].n224]);
      assert.ok(m[10].croma12 > 0.02 && m[10].pielSalto < 0.02, stock + ': LUCES 10 también conserva la piel: ' + JSON.stringify(m[10]));
    }
    step('LUCES: las luces ruedan hacia el blanco y la piel conserva su matiz; 0 deja las duras de antes; el blanco y negro no cambia', Object.fromEntries(Object.entries(luces.stocks).map(([k, m]) => [k, [0, 7, 10].map(L => `${L}: niv ${m[L].niveles} salto ${m[L].salto} piel ${m[L].pielSalto}/${m[L].desvio}° croma ${m[L].croma12}`).join(' | ')])));

    // ── 6d · La halación en anillo (color): la luz que rebota en el soporte vuelve a partir de un radio ──
    const ring = await page.evaluate(() => {
      const P = flipFilm.physics, W = 1024, H = 768, out = {};
      const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
      x.fillStyle = '#000'; x.fillRect(0, 0, W, H); x.fillStyle = '#fff'; x.fillRect(W / 2 - 2, H / 2 - 2, 5, 5);
      for (const stock of ['CINE500T', 'RETRATO400', 'BNNOCHE3200']) {
        // (modo 2: la exposición de la capa roja, en log10 H; en SÚPER 8 el radio del rebote son unos 41 puntos)
        flipFilm.develop(c, { stock, format: 0, grain: false, mode: 2 });
        const e = flipFilm.read(), rT = P.tirOf(P.FORMATS[0]) / (P.FORMATS[0].mm * 1000 / W), at = f => { const o = ((H / 2) * W + Math.round(W / 2 + f * rT)) * 4; return +(e.data[o] / 255 * 6 - 3).toFixed(2); };
        out[stock] = { dentro: at(0.3), anillo: at(1), fuera: at(2.5) };
      }
      out.radios = P.FORMATS.map(f => Math.round(P.tirOf(f)));
      return out;
    });
    assert.deepEqual(ring.radios, [233, 233, 247, 247, 192, 271], 'el radio del rebote, del soporte de cada formato (micras)');
    assert.ok(ring.CINE500T.anillo > ring.CINE500T.dentro + 0.25 && ring.CINE500T.anillo > ring.CINE500T.fuera, 'sin capa antihalo, alrededor de una luz chica queda un anillo, no una mancha: ' + JSON.stringify(ring.CINE500T));
    assert.ok(ring.CINE500T.anillo - ring.CINE500T.dentro > ring.RETRATO400.anillo - ring.RETRATO400.dentro + 0.15, 'con capa antihalo, el anillo apenas se hunde por dentro: ' + JSON.stringify([ring.CINE500T, ring.RETRATO400]));
    assert.ok(ring.BNNOCHE3200.dentro > ring.BNNOCHE3200.anillo, 'el blanco y negro conserva su halo de siempre (mancha y cola): ' + JSON.stringify(ring.BNNOCHE3200));
    step('la halación en anillo: el rebote en el soporte deja un aro alrededor de una luz chica', ring);

    // ── 6e · PAPEL · SALA: la copia de proyección (solo negativos de color) ──
    const sala = await page.evaluate(async () => {
      const P = flipFilm.physics, evs = [-5, -4, -3, -2, -1, 0, 1, 2], lum = p => 0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2];
      const film = P.prepare('CINE500T', {}), table = P.printTable(film, 32, 1, 0, { cine: true });
      await flipFilm.ready('CINE500T', 0, 3);
      const gpu = filmKit.patches(evs.map(filmKit.gray), { stock: 'CINE500T', paper: 3 }), id = flipFilm.state().film;
      const ref = evs.map(ev => P.develop(film, table, filmKit.gray(ev), 0).print);
      filmKit.patches([filmKit.gray(0)], { stock: 'BNORTO80', paper: 3 });
      return { names: P.PAPERS.map(p => p.name), y: gpu.map(lum), gpu, ref, id, mono: flipFilm.state().film, normal: filmKit.patches(evs.map(filmKit.gray), { stock: 'CINE500T', paper: 1 }).map(lum) };
    });
    assert.deepEqual(sala.names, ['SUAVE', 'NORMAL', 'DURO', 'SALA']);
    assert.equal(sala.id, 'CINE500T:0:3:0:0', 'la tabla de la copia de proyección');
    assert.equal(sala.mono, 'BNORTO80:0:2:0:0', 'el blanco y negro no tiene SALA: se queda en su papel duro');
    assert.ok(Math.abs(sala.y[5] - 0.18) < 0.01, 'SALA: el gris medio al 18 %: ' + sala.y[5]);
    assert.ok(sala.y[3] > 0.024, 'SALA: −2 pasos no se aplastan (aún se ven abiertos): ' + sala.y.map(v => v.toFixed(4)));
    assert.ok(sala.y[0] < 0.0115, 'SALA: el negro, de terciopelo: ' + sala.y[0]);
    for (let i = 1; i < sala.y.length; i++) assert.ok(sala.y[i] > sala.y[i - 1], 'SALA: la escala sube siempre: ' + sala.y.map(v => v.toFixed(4)));
    assert.ok(sala.gpu[3][2] > sala.gpu[3][0] && sala.gpu[7][0] > sala.gpu[7][2], 'SALA: sombras pizarra (al cian) y luces crema: ' + JSON.stringify([sala.gpu[3], sala.gpu[7]]));
    const salaGap = Math.max(...sala.gpu.map((p, i) => Math.max(...p.map((v, c) => Math.abs(v - Math.min(1, Math.max(0, sala.ref[i][c])))))));
    assert.ok(salaGap < 0.02, 'SALA: la gráfica coincide con la referencia: ' + salaGap.toFixed(4));
    step('PAPEL · SALA: la copia de proyección no aplasta las sombras', { sala: sala.y.map(v => +v.toFixed(4)), normal: sala.normal.map(v => +v.toFixed(4)) });

    // ── 6f · EMPUJE por capa (color): el gris sigue gris, sombras frías y luces cálidas; la diapositiva pierde negro ──
    const pushed = await page.evaluate(() => ({
      cine: [0, 2].map(push => filmKit.patches([filmKit.gray(-2), filmKit.gray(0), filmKit.gray(2)], { stock: 'CINE500T', push })),
      viva: [0, 2].map(push => filmKit.patches([filmKit.gray(-2), filmKit.gray(0)], { stock: 'VIVA50', push })),
    }));
    const [cine0, cine2] = pushed.cine;
    assert.ok(Math.max(...cine2[1]) - Math.min(...cine2[1]) < 0.01, 'empujada, el gris medio sigue gris: ' + cine2[1]);
    assert.ok(cine2[0][2] > cine2[0][0] * 1.15 && cine0[0][2] < cine0[0][0] * 1.05, 'empujada dos pasos, las sombras se enfrían: ' + JSON.stringify([cine0[0], cine2[0]]));
    assert.ok(cine2[2][0] > cine2[2][2] * 1.04, 'y las luces se calientan: ' + cine2[2]);
    assert.ok(pushed.viva[1][0][1] > pushed.viva[0][0][1] * 1.15, 'la diapositiva empujada pierde densidad máxima (el negro se abre): ' + JSON.stringify(pushed.viva.map(v => v[0])));
    step('EMPUJE por capa: el cruce de color del forzado', { sombras: cine2[0], luces: cine2[2], diapositiva: pushed.viva[1][0] });

    // ── 6g · Nitidez de ½ CUADRO en adelante (color, en foto): la capa roja, al fondo, es la más suave ──
    const sharp = await page.evaluate(() => {
      const EW = 2560, c = document.createElement('canvas'); c.width = EW; c.height = 64; const x = c.getContext('2d');
      x.fillStyle = 'rgb(60,60,60)'; x.fillRect(0, 0, EW / 2, 64); x.fillStyle = 'rgb(200,200,200)'; x.fillRect(EW / 2, 0, EW / 2, 64);
      const widths = (stock, format) => {
        flipFilm.develop(c, { stock, format, grain: false }); const r = flipFilm.read();
        return [0, 1, 2].map(k => { const at = px => filmKit.toLin(r.data[(32 * EW + px) * 4 + k]), lo = at(EW / 2 - 200), hi = at(EW / 2 + 200); const cross = f => { const t = lo + f * (hi - lo); for (let px = EW / 2 - 30; px < EW / 2 + 30; px++) { const a = at(px), b = at(px + 1); if ((a - t) * (b - t) <= 0 && a !== b) return px + (t - a) / (b - a); } return NaN; }; return +(cross(0.9) - cross(0.1)).toFixed(2); });
      };
      return { medio: widths('RETRATO400', 2), seis: widths('RETRATO400', 4), orto: widths('BNORTO80', 2) };
    });
    assert.ok(sharp.medio[0] > sharp.medio[2] + 0.3 && sharp.medio[0] > sharp.seis[0] + 0.3, 'en una foto de ½ CUADRO la capa roja se ve más suave que la azul (y que en 6 × 7): ' + JSON.stringify(sharp));
    assert.ok(Math.max(...sharp.orto) - Math.min(...sharp.orto) < 0.01, 'el blanco y negro, igual en las tres: ' + JSON.stringify(sharp.orto));
    step('nitidez por capa de ½ CUADRO en adelante', sharp);

    // ── 6h · El grano, en los seis formatos y a dos tamaños (visor y foto): más chico, más grano ──
    const ladder = await page.evaluate(() => {
      const flat = (v, W, H) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); const s = Math.round(255 * Math.pow(v, 1 / 2.2)); x.fillStyle = `rgb(${s},${s},${s})`; x.fillRect(0, 0, W, H); return c; };
      const stat = (canvas, opts) => {
        flipFilm.develop(canvas, opts); const r = flipFilm.read(), W = r.w, H = r.h;
        let n = 0, m = 0, q = 0; for (let y = 20; y < H - 20; y++) for (let x = 20; x < W - 20; x++) { const g = r.data[(y * W + x) * 4 + 1]; m += g; q += g * g; n++; }
        let bn = 0, bm = 0, bq = 0; for (let y = 20; y + 4 <= H - 20; y += 4) for (let x = 20; x + 4 <= W - 20; x += 4) { let a = 0; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) a += r.data[((y + j) * W + x + i) * 4 + 1]; a /= 16; bm += a; bq += a * a; bn++; }
        return { media: +(m / n).toFixed(1), sd: +Math.sqrt(Math.max(0, q / n - (m / n) ** 2)).toFixed(2), grueso: +Math.sqrt(Math.max(0, bq / bn - (bm / bn) ** 2)).toFixed(2) };
      };
      const out = {};
      for (const [W, H] of [[1024, 256], [2560, 400]]) { const mid = flat(0.18, W, H); for (const stock of ['RETRATO400', 'CINE500T', 'BNORTO80', 'BNNOCHE3200']) out[stock + '@' + W] = [0, 1, 2, 3, 4, 5].map(format => stat(mid, { stock, format, grain: true })); }
      // el negro de color con grano en cine chico: no se levanta (el grano no lo vuelve lechoso)
      const dark = flat(0.18 / 8, 1024, 256);
      out.sombra = ['RETRATO400', 'CINE500T'].map(stock => [0, 1].map(format => [stat(dark, { stock, format, grain: true }).media, stat(dark, { stock, format, grain: false }).media]));
      return out;
    });
    for (const [key, rows] of Object.entries(ladder)) {
      if (key === 'sombra') continue;
      for (let i = 1; i < 6; i++) assert.ok(rows[i].sd < rows[i - 1].sd && rows[i].grueso < rows[i - 1].grueso, key + ': cuanto más chico el formato, más grano, fino y grueso (del súper 8 al 4 × 5): ' + rows.map(r => r.sd + '/' + r.grueso).join(' '));
    }
    for (const pair of ladder.sombra.flat()) assert.ok(Math.round(10 * pair[0]) - Math.round(10 * pair[1]) <= 3, 'en cine chico el grano no levanta el negro de una copia de color: ' + JSON.stringify(ladder.sombra));
    step('el grano baja con el formato en los seis, a 1024 y a 2560 puntos', Object.fromEntries(Object.entries(ladder).filter(([k]) => k !== 'sombra').map(([k, rows]) => [k, rows.map(r => r.sd + '/' + r.grueso).join(' ')])));

    // ── 7 · La cámara ──
    // Los cajones abren por nombre. El borde marca su última cámara, sin cambiarla al abrir.
    const keys = '#cameraFamily [data-nav-open]';
    assert.deepEqual(await page.locator(keys).allTextContents(), ['FILM', 'DIGITAL', 'CUSTOM']);
    assert.equal(await page.locator(keys + '.is-on').getAttribute('data-nav-open'), 'digital');
    const openDrawer = group => abreCatalogo(page, group);
    const tileIds = () => page.locator('#navPicker[open] [data-nav-family]').evaluateAll(cards => cards.map(card => card.dataset.navFamily + (card.dataset.navVariant ? ':' + card.dataset.navVariant : '')));
    await openDrawer('digital');
    const digital = await tileIds();
    assert.deepEqual(digital, ['DSI', 'AUTO03', 'DLPHN', 'CASKIA', 'VFD', 'OSCAM', 'PRENSA', 'COMIC', 'CONSOLA', 'MATRIZ', 'TESELA', 'CHISPA', 'BRASA', 'GUSANO', 'ESPECTRO']);
    await page.keyboard.press('Escape');
    await openDrawer('film');
    const film = await tileIds();
    const stocks = await page.evaluate(() => Object.keys(flipFilm.physics.STOCKS));
    assert.deepEqual(film, stocks.map(k => 'FILM:' + k));
    assert.equal(await page.evaluate(() => camFamily), 'DSI', 'abrir el cajón conserva la cámara');
    await page.locator('#navPicker[open] [data-nav-variant="CALIDO200"]').click();
    await openDrawer('custom');
    const custom = await tileIds();
    assert.deepEqual(custom, ['CLON', 'ESCANER']);
    await page.locator('#navPicker[open] [data-nav-family="CLON"]').click();
    await pickCamera(page, 'VFD', 'NEON');
    await openDrawer('film');
    assert.equal(await page.locator('#navPicker[open] .nav-last').getAttribute('data-nav-variant'), 'CALIDO200');
    await page.locator('#navPicker[open] .nav-last').click();
    assert.equal(await page.evaluate(() => camVariant), 'CALIDO200');
    await openDrawer('digital');
    assert.equal(await page.locator('#navPicker[open] .nav-last').getAttribute('data-nav-family'), 'VFD');
    await page.locator('#navPicker[open] .nav-last').click();
    assert.equal(await page.evaluate(() => camVariant), 'NEON', 'cada cámara recupera la última variante');
    step('FILM, DIGITAL y CUSTOM recuerdan su última cámara', { film: film.length, digital: digital.length, custom: custom.length });

    await pickCamera(page, 'FILM', 'RETRATO400');
    await page.waitForFunction(() => camFamily === 'FILM' && camVariant === 'RETRATO400' && flipFilm.state().frame > 10 && String(flipFilm.state().film).startsWith('RETRATO400'), null, { timeout: 10000 });
    await page.waitForTimeout(300);
    const view = () => page.evaluate(() => {
      const g = document.createElement('canvas'); g.width = 96; g.height = 72;
      const c = g.getContext('2d', { willReadFrequently: true }); c.drawImage(display, 0, 0, 96, 72);
      const d = c.getImageData(0, 0, 96, 72).data; let lit = 0; const mean = [0, 0, 0], seen = new Set();
      for (let i = 0; i < d.length; i += 4) { if (d[i] + d[i + 1] + d[i + 2] > 60) lit++; for (let k = 0; k < 3; k++) mean[k] += d[i + k]; seen.add((d[i] >> 4) << 8 | (d[i + 1] >> 4) << 4 | d[i + 2] >> 4); }
      return { lit: +(lit / (d.length / 4)).toFixed(2), colores: seen.size, mean: mean.map(v => Math.round(v / (d.length / 4))) };
    });
    const a = await page.evaluate(() => ({ s: flipFilm.state(), lcd: document.getElementById('lcdLook').textContent, variante: camVariant, variantes: document.querySelectorAll('#deckVariants [data-variant]').length, miniatura: [...document.querySelectorAll('.look[data-family="FILM"] i')].every(i => /look-FILM-[A-Z0-9]+\.webp/.test(getComputedStyle(i).backgroundImage)) }));
    const seenA = await view();
    assert.match(a.lcd, /RETRATO 400/);
    assert.equal(a.variante, 'RETRATO400');
    assert.equal(a.variantes, 0, 'las películas son diapositivas, no teclas de variante');
    assert.ok(a.s.gl && !a.s.failed, 'revela en la gráfica: ' + JSON.stringify(a.s));
    assert.deepEqual(a.s.size, await page.evaluate(() => [display.width, display.height]), 'el visor se revela a su tamaño de verdad (sin ampliar: ampliado, el grano llega hecho velo)');
    // una película que aún no se había pedido: su tabla de copia se calcula en un hilo aparte
    const aside = await page.evaluate(async () => { const t0 = performance.now(); await flipFilm.ready('CALIDO200', -1, 0); return { ms: Math.round(performance.now() - t0), s: flipFilm.state() }; });
    assert.ok(aside.s.worker && aside.s.waiting === 0, 'las tablas se calculan sin detener la cámara: ' + JSON.stringify(aside));
    assert.ok(a.miniatura, 'cada película tiene su miniatura en la tira');
    assert.ok(seenA.lit > 0.5 && seenA.colores > 40, 'el visor no queda en negro ni liso: ' + JSON.stringify(seenA));
    step('FILM se elige como una cámara más', { estado: a.s, visor: seenA });

    // grabando vídeo se revela una sola vez por cuadro: lo revela el cuadro del vídeo, al tamaño del
    // vídeo, y el visor enseña ese cuadro y solo mide el flujo (antes: dos revelados por cuadro y la
    // gráfica rehaciendo sus destinos; después, el visor revelaba y el vídeo copiaba el último, con
    // cuadros repetidos de grano quieto)
    const filming = await page.evaluate(async () => {
      const proxy = document.createElement('canvas'); proxy.width = 1440; proxy.height = 1080;
      const ctx = proxy.getContext('2d', { willReadFrequently: true }), wait = ms => new Promise(ok => setTimeout(ok, ms));
      const shot = () => { const cam = liveCamFrame(); return renderFilm(cam.source, cam.srcW, cam.srcH, ctx, false, camVariant, { path: 'capture', outW: 1440, outH: 1080, motion: true }); };
      const sum = () => { const d = ctx.getImageData(600, 400, 240, 240).data; let total = 0, hash = 0; for (let i = 0; i < d.length; i += 4) { total += d[i + 1]; hash = (hash * 31 + d[i] + d[i + 1] * 3) >>> 0; } return { media: Math.round(total / (d.length / 4)), hash }; };
      const before = flipFilm.state(), seen = [], sizes = new Set(), cine = []; let extra = 0, taken = 0, from = 0;
      for (let i = 0; i < 16; i++) {
        const f0 = flipFilm.state().frame, ok = shot(), s = flipFilm.state();
        if (i === 6) from = f0;
        if (i >= 6) { taken++; extra += s.frame - f0; sizes.add(s.size.join('×')); seen.push(sum()); cine.push(s.cine && s.cine.m); }
        if (!ok) return { failed: true };
        await wait(45);
      }
      const during = flipFilm.state(), all = during.frame - from;
      await wait(1200);
      return { before: before.size, during: { size: during.size, reel: during.reel, filming: during.filming }, sizes: [...sizes], extra, taken, all, cine, seen, after: flipFilm.state(), display: [display.width, display.height] };
    });
    assert.deepEqual([filming.during.size, filming.during.reel, filming.during.filming], [[1280, 960], [1280, 960], true], 'grabando, el visor revela al tamaño del vídeo (con tope) y lo deja en el rollo: ' + JSON.stringify(filming.during));
    assert.deepEqual(filming.sizes, ['1280×960'], 'la gráfica no cambia de tamaño entre cuadro y cuadro: ' + filming.sizes);
    assert.equal(filming.extra, filming.taken, 'cada cuadro de vídeo se revela una vez (' + filming.taken + ' cuadros)');
    assert.ok(filming.all <= filming.taken + 1, 'y el visor, mientras, no revela: enseña el rollo (' + filming.all + ' revelados para ' + filming.taken + ' cuadros)');
    assert.ok(filming.cine.every((m, i) => i === 0 || m > filming.cine[i - 1]), 'cada cuadro de vídeo es un cuadro de cine distinto: ' + filming.cine);
    assert.ok(filming.seen.every(v => v.media > 12) && new Set(filming.seen.map(v => v.hash)).size >= 3, 'el vídeo lleva imagen y su grano se mueve: ' + JSON.stringify(filming.seen.slice(0, 4)));
    assert.deepEqual([filming.after.size, filming.after.reel, filming.after.filming], [filming.display, null, false], 'al acabar, el visor vuelve a su tamaño y suelta el rollo: ' + JSON.stringify(filming.after));
    assert.deepEqual([filming.after.tier, filming.after.scale], [0, 1], 'sin haber ido lenta, no se baja la calidad');
    step('grabando vídeo se revela una vez por cuadro', { durante: filming.during, alAcabar: filming.after.size });

    // la ventanilla: en cine chico, con el rollo corriendo, el cuadro baila unas micras y la exposición
    // late; en 35 mm y en la foto, no (números de la auditoría de Neon: ±12 y ±18 µm, ±0,04 EV en SÚPER 8)
    const gate = await page.evaluate(async () => {
      const proxy = document.createElement('canvas'); proxy.width = 1440; proxy.height = 1080;
      const ctx = proxy.getContext('2d', { willReadFrequently: true }), wait = ms => new Promise(ok => setTimeout(ok, ms));
      const roll = async (format, frames) => {
        flipFilm.set({ format }); await wait(700);
        const seen = [];
        for (let i = 0; i < frames; i++) { const cam = liveCamFrame(); renderFilm(cam.source, cam.srcW, cam.srcH, ctx, false, camVariant, { path: 'capture', outW: 1440, outH: 1080, motion: true }); seen.push(flipFilm.state().gate); await wait(45); }
        await wait(900);
        return seen;
      };
      const s8 = await roll(0, 36), s16 = await roll(1, 20), full = await roll(3, 6);
      flipFilm.set({ format: 0 }); await wait(700);
      const cam = liveCamFrame(); renderFilm(cam.source, cam.srcW, cam.srcH, ctx, false, camVariant, { path: 'capture', outW: 1440, outH: 1080 });
      const photo = flipFilm.state().gate;
      flipFilm.set({ format: 3 }); await wait(300);
      return { s8, s16, full, photo };
    });
    const span = (rows, k) => { const v = rows.filter(Boolean).map(r => r[k]); return v.length ? +(Math.max(...v) - Math.min(...v)).toFixed(5) : 0; };
    const late = gate.s8.slice(12);
    assert.ok(late.every(Boolean), 'en SÚPER 8, grabando, la ventanilla está puesta');
    assert.ok(span(late, 'x') > 0.0005 && span(late, 'y') > 0.0008 && late.every(g => Math.abs(g.x) <= 12.5 / 5800 && Math.abs(g.y) <= 18.5 / 5800), 'el cuadro baila, y no más de 12 µm a lo ancho y 18 a lo alto: ' + JSON.stringify([span(late, 'x'), span(late, 'y')]));
    assert.ok(span(late, 'ev') > 0.008 && late.every(g => Math.abs(g.ev) <= 0.0401), 'la exposición late, ±0,04 EV como mucho: ' + span(late, 'ev'));
    assert.ok(Math.abs(gate.s8[0].x) < 0.0004 && Math.abs(gate.s8[0].y) < 0.0006, 'entra suave: el primer cuadro no pega un salto: ' + JSON.stringify(gate.s8[0]));
    assert.ok(span(gate.s16.slice(8), 'y') > 0 && span(gate.s16.slice(8), 'y') < span(late, 'y') && gate.s16.every(g => g && Math.abs(g.ev) <= 0.0151), 'en SÚPER 16, mucho menos');
    assert.ok(gate.full.every(g => g === null) && gate.photo === null, 'en 35 mm no hay vaivén, y en una foto tampoco: ' + JSON.stringify([gate.full[0], gate.photo]));
    step('la ventanilla: en cine chico el cuadro baila y la exposición late; en 35 mm y en foto, no', { super8: [span(late, 'x'), span(late, 'y'), span(late, 'ev')], super16: span(gate.s16.slice(8), 'y') });

    // en modo vídeo el obturador de cine va puesto (el visor enseña lo que se va a grabar); en foto, no
    const modes = { foto: await page.evaluate(() => ({ modo: camMode, s: flipFilm.state() })) };
    await page.locator('#deckModeSwitch').click();
    // (con la cámara de escena por debajo de 20 cuadros por segundo —la Mac cargada— el obturador se queda en cero, por diseño)
    await page.waitForFunction(() => camMode === 'video' && flipFilm.state().shuttering && (flipFilm.state().amount > 0 || flipFilm.state().cameraMs >= 50), null, { timeout: 8000 });
    await page.waitForTimeout(700);
    modes.video = await page.evaluate(() => ({ modo: camMode, s: flipFilm.state() }));
    const seenVideo = await view();
    await page.locator('#deckModeSwitch').click();
    await page.waitForFunction(() => camMode === 'foto' && !flipFilm.state().shuttering, null, { timeout: 8000 });
    assert.equal(modes.foto.s.shuttering, false, 'en foto no hay obturador de cine');
    // (a 30 cuadros por segundo le toca 0,625 del intervalo; si la cámara de la prueba va más lenta —la
    //  del motor de Safari ronda los 21—, el obturador ya se va cerrando, como con poca luz; y con la Mac
    //  cargada la cámara de escena baja a 20–24 por segundo: ahí, por diseño, se cierra hasta cero)
    assert.ok(modes.video.s.shuttering && modes.video.s.amount > (modes.video.s.cameraMs < 40 ? 0.4 : -1) && modes.video.s.amount <= 1.25, 'en vídeo va puesto, con la parte del intervalo que le toca a 1/48 de segundo: ' + JSON.stringify(modes.video.s));
    assert.ok(seenVideo.lit > 0.5 && seenVideo.colores > 40, 'y el visor sigue enseñando la imagen: ' + JSON.stringify(seenVideo));
    step('en modo vídeo el obturador de cine va puesto', { parte: modes.video.s.amount });

    // otra película: cambia la imagen (la de diario es más cálida)
    await pickCamera(page, 'FILM', 'CALIDO200');
    await page.waitForFunction(() => camVariant === 'CALIDO200' && flipFilm.state().film.startsWith('CALIDO200'), null, { timeout: 8000 });
    await page.waitForTimeout(300);
    const seenB = await view();
    assert.ok(seenB.mean[0] - seenB.mean[2] > seenA.mean[0] - seenA.mean[2] + 3, 'CÁLIDO 200 es más cálida que RETRATO 400: ' + JSON.stringify([seenA.mean, seenB.mean]));
    await pickCamera(page, 'FILM', 'CINE500T');
    await page.waitForFunction(() => flipFilm.state().film.startsWith('CINE500T'), null, { timeout: 8000 });
    step('las películas cambian la imagen', { retrato: seenA.mean, calido: seenB.mean });

    // Cada película enseña las perillas que le tocan, con RESPLANDOR, DIFUSIÓN y ACUTANCIA.
    const shown = () => page.evaluate(() => ({
      knobs: [...document.querySelectorAll('#filmEditPanel .cs-chip')].map(el => el.firstChild.textContent + ' ' + el.lastChild.textContent),
      // (ningún rótulo queda tapado por las teclas de abajo)
      clear: (() => {
        const pane = document.getElementById('filmEditPanel'), clip = pane.getBoundingClientRect();
        const buttons = [...pane.querySelectorAll('.cs-chip')];
        const start = pane.scrollLeft;
        const clear = buttons.every(el => {
          pane.scrollLeft += el.getBoundingClientRect().left - clip.left;
          const b = el.getBoundingClientRect(), r = el.lastChild.getBoundingClientRect();
          return b.left >= clip.left - 1 && b.right <= clip.right + 1 && r.top >= b.top - 1 && r.bottom <= b.bottom + 1 &&
            el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
        });
        pane.scrollLeft = start;
        return clear;
      })(),
    }));
    await pickCamera(page, 'FILM', 'BNCLASICO400');
    await page.waitForFunction(() => String(flipFilm.state().film).startsWith('BNCLASICO400'), null, { timeout: 8000 });
    await page.waitForTimeout(300);
    const seenMono = await view();
    assert.ok(Math.max(...seenMono.mean) - Math.min(...seenMono.mean) < 3, 'en blanco y negro el visor no tiene color: ' + seenMono.mean);
    await page.locator('#deckAdjust').click();
    await page.waitForTimeout(500);
    const mono = await shown();
    assert.deepEqual(mono.knobs, ['EXPOSICIÓN 0', 'RESPLANDOR 0', 'DIFUSIÓN 0', 'EMPUJE 0', 'FORMATO 35 MM', 'PAPEL NORMAL', 'FILTRO SIN', 'VIRADO NEUTRO', 'GRANO SÍ', 'POLVO 0'], 'blanco y negro: diez perillas');
    assert.ok(mono.clear, 'las diez caben sin taparse');
    assert.equal(await page.evaluate(() => document.getElementById('filmPaper').max), '2', 'el papel del blanco y negro llega a DURO (sin SALA)');
    await page.evaluate(() => { for (const [id, v] of [['filmFilter', 3], ['filmToner', 3]]) { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); } });
    await page.waitForFunction(() => flipFilm.state().film === 'BNCLASICO400:0:1:3:3:v138', null, { timeout: 8000 });
    await page.waitForTimeout(300);
    const seenSepia = await view();
    assert.ok(seenSepia.mean[0] > seenSepia.mean[2] + 15, 'virado a sepia, el visor se vuelve cálido: ' + seenSepia.mean);
    assert.deepEqual(await page.evaluate(() => [document.getElementById('vFilmFilter').textContent, document.getElementById('vFilmToner').textContent]), ['ROJO', 'SEPIA']);
    await page.keyboard.press('Escape');
    await pickCamera(page, 'FILM', 'VIVA50');
    await page.waitForFunction(() => String(flipFilm.state().film).startsWith('VIVA50'), null, { timeout: 8000 });
    await page.locator('#deckAdjust').click();
    await page.waitForTimeout(500);
    const slide = await shown();
    assert.deepEqual(slide.knobs, ['EXPOSICIÓN 0', 'LUCES 7', 'RESPLANDOR 0', 'DIFUSIÓN 0', 'EMPUJE 0', 'FORMATO 35 MM', 'LUZ AUTO', 'GRANO SÍ', 'POLVO 0'], 'diapositiva: nueve perillas (sin papel, con LUZ, LUCES y óptica)');
    assert.ok(slide.clear, 'las ocho caben sin taparse');
    await page.keyboard.press('Escape');
    await pickCamera(page, 'FILM', 'CINE500T');
    await page.waitForFunction(() => flipFilm.state().film.startsWith('CINE500T'), null, { timeout: 8000 });
    step('cada película enseña sus perillas', { blancoYNegro: mono.knobs.length, diapositiva: slide.knobs.length, sepia: seenSepia.mean });

    // las perillas
    await page.locator('#deckAdjust').click();
    await page.waitForTimeout(500);
    const knobs = await page.evaluate(() => [...document.querySelectorAll('#filmEditPanel .cs-chip')].map(el => el.firstChild.textContent + ' ' + el.lastChild.textContent));
    assert.deepEqual(knobs, ['EXPOSICIÓN 0', 'LUCES 7', 'RESPLANDOR 0', 'DIFUSIÓN 0', 'EMPUJE 0', 'FORMATO 35 MM', 'PAPEL NORMAL', 'LUZ AUTO', 'GRANO SÍ', 'POLVO 0'], 'un negativo de color: diez perillas, con su valor');
    assert.ok((await shown()).clear, 'las nueve caben sin taparse');
    assert.equal(await page.evaluate(() => document.getElementById('filmPaper').max), '3', 'el papel de un negativo de color llega a SALA');
    const before = await view();
    await page.locator('#filmEditPanel .cs-wheel').first().focus();
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowUp');
    await page.waitForTimeout(400);
    const after = await page.evaluate(() => ({ s: flipFilm.settings(), text: document.getElementById('vFilmEv').textContent }));
    assert.ok(after.s.ev > 1.2 && after.s.ev < 1.5 && after.text === '+1.3', 'la perilla de EXPOSICIÓN va por tercios de paso: ' + JSON.stringify(after));
    const seenUp = await view();
    assert.ok(Math.abs(seenUp.mean[1] - before.mean[1]) < 30, 'con más exposición la copia no se quema (la ampliadora la centra): ' + JSON.stringify([before.mean, seenUp.mean]));
    // LUZ, por su perilla: la luz no rehace las tablas (solo cambia la exposición de cada capa)
    const viaKnob = await page.evaluate(async () => {
      const set = v => { const el = document.getElementById('filmLight'); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
      const before = flipFilm.state().film;
      set(3); await new Promise(ok => setTimeout(ok, 400));
      const out = { text: document.getElementById('vFilmLight').textContent, s: flipFilm.settings().light, before, film: flipFilm.state().film };
      set(0); await new Promise(ok => setTimeout(ok, 300));
      return out;
    });
    assert.deepEqual([viaKnob.text, viaKnob.s, viaKnob.film], ['DÍA', 3, viaKnob.before], 'la perilla LUZ cambia la luz sin rehacer las tablas: ' + JSON.stringify(viaKnob));
    // LUCES, por su perilla: tampoco rehace las tablas, y vale igual en el visor, en la foto y en el vídeo
    // (una piel que la cámara recortó en el rojo: con LUCES 0, blanco plano; con 7, piel)
    const lucesKnob = await page.evaluate(async () => {
      const set = v => { const el = document.getElementById('filmLuces'); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
      const src = document.createElement('canvas'); src.width = 320; src.height = 240; { const x = src.getContext('2d'); x.fillStyle = 'rgb(255,199,163)'; x.fillRect(0, 0, 320, 240); }
      const out = document.createElement('canvas'); out.width = 320; out.height = 240; const ctx = out.getContext('2d', { willReadFrequently: true });
      const chroma = () => { const d = ctx.getImageData(120, 80, 80, 80).data, m = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) m[k] += filmKit.toLin(d[i + k]); const q = filmKit.oklab(m.map(v => v / (d.length / 4))); return +Math.hypot(q[1], q[2]).toFixed(3); };
      const ways = { visor: {}, foto: { path: 'capture', outW: 320, outH: 240 }, video: { path: 'capture', outW: 320, outH: 240, motion: true } };
      const before = flipFilm.state().film, res = { before };
      for (const v of [0, 7]) {
        set(v); await new Promise(ok => setTimeout(ok, 200));
        res[v] = { text: document.getElementById('vFilmLuces').textContent, s: flipFilm.settings().luces, film: flipFilm.state().film };
        for (const [name, o] of Object.entries(ways)) { renderFilm(src, 320, 240, ctx, false, camVariant, o); res[v][name] = chroma(); }
        await new Promise(ok => setTimeout(ok, 600));
      }
      set(4); await new Promise(ok => setTimeout(ok, 200));
      return res;
    });
    assert.deepEqual([lucesKnob[0].text, lucesKnob[0].s, lucesKnob[0].film, lucesKnob[7].text, lucesKnob[7].s, lucesKnob[7].film], ['0', 0, lucesKnob.before, '7', 7, lucesKnob.before], 'la perilla LUCES va de 0 a 10 y no rehace las tablas: ' + JSON.stringify(lucesKnob));
    for (const way of ['visor', 'foto', 'video']) assert.ok(lucesKnob[0][way] < 0.015 && lucesKnob[7][way] > 0.03, 'LUCES vale igual en ' + way + ': ' + JSON.stringify([lucesKnob[0], lucesKnob[7]]));
    await page.evaluate(() => { for (const [id, v] of [['filmPush', 1], ['filmFormat', 0], ['filmPaper', 2], ['filmGrain', 0]]) { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); } });
    await page.keyboard.press('Escape');
    assert.deepEqual(await page.evaluate(() => flipFilm.settings()), { ev: after.s.ev, push: 1, format: 0, paper: 2, filter: 3, toner: 3, light: 0, luces: 4, velocidad: 0, resplandor: 0, difusion: 0, acutancia: 0, polvo: 0, cyan: 0, magenta: 0, yellow: 0, copy: 0, grain: false });
    step('las diez perillas: EXPOSICIÓN, LUCES, RESPLANDOR, DIFUSIÓN, EMPUJE, FORMATO, PAPEL, LUZ, GRANO, POLVO', knobs);

    // la foto
    const descarga = page.waitForEvent('download');
    await page.locator('#deckShutter').click();
    assert.equal(await (await descarga).failure(), null, 'la descarga de la toma termina antes de recargar');
    await page.waitForFunction(() => document.getElementById('deckGallery').classList.contains('has-shot'), null, { timeout: 10000 });
    step('toma la foto');

    // lo ajustado se guarda
    await page.evaluate(() => { const el=document.getElementById('filmVelocidad');el.value=3;el.dispatchEvent(new Event('input',{bubbles:true})); });
    await page.reload();
    await page.locator('#btnSplashOriginal').click();
    await page.waitForFunction(() => vid.videoWidth > 0 && camFamily === 'FILM' && flipFilm.state().frame > 5, null, { timeout: 15000 });
    const kept = await page.evaluate(() => ({ variante: camVariant, s: flipFilm.settings(), film: flipFilm.state().film }));
    assert.deepEqual([kept.variante, kept.s.push, kept.s.format, kept.s.paper, kept.s.luces, kept.s.grain], ['CINE500T', 1, 0, 2, 4, false], 'al volver, la película y sus ajustes siguen puestos (LUCES también): ' + JSON.stringify(kept));
    assert.equal(kept.s.velocidad, 3);
    assert.equal(kept.film, 'CINE500T:1:2:0:0', '(el filtro y el virado no le tocan a un negativo de color)');
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#cameraFamily [data-group].is-on')].map(k => k.dataset.group)), ['film'], 'y la tira abre en su cajón');
    step('la película y sus ajustes se guardan', kept);

    // al cambiar de cámara, suelta la gráfica (pasados unos segundos sin usarse)
    await page.evaluate(() => { _setCamFamily('AUTO03'); });
    await page.waitForFunction(() => !flipFilm.state().gl, null, { timeout: 20000 });
    assert.deepEqual(errors, [], 'sin errores');
    step('al cambiar de cámara suelta la gráfica');

    // quien traía ajustes guardados de antes de los formatos de cine chico conserva SU formato
    await page.evaluate(() => localStorage.setItem('flip.film', JSON.stringify({ ev: 0, push: 0, format: 0, paper: 1, filter: 0, toner: 0, grain: true })));
    await page.reload();
    await page.locator('#btnSplashOriginal').click();
    await pickCamera(page, 'FILM');
    await page.waitForFunction(() => camFamily === 'FILM' && document.getElementById('vFilmFormat'), null, { timeout: 20000 });
    const old = await page.evaluate(() => ({ s: flipFilm.settings(), text: document.getElementById('vFilmFormat').textContent, max: document.getElementById('filmFormat').max }));
    assert.deepEqual([old.s.format, old.text, old.max], [2, '½ CUADRO', '5'], 'lo guardado como medio cuadro sigue siendo medio cuadro: ' + JSON.stringify(old));
    assert.equal(old.s.luces, 7, 'quien guardó sus ajustes antes de LUCES entra con las de fábrica (las luces ya no se truenan)');
    await page.evaluate(() => flipFilm.set({ format: 0 }));
    await page.reload();
    await page.locator('#btnSplashOriginal').click();
    await pickCamera(page, 'FILM');
    await page.waitForFunction(() => camFamily === 'FILM' && document.getElementById('vFilmFormat'), null, { timeout: 20000 });
    assert.deepEqual(await page.evaluate(() => [flipFilm.settings().format, document.getElementById('vFilmFormat').textContent]), [0, 'SÚPER 8'], 'y lo que se guarda ahora se lee tal cual');
    step('los ajustes guardados de antes conservan su formato', old);

    // con poca luz la cámara baja sola a 15 cuadros por segundo: ya expone largo, y el obturador se cierra
    const dark = await openFlip(browser, { sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 15 } });
    await dark.page.evaluate(() => localStorage.removeItem('flip.film'));
    await cierraPrimera(dark.page);
    await pickCamera(dark.page, 'FILM', 'RETRATO400');
    await dark.page.waitForFunction(() => camFamily === 'FILM' && window.flipFilm?.state().frame > 3, null, { timeout: 20000 });
    await dark.page.locator('#deckModeSwitch').click();
    await dark.page.waitForFunction(() => camMode === 'video' && flipFilm.state().shuttering && flipFilm.state().cameraMs > 0, null, { timeout: 10000 });
    await dark.page.waitForTimeout(1500);
    const dim = await dark.page.evaluate(() => flipFilm.state());
    assert.ok(dim.cameraMs > 55 && dim.amount === 0, 'a 15 cuadros por segundo el obturador de cine no añade estela: ' + JSON.stringify({ cameraMs: dim.cameraMs, amount: dim.amount }));
    assert.deepEqual(dark.errors, [], 'sin errores');
    step('con poca luz el obturador se cierra', { pasoDeLaCamaraMs: dim.cameraMs, parte: dim.amount });
    console.log('FILM PASS');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
