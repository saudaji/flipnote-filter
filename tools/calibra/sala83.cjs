'use strict';
const assert=require('node:assert/strict');
const {P,keys,flags,row,luma}=require('./banco83.cjs');
const all=Object.keys(P.F83),stocks=keys.filter(k=>P.STOCKS[k].kind==='negative'&&P.hasWedge(k,P.perfilDe(k)));
const lamps=[{},...[-2,-1,-.5,.5,1,2].map(copy=>({copy})),{cyan:30},{cyan:-30},{magenta:30},{magenta:-30},{yellow:30},{yellow:-30},{cyan:30,magenta:30,yellow:30}];
const n=(f,ev)=>f.grayAt(ev).map((d,c)=>(d-f.curves[c].dmin)/f.curves[c].range);
function model(){
  const cases=[];
  row(['perfil','push','lámpara','b','e','Y−2','ref−2','u','a','limitada','Y−2n','residuo','Y−5','Y0','mínΔ','máxΔ','racional','Y−2r','residuoCentro','mínΔr','Y−5r']);
  for(const key of stocks)for(const push of [-1,0,1,2]){
    flags(['tablas']);const ref=P.prepare(key,{push});
    flags(all);const film=P.prepare(key,{push});
    assert.ok(film.curve83&&!ref.curve83);
    let a0,project0;
    const times=[];
    for(const controls of lamps){
      const previous=P.cinePrint(ref,controls).print,print=P.cinePrint(film,controls).print;
      const Y=ev=>luma(print(n(film,ev)));
      const b=luma(print([0,0,0])),end=Y(-1),z=Y(-2),target=luma(previous(n(ref,-2)));
      const u=(z-b)/(end-b),a=(target-z)/((z-b)*(1-u)**2),coef=P.clamp(a,-1,3);
      const project=y=>y>b&&y<end?y+coef*(y-b)*((end-y)/(end-b))**2:y;
      const r=Array.from({length:81},(_,i)=>project(Y(i/10-8)));
      const diff=r.slice(1).map((v,i)=>v-r[i]);
      if(!Object.keys(controls).length){
        assert.ok(b<z&&z<target&&target<end);
        const t=(target-b)/(end-b);
        a0=(t-u)/(u*(1-u)*(1-t));
        project0=y=>{
          const v=(y-b)/(end-b);
          return v>0&&v<1?end-(end-y)/(1+a0*v*(1-v)):y;
        };
        assert.ok(Math.abs(project0(z)-target)<1e-8);
      }
      const rr=Array.from({length:81},(_,i)=>project0(Y(i/10-8)));
      const min=Math.min(...rr.slice(1).map((x,i)=>x-rr[i]));
      assert.ok(min>0);
      if(controls.copy||!Object.keys(controls).length)times.push([controls.copy||0,rr]);
      const line=[key,push,Object.keys(controls).length?JSON.stringify(controls):'centro',b,end,z,target,u,a,coef,project(z),project(z)-target,project(Y(-5)),project(Y(0)),Math.min(...diff),Math.max(...diff),a0,project0(z),project0(z)-target,min,project0(Y(-5))];
      row(line);cases.push(line);
    }
    times.sort((a,b)=>a[0]-b[0]);
    for(let i=1;i<times.length;i++)assert.ok(times[i][1].every((v,j)=>v<times[i-1][1][j]));
  }
  flags([]);
  return cases;
}
if(require.main===module)model();
module.exports={stocks,lamps,model,n};
