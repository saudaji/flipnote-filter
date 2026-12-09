'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');
const {launch} = require('./lib/harness.cjs');
const {sirveRaiz} = require('./lib/raiz.cjs');

const archivo = path.join(__dirname, '..', 'docs', 'tipos.js');
const repertorio = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789ÁÉÍÓÚÜÑáéíóúüñ¡!¿?.,:;-–()«»"\'#@&%+/*';
const IDs = ['GORDA', 'MODULO', 'TITULAR'];
const nuevas = ['MODA','FILO','OLEAJE','CRONICA','CLARA','VERTICAL','ANCHA','MAQUINA','MARCADOR','SENAL'];
const tanda = {AEROSOL:'rubik-spray-paint',GARGOLA:'grenze-gotisch',LAVA:'pilowlava',TRUCO:'trickster'};
const acentuadas = 'ÁÉÍÓÚÜÑáéíóúüñ¿¡«»';

// Registra los contornos que el módulo entrega a Path2D, incluidos sus traslados.
class Registro {
  constructor() { this.tramos = []; }
  moveTo(...v) { this.tramos.push(['M', ...v]); }
  lineTo(...v) { this.tramos.push(['L', ...v]); }
  bezierCurveTo(...v) { this.tramos.push(['C', ...v]); }
  closePath() { this.tramos.push(['Z']); }
  addPath(otro, {a = 1, d = 1, e = 0, f = 0} = {}) {
    for (const [op, ...v] of otro.tramos) {
      for (let j = 0; j < v.length; j += 2) {
        v[j] = v[j] * a + e;
        v[j + 1] = v[j + 1] * d + f;
      }
      this.tramos.push([op, ...v]);
    }
  }
}

function variaciones(familia) {
  const extremos = familia.ejes.filter(e=>e.id!=='cursiva').reduce((estilos, eje) => estilos.flatMap(e =>
    [eje.min, eje.max].map(v => ({...e, [eje.id]: v}))), [{}]);
  return [{}, ...extremos];
}

function contornos(registro) {
  const cerrados = [];
  let puntos;
  for (const [op, ...v] of registro.tramos) {
    assert(v.every(Number.isFinite), 'coordenada inválida');
    if (op === 'M') {
      assert(!puntos, 'contorno abierto antes del siguiente movimiento');
      puntos = [v];
    } else {
      assert(puntos, 'tramo fuera de un contorno');
      const [x, y] = puntos.at(-1);
      if (op === 'L') puntos.push(v);
      else if (op === 'Z') {
        assert(puntos.length >= 3, 'contorno que no delimita un área');
        cerrados.push([...puntos, puntos[0]]);
        puntos = undefined;
      } else {
        for (let paso = 1; paso <= 20; paso++) {
          const t = paso / 20, u = 1 - t;
          const combina = (a, i) => u**3*a + 3*u*u*t*v[i] + 3*u*t*t*v[i+2] + t**3*v[i+4];
          puntos.push([combina(x, 0), combina(y, 1)]);
        }
      }
    }
  }
  assert(!puntos, 'contorno abierto al final');
  return cerrados;
}

function seCruzan(p, q = p) {
  const sentido = ([ax,ay],[bx,by],[cx,cy]) => (bx-ax)*(cy-ay)-(by-ay)*(cx-ax);
  for (let i = 0; i < p.length-1; i++) {
    const a = p[i], b = p[i+1];
    for (let j = p === q ? i+2 : 0; j < q.length-1; j++) {
      const c = q[j], d = q[j+1];
      if (Math.max(a[0],b[0]) <= Math.min(c[0],d[0]) || Math.max(c[0],d[0]) <= Math.min(a[0],b[0]) ||
          Math.max(a[1],b[1]) <= Math.min(c[1],d[1]) || Math.max(c[1],d[1]) <= Math.min(a[1],b[1])) continue;
      const ab1 = sentido(a,b,c), ab2 = sentido(a,b,d), cd1 = sentido(c,d,a), cd2 = sentido(c,d,b);
      if (ab1*ab2 < -1e-7 && cd1*cd2 < -1e-7) return true;
    }
  }
  return false;
}

