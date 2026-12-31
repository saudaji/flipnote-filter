// Prueba el disparador, la imagen revelada, la pista y el carrete en una cámara de escena.
'use strict';
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { launch, openFlip, cierraPrimera, pickCamera, ENGINE } = require('./lib/harness.cjs');
const W = 240, H = 180, url = process.env.FLIP_URL;
const log = (name, result) => console.log('✓', name, JSON.stringify(result));
async function prepare(browser, w=W, h=H, fps=30) {
  const run = await openFlip(browser,{carrete:true,sceneCamera:{rango:true,w,h,fps,fotoMs:35,
    obturador:{manual:true,escena:'gris',reloj:fps===20}},context:{serviceWorkers:'block',viewport:{width:395,height:821}}});
  await cierraPrimera(run.page);
  await pickCamera(run.page, 'FILM', 'RETRATO400');
  await run.page.waitForFunction(() => window.flipObturador && !_flipPendingCamera('FILM'));
  await run.page.evaluate(async ({w,h}) => {
    FlipKit.select('FILM','RETRATO400'); FlipKit.hold();
    await flipFilm.ready('RETRATO400');
    const cfg = __flipSceneCamera.obturador;
    const wait = ms => new Promise(resolve => setTimeout(resolve,ms));
    const track = () => vid.srcObject.getVideoTracks()[0];
    const state = () => flipObturador.state();
    const until = async (fn,ms=4000) => {
      const deadline=performance.now()+ms;
      while (!await fn()) { if(performance.now()>deadline) throw Error('Tiempo agotado: '+fn); await wait(15); }
    };
    const cv = () => { const c=document.createElement('canvas'); c.width=w;c.height=h;return c; };
    const make = cv(), preview=make.getContext('2d',{willReadFrequently:true});
    // Un píxel de la pista corresponde a uno en el JPEG. El disparador, la GPU y el carrete son los de la app.
    const dims = _getFlipRecordDimensions;
    _getFlipRecordDimensions = (c,o) => o?.photo ? {width:w,height:h} : dims(c,o);
    const set = v => { const input=document.getElementById('filmVelocidad');input.value=v;input.dispatchEvent(new Event('input',{bubbles:true})); };
    const scene = async (name, changes={}) => {
      Object.assign(cfg,{escena:name,ev:0,ruido:0},changes);
      await wait(160);
    };
    const pintarVisor = () => renderFilm(vid,w,h,preview,camMirror(),camVariant,{outW:w,outH:h});
    const vis = () => { pintarVisor(); return preview.getImageData(0,0,w,h).data; };
    async function photo() {
      const blob=await cameraPhoto(); if(!blob) return null;
      const bmp=await createImageBitmap(blob), c=cv(), cx=c.getContext('2d');
      cx.drawImage(bmp,0,0); bmp.close(); return cx.getImageData(0,0,w,h).data;
    }
    const crop = (p, x0=.18, x1=.82, y0=.63, y1=.88, ch=1) => {
      const out=[];for(let y=Math.ceil(y0*h);y<y1*h;y++)for(let x=Math.ceil(x0*w);x<x1*w;x++)out.push(p[4*(y*w+x)+ch]);return out;
    };
    const mean = a=>a.reduce((s,v)=>s+v,0)/a.length;
    const difference = (a,b)=>mean(a.map((v,i)=>Math.abs(v-b[i])));
    const energy = p=>{
      const d=[];for(let y=Math.floor(.65*h);y<.88*h;y++)for(let x=30;x<w-30;x++){
        const i=4*(y*w+x)+1;d.push((p[i]-p[i+4])**2);
      }return mean(d);
    };
    const restored=()=>{const s=track().getSettings();if(s.exposureMode!=='continuous'||s.exposureCompensation!==0) throw Error('Exposición retenida '+JSON.stringify(s));};
    const count=async()=>(await flipCarrete.stats()).count;
    const click=async()=>{document.getElementById('btnCapture').click();await until(()=>!_photoBusy,10000);};
    const toggle = () => document.getElementById('btnFilmDoble').click();
    const pointer = type => document.getElementById('deckShutter').dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:11,isPrimary:true,button:0}));
    window.q={cfg,wait,track,state,until,set,scene,vis,photo,crop,mean,difference,energy,restored,count,click,toggle,pointer,pintarVisor,w,h};
  },{w,h});
  return run;
}

