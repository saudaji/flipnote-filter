'use strict';

// Controles analíticos adicionales. Filtros continuos, región interior y pequeña señal.
// No emulan las fases del muestreo ni la aritmética de la gráfica.
const { mide, fmt } = require('./banco78.cjs');
const { P } = require('./mide.cjs');
const { compara } = require('./compara.cjs');
function cruce(x,y,d) {
  for (let i=1;i<y.length;i++) {
    if ((d-y[i-1])*(d-y[i])<=0 && y[i]!==y[i-1])
      return x[i-1]+(d-y[i-1])*(x[i]-x[i-1])/(y[i]-y[i-1]);
  }
  return null;
}
if (process.argv[2]) {
  const doc=JSON.parse(require('node:fs').readFileSync(process.argv[2],'utf8'));
  for (const [id,rows] of Object.entries(compara(doc,'normal'))) {
    if (P.CALIBRACION[id]!=='v138') continue;
    for (const ch of 'RGBV') {
      const l=rows.filter(r=>r.magnitud.startsWith('curva.'+ch+'.D@'));
      if (!l.length) continue;
      const pos=r=>Number(r.magnitud.split('@')[1]);
      l.sort((a,b)=>pos(a)-pos(b));
      const x=l.map(pos),ref=l.map(r=>r.objetivo),our=l.map(r=>r.nuestro);
      const niveles=[Math.min(...ref)+.1,Math.max(...ref)-.1];
      const leer=y=>niveles.map(d=>cruce(x,y,d));
      const p=leer(ref), q=leer(our), label='A3 '+id+' '+ch+' ';
      const tramo=rows.find(r=>r.magnitud.startsWith('tramo.'+ch+'@'));
      console.log('#',label,'logH pie y hombro ficha, modelo, gamma ficha y modelo',
        [...p,...q,tramo?.objetivo,tramo?.nuestro].map(v=>v==null?'cens.':fmt(v)).join(' '));
      for (const j of [0,1]) if (q[j]!=null)
        mide(label+(j?'|Δhombro|':'|Δpie|'),.35,Math.abs(q[j]-p[j]),'≤');
      if (!q.includes(null)) mide(label+'|ΔEV|',1,Math.abs(q[1]-q[0]-p[1]+p[0])/Math.log10(2),'≤');
    }
  }
}

const film=P.prepare('RETRATO400'), stock=film.stock;
const q=P.HALO.outer;
for(const id of ['CINE500T','CALLE400']) {
  const w=P.ringOf(P.prepare(id)), fmt35=P.FORMATS[3], s=P.innerOf(fmt35);
  const r=s*Math.sqrt(2*Math.log(w*q**4)/(1-1/q**2));
  mide('A4 '+id+' razón cresta/crítico',id==='CALLE400' ? .78 : 1,r/P.tirOf(fmt35));
}
// Primera raíz a 1 ciclo por celda del núcleo interpolante continuo.
// Verificación por cuadratura, antes de alias.
const n=4096;
const integral = f=>Array.from({length:n},(_,i)=>{
  const t=(i+.5)/n;
  return 2*(1-t*t*(3-2*t))*Math.cos(2*Math.PI*t*f)/n;
}).reduce((a,b)=>a+b,0);
let lo=.9,hi=1.1;
for(let i=0;i<40;i++) {
  const mid=(lo+hi)/2;
  if(integral(mid)>0) lo=mid; else hi=mid;
}
const notch=m=>lo*.43*m/36;
mide('A5 razón muesca',2,notch(2560)/notch(1280));
console.log('# A5 muescas c/mm y residuo',fmt(notch(1280)),fmt(notch(2560)),fmt(integral(lo)));

const copy=P.printTable(film,2), delta=1e-5;
const y=rgb=>.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
const der=fn=>(fn(delta)-fn(-delta))/(2*delta);
const g=film.curves.map(cv=>der(cv.D));
const j=film.curves.map((cv,c)=>der(t=>y(copy.print(copy.grayN.map((v,k)=>v+(k===c?t/cv.range:0))))));
const sum=a=>a.reduce((s,v)=>s+v,0);
const dc=sum(g.map((v,i)=>v*j[i]));
function respuesta(i,m,f) {
  const formato=P.FORMATS[i], u=formato.mm*1000/m;
  const sig=formato.small ? stock.sigmaCapas.map(s=>Math.max(.3*u,s)) :
    (P.spreadOf(film,i,u)||[0,0,0]).map(s=>s*u);
  const gauss=s=>Math.exp(-2*Math.PI**2*(s*.001*f)**2);
  const w=P.ringOf(film), inner=P.innerOf(formato);
  const halo=(gauss(inner*q)-w*gauss(inner))/(1-w);
  const h=stock.halation.k.map((v,c)=>gauss(sig[c])*(1-v+v*halo));
  const a=gauss(Math.max(.7*u,stock.dirRadius)), b=gauss(stock.edgeRadius||P.BATH[stock.kind]);
  const bath=stock.edge*(a-b)*sum(h.map((v,c)=>v*g[c]))/3;
  const r=h.map((v,c)=>v+bath+sum(stock.dir[c].map((d,k)=>d*g[k]*(v-a*h[k]))));
  const t=2*Math.PI*f*.00055*formato.mm;
  const paper=.5*(1+.36+.22*(Math.cos(t)+1)+.2*Math.cos(.7071*t));
  return paper*sum(r.map((v,c)=>v*g[c]*j[c]))/dc;
}
for(const [i,f] of P.FORMATS.entries()) {
  mide('A6 '+f.mm+' mm, DC',1,respuesta(i,4096,0));
  mide('A6 '+f.mm+' mm, 5 c/mm',1.1,respuesta(i,4096,5));
}

const datos=Array.from({length:21},(_,i)=>{
  const r=i/10,h=2,d=Math.hypot(r,h);
  const I=.1+3*(h/d)/(d*d);
  return [r*r,(I-.1)**(-2/3)];
});
const mean=a=>sum(a)/a.length;
const mx=mean(datos.map(([x])=>x)),my=mean(datos.map(([,y])=>y));
const b=sum(datos.map(([x,y])=>(x-mx)*(y-my)))/sum(datos.map(([x])=>(x-mx)**2));
const h=Math.sqrt((my-b*mx)/b);
mide('C3 altura en el modelo axial',2,h);
mide('C3 intensidad en el modelo axial',3,b**-1.5/h);
