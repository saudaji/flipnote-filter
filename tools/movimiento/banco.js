'use strict';

const { lista, estado, exporta } = flipMovimiento;
const TAU = Math.PI * 2;
const TINTA = '#fff3cc';
const NOCHE = '#25223f';
const MANDOS = lista();
const el = id => document.getElementById(id);
const fondosMalla = new Map();
const fuenteCinetica = document.fonts.load('500 155px Archivo', 'MAREA');

function disco(ctx, x, y, radio, color) {
  ctx.beginPath();
  ctx.arc(x, y, radio, 0, TAU);
  ctx.fillStyle = color;
  ctx.fill();
}
function texto(ctx, contenido, x, y, font, color = TINTA, align = 'left') {
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(contenido, x, y);
}
function foco(ctx, x, y, radio, color, alto) {
  const halo = ctx.createRadialGradient(x, y, 0, x, y, radio);
  halo.addColorStop(0, color + 'ef');
  halo.addColorStop(0.38, color + '9c');
  halo.addColorStop(1, color + '00');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, 800, alto);
}
function malla(alto) {
  const altoMuestra = Math.round(alto * .6);
  if (fondosMalla.has(altoMuestra)) return fondosMalla.get(altoMuestra);
  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = altoMuestra;
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
  ctx.scale(.6, altoMuestra / alto);
  ctx.fillStyle = NOCHE;
  ctx.fillRect(0, 0, 800, alto);
  foco(ctx, 155, alto * .21, 575, '#5245a6', alto);
  foco(ctx, 691, alto * .31, 586, '#ee6e59', alto);
  foco(ctx, 386, alto * .49, 490, '#d98bba', alto);
  foco(ctx, 35, alto * .66, 470, '#383266', alto);
  foco(ctx, 790, alto * .83, 485, '#4e998f', alto);
  if (fondosMalla.size === 2) {
    const salida = fondosMalla.keys().next().value;
    const anterior = fondosMalla.get(salida);
    anterior.width = anterior.height = 0;
    fondosMalla.delete(salida);
  }
  fondosMalla.set(altoMuestra, canvas);
  return canvas;
}
function fondo(ctx, escena, foto, alto) {
  if (escena === 'foto' && foto) {
    ctx.fillStyle = NOCHE;
    ctx.fillRect(0, 0, 800, alto);
    const escala = Math.max(800 / foto.width, alto / foto.height);
    const w = foto.width * escala, h = foto.height * escala;
    ctx.drawImage(foto, (800 - w) / 2, (alto - h) / 2, w, h);
    ctx.fillStyle = '#1c142f30';
    ctx.fillRect(0, 0, 800, alto);
  } else if (escena === 'pixel') {
    ctx.fillStyle = NOCHE;
    ctx.fillRect(0, 0, 800, alto);
    ctx.fillStyle = '#30376a';
    ctx.fillRect(42, 105, 716, alto - 230);
    ctx.fillStyle = '#45477f';
    ctx.fillRect(57, 121, 686, alto - 262);
    ctx.fillStyle = '#6e5d9e';
    ctx.fillRect(60, Math.round(alto * .54), 680, Math.round(alto * .28));
    ctx.fillStyle = '#e2a9a2';
    for (let i = 0; i < 34; i++) {
      const x = 70 + (i * 137) % 660, y = 135 + (i * 61) % 210;
      ctx.fillRect(x, y, i % 4 === 0 ? 7 : 3, i % 4 === 0 ? 7 : 3);
    }
  } else {
    ctx.drawImage(malla(alto), 0, 0, 800, alto);
  }
}

function marcas(ctx, alto, escena) {
  const ink = escena === 'pixel' ? '#efcfb5' : TINTA;
  const font = '600 16px monospace';
  ctx.fillStyle = ink;
  ctx.fillRect(55, 73, 690, 1);
  ctx.fillRect(55, alto - 78, 690, 1);
  texto(ctx, 'OBSERVATORIO COSTERO', 55, 51, font, ink);
  texto(ctx, '01', 745, 51, font, ink, 'right');
  texto(ctx, 'SEÑALES DEL AGUA', 55, alto - 49, font, ink);
  texto(ctx, 'BAJAMAR', 745, alto - 49, font, ink, 'right');
}

