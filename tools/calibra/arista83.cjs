'use strict';
// Escalón de film.cjs y transferencia en una rejilla con dos fases.
const {P,encode,flags,mean,f16,row}=require('./banco83.cjs');
const {stages}=require('./plano83.cjs');
const {camera}=require('./color83.cjs');
const {names,transfer,system}=require('./mtf83.cjs');
const cos=Math.cos,sin=Math.sin,pi=Math.PI;
function tone(d,f,N=1280) {
  // Seno complejo periódico. La proyección sobre la imagen de frecuencia
  // f−1/m aísla la réplica incluso si el seno real y ella se superponen.
  const {m,sigma,mix}=d,q=N/m;
  const wt=Array.from({length:15},(_,i)=>i===7?1:Math.exp(-.5*((i-7)/sigma)**2));
  const a=wt.reduce((s,t)=>s+t);
  const wave=fn=>{
    const input=Array.from({length:N},(_,i)=>fn(2*pi*f*i));
    const pre=d.pre?input.map((z,i)=>.25*(input[(i+N-1)%N]+2*z+input[(i+1)%N])):input;
    const first=Array.from({length:q},(_,i)=>mean(pre.slice(i*m,(i+1)*m)));
    const blur=first.map((_,i)=>wt.reduce((v,w,j)=>v+w*first[(i+j-7+q)%q],0)/a);
    return input.map((v,i)=>{
      const p=(i+.5)/m-.5,j=Math.floor(p),u=p-j;
      return v*(1-mix)+mix*((1-u)*blur[(j+q)%q]+u*blur[(j+1)%q]);
    });
  };
  const c=wave(cos),s=wave(sin);
  const coeff=g=>{
    let x=0,y=0;
    for(let i=0;i<N;i++){
      const a=2*pi*g*i;
      x+=c[i]*cos(a)+s[i]*sin(a);y+=-c[i]*sin(a)+s[i]*cos(a);
    }
    return {re:x/N,im:y/N,amp:Math.hypot(x,y)/N};
  };
  const v=coeff(f),replica=coeff(f-1/m).amp;
  return {transfer:v.re,error:Math.hypot(v.re-transfer(d,f),v.im),replica};
}
function paperLine(input,upp,scan=false) {
  const w=input.length,d=.00055*w;
  if(!scan&&.566*d<P.SCATTER_MIN)return input;
  const ref=input.map(v=>f16(Math.sqrt(v))),sk=P.scanKernel(upp);
  const at=x=>{
    const k=P.clamp(x,0,w-1),i=Math.floor(k);
    return ref[i]+(k-i)*(ref[Math.min(i+1,w-1)]-ref[i]);
  };
  return ref.map((v,x)=>{
    const pair=d=>at(x-d)+at(x+d);
    if(scan)return P.clamp(v+sk.b*(pair(sk.h)-2*v)-sk.a*(pair(sk.k)-2*v),0,1)**2;
    return v*(.58*v+.11*pair(d)+.10*pair(.7071*d));
  });
}
function edge(cam,w=2560,phase=0,ix=P.F35,scan=false) {
  const h=64,x0=w/2+phase,p=Buffer.alloc(3*w*h);
  const c=v=>Math.round(255*v**(1/2.2));
  for(let j=0;j<h;j++)p.fill(c(.06),3*j*w,3*(j*w+x0)).fill(c(.4),3*(j*w+x0),3*w*(j+1));
  const {negative}=stages(p,w,h,cam,ix),line=[];
  for(let x=0;x<w;x++) {
    const i=3*(32*w+x);
    line.push(cam.positive(Array.from(negative.a.subarray(i,i+3)))[1]);
  }
  const y=cam.film.stock.kind==='negative'?paperLine(line,P.FORMATS[ix].mm*1000/w,scan):line;
  return y.map(v=>255*encode(v));
}
function boxResample(v,n) {
  const r=v.length/n;
  return Array.from({length:n},(_,j)=>{
    let s=0;
    for(let i=Math.floor(j*r);i<(j+1)*r;i++)s+=v[i]*(Math.min(i+1,(j+1)*r)-Math.max(i,j*r));
    return s/r;
  });
}
function measure(y,phase=0) {
  const w=y.length,x=w/2+phase,p=Math.max(3,Math.round(w/850)),m=Math.round(w/20),z=Math.round(w/5);
  const a=y[x-z],b=y[x+z];
  return [a,y[x-p],y[x+p],y[x+m],b,a-Math.min(...y),Math.max(...y)-b];
}
// Con redondeo a float32 después de cada operación. La fusión de
// operaciones del controlador puede mover el último código.
function hash(x,y) {
  const f=Math.fround,fract=v=>v-Math.floor(v);
  const q=[x,y,x].map((a,i)=>fract(f(f(a)*f([.1031,.103,.0973][i]))));
  const d=q.reduce((s,t,i)=>f(s+f(t*f(q[(i+1)%3]+f(33.33)))),0);
  return fract(f(f(f(q[0]+d)+f(q[1]+d))*f(q[2]+d)));
}
function dither(y,seed=7.31) {
  const f=Math.fround,v=f(31.5+f(seed)),k=f(19.7);
  return y.map((z,i)=>{
    const u=f(.5+i+f(seed));
    return P.clamp(Math.round(z+hash(u,v)+hash(v+k,u+k)-1),0,255);
  });
}
function difference(a,b,phase=0,r=15) {
  const err=Array.from({length:2*r},(_,i)=>Math.abs(a[i+a.length/2-r]-b[i+b.length/2-r+phase]));
  return [Math.max(...err),Math.sqrt(mean(err.map(x=>x*x)))];
}
function report(both,scan,extra=false) {
  row(['stock','modo','W','oscuroLejos','oscuroCerca','claroCerca','claroMedio','claroLejos','max−','max+','faseMax','faseRMS','S(.25)','replica','error','fotoVisorMax','fotoVisorRMS','8b−far','8b−near','8b+near','8b+mid','8b+far']);
  for(const key of extra?['RETRATO400','VIVA50','CINE500T','CALIDO200','AMBAR160','CALLE400','CINE250D']:['RETRATO400','VIVA50']) {
    const on=scan&&P.STOCKS[key].kind==='negative';
    const list=on?[...names,'escaner']:names;
    const cam=camera(key,list,true,{escaner:on});
    for(const mode of both?['actual','nuevo']:['actual']) {
      flags(mode==='nuevo'?[...list,'dir']:list);
      let hi;
      for(const w of [2560,1024]){
        const sys=system(cam,P.F35,w,mode),sinus=tone(sys.d,.25);
        const x=edge(cam,w,0,P.F35,on),y=edge(cam,w,1,P.F35,on);
        if(w===2560)hi=boxResample(x,1024);
        row([key,mode,w,...measure(x),...difference(x,y,1),sinus.transfer,sinus.replica,sinus.error,...(w===1024?difference(x,hi):['','']),...measure(dither(x)).slice(0,5)]);
      }
    }
  }
  flags([]);
}
if(require.main===module)report(process.argv.includes('--dir'),process.argv.includes('--escaner'),process.argv.includes('--todos'));
module.exports={tone,edge,paperLine,boxResample,measure,difference,dither};
