// Textos de relleno fuera (v137): solo queda el texto que una persona necesita para decidir o para saber qué pasó.
//   1 · MODOS: cada tarjeta dice su nombre y nada más (sin subtítulos ni insignia PRO); las cuatro fichas de
//       apariencia dicen lo que está puesto (piel, paleta, tema, grano) y un toque lo cambia; sin rótulo
//       «APARIENCIA»; nada se encima;
//   2 · engrane: sin título «formato y audio», sin estado «AUDIO OFF», sin frases que explican y sin
//       «Proporción»; «sin sonido · micrófono · con efecto» (antes OFF · ON · LO-FI) viven en la pestaña AUDIO,
//       una sola vez, con su aria-label, y siguen mandando; caben sin cortarse;
//   1b · el carrete se llama igual en la tecla, el título y el lector de pantalla; WMP se llama «escenas»;
//   3 · ASCII sin los ajustes de rendimiento con emoji ni su letrero en inglés; SONO sin los preajustes
//       «BLEND 0 · 50 · 100 · CHAOS»;
//   4 · STAGE sin el pie «VS-27», sin insignia, la pantallita dice el tempo sin los cuadros por segundo y en
//       FÁCIL no hay guía cuando ya hay algo conectado;
//   5 · piel INTERFAZ: las teclas de PORTAL y las pestañas de ESTAMPILLAS van en minúsculas;
//   6 · avisos de un instante: en español, sin emoji ni «⚠», y sin los que solo confirman un toque.
//   FLIP_URL=http://127.0.0.1:8760 node tests/textos.cjs   (también con FLIP_ENGINE=webkit)
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launch, openFlip, openModule } = require('./lib/harness.cjs');

const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const DOCS = path.join(__dirname, '..', 'docs');
// Cajas de los botones visibles de una hoja que se cruzan (más de 2 px por lado).
const cruces = (page, root) => page.evaluate(sel => {
  const keys = [...document.querySelectorAll(sel + ' button')].filter(b => b.getClientRects().length && getComputedStyle(b).visibility === 'visible')
    .map(b => ({ b, r: b.getBoundingClientRect() })).filter(k => k.r.width > 4 && k.r.height > 4);
  const out = [];
  for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
    const a = keys[i], c = keys[j];
    if (a.b.contains(c.b) || c.b.contains(a.b)) continue;
    const w = Math.min(a.r.right, c.r.right) - Math.max(a.r.left, c.r.left), h = Math.min(a.r.bottom, c.r.bottom) - Math.max(a.r.top, c.r.top);
    if (w > 2 && h > 2) out.push((a.b.id || a.b.textContent.trim()) + ' × ' + (c.b.id || c.b.textContent.trim()));
  }
  return out;
}, root);

