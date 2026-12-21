// Video para uso profesional (v173). Graba tomas cortas con la tubería real y mide el archivo que baja:
//   · grano: ningún cuadro repite el grano del anterior y ninguno el de otro de la toma (sin bucle), en
//     CLON (con un look de grano), FILM a color, AUTO 03 y VFD CRT (ruido por cuadro);
//   · cadencia: el archivo declara la de su cámara (30, 24 y 8 en DSi) y la sostiene (r_frame_rate =
//     avg_frame_rate, una sola duración, salvo huecos de verdad que el sellado cuenta);
//   · medida: CLON no se reexpone a media toma tras un escalón de luz (la luz de la toma queda plana);
//   · micrófono: pedido sin procesado de llamada (lo que diga getSettings de la pista);
//   · códec: H.264 de perfil alto, caudal pedido y un cuadro clave por segundo.
//   FLIP_URL=http://127.0.0.1:8793 node tests/video-pro.cjs [carpeta-de-salida]
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { launch, openFlip } = require('./lib/harness.cjs');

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
  const v = probe(['-select_streams', 'v', '-show_entries', 'stream=profile,level,r_frame_rate,avg_frame_rate,nb_frames,bit_rate,has_b_frames', file]).streams[0];
  const a = probe(['-select_streams', 'a', '-show_entries', 'stream=codec_name,channels,sample_rate', file]).streams[0] || null;
  const fr = probe(['-select_streams', 'v', '-show_entries', 'frame=pts_time,key_frame', file]).frames;
  const pts = fr.map(f => +f.pts_time), dur = pts.slice(1).map((t, i) => Math.round((t - pts[i]) * 1e5) / 100);
  const keys = fr.map((f, i) => (+f.key_frame ? i : -1)).filter(i => i >= 0), gop = keys.slice(1).map((k, i) => k - keys[i]);
  const distintas = [...new Set(dur)];
  return { perfil: v.profile, nivel: v.level, r: v.r_frame_rate, avg: v.avg_frame_rate, cuadros: fr.length, mbps: +(+v.bit_rate / 1e6).toFixed(1), b: +v.has_b_frames,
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

const TOMAS = [
  { id: 'clon-pelicula', fam: 'CLON', look: 'pelicula', s: 7.5, fps: 30, audio: true, grano: true, fino: true },
  { id: 'film-color', fam: 'FILM', variant: 'RETRATO400', s: 5, fps: 24, grano: true, fino: true },
  { id: 'dsi', fam: 'DSI', variant: 'STD', s: 4, fps: 8 },
  // (AUTO 03 DAY tiene un ruido de 0,4 niveles, que el códec no deja ver; NIGHT, el del sensor con su ganancia)
  { id: 'auto03-night', fam: 'AUTO03', variant: 'NIGHT', s: 4, fps: 30, grano: true, fino: true },
  { id: 'vfd-crt', fam: 'VFD', variant: 'CRT', s: 4, fps: 30, grano: true, fino: true },
];

(async () => {
  const browser = await launch();
  const carga = () => os.loadavg().map(v => +v.toFixed(2));
  const res = {};
  try {
    // 1 · Tomas sobre una escena quieta: lo único que puede cambiar de un cuadro a otro es el grano.
    {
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
        assert.equal(m.b, 0, t.id + ': sin cuadros B (el sellado necesita el orden de presentación)');
        if (t.fino) {
          const want = 40e6 * Math.max(0.85, Math.min(1.35, t.fps / 30));
          assert.ok(Math.abs(r.grabando.vbps - want) / want < 0.02, t.id + ': caudal pedido ~' + (want / 1e6).toFixed(1) + ' Mbps: ' + r.grabando.vbps);
        }
        if (g) {
          assert.ok(g.tipica > 0.3, t.id + ': hay grano que medir entre cuadros: ' + JSON.stringify(g));
          assert.equal(g.repetidos, 0, t.id + ': ningún cuadro repite el grano del anterior: ' + JSON.stringify(g));
          assert.ok(g.peorParRel > 0.5, t.id + ': ningún cuadro repite el grano de otro de la toma (sin bucle): ' + JSON.stringify(g));
        }
        if (t.audio) {
          assert.ok(m.audio && m.audio.codec === 'aac', t.id + ': con sonido AAC');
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
    {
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
    fs.writeFileSync(path.join(out, 'video-pro.json'), JSON.stringify(res, null, 1));
    console.log('VIDEO-PRO PASS · ' + out);
  } finally { await browser.close(); }
})().catch(error => { console.error('VIDEO-PRO FAIL\n', error); process.exit(1); });
