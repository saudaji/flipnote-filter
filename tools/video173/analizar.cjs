// Auditoría de video v173: mide cada MP4 que dejó grabar.cjs con ffprobe/ffmpeg y escribe su ficha
// (JSON), el CSV de luma/croma por cuadro y una hoja de recortes al 100 %.
//   node tools/video173/analizar.cjs <carpeta-de-tomas> [filtro]
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const dir = path.resolve(process.argv[2] || '.');
const filtro = process.argv[3] || '';
const sh = (cmd, args, bin) => execFileSync(cmd, args, { maxBuffer: 1 << 30, encoding: bin ? 'buffer' : 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const probe = (args) => JSON.parse(sh('ffprobe', ['-v', 'error', ...args, '-of', 'json']));
const r = (v, d = 2) => Number.isFinite(v) ? +v.toFixed(d) : v;
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1) + 0.5))]; };
const mean = a => a.reduce((s, v) => s + v, 0) / Math.max(1, a.length);
const sd = a => { const m = mean(a); return Math.sqrt(mean(a.map(v => (v - m) ** 2))); };

// Lee cuadros como RGB de w × h (escalados por ffmpeg).
function rgbFrames(file, w, h, extra = []) {
  const buf = sh('ffmpeg', ['-v', 'error', '-i', file, ...extra, '-vf', `scale=${w}:${h}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], true);
  const n = Math.floor(buf.length / (w * h * 3)), out = [];
  for (let i = 0; i < n; i++) out.push(buf.subarray(i * w * h * 3, (i + 1) * w * h * 3));
  return out;
}
const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
function oklab(R, G, B) {
  const lr = lin(R), lg = lin(G), lb = lin(B);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb), m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb), s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function imgRgb(file, w, h) {
  const buf = sh('ffmpeg', ['-v', 'error', '-i', file, '-frames:v', '1', '-vf', `scale=${w}:${h}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], true);
  return buf.subarray(0, w * h * 3);
}
function compara(a, b, n) {
  let dE = 0; const ma = [0, 0, 0], mb = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const p = oklab(a[i * 3], a[i * 3 + 1], a[i * 3 + 2]), q = oklab(b[i * 3], b[i * 3 + 1], b[i * 3 + 2]);
    dE += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    for (let c = 0; c < 3; c++) { ma[c] += a[i * 3 + c] / n; mb[c] += b[i * 3 + c] / n; }
  }
  return { dEoklab: r(dE / n * 100, 2), mediaA: ma.map(v => r(v, 1)), mediaB: mb.map(v => r(v, 1)) };
}

