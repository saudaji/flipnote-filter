// Auditoría de video v173: ¿el visor y la foto quedan idénticos a los de antes de la tanda?
// Pinta, con la escena quieta y el reloj fijo (la misma semilla), un cuadro del visor y una foto (al
// tamaño ALTA, desde el cuadro de video) de varias cámaras, con los archivos de la base (BASE, por
// defecto la v172 publicada) y con los de hoy, y compara punto a punto.
//   FLIP_URL=http://127.0.0.1:8793 BASE=8298a30 node tools/video173/identidad.cjs
'use strict';
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { launch, openFlip } = require('../../tests/lib/harness.cjs');

const raiz = path.join(__dirname, '..', '..');
const BASE = process.env.BASE || '8298a30';
const cambiados = execFileSync('git', ['diff', '--name-only', BASE, '--', 'docs'], { cwd: raiz, encoding: 'utf8' }).trim().split('\n').filter(Boolean);
const antes = Object.fromEntries(cambiados.map(f => [f.replace(/^docs\//, ''), execFileSync('git', ['show', BASE + ':' + f], { cwd: raiz, maxBuffer: 1 << 28 })]));

const CAMARAS = [
  { id: 'CLON pelicula', fam: 'CLON', look: 'pelicula' },
  { id: 'FILM RETRATO400', fam: 'FILM', variant: 'RETRATO400' },
  { id: 'FILM BNCLASICO400', fam: 'FILM', variant: 'BNCLASICO400' },
  { id: 'DSI STD', fam: 'DSI', variant: 'STD' },
  { id: 'AUTO03 NIGHT', fam: 'AUTO03', variant: 'NIGHT' },
  { id: 'VFD CRT', fam: 'VFD', variant: 'CRT' },
  { id: 'AUTO03 DAY', fam: 'AUTO03', variant: 'DAY' },
];

async function pinta(browser, viejo) {
  const { page, context } = await openFlip(browser, {
    todoCargado: true, sceneCamera: { scene: 'roomLit', w: 720, h: 1280, fps: 30, freeze: 1.0 },
    context: { serviceWorkers: 'block' },
    setupContext: async ctx => {
      if (!viejo) return;
      await ctx.route('http://127.0.0.1:*/**', route => {
        const p = decodeURIComponent(new URL(route.request().url()).pathname.slice(1)) || 'index.html';
        if (!antes[p]) return route.continue();
        return route.fulfill({ status: 200, contentType: p.endsWith('.html') ? 'text/html' : 'text/javascript', body: antes[p] });
      });
    },
  });
  await page.addScriptTag({ path: path.join(raiz, 'tests', 'lib', 'clon-estilos.js') });
  const out = {};
  for (const c of CAMARAS) {
    if (c.fam === 'CLON') await page.evaluate(nombre => {
      const E = clonEstilos, n = 384, look = flipClon.keep(flipClon.learn(E.styled(E.scenes.retrato(n), E.nuevos[nombre].recipe), n, n));
      _setCamFamily('CLON'); flipClon.use(look.id); flipClon.aim(false); camVariant = look.id; _applyCamState();
    }, c.look);
    else await page.evaluate(({ fam, variant }) => { _setCamFamily(fam); camVariant = variant; _applyCamState(); }, c);
    await page.evaluate(() => { flipAudioSettings.aspectRatio = '9:16'; applyCamAspect(9, 16); flipAudioSettings.resolution = 'high'; saveFlipAudioSettings(); });
    await page.waitForFunction(fam => camFamily === fam && !_flipPendingCamera(fam), c.fam, { timeout: 20000 });
    await page.waitForTimeout(3000);
    out[c.id] = await page.evaluate(async () => {
      const T = 1000, real = performance.now;
      const hoja = (w, h) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; return cv; };
      const v = hoja(display.width, display.height), f = hoja(1080, 1920);
      try {
        performance.now = () => T;
        _renderCamEngineFrame(vid, vid.videoWidth, vid.videoHeight, v.getContext('2d', { willReadFrequently: true }), camMirror(), { path: 'preview', now: T, own: true });
        _renderCamEngineFrame(vid, vid.videoWidth, vid.videoHeight, f.getContext('2d', { willReadFrequently: true }), camMirror(), { path: 'capture', now: T, resolution: 'high', outW: 1080, outH: 1920, motion: false, own: true, foto: { soltar: null } });
      } finally { performance.now = real; }
      const resumen = async cv => {
        const px = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
        const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', px))).map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
        let s = 0; for (let i = 0; i < px.length; i += 4) s += px[i] + px[i + 1] + px[i + 2];
        return { hash, media: +(s / (px.length * 0.75)).toFixed(3), px: (() => { const u = new Uint8Array(px.buffer, 0, Math.min(px.length, 400000)); let t = ''; for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(t); })() };
      };
      return { visor: await resumen(v), foto: await resumen(f) };
    });
  }
  await context.close();
  return out;
}

(async () => {
  const browser = await launch();
  try {
    const viejo = await pinta(browser, true), nuevo = await pinta(browser, false), otra = await pinta(browser, false);
    for (const c of CAMARAS) for (const k of ['visor', 'foto']) {
      const a = viejo[c.id][k], b = nuevo[c.id][k], o = otra[c.id][k];
      const pa = Buffer.from(a.px, 'base64'), pb = Buffer.from(b.px, 'base64');
      let distintos = 0, max = 0; for (let i = 0; i < pa.length; i++) { const d = Math.abs(pa[i] - pb[i]); if (d) { distintos++; max = Math.max(max, d); } }
      console.log((a.hash === b.hash ? 'IGUAL ' : 'CAMBIA') + ' ' + c.id.padEnd(18) + k.padEnd(6) + ' antes ' + a.hash + ' ahora ' + b.hash + ' (otra vez ' + (o.hash === b.hash ? 'igual' : o.hash) + ')' + (a.hash === b.hash ? '' : ' · en los primeros 100 000 puntos: ' + distintos + ' canales distintos, máx ' + max + ', media ' + a.media + ' → ' + b.media));
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