(async () => {
  // ── 6 · Avisos (lectura del código: no hace falta navegador) ──
  const fuente = ['index.html', 'consola.js', 'shell.js', 'rest.js', 'portal.js', 'stage.js', 'sono.js'].map(f => fs.readFileSync(path.join(DOCS, f), 'utf8')).join('\n');
  const avisos = [...fuente.matchAll(/flipToast\(\s*(['"`])((?:(?!\1).)*)\1/g)].map(m => m[2]);
  const malos = avisos.filter(t => /[\u26A0\u{1F399}\u{1F3A7}\u{1F4F1}\u26A1\uFE0F]/u.test(t) || /\b(Slot|slots|STKR|GYRO|PHOTO|Recording|Record a|Unsupported|Copy not|unavailable|Sticker|reset|Mic access|headphones|Audio files|File too|Could not)\b|Error:/.test(t));
  assert.deepEqual(malos, [], 'avisos en español, sin emoji ni «⚠»: ' + JSON.stringify(malos));
  for (const fuera of ['FLOW reset', 'Sticker deleted', "'🎙 sensibilidad", 'Ajustando ritmo del preview', 'MIC activo', 'MIC apagado', "' loaded'", "' replaced'", "' deleted'", 'Saved to slot', 'PASEO · la cámara'])
    assert.ok(!fuente.includes(fuera), 'sin el aviso que solo confirma o diagnostica: ' + fuera);
  step('avisos: en español, cortos, sin emoji ni «⚠», sin los que confirman un toque', { revisados: avisos.length });

  const browser = await launch();
  try {
    const { page, errors } = await openFlip(browser, { sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 30 }, context: { viewport: { width: 395, height: 821 } } });
    await page.waitForTimeout(600);

    // ── 1 · MODOS ──
    await page.locator('#shellModule').click();
    await page.waitForTimeout(400);
    const modos = await page.evaluate(() => ({
      tarjetas: [...document.querySelectorAll('#shellLauncher .launcher-card')].map(c => [...c.querySelectorAll(':scope > strong, :scope > .launcher-modo > strong')].map(s => s.textContent.trim()).join('')),
      relleno: document.querySelectorAll('#shellLauncher .launcher-card small, #shellLauncher .launcher-card > u, #shellLauncher .si-personal > small').length,
      fichas: [...document.querySelectorAll('#shellLauncher .si-personal button')].filter(b => b.getClientRects().length).map(b => b.textContent.trim()),
      pulsadas: [...document.querySelectorAll('#flipPiel, #flipPaleta, #rolloTema, #rolloGrano')].filter(b => b.hasAttribute('aria-pressed')).length,
      nombres: [...document.querySelectorAll('#flipPiel, #flipPaleta, #rolloTema, #rolloGrano')].map(b => b.getAttribute('aria-label')),
      grupo: document.querySelector('#shellLauncher .si-personal').getAttribute('aria-label'),
    }));
    assert.deepEqual(modos.tarjetas, ['CÁMARA', 'SONO', 'ESTUDIO', 'ESTAMPILLAS', 'STAGE'], 'cada tarjeta, su nombre: ' + JSON.stringify(modos.tarjetas));
    assert.equal(modos.relleno, 0, 'sin subtítulos, sin insignia PRO y sin rótulo APARIENCIA');
    assert.deepEqual(modos.fichas, ['PIEL INTERFAZ', 'PALETA OLIVO', 'TEMA CLARO', 'CON GRANO'], 'las fichas dicen lo que está puesto: ' + JSON.stringify(modos.fichas));
    assert.equal(modos.pulsadas, 0, 'una ficha que dice su estado no lleva además aria-pressed');
    assert.ok(modos.nombres.every(n => /^(Piel|Paleta|Tema|Grano mate): .+\. Toca para cambiarl[oa]$/.test(n || '')) && modos.grupo === 'Apariencia', 'y su nombre para el lector de pantalla: ' + JSON.stringify(modos.nombres));
    assert.deepEqual(await cruces(page, '#shellLauncher'), [], 'nada se encima en MODOS');
    await page.locator('#rolloTema').click();
    await page.locator('#rolloGrano').click();
    const cambio = await page.evaluate(() => ({ tema: document.body.dataset.tema, grano: document.body.dataset.grano, fichas: [document.getElementById('rolloTema').textContent, document.getElementById('rolloGrano').textContent] }));
    assert.deepEqual(cambio, { tema: 'oscuro', grano: 'no', fichas: ['TEMA OSCURO', 'SIN GRANO'] }, 'un toque cambia y la ficha dice el nuevo estado: ' + JSON.stringify(cambio));
    await page.locator('#rolloTema').click();
    await page.locator('#rolloGrano').click();
    await page.locator('#launcherClose').click();
    step('MODOS: nombres solos y fichas de estado', { fichas: modos.fichas });

    // ── 2 · Engrane ──
    await page.locator('#shellModule').click();
    await page.locator('#shellSettings').click();
    await page.waitForTimeout(400);
    const hoja = await page.evaluate(() => ({
      relleno: document.querySelectorAll('#flipSettingsPanel .flip-settings-title, #flipSettingsStatus, #flipSettingsPanel .flip-settings-help').length,
      rotulos: [...document.querySelectorAll('#flipSettingsFormat h3')].map(h => h.textContent.trim()),
      enFormato: document.querySelectorAll('#flipSettingsFormat [data-audio-mode]').length,
      enAudio: [...document.querySelectorAll('#flipSettingsAudio [data-audio-mode]')].map(b => b.textContent.trim()),
      nombres: [...document.querySelectorAll('#flipSettingsAudio [data-audio-mode]')].map(b => b.getAttribute('aria-label')),
      nota: (document.querySelector('#flipSettingsPanel .flip-settings-monitor-note') || {}).textContent || '',
    }));
    assert.equal(hoja.relleno, 0, 'sin título, sin estado y sin frases que explican');
    assert.deepEqual(hoja.rotulos, ['Resolución', 'Teclas'], 'FORMATO: el cuadro sin «Proporción», resolución y teclas: ' + JSON.stringify(hoja.rotulos));
    assert.deepEqual([hoja.enFormato, hoja.enAudio.map(t => t.toLowerCase())], [0, ['sin sonido', 'micrófono', 'con efecto']], 'sin sonido · micrófono · con efecto, una sola vez y en AUDIO: ' + JSON.stringify(hoja.enAudio));
    assert.ok(hoja.nombres.every(n => /^Grabar /.test(n || '')), 'cada una con su nombre para el lector de pantalla: ' + JSON.stringify(hoja.nombres));
    assert.ok(hoja.nota && !/[🎧]|Use|Hear|headphones/.test(hoja.nota), 'la nota del monitor, en español y sin emoji: ' + hoja.nota);
    await page.locator('#flipSegAudio').click();
    // (las letras dentro de la tecla, en un renglón y con margen; scrollWidth no sirve: los cantos pintados de la piel OBJETO sobresalen)
    const cortadas = await page.evaluate(() => [...document.querySelectorAll('#flipSettingsAudio [data-audio-mode]')].filter(b => { const rg = document.createRange(); rg.selectNodeContents(b); const t = rg.getBoundingClientRect(), k = b.getBoundingClientRect(); return rg.getClientRects().length !== 1 || t.left < k.left + 4 || t.right > k.right - 4; }).map(b => b.textContent.trim()));
    assert.deepEqual(cortadas, [], 'sin sonido · micrófono · con efecto caben sin cortarse');
    await page.locator('#flipSettingsAudio [data-audio-mode="off"]').click();
    assert.equal(await page.evaluate(() => flipAudioSettings.audioMode + '|' + document.querySelector('#flipSettingsAudio [data-audio-mode].active').dataset.audioMode), 'off|off', 'OFF sigue mandando desde AUDIO');
    assert.deepEqual(await cruces(page, '#flipSettingsPanel'), [], 'nada se encima en la hoja');
    await page.evaluate(() => _toggleFlipSettings(false));
    step('engrane: sin título, estado ni frases; sin sonido · micrófono · con efecto en AUDIO', { formato: hoja.rotulos, audio: hoja.enAudio });

    // ── 1b · Un solo nombre para el carrete; WMP es «escenas» ──
    const carrete = await page.evaluate(() => ({ tecla: document.getElementById('deckGallery').getAttribute('aria-label'), hoja: document.getElementById('shellViewer').getAttribute('aria-label'), titulo: document.getElementById('viewerTitle').textContent, tira: document.getElementById('viewerRoll').getAttribute('aria-label') }));
    assert.deepEqual(carrete, { tecla: 'Abrir el carrete', hoja: 'Carrete', titulo: 'CARRETE', tira: 'Carrete' }, 'el carrete se llama igual en todos lados: ' + JSON.stringify(carrete));
    await openModule(page, 'wmp');
    await page.waitForTimeout(500);
    const wmp = await page.evaluate(() => ({ pantallita: document.getElementById('lcdLook').textContent, fuente: document.getElementById('wmpPerm').textContent.replace(/\s+/g, ' ') }));
    assert.ok(wmp.pantallita === 'ESCENAS' && !/WMP/.test(wmp.pantallita + wmp.fuente), 'WMP se llama «escenas» donde se ve: ' + JSON.stringify(wmp));
    step('carrete con un solo nombre; WMP es «escenas»', { carrete: carrete.titulo, wmp: wmp.pantallita });

    // ── 3 · ASCII y SONO ──
    await openModule(page, 'ascii');
    await page.waitForTimeout(500);
    const ascii = await page.evaluate(() => ['btnSmoothMode', 'btnHighPerf', 'androidRow', 'asciiPerfWarn', 'asciiPaneNote'].filter(id => document.getElementById(id)));
    assert.deepEqual(ascii, [], 'ASCII sin «Live Smooth / Live Max» ni su letrero en inglés');
    await openModule(page, 'sono');
    await page.waitForTimeout(500);
    const sono = await page.evaluate(() => document.querySelectorAll('#sonoHUD .flip-presets-row').length);
    assert.equal(sono, 0, 'SONO sin «BLEND 0 · 50 · 100 · CHAOS»');
    step('ASCII y SONO sin relleno');

    // ── 4 · STAGE ──
    await openModule(page, 'stage');
    await page.waitForFunction(() => document.body.classList.contains('stage-mode') && document.querySelector('.rig'), null, { timeout: 10000 });
    await page.waitForTimeout(900);
    const stage = await page.evaluate(() => ({
      insignia: document.querySelectorAll('.rig-badge, .rollo-badge').length,
      pie: getComputedStyle(document.querySelector('.rig'), '::after').content,
      pantallita: document.getElementById('lcdFps').textContent.trim(),
    }));
    assert.equal(stage.insignia, 0, 'sin insignia «VS-27 · PRO»');
    assert.ok(stage.pie === 'none' || stage.pie === 'normal' || stage.pie === '""', 'sin el pie «FLIP VS-27 · SINTETIZADOR…»: ' + stage.pie);
    assert.match(stage.pantallita, /^\d+ BPM$/, 'la pantallita dice el tempo, sin cuadros por segundo: ' + stage.pantallita);
    await page.evaluate(() => { flipStage.reset(); flipStage.page('easy'); });
    await page.waitForTimeout(400);
    const guia = await page.evaluate(() => { const c = document.getElementById('rigCoach'); return { rutas: flipStage.status().routes.length, texto: c.textContent, vista: c.getClientRects().length > 0 }; });
    if (guia.rutas) assert.deepEqual([guia.texto, guia.vista], ['', false], 'en FÁCIL, con algo ya conectado, no hay guía que explique (ni banda vacía): ' + JSON.stringify(guia));
    step('STAGE: sin pie, sin insignia, tempo solo', stage);

    // ── 5 · Minúsculas en la piel INTERFAZ ──
    await openModule(page, 'portal');
    await page.waitForFunction(() => document.getElementById('portalLock'), null, { timeout: 10000 });
    const portal = await page.evaluate(() => [...document.querySelectorAll('#portalLock span, #portalErase span')].map(s => getComputedStyle(s).textTransform));
    assert.ok(portal.length && portal.every(t => t === 'lowercase'), 'PORTAL: fijar y borrar en minúsculas: ' + JSON.stringify(portal));
    await openModule(page, 'estampillas');
    await page.waitForFunction(() => document.querySelector('#labEstampillas .lab-tab'), null, { timeout: 10000 });
    const lab = await page.evaluate(() => [...new Set([...document.querySelectorAll('#labEstampillas .lab-tab')].map(t => getComputedStyle(t).textTransform))]);
    assert.deepEqual(lab, ['lowercase'], 'ESTAMPILLAS: pestañas en minúsculas');
    step('INTERFAZ: PORTAL y ESTAMPILLAS en minúsculas');

    assert.deepEqual(errors, [], 'sin errores de página');
    console.log('TEXTOS PASS');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exit(1); });
