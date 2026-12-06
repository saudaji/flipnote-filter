'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { P, curva, banda, medir } = require('../tools/calibra/mide.cjs');
const { lector, bandas } = require('../tools/calibra/densitometro.cjs');
const { compara } = require('../tools/calibra/compara.cjs');
const { ajusta } = require('../tools/calibra/ajusta.cjs');

function cerca(a, b, tol = 1e-8) {
  assert.ok(Number.isFinite(a) && Math.abs(a-b) <= tol, String(a) + ' fuera de ' + b + ' ± ' + tol);
}
const gamma = 0.65, D = x => 0.2 + Math.max(0, Math.min(2, gamma * x));
const c = curva(D, 0.2, 2.2, false, -4, 6);
cerca(c.gamma, gamma, 0.005);
cerca(c.ci, gamma);
cerca(c.velocidad, 0.1/gamma);
cerca(c.latitud, 1.8/gamma/Math.log10(2));
const espectro = banda([400,410,420,430,440,450], [0,0.25,1,0.75,0.5,0.25]);
cerca(espectro.izq, 410+10/3);
cerca(espectro.der, 440);
cerca(espectro.ancho, 440-espectro.izq);
assert.equal(banda([400,410,420],[0,0.7,1]).der,null);
for (const b of [...bandas.M,...bandas.A,bandas.V]) cerca(lector(P.LAM,b)(P.LAM.map(() => 0.1)),1);

const plata = structuredClone(P.STOCKS.BNFINO100);
Object.assign(plata, {gamma:[gamma,gamma,gamma], dmin:[0.25,0.25,0.25], dmax:[2.25,2.25,2.25],
  gray:0, sub:{share:[1,0,0],shift:[0,0,0]}, grain:{rho:[2,2,2],sat:0}, scatter:4});
const m = medir('BNFINO100',plata);
cerca(m['curva.V.gamma'].valor,gamma,0.005);
cerca(m['curva.V.D@0'].valor,1.25);
cerca(m['curva.V.dmin'].valor,0.25);
cerca(m['curva.V.dmax'].valor,2.25);
cerca(m['mascara.V'].valor,0.25);
// Al revelar la mitad de cristales (D neta 1), sigma = 2*sqrt(0.5 / (2*A)).
cerca(m['rms.35mm'].valor,1000/(24*Math.sqrt(Math.PI)),0.001);
cerca(m['rmsTotal.35mm'].valor,1000*Math.sqrt(0.75)/(24*Math.sqrt(Math.PI)),0.001);
const f50 = m['mtf50.chico.V'].valor;
cerca(Math.exp(-2*Math.PI**2*(0.004*f50)**2),0.5);
assert.equal(m['mtf50.grande.V'].valor,null);
const sinMascara = medir('CRUZADO100');
for (const k of ['R','G','B']) cerca(sinMascara['mascara.'+k].valor,0.06);
const diapo = medir('VIVA50');
for (const k of ['R','G','B']) {
  assert.ok(diapo['curva.'+k+'.D@-1'].valor > diapo['curva.'+k+'.D@1'].valor);
  assert.ok(diapo['curva.'+k+'.gamma'].valor < 0);
  assert.equal(diapo['mascara.'+k].valor,null);
  assert.equal(diapo['curva.'+k+'.velocidad'].valor,null);
}
assert.equal(diapo['copia.gamma'].valor,null);
const volteada = structuredClone(P.STOCKS.REVES200);
volteada.shoot.sens[2] = P.LAM.map(l => Math.exp(-((l-520)**2)/80));
cerca(medir('REVES200',volteada,['sens.B.pico'])['sens.B.pico'].valor,520);
const noche = medir('BNNOCHE3200');
cerca(noche['rms.35mm'].valor / noche['rms.super8'].valor, Math.sqrt(P.STOCKS.BNNOCHE3200.grain.calm.by));

