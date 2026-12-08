'use strict';

Lienzo.registra('trazo', (() => {
  const PUNTAS = [
    ['pluma', 'PLUMA', 'PLUMA'],
    ['marcador', 'MARC.', 'MARCADOR'],
    ['neon', 'NEÓN', 'NEÓN'],
    ['puntos', 'PUNTOS', 'PUNTOS'],
    ['trama', 'TRAMA', 'TRAMA'],
    ['seco', 'SECO', 'SECO'],
    ['cuadros', 'CUADROS', 'CUADROS'],
    ['borrador', 'BORRA', 'BORRADOR'],
  ];
  const cache = new Map();
  const porLista = new WeakMap();
  const porTrazo = new WeakMap();
  const equipo = flipPinceles.crea();
  const equipoMuestras = flipPinceles.crea();
  const esTextura = (punta) => Object.hasOwn(equipo.pintores, punta);
  let herramienta;

  const limita = (n, a, b) => Math.max(a, Math.min(b, n));
  function bordeCurva(centro, vecino) {
    const largo = Math.hypot(vecino[0] - centro[0], vecino[1] - centro[1]);
    const t = largo > 8 ? 4 / largo : .5;
    return centro.map((v, i) => v + (vecino[i] - v) * t);
  }
  const nivel = (grosor) => limita(Math.round(grosor / 6), 1, 10);
  const tinta = (entorno) => entorno.paleta?.[1] || '#141414';

  // Coordenadas en décimas de u. Cada delta usa uno o más bytes y el ancho relativo usa un byte.
  function empaca(puntos) {
    const bytes = [];
    let x = 0;
    let y = 0;
    function delta(n) {
      let valor = n < 0 ? -2 * n - 1 : 2 * n;
      while (valor >= 128) {
        bytes.push((valor % 128) + 128);
        valor = Math.floor(valor / 128);
      }
      bytes.push(valor);
    }
    for (const p of puntos) {
      const nx = Math.round(p[0] * 10);
      const ny = Math.round(p[1] * 10);
      delta(nx - x);
      delta(ny - y);
      bytes.push(p[2]);
      x = nx;
      y = ny;
    }
    let binario = '';
    for (const byte of bytes) binario += String.fromCharCode(byte);
    return btoa(binario);
  }

  function desempaca(datos) {
    const binario = atob(datos);
    const puntos = [];
    let i = 0;
    let x = 0;
    let y = 0;
    function delta() {
      let valor = 0;
      let base = 1;
      let byte;
      do {
        byte = binario.charCodeAt(i++);
        valor += (byte % 128) * base;
        base *= 128;
      } while (byte >= 128 && i < binario.length);
      return valor % 2 ? -(valor + 1) / 2 : valor / 2;
    }
    while (i < binario.length) {
      x += delta();
      y += delta();
      puntos.push([x / 10, y / 10, binario.charCodeAt(i++)]);
    }
    return puntos;
  }

  function distancia(p, a, b) {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const largo = dx * dx + dy * dy;
    const t = largo ? limita(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / largo, 0, 1) : 0;
    return [p[0] - a[0] - dx * t, p[1] - a[1] - dy * t, t];
  }

  function simplifica(puntos) {
    if (puntos.length < 3) return puntos;
    const conserva = new Uint8Array(puntos.length);
    conserva[0] = conserva[puntos.length - 1] = 1;
    const tramos = [[0, puntos.length - 1]];
    while (tramos.length) {
      const [inicio, fin] = tramos.pop();
      const a = puntos[inicio];
      const b = puntos[fin];
      let maximo = 1;
      let corte = -1;
      for (let i = inicio + 1; i < fin; i++) {
        const [x, y, t] = distancia(puntos[i], a, b);
        const ancho = puntos[i][2] - a[2] - (b[2] - a[2]) * t;
        const error = Math.max((x * x + y * y) / .0625, Math.abs(ancho) / 5);
        if (error > maximo) {
          maximo = error;
          corte = i;
        }
      }
      if (corte !== -1) {
        conserva[corte] = 1;
        tramos.push([inicio, corte], [corte, fin]);
      }
    }
    return puntos.filter((_, i) => conserva[i]);
  }

  // Redondea cerca de cada punto. Un tramo recto que se simplificó sigue recto hasta su esquina.
  function recorre(puntos, linea, curva) {
    for (let i = 1; i < puntos.length - 1; i++) {
      const punto = puntos[i];
      linea(bordeCurva(punto, puntos[i - 1]));
      curva(punto, bordeCurva(punto, puntos[i + 1]));
    }
    if (puntos.length > 1) linea(puntos[puntos.length - 1]);
  }

  function centrolinea(puntos, paso) {
    const linea = [puntos[0]];
    let a = puntos[0];
    recorre(puntos, (b) => {
      if (a[0] !== b[0] || a[1] !== b[1]) linea.push(b);
      a = b;
    }, (control, b) => {
      const error = Math.hypot(a[0] - 2 * control[0] + b[0], a[1] - 2 * control[1] + b[1]);
      const n = Math.max(1, Math.ceil(Math.sqrt(error / paso)));
      for (let i = 1; i <= n; i++) {
        const t = i / n;
        const s = 1 - t;
        linea.push([
          s * s * a[0] + 2 * s * t * control[0] + t * t * b[0],
          s * s * a[1] + 2 * s * t * control[1] + t * t * b[1],
          s * s * a[2] + 2 * s * t * control[2] + t * t * b[2],
        ]);
      }
      a = b;
    });
    return linea;
  }

  function circulo(path, x, y, r) {
    path.moveTo(x + r, y);
    path.arc(x, y, r, 0, Math.PI * 2);
    path.closePath();
  }

  function cinta(ctx, linea, grosor) {
    const path = new Path2D();
    if (linea.length === 1) {
      const [x, y, ancho] = linea[0];
      circulo(path, x, y, grosor * ancho / 256);
      ctx.fill(path);
      return;
    }
    const borde = linea.map(([x, y, ancho], i) => {
      const a = linea[Math.max(i - 1, 0)];
      const b = linea[Math.min(i + 1, linea.length - 1)];
      const angulo = Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI / 2;
      const r = grosor * ancho / 256;
      return { x, y, r, angulo, dx: r * Math.cos(angulo), dy: r * Math.sin(angulo) };
    });
    const primero = borde[0];
    const ultimo = borde[borde.length - 1];
    path.moveTo(primero.x + primero.dx, primero.y + primero.dy);
    for (const p of borde) path.lineTo(p.x + p.dx, p.y + p.dy);
    path.arc(ultimo.x, ultimo.y, ultimo.r, ultimo.angulo, ultimo.angulo - Math.PI, true);
    for (let i = borde.length - 1; i >= 0; i--) {
      const p = borde[i];
      path.lineTo(p.x - p.dx, p.y - p.dy);
    }
    path.arc(primero.x, primero.y, primero.r, primero.angulo - Math.PI, primero.angulo - 2 * Math.PI, true);
    path.closePath();
    ctx.fill(path);
  }

  function pluma(ctx, puntos, grosor) {
    cinta(ctx, centrolinea(puntos, .55), grosor);
  }

  function lineaFija(ctx, puntos, ancho, plana = false) {
    const path = new Path2D();
    if (puntos.length === 1) {
      const [x, y] = puntos[0];
      if (plana) path.rect(x - ancho / 2, y - ancho / 2, ancho, ancho);
      else circulo(path, x, y, ancho / 2);
      ctx.fill(path);
      return;
    }
    path.moveTo(puntos[0][0], puntos[0][1]);
    recorre(puntos, (b) => path.lineTo(b[0], b[1]),
      (a, b) => path.quadraticCurveTo(a[0], a[1], b[0], b[1]));
    ctx.lineWidth = ancho;
    ctx.lineCap = plana ? 'butt' : 'round';
    ctx.lineJoin = 'round';
    ctx.stroke(path);
  }

  function pintaTrazo(ctx, entrada, g, fase, pintor = equipo) {
    const { trazo, puntos, motor, motores } = entrada;
    if (!puntos.length) return;
    const { punta, color, grosor, relleno } = trazo;
    ctx.save();
    if (motor) {
      // (integración IDENTIDAD LIBRE) La TRAMA viva se tantea en una rejilla de vista previa, la mitad de celdas
      // por lado; al soltar, el trazo terminado ya no es vivo y va a su rejilla completa.
      if (motor.vivo && motor.b === 'trama') g = { ...g, c: g.c * 2, clave: g.clave + ':vista' };
      let preparado = motores.get(g.clave);
      if (!preparado) {
        preparado = { ...motor };
        const [x0, y0, x1, y1] = equipo.bboxN(motor);
        if (g.cx + x0 * g.s < 0 || g.cy + y0 * g.s < 0 ||
            g.cx + x1 * g.s > g.W || g.cy + y1 * g.s > g.H) {
          preparado.geometria = { ...g, limites: [-Infinity, -Infinity, Infinity, Infinity] };
        }
        motores.set(g.clave, preparado);
        if (motores.size > 2) motores.delete(motores.keys().next().value);
      }
      ctx.transform(1 / g.k, 0, 0, 1 / g.k, -g.cx / g.k, -g.cy / g.k);
      pintor.pintores[punta](ctx, preparado, pintor.toPx(preparado, g), preparado.geometria || g, fase);
    } else {
      ctx.fillStyle = ctx.strokeStyle = color;
      if (punta === 'borrador') {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.fillStyle = ctx.strokeStyle = '#000';
        lineaFija(ctx, puntos, grosor);
      } else if (relleno && puntos.length >= 3) {
        if (punta === 'marcador') ctx.globalAlpha = .43;
        const path = new Path2D();
        path.moveTo(puntos[0][0], puntos[0][1]);
        recorre(puntos, (b) => path.lineTo(b[0], b[1]),
          (a, b) => path.quadraticCurveTo(a[0], a[1], b[0], b[1]));
        path.closePath();
        ctx.fill(path);
      } else if (punta === 'marcador') {
        ctx.globalAlpha = .43;
        lineaFija(ctx, puntos, grosor, true);
      } else {
        pluma(ctx, puntos, grosor);
      }
    }
    ctx.restore();
  }

  function entradaTrazo(trazo, puntos, vivo = false) {
    let motor;
    if (esTextura(trazo.punta)) {
      const { punta: b, semilla: s, relleno: f, color, grosor } = trazo;
      motor = { b, f, c: equipo.color(color), z: nivel(grosor), s, dx: 0, dy: 0, vivo,
        p: puntos.flatMap(([x, y]) => [x / 1000, y / 1000]) };
      if (equipo.lengthN(motor.p, false) < .012) equipo.marcaToque(motor);
    }
    return { trazo, puntos, motor, motores: motor ? new Map() : null };
  }

  function sumaCaja(caja, entrada) {
    const { trazo, puntos, motor } = entrada;
    if (motor) {
      const b = equipo.bboxN(motor);
      const radio = equipo.reach(motor) * 1000;
      const margen = motor.b === 'trama' ? (motor.f ? 160 : 35 + radio * 3) : 45 + radio * 2;
      for (let i = 0; i < 4; i++) {
        const v = b[i] * 1000 + (i < 2 ? -margen : margen);
        caja[i] = i < 2 ? Math.min(caja[i], v) : Math.max(caja[i], v);
      }
      return;
    }
    for (const [x, y, ancho] of puntos) {
      const r = trazo.grosor * (trazo.punta === 'pluma' ? ancho / 256 : .5);
      caja[0] = Math.min(caja[0], x - r);
      caja[1] = Math.min(caja[1], y - r);
      caja[2] = Math.max(caja[2], x + r);
      caja[3] = Math.max(caja[3], y + r);
    }
  }

  function contenido(lista) {
    let datos = porLista.get(lista);
    if (!datos) {
      const clave = JSON.stringify(lista);
      datos = cache.get(clave);
      if (!datos) {
        datos = {
          entradas: [], caja: [Infinity, Infinity, -Infinity, -Infinity],
          texturas: false, borrador: false, laminas: new Map(), marcos: new Map(),
        };
        for (const trazo of lista) {
          let entrada = porTrazo.get(trazo);
          if (!entrada) {
            const puntos = desempaca(trazo.puntos);
            if (!puntos.length) continue;
            entrada = entradaTrazo(trazo, puntos);
            porTrazo.set(trazo, entrada);
          }
          datos.entradas.push(entrada);
          datos.texturas ||= Boolean(entrada.motor);
          datos.borrador ||= trazo.punta === 'borrador';
          if (trazo.punta !== 'borrador') sumaCaja(datos.caja, entrada);
        }
      }
      cache.delete(clave);
      cache.set(clave, datos);
      if (cache.size > 4) cache.delete(cache.keys().next().value);
      porLista.set(lista, datos);
    }
    return datos;
  }

  function marco(entorno, escala) {
    const k = entorno.u * escala;
    const g = equipo.geoOf(entorno.w * escala, entorno.h * escala);
    g.k = k;
    g.clave = g.W + 'x' + g.H;
    return g;
  }

  function marcoEnCache(datos, entorno, escala) {
    const clave = entorno.w + 'x' + entorno.h + ':' + escala;
    if (!datos.marcos.has(clave)) {
      datos.marcos.set(clave, marco(entorno, escala));
      if (datos.marcos.size > 3) datos.marcos.delete(datos.marcos.keys().next().value);
    }
    return datos.marcos.get(clave);
  }

  function hoja(caja, entorno, escala, superficie) {
    const w = caja[2] - caja[0];
    const h = caja[3] - caja[1];
    if (!Number.isFinite(w) || !Number.isFinite(h)) return null;
    const efectiva = Math.min(escala, 3500 / (entorno.u * Math.max(w + 10, h + 10, 1)));
    const g = marco(entorno, efectiva);
    const k = g.k;
    const ox = Math.floor(caja[0] * k) - 2;
    const oy = Math.floor(caja[1] * k) - 2;
    const ancho = Math.ceil(caja[2] * k) + 2 - ox;
    const alto = Math.ceil(caja[3] * k) + 2 - oy;
    const lienzo = superficie || new OffscreenCanvas(ancho, alto);
    if (lienzo.width !== ancho || lienzo.height !== alto) {
      lienzo.width = ancho;
      lienzo.height = alto;
    }
    const ctx = lienzo.getContext('2d');
    ctx.resetTransform();
    if (superficie) ctx.clearRect(0, 0, ancho, alto);
    ctx.setTransform(k, 0, 0, k, -ox, -oy);
    return { lienzo, ctx, x: ox / k, y: oy / k, w: ancho / k, h: alto / k, g };
  }

  // (integración IDENTIDAD LIBRE) En la vista del editor, preparar trazos de textura en frío (otra medida del lienzo)
  // se reparte entre cuadros: a lo más ~8 ms por cuadro; los que faltan llegan en los siguientes (se pide otro cuadro).
  // Fuera de la vista (salida, CAPAS) se pinta todo, como siempre.
  function pintaEntradas(ctx, entradas, marco, fase, presupuesto = Infinity) {
    const t0 = presupuesto < Infinity ? performance.now() : 0;
    let faltan = false;
    for (const entrada of entradas) {
      if (presupuesto < Infinity && entrada.motor && !entrada.motores.has(marco.clave) && performance.now() - t0 > presupuesto) { faltan = true; continue; }
      pintaTrazo(ctx, entrada, marco, fase);
    }
    if (faltan) Lienzo.api?.repinta?.();
  }
  // (integración IDENTIDAD LIBRE) La TRAMA viva se rehace a 30 por segundo: entre medio se pinta la de antes.
  function entradaViva(vivo) {
    if (vivo.entrada) return vivo.entrada;
    const ahora = performance.now();
    if (vivo.trazo.punta === 'trama' && vivo.previa && ahora - vivo.previaT < 33) { Lienzo.api?.repinta?.(); return vivo.previa; }
    vivo.entrada = vivo.previa = entradaTrazo(vivo.trazo, vivo.puntos, true);
    vivo.previaT = ahora;
    return vivo.entrada;
  }

  function lamina(datos, entorno, escala, fase) {
    const clave = (datos.texturas ? entorno.w + 'x' + entorno.h + ':' + fase.ph : entorno.u) + ':' + escala;
    if (datos.laminas.has(clave)) return datos.laminas.get(clave);
    const animada = datos.texturas && fase.ph !== 0;
    const salida = hoja(datos.caja, entorno, escala, animada ? datos.animada : null);
    if (!salida) return null;
    pintaEntradas(salida.ctx, datos.entradas, salida.g, fase);
    if (animada) datos.animada = salida.lienzo;
    else {
      datos.laminas.set(clave, salida);
      if (datos.laminas.size > 2) datos.laminas.delete(datos.laminas.keys().next().value);
    }
    return salida;
  }

  function coloca(ctx, hoja, x = 0, y = 0) {
    if (hoja) {
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(hoja.lienzo, hoja.x - x, hoja.y - y, hoja.w, hoja.h);
      ctx.restore();
    }
  }

  function faseDe(t) {
    return equipo.clock((t ?? 0) * 2 * flipPinceles.LOOP);
  }

  function dibuja(ctx, capa, t, entorno) {
    const datos = contenido(capa.trazos);
    const vivo = entorno.vista && herramienta?.capa === capa ? herramienta.vivo : null;
    const escala = capa.escala || 1;
    const fase = faseDe(t);
    const [ox, oy] = capa.origen || [0, 0];
    const entrada = vivo && entradaViva(vivo);
    const borra = entrada?.trazo.punta === 'borrador';

    // El halo suma luz sobre la pieza, igual que en CAPAS. Borrador y opacidad requieren aislarla.
    if ((datos.texturas || entrada?.motor) && !datos.borrador && !borra && ctx.globalAlpha === 1) {
      const g = marcoEnCache(datos, entorno, escala);
      ctx.save();
      ctx.translate(-ox, -oy);
      pintaEntradas(ctx, datos.entradas, g, fase, entorno.vista ? 8 : Infinity);
      if (entrada) pintaTrazo(ctx, entrada, g, fase);
      ctx.restore();
      return;
    }

    const base = lamina(datos, entorno, datos.texturas ? escala : 1, fase);
    if (!entrada) {
      coloca(ctx, base, ox, oy);
      return;
    }
    if (borra && !base) return;
    if (!borra && ctx.globalAlpha === 1) {
      coloca(ctx, base, ox, oy);
      ctx.save();
      ctx.translate(-ox, -oy);
      pintaTrazo(ctx, entrada, marcoEnCache(datos, entorno, escala), fase);
      ctx.restore();
      return;
    }

    const limites = datos.caja.slice();
    if (!borra) sumaCaja(limites, entrada);
    const temporal = hoja(limites, entorno, escala, vivo.superficie);
    if (!temporal) return;
    vivo.superficie = temporal.lienzo;
    coloca(temporal.ctx, base);
    pintaTrazo(temporal.ctx, entrada, temporal.g, fase);
    coloca(ctx, temporal, ox, oy);
  }

  function seMueve(capa) {
    return capa.trazos.some((trazo) => esTextura(trazo.punta));
  }

  function toca(capa, x, y, entorno, holgura = 0) {
    const { entradas } = contenido(capa.trazos);
    const [ox, oy] = capa.origen || [0, 0];
    const p = [x + ox, y + oy];
    for (let i = entradas.length - 1; i >= 0; i--) {
      const entrada = entradas[i];
      const { trazo, puntos, motor } = entrada;
      if (motor) {
        const px = p[0] / 1000;
        const py = p[1] / 1000;
        if ((motor.f && equipo.inPoly(px, py, motor.p)) ||
            equipo.distPoly(px, py, motor.p, motor.f) <= equipo.reach(motor) + holgura / 1000) return true;
        continue;
      }
      const muestra = entrada.curva || (entrada.curva = centrolinea(puntos, .9));
      if (trazo.relleno && trazo.punta !== 'borrador' && muestra.length >= 3) {
        entrada.poligono ||= muestra.flatMap(([x, y]) => [x, y]);
        if (equipo.inPoly(p[0], p[1], entrada.poligono)) return true;
      }
      for (let j = 0; j < muestra.length; j++) {
        const a = muestra[Math.max(0, j - 1)];
        const b = muestra[j];
        const [dx, dy, t] = distancia(p, a, b);
        const r = trazo.punta === 'pluma' ? trazo.grosor * (a[2] + t * (b[2] - a[2])) / 256 : trazo.grosor / 2;
        const borrador = trazo.punta === 'borrador';
        const radio = r + (borrador ? 0 : holgura);
        if (dx * dx + dy * dy <= radio * radio) return !borrador;
      }
    }
    return false;
  }

  function caja(capa) {
    const b = contenido(capa.trazos).caja;
    if (!Number.isFinite(b[0])) return { w: 1, h: 1 };
    const [x, y] = capa.origen || [0, 0];
    return { w: 2 * Math.max(x - b[0], b[2] - x), h: 2 * Math.max(y - b[1], b[3] - y) };
  }

  function centra(capa, api) {
    const b = contenido(capa.trazos).caja;
    if (!Number.isFinite(b[0])) return;
    const [x, y] = capa.origen || [0, 0];
    const nuevo = [Math.round((b[0] + b[2]) * 5) / 10, Math.round((b[1] + b[3]) * 5) / 10];
    const { w, h, u } = api.entorno();
    const k = u * (capa.escala || 1);
    const co = Math.cos(capa.giro || 0);
    const si = Math.sin(capa.giro || 0);
    const dx = (nuevo[0] - x) * k;
    const dy = (nuevo[1] - y) * k;
    capa.x += (dx * co - dy * si) / w;
    capa.y += (dx * si + dy * co) / h;
    capa.origen = nuevo;
  }

  function agregaPunto(sesion, p, tiempo, rect) {
    const { api, capa, vivo } = sesion;
    const [ox, oy] = capa.origen || [0, 0];
    const local = api.aLocal(capa, p);
    const x = local.x + ox;
    const y = local.y + oy;
    const ultimo = vivo.puntos[vivo.puntos.length - 1];
    const separacion = ultimo ? Math.hypot(x - ultimo[0], y - ultimo[1]) : 0;
    if (ultimo && separacion < .16) return;
    let ancho = 128;
    if (vivo.trazo.punta === 'pluma') {
      if (p.tipo === 'pen') ancho = 43 + limita(p.presion, 0, 1) * 160;
      else if (p.tipo === 'touch' && ultimo) {
        const k = rect ? Math.min(rect.width, rect.height) / 1000 * (capa.escala || 1) : api.entorno().u;
        const velocidad = separacion * k / Math.max(1, tiempo - vivo.tiempo);
        ancho = 151 - 49 * limita((velocidad - .03) / 1.35, 0, 1);
        ancho = .65 * ultimo[2] + .35 * ancho;
      }
    }
    const muestra = [x, y, Math.round(ancho)];
    vivo.puntos.push(muestra);
    vivo.tiempo = tiempo;
    vivo.entrada = null;
  }

  function terminaTrazo(sesion) {
    const { vivo, capa, api } = sesion;
    if (!vivo) return;
    sesion.vivo = null;
    const trazo = { ...vivo.trazo, puntos: empaca(simplifica(vivo.puntos)) };
    capa.trazos = [...capa.trazos, trazo];
    centra(capa, api);
    api.repinta();
    api.guarda();
  }

  function gestos(sesion) {
    const { api } = sesion;
    return {
      // El módulo descarta punteros extra por id y recibe el final aunque otro siga apoyado.
      dosDedos: true,
      abajo(p, e) {
        const { punta, grosor, color, capa, rellenos } = sesion;
        if (sesion.vivo || !capa || (punta === 'borrador' && !capa.trazos.length)) return;
        if (capa.trazos.length === 0) {
          // El estado que guarda DESHACER debe preceder a la capa provisional.
          // Se vuelve a dar de alta con su mismo id y sin un segundo paso.
          api.quita(capa.id, { sinPaso: true });
          api.paso();
          sesion.capa = api.agrega(capa, { sinPaso: true });
          if (!sesion.capa) return;
        } else {
          api.paso();
        }
        const semilla = (0xace713 ^ Math.imul(capa.trazos.length + 1, 0x9e3779b1)) >>> 0;
        const relleno = punta !== 'borrador' && rellenos[punta];
        sesion.vivo = {
          id: p.id, puntos: [],
          trazo: { punta, grosor, color, semilla, ...(relleno ? { relleno: true } : {}) },
        };
        const rect = e.target?.getBoundingClientRect?.();
        if (rect?.width && rect.height) {
          sesion.uVisible = Math.min(rect.width, rect.height) / 1000;
          sesion.muestraGrosor();
        }
        agregaPunto(sesion, p, e.timeStamp, rect);
        api.repinta();
      },
      mueve(p, e) {
        if (sesion.vivo?.id !== p.id) return;
        const intermedios = e.getCoalescedEvents?.() || [];
        const rect = e.target?.getBoundingClientRect?.();
        if (rect?.width && rect.height && intermedios.length) {
          const { w, h } = api.entorno();
          for (const muestra of intermedios) {
            const x = p.x + (muestra.clientX - e.clientX) / rect.width;
            const y = p.y + (muestra.clientY - e.clientY) / rect.height;
            const presion = muestra.pressure ?? p.presion;
            agregaPunto(sesion, { ...p, x, y, px: x * w, py: y * h, presion }, muestra.timeStamp, rect);
          }
        }
        agregaPunto(sesion, p, e.timeStamp, rect);
        api.repinta();
      },
      arriba(p, e) {
        if (sesion.vivo?.id !== p.id) return;
        agregaPunto(sesion, { ...p, presion: e.pressure || p.presion }, e.timeStamp, e.target?.getBoundingClientRect?.());
        terminaTrazo(sesion);
      },
      cancela(p) {
        if (!p || sesion.vivo?.id === p.id) terminaTrazo(sesion);
      },
    };
  }

  const piel = `
    .pincel-fila { display:flex; align-items:center; height:52px; max-width:100%;
      overflow:auto hidden; scrollbar-width:none; overscroll-behavior-x:contain; box-sizing:border-box;
      color:var(--ink,#f1f0ed); font:650 11px/1 system-ui,sans-serif; white-space:nowrap; }
    .pincel-fila button { display:grid; place-items:center; flex:none; min-width:44px; height:44px;
      min-height:44px; padding:0 3px; border:1px solid transparent; border-radius:8px; font:inherit;
      color:inherit; background:transparent; touch-action:manipulation; cursor:pointer; }
    .pincel-fila button:hover { background:var(--key,#313130); }
    .pincel-fila button[aria-pressed=true] { border-color:currentColor; background:var(--key,#313130); }
    .pincel-puntas { display:flex; flex:1 1 auto; min-width:0; overflow:auto hidden; height:52px;
      align-items:center; touch-action:pan-x; scrollbar-width:none; overscroll-behavior-x:contain; }
    .pincel-puntas button { padding:0 5px; }
    .pincel-punta span { display:grid; justify-items:center; gap:3px; }
    .pincel-punta canvas { display:block; width:40px; height:18px; border-radius:3px; }
    .pincel-fila .pincel-relleno { padding-inline:5px; }
    .pincel-regla { display:grid; grid-template-rows:12px 1fr; align-items:center; justify-items:center;
      flex:0 0 66px; height:44px; position:relative; border-inline:1px solid var(--edge,#494949);
      margin-inline:3px; box-sizing:border-box; text-align:center; padding-top:4px; }
    .pincel-regla input { inset:0; width:100%; height:44px; margin:0; opacity:0; position:absolute;
      cursor:ew-resize; touch-action:none; }
    .pincel-regla:focus-within { outline:1px solid currentColor; outline-offset:-2px; border-radius:8px; }
    .pincel-regla i { width:52px; height:12px; position:absolute; bottom:5px; pointer-events:none;
      background:repeating-linear-gradient(90deg,currentColor 0 1px,transparent 1px 8px) bottom/100% 4px no-repeat;
      opacity:.42; }
    .pincel-punto { position:absolute; top:25px; border-radius:50%; transform:translate(-50%,-50%);
      background:currentColor; pointer-events:none; }
    .pincel-fila button.pincel-muestra i { width:23px; height:23px; border-radius:50%;
      box-shadow:0 0 0 1px var(--edge,#686868); display:block; }
    button.pincel-tono span { display:grid; justify-items:center; gap:4px; }
    button.pincel-tono i { width:11px; height:11px; border-radius:50%; box-shadow:0 0 0 1px var(--edge,#686868); }
    .pincel-libre { min-width:0; flex:1 0 260px; }
    .pincel-fila .pincel-libre > * { display:flex; flex-direction:row; align-items:center;
      gap:4px; padding:0; margin:0; height:44px; }
    .pincel-fila .pincel-libre > * > * { display:flex; flex-direction:row; align-items:center;
      margin:0; padding:0; height:44px; gap:4px; }
    .pincel-libre strong { display:none; }
    .pincel-libre [role=slider] { width:44px; height:44px; flex:0 0 44px; min-height:44px;
      position:relative; overflow:hidden; box-sizing:border-box; }
    .pincel-libre [role=slider] canvas { display:block; width:100%; height:100%; }
    .pincel-libre input { box-sizing:border-box; min-height:44px; height:44px; }
    .pincel-libre input[type=color] { width:44px; flex:0 0 44px; }
    .pincel-libre input:not([type=color]) { width:83px; flex:0 0 83px; }
  `;

  function controles(sesion) {
    const fila = document.createElement('div');
    fila.className = 'pincel-fila';
    fila.setAttribute('aria-label', 'Mandos del pincel');
    const estilo = document.createElement('style');
    estilo.textContent = piel;
    const botones = [];
    const { api } = sesion;
    const muestraEntorno = { w: 100, h: 100, u: .1 };
    const muestraMarco = marco(muestraEntorno, 1);
    const linea = [[-368, 70, 128], [-225, 15, 154], [-98, -67, 168],
      [48, -71, 151], [190, -17, 112], [368, 42, 112]];
    let pista;
    let ultimo = -Infinity;

    function boton(texto, nombre, accion) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = texto;
      b.title = nombre;
      b.setAttribute('aria-label', nombre);
      b.onclick = accion;
      return b;
    }

    function marca(b, texto) {
      const etiqueta = document.createElement('span');
      etiqueta.append(document.createElement('i'), texto);
      b.replaceChildren(etiqueta);
      return etiqueta.firstElementChild;
    }

    function pone(dato, valor) {
      sesion[dato] = valor;
      if (sesion.capa) {
        sesion.capa[dato] = valor;
        if (!sesion.vivo) api.guarda();
      }
    }

    function muestraPunta() {
      for (const b of botones) b.setAttribute('aria-pressed', String(b.dataset.punta === sesion.punta));
    }

    function pintaMuestras(t) {
      for (const b of botones) {
        const canvas = b.querySelector('canvas');
        const ctx = canvas.getContext('2d');
        ctx.resetTransform();
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.setTransform(.1, 0, 0, .1, canvas.width / 2, canvas.height / 2);
        const punta = b.dataset.punta;
        const muestra = { punta, color: sesion.color, grosor: sesion.grosor, semilla: 71643 };
        if (punta === 'borrador') {
          pintaTrazo(ctx, entradaTrazo({ ...muestra, punta: 'marcador', grosor: 103 }, linea), muestraMarco, t);
          const corte = [[-16, -195, 128], [27, 5, 128]];
          pintaTrazo(ctx, entradaTrazo({ ...muestra, grosor: 85 }, corte), muestraMarco, t);
        } else {
          const relleno = sesion.rellenos[punta];
          const puntos = relleno ? [...linea, [130, 97, 128], [-160, 104, 128]] : linea;
          const clave = muestra.color + ':' + muestra.grosor + ':' + relleno;
          if (b.muestra?.clave !== clave) b.muestra = { clave, entrada: entradaTrazo({ ...muestra, relleno }, puntos) };
          pintaTrazo(ctx, b.muestra.entrada, muestraMarco, t, equipoMuestras);
        }
      }
    }

    function animaMuestras(t) {
      if (!fila.isConnected) return;
      if (botones.length && !sesion.vivo && t - ultimo >= 125) {
        pintaMuestras(faseDe(t / 4000));
        ultimo = t;
      }
      requestAnimationFrame(animaMuestras);
    }

    function normal() {
      fila.replaceChildren(estilo);
      botones.length = 0;
      pista = document.createElement('div');
      pista.className = 'pincel-puntas';
      pista.setAttribute('aria-label', 'Puntas');
      pista.addEventListener('wheel', (e) => {
        if (!e.deltaX && e.deltaY && pista.scrollWidth > pista.clientWidth) {
          pista.scrollLeft += e.deltaY;
          e.preventDefault();
        }
      }, { passive: false });
      const relleno = boton('RELLENO', 'RELLENO', () => {
        pone('rellenos', { ...sesion.rellenos, [sesion.punta]: !sesion.rellenos[sesion.punta] });
        muestraRelleno();
      });
      relleno.className = 'pincel-relleno';
      function muestraRelleno() {
        relleno.disabled = sesion.punta === 'borrador';
        relleno.setAttribute('aria-pressed', String(!relleno.disabled && Boolean(sesion.rellenos[sesion.punta])));
        pintaMuestras(faseDe(null));
      }
      for (const [punta, corta, nombre] of PUNTAS) {
        const b = boton(corta, nombre, () => {
          pone('punta', punta);
          muestraPunta();
          muestraRelleno();
          muestraGrosor();
        });
        b.className = 'pincel-punta';
        b.dataset.punta = punta;
        const etiqueta = document.createElement('span');
        const canvas = document.createElement('canvas');
        canvas.width = 90;
        canvas.height = 40;
        canvas.setAttribute('aria-hidden', 'true');
        etiqueta.append(canvas, corta);
        b.replaceChildren(etiqueta);
        botones.push(b);
        pista.append(b);
      }
      muestraPunta();
      const regla = document.createElement('label');
      regla.className = 'pincel-regla';
      const valor = document.createElement('input');
      valor.type = 'range';
      valor.min = '1';
      valor.max = '10';
      valor.value = nivel(sesion.grosor);
      valor.setAttribute('aria-label', 'Grosor');
      const punto = document.createElement('span');
      punto.className = 'pincel-punto';
      const ticks = document.createElement('i');
      function muestraGrosor() {
        const u = sesion.uVisible || api.entorno().u / Math.min(2, devicePixelRatio || 1);
        const z = nivel(sesion.grosor);
        const ancho = esTextura(sesion.punta)
          ? equipo.reach({ b: sesion.punta, z }) * 2000
          : sesion.grosor;
        const d = ancho * u * (sesion.capa?.escala || 1);
        punto.style.width = punto.style.height = d + 'px';
        punto.style.left = 7 + (z - 1) * 50 / 9 + 'px';
        regla.title = 'GROSOR · ' + z;
      }
      sesion.muestraGrosor = muestraGrosor;
      valor.oninput = () => {
        pone('grosor', Number(valor.value) * 6);
        muestraGrosor();
        pintaMuestras(faseDe(null));
      };
      regla.append('GROSOR', ticks, punto, valor);
      const color = boton('COLOR', 'Paleta de la pieza', () => paleta());
      color.className = 'pincel-tono';
      marca(color, 'COLOR').style.background = sesion.color;
      fila.append(pista, regla, relleno, color);
      muestraGrosor();
      muestraRelleno();
      requestAnimationFrame(() => {
        const elegida = botones.find((b) => b.dataset.punta === sesion.punta);
        if (elegida && pista.contains(elegida) && elegida.offsetLeft >= pista.clientWidth) {
          pista.scrollLeft = elegida.offsetLeft - botones[0].offsetLeft;
        }
      });
    }

    function paleta() {
      botones.length = 0;
      const atras = boton('‹', 'Volver a pincel', normal);
      const libre = boton('LIBRE', 'Selector de color libre', selector);
      fila.replaceChildren(estilo, atras);
      for (const [i, hex] of api.entorno().paleta.entries()) {
        const b = boton('', 'Muestra ' + (i + 1) + ' · ' + hex, () => {
          pone('color', hex);
          normal();
        });
        b.className = 'pincel-muestra';
        b.setAttribute('aria-pressed', String(hex === sesion.color));
        const muestra = document.createElement('i');
        muestra.style.background = hex;
        b.append(muestra);
        fila.append(b);
      }
      fila.append(libre);
    }

    function selector() {
      const atras = boton('‹', 'Volver a la paleta', paleta);
      const host = document.createElement('div');
      host.className = 'pincel-libre';
      const sel = api.selectorColor({
        color: sesion.color,
        nombre: 'COLOR',
        alCambiar(hex) {
          sesion.color = hex;
          if (sesion.capa) sesion.capa.color = hex;
        },
        alSoltar() {
          if (sesion.capa && !sesion.vivo) api.guarda();
        },
      });
      host.append(sel.caja);
      fila.replaceChildren(estilo, atras, host);
    }

    normal();
    requestAnimationFrame(animaMuestras);
    return fila;
  }

  function crea(opts, entorno) {
    return {
      trazos: [], grosor: opts.grosor ?? 18, punta: opts.punta || 'pluma',
      color: opts.color || tinta(entorno), rellenos: { trama: true, ...opts.rellenos },
    };
  }

  function alTecla(api) {
    const elegida = api.elegida();
    const editable = elegida?.tipo === 'trazo' && !elegida.candado && !elegida.oculta;
    const capa = editable ? elegida : api.agrega(Lienzo.crea('trazo'), { sinPaso: true });
    if (!capa) return;
    herramienta = {
      api, capa, punta: PUNTAS.some(([punta]) => punta === capa.punta) ? capa.punta : 'pluma',
      color: capa.color || tinta(api.entorno()), grosor: capa.grosor ?? 18,
      rellenos: { trama: true, ...capa.rellenos },
    };
    api.tomaGestos(gestos(herramienta));
    api.panel(controles(herramienta));
  }

  function alSalir() {
    if (!herramienta) return;
    const sesion = herramienta;
    terminaTrazo(sesion);
    herramienta = null;
    if (!sesion.capa.trazos.length) sesion.api.quita(sesion.capa.id, { sinPaso: true });
  }

  return { nombre: 'TRAZO', tecla: 'PINCEL', crea, dibuja, caja, toca, seMueve, alTecla, alSalir };
})());
