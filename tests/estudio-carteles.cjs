'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { launch, openFlip, openModule, entraCapas, URL } = require('./lib/harness.cjs');

const ficha = (page, id) => page.locator('#cartelRiel [data-cartel="' + id + '"]').tap();
const xf = (page) => page.evaluate(() => editSteps[0].xf);

async function letras(page) {
  const datos = await page.evaluate(async () => {
    await flipLetras.listas();
    const simbolos = '·•—–¡¿ºª«»’“”…×+&@#%$€ÁÉÍÓÚáéíóúÑñÜü';
    const signos = ['pixel', 'video'].map(f => {
      const pregunta = JSON.stringify(flipLetras.glifo(f, '?'));
      return [...simbolos].filter(ch => {
        const glifo = flipLetras.glifo(f, ch);
        return !glifo?.px.length || JSON.stringify(glifo) === pregunta;
      });
    });
    function lienzo(w, h) {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      return c;
    }
    const tintas = lienzo(16, 16);
    const tinta = tintas.getContext('2d');
    tinta.fillStyle = '#ff0000';
    tinta.fillRect(0, 0, 8, 16);
    tinta.fillStyle = '#0000ff';
    tinta.fillRect(8, 0, 8, 16);
    function pintar(p, material) {
      const ctx = lienzo(260, 140).getContext('2d');
      flipLetras.pintar(ctx, { cartel: true, f: 'lectura', t: 'MAMA', c: '#00ff00', ...p }, 42, 130, 70, 0, material);
      return ctx.getImageData(0, 0, 260, 140).data;
    }
    const fallback = ['pixel', 'video'].map(f => {
      const a = pintar({ t: 'Ω', f });
      const b = pintar({ t: 'Ω' });
      return flipLetras.glifo(f, 'Ω') == null && a.some(v => v > 0) && a.every((v, i) => v === b[i]);
    });
    const base = pintar({});
    const rellenos = {};
    for (const relleno of ['liso', 'degradado', 'textura', 'foto', 'camara']) {
      const pixels = pintar({ relleno, c2: '#ff00ff' }, tintas);
      const colores = new Set();
      let fuera = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (base[i + 3] === 0 && pixels[i + 3] !== 0) fuera++;
        if (base[i + 3] === 255 && pixels[i + 3] === 255) colores.add(pixels.slice(i, i + 3).join(','));
      }
      rellenos[relleno] = { fuera, n: colores.size, verde: colores.has('0,255,0'), rojo: colores.has('255,0,0'), azul: colores.has('0,0,255') };
    }
    const recorte = pintar({ semilla: 73 });
    const mismo = pintar({ semilla: 73 });
    const distinto = pintar({ semilla: 74 });
    const angulos = [{ curva: 150 }, { curva: -150 }, { camino: [[-2,1],[0,-1],[2,1]] }].map(trayecto => {
      const gs = flipLetras.componer({ t: 'CARTEL', f: 'serif', ...trayecto }).glyphs;
      return [gs[0].r, gs.at(-1).r];
    });
    return { signos, fallback, angulos, rellenos, recortes: recorte.every((v, i) => mismo[i] === v) && recorte.some((v, i) => distinto[i] !== v) };
  });
  assert.deepEqual(datos.signos, [[], []]);
  assert.deepEqual(datos.fallback, [true, true], 'el carácter ajeno al mapa se dibuja idéntico a LECTURA');
  for (const [i, [a,b]] of datos.angulos.entries()) assert.ok((b-a)*(i === 1 ? -1 : 1) > 1, JSON.stringify(datos.angulos));
  assert.ok(datos.recortes, 'RECORTES reproducible por semilla');
  for (const [k, m] of Object.entries(datos.rellenos)) {
    assert.equal(m.fuera, 0, k + ' respeta la máscara');
    if (k === 'liso') assert.ok(m.verde && m.n === 1);
    else if (k === 'degradado') assert.ok(m.n > 16);
    else assert.ok(m.rojo && m.azul && !m.verde, k + ' toma el material dentro de las letras');
  }
  console.log('✓ Mapas, LECTURA, ángulos de arco y trazo, rellenos y RECORTES', datos.angulos);
}

