'use strict';
// F5. Las familias son estímulos sintéticos. Las emisiones se expresan
// como reflectancia efectiva relativa al iluminante de la cámara.
const {P,keys,flags,median,read,encode,row,lab,de00,hue,turn,piel,muestras}=require('./banco83.cjs');
const {A,L,dot,inner,cross,transpose,rgb,old,matrix,sensor,profile,readings,stocks}=require('./metameros83.cjs');
const assert=require('node:assert/strict');
const clamp=x=>P.clamp(x,0,1),gauss=(x,m,s)=>Math.exp(-.5*((x-m)/s)**2);
const names=['piel','hoja','cielo','filamento','LED'];
const gen=seed=>()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/4294967296};
function source(kind,index){
  const r=gen(83501+Math.imul(500*names.indexOf(kind)+index,0x9e3779b9));
  const u=(a,b)=>a+(b-a)*r();
  if(kind==='piel'){
    const mel=u(0,1),blood=u(.07,.44),oxy=u(.3,1);
    const k=u(579,604),s=u(15,30),size=u(8,14);
    return L.map(l=>{
      const floor=.016+(1-mel)*.035,base=(.66-.5*mel)*(.39+.58/(1+Math.exp((k-l)/s)));
      const absorb=mel*.54*((550/l)**3-1)+blood*(oxy*(gauss(l,542,size)+gauss(l,577,size))+(1-oxy)*gauss(l,555,22));
      return clamp(floor+base*Math.exp(-absorb));
    });
  }
  if(kind==='hoja'){
    const b=u(.015,.12),g=u(.04,.32),p=u(532,561),s=u(17,37);
    const e=u(681,712),w=u(4,14),h=u(.16,.62);
    return L.map(l=>b*(1-.41*gauss(l,670,14))+g*gauss(l,p,s)+h/(1+Math.exp((e-l)/w)));
  }
  if(kind==='cielo'){
    const a=u(.08,.96),fog=u(.02,.8),p=u(1.6,4.5);
    return L.map(l=>a*(fog+(1-fog)*(380/l)**p));
  }
  let light;
  if(kind==='filamento')light=P.planck(u(2200,3400));
  else if(kind==='LED'){
    const v=u(401,472),w=u(3,16),p=u(523,625),s=u(36,78),depth=u(.02,.9);
    const pure=u(412,665);
    light=L.map(l=>index%3===1?gauss(l,pure,w):gauss(l,v,w)+depth*gauss(l,p,s));
  }else throw Error('Familia '+kind);
  const rel=light.map((v,i)=>v/P.D65[i]),scale=u(.15,1)/Math.max(...rel);
  return rel.map(v=>v*scale);
}
function specimen(id,r){
  const b=rgb(r),clipped=b.map(clamp),byte=b.map(v=>read(Math.round(255*encode(v))/255));
  assert.ok(r.every(v=>v>=0&&v<=1));
  return {id,r,ideal:b,limitado:clipped,byte,fuera:b.some(v=>v<0||v>1)};
}
function scenes(held=false){
  const result={};
  for(const kind of names){
    const seq=result[kind]=[];
    for(let i=0;i<500;i++)if(((i+1)%5===0)===held)seq.push(specimen(i+1,source(kind,i)));
  }
  return result;
}
function previous(){
  const samples={
    piel:l=>.1+.4/(1+Math.exp((590-l)/22))+.08*gauss(l,525,29),
    follaje:l=>.04+.24*gauss(l,545,28)+.26*gauss(l,715,18),
    cielo:l=>.08+.48*gauss(l,460,68),
    emision:l=>.04+.94*gauss(l,610,7)
  };
  return Object.fromEntries(Object.entries(samples).map(([k,f])=>[k,[specimen(78,L.map(f))]]));
}
const ident=Array.from({length:3},(_,i)=>[0,1,2].map(j=>+(i===j)));
const inv3=([a,b,c])=>{
  const d=inner(a,cross(b,c));
  return transpose([cross(b,c),cross(c,a),cross(a,b)].map(v=>v.map(t=>t/d)));
};
const smoothBasis=()=>{
  // La constante no tiene coste. En diferencias primeras quedan solo
  // R−G y B−G. La pseudoinversa de dos filas da el mínimo de energía.
  const tail=L.slice(1).map((_,i)=>i+1);
  const vec=Array.from(tail,i=>ident.map((_,j)=>A.slice(i).reduce((s,v)=>s+v[j],0)));
  const x=vec.map(v=>v[0]-v[1]),y=vec.map(v=>v[2]-v[1]);
  const a=dot(x,x),b=dot(x,y),c=dot(y,y),det=a*c-b*b;
  return ident.map(([r,g,z])=>{
    const u=((r-g)*c-(z-g)*b)/det,v=((z-g)*a-(r-g)*b)/det;
    const d=x.map((q,i)=>q*u+y[i]*v);
    let s=g-vec.reduce((t,e,i)=>t+e[1]*d[i],0);
    return L.map((_,i)=>i?(s+=d[i-1]):s);
  });
};
function fit(set){
  // Q=[R−G,B−G], S=ρ−G. Minimizar ||S−WQ||². No hay un
  // intercepto ajustado al gris. Se obtiene AU=I antes de imponer caja.
  const x=new Float64Array(L.length),y=x.slice();
  let a=0,b=0,c=0;
  for(const {r,ideal:[R,G,B]}of Object.values(set).flat()){
    const u=R-G,v=B-G;
    a+=u*u;b+=u*v;c+=v*v;
    for(let i=0;i<r.length;i++){x[i]+=(r[i]-G)*u;y[i]+=(r[i]-G)*v}
  }
  const den=a*c-b*b;
  const red=x.map((v,i)=>(c*v-b*y[i])/den),blue=y.map((v,i)=>(a*v-b*x[i])/den);
  return [red,red.map((v,i)=>1-v-blue[i]),blue];
}
function simplex(v){
  const [a,b,c]=[...v].sort((x,y)=>y-x);
  let t=(a+b+c-1)/3;
  if(c<=t)t=(a+b-1)/2;
  if(b<=t)t=a-1;
  return Array.from(v,x=>Math.max(0,x-t));
}
function positive(start){
  // Proyección de Frobenius por dos conjuntos convexos. Conservar
  // las dos correcciones de Dykstra hasta verificar ambas restricciones.
  const M=transpose(A),inverse=inv3(M.map(r=>M.map(s=>dot(r,s))));
  const plus=(u,v,t=1)=>u.map((r,i)=>r.map((x,j)=>x+t*v[i][j]));
  const affine=u=>u.map((r,i)=>{
    const e=M.map((s,k)=>ident[i][k]-dot(s,r)),v=inverse.map(b=>inner(b,e));
    return r.map((z,j)=>z+inner(A[j],v));
  });
  let u=start,p=plus(start,start,-1),q=plus(start,start,-1);
  for(let z=1;z<=20000;z++){
    const r=plus(u,p),a=affine(r),s=plus(a,q),b=transpose(transpose(s).map(simplex));
    p=plus(r,a,-1);q=plus(s,b,-1);
    if(z%10===0){
      const err=Math.max(...b.map((v,i)=>Math.max(...v.map((t,j)=>Math.max(Math.abs(t-u[i][j]),Math.abs(t-a[i][j]))))));
      if(err<1e-12)return b;
    }
    u=b;
  }
  throw Error('No convergió la proyección');
}
function residual(M){
  const negative=b=>M.map(v=>Math.max(0,-inner(v,b)));
  const cov=ident.map(()=>[0,0,0]),raw=ident.map(()=>new Float64Array(L.length));
  for(const {ideal:b,r}of Object.values(scenes()).flat()){
    const x=negative(b);
    if(!x.some(v=>v>0))continue;
    const guess=P.upsample(b);
    for(let j=0;j<3;j++){
      for(let i=0;i<3;i++)cov[j][i]+=x[j]*x[i];
      for(let i=0;i<L.length;i++)raw[j][i]+=x[j]*(r[i]-guess[i]);
    }
  }
  const inv=inv3(cov);
  const N=inv.map(a=>L.map((_,j)=>a[0]*raw[0][j]+a[1]*raw[1][j]+a[2]*raw[2][j]));
  const err=Math.max(...N.flatMap(r=>rgb(r).map(Math.abs)));
  assert.ok(err<1e-9,'Residuo identificable '+err);
  return {M,N,negative,err};
}
function response(C,U){
  const E=matrix(C,U.N?old:U);
  if(!U.N)return {E,apply:b=>E};
  const F=matrix(C,U.N);
  // Matriz local que da exactamente H solicitado y deja intacto el
  // denominador del blanco en el transporte del pie de impresión.
  const apply=b=>{
    const x=U.negative(b);
    if(x.every(v=>!v))return E;
    const avg=(b[0]+b[1]+b[2])/3,t=b.map(v=>v-avg),den=inner(t,t);
    return E.map((r,i)=>r.map((v,j)=>v+t[j]*inner(F[i],x)/den));
  };
  return {E,apply};
}
function nonlinear(){
  const T=inv3(transpose(P.BASES.map(rgb)));
  return {vigente:old,exterior:residual(ident),bases:residual(T)};
}
function models(){
  return {vigente:old,suave:smoothBasis(),positiva:positive(old),ajuste:fit(scenes())};
}
function verify(U){
  const err=Math.max(...U.map((r,i)=>Math.max(...rgb(r).map((x,j)=>Math.abs(x-ident[i][j])))));
  const white=Math.max(...transpose(U).map(r=>Math.abs(r[0]+r[1]+r[2]-1)));
  const values=U.flatMap(v=>Array.from(v));
  const energy=U.reduce((s,v)=>s+v.slice(1).reduce((t,x,j)=>t+(x-v[j])**2,0),0);
  return [err,white,Math.min(...values),Math.max(...values),energy];
}
function basis(){
  row(['ley','errorRGB','errorBlanco','mín','máx','energía']);
  for(const [k,U]of Object.entries(models())){
    const [a,b,...etc]=verify(U);
    row([k,a.toExponential(3),b.toExponential(3),...etc]);
  }
}
// No excluir perfiles con respuesta firmada ni estímulos fuera del cubo.
// El error de S es previo al piso que sí se usa en el error en pasos.
const H=x=>Math.max(1e-6,x/.18);
const args=process.argv.slice(2),get=(k,d)=>args.find(s=>s.startsWith('--'+k+'='))?.slice(k.length+3)||d;
function summary(list){
  const stats=list.flatMap(v=>v.errors);
  const e=stats.map(p=>Math.abs(p.ev)).sort((x,y)=>x-y),q=p=>e[Math.ceil(p*e.length)-1];
  const rms=k=>Math.sqrt(stats.reduce((s,v)=>s+v[k]**2,0)/stats.length);
  return [stats.length,stats.filter(p=>p.out).length,stats.filter(p=>p.a<=0).length,stats.filter(p=>p.b<=0).length,
    stats.filter(p=>p.a>0&&p.b<=0).length,median(e),q(.95),q(.99),q(1),rms('ev'),rms('delta'),Math.max(...list.map(v=>v.max))];
}
const fields=['ley','lector','luz','película','capa','familia','n','fuera','noPosRef','noPos','nuevosNoPos','medianaEV','p95EV','p99EV','máxEV','rmsEV','rmsS','máxS'];
function survey(set,all){
  const stocks=get('stocks',keys.join(',')).split(','),modes=get('modos','ideal,byte').split(',');
  const lights=get('luces','0').split(',').map(Number),detail=args.includes('--detalle');
  row(detail?[...fields,'peor','Sreal','Sestimada']:fields);
  for(const lamp of lights)for(const [name,U]of Object.entries(all))for(const mode of modes){
    const runs=[];
    for(const stock of stocks) {
      const mono=P.perfilDe(stock,'normal').kind==='mono';
      if(lamp&&mono)continue;
      const f=P.prepare(stock,{light:lamp}),C=sensor(f,lamp),{apply}=response(C,U);
      for(const [i,c]of C.entries())for(const [kind,seq]of Object.entries(set)){
        const errors=seq.map(r=>{
          const a=dot(c,r.r),b=inner(apply(r[mode])[i],r[mode]);
          return {id:r.id,out:r.fuera,a,b,delta:b-a,ev:Math.log2(H(b)/H(a))};
        });
        const v={stock,i,kind,signed:c.some(y=>y<0),errors,max:Math.max(...errors.map(z=>Math.abs(z.delta)))};
        runs.push(v);
        if(detail){
          const z=errors.reduce((p,q)=>Math.abs(p.ev)>Math.abs(q.ev)?p:q);
          row([name,mode,lamp,stock,'RGB'[i],kind,...summary([v]),z.id,z.a.toExponential(7),z.b.toExponential(7)]);
        }
      }
    }
    if(!detail)for(const [k,pick]of [['todos',r=>true],['positivas',r=>!r.signed],['firmadas',r=>r.signed]]){
      const active=runs.filter(pick);
      if(!active.length)continue;
      for(const kind of ['todas',...Object.keys(set)]){
        const a=kind==='todas'?active:active.filter(r=>r.kind===kind);
        row([name,mode,lamp,k,'RGB',kind,...summary(a)]);
      }
    }
  }
}
function character(all){
  const on=Object.keys(P.F83);
  const train=readings();
  row(['ley','grupo','perfil','ΔL','mediana00','máx00','piel1','piel2','piel3','Δmáx_vs_previa','mínE']);
  for(const key of keys){
    const series=[...muestras,...piel,[118,118,118]];
    const develop=(film,table,E)=>series.map(r=>{
      const code=r.map(t=>t/255),local=typeof E==='function'?E(code.map(P.codeLight)):E;
      return P.developCode({...film,E:local},table,code).print.map(clamp);
    });
    flags([]);const b=P.prepare(key),reference=develop(b,P.printTable(b,2),b.E);
    const angle=(a,b)=>turn(hue(lab(a)),hue(lab(b)));
    for(const [tag,group]of [['sola',[]],['todo',on]]){
      flags(group);
      const f=P.prepare(key),t=P.printTable(f,2),prev=develop(f,t,f.E);
      const reader=stocks.includes(key)?profile(key,train).stock:null;
      const candidates=reader?{...all,bandas:old}:all;
      for(const [name,U]of Object.entries(candidates)){
        const C=sensor(name==='bandas'?{...f,stock:reader}:f),{E,apply}=response(C,U);
        const out=develop(f,t,apply);
        const d=out.map((v,i)=>de00(lab(v),lab(reference[i])));
        const h=out.map((v,i)=>de00(lab(v),lab(prev[i])));
        row([name,tag,key,lab(out.at(-1))[0]-lab(reference.at(-1))[0],median(d.slice(0,muestras.length)),Math.max(...d.slice(0,muestras.length)),
          ...piel.map((_,i)=>angle(out[muestras.length+i],reference[muestras.length+i])),Math.max(...h),Math.min(...E.flat())]);
      }
    }
  }
  flags([]);
}
if(require.main===module){
  flags([]);
  if(args.includes('--bases'))basis();
  else{
    const methods=args.includes('--residuo')?nonlinear():models(),all=Object.fromEntries(get('leyes',Object.keys(methods).join(',')).split(',').map(k=>[k,methods[k]]));
    if(args.includes('--carta'))character(all);
    else survey(args.includes('--78')?previous():scenes(args.includes('--reserva')),all);
  }
}
module.exports={residual,response,nonlinear,source,specimen,scenes,previous,smoothBasis,fit,positive,models,verify,identity:ident,survey,character,summary,H,names};
