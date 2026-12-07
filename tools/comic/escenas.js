// Seis escenas sintéticas variadas dibujadas por código (sin fotos ni arte de terceros)
// para probar y medir el motor COMIC: retrato, calle de noche, paisaje, interior, objeto, contraluz.
(function (root) {
  'use strict';

  function rng32(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Ruido sutil de sensor/atmósfera para comportarse como una toma real de cámara
  function addSoftGrain(ctx, w, h, amp, seed) {
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    let s = (seed >>> 0) || 12345;
    for (let i = 0; i < d.length; i += 4) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      const n = (((s >>> 24) / 255) - 0.5) * amp;
      d[i] = Math.max(0, Math.min(255, d[i] + n));
      d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
      d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
    }
    ctx.putImageData(img, 0, 0);
  }

  // 1. RETRATO: claroscuro dramático con luz lateral fría, pliegues y mirada viva
  function drawRetrato(ctx, w, h) {
    const r = rng32(101);
    // Fondo con degradado horizontal de cielo crepuscular (ideal para trama ordenada)
    const bg = ctx.createLinearGradient(0, 0, 0, h * 0.76);
    bg.addColorStop(0, '#0f1419');
    bg.addColorStop(0.28, '#23344d');
    bg.addColorStop(0.58, '#4e72a8');
    bg.addColorStop(0.85, '#6c92c9');
    bg.addColorStop(1, '#304a34');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Siluetas lejanas de árboles y colinas en el horizonte
    ctx.fillStyle = '#121814';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.75);
    for (let x = 0; x <= w; x += w / 28) {
      const hill = h * (0.68 + Math.sin(x / w * 4.5 + 1.2) * 0.045 + Math.cos(x / w * 11.0) * 0.015);
      ctx.lineTo(x, hill);
    }
    ctx.lineTo(w, h * 0.78);
    ctx.closePath();
    ctx.fill();

    // Franja baja verde de pradera/hombros con luz rasante
    const grass = ctx.createLinearGradient(0, h * 0.72, 0, h);
    grass.addColorStop(0, '#4bb84e');
    grass.addColorStop(0.5, '#2b8231');
    grass.addColorStop(1, '#122914');
    ctx.fillStyle = grass;
    ctx.fillRect(0, h * 0.73, w, h * 0.27);
    for (let i = 0; i < 240; i++) {
      const gx = r() * w;
      const gy = h * 0.73 + r() * h * 0.27;
      const len = h * (0.04 + r() * 0.11);
      ctx.strokeStyle = r() > 0.45 ? 'rgba(15, 28, 16, 0.75)' : 'rgba(104, 212, 94, 0.75)';
      ctx.lineWidth = Math.max(1.5, w * 0.003);
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.quadraticCurveTo(gx + (r() - 0.5) * w * 0.03, gy - len * 0.5, gx + (r() - 0.5) * w * 0.04, gy - len);
      ctx.stroke();
    }

    // Masa de cabello / silueta de hombros (formas grandes oscuras)
    ctx.fillStyle = '#111417';
    ctx.beginPath();
    ctx.ellipse(w * 0.51, h * 0.42, w * 0.27, h * 0.36, 0.04, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(w * 0.51, h * 0.86, w * 0.34, h * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();

    // Pliegues de ropa / cuello con modelado suave
    const coat = ctx.createLinearGradient(w * 0.28, h * 0.68, w * 0.72, h * 0.96);
    coat.addColorStop(0, '#121614');
    coat.addColorStop(0.45, '#3b9b44');
    coat.addColorStop(0.7, '#225928');
    coat.addColorStop(1, '#111a12');
    ctx.fillStyle = coat;
    ctx.beginPath();
    ctx.moveTo(w * 0.26, h);
    ctx.quadraticCurveTo(w * 0.36, h * 0.72, w * 0.51, h * 0.68);
    ctx.quadraticCurveTo(w * 0.66, h * 0.72, w * 0.75, h);
    ctx.closePath();
    ctx.fill();

    // Rostro esculpido con luz Rembrandt (mitad derecha iluminada, izquierda en sombra profunda)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(w * 0.37, h * 0.30);
    ctx.quadraticCurveTo(w * 0.53, h * 0.16, w * 0.68, h * 0.31);
    ctx.quadraticCurveTo(w * 0.72, h * 0.52, w * 0.57, h * 0.69);
    ctx.quadraticCurveTo(w * 0.51, h * 0.73, w * 0.45, h * 0.68);
    ctx.quadraticCurveTo(w * 0.34, h * 0.53, w * 0.37, h * 0.30);
    ctx.closePath();
    ctx.clip();

    const faceGrad = ctx.createRadialGradient(w * 0.61, h * 0.44, w * 0.03, w * 0.54, h * 0.47, w * 0.28);
    faceGrad.addColorStop(0, '#9db9e2');
    faceGrad.addColorStop(0.45, '#688ac0');
    faceGrad.addColorStop(0.75, '#2b3b52');
    faceGrad.addColorStop(1, '#101419');
    ctx.fillStyle = faceGrad;
    ctx.fillRect(w * 0.30, h * 0.15, w * 0.45, h * 0.60);

    // Sombra profunda izquierda del rostro (claroscuro)
    const shFace = ctx.createLinearGradient(w * 0.35, h * 0.35, w * 0.54, h * 0.48);
    shFace.addColorStop(0, 'rgba(11, 14, 18, 0.96)');
    shFace.addColorStop(0.62, 'rgba(14, 19, 25, 0.85)');
    shFace.addColorStop(1, 'rgba(20, 28, 40, 0.0)');
    ctx.fillStyle = shFace;
    ctx.fillRect(w * 0.30, h * 0.15, w * 0.28, h * 0.60);

    // Fleco orgánico cayendo sobre la frente
    ctx.fillStyle = '#111518';
    for (let i = 0; i < 16; i++) {
      const fx = w * (0.37 + i * 0.021);
      const flen = h * (0.11 + (i % 3) * 0.045);
      ctx.beginPath();
      ctx.moveTo(fx - w * 0.015, h * 0.16);
      ctx.lineTo(fx + w * 0.016, h * 0.16);
      ctx.lineTo(fx + (i - 8) * 1.4, h * 0.18 + flen);
      ctx.closePath();
      ctx.fill();
    }

    // Cejas, nariz y boca
    ctx.fillStyle = '#121619';
    ctx.beginPath();
    ctx.ellipse(w * 0.46, h * 0.36, w * 0.055, h * 0.014, -0.10, 0, Math.PI * 2);
    ctx.ellipse(w * 0.61, h * 0.35, w * 0.058, h * 0.014, -0.05, 0, Math.PI * 2);
    ctx.fill();

    // Sombra de la nariz y labios
    ctx.beginPath();
    ctx.moveTo(w * 0.53, h * 0.42);
    ctx.lineTo(w * 0.505, h * 0.53);
    ctx.lineTo(w * 0.545, h * 0.54);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(w * 0.54, h * 0.61, w * 0.048, h * 0.015, 0.02, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#87a8d8';
    ctx.beginPath();
    ctx.ellipse(w * 0.54, h * 0.625, w * 0.032, h * 0.008, 0.02, 0, Math.PI * 2);
    ctx.fill();

    // Cuencas oscuras y ojos vívidos (punto de mayor croma de la escena)
    const eyes = [[w * 0.465, h * 0.415], [w * 0.615, h * 0.410]];
    for (const [ex, ey] of eyes) {
      const sock = ctx.createRadialGradient(ex, ey, w * 0.01, ex, ey, w * 0.055);
      sock.addColorStop(0, 'rgba(10, 12, 15, 0.95)');
      sock.addColorStop(0.65, 'rgba(16, 20, 26, 0.65)');
      sock.addColorStop(1, 'rgba(16, 20, 26, 0)');
      ctx.fillStyle = sock;
      ctx.beginPath();
      ctx.ellipse(ex, ey, w * 0.058, h * 0.042, 0, 0, Math.PI * 2);
      ctx.fill();

      const iris = ctx.createRadialGradient(ex, ey, 1, ex, ey, w * 0.028);
      iris.addColorStop(0, '#ff5c6c');
      iris.addColorStop(0.65, '#f42a42');
      iris.addColorStop(1, '#7a1020');
      ctx.fillStyle = iris;
      ctx.beginPath();
      ctx.ellipse(ex, ey, w * 0.026, h * 0.020, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    addSoftGrain(ctx, w, h, 8, 101);
  }

  // 2. CALLE DE NOCHE: local iluminado, nieve azulada y dos autos oscuros (prueba dura de SKETCH)
  function drawCalle(ctx, w, h) {
    const r = rng32(202);
    // Cielo nocturno profundo
    ctx.fillStyle = '#090b10';
    ctx.fillRect(0, 0, w, h);

    // Edificio oscuro de fondo
    const wall = ctx.createLinearGradient(0, h * 0.08, 0, h * 0.56);
    wall.addColorStop(0, '#0e1118');
    wall.addColorStop(1, '#1a2232');
    ctx.fillStyle = wall;
    ctx.fillRect(0, h * 0.08, w, h * 0.48);

    // Fachada azul del local
    const shopX = w * 0.24, shopY = h * 0.25, shopW = w * 0.60, shopH = h * 0.27;
    const facade = ctx.createLinearGradient(shopX, shopY, shopX, shopY + shopH);
    facade.addColorStop(0, '#2a58b8');
    facade.addColorStop(1, '#1b3b82');
    ctx.fillStyle = facade;
    ctx.fillRect(shopX, shopY, shopW, shopH);

    // Letrero luminoso superior con halo suave (el grano lo volverá aerógrafo)
    const signX = w * 0.21, signY = h * 0.13, signW = w * 0.66, signH = h * 0.135;
    const signBg = ctx.createLinearGradient(signX, signY, signX, signY + signH);
    signBg.addColorStop(0, '#1e3a78');
    signBg.addColorStop(1, '#12244a');
    ctx.fillStyle = signBg;
    ctx.fillRect(signX, signY, signW, signH);

    ctx.save();
    ctx.shadowColor = '#ffd83d';
    ctx.shadowBlur = w * 0.03;
    ctx.fillStyle = '#ffe548';
    ctx.font = `900 ${Math.round(h * 0.105)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('NOCHE 24H', signX + signW * 0.5, signY + signH * 0.53);
    ctx.restore();

    // Ventanas cálidas en coral/rosa con luz interior
    const wins = [
      [shopX + shopW * 0.06, shopY + shopH * 0.16, shopW * 0.25, shopH * 0.68],
      [shopX + shopW * 0.39, shopY + shopH * 0.20, shopW * 0.18, shopH * 0.52],
      [shopX + shopW * 0.64, shopY + shopH * 0.16, shopW * 0.28, shopH * 0.68],
    ];
    for (const [wx, wy, ww, wh] of wins) {
      const wg = ctx.createRadialGradient(wx + ww * 0.5, wy + wh * 0.4, ww * 0.05, wx + ww * 0.5, wy + wh * 0.5, ww * 0.85);
      wg.addColorStop(0, '#ffada6');
      wg.addColorStop(0.55, '#eb6f77');
      wg.addColorStop(1, '#943a49');
      ctx.fillStyle = wg;
      ctx.fillRect(wx, wy, ww, wh);
      ctx.strokeStyle = '#122552';
      ctx.lineWidth = Math.max(2, w * 0.005);
      ctx.strokeRect(wx, wy, ww, wh);
    }

    // Calle y banqueta nevada con degradados suaves para revelar el grano de aerógrafo
    const snow = ctx.createLinearGradient(0, h * 0.42, w * 0.2, h);
    snow.addColorStop(0, '#eef7fc');
    snow.addColorStop(0.28, '#bce0f0');
    snow.addColorStop(0.65, '#89bbd4');
    snow.addColorStop(1, '#588aa8');
    ctx.fillStyle = snow;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.44);
    ctx.lineTo(w, h * 0.56);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // Suave sombra de acera y roderas de neumáticos en la nieve
    const curb = ctx.createLinearGradient(0, h * 0.48, 0, h * 0.68);
    curb.addColorStop(0, 'rgba(16, 28, 46, 0.0)');
    curb.addColorStop(0.45, 'rgba(18, 30, 50, 0.68)');
    curb.addColorStop(0.62, 'rgba(20, 34, 58, 0.28)');
    curb.addColorStop(1, 'rgba(16, 28, 46, 0.0)');
    ctx.fillStyle = curb;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.48);
    ctx.lineTo(w, h * 0.61);
    ctx.lineTo(w, h * 0.69);
    ctx.lineTo(0, h * 0.56);
    ctx.closePath();
    ctx.fill();

    // Dos autos oscuros estacionados con sombras suaves y reflejos en parabrisas
    function drawCar(cx, cy, sc) {
      // Sombra proyectada difusa sobre la nieve
      const sh = ctx.createRadialGradient(cx, cy + h * 0.04 * sc, w * 0.02 * sc, cx, cy + h * 0.05 * sc, w * 0.20 * sc);
      sh.addColorStop(0, 'rgba(6, 8, 12, 0.92)');
      sh.addColorStop(0.65, 'rgba(15, 22, 34, 0.55)');
      sh.addColorStop(1, 'rgba(15, 22, 34, 0)');
      ctx.fillStyle = sh;
      ctx.beginPath();
      ctx.ellipse(cx, cy + h * 0.055 * sc, w * 0.21 * sc, h * 0.07 * sc, 0.06, 0, Math.PI * 2);
      ctx.fill();

      // Carrocería negra con ligero reflejo cálido en el techo
      const body = ctx.createLinearGradient(cx, cy - h * 0.08 * sc, cx, cy + h * 0.06 * sc);
      body.addColorStop(0, '#2a161b');
      body.addColorStop(0.35, '#0d0d11');
      body.addColorStop(1, '#070709');
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.moveTo(cx - w * 0.18 * sc, cy + h * 0.02 * sc);
      ctx.lineTo(cx - w * 0.14 * sc, cy - h * 0.03 * sc);
      ctx.lineTo(cx - w * 0.06 * sc, cy - h * 0.085 * sc);
      ctx.lineTo(cx + w * 0.08 * sc, cy - h * 0.08 * sc);
      ctx.lineTo(cx + w * 0.16 * sc, cy - h * 0.02 * sc);
      ctx.lineTo(cx + w * 0.18 * sc, cy + h * 0.035 * sc);
      ctx.lineTo(cx - w * 0.16 * sc, cy + h * 0.05 * sc);
      ctx.closePath();
      ctx.fill();

      // Nieve en parabrisas
      const glass = ctx.createLinearGradient(cx - w * 0.11 * sc, cy - h * 0.07 * sc, cx, cy);
      glass.addColorStop(0, '#9fcce0');
      glass.addColorStop(1, '#1a2736');
      ctx.fillStyle = glass;
      ctx.beginPath();
      ctx.moveTo(cx - w * 0.11 * sc, cy - h * 0.025 * sc);
      ctx.lineTo(cx - w * 0.055 * sc, cy - h * 0.072 * sc);
      ctx.lineTo(cx + w * 0.015 * sc, cy - h * 0.068 * sc);
      ctx.lineTo(cx - w * 0.025 * sc, cy - h * 0.018 * sc);
      ctx.closePath();
      ctx.fill();

      // Faros cálidos y llantas
      ctx.fillStyle = '#fff0a8';
      ctx.fillRect(cx - w * 0.165 * sc, cy + h * 0.005 * sc, w * 0.028 * sc, h * 0.016 * sc);
      ctx.fillStyle = '#4e5d6e';
      ctx.beginPath();
      ctx.arc(cx - w * 0.07 * sc, cy + h * 0.042 * sc, h * 0.024 * sc, 0, Math.PI * 2);
      ctx.arc(cx + w * 0.11 * sc, cy + h * 0.03 * sc, h * 0.022 * sc, 0, Math.PI * 2);
      ctx.fill();
    }
    drawCar(w * 0.27, h * 0.65, 1.0);
    drawCar(w * 0.77, h * 0.75, 1.08);

    // Copos suaves en el cielo nocturno
    ctx.fillStyle = 'rgba(215, 232, 245, 0.75)';
    for (let i = 0; i < 90; i++) {
      ctx.beginPath();
      ctx.arc(r() * w, r() * h * 0.45, 0.8 + r() * 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
    addSoftGrain(ctx, w, h, 10, 202);
  }

  // 3. PAISAJE: bosque en capas con niebla, luna amarilla y follaje verde oscuro
  function drawPaisaje(ctx, w, h) {
    const r = rng32(303);
    // Cielo crepuscular violeta-índigo
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.62);
    sky.addColorStop(0, '#4d32a8');
    sky.addColorStop(0.55, '#6c49c9');
    sky.addColorStop(1, '#362270');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Luna luminosa amarilla con suave resplandor
    const mx = w * 0.48, my = h * 0.21, mr = Math.min(w, h) * 0.16;
    const moonGlow = ctx.createRadialGradient(mx, my, mr * 0.7, mx, my, mr * 2.1);
    moonGlow.addColorStop(0, 'rgba(248, 224, 96, 0.42)');
    moonGlow.addColorStop(1, 'rgba(77, 50, 168, 0)');
    ctx.fillStyle = moonGlow;
    ctx.beginPath();
    ctx.arc(mx, my, mr * 2.1, 0, Math.PI * 2);
    ctx.fill();

    const moon = ctx.createRadialGradient(mx - mr * 0.2, my - mr * 0.2, mr * 0.1, mx, my, mr);
    moon.addColorStop(0, '#fff27a');
    moon.addColorStop(0.75, '#e6c945');
    moon.addColorStop(1, '#bfa12d');
    ctx.fillStyle = moon;
    ctx.beginPath();
    ctx.arc(mx, my, mr, 0, Math.PI * 2);
    ctx.fill();

    // Tres cordilleras de pinos envueltas en niebla continua (sin cortes rectos)
    function drawTreeRidge(baseY, ampY, mistTopColor, treeDark, seedOff) {
      const rr = rng32(seedOff);
      ctx.fillStyle = treeDark;
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += Math.max(4, w / 105)) {
        const ridge = baseY + Math.sin(x / w * 4.8 + seedOff) * ampY;
        const treeH = h * (0.045 + rr() * 0.095);
        ctx.lineTo(x, ridge);
        ctx.lineTo(x + w * 0.004, ridge - treeH * 0.45);
        ctx.lineTo(x + w * 0.002, ridge - treeH * 0.50);
        ctx.lineTo(x + w * 0.006, ridge - treeH);
        ctx.lineTo(x + w * 0.010, ridge - treeH * 0.48);
        ctx.lineTo(x + w * 0.012, ridge);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();

      // Niebla orgánica ascendente desde el valle (banda ancha para transición rociada)
      const mist = ctx.createLinearGradient(0, baseY + h * 0.01, 0, baseY + h * 0.18);
      mist.addColorStop(0, 'rgba(16, 15, 22, 0)');
      mist.addColorStop(0.35, mistTopColor);
      mist.addColorStop(1, 'rgba(118, 82, 224, 0.96)');
      ctx.fillStyle = mist;
      ctx.fillRect(0, baseY + h * 0.01, w, h * 0.22);
    }

    drawTreeRidge(h * 0.29, h * 0.038, 'rgba(104, 72, 206, 0.62)', '#111116', 311);
    drawTreeRidge(h * 0.53, h * 0.032, 'rgba(110, 76, 214, 0.70)', '#101014', 322);
    drawTreeRidge(h * 0.74, h * 0.024, 'rgba(42, 74, 34, 0.45)', '#0e1010', 333);

    // Matorral orgánico de primer plano (siluetas irregulares en vez de círculos)
    const bushG = ctx.createLinearGradient(0, h * 0.74, 0, h);
    bushG.addColorStop(0, '#4f823a');
    bushG.addColorStop(0.45, '#2b4d22');
    bushG.addColorStop(1, '#0d140c');
    ctx.fillStyle = bushG;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w; x += w / 64) {
      const bump = Math.sin(x / w * 14.0) * h * 0.035 + Math.cos(x / w * 31.0) * h * 0.022 + (r() - 0.5) * h * 0.025;
      ctx.lineTo(x, h * 0.82 + bump);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();

    // Silueta con capa morada en el claro
    const cx = w * 0.52, cy = h * 0.72;
    const cloak = ctx.createLinearGradient(cx - w * 0.12, cy - h * 0.14, cx + w * 0.12, cy + h * 0.22);
    cloak.addColorStop(0, '#7848dc');
    cloak.addColorStop(0.5, '#4b25a0');
    cloak.addColorStop(1, '#120c20');
    ctx.fillStyle = cloak;
    ctx.beginPath();
    ctx.moveTo(cx, cy - h * 0.20);
    ctx.quadraticCurveTo(cx + w * 0.10, cy - h * 0.08, cx + w * 0.16, cy + h * 0.22);
    ctx.lineTo(cx - w * 0.16, cy + h * 0.22);
    ctx.quadraticCurveTo(cx - w * 0.09, cy - h * 0.08, cx, cy - h * 0.20);
    ctx.closePath();
    ctx.fill();
    // Interior oscuro de la capucha
    ctx.fillStyle = '#09090c';
    ctx.beginPath();
    ctx.ellipse(cx - w * 0.008, cy - h * 0.09, w * 0.042, h * 0.07, 0.08, 0, Math.PI * 2);
    ctx.fill();

    addSoftGrain(ctx, w, h, 9, 303);
  }

  // 4. INTERIOR: arco de piedra/ladrillo, antorcha con flama viva y cortina con pliegues (prueba de RAYADO)
  function drawInterior(ctx, w, h) {
    // Fondo nocturno tras el arco
    ctx.fillStyle = '#090708';
    ctx.fillRect(0, 0, w, h);

    // Muro de piedra cálido iluminado desde la izquierda por una antorcha
    const wall = ctx.createRadialGradient(w * 0.30, h * 0.45, w * 0.05, w * 0.55, h * 0.55, w * 0.85);
    wall.addColorStop(0, '#f04e38');
    wall.addColorStop(0.42, '#c82b20');
    wall.addColorStop(0.75, '#591614');
    wall.addColorStop(1, '#10090a');
    ctx.fillStyle = wall;
    ctx.fillRect(w * 0.42, 0, w * 0.58, h);
    ctx.fillRect(w * 0.16, h * 0.66, w * 0.84, h * 0.34);

    // Ladrillos y juntas con sombreado de volumen
    const brickH = h * 0.068;
    for (let row = 0; row < 16; row++) {
      const y = row * brickH;
      const off = (row % 2) * w * 0.06;
      for (let col = -1; col < 10; col++) {
        const x = w * 0.16 + col * w * 0.12 + off;
        if (y < h * 0.66 && x < w * 0.42) continue;
        const shade = ctx.createLinearGradient(x, y, x + w * 0.12, y + brickH);
        shade.addColorStop(0, 'rgba(255, 110, 80, 0.24)');
        shade.addColorStop(0.6, 'rgba(0, 0, 0, 0.0)');
        shade.addColorStop(1, 'rgba(10, 4, 5, 0.55)');
        ctx.fillStyle = shade;
        ctx.fillRect(x + 2, y + 2, w * 0.12 - 4, brickH - 4);
        ctx.strokeStyle = 'rgba(12, 6, 7, 0.85)';
        ctx.lineWidth = Math.max(1.8, w * 0.003);
        ctx.strokeRect(x, y, w * 0.12, brickH);
      }
    }

    // Arco gótico hueco al fondo
    ctx.fillStyle = '#080607';
    ctx.beginPath();
    ctx.moveTo(w * 0.62, h * 0.66);
    ctx.lineTo(w * 0.62, h * 0.30);
    ctx.quadraticCurveTo(w * 0.64, h * 0.14, w * 0.74, h * 0.11);
    ctx.quadraticCurveTo(w * 0.84, h * 0.14, w * 0.86, h * 0.30);
    ctx.lineTo(w * 0.86, h * 0.66);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#d93324';
    ctx.lineWidth = w * 0.028;
    ctx.stroke();

    // Figura con manto y pliegues diagonales muy marcados
    const fx = w * 0.57, fy = h * 0.52;
    const drape = ctx.createLinearGradient(fx - w * 0.14, fy - h * 0.18, fx + w * 0.16, fy + h * 0.20);
    drape.addColorStop(0, '#f24330');
    drape.addColorStop(0.45, '#b82218');
    drape.addColorStop(0.8, '#4a100e');
    drape.addColorStop(1, '#0d0708');
    ctx.fillStyle = drape;
    ctx.beginPath();
    ctx.moveTo(fx, fy - h * 0.22);
    ctx.quadraticCurveTo(fx + w * 0.11, fy - h * 0.12, fx + w * 0.17, fy + h * 0.18);
    ctx.lineTo(fx - w * 0.16, fy + h * 0.18);
    ctx.quadraticCurveTo(fx - w * 0.09, fy - h * 0.12, fx, fy - h * 0.22);
    ctx.closePath();
    ctx.fill();

    // Pliegues curvos del manto (generan campo de flujo rico para el rayado)
    for (let i = 0; i < 6; i++) {
      ctx.strokeStyle = 'rgba(12, 5, 6, 0.78)';
      ctx.lineWidth = Math.max(3, w * 0.008);
      ctx.beginPath();
      ctx.moveTo(fx - w * 0.09 + i * w * 0.036, fy - h * 0.04 + (i % 2) * h * 0.02);
      ctx.quadraticCurveTo(fx - w * 0.02 + i * w * 0.025, fy + h * 0.06, fx - w * 0.12 + i * w * 0.052, fy + h * 0.17);
      ctx.stroke();
    }
    ctx.fillStyle = '#080607';
    ctx.beginPath();
    ctx.ellipse(fx, fy - h * 0.11, w * 0.052, h * 0.062, 0, 0, Math.PI * 2);
    ctx.fill();

    // Antorcha y flama amarilla brillante (acento focal)
    ctx.fillStyle = '#521512';
    ctx.fillRect(w * 0.29, h * 0.47, w * 0.02, h * 0.20);
    const flGlow = ctx.createRadialGradient(w * 0.30, h * 0.42, w * 0.01, w * 0.30, h * 0.42, w * 0.14);
    flGlow.addColorStop(0, 'rgba(255, 232, 72, 0.95)');
    flGlow.addColorStop(0.35, 'rgba(244, 62, 34, 0.65)');
    flGlow.addColorStop(1, 'rgba(180, 20, 14, 0)');
    ctx.fillStyle = flGlow;
    ctx.beginPath();
    ctx.arc(w * 0.30, h * 0.42, w * 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff04a';
    ctx.beginPath();
    ctx.ellipse(w * 0.30, h * 0.43, w * 0.022, h * 0.036, 0.05, 0, Math.PI * 2);
    ctx.fill();

    addSoftGrain(ctx, w, h, 10, 404);
  }

  // 5. OBJETO: bodegón escultórico (esfera brillante, prisma, cáliz y libro sobre mesa)
  function drawObjeto(ctx, w, h) {
    // Fondo de estudio con degradado diagonal
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#1e2430');
    bg.addColorStop(0.55, '#0f1118');
    bg.addColorStop(1, '#08080c');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Mesa con perspectiva y degradado suave
    const tbl = ctx.createLinearGradient(0, h * 0.64, 0, h);
    tbl.addColorStop(0, '#5a6370');
    tbl.addColorStop(0.4, '#323842');
    tbl.addColorStop(1, '#111318');
    ctx.fillStyle = tbl;
    ctx.fillRect(0, h * 0.64, w, h * 0.36);

    // Sombras proyectadas largas hacia la derecha
    const cast = ctx.createRadialGradient(w * 0.56, h * 0.74, w * 0.04, w * 0.60, h * 0.75, w * 0.34);
    cast.addColorStop(0, 'rgba(4, 5, 8, 0.92)');
    cast.addColorStop(0.7, 'rgba(8, 10, 14, 0.52)');
    cast.addColorStop(1, 'rgba(8, 10, 14, 0)');
    ctx.fillStyle = cast;
    ctx.beginPath();
    ctx.ellipse(w * 0.60, h * 0.75, w * 0.34, h * 0.11, 0.05, 0, Math.PI * 2);
    ctx.fill();

    // Libro antiguo apilado (caras planas con tonos distintos)
    ctx.fillStyle = '#2d4c2c';
    ctx.fillRect(w * 0.18, h * 0.62, w * 0.36, h * 0.11);
    ctx.fillStyle = '#c8bca2';
    ctx.fillRect(w * 0.20, h * 0.645, w * 0.32, h * 0.06);
    ctx.strokeStyle = '#181a18';
    ctx.lineWidth = Math.max(2, w * 0.004);
    ctx.strokeRect(w * 0.18, h * 0.62, w * 0.36, h * 0.11);

    // Jarrón cerámico azul-morado con modelado esférico (ideal para ver sombreado curvo)
    const vx = w * 0.37, vy = h * 0.45, vr = Math.min(w, h) * 0.21;
    const vase = ctx.createRadialGradient(vx - vr * 0.36, vy - vr * 0.32, vr * 0.06, vx, vy, vr * 1.15);
    vase.addColorStop(0, '#c6b4f8');
    vase.addColorStop(0.28, '#7a52c8');
    vase.addColorStop(0.62, '#3a2274');
    vase.addColorStop(0.88, '#130b26');
    vase.addColorStop(1, '#080510');
    ctx.fillStyle = vase;
    ctx.beginPath();
    ctx.arc(vx, vy, vr, 0, Math.PI * 2);
    ctx.fill();
    // Cuello del jarrón
    const neck = ctx.createLinearGradient(vx - vr * 0.35, 0, vx + vr * 0.35, 0);
    neck.addColorStop(0, '#9d82e2');
    neck.addColorStop(0.55, '#462a8c');
    neck.addColorStop(1, '#100820');
    ctx.fillStyle = neck;
    ctx.fillRect(vx - vr * 0.30, vy - vr * 1.38, vr * 0.60, vr * 0.55);

    // Prisma de piedra gris con facetas limpias
    ctx.fillStyle = '#8b8f96';
    ctx.beginPath();
    ctx.moveTo(w * 0.64, h * 0.24);
    ctx.lineTo(w * 0.76, h * 0.30);
    ctx.lineTo(w * 0.76, h * 0.72);
    ctx.lineTo(w * 0.64, h * 0.76);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#40444c';
    ctx.beginPath();
    ctx.moveTo(w * 0.76, h * 0.30);
    ctx.lineTo(w * 0.86, h * 0.26);
    ctx.lineTo(w * 0.86, h * 0.68);
    ctx.lineTo(w * 0.76, h * 0.72);
    ctx.closePath();
    ctx.fill();

    // Esfera joya / fruta de acento intenso en primer plano
    const ox = w * 0.58, oy = h * 0.65, or = Math.min(w, h) * 0.088;
    const orb = ctx.createRadialGradient(ox - or * 0.35, oy - or * 0.35, or * 0.08, ox, oy, or);
    orb.addColorStop(0, '#ffe85c');
    orb.addColorStop(0.45, '#ff4830');
    orb.addColorStop(0.85, '#8a1414');
    orb.addColorStop(1, '#260608');
    ctx.fillStyle = orb;
    ctx.beginPath();
    ctx.arc(ox, oy, or, 0, Math.PI * 2);
    ctx.fill();

    addSoftGrain(ctx, w, h, 8, 505);
  }

  // 6. CONTRALUZ: figura frente a eclipse con halo radial, obeliscos y escalinata (prueba de PUNTEADO)
  function drawContraluz(ctx, w, h) {
    // Cielo oscuro con halo radial dramático alrededor del eclipse
    ctx.fillStyle = '#09070d';
    ctx.fillRect(0, 0, w, h);

    const ex = w * 0.50, ey = h * 0.25, er = Math.min(w, h) * 0.085;
    // Caída progresiva del halo para que el punteado respire en todo el anillo (como Ref 8)
    const halo = ctx.createRadialGradient(ex, ey, er * 0.92, ex, ey, Math.min(w, h) * 0.48);
    halo.addColorStop(0, '#8e4ee0');
    halo.addColorStop(0.18, '#662fb3');
    halo.addColorStop(0.45, '#3b1a6e');
    halo.addColorStop(0.75, '#190b2e');
    halo.addColorStop(1, '#08060c');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, h);

    // Disco negro del eclipse con borde nítido
    ctx.fillStyle = '#060508';
    ctx.beginPath();
    ctx.arc(ex, ey, er, 0, Math.PI * 2);
    ctx.fill();

    // Cuatro obeliscos de piedra gris flanqueando el templo
    const obelisks = [
      [w * 0.08, h * 0.08, w * 0.075, h * 0.48],
      [w * 0.175, h * 0.16, w * 0.068, h * 0.40],
      [w * 0.755, h * 0.16, w * 0.068, h * 0.40],
      [w * 0.845, h * 0.08, w * 0.075, h * 0.48],
    ];
    for (const [ox, oy, ow, oh] of obelisks) {
      const og = ctx.createLinearGradient(ox, oy, ox + ow, oy);
      og.addColorStop(0, '#96969a');
      og.addColorStop(0.5, '#6a6a70');
      og.addColorStop(1, '#1e1e22');
      ctx.fillStyle = og;
      ctx.beginPath();
      ctx.moveTo(ox + ow * 0.5, oy);
      ctx.lineTo(ox + ow, oy + oh * 0.14);
      ctx.lineTo(ox + ow * 0.95, oy + oh);
      ctx.lineTo(ox + ow * 0.05, oy + oh);
      ctx.lineTo(ox, oy + oh * 0.14);
      ctx.closePath();
      ctx.fill();
      // Bandas talladas en la piedra
      ctx.fillStyle = 'rgba(12, 10, 16, 0.65)';
      for (let k = 0; k < 10; k++) {
        ctx.fillRect(ox + ow * 0.18, oy + oh * (0.20 + k * 0.075), ow * 0.64, oh * 0.025);
      }
    }

    // Escalinata de piedra gris con luces en los bordes horizontales
    for (let s = 0; s < 9; s++) {
      const sy = h * (0.56 + s * 0.048);
      const stepG = ctx.createLinearGradient(0, sy, 0, sy + h * 0.046);
      stepG.addColorStop(0, '#9a9a9e');
      stepG.addColorStop(0.32, '#5c5c62');
      stepG.addColorStop(0.42, '#111015');
      stepG.addColorStop(1, '#09080c');
      ctx.fillStyle = stepG;
      ctx.fillRect(w * 0.04, sy, w * 0.92, h * 0.046);
    }

    // Figura de espaldas con capa violeta intensa y pliegues verticales profundos
    const cx = w * 0.50, cy = h * 0.66;
    const cape = ctx.createLinearGradient(cx - w * 0.13, cy - h * 0.18, cx + w * 0.13, cy + h * 0.22);
    cape.addColorStop(0, '#964ce6');
    cape.addColorStop(0.5, '#6e2ec2');
    cape.addColorStop(1, '#3b156e');
    ctx.fillStyle = cape;
    ctx.beginPath();
    ctx.moveTo(cx, cy - h * 0.22);
    ctx.quadraticCurveTo(cx + w * 0.06, cy - h * 0.14, cx + w * 0.13, cy + h * 0.20);
    ctx.lineTo(cx - w * 0.13, cy + h * 0.20);
    ctx.quadraticCurveTo(cx - w * 0.06, cy - h * 0.14, cx, cy - h * 0.22);
    ctx.closePath();
    ctx.fill();

    // Pliegues verticales oscuros de la capa
    for (let p = -3; p <= 3; p++) {
      ctx.strokeStyle = 'rgba(10, 7, 15, 0.88)';
      ctx.lineWidth = Math.max(3, w * (0.011 - Math.abs(p) * 0.001));
      ctx.beginPath();
      ctx.moveTo(cx + p * w * 0.015, cy - h * 0.12);
      ctx.lineTo(cx + p * w * 0.032, cy + h * 0.20);
      ctx.stroke();
    }

    // Pequeño broche dorado brillante en el cuello (punto focal)
    ctx.fillStyle = '#ffe45c';
    ctx.beginPath();
    ctx.arc(cx, cy - h * 0.145, Math.min(w, h) * 0.014, 0, Math.PI * 2);
    ctx.fill();

    addSoftGrain(ctx, w, h, 9, 606);
  }

  // Ruido realista de sensor de cámara (luminancia + croma independiente + viñeta óptica sutil)
  function addCameraSensor(ctx, w, h, lumaAmp, chromaAmp, vignette, seed) {
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    let s = (seed >>> 0) || 12345;
    const nextN = () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      const u1 = (s >>> 16) / 65536;
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      const u2 = (s >>> 16) / 65536;
      return (u1 + u2 - 1.0); // distribución triangular ~gaussiana en [-1, 1]
    };
    const cx = w * 0.5, cy = h * 0.5;
    const invRx = 1 / (w * 0.55), invRy = 1 / (h * 0.55);
    for (let y = 0; y < h; y++) {
      const dy = (y - cy) * invRy;
      for (let x = 0; x < w; x++) {
        const dx = (x - cx) * invRx;
        const r2 = dx * dx + dy * dy;
        const vig = 1.0 - vignette * Math.min(1.0, r2 * 0.42);
        const i = (y * w + x) * 4;
        // Más ruido en sombras, como un sensor real CMOS
        const lum = (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) / 255;
        const shot = lumaAmp * (0.65 + 0.7 * (1.0 - lum));
        const nl = nextN() * shot;
        const nr = nl + nextN() * chromaAmp;
        const ng = nl + nextN() * chromaAmp * 0.5;
        const nb = nl + nextN() * chromaAmp;
        d[i] = Math.max(0, Math.min(255, d[i] * vig + nr));
        d[i + 1] = Math.max(0, Math.min(255, d[i + 1] * vig + ng));
        d[i + 2] = Math.max(0, Math.min(255, d[i + 2] * vig + nb));
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  // Textura fotográfica continua de superficie (fBm multicapa suavizado)
  function addSurfaceTexture(ctx, w, h, alpha, seed) {
    const off = document.createElement('canvas');
    off.width = Math.max(64, w >> 3);
    off.height = Math.max(48, h >> 3);
    const octx = off.getContext('2d');
    const img = octx.createImageData(off.width, off.height);
    const rr = rng32(seed);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = (rr() * 255) | 0;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = Math.round(alpha * 255);
    }
    octx.putImageData(img, 0, 0);
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(off, 0, 0, w, h);
    ctx.restore();
  }

  // ── 4 ENTRADAS FOTOGRÁFICAS REALISTAS (degradados continuos, desenfoque óptico, textura y ruido CMOS) ──

  // F1. FOTO: RETRATO A CONTRALUZ (cielo degradado con flare, bokeh desenfocado, piel 3D con rim light)
  function drawFotoRetrato(ctx, w, h, noiseSeed) {
    const r = rng32(701);
    // Fondo fotográfico desenfocado (árboles y cielo crepuscular con flare solar)
    ctx.save();
    ctx.filter = `blur(${Math.max(4, Math.round(w * 0.012))}px)`;
    const sky = ctx.createLinearGradient(0, 0, w * 0.35, h);
    sky.addColorStop(0, '#1e2c44');
    sky.addColorStop(0.38, '#5478a8');
    sky.addColorStop(0.68, '#b8a898');
    sky.addColorStop(0.84, '#47683e');
    sky.addColorStop(1, '#1d2d1d');
    ctx.fillStyle = sky;
    ctx.fillRect(-20, -20, w + 40, h + 40);

    // Discos bokeh suaves del sol entre hojas al fondo
    for (let i = 0; i < 38; i++) {
      const bx = r() * w, by = r() * h * 0.82;
      const br = w * (0.018 + r() * 0.048);
      const col = r() > 0.45 ? 'rgba(218, 228, 245, 0.22)' : 'rgba(92, 148, 86, 0.26)';
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Resplandor continuo a contraluz detrás de la cabeza (lens flare)
    const flare = ctx.createRadialGradient(w * 0.64, h * 0.34, w * 0.02, w * 0.56, h * 0.40, w * 0.52);
    flare.addColorStop(0, 'rgba(255, 240, 200, 0.82)');
    flare.addColorStop(0.28, 'rgba(182, 198, 224, 0.48)');
    flare.addColorStop(0.65, 'rgba(84, 114, 158, 0.16)');
    flare.addColorStop(1, 'rgba(18, 24, 34, 0)');
    ctx.fillStyle = flare;
    ctx.fillRect(0, 0, w, h);

    // Pradera desenfocada en plano medio
    ctx.save();
    ctx.filter = `blur(${Math.max(2, Math.round(w * 0.004))}px)`;
    const field = ctx.createLinearGradient(0, h * 0.68, 0, h);
    field.addColorStop(0, '#5a8e47');
    field.addColorStop(0.5, '#2f5a29');
    field.addColorStop(1, '#142414');
    ctx.fillStyle = field;
    ctx.fillRect(0, h * 0.70, w, h * 0.30);
    ctx.restore();

    // Silueta de hombros y abrigo con iluminación lateral suave
    const coat = ctx.createLinearGradient(w * 0.22, h * 0.68, w * 0.78, h);
    coat.addColorStop(0, '#181c22');
    coat.addColorStop(0.55, '#2b3440');
    coat.addColorStop(0.82, '#5a6d82');
    coat.addColorStop(1, '#1d242c');
    ctx.fillStyle = coat;
    ctx.beginPath();
    ctx.moveTo(w * 0.18, h);
    ctx.quadraticCurveTo(w * 0.28, h * 0.72, w * 0.49, h * 0.67);
    ctx.quadraticCurveTo(w * 0.71, h * 0.72, w * 0.82, h);
    ctx.closePath();
    ctx.fill();

    // Cabello suave con halo de luz en los bordes (contraluz real)
    ctx.save();
    ctx.shadowColor = 'rgba(235, 222, 195, 0.85)';
    ctx.shadowBlur = w * 0.025;
    const hair = ctx.createRadialGradient(w * 0.48, h * 0.36, w * 0.04, w * 0.50, h * 0.42, w * 0.28);
    hair.addColorStop(0, '#2a2220');
    hair.addColorStop(0.75, '#191416');
    hair.addColorStop(1, '#3a302d');
    ctx.fillStyle = hair;
    ctx.beginPath();
    ctx.ellipse(w * 0.50, h * 0.41, w * 0.23, h * 0.31, 0.03, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Cuello y rostro con sombreado 3D fotográfico suave (sin trazos planos de caricatura)
    const neck = ctx.createLinearGradient(w * 0.44, h * 0.62, w * 0.58, h * 0.70);
    neck.addColorStop(0, '#4a352c');
    neck.addColorStop(0.7, '#9c7864');
    neck.addColorStop(1, '#cfa990');
    ctx.fillStyle = neck;
    ctx.fillRect(w * 0.445, h * 0.58, w * 0.11, h * 0.14);

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(w * 0.50, h * 0.44, w * 0.155, h * 0.215, 0.02, 0, Math.PI * 2);
    ctx.clip();

    // Luz de relleno fría a la izquierda + luz cálida rasante a la derecha
    const skin = ctx.createRadialGradient(w * 0.62, h * 0.42, w * 0.02, w * 0.51, h * 0.45, w * 0.24);
    skin.addColorStop(0, '#f0cbb2');
    skin.addColorStop(0.32, '#c89b82');
    skin.addColorStop(0.65, '#6a5656');
    skin.addColorStop(1, '#22212a');
    ctx.fillStyle = skin;
    ctx.fillRect(w * 0.32, h * 0.20, w * 0.38, h * 0.48);

    // Modelado suave de mejillas, puente nasal y cuencas oculares (blur fotográfico)
    ctx.filter = `blur(${Math.max(3, Math.round(w * 0.008))}px)`;
    ctx.fillStyle = 'rgba(26, 22, 28, 0.58)';
    ctx.beginPath();
    ctx.ellipse(w * 0.435, h * 0.41, w * 0.044, h * 0.028, 0, 0, Math.PI * 2);
    ctx.ellipse(w * 0.565, h * 0.405, w * 0.044, h * 0.028, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(248, 220, 198, 0.45)';
    ctx.beginPath();
    ctx.ellipse(w * 0.51, h * 0.44, w * 0.014, h * 0.065, 0.05, 0, Math.PI * 2);
    ctx.ellipse(w * 0.585, h * 0.47, w * 0.045, h * 0.040, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.filter = 'none';

    // Rasgos nítidos (ojos con reflejo cálido vivo, labios naturales)
    for (const [ex, ey] of [[w * 0.44, h * 0.412], [w * 0.562, h * 0.408]]) {
      ctx.fillStyle = '#ddd7d2';
      ctx.beginPath();
      ctx.ellipse(ex, ey, w * 0.024, h * 0.013, 0, 0, Math.PI * 2);
      ctx.fill();
      const iris = ctx.createRadialGradient(ex, ey, 1, ex, ey, w * 0.013);
      iris.addColorStop(0, '#ff4848');
      iris.addColorStop(0.65, '#c42430');
      iris.addColorStop(1, '#321016');
      ctx.fillStyle = iris;
      ctx.beginPath();
      ctx.arc(ex, ey, w * 0.012, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex + w * 0.004, ey - h * 0.004, w * 0.0035, 0, Math.PI * 2);
      ctx.fill();
    }
    const lips = ctx.createLinearGradient(w * 0.46, h * 0.54, w * 0.54, h * 0.56);
    lips.addColorStop(0, '#5a282c');
    lips.addColorStop(0.5, '#b8484c');
    lips.addColorStop(1, '#6c2e32');
    ctx.fillStyle = lips;
    ctx.beginPath();
    ctx.ellipse(w * 0.502, h * 0.555, w * 0.036, h * 0.011, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Bufanda/cuello rojo vivo discreto como foco cromático natural
    const scarf = ctx.createLinearGradient(w * 0.42, h * 0.65, w * 0.58, h * 0.74);
    scarf.addColorStop(0, '#78141c');
    scarf.addColorStop(0.55, '#eb2f3e');
    scarf.addColorStop(1, '#8a1a24');
    ctx.fillStyle = scarf;
    ctx.beginPath();
    ctx.ellipse(w * 0.50, h * 0.685, w * 0.072, h * 0.028, 0.03, 0, Math.PI * 2);
    ctx.fill();

    addSurfaceTexture(ctx, w, h, 0.14, 701);
    addCameraSensor(ctx, w, h, 14, 7, 0.24, noiseSeed || 7001);
  }

  // F2. FOTO: CALLE DE NOCHE CON LUCES (bokeh nocturno, asfalto húmedo/nevado, reflejos continuos y ruido ISO alto)
  function drawFotoCalle(ctx, w, h, noiseSeed) {
    const r = rng32(702);
    // Cielo nocturno con bruma urbana y edificios desenfocados al fondo
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.54);
    sky.addColorStop(0, '#07090f');
    sky.addColorStop(0.55, '#131a29');
    sky.addColorStop(1, '#26344d');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.filter = `blur(${Math.max(3, Math.round(w * 0.006))}px)`;
    // Siluetas de edificios y luces de ventanas desenfocadas
    for (let i = 0; i < 8; i++) {
      const bx = i * w * 0.135 - w * 0.02;
      const bh = h * (0.30 + r() * 0.24);
      ctx.fillStyle = `rgb(${14 + (i % 3) * 5}, ${18 + (i % 2) * 6}, ${28 + (i % 3) * 8})`;
      ctx.fillRect(bx, h * 0.52 - bh, w * 0.14, bh);
    }
    // Bokeh de farolas lejanas
    const lights = [
      [0.14, 0.24, '#ffd778', 0.045], [0.28, 0.20, '#ff8e72', 0.036],
      [0.86, 0.22, '#ffe082', 0.052], [0.74, 0.26, '#8ac6f2', 0.034],
    ];
    for (const [lx, ly, lc, lr] of lights) {
      const g = ctx.createRadialGradient(w * lx, h * ly, 2, w * lx, h * ly, w * lr * 2.4);
      g.addColorStop(0, lc);
      g.addColorStop(0.35, lc + '88');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(w * lx, h * ly, w * lr * 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Fachada iluminada de local nocturno con luz derramada en degradado continuo
    const sx = w * 0.24, sy = h * 0.26, sw = w * 0.54, sh = h * 0.26;
    const fac = ctx.createLinearGradient(sx, sy, sx, sy + sh);
    fac.addColorStop(0, '#2a56a8');
    fac.addColorStop(1, '#173064');
    ctx.fillStyle = fac;
    ctx.fillRect(sx, sy, sw, sh);

    // Resplandor del rótulo amarillo sobre la fachada y la noche
    const signGlow = ctx.createRadialGradient(w * 0.51, h * 0.20, w * 0.04, w * 0.51, h * 0.22, w * 0.34);
    signGlow.addColorStop(0, 'rgba(255, 224, 92, 0.55)');
    signGlow.addColorStop(0.55, 'rgba(220, 140, 72, 0.16)');
    signGlow.addColorStop(1, 'rgba(18, 28, 48, 0)');
    ctx.fillStyle = signGlow;
    ctx.fillRect(0, 0, w, h * 0.56);

    ctx.save();
    ctx.shadowColor = '#ffd440';
    ctx.shadowBlur = w * 0.028;
    ctx.fillStyle = '#ffe458';
    ctx.font = `900 ${Math.round(h * 0.095)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('METRO 24H', w * 0.51, h * 0.205);
    ctx.restore();

    // Escaparates cálidos con interior desenfocado (no rectángulos planos)
    for (let k = 0; k < 3; k++) {
      const wx = sx + sw * (0.06 + k * 0.31);
      const wy = sy + sh * 0.18;
      const ww = sw * 0.25, wh = sh * 0.68;
      const wg = ctx.createRadialGradient(wx + ww * 0.5, wy + wh * 0.35, ww * 0.05, wx + ww * 0.5, wy + wh * 0.5, ww * 0.9);
      wg.addColorStop(0, '#ffd4b8');
      wg.addColorStop(0.45, '#e87c7e');
      wg.addColorStop(1, '#6b2c3b');
      ctx.fillStyle = wg;
      ctx.fillRect(wx, wy, ww, wh);
      ctx.strokeStyle = 'rgba(14, 24, 52, 0.85)';
      ctx.lineWidth = Math.max(2, w * 0.004);
      ctx.strokeRect(wx, wy, ww, wh);
    }

    // Calle nevada/húmeda con degradados amplios y reflejos difusos de las luces
    const road = ctx.createLinearGradient(0, h * 0.46, w * 0.18, h);
    road.addColorStop(0, '#c8e4f2');
    road.addColorStop(0.28, '#95c0d8');
    road.addColorStop(0.65, '#6590ad');
    road.addColorStop(1, '#3b5870');
    ctx.fillStyle = road;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.46);
    ctx.lineTo(w, h * 0.56);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // Reflejo cálido derramado desde los escaparates sobre la calle
    ctx.save();
    ctx.filter = `blur(${Math.max(5, Math.round(w * 0.014))}px)`;
    const spill = ctx.createRadialGradient(w * 0.51, h * 0.55, w * 0.03, w * 0.51, h * 0.64, w * 0.36);
    spill.addColorStop(0, 'rgba(246, 178, 152, 0.42)');
    spill.addColorStop(0.5, 'rgba(164, 206, 232, 0.25)');
    spill.addColorStop(1, 'rgba(40, 62, 86, 0)');
    ctx.fillStyle = spill;
    ctx.fillRect(0, h * 0.46, w, h * 0.54);
    ctx.restore();

    // Dos autos oscuros con sombras penumbra suaves y reflejos metálicos realistas
    function drawPhotoCar(cx, cy, sc) {
      ctx.save();
      ctx.filter = `blur(${Math.max(4, Math.round(w * 0.012))}px)`;
      ctx.fillStyle = 'rgba(6, 9, 14, 0.84)';
      ctx.beginPath();
      ctx.ellipse(cx + w * 0.01 * sc, cy + h * 0.055 * sc, w * 0.20 * sc, h * 0.062 * sc, 0.05, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      const body = ctx.createLinearGradient(cx, cy - h * 0.08 * sc, cx, cy + h * 0.06 * sc);
      body.addColorStop(0, '#3a2a34');
      body.addColorStop(0.28, '#16161d');
      body.addColorStop(0.65, '#0b0c10');
      body.addColorStop(1, '#181c24');
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.moveTo(cx - w * 0.17 * sc, cy + h * 0.02 * sc);
      ctx.lineTo(cx - w * 0.13 * sc, cy - h * 0.028 * sc);
      ctx.lineTo(cx - w * 0.055 * sc, cy - h * 0.08 * sc);
      ctx.lineTo(cx + w * 0.075 * sc, cy - h * 0.076 * sc);
      ctx.lineTo(cx + w * 0.155 * sc, cy - h * 0.018 * sc);
      ctx.lineTo(cx + w * 0.172 * sc, cy + h * 0.036 * sc);
      ctx.lineTo(cx - w * 0.155 * sc, cy + h * 0.048 * sc);
      ctx.closePath();
      ctx.fill();

      // Parabrisas con reflejo del cielo
      const gls = ctx.createLinearGradient(cx - w * 0.10 * sc, cy - h * 0.07 * sc, cx, cy);
      gls.addColorStop(0, '#a6cce0');
      gls.addColorStop(0.6, '#395268');
      gls.addColorStop(1, '#121822');
      ctx.fillStyle = gls;
      ctx.beginPath();
      ctx.moveTo(cx - w * 0.105 * sc, cy - h * 0.024 * sc);
      ctx.lineTo(cx - w * 0.05 * sc, cy - h * 0.068 * sc);
      ctx.lineTo(cx + w * 0.018 * sc, cy - h * 0.064 * sc);
      ctx.lineTo(cx - w * 0.022 * sc, cy - h * 0.018 * sc);
      ctx.closePath();
      ctx.fill();

      // Faros con haz difuso sobre la nieve
      const hl = ctx.createRadialGradient(cx - w * 0.17 * sc, cy + h * 0.015 * sc, 2, cx - w * 0.22 * sc, cy + h * 0.035 * sc, w * 0.12 * sc);
      hl.addColorStop(0, 'rgba(255, 244, 185, 0.92)');
      hl.addColorStop(0.35, 'rgba(240, 224, 160, 0.32)');
      hl.addColorStop(1, 'rgba(240, 224, 160, 0)');
      ctx.fillStyle = hl;
      ctx.beginPath();
      ctx.arc(cx - w * 0.19 * sc, cy + h * 0.025 * sc, w * 0.12 * sc, 0, Math.PI * 2);
      ctx.fill();
    }
    drawPhotoCar(w * 0.28, h * 0.66, 1.0);
    drawPhotoCar(w * 0.76, h * 0.76, 1.05);

    addSurfaceTexture(ctx, w, h, 0.18, 702);
    addCameraSensor(ctx, w, h, 16, 9, 0.28, noiseSeed || 7002);
  }

  // F3. FOTO: PAISAJE CON CIELO DEGRADADO (nubes volumétricas borrosas, perspectiva aérea y agua)
  function drawFotoPaisaje(ctx, w, h, noiseSeed) {
    const r = rng32(703);
    // Cielo crepuscular fotográfico de 6 paradas
    const sky = ctx.createLinearGradient(0, 0, 0, h * 0.62);
    sky.addColorStop(0, '#1a1b38');
    sky.addColorStop(0.24, '#3a346e');
    sky.addColorStop(0.48, '#6f5494');
    sky.addColorStop(0.70, '#c07e78');
    sky.addColorStop(0.88, '#e8ba78');
    sky.addColorStop(1, '#7a7582');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Sol/luna baja con resplandor atmosférico amplio
    const sx = w * 0.58, sy = h * 0.36;
    const sunHalo = ctx.createRadialGradient(sx, sy, w * 0.015, sx, sy, w * 0.32);
    sunHalo.addColorStop(0, '#fff4a8');
    sunHalo.addColorStop(0.18, 'rgba(255, 212, 118, 0.78)');
    sunHalo.addColorStop(0.50, 'rgba(210, 122, 112, 0.28)');
    sunHalo.addColorStop(1, 'rgba(80, 58, 120, 0)');
    ctx.fillStyle = sunHalo;
    ctx.fillRect(0, 0, w, h * 0.68);

    // Nubes volumétricas suaves (blur óptico)
    ctx.save();
    ctx.filter = `blur(${Math.max(5, Math.round(w * 0.014))}px)`;
    for (let i = 0; i < 16; i++) {
      const cx = r() * w, cy = h * (0.08 + r() * 0.30);
      const cw = w * (0.12 + r() * 0.22), ch = h * (0.025 + r() * 0.045);
      ctx.fillStyle = cy > h * 0.24 ? 'rgba(242, 186, 146, 0.34)' : 'rgba(132, 116, 178, 0.30)';
      ctx.beginPath();
      ctx.ellipse(cx, cy, cw, ch, (r() - 0.5) * 0.15, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Tres cordilleras con perspectiva aérea real (más pálidas y brumosas en la distancia)
    const layers = [
      { y: 0.48, amp: 0.075, top: '#4a4268', bot: '#6d5d84', blur: 3, seed: 711 },
      { y: 0.58, amp: 0.060, top: '#2b2b44', bot: '#443d5e', blur: 1.5, seed: 722 },
      { y: 0.70, amp: 0.045, top: '#18241d', bot: '#0f1612', blur: 0, seed: 733 },
    ];
    for (const L of layers) {
      const rr = rng32(L.seed);
      ctx.save();
      if (L.blur > 0) ctx.filter = `blur(${L.blur}px)`;
      const mg = ctx.createLinearGradient(0, h * (L.y - 0.10), 0, h * (L.y + 0.16));
      mg.addColorStop(0, L.top);
      mg.addColorStop(1, L.bot);
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += w / 96) {
        const yv = h * (L.y + Math.sin(x / w * 4.2 + L.seed) * L.amp + Math.cos(x / w * 13.0 + L.seed) * L.amp * 0.28 + (rr() - 0.5) * 0.012);
        ctx.lineTo(x, yv);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Lago con reflejo suave y orilla verde texturizada
    const lake = ctx.createLinearGradient(0, h * 0.74, 0, h);
    lake.addColorStop(0, '#5a5074');
    lake.addColorStop(0.35, '#866b78');
    lake.addColorStop(0.72, '#3a4f38');
    lake.addColorStop(1, '#162418');
    ctx.fillStyle = lake;
    ctx.fillRect(0, h * 0.75, w, h * 0.25);

    ctx.save();
    ctx.filter = `blur(${Math.max(3, Math.round(w * 0.006))}px)`;
    const refl = ctx.createRadialGradient(sx, h * 0.84, w * 0.02, sx, h * 0.85, w * 0.22);
    refl.addColorStop(0, 'rgba(246, 212, 130, 0.58)');
    refl.addColorStop(0.5, 'rgba(182, 128, 120, 0.24)');
    refl.addColorStop(1, 'rgba(40, 48, 42, 0)');
    ctx.fillStyle = refl;
    ctx.fillRect(0, h * 0.75, w, h * 0.25);
    ctx.restore();

    addSurfaceTexture(ctx, w, h, 0.16, 703);
    addCameraSensor(ctx, w, h, 13, 6, 0.22, noiseSeed || 7003);
  }

  // F4. FOTO: INTERIOR OSCURO CON RUIDO (lámpara cálida con caída inversa, muro rugoso, sombras profundas, ISO 3200)
  function drawFotoInterior(ctx, w, h, noiseSeed) {
    // Habitación en penumbra con pared texturizada y arco/ventana
    const bg = ctx.createRadialGradient(w * 0.34, h * 0.44, w * 0.03, w * 0.46, h * 0.50, w * 0.78);
    bg.addColorStop(0, '#c66844');
    bg.addColorStop(0.26, '#7a3526');
    bg.addColorStop(0.56, '#321c1c');
    bg.addColorStop(0.84, '#141116');
    bg.addColorStop(1, '#09080c');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Ventana lateral fría al fondo (desenfocada por poca profundidad de campo)
    ctx.save();
    ctx.filter = `blur(${Math.max(4, Math.round(w * 0.008))}px)`;
    const winG = ctx.createLinearGradient(w * 0.66, h * 0.10, w * 0.88, h * 0.58);
    winG.addColorStop(0, '#5a789e');
    winG.addColorStop(0.55, '#2b3b54');
    winG.addColorStop(1, '#121822');
    ctx.fillStyle = winG;
    ctx.beginPath();
    ctx.moveTo(w * 0.66, h * 0.58);
    ctx.lineTo(w * 0.66, h * 0.24);
    ctx.quadraticCurveTo(w * 0.77, h * 0.06, w * 0.88, h * 0.24);
    ctx.lineTo(w * 0.88, h * 0.58);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Cortina pesada con pliegues suaves a la izquierda
    for (let i = 0; i < 5; i++) {
      const x0 = w * (0.0 + i * 0.045);
      const fg = ctx.createLinearGradient(x0, 0, x0 + w * 0.048, 0);
      fg.addColorStop(0, '#100c10');
      fg.addColorStop(0.5, '#3b2428');
      fg.addColorStop(1, '#0e0a0e');
      ctx.fillStyle = fg;
      ctx.fillRect(x0, 0, w * 0.048, h * 0.76);
    }

    // Mesa de madera en primer plano con degradado de luz de la lámpara
    const tbl = ctx.createLinearGradient(w * 0.20, h * 0.66, w * 0.90, h);
    tbl.addColorStop(0, '#824c34');
    tbl.addColorStop(0.45, '#462a20');
    tbl.addColorStop(1, '#120d0e');
    ctx.fillStyle = tbl;
    ctx.fillRect(0, h * 0.67, w, h * 0.33);

    // Sombras proyectadas suaves sobre la mesa
    ctx.save();
    ctx.filter = `blur(${Math.max(4, Math.round(w * 0.010))}px)`;
    ctx.fillStyle = 'rgba(6, 5, 8, 0.78)';
    ctx.beginPath();
    ctx.ellipse(w * 0.64, h * 0.76, w * 0.16, h * 0.045, 0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Jarra de cerámica con modelado esférico continuo y reflejo cálido
    const jx = w * 0.56, jy = h * 0.56, jr = Math.min(w, h) * 0.14;
    const jug = ctx.createRadialGradient(jx - jr * 0.45, jy - jr * 0.25, jr * 0.08, jx, jy, jr * 1.15);
    jug.addColorStop(0, '#e6b28a');
    jug.addColorStop(0.35, '#8e5a48');
    jug.addColorStop(0.70, '#3a2c38');
    jug.addColorStop(1, '#121018');
    ctx.fillStyle = jug;
    ctx.beginPath();
    ctx.arc(jx, jy, jr, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(jx - jr * 0.28, jy - jr * 1.35, jr * 0.56, jr * 0.52);

    // Lámpara de aceite encendida con halo cálido continuo (caída suave, foco de acento)
    ctx.fillStyle = '#2a1c18';
    ctx.fillRect(w * 0.32, h * 0.52, w * 0.045, h * 0.18);
    const lGlow = ctx.createRadialGradient(w * 0.342, h * 0.45, w * 0.008, w * 0.342, h * 0.45, w * 0.22);
    lGlow.addColorStop(0, 'rgba(255, 246, 150, 0.96)');
    lGlow.addColorStop(0.18, 'rgba(255, 178, 64, 0.72)');
    lGlow.addColorStop(0.48, 'rgba(218, 86, 40, 0.28)');
    lGlow.addColorStop(1, 'rgba(40, 14, 12, 0)');
    ctx.fillStyle = lGlow;
    ctx.beginPath();
    ctx.arc(w * 0.342, h * 0.45, w * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff58a';
    ctx.beginPath();
    ctx.ellipse(w * 0.342, h * 0.455, w * 0.018, h * 0.032, 0, 0, Math.PI * 2);
    ctx.fill();

    addSurfaceTexture(ctx, w, h, 0.22, 704);
    // Ruido fuerte tipo ISO 3200 en interior oscuro
    addCameraSensor(ctx, w, h, 22, 12, 0.32, noiseSeed || 7004);
  }

  const ESCENAS = [
    { id: 'foto_retrato', nombre: 'FOTO · RETRATO A CONTRALUZ', foto: true, dibuja: drawFotoRetrato },
    { id: 'foto_calle', nombre: 'FOTO · CALLE DE NOCHE', foto: true, dibuja: drawFotoCalle },
    { id: 'foto_paisaje', nombre: 'FOTO · PAISAJE DEGRADADO', foto: true, dibuja: drawFotoPaisaje },
    { id: 'foto_interior', nombre: 'FOTO · INTERIOR CON RUIDO', foto: true, dibuja: drawFotoInterior },
    { id: 'retrato', nombre: 'ESCENA · RETRATO', foto: false, dibuja: drawRetrato },
    { id: 'calle', nombre: 'ESCENA · CALLE', foto: false, dibuja: drawCalle },
    { id: 'paisaje', nombre: 'ESCENA · PAISAJE', foto: false, dibuja: drawPaisaje },
    { id: 'interior', nombre: 'ESCENA · INTERIOR', foto: false, dibuja: drawInterior },
    { id: 'objeto', nombre: 'ESCENA · OBJETO', foto: false, dibuja: drawObjeto },
    { id: 'contraluz', nombre: 'ESCENA · CONTRALUZ', foto: false, dibuja: drawContraluz },
  ];

  root.flipComicEscenas = {
    LISTA: ESCENAS,
    FOTOS: ESCENAS.filter(e => e.foto),
    dibuja(id, canvas, ancho, alto, noiseSeed) {
      const w = ancho || 960;
      const h = alto || 720;
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const item = ESCENAS.find(e => e.id === id) || ESCENAS[0];
      item.dibuja(ctx, w, h, noiseSeed);
      return canvas;
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
