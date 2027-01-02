// La piel INTERFAZ: mancha, forma curva, letra gorda en minúsculas y el grano comiéndose el borde.
// Lo que tiene que seguir siendo verdad (con números):
//   · ninguna pieza lleva esquina cortada (clip-path) ni contorno: son manchas de color, con su radio
//     (píldora en las teclas, 22 en tarjetas, 16 en las cartas de CLON, 12 en las miniaturas, 26 arriba
//     en las hojas que suben);
//   · la letra: acciones en minúsculas (con CSS: el texto no cambia), siglas y nombres como están,
//     teclas en peso 800 y tracking negativo, y la letra de puntos fuera de todo lo que mide ≤ 12 px;
//   · el canto comido se hornea al arrancar (texturas de nueve cortes en URLs blob:), se pone
//     si-bordes-listos, se rehornea al cambiar de tema y las URLs viejas se sueltan;
//   · el tamaño del grano se mide en px CSS por autocorrelación y se nota sin
//     velar; el canto de las formas está comido por ese mismo ruido; y el grano nunca va sobre el
//     visor, ni en las esquinas de la hoja que sube sobre él, ni sobre el QR de PASAR (que se lee);
//   · no hay rayas entre los cortes del border-image con densidad 3,4;
//   · todo lo que se toca mide 44 px; los contrastes de texto pasan AA en claro y en oscuro;
//   · la piel OBJETO no cambia nada: sin las reglas de INTERFAZ se calcula exactamente igual.
//   FLIP_URL=http://127.0.0.1:8760 node tests/piel.cjs
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launch, openFlip, abreVariantes, abreCamaras, aReposo, aLaVista } = require('./lib/harness.cjs');
require('./lib/harness.cjs').BASE = true;   // mide la capa base, debajo de los estilos
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const CAM = { sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 30 } };
// (v157: también la capa de encima, la que va sobre la letra y los iconos, y la del rótulo de la tira de cámaras)
const DYE = 'html body[data-piel] :is(.grano.grano, .grano-sobre.grano-sobre), html body[data-piel] #camDeck .nav-strip-tile > span::after, html body[data-piel] .clon-carta > b::after { background: #f0f !important; opacity: 1 !important; }';
// Las 24 reglas de silueta.css que valen para las dos pieles (ver el punto 11). Iguales a las de antes
// de la piel nueva, salvo una: el grano de la galería de CLON también se esconde en OBJETO.
const HUELLA_COMUNES = { n: 24, huella: '517fbd83' };   // (v175: fuera las dos del pie de apariencia, que ahora es una hoja)   // (textos v137: fuera la regla común del rótulo «APARIENCIA», .si-personal > small)

// Fracción de píxeles magenta (el grano teñido) en un rectángulo de la página.
async function magenta(page, rect) {
  const shot = (await page.screenshot({ clip: rect })).toString('base64');
  return page.evaluate(async data => {
    const img = new Image(); img.src = 'data:image/png;base64,' + data; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let hit = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 235 && d[i + 1] < 20 && d[i + 2] > 235) hit++;
    return +(hit / (d.length / 4)).toFixed(4);
  }, shot);
}
const caja = (page, sel) => page.evaluate(sel => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }, sel);

