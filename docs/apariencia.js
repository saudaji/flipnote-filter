// FLIP · APARIENCIA (v175): una hoja con todo lo que cambia cómo se ve la app —estilo, tema, piel, paleta y grano—, que se
// abre desde la cabecera de Modos, junto a Guía, Plantillas y Ajustes. Antes eran cinco teclas al pie de Modos que
// pasaban a la siguiente opción sin enseñar cuáles había. Aquí cada opción está a la vista y la puesta, marcada.
// Lo que se elige lo guardan sus dueños: confeti.js, activar.js, silueta.js y shell.js.
(function () {
  'use strict';
  const nav = document.querySelector('#shellLauncher .guia-enlaces'), body = document.body, root = document.documentElement;
  if (!nav || !window.flipPiel || !window.flipEstilo || !window.flipRollo || !window.flipGrano) return;
  const FILAS = [
    ['estilo', 'Estilo', [['sobrio', 'Sobrio'], ['confeti', 'Confeti'], ['clasico', 'Clásico']], () => flipEstilo.get(), v => flipEstilo.set(v)],
    ['tema', 'Tema', [['principal', 'Claro'], ['oscuro', 'Oscuro']], () => (body.dataset.tema === 'oscuro' ? 'oscuro' : 'principal'), v => flipRollo.setTheme(v)],
    ['piel', 'Piel', [['interfaz', 'Interfaz'], ['objeto', 'Objeto']], () => flipPiel.get(), v => flipPiel.set(v)],
    // (la piel OBJETO no tiene paletas)
    ['paleta', 'Paleta', [['olivo', 'Olivo'], ['barro', 'Barro'], ['petroleo', 'Petróleo'], ['anil', 'Añil']], () => flipPiel.paleta(), v => flipPiel.paleta(v), () => flipPiel.get() === 'interfaz'],
    ['grano', 'Grano', [['si', 'Con grano'], ['no', 'Sin grano']], () => (flipGrano.on() ? 'si' : 'no'), v => flipGrano.set(v === 'si')],
  ];
  const el = (tag, text, cls) => { const n = document.createElement(tag); if (text) n.textContent = text; if (cls) n.className = cls; return n; };
  const boton = (text, fn) => { const b = el('button', text); b.type = 'button'; b.addEventListener('click', fn); return b; };
  const hoja = el('dialog', '', 'guia-hoja hoja-piel');
  hoja.id = 'aparienciaPanel';
  const cabeza = el('header'), titulo = el('h2', 'Apariencia');
  titulo.id = 'aparienciaTitulo'; hoja.setAttribute('aria-labelledby', titulo.id);
  cabeza.append(titulo, boton('Cerrar', () => hoja.close()));
  hoja.append(cabeza);
  const filas = FILAS.map(([id, nombre, opciones, lee, pon, hay]) => {
    const fila = el('section', '', 'apariencia-fila'), h = el('h3', nombre), grupo = el('div', '', 'apariencia-opciones');
    h.id = 'apariencia-' + id;
    grupo.setAttribute('role', 'group'); grupo.setAttribute('aria-labelledby', h.id);
    const teclas = opciones.map(([valor, rotulo]) => {
      const b = boton(rotulo, () => { pon(valor); pinta(); });
      b.className = 'apariencia-opcion'; b.dataset.apariencia = id; b.dataset.valor = valor;
      return b;
    });
    grupo.append(...teclas); fila.append(h, grupo); hoja.append(fila);
    return { fila, teclas, lee, hay };
  });
  function pinta() {
    for (const { fila, teclas, lee, hay } of filas) {
      const v = lee();
      fila.hidden = !!hay && !hay();
      for (const b of teclas) b.setAttribute('aria-pressed', String(b.dataset.valor === v));
    }
  }
  const mira = new MutationObserver(() => { if (hoja.open) pinta(); });
  mira.observe(body, { attributes: true, attributeFilter: ['data-tema', 'data-piel', 'data-paleta', 'data-grano'] });
  mira.observe(root, { attributes: true, attributeFilter: ['data-estilo', 'data-tono'] });
  hoja.addEventListener('click', e => { if (e.target === hoja) hoja.close(); });   // (tocar fuera la cierra)
  body.append(hoja);
  const abre = boton('', () => { pinta(); hoja.showModal(); });
  abre.id = 'aparienciaAbrir'; abre.setAttribute('aria-haspopup', 'dialog'); abre.setAttribute('aria-controls', hoja.id); abre.setAttribute('aria-label', 'Apariencia');
  abre.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><circle cx="12" cy="12" r="8.6"/><path d="M12 3.4a8.6 8.6 0 0 1 0 17.2z" fill="currentColor"/></svg><span>Apariencia</span>';
  nav.children[1] ? nav.children[1].after(abre) : nav.append(abre);
  window.flipApariencia = { abre: () => abre.click(), cierra: () => hoja.close() };
})();
