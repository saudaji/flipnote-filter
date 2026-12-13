// SONO · estéreo de auto: la pantalla sale del motor de DLPHN de la cámara (caskia.js, a demanda) sin tocar los mandos
// de DLPHN del usuario; el salto de los delfines es SOLO con graves: con señales propias, ruido blanco en ráfagas de
// 80 ms → 0 saltos, 55 Hz con cuatro ataques → 4, bombo cada 1,8 s con ruido cada 0,25 s → uno por bombo (sin
// página, a 44,1 y 48 kHz y a cualquier cadencia de cuadros, y además sonando de verdad en el producto); medios →
// oleaje, agudos → espuma; ritual completo (carpeta → bolsillo → mano → ranura → rodillos → centro) por toque,
// arrastre y teclado; expulsión de un tercio y vuelta al bolsillo; transporte, buscar y teclado; reposo a oscuras sin
// cuadros periódicos; teclas ≥ 44 px sin encimarse en cuatro tamaños; vertical; sesión restaurada; al cambiar de
// aparato y al salir se sueltan lienzos y la gráfica, y la cámara DLPHN vuelve a pintar con los mandos del usuario.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { launch } = require('./lib/harness.cjs');
const { abrir, onda, elegir, entrar } = require('./lib/sono-local.cjs');

// ── Señales propias ──
const azar = semilla => () => ((semilla = (1664525 * semilla + 1013904223) >>> 0) / 4294967296) * 2 - 1;
function senal(tipo, tasa, seg = 7) {
  const n = Math.round(tasa * seg), x = new Float32Array(n), r = azar(12345);
  if (tipo === 'ruido') for (let b = 0; b * .16 < seg; b++) {             // ráfagas de 80 ms, sin grave
    const i0 = Math.floor(b * .16 * tasa);
    for (let i = 0; i < .08 * tasa && i0 + i < n; i++) x[i0 + i] = .5 * r();
  }
  if (tipo === 'grave') for (let i = 0; i < n; i++) {                     // 55 Hz con cuatro ataques
    const t = i / tasa; let a = 0;
    for (const t0 of [.5, 2.1, 3.7, 5.3]) if (t >= t0) a = Math.max(a, Math.exp(-(t - t0) / .25));
    x[i] = .6 * a * Math.sin(2 * Math.PI * 55 * t);
  }
  if (tipo === 'bombo') for (let i = 0; i < n; i++) {                     // bombo cada 1,8 s, ruido cada 0,25 s
    const t = i / tasa, tb = (t - .3) % 1.8, th = t % .25; let v = 0;
    if (t >= .3 && tb < .5) v += .8 * Math.exp(-tb / .12) * Math.sin(2 * Math.PI * (50 * tb + 2.8 * (1 - Math.exp(-tb / .04))));
    if (th < .03) v += .35 * r() * Math.exp(-th / .01);
    x[i] = v;
  }
  if (tipo === 'medios') for (let i = 0; i < n; i++) x[i] = .3 * Math.sin(2 * Math.PI * 700 * i / tasa);
  if (tipo === 'agudos') for (let i = 0; i < n; i++) x[i] = .3 * Math.sin(2 * Math.PI * 6500 * i / tasa);
  return x;
}
function wav(nombre, x, tasa) {
  const b = Buffer.alloc(44 + 2 * x.length);
  b.write('RIFF'); b.writeUInt32LE(b.length - 8, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(tasa, 24); b.writeUInt32LE(2 * tasa, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(2 * x.length, 40);
  for (let i = 0; i < x.length; i++) b.writeInt16LE(Math.round(32767 * Math.max(-1, Math.min(1, x[i]))), 44 + 2 * i);
  return { name: nombre + '.wav', mimeType: 'audio/wav', buffer: b };
}

// ── 1 · El oído sin página: el mismo archivo del producto, con cuadros a 60, 24 y 5 por segundo y con tirones ──
function oidoSinPagina() {
  let def;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'docs', 'sono-estereo.js'), 'utf8'), { flipSonoAparatos: { registrar(d) { def = d; } } });
  function correr(x, tasa, fps, tiron) {
    const o = def.detector(tasa), M = 32768, buf = new Float32Array(M), r = azar(7);
    let pos = 0, prev = 0;
    while (pos < x.length) {
      pos = Math.min(x.length, pos + Math.round(tasa / fps * (1 + tiron * r())));
      const i0 = Math.max(0, pos - M); buf.fill(0); buf.set(x.subarray(i0, pos), M - (pos - i0));
      o.leer(buf, (pos - prev) / tasa, pos / tasa); prev = pos;
    }
    return o;
  }
  const cuenta = {};
  for (const tasa of [44100, 48000]) for (const tipo of ['ruido', 'grave', 'bombo']) {
    const x = senal(tipo, tasa), cuentas = new Set();
    for (const [fps, tiron] of [[60, 0], [24, 0], [5, 0], [60, .6]]) {
      const o = correr(x, tasa, fps, tiron);
      cuentas.add(o.saltos + '·' + o.ventanas);
      cuenta[tipo + '@' + tasa] = o.saltos;
    }
    assert.equal(cuentas.size, 1, 'mismas ventanas a cualquier cadencia: ' + tipo + ' ' + [...cuentas]);
  }
  assert.deepEqual(cuenta, { 'ruido@44100': 0, 'grave@44100': 4, 'bombo@44100': 4, 'ruido@48000': 0, 'grave@48000': 4, 'bombo@48000': 4 });
  const medios = correr(senal('medios', 48000, 1), 48000, 60, 0), agudos = correr(senal('agudos', 48000, 1), 48000, 60, 0);
  assert.ok(medios.wave > .5 && medios.wave > 2 * medios.foam, 'medios → oleaje: ' + [medios.wave, medios.foam]);
  assert.ok(agudos.foam > .5 && agudos.foam > 2 * agudos.wave, 'agudos → espuma: ' + [agudos.wave, agudos.foam]);
  console.log('✓ oído sin página: ruido 0, 55 Hz 4, bombo 4 (44,1 y 48 kHz, cuatro cadencias); medios → oleaje, agudos → espuma');
}