function aplica(ctx, e, x, y, alto, caja = 800) {
  ctx.translate(x + e.dx * caja, y + e.dy * alto);
  ctx.rotate(e.giro);
  ctx.scale(e.escala, e.escala);
  ctx.globalAlpha *= e.opacidad;
}
function orbe(ctx) {
  const lente = ctx.createLinearGradient(-180, -140, 160, 158);
  lente.addColorStop(0, '#f7c2ad'); lente.addColorStop(.43, '#db776e'); lente.addColorStop(1, '#482b68');
  disco(ctx, 0, 0, 181, lente);
  ctx.save();
  ctx.beginPath(); ctx.arc(0, 0, 181, 0, TAU); ctx.clip();
  ctx.strokeStyle = '#fbe09d9b';
  ctx.lineWidth = 1.25;
  for (let i = -8; i < 10; i++) {
    ctx.beginPath();
    ctx.ellipse(0, i * 18, 214, 70, -.38, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath();
  ctx.strokeStyle = '#fff3cc94';
  ctx.lineWidth = 2;
  ctx.ellipse(0, 0, 231, 94, -.38, 0, TAU);
  ctx.stroke();
  disco(ctx, 190, -51, 10, TINTA);
  disco(ctx, -141, 86, 6, TINTA);
}

let imagenOrbe;
function pintaOrbe(ctx) {
  const ancho = 480, alto = 384, escala = 1.25;
  if (!imagenOrbe) {
    imagenOrbe = document.createElement('canvas');
    imagenOrbe.width = ancho * escala;
    imagenOrbe.height = alto * escala;
    const grafico = imagenOrbe.getContext('2d', { willReadFrequently: true });
    grafico.scale(escala, escala);
    grafico.translate(ancho / 2, alto / 2);
    orbe(grafico);
  }
  ctx.drawImage(imagenOrbe, -ancho / 2, -alto / 2, ancho, alto);
}
function trayectoria(ctx, fin) {
  ctx.strokeStyle = '#c4ffe2';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  for (let linea = 0; linea < 3; linea++) {
    ctx.beginPath();
    for (let i = 0; i <= 100 * fin; i++) {
      const x = i / 100;
      const y = 46 * Math.sin(x * TAU * 1.31 + linea * .18) + 24 * Math.sin(x * TAU * 2.04) + linea * 13;
      if (i) ctx.lineTo(-337 + x * 674, y);
      else ctx.moveTo(-337, y);
    }
    ctx.stroke();
  }
}

function ramal(puntos, inicio = 0, color = '#85e7e1') {
  let longitud = inicio;
  const segmentos = puntos.slice(1).map(([x, y], i) => {
    const [a, b] = puntos[i], d = Math.hypot(x - a, y - b);
    const anterior = longitud;
    longitud += d;
    return { a, b, x, y, d, inicio: anterior, fin: longitud };
  });
  return { inicio, segmentos, longitud, color };
}
const TRONCO = ramal([[-400, 105], [-315, 105], [-244, 25], [-178, 25], [-109, -38],
  [-57, -38], [29, 35], [85, 35], [153, -30], [230, -30], [312, -102], [392, -102]]);
const RED = [
  TRONCO,
  ramal([[-244, 25], [-285, -45], [-247, -102], [-176, -102], [-121, -164], [-54, -164]], TRONCO.segmentos[1].fin, '#ffbd77'),
  ramal([[-109, -38], [-57, -103], [6, -103], [61, -158], [147, -158], [193, -198]], TRONCO.segmentos[3].fin, '#d7f97d'),
  ramal([[29, 35], [73, 102], [149, 102], [214, 158], [307, 158], [365, 102]], TRONCO.segmentos[5].fin, '#f49aba'),
  ramal([[153, -30], [213, 27], [273, 27], [325, -18], [400, -18]], TRONCO.segmentos[7].fin, '#b5aeff'),
];
const LARGO_RED = Math.max(...RED.map(rama => rama.longitud));

function recorre(ctx, rama, desde, hasta) {
  let punta = null;
  ctx.beginPath();
  for (const s of rama.segmentos) {
    if (hasta <= s.inicio || desde >= s.fin) continue;
    const avance0 = Math.max(0, (desde - s.inicio) / s.d);
    const avance1 = Math.min(1, (hasta - s.inicio) / s.d);
    if (!punta) ctx.moveTo(s.a + (s.x - s.a) * avance0, s.b + (s.y - s.b) * avance0);
    punta = [s.a + (s.x - s.a) * avance1, s.b + (s.y - s.b) * avance1];
    ctx.lineTo(...punta);
  }
  if (punta) ctx.stroke();
  return punta;
}

function redEnciende(ctx, recorte) {
  const frente = recorte * LARGO_RED;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const rama of RED) {
    if (frente <= rama.inicio) continue;
    ctx.strokeStyle = '#1c27499c';
    ctx.lineWidth = 11;
    recorre(ctx, rama, 0, frente);
    ctx.strokeStyle = rama.color;
    ctx.lineWidth = 4;
    recorre(ctx, rama, 0, frente);
    if (frente >= rama.longitud + 33) continue;
    ctx.strokeStyle = '#fff7cf';
    ctx.lineWidth = 5;
    const punta = recorre(ctx, rama, frente - 44, frente);
    if (punta) {
      disco(ctx, ...punta, 10, rama.color + '55');
      disco(ctx, ...punta, 4.4, '#fffdf0');
    }
  }
}

const LETRAS_PIXEL = {
  M: ['10001','11011','10101','10101','10001','10001','10001'],
  A: ['01110','11011','10001','11111','10001','10001','10001'],
  R: ['11110','10011','10011','11110','10100','10010','10001'],
  E: ['11111','10000','10000','11110','10000','10000','11111'],
};
function tituloPixel(ctx) {
  ctx.fillStyle = '#efcfb5';
  const paso = 18, palabra = 'MAREA';
  for (let i = 0; i < palabra.length; i++) {
    LETRAS_PIXEL[palabra[i]].forEach((fila, y) => {
      for (let x = 0; x < fila.length; x++) {
        if (fila[x] === '1') ctx.fillRect((i * 6 + x - 14.5) * paso, (y - 3.5) * paso, paso, paso);
      }
    });
  }
}
const NUBE = [
  '               11                       ',
  '           11111111                     ',
  '          111111122111       11         ',
  '       111111122221111     1111111      ',
  '      1121112222211111   1111222111     ',
  '    11122212222222211111111222222111    ',
  '  11122222223222222222222222222221111   ',
  ' 1112222333333223222222322222222221111  ',
  ' 22222333333333333233333322333333321111 ',
  '  222233333333333333333333333333332222  ',
  '    33333333333333  333333333333333     ',
];
function nube(ctx, unidad) {
  const colores = ['#f3b3a6', '#d585a4', '#9b72af'];
  for (let y = 0; y < NUBE.length; y++) {
    for (let x = 0; x < NUBE[y].length; x++) {
      const color = Number(NUBE[y][x]) - 1;
      if (color < 0) continue;
      ctx.fillStyle = colores[color];
      ctx.fillRect((x - 20) * unidad, (y - 5) * unidad, unidad, unidad);
    }
  }
}

function titulo(ctx, e, modo, escena, alto) {
  const y = (escena === 'pixel' ? .705 : .727) * alto;
  const x = 400;
  if (escena === 'pixel') {
    ctx.save(); aplica(ctx, e, x, y, alto);
    tituloPixel(ctx);
    ctx.restore();
    return;
  }
  const serif = modo === 'efecto' || escena === 'foto';
  const font = serif ? '600 164px Georgia,serif' : '900 180px system-ui,sans-serif';
  if (modo === 'entrar') {
    ctx.font = font;
    let pluma = x - ctx.measureText('MAREA').width / 2;
    for (const [i, letra] of [...'MAREA'].entries()) {
      const ancho = ctx.measureText(letra).width;
      ctx.save();
      aplica(ctx, e(i), pluma, y, alto);
      texto(ctx, letra, 0, 0, font);
      ctx.restore();
      pluma += ancho;
    }
    return;
  }
  ctx.save(); aplica(ctx, e, x, y, alto);
  if (e.ajustesEfecto) {
    // Muestra del reloj del efecto. El banco dibuja el peso; ESTUDIO usará ticket 57.
    const p = e.ajustesEfecto.t;
    const peso = Math.min(1, p / .84) ** 1.8 * Math.min(1, (1 - p) / .10);
    ctx.strokeStyle = '#fff3cc';
    ctx.lineJoin = 'round';
    ctx.lineWidth = .5 + peso * 15;
    ctx.shadowColor = '#ffcba0bd';
    ctx.shadowBlur = 13 * peso;
    ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.strokeText('MAREA', 0, 0);
  } else if (modo === 'temblar' && (e.dx || e.dy)) {
    const sesgo = 550 * e.dx;
    texto(ctx, 'MAREA', -sesgo, 4, font, '#7ef9eb', 'center');
    texto(ctx, 'MAREA', sesgo, -3, font, '#f4697e', 'center');
  }
  texto(ctx, 'MAREA', 0, 0, font, TINTA, 'center');
  ctx.restore();
}

function recortaMascara(ctx, { forma, desde, hasta }, caja) {
  const { x, y, w, h } = caja;
  ctx.beginPath();
  if (hasta <= desde) {
    ctx.rect(x, y, 0, 0);
  } else if (forma === 'circular') {
    const cx = x + w / 2, cy = y + h / 2, radio = Math.hypot(w, h) / 2;
    ctx.arc(cx, cy, radio * hasta, 0, TAU);
    if (desde) {
      ctx.moveTo(cx + radio * desde, cy);
      ctx.arc(cx, cy, radio * desde, 0, TAU);
    }
  } else if (forma === 'diagonal') {
    const a = 2 * desde, b = 2 * hasta;
    ctx.moveTo(x + a * w, y);
    ctx.lineTo(x + b * w, y);
    ctx.lineTo(x + (b - 1) * w, y + h);
    ctx.lineTo(x + (a - 1) * w, y + h);
    ctx.closePath();
  } else {
    ctx.rect(x + desde * w, y, (hasta - desde) * w, h);
  }
  ctx.clip('evenodd');
}

const TINTA_ECO = '#7cf3d7';
const ANCHOS_TIPO = ['extra-condensed', 'condensed', 'semi-condensed', 'normal', 'semi-expanded', 'expanded'];
const MEDIDAS_TIPO = new Map();
const SILUETAS_ECO = new Map();
const TOPE_SILUETAS = 8 * 1024 * 1024;
const ESCALA_SILUETA = .8;
let bytesSiluetas = 0, contextoTipo;

function tipografia(ctx, fuente, estira) {
  if (ctx.font !== fuente) ctx.font = fuente;
  if (estira && ctx.fontStretch !== estira) ctx.fontStretch = estira;
}

function mideTramo(tramo, e) {
  if (!contextoTipo) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    contextoTipo = canvas.getContext('2d');
    contextoTipo.textAlign = 'center';
    contextoTipo.textBaseline = 'middle';
  }
  const peso = Math.max(100, Math.min(900, 20 * Math.round((500 + 445 * (e.ejes.peso || 0)) / 20)));
  const fuente = peso + ' 168px Archivo, sans-serif';
  const ancho = e.ejes.ancho || 0;
  const estira = 'fontStretch' in contextoTipo ? ANCHOS_TIPO[Math.round(ancho < 0 ? 3 + ancho * 3 : 3 + ancho * 2)] : '';
  const clave = [tramo, peso, estira].join('/');
  let glifo = MEDIDAS_TIPO.get(clave);
  if (!glifo) {
    tipografia(contextoTipo, fuente, estira);
    const m = contextoTipo.measureText(tramo);
    const x = Math.floor(-m.actualBoundingBoxLeft) - 3;
    const y = Math.floor(-m.actualBoundingBoxAscent) - 3;
    glifo = { tramo, fuente, estira, avance: m.width, x, y,
      ancho: Math.ceil(m.actualBoundingBoxRight) - x + 3, alto: Math.ceil(m.actualBoundingBoxDescent) - y + 3 };
    MEDIDAS_TIPO.set(clave, glifo);
  }
  return { glifo, factor: estira ? 1 : 1 + .28 * ancho };
}

