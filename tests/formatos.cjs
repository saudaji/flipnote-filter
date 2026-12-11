'use strict';
const assert = require('node:assert/strict');
const { launch, openFlip, cierraPrimera, abreCamaras, abreVariantes, abreFavoritos, abreSeccion, aReposo, esperaBanda } = require('./lib/harness.cjs');

const pantallas = [[360,640],[360,800],[393,852],[395,741],[412,915],[430,932]];
const formatos = ['9:16','4:5','1:1','4:3','3:2','16:9'];

// Hueco entre la imagen y las dos bandas, en px CSS (±1), por piel, pantalla y formato, en el orden de
// `formatos`: [borde inferior de la cabecera → imagen, imagen → borde superior de #cameraContext].
// Medido con la app el 10-dic sobre 5a6d543 (igual en claro y oscuro). La imagen va centrada en su
// ventana (el cristal, #osd); la ventana deja 7 px bajo la cabecera y 20,25 sobre la banda en INTERFAZ,
// y 22 y 21,5 en OBJETO, salvo en pantallas altas, donde baja para que el 9:16 se apoye en la banda.
const HUECO = {
  interfaz: {
    '360x640': [[7.38, 20.63], [13.38, 26.63], [56.38, 69.63], [99.88, 113.13], [114.88, 128.13], [132.38, 145.63]],
    '360x800': [[7.38, 20.63], [93.38, 106.63], [136.38, 149.63], [179.88, 193.13], [194.88, 208.13], [212.38, 225.63]],
    '393x852': [[7.38, 20.63], [98.88, 112.13], [145.88, 159.13], [193.38, 206.63], [209.88, 223.13], [228.88, 242.13]],
    '395x741': [[7.38, 20.63], [41.88, 55.13], [89.38, 102.63], [137.38, 150.63], [153.38, 166.63], [172.88, 186.13]],
    '412x915': [[20.47, 21.53], [124.47, 125.53], [173.97, 175.03], [223.97, 225.03], [240.97, 242.03], [261.47, 262.53]],
    '430x932': [[7.38, 20.63], [115.38, 128.63], [167.38, 180.63], [219.38, 232.63], [237.38, 250.63], [258.38, 271.63]],
  },
  objeto: {
    '360x640': [[22.25, 21.75], [32.75, 32.25], [73.25, 72.75], [114.25, 113.75], [128.25, 127.75], [144.75, 144.25]],
    '360x800': [[31.72, 22.28], [117.22, 107.78], [157.72, 148.28], [198.72, 189.28], [212.72, 203.28], [229.22, 219.78]],
    '393x852': [[28.66, 22.34], [122.16, 115.84], [166.66, 160.34], [211.66, 205.34], [226.66, 220.34], [245.16, 238.84]],
    '395x741': [[22.25, 21.75], [62.75, 62.25], [107.25, 106.75], [152.25, 151.75], [167.75, 167.25], [186.25, 185.75]],
    '412x915': [[58.27, 22.73], [156.27, 120.73], [203.27, 167.73], [250.27, 214.73], [266.77, 231.23], [285.77, 250.23]],
    '430x932': [[43.27, 22.73], [146.27, 125.73], [195.27, 174.73], [244.77, 224.23], [261.77, 241.23], [281.77, 261.23]],
  },
};
// Ancho de la ficha de cámara con Cámaras abierto (±1), por piel y ancho de pantalla; es el mismo en
// todos los formatos. (v166 · la bandeja) La ficha grande: tres enteras y 16 px de la cuarta en la tira, que va a
// todo el ancho de la banda: ficha = (tira − 16) / 3 − 8 (con DSi puesta, sin «Anterior» ni nombres anchos al principio
// de la tira). Alto de la ficha: 86 px desde 380 px de ancho y 70 debajo.
const FICHA = { interfaz: { 360: 102, 393: 113, 395: 113.67, 412: 119.33, 430: 125.33 },
  objeto: { 360: 102, 393: 112.33, 395: 113, 412: 118.67, 430: 124.67 } };
