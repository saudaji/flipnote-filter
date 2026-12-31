'use strict';
// Pieles fijas y luminosidad variable, con y sin recorte del rojo.
// Un barrido por píxel uniforme, otro en carta de parches por la gráfica.
const {P,flags,gray,encode,read,luma,lab,turn,hue,chroma,de00,median,muestras,piel,rampas,row,base}=require('./banco83.cjs');
const {camera}=require('./color83.cjs');
const {run}=require('./grafica83.cjs');
const cams=[[224,166,136],...piel,[221,181,163],[232,197,174],[201,152,110],[76,53,41]];
const intensities=Array.from({length:64},(_,i)=>.35+i*1.25/63);
const face=c=>intensities.map(k=>c.map(v=>Math.round(Math.min(255,255*(v/c[0])*k**(1/2.2)))));
const sets={gris:rampas[0],cielo:rampas[1].map(c=>c.map(Math.round)),parches:muestras,piel,rostros:cams,
  luces:face(cams[0]),gradacion:cams.slice(1).flatMap(face)};
const colors=Object.values(sets).flat();
const all=Object.keys(P.F83);
function split(v) {
  let t=0;
  return Object.fromEntries(Object.entries(sets).map(([k,c])=>[k,v.slice(t,t+=c.length)]));
}
function oklab([r,g,b]){
  const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b),m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b),s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
  return [100*(.2104542553*l+.793617785*m-.0040720468*s),100*(1.9779984951*l-2.428592205*m+.4505937099*s),100*(.0259040371*l+.7827717662*m-.808675766*s)];
}
function cpu(key,names,lut,opts={},mode='normal') {
  const cam=camera(key,names,lut,opts);
  return from(cam,opts,mode);
}
function from(cam,opts={},mode='normal') {
  const cv=cam.film.curves,r=cv.map(b=>b.range);
  const at=(x,c)=>(cv[c].D(x)-cv[c].dmin)/r[c];
  const ev=opts.ev||0;
  return split(colors.map(c=>{
    if(mode==='normal')return cam.pixel(c);
    const a=P.developCode(cam.film,null,c.map(t=>t/255),ev,opts.luces);
    if(mode==='sinMatiz')return cam.print(a.n).map(v=>P.clamp(v,0,1));
    if(mode==='soloCubo')return cam.positive(a.n,true,a.H).map(v=>P.clamp(v,0,1));
    if(mode==='sinDIR'){
      const x=a.H.map(v=>Math.log10(v));
      return cam.positive(x.map(at),false,a.H).map(v=>P.clamp(v,0,1));
    }
    throw Error(mode);
  }));
}
function send({key,opts,colors,names,patch,cols,inside}) {
  const {read,canvas,set}=B83;
  set(names);
  const w=cols*patch,h=patch*Math.ceil(colors.length/cols),p=canvas(w,h),ctx=p.getContext('2d');
  colors.forEach((c,i)=>{
    ctx.fillStyle='rgb('+c.join(',')+')';
    ctx.fillRect(i%cols*patch,Math.floor(i/cols)*patch,patch,patch);
  });
  const data=read(p,{stock:key,...opts}).data,z=(patch-inside)/2;
  return colors.map((_,i)=>{
    const s=[0,0,0];
    for(let j=z;j<z+inside;j++)for(let k=z;k<z+inside;k++){
      const o=4*((j+Math.floor(i/cols)*patch)*w+k+i%cols*patch);
      for(let c=0;c<3;c++)s[c]+=data[o+c];
    }
    return s.map(v=>v/(inside*inside*255));
  });
}
async function gpu(page,key,names,opts={},patch=48,cols=24,inside=16) {
  const vec=await page.evaluate(send,{key,opts,colors,names,patch,cols,inside});
  return split(vec.map(c=>c.map(read)));
}
const largest=(items,fn)=>items.reduce((p,t)=>!p||fn(t)>fn(p)?t:p,null);
function stats(a,b,output=false) {
  const table={};
  for(const [k,v] of Object.entries(a)) {
    table[k]=v.map((a,i)=>{
      const x=lab(a),y=lab(b[k][i]),code=sets[k][i],dh=turn(hue(x),hue(y)),ok=turn(hue(oklab(a)),hue(oklab(b[k][i])));
      const dc=Math.hypot(y[1]-x[1],y[2]-x[2]),dc0=chroma(x),dc1=chroma(y),de=de00(x,y);
      if(output)row([k,i,code.join('/'),...x,...y,dc0,dc1,dc,dh,ok,de,...a.map(c=>255*encode(c)),...b[k][i].map(c=>255*encode(c))]);
      return {x,y,i,code,dh,ok,dc,dc0,dc1,de};
    });
  }
  const g=table.gris,w=g[118],s=table.piel;
  const gray=largest(g,p=>p.dc),neutral=largest(g.filter(p=>p.dc0<=.5),p=>p.dc1);
  const worst=v=>largest(v,p=>p.dh);
  const face=worst(table.rostros),bright=worst(table.luces),wide=worst(table.gradacion);
  const OK=v=>largest(v,p=>p.ok).ok;
  const d=v=>[v.dh,v.code.join('/'),v.dc0,v.dc1];
  return [w.y[0]-w.x[0],w.dc0,w.dc1,w.dc,gray.dc,gray.i,neutral?.dc1,neutral?.i,g[255].dc1,median(table.parches.map(t=>t.de)),
    ...s.map(v=>v.dh),...d(face),...d(bright),...d(wide),OK(s),OK(table.rostros),OK(table.luces),OK(table.gradacion)];
}
const header=['stock','lector','llaves','ΔL118','C0','C1','Δab118','maxΔab','enGris','CsiGris','enGris','C255','mediana00','piel0','piel1','piel2',
  'max8','codigo','C0','C1','max64','codigo','C0','C1','max448','codigo','C0','C1','OK3','OK8','OK64','OK448'];