async function optical(page) {
  const initial = await page.evaluate(()=>[flipFilm.settings().velocidad,q.state().doble,document.querySelector('#btnFilmDoble').hidden]);
  assert.deepEqual(initial,[0,false,false]);
  const quiet = await page.evaluate(async()=>{
    const {set,photo,scene,crop,difference,energy,restored}=q;
    flipFilm.set({grain:false});await scene('rampa');set(0);const a=await photo();set(3);const b=await photo();
    const mae=difference(crop(a),crop(b));restored();
    await scene('gris',{ruido:.04});set(0);const single=energy(await photo());set(3);const slow=energy(await photo());
    await scene('gris');flipFilm.set({grain:true});set(0);const grainAuto=energy(await photo());set(3);const grainSlow=energy(await photo());
    restored();return {mae,single,slow,grainAuto,grainSlow,frames:q.state().lastShot.cuadros};
  });
  log('Escena quieta, ruido y energía del grano',quiet);assert.ok(quiet.mae<1);assert.ok(quiet.slow<quiet.single*.6);
  assert.ok(quiet.grainAuto>0 && Math.abs(quiet.grainSlow/quiet.grainAuto-1)<.1);
  for(const manual of [true,false]) {
    const trail=await page.evaluate(async manual=>{
      const {cfg,photo,set,scene,restored,w,h}=q;flipFilm.set({grain:false});
      await scene('punto',{manual,vel:90,inicio:performance.now()});set(4);
      const p=await photo(), levels=[];
      for(let x=0;x<w;x++) {let s=0;for(let y=Math.round(h*.35)-1;y<=Math.round(h*.35)+1;y++)s+=p[(y*w+x)*4+1]/3;levels.push(s);}
      const floor=q.mean(levels.slice(8,20)), peak=Math.max(...levels), threshold=floor+(peak-floor)*.12;
      const xs=levels.map((v,i)=>v>threshold?i:-1).filter(i=>i>=0);
      const length=xs.at(-1)-xs[0]+1, holes=length-xs.length;
      restored();return {length,holes,floor,peak,...q.state().lastShot};
    },manual);
    log('Barrido de 90 puntos en 1 s',trail);assert.ok(Math.abs(trail.length/90-1)<=.10);
    assert.equal(trail.manualUsado,manual);assert.ok(trail.peak-trail.floor>5);
    if(manual) {assert.equal(trail.holes,0);assert.ok(trail.hueco<.16);} else assert.ok(trail.hueco>.85);
  }
  const timing=await page.evaluate(async()=>{
    await q.scene('gris',{manual:true});const out={};
    for(const [key,stock] of [['negative','RETRATO400'],['reversal','VIVA50'],['mono','BNORTO80']]) {
      FlipKit.select('FILM',stock); FlipKit.hold();await flipFilm.ready(stock);
      const rows=[];
      for(const pos of [3,4,5]) {q.set(pos);const p=await q.photo();rows.push({rgb:[0,1,2].map(c=>q.mean(q.crop(p,.3,.7,.4,.7,c))),f:q.state().lastShot.recip});q.restored();}
      out[key]=rows;
    }
    return out;
  });
  log('Reciprocidad por emulsión',timing);
  const model=require('../docs/obturador.js');
  for(const [kind,[half,one,two]] of Object.entries(timing)) {
    assert.deepEqual(half.f,[1,1,1]);assert.deepEqual(one.f,[1,1,1]);assert.ok(half.rgb.every((v,i)=>Math.abs(v-one.rgb[i])<1));
    assert.ok(two.rgb.every((v,i)=>v<one.rgb[i]-1));assert.deepEqual(two.f,model.reciprocidad(kind,2));
    assert.ok(model.reciprocidad(kind,1.000001).every(f=>1-f<.000001));
  }
  await page.evaluate(async()=>{FlipKit.select('FILM','RETRATO400');FlipKit.hold();await flipFilm.ready('RETRATO400');});
}
async function ajustesViejos(page, escena='gris') {
  const out = await page.evaluate(async escena => {
    const {set, scene, photo, mean, difference, crop, track, restored, state} = q;
    await scene(escena, {ev:escena==='gris' ? -1.25 : 0, ajustesViejos:true, manual:true});
    flipFilm.set({grain:false});
    const readings = [], photos = [];
    for (const speed of [0,3,4,4,0]) {
      set(speed);
      const before = track().getSettings();
      photos.push(crop(await photo()));
      restored();
      const after = track().getSettings(), shot = speed ? state().lastShot : null;
      readings.push({speed, media:mean(photos.at(-1)), antes:[before.exposureTime,before.iso],
        despues:[after.exposureMode,after.exposureTime,after.iso], manual:shot?.manualUsado, luz:shot?.luz});
    }
    return {escena, readings, mae:photos.slice(1).map(p=>difference(p,photos[0]))};
  },escena);
  log('Ajustes obsoletos, AUTO → ½ → 1 → 1 → AUTO',out);
  assert.ok(out.mae.every(v=>v<1),'Diferencia de la foto quieta en niveles: '+out.mae);
  for(const v of out.readings.slice(1,4)) {
    assert.equal(v.manual,true);
    assert.equal(v.luz.modoReportado,'none');
    assert.ok(v.luz.auto>0 && v.luz.manual>0 && v.luz.ganancia>0);
  }
  assert.deepEqual(out.readings[0].antes,[144,100]);
  assert.notDeepEqual(out.readings[4].antes,[144,100]);
}