function cruzaContornos(curvas) {
  return curvas.some((p,i) => seCruzan(p) || curvas.slice(i+1).some(q => seCruzan(p,q)));
}

function comparaPiezas(colocadas, separadas, x, info) {
  assert.equal(colocadas.length,separadas.length,info);
  for (let i=0;i<separadas.length;i++) {
    const a=colocadas[i], b=separadas[i];
    assert.equal(a.pieza,b.pieza,info);
    assert.equal(a.path.tramos.length,b.path.tramos.length,info);
    for (const [j,[op,...v]] of b.path.tramos.entries()) {
      const [otro,...w]=a.path.tramos[j];
      assert.equal(otro,op,info);
      assert(v.every((n,k)=>Math.abs(n-w[k]+(k%2?0:x))<1e-7),info);
    }
  }
}

function verificaContratoYVectores() {
  assert(fs.statSync(archivo).size <= 220000, 'docs/tipos.js excede 220 KB');
  const ctx = {Path2D: Registro};
  vm.runInNewContext(fs.readFileSync(archivo, 'utf8'), ctx, {filename: archivo});
  const api = ctx.flipTipos;
  for (const nombre of ['familias', 'mide', 'traza', 'piezas', 'contornos', 'enForma']) assert.equal(typeof api[nombre], 'function');
  assert.deepEqual(Array.from(api.familias(), f => f.id), [...IDs,...nuevas,...Object.keys(tanda)]);
  const cruces = [];
  const esperados = {GORDA:['ancho','peso'],MODULO:['peso','redondez'],TITULAR:['peso','ancho']};
  for (const familia of api.familias().filter(f=>IDs.includes(f.id))) {
    const {id} = familia;
    const estilos = variaciones(familia);
    assert(familia.nombre);
    assert.deepEqual(Array.from(familia.ejes, e => e.id), [...esperados[id],'cursiva']);
    for (const {min, max, def, id:eje} of familia.ejes) assert(min === 0 && max === 1 && (eje==='cursiva' ? def===0 : def>min && def<max));
    for (const e of estilos) {
      for (const letra of repertorio) {
        const info = `${id} «${letra}» ${JSON.stringify(e)}`;
        try {
          const p = api.traza(letra,id,e,1000);
          const caja = api.mide(letra,id,e,1000);
          const curvas = contornos(p);
          assert(p instanceof Registro && curvas.length > 0, 'glifo vacío');
          if (api.piezas(letra,id,e,1000).some(q=>cruzaContornos(contornos(q.path)))) cruces.push(info);
          assert(caja.ancho > 0 && caja.alto > 0 && caja.avance > 0, 'métrica vacía');
        } catch (error) {
          throw new Error(`${info}: ${error.message}`);
        }
      }
    }
    const clases = [estilos[1], estilos.at(-1)];
    for (const letra of repertorio) {
      // El mismo glifo recibe el extremo que le toca, con independencia del orden y del caché.
      for (const ejes of [clases, [...clases].reverse()]) {
        const muestras = (i, total) => {
          assert.equal(total, 2);
          return ejes[i];
        };
        const m = api.mide(letra.repeat(2),id,muestras,1000);
        const v = api.piezas(letra.repeat(2),id,muestras,1000);
        const p = api.traza(letra.repeat(2),id,muestras,1000);
        assert.deepEqual(p.tramos, api.traza(letra.repeat(2),id,muestras,1000).tramos);
        assert(p.tramos.length > 0);
        for (let i = 0; i < 2; i++) {
          comparaPiezas(v.filter(q => q.indice === i), api.piezas(letra,id,ejes[i],1000),
            m.avances[i].x, `${id} «${letra}» en índice ${i}`);
        }
      }
    }
    const idénticos = api.traza('AÑO ÑANDÚ',id,{},200);
    assert.deepEqual(idénticos.tramos, api.traza('AN\u0303O N\u0303ANDU\u0301',id,()=>({}),200).tramos);
    const m = api.mide('AV TA TO VA YA 17 71',id,{},200), sin = api.mide('AV TA TO VA YA 17 71',id,{acomodo:false},200);
    assert(m.avance < sin.avance, `${id} acomodo sin efecto`);
    assert.equal(api.mide(' ',id,{},1000).alto, 0);
    for (const tipo of ['pildora','circulo','arco']) assert(contornos(api.enForma('02',id,{}, {tipo})).length > 0);
  }
  const B = api.piezas('B','MODULO',{peso:1},1000);
  assert.deepEqual(Array.from(B,q=>q.pieza),[0,1,2]);
  assert(B.every(q=>q.letra==='B' && q.path instanceof Registro));
  const O = api.piezas('O','MODULO',{peso:1},1000);
  assert.equal(O.length,1);
  assert.equal(contornos(O[0].path).length,1,'O llena en el máximo');
  return cruces;
}

