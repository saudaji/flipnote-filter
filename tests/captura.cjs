// Cámara de rango amplio con respuesta óptica retardada. Se prueba la copia final del disparador.
'use strict';
const assert = require('node:assert/strict');
const {launch,openFlip,ENGINE,abreSeccion} = require('./lib/harness.cjs');
const cam = {rango:true,w:320,h:320,fps:30};
async function preparar(browser, controlEv, extra={}) {
  // (lee motores por su global, sin pasar por la interfaz: los pide ya cargados)
  const run=await openFlip(browser, { todoCargado: true, sceneCamera:{...cam,controlEv,...extra}});
  await run.page.evaluate(async () => {
    FlipKit.select('FILM','RETRATO400');
    FlipKit.hold();
    flipFilm.set({grain:false,format:3});
    await flipFilm.ready('RETRATO400');
    const cvs=document.createElement('canvas'); cvs.width=cvs.height=320;
    const ctx=cvs.getContext('2d',{willReadFrequently:true});
    const render=() => renderFilm(vid,vid.videoWidth,vid.videoHeight,ctx,false,'RETRATO400',{});
    const wait=ms=>new Promise(ok=>setTimeout(ok,ms));
    function sample(canvas,srcW,srcH) {
      const {width:w,height:h}=canvas;
      const p=canvas.getContext('2d').getImageData(0,0,w,h).data;
      const [sx,sy,sw,sh]=cropCoordsForDims(srcW,srcH,w,h);
      function row(y) {
        const j=Math.max(0,Math.min(h-1,Math.round((y*srcH-sy)*h/sh)));
        const v=[0,0,0];
        for(let x=Math.floor(w/2)-8;x<Math.floor(w/2)+8;x++)
          for(let k=0;k<3;k++) v[k]+=p[4*(j*w+x)+k]/16;
        return v.map(Math.round);
      }
      const levels=(a,b)=>new Set(Array.from({length:24},(_,i)=>row(a+(b-a)*i/23)[1])).size;
      return {gris:row(.5),luces:levels(.208,.241),sombras:levels(.697,.803)};
    }
    async function foto() {
      const t=performance.now(), blob=await cameraPhoto(), ms=performance.now()-t;
      if(!blob) throw Error('El disparador no entregó foto');
      const bmp=await createImageBitmap(blob), c=document.createElement('canvas');
      c.width=bmp.width;c.height=bmp.height;c.getContext('2d').drawImage(bmp,0,0);bmp.close();
      return {...sample(c,320,320),out:[c.width,c.height],ms,origen:flipPhotoInfo().from};
    }
    const raw=()=>{ctx.drawImage(vid,0,0,320,320);const p=ctx.getImageData(0,0,320,320).data;
      let count=0;for(let i=1;i<p.length;i+=4)if(p[i]>=252)count++;return count*100/(320*320);};
    async function center() {
      const codes=[], context=cvs.getContext('2d');
      for(let i=0;i<65;i++) {
        await new Promise(ok=>vid.requestVideoFrameCallback(ok));
        render();
        const pix=context.getImageData(144,144,32,32).data;
        for(let k=1;k<pix.length;k+=4) codes.push(pix[k]);
      }
      codes.sort((a,b)=>a-b);
      return codes[codes.length>>1];
    }
    window.pruebaRango={foto,render,wait,raw,cvs,sample,center,
      async pasos(ms) {const t=performance.now();do {render();await wait(32);} while(performance.now()-t<ms);}
    };
  });
  return run;
}
async function coste(browser) {
  const {execFileSync}=require('node:child_process');
  // (lee motores por su global, sin pasar por la interfaz: los pide ya cargados)
  const {context,page}=await openFlip(browser, { todoCargado: true, sceneCamera:{rango:true,w:320,h:320,fps:30},context:{serviceWorkers:'block'}});
  const medir=async modo=>page.evaluate(async modo=>{
    if(camFamily!=='FILM') FlipKit.select('FILM','RETRATO400');
    FlipKit.hold(); flipFilm.set({format:3,grain:true});
    const c=document.createElement('canvas');c.width=640;c.height=360;
    const cx=c.getContext('2d',{willReadFrequently:true}), pausa=ms=>new Promise(ok=>setTimeout(ok,ms));
    await flipFilm.ready('RETRATO400');
    window.flipCaptura?.set({proteger:modo==='proteger',falsoColor:modo==='falso'});
    // Excluir la puesta en servicio del coste por cuadro en régimen estable.
    if (modo==='proteger') {
      const end=performance.now()+3600;
      while(performance.now()<end) { renderFilm(vid,vid.videoWidth,vid.videoHeight,cx,false,'RETRATO400',{}); await pausa(33); }
    }
    const lapso=[];
    for(let i=0;i<90;i++){
      const t=performance.now();
      renderFilm(vid,vid.videoWidth,vid.videoHeight,cx,false,'RETRATO400',{});
      cx.getImageData(320,180,1,1); // sincroniza el cuadro realmente pintado, incluida la copia
      const d=performance.now()-t;
      if(i>=30)lapso.push(d);await pausa(Math.max(1,33-d));
    }
    if(modo==='proteger' && !(flipCaptura.state().appliedEv<0)) throw Error(JSON.stringify(flipCaptura.state()));
    if(modo==='falso' && !flipCaptura.state().falsoColor) throw Error('Inspección desactivada');
    const orden=lapso.slice().sort((a,b)=>a-b);
    return {modo,n:lapso.length,media:lapso.reduce((s,v)=>s+v,0)/lapso.length,p50:orden[30],p95:orden[56],ev:window.flipCaptura?.state().appliedEv};
  },modo);
  const rows=[];
  for(const modo of ['apagado','proteger','falso'])rows.push(await medir(modo));
  for (const file of ['film.js','captura.js']) {
    await context.route('**/'+file+'*',route=>route.fulfill({contentType:'text/javascript',
      body:execFileSync('git',['show','6a56e75:docs/'+file],{encoding:'utf8'})}));
  }
  await page.reload();await page.locator('#btnSplashOriginal').click();
  await page.waitForFunction(()=>vid.videoWidth>0);
  for(const modo of ['apagado','proteger','falso']) rows.push({...(await medir(modo)),version:'6a56e75'});
  console.log(JSON.stringify(rows,null,2));
}
async function interiorNatural(browser) {
  const {page,context,errors}=await preparar(browser,true,{interior:true});
  try {
    const out=await page.evaluate(async()=>{
      const q=pruebaRango;
      const before=await q.center();
      flipCaptura.set({proteger:true});
      do {await q.pasos(80);} while(flipCaptura.state().calibrando);
      await q.pasos(850);const after=await q.center(), state=flipCaptura.state();
      const photo=await q.foto(), bracket=flipCaptura.state().lastBracket;
      return {origen:state.crf.origen,pasos:state.crf.pasos,ev:state.targetEv,before,after,
        modo:bracket.modo,ms:Math.round(photo.ms),zonas:bracket.zonas,visor:bracket.visorEstable};
    });
    console.log('INTERIOR NATURAL',JSON.stringify(out));
    assert.ok(['medida','generica'].includes(out.origen) && out.ev<0);
    assert.ok(Math.abs(out.after-out.before)<=(out.origen==='medida'?3:8));
    assert.ok(out.pasos?.every(p=>p.n>=3));assert.equal(out.modo,'horquilla');
    assert.ok(out.ms<=2500);assert.deepEqual(errors,[]);
  } finally {await context.close();}
}

