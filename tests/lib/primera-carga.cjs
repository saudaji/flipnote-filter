// Cuenta los cuerpos HTTP que recibió una instalación nueva, incluida la precarga del servicio.
'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const assert=require('node:assert/strict');
const {openFlip}=require('./harness.cjs');
const tipos={html:'text/html',js:'text/javascript',css:'text/css',json:'application/json',
  svg:'image/svg+xml',png:'image/png',webp:'image/webp',otf:'font/otf',ttf:'font/ttf',woff2:'font/woff2',wav:'audio/wav'};

module.exports=async function primeraCarga(browser,docs) {
  const raiz=await fs.realpath(docs);
  let bytes=0,peticiones=0;
  const server=http.createServer(async(req,res)=>{
    try {
      const ruta=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
      const archivo=path.resolve(raiz,'.'+(ruta==='/'?'/index.html':ruta));
      if(req.method!=='GET' || !archivo.startsWith(raiz+path.sep)) {res.writeHead(403).end();return;}
      const cuerpo=await fs.readFile(archivo);
      bytes+=cuerpo.length;peticiones++;
      res.writeHead(200,{'Content-Type':tipos[path.extname(archivo).slice(1)] || 'application/octet-stream',
        'Cache-Control':'no-store','Content-Length':cuerpo.length}).end(cuerpo);
    } catch (_) {res.writeHead(404).end();}
  });
  await new Promise((ok,no)=>server.once('error',no).listen(0,'127.0.0.1',ok));
  let context;
  try {
    const app=await openFlip(browser,{url:'http://127.0.0.1:'+server.address().port,boot:false,
      context:{serviceWorkers:'allow'},sceneCamera:{scene:'roomLit',w:480,h:320,fps:30}});
    context=app.context;
    const p=app.page;
    await p.waitForFunction(()=>!!navigator.serviceWorker?.controller,null,{timeout:90000});
    await p.waitForLoadState('networkidle');
    const portada={bytes,peticiones};
    await p.locator('#btnSplashOriginal').click();await p.waitForFunction(()=>vid.videoWidth>0);
    await p.waitForLoadState('networkidle');
    assert.deepEqual(app.errors,[]);
    return {portada,camara:{bytes,peticiones}};
  } finally {
    await context?.close();await new Promise(ok=>server.close(ok));
  }
};
