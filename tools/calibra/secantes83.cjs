'use strict';
const {P,row,flags}=require('./banco83.cjs');
const {negs,steps}=require('./pendiente83.cjs');
const {Bof,main,practice,details,power,peak}=require('./cola83.cjs');
function rational(a,beta,fraction=1/3){
  return (b,B,lu)=>{
    const s=1-(1-lu.k)*fraction;
    if(b<=s)return B;
    const A=Bof(lu,s),u=(B-A)/(8-A),v=u/(a+(1-a)*u);
    return B+beta*(8-B)*v*v;
  };
}
function grid(){
  const out=[];
  for(const a of [.125,.175,.2,.25,.3,1/3,.375,.4,.45,.5,.55,.6,2/3,.75,.85,1])
    for(let i=5;i<=17;i++)out.push({a,beta:i/20,fn:rational(a,i/20)});
  return out;
}
function maxv(entry,k,v,caseid) {
  if(!entry[k]||entry[k].v<v)entry[k]={caseid,v};
}
function study(table=grid(),robust=false) {
  for(const lut of robust?[true,false]:[true])for(const key of negs){
    let original;
    for(const both of [false,true]) {
      const t=practice(key,both,.7,lut),label=key+(both?'T':'S')+(lut?'':'c');
      if(!both)original=t.evaluate((b,B)=>B);
      for(const entry of table) {
        const q=t.evaluate(entry.fn);
        if(main.includes(key))maxv(entry,both?'ratio':'single',q.ratio,key);
        maxv(entry,'dy',q.change,label);
        maxv(entry,'h6',q.bend,label);
        for(let j=0;j<steps.length;j++){
          const d=q.grad[j]-original.grad[j];
          maxv(entry,'delta',d,label+steps[j]);
          if(steps[j]===6)maxv(entry,'d6',d,label);
        }
      }
    }
  }
  const labels=['ratio','single','h6','d6','delta','dy'];
  row(['a','b',...labels.flatMap(k=>[k,'caso'])]);
  for(const p of table)row([p.a,p.beta,...labels.flatMap(k=>[p[k].v,p[k].caseid])]);
  flags([]);
}
if(require.main===module) {
  const args=process.argv.slice(2);
  if(!args.length)study();
  else if(args.includes('--robusto')){
    const table=[];
    for(let j=18;j<=26;j++)for(let i=16;i<=22;i++){
      const a=j/32,beta=i/32;
      table.push({a,beta,fn:rational(a,beta)});
    }
    study(table,true);
  }
  else details(Object.fromEntries(args.map(pair=>[pair,rational(...pair.split(',').map(Number))])));
}
module.exports={rational,study,maxv,grid};
