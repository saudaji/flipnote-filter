// El carrete de FLIP: disparas y vas al carrete a verla, sin elegir qué se guarda y sin pasos en medio.
// Toda toma, foto o video, cae sola en el carrete (docs/carrete.js) y la tecla TOMA lo abre. Además sale
// sola al aparato donde eso no pide nada: en Android y en computadora se baja; con una carpeta elegida
// una vez se escribe ahí, sin descarga. En iPhone una página no puede escribir en Fotos: la toma se queda
// en el carrete y una sola hoja de compartir lleva a Fotos todas las nuevas.
//
//   FLIP_URL=http://127.0.0.1:8760 node tests/carrete.cjs
'use strict';
const assert = require('node:assert/strict');
const { launch, openFlip, cierraPrimera, ENGINE } = require('./lib/harness.cjs');
const IOS = ENGINE === 'webkit';        // (con el motor de Safari las pruebas se hacen pasar por un iPhone)

(async () => {
  const browser = await launch();
  try {
    const { page, errors } = await openFlip(browser, { carrete: true, sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 30 } });
    await page.waitForFunction(() => typeof flipCarrete !== 'undefined' && typeof renderCameraPhoto === 'function' && vid.videoWidth > 0);
    await cierraPrimera(page);
    await page.waitForTimeout(500);
    const downloads = [];
    page.on('download', d => { downloads.push(d.suggestedFilename()); d.cancel().catch(() => {}); });
    // waitForFunction trata la promesa del predicado como cumplida. Esperar su valor también.
    async function until(check, arg, timeout = 15000) {
      const end = Date.now() + timeout;
      do {
        if (await page.evaluate(check, arg)) return;
        await page.waitForTimeout(60);
      } while (Date.now() < end);
      assert.fail('El carrete no llegó a ' + (arg ?? 'su estado esperado'));
    }
    const cuenta = n => until(async n => (await flipCarrete.stats()).count === n, n);
    const abre = async () => { await page.locator('#deckGallery').click(); await page.waitForFunction(() => document.getElementById('shellViewer').classList.contains('is-open') && document.querySelector('#viewerStage img, #viewerStage video')); await page.waitForTimeout(300); };
    const cierra = () => page.locator('#viewerClose').click();
    const visor = () => page.evaluate(() => ({
      titulo: document.getElementById('viewerTitle').textContent, tomas: document.querySelectorAll('#viewerRoll [data-toma]').length, marcadas: document.querySelectorAll('#viewerRoll .pendiente').length,
      fila: !document.getElementById('viewerAllRow').hidden, todo: document.getElementById('viewerAll').textContent, meta: document.getElementById('viewerMeta').textContent,
      bajar: document.getElementById('viewerSave').hidden ? '' : document.getElementById('viewerSave').textContent, compartir: !document.getElementById('viewerShare').hidden,
      carpeta: document.getElementById('viewerFolderRow').hidden ? '' : document.getElementById('viewerFolder').textContent, quitar: !document.getElementById('viewerFolderOff').hidden,
    }));

    // 1 · un aparato recién estrenado: no hay nada que elegir. Tres disparos, tres tomas en el carrete;
    //     en Android además se bajaron solas; en iPhone, ninguna descarga.
    const start = await page.evaluate(() => ({ modo: flipAudioSettings.saveMode, opciones: document.querySelectorAll('[data-save-mode], #flipSaveModePills').length }));
    assert.deepEqual([start.modo, start.opciones], [IOS ? 'roll' : 'files', 0], 'guardar no se elige: no hay ajuste; el aparato decide si puede bajar sin trámite');
    for (let i = 0; i < 3; i++) { await page.locator('#deckShutter').click(); await cuenta(i + 1); await page.waitForTimeout(1100); }
    const shot = await page.evaluate(async () => ({ stats: await flipCarrete.stats(), list: await flipCarrete.list(), tecla: { cuenta: document.getElementById('deckGallery').dataset.pendientes || '', toma: document.getElementById('deckGallery').classList.contains('has-shot') } }));
    assert.deepEqual([shot.stats.count, shot.stats.pending, downloads.length, shot.tecla.cuenta, shot.tecla.toma], [3, IOS ? 3 : 0, IOS ? 0 : 3, '', true], 'tres disparos: tres tomas en el carrete, sin cuentas en la tecla TOMA; en Android, además, bajadas solas: ' + JSON.stringify([shot.stats, downloads]));
    assert.ok(shot.list.every(c => c.size > 5000 && /^data:image\/jpeg/.test(c.thumb) && /^flip_cam_.*\.jpg$/.test(c.filename)) && shot.list[0].id > shot.list[2].id, 'cada una con su archivo, su nombre y su miniatura, la más nueva primero');
    console.log('✓ disparar basta: las tomas caen solas en el carrete' + (IOS ? '' : ' y se bajan solas') + ' · ' + JSON.stringify(shot.stats));

    // 2 · siguen ahí al recargar (el carrete vive en el almacén del navegador)
    await page.reload();
    await until(async () => typeof flipCarrete !== 'undefined' && (await flipCarrete.stats()).count === 3 && document.getElementById('deckGallery').classList.contains('has-shot'), null, 20000);
    await page.locator('#btnSplashOriginal').click();
    await page.waitForFunction(() => vid.videoWidth > 0, null, { timeout: 15000 });
    console.log('✓ el carrete sobrevive a recargar la página');

    // 3 · la tecla TOMA abre el carrete: todas las tomas, ninguna marcada como pendiente, nada que elegir.
    // (la hoja de compartir del sistema, de mentira: anota lo que recibe)
    await page.evaluate(() => { window.__shared = []; navigator.canShare = data => !!(data && data.files && data.files.length); navigator.share = async data => { window.__shared.push(data.files.map(f => f.name + ' ' + f.type)); }; });
    await abre();
    const open = await visor();
    assert.deepEqual([open.titulo, open.tomas, open.marcadas], ['CARRETE', 3, 0], 'el carrete enseña las tres, sin marcas ni cuentas: ' + JSON.stringify(open));
    assert.doesNotMatch(open.titulo + open.meta, /sin guardar|pendiente/i, 'y no habla de tomas sin guardar');
    // (textos v137: sin nombre de archivo ni peso; en iPhone queda solo cómo llevarla a Fotos)
    assert.doesNotMatch(open.meta, /flip_|\.jpe?g|\bKB\b|\bMB\b/i, 'sin nombre de archivo ni peso: ' + open.meta);
    if (IOS) assert.equal(open.meta, 'Compartir › Guardar imagen la lleva a Fotos', 'en iPhone, cómo llega a Fotos');
    else assert.equal(open.meta, '', 'en Android ya salió sola: nada que leer');
    if (IOS) assert.deepEqual([open.fila, open.todo, open.bajar], [true, 'Guardar todo en Fotos', ''], 'en iPhone, lo único que queda es llevarlas a Fotos, todas de un toque: ' + JSON.stringify(open));
    else assert.deepEqual([open.fila, open.bajar], [false, 'Bajar'], 'en Android ya salieron solas: no hay nada que sacar: ' + JSON.stringify(open));
    await page.locator('#viewerRoll [data-toma]').nth(2).click();
    await page.waitForFunction(() => document.querySelectorAll('#viewerRoll [aria-selected="true"]').length === 1 && document.querySelector('#viewerRoll [data-toma]:nth-child(3)').getAttribute('aria-selected') === 'true');
    await page.locator('#viewerDelete').click();
    assert.match(await page.locator('#viewerDelete').textContent(), /Toca otra vez/, 'borrar pide un segundo toque');
    assert.equal(await page.evaluate(async () => (await flipCarrete.stats()).count), 3, 'con un toque no se borra nada');
    await page.locator('#viewerDelete').click();
    await page.waitForFunction(() => document.querySelectorAll('#viewerRoll [data-toma]').length === 2);
    console.log('✓ la tecla TOMA abre el carrete con todas, sin pendientes; borrar pide dos toques');

    // 4 · iPhone: UNA hoja de compartir con todas (ahí está «Guardar imágenes», que las lleva a Fotos)
    if (IOS) {
      await page.waitForTimeout(600);                               // (se leen al abrir, para compartir en el mismo toque)
      await page.locator('#viewerAll').click();
      await page.waitForFunction(() => document.getElementById('viewerAllRow').hidden, null, { timeout: 15000 });
      const out = await page.evaluate(async () => ({ stats: await flipCarrete.stats(), shared: window.__shared }));
      assert.ok(out.stats.count === 2 && out.stats.pending === 0 && downloads.length === 0 && out.shared.length === 1 && out.shared[0].length === 2 && out.shared[0].every(f => /\.jpg image\/jpeg$/.test(f)), 'una sola hoja de compartir con las dos fotos, ninguna descarga, y siguen en el carrete: ' + JSON.stringify([out, downloads]));
      console.log('✓ iPhone: un toque lleva todas a Fotos · ' + JSON.stringify(out.shared));
    }
    await cierra();

    // 5 · un video entra igual que una foto
    const antes = downloads.length;
    await page.evaluate(() => saveBlob(new Blob([new Uint8Array(4096)], { type: 'video/webm' }), 'flip_cam_prueba.webm'));
    await cuenta(3);
    await page.waitForTimeout(400);
    const video = await page.evaluate(async () => ({ primera: (await flipCarrete.list())[0], tecla: document.getElementById('deckGallery').classList.contains('is-video') }));
    assert.ok(video.primera.video && video.primera.filename === 'flip_cam_prueba.webm' && video.tecla && video.primera.saved === !IOS && downloads.length === antes + (IOS ? 0 : 1), 'el video cae en el carrete como una foto (y en Android se baja solo): ' + JSON.stringify([video, downloads.slice(antes)]));
    if (IOS) {
      await abre();
      assert.equal((await visor()).todo, 'Guardar en Fotos la nueva', 'en iPhone, la fila solo habla de la que todavía no ha ido a Fotos');
      await cierra();
    }
    console.log('✓ foto o video: las dos caen solas en el carrete');

    // 6 · sin sitio en el carrete: la toma no se pierde (en iPhone se baja aparte; en Android ya se bajó sola) y se dice dónde quedó
    const full = await page.evaluate(async () => {
      const real = flipCarrete.add; flipCarrete.add = async () => { throw new Error('lleno'); };
      const before = (await flipCarrete.stats()).count, blob = await renderCameraPhoto();
      await saveBlob(blob, 'flip_cam_llena.jpg');
      flipCarrete.add = real;
      return { before, after: (await flipCarrete.stats()).count, aviso: [...document.querySelectorAll('.flip-toast')].some(t => /carrete está lleno/i.test(t.textContent)) };
    });
    await page.waitForTimeout(500);
    assert.ok(full.before === full.after && downloads.filter(n => n === 'flip_cam_llena.jpg').length === 1 && full.aviso, 'con el carrete lleno la toma sale del aparato una vez y se avisa: ' + JSON.stringify([full, downloads]));
    // …y una toma que por sí sola pesa más que el carrete dice cuánto pesa y dónde quedó, con el carrete como estaba
    const pesada = await page.evaluate(async () => {
      document.querySelectorAll('.flip-toast').forEach(t => t.remove());
      const antes = (await flipCarrete.stats()).count, blob = await renderCameraPhoto();
      Object.defineProperty(blob, 'size', { value: 1290080359 });
      await saveBlob(blob, 'flip_cam_pesada.jpg');
      return { antes, luego: (await flipCarrete.stats()).count, aviso: [...document.querySelectorAll('.flip-toast')].map(t => t.textContent) };
    });
    assert.equal(pesada.antes, pesada.luego, 'la toma pesada no entra ni saca a otras');
    if (!IOS) assert.deepEqual(pesada.aviso, ['Esta toma pesa 1.2 GB y no cabe en el carrete. Está en Descargas.'], 'el aviso de la toma pesada');
    // (y se lee: con las texturas ya puestas, la letra se despega de su fondo)
    await page.waitForFunction(() => document.body.classList.contains('si-bordes-listos'), null, { timeout: 15000 });
    const tonos = await page.evaluate(() => {
      flipToast('Está en Descargas.', 3000);
      const n = [...document.querySelectorAll('.flip-toast')].at(-1), v = c => { const [r, g, b, a = 1] = c.match(/[\d.]+/g).map(Number); return a ? 0.2126 * r + 0.7152 * g + 0.0722 * b : null; };
      return [v(getComputedStyle(n).color), v(getComputedStyle(n, '::before').backgroundColor) ?? v(getComputedStyle(n).backgroundColor)];
    });
    assert.ok(Math.abs(tonos[0] - tonos[1]) > 120, 'el aviso se lee: ' + tonos);
    await page.waitForTimeout(500);
    assert.equal(downloads.filter(n => n === 'flip_cam_pesada.jpg').length, 1, 'la toma pesada se baja una vez');
    console.log('✓ con el carrete lleno, la toma no se pierde y se avisa');

    // 7 · la carpeta (donde el navegador deja abrir una; un iPhone no): se elige UNA vez y desde entonces
    //     cada toma se escribe ahí sola, sin descarga. La carpeta, de mentira: guarda en el almacén privado.
    if (!IOS) {
      await page.evaluate(async () => {
        const raiz = await navigator.storage.getDirectory(), real = await raiz.getDirectoryHandle('FLIP', { create: true });
        window.__permiso = 'granted'; window.__pedidos = 0;
        const asa = { name: 'FLIP', kind: 'directory', queryPermission: async () => window.__permiso, requestPermission: async () => { window.__pedidos++; window.__permiso = 'granted'; return 'granted'; }, getFileHandle: (name, o) => real.getFileHandle(name, o) };
        window.showDirectoryPicker = async () => asa;
        window.__enCarpeta = async () => { const out = []; for await (const [name, h] of real.entries()) out.push([name, (await h.getFile()).size]); return out.sort(); };
      });
      await abre();
      const sin = await visor();
      assert.deepEqual([sin.carpeta, sin.quitar], ['guardar en una carpeta', false], 'el carrete ofrece elegir una carpeta, en corto (textos v137): ' + JSON.stringify(sin));
      await page.locator('#viewerFolder').click();
      await page.waitForFunction(() => /FLIP$/.test(document.getElementById('viewerFolder').textContent));
      const con = await visor();
      assert.deepEqual([con.carpeta, con.quitar, con.fila], ['se guardan solas en: FLIP', true, false], 'elegida, lo dice y se puede quitar: ' + JSON.stringify(con));
      await cierra();
      const n = downloads.length, tomas = await page.evaluate(async () => (await flipCarrete.stats()).count);
      await page.locator('#deckShutter').click();
      await cuenta(tomas + 1);
      await page.waitForTimeout(1100);
      const escrita = await page.evaluate(async () => ({ carpeta: await window.__enCarpeta(), primera: (await flipCarrete.list())[0] }));
      assert.ok(downloads.length === n && escrita.carpeta.length === 1 && escrita.carpeta[0][0] === escrita.primera.filename && escrita.carpeta[0][1] === escrita.primera.size && escrita.primera.saved, 'con carpeta, la toma se escribe ahí sola y no hay descarga: ' + JSON.stringify([escrita, downloads.slice(n)]));
      // el navegador pide renovar el permiso: la toma espera en el carrete (sin descarga) y un toque la pasa
      const espera = await page.evaluate(async () => { window.__permiso = 'prompt'; await saveBlob(await renderCameraPhoto(), 'flip_cam_espera.jpg'); return { carpeta: (await window.__enCarpeta()).length, stats: await flipCarrete.stats() }; });
      assert.deepEqual([espera.carpeta, espera.stats.pending, downloads.length], [1, 1, n], 'sin permiso en este momento, la toma espera en el carrete: ' + JSON.stringify(espera));
      await abre();
      const falta = await visor();
      assert.deepEqual([falta.fila, falta.todo], [true, 'Pasar la que falta a FLIP'], JSON.stringify(falta));
      await page.locator('#viewerAll').click();
      await page.waitForFunction(() => document.getElementById('viewerAllRow').hidden, null, { timeout: 15000 });
      const pasada = await page.evaluate(async () => ({ carpeta: (await window.__enCarpeta()).map(f => f[0]), pedidos: window.__pedidos, stats: await flipCarrete.stats() }));
      assert.ok(pasada.carpeta.length === 2 && pasada.carpeta.includes('flip_cam_espera.jpg') && pasada.pedidos === 1 && pasada.stats.pending === 0 && downloads.length === n, 'un toque renueva el permiso y la pasa a la carpeta: ' + JSON.stringify([pasada, downloads.slice(n)]));
      // y se puede dejar de usar: vuelve a bajarse sola
      await page.locator('#viewerFolderOff').click();
      await page.waitForFunction(() => document.getElementById('viewerFolderOff').hidden);
      await cierra();
      await page.locator('#deckShutter').click();
      await cuenta(pasada.stats.count + 1);
      await page.waitForTimeout(600);
      assert.deepEqual([downloads.length, (await page.evaluate(() => window.__enCarpeta())).length], [n + 1, 2], 'sin carpeta, la toma vuelve a bajarse sola');
      console.log('✓ con una carpeta elegida una vez, cada toma se escribe ahí sola, sin descarga · ' + JSON.stringify(pasada.carpeta));
    }
    assert.deepEqual(errors, []);
    console.log('PASS · carrete');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
