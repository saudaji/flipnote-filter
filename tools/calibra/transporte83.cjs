'use strict';
// 05.2. Diseccionar la referencia baja de la ampliadora en la revisión previa.
// Se instala una sonda local en los dos puntos de lectura, nunca en la app.
const {row,keys,piel,muestras,median,source,gray,lab,de00,hue,turn,encode,chroma}=require('./banco83.cjs');
const {sets,oklab}=require('./cartas83.cjs');
const {ramps,slope}=require('./naranja83.cjs');
const {diff,targets,cut}=require('./violeta83.cjs');
const {runInThisContext}=require('node:vm');
const assert=require('node:assert/strict');
const projections=['vigente','euclidea','neutral','cuadratica'];
const flow=process.argv.includes('--flujo');
const check=flow||process.argv.includes('--confianza');
const methods=flow?['vigente','flujo','paso']:check?['vigente','simetrica']:process.argv.includes('--gama')?projections:['vigente','ninguna','exacta','logit','mezcla','tramo','ventana'];
const smooth=v=>v<=0?0:v>=1?1:v*v*(3-2*v);
const ref='33d3797';
function limit(c,o,mode){
  if(mode==='euclidea')return cut(c);
  if(mode==='neutral'){
    const y=Math.max(0,Math.min(1,.2126*c[0]+.7152*c[1]+.0722*c[2]));
    const s=Math.min(...c.map(v=>v<0?y/(y-v):v>1?(1-y)/(v-y):1));
    return c.map(v=>y+s*(v-y));
  }
  const d=c.map((v,i)=>v-o[i]),lambda=d.reduce((s,x)=>s+x*x,0)/3;
  if(lambda===0)return o;
  let s=1;
  for(let it=0;it<3;it++){
    let a=lambda,b=lambda;
    for(let i=0;i<3;i++){
      const t=o[i]+s*d[i];
      if(t<0||t>1){
        a+=d[i]*d[i];
        b+=d[i]*((t<0?0:1)-o[i]);
      }
    }
    const next=b/a;
    if(next>=s)break;
    s=next;
  }
  return cut(o.map((v,i)=>v+s*d[i]));
}
function probe(){
  const module={exports:{}}, state={};
  const raw=source('film',ref);
  const body=raw.replace('const x = H.map(v => Math.log10(v));','state.H = H; const x = H.map(v => Math.log10(v));').replace('return o.map((v, k) => v + (c[k] - v) * s);',
    'return gamut(c,o,o.map((v, k) => v + (c[k] - v) * s));').replace('keepHue(c, read(n.map(v => Math.max(0, v-over))).map(v => clamp(v, 0, 1)), strength)',
    'callback(c,n,over,strength,p=>read(p).map(v=>clamp(v,0,1)))')
    .replace('keepHue(print, table.print(n.map(v => Math.max(0, v - over))), lu.hue)',
      'callback(print,n,over,lu.hue,table.print)');
  assert.equal((body.match(/callback\(/g)||[]).length,2);
  function callback(out,n,d,s,read){
    const {mode}=state;
    const w=smooth(Math.min(...n)/d);
    const M=Math.max(...n),k=M-d;
    const low=n.map(v=>Math.max(0,v-d));
    const alt=n.map(v=>v===M?k:v*k*(1-M)/(M*(1-k)-v*d));
    const next=mode==='exacta'?down(n,k,state.old):mode==='logit'?alt:
      mode==='mezcla'?alt.map((v,i)=>v+w*(low[i]-v)):low;
    const h=state.H,y=h[0]*.2126+h[1]*.7152+h[2]*.0722;
    const neutral=state.stock!=='OCASO400'&&mode==='flujo'?smooth(y/2):
      state.stock!=='OCASO400'&&mode==='paso'?smooth(Math.log2(y)):mode==='ninguna'?0:mode==='tramo'?w:mode==='ventana'?w+(1-w)*smooth(d/(1-k)):
      mode==='simetrica'&&state.stock!=='OCASO400'?1-(1-w)*smooth((1-M)/d):1;
    const dest=read(next);
    state.data={n,k,d,w,low,next,out,dest};
    return neutral>0?P.keepHue(out,dest,s*neutral):out;
  }
  const gamut=(c,o,original)=>check&&state.all&&state.stock!=='OCASO400'?limit(c,o,'cuadratica'):projections.slice(1).includes(state.mode)?limit(c,o,state.mode):original;
  runInThisContext('(function(module,callback,gamut,state){'+body+'\n})')(module,callback,gamut,state);
  const P=module.exports;
  function camera(stock,all){
    for(const j of Object.keys(P.F83))P.F83[j]=false;
    state.old=P.prepare(stock);
    state.all=all;state.stock=stock;
    if(all)for(const j of Object.keys(P.F83))P.F83[j]=true;
    const film=P.prepare(stock),t=P.printTable(film,2);
    return (mode,c)=>{
      state.mode=mode;state.data=null;
      const a=P.developCode(film,t,c.map(v=>v/255));
      return {v:cut(a.print),...state.data};
    };
  }
  return camera;
}
function down(n,k,f){
  const inv=(value,i)=>{
    const c=f.curves[i],D=c.dmin+value*c.range;
    let a=-30,b=30;
    for(let it=0;it<52;it++){
      const h=(a+b)*.5;
      if(c.D(h)<D)a=h;else b=h;
    }
    return (a+b)*.5;
  };
  const x=n.map(inv),over=Math.max(...x.map((z,i)=>z-inv(k,i)));
  return x.map((v,i)=>(f.curves[i].D(v-over)-f.curves[i].dmin)/f.curves[i].range);
}
const codes=v=>v.map(x=>255*encode(x));
const deg=(p,q,fn=lab)=>turn(hue(fn(p)),hue(fn(q)));
const delta=(p,q)=>de00(lab(p),lab(q));
function violet(camera){
  row(['grupo','ley','i','k','d','confianza','nR','nG','nB','pR','pG','pB','qR','qG','qB','hDirecto','hRef','hFinal','R','G','B','ΔE00','ΔhLab','ΔhOK','razónOK']);
  for(const all of [false,true]){
    const pick=camera('CINE500T',all),only=targets.filter((c,i)=>i%3!==2);
    const init=only.map(c=>pick('ninguna',c));
    for(const mode of methods){
      const samples=only.map(c=>pick(mode,c));
      for(const [i,a] of samples.entries()){
        const b=samples[i^1];
        const h=x=>hue(oklab(x));
        row([all?'todo':'sola',mode,[1,2,4,5,7,8][i],a.k,a.d,a.w,...a.n,...a.low,...a.next,h(a.out),h(a.dest),h(a.v),
          ...codes(a.v),...diff(a.v,b.v),deg(a.v,b.v,oklab)/deg(init[i].v,init[i^1].v,oklab)]);
      }
    }
  }
}
function survey(camera) {
  row(['perfil','grupo','ley','ΔL*','C*','mediana00','máximo00','piel','rostros','luces','Δmediana00','Δmáximo00','cambioNaranja','ΔGNaranja','ΔE00Naranja']);
  for(const stock of keys) {
    const before=camera(stock,false),colors=[gray(118),...muestras,...piel,...sets.rostros,...sets.luces];
    const orig=colors.map(c=>before('vigente',c).v);
    for(const all of [false,true]){
      const make=camera(stock,all);
      const prev=colors.map(c=>make('vigente',c).v);
      for(const mode of methods) {
        const next=colors.map(c=>make(mode,c).v);
        const dist=(a,fn)=>a.map((c,i)=>fn(c,next[i]));
        const d=dist(orig,delta).slice(1,muestras.length+1);
        const e=dist(prev,delta).slice(1,muestras.length+1);
        const h=dist(orig,deg).slice(muestras.length+1);
        const orange=[1,2,3,4].map(i=>slope(ramps['fijo'+i].map(c=>codes(make(mode,c).v))));
        row([stock,all?'todo':'sola',mode,Math.abs(lab(orig[0])[0]-lab(next[0])[0]),chroma(lab(next[0])),median(d),Math.max(...d),
          Math.max(...h.slice(0,3)),Math.max(...h.slice(3,11)),Math.max(...h.slice(11)),median(e),Math.max(...e),...[0,2,6].map(i=>Math.max(...orange.map(t=>t[i])))]);
      }
    }
  }
}
const aristas={};
for(let i=0;i<3;i++)for(const a of [0,255])for(const b of [0,255]){
  const code=x=>{const c=[a,b];c.splice(i,0,x);return c};
  aristas[code('RGB'[i]).join('/')]=Array.from({length:256},(_,x)=>code(x));
}
for(const [i,c]of [targets[0],targets[3],targets[6]].entries())
  aristas['violeta'+(1+i)]=Array.from({length:256},(_,x)=>[x,c[1],c[2]]);
function edges(camera){
  row(['perfil','grupo','ley','serie','máx','i','ΔG','iG','mínY','máxY','máx00','maxOK','deriva00']);
  for(const stock of keys.filter(k=>!k.startsWith('BN'))){
    for(const all of [false,true]){
      const run=camera(stock,all);
      for(const [id,s]of Object.entries(aristas)){
        const old=s.map(c=>run('vigente',c).v);
        for(const mode of check?methods:process.argv.includes('--gama')?projections:['vigente','tramo','ventana']){
          const series=s.map(c=>run(mode,c).v);
          const drift=Math.max(...series.map((c,i)=>delta(old[i],c)));
          const maxOK=Math.max(...series.slice(1).map((c,i)=>deg(series[i],c,oklab)));
          row([stock,all?'todo':'sola',mode,id,...slope(series.map(codes)),maxOK,drift]);
        }
      }
    }
  }
}
if(require.main===module)(process.argv.includes('--aristas')?edges:process.argv.includes('--carta')?survey:violet)(probe());
module.exports={probe,down,methods,aristas};
