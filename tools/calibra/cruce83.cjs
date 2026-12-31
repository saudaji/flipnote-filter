'use strict';
// Reutilizar las escenas de tests/film.cjs con varias llaves y recoger
// también la posición de los extremos. No cambia el instrumento de la app.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {P,root,row}=require('./banco83.cjs');
const {run}=require('./grafica83.cjs');
const source=fs.readFileSync(path.join(root,'tests/film.cjs'),'utf8');
const flags=Object.keys(P.F83);
const arg=name=>process.argv.find(x=>x.startsWith('--'+name+'='))?.split('=')[1];
const groups=()=>{
  const list=arg('grupos')?.split(',')||['base','curvas','entrada','hombro','grano','curvas+entrada','curvas+hombro','todo',
    ...['curvas','hombro','entrada','foco','halo','grano','dir','objetivo','tablas','gama','matiz'].map(k=>'-'+k)];
  return list.map(k=>{
    const names=k==='base'?[]:k==='todo'?flags:k[0]==='-'?flags.filter(s=>!k.slice(1).split('+').includes(s)):k.split('+');
    assert.ok(names.every(x=>flags.includes(x)));
    return [k,names];
  });
};
function part(where,first,last){
  const from=source.indexOf(where),start=source.indexOf(first,from),end=source.indexOf(last,start);
  assert.ok(from>=0&&start>=from&&end>start,first);
  return source.slice(start,end);
}
const kit=new Function('page','return (async()=>{'+part('equipo de medida','    await page.evaluate(() => {','    const wedge =')+'})()');
const strip=part('const luces = await page.evaluate','      const P = flipFilm.physics','      const out = { fabrica:');
const high=new Function('o',strip+`
  const stock=o.stock,all=[];
  for(const light of [0,undefined,1]) {
    const a=measure(stock,light);
    const n=read(NEUTRAL,{stock,luces:light});
    const d=n.map((p,i)=>i?dE(p,n[i-1]):0),j=d.indexOf(Math.max(...d));
    const lo=lab(n[0]),hi=lab(n[n.length-1]);
    all.push({...a,c:j+170,y0:n[0][1],y1:n[j-1][1],y2:n[j][1],lower:Math.hypot(...hi.map((q,i)=>q-lo[i]))/85,n:o.raw?n:null});
  }
  return all;
`);
const cine=new Function('page','return (async()=>{'+part('const sala = await page.evaluate','const sala =','    assert.deepEqual(sala.names')+'return sala})()');
const small=new Function('o',part('const ladder = await page.evaluate','      const flat =','      const out = {};')+
  part('const ladder = await page.evaluate','      const dark =','      out.sombra =')+`
  return ['RETRATO400','CINE500T'].flatMap(stock=>[0,1].flatMap(format=>[true,false].map(grain=>stat(dark,{stock,format,grain,seed:o.seed}).media)));
`);
async function evaluate(page,group,names,options={}){
  await page.evaluate(names=>B83.set(names),names);
  const data={},test=k=>!options.part||options.part===k;
  if(test('luces')){
    data.high=await page.evaluate(high,{stock:options.stock||'VIVA50',raw:options.raw});
    const [a,b,c]=data.high;
    data.row=[a.salto,b.salto,c.salto,b.salto/a.salto,a.c,b.c,c.c,b.lower,a.n224,b.n224,c.n224,
      a.niveles,b.niveles,c.niveles,b.n255,b.pielSalto,b.desvio,b.croma12,b.y0,b.y1,b.y2];
    if(options.raw)for(const [i,q] of data.high.entries())for(const [j,v] of q.n.entries())
      row(['dato',group,[0,7,10][i],j+170,...v]);
  }
  if(test('sala')){
    const sala=data.sala=await cine(page);
    data.row=[...data.row||[],...sala.y,sala.normal[3]];
  }
  if(test('sombra')){
    data.small=await page.evaluate(small,{seed:options.seed??7.31});
    data.row=[...data.row||[],...data.small];
  }
  assert.ok(!await page.evaluate(()=>B83.gl.getError()||B83.film.state().failed));
  return data;
}
async function report(open){
  const page=await open(process.env.FILM_REF83||'actual');await kit(page);
  const options={part:arg('parte'),stock:arg('stock'),raw:process.argv.includes('--detalle')};
  const headers={luces:['J0','J7','J10','J7/J0','cJ0','cJ7','cJ10','piso7','G0','G7','G10','N0','N7','N10','G255','Jpiel','h','C1.2','G170','Gantes','Gmáx'],
    sala:['s-5','s-4','s-3','s-2','s-1','s0','s+1','s+2','papel-2'],sombra:['R8','R8sin','R16','R16sin','C8','C8sin','C16','C16sin']};
  const seeds=(arg('semillas')||'7.31').split(',').map(Number);
  row(['grupo','semilla',...(options.part?headers[options.part]:Object.values(headers).flat())]);
  for(const [label,names] of groups())for(const seed of seeds){
    const values=await evaluate(page,label,names,{...options,seed});
    row([label,seed,...values.row]);
  }
}
if(require.main===module)run(report);
module.exports={kit,flags,groups,evaluate,report};