async function shutterDuringSweep(browser) {
  const {page,context,errors}=await preparar(browser,true);
  try {
    const result=await page.evaluate(async()=>{
      const q=pruebaRango;flipCaptura.set({proteger:true});await q.pasos(340);
      const cold=flipCaptura.state().calibrando, f=await q.foto(), b=flipCaptura.state().lastBracket;
      flipCaptura.set({proteger:false});await q.pasos(800);
      const tr=vid.srcObject.getVideoTracks()[0];
      return {cold,ms:Math.round(f.ms),modo:b?.modo,antes:b?.msAntesToma1,ev:tr.getSettings().exposureCompensation};
    });
    console.log('DISPARO DURANTE BARRIDO',JSON.stringify(result));
    assert.ok(result.cold && result.ms<=2500 && result.antes<600 && result.modo);
    assert.equal(result.ev,0);assert.deepEqual(errors,[]);
  } finally {await context.close();}
}

// Como en Android: el visor de FILM recibe el cuadro reducido del sensor (un canvas, no el vídeo).
// La calibración no puede frenar ni el control ni el medidor: primero una escena que nunca se asienta,
// después cuadros de vídeo que no avisan nunca (promesas que no resuelven).
async function calibracionNoBloquea(browser) {
  const {page,context,errors}=await preparar(browser,true,{inestable:.35});
  try {
    const r=await page.evaluate(async()=>{
      const q=pruebaRango, fuente=document.createElement('canvas'); fuente.width=fuente.height=320;
      const fx=fuente.getContext('2d'), salida=q.cvs.getContext('2d'), tr=vid.srcObject.getVideoTracks()[0];
      async function corrida() {
        const t0=performance.now(); let objetivo=null, aplicada=null, fin=null, maximo=0, s;
        flipCaptura.set({proteger:true});
        const inicio=flipCaptura.state().calibrando;
        while(performance.now()-t0<3300) {
          fx.drawImage(vid,0,0,320,320); renderFilm(fuente,320,320,salida,false,'RETRATO400',{});
          s=flipCaptura.state(); const t=performance.now()-t0;
          maximo=Math.max(maximo,s.clipPct);
          if(objetivo==null && q.raw()<.5) objetivo=Math.round(t);
          if(aplicada==null && s.appliedEv<0) aplicada=Math.round(t);
          if(fin==null && !s.calibrando) fin=Math.round(t);
          await q.wait(30);
        }
        const out={inicio,objetivo,aplicada,fin,calibrando:s.calibrando,crf:s.crf.origen,motivo:s.crf.motivo,
          maximo,clip:s.clipPct,ev:s.targetEv};
        flipCaptura.set({proteger:false}); await q.wait(700);
        out.salida=[tr.getSettings().exposureCompensation,tr.getSettings().exposureMode];
        return out;
      }
      const nunca=await corrida();
      // Otra pista para la misma cámara (vuelve a calibrar) y cuadros de vídeo que ya no llegan.
      __flipSceneCamera.inestable=0;
      flipCaptura.onRelease(); flipCaptura.onTrack(tr); await q.wait(700);
      vid.requestVideoFrameCallback=()=>0; vid.cancelVideoFrameCallback=()=>{};
      try { return {nunca,colgada:await corrida()}; }
      finally { delete vid.requestVideoFrameCallback; delete vid.cancelVideoFrameCallback; }
    });
    console.log('CALIBRACIÓN NO BLOQUEA',JSON.stringify(r));
    for (const c of [r.nunca,r.colgada]) {
      assert.equal(c.inicio,true,'la calibración arranca');
      assert.ok(c.aplicada!=null && c.aplicada<=1200 && c.objetivo!=null && c.objetivo<=1200,'protege con la curva genérica');
      assert.ok(c.fin!=null && c.fin<3000 && !c.calibrando,'la calibración termina antes de 3 s');
      assert.equal(c.crf,'generica'); assert.ok(c.ev<0);
      assert.ok(c.maximo>=4 && c.clip<.5,'el medidor sigue vivo: vio el recorte y luego su caída');
      assert.deepEqual(c.salida,[0,'continuous']);
    }
    assert.deepEqual(errors,[]);
  } finally {await context.close();}
}

