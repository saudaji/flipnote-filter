// PCM propio. El reloj sigue corriendo durante los seis segundos centrales de silencio.
'use strict';
const { openFlip } = require('./harness.cjs');
function onda(hz = 330) {
  const tasa = 16000, n = tasa * 24;
  const b = Buffer.alloc(44 + 2 * n);
  b.write('RIFF'); b.writeUInt32LE(b.length - 8, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(tasa, 24); b.writeUInt32LE(2 * tasa, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36);
  b.writeUInt32LE(2 * n, 40);
  for (let i = 0; i < n; i++) {
    const t = i / tasa;
    if (t < 6 || t >= 12) b.writeInt16LE(Math.round(9600 * Math.sin(2 * Math.PI * hz * t)), 44 + 2 * i);
  }
  return { name: 'tono-' + hz + '.wav', mimeType: 'audio/wav', buffer: b };
}
async function entrar(page) {
  await page.locator('#shellModule').click();
  await page.locator('#launcherSono').click();
  await page.locator('#sonoPlayer[data-listo="si"]').waitFor({timeout: 15000});
}
async function abrir(browser, opciones = {}) {
  const sesion = await openFlip(browser, {
    sceneCamera: { scene: 'roomLit', w: 720, h: 1280, fps: 30 }, ...opciones
  });
  const { page } = sesion;
  await page.evaluate(() => {
    window.__cupo = 1024 ** 3;
    Object.defineProperty(navigator.storage, 'estimate', {
      configurable: true, value: async () => ({quota: window.__cupo, usage: 0})
    });
  });
  await entrar(page);
  return sesion;
}
async function elegir(page, archivos) {
  const [selector] = await Promise.all([
    page.waitForEvent('filechooser'), page.locator('#sonoArchivos').click()
  ]);
  await selector.setFiles(archivos);
  await page.locator('#sonoEstante').waitFor();
}
module.exports = { onda, entrar, abrir, elegir };
