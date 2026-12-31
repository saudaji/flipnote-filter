'use strict';
// Dos cotas diferentes. Error del estimador sobre las mezclas de los
// estímulos sintéticos, y error inevitable en una fibra de color fija.
const {P,keys,flags,encode,row}=require('./banco83.cjs');
const {family,inner,dot,sensor,matrix,old,readings,profile,stocks}=require('./metameros83.cjs');
const {scenes,models,H,names}=require('./espectro83.cjs');
const {split,score}=require('./reserva83.cjs');
const {filas}=require('./compara.cjs');
const {camera}=require('./color83.cjs');
const {scene,W,pair}=require('./lamina83.cjs');
const {plates}=require('./grafica83.cjs');
const assert=require('node:assert/strict');
const num=x=>x.toExponential(12);
function sheet(){
  const t=readings(),data=split();
  row(['grupo','ley','perfil','dentro','n','rmsEnTolerancias']);
  for(const side of ['train','test'])for(const proposed of [false,true]){
    const pile=[];
    const log=(key,set)=>{
      const {dentro,n,rms}=score(set);
      row([side,proposed?'partida':'vigente',key,dentro,n,rms]);
    };
    for(const k of stocks){
      const a=data[side].peliculas[k],stock=proposed?profile(k,t).stock:P.perfilDe(k,'normal');
      const r=filas(k,{...a,objetivos:Object.fromEntries(Object.entries(a.objetivos).filter(([k])=>k.startsWith('sens.')))},stock);
      log(k,r);pile.push(...r);
    }
    log('todos',pile);
  }
}
// Para una cuña en el casco convexo, S=Aρ y S'=Bρ. En cada recinto
// de los pisos el cociente es lineal-fraccionario. Basta examinar los
// extremos y los cortes de segmentos con ambas rectas. Su cruce da 1.
function hull(seq,C,E){
  const points=seq.map(({r,ideal,id})=>({id,a:dot(C,r),b:inner(E,ideal)}));
  const floor=.18e-6;
  let delta=0,ev=-1,witness;
  function visit(l,r,p){
    const a=l.a+p*(r.a-l.a),b=l.b+p*(r.b-l.b);
    const d=Math.abs(b-a),z=Math.abs(Math.log2(H(b)/H(a)));
    delta=Math.max(delta,d);
    if(z>ev){ev=z;witness=[l.id,r.id,p,a,b]}
  }
  for(const v of points)visit(v,v,0);
  for(const which of ['a','b']){
    const lo=points.filter(q=>q[which]<floor),hi=points.filter(q=>q[which]>floor);
    for(const l of lo)for(const r of hi)visit(l,r,(floor-l[which])/(r[which]-l[which]));
  }
  return {delta,ev,witness};
}
function envelope(){
  row(['perfil','canal','familia','ΔS','EV','izq','der','pesoDer','real','estimada']);
  const set=scenes(),held=scenes(true);
  for(const k of names)set[k].push(...held[k]);
  for(const key of keys){
    const f=P.prepare(key),C=sensor(f);
    for(const [i,c]of C.entries())for(const kind of names){
      const {delta,ev,witness}=hull(set[kind],c,f.E[i]);
      row([key,'RGB'[i],kind,delta,ev,...witness.map(num)]);
    }
  }
}
function bound(){
  const cert=process.argv.includes('--certificados'),e=[];
  if(!cert)row(['perfil','nm','canal','familia','Sreal','Sestimada','Smin','Smáx','cotaEV','extremo','peorEVactual','óptimoS','brecha','residuo']);
  for(const step of [1,4]){
    const {opt}=family(step);
    for(const stock of ['RETRATO400','CINE500T','CALLE400']){
      const f=P.prepare(stock),C=sensor(f),M=matrix(C);
      for(const [kind,[{r,ideal:b}]]of Object.entries(scenes()))for(const [i,c]of C.entries()){
        const a=opt(b,c,-1),z=opt(b,c,1);
        const actual=dot(c,r),value=inner(M[i],b);
        e.push({stock,step,i,kind,b,actual,value,a,z});
        const left=[stock,5*step,'RGB'[i],kind,num(actual),num(value)];
        if(cert)continue;
        if(a.outside||z.outside)row([...left,'inviable',null,null,null,null,null,num(a.gap)]);
        else{
          const width=Math.log2(H(z.H)/H(a.H)),mid=.18*Math.sqrt(H(a.H)*H(z.H));
          const err=x=>Math.abs(Math.log2(H(x)/H(value)));
          const worst=Math.max(err(z.H),err(a.H));
          assert.ok(worst+1e-10>=width/2);
          if(step===1)assert.ok(actual>=a.H-1e-10&&actual<=z.H+1e-10);
          row([...left,num(a.H),num(z.H),width/2,err(a.H)>err(z.H)?'bajo':'alto',worst,num(mid),num(Math.max(a.gap,z.gap)),num(Math.max(a.res,z.res))]);
        }
      }
    }
  }
  if(cert)console.log(JSON.stringify(e));
}
function samples(){
  const {H}=require('./lamina83.cjs'),v=scene(),all=Object.keys(P.F83),tr=readings();
  const fit=models();
  for(const key of ['CINE500T','CALLE400']){
    const film=P.prepare(key);
    const build=E=>{
      const p=camera(key,all,true,{}, {film:{...film,E}});
      const out=Buffer.alloc(v.length),memo=new Map();
      for(let i=0;i<v.length;i+=3){
        const c=v.readUIntBE(i,3);
        if(!memo.has(c))memo.set(c,p.pixel([v[i],v[i+1],v[i+2]]).map(x=>Math.round(255*encode(x))));
        out.set(memo.get(c),i);
      }
      return out;
    };
    const a=build(film.E);
    for(const name of ['bandas','positiva','ajuste']){
      const C=sensor(name==='bandas'?{...film,stock:profile(key,tr).stock}:film);
      const b=build(matrix(C,name==='bandas'?old:fit[name]));
      const tag=name==='bandas'&&key==='CINE500T'?'lamina':key.toLowerCase()+'-'+name;
      plates('F5-b',pair(a,b,W,H),2*W,H,tag);
    }
  }
}
if(require.main===module){
  const args=process.argv.slice(2);
  flags(args.includes('--lamina')?Object.keys(P.F83):[]);
  if(args.includes('--bandas'))sheet();
  else if(args.includes('--envolvente'))envelope();
  else if(args.includes('--lamina'))samples();
  else bound();
}
module.exports={sheet,hull,envelope,bound,samples};
