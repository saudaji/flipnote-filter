'use strict';
// La caché puede contener otras tablas para la misma copia. Conmutar las
// llaves en las dos direcciones y comprobar nombre y píxeles por separado.
const assert=require('node:assert/strict');
const {P,row,keys,engine}=require('../tools/calibra/banco83.cjs');
const {run,plates,render}=require('../tools/calibra/grafica83.cjs');
const {W,H,pair}=require('../tools/calibra/lamina83.cjs');
// Comparar los mismos ajustes a ambos lados. Una llave posterior cambia
// la imagen y también debe conservar el nombre al activarla en caliente.
const before='1c8c3a2',flags=Object.keys(engine(before).F83);
const cases=[...keys.map(stock=>({stock})),
  {stock:'CINE500T',paper:3},{stock:'BNORTO80',paper:3},
  {stock:'BNCLASICO400',paper:1,filter:3,toner:3},
  {stock:'CINE500T',push:1,paper:2,filter:3,toner:3}];
async function test(open){
  const prev=await open(before),now=await open(process.env.FILM_REF83||'actual');
  const id=page=>page.evaluate(()=>flipFilm.state().film);
  let n=0,fail=0,old=0;
  row(['perfil','base','antes','actual','cambios','idénticas']);
  for(const opts of cases){
    const o={...opts,grain:true,format:3,seed:7.31};
    const a=await render(prev,[],o),name=await id(prev);
    const b=await render(prev,flags,o),key=await id(prev);
    const c=await render(now,flags,o),got=await id(now);
    const d=await render(now,[],o),off=await id(now);
    const e=await render(now,flags,o),again=await id(now);
    let changed=0;
    for(let i=0;i<b.length;i++)if(b[i]!==a[i])changed++;
    assert.ok(changed>0);
    assert.ok(a.equals(d)&&b.equals(c)&&c.equals(e));
    assert.equal(off,name);
    assert.equal(again,got);
    await render(now,Object.keys(P.F83),o);
    assert.equal(await id(now),got);
    if(key!==name)old++;
    if(got!==name)fail++;
    n+=3;
    row([o.stock,name,key,got,changed,3]);
    if(process.argv.includes('--lamina')&&o.filter===3&&o.toner===3&&o.stock==='BNCLASICO400')
      plates('F10-h',pair(b,c),2*W,H);
  }
  row(['comparadas',n,'nombres distintos',old,fail]);
  assert.equal(old,cases.length);
  assert.equal(fail,0);
}
if(require.main===module)run(test);
