'use strict';
// CRUDO → PELÍCULA. Un DNG abierto en ESTUDIO guarda, además de su foto, el archivo del sensor (doc.fondo.crudo =
// {fotoId}); al ponerle una película, la foto se revela desde esos números y no desde el JPEG (../crudo-sensor.js).
//   CrudoFilm.abre(file)  → {foto: Blob, w, h, propia} o null si ese RAW no se puede leer desde el sensor
//   CrudoFilm.revelada(d, id, ajustes, w, h, revelador, repinta) → lienzo de la foto ya revelada, o null (todavía no, o no hay)
//   CrudoFilm.prepara(d)  → espera a que el RAW de la pieza esté leído (antes de sacarla)
const CrudoFilm = (() => {
  const TIPO = 'image/x-adobe-dng', ruta = new URL('../crudo-sensor.js', document.currentScript.src).href;
  const leidos = new Map(), hechas = new Map(), pidiendo = new Map();
  let motor = null;
  const carga = () => motor || (motor = globalThis.flipSensorCrudo ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = ruta; s.onload = ok; s.onerror = () => { motor = null; no(new Error('crudo-sensor.js')); }; document.head.append(s); }));
  // (se lee en un hilo aparte: son millones de números y la mesa no debe trabarse)
  function lee(buf) {
    return new Promise((ok, no) => {
      const t = new Worker(ruta), fin = (f, v) => { t.terminate(); f(v); };
      t.onmessage = e => (e.data.mal ? fin(no, Object.assign(new Error(e.data.mal), { codigo: e.data.codigo })) : fin(ok, e.data.r));
      t.onerror = e => fin(no, new Error(e.message || 'hilo')); t.postMessage(buf, [buf]);
    });
  }
  const guarda = (id, r) => { leidos.delete(id); leidos.set(id, r); while (leidos.size > 1) leidos.delete(leidos.keys().next().value); };
  function pide(id) {
    if (leidos.has(id)) return Promise.resolve(leidos.get(id));
    if (!pidiendo.has(id)) pidiendo.set(id, Promise.all([flipProyectos.foto(id), carga()]).then(([b]) => { if (!b) throw new Error('falta el RAW'); return b.arrayBuffer(); }).then(lee).then(r => { guarda(id, r); return r; }).finally(() => pidiendo.delete(id)));
    return pidiendo.get(id);
  }
  async function abre(file) {
    let r; try { await carga(); r = await lee(await file.arrayBuffer()); } catch (e) { if (e.codigo !== 'NO_SOPORTADO') console.error(e); return null; }
    const m = flipSensorCrudo.medida(r); let vista = null;
    let ev = flipSensorCrudo.mide(r);
    try { vista = await flipCrudo.abre(file); const im = await createImageBitmap(vista.blob); if (Math.abs(im.width / im.height - m.w / m.h) < 0.03) ev = flipSensorCrudo.casa(r, im); im.close(); } catch (_) {}
    // (varios teléfonos traen dentro solo una vista chica: entonces la foto de trabajo también sale del sensor)
    if (!vista || Math.max(vista.w, vista.h) < 0.6 * Math.max(m.w, m.h) || Math.abs(vista.w / vista.h - m.w / m.h) > 0.03) { const c = flipSensorCrudo.imagen(r, 4096, ev), blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.95)); vista = { blob, w: c.width, h: c.height, propia: true }; c.width = c.height = 0; }
    const id = await flipProyectos.guardaFoto(new Blob([file], { type: TIPO })); guarda(id, r);
    return { foto: vista.blob, w: vista.w, h: vista.h, propia: !!vista.propia, id, ev: +ev.toFixed(3) };
  }
  const suyo = d => (d.fondo?.tipo === 'imagen' && d.fondo.crudo?.fotoId) || null;
  function revelada(d, id, o, w, h, R, repinta) {
    const c = suyo(d); if (!c || !R.gl) return null;
    const r = leidos.get(c); if (!r) { pide(c).then(repinta, e => console.error(e)); return null; }
    const m = flipSensorCrudo.medida(r), tope = Math.max(w, h) > 2560 ? 4096 : 2560, k = Math.min(1, tope / Math.max(m.w, m.h)), W = Math.round(m.w * k), H = Math.round(m.h * k), clave = [c, id, o.seed, W].join('|');
    let F = hechas.get(clave);
    if (!F) {
      const gl = R.gl(); if (!gl) return null;
      const luz = flipSensorCrudo.paraFilm(gl, r, W, H, { ev: d.fondo.crudo.ev ?? null }); let s;
      try { s = R.develop(gl.canvas, { ...o, w: W, h: H, luces: 0, hdr: luz }); if (!s) return null; F = document.createElement('canvas'); F.width = W; F.height = H; F.getContext('2d').drawImage(s, 0, 0); } finally { luz.suelta(); }
      F.__clave = clave; while (hechas.size > 1) { const [a, b] = hechas.entries().next().value; b.width = b.height = 0; hechas.delete(a); }
      hechas.set(clave, F);
    }
    return F;
  }
  return { TIPO, abre, revelada, suyo, prepara: d => { const c = d && suyo(d); return c ? pide(c).catch(e => console.error(e)) : null; } };
})();