const ENTERAS = { 360: 3, 393: 3, 395: 3, 412: 3, 430: 3 };
const ALTO_FICHA = width => width >= 380 ? 86 : 70;

function medir() {
  const rect = s => document.querySelector(s).getBoundingClientRect();
  const visor = rect('#display'), cristal = rect('#osd'), disparo = rect('#deckShutter');
  const first = rect('#cameraContext'), last = rect('#camDeck .deck-main');
  const header = document.querySelector('#shellTop'), style = getComputedStyle(header);
  const left = header.getBoundingClientRect().left + parseFloat(style.paddingLeft);
  const right = header.getBoundingClientRect().right - parseFloat(style.paddingRight);
  const { reserva, teclas } = flipGestos.rieles();
  const pick = rect('.nav-strip-items');
  const tiles = [...document.querySelectorAll('#navStrip [data-strip-family]')].map(k => k.getBoundingClientRect());
  // La ventana de la imagen se mide con el cristal (#osd), no con las reglas de #display.
  const ventana = [visor.top - cristal.top, cristal.bottom - visor.bottom];
  const cabecera = header.getBoundingClientRect().bottom;
  const full = tiles.filter(r => r.width >= 44 && r.height >= 44 && r.left >= pick.left - .5 && r.right <= pick.right + .5);
  const asomo = tiles.some(r => r.left < pick.right - .5 && r.right > pick.right + .5);
  return {
    visor: [visor.x,visor.y,visor.width,visor.height], pie: disparo.bottom, shutter: [disparo.width,disparo.height],
    centro: visor.left + visor.width / 2 - innerWidth / 2,
    maxima: Math.min(cristal.width, (cristal.height - reserva.t - reserva.b) * OUT_W / OUT_H),
    separacion: [first.top - visor.bottom, last.top - first.bottom], arriba: visor.top - cabecera,
    reticula: [first.left-left, first.right-right, last.left-left, last.right-right],
    blancos: teclas.every(t => Math.min(t.caja.w,t.caja.h) >= 44),
    ventana, visibles: tiles.filter(r => r.width && r.left < pick.right && r.right > pick.left).length,
    ficha: full[0] ? [full[0].width, full[0].height] : null,
    enteras: full.length, asomo, selector: !document.getElementById('navCameraToggle').hidden,
    abierta: !document.getElementById('cameraChoose').hidden,
  };
}

// ── v166 · «la bandeja» ──
// A 395 × 821 (el teléfono de verdad) y 360 × 640, en las dos pieles y los dos temas, con cinco favoritos, en 4:3,
// 9:16, 1:1 y 16:9: la imagen no cambia de caja con ninguna vista abierta y al cerrar vuelve el reposo; las fichas
// grandes de Cámaras, Favoritos y Variantes miden lo de diseño, con su foto y su nombre entero en un renglón;
// FILM · DIGITAL · CUSTOM a la vista; Parámetros va completa o compacta según lo que taparía, y no cambia al cambiar
// de sección; el disparador sigue a la vista y a un toque.
// Lo que tapa de la imagen (flipShell.bandejaMedida.tapa, px CSS, con el suelo de 8 px sobre la bandeja), medido el
// 10-dic sobre e099269, igual en claro y oscuro, ±2: [fichas grandes, Parámetros con rueda, 'C' si va la compacta].
// Las secciones sin rueda (TOMA, SALIDA, PEGATINAS) son más bajas y no tapan.
const TAPA = {
  interfaz: { '395x821': { '4:3': [0, 0], '9:16': [81, 51, 'C'], '1:1': [0, 0], '16:9': [0, 0] },
    '360x640': { '4:3': [0, 11], '9:16': [65, 51, 'C'], '1:1': [16, 2, 'C'], '16:9': [0, 0] } },
  objeto: { '395x821': { '4:3': [0, 0], '9:16': [80, 50, 'C'], '1:1': [0, 0], '16:9': [0, 0] },
    '360x640': { '4:3': [0, 10], '9:16': [64, 50, 'C'], '1:1': [13, 0, 'C'], '16:9': [0, 0] } },
};
// Mínimos de la ficha grande y de su foto [ancho, alto, ancho de foto, alto de foto]: 114 × 86 (foto 110 × 70) desde
// 380 px; 102 × 70 (foto 98 × 54) debajo. En OBJETO a 395 px la banda mide 379 (no 381): (379 − 16) / 3 − 8 = 113.
const FICHA_MIN = { interfaz: { 395: [114, 86, 110, 70], 360: [102, 70, 98, 54] }, objeto: { 395: [113, 86, 109, 70], 360: [102, 70, 98, 54] } };

