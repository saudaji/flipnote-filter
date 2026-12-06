// ACUTANCIA, por etapas y con el revelado de la app. Opcional: --pares CARPETA y --medir.
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { launch, openFlip, saveDataUrl, ENGINE } = require('./lib/harness.cjs');

function measure() {
  const stock = 'BNORTO80', w = 2048, h = 64, mid = w / 2;
  const src = document.createElement('canvas');
  src.width = w;
  src.height = h;
  const ctx = src.getContext('2d', { willReadFrequently: true });
  const gray = n => 'rgb(' + [n, n, n].join(',') + ')';
  const fill = (x, y, ww, hh, n) => { ctx.fillStyle = gray(n); ctx.fillRect(x, y, ww, hh); };
  function read(options) {
    const canvas = flipFilm.develop(src, { stock, format: 3, grain: false, ...options });
    if (!canvas) throw Error('No hay revelado FILM');
    const im = flipFilm.read();
    const row = Array.from({ length: w }, (_, x) => {
      let sum = 0;
      for (let y = 26; y < 38; y++) sum += im.data[(y * w + x) * 4];
      return sum / 12;
    });
    return { row, data: im.data };
  }
  const maxDifference = (a, b) => a.reduce((n, v, i) => Math.max(n, Math.abs(v - b[i])), 0);
  const contrast = a => Math.max(...a) - Math.min(...a);
  fill(0, 0, mid, h, 96);
  fill(mid, 0, mid, h, 176);
  const clean = read({ mode: 2 }).row, treated = read({ mode: 2, acutancia: 10 }).row;
  fill(mid - 1, 0, 1, h, 75);
  fill(mid, 0, 1, h, 196);
  const sensor = flipFilmAcutancia.measure(ctx.getImageData(0, 0, w, h), [mid - 4, 6, 8, 52]);
  const sharp = read({ mode: 2 }).row, fixed = read({ mode: 2, acutancia: 10 }).row;
  fill(mid - 2, 0, 1, h, 83);
  fill(mid + 1, 0, 1, h, 186);
  const wideRinging = maxDifference(read({ mode: 2, acutancia: 10 }).row, clean);
  for (let x = 0; x < w; x++) fill(x, 0, 1, h, 128 + (x % 2 ? 3 : -3));
  const fine0 = read({ mode: 2 }).row.slice(mid - 32, mid + 32);
  const fine10 = read({ mode: 2, acutancia: 10 }).row.slice(mid - 32, mid + 32);
  fill(0, 0, mid, h, 96);
  fill(mid, 0, mid, h, 176);
  const { radiusUm } = flipFilmAcutancia;
  function edge(format, push) {
    const a = read({ mode: 1, format, push }).row, b = read({ mode: 1, format, push, acutancia: 10 }).row;
    const difference = b.map((v, i) => v - a[i]);
    const neighborhood = Math.ceil(radiusUm * w / (flipFilm.physics.FORMATS[format].mm * 1000));
    const edgeValues = difference.slice(mid - 24, mid + 24);
    const above = edgeValues.filter(d => Math.abs(d) >= 1).length;
    return { left: Math.min(...edgeValues.slice(0, 24)), right: Math.max(...edgeValues.slice(24)),
      width: above, radiusPx: radiusUm * w / (flipFilm.physics.FORMATS[format].mm * 1000),
      outside: Math.max(...edgeValues.filter((_, i) => Math.abs(i - 23.5) > neighborhood + 1).map(Math.abs)),
      normalized: edgeValues.reduce((n, d) => n + Math.abs(d), 0) / Math.abs(a[mid + 24] - a[mid - 24]) };
  }
  const small = edge(0, 0), large = edge(5, 0), pushed = edge(0, 2);
  fill(0, 0, w, h, 128);
  const flat0 = read({ mode: 1 }).data, flat10 = read({ mode: 1, acutancia: 10 }).data;
  function grainEnergy(level) {
    const base = read({ acutancia: level, format: 1 }).data;
    const grain = read({ acutancia: level, format: 1, grain: true }).data;
    let sum = 0;
    for (let i = 0; i < base.length; i += 4) sum += (grain[i] - base[i]) ** 2;
    return sum * 4 / base.length;
  }
  const e0 = grainEnergy(0), e10 = grainEnergy(10);
  return {
    clean: maxDifference(clean, treated), over: maxDifference(sharp, clean),
    residual: maxDifference(fixed, clean), wideRinging, texture: contrast(fine10) / contrast(fine0),
    sensor, small, large, pushed, flat: maxDifference(flat0, flat10), grain: e10 / e0,
  };
}

