// FLIP · GIF: codificador GIF89a propio, para los bucles cortos de PÍXEL (pixelart.js).
//
// La imagen ya llega con su paleta corta (índices de 0 a n − 1, uno por punto), así que aquí no se
// cuantiza nada: se escribe el archivo tal cual lo pide el formato.
//   · tabla de color global (la paleta, rellenada hasta potencia de dos) y bucle infinito;
//   · cada cuadro, con su retardo en centésimas; si un cuadro sale igual que el anterior, el anterior
//     dura más en vez de repetirse;
//   · desde el segundo cuadro solo se escribe el rectángulo que cambió, y dentro de él lo que no cambió
//     va transparente: lo quieto se queda puesto (eliminación «no tocar») y comprime casi a nada;
//   · LZW de código variable (de 3 a 12 bits) con limpieza al llenarse el diccionario, propio: el
//     diccionario es directo (prefijo × 256 + índice) con sellos de generación, así que limpiarlo no
//     cuesta nada.
// Se puede usar aquí mismo o en un trabajador aparte (flipGif.trabajador()): el mismo código corre en
// los dos sitios, y el trabajador recibe los cuadros por transferencia, sin copiarlos.
//
//   const g = flipGif.nuevo(ancho, alto, paletaRGB /* Uint8Array 3·n */, { transparente: índice libre })
//   g.cuadro(indices /* Uint8Array ancho·alto */, retardoCs)   g.fin() → Uint8Array con el archivo
//   flipGif.trabajador() → { cuadro(indices, cs), fin() → Promise<Blob>, cancelar() } (o null sin trabajadores)
(function () {
  'use strict';

  function nucleo() {
    // ── Escritura de bytes en trozos ──────────────────────────────────────────────────
    function Bytes() { this.parts = []; this.buf = new Uint8Array(65536); this.n = 0; this.total = 0; }
    Bytes.prototype.byte = function (b) {
      if (this.n === this.buf.length) { this.parts.push(this.buf); this.buf = new Uint8Array(this.buf.length); this.n = 0; }
      this.buf[this.n++] = b; this.total++;
    };
    Bytes.prototype.word = function (w) { this.byte(w & 255); this.byte((w >> 8) & 255); };
    Bytes.prototype.str = function (s) { for (let i = 0; i < s.length; i++) this.byte(s.charCodeAt(i)); };
    Bytes.prototype.bytes = function (arr, len) { for (let i = 0; i < len; i++) this.byte(arr[i]); };
    Bytes.prototype.out = function () {
      const all = new Uint8Array(this.total);
      let o = 0;
      for (const p of this.parts) { all.set(p, o); o += p.length; }
      all.set(this.buf.subarray(0, this.n), o);
      return all;
    };

    // ── LZW ────────────────────────────────────────────────────────────────────────────
    // Diccionario directo: la clave es prefijo·256 + índice (prefijo < 4096); una entrada vale si su
    // sello es el de la generación en curso. Limpiar = cambiar de generación.
    const sello = new Int32Array(4096 * 256), codigo = new Int16Array(4096 * 256);
    let generacion = 1;
    function lzw(px, len, minBits, out) {
      const limpiar = 1 << minBits, fin = limpiar + 1;
      let bits = minBits + 1, siguiente = fin + 1;
      let acc = 0, accBits = 0;
      const bloque = new Uint8Array(255);
      let nb = 0;
      const emiteByte = b => { bloque[nb++] = b; if (nb === 255) { out.byte(255); out.bytes(bloque, 255); nb = 0; } };
      const emite = c => {
        acc |= c << accBits; accBits += bits;
        while (accBits >= 8) { emiteByte(acc & 255); acc >>>= 8; accBits -= 8; }
      };
      generacion++;
      if (generacion > 0x7ffffff0) { sello.fill(0); generacion = 1; }
      out.byte(minBits);
      emite(limpiar);
      let prefijo = px[0];
      for (let i = 1; i < len; i++) {
        const k = px[i], clave = (prefijo << 8) | k;
        if (sello[clave] === generacion) { prefijo = codigo[clave]; continue; }
        emite(prefijo);
        if (siguiente < 4096) {
          sello[clave] = generacion; codigo[clave] = siguiente;
          // (el lector sube de tamaño un código después que quien escribe: se sube al asignar 2^bits)
          if (siguiente === (1 << bits) && bits < 12) bits++;
          siguiente++;
        } else {
          emite(limpiar);
          generacion++;
          bits = minBits + 1; siguiente = fin + 1;
        }
        prefijo = k;
      }
      emite(prefijo);
      emite(fin);
      if (accBits > 0) emiteByte(acc & 255);
      if (nb) { out.byte(nb); out.bytes(bloque, nb); }
      out.byte(0);
    }

    // ── El archivo ─────────────────────────────────────────────────────────────────────
    function Gif(w, h, paleta, opciones) {
      const o = opciones || {};
      const n = Math.max(2, Math.floor(paleta.length / 3));
      let tam = 1; while ((1 << tam) < n) tam++;
      this.w = w; this.h = h; this.tam = tam; this.minBits = Math.max(2, tam);
      this.trans = typeof o.transparente === 'number' && o.transparente >= 0 && o.transparente < (1 << tam) ? o.transparente : -1;
      this.out = new Bytes();
      this.prev = null;          // el cuadro tal como queda en pantalla tras el último escrito
      this.pend = null;          // el último cuadro, sin escribir aún (por si el siguiente es igual)
      this.cuadros = 0;
      const out = this.out;
      out.str('GIF89a');
      out.word(w); out.word(h);
      out.byte(0x80 | 0x70 | (tam - 1)); out.byte(0); out.byte(0);
      for (let i = 0; i < (1 << tam); i++) {
        if (i < n) { out.byte(paleta[i * 3]); out.byte(paleta[i * 3 + 1]); out.byte(paleta[i * 3 + 2]); }
        else { out.byte(0); out.byte(0); out.byte(0); }
      }
      // bucle infinito
      out.byte(0x21); out.byte(0xff); out.byte(11); out.str('NETSCAPE2.0'); out.byte(3); out.byte(1); out.word(0); out.byte(0);
    }
    // Escribe el cuadro pendiente: el rectángulo que cambia frente a lo que hay en pantalla.
    Gif.prototype._escribe = function () {
      const f = this.pend; if (!f) return;
      this.pend = null;
      const { w, h } = this, px = f.px, out = this.out;
      let x0 = 0, y0 = 0, x1 = w - 1, y1 = h - 1, usaTrans = false;
      const prev = this.prev;
      if (prev && this.trans >= 0) {
        x0 = w; y0 = h; x1 = -1; y1 = -1;
        for (let y = 0; y < h; y++) {
          const r = y * w;
          for (let x = 0; x < w; x++) if (px[r + x] !== prev[r + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        }
        if (x1 < 0) { x0 = 0; y0 = 0; x1 = 0; y1 = 0; }    // (igual que el anterior: un punto transparente)
        usaTrans = true;
      }
      const rw = x1 - x0 + 1, rh = y1 - y0 + 1, sub = new Uint8Array(rw * rh);
      for (let y = 0; y < rh; y++) {
        const r = (y + y0) * w + x0, d = y * rw;
        for (let x = 0; x < rw; x++) {
          const v = px[r + x];
          sub[d + x] = usaTrans && prev[r + x] === v ? this.trans : v;
        }
      }
      // control: retardo, transparencia y «no tocar» (lo de debajo se queda)
      out.byte(0x21); out.byte(0xf9); out.byte(4);
      out.byte((1 << 2) | (usaTrans ? 1 : 0));
      out.word(Math.max(2, Math.min(65535, Math.round(f.cs))));
      out.byte(usaTrans ? this.trans : 0); out.byte(0);
      out.byte(0x2c); out.word(x0); out.word(y0); out.word(rw); out.word(rh); out.byte(0);
      lzw(sub, sub.length, this.minBits, out);
      if (!this.prev) this.prev = new Uint8Array(w * h);
      this.prev.set(px);
      this.cuadros++;
    };
    Gif.prototype.cuadro = function (px, cs) {
      if (!px || px.length < this.w * this.h) return;
      if (this.pend) {
        const a = this.pend.px; let igual = true;
        for (let i = 0; i < a.length; i++) if (a[i] !== px[i]) { igual = false; break; }
        if (igual) { this.pend.cs += cs; return; }
        this._escribe();
      }
      this.pend = { px: px.slice ? px.slice(0, this.w * this.h) : new Uint8Array(px), cs };
    };
    Gif.prototype.fin = function () {
      this._escribe();
      this.out.byte(0x3b);
      return this.out.out();
    };
    return { Gif, lzw };
  }

  const N = nucleo();

  // ── En la página ─────────────────────────────────────────────────────────────────────
  // El trabajador se arma con el mismo código (sin pedir otro archivo a la red: vale sin conexión).
  function trabajador(w, h, paleta, opciones) {
    let wk = null;
    try {
      const src = '(' + arranque.toString() + ')(' + nucleo.toString() + ');';
      const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      wk = new Worker(url);
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (_) { return null; }
    let done = null, fail = null, cuadros = 0;
    const listo = new Promise((ok, no) => { done = ok; fail = no; });
    wk.onmessage = e => {
      const m = e.data || {};
      if (m.tipo === 'listo') { cuadros = m.cuadros; done(new Blob([m.bytes], { type: 'image/gif' })); wk.terminate(); }
      else if (m.tipo === 'error') { fail(new Error(m.error)); wk.terminate(); }
    };
    wk.onerror = e => { fail(new Error(e && e.message || 'gif')); try { wk.terminate(); } catch (_) {} };
    wk.postMessage({ tipo: 'nuevo', w, h, paleta: Uint8Array.from(paleta), opciones });
    return {
      cuadro(px, cs) { const copia = px.slice(0, w * h); wk.postMessage({ tipo: 'cuadro', px: copia.buffer, cs }, [copia.buffer]); },
      fin() { wk.postMessage({ tipo: 'fin' }); return listo; },
      cancelar() { try { wk.terminate(); } catch (_) {} fail(new Error('cancelado')); },
      get cuadros() { return cuadros; },
    };
  }
  // (lo que corre dentro del trabajador: el núcleo y su buzón: { tipo: 'nuevo' | 'cuadro' | 'fin' })
  function arranque(nucleoFn) {
    const N = nucleoFn();
    let g = null;
    self.onmessage = e => {
      const m = e.data || {};
      try {
        if (m.tipo === 'nuevo') g = new N.Gif(m.w, m.h, m.paleta, m.opciones);
        else if (m.tipo === 'cuadro' && g) g.cuadro(new Uint8Array(m.px), m.cs);
        else if (m.tipo === 'fin' && g) { const bytes = g.fin(); self.postMessage({ tipo: 'listo', bytes, cuadros: g.cuadros }, [bytes.buffer]); g = null; }
      } catch (error) { self.postMessage({ tipo: 'error', error: String(error && error.message || error) }); }
    };
  }

  const api = {
    nuevo: (w, h, paleta, opciones) => new N.Gif(w, h, paleta, opciones),
    trabajador,
    // Para las pruebas: lee la cabecera y cuenta cuadros de un archivo (Uint8Array).
    lee(bytes) {
      const b = bytes, txt = String.fromCharCode.apply(null, b.subarray(0, 6));
      if (txt !== 'GIF89a') return null;
      const w = b[6] | (b[7] << 8), h = b[8] | (b[9] << 8), packed = b[10], tabla = (packed & 0x80) ? 1 << ((packed & 7) + 1) : 0;
      let p = 13 + tabla * 3, cuadros = 0, bucle = false, retardos = [];
      while (p < b.length) {
        const t = b[p++];
        if (t === 0x3b) break;
        if (t === 0x21) {
          const lab = b[p++];
          if (lab === 0xf9) retardos.push(b[p + 2] | (b[p + 3] << 8));
          if (lab === 0xff && String.fromCharCode.apply(null, b.subarray(p + 1, p + 12)) === 'NETSCAPE2.0') bucle = true;
          while (b[p]) p += b[p] + 1;
          p++;
        } else if (t === 0x2c) {
          const lp = b[p + 8]; p += 9;
          if (lp & 0x80) p += 3 * (1 << ((lp & 7) + 1));
          p++;                                      // tamaño mínimo de código
          while (b[p]) p += b[p] + 1;
          p++;
          cuadros++;
        } else return { w, h, tabla, cuadros, bucle, retardos, roto: true };
      }
      return { w, h, tabla, cuadros, bucle, retardos };
    },
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.flipGif = api;
})();