function descartaSilueta(glifo, canvas) {
  bytesSiluetas -= canvas.width * canvas.height * 4;
  canvas.width = canvas.height = 0;
  SILUETAS_ECO.delete(glifo);
}

// El eco sólo transforma una silueta ya trazada. Las variantes se guardan al tamaño
// del glifo y en CPU para que el pintor de exportación pueda leerlas sin traslados GPU.
function siluetaEco(glifo) {
  let canvas = SILUETAS_ECO.get(glifo);
  if (canvas) {
    SILUETAS_ECO.delete(glifo);
  } else {
    canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(glifo.ancho * ESCALA_SILUETA));
    canvas.height = Math.max(1, Math.ceil(glifo.alto * ESCALA_SILUETA));
    const bytes = canvas.width * canvas.height * 4;
    while (SILUETAS_ECO.size && bytesSiluetas + bytes > TOPE_SILUETAS) {
      const [antiguo, imagen] = SILUETAS_ECO.entries().next().value;
      descartaSilueta(antiguo, imagen);
    }
    const c = canvas.getContext('2d', { willReadFrequently: true });
    tipografia(c, glifo.fuente, glifo.estira);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = TINTA_ECO;
    c.scale(ESCALA_SILUETA, ESCALA_SILUETA);
    c.fillText(glifo.tramo, -glifo.x, -glifo.y);
    bytesSiluetas += bytes;
  }
  SILUETAS_ECO.set(glifo, canvas);
  return canvas;
}

