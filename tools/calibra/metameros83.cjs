'use strict';
// Observador y certificado de los extremos de exposición. Cada columna de A
// contiene la respuesta lineal a una unidad de reflectancia en una muestra.
const {P,flags,row,read,median,luma}=require('./banco83.cjs');
const {banda}=require('./mide.cjs');
const {split}=require('./reserva83.cjs');
const assert=require('node:assert/strict');
const see=P.viewer(P.D65),L=P.LAM;
const A=Array.from(L,(_,i)=>see(P.D65.map((v,j)=>i===j?v:0)));
const dot=(x,y)=>{let z=0;for(let i=0;i<x.length;i++)z+=x[i]*y[i];return z};
const inner=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const mul=(M,v)=>M.map(r=>dot(r,v));
const transpose=M=>Array.from(M[0],(_,i)=>Float64Array.from(M,v=>v[i]));
const rgb=r=>see(P.D65.map((v,i)=>v*r[i]));
const old=Array.from({length:3},(_,k)=>P.upsample([0,1,2].map(j=>+(k===j))));
const colors=[[43,13,211],[54,15,202],[111,2,206]];
const blue=([r,g,b])=>[0,g,b];
const violet=code=>{
  const a=code.map(i=>read(i/255)),b=blue(a);
  return [a,b,b.map(v=>v*luma(a)/luma(b))];
};
const neg=['RETRATO400','CALIDO200','CALLE400','CINE500T','CINE250D'],stocks=[...neg,'VIVA50'];
function sensor(f,light=0,custom=null){
  const {stock,filter}=f,lamp=stock.balance;
  const ref=P.planck(lamp),source=custom||(light?P.LIGHTS[light].spd:ref);
  const glass=P.FILTERS[filter].t,film=stock.shoot||stock;
  return stock.sens.map((s,c)=>{
    const a=glass?ref.map((v,i)=>v*glass[i]):ref;
    const gain=2**(stock.shoot?.ev||0)/dot(s,a);
    return film.sens[c].map((v,i)=>v*source[i]*gain*(glass?glass[i]:1));
  });
}
const matrix=(C,U=old)=>C.map(c=>U.map(u=>dot(c,u)));
// El fichero reservado no entra en la construcción del perfil.
function readings(){
  const {train}=split();
  const result={};
  for(const k of stocks){
    const t=train.peliculas[k].objetivos,v={};
    for(const [n,p]of Object.entries(t))
      if(n.startsWith('sens.')&&!p.diagnostico&&!p.aproximado)v[n.slice(5)]=p.valor;
    result[k]=v;
  }
  return result;
}
function profile(k,train){
  const stock=P.perfilDe(k,'normal');
  if(!train[k])return stock;
  const table=train[k];
  const bands=stock.sens.map((s,i)=>{
    const c='RGB'[i],f=banda(L,s),peak=table[c+'.pico']??f.pico;
    function side(side){
      const key=c+'.'+side;
      const peers=neg.filter(j=>j!==k&&train[j][key]!=null).map(j=>train[j][key]);
      const value=table[key]??(neg.includes(k)&&peers.length?median(peers):null);
      if(value==null)return f[side]==null?null:Math.abs(f[side]-f.pico);
      const d=(value-peak)*(side==='izq'?-1:1);
      if(!(d>0))throw Error('Ancho no identificado '+k+' '+key);
      return d;
    }
    const lo=side('izq'),hi=side('der');
    return [peak,lo,hi];
  });
  return {bands,stock:material(stock,bands)};
}
function material(stock,bands){
  const sens=stock.sens.map((s,c)=>{
    const [peak,lo,hi]=bands[c],p=Math.max(...s);
    return L.map((lambda,i)=>{
      const d=lambda<peak?lo:hi;
      if(!d)return s[i];
      const t=P.clamp((lambda-470)/35,0,1);
      const yellow=c===2?1:10**(-2.2*(1-t*t*(3-2*t)));
      return p*yellow*2**(-(((lambda-peak)/d)**2));
    });
  });
  return {...stock,sens};
}
function family(step){
  assert.ok(68%step===0);
  const n=68/step+1;
  const reduce=x=>{
    const a=new Float64Array(n);
    for(let i=0;i<x.length;i++){
      const p=i/step,j=Math.floor(p),d=p-j;
      a[j]+=x[i]*(1-d);
      if(d)a[j+1]+=x[i]*d;
    }
    return a;
  };
  const expand=x=>L.map((_,i)=>{
    const j=Math.floor(i/step),d=i/step-j;
    return d?x[j]*(1-d)+x[j+1]*d:x[j];
  });
  const B=transpose(transpose(A).map(reduce));
  const trials=[];
  for(let i=0;i<n-2;i++)for(let j=i+1;j<n-1;j++)for(let k=j+1;k<n;k++){
    const g=cross(B[j],B[k]),det=inner(g,B[i]);
    if(Math.abs(det)<1e-18)continue;
    const inv=[g,cross(B[k],B[i]),cross(B[i],B[j])].map(v=>v.map(x=>x/det));
    trials.push({i,j,k,inv});
  }
  // Maximizar signo·c·r con Br=b, 0≤r≤1. El dual es
  // b·y+Σ max(0,signo·cᵢ−Bᵢ·y). Se verifican ambos certificados.
  function opt(b,layer,sign){
    const c=reduce(layer).map(v=>v*sign);
    for(const {i,j,k,inv} of trials){
      const y=[0,1,2].map(h=>inv[0][h]*c[i]+inv[1][h]*c[j]+inv[2][h]*c[k]);
      let x0=b[0],x1=b[1],x2=b[2],upper=inner(y,b);
      const on=[];
      for(let l=0;l<n;l++){
        const a=B[l],r=c[l]-inner(a,y);
        if(r>0)upper+=r;
        if(r>0&&l!==i&&l!==j&&l!==k){x0-=a[0];x1-=a[1];x2-=a[2];on.push(l)}
      }
      const v=[x0,x1,x2],t=inv.map(p=>inner(p,v));
      if(t.some(x=>x< -1e-10||x>1+1e-10))continue;
      const a=new Float64Array(n);for(const l of on)a[l]=1;
      [a[i],a[j],a[k]]=t.map(v=>P.clamp(v,0,1));
      const r=expand(a),H=dot(r,layer),gap=Math.abs(upper-sign*H),res=Math.max(...rgb(r).map((v,l)=>Math.abs(v-b[l])));
      if(gap>1e-7||res>1e-7)continue;
      return {H,upper:sign*upper,gap,res,y,r:Array.from(r)};
    }
    // Separación de una cara del zonotopo, si el RGB es incompatible.
    for(let i=0;i<n-1;i++)for(let j=i+1;j<n;j++)for(const z of [-1,1]){
      const u=cross(B[i],B[j]),norm=Math.hypot(...u);if(!norm)continue;
      const y=u.map(v=>z*v/norm),support=B.reduce((s,a)=>s+Math.max(0,inner(y,a)),0);
      const gap=inner(y,b)-support;
      if(gap>1e-10)return {outside:true,y,gap};
    }
    throw Error('No hay certificado para '+b+' en '+step);
  }
  return {opt,reduce,expand,B};
}
function bands(includeTest=false){
  const t=readings(),doc=split();
  row(['perfil','lado','dato','diagnóstico','objetivo','tolerancia','vigente','propuesta','δvigente','δpropuesta','pico','semianchoIzq','semianchoDer']);
  for(const k of stocks){
    const f=P.prepare(k),p=profile(k,t);
    for(const g of includeTest?['train','test']:['train'])for(const [n,v]of Object.entries(doc[g].peliculas[k].objetivos)){
      if(!n.startsWith('sens.'))continue;
      const [,key,metric]=n.split('.'),i='RGB'.indexOf(key);
      const a=banda(L,f.stock.sens[i])[metric],b=banda(L,p.stock.sens[i])[metric];
      const delta=x=>x==null?null:x-v.valor;
      row([k,g,n,!!v.diagnostico,v.valor,v.tolerancia,a,b,delta(a),delta(b),...p.bands[i]]);
    }
  }
}
function exposures(){
  const f=P.prepare('CINE500T'),custom=profile(f.key,readings()).stock;
  row(['sensor','caso','par','canal','MR','MG','MB','Rlin','Glin','Blin','H','Hvisor','mínρ','máxρ']);
  for(const [key,s]of [['vigente',f.stock],['propuesta',custom]]){
    const E=matrix(sensor({...f,stock:s}));
    for(const [i,c]of colors.entries())for(const [j,a]of violet(c).entries()){
      const r=P.upsample(a);
      for(const [k,v]of E.entries())row([key,i+1,['violeta','azul','azulY'][j],'RGB'[k],...v,...a,
        inner(v,a),inner(v,a.map(x=>P.clamp(x,0,1))),Math.min(...r),Math.max(...r)]);
    }
  }
}
function bounds(){
  const key='CINE500T',t=readings(),f=P.prepare(key),p=profile(key,t);
  const sets={vigente:sensor(f),propuesta:sensor({...f,stock:p.stock})};
  const results=[];
  if(!process.argv.includes('--certificados'))row(['lector','nm','caso','par','canal','mín','máx','intervaloEV','cotaEV','vigente','brecha','residuo']);
  for(const step of [1,4]){
    const {opt}=family(step);
    for(const [name,C]of Object.entries(sets))for(const [j,code]of colors.entries())for(const [p,b]of violet(code).entries()){
      const E=matrix(C);
      for(const [i,c]of C.entries()){
        const a=opt(b,c,-1),z=opt(b,c,1);
        results.push({step,name,j,p,i,b,a,z});
        if(process.argv.includes('--certificados'))continue;
        const left=[name,5*step,j+1,['violeta','azul','azulY'][p],'RGB'[i]];
        if(a.outside||z.outside)row([...left,'inviable',null,null,null,null,a.gap]);
        else {
          const d=Math.log2(z.H/a.H);
          row([...left,a.H.toExponential(9),z.H.toExponential(9),d,d/2,inner(E[i],b),Math.max(a.gap,z.gap).toExponential(3),Math.max(a.res,z.res).toExponential(3)]);
        }
      }
    }
  }
  if(process.argv.includes('--certificados'))console.log(JSON.stringify(results));
}
if(require.main===module){
  flags(Object.keys(P.F83));
  if(process.argv.includes('--bandas'))bands(process.argv.includes('--reserva'));
  else if(process.argv.includes('--matrices'))exposures();
  else bounds();
}
module.exports={see,L,A,dot,inner,cross,mul,transpose,rgb,old,colors,blue,violet,sensor,matrix,readings,profile,material,family,stocks,neg};