const ultimo = c => c.addInitScript(() => { try { localStorage.setItem('flip.sono.aparato', 'estereo'); } catch (_) {} });

(async () => {
  oidoSinPagina();
  const browser = await launch();
  try {
    const { page, errors } = await abrir(browser, { setupContext: ultimo });
    const tecla = id => page.locator('#sonoPlayer [data-tecla="' + id + '"]');
    const datos = () => page.evaluate(() => flipSonoAparatos.datos());
    const puerta = s => page.locator('#sonoPlayer[data-puerta="' + s + '"]').waitFor({ timeout: 8000 });
    const estado = s => page.locator('#sonoPlayer[data-transporte="' + s + '"]').waitFor({ timeout: 8000 });
    const foco = () => page.evaluate(() => document.activeElement?.dataset.tecla || document.activeElement?.id);
    const quieto = (n = 1200) => page.evaluate(async n => {
      await new Promise(r => setTimeout(r, 300)); const a = flipSonoAparatos.datos().cuadros;
      await new Promise(r => setTimeout(r, n)); return flipSonoAparatos.datos().cuadros - a;
    }, n);
    // Los mandos de DLPHN que el usuario dejó en su cámara (no los de fábrica): SONO no los toca.
    const USUARIO = [63, 77, 'WARM'];
    const mandosDLPHN = () => page.evaluate(() => [dlpResonanceVal, dlpContrastVal, dlpColorMode, document.querySelector('#dlpReso')?.value]);
    await page.evaluate(([r, c, m]) => { dlpResonanceVal = r; dlpContrastVal = c; dlpColorMode = m; }, USUARIO);
    const reso0 = (await mandosDLPHN())[3];
    // ── 2 · Entrada: sólo su archivo y el motor; la pantalla la pinta DLPHN; vacío con el mar en calma ──
    assert.equal((await datos()).aparato, 'estereo', 'SONO abre el último aparato');
    await puerta('vacio');
    assert.deepEqual(await page.evaluate(() => performance.getEntriesByType('resource').map(r => r.name)
      .filter(n => /sono-(casete|tocadiscos|estereo)\.js/.test(n)).map(n => n.split('/').pop())), ['sono-estereo.js']);
    let d = await datos();
    assert.ok(d.dlphn && d.pantallas >= 1 && d.motor === true, 'la pantalla sale del motor de DLPHN: ' + JSON.stringify([d.dlphn, d.pantallas, d.motor]));
    assert.deepEqual(await page.evaluate(() => { const s = flipCaskia.state(); return [s.dlp.cols, s.dlp.rows, s.dlp.w, s.dlp.h]; }), [256, 94, 1374, 504]);
    assert.deepEqual([d.phases, d.wave, d.foam, d.resonancia], [[1, 1, 1], 0, 0, 28]);
    assert.equal(await foco(), 'sonoArchivos');
    // ── 3 · Un CD de tres pistas (ruido, 55 Hz, bombo) y otro largo para el transporte ──
    const T = 22050;
    await elegir(page, [wav('ruido', senal('ruido', T), T), wav('grave', senal('grave', T), T), wav('bombo', senal('bombo', T), T)]);
    await page.locator('#sonoGuardar').click();
    await puerta('mano');
    assert.equal(await foco(), 'pantalla');
    assert.equal(await page.locator('#sonoCintas').innerText(), 'METER EL CD');
    await page.waitForFunction(() => flipSonoAparatos.datos().cd?.visible === true && Math.abs(flipSonoAparatos.datos().cd.y - 140) < .5);   // (en la mano frente a la ranura)
    // Escape antes de entrar: el CD vuelve a su bolsillo.
    await page.keyboard.press('Escape');
    await puerta('vacio');
    // ── 4 · Ritual por teclado: la ranura abre la carpeta; el CD se toma por el centro; ranura; rodillos; centro ──
    await tecla('ranura').focus(); await page.keyboard.press('Enter');
    await page.waitForFunction(() => flipSonoAparatos.datos().carpeta === 1);
    assert.equal(await foco(), 'bolsillo1');
    assert.match(await tecla('bolsillo1').getAttribute('aria-label'), /^SACAR EL CD 01 · RUIDO/);
    assert.equal(await tecla('volume').isHidden(), true, 'con la carpeta abierta el frente no responde');
    assert.equal(await page.locator('#sonoArchivos').isHidden(), true, 'ni «+ ARCHIVOS» se encima a la carpeta');
    await page.waitForFunction(() => flipSonoAparatos.datos().cuadros > 0 && document.querySelector('#sonoEstereo').width > 0);
    await page.keyboard.press('Enter');
    await puerta('mano');
    assert.equal((await datos()).carpeta, 0, 'al tomar el CD se cierra la carpeta');
    await page.keyboard.press('Enter');
    await puerta('ranura');
    await page.waitForFunction(() => Math.abs(flipSonoAparatos.datos().cd?.y - 58) < .5, null, { timeout: 4000 });
    await page.keyboard.press('Enter');
    await puerta('dentro'); await estado('lista');
    await page.waitForFunction(() => flipSonoAparatos.datos().cd.visible === false, null, { timeout: 4000 });
    assert.equal(await foco(), 'volume');
    // Mientras suena se muestrean los mandos de DLPHN: nunca se ven los del estéreo (el turno es síncrono).
    await page.evaluate(() => { window.__vistos = new Set(); window.__muestreo = setInterval(() => __vistos.add([dlpResonanceVal, dlpContrastVal, dlpColorMode].join()), 3); });
    await page.keyboard.press('Enter');
    await estado('marcha');
    // ── 5 · La música mueve el cuadro: ruido → 0 saltos; 55 Hz → 4; bombo → uno por bombo ──
    await page.waitForFunction(() => flipSonoAparatos.datos().foam > .2, null, { timeout: 5000 });
    await page.waitForFunction(() => flipSonoAparatos.datos().indice === 1, null, { timeout: 12000 });
    d = await datos();
    assert.equal(d.saltos, 0, 'ruido blanco en ráfagas: ningún salto ' + JSON.stringify(d.ataques));
    await page.waitForFunction(() => { const d = flipSonoAparatos.datos(); return d.saltos > 0 && d.phases[1] < 1; }, null, { timeout: 4000 });
    await page.waitForFunction(() => flipSonoAparatos.datos().indice === 2, null, { timeout: 12000 });
    d = await datos();
    assert.equal(d.saltos, 4, '55 Hz con cuatro ataques: cuatro saltos ' + JSON.stringify(d.ataques));
    await estado('fin');
    d = await datos();
    assert.equal(d.saltos, 8, 'bombo cada 1,8 s: un salto por bombo ' + JSON.stringify(d.ataques));
    const vistos = await page.evaluate(() => { clearInterval(__muestreo); return [...__vistos]; });
    assert.deepEqual(vistos, [USUARIO.join()], 'los mandos de DLPHN del usuario nunca cambian para quien los lea');
    // Al final: reposo a oscuras (hora real), el mar se calma y no hay cuadros periódicos.
    await page.waitForFunction(() => { const d = flipSonoAparatos.datos(); return d.noche && d.wave === 0 && d.foam === 0 && d.phases.every(p => p === 1); }, null, { timeout: 6000 })
      .catch(async e => { console.error(JSON.stringify(await page.evaluate(() => { const d = flipSonoAparatos.datos(); return [d.noche, d.wave, d.foam, d.nivel, d.phases, d.estado, d.apagado, d.cuadros, document.body.className]; }))); throw e; });
    assert.match((await datos()).display, /^\d\d:\d\d$/);
    assert.equal(await quieto(), 0, 'en reposo no se dibuja por cuadro');
    // ── 6 · Transporte: anterior y siguiente por toque; buscar manteniendo y con flechas; Inicio = parar ──
    await tecla('volume').click();   // (al final del CD, el centro vuelve al principio; el siguiente toque escucha)
    await page.waitForFunction(() => { const d = flipSonoAparatos.datos(); return d.indice === 0 && d.estado === 'lista'; });
    await tecla('volume').click(); await estado('marcha');
    await page.waitForFunction(() => flipSonoAparatos.datos().indice === 0);
    await tecla('siguiente').click();
    await page.waitForFunction(() => flipSonoAparatos.datos().indice === 1 && flipSonoAparatos.datos().estado === 'marcha', null, { timeout: 5000 });
    await page.waitForFunction(() => flipSonoAparatos.datos().tiempoAudio > .3);
    await tecla('anterior').click();   // (al principio de la pista: la anterior)
    await page.waitForFunction(() => flipSonoAparatos.datos().indice === 0 && flipSonoAparatos.datos().estado === 'marcha', null, { timeout: 5000 });
    await tecla('volume').click(); await estado('pausa');
    await tecla('siguiente').focus(); await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => Math.abs(flipSonoAparatos.datos().tiempoAudio - 6.99) < .05 || flipSonoAparatos.datos().tiempoAudio >= 6.9);
    await page.keyboard.press('ArrowLeft');
    await page.waitForFunction(() => flipSonoAparatos.datos().tiempoAudio < .1);
    const caja = await tecla('siguiente').boundingBox();
    await page.mouse.move(caja.x + caja.width / 2, caja.y + caja.height / 2); await page.mouse.down();
    await page.waitForFunction(() => flipSonoAparatos.datos().tiempo > 2, null, { timeout: 3000 });   // (la preselección avanza)
    await page.mouse.up();
    await page.waitForFunction(() => flipSonoAparatos.datos().tiempoAudio > 2);
    await page.keyboard.press('Home');
    await page.waitForFunction(() => { const d = flipSonoAparatos.datos(); return d.detenido && d.noche && d.tiempoAudio < .05; });
    // ── 7 · Expulsar: asoma un tercio; el siguiente toque lo devuelve a su bolsillo y abre su hoja ──
    await tecla('volume').click(); await estado('marcha');
    await tecla('expulsar').click();
    await estado('pausa');
    await page.waitForFunction(() => { const d = flipSonoAparatos.datos(); return d.fuera && Math.abs(d.cd?.y - (32 + 2 * 168 * .54 / 3 - 168 * .54)) < .5; }, null, { timeout: 4000 });
    assert.equal(await tecla('pantalla').getAttribute('aria-label'), 'SACAR EL CD');
    await tecla('pantalla').click();
    await puerta('vacio');
    await page.waitForFunction(() => flipSonoAparatos.datos().carpeta === 1);
    assert.equal(await foco(), 'bolsillo1');
    // ── 8 · La carpeta: hojas, bolsillo vacío al estante para elegir archivos, broche y Escape ──
    await tecla('hoja2').click();
    await page.waitForFunction(() => flipSonoAparatos.datos().carpeta === 2);
    assert.equal(await tecla('bolsillo1').getAttribute('aria-label'), 'LUGAR 03 VACÍO · ELEGIR ARCHIVOS');
    await tecla('hoja1').click();
    await page.waitForFunction(() => flipSonoAparatos.datos().carpeta === 1);
    const [selector] = await Promise.all([page.waitForEvent('filechooser'), (async () => {
      await tecla('bolsillo2').click(); await page.locator('#sonoEstante [data-lugar="2"]').click(); })()]);
    await selector.setFiles([onda()]);
    await page.locator('#sonoGuardar').click();
    await puerta('mano');
    await page.keyboard.press('Escape'); await puerta('vacio');
    await tecla('memoria2').click();
    await page.waitForFunction(() => flipSonoAparatos.datos().carpeta === 1);
    assert.equal(await foco(), 'bolsillo2', 'la memoria abre la carpeta en su bolsillo');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => flipSonoAparatos.datos().carpeta === 0 && flipShell.module() === 'sono' && !document.querySelector('#shellLauncher').classList.contains('is-open'));
    await tecla('memoria2').click();
    await tecla('broche').click();
    await page.waitForFunction(() => flipSonoAparatos.datos().carpeta === 0);
    // ── 9 · Ritual por arrastre: el CD 02 se arrastra hacia la ranura y los rodillos lo toman ──
    await tecla('memoria2').click(); await tecla('bolsillo2').click();
    await puerta('mano');
    const escala = (await datos()).marco[2] * (await datos()).modulo[2];
    const arrastrar = async unidades => {
      const b = await tecla('pantalla').boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
      await page.mouse.move(x, y); await page.mouse.down();
      await page.mouse.move(x, y + unidades * escala, { steps: 6 }); await page.mouse.up();
    };
    await arrastrar(-45); await puerta('ranura');
    await arrastrar(-30); await puerta('dentro'); await estado('lista');
    // ── 10 · Rueda: el centro escucha y pausa; arrastrar cambia el volumen sin pulsar; mantener apaga ──
    await tecla('volume').click(); await estado('marcha');
    const v0 = (await datos()).volumen, rv = await tecla('volume').boundingBox();
    await page.mouse.move(rv.x + rv.width / 2, rv.y + rv.height / 2); await page.mouse.down();
    await page.mouse.move(rv.x + rv.width / 2, rv.y + rv.height / 2 - 30, { steps: 5 }); await page.mouse.up();
    await page.waitForTimeout(200);
    d = await datos();
    assert.ok(d.volumen > v0 + .1 && d.estado === 'marcha', 'el arrastre sube el volumen y no pausa: ' + [v0, d.volumen, d.estado]);
    await page.mouse.move(rv.x + rv.width / 2, rv.y + rv.height / 2); await page.mouse.down();
    await page.waitForTimeout(900); await page.mouse.up();
    await page.waitForFunction(() => { const d = flipSonoAparatos.datos(); return d.detenido && d.noche && d.estado === 'lista'; });
    // ── 11 · La pantalla cambia AQUA ↔ WARM con un toque, propio del estéreo ──
    await tecla('volume').click(); await estado('marcha');
    await tecla('pantalla').click();
    await page.waitForFunction(() => flipSonoAparatos.datos().paleta === 'WARM' && flipSonoAparatos.datos().ready, null, { timeout: 10000 });
    assert.equal(await page.evaluate(() => localStorage.getItem('flip.sono.estereo')), 'WARM');
    await tecla('pantalla').click();
    await page.waitForFunction(() => flipSonoAparatos.datos().paleta === 'AQUA' && flipSonoAparatos.datos().ready, null, { timeout: 10000 });
    // ── 12 · Teclas ≥ 44 px, visibles, sin encimarse, en cuatro tamaños (frente y carpeta); vertical ──
    const visibles = () => page.evaluate(() => {
      const elementos = [...document.querySelectorAll('#sonoPlayer [data-tecla]:not([hidden]), #sonoNav button, #sonoAparato, #shellModule')];
      const mal = [];
      for (const [i, b] of elementos.entries()) {
        const a = b.getBoundingClientRect(), id = b.id || b.dataset.tecla;
        const centro = document.elementFromPoint(a.x + a.width / 2, a.y + a.height / 2);
        if (a.width < 44 || a.height < 44 || a.left < 0 || a.right > innerWidth + .01 || a.top < 0 || a.bottom > innerHeight + .01 ||
            !b.contains(centro) || b.disabled || getComputedStyle(b).visibility !== 'visible') mal.push([id, a.toJSON()]);
        for (const otro of elementos.slice(i + 1)) {
          const r = otro.getBoundingClientRect();
          if (Math.min(a.right, r.right) > Math.max(a.left, r.left) + .01 && Math.min(a.bottom, r.bottom) > Math.max(a.top, r.top) + .01) mal.push([id, otro.id || otro.dataset.tecla]);
        }
      }
      return { n: elementos.length, mal };
    });
    for (const [width, height] of [[741, 395], [1280, 800], [395, 741], [360, 640]]) {
      const n = (await datos()).horneados;
      await page.setViewportSize({ width, height });
      await page.waitForFunction(n => { const d = flipSonoAparatos.datos(); return d.ready && d.horneados > n; }, n, { timeout: 20000 });
      let v = await visibles();
      assert.deepEqual([v.n, v.mal], [19, []], 'frente ' + width + 'x' + height + ' ' + JSON.stringify(v.mal));
      d = await datos();
      assert.equal(d.vertical, width < height, 'vertical: ' + width + 'x' + height);
      if (d.vertical) assert.ok(d.modulo[1] < d.consola[1], 'en vertical la pantalla sube y la rueda baja');
      await tecla('ranura').click();
      await page.waitForFunction(() => flipSonoAparatos.datos().carpeta === 1);
      v = await visibles();
      assert.deepEqual([v.n, v.mal], [12, []], 'carpeta ' + width + 'x' + height + ' ' + JSON.stringify(v.mal));
      await tecla('broche').click();
      await page.waitForFunction(() => flipSonoAparatos.datos().carpeta === 0);
    }
    await page.setViewportSize({ width: 741, height: 395 });
    await page.waitForFunction(() => flipSonoAparatos.datos().ready);
    assert.equal((await datos()).estado, 'marcha', 'los cambios de tamaño no cortan la música');
    // ── 13 · Cambiar de aparato suelta el lienzo, el código y la gráfica; volver la recrea ──
    await page.evaluate(() => { window.__lienzo = document.querySelector('#sonoEstereo'); });
    await page.locator('#sonoAparato').click();
    await page.locator('#sonoEstante [data-aparato="casetera"]').click();
    await page.locator('#sonoPlayer[data-aparato="casetera"][data-listo="si"]').waitFor({ timeout: 20000 });
    assert.deepEqual(await page.evaluate(() => [__lienzo.width, __lienzo.height, __lienzo.isConnected,
      document.querySelectorAll('script[data-sono-aparato="estereo"]').length, flipCaskia.state().ready, flipSonoAparatos.datos().estado]),
      [0, 0, false, 0, false, 'marcha'], 'lienzo, código y gráfica sueltos; la música sigue');
    await page.locator('#sonoAparato').click();
    await page.locator('#sonoEstante [data-aparato="estereo"]').click();
    await page.locator('#sonoPlayer[data-aparato="estereo"][data-listo="si"][data-puerta="dentro"]').waitFor({ timeout: 20000 });
    assert.ok((await datos()).dlphn, 'la pantalla vuelve a salir del motor');
    // ── 14 · Salir de SONO: nada vivo, la gráfica suelta; la cámara DLPHN pinta y conserva los mandos del usuario ──
    await page.evaluate(() => flipShell.goModule('cam'));
    await page.waitForFunction(() => flipShell.module() === 'cam' && !flipSonoAparatos.datos());
    assert.deepEqual(await page.evaluate(() => [__lienzo.width, document.querySelectorAll('canvas.sonoLienzo').length, flipCaskia.state().ready]), [0, 0, false]);
    assert.deepEqual(await mandosDLPHN(), [...USUARIO, reso0], 'los mandos de DLPHN del usuario, intactos');
    await page.evaluate(() => { window.__f0 = flipCaskia.state().frames; FlipKit.select('DLPHN', 'STD'); });
    await page.waitForFunction(() => { const s = flipCaskia.state(); return s.ready && s.frames > __f0 + 5 && s.dlp && s.dlp.w !== 1374; }, null, { timeout: 10000 });
    assert.deepEqual(await mandosDLPHN(), [...USUARIO, reso0]);
    assert.deepEqual(errors, []);
    // ── 15 · Sesión restaurada: el estéreo, el CD dentro, detenido y a oscuras ──
    const r = await abrir(browser, { setupContext: async c => { await ultimo(c); await c.addInitScript(() => { window.__flipSesionPrueba = true; }); } });
    const vp = r.page;
    await elegir(vp, [onda()]);
    await vp.locator('#sonoGuardar').click();
    await vp.locator('#sonoPlayer[data-puerta="mano"]').waitFor();
    for (const p of ['ranura', 'dentro']) {
      await vp.locator('#sonoPlayer [data-tecla="ranura"]').click();
      await vp.locator('#sonoPlayer[data-puerta="' + p + '"]').waitFor();
    }
    await vp.locator('#sonoPlayer[data-transporte="lista"]').waitFor();
    await vp.locator('#sonoPlayer [data-tecla="volume"]').click();
    await vp.locator('#sonoPlayer[data-transporte="marcha"]').waitFor();
    await vp.waitForFunction(() => flipSonoAparatos.datos().tiempoAudio > 1.5);
    await vp.evaluate(() => flipSesion.guarda());
    await vp.reload();
    await vp.locator('#sonoPlayer[data-aparato="estereo"][data-listo="si"][data-puerta="dentro"][data-transporte="lista"]').waitFor({ timeout: 15000 });
    await vp.waitForFunction(() => { const d = flipSonoAparatos.datos(); return d.detenido && d.noche && d.tiempoAudio > 1 && d.cd && !d.cd.visible && d.dlphn; }, null, { timeout: 8000 });
    assert.deepEqual(await vp.evaluate(() => [flipShell.module(), document.querySelector('#shellModuleName').textContent]), ['sono', 'SONO']);
    assert.deepEqual(r.errors, []);
    console.log('SONO · estéreo: DLPHN real sin tocar al usuario, saltos sólo con graves, ritual, carpeta, transporte, reposo, cuatro tamaños, sesión y nada vivo al salir');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
