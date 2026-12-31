'use strict';
// Los tres contrastes de la aplicación que dependen de una combinación de
// llaves. Medir al entrar, al volver y también en una página recién abierta.
const assert=require('node:assert/strict');
const {P,row}=require('../tools/calibra/banco83.cjs');
const {run,plates,render}=require('../tools/calibra/grafica83.cjs');
const {W,H,pair}=require('../tools/calibra/lamina83.cjs');
const {kit,flags,evaluate}=require('../tools/calibra/cruce83.cjs');
const {gamma}=require('../tools/calibra/proyector83.cjs');
const projection=process.argv.includes('--proyeccion');
const before=projection?'c458db1':'d6eb114';
function validate(a){
  const [x,y,z]=a;
  assert.ok(y.niveles>=48&&y.niveles>=x.niveles);
  assert.ok(y.salto<.007&&y.salto<x.salto*.6);
  assert.ok(y.pielSalto<.02&&x.pielSalto>.04);
  assert.ok(y.pielNiveles>=30&&x.pielNiveles<=18);
  assert.ok(y.desvio<11&&x.desvio>12);
  assert.ok(y.croma12>.03&&x.croma12<.012);
  assert.ok(y.n255>=254&&z.n255>=y.n255-1);
  for(const q of a)assert.ok(Math.abs(q.gris.reduce((s,v)=>s+v,0)/3-.18)<.02);
  assert.ok(x.n224<=y.n224&&y.n224<=z.n224&&z.n224>x.n224+4);
  assert.ok(z.croma12>.02&&z.pielSalto<.02);
}
async function test(open){
  const pages=[await open(before),await open(process.env.FILM_REF83||'actual')];
  const results=[];
  for(const page of pages)await kit(page);
  for(const [i,page] of pages.entries()){
    const data={};
    for(const [label,names] of [['base',[]],['sola',['positiva']],['hombro',['hombro']],['curvas',['curvas']],['ambas',['curvas','hombro']],
      ['todo',flags],['sin',flags.filter(k=>k!=='hombro')],['aprobado',flags.filter(k=>k!=='positiva')],['vuelta',flags]]){
      const q=await evaluate(page,label,names,{part:'luces'});
      row([i? 'actual':before,label,...q.row]);
      data[label]=q.high;
    }
    assert.deepEqual(data.vuelta,data.todo);
    const g=await gamma(page);
    row([i?'actual':before,'γ',...g]);
    if(i)assert.ok(g[5]>.85&&g[5]<1.7,'contraste entre las dos luces de la carta');
    else if(projection)assert.ok(g[5]>1.7&&g[4]<1.7,'control del divisor nominal');
    results.push(data);
  }
  for(const k of ['base','sola','hombro','curvas','ambas','sin','aprobado'])assert.deepEqual(results[0][k],results[1][k],k);
  let checks=0;
  for(const luces of [0,.3,.7])for(const mode of [1,2])for(const grain of [true,false]){
    const nums=[];
    for(const page of pages)nums.push(await render(page,flags,{stock:'VIVA50',mode,grain,luces,seed:7.31}));
    assert.ok(nums[0].equals(nums[1]),[luces,mode,grain].join('/'));
    checks++;
  }
  row(['negativos',checks]);
  if(process.argv.includes('--lamina')){
    for(const [name,names,luces] of [['lamina',flags,.7],['extremo',flags,1],['sola',['positiva'],.7],['cruce',['curvas','hombro','positiva'],.7]]){
      const values=[];
      for(const page of pages)values.push(await render(page,names,{stock:'VIVA50',luces,grain:false}));
      plates(projection?'F10-l':'F10-i',pair(...values),2*W,H,name);
    }
  }
  assert.ok(results[1].todo[0].salto<=results[0].todo[0].salto);
  validate(results[1].todo);
}
if(require.main===module)run(test);
module.exports={test,validate};
