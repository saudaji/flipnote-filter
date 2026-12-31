'use strict';
// Verificador separado de las búsquedas de extremos. Generar testigos con
// node tools/calibra/metameros83.cjs --certificados > ../evidencia/datos/F5-testigos.json
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {P,keys,flags,evidencia}=require('../tools/calibra/banco83.cjs');
const {A,L,dot,mul,inner,transpose,rgb,old,colors,violet,sensor,matrix,readings,profile}=require('../tools/calibra/metameros83.cjs');
const data=JSON.parse(fs.readFileSync(path.join(evidencia,'datos','F5-testigos.json')));
const residual=(a,b)=>Math.max(...a.map((x,i)=>Math.abs(x-b[i])));
function verify(){
  const f=P.prepare('CINE500T');
  const models={vigente:sensor(f),propuesta:sensor({...f,stock:profile(f.key,readings()).stock})};
  let gap=0,error=0,outside=0,min=Infinity,max=0,ordering=0;
  const seen=new Set();
  for(const {step,name,j,p,i,b,a,z}of data){
    const id=[step,name,j,p,i].join('/');
    assert.ok(!seen.has(id));seen.add(id);
    assert.ok([1,4].includes(step)&&[0,1,2].includes(i));
    assert.ok(residual(b,violet(colors[j])[p])<1e-13);
    // Coordenadas de la base por definición: tienda triangular, nodos inclusivos.
    const hats=[];
    for(let k=0;k<L.length;k+=step)hats.push(L.map((_,l)=>Math.max(0,1-Math.abs(k-l)/step)));
    const C=models[name][i],M=transpose(A);
    for(const [r,sign]of [[a,-1],[z,1]]){
      const y=r.y,excess=L.map((_,l)=>(r.outside?0:sign*C[l])-inner(y,A[l]));
      if(r.outside){
        const val=inner(y,b)-hats.reduce((s,h)=>s+Math.max(0,-dot(h,excess)),0);
        assert.ok(val>1e-10&&Math.abs(r.gap-val)<1e-10);
        outside++;min=Math.min(min,val);continue;
      }
      const v=r.r;
      assert.ok(v.every(t=>t>=0&&t<=1));
      const projected=rgb(v),eq=mul(M,v);
      error=Math.max(error,residual(projected,b),residual(eq,b));
      const H=dot(v,C);
      assert.ok(Math.abs(H-r.H)<1e-13);
      assert.ok(H>0);
      const bound=inner(y,b)+hats.reduce((s,h)=>s+Math.max(0,dot(h,excess)),0);
      gap=Math.max(gap,Math.abs(bound-sign*H));
      for(let k=1;k<L.length-1;k++)if(k%step)assert.ok(Math.abs(v[k-1]-2*v[k]+v[k+1])<1e-12);
    }
    if(!a.outside&&!z.outside){
      assert.ok(a.H<=z.H);
      const g=Math.sqrt(a.H*z.H);
      assert.ok(Math.abs(Math.log2(g/a.H)-Math.log2(z.H/g))<1e-12);
      max=Math.max(max,Math.log2(z.H/a.H));
      if(!p&&!i){
        const blue=data.find(t=>t.name===name&&t.step===step&&t.j===j&&t.p===1&&t.i===0);
        if(Math.max(a.H,blue.a.H)<Math.min(z.H,blue.z.H))ordering++;
      }
    }
  }
  assert.equal(seen.size,2*2*3*3*3);
  assert.ok(gap<1e-7&&error<1e-7&&max>1&&ordering>=2);
  console.log('Extremos',2*seen.size,'inviables',outside,'separación mínima',min,'brecha máxima',gap,'error RGB',error,'amplitud máxima EV',max,'solapes R',ordering);
}
function baseline(){
  let error=0,n=0;
  for(const k of keys){
    const mono=P.perfilDe(k,'normal').kind==='mono';
    for(let i=0;i<(mono?P.FILTERS:P.LIGHTS).length;i++){
      const f=P.prepare(k,mono?{filter:i}:{light:i});
      const E=matrix(sensor(f,f.light));
      for(let c=0;c<3;c++)error=Math.max(error,residual(E[c],f.E[c]));
      n++;
    }
  }
  console.log('Matrices',n,'residuo máximo',error);
  assert.ok(error<1e-12);
  for(let i=0;i<3;i++)assert.ok(residual(rgb(old[i]),[0,1,2].map(j=>+(i===j)))<1e-12);
}
if(require.main===module){
  flags([]);baseline();verify();
}
module.exports={baseline,verify};