async function verificaEnChrome(soloNuevas = false) {
  // El módulo solo, en una página en blanco: no necesita servidor (el banco de láminas vive en tools/tipos).
  const navegador = await launch();
  try {
    if (soloNuevas) return await verificaAñadidas(navegador, true);
    const pagina = await navegador.newPage();
    await pagina.setContent('<!doctype html><meta charset="utf-8"><body>');
    await pagina.addScriptTag({path: archivo});
    await pagina.waitForFunction(() => typeof flipTipos === 'object');
    const resultado = await pagina.evaluate(({repertorio, IDs}) => {
      const api = flipTipos, fallos = [], rendimiento = [];
      const pide = (condición, mensaje) => {if (!condición) fallos.push(mensaje);};
      const canvas = document.createElement('canvas');
      canvas.width = 688; canvas.height = 600;
      const ctx = canvas.getContext('2d', {willReadFrequently:true});
      const ox=50, oy=464, escala=2;
      function tinta(p) {
        ctx.setTransform(1,0,0,1,0,0);
        ctx.clearRect(0,0,canvas.width,canvas.height);
        ctx.setTransform(escala,0,0,escala,ox,oy);
        ctx.fill(p);
        const px=ctx.getImageData(0,0,canvas.width,canvas.height).data;
        let x0=Infinity, x1=-Infinity, y0=Infinity, y1=-Infinity, área=0;
        for(let y=0;y<canvas.height;y++) for(let x=0;x<canvas.width;x++) {
          const alfa=px[(y*canvas.width+x)*4+3];
          if (alfa <= 8) continue;
          x0=Math.min(x0,x); x1=Math.max(x1,x); y0=Math.min(y0,y); y1=Math.max(y1,y); área+=alfa/255;
        }
        return {caja:[(x0-ox)/escala,(y0-oy)/escala,(x1+1-ox)/escala,(y1+1-oy)/escala],área};
      }
      function comparaCaja(texto,id,ejes,cuerpo) {
        const m=api.mide(texto,id,ejes,cuerpo);
        const real=tinta(api.traza(texto,id,ejes,cuerpo));
        const esperada=[m.x,m.y,m.x+m.ancho,m.y+m.alto];
        pide(real.área>0 && esperada.every((n,i)=>Math.abs(n-real.caja[i])<=1), `${id} ${texto} ${JSON.stringify(ejes)} mide ${esperada} y traza ${real.caja}`);
      }
      for (const f of api.familias().filter(f=>IDs.includes(f.id))) {
        const {id}=f;
        for (const letra of repertorio) comparaCaja(letra,id,{},167);
        const esquinas=f.ejes.filter(e=>e.id!=='cursiva').reduce((p,e)=>p.flatMap(q=>[e.min,e.max].map(v=>({...q,[e.id]:v}))),[{}]);
        for (const ejes of esquinas) for (const texto of ['AÑO','noHO','abdg','S2@','17']) comparaCaja(texto,id,ejes,65);
        const mezcla=(i)=>({...esquinas[i%esquinas.length]});
        comparaCaja('SS 17',id,mezcla,100);
        const s = [0,.25,.5,.75,1].map(peso=>tinta(api.traza('S',id,{peso},195)).área);
        pide(s.every((n,i)=>i===0||n>s[i-1]), `${id} S no crece en cinco pasos: ${s.join('/')}`);
        for (const tipo of ['pildora','circulo','arco']) {
          const destino={tipo,x:19,y:-190,ancho:245,alto:tipo==='circulo'?245:121};
          const p=api.enForma('02',id,{},destino);
          const t=tinta(p), [l,a,r,b]=t.caja;
          pide(p instanceof Path2D && t.área>0 && l>=destino.x-1 && a>=destino.y-1 && r<=destino.x+destino.ancho+1 && b<=destino.y+destino.alto+1, `${id} enForma ${tipo}`);
        }
        const texto='CONTRAPULSOS2027ÑÁZ'.repeat(12).slice(0,200);
        for(const [nombre,mandos] of [['objeto',{}],['función',mezcla]]) {
          for(let i=0;i<35;i++) api.traza(texto,id,mandos,1000);
          const ms=[];
          let última;
          for(let i=0;i<96;i++) {
            const t=performance.now(); última=api.traza(texto,id,mandos,1000); ms.push(performance.now()-t);
          }
          ms.sort((a,b)=>a-b);
          const p95=ms[90];
          pide(última instanceof Path2D && p95<4, `${id} 200 letras / ${nombre}: p95 ${p95.toFixed(2)} ms`);
          rendimiento.push({familia:id,ejes:nombre,p95:Number(p95.toFixed(2)),máximo:Number(ms.at(-1).toFixed(2))});
        }
      }
      return {fallos,rendimiento};
    }, {repertorio, IDs});
    for (const q of resultado.rendimiento) console.log(`${q.familia} · ${q.ejes} · 200 letras · p95 ${q.p95} ms · máx ${q.máximo} ms`);
    assert.equal(resultado.fallos.length,0,resultado.fallos.slice(0,20).join('\n'));
    await verificaAñadidas(navegador);
    await verificaTanda(navegador);
  } finally {
    await navegador.close();
  }
}

