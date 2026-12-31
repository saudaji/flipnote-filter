'use strict';
// Mantener el atlas de cartas83. Cada parche usa los mismos 16² puntos.
// Además de los bytes de la app leer los mismos fragmentos a 32 bits.
const assert=require('node:assert/strict');
const {base,mean,row,read,encode,lab,turn,hue,chroma,de00}=require('./banco83.cjs');
const {all,colors,gpu,stats,header}=require('./cartas83.cjs');
const {camera}=require('./color83.cjs');
const {run}=require('./grafica83.cjs');
const {stocks}=require('./sala83.cjs');
const points=[98,118,134,518,543,544,545,549],phases=Array.from({length:16},(_,i)=>7.31+i*11.763);
const keys=['RETRATO400','CINE500T','CINE250D'],abo=['curvas','entrada','halo','objetivo','dir','positiva'];
const group=name=>name==='todo'?all:name==='base'?[]:name.startsWith('-')?all.filter(k=>!name.slice(1).split('+').includes(k)):name.split('+');
function replay({stock,points,colors,names,paper=3,seeds=[],patch=48,cols=24,inside=16}){
  const {gl,read,canvas,set}=B83;
  if(!gl.getExtension('EXT_color_buffer_float'))throw Error('Falta destino de 32 bits');
  set(names);
  const w=cols*patch,h=patch*Math.ceil(colors.length/cols),p=canvas(w,h),ctx=p.getContext('2d');
  colors.forEach((c,i)=>{
    ctx.fillStyle='rgb('+c.join(',')+')';
    ctx.fillRect(i%cols*patch,Math.floor(i/cols)*patch,patch,patch);
  });
  const v=read(p,{stock,paper,grain:false}),pr=gl.getParameter(gl.CURRENT_PROGRAM);
  if(v.w!==w||v.h!==h||gl.getParameter(gl.FRAMEBUFFER_BINDING)!==null)throw Error('Geometría');
  const centers=points.map(i=>[i%cols*patch+(patch-inside)/2,Math.floor(i/cols)*patch+(patch-inside)/2]);
  function average(a,w,x,y,scale){
    const sum=[0,0,0];
    for(let j=y;j<y+inside;j++)for(let i=x;i<x+inside;i++){
      const q=4*(j*w+i);
      for(let c=0;c<3;c++)sum[c]+=a[q+c];
    }
    return sum.map(u=>u/(scale*inside**2));
  }
  const rgb=centers.map(([x,y])=>average(v.data,w,x,y,255));
  const fb=gl.createFramebuffer(),rb=gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER,rb);gl.renderbufferStorage(gl.RENDERBUFFER,gl.RGBA32F,w,h);
  gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.RENDERBUFFER,rb);
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Destino incompleto');
  function draw(floating){
    gl.bindFramebuffer(gl.FRAMEBUFFER,floating?fb:null);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    const arr=floating?new Float32Array(4*inside**2):new Uint8Array(4*inside**2);
    return centers.map(([x,y])=>{
      gl.readPixels(x,h-y-inside,inside,inside,gl.RGBA,floating?gl.FLOAT:gl.UNSIGNED_BYTE,arr);
      return average(arr,inside,0,0,floating?1:255);
    });
  }
  const mode=gl.getUniformLocation(pr,'uMode'),noise=gl.getUniformLocation(pr,'uSeeds');
  if(mode===null||noise===null)throw Error('Falta la ampliadora final');
  const seed=gl.getUniform(pr,noise);
  const raw=draw(true);
  gl.uniform1f(mode,2);const H=draw(true);
  gl.uniform1f(mode,0);
  const shots=seeds.map(t=>{
    gl.uniform2f(noise,t,t);return draw(false);
  });
  gl.uniform2fv(noise,seed);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.deleteFramebuffer(fb);gl.deleteRenderbuffer(rb);
  if(gl.getError())throw Error('Relectura');
  return {rgb,raw,H,shots};
}
function details(a,b){
  const x=lab(a.map(read)),y=lab(b.map(read));
  return [chroma(x),chroma(y),turn(hue(x),hue(y)),de00(x,y),x[0],y[0]];
}
function emit(stock,mode,ids,a,b){
  for(let i=0;i<ids.length;i++)row(['caso',stock,mode,ids[i],...details(a.rgb[i],b.rgb[i]),
    ...details(a.raw[i],b.raw[i]),...a.raw[i].map(c=>255*c),...b.raw[i].map(c=>255*c),
    ...b.H[i].map((v,c)=>6*(v-a.H[i][c]))]);
}
const face=colors[549];
function surround(replace){
  return colors.map((v,i)=>replace.includes(i)?face:v);
}
function summarize(t) {
  const m=mean(t);
  return [m,Math.sqrt(mean(t.map(v=>(v-m)**2))),Math.min(...t),Math.max(...t),t.filter(v=>v>.5).length];
}
async function report(open) {
  const ref=await open(base),current=await open(process.env.FILM_REF83||'actual');
  row(header);
  for(const stock of stocks){
    const opt={paper:3,grain:false};
    const a=await gpu(ref,stock,[],opt),b=await gpu(current,stock,all,opt);
    row([stock,'original','todo',...stats(a,b)]);
  }
  row(['caso','perfil','llaves','posición','C0','C1','giro','DE','L0','L1','C0f','C1f','girof','DEf','L0f','L1f','R0','G0','B0','R1','G1','B1','ΔxR','ΔxG','ΔxB']);
  for(const stock of keys){
    const sample=(page,names,extra)=>page.evaluate(replay,{stock,points,colors,names,...extra});
    const x=await sample(ref,[],{seeds:phases}),y=await sample(current,all,{seeds:phases});
    assert.deepEqual(x.rgb,x.shots[0]);assert.deepEqual(y.rgb,y.shots[0]);
    emit(stock,'todo',points,x,y);
    const refCam=camera(stock,[],true,{cine:true});
    const old=points.map(i=>refCam.pixel(colors[i]).map(encode));
    const newCam=camera(stock,all,true,{cine:true});
    const now=points.map(i=>newCam.pixel(colors[i]).map(encode));
    for(const [i,k] of points.entries()){
      const d=x.shots.map((r,j)=>details(r[i],y.shots[j][i]));
      row(['fase',stock,k,...summarize(d.map(t=>t[0])),...summarize(d.map(t=>t[1])),...summarize(d.map(t=>t[2])),...details(old[i],now[i])]);
      if(process.argv.includes('--detalle'))for(const [j,s] of d.entries())row(['semilla',stock,k,phases[j],...s]);
    }
    for(const mode of ['halo','curvas','entrada',...abo.map(k=>'-'+k),'-halo+objetivo+dir']){
      const z=await sample(current,group(mode),{});
      emit(stock,mode,points,x,z);
    }
    for(const list of [[524],[525],[526],[524,525,526]]){
      const params={colors:surround(list),points:[549]};
      emit(stock,'cubrir-'+list.join('+'),[549],await sample(ref,[],params),await sample(current,all,params));
    }
    const ids=[98,118,134,549],extra={points:[0,1,2,3],colors:ids.map(i=>colors[i]),patch:512,cols:2};
    emit(stock,'campo',ids,await sample(ref,[],extra),await sample(current,all,extra));
  }
}
// Guardar las lecturas crudas y la misma carta recortada en su sitio.
// No hay remuestreo de los píxeles antes de hacer la pareja.
async function gallery(a,b,left,right,pack,stock,tag='lamina',paper=3){
  const {render,plates}=require('./grafica83.cjs');
  const {pair,W,H}=require('./lamina83.cjs');
  const cfg={stock,paper},w=24*48,h=Math.ceil(colors.length/24)*48;
  const diff=(label,x,y)=>{
    let count=0,peak=0;
    for(let i=0;i<x.length;i++)if(x[i]!==y[i]){
      count++;peak=Math.max(peak,Math.abs(x[i]-y[i]));
    }
    row(['pareja',stock,paper,label,x.length,count,peak]);
    return {count,peak};
  };
  const values=[];
  for(const grain of [false,true]){
    const opt={...cfg,grain},x=await render(a,left,opt),y=await render(b,right,opt);
    values.push(diff(grain?'grano':'liso',x,y));
    plates(pack,pair(x,y),2*W,H,tag+(grain?'-grano':''));
  }
  const src=Buffer.alloc(3*w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const c=colors[Math.floor(y/48)*24+Math.floor(x/48)];
    if(c)src.set(c,3*(y*w+x));
  }
  const opt={...cfg,grain:false};
  const u=await render(a,left,opt,src,w,h),v=await render(b,right,opt,src,w,h);
  values.push(diff('atlas',u,v));
  const cut=buf=>{
    const codes=[98,134,549];
    const out=Buffer.alloc(3*3*144*144);
    for(const [i,idx] of codes.entries()){
      const x=(idx%24-1)*48,y=(Math.floor(idx/24)-1)*48;
      for(let j=0;j<144;j++){
        const start=3*(x+(y+j)*w);
        buf.copy(out,3*(i*144+j*432),start,start+3*144);
      }
    }
    return out;
  };
  plates(pack,pair(cut(u),cut(v),432,144),864,144,tag+'-carta');
  return values;
}
async function photos(open){
  const a=await open(process.env.FILM_ANTES83||base),b=await open(process.env.FILM_REF83||'actual');
  const pack=process.env.FILM_PAQUETE83||'F10-m',left=process.env.FILM_ANTES83?all:[];
  for(const stock of ['CINE500T','CINE250D','RETRATO400','OCASO400']){
    await gallery(a,b,left,all,pack,stock,stock==='CINE500T'?'lamina':stock);
  }
}
if(require.main===module)run(process.argv.includes('--lamina')?photos:report);
module.exports={replay,report,points,group,phases,details,gallery,photos};