async function gestos(page, context) {
  await page.evaluate(async () => {
    const capa = { engine:'texto', on:true, params:{cartel:true,t:'MOVER',f:'boom',c:'#ffffff'}, xf:{x:-0.16,y:0,s:1.3,r:0} };
    await flipEstudio.carga({ v:1, formato:'historia', src:{type:'color',color:'#192033'}, steps:[capa], trazo:{} });
    flipEstudio.elegir(editSteps[0], {obj:{kind:'texto'}});
    await flipEstudio.letrasListas();
  });
  await page.waitForFunction(() => editCanvas.height / editCanvas.width > 1.7);
  // (y a que el lienzo ya esté acomodado en pantalla con su formato nuevo: medido a medio acomodo salía más grande
  //  que la pantalla, y los toques de después caían fuera del texto)
  await page.waitForFunction(() => { const r = editCanvas.getBoundingClientRect(), ok = r.top >= -1 && r.left >= -1 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1 && r.height / r.width > 1.7; const igual = ok && window.__cajaLienzo === r.width + 'x' + r.height + '@' + r.left + ',' + r.top; window.__cajaLienzo = r.width + 'x' + r.height + '@' + r.left + ',' + r.top; return igual; }, null, { polling: 120 });
  const cli = await context.newCDPSession(page);
  const touch = async (type, puntos) => {
    await cli.send('Input.dispatchTouchEvent', { type, touchPoints:puntos.map(([x,y], i) => ({x,y,id:i+1})) });
    await page.waitForTimeout(24);
  };
  const b = await page.locator('#editCanvas').boundingBox();
  const cx = b.x + b.width/2, cy = b.y + b.height/2;
  const inicial = await xf(page);
  await touch('touchStart', [[cx + inicial.x*b.width,cy]]);
  await touch('touchMove', [[cx-12,cy]]);
  await touch('touchMove', [[cx+2,cy+1]]);
  await touch('touchEnd', []);
  const centro = await xf(page);
  assert.ok(Math.abs(centro.x) < 0.0001 && Math.abs(centro.y) < 0.0001, 'imán de centro ' + JSON.stringify(centro));
  await touch('touchStart', [[cx,cy]]);
  await touch('touchStart', [[cx,cy],[cx+40,cy]]);
  await touch('touchMove', [[cx,cy],[cx+45,cy+15]]);
  await touch('touchMove', [[cx,cy],[cx+56,cy+38]]);
  await touch('touchEnd', []);
  const giro = await xf(page);
  assert.ok(giro.s > centro.s*1.35 && giro.r > 0.35, 'pellizco y giro simultáneos ' + JSON.stringify(giro));
  await ficha(page, 'curva');
  await ficha(page, 'circulo');
  assert.equal(await page.evaluate(() => editSteps[0].params.curva), 360);
  await page.evaluate(() => flipEstudio.deshacer());
  assert.equal(await page.evaluate(() => editSteps[0].params.curva), 150);
  await page.evaluate(() => flipEstudio.deshacer());
  assert.equal(await page.evaluate(() => editSteps[0].params.curva || 0), 0);
  await page.evaluate(() => flipEstudio.deshacer());
  assert.deepEqual(await xf(page), centro);
  await page.evaluate(() => flipEstudio.deshacer());
  assert.deepEqual(await xf(page), inicial);
  await ficha(page, 'mas');
  await ficha(page, 'trazo');
  await touch('touchStart', [[cx-80,cy+32]]);
  for (let dx=-70; dx<=80; dx+=10) await touch('touchMove', [[cx+dx,cy-20+0.65*Math.abs(dx)]]);
  await touch('touchEnd', []);
  const angulos = await page.evaluate(() => {
    const p = editSteps[0].params;
    const letras = flipLetras.componer(p).glyphs;
    return [p.camino?.length || 0, letras[0].r, letras.at(-1).r];
  });
  assert.ok(angulos[0] >= 3 && angulos[1] < -0.3 && angulos[2] > 0.3, 'las letras siguen el trazo dibujado '+JSON.stringify(angulos));
  await page.evaluate(() => flipEstudio.deshacer());
  assert.ok(await page.evaluate(() => !editSteps[0].params.camino));
  await cli.detach();
  console.log('✓ TRAZO libre dibujado y deshecho', angulos);
  console.log('✓ Imán, giro y escala con dos dedos, cuatro pasos de DESHACER');
}

async function exportar(page) {
  for (const [fmt, alto] of [['historia',1920],['publicacion',1350],['cuadrado',1080]]) {
    await ficha(page, 'formato');
    await ficha(page, 'fmt-'+fmt);
    const descarga = page.waitForEvent('download');
    await ficha(page, 'guardar');
    const b64 = await fs.readFile(await (await descarga).path(), 'base64');
    const dim = await page.evaluate(async base64 => {
      const bytes = Uint8Array.from(atob(base64), ch => ch.charCodeAt(0));
      const img = await createImageBitmap(new Blob([bytes], {type:'image/jpeg'}));
      return [img.width, img.height];
    }, b64);
    assert.deepEqual(dim, [1080, alto]);
    console.log('✓ JPEG', fmt, ...dim);
  }
}