function analiza(file) {
  const base = file.replace(/\.mp4$/, '');
  const meta = fs.existsSync(base + '.json') ? JSON.parse(fs.readFileSync(base + '.json', 'utf8')) : {};
  const info = probe(['-show_streams', '-show_format', file]);
  const v = info.streams.find(s => s.codec_type === 'video'), a = info.streams.find(s => s.codec_type === 'audio');
  const ficha = {
    archivo: path.basename(file), bytes: +info.format.size, duracion: +info.format.duration, bitrateTotal: +info.format.bit_rate,
    video: { codec: v.codec_name, perfil: v.profile, nivel: v.level, pix_fmt: v.pix_fmt, w: v.width, h: v.height, rango: v.color_range || 'AUSENTE', matriz: v.color_space || 'AUSENTE',
      transfer: v.color_transfer || 'AUSENTE', primarias: v.color_primaries || 'AUSENTE', r_frame_rate: v.r_frame_rate, avg_frame_rate: v.avg_frame_rate, bitrate: +v.bit_rate,
      cuadros: +v.nb_frames, inicio: +v.start_time, duracion: +v.duration, time_base: v.time_base, sar: v.sample_aspect_ratio, field_order: v.field_order },
    audio: a ? { codec: a.codec_name, perfil: a.profile, sr: +a.sample_rate, canales: a.channels, layout: a.channel_layout, bitrate: +a.bit_rate, inicio: +a.start_time, duracion: +a.duration } : null,
  };
  // ── Cadencia ──
  const fr = probe(['-select_streams', 'v', '-show_entries', 'frame=pts_time,key_frame,pict_type,pkt_size', file]).frames;
  const pts = fr.map(f => +f.pts_time);
  const dur = pts.slice(1).map((t, i) => (t - pts[i]) * 1000);
  const hist = {};
  for (const d of dur) { const k = Math.round(d); hist[k] = (hist[k] || 0) + 1; }
  const top = Object.entries(hist).sort((x, y) => y[1] - x[1]).slice(0, 8).map(([k, n]) => k + 'ms×' + n);
  const nominal = pct(dur, 0.5);
  const keys = fr.map((f, i) => (+f.key_frame ? i : -1)).filter(i => i >= 0);
  const gop = keys.slice(1).map((k, i) => k - keys[i]);
  const porSegundo = {};
  fr.forEach((f, i) => { const s = Math.floor(pts[i] - pts[0]); porSegundo[s] = (porSegundo[s] || 0) + (+f.pkt_size) * 8; });
  const bps = Object.values(porSegundo).slice(0, -1);
  ficha.cadencia = {
    cuadros: fr.length, fpsReal: r((fr.length - 1) / (pts[pts.length - 1] - pts[0]), 3), durMedianaMs: r(nominal, 2), durMediaMs: r(mean(dur), 2), jitterSdMs: r(sd(dur), 2),
    p01: r(pct(dur, 0.01), 2), p99: r(pct(dur, 0.99), 2), max: r(Math.max(...dur), 2), min: r(Math.min(...dur), 2),
    huecos: dur.filter(d => d > nominal * 1.5).length, histograma: top, vfr: v.r_frame_rate !== v.avg_frame_rate || sd(dur) > 0.5,
    clave: { n: keys.length, gopMedio: r(mean(gop), 1), gopMax: Math.max(0, ...gop), primeros: keys.slice(0, 6) },
    bitratePorSegundoMbps: bps.map(b => r(b / 1e6, 2)),
  };
  // ── Estabilidad: luma y croma medias por cuadro (signalstats) y diferencia con el cuadro anterior ──
  const ss = JSON.parse(sh('ffprobe', ['-v', 'error', '-f', 'lavfi', '-i', `movie=${file.replace(/([:,'\\])/g, '\\$1')},signalstats`, '-show_entries', 'frame=pts_time:frame_tags=lavfi.signalstats.YAVG,lavfi.signalstats.UAVG,lavfi.signalstats.VAVG,lavfi.signalstats.YLOW,lavfi.signalstats.YHIGH', '-of', 'json'])).frames
    .map(f => { const t = f.tags || {}, k = n => +t['lavfi.signalstats.' + n]; return [+f.pts_time, k('YAVG'), k('UAVG'), k('VAVG'), k('YLOW'), k('YHIGH')]; });
  const df = sh('ffprobe', ['-v', 'error', '-f', 'lavfi', '-i', `movie=${file.replace(/([:,'\\])/g, '\\$1')},tblend=all_mode=difference,signalstats`, '-show_entries', 'frame_tags=lavfi.signalstats.YAVG', '-of', 'csv=p=0']).trim().split('\n').map(Number);
  fs.writeFileSync(base + '-luma.csv', 'pts,yavg,uavg,vavg,ylow,yhigh,difAnterior\n' + ss.map((row, i) => [...row, i ? df[i - 1] : ''].join(',')).join('\n'));
  // (se descarta el primer segundo: arranque)
  const t0 = ss[0][0], cuerpo = ss.filter(row => row[0] - t0 >= 1);
  const Y = cuerpo.map(x => x[1]), U = cuerpo.map(x => x[2]), V = cuerpo.map(x => x[3]);
  const dY = Y.slice(1).map((y, i) => y - Y[i]);
  const difs = df.slice(Math.round(ficha.cadencia.fpsReal));
  ficha.estabilidad = {
    Ymedia: r(mean(Y), 2), Ysd: r(sd(Y), 3), Ypp: r(Math.max(...Y) - Math.min(...Y), 2), Usd: r(sd(U), 3), Vsd: r(sd(V), 3),
    dYabsMedia: r(mean(dY.map(Math.abs)), 3), dYp99: r(pct(dY.map(Math.abs), 0.99), 3), dYmax: r(Math.max(...dY.map(Math.abs)), 3),
    // cuadros que repiten al anterior (diferencia media < 0,15 de 255): congelados o grano quieto
    repetidos: difs.filter(d => d < 0.15).length, de: difs.length, difMedia: r(mean(difs), 3), difMediana: r(pct(difs, 0.5), 3),
  };
  // saltos: cambios de luma más grandes que 4 veces la mediana del cambio, y la distancia entre ellos
  const med = pct(dY.map(Math.abs), 0.5) || 0.01;
  const saltos = []; dY.forEach((d, i) => { if (Math.abs(d) > Math.max(0.25, 4 * med)) saltos.push(cuerpo[i + 1][0]); });
  const entre = saltos.slice(1).map((t, i) => r((t - saltos[i]) * 1000, 0));
  ficha.estabilidad.saltos = { n: saltos.length, umbral: r(Math.max(0.25, 4 * med), 3), entreMsMediana: entre.length ? pct(entre, 0.5) : null, entreMs: entre.slice(0, 30) };
  // ── Arranque y cierre ──
  ficha.arranque = { primerY: r(ss[0][1], 1), y5: ss.slice(0, 5).map(x => r(x[1], 1)), ultimosY: ss.slice(-4).map(x => r(x[1], 1)),
    negrosAlInicio: ss.slice(0, 30).filter(x => x[1] < 20).length };
  // ── Sonido: continuidad de paquetes ──
  if (a) {
    const ap = probe(['-select_streams', 'a', '-show_entries', 'packet=pts_time,duration_time', file]).packets.map(p => [+p.pts_time, +p.duration_time]);
    const gaps = ap.slice(1).map((p, i) => (p[0] - ap[i][0] - ap[i][1]) * 1000).filter(g => Math.abs(g) > 1);
    ficha.audio.paquetes = ap.length; ficha.audio.huecosMs = gaps.slice(0, 10).map(g => r(g, 1)); ficha.audio.nHuecos = gaps.length;
    ficha.audio.desfaseInicioMs = r((ficha.audio.inicio - ficha.video.inicio) * 1000, 1);
    ficha.audio.difDuracionMs = r((ficha.audio.duracion - ficha.video.duracion) * 1000, 1);
  }
  // ── Hoja de recortes al 100 % (un cuadro de la mitad): sombra, detalle, luces ──
  const mid = (ficha.duracion / 2).toFixed(2), W = ficha.video.w, H = ficha.video.h, c = Math.round(Math.min(W, H) / 4);
  const png = base + '-mitad.png';
  sh('ffmpeg', ['-v', 'error', '-y', '-ss', mid, '-i', file, '-frames:v', '1', png]);
  const zonas = [[0.05, 0.62], [0.45, 0.35], [0.15, 0.3], [0.6, 0.8]].map(([x, y]) => `crop=${c}:${c}:${Math.round((W - c) * x)}:${Math.round((H - c) * y)}`);
  sh('ffmpeg', ['-v', 'error', '-y', '-i', png, '-filter_complex', `[0]split=4[a][b][c][d];[a]${zonas[0]}[A];[b]${zonas[1]}[B];[c]${zonas[2]}[C];[d]${zonas[3]}[D];[A][B][C][D]hstack=4`, base + '-recortes100.png']);
  // resolución efectiva: el cuadro reducido a 360 de lado corto y ampliado de vuelta, ¿cuánto pierde?
  ficha.resolucionEfectiva = efectiva(png, W, H);
  // ── Visor ↔ video ↔ foto ──
  const visor = base + '-visor.png', fotoVisor = base + '-visor-foto.png', foto = base + '-foto.jpg';
  const cw = 45, ch = Math.round(45 * H / W) || 80;
  if (fs.existsSync(visor) && meta.visorMedioT) {
    const t = (meta.visorMedioT / 1000).toFixed(2);
    const fv = base + '-cuadro-visor.png';
    sh('ffmpeg', ['-v', 'error', '-y', '-ss', t, '-i', file, '-frames:v', '1', fv]);
    ficha.visorVsVideo = compara(imgRgb(visor, cw, ch), imgRgb(fv, cw, ch), cw * ch);
  }
  if (fs.existsSync(foto) && fs.existsSync(fotoVisor)) {
    ficha.visorVsFoto = compara(imgRgb(fotoVisor, cw, ch), imgRgb(foto, cw, ch), cw * ch);
    ficha.videoVsFoto = compara(imgRgb(png, cw, ch), imgRgb(foto, cw, ch), cw * ch);
    ficha.fotoMedidas = probe(['-show_streams', foto]).streams.map(s => [s.width, s.height])[0];
  }
  ficha.meta = { cargaAntes: meta.cargaAntes, cargaDespues: meta.cargaDespues, planeado: meta.planeado, grabador: meta.grabador, pared: meta.pared, look: meta.lookInfo,
    muestras: (meta.muestras || []).map(m => ({ t: m.t, carga: m.carga, clonMs: m.clon, film: m.film && { ms: r(m.film.ms, 1), scale: m.film.scale, tier: m.film.tier } })) };
  if (meta.clics) ficha.claqueta = claqueta(file, ss, meta);
  fs.writeFileSync(base + '-ficha.json', JSON.stringify(ficha, null, 1));
  return ficha;
}

