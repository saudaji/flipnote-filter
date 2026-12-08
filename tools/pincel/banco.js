'use strict';

// Registro y dibujo mínimo compartido por la mesa, las hojas y las medidas.
const Lienzo = (() => {
  const tipos = new Map();
  return {
    registra: (tipo, def) => tipos.set(tipo, def),
    tipo: (tipo) => tipos.get(tipo),
    crea: (tipo, opts = {}) => ({ tipo, ...tipos.get(tipo).crea(opts, Lienzo.api.entorno()) }),
  };
})();

const BancoPincel = (() => {
  const paleta = ['#f5ceb3', '#251f2d', '#fff0d9', '#ff7f71', '#d3e993'];
  function entorno({ width: w, height: h }, doc, vista = false) {
    return { w, h, u: Math.min(w, h) / 1000, doc, paleta, vista, sinFondo: false, imagen: () => null };
  }
  function capa(ctx, objeto, env, t = null) {
    if (objeto.oculta) return;
    ctx.save();
    ctx.translate(objeto.x * env.w, objeto.y * env.h);
    ctx.rotate(objeto.giro || 0);
    const k = env.u * (objeto.escala || 1);
    ctx.scale(k, k);
    ctx.globalAlpha *= objeto.opacidad ?? 1;
    Lienzo.tipo(objeto.tipo).dibuja(ctx, objeto, t, env);
    ctx.restore();
  }
  function paisaje(ctx, w, h) {
    const cielo = ctx.createLinearGradient(0, 0, w * .32, h * .83);
    cielo.addColorStop(0, '#40394f');
    cielo.addColorStop(.32, '#8e6979');
    cielo.addColorStop(.62, '#d5a18e');
    cielo.addColorStop(1, '#ffca9c');
    ctx.fillStyle = cielo;
    ctx.fillRect(0, 0, w, h);
    const luz = ctx.createRadialGradient(w * .77, h * .53, 0, w * .77, h * .53, w * .54);
    luz.addColorStop(0, '#ffdcaaa6');
    luz.addColorStop(1, '#ffb27c00');
    ctx.fillStyle = luz;
    ctx.fillRect(0, 0, w, h);
    const bandas = [
      ['#b08284', '#bc8982', .60, .045, .8],
      ['#866779', '#a67b82', .69, .077, 2],
      ['#644e65', '#77566a', .77, .062, 3],
      ['#403747', '#514053', .89, .079, 4.3],
      ['#2a2735', '#413342', .95, .058, 5],
    ];
    for (const [arriba, abajo, horizonte, altura, fase] of bandas) {
      const tierra = ctx.createLinearGradient(0, h * (horizonte - altura), 0, h);
      tierra.addColorStop(0, arriba);
      tierra.addColorStop(1, abajo);
      ctx.fillStyle = tierra;
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let i = 0; i <= 240; i++) {
        const x = i / 240;
        const onda = Math.sin(x * 7 + fase) * .52 + Math.sin(x * 27 + fase) * .18
          + Math.sin(x * 83 + fase * 6) * .066 + Math.sin(x * 181) * .025;
        ctx.lineTo(x * w, (horizonte + altura * onda) * h);
      }
      ctx.lineTo(w, h);
      ctx.fill();
    }
    let ruido = 24;
    ctx.save();
    const grano = new Path2D();
    for (let i = 0; i < 7800; i++) {
      ruido = (Math.imul(ruido, 1664525) + 1013904223) >>> 0;
      const x = (ruido >>> 16) * w / 65536;
      const y = (ruido & 65535) * h / 65536;
      grano.rect(x, y, Math.max(.35, w / 700), Math.max(.35, w / 700));
    }
    ctx.fillStyle = '#ffe9d0';
    ctx.globalAlpha = .075;
    ctx.fill(grano);
    ctx.restore();
  }

  function selectorColor({ color, nombre, alCambiar, alSoltar }) {
    const caja = document.createElement('div');
    const fila = document.createElement('div');
    const etiqueta = document.createElement('strong');
    etiqueta.textContent = nombre;
    const hex = document.createElement('input');
    hex.value = color;
    hex.maxLength = 7;
    hex.setAttribute('aria-label', 'Color en HEX');
    const nativo = document.createElement('input');
    nativo.type = 'color';
    nativo.value = color;
    nativo.setAttribute('aria-label', 'Selector libre');
    function pon(valor) {
      hex.value = nativo.value = valor;
    }
    hex.oninput = () => {
      if (/^#[0-9a-f]{6}$/i.test(hex.value)) {
        nativo.value = hex.value;
        alCambiar(hex.value);
      }
    };
    nativo.oninput = () => {
      pon(nativo.value);
      alCambiar(nativo.value);
    };
    hex.onchange = nativo.onchange = alSoltar;
    fila.append(etiqueta, hex, nativo);
    caja.append(fila);
    return { caja, pon };
  }

  return { entorno, capa, paisaje, selectorColor };
})();
