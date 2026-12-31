'use strict';
// Contraste de la copia. Comparar con y sin difusión sin cambiar la cuña de film.cjs.
const {P,row,keys,lab,mean,luma}=require('./banco83.cjs');
const {run}=require('./grafica83.cjs');
const all=Object.keys(P.F83);
const drop=(...ns)=>all.filter(x=>!ns.includes(x));
const modes={base:[],dir:['dir'],objetivo:['objetivo'],ambas:['dir','objetivo'],entrada:['entrada'],curvas:['curvas'],
  resto:drop('dir','objetivo'),sinDir:drop('dir'),sinObjetivo:drop('objetivo'),sinHalo:drop('halo'),todo:all,escaner:all};
const evs=[-5,-4,-3,-2,-1,0,1,2];
const codes=evs.map(x=>Math.round(255*Math.min(1,.18*2**x)**(1/2.2)));
const gamma=(a,b)=>Math.log(b/a)/Math.log(4);
function measure({opts,names,w,levels,waves}){
  const {canvas,set,develop,gl}=B83;
  set(names);
  const lin=Float64Array.from({length:256},(_,i)=>{const c=i/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4});
  const chart=!w,W=w||40*levels.length,h=w?w*.75:40,src=canvas(W,h),ctx=src.getContext('2d');
  const gray=x=>'rgb('+x+','+x+','+x+')';
  const plot=()=>develop(src,opts);
  const pixels=(x,y,width,height)=>{
    const data=new Uint8Array(4*width*height);
    gl.readPixels(x,y,width,height,gl.RGBA,gl.UNSIGNED_BYTE,data);
    if(gl.getError()||data[3]!==255)throw Error('Lectura de contraste fallida');
    return data;
  };
  function sum(data,x,y,z,n,dx=1){
    const s=[0,0,0];let m=0;
    for(let j=y;j<y+n;j+=dx)for(let i=x;i<x+z;i+=dx){
      const k=4*(j*W+i);m++;
      for(let c=0;c<3;c++)s[c]+=lin[data[k+c]];
    }
    return s.map(v=>chart?+(v/m).toFixed(4):v/m);
  }
  if(chart){
    levels.forEach((c,i)=>{ctx.fillStyle=gray(c);ctx.fillRect(40*i,0,40,h)});
    plot();
    const data=pixels(0,0,W,h);
    return levels.map((_,i)=>sum(data,40*i+12,12,16,16));
  }
  if(!waves)return levels.map(code=>{
    ctx.fillStyle=gray(code);ctx.fillRect(0,0,W,h);plot();
    const d=pixels(0,0,W,h),z=Math.round(.03*h);
    return [sum(d,W/2-16,h/2-16,32,32),sum(d,0,0,W,h),sum(d,0,0,z,z)];
  });
  // Detectar la fundamental en una banda axial con los mismos fotocentros.
  // Cancelar la viñeta con fases opuestas, sin cambiar el entorno ni la semilla.
  const n=64,slit=canvas(W,1),r=slit.getContext('2d'),line=r.createImageData(W,1);
  function response(grid,q){
    for(let i=0;i<W;i++){
      const k=4*i;
      line.data[k]=line.data[k+1]=line.data[k+2]=118+q*grid[i];line.data[k+3]=255;
    }
    r.putImageData(line,0,0);ctx.imageSmoothingEnabled=false;ctx.drawImage(slit,0,0,W,h);plot();
    const d=pixels(0,(h-n)>>1,W,n),a=new Float64Array(W);
    for(let j=0;j<n;j++)for(let i=0;i<W;i++){
      const k=4*(j*W+i);
      a[i]+=(.2126*lin[d[k]]+.7152*lin[d[k+1]]+.0722*lin[d[k+2]])/n;
    }
    return a;
  }
  let dc;
  return [0,...waves].map(f=>{
    const cos=Float64Array.from({length:W},(_,i)=>Math.cos(2*Math.PI*(i+.5)*f/W));
    const grid=cos.map(x=>Math.round(8*x)),a=response(grid,1),b=response(grid,-1);
    if(!f)dc=a.map((x,i)=>(x-b[i])/(lin[126]-lin[110]));
    let real=0,imag=0,base=0,stim=0;
    for(let i=0;i<W;i++){
      const delta=a[i]-b[i],gain=lin[118+grid[i]]-lin[118-grid[i]];
      real+=delta*cos[i];imag+=delta*Math.sin(2*Math.PI*(i+.5)*f/W);
      base+=gain*cos[i]*dc[i];stim+=gain*cos[i];
    }
    return [f,real/base,imag/base,real/stim,base/stim];
  });
}
const props=(stock,mode,w=0)=>({stock,paper:mode==='escaner'?P.SCAN:1,format:3,live:w===1024,grain:false});
async function wedge(page,stocks,groups) {
  const records=[];
  for(const stock of stocks)for(const mode of groups){
    const tests=[['cuña',{},codes]];
    if(stock==='RETRATO400'){
      for(const v of [0,1,2])tests.push(['papel',{paper:v},codes.slice(4,7)]);
      for(const v of [-1,0,1,2])tests.push(['empuje',{push:v,ev:0},codes.slice(4,7)]);
    }
    for(const [test,opt,levels]of tests){
      const opts={...props(stock,mode),...opt},names=modes[mode];
      const rgb=await page.evaluate(measure,{opts,names,levels}),lum=rgb.map(mean);
      const i=test==='cuña'?4:0;
      const g=gamma(lum[i],lum[i+2]),green=+gamma(rgb[i][1],rgb[i+2][1]).toFixed(3);
      const ok=stock==='BNFINO100'?Math.abs(g-1.80)<.04:g>.85&&g<1.7;
      records.push({stock,mode,test,grade:opt.paper??opt.push??opts.paper,g,green,ok,rgb,lum});
    }
  }
  return records;
}
async function main(open){
  const args=process.argv.slice(2),list=(k,d)=>args.find(x=>x.startsWith('--'+k+'='))?.split('=')[1].split(',')||d;
  const stocks=list('stocks',keys),sizes=list('anchos',[1024,2560]).map(Number),page=await open(process.env.FILM_REF83||'actual');
  const groups=list('grupos',['base','dir','objetivo','ambas','resto','todo','escaner']);
  if(args.includes('--senos')){
    row(['stock','grupo','w','ciclos','ciclos_mm','MTF','cuadratura','ganancia','gananciaDC']);
    for(const stock of stocks)for(const w of sizes)for(const mode of groups){
      const opts=props(stock,mode,w),waves=list('ciclos',[1,2,4,8,16,32,64,128,192,256,384]).map(Number);
      const data=await page.evaluate(measure,{opts,names:modes[mode],w,waves});
      for(const [k,...values] of data)row([stock,mode,w,k,k/36,...values]);
    }
  }else if(args.includes('--campos')){
    row(['stock','grupo','w','muestra','γ','γY','Lm','Cm','sombra','gris','luz','dγY','dL','dC']);
    for(const stock of stocks)for(const w of sizes){
      const record={};
      for(const mode of groups){
        const opts=props(stock,mode,w),levels=[codes[4],118,codes[6]];
        const grid=await page.evaluate(measure,{opts,names:modes[mode],w,levels});
        const loc=['centro','campo','esquina'];
        record[mode]=loc.map((name,i)=>{
          const rgb=grid.map(u=>u[i]),[L,a,b]=lab(rgb[1]),C=Math.hypot(a,b),Y=rgb.map(luma);
          const G=gamma(Y[0],Y[2]),orig=(mode==='todo'?record.resto:record.base)?.[i];
          row([stock,mode,w,name,gamma(mean(rgb[0]),mean(rgb[2])),G,L,C,...Y,...(orig?[G-orig.G,L-orig.L,C-orig.C]:[0,0,0])]);
          return {G,L,C};
        });
      }
    }
  }else{
    row(['stock','grupo','prueba','grado','γ','γG','rango','Gmedio','luminancias']);
    for(const t of await wedge(page,stocks,groups))
      row([t.stock,t.mode,t.test,t.grade,t.g,t.green,t.ok,t.rgb[t.test==='cuña'?5:1][1],...t.lum]);
  }
}
if(require.main===module)run(main);
module.exports={modes,codes,measure,wedge,main};
