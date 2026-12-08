'use strict';

(() => {
  const $ = (id) => document.getElementById(id);
  const art = $('art');
  const ctx = art.getContext('2d');
  const fondo = new OffscreenCanvas(1, 1);
  const def = Lienzo.tipo('trazo');
  let doc = { objects: [] };
  let seleccion;
  let gestos;
  let modulo;
  let pendiente = false;
  let secuencia = 0;
  let mover;
  const atras = [];
  const adelante = [];

  function entorno() { return BancoPincel.entorno(art, doc, true); }
  function elegida() { return doc.objects.find((objeto) => objeto.id === seleccion) || null; }

  function repinta() {
    if (pendiente) return;
    pendiente = true;
    requestAnimationFrame(pinta);
  }

  const seMueve = () => doc.objects.some((o) => !o.oculta && def.seMueve(o));
  let ultimo = -Infinity;
  function pinta(ms) {
    pendiente = false;
    ultimo = ms;
    ctx.clearRect(0, 0, art.width, art.height);
    ctx.drawImage(fondo, 0, 0);
    const en = entorno();
    const t = ms / 4000;
    for (const objeto of doc.objects) BancoPincel.capa(ctx, objeto, en, t % 1);
    const objeto = elegida();
    const grupo = $('marco').firstElementChild;
    grupo.style.display = objeto && !gestos ? '' : 'none';
    if (!objeto || gestos) return;
    const medida = def.caja(objeto, en);
    const w = medida.w * en.u * objeto.escala + 12;
    const h = medida.h * en.u * objeto.escala + 12;
    grupo.setAttribute('transform', 'translate(' + objeto.x * en.w + ' ' + objeto.y * en.h
      + ') rotate(' + objeto.giro * 180 / Math.PI + ')');
    const rect = grupo.firstElementChild;
    for (const [a, b] of Object.entries({ x: -w / 2, y: -h / 2, width: w, height: h })) rect.setAttribute(a, b);
    const asas = grupo.querySelectorAll('circle');
    [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].forEach(([x, y], i) => {
      asas[i].setAttribute('cx', x);
      asas[i].setAttribute('cy', y);
    });
  }

  function paso() {
    atras.push({ doc: structuredClone(doc), seleccion });
    if (atras.length > 45) atras.shift();
    adelante.length = 0;
  }
  function historia(origen, destino) {
    cierra();
    if (!origen.length) return;
    destino.push({ doc: structuredClone(doc), seleccion });
    ({ doc, seleccion } = origen.pop());
    tira();
    repinta();
  }
  function aLocal(o, p) {
    const x = p.px - o.x * art.width;
    const y = p.py - o.y * art.height;
    const co = Math.cos(o.giro);
    const si = Math.sin(o.giro);
    const k = entorno().u * o.escala;
    return { x: (x * co + y * si) / k, y: (y * co - x * si) / k };
  }

  const api = Lienzo.api = {
    doc: () => doc,
    elegida,
    capa: (id) => doc.objects.find((objeto) => objeto.id === id) || null,
    agrega(capa, { sinPaso = false } = {}) {
      if (!sinPaso) paso();
      Object.assign(capa, { id: capa.id || String(++secuencia), x: .5, y: .5, escala: 1, giro: 0, opacidad: 1, ...capa });
      doc.objects.push(capa);
      seleccion = capa.id;
      repinta();
      return capa;
    },
    elige(id) { seleccion = id; tira(); repinta(); },
    quita(id, { sinPaso = false } = {}) {
      if (!sinPaso) paso();
      doc.objects = doc.objects.filter((objeto) => objeto.id !== id);
      if (seleccion === id) seleccion = null;
      tira();
      repinta();
    },
    paso,
    repinta,
    guarda() {},
    cambia(fn) { paso(); fn(); repinta(); },
    tomaGestos(m) { gestos = m; tira(); repinta(); },
    sueltaGestos() { gestos = null; tira(); repinta(); },
    aLocal,
    panel(el) { modulo = el; tira(); },
    entorno,
    selectorColor: BancoPincel.selectorColor,
  };

  function boton(texto, accion) {
    const b = document.createElement('button');
    b.textContent = texto;
    b.onclick = accion;
    return b;
  }

  function tira() {
    const lista = $('tira');
    const titulo = document.createElement('b');
    titulo.textContent = gestos || elegida() ? 'TRAZO' : 'PIEZA';
    lista.replaceChildren(titulo);
    $('panel').replaceChildren(...(modulo ? [modulo] : []));
    $('pincel').setAttribute('aria-pressed', String(Boolean(gestos)));
    if (gestos) {
      const listo = boton('✓ LISTO', cierra);
      listo.id = 'listo';
      lista.append(listo);
    } else if (elegida()) {
      const o = elegida();
      lista.append(
        boton('COLOR', () => {
          const sel = api.selectorColor({
            color: o.color, nombre: 'COLOR',
            alCambiar: (hex) => { o.color = hex; },
            alSoltar: api.guarda,
          });
          api.panel(sel.caja);
        }),
        boton('GIRAR', () => api.cambia(() => { o.giro += Math.PI / 12; })),
        boton('BORRAR', () => api.quita(o.id)),
      );
    }
  }

  function entra() { if (!gestos) def.alTecla(api); }
  function cierra() {
    if (gestos) def.alSalir();
    gestos = modulo = null;
    tira();
    repinta();
  }

  function punto(e) {
    const r = art.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    return { x, y, px: x * art.width, py: y * art.height, presion: e.pressure, id: e.pointerId, tipo: e.pointerType };
  }
  art.onpointerdown = (e) => {
    if (e.button !== 0) return;
    art.setPointerCapture(e.pointerId);
    const p = punto(e);
    if (gestos) gestos.abajo(p, e);
    else if (elegida()) {
      const local = aLocal(elegida(), p);
      const tolerancia = (e.pointerType === 'touch' ? 20 : 4) / (entorno().u * elegida().escala);
      if (def.toca(elegida(), local.x, local.y, entorno(), tolerancia)) mover = { p, x: elegida().x, y: elegida().y };
    }
  };
  art.onpointermove = (e) => {
    const p = punto(e);
    if (gestos) gestos.mueve(p, e);
    else if (mover) {
      if (!mover.movida) paso();
      mover.movida = true;
      elegida().x = mover.x + p.x - mover.p.x;
      elegida().y = mover.y + p.y - mover.p.y;
      repinta();
    }
  };
  art.onpointerup = (e) => {
    if (gestos) gestos.arriba(punto(e), e);
    mover = null;
  };
  art.onpointercancel = (e) => {
    gestos?.cancela(punto(e), e);
    mover = null;
  };

  const riel = $('riel');
  for (const texto of ['TEXTO', 'FORMA', 'IMAGEN', 'PINCEL', 'FONDO']) {
    const b = boton(texto, texto === 'PINCEL' ? entra : cierra);
    if (texto === 'PINCEL') b.id = 'pincel';
    riel.append(b);
  }
  $('undo').onclick = () => historia(atras, adelante);
  $('redo').onclick = () => historia(adelante, atras);
  $('capas').onclick = () => {
    cierra();
    const lista = document.createElement('div');
    for (const o of [...doc.objects].reverse()) lista.append(boton('TRAZO', () => {
      modulo = null;
      api.elige(o.id);
    }));
    api.panel(lista);
  };
  const resize = () => {
    const r = $('pieza').getBoundingClientRect();
    art.width = fondo.width = Math.round(r.width);
    art.height = fondo.height = Math.round(r.height);
    $('marco').setAttribute('viewBox', '0 0 ' + art.width + ' ' + art.height);
    BancoPincel.paisaje(fondo.getContext('2d'), art.width, art.height);
    repinta();
  };
  new ResizeObserver(resize).observe($('pieza'));
  function anima(ms) {
    if (!mover && ms - ultimo >= 85 && seMueve()) repinta();
    requestAnimationFrame(anima);
  }
  requestAnimationFrame(anima);
  tira();
  resize();
})();