async function sinLuzManual(page) {
  const out=await page.evaluate(async()=>{
    const {track,scene,set,photo,restored,state,crop,difference}=q;
    const t=track(), caps=t.getCapabilities.bind(t);
    t.getCapabilities=()=>({...caps(),exposureTime:{min:1,max:1,step:1},iso:{min:20,max:20,step:1}});
    await scene('gris',{manual:true,ajustesViejos:true});flipFilm.set({grain:false});
    set(0);const auto=await photo();set(3);const lenta=await photo();restored();
    const shot=state().lastShot;
    return {mae:difference(crop(auto),crop(lenta)),respaldo:shot.luz.respaldoContinuo,manual:shot.manualUsado,hueco:shot.hueco};
  });
  log('Manual sin señal, retorno a continuo',out);
  assert.ok(out.mae<1 && out.respaldo && !out.manual && out.hueco===null);
}

async function cuadroLargo(page) {
  const out = await page.evaluate(async () => {
    const {scene,track} = q;
    await scene('rampa',{manual:true,cuadroLargo:true});
    const t=track(), range=t.getCapabilities().iso;
    const c=document.createElement('canvas');c.width=96;c.height=48;
    const ctx=c.getContext('2d',{willReadFrequently:true});
    function recorte() {
      ctx.drawImage(vid,0,0,96,48);
      const d=ctx.getImageData(0,0,96,48).data;
      let blancos=0;
      for(let i=0;i<d.length;i+=4) if(d[i+1]>=250) blancos++;
      return blancos/(d.length/4);
    }
    const frame=()=>new Promise((ok,no)=>{
      const h=vid.requestVideoFrameCallback((now,meta)=>{clearTimeout(timer);ok(meta.presentationTime ?? now);});
      const timer=setTimeout(()=>{vid.cancelVideoFrameCallback(h);no(Error('No llegó el cuadro largo'));},4500);
    });
    const auto=recorte(), rows=[];
    try {
      for(const ms of [125,500,1000,2000]) {
        await t.applyConstraints({advanced:[{exposureMode:'manual',exposureTime:ms*10,iso:range.min}]});
        await frame(); const a=await frame(), b=await frame();
        rows.push({ms,iso:t.getSettings().iso,intervaloMs:b-a,recorte:recorte()});
      }
    } finally {await t.applyConstraints({advanced:[{exposureMode:'continuous',exposureCompensation:0}]});}
    q.restored();return {auto,rows};
  });
  log('Cuadro único al ISO mínimo, intervalo y fracción recortada',out);
  for(const v of out.rows) {
    assert.ok(Math.abs(v.intervaloMs-v.ms)<Math.max(80,.15*v.ms));
    assert.ok(v.recorte>out.auto+.05);
  }
}

async function reposo(page) {
  const out=await page.evaluate(async()=>{
    const {set,scene,photo,track,toggle,pointer,until,state,wait}=q;
    set(0);await scene('gris');toggle();await photo();
    const tr=track();
    const pose=new Event('deviceorientation');Object.assign(pose,{alpha:0,beta:50,gamma:0});
    dispatchEvent(pose);
    flipRest.config({idle:450,warn:50,tick:40});
    await wait(650);
    const latente=state().tienePrimera && !flipRest.state().resting && track()===tr;
    // Al terminar la doble, el reposo vuelve a ser lícito. Separar las dos mediciones
    // para que el intervalo sin una toma entre ellas no duerma la cámara.
    flipRest.config({idle:60000});
    const doble=!!await photo();
    toggle();set(6);pointer('pointerdown');
    await until(()=>state().abierto);
    flipRest.config({idle:450});
    await wait(650);
    const abierta=state().abierto && !flipRest.state().resting && track()===tr;
    pointer('pointerup');await until(()=>!_photoBusy);
    await until(()=>flipRest.state().resting);
    return {latente,doble,abierta,liberada:tr.readyState==='ended'};
  });
  log('Reposo en tripié, latente y B',out);
  assert.deepEqual(out,{latente:true,doble:true,abierta:true,liberada:true});
}

