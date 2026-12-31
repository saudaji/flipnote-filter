// Corre todas las regresiones de FLIP contra FLIP_URL y resume el resultado.
//   node .claude/serve.js 8760 &     (o cualquier servidor estático de docs/)
//   FLIP_URL=http://127.0.0.1:8760 node tests/run-all.cjs
'use strict';
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const TESTS = [
  ['sono-estante.cjs'], ['sono-transporte.cjs'], ['sono-casete.cjs'], ['sono-aparatos.cjs'], ['sono-tocadiscos.cjs'], ['sono-computadora.cjs'], ['sono-muesca.cjs'], ['sono-estereo.cjs'], ['sono-mano.cjs'], ['sono-pieles.cjs'], ['sono-mesa.cjs'], ['sono-bloqueo.cjs'], ['sono-entrada.cjs'], ['sono-mods.cjs'],
  ['alpha-smoke.cjs'], ['espejo.cjs'], ['foto.cjs'], ['foto-lienzos.cjs'], ['foto-lectura-ruidosa.cjs'], ['carrete.cjs'], ['pase.cjs'], ['piel.cjs'], ['matriz.cjs'], ['tesela.cjs'], ['chispa.cjs'], ['brasa.cjs'], ['cuarto.cjs'], ['gusano.cjs'], ['espectro.cjs'], ['glitch-nuevos.cjs'], ['stage-nuevos.cjs'], ['optical-cameras.cjs'], ['night-vision.cjs'], ['vector-beam.cjs'],
  ['material-audit.cjs', '--strict'], ['alpha-flows.cjs'], ['alpha-media.cjs'], ['rendimiento.cjs'], ['alpha-performance.cjs', '--seconds', '3', '--soak', '24'],
  ['portal.cjs'], ['feel.cjs'], ['console.cjs'], ['rueda.cjs'], ['parametros-censo.cjs'], ['stage.cjs'], ['vfd-crt.cjs'], ['boot-guard.cjs'], ['webkit-smoke.cjs'],
  ['video-file.cjs'], ['penumbra.cjs'], ['object.cjs'], ['pace.cjs'], ['rest.cjs'], ['dither.cjs'], ['brand.cjs'], ['landing.cjs'], ['grain.cjs'], ['entry.cjs'], ['entrada.cjs'], ['recorrido.cjs'], ['casa-nueva.cjs'], ['puertas-afuera.cjs'], ['contador.cjs'], ['telemetria.cjs'], ['distancias.cjs'], ['mudanza.cjs'], ['modes.cjs'],
  ['auto03.cjs'], ['mandos-camara.cjs'], ['stamp.cjs'], ['ascii.cjs'], ['estudio.cjs'], ['flow.cjs'], ['caskia.cjs'], ['sono.cjs'], ['vfd.cjs'], ['referencias.cjs'], ['trazo.cjs'], ['tejido.cjs'], ['pixelart.cjs'], ['etiqueta.cjs'], ['texturas.cjs'], ['escaner.cjs'], ['escaner-estudio.cjs'], ['laboratorio.cjs'], ['estudio-tacto.cjs'], ['gestos.cjs'], ['encimados.cjs'], ['textos.cjs'], ['bitacora.cjs'], ['skin.cjs'], ['mascot.cjs'], ['listen.cjs'], ['neon.cjs'], ['reaccion.cjs'], ['clon.cjs'], ['film.cjs'], ['film-calibra.cjs'], ['film-cabezal.cjs'], ['film-lut.cjs'], ['film-archivos.cjs'], ['film-optica.cjs'], ['film-acutancia.cjs'], ['film-grano.cjs'], ['comic.cjs'], ['comic-camara.cjs'], ['film-cuerpo.cjs'], ['captura.cjs'], ['obturador.cjs'], ['cuerpo-manual.cjs'], ['clon-film.cjs'], ['clon-softdetail.cjs'], ['clon-fase81.cjs'], ['papel.cjs'], ['ios.cjs'], ['consola.cjs'], ['live.cjs'], ['sync.cjs'], ['press.cjs'],
  ['formatos.cjs'], ['render-archivo.cjs'], ['film-polvo.cjs'], ['friccion.cjs'], ['nada-se-pierde.cjs'], ['remates.cjs'], ['tira-camaras.cjs'], ['favoritos-custom.cjs'], ['guia.cjs'], ['guia-offline.cjs'], ['medir-guia.cjs'], ['primera-vez.cjs'], ['sesion.cjs'], ['dreamcam.cjs'], ['estudio-carteles.cjs'], ['foto-rescate.cjs'], ['foto-memoria.cjs'], ['foto-reintento.cjs'], ['version-entra.cjs'], ['efectos.cjs'], ['tipos.cjs'], ['movimiento.cjs'], ['graficos.cjs'], ['estudio2.cjs'], ['identidad-capa.cjs'], ['identidad-libre.cjs'], ['pincel.cjs'], ['bandeja.cjs'], ['estampilla-capa.cjs'], ['estudio-uno.cjs'], ['capas-mudanza.cjs'], ['estudio-entrada.cjs'], ['estudio-video.cjs'], ['estudio-filtros.cjs'], ['estudio-mesa.cjs'], ['estudio-capas.cjs'],
];
let failed = 0;
for (const [file, ...args] of TESTS) {
  const began = Date.now();
  const run = spawnSync(process.execPath, [path.join(__dirname, file), ...args], { encoding: 'utf8', env: process.env });
  const ok = run.status === 0;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${file.padEnd(24)} ${((Date.now() - began) / 1000).toFixed(0).padStart(4)} s`);
  if (!ok) console.log((run.stdout + run.stderr).split('\n').slice(-12).join('\n'));
}
console.log(failed ? failed + ' prueba(s) fallan' : 'Todas las pruebas pasan');
process.exitCode = failed ? 1 : 0;
