// Sonido contra imagen: claqueta (destello + clic cada segundo) y los tres relojes de la toma.
//   · desfase imagen − sonido, al principio y al final, y su deriva;
//   · cuánto avanzó el reloj de cada contexto de sonido contra el de la página: si se queda atrás, ese contexto
//     perdió sonido y todo lo que sigue suena antes de tiempo;
//   · recorte, piso de ruido, frecuencia de muestreo y caudal del archivo.
//   FLIP_URL=… node tools/video173/sonido.cjs <salida> [segundos] [tomas] [familias, con coma]
'use strict';
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { execFileSync } = require('node:child_process');
const { launch, openFlip } = require('../../tests/lib/harness.cjs');
const out = path.resolve(process.argv[2] || 'salida'), S = +(process.argv[3] || 12), N = +(process.argv[4] || 2), FAMS = (process.argv[5] || 'FILM,CLON').split(',');
const sh = a => execFileSync('ffmpeg', ['-v', 'error', ...a, '-'], { maxBuffer: 1 << 30 });
const probe = a => JSON.parse(execFileSync('ffprobe', ['-v', 'error', ...a, '-of', 'json'], { encoding: 'utf8' }));

// micrófono de mentira: un clic de 1 kHz al empezar cada destello; el destello lo pinta la cámara de escena
function extras() {
  const md = navigator.mediaDevices, real = md.getUserMedia.bind(md);
  md.getUserMedia = async c => {
    if (!(c && c.audio && !c.video)) return real(c);
    const ctx = window.__mic || (window.__mic = new AudioContext({ sampleRate: 48000 })), osc = ctx.createOscillator(), g = ctx.createGain(), dst = ctx.createMediaStreamDestination();
    osc.frequency.value = 1000; g.gain.value = 0; osc.connect(g); g.connect(dst); osc.start();
    window.__clic = () => { const t = ctx.currentTime; g.gain.setValueAtTime(0.8, t); g.gain.setValueAtTime(0, t + 0.012); };
    return dst.stream;
  };
  const t = setInterval(() => {
    if (!window.FlipScenes || FlipScenes.__claq) return;
    clearInterval(t); FlipScenes.__claq = true;
    const draw = FlipScenes.draw; let ultimo = -1;
    FlipScenes.draw = function (ctx, w, h) {
      draw.apply(this, arguments);
      const now = performance.now(), s = Math.floor(now / 1000);
      if (now - s * 1000 < 100) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); if (s !== ultimo) { ultimo = s; window.__clic && window.__clic(); } }
    };
  }, 5);
}
function lee(file) {
  const st = probe(['-show_streams', file]).streams, v = st.find(s => s.codec_type === 'video'), a = st.find(s => s.codec_type === 'audio');
  if (!a) return { sinSonido: true };
  const y = sh(['-i', file, '-fps_mode', 'passthrough', '-vf', 'scale=1:1,format=gray', '-f', 'rawvideo']);
  const pts = probe(['-select_streams', 'v', '-show_entries', 'packet=pts_time', file]).packets.map(p => +p.pts_time).sort((p, q) => p - q);
  const luz = []; for (let i = 1; i < y.length; i++) if (y[i] - y[i - 1] > 25) luz.push(pts[i] * 1000);
  const b = sh(['-i', file, '-map', '0:a', '-ac', '1', '-ar', '48000', '-f', 's16le']), n = b.length >> 1, clic = []; let u = -1e9, pico = 0; const quieto = [];
  for (let i = 0; i < n; i++) { const x = Math.abs(b.readInt16LE(i * 2)); pico = Math.max(pico, x); if (x > 6000) { if (i - u > 24000) clic.push(+a.start_time * 1000 + i / 48); u = i; } else if (i - u > 9600 && i % 7 === 0) quieto.push(x * x); }
  const pares = luz.map(l => l - clic.reduce((m, c) => (Math.abs(c - l) < Math.abs(m - l) ? c : m), 1e9)).filter(d => Math.abs(d) < 500), med = l => l.slice().sort((p, q) => p - q)[l.length >> 1];
  const ini = med(pares.slice(0, 3)), fin = med(pares.slice(-3));
  return { desfase: Math.round(med(pares)), inicio: Math.round(ini), final: Math.round(fin), deriva: Math.round(fin - ini), video: +(+v.duration).toFixed(2), sonido: +(+a.duration).toFixed(2), hz: +a.sample_rate, kbps: Math.round(a.bit_rate / 1000), pico: +(20 * Math.log10(pico / 32768)).toFixed(1), piso: Math.round(10 * Math.log10((quieto.reduce((p, q) => p + q, 0) / Math.max(1, quieto.length) + 1e-9) / 32768 ** 2)) };
}
module.exports = { extras, lee };
if (require.main === module) (async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await launch(), res = [];
  try {
    const { page } = await openFlip(browser, { todoCargado: true, sceneCamera: { scene: 'roomLit', w: 720, h: 1280, fps: 30, obedece: { w: 1920, h: 1080 }, options: { hand: false, noise: false } }, setupContext: c => c.addInitScript(extras) });
    if (process.env.PRUEBA) await page.evaluate(process.env.PRUEBA);        // (experimento: un cambio antes de grabar)
    for (let k = 0; k < N; k++) for (const fam of FAMS) {
      await page.evaluate(f => { _setCamFamily(f); _applyCamState(); flipAudioSettings.aspectRatio = '9:16'; applyCamAspect(9, 16); flipAudioSettings.resolution = 'high'; flipAudioSettings.audioMode = 'on'; saveFlipAudioSettings(); }, fam);
      await page.waitForFunction(f => camFamily === f && !_flipPendingCamera(f), fam, { timeout: 20000 });
      if (await page.evaluate(() => camMode !== 'video')) await page.locator('#deckModeSwitch').click();
      await page.waitForFunction(() => camMode === 'video' && !_flipRecBusy(), null, { timeout: 15000 });
      await page.waitForTimeout(1200);
      const carga = os.loadavg()[0];
      await page.locator('#deckShutter').click();
      await page.waitForFunction(() => recorder && recorder.state === 'recording', null, { timeout: 20000 });
      const reloj = () => page.evaluate(() => ({ p: performance.now() / 1000, app: flipAudioEngine.ctx.currentTime, mic: __mic.currentTime }));
      const a = await reloj(); await page.waitForTimeout(S * 1000); const z = await reloj();
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.locator('#deckShutter').click()]);
      const file = path.join(out, `sonido-${fam.toLowerCase()}-${k + 1}.mp4`); await dl.saveAs(file);
      const pierde = c => Math.round(((z.p - a.p) - (z[c] - a[c])) * 1000);
      const r = { id: path.basename(file), carga: +carga.toFixed(0), pierdeApp: pierde('app'), pierdeMic: pierde('mic'), ...lee(file) };
      res.push(r); console.log(JSON.stringify(r));
    }
    fs.writeFileSync(path.join(out, 'sonido.json'), JSON.stringify(res, null, 1));
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
