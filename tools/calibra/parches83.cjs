'use strict';
// Retirar una etapa completa y solo esa etapa, en memoria. Ningún
// parámetro de calibración o de la copia de uso se vuelve escribible.
const assert=require('node:assert/strict');
const {P,keys,source,row,mean,encode,lab,de00,chroma,hue,turn,median,muestras,cartas,piel,gray,luma}=require('./banco83.cjs');
const {plates}=require('./grafica83.cjs');
const {scene,pair,W,H}=require('./lamina83.cjs');
const ref=process.env.FILM_REF83,all=Object.keys(P.F83);
const grid=Array.from({length:4096},(_,i)=>[i%16,i>>4&15,i>>8].map(v=>v*17));
const shadows=[.125,.25,.375,.5].flatMap(k=>cartas.carta24.slice(0,8).map(rgb=>rgb.map(v=>Math.round(v*k))));
const ramp=Array.from({length:256},(_,c)=>gray(c));
function instrument(){
  const skip={value:''},m={exports:{}};
  let s=source('film',ref);
  for(const [fn,name,arg] of [['shadowPrint','sombras','print'],['keepHue','matiz','out'],['labBlack','negro','copy'],['ocasoPrint','acabado','copy']]){
    const i=s.indexOf('function '+fn+'('),j=s.indexOf('{',i);
    assert.ok(i>=0&&j-i<120);
    s=s.slice(0,j+1)+'if(skip.value==="'+name+'")return '+arg+';'+s.slice(j+1);
  }
  new Function('module','skip',s)(m,skip);
  return {phy:m.exports,skip};
}
function lookup(api,stock,mode,path){
  const {phy,skip}=api;
  for(const k of all)phy.F83[k]=mode==='todo'||k==='lut';
  const f=phy.prepare(stock),opts={half:true,cine:path==='sala',escaner:path==='escáner'};
  return (name='')=>{
    skip.value=name;
    const table=phy.printTable(f,32,1,0,opts);
    return rgb=>{
      skip.value=name;
      return phy.developCode(f,table,rgb.map(x=>x/255)).print;
    };
  };
}
function characterize(a,b,group){
  let high=0,where=-1,maxAngle=0,changed=0;
  const ds=[],cs=[];
  for(const [i,c] of group.entries()){
    const left=a(c),right=b(c),x=lab(left),y=lab(right);
    if(left.some((v,j)=>Math.round(255*encode(v))!==Math.round(255*encode(right[j]))))changed++;
    const d=de00(x,y);
    if(d>high){high=d;where=i}
    if(Math.min(chroma(x),chroma(y))>5)maxAngle=Math.max(maxAngle,turn(hue(x),hue(y)));
    ds.push(d);cs.push(chroma(y)-chroma(x));
  }
  return [changed,median(ds),high,where<0?'-':group[where].join('/'),mean(cs),maxAngle];
}
function image(a,b,name){
  const src=scene(),cache=new Map();
  const out=[Buffer.alloc(src.length),Buffer.alloc(src.length)];
  for(let i=0;i<src.length;i+=3){
    const packed=src.readUIntBE(i,3);
    if(!cache.has(packed))cache.set(packed,[a,b].map(f=>f([src[i],src[i+1],src[i+2]]).map(v=>Math.round(255*encode(v)))));
    const v=cache.get(packed);
    for(let k=0;k<2;k++)out[k].set(v[k],i);
  }
  plates('F9-a',pair(...out),2*W,H,name);
}
function study(lamina=false){
  const api=instrument(),groups={cubo:grid,sombra:shadows,carta:muestras,piel,gris:ramp};
  row(['grupo','película','copia','sin','negro','negroSin','ΔL118',...Object.keys(groups).flatMap(s=>['cambios','mediana','máx','dónde','ΔCmedio','ΔhMáxC>5'].map(c=>s+'-'+c))]);
  for(const mode of ['base','todo'])for(const stock of keys){
    const mono=P.STOCKS[stock].kind==='mono',house=stock==='OCASO400';
    const papers=['papel'];
    if(house)papers.push('sala');
    if(house&&mode==='todo')papers.push('escáner');
    for(const paper of papers){
      const choose=lookup(api,stock,mode,paper);
      const a=choose();
      const paths=[mono?'negro':'sombras','matiz'];
      if(house)paths.push('acabado');
      for(const name of paths){
        const b=choose(name);
        const black=fn=>255*luma(fn(gray(0)).map(encode));
        const report=Object.values(groups).flatMap(set=>characterize(a,b,set));
        row([mode,stock,paper,name,black(a),black(b),lab(b(gray(118)))[0]-lab(a(gray(118)))[0],...report]);
        if(mono&&name==='matiz'||paper==='sala'&&name==='acabado')assert.equal(report[0],0);
        if(lamina&&mode==='todo'&&paper==='papel'){
          const id={'RETRATO400/sombras':'sin-sombras','CINE500T/matiz':'sin-matiz','BNFINO100/negro':'sin-nivel','OCASO400/acabado':'sin-acabado'}[stock+'/'+name];
          if(id)image(b,a,id);
        }
      }
    }
  }
}
if(require.main===module)study(process.argv.includes('--lamina'));
module.exports={instrument,lookup,shadows,grid,characterize};
