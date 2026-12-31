'use strict';
// Mantener la métrica de color83. Separar la luz de la cámara, la copia
// continua y la interpolación trilineal del cubo que ve la gráfica.
const {P,keys,flags,row,lab,chroma,luma,encode,gray,rampas}=require('./banco83.cjs');
const {camera}=require('./color83.cjs');
const peak=(a,f=x=>x)=>a.reduce((p,x)=>f(x)>f(p)?x:p);
function measure(cam,ramp,raw=false,save=false) {
  const p=ramp.map((c,i)=>{
    const a=P.developCode(cam.film,null,c.map(x=>x/255));
    const v=raw?cam.print(a.n):cam.pixel(c);
    const y=255*luma(v.map(encode)),C=chroma(lab(v));
    return {i,n:a.n,lift:a.lift,y,C,v};
  });
  for(let i=1;i<256;i++) {
    const t=p[i];
    t.s=t.y-p[i-1].y;
    if(i>1)t.ds=t.s-p[i-1].s;
    if(save)row([t.i,...t.n,t.lift,t.y,t.C,t.s,t.ds,...t.v.map(x=>255*encode(x))]);
  }
  const light=p.slice(181), z=peak(light,t=>Math.abs(t.ds)),c=peak(light,t=>t.C),min=peak(p.slice(1),t=>-t.s);
  return [z.i-1,z.ds,p[z.i-1].s,z.s,p[z.i-1].n[0],p[z.i-1].n[1],p[z.i-1].n[2],
    c.i,c.C,light.filter(v=>v.s===0).length,light.filter(v=>v.s<0).length,min.i,min.s];
}
function run() {
  const names=process.argv.slice(2).filter(t=>!t.startsWith('--')),out=process.argv.includes('--valores');
  const stocks=process.argv.includes('--todos')?keys:['VIVA50','REPORTAJE64','OCASO400'];
  const detail=process.argv.includes('--etapas');
  if(!out)row(['stock','lectura','cuña','c∆','∆²Y','pend_izq','pend_der','nR','nG','nB','cC','C','mesetaAlta','bajadasAltas','cmin','ΔYmin']);
  for(const key of stocks)for(const lut of [false,true]) {
    const cam=camera(key,[...names,'tablas'],lut);
    for(const [k,ramp] of rampas.entries())for(const raw of detail?[false,true]:[false]) {
      const tag=(lut?'tabla':'directa')+(raw?'_cruda':'');
      if(out)row([key,tag,k?'cielo':'gris','i desde 1, n[3], lift, Y, C, dY, ddY, c[3]']);
      const a=measure(cam,ramp,raw,out);
      if(!out)row([key,tag,k?'cielo':'gris',...a]);
    }
  }
  flags([]);
}
if(require.main===module)run();
module.exports={measure};