function stillLife() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 768;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const results = [];
  const draw = (color, x, y, w, h) => { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); };
  function render(name, stock, format, push, x, y) {
    const crop = document.createElement('canvas');
    crop.width = 448;
    crop.height = 320;
    for (const acutancia of [0, 5]) {
      const out = flipFilm.develop(canvas, { stock, format, grain: true, acutancia, push, seed: 7.31 });
      crop.getContext('2d').drawImage(out, x, y, crop.width, crop.height, 0, 0, crop.width, crop.height);
      results.push([name + '-' + acutancia + '.png', crop.toDataURL()]);
    }
  }
  draw('#302f31', 0, 0, 1024, 768);
  for (let x = 0; x < 1024; x += 4) draw(x % 8 ? '#3f3d40' : '#353338', x, 0, 1, 768);
  ctx.save();
  ctx.translate(577, 350);
  ctx.rotate(-.11);
  ctx.shadowBlur = 30;
  ctx.shadowOffsetY = 16;
  ctx.shadowColor = '#0c0c0caa';
  draw('#bd8666', -210, -155, 448, 316);
  ctx.shadowColor = '#0000';
  draw('#e7d8b5', -232, -175, 382, 284);
  for (let i = 0; i < 14; i++) draw(i % 2 ? '#746b5b' : '#514d49', -192, -128 + i * 15, 195 + i % 4 * 28, 2);
  draw('#5a704d', 30, 20, 108, 69);
  for (let i = 0; i < 7; i++) draw('#b5b99a', 38, 28 + i * 8, 88, 1);
  ctx.restore();
  render('papel-super16', 'RETRATO400', 1, 0, 315, 217);

  const backing = ctx.createLinearGradient(0, 0, 1024, 768);
  backing.addColorStop(0, '#4d5662');
  backing.addColorStop(1, '#242a34');
  draw(backing, 0, 0, 1024, 768);
  for (let y = 0; y < 768; y += 3) draw(y % 2 ? '#74747632' : '#0a0c132a', 0, y, 1024, 1);
  for (let x = 0; x < 1024; x += 3) draw(x % 2 ? '#74747622' : '#0a0c131f', x, 0, 1, 768);
  ctx.save();
  ctx.translate(480, 330);
  ctx.shadowColor = '#151a22';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetX = 17;
  ctx.beginPath(); ctx.ellipse(0, 30, 182, 111, -.34, 0, Math.PI * 2);
  ctx.fillStyle = '#202227'; ctx.fill();
  ctx.shadowColor = '#0000';
  const metal = ctx.createRadialGradient(-29, -60, 10, -10, 15, 166);
  metal.addColorStop(0, '#e6e1c9');
  metal.addColorStop(.84, '#a6a291');
  metal.addColorStop(1, '#595c61');
  ctx.beginPath(); ctx.ellipse(-9, 15, 170, 105, -.34, 0, Math.PI * 2);
  ctx.fillStyle = metal; ctx.fill();
  ctx.lineWidth = 2;
  for (let n = 0; n < 12; n++) {
    ctx.beginPath(); ctx.ellipse(-12, 9, 156 - 4 * n, 96 - 3 * n, -.34, .12, 4.8);
    ctx.strokeStyle = n % 2 ? '#2528314a' : '#deddd257'; ctx.stroke();
  }
  ctx.restore();
  render('metal-35mm', 'BNORTO80', 3, 1, 270, 201);
  return results;
}

