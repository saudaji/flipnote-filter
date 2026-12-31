'use strict';
// Recortes sin reescalado del revelado completo. También se compara L* antes
// de comprimir a JPEG, punto por punto, en la misma escena y semilla.
const {P,lab,read,row}=require('./banco83.cjs');
const {run,plates,unpack}=require('./grafica83.cjs');
const {scene}=require('./lamina83.cjs');
const {frames,protocols}=require('./textura83.cjs');
const id='F2-b',seed=7.31,all=Object.keys(P.F83);
const w=200,h=112,W=w*2,H=h*3;
const zones=[[.252,.156],[.664,.153],[.337,.47],[.824,.487],[.226,.837],[.789,.861]];
function crop({opts,names,dose,w,h,zones}) {
  const {set,physics,pack,read}=B83;
  set(names);
  if(physics.colorGrain)physics.colorGrain(dose??.5);
  const f=read(B83.chart,opts),out=new Uint8Array(w*h*zones.length*4);
  zones.forEach(([u,v],k)=>{
    const x=Math.round(u*f.w)-w/2,y=Math.round(v*f.h)-h/2;
    if(x<0||x+w>f.w||y<0||y+h>f.h)throw Error('Recorte imposible');
    for(let j=0;j<h;j++){
      const p=4*((y+j)*f.w+x),dest=4*((j+(k>>1)*h)*2*w+(k&1)*w);
      out.set(f.data.subarray(p,p+4*w),dest);
    }
  });
  return pack(out);
}
function strip(buffers){
  const n=buffers.length,out=Buffer.alloc(W*n*H*3);
  buffers.forEach((a,k)=>{
    if(a?.length!==3*W*H)throw Error('Falta una lectura '+k);
    for(let i=0;i<H;i++)a.copy(out,3*W*(i*n+k),3*W*i,3*W*(i+1));
  });
  return out;
}
const lin=Array.from({length:256},(_,i)=>read(i/255));
const color=(b,i)=>lab([lin[b[i]],lin[b[i+1]],lin[b[i+2]]]);
function compare(a,b) {
  let n=0,m=0,M=0,d=0,c=0,p=0;
  for(let i=0;i<a.length;i+=3){
    const x=color(a,i),y=color(b,i);
    const t=x[0]-y[0];
    m+=t;d+=t*t;M=Math.max(M,Math.abs(t));
    c+=(x[1]-y[1])**2+(x[2]-y[2])**2;
    if(Math.abs(t)>.5)p++;n++;
  }
  return [n,m/n,Math.sqrt(d/n),M,p,Math.sqrt(c/n)];
}
async function load(page,src,w,h) {
  await page.evaluate(({src,w,h})=>{B83.chart=B83.from(w,h,src)},{src,w,h});
}
async function main(open) {
  const shots=['RETRATO400','OCASO400'];
  const archive={};
  const codes=process.argv.includes('--breve')?['visor']:['visor','foto','video','movil'];
  const doses={baja:.25,media:.5,alta:.75};
  const charts={};
  for(const code of codes){
    const [a,b]=frames[code];charts[code]=scene(a,b).toString('base64');
  }
  for(const [ref,groups] of [[protocols.base[0],['base']],['e355f9d',['primera']],['d4c12f9',['previa','previas']],
    ['actual',['sola','todo','baja','media','alta']]]) {
    const page=await open(ref);
    for(const code of codes) {
      const [a,b,live]=frames[code];
      await load(page,charts[code],a,b);
      for(const stock of shots)for(const key of groups){
        const dose=doses[key];
        if(dose&&stock==='RETRATO400')continue;
        const names=dose?all:protocols[key][1],opts={stock,format:3,grain:true,live,paper:1,seed};
        const bucket=archive[stock+'-'+code]??={};
        bucket[key]=unpack(await page.evaluate(crop,{opts,names,dose,w,h,zones}));
      }
    }
    await page.close();
  }
  row(['salida','dosis1','dosis2','n','mediaΔL','rmsΔL','máxΔL','n>0.5','rmsΔab']);
  for(const code of codes)for(const stock of shots) {
    const box=archive[stock+'-'+code];
    const save=(stem,...keys)=>plates(id,strip(keys.map(k=>box[k])),W*keys.length,H,stem);
    const stem=stock.toLowerCase()+'-'+code;
    save(stem+'-sola','previa','sola');
    save(stem+'-conjunto','previas','todo');
    save(stem+'-historia','base','primera','todo');
    if(stock==='OCASO400'){
      if(!box.media.equals(box.todo))throw Error('Cambio de semilla o de dosis central');
      if(code==='visor')save('lamina','base','todo');
      save('dosis-'+code,'baja','media','alta');
      for(const [a,b] of [['baja','media'],['media','alta'],['baja','alta']])
        row([code,doses[a],doses[b],...compare(box[a],box[b])]);
    }
  }
}
if(require.main===module)run(main);
module.exports={main,strip,compare,crop};
