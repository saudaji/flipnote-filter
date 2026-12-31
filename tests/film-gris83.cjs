'use strict';
// Ejecuta los dos bloques reales de la cuña, incluida su cuantización.
// Registro de las dos referencias sobre la misma imagen de 8 bits.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {P,root,mean,row}=require('../tools/calibra/banco83.cjs');
const {run,render,plates}=require('../tools/calibra/grafica83.cjs');
const {pair,W,H}=require('../tools/calibra/lamina83.cjs');
const before=process.argv.includes('--antes');
const text=before?require('node:child_process').execFileSync('git',['show','f3975bf:tests/film.cjs'],{encoding:'utf8',cwd:root})
  :fs.readFileSync(path.join(root,'tests/film.cjs'),'utf8');
const all=Object.keys(P.F83);
const suites={base:[],foco:['foco'],entrada:['entrada'],todo:all};
const start=text.indexOf('    await page.evaluate(() => {',text.indexOf('equipo de medida'));
const end=text.indexOf('    assert.ok(wedge.state.gl',start);
assert.ok(start>0&&end>start);
const wedge=new Function('page','return (async()=>{'+text.slice(start,end)+'return wedge;})()');
function control(){
  const P=flipFilm.physics,evs=[-5,-4,-3,-2,-1,0,1,2],out={};
  const ctx=filmKit.chart(evs.map(filmKit.gray)).getContext('2d');
  const src=evs.map((_,j)=>Array.from(ctx.getImageData(40*j+20,20,1,1).data.slice(0,3),v=>v/255));
  const round=rgb=>rgb.map(v=>+v.toFixed(4));
  for(const stock of Object.keys(P.STOCKS)){
    const film=P.prepare(stock,{push:0}),table=P.printTable(film);
    const image=src.map(c=>P.developCode(film,table,c,0));
    out[stock]={linear:evs.map(ev=>round(P.develop(film,table,filmKit.gray(ev),0).print)),code:image.map(y=>round(y.print)),
      mono:film.mono,lift:image.map(y=>y.lift)};
  }
  return {src,out,steps:Math.log2(P.codeLight(src[6][0])/P.codeLight(src[4][0]))};
}
const gap=(a,b)=>Math.max(...a.map((row,i)=>Math.max(...row.map((x,c)=>Math.abs(x-Math.min(1,Math.max(0,b[i][c])))))));
async function test(open){
  const ref=process.env.FILM_REF83||'actual',page=await open(ref);
  const errors=[];
  row(['modo','perfil','byte+2','g+2','máx.g-previo','gpu+2','lineal+2','código+2','máx.lineal','máx.código','máx.prueba','Δ+2.lineal','Δ+2.código','γ2','γL','niveles']);
  for(const [name,flags] of Object.entries(suites)){
    await page.evaluate(names=>B83.set(names),flags);
    const {out,state}=await wedge(page);
    assert.ok(state.gl&&state.float&&!state.failed);
    const readings=await page.evaluate(control);
    assert.equal(Object.keys(out).length,17);
    for(const [key,{gpu,ref:reference}] of Object.entries(out)){
      const {linear,code,lift,mono}=readings.out[key],g=gap(gpu,reference);
      const gamma=Math.log2(mean(gpu[6])/mean(gpu[4]));
      row([name,key,255*readings.src[7][0],lift[7],Math.max(...lift.slice(0,7)),mean(gpu[7]),mean(linear[7]),mean(code[7]),
        gap(gpu,linear),gap(gpu,code),g,gap([gpu[7]],[linear[7]]),gap([gpu[7]],[code[7]]),gamma/2,gamma/readings.steps,readings.steps]);
      if(g>=.02)errors.push([name,key,g]);
      assert.deepEqual(reference,!before&&(flags.includes('foco')||flags.includes('entrada'))?code:linear);
      if(mono){
        assert.ok(lift.slice(0,7).every(g=>g===1));
        assert.equal(lift[7]>1,flags.includes('foco'));
        if(flags.includes('foco'))assert.ok(gap(gpu,linear)>.02,'sin contraste '+name+' '+key);
      }
    }
  }
  if(process.argv.includes('--lamina')){
    const first=await render(page,all,{stock:'BNFINO100',grain:false});
    await wedge(page);
    const after=await render(page,all,{stock:'BNFINO100',grain:false});
    assert.ok(first.equals(after));
    plates('F10-g',pair(first,after),W*2,H);
  }
  assert.deepEqual(errors,[]);
}
if(require.main===module)run(test).catch(e=>{console.error(e);process.exitCode=1});
