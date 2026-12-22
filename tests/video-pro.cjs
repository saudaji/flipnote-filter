// Video para uso profesional (v173). Graba tomas cortas con la tubería real y mide el archivo que baja:
//   · grano: ningún cuadro repite el grano del anterior y ninguno el de otro de la toma (sin bucle), en
//     CLON (con un look de grano), FILM a color, AUTO 03 y VFD CRT (ruido por cuadro);
//   · cadencia: el archivo declara la de su cámara (30, 24 y 8 en DSi) y la sostiene (r_frame_rate =
//     avg_frame_rate, una sola duración, salvo huecos de verdad que el sellado cuenta);
//   · medida: CLON no se reexpone a media toma tras un escalón de luz (la luz de la toma queda plana);
//   · micrófono: pedido sin procesado de llamada (lo que diga getSettings de la pista);
//   · códec: H.264 de perfil alto, caudal pedido y un cuadro clave por segundo;
//   · fuente: CLON y FILM reciben 1080 líneas de la cámara durante la toma, y FILM le pide 24 por segundo;
//   · final: los cuadros pintados hasta parar están en el archivo;  · color: las cuatro etiquetas, siempre las mismas;
//   · sonido: claqueta (desfase y deriva), 48 kHz, arranque del AAC declarado;
//   · toma larga: se cierra por tamaño o si ya no se puede escribir, sin perder lo bueno;
//   · lo que el aparato sostiene: el escalón de tamaño se aprende al cerrar, y la cámara no recibe órdenes en bucle;
//   · cámara fija (apagada de fábrica): fija, comprueba con la imagen y suelta;  · STAGE y MOVIMIENTO: cadencia y perfil.
//   FLIP_URL=http://127.0.0.1:8793 node tests/video-pro.cjs [carpeta-de-salida]
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { launch, openFlip } = require('./lib/harness.cjs');
const claqueta = require('../tools/video173/sonido.cjs');

const out = path.resolve(process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'flip-video-pro-')));
fs.mkdirSync(out, { recursive: true });
const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const sh = (cmd, args, bin) => execFileSync(cmd, args, { maxBuffer: 1 << 30, encoding: bin ? 'buffer' : 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const probe = args => JSON.parse(sh('ffprobe', ['-v', 'error', ...args, '-of', 'json']));
const median = a => a.slice().sort((x, y) => x - y)[a.length >> 1];

// La escena de la cámara de mentira, con una sombra que la prueba enciende (una lámpara que se apaga).
function sombra() {
  const t = setInterval(() => {
    if (!window.FlipScenes || FlipScenes.__sombra) return;
    clearInterval(t);
    const draw = FlipScenes.draw;
    FlipScenes.__sombra = true;
    FlipScenes.draw = function (ctx, w, h) {
      draw.apply(this, arguments);
      if (window.__sombra) { ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(0, 0, w, h); }
    };
  }, 5);
}

async function camara(page, t) {
  if (t.fam === 'CLON') {
    await page.evaluate(nombre => {
      const E = clonEstilos, n = 384, look = flipClon.keep(flipClon.learn(E.styled(E.scenes.retrato(n), E.nuevos[nombre].recipe), n, n));
      _setCamFamily('CLON'); flipClon.use(look.id); flipClon.aim(false); camVariant = look.id; _applyCamState();
    }, t.look);
  } else await page.evaluate(({ fam, variant }) => { _setCamFamily(fam); camVariant = variant; _applyCamState(); }, t);
  await page.evaluate(audio => { flipAudioSettings.aspectRatio = '9:16'; applyCamAspect(9, 16); flipAudioSettings.resolution = 'high'; flipAudioSettings.audioMode = audio ? 'on' : 'off'; saveFlipAudioSettings(); }, !!t.audio);
  await page.waitForFunction(fam => camFamily === fam && !_flipPendingCamera(fam), t.fam, { timeout: 20000 });
  await page.waitForTimeout(2500);                                   // (que el look se asiente y la escena se mida)
}

async function toma(page, t) {
  if (await page.evaluate(() => camMode !== 'video')) await page.locator('#deckModeSwitch').click();
  await page.waitForFunction(() => camMode === 'video' && !_flipRecBusy(), null, { timeout: 15000 });
  await page.locator('#deckShutter').click();
  await page.waitForFunction(() => recorder && recorder.state === 'recording', null, { timeout: 20000 });
  const t0 = Date.now();
  await page.waitForTimeout(600);
  const grabando = await page.evaluate(() => {
    const mic = flipAudioEngine.micStream && flipAudioEngine.micStream.getAudioTracks()[0], L = flipAudioEngine.limiter;
    return { mime: recorder.mimeType, vbps: recorder.videoBitsPerSecond, toma: flipToma.activa, entrega: camRecordingJob && camRecordingJob.stats && camRecordingJob.stats.entrega,
      micro: mic ? mic.getSettings() : null, pedido: mic ? mic.getConstraints() : null,
      limitador: L ? { umbral: L.threshold.value, rodilla: L.knee.value, razon: L.ratio.value, ataque: +L.attack.value.toFixed(4) } : null,
      escena: window.flipClon ? flipClon.state().escena : null };
  });
  if (t.sombraEn) { await page.waitForTimeout(t.sombraEn * 1000 - (Date.now() - t0)); await page.evaluate(() => { window.__sombra = true; }); grabando.sombraEn = (Date.now() - t0) / 1000; }
  await page.waitForTimeout(Math.max(0, t.s * 1000 - (Date.now() - t0)));
  grabando.escenaFin = await page.evaluate(() => (window.flipClon ? flipClon.state().escena : null));
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.locator('#deckShutter').click()]);
  const file = path.join(out, t.id + '.mp4');
  await dl.saveAs(file);
  await page.waitForFunction(() => !recorder && !_flipRecBusy() && window.flipUltimaToma && flipUltimaToma.archivo, null, { timeout: 15000 });
  const ficha = await page.evaluate(() => JSON.parse(JSON.stringify(flipUltimaToma)));
  await page.evaluate(() => { window.__sombra = false; });
  return { file, grabando, ficha, pared: (Date.now() - t0) / 1000 };
}

