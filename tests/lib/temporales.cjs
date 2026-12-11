// Las pruebas piden su carpeta de trabajo con fs.mkdtempSync(os.tmpdir() + 'flip-…') y casi ninguna la
// borraba: cada batería dejaba más de cien carpetas (clips, fotos, descargas) en el temporal del sistema.
// Este módulo anota toda carpeta que nazca así bajo os.tmpdir() y la borra cuando el proceso de la prueba
// termina, pase o falle. Lo carga el arnés, así que basta con que la prueba use el arnés.
//
//   FLIP_TMP_CONSERVA=1   deja las carpetas donde están (para inspeccionar lo que escribió una prueba).
//
// Solo toca lo que este mismo proceso creó con mkdtempSync: una carpeta de salida pasada por argumento
// (render-archivo.cjs <carpeta>) no se anota y no se borra.
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const MARCA = Symbol.for('flip.pruebas.temporales');

if (!fs[MARCA]) {
  const creadas = new Set();
  const raiz = os.tmpdir() + path.sep;
  const original = fs.mkdtempSync;

  fs.mkdtempSync = function mkdtempSyncAnotado(prefijo, ...resto) {
    const carpeta = original.call(fs, prefijo, ...resto);
    if (typeof carpeta === 'string' && carpeta.startsWith(raiz)) creadas.add(carpeta);
    return carpeta;
  };

  const limpia = () => {
    if (process.env.FLIP_TMP_CONSERVA === '1') return;
    for (const carpeta of creadas) {
      try { fs.rmSync(carpeta, { recursive: true, force: true, maxRetries: 2 }); } catch {}
    }
    creadas.clear();
  };

  process.on('exit', limpia);
  // Una prueba cortada desde fuera (Ctrl+C, el tope de tiempo de la batería) también limpia; la señal se
  // vuelve a lanzar para que el proceso termine como habría terminado sin este módulo.
  for (const senal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.once(senal, () => { limpia(); process.kill(process.pid, senal); });
  }

  fs[MARCA] = { creadas, limpia };
}

module.exports = fs[MARCA];