async function doble(page) {
  const result=await page.evaluate(async()=>{
    const {scene,set,photo,crop,mean,toggle,vis,restored}=q;
    flipFilm.set({grain:false});set(0);await scene('blanco',{ev:-1});const ref=mean(crop(await photo()));
    await scene('A');toggle();if(await photo())throw Error('La primera toma llegó a JPEG');
    await scene('B');const live=vis();const output=await photo(), fuentes=q.state().lastShot.fuentes;
    const mid=p=>[mean(crop(p,.15,.35,.4,.65)),mean(crop(p,.65,.85,.4,.65))];
    toggle();FlipKit.select('FILM','VIVA50');FlipKit.hold();await flipFilm.ready('VIVA50');flipFilm.set({ev:1});await scene('luces'); const bright=mid(await photo());
    await scene('sombra');const dark=mid(await photo());
    toggle();await scene('luces');await photo();await scene('sombra');const linear=mid(await photo());toggle();
    await scene('mediaLuz');const unica=mid(await photo());
    flipFilm.set({ev:0});FlipKit.select('FILM','RETRATO400');FlipKit.hold();
    const mix=bright.map((v,i)=>(v+dark[i])/2);
    restored();return {ref,preview:mid(live),out:mid(output),fuentes,linear,unica,mix};
  });
  log('DOBLE frente a media luz y mezcla de copias',result);
  assert.deepEqual(result.fuentes,['sensor','sensor']);assert.ok(Math.abs(result.out[0]-result.out[1])<2);
  assert.ok(result.out.every(v=>Math.abs(v-result.ref)<4));assert.ok(result.preview.every((v,i)=>Math.abs(v-result.out[i])<4));
  // La doble suma LUZ, no copias: revelar una sola imagen con la luz media de las dos escenas da lo mismo, y queda lejísimos
  // del promedio de las dos copias. (Antes se comparaba la separación entre dos parches: dependía de la curva de VIVA50.)
  assert.ok(result.linear.every((v,i)=>Math.abs(v-result.unica[i])<4),'doble frente a una sola toma con la luz media: '+JSON.stringify([result.linear,result.unica]));
  assert.ok(result.linear.every((v,i)=>v-result.mix[i]>40),'no es el promedio de las copias');
  const pending=await page.evaluate(async()=>{
    const {scene,set,click,count,state,toggle,wait,until}=q;const start=await count();
    for(const cancel of ['tecla','pista','salida']) {
      await scene('A');set(0);if(!state().doble)toggle();await click();
      if(!state().tienePrimera || !state().memoriaGpu.exp1Bytes || await count()!==start)throw Error('Primera toma '+cancel);
      if(cancel==='tecla')toggle();
      if(cancel==='pista'){const old=vid.srcObject,newStream=await navigator.mediaDevices.getUserMedia({video:true});await flipCaptura.onRelease(old);stream=vid.srcObject=newStream;await vid.play();flipCaptura.onTrack(q.track());old.getTracks().forEach(t=>t.stop());await wait(120);}
      if(cancel==='salida'){FlipKit.select('DSI','STD');FlipKit.select('FILM','RETRATO400');FlipKit.hold();}
      if(state().tienePrimera || state().memoriaGpu.actualBytes || await count()!==start)throw Error('Cancelación '+cancel);
      q.restored();
    }
    if(!state().doble)toggle();set(0);await scene('A');
    __flipSceneCamera.fotoMs=200;
    const pending=click();await wait(50);toggle();await pending;__flipSceneCamera.fotoMs=35;
    if(state().tienePrimera || await count()!==start)throw Error('Cancelación durante takePhoto');
    toggle();set(3);await scene('A');await click();await scene('B');await click();
    await until(async()=>await count()===start+1);
    if(state().memoriaGpu.exp1Bytes || state().lastShot.fuentes.some(x=>x!=='obturador-1/2'))throw Error('DOBLE lenta');
    flipFavoritos.marcar(true);flipFavoritos.varios(true);await wait(100);
    const varios=[flipFavoritos.estado().varios,document.querySelector('#btnFilmDoble').hidden,state().doble];
    flipFavoritos.varios(false);q.restored();return {guardadas:(await count())-start,varios};
  });
  log('Carrete, cancelaciones y VARIOS',pending);assert.deepEqual(pending.varios,[true,true,false]);
}
async function bulb(page) {
  const out=await page.evaluate(async()=>{
    const {set,scene,pointer,until,state,wait,restored}=q;set(6);await scene('gris',{manual:true});
    flipEscucha.inject({});await flipEscucha.set(true,{mic:false});flipEscucha.golpe(true);await wait(30);
    pointer('pointerdown');const sound={max:document.querySelector('#filmVelocidad').max,ocupado:flipObturador.ocupado()};
    pointer('pointerup');await flipEscucha.set(false);await wait(30);
    pointer('pointerdown');pointer('pointerup');await until(()=>!_photoBusy);restored();
    pointer('pointerdown');await until(()=>state().abierto);await wait(4000);pointer('pointerup');await until(()=>!_photoBusy);
    const four=state().lastShot;restored();
    await q.until(async()=>await q.count()>0);const before=await q.count(), track=q.track();
    pointer('pointerdown');await until(()=>state().abierto);Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});
    document.dispatchEvent(new Event('visibilitychange'));delete document.visibilityState;pointer('pointerup');await until(()=>!_photoBusy);
    return {sound,four,cancelled:!state().abierto && !state().tienePrimera && await q.count()===before,
      mode:track.getSettings().exposureMode,ev:track.getSettings().exposureCompensation};
  });
  log('B, AL GOLPE y segundo plano',out);assert.equal(out.sound.max,'5');assert.equal(out.sound.ocupado,false);
  assert.equal(out.four.modo,'B');assert.ok(Math.abs(out.four.segundos-4)<.25);assert.ok(out.four.recip.every((v,i)=>v<require('../docs/obturador.js').reciprocidad('negative',2)[i]));
  assert.ok(out.cancelled);assert.equal(out.mode,'continuous');assert.equal(out.ev,0);
}
async function disparador(page) {
  // Punteros del navegador con su click residual. El mismo disparador debe seguir armando AL GOLPE.
  const before=await page.evaluate(async()=>{q.set(6);await q.scene('gris');return q.count();});
  const box=await page.locator('#deckShutter').boundingBox();
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();
  await page.waitForFunction(()=>flipObturador.state().cuadros>=2);
  await page.mouse.up();await page.waitForFunction(async n=>await q.count()===n+1,before);
  await page.evaluate(async()=>{flipEscucha.inject({});await flipEscucha.set(true,{mic:false});flipEscucha.golpe(true);});
  await page.locator('#deckShutter').click();
  assert.equal(await page.evaluate(()=>flipEscucha.state().armed),true);
  await page.evaluate(()=>flipEscucha.inject({beat:1}));
  await page.waitForFunction(async n=>await q.count()===n+2,before);
  const result=await page.evaluate(async()=>{await q.wait(180);q.restored();return {count:await q.count(),from:flipPhotoInfo().from,modo:q.state().lastShot.modo};});
  assert.equal(result.count,before+2);assert.equal(result.modo,'B');assert.ok(['sensor','video'].includes(result.from));
  log('Pulsación física y disparo al golpe',result);
}