function tituloCinetico(ctx, t, movimientos, ajustes, y, alto) {
  const secuencia = Array.isArray(movimientos) ? movimientos : [movimientos];
  const ids = secuencia.map(paso => typeof paso === 'string' ? paso : paso.id);
  const porLetra = ids.includes('ola') || ids.includes('entrar');
  const textos = porLetra ? [...'MAREA'] : ['MAREA'];
  const caja = { x: 40, y: y - 108, w: 720, h: 216 };
  const estados = textos.map((_, i) => estado(secuencia, ajustes, t, i));
  const ecos = estados[0].ecos.length;

  function pasada(est, eco) {
    if (!est.some(e => e.opacidad)) return;
    ctx.save();
    for (const mascara of est[0].mascaras) recortaMascara(ctx, mascara, caja);
    const tramos = textos.map((tramo, i) => mideTramo(tramo, est[i]));
    const separacion = 8;
    const ancho = tramos.reduce((suma, { glifo, factor }) => suma + glifo.avance * factor, 0);
    let x = 400 - (ancho + (textos.length - 1) * separacion) / 2;
    for (const [i, { glifo, factor }] of tramos.entries()) {
      const e = est[i], avance = glifo.avance * factor;
      if (e.opacidad) {
        const imagen = eco ? siluetaEco(glifo) : null;
        for (const vuelta of e.envolverX ? [-800, 0] : [0]) {
          ctx.save();
          aplica(ctx, e, x + avance / 2 + vuelta, y, alto);
          if (factor !== 1) ctx.scale(factor, 1);
          if (imagen) {
            ctx.drawImage(imagen, glifo.x, glifo.y, imagen.width / ESCALA_SILUETA, imagen.height / ESCALA_SILUETA);
          } else {
            tipografia(ctx, glifo.fuente, glifo.estira);
            ctx.fillStyle = TINTA;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(glifo.tramo, 0, 0);
          }
          ctx.restore();
        }
      }
      x += avance + separacion;
    }
    ctx.restore();
  }
  for (let i = 0; i < ecos; i++) pasada(estados.map(e => e.ecos[i]), true);
  pasada(estados, false);
}