// Par sintético con lo que hacía fallar la alineación del teléfono: fotos mucho más grandes que el
// visor, con ruido propio punto a punto, bandas de parpadeo en otra fase y un mapa de tonos local en
// la clara. Reducidas sin promediar, el voto de bordes era ruido; ahora el par quieto se funde y casi
// todo el encuadre aprovecha la toma clara.
async function parTelefono(browser) {
  const {page,context,errors}=await preparar(browser,true,{fotoTelefono:3});
  try {
    const r=await page.evaluate(async()=>{
      const q=pruebaRango;flipCaptura.set({proteger:true});
      do {await q.pasos(80);} while(flipCaptura.state().calibrando);
      await q.pasos(850);
      const f=await q.foto(), b=flipCaptura.state().lastBracket;
      flipCaptura.set({proteger:false});
      return {modo:b.modo,motivo:b.motivo,alineacion:b.alineacion,zonas:b.zonas,rEff:b.rEff,ms:Math.round(f.ms),origen:f.origen,dim:b.dimensiones};
    });
    console.log('PAR DE TELÉFONO',JSON.stringify(r));
    assert.equal(r.modo,'horquilla',JSON.stringify(r));
    assert.ok(r.alineacion.ok && r.alineacion.dx===0 && r.alineacion.dy===0 && r.alineacion.corr>=.62);
    assert.ok(r.zonas.protegidas<=48,'fusión por zonas, no toda protegida');
    assert.deepEqual(errors,[]);
  } finally {await context.close();}
}

