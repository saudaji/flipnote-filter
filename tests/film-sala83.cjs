'use strict';
// Mantiene las desigualdades originales de SALA e incluye los cinco
// negativos de color cuya transmisión sale de una cuña medida.
const assert=require('node:assert/strict');
const {P,base,row,flags,luma}=require('../tools/calibra/banco83.cjs');
const {stocks,n}=require('../tools/calibra/sala83.cjs');
const {kit,evaluate}=require('../tools/calibra/cruce83.cjs');
const {run,render,plates}=require('../tools/calibra/grafica83.cjs');
const {gpu,stats,header,all}=require('../tools/calibra/cartas83.cjs');
const {pair,W,H}=require('../tools/calibra/lamina83.cjs');
const before='b9dc3b8',off=all.filter(k=>k!=='positiva'),stock='CINE500T';
function gap(s){
  return Math.max(...s.gpu.flatMap((v,i)=>v.map((y,c)=>Math.abs(y-P.clamp(s.ref[i][c],0,1)))));
}
function validate(s){
  assert.deepEqual(s.names,['SUAVE','NORMAL','DURO','SALA']);
  assert.equal(s.id,'CINE500T:0:3:0:0');
  assert.equal(s.mono,'BNORTO80:0:2:0:0');
  assert.ok(Math.abs(s.y[5]-.18)<.01);
  assert.ok(s.y[3]>.024);
  assert.ok(s.y[0]<.0115);
  assert.ok(s.y.slice(1).every((x,i)=>x>s.y[i]));
  assert.ok(s.gpu[3][2]>s.gpu[3][0]&&s.gpu[7][0]>s.gpu[7][2]);
  assert.ok(gap(s)<.02);
}
function anchors(){
  for(const key of stocks)for(const push of [-1,0,1,2]){
    flags(['tablas']);const ref=P.prepare(key,{push}),old=P.cinePrint(ref,{}).print;
    flags(all);const f=P.prepare(key,{push}),o={cine:true};
    const t=P.printTable(f,3,1,0,o),x=luma(t.print(n(f,-2))),target=luma(old(n(ref,-2)));
    const center=P.cinePrint(f,{}).print;
    const b=luma(center([0,0,0])),e=luma(center(n(f,-1))),z=luma(center(n(f,-2)));
    const no=(y)=>luma(t.print(y));
    row([key,push,b,e,z,target,x,x-target,no([0,0,0])-b,no(n(f,0))-.18]);
    assert.ok(Math.abs(x-target)<1e-8&&Math.abs(no([0,0,0])-b)<1e-8);
    for(const ev of [-1,0,1])assert.ok(Math.abs(no(n(f,ev))-luma(center(n(f,ev))))<1e-8);
    const values=Array.from({length:81},(_,i)=>no(n(f,-8+i/10)));
    assert.ok(values.slice(1).every((v,i)=>v>values[i]));
  }
  flags([]);
}
async function test(open){
  const current=await open(process.env.FILM_REF83||'actual'),old=await open(before),ref=await open(base);
  for(const page of [current,old])await kit(page);
  const check=async(page,names,name)=>{
    const {sala}=await evaluate(page,name,names,{part:'sala'});
    row([name,...sala.y,gap(sala)]);
    return sala;
  };
  const x=await check(old,all,before),y=await check(current,all,'ahora');
  assert.ok(x.y[3]<.024);validate(y);
  assert.deepEqual(x.normal,y.normal);
  assert.deepEqual(x,await check(current,off,'apagar'));
  assert.deepEqual(y,await check(current,all,'volver'));
  row(header);
  const o={paper:3,grain:false};
  for(const key of stocks){
    const a=await gpu(ref,key,[],o),b=await gpu(current,key,off,o),c=await gpu(current,key,all,o);
    const d=stats(a,c);
    row([key,before,'todo',...stats(a,b)]);
    row([key,'ahora','todo',...d]);
    row([key,'dif','positiva',...stats(b,c)]);
    assert.ok(Math.abs(d[0])<=.5&&d[9]<=3&&Math.max(...d.slice(10,13))<=3,key+' SALA');
    assert.ok(Math.abs(stats(b,c)[0])<.1);
  }
  for(const paper of [0,1,2,P.SCAN]){
    const opt={stock,paper,grain:true};
    const a=await render(current,all,opt);
    assert.ok(a.equals(await render(old,all,opt)),'cambió '+paper);
  }
  for(const mode of [1,2]){
    const opt={stock,paper:3,mode,grain:true};
    assert.ok((await render(current,all,opt)).equals(await render(old,all,opt)),'modo '+mode);
  }
  const worker=await open();
  for(const controls of [{},{push:2,cyan:-30,magenta:14,copy:1}]){
    const options={stock,...o,...controls};
    await worker.evaluate(async opt=>{
      B83.set(Object.keys(flipFilm.physics.F83));
      flipFilm.set(opt);
      await flipFilm.ready(opt.stock,opt.push||0,3);
      if(!flipFilm.state().worker)throw Error('Se requiere trabajador de tablas');
    },options);
    const a=await render(current,all,options),b=await render(worker,all,options);
    assert.ok(a.equals(b),'trabajador de tablas');
  }
  if(process.argv.includes('--lamina')){
    for(const [name,grain] of [['lamina',false],['grano',true]]){
      const opt={stock,paper:3,grain};
      const a=await render(old,all,opt),b=await render(current,all,opt);
      plates('F10-j',pair(a,b),2*W,H,name);
    }
  }
  row(['OK',stocks.length,4,2,2]);
}
if(require.main===module){
  if(process.argv.includes('--gpu'))run(test);
  else anchors();
}
module.exports={anchors,test,validate};