// Gris de un recorte de cada cuadro, en el orden de presentación.
function grises(file, W = 160, H = 160) {
  // (al 100 %, sin reducir: el grano fino se iría al promediar)
  const buf = sh('ffmpeg', ['-v', 'error', '-i', file, '-fps_mode', 'passthrough', '-vf', `crop=${W}:${H}:(iw-${W})/2:(ih-${H})/2,format=gray`, '-f', 'rawvideo', '-'], true);
  const n = Math.floor(buf.length / (W * H)), frames = [];
  for (let i = 0; i < n; i++) frames.push(buf.subarray(i * W * H, (i + 1) * W * H));
  return frames;
}
const dif = (a, b) => { let s = 0; for (let k = 0; k < a.length; k++) s += Math.abs(a[k] - b[k]); return s / a.length; };

function mide(file, nominal) {
  const v = probe(['-select_streams', 'v', '-show_entries', 'stream=profile,level,r_frame_rate,avg_frame_rate,nb_frames,bit_rate,has_b_frames,color_range,color_primaries,color_transfer,color_space', file]).streams[0];
  const a = probe(['-select_streams', 'a', '-show_entries', 'stream=codec_name,channels,sample_rate', file]).streams[0] || null;
  const fr = probe(['-select_streams', 'v', '-show_entries', 'frame=pts_time,key_frame', file]).frames;
  const pts = fr.map(f => +f.pts_time), dur = pts.slice(1).map((t, i) => Math.round((t - pts[i]) * 1e5) / 100);
  const keys = fr.map((f, i) => (+f.key_frame ? i : -1)).filter(i => i >= 0), gop = keys.slice(1).map((k, i) => k - keys[i]);
  const distintas = [...new Set(dur)];
  return { perfil: v.profile, nivel: v.level, r: v.r_frame_rate, avg: v.avg_frame_rate, cuadros: fr.length, mbps: +(+v.bit_rate / 1e6).toFixed(1), color: [v.color_range, v.color_primaries, v.color_transfer, v.color_space].join('/'), b: +v.has_b_frames,
    duraciones: distintas.slice(0, 6), unaDuracion: distintas.length === 1, nominalMs: +(1000 / nominal).toFixed(2), gopMax: Math.max(0, ...gop), claves: keys.length,
    audio: a ? { codec: a.codec_name, canales: a.channels, sr: +a.sample_rate } : null };
}

