// FLIP · MOVIMIENTO. Reloj de bucle y exportación independiente para ESTUDIO.
(function () {
  'use strict';

  const codifica = new TextEncoder();
  const TAU = 2 * Math.PI;
  const limita = (n, min, max) => Math.max(min, Math.min(max, n));
  const ciclo = t => t - Math.floor(t);
  const finito = (n, def) => Number.isFinite(n) ? n : def;
  function suave(t) {
    const x = limita(t, 0, 1);
    return x * x * (3 - 2 * x);
  }
  function salto(t) {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    const previo = .17;
    if (t < previo) return -.12 * suave(t / previo);
    const u = (t - previo) / (1 - previo);
    const pulso = 11.4 * u;
    const residuo = Math.exp(-6.5 * u) * (Math.cos(pulso) + (6.5 / 11.4) * Math.sin(pulso));
    // En el último tramo la cola del resorte llega al reposo con velocidad cero.
    return 1 - 1.12 * residuo * (1 - suave((u - .76) / .24));
  }
  function ruido(n) {
    let x = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
    x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
    return ((x ^ (x >>> 16)) >>> 0) / 0x80000000 - 1;
  }

  const cantidad = { id: 'cantidad', nombre: 'CANTIDAD', min: 0, max: 1, def: 0.65, paso: 0.01 };
  const ritmo = { id: 'ritmo', nombre: 'RITMO', min: 1, max: 3, def: 1, paso: 1 };
  const catalogo = [
    { id: 'flotar', nombre: 'FLOTAR', mandos: [cantidad, ritmo] },
    { id: 'deslizar', nombre: 'DESLIZAR', mandos: [ritmo] },
    { id: 'latir', nombre: 'LATIR', mandos: [cantidad, ritmo] },
    { id: 'rebotar', nombre: 'REBOTAR', mandos: [cantidad, ritmo] },
    { id: 'entrar', nombre: 'ENTRAR', mandos: [cantidad, ritmo] },
    { id: 'temblar', nombre: 'TEMBLAR', mandos: [cantidad, ritmo] },
    { id: 'crecer', nombre: 'CRECER', mandos: [ritmo] },
    { id: 'efecto', nombre: 'EFECTO', mandos: [ritmo] },
    { id: 'ola', nombre: 'OLA', mandos: [cantidad, ritmo] },
    { id: 'respirar', nombre: 'RESPIRAR', mandos: [cantidad, ritmo] },
    { id: 'rastro', nombre: 'RASTRO', mandos: [cantidad, ritmo] },
    { id: 'barrido', nombre: 'BARRIDO', mandos: [ritmo] },
  ];
  function lista() {
    return catalogo.map(({ id, nombre, mandos }) => ({ id, nombre, mandos: mandos.map(mando => ({ ...mando })) }));
  }

  // dx/dy son proporciones de la caja de movimiento, giro está en radianes.
  // DESLIZAR ocupa una vuelta de ancho: se recorta la caja y se pinta también a dx - 1.
  // CRECER recorta el recorrido del trazo. EFECTO entrega t como último argumento del efecto.
  // ejes contiene variaciones, no valores absolutos. Cada máscara usa distancias de 0 a 1.
  function uno(id, ajustes, t, indice) {
    const a = limita(finito(ajustes?.cantidad, cantidad.def), cantidad.min, cantidad.max);
    const vueltas = Math.round(limita(finito(ajustes?.ritmo, ritmo.def), ritmo.min, ritmo.max));
    const capa = Math.trunc(finito(indice, 0));
    const reloj = ciclo(finito(t, 0)) * vueltas;
    const p = ciclo(reloj + capa * 0.137);
    const fase = p * TAU;
    const e = { dx: 0, dy: 0, escala: 1, giro: 0, opacidad: 1, recorte: 1,
      ajustesEfecto: null, ejes: {}, mascaras: [], ecos: [], envolverX: false };
    switch (id) {
      case 'flotar':
        e.dx = 0.024 * a * Math.sin(fase + Math.PI / 3);
        e.dy = 0.12 * a * Math.sin(fase);
        e.giro = 0.14 * a * Math.sin(fase + Math.PI / 5);
        break;
      case 'deslizar':
        e.dx = p;
        e.envolverX = true;
        break;
      case 'latir':
        e.escala = 1 + a * 0.22 * ((1 - Math.cos(fase)) / 2);
        break;
      case 'rebotar': {
        const medio = p * 2;
        const viaje = salto((ciclo(medio) - 0.625) / 0.375);
        e.dy = 0.24 * a * (medio < 1 ? viaje - 0.5 : 0.5 - viaje);
        break;
      }
      case 'entrar': {
        const comun = ciclo(reloj);
        const atraso = .39 * (1 - Math.exp(-.15 * Math.max(0, capa)));
        const q = comun - atraso;
        const entrada = suave((q - 0.018) / 0.105);
        const salida = suave((comun - .75) / .105);
        e.opacidad = entrada * (1 - salida);
        e.dy = a * (0.16 * (1 - salto((q - .03) / .29)) - 0.08 * salto((comun - .72) / .18));
        // Entre el último cuadro visible y el primero vacío el reinicio de posición es invisible.
        if (!e.opacidad) e.dy = 0;
        break;
      }
      case 'temblar': {
        const pulso = (centro, radio) => suave(1 - Math.abs(p - centro) / radio);
        const fuerza = a * (pulso(0.215, 0.080) + 0.64 * pulso(0.695, 0.065));
        if (!fuerza) break;
        const golpe = Math.floor(p * 91) + Math.imul(capa, 241);
        e.dx = 0.045 * fuerza * ruido(golpe);
        e.dy = 0.019 * fuerza * ruido(golpe + 43);
        e.giro = 0.11 * fuerza * ruido(golpe + 89);
        break;
      }
      case 'crecer':
        e.recorte = limita(p / 0.59, 0, 1);
        e.opacidad = 1 - suave((p - 0.66) / 0.25);
        if (!e.opacidad) e.recorte = 0;
        break;
      case 'efecto':
        e.ajustesEfecto = { t: p };
        break;
      case 'ola': {
        const eje = ajustes?.eje === 'ancho' ? 'ancho' : 'peso';
        e.ejes[eje] = a * Math.cos(TAU * (reloj - capa * .168));
        break;
      }
      case 'respirar': {
        const q = ciclo(reloj);
        const aire = suave(q / .76) * (1 - suave((q - .79) / .20));
        e.ejes.peso = a * (2 * aire - 1);
        break;
      }
      case 'barrido': {
        const forma = ['recta', 'diagonal', 'circular'].includes(ajustes?.forma) ? ajustes.forma : 'diagonal';
        const desde = suave((p - .51) / .34);
        const hasta = suave((p - .02) / .34);
        e.mascaras.push({ forma, desde, hasta });
        break;
      }
    }
    return e;
  }

  function suma(movimientos, t, indice) {
    const salida = uno('', null, t, indice);
    for (const { id, ajustes } of movimientos) {
      const e = uno(id, ajustes, t, indice);
      salida.dx += e.dx;
      salida.dy += e.dy;
      salida.giro += e.giro;
      salida.escala *= e.escala;
      salida.opacidad *= e.opacidad;
      salida.recorte *= e.recorte;
      salida.ajustesEfecto = e.ajustesEfecto || salida.ajustesEfecto;
      salida.envolverX ||= e.envolverX;
      salida.mascaras.push(...e.mascaras);
      for (const [eje, valor] of Object.entries(e.ejes)) salida.ejes[eje] = (salida.ejes[eje] || 0) + valor;
    }
    for (const eje of Object.keys(salida.ejes)) salida.ejes[eje] = limita(salida.ejes[eje], -1, 1);
    if (salida.envolverX) salida.dx = ciclo(salida.dx);
    return salida;
  }

  // Acepta también ['flotar', { id: 'ola', ajustes: { eje: 'ancho' } }, 'rastro'].
  // ecos contiene estados listos para pintar del más viejo al más reciente, sin ecos anidados.
  function estado(id, ajustes, t = 0, indice = 0) {
    const tiempoBase = ciclo(finito(t, 0));
    if (!Array.isArray(id) && id !== 'rastro') return uno(id, ajustes, tiempoBase, indice);
    const movimientos = (Array.isArray(id) ? id : [id]).map(mov =>
      typeof mov === 'string' ? { id: mov, ajustes } : { id: mov?.id, ajustes: { ...ajustes, ...mov?.ajustes } });
    const base = movimientos.filter(mov => mov.id !== 'rastro');
    const salida = suma(base, tiempoBase, indice);
    const eco = movimientos.find(mov => mov.id === 'rastro');
    if (!eco) return salida;
    const cantidadEco = limita(finito(eco.ajustes?.cantidad, cantidad.def), 0, 1);
    const ritmoEco = Math.round(limita(finito(eco.ajustes?.ritmo, 1), 1, 3));
    const intensidad = Math.min(.55, .45 * (cantidadEco / cantidad.def));
    for (let i = 5; i >= 1 && cantidadEco > 0; i--) {
      const tEco = ciclo(tiempoBase - i * (.019 + .037 * cantidadEco) / ritmoEco);
      const copia = suma(base, tEco, indice);
      copia.opacidad *= intensidad * .42 ** (i - 1);
      salida.ecos.push({ ...copia, t: tEco });
    }
    return salida;
  }

  // El GIF89a y el LZW de ancho variable siguen el núcleo de gif.js (PÍXEL).
  // Aquí cada cuadro conserva su propio retardo y alimenta el LZW sin copiar el rectángulo.
  function abreGif(ancho, alto, paleta, conAlfa) {
    const partes = [];
    let bloque = new Uint8Array(65536), usados = 0;
    function byte(valor) {
      if (usados === bloque.length) {
        partes.push(bloque);
        bloque = new Uint8Array(65536);
        usados = 0;
      }
      bloque[usados++] = valor;
    }
    const palabra = valor => { byte(valor); byte(valor >> 8); };
    const escribe = datos => { for (const valor of datos) byte(valor); };
    const ascii = texto => escribe(codifica.encode(texto));
    const transparente = paleta.length;
    const bitsTabla = Math.ceil(Math.log2(Math.max(2, transparente + 1)));
    const minBits = Math.max(2, bitsTabla);
    ascii('GIF89a');
    palabra(ancho); palabra(alto);
    escribe([0xf0 | (bitsTabla - 1), conAlfa ? transparente : 0, 0]);
    for (const color of paleta) escribe(color);
    for (let i = paleta.length; i < 2 ** bitsTabla; i++) escribe([0, 0, 0]);
    escribe([0x21, 0xff, 11]); ascii('NETSCAPE2.0'); escribe([3, 1, 0, 0, 0]);

    // Diccionario disperso, acotado a 4096 códigos por generación.
    const claves = new Int32Array(8192);
    const codigos = new Uint16Array(claves.length);
    const sellos = new Uint32Array(claves.length);
    let generacion = 0;
    const salida = new Uint8Array(255);
    let anterior = null;

    function cuadro(actual, demora) {
      let izquierda = 0, arriba = 0, derecha = ancho - 1, abajo = alto - 1;
      if (anterior || conAlfa) {
        izquierda = ancho; arriba = alto; derecha = -1; abajo = -1;
        for (let y = 0, p = 0; y < alto; y++) {
          for (let x = 0; x < ancho; x++, p++) {
            if (actual[p] === (anterior ? anterior[p] : transparente)) continue;
            if (x < izquierda) izquierda = x;
            if (x > derecha) derecha = x;
            if (y < arriba) arriba = y;
            abajo = y;
          }
        }
        if (derecha < 0) izquierda = arriba = derecha = abajo = 0;
      }
      // En la pegatina, restaurar el rectángulo al fondo transparente borra la silueta anterior.
      escribe([0x21, 0xf9, 4, conAlfa ? 9 : anterior ? 5 : 4]);
      palabra(demora); byte(conAlfa || anterior ? transparente : 0); byte(0);
      byte(0x2c); palabra(izquierda); palabra(arriba);
      palabra(derecha - izquierda + 1); palabra(abajo - arriba + 1); byte(0);
      byte(minBits);
      const limpiar = 1 << minBits, fin = limpiar + 1;
      let anchoCodigo = minBits + 1, siguiente = fin + 1;
      let acumulado = 0, pendientes = 0, nSalida = 0;
      function emiteByte(valor) {
        salida[nSalida++] = valor;
        if (nSalida === 255) {
          byte(255); escribe(salida);
          nSalida = 0;
        }
      }
      function emite(valor) {
        acumulado |= valor << pendientes;
        pendientes += anchoCodigo;
        while (pendientes >= 8) {
          emiteByte(acumulado & 255);
          acumulado >>>= 8;
          pendientes -= 8;
        }
      }
      generacion++;
      emite(limpiar);
      let prefijo = -1;
      for (let y = arriba; y <= abajo; y++) {
        for (let p = y * ancho + izquierda, ultimo = y * ancho + derecha; p <= ultimo; p++) {
          const valor = anterior?.[p] === actual[p] ? transparente : actual[p];
          if (prefijo < 0) { prefijo = valor; continue; }
          const clave = (prefijo << 8) | valor;
          let casilla = (Math.imul(clave, 0x9e3779b1) >>> 19);
          while (sellos[casilla] === generacion && claves[casilla] !== clave) casilla = (casilla + 1) & 8191;
          if (sellos[casilla] === generacion) { prefijo = codigos[casilla]; continue; }
          emite(prefijo);
          if (siguiente < 4096) {
            sellos[casilla] = generacion; claves[casilla] = clave; codigos[casilla] = siguiente;
            if (siguiente === (1 << anchoCodigo) && anchoCodigo < 12) anchoCodigo++;
            siguiente++;
          } else {
            emite(limpiar);
            generacion++;
            anchoCodigo = minBits + 1; siguiente = fin + 1;
          }
          prefijo = valor;
        }
      }
      emite(prefijo);
      // El lector añade una entrada al leer el último prefijo, antes de leer el terminador.
      if (siguiente === (1 << anchoCodigo) && anchoCodigo < 12) anchoCodigo++;
      emite(fin);
      if (pendientes) emiteByte(acumulado & 255);
      if (nSalida) { byte(nSalida); escribe(salida.subarray(0, nSalida)); }
      byte(0);
      if (!conAlfa) anterior = actual;
    }
    return {
      cuadro,
      fin() {
        byte(0x3b);
        return new Blob([...partes, bloque.subarray(0, usados)], { type: 'image/gif' });
      },
    };
  }

  const claveColor = (r, g, b) => ((r & 248) << 8) | ((g & 252) << 3) | (b >> 3);

  const CORTE_ALFA = 128;

  function midePaleta(conAlfa) {
    const bins = new Map(), exactos = new Map();
    return {
      agrega(pixeles) {
        for (let i = 0; i < pixeles.length; i += 4) {
          if (conAlfa && pixeles[i + 3] < CORTE_ALFA) continue;
          const r = pixeles[i], g = pixeles[i + 1], b = pixeles[i + 2], clave = claveColor(r, g, b);
          if (exactos.size <= 255) exactos.set((r << 16) | (g << 8) | b, [r, g, b]);
          let bin = bins.get(clave);
          if (!bin) { bin = [0, 0, 0, 0]; bins.set(clave, bin); }
          bin[0] += r; bin[1] += g; bin[2] += b; bin[3]++;
        }
      },
      colores() {
        if (!exactos.size) return [[255, 255, 255]];
        if (exactos.size <= 255) return [...exactos.values()];
        const muestras = [...bins.values()].map(([r, g, b, n]) => [r / n, g / n, b / n, n]);
        const cajas = [];
        function caja(puntos) {
          const min = [255, 255, 255], max = [0, 0, 0], suma = [0, 0, 0];
          let peso = 0;
          for (const punto of puntos) {
            peso += punto[3];
            for (let c = 0; c < 3; c++) {
              min[c] = Math.min(min[c], punto[c]); max[c] = Math.max(max[c], punto[c]);
              suma[c] += punto[c] * punto[3];
            }
          }
          const rangos = max.map((valor, c) => (valor - min[c]) * [1, 1.25, 0.8][c]);
          const eje = rangos.indexOf(Math.max(...rangos));
          return { puntos, eje, peso, prioridad: rangos[eje] ** 2 * Math.sqrt(peso),
            color: suma.map(valor => Math.round(valor / peso)) };
        }
        cajas.push(caja(muestras));
        while (cajas.length < 255) {
          let mayor = -1;
          for (let i = 0; i < cajas.length; i++) {
            if (cajas[i].puntos.length > 1 && (mayor < 0 || cajas[i].prioridad > cajas[mayor].prioridad)) mayor = i;
          }
          if (mayor < 0) break;
          const { puntos, eje, peso } = cajas[mayor];
          puntos.sort((a, b) => a[eje] - b[eje]);
          let mitad = 1, suma = puntos[0][3];
          while (mitad < puntos.length - 1 && suma < peso / 2) suma += puntos[mitad++][3];
          cajas.splice(mayor, 1, caja(puntos.slice(0, mitad)), caja(puntos.slice(mitad)));
        }
        return cajas.map(({ color }) => color);
      },
    };
  }

  function cuantizaCon(paleta, conAlfa) {
    const mapa = new Uint16Array(64 ** 3);
    const rojo = Uint8Array.from(paleta, color => color[0]);
    const verde = Uint8Array.from(paleta, color => color[1]);
    const azul = Uint8Array.from(paleta, color => color[2]);
    const luz = paleta.map(([r, g, b]) => 2 * r + 4 * g + b);
    const matriz = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

    function cercano(r, g, b) {
      const clave = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);
      if (mapa[clave]) return mapa[clave] - 1;
      const cr = (clave >> 12) * 4 + 1.5;
      const cg = ((clave >> 6) & 63) * 4 + 1.5;
      const cb = (clave & 63) * 4 + 1.5;
      let mejor = 0, error = Infinity;
      for (let i = 0; i < paleta.length; i++) {
        const dr = cr - rojo[i], dg = cg - verde[i], db = cb - azul[i];
        const d = dr * dr * 2 + dg * dg * 4 + db * db;
        if (d < error) { mejor = i; error = d; }
      }
      mapa[clave] = mejor + 1;
      return mejor;
    }

    const claves = new Uint32Array(1 << 19);
    const mezclas = new Uint8Array(claves.length * 16);
    const mezcla = new Uint8Array(16);
    // Para cada RGB se construye una mezcla de tintas en la paleta global. Bayer decide
    // qué tinta va en cada posición. RGB y coordenadas iguales dan el mismo índice
    // aunque se muevan los vecinos. El error de la mezcla no pasa a otros píxeles.
    function ordena(r, g, b, posicion, clave) {
      let er = 0, eg = 0, eb = 0;
      const inicial = cercano(r, g, b);
      if (r === rojo[inicial] && g === verde[inicial] && b === azul[inicial]) {
        mezclas.fill(inicial, posicion, posicion + 16);
      } else {
        for (let s = 0; s < mezcla.length; s++) {
          const indice = cercano(limita(r + er * .86, 0, 255), limita(g + eg * .86, 0, 255), limita(b + eb * .86, 0, 255));
          mezcla[s] = indice;
          er = limita(er + r - rojo[indice], -38, 38);
          eg = limita(eg + g - verde[indice], -38, 38);
          eb = limita(eb + b - azul[indice], -38, 38);
        }
        mezcla.sort((a, b) => luz[a] - luz[b] || a - b);
        mezclas.set(mezcla, posicion);
      }
      claves[posicion / 16] = clave;
    }

    return function cuantiza(datos, indices, ancho) {
      for (let p = 0, j = 0; p < indices.length;) {
        const banda = (((p / ancho) | 0) & 3) * 4;
        for (let x = 0; x < ancho; x++, p++, j += 4) {
          if (conAlfa && datos[j + 3] < CORTE_ALFA) { indices[p] = paleta.length; continue; }
          const r = datos[j], g = datos[j + 1], b = datos[j + 2];
          const clave = ((r << 16) | (g << 8) | b) + 1;
          const origen = Math.imul(clave, 0x9e3779b1) >>> 13;
          let ranura = origen;
          // Conserva mezclas de colores cercanos aun con mucho detalle fotográfico.
          for (let distancia = 0; distancia < 3 && claves[ranura] && claves[ranura] !== clave; distancia++) {
            ranura = (ranura + 1) & (claves.length - 1);
          }
          if (claves[ranura] && claves[ranura] !== clave) ranura = origen;
          const posicion = ranura * 16;
          if (claves[ranura] !== clave) ordena(r, g, b, posicion, clave);
          indices[p] = mezclas[posicion + matriz[banda + (x & 3)]];
        }
      }
    };
  }

  async function gif(trabajo) {
    const { ancho, alto, cfg, canvas, ctx, pinta, cede, progreso } = trabajo;
    const conAlfa = cfg.transparente;
    const fuente = midePaleta(conAlfa);
    const escalaMuestra = Math.min(1, 176 / Math.max(ancho, alto));
    const muestra = lienzo(Math.max(1, Math.round(ancho * escalaMuestra)), Math.max(1, Math.round(alto * escalaMuestra)), conAlfa, true);
    muestra.ctx.imageSmoothingEnabled = false;
    const nMuestras = Math.min(cfg.cuadros, 12);
    try {
      for (let i = 0; i < nMuestras; i++) {
        await pinta(Math.floor(i * cfg.cuadros / nMuestras));
        if (conAlfa) muestra.ctx.clearRect(0, 0, muestra.canvas.width, muestra.canvas.height);
        muestra.ctx.drawImage(canvas, 0, 0, muestra.canvas.width, muestra.canvas.height);
        fuente.agrega(muestra.ctx.getImageData(0, 0, muestra.canvas.width, muestra.canvas.height).data);
        progreso(0.12 * (i + 1) / nMuestras);
        await cede();
      }
    } finally { suelta(muestra.canvas); }

    const paleta = fuente.colores();
    const cuantiza = cuantizaCon(paleta, conAlfa);
    const archivo = abreGif(ancho, alto, paleta, conAlfa);
    const indices = Array.from({ length: conAlfa ? 1 : 2 }, () => new Uint8Array(ancho * alto));
    const centesimas = Math.round(cfg.micros / 10000);
    for (let i = 0; i < cfg.cuadros; i++) {
      await pinta(i);
      cuantiza(ctx.getImageData(0, 0, ancho, alto).data, indices[i % indices.length], ancho);
      const demora = Math.round(centesimas * (i + 1) / cfg.cuadros) - Math.round(centesimas * i / cfg.cuadros);
      archivo.cuadro(indices[i % indices.length], demora);
      progreso(0.12 + 0.87 * (i + 1) / cfg.cuadros);
      await cede();
    }
    return archivo.fin();
  }
  function numeros(ancho, valores) {
    const bytes = new Uint8Array(ancho * valores.length);
    const vista = new DataView(bytes.buffer);
    valores.forEach((valor, i) => {
      if (ancho === 2) vista.setUint16(i * ancho, valor);
      else vista.setUint32(i * ancho, valor);
    });
    return bytes;
  }
  const u16 = (...valores) => numeros(2, valores);
  const u32 = (...valores) => numeros(4, valores);
  const octetos = (...valores) => Uint8Array.of(...valores);
  function junta(partes) {
    const todo = new Uint8Array(partes.reduce((suma, parte) => suma + parte.length, 0));
    let inicio = 0;
    for (const parte of partes) {
      todo.set(parte, inicio);
      inicio += parte.length;
    }
    return todo;
  }

  function cajaMp4(tipo, ...partes) {
    const largo = partes.reduce((suma, parte) => suma + parte.length, 8);
    return junta([u32(largo), codifica.encode(tipo), ...partes]);
  }
  const cajaCompleta = (tipo, flags, ...partes) => cajaMp4(tipo, u32(flags), ...partes);
  const matrizMp4 = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

  function rachas(valores) {
    const pares = [];
    for (const valor of valores) {
      const ultimo = pares.length - 1;
      if (ultimo >= 0 && pares[ultimo] === valor) pares[ultimo - 1]++;
      else pares.push(1, valor);
    }
    return u32(pares.length / 2, ...pares);
  }

  function escribeMp4(cfg, muestras, descripcion) {
    const { ancho, alto, micros } = cfg;
    const entrada = descripcion.entrada || cajaMp4('avc1',
      new Uint8Array(6), u16(1), new Uint8Array(16), u16(ancho, alto), u32(0x480000, 0x480000, 0),
      u16(1), new Uint8Array(32), u16(24, 0xffff), cajaMp4('avcC', descripcion.avc));
    const ftyp = cajaMp4('ftyp', codifica.encode('isom'), u32(0x200), codifica.encode('isomiso2avc1mp41'));
    const mvhd = cajaCompleta('mvhd', 0, u32(0, 0, 1000000, micros, 0x10000), u16(0x100, 0),
      u32(0, 0), matrizMp4, new Uint8Array(24), u32(2));
    const tkhd = cajaCompleta('tkhd', 7, u32(0, 0, 1, 0, micros, 0, 0), u16(0, 0, 0, 0),
      matrizMp4, u32(ancho * 65536, alto * 65536));
    const mdhd = cajaCompleta('mdhd', 0, u32(0, 0, 1000000, micros), u16(0x55c4, 0));
    const hdlr = cajaCompleta('hdlr', 0, u32(0), codifica.encode('vide'), u32(0, 0, 0), codifica.encode('Video\0'));
    const dinf = cajaMp4('dinf', cajaCompleta('dref', 0, u32(1), cajaCompleta('url ', 1)));
    const sizes = muestras.map(muestra => muestra.datos.length);
    const duraciones = muestras.map((_, i) => tiempo(cfg, i + 1, muestras.length) - tiempo(cfg, i, muestras.length));
    const claves = muestras.flatMap(({ clave }, i) => clave ? [i + 1] : []);
    const composicion = muestras.map(({ cts }) => cts || 0);
    const ctts = composicion.some(Boolean) ? [cajaCompleta('ctts', 0x01000000, rachas(composicion))] : [];
    function pelicula(offset) {
      const stbl = cajaMp4('stbl',
        cajaCompleta('stsd', 0, u32(1), entrada),
        cajaCompleta('stts', 0, rachas(duraciones)), ...ctts,
        cajaCompleta('stss', 0, u32(claves.length, ...claves)),
        cajaCompleta('stsc', 0, u32(1, 1, muestras.length, 1)),
        cajaCompleta('stsz', 0, u32(0, muestras.length, ...sizes)),
        cajaCompleta('stco', 0, u32(1, offset)));
      const minf = cajaMp4('minf', cajaCompleta('vmhd', 1, new Uint8Array(8)), dinf, stbl);
      return cajaMp4('moov', mvhd, cajaMp4('trak', tkhd, cajaMp4('mdia', mdhd, hdlr, minf)));
    }
    const moov = pelicula(ftyp.length + pelicula(0).length + 8);
    const mdat = junta([u32(8 + sizes.reduce((total, n) => total + n, 0)), codifica.encode('mdat')]);
    return new Blob([ftyp, moov, mdat, ...muestras.map(muestra => muestra.datos)], { type: 'video/mp4' });
  }

  function enteroEbml(valor, largo = 1) {
    while (valor >= 256 ** largo) largo++;
    const bytes = new Uint8Array(largo);
    for (let i = largo - 1; i >= 0; i--) {
      bytes[i] = valor % 256;
      valor = Math.floor(valor / 256);
    }
    return bytes;
  }
  function cabeceraEbml(id, size) {
    let largo = 1;
    while (size >= 2 ** (7 * largo) - 1) largo++;
    return junta([enteroEbml(id), enteroEbml(size + 2 ** (7 * largo), largo)]);
  }
  function elementoEbml(id, ...partes) {
    const size = partes.reduce((total, parte) => total + parte.length, 0);
    return junta([cabeceraEbml(id, size), ...partes]);
  }
  const entero = (id, valor) => elementoEbml(id, enteroEbml(valor));
  const cadena = (id, valor) => elementoEbml(id, codifica.encode(valor));

  function escribeWebm(cfg, muestras, codec) {
    const encabezado = elementoEbml(0x1a45dfa3,
      entero(0x4286, 1), entero(0x42f7, 1), entero(0x42f2, 4), entero(0x42f3, 8),
      cadena(0x4282, 'webm'), entero(0x4287, 2), entero(0x4285, 2));
    const duracion = new Uint8Array(8);
    new DataView(duracion.buffer).setFloat64(0, cfg.micros / 1000);
    const info = elementoEbml(0x1549a966, entero(0x2ad7b1, 1000000), elementoEbml(0x4489, duracion),
      cadena(0x4d80, 'FLIP'), cadena(0x5741, 'FLIP'));
    const pistas = elementoEbml(0x1654ae6b, elementoEbml(0xae,
      entero(0xd7, 1), entero(0x73c5, 1), entero(0x83, 1), entero(0x9c, 0),
      cadena(0x86, codec), entero(0x23e383, Math.round(cfg.micros * 1000 / muestras.length)),
      elementoEbml(0xe0, entero(0xb0, cfg.ancho), entero(0xba, cfg.alto))));
    const cuadros = [entero(0xe7, 0)];
    for (let i = 0; i < muestras.length; i++) {
      const { datos, clave } = muestras[i];
      const ms = Math.round(tiempo(cfg, i, muestras.length) / 1000);
      cuadros.push(cabeceraEbml(0xa3, datos.length + 4), octetos(0x81, ms >> 8, ms, clave ? 0x80 : 0), datos);
    }
    const tamCluster = cuadros.reduce((total, parte) => total + parte.length, 0);
    const cluster = cabeceraEbml(0x1f43b675, tamCluster);
    const segmento = cabeceraEbml(0x18538067, info.length + pistas.length + cluster.length + tamCluster);
    return new Blob([encabezado, segmento, info, pistas, cluster, ...cuadros], { type: 'video/webm' });
  }

  async function videoEncoder(trabajo) {
    const { cfg, canvas, pinta, progreso, cede, verifica, signal } = trabajo;
    if (typeof VideoEncoder !== 'function' || typeof VideoFrame !== 'function') return null;
    const bitrate = Math.round(limita(cfg.ancho * cfg.alto * cfg.cps * 0.40, 1000000, 40000000));
    const codecs = [];
    if (cfg.ancho % 2 === 0 && cfg.alto % 2 === 0) {
      const bloques = Math.ceil(cfg.ancho / 16) * Math.ceil(cfg.alto / 16);
      const nivel = bloques <= 8704 && bloques * cfg.cps <= 522240 ? '2a' : '34';
      // (perfil alto, como las tomas de cámara; el básico, solo donde el aparato no ofrezca el alto)
      for (const perfil of ['6400', '4200']) codecs.push({ codec: 'avc1.' + perfil + nivel, avc: { format: 'avc' } });
    }
    codecs.push({ codec: 'vp8' });
    for (const codec of codecs) {
      const config = {
        ...codec, width: cfg.ancho, height: cfg.alto, bitrate,
        framerate: cfg.cps, latencyMode: 'realtime',
      };
      let soporte;
      try { soporte = await VideoEncoder.isConfigSupported(config); } catch (_) { continue; }
      verifica();
      if (!soporte.supported) continue;
      let avc, errorEncoder;
      const muestras = [];
      const encoder = new VideoEncoder({
        output(chunk, meta) {
          if (meta?.decoderConfig?.description) avc = new Uint8Array(meta.decoderConfig.description).slice();
          const datos = new Uint8Array(chunk.byteLength);
          chunk.copyTo(datos);
          muestras.push({ datos, clave: chunk.type === 'key', timestamp: chunk.timestamp });
        },
        error(error) { errorEncoder = error; },
      });
      const cierra = () => { if (encoder.state !== 'closed') encoder.close(); };
      signal?.addEventListener('abort', cierra, { once: true });
      try {
        // Configurar puede fallar de manera asíncrona. El primer flush lo detecta.
        try { encoder.configure(soporte.config); } catch (_) { continue; }
        let fallido = false;
        for (let i = 0; i < cfg.cuadros; i++) {
          await pinta(i);
          const timestamp = tiempo(cfg, i);
          const frame = new VideoFrame(canvas, { timestamp, duration: tiempo(cfg, i + 1) - timestamp, alpha: 'discard' });
          try {
            encoder.encode(frame, { keyFrame: i % Math.max(1, Math.round(cfg.cps)) === 0 });
          } catch (_) {
            fallido = true;
          } finally { frame.close(); }
          if (!fallido) {
            try { await encoder.flush(); } catch (_) { fallido = true; }
          }
          verifica();
          if (fallido || errorEncoder || muestras.length !== i + 1 || muestras[i].timestamp !== timestamp) {
            fallido = true;
            break;
          }
          progreso(0.98 * (i + 1) / cfg.cuadros);
          await cede();
        }
        if (!fallido && muestras[0]?.clave) {
          if (codec.codec === 'vp8') return escribeWebm(cfg, muestras, 'V_VP8');
          if (avc) return escribeMp4(cfg, muestras, { avc });
        }
      } finally { signal?.removeEventListener('abort', cierra); cierra(); }
    }
    return null;
  }
  // Respaldo sin WebCodecs: entrega cada cuadro al flujo como hace FILM. Los tiempos del
  // grabador son de pared; al cerrar se indexan los cuadros recibidos en el tiempo de la pieza.
  async function videoGrabado(trabajo) {
    const { cfg, canvas, signal, verifica, pinta, progreso } = trabajo;
    if (typeof MediaRecorder !== 'function' || typeof canvas.captureStream !== 'function') {
      throw new Error('Este navegador no puede codificar video.');
    }
    const codecs = ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1', 'video/webm;codecs=vp8', 'video/webm;codecs=vp9'];
    const mimeType = codecs.find(tipo => MediaRecorder.isTypeSupported(tipo));
    if (!mimeType) throw new Error('Este navegador no ofrece un formato de grabación compatible.');
    const streamManual = canvas.captureStream(0);
    const manual = streamManual.getVideoTracks()[0];
    const stop = stream => { for (const track of stream.getTracks()) track.stop(); };
    let stream = streamManual, recorder;
    try {
      if (!manual?.requestFrame) {
        stop(streamManual);
        stream = canvas.captureStream(cfg.cps);
      }
      const trozos = [];
      recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 20000000 });
      const para = () => { if (recorder.state !== 'inactive') recorder.stop(); };
      const terminado = new Promise((resuelve, rechaza) => {
        recorder.ondataavailable = ({ data }) => { if (data.size) trozos.push(data); };
        recorder.onstop = resuelve;
        recorder.onerror = evento => rechaza(evento.error || new Error('Falló la grabación.'));
      });
      terminado.catch(() => {});
      signal?.addEventListener('abort', para, { once: true });
      try {
        verifica();
        recorder.start();
        for (let i = 0; i < cfg.cuadros; i++) {
          await pinta(i);
          if (stream === streamManual) manual.requestFrame();
          progreso(0.92 * (i + 1) / cfg.cuadros);
          await conAborto(new Promise(resuelve => setTimeout(resuelve, 1000 / cfg.cps)), signal);
        }
        para();
        await conAborto(terminado, signal);
        const bytes = new Uint8Array(await new Blob(trozos).arrayBuffer());
        verifica();
        return mimeType.startsWith('video/mp4') ? remontaMp4(cfg, bytes) : remontaWebm(cfg, bytes);
      } finally {
        signal?.removeEventListener('abort', para);
        para();
        recorder.ondataavailable = recorder.onstop = recorder.onerror = null;
        trozos.length = 0;
      }
    } finally { stop(stream); }
  }

  const decodifica = new TextDecoder();
  function remontaMp4(cfg, bytes) {
    // Un grabador de lienzo produce una pista de video. Extrae sus muestras del MP4
    // fragmentado y escribe un moov completo, incluso si la duración declarada era cero.
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const u = pos => dv.getUint32(pos);
    function cajas(ini, fin) {
      const lista = [];
      for (let p = ini; p + 8 <= fin;) {
        let tam = u(p), cabecera = 8;
        if (tam === 1) { tam = Number(dv.getBigUint64(p + 8)); cabecera = 16; }
        if (tam === 0) tam = fin - p;
        if (tam < cabecera || p + tam > fin) throw new Error('Caja MP4 incompleta.');
        lista.push({ tipo: decodifica.decode(bytes.subarray(p + 4, p + 8)), p, datos: p + cabecera, fin: p + tam });
        p += tam;
      }
      return lista;
    }
    const busca = (padre, tipo) => padre && cajas(padre.datos, padre.fin).find(caja => caja.tipo === tipo);
    const raices = cajas(0, bytes.length);
    const moov = raices.find(({ tipo }) => tipo === 'moov');
    const mdia = busca(busca(moov, 'trak'), 'mdia');
    const mdhd = busca(mdia, 'mdhd');
    const stsd = busca(busca(busca(mdia, 'minf'), 'stbl'), 'stsd');
    const trex = busca(busca(moov, 'mvex'), 'trex');
    if (!stsd || !mdhd) throw new Error('Falta la descripción de la pista grabada.');
    const escala = u(mdhd.datos + (bytes[mdhd.datos] === 1 ? 20 : 12));
    const entrada = bytes.subarray(stsd.datos + 8, stsd.fin);
    const muestras = [];
    for (const moof of raices.filter(({ tipo }) => tipo === 'moof')) {
      const traf = busca(moof, 'traf');
      const tfhd = busca(traf, 'tfhd');
      if (!tfhd) continue;
      const flags = u(tfhd.datos) & 0xffffff;
      let p = tfhd.datos + 8;
      let base = moof.p;
      if (flags & 1) { base = Number(dv.getBigUint64(p)); p += 8; }
      if (flags & 2) p += 4;
      if (flags & 8) p += 4;
      let tam = trex ? u(trex.datos + 16) : 0;
      let marca = trex ? u(trex.datos + 20) : 0;
      if (flags & 16) { tam = u(p); p += 4; }
      if (flags & 32) marca = u(p);
      const siguiente = raices.find(caja => caja.p >= moof.fin && (caja.tipo === 'mdat' || caja.tipo === 'moof'));
      let offset = siguiente?.datos ?? base;
      for (const trun of cajas(traf.datos, traf.fin).filter(caja => caja.tipo === 'trun')) {
        const fl = u(trun.datos), numero = u(trun.datos + 4);
        let pos = trun.datos + 8;
        if (fl & 1) { offset = base + dv.getInt32(pos); pos += 4; }
        let primera = marca;
        if (fl & 4) { primera = u(pos); pos += 4; }
        for (let i = 0; i < numero; i++) {
          if (fl & 256) pos += 4;
          let n = tam, f = i === 0 ? primera : marca, cts = 0;
          if (fl & 512) { n = u(pos); pos += 4; }
          if (fl & 1024) { f = u(pos); pos += 4; }
          if (fl & 2048) {
            cts = Math.round((fl >>> 24 ? dv.getInt32(pos) : u(pos)) * 1000000 / escala);
            pos += 4;
          }
          if (!n || offset < 0 || offset + n > bytes.length) throw new Error('Muestra MP4 incompleta.');
          muestras.push({ clave: !(f & 0x10000), cts, datos: bytes.subarray(offset, offset + n) });
          offset += n;
        }
      }
    }
    if (!muestras.length || !muestras[0].clave) throw new Error('La grabación MP4 no entregó una pista reproducible.');
    return escribeMp4(cfg, muestras, { entrada });
  }

  function remontaWebm(cfg, bytes) {
    function numero(pos, esId) {
      const primero = bytes[pos];
      if (!primero) throw new Error('Cabecera WebM incompleta.');
      let n = 1, mascara = 0x80;
      while (!(primero & mascara)) { mascara >>= 1; n++; }
      let valor = esId ? primero : primero & (mascara - 1);
      let indefinido = !esId && valor === mascara - 1;
      for (let i = 1; i < n; i++) {
        valor = valor * 256 + bytes[pos + i];
        indefinido = indefinido && bytes[pos + i] === 255;
      }
      return { valor, n, indefinido };
    }
    const muestras = [];
    let codec = '';
    const grupos = new Set([0x18538067, 0x1654ae6b, 0xae, 0x1f43b675]);
    function lee(p, fin) {
      while (p < fin) {
        const id = numero(p, true); p += id.n;
        const tam = numero(p, false); p += tam.n;
        const limite = tam.indefinido ? fin : p + tam.valor;
        if (limite > fin || limite < p) throw new Error('Bloque WebM incompleto.');
        if (grupos.has(id.valor)) lee(p, limite);
        if (id.valor === 0x86) codec = decodifica.decode(bytes.subarray(p, limite));
        if (id.valor === 0xa3) {
          const pista = numero(p, false), banderas = bytes[p + pista.n + 2];
          if (pista.valor !== 1 || (banderas & 6)) throw new Error('Pista WebM de respaldo incompatible.');
          muestras.push({ clave: Boolean(banderas & 128), datos: bytes.subarray(p + pista.n + 3, limite) });
        }
        p = limite;
      }
    }
    lee(0, bytes.length);
    if (!/^V_VP[89]$/.test(codec) || !muestras[0]?.clave) throw new Error('La grabación WebM no entregó una pista reproducible.');
    return escribeWebm(cfg, muestras, codec);
  }
  function lienzo(ancho, alto, alpha, willReadFrequently = false) {
    const canvas = typeof document === 'undefined' ? new OffscreenCanvas(ancho, alto) : document.createElement('canvas');
    canvas.width = ancho;
    canvas.height = alto;
    const ctx = canvas.getContext('2d', { alpha, willReadFrequently });
    if (!ctx) { suelta(canvas); throw new Error('No se pudo abrir el lienzo de salida.'); }
    return { canvas, ctx };
  }
  function suelta(canvas) {
    canvas.width = 0;
    canvas.height = 0;
  }
  function verificaAborto(signal) {
    if (signal?.aborted) throw signal.reason ?? new DOMException('Exportación cancelada.', 'AbortError');
  }
  function conAborto(promesa, signal) {
    if (!signal) return promesa;
    return new Promise((resuelve, rechaza) => {
      function limpia() { signal.removeEventListener('abort', cancela); }
      function cancela() {
        limpia();
        rechaza(signal.reason ?? new DOMException('Exportación cancelada.', 'AbortError'));
      }
      promesa.then(valor => { limpia(); resuelve(valor); }, error => { limpia(); rechaza(error); });
      if (signal.aborted) cancela();
      else signal.addEventListener('abort', cancela, { once: true });
    });
  }
  const tiempo = (cfg, indice, cuenta = cfg.cuadros) => Math.round(cfg.micros * indice / cuenta);

  // pintaCuadro(ctx, t, { ancho, alto, indice, duracion, signal }); t está en [0, 1).
  // Puede pintar en el contexto que recibe o esperar un recurso antes de terminar el cuadro.
  // La primera pasada del GIF repite algunos t para medir la paleta.
  async function exporta(pintaCuadro, opciones = {}) {
    const { tipo, ancho, alto, cps = 12, duracion = 3, transparente = false, onProgreso, signal } = opciones;
    if (!['imagen', 'gif', 'video'].includes(tipo) || typeof pintaCuadro !== 'function') {
      throw new TypeError('Indica el tipo de salida y cómo pintar un cuadro.');
    }
    if (![ancho, alto].every(n => Number.isInteger(n) && n >= 1 && n <= 65535)) {
      throw new RangeError('Las dimensiones deben ser enteras y positivas.');
    }
    if (!Number.isFinite(duracion) || duracion < 2 || duracion > 6) throw new RangeError('La pieza dura de 2 a 6 segundos.');
    if (!Number.isFinite(cps) || cps < 1 || cps > (tipo === 'gif' ? 50 : 120)) throw new RangeError('Cadencia fuera de rango.');
    const cfg = { ancho, alto, cps, transparente: tipo === 'gif' && transparente,
      micros: Math.round(duracion * 1000000), cuadros: Math.round(duracion * cps) };
    const verifica = () => verificaAborto(signal);
    verifica();
    const { canvas, ctx } = lienzo(ancho, alto, tipo === 'imagen' || cfg.transparente, tipo === 'gif');
    const canal = tipo !== 'imagen' && typeof MessageChannel === 'function' ? new MessageChannel() : null;
    let retoma;
    if (canal) canal.port1.onmessage = () => {
      const sigue = retoma;
      retoma = null;
      sigue?.();
    };
    let ultimo = -1;
    const progreso = valor => {
      verifica();
      if (valor > ultimo) { ultimo = valor; onProgreso?.(valor); }
      verifica();
    };
    const cede = async () => {
      await conAborto(new Promise(resuelve => {
        if (!canal) { setTimeout(resuelve, 0); return; }
        retoma = resuelve;
        canal.port2.postMessage(null);
      }), signal);
      verifica();
    };
    const pinta = async indice => {
      verifica();
      ctx.save();
      try {
        ctx.clearRect(0, 0, ancho, alto);
        const pendiente = pintaCuadro(ctx, indice / cfg.cuadros, { ancho, alto, indice, duracion, signal });
        if (pendiente && typeof pendiente.then === 'function') await conAborto(Promise.resolve(pendiente), signal);
      } finally { ctx.restore(); }
      verifica();
    };
    const trabajo = { cfg, canvas, ctx, ancho, alto, pinta, cede, progreso, verifica, signal };
    try {
      progreso(0);
      let blob;
      if (tipo === 'imagen') {
        await pinta(0);
        const codificaImagen = canvas.convertToBlob ? canvas.convertToBlob({ type: 'image/png' }) :
          new Promise(resuelve => canvas.toBlob(resuelve, 'image/png'));
        blob = await conAborto(codificaImagen, signal);
        if (!blob) throw new Error('No se pudo codificar la imagen.');
      } else if (tipo === 'gif') {
        blob = await gif(trabajo);
      } else {
        blob = await videoEncoder(trabajo) || await videoGrabado(trabajo);
      }
      progreso(1);
      return blob;
    } finally {
      if (canal) { canal.port1.close(); canal.port2.close(); }
      retoma = null;
      suelta(canvas);
    }
  }

  const api = { lista, estado, exporta };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.flipMovimiento = api;
})();
