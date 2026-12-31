'use strict';
// Ejecutar con node tools/calibra/grafica83.cjs --prueba film-recorrido83.cjs.
// Sin REGISTRO, se detiene en el primer rojo del original. Con REGISTRO,
// evalúa las mismas aserciones, muestra todas las excepciones y sale con 1
// si falló cualquiera. El hijo no cambia los archivos de prueba ni de app.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {root,evidencia}=require('../tools/calibra/banco83.cjs');
const {origin}=require('../tools/calibra/grafica83.cjs');
const capture=['1','par'].includes(process.env.FILM_CAPTURA83),file=capture?'captura.cjs':'film.cjs';
const ref=process.env.FILM_PRUEBA83,log=process.env.FILM_REGISTRO83==='1';
assert.ok(fs.existsSync(path.join(evidencia,'LISTO-NAVEGADOR')));
assert.equal(process.env.FLIP_URL,origin);
if(capture)assert.ok(!ref&&!log);
if(ref)assert.match(ref,/^[a-f0-9]{7,40}$/);
let script=ref?execFileSync('git',['show',ref+':tests/film.cjs'],{cwd:root,encoding:'utf8'})
  :fs.readFileSync(path.join(root,'tests',file),'utf8');
const {openFlip,...harness}=require('./lib/harness.cjs');
function init(){
  globalThis.FLIP_FILM83=true;
  // El árbol astra no lee la opción de arranque de la integración. Hacer
  // explícita la misma petición al exportar physics, antes del primer uso.
  Object.defineProperty(globalThis,'flipFilmPhysics',{configurable:true,set(value){
    Object.defineProperty(globalThis,'flipFilmPhysics',{configurable:true,writable:true,value});
    for(const key of Object.keys(value.F83))value.F83[key]=globalThis.FLIP_FILM83;
    console.log('FLIP_FILM83='+globalThis.FLIP_FILM83+' '+Object.keys(value.F83).filter(k=>value.F83[k]).join(','));
  }});
}
harness.openFlip=(browser,options={})=>openFlip(browser,{...options,async setupContext(context){
  if(options.setupContext)await options.setupContext(context);
  await context.addInitScript(init);
  context.on('console',m=>{if(m.text().startsWith('FLIP_FILM83='))console.log(m.text())});
}});
let checks=0,fails=0;
function record83(line,e){
  checks++;
  if(!e)return;
  fails++;process.exitCode=1;
  console.error('FALLO',line,e.name,e.message);
}
function finish83(){console.log('FIN film.cjs',checks,'comprobaciones',fails,'fallos')}
if(log){
  let wrapped=0;
  script=script.split('\n').map((s,i)=>{
    if(!s.includes('assert.'))return s;
    assert.ok(/assert\.\w+\(.*\);$/.test(s),'aserción partida en '+(i+1));
    wrapped++;
    return s.replace(/assert\.\w+\(.*\);$/,v=>'try { '+v+' record83('+(i+1)+'); } catch (e) { record83('+(i+1)+',e); }');
  }).join('\n').replace("console.log('FILM PASS');",'finish83();').replace("console.log('✓ '","console.log('DATOS '");
  console.log('Registro de',wrapped,'líneas de aserción');
}
console.log('tests/'+file,ref||'local',log?'acumular':'primera excepción');
if(process.env.FILM_CAPTURA83==='par')require('../tools/calibra/horquilla83.cjs').acquire(harness,script);
else new Function('require','record83','finish83',script)(name=>name==='./lib/harness.cjs'?harness:require(name),record83,finish83);
