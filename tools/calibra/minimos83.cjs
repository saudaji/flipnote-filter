'use strict';
// Mínimos cuadrados con región de confianza y cotas, jacobiano por
// diferencias progresivas. Todas las coordenadas se escalan en el llamante.
function solve(A,r) {
  const n=r.length;
  for(let i=0;i<n;i++) {
    let best=i;
    for(let j=i+1;j<n;j++) if(Math.abs(A[j][i])>Math.abs(A[best][i]))best=j;
    if(!(Math.abs(A[best][i])>1e-15))throw Error('Matriz sin rango');
    [A[i],A[best]]=[A[best],A[i]];
    [r[i],r[best]]=[r[best],r[i]];
    for(let j=0;j<n;j++) {
      if(i===j)continue;
      const scale=A[j][i]/A[i][i];
      for(let k=i;k<n;k++)A[j][k]-=scale*A[i][k];
      r[j]-=scale*r[i];
    }
  }
  return r.map((b,i)=>b/A[i][i]);
}
function dot(a,b) {
  let y=0;
  for(let i=0;i<a.length;i++)y+=a[i]*b[i];
  return y;
}
function optimize(residual,params,iters=40) {
  const widths=params.map(p=>p[1]);
  const value=p=>p.map((v,i)=>Math.max(params[i][2],Math.min(params[i][3],params[i][0]+v*widths[i])));
  const cost=z=>residual(value(z));
  let z=params.map(()=>0),r=cost(z),damping=.01;
  const trace=[dot(r,r)];
  for(let it=0;it<iters;it++) {
    const reference=dot(r,r),v=value(z);
    const jac=z.map((_,i)=>{
      const delta=v[i]+1e-4*widths[i]<params[i][3]?1e-4:-1e-4;
      const b=z.slice();
      b[i]+=delta;
      return cost(b).map((x,k)=>(x-r[k])/delta);
    });
    const A=jac.map(a=>jac.map(b=>dot(a,b)));
    const rhs=jac.map(a=>-dot(a,r));
    let improved=false;
    for(let tries=0;tries<12;tries++) {
      const step=solve(A.map((a,i)=>a.map((s,j)=>s+(i===j?damping*Math.max(1,A[i][i]):0))),rhs.slice());
      const candidate=value(z.map((s,i)=>s+step[i]));
      const rr=residual(candidate), score=dot(rr,rr);
      if(score<reference) {
        z=candidate.map((v,i)=>(v-params[i][0])/widths[i]);
        r=rr;trace.push(score);improved=true;damping=Math.max(1e-9,damping*.3);break;
      }
      damping*=5;
    }
    if(!improved||reference-dot(r,r)<1e-9*(1+reference))break;
  }
  return {theta:value(z),r,trace};
}
module.exports={optimize,solve,dot};
