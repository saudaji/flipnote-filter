'use strict';
// Cero de laboratorio, −8 de la carta antigua y −8 en luz de cámara.
// El contrato de la carta sigue siendo la media redondeada a 4 decimales.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {P,root,row,keys,engine,read,encode,mean,luma,lab,gray}=require('../tools/calibra/banco83.cjs');
const {run,render,plates}=require('../tools/calibra/grafica83.cjs');
const {W,H,pair}=require('../tools/calibra/lamina83.cjs');
const before='9de2824',original=engine(before),all=Object.keys(P.F83);
const stocks=keys.filter(k=>P.STOCKS[k].kind==='mono');
const step=.18/256,oldCode=Math.round(255*step**(1/2.2)),newCode=Math.round(255*encode(step));
const codes=[0,newCode,8,oldCode,25,40,56,80,118,220];
const set=(p,names)=>{for(const k of all)p.F83[k]=names.includes(k)};
const seq=n=>Array.from({length:n},(_,i)=>i);
function lookup(p,names,stock,push=0,grade=1,toner=0){
  set(p,names);
  const film=p.prepare(stock,{push}),table=p.printTable(film,32,grade,toner);
  return {film,table,point:c=>p.developCode(film,table,gray(c/255))};
}
function test(){
  const failures=[];
  row(['carta',oldCode,newCode,Math.log2(read(oldCode/255)/.18),Math.log2(read(newCode/255)/.18)]);
  row(['perfil','llaves',...codes.map(c=>'Y'+c),'err0…56','ΔL118']);
  for(const stock of stocks){
    const y0=lookup(original,['lut'],stock);
    const base=seq(256).map(c=>luma(y0.point(c).print));
    let previous;
    for(const [name,p,flags] of [['base',original,['lut']],['antes',original,all],['sola',P,['entrada','lut']],['todo',P,all]]){
      const {point}=lookup(p,flags,stock);
      const curve=seq(256).map(point),y=curve.map(v=>luma(v.print));
      const err=mean(seq(57).map(c=>255*Math.abs(encode(base[c])-encode(y[c]))));
      const L=lab(curve[118].print)[0];
      row([stock,name,...codes.map(c=>y[c]),err,previous?L-previous.L:0]);
      if(name==='antes')previous={err,L,curve};
      if(name==='todo'){
        if(y[oldCode]>=.003||y[oldCode]<=.0015||err>=previous.err||stock==='BNNOCHE3200'&&err>previous.err/2)
          failures.push([stock,y[oldCode],err,previous.err]);
        assert.ok(Math.abs(L-previous.L)<=.1);
        for(const c of seq(256))for(const k of ['H','n','D',...(c>=118?['print']:[])])
          assert.deepEqual(Array.from(curve[c][k]),Array.from(previous.curve[c][k]),[stock,c,k].join(' '));
      }
      for(let c=1;c<118;c++)assert.ok(y[c]>=y[c-1]-1e-12,[stock,name,c,y[c-1],y[c]].join(' '));
    }
  }
  if(process.argv.includes('--matriz')){
    let n=0,e=0,delta=0,low=Infinity;
    for(const stock of stocks)for(const push of [-1,0,1,2])
      for(const {grade} of P.PAPERS.slice(0,3))for(const toner of seq(P.TONERS.length)){
        const a=lookup(original,all,stock,push,grade,toner),b=lookup(P,all,stock,push,grade,toner);
        const z=gray(0),black=b.table.print(z);
        assert.deepEqual(Array.from(black),Array.from(a.table.print(z)));
        e=Math.max(e,Math.abs(luma(black)-7/(255*12.92)));
        let last=luma(black);
        for(let i=1;i<=512;i++){
          const input=gray(i/512),out=b.table.print(input),v=luma(out);
          low=Math.min(low,v-last);last=v;
          if(i/512>=b.table.grayN[0])delta=Math.max(delta,Math.abs(v-luma(a.table.print(input))));
        }
        n++;
      }
    row(['matriz',n,'errorY0',e,'mínPaso',low,'ΔsobreGris',delta]);
    assert.ok(e<1e-12&&delta===0&&low>=-1e-10);
  }
  assert.deepEqual(failures,[]);
}
async function graph(open){
  const text=fs.readFileSync(path.join(root,'tests/film.cjs'),'utf8');
  const start=text.indexOf('    await page.evaluate(() => {',text.indexOf('equipo de medida'));
  const end=text.indexOf('    const wedge =',start);
  assert.ok(start>0&&end>start);
  const kit=new Function('page','return (async()=>{'+text.slice(start,end)+'})()');
  const pages=await Promise.all([open(before),open()]),errors=[];
  row(['perfil','revisión','llaves','Ycarta','Yfísico',...codes.map(c=>'Y'+c),'id']);
  for(const page of pages)await kit(page);
  for(const stock of stocks){
    const references={};
    for(const [i,page] of pages.entries()){
      for(const [name,names] of [['base',[]],['sola',['entrada']],['todo',all],['repetir',[]]]){
        const {y,v,id}=await page.evaluate(({stock,names,codes})=>{
          B83.set(names);
          const sample=colors=>filmKit.patches(colors,{stock}).map(p=>p[1]);
          const pair=row=>sample([row,filmKit.gray(0)])[0];
          const y=[pair(filmKit.gray(-8)),pair([0,0,0].map(()=> (codes[1]/255)**2.2))];
          const v=sample(codes.map(c=>[0,0,0].map(()=>(c/255)**2.2)));
          if(B83.gl.getError()||flipFilm.state().failed)throw Error('GL');
          return {y,v,id:flipFilm.state().film};
        },{stock,names,codes});
        row([stock,i?'actual':before,name,...y,...v,id]);
        if(!i&&name==='base')references.base=[...y,...v];
        if(name==='base'||name==='repetir')assert.deepEqual([...y,...v],references.base);
        if(i&&!(y[0]>.0015&&y[0]<.003))errors.push([stock,name,y[0]]);
      }
    }
    for(const mode of [1,2]){
      const data=[];
      for(const page of pages)data.push(await render(page,all,{stock,grain:true,format:3,seed:7.31,mode}));
      assert.ok(data[0].equals(data[1]),stock+' modo '+mode);
    }
  }
  if(process.argv.includes('--lamina')){
    for(const [name,grain] of [['lamina',false],['grano',true]]){
      const o={stock:'BNNOCHE3200',grain,format:3,seed:7.31};
      const pair83=[];
      for(const page of pages)pair83.push(await render(page,all,o));
      plates('F1-d',pair(...pair83),2*W,H,name);
    }
  }
  assert.deepEqual(errors,[]);
}
if(require.main===module){
  if(process.argv.includes('--gpu'))run(graph);
  else test();
}
