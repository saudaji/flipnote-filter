// BITÁCORA · qué se tocó y cómo, para poder entender después dónde se enreda una persona (v137).
//   · Se queda en el aparato: una lista corta en la memoria del navegador (localStorage «flip.bitacora»).
//     El reporte manual puede incluir una copia reducida que la persona revisa antes de enviar.
//   · Apunta gestos, no contenido: en qué módulo, sobre qué tecla o zona (su nombre visible o su id), si fue
//     un toque, un toque largo, un arrastre o un pellizco, cuánto duró y cuánto se movió. Nunca lo que se
//     escribe, ni la imagen, ni el sonido.
//   · Las últimas 600 entradas; lo anterior se va solo.
//   flipBitacora.lee()   → la lista (de la más vieja a la más nueva)
//   flipBitacora.texto() → lo mismo, un renglón por gesto
//   flipBitacora.borra()
'use strict';
const flipBitacora = (() => {
  const LLAVE = 'flip.bitacora', TOPE = 600, LARGO = 450, ARRASTRE = 10;
  let lista = [], sucio = false, reloj = 0;
  try { const v = JSON.parse(localStorage.getItem(LLAVE) || '[]'); if (Array.isArray(v)) lista = v.slice(-TOPE); } catch (_) {}

  const guarda = () => { reloj = 0; if (!sucio) return; sucio = false; try { localStorage.setItem(LLAVE, JSON.stringify(lista)); } catch (_) {} };
  const apunta = e => { lista.push(e); if (lista.length > TOPE) lista.splice(0, lista.length - TOPE); sucio = true; if (!reloj) reloj = setTimeout(guarda, 1500); };

  // El nombre de lo que se tocó: su etiqueta accesible, su texto corto o su id; sin contenido escrito.
  function nombre(el) {
    for (let n = el, i = 0; n && n.nodeType === 1 && i < 5; n = n.parentElement, i++) {
      const esTecla = n.matches && n.matches('button, a, [role="button"], input, select, textarea, label, summary, [data-act], [data-mode], [data-module]');
      if (!esTecla && !n.id) continue;
      const tipo = n.tagName === 'INPUT' ? 'input:' + (n.type || 'text') : n.tagName.toLowerCase();
      const eti = n.getAttribute('aria-label') || (n.tagName === 'INPUT' || n.tagName === 'TEXTAREA' ? '' : (n.textContent || '').replace(/\s+/g, ' ').trim());
      return (n.id ? '#' + n.id : tipo) + (eti ? ' «' + eti.slice(0, 28) + '»' : '') + (n.disabled ? ' (apagada)' : '');
    }
    const c = el && el.className && typeof el.className === 'string' ? '.' + el.className.split(/\s+/).slice(0, 2).join('.') : '';
    return el && el.tagName ? el.tagName.toLowerCase() + c : '?';
  }
  const donde = () => {
    const b = document.body;
    return (b.dataset.tab || '?') + (b.classList.contains('es-dibujando') ? '·dibujando' : b.classList.contains('es-pleno') ? '·pleno' : '');
  };

  const vivos = new Map();
  let dos = null;
  addEventListener('pointerdown', ev => {
    vivos.set(ev.pointerId, { t: Date.now(), x: ev.clientX, y: ev.clientY, mx: 0, el: ev.target });
    if (vivos.size === 2 && !dos) dos = { t: Date.now(), el: ev.target };
  }, { capture: true, passive: true });
  addEventListener('pointermove', ev => {
    const p = vivos.get(ev.pointerId); if (!p) return;
    const d = Math.hypot(ev.clientX - p.x, ev.clientY - p.y); if (d > p.mx) p.mx = d;
  }, { capture: true, passive: true });
  const fin = ev => {
    const p = vivos.get(ev.pointerId); if (!p) return;
    vivos.delete(ev.pointerId);
    const ahora = Date.now();
    if (dos) {
      if (vivos.size === 0) { apunta({ t: dos.t, en: donde(), que: 'pellizco', sobre: nombre(dos.el), ms: ahora - dos.t }); dos = null; }
      return;
    }
    const ms = ahora - p.t, w = innerWidth || 1, h = innerHeight || 1;
    const que = ev.type === 'pointercancel' ? 'cancelado' : p.mx > ARRASTRE ? 'arrastre' : ms > LARGO ? 'largo' : 'toque';
    const e = { t: p.t, en: donde(), que, sobre: nombre(p.el), ms, xy: [+(p.x / w).toFixed(3), +(p.y / h).toFixed(3)] };
    if (que === 'arrastre') e.a = [+(ev.clientX / w).toFixed(3), +(ev.clientY / h).toFixed(3)];
    apunta(e);
  };
  addEventListener('pointerup', fin, { capture: true, passive: true });
  addEventListener('pointercancel', fin, { capture: true, passive: true });
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') guarda(); });
  addEventListener('pagehide', guarda);

  const hora = t => { const d = new Date(t), p = n => String(n).padStart(2, '0'); return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds()); };
  return {
    lee: () => lista.slice(),
    texto: (opciones = {}) => opciones.reporte ? lista.slice(-600).filter(e => e && typeof e === 'object').map(e => {
      // El historial local puede contener etiquetas de looks propios y posiciones.
      const en = ['cam','ascii','sono','wmp','scrash','fusion','sflow','edit','stage','up'].includes(e.en) ? e.en : 'módulo';
      const gesto = ['pellizco','toque','largo','arrastre','cancelado'].includes(e.que) ? e.que : 'gesto';
      const control = String(e.sobre).split(' ')[0];
      const destino = ['#btnCap','#deckShutter','#shellModule','#deckAdjust','#deckGallery','#btnSplashOriginal','#btnSplashStage','#btnSplashSono','#btnSplashArchivo'].includes(control) ? control : 'control';
      return en+'  '+gesto+'  '+destino+'  '+(Number.isFinite(e.ms)?Math.round(e.ms):0)+' ms';
    }).join('\n') : lista.map(e => `${hora(e.t)}  ${e.en.padEnd(14)} ${e.que.padEnd(9)} ${e.sobre}${e.que === 'arrastre' ? '  ' + e.xy.join(',') + ' → ' + e.a.join(',') : ''}  ${e.ms} ms`).join('\n'),
    borra: () => { lista = []; sucio = true; guarda(); },
  };
})();
window.flipBitacora = flipBitacora;
