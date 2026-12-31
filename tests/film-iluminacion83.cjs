'use strict';
// Viñeta a igual focal. Control espacial adicional a la media de gris.
const assert=require('node:assert/strict');
const {P,keys,row,lab,base}=require('../tools/calibra/banco83.cjs');
const {gpu,stats,all}=require('../tools/calibra/cartas83.cjs');
const {measure}=require('../tools/calibra/campo83.cjs');
const {run,render,plates}=require('../tools/calibra/grafica83.cjs');
const {pair,W,H}=require('../tools/calibra/lamina83.cjs');
function polynomial(s,n){
  let v=0;
  for(let j=n;j>=0;j--)v=v*s+j+1;
  return (1-s)**2*v;
}
function bound(){
  let degree=0,first=-1;
  for(;degree<=5;degree++){
    let loss=0,err=0;
    for(let i=0;i<=1024;i++){
      const s=i/(5*1024),v=polynomial(s,degree);
      const closed=1-(degree+2-(degree+1)*s)*s**(degree+1);
      err=Math.max(err,Math.abs(v-closed));
      loss=Math.max(loss,66*(1-v**.6));
    }
    assert.ok(err<1e-14);
    if(loss<=.5&&first<0)first=degree;
    console.error({degree,loss,err,V:polynomial(.2,degree)});
  }
  assert.equal(first,3);
}
async function graphics(open){
  const ref=process.env.FILM_REF83||'actual',a=await open(base),b=await open(ref);
  const stocks=keys.filter(k=>P.STOCKS[k].kind!=='mono'),errors=[];
  const sets=[['lente',['objetivo'],1],['resto',all.filter(n=>n!=='objetivo'),1],['todo',all,1],['lector',all,P.SCAN]];
  row(['stock','grupo','ΔL','C0','C1','mediana','h1','h2','h3','h8','Lcent1024','Lprom1024','Lesq1024','Lcent2560','Lprom2560','Lesq2560']);
  for(const stock of stocks){
    const test=async(page,names,paper)=>{
      const atlas=await gpu(page,stock,names,{paper});
      const flat=[];
      for(const w of [1024,2560]){
        const q=await page.evaluate(measure,{w,names,levels:[118],opts:{stock,live:w===1024,grain:false,paper}});
        flat.push(...q[0].map(x=>lab(x)[0]));
      }
      return {atlas,flat};
    };
    const origin=await test(a,[],1);
    for(const [group,names,paper]of sets){
      if(group==='lector'&&P.STOCKS[stock].kind!=='negative')continue;
      const {atlas,flat}=await test(b,names,paper),s=stats(origin.atlas,atlas);
      const diff=flat.map((v,i)=>v-origin.flat[i]);
      row([stock,group,...s.slice(0,3),...s.slice(9,14),...diff]);
      if(Math.max(Math.abs(s[0]),...diff.map(Math.abs))>.5)errors.push([stock,group,'L',s[0],...diff]);
      if(s[1]<=.5&&s[2]>.5)errors.push([stock,group,'C',s[2]]);
      if(s[9]>3||Math.max(...s.slice(10,13))>3)errors.push([stock,group,'carta',...s.slice(9,13)]);
    }
  }
  if(process.argv.includes('--lamina')){
    const prev=await open('8a489ff');
    for(const stock of ['RETRATO400','CRUZADO100'])for(const [group,names,paper]of sets){
      if(group==='resto')continue;
      const opts={stock,paper,grain:false},p=await render(prev,names,opts),q=await render(b,names,opts);
      const stem=stock==='RETRATO400'&&group==='todo'?'lamina':stock.toLowerCase()+'-'+group;
      plates('F7-d',pair(p,q,W,H),W*2,H,stem);
    }
  }
  console.error('Fuera del límite',errors.length);
  assert.deepEqual(errors,[]);
}
if(require.main===module){bound();if(process.argv.includes('--gpu'))run(graphics)}
module.exports={polynomial,bound,graphics};
