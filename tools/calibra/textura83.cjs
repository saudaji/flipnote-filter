'use strict';
// Comparación de la textura de copia. Superficie uniforme, centro de 256²,
// misma reducción de Chrome, abertura de foto y semilla de film-grano.cjs.
// L*,a*,b* se calculan por punto ANTES de medir la media y los espectros.
const {P,keys,row,lab,luma,gray,chroma,read,base}=require('./banco83.cjs');
const {spectrum,db,moments,corr}=require('./estadistica83.cjs');
const {run}=require('./grafica83.cjs');
const all=Object.keys(P.F83);
const patches={sombra:gray(36),gris:gray(118),piel:[156,116,95],luz:gray(222)};
const frames={visor:[1024,768,true],foto:[2560,1920,false],video:[1920,1080,true],movil:[1280,720,true]};
const sides=256;
function capture({side,names,stock,format,rgb,options,frames,dose}) {
  const {canvas,develop,set,pack,physics}=B83;
  set(names);
  if(dose!=null) {
    if(!Object.hasOwn(physics,'colorGrain'))throw Error('No hay dosis');
    physics.colorGrain(dose);
  }
  const out={};
  function save(k,p) {
    const ctx=p.getContext('2d'),x=(p.width-side)>>1,y=(p.height-side)>>1;
    out[k]=pack(ctx.getImageData(x,y,side,side).data);
  }
  for(const [k,[w,h,live]] of Object.entries(frames)) {
    const p=canvas(w,h),ctx=p.getContext('2d');
    ctx.fillStyle='rgb('+rgb.join(',')+')';ctx.fillRect(0,0,w,h);
    const rendered=develop(p,{stock,format,live,paper:1,ev:0,push:0,grain:true,seed:7.31,...options});
    const q=canvas(w,h);
    q.getContext('2d').drawImage(rendered,0,0);
    save(k,q);
    if(k==='foto'){
      const t=canvas(1024,768),r=t.getContext('2d');r.imageSmoothingQuality='high';
      r.drawImage(q,0,0,1024,768);
      save('reducida',t);
    }
  }
  return out;
}
const linear=Array.from({length:256},(_,i)=>read(i/255));
function metrics(buf,side=sides,fft=true) {
  const n=side**2, [Y,L,A,B,R,G,Z]=Array.from({length:7},()=>new Float64Array(n));
  let s=0,t=0,u=0,v=0;
  if(buf.length!==4*n)throw Error('Longitud de lectura');
  for(let i=0;i<n;i++){
    const r=buf[4*i],g=buf[4*i+1],b=buf[4*i+2];
    const y=Y[i]=luma([r,g,b]),p=lab([linear[r],linear[g],linear[b]]);
    L[i]=p[0];A[i]=p[1];B[i]=p[2];R[i]=r;G[i]=g;Z[i]=b;
    s+=(r-y)**2+(g-y)**2+(b-y)**2;
    t+=r-y;u+=g-y;v+=b-y;
  }
  const [y,l,a,b]=[Y,L,A,B].map(moments);
  const C=Math.sqrt(Math.max(0,s-(t*t+u*u+v*v)/n)/(3*n));
  const c=Math.hypot(a.sd,b.sd),m=Math.hypot(a.mean,b.mean);
  const r=[corr(R,G),corr(G,Z),corr(Z,R)],auto=.5*(corr(L,L,1)+corr(L,L,side));
  const bands=fft?[L,A,B].map(t=>spectrum(t,side)):[];
  const high=bands.map(p=>db(p[6]+p[7],p[0]+p[1]));
  return {l,a,b,y,c,m,C,r,auto,high,bands};
}
const header=['grupo','perfil','mm','parche','formato','semilla','σY','σRGB','σRGB/σY','σL','σa','σb','σab','σab/σL',
  'ρL','ρRG','ρGB','ρBR','μY','μL','μa','μb','Cmedia','asimL','excL','razónY','razónL','razónab','dBL','dBa','dBb',
  ...['L','a','b'].flatMap(c=>Array.from({length:9},(_,i)=>c+i))];
function present(tag,key,format,patch,seed,out) {
  const v=out.visor;
  for(const [name,x] of Object.entries(out)){
    const {l,a,b,y,c,m,C,r,auto,high,bands}=x;
    const d=v&&name==='reducida'?[y.sd/v.y.sd,l.sd/v.l.sd,c/v.c]:['','',''];
    row([tag,key,P.FORMATS[format].mm,patch,name,seed,y.sd,C,C/y.sd,l.sd,a.sd,b.sd,c,c/l.sd,auto,...r,
      y.mean,l.mean,a.mean,b.mean,m,l.skew,l.kurt,...d,...high,...bands.flat()]);
  }
}
async function measure(page,names,stock,format,rgb,options={},chosen=['visor','foto','video'],dose=null,fft=true,side=sides) {
  const f=Object.fromEntries(chosen.map(k=>[k,frames[k]]));
  const data=await page.evaluate(capture,{names,stock,format,rgb,options,frames:f,dose,side});
  const out={};
  for(const [k,v] of Object.entries(data))out[k]=metrics(Buffer.from(v,'base64'),side,fft);
  return out;
}
const protocols={base:[base,[]],inicial:['e355f9d',['grano']],primera:['e355f9d',all],anterior:['ec52ac2',['grano']],antes:['ec52ac2',all],
  previa:['d4c12f9',['grano']],previas:['d4c12f9',all],
  sola:['actual',['grano']],todo:['actual',all],apagado:['actual',[]]};
async function main(open){
  const args=process.argv.slice(2),get=(k,d)=>args.find(x=>x.startsWith('--'+k+'='))?.slice(k.length+3)||d;
  const list=(k,d)=>get(k,d).split(',');
  const groups=list('grupos','base,inicial,primera,sola,todo');
  const stocks=args.includes('--todos')?keys.filter(k=>P.perfilDe(k,'normal').kind!=='mono'):list('stocks','RETRATO400,OCASO400');
  const chosen=list('salidas','visor,foto,video'),options={paper:+get('papel',1),push:+get('push',0),ev:+get('ev',0)};
  if(args.includes('--sin'))options.grain=false;
  const doses=list('dosis','fabrica').map(x=>x==='fabrica'?null:+x);
  row(header);
  for(const group of groups) {
    const [ref,names]=protocols[group],page=await open(ref);
    for(const key of stocks)for(const format of list('formatos','2,3,4,5').map(Number)) {
      for(const patch of list('parches',format===3?'sombra,gris,piel,luz':'gris'))for(const seed of list('semillas','7.31').map(Number))for(const dose of doses){
        const rgb=patches[patch]||patch.split('/').map(Number);
        if(rgb.length!==3||rgb.some(x=>!Number.isFinite(x)))throw Error('Código no válido');
        const data=await measure(page,names,key,format,rgb,{...options,seed},chosen,dose,!args.includes('--breve'));
        present(group+(dose==null?'':'-'+dose),key,format,patch,seed,data);
      }
    }
    await page.close();
  }
}
if(require.main===module)run(main);
module.exports={capture,metrics,present,measure,header,patches,frames,protocols};
