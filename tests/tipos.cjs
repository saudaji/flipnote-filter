'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {launch} = require('./lib/harness.cjs');

const archivo = path.join(__dirname, '..', 'docs', 'tipos.js');
const repertorio = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789ÁÉÍÓÚÜÑáéíóúüñ¡!¿?.,:;-–()«»"\'#@&%+/*';
const IDs = ['GORDA', 'MODULO', 'TITULAR'];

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
  const extremos = familia.ejes.reduce((estilos, eje) => estilos.flatMap(e =>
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
  for (const nombre of ['familias', 'mide', 'traza', 'piezas', 'enForma']) assert.equal(typeof api[nombre], 'function');
  assert.deepEqual(Array.from(api.familias(), f => f.id), IDs);
  const cruces = [];
  const esperados = {GORDA:['ancho','peso'],MODULO:['peso','redondez'],TITULAR:['peso','ancho']};
  for (const familia of api.familias()) {
    const {id} = familia;
    const estilos = variaciones(familia);
    assert(familia.nombre);
    assert.deepEqual(Array.from(familia.ejes, e => e.id), esperados[id]);
    for (const {min, max, def} of familia.ejes) assert(min === 0 && max === 1 && def > min && def < max);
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

async function verificaEnChrome() {
  // El módulo solo, en una página en blanco: no necesita servidor (el banco de láminas vive en tools/tipos).
  const navegador = await launch();
  try {
    const pagina = await navegador.newPage();
    await pagina.setContent('<!doctype html><meta charset="utf-8"><body>');
    await pagina.addScriptTag({path: archivo});
    await pagina.waitForFunction(() => typeof flipTipos === 'object');
    const resultado = await pagina.evaluate(({repertorio}) => {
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
      for (const f of api.familias()) {
        const {id}=f;
        for (const letra of repertorio) comparaCaja(letra,id,{},167);
        const esquinas=f.ejes.reduce((p,e)=>p.flatMap(q=>[e.min,e.max].map(v=>({...q,[e.id]:v}))),[{}]);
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
    }, {repertorio});
    for (const q of resultado.rendimiento) console.log(`${q.familia} · ${q.ejes} · 200 letras · p95 ${q.p95} ms · máx ${q.máximo} ms`);
    assert.equal(resultado.fallos.length,0,resultado.fallos.slice(0,20).join('\n'));
  } finally {
    await navegador.close();
  }
}

(async () => {
  const cruces = verificaContratoYVectores();
  if (cruces.length) console.error(`Cruces propios (${cruces.length}): ${cruces.join(' · ')}`);
  await verificaEnChrome();
  assert.equal(cruces.length,0,'contornos con cruces propios');
  console.log('TIPOS · contrato, contornos, caja, ejes, piezas, enForma y presupuesto verificados');
})().catch(e=>{
  console.error(e);
  process.exitCode=1;
});