const options=(single='curvas')=>({sola:[single],todo:all});
async function main() {
  const args=process.argv.slice(2),get=(k,d)=>args.find(x=>x.startsWith('--'+k+'='))?.split('=')[1]||d;
  const suite=options(get('llave','curvas'));
  if(args.includes('--detalle')){
    suite.hombro=['hombro'];suite.CH=['curvas','hombro'];suite.entrada=['entrada'];
    suite.sinObjetivo=all.filter(k=>k!=='objetivo');suite.sinFoco=all.filter(k=>k!=='foco');
  }
  if(args.includes('--partes'))for(const k of ['halo','objetivo','dir','foco','curvas','entrada']) {
    suite[k]=[k];suite['sin-'+k]=all.filter(x=>x!==k);
  }
  const val=get('valores'),ref=get('ref',base),out=(key,kind,mode,A,B)=>{
    const v=stats(A,B,val===mode);
    if(!val)row([key,kind,mode,...v]);
  };
  if(!val)row(header);
  const stocks=get('stocks','VIVA50').split(','),opts={ev:+get('ev',0),push:+get('push',0)};
  if(args.includes('--escaner'))opts.escaner=true;
  if(args.includes('--visor'))opts.live=true;
  if(get('luces'))opts.luces=+get('luces');
  if(!args.includes('--solo-gpu'))for(const key of stocks)for(const lut of [false,true]){
    const modes=args.includes('--ablar')?['normal','sinMatiz',...(lut?['soloCubo']:[])]:['normal'];
    const baseline=camera(key,[],lut,opts);
    const old=modes.map(mode=>from(baseline,opts,mode));
    for(const [label,names] of Object.entries(suite)){
      const now=camera(key,names,lut,opts);
      for(let i=0;i<modes.length;i++)out(key,(lut?'lut':'continua')+'-'+modes[i],label,old[i],from(now,opts,modes[i]));
    }
  }
  flags([]);
  if(!args.includes('--cpu'))await run(async open=>{
    const a=await open(ref),b=await open(get('candidato','actual'));
    for(const key of stocks){
      const args3=[+get('lado',48),+get('columnas',24),+get('interior',16)];
      const original=await gpu(a,key,[],opts,...args3);
      for(const [label,names] of Object.entries(suite)){
        const options=opts.escaner?{...opts,paper:P.SCAN}:opts;
        out(key,'Metal',label,original,await gpu(b,key,names,options,...args3));
      }
    }
  });
}
if(require.main===module)main();
module.exports={all,cams,sets,colors,split,oklab,cpu,from,gpu,send,stats,header,largest};
