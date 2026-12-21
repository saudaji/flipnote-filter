// FLIP · estilo CONFETI (ticket 82, láminas «Confeti» de Astra).
// El aspecto vive entero en confeti.css, colgado de <html data-estilo="confeti">; el atributo lo pone index.html antes de
// pintar (CONFETI de fábrica, CLÁSICO si se eligió). Aquí solo hay tres cosas:
//   · la ficha «Estilo» al pie de Modos (junto a piel, paleta, tema y grano): dice el puesto y un toque lo cambia;
//   · con CONFETI, Modos › Cámaras vuelve a la cámara con la bandeja de Cámaras abierta (la ficha hace lo mismo que la
//     tecla CÁMARAS de siempre —el manejador de shell.js— y después pulsa la tecla de Cámaras de la bandeja: no hay
//     selector nuevo ni navegación propia);
//   · el cartel de cada pantalla: título, frase, sello y cielo en los huecos alrededor de la imagen.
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

  // ── El cartel de cada pantalla (confeti.css, sección 6) ──
  // Título grande en minúsculas con su frase, el sello numerado y un poco de cielo, en el hueco que sobra entre la imagen
  // y los mandos. Vive dentro de #camBody (detrás de todo), se mide contra las cajas de verdad y, si no cabe, no sale:
  // nunca pisa la imagen ni un mando. Es adorno (aria-hidden): el nombre lo sigue diciendo la pantallita de arriba.
  const camBody = document.getElementById('camBody');
  if (!camBody) return;
  const CARTELES = {   // módulo: [título, frase, número en Modos, imagen]
    portal: ['portal', 'abre una ventana con las manos', 1, 'display'],
    ascii: ['ascii', 'tu cara, hecha de letras', 2, 'asciiCanvas'],
    sflow: ['flow', 'la imagen se va con la corriente', 3, 'sflowCanvas'],
    scrash: ['glitch', 'rompe la señal', 6, 'scrashCanvas'],
    sono: ['ondas', 'dibuja lo que oye', 7, 'sonoCanvas'],
    wmp: ['escenas', 'paisajes para tu música', 8, 'wmpCanvas'],
  };
  const nodo = clase => { const n = document.createElement('p'); n.className = clase; return n; };
  const cartel = document.createElement('div');
  cartel.id = 'cfCartel';
  cartel.setAttribute('aria-hidden', 'true');
  const cielo = nodo('cf-cielo'), sello = nodo('cf-sello'), titulo = nodo('cf-titulo'), frase = nodo('cf-frase');
  cartel.append(cielo, sello, titulo, frase);
  camBody.appendChild(cartel);
  const $ = id => document.getElementById(id);
  const caja = n => { const r = n && n.getClientRects().length ? n.getBoundingClientRect() : null; return r && r.width && r.height ? r : null; };
  const pon = (n, si, x, y) => { n.classList.toggle('cf-hay', si); if (si) { n.style.left = Math.round(x) + 'px'; n.style.top = Math.round(y) + 'px'; } };
  function deCamara() {
    const v = typeof CAM_FAMILIES !== 'undefined' && CAM_FAMILIES[camFamily];
    const partes = ($('lcdLook')?.textContent || '').split('·').map(t => t.trim()).filter(Boolean);
    const ficha = document.querySelector('#camFamilyStrip [data-family="' + camFamily + '"]');
    const lista = v && v.porVariante ? v.variants.map(x => x.id) : [...document.querySelectorAll('#camFamilyStrip [data-family]')].map(n => n.dataset.family);
    const n = lista.indexOf(v && v.porVariante ? camVariant : camFamily) + 1;
    const breve = (ficha?.querySelector('small')?.textContent || '').split(':')[0].toLowerCase();
    return [partes[0] || 'cámara', v && v.porVariante ? 'película' : [partes[1], breve].filter(Boolean).join(' · ').toLowerCase(), n || '', 'display'];
  }
  function acomoda() {
    if (root.dataset.estilo !== 'confeti' || !window.flipShell) { delete document.body.dataset.cfCartel; return; }
    const m = flipShell.module(), dato = m === 'cam' ? deCamara() : CARTELES[m];
    const img = dato && caja($(dato[3])), top = caja($('shellTop')), W = innerWidth, H = innerHeight;
    const pie = caja($(m === 'cam' || m === 'portal' ? 'camDeck' : 'modeDeck'));
    const nada = () => { for (const n of [cielo, sello, titulo, frase]) pon(n, false); delete document.body.dataset.cfCartel; };
    if (!img || !pie || document.body.classList.contains('stage-mode')) return nada();
    // El hueco del título: de pie, entre la imagen y los mandos; acostado, en la columna de los mandos, sobre ellos.
    const dePie = H > W, mandos = dePie ? pie : caja($(m === 'portal' ? 'camDeck' : 'modeDeck').querySelector('.deck-main'));
    let zona = null, alto = null;
    if (dePie) {
      const ayuda = m === 'portal' && caja($('portalHelp')), bandeja = m === 'cam' && caja($('cameraContext'));
      const piso = Math.min(pie.top, ayuda ? ayuda.top : Infinity, bandeja ? bandeja.top - 8 : Infinity);
      zona = { x: 16, y: img.bottom + 16, w: W - 32, h: piso - img.bottom - 26 };
      alto = { y: top ? top.bottom : 0, h: img.top - (top ? top.bottom : 0) - 12 };
    } else if (m !== 'cam' && m !== 'portal' && mandos && top) {
      const x = Math.max(img.right, pie.left) + 12;
      zona = { x, y: top.bottom + 8, w: W - x - 12, h: mandos.top - top.bottom - 16 };
    }
    let cabe = false;
    if (zona && zona.h >= 78 && zona.w >= 150) {
      if (titulo.textContent !== dato[0]) titulo.textContent = dato[0];
      if (frase.textContent !== dato[1]) frase.textContent = dato[1];
      frase.style.width = zona.w + 'px';
      const pide = Math.min(76, zona.h - frase.offsetHeight - 6);
      titulo.style.fontSize = '64px';
      const talla = Math.min(pide / .92, 64 * zona.w / Math.max(1, titulo.scrollWidth));
      cabe = talla >= 30;
      if (cabe) {
        titulo.style.fontSize = talla.toFixed(1) + 'px';
        const h = talla * .92 + 6 + frase.offsetHeight, y = zona.y + (dePie ? zona.h - h : 0);
        pon(titulo, true, zona.x - talla * .05, y);
        pon(frase, true, zona.x, y + talla * .92 + 6);
      }
    }
    if (!cabe) { pon(titulo, false); pon(frase, false); }
    if (cabe && m === 'cam') document.body.dataset.cfCartel = 'si'; else delete document.body.dataset.cfCartel;
    const hayCielo = !!alto && alto.h >= 100;
    pon(cielo, hayCielo, 0, hayCielo ? alto.y : 0);
    if (hayCielo) cielo.style.height = Math.round(alto.h) + 'px';
    const haySello = hayCielo && !!dato[2];
    if (haySello && sello.textContent !== String(dato[2])) sello.textContent = dato[2];
    pon(sello, haySello, W - 84 - 18, haySello ? alto.y + (alto.h - 84) / 2 : 0);
  }
  let pedido = 0, tarde = 0;
  const pide = () => {
    if (!pedido) pedido = requestAnimationFrame(() => { pedido = 0; acomoda(); });
    clearTimeout(tarde); tarde = setTimeout(acomoda, 260);   // (cuando la imagen y la bandeja ya se asentaron)
  };
  const talla = new ResizeObserver(pide);
  for (const id of ['display', 'camDeck', 'cameraContext', 'portalHelp', 'modeDeck', 'shellTop', 'asciiCanvas', 'sflowCanvas', 'scrashCanvas', 'sonoCanvas', 'wmpCanvas']) if ($(id)) talla.observe($(id));
  new MutationObserver(pide).observe(document.body, { attributes: true, attributeFilter: ['data-tab', 'class', 'data-piel'] });
  new MutationObserver(pide).observe(root, { attributes: true, attributeFilter: ['data-estilo'] });
  if ($('lcdLook')) new MutationObserver(pide).observe($('lcdLook'), { childList: true, characterData: true, subtree: true });
  if ($('display')) new MutationObserver(pide).observe($('display'), { attributes: true, attributeFilter: ['style'] });
  addEventListener('resize', pide);
  document.fonts?.ready.then(pide);
  pide();
})();
