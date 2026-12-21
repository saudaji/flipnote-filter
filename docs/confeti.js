// FLIP · estilo CONFETI (ticket 82, láminas «Confeti» de Astra).
// El aspecto vive entero en confeti.css, colgado de <html data-estilo="confeti">; el atributo lo pone index.html antes de
// pintar (CONFETI de fábrica, CLÁSICO si se eligió). Aquí solo hay dos cosas:
//   · la ficha «Estilo» al pie de Modos (junto a piel, paleta, tema y grano): dice el puesto y un toque lo cambia;
//   · con CONFETI, Modos › Cámaras vuelve a la cámara con la bandeja de Cámaras abierta (la ficha hace lo mismo que la
//     tecla CÁMARAS de siempre —el manejador de shell.js— y después pulsa la tecla de Cámaras de la bandeja: no hay
//     selector nuevo ni navegación propia).
// Con CLÁSICO la app es la de la v173: confeti.css no pinta nada y aquí no se toca el DOM salvo la ficha.
(function () {
  'use strict';
  const KEY = 'flip.estilo', root = document.documentElement;
  const ROTULOS = { confeti: 'ESTILO CONFETI', clasico: 'ESTILO CLÁSICO' };
  const NOMBRES = { confeti: 'confeti', clasico: 'clásico' };
  const valido = value => (value === 'clasico' ? 'clasico' : 'confeti');
  const launcher = document.getElementById('shellLauncher');
  const personal = launcher && launcher.querySelector('.si-personal');
  if (!launcher || !personal) return;

  const key = document.createElement('button');
  key.type = 'button';
  key.id = 'flipEstilo';
  key.className = 'hw hw-keycap';
  personal.appendChild(key);

  function pinta(estilo) {
    key.textContent = ROTULOS[estilo];
    key.setAttribute('aria-label', 'Estilo: ' + NOMBRES[estilo] + '. Toca para cambiarlo');
  }
  function set(value) {
    const estilo = valido(value);
    const cambia = root.dataset.estilo !== estilo;
    root.dataset.estilo = estilo;
    try { localStorage.setItem(KEY, estilo); } catch (_) {}
    pinta(estilo);
    if (!cambia) return estilo;
    // Las piezas que se hornean o se miden con los colores de la piel (cantos, aro del visor, grano, banda) se
    // vuelven a hacer como al cambiar de piel: con la misma piel puesta.
    if (window.flipPiel) flipPiel.set(flipPiel.get());
    dispatchEvent(new Event('flip:bordes'));
    if (window.flipGrano && flipGrano.on()) flipGrano.paint();
    return estilo;
  }
  key.addEventListener('click', () => set(root.dataset.estilo === 'confeti' ? 'clasico' : 'confeti'));
  pinta(valido(root.dataset.estilo));

  // Modos › Cámaras con CONFETI: después de volver a la cámara (shell.js ya cerró Modos y puso CAM), la bandeja de
  // Cámaras se abre con la tecla de siempre, en el cajón de la cámara puesta.
  launcher.addEventListener('click', event => {
    if (root.dataset.estilo !== 'confeti' || !event.target.closest('.launcher-sub[data-module="cam"]')) return;
    let vueltas = 0;
    const abre = () => {
      const toggle = document.getElementById('navCameraToggle');
      const lista = window.flipShell && flipShell.module() === 'cam' && toggle && toggle.getClientRects().length && !launcher.classList.contains('is-open');
      if (lista) { if (toggle.getAttribute('aria-expanded') !== 'true') toggle.click(); return; }
      if (++vueltas < 60) requestAnimationFrame(abre);
    };
    requestAnimationFrame(abre);
  });

  window.flipEstilo = { get: () => valido(root.dataset.estilo), set, estilos: ['confeti', 'clasico'] };
})();
