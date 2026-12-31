// Cámara simulada para las pruebas: si existe window.__flipSceneCamera, getUserMedia
// devuelve un canvas.captureStream() que dibuja una escena de tests/scenes.js.
// Campos: scene, options, w, h, fps, freeze (segundos fijos), torch (LED simulado), con «rango»:
// inestable (la escena respira sin asentarse), fotoTelefono (fotos grandes con ruido, bandas y tono local),
// deny (número de solicitudes de vídeo que se rechazan antes de conceder), exclusive (como muchos
// teléfonos: no abre una cámara mientras otra sigue encendida), obedece ({ w, h }: el tope del sensor, acostado:
// la cámara entrega la medida y la cadencia que se le piden, al abrir y con applyConstraints, de pie como un teléfono).
(function () {
  'use strict';
  const cfg = window.__flipSceneCamera;
  if (!cfg || !navigator.mediaDevices) return;
  // WebKit recoge el envoltorio de navigator.mediaDevices si nadie lo sujeta, y con él lo que se le
  // haya asignado: se guarda una referencia para que la cámara simulada siga puesta.
  window.__flipSceneDevices = navigator.mediaDevices;
  const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  const state = window.__flipSceneCameraState = { opens: 0, live: 0, denied: 0, busy: 0, torch: [], facing: [], audioLive: 0 };
  // Escena óptica opcional. El ajuste reportado cambia antes de que los fotones cambien.
  const sensores = new WeakMap();
  if (cfg.rango) {
    state.ordenes = []; state.tomas = []; state.exposicion = [];
    window.ImageCapture = class {
      constructor(track) { this.track = track; this.shots=0; }
      async takePhoto() {
        const sensor = sensores.get(this.track);
        if (!sensor || this.track.readyState !== 'live') throw Error('Pista cerrada');
        await new Promise(ok => setTimeout(ok, cfg.fotoMs ?? 430));
        if (cfg.fallaFoto) throw Error('Captura interrumpida');
        const o = cfg.obturador;
        // (cuerpo manual) La toma con su ficha EXIF: el tiempo y el ISO que usó. Con «fotoAuto» la toma no
        // respeta la exposición manual: sale con la del automático (y su ficha lo dice).
        if (o && (o.exif || o.fotoAuto)) {
          const s = sensor.shutter, antes = { mode: s.mode, time: s.time, iso: s.iso };
          if (o.fotoAuto) Object.assign(s, { mode: 'continuous', time: 20, iso: 800 });
          // «tomaPegada» (como el teléfono): la toma usa el tiempo con que la pista ENTRÓ al manual desde continuo;
          // cambiado dentro del manual, el video lo sigue pero la toma no (el ISO sí).
          else if (o.tomaPegada && s.mode === 'manual' && s.tiempoToma != null) s.time = s.tiempoToma;
          const usado = { time: s.time, iso: s.mode === 'manual' ? s.iso : o.ajustesViejos ? 1600 : 800 };
          const c = document.createElement('canvas'), img = sensor.imagen(sensor.ev());
          c.width = img.width; c.height = img.height; c.getContext('2d').drawImage(img, 0, 0);
          Object.assign(s, antes);
          state.tomas.push({ ...usado, tiempo: performance.now() });
          const jpeg = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .95));
          return o.exif ? conExif(jpeg, usado.time / 10000, usado.iso) : jpeg;
        }
        const ev = sensor.ev();
        const segunda=++this.shots===2;
        const copia = sensor.imagen(ev, segunda ? Number(cfg.movimiento || 0) : 0,segunda);
        state.tomas.push({ ev, tiempo: performance.now(), lampara:sensor.lampara });
        if (cfg.fotoTelefono) return new Promise(ok => fotoDeTelefono(copia, segunda).toBlob(ok, 'image/jpeg', .92));
        return new Promise(ok => copia.toBlob(ok, 'image/png'));
      }
    };
  }
  // Ficha EXIF mínima (TIFF en orden Intel): tiempo de exposición (0x829A) e ISO (0x8827) en el IFD de Exif.
  async function conExif(blob, segundos, iso) {
    const b = new Uint8Array(await blob.arrayBuffer()), t = new DataView(new ArrayBuffer(64));
    t.setUint16(0, 0x4949); t.setUint16(2, 42, true); t.setUint32(4, 8, true);
    t.setUint16(8, 1, true); t.setUint16(10, 0x8769, true); t.setUint16(12, 4, true); t.setUint32(14, 1, true); t.setUint32(18, 26, true); t.setUint32(22, 0, true);
    t.setUint16(26, 2, true);
    t.setUint16(28, 0x829A, true); t.setUint16(30, 5, true); t.setUint32(32, 1, true); t.setUint32(36, 56, true);
    t.setUint16(40, 0x8827, true); t.setUint16(42, 3, true); t.setUint32(44, 1, true); t.setUint16(48, Math.round(iso), true);
    t.setUint32(52, 0, true); t.setUint32(56, Math.round(segundos * 1e6), true); t.setUint32(60, 1e6, true);
    const app1 = new Uint8Array(10 + 64);
    app1.set([0xFF, 0xE1, 0, 8 + 64, 0x45, 0x78, 0x69, 0x66, 0, 0]);
    app1.set(new Uint8Array(t.buffer), 10);
    return new Blob([b.subarray(0, 2), app1, b.subarray(2)], { type: 'image/jpeg' });
  }
  // Foto como la entrega un teléfono (fotoTelefono: veces el tamaño del visor): mucho más grande que
  // el visor, con ruido propio punto a punto, las bandas del parpadeo de las luces en otra fase en cada
  // toma y, en la clara, un mapa de tonos local que la comprime de un lado. Reducida sin promediar,
  // cada celda toma unos pocos puntos sueltos; reducida por área, queda la escena.
  function fotoDeTelefono(src, segunda) {
    const k = cfg.fotoTelefono, W = src.width * k, H = src.height * k;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.imageSmoothingEnabled = true; x.drawImage(src, 0, 0, W, H);
    const im = x.getImageData(0, 0, W, H), p = im.data, fase = segunda ? 2.1 : .4;
    let ruido = segunda ? 977 : 311;
    for (let y = 0; y < H; y++) {
      const banda = 1 + .03 * Math.sin(2 * Math.PI * 6.3 * y / H + fase);
      for (let i = 0; i < W; i++) {
        const local = segunda ? 2 ** (-.8 * i / W + .25 * Math.sin(3 * y / H)) : 1;
        ruido = (Math.imul(ruido, 1664525) + 1013904223) >>> 0;
        const n = ((ruido >>> 24) - 128) / 128 * 24, q = 4 * (y * W + i);
        for (let ch = 0; ch < 3; ch++) p[q + ch] = p[q + ch] * banda * local + n;
      }
    }
    x.putImageData(im, 0, 0);
    return c;
  }
  function sensorLineal(w, h, estrecha) {
    let inicial = 0, destino = 0, orden = -Infinity;
    const ev = () => {
      const t = Math.min(1, Math.max(0, (performance.now() - orden - 155) / 355));
      return inicial + (destino - inicial) * t;
    };
    const img = document.createElement('canvas'); img.width = w; img.height = h;
    const cx = img.getContext('2d'), pixels = cx.createImageData(w, h);
    const luz = new Uint16Array(w*h), lut = new Uint8Array((cfg.contraluz || cfg.grisAlto || cfg.interior) ? 8192 : 4096);
    for (let y=0; y<h; y++) for (let x=0; x<w; x++) {
      const a=x/w, b=y/h;
      let v=.17 + .09*Math.sin(a*47+b*17)*Math.cos(b*39-a*9) + .07*Math.sin(b*29+a*a*39);
      if (b>.82) v=.74+.10*Math.sin(a*13+b*7);
      if (b>=.2 && b<.25) v=1.08+(.61*(b-.2)/.05);
      if (b>.68 && b<.82) v=.008+.020*(b-.68)/.14;
      if (b>.45 && b<.55) v=.18;
      if (cfg.grisAlto || cfg.interior) {
        if(b>=.20 && b<.25) v=cfg.interior ? (a<.36 && b<.215 ? 3.2 : .75) : (b<.215 ? 3.2 : .75);
        if(Math.abs(a-.5)<.09 && Math.abs(b-.5)<.07) v=.79;
      }
      if (cfg.contraluz) {
        // Dos texturas fuera de la latitud compartida y una tercera visible en ambas fotos.
        const pattern=Math.sin(a*83+b*59)*Math.cos(a*23-b*77);
        if (a<.38) v=2.4+1.25*pattern;
        else if (a>.62) v=.065+.048*pattern;
        else v=.22+.11*pattern;
      }
      luz[y*w+x]=Math.round(2048*(estrecha ? .13+.04*Math.min(v,1) : v));
    }
    // Luz incidente → señal ya procesada (en unidades sRGB decodificadas).
    // Pie, medios y hombro reproducen la disparidad entre la mediana y las luces del barrido.
    const tone=[[0,0],[.030,0],[.045,.0161],[.06364,.0426],[.09,.0797],[.1273,.1093],
      [.18,.1629],[.1975,.1741],[.2793,.245],[.395,.264],[.559,.3075],[.79,.373],
      [.91,.61],[1.05,1],[2,1]];
    function encoded(light) {
      let k=1;
      while(k<tone.length-1 && tone[k][0]<light) k++;
      const [a,u]=tone[k-1], [b,v]=tone[k];
      const l=u+(v-u)*Math.min(1,(light-a)/(b-a));
      return Math.round(255*(l<=.0031308?12.92*l:1.055*l**(1/2.4)-.055));
    }
    // Escenas de obturación. El tiempo y la ganancia modifican los fotones antes de la respuesta tonal.
    const obt = cfg.obturador;
    const shutter = { mode: 'continuous', time: 20, iso: 800 };
    let serial = 0, cached = '';
    function shutterImage(valor) {
      const key = [obt.escena,valor,obt.ev,obt.ruido,shutter.mode,shutter.time,shutter.iso].join('|');
      if (cached === key && !obt.ruido && !['punto','codigos','gota'].includes(obt.escena)) return img;
      cached = key;
      const seconds = ((shutter.frameEnd ?? performance.now()) - (obt.inicio || 0)) / 1000;
      const dx = shutter.time / 10000 * (obt.vel || 90);
      const end = .20*w + seconds * (obt.vel || 90);
      // El automático puede usar una sensibilidad física distinta de la que publica.
      const autoIso = obt.autoIso || (obt.ajustesViejos ? 1600 : 800);
      const sensitivity = shutter.mode === 'manual' ? shutter.iso : autoIso;
      const gain = 2 ** (valor + (obt.ev || 0)) * shutter.time / 20 * sensitivity / autoIso;
      let seed = ++serial;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let v = .18;
        switch (obt.escena) {
          case 'rampa': v = x < w/2 ? .04 + .14*x/(w/2) : .18 + .82*(x-w/2)/(w/2); break;
          case 'A': v = x < w/2 ? 1.25 : 0; break;
          case 'B': v = x < w/2 ? 0 : 1.25; break;
          case 'blanco': v = 1.25; break;
          case 'luces': v = x < w/2 ? .95 : 1.05; break;
          case 'sombra': v = .035; break;
          case 'mediaLuz': v = (x < w/2 ? .95 : 1.05)/2 + .035/2; break;   // («luces» y «sombra» en un mismo negativo, a media luz cada una)
          case 'punto':
            if (Math.abs(y - h*.35) < 3) {
              // Tiempo dentro del punto de 4 px: integral de la intersección con el píxel.
              const travel = Math.max(0, Math.min(end,x+2) - Math.max(end-dx,x-2));
              v = .10 + 1.1 * travel / dx;
            } else if (y < h*.55) v = .10;
            break;
          case 'gota': {
            // (cuerpo manual) Una gota muy rápida y brillante: su estela mide velocidad × tiempo de exposición
            // (más su ancho de 4 px) y no sale nunca del cuadro, aunque sea la de 1/30.
            const largo = (obt.vel || 90) * (obt.tiempoMax || 1/30) + 4, x0 = .04*w, tramo = Math.max(1, .92*w - largo);
            const fin = x0 + largo + (seconds * (obt.vel || 90)) % tramo;
            if (Math.abs(y - h*.35) < 3) v = .10 + (obt.brillo || 8) * Math.max(0, Math.min(fin,x+2) - Math.max(fin-dx,x-2)) / Math.max(dx, 1e-3);
            else if (y < h*.55) v = .10;
            break;
          }
        }
        // Una carta de registro fuera de las áreas de medición conserva el encuadre de takePhoto.
        if (y < h*.08) v = .12 + .40 * (1+Math.sin(x*.17+y*.21));
        seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
        const n = (seed/4294967296 - .5)*(obt.ruido || 0);
        const k = 4*(y*w+x), code = obt.escena === 'codigos' ? Math.min(255,x + (serial % 3)) : lut[Math.max(0, Math.min(lut.length-1,Math.round(2048*(v*gain+n))))];
        pixels.data[k]=pixels.data[k+1]=pixels.data[k+2]=code; pixels.data[k+3]=255;
      }
      cx.putImageData(pixels,0,0); return img;
    }
    if (obt) for (let i=0;i<lut.length;i++) lut[i]=encoded(i/2048);
    let anterior = NaN, anteriorDx, anteriorFoto;
    return { ev, shutter, set(v) { inicial=ev(); destino=v; orden=performance.now(); },
      imagen(valor, dx=0, foto=false) {
        if (obt) return shutterImage(valor);
        if (!cfg.interior && anterior===valor && anteriorDx===dx && anteriorFoto===foto) return img;
        const newExposure=anterior!==valor || anteriorFoto!==foto;
        anterior=valor; anteriorDx=dx; anteriorFoto=foto;
        if (newExposure) for (let i=0; i<lut.length; i++) {
          const code=encoded(i/2048 * 2**valor);
          // El JPEG claro usa además un hombro distinto al del visor y de la primera toma.
          const shoulder=foto && !cfg.obturador ? .22*Math.max(0,code-175)*(255-code)/80 : 0;
          lut[i]=Math.round(code+shoulder);
        }
        const offset=Math.round(dx*w);
        // Un área con compresión local dependiente de EV comparte los mismos niveles de entrada
        // que el resto de la escena. Una única curva global no puede invertir ambos procesados.
        const localFactor=2**(-valor*(cfg.tonoLocal || 0));
        const seconds=performance.now()/1000, lampX=.24+.055*Math.cos(1.4*seconds),lampY=.60+.055*Math.sin(1.4*seconds);
        if(cfg.interior) this.lampara=[lampX,lampY];
        const screen=.24+.16*Math.sin(5.2*seconds);
        let noise=(Math.floor(seconds*1000)+113)>>>0;
        for (let y=0; y<h; y++) {
          const band=cfg.interior ? 1+.08*Math.sin(2*Math.PI*(107.3*seconds+3.4*y/h)) : 1;
          for (let x=0; x<w; x++) {
            const k=4*(y*w+x);
            let incident=luz[y*w+(x+offset)%w];
            if(cfg.interior) {
              if(x>.69*w && x<.90*w && y>.28*h && y<.43*h)
                incident=2048*((cfg.pantallaClara ? .88 : screen)+.05*Math.sin(x*.25+seconds*9));
              if(Math.abs(x/w-lampX)<.025 && Math.abs(y/h-lampY)<.035) incident=1650;
              if(cfg.escenaPlana) incident=2048*.79;
            }
            const local=x<w/2 && y<h/2 ? localFactor : 1;
            let g=lut[Math.min(lut.length-1,Math.round(incident*local*band))];
            if(cfg.interior) {
              noise=(Math.imul(noise,1664525)+1013904223)>>>0;
              g+=((noise>>>24)-128)/58;
            }
            pixels.data[k]=pixels.data[k+1]=pixels.data[k+2]=g; pixels.data[k+3]=255;
          }
        }
        cx.putImageData(pixels,0,0); return img;
      }
    };
  }
  navigator.mediaDevices.getUserMedia = async function (constraints) {
    if (!constraints || !constraints.video) {
      const audio = await real(constraints);
      audio.getAudioTracks().forEach(track => {
        state.audioLive++;
        const stop = track.stop.bind(track);
        let stopped = false;
        track.stop = () => { if (!stopped) { stopped = true; state.audioLive--; } stop(); };
      });
      return audio;
    }
    const live = window.__flipSceneCamera;
    if (live.deny > 0) {
      live.deny--;
      state.denied++;
      throw new DOMException('Permission denied', 'NotAllowedError');
    }
    if (live.exclusive && state.live > 0) {
      state.busy++;
      throw new DOMException('Could not start video source', 'NotReadableError');
    }
    let w = live.w || 640, h = live.h || 480, tasa = live.fps || 30;
    const pide = v => { const n = v && typeof v === 'object' ? v.exact ?? v.ideal : v; return Number.isFinite(n) ? n : 0; };
    const obedece = c => {
      const W = Math.min(live.obedece.w, pide(c.width) || w), H = Math.min(live.obedece.h, pide(c.height) || h);
      if (pide(c.width) && pide(c.height)) { w = Math.min(W, H); h = Math.max(W, H); if (live.obedece.acostado) [w, h] = [h, w]; }
      if (pide(c.frameRate)) tasa = Math.min(live.fps || 30, pide(c.frameRate));
    };
    if (live.obedece && constraints.video !== true) obedece(constraints.video);
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const started = performance.now();
    let alive = true, torch = false;
    const video = constraints.video === true ? {} : constraints.video;
    const wanted = video.facingMode;
    const facing = (wanted && (wanted.exact || wanted.ideal || wanted)) || 'user';
    const still = document.createElement('canvas');
    still.width = w; still.height = h;
    let stillKey = '', pulse = 0;
    const sensor = live.rango ? sensorLineal(w, h, live.estrecha) : null;
    const period = 1000 / (live.fps || 30);
    let previousSlot = -1, lastLongFrame = 0;
    const tick = () => {
      if (!alive || live.obedece) return;
      // «autoLento» (ms): el automático de un teléfono con poca luz, que alarga el cuadro; en manual manda su tiempo.
      const lento = live.obturador?.siempreLento || (live.obturador?.autoLento && sensor.shutter.mode === 'continuous' ? live.obturador.autoLento : 0);
      if (lento || (live.obturador?.cuadroLargo && sensor.shutter.mode === 'manual')) {
        const t = performance.now();
        if (t-lastLongFrame < (lento ? lento - 4 : sensor.shutter.time/10)) { requestAnimationFrame(tick); return; }
        lastLongFrame = t;
      } else lastLongFrame = performance.now();
      if (live.obturador?.reloj) {
        // La cámara tiene su reloj. Rasterizar una exposición por período, sin el segundo
        // muestreo independiente de captureStream(fps). Un período perdido sigue vacío.
        const slot = Math.floor((performance.now()-started)/period);
        if (slot === previousSlot) { requestAnimationFrame(tick); return; }
        previousSlot = slot;
        sensor.shutter.frameEnd = started+slot*period;
      }
      const now = window.__flipSceneCamera;
      const cola = sensor?.shutter.cola;
      while (cola?.length && cola[0].at <= performance.now()) Object.assign(sensor.shutter, cola.shift().cambio);
      // El LED simulado ilumina la escena: las pruebas ven la diferencia entre encendido y apagado.
      const options = torch ? { ...(now.options || {}), ...(now.torchOptions || {}) } : now.options;
      if (sensor) {
        const ev=sensor.ev();
        ctx.drawImage(sensor.imagen(now.visorOscuro ? Math.min(ev,now.evOscuro) : ev),0,0);
        // Escena que nunca se asienta: la parte baja respira despacio y sin parar (las luces altas,
        // arriba, quedan como están).
        if (now.inestable) {
          ctx.fillStyle = 'rgba(0,0,0,' + (now.inestable * (.5 + .5 * Math.sin(2 * Math.PI * performance.now() / 1600))) + ')';
          ctx.fillRect(0, Math.round(.3 * h), w, h);
        }
        ctx.fillStyle = (pulse ^= 1) ? '#000' : '#010101'; ctx.fillRect(0,0,1,1);
      } else if (now.freeze != null) {
        // Escena congelada: se pinta una vez y se reutiliza, para no cargar el coste a la app.
        const key = [now.scene, now.freeze, torch, JSON.stringify(options || {})].join('|');
        if (key !== stillKey) { stillKey = key; FlipScenes.draw(still.getContext('2d', { willReadFrequently: true }), w, h, now.scene, now.freeze, options); }
        ctx.drawImage(still, 0, 0);
        // Un píxel alterna para que el flujo siga entregando cuadros nuevos.
        ctx.fillStyle = (pulse ^= 1) ? '#000' : '#010101'; ctx.fillRect(0, 0, 1, 1);
      } else {
        FlipScenes.draw(ctx, w, h, now.scene, (performance.now() - started) / 1000, options);
      }
      requestAnimationFrame(tick);
    };
    tick();
    const stream = live.obturador?.reloj ? canvas.captureStream() : canvas.captureStream(live.obedece ? 0 : live.fps || 30);
    const track = stream.getVideoTracks()[0];
    if (live.obedece) {
      // La cámara con su propio reloj: un cuadro por período, numerado (window.__flipCuadroCamara).
      let n = -1;
      const paso = () => {
        if (!alive) return;
        const k = Math.floor((performance.now() - started) * tasa / 1000);
        if (k !== n) { n = k; window.__flipCuadroCamara = k; FlipScenes.draw(ctx, w, h, window.__flipSceneCamera.scene, k / tasa, window.__flipSceneCamera.options); track.requestFrame(); }
        setTimeout(paso, Math.max(1, (k + 1) * 1000 / tasa - (performance.now() - started)));
      };
      paso();
    }
    const stop = track.stop.bind(track);
    track.stop = () => { if (alive) { alive = false; state.live--; } stop(); };
    if (sensor) sensores.set(track,sensor);
    let applied = {}, evPedido = 0;
    track.getCapabilities = () => (live.torch && facing === 'environment' ? { torch: true, facingMode: [facing] } : { facingMode: [facing] });
    track.getSettings = () => ({ width: w, height: h, frameRate: tasa, facingMode: facing, torch });
    if (live.obedece) { const base = track.getCapabilities; track.getCapabilities = () => ({ ...base(), width: { min: 1, max: live.obedece.w }, height: { min: 1, max: live.obedece.h }, frameRate: { min: 1, max: live.fps || 30 } }); }
    if (sensor && live.controlEv !== false) {
      const base = track.getCapabilities, ajustes = track.getSettings;
      track.getCapabilities = () => ({...base(), exposureMode:['continuous'], exposureCompensation:{min:-4,max:4,step:1/6}});
      track.getSettings = () => ({...ajustes(), deviceId:'simulada-'+facing, exposureCompensation:evPedido, exposureMode:'continuous'});
    }
    if (live.obturador) {
      const caps = track.getCapabilities, settings = track.getSettings, o = live.obturador;
      // (cuerpo manual) «rangos»: los de un teléfono real (exposureTime 0,26–160000, iso 21–5333).
      track.getCapabilities = () => ({ ...caps(), exposureMode: o.manual ? ['continuous','manual'] : ['continuous'],
        ...(o.manual ? o.rangos || { exposureTime: {min: 1,max: o.cuadroLargo ? 160000 : 1000,step: 1}, iso: {min: o.cuadroLargo ? 21 : 20,max: 3200,step: 1} } : {}) });
      track.getSettings = () => {
        // «retraso»: lo publicado es lo pedido, aunque el sensor aún no lo aplique (como el teléfono).
        const s = sensor.shutter, r = o.retraso && s.pedido ? s.pedido : s, manual = r.mode === 'manual';
        const iso = o.ajustesViejos && !manual ? s.ultimoIso ?? 100 : r.iso;
        const exposureTime = o.ajustesViejos && !manual ? s.ultimoTiempo ?? 144 : r.time;
        return { ...settings(), exposureMode: o.ajustesViejos && manual ? 'none' : r.mode,
          iso, ...(o.sinTiempo ? {} : { exposureTime }) };
      };
    }
    // (como Chrome: lo pedido con { ideal } se lee de vuelta como el valor a secas)
    track.getConstraints = () => (live.obedece ? Object.fromEntries(Object.entries(applied || {}).map(([k, v]) => [k, v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).join() === 'ideal' ? v.ideal : v])) : applied);
    track.applyConstraints = async next => {
      applied = next || {};
      if (live.obedece) {
        const antes = w + 'x' + h; obedece(applied);
        (state.medidas ||= []).push([w, h, tasa]);
        if (antes !== w + 'x' + h) { canvas.width = w; canvas.height = h; }
      }
      if (live.obturador) {
        const a = Object.assign({}, applied, ...(applied.advanced || [])), o = live.obturador;
        let cambio = null;
        if (a.exposureMode === 'manual' && o.manual) cambio = { mode: 'manual', time: a.exposureTime, iso: a.iso || 800 };
        if (a.exposureMode === 'continuous') cambio = { mode: 'continuous', time: 20, iso: 800 };
        // «cuelga»: una orden manual que nunca resuelve (el controlador se quedó trabado).
        if (o.cuelga && cambio?.mode === 'manual') await new Promise(() => {});
        if (cambio) {
          // «tomaPegada»: el tiempo de la toma solo se renueva al entrar al manual tras ≥ 250 ms en continuo.
          const sh = sensor.shutter, ahora = performance.now();
          if (cambio.mode === 'continuous') { if (sh.ordenado !== 'continuous') sh.continuoDesde = ahora; }
          else if (sh.ordenado !== 'manual' && (sh.continuoDesde == null || ahora - sh.continuoDesde >= 250)) sh.tiempoToma = cambio.time;
          sh.ordenado = cambio.mode;
          if (cambio.mode === 'manual') Object.assign(sensor.shutter, { ultimoTiempo: cambio.time, ultimoIso: cambio.iso });
          // «retraso» (cuadros): la orden resuelve ya, pero el sensor la aplica cuadros después.
          if (o.retraso) { sensor.shutter.pedido = cambio; (sensor.shutter.cola ||= []).push({ at: performance.now() + o.retraso * period, cambio }); }
          else Object.assign(sensor.shutter, cambio);
          state.exposicion?.push({ t: performance.now(), ...cambio, pista: track.id });
        }
      }
      const exp = [...(applied.advanced || []),applied].find(x => x.exposureCompensation != null);
      if (sensor && exp) {
        const v=Number(exp.exposureCompensation);
        if (live.demoraOrden) await new Promise(ok=>setTimeout(ok,live.demoraOrden));
        if (v && live.fallaOrden) throw Error('Orden rechazada');
        if (track.readyState !== 'live') throw Error('Pista cerrada');
        evPedido=v; if (!(v>sensor.ev() && live.sinRespuesta)) sensor.set(v); state.ordenes.push({ev:v, tiempo:performance.now(), pista:track.id});
      }
      const last = (applied.advanced || []).filter(entry => 'torch' in entry).pop();
      if (last) {
        if (!track.getCapabilities().torch) throw new DOMException('torch not supported', 'OverconstrainedError');
        torch = !!last.torch;
        state.torch.push(torch);
      }
    };
    if (constraints.audio) {
      try { (await real({ audio: constraints.audio })).getAudioTracks().forEach(audio => stream.addTrack(audio)); } catch (_) {}
    }
    state.opens++; state.live++; state.facing.push(facing);
    return stream;
  };
})();
