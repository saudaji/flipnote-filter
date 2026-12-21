// El color del video: graba con el grabador de FLIP una carta de parches de sRGB conocido y dice qué etiquetas lleva el
// MP4 y cuánto se aparta cada parche al decodificarlo como manda la etiqueta (y con rango/matriz supuestos, si falta).
//   FLIP_URL=http://127.0.0.1:8802 node tools/motor/color-video.cjs [salida.mp4]
'use strict';
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { execFileSync } = require('node:child_process');
const { launch, openFlip } = require('../../tests/lib/harness.cjs');
const P = [[0, 0, 0], [16, 16, 16], [64, 64, 64], [118, 118, 118], [200, 200, 200], [240, 240, 240], [255, 255, 255], [255, 0, 0], [0, 255, 0], [0, 0, 255], [200, 60, 50], [230, 180, 150], [90, 140, 200], [60, 110, 50], [240, 200, 40], [120, 60, 140]];
(async () => {
  const out = process.argv[2] || path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'flip-color-')), 'carta.mp4');
  const browser = await launch();
  try {
    const { page } = await openFlip(browser, {});
    for (const webgl of [false, true]) {
      const r = await page.evaluate(async ({ P, webgl }) => {
        const W = 1080, H = 1920, c = document.createElement('canvas'); c.width = W; c.height = H;
        const carta = document.createElement('canvas'); carta.width = W; carta.height = H;
        const k = carta.getContext('2d'); P.forEach((p, i) => { k.fillStyle = `rgb(${p})`; k.fillRect(i % 4 * W / 4, (i >> 2) * H / 4, W / 4, H / 4); });
        const x = c.getContext('2d', { willReadFrequently: false, desynchronized: webgl });
        const pinta = () => x.drawImage(carta, 0, 0); pinta(); const t = setInterval(pinta, 33);
        const job = await _createFlipRecordingJob(c, 30, 12_000_000, {}), trozos = [];
        job.recorder.ondataavailable = e => e.data.size && trozos.push(e.data);
        const fin = new Promise(s => job.recorder.onstop = s);
        job.recorder.start(1000); await new Promise(s => setTimeout(s, 2500)); job.recorder.stop(); await fin; clearInterval(t); job.cleanup();
        let b = new Blob(trozos, { type: job.mime });
        if (window.flipMp4?.flatten && /mp4/.test(job.mime)) b = await flipMp4.flatten(b, { fps: job.steady || 0 });
        const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
        return { mime: job.mime, d: btoa(s) };
      }, { P, webgl });
      const f = webgl ? out.replace(/(\.\w+)$/, '-des$1') : out; fs.writeFileSync(f, Buffer.from(r.d, 'base64'));
      const v = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_streams', '-of', 'json', f])).streams[0];
      const tag = { rango: v.color_range, matriz: v.color_space, transfer: v.color_transfer, primarias: v.color_primaries, perfil: v.profile, w: v.width, h: v.height };
      const lee = vf => { const b = execFileSync('ffmpeg', ['-v', 'error', '-ss', '1', '-i', f, '-frames:v', '1', '-vf', vf + ',format=rgb24', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 28 });
        return P.map((p, i) => { const X = Math.round((i % 4 + .5) * v.width / 4), Y = Math.round(((i >> 2) + .5) * v.height / 4), o = (Y * v.width + X) * 3; return [b[o], b[o + 1], b[o + 2]]; }); };
      const mide = q => { const d = q.map((a, i) => Math.max(...a.map((z, c) => Math.abs(z - P[i][c])))); return { media: +(d.reduce((a, b) => a + b) / d.length).toFixed(1), peor: Math.max(...d), en: P[d.indexOf(Math.max(...d))].join() + '→' + q[d.indexOf(Math.max(...d))].join() }; };
      const res = { bytes: fs.statSync(f).size, mime: r.mime, ...tag };
      for (const [n, vf] of [['como dice la etiqueta', 'scale=flags=accurate_rnd+full_chroma_int'], ['bt709 limitado', 'scale=in_color_matrix=bt709:in_range=tv'], ['bt601 limitado', 'scale=in_color_matrix=smpte170m:in_range=tv'], ['bt709 completo', 'scale=in_color_matrix=bt709:in_range=pc']]) res[n] = mide(lee(vf));
      console.log((webgl ? 'desincronizado ' : 'lienzo 2D ') + JSON.stringify(res, null, 1));
    }
    console.log(out);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
