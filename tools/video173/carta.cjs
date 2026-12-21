// Carta de rodaje: graba con la tubería real una carta que se puede leer en el archivo y dice, por cámara:
//   · fuente: medida con que la cámara abrió y con la que llegó a la toma;
//   · resolución efectiva: la modulación (0–1) que sobrevive de miras de 1080, 720, 540 y 360 líneas por lado corto;
//   · movimiento: qué cuadro de la cámara trae cada cuadro del archivo (contador en binario): repetidos y saltados;
//   · color: etiquetas del archivo (contenedor y H.264);  · banding: escalones de un degradado;
//   · cadencia, caudal y tamaño por minuto.
//   FLIP_URL=http://127.0.0.1:8814 node tools/video173/carta.cjs <salida> [filtro] [segundos]
'use strict';
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { execFileSync } = require('node:child_process');
const { launch, openFlip } = require('../../tests/lib/harness.cjs');
const out = path.resolve(process.argv[2] || 'salida'), filtro = new RegExp(process.argv[3] || '.'), S = +(process.argv[4] || 6);
fs.mkdirSync(out, { recursive: true });
const sh = (c, a, bin) => execFileSync(c, a, { maxBuffer: 1 << 30, encoding: bin ? 'buffer' : 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const probe = a => JSON.parse(sh('ffprobe', ['-v', 'error', ...a, '-of', 'json']));

const MIRAS = [1080, 720, 540, 360];          // líneas (blancas + negras) por lado corto
function carta() {
  const t = setInterval(() => {
    if (!window.FlipScenes || FlipScenes.__carta) return;
    clearInterval(t); FlipScenes.__carta = true;
    const draw = FlipScenes.draw;
    FlipScenes.draw = function (ctx, w, h, name, s, o) {
      if (name !== 'carta') return draw.apply(this, arguments);
      const n = Math.round(s * (window.__flipTasa || 30)), Y = v => Math.round(v * h);
      ctx.fillStyle = '#767676'; ctx.fillRect(0, 0, w, h);
      // contador: 12 bloques entre 10 y 90 % del ancho, a 30 % del alto (código Gray: un cuadro mezclado se nota)
      const g = window.__flipCuadroCamara ^ (window.__flipCuadroCamara >> 1);
      for (let b = 0; b < 12; b++) { ctx.fillStyle = g >> b & 1 ? '#e8e8e8' : '#101010'; ctx.fillRect(Math.round(w * (.1 + b * .8 / 12)), Y(.28), Math.ceil(w * .8 / 12), Y(.06)); }
      // miras: franjas horizontales de barras verticales; la barra mide lado/líneas (integrada por punto, como un lente)
      [1080, 720, 540, 360].forEach((l, i) => {
        const im = ctx.createImageData(w, Y(.05)), p = im.data, barra = w / l;
        for (let x = 0; x < w; x++) { let a = 0; for (let k = 0; k < 8; k++) a += Math.floor((x + (k + .5) / 8) / barra) & 1; const v = 24 + 200 * a / 8; for (let y = 0; y < im.height; y++) { const q = (y * w + x) * 4; p[q] = p[q + 1] = p[q + 2] = v; p[q + 3] = 255; } }
        ctx.putImageData(im, 0, Y(.40 + i * .06));
      });
      const gr = ctx.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#303030'); gr.addColorStop(1, '#909090'); ctx.fillStyle = gr; ctx.fillRect(0, Y(.66), w, Y(.08));
      [[200, 60, 50], [60, 110, 50], [60, 80, 180], [230, 180, 150]].forEach((c, i) => { ctx.fillStyle = `rgb(${c})`; ctx.fillRect(Math.round(w * i / 4), Y(.76), Math.ceil(w / 4), Y(.06)); });
      ctx.fillStyle = '#d8b080'; ctx.fillRect(Math.round((n * 7) % w), Y(.85), Math.round(w * .06), Y(.05));
    };
  }, 5);
}
const TOMAS = [
  { id: 'clon-pelicula', fam: 'CLON', look: 'pelicula' }, { id: 'clon-neon', fam: 'CLON', look: 'neon' }, { id: 'clon-cian', fam: 'CLON', look: 'cian' }, { id: 'clon-cielo', fam: 'CLON', look: 'cielo' },
  { id: 'film-retrato400', fam: 'FILM', variant: 'RETRATO400' }, { id: 'film-cine500t', fam: 'FILM', variant: 'CINE500T' }, { id: 'film-viva50', fam: 'FILM', variant: 'VIVA50' }, { id: 'film-bnclasico400', fam: 'FILM', variant: 'BNCLASICO400' },
  { id: 'dsi', fam: 'DSI', variant: 'STD' }, { id: 'auto03-day', fam: 'AUTO03', variant: 'DAY' }, { id: 'auto03-night', fam: 'AUTO03', variant: 'NIGHT' }, { id: 'dlphn', fam: 'DLPHN', variant: 'STD' },
  { id: 'caskia', fam: 'CASKIA', variant: 'STD' }, { id: 'vfd-std', fam: 'VFD', variant: 'STD' }, { id: 'vfd-crt', fam: 'VFD', variant: 'CRT' }, { id: 'oscam', fam: 'OSCAM', variant: 'STD' },
  ...['PRENSA', 'COMIC', 'CONSOLA', 'MATRIZ', 'TESELA', 'CHISPA', 'BRASA', 'GUSANO', 'ESPECTRO', 'ESCANER'].map(fam => ({ id: fam.toLowerCase(), fam })),
].filter(t => filtro.test(t.id));

function lee(file, n0) {
  const v = probe(['-select_streams', 'v', '-show_streams', '-show_format', file]), st = v.streams[0];
  const fr = probe(['-select_streams', 'v', '-show_entries', 'packet=pts_time,flags', file]).packets, pts = fr.map(f => +f.pts_time).sort((a, b) => a - b);
  const dur = [...new Set(pts.slice(1).map((t, i) => Math.round((t - pts[i]) * 1000)))];
  const W = st.width, H = st.height;
  // contador
  const b = sh('ffmpeg', ['-v', 'error', '-i', file, '-fps_mode', 'passthrough', '-vf', `crop=iw*0.8:ih*0.03:iw*0.1:ih*0.295,scale=60:1:flags=area,format=gray`, '-f', 'rawvideo', '-'], true);
  const ids = [];
  for (let i = 0; i + 60 <= b.length; i += 60) { const f = Array.from({ length: 12 }, (_, k) => b[i + k * 5 + 2]),   /* (el centro de cada bloque: el resplandor de un look tiñe los bordes) */ lo = Math.min(...f), hi = Math.max(...f); let g = 0, mal = hi - lo < 40; f.forEach((x, k) => { const u = (x - lo) / (hi - lo); if (u > .44 && u < .56) mal = true; if (u > .5) g |= 1 << k; }); let n = g; for (let m = g >> 1; m; m >>= 1) n ^= m; ids.push(mal ? null : n); }
  const pasos = {}; for (let i = 2; i < ids.length; i++) { const d = ids[i] == null || ids[i - 1] == null ? '?' : ids[i] - ids[i - 1]; pasos[d] = (pasos[d] || 0) + 1; }
  // miras y degradado, promedio de un cuadro en vertical
  const png = file.replace(/\.mp4$/, '.png'); sh('ffmpeg', ['-v', 'error', '-y', '-ss', String(S / 2), '-i', file, '-frames:v', '1', png]);
  const tira = (y, alto) => { const r = sh('ffmpeg', ['-v', 'error', '-i', png, '-vf', `crop=${W}:${Math.round(H * alto)}:0:${Math.round(H * y)},format=gray`, '-f', 'rawvideo', '-'], true), m = new Float64Array(W), n = r.length / W; for (let i = 0; i < r.length; i++) m[i % W] += r[i] / n; return m; };
  const mod = {}, plano = MIRAS.map((l, i) => {
    const m = tira(.41 + i * .06, .03), f = l / 2 / W; let re = 0, im = 0, media = 0, a = Math.round(W * .1), z = Math.round(W * .9);
    for (let x = a; x < z; x++) media += m[x] / (z - a);
    for (let x = a; x < z; x++) { re += (m[x] - media) * Math.cos(2 * Math.PI * f * x); im += (m[x] - media) * Math.sin(2 * Math.PI * f * x); }
    return Math.hypot(re, im) * (l === W ? 1 : 2) / (z - a);
  });
  MIRAS.forEach((l, i) => { mod[l] = +(plano[i] / Math.max(1, plano[3])).toFixed(3); });      // (relativa a la mira gruesa: el look cambia el contraste)
  const deg = tira(.68, .04), niveles = new Set([...deg].map(v => Math.round(v))).size, tramo = (() => { let peor = 0, n = 1; for (let i = 1; i < deg.length; i++) { if (Math.abs(deg[i] - deg[i - 1]) < .02) n++; else { peor = Math.max(peor, n); n = 1; } } return Math.max(peor, n); })();
  return { w: W, h: H, codec: st.codec_name + ' ' + st.profile + ' ' + st.level / 10, color: [st.color_range, st.color_primaries, st.color_transfer, st.color_space].join('/'), r: st.r_frame_rate, avg: st.avg_frame_rate, cuadros: fr.length, durMs: dur, claves: fr.filter(f => /K/.test(f.flags)).length,
    mbps: +(st.bit_rate / 1e6).toFixed(1), mbMin: Math.round(v.format.bit_rate / 8 * 60 / 1e6), contraste360: +plano[3].toFixed(1), modulacion: mod, pasosDeCamara: pasos, degradado: { niveles, tramoIgual: tramo } };
}

(async () => {
  const browser = await launch(), res = [];
  try {
    const { page, errors } = await openFlip(browser, { todoCargado: true, sceneCamera: { scene: 'carta', w: 720, h: 1280, fps: 30, obedece: { w: 1920, h: 1080 } }, setupContext: c => c.addInitScript(carta) });
    await page.addScriptTag({ path: path.join(__dirname, '../../tests/lib/clon-estilos.js') });
    if (process.env.TODAS_FINAS) await page.evaluate(() => { for (const f of Object.keys(CAM_FAMILIES)) FLIP_FUENTE_FINA.add(f); });   // (experimento: ¿a quién le sirve la fuente entera?)
    for (const t of TOMAS) {
      try {
        if (t.fam === 'CLON') await page.evaluate(n => { const E = clonEstilos, look = flipClon.keep(flipClon.learn(E.styled(E.scenes.retrato(384), (E.nuevos[n] || { recipe: E.recipes[n] }).recipe), 384, 384)); _setCamFamily('CLON'); flipClon.use(look.id); flipClon.aim(false); camVariant = look.id; _applyCamState(); }, t.look);
        else await page.evaluate(({ fam, variant }) => { _setCamFamily(fam); if (variant) camVariant = variant; _applyCamState(); }, t);
        await page.evaluate(() => { flipAudioSettings.aspectRatio = '9:16'; applyCamAspect(9, 16); flipAudioSettings.resolution = 'high'; flipAudioSettings.audioMode = 'off'; saveFlipAudioSettings(); });
        await page.waitForFunction(f => camFamily === f && !_flipPendingCamera(f), t.fam, { timeout: 20000 });
        if (await page.evaluate(() => camMode !== 'video')) await page.locator('#deckModeSwitch').click();
        await page.waitForFunction(() => camMode === 'video' && !_flipRecBusy(), null, { timeout: 15000 });
        await page.waitForTimeout(1800);
        const carga = os.loadavg()[0];
        await page.locator('#deckShutter').click();
        await page.waitForFunction(() => recorder && recorder.state === 'recording', null, { timeout: 20000 });
        await page.waitForTimeout(S * 500);
        const durante = await page.evaluate(() => { const c = liveCamFrame(1e9); return { sensor: [vid.videoWidth, vid.videoHeight], fuente: [c.srcW, c.srcH], variante: camVariant }; });
        await page.waitForTimeout(S * 500);
        const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.locator('#deckShutter').click()]);
        const file = path.join(out, t.id + '.mp4'); await dl.saveAs(file);
        await page.waitForFunction(() => !recorder && !_flipRecBusy() && flipUltimaToma?.archivo, null, { timeout: 15000 });
        const toma = await page.evaluate(() => JSON.parse(JSON.stringify(flipUltimaToma)));
        const r = { id: t.id, nombre: dl.suggestedFilename(), carga: +carga.toFixed(0), ...durante, ...lee(file), toma: { cuadros: toma.cuadros, calcados: toma.calcados, recuperados: toma.recuperados, faltaron: toma.faltaron, sellado: toma.archivo?.cadencia } };
        res.push(r); console.log(JSON.stringify(r));
      } catch (e) { console.log('FALLA', t.id, String(e.message).slice(0, 300)); }
    }
    if (errors.length) console.log('errores de página', errors.slice(0, 5));
    fs.writeFileSync(path.join(out, 'carta.json'), JSON.stringify(res, null, 1));
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
