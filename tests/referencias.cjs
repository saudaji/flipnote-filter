// REFERENCIAS: traer a CLON una imagen buscada fuera de FLIP (docs/referencias.js y docs/sw-compartir.js).
// FLIP no tiene servidor: se busca en Pinterest, en otra pestaña, y la imagen vuelve como archivo.
// Lo que tiene que seguir siendo verdad:
//   · BUSCAR abre la búsqueda de Pinterest con el término (bien escapado), en otra pestaña, sin que esa
//     página pueda tocar FLIP; y dentro de FLIP no hay nada de Pinterest (ni marco, ni imagen);
//   · PEGAR una imagen la clona: con el evento de pegar (⌘/Ctrl+V, «Pegar» en el campo) y con la tecla
//     PEGAR (lee el portapapeles); un texto pegado sigue su camino;
//   · SOLTAR un archivo de imagen sobre CLON la clona; soltar un enlace no se lleva la app a otra parte;
//   · COMPARTIR a FLIP: el manejador del service worker guarda la imagen y abre ?compartida=1; al abrir,
//     CLON la clona y la borra de la caché; si solo llega texto, se abre CLON sin referencia y sin error;
//   · TODAS dan exactamente el look que da ABRIR con el mismo archivo (el mismo análisis, no otro);
//   · el manifiesto declara FLIP como destino de compartir imágenes, con lo que el manejador espera;
//   · la tecla BUSCAR y el buscador caben, en las dos pieles; sin errores de página.
//   FLIP_URL=http://127.0.0.1:8760 node tests/referencias.cjs
//   (REF_EVIDENCIA=<carpeta> guarda capturas chicas y la hoja «referencia → look por cada camino»)
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { launch, openFlip, pickCamera, ENGINE, URL } = require('./lib/harness.cjs');
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const CAM = { scene: 'roomLit', w: 1280, h: 720, fps: 30 };
const SW_SRC = fs.readFileSync(path.join(__dirname, '..', 'docs', 'sw-compartir.js'), 'utf8');
const SHOTS = process.env.REF_EVIDENCIA || '';
// (el aviso de ResizeObserver de WebKit no es un error de la app: ios.cjs lo aparta igual)
const sinRuido = list => list.filter(e => !/ResizeObserver loop/.test(e));
const shot = async (page, name, clip) => { if (!SHOTS) return; fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, name + '.jpg'), type: 'jpeg', quality: 70, scale: 'css', ...(clip ? { clip } : {}) }); };

// El look sin lo que cada quien le pone (id, fecha, nombre, estrella): lo que el análisis decidió.
const MEDIDO = () => { window.__medido = l => { const o = JSON.parse(JSON.stringify(l)); for (const k of ['id', 'at', 'name', 'named', 'fav', 'figure']) delete o[k]; return JSON.stringify(o); }; };

