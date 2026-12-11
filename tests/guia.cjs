// Recorre el inventario de la app viva. FLIP_MUESTRAS escribe miniaturas de la escena local.
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const {execFileSync}=require('node:child_process');
const {launch,openFlip,ENGINE,URL:base}=require('./lib/harness.cjs');
const imagenes=process.env.FLIP_MUESTRAS;
function inventarioMarkdown(fichas){
 const lineas=['# Inventario de FLIP','',fichas.length+' fichas de fábrica. La guía toma los nombres de la app y conserva las variantes personales de CLON sólo en el aparato.','',
   'La ruta parte de la cámara salvo cuando indica Portada o Modos. Cada imagen proviene de una escena de prueba de FLIP.','',
   '## Funciones sin una entrada visible en la cámara',''];
 for(const f of fichas.filter(f=>f.oculta))lineas.push('- **'+f.nombre+'**. '+f.ruta+'. '+f.frase);
 lineas.push('','## Disponibilidad','',
   '- ISO y los tiempos rápidos requieren que el sensor permita exposición manual. En los celulares medidos, esos controles corresponden a Android. El ajuste EXPOSICIÓN de la película y las velocidades lentas tienen otros usos.',
   '- Enfoque, flash y protección de luces dependen de la pista de cámara. La guía indica cuando el aparato carece del control.',
   '- Carrete conserva las tomas en este navegador. En el celular con la hoja de compartir se pueden llevar a Fotos. Donde hay descarga automática también quedan en Descargas. Una carpeta elegida sólo aparece en navegadores compatibles.',
   '- PASAR requiere un look guardado. La mudanza directa aparece en la casa anterior. Guardar y abrir un respaldo funciona desde cualquiera.',
   '- La cámara y la guía se guardan para funcionar sin red. El reconocimiento de siluetas necesita descargar su modelo en el primer uso.','');
 for(const grupo of new Set(fichas.map(f=>f.grupo))){
   lineas.push('## '+grupo,'','| Nombre en la app | Para qué sirve | Dónde vive | Imagen |','|---|---|---|---|');
   for(const f of fichas.filter(f=>f.grupo===grupo))lineas.push('| '+[f.nombre,f.frase,f.ruta,'[Ver](docs/'+f.imagen.slice(2)+')'].join(' | ')+' |');
   lineas.push('');
 }
 return lineas.join('\n');
}
(async()=>{
 const browser=await launch();
 try {
  // (lee motores por su global, sin pasar por la interfaz: los pide ya cargados)
  let {page,context,errors}=await openFlip(browser, { todoCargado: true, sceneCamera:{scene:'roomLit',w:640,h:480,freeze:2},context:{serviceWorkers:'block'}});
  await context.route(url=>!url.hostname.match(/^(localhost|127\.0\.0\.1|\[::1\])$/),r=>r.abort());
  const fichas=await page.evaluate(()=>flipInventario.fichas());
  const esperado=await page.evaluate(()=>({
    camaras:Object.keys(CAM_FAMILIES), variantes:Object.entries(CAM_FAMILIES).flatMap(([f,c])=>c.variants.filter(v=>!v.oculta).map(v=>f+':'+v.id)),
    modos:[...document.querySelectorAll('#shellLauncher [data-module]')].map(b=>b.dataset.module).concat([...document.querySelectorAll('#shellLauncher [data-puerta]')].map(b=>b.dataset.mode)).concat([...document.querySelectorAll('.tab-bar .tab')].map(b=>b.id.slice(3).toLowerCase()).filter(k=>k!=='edit' && !document.querySelector('#shellLauncher [data-module="'+k+'"]')))}));
  const ids=prefix=>fichas.filter(f=>f.id.startsWith(prefix)).map(f=>f.id.slice(prefix.length)).sort();
  assert.deepEqual(ids('cam-'),esperado.camaras.sort());assert.deepEqual(ids('modo-'),esperado.modos.sort());
  assert.deepEqual(fichas.filter(f=>f.id.includes(':')).map(f=>f.id).sort(),esperado.variantes.sort());
  assert.equal(new Set(fichas.map(f=>f.id)).size,fichas.length);
  if(process.env.FLIP_INVENTARIO)fs.writeFileSync(process.env.FLIP_INVENTARIO,JSON.stringify(fichas,null,2));
  const markdown=inventarioMarkdown(fichas), archivo=path.join(__dirname,'../INVENTARIO-FLIP.md');
  if(process.argv.includes('--inventario')){fs.writeFileSync(archivo,markdown);console.log('INVENTARIO · '+fichas.length+' fichas');return;}
  assert.equal(fs.readFileSync(archivo,'utf8'),markdown,'Actualiza el inventario con --inventario');
  let actual='arranque';
  page.on('pageerror',e=>console.error('Error de página en '+actual+' · '+e.message));
  const hechas=new Set();
  let fuera=false;   // (estudio-uno: la ficha ESTUDIO deja la app por su página; la siguiente empieza en una limpia)
  for(const f of fichas){
    if(imagenes && (!f.imagen.startsWith('./guia/') || hechas.has(f.imagen) || fs.existsSync(path.join(imagenes,path.basename(f.imagen)))))continue;
    actual=f.id;
    const d=f.destino;
    assert.ok(f.frase.trim().split(/\s+/).length<=12,f.id);
    if(!imagenes)assert.ok(fs.statSync(path.join(__dirname,'../docs',f.imagen)).size>0,f.imagen);
    // Deja limpia la superficie entre herramientas que abren editores o piden sensores.
    if(fuera || d.accion || d.seccion || d.pagina || f.id.startsWith('modo-')){
      fuera=false;
      if(d.modulo==='edit') await page.evaluate(()=>localStorage.removeItem('flipSettings'));
      // Cada herramienta empieza en una página limpia. Cerrar la anterior cancela sus
      // trabajadores antes de abrir la siguiente cámara, incluso en el motor móvil.
      await page.close();
      page=await context.newPage();
      page.on('pageerror',e=>{errors.push(e.message);console.error('Error de página en '+actual+' · '+e.message);});
      await page.goto(base);
      await page.locator('#btnSplashOriginal').click();await page.waitForFunction(()=>vid.videoWidth>0);
    }
    if(['carrete','guardar'].includes(d.accion)){
      await page.locator('#deckShutter').tap();await page.waitForFunction(()=>document.querySelector('#deckGallery').classList.contains('has-shot'));
    }
    if(d.accion==='pasar')await page.evaluate(()=>flipClon.keep(flipClon.learn(vid,vid.videoWidth,vid.videoHeight)));
    if(d.accion==='rafaga')await page.evaluate(()=>flipFavoritos.marcar(true));
    if(ENGINE==='webkit' && ['escucha','golpe'].includes(d.accion))await page.evaluate(()=>flipEscucha.inject({bass:1}));
    await page.locator('#shellModule').click();
    await page.locator('.guia-enlaces .guia-entrada').click();
    assert.ok(await page.getByRole('button',{name:'Ver el recorrido',exact:true}).isVisible());
    await page.getByRole('searchbox',{name:'Buscar en la guía'}).fill(f.nombre);
    // (estudio-uno) ESTUDIO es su propia página: su ficha la abre (sin encargo).
    if(d.accion==='estudio'){
      await Promise.all([page.waitForURL(/\/estudio2\/$/,{timeout:11000}),page.locator('[data-probar="'+f.id+'"]').click()]);
      await page.waitForLoadState('load');fuera=true;
      assert.equal(await page.evaluate(()=>sessionStorage.getItem('flip.estudio2.entra')),null,f.id);
    } else {
    await page.locator('[data-probar="'+f.id+'"]').click();
    try {
      await page.waitForFunction(f=>{
        const d=f.destino,a=d.accion;
        if(a==='plantillas')return document.getElementById('primeraPanel').open;
        if(a==='instalar'||a==='offline')return document.getElementById('guiaDetalle').open;
        if(a==='respaldo'||a==='mudanza')return document.getElementById('mudanzaPanel').open;
        if(['objeto','interfaz'].includes(a))return document.body.dataset.piel===a;
        if(['principal','oscuro'].includes(a))return document.body.dataset.tema===a;
        if(a==='paleta')return document.body.dataset.paleta===d.paleta;
        if(a==='carrete'||a==='guardar')return document.getElementById('shellViewer').classList.contains('is-open');
        if(flipShell.module()!==d.modulo || (d.familia && (camFamily!==d.familia || (!['pasar','recibir'].includes(a) && camVariant!==d.variante))))return false;
        if(d.pagina){
          if(d.modulo==='stage')return document.querySelector('#rigTabs [aria-selected="true"]')?.dataset.page===d.pagina;
          if(d.modulo==='estampillas')return flipLab.state().sec===d.pagina;
          if(d.modulo==='portal')return flipPortal.status().look===d.pagina;
          if(d.modulo==='edit')return document.getElementById('guiaDetalle').open || editSteps.at(-1)?.engine===({Trazo:'trazo',Ventana:'trazo',Etiqueta:'etiqueta',Texto:'texto',Textura:'textura',Flow:'flowblob',Ascii:'ascii',Glitch:'glitch',Cam:'cam'})[d.pagina];
        }
        if(d.seccion)return document.body.classList.contains('cam-edit-open') && (flipConsole.state().section===d.seccion || document.getElementById('guiaDetalle').open);
        if(['lut','archivos'].includes(a))return flipConsole.state().section==='film-out';
        if(a==='texturas')return !document.querySelector('#texGaleria').hidden;
        if(a==='invertir')return document.querySelector('#reaccionInvertir').getAttribute('aria-pressed')==='true';
        if(['falso','proteger','doble','flash'].includes(a)){
          const id={falso:'btnFilmFalso',proteger:'btnFilmProteger',doble:'btnFilmDoble',flash:'btnFilmFlash'}[a];
          return document.getElementById('guiaDetalle').open || document.getElementById(id).getAttribute('aria-pressed')==='true';
        }
        if(a==='gif')return flipPixel.state().lamina.gif;
        if(a==='texto')return !!flipPixel.state().lamina.escribiendo;
        if(a==='firma')return !!flipPixel.state().lamina.modo;
        if(a==='video')return camMode==='video';
        if(a==='pasar'||a==='recibir')return !document.querySelector('#clonCapa').hidden && document.querySelector('#clonCapa').dataset.modo===a;
        if(a==='rafaga')return document.querySelector('.ges-varios').getAttribute('aria-pressed')==='true';
        if(a==='escucha'||a==='golpe')return flipEscucha.on && (a!=='golpe'||flipEscucha.golpe());
        return true;
      },f,{timeout:11000});
    } catch(e){throw Error('Destino de '+f.id+' · '+await page.evaluate(()=>JSON.stringify({modulo:flipShell.module(),camFamily,camVariant,sec:flipConsole.state().section,abiertos:[...document.querySelectorAll('dialog[open]')].map(n=>n.id)}))+' · '+e.message);}
    }
    if(d.familia==='FILM')await page.evaluate(()=>flipFilm.ready(camVariant));
    if(imagenes && f.imagen.startsWith('./guia/') && !hechas.has(f.imagen)){
      const name=path.basename(f.imagen);fs.mkdirSync(imagenes,{recursive:true});
      await page.waitForTimeout(300);
      const data=await page.screenshot({scale:'css'});
      const temporal=path.join(imagenes,'captura.png');fs.writeFileSync(temporal,data);
      execFileSync('cwebp',['-quiet','-q','57','-resize','154','0',temporal,'-o',path.join(imagenes,name)]);fs.unlinkSync(temporal);
      hechas.add(f.imagen);
    }
    console.log('✓ '+f.id);
  }
  assert.deepEqual(errors,[]);
  console.log(imagenes?'MUESTRAS · '+hechas.size:'GUÍA PASS · '+fichas.length+' fichas');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
