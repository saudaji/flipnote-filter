// Paneo parejo: la cámara se mueve a velocidad constante y se mide cuánto avanza la imagen de un cuadro al siguiente en el
// archivo. Un paneo bien rodado avanza siempre lo mismo; a tirones, no. Da la media (puntos de 1080) y el desvío relativo.
//   FLIP_URL=… node tools/video173/paneo.cjs <salida> [filtro]
'use strict';
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { execFileSync } = require('node:child_process');
const { launch, openFlip } = require('../../tests/lib/harness.cjs');
const out = path.resolve(process.argv[2] || 'salida'), filtro = new RegExp(process.argv[3] || '.'), S = 4;
fs.mkdirSync(out, { recursive: true });
function escena() {
  const t = setInterval(() => {
    if (!window.FlipScenes || FlipScenes.__paneo) return;
    clearInterval(t); FlipScenes.__paneo = true;
    const draw = FlipScenes.draw; let lona = null;
    FlipScenes.draw = function (ctx, w, h, name, s, o) {
      if (name !== 'paneo') return draw.apply(this, arguments);
      if (!lona || lona.height !== h) {                 // cartel ancho de manchas (siempre el mismo sorteo), 3 veces el cuadro
        lona = document.createElement('canvas'); lona.width = w * 3; lona.height = h; const x = lona.getContext('2d'); let z = 7; const r = () => (z = (z * 16807) % 2147483647) / 2147483647;
        x.fillStyle = '#6a6a6a'; x.fillRect(0, 0, w * 3, h);
        for (let i = 0; i < 260; i++) { const g = 40 + r() * 170 | 0; x.fillStyle = `rgb(${g},${g * .95 | 0},${g * .85 | 0})`; x.fillRect(r() * w * 3, r() * h, w * (.02 + r() * .14), h * (.02 + r() * .1)); }
      }
      const x = (s * w * .16) % (w * 2); ctx.drawImage(lona, -x, 0);
    };
  }, 5);
}
function mide(file, fps) {
  const W = 1080, b = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-fps_mode', 'passthrough', '-vf', `crop=iw:8:0:ih*0.5,scale=${W}:1:flags=area,format=gray`, '-f', 'rawvideo', '-'], { maxBuffer: 1 << 28 });
  const n = b.length / W, pasos = [];
  for (let i = 3; i < n; i++) {                            // corrimiento con fracción: mínimo de la diferencia cuadrática y su parábola
    const A = b.subarray((i - 1) * W, i * W), B = b.subarray(i * W, (i + 1) * W), e = [];
    for (let d = -6; d <= 40; d++) { let s = 0; for (let x = 60; x < W - 60; x++) s += (A[x + d] - B[x]) ** 2 || 0; e.push(s); }
    const k = e.indexOf(Math.min(...e)); if (k < 1 || k > e.length - 2) { pasos.push(NaN); continue; }
    pasos.push(k - 6 + (e[k - 1] - e[k + 1]) / (2 * (e[k - 1] - 2 * e[k] + e[k + 1])));
  }
  const q = pasos.filter(p => p > -5 && Number.isFinite(p)), m = q.reduce((a, c) => a + c, 0) / q.length, sd = Math.sqrt(q.reduce((a, c) => a + (c - m) ** 2, 0) / q.length);
  return { cuadros: n, esperado: +(W * .16 / fps).toFixed(2), media: +m.toFixed(2), desvioPct: +(100 * sd / m).toFixed(1), quietos: q.filter(p => p < m * .3).length, dobles: q.filter(p => p > m * 1.6).length, muestra: pasos.slice(20, 36).map(p => +p.toFixed(1)) };
}
(async () => {
  const browser = await launch();
  try {
    const { page } = await openFlip(browser, { todoCargado: true, sceneCamera: { scene: 'paneo', w: 720, h: 1280, fps: 30, obedece: { w: 1920, h: 1080 } }, setupContext: c => c.addInitScript(escena) });
    await page.addScriptTag({ path: path.join(__dirname, '../../tests/lib/clon-estilos.js') });
    for (const t of [{ id: 'clon-pelicula', fam: 'CLON', look: 'pelicula' }, { id: 'clon-neon', fam: 'CLON', look: 'neon' }, { id: 'film-retrato400', fam: 'FILM', variant: 'RETRATO400' }, { id: 'film-bnclasico400', fam: 'FILM', variant: 'BNCLASICO400' }, { id: 'auto03', fam: 'AUTO03', variant: 'DAY' }, { id: 'comic', fam: 'COMIC' }].filter(t => filtro.test(t.id))) {
      if (t.fam === 'CLON') await page.evaluate(n => { const E = clonEstilos, l = flipClon.keep(flipClon.learn(E.styled(E.scenes.retrato(384), (E.nuevos[n] || { recipe: E.recipes[n] }).recipe), 384, 384)); _setCamFamily('CLON'); flipClon.use(l.id); flipClon.aim(false); camVariant = l.id; _applyCamState(); }, t.look);
      else await page.evaluate(({ fam, variant }) => { _setCamFamily(fam); if (variant) camVariant = variant; _applyCamState(); }, t);
      await page.evaluate(() => { flipAudioSettings.aspectRatio = '9:16'; applyCamAspect(9, 16); flipAudioSettings.resolution = 'high'; flipAudioSettings.audioMode = 'off'; saveFlipAudioSettings(); });
      await page.waitForFunction(f => camFamily === f && !_flipPendingCamera(f), t.fam, { timeout: 20000 });
      if (await page.evaluate(() => camMode !== 'video')) await page.locator('#deckModeSwitch').click();
      await page.waitForFunction(() => camMode === 'video' && !_flipRecBusy()); await page.waitForTimeout(1500);
      await page.locator('#deckShutter').click(); await page.waitForFunction(() => recorder && recorder.state === 'recording', null, { timeout: 20000 });
      await page.waitForTimeout(S * 1000);
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.locator('#deckShutter').click()]);
      const file = path.join(out, t.id + '.mp4'); await dl.saveAs(file); await page.waitForFunction(() => !recorder && !_flipRecBusy() && flipUltimaToma?.archivo);
      const i = await page.evaluate(() => ({ fps: flipUltimaToma.fps, calcados: flipUltimaToma.calcados, faltaron: flipUltimaToma.faltaron }));
      console.log(t.id, 'carga', os.loadavg()[0].toFixed(0), JSON.stringify({ ...i, ...mide(file, i.fps) }));
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