async function longBulb(page) {
  const out=await page.evaluate(async()=>{
    const {set,scene,pointer,until,state,restored,wait,pintarVisor}=q;set(6);await scene('gris',{manual:true});
    const heap=()=>performance.memory?.usedJSHeapSize ?? null;const heapInicial=heap();let peakHeap=heapInicial, peak=0, early;
    pointer('pointerdown');await until(()=>state().abierto);
    const start=performance.now(), muestras=[];let siguiente=3000;
    while(_photoBusy && performance.now()-start<34000){
      if(state().abierto && state().cuadros) pintarVisor();
      if(performance.now()-start>=siguiente){muestras.push(heap());siguiente+=5000;}
      peak=Math.max(peak,state().memoriaGpu.actualBytes);if(heap()!=null) peakHeap=Math.max(peakHeap,heap());
      if(performance.now()-start>3000 && early==null)early=peak;
      await wait(35);
    }
    pointer('pointerup');restored();return {peak,early,heapInicial,peakHeap,muestras,texturePeak:state().memoriaGpu.picoBytes,...state().lastShot,bytesFinales:state().memoriaGpu.actualBytes};
  });
  log('B al tope de 30 s',out);assert.equal(out.modo,'B');assert.equal(out.segundos,30);assert.ok(out.cuadros>60);
  assert.ok(out.early>0 && out.peak===out.early && out.bytesFinales===0);
  if(out.heapInicial!=null) {
    assert.ok(out.peakHeap-out.heapInicial < 32*1024**2, 'Pico del heap durante B');
    assert.ok(out.muestras.at(-1)-out.muestras[0] < 16*1024**2, 'Crecimiento del heap entre 3 y 28 s');
  }
}
// La referencia es la radiancia calculada en doble precisión desde cada cuadro realmente subido.
async function precision(page) {
  const result=await page.evaluate(async()=>{
    const {w,h,scene,set,pointer,until,state}=q;
    await scene('codigos',{manual:false});set(6);
    const gl=flipFilm.gl(), fbo=gl.createFramebuffer(), expected=new Float64Array(w);
    const row=new Uint8Array(w*4), linear=new Float32Array(w*4), lut=flipCaptura.crf();
    const upload=gl.texImage2D, capture=flipObturador.capturarFoto;
    let n=0, measured;
    function read(tex,type,out) {
      const prev=gl.getParameter(gl.FRAMEBUFFER_BINDING);
      gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);
      gl.readPixels(0,h>>1,w,1,gl.RGBA,type,out);gl.bindFramebuffer(gl.FRAMEBUFFER,prev);
    }
    gl.texImage2D=function(...args){
      upload.apply(this,args);
      if(args.at(-1)!==vid || !state().abierto)return;
      read(gl.getParameter(gl.TEXTURE_BINDING_2D),gl.UNSIGNED_BYTE,row);
      for(let x=0;x<w;x++)expected[x]+=lut[row[4*(camMirror()?w-1-x:x)]];
      if(++n===60)queueMicrotask(()=>pointer('pointerup'));
    };
    flipObturador.capturarFoto=async ctx=>{
      const shot=await capture(ctx);if(!shot)return shot;
      read(shot.hdr.accumTex,gl.FLOAT,linear);
      const ix=Array.from({length:w-2},(_,i)=>i+1).sort((a,b)=>expected[a]-expected[b]);
      let inversions=0,collisions=0,abs=0,ref=0;
      for(let i=1;i<ix.length;i++){
        const a=ix[i-1],b=ix[i];
        if(expected[b]-expected[a]>n*.00005){
          if(linear[4*b]<linear[4*a])inversions++;
          if(linear[4*b]===linear[4*a])collisions++;
        }
        if(expected[b]/n<.03){abs+=Math.abs(linear[4*b]-expected[b]/n);ref+=expected[b]/n;}
      }
      measured={n,inversions,collisions,shadowError:abs/ref,glError:gl.getError()};
      return shot;
    };
    try {pointer('pointerdown');await until(()=>!_photoBusy,8000);q.restored();return measured;}
    finally {pointer('pointerup');gl.texImage2D=upload;flipObturador.capturarFoto=capture;gl.deleteFramebuffer(fbo);}
  });
  log('60 cuadros reales, rampa y sombras RGBA16F',result);
  assert.equal(result.n,60);assert.equal(result.inversions,0);assert.equal(result.collisions,0);
  assert.equal(result.glError,0);assert.ok(result.shadowError<.01);
}

