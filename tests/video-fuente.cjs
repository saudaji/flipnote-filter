// La fuente del video de FILM y CLON en Android: durante la toma el cuadro del sensor llega ENTERO (720 líneas de una
// cámara de 720, no 360 estiradas), con el mismo color que la conversión de siempre, y al terminar vuelve la copia chica.
//   FLIP_URL=http://127.0.0.1:8802 node tests/video-fuente.cjs
'use strict';
const assert = require('node:assert/strict');
const { launch, openFlip } = require('./lib/harness.cjs');
const step = (name, d) => console.log('✓ ' + name + (d ? ' · ' + JSON.stringify(d) : ''));
(async () => {
  const browser = await launch();
  try {
    const { page, errors } = await openFlip(browser, { sceneCamera: { scene: 'roomLit', w: 1280, h: 720, fps: 30 } });
    // 1 · El color: cada formato nativo, convertido por la gráfica y por el procesador (referencia: la cuenta exacta).
    const color = await page.evaluate(async () => {
      const w = 1280, h = 720, res = {};
      const Y = (x, y) => 16 + ((x * 3 + y * 2 + ((x >> 1) ^ (y >> 1)) * 5) % 220), U = (x, y) => 40 + (x * 2 + y) % 170, V = (x, y) => 40 + (x + y * 2) % 170;
      const arma = f => { const cw = w / 2, ch = h / 2, n = w * h;
        if (f === 'BGRX' || f === 'RGBX') { const d = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { d[i * 4] = i * 7 % 256; d[i * 4 + 1] = (i >> 5) % 256; d[i * 4 + 2] = (i >> 9) % 256; d[i * 4 + 3] = 255; } return d; }
        const d = new Uint8Array(n * 1.5); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d[y * w + x] = Y(x, y);
        for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const i = y * cw + x, u = U(x >> 4, y >> 4), v = V(x >> 4, y >> 4); if (f === 'NV12') { d[n + i * 2] = u; d[n + i * 2 + 1] = v; } else { d[n + i] = u; d[n + n / 4 + i] = v; } } return d; };
      for (const format of ['I420', 'NV12', 'BGRX', 'RGBX']) for (const [matrix, fullRange] of format[0] === 'I' || format[0] === 'N' ? [['smpte170m', false], ['bt709', false], ['bt709', true]] : [['rgb', true]]) {
        const data = arma(format), mk = () => new VideoFrame(data, { format, codedWidth: w, codedHeight: h, timestamp: 0, colorSpace: { matrix, fullRange, primaries: 'bt709', transfer: 'bt709' } });
        const a = mk(), fina = await flipSensor.convertFrame(a, null, true); a.close();
        if (fina.failed || !fina.info.fino) { res[format + matrix + fullRange] = { fallo: fina.why || 'no fue la gráfica' }; continue; }
        const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(fina.canvas, 0, 0); const p = x.getImageData(0, 0, w, h).data;
        const k = flipSensor.coefficients(fina.info.matrix, fina.info.fullRange), cl = v => Math.max(0, Math.min(255, v));
        let peor = 0, suma = 0, n = 0;
        for (let y = 8; y < h - 8; y += 3) for (let xx = 8; xx < w - 8; xx += 3) {
          if ((xx >> 1) % 16 < 2 || (xx >> 1) % 16 > 13 || (y >> 1) % 16 < 2 || (y >> 1) % 16 > 13) continue;             // (lejos del cambio de color: ahí el croma se interpola a propósito)
          const i = y * w + xx; let q;
          if (format === 'BGRX') q = [data[i * 4 + 2], data[i * 4 + 1], data[i * 4]]; else if (format === 'RGBX') q = [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]];
          else { const l = (Y(xx, y) - k.offset * 255) * k.scale, u = U(xx >> 5, y >> 5) - 128, v = V(xx >> 5, y >> 5) - 128; q = [cl(l + k.rv * v), cl(l + k.gu * u + k.gv * v), cl(l + k.bu * u)]; }
          for (let ch = 0; ch < 3; ch++) { const d = Math.abs(p[i * 4 + ch] - q[ch]); suma += d; n++; if (d > peor) peor = d; }
        }
        res[format + '·' + matrix + '·' + (fullRange ? 'completo' : 'limitado')] = { medida: [fina.width, fina.height], peor: +peor.toFixed(2), media: +(suma / n).toFixed(3) };
      }
      return res;
    });
    console.log(JSON.stringify(color));
    for (const [k, r] of Object.entries(color)) { assert.ok(!r.fallo, k + ': ' + r.fallo); assert.deepEqual(r.medida, [1280, 720], k); assert.ok(r.peor <= 1.6, k + ': color ' + r.peor); }
    step('el cuadro entero sale con el color de la conversión de siempre en cada formato', { formatos: Object.keys(color).length });
    // 2 · La toma de verdad: entera mientras graba y chica al terminar.
    for (const [fam, entera] of [['FILM', true], ['CLON', true], ['DSI', false]]) {
      await page.evaluate(async f => { await _flipEnsure(_flipCameraAssets[f]); _setCamFamily(f); _applyCamState(); camMode = 'video'; }, fam);
      await page.waitForTimeout(700);
      const antes = await page.evaluate(() => flipSensor.status(vid).info?.reduced);
      const bajada = page.waitForEvent('download', { timeout: 60000 });
      await page.evaluate(() => btnCap.click());
      await page.waitForFunction(() => recorder && recorder.state === 'recording', null, { timeout: 20000 });
      await page.waitForTimeout(1200);
      const durante = await page.evaluate(() => { const c = liveCamFrame(1e9); return { fuente: [c.srcW, c.srcH], fino: !!flipSensor.status(vid).info?.fino }; });
      await page.evaluate(() => btnCap.click()); await bajada;
      await page.waitForFunction(() => !flipSensor.status(vid).info?.fino, null, { timeout: 8000 });
      const despues = await page.evaluate(() => flipSensor.status(vid).info.reduced);
      assert.equal(durante.fino, entera, fam + ': ' + JSON.stringify(durante)); assert.deepEqual(durante.fuente, entera ? [1280, 720] : [640, 360], fam); assert.deepEqual(despues, antes, fam + ' vuelve a la copia chica');
      step(fam + ' graba con ' + durante.fuente.join('×') + ' y vuelve a ' + despues.join('×'));
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
