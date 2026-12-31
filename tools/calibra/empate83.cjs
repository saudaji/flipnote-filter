'use strict';
// Transporte del pie anterior a la Y de la copia nueva, en tres lecturas.
// El operador actúa solo en la referencia de color; el negativo queda intacto.
const {P,row,flags,read,encode,f16,luma,lab,gray,chroma,turn,hue}=require('./banco83.cjs');
const {camera,printer}=require('./color83.cjs');
const {color}=require('./registro83.cjs');
const {stats,split,colors}=require('./cartas83.cjs');
const faces=require('./tonos83.cjs');
function estimate(cam,reference,names,ev=0) {
  const f=cam.film, gain=2**(ev-f.push)/.18, K=P.cameraGain(), C=f.curves;
  const white=f.E.map(row=>gain*row.reduce((a,b)=>a+b));
  const log=v=>Math.log10(Math.max(1e-6,v));
  const shift=f.shiftAt(ev);
  const link=cam.table.coord?printer({...cam.table,data:cam.table.coord,half:true},true):null;
  const dir=x=>{
    const n=x.map((v,i)=>f16(cam.at(v,i)));
    return x.map((v,i)=>v-f.stock.dir[i].reduce((s,b,j)=>s+b*(n[j]-cam.at(v,j))*C[j].range,0));
  };
  const ref=link?p=>reference.print(link(p).slice(0,3)):reference.print;
  const smooth=(a,b,t)=>{const x=P.clamp((t-a)/(b-a),0,1);return x*x*(3-2*x)};
  return (c,recalc=false)=>{
    const n=P.developCode(f,null,c.map(v=>v/255),ev);
    const H=n.H.map(f16),x=H.map(log),xe=dir(x),d=xe.map(cam.at),nu=d.map((v,i)=>P.clamp(v-shift[i],0,1));
    const p=cam.positive(d),l=H.map((v,i)=>v/(K*white[i]));
    const raw=ref(nu);
    const over=cam.lu?Math.max(...nu)-cam.lu.knee:0;
    const weight=names.includes('entrada')?1-smooth(.09,.18,Math.max(...l)):0;
    const z=l.map((v,i)=>log(white[i]*encode(v)**2.2));
    const a=(recalc?dir(z):xe.map((v,i)=>v+(z[i]-x[i]))).map(cam.at);
    const newN=a.map((v,i)=>P.clamp((d[i]+(v-d[i])*weight)-shift[i],0,1));
    const prior=weight?ref(newN):raw;
    const t=prior.map(v=>255*encode(v)),mean=t.reduce((a,b)=>a+b)/3;
    const U=t.reduce((u,v)=>u+(v-mean)**2,0),w=U/(U+1/6);
    const y=luma(prior);
    const q=prior.map(v=>y+w*(v-y));
    const scope=link?1-smooth(.018,.072,luma(p)):weight;
    const moved=style=>{
      if(!scope)return p;
      const s=style==='exact'?prior:q;
      const z=color(s,p,style==='exact'?'lab':style);
      const g=link?scope:Math.min(1,2*scope);
      return p.map((v,i)=>v+g*(z[i]-v));
    };
    return {p,moved,prior,newN,over};
  };
}
function report(key,ev=0,push=0) {
  const chart=faces.colors.concat(colors),opts={ev,push};
  const ref=camera(key,['tablas'],true,opts),input=chart.map(ref.pixel),count=faces.colors.length;
  const base=split(input.slice(count));
  for(const curves of P.hasWedge(key,ref.film.stock)?[false,true]:[false]){
    const memo=curves?null:ref;
    for(const entry of curves?[false,true]:[true]){
      const names=['tablas',...(entry?['entrada']:[]),...(curves?['curvas']:[])];
      const cam=camera(key,names,true,opts,memo);
      const instrument=estimate(cam,ref,names,ev);
      for(const recalc of entry?[false,true]:[false]){
        const rows=chart.map(c=>instrument(c,recalc));
        for(const style of recalc?['lab']:['previo','rgb','exact','lab','scale']){
          const v=rows.map(t=>style==='previo'?t.p:t.moved(style));
          const data=faces.stats(faces.analyze(input.slice(0,count),v.slice(0,count)));
          const s=stats(base,split(v.slice(count)));
          row([key,ev,push,names.slice(1).join('+'),recalc,style,...data.slice(1).map(x=>x[2]),s[6],s[7],s[4],s[9],s[13],s[17]]);
        }
      }
    }
  }
}
if(require.main===module) {
  row(['stock','ev','push','flags','dir','espacio','r0','r16','r24','r45','r81','r116','r201','CsiGris','enGris','maxΔab','mediana00','max8','max64']);
  for(const key of process.argv.length>2?process.argv.slice(2):['CRUZADO100','OCASO400','RETRATO400','CINE500T','CALIDO200','CINE250D','CALLE400'])report(key);
  flags([]);
}
module.exports={estimate,report};
