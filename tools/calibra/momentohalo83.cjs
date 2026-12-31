'use strict';
// Auditoría de los momentos de la textura óptica sobre una rejilla
// diádica. Enumerar las fases de las dos interpolaciones por separado.
const assert=require('node:assert/strict');
const {P,keys,flags,row,base,lab,hue,turn,read}=require('./banco83.cjs');
const {run}=require('./grafica83.cjs');
const {all,colors}=require('./cartas83.cjs');
const {off}=require('./soporte83.cjs');
const {model,area,inject}=require('./retornocarta83.cjs');
const {projection}=require('./angulo83.cjs');
const {replay}=require('./salacarta83.cjs');
const {report}=require('./focos83.cjs');
const {kernel}=require('./rayos83.cjs');
const w=24*48,h=Math.ceil(colors.length/24)*48;
function axis(h,m,delta){
  let z=0;
  for(let j=0;j<m;j++){
    const x=j+.5,y=x/h-.5,i=Math.floor(y);
    for(const k of [i,i+1]){
      const t=(k+.5)*h+delta,u=t/m-.5;
      for(const v of [Math.floor(u),Math.floor(u)+1]){
        const p=(1-Math.abs(k-y))*(1-Math.abs(u-v));
        z+=p*(((v+.5)*m-x)**2+(m*m-1)/12);
      }
    }
  }
  return z/m;
}
function verify(stock,fmt){
  const f=P.prepare(stock);
  flags(off);
  const a=P.haloOf(f,fmt,w,h),ref=P.haloBase(f,fmt);
  const prior=ref.bins.map(p=>p[a.k.indexOf(Math.max(...a.k))]);
  flags(all);
  const b=P.haloOf(f,fmt,w,h);
  assert.deepEqual(a.coord,b.coord);
  assert.deepEqual(a.k,b.k);
  const out=[],cost=[],step=2**a.level;
  let n=0,err=0;
  for(const [j,[,count]] of P.RINGS.entries()){
    let sum=0,analytic=0;
    for(let i=0;i<count;i++,n+=3){
      const m=2**a.coord[n+2];
      let v=0;
      for(const [c,size] of [w,h].entries()){
        const x=a.coord[n+c]*size;
        sum+=axis(step,m,x)/count;
        const p=x/step+(1-m/step)/2,t=p-Math.floor(p);
        v+=step**2*t*(1-t)+m*m/4-(step===1 ? .25 : 0);
      }
      analytic+=v/count;
    }
    cost.push(sum/a.R**2);
    err=Math.max(err,Math.abs((sum-analytic)/a.R**2-ref.radii[j]**2));
    const val=b.weights[3*j];
    assert.ok(val>=0&&b.weights[3*j+1]===val&&b.weights[3*j+2]===val);
    out.push(val*count);
  }
  const q=P.ringOf(f),goal=2*(P.innerOf(fmt)/P.tirOf(fmt))**2*(P.HALO.outer**2-q)/(1-q);
  const dot=v=>v.reduce((s,t,i)=>s+t*cost[i],0);
  const beta=Math.log((out[0]*prior[1])/(out[1]*prior[0]))/(cost[1]-cost[0]);
  const slack=Math.abs(dot(out)-Math.max(Math.min(...cost),Math.min(goal,dot(prior))));
  const tv=prior.reduce((s,t,i)=>s+Math.abs(out[i]-t),0)/2;
  const energy=Math.abs(out.reduce((a,b)=>a+b,0)-1);
  row([stock,fmt.mm,dot(prior),goal,dot(out),slack,err,beta,tv,prior.at(-1),out.at(-1),energy]);
  flags(off);
  assert.deepEqual(P.haloOf(f,fmt,w,h).weights,a.weights);
  return [err,slack,energy];
}
function measure(){
  assert.ok(all.includes('soporte'),'Aplicar la propuesta de F10-n en el árbol de prueba');
  const errors=[];
  row(['película','mm','A1','cota','A2','error','fase','β','VT','cola1','cola2','energía']);
  for(const stock of keys)if(P.STOCKS[stock].kind!=='mono')for(const fmt of P.FORMATS)errors.push(verify(stock,fmt));
  const max=errors[0].map((_,i)=>Math.max(...errors.map(v=>v[i])));
  row(['máximo',errors.length,...max]);
  assert.ok(max[0]<5e-5&&max[1]<5e-5&&max[2]<1e-6);
  flags(all);
  projection('CINE500T',kernel);
  const t=report(kernel,['CINE500T','RETRATO400'],all);
  const [a,b]=t;
  const diff=x=>x.p[1]-x.p[0];
  assert.ok(diff(a)>.25&&a.p[1]>a.p[2]&&diff(a)>diff(b)+.15);
  assert.ok(a.near[0]>.045&&a.near[0]>1.6*a.near[1]&&a.near[0]>2.5*a.near[2]);
  assert.ok(a.far[0]<.03&&b.near[0]<a.near[0]*.5);
}
async function bound(open){
  const ref=await open(base),app=await open('40f93df');
  const stock='CINE500T',ids=[549],p={stock,colors,points:ids,names:off};
  const before=await ref.evaluate(replay,{...p,names:[]});
  const active=await app.evaluate(replay,p);
  const cases={};
  for(const step of [4,1]){
    for(const name of ['capas','comun']){
      const k=area(model(stock,name),16,8,step);
      await app.evaluate(inject,{...k,ids,w,h,margin:48});
      try{cases[name]=await app.evaluate(replay,p)}finally{await app.evaluate(()=>resetArea83())}
    }
    for(const target of ['rgb','raw']){
      const angle=x=>hue(lab(x[target][0].map(read)));
      const a=angle(cases.capas),b=angle(cases.comun);
      const mid=(a+((b-a+540)%360-180)/2+360)%360;
      row(['piel',target,step,angle(before),angle(active),a,b,turn(a,b),mid,turn(mid,a),turn(mid,b),turn(a,angle(before))-3]);
      assert.ok(Math.abs(turn(mid,a)-turn(mid,b))<1e-10);
    }
  }
  assert.deepEqual(active.rgb,(await app.evaluate(replay,p)).rgb);
}
if(require.main===module){
  if(process.argv.includes('--gpu'))run(bound);
  else measure();
}
module.exports={measure,bound,axis,verify};