async function benchmark(page, acutancia) {
  return page.evaluate(async level => {
    const src = document.createElement('canvas');
    src.width = 1024;
    src.height = 768;
    const x = src.getContext('2d');
    FlipScenes.draw(x, src.width, src.height, 'roomLit', 0);
    const stock = 'RETRATO400';
    await flipFilm.ready(stock);
    const how = { stock, live: true, acutancia: level, format: 3, grain: true };
    const frame = () => flipFilm.develop(src, how);
    const gl = frame().getContext('webgl2');
    const pixel = new Uint8Array(4);
    const flush = () => gl.readPixels(512, 384, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    for (let i = 0; i < 6; i++) { frame(); flush(); }
    const times = [];
    for (let i = 0; i < 24; i++) {
      const start = performance.now();
      frame();
      flush();
      times.push(performance.now() - start);
    }
    times.sort((a, b) => a - b);
    return { medianaMs: +((times[11] + times[12]) / 2).toFixed(2), p95Ms: +times[22].toFixed(2), n: times.length };
  }, acutancia);
}

(async () => {
  const browser = await launch();
  try {
    // Se llama directamente al revelador y se lee su salida.
    const { page, errors } = await openFlip(browser, { todoCargado: true, boot: false });
    const stats = await page.evaluate(measure);
    assert.ok(stats.over >= 2 && Math.max(stats.residual, stats.wideRinging) / stats.over < .2, JSON.stringify(stats));
    assert.ok(stats.clean < 1 && Math.abs(stats.texture - 1) <= .05, JSON.stringify(stats));
    assert.ok(stats.sensor?.fraction > .1);
    console.log('✓ sobrepaso: ' + stats.over + ' → ' + stats.residual + ' niveles · lóbulo de 2 px: residual ' + stats.wideRinging + ' · borde limpio: ' + stats.clean + ' · textura: ' + stats.texture);
    assert.ok(stats.small.left < -1 && stats.small.right > 1 && stats.small.outside <= 1, JSON.stringify(stats));
    assert.ok(stats.small.width > stats.large.width && stats.pushed.normalized > stats.small.normalized, JSON.stringify(stats));
    assert.ok(stats.flat === 0 && Math.abs(stats.grain - 1) <= .1, JSON.stringify(stats));
    console.log('✓ densidad, radio ' + stats.small.radiusPx.toFixed(2) + ' px en SÚPER 8 · ' + stats.large.radiusPx.toFixed(2) + ' px en 4 × 5 · empuje ' + stats.pushed.normalized.toFixed(2) + ' frente a ' + stats.small.normalized.toFixed(2) + ' · grano ×' + stats.grain);
    // Se llama directamente al revelador y se lee su salida.
    const fallback = await openFlip(browser, { todoCargado: true, boot: false });
    const backed = await fallback.page.evaluate(() => {
      const getExtension = WebGL2RenderingContext.prototype.getExtension;
      WebGL2RenderingContext.prototype.getExtension = function (name) {
        return /^EXT_color_buffer_(half_)?float$/.test(name) ? null : getExtension.call(this, name);
      };
      const src = document.createElement('canvas');
      src.width = 512;
      src.height = 128;
      const ctx = src.getContext('2d');
      ctx.fillStyle = '#606060'; ctx.fillRect(0, 0, 256, 128);
      ctx.fillStyle = '#b0b0b0'; ctx.fillRect(256, 0, 256, 128);
      const read = acutancia => {
        flipFilm.develop(src, { stock: 'BNORTO80', format: 0, mode: 1, grain: false, acutancia });
        return flipFilm.read().data[(64 * 512 + 256) * 4];
      };
      return { zero: read(0), on: read(10), float: flipFilm.state().float };
    });
    assert.ok(!backed.float && backed.on > backed.zero, JSON.stringify(backed));
    assert.deepEqual(fallback.errors, []);
    await fallback.context.close();
    const pairs = process.argv.indexOf('--pares');
    if (pairs >= 0) {
      for (const [name, png] of await page.evaluate(stillLife)) saveDataUrl(path.join(process.argv[pairs + 1], name), png);
    }
    if (process.argv.includes('--medir')) {
      // Se llama directamente al revelador y se lee su salida.
      const base = process.env.FLIP_BASE_URL && await openFlip(browser, { todoCargado: true, boot: false, url: process.env.FLIP_BASE_URL });
      const before = base ? await benchmark(base.page, 0) : null;
      if (base) await base.context.close();
      console.log('1024×768 · ' + ENGINE + ' · ' + JSON.stringify({ before, zero: await benchmark(page, 0), five: await benchmark(page, 5) }));
    }
    assert.deepEqual(errors, []);
    console.log('FILM ACUTANCIA OK · ' + ENGINE);
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
