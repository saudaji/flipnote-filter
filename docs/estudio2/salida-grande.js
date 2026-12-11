'use strict';
// LA SALIDA GRANDE (ESTUDIO único · pieza C). PIEZA › TAMAÑO elige a qué medida sale la imagen fija de SACAR: 1080 (1920
// la 16:9), como siempre, o MÁXIMO: a la medida de la foto de fondo —un punto de la foto, un punto de la imagen—, hasta
// 4096 de lado mayor (como CAPAS). Se recuerda en el proyecto (`doc.salida = 'max'`, campo AÑADIDO; sin él, 1080).
// La pestaña solo aparece cuando la foto de fondo da más que 1080: a quien no la usa no le cuesta ni un toque ni una
// tecla. Tampoco va en las piezas de plantilla (en su MÁS no cabe una tecla más a 360 px). El GIF, el video del bucle y
// el JUEGO siguen a 1080.
// La imagen grande se arma en UN lienzo que se suelta al terminar (width = 0); si el aparato no puede (en iPhone un
// lienzo grande falla callado), sale a 1080 con un aviso. Sale en JPEG, como SNAP en CAPAS: una foto de 4096 en PNG
// pesaría decenas de MB.
const SalidaGrande = (() => {
  const D = Dibujo, TOPE = 4096;
  // La medida MÁXIMA de la imagen fija de una pieza (o null si no gana nada sobre la de siempre).
  function medida(d) {
    const f = d?.fondo;if (f?.tipo !== 'imagen' || !f.fotoId || f.medio || f.mosaico) return null;
    const im = D.imagen(f.fotoId);if (!im) return null;
    const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height, a = D.formats[d.format][2], e = D.clamp(f.escala || 1, 1, 6);
    let w = Math.min(iw, ih * a) / e;
    w = Math.floor(Math.min(w, TOPE, TOPE * a));
    while (w > 1 && Math.round(w / a) > TOPE) w--;
    const base = d.format === 3 ? 1920 : 1080;
    return w > base ? { w, h: Math.round(w / a), base, hb: Math.round(base / a) } : null;
  }
  async function grande(d, foto, progreso, nombre) {
    if (d?.salida !== 'max') return null;
    const m = medida(d);if (!m) return null;
    progreso('SACANDO ' + m.w + ' × ' + m.h);
    const c = document.createElement('canvas');c.__capa = 'salida:grande';
    try {
      c.width = m.w;c.height = m.h;
      if (c.width !== m.w || c.height !== m.h) throw new Error('lienzo');
      D.draw(c, d, foto, 0);
      const x = c.getContext('2d');
      if (!x || x.getImageData(c.width >> 1, c.height >> 1, 1, 1).data[3] === 0) throw new Error('lienzo vacío');
      const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .92));
      if (!blob || !blob.size) throw new Error('sin archivo');
      return { name: nombre + '-' + D.formats[d.format][0].toLowerCase() + '-' + m.w + '.jpg', blob };
    } catch (err) {
      console.error(err);progreso('NO SE PUDO A ' + m.w + ' · SALE A ' + m.base);
      await new Promise(ok => setTimeout(ok, 1600));
      return null;
    } finally { c.width = 0;c.height = 0; }
  }
  Carrete.grande = grande;
  // PIEZA › TAMAÑO: dos fichas dibujadas (el cuadro a escala de la otra y su medida).
  const estilo = n => getComputedStyle(document.body).getPropertyValue(n).trim();
  function pinta(c, id, m) {
    const g = c.getContext('2d'), W = c.width, H = c.height, ink = estilo('--ink') || '#f3eedd';
    g.setTransform(1, 0, 0, 1, 0, 0);g.globalAlpha = 1;g.fillStyle = estilo('--key') || '#2d3324';g.fillRect(0, 0, W, H);
    const a = m.w / m.h, alto = H * .5, bw = Math.min(W * .74, alto * a), bh = bw / a, x0 = (W - bw) / 2, y0 = H * .06 + (alto - bh) / 2;
    const k = id === 'max' ? 1 : m.base / m.w;
    g.strokeStyle = ink;g.lineWidth = Math.max(1, W * .014);g.setLineDash([W * .03, W * .025]);g.globalAlpha = .55;g.strokeRect(x0, y0, bw, bh);
    g.setLineDash([]);g.globalAlpha = 1;g.fillStyle = ink;g.fillRect(x0, y0 + bh * (1 - k), bw * k, bh * k);
    g.textAlign = 'center';g.textBaseline = 'alphabetic';
    g.font = '800 ' + Math.round(H * .2) + 'px Chivo, system-ui, sans-serif';g.fillText(id === 'max' ? 'MÁX' : String(m.base), W / 2, H * .8, W * .92);
    g.font = '600 ' + Math.round(H * .13) + 'px Chivo, system-ui, sans-serif';g.fillText(id === 'max' ? m.w + '×' + m.h : m.base + '×' + m.hb, W / 2, H * .96, W * .94);
  }
  Banda.registraPestana({ id: 'tamano', donde: 'pieza', crea: (o, A) => {
    const d = state.doc;if (!d || d.objects.some(x => x.role) || !medida(d)) return null;
    return { id: 'tamano', nombre: 'TAMAÑO', icono: 'tamano', spec: () => {
      const m = medida(state.doc);
      return { clave: 'salida-tamano', prop: null, titulo: 'TAMAÑO DE LA IMAGEN', actual: d.salida === 'max' ? 'max' : 'base',
        opciones: [{ id: 'base', nombre: m.base + ' × ' + m.hb }, { id: 'max', nombre: 'MÁXIMO · ' + m.w + ' × ' + m.h }],
        aplica: id => { if (id === 'max') d.salida = 'max';else delete d.salida; },
        sello: id => 'TM|' + id + '|' + m.w + 'x' + m.h + '|' + estilo('--key') + estilo('--ink'),
        pinta: id => c => pinta(c, id, m) };
    } };
  } });
  return { medida, grande };
})();
