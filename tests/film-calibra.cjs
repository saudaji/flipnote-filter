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
console.log('FILM CALIBRA PASS');