// Resolución efectiva: PSNR entre el cuadro y su versión reducida a s de lado corto y ampliada de vuelta.
// Si a 360 apenas pierde (> 40 dB), el cuadro no lleva más detalle que uno de 360.
function efectiva(png, W, H) {
  const out = {}, corto = Math.min(W, H);
  for (const s of [270, 360, 540, 720]) if (s < corto) out[s] = null;
  // (ffmpeg escribe la PSNR en stderr)
  const { spawnSync } = require('node:child_process');
  for (const s of Object.keys(out)) {
    const k = s / corto, ws = Math.round(W * k / 2) * 2, hs = Math.round(H * k / 2) * 2;
    const p = spawnSync('ffmpeg', ['-v', 'info', '-i', png, '-i', png, '-filter_complex', `[1]scale=${ws}:${hs}:flags=area,scale=${W}:${H}:flags=bicubic[b];[0][b]psnr`, '-f', 'null', '-'], { encoding: 'utf8' });
    const m = /average:([\d.inf]+)/.exec(p.stderr);
    out[s] = m ? m[1] : null;
  }
  return out;
}

// Claqueta: inicio de cada destello en la imagen y de cada clic en el sonido, emparejados.
function claqueta(file, ss, meta) {
  const flashes = [];
  for (let i = 1; i < ss.length; i++) if (ss[i][1] - ss[i - 1][1] > 25) flashes.push(ss[i][0]);
  const sr = 48000;
  const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-map', '0:a', '-ac', '1', '-ar', String(sr), '-f', 's16le', '-'], { maxBuffer: 1 << 30 });
  const n = pcm.length >> 1, inicioA = (() => { const p = probe(['-select_streams', 'a', '-show_entries', 'stream=start_time', file]); return +p.streams[0].start_time || 0; })();
  const clics = []; let ultimo = -1;
  for (let i = 0; i < n; i++) { const v = Math.abs(pcm.readInt16LE(i * 2)); if (v > 6000 && (ultimo < 0 || i - ultimo > sr * 0.5)) { clics.push(inicioA + i / sr); ultimo = i; } else if (v > 6000) ultimo = i; }
  const pares = [];
  for (const f of flashes) { const c = clics.reduce((b, x) => (Math.abs(x - f) < Math.abs(b - f) ? x : b), Infinity); if (Math.abs(c - f) < 0.5) pares.push(r((f - c) * 1000, 1)); }
  return { destellos: flashes.length, clics: clics.length, imagenMenosSonidoMs: pares, mediana: pares.length ? pct(pares, 0.5) : null, primero: pares[0], ultimo: pares[pares.length - 1] };
}