async function verificaTanda(browser) {
  const propio=process.env.FLIP_TIPOS_URL ? null : await sirveRaiz();
  const url=process.env.FLIP_TIPOS_URL || propio.url;
  const contexto=await browser.newContext();
  try {
    const p=await contexto.newPage(), solicitudes=[];
    p.on('request',r=>{const ruta=new URL(r.url()).pathname;if(ruta.startsWith('/docs/tipos/')) solicitudes.push(ruta);});
    const v160=execFileSync('git',['show','c518e6b:docs/tipos.js'],{cwd:path.dirname(archivo),encoding:'utf8'});
    await p.route(`${url}/docs/tipos-v160.js`,r=>r.fulfill({contentType:'application/javascript',body:v160}));
    await p.goto(`${url}/tools/tipos2/?quieto`);
    assert.equal(solicitudes.length,0);
    const muestra=await p.evaluate(async ({tanda,acentuadas})=>{
      const api=flipTipos, canvas=document.createElement('canvas');
      canvas.width=720; canvas.height=180;
      const k=canvas.getContext('2d',{willReadFrequently:true});
      k.translate(14,130);
      function pixels(p) {
        k.clearRect(-14,-130,canvas.width,canvas.height);
        k.fill(p);
        return new Uint32Array(k.getImageData(0,0,canvas.width,canvas.height).data.buffer);
      }
      const salida=[], fallos=[], pide=(sí,mensaje)=>{if(!sí)fallos.push(mensaje);};
      for (const id of Object.keys(tanda)) {
        const f=api.familias().find(x=>x.id===id);
        pide(!f.lista,`${id} llegó antes de usarla`);
        pide(f.ejes.some(e=>e.id==='cursiva') && f.ejes.some(e=>e.id==='peso')===(id==='GARGOLA'),`${id} ejes`);
        pide(f.caja===(id==='LAVA'?'unicase':'mixta'),`${id} caja`);
        const inicial=pixels(api.traza('UN',id,{},72)), gorda=pixels(api.traza('UN','GORDA',{},72));
        pide(inicial.every((v,i)=>v===gorda[i]),`${id} repuesto de espera`);
        const promesa=f.carga();
        pide(promesa===f.carga(),`${id} promesa duplicada`);
        await promesa;
        pide(api.familias().find(x=>x.id===id).lista,`${id} no lista`);
        for (const letra of acentuadas+'0123456789') for (const cursiva of [0,1]) {
          const caja=api.mide(letra,id,{cursiva},28).avances[0]?.caja;
          pide(caja?.alto>0 && caja.ancho>0,`${id} sin tinta para ${letra}`);
          pide(JSON.stringify(api.contornos(letra,id,{cursiva},28))===JSON.stringify(api.contornos(letra.normalize('NFD'),id,{cursiva},28)),`${id} NFC/NFD ${letra}`);
        }
        const izq=api.mide('Coyoacán',id,{},80), der=api.mide('Coyoacán',id,{cursiva:1},80);
        pide(izq.avance===der.avance && JSON.stringify(izq.caja)!==JSON.stringify(der.caja),`${id} cursiva o avance`);
        if (id==='GARGOLA') pide(api.mide('A',id,{peso:0},80).ancho!==api.mide('A',id,{peso:1},80).ancho,`${id} peso`);
        const texto='UN MARTES Coyoacán «Ñú» 28 ÁÉÓÜÑ'.repeat(8).slice(0,200);
        for (const cursiva of [0,1]) {
          const ejes={cursiva};
          for(let i=0;i<28;i++) api.traza(texto,id,ejes,1000);
          const tiempos=[];
          for(let i=0;i<80;i++) {
            const t=performance.now(); api.traza(texto,id,ejes,1000); tiempos.push(performance.now()-t);
          }
          tiempos.sort((a,b)=>a-b);
          salida.push({id,cursiva,p95:tiempos[75]});
        }
      }
      return {fallos,salida};
    },{tanda,acentuadas});
    assert.deepEqual(solicitudes,Object.values(tanda).map(x=>`/docs/tipos/${x}.json`));
    assert.deepEqual(muestra.fallos,[]);
    for (const x of muestra.salida) console.log('TANDA67 '+JSON.stringify(x));
    for (const x of muestra.salida) if (x.id!=='AEROSOL') assert(x.p95<4,`${x.id} supera 4 ms`);
    const pesos=Object.values(tanda).map(nombre=>fs.statSync(path.join(path.dirname(archivo),'tipos',nombre+'.json')).size);
    assert(pesos[0]<=350000 && pesos.reduce((a,b)=>a+b,0)<=700000);
    const fotos=await p.evaluate(()=>{globalThis.actual67=flipTipos; return actual67.familias().length;});
    assert.equal(fotos,17);
    await p.addScriptTag({url:`${url}/docs/tipos-v160.js`});
    const pixel=await p.evaluate(async()=>{
      const base=flipTipos, actual=actual67;
      const canvas=document.createElement('canvas');canvas.width=850;canvas.height=210;
      const k=canvas.getContext('2d',{willReadFrequently:true});k.translate(15,154);
      function foto(api,f,e,texto,cuerpo) {
        k.clearRect(-15,-154,850,210);k.fill(api.traza(texto,f,e,cuerpo));
        return new Uint32Array(k.getImageData(0,0,850,210).data.buffer);
      }
      const familias=base.familias().concat({id:'GORDA',nombre:'ESTRECHA',ejes:[],carga:()=>Promise.resolve()});
      let distintos=0, comparaciones=0;
      for(const f of familias) {
        await Promise.all([f.carga(),actual.familias().find(a=>a.id===f.id).carga()]);
        for (const cursiva of [0,1]) for(const valor of [0,.5,1]) for (const cuerpo of [28,75]) {
          const e=Object.fromEntries(f.ejes.map(e=>[e.id,valor]));
          Object.assign(e,f.nombre==='ESTRECHA'?{ancho:.1,peso:.82,cursiva}:{cursiva});
          for(const texto of ['UN MARTES','Coyoacán','«Ñú» 28','AV LT Yo ¡DIÁLOGO!']) {
            const a=foto(base,f.id,e,texto,cuerpo),b=foto(actual,f.id,e,texto,cuerpo);
            for(let i=0;i<a.length;i++) distintos+=Number(a[i]!==b[i]);
            comparaciones++;
          }
        }
      }
      return {familias:familias.length,distintos,comparaciones};
    });
    assert.equal(pixel.distintos,0);
    console.log('PIX67 '+JSON.stringify(pixel));
    if (process.env.FLIP_TANDA_METRICAS) fs.writeFileSync(process.env.FLIP_TANDA_METRICAS,JSON.stringify({velocidad:muestra.salida,pixel}));
  } finally {
    await contexto.close();
    if (propio) await propio.cierra();
  }
}

