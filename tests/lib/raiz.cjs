'use strict';
// Un servidor de la raíz del repositorio en un puerto libre, para las pruebas cuyo banco vive en tools/ y carga
// módulos de docs/. Devuelve { url, cierra }.
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..', '..');
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };

function sirveRaiz() {
  const servidor = http.createServer((req, res) => {
    let archivo = path.normalize(decodeURIComponent(req.url.split('?')[0]));
    if (archivo.endsWith(path.sep)) archivo += 'index.html';
    const ruta = path.join(RAIZ, archivo);
    if (!ruta.startsWith(RAIZ + path.sep)) { res.writeHead(403); res.end(); return; }
    fs.readFile(ruta, (error, datos) => {
      if (error) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': TIPOS[path.extname(ruta)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(datos);
    });
  });
  return new Promise(resolve => servidor.listen(0, '127.0.0.1', () => resolve({
    url: 'http://127.0.0.1:' + servidor.address().port,
    cierra: () => new Promise(listo => { servidor.closeAllConnections?.(); servidor.close(listo); }),
  })));
}

module.exports = { sirveRaiz };
