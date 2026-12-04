// Detector de encimados de la pantalla de CÁMARA (v137; se inyecta en la página: tests/encimados.cjs).
//   __encimados({ permitidos, ignorar }) → { imagen, cruces: [...], cortes: [...], sobreImagen: [...], unidades }
//   ignorar: selectores de lo que no cuenta en nada (avisos de un instante); permitidos: lo que puede estar sobre la imagen.
// Unidad = una tecla (button, input, label con campo, [role=button]) o un texto suelto. De cada texto se
// mide la caja de sus letras (Range), no la de su elemento. Dos unidades se encima si:
//   · dos textos de dueños distintos se cruzan;
//   · un texto se cruza con la mancha de una tecla que no es la suya (la caja menos 4 px por lado: la piel
//     pinta manchas de 34-36 px en cajas de 44);
//   · dos teclas que no se contienen se cruzan (cajas menos 5 px por lado).
// Cortado: un texto que no cabe en su caja (scrollWidth > clientWidth con overflow oculto) o cuyas letras
// salen de lo que lo recorta (un padre con overflow, la pantalla), salvo dentro de una tira que se desliza.
// sobreImagen: unidades visibles cuya caja cruza la imagen del visor (#display), salvo #osdFrame y lo que
// se pasa en opts.permitidos (selectores).
(() => {
  window.__encimados = function (opts = {}) {
    const permitidos = opts.permitidos || [], ignorar = opts.ignorar || [];
    const fuera = el => ignorar.some(s => el.closest(s));
    const W = innerWidth, H = innerHeight;
    const R = b => ({ l: b.left, t: b.top, r: b.right, b: b.bottom });
    const inter = (a, b) => ({ l: Math.max(a.l, b.l), t: Math.max(a.t, b.t), r: Math.min(a.r, b.r), b: Math.min(a.b, b.b) });
    const area = a => Math.max(0, a.r - a.l) * Math.max(0, a.b - a.t);
    const cruza = (a, b, m = 1.5) => { const i = inter(a, b); return i.r - i.l > m && i.b - i.t > m ? i : null; };
    const inset = (a, k) => ({ l: a.l + k, t: a.t + k, r: a.r - k, b: a.b - k });
    const cs = el => getComputedStyle(el);
    // visible de verdad: sin display none / visibility hidden / opacidad casi 0 en toda la cadena
    function visible(el) {
      let op = 1;
      for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
        const s = cs(n);
        if (s.display === 'none' || (n === el && s.visibility !== 'visible') || s.contentVisibility === 'hidden') return false;
        op *= +s.opacity;
        if (op < 0.08) return false;
      }
      return true;
    }
    // lo que recorta a un elemento (padres con overflow y la pantalla), y si alguno es una tira que se desliza
    function recorte(el) {
      let c = { l: 0, t: 0, r: W, b: H }, desliza = false, fixed = cs(el).position === 'fixed';
      for (let n = el.parentElement; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
        const s = cs(n);
        if (!fixed && (s.overflowX !== 'visible' || s.overflowY !== 'visible')) {
          c = inter(c, R(n.getBoundingClientRect()));
          if ((/(auto|scroll)/.test(s.overflowX) && n.scrollWidth > n.clientWidth + 1) || (/(auto|scroll)/.test(s.overflowY) && n.scrollHeight > n.clientHeight + 1)) desliza = true;
        }
        if (s.position === 'fixed') fixed = true;
      }
      return { c, desliza };
    }
    const CTL = 'button, [role="button"], input:not([type="hidden"]), select, textarea, label, .cs-wheel, .cs-toggle';
    const dueño = el => el.closest(CTL);
    const nombre = el => { if (!el) return ''; const id = el.id ? '#' + el.id : ''; const cls = typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''; const t = (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 24); return el.tagName.toLowerCase() + id + cls + (t ? ' «' + t + '»' : ''); };
    const unidades = [];
    // teclas
    for (const el of document.querySelectorAll(CTL)) {
      if (fuera(el) || !visible(el)) continue;
      const b = R(el.getBoundingClientRect());
      if (area(b) < 16) continue;
      const { c } = recorte(el);
      const v = inter(b, c);
      if (area(v) < 16) continue;
      unidades.push({ tipo: 'tecla', el, box: v, nombre: nombre(el) });
    }
    // textos (cajas de letras)
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: n => n.textContent.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT });
    const textos = new Map();
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!el || /^(SCRIPT|STYLE|NOSCRIPT|TITLE|OPTION)$/.test(el.tagName) || fuera(el) || !visible(el)) continue;
      const rg = document.createRange(); rg.selectNodeContents(n);
      const rects = [...rg.getClientRects()].filter(r => r.width > 0.5 && r.height > 0.5);
      if (!rects.length) continue;
      let b = { l: Infinity, t: Infinity, r: -Infinity, b: -Infinity };
      for (const r of rects) { b.l = Math.min(b.l, r.left); b.t = Math.min(b.t, r.top); b.r = Math.max(b.r, r.right); b.b = Math.max(b.b, r.bottom); }
      const prev = textos.get(el);
      if (prev) { prev.l = Math.min(prev.l, b.l); prev.t = Math.min(prev.t, b.t); prev.r = Math.max(prev.r, b.r); prev.b = Math.max(prev.b, b.b); } else textos.set(el, b);
    }
    const cortes = [];
    for (const [el, b] of textos) {
      const { c, desliza } = recorte(el);
      const v = inter(b, c);
      if (area(v) < 4) continue;                                 // (del todo fuera: no se ve, no cuenta)
      const s = cs(el);
      const ocultaX = s.overflowX !== 'visible' || s.textOverflow === 'ellipsis';
      const motivo = ocultaX && el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0 ? 'no cabe (' + el.scrollWidth + ' > ' + el.clientWidth + ')' : (!desliza && area(v) < area(b) - 2) ? 'recortado' : '';
      if (motivo) cortes.push({ texto: nombre(el), motivo, box: [b.l, b.t, b.r, b.b].map(Math.round) });
      unidades.push({ tipo: 'texto', el, box: v, nombre: nombre(el), dueño: dueño(el) });
    }
    const cruces = [];
    const contiene = (a, b) => a.contains(b) || b.contains(a);
    for (let i = 0; i < unidades.length; i++) for (let j = i + 1; j < unidades.length; j++) {
      const A = unidades[i], B = unidades[j];
      if (contiene(A.el, B.el)) continue;
      let hit = null;
      if (A.tipo === 'texto' && B.tipo === 'texto') { if (A.dueño && A.dueño === B.dueño) continue; hit = cruza(A.box, B.box); }
      else if (A.tipo === 'tecla' && B.tipo === 'tecla') hit = cruza(inset(A.box, 5), inset(B.box, 5), 2);
      else { const T = A.tipo === 'texto' ? A : B, K = A.tipo === 'texto' ? B : A; if (T.dueño === K.el || (T.dueño && contiene(T.dueño, K.el))) continue; hit = cruza(T.box, inset(K.box, 4)); }
      if (hit) cruces.push({ a: A.nombre, b: B.nombre, w: Math.round(hit.r - hit.l), h: Math.round(hit.b - hit.t) });
    }
    const d = document.getElementById('display'), img = R(d.getBoundingClientRect());
    const sobreImagen = [];
    const libre = el => el.closest('#osdFrame') || permitidos.some(s => el.closest(s));
    for (const u of unidades) { if (libre(u.el)) continue; const hit = cruza(u.box, img, 0.5); if (hit) sobreImagen.push({ que: u.nombre, w: Math.round(hit.r - hit.l), h: Math.round(hit.b - hit.t) }); }
    return { imagen: [img.l, img.t, img.r - img.l, img.b - img.t].map(Math.round), cruces, cortes, sobreImagen, unidades: unidades.length };
  };
})();
