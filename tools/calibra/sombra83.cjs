'use strict';
// El mismo gris plano de 6h, midiendo también las componentes de la
// lectura en los dos formatos chicos. Guardar la media antes de redondear.
const {P,row}=require('./banco83.cjs');
const {run}=require('./grafica83.cjs');
const {stocks}=require('./sala83.cjs');
const all=Object.keys(P.F83),code45=Math.round(255*(.18/8)**(1/2.2));
function patch({stock,format,code,names,width=1024,seed=7.31,mode=0,live=false,paper=1,push=0}){
  const {canvas,read,set}=B83;set(names);
  const w=width,h=256,c=canvas(w,h),ctx=c.getContext('2d');
  ctx.fillStyle='rgb('+[code,code,code]+')';ctx.fillRect(0,0,w,h);
  const lin=Array.from({length:256},(_,i)=>i<=10?i/255/12.92:((i/255+.055)/1.055)**2.4);
  const get=grain=>{
    const a=read(c,{stock,format,grain,seed,mode,live,paper,push});
    if(a.w!==w||a.h!==h)throw Error('Tamaño');
    const m=[0,0,0,0,0,0],v=m.slice();
    let num=0;
    for(let j=20;j<h-20;j++)for(let i=20;i<w-20;i++){
      const o=4*(j*w+i),r=a.data[o],g=a.data[o+1],b=a.data[o+2];
      const y=.2126*lin[r]+.7152*lin[g]+.0722*lin[b];
      const rgb=[r,g,b,255*Math.sqrt(y),255*(y<.0031308?12.92*y:1.055*y**(1/2.4)-.055),y];
      for(let k=0;k<m.length;k++){m[k]+=rgb[k];v[k]+=rgb[k]*rgb[k]}
      num++;
    }
    return {m:m.map(x=>x/num),s:m.map((x,k)=>Math.sqrt(Math.max(0,v[k]/num-(x/num)**2)))};
  };
  const a=get(false),b=get(true);
  return {m:a.m,s:b.s,d:b.m.map((x,k)=>x-a.m[k]),g:b.m[1]};
}
function values(d){
  return [d.m[1],d.g,d.d[1],d.s[1],d.d[0],d.d[2],d.m[3],d.d[3],d.s[3],d.m[4],d.d[4],d.s[4],d.d[5],.5*d.s[4]**2/(d.m[4]+255*.055)];
}
const codes=[0,5,10,16,20,25,32,36,40,45,50,56,64,70,80,94,106,118,140];
async function report(open){
  const page=await open(process.env.FILM_REF83||'actual');
  row(['stock','ancho','formato','c','G0','G','ΔG','σG','ΔR','ΔB','raíz','Δraíz','σraíz','sY','ΔsY','σsY','ΔY','log']);
  for(const stock of stocks)for(const width of [1024,2560])for(const format of [0,1]){
    for(const code of width===1024&&process.argv.includes('--detalle')?codes:[25,code45,64,118]){
      const d=await page.evaluate(patch,{stock,width,format,code,names:all});
      row([stock,width,format,code,...values(d)]);
    }
  }
}
const {camera,printer}=require('./color83.cjs');
const {encode,gray,f16}=require('./banco83.cjs');
const smooth=(a,b,t)=>{const s=P.clamp((t-a)/(b-a),0,1);return s*s*(3-2*s)};
function model(stock,push=0){
  const cam=camera(stock,all,true,{push}),f=cam.film,t=cam.table;
  const shift=f.shiftAt(0),tab=P.curveTable(f);
  const link=printer({...t,half:true,data:t.coord},true);
  const Y=n=>link(n.map((v,i)=>v-shift[i]))[3],s=x=>255*encode(x*x);
  const sample=(k,x,c)=>{
    const h=P.clamp((x-tab.x0)/(tab.x1-tab.x0),0,1)*(tab.n-1),j=Math.min(tab.n-2,Math.floor(h)),a=4*j+c;
    return f16(tab[k][a])*(1+j-h)+f16(tab[k][a+4])*(h-j);
  };
  return (code,width,format)=>{
    const {mm}=P.FORMATS[format],upp=mm*1000/width,calm=f.stock.grain.calm;
    const soften=calm&&mm<calm.below?1/Math.sqrt(calm.by):1;
    const wc=r=>.8*soften/Math.hypot((r*soften)**2,(1.25*upp)**2)**.5;
    const wc0=wc(P.CLOUD.coarse),wf=wc(P.CLOUD.fine),cell=soften/Math.max(11,upp);
    const H=P.developCode(f,null,gray(code/255)).H.map(f16),x=H.map(v=>Math.log10(Math.max(v,1e-6)));
    const n=x.map(cam.at),m=[],d=[];
    for(let i=0;i<3;i++){
      const lookup=k=>sample(k,x[i],i);
      const b=1.10*(cell*lookup('noise'))**2;
      const clump=(39/35)*.72*cell*smooth(.06,.32,lookup('qFast'));
      m.push(n[i]-b*(1-n[i]));
      d.push((1+b)*Math.sqrt(P.tieOf(f.stock))*Math.hypot(lookup('coarse')*Math.hypot(wc0,clump),lookup('fine')*wf));
    }
    const a=Y(m.map((v,i)=>v-d[i])),b=Y(m.map((v,i)=>v+d[i])),c=Y(n);
    const bias=.5*(a+b)-c-(b-a)**2/(48*Math.max(c,1e-8));
    const cut=(1-smooth(.09,.18,c*c))*Math.max(0,bias);
    return [s(c),.5*(s(b)-s(a)),.5*(s(b)+s(a))-s(c),s(c)-s(c-cut),n[1],m[1],d[1],a,b,c,cut];
  };
}
function predict(){
  row(['stock','ancho','formato','c','gris','σ','sesgo','resta','n','m','σn','a','b','c','B']);
  for(const stock of stocks){
    const test=model(stock);
    for(const width of [1024,2560])for(const format of [0,1])for(const code of codes)row([stock,width,format,code,...test(code,width,format)]);
  }
}
if(require.main===module){
  if(process.argv.includes('--modelo'))predict();
  else run(report);
}
module.exports={all,code45,patch,values,report};
