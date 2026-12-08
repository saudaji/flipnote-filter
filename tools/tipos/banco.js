(() => {
  'use strict';

  const {familias, mide, traza, piezas, enForma} = flipTipos;
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const a = A.toLowerCase();
  const español = 'ÁÉÍÓÚÜÑáéíóúüñ';
  const cifras = '0123456789';
  const signos = '¡!¿?.,:;-–()«»"\'#@&%+/*';
  const pruebas = ['HAMBURGUEFONTS', 'Año ñandú 2027', '¿QUÉ? ¡YA!'];
  const papel = '#f1eee4', tinta = '#20241f', regla = '#ccc7b9';
  const nombres = {GORDA: 'Unicase', MODULO: 'Caja mixta', TITULAR: 'Caja mixta'};
  const pi = Math.PI;
  const canvas = document.querySelector('canvas');
  const ctx = canvas.getContext('2d');

  function fondo(w, h, color = papel) {
    canvas.width = w;
    canvas.height = h;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, w, h);
  }
  function etiqueta(texto, x, y, tamaño = 15, color = tinta) {
    ctx.fillStyle = color;
    ctx.font = `${tamaño}px system-ui, sans-serif`;
    ctx.fillText(texto, x, y);
  }
  function raya(x, y, w, color = regla) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, 1);
  }
  function rótulo(texto, id, e, x, y, cuerpo, color = tinta) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = color;
    ctx.fill(traza(texto, id, e, cuerpo));
    ctx.restore();
  }
  function ajusta(texto, id, e, x, y, w, h, color = tinta, centro = false) {
    const m = mide(texto, id, e, 1000);
    if (!m.alto) return;
    const s = Math.min(w / m.ancho, h / m.alto);
    rótulo(texto, id, e, x - m.x * s + (centro ? (w - m.ancho * s) / 2 : 0), y - m.y * s, s * 1000, color);
  }
  function cabecera(título, sub) {
    etiqueta('FLIP   /   ESTUDIO II', 64, 48, 16);
    etiqueta(título, 64, 106, 40);
    etiqueta(sub, 64, 136, 16);
    raya(64, 158, canvas.width - 128);
  }
  function espécimen(id) {
    fondo(1440, 1300);
    cabecera(`${id} · ESPÉCIMEN`, `${nombres[id]}   /   Título y lectura a 24 px · originales a 1080 px en el atlas`);
    const hileras = [A.slice(0, 13), A.slice(13), a.slice(0, 13), a.slice(13), cifras, español, signos.slice(0, 13), signos.slice(13)];
    for (const [i, texto] of hileras.entries()) {
      const y = 188 + i * 87;
      raya(64, y + 78, 1312);
      ajusta(texto, id, {}, 64, y, 1312, 69);
    }
    etiqueta('24 PX', 64, 918);
    const minúsculas = id === 'GORDA' ? '' : a;
    const líneas = [A, minúsculas, cifras, español, signos, ...pruebas].filter(Boolean);
    for (const [i, texto] of líneas.entries()) rótulo(texto, id, {}, 64, 959 + i * 39, 24 / .736);
  }
  const niveles = [0, .25, .5, .75, 1];
  function ejes(id) {
    const mandos = familias().find(f => f.id === id).ejes;
    fondo(1540, 186 + 347 * mandos.length);
    cabecera(`${id} · EJES`, 'Cada fila conserva su cuerpo y su línea base.');
    const textos = ['HOMBRAS', id === 'GORDA' ? 'VIBRA' : 'año noHO', '7265 #@&%'];
    for (const [j, eje] of mandos.entries()) {
      const y = 189 + j*347;
      etiqueta(eje.nombre.toUpperCase(), 64, y);
      for (const [k, texto] of textos.entries()) {
        const metros = niveles.map(v => mide(texto,id,{[eje.id]:v},1000));
        const cuerpo = Math.min(239*1000/Math.max(...metros.map(m=>m.avance)), 64*1000/Math.max(...metros.map(m=>m.alto)));
        for (const [i,v] of niveles.entries()) {
          const x = 64+i*286, base = y+110+k*89;
          if (k === 0) etiqueta(`${Math.round(v*100)} %`,x, y+30,14);
          raya(x, base+6, 251);
          rótulo(texto,id,{[eje.id]:v},x,base,cuerpo);
        }
      }
    }
  }
  const olaTexto = 'CONTRAPULSOS';
  function olaMandos(t) {
    return (i, total) => {
      const d = i - t * (total - 1);
      return {peso: .10 + .90 * Math.exp(-d*d/5.5)};
    };
  }
  function ola(id) {
    fondo(1080, 1248);
    cabecera(`${id} · OLA DE PESO`, `${olaTexto}   /   8 cuadros · del primer glifo al último`);
    const cuadros = Array.from({length:8}, (_,i) => olaMandos(i/7));
    const metros = cuadros.map(e => mide(olaTexto,id,e,1000));
    const cuerpo = Math.min(882/Math.max(...metros.map(m=>m.avance)),83/Math.max(...metros.map(m=>m.alto)))*1000;
    const papeles = {GORDA:'#222560', MODULO:'#153738', TITULAR:'#38232f'};
    for (const [i,mandos] of cuadros.entries()) {
      const y = 178 + i*132;
      ctx.fillStyle = papeles[id]; ctx.fillRect(60,y,960,119);
      const m = metros[i], x = 540-(m.x+m.ancho/2)*cuerpo/1000;
      rótulo(olaTexto,id,mandos,x,y+91,cuerpo,'#fff2cf');
      etiqueta(String(i+1).padStart(2,'0'),72,y+23,12,'#e5cf9a');
    }
  }
  function repetidas() {
    fondo(1440,920);
    cabecera('TITULAR · LAS DOS S', 'Cada muestra usa el peso de su posición en la ola de CONTRAPULSOS.');
    etiqueta('S EN POSICIÓN 10',64,200);
    etiqueta('S EN POSICIÓN 12',64,531);
    const caja = mide('S','TITULAR',{peso:0},1000);
    const indices = [9,11];
    for (const [fila,indice] of indices.entries()) {
      for (let i=0;i<8;i++) {
        const x=64+i*165, y=231+331*fila;
        const mandos = olaMandos(i/7)(indice,olaTexto.length);
        const cuerpo=227;
        etiqueta(`${String(i+1).padStart(2,'0')}  /  ${Math.round(mandos.peso*100)} %`,x,y,14);
        raya(x,y+225,138);
        rótulo('S','TITULAR',mandos,x+9-caja.x*cuerpo/1000,y+217,cuerpo);
      }
    }
  }
  function contacto1080(id) {
    const letras = Array.from(A+a+cifras+español+signos);
    const cols=12, ancho = 114, alto = 135;
    fondo(1496,206+Math.ceil(letras.length/cols)*alto);
    cabecera(`${id} · 1080 PX`, 'Hoja de contacto · cada glifo se rinde primero con 1080 px de tinta');
    const q = document.createElement('canvas');
    const tintaQ = q.getContext('2d');
    for (const [i, letra] of letras.entries()) {
      const caja = mide(letra,id,{},1000), s = 1080/caja.alto;
      const w = Math.ceil(caja.ancho*s)+4;
      q.width=w; q.height=1084;
      tintaQ.fillStyle=tinta;
      tintaQ.translate(2-caja.x*s,2-caja.y*s);
      tintaQ.fill(traza(letra,id,{},1000*s));
      const x=64+i%cols*ancho, y=179+Math.floor(i/cols)*alto;
      const f=Math.min(89/w,93/1084);
      etiqueta(letra,x,y+16,13);
      ctx.drawImage(q,x,y+24,w*f,1084*f);
      raya(x,y+127,96);
    }
  }
  function acomodo(id) {
    fondo(1440, 860);
    cabecera(`${id} · ACOMODO`, 'Las dos columnas de cada par comparten cuerpo y línea base.');
    etiqueta('SIN ACOMODO', 64, 194);
    etiqueta('CON ACOMODO', 752, 194);
    ctx.fillStyle = regla; ctx.fillRect(720, 178, 1, 630);
    for (const [i, texto] of pruebas.entries()) {
      const a = mide(texto, id, {acomodo: false}, 1000);
      const b = mide(texto, id, {}, 1000);
      const cuerpo = Math.min(145, (610 / Math.max(a.avance, b.avance)) * 1000);
      const y = 330 + i * 194;
      for (const [j, con] of [false, true].entries()) {
        const x = 64 + j * 688;
        rótulo(texto, id, {acomodo: con}, x, y, cuerpo);
        raya(x, y + 8, 620);
        etiqueta(`${(con ? b : a).avance.toFixed(1)} u de avance`, x, y + 39);
        rótulo(texto, id, {acomodo: con}, x, y + 77, 24 / .736);
      }
    }
  }
  function formas() {
    fondo(1440, 1070);
    cabecera('LETRA EN FORMA', 'Píldora, círculo y arco · FLIP Tipos');
    const formas = ['pildora', 'circulo', 'arco'];
    ['PÍLDORA', 'CÍRCULO', 'ARCO'].forEach((nombre, i) => etiqueta(nombre, 192 + 408 * i, 202));
    const textos = [['VIBRA', 'YO', 'HAZ RUIDO'], ['PULSO', '02', 'OLA CORTA'], ['ENTRA', '72', 'A CONTRALUZ']];
    for (const [i, {id}] of familias().entries()) {
      const cy = 345 + i * 268;
      etiqueta(id, 64, cy, 16);
      for (const [j, tipo] of formas.entries()) {
        const cx = 350 + j * 408, ancho = [335, 216, 350][j], alto = [114, 216, 154][j];
        const forma = {tipo, x: cx - ancho / 2, y: cy - alto / 2, ancho, alto};
        ctx.fillStyle = ['#232642', '#244541', '#3b212a'][i];
        ctx.strokeStyle = ctx.fillStyle;
        ctx.beginPath();
        if (tipo === 'pildora') ctx.roundRect(forma.x, forma.y, ancho, alto, alto / 2);
        else if (tipo === 'circulo') ctx.arc(cx, cy, alto / 2, 0, 2 * pi);
        else {
          for (let k = 0; k <= 64; k++) {
            const cara = k < 32 ? -1 : 1;
            const u = (k < 32 ? k / 31 : (64-k) / 32) - .5;
            const x = cx + u * ancho * .99;
            const y = cy + alto * .30 * (4*u*u-.46) + cara * alto*.36*(1-.44*u*u);
            if (k === 0) ctx.moveTo(x,y); else ctx.lineTo(x,y);
          }
          ctx.closePath();
        }
        if (tipo !== 'arco') {
          ctx.fill();
          ctx.fillStyle = '#fff4d1';
        } else {
          ctx.setLineDash([2, 6]); ctx.stroke(); ctx.setLineDash([]);
        }
        ctx.fill(enForma(textos[i][j], id, {}, forma));
      }
      raya(64, cy + 132, 1312);
    }
  }

  const colorRGB = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const interpola = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const cierra = v => Math.max(0, Math.min(1, v));
  function azar(s) {
    return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  }
  function lienzo(w, h) {
    const q = document.createElement('canvas');
    q.width = w; q.height = h;
    return q.getContext('2d', {willReadFrequently: true});
  }
  function grano(q, intensidad, semilla) {
    const w = q.canvas.width, h = q.canvas.height;
    const imagen = q.getImageData(0, 0, w, h), v = imagen.data, rand = azar(semilla);
    for (let i = 0; i < v.length; i += 4) {
      const g = (rand() + rand() - 1) * intensidad;
      v[i] += g; v[i + 1] += g; v[i + 2] += g;
    }
    q.putImageData(imagen, 0, 0);
  }
  function mascara(texto, id, ejes, x, y, w, h, pw, ph) {
    const q = lienzo(pw, ph);
    const m = mide(texto, id, ejes, 1000);
    const s = Math.min(w / m.ancho, h / m.alto);
    q.save();
    q.translate(x + (w - m.ancho * s) / 2 - m.x * s, y - m.y * s);
    q.fill(traza(texto, id, ejes, s * 1000));
    q.restore();
    return q;
  }
  function estela() {
    const w = 900, h = 900, q = lienzo(w, h);
    const x = 49, y = 103;
    q.fillStyle = '#3039a0'; q.fillRect(0, 0, w, h);
    const borde = q.createRadialGradient(w * .5, h * .43, 180, w * .5, h * .48, 650);
    borde.addColorStop(0, '#454cbe00'); borde.addColorStop(1, '#191d646b');
    q.fillStyle = borde; q.fillRect(0, 0, w, h);
    const molde = mascara('VIBRA', 'GORDA', {ancho: .24}, x, y, w - 2 * x, 260, w, h);
    const alfa = molde.getImageData(0, 0, w, h).data;
    const foto = q.getImageData(0, 0, w, h);
    const secuencia = ['#3a48a8', '#495eb0', '#807fa9', '#c180ba', '#ea6f9f', '#f55f38', '#f34b25', '#905c8a', '#5963a4', '#8571a5', '#e977ae', '#fc5e3c', '#f14836', '#a94c82'].map(colorRGB);
    const rand = azar(118);
    for (let i = x - 2; i < w - x + 2; i++) {
      let suelo = h - 1;
      while (suelo > y && alfa[(suelo * w + i) * 4 + 3] < 60) suelo--;
      if (suelo <= y) continue;
      const largo = 511 + 25 * Math.sin(i * .019) + 10 * Math.sin(i * .052);
      for (let j = suelo - 4; j < Math.min(h, suelo + largo); j++) {
        const t = cierra((j - suelo) / largo), entrada = t * (secuencia.length - 1);
        const k = Math.min(secuencia.length - 2, Math.floor(entrada));
        const rgb = interpola(secuencia[k], secuencia[k + 1], entrada - k);
        const mezcla = Math.min(1, t * 6.8, (1 - t) * 19 + .18) * (.8 + .2 * alfa[(suelo * w + i) * 4 + 3] / 255);
        const g = (rand() + rand() - 1) * 21;
        const p = (j * w + i) * 4;
        for (let c = 0; c < 3; c++) foto.data[p + c] += (rgb[c] + g - foto.data[p + c]) * mezcla;
      }
    }
    q.putImageData(foto, 0, 0);
    molde.globalCompositeOperation = 'source-in'; molde.fillStyle = '#ffebcf'; molde.fillRect(0, 0, w, h);
    q.drawImage(molde.canvas, 0, 0);
    grano(q, 12, 888);
    return q.canvas;
  }
  function luz() {
    const w = 840, h = 1250, q = lienzo(w, h);
    q.fillStyle = '#0a1219'; q.fillRect(0, 0, w, h);
    const viñeta = q.createRadialGradient(460, 615, 80, 420, 615, 780);
    viñeta.addColorStop(0, '#172e3b'); viñeta.addColorStop(.6, '#131a27'); viñeta.addColorStop(1, '#080b12');
    q.fillStyle = viñeta; q.fillRect(0, 0, w, h);
    const ajustes = {peso: .85, redondez: .58, acomodo: false};
    const colores = ['#0cd6f6', '#fb198c', '#e7d626'];
    for (const [fila, texto] of ['RIT', 'MO', 'LUZ'].entries()) {
      const m = mide(texto, 'MODULO', ajustes, 1000);
      const s = Math.min((w - 114 + (texto.length-1)*30) / m.ancho, 338 / m.alto);
      const partes = piezas(texto, 'MODULO', ajustes, s * 1000);
      q.save();
      q.translate((w - m.ancho * s) / 2 - m.x * s + (texto.length-1)*15, 106 + fila * 374 - m.y * s);
      q.globalCompositeOperation = 'screen';
      for (const [canal, color] of colores.entries()) {
        q.save();
        q.translate([-17, 18, 4][canal], [3, 11, -4][canal]);
        q.fillStyle = q.strokeStyle = color;
        for (const {path, indice, pieza} of partes) {
          const posición = m.avances[indice];
          const cx = (posición.x + posición.avance * .48) * s;
          const cy = -360 * s;
          const fase = fila + indice + pieza + canal;
          q.save(); q.translate(-indice*30, 0);
          const primario = canal === (2*indice + fila + pieza) % 3;
          q.globalAlpha = primario ? .66 : .12;
          q.filter = `blur(${canal === 1 ? 8 : 3}px)`;
          q.fill(path);
          q.filter = 'none';
          q.globalAlpha = primario ? .47 : .16;
          q.save(); q.clip(path);
          q.lineWidth = fase % 3 ? 1 : 1.8;
          q.beginPath();
          for (let k = 8; k < 520; k += 5.5 + .75 * canal) {
            if (fase % 2) {
              q.moveTo(cx + k, cy); q.ellipse(cx, cy, k, k * 1.06, .14 * canal, 0, 2 * pi);
            } else {
              const y = -410 + k;
              q.moveTo(cx - 400, y + 49 * canal); q.bezierCurveTo(cx - 140, y - 32, cx + 90, y + 39, cx + 400, y - 47);
            }
          }
          q.stroke(); q.restore(); q.restore();
        }
        q.restore();
      }
      q.restore();
    }
    grano(q, 37, 834);
    const rand = azar(13);
    q.fillStyle = '#ddd9cb';
    for (let i = 0; i < 1450; i++) {
      q.globalAlpha = rand() * .26;
      q.fillRect(rand() * w, rand() * h, rand() * 3 + .5, rand() * 4 + .5);
    }
    q.globalAlpha = .23;
    q.strokeStyle = '#b4a999';
    for (let i = 0; i < 15; i++) {
      const x = rand() * w, y = rand() * h;
      q.beginPath(); q.moveTo(x, y); q.lineTo(x + 3 + rand() * 9, y + rand() * 63); q.stroke();
    }
    return q.canvas;
  }
  function malla(texto, x, y, w, h, focos, pw, ph) {
    const base = mascara(texto, 'TITULAR', {peso: .91, ancho: 1}, x, y, w, h, pw, ph);
    const imagen = base.getImageData(0, 0, pw, ph), v = imagen.data, rand = azar(313);
    const luces = focos.map(([a, b, r, c]) => [a, b, r, colorRGB(c)]);
    for (let j = 0; j < ph; j++) {
      for (let i = 0; i < pw; i++) {
        const p = (j * pw + i) * 4;
        if (!v[p + 3]) continue;
        let fuerza = 0, r = 0, g = 0, b = 0;
        for (const [lx, ly, radio, rgb] of luces) {
          const f = 1 / (.025 + ((lx - i) ** 2 + (ly - j) ** 2) / radio ** 2) ** 2;
          fuerza += f; r += f * rgb[0]; g += f * rgb[1]; b += f * rgb[2];
        }
        const ruido = (rand() + rand() - 1) * 46;
        v[p] = r / fuerza + ruido; v[p + 1] = g / fuerza + ruido; v[p + 2] = b / fuerza + ruido;
      }
    }
    base.putImageData(imagen, 0, 0);
    return base.canvas;
  }
  function número() {
    const w = 900, h = 1125, q = lienzo(w, h);
    q.fillStyle = '#fffdf8'; q.fillRect(0, 0, w, h);
    q.drawImage(malla('7', -260, 240, 940, 1240, [
      [40, 250, 290, '#f000ec'], [425, 410, 315, '#fa291e'], [260, 760, 240, '#5520ff'],
      [120, 970, 380, '#052dff'], [740, 520, 256, '#00d5ac']], w, h), 0, 0);
    q.drawImage(malla('2', 235, 142, 830, 940, [
      [600, 210, 300, '#ff06d6'], [900, 380, 210, '#ff0044'], [580, 700, 170, '#ff5b03'],
      [430, 680, 115, '#02ab88'], [545, 996, 290, '#ff981b']], w, h), 0, 0);
    function señala(texto, ox, oy, cuerpo, color = '#171715') {
      q.save(); q.translate(ox, oy); q.fillStyle = color;
      q.fill(traza(texto, 'TITULAR', {ancho: .12, peso: .7}, cuerpo)); q.restore();
    }
    señala('TURNO', 48, 94, 67);
    señala('NOCTURNO', 48, 143, 67);
    señala('CICLO DE ESCUCHA', 628, 83, 23);
    señala('SESIÓN  /  72', 48, 1065, 29, '#fffdf8');
    señala('8 DIC   /   23 H', 704, 1065, 26);
    return q.canvas;
  }
  function cartel(id) {
    fondo(900, 1200, '#15161c');
    const original = id === 'GORDA' ? estela() : id === 'MODULO' ? luz() : número();
    canvas.width = original.width; canvas.height = original.height;
    ctx.drawImage(original, 0, 0);
  }
  function comparación(id, referencia, recorte) {
    cartel(id);
    const original = lienzo(canvas.width, canvas.height);
    original.drawImage(canvas, 0, 0);
    const w = 570, h = 900;
    fondo(1296, 1148);
    cabecera(`${id} · COMPOSICIÓN`, {GORDA: '15 · Estela en color', MODULO: '13 · Geometría, moiré y color', TITULAR: '12 · Cifras recortadas y malla de color'}[id]);
    etiqueta('REFERENCIA', 64, 198);
    etiqueta('HECHO EN FLIP', 662, 198);
    const [sx, sy, sw, sh] = recorte ?? [0, 0, referencia.naturalWidth, referencia.naturalHeight];
    const s = Math.min(w / sw, h / sh), t = Math.min(w / original.canvas.width, h / original.canvas.height);
    ctx.drawImage(referencia, sx, sy, sw, sh, 64 + (w - sw * s) / 2, 219, sw * s, sh * s);
    ctx.drawImage(original.canvas, 662 + (w - original.canvas.width * t) / 2, 219, original.canvas.width * t, original.canvas.height * t);
  }

  const vistas = {especimen: espécimen, acomodo, forma: formas, cartel, atlas: contacto1080, ejes, ola, repetidas};
  const selector = document.querySelector('#familia');
  const botones = Array.from(document.querySelectorAll('[data-vista]'));
  let activa = 'especimen';
  for (const item of familias()) selector.add(new Option(item.nombre, item.id));
  selector.addEventListener('change', () => vistas[activa](selector.value));
  for (const botón of botones) botón.addEventListener('click', () => {
    const vista = botón.dataset.vista;
    activa = vista;
    for (const item of botones) item.setAttribute('aria-pressed', String(item === botón));
    vistas[vista](selector.value);
  });
  window.bancoTipos = {vistas, comparación, olaMandos, olaTexto};
  espécimen(selector.value);
})();