async function composicion(page) {
  const out=await page.evaluate(async()=>{
    const {scene,set,photo,toggle,vis,crop,mean,wait,state}=q;
    flipFilm.set({grain:false,resplandor:3,difusion:2});
    flipGestos.zoom(2,{x:.35,y:.6});
    await scene('rampa');set(0);const normal=await photo();set(3);const slow=await photo();
    const zoom=q.difference(crop(normal),crop(slow));
    flipGestos.zoom(1);set(5);await scene('A');toggle();await photo();set(3);await scene('B');
    // Revelar el visor con la segunda toma abierta y compararlo con el JPEG que se guarda.
    const completing=photo();
    await q.until(()=>state().abierto && state().cuadros>=5);
    const preview=vis(), final=await completing;
    const halves=p=>[mean(crop(p,.2,.35)),mean(crop(p,.65,.8))];
    toggle();set(0);q.restored();
    return {zoom,preview:halves(preview),final:halves(final),error:flipFilm.gl().getError()};
  });
  log('Óptica, zoom y dos tiempos en el mismo negativo',out);
  assert.ok(out.zoom<1);assert.equal(out.error,0);assert.ok(out.preview.every((v,i)=>Math.abs(v-out.final[i])<4));
  assert.ok(Math.abs(out.final[0]-out.final[1])>2);
}

