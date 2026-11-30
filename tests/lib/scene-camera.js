// Cámara simulada para las pruebas: si existe window.__flipSceneCamera, getUserMedia
// devuelve un canvas.captureStream() que dibuja una escena de tests/scenes.js.
// Campos: scene, options, w, h, fps, freeze (segundos fijos), torch (LED simulado),
// deny (número de solicitudes de vídeo que se rechazan antes de conceder), exclusive (como muchos
// teléfonos: no abre una cámara mientras otra sigue encendida).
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
    state.ordenes = []; state.tomas = [];
    window.ImageCapture = class {
      constructor(track) { this.track = track; }
      async takePhoto() {
        const sensor = sensores.get(this.track);
        if (!sensor || this.track.readyState !== 'live') throw Error('Pista cerrada');
        await new Promise(ok => setTimeout(ok, cfg.fotoMs ?? 430));
        if (cfg.fallaFoto) throw Error('Captura interrumpida');
        const ev = sensor.ev();
        const copia = sensor.imagen(ev, ev > 0 ? Number(cfg.movimiento || 0) : 0);
        state.tomas.push({ ev, tiempo: performance.now() });
        return new Promise(ok => copia.toBlob(ok, 'image/png'));
      }
    };
  }
  function sensorLineal(w, h, estrecha) {
    let inicial = 0, destino = 0, orden = -Infinity;
    const ev = () => {
      const t = Math.min(1, Math.max(0, (performance.now() - orden - 155) / 355));
      return inicial + (destino - inicial) * t;
    };
    const img = document.createElement('canvas'); img.width = w; img.height = h;
    const cx = img.getContext('2d'), pixels = cx.createImageData(w, h);
    const luz = new Uint16Array(w*h), lut = new Uint8Array(4096);
    for (let y=0; y<h; y++) for (let x=0; x<w; x++) {
      const a=x/w, b=y/h;
      let v=.17 + .09*Math.sin(a*47+b*17)*Math.cos(b*39-a*9) + .07*Math.sin(b*29+a*a*39);
      if (b>=.2 && b<.25) v=1.08+(.61*(b-.2)/.05);
      if (b>.68 && b<.82) v=.006+.023*(b-.68)/.14;
      if (b>.45 && b<.55) v=.18;
      luz[y*w+x]=Math.round(2048*(estrecha ? .13+.04*Math.min(v,1) : v));
    }
    let anterior = NaN, anteriorDx;
    return { ev, set(v) { inicial=ev(); destino=v; orden=performance.now(); },
      imagen(valor, dx=0) {
        if (anterior===valor && anteriorDx===dx) return img;
        anterior=valor; anteriorDx=dx;
        for (let i=0; i<lut.length; i++) {
          const v=Math.min(1,i/2048 * 2**valor);
          lut[i]=v<.030 ? 0 : Math.round(255*(1.055*v**(1/2.4)-.055));
        }
        const offset=Math.round(dx*w);
        for (let y=0; y<h; y++) for (let x=0; x<w; x++) {
          const k=4*(y*w+x), g=lut[luz[y*w+(x+offset)%w]];
          pixels.data[k]=pixels.data[k+1]=pixels.data[k+2]=g; pixels.data[k+3]=255;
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
    const w = live.w || 640, h = live.h || 480;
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
    const tick = () => {
      if (!alive) return;
      const now = window.__flipSceneCamera;
      // El LED simulado ilumina la escena: las pruebas ven la diferencia entre encendido y apagado.
      const options = torch ? { ...(now.options || {}), ...(now.torchOptions || {}) } : now.options;
      if (sensor) {
        ctx.drawImage(sensor.imagen(sensor.ev()),0,0);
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
    const stream = canvas.captureStream(live.fps || 30);
    const track = stream.getVideoTracks()[0];
    const stop = track.stop.bind(track);
    track.stop = () => { if (alive) { alive = false; state.live--; } stop(); };
    if (sensor) sensores.set(track,sensor);
    let applied = {}, evPedido = 0;
    track.getCapabilities = () => (live.torch && facing === 'environment' ? { torch: true, facingMode: [facing] } : { facingMode: [facing] });
    track.getSettings = () => ({ width: w, height: h, frameRate: live.fps || 30, facingMode: facing, torch });
    if (sensor && live.controlEv !== false) {
      const base = track.getCapabilities, ajustes = track.getSettings;
      track.getCapabilities = () => ({...base(), exposureMode:['continuous'], exposureCompensation:{min:-4,max:4,step:1/6}});
      track.getSettings = () => ({...ajustes(), deviceId:'simulada-'+facing, exposureCompensation:evPedido, exposureMode:'continuous'});
    }
    track.getConstraints = () => applied;
    track.applyConstraints = async next => {
      applied = next || {};
      const exp = [...(applied.advanced || []),applied].find(x => x.exposureCompensation != null);
      if (sensor && exp) {
        const v=Number(exp.exposureCompensation);
        if (live.demoraOrden) await new Promise(ok=>setTimeout(ok,live.demoraOrden));
        if (v && live.fallaOrden) throw Error('Orden rechazada');
        if (track.readyState !== 'live') throw Error('Pista cerrada');
        evPedido=v; if (!(v>0 && live.sinRespuesta)) sensor.set(v); state.ordenes.push({ev:v, tiempo:performance.now(), pista:track.id});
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