function llevaTitulo(movimiento, extras) {
  if (movimiento === 'rastro') {
    return [{ id: 'rebotar', ajustes: { cantidad: .91 } }, ...extras.filter(extra => extra !== 'rastro'), 'rastro'];
  }
  return [movimiento, ...extras.filter(extra => extra !== movimiento)];
}

function pintaPegatina(ctx, t, { ancho, alto }, config) {
  const altoLocal = alto * 800 / ancho;
  ctx.save();
  ctx.scale(ancho / 800, ancho / 800);
  const { movimiento, extras = [], ajustes } = config;
  tituloCinetico(ctx, t, llevaTitulo(movimiento, extras), ajustes, altoLocal / 2, altoLocal);
  ctx.restore();
}

function pintaPieza(ctx, t, { ancho, alto }, config) {
  const { escena, foto, movimiento, ajustes, alcance = 'capas', extras = [] } = config;
  const altoLocal = alto * 800 / ancho;
  const id = movimiento === 'compuesta' ? 'flotar' : movimiento;
  const voz = (nombre, indice = 0) => estado(nombre, ajustes, t, indice);
  const quieto = voz('');
  if (alcance === 'pieza' && id === 'deslizar') {
    const dx = voz(id).dx * ancho;
    for (const x of [dx - ancho, dx]) {
      ctx.save();
      ctx.beginPath(); ctx.rect(x, 0, ancho, alto); ctx.clip();
      ctx.translate(x, 0);
      pintaPieza(ctx, t, { ancho, alto }, { ...config, movimiento: '', alcance: 'capas' });
      ctx.restore();
    }
    return;
  }
  ctx.save();
  ctx.scale(ancho / 800, ancho / 800);
  fondo(ctx, escena, foto, altoLocal);
  const todo = alcance === 'pieza' && !['efecto', 'ola', 'respirar', 'rastro'].includes(id);
  if (todo && id === 'crecer') {
    const e = voz(id);
    ctx.beginPath(); ctx.rect(0, 0, 800 * e.recorte, altoLocal); ctx.clip();
    ctx.globalAlpha *= e.opacidad;
  } else if (todo && id === 'barrido') {
    recortaMascara(ctx, voz(id).mascaras[0], { x: 0, y: 0, w: 800, h: altoLocal });
  } else if (todo) {
    aplica(ctx, voz(id), 400, altoLocal / 2, altoLocal);
    ctx.translate(-400, -altoLocal / 2);
  }
  marcas(ctx, altoLocal, escena);

  if (escena === 'pixel' || id === 'deslizar') {
    const y = altoLocal * .40, x = 400, ventana = 638;
    const paso = !todo && id === 'deslizar' ? voz(id, 1).dx * ventana : 0;
    if (escena !== 'pixel') {
      ctx.fillStyle = '#39315f';
      ctx.fillRect(x - ventana / 2, y - 178, ventana, 356);
    }
    ctx.save();
    ctx.beginPath(); ctx.rect(x - ventana / 2, y - 176, ventana, 352); ctx.clip();
    for (const d of [paso - ventana, paso, paso + ventana]) {
      ctx.save();
      ctx.translate(x + Math.round(d), y);
      nube(ctx, 15);
      ctx.translate(51, 137);
      nube(ctx, 11);
      ctx.restore();
    }
    ctx.restore();
    ctx.strokeStyle = '#efcfb5';
    ctx.lineWidth = 2;
    ctx.strokeRect(x - ventana / 2, y - 178, ventana, 356);
  } else {
    ctx.save();
    const lente = !todo && ['flotar', 'latir'].includes(id) ? voz(id, 1) : quieto;
    aplica(ctx, lente, 415, altoLocal * .386, altoLocal);
    if (ancho >= 1000) pintaOrbe(ctx);
    else orbe(ctx);
    ctx.restore();
    ctx.save();
    const riel = id === 'crecer' ? voz(id) : id === 'flotar' && !todo ? voz(id, 2) : quieto;
    aplica(ctx, riel, 400, altoLocal * .512, altoLocal);
    if (id === 'crecer') redEnciende(ctx, riel.recorte);
    else trayectoria(ctx, riel.recorte);
    ctx.restore();
  }

  if (extras.length || ['ola', 'respirar', 'rastro', 'barrido'].includes(id)) {
    const secuencia = llevaTitulo(todo ? '' : id, extras);
    tituloCinetico(ctx, t, secuencia, ajustes, altoLocal * .727, altoLocal);
  } else {
    const compuesta = movimiento === 'compuesta';
    const animaTitulo = !todo && ['latir', 'rebotar', 'entrar', 'temblar', 'efecto'].includes(id);
    const modo = compuesta ? 'latir' : animaTitulo ? id : '';
    const est = modo === 'entrar' && escena !== 'pixel' ? i => voz(id, i) : voz(modo);
    titulo(ctx, est, modo, escena, altoLocal);
  }
  ctx.restore();
}