const obs = (valor, unidad, tolerancia) => ({valor, unidad, tolerancia, fuente:'INVENTADO · prueba'});
const real = P.STOCKS.BNFINO100, perturbada = structuredClone(real);
perturbada.gamma.fill(0.79);
const objetivo = medir('BNFINO100',perturbada,['curva.V.gamma'])['curva.V.gamma'].valor;
const ficha = {parametros:['gamma.V'], objetivos:{'curva.V.gamma':obs(objetivo,'D/logH',0.001)}};
const doc = {version:1,peliculas:{BNFINO100:ficha}};
const fila = compara(doc).BNFINO100[0];
assert.equal(fila.dentro,false);
cerca(fila.error,fila.nuestro-objetivo);
const original = structuredClone(real), p = ajusta(doc);
cerca(p.despues['gamma.V'],0.79,0.0001);
assert.ok(p.errorDespues < 0.01 && p.errorAntes > 1);
assert.deepEqual(ajusta(doc),p);
assert.deepEqual(real,original);
const fichaNula = {objetivos:{'copia.gamma':obs(1,'logY/logH',0.1)}};
const inv = {version:1,peliculas:{VIVA50:fichaNula}};
assert.equal(compara(inv).VIVA50[0].dentro,null);
assert.throws(() => ajusta(inv),/sin medición/);
for (const id of ['BNORTO80','BNNOCHE3200']) assert.throws(() => ajusta({version:1,peliculas:{[id]:ficha}}),/protegida/);
assert.throws(() => compara({version:1,peliculas:{BNFINO100:{objetivos:{'curva.V.gamma':obs(1,'nm',1)}}}}),/requiere/);
assert.throws(() => compara({version:1,peliculas:{BNFINO100:{objetivos:{desconocido:obs(1,'D',1)}}}}),/desconocida/);
const dos = {version:1,peliculas:{...doc.peliculas,BNORTO80:ficha}};
assert.throws(() => ajusta(dos),/Elige/);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'film-calibra-'));
try {
  const archivo = path.join(tmp,'ficha.json');
  const cli = (herramienta,...args) => spawnSync(process.execPath,[path.join(__dirname,'../tools/calibra',herramienta+'.cjs'),archivo,...args],{cwd:tmp,encoding:'utf8'});
  fs.writeFileSync(archivo,JSON.stringify(dos));
  let r = cli('compara','--json');
  assert.equal(r.status,1,r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).BNFINO100[0],fila);
  assert.match(cli('compara').stdout,/tolerancia.*error.*dentro/);
  r = cli('ajusta','BNFINO100');
  assert.equal(r.status,0,r.stderr);
  const salida = path.join(tmp,'propuesta-BNFINO100.json');
  assert.deepEqual(JSON.parse(fs.readFileSync(salida)),p);
  assert.equal(cli('ajusta','BNFINO100').status,0);
  fs.writeFileSync(salida,'previa');
  assert.equal(cli('ajusta','BNFINO100').status,2);
  assert.equal(fs.readFileSync(salida,'utf8'),'previa');
  assert.equal(cli('ajusta','BNORTO80').status,2);
  assert.ok(!fs.existsSync(path.join(tmp,'propuesta-BNORTO80.json')));
} finally { fs.rmSync(tmp,{recursive:true,force:true}); }
const { convertir, ejecutar } = require('../tools/calibra/de-fichas.cjs');
const fuente = { titulo:'Cuña sintética', url:'ejemplo' };
const serie = {dmin:0.2, dmax:1.4, logE_min:-2, logE_max:0,
  puntos:[[-2,0.2],[-1,0.8],[0,1.4]], gamma:0.6};
