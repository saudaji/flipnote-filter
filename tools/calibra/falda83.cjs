'use strict';
// 08.1 · Perfil de la copia original y lectura simultánea de la exposición
// y de la densidad en el mismo programa y con las mismas coordenadas.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {P,keys,root,row,base}=require('./banco83.cjs');
const {run,plates,render,unpack}=require('./grafica83.cjs');
const {scene,pair,W,H}=require('./lamina83.cjs');
const all=Object.keys(P.F83);
const radius=[0,6,12,16,20,24,28,34,42,52,66,84,110,145,190];
function rings({stock,names,levels,radius,size=18,w=1024,bg=0,fg=255,format=3,plate=false}){
  const {canvas,gl,set,film,develop,pack}=B83,h=w*3/4,cx=w/2,cy=h/2;
  const spot=canvas(w,h),a=spot.getContext('2d');
  a.fillStyle='rgb('+[bg,bg,bg]+')';a.fillRect(0,0,w,h);
  a.fillStyle='rgb('+[fg,fg,fg]+')';a.beginPath();a.arc(cx,cy,size,0,2*Math.PI);a.fill();
  set(names);
  const N=48,b=2*Math.ceil(Math.max(...radius))+4;
  if(!gl.getExtension('EXT_color_buffer_float'))throw Error('requiere RGBA32F');
  const rb=gl.createRenderbuffer(),fb=gl.createFramebuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER,rb);gl.renderbufferStorage(gl.RENDERBUFFER,gl.RGBA32F,w,h);
  gl.bindRenderbuffer(gl.RENDERBUFFER,null);gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.RENDERBUFFER,rb);
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Destino incompleto');
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  const u=new Uint8Array(b*b*4),v=new Float32Array(u.length);
  const profile=(data,f)=>radius.map(r=>{
    const s=[0,0,0],n=r?N:1;
    for(let k=0;k<n;k++){
      const a=(2*Math.PI*k)/n,x=Math.round(cx+r*Math.cos(a))-cx+b/2,y=Math.round(cy+r*Math.sin(a))-cy+b/2;
      const i=4*((b-1-y)*b+x);
      for(let j=0;j<3;j++)s[j]+=f(data[i+j]);
    }
    return s.map(x=>x/n);
  });
  const take=type=>gl.readPixels(cx-b/2,cy-b/2,b,b,gl.RGBA,type,type===gl.FLOAT?v:u);
  const out=levels.map(resplandor=>{
    develop(spot,{stock,format,grain:false,seed:7.31,resplandor,difusion:0});
    const p=gl.getParameter(gl.CURRENT_PROGRAM),mode=gl.getUniformLocation(p,'uMode');
    if(!mode)throw Error('La salida tiene una pasada posterior');
    take(gl.UNSIGNED_BYTE);
    const rgb=profile(u,x=>x).map(c=>c.map(x=>+x.toFixed(2)));
    const lum=rgb.map(c=>+(.2126*c[0]+.7152*c[1]+.0722*c[2]).toFixed(2));
    gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
    const read=(m,f)=>{gl.uniform1f(mode,m);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);take(gl.FLOAT);return profile(v,f)};
    const n=read(1,v=>v),H=read(2,v=>10**(6*v-3));
    gl.uniform1f(mode,0);gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    if(gl.getError())throw Error('Lectura inválida');
    let crop;
    if(plate){
      const bytes=new Uint8Array(u.length);
      for(let j=0;j<b;j++)bytes.set(u.subarray((b-1-j)*4*b,(b-j)*4*b),j*4*b);
      crop=pack(bytes);
    }
    return {resplandor,lum,rgb,n,H,crop,b};
  });
  gl.deleteFramebuffer(fb);gl.deleteRenderbuffer(rb);
  return out;
}
async function sections(page,names,strict=true){
  // Ejecutar sin reescrituras los apartados numéricos 2 a 6 de la prueba de origen.
  for(const name of ['scenes.js','lib/page-kit.js'])await page.addScriptTag({path:path.join(root,'tests',name)});
  const code=fs.readFileSync(path.join(root,'tests/film-optica.cjs'),'utf8');
  const i=code.indexOf('const installKit ='),j=code.indexOf('// ── 7 · Visor',i);
  assert.ok(i>0&&j>i);
  const steps=[],failed=[];
  const check=strict?assert:{...assert,ok:(v,s)=>{if(!v)failed.push(s)}};
  const step=(label,r)=>steps.push([label,r]);
  await page.evaluate(names=>B83.set(names),names);
  await new Function('page','assert','step','return (async()=>{'+code.slice(i,j)+'})()')(page,check,step);
  const a=code.indexOf('const parity ='),b=code.indexOf('// Perillas en la consola',a);
  assert.ok(a>0&&b>a);
  await page.evaluate(()=>flipFilm.ready('CINE500T',0,1));
  await new Function('page','assert','step','return (async()=>{'+code.slice(a,b)+'})()')(page,check,step);
  for(const [label,r] of steps)row(['control',label,JSON.stringify(r)]);
  for(const reason of failed)row(['fallo',reason]);
  return {steps,failed};
}
async function picture(page,names){
  const before=names.filter(k=>k!=='falda');
  const buffers=[];
  for(const [stock,resplandor] of [['RETRATO400',5],['CINE500T',6]]){
    const p=scene(),o={stock,resplandor,format:3,grain:false};
    buffers.push(pair(await render(page,before,o,p),await render(page,names,o,p)));
    const a=[];
    for(const flags of [before,names]){
      const [v]=await page.evaluate(rings,{stock,names:flags,levels:[resplandor],radius,plate:true});
      a.push(unpack(v.crop));
    }
    const n=Math.sqrt(a[0].length/3);
    plates('F6-f',pair(...a,n,n),2*n,n,stock);
  }
  plates('F6-f',Buffer.concat(buffers),2*W,H*2);
}
function integral(){
  const {distribution,reference,fractions}=require('./retorno83.cjs');
  const {flags}=require('./banco83.cjs');flags(all);
  const fmt=P.FORMATS[3],R=P.tirOf(fmt)*1024/36000;
  for(const stock of ['CINE500T','RETRATO400']){
    const f=P.prepare(stock,{calibracion:'normal'}),k=fractions(f,fmt);
    const m=k.map(v=>distribution(reference(fmt,v)));
    for(const r of [24,34,42,52,66,84])
      row(['integral',stock,r,...k.map((v,i)=>8/.18*P.cameraGain()*v*m[i].insideDisk(r/R,18/R))]);
  }
  flags([]);
}
async function cost(open) {
  const {median}=require('./banco83.cjs'),{memory,warm}=require('../../tests/film-coste83.cjs');
  for(const stock of ['RETRATO400','CINE500T'])for(const w of [1024,2560]){
    const pages=[],mem=[],times=[[],[],[]],n=w===1024?12:4;
    for(const [ref,flags] of [[base,[]],['actual',all.filter(k=>k!=='falda')],['actual',all]]){
      const p=await open(ref,memory);pages.push(p);
      await p.evaluate(()=>{
        const f=B83.film,dev=f.develop;
        f.develop=(p,o)=>dev(p,{...o,resplandor:o.stock==='RETRATO400'?5:6});
      });
      const t=await p.evaluate(warm,{stock,w,format:3,flags});
      assert.ok(await p.evaluate(()=>B83.film.state().optica.active));
      mem.push(t.peak/2**20);
    }
    for(let j=2;j<15;j++)for(let i=0;i<3;i++){
      const k=(j+(j%2?i:2-i))%3;
      times[k].push(await pages[k].evaluate(([m,b])=>block83(m,b),[n,j]));
    }
    const [b,p,a]=times.map(median);
    row([stock,w,b,p,a,a-b,a-p,100*(a/b-1),100*(a/p-1),...mem,...times.flat()]);
    for(const page of pages)await page.close();
  }
}
function summarize(file){
  const map=new Map(),previous=new Map(),jumps={},failures={};
  for(const line of fs.readFileSync(file,'utf8').split('\n')){
    const a=line.split('\t'),g=a[2];
    if(!['base','todo','previa'].includes(g)||+a[8]===0)continue;
    const group=[a[1],...a.slice(3,9)].join(','),id=group+','+a[9];
    if(!map.has(id))map.set(id,{stock:a[1],key:id,white:+a[6]===255&&+a[5]===0,r:+a[9]});
    const rec=map.get(id);
    rec[g]=+a[12];
    if(g!=='base'){
      const sig=a.slice(16,22).join();
      if(rec.sig)assert.equal(rec.sig,sig,'H y n a '+id);else rec.sig=sig;
    }
    assert.ok(Number.isFinite(rec[g]));
    const prior=previous.get(g+group);
    if(prior!=null){
      const j=+a[10]-prior;
      if(!jumps[g]||j>jumps[g].j)jumps[g]={id,j};
      failures[g]=(failures[g]||0)+Number(j>.6);
    }
    previous.set(g+group,+a[10]);
  }
  console.log('inversiones',jumps,failures);
  const m=[...map.values()].filter(v=>v.r>=42);
  for(const stock of ['todos',...new Set(m.map(v=>v.stock))])for(const white of [false,true]){
    const sub=m.filter(p=>(!white||p.white)&&(stock==='todos'||p.stock===stock));
    const rms=k=>Math.sqrt(sub.reduce((s,r)=>s+(r[k]-r.base)**2,0)/sub.length);
    const worst=sub.slice().sort((u,v)=>Math.abs(v.todo-v.base)-Math.abs(u.todo-u.base))[0];
    row([stock,white?'blanco':'completo',sub.length,rms('previa'),rms('todo'),100*(rms('todo')/rms('previa')-1),
      sub.filter(r=>Math.abs(r.todo-r.base)>Math.abs(r.previa-r.base)+1e-8).length,
      worst.key,worst.base,worst.previa,worst.todo]);
  }
}
async function main(open){
  const args=process.argv.slice(2),get=(k,d)=>args.find(s=>s.startsWith('--'+k+'='))?.split('=')[1]||d;
  const ref=get('ref','actual'),page=await open(ref);
  const names=get('llaves','todo')==='todo'?all:get('llaves','').split(',');
  if(args.includes('--original'))await sections(page,names,!args.includes('--diagnostico'));
  if(args.includes('--lamina'))await picture(page,names);
  const probe=args.includes('--ablacion');
  const groups=[['base',[]],['todo',names]];
  if(probe)for(const k of names)groups.push(['+'+k,[k]],['-'+k,names.filter(x=>x!==k)]);
  if(args.includes('--previa'))groups.push(['previa',names.filter(x=>x!=='falda')]);
  row(['ref','película','grupo','ancho','radio','negro','fuente','formato','mando','r','Y','Y0','incremento','R','G','B','H_R','H_G','H_B','n_R','n_G','n_B']);
  for(const stock of get('stocks','RETRATO400,CINE500T').split(',')){
    assert.ok(keys.includes(stock));
    const levels=[0,...get('niveles',stock==='CINE500T'?'6,10':'5,10').split(',').map(Number)];
    for(const [group,flags] of groups)for(const size of get('fuentes','18').split(',').map(Number))
    for(const bg of get('negro','0').split(',').map(Number))for(const fg of get('blanco','255').split(',').map(Number))
    for(const format of get('formatos','3').split(',').map(Number)){
      const w=+get('ancho',1024),profile=await page.evaluate(rings,{stock,names:flags,levels,radius,size,w,bg,fg,format});
      for(const v of profile)radius.forEach((r,i)=>row([ref,stock,group,w,size,bg,fg,format,v.resplandor,r,v.lum[i],profile[0].lum[i],
        v.lum[i]-profile[0].lum[i],...v.rgb[i],...v.H[i],...v.n[i]]));
    }
  }
}
if(require.main===module){
  const args=process.argv.slice(2);
  if(args.includes('--integral'))integral();
  else if(args.includes('--resumen'))summarize(args.at(-1));
  else run(args.includes('--coste')?cost:main);
}
module.exports={rings,sections,radius,picture};