async function interior(browser) {
  const {page,context,errors}=await preparar(browser,true,{interior:true,escenaPlana:true});
  try {
    const report=await page.evaluate(async()=>{
      const q=pruebaRango, cfg=__flipSceneCamera;
      const sweep=async()=>{do {await q.pasos(60);} while(flipCaptura.state().calibrando);};
      flipCaptura.set({proteger:true}); await sweep();
      const generic=flipCaptura.state().crf;
      flipCaptura.set({proteger:false}); cfg.escenaPlana=false; await q.pasos(750);
      const gray=await q.center();
      flipCaptura.set({proteger:true}); await q.pasos(1000);
      const protectedGray=await q.center(), before=flipCaptura.state();
      await q.pasos(10000);
      const idle=flipCaptura.state().cmdCount-before.cmdCount;
      cfg.evOscuro=before.targetEv; cfg.visorOscuro=true;
      let regions;
      const render=window.renderFilm;
      window.renderFilm=(source,sw,sh,ctx,mirror,stock,opts)=>{
        if(opts.path==='capture' && opts.hdr?.mask) {
          const hdr=opts.hdr, mask=hdr.mask;
          const settings={stock,w:192,h:144,grain:false,format:3,luces:.7};
          const sample=h=>{flipFilm.develop(hdr.dark,{...settings,hdr:h});return flipFilm.read().data;};
          const dark=sample({...hdr,bright:null}), full=sample(hdr);
          let changed=0,protectedDiff=0,screen=0;
          for(let y=2;y<142;y++) for(let x=2;x<190;x++) {
            const u=(x+.5)/192,v=(y+.5)/144;
            const cell=Math.floor(v*mask.h)*mask.w+Math.floor(u*mask.w);
            const diff=Math.abs(full[(y*192+x)*4+1]-dark[(y*192+x)*4+1]);
            if(!mask.data[cell] && u>.74 && u<.85 && v>.32 && v<.40) {
              screen++;protectedDiff=Math.max(protectedDiff,diff);
            }
            if(mask.data[cell] && diff>=3) changed++;
          }
          const lamps=__flipSceneCameraState.tomas.slice(-2).map(t=>{
            const [x,y]=t.lampara;
            return mask.data[Math.floor(y*mask.h)*mask.w+Math.floor(x*mask.w)]===0;
          });
          regions={changed,protectedDiff,screen,lamps};
        }
        return render(source,sw,sh,ctx,mirror,stock,opts);
      };
      // Cambiar el contenido de la pantalla después de la primera toma.
      const n=__flipSceneCameraState.tomas.length;
      const change=setInterval(()=>{if(__flipSceneCameraState.tomas.length>n)cfg.pantallaClara=true;},20);
      let photo;
      try {photo=await q.foto();} finally {clearInterval(change);window.renderFilm=render;cfg.visorOscuro=false;}
      const bracket=flipCaptura.state().lastBracket;
      // Al desaparecer el parpadeo, la misma pista conserva la protección y puede afinar su curva.
      cfg.interior=false;
      const until=performance.now()+24000;
      while(flipCaptura.state().crf.origen!=='medida' && performance.now()<until) await q.pasos(160);
      const measured=flipCaptura.state().crf;
      await q.pasos(900); const after=await q.center();
      flipCaptura.set({proteger:false});await q.pasos(750); const ref=await q.center();
      return {generic:generic.origen,ev:before.targetEv,gray,protectedGray,idle,photoMs:Math.round(photo.ms),
        modo:bracket.modo,visor:bracket.visorEstable,wait:bracket.msAsentar,razon:bracket.rEff,
        alineacion:bracket.alineacion,zonas:bracket.zonas,regions,ref,after,retry:measured.origen,
        diagnostico:measured.pasos};
    });
    console.log('INTERIOR',JSON.stringify(report));
    assert.equal(report.generic,'generica');assert.ok(report.ev<0);
    assert.ok(Math.abs(report.gray-report.protectedGray)<=8);assert.equal(report.idle,0);
    assert.equal(report.visor,false);assert.equal(report.modo,'horquilla');assert.ok(report.photoMs<=2500);
    assert.ok(report.regions.screen>30 && report.regions.protectedDiff<=1 && report.regions.changed>100);
    assert.deepEqual(report.regions.lamps,[true,true]);
    assert.equal(report.retry,'medida');assert.ok(Math.abs(report.ref-report.after)<=3);
    assert.deepEqual(errors,[]);
  } finally {await context.close();}
}