(async () => {
  const browser = await launch();
  try {
    // (lee motores por su global, sin pasar por la interfaz: los pide ya cargados)
    const { page, errors } = await openFlip(browser, { ...CAM, todoCargado: true });
    await page.waitForFunction(() => document.body.classList.contains('si-bordes-listos'), null, { timeout: 15000 });
    await page.waitForTimeout(500);

    // ── 1 · El canto comido: horneado al arrancar ──
    const horno = await page.evaluate(() => {
      const b = flipPiel.bordes(), cs = getComputedStyle(document.documentElement);
      return { ...b, urls: b.piezas.filter(n => !n.startsWith('mascota')).map(n => cs.getPropertyValue('--si-f-' + n).trim()), mascota: document.querySelector('#deckShutter .silueta .horneada').getAttribute('href') || '', mascotas: [...document.querySelectorAll('#deckShutter .silueta :is(.horneada, .si-zona)')].map(i => i.getAttribute('href') || ''), cortes: ['22', '16', '12', 'h26'].map(n => cs.getPropertyValue('--si-sl-' + n).trim()), dpr: devicePixelRatio };
    });
    assert.ok(horno.listo && horno.texturas === horno.piezas.length && horno.vivas === horno.texturas, 'todas las texturas horneadas y vivas: ' + JSON.stringify(horno));
    assert.ok(horno.urls.every(u => /^url\("blob:/.test(u)), 'cada textura es una URL blob: (nada nuevo en la red): ' + horno.urls.filter(u => !/^url\("blob:/.test(u)).join(', '));
    assert.ok(/^blob:/.test(horno.mascota) && horno.azul, 'el cuerpo de la mascota también sale del horno, y el horno usa el ruido azul: ' + JSON.stringify({ mascota: horno.mascota.slice(0, 12), azul: horno.azul }));
    assert.ok(horno.mascotas.length === 6 && horno.mascotas.every(u => /^blob:/.test(u)), '(v157) sus tres composiciones (una por cajón) y sus tres zonas, horneadas de una vez: ' + horno.mascotas.map(u => u.slice(0, 5)).join(','));
    assert.equal(horno.escala, Math.min(4, Math.max(1, horno.dpr)), 'hornea a la densidad de la pantalla (un punto de la textura, un punto físico)');
    assert.deepEqual(horno.cortes, [24, 18, 14, 28].map(n => String(Math.round(n * horno.escala))), 'los cortes, a esa densidad');
    assert.ok(horno.ms < 1500, 'hornear todas cuesta poco: ' + horno.ms + ' ms de trabajo (en tareas sueltas)');
    step('el canto comido se hornea al arrancar', { texturas: horno.texturas, escala: horno.escala, ms: horno.ms });

    // ── 2 · Forma: manchas sin esquina cortada ni contorno, con su radio ──
    await abreCamaras(page, 'digital');
    const radioFamilia = await page.locator('#cameraFamily [aria-selected="true"]').evaluate(el => getComputedStyle(el).borderTopLeftRadius);
    // (el peso del nombre de las fichas grandes de Cámaras, para cotejar el de las de Variantes en el punto 3)
    const pesoFichaCamaras = await page.evaluate(() => +getComputedStyle([...document.querySelectorAll('#navStrip .nav-strip-tile > span')].find(n => n.getClientRects().length)).fontWeight);
    await page.evaluate(() => _setCamFamily('VFD', 'STD'));   // (v181: la hoja de variantes queda para las cámaras de muchas versiones)
    await abreVariantes(page);
    await page.waitForTimeout(350);
    const forma = await page.evaluate(() => {
      const cs = (e, p) => getComputedStyle(e, p || null);
      const out = { cortadas: [], conContorno: [], sinCanto: [] };
      const piezas = [...document.querySelectorAll('#shellTop .hw, #camDeck .hw:not(.look):not(.hw-switch), .deck-group.is-on')].filter(e => e.getBoundingClientRect().width);
      for (const e of piezas) {
        for (const p of [null, '::before', '::after']) { const s = cs(e, p); if (s.clipPath !== 'none') out.cortadas.push((e.id || e.className) + (p || '')); }
        const s = cs(e);
        if (s.boxShadow !== 'none' || parseFloat(s.borderTopWidth) > 0) out.conContorno.push(e.id || e.className);
        // (la mascota lleva su canto en una máscara: se mide aparte)
        const transparente = ['shellMic', 'shellAudio', 'shellSettings', 'deckShutter'].includes(e.id) || cs(e, '::before').content === 'none' || cs(e, '::before').display === 'none';
        if (!transparente && !/blob:/.test(cs(e, '::before').borderImageSource)) out.sinCanto.push(e.id || e.className);
      }
      const r = (sel, p) => { const e = document.querySelector(sel); return e ? cs(e, p).borderTopLeftRadius : null; };
      out.radios = {
        tecla: r('#navPicker [data-nav-variant]'), modo: r('#shellModule', '::before'), ficha: null,
        hoja: r('#navPicker .nav-panel'), toma: r('#deckGallery b'),
      };
      // el color de la mancha (núcleo) es el de la tecla, no un contorno
      const tecla = document.querySelector('#navPicker [data-nav-variant]:not([aria-current])'), body = cs(document.body);
      // (v166 · la bandeja: en la ficha grande la mancha la pinta su ::before, a toda la caja y con el canto horneado;
      //  el fondo del elemento queda transparente)
      const propio = cs(tecla).backgroundColor, antes = cs(tecla, '::before');
      const pintaAntes = propio === 'rgba(0, 0, 0, 0)' && antes.content !== 'none' && antes.position === 'absolute'
        && ['top', 'right', 'bottom', 'left'].every(lado => parseFloat(antes[lado]) === 0);
      out.mancha = [pintaAntes ? antes.backgroundColor : propio, body.getPropertyValue('--si-banda-tecla').trim()];
      return out;
    });
    assert.deepEqual(forma.cortadas, [], 'ninguna esquina cortada');
    assert.deepEqual(forma.conContorno, [], 'ningún contorno de línea');
    assert.deepEqual(forma.sinCanto, [], 'cada mancha lleva su canto comido: ' + forma.sinCanto.join(', '));
    forma.radios.ficha = radioFamilia;
    assert.deepEqual(forma.radios, { tecla: '8px', modo: '999px', ficha: '999px', hoja: '0px', toma: '12px' }, 'los radios: ' + JSON.stringify(forma.radios));
    const hex = c => '#' + c.match(/\d+/g).slice(0, 3).map(n => (+n).toString(16).padStart(2, '0')).join('').toUpperCase();
    assert.equal(hex(forma.mancha[0]), forma.mancha[1].toUpperCase(), 'la tecla apagada es una mancha del color de la tecla de la banda');
    step('formas: manchas curvas, sin esquina cortada ni contorno', forma.radios);

    // ── 3 · Letra: minúsculas con CSS, siglas como están, gorda y apretada, sin puntos ≤ 12 px ──
    const letra = await page.evaluate(() => {
      const cs = sel => getComputedStyle(document.querySelector(sel));
      const t = sel => { const e = document.querySelector(sel); return { texto: e.textContent.trim(), visto: e.innerText.trim(), caja: getComputedStyle(e).textTransform, peso: +getComputedStyle(e).fontWeight, tracking: parseFloat(getComputedStyle(e).letterSpacing) || 0 }; };
      const puntos = [];
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = w.nextNode())) {
        const e = n.parentElement; if (!n.textContent.trim() || !e) continue;
        const r = e.getBoundingClientRect(); if (!r.width || r.bottom < 0 || r.top > innerHeight) continue;
        const s = getComputedStyle(e);
        if (/Doto/.test(s.fontFamily) && parseFloat(s.fontSize) <= 12.5 && s.visibility !== 'hidden') puntos.push(e.id || e.className || e.tagName);
      }
      const pesos = Object.fromEntries(['#shellModuleName', '#shellLauncher [data-module="portal"]', '#cameraFamily', '#navPicker [data-nav-variant] span', '#lcdLook'].map(sel => [sel, +getComputedStyle(document.querySelector(sel)).fontWeight]));
      return { pesos, chivo: document.fonts.check('800 12px Chivo') && /^"?Chivo/.test(getComputedStyle(document.querySelector('#shellLauncher [data-module="portal"]')).fontFamily), modo: t('#shellModuleName'), filtro: t('#shellLauncher [data-module="portal"]'), ascii: t('#shellLauncher [data-module="ascii"]'), variante: t('#navPicker [data-nav-variant]'), lectura: t('#lcdLook'), toma: !!document.querySelector('.si-toma .hw-print'), placa: !!document.querySelector('.si-placa, #camDeck .rollo-pie'), seccion: (sel => document.querySelector(sel) ? t(sel) : null)('.si-cajon-fila:not([hidden]) > small'),   // (modulos v137: la fila FILTROS, con su rótulo, salió del cajón; si queda un rótulo a la vista, en minúsculas)
        familia: cs('#lcdFps').fontFamily, puntos };
    });
    await page.keyboard.press('Escape');
    await page.evaluate(() => _setCamFamily('DSI', 'STD')); await page.waitForTimeout(250);
    Object.assign(letra.lectura, await page.evaluate(() => { const e = document.querySelector('#lcdLook'); return { texto: e.textContent.trim(), visto: e.innerText.trim() }; }));
    letra.modo.visto = await page.locator('#shellModuleName').innerText();
    assert.ok(letra.modo.texto === 'CÁMARA' && letra.modo.visto === 'cámara' && letra.modo.caja === 'lowercase', 'la tecla de modo se lee en minúsculas y su texto no cambia: ' + JSON.stringify(letra.modo));
    assert.ok(letra.filtro.caja === 'lowercase' && letra.filtro.peso >= 700 && letra.filtro.tracking < 0, 'un filtro: minúsculas, gordo y apretado: ' + JSON.stringify(letra.filtro));
    assert.ok(letra.ascii.caja === 'none' && letra.ascii.visto === 'ASCII', 'ASCII es una sigla y se queda: ' + JSON.stringify(letra.ascii));
    assert.ok(letra.variante.caja === 'none' && letra.variante.visto === letra.variante.texto, 'los nombres de variante (STD, LGCY…) se quedan como están');
    assert.ok(letra.lectura.caja === 'none' && /DSi/.test(letra.lectura.visto) && letra.lectura.peso === 800, 'la lectura dice DSi tal cual: ' + JSON.stringify(letra.lectura));
    // (v137: sin el rótulo TOMA bajo la miniatura ni la placa «FLIP · FL-27» del pie: relleno)
    assert.ok(!letra.toma && !letra.placa && (!letra.seccion || letra.seccion.visto === letra.seccion.texto.toLowerCase()), 'rótulos en minúsculas; sin rótulo TOMA ni placa del modelo: ' + JSON.stringify({ toma: letra.toma, placa: letra.placa, seccion: letra.seccion }));
    assert.ok(!/Doto/.test(letra.familia), 'la segunda línea de la lectura ya no es de puntos');
    assert.ok(letra.chivo && Object.values(letra.pesos).every(w => w >= 800), 'las teclas y rótulos chicos van gordos (800, en Chivo cargada): ' + JSON.stringify(letra.pesos));
    // (v166 · la bandeja: la variante es una ficha grande —foto y nombre entero en un renglón—; su nombre lleva el mismo
    //  peso que el de las fichas de Cámaras)
    const nombreFicha = letra.pesos['#navPicker [data-nav-variant] span'];
    assert.ok(nombreFicha === pesoFichaCamaras, 'el nombre de la ficha de variante, con el peso de las fichas de Cámaras: ' + JSON.stringify({ nombreFicha, camaras: pesoFichaCamaras }));
    assert.deepEqual(letra.puntos, [], 'nada de letra de puntos a 12 px o menos');
    step('letra: minúsculas con CSS, siglas como están, gorda y apretada', { modo: letra.modo.visto, filtro: letra.filtro.visto, ascii: letra.ascii.visto, lectura: letra.lectura.visto });


    // ── 4 · El grano (receta Ticket 36): tamaño en px CSS, fuerza por tono, sin velo, campana, cantos limpios y nunca sobre el visor ──
    const grano = await page.evaluate(() => {
      const s = getComputedStyle(document.querySelector('#shellTop > .grano'));
      return { pintado: s.imageRendering, tam: s.backgroundSize, tesela: /brand\/silueta\/grano\.webp/.test(s.backgroundImage), opacidad: +s.opacity };
    });
    const szClaro = fs.statSync(path.join(__dirname, '..', 'docs', 'brand', 'silueta', 'grano.webp')).size;
    const szOscuro = fs.statSync(path.join(__dirname, '..', 'docs', 'brand', 'silueta', 'grano-oscuro.webp')).size;
    assert.ok(szClaro + szOscuro <= 80 * 1024, 'las dos teselas pesan ≤ 80 KB juntas: ' + ((szClaro + szOscuro) / 1024).toFixed(1) + ' KB');
    assert.ok(grano.tesela && grano.pintado === 'auto' && Math.abs(parseFloat(grano.tam) - 256) < 0.5 && grano.opacidad > 0.4 && grano.opacidad <= 1, 'la tesela de grano, a 256 px CSS con escalado suave: ' + JSON.stringify(grano));
    // Medida CIE Lab (L*, a*, b*) y FWHM en px CSS en claro y oscuro, comparando con SIN GRANO para el velo (ΔL*).
    const sinLetra = `
      body * { -webkit-text-fill-color: transparent !important; }
      body svg:not(#deckShutter .silueta) { visibility: hidden !important; }
      #shellModuleName, #lcdLook { background: none !important; }
    `;
    const medirGrano = async (selector = '#shellLcd', recorte = [6, 4, -6, -4]) => {
      const liso = await page.addStyleTag({ content: sinLetra });
      const parche = await page.evaluate(([sel, [l, t, r, b]]) => {
        const q = document.querySelector(sel).getBoundingClientRect();
        return { x: q.x + l, y: q.y + t, width: (r > 0 ? r : q.width + r) - l, height: (b > 0 ? b : q.height + b) - t };
      }, [selector, recorte]);
      const conShot = (await page.screenshot({ clip: parche })).toString('base64');
      const antes = await page.evaluate(() => {
        const valor = document.body.dataset.grano;
        document.body.dataset.grano = 'no';
        return valor;
      });
      const sinShot = (await page.screenshot({ clip: parche })).toString('base64');
      await page.evaluate(valor => { document.body.dataset.grano = valor; }, antes);
      await liso.evaluate(node => node.remove());
      return page.evaluate(async ([conData, sinData]) => {
        const carga = async data => {
          const img = new Image(); img.src = 'data:image/png;base64,' + data; await img.decode();
          const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
          const g = c.getContext('2d'); g.drawImage(img, 0, 0);
          return { W: c.width, H: c.height, d: g.getImageData(0, 0, c.width, c.height).data };
        };
        const toLab = (r, g, b) => {
          const lin = u => { u /= 255; return u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4; };
          const R = lin(r), G = lin(g), B = lin(b);
          const f = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
          const x = f((0.4124564 * R + 0.3575761 * G + 0.1804375 * B) / 0.95047);
          const y = f(0.2126729 * R + 0.7151522 * G + 0.0721750 * B);
          const z = f((0.0193339 * R + 0.1191920 * G + 0.9503041 * B) / 1.08883);
          return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
        };
        const con = await carga(conData), sin = await carga(sinData);
        const N = con.W * con.H, L = new Float32Array(N), A = new Float32Array(N), B = new Float32Array(N);
        let mL = 0, mA = 0, mB = 0, baseL = 0, minDelta = 0;
        for (let i = 0; i < N; i++) {
          const [l, a, b] = toLab(con.d[i * 4], con.d[i * 4 + 1], con.d[i * 4 + 2]);
          L[i] = l; A[i] = a; B[i] = b; mL += l; mA += a; mB += b;
          const previo = toLab(sin.d[i * 4], sin.d[i * 4 + 1], sin.d[i * 4 + 2])[0];
          baseL += previo;
          minDelta = Math.min(minDelta, l - previo);
        }
        mL /= N; mA /= N; mB /= N; baseL /= N;
        let vL = 0, vA = 0, vB = 0, m3 = 0, m4 = 0;
        for (let i = 0; i < N; i++) {
          const dl = L[i] - mL, da = A[i] - mA, db = B[i] - mB;
          vL += dl * dl; vA += da * da; vB += db * db; m3 += dl ** 3; m4 += dl ** 4;
        }
        vL /= N; vA /= N; vB /= N;
        const sL = Math.sqrt(vL), sAB = Math.sqrt((vA + vB) / 2);
        const skew = (m3 / N) / (sL ** 3 || 1), kurt = (m4 / N) / (vL * vL || 1) - 3;
        const acf = dx => {
          let s = 0, n = 0;
          for (let y = 0; y < con.H; y++) for (let x = 0; x < con.W - dx; x++) { s += (L[y * con.W + x] - mL) * (L[y * con.W + x + dx] - mL); n++; }
          return s / (n * vL || 1);
        };
        const acfy = dy => {
          let s = 0, n = 0;
          for (let y = 0; y < con.H - dy; y++) for (let x = 0; x < con.W; x++) { s += (L[y * con.W + x] - mL) * (L[(y + dy) * con.W + x] - mL); n++; }
          return s / (n * vL || 1);
        };
        const halfLag = fn => {
          let prev = 1;
          for (let k = 1; k <= Math.ceil(6 * devicePixelRatio); k++) {
            const c = fn(k);
            if (c <= 0.5) return (k - 1) + (prev - 0.5) / Math.max(1e-6, prev - c);
            prev = c;
          }
          return 6 * devicePixelRatio;
        };
        const fwhmCss = (halfLag(acf) + halfLag(acfy)) / devicePixelRatio;
        return { fwhm: fwhmCss, sL, dL: mL - baseL, minDelta, abRatio: sAB / (sL || 1), skew, kurt };
      }, [conShot, sinShot]);
    };
    const medirTema = async () => {
      await page.waitForFunction(() => document.body.classList.contains('si-grano-piezas') && flipPiel.bordes().listo);
      const medidas = {};
      medidas.tierra = await medirGrano();
      medidas.camara = await medirGrano('#shellModule', [17, 11, -17, -11]);
      await abreCamaras(page, 'digital');
      medidas.digital = await medirGrano('#cameraFamily [data-group="digital"]', [5, 8, -5, -8]);
      await aReposo(page);
      await page.evaluate(() => _setCamFamily('VFD', 'STD')); await page.waitForTimeout(250);
      medidas.variantes = await medirGrano('#navRail [data-nav-open="variants"]', [10, 8, -10, -8]);
      await page.evaluate(() => _setCamFamily('DSI', 'STD')); await page.waitForTimeout(250);
      medidas.mascota = await medirGrano('#deckShutter .silueta', [8, 32, 40, 39]);
      medidas.pista = await medirGrano('.cam-mode-track', [18, 5, 28, 12]);
      // La perilla mide 13 px: no da muestra para estadística. Se afirma su material: grano propio,
      // con la tesela, el tamaño y la opacidad de la pista que sí se mide.
      const perilla = await page.evaluate(() => {
        const de = sel => { const e = document.querySelector(sel), g = getComputedStyle(e, '::after'), c = getComputedStyle(e);
          return { imagen: g.backgroundImage !== 'none', tam: g.backgroundSize, opacidad: +g.opacity, lado: Math.round(e.getBoundingClientRect().width), tesela: c.getPropertyValue('--si-g-pieza').trim() }; };
        return { punto: de('.cam-mode-thumb'), pista: de('.cam-mode-track') };
      });
      assert.equal(perilla.punto.lado, 13, 'la perilla mide 13 px');
      assert.ok(perilla.punto.imagen && perilla.pista.imagen, 'perilla y pista llevan grano · ' + JSON.stringify(perilla));
      assert.equal(perilla.punto.tam, perilla.pista.tam, 'la perilla usa el mismo tamaño de grano que la pista');
      assert.ok(perilla.punto.opacidad > 0.3 && perilla.punto.opacidad === perilla.pista.opacidad,
        'la perilla lleva el grano a la misma intensidad que la pista · ' + JSON.stringify(perilla));
      assert.ok(perilla.punto.tesela && perilla.punto.tesela !== perilla.pista.tesela, 'la perilla lleva la tesela de tinta, no la de la pista · ' + JSON.stringify(perilla));
      await page.evaluate(() => _setCamFamily('DSI', 'STD')); await aReposo(page); await page.waitForTimeout(250);
      await page.locator('#cameraColorOpen').click();
      const tinte = await page.addStyleTag({ content: DYE });
      const selected = await aLaVista(page, '#gesColor .ges-muestra.is-on');
      const muestra = await selected.locator('i').boundingBox();
      assert.ok(await selected.evaluate(el => {
        const { x, y, width, height } = el.querySelector('i').getBoundingClientRect();
        return el.contains(document.elementFromPoint(x + width / 2, y + height / 2));
      }), 'se fotografía la muestra activa entera y a la vista');
      const pixeles = await magenta(page, { x: muestra.x + 4, y: muestra.y + 4, width: muestra.width - 8, height: muestra.height - 8 });
      await tinte.evaluate(node => node.remove());
      await aReposo(page);
      assert.equal(pixeles, 0, 'ni una mota de grano sobre la muestra de color');
      return medidas;
    };
    const granoClaro = await medirTema();
    await page.evaluate(() => flipRollo.setTheme(document.body.dataset.tema === 'oscuro' ? 'principal' : 'oscuro'));
    await page.waitForFunction(() => document.body.dataset.tema === 'oscuro' && flipPiel.bordes().listo);
    await page.waitForFunction(() => document.body.classList.contains('si-grano-piezas') &&
      getComputedStyle(document.querySelector('#shellTop > .grano')).backgroundImage.includes('blob:'));
    const granoOscuro = await medirTema();
    await page.evaluate(() => flipRollo.setTheme(document.body.dataset.tema === 'oscuro' ? 'principal' : 'oscuro'));
    await page.waitForFunction(() => document.body.dataset.tema !== 'oscuro' && flipPiel.bordes().listo);
    const rangos = { clara: [1.1, 1.65], media: [2.4, 3.5], oscura: [3.8, 5.4] };
    const tonos = {
      claro: { tierra: 'clara', camara: 'oscura', digital: 'oscura', variantes: 'clara', mascota: 'media', pista: 'clara' },
      oscuro: { tierra: 'oscura', camara: 'clara', digital: 'clara', variantes: 'oscura', mascota: 'media', pista: 'oscura' },
    };
    const entre = (n, min, max) => n >= min && n <= max;
    for (const [tema, medidas] of Object.entries({ claro: granoClaro, oscuro: granoOscuro })) {
      for (const [pieza, datos] of Object.entries(medidas)) {
        const tono = tonos[tema][pieza];
        const mensaje = tema + ' · ' + pieza + ' · ' + JSON.stringify(datos);
        assert.ok(entre(datos.fwhm, 1.5, 1.9), 'FWHM 1.5–1.9 px CSS · ' + mensaje);
        if (tema === 'oscuro') {
          // MEDIO nocturno usa la opción de 2,5 L*: su campo luminoso ya no es simétrico.
          if (pieza === 'tierra') {
            assert.ok(entre(datos.sL, 2.15, 2.85), 'fuerza 2,5 L* en la tierra oscura · ' + mensaje);
            assert.equal(datos.minDelta, 0, 'ninguna mota oscurece la tierra · ' + mensaje);
          }
          continue;
        }
        assert.ok(entre(datos.sL, ...rangos[tono]), 'fuerza de grano para pieza ' + tono + ' · ' + mensaje);
        assert.ok(Math.abs(datos.dL) <= 0.8, 'velo ≤ 0.8 L* · ' + mensaje);
        assert.ok(Math.abs(datos.skew) <= 0.6 && Math.abs(datos.kurt) <= 0.6, 'asimetría y curtosis ≤ 0.6 · ' + mensaje);
        assert.ok(entre(datos.abRatio, 0.25, 0.4), 'croma sutil 0.25–0.40 · ' + mensaje);
      }
    }
    // El canto: transición limpia y angosta (10–90 % en 1.5–2.2 px CSS) y sin aureola (ni en píldora ni en disparador).
    await page.evaluate(() => { document.body.dataset.grano = 'no'; });
    const borde = await page.evaluate(() => { const b = document.getElementById('shellModule').getBoundingClientRect(); return { x: b.x + b.width * 0.3, y: b.y + 4 - 4, width: b.width * 0.4, height: 10 }; });
    const cantoPildora = await page.evaluate(async data => {
      const img = new Image(); img.src = 'data:image/png;base64,' + data; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data, W = c.width, H = c.height, prof = [];
      for (let y = 0; y < H; y++) { let s = 0; for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; s += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; } prof.push(s / W); }
      const fuera = prof[0], dentro = prof[H - 1], rango = fuera - dentro;
      const cruza = t => {
        const meta = fuera - t * rango;
        for (let y = 0; y < H - 1; y++) if (prof[y] >= meta && prof[y + 1] <= meta) return y + (prof[y] - meta) / Math.max(1e-6, prof[y] - prof[y + 1]);
        return -1;
      };
      const y10 = cruza(0.1), y90 = cruza(0.9);
      let halo = 0;
      const lejos = Math.max(0, Math.floor(y10 - 1.5 * devicePixelRatio));
      for (let y = 0; y < lejos; y++) halo = Math.max(halo, fuera - prof[y]);
      return { ancho1090: +((y90 - y10) / devicePixelRatio).toFixed(2), halo: +halo.toFixed(2) };
    }, (await page.screenshot({ clip: borde })).toString('base64'));
    assert.ok(cantoPildora.ancho1090 >= 1.5 && cantoPildora.ancho1090 <= 2.2, 'canto de píldora limpio y angosto (10–90 % en 1.5–2.2 px CSS): ' + JSON.stringify(cantoPildora));
    assert.equal(cantoPildora.halo, 0, 'sin aureola fuera de la píldora: ' + JSON.stringify(cantoPildora));
    // El disparador (la mascota): cuerpo horneado con el mismo canto limpio, sin rocío de tinta ni aureola.
    const mascota = await page.evaluate(() => { const b = document.querySelector('#deckShutter .silueta').getBoundingClientRect(), i = document.querySelector('#deckShutter .silueta .horneada'); return { horno: /^blob:/.test(i.getAttribute('href') || ''), trazo: getComputedStyle(document.querySelector('#deckShutter .silueta > g > g')).display, clip: { x: b.x + b.width / 2 - 4, y: b.y - 5, width: 8, height: 13 } }; });
    const lineaMascota = await page.evaluate(async data => {
      const img = new Image(); img.src = 'data:image/png;base64,' + data; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data, W = c.width, H = c.height, prof = [];
      let tintaOsc = 0;
      for (let y = 0; y < H; y++) {
        let s = 0;
        for (let x = 0; x < W; x++) {
          const i = (y * W + x) * 4;
          s += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
          if (d[i] + d[i + 1] + d[i + 2] < 220 && d[i + 1] <= d[i] + 30) tintaOsc++;
        }
        prof.push(s / W);
      }
      const fuera = prof[0], dentro = prof[H - 1], rango = fuera - dentro;
      const cruza = t => {
        const meta = fuera - t * rango;
        for (let y = 0; y < H - 1; y++) if (prof[y] >= meta && prof[y + 1] <= meta) return y + (prof[y] - meta) / Math.max(1e-6, prof[y] - prof[y + 1]);
        return -1;
      };
      const y10 = cruza(0.1), y90 = cruza(0.9);
      return { ancho1090: +((y90 - y10) / devicePixelRatio).toFixed(2), tintaOsc };
    }, (await page.screenshot({ clip: mascota.clip })).toString('base64'));
    await page.evaluate(() => { document.body.dataset.grano = 'si'; });
    assert.ok(mascota.horno && mascota.trazo === 'none', 'el disparador lleva su cuerpo horneado y ya no pinta el trazo vectorial: ' + JSON.stringify(mascota));
    assert.ok(lineaMascota.tintaOsc === 0 && lineaMascota.ancho1090 >= 1.5 && lineaMascota.ancho1090 <= 2.2, 'el disparador pierde rocío y aureola: canto limpio 1.5–2.2 px CSS: ' + JSON.stringify(lineaMascota));
    // Nunca grano sobre el visor ni sobre el interior del marco del visor.
    await page.evaluate(() => _setCamFamily('VFD', 'STD'));   // (v181: la hoja de variantes queda para las cámaras de muchas versiones)
    await abreVariantes(page);
    const dye = await page.addStyleTag({ content: DYE });
    await page.waitForTimeout(200);
    const cajon = await caja(page, '#navPicker .nav-panel'), visor = await caja(page, '#display');
    const visorLibre = { x: visor.x + 2, y: visor.y + 2, width: visor.width - 4, height: Math.max(4, Math.min(visor.height - 4, cajon.y - visor.y - 4)) };
    const enVisor = await magenta(page, visorLibre);
    const sobreImagen = e => e.x >= visor.x - 0.5 && e.x + e.width <= visor.x + visor.width + 0.5 && e.y >= visor.y - 0.5 && e.y + e.height <= visor.y + visor.height + 0.5;
    const esquinas = [];
    for (const e of [{ x: cajon.x, y: cajon.y, width: 5, height: 5 }, { x: cajon.x + cajon.width - 5, y: cajon.y, width: 5, height: 5 }]) if (sobreImagen(e)) esquinas.push(await magenta(page, e));
    const juntas = await page.evaluate(() => {
      const [a, b] = [...document.querySelectorAll('#navPicker .nav-content [data-nav-variant]')].map(el => el.getBoundingClientRect());
      // (v181: si la hoja pisa la foto, su suelo es liso; el grano se afirma cuando está fuera de ella)
      return { x: a.right + 2, y: a.top + 7, width: b.left - a.right - 4, height: a.height - 14, tapa: document.getElementById('cameraContext').dataset.tapa === 'si' };
    });
    const enHoja = await magenta(page, juntas);
    const marcoCheck = await page.evaluate(() => {
      const cv = document.getElementById('siMarcoVisor'), ds = getComputedStyle(document.getElementById('display'));
      const g = cv && cv.getContext('2d');
      let maxA = 0;
      if (g && cv.width > 40 && cv.height > 40) {
        const d = g.getImageData(Math.floor(cv.width / 2) - 16, Math.floor(cv.height / 2) - 16, 32, 32).data;
        for (let i = 3; i < d.length; i += 4) if (d[i] > maxA) maxA = d[i];
      }
      return { maxA, filter: ds.filter, mask: ds.maskImage, clip: ds.clipPath };
    });
    assert.equal(enVisor, 0, 'ni una mota de grano sobre el visor');
    assert.ok(marcoCheck.maxA === 0 && marcoCheck.filter === 'none' && marcoCheck.mask === 'none' && marcoCheck.clip === 'none', 'el marco del visor deja limpia la foto y sin filter/mask/clip-path en #display: ' + JSON.stringify(marcoCheck));
    // (v181: la hoja va en cuadrícula; si sube sobre la foto mientras está abierta, sus bordes no la manchan)
    assert.ok(esquinas.every(v => v === 0),
      'los bordes de la hoja de variantes no dejan grano en la foto: ' + JSON.stringify(esquinas));
    assert.ok(juntas.tapa || enHoja > 0.98, 'y la tierra visible entre fichas sí lleva grano: ' + enHoja);
    await dye.evaluate(node => node.remove());
    await page.evaluate(() => _setCamFamily('DSI'));
    await page.waitForTimeout(250);
    await page.keyboard.press('Escape');
    step('grano de película en px CSS, por pieza y por tema', { claro: granoClaro, oscuro: granoOscuro });
    step('cantos limpios sin aureola y nunca sobre el visor', { canto: cantoPildora, mascota: lineaMascota, visor: enVisor, esquinas, hoja: enHoja });

    // ── 5 · Sin rayas entre cortes (densidad de la pantalla: ' + dpr + ') ──
    await page.evaluate(() => { document.body.dataset.grano = 'no'; });
    const limpio = await page.addStyleTag({ content: 'body .grano { display: none !important; } body * { -webkit-text-fill-color: transparent !important; } body svg { visibility: hidden !important; } #navPicker .nav-option img, #navPicker .nav-option > i { display: none !important; } #navPicker .nav-option img + span, #navPicker .nav-option > span:not(#si-z):not(#si-w):not(#si-x) { background: none !important; }' });   // (la muestra de cada variante es una foto —desde la v166, el <i> de la ficha grande, y su nombre va en una cápsula—: aquí se mira la mancha de la tecla, no la foto ni la cápsula del nombre)
    await page.evaluate(() => _setCamFamily('VFD', 'STD'));   // (v181: la hoja de variantes queda para las cámaras de muchas versiones)
    await abreVariantes(page);
    await page.waitForTimeout(400);
    await page.keyboard.press('Escape');
    const rayas = {};
    for (const sel of ['#shellModule', '#navPicker [aria-current="true"]', '#navPicker [data-nav-variant]:not([aria-current])', '#cameraFamily [aria-selected="true"]']) {   // (modulos v137: los filtros salieron del cajón)
      if (sel.startsWith('#navPicker')) await abreVariantes(page);
      if (!sel.startsWith('#navPicker') && await page.locator('#navPicker').isVisible()) await page.keyboard.press('Escape');
      if (sel === '#cameraFamily [aria-selected="true"]') await abreCamaras(page, 'digital');
      await aLaVista(page, sel);
      const r = await page.evaluate(sel => { const e = document.querySelector(sel), b = e.getBoundingClientRect(), s = getComputedStyle(e); const iy = parseFloat(s.getPropertyValue('--si-iy')) || 0, ix = parseFloat(s.getPropertyValue('--si-ix')) || 0; const h = b.height - 2 * iy, w = b.width - 2 * ix, margin = Math.min(h / 2 + 2, w / 4); return { x: b.x + ix + margin, y: b.y + iy + 5, width: w - 2 * margin, height: h - 10 }; }, sel);   // (lejos del canto moteado: ahí el ruido es a propósito)
      const shot = (await page.screenshot({ clip: r })).toString('base64');
      rayas[sel] = await page.evaluate(async data => {
        const img = new Image(); img.src = 'data:image/png;base64,' + data; await img.decode();
        const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, c.width, c.height).data, W = c.width, H = c.height, L = (x, y) => { const i = (y * W + x) * 4; return (d[i] + d[i + 1] + d[i + 2]) / 3; };
        const med = a => a.slice().sort((p, q) => p - q)[a.length >> 1];
        const cols = [], rows = [];
        for (let x = 0; x < W; x++) { let s = 0; for (let y = 0; y < H; y++) s += L(x, y); cols.push(s / H); }
        for (let y = 0; y < H; y++) { let s = 0; for (let x = 0; x < W; x++) s += L(x, y); rows.push(s / W); }
        const mc = med(cols), mr = med(rows);
        return +Math.max(...cols.map(v => Math.abs(v - mc)), ...rows.map(v => Math.abs(v - mr))).toFixed(1);
      }, shot);
    }
    await limpio.evaluate(node => node.remove());
    await page.evaluate(() => { document.body.dataset.grano = 'si'; });
    await page.keyboard.press('Escape');
    assert.ok(Object.values(rayas).every(v => v <= 3), 'ninguna raya dentro de las manchas (desvío máximo de una fila o columna, sobre 255): ' + JSON.stringify(rayas));
    step('sin rayas entre cortes', rayas);

    // ── 6 · Blancos de toque de 44 px (en reposo y, desde la v166, con cada bandeja abierta) ──
    await aReposo(page);
    const toquesEn = () => page.evaluate(() => {
      const chicos = [];
      for (const e of document.querySelectorAll('#shellTop .hw, #cameraContext button, #camDeck .deck-main .hw, .si-placa')) {
        const r = e.getBoundingClientRect();
        if (!r.width || getComputedStyle(e).visibility === 'hidden') continue;
        if (e.classList.contains('si-placa')) continue;
        if (Math.round(r.height) < 44 || Math.round(r.width) < 44) chicos.push((e.id || e.className) + ' ' + Math.round(r.width) + '×' + Math.round(r.height));
      }
      return chicos;
    });
    const toques = await toquesEn();
    assert.deepEqual(toques, [], 'todo lo que se toca mide 44 × 44 px o más');
    const toquesBandeja = {};
    await abreCamaras(page, 'digital');
    toquesBandeja.camaras = await toquesEn();
    await abreVariantes(page);
    toquesBandeja.variantes = await toquesEn();
    await aReposo(page);
    await page.locator('#deckAdjust').click();
    await page.waitForFunction(() => document.body.classList.contains('cam-edit-open'));
    toquesBandeja.parametros = await toquesEn();
    await aReposo(page);
    assert.deepEqual(toquesBandeja, { camaras: [], variantes: [], parametros: [] }, 'con la bandeja abierta, todo lo que se toca mide 44 × 44 px o más');
    step('blancos de toque de 44 px, en reposo y con la bandeja abierta');

    // ── 7 · Una sola tierra por tema: ninguna zona cambia de tono, y el campo no lleva morados ──
    const tierra = async () => page.evaluate(() => {
      const cs = sel => getComputedStyle(document.querySelector(sel)), raiz = getComputedStyle(document.body);
      const zonas = {};
      for (const sel of ['#camBody', '#shellTop', '#camDeck', '#cameraContext', '#cameraChoose', '#cameraHome', '.deck-main']) { const e = cs(sel); zonas[sel] = e.backgroundImage !== 'none' ? e.backgroundImage.slice(0, 48) : e.backgroundColor; }
      const portada = cs('#splash'), aparte = getComputedStyle(document.querySelector('.splash-hero'), '::before'), letra = document.querySelector('.splash-hero .rv-letra path');
      // (el matiz de cada color del campo, en grados; morado y violeta caen entre 235 y 335)
      const matices = (raiz.getPropertyValue('--si-campo').match(/rgba?\(([^)]+)\)/g) || []).map(c => { const [r, g, b] = c.match(/[\d.]+/g).map(Number), M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m; if (!d) return -1; const h = M === r ? ((g - b) / d) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4; return Math.round((h * 60 + 360) % 360); });
      const fondoDe = el => { const c = document.createElement('i'); c.style.color = raiz.getPropertyValue('--si-fondo').trim(); el.appendChild(c); const v = getComputedStyle(c).color; c.remove(); return v; };
      return { fondo: fondoDe(document.body), zonas, portada: { campo: /radial-gradient/.test(portada.backgroundImage), color: portada.backgroundColor, pantallaAparte: aparte.content !== 'none', letra: letra && getComputedStyle(letra).fill, tinta: (() => { const c = document.createElement('i'); c.style.color = raiz.getPropertyValue('--si-tinta').trim(); document.body.appendChild(c); const v = getComputedStyle(c).color; c.remove(); return v; })() }, matices };
    });
    const tierras = { claro: await tierra() };
    await page.evaluate(() => flipRollo.setTheme(document.body.dataset.tema === 'oscuro' ? 'principal' : 'oscuro')); await page.waitForTimeout(300);
    tierras.oscuro = await tierra();
    await page.evaluate(() => flipRollo.setTheme(document.body.dataset.tema === 'oscuro' ? 'principal' : 'oscuro')); await page.waitForTimeout(300);
    for (const [k, t] of Object.entries(tierras)) {
      assert.ok(Object.values(t.zonas).every(c => c === t.fondo || c === 'rgba(0, 0, 0, 0)'), k + ': barra, alrededor de la imagen, tira y botonera son la misma tierra (o la dejan ver): ' + JSON.stringify(t));
      assert.ok(t.portada.campo && t.portada.color === t.fondo && !t.portada.pantallaAparte && t.portada.letra === t.portada.tinta, k + ': la portada es una sola hoja (la misma tierra con su campo, sin pantalla aparte) y el logotipo va en tinta: ' + JSON.stringify(t.portada));
      assert.ok(t.matices.length >= 2 && t.matices.every(h => h < 235 || h > 335), k + ': el campo no lleva morados ni violetas: ' + JSON.stringify(t.matices));
    }
    assert.notEqual(tierras.claro.fondo, tierras.oscuro.fondo, 'cada tema tiene su tierra');
    step('una sola tierra por tema; portada de una hoja; campo sin morados', { claro: { fondo: tierras.claro.fondo, matices: tierras.claro.matices }, oscuro: { fondo: tierras.oscuro.fondo, matices: tierras.oscuro.matices } });

    // ── 7b · Tema claro: claro entero alrededor de la imagen (la imagen, el único rectángulo oscuro) ──
    const luz = async () => {
      const zonas = await page.evaluate(() => {
        const r = sel => document.querySelector(sel).getBoundingClientRect(), osd = r('#osd'), img = r('#display'), context = r('#cameraContext'), capture = r('#camDeck .deck-main');
        const regreso = r('#navCameraToggle');
        // (el hueco junto a ‹, a su altura: en reposo es la banda entera; con la bandeja abierta, su fila de abajo)
        const out = { contexto: { x: regreso.right + 2, y: regreso.y + 8, width: 4, height: regreso.height - 16 },
          entreBandas: { x: context.x + 2, y: context.bottom + 2, width: capture.width - 4, height: capture.top - context.bottom - 4 } };
        if (img.top - osd.top > 6) out.visor = { x: osd.x + 4, y: osd.y + 2, width: osd.width - 8, height: img.top - osd.top - 4 };
        else if (osd.bottom - img.bottom > 6) out.visor = { x: osd.x + 4, y: img.bottom + 2, width: osd.width - 8, height: osd.bottom - img.bottom - 4 };
        out.fondo = getComputedStyle(document.getElementById('camBody')).backgroundColor;
        return out;
      });
      const res = { fondoVisor: zonas.fondo };
      for (const [k, clip] of Object.entries(zonas)) {
        if (k === 'fondo') continue;
        res[k] = await page.evaluate(async data => { const img = new Image(); img.src = 'data:image/png;base64,' + data; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; return +(s / (d.length / 4) / 255).toFixed(3); }, (await page.screenshot({ clip })).toString('base64'));
      }
      return res;
    };
    // (v137: los rieles de cuadro, favoritos y color viven en el marco, junto a la imagen: son teclas, no fondo; aquí se mide el fondo)
    const limpio2 = await page.addStyleTag({ content: 'body * { -webkit-text-fill-color: transparent !important; } body svg { visibility: hidden !important; } #gesRiel, #gesColor, #gesTira { visibility: hidden !important; }' });
    const luzClaro = await luz();
    await abreVariantes(page); await page.waitForTimeout(400);
    const cajonClaro = (await luz()).contexto;
    await page.keyboard.press('Escape'); await page.waitForTimeout(250);
    await page.evaluate(() => flipRollo.setTheme(document.body.dataset.tema === 'oscuro' ? 'principal' : 'oscuro'));
    await page.waitForTimeout(600);
    const luzOscuro = await luz();
    await page.evaluate(() => flipRollo.setTheme(document.body.dataset.tema === 'oscuro' ? 'principal' : 'oscuro'));
    await page.waitForTimeout(400);
    await limpio2.evaluate(node => node.remove());
    const lum255 = c => { const [r, g, b] = c.match(/\d+/g).map(Number); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };
    assert.ok(Object.entries(luzClaro).filter(([k]) => k !== 'fondoVisor').every(([, v]) => v > 0.7) && lum255(luzClaro.fondoVisor) > 0.7 && cajonClaro > 0.7, 'en tema claro, alrededor de la imagen (fondo del visor, banda, grupos y cajón) todo es claro: ' + JSON.stringify({ luzClaro, cajonClaro }));
    assert.ok(Object.entries(luzOscuro).filter(([k]) => k !== 'fondoVisor').every(([, v]) => v < 0.2), 'y en tema oscuro sigue oscuro: ' + JSON.stringify(luzOscuro));
    step('tema claro: claro entero alrededor de la imagen; el oscuro, como estaba', { claro: luzClaro, oscuro: luzOscuro });

    // ── 8 · Contrastes (AA) en claro y en oscuro ──
    const contrastes = async () => page.evaluate(() => {
      const cs = getComputedStyle(document.body), v = k => cs.getPropertyValue(k).trim();
      const lum = hexa => { const n = hexa.replace('#', ''); const c = [0, 2, 4].map(i => parseInt(n.slice(i, i + 2), 16) / 255).map(x => x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
      const ratio = (a, b) => { const [x, y] = [lum(v(a)), lum(v(b))].sort((p, q) => q - p); return +((x + 0.05) / (y + 0.05)).toFixed(2); };
      return { 'tinta/fondo': ratio('--si-tinta', '--si-fondo'), 'tinta/tecla': ratio('--si-tinta', '--si-tecla'), 'suave/fondo': ratio('--si-suave', '--si-fondo'), 'suave/tecla': ratio('--si-suave', '--si-tecla'), 'sobre-tinta/tinta': ratio('--si-sobre-tinta', '--si-tinta'),
        'banda-tinta/banda': ratio('--si-banda-tinta', '--si-banda'), 'banda-tinta/banda-tecla': ratio('--si-banda-tinta', '--si-banda-tecla'), 'banda-tinta/banda-carta': ratio('--si-banda-tinta', '--si-banda-carta'),
        'banda-suave/banda': ratio('--si-banda-suave', '--si-banda'), 'banda-suave/banda-tecla': ratio('--si-banda-suave', '--si-banda-tecla'), 'banda-ficha-tinta/banda-ficha': ratio('--si-banda-ficha-tinta', '--si-banda-ficha'),
        'sobre-acento/acento': ratio('--si-sobre-acento', '--si-acento'), 'sobre-acento/acento-pulsado': ratio('--si-sobre-acento', '--si-acento-pulsado') /* (v166: lo elegido en la bandeja) */, 'marfil/pantalla': ratio('--si-marfil', '--si-pantalla'), 'pantalla-suave/pantalla': ratio('--si-pantalla-suave', '--si-pantalla'), 'marfil/pildora': ratio('--si-marfil', '--si-visor-pildora'), 'tinta/carta': ratio('--si-tinta', '--si-carta') };
    });
    const claro = await contrastes();
    await page.evaluate(() => flipRollo.setTheme(document.body.dataset.tema === 'oscuro' ? 'principal' : 'oscuro'));
    const oscuro = await contrastes();
    for (const [nombre, r] of [...Object.entries(claro).map(([k, x]) => ['claro ' + k, x]), ...Object.entries(oscuro).map(([k, x]) => ['oscuro ' + k, x])]) assert.ok(r >= 4.5, nombre + ' pasa AA: ' + r);
    step('contrastes AA', { claro, oscuro });

    // ── 9 · Cambiar de tema rehornea, y las URLs de antes se sueltan ──
    const viejas = horno.urls.map(u => u.slice(5, -2));
    await page.waitForFunction(v => {
      const newUrl = getComputedStyle(document.documentElement).getPropertyValue('--si-f-tecla');
      return flipPiel.bordes().listo && newUrl && !newUrl.includes(v);
    }, viejas[0], { polling: 100, timeout: 25000 });
    await page.waitForTimeout(300);
    const tema = await page.evaluate(async viejas => {
      const sueltas = await Promise.all(viejas.map(u => fetch(u).then(() => false, () => true)));
      return { sueltas: sueltas.filter(Boolean).length, total: viejas.length, estado: flipPiel.bordes(), modo: getComputedStyle(document.querySelector('#shellModule'), '::before').backgroundColor };
    }, viejas);
    assert.equal(tema.sueltas, tema.total, 'al rehornear, las texturas viejas se sueltan (ninguna URL blob: queda viva sin uso)');
    assert.ok(tema.estado.listo && tema.estado.vivas === tema.estado.texturas, 'y las nuevas están todas');
    assert.equal(hex(tema.modo), '#F3EEDD', 'con el tema oscuro, la tecla de modo es la mancha clara del tema');
    await page.evaluate(() => flipRollo.setTheme(document.body.dataset.tema === 'oscuro' ? 'principal' : 'oscuro'));
    step('el tema rehornea y suelta las URLs viejas', { sueltas: tema.sueltas });

    // ── 9b · Las paletas: se eligen en Modos › Apariencia; cada una, en claro y en oscuro ──
    await page.waitForFunction(() => flipPiel.bordes().listo);
    await page.locator('#shellModule').click(); await page.waitForTimeout(500);
    await page.locator('#aparienciaAbrir').click();
    const lee = () => page.evaluate(() => ({ puesta: [...document.querySelectorAll('[data-apariencia="paleta"][aria-pressed="true"]')].map(b => b.dataset.valor), paleta: document.body.dataset.paleta, guardada: localStorage.getItem('flip.paleta') }));
    const tecla = { ...(await lee()), lista: await page.evaluate(() => flipPiel.paletas), horneada: await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--si-f-tecla')) };
    assert.deepEqual([tecla.puesta, tecla.paleta, tecla.lista], [['olivo'], 'olivo', ['olivo', 'barro', 'petroleo', 'anil']], 'de fábrica va la paleta OLIVO y la hoja la marca: ' + JSON.stringify(tecla));
    await page.locator('[data-apariencia="paleta"][data-valor="barro"]').click();
    assert.deepEqual(await lee(), { puesta: ['barro'], paleta: 'barro', guardada: 'barro' }, 'un toque la cambia, la marca y la guarda');
    await page.locator('#aparienciaPanel header button').click();
    await page.waitForFunction(v => { const u = getComputedStyle(document.documentElement).getPropertyValue('--si-f-tecla'); return u && u !== v && flipPiel.bordes().listo; }, tecla.horneada, { timeout: 25000 });   // (los cantos se rehornean con el color nuevo)
    await page.locator('#launcherClose').click(); await page.waitForTimeout(400);
    const paletas = {};
    for (const nombre of tecla.lista) {
      await page.evaluate(n => flipPiel.paleta(n), nombre);
      for (const modo of ['claro', 'oscuro']) {
        if (modo === 'oscuro') { await page.evaluate(() => flipRollo.setTheme(document.body.dataset.tema === 'oscuro' ? 'principal' : 'oscuro')); await page.waitForTimeout(250); }
        const c = await contrastes(), t = await tierra(), k = nombre + ' ' + modo;
        paletas[k] = { contrasteMinimo: Math.min(...Object.values(c)), fondo: t.fondo, matices: t.matices };
        for (const [par, r] of Object.entries(c)) assert.ok(r >= 4.5, k + ' · ' + par + ' pasa AA: ' + r);
        assert.ok(Object.values(t.zonas).every(z => z === t.fondo || z === 'rgba(0, 0, 0, 0)'), k + ': una sola tierra en barra, alrededor de la imagen, tira y botonera: ' + JSON.stringify(t.zonas));
        assert.ok(t.portada.campo && t.portada.color === t.fondo && !t.portada.pantallaAparte && t.portada.letra === t.portada.tinta, k + ': la portada es una sola hoja con el logotipo en tinta: ' + JSON.stringify(t.portada));
        assert.ok(t.matices.length >= 2 && t.matices.every(h => h < 235 || h > 335), k + ': el campo no lleva morados: ' + JSON.stringify(t.matices));
        if (modo === 'oscuro') { await page.evaluate(() => flipRollo.setTheme(document.body.dataset.tema === 'oscuro' ? 'principal' : 'oscuro')); await page.waitForTimeout(250); }
      }
    }
    assert.equal(new Set(Object.values(paletas).map(x => x.fondo)).size, 8, 'las ocho combinaciones (cuatro paletas × claro y oscuro) tienen cada una su tierra: ' + JSON.stringify(paletas));
    // (en la piel OBJETO no hay paletas: la tecla no sale, y la paleta elegida no le cambia nada)
    const enObjeto = await page.evaluate(() => { flipPiel.set('objeto'); const v = (() => { const b = document.getElementById('aparienciaAbrir'); b.click(); const h = document.getElementById('apariencia-paleta').closest('section').hidden; document.getElementById('aparienciaPanel').close(); return h ? 'none' : 'visible'; })(); flipPiel.set('interfaz'); return { tecla: v, vuelve: (() => { const b = document.getElementById('aparienciaAbrir'); b.click(); const h = document.getElementById('apariencia-paleta').closest('section').hidden; document.getElementById('aparienciaPanel').close(); return h ? 'none' : 'visible'; })() !== 'none' }; });
    assert.deepEqual(enObjeto, { tecla: 'none', vuelve: true }, 'la tecla de paleta solo sale en la piel INTERFAZ');
    await page.evaluate(() => flipPiel.paleta('olivo'));
    await page.waitForTimeout(300);
    await page.waitForFunction(() => flipPiel.bordes().listo, null, { timeout: 25000 });
    step('cuatro paletas: tecla en Apariencia, se guarda, rehornea; AA, una sola tierra y campo sin morados en las ocho', paletas);

    // ── 10 · CLON · PASAR: el QR, nítido, sin grano encima, y se lee ──
    await page.waitForFunction(() => window.flipClon);
    await page.addScriptTag({ content: fs.readFileSync(path.join(__dirname, 'lib/clon-estilos.js'), 'utf8') });
    const id = await page.evaluate(() => { const E = clonEstilos, n = 256, A = E.scenes.retrato(n); const l = flipClon.keep(flipClon.learn(E.styled(A, E.recipes.neon), n, n)); flipClon.keep(flipClon.learn(E.styled(A, E.recipes.cartel), n, n)); flipClon.use(l.id); return l.id; });
    await page.waitForTimeout(600);
    await page.evaluate(() => flipClon.gallery(true));
    await page.waitForTimeout(500);
    const galeria = await page.evaluate(() => { const g = document.getElementById('clonGaleria'), carta = g.querySelector('.clon-carta'); return { grano: !!g.querySelector(':scope > .grano'), carta: getComputedStyle(carta, '::before').borderTopLeftRadius, mini: getComputedStyle(carta.querySelector('.clon-mini')).borderTopLeftRadius, minis: getComputedStyle(carta.querySelector('.clon-mini')).zIndex }; });
    assert.deepEqual(galeria, { grano: true, carta: '16px', mini: '11px', minis: '4' }, 'la galería: hoja con grano, cartas de 16 con miniatura de 11 por encima del grano');
    await page.locator('[data-clon="pasar"]').click();
    await page.waitForTimeout(400);
    // (el lienzo se ajusta con object-fit: contain: el QR es el cuadrado del medio; a los lados está la capa)
    const qr = await page.evaluate(() => { const c = document.getElementById('clonQr'), r = c.getBoundingClientRect(), lado = Math.min(r.width, r.height); return { x: r.x + (r.width - lado) / 2, y: r.y + (r.height - lado) / 2, width: lado, height: lado }; });
    const dye2 = await page.addStyleTag({ content: DYE });
    await page.waitForTimeout(150);
    const sobreQr = await magenta(page, { x: qr.x + 2, y: qr.y + 2, width: qr.width - 4, height: qr.height - 4 });
    await dye2.evaluate(node => node.remove());
    await page.waitForTimeout(150);
    let lector = null;
    if (await page.evaluate(() => typeof BarcodeDetector !== 'undefined')) {
      const png = (await page.screenshot({ clip: { x: qr.x - 6, y: qr.y - 6, width: qr.width + 12, height: qr.height + 12 } })).toString('base64');
      lector = await page.evaluate(async data => {
        const img = new Image(); img.src = 'data:image/png;base64,' + data; await img.decode();
        try { return (await new BarcodeDetector({ formats: ['qr_code'] }).detect(img)).map(f => f.rawValue); } catch (error) { return 'error: ' + error; }
      }, png);
    }
    const esperado = await page.evaluate(id => flipClon.pass.qrText(id), id);
    assert.equal(sobreQr, 0, 'ni una mota de grano sobre el QR');
    if (Array.isArray(lector) && lector.length) { assert.equal(lector[0], esperado, 'el QR, fotografiado de la pantalla, se lee'); step('PASAR: el QR sin grano y se lee de la pantalla', { lado: Math.round(qr.width) }); }
    else step('PASAR: el QR sin grano (este navegador no trae lector de códigos: ' + JSON.stringify(lector) + ')', { lado: Math.round(qr.width) });
    await page.locator('#clonCapa .clon-pase [data-clon="capa-cerrar"]').click();
    await page.evaluate(() => flipClon.gallery(false));
    assert.deepEqual(errors, [], 'sin errores');
    await page.context().close();

    // ── 11 · La piel OBJETO no cambia nada ──
    // (a) en OBJETO no se hornea nada ni se pone ninguna clase;
    // (b) quitando de silueta.css todas las reglas de INTERFAZ, OBJETO se calcula exactamente igual.
    const css = fs.readFileSync(path.join(__dirname, '..', 'docs', 'silueta.css'), 'utf8');
    const tmp = await browser.newPage();
    const recortado = await tmp.evaluate(text => {
      const sheet = new CSSStyleSheet(); sheet.replaceSync(text);
      let quitadas = 0;
      const fuera = (list, owner) => { for (let i = list.length - 1; i >= 0; i--) { const r = list[i]; if (r.cssRules && !r.selectorText) fuera(r.cssRules, r); else if (r.selectorText && r.selectorText.split(',').every(sel => /data-piel="interfaz"\]/.test(sel) && !/:not\(\[data-piel="interfaz"\]\)/.test(sel))) { owner.deleteRule(i); quitadas++; } } };
      fuera(sheet.cssRules, sheet);
      return { css: [...sheet.cssRules].map(r => r.cssText).join('\n'), quitadas };
    }, css);
    await tmp.close();
    assert.ok(recortado.quitadas > 300, 'se quitan las reglas de INTERFAZ: ' + recortado.quitadas);
    const objeto = async quitar => {
      const ctx = await browser.newContext({ ...require('./lib/harness.cjs').PIXEL });
      await ctx.addInitScript({ path: path.join(__dirname, 'lib', 'sin-estilo.js') });
      if (quitar) await ctx.route('**/silueta.css', route => route.fulfill({ body: recortado.css, contentType: 'text/css' }));
      return ctx;
    };
    const medir = async ctx => {
      await ctx.addInitScript({ path: path.join(__dirname, 'scenes.js') });
      await ctx.addInitScript({ path: path.join(__dirname, 'lib', 'page-kit.js') });
      // (la capa base; los estilos tienen su medida en confeti.cjs)
      await ctx.addInitScript(() => { try { localStorage.setItem('flip.piel', 'objeto'); localStorage.setItem('flip.estilo', 'sobrio'); } catch (_) {} });
      await ctx.addInitScript(config => { window.__flipSceneCamera = config; }, CAM.sceneCamera);
      await ctx.addInitScript({ path: path.join(__dirname, 'lib', 'scene-camera.js') });
      const p = await ctx.newPage();
      await p.goto(require('./lib/harness.cjs').URL);
      await p.locator('#btnSplashOriginal').click();
      await p.waitForFunction(() => vid.videoWidth > 0, null, { timeout: 15000 });
      await p.waitForTimeout(1500);
      await p.evaluate(() => document.fonts.ready);   // (el ancho de un rótulo depende de que su letra ya haya cargado: se espera, o la medida baila entre corridas)
      await p.waitForTimeout(150);
      const r = await p.evaluate(() => {
        const P = ['display', 'position', 'width', 'height', 'background-color', 'background-image', 'color', 'font-family', 'font-size', 'font-weight', 'letter-spacing', 'text-transform', 'border-top-left-radius', 'border-image-source', 'box-shadow', 'clip-path', 'opacity', 'z-index', 'padding-top', 'image-rendering', 'visibility', 'content'];
        const out = {}, seen = {};
        for (const node of document.querySelectorAll('#shellTop *, #camDeck *, #shellLauncher *, #splash *, #shellTop, #camDeck, #shellLauncher')) {
          if (node.closest('svg') && node.tagName !== 'svg') continue;
          if (node.classList.contains('splash-char')) continue;          // (letras sueltas de la portada, escondidas y con posición al azar)
          let key = node.tagName + (node.id ? '#' + node.id : '') + '.' + String(node.className && node.className.baseVal !== undefined ? node.className.baseVal : node.className).trim().split(/\s+/).filter(c => !/^(paso|pop|guino|retroceso|mareo|is-down)$/.test(c)).sort().join('.');
          seen[key] = (seen[key] || 0) + 1; key += '~' + seen[key];
          for (const ps of [null, '::before', '::after']) { const s = getComputedStyle(node, ps); if (ps && (s.content === 'none' || s.content === 'normal')) continue; out[key + (ps || '')] = P.map(x => s.getPropertyValue(x)).join('|'); }
        }
        return { estilos: out, horno: flipPiel.bordes(), clase: document.body.classList.contains('si-bordes-listos'), vars: getComputedStyle(document.documentElement).getPropertyValue('--si-f-tecla').trim() };
      });
      await ctx.close();
      return r;
    };
    // (c) las reglas de silueta.css que valen para las dos pieles (las que no cuelgan de
    //     body[data-piel="interfaz"]) son las de siempre: si alguien cambia una, esta huella cambia.
    const comunes = (() => {
      const out = [], walk = (t, pre) => {
        let i = 0;
        while (i < t.length) {
          const open = t.indexOf('{', i); if (open < 0) break;
          const sel = t.slice(i, open).trim();
          let depth = 1, j = open + 1;
          while (depth && j < t.length) { if (t[j] === '{') depth++; else if (t[j] === '}') depth--; j++; }
          const cuerpo = t.slice(open + 1, j - 1);
          if (/^@(media|supports)/.test(sel)) walk(cuerpo, pre + sel + ' ');
          else if (!sel.startsWith('@keyframes')) {
            const sels = []; let d = 0, cur = '';
            for (const ch of sel) { if (ch === '(') d++; if (ch === ')') d--; if (ch === ',' && !d) { sels.push(cur.trim()); cur = ''; } else cur += ch; }
            sels.push(cur.trim());
            if (!sels.every(x => /data-piel="interfaz"\]/.test(x) && !/:not\(\[data-piel="interfaz"\]\)/.test(x))) out.push(pre + sel.replace(/\s+/g, ' ') + ' { ' + cuerpo.replace(/\s+/g, ' ').trim() + ' }');
          }
          i = j;
        }
      };
      walk(css.replace(/\/\*[\s\S]*?\*\//g, ''), '');
      let h = 0;
      for (const ch of out.join('\n')) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0;
      return { n: out.length, huella: h.toString(16) };
    })();
    assert.deepEqual(comunes, HUELLA_COMUNES, 'las reglas comunes a las dos pieles no cambian: ' + JSON.stringify(comunes));
    const entera = await medir(await objeto(false));
    const sinInterfaz = await medir(await objeto(true));
    assert.ok(!entera.horno.listo && !entera.clase && !entera.vars && entera.horno.texturas === 0, 'en OBJETO no se hornea nada: ' + JSON.stringify({ horno: entera.horno.texturas, clase: entera.clase }));
    const claves = Object.keys(entera.estilos);
    const distintas = claves.filter(k => entera.estilos[k] !== sinInterfaz.estilos[k]);
    assert.ok(claves.length > 150, 'se miden muchas piezas: ' + claves.length);
    assert.deepEqual(distintas.slice(0, 8), [], 'las reglas de INTERFAZ no tocan nada de OBJETO (' + distintas.length + ' piezas distintas)');
    step('la piel OBJETO no cambia nada', { piezas: claves.length, distintas: distintas.length });
    // ── 12 · El ícono de la app: la mascota con el mismo canto comido; sus medidas y la zona segura ──
    const ip = await browser.newPage();
    await ip.goto(require('./lib/harness.cjs').URL + '/manifest.json');
    const iconos = await ip.evaluate(async () => {
      const carga = async src => { const img = new Image(); img.src = src; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0); return { W: img.width, H: img.height, d: g.getImageData(0, 0, img.width, img.height).data }; };
      const base = 'brand/rollo-en-anil/app/', out = {};
      for (const f of ['any-192.png', 'any-512.png', 'maskable-192.png', 'maskable-512.png']) { const { W, H } = await carga(base + f); out[f] = W + '×' + H; }
      // zona segura del maskable: todo lo que no es el fondo cae dentro del círculo del 80 % central
      const m = await carga(base + 'maskable-512.png'); let lejos = 0;
      for (let y = 0; y < m.H; y++) for (let x = 0; x < m.W; x++) { const i = (y * m.W + x) * 4, r = m.d[i], g = m.d[i + 1], b = m.d[i + 2]; if (Math.max(r, g, b) - Math.min(r, g, b) > 60 || g > 140) lejos = Math.max(lejos, Math.hypot(x + 0.5 - m.W / 2, y + 0.5 - m.H / 2) / m.W); }
      out.zonaSegura = +lejos.toFixed(3);
      // el canto: el borde de arriba de la capa verde (parte plana del saliente), en el de 192
      const a = await carga(base + 'any-192.png'), filas = [];
      const verde = (x, y) => { const i = (y * a.W + x) * 4; return a.d[i + 1] > 150 && a.d[i] < 190 && a.d[i + 2] < 190; };
      for (let x = 82; x < 104; x++) { let y = 20; while (y < 90 && !verde(x, y)) y++; filas.push(y); }
      const med = filas.reduce((p, q) => p + q, 0) / filas.length;
      out.canto = { rugosidad: +Math.sqrt(filas.reduce((p, q) => p + (q - med) ** 2, 0) / filas.length).toFixed(2), filas };
      return out;
    });
    await ip.close();
    assert.deepEqual([iconos['any-192.png'], iconos['any-512.png'], iconos['maskable-192.png'], iconos['maskable-512.png']], ['192×192', '512×512', '192×192', '512×512'], 'los íconos, con sus medidas de siempre');
    assert.ok(iconos.zonaSegura <= 0.4, 'en el maskable la mascota cabe en la zona segura (radio ≤ 40 % del lado): ' + iconos.zonaSegura);
    assert.ok(iconos.canto.rugosidad >= 0.5, 'el canto de la mascota del ícono está comido por el grano: ' + JSON.stringify(iconos.canto));
    step('el ícono: mascota con el canto comido, medidas y zona segura', { zonaSegura: iconos.zonaSegura, canto: iconos.canto.rugosidad });
    console.log('PIEL PASS');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