// Grano: diferencia con el cuadro anterior (repetido si casi nada cambia) y contra todos los de la toma (bucle).
function grano(file) {
  const g = grises(file).slice(2);                                    // (sin el arranque)
  const seguidos = g.slice(1).map((f, i) => dif(f, g[i])), tipica = median(seguidos);
  const repetidos = seguidos.filter(d => d < Math.max(0.05, 0.3 * tipica)).length;
  let peor = Infinity, donde = null;
  for (let i = 0; i < g.length; i++) for (let j = i + 8; j < g.length; j++) {   /* (los vecinos los cubre «repetidos»; VFD tiene capas de ruido más lentas, a propósito) */ const d = dif(g[i], g[j]); if (d < peor) { peor = d; donde = [i, j]; } }
  return { cuadros: g.length, tipica: +tipica.toFixed(3), repetidos, peorPar: +peor.toFixed(3), peorParRel: +(peor / tipica).toFixed(3), donde };
}

// La luz de la toma (media del gris del cuadro entero) en el tiempo.
function luz(file) {
  const W = 36, H = 64, buf = sh('ffmpeg', ['-v', 'error', '-i', file, '-fps_mode', 'passthrough', '-vf', `scale=${W}:${H}:flags=area,format=gray`, '-f', 'rawvideo', '-'], true);
  const pts = probe(['-select_streams', 'v', '-show_entries', 'frame=pts_time', file]).frames.map(f => +f.pts_time);
  const out = [];
  for (let i = 0; i * W * H < buf.length && i < pts.length; i++) { let s = 0; for (let k = 0; k < W * H; k++) s += buf[i * W * H + k]; out.push([pts[i] - pts[0], s / (W * H)]); }
  return out;
}
const tramo = (serie, a, b) => { const v = serie.filter(([t]) => t >= a && t < b).map(x => x[1]); return v.reduce((x, y) => x + y, 0) / Math.max(1, v.length); };

function cadencia(nombre, m, t, ficha) {
  const fps = t.fps;
  assert.equal(m.r, fps + '/1', nombre + ': el archivo declara ' + fps + ' por segundo: ' + JSON.stringify(m));
  const huecos = ficha.archivo && ficha.archivo.cadencia ? ficha.archivo.cadencia.gaps : null;
  assert.ok(huecos !== null, nombre + ': el sellado puso la cadencia fija: ' + JSON.stringify(ficha));
  assert.ok(m.duraciones.every(d => Math.abs((d / m.nominalMs) - Math.round(d / m.nominalMs)) < 0.02), nombre + ': todas las duraciones son de la rejilla: ' + m.duraciones);
  if (!huecos) assert.ok(m.avg === fps + '/1' && m.unaDuracion, nombre + ': sin huecos, cadencia constante: ' + JSON.stringify(m));
  assert.ok(huecos <= Math.max(2, 0.05 * m.cuadros), nombre + ': huecos sin cuadro propio ≤ 5 %: ' + huecos + ' de ' + m.cuadros);
}

// (SOLO=<filtro>: por partes — nombres de toma, «escalon», «sostiene», «rodaje» —; sin él, todo)
const toca = id => new RegExp(process.env.SOLO || '.').test(id);
const TOMAS = [
  { id: 'clon-pelicula', fam: 'CLON', look: 'pelicula', s: 7.5, fps: 30, audio: true, grano: true, fino: true },
  { id: 'film-color', fam: 'FILM', variant: 'RETRATO400', s: 5, fps: 24, grano: true, fino: true },
  { id: 'dsi', fam: 'DSI', variant: 'STD', s: 4, fps: 8 },
  // (AUTO 03 DAY tiene un ruido de 0,4 niveles, que el códec no deja ver; NIGHT, el del sensor con su ganancia)
  { id: 'auto03-night', fam: 'AUTO03', variant: 'NIGHT', s: 4, fps: 30, grano: true, fino: true },
  { id: 'vfd-crt', fam: 'VFD', variant: 'CRT', s: 4, fps: 30, grano: true, fino: true, parMin: 0.35 },   // (sus capas de ruido lento acercan cuadros: 0,46–0,48 ya en f4b81d5; un bucle daría ~0)
].filter(t => toca(t.id));

