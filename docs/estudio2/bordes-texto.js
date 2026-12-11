'use strict';
// LOS BORDES DEL TEXTO (ESTUDIO único · pieza C): CONTORNO, PLACA, SOMBRA y DOBLE, los de la capa TEXTO de CAPAS, con los
// campos de CONTRATO §8 (`contorno` '#rrggbb' + `grosor` 0,01–0,22 del cuerpo, `placa` true, `sombra` true, `doble`
// '#rrggbb'). Los mandos, en la capa de texto: MÁS › ESTILO (LISO · CONTORNO · PLACA · SOMBRA · DOBLE, cada ficha con
// el propio texto de la capa; un toque pone, otro quita) y, con contorno o doble puestos, MÁS › BORDE (su color, en la
// fila de COLOR) y MÁS › GROSOR. Una capa sin esos campos se dibuja por el camino de siempre, punto por punto; VIDEO
// trae su sombra dura de un punto, como en CAPAS. `deCapas` (lo de CAPAS que aún no tiene par) viaja con la capa —al
// duplicar, guardar y reabrir— y no se dibuja.
// Cómo: el tipo `texto` de lienzo.js se envuelve (Lienzo.registra con el mismo nombre). Debajo de la letra se pintan,
// con su misma letra, renglones, curva y movimiento, la placa, la sombra y las orillas; cada orilla se traza pidiéndole
// al texto que se pinte con `fill` cambiado por `stroke` en ese lienzo, sin efecto ni grano (esos los lleva la letra).
const BordesTexto = (() => {
  const base = Lienzo.tipo('texto');
  if (!base || base.__bordes) return null;
  const D = Dibujo, HEX = /^#[0-9a-f]{6}$/i, EM = 100;   // (el cuerpo de la letra en unidades de la capa: flipTipos a 100)
  const luz = h => { const n = parseInt(String(h).slice(1), 16);return HEX.test(h) ? ((n >> 16 & 255) * .299 + (n >> 8 & 255) * .587 + (n & 255) * .114) / 255 : .5; };
  // (como CAPAS: la letra sobre su placa, del tono contrario; la sombra, dura y oscura —sobre un fondo claro se ve aun con
  //  letra oscura—; la orilla de debajo del DOBLE, oscura salvo con tinta muy oscura)
  const sobrePlaca = t => luz(t) > .6 ? '#141414' : '#ffffff';
  const SOMBRA = '#24202a';
  const orillaDe = t => luz(t) < .25 ? '#f3eedd' : '#151526';
  const grosorDe = o => D.clamp(Number.isFinite(+o.grosor) && o.grosor != null ? +o.grosor : .06, .01, .22);
  const conContorno = o => HEX.test(o?.contorno), conDoble = o => HEX.test(o?.doble);
  const algo = o => conContorno(o) || conDoble(o) || o?.placa === true || o?.sombra === true;
  const tiene = o => algo(o) || o?.letra === 'VIDEO';
  const PUNTOS = new Set(['PIXEL', 'VIDEO']);
  // La caja del bloque de letra (sin el margen de la caja de la capa): la recta o la del arco.
  function bloque(o) { const m = Lienzo.mideTexto(o), b = base.caja(o);return { W: Math.max(1, (b.w - 16) / 1.08), H: Math.max(1, b.h - m.capH * .5), b }; }
  // Lo que cada cosa sale del bloque, en unidades de la capa: [a los lados, arriba, abajo].
  function margen(o) {
    const g = grosorDe(o) * EM;let x = 0, ar = 0, ab = 0;
    const pon = (a, b, c) => { x = Math.max(x, a);ar = Math.max(ar, b);ab = Math.max(ab, c); };
    if (conContorno(o) || conDoble(o)) { const r = g + (conDoble(o) ? 8 : 0) + 2;pon(r, r, r + 22); }
    if (o.sombra) pon(14, 4, 40);
    if (o.letra === 'VIDEO' && o.placa !== true) pon(12, 2, 34);
    if (o.placa === true) pon(38, 46, 54);
    return [x, ar, ab];
  }
  // UNA PASADA de la letra debajo de la de verdad: corrida (dx, dy), trazada (`trazo`: ancho de la orilla) y/o rellena.
  function pasada(c, q, t, en, { dx = 0, dy = 0, trazo = 0, color = null, junta = 'round', relleno = true }) {
    const propio = Object.getOwnPropertyDescriptor(c, 'fill'), P = Object.getPrototypeOf(c);
    c.save();
    if (dx || dy) c.translate(dx, dy);
    if (trazo) { c.lineWidth = trazo;c.lineJoin = junta;c.miterLimit = 3;c.lineCap = 'round';c.strokeStyle = color || q.color; }
    c.fill = function (p, r) { if (trazo) P.stroke.call(this, p);if (relleno) P.fill.call(this, p, r); };
    try { base.dibuja(c, q, t, en); } finally { if (propio) Object.defineProperty(c, 'fill', propio);else delete c.fill;c.restore(); }
  }
  function placa(c, o, t, tinta) {
    const { W, H } = bloque(o), e = D.estadoMov(o.mov, t, 0);
    D.conMov(c, e, W, H, k => {
      k.fillStyle = tinta;k.beginPath();
      if (k.roundRect) k.roundRect(-W / 2 - 34, -H / 2 - 42, W + 68, H + 92, 28);else k.rect(-W / 2 - 34, -H / 2 - 42, W + 68, H + 92);
      k.fill();
    });
  }
  function dibuja(c, o, t, en) {
    if (!tiene(o)) { base.dibuja(c, o, t, en);return; }
    const tinta = o.color || en.paleta[1], g = grosorDe(o) * EM, junta = PUNTOS.has(o.letra) ? 'miter' : 'round';
    const llano = { ...o, efecto: 0, grano: 0 };   // (debajo, sin efecto ni grano: esos van en la letra)
    if (o.placa === true) placa(c, o, t, tinta);
    if (o.sombra === true) pasada(c, { ...llano, color: SOMBRA }, t, en, { dx: 8, dy: 10, trazo: 7.5, junta });
    else if (o.letra === 'VIDEO' && o.placa !== true) pasada(c, { ...llano, color: luz(tinta) < .25 ? '#ffffff' : '#111111' }, t, en, { dx: 10, dy: 10 });
    if (conDoble(o)) pasada(c, llano, t, en, { trazo: 2 * g + 16, color: o.doble, junta, relleno: false });
    if (conContorno(o) || conDoble(o)) pasada(c, llano, t, en, { trazo: 2 * g, color: conContorno(o) ? o.contorno : orillaDe(tinta), junta, relleno: false });
    base.dibuja(c, o.placa === true ? { ...o, color: sobrePlaca(tinta) } : o, t, en);
  }
  function caja(o, en) {
    const b = base.caja(o, en);if (!tiene(o)) return b;
    const { W, H } = bloque(o), [x, ar, ab] = margen(o), v = Math.max(ar, ab);
    return { w: Math.max(b.w, W + 2 * x + 8), h: Math.max(b.h, H + 2 * v + 8) };
  }
  function toca(o, x, y, en, holgura = 0) {
    if (base.toca?.(o, x, y, en, holgura)) return true;
    if (!tiene(o)) return false;
    const b = caja(o, en);return Math.abs(x) <= Math.max(b.w / 2, holgura) && Math.abs(y) <= Math.max(b.h / 2, holgura);
  }
  Lienzo.registra('texto', { ...base, dibuja, caja, toca, __bordes: base });

  // ── LOS MANDOS ─────────────────────────────────────────────────────────────────────────────────────────────────
  const ESTILOS = [['liso', 'LISO'], ['contorno', 'CONTORNO'], ['placa', 'PLACA'], ['sombra', 'SOMBRA'], ['doble', 'DOBLE']];
  const ultimo = new WeakMap();   // (de qué orilla es el color de BORDE: la última que se puso en esa capa)
  const tintaDe = o => o.color || Dibujo.paletteOf(state.doc)[2];
  const sinNada = { contorno: undefined, doble: undefined, placa: undefined, sombra: undefined };
  // El color de una orilla nueva: la tinta de la pieza (o negro o crema) que mejor se separa a la vez de la letra y del
  // fondo; una orilla del color del fondo no se vería ni en la ficha ni en la pieza.
  const lumi = h => { const n = parseInt(h.slice(1), 16), f = c => { c /= 255;return c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; };return .2126 * f(n >> 16 & 255) + .7152 * f(n >> 8 & 255) + .0722 * f(n & 255); };
  const separa = (a, b) => { const x = lumi(a), y = lumi(b);return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  function vistoso(o, evita = '') {
    const pal = Dibujo.paletteOf(state.doc).slice(1), t = tintaDe(o), f = pal[0];
    const cand = [...pal.slice(1), '#151526', '#f3eedd'].filter(c => HEX.test(c) && c.toLowerCase() !== String(t).toLowerCase() && c.toLowerCase() !== evita.toLowerCase());
    let mejor = orillaDe(t), m = -1;
    for (const c of cand) { const s = Math.min(separa(c, t), separa(c, f));if (s > m) { m = s;mejor = c.toLowerCase(); } }
    return mejor;
  }
  function cambioDe(o, id) {
    if (id === 'liso') return { ...sinNada };
    if (id === 'contorno') return { ...sinNada, contorno: conContorno(o) ? o.contorno : vistoso(o) };
    if (id === 'doble') return { ...sinNada, doble: conDoble(o) ? o.doble : vistoso(o, conContorno(o) ? o.contorno : vistoso(o)) };
    return { ...sinNada, [id]: true };
  }
  const puesto = (o, id) => id === 'liso' ? !algo(o) : id === 'contorno' ? conContorno(o) : id === 'doble' ? conDoble(o) : o[id] === true;
  function alterna(o, id) {
    if (id === 'liso') { for (const k of ['contorno', 'doble', 'placa', 'sombra', 'grosor']) delete o[k];return; }
    if (puesto(o, id)) { delete o[id];if (!conContorno(o) && !conDoble(o)) delete o.grosor;return; }
    if (id === 'contorno' || id === 'doble') { o[id] = cambioDe(o, id)[id];ultimo.set(o, id); } else o[id] = true;
  }
  const campoColor = o => { const u = ultimo.get(o);return u && HEX.test(o[u]) ? u : conContorno(o) ? 'contorno' : 'doble'; };
  Banda.registraIcono('estilo', '<path d="M4.5 19.5L10 4.5h4l5.5 15"/><path d="M7.4 13.5h9.2"/><path d="M2.5 21.5h19" opacity=".5"/>');
  Banda.registraPestana({ id: 'estilo', donde: 'capa', crea: (o, A) => o?.tipo !== 'texto' ? null : { id: 'estilo', nombre: 'ESTILO', icono: 'estilo', spec: () => ({
    clave: 'estilo-texto', prop: null, titulo: 'ESTILO', opciones: ESTILOS.map(([id, nombre]) => ({ id, nombre })), actual: null, repite: true,
    pulsada: id => puesto(o, id), aplica: id => alterna(o, id),
    sello: id => 'ES|' + id + '|' + A.firma(o),
    pinta: id => c => Fichas.capa(c, o, cambioDe(o, id), .3, { corto: true }),
  }) } });
  Banda.registraPestana({ id: 'borde-color', donde: 'capa', crea: (o, A) => o?.tipo !== 'texto' || !(conContorno(o) || conDoble(o)) ? null : { id: 'borde-color', nombre: 'BORDE', icono: 'color', fila: rail => {
    A.filaColor(rail, { titulo: 'BORDE', lee: () => o[campoColor(o)] || null, pon: hex => { o[campoColor(o)] = hex; } });
    rail.lastElementChild?.querySelector('[data-k=fino]')?.remove();   // (con ‹ delante, la fila no cabe a 360: el color libre va en el espectro)
  } } });
  Banda.registraPestana({ id: 'borde-grosor', donde: 'capa', crea: (o, A) => o?.tipo !== 'texto' || !(conContorno(o) || conDoble(o)) ? null : { id: 'borde-grosor', nombre: 'GROSOR', icono: 'grosor', fila: rail => {
    const f = A.div('viva forma');
    f.append(A.deslizador({ nombre: 'Grosor del borde', min: 1, max: 22, valor: Math.round(grosorDe(o) * 100), imanes: [6], texto: String, pon: x => { o.grosor = x / 100; } }));
    rail.append(f);
  } } });
  return { base, tiene, grosorDe, alterna, ESTILOS };
})();
