'use strict';

// Sin navegador. Los bloques privados se evalúan sin iniciar la aplicación.
// Las líneas son las de la edición auditada. Fallar si cambia el ancla.
require('../../tests/lib/temporales.cjs');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function extraer(archivo, tramos, nombres, entorno = {}) {
  const texto = fs.readFileSync(path.join(__dirname, '../../docs', archivo + '.js'), 'utf8').split('\n');
  const bloques = tramos.map(([a, b, ancla]) => {
    if (!texto[a - 1]?.includes(ancla)) throw Error(archivo + ':' + a + ' cambió. Revisar el tramo.');
    return texto.slice(a - 1, b).join('\n');
  });
  return vm.runInNewContext("'use strict';\n" + bloques.join('\n') + '\n({' + nombres + '})',
    entorno, {filename: archivo + '-banco.js'});
}

const fmt = x => Number(x.toPrecision(9));
function mide(id, esperado, valor, criterio = '') {
  if (![valor, esperado].every(Number.isFinite)) throw Error('Dato no finito en ' + id);
  console.log([id, criterio + fmt(esperado), fmt(valor), fmt(valor - esperado)].join('\t'));
}

function azar(semilla) {
  return () => ((semilla = (Math.imul(semilla, 1664525) + 1013904223) >>> 0) + .5) / 4294967296;
}

if (require.main !== module) console.log('Caso\tPredicción\tMedida\tDiferencia');
module.exports = { extraer, mide, fmt, azar };