(async () => {
  const browser = await launch();
  const carga = () => os.loadavg().map(v => +v.toFixed(2));
  const res = {};
  try {
    // 1 · Tomas sobre una escena quieta: lo único que puede cambiar de un cuadro a otro es el grano.
    if (TOMAS.length) {
      const { page, errors } = await openFlip(browser, { todoCargado: true, sceneCamera: { scene: 'roomLit', w: 720, h: 1280, fps: 30, freeze: 1.0 } });
      await page.addScriptTag({ path: path.join(__dirname, 'lib', 'clon-estilos.js') });
      for (const t of TOMAS) {
        await camara(page, t);
        const r = await toma(page, t);
        const m = mide(r.file, t.fps), g = t.grano ? grano(r.file) : null;
        res[t.id] = { carga: carga(), grabando: r.grabando, ficha: r.ficha, archivo: m, grano: g };
        assert.equal(r.grabando.toma, 1, t.id + ': la toma en curso se anuncia (flipToma.activa)');
        assert.equal(r.grabando.entrega, 'requestFrame', t.id + ': cada cuadro se entrega a mano');
        cadencia(t.id, m, t, r.ficha);
        // códec: perfil alto si el navegador lo ofrece, un cuadro clave por segundo
        if (/avc1\.64/.test(r.grabando.mime)) assert.equal(m.perfil, 'High', t.id + ': perfil alto');
        assert.ok(m.gopMax <= Math.ceil(t.fps * 1.2), t.id + ': un cuadro clave por segundo (como mucho ' + m.gopMax + ' cuadros entre claves)');
        assert.equal(m.color, 'pc/bt709/iec61966-2-1/bt709', t.id + ': etiquetas de color completas');
        assert.ok(r.ficha.cuadros - r.ficha.previos - m.cuadros <= Math.max(3, t.fps * 0.25), t.id + ': el final de la toma está en el archivo: ' + JSON.stringify([r.ficha.cuadros, r.ficha.previos, m.cuadros]));
        assert.equal(m.b, 0, t.id + ': sin cuadros B (el sellado necesita el orden de presentación)');
        if (t.fino) {
          const want = 40e6 * Math.max(0.85, Math.min(1.35, t.fps / 30));
          assert.ok(Math.abs(r.grabando.vbps - want) / want < 0.02, t.id + ': caudal pedido ~' + (want / 1e6).toFixed(1) + ' Mbps: ' + r.grabando.vbps);
        }
        if (g) {
          assert.ok(g.tipica > 0.3, t.id + ': hay grano que medir entre cuadros: ' + JSON.stringify(g));
          assert.equal(g.repetidos, 0, t.id + ': ningún cuadro repite el grano del anterior: ' + JSON.stringify(g));
          assert.ok(g.peorParRel > (t.parMin || 0.5), t.id + ': ningún cuadro repite el grano de otro de la toma (sin bucle): ' + JSON.stringify(g));
        }
        if (t.audio) {
          assert.ok(m.audio && m.audio.codec === 'aac' && m.audio.sr === 48000, t.id + ': con sonido AAC a 48 kHz: ' + JSON.stringify(m.audio));
          const s = r.grabando.micro || {};
          for (const k of ['echoCancellation', 'noiseSuppression', 'autoGainControl']) if (k in s) assert.equal(s[k], false, t.id + ': micrófono sin ' + k + ': ' + JSON.stringify(s));
          assert.deepEqual(r.grabando.limitador, { umbral: -1, rodilla: 0, razon: 20, ataque: 0.002 }, 'el limitador solo contra el recorte');
        }
        step(t.id, { carga: res[t.id].carga, mime: r.grabando.mime, mbpsPedido: +(r.grabando.vbps / 1e6).toFixed(1), archivo: m, sellado: r.ficha.archivo.cadencia, bucle: { cuadros: r.ficha.cuadros, recuperados: r.ficha.recuperados, faltaron: r.ficha.faltaron }, grano: g, micro: r.grabando.micro && { ec: r.grabando.micro.echoCancellation, ns: r.grabando.micro.noiseSuppression, agc: r.grabando.micro.autoGainControl, canales: r.grabando.micro.channelCount } });
      }
      assert.deepEqual(errors.filter(e => !/favicon/.test(e)), [], 'sin errores de página');
      await page.context().close();
    }
    // 2 · Un escalón de luz a media toma: CLON no vuelve a medir la escena, la toma no se reexpone.
    if (toca('escalon')) {
      const { page, errors } = await openFlip(browser, { todoCargado: true, sceneCamera: { scene: 'roomLit', w: 720, h: 1280, fps: 30, options: { hand: false, noise: false } },
        setupContext: async ctx => { await ctx.addInitScript(sombra); } });
      await page.addScriptTag({ path: path.join(__dirname, 'lib', 'clon-estilos.js') });
      const t = { id: 'clon-escalon', fam: 'CLON', look: 'pelicula', s: 5.5, fps: 30, sombraEn: 1.8 };
      await camara(page, t);
      const r = await toma(page, t), serie = luz(r.file), m = mide(r.file, t.fps);
      const at = r.grabando.sombraEn, antes = tramo(serie, 0.6, at - 0.25), justo = tramo(serie, at + 0.35, at + 0.9), luego = tramo(serie, at + 2.4, at + 3.4);
      const e = { carga: carga(), antes: +antes.toFixed(2), justo: +justo.toFixed(2), luego: +luego.toFixed(2), escena: [r.grabando.escena, r.grabando.escenaFin], sombraEn: at };
      res[t.id] = { ...e, archivo: m };
      cadencia(t.id, m, t, r.ficha);
      assert.ok(antes - justo > 4, 'el escalón se ve en la toma: ' + JSON.stringify(e));
      assert.equal(r.grabando.escena, r.grabando.escenaFin, 'la medida de la escena no cambió durante la toma: ' + JSON.stringify(e));
      assert.ok(Math.abs(luego - justo) < 1.0, 'la luz se queda donde cayó (sin reexponerse): ' + JSON.stringify(e));
      step('CLON: escalón de luz sin reexposición', e);
      assert.deepEqual(errors.filter(x => !/favicon/.test(x)), [], 'sin errores de página');
      await page.context().close();
    }
    // 2 b · Lo que el aparato sostiene: el escalón se aprende al cerrar la toma y vale desde la siguiente.
    if (toca('sostiene')) {
      const { page, errors } = await openFlip(browser, { todoCargado: true, sceneCamera: { scene: 'roomLit', w: 720, h: 1280, fps: 30, obedece: { w: 1920, h: 1080 } } });
      const e = await page.evaluate(() => {
        localStorage.removeItem('flip.toma.escalon');
        const s = (cuadros, faltaron, fps = 30) => ({ fps, cuadros, faltaron }), F = FLIP_ESCALON, o = { fabrica: ['CLON', 'FILM', 'COMIC', 'CHISPA'].map(f => F.de(f)) };
        o.limpia = F.aprende('CLON', s(300, 0)); o.corta = F.aprende('CLON', s(40, 40)); o.oculta = F.aprende('CLON', s(150, 150), true);
        o.tiron = F.aprende('CLON', s(285, 15)); o.calma = F.aprende('CLON', s(300, 0)); o.otro = F.aprende('CLON', s(285, 15)); o.quieto = F.de('CLON');
        o.seguido = F.aprende('CLON', s(285, 15)); o.clon = F.de('CLON');
        o.film = [F.aprende('FILM', s(180, 60, 24)), F.de('FILM'), F.aprende('FILM', s(180, 60, 24)), F.de('FILM')];
        localStorage.removeItem('flip.toma.escalon');
        return o;
      });
      assert.deepEqual(e, { fabrica: [0, 0, 2, 1], limpia: false, corta: false, oculta: false, tiron: false, calma: false, otro: false, quieto: 0, seguido: true, clon: 1, film: [true, 1, false, 1] }, 'el escalón baja con pérdidas de verdad, no con un tirón suelto');
      const abre = await page.evaluate(async () => { const S = window.__flipSceneCameraState, a = S.opens; applyCamAspect(1, 1); await new Promise(r => setTimeout(r, 700)); applyCamAspect(9, 16); await new Promise(r => setTimeout(r, 700)); return S.opens - a; });
      assert.equal(abre, 0, 'cambiar de formato no reabre la cámara (en Android, dos a la vez la dejan en 960 × 1280)');
      const t = { id: 'sostiene-chispa', fam: 'CHISPA', variant: '', s: 3, fps: 30 };
      await camara(page, t);
      const r = await toma(page, t), v = probe(['-select_streams', 'v', '-show_entries', 'stream=width,height', r.file]).streams[0];
      await camara(page, { fam: 'FILM', variant: 'RETRATO400' });       // (pide 1920 × 1080 a 24)
      const n = await page.evaluate(() => (window.__flipSceneCameraState.medidas || []).length);
      assert.deepEqual([v.width, v.height], [720, 1280], 'en Android, CHISPA graba a 720 entera');
      assert.ok(n >= 1 && n <= 4, 'a la cámara se le pide cada cambio una vez, no en bucle: ' + n);
      step('lo que el aparato sostiene', { ...e, medida: [v.width, v.height], ordenes: n });
      assert.deepEqual(errors.filter(x => !/favicon/.test(x)), [], 'sin errores de página');
      await page.context().close();
    }
    // 3 · Una cámara que obedece lo que se le pide (hasta 1920 × 1080) y una claqueta: fuente, paso y sonido.
    if (toca('rodaje')) {
      const { page, errors } = await openFlip(browser, { todoCargado: true, sceneCamera: { scene: 'roomLit', w: 720, h: 1280, fps: 30, obedece: { w: 1920, h: 1080 }, options: { hand: false, noise: false } },
        setupContext: async ctx => { await ctx.addInitScript(claqueta.extras); } });
      await page.addScriptTag({ path: path.join(__dirname, 'lib', 'clon-estilos.js') });
      for (const t of [{ id: 'fuente-clon', fam: 'CLON', look: 'pelicula', s: 6, fps: 30, audio: true }, { id: 'fuente-film', fam: 'FILM', variant: 'RETRATO400', s: 6, fps: 24, audio: true }]) {
        await camara(page, t);
        const mira = page.waitForFunction(() => { if (!(recorder && recorder.state === 'recording')) return false; const c = liveCamFrame(1e9); return { fuente: [c.srcW, c.srcH], fps: vid.srcObject.getVideoTracks()[0].getSettings().frameRate }; }, null, { timeout: 30000 }).then(h => h.jsonValue());
        const r = await toma(page, t), en = await mira, m = mide(r.file, t.fps), s = claqueta.lee(r.file);
        const e = { carga: carga(), ...en, calcados: r.ficha.calcados, cuadros: r.ficha.cuadros, sonido: s, cebado: r.ficha.archivo.cebado };
        res[t.id] = { ...e, archivo: m };
        cadencia(t.id, m, t, r.ficha);
        assert.ok(Math.min(...en.fuente) >= 1000, t.id + ': la cámara entrega 1080 líneas a la toma: ' + en.fuente);
        if (t.fps === 24) assert.ok(Math.round(en.fps) === 24, t.id + ': a la cámara se le piden 24: ' + en.fps);
        assert.ok(r.ficha.calcados <= 0.12 * r.ficha.cuadros, t.id + ': casi ningún cuadro repite la imagen de la cámara: ' + r.ficha.calcados + ' de ' + r.ficha.cuadros);
        assert.equal(s.hz, 48000, t.id + ': sonido a 48 kHz');
        assert.ok(r.ficha.archivo.cebado > 0, t.id + ': el arranque mudo del AAC va declarado');
        assert.ok(Math.abs(s.desfase) <= 45 && Math.abs(s.deriva) <= 45, t.id + ': imagen y sonido juntos, al principio y al final: ' + JSON.stringify(s));
        assert.ok(Math.abs(s.video - s.sonido) < 0.35, t.id + ': imagen y sonido duran lo mismo: ' + JSON.stringify(s));
        step(t.id, e);
      }
      // Tomas largas: el tope es de tamaño, y si lo recibido ya no se puede leer, se cierra con lo bueno.
      const larga = await page.evaluate(async () => {
        const real = _stopRecorderSafely, paradas = []; window._stopRecorderSafely = _stopRecorderSafely = r => { paradas.push(r.id); r.state = 'inactive'; };
        const trozo = (size, malo) => ({ size, slice: () => ({ arrayBuffer: () => (malo ? Promise.reject(new Error('sin espacio')) : Promise.resolve(new ArrayBuffer(1))) }) });
        const nuevo = id => ({ id, state: 'recording' }), espera = () => new Promise(r => setTimeout(r, 60));
        const o = {};
        try {
          o.normal = _flipVigilaToma(nuevo('normal'), [trozo(3e6)], 600, null);
          o.casi = _flipVigilaToma(nuevo('casi'), [trozo(FLIP_TOMA_MAX - 10e6)], 361, null);
          _flipVigilaToma(nuevo('tamano'), [trozo(FLIP_TOMA_MAX + 1)], 361, null);
          _flipVigilaToma(nuevo('pixel'), [trozo(1e6)], 10, 10);
          const l = [trozo(1e6), trozo(1e6), trozo(1e6, true), trozo(1e6, true)]; _flipVigilaToma(nuevo('disco'), l, 5, null); await espera(); l.push(trozo(1)); o.buenos = l.length;
        } finally { window._stopRecorderSafely = _stopRecorderSafely = real; }
        return { ...o, paradas };
      });
      assert.deepEqual(larga, { normal: false, casi: true, buenos: 2, paradas: ['tamano', 'pixel', 'disco'] }, 'tope por tamaño y por disco');
      step('toma larga: sigue a los 10 minutos, avisa cerca del tope, y sin espacio guarda lo bueno', larga);
      // Cámara fija: con una pista que obedece, con una que cambia la luz al fijarla y con la opción apagada.
      const fija = await page.evaluate(async () => {
        const track = vid.srcObject.getVideoTracks()[0], real = { c: track.getCapabilities, s: track.getSettings, a: track.applyConstraints }, luz = _flipFija.luz, o = {};
        let modos, nivel, miente;
        track.getCapabilities = () => ({ exposureMode: ['continuous', 'manual'], exposureTime: { min: 1, max: 1000 }, iso: { min: 50, max: 3200 }, whiteBalanceMode: ['continuous', 'manual'], colorTemperature: { min: 2000, max: 8000 } });
        track.getSettings = () => ({ ...modos, exposureTime: 80, iso: 200, colorTemperature: 4300 });
        track.applyConstraints = async c => { for (const a of c.advanced || []) for (const k of ['exposureMode', 'whiteBalanceMode']) if (a[k]) modos[k] = a[k]; if (miente && modos.exposureMode === 'manual') nivel = 60; };
        _flipFija.luz = () => nivel;
        const uno = async (pref, m) => { modos = { exposureMode: 'continuous', whiteBalanceMode: 'continuous' }; nivel = 100; miente = m; localStorage.setItem('flip.toma.fija', pref); await _flipFija.fija(); const en = { ...modos, ultima: _flipFija.ultima }; await _flipFija.suelta(); return { en, luego: { ...modos } }; };
        try { o.apagada = await uno('no', false); o.obedece = await uno('si', false); o.miente = await uno('si', true); o.trasMentir = localStorage.getItem('flip.toma.fija');
          track.getSettings = () => ({ ...modos, exposureTime: 80, iso: 200, colorTemperature: 0 }); o.sinDato = await uno('si', false); }
        finally { localStorage.removeItem('flip.toma.fija'); track.getCapabilities = real.c; track.getSettings = real.s; track.applyConstraints = real.a; _flipFija.luz = luz; }
        return o;
      });
      const auto = { exposureMode: 'continuous', whiteBalanceMode: 'continuous' };
      assert.deepEqual(fija.apagada.en, { ...auto, ultima: null }, 'apagada de fábrica: no manda nada');
      assert.deepEqual([fija.obedece.en.exposureMode, fija.obedece.en.whiteBalanceMode, fija.obedece.luego], ['manual', 'manual', auto], 'fija durante la toma y suelta al cerrar');
      assert.deepEqual([fija.miente.en.exposureMode, fija.miente.en.ultima.motivo], ['continuous', 'cambió la luz'], 'si la luz cambia al fijar, vuelve a automático');
      assert.equal(fija.trasMentir, 'no', 'un aparato que cambia la luz al fijarla no se vuelve a intentar');
      assert.deepEqual([fija.sinDato.en.exposureMode, fija.sinDato.en.whiteBalanceMode], ['manual', 'continuous'], 'un valor fuera de rango (0 K) no se manda');
      step('cámara fija: apagada de fábrica; fija, comprueba y suelta', { obedece: fija.obedece.en.ultima, miente: fija.miente.en.ultima });
      // STAGE: el mismo reloj de cuadros que las cámaras.
      await page.evaluate(() => switchTab('stage'));
      await page.waitForFunction(() => window.flipStage && flipStage.status().hasA, null, { timeout: 20000 });
      await page.waitForTimeout(1000);
      await page.evaluate(() => document.getElementById('rigRec').click());
      await page.waitForTimeout(4000);
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.evaluate(() => document.getElementById('rigRec').click())]);
      const file = path.join(out, 'stage.mp4'); await dl.saveAs(file);
      const m = mide(file, 30), ficha = await page.evaluate(() => JSON.parse(JSON.stringify(flipUltimaToma)));
      const claro = grises(file, 64, 64).slice(2).map(f => f.reduce((a, b) => a + b, 0) / f.length);
      res.stage = { archivo: m, ficha };
      cadencia('stage', m, { fps: 30 }, ficha);
      assert.equal(m.perfil, 'High', 'STAGE: perfil alto'); assert.equal(ficha.entrega, 'requestFrame', 'STAGE: cada cuadro se entrega a mano');
      assert.ok(Math.max(...claro) > 2, 'STAGE: la toma trae imagen, no cuadros negros');
      step('STAGE', { archivo: m, faltaron: ficha.faltaron });
      // MOVIMIENTO: exporta en perfil alto.
      const mov = await page.evaluate(async () => {
        await _flipEnsure(['movimiento.js']);
        const blob = await flipMovimiento.exporta((ctx, t, md) => { const w = ctx.canvas.width, h = ctx.canvas.height; ctx.fillStyle = 'hsl(' + t * 360 + ' 60% 50%)'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#fff'; ctx.fillRect(w * t, h / 3, w / 8, h / 8); }, { tipo: 'video', ancho: 720, alto: 1280, cps: 30, duracion: 2 });
        const u = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return { tipo: blob.type, b64: btoa(s) };
      });
      const movFile = path.join(out, 'movimiento.mp4'); fs.writeFileSync(movFile, Buffer.from(mov.b64, 'base64'));
      const mm = mide(movFile, 30); res.movimiento = mm;
      assert.equal(mm.perfil, 'High', 'MOVIMIENTO: perfil alto'); assert.equal(mm.b, 0, 'MOVIMIENTO: sin cuadros B');
      step('MOVIMIENTO', mm);
      assert.deepEqual(errors.filter(x => !/favicon/.test(x)), [], 'sin errores de página');
      await page.context().close();
    }
    fs.writeFileSync(path.join(out, 'video-pro.json'), JSON.stringify(res, null, 1));
    console.log('VIDEO-PRO PASS · ' + out);
  } finally { await browser.close(); }
})().catch(error => { console.error('VIDEO-PRO FAIL\n', error); process.exit(1); });