function bandejaMedida() {
  const x = flipShell.bandejaMedida, ctx = document.getElementById('cameraContext'), r = n => n.getBoundingClientRect();
  const img = r(document.getElementById('display')), c = r(ctx);
  return { vista: x.vista, tapa: x.tapa, compacta: !!x.compacta, alto: x.alto, tapaSi: ctx.dataset.tapa === 'si', marca: ctx.hasAttribute('data-compacta'),
    // (lo que tapa medido aparte: del borde de abajo de la imagen al suelo, 8 px sobre la bandeja)
    geometria: Math.max(0, Math.round(img.bottom - (c.top - 8))), visor: [img.x, img.y, img.width, img.height] };
}
// Las fichas grandes de una tira: cajas, foto, nombre en un renglón, enteras y asomo al abrir.
function fichasGrandes(sel) {
  const tiles = [...document.querySelectorAll(sel)].filter(t => t.getClientRects().length);
  if (!tiles.length) return null;
  const row = tiles[0].closest('[data-cam-tira]'), b = row.getBoundingClientRect();
  const caja = t => t.getBoundingClientRect();
  const nombre = t => t.querySelector(':scope > strong') || t.querySelector(':scope > span') || t.querySelector(':scope > b');
  const fotos = tiles.map(t => t.querySelector(':scope > i')).filter(Boolean).map(i => i.getBoundingClientRect());
  return {
    n: tiles.length, ancho: Math.min(...tiles.map(t => caja(t).width)), alto: [...new Set(tiles.map(t => +caja(t).height.toFixed(1)))],
    foto: fotos.length ? [Math.min(...fotos.map(f => f.width)), Math.min(...fotos.map(f => f.height))] : null, sinFoto: tiles.length - fotos.length,
    nombres: tiles.filter(t => {
      const s = nombre(t);
      if (!s || !s.textContent.trim()) return true;
      const rango = document.createRange(); rango.selectNodeContents(s);
      const renglones = new Set([...rango.getClientRects()].filter(q => q.width > .5).map(q => Math.round(q.top))).size;
      return t.hasAttribute('data-nombre-dos') || s.scrollWidth > s.clientWidth + .5 || renglones !== 1;
    }).map(t => nombre(t)?.textContent || t.getAttribute('aria-label')),
    enteras: tiles.filter(t => caja(t).left >= b.left - .5 && caja(t).right <= b.right + .5).length,
    asomo: tiles.some(t => caja(t).left < b.right - .5 && caja(t).right > b.right + .5) || row.scrollLeft >= row.scrollWidth - row.clientWidth - 1,
    // (v166 · R3) Lo que asoma de la ficha cortada en cada orilla [izquierda, derecha], lo que cubre el degradado de cada
    // lado y si hay una ficha ensanchada por su nombre (data-nombre-ancho) a la vista.
    asomos: ['izq', 'der'].map(lado => { const t = tiles.find(t => lado === 'izq' ? caja(t).left < b.left - .5 && caja(t).right > b.left + .5 : caja(t).left < b.right - .5 && caja(t).right > b.right + .5);
      return t ? +(lado === 'izq' ? caja(t).right - b.left : b.right - caja(t).left).toFixed(1) : 0; }),
    degradado: (() => { const m = getComputedStyle(row).maskImage, px = re => Number((m.match(re) || [])[1] || 0), a = /(?:rgb\(0, 0, 0\)|#000)\s+([\d.]+)px/;
      return /^linear-gradient\(to left/.test(m) ? [0, px(a)] : /^linear-gradient\(to right/.test(m) ? [px(a), px(/calc\(100% - ([\d.]+)px\)/)] : [0, 0]; })(),
    ancha: tiles.some(t => t.hasAttribute('data-nombre-ancho') && caja(t).right > b.left + .5 && caja(t).left < b.right - .5),
    puesta: (() => { const p = tiles.find(t => t.matches('[aria-pressed="true"], [aria-current="true"], .is-on')); return p ? caja(p).left >= b.left - .5 && caja(p).right <= b.right + .5 : null; })(),
  };
}

async function bandeja(browser, fallos) {
  let casos = 0;
  for (const piel of ['interfaz', 'objeto']) {
    const { page, context, errors } = await openFlip(browser, { piel, context: { deviceScaleFactor: 1, serviceWorkers: 'block' } });
    const toca = selector => page.locator(selector).first().tap();
    // (shell.js vuelve a medir la bandeja en el cuadro siguiente a cada cambio de vista, antes de pintar: se lee después)
    const medida = async () => {
      await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
      return page.evaluate(bandejaMedida);
    };
    try {
      await cierraPrimera(page);
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => {
        for (const [f, v] of [['FILM', 'CINE500T'], ['DSI', 'LGCY'], ['CONSOLA', 'AUTOCINEMA'], ['FILM', 'BNCLASICO400'], ['PRENSA', 'RISO']]) { _setCamFamily(f, v); flipFavoritos.marcar(true); }
        _setCamFamily('CONSOLA', 'PIXEL');
      });
      await esperaBanda(page);
      for (const tema of ['claro', 'oscuro']) {
        await page.evaluate(t => flipRollo.setTheme(t), tema);
        for (const [width, height] of [[395, 821], [360, 640]]) {
          await page.setViewportSize({ width, height });
          const [fw, fh, pw, ph] = FICHA_MIN[piel][width];
          for (const formato of ['4:3', '9:16', '1:1', '16:9']) {
            const sitio = ['bandeja', piel, tema, width + 'x' + height, formato].join(' ');
            const [tapaFichas, tapaParametros, compacta] = TAPA[piel][width + 'x' + height][formato];
            const medidas = {};
            // (cada vista en su paso: una falla se apunta y las demás vistas se miden igual)
            const paso = async fn => {
              try { await fn(); } catch (error) {
                fallos.push(sitio + ' · ' + error.message);
                await aReposo(page).catch(() => {});
                await page.evaluate(() => flipShell.pickCam('CONSOLA', 'PIXEL')).catch(() => {});
              }
            };
            let reposo;
            await paso(async () => {
              await aReposo(page, toca);
              await page.evaluate(async f => {
                if (!document.querySelector('.flip-settings-tile')) { _toggleFlipSettings(true); _toggleFlipSettings(false); }
                document.querySelector('.flip-settings-tile[data-aspect="' + f + '"]').click();
                for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
              }, formato);
              reposo = medidas.reposo = await medida();
              // En reposo nada de la banda queda sobre la imagen.
              const encima = await page.evaluate(() => {
                const img = document.getElementById('display').getBoundingClientRect();
                return [...document.querySelectorAll('#cameraContext *')].filter(n => {
                  const r = n.getBoundingClientRect();
                  return r.width && r.height && getComputedStyle(n).visibility !== 'hidden' && r.top < img.bottom - .5 && r.bottom > img.top + .5 && r.left < img.right - .5 && r.right > img.left + .5;
                }).map(n => n.id || n.className);
              });
              assert.ok(reposo.vista === 'reposo' && reposo.tapa === 0 && !reposo.tapaSi && !encima.length, 'en reposo nada sobre la imagen: ' + JSON.stringify({ reposo, encima }));
            });
            if (!reposo) { casos++; continue; }
            const abierta = (vista, tope, que) => {
              const x = medidas[que];
              assert.deepEqual(x.visor, reposo.visor, que + ': la caja de la imagen es la de reposo');
              assert.ok(x.vista === vista && Math.abs(x.tapa - tope) <= 2 && Math.abs(x.geometria - x.tapa) <= 1 && x.tapaSi === x.tapa > 0,
                que + ': tapa ' + tope + ' px (±2) de la imagen: ' + JSON.stringify(x));
            };
            const grandes = (que, f) => {
              assert.ok(f && f.ancho >= fw - .5 && f.alto.length === 1 && Math.abs(f.alto[0] - fh) <= .5 && (!f.foto || (f.foto[0] >= pw - .5 && f.foto[1] >= ph - .5)) && !f.nombres.length,
                que + ': fichas de ' + fw + ' × ' + fh + ' o más, foto de ' + pw + ' × ' + ph + ' o más, nombre entero en un renglón: ' + JSON.stringify(f));
              // (v166 · R1 arriba; R3: con fichas de base, tres enteras y el asomo de 12–20 px; con una ensanchada a la vista,
              //  dos enteras o más y el asomo de 12 px o más, bajo su degradado)
              const asomaBien = f.asomos.every((a, i) => !a || (a >= 12 && a <= (f.ancha ? f.degradado[i] + 1 : 20)));
              assert.ok(f.enteras >= Math.min(f.ancha ? 2 : 3, f.n) && (f.n <= 3 || (f.asomo && asomaBien)),
                que + ': ' + (f.ancha ? 'dos' : 'tres') + ' fichas enteras o más al abrir, y el asomo de la que sigue (' + (f.ancha ? '12 px o más, bajo su degradado' : '12 a 20 px') + '): ' + JSON.stringify(f));
            };
            // Cámaras: los tres cajones; FILM · DIGITAL · CUSTOM a la vista, 44 de alto o más, con su rótulo entero.
            for (const grupo of ['film', 'digital', 'custom']) await paso(async () => {
              await abreCamaras(page, grupo, toca);
              medidas['camaras-' + grupo] = await medida();
              abierta('camaras', tapaFichas, 'camaras-' + grupo);
              const f = await page.evaluate(fichasGrandes, '#navStrip .nav-strip-items .nav-strip-tile');
              grandes('Cámaras ' + grupo, f);
              assert.ok(f.sinFoto === 0 && (grupo !== 'digital' || f.puesta === true), 'Cámaras ' + grupo + ': cada ficha con su foto, y la puesta abre a la vista: ' + JSON.stringify(f));
              const tabs = await page.evaluate(() => {
                const keys = [...document.querySelectorAll('#cameraFamily [role="tab"]')], volver = document.getElementById('navCameraToggle').getBoundingClientRect();
                return { grupos: keys.map(k => k.dataset.group), mal: keys.filter(k => {
                  const r = k.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
                  return r.width < 44 || r.height < 44 || !k.contains(hit) || k.scrollWidth > k.clientWidth || r.left < volver.right + 8 - .5 || r.right > innerWidth;
                }).map(k => k.dataset.group), juntas: keys.slice(1).filter((k, i) => k.getBoundingClientRect().left - keys[i].getBoundingClientRect().right < 8 - .5).map(k => k.dataset.group) };
              });
              assert.deepEqual(tabs, { grupos: ['film', 'digital', 'custom'], mal: [], juntas: [] }, 'Cámaras: FILM · DIGITAL · CUSTOM a la vista, 44 de alto o más, con su rótulo entero y a 8 px');
            });
            // Favoritos (cinco: no caben en reposo, van en su bandeja)
            await paso(async () => {
              await aReposo(page, toca);
              await abreFavoritos(page, { how: toca });
              medidas.favoritos = await medida();
              abierta('favoritos', tapaFichas, 'favoritos');
              grandes('Favoritos', await page.evaluate(fichasGrandes, '#cameraFavorites .ges-favs .ges-fav'));
              await aReposo(page, toca);
            });
            // Variantes (CONSOLA: doce, con nombres largos)
            await paso(async () => {
              await abreVariantes(page, toca);
              medidas.variantes = await medida();
              abierta('catalogo', tapaFichas, 'variantes');
              const v = await page.evaluate(fichasGrandes, '#navPicker[open] .nav-content .nav-option[data-nav-variant]');
              grandes('Variantes', v);
              assert.ok(v.sinFoto === 0 && v.puesta === true, 'Variantes: cada ficha con su foto propia, y la puesta abre a la vista: ' + JSON.stringify(v));
              await aReposo(page, toca);
            });
            await paso(async () => {
              // Parámetros (FILM, siete secciones): completa o compacta según lo que taparía, la misma en todas las
              // secciones; la rueda a todo el ancho; el disparador, a la vista y a un toque.
              await page.evaluate(() => flipShell.pickCam('FILM', 'RETRATO400'));
              await esperaBanda(page);
              await page.locator('#deckAdjust').tap();
              await page.waitForFunction(() => document.body.classList.contains('cam-edit-open'));
              const disparador = await page.evaluate(() => {
                const b = document.getElementById('deckShutter'), r = b.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
                return { caja: [r.x, r.y, r.width, r.height].map(Math.round), toque: b.contains(hit), dentro: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth };
              });
              assert.ok(disparador.toque && disparador.dentro && disparador.caja[2] >= 44 && disparador.caja[3] >= 44, 'con Parámetros abierto el disparador sigue a la vista y a un toque: ' + JSON.stringify(disparador));
              const secciones = {};
              for (const sec of await page.evaluate(() => flipConsole.state().sections)) {
                await abreSeccion(page, sec, toca);
                const x = secciones[sec] = { ...await medida(), ...await page.evaluate(() => {
                  const w = [...document.querySelectorAll('#palettes .cs-pane .cs-wheel')].find(n => n.getClientRects().length);
                  const r = w?.getBoundingClientRect(), c = document.getElementById('cameraContext').getBoundingClientRect();
                  return { rueda: r ? [r.width, r.height, r.left - c.left, c.right - r.right].map(n => +n.toFixed(1)) : null, banda: +c.width.toFixed(1) };
                }) };
                assert.deepEqual(x.visor, reposo.visor, 'Parámetros ' + sec + ': la caja de la imagen es la de reposo');
                assert.ok(x.vista === 'parametros' && x.compacta === (compacta === 'C') && x.marca === x.compacta, 'Parámetros ' + sec + ': ' + (compacta ? 'compacta' : 'completa') + ' (no cambia al cambiar de sección): ' + JSON.stringify(x));
                assert.ok(Math.abs(x.tapa - (x.rueda ? tapaParametros : 0)) <= 2 && Math.abs(x.geometria - x.tapa) <= 1 && x.tapaSi === x.tapa > 0 && x.tapa <= 53,
                  'Parámetros ' + sec + ': tapa ' + (x.rueda ? tapaParametros : 0) + ' px (±2) de la imagen: ' + JSON.stringify(x));
                if (x.rueda) assert.ok(Math.abs(x.rueda[1] - 56) <= 1 && (compacta ? Math.abs(x.rueda[0] - (x.banda - 52)) <= 1 : Math.abs(x.rueda[0] - x.banda) <= 1 && Math.abs(x.rueda[2]) <= 1),
                  'Parámetros ' + sec + ': una rueda de 56 de alto, a todo el ancho de su fila: ' + JSON.stringify(x));
              }
              if (formato === '9:16') assert.ok(Object.values(secciones).every(x => x.compacta && x.tapa <= 53), 'en 9:16 va la compacta y tapa 53 px o menos: ' + JSON.stringify(secciones));
              if (width === 395 && formato === '4:3') assert.ok(Object.values(secciones).every(x => !x.compacta && x.tapa === 0), 'a 395 × 821 en 4:3 va la completa y no tapa: ' + JSON.stringify(secciones));
              await aReposo(page, toca);
              const cerrada = await medida();
              assert.ok(cerrada.vista === 'reposo' && cerrada.tapa === 0 && !cerrada.tapaSi && JSON.stringify(cerrada.visor) === JSON.stringify(reposo.visor), 'al cerrar no queda nada sobre la imagen: ' + JSON.stringify(cerrada));
              await page.evaluate(() => flipShell.pickCam('CONSOLA', 'PIXEL'));
              await esperaBanda(page);
            });
            casos++;
          }
        }
      }
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  }
  return casos;
}

(async () => {
  const browser = await launch();
  let casos = 0;
  const fallos = [];
  try {
    for (const piel of ['interfaz','objeto']) {
      const {page,context,errors} = await openFlip(browser, {piel,context:{deviceScaleFactor:1,serviceWorkers:'block'}});
      try {
        await cierraPrimera(page);
        await page.evaluate(() => document.fonts.ready);
        for (const tema of ['claro','oscuro']) {
          await page.evaluate(t => flipRollo.setTheme(t), tema);
          for (const [width,height] of pantallas) {
            await page.setViewportSize({width,height});
            let pie, anchoFicha;
            for (const [f, formato] of formatos.entries()) {
              await page.evaluate(async f => {
                // (los mandos de Ajustes se arman la primera vez que se abre el panel)
                if (!document.querySelector('.flip-settings-tile')) { _toggleFlipSettings(true); _toggleFlipSettings(false); }
                document.querySelector('.flip-settings-tile[data-aspect="' + f + '"]').click();
                for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
              }, formato);
              const m = await page.evaluate(medir);
              const sitio = [piel,tema,width+'x'+height,formato].join(' ');
              try {
                assert.ok(m.selector && !m.abierta, 'Cámaras se abre desde reposo');
                const anchos = piel === 'interfaz' ? { 360: 62.8, 393: 69.4, 395: 69.8, 412: 73.2, 430: 76.8 } :
                  { 360: 62.8, 393: 69, 395: 69.4, 412: 72.8, 430: 76.4 };
                assert.ok(Math.abs(m.shutter[0] - anchos[width]) <= 1 && Math.abs(m.shutter[1] - 56) <= 1,
                  'disparador · cinco posiciones, 56 px de alto: ' + m.shutter);
                pie ??= m.pie;
                assert.ok(Math.abs(m.pie - pie) <= 1 && Math.abs(height - m.pie - 8) <= 1, 'anclaje del disparador, 8 px sobre el borde: ' + (height - m.pie));
                assert.ok(Math.abs(m.centro) <= 1 && Math.abs(m.ventana[0] - m.ventana[1]) <= 1, 'centrada en su ventana: ' + JSON.stringify(m.ventana));
                const [arriba, abajo] = HUECO[piel][width + 'x' + height][f];
                assert.ok(Math.abs(m.arriba - arriba) <= 1 && Math.abs(m.separacion[0] - abajo) <= 1,
                  'hueco cabecera → imagen → banda: ' + JSON.stringify([m.arriba, m.separacion[0]]) + ' · diseño ' + JSON.stringify([arriba, abajo]));
                if (formato === '9:16') assert.ok(Math.max(m.arriba, m.separacion[0]) <= 96, 'en 9:16 la imagen llena: hueco mayor ≤ 96 px');
                assert.ok(Math.abs(m.visor[2] - m.maxima) <= 1, 'visor máximo');
                assert.ok(m.blancos, 'blancos de los rieles');
                assert.ok(m.reticula.every(x => Math.abs(x) <= 1), 'mismos márgenes en las dos bandas');
                assert.ok(Math.abs(m.separacion[1] - 12) <= 1, 'aire entre las dos bandas, 12 px: ' + m.separacion[1]);
                await abreCamaras(page, 'digital', selector => page.locator(selector).first().tap());
                const opened = await page.evaluate(medir);
                assert.deepEqual(opened.visor, m.visor, 'abrir Cámaras no reduce el visor');
                assert.ok(opened.abierta && opened.enteras === ENTERAS[width] && opened.visibles === ENTERAS[width] + 1 && opened.asomo,
                  ENTERAS[width] + ' cámaras enteras y una más visible en el degradado: ' + JSON.stringify([opened.enteras, opened.visibles]));
                const [fw, fh] = opened.ficha;
                anchoFicha ??= fw;
                assert.ok(Math.abs(fw - FICHA[piel][width]) <= 1 && fw === anchoFicha && Math.abs(fh - ALTO_FICHA(width)) <= 1,
                  'ficha de ' + FICHA[piel][width] + ' × ' + ALTO_FICHA(width) + ' px, la misma en todos los formatos: ' + JSON.stringify([fw, fh, anchoFicha]));
                assert.ok(fw * fh / (m.visor[2] * m.visor[3]) <= .15, 'área de la ficha ≤ 15 % del visor');
                if (width === 395 && formato === '9:16') assert.equal(await page.locator('#navCameraToggle').getAttribute('aria-expanded'), 'true');
                await page.locator('#navCameraToggle').tap();
                assert.equal(await page.locator('#navCameraToggle').getAttribute('aria-expanded'), 'false');
                assert.equal(await page.locator('#navStrip').isVisible(), false);
                // (v166 · la bandeja) Variantes y Parámetros tampoco reducen el visor (crecen sobre el hueco, o encima);
                // al cerrarlos vuelve el de reposo.
                const toca = selector => page.locator(selector).first().tap();
                await abreVariantes(page, toca);
                assert.deepEqual((await page.evaluate(medir)).visor, m.visor, 'abrir Variantes no reduce el visor');
                await aReposo(page, toca);
                await page.locator('#deckAdjust').tap();
                await page.waitForFunction(() => document.body.classList.contains('cam-edit-open'));
                assert.deepEqual((await page.evaluate(medir)).visor, m.visor, 'abrir Parámetros no reduce el visor');
                await aReposo(page, toca);
                assert.deepEqual((await page.evaluate(medir)).visor, m.visor, 'al cerrar, el visor es el de reposo');
              } catch (error) {
                fallos.push(sitio + ' · ' + error.message + ' · ' + JSON.stringify(m));
                await aReposo(page).catch(() => {});   // (lo que siga empieza en reposo: una falla no arrastra a las demás)
              }
              casos++;
            }
          }
        }
        // En VIRTUAL la botonera tiene una fila propia. Variantes sigue
        // siendo alcanzable incluso cuando esa fila obliga a plegar Cámaras.
        await page.setViewportSize({width:360, height:640});
        await page.evaluate(() => { applyCamAspect(4,3); _setCamFamily('CONSOLA','PIXEL'); });
        await esperaBanda(page);
        await abreVariantes(page, selector => page.locator(selector).first().tap());
        assert.ok(await page.locator('#navPicker[open] [data-nav-variant="PIXEL"]').isVisible());
        await page.locator('[data-nav-back]').tap();
        assert.deepEqual(errors, []);
      } finally { await context.close(); }
    }
    casos += await bandeja(browser, fallos);
  } finally { await browser.close(); }
  assert.deepEqual(fallos, []);
  console.log('PASS · formatos · '+casos+' combinaciones de pantalla, formato, piel y tema (con la bandeja abierta)');
})().catch(e => {console.error(e);process.exitCode=1;});