const mag = (valor, unidad) => ({valor, unidad, pagina:1, tolerancia:{logE:0.02,densidad:0.05}});
const tira = (arquetipo,cv) => ({arquetipo, referencia:'INVENTADA', fuente, curva_caracteristica:cv});
const grisImpresa = tira(1,mag({R:serie,G:serie,B:serie},'ref. 18% gris = -1.25'));
const plataSintetica = tira(14,mag(serie,'log H absoluto'));
const inversa = { ...serie, puntos:[[-2,1.4],[-1,0.8],[0,0.2]], gamma:-0.6 };
const diapoSintetica = tira(8,mag({G:inversa,B:inversa,R:{...inversa,puntos:[[-2,1.4],[-1,1],[0,0.2]]}},'log H absoluto'));
const sintetico = {peliculas:[grisImpresa,plataSintetica,diapoSintetica]};
const convertida = convertir(sintetico).peliculas;
const cc=convertida.RETRATO400;
cerca(cc.eje.origen,-1.25);
cerca(cc.objetivos['curva.G.D@0.25'].valor,0.8);
assert.ok(!Object.hasOwn(cc.objetivos,'curva.R.dmax'));
assert.equal(cc.objetivos['tramo.R@-0.25:0.75'].unidad,'D/logH');
const eb=convertida.BNCLASICO400.eje, ed=convertida.REPORTAJE64.eje;
cerca(eb.xFicha, -2+0.1/0.6);
cerca(eb.xFicha-eb.origen,medir('BNCLASICO400',P.STOCKS.BNCLASICO400,['curva.V.velocidad'])['curva.V.velocidad'].valor);
cerca(ed.xFicha,-1-0.2/0.6);
for(const canal of ['G','R','B']){
  const ruta='curva.'+canal+'.D@'+Number((-1-ed.origen).toFixed(5));
  cerca(convertida.REPORTAJE64.objetivos[ruta].valor,canal==='R'?1:0.8);
}
const repetida=structuredClone(sintetico);
repetida.peliculas[0].curva_caracteristica.valor.R.puntos.reverse();
assert.throws(()=>convertir(repetida),/cuña inválida/);
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'calibra-eje-'));
try {
  const entrada=path.join(dir,'entrada.json'), salida=path.join(dir,'objetivos.json');
  fs.writeFileSync(entrada,JSON.stringify(sintetico));
  ejecutar(entrada,salida);
  assert.deepEqual(JSON.parse(fs.readFileSync(salida)).peliculas,convertida);
  fs.writeFileSync(path.join(dir,'revision-calibra.json'),'{"sha256":"otra","revision":[]}');
  assert.throws(()=>ejecutar(entrada,salida),/otra transcripción/);
  assert.deepEqual(JSON.parse(fs.readFileSync(salida)).peliculas,convertida);
} finally { fs.rmSync(dir,{recursive:true,force:true}); }
const calibradas = new Set(['RETRATO400','CALIDO200','CALLE400','AMBAR160','REPORTAJE64','BNCLASICO400','CINE500T','CINE250D','PLATA200','PURPURA400','BNFINO100']);
const aprobadas = new Set(['RETRATO400', 'CALIDO200', 'CALLE400', 'AMBAR160', 'BNFINO100', 'BNCLASICO400']);
assert.deepEqual(Object.keys(P.CALIBRACION).sort(),Object.keys(P.STOCKS).sort());
assert.throws(()=>P.perfilDe('RETRATO400','otra'),/desconocida/);
for(const id of Object.keys(P.STOCKS)){
  const normal=P.prepare(id), historica=P.prepare(id,{calibracion:'fabrica'}), variante=P.prepare(id,{calibracion:'v138'});
  assert.equal(historica.stock,P.STOCKS[id]);
  const esperada = aprobadas.has(id) ? variante : historica;
  assert.equal(normal.stock,esperada.stock);
  assert.equal(historica.stock!==variante.stock,calibradas.has(id));
  assert.deepEqual(P.curveTable(normal).density,P.curveTable(esperada).density);
  const curvaVariante=P.curveTable(variante).density;
  if(calibradas.has(id)) assert.notDeepEqual(curvaVariante,P.curveTable(historica).density);
  else assert.deepEqual(curvaVariante,P.curveTable(historica).density);
}
for(const id of ['RETRATO400','AMBAR160']){
  const stock=P.perfilDe(id,'v138'), mtf=medir(id,stock,['mtf50.grande.R','mtf50.chico.R']);
  cerca(mtf['mtf50.grande.R'].valor,mtf['mtf50.chico.R'].valor);
}
const reves = convertir({peliculas:[{...grisImpresa,arquetipo:11}]}).peliculas.REVES200;
assert.ok(Object.values(reves.objetivos).every(o => o.diagnostico));
const simulada = convertir({peliculas:[{...grisImpresa,arquetipo:10}]}), observadas = compara(simulada).PLATA200;
const delLook = observadas.find(r => r.magnitud==='look.curva.R.D@0.25');
const nominal = observadas.find(r => r.magnitud==='curva.R.D@0.25');
assert.equal(delLook.diagnostico,true);
assert.ok(Math.abs(delLook.nuestro-nominal.nuestro)>0.05);
assert.equal(P.perfilDe('PLATA200','v138').silver,P.STOCKS.PLATA200.silver);
assert.deepEqual(P.perfilDe('PURPURA400','v138').swap,P.STOCKS.PURPURA400.swap);
async function pruebaNavegador() {
  const {launch,openFlip}=require('./lib/harness.cjs'), browser=await launch();
  try {
    // Se llama al revelador y a su física sin abrir la cámara FILM.
    const {page}=await openFlip(browser, { todoCargado: true });
    const cambiadas=await page.evaluate(async aprobadas=>{
      FlipKit.hold();
      const escena=FlipKit.paint('roomLit',1,{w:256,h:144}), cambiadas=[];
      async function firma(stock){
        await flipFilm.ready(stock,0,1,0,0);
        if(!flipFilm.develop(escena,{stock,format:3,seed:7.31,paper:1})) throw Error('Fallo al revelar '+stock);
        return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',flipFilm.read().data))).join('.');
      }
      if(flipFilm.calibracion()!=='normal') throw Error('Valor inicial de calibración');
      for(const id of Object.keys(flipFilm.physics.STOCKS)){
        const normal=await firma(id);
        flipFilm.calibracion('fabrica');
        const a=await firma(id);
        flipFilm.calibracion('v138');
        const v=await firma(id);
        if(v!==a) cambiadas.push(id);
        if(normal !== (aprobadas.includes(id) ? v : a)) throw Error('Perfil normal incorrecto: '+id);
        flipFilm.calibracion('fabrica');
        if(await firma(id)!==a) throw Error('No se restauró '+id);
        flipFilm.calibracion('normal');
        if(await firma(id)!==normal) throw Error('No se restauró el mapa de '+id);
      }
      return cambiadas;
    },[...aprobadas]);
    assert.deepEqual(new Set(cambiadas),calibradas);
  } finally { await browser.close(); }
}
(process.argv.includes('--navegador') ? pruebaNavegador() : Promise.resolve())
  .then(()=>console.log('FILM CALIBRA PASS')).catch(e=>{console.error(e);process.exitCode=1;});
