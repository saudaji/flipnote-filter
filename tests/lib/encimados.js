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
  // La auditoría usa los rectángulos sin redondear. Cuenta bandas por la
  // posición de las teclas, aunque estén repartidas entre distintos padres.
  function mideCamara({ img, unidades, visible, R, cs, nombre, recortadores, referencia, minimo, capturaBase, bandejaEncima }) {
    const rect = el => R(el.getBoundingClientRect());
    const centro = box => (box.t + box.b) / 2;
    const ancho = box => box.r - box.l;
    const alto = box => box.b - box.t;
    const n = value => Number(value.toFixed(2));
    const caja = box => [box.l, box.t, ancho(box), alto(box)];
    const limites = boxes => ({
      l: Math.min(...boxes.map(b => b.l)), t: Math.min(...boxes.map(b => b.t)),
      r: Math.max(...boxes.map(b => b.r)), b: Math.max(...boxes.map(b => b.b)),
    });
    const sombra = (box, css) => {
      const capas = css.boxShadow.match(/(?:[^,(]|\([^)]*\))+/g) || [];
      return limites([box, ...capas.filter(s => !s.includes('inset')).map(s => {
        const [x = 0, y = 0, blur = 0, spread = 0] = [...s.matchAll(/(-?[\d.]+)px/g)].map(m => Number(m[1]));
        const extension = blur * 1.5 + spread;
        return { l: box.l + x - extension, r: box.r + x + extension,
          t: box.t + y - extension, b: box.b + y + extension };
      })]);
    };
    const selectorTiras = '.ges-favs, .ges-muestras, .ges-propios, .nav-strip-items, .cs-strip, #csSections, [data-cam-tira]';
    const tiras = [...document.querySelectorAll(selectorTiras)]
      .filter(el => visible(el) && el.clientWidth && /auto|scroll/.test(cs(el).overflowX));
    // (la tira de un mando es la que de verdad lo recorta: una pieza absoluta cuya caja está fuera de la tira —la rueda
    //  de la bandeja de la v166, en su fila— no se desliza con ella aunque cuelgue de ella)
    const tiraDe = el => recortadores(el).find(padre => tiras.includes(padre)) || null;
    const zona = '#camDeck, #navCameraToggle, #gesRiel, #gesColor, #palettes, #osdRec, #navPicker';
    const teclas = unidades.filter(u => u.tipo === 'tecla' && u.el.closest(zona)
      && !u.el.parentElement.closest('button, .cs-wheel, .cs-toggle'));
    const captura = teclas.filter(u => u.el.closest('.deck-main'));
    const contexto = teclas.filter(u => !captura.includes(u) && centro(u.box) >= img.b - 1);
    const bandas = [];
    for (const u of contexto.sort((a, b) => centro(a.box) - centro(b.box))) {
      const fila = bandas.find(b => Math.abs(b.eje - centro(u.box)) < 20);
      if (fila) fila.teclas.push(u);
      else bandas.push({ eje: centro(u.box), teclas: [u] });
    }
    if (captura.length) bandas.push({ teclas: captura });
    const obj = document.getElementById('lcd'), aro = document.getElementById('siMarcoVisor');
    // El lienzo del aro incluye dos píxeles transparentes de margen. Se cuenta
    // el exterior antialias (1.6 px) y la sombra de la caja si la piel la pinta.
    const frame = aro?.offsetWidth && visible(aro)
      ? sombra({ l: rect(aro).l + .4, r: rect(aro).r - .4, t: rect(aro).t + .4, b: rect(aro).b - .4 }, cs(aro))
      : visible(obj) ? sombra(rect(obj), cs(obj)) : sombra(img, cs(document.getElementById('display')));
    const fallas = [];
    const anota = (regla, medida, meta, delta) => fallas.push({ regla, medida, meta, falta: n(delta) });
    const alMenos = (regla, medida, meta, tolerancia = .01) => {
      if (medida < meta - tolerancia) anota(regla, n(medida), meta, meta - medida);
    };
    const aLoMas = (regla, medida, meta) => {
      if (medida > meta + .01) anota(regla, n(medida), meta, medida - meta);
    };
    const imagen = caja(img);
    const porcentaje = 100 * alto(img) / innerHeight;
    alMenos('alto del visor (%)', porcentaje, minimo || 0);
    if (referencia) {
      const cambio = Math.max(...imagen.map((v, i) => Math.abs(v - referencia[i])));
      aLoMas('cambio máximo del rectángulo del visor', cambio, 0);
    }
    if (bandas.length !== 2) anota('bandas bajo el visor', bandas.length, 2, Math.abs(bandas.length - 2));
    const barra = document.getElementById('shellTop');
    const bordeBarra = rect(barra), barraCSS = cs(barra);
    const reticula = [bordeBarra.l + parseFloat(barraCSS.paddingLeft), bordeBarra.r - parseFloat(barraCSS.paddingRight)];
    const filas = bandas.map(({ teclas: keys }, i) => {
      const cajaFila = limites(keys.map(u => u.box));
      const centros = keys.map(u => centro(rect(u.el)));
      const descentrado = Math.max(...centros) - Math.min(...centros);
      // (v166 · la bandeja compacta: su fila de abajo es [‹ · rueda]; la rueda mide 56 y ‹ se queda donde está en
      //  reposo, abajo a la izquierda: van alineadas por abajo, al píxel, no por el centro)
      const fondos = keys.map(u => rect(u.el).b);
      const filaRueda = keys.some(u => u.el.matches('.cs-wheel')) && keys.some(u => u.el.id === 'btnCamEditClose')
        && Math.max(...fondos) - Math.min(...fondos) <= 1;
      if (!filaRueda) aLoMas('centros de la banda ' + (i + 1), descentrado, 1);
      const bordes = keys.map(u => {
        const tira = tiraDe(u.el);
        return tira ? rect(tira) : u.box;
      });
      const extremos = limites(bordes);
      aLoMas('retícula izquierda de la banda ' + (i + 1), Math.abs(extremos.l - reticula[0]), 1);
      // (v181: Color es una cuadrícula alineada a la izquierda: su última fila puede quedar corta)
      if (!document.querySelector('#cameraContext[data-vista="color"]')) aLoMas('retícula derecha de la banda ' + (i + 1), Math.abs(extremos.r - reticula[1]), 1);
      const vecinos = keys.slice().sort((a, b) => a.box.l - b.box.l);
      for (let j = 1; j < vecinos.length; j++) {
        const a = vecinos[j - 1], b = vecinos[j];
        const grupo = a.el.closest('#deckGroups, [role="tablist"]') || (a.el.id === 'btnCamEditClose' ? b.el.closest('[role="tablist"]') : null);
        const separacion = a.el.closest('#cameraVersions')?.contains(b.el) ? 2 : grupo?.contains(b.el) ? 6 : 8;   // (STD | LGCY es un solo control partido)
        alMenos('vecinos: ' + a.nombre + ' → ' + b.nombre, b.box.l - a.box.r, separacion);
      }
      return { caja: caja(cajaFila).map(n), centros: n(descentrado), extremos: [n(extremos.l), n(extremos.r)],
        mandos: vecinos.map(u => u.nombre), box: cajaFila };
    });
    const huecos = filas.map((f, i) => f.box.t - (i ? filas[i - 1].box.b : frame.b));
    huecos.forEach((gap, i) => {
      // (v166 · la bandeja abierta encima de la imagen: su fila de abajo va sobre el marco, no a su aire; lo que tapa se
      //  afirma con su tope exacto en tests/encimados.cjs. La separación entre las bandas de abajo sigue igual)
      if (bandejaEncima && i === 0) return;
      const diferencia = Math.min(...[8, 12, 16].map(v => Math.abs(v - gap)));
      if (diferencia > 1) anota('aire antes de banda ' + (i + 1), n(gap), '8, 12 o 16 ±1', diferencia - 1);
    });
    if (huecos.length === 2 && !bandejaEncima) aLoMas('diferencia entre separaciones', Math.abs(huecos[0] - huecos[1]), 1);
    for (const u of teclas) {
      const box = rect(u.el), tinta = sombra(box, cs(u.el));
      alMenos('ancho táctil: ' + u.nombre, ancho(box), 44);
      alMenos('alto táctil: ' + u.nombre, alto(box), 44);
      // Distancia entre las cajas pintadas, también a las esquinas del visor.
      const dx = Math.max(frame.l - tinta.r, tinta.l - frame.r);
      const dy = Math.max(frame.t - tinta.b, tinta.t - frame.b);
      const distancia = dx <= 0 && dy <= 0 ? Math.max(dx, dy) : Math.hypot(Math.max(0, dx), Math.max(0, dy));
      // (v166 · la bandeja: abierta encima de la imagen, sus mandos van sobre el marco a propósito; lo que tapa se mide
      //  aparte con su tope exacto —tests/encimados.cjs—. Lo de fuera de la bandeja guarda sus 8 px)
      if (!(bandejaEncima && u.el.closest('#cameraContext'))) alMenos('distancia al marco: ' + u.nombre, distancia, 8);
    }
    const cortesTiras = tiras.map(tira => {
      // (v180: la tira trae aire propio para que no se corten las sombras; se mide hasta su contenido)
      const box = { ...rect(tira) }; box.l += parseFloat(getComputedStyle(tira).paddingLeft) || 0;
      if (!tira.closest(zona)) return null;
      const fichas = [...tira.querySelectorAll('button, label, .cs-wheel, .pal-swatch, .pcs-slot, input:not([type=hidden])')]
        .filter(el => visible(el) && tiraDe(el) === tira
          && !el.parentElement.closest('button, label, .cs-wheel'))
        .map(el => ({ el, caja: rect(el) })).filter(f => ancho(f.caja) >= 12 && alto(f.caja) >= 12);
      if (!fichas.length) return null;
      const [left, right] = [box.l, box.r];
      const desborda = tira.scrollWidth > tira.clientWidth + 1;
      const camaras = tira.classList.contains('nav-strip-items');
      const cards = fichas.filter(({ el }) => el.matches('[data-strip-family], [data-nav-previous]'));
      const completa = f => f.caja.l >= left - .5 && f.caja.r <= right + .5;
      const camarasEnteras = cards.filter(completa).length;
      // (v166 · la bandeja, R3) Una ficha grande ensanchada por su nombre (data-nombre-ancho) a la vista: las enteras
      // pueden ser una menos y el asomo, de 12 px o más, va bajo su degradado (no por fuerza de 20 o menos)
      const grandes = /nav-strip-items|nav-content|ges-favs/.test(tira.className);
      const anchaALaVista = grandes && fichas.some(f => f.el.hasAttribute('data-nombre-ancho') && f.caja.r > left + .5 && f.caja.l < right - .5);
      if (camaras) {
        // (R3 cuenta las fichas enteras de la tira: las de cámara y las de su mismo tamaño —Anterior, Ver todas—)
        const fichasEnteras = fichas.filter(({ el }) => el.matches('.nav-strip-tile, .nav-strip-action')).filter(completa).length;
        alMenos('fichas enteras de Cámaras', fichasEnteras, (innerWidth >= 1280 ? 6 : 3) - (anchaALaVista ? 1 : 0));
        // (v166 · R1) Ninguna ficha de cámara por debajo de la base: la que deja tres enteras y 16 px de la cuarta (seis en
        // computadora), de 106 px de diseño desde 380 px de ancho y 96 debajo.
        const diseno = innerWidth >= 380 ? 106 : 96, cuantas = Math.max(1, Math.floor((right - left - 16) / (diseno + 8)));
        const base = Math.max(diseno, (right - left - 16) / cuantas - 8);
        for (const { el, caja } of cards) alMenos('ficha de cámara (base ' + n(base) + '): ' + nombre(el), ancho(caja), base - .5);
        for (const { el } of cards) {
          const foto = el.querySelector('i');
          const { width = 0, height = 0 } = foto?.getBoundingClientRect() || {};
          const minimoFoto = foto && (cs(foto).backgroundImage !== 'none' || foto.querySelector('canvas'))
            ? Math.min(width, height) : 0;
          alMenos('miniatura de cámara: ' + nombre(el), minimoFoto, 44);
        }
      }
      const enteras = fichas.filter(completa).length;
      const extremos = [['izquierda', left], ['derecha', right]];
      const peek = extremos.map(([lado, x]) => {
        const f = fichas.find(f => f.caja.l + .5 < x && f.caja.r - .5 > x);
        if (!f) return 0;
        const visible = lado === 'izquierda' ? f.caja.r - x : x - f.caja.l;
        return n(visible);
      });
      const etiqueta = nombre(tira);
      const gap = Math.min(...teclas.filter(u => !tira.contains(u.el) && Math.abs(centro(u.box) - centro(box)) < 12)
        .map(u => Math.max(box.l - u.box.r, u.box.l - box.r)));
      alMenos('distancia de la tira al mando: ' + etiqueta, gap, 8);
      const mask = cs(tira).maskImage || cs(tira).webkitMaskImage;
      if (desborda) {
        const asomo = peek.filter(Boolean);
        alMenos('fichas enteras: ' + etiqueta, enteras, 2);
        if (!asomo.length) anota('asomo de tira: ' + etiqueta, 0, '12 a 20 px', 12);
        // (lo que cubre el degradado de cada orilla, en px: el primer alto de la máscara de ese lado)
        const fundido = lado => {
          const m = mask || '', px = re => Number((m.match(re) || [])[1] || 0);
          if (/^linear-gradient\(to left/.test(m)) return lado === 'derecha' ? px(/(?:rgb\(0, 0, 0\)|#000)\s+([\d.]+)px/) : 0;
          if (/^linear-gradient\(to right/.test(m)) return lado === 'izquierda' ? px(/(?:rgb\(0, 0, 0\)|#000)\s+([\d.]+)px/) : px(/calc\(100% - ([\d.]+)px\)/);
          return 0;
        };
        peek.forEach((p, i) => {
          if (!p) return;
          alMenos('asomo de tira: ' + etiqueta, p, 12);
          if (anchaALaVista) aLoMas('asomo bajo el degradado: ' + etiqueta, p, fundido(i ? 'derecha' : 'izquierda') + 1);
          else aLoMas('asomo de tira: ' + etiqueta, p, 20);
        });
        if (!mask || mask === 'none') anota('corte sin degradado: ' + etiqueta, peek, 'borde atenuado', 1);
      }
      return { tira: etiqueta, enteras, ...(camaras ? { camarasEnteras } : {}), banda: bandas.findIndex(({ teclas: keys }) => keys.some(u => Math.abs(centro(u.box) - centro(box)) < 20)) + 1, asomo: peek, desborda, degradado: !!mask && mask !== 'none', aire: Number.isFinite(gap) ? n(gap) : null };
    }).filter(Boolean);
    for (const [i] of bandas.entries()) {
      aLoMas('tiras deslizables en banda ' + (i + 1), cortesTiras.filter(t => t.banda === i + 1 && t.desborda).length, 1);
    }
    const variantes = document.querySelector('#cameraHome [data-nav-open="variants"]');
    const primeraFav = document.querySelector('#cameraHome .ges-fav');
    if (!document.querySelector('#cameraHome[data-atajos]') && variantes?.offsetWidth && primeraFav?.offsetWidth && visible(variantes) && visible(primeraFav)) {
      const hueco = rect(primeraFav.closest('.ges-favs')).l - rect(variantes).r;
      const color = document.getElementById('cameraColorOpen');   // (v181: Color va entre la versión y los favoritos)
      aLoMas('variantes a favoritos', Math.abs(hueco - 8 - (color?.offsetWidth ? color.offsetWidth + 8 : 0)), .1);
    }
    const caras = captura.filter(u => u.el.id !== 'deckShutter').map(({ el }) => {
      const face = el.querySelector('.cam-capture-face');
      if (!face) { anota('cara visible: ' + el.id, 0, '48 × 40', 1); return null; }
      const b = rect(face);
      aLoMas('ancho de cara: ' + el.id, Math.abs(ancho(b) - 48), .1);
      aLoMas('alto de cara: ' + el.id, Math.abs(alto(b) - 40), .1);
      const target = rect(el);
      aLoMas('centrado de cara: ' + el.id, Math.max(Math.abs(b.l + b.r - target.l - target.r), Math.abs(b.t + b.b - target.t - target.b)) / 2, 1);
      return { id: el.id, caja: caja(b).map(n), fondo: cs(face).backgroundColor };
    }).filter(Boolean);
    if (capturaBase) for (const cara of caras) {
      const base = capturaBase.find(b => b.id === cara.id);
      if (!base) continue;
      aLoMas('cambio en cara: ' + cara.id, Math.max(...cara.caja.map((v, i) => Math.abs(v - base.caja[i]))), .1);
      if (cara.fondo !== base.fondo && !(cara.id === 'deckAdjust' && document.body.classList.contains('cam-edit-open'))) {
        anota('cambio de color en cara: ' + cara.id, cara.fondo, base.fondo, 1);
      }
    }
    const obturador = captura.find(u => u.el.id === 'deckShutter');
    if (obturador) {
      const ejes = captura.map(u => (u.box.l + u.box.r) / 2).sort((a, b) => a - b);
      const salto = ejes.slice(1).map((x, i) => x - ejes[i]);
      aLoMas('obturador fuera del centro', Math.abs((obturador.box.l + obturador.box.r) / 2 - (reticula[0] + reticula[1]) / 2), 0);
      if (salto.length === 4) aLoMas('paso desigual de captura', Math.max(...salto) - Math.min(...salto), 1);
      const rotulos = captura.filter(u => {
        const label = u.el.parentElement.querySelector('.hw-print');
        return label?.textContent.trim() && label.offsetWidth && visible(label);
      }).length;
      if (rotulos && rotulos !== captura.length) anota('rótulos visibles de captura', rotulos, 'todos o ninguno', Math.min(rotulos, captura.length - rotulos));
    }
    return { imagen, porcentaje: n(porcentaje), marco: caja(frame).map(n), huecos: huecos.map(n), reticula: reticula.map(n),
      bandas: filas.map(({ box, ...fila }) => fila), tiras: cortesTiras, caras, fallas };
  }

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
    // los padres que de verdad recortan a un elemento: con overflow, y en su cadena de cajas contenedoras (a una pieza
    // absoluta solo la recortan los padres posicionados de su cadena, no los que quedan entre ella y su caja: la rueda de
    // la bandeja de la v166 cuelga de su tira, pero va en su propia fila y la tira no la recorta)
    function recortadores(el) {
      const out = [];
      let fixed = cs(el).position === 'fixed', absoluta = cs(el).position === 'absolute';
      for (let n = el.parentElement; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
        const s = cs(n);
        const salta = absoluta && s.position === 'static' && s.transform === 'none' && s.filter === 'none' && s.contain === 'none';
        if (!fixed && !salta && s.display !== 'contents' && (s.overflowX !== 'visible' || s.overflowY !== 'visible')) out.push(n);
        if (!salta) absoluta = s.position === 'absolute';
        if (s.position === 'fixed') fixed = true;
      }
      return out;
    }
    // lo que recorta a un elemento (padres con overflow y la pantalla), y si alguno es una tira que se desliza
    function recorte(el) {
      let c = { l: 0, t: 0, r: W, b: H }, desliza = false;
      for (const n of recortadores(el)) {
        const s = cs(n);
        c = inter(c, R(n.getBoundingClientRect()));
        if ((/(auto|scroll)/.test(s.overflowX) && n.scrollWidth > n.clientWidth + 1) || (/(auto|scroll)/.test(s.overflowY) && n.scrollHeight > n.clientHeight + 1)) desliza = true;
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
    const camara = opts.camara && mideCamara({ img, unidades, visible, R, cs, nombre, recortadores, ...opts.camara });
    return { imagen: [img.l, img.t, img.r - img.l, img.b - img.t].map(Math.round), cruces, cortes, sobreImagen, unidades: unidades.length, camara };
  };
})();
