'use strict';
const {P,keys,row,read,gray,turn,encode,f16,flags,rampas,lab,de00}=require('./banco83.cjs');
const {camera}=require('./color83.cjs');
const {positive,disc}=require('./focos83.cjs');
const {kernel}=require('./rayos83.cjs');
const {main}=require('./retorno83.cjs');
const {measure}=require('./rampas83.cjs');
const skin0=[224,166,136].map(x=>(x/255)**2.2);
const ks=Array.from({length:64},(_,i)=>.35+i*1.25/63);
const srgb=v=>Math.round(255*P.clamp(v,0,1)**(1/2.2));
const skin=ks.map(k=>skin0.map(v=>srgb(k*v/skin0[0])));
const oklab=([r,g,b])=>{
  const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b),m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b),s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
  return [.2104542553*l+.793617785*m-.0040720468*s,1.9779984951*l-2.428592205*m+.4505937099*s,.0259040371*l+.7827717662*m-.808675766*s];
};
const h=c=>Math.atan2(c[2],c[1])*180/Math.PI;
const step=r=>Math.max(...r.slice(1).map((v,i)=>Math.hypot(...v.map((x,c)=>x-r[i][c]))));
// Cuña de film.cjs. Lectura de tabla en luz, antes de imprimir a 8 bits.
function wedge(cam) {
  const n=rampas[0].slice(170).map(cam.pixel),s=skin.map(cam.pixel);
  const ref=ks.findIndex(v=>v>=.6),sc=s.map(oklab);
  const d=sc.map((v,i)=>h(v)-h(oklab(skin[i].map(x=>read(x/255)))));
  const drift=Math.max(...d.map((v,i)=>i>=ref&&ks[i]<=1.0001&&Math.hypot(sc[i][1],sc[i][2])>.02?turn(v,d[ref]):0));
  const codes=n.map(v=>255*encode(v[1]));
  return [new Set(codes.map(v=>Math.round(v))).size,step(n.map(oklab)),step(sc.slice(ref)),drift,
    Math.hypot(...sc[ks.findIndex(k=>k>=1.2)].slice(1)),codes[54],codes[85]];
}
// Ensayo del tramo de luces antes de llevarlo a la gráfica.
function candidate(cam,fraction=1/3,alpha=2/3) {
  const lu=cam.lu;
  function input(c) {
    const code=c.map(x=>x/255),a=P.developCode(cam.film,null,code,0,lu?.L??0);
    if(!lu||!alpha)return a.H;
    const s=1-(1-lu.k)*fraction;
    const light=code.map(P.codeLight),m=Math.max(...light),pure=1-Math.min(...code)/Math.max(1e-6,...code);
    const w=P.clamp((pure-.65)/.2,0,1),by=lu.look*(1-w*w*(3-2*w));
    const b=m+(.2126*light[0]+.7152*light[1]+.0722*light[2]-m)*by;
    if(b<=s)return a.H;
    const z=(b-s)/(1-s),t=b+alpha*z*z*(1-b)-lu.k;
    let output=lu.k+t/(1-t/lu.w);
    if(alpha<0) {
      const d=1-(s-lu.k)/lu.w,start=lu.k+(s-lu.k)/d;
      const dy=Math.log(8/start),m=(1-s)/(start*d*d),end=-alpha*dy;
      output=start*Math.exp(z*(m+z*(3*dy-2*m-end+z*(m+end-2*dy))));
    }
    const r=output/(b*a.lift);
    return a.H.map(v=>v*r);
  }
  return {...cam,input,pixel:c=>positive(cam,input(c).map(f16))};
}
function report(names,profiles,variants) {
  row(['stock','luces','fracción','α','niveles','paso','pasoPiel','desvío','croma1.2','n224','n255','∆²Ymax','saltoR','R224','R240','R250','R255','ΔEmax','cΔmax']);
  for(const key of profiles) {
    const a=camera(key,names,true),k=kernel(P.FORMATS[3],a.film,480),v=disc(k)[1];
    for(const luces of [0,.7,1])for(const opt of variantes(luces,variants)) {
      const mat=camera(key,names,true,{luces},a),cam=candidate(mat,...opt);
      const r=Array.from({length:256},(_,i)=>255*encode(positive(cam,cam.input(gray(i)).map((x,c)=>x*v[c]))[0]));
      const delta=Math.max(...r.slice(1).map((x,i)=>x-r[i]));
      const change=rampas[0].map(c=>de00(lab(mat.pixel(c)),lab(cam.pixel(c))));
      row([key,luces,...opt,...wedge(cam),measure(cam,rampas[0])[1],delta,...[224,240,250,255].map(i=>r[i]),Math.max(...change),change.indexOf(Math.max(...change))]);
    }
  }
  flags([]);
}
const variantes=(luces,variants)=>luces===0?[[0,0]]:variants;
if(require.main===module) {
  const names=process.argv.includes('--base')?['tablas']:['tablas','entrada','curvas','hombro','halo'];
  if(process.argv.includes('--motor'))names.push('foco');
  const profiles=process.argv.includes('--todos')?keys.slice(0,13):[...main,'OCASO400','VIVA50','REPORTAJE64'];
  const variants=process.argv.includes('--motor')?[[0,0]]:process.argv.includes('--log')?
    [[0,0],[1/3,2/3],[1/3,-1],[1/3,-.75],[.25,-1],[.25,-.75]]:[[0,0],[1/3,2/3]];
  report(names,profiles,variants);
}
module.exports={wedge,candidate,report};
