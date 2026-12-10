// DREAMCAM · óptica en luz lineal, delante de FILM o de un look de CLON.
(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const panel = $('filmEditPanel'), toggle = $('btnFilmDream'), off = $('btnDreamOff');
  const focus = $('dreamFocus'), sweep = $('dreamSweep'), flare = $('dreamFlare');
  const times = Object.freeze([
    { id: '1/4', label: '1/4 S', ms: 250 },
    { id: '1/2', label: '1/2 S', ms: 500 },
    { id: '1s', label: '1 S', ms: 1000 },
    { id: '2s', label: '2 S', ms: 2000 },
    { id: '4s', label: '4 S', ms: 4000 },
  ]);
  let enabled = false, previousSection;
  const available = () => camMode === 'foto' && activeTab === 'cam' && !window.flipPortal?.active &&
    (camFamily === 'FILM' || camFamily === 'CLON' && !!window.flipClonFilm?.capturaActiva());
  const blocked = () => !!window.flipFavoritos?.estado().varios;
  const active = () => enabled && available() && !blocked();
  const settings = () => ({ focus: +focus.value / 10, sweep: times[+sweep.value], flare: +flare.value / 10 });

  // Sus mandos (ENFOQUE, BARRIDO, DESTELLO y APAGAR): la sección CUERPO, con la tira desde el principio.
  function mandos() {
    window.flipConsole?.section('film-body');
    panel.scrollLeft = 0;
  }
  function sync() {
    const on = active(), wasOn = panel.hasAttribute('data-dream');
    toggle.hidden = !available();
    toggle.disabled = blocked();
    toggle.setAttribute('aria-pressed', String(on));
    const label = on ? 'DREAMCAM encendido · Abrir sus mandos' : 'DREAMCAM · Encender y abrir sus mandos';
    if (toggle.getAttribute('aria-label') !== label) toggle.setAttribute('aria-label', label);
    if (off && off.hidden === on) off.hidden = !on;
    if (on === wasOn) return;
    if (on) previousSection = $('palettes').dataset.sec;
    panel.toggleAttribute('data-dream', on);
    for (const row of panel.querySelectorAll('[data-dream-control]')) row.hidden = !on;
    window.flipFilmCuerpo?.dreamFocus(on);
    if (on) mandos();
    else window.flipConsole?.section(previousSection || 'cam');
  }

  // DREAMCAM no es un interruptor: tocarlo apagado lo enciende y abre sus mandos; encendido, solo lleva a sus
  // mandos (volver a tocarlo para seguir ajustando ya no lo apaga). Apagarlo es APAGAR, junto a sus mandos.
  toggle.addEventListener('click', () => {
    if (!available() || blocked() || window.flipObturador?.ocupado()) return;
    if (enabled) { mandos(); return; }
    if (!window.flipFilm?.gl()) return;
    enabled = true;
    window.flipObturador?.syncDream();
  });
  off?.addEventListener('click', () => {
    if (!enabled || !available() || blocked() || window.flipObturador?.ocupado()) return;
    enabled = false;
    window.flipObturador?.syncDream();
  });

  function labels() {
    const strength = (value, zero, max) => value === 0 ? zero : value < .4 ? 'SUAVE' : value < .7 ? 'MEDIO' : max;
    const { focus: f, sweep: time, flare: d } = settings();
    $('vDreamFocus').textContent = strength(f, 'NÍTIDO', 'SOÑADO');
    $('vDreamSweep').textContent = time.label;
    $('vDreamFlare').textContent = strength(d, 'NO', 'ALTO');
  }
  for (const control of [focus, sweep, flare]) control.addEventListener('input', labels);

  // La guía usa la placa clara de DOBLE, junto al disparador en las dos pieles.
  const style = document.createElement('style');
  style.textContent = `
    #dreamGuide[hidden] { display: none; }
    #dreamGuide {
      position: absolute; z-index: 6; bottom: calc(100% + 5px); left: 50%;
      transform: translateX(-50%); width: min(252px, 75vw); padding: 9px 11px 8px;
      box-sizing: border-box; border-radius: 11px; background: #F4F1EA; color: #15160F;
      font: 800 12px/1.25 var(--si-fuente, var(--font-ui, system-ui)); text-align: left;
      letter-spacing: .045em; box-shadow: 0 2px 6px #0005; pointer-events: none;
    }
    #dreamGuide strong { display: flex; justify-content: space-between; align-items: baseline; gap: 5px; }
    #dreamGuide small { display: block; margin: 4px 0 6px; font: 700 9px/1.2 var(--font-ui, system-ui); }
    #dreamGuideTime { font-variant-numeric: tabular-nums; white-space: nowrap; }
    #dreamGuideTrack { display: block; height: 3px; overflow: hidden; background: #15160F25; border-radius: 2px; }
    #dreamGuideFill { display: block; height: 100%; background: #BB452A; transform-origin: left center; }
  `;
  document.head.appendChild(style);
  let guide, count, fill, animation = 0;

  function updateGuide(job) {
    cancelAnimationFrame(animation);
    if (!job) {
      if (guide) guide.hidden = true;
      return;
    }
    if (!guide) {
      guide = document.createElement('span');
      guide.id = 'dreamGuide';
      guide.innerHTML = '<strong><span>MUEVE LA CÁMARA</span><span id="dreamGuideTime" aria-hidden="true"></span></strong>' +
        '<small>O QUÉDATE QUIETO Y DEJA QUE PASE EL MOVIMIENTO</small><span id="dreamGuideTrack" aria-hidden="true"><span id="dreamGuideFill"></span></span>';
      guide.setAttribute('role', 'status');
      $('deckShutter').appendChild(guide);
      count = $('dreamGuideTime');
      fill = $('dreamGuideFill');
    }
    guide.hidden = false;
    const paint = now => {
      const remaining = Math.max(0, job.start == null ? job.vel.ms : job.vel.ms - (now - job.start));
      const label = (Math.ceil(remaining / 100) / 10).toFixed(1) + ' S';
      if (count.textContent !== label) count.textContent = label;
      fill.style.transform = 'scaleX(' + remaining / job.vel.ms + ')';
      animation = requestAnimationFrame(paint);
    };
    paint(performance.now());
  }

  // La rodilla lee el canal más alto de la escena decodificada; la ganancia es
  // común a los tres canales. Se aplica a cada cuadro antes de sumarlo.
  const recovery = `
    vec3 recoverLight(vec3 light) {
      float level = max(light.r, max(light.g, light.b));
      return light * (1. + 7. * smoothstep(.8, 1., level));
    }`;
  const FRAG = `#version 300 es
    precision highp float;
    in vec2 vUv; out vec4 o;
    uniform sampler2D uScene;`;
  // Dos pasos separables sobre luz de escena. La escala reducida conserva el radio óptico
  // entre pantallas y resoluciones, sin pasar la señal por una curva gamma.
  const FOCUS = FRAG + `
    uniform vec2 uStep;
    uniform float uSigma;
    void main() {
      vec3 sum = vec3(0.); float norm = 0.;
      for (int i = -10; i <= 10; i++) {
        float k = float(i) / uSigma, weight = exp(-.5 * k * k);
        sum += weight * texture(uScene, vUv + float(i) * uStep).rgb;
        norm += weight;
      }
      o = vec4(sum / norm, 1.);
    }`;
  const LIGHTS = FRAG + `
    uniform vec2 uStep;
    vec3 highlight(vec2 position) {
      vec3 light = max(vec3(0.), texture(uScene, position).rgb);
      float level = max(light.r, max(light.g, light.b));
      return light * smoothstep(.13, .52, level);
    }
    void main() {
      vec2 d = uStep * .25;
      vec3 selected = .25 * (highlight(vUv - d) + highlight(vUv + d)
        + highlight(vUv + vec2(d.x, -d.y)) + highlight(vUv + vec2(-d.x, d.y)));
      o = vec4(pow(clamp(selected / 8., 0., 1.), vec3(1. / 2.2)), 1.);
    }`;
  const COMBINE = FRAG + `
    uniform sampler2D uHalo;
    uniform float uAmount, uEncoding;
    void main() {
      vec3 halo = texture(uHalo, vUv).rgb;
      if (uEncoding > 0.) halo *= halo * uEncoding;
      vec3 linear = texture(uScene, vUv).rgb + uAmount * halo;
      // Hombro continuo y compartido por los canales, antes de revelar el color.
      float peak = max(linear.r, max(linear.g, linear.b));
      float excess = max(0., peak - .20);
      float mapped = min(peak, .20) + excess / (1. + excess / .38);
      o = vec4(linear * (peak > 0. ? mapped / peak : 1.), 1.);
    }`;
  const CLON = FRAG + `
    void main() {
      vec3 linear = texture(uScene, vec2(vUv.x, 1. - vUv.y)).rgb;
      o = vec4(pow(clamp(linear, 0., 1.), vec3(1. / 2.2)), 1.);
    }`;

  function optics(gl, source, w, h, controls, draw) {
    let focused = source;
    if (controls.focus > 0) {
      const sigma = Math.max(.55, .027 * Math.max(w, h) * controls.focus ** 1.4);
      const scale = Math.min(1, 3.25 / sigma);
      const bw = Math.max(2, Math.round(w * scale)), bh = Math.max(2, Math.round(h * scale));
      const across = draw('dreamH', FOCUS, bw, bh, { uScene: source },
        { uStep: [1 / bw, 0], uSigma: sigma * bw / w });
      focused = draw('dreamV', FOCUS, bw, bh, { uScene: across },
        { uStep: [0, 1 / bh], uSigma: sigma * bh / h });
    }
    let halo;
    if (controls.flare > 0) {
      const hw = Math.max(2, Math.ceil(w / 2)), hh = Math.max(2, Math.ceil(h / 2));
      const lights = draw('dreamLights', LIGHTS, hw, hh, { uScene: source }, { uStep: [1 / hw, 1 / hh] });
      // Usa el núcleo y la falda gaussiana de la lente. El formato menor ensancha la
      // última escala; la luz ya recuperada se transporta en octavos, sin otra expansión.
      halo = flipFilmOptica.run(gl, lights, hw, hh, { resplandor: 10 * controls.flare,
        format: 0, luces: { k: 1, w: 1, look: 0 } });
    }
    return draw('dreamOut', COMBINE, w, h, { uScene: focused, uHalo: halo?.tex || focused },
      { uAmount: halo ? 29 : 0, uEncoding: halo?.enc || 0 });
  }

  // CLON tiene su propio contexto gráfico. La entrega a film.pre es un lienzo
  // gamma 2.2 con ganancia unitaria: ya se compensó la pista en el acumulador.
  const clonLut = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2.2);
  let clonCanvas, clonPixels;
  function clonSource(gl, source, w, h, draw) {
    draw('dream8', CLON, w, h, { uScene: source });
    clonCanvas ||= document.createElement('canvas');
    if (clonCanvas.width !== w || clonCanvas.height !== h) {
      clonCanvas.width = w;
      clonCanvas.height = h;
      clonPixels = null;
    }
    const ctx = clonCanvas.getContext('2d');
    clonPixels ||= ctx.createImageData(w, h);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, clonPixels.data);
    ctx.putImageData(clonPixels, 0, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { source: clonCanvas, srcW: w, srcH: h, hdr: { lut: clonLut, gainDark: 1 } };
  }
  function releaseClon() {
    if (clonCanvas) clonCanvas.width = clonCanvas.height = 1;
    clonPixels = null;
  }

  window.flipDream = { times, active, sync, settings, updateGuide, recovery, optics, clonSource, releaseClon };
})();
