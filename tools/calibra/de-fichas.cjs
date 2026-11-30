'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { P, medir, materialNominal } = require('./mide.cjs');
const { validar } = require('./compara.cjs');
const IDS = ['RETRATO400','CALIDO200','CINE500T','CALLE400','AMBAR160','CINE250D','VIVA50','REPORTAJE64','CRUZADO100','PLATA200','REVES200','PURPURA400','BNFINO100','BNCLASICO400','BNORTO80','BNNOCHE3200'];
const decimal = x => Number(x.toFixed(5)).toString();
function tolerancia(v) {
  const t = typeof v === 'number' ? v : Number(String(v).replace(/^±\s*/, '').replace(/\s*nm$/, ''));
  if (!(t > 0 && Number.isFinite(t))) throw Error('Tolerancia de lectura inválida');
  return t;
}
function cruce(puntos, nivel) {
  for (let i=1; i<puntos.length; i++) {
    const [x0,d0] = puntos[i-1], [x1,d1] = puntos[i];
    if (d1 !== d0 && (nivel-d0)*(nivel-d1) <= 0) return {x:x0+(x1-x0)*(nivel-d0)/(d1-d0), pendiente:(d1-d0)/(x1-x0)};
  }
  throw Error('El nivel de anclaje queda fuera de la cuña');
}
function alinear(id, dato, capas) {
  const base = materialNominal(P.STOCKS[id]);
  const e = tolerancia(dato.tolerancia.logE), d = tolerancia(dato.tolerancia.densidad);
  const ref = /ref\.\s*18\s*%\s*gris\s*=\s*(-?\d+(?:\.\d+)?)/i.exec(dato.unidad);
  if (Number.isFinite(dato.logHGris)) return {origen:dato.logHGris, metodo:'Cero de la escala Camera Stops', incertidumbreLogH:e};
  if (ref) return {origen:+ref[1], metodo:'Log H Ref de la ficha', incertidumbreLogH:e};
  const rev = P.STOCKS[id].kind === 'reversal', canal = rev ? 'G' : (capas.V ? 'V' : 'G');
  const capa = capas[canal], nivel = rev ? 1 : capa.dmin+0.1;
  const ancla = cruce(capa.puntos,nivel);
  let modelo;
  if (rev) {
    const xs = Array.from({length:141},(_,i) => (i-60)/10);
    const keys = xs.map(x => 'curva.G.D@'+decimal(x)), m = medir(id,P.STOCKS[id],keys);
    modelo = cruce(xs.map((x,i) => [x,m[keys[i]].valor]), nivel).x;
  } else modelo = medir(id,base,['curva.'+canal+'.velocidad'])['curva.'+canal+'.velocidad'].valor;
  if (!Number.isFinite(modelo)) throw Error(id + ': no hay ancla de fábrica');
  return {origen:ancla.x-modelo, metodo:rev?'Registro común en D verde = 1,00':'Registro en Dmín + 0,10 de '+canal,
    xFicha:ancla.x, xFabrica:modelo, incertidumbreLogH:e+(rev?d:2*d)/Math.abs(ancla.pendiente)};
}
function convertir(archivo, revision = []) {
  if (!Array.isArray(archivo.peliculas)) throw Error('Se requiere la lista peliculas');
  const doc = {version:1, peliculas:{}, cobertura:{}, revision};
  const vistos = new Set();
  for (const original of archivo.peliculas) {
    const f = structuredClone(original), n = f.arquetipo, id = IDS[n-1];
    if (vistos.has(n)) throw Error('Arquetipo repetido: '+n);
    vistos.add(n);
    for (const r of revision.filter(r => r.arquetipo === n)) {
      if (!Object.hasOwn(f,r.campo)) throw Error('Campo desconocido en revisión: '+r.campo);
      Object.assign(f[r.campo], r.cambios);
    }
    const omite = [];
    doc.cobertura[n] = {referencia:f.referencia, id:id ?? null, omite};
    if (!id || !f.fuente) { omite.push(id?'Sin ficha disponible':'Material de copia'); continue; }
    const objetivos = {}, ficha = {objetivos};
    // El proceso de estos looks se aparta del proceso nominal de su referencia.
    const procesoDistinto = [9,11].includes(n);
    if ([10,12].includes(n)) ficha.materialNominal = true;
    function agrega(ruta,valor,unidad,tol,dato,detalle='',diagnostico=false) {
      if (!Number.isFinite(valor)) throw Error(id+' '+ruta+': valor inválido');
      const fuente = [f.fuente.titulo, f.fuente.url, 'p. '+dato.pagina, detalle].filter(Boolean).join(' · ');
      objetivos[ruta] = {valor,unidad,tolerancia:tol,fuente,...(dato.lecturaAproximada?{aproximado:true}:{}), ...((diagnostico || procesoDistinto)?{diagnostico:true}:{})};
    }
    // Dos velocidades para la misma emulsión permiten medir un cambio relativo a igual iluminancia.
    const par=f.sensibilidad_iso?.parIluminantes;
    if (par) agrega('equilibrio.compensacion2850',Math.log2(par.dia/par.tungsteno),'EV',par.tolerancia,
      f.sensibilidad_iso,'Diagnóstico de iluminantes: 5500 K a 2850 K, igual iluminancia',true);
    const cv = f.curva_caracteristica;
    if (cv) {
      const capas = cv.valor.puntos ? {V:cv.valor} : cv.valor.unica ? {V:cv.valor.unica} : cv.valor;
      for (const serie of Object.values(capas)) {
        if (!Array.isArray(serie.puntos) || serie.puntos.length < 2 || serie.puntos.some((p,i) =>
          !Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite) || (i && p[0] <= serie.puntos[i-1][0])))
          throw Error(id + ': cuña inválida');
      }
      const eje = ficha.eje = alinear(id,cv,capas), tol = tolerancia(cv.tolerancia.densidad);
      eje.escala = /relativ/i.test(cv.unidad) ? 'log H relativo de la ficha' : 'log H (lux·s)';
      ficha.puntos = {};
      for (const [c, serie] of Object.entries(capas)) {
        const rev = P.STOCKS[id].kind === 'reversal', rel = x => decimal(x-eje.origen);
        const puntos = new Map(serie.puntos);
        // El extremo dibujado de la ficha es una lectura finita, incluso si aún sube.
        for (const [x,y] of [[serie.logE_min,rev?serie.dmax:serie.dmin],[serie.logE_max,rev?serie.dmin:serie.dmax]])
          if (Number.isFinite(x) && !puntos.has(x)) puntos.set(x,y);
        ficha.puntos[c] = [...puntos].sort((a,b)=>a[0]-b[0]);
        for (const [x,y] of ficha.puntos[c]) agrega('curva.'+c+'.D@'+rel(x),y,'D',tol,cv,eje.escala+' '+x,cv.soloDiagnostico);
        const lo=serie.dmin+0.25*(serie.dmax-serie.dmin), hi=serie.dmin+0.75*(serie.dmax-serie.dmin);
        if (Number.isFinite(serie.gamma)) {
          const a=cruce(ficha.puntos[c],rev?hi:lo).x,b=cruce(ficha.puntos[c],rev?lo:hi).x;
          agrega('tramo.'+c+'@'+rel(a)+':'+rel(b),serie.gamma,'D/logH',2*tol/(b-a),cv,'Pendiente central 25–75 %; tolerancia propagada',cv.soloDiagnostico);
        }
      }
    }
    const sn=f.sensibilidad_espectral;
    if (sn) {
      ficha.ajustarBandas=true;
      for (const [c,serie] of Object.entries(sn.valor)) for (const [campo,k] of [['pico_nm','pico'],['mitad_izq_nm','izq'],['mitad_der_nm','der']])
        if (serie[campo] != null) agrega('sens.'+c+'.'+k,serie[campo],'nm',tolerancia(sn.tolerancia.longitud_onda),sn,sn.picoAzulAmbiguo && c==='B' && k==='pico'?'Doble cresta dentro de la incertidumbre de altura':'',sn.picoAzulAmbiguo && c==='B' && k==='pico');
      if (sn.mesetaNm) ficha.mesetaAzulNm = sn.mesetaNm;
    }
    const tin=f.densidad_espectral_tintes;
    if (tin && P.STOCKS[id].kind === 'negative') {
      for (const [nombre,c] of [['amarillo','Y'],['magenta','M'],['cian','C']]) {
        const t=tin.valor[nombre];
        if (t.pico_nm > 700 || t.pico_nm < 400) {
          omite.push('Máximo regional '+c+' fuera de la ventana instrumental de 400–700 nm');
          continue;
        }
        agrega('neutro.'+c+'.pico',t.pico_nm,'nm',tolerancia(tin.tolerancia.longitud_onda),tin,'Máximo regional del neutro 400–700 nm');
        agrega('neutro.'+c+'.densidad',t.densidad,'D',tolerancia(tin.tolerancia.densidad),tin,'Neutro medio de la ficha frente al gris de referencia');
      }
      agrega('neutro.baseMin',tin.valor.densidad_minima,'D',tolerancia(tin.tolerancia.densidad),tin,'Mínimo espectral 400–700 nm de la base');
    }
    const rms=f.granularidad_rms;
    if (rms) agrega((/sobre Dmin|neta/i.test(rms.unidad)?'rms':'rmsTotal')+'.35mm',rms.valor,'1000sigmaD',rms.tolerancia??0.5,rms,'35 mm; ±0,5 por redondeo si falta tolerancia', rms.soloDiagnostico || n===9);
    const mtf=f.mtf_50;
    if (mtf && cv && ['R','G','B'].every(c=>mtf.valor[c]>0)) ficha.ajustarDispersion=true;
    if (mtf) for (const [c,v] of Object.entries(mtf.valor)) agrega('mtf50.grande.'+c,v,'ciclos/mm',tolerancia(mtf.tolerancia),mtf,'Diagnóstico: MTF publicada frente a dispersión sola',true);
    const luz=f.equilibrio_color, kelvin=luz && /(\d{4})\s*K/.exec(luz.valor);
    if (kelvin && P.STOCKS[id].kind!=='mono') agrega('equilibrio.K',+kelvin[1],'K',luz.tolerancia??0.5,luz,'Kelvin nominal');
    if (f.sensibilidad_iso) omite.push('ISO/EI sin exposición absoluta del motor');
    if (f.indice_grano_impresion) omite.push('Índice perceptual de copia sin equivalente RMS');
    if (f.reciprocidad || f.proceso_revelado) omite.push('Proceso y reciprocidad como condiciones de referencia');
    if (!Object.keys(objetivos).length) {omite.push('Sin magnitud instrumental comparable');continue;}
    if (cv && !procesoDistinto && ![15,16].includes(n)) {
      const cs=P.STOCKS[id].kind==='mono'?['V']:['R','G','B'];
      ficha.parametros=['gray',...cs.map(c=>'gamma.'+c),...cs.map(c=>'dmax.'+c)];
      if (P.STOCKS[id].kind==='reversal') ficha.parametros=['gray',...cs.map(c=>'gamma.'+c),...cs.map(c=>'gananciaDiapo.'+c)];
      if (cs.length===3) ficha.parametros.push('desfase.R','desfase.B');
      if (cs.length===1) ficha.parametros.push('dmin.V');
      else ficha.parametros.push(...cs.map(c=>'baseD.'+c));
      if (tin) ficha.parametros.push(...cs.map(c=>'tinteNm.'+c));
      if (rms && !rms.soloDiagnostico) ficha.parametros.push('grain.factor');
    }
    if (ficha.materialNominal) {
      for (const [ruta,o] of Object.entries({...objetivos})) objetivos['look.'+ruta] = {
        ...o, diagnostico:true, fuente:o.fuente+' · comparación orientativa después del efecto creativo'
      };
    }
    doc.peliculas[id]=ficha;
  }
  return validar(doc);
}
function ejecutar(entrada, salida) {
  const bytes=fs.readFileSync(entrada), side=path.join(path.dirname(entrada),'revision-calibra.json');
  const revision=fs.existsSync(side)?JSON.parse(fs.readFileSync(side,'utf8')):null;
  if (revision && revision.sha256!==crypto.createHash('sha256').update(bytes).digest('hex')) throw Error('La revisión corresponde a otra transcripción');
  const doc=convertir(JSON.parse(bytes), revision?.revision);
  const raiz=fs.realpathSync(path.join(__dirname,'../..')), carpeta=fs.realpathSync(path.dirname(salida));
  const destino=path.join(carpeta,path.basename(salida));
  if (carpeta===raiz || carpeta.startsWith(raiz+path.sep) || destino===fs.realpathSync(entrada)) throw Error('La salida debe estar fuera del repo y ser distinta del original');
  const tmp=fs.mkdtempSync(path.join(carpeta,'.objetivos-'));
  try { const nombre=path.join(tmp,'datos');fs.writeFileSync(nombre,JSON.stringify(doc,null,2)+'\n');fs.renameSync(nombre,destino); }
  finally {fs.rmSync(tmp,{recursive:true,force:true});}
  return doc;
}
if (require.main===module) {
  try { const args=process.argv.slice(2);if(args.length!==2) throw Error('Uso: node de-fichas.cjs fichas.json salida-objetivos.json');
    console.log(Object.keys(ejecutar(...args).peliculas).length+' películas con objetivos'); }
  catch(e){ console.error(e.message);process.exitCode=2; }
}
module.exports={convertir,alinear,ejecutar};
