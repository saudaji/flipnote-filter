'use strict';
// 05.2. Cada par solo difiere en la cantidad de rojo. El criterio compara
// la separación con el color que la propia copia ya daba antes de LUCES.
const assert=require('node:assert/strict');
const {P,gray,read,row,flags,piel,muestras}=require('../tools/calibra/banco83.cjs');
const {colors,blue}=require('../tools/calibra/metameros83.cjs');
const {code,cut,diff}=require('../tools/calibra/violeta83.cjs');
const {run,render,plates}=require('../tools/calibra/grafica83.cjs');
const {send}=require('../tools/calibra/cartas83.cjs');
const {pair}=require('../tools/calibra/lamina83.cjs');
const cards=colors.flatMap(a=>[a,blue(a)]),stock='CINE500T';
const before=Object.keys(P.F83).filter(k=>k!=='matiz');
const groups={previa:[],sola:['matiz'],sin:before,todo:[...before,'matiz']};
const extras=process.argv.includes('--mandos');
const options=[{}];
if(extras)for(const opts of [{ev:2},{ev:-2},{push:2},{push:-1},{luces:0},{luces:1},{ev:2,push:1},{ev:-2,push:-1}])options.push(opts);
const misses=[];
function camera(names,opts){
  flags(names);
  const f=P.prepare(stock,opts),table=P.printTable(f,2);
  return c=>{
    const q=P.developCode(f,table,c.map(x=>x/255),opts.ev||0,opts.luces);
    return {print:cut(q.print),direct:cut(table.print(q.n)),H:q.H,D:q.D,n:q.n};
  };
}
function report(how,label,opts,values,pixels){
  for(let i=0;i<6;i+=2){
    const a=pixels[i],b=pixels[i+1],A=values[i].direct,B=values[i+1].direct;
    const x=diff(A,B),y=diff(a,b),ratio=y[2]/x[2];
    row([how,label,opts.push||0,opts.ev||0,opts.luces??'normal',1+i/2,...x,...y,ratio,...code(a),...code(b),code(a)[0]-code(b)[0]]);
    if((label==='sola'||label==='todo')&&!Object.keys(opts).length&&!(ratio>=.7))
      misses.push([how,label,i/2+1,ratio]);
  }
}
function cpu(){
  for(const opts of options){
    const cache={};
    for(const [label,names]of Object.entries(groups)){
      const pick=camera(names,opts);
      const values=cache[label]=[...cards,...piel,...muestras,gray(118)].map(pick);
      report('directo',label,opts,values,values.map(t=>t.print));
    }
    for(const [a,b]of [['previa','sola'],['sin','todo']])for(let i=0;i<cache[a].length;i++){
      const old=cache[a][i],now=cache[b][i];
      for(const axis of ['H','D','n','direct'])assert.deepEqual(now[axis],old[axis],axis);
      if(opts.luces===0)assert.deepEqual(now.print,old.print);
    }
  }
  flags([]);
  assert.deepEqual(misses,[]);
}
const w=640,h=480;
function platesOfViolet(){
  const p=Buffer.alloc(3*w*h);
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const band=Math.floor(j/160),a=colors[band],k=j%160;
    const t=i/(w-1);
    // Azul de contraste, violeta, rampa lineal en código rojo y abanico.
    const ratio=k<56?+(t>=.5):k<104?t:(1+Math.cos(6*Math.PI*t+Math.sin(k*Math.PI/56)))/2;
    p.set([Math.round(a[0]*ratio),a[1],a[2]],3*(w*j+i));
  }
  return p;
}
async function gpu(open){
  const page=await open(),src=platesOfViolet();
  for(const opts of options){
    for(const [label,names]of Object.entries(groups)){
      const p=await page.evaluate(send,{key:stock,names,colors:cards,patch:256,inside:32,cols:3,opts:{grain:false,...opts}});
      report('Metal',label,opts,cards.map(camera(names,opts)),p.map(v=>v.map(read)));
    }
  }
  if(process.argv.includes('--lamina'))for(const [a,b]of [['previa','sola'],['sin','todo']])for(const grain of [false,true]){
    const take=label=>render(page,groups[label],{stock,grain,seed:7.31},src,w,h);
    const prev=await take(a),now=await take(b);
    assert.ok(prev.equals(await take(a)),'volver en caliente');
    plates('F5-a',pair(prev,now,w,h),w*2,h,'violeta-'+b+(grain?'-grano':''));
  }
  flags([]);
  assert.deepEqual(misses,[]);
}
if(require.main===module){
  row(['lector','grupo','empuje','pasos','luces','par','ΔE00directo','hLabDirecto','hOKdirecto','ΔE00','hLab','hOK','fracción','R','G','B','R0','G0','B0','ΔR']);
  if(process.argv.includes('--gpu'))run(gpu);
  else cpu();
}
module.exports={cpu,gpu,platesOfViolet};