async function fallbacks(page) {
  const out=await page.evaluate(async()=>{
    const {scene,photo,set,state,until,restored}=q;
    await scene('gris',{manual:false,sinTiempo:true});set(1);await photo();
    const missing=state().lastShot.hueco;
    await scene('gris',{manual:true,sinTiempo:false});set(5);
    const tr=q.track(), result=photo();await until(()=>state().abierto);
    tr.dispatchEvent(new Event('ended')); const cancelled=(await result)===null;
    restored();return {missing,cancelled,open:state().abierto,pending:state().tienePrimera};
  });
  assert.deepEqual(out,{missing:null,cancelled:true,open:false,pending:false});log('Tiempo no informado y pérdida de pista',out);
}
async function baseline(browser) {
  // El banco llama directamente a renderFilm y compara dos aplicaciones coherentes en la misma GPU.
  // (las huellas son las del FILM anterior: con FILM 83 apagado no puede cambiar ni un punto)
  const run=await openFlip(browser,{setupContext:c=>c.addInitScript(()=>{globalThis.FLIP_FILM83=false;}),sceneCamera:{scene:'roomLit',w:640,h:360,fps:30,freeze:1},context:{serviceWorkers:'block'}});
  const {page,context,errors}=run;
  await cierraPrimera(page);
  await pickCamera(page, 'FILM', 'RETRATO400');
  await page.waitForFunction(() => window.flipObturador && !_flipPendingCamera('FILM'));
  async function measure(){
    return page.evaluate(async()=>{
      FlipKit.select('FILM','RETRATO400');FlipKit.hold();await flipFilm.ready('RETRATO400');
      const src=FlipKit.paint('roomLit',1,{w:640,h:360});
      const dest=document.createElement('canvas');dest.width=640;dest.height=360;
      const cx=dest.getContext('2d',{willReadFrequently:true}), laps=[];
      const sleep=ms=>new Promise(ok=>setTimeout(ok,ms)), period=1000/30;
      for(let i=0;i<100;i++){
        const t=performance.now();renderFilm(src,640,360,cx,false,'RETRATO400',{});
        cx.getImageData(320,180,1,1);const d=performance.now()-t;
        if(i>=40)laps.push(d);await sleep(Math.max(0,period-d));
      }
      const lut=Float32Array.from({length:256},(_,i)=>(i/255)**2.2);
      const other=document.createElement('canvas');other.width=640;other.height=360;
      const dark=other.getContext('2d');dark.drawImage(src,0,0);dark.fillStyle='rgba(0,0,0,.5)';dark.fillRect(0,0,640,360);
      const hashes=[], cubre=[], mono=[];
      // (v153: el grano de las de color cambió a propósito; aquí se compara la imagen de color sin grano y,
      //  con su grano de siempre, una de blanco y negro)
      for(const base of [{camEv:-1,crf:lut},{hdr:{dark:other,bright:src,lut,gainDark:2,gainBright:1}}])for(const opts of [{...base,grain:false},{...base,stock:'BNORTO80',grain:true}]){
        if(!flipFilm.develop(src,{...opts,seed:7.31}))throw Error('Sin GPU');
        const bytes=flipFilm.read().data.slice();
        // (v169: las sombras de color ganaron croma a propósito; la de color se compara de los medios hacia
        //  arriba, donde ese cambio no llega. v172: el negro de laboratorio del blanco y negro baja lo que queda
        //  por debajo del gris medio, así que la de blanco y negro se compara igual, de los medios hacia arriba)
        {let quedan=0;for(let i=0;i<bytes.length;i+=4){if(((54*bytes[i]+183*bytes[i+1]+19*bytes[i+2])>>8)<128)bytes[i]=bytes[i+1]=bytes[i+2]=bytes[i+3]=0;else quedan++;}if(!opts.stock)cubre.push(quedan/(bytes.length/4));else mono.push(quedan/(bytes.length/4));}
        hashes.push(Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join(''));
      }
      laps.sort((a,b)=>a-b);
      return {p50:laps[30],p95:laps[56],mean:laps.reduce((a,b)=>a+b)/laps.length,tarde:laps.filter(v=>v>period).length,n:laps.length,hashes,cubre,mono};
    });
  }
  try{
    const after=await measure();
    const ref = process.env.FLIP_ANTES || 'b62dcc9';  // v139, la última versión sin obturador
    const origin = new URL(url || page.url()).origin;
    const types = { js: 'text/javascript', css: 'text/css', html: 'text/html' };
    const reference = new Map();
    await context.route(target => target.origin === origin &&
      (target.pathname === '/' || /[.](js|css|html)$/.test(target.pathname)), route => {
      const name = new URL(route.request().url()).pathname.slice(1) || 'index.html';
      if (!reference.has(name)) {
        try {
          reference.set(name, execFileSync('git', ['show', ref + ':docs/' + name],
            { maxBuffer: 5 << 20, stdio: ['ignore', 'pipe', 'ignore'] }));
        } catch (_) { reference.set(name, null); }
      }
      const body = reference.get(name);
      return body ? route.fulfill({ body, contentType: types[name.split('.').at(-1)] + '; charset=utf-8' })
        : route.fulfill({ status: 404 });
    });
    await page.reload();await page.locator('#btnSplashOriginal').click();await page.waitForFunction(()=>vid.videoWidth>0);
    assert.equal(await page.evaluate(()=>typeof flipObturador),'undefined');
    const before=await measure();log('AUTO a 30 fps y hashes PROTEGER/horquilla',{before,after});
    assert.deepEqual(before.hashes,after.hashes);assert.ok(after.cubre.length===2&&after.cubre.every(v=>v>=0.4),'la comparación de color cubre al menos el 40 % del cuadro');assert.ok(after.mono.length===2&&after.mono.every(v=>v>=0.3),'la comparación de blanco y negro cubre al menos el 30 % del cuadro: '+after.mono);assert.ok(after.tarde<=before.tarde);assert.deepEqual(errors,[]);
  }finally{await context.close();}
}