// El documento cruza dos páginas mediante IndexedDB, como en la sesión de producción.
async function almacen(page, escribir) {
  return page.evaluate(async escribir => {
    const db = await new Promise((resolve, reject) => {
      const req = indexedDB.open('prueba-carteles', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('sesion');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const tx = db.transaction('sesion', escribir ? 'readwrite' : 'readonly');
    const tabla = tx.objectStore('sesion');
    const req = escribir ? tabla.put(flipEstudio.vuelca(), 'doc') : tabla.get('doc');
    await new Promise((ok, falla) => { tx.oncomplete = ok; tx.onerror = () => falla(tx.error); });
    db.close();
    if (!escribir) window.documentoGuardado = req.result;
  }, escribir);
}

async function documento(page, context) {
  const orig = await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 53; c.height = 49;
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fa3273'; ctx.fillRect(0,0,53,49);
    const blob = await new Promise(ok => c.toBlob(ok));
    const tipo = await window._editImportar(blob);
    flipEstudio.importado(blob, tipo);
    const plantilla = structuredClone(flipEstudio.vuelca());
    plantilla.src.enc = {x:0.1,y:-0.05,s:1.12,r:0.2};
    plantilla.steps[0].params = {...plantilla.steps[0].params, t:'TEXTURA · Ω', curva:120, calca:true};
    plantilla.steps.push({engine:'texto',on:false,params:{cartel:true,t:'Ondas',f:'serif',camino:[[-1,1],[0,-1],[1,1]]},xf:{x:.1,y:-.2,s:.9,r:.3}});
    plantilla.steps.push({engine:'trazo',on:true,params:{id:'linea-cartel'}});
    plantilla.trazo['linea-cartel'] = [{b:'neon',c:8,z:4,s:3,dx:0,dy:0,p:[-.3,.2,-.2,-.1,.1,.2]}];
    await flipEstudio.carga(plantilla);
    const d = flipEstudio.vuelca();
    const buf = await d.src.blob.arrayBuffer();
    return { doc:JSON.parse(JSON.stringify(d)), bytes:Array.from(new Uint8Array(buf)), original:d.src.blob === blob, cache:d === flipEstudio.vuelca() };
  });
  assert.ok(orig.original && orig.cache);
  assert.deepEqual(Object.keys(orig.doc).sort(), ['formato','src','steps','trazo','v']);
  assert.equal(orig.doc.steps.length, 3);
  assert.equal(orig.doc.steps[1].on, false);
  assert.ok(orig.doc.trazo['linea-cartel'][0].p.length);
  await almacen(page, true);
  await page.waitForFunction(() => !!JSON.parse(localStorage.getItem('flip.trazo') || '{}').layers?.['linea-cartel']?.length);
  const nueva = await context.newPage();
  await nueva.goto(URL);
  await nueva.evaluate(() => _flipEnsure(_flipModuleAssets.edit));
  await almacen(nueva, false);
  const obtenida = await nueva.evaluate(async () => {
    const esperado = window.documentoGuardado;
    const importa = window._editImportar;
    let importaciones = 0;
    window._editImportar = (...args) => { importaciones++; return importa(...args); };
    const nativa = editSteps[0];
    const promesa = flipEstudio.carga(esperado);
    const esPromesa = promesa instanceof Promise;
    await promesa;
    const primera = editSteps[0];
    const d = flipEstudio.vuelca();
    await flipEstudio.carga(esperado);
    await flipEstudio.carga({...esperado,v:99});
    const intacto = primera === editSteps[0] && d === flipEstudio.vuelca();
    const bytes = Array.from(new Uint8Array(await d.src.blob.arrayBuffer()));
    await flipEstudio.carga({v:1,formato:'original',src:{type:'color',color:'#aa4433'},trazo:{},steps:[]});
    const vacio = editSteps.length === 0 && editSource.type === 'color';
    await flipEstudio.carga(esperado);
    return { doc:JSON.parse(JSON.stringify(d)), bytes, intacto, esPromesa, vacio, repuesto:editSteps.length, importaciones, conservaNativa:nativa === primera };
  });
  await nueva.close();
  assert.deepEqual(obtenida.doc, orig.doc);
  assert.deepEqual(obtenida.bytes, orig.bytes);
  assert.ok(obtenida.conservaNativa, 'la primera carga conserva la capa ya repuesta por ESTUDIO');
  assert.ok(obtenida.esPromesa && obtenida.intacto && obtenida.vacio && obtenida.repuesto === 3);
  // Solo se reimporta para volver del fondo plano al documento con foto.
  assert.ok(obtenida.importaciones <= 2, 'una restauración nativa y una sustitución explícita como máximo');
  console.log('✓ Página nueva, Blob original, trazos, reemplazo, carga idempotente y versión desconocida');
}

(async () => {
  const browser = await launch();
  try {
    const { page, context, errors } = await openFlip(browser, {todoCargado:true,context:{viewport:{width:395,height:821}}});
    page.setDefaultTimeout(6000);
    await entraCapas(page);   // (estudio-uno: CAPAS sin tecla en MODOS; se entra por programa)
    await letras(page);
    await gestos(page, context);
    await exportar(page);
    await documento(page, context);
    const herencia = await page.evaluate(() => {
      flipEstudio.elegir(editSteps[0], {obj:{kind:'texto'}});
      const madre = editSteps[0].params;
      const nueva = flipEstudio.addTexto('NUEVA').params;
      return [madre.f === nueva.f, madre.c === nueva.c, nueva.calca, nueva.t === 'NUEVA', !nueva.curva];
    });
    assert.deepEqual(herencia, [true,true,true,true,true]);
    console.log('✓ Texto nuevo hereda familia, tinta y calca');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
