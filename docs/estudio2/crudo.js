'use strict';
// CRUDO: abrir las fotos RAW de una cámara (DNG, CR2, CR3, NEF, ARW, RAF, ORF, RW2, PEF, SRW…) sin mandar nada a ningún
// lado. Casi toda cámara guarda dentro de su RAW la foto ya revelada en JPEG, muchas veces a tamaño completo: aquí se
// buscan todas y se toma la más grande. No se revela el sensor: el margen es el de esa imagen (8 bits), y se dice.
//   flipCrudo.es(file)    → ¿es un RAW? (por su extensión; los navegadores no le ponen tipo)
//   flipCrudo.abre(file)  → {blob, w, h, giro} con el JPEG más grande, ya derecho. Falla con codigo 'SIN_VISTA'.
// No toca la página al cargar: lo usan ESTUDIO y «Abrir archivo» de la computadora.
globalThis.flipCrudo = (() => {
  const EXT = ['dng', 'cr2', 'cr3', 'crw', 'nef', 'nrw', 'arw', 'sr2', 'srf', 'raf', 'orf', 'rw2', 'rwl', 'pef', 'srw', 'x3f', 'iiq', '3fr', 'fff', 'erf', 'mef', 'mos', 'kdc', 'dcr', 'gpr'];
  // (con la coma por delante, para sumarse a la lista de un selector. En un teléfono, vacío: pedir extensiones cambia la
  // galería de Android por el explorador de archivos, y «imagen» ya deja pasar los DNG)
  const ACEPTA = matchMedia('(any-pointer: coarse)').matches ? '' : ',' + EXT.map(e => '.' + e).join(',');
  const es = f => !!f && (/adobe-dng/.test(f.type || '') || new RegExp('\\.(' + EXT.join('|') + ')$', 'i').test(f.name || ''));
  // La medida de un JPEG que empieza en i, leyendo sus segmentos. null si no es uno que el navegador pueda abrir (el
  // JPEG sin pérdida con que algunas guardan el sensor, SOF3, no es una foto).
  function medida(b, i) {
    let p = i + 2;
    for (let n = 0; n < 200 && p + 9 < b.length; n++) {
      if (b[p] !== 0xFF) return null;
      const m = b[p + 1];
      if (m === 0xFF) { p++; continue; }
      if (m === 0xD8 || m === 0x01 || (m >= 0xD0 && m <= 0xD7)) { p += 2; continue; }
      if (m === 0xD9 || m === 0xDA) return null;
      const largo = b[p + 2] << 8 | b[p + 3];
      if (largo < 2) return null;
      if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) {
        const h = b[p + 5] << 8 | b[p + 6], w = b[p + 7] << 8 | b[p + 8], canales = b[p + 9];
        return (m === 0xC0 || m === 0xC1 || m === 0xC2) && b[p + 4] === 8 && w && h && (canales === 3 || canales === 1) ? { w, h } : null;
      }
      p += 2 + largo;
    }
    return null;
  }
  // La orientación que declara el RAW (etiqueta 0x112 de su primer directorio TIFF): el JPEG de adentro casi nunca la trae.
  function tiff(b, base = 0) {
    const le = b[base] === 0x49 && b[base + 1] === 0x49;
    if (!le && !(b[base] === 0x4D && b[base + 1] === 0x4D)) return 0;
    const v = new DataView(b.buffer, b.byteOffset + base), fin = v.byteLength;
    const ifd = v.getUint32(4, le);
    if (ifd + 2 > fin) return 0;
    const n = v.getUint16(ifd, le);
    for (let k = 0; k < n; k++) { const e = ifd + 2 + k * 12; if (e + 12 > fin) break; if (v.getUint16(e, le) === 0x112) { const o = v.getUint16(e + 8, le); return o >= 1 && o <= 8 ? o : 0; } }
    return 0;
  }
  // (CR3 no empieza como TIFF: su directorio va en una caja CMT1)
  function orientacion(b) {
    const o = tiff(b); if (o) return o;
    const tope = Math.min(b.length - 12, 1 << 20);
    for (let i = 0; i < tope; i++) if (b[i] === 0x43 && b[i + 1] === 0x4D && b[i + 2] === 0x54 && b[i + 3] === 0x31) return tiff(b, i + 4) || 0;
    return 0;
  }
  // ¿El JPEG ya trae su propia orientación? (entonces el navegador lo endereza solo)
  function exifDe(b, i) {
    let p = i + 2;
    for (let n = 0; n < 20 && p + 10 < b.length && b[p] === 0xFF; n++) {
      const m = b[p + 1], largo = b[p + 2] << 8 | b[p + 3];
      if (m === 0xDA || m === 0xC0 || m === 0xC2 || largo < 2) return 0;
      if (m === 0xE1 && b[p + 4] === 0x45 && b[p + 5] === 0x78 && b[p + 6] === 0x69 && b[p + 7] === 0x66) return tiff(b, p + 10);
      p += 2 + largo;
    }
    return 0;
  }
  async function abre(file) {
    const b = new Uint8Array(await file.arrayBuffer()), hay = [];
    // (un bucle liso y no indexOf: en un RAW hay un 0xFF cada 256 bytes, y esas llamadas costaban 12 s en un teléfono)
    for (let i = 0, fin = b.length - 12; i < fin; i++) {
      if (b[i] !== 0xFF || b[i + 1] !== 0xD8 || b[i + 2] !== 0xFF) continue;
      const m = medida(b, i); if (m) hay.push({ i, ...m });
    }
    hay.sort((x, y) => y.w * y.h - x.w * x.h || x.i - y.i);
    const giro = orientacion(b);
    for (const h of hay.slice(0, 4)) {
      if (Math.max(h.w, h.h) < 320) break;   // (una miniatura no es la foto)
      const sig = hay.map(x => x.i).filter(x => x > h.i + 2 && !dentro(b, h.i, x)).sort((p, q) => p - q)[0] || b.length;
      const blob = new Blob([b.subarray(h.i, sig)], { type: 'image/jpeg' });
      try {
        const propio = exifDe(b, h.i), im = await imagen(blob);
        // (si el navegador ya la enderezó por su cuenta, o el RAW no pide giro, sale tal cual)
        if (propio > 1 || giro < 2) return { blob, w: im.naturalWidth, h: im.naturalHeight, giro };
        const r = await endereza(im, giro);
        return { ...r, giro };
      } catch (_) {}
    }
    throw Object.assign(new Error('el RAW no trae una vista'), { codigo: 'SIN_VISTA' });
  }
  // ¿El JPEG que empieza en j es la miniatura EXIF del que empieza en i? (va dentro de sus segmentos, antes de la imagen)
  function dentro(b, i, j) {
    let p = i + 2;
    while (p + 4 < b.length && b[p] === 0xFF && b[p + 1] !== 0xDA) { const largo = b[p + 2] << 8 | b[p + 3]; if (largo < 2) return false; if (j > p && j < p + 2 + largo) return true; p += 2 + largo; }
    return false;
  }
  // Un lienzo a archivo, en un hilo aparte. En la página, Chrome deja toBlob para cuando no haya nada que animar, y con la
  // portada de ESTUDIO en movimiento eso eran 13 segundos por foto en un Pixel; en el hilo, 0.2.
  const HILO = "onmessage=async e=>{try{const m=e.data.m,c=new OffscreenCanvas(m.width,m.height);c.getContext('2d').drawImage(m,0,0);postMessage(await c.convertToBlob({type:e.data.t,quality:e.data.q}))}catch(x){postMessage(null)}}";
  async function comprime(c, tipo = 'image/jpeg', q = 0.95) {
    const aqui = () => new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('foto'))), tipo, q));
    if (typeof OffscreenCanvas === 'undefined' || typeof Worker === 'undefined') return aqui();
    let w = null, u = '';
    try {
      const m = await createImageBitmap(c); u = URL.createObjectURL(new Blob([HILO], { type: 'text/javascript' })); w = new Worker(u);
      const b = await new Promise((ok, no) => { w.onmessage = e => ok(e.data); w.onerror = no; w.postMessage({ m, t: tipo, q }, [m]); });
      return b && b.type === tipo ? b : await aqui();
    } catch (_) { return aqui(); } finally { w?.terminate(); if (u) URL.revokeObjectURL(u); }
  }
  async function imagen(blob) {
    const u = URL.createObjectURL(blob), im = new Image();
    try { im.src = u; await im.decode(); return im; } finally { setTimeout(() => URL.revokeObjectURL(u), 4000); }
  }
  async function endereza(im, o) {
    const w = im.naturalWidth, h = im.naturalHeight, k = Math.min(1, 4096 / Math.max(w, h)), W = Math.round(w * k), H = Math.round(h * k), gira = o >= 5;
    const c = document.createElement('canvas'); c.width = gira ? H : W; c.height = gira ? W : H;
    const x = c.getContext('2d');
    x.setTransform(...({ 2: [-1, 0, 0, 1, W, 0], 3: [-1, 0, 0, -1, W, H], 4: [1, 0, 0, -1, 0, H], 5: [0, 1, 1, 0, 0, 0], 6: [0, 1, -1, 0, H, 0], 7: [0, -1, -1, 0, H, W], 8: [0, -1, 1, 0, 0, W] })[o]);
    x.drawImage(im, 0, 0, W, H);
    const blob = await comprime(c), r = { blob, w: c.width, h: c.height };
    c.width = 0; c.height = 0; return r;
  }
  return { es, abre, comprime, ACEPTA, EXT };
})();
