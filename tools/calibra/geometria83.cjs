'use strict';
// Integrar la geometría de la unión de dos y tres discos por cuadratura
// uniforme. Independiente del sorteo de gérmenes de booleano83.cjs.
const {row}=require('./banco83.cjs');
function geometry(radius) {
  const R=Math.ceil(radius), N=4*R+1, disk=[], mask=new Uint8Array(N*N);
  const id=(x,y)=>(x+2*R)+(y+2*R)*N;
  for(let y=-R;y<=R;y++)for(let x=-R;x<=R;x++) if(x*x+y*y<=radius*radius) {
    disk.push([x,y]);mask[id(x,y)]=1;
  }
  const A=disk.length, L=Math.sqrt(A), R2=2*R, V=2*R2+1;
  const pairs=new Uint16Array(V*V), offsets=[];
  for(let y=-R2;y<=R2;y++)for(let x=-R2;x<=R2;x++) {
    const overlap=disk.filter(([i,j])=>Math.abs(i-x)<=R && Math.abs(j-y)<=R && mask[id(i-x,j-y)]);
    if (overlap.length) {
      pairs[id(x,y)]=overlap.length;
      offsets.push({x,y,k:overlap.length,overlap});
    }
  }
  // Agrupar por potencia de s=P(punto libre); así el número de q que se
  // evalúen no multiplica el coste de calcular las intersecciones.
  const B=Array.from({length:6},()=>new Float64Array(3*A+1));
  function update(i,n,dx,dy,w) {
    B[i][n]+=w;B[i+1][n]+=w*(dx+dy)/L;B[i+2][n]+=w*dx*dy/A;
  }
  for(const {x,y,k,overlap} of offsets) {
    update(0,2*A-k,Math.abs(x),Math.abs(y),1/A);
    for(const {x:u,y:v,k:j} of offsets) {
      const m=Math.abs(x-u)<=R2 && Math.abs(y-v)<=R2 ? pairs[id(x-u,y-v)] : 0;
      let t=0;
      if(m) for(let i=0;i<overlap.length;i++) {
        const X=overlap[i][0]-u,Y=overlap[i][1]-v;
        if(Math.abs(X)<=R && Math.abs(Y)<=R)t+=mask[id(X,Y)];
      }
      // Si dos de los tres no se tocan, aquí aparece solo el disco central
      // como origen. Hay tres elecciones de centro para un triple ordenado.
      const w=(m?1:3)/(A*A),dx=Math.max(0,x,u)-Math.min(0,x,u),dy=Math.max(0,y,v)-Math.min(0,y,v);
      update(3,3*A-k,dx,dy,w);update(3,3*A-j,dx,dy,w);update(3,3*A-m,dx,dy,w);
      update(3,3*A-k-j-m+t,dx,dy,-w);update(3,3*A,dx,dy,-2*w);
    }
  }
  function coef(q) {
    if(q===0||q===1)return Array(6).fill(0);
    const log=Math.log1p(-q)/A;
    return B.map((a,i)=>{
      const at=i<3 ? 2*A : 3*A;
      let sum=0;
      for(let k=A;k<at;k++)if(a[k])sum-=a[k]*Math.exp(log*k)*Math.expm1(log*(at-k));
      return sum;
    });
  }
  return {A,radius,coef};
}
function exact(coeff,d) {
  const [v0,v1,v2,m0,m1,m2]=coeff;
  const var0=d*d*(v0-d*v1+d*d*v2), cum3=d**4*(m0-d*m1+d*d*m2);
  const axial=d**3*(.25*v1-.5*d*v2), diag=.25*d**4*v2;
  return {var0,cum3,axial,diag,sd:Math.sqrt(var0),skew:cum3/var0**1.5};
}
function expansion(radius=12,n=14) {
  const {coef}=geometry(radius);
  const ys=Array.from({length:n},(_,k)=>{
    const q=-Math.expm1(-5*(1+Math.cos(Math.PI*(k+.5)/n)));
    return coef(q).map(v=>v/(q*(1-q)));
  });
  return Array.from({length:6},(_,j)=>Array.from({length:n},(_,i)=>
    +((i?2:1)/n*ys.reduce((s,v,k)=>s+v[j]*Math.cos(i*Math.PI*(k+.5)/n),0)).toPrecision(8)));
}
if(require.main===module && process.argv.includes('--serie')) {
  for(const r of expansion())console.log('      ['+r.join(', ')+'],');
} else if(require.main===module) {
  row(['R','A','q','u','σ','sesgo','σ anterior','razón ant','vecino','diag','Selwyn']);
  for(const R of [2,3.5,6,9]) {
    const {coef,A}=geometry(R);
    for(const q of [.05,.2,.5,.8,.95])for(const u of [9.375,16,32,64]) {
      const {sd,skew,axial,diag,var0}=exact(coef(q),1/u);
      const orig=Math.sqrt(q*(1-.5*q))/u;
      row([R,A,q,u,sd,skew,orig,orig/sd,axial/var0,diag/var0,sd*u]);
    }
  }
}
module.exports={geometry,exact};