async function verificaAñadidas(browser, repaso = false) {
  // (el banco vive en tools/ y los datos en docs/tipos/: servidor propio de la raíz, salvo que se dé uno)
  const propio=process.env.FLIP_TIPOS_URL ? null : await sirveRaiz();
  const url=process.env.FLIP_TIPOS_URL || propio.url;
  const contexto=await browser.newContext();
  try {
    const p=await contexto.newPage(), solicitudes=[];
    p.on('request',r=>{if (new URL(r.url()).pathname.startsWith('/docs/tipos/')) solicitudes.push(r.url());});
    await p.goto(`${url}/tools/tipos2/?quieto`);
    assert.equal(solicitudes.length,0,'El arranque pidió archivos de familias');
    if (!repaso) {
      const vieja=execFileSync('git',['show','c2e285d:docs/tipos.js'],{cwd:path.dirname(archivo),encoding:'utf8'});
      await p.evaluate(()=>{globalThis.tiposNuevos=flipTipos;});
      await p.addScriptTag({content:vieja});
      await p.evaluate(()=>{globalThis.tiposBase=flipTipos;globalThis.flipTipos=tiposNuevos;});
      const pixels=await p.evaluate(({IDs, repertorio})=>{
        const escenarios=IDs.map(id=>[id,id,{}]);
        escenarios.push(['ESTRECHA','GORDA',{ancho:.1,peso:.82}]);
        const canvas=document.createElement('canvas'); canvas.width=950; canvas.height=260;
        const ctx=canvas.getContext('2d',{willReadFrequently:true});
        function datos(path) {
          ctx.clearRect(-15,-173,canvas.width,canvas.height);ctx.fill(path);
          return new Uint32Array(ctx.getImageData(0,0,canvas.width,canvas.height).data.buffer);
        }
        ctx.translate(15,173);
        const resumen={};
        for (const [nombre,id,base] of escenarios) {
          let distintos=0, escenas=0;
          for (const ej of [base,{...base,peso:.2},{...base,peso:.92}]) {
            const textos=[...repertorio,'UN MARTES','Coyoacán','AÑO ÑANDÚ 2027','año áéíóúüñ'];
            for (const texto of textos) {
              const a=datos(tiposBase.traza(texto,id,ej,112)), b=datos(flipTipos.traza(texto,id,{...ej,cursiva:0},112));
              for (let i=0;i<a.length;i++) distintos+=Number(a[i]!==b[i]);
              escenas++;
            }
          }
          resumen[nombre]={distintos,escenas};
        }
        return resumen;
      }, {IDs,repertorio});
      for (const [id,r] of Object.entries(pixels)) assert.equal(r.distintos,0,`${id} cambió con cursiva 0`);
      console.log('PÍXELES '+JSON.stringify(pixels));
    }

    const cdp=await contexto.newCDPSession(p);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled',{cacheDisabled:true});
    await cdp.send('Network.emulateNetworkConditions',{offline:false, latency:150, downloadThroughput:62500, uploadThroughput:31250});
    const resultado=await p.evaluate(async ({nuevas,acentuadas})=>{
      const api=flipTipos, fallos=[], resultado=[];
      const pide=(condición,mensaje)=>{if(!condición)fallos.push(mensaje);};
      const glifo='CONTRAPULSOS';
      const canvas=document.createElement('canvas');canvas.width=250;canvas.height=210;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.translate(10,140);
      const pinta=path=>{ctx.clearRect(-10,-140,250,210);ctx.fill(path);return ctx.getImageData(0,0,250,210).data;};
      const forma=(letra,id,eje)=>api.contornos(letra,id,eje,1000)[0]?.tramos;
      function desdeTramos(grupos) {
        const p=new Path2D();
        for (const g of grupos) for (const [op,...v] of g.tramos) {
          if(op==='M')p.moveTo(...v); else if(op==='L')p.lineTo(...v); else if(op==='C')p.bezierCurveTo(...v); else p.closePath();
        }
        return p;
      }
      for (const id of nuevas) {
        const f=api.familias().find(f=>f.id===id), ejes=f.ejes.map(e=>e.id);
        pide(!f.lista && ejes.includes('cursiva'),`${id} ya cargó o carece de cursiva al inicio`);
        pide(ejes.includes('peso')===!['SENAL','MAQUINA'].includes(id),`${id} contrato del peso`);
        pide(ejes.includes('barrido')===(id==='SENAL'),`${id} contrato de barrido`);
        const inicio=performance.now();
        const mientras=api.traza('A',id,{},90), gorda=api.traza('A','GORDA',{},90);
        const carga=f.carga();
        pide(carga===f.carga(),`${id} duplica la promesa`);
        const gordaBytes=pinta(gorda);
        pide(pinta(mientras).every((b,i)=>b===gordaBytes[i]),`${id} no cae a GORDA mientras carga`);
        pide(api.mide('A',id,{},90).avance===api.mide('A','GORDA',{},90).avance,`${id} mide otra cosa mientras carga`);
        await carga;
        const red=performance.now()-inicio;
        pide(api.familias().find(familia=>familia.id===id).lista,`${id} no se declaró lista`);
        let t=performance.now(); api.traza(glifo,id,{},300); const frío=performance.now()-t;
        const caliente=[];
        for (let i=0;i<16;i++) {
          t=performance.now();
          for (let j=0;j<80;j++) api.traza(glifo,id,{},300);
          caliente.push((performance.now()-t)/80);
        }
        caliente.sort((a,b)=>a-b);
        for (const cursiva of [0,1]) {
          const eje={cursiva};
          for (const letra of acentuadas) {
            const m=api.mide(letra,id,eje,28),c=m.avances[0]?.caja;
            pide(c?.ancho>0&&c.alto>0&&m.avance>0,`${id} ${letra} sin tinta/avance (${cursiva})`);
            pide(JSON.stringify(forma(letra,id,eje))===JSON.stringify(forma(letra.normalize('NFD'),id,eje)),`${id} ${letra} NFC/NFD`);
          }
          const texto='Coyoacán', path=api.traza(texto,id,eje,30), compuesto=desdeTramos(api.contornos(texto,id,eje,30));
          const a=pinta(path), b=pinta(compuesto);
          pide(a.every((v,i)=>Math.abs(v-b[i])<=12),`${id} difiere al reconstruir tramos`);
          const espacio=api.mide(' ',id,eje,30).avances[0];
          pide(espacio?.avance>0 && espacio.caja===null,`${id} pinta un espacio`);
        }
        pide(JSON.stringify(forma('g',id,{}))!==JSON.stringify(forma('g',id,{cursiva:1})),`${id} cursiva sin cambio`);
        if (ejes.includes('peso')) {
          pide(JSON.stringify(forma('A',id,{peso:0}))!==JSON.stringify(forma('A',id,{peso:1})),`${id} peso sin cambio`);
          const texto='AV To LT Yo r. ¡Año!';
          pide(api.mide(texto,id,{},300).avance!==api.mide(texto,id,{acomodo:false},300).avance,`${id} sin kerning`);
        } else {
          for (const cursiva of [0,1]) {
            const m=api.mide('AV To LT Yo r. ñó @|¦¶',id,{cursiva},300);
            pide(m.avances.every((v,i)=>Math.abs(v.x-i*m.avances[0].avance)<1e-7),`${id} perdió la celda fija (${cursiva})`);
          }
        }
        if (id==='SENAL') pide(JSON.stringify(forma('N',id,{barrido:0}))!==JSON.stringify(forma('N',id,{barrido:1})), 'Sin barrido');
        if (id==='MAQUINA') for (const cursiva of [0,1]) {
          const tramos=forma('Á',id,{cursiva}), marca=tramos.slice(0,tramos.findIndex(t=>t[0]==='Z'));
          const pendientes=marca.slice(1).map((b,i)=>Math.abs(Math.atan2(b[2]-marca[i][2],Math.abs(b[1]-marca[i][1]))));
          pide(pendientes.some(a=>a>.54 && a<.65),`MÁQUINA conserva un agudo demasiado tendido (${cursiva})`);
        }
        pide(api.mide('↕←→…',id,{},28).avances.every(v=>v.caja?.ancho>0),`${id} sin repuesto de signos`);
        for (const letra of ['µ','¤']) pide(JSON.stringify(forma(letra,id,{}))!==JSON.stringify(forma('?',id,{})),`${id} no conserva ${letra}`);
        resultado.push({id,red,frío,mediana:caliente[7],p95:caliente[14]});
      }
      return {fallos,resultado};
    }, {nuevas,acentuadas});
    for (const r of resultado.resultado) console.log('DATOS '+JSON.stringify(r));
    assert.equal(solicitudes.length,nuevas.length,'No hubo exactamente una petición por familia');
    assert.deepEqual(resultado.fallos,[]);
    await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
    const costos=await p.evaluate(nuevas=>{
      const canvas=document.createElement('canvas'), k=canvas.getContext('2d');
      return nuevas.map(id=>({id,costos:[1080,2560].map(w=>{
        canvas.width=w; canvas.height=Math.round(w*1.25);
        k.setTransform(1,0,0,1,20,w*.50);
        const t=[];
        for(let i=0;i<20;i++) {
          const inicio=performance.now();
          k.clearRect(-20,-w*.50,canvas.width,canvas.height);
          k.fill(flipTipos.traza('CONTRAPULSOS',id,{},w/12));
          t.push(performance.now()-inicio);
        }
        return Math.max(...t);
      })}));
    },nuevas);
    for (const r of costos) console.log('CUADRO '+JSON.stringify(r));
    assert(costos.every(r=>r.costos.every(ms=>ms<=50)),'Trazar 12 letras con CPU ×4 excedió 50 ms');
  } finally {
    await contexto.close();
    if (propio) await propio.cierra();
  }
}

(async () => {
  if (process.argv.includes('--tanda')) {
    const navegador=await launch();
    try {await verificaTanda(navegador);} finally {await navegador.close();}
    return;
  }
  if (process.argv.includes('--nuevas')) {
    await verificaEnChrome(true);
    console.log('TIPOS · ampliación verificada');
    return;
  }
  const cruces = verificaContratoYVectores();
  if (cruces.length) console.error(`Cruces propios (${cruces.length}): ${cruces.join(' · ')}`);
  await verificaEnChrome();
  assert.equal(cruces.length,0,'contornos con cruces propios');
  console.log('TIPOS · contrato, contornos, caja, ejes, piezas, enForma y presupuesto verificados');
})().catch(e=>{
  console.error(e);
  process.exitCode=1;
});