(async () => {
  const browser = await launch();
  const tmp = path.join(os.tmpdir(), 'flip-referencias-' + process.pid + '.png');
  try {
    // (lee motores por su global, sin pasar por la interfaz: los pide ya cargados)
    const { page, context, errors } = await openFlip(browser, { todoCargado: true, sceneCamera: CAM, context: ENGINE === 'chromium' ? { permissions: ['clipboard-read', 'clipboard-write'] } : {} });
    // (Pinterest no se visita de verdad: la pestaña que se abre recibe una página vacía)
    await context.route('https://www.pinterest.com/**', route => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>búsqueda</title>' }));
    await page.waitForFunction(() => window.flipClon && window.flipReferencias && window.flipShell, null, { timeout: 15000 });
    await page.addScriptTag({ path: path.join(__dirname, 'lib', 'clon-refs.js') });
    await page.evaluate(() => { localStorage.removeItem('flip.clon'); });
    await pickCamera(page, 'CLON');
    await page.waitForFunction(() => camFamily === 'CLON');
    await page.waitForTimeout(600);

    // La referencia de todas las vías: una trama de puntos rosa sobre crema, en PNG.
    const png = await page.evaluate(() => { const url = clonRefs.dots().toDataURL('image/png'); window.__ref = url; return url; });
    fs.writeFileSync(tmp, Buffer.from(png.split(',')[1], 'base64'));
    await page.evaluate(() => { window.__refFile = () => fetch(window.__ref).then(r => r.blob()).then(b => new File([b], 'referencia.png', { type: 'image/png' })); });
    const cuantos = () => page.evaluate(() => flipClon.looks().length);
    const aMano = async sel => { const o = page.locator('#cameraOptionsOpen'); if (!await page.locator(sel).isVisible() && await o.isVisible()) { await o.click(); await page.waitForTimeout(250); } };
    const espera = n => page.waitForFunction(k => flipClon.looks().length === k && !flipClon.state().busy, n, { timeout: 15000 });

    // ── 0 · La tecla BUSCAR, junto a ABRIR; y el manifiesto ──
    const tecla = await page.evaluate(() => {
      const band = document.querySelector('.clon-rapidas'), keys = [...band.querySelectorAll('button:not([hidden])')], b = band.querySelector('[data-referencia="buscar"]');
      const cab = document.querySelector('.si-banda-cabeza'), r = b.getBoundingClientRect(), v = document.querySelector('#navRail [data-nav-open="variants"]');
      return { orden: keys.map(k => k.textContent.trim()), cabe: r.left >= 0 && r.right <= innerWidth + 1 && r.width > 30, sinDesborde: cab.scrollWidth <= cab.clientWidth + 1, variante: v ? Math.round(v.getBoundingClientRect().width) : null, alto: Math.round(r.height) };
    });
    assert.deepEqual(tecla.orden.slice(0, 3), ['CAPTURAR', 'ABRIR', 'BUSCAR'], 'BUSCAR va junto a ABRIR: ' + JSON.stringify(tecla));
    assert.ok(tecla.cabe && tecla.sinDesborde && tecla.alto >= 40, 'y cabe en la banda (sin desbordarla), con altura de dedo: ' + JSON.stringify(tecla));
    const manifiesto = await page.evaluate(() => fetch('./manifest.json', { cache: 'no-store' }).then(r => r.json()));
    const st = manifiesto.share_target || {};
    assert.ok(st.action === './compartir' && st.method === 'POST' && st.enctype === 'multipart/form-data', 'el manifiesto declara FLIP como destino de compartir (POST multipart a ./compartir): ' + JSON.stringify(st));
    const files = (st.params && st.params.files) || [];
    assert.ok(files.length === 1 && files[0].name === 'imagen' && [].concat(files[0].accept).includes('image/*'), 'recibe imágenes en el campo que lee el manejador: ' + JSON.stringify(files));
    assert.ok(/getAll\('imagen'\)/.test(SW_SRC) && /'\.\/compartir'/.test(SW_SRC), 'el manejador lee ese campo y esa dirección');
    await shot(page, 'ref-0-banda', { x: 0, y: 440, width: 395, height: 200 });
    step('BUSCAR junto a ABRIR, cabe; el manifiesto declara compartir imágenes', { teclas: tecla.orden, variante: tecla.variante });

    // ── 1 · ABRIR (el camino de siempre): el look de referencia ──
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.clon-rapidas [data-clon="abrir"]').click()]);
    await chooser.setFiles(tmp);
    await espera(1);
    await page.evaluate(MEDIDO);
    const base = await page.evaluate(() => { const l = flipClon.looks()[0]; return { medido: __medido(l), nombre: l.name, trama: l.screen.type, celdas: l.screen.freq }; });
    assert.equal(base.trama, 'dot', 'ABRIR clona la trama: ' + JSON.stringify(base));
    step('ABRIR: el look de referencia', { nombre: base.nombre, trama: base.trama, celdas: base.celdas });
    const igual = async (como, i) => {
      await page.evaluate(MEDIDO);                                    // (otra vez: tras abrir la app de nuevo, la página es otra)
      const got = await page.evaluate(k => { const l = flipClon.looks()[k]; return { medido: __medido(l), puesto: camVariant === l.id, nombre: l.name }; }, i);
      assert.ok(got.medido === base.medido, como + ' da el mismo look que ABRIR (el mismo análisis): ' + got.nombre + ' / ' + base.nombre);
      assert.ok(got.puesto, como + ': y queda puesto en la cámara');
      return got;
    };

    // ── 2 · BUSCAR: Pinterest en otra pestaña, con el término ──
    await aMano('.clon-rapidas [data-referencia="buscar"]');
    await page.locator('.clon-rapidas [data-referencia="buscar"]').click();
    await page.waitForTimeout(250);
    const abierto = await page.evaluate(() => { const p = document.getElementById('refBuscador'), r = p.getBoundingClientRect(), f = document.getElementById('refTermino'), d = document.getElementById('display').getBoundingClientRect(); return { visible: !p.hidden && r.height > 30, foco: document.activeElement === f, cabe: r.left >= 0 && r.right <= innerWidth + 1, arriba: r.top < d.top + d.height * 0.4, alto: Math.round(r.height), placeholder: f.placeholder }; });
    assert.ok(abierto.visible && abierto.foco && abierto.cabe && abierto.arriba, 'BUSCAR abre el buscador arriba (el teclado tapa lo de abajo), con el campo listo para escribir: ' + JSON.stringify(abierto));
    // sin término no se abre nada
    let abiertas = 0; const contar = () => { abiertas++; }; context.on('page', contar);
    await page.locator('#refBuscador [data-ref="buscar"]').click();
    await page.waitForTimeout(400);
    assert.equal(abiertas, 0, 'sin término no se abre ninguna pestaña');
    const termino = 'textura risografía & co/2';
    await page.locator('#refTermino').fill(termino);
    await shot(page, 'ref-1-buscador', { x: 0, y: 0, width: 395, height: 300 });
    const [pesta] = await Promise.all([context.waitForEvent('page'), page.locator('#refTermino').press('Enter')]);
    await pesta.waitForLoadState('domcontentloaded');
    const destino = new globalThis.URL(pesta.url());
    const aislada = await pesta.evaluate(() => ({ opener: window.opener === null, referrer: document.referrer }));
    const trasBuscar = await page.evaluate(() => ({ st: flipReferencias.state(), pegarAlFrente: document.querySelector('#refBuscador [data-ref="pegar"]').classList.contains('is-acento'), abierto: !document.getElementById('refBuscador').hidden }));
    assert.equal(destino.origin + destino.pathname, 'https://www.pinterest.com/search/pins/', 'abre la búsqueda de pines: ' + pesta.url());
    assert.equal(destino.searchParams.get('q'), termino, 'con el término tal cual (escapado): ' + pesta.url());
    assert.equal(trasBuscar.st.opened[0], 'https://www.pinterest.com/search/pins/?q=' + encodeURIComponent(termino), 'la dirección pedida es la de encodeURIComponent');
    assert.ok(aislada.opener && aislada.referrer === '', 'la pestaña no puede tocar FLIP ni sabe de dónde viene: ' + JSON.stringify(aislada));
    assert.ok(trasBuscar.abierto && trasBuscar.pegarAlFrente, 'de vuelta, el buscador sigue ahí con PEGAR al frente: ' + JSON.stringify(trasBuscar));
    const ajeno = await page.evaluate(() => [...document.querySelectorAll('iframe, img, script, link, embed, object')].filter(e => /pinterest|pinimg/i.test(e.src || e.href || e.data || '')).length);
    assert.equal(ajeno, 0, 'dentro de FLIP no hay nada de Pinterest');
    await pesta.close();
    context.off('page', contar);
    await page.bringToFront();
    await page.waitForTimeout(300);
    await shot(page, 'ref-2-de-vuelta', { x: 0, y: 0, width: 395, height: 300 });
    step('BUSCAR abre Pinterest en otra pestaña, aislada, con el término', { q: destino.searchParams.get('q'), url: pesta.url() });

    // ── 3 · PEGAR con la tecla (el portapapeles) ──
    // (con el motor de Safari de las pruebas no hay permiso de portapapeles: se le da uno de mentira con la imagen)
    if (ENGINE === 'chromium') await page.evaluate(async () => { const f = await __refFile(); await navigator.clipboard.write([new ClipboardItem({ 'image/png': f })]); });
    else await page.evaluate(() => { const clip = navigator.clipboard || {}; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { ...clip, read: async () => [new ClipboardItem({ 'image/png': __refFile() })] } }); });
    const t0 = Date.now();
    await page.locator('#refBuscador [data-ref="pegar"]').click();
    await espera(2);
    const msPegar = Date.now() - t0;
    await igual('PEGAR (tecla)', 1);
    const trasPegar = await page.evaluate(() => ({ cerrado: document.getElementById('refBuscador').hidden, st: flipReferencias.state() }));
    assert.ok(trasPegar.cerrado && trasPegar.st.last.how === 'pegar' && trasPegar.st.last.type === 'image/png', 'al entrar la referencia el buscador se cierra: ' + JSON.stringify(trasPegar.st.last));
    await page.waitForTimeout(900);
    await shot(page, 'ref-3-pegada', { x: 0, y: 0, width: 395, height: 560 });
    // un portapapeles sin imagen: no entra nada y se dice
    if (ENGINE === 'chromium') {
      await page.evaluate(() => navigator.clipboard.writeText('https://pin.it/abc'));
      await aMano('.clon-rapidas [data-referencia="buscar"]');
      await page.locator('.clon-rapidas [data-referencia="buscar"]').click();
      await page.locator('#refBuscador [data-ref="pegar"]').click();
      await page.waitForTimeout(500);
      assert.deepEqual([await cuantos(), await page.evaluate(() => /imagen copiada/.test(document.getElementById('osdHint').textContent))], [2, true], 'con un enlace copiado no entra nada (no se descarga) y se dice que falta la imagen');
      await page.keyboard.press('Escape');
    }
    step('PEGAR (tecla): lee la imagen copiada y la clona como ABRIR', { ms: msPegar });

    // ── 4 · PEGAR con el evento (⌘/Ctrl+V, «Pegar» en el campo) ──
    const pegado = await page.evaluate(async () => {
      const dt = new DataTransfer(); dt.items.add(await __refFile());
      const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
      document.body.dispatchEvent(ev);
      return ev.defaultPrevented;
    });
    assert.ok(pegado, 'pegar una imagen en CLON la toma (y el navegador no hace otra cosa con ella)');
    await espera(3);
    await igual('PEGAR (evento)', 2);
    // un texto pegado en el campo sigue su camino: se escribe, no se toma nada
    await aMano('.clon-rapidas [data-referencia="buscar"]');
    await page.locator('.clon-rapidas [data-referencia="buscar"]').click();
    const texto = await page.evaluate(() => { const dt = new DataTransfer(); dt.setData('text/plain', 'grano fino'); const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }); document.getElementById('refTermino').dispatchEvent(ev); return ev.defaultPrevented; });
    assert.equal(texto, false, 'un texto pegado no se toca');
    await page.keyboard.press('Escape');
    assert.equal(await cuantos(), 3);
    step('PEGAR (evento): la imagen del portapapeles se clona igual; el texto sigue su camino');

    // ── 5 · SOLTAR una imagen sobre CLON ──
    const soltado = await page.evaluate(async () => {
      const dt = new DataTransfer(); dt.items.add(await __refFile());
      const view = document.getElementById('display'), fire = type => { const ev = new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true, clientX: 200, clientY: 300 }); view.dispatchEvent(ev); return ev.defaultPrevented; };
      fire('dragenter');
      const over = fire('dragover'), ring = document.querySelector('.ref-suelta'), rr = ring && ring.getBoundingClientRect(), vr = view.getBoundingClientRect();
      const anillo = !!ring && !ring.hidden && Math.abs(rr.left - vr.left) < 2 && Math.abs(rr.width - vr.width) < 2;
      const drop = fire('drop');
      return { over, anillo, drop, sinAnillo: ring.hidden };
    });
    assert.ok(soltado.over && soltado.anillo, 'al arrastrar una imagen sobre CLON el visor lo acusa (se puede soltar): ' + JSON.stringify(soltado));
    assert.ok(soltado.drop && soltado.sinAnillo, 'al soltarla la toma: ' + JSON.stringify(soltado));
    await espera(4);
    await igual('SOLTAR', 3);
    // soltar un enlace (una imagen arrastrada desde otra página sin su archivo): FLIP no se va a él
    const enlace = await page.evaluate(() => { const dt = new DataTransfer(); dt.setData('text/uri-list', 'https://i.pinimg.com/originals/aa/bb/cc.jpg'); const view = document.getElementById('display'); const o = new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }); view.dispatchEvent(o); const d = new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }); view.dispatchEvent(d); return [o.defaultPrevented, d.defaultPrevented, location.href]; });
    await page.waitForTimeout(300);
    assert.ok(enlace[0] && enlace[1] && (await cuantos()) === 4 && enlace[2] === page.url(), 'un enlace soltado no se descarga ni se lleva la app: ' + JSON.stringify(enlace));
    step('SOLTAR: el archivo se clona igual; un enlace no se lleva la app');

    // ── 6 · COMPARTIR a FLIP: el manejador del service worker, y CLON al abrir ──
    // (se corre sw-compartir.js tal cual en la página, con un «self» que le da su dirección: la caché y
    //  la redirección son las de verdad. Lo que no se prueba aquí es que Android lo mande: eso, en el teléfono)
    const manejador = await page.evaluate(async src => {
      const scope = new URL('./', location.href).href, fake = { registration: { scope }, handlers: [], addEventListener(type, fn) { if (type === 'fetch') this.handlers.push(fn); } };
      new Function('self', src)(fake);
      const run = async request => { let got = null; const ev = { request, respondWith(p) { got = p; } }; for (const fn of fake.handlers) fn(ev); return got ? await got : null; };
      await caches.delete('flip-compartida');
      const form = new FormData(); form.append('title', 'pin'); form.append('text', 'mira esto'); form.append('url', 'https://pin.it/abc'); form.append('imagen', await __refFile());
      const res = await run(new Request(scope + 'compartir', { method: 'POST', body: form }));
      const hit = await (await caches.open('flip-compartida')).match(new URL('./compartida/imagen', scope).href);
      const soloTexto = new FormData(); soloTexto.append('text', 'https://pin.it/abc');
      const res2 = await run(new Request(scope + 'compartir', { method: 'POST', body: soloTexto }));
      const otros = [await run(new Request(scope + 'index.html')), await run(new Request(scope + 'otra', { method: 'POST', body: new FormData() }))];
      return { status: res && res.status, va: res && res.headers.get('Location'), guardada: hit ? { tipo: hit.headers.get('Content-Type'), bytes: (await hit.blob()).size, nombre: hit.headers.get('X-Flip-Nombre') } : null, soloTexto: res2 && res2.headers.get('Location'), otros: otros.map(r => r === null), scope };
    }, SW_SRC);
    assert.ok(manejador.status === 303 && manejador.va === manejador.scope + '?compartida=1', 'el manejador responde con la app y la marca: ' + JSON.stringify(manejador));
    assert.ok(manejador.guardada && manejador.guardada.tipo === 'image/png' && manejador.guardada.bytes > 1000 && manejador.guardada.nombre === 'referencia.png', 'y deja la imagen en su caché: ' + JSON.stringify(manejador.guardada));
    assert.equal(manejador.soloTexto, manejador.scope + '?compartida=0', 'solo texto o un enlace: se abre la app sin referencia');
    assert.deepEqual(manejador.otros, [true, true], 'lo demás (las páginas de la app, otro POST) no lo toca');
    // FLIP se abre como lo abriría Android tras compartir
    await page.goto(manejador.va);
    await page.locator('#btnSplashOriginal').click();
    await page.waitForFunction(() => typeof vid !== 'undefined' && vid.videoWidth > 0, null, { timeout: 15000 });
    await page.waitForFunction(() => window.flipReferencias && flipReferencias.state().shared && flipReferencias.state().shared.took, null, { timeout: 15000 });
    await espera(5);
    const compartida = await page.evaluate(async () => ({ camara: camFamily, st: flipReferencias.state(), url: location.search, quedo: !!(await (await caches.open('flip-compartida')).match(new URL('./compartida/imagen', location.href).href)) }));
    assert.ok(compartida.camara === 'CLON' && compartida.st.last.how === 'compartir' && !compartida.url.includes('compartida') && !compartida.quedo, 'al abrir, CLON toma la imagen compartida, quita la marca y la borra de la caché: ' + JSON.stringify(compartida));
    await igual('COMPARTIR', 4);
    await page.waitForTimeout(900);
    await shot(page, 'ref-4-compartida', { x: 0, y: 0, width: 395, height: 560 });
    // solo texto, estando en otra cámara: se abre CLON, sin referencia y sin tropiezo
    await page.evaluate(() => { _setCamFamily('FILM'); });
    await page.goto(manejador.soloTexto);
    await page.locator('#btnSplashOriginal').click();
    await page.waitForFunction(() => typeof vid !== 'undefined' && vid.videoWidth > 0, null, { timeout: 15000 });
    await page.waitForTimeout(1200);
    const texto2 = await page.evaluate(() => ({ camara: camFamily, looks: flipClon.looks().length, url: location.search, st: flipReferencias.state() }));
    assert.deepEqual([texto2.camara, texto2.looks, texto2.url.includes('compartida'), texto2.st.shared.mark, texto2.st.shared.took], ['CLON', 5, false, '0', null], 'compartido solo texto: CLON abre sin referencia: ' + JSON.stringify(texto2));
    step('COMPARTIR: el manejador guarda y redirige; al abrir, CLON la clona igual que ABRIR y la borra', { va: manejador.va.replace(manejador.scope, './'), soloTexto: './?compartida=0' });

    // ── 6b · Con el service worker de verdad (cuando sw.js ya importa sw-compartir.js) ──
    const integrado = await page.evaluate(() => fetch('./sw.js', { cache: 'no-store' }).then(r => r.text()).then(t => /importScripts\([^)]*sw-compartir\.js/.test(t)));
    if (integrado && ENGINE === 'chromium') {
      await page.evaluate(() => navigator.serviceWorker.ready);
      if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) { await page.reload(); await page.evaluate(() => navigator.serviceWorker.ready); }
      // un envío de formulario a ./compartir es lo que hace Android con «Compartir» (POST multipart que navega)
      await page.evaluate(() => { const f = document.createElement('form'); f.method = 'post'; f.enctype = 'multipart/form-data'; f.action = './compartir'; f.id = 'refPrueba'; f.innerHTML = '<input type="file" name="imagen"><input type="hidden" name="text" value="pin">'; document.body.appendChild(f); });
      await page.locator('#refPrueba input[type=file]').setInputFiles(tmp);
      await Promise.all([page.waitForURL(/\?compartida=1|\/$/, { timeout: 15000 }), page.evaluate(() => document.getElementById('refPrueba').submit())]);
      await page.locator('#btnSplashOriginal').click();
      await page.waitForFunction(() => window.flipReferencias && flipReferencias.state().shared && flipReferencias.state().shared.took, null, { timeout: 20000 });
      await espera(6);
      await igual('COMPARTIR (service worker)', 5);
      step('COMPARTIR con el service worker de verdad: POST a ./compartir → CLON');
    } else console.log('· (sw.js todavía no importa sw-compartir.js: el camino del service worker se probó con su manejador)');

    // ── 7 · La hoja: la referencia y el look que sale por cada camino, puesto sobre la misma escena ──
    if (SHOTS) {
      const hoja = await page.evaluate(async refUrl => {
        const looks = flipClon.looks().slice(0, 5), names = ['ABRIR', 'PEGAR · TECLA', 'PEGAR', 'SOLTAR', 'COMPARTIR'], S = 220, pad = 8;
        const sheet = document.createElement('canvas'); sheet.width = pad + 6 * (S + pad); sheet.height = S + 2 * pad + 18; const c = sheet.getContext('2d');
        c.fillStyle = '#EDE5D8'; c.fillRect(0, 0, sheet.width, sheet.height); c.fillStyle = '#242646'; c.font = '700 12px system-ui';
        const ref = new Image(); ref.src = refUrl; await ref.decode();
        c.drawImage(ref, pad, pad, S, S); c.fillText('REFERENCIA', pad, S + pad + 14);
        const scene = document.createElement('canvas'); scene.width = scene.height = S; const sx = scene.getContext('2d');
        const g = sx.createLinearGradient(0, 0, S, S); g.addColorStop(0, '#f3d7c2'); g.addColorStop(1, '#2a3550'); sx.fillStyle = g; sx.fillRect(0, 0, S, S);
        sx.fillStyle = '#6a4f3a'; sx.beginPath(); sx.ellipse(S / 2, S / 2, S / 4, S / 3, 0, 0, 7); sx.fill();
        looks.forEach((l, i) => { const o = document.createElement('canvas'); o.width = o.height = S; flipClon._render(l, scene, o); c.drawImage(o, pad + (i + 1) * (S + pad), pad); c.fillText(names[i], pad + (i + 1) * (S + pad), S + pad + 14); });
        return sheet.toDataURL('image/jpeg', 0.8);
      }, png);
      fs.writeFileSync(path.join(SHOTS, 'ref-hoja-caminos.jpg'), Buffer.from(hoja.split(',')[1], 'base64'));
    }

    // ── 8 · En la piel OBJETO: la tecla en la fila del aparato y el buscador con su piel ──
    // (lee motores por su global, sin pasar por la interfaz: los pide ya cargados)
    const objeto = await openFlip(browser, { todoCargado: true, piel: 'objeto', sceneCamera: CAM });
    await objeto.page.waitForFunction(() => window.flipReferencias && window.flipClon);
    await pickCamera(objeto.page, 'CLON');
    await objeto.page.waitForFunction(() => camFamily === 'CLON');
    await objeto.page.waitForTimeout(600);
    const fila = await objeto.page.evaluate(() => { const row = document.querySelector('.clon-teclas'), keys = [...row.querySelectorAll('button:not([hidden])')], b = row.querySelector('[data-referencia="buscar"]'), r = b.getBoundingClientRect(); return { teclas: keys.map(k => k.textContent.trim()), cabe: r.right <= innerWidth + 1 && r.width > 40 && r.height >= 28 }; });
    assert.ok(fila.teclas.slice(0, 3).join() === 'CAPTURAR,ABRIR,BUSCAR' && fila.cabe, 'en OBJETO, BUSCAR va junto a ABRIR en la fila del aparato y cabe: ' + JSON.stringify(fila));
    await objeto.page.locator('.clon-teclas [data-referencia="buscar"]').click();
    await objeto.page.waitForTimeout(250);
    const piel = await objeto.page.evaluate(() => { const p = document.getElementById('refBuscador'), r = p.getBoundingClientRect(); return { visible: !p.hidden, cabe: r.left >= 0 && r.right <= innerWidth + 1, fondo: getComputedStyle(p).backgroundColor, teclas: [...p.querySelectorAll('button')].map(b => b.textContent.trim()) }; });
    assert.ok(piel.visible && piel.cabe && piel.teclas.join() === 'BUSCAR,PEGAR,✕', 'y el buscador, con la piel del aparato: ' + JSON.stringify(piel));
    await shot(objeto.page, 'ref-5-objeto', { x: 0, y: 0, width: 395, height: 741 });
    await objeto.page.keyboard.press('Escape');
    await objeto.page.waitForTimeout(150);
    assert.equal(await objeto.page.evaluate(() => document.getElementById('refBuscador').hidden), true, 'Escape lo cierra');
    // y fuera de CLON, pegar una imagen no es cosa suya
    await pickCamera(objeto.page, 'FILM');
    await objeto.page.waitForTimeout(300);
    const fuera = await objeto.page.evaluate(async () => { const antes = flipClon.looks().length, c = document.createElement('canvas'); c.width = c.height = 64; const b = await new Promise(r => c.toBlob(r, 'image/png')); const dt = new DataTransfer(); dt.items.add(new File([b], 'x.png', { type: 'image/png' })); const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }); document.body.dispatchEvent(ev); await new Promise(r => setTimeout(r, 600)); return { tomada: ev.defaultPrevented, nuevos: flipClon.looks().length - antes, camara: camFamily }; });
    assert.deepEqual(fuera, { tomada: false, nuevos: 0, camara: 'FILM' }, 'fuera de CLON una imagen pegada no se toca');
    assert.deepEqual(sinRuido(objeto.errors), [], 'sin errores de página (piel OBJETO)');
    step('piel OBJETO: BUSCAR en la fila, el buscador con su piel; fuera de CLON no se toma nada', fila);

    assert.deepEqual(sinRuido(errors), [], 'sin errores de página');
    console.log('REFERENCIAS PASS');
  } finally {
    try { fs.unlinkSync(tmp); } catch (_) {}
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