(async()=>{
  const browser=await launch();
  try {
    if (process.argv.includes('--interior')) {await interiorNatural(browser);await shutterDuringSweep(browser);return await interior(browser);}
    if (process.argv.includes('--nuevos')) {await calibracionNoBloquea(browser);return await parTelefono(browser);}
    if (process.argv.includes('--coste')) return await coste(browser);
    const {page,context,errors}=await preparar(browser,true);
    assert.deepEqual(await page.evaluate(()=>[flipCaptura.state().proteger,flipCaptura.state().falsoColor,document.querySelector('#btnFilmProteger').hidden]),[false,false,false]);
    await page.locator('#deckAdjust').click();
    // (v166: las teclas de captura de FILM viven en la pestaña TOMA de Parámetros)
    await abreSeccion(page,'film-body');
    const tecla=page.locator('#btnFilmProteger');
    await tecla.click({trial:true});
    await page.locator('#btnFilmFalso').click({trial:true});
    await page.keyboard.press('Escape');
    const inicio=await page.evaluate(async()=>{
      const q=pruebaRango, clip=q.raw(), simple=await q.foto();
      q.render(); const gris=q.sample(q.cvs,320,320).gris;
      const toggle=on=>flipCaptura.set({proteger:on});
      toggle(true);
      const cold=performance.now();
      do {await q.pasos(50);} while(flipCaptura.state().calibrando && performance.now()-cold<3300);
      const crf=flipCaptura.state().crf;
      await q.pasos(800);toggle(false);await q.pasos(700);
      toggle(true);
      const t=performance.now(), grises=[]; let fin,ms;
      do {
        q.render();grises.push(q.sample(q.cvs,320,320).gris[1]);
        fin=q.raw();
        if(fin<.5 && ms==null) ms=performance.now()-t;
        await q.wait(24);
      } while(performance.now()-t<1200);
      await q.pasos(80);
      return {clip,fin,ms,crf,simple,gris,rangoGris:[Math.min(...grises),Math.max(...grises)],protegido:q.sample(q.cvs,320,320).gris,ev:flipCaptura.state().targetEv,ordenes:__flipSceneCameraState.ordenes.length};
    });
    const {filas,...resumen}=inicio.crf;
    console.log('PROTEGER',JSON.stringify({...inicio,crf:{...resumen,filas:filas?.map(({zonasEV,...r})=>r)}}));
    assert.equal(inicio.crf.fiable,true);
    assert.ok(inicio.crf.ms<=3000 && filas.length===5);
    for (const row of filas) for(const ratio of [row.p50,row.p90]) assert.ok(Math.abs(ratio/2**row.ev-1)<=.1);
    const extremo=filas.find(r=>r.ev===-2);
    assert.ok(extremo.srgb50<.16 && extremo.srgb90>.38,'el sensor reproduce la disparidad observada');
    assert.ok(inicio.clip>=4.5 && inicio.clip<=5.5 && inicio.fin<.5 && inicio.ms<=1200);
    assert.ok(inicio.rangoGris.every(v=>Math.abs(v-inicio.gris[1])<=3),'gris del visor durante la transición');
    assert.ok(inicio.ev<0 && inicio.ev>=-2);
    assert.ok(inicio.gris.every((v,i)=>Math.abs(v-inicio.protegido[i])<=3),'gris de la copia');
    await page.evaluate(()=>pruebaRango.pasos(10000));
    assert.equal(await page.evaluate(()=>__flipSceneCameraState.ordenes.length),inicio.ordenes,'10 segundos sin respirar');
    const fotos=await page.evaluate(async()=>{
      const q=pruebaRango;
      document.querySelector('#btnFilmFalso').click(); q.render();
      const visor=q.sample(q.cvs,320,320).gris;
      const c=document.createElement('canvas');c.width=c.height=320;
      _getCamRecordingOptions().renderFrame({ctx:c.getContext('2d'),width:320,height:320,now:performance.now(),dims:{width:320,height:320}});
      const video=q.sample(c,320,320).gris;
      const fusion=await q.foto(), datos=flipCaptura.state().lastBracket;
      await q.pasos(800);
      __flipSceneCamera.movimiento=.14;
      // Comparar la salida del obturador con el revelado independiente de la toma oscura.
      const original=window.renderFilm;let identica=false,movida;
      window.renderFilm=(source,sw,sh,ctx,mirror,stock,opts)=>{
        const ok=original(source,sw,sh,ctx,mirror,stock,opts);
        if (opts.path==='capture' && opts.hdr) {
          const ref=document.createElement('canvas');ref.width=ctx.canvas.width;ref.height=ctx.canvas.height;
          const rc=ref.getContext('2d'), bytes=c=>c.getImageData(0,0,ref.width,ref.height).data;
          original(opts.hdr.dark,sw,sh,rc,mirror,stock,{...opts,hdr:{...opts.hdr,bright:null}});
          const a=bytes(ctx), b=bytes(rc);identica=a.every((v,i)=>v===b[i]);
        }
        return ok;
      };
      try {movida=await q.foto();} finally {window.renderFilm=original;}
      const movimiento=flipCaptura.state().lastBracket;
      return {visor,video,fusion,datos,movida,movimiento,identica,tomas:__flipSceneCameraState.tomas};
    });
    console.log('HORQUILLA',JSON.stringify(fotos,(k,v)=>k==='filas' ? undefined : v));
    assert.ok(fotos.fusion.gris.every((v,i)=>Math.abs(v-inicio.simple.gris[i])<=3),'gris del JPEG fundido');
    assert.equal(fotos.datos.modo,'horquilla');assert.ok(fotos.fusion.ms<2500);
    assert.equal(fotos.movimiento.modo,'protegida'); assert.equal(fotos.movimiento.alineacion.ok,false);assert.equal(fotos.identica,true,'la movida reproduce únicamente los píxeles protegidos');
    assert.ok(fotos.fusion.luces>inicio.simple.luces && fotos.fusion.sombras>inicio.simple.sombras,'detalle de ambos extremos');
    assert.ok(fotos.movida.sombras<fotos.fusion.sombras && fotos.movida.luces>inicio.simple.luces);
    assert.ok(fotos.visor[1]-fotos.visor[0]>40 && Math.abs(fotos.video[1]-fotos.video[0])<=5 && Math.abs(fotos.fusion.gris[1]-fotos.fusion.gris[0])<=5);
    assert.equal(fotos.tomas.length,5);
    assert.ok(fotos.tomas.slice(1).every((v,i)=>Math.abs(v.ev-(inicio.ev+(i%2)*2))<.04),'exposición óptica asentada en cada foto');
    const traslado=await page.evaluate(async()=>{
      const q=pruebaRango;await q.pasos(800);
      __flipSceneCamera.movimiento=.02;
      await q.foto();return flipCaptura.state().lastBracket;
    });
    assert.equal(traslado.modo,'horquilla');assert.ok(Math.abs(traslado.alineacion.dx+4)<=1);
    const resoluciones=await page.evaluate(async()=>{
      const q=pruebaRango;__flipSceneCamera.movimiento=0;
      const rows=[]; applyCamAspect(9,16);
      for (const res of ['medium','max']) {
        flipAudioSettings.resolution=res;
        flipCaptura.set({proteger:false});await q.pasos(750);const single=await q.foto();
        flipCaptura.set({proteger:true});await q.pasos(900);const hdr=await q.foto();
        const {width,height}=_getFlipRecordDimensions(null,{photo:true,aspectRatio:'9:16'});
        rows.push({res,single:single.out,hdr:hdr.out,modo:hdr.origen,expected:[width,height]});
      }
      flipAudioSettings.resolution='medium';applyCamAspect(4,3);
      await q.wait(750);flipCaptura.set({proteger:true,falsoColor:true});await q.pasos(900);
      return rows;
    });
    console.log('RESOLUCIÓN',JSON.stringify(resoluciones));
    for(const row of resoluciones) {assert.equal(row.modo,'horquilla');assert.deepEqual(row.hdr,row.expected);assert.deepEqual(row.single,row.expected);}
    assert.ok(Math.max(...resoluciones[1].hdr)>Math.max(...resoluciones[0].hdr));
    const grabado=await page.evaluate(async()=>{
      const q=pruebaRango,c=document.createElement('canvas');c.width=c.height=320;
      const ctx=c.getContext('2d'),flujo=c.captureStream(15);
      const rec=new MediaRecorder(flujo),trozos=[];
      const terminado=new Promise((ok,no)=>{rec.ondataavailable=e=>trozos.push(e.data);rec.onstop=ok;rec.onerror=no;});
      const opciones=_getCamRecordingOptions();
      rec.start();
      for(let i=0;i<12;i++){
        opciones.renderFrame({ctx,width:320,height:320,now:performance.now(),dims:{width:320,height:320}});
        await q.wait(70);
      }
      rec.stop();await terminado;flujo.getTracks().forEach(t=>t.stop());opciones.onStop();
      const video=document.createElement('video');video.muted=true;video.playsInline=true;
      const url=URL.createObjectURL(new Blob(trozos,{type:rec.mimeType}));
      try {
        const listo=new Promise((ok,no)=>{video.onloadeddata=ok;video.onerror=no;});
        video.src=url;await listo;ctx.drawImage(video,0,0,320,320);
        return q.sample(c,320,320).gris;
      } finally {video.removeAttribute('src');video.load();URL.revokeObjectURL(url);}
    });
    assert.ok(Math.max(...grabado)-Math.min(...grabado)<8 && grabado[1]>60,'video codificado sin paleta');
    const sinMeseta=await page.evaluate(async()=>{
      const q=pruebaRango;await q.pasos(800);
      __flipSceneCamera.sinRespuesta=true;__flipSceneCamera.movimiento=0;
      const antes=__flipSceneCameraState.tomas.length;
      await q.foto();__flipSceneCamera.sinRespuesta=false;
      return {extra:__flipSceneCameraState.tomas.length-antes,...flipCaptura.state().lastBracket};
    });
    assert.equal(sinMeseta.modo,'protegida');assert.equal(sinMeseta.extra,2);assert.equal(sinMeseta.visorEstable,false);assert.ok(sinMeseta.msAsentar>=650);
    const reset=await page.evaluate(async()=>{
      const q=pruebaRango, cfg=__flipSceneCamera, track=vid.srcObject.getVideoTracks()[0];
      const actual=()=>track.getSettings().exposureCompensation;
      document.querySelector('#btnFilmProteger').click(); await q.wait(600);const tecla=actual();
      cfg.demoraOrden=90;
      flipCaptura.set({proteger:true}); q.render();
      FlipKit.select('DSI','LGCY');await q.wait(650);
      const salida=actual(), falso=flipCaptura.state().falsoColor;
      FlipKit.select('FILM','RETRATO400');flipCaptura.set({proteger:true});await q.pasos(800);
      const negativa=actual(); await startCamera(facingMode==='user'?'environment':'user');
      const cambio=actual();
      return {tecla,salida,falso,negativa,cambio,activa:flipCaptura.state().proteger};
    });
    console.log('RESTAURACIÓN',JSON.stringify(reset));
    assert.equal(reset.tecla,0);assert.equal(reset.salida,0);assert.equal(reset.falso,false);assert.ok(reset.negativa<0);assert.equal(reset.cambio,0);assert.equal(reset.activa,false);
    const fallos=await page.evaluate(async()=>{
      const q=pruebaRango,cfg=__flipSceneCamera,track=vid.srcObject.getVideoTracks()[0];
      cfg.demoraOrden=0;cfg.movimiento=false;flipCaptura.set({proteger:true});await q.pasos(800);
      while(flipCaptura.state().calibrando) await q.pasos(80); await q.pasos(800);
      cfg.fallaFoto=true;await q.foto();cfg.fallaFoto=false;await q.wait(600);
      const error=[track.getSettings().exposureCompensation,flipCaptura.state().proteger];
      cfg.fallaOrden=true;flipCaptura.set({proteger:true});await q.pasos(700);cfg.fallaOrden=false;
      const rechazo=[track.getSettings().exposureCompensation,flipCaptura.state().proteger];
      flipCaptura.set({proteger:true});await q.pasos(800);
      const tarea=cameraPhoto(); await q.wait(480);
      Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>'hidden'});
      document.dispatchEvent(new Event('visibilitychange'));await tarea;await q.wait(650);
      return {error,rechazo,oculta:track.getSettings().exposureCompensation,activa:flipCaptura.state().proteger};
    });
    assert.deepEqual(fallos,{error:[0,false],rechazo:[0,false],oculta:0,activa:false});
    assert.deepEqual(errors,[]);await context.close();
    const sin=await preparar(browser,false);
    const limitado=await sin.page.evaluate(async()=>{
      document.querySelector('#btnFilmFalso').click();
      const foto=await pruebaRango.foto();
      return [document.querySelector('#btnFilmProteger').hidden,flipCaptura.state().falsoColor,foto.origen,__flipSceneCameraState.tomas.length];
    });
    assert.deepEqual(limitado,[true,true,'sensor',1]);assert.deepEqual(sin.errors,[]);
    const respaldo=await sin.page.evaluate(async()=>{
      const ctxOriginal=HTMLCanvasElement.prototype.getContext;
      flipFilm.release();
      HTMLCanvasElement.prototype.getContext=function(tipo,...args) {
        return tipo==='webgl2' ? null : ctxOriginal.call(this,tipo,...args);
      };
      try {
        await pruebaRango.wait(80);flipCaptura.set({falsoColor:true});
        pruebaRango.render();return pruebaRango.sample(pruebaRango.cvs,320,320).gris;
      }finally{HTMLCanvasElement.prototype.getContext=ctxOriginal;}
    });
    assert.ok(respaldo[1]-respaldo[0]>40);await sin.context.close();
    const alta=await preparar(browser,true,{grisAlto:true});
    const grisAlto=await alta.page.evaluate(async()=>{
      const q=pruebaRango; q.render();
      const antes=q.sample(q.cvs,320,320).gris[1];
      flipCaptura.set({proteger:true});
      do {await q.pasos(80);} while(flipCaptura.state().calibrando);
      await q.pasos(900);
      const s=flipCaptura.state(), despues=q.sample(q.cvs,320,320).gris[1];
      return {antes,despues,ev:s.targetEv,clip:s.clipPct,fiable:s.crf.fiable,diagnostico:s.crf.fiable?undefined:s.crf};
    });
    console.log('GRIS ALTO',JSON.stringify(grisAlto));
    assert.equal(grisAlto.ev,-2);assert.ok(grisAlto.fiable && grisAlto.clip<.5);
    assert.ok(Math.abs(grisAlto.despues-grisAlto.antes)<=3,'parche claro a −2 EV');
    await alta.context.close();
    const contraluz=await preparar(browser,true,{contraluz:true});
    const par=await contraluz.page.evaluate(async()=>{
      const q=pruebaRango;flipCaptura.set({proteger:true});
      do {await q.pasos(80);} while(flipCaptura.state().calibrando);
      await q.pasos(850);await q.foto();
      const fija=flipCaptura.state().lastBracket;await q.pasos(850);
      __flipSceneCamera.movimiento=.14;await q.foto();
      return {fija:fija.modo,ev:[fija.evBase,fija.evBright],alineacion:fija.alineacion,
        movida:flipCaptura.state().lastBracket.modo};
    });
    console.log('CONTRALUZ',JSON.stringify(par));
    assert.deepEqual(par.ev,[-2,0]);assert.equal(par.fija,'horquilla');assert.equal(par.movida,'protegida');
    await contraluz.context.close();
    const local=await preparar(browser,true,{tonoLocal:.28});
    const espacial=await local.page.evaluate(async()=>{
      const q=pruebaRango,tr=vid.srcObject.getVideoTracks()[0];
      flipCaptura.set({proteger:true});await q.pasos(300);
      flipCaptura.set({proteger:false});await q.pasos(700);
      const cancelada=tr.getSettings().exposureCompensation===0 && !localStorage.getItem('flip.captura.crf');
      flipCaptura.set({proteger:true});
      do {await q.pasos(80);} while(flipCaptura.state().calibrando);
      await q.pasos(800);const {crf,targetEv}=flipCaptura.state(),gainEv=flipCaptura.active().camEv;
      flipCaptura.set({proteger:false});await q.pasos(700);
      flipCaptura.onRelease();flipCaptura.onTrack(tr);
      return {cancelada,fiable:crf.fiable,residuo:crf.residuoZonaEV,targetEv,gainEv,recarga:flipCaptura.state().crf.origen};
    });
    console.log('RESPUESTA LOCAL',JSON.stringify(espacial));
    assert.ok(espacial.cancelada && !espacial.fiable && espacial.residuo>.2);
    assert.ok(espacial.gainEv>=espacial.targetEv && espacial.gainEv<0);
    assert.equal(espacial.recarga,'generica');await local.context.close();
    const pobre=await preparar(browser,true,{estrecha:true});
    const crf=await pobre.page.evaluate(async()=>{
      flipCaptura.set({proteger:true}); do {await pruebaRango.pasos(80);} while(flipCaptura.state().calibrando); await pruebaRango.pasos(800); await pruebaRango.foto();return flipCaptura.state().lastBracket;
    });
    assert.equal(crf.crf?.origen,'generica',JSON.stringify(crf));
    const colgada=await pobre.page.evaluate(async()=>{
      const tr=vid.srcObject.getVideoTracks()[0];
      __flipSceneCamera.demoraOrden=1000;
      flipCaptura.set({proteger:false});await pruebaRango.wait(1200);
      return [tr.readyState,tr.getSettings().exposureCompensation,flipCaptura.state().proteger];
    });
    assert.deepEqual(colgada,['ended',0,false]);
    console.log('RESPALDOS',JSON.stringify({colgada,video:grabado,traslado:traslado.alineacion,espera:sinMeseta.msAsentar,crf:crf.crf,fallos,limitado,respaldo}));
    await interiorNatural(browser);await shutterDuringSweep(browser);await interior(browser);
    await calibracionNoBloquea(browser);await parTelefono(browser);
    console.log('CAPTURA PASS · '+ENGINE);
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