const files = fs.readdirSync(dir).filter(f => /-r\d+\.mp4$/.test(f) && f.includes(filtro)).sort();
const resumen = [];
for (const f of files) {
  try {
    const x = analiza(path.join(dir, f));
    resumen.push(x);
    console.log(JSON.stringify({ archivo: x.archivo, v: [x.video.w, x.video.h, x.video.perfil, x.video.nivel, x.video.pix_fmt, x.video.rango, x.video.primarias, x.video.transfer, x.video.matriz], fps: [x.video.r_frame_rate, x.video.avg_frame_rate, x.cadencia.fpsReal],
      mbps: r(x.video.bitrate / 1e6, 2), jitter: [x.cadencia.durMedianaMs, x.cadencia.jitterSdMs, x.cadencia.p99, x.cadencia.max, x.cadencia.huecos], gop: x.cadencia.clave.gopMedio,
      est: [x.estabilidad.Ysd, x.estabilidad.dYp99, x.estabilidad.repetidos + '/' + x.estabilidad.de, x.estabilidad.saltos.n, x.estabilidad.saltos.entreMsMediana],
      audio: x.audio && [x.audio.codec, x.audio.sr, x.audio.canales, x.audio.bitrate, x.audio.desfaseInicioMs, x.audio.difDuracionMs, x.audio.nHuecos], ef: x.resolucionEfectiva,
      visorVideo: x.visorVsVideo && x.visorVsVideo.dEoklab, visorFoto: x.visorVsFoto && x.visorVsFoto.dEoklab, videoFoto: x.videoVsFoto && x.videoVsFoto.dEoklab, claq: x.claqueta && [x.claqueta.mediana, x.claqueta.primero, x.claqueta.ultimo, x.claqueta.destellos, x.claqueta.clics],
      carga: x.meta.cargaAntes }));
  } catch (e) { console.log('FALLA', f, String(e.message).slice(0, 400)); }
}
fs.writeFileSync(path.join(dir, 'resumen' + (filtro ? '-' + filtro : '') + '.json'), JSON.stringify(resumen, null, 1));
