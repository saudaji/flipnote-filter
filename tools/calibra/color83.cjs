'use strict';
// Carta sin grano. --lut usa la textura 32³ y curvas a media precisión.
const {P,keys,flags,gray,lab,luma,read,encode,unhalf,f16,chroma,hue,turn,de00,cartas,piel,muestras,rampas,median,row} = require('./banco83.cjs');

function printer(t,raw=false) {
  const a = Float32Array.from(t.data,t.half ? unhalf : x=>x/255);
  const s=t.size, d=[0,4,4*s,4*(s+1),4*s*s,4*(s*s+1),4*(s*s+s),4*(s*s+s+1)];
  return n => {
    const u=n.map(v=>P.printAxis(P.clamp(v,0,1),t.grid83)*(s-1)), lo=u.map(v=>Math.min(s-2,Math.floor(v)));
    const [x,y,z]=u.map((v,i)=>v-lo[i]), off=4*(lo[0]+s*(lo[1]+s*lo[2]));
    const out=raw?[0,0,0,0]:[0,0,0];
    for (let i=0; i<8; i++) {
      const j=off+d[i], w=(i&1 ? x : 1-x)*(i&2 ? y : 1-y)*(i&4 ? z : 1-z);
      for (let c=0;c<out.length;c++) out[c]+=w*a[j+c];
    }
    return raw?out:out.map(read);
  };
}

function camera(key,names=[],lut=false,opts={},prepared=null) {
  flags(names);
  const film=prepared?.film||P.prepare(key,opts), lu=P.lucesOf(film,opts.luces);
  const table=prepared?.table||P.printTable(film,lut ? 32 : 2,opts.grade||1,opts.toner||0,{...opts,half:lut});
  const link=lut&&table.coord?printer({...table,half:true,data:table.coord},true):null;
  const reference=link?printer({...table,grid83:''}):null;
  const project=link?(n,strength)=>P.projectColor(link(n),reference,film.curve83.knee,strength):table.project;
  const print=prepared?.print||(lut ? project ? n=>project(n,0) : printer(table) : table.print);
  const shift=film.shiftAt(opts.ev||0), dir=film.stock.dir, range=film.curves.map(c=>c.range);
  const curve=prepared?.curve||(lut && Array.from(P.curveTable(film).density,table.grid83 ? v=>f16(Math.fround(P.packDensity(v))) : f16));
  function at(x,c) {
    const q=P.clamp((x-P.X0)/(P.X1-P.X0),0,1)*(P.XN-1), i=Math.min(P.XN-2,Math.floor(q)), j=4*i+c;
    const value=curve[j]+(curve[j+4]-curve[j])*(q-i);
    return table.grid83 ? P.unpackDensity(value) : value;
  }
  function positive(n,shifted=false,H=null) {
    const strength=H&&P.hueOf?P.hueOf(film,H,opts.ev||0,lu):lu?.hue||0;
    const p=shifted?n:n.map((v,c)=>P.clamp(v-shift[c],0,1));
    if(project)return project(p,strength);
    const rgb=print(p);
    if (strength>0) {
      const over=Math.max(...p)-lu.knee;
      if(over>0) return P.keepHue(rgb,print(p.map(v=>Math.max(0,v-over))),strength,P.F83.gama&&film.key!=='OCASO400');
    }
    return rgb;
  }
  const printRef=link?n=>reference(link(n).slice(0,3)):table.printRef||print;
  function proof(H,xe) {
    const rgb=positive(xe.map(at),false,H);
    return P.toeColor ? P.toeColor(film,H,xe,opts.ev||0,rgb,at,printRef,project) : rgb;
  }
  function pixel(code) {
    const a=P.developCode(film,lut?null:table,code.map(c=>c/255),opts.ev||0,opts.luces);
    if (!lut) return a.print.map(v=>P.clamp(v,0,1));
    const x=a.H.map(v=>Math.log10(Math.max(1e-6,f16(v))));
    const first=x.map((v,c)=>f16(at(v,c)));
    const xe=x.map((v,c)=>v-dir[c].reduce((s,b,j)=>s+b*(first[j]-at(v,j))*range[j],0));
    return proof(a.H.map(f16),xe);
  }
  return {film,table,lu,print,positive,proof,pixel,at,curve};
}
function compare(base,now) {
  const center=gray(118), a=lab(base(center)), b=lab(now(center));
  const diff=c=>de00(lab(base(c)),lab(now(c)));
  const h=piel.map(c=>turn(hue(lab(base(c))),hue(lab(now(c)))));
  const ramps=rampas.map(w=>{
    const yy=w.map(c=>luma(now(c).map(encode))*255);
    const step=yy.slice(1).map((v,i)=>v-yy[i]);
    return {min:Math.min(...step),neg:step.filter(v=>v<0).length, bend:Math.max(...step.slice(1).map((v,i)=>Math.abs(v-step[i]))),plateau:step.filter(v=>v===0).length};
  });
  return {dl:Math.abs(a[0]-b[0]),c0:chroma(a),c1:chroma(b),de:median(muestras.map(diff)),h,ramps,
    charts:Object.values(cartas).map(w=>median(w.map(diff))),max:Math.max(...muestras.map(diff))};
}
function survey(names,lut=false,opts={}) {
  const results={};
  row(['película','ΔL*','C*base','C*','mediana00','piel1°','piel2°','piel3°','minGris','negGris','curvGris','mesetaGris','minCielo','negCielo','curvCielo','mesetaCielo',...Object.keys(cartas),'max00']);
  for(const key of keys) {
    const base=camera(key,[],lut,opts), now=camera(key,names,lut,opts);
    const d=compare(c=>{flags([]);return base.pixel(c)},c=>{flags(names);return now.pixel(c)});
    row([key,d.dl,d.c0,d.c1,d.de,...d.h,...d.ramps.flatMap(Object.values),...d.charts,d.max]);
    results[key]=d;
  }
  flags([]);
  return results;
}
if (require.main===module) {
  const args=process.argv.slice(2);
  survey(args.filter(x=>!x.startsWith('--')),args.includes('--lut'),args.includes('--fabrica')?{calibracion:'fabrica'}:{});
}
module.exports={camera,printer,compare,survey};
