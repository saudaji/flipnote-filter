'use strict';
const {P,keys,flags,gray,lab,turn,hue,chroma,mean,piel,row}=require('./banco83.cjs');
const {camera}=require('./color83.cjs');
const {names,discrete,layerRadius}=require('./mtf83.cjs');
const stocks=keys.filter(k=>P.STOCKS[k].kind!=='mono');
const field=(x,y,w,h)=>((w*(x*2-1))**2+(h*(y*2-1))**2)/(w*w+h*h);
function falloff(r2,k=.38) {
  const t=k*r2;
  return (1+2*t)/(1+t)**2;
}
function point(cam,c,V) {
  const f=cam.film,H=P.developCode(f,null,c.map(x=>x/255)).H.map(v=>v*V);
  const x=H.map(t=>Math.log10(Math.max(t,1e-6))),D=(z,i)=>f.curves[i].D(z)-f.curves[i].dmin;
  const xe=x.map((z,i)=>z-f.stock.dir[i].reduce((s,b,j)=>s+b*(D(x[j],j)-D(z,j)),0));
  return lab(cam.positive(xe.map((z,i)=>D(z,i)/f.curves[i].range)));
}
function geometry(cam,k=.38,ar=.75) {
  const center=point(cam,gray(118),1),skin=piel.map(c=>point(cam,c,1));
  const grid=Array.from({length:32*24},(_,i)=>falloff(field((i%32+.5)/32,((i>>5)+.5)/24,1,ar),k));
  const corner=falloff(1,k),edge=point(cam,gray(118),corner);
  const mid=grid.map(v=>point(cam,gray(118),v));
  return [center[0],chroma(center),mean(mid.map(a=>a[0]))-center[0],mean(mid.map(chroma)),edge[0]-center[0],chroma(edge),
    ...skin.map((a,i)=>turn(hue(a),hue(point(cam,piel[i],corner))))];
}
function original(cam,ix=3) {
  const fmt=P.FORMATS[ix],w=fmt.mm*1000;
  const threshold=Math.ceil(.38*w/Math.max(...[0,1,2].map(c=>Math.hypot(P.LENS[ix],layerRadius(cam.film,fmt,c)))));
  const mtf=(n,c,f)=>{const s=P.spreadOf(cam.film,ix,w/n);return s?discrete(s[c],f):1};
  return [threshold,...[.25,.5].flatMap(f=>[0,1,2].map(c=>mtf(threshold,c,f)-mtf(threshold-1,c,f)))];
}
function report(k,ar) {
  row(['t','esquina EV','Δµx','Δµy',k,Math.log2(falloff(1,k)),.00018*2560,.00018*2560*ar]);
  row(['stock','Wsalto','dR.25','dG.25','dB.25','dR.5','dG.5','dB.5','Lcen','Ccen','dLmedio','Cmedio','dLesq','Cesq','h1','h2','h3']);
  for(const key of stocks){
    const cam=camera(key,names);
    if(!cam.film.mono)row([key,...original(cam),...geometry(cam,k,ar)]);
  }
  flags([]);
}
if(require.main===module)report(+(process.argv[2]||.38),+(process.argv[3]||.75));
module.exports={stocks,field,falloff,point,geometry,original};