const controles = {
  escena: 'malla', foto: null, movimiento: 'flotar', alcance: 'capas', ajustes: {}, extras: [],
};
const visor = el('pieza'), ctx = visor.getContext('2d');
const fase = el('fase'), duracion = el('duracion'), reproduce = el('reproduce');
let tocando = true, origen = performance.now(), raf = 0, exportacion = null;

function render(t) {
  pintaPieza(ctx, t, { ancho: visor.width, alto: visor.height }, controles);
  fase.value = t;
  el('reloj').textContent = (t * Number(duracion.value)).toFixed(2) + ' s';
}
function vuelta(ahora) {
  render(((ahora - origen) / (1000 * Number(duracion.value))) % 1);
  if (tocando) raf = requestAnimationFrame(vuelta);
}
function tira() {
  if (tocando) { cancelAnimationFrame(raf); raf = requestAnimationFrame(vuelta); }
  else render(Number(fase.value));
}
function cambiaReproduccion(activa) {
  cancelAnimationFrame(raf);
  tocando = activa;
  reproduce.textContent = activa ? 'PAUSA' : 'REPRODUCIR';
  if (activa) {
    origen = performance.now() - Number(fase.value) * Number(duracion.value) * 1000;
    tira();
  }
}
function presiona(contenedor, atributo, valor) {
  for (const boton of document.querySelectorAll(contenedor)) {
    boton.setAttribute('aria-pressed', boton.dataset[atributo] === valor);
  }
}
function escoge(id) {
  controles.movimiento = id;
  controles.ajustes = {};
  presiona('[data-movimiento]', 'movimiento', id);
  const mandos = MANDOS.find(mov => mov.id === id).mandos;
  el('mandos').replaceChildren(...mandos.map(mando => {
    const label = document.createElement('label');
    label.className = 'mando';
    const input = document.createElement('input'), salida = document.createElement('output');
    input.type = 'range'; input.min = mando.min; input.max = mando.max;
    input.step = mando.paso; input.value = mando.def;
    salida.value = input.value;
    input.addEventListener('input', () => {
      controles.ajustes[mando.id] = Number(input.value);
      salida.value = input.value;
      tira();
    });
    label.append(mando.nombre, input, salida);
    return label;
  }));
  variantes();
  tira();
}
function variantes() {
  const { movimiento, extras, ajustes } = controles;
  const opciones = [];
  if (movimiento === 'ola' || extras.includes('ola')) opciones.push(['eje', 'EJE', ['peso', 'ancho']]);
  if (movimiento === 'barrido') opciones.push(['forma', 'MÁSCARA', ['diagonal', 'recta', 'circular']]);
  el('variantes').replaceChildren(...opciones.map(([id, nombre, valores]) => {
    const label = document.createElement('label');
    label.className = 'formato';
    const span = document.createElement('span');
    span.textContent = nombre;
    const select = document.createElement('select');
    valores.forEach(valor => select.append(new Option(valor.toUpperCase(), valor)));
    select.value = ajustes[id] || valores[0];
    select.addEventListener('change', () => { ajustes[id] = select.value; tira(); });
    label.append(span, select);
    return label;
  }));
  for (const boton of document.querySelectorAll('[data-extra]')) {
    boton.disabled = movimiento === boton.dataset.extra;
    boton.setAttribute('aria-pressed', extras.includes(boton.dataset.extra) && !boton.disabled);
  }
}
for (const { id, nombre } of MANDOS) {
  const boton = document.createElement('button');
  boton.type = 'button'; boton.dataset.movimiento = id; boton.textContent = nombre;
  boton.addEventListener('click', () => escoge(id));
  el('movimientos').append(boton);
}
for (const boton of document.querySelectorAll('[data-escena]')) {
  boton.addEventListener('click', () => {
    controles.escena = boton.dataset.escena;
    presiona('[data-escena]', 'escena', controles.escena);
    tira();
  });
}
for (const boton of document.querySelectorAll('[data-alcance]')) {
  boton.addEventListener('click', () => {
    controles.alcance = boton.dataset.alcance;
    presiona('[data-alcance]', 'alcance', controles.alcance);
    tira();
  });
}
for (const boton of document.querySelectorAll('[data-extra]')) {
  boton.addEventListener('click', () => {
    const id = boton.dataset.extra;
    controles.extras = controles.extras.includes(id) ? controles.extras.filter(extra => extra !== id) : [...controles.extras, id];
    variantes();
    tira();
  });
}
el('foto').addEventListener('change', async evento => {
  const archivo = evento.target.files[0];
  if (!archivo) return;
  try {
    const bitmap = await createImageBitmap(archivo);
    controles.foto?.close();
    controles.foto = bitmap;
    controles.escena = 'foto';
    presiona('[data-escena]', 'escena', 'foto');
    tira();
  } catch (error) { el('estado').value = error.message; }
});
reproduce.addEventListener('click', () => cambiaReproduccion(!tocando));
fase.addEventListener('input', () => {
  cambiaReproduccion(false);
  render(Number(fase.value));
});
duracion.addEventListener('input', () => {
  el('segundos').value = Number(duracion.value).toFixed(1) + ' s';
  if (tocando) cambiaReproduccion(true);
  else tira();
});
function descarga(blob, nombre) {
  const enlace = document.createElement('a');
  enlace.href = URL.createObjectURL(blob);
  enlace.download = nombre;
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(enlace.href), 1500);
}
async function salida(tipo) {
  if (exportacion) return;
  const pegatina = tipo === 'pegatina';
  const [ancho, alto, cps] = pegatina ? [720, 400, 20] : el('formato').value.split(':').map(Number);
  const config = { ...controles, extras: [...controles.extras], ajustes: { ...controles.ajustes } };
  const pausado = !tocando;
  const botones = document.querySelectorAll('[data-tipo], #foto');
  cambiaReproduccion(false);
  exportacion = new AbortController();
  el('cancela').hidden = el('progreso').hidden = false;
  botones.forEach(boton => { boton.disabled = true; });
  const inicio = performance.now();
  try {
    const pintor = pegatina ? pintaPegatina : pintaPieza;
    await fuenteCinetica;
    const blob = await exporta((c, t, medida) => pintor(c, t, medida, config), {
      tipo: pegatina ? 'gif' : tipo, ancho, alto, cps: tipo === 'video' ? (ancho === 540 ? 16 : 24) : cps,
      transparente: pegatina, duracion: Number(duracion.value),
      signal: exportacion.signal,
      onProgreso(p) { el('progreso').value = p; el('estado').value = Math.round(p * 100) + ' %'; },
    });
    const extension = blob.type.split('/')[1];
    descarga(blob, (pegatina ? 'marea-pegatina-' : 'marea-') + ancho + 'x' + alto + '.' + extension);
    el('estado').value = (blob.size / 1000000).toFixed(2) + ' MB · ' + ((performance.now() - inicio) / 1000).toFixed(2) + ' s';
  } catch (error) {
    el('estado').value = error.name === 'AbortError' ? 'CANCELADO' : error.message;
  } finally {
    exportacion = null;
    el('cancela').hidden = el('progreso').hidden = true;
    botones.forEach(boton => { boton.disabled = false; });
    if (!pausado) cambiaReproduccion(true);
  }
}
for (const boton of document.querySelectorAll('[data-tipo]')) {
  boton.addEventListener('click', () => salida(boton.dataset.tipo));
}
el('cancela').addEventListener('click', () => exportacion?.abort());
escoge('flotar');
fuenteCinetica.then(() => {
  MEDIDAS_TIPO.clear();
  for (const [glifo, imagen] of SILUETAS_ECO) descartaSilueta(glifo, imagen);
  tira();
});

// El generador de evidencia carga el mismo banco y usa este pintor de la vista previa.
window.bancoMovimiento = { pintaPieza, pintaPegatina, cambiaReproduccion, render, listo: fuenteCinetica };