async function sinFlotantes(browser) {
  const {context,page,errors}=await openFlip(browser,{boot:false,sceneCamera:{rango:true,w:240,h:180},context:{serviceWorkers:'block'}});
  try {
    await page.addInitScript(()=>{
      const proto=WebGL2RenderingContext.prototype, original=proto.getExtension;
      proto.getExtension=function(name){return /EXT_color_buffer_(half_)?float/.test(name) ? null : original.call(this,name);};
      localStorage.setItem('flip.film',JSON.stringify({v:2,velocidad:6}));
    });
    await page.reload();await page.locator('#btnSplashOriginal').click();await page.waitForFunction(()=>vid.videoWidth>0);
    await cierraPrimera(page);
    await pickCamera(page, 'FILM', 'RETRATO400');
    await page.waitForFunction(() => window.flipObturador && !_flipPendingCamera('FILM'));
    const result=await page.evaluate(async()=>{
      FlipKit.select('FILM','RETRATO400');FlipKit.hold();await flipFilm.ready('RETRATO400');
      return {float:flipFilm.admiteHorquilla(),doble:!document.getElementById('btnFilmDoble').hidden,
        velocidad:!document.getElementById('filmVelocidad').closest('.film-ctrl-row').hidden,ofrece:flipObturador.quiereCaptura(),foto:!!await cameraPhoto()};
    });
    log('Pista sin texturas flotantes',result);
    assert.deepEqual(result,{float:false,doble:false,velocidad:false,ofrece:false,foto:true});assert.deepEqual(errors,[]);
  }finally{await context.close();}
}

async function main() {
  const browser=await launch();try {
    const select=process.argv.slice(2), all=!select.length;
    for(const [name,fn] of Object.entries({optical,ajustesViejos,rampaMedida:page=>ajustesViejos(page,'rampa'),sinLuzManual,cuadroLargo,reposo,doble,composicion,bulb,disparador,precision,fallbacks,longBulb})) {
      if(!all && !select.includes(name))continue;
      const {page,context,errors}=await (name==='longBulb' ? prepare(browser,1280,720) : prepare(browser,W,H,name==='optical'?20:30));
      try {await fn(page);assert.deepEqual(errors,[]);} finally {await context.close();}
    }
    if(all || select.includes('sinFlotantes'))await sinFlotantes(browser);
    if(all || select.includes('baseline'))await baseline(browser);
    console.log('OBTURADOR PASS · '+ENGINE);
  }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
