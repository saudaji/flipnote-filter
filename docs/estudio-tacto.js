// FLIP · ESTUDIO al tacto (v137): cómo se toca ESTUDIO.
//
// Un FONDO —la cámara, una foto o un video, un color liso, una textura de la biblioteca o un visual de sonido— y
// encima las CAPAS: dibujo, etiqueta, texto, ventana y filtros. El fondo es un solo hueco: elegir otro lo reemplaza.
//   · un modo a la vez, y a la vista: DIBUJAR se vuelve LISTO en el mismo sitio, y es la única salida;
//   · lo que se toca es lo que se edita: tocar una etiqueta, un texto o un trazo lo elige (contorno, agarraderas)
//     y sus acciones salen pegadas a él (TEXTO, AJUSTES, BORRAR); arrastrar lo mueve; pellizcar (o una esquina) lo
//     escala y lo gira; dos toques editan su contenido; tocar fuera lo suelta;
//   · DESHACER y REHACER para todo, siempre a la vista; nada queda encima de la imagen.
// Teléfono (ancho de hasta 767 px, o el teléfono en horizontal): debajo del lienzo, una BARRA fija (deshacer,
// rehacer, AÑADIR, DIBUJAR, pantalla completa) y la TIRA (FONDO y cada capa con su miniatura). Tocar una miniatura
// abre su hoja encima de la barra: el lienzo cede sitio, no queda tapado. Al dibujar, las herramientas ocupan el
// sitio de la tira y del pupitre: la barra y el lienzo no se mueven. Computadora: la consola de siempre a la
// derecha (FONDO, AÑADIR con miniaturas y CAPAS de arriba abajo, como en cualquier editor) y la misma barra.
const flipEstudio = (() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const MOVIL = matchMedia('(max-width: 767px), (orientation: landscape) and (max-height: 540px)');
  const movil = () => MOVIL.matches;
  const enEdit = () => { try { return activeTab === 'edit'; } catch (_) { return false; } };
  const steps = () => { try { return editSteps; } catch (_) { return []; } };
  const engines = () => (typeof FLIP_STEP_ENGINES !== 'undefined' ? FLIP_STEP_ENGINES : {});   // (const global: no vive en window)
  const maxCapas = () => { try { return EDIT_MAX_LAYERS; } catch (_) { return 4; } };
  const fuente = () => { try { return editSource || { type: 'cam' }; } catch (_) { return { type: 'cam' }; } };
  const KIND = { cam: 'fam', glitch: 'glitch', ascii: 'ascii', flowblob: 'flow', trazo: 'trazo', etiqueta: 'etiqueta', textura: 'textura', texto: 'texto', identidad: 'identidad' };
  const idn = () => window.flipIdentidad || null;   // la capa IDENTIDAD (docs/identidad-capa.js)
  const HIST_MAX = 60;
  const HEX = /^#[0-9a-f]{6}$/i;
  // (sin morados: la piel es monocroma y los colores de fondo, de papelería)
  const COLORES_FONDO = [['papel', '#efe6d2'], ['blanco', '#f7f5ef'], ['negro', '#121212'], ['gris', '#7d7a73'], ['rojo', '#d23b2f'],
    ['naranja', '#ee8a25'], ['amarillo', '#f1cd3b'], ['verde', '#2f9457'], ['azul', '#2e5eae'], ['rosa', '#ee86b4']];
  const COLORES_TEXTO = [['blanco', '#ffffff'], ['negro', '#141414'], ['papel', '#efe6d2'], ['rojo', '#e03a2f'], ['amarillo', '#f5d23a'],
    ['verde', '#30b862'], ['azul', '#3466d6'], ['rosa', '#f27db2']];
  const FUENTES = { cam: 'CÁMARA', photo: 'FOTO', video: 'VIDEO', audio: 'SONIDO', sono: 'SONO', wmp: 'ESCENAS', textura: 'TEXTURA', color: 'COLOR' };

  const E = {
    sel: null, obj: null,            // la capa elegida (el objeto de editSteps) y lo elegido dentro de ella
    hoja: '',                        // teléfono: '' | 'capa' | 'mas' | 'fondo'
    pleno: false,                    // pantalla completa (para ver)
    g: null, tap: null,              // el gesto en curso sobre el lienzo; el último toque (doble toque)
    hist: { past: [], future: [], present: null, sig: '' },
    aplicando: 0, pend: 0, pendTxt: 0,
    fileRev: 0, ultimaRev: 0, files: new Map(),    // las fuentes de archivo que DESHACER puede devolver
    mini: { at: 0, idx: [], src: null, tiles: new WeakMap() },
    cost: { n: 0, sum: 0, max: 0 },
    formato:window._editPipeline?.formato==='original'?null:window._editPipeline?.formato, texto: null,
    teselas: new Map(), teselaPend: new Set(), texList: [],
  };

  // ── Utilidades del lienzo ────────────────────────────────────────────────────
  const canvas = () => $('editCanvas');
  const area = () => $('editArea');
  function geo() {                                    // el lienzo: su caja en pantalla y su medida en píxeles
    const c = canvas(), a = area();
    if (!c || !a) return null;
    const r = c.getBoundingClientRect(), ar = a.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return { r, ar, W: c.width, H: c.height, k: r.width / c.width, S: Math.min(c.width, c.height) };
  }
  const toPx = (g, e) => [(e.clientX - g.r.left) / g.k, (e.clientY - g.r.top) / g.k];   // de la pantalla al lienzo
  const stepIndex = st => steps().indexOf(st);
  const escapar = s => String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  // Una capa TRAZO que solo tiene ventanas (con su fondo negro) es una VENTANA.
  function esVentana(st) {
    if (!st || st.engine !== 'trazo' || !st.params || !st.params.fondo || !window.flipTrazo || !st.params.id) return false;
    const l = flipTrazo.strokes(st.params.id);
    return l.length > 0 && l.every(s => s.b === 'ventana');
  }
  function nombre(st) {
    if (!st) return '';
    if (st.engine === 'cam') { const cfg = typeof CAM_FAMILIES !== 'undefined' && CAM_FAMILIES[st.family || camFamily]; return (cfg && (cfg.displayLabel || cfg.label)) || 'FILTRO'; }
    if (st.engine === 'trazo') return esVentana(st) ? 'VENTANA' : 'DIBUJO';
    return ({ glitch: 'GLITCH', ascii: 'ASCII', flowblob: 'FLOW', etiqueta: 'ETIQUETA', textura: 'TEXTURA', texto: 'TEXTO', identidad: 'IDENTIDAD' })[st.engine] || String(st.engine).toUpperCase();
  }

  // ── TEXTO: una capa con un bloque de texto (se mueve, escala y gira con los dedos, como la etiqueta) ─────────
  // params: { t: el texto, c: su color, f: su familia (docs/letras.js), al: izq | centro | der, lh: interlineado,
  //   ls: espaciado entre letras (en cuerpos), may: mayúsculas, tr: liso | contorno | placa }; su sitio, en xf.
  // Lo guardado antes de las familias ({ t, c, caja }, sin f) se pinta como siempre: hasta 3 renglones, una letra.
  const LETRA = () => (typeof STAMP_SANS === 'string' ? STAMP_SANS : 'system-ui, sans-serif');
  const conFamilia = p => !!(p && p.f && window.flipLetras && flipLetras.familia(p.f));
  let medidor = null;
  function txtMedida(p, S, s) {
    if (conFamilia(p)) { const fs = Math.max(4, S * 0.085 * (s || 1)), m = flipLetras.medir(p, fs); return { fs, w: m.w, h: m.h }; }
    if (!medidor) medidor = document.createElement('canvas').getContext('2d');
    const fs = Math.max(4, S * 0.085 * (s || 1)), lines = String(p.t || '').split('\n').slice(0, 3);
    medidor.font = `800 ${fs}px ${LETRA()}`;
    let w = 0;
    for (const l of lines) w = Math.max(w, medidor.measureText(l || ' ').width);
    const lh = fs * 1.2, pad = p.caja ? fs * 0.4 : fs * 0.14;
    return { fs, lines, lh, pad, w: Math.max(w, fs) + pad * 2, h: lines.length * lh + pad * 2 };
  }
  function txtCaja(st, W, H) {
    const xf = st.xf || { x: 0, y: 0, s: 1, r: 0 }, m = txtMedida(st.params || {}, Math.min(W, H), xf.s);
    return { cx: W / 2 + (xf.x || 0) * W, cy: H / 2 + (xf.y || 0) * H, w: m.w, h: m.h, r: xf.r || 0 };
  }
  const claro = hex => { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16 & 255) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255 > 0.6; };
  function redondo(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function renderTexto(src, ctx, params) {
    const W = ctx.canvas.width, H = ctx.canvas.height;
    ctx.drawImage(src, 0, 0, W, H);
    const p = params || {};
    if (!String(p.t || '').trim()) return;
    if (conFamilia(p)) {   // (a la medida del lienzo que pinta: en la foto guardada, a su resolución)
      const xf = p.xf || { x: 0, y: 0, s: 1, r: 0 }, fs = Math.max(4, Math.min(W, H) * 0.085 * (xf.s || 1));
      let material=null;
      if(p.relleno==='textura' && p.tex!=null) material=teselaDe(p.tex);
      if(p.relleno==='foto') material=p.fotoId ? fotoDe(p.fotoId) : fuente().type==='photo' ? _editPhotoImg : fuente().type==='video' ? editVideoEl : vid.videoWidth ? vid : null;
      if(p.relleno==='camara' && vid.videoWidth) material=vid;
      flipLetras.pintar(ctx, p, fs, W / 2 + (xf.x || 0) * W, H / 2 + (xf.y || 0) * H, xf.r || 0, material);
      return;
    }
    const xf = p.xf || { x: 0, y: 0, s: 1, r: 0 }, m = txtMedida(p, Math.min(W, H), xf.s), col = HEX.test(p.c) ? p.c : '#ffffff';
    ctx.save();
    ctx.translate(W / 2 + (xf.x || 0) * W, H / 2 + (xf.y || 0) * H);
    ctx.rotate(xf.r || 0);
    ctx.font = `800 ${m.fs}px ${LETRA()}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const y0 = -(m.lines.length - 1) / 2 * m.lh;
    if (p.caja) {
      ctx.fillStyle = col; redondo(ctx, -m.w / 2, -m.h / 2, m.w, m.h, m.fs * 0.3); ctx.fill();
      ctx.fillStyle = claro(col) ? '#141414' : '#ffffff';
    } else {
      // (un filo suave del tono contrario: se lee sobre cualquier fondo, sin ctx.filter)
      ctx.lineJoin = 'round'; ctx.lineWidth = m.fs * 0.16; ctx.strokeStyle = claro(col) ? 'rgba(0,0,0,.4)' : 'rgba(255,255,255,.55)';
      m.lines.forEach((l, k) => ctx.strokeText(l, 0, y0 + k * m.lh));
      ctx.fillStyle = col;
    }
    m.lines.forEach((l, k) => ctx.fillText(l, 0, y0 + k * m.lh));
    ctx.restore();
  }
  try { FLIP_STEP_ENGINES.texto = { label: 'TEXTO', renderStep: renderTexto }; } catch (_) {}

  // ── La estampilla de ETIQUETA: su caja (y su giro) en píxeles del lienzo ─────────
  function etqCaja(st, W, H) {
    if (!window.flipEtiqueta) return null;
    const p = st.params || {}, R = flipEtiqueta.geometry(W, H, p.formato || 'VERTICAL'), xf = st.xf || { x: 0, y: 0, s: 1, r: 0 };
    return { cx: R.x + R.w / 2 + xf.x * W, cy: R.y + R.h / 2 + xf.y * H, w: R.w * xf.s, h: R.h * xf.s, r: xf.r || 0, R };
  }
  function dentro(c, x, y, pad) {
    const dx = x - c.cx, dy = y - c.cy, cs = Math.cos(-c.r), sn = Math.sin(-c.r);
    const lx = dx * cs - dy * sn, ly = dx * sn + dy * cs;
    return Math.abs(lx) <= c.w / 2 + pad && Math.abs(ly) <= c.h / 2 + pad;
  }
  // Un trazo: su caja (sin giro: el giro va metido en sus puntos) en píxeles del lienzo.
  function trazoCaja(st, sid, W, H) {
    const t = window.flipTrazo && flipTrazo.tacto;
    const b = t && st.params && st.params.id ? t.box(st.params.id, sid) : null;
    if (!b) return null;
    const S = Math.min(W, H);
    return { cx: W / 2 + (b[0] + b[2]) / 2 * S, cy: H / 2 + (b[1] + b[3]) / 2 * S, w: (b[2] - b[0]) * S, h: (b[3] - b[1]) * S, r: 0 };
  }
  function cajaDe(sel, g) {
    if (!sel || !sel.st || !g) return null;
    if (sel.kind === 'etiqueta') return etqCaja(sel.st, g.W, g.H);
    if (sel.kind === 'texto') return txtCaja(sel.st, g.W, g.H);
    if (sel.kind === 'trazo') return trazoCaja(sel.st, sel.sid, g.W, g.H);
    if (sel.kind === 'identidad') return idn() ? idn().caja(sel.st, g.W, g.H) : null;
    return null;
  }
  function cercaDelCamino(st,g,c,x,y,pad) {
    const p=st.params, l=flipLetras.componer(p), fs=.085*g.S*(st.xf?.s||1);
    const cs=Math.cos(c.r), sn=Math.sin(c.r), dx=x-c.cx, dy=y-c.cy;
    const v=(-dx*sn+dy*cs)/(fs*l.sy),u=(dx*cs+dy*sn)/(fs*l.sx)-v*l.skew;
    const extra=pad/(fs*Math.min(l.sx,l.sy));
    return l.glyphs.some(gl=>{
      if(!gl.ch.trim())return false;
      const ax=u-gl.x,ay=v-gl.y,co=Math.cos(gl.r),si=Math.sin(gl.r);
      return Math.abs(ax*co+ay*si)<=gl.w*gl.z/2+extra && Math.abs(-ax*si+ay*co)<=.57*gl.z+extra;
    });
  }
  // Lo que hay bajo el dedo, de la capa de arriba a la de abajo (solo las encendidas).
  function tocado(x, y, g) {
    const list = steps(), pad = 14 / g.k;
    let seleccionado=null;
    for (let i = list.length - 1; i >= 0; i--) {
      const st = list[i];
      if (!st || !st.on) continue;
      if (st.engine === 'etiqueta') { const c = etqCaja(st, g.W, g.H); if (c && dentro(c, x, y, pad * 0.5)) return { st, kind: 'etiqueta' }; }
      else if (st.engine === 'identidad') { const c = idn() && idn().caja(st, g.W, g.H); if (c && dentro(c, x, y, pad * 0.5)) return { st, kind: 'identidad' }; }
      else if (st.engine === 'texto') {
        const c=txtCaja(st,g.W,g.H),p=st.params||{};
        if(String(p.t||'').trim() && dentro(c,x,y,pad)){
          const o={st,kind:'texto'};
          if(!(p.cartel && (p.curva || p.camino)) || cercaDelCamino(st,g,c,x,y,pad))return o;
          if(st===E.sel)seleccionado=o;
        }
      }
      else if (st.engine === 'trazo' && window.flipTrazo && flipTrazo.tacto && st.params && st.params.id) {
        const id = st.params.id, nx = (x - g.W / 2) / g.S, ny = (y - g.H / 2) / g.S;
        let sid = flipTrazo.tacto.hit(id, nx, ny);
        if (!sid) {   // (al dedo le cuesta acertar a un hilo fino: se acepta cerca de su caja)
          const list2 = flipTrazo.strokes(id);
          for (let k = list2.length - 1; k >= 0 && !sid; k--) { const c = trazoCaja(st, list2[k].id, g.W, g.H); if (c && dentro(c, x, y, pad)) sid = list2[k].id; }
        }
        if (sid) return { st, kind: 'trazo', sid };
      }
    }
    return seleccionado;
  }

  // ── Elementos propios ────────────────────────────────────────────────────────
  const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const L = 'fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"';
  const ICON = {
    deshacer: svg(`<path d="M9 7 4 12l5 5M4.5 12H15a5 5 0 0 1 0 10h-2" ${L}/>`),
    rehacer: svg(`<path d="m15 7 5 5-5 5M19.5 12H9a5 5 0 0 0 0 10h2" ${L}/>`),
    pleno: svg(`<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" ${L}/>`),
    lapiz: svg(`<path d="M4 20l1-5L16 4l4 4L9 19zM14 6l4 4" ${L}/>`),
    listo: svg(`<path d="m5 12.5 4.5 4.5L19 7.5" ${L} stroke-width="2.6"/>`),
    mas: svg(`<path d="M12 5v14M5 12h14" ${L} stroke-width="2.6"/>`),
    cerrar: svg(`<path d="M6 6l12 12M18 6 6 18" ${L} stroke-width="2.4"/>`),
    borrar: svg(`<path d="M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13M10.5 11v6M13.5 11v6" ${L}/>`),
    ojo: svg(`<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" ${L}/><circle cx="12" cy="12" r="3" ${L}/>`),
    ojoNo: svg(`<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM4 4l16 16" ${L}/>`),
    camara: svg(`<path d="M4 8h3l1.6-2.4h6.8L17 8h3v11H4z" ${L}/><circle cx="12" cy="13.2" r="3.3" ${L}/>`),
    foto: svg(`<path d="M4 5h16v14H4z" ${L}/><path d="m4 16 5-5 4 4 2.5-2.5L20 17" ${L}/><circle cx="15.5" cy="9" r="1.4" fill="currentColor"/>`),
    ajustes: svg(`<path d="M4 7h10M18 7h2M4 17h4M12 17h8" ${L}/><circle cx="16" cy="7" r="2" ${L}/><circle cx="10" cy="17" r="2" ${L}/>`),
    letra: svg(`<path d="M3.5 19 8 5h1.6l4.5 14M5.3 14h7M16 12.5c.6-1 1.6-1.5 2.7-1.5 1.7 0 2.8 1 2.8 2.7V19M21.5 15.4c-.6-.3-1.4-.4-2.3-.4-1.7 0-3 .8-3 2.1 0 1.2.9 2 2.3 2 1.4 0 2.6-.8 3-2" ${L} stroke-width="1.8"/>`),
    fondo: svg(`<path d="M4 4h16v16H4z" ${L}/><path d="M4 9.5 9.5 4M4 15l11-11M4 20.5 20.5 4M9.5 20 20 9.5M15 20l5-5" ${L} stroke-width="1.3"/>`),
    girar: svg(`<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4v4.5H15" ${L}/>`),
  };
  const formatos = {historia:[1080,1920], publicacion:[1080,1350], cuadrado:[1080,1080]};
  const nombresFormato = {historia:'HISTORIA',publicacion:'PUBLICACIÓN',cuadrado:'CUADRADO',original:'ORIGINAL'};
  // Cada ficha describe capas corrientes. La primera es el texto que se está escribiendo.
  const arranques = [
    {nombre:'ARCO', formato:'historia', papel:'#272338', paleta:['#ffd88f','#ff9b7a'], textura:true,
      capas:[['TOCADA','boom',1.65,-.09,{curva:100}],['SESIÓN EN VIVO','video',.53,-.34],['SÁBADO • 20 H','video',.54,.19],['FORO CENTRAL','lectura',.52,.33]]},
    {nombre:'ÓRBITA', formato:'cuadrado', papel:'#1a343f', paleta:['#ffcf73','#fff6da'],
      capas:[['GIRA • GIRA • GIRA •','lectura',1.35,-.01,{curva:360}],['FLOR','serif',.95,-.01,{linea:true}],['CUADERNO 01','video',.54,-.37],['ARCHIVO VISUAL','pixel',.52,.37]]},
    {nombre:'ESCALERA', formato:'historia', papel:'#244e97', paleta:['#fff1c5','#ffd24d'],
      capas:[['Todo','serif',2.25,-.19],['vuelve','boom',1.72,0,{curva:75}],['al mar.','serif',2.18,.19]]},
    {nombre:'RECORTES', formato:'cuadrado', papel:'#f1c345', paleta:['#221e22','#452d33'], textura:true,
      capas:[['VENTA','serif',2.55,-.12,{semilla:73}],['DE SEGUNDA MANO','video',.57,-.36],['DE GARAGE','boom',1.60,.14],['DOMINGO • 9–14 H','pixel',.50,.35]]},
    {nombre:'PORTADA', formato:'publicacion', papel:'#e79bb4', paleta:['#ffd450','#39253b'],
      capas:[['¡FIESTA!','boom',2.00,-.11,{calca:true}],['ESTÁS INVITADO','pixel',.55,-.35],['VUELTA AL SOL','serif',1.18,.13,{curva:80}],['SÁBADO • 16 H','video',.55,.35]]},
    {nombre:'PROGRAMA', formato:'publicacion', papel:'#f2e4bb', paleta:['#ae3526','#332522'], textura:true,
      capas:[['MENÚ','serif',2.60,-.18],['COCINA DE BARRIO','video',.51,-.36],['SOPA DE MILPA\nTACOS DE HONGOS\nAGUA DE JAMAICA','lectura',.72,.12],['13–16 H • $95','video',.53,.36]]}
  ];
  const signos={escribe:'Aa',curva:'⌒',textura:'▧',formato:'▯',mas:'···',trazo:'∿',arranques:'▤',relleno:'◐',efectos:'✷',forma:'↔',letra:'Aa',salir:'✓',volver:'‹'};
  const rotulos={escribe:'TEXTO',curva:'CURVA',textura:'TEXTURA',formato:'FORMATO',mas:'MÁS',trazo:'TRAZO',arranques:'ARRANQUES',relleno:'TINTAS',efectos:'BORDES',forma:'FORMA',letra:'LETRA',salir:'LISTO',volver:'VOLVER'};
  let riel, fichas, opciones, guias, grupo='', activo=null, caminoEnCurso=null;
  function tecla(k,label,icon,on=false) {
    return '<button type="button" data-cartel="'+k+'" aria-pressed="'+on+'">'+(icon?'<b aria-hidden="true">'+icon+'</b>':'')+'<span>'+escapar(label)+'</span></button>';
  }
  function ficha(k) {return tecla(k,rotulos[k],signos[k],grupo===k);}
  function rango(k,label,min,max,step,value) {
    return '<label>'+label+'<input aria-label="'+label+'" data-rango="'+k+'" type="range" min="'+min+'" max="'+max+'" step="'+step+'" value="'+value+'"></label>';
  }
  function color(k,label,value) {return '<label class="ct-color">'+label+'<input aria-label="'+label+'" type="color" data-color-cartel="'+k+'" value="'+value+'"></label>';}
  function panelCartel() {
    if(!activo) return;
    const p=activo.params;
    const desplazamiento=opciones.dataset.grupo===grupo ? opciones.scrollLeft : 0;
    fichas.innerHTML=['escribe','curva','textura','formato','mas'].map(ficha).join('');
    let html='';
    if(grupo==='mas') html=['arranques','trazo','relleno','efectos','forma','letra','salir'].map(ficha).join('')+tecla('borrar','BORRAR','×');
    if(grupo==='curva') html=rango('curva','CURVA',-360,360,1,p.curva||0)+tecla('circulo','CÍRCULO','○')+tecla('recta','RECTA','―')+ficha('trazo');
    if(grupo==='trazo') html=tecla('trazo','DIBUJA EL CAMINO','∿',true)+tecla('recta','RECTA','―');
    if(grupo==='textura') html=E.texList.map(t=>tecla('tex-'+t.id,t.nombre,'▧',p.tex===t.id)).join('')+tecla('importar','ABRIR TEXTURA','＋');
    if(grupo==='formato') html=Object.keys(nombresFormato).map(k=>tecla('fmt-'+k,nombresFormato[k],{historia:'9:16',publicacion:'4:5',cuadrado:'1:1',original:'◇'}[k],(E.formato||'original')===k)).join('');
    if(grupo==='arranques') html=arranques.map((v,i)=>tecla('ini-'+i,v.nombre,'')).join('');
    if(grupo==='relleno') html=tecla('liso','LISO','●')+color('c','TINTA',p.c)+tecla('degradado','DEGRADADO','◒')+color('c2','SEGUNDA',p.c2||'#fe6949')+ficha('textura')+tecla('foto','FOTO','▣',p.relleno==='foto')+tecla('camara','CÁMARA','◉',p.relleno==='camara')+(p.fotoId?tecla('otra-foto','OTRA FOTO','＋'):'');
    if(grupo==='relleno') html+=COLORES_TEXTO.concat(paletaFuente().map((c,i)=>['FONDO '+(i+1),c])).map(([n,c])=>tecla('tinta-'+c.slice(1),n.toUpperCase(),'●',p.c===c)).join('');
    if(grupo==='efectos') html=[['linea','CONTORNO'],['sombra','SOMBRA'],['doble','DOBLE'],['calca','CALCA'],['semilla','RECORTES']].map(([k,l])=>tecla(k,l,'',!!p[k])).join('')+rango('grosor','GROSOR',.01,.22,.01,p.grosor||.06)+color('borde','BORDE',p.borde||'#151526')+(p.semilla?tecla('sin-recortes','SIN RECORTES','×'):'');
    if(grupo==='forma') html=[['ancho','ANCHO',.45,2,1],['alto','ALTO',.45,2,1],['inclina','INCLINAR',-.65,.65,0],['ls','ESPACIO',-.1,.8,0],['lh','INTERLÍNEA',.6,2.4,1],['escala','TAMAÑO',.25,6,activo.xf?.s||1]].map(([k,l,a,b,v])=>rango(k,l,a,b,.01,p[k]??v)).join('');
    if(grupo==='letra') html=flipLetras.FAMILIAS.map(f=>tecla('fam-'+f.id,f.nombre,'',p.f===f.id)).join('')+Object.entries(flipLetras.ejes[p.f]||{}).map(([k,[lo,base,hi]])=>rango('eje-'+k,{wght:'PESO',wdth:'ANCHURA',opsz:'ÓPTICO'}[k],lo,hi,1,p.ejes?.[k]??base)).join('')+['izq','centro','der'].map(k=>tecla('al-'+k,k.toUpperCase(),'',p.al===k)).join('')+tecla('may','MAYÚSCULAS','',!!p.may)+tecla('placa','PLACA','',p.tr==='placa');
    fichas.scrollLeft=0;opciones.dataset.grupo=grupo;
    opciones.innerHTML=html; opciones.hidden=!html;opciones.scrollLeft=desplazamiento;
    if(grupo==='arranques') opciones.querySelectorAll('button').forEach((b,i)=>{
      const plan=arranques[i], c=document.createElement('canvas');c.width=112;c.height=76;
      const x=c.getContext('2d');x.fillStyle=plan.papel;x.fillRect(0,0,112,76);
      plan.capas.forEach(([t,f,s,y,tratamiento],j)=>{
        flipLetras.pintar(x,{cartel:true,t,f,c:plan.paleta[j?1:0],...tratamiento},8*s,56,38+76*y,0);
      });
      b.prepend(c);
    });
  }
  function editarCartel(patch,guardar=true) {
    if(!activo) return;
    estiloTexto(activo,{cartel:true,...patch});
    if(guardar) window._editPersist?.();
    pintarMarco();
  }
  function arrancar(i) {
    const plan=arranques[i], st=activo, pila=steps();
    if(pila.length+plan.capas.length-1>maxCapas()){flipToast('NO CABEN MÁS CAPAS');return;}
    const nueva=pila.length===1, foto=esImagen();
    const texturas=E.texList;
    const papel=plan.textura && texturas[0], tinta=papel && (texturas[1]||papel);
    E.aplicando++;
    try {
      if(nueva){
        if(!E.formatoExplicito) E.formato=plan.formato;
        if(!foto){
          if(papel) ponerFondo({type:'textura',id:papel.id,entera:!papel.continua,escala:.42,papel:plan.papel});
          else fondoColor(plan.papel);
        }
      }
      plan.capas.forEach(([base,f,s,y,tratamiento],j)=>{
        const t=!j && st.params.t.trim() ? st.params.t : base;
        const params={cartel:true,t,f,c:plan.paleta[j?1:0],al:'centro',...tratamiento};
        if(!j && tinta)Object.assign(params,{relleno:'textura',tex:tinta.id,linea:true,borde:plan.paleta[0],grosor:.055});
        const x=i===2?(j-1)*.11:0;
        const xf={x,y,s,r:0};
        if(j)pila.push({engine:'texto',on:true,params,xf});else Object.assign(st,{params,xf});
        cargarLetra(f);
      });
      refrescar();
    } finally {E.aplicando--;}
    window._editPersist?.();commitYa();pintarMarco();
  }
  function salirCartel() { grupo=''; elegir(null); }
  function construirRiel() {
    riel=document.createElement('section'); riel.id='cartelRiel';riel.hidden=true;riel.setAttribute('aria-label','Taller de carteles');
    riel.innerHTML='<div class="ct-cab"><button data-cartel="salir" aria-label="Volver a capas">‹ CAPAS</button><strong>TEXTO</strong><button data-cartel="vista" hidden>VER ENTERO</button><button data-cartel="guardar">↓ GUARDAR</button></div><div class="ct-campo"></div><div class="ct-fichas"></div><div class="ct-opciones"></div><input type="file" accept="image/*" hidden>';
    $('editHUD').prepend(riel);
    fichas=riel.querySelector('.ct-fichas');opciones=riel.querySelector('.ct-opciones');
    guias=document.createElementNS('http://www.w3.org/2000/svg','svg');guias.id='cartelGuias';guias.setAttribute('aria-hidden','true');area().appendChild(guias);
    riel.addEventListener('pointerdown',ev=>{
      if(E.texto && ev.target.closest('[data-cartel^="ini-"]')) ev.preventDefault();
    });
    riel.addEventListener('click',async ev=>{
      const b=ev.target.closest('[data-cartel]');if(!b||!activo)return;
      const k=b.dataset.cartel, p=activo.params;
      if(k==='vista'){E.vistaEntera=!E.vistaEntera;pintarMarco();return;}
      if(k==='salir'){salirCartel();return;}
      if(k==='escribe'){abrirTexto(activo);return;}
      if(k==='guardar'){$('btnEditSnap').click();return;}
      if(k==='borrar'){quitarObjeto();return;}
      if(k==='importar'|| k==='otra-foto' || (k==='foto' && !p.fotoId && fuente().type!=='photo')){
        const el=riel.querySelector('input[type=file]');el.dataset.destino=k==='importar'?'textura':'foto';el.click();return;
      }
      if(k==='foto' && !p.fotoId && E.files.get(E.fileRev)) {await ponerFotoLetra(activo,E.files.get(E.fileRev));panelCartel();return;}
      if(k.startsWith('fmt-')){E.formatoExplicito=true;E.formato=k.slice(4);window._editPersist?.();}
      else if(k.startsWith('tinta-')) editarCartel({c:'#'+k.slice(6)});
      else if(k.startsWith('tex-')) editarCartel({relleno:'textura',tex:Number(k.slice(4))});
      else if(k.startsWith('fam-')){editarCartel({f:k.slice(4),ejes:null});cargarLetra(k.slice(4));}
      else if(k.startsWith('al-')) editarCartel({al:k.slice(3)});
      else if(k.startsWith('ini-')) {arrancar(+k.slice(4));if(E.texto && activo?.params.t)cerrarTexto();}
      else if(k==='textura'){grupo=k;const id=p.tex??E.texList[0]?.id;if(id!=null)editarCartel({relleno:'textura',tex:id});}
      else if(k==='curva'){grupo=k;if(!p.curva||p.camino)editarCartel({curva:150,camino:null});}
      else if(k==='recta'||k==='circulo'){grupo='curva';editarCartel({curva:k==='recta'?0:360,camino:null});}
      else if(['liso','degradado','foto','camara'].includes(k)) editarCartel({relleno:k});
      else if(['sombra','linea','doble','calca','may'].includes(k)) editarCartel({[k]:!p[k]});
      else if(k==='placa') editarCartel({tr:p.tr==='placa'?'liso':'placa'});
      else if(k==='semilla'||k==='sin-recortes') editarCartel({semilla:k==='semilla'?((Math.random()*2147483646)|0)+1:0});
      else grupo=k;
      panelCartel();pintarMarco();
    });
    riel.addEventListener('input',ev=>{
      const el=ev.target,k=el.dataset.rango,c=el.dataset.colorCartel;
      if(!activo || (!k && !c))return;
      if(c) editarCartel({[c]:el.value},false);
      else if(k.startsWith('eje-'))editarCartel({ejes:{...activo.params.ejes,[k.slice(4)]:+el.value}},false);
      else if(k==='escala'){activo.xf={...activo.xf,s:+el.value};pintarMarco();}
      else editarCartel(k==='curva'?{curva:+el.value,camino:null}:{[k]:+el.value},false);
    });
    riel.addEventListener('change',async ev=>{
      const el=ev.target;
      if(el.type==='file' && el.files[0]){
        const st=activo,file=el.files[0];el.value='';
        if(el.dataset.destino==='foto'){try{await ponerFotoLetra(st,file);panelCartel();}catch(_){flipToast('NO SE PUDO ABRIR');}return;}
        try {await _flipEnsure(['escaner.js']);const id=await flipTexturas.escanearArchivo(file);if(id!=null && activo===st){editarCartel({relleno:'textura',tex:id});await pintarTexturasFondo();panelCartel();}} catch(_){flipToast('NO SE PUDO ABRIR');}
      }else if(el.dataset.rango || el.dataset.colorCartel){window._editPersist?.();commitYa();}
    });
  }
  function sincronizarRiel(o) {
    if(!riel) return;
    const st=enEdit() && !E.pleno && !E.hoja && o?.kind==='texto' && o.st.on ? o.st:null;
    if(st!==activo){if(st)E.ultimoTexto=st;activo=st;E.vistaEntera=false;E.anclaVista=st?.xf?.x||0;grupo=st && !st.params.t?'arranques':'';caminoEnCurso=null;if(st) panelCartel();}
    const visible=!!st; _editLoop.maxFps=visible?60:24;
    document.body.classList.toggle('ct-editando',visible);riel.hidden=!visible;
    if(!visible){document.body.classList.remove('ct-teclado');if(canvas().style.transform)canvas().style.removeProperty('transform');if(guias.childElementCount)guias.replaceChildren();guias._ultimo=null;return;}
    const parent=movil()?document.body:$('editHUD');if(riel.parentNode!==parent)parent.prepend(riel);
    if(E.texto?.st===st && texto.parentNode!==riel.querySelector('.ct-campo')) riel.querySelector('.ct-campo').append(texto);
    // Acercar los formatos cortos permite editar con el mismo tamaño de lienzo.
    // VER ENTERO recupera los bordes de la publicación en un toque.
    const cv=canvas(), a=area(), aspect=cv.width/cv.height;
    const cabe=Math.min(a.clientHeight,a.clientWidth/aspect);
    const foco=Math.min(a.clientHeight,Math.ceil(innerHeight*.63));
    const ofrece=movil() && innerHeight>innerWidth && cabe>0 && foco>cabe+2;
    const vista=riel.querySelector('[data-cartel=vista]');
    vista.hidden=!ofrece;
    if(ofrece){const label=E.vistaEntera?'ACERCAR':'VER ENTERO';if(vista.textContent!==label)vista.textContent=label;}
    const z=ofrece && !E.vistaEntera ? foco/cabe : 1;
    const limite=Math.max(0,(cabe*aspect*z-a.clientWidth)/2);
    const tx=Math.max(-limite,Math.min(limite,-E.anclaVista*cabe*aspect*z));
    const transform=z===1?'':'translateX('+tx+'px) scale('+z+')';
    if(cv.style.transform!==transform)cv.style.transform=transform;
    const altura=riel.offsetHeight+'px';
    if(document.documentElement.style.getPropertyValue('--ct-alto')!==altura) document.documentElement.style.setProperty('--ct-alto',altura);
  }
  function guiasCartel(g,c){
    if(!g||!c || (!activo && !E.g?.moved))return;
    const rr=guias.style;rr.left=(g.r.left-g.ar.left)+'px';rr.top=(g.r.top-g.ar.top)+'px';rr.width=g.r.width+'px';rr.height=g.r.height+'px';
    guias.setAttribute('viewBox','0 0 '+g.W+' '+g.H);
    const st=activo,p=st?.params||{},fs=.085*g.S*(st?.xf?.s||1);
    let html='';
    if(st && (p.camino || p.curva || caminoEnCurso)){
      const l=flipLetras.componer({...p,f:p.f||'lectura'});
      const pts=caminoEnCurso?.pts || Array.from({length:81},(_,i)=>l.camino(i/80));
      const points=pts.map(q=>q[0]+','+q[1]).join(' ');
      html='<polyline transform="translate('+c.cx+' '+c.cy+') rotate('+c.r*180/Math.PI+') scale('+fs*l.sx+' '+fs*l.sy+') skewX('+Math.atan(l.skew)*180/Math.PI+')" points="'+points+'"/>';
    }
    if(E.g?.moved){
      const b=E.formato==='historia'?.13:.06;
      html+='<rect x="'+(.06*g.W)+'" y="'+(b*g.H)+'" width="'+(.88*g.W)+'" height="'+((1-2*b)*g.H)+'"/>';
      if(E.g.snapX!=null)html+='<path d="M'+E.g.snapX+' 0V'+g.H+'"/>';
      if(E.g.snapY!=null)html+='<path d="M0 '+E.g.snapY+'H'+g.W+'"/>';
    }
    if(guias._ultimo!==html){guias.innerHTML=html;guias._ultimo=html;}
  }
  function imanes(G){
    const {geo:g,obj:o}=G, xf=o.st.xf,c=cajaDe(o,g),b=E.formato==='historia'?.13:.06;
    const cs=Math.abs(Math.cos(c.r)),sn=Math.abs(Math.sin(c.r));
    const ext=[(c.w*cs+c.h*sn)/2,(c.h*cs+c.w*sn)/2];
    ['x','y'].forEach((k,i)=>{
      const n=i?g.H:g.W,mid=i?c.cy:c.cx,margin=(i?b:.06)*n;
      const candidatos=[[n/2,0],[margin,-ext[i]],[n-margin,ext[i]]];
      for(const st of steps()) if(st!==o.st && st.on && st.engine==='texto')candidatos.push([n/2+(st.xf?.[k]||0)*n,0]);
      let mejor=7/g.k,delta=0,linea=null;
      for(const [guia,offset] of candidatos){const d=guia-mid-offset;if(Math.abs(d)<mejor){mejor=Math.abs(d);delta=d;linea=guia;}}
      xf[k]+=delta/n;G[i?'snapY':'snapX']=linea;
    });
  }
  function seguirCamino(e,fase){
    if(grupo!=='trazo'||!activo || !enEdit())return false;
    const g=geo();if(!g)return false;
    if(fase==='inicio'){
      if(caminoEnCurso)return true;
      caminoEnCurso={id:e.pointerId,pts:[]};area().setPointerCapture(e.pointerId);
    }
    const pen=caminoEnCurso;if(!pen||pen.id!==e.pointerId)return false;
    e.preventDefault();e.stopPropagation();
    const c=txtCaja(activo,g.W,g.H),[x,y]=toPx(g,e),dx=x-c.cx,dy=y-c.cy,fs=.085*g.S*(activo.xf?.s||1),p=activo.params;
    const v=(-dx*Math.sin(c.r)+dy*Math.cos(c.r))/(fs*(p.alto||1)),u=(dx*Math.cos(c.r)+dy*Math.sin(c.r))/(fs*(p.ancho||1))-(p.inclina||0)*v;
    // Empezar cerca de un camino existente dobla ese tramo; empezar fuera lo reemplaza.
    if(fase==='inicio' && p.camino?.length>2){
      let cerca=16/(fs*g.k), indice=-1;
      p.camino.forEach(([x,y],i)=>{const d=Math.hypot(x-u,y-v);if(d<cerca){cerca=d;indice=i;}});
      if(indice>=0){pen.base=p.camino;pen.indice=indice;pen.u=u;pen.v=v;}
    }
    if(fase==='fin'){
      caminoEnCurso=null;
      if(e.type!=='pointercancel' && pen.pts.length>1){editarCartel({camino:pen.pts,curva:0});grupo='';panelCartel();}
    }else if(pen.base){
      const radio=Math.max(2,Math.ceil(pen.base.length*.14));
      pen.pts=pen.base.map(([x,y],i)=>{const d=Math.abs(i-pen.indice)/radio,w=d<1?(1+Math.cos(d*Math.PI))/2:0;return [x+w*(u-pen.u),y+w*(v-pen.v)];});
    }else{
      const prev=pen.pts.at(-1);
      if(pen.pts.length<2048 && (!prev||Math.hypot(prev[0]-u,prev[1]-v)*fs*g.k>3))pen.pts.push([+u.toFixed(3),+v.toFixed(3)]);
    }
    pintarMarco();return true;
  }

  let barra, marco, acciones, tira, texto, fondoBox;
  function build() {
    const a = area();
    if (!a || barra) return;
    // la barra: deshacer y rehacer · AÑADIR y DIBUJAR · pantalla completa (en pantalla completa: SALIR)
    barra = document.createElement('div');
    barra.id = 'estudioBarra';
    barra.setAttribute('role', 'toolbar');
    barra.setAttribute('aria-label', 'Estudio');
    barra.innerHTML =
      `<div class="es-b-izq"><button type="button" class="es-chip es-ico" id="estudioDeshacer" aria-label="Deshacer" disabled>${ICON.deshacer}</button>` +
      `<button type="button" class="es-chip es-ico" id="estudioRehacer" aria-label="Rehacer" disabled>${ICON.rehacer}</button></div>` +
      `<div class="es-b-centro"><button type="button" class="es-chip es-pri" id="estudioMas" aria-expanded="false">${ICON.mas}<span>AÑADIR</span></button>` +
      `<button type="button" class="es-chip es-pri" id="estudioDibujar" aria-pressed="false">${ICON.lapiz}<span>DIBUJAR</span></button></div>` +
      `<div class="es-b-der"><button type="button" class="es-chip es-ico" id="estudioPleno" aria-label="Pantalla completa">${ICON.pleno}</button>` +
      `<button type="button" class="es-chip" id="estudioSalir" aria-label="Salir de pantalla completa">${ICON.cerrar}<span>SALIR</span></button></div>`;
    document.body.appendChild(barra);
    marco = document.createElement('div');
    marco.id = 'estudioMarco';
    marco.innerHTML = ['nw', 'ne', 'se', 'sw'].map(k => `<i class="es-asa" data-asa="${k}"></i>`).join('');
    a.appendChild(marco);
    // las acciones de lo elegido en el lienzo, pegadas a su contorno
    acciones = document.createElement('div');
    acciones.id = 'estudioAcciones';
    acciones.innerHTML =
      `<button type="button" class="es-chip" data-ac="texto">${ICON.letra}<span>TEXTO</span></button>` +
      `<button type="button" class="es-chip" data-ac="ajustes">${ICON.ajustes}<span>AJUSTES</span></button>` +
      `<button type="button" class="es-chip es-peligro" data-ac="borrar">${ICON.borrar}<span>BORRAR</span></button>`;
    a.appendChild(acciones);
    texto = document.createElement('div');
    texto.id = 'estudioTexto';
    texto.hidden = true;
    document.body.appendChild(texto);   // (fijo en la pantalla: en el teléfono, pegado arriba del teclado)
    tira = document.createElement('div');
    tira.id = 'estudioTira';
    tira.setAttribute('role', 'list');
    document.body.appendChild(tira);
    const hud = $('editHUD');
    if (hud && !hud.querySelector('.es-asa-hoja')) { const h = document.createElement('i'); h.className = 'es-asa-hoja'; hud.insertBefore(h, hud.firstChild); }
    construirFondo();
    // las teclas de añadir: VENTANA y TEXTO junto a las demás, y todas en el orden de lo más común a lo menos
    const row = document.querySelector('#editHUD .edit-add-row');
    if (row && !$('btnEditAddVentana')) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'edit-add-btn'; b.id = 'btnEditAddVentana'; b.textContent = '+ CAPA VENTANA';
      row.appendChild(b);
      b.addEventListener('click', addVentana);
    }
    if (row && !$('btnEditAddTexto')) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'edit-add-btn'; b.id = 'btnEditAddTexto'; b.textContent = '+ CAPA TEXTO';
      row.appendChild(b);
      b.addEventListener('click', () => addTexto());
    }
    // (rótulos de sección de la consola de la computadora; en el teléfono cada hoja es una sola cosa)
    const list = $('editLayersList');
    if (list && !hud.querySelector('.es-sec-capas')) { const s = document.createElement('div'); s.className = 'es-sec es-sec-capas'; s.textContent = 'CAPAS'; hud.insertBefore(s, list); }
    if (row && !hud.querySelector('.es-sec-anadir')) { const s = document.createElement('div'); s.className = 'es-sec es-sec-anadir'; s.textContent = 'AÑADIR'; hud.insertBefore(s, row); }
    wire();
    style();
  }
  // El FONDO: la cámara y el archivo (las teclas de siempre, con su nombre), las texturas, los colores y, aparte,
  // los visuales de sonido.
  function construirFondo() {
    const hud = $('editHUD'), row = hud && hud.querySelector('.edit-source-row');
    if (!hud || $('estudioFondo')) return;
    fondoBox = document.createElement('div');
    fondoBox.id = 'estudioFondo';
    fondoBox.innerHTML = `<div class="es-sec">FONDO</div>` + htmlEncuadre() + `<div class="es-fondo-main"></div><div class="es-fondo-tex" role="list" aria-label="Texturas"></div>` +
      `<div class="es-fondo-col" role="list" aria-label="Colores">` +
      COLORES_FONDO.map(([n, c]) => `<button type="button" class="es-fondo-c" data-color="${c}" aria-label="Color ${n}" style="--c:${c}"></button>`).join('') +
      `<label class="es-fondo-c es-fondo-otro" aria-label="Otro color"><input type="color" value="#2e5eae" tabindex="-1"></label></div>` +
      `<div class="es-fondo-son"></div>`;
    hud.insertBefore(fondoBox, row || $('editLayersList'));
    const main = fondoBox.querySelector('.es-fondo-main'), son = fondoBox.querySelector('.es-fondo-son');
    const pon = (id, html, host) => { const b = $(id); if (b) { b.innerHTML = html; host.appendChild(b); } };
    pon('editSrcCam', `${ICON.camara}<span>CÁMARA</span>`, main);
    pon('editSrcPhoto', `${ICON.foto}<span>FOTO O VIDEO</span>`, main);
    const v = $('editSrcVideo'); if (v) { v.classList.add('es-oculta'); main.appendChild(v); }   // (hace lo mismo que FOTO: el selector acepta las dos)
    // los visuales de sonido, juntos detrás de una tecla (en la computadora, a la vista)
    const sonido = document.createElement('button');
    sonido.type = 'button'; sonido.className = 'edit-src-pill es-sonido'; sonido.id = 'estudioSonido'; sonido.setAttribute('aria-expanded', 'false');
    sonido.innerHTML = `${svg(`<path d="M9 17V6l10-2v11" ${L}/><circle cx="6.5" cy="17" r="2.5" ${L}/><circle cx="16.5" cy="15" r="2.5" ${L}/>`)}<span>SONIDO</span>`;
    main.appendChild(sonido);
    sonido.addEventListener('click', () => { const on = !fondoBox.classList.contains('es-son-abierto'); fondoBox.classList.toggle('es-son-abierto', on); sonido.setAttribute('aria-expanded', String(on)); });
    pon('editSrcAudio', 'AUDIO', son); pon('editSrcSono', 'SONO', son); pon('editSrcWmp', 'ESCENAS', son);   // (textos v137: «WMP» → «escenas»)
    const sens = $('editAudioSens'); if (sens) fondoBox.appendChild(sens);
    if (row) row.classList.add('es-oculta');
    pintarTexturasFondo();
  }
  async function pintarTexturasFondo() {
    if (!fondoBox) return;
    let list = [];
    try { if (window.flipTexturas && flipTexturas.list) list = await flipTexturas.list(); } catch (_) { list = []; }
    E.texList = list;
    const box = fondoBox.querySelector('.es-fondo-tex');
    box.innerHTML = list.map(c => `<button type="button" class="es-fondo-t" role="listitem" data-tex-id="${+c.id}" aria-label="Textura ${escapar(c.nombre || '')}"` +
      (c.thumb ? ` style="--img:url(${c.thumb})"` : '') + `><span>${escapar(String(c.nombre || '').slice(0, 10))}</span></button>`).join('');
    box.hidden = !list.length;
    marcarFondo();
  }
  function marcarFondo() {
    if (!fondoBox) return;
    const f = fuente();
    fondoBox.querySelectorAll('.es-fondo-t').forEach(b => b.classList.toggle('es-on', (f.type === 'textura' && +b.dataset.texId === +f.id) || (f.type === 'photo' && E.escaneoId != null && +b.dataset.texId === +E.escaneoId)));
    marcarEncuadre();
    fondoBox.querySelectorAll('.es-fondo-c[data-color]').forEach(b => b.classList.toggle('es-on', f.type === 'color' && String(f.color).toLowerCase() === b.dataset.color));
    const otro = fondoBox.querySelector('.es-fondo-otro');
    if (otro) otro.classList.toggle('es-on', f.type === 'color' && !COLORES_FONDO.some(([, c]) => c === String(f.color).toLowerCase()));
    const ph = $('editSrcPhoto'); if (ph) ph.classList.toggle('active', f.type === 'photo' || f.type === 'video');
    const son = /^(audio|sono|wmp)$/.test(f.type);
    const sens = $('editAudioSens'); if (sens) sens.classList.toggle('es-ver', son);
    const sk = $('estudioSonido'); if (sk) sk.classList.toggle('active', son);
    if (son) { fondoBox.classList.add('es-son-abierto'); if (sk) sk.setAttribute('aria-expanded', 'true'); }
  }

  // ── Estilos ─────────────────────────────────────────────────────────────────
  function style() {
    if ($('estudioTactoCss')) return;
    const css = document.createElement('style');
    css.id = 'estudioTactoCss';
    const F = 'var(--si-fuente, var(--font-ui, system-ui, sans-serif))';
    css.textContent = `
body[data-tab="edit"] #editArea { touch-action: none; }
.es-oculta { display:none !important; }
/* ── Piezas comunes ── */
.es-chip { box-sizing:border-box; min-width:40px; height:40px; padding:0 13px; border:0; border-radius:999px; display:inline-flex; align-items:center; justify-content:center; gap:6px; flex:0 0 auto;
  background:rgba(22,24,18,.72); color:#f6f1e3; font:800 11px/1 ${F}; letter-spacing:.06em; white-space:nowrap; cursor:pointer; -webkit-tap-highlight-color:transparent; }
.es-chip svg { width:20px; height:20px; display:block; flex:0 0 auto; }
.es-chip.es-ico { padding:0; width:40px; }
.es-chip:disabled { opacity:.32; cursor:default; }
.es-chip:active:not(:disabled) { transform:scale(.94); }
.es-chip.es-on, .es-chip[aria-pressed="true"], .es-chip[aria-expanded="true"] { background:var(--si-acento, #008048); color:var(--si-sobre-acento, #fff5e4); }
#estudioBarra { display:none; position:fixed; z-index:21; left:0; right:var(--es-tira-r, 0px); bottom:calc(var(--es-tira-b, 104px) + var(--es-tira-h, 70px)); height:var(--es-barra-h, 52px);
  box-sizing:border-box; padding:0 8px; align-items:center; justify-content:space-between; gap:6px; background:var(--si-fondo, #ece6d7); }
body[data-tab="edit"] #estudioBarra { display:flex; }
#estudioBarra > div { display:flex; align-items:center; gap:6px; }
#estudioBarra .es-chip:not(.es-on):not([aria-pressed="true"]):not([aria-expanded="true"]) { background:var(--si-tecla, rgba(32,38,26,.1)); color:var(--si-tinta, #20261a); }
#estudioBarra .es-chip.es-pri { height:40px; padding:0 15px; font-size:11.5px; }
#estudioBarra .es-chip.es-pri:not([aria-pressed="true"]):not([aria-expanded="true"]) { background:var(--si-tinta, #20261a); color:var(--si-fondo, #f2ecdd); }
#estudioSalir { display:none !important; }
body.es-pleno #estudioSalir { display:inline-flex !important; }
body.es-pleno :is(#estudioPleno, #estudioMas, #estudioDibujar) { display:none !important; }
body.es-dibujando :is(#estudioPleno, #estudioMas) { visibility:hidden; }
#estudioMarco { position:absolute; left:0; top:0; display:none; pointer-events:none; z-index:3; border:1.5px solid #fff; box-shadow:0 0 0 1px rgba(0,0,0,.55), inset 0 0 0 1px rgba(0,0,0,.35); transform-origin:50% 50%; }
#estudioMarco.es-ver { display:block; }
#estudioMarco .es-asa { position:absolute; width:22px; height:22px; margin:-11px 0 0 -11px; border-radius:50%; background:#fff; box-shadow:0 0 0 1.5px rgba(0,0,0,.6); pointer-events:auto; touch-action:none; }
#estudioMarco .es-asa[data-asa="nw"] { left:0; top:0; } #estudioMarco .es-asa[data-asa="ne"] { left:100%; top:0; }
#estudioMarco .es-asa[data-asa="se"] { left:100%; top:100%; } #estudioMarco .es-asa[data-asa="sw"] { left:0; top:100%; }
#estudioMarco .es-asa[data-asa="nw"], #estudioMarco .es-asa[data-asa="se"] { cursor:nwse-resize; }
#estudioMarco .es-asa[data-asa="ne"], #estudioMarco .es-asa[data-asa="sw"] { cursor:nesw-resize; }
#estudioAcciones { position:absolute; left:0; top:0; display:none; gap:6px; z-index:4; }
#estudioAcciones.es-ver { display:flex; }
#estudioAcciones .es-chip { height:38px; padding:0 12px; background:rgba(20,22,16,.86); box-shadow:0 4px 14px rgba(0,0,0,.28); }
#estudioAcciones .es-chip[hidden] { display:none; }
#estudioAcciones .es-peligro { color:#ffb4a6; }
body.es-gesto #estudioAcciones { opacity:0; transition:opacity .1s; }
#estudioTexto { position:fixed; z-index:60; box-sizing:border-box; }
#estudioTexto[hidden] { display:none; }
/* la tira de letras y LISTO, bajo el campo */
#estudioTexto .es-campo-fila { display:flex; gap:8px; align-items:stretch; }
#estudioTexto .es-campo-fila textarea { flex:1 1 auto; min-width:0; }
#estudioTexto .es-letra { display:flex; gap:5px; margin-top:8px; overflow-x:auto; scrollbar-width:none; padding:2px; align-items:center; }
#estudioTexto .es-letra .es-fam { padding:0 10px; flex:1 0 auto; }
#estudioTexto .es-letra .es-fam span { font-size:14px; }
#estudioTexto .es-letra .es-fam-puntos { height:13px; }
@media (max-width: 370px) { #estudioTexto .es-letra .es-fam { padding:0 7px; } #estudioTexto .es-letra .es-fam span { font-size:12.5px; } #estudioTexto .es-letra .es-fam-puntos { height:11px; } }
#estudioTexto .es-letra::-webkit-scrollbar { display:none; }
#estudioTexto .es-fam, #estudioTexto .es-listo { height:44px; background:rgba(20,22,16,.88); color:#f6f1e3; box-shadow:0 4px 14px rgba(0,0,0,.28); }
#estudioTexto .es-listo { flex:0 0 auto; height:auto; min-height:44px; padding:0 14px; background:var(--si-acento, #008048); color:var(--si-sobre-acento, #fff5e4); }
.es-fam { flex:0 0 auto; box-sizing:border-box; min-width:44px; height:44px; padding:0 12px; border:0; border-radius:999px; display:inline-flex; align-items:center; justify-content:center; cursor:pointer;
  background:var(--si-tecla, rgba(32,38,26,.1)); color:var(--si-tinta, #20261a); -webkit-tap-highlight-color:transparent; }
.es-fam span { font-size:16px; line-height:1; white-space:nowrap; color:inherit; letter-spacing:0; }
.es-fam-puntos { display:block; height:16px; width:auto; background:currentColor; -webkit-mask:var(--m) center/contain no-repeat; mask:var(--m) center/contain no-repeat; }
.es-fam.es-on, #estudioTexto .es-fam.es-on { background:var(--si-acento, #008048); color:var(--si-sobre-acento, #fff5e4); }
.es-fam:active { transform:scale(.95); }
/* los mandos del texto (su hoja, o bajo su fila en la computadora) */
.es-texto-panel { display:flex; flex-direction:column; gap:8px; margin:2px 0 6px; padding:3px 0; }
.es-tp-fams .es-fam { padding:0 10px; flex:1 0 auto; } .es-tp-fams .es-fam span { font-size:14px; } .es-tp-fams .es-fam-puntos { height:13px; }
.es-tp-fila { display:flex; gap:6px; align-items:center; overflow-x:auto; scrollbar-width:none; padding:2px 1px; }
.es-tp-fila::-webkit-scrollbar { display:none; }
#editHUD #editLayersList .es-tp-colores .es-fondo-c { width:44px; height:44px; flex:0 0 auto; }   /* (blanco de toque de 44) */
.es-tp-colores { padding:6px 4px; }
.es-seg { display:inline-flex; flex:0 0 auto; gap:4px; padding:0; border-radius:999px; background:none; }
.es-seg-b { box-sizing:border-box; min-width:44px; height:44px; padding:0 12px; border:0; border-radius:999px; background:transparent; color:var(--si-tinta, #20261a); display:inline-flex; align-items:center; justify-content:center; gap:6px;
  font:800 10.5px/1 var(--si-fuente, var(--font-ui, system-ui, sans-serif)); letter-spacing:.05em; white-space:nowrap; cursor:pointer; -webkit-tap-highlight-color:transparent; }
.es-seg-b svg { width:20px; height:20px; display:block; }
.es-seg-b span { color:inherit; }
.es-seg-b.es-on { background:var(--si-acento, #008048); color:var(--si-sobre-acento, #fff5e4); }
.es-seg-ancho { flex:1 1 auto; } .es-seg-ancho .es-seg-b { flex:1 1 0; }
.es-tp-may { height:44px !important; }
.es-tp-des { display:grid; grid-template-columns:96px minmax(0,1fr); align-items:center; gap:8px; min-height:40px; font:800 10px/1 var(--si-fuente, var(--font-ui, system-ui, sans-serif)); letter-spacing:.08em; color:var(--si-tinta, #20261a); }
.es-tp-des input { width:100%; height:36px; margin:0; accent-color:var(--si-acento, #008048); }
/* el encuadre de la imagen (en FONDO) */
#estudioFondo .es-fondo-enc { display:flex; flex-direction:column; gap:6px; }
#estudioFondo .es-fondo-enc[hidden] { display:none; }
.es-enc-fila { display:flex; gap:6px; align-items:center; }
.es-enc-fila .es-seg { flex:1 1 auto; } .es-enc-fila .es-seg .es-seg-b { flex:1 1 0; }
#estudioFondo .es-enc-girar { height:44px; background:var(--si-tecla, rgba(32,38,26,.1)); color:var(--si-tinta, #20261a); }
.es-enc-formatos { overflow-x:auto; scrollbar-width:none; padding:1px; }
.es-enc-formatos::-webkit-scrollbar { display:none; }
.es-enc-formatos .es-formato { flex:0 0 auto; height:44px; padding:0 11px; background:var(--si-tecla, rgba(32,38,26,.1)); }
.es-enc-formatos .es-formato i { display:block; box-sizing:border-box; border:1.6px solid currentColor; border-radius:2px; }
#estudioTexto :is(input, textarea) { box-sizing:border-box; width:100%; margin:0; padding:10px 12px; border:0; border-radius:14px; outline:none; resize:none;
  background:rgba(250,246,236,.97); color:#20261a; font:700 16px/1.3 ${F}; letter-spacing:.02em; box-shadow:0 0 0 2px var(--si-acento, #008048), 0 8px 24px rgba(0,0,0,.35); }
/* FONDO */
#estudioFondo { display:flex; flex-direction:column; gap:8px; }
#estudioFondo .es-fondo-main { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
#estudioFondo { gap:6px; }
#estudioFondo .es-fondo-main { grid-template-columns:1fr 1.3fr 1fr; gap:6px; }
#estudioFondo .es-fondo-main .edit-src-pill { display:flex; align-items:center; justify-content:center; gap:6px; min-width:0; min-height:42px !important; padding:0 6px !important; font-size:10.5px !important; letter-spacing:.04em !important; white-space:nowrap; }
#estudioFondo:not(.es-son-abierto) .es-fondo-son { display:none; }
html:not(.es-movil) #estudioFondo .es-fondo-son { display:flex; }
html:not(.es-movil) #estudioSonido { display:none !important; }
html:not(.es-movil) #estudioFondo .es-fondo-main { grid-template-columns:1fr 1.3fr; }
#estudioFondo .es-fondo-main .edit-src-pill svg { width:20px; height:20px; flex:0 0 auto; }
#estudioFondo .es-fondo-tex { display:flex; gap:8px; overflow-x:auto; scrollbar-width:none; padding:2px; }
#estudioFondo .es-fondo-tex[hidden] { display:none; }
#editHUD #estudioFondo .es-fondo-t { flex:0 0 auto; position:relative; width:58px; height:58px; min-height:0; padding:0; border:0; border-radius:12px !important; background:var(--img, none) center/cover, #2a2924 !important; box-shadow:0 0 0 1px rgba(0,0,0,.2) !important; cursor:pointer; overflow:hidden; }
#editHUD #estudioFondo .es-fondo-t span { position:absolute; left:0; right:0; bottom:0; padding:2px 3px 3px; background:linear-gradient(transparent, rgba(0,0,0,.6)) !important; color:#fff !important; font:800 7.5px/1 ${F} !important; letter-spacing:.04em; text-align:center; white-space:nowrap; overflow:hidden; text-overflow:clip; }
#editHUD :is(#estudioFondo, #editLayersList) :is(.es-fondo-t, .es-fondo-c).es-on { box-shadow:0 0 0 3px var(--si-acento, #008048), 0 0 0 5px #fff !important; }
#estudioFondo .es-fondo-col { display:flex; gap:7px; overflow-x:auto; scrollbar-width:none; padding:5px 4px; }
#editHUD :is(#estudioFondo, #editLayersList) .es-fondo-c { flex:0 0 auto; width:32px; height:32px; min-height:0; padding:0; border:0; border-radius:50% !important; background:var(--c) !important; box-shadow:0 0 0 1px rgba(0,0,0,.25) !important; cursor:pointer; position:relative; }
#editHUD #estudioFondo .es-fondo-otro { display:block; background:conic-gradient(#d23b2f, #f1cd3b, #2f9457, #2e5eae, #ee86b4, #d23b2f) !important; }
#editHUD :is(.edit-src-pill, .es-chip, .edit-layer-row button) span { color:inherit !important; }
.es-fondo-otro input { position:absolute; inset:0; width:100%; height:100%; opacity:0; border:0; padding:0; cursor:pointer; }
#estudioFondo .es-fondo-son { display:flex; gap:6px; }
#estudioFondo .es-fondo-son .edit-src-pill { flex:1; min-height:34px !important; font-size:9.5px !important; opacity:.85; }
#editAudioSens:not(.es-ver) { display:none !important; }
#editAudioSens.es-ver { display:flex !important; }
.es-sec { display:none; }
.es-extra { display:flex; flex-wrap:wrap; gap:6px; margin:2px 0 4px; }
.es-extra .es-chip { height:38px; background:var(--si-tecla, rgba(32,38,26,.1)); color:var(--si-tinta, #20261a); }
.es-extra .es-chip.es-on, .es-extra .es-chip[aria-pressed="true"] { background:var(--si-acento, #008048); color:var(--si-sobre-acento, #fff5e4); }
.es-texto-panel { display:flex; flex-wrap:wrap; align-items:center; gap:7px; margin:2px 0 4px; padding:3px; }
#editHUD #editLayersList .es-texto-panel .es-fondo-c { width:30px; height:30px; }
.edit-layer-row .edit-layer-bypass svg, .edit-layer-row .edit-layer-btn svg { width:18px; height:18px; display:block; margin:auto; }
.edit-add-btn .es-carta { display:none; }
.es-fila-mini { display:block; flex:0 0 auto; width:40px; height:40px; border-radius:7px; background:#15170f; box-shadow:0 0 0 1px rgba(0,0,0,.2); }
.edit-layer-row.bypassed .es-fila-mini { opacity:.4; }
/* ── Teléfono ── */
#estudioTira { display:none; position:fixed; left:0; right:var(--es-tira-r, 0px); bottom:var(--es-tira-b, 104px); height:var(--es-tira-h, 70px); z-index:20; box-sizing:border-box;
  padding:5px 10px; gap:8px; align-items:flex-start; overflow-x:auto; overflow-y:hidden; scrollbar-width:none; background:var(--si-fondo, #ece6d7); touch-action:pan-x; }
html.es-movil body[data-tab="edit"]:not(.es-pleno):not(.es-dibujando) #estudioTira { display:flex; }
.es-tile { flex:0 0 auto; width:48px; display:flex; flex-direction:column; align-items:center; gap:0; padding:0; border:0; background:none; cursor:pointer; touch-action:none; -webkit-tap-highlight-color:transparent; position:relative; }
.es-tile canvas { display:block; width:46px; height:46px; border-radius:10px; background:#15170f; box-shadow:0 0 0 1px rgba(0,0,0,.22); }
.es-tile.es-on canvas { box-shadow:0 0 0 3px var(--si-acento, #008048); }
.es-tile.es-apagada canvas { opacity:.3; }
.es-tile.es-apagada::after { content:''; position:absolute; left:6px; top:22px; width:38px; height:2px; background:var(--si-tinta, #20261a); transform:rotate(-38deg); }
.es-tile span { position:absolute; left:1px; right:1px; bottom:1px; padding:6px 1px 3px; border-radius:0 0 10px 10px; overflow:hidden; white-space:nowrap; text-align:center; pointer-events:none;
  background:linear-gradient(transparent, rgba(0,0,0,.72)); font:800 7.5px/1 ${F}; letter-spacing:.04em; color:#fff; }
.es-tile.es-arrastre { z-index:2; opacity:.85; transition:none; }
.es-tile.es-fuente { margin-right:6px; }
.es-tile.es-fuente::before { content:''; position:absolute; right:-8px; top:5px; height:36px; width:1.5px; background:rgba(60,55,40,.22); }
html.es-movil body[data-tab="edit"] #editArea { bottom:calc(var(--es-tira-b, 104px) + var(--es-tira-h, 70px) + var(--es-barra-h, 52px) + var(--es-hoja-h, 0px)) !important; right:var(--es-tira-r, 0px) !important; }
html.es-movil body[data-tab="edit"] #editHUD { display:none !important; bottom:calc(var(--es-tira-b, 104px) + var(--es-tira-h, 70px) + var(--es-barra-h, 52px)) !important; right:var(--es-tira-r, 0px) !important;
  max-height:40vh !important; border-radius:18px 18px 0 0 !important; z-index:19 !important; padding:4px 12px 10px !important; gap:8px !important; }
html.es-movil body[data-tab="edit"] #editHUD[data-hoja]:not([data-hoja=""]) { display:flex !important; }
html.es-movil #editHUD .es-asa-hoja { display:block; align-self:center; flex:0 0 auto; width:38px; height:4px; margin:4px 0 2px; border-radius:2px; background:rgba(60,55,40,.28); }
.es-asa-hoja { display:none; }
html.es-movil #editHUD:not([data-hoja="fondo"]) #estudioFondo { display:none !important; }
html.es-movil #editHUD #estudioFondo .es-sec { display:none; }
html.es-movil #editHUD:not([data-hoja="capa"]):not([data-hoja="dibujo"]) #editLayersList { display:none !important; }
html.es-movil #editHUD:not([data-hoja="mas"]) .edit-add-row { display:none !important; }
html.es-movil #editLayersList > :is(.edit-layer-row, .es-extra):not(.es-elegida) { display:none !important; }
html.es-movil #editLayersList > .edit-layer-row { border:0 !important; padding:2px 0 !important; gap:6px !important; flex-wrap:nowrap; background:none !important; }
html.es-movil #editLayersList > .edit-layer-row .edit-layer-name { flex:1 1 0; min-width:0; font-size:0 !important; }
html.es-movil #editLayersList > .edit-layer-row button { min-width:40px !important; height:40px; min-height:40px !important; padding:0 11px !important; font:800 10.5px/1 ${F} !important; letter-spacing:.05em !important; border-radius:999px !important;
  display:inline-flex; align-items:center; justify-content:center; gap:5px; }
html.es-movil #editLayersList > .edit-layer-row .edit-layer-bypass { padding:0 !important; width:40px; }
html.es-movil #editLayersList > .edit-layer-row .edit-layer-btn.remove svg { width:17px; height:17px; margin:0; }
html.es-movil .trazo-panel :is([data-tz="mover"], [data-tz="deshacer"], [data-tz="fondo"]) { display:none !important; }
html.es-movil #editHUD .edit-add-row { display:grid !important; grid-template-columns:repeat(5, 1fr); gap:6px; }
html.es-movil #editHUD .edit-add-row .edit-add-btn { display:flex; flex-direction:column; align-items:center; gap:4px; min-width:0; min-height:0 !important; height:auto !important; padding:5px 1px 6px !important; font-size:8.5px !important; letter-spacing:.03em !important; }
html.es-movil #editHUD .edit-add-row .edit-add-btn[hidden] { display:none !important; }
html.es-movil .tex-capa-panel [data-tex-capa="modo"][data-val="fondo"]:not(.active) { display:none !important; }
.edit-add-btn .es-carta { display:none; }
:is(html.es-movil, html) #editHUD .edit-add-row .edit-add-btn .es-carta { display:block; width:52px; height:52px; border-radius:10px; background:#15170f; }
html.es-movil #editHUD .edit-add-row .edit-add-btn .es-carta.es-carta { width:46px; height:46px; }
/* dibujar en el teléfono: las herramientas en el sitio de la tira y del pupitre; la barra y el lienzo, quietos */
html.es-movil body.es-dibujando:not(.es-pleno) :is(#shellTop, #modeDeck, #barEdit) { visibility:hidden !important; }
html.es-movil body[data-tab="edit"].es-dibujando:not(.es-pleno) #editArea { top:env(safe-area-inset-top, 0px) !important; bottom:calc(var(--es-tira-b, 104px) + var(--es-tira-h, 70px) + var(--es-barra-h, 52px)) !important; }
html.es-movil body[data-tab="edit"].es-dibujando:not(.es-pleno) #editHUD { display:flex !important; top:auto !important; bottom:0 !important; height:calc(var(--es-tira-b, 104px) + var(--es-tira-h, 70px)) !important;
  max-height:none !important; border-radius:0 !important; padding:6px 10px calc(6px + env(safe-area-inset-bottom, 0px)) !important; z-index:22 !important; box-sizing:border-box; overflow-y:auto !important; }
html.es-movil body.es-dibujando #editHUD > :not(#editLayersList) { display:none !important; }
html.es-movil body.es-dibujando #editHUD #editLayersList { display:flex !important; }
html.es-movil body.es-dibujando #editLayersList > :not(.trazo-panel) { display:none !important; }
html.es-movil body.es-dibujando #editLayersList > .trazo-panel { margin:0 !important; padding:0 !important; border:0 !important; }
html.es-movil body.es-dibujando .trazo-panel .trazo-fila { flex-wrap:nowrap !important; overflow-x:auto; scrollbar-width:none; }
html.es-movil body.es-dibujando .trazo-panel .edit-fam-panel { padding:2px 0 !important; margin:0 0 4px !important; border:0 !important; gap:5px !important; }
html.es-movil body.es-dibujando .trazo-panel .edit-fam-pill { flex:0 0 auto !important; min-width:60px !important; min-height:36px !important; height:36px !important; }
html.es-movil body.es-dibujando .trazo-panel .edit-mini-row { min-height:30px !important; margin:0 0 2px !important; }
html.es-movil body.es-dibujando .trazo-panel .edit-mini-row input[type="range"] { height:30px !important; }
html.es-movil body.es-dibujando .trazo-panel .trazo-tintas .edit-fam-pill { min-width:30px !important; }
body.es-gesto.es-dibujando #editHUD { opacity:.5; transition:opacity .12s; }
/* ── Computadora: la consola de siempre, en columna a la derecha; la barra bajo el lienzo ── */
html:not(.es-movil) body[data-tab="edit"] #editArea { left:0 !important; right:var(--es-panel-w, 392px) !important; bottom:calc(var(--es-tira-b, 104px) + var(--es-barra-h, 52px)) !important; }
html:not(.es-movil) #estudioBarra { right:var(--es-panel-w, 392px); bottom:var(--es-tira-b, 104px); }
html:not(.es-movil) #estudioMas { display:none !important; }   /* (en la computadora AÑADIR está a la vista en la consola) */
html[data-consola="cerrada"]:not(.es-movil) body[data-tab="edit"] #editArea, html[data-consola="cerrada"]:not(.es-movil) #estudioBarra { right:0 !important; }
html:not(.es-movil) body[data-tab="edit"] #editHUD { top:var(--shell-top, 52px) !important; bottom:var(--es-tira-b, 104px) !important; left:auto !important; right:0 !important;
  width:var(--es-panel-w, 392px) !important; height:auto !important; max-height:none !important; box-sizing:border-box; padding:10px 12px 14px !important; gap:8px !important;
  border-top:0 !important; border-left:1px solid rgba(90,80,50,.24) !important; box-shadow:-8px 0 16px rgba(70,60,30,.08) !important; }
html:not(.es-movil) .es-sec { display:block; margin:6px 0 0; font:800 10px/1 ${F}; letter-spacing:.14em; color:var(--si-tinta, var(--paper)); opacity:.6; }
/* (FONDO, AÑADIR y luego CAPAS: añadir queda arriba, a la vista, aunque los mandos de una capa sean largos) */
html:not(.es-movil) #editHUD > #estudioFondo { order:1; } html:not(.es-movil) #editHUD > .es-sec-anadir { order:2; } html:not(.es-movil) #editHUD > .edit-add-row { order:3; }
html:not(.es-movil) #editHUD > .es-sec-capas { order:4; } html:not(.es-movil) #editHUD > #editLayersList { order:5; } html:not(.es-movil) #editHUD > .edit-source-row { order:6; }
/* (dibujando, un solo modo: la consola enseña las capas con las herramientas arriba; FONDO y AÑADIR vuelven con LISTO) */
html:not(.es-movil) body.es-dibujando #editHUD > :is(#estudioFondo, .es-sec-anadir, .edit-add-row) { display:none !important; }
html:not(.es-movil) #editHUD .edit-add-row { display:grid !important; grid-template-columns:repeat(5, 1fr); gap:5px; }
html:not(.es-movil) #editHUD .edit-add-row .edit-add-btn { display:flex; flex-direction:column; align-items:center; gap:3px; min-width:0; min-height:0 !important; height:auto !important; padding:5px 1px 6px !important; font-size:8.5px !important; letter-spacing:.03em !important; }
html:not(.es-movil) #editHUD .edit-add-row .edit-add-btn[hidden] { display:none !important; }
html:not(.es-movil) #editHUD .edit-add-row .edit-add-btn .es-carta.es-carta { width:40px; height:40px; }
html:not(.es-movil) #editLayersList > .edit-layer-row { gap:5px !important; }
html:not(.es-movil) #editLayersList > .edit-layer-row button { min-width:34px !important; }
html:not(.es-movil) #editLayersList > .edit-layer-row.es-elegida { outline:2px solid var(--si-acento, #008048); outline-offset:-2px; }
html:not(.es-movil) #editHUD .edit-glitch-panel { grid-template-columns:1fr !important; }
body.es-sobre #editArea, body.es-sobre #editCanvas { cursor:move !important; }
/* ── Pantalla completa (para ver): el lienzo y, arriba, deshacer, rehacer y SALIR ── */
html body[data-tab="edit"].es-pleno #editArea { position:fixed !important; inset:0 !important; z-index:45 !important; background:#000 !important; }
body.es-pleno :is(#shellTop, #modeDeck, #estudioTira, #barEdit) { visibility:hidden !important; }
html body[data-tab="edit"].es-pleno #editHUD { display:none !important; }
body.es-pleno #editCanvas { box-shadow:none !important; border-radius:0 !important; }
html body.es-pleno #estudioBarra { top:calc(8px + env(safe-area-inset-top, 0px)); bottom:auto; left:8px; right:8px; z-index:46; background:none; padding:0; }
body.es-pleno #estudioBarra .es-chip { background:rgba(22,24,18,.66) !important; color:#f6f1e3 !important; }
/* ── Teléfono en horizontal: la tira en columna a la izquierda; la hoja y las herramientas, a la derecha ── */
html.es-movil.es-apaisado body[data-tab="edit"]:not(.es-pleno):not(.es-dibujando) #estudioTira { left:0; right:auto; top:0; bottom:var(--es-tira-b, 104px); width:66px; height:auto;
  flex-direction:column; align-items:center; overflow-x:hidden; overflow-y:auto; padding:8px 6px; }
html.es-movil.es-apaisado .es-tile.es-fuente { margin:0 0 6px; }
html.es-movil.es-apaisado .es-tile.es-fuente::before { right:auto; left:8px; top:auto; bottom:-5px; width:34px; height:1.5px; }
html.es-movil.es-apaisado #estudioBarra { left:66px; bottom:var(--es-tira-b, 0px); right:calc(var(--es-tira-r, 0px) + var(--es-hoja-w, 0px)); }
html.es-movil.es-apaisado body[data-tab="edit"]:not(.es-pleno) #editArea { left:66px !important; bottom:calc(var(--es-tira-b, 0px) + var(--es-barra-h, 52px)) !important; right:calc(var(--es-tira-r, 0px) + var(--es-hoja-w, 0px)) !important; }
html.es-movil.es-apaisado body[data-tab="edit"]:not(.es-pleno) #editHUD { left:auto !important; right:var(--es-tira-r, 0px) !important; width:300px !important; top:46px !important; bottom:var(--es-tira-b, 0px) !important;
  max-height:none !important; border-radius:18px 0 0 0 !important; height:auto !important; }
html.es-movil.es-apaisado #editLayersList > .edit-layer-row { flex-wrap:wrap !important; }
html.es-movil.es-apaisado body[data-tab="edit"].es-dibujando:not(.es-pleno) #editArea { left:0 !important; top:0 !important; right:300px !important; bottom:var(--es-barra-h, 52px) !important; }
html.es-movil.es-apaisado body.es-dibujando #estudioBarra { left:0; right:300px; bottom:0; }
html.es-movil.es-apaisado body[data-tab="edit"].es-dibujando:not(.es-pleno) #editHUD { left:auto !important; right:0 !important; top:0 !important; bottom:0 !important; width:300px !important; height:auto !important; }
`;
    css.textContent += `
body.ct-editando #estudioBarra .es-chip.es-pri {padding-inline:7px;font-size:10px}
body.ct-editando #estudioBarra,body.ct-editando #estudioBarra >div{gap:3px}
#cartelRiel[hidden], #cartelRiel [hidden] {display:none!important}
#cartelRiel {box-sizing:border-box;min-width:0;width:100%;font:700 11px/1 Archivo,system-ui,sans-serif;color:var(--si-tinta,#24261b);background:var(--si-fondo,#f1eedf);padding:2px 8px 6px;border-block:1px solid currentColor;order:-5}
#cartelRiel button,#cartelRiel label {box-sizing:border-box;min-width:44px;min-height:44px;flex:none;border:0;background:var(--si-tecla,#e0ddca);color:inherit;font:inherit;line-height:1.12;border-radius:9px;padding:4px 10px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:3px}
#cartelRiel button[aria-pressed=true],#cartelRiel [data-cartel=guardar]{background:var(--si-tinta,#24261b);color:var(--si-fondo,#f1eedf)}
#cartelRiel .ct-cab {display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:4px}
#cartelRiel .ct-cab button {background:transparent;padding-inline:8px}
#cartelRiel .ct-cab [data-cartel=guardar]{background:var(--si-tinta,#24261b);padding-inline:16px}
.ct-cab strong {letter-spacing:.16em}
.ct-fichas,.ct-opciones {display:flex;gap:5px;overflow-x:auto;scrollbar-width:none;overscroll-behavior-x:contain}
#cartelRiel .ct-fichas button {flex:0 0 calc((100% - 20px)/4.38);flex-direction:column;font-size:10px;letter-spacing:.04em}
.ct-fichas b,.ct-opciones b {font:700 17px/1 Georgia,serif}
.ct-opciones {padding-top:4px}
#cartelRiel .ct-opciones button b {font-size:13px}
#cartelRiel input[type=range]{width:102px;height:44px;min-width:44px;margin:0;accent-color:var(--si-acento,#007f50)}
#cartelRiel input[type=color]{width:44px;height:44px;border:0;padding:0;background:none}
#cartelRiel label{padding-block:0}
#cartelRiel button[data-cartel^=ini-]{padding:3px;flex-direction:column;font-size:9px;min-width:65px}
#cartelRiel button[data-cartel^=ini-] canvas{width:56px;height:38px;border-radius:5px}
#cartelRiel #estudioTexto.es-de-texto {display:block;position:static!important;width:auto!important;box-shadow:none;padding:0;margin:0 0 4px}
#cartelRiel #estudioTexto .es-letra{margin:0;padding:0}
#cartelRiel:has(#estudioTexto.es-de-texto:not([hidden])) .ct-fichas{display:none}
#cartelRiel #estudioTexto textarea {min-height:44px;height:44px;line-height:1.1;border-radius:8px}
#cartelGuias{position:absolute;pointer-events:none;z-index:2;overflow:hidden}
#cartelGuias *{stroke:#fff;stroke-width:1.5;stroke-dasharray:5 4;fill:none;vector-effect:non-scaling-stroke;filter:drop-shadow(0 1px 1px #111)}
body.ct-editando #estudioAcciones{display:none!important}
body.ct-editando #estudioMarco{border:1px dashed #fff9;box-shadow:0 0 0 1px #10101055}
body.ct-editando #estudioMarco .es-asa{width:44px;height:44px;margin:-22px;background:radial-gradient(circle,#fff 0 5px,#222 6px,transparent 7px);box-shadow:none}
html.es-movil body.ct-editando #estudioMarco .es-asa{display:none}
html:not(.es-movil) body.ct-editando #editHUD{overflow-y:auto}
html.es-movil body[data-tab=edit].ct-editando :is(#estudioTira,#editHUD,#modeDeck,#barEdit,#shellTop){display:none!important}
html.es-movil body[data-tab=edit].ct-editando #cartelRiel{position:fixed;z-index:30;left:0;right:0;bottom:calc(48px + env(safe-area-inset-bottom,0px))}
html.es-movil body[data-tab=edit].ct-editando #estudioBarra{left:0;right:0;bottom:env(safe-area-inset-bottom,0px);height:48px}
html.es-movil body[data-tab=edit].ct-editando #estudioBarra button{min-width:44px;min-height:44px}
html.es-movil body[data-tab=edit].ct-editando #editArea{left:0!important;right:0!important;top:env(safe-area-inset-top,0px)!important;bottom:calc(48px + var(--ct-alto,150px) + env(safe-area-inset-bottom,0px))!important}
body:not([data-tab=edit]) #cartelRiel{display:none!important}
@media(max-height:540px) and (orientation:landscape){
  html.es-movil body[data-tab=edit].ct-editando #cartelRiel{left:auto;width:300px;top:0;bottom:48px;overflow:auto}
  html.es-movil body[data-tab=edit].ct-editando #editArea{right:300px!important;bottom:0!important}
  html.es-movil body[data-tab=edit].ct-editando #estudioBarra{left:auto;width:300px}
}
`;
    css.textContent += `
html.es-movil body.ct-editando #editArea {overflow:hidden}
#cartelRiel .ct-cab [data-cartel=vista]{font-size:10px;padding-inline:6px}
body[data-tab=edit].ct-teclado #cartelRiel{bottom:calc(48px + var(--ct-teclado))!important}
body[data-tab=edit].ct-teclado #estudioBarra{bottom:var(--ct-teclado)!important}
html.es-movil body[data-tab=edit].ct-teclado #editArea{bottom:calc(var(--ct-teclado) + 48px + var(--ct-alto))!important}
`;
    document.head.appendChild(css);
  }

  // ── Disposición del teléfono: la tira encima del pupitre (abajo, o a la izquierda de su columna en horizontal) ──
  function medir() {
    document.documentElement.classList.toggle('es-movil', movil());
    const deck = $('modeDeck'), st = document.documentElement.style;
    if (!deck) return;
    const root = { setProperty: (k, v) => { if (st.getPropertyValue(k) !== v) st.setProperty(k, v); } };   // (solo lo que cambia)
    const r = deck.getBoundingClientRect(), vw = innerWidth, vh = innerHeight;
    const lado = r.width && r.width < vw * 0.7 && r.height > vh * 0.5;   // pupitre en columna (horizontal)
    const dib = document.body.classList.contains('es-dibujando');
    // (al dibujar el pupitre se esconde pero guarda su sitio: lo que se mide es lo mismo)
    root.setProperty('--es-tira-b', lado || !r.height ? '0px' : Math.round(vh - r.top) + 'px');
    root.setProperty('--es-tira-r', lado ? Math.round(vw - r.left) + 'px' : '0px');
    root.setProperty('--es-tira-h', movil() ? (lado ? '64px' : '56px') : '0px');   // (la tira: miniaturas con su nombre dentro)
    root.setProperty('--es-barra-h', '48px');
    // la hoja abierta (teléfono) no tapa el lienzo: le quita sitio
    const apaisado = movil() && vw > vh;
    document.documentElement.classList.toggle('es-apaisado', apaisado);
    const hud = $('editHUD'), vis = hud && enEdit() && !dib && getComputedStyle(hud).display !== 'none', hr = vis ? hud.getBoundingClientRect() : null;
    const hv = hr ? Math.round(hr.height) : 0, hw = hr ? Math.round(hr.width) : 0;
    root.setProperty('--es-hoja-h', movil() && !E.pleno && !apaisado ? hv + 'px' : '0px');
    root.setProperty('--es-hoja-w', movil() && !E.pleno && apaisado ? hw + 'px' : '0px');
  }

  // ── La tira de miniaturas (teléfono) ─────────────────────────────────────────
  function tileCanvas(st) {
    let c = E.mini.tiles.get(st);
    if (!c) { c = document.createElement('canvas'); c.width = 92; c.height = 92; E.mini.tiles.set(st, c); }
    return c;
  }
  function srcCanvas() { if (!E.mini.src) { E.mini.src = document.createElement('canvas'); E.mini.src.width = E.mini.src.height = 92; } return E.mini.src; }
  // En la computadora las miniaturas van en las filas de capa de siempre (delante del nombre).
  function miniFilas() {
    const list = $('editLayersList'), s = steps();
    if (!list) return;
    list.querySelectorAll(':scope > .edit-layer-row').forEach(row => {
      const st = s[+(row.querySelector('[data-i]') || {}).dataset?.i];
      if (!st) return;
      const c = tileCanvas(st);
      if (c.parentNode !== row) { c.className = 'es-fila-mini'; row.insertBefore(c, row.querySelector('.edit-layer-name')); }
    });
  }
  function pintarTira() {
    if (!tira || !movil()) return;
    const list = steps(), frag = document.createDocumentFragment();
    const tile = (cls, label, aria, node) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'es-tile ' + cls; b.setAttribute('role', 'listitem'); b.setAttribute('aria-label', aria);
      b.appendChild(node);
      const s = document.createElement('span'); s.textContent = label; b.appendChild(s);
      return b;
    };
    const t = fuente().type;
    const f = tile('es-fuente' + (E.hoja === 'fondo' ? ' es-on' : ''), esImagen() ? FUENTES[t] : 'FONDO', 'Fondo: ' + (FUENTES[t] || t), srcCanvas());
    f.dataset.es = 'fuente';
    frag.appendChild(f);
    list.forEach((st, i) => {
      const b = tile((st === E.sel ? 'es-on' : '') + (st.on ? '' : ' es-apagada'), nombre(st), nombre(st) + (st.on ? '' : ' (oculta)'), tileCanvas(st));
      b.dataset.i = String(i);
      frag.appendChild(b);
    });
    tira.replaceChildren(frag);
  }
  // Las miniaturas se repintan cuatro veces por segundo desde el bucle de CAPAS (el resultado tras cada paso).
  function paso(src, ts) {
    if (E.pleno || !enEdit() || ts - E.mini.at < 250) { if (E.marcoSucio) pintarMarco(); return null; }
    const t0 = performance.now();
    E.mini.at = ts;
    if (!movil()) miniFilas();
    const sc = srcCanvas(); fit(sc, src);
    const list = steps(), idx = [];
    list.forEach((st, i) => { if (st.on && engines()[st.engine]) idx.push(i); });
    E.mini.idx = idx;
    pintarMarco();
    E.cost.n++; E.cost.sum += performance.now() - t0;
    return (n, c) => {
      const t1 = performance.now();
      const st = list[idx[n]];
      if (st) fit(tileCanvas(st), c);
      const ms = performance.now() - t1; E.cost.sum += ms; E.cost.max = Math.max(E.cost.max, ms);
    };
  }
  function fit(dst, src) {                                       // cubrir el cuadrado de la miniatura
    const x = dst.getContext('2d'), sw = src.width, sh = src.height;
    if (!sw || !sh) return;
    const k = Math.max(dst.width / sw, dst.height / sh), w = sw * k, h = sh * k;
    x.imageSmoothingEnabled = true;
    x.drawImage(src, (dst.width - w) / 2, (dst.height - h) / 2, w, h);
  }

  // ── Hojas (teléfono): capa elegida, añadir, fondo ───────────────────────────
  function hudHoja() {   // dibujando, la hoja son las herramientas; en pantalla completa no hay hoja
    const hud = $('editHUD');
    if (hud) hud.dataset.hoja = document.body.classList.contains('es-dibujando') ? 'dibujo' : E.pleno ? '' : E.hoja;
    const mas = $('estudioMas'); if (mas) mas.setAttribute('aria-expanded', String(E.hoja === 'mas'));
  }
  function hoja(h) {
    E.hoja = h || '';
    hudHoja();
    if (E.hoja === 'mas') cartas();
    if (E.hoja === 'fondo') { marcarFondo(); pintarTexturasFondo(); }
    pintarTira();
    sincAjustes();
    pintarMarco();
  }
  function sincAjustes() {
    const adj = $('deckAdjust');
    if (adj && movil() && enEdit()) adj.setAttribute('aria-pressed', String(!!E.hoja));
  }
  // Las tarjetas de «+»: cada una con su miniatura (pintada con el fondo de ahora) y su nombre, en el orden de lo
  // que se pone encima (dibujo, etiqueta, texto, ventana) a lo que cambia lo de abajo (filtros, textura).
  const CARTAS = [['btnEditAddTrazo', 'trazo', 'DIBUJO'], ['btnEditAddEtiqueta', 'etiqueta', 'ETIQUETA'], ['btnEditAddTexto', 'texto', 'TEXTO'], ['btnEditAddVentana', 'ventana', 'VENTANA'],
    ['btnEditAddIdentidad', 'identidad', 'IDENTIDAD'], ['btnEditAddCam', 'cam', 'FILTRO'], ['btnEditAddGlitch', 'glitch', 'GLITCH'], ['btnEditAddAscii', 'ascii', 'ASCII'], ['btnEditAddFlow', 'flowblob', 'FLOW'], ['btnEditAddTextura', 'textura', 'TEXTURA']];
  let cartasAt = 0;
  function cartas(forzar) {
    const row = document.querySelector('#editHUD .edit-add-row');
    if (!row) return;
    const orden = [];
    for (const [id, kind, label] of CARTAS) {
      const b = $(id);
      if (!b) continue;
      if (!b.querySelector('.es-carta')) { b.textContent = ''; const c = document.createElement('canvas'); c.className = 'es-carta'; c.width = c.height = 104; b.appendChild(c); const s = document.createElement('span'); s.textContent = label; b.appendChild(s); b.setAttribute('aria-label', 'Añadir ' + label); }
      b.dataset.esKind = kind;
      orden.push(b);
    }
    const ahora = [...row.children].filter(b => orden.includes(b));
    if (ahora.some((b, i) => b !== orden[i])) for (const b of orden) row.appendChild(b);   // (en orden, solo si hace falta)
    const now = performance.now();
    if (!forzar && now - cartasAt < 1500) return;
    cartasAt = now;
    const base = document.createElement('canvas'); base.width = base.height = 104;
    const src = E.mini.src || canvas();
    if (src && src.width) fit(base, src);
    for (const b of row.querySelectorAll('.edit-add-btn[data-es-kind]')) {
      const c = b.querySelector('.es-carta');
      try { muestra(b.dataset.esKind, base, c); } catch (_) { const x = c.getContext('2d'); x.drawImage(base, 0, 0); }
    }
  }
  function muestra(kind, base, out) {
    const x = out.getContext('2d'), W = out.width, H = out.height;
    x.save(); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; x.clearRect(0, 0, W, H);
    const eng = engines();
    if (kind === 'cam') { const pair = [document.createElement('canvas'), document.createElement('canvas')]; const r = _estudioCadena([{ engine: 'cam', params: { family: camFamily, variant: camVariant } }], base, { w: W, h: H }, null, performance.now(), null, pair); x.drawImage(r, 0, 0, W, H); }
    else if (kind === 'glitch') eng.glitch.renderStep(base, x, { glitch: glitchInicial() }, null, 400);
    else if (kind === 'ascii') eng.ascii.renderStep(base, x, Object.assign(_editDefaultAsciiParams(), { cols: 26 }), null, 0);
    else if (kind === 'flowblob') eng.flowblob.renderStep(base, x, _editDefaultFlowParams(), null, 0);
    else if (kind === 'etiqueta' && window.flipEtiqueta) flipEtiqueta.render(base, x, Object.assign(flipEtiqueta.defaults(), { mesa: 'IMAGEN', seed: 7, xf: { x: 0, y: 0, s: 0.7, r: -0.12 } }));
    else if (kind === 'texto') renderTexto(base, x, { t: 'Aa', c: '#ffffff', caja: false, xf: { x: 0, y: 0, s: 2.6, r: -0.1 } });
    else if ((kind === 'trazo' || kind === 'ventana') && window.flipTrazo) {
      const id = '__estudioCarta';
      flipTrazo.tacto.restore(id, []);
      if (kind === 'trazo') flipTrazo.tacto.restore(id, [{ b: 'neon', c: 8, z: 4, s: 3, dx: 0, dy: 0, p: [-0.34, 0.2, -0.2, -0.12, -0.04, 0.16, 0.1, -0.18, 0.26, 0.12, 0.34, -0.06] }]);
      else flipTrazo.tacto.restore(id, [{ b: 'ventana', f: true, c: 9, z: 3, s: 5, dx: 0, dy: 0, p: rectRedondo(0.66, 0.66, 0.12) }]);
      flipTrazo.render(base, x, { id, fondo: kind === 'ventana' }, null, 600);
      flipTrazo.tacto.restore(id, []);
    } else if (kind === 'textura' && window.flipTexturas && eng.textura) {
      eng.textura.renderStep(base, x, flipTexturas.capa.defaults(E.texList[0] ? E.texList[0].id : null), null, 0);
    } else if (kind === 'identidad' && idn()) idn().muestra(base, out);
    else x.drawImage(base, 0, 0, W, H);
    x.restore();
  }
  function glitchInicial() { return Object.assign(_editDefaultGlitchParams(), { chroma: 12, wave: 6 }); }
  function rectRedondo(w, h, r, n = 6) {        // un rectángulo de esquinas redondas, centrado, en lados cortos
    const pts = [], hw = w / 2, hh = h / 2;
    for (const [cx, cy, a0] of [[hw - r, -hh + r, -Math.PI / 2], [hw - r, hh - r, 0], [-hw + r, hh - r, Math.PI / 2], [-hw + r, -hh + r, Math.PI]])
      for (let k = 0; k <= n; k++) { const a = a0 + k / n * Math.PI / 2; pts.push(+(cx + Math.cos(a) * r).toFixed(4), +(cy + Math.sin(a) * r).toFixed(4)); }
    return pts;
  }

  // ── Elegir ───────────────────────────────────────────────────────────────────
  // elegir(capa, { obj, panel }): panel abre sus mandos. Sin capa, suelta. (Dibujar es aparte: DIBUJAR.)
  function elegir(st, o = {}) {
    const i = st ? stepIndex(st) : -1;
    E.sel = i >= 0 ? st : null;
    E.obj = E.sel && o.obj ? Object.assign({ st }, o.obj) : null;
    if(st?.engine==='texto' && !o.panel){E.obj={st,kind:'texto'};o={...o,obj:E.obj,panel:false};}
    let panel = null;
    if (E.sel && o.panel) panel = { i, kind: KIND[st.engine] };
    try { _editExpandedPanel = panel; } catch (_) {}
    setDibujando(!!(panel && panel.kind === 'trazo'));
    if (movil()) hoja(E.sel && !o.obj ? 'capa' : '');
    refrescar();
    pintarMarco();
  }
  // Los mandos que se abren solos al tocar la miniatura (los de la etiqueta son largos: esperan en AJUSTES;
  // la capa de dibujo no tiene mandos: se dibuja con DIBUJAR).
  const conPanel = st => !!st && st.engine !== 'etiqueta' && st.engine !== 'trazo';
  function setDibujando(on) {
    const was = document.body.classList.contains('es-dibujando');
    document.body.classList.toggle('es-dibujando', on);
    pintarDibujar();
    if (on && E.obj) E.obj = null;
    if (on && E.pleno) pleno(false);
    if (on !== was && movil()) { E.hoja = ''; }
    hudHoja();
    if (on !== was) requestAnimationFrame(medir);
  }
  function pintarDibujar() {
    const b = $('estudioDibujar'), on = document.body.classList.contains('es-dibujando');
    if (!b) return;
    b.setAttribute('aria-pressed', String(on));
    const html = on ? `${ICON.listo}<span>LISTO</span>` : `${ICON.lapiz}<span>DIBUJAR</span>`;
    if (b.dataset.html !== html) { b.innerHTML = html; b.dataset.html = html; }
  }
  function refrescar() { E.refrescando = 1; try { if (window._editRefresh) window._editRefresh(); } finally { E.refrescando = 0; } }

  // Lo llama _editRenderLayers después de pintar la lista: en el teléfono la fila de la capa elegida es la cabeza
  // de su hoja (con teclas que dicen lo que hacen); en la computadora la lista va de arriba abajo, como se ve.
  function filas(list) {
    if (!barra) build();
    const s = steps();
    let exp = null;
    try { exp = _editExpandedPanel; } catch (_) {}
    if (E.sel && s.indexOf(E.sel) < 0) { E.sel = null; E.obj = null; }
    // (si otro módulo abrió el panel de una capa —TEXTURA desde su galería, el «+» de siempre—, esa queda elegida)
    if (exp && s[exp.i] && s[exp.i] !== E.sel) { E.sel = s[exp.i]; E.obj = null; if (movil() && !E.hoja && exp.kind !== 'trazo') E.hoja = 'capa'; }
    const dib = !!(exp && exp.kind === 'trazo' && s[exp.i] && s[exp.i].on);
    if (document.body.classList.contains('es-dibujando') !== dib) setDibujando(dib);
    const M = movil();
    const rows = [...list.querySelectorAll(':scope > .edit-layer-row')];
    rows.forEach(row => {
      const i = +((row.querySelector('[data-i]') || {}).dataset || {}).i, st = s[i];
      if (!st) return;
      row.classList.toggle('es-elegida', st === E.sel);
      const bypass = row.querySelector('[data-act="bypass"]'), up = row.querySelector('[data-act="up"]'), dn = row.querySelector('[data-act="down"]'), rm = row.querySelector('[data-act="remove"]');
      const set = (b, html, aria) => { if (!b) return; if (b.dataset.html !== html) { b.innerHTML = html; b.dataset.html = html; } if (aria) { b.setAttribute('aria-label', aria); b.title = aria; } };
      set(bypass, st.on ? ICON.ojo : ICON.ojoNo, st.on ? 'Se ve (tocar para ocultarla)' : 'Oculta (tocar para verla)');
      if (bypass) bypass.setAttribute('aria-pressed', String(!!st.on));
      set(rm, M ? `${ICON.borrar}<span>BORRAR</span>` : ICON.borrar, 'Borrar la capa');
      if (M) { set(up, '◀ ATRÁS', 'Atrás (debajo de la de antes)'); set(dn, 'ADELANTE ▶', 'Adelante (encima de la siguiente)'); }
      else { set(dn, '▲', 'Adelante'); set(up, '▼', 'Atrás'); }   // (la lista va de arriba abajo: ▲ la sube)
      const name = row.querySelector('.edit-layer-name'); if (name && st.engine === 'trazo') name.textContent = nombre(st);
      if (st.engine === 'texto' && !row.querySelector('[data-es-ac="textotoggle"]')) {   // (su tecla de mandos)
        const b = document.createElement('button'); b.type = 'button'; b.className = 'edit-layer-cfg' + (exp && exp.kind === 'texto' && exp.i === i ? ' active' : ''); b.dataset.esAc = 'textotoggle'; b.dataset.i = String(i); b.title = 'texto'; b.textContent = '⚙';
        row.insertBefore(b, row.querySelector('.edit-layer-btn') || null);
      }
      // (los mandos del texto, debajo de su fila)
      const open = exp && exp.kind === 'texto' && exp.i === i && st.engine === 'texto';
      let after = row.nextElementSibling;
      while (after && !after.classList.contains('edit-layer-row')) after = after.nextElementSibling;
      if (open) list.insertBefore(panelTexto(i, st), after);
      if (M) {
        // la segunda fila de la hoja: lo propio de cada capa (dibujar, el texto, los ajustes largos, usar de fondo)
        const extra = document.createElement('div');
        extra.className = 'es-extra' + (st === E.sel ? ' es-elegida' : '');
        extra.dataset.i = String(i);
        row.querySelectorAll('.edit-layer-cfg').forEach(b => {
          const act = b.dataset.act;
          if (act === 'trazotoggle') { b.innerHTML = `${ICON.lapiz}<span>DIBUJAR</span>`; b.className = 'es-chip'; extra.appendChild(b); }
          else if (b.dataset.etqToggle != null) { b.innerHTML = `${ICON.ajustes}<span>AJUSTES</span>`; b.className = 'es-chip' + (exp && exp.kind === 'etiqueta' && exp.i === i ? ' es-on' : ''); extra.appendChild(b); }
          else b.classList.add('es-oculta');   // (sus mandos ya están abiertos)
        });
        const chip = (ac, html, on) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'es-chip'; b.dataset.esAc = ac; b.dataset.i = String(i); b.innerHTML = html; if (on != null) b.setAttribute('aria-pressed', String(!!on)); extra.appendChild(b); };
        if (st.engine === 'trazo' && !esVentana(st)) chip('fondonegro', '<span>FONDO NEGRO</span>', !!(st.params && st.params.fondo));
        if (st.engine === 'etiqueta' || st.engine === 'texto') extra.insertBefore(Object.assign(document.createElement('button'), { type: 'button', className: 'es-chip', innerHTML: `${ICON.letra}<span>TEXTO</span>` }), extra.firstChild).dataset.esAc = 'texto';
        extra.querySelectorAll('[data-es-ac="texto"]').forEach(b => { b.dataset.i = String(i); });
        if (st.engine === 'textura') chip('usarfondo', `${ICON.fondo}<span>USAR DE FONDO</span>`);
        if (extra.children.length) list.insertBefore(extra, row.nextSibling);
      }
    });
    if (M) { if (E.hoja === 'capa' && !E.sel) E.hoja = ''; hudHoja(); }
    else { ordenEscritorio(list); miniFilas(); }
    const full = s.length >= maxCapas();
    for (const id of ['btnEditAddVentana', 'btnEditAddTexto']) { const b = $(id); if (b) b.disabled = full; }
    const mas = $('estudioMas'); if (mas) mas.disabled = full && E.hoja !== 'mas';
    cartas();
    pintarTira();
    pintarMarco();
    marcarFondo();
  }
  // Computadora: la lista de capas de arriba abajo (la de encima, primero), cada fila con sus mandos debajo.
  function ordenEscritorio(list) {
    const grupos = [];
    for (const el of [...list.children]) {
      if (el.classList.contains('edit-layer-row') || !grupos.length) grupos.push([el]);
      else grupos[grupos.length - 1].push(el);
    }
    if (grupos.length < 2) return;
    const frag = document.createDocumentFragment();
    for (const g of grupos.reverse()) for (const el of g) frag.appendChild(el);
    list.appendChild(frag);
  }
  // Los mandos del texto: familia, color (los de siempre y los del escaneo), alineación, mayúsculas, acabado y,
  // en deslizadores, tamaño, interlineado y espaciado. Lo viejo (sin familia) se ve sin familia elegida.
  const TAM = { min: 0.25, max: 6 };
  const tamA = s => Math.round(Math.log(Math.max(TAM.min, Math.min(TAM.max, s || 1)) / TAM.min) / Math.log(TAM.max / TAM.min) * 100);
  const deTam = v => +(TAM.min * Math.pow(TAM.max / TAM.min, v / 100)).toFixed(4);
  function famChips(sel, ac, i) {
    if (!window.flipLetras) return '';
    return flipLetras.FAMILIAS.map(f => `<button type="button" class="es-fam${f.id === sel ? ' es-on' : ''}" data-es-ac="${ac}" data-fam="${f.id}"${i != null ? ` data-i="${i}"` : ''} aria-pressed="${f.id === sel}" aria-label="Letra ${f.nombre}">${muestraFam(f)}</button>`).join('');
  }
  // el nombre de cada familia, en su letra (las de puntos, como máscara del color de la tecla)
  const muestras = new Map();
  function muestraFam(f) {
    if (!f.puntos) return `<span style="font-family:${f.css.replace(/"/g, "'")};font-weight:${f.peso || 400}${f.estira ? ';font-stretch:' + f.estira : ''}">${f.nombre}</span>`;
    let m = muestras.get(f.id);
    if (!m) { try { const c = flipLetras.muestra(f.id, 32); m = { url: c.toDataURL(), a: c.width / c.height }; c.width = c.height = 0; } catch (_) { m = { url: '' }; } muestras.set(f.id, m); }
    return m.url ? `<i class="es-fam-puntos" style="--m:url(${m.url});aspect-ratio:${m.a.toFixed(3)}" aria-hidden="true"></i>` : `<span>${f.nombre}</span>`;
  }
  const ICON_AL = {
    izq: svg(`<path d="M4 6h16M4 10h10M4 14h16M4 18h10" ${L}/>`),
    centro: svg(`<path d="M4 6h16M7 10h10M4 14h16M7 18h10" ${L}/>`),
    der: svg(`<path d="M4 6h16M10 10h10M4 14h16M10 18h10" ${L}/>`),
  };
  function panelTexto(i, st) {
    const p = st.params || {}, d = document.createElement('div'), nuevo = conFamilia(p);
    const q = nuevo ? flipLetras.normaliza(p) : { f: '', al: 'centro', lh: 1, ls: 0, may: false, tr: p.caja ? 'placa' : 'liso' };
    d.className = 'es-texto-panel';
    d.dataset.i = String(i);
    const colores = COLORES_TEXTO.concat(paletaFuente().map((c, k) => ['del fondo ' + (k + 1), c]));
    const vistos = new Set();
    const seg = (ac, val, html, on, aria) => `<button type="button" class="es-seg-b${on ? ' es-on' : ''}" data-es-ac="${ac}" data-i="${i}" data-val="${val}" aria-pressed="${on}"${aria ? ` aria-label="${aria}"` : ''}>${html}</button>`;
    d.innerHTML =
      `<div class="es-tp-fila es-tp-fams" role="group" aria-label="Letra">${famChips(q.f, 'tfam', i)}</div>` +
      `<div class="es-tp-fila es-tp-colores" role="group" aria-label="Color">` +
      colores.filter(([, c]) => !vistos.has(c) && vistos.add(c)).map(([n, c]) => `<button type="button" class="es-fondo-c${String(p.c).toLowerCase() === c ? ' es-on' : ''}" data-es-ac="tcolor" data-i="${i}" data-color="${c}" aria-label="Texto ${n}" style="--c:${c}"></button>`).join('') + `</div>` +
      `<div class="es-tp-fila">` +
      `<div class="es-seg" role="group" aria-label="Alineación">${seg('tal', 'izq', ICON_AL.izq, q.al === 'izq', 'Alinear a la izquierda')}${seg('tal', 'centro', ICON_AL.centro, q.al === 'centro', 'Centrar')}${seg('tal', 'der', ICON_AL.der, q.al === 'der', 'Alinear a la derecha')}</div>` +
      `<button type="button" class="es-chip es-tp-may" data-es-ac="tmay" data-i="${i}" aria-pressed="${!!q.may}" aria-label="Mayúsculas"><span>AA</span></button></div>` +
      `<div class="es-tp-fila"><div class="es-seg es-seg-ancho" role="group" aria-label="Acabado">${seg('ttr', 'liso', '<span>LISO</span>', q.tr === 'liso')}${seg('ttr', 'contorno', '<span>CONTORNO</span>', q.tr === 'contorno')}${seg('ttr', 'placa', '<span>PLACA</span>', q.tr === 'placa')}</div></div>` +
      `<label class="es-tp-des"><span>TAMAÑO</span><input type="range" min="0" max="100" step="1" value="${tamA((st.xf || {}).s)}" data-es-rango="tam" data-i="${i}"></label>` +
      `<label class="es-tp-des"><span>INTERLINEADO</span><input type="range" min="60" max="240" step="5" value="${Math.round(q.lh * 100)}" data-es-rango="lh" data-i="${i}"></label>` +
      `<label class="es-tp-des"><span>ESPACIADO</span><input type="range" min="-10" max="80" step="1" value="${Math.round(q.ls * 100)}" data-es-rango="ls" data-i="${i}"></label>`;
    return d;
  }
  // Los colores del fondo (si es una foto, un escaneo o una textura): hasta cuatro, de una copia de 32 × 32.
  let paleta = { key: '', list: [] };
  function paletaFuente() {
    const f = fuente(), t = f.type;
    if (!/^(photo|video|textura)$/.test(t)) return [];
    const key = t + ':' + (t === 'textura' ? f.id : E.fileRev);
    if (paleta.key === key) return paleta.list;
    let src = null; try { src = _editLastSrc; } catch (_) { src = null; }
    if (!src || !src.width) return [];
    const list = [];
    try {
      const c = document.createElement('canvas'); c.width = c.height = 32;
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0, 32, 32);
      const d = x.getImageData(0, 0, 32, 32).data, cajas = new Map();
      for (let i = 0; i < d.length; i += 4) {
        const k = (d[i] >> 5) << 6 | (d[i + 1] >> 5) << 3 | (d[i + 2] >> 5), b = cajas.get(k) || [0, 0, 0, 0];
        b[0] += d[i]; b[1] += d[i + 1]; b[2] += d[i + 2]; b[3]++; cajas.set(k, b);
      }
      const orden = [...cajas.values()].sort((a, b) => b[3] - a[3]).map(b => [b[0] / b[3], b[1] / b[3], b[2] / b[3]]);
      for (const c0 of orden) {
        if (list.length >= 4) break;
        if (list.some(o => Math.hypot(o[0] - c0[0], o[1] - c0[1], o[2] - c0[2]) < 70)) continue;
        list.push(c0);
      }
    } catch (_) { return []; }
    paleta = { key, list: list.map(c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')) };
    return paleta.list;
  }
  // Un cambio de estilo a un texto. Lo viejo (sin familia) pasa a LECTURA al tocar algo que solo tiene lo nuevo.
  function estiloTexto(st, patch) {
    const p = st.params || {};
    let base = p;
    if (!conFamilia(p) && Object.keys(patch).some(k => k !== 'c')) base = Object.assign({}, p, { f: 'lectura', tr: p.caja ? 'placa' : 'liso' });
    const out = Object.assign({}, base, patch);
    delete out.caja;
    if (!conFamilia(out)) { if (base.caja != null) out.caja = base.caja; }
    st.params = out;
    if (patch.f) recordarLetra(patch.f);
  }
  const LETRA_KEY = 'flip.estudio.letra';
  function recordarLetra(f) { E.letra = f; try { localStorage.setItem(LETRA_KEY, f); } catch (_) {} }
  function letraDeFabrica() {
    if (!E.letra) { try { E.letra = localStorage.getItem(LETRA_KEY) || ''; } catch (_) { E.letra = ''; } }
    return window.flipLetras && flipLetras.familia(E.letra) ? E.letra : 'lectura';
  }

  // ── El contorno con agarraderas, y las acciones de lo elegido junto a él ─────────
  function pintarMarco() {
    E.marcoSucio = false;
    if (!marco) return;
    const g = geo(), dib = document.body.classList.contains('es-dibujando'), o = dib ? null : E.obj;
    sincronizarRiel(o);
    const c = o && enEdit() && E.sel && E.sel.on ? (E.g && E.g.caja ? E.g.caja : cajaDe(o, g)) : null;
    if (!c || !g) { marco.classList.remove('es-ver'); acciones.classList.remove('es-ver'); return; }
    guiasCartel(g,c);
    const k = g.k, ox = g.r.left - g.ar.left, oy = g.r.top - g.ar.top, pad = 6;
    const w = c.w * k + pad * 2, h = c.h * k + pad * 2;
    marco.style.width = w + 'px'; marco.style.height = h + 'px';
    marco.style.transform = `translate(${ox + c.cx * k - w / 2}px, ${oy + c.cy * k - h / 2}px) rotate(${c.r}rad)`;
    marco.classList.add('es-ver');
    // las acciones: encima del contorno si cabe; si no, debajo; si tampoco, dentro, arriba; siempre en el lienzo
    const conHoja = movil() && E.hoja === 'capa';
    if (activo || conHoja || E.texto || E.pleno) { acciones.classList.remove('es-ver'); return; }
    acciones.querySelector('[data-ac="texto"]').hidden = !(o.kind === 'etiqueta' || o.kind === 'texto');
    acciones.querySelector('[data-ac="ajustes"]').hidden = o.kind === 'trazo';
    acciones.classList.add('es-ver');
    const aw = acciones.offsetWidth, ah = acciones.offsetHeight;
    const cs = Math.abs(Math.cos(c.r)), sn = Math.abs(Math.sin(c.r)), bw = w * cs + h * sn, bh = w * sn + h * cs;   // (la caja girada)
    const cx = ox + c.cx * k, cy = oy + c.cy * k, top = cy - bh / 2, bot = cy + bh / 2;
    const minY = Math.max(4, oy + 4), maxY = Math.min(g.ar.height - ah - 4, oy + g.r.height - ah - 4);
    let y = top - ah - 14;
    if (y < minY) y = bot + 14;
    if (y > maxY) y = Math.max(minY, top + 14);
    const x = Math.max(4, Math.min(g.ar.width - aw - 4, cx - aw / 2));
    acciones.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  // ── Gestos sobre el lienzo ───────────────────────────────────────────────────
  const ptrs = new Map();
  const conXf = o => o.kind === 'etiqueta' || o.kind === 'texto';
  function pose(o) {                                    // la postura de lo elegido al empezar el gesto
    if (conXf(o)) return { xf: Object.assign({ x: 0, y: 0, s: 1, r: 0 }, o.st.xf) };
    if (o.kind === 'identidad') { const p = o.st.params || {}; return { xf: { x: p.x || 0, y: p.y || 0, s: p.escala || 0.7, r: 0 } }; }   // (su sitio va en params; no gira)
    const t = flipTrazo.tacto.pose(o.st.params.id, o.sid);
    return t && { p: t.p.slice(), dx: t.dx, dy: t.dy };
  }
  // Aplica al objeto un movimiento (tx, ty en píxeles del lienzo), una escala k y un giro a, desde su postura inicial.
  function aplicar(g, tx, ty, k, a) {
    const o = g.obj, P = g.pose, geo0 = g.geo;
    if (conXf(o)) {
      const s = Math.max(o.kind === 'texto' ? 0.25 : 0.12, Math.min(o.kind === 'texto' ? 6 : 2.2, P.xf.s * k));
      o.st.xf = { x: P.xf.x + tx / geo0.W, y: P.xf.y + ty / geo0.H, s, r: P.xf.r + a };
      if (o.kind==='texto' && g===E.g && !g.asa && (tx||ty)) imanes(g);
      g.caja = cajaDe(o, geo0);
    } else if (o.kind === 'identidad') {
      o.st.params = Object.assign({}, o.st.params, { x: P.xf.x + tx / geo0.W, y: P.xf.y + ty / geo0.H, escala: Math.max(0.12, Math.min(3, P.xf.s * k)) });
      g.caja = cajaDe(o, geo0);
    } else {
      const S = geo0.S, p0 = P.p;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < p0.length; i += 2) { x0 = Math.min(x0, p0[i]); x1 = Math.max(x1, p0[i]); y0 = Math.min(y0, p0[i + 1]); y1 = Math.max(y1, p0[i + 1]); }
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cs = Math.cos(a) * k, sn = Math.sin(a) * k;
      const p = (k !== 1 || a) ? p0.map((v, i) => (i & 1) ? cy + (p0[i - 1] - cx) * sn + (v - cy) * cs : cx + (v - cx) * cs - (p0[i + 1] - cy) * sn) : null;
      flipTrazo.tacto.set(o.st.params.id, o.sid, { p: p || undefined, dx: P.dx + tx / S, dy: P.dy + ty / S });
      if (g.caja0) g.caja = { cx: g.caja0.cx + tx, cy: g.caja0.cy + ty, w: g.caja0.w * k, h: g.caja0.h * k, r: a };
    }
    pintarMarco();
  }
  function onDown(e) {
    if(seguirCamino(e,'inicio')) return;
    if (!enEdit()) return;
    const asa = e.target.closest && e.target.closest('.es-asa');
    if (e.target.closest && !asa && e.target.closest('#estudioAcciones, #estudioTexto, #estudioBarra')) return;
    if (document.body.classList.contains('es-dibujando')) {           // dibujando: el dedo es de TRAZO
      if (e.isPrimary !== false) document.body.classList.add('es-gesto');
      return;
    }
    const g = geo();
    if (!g) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (E.g && E.g.fondo && ptrs.size === 2) {                       // segundo dedo sobre la imagen: escalarla y girarla
      const [a, b] = [...ptrs.values()];
      E.g.pinch = { d0: Math.hypot(b.x - a.x, b.y - a.y) || 1, a0: Math.atan2(b.y - a.y, b.x - a.x), m0: [(a.x + b.x) / 2, (a.y + b.y) / 2] };
      E.g.fondo.enc0 = encuadre(); E.g.fondo.on = true; E.g.moved = true;
      document.body.classList.add('es-gesto');
      e.preventDefault(); e.stopPropagation();
      return;
    }
    if (E.g && E.g.obj && ptrs.size === 2) {                         // segundo dedo: pellizco
      const [a, b] = [...ptrs.values()];
      E.g.pinch = { d0: Math.hypot(b.x - a.x, b.y - a.y) || 1, a0: Math.atan2(b.y - a.y, b.x - a.x), m0: [(a.x + b.x) / 2, (a.y + b.y) / 2] };
      E.g.pose = pose(E.g.obj); E.g.caja0 = E.g.caja || cajaDe(E.g.obj, E.g.geo); E.g.moved = true;
      e.preventDefault(); e.stopPropagation();
      return;
    }
    if (ptrs.size > 1) return;
    const [x, y] = toPx(g, e);
    let obj = null;
    if (asa && E.obj) obj = E.obj;
    else obj = tocado(x, y, g);
    E.g = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: performance.now(), geo: g, obj, asa: asa ? asa.dataset.asa : null, moved: false, pinch: null };
    if (obj) {
      E.g.pose = pose(obj); E.g.caja0 = cajaDe(obj, g); E.g.caja = E.g.caja0;
      const was = E.obj && E.obj.st === obj.st && E.obj.sid === obj.sid;
      if (!was) {
        E.sel = obj.st; E.obj = obj;
        try { if (_editExpandedPanel && steps()[_editExpandedPanel.i] !== obj.st) _editExpandedPanel = null; } catch (_) {}
        pintarMarco();
      }
      document.body.classList.add('es-gesto');
      e.preventDefault(); e.stopPropagation();
      try { (asa || area()).setPointerCapture(e.pointerId); } catch (_) {}
    } else if (!asa && esImagen() && !(e.target.closest && e.target.closest('button, input, textarea, select, a, label, [role="button"]'))) {
      // en la imagen, donde no hay nada: la imagen. (Una tecla puesta sobre la imagen —las de PÍXEL FINO— es de su
      //  dueña: si el encuadre capturara ese dedo, la tecla no recibiría el toque.)
      E.g.fondo = { enc0: encuadre(), on: false };
      try { area().setPointerCapture(e.pointerId); } catch (_) {}
    }
  }
  function onMove(e) {
    if(seguirCamino(e,'mueve')) return;
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const G = E.g;
    if (G && !G.obj && e.pointerId === G.id && Math.hypot(e.clientX - G.x0, e.clientY - G.y0) >= 6) G.moved = true;   // (arrastrar en vacío no es un toque: no suelta nada)
    if (G && G.fondo) { moverImagen(G, e); return; }
    if (!G || !G.obj || !G.pose) return;
    e.preventDefault(); e.stopPropagation();
    const k = G.geo.k;
    if (G.pinch && ptrs.size >= 2) {
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(b.x - a.x, b.y - a.y), ang = Math.atan2(b.y - a.y, b.x - a.x), m = [(a.x + b.x) / 2, (a.y + b.y) / 2];
      aplicar(G, (m[0] - G.pinch.m0[0]) / k, (m[1] - G.pinch.m0[1]) / k, d / G.pinch.d0, ang - G.pinch.a0);
      return;
    }
    if (e.pointerId !== G.id) return;
    const dx = e.clientX - G.x0, dy = e.clientY - G.y0;
    if (!G.moved && Math.hypot(dx, dy) < 6) return;
    G.moved = true;
    if (G.asa && G.caja0) {                                          // una esquina: escala y giro alrededor del centro
      const cx = G.geo.r.left + G.caja0.cx * k, cy = G.geo.r.top + G.caja0.cy * k;
      const v0 = [G.x0 - cx, G.y0 - cy], v = [e.clientX - cx, e.clientY - cy];
      aplicar(G, 0, 0, (Math.hypot(v[0], v[1]) || 1) / (Math.hypot(v0[0], v0[1]) || 1), Math.atan2(v[1], v[0]) - Math.atan2(v0[1], v0[0]));
    } else aplicar(G, dx / k, dy / k, 1, 0);
  }
  // Arrastrar la imagen (pasados 8 puntos: un toque suelto no la mueve), o pellizcarla con dos dedos.
  function moverImagen(G, e) {
    const R = G.geo.r, e0 = G.fondo.enc0;
    if (G.pinch && ptrs.size >= 2) {
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(b.x - a.x, b.y - a.y), ang = Math.atan2(b.y - a.y, b.x - a.x), m = [(a.x + b.x) / 2, (a.y + b.y) / 2];
      e.preventDefault();
      ponEncuadre({ x: e0.x + (m[0] - G.pinch.m0[0]) / R.width, y: e0.y + (m[1] - G.pinch.m0[1]) / R.height, s: e0.s * d / G.pinch.d0, r: e0.r + ang - G.pinch.a0 }, false);
      return;
    }
    if (e.pointerId !== G.id) return;
    const dx = e.clientX - G.x0, dy = e.clientY - G.y0;
    if (!G.fondo.on && Math.hypot(dx, dy) < 8) return;
    G.fondo.on = true; G.moved = true;
    document.body.classList.add('es-gesto');
    e.preventDefault();
    ponEncuadre({ x: e0.x + dx / R.width, y: e0.y + dy / R.height }, false);
  }
  function onUp(e) {
    if(seguirCamino(e,'fin')) return;
    document.body.classList.remove('es-gesto');
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    const G = E.g;
    if (!G) return;
    if (G.pinch && ptrs.size === 1 && G.fondo) {                     // la imagen: sigue con el dedo que queda
      const [rest] = [...ptrs.entries()];
      G.pinch = null; G.id = rest[0]; G.x0 = rest[1].x; G.y0 = rest[1].y; G.fondo.enc0 = encuadre();
      return;
    }
    if (G.pinch && ptrs.size === 1) {                                // queda un dedo: sigue arrastrando desde aquí
      const [rest] = [...ptrs.entries()];
      G.pinch = null; G.id = rest[0]; G.x0 = rest[1].x; G.y0 = rest[1].y; G.pose = pose(G.obj); G.caja0 = cajaDe(G.obj, G.geo); G.caja = G.caja0;
      return;
    }
    if (ptrs.size) return;
    E.g = null;
    if (G.fondo && G.fondo.on) { if (window._editPersist) window._editPersist(); return; }   // (movida la imagen: se anota)
    if (e.type === 'pointercancel') { if (G.obj && G.moved) terminar(G); pintarMarco(); return; }
    const tap = !G.moved && performance.now() - G.t0 < 450;
    if (G.obj && G.moved) { terminar(G); return; }
    if (!tap) { pintarMarco(); return; }
    // un toque: doble toque sobre lo mismo edita su contenido; uno solo, elige o suelta
    const now = performance.now(), prev = E.tap;
    const same = prev && now - prev.t < 340 && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 30 && G.obj && prev.obj && prev.obj.st === G.obj.st && prev.obj.sid === G.obj.sid;
    E.tap = { t: now, x: e.clientX, y: e.clientY, obj: G.obj };
    if (same) { E.tap = null; editarContenido(G.obj, G.geo, toPx(G.geo, e)); return; }
    if (G.obj?.kind === 'texto') { elegir(G.obj.st,{obj:{kind:'texto'}});abrirTexto(G.obj.st);return; }   // (un TEXTO se escribe con un toque)
    if (G.obj) {
      // elegir en el lienzo no mueve el lienzo: con la hoja de una capa abierta, la hoja pasa a esta; si no, nada sube
      E.sel = G.obj.st; E.obj = G.obj;
      if (G.obj.kind === 'trazo') flipTrazo.tacto.front(G.obj.st.params.id, G.obj.sid);
      if (movil()) { try { _editExpandedPanel = E.hoja === 'capa' && conPanel(G.obj.st) ? { i: stepIndex(G.obj.st), kind: KIND[G.obj.st.engine] } : null; } catch (_) {} if (E.hoja !== 'capa') hoja(''); refrescar(); }
      else { try { _editExpandedPanel = G.obj.kind === 'trazo' ? null : { i: stepIndex(G.obj.st), kind: KIND[G.obj.st.engine] }; } catch (_) {} refrescar(); }
      pintarMarco();
    } else if (E.obj || E.hoja || E.sel) {                           // tocar fuera suelta (y la hoja se va)
      E.obj = null;
      if (movil()) { E.sel = null; try { _editExpandedPanel = null; } catch (_) {} hoja(''); refrescar(); }
      pintarMarco();
    }
  }
  function terminar(G) {
    const o = G.obj;
    if (o.kind === 'trazo') { flipTrazo.tacto.front(o.st.params.id, o.sid); flipTrazo.tacto.commit(); }
    else if (window._editPersist) window._editPersist();
    if (movil() && E.hoja === 'capa') refrescar();   // (la cabeza de la hoja pasa a lo que se movió)
    pintarMarco();
  }

  // ── El contenido: el texto (de la etiqueta o del texto suelto) ahí mismo; un trazo, dibujar en su capa ───
  function editarContenido(o, g, at) {
    if (!o) return;
    if (o.kind === 'trazo') { alternarDibujo(o.st); return; }
    if (o.kind === 'etiqueta' || o.kind === 'texto') abrirTexto(o.st, g, at);
    if (o.kind === 'identidad') { E.obj = null; elegir(o.st, { panel: true }); }   // (la pieza se edita en su panel)
  }
  // El campo de la etiqueta más cercano al toque, en fracciones de la estampilla (de su composición).
  function campoCercano(st, g, at) {
    const p = st.params || {}, Ly = window.flipEtiqueta && flipEtiqueta.layout(p.formato || 'VERTICAL'), c = etqCaja(st, g.W, g.H);
    if (!Ly || !c || !at) return 'nombre';
    const dx = at[0] - c.cx, dy = at[1] - c.cy, cs = Math.cos(-c.r), sn = Math.sin(-c.r);
    const fx = 0.5 + (dx * cs - dy * sn) / c.w, fy = 0.5 + (dx * sn + dy * cs) / c.h, asp = c.w / c.h;
    const cand = [];
    if (Ly.nombre) cand.push(['nombre', Ly.nombre[0] + Ly.nombre[3] / 2, Ly.nombre[1] - Ly.nombre[2] * 0.3]);
    if (Ly.numero) cand.push(['numero', Ly.numero[0] + Ly.numero[3] / 2, Ly.numero[1] - Ly.numero[2] * 0.3]);
    if (Ly.valor) cand.push(['valor', Ly.valor[0] - 0.08, Ly.valor[1] - Ly.valor[2] * 0.3]);
    if (Ly.arriba) cand.push(['arriba', Ly.arriba[0] + 0.2, Ly.arriba[1] + Ly.arriba[3] * 1.5]);
    if (Ly.renglones) cand.push(['renglones', Ly.renglones[0] + 0.2, Ly.renglones[1] + Ly.renglones[3] * 1.5]);
    if (Ly.lema) cand.push(['lema', Ly.lema[0] + 0.15, Ly.lema[1] + Ly.lema[3]]);
    let best = 'nombre', bd = Infinity;
    for (const [k, x, y] of cand) { const d = Math.hypot((x - fx) * asp, y - fy); if (d < bd) { bd = d; best = k; } }
    return best;
  }
  const MULTI = { arriba: 4, renglones: 4, lema: 3, t: 2 };
  // El texto de un bloque, ahí mismo: el campo y, para un TEXTO, la tira de las cinco letras y LISTO. En el
  // teléfono el campo va pegado arriba del teclado (lo que se escribe no queda tapado); Intro hace renglón.
  function abrirTexto(st, g, at) {
    g = g || geo();
    if (!g || !st) return;
    const esTexto = st.engine === 'texto';
    if (movil() && E.hoja) { E.hoja = ''; hudHoja(); try { _editExpandedPanel = null; } catch (_) {} refrescar(); }   // (la hoja se va: el lienzo, grande)
    if(!esTexto && texto.parentNode!==document.body) document.body.appendChild(texto);
    const campo = esTexto ? 't' : campoCercano(st, g, at), p = st.params || {};
    const lines = esTexto ? Math.max(2, Math.min(5, String(p.t || '').split('\n').length)) : MULTI[campo] || 1;
    const campoHtml = lines > 1
      ? `<textarea rows="${lines}" spellcheck="false" enterkeyhint="${esTexto ? 'enter' : 'done'}" data-campo="${campo}" aria-label="${esTexto ? 'Texto' : 'Texto de la etiqueta'}">${escapar(p[campo] || '')}</textarea>`
      : `<input type="text" spellcheck="false" autocomplete="off" enterkeyhint="done" data-campo="${campo}" aria-label="Texto de la etiqueta" value="${escapar(p[campo] || '')}">`;
    // (un TEXTO: el campo con LISTO a su lado y, debajo, las cinco letras)
    texto.innerHTML = esTexto
      ? `<div class="es-campo-fila">${campoHtml}<button type="button" class="es-chip es-listo" data-es-ac="listo">${ICON.listo}<span>LISTO</span></button></div>` +
        `<div class="es-letra" role="toolbar" aria-label="Letra">${famChips(conFamilia(p) ? p.f : '', 'lfam')}</div>`
      : campoHtml;
    texto.hidden = false;
    texto.classList.toggle('es-de-texto', esTexto);
    E.texto = { st, campo };
    E.sel = st; E.obj = { st, kind: esTexto ? 'texto' : 'etiqueta' };
    const el = texto.querySelector('textarea, input');
    letraDelCampo(el, st);
    ubicarTexto();
    pintarMarco();
    el.focus();   // (en el mismo toque: Safari solo abre el teclado así)
    try { el.select(); } catch (_) {}
    requestAnimationFrame(() => requestAnimationFrame(ubicarTexto));   // (si una hoja se cerró, el lienzo creció)
    const vv = window.visualViewport;
    if (vv) { vv.addEventListener('resize', ubicarTexto); vv.addEventListener('scroll', ubicarTexto); }
    el.addEventListener('input', () => {
      const s = E.texto && E.texto.st;
      if (!s) return;
      if (s.engine === 'texto') {
        const nuevo = conFamilia(s.params), R = nuevo ? flipLetras.MAX_RENGLONES : 3, A = nuevo ? flipLetras.MAX_LARGO : 40;
        s.params = Object.assign({}, s.params, { t: el.value.split('\n').slice(0, R).map(l => l.slice(0, A)).join('\n') });
        const n = Math.max(2, Math.min(5, el.value.split('\n').length)); if (el.rows !== n) { el.rows = n; ubicarTexto(); }
      } else s.params = flipEtiqueta.clamp(Object.assign({}, s.params, { [campo]: el.value }));
      if (window._editPersist) window._editPersist();
      pintarMarco();
    });
    el.addEventListener('keydown', ev => {
      if (ev.key === 'Enter' && (lines === 1 || (esTexto ? ev.ctrlKey || ev.metaKey : !ev.shiftKey))) { ev.preventDefault(); el.blur(); }
      else if (ev.key === 'Escape') el.blur();
      ev.stopPropagation();
    });
    // (tocar una letra de la tira no suelta el campo: el teclado sigue abierto)
    const alSoltar = ev => { const r = ev.relatedTarget; if (r && texto.contains(r) && r.dataset.esAc !== 'listo') { setTimeout(() => { if (E.texto) el.focus(); }, 0); return; } el.removeEventListener('blur', alSoltar); cerrarTexto(); };
    el.addEventListener('blur', alSoltar);
  }
  // El campo escribe con la letra elegida (las de puntos, con la de máquina), en mayúsculas si van así.
  function letraDelCampo(el, st) {
    if (!el || !window.flipLetras) return;
    const p = st.params || {}, fam = conFamilia(p) ? flipLetras.familia(p.f) : null;
    el.style.fontFamily = fam ? (fam.puntos ? "'IBM Plex Mono', ui-monospace, monospace" : fam.css) : '';
    el.style.fontWeight = fam ? String(fam.puntos ? 600 : fam.peso || 400) : '';
    el.style.textTransform = fam && p.may ? 'uppercase' : '';
  }
  function cargarLetra(f) { if (window.flipLetras) flipLetras.cargar(f).then(() => { pintarMarco(); ubicarTexto(); }); }
  // El editor: en el teléfono, un TEXTO va pegado arriba del teclado (lo visible de la pantalla); si no, sobre
  // lo que se escribe (el texto suelto: justo encima, para verlo crecer).
  function ubicarTexto() {
    if (!E.texto || texto.hidden) return;
    const g = geo(), st = E.texto.st;
    if (!g) return;
    const esTexto = st.engine === 'texto';
    if(esTexto && activo===st){
      const vv=window.visualViewport, oculta=vv&&movil()?Math.max(0,innerHeight-vv.height-vv.offsetTop):0;
      document.body.classList.toggle('ct-teclado',oculta>60);
      document.documentElement.style.setProperty('--ct-teclado',oculta+'px');
      sincronizarRiel(E.obj);return;
    }
    if (esTexto && movil()) {
      const vv = window.visualViewport, vh = vv ? vv.height : innerHeight, vt = vv ? vv.offsetTop : 0, vl = vv ? vv.offsetLeft : 0, vw = vv ? vv.width : innerWidth;
      texto.classList.add('es-dock');
      texto.style.width = Math.round(vw - 16) + 'px'; texto.style.left = Math.round(vl + 8) + 'px';
      texto.style.top = Math.round(Math.max(vt + 8, vt + vh - texto.offsetHeight - 8)) + 'px';
      return;
    }
    texto.classList.remove('es-dock');
    const c = esTexto ? txtCaja(st, g.W, g.H) : etqCaja(st, g.W, g.H), k = g.k, ox = g.r.left - g.ar.left, oy = g.r.top - g.ar.top;
    const w = Math.min(g.ar.width - 24, esTexto ? 380 : 340), top = Math.max(8, Math.min(g.ar.height - (esTexto ? 190 : 140), oy + (c ? c.cy - c.h * (esTexto ? 0.5 : 0.35) : g.H * 0.3) * k - (esTexto ? 64 : 0)));
    texto.style.left = Math.round(g.ar.left + Math.max(12, Math.min(g.ar.width - w - 12, ox + (c ? c.cx : g.W / 2) * k - w / 2))) + 'px';
    texto.style.top = Math.round(g.ar.top + top) + 'px'; texto.style.width = w + 'px';
  }
  function cerrarTexto() {
    if (!E.texto) return;
    const st = E.texto.st;
    document.body.classList.remove('ct-teclado');
    E.texto = null; texto.hidden = true; texto.innerHTML = ''; texto.classList.remove('es-dock', 'es-de-texto');
    const vv = window.visualViewport;
    if (vv) { vv.removeEventListener('resize', ubicarTexto); vv.removeEventListener('scroll', ubicarTexto); }
    // un texto que se queda vacío no es nada: se va (si nunca tuvo letra, ni siquiera entra en DESHACER)
    if (st && st.engine === 'texto' && !String((st.params || {}).t || '').trim()) {
      const i = stepIndex(st);
      if (i >= 0) { E.aplicando++; try { steps().splice(i, 1); E.sel = null; E.obj = null; try { _editExpandedPanel = null; } catch (_) {} refrescar(); } finally { E.aplicando--; } }
    }
    commitYa();
    pintarMarco();
  }

  // ── Añadir ───────────────────────────────────────────────────────────────────
  // Lo que pasa justo después de cualquier tecla de «+»: la capa nueva queda elegida y empieza viéndose.
  let antes = null;
  function despuesDeAnadir(btn) {
    const s = steps(), prev = antes;
    antes = null;
    if (!prev || s.length <= prev.n || s[s.length - 1] === prev.last) { if (movil()) hoja(''); return; }
    const st = s[s.length - 1];
    if (st.engine === 'glitch' && JSON.stringify(st.params) === JSON.stringify(_editDefaultGlitchParams())) st.params = glitchInicial();   // (en cero no se vería nada)
    if (st.engine === 'cam' && st.family === 'ESCANER') { st.family = 'DSI'; st.variant = undefined; }   // (desde ESCÁNER: un filtro de verdad, no el escáner)
    if (st.engine === 'etiqueta' && btn && btn.id === 'btnEditAddEtiqueta' && !st.xf) {
      // pegatina: sobre la imagen, a media medida (en la mesa negra y entera taparía todo)
      st.params = flipEtiqueta.clamp(Object.assign({}, st.params, { mesa: 'IMAGEN' }));
      st.xf = { x: 0, y: 0, s: 0.55, r: 0 };
    }
    if (st.engine === 'trazo') { if (movil()) hoja(''); return; }   // (TRAZO ya entra dibujando)
    // la etiqueta queda elegida con su contorno (se mueve ya; sus acciones, pegadas); lo demás, con sus mandos
    const etq = st.engine === 'etiqueta';
    elegir(st, { panel: !(etq && movil()), obj: etq ? { kind: 'etiqueta' } : null });   // (en la computadora, su panel de siempre, abierto)
    if (window._editPersist) window._editPersist();
  }
  function addVentana() {
    const s = steps();
    if (s.length >= maxCapas() || !window.flipTrazo) return;
    const id = 't' + Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36);
    // (una ventana con la forma del cuadro, al 72 % de ancho y al 52 % de alto, en lados cortos)
    const g = geo(), asp = g ? g.H / g.W : 1;
    const w = asp >= 1 ? 0.72 : 0.72 / asp, h = asp >= 1 ? 0.52 * asp : 0.52;
    flipTrazo.tacto.restore(id, [{ b: 'ventana', f: true, c: 9, z: 3, s: 11, dx: 0, dy: 0, p: rectRedondo(+w.toFixed(3), +h.toFixed(3), 0.07) }]);
    const st = { engine: 'trazo', on: true, params: { id, fondo: true } };
    s.push(st);
    const sid = flipTrazo.strokes(id)[0].id;
    E.sel = st; E.obj = { st, kind: 'trazo', sid };
    try { _editExpandedPanel = null; } catch (_) {}
    if (movil()) hoja('');
    if (window._editTrazoRefresh) window._editTrazoRefresh();
    pintarMarco();
  }
  // TEXTO: llega elegido, en el centro, con el teclado abierto; si se deja vacío, se va.
  function addTexto(t) {
    const s = steps();
    if (s.length >= maxCapas()) return null;
    const st = { engine: 'texto', on: true, params: { t: t || '', c: '#ffffff', f: letraDeFabrica(), al: 'centro', tr: 'liso' }, xf: { x: 0, y: 0, s: 1, r: 0 } };
    const ultimo=E.ultimoTexto && s.includes(E.ultimoTexto) ? E.ultimoTexto : s.filter(c=>c.engine==='texto').at(-1);
    if(ultimo){
      const {t:anterior,camino,curva,...estilo}=ultimo.params;
      Object.assign(st.params,structuredClone(estilo));
    }
    if (!window.flipLetras) st.params = { t: t || '', c: '#ffffff', caja: false };
    else cargarLetra(st.params.f);
    E.aplicando++;
    try { s.push(st); try { _editExpandedPanel = null; } catch (_) {} E.sel = st; E.obj = { st, kind: 'texto' }; if (movil()) { E.hoja = ''; hudHoja(); } refrescar(); } finally { E.aplicando--; }
    if (!E.formato && movil() && s.length===1 && ['cam','color','textura'].includes(fuente().type)) E.formato='historia';
    if (t) { commitYa(); pintarMarco(); return st; }
    abrirTexto(st);
    return st;
  }

  // ── FONDO ────────────────────────────────────────────────────────────────────
  // La textura de fondo: su tesela repetible (la de la biblioteca; si ya no está, la copia guardada aquí).
  function teselaDe(id) {
    id = +id;
    const t = E.teselas.get(id);
    if (E.teselas.has(id)) return t;
    if (!E.teselaPend.has(id)) { E.teselaPend.add(id); cargarTesela(id).finally(() => E.teselaPend.delete(id)); }
    return null;
  }
  async function cargarTesela(id) {
    let c = null;
    try { if (window.flipTexturas && flipTexturas.tesela) c = await flipTexturas.tesela(id, 1024); } catch (_) { c = null; }
    if (!c) {
      const rec = await leer('fondo');
      if (rec && +rec.id === +id && rec.blob) {
        try { const bm = await createImageBitmap(rec.blob); c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height; c.getContext('2d').drawImage(bm, 0, 0); if (bm.close) bm.close(); } catch (_) { c = null; }
      }
    }
    E.teselas.set(+id, c);
    return c;
  }
  const fotosLetra=new Map();
  const lecturaFoto=new Map();
  function recordarFoto(id,bm){
    if(fotosLetra.size>=8){const anterior=fotosLetra.keys().next().value;fotosLetra.get(anterior)?.close();fotosLetra.delete(anterior);}
    fotosLetra.set(id,bm);
  }
  async function ponerFotoLetra(st,file){
    const id='ventana-'+crypto.randomUUID(),bm=await createImageBitmap(file);
    recordarFoto(id,bm);
    await guardar(id,file,{type:'photo'});
    if(steps().includes(st)){estiloTexto(st,{cartel:true,relleno:'foto',fotoId:id});window._editPersist?.();pintarMarco();}
  }
  function cargarFotoLetra(id){
    if(fotosLetra.has(id))return Promise.resolve(fotosLetra.get(id));
    if(!lecturaFoto.has(id)){
      lecturaFoto.set(id,leer(id).then(async row=>{
        if(!row?.blob){fotosLetra.set(id,null);return null;}
        const bm=await createImageBitmap(row.blob);recordarFoto(id,bm);return bm;
      }).catch(()=>{fotosLetra.set(id,null);return null;}).finally(()=>lecturaFoto.delete(id)));
    }
    return lecturaFoto.get(id);
  }
  function fotoDe(id){if(!fotosLetra.has(id))cargarFotoLetra(id);return fotosLetra.get(id);}
  const patrones = new WeakMap();
  // Lo llama la fuente de CAPAS (index.html): pinta el fondo de color o de textura a la medida pedida.
  function pintarFondo(ctx, w, h) {
    const f = fuente();
    if (f.type === 'color') { ctx.fillStyle = HEX.test(f.color) ? f.color : COLORES_FONDO[0][1]; ctx.fillRect(0, 0, w, h); return true; }
    if (f.type !== 'textura') return false;
    ctx.fillStyle = '#26241f'; ctx.fillRect(0, 0, w, h);
    const tile = teselaDe(f.id);
    if (!tile) return true;
    if (f.entera) {
      const k = Math.min(w / tile.width, h / tile.height), dw = tile.width * k, dh = tile.height * k;
      ctx.save(); ctx.imageSmoothingEnabled = true; ctx.drawImage(tile, (w - dw) / 2, (h - dh) / 2, dw, dh); ctx.restore();
      return true;
    }
    let per = patrones.get(ctx);
    if (!per || per.tile !== tile) { per = { tile, pat: ctx.createPattern(tile, 'repeat') }; patrones.set(ctx, per); }
    const side = (f.escala > 0 && f.escala <= 1 ? f.escala : 0.34) * Math.min(w, h), k = side / Math.min(tile.width, tile.height);
    ctx.save(); ctx.imageSmoothingEnabled = true; ctx.scale(k, k); ctx.fillStyle = per.pat; ctx.fillRect(0, 0, w / k, h / k); ctx.restore();
    if(HEX.test(f.papel)){ctx.save();ctx.globalAlpha=.74;ctx.fillStyle=f.papel;ctx.fillRect(0,0,w,h);ctx.restore();}
    return true;
  }
  // Un fondo nuevo: si una capa de dibujo tiene FONDO NEGRO (que taparía el fondo entero), se le quita; DESHACER
  // lo devuelve todo junto. (Las ventanas lo conservan: sin él no hay ventana.)
  function liberarFondoNegro() {
    for (const st of steps()) if (st.engine === 'trazo' && st.params && st.params.fondo && !esVentana(st)) st.params = Object.assign({}, st.params, { fondo: false });
  }
  function ponerFondo(src) {
    if (!window._editPonFuente) return false;
    if (!E.aplicando) liberarFondoNegro();
    window._editPonFuente(src);
    if (src.type === 'textura' && !E.aplicando) guardarTesela(src.id);
    if (movil() && E.hoja === 'fondo') hoja('');
    marcarFondo();
    pintarTira();
    return true;
  }
  function fondoTextura(id, o = {}) {
    if (o.tesela) E.teselas.set(+id, o.tesela);
    return ponerFondo({ type: 'textura', id: +id, entera: !!o.entera, escala: o.escala > 0 ? +o.escala : 0.34 });
  }
  function fondoColor(c) { return HEX.test(c) ? ponerFondo({ type: 'color', color: c.toLowerCase() }) : false; }
  async function guardarTesela(id) {
    const c = E.teselas.get(+id) || await cargarTesela(id);
    if (!c) return;
    const rec = await leer('fondo');
    if (rec && +rec.id === +id) return;
    const blob = await new Promise(r => { try { c.toBlob(r, 'image/jpeg', 0.9); } catch (_) { r(null); } });
    if (blob) guardar('fondo', blob, { id: +id });
  }
  // Abrir el FONDO (la tecla del pupitre): en el teléfono su hoja; en la computadora, su sitio en la consola.
  function abrirFondo() {
    if (movil()) { if (document.body.classList.contains('es-dibujando')) return; E.sel = null; E.obj = null; try { _editExpandedPanel = null; } catch (_) {} hoja(E.hoja === 'fondo' ? '' : 'fondo'); refrescar(); return; }
    if (document.documentElement.dataset.consola === 'cerrada') { const a = $('deckAdjust'); if (a) a.click(); }
    if (fondoBox) { fondoBox.scrollIntoView({ block: 'nearest' }); fondoBox.animate && fondoBox.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 320 }); }
  }

  // ── ENCUADRE: la foto, el escaneo o el video que se edita ─────────────────────
  // editSource.enc = { modo: 'llenar' | 'ajustar', x, y: su corrimiento (fracciones del lienzo), s: su escala,
  //   r: su giro, formato: 'original' (la proporción de la imagen) o la de un formato de foto }. Sin enc, como
  //   siempre (llenar, al centro, en su proporción). Se mueve, se escala y se gira con los dedos sobre la imagen
  //   (donde no hay otra cosa); LLENAR, AJUSTAR, GIRAR y el formato, en su hoja.
  const ENC0 = { modo: 'llenar', x: 0, y: 0, s: 1, r: 0, formato: 'original' };
  const FORMATOS = ['original', '9:16', '4:5', '1:1', '4:3', '3:2', '16:9'];
  const esImagen = () => { const t = fuente().type; return t === 'photo' || t === 'video'; };
  const encuadre = () => Object.assign({}, ENC0, fuente().enc || {});
  const cuarto = r => Math.round(r / (Math.PI / 2));
  const acotar = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  // La medida del lienzo para una imagen iw × ih: la suya (girada un cuarto, al revés) o la del formato, dentro de ella.
  function medidaImagen(iw, ih) {
    const e = encuadre(), q = cuarto(e.r) & 1, w0 = q ? ih : iw, h0 = q ? iw : ih;
    if (!/^\d+:\d+$/.test(e.formato)) return { w: w0, h: h0 };
    const [a, b] = e.formato.split(':').map(Number), asp = a / b, w = Math.min(w0, h0 * asp);
    return { w: Math.max(2, Math.round(w)), h: Math.max(2, Math.round(w / asp)) };
  }
  // Pinta la imagen en w × h con su encuadre (lo llama la fuente de CAPAS en index.html, a la vista y en la foto).
  function pintarImagen(ctx, el, iw, ih, w, h) {
    if (!el || !iw || !ih) return false;
    const e = encuadre(), q = cuarto(e.r) & 1, w0 = q ? ih : iw, h0 = q ? iw : ih;
    const k = (e.modo === 'ajustar' ? Math.min(w / w0, h / h0) : Math.max(w / w0, h / h0)) * e.s;
    ctx.save();
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
    ctx.translate(w / 2 + e.x * w, h / 2 + e.y * h); ctx.rotate(e.r); ctx.scale(k, k);
    ctx.imageSmoothingEnabled = true; try { ctx.imageSmoothingQuality = 'high'; } catch (_) {}
    ctx.drawImage(el, -iw / 2, -ih / 2, iw, ih);
    ctx.restore();
    return true;
  }
  function ponEncuadre(patch, guardar) {
    if (!esImagen()) return false;
    const e = Object.assign(encuadre(), patch);
    e.x = acotar(+e.x || 0, -1.5, 1.5); e.y = acotar(+e.y || 0, -1.5, 1.5); e.s = acotar(+e.s || 1, 0.2, 8); e.r = acotar(+e.r || 0, -Math.PI * 4, Math.PI * 4);
    fuente().enc = e;
    if (guardar !== false && window._editPersist) window._editPersist();
    marcarEncuadre();
    return true;
  }
  function htmlEncuadre() {
    const fmt = f => { if (f === 'original') return '<span>ORIGINAL</span>'; const [a, b] = f.split(':').map(Number), k = 16 / Math.max(a, b); return `<i style="width:${Math.round(a * k)}px;height:${Math.round(b * k)}px"></i><span>${f}</span>`; };
    return `<div class="es-fondo-enc" hidden><div class="es-enc-fila"><div class="es-seg" role="group" aria-label="Encuadre">` +
      `<button type="button" class="es-seg-b" data-enc="modo" data-val="llenar" aria-pressed="true"><span>LLENAR</span></button><button type="button" class="es-seg-b" data-enc="modo" data-val="ajustar" aria-pressed="false"><span>AJUSTAR</span></button></div>` +
      `<button type="button" class="es-chip es-enc-girar" data-enc="girar" aria-label="Girar un cuarto de vuelta">${ICON.girar}<span>GIRAR</span></button></div>` +
      `<div class="es-enc-fila es-enc-formatos" role="group" aria-label="Formato">${FORMATOS.map(f => `<button type="button" class="es-seg-b es-formato" data-enc="formato" data-val="${f}" aria-pressed="false">${fmt(f)}</button>`).join('')}</div></div>`;
  }
  function marcarEncuadre() {
    const box = fondoBox && fondoBox.querySelector('.es-fondo-enc');
    if (!box) return;
    const ver = esImagen();
    if (box.hidden === ver) box.hidden = !ver;
    if (!ver) return;
    const e = encuadre();
    box.querySelectorAll('[data-enc="modo"]').forEach(b => { const on = b.dataset.val === e.modo; b.classList.toggle('es-on', on); b.setAttribute('aria-pressed', String(on)); });
    box.querySelectorAll('[data-enc="formato"]').forEach(b => { const on = b.dataset.val === e.formato; b.classList.toggle('es-on', on); b.setAttribute('aria-pressed', String(on)); });
  }
  function accionEncuadre(b) {
    const e = encuadre(), q = cuarto(e.r) * Math.PI / 2;
    if (b.dataset.enc === 'modo') ponEncuadre({ modo: b.dataset.val, x: 0, y: 0, s: 1, r: q });
    else if (b.dataset.enc === 'girar') ponEncuadre({ r: ((cuarto(e.r) + 1) % 4) * Math.PI / 2, x: 0, y: 0 });
    else if (b.dataset.enc === 'formato') ponEncuadre({ formato: b.dataset.val, x: 0, y: 0, s: 1 });
  }
  // Un escaneo (ENTERA) llega de la galería o del FONDO: entra como la foto que se edita (en su proporción).
  async function abrirEscaneo(d) {
    if (!d || !d.blob || !window._editImportar) return false;
    const type = await window._editImportar(d.blob);
    if (!type) return false;
    importado(d.blob, type, { escaneo: d.id });
    if (movil()) { E.sel = null; E.obj = null; E.hoja = ''; try { _editExpandedPanel = null; } catch (_) {} hudHoja(); refrescar(); }
    pintarTira();
    return true;
  }

  // ── Lo guardado de la fuente (la foto o el video, y la tesela de un fondo de textura) ──────────────────
  const DB = 'flip-estudio', TIENDA = 'fuente';
  function idb() {
    return new Promise((res, rej) => {
      if (!window.indexedDB) { rej(new Error('sin IndexedDB')); return; }
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => { try { r.result.createObjectStore(TIENDA); } catch (_) {} };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); r.onblocked = () => rej(new Error('bloqueada'));
    });
  }
  async function guardar(llave, blob, extra) {
    if (!blob || blob.size > 400 * 1024 * 1024) return;   // (un video enorme no se guarda: se vuelve a elegir)
    const put = async rec => {
      const db = await idb();
      try { await new Promise((res, rej) => { const tx = db.transaction(TIENDA, 'readwrite'); tx.objectStore(TIENDA).put(rec, llave); tx.oncomplete = res; tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); }); }
      finally { db.close(); }
    };
    const base = Object.assign({ mime: blob.type, name: blob.name || '', t: Date.now() }, extra);
    // (Safari en privado no guarda Blob en IndexedDB: entonces, sus bytes)
    try { await put(Object.assign({ blob }, base)); }
    catch (_) { try { await put(Object.assign({ bytes: await blob.arrayBuffer() }, base)); } catch (__) {} }
  }
  async function leer(llave) {
    try {
      const db = await idb();
      const rec = await new Promise((res, rej) => { const tx = db.transaction(TIENDA, 'readonly'), q = tx.objectStore(TIENDA).get(llave); q.onsuccess = () => res(q.result || null); q.onerror = () => rej(q.error); });
      db.close();
      if (rec && !rec.blob && rec.bytes) rec.blob = new Blob([rec.bytes], { type: rec.mime || (rec.type === 'video' ? 'video/mp4' : 'image/jpeg') });
      return rec;
    } catch (_) { return null; }
  }
  const clavesArchivo=new WeakMap();
  function registrarArchivo(blob, clave) {
    clavesArchivo.set(blob,clave || clavesArchivo.get(blob) || crypto.randomUUID());
    E.fileRev=++E.ultimaRev;
    E.files.set(E.fileRev, blob);
    for (const k of [...E.files.keys()]) if (k < E.fileRev - 6) E.files.delete(k);
    return E.fileRev;
  }
  // Lo llama index.html cuando la persona elige un archivo de fuente.
  function importado(file, type, extra) {
    registrarArchivo(file);
    E.escaneoId = extra && extra.escaneo != null ? +extra.escaneo : null;
    guardar('ultima', file, {type, escaneo:E.escaneoId, clave:clavesArchivo.get(file)});
    liberarFondoNegro();
    if (window._editPersist) window._editPersist();
    if (movil() && E.hoja === 'fondo') hoja('');
    commitYa();
    marcarFondo();
  }
  let restaurado = false;
  let restauracion;
  function restaurarFuente() {
    if (!restaurado) {
      restaurado=true;
      restauracion=restaurarArchivoInicial();
    }
    return restauracion;
  }
  async function restaurarArchivoInicial() {
    const want = window._editFuenteGuardada;
    if (!want) return;
    delete window._editFuenteGuardada;
    E.aplicando++;
    try {
      const rec = await leer('ultima');
      let ok = null;
      if (rec && rec.blob && window._editImportar) ok = await window._editImportar(rec.blob);
      if (ok) {
        registrarArchivo(rec.blob,rec.clave);
        E.escaneoId = rec.escaneo != null ? +rec.escaneo : null;
        if(!rec.clave) await guardar('ultima',rec.blob,{type:ok,escaneo:E.escaneoId,clave:clavesArchivo.get(rec.blob)});
        if (window._editEncGuardado) { fuente().enc = Object.assign({}, window._editEncGuardado); if (window._editPersist) window._editPersist(); }
      } else { const b = $('editSrcCam'); if (b) b.click(); }      // (sin el archivo, la cámara)
      delete window._editEncGuardado;
    } finally { E.aplicando--; }
    E.hist.present = foto(); E.hist.sig = firma();
    pintarTira();
  }

  // ── DESHACER / REHACER ───────────────────────────────────────────────────────
  const pSerial = new WeakMap(); let pNext = 1;
  const serial = a => { let n = pSerial.get(a); if (!n) { n = pNext++; pSerial.set(a, n); } return n; };
  function trazoIds() { return steps().filter(s => s.engine === 'trazo' && s.params && s.params.id).map(s => s.params.id); }
  function srcFoto() {
    const f = fuente(), t = f.type;
    return { ...(t==='textura'?{entera:!!f.entera,papel:f.papel}:{}), type: t, rev: (t === 'photo' || t === 'video') ? E.fileRev : 0, id: t === 'textura' ? +f.id : undefined, color: t === 'color' ? f.color : undefined, escala: t === 'textura' ? f.escala : undefined,
      enc: (t === 'photo' || t === 'video') && f.enc ? Object.assign({}, f.enc) : undefined };
  }
  function firma() {
    const t = window.flipTrazo && flipTrazo.tacto;
    const tz = t ? trazoIds().map(id => id + '=' + t.snap(id).map(o => serial(o.p) + ',' + o.dx + ',' + o.dy + ',' + o.b + o.c + o.z + (o.f ? 1 : 0) + (o.tx || '')).join(';')).join('|') : '';
    return JSON.stringify([srcFoto(), steps(), tz, E.formato, idn() ? idn().firma(steps()) : '']);
  }
  // (la pieza de cada capa IDENTIDAD también: DESHACER devuelve sus colores, su letra, su texto…)
  function foto() {
    const t = window.flipTrazo && flipTrazo.tacto, trazo = {};
    if (t) for (const id of trazoIds()) trazo[id] = t.snap(id);
    return { formato:E.formato||'original', src: srcFoto(), steps: JSON.parse(JSON.stringify(steps())), trazo, identidad: idn() ? idn().snap(steps()) : {} };
  }
  // identidad-capa.js: la pieza de un proyecto llegó (o cambió en su página): la foto de ahora la lleva, sin paso nuevo.
  function identidadAlDia(id, doc) {
    const pre = E.hist.present;
    if (!pre || E.aplicando || !doc) return;
    (pre.identidad || (pre.identidad = {}))[id] = JSON.parse(JSON.stringify(doc));
  }
  function commit() {
    E.pend = 0; clearTimeout(E.pendTxt); E.pendTxt = 0;
    if (E.aplicando) return;
    const s = firma();
    if (!E.hist.present) { E.hist.present = foto(); E.hist.sig = s; botones(); return; }
    if (s === E.hist.sig) return;
    E.hist.past.push(E.hist.present);
    if (E.hist.past.length > HIST_MAX) E.hist.past.shift();
    E.hist.present = foto(); E.hist.sig = s; E.hist.future = [];
    botones();
  }
  function commitYa() { clearTimeout(E.pendTxt); E.pendTxt = 0; commit(); }
  // Algo cambió (lo llaman la persistencia de CAPAS y TRAZO): se anota; mientras se escribe o se arrastra un
  // mando, se espera a que pare.
  function cambio() {
    if (E.aplicando) return;
    const a = document.activeElement, escribe = a && a.matches && a.matches('input, textarea') && a.closest('#editHUD, #estudioTexto');
    if (escribe) { clearTimeout(E.pendTxt); E.pendTxt = setTimeout(commit, 700); return; }
    if (E.pend) return;
    E.pend = 1;
    setTimeout(commit, 0);
  }
  function botones() {
    const u = $('estudioDeshacer'), r = $('estudioRehacer');
    if (u) u.disabled = !E.hist.past.length;
    if (r) r.disabled = !E.hist.future.length;
  }
  async function deshacer() { if (E.pendTxt || E.pend) commit(); if (!E.hist.past.length || E.aplicando) return; E.hist.future.push(E.hist.present); await poner(E.hist.past.pop()); }
  async function rehacer() { if (!E.hist.future.length || E.aplicando) return; E.hist.past.push(E.hist.present); await poner(E.hist.future.pop()); }
  async function poner(snap) {
    E.aplicando++;
    try {
      const selI = E.sel ? stepIndex(E.sel) : -1, hoja0 = E.hoja;
      let exp0 = null; try { exp0 = _editExpandedPanel; } catch (_) {}
      const dibujaba = !!(exp0 && exp0.kind === 'trazo');
      if (E.texto) { E.texto = null; texto.hidden = true; texto.innerHTML = ''; }
      E.formato=formatos[snap.formato]?snap.formato:'original';
      editSteps = JSON.parse(JSON.stringify(snap.steps));
      const t = window.flipTrazo && flipTrazo.tacto;
      if (t) for (const [id, list] of Object.entries(snap.trazo)) t.restore(id, list);
      if (snap.identidad && idn()) idn().restore(snap.identidad);
      const cur = Object.assign({}, srcFoto(), { enc: undefined }), want = Object.assign({}, snap.src, { enc: undefined });
      if (firmaDocumento(cur) !== firmaDocumento(want)) {
        if ((want.type === 'photo' || want.type === 'video') && E.files.get(want.rev) && window._editImportar) {
          if (await window._editImportar(E.files.get(want.rev))) E.fileRev = want.rev;
        } else if (want.type === 'textura' || want.type === 'color') {
          ponerFondo(want.type === 'textura' ? { type: 'textura', id: want.id, escala: want.escala, entera:!!want.entera, papel:want.papel } : { type: 'color', color: want.color });
        } else {
          const b = $({ cam: 'editSrcCam', audio: 'editSrcAudio', sono: 'editSrcSono', wmp: 'editSrcWmp' }[want.type] || 'editSrcCam');
          if (b) b.click();
        }
      }
      // (el encuadre de la imagen, aparte: no hace falta volver a abrir el archivo)
      if (esImagen()) { const f = fuente(); if (snap.src.enc) f.enc = Object.assign({}, snap.src.enc); else delete f.enc; if (window._editPersist) window._editPersist(); }
      const s = steps();
      E.sel = selI >= 0 && s[selI] ? s[selI] : null; E.obj = null;
      if(E.sel?.engine==='texto') E.obj={st:E.sel,kind:'texto'};
      // (dibujando, se sigue dibujando en la misma capa si sigue ahí)
      const sigue = dibujaba && E.sel && E.sel.engine === 'trazo' && E.sel.on;
      try { _editExpandedPanel = sigue ? { i: selI, kind: 'trazo' } : null; } catch (_) {}
      document.body.classList.toggle('es-dibujando', !!sigue);
      pintarDibujar();
      // (DESHACER no abre hojas: la que estaba abierta sigue, si lo suyo sigue ahí)
      if (movil()) { E.hoja = sigue ? '' : hoja0 === 'capa' ? (E.sel ? 'capa' : '') : hoja0; hudHoja(); }
      if (!sigue && E.hoja === 'capa' && E.sel && conPanel(E.sel)) { try { _editExpandedPanel = { i: selI, kind: KIND[E.sel.engine] }; } catch (_) {} }
      refrescar();
      E.hist.present = snap;
      E.hist.sig = firma();
    } finally { E.aplicando--; }
    botones();
    pintarMarco();
    marcarFondo();
  }

  // ── Pantalla completa (para ver) ─────────────────────────────────────────────
  function pleno(on) {
    on = !!on;
    if (E.pleno === on) return;
    if (on && document.body.classList.contains('es-dibujando')) { try { _editExpandedPanel = null; } catch (_) {} setDibujando(false); refrescar(); }
    E.pleno = on;
    document.body.classList.toggle('es-pleno', on);
    hudHoja();
    // (en el teléfono, también la del navegador: sin barra de direcciones; si no se puede, la de la app basta)
    const coarse = matchMedia('(pointer: coarse)').matches;
    try {
      if (on && coarse && !document.fullscreenElement && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
      else if (!on && document.fullscreenElement === document.documentElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    } catch (_) {}
    dispatchEvent(new Event('resize'));
    requestAnimationFrame(pintarMarco);
  }
  // DIBUJAR · LISTO: dibujar en la capa de dibujo elegida, o en la de más arriba, o en una nueva.
  function alternarDibujo(cual) {
    const s = steps();
    if (document.body.classList.contains('es-dibujando') && !(cual && cual.engine === 'trazo')) {
      try { _editExpandedPanel = null; } catch (_) {} setDibujando(false); refrescar(); pintarMarco(); return;
    }
    let st = cual && cual.engine === 'trazo' ? cual : (E.sel && E.sel.engine === 'trazo' && !esVentana(E.sel) ? E.sel : null);
    for (let i = s.length - 1; !st && i >= 0; i--) if (s[i].engine === 'trazo' && s[i].on && !esVentana(s[i])) st = s[i];
    if (st) { if (!st.on) st.on = true; elegir(st, { panel: true }); return; }
    const add = $('btnEditAddTrazo');
    if (add && !add.disabled) { if (movil()) { E.hoja = ''; hudHoja(); } add.click(); }   // (la capa nueva entra dibujando)
  }

  // ── Cableado ─────────────────────────────────────────────────────────────────
  function wire() {
    const a = area(), hud = $('editHUD'), list = $('editLayersList');
    construirRiel();
    new ResizeObserver(()=>{if(activo)sincronizarRiel(E.obj);}).observe(riel);
    a.addEventListener('pointerdown', onDown, true);
    a.addEventListener('pointermove', onMove, true);
    a.addEventListener('pointerup', onUp, true);
    a.addEventListener('pointercancel', onUp, true);
    addEventListener('pointerup', () => document.body.classList.remove('es-gesto'), true);
    $('estudioDeshacer').addEventListener('click', deshacer);
    $('estudioRehacer').addEventListener('click', rehacer);
    $('estudioPleno').addEventListener('click', () => pleno(true));
    $('estudioSalir').addEventListener('click', () => pleno(false));
    $('estudioDibujar').addEventListener('click', () => alternarDibujo());
    $('estudioMas').addEventListener('click', () => {
      if (!movil()) { const r = document.querySelector('#editHUD .edit-add-row'); if (r) { r.scrollIntoView({ block: 'nearest' }); cartas(true); } return; }
      E.sel = null; E.obj = null; try { _editExpandedPanel = null; } catch (_) {}
      hoja(E.hoja === 'mas' ? '' : 'mas'); refrescar();
    });
    // las acciones pegadas a lo elegido
    acciones.addEventListener('click', ev => {
      const b = ev.target.closest('[data-ac]'), o = E.obj;
      if (!b || !o) return;
      const ac = b.dataset.ac;
      if (ac === 'borrar') quitarObjeto();
      else if (ac === 'texto') abrirTexto(o.st);
      else if (ac === 'ajustes') {
        const st = o.st;
        if (movil()) { E.obj = null; elegir(st, { panel: true }); }
        else { try { _editExpandedPanel = { i: stepIndex(st), kind: KIND[st.engine] }; } catch (_) {} refrescar(); }
      }
    });
    // la tira de letras del editor de texto (sin quitarle el teclado al campo) y LISTO
    const sinFoco = ev => { if (ev.target.closest && ev.target.closest('.es-letra, .es-listo')) ev.preventDefault(); };
    texto.addEventListener('pointerdown', sinFoco); texto.addEventListener('mousedown', sinFoco);
    texto.addEventListener('click', ev => {
      const b = ev.target.closest('[data-es-ac]');
      if (!b || !E.texto) return;
      const el = texto.querySelector('textarea, input');
      if (b.dataset.esAc === 'listo') { if (el && document.activeElement === el) el.blur(); else cerrarTexto(); return; }
      if (b.dataset.esAc === 'lfam') {
        const st = E.texto.st, f = b.dataset.fam;
        estiloTexto(st, { f });
        cargarLetra(f);
        texto.querySelectorAll('.es-letra .es-fam').forEach(x => { const on = x.dataset.fam === f; x.classList.toggle('es-on', on); x.setAttribute('aria-pressed', String(on)); });
        letraDelCampo(el, st);
        if (window._editPersist) window._editPersist();
        pintarMarco();
        if (el && document.activeElement !== el) el.focus();
      }
    });
    // FONDO: la textura o el color de un toque
    fondoBox.addEventListener('click', ev => {
      const t = ev.target.closest('.es-fondo-t'), c = ev.target.closest('.es-fondo-c[data-color]'), enc = ev.target.closest('[data-enc]');
      if (enc) { accionEncuadre(enc); return; }
      if (t) {
        const tid = +t.dataset.texId;
        // (una PÁGINA entra como la foto que se edita, igual que con EDITAR; una textura repetida llena el fondo)
        if (window.flipTexturas && flipTexturas.list) flipTexturas.list().then(async l => {
          const info = l.find(x => x.id === tid);
          if (info && !info.continua && flipTexturas.get) { const row = await flipTexturas.get(tid), blob = row && (row.cruda || row.blob); if (blob && await abrirEscaneo({ id: tid, blob })) { if (movil()) hoja(''); return; } }
          fondoTextura(tid, { entera: info ? !info.continua : false });
        });
        else fondoTextura(tid);
      }
      else if (c) fondoColor(c.dataset.color);
      else if (ev.target.closest('.edit-src-pill[data-edit-src]') && !E.aplicando) {   // (DESHACER también toca estas teclas: entonces no)
        const p = ev.target.closest('.edit-src-pill[data-edit-src]');
        if (!/photo|video/.test(p.dataset.editSrc || '')) { liberarFondoNegro(); if (window._editPersist) window._editPersist(); if (movil()) setTimeout(() => hoja(''), 0); }
        setTimeout(marcarFondo, 0);
      }
    });
    const otro = fondoBox.querySelector('.es-fondo-otro input');
    if (otro) otro.addEventListener('change', () => fondoColor(otro.value));
    addEventListener('flip-texturas', ev => { const d = ev.detail || {}; if (d.id != null && (d.tipo === 'modo' || d.tipo === 'remove')) E.teselas.delete(+d.id); pintarTexturasFondo(); });
    // la tira: tocar elige; arrastrar reordena
    let tdrag = null;
    tira.addEventListener('pointerdown', ev => {
      const t = ev.target.closest('.es-tile[data-i]');
      if (!t) return;
      tdrag = { t, i: +t.dataset.i, x0: ev.clientX, y0: ev.clientY, on: false, id: ev.pointerId };
    });
    tira.addEventListener('pointermove', ev => {
      if (!tdrag || ev.pointerId !== tdrag.id) return;
      const dx = ev.clientX - tdrag.x0;
      if (!tdrag.on && Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(ev.clientY - tdrag.y0)) { tdrag.on = true; tdrag.t.classList.add('es-arrastre'); try { tdrag.t.setPointerCapture(ev.pointerId); } catch (_) {} }
      if (tdrag.on) { ev.preventDefault(); tdrag.t.style.transform = `translateX(${dx}px)`; tdrag.dx = dx; }
    });
    const soltar = ev => {
      const d = tdrag; tdrag = null;
      if (!d || !d.on) return;
      d.t.classList.remove('es-arrastre'); d.t.style.transform = '';
      const step = (d.t.getBoundingClientRect().width || 50) + 8, s = steps();
      const to = Math.max(0, Math.min(s.length - 1, d.i + Math.round((d.dx || 0) / step)));
      ev.preventDefault();
      tira._sinClick = true; setTimeout(() => { tira._sinClick = false; }, 0);   // (el clic que el ratón suelta al acabar el arrastre no elige)
      if (to === d.i) return;
      const st = s.splice(d.i, 1)[0];
      s.splice(to, 0, st);
      let exp = null; try { exp = _editExpandedPanel; } catch (_) {}
      if (exp && exp.i === d.i) { try { _editExpandedPanel = { i: to, kind: exp.kind }; } catch (_) {} }
      else if (exp) { try { _editExpandedPanel = null; } catch (_) {} }
      refrescar();
      cambio();
    };
    tira.addEventListener('pointerup', soltar);
    tira.addEventListener('pointercancel', soltar);
    tira.addEventListener('click', ev => {
      if (tira._sinClick) return;
      const t = ev.target.closest('.es-tile');
      if (!t || t.disabled) return;
      if (t.dataset.es === 'fuente') { abrirFondo(); return; }
      const st = steps()[+t.dataset.i];
      if (!st) return;
      if (st === E.sel && E.hoja === 'capa') { elegir(null); return; }   // otro toque: se va
      elegir(st, { panel: conPanel(st) });
    });
    // «+»: antes de que la tecla añada se anota cómo estaba la pila; después, la capa nueva queda elegida
    hud.addEventListener('click', ev => { const b = ev.target.closest('.edit-add-btn'); if (b) antes = { n: steps().length, last: steps()[steps().length - 1] }; }, true);
    hud.addEventListener('click', ev => { const b = ev.target.closest('.edit-add-btn'); if (b && b.id !== 'btnEditAddVentana' && b.id !== 'btnEditAddTexto') despuesDeAnadir(b); });
    // un mando suelto (deslizador) se anota al soltarlo
    hud.addEventListener('change', () => cambio());
    // lo propio de cada capa en su hoja (y los mandos del texto)
    list.addEventListener('click', ev => {
      const b = ev.target.closest('[data-es-ac]');
      if (!b) return;
      const i = +b.dataset.i, st = steps()[i], ac = b.dataset.esAc;
      if (!st) return;
      ev.stopPropagation();
      if (ac === 'fondonegro' && st.params) { st.params = Object.assign({}, st.params, { fondo: !st.params.fondo }); refrescar(); }
      else if (ac === 'texto') { if (movil()) { E.hoja = ''; hudHoja(); try { _editExpandedPanel = null; } catch (_) {} refrescar(); } abrirTexto(st); }
      else if (ac === 'usarfondo' && st.params && st.params.id != null) {
        const id = st.params.id;
        steps().splice(i, 1); E.sel = null; E.obj = null;
        try { _editExpandedPanel = null; } catch (_) {}
        if (movil()) { E.hoja = ''; hudHoja(); }
        refrescar();
        fondoTextura(id);
      }
      else if (ac === 'tcolor') { estiloTexto(st, { c: b.dataset.color }); refrescar(); }
      else if (ac === 'tcaja') { st.params = Object.assign({}, st.params, { caja: !st.params.caja }); refrescar(); }
      else if (ac === 'tfam') { estiloTexto(st, { f: b.dataset.fam }); cargarLetra(b.dataset.fam); refrescar(); }
      else if (ac === 'tal') { estiloTexto(st, { al: b.dataset.val }); refrescar(); }
      else if (ac === 'ttr') { estiloTexto(st, { tr: b.dataset.val }); refrescar(); }
      else if (ac === 'tmay') { estiloTexto(st, { may: !(conFamilia(st.params) && st.params.may) }); refrescar(); }
      else if (ac === 'textotoggle') { let exp = null; try { exp = _editExpandedPanel; } catch (_) {} try { _editExpandedPanel = exp && exp.kind === 'texto' && exp.i === i ? null : { i, kind: 'texto' }; } catch (_) {} refrescar(); }
    });
    // los deslizadores del texto: tamaño (su escala), interlineado y espaciado
    list.addEventListener('input', ev => {
      const el = ev.target.closest && ev.target.closest('[data-es-rango]');
      if (!el) return;
      const st = steps()[+el.dataset.i];
      if (!st || st.engine !== 'texto') return;
      const v = +el.value, k = el.dataset.esRango;
      if (k === 'tam') st.xf = Object.assign({ x: 0, y: 0, s: 1, r: 0 }, st.xf, { s: deTam(v) });
      else if (k === 'lh') estiloTexto(st, { lh: v / 100 });
      else if (k === 'ls') estiloTexto(st, { ls: v / 100 });
      if (window._editPersist) window._editPersist();
      pintarMarco();
    });
    // cerrar la hoja tirando de su asa hacia abajo
    let sw = null;
    hud.addEventListener('pointerdown', ev => { if (movil() && ev.target.closest('.es-asa-hoja')) sw = { y: ev.clientY, id: ev.pointerId }; });
    hud.addEventListener('pointerup', ev => { if (sw && ev.pointerId === sw.id && ev.clientY - sw.y > 30) { elegir(null); hoja(''); } sw = null; });
    // AJUSTES del pupitre (teléfono): abre o cierra la hoja de lo elegido; sin nada elegido, la del FONDO
    document.addEventListener('click', ev => {
      if (!ev.target.closest || !ev.target.closest('#deckAdjust') || !movil() || !enEdit()) return;
      ev.stopPropagation(); ev.preventDefault();
      if (E.hoja) { hoja(''); return; }
      if (E.sel) { const st = E.sel; E.obj = null; elegir(st, { panel: conPanel(st) }); }
      else hoja('fondo');
    }, true);
    addEventListener('flip-trazo-cambio', () => { if (!E.aplicando) cambio(); });
    // lo anotado de la acción anterior se cierra antes de que empiece la siguiente (aunque lleguen seguidas)
    const cerrar = () => { if (E.pend) commit(); };
    addEventListener('pointerdown', cerrar, true);
    addEventListener('keydown', cerrar, true);
    // teclado (computadora, o un teclado en el teléfono)
    addEventListener('keydown', ev => {
      if (!enEdit() || (ev.target.closest && ev.target.closest('input, textarea, select'))) return;
      const mod = ev.ctrlKey || ev.metaKey, k = ev.key;
      if (mod && (k === 'z' || k === 'Z') && ev.shiftKey || mod && (k === 'y' || k === 'Y')) { ev.preventDefault(); rehacer(); }
      else if (mod && (k === 'z' || k === 'Z')) { ev.preventDefault(); deshacer(); }
      else if (mod && (k === 'd' || k === 'D') && E.obj) { ev.preventDefault(); duplicar(); }
      else if (k === 'Escape') {
        if (E.texto) return;
        if (document.body.classList.contains('es-dibujando')) alternarDibujo();
        else if (E.obj || (E.sel && !E.pleno)) { E.obj = null; if (movil()) elegir(null); pintarMarco(); }
        else if (E.pleno) pleno(false);
        else if (E.hoja) hoja('');
      }
      else if ((k === 'Delete' || k === 'Backspace') && E.obj) { ev.preventDefault(); quitarObjeto(); }
      else if ((k === '[' || k === ']') && E.sel) { ev.preventDefault(); const i = stepIndex(E.sel), row = document.querySelector(`#editLayersList [data-act="${k === '[' ? 'up' : 'down'}"][data-i="${i}"]`); if (row && !row.disabled) row.click(); }
      else if (/^Arrow/.test(k) && E.obj) {
        ev.preventDefault();
        const g = geo(); if (!g) return;
        const d = (ev.shiftKey ? 10 : 1) / g.k, dx = k === 'ArrowLeft' ? -d : k === 'ArrowRight' ? d : 0, dy = k === 'ArrowUp' ? -d : k === 'ArrowDown' ? d : 0;
        empujar(dx, dy, 1, 0);
      }
    });
    // la rueda escala lo elegido (con Mayúsculas, lo gira); en un panel táctil, el pellizco llega como rueda con Ctrl
    a.addEventListener('wheel', ev => {
      if (!enEdit() || document.body.classList.contains('es-dibujando')) return;
      if (!E.obj) {                                                   // sin nada elegido: la imagen
        if (!esImagen()) return;
        ev.preventDefault();
        const e0 = encuadre();
        if (ev.shiftKey) ponEncuadre({ r: e0.r + (ev.deltaY || ev.deltaX) * 0.004 }, false);
        else ponEncuadre({ s: e0.s * Math.exp(-ev.deltaY * (ev.ctrlKey ? 0.01 : 0.0015)) }, false);
        clearTimeout(E.encT); E.encT = setTimeout(() => { if (window._editPersist) window._editPersist(); }, 300);
        return;
      }
      ev.preventDefault();
      if (ev.shiftKey) empujar(0, 0, 1, (ev.deltaY || ev.deltaX) * 0.004);
      else empujar(0, 0, Math.exp(-ev.deltaY * (ev.ctrlKey ? 0.01 : 0.0015)), 0);
    }, { passive: false });
    // el cursor dice qué se toca: mover sobre un objeto
    a.addEventListener('pointermove', ev => {
      if (ev.pointerType !== 'mouse' || E.g || ptrs.size || document.body.classList.contains('es-dibujando')) { document.body.classList.remove('es-sobre'); return; }
      const g = geo(); if (!g) return;
      const [x, y] = toPx(g, ev);
      document.body.classList.toggle('es-sobre', !!(x >= 0 && y >= 0 && x <= g.W && y <= g.H && tocado(x, y, g)));
    });
    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && E.pleno && matchMedia('(pointer: coarse)').matches) pleno(false); });
    // (en el cuadro siguiente: medir cambia tamaños que este mismo observador mira)
    let roPend = 0;
    const ro = new ResizeObserver(() => { if (roPend) return; roPend = requestAnimationFrame(() => { roPend = 0; medir(); pintarMarco(); }); });
    ro.observe(a);
    const deck = $('modeDeck'); if (deck) ro.observe(deck);
    ro.observe(hud);
    new MutationObserver(() => requestAnimationFrame(medir)).observe(document.body, { attributes: true, attributeFilter: ['class', 'data-tab'] });
    const onMq = () => { medir(); if (!movil()) { E.hoja = ''; const h = $('editHUD'); if (h) h.dataset.hoja = ''; } refrescar(); };
    if (MOVIL.addEventListener) MOVIL.addEventListener('change', onMq); else if (MOVIL.addListener) MOVIL.addListener(onMq);
    addEventListener('resize', medir);
    medir();
  }
  // Un empujón a lo elegido desde donde está (flechas, rueda); se anota cuando para.
  let empujeT = 0;
  function empujar(tx, ty, k, a) {
    const o = E.obj, g = geo();
    if (!o || !g) return;
    const P = pose(o);
    if (!P) return;
    aplicar({ obj: o, pose: P, geo: g, caja0: cajaDe(o, g) }, tx, ty, k, a);
    clearTimeout(empujeT);
    empujeT = setTimeout(() => terminar({ obj: o }), 300);
  }
  // Duplicar lo elegido (Ctrl/Cmd+D): un trazo dentro de su capa; una etiqueta o un texto, en una capa nueva encima.
  function duplicar() {
    const o = E.obj;
    if (!o) return;
    if (o.kind === 'trazo') {
      const id = o.st.params.id, list = flipTrazo.tacto.snap(id), src = list[flipTrazo.strokes(id).map(s => s.id).indexOf(o.sid)];
      if (!src) return;
      flipTrazo.tacto.restore(id, list.concat(Object.assign({}, src, { dx: src.dx + 0.04, dy: src.dy + 0.04, s: (src.s + 7919) | 0 })));
      const all = flipTrazo.strokes(id);
      E.obj = { st: o.st, kind: 'trazo', sid: all[all.length - 1].id };
    } else {
      const s = steps();
      if (s.length >= maxCapas()) return;
      const copy = JSON.parse(JSON.stringify(o.st)), xf = copy.xf || { x: 0, y: 0, s: 1, r: 0 };
      if (copy.engine === 'identidad') copy.params = Object.assign({}, copy.params, { x: (copy.params.x || 0) + 0.04, y: (copy.params.y || 0) + 0.04 });   // (su sitio va en params)
      else copy.xf = Object.assign({}, xf, { x: xf.x + 0.04, y: xf.y + 0.04 });
      const at = stepIndex(o.st) + 1;
      s.splice(at, 0, copy);
      E.sel = copy; E.obj = { st: copy, kind: o.kind };
      let exp = null; try { exp = _editExpandedPanel; } catch (_) {}
      try { _editExpandedPanel = exp ? { i: at, kind: KIND[copy.engine] } : null; } catch (_) {}   // (el panel abierto pasa a la copia)
      refrescar();
    }
    pintarMarco();
  }
  // BORRAR lo elegido: un trazo, solo ese trazo; una etiqueta o un texto, su capa. DESHACER lo devuelve.
  function quitarObjeto() {
    const o = E.obj;
    if (!o) return;
    E.obj = null;
    if (o.kind === 'trazo') { flipTrazo.tacto.quitar(o.st.params.id, o.sid); if (window._editPersist) window._editPersist(); }
    else { const i = stepIndex(o.st); if (i >= 0) { steps().splice(i, 1); E.sel = null; try { _editExpandedPanel = null; } catch (_) {} refrescar(); } }
    pintarMarco();
  }

  // Al entrar en CAPAS (lo llama _editOnEnter).
  function entrar() {
    build();
    medir();
    restaurarFuente();
    if (!E.hist.present && !window._editFuenteGuardada) { E.hist.present = foto(); E.hist.sig = firma(); }
    // FONDO primero: con ESTUDIO vacío y el fondo de fábrica (la cámara), su hoja ya abierta
    if (movil() && !steps().length && fuente().type === 'cam' && !document.body.classList.contains('es-dibujando')) E.hoja = 'fondo';
    if (movil()) hudHoja();
    botones();
    pintarDibujar();
    pintarTira();
    pintarMarco();
    pintarTexturasFondo();
  }

  // Lo que llega de la galería de escaneos (texturas.js) se escucha desde que este archivo carga: ESTUDIO llega a
  // demanda y la galería avisa en cuanto termina de cargarlo (antes de que se arme la pantalla).
  //   · la textura como fondo: un fondo y no una capa;
  addEventListener('flip-textura-fondo', ev => {
    const d = ev.detail || {};
    if (d.id == null || !d.tesela) return;
    ev.preventDefault();
    fondoTextura(d.id, { tesela: d.tesela, escala: d.escala, entera: !!d.entera });
    if (movil()) { E.sel = null; E.obj = null; E.hoja = ''; hudHoja(); }
  });
  //   · EDITAR (ticket 48): el escaneo entra como la foto que se edita
  addEventListener('flip-escaneo-editar', ev => {
    const d = ev.detail || {};
    if (!d.blob || !window._editImportar) return;
    ev.preventDefault();
    d.listo = abrirEscaneo(d);
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { build(); medir(); }, { once: true });
  else setTimeout(() => { build(); medir(); restaurarFuente(); }, 0);

  // Formato 1 para structured clone. La biblioteca de escaneos ya persiste por id.
  // El volcado no abre IndexedDB, codifica imágenes ni copia los bytes de un Blob.
  let ultimaFirmaDoc, ultimoDoc;
  function vuelca() {
    const clave=firma();
    if(clave===ultimaFirmaDoc) return ultimoDoc;
    const doc=foto(), src=doc.src;
    delete doc.identidad;   // (las piezas viven en sus proyectos: volver a la sesión no las pisa)
    if(src.type==='photo' || src.type==='video'){
      const blob=E.files.get(src.rev);
      if(!blob)return null;
      src.blob=blob;src.clave=clavesArchivo.get(blob);
    }
    delete src.rev;
    // La misma representación que usa la restauración nativa al leer ajustes.
    for(const st of doc.steps){
      if(st.engine==='texto') st.params=_editClampTexto(st.params);
      if(st.engine==='trazo') st.params.fondo=!!st.params.fondo;
    }
    if(src.enc) src.enc=_editClampEnc(src.enc);
    doc.trazo=structuredClone(doc.trazo);
    doc.v=1;
    ultimaFirmaDoc=clave;ultimoDoc=doc;
    return doc;
  }
  function firmaDocumento(doc) {
    return JSON.stringify(doc,(_,valor)=>{
      if(valor instanceof Blob)return [valor.type,valor.size];
      if(!valor || typeof valor!=='object' || Array.isArray(valor))return valor;
      return Object.fromEntries(Object.keys(valor).sort().map(k=>[k,valor[k]]));
    });
  }
  let cargaPendiente=Promise.resolve();
  function carga(doc) {
    if(doc?.v!==1 || !doc.src || !Array.isArray(doc.steps) || doc.steps.length>maxCapas()
      || !doc.steps.every(st=>st && engines()[st.engine]))return Promise.resolve(false);
    const aplicarDoc=async()=>{
      await restaurarFuente();
      const actual=vuelca();
      if(actual && firmaDocumento(actual)===firmaDocumento(doc))return true;
      const {blob,clave,...src}=doc.src;
      src.rev=0;
      let archivoNuevo=false;
      if(src.type==='photo'||src.type==='video'){
        if(!(blob instanceof Blob))return false;
        const mismo=actual?.src.clave===clave && clave && actual.src.blob?.size===blob.size && actual.src.blob?.type===blob.type;
        if(mismo)src.rev=E.fileRev;
        else {
          archivoNuevo=true;
          src.rev=++E.ultimaRev;E.files.set(src.rev,blob);
          clavesArchivo.set(blob,clave || crypto.randomUUID());
        }
      }
      await poner({...doc,src,trazo:doc.trazo||{}});
      if(blob && E.fileRev!==src.rev)return false;
      if(archivoNuevo)await guardar('ultima',blob,{type:src.type,clave:clavesArchivo.get(blob)});
      E.hist.past=[];E.hist.future=[];botones();
      return true;
    };
    cargaPendiente=cargaPendiente.then(aplicarDoc,aplicarDoc);
    return cargaPendiente;
  }
  return {
    vuelca, carga,
    vuelcaFormato:()=>E.formato,
    formato:()=>formatos[E.formato] || null,
    paso, filas, entrar, importado, cambio, deshacer, rehacer, pleno, elegir, alternarDibujo, identidadAlDia,
    pintarFondo, fondoTextura, fondoColor, abrirFondo, addTexto, hoja,
    // la imagen que se edita: su medida y su encuadre (index.html), y un escaneo que llega para editarse
    medidaImagen, pintarImagen, encuadre: () => (esImagen() ? encuadre() : null), ponEncuadre, abrirEscaneo,
    // las letras: que estén antes de componer la foto
    letrasListas: async () => { await Promise.all(steps().filter(s=>s.on && conFamilia(s.params)).map(async s=>{
      await flipLetras.esperarEjes(s.params);
      if(s.params.relleno==='foto' && s.params.fotoId)await cargarFotoLetra(s.params.fotoId);
      if(s.params.relleno==='textura' && s.params.tex!=null && !E.teselas.has(s.params.tex))await cargarTesela(s.params.tex);
    })); const usadas = [...new Set(steps().filter(s => s.on && s.engine === 'texto' && conFamilia(s.params)).map(s => s.params.f))]; return window.flipLetras && usadas.length ? flipLetras.listas(usadas) : Promise.resolve(true); },
    // (para las pruebas y las hojas de evidencia)
    estado() {
      return { movil: movil(), pleno: E.pleno, hoja: E.hoja, dibujando: document.body.classList.contains('es-dibujando'), sel: E.sel ? stepIndex(E.sel) : -1,
        obj: E.obj ? { kind: E.obj.kind, sid: E.obj.sid || null } : null, deshacer: E.hist.past.length, rehacer: E.hist.future.length, fileRev: E.fileRev, fondo: srcFoto(),
        escaneo: E.escaneoId != null ? E.escaneoId : null, editando: E.texto ? E.texto.st.engine : '' };
    },
    costo() { const c = E.cost; return { veces: c.n, msMedia: c.n ? +(c.sum / c.n).toFixed(3) : 0, msMax: +c.max.toFixed(3) }; },
    costoCero() { Object.assign(E.cost, { n: 0, sum: 0, max: 0 }); },
  };
})();
window.flipEstudio = flipEstudio;
