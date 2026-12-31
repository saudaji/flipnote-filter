'use strict';
// Coincidencia de color en el pie, sin alterar la entrada del negativo.
const {P,flags,gray,f16,row,encode,read,lab,base,luma,keys,turn,hue,chroma,source}=require('./banco83.cjs');
const {analyze,stats,colors}=require('./tonos83.cjs');
const {camera}=require('./color83.cjs');
const {runInThisContext}=require('node:vm');
const src=source('film');
const {mul3,inv3,XYZ2RGB}=runInThisContext('(()=>{'+src.slice(src.indexOf('    const XYZ2RGB = '),src.indexOf('    const mulM = '))+'return {mul3,inv3,XYZ2RGB};})()');
const xyz=inv3(XYZ2RGB);
const sat=v=>P.clamp(v,0,1);
const fy=v=>v>216/24389?Math.cbrt(v):v*841/108+4/29;
const inv=v=>v>6/29?v**3:(v-4/29)*108/841;
function color(source,target,mode='lab') {
  const [x,y,z]=mul3(xyz,source),Y=mul3(xyz,target)[1],t=fy(Y),b=fy(y);
  if(mode==='rgb')return source.map(v=>v*Y/Math.max(1e-9,y)).map(sat);
  if(mode==='ref')return source;
  const k=mode==='scale'?Math.min(1,(t-4/29)/Math.max(1e-8,b-4/29)):1;
  const v=mul3(XYZ2RGB,[inv(t+k*(fy(x/.95047)-b))*.95047,Y,inv(t+k*(fy(z/1.08883)-b))*1.08883]);
  const loose=v.map(x=>x<0?Y/(Y-x):x>1?(1-Y)/(x-Y):1);
  const w=Math.min(...loose);
  return v.map(x=>sat(Y+(x-Y)*w));
}
const norm=A=>Math.max(...A.map(a=>a.reduce((s,v)=>s+Math.abs(v),0)));
function instrument(cam,lut=false,opts={}) {
  const f=cam.film,E=f.E,M=inv3(E),ev=opts.ev||0;
  const gain=2**(ev-f.push)/.18,actual=gain*P.cameraGain();
  const g=x=>Math.log10(Math.max(1e-6,x));
  const at=(x,i)=>lut?cam.at(x,i):(f.curves[i].D(x)-f.curves[i].dmin)/f.curves[i].range;
  const first=t=>lut?f16(t):t;
  function dir(x) {
    const n=x.map((t,i)=>first(at(t,i)));
    return x.map((v,i)=>v-f.stock.dir[i].reduce((s,b,j)=>s+b*(n[j]-at(v,j))*f.curves[j].range,0));
  }
  const convert=x=>Math.max(1e-6,gain*encode(x/actual)**2.2);
  function probe(rgb) {
    const a=P.developCode(f,null,rgb.map(v=>v/255),ev,opts.luces);
    const H=a.H.map(first),x=H.map(g),xe=dir(x),n=xe.map(at);
    const target=cam.positive(n).map(sat);
    const calc=estimate=>{
      if(estimate==='canal')return cam.positive(xe.map(t=>g(convert(10**t))).map(at)).map(sat);
      const r=estimate==='capa'?H.map(convert):mul3(E,mul3(M,H).map(convert));
      const x0=r.map(g);
      const z=estimate==='ratio'?xe.map((v,i)=>v+x0[i]-x[i]):dir(x0);
      return cam.positive(z.map(at)).map(sat);
    };
    return {target,calc,n,x,H};
  }
  return {probe,cond:norm(E)*norm(M)};
}
function report(key,lut,methods=['canal','capa','ratio','completa']){
  const ref=camera(key,['tablas'],lut),baseRGB=colors.map(ref.pixel);
  const cam=camera(key,['tablas','entrada'],lut,{},ref),t=instrument(cam,lut);
  const projections=colors.map(t.probe);
  function show(method,mode,rgb){
    const results=stats(analyze(baseRGB,rgb));
    row([key,lut,t.cond,method,mode,...results.slice(1).map(q=>q[2]),results[0][9],results[0][11],results[0][13]]);
  }
  show('original','-',projections.map(p=>p.target));
  for(const how of methods) {
    const image=projections.map(p=>p.calc(how));
    for(const style of ['rgb','lab'])show(how,style,image.map((s,i)=>color(s,projections[i].target,style)));
  }
}
if(require.main===module){
  const args=process.argv.slice(2),stocks=args.length?args:['CRUZADO100','OCASO400','CINE500T','RETRATO400'];
  row(['stock','tabla','cond','cálculo','espacio','r0','r16','r24','r45','r81','r116','r201','CsiGris','Δab','mediana00']);
  for(const key of stocks)for(const lut of [false,true])report(key,lut);
  flags([]);
}
module.exports={color,norm,mul3,inv3,xyz,XYZ2RGB,instrument};
