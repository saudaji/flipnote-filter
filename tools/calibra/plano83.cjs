'use strict';
// Intérprete espacial de patrones, por etapas, para reproducir en Node
// lecturas en luz y separar errores antes de la compilación GLSL.
const {P,f16,flags,encode}=require('./banco83.cjs');
const {camera}=require('./color83.cjs');
const {kernel}=require('./rayos83.cjs');
const {W,H,scene,save}=require('./lamina83.cjs');
const plan=(w,h)=>({w,h,a:new Float32Array(3*w*h)});
function draw(out,fn,half=true) {
  const {w,h,a}=out;
  for(let j=0,o=0;j<h;j++)for(let i=0;i<w;i++,o+=3) {
    const v=fn((i+.5)/w,(j+.5)/h,o);
    for(let c=0;c<3;c++)a[o+c]=half?f16(v[c]):v[c];
  }
  return out;
}
function sample(p,x,y,c) {
  const {a,w,h}=p;
  const u=P.clamp(x*w-.5,0,w-1),v=P.clamp(y*h-.5,0,h-1);
  const i=Math.floor(u),j=Math.floor(v),dx=u-i,dy=v-j;
  const o=3*(j*w+i)+c,l=i===w-1?o:o+3,z=j===h-1?0:3*w;
  return (1-dy)*(a[o]+dx*(a[l]-a[o]))+dy*(a[o+z]+dx*(a[l+z]-a[o+z]));
}
const rgb=(p,x,y)=>[sample(p,x,y,0),sample(p,x,y,1),sample(p,x,y,2)];
function mip(p,lod) {
  let t=p;
  for(let j=0;j<lod&&(t.w>1||t.h>1);j++) {
    if(!t.next)t.next=draw(plan(Math.max(1,t.w>>1),Math.max(1,t.h>>1)),(u,v)=>rgb(t,u,v));
    t=t.next;
  }
  return t;
}
function blur(p,w,h,s,dx,dy) {
  const sig=Array.isArray(s)?s:[s,s,s].map(x=>Math.max(.35,x));
  const wt=sig.map(x=>{
    const a=Array.from({length:15},(_,i)=>Math.exp(-.5*((i-7)/x)**2)),sum=a.reduce((p,v)=>p+v,0);
    return a.map(v=>v/sum);
  });
  return draw(plan(w,h),(u,v)=>{
    const z=[0,0,0];
    for(let k=-7;k<=7;k++)for(let c=0;c<3;c++)
      z[c]+=wt[c][k+7]*sample(p,u+dx*k,v+dy*k,c);
    return z;
  });
}
function blur2(p,w,h,s,gap=1) {
  return blur(blur(p,w,h,s,gap/w,0),w,h,s,0,gap/h);
}
const mirror=x=>1-Math.abs(1-(x-2*Math.floor(.5*x)));
function reflect(p,config,half=true,clamp=false) {
  const {h,taps}=config,bands=taps.map(t=>({...t,im:mip(p,Math.log2(t.mip))}));
  return draw(plan(Math.max(1,Math.floor(p.w/h)),Math.max(1,Math.floor(p.h/h))),(u,v)=>{
    const s=[0,0,0];
    for(const b of bands) {
      const x=u+b.x/p.w,y=v+b.y/p.h;
      const X=clamp?x:mirror(x),Y=clamp?y:mirror(y);
      for(let c=0;c<3;c++)s[c]+=b.w[c]*sample(b.im,X,Y,c);
    }
    return s;
  },half);
}
function old(p,f,fmt) {
  const {w,h}=p,u=fmt.mm*1000/Math.max(w,h),ring=P.ringOf(f);
  const sigma=ring?P.innerOf(fmt)/u:.6*f.stock.halation.radius/u;
  const level=P.clamp(Math.round(Math.log2(Math.max(1,sigma/2.4))),0,6),m=1<<level;
  const W=Math.max(2,Math.ceil(w/m)),H=Math.max(2,Math.ceil(h/m)),s=sigma/m;
  const a=blur2(mip(p,level),W,H,s);
  const more=(ring?Math.sqrt(P.HALO.outer**2-1):3.2)*s,gap=Math.max(1,more/3);
  const b=blur2(a,W,H,ring?more/gap:3,gap);
  return (u,v,c)=>{
    const x=sample(a,u,v,c),y=sample(b,u,v,c);
    return ring?Math.max(0,(y-ring*x)/(1-ring)):.7*x+.3*y;
  };
}
function stages(input,w,h,cam,fmtIndex=P.F35) {
  const f=cam.film,fmt=P.FORMATS[fmtIndex],upp=fmt.mm*1000/Math.max(w,h),cache=new Map();
  const src=draw(plan(w,h),(u,v,i)=>{
    const a=input.readUIntBE(i,3);
    if(!cache.has(a)) {
      const c=[input[i]/255,input[i+1]/255,input[i+2]/255];
      cache.set(a,P.developCode(f,null,c).H.map(t=>t<=1e-6?0:t));
    }
    return cache.get(a);
  });
  const sig=fmt.small?P.SCATTER_LAYER.map((v,c)=>Math.max(.3,(f.stock.sigmaCapas?.[c]??(f.stock.scatter||P.SCATTER[f.stock.kind])*(f.mono?1:v))/upp)):P.spreadOf(f,fmtIndex,upp);
  const H=sig?blur2(src,w,h,sig):src;
  const cfg=kernel(fmt,f,w,h),base=P.F83.halo&&!f.mono?reflect(H,cfg):null;
  const a=base?(u,v,c)=>sample(base,u,v,c):old(H,f,fmt);
  const read=(p,u,v)=>[0,1,2].map(c=>(1-cfg.k[c])*sample(p,u,v,c)+cfg.k[c]*a(u,v,c));
  const log=z=>Math.log10(Math.max(1e-6,z));
  const diff=P.F83.dir&&!f.mono?P.diffusionOf(f,upp):null;
  const hw=w>>1,hh=h>>1,dx=.75/w,dy=.75/h;
  const pre=diff?draw(plan(hw,hh),(u,v)=>[0,1,2].map(c=>.25*(sample(H,u+dx,v+dy,c)+sample(H,u-dx,v-dy,c)
    +sample(H,u+dx,v-dy,c)+sample(H,u-dx,v+dy,c))),false):mip(H,1);
  const first=draw(plan(hw,hh),(u,v)=>read(pre,u,v).map(log).map(cam.at));
  const smooth=({m,sigma})=>sigma?blur2(mip(first,Math.log2(m/2)),Math.max(2,Math.ceil(w/m)),Math.max(2,Math.ceil(h/m)),[sigma,sigma,sigma]):first;
  const spread=diff?smooth(diff[0]):blur2(first,hw,hh,f.stock.dirRadius/upp/2);
  const reach=(f.stock.edgeRadius||P.BATH[f.stock.kind]||95)/upp/2;
  const L=P.clamp(Math.round(Math.log2(Math.max(1,reach/2.4))),0,6),m=1<<L;
  const bath=!f.stock.edge?spread:diff?smooth(diff[1]):blur2(mip(first,L),Math.max(2,Math.ceil(hw/m)),Math.max(2,Math.ceil(hh/m)),reach/m);
  const range=f.curves.map(c=>c.range);
  const negative=draw(plan(w,h),(u,v)=>{
    const x=read(H,u,v).map(log),s=rgb(spread,u,v);
    const local=diff?x.map(cam.at):null;
    if(diff)for(let i=0;i<3;i++)s[i]=local[i]+(s[i]-local[i])*diff[0].mix;
    const b=(f.stock.edge||0)*s.reduce((t,p,c)=>{
      const z=sample(bath,u,v,c);
      return t+range[c]*((diff?local[c]+(z-local[c])*diff[1].mix:z)-p);
    },0)/3;
    return x.map((z,c)=>z-b-f.stock.dir[c].reduce((t,d,j)=>t+d*range[j]*(s[j]-cam.at(z,j)),0)).map(cam.at);
  },false);
  return {H,first,spread,bath,negative,base};
}
function render(input,w,h,key,names,fmtIndex=P.F35) {
  const cam=camera(key,names,true);
  const {negative}=stages(input,w,h,cam,fmtIndex);
  const out=Buffer.alloc(3*w*h);
  for(let i=0;i<out.length;i+=3){
    const a=cam.positive(Array.from(negative.a.subarray(i,i+3)));
    for(let c=0;c<3;c++)out[i+c]=Math.round(255*encode(a[c]));
  }
  flags([]);
  return out;
}
if(require.main===module) {
  const [id,key,...names]=process.argv.slice(2),p=scene();
  const old=render(p,W,H,key,names.slice(0,-1)),now=render(p,W,H,key,names);
  save(id,old,now);
}
module.exports={plan,draw,sample,rgb,mip,blur,blur2,mirror,reflect,old,stages,render};
