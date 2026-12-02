// Lo que la app pide fuera de su casa. La portada dice «Todo se procesa en tu dispositivo. Nada se sube», y la
// regla del proyecto es no depender de nadie: esta prueba cuenta cada dirección ajena escrita en docs/ y falla si
// aparece una nueva (o si desaparece una y no se actualizó la cuenta). También falla si vuelve un correo a lo
// publicado, y abre la cámara para comprobar qué se pide de verdad al arrancar.
//   FLIP_URL=http://127.0.0.1:<puerto> node tests/puertas-afuera.cjs
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launch, openFlip } = require('./lib/harness.cjs');

const step = (name, detail) => console.log('✓ ' + name + (detail ? ' · ' + JSON.stringify(detail) : ''));
const docs = path.join(__dirname, '..', 'docs');
// La casa (las dos direcciones de la app) y lo que no es una petición: espacios de nombres y ejemplos.
const PROPIAS = /^https?:\/\/(flipcam\.app|saudaji\.github\.io|localhost|127\.0\.0\.1|www\.w3\.org|example\.)/;
// Direcciones ajenas que hoy quedan, por archivo, y por qué. Cualquier otra es un fallo.
const CONOCIDAS = {
  'index.html': [3, 'tipografías pedidas a un servicio externo al abrir (pendiente: traerlas a casa)'],
  'consola.js': [3, 'rastreo de rostro de VIRTUAL: librería, su motor y el modelo, la primera vez que se usa'],
  'silhouette.js': [4, 'silueta de persona: librería, su motor y dos modelos, la primera vez que se usa'],
  'portal.js': [3, 'rastreo de manos de PORTAL: librería, su motor y el modelo, la primera vez que se usa'],
  'referencias.js': [1, 'enlace que la persona toca para buscar referencias: no es una petición de la app'],
  'pretext.js': [1, 'comentario de cabecera de la copia que viaja con la app'],
};

function archivos(dir, lista = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) archivos(p, lista);
    else if (/\.(js|html|css|json|webmanifest)$/.test(e.name)) lista.push(p);
  }
  return lista;
}

async function main() {
  // 1 · Lo escrito: direcciones ajenas por archivo.
  const vistas = {};
  let correos = [];
  for (const file of archivos(docs)) {
    const rel = path.relative(docs, file), text = fs.readFileSync(file, 'utf8');
    const ajenas = (text.match(/https?:\/\/[A-Za-z0-9./?=&%+:;,@~_-]+/g) || []).filter(u => !PROPIAS.test(u));
    if (ajenas.length) vistas[rel] = ajenas.length;
    // (un correo: algo@dominio.algo que no sea el nombre de un paquete ni una regla de estilo)
    for (const m of text.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[a-z]{2,}\b/g)) {
      const antes = text.slice(Math.max(0, m.index - 1), m.index);
      if (antes !== '/' && !/@\d/.test(m[0])) correos.push(rel);
    }
  }
  const esperadas = Object.fromEntries(Object.entries(CONOCIDAS).map(([k, [n]]) => [k, n]));
  assert.deepEqual(vistas, esperadas, 'direcciones ajenas por archivo (si quitaste una, baja la cuenta; si añadiste una, no debería estar)');
  assert.deepEqual([...new Set(correos)], [], 'ningún correo en lo publicado');
  step('Lo escrito: ninguna dirección ajena nueva y ningún correo', { ajenas: vistas });

  // 2 · Lo que pasa: abrir la cámara y mirar qué se pidió fuera de casa.
  const browser = await launch();
  try {
    const { context, page, errors } = await openFlip(browser, {});
    await page.waitForTimeout(1500);
    const propio = new URL(page.url()).origin;
    const fuera = await page.evaluate(o => performance.getEntriesByType('resource').map(e => e.name).filter(u => /^https?:/.test(u) && new URL(u).origin !== o), propio);
    // Lo declarado en <head> (las tipografías): es lo único que puede salir al abrir.
    const declarado = await page.evaluate(o => [...document.head.querySelectorAll('link[href]')].map(l => l.href).filter(u => /^https?:/.test(u) && new URL(u).origin !== o).map(u => new URL(u).hostname), propio);
    const sitios = [...new Set(fuera.map(u => new URL(u).hostname))];
    const sinDeclarar = sitios.filter(h => !declarado.includes(h));
    await context.close();
    step('Al abrir la cámara', { peticionesAfuera: fuera.length, sitios: sitios.length, sinDeclarar });
    assert.deepEqual(sinDeclarar, [], 'al abrir la cámara no se pide nada fuera de lo declarado en <head>');
    assert.equal(sitios.length <= (CONOCIDAS['index.html'] ? 2 : 0), true, 'sitios ajenos al abrir');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
  console.log('PUERTAS AFUERA PASS');
}
main().catch(e => { console.error(e); process.exitCode = 1; });
