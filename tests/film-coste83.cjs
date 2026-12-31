'use strict';
const {P,base,median,row}=require('../tools/calibra/banco83.cjs');
const {run}=require('../tools/calibra/grafica83.cjs');
// Contar almacenamiento lógico de textura, mip por mip. No es RSS.
// La contabilidad es por contexto y se hace en ambos grupos.
function memory() {
  const proto=WebGL2RenderingContext.prototype;
  const stores=new WeakMap();
  function state(gl) {
    if(!stores.has(gl))stores.set(gl,{slot:gl.TEXTURE0,bound:new Map(),m:new Map(),cur:0,peak:0});
    return stores.get(gl);
  }
  function hook(name,fn) {
    const old=proto[name];
    proto[name]=function(...args){const result=old.apply(this,args);fn(this,state(this),...args);return result};
  }
  function store(gl,s,tex,t) {
    const prev=s.m.get(tex);
    s.cur+=t.size-(prev?prev.size:0);
    s.m.set(tex,t);s.peak=Math.max(s.peak,s.cur);
  }
  hook('activeTexture',(g,s,u)=>s.slot=u);
  hook('bindTexture',(g,s,t,v)=>s.bound.set(s.slot+':'+t,v));
  hook('deleteTexture',(g,s,v)=>{if(s.m.has(v)){s.cur-=s.m.get(v).size;s.m.delete(v)}});
  function image(gl,s,t,f,w,h,d) {
    const u=f===gl.RGBA16F?8:f===gl.R8?1:4;
    store(gl,s,s.bound.get(s.slot+':'+t),{w,h,d,u,size:w*h*d*u});
  }
  hook('texImage2D',(gl,s,t,l,f,...xs)=>{
    const a=xs[2],src=xs.length===3;
    if(!l)image(gl,s,t,f,src?(a.videoWidth||a.width):xs[0],src?(a.videoHeight||a.height):xs[1],1);
  });
  hook('texImage3D',(gl,s,t,l,f,w,h,d)=>{if(!l)image(gl,s,t,f,w,h,d)});
  hook('generateMipmap',(g,s,t)=>{
    const tex=s.bound.get(s.slot+':'+t),info=s.m.get(tex);
    let {w,h,u}=info,size=0;
    for(;;){
      size+=w*h*u;
      if(w===1&&h===1)break;
      w=Math.max(1,w>>1);h=Math.max(1,h>>1);
    }
    store(g,s,tex,{...info,size});
  });
  window.alloc83=gl=>{
    const {cur,peak}=state(gl);
    return {cur,peak,canvas:4*gl.drawingBufferWidth*gl.drawingBufferHeight};
  };
}
function warm({stock,w,format,flags,scan}) {
  const {gl,film,physics,canvas,set}=B83;
  set(flags);
  const h=w*3/4,p=canvas(w,h),c=p.getContext('2d');
  const g=c.createLinearGradient(0,0,w,h);
  g.addColorStop(0,'#17233c');g.addColorStop(.5,'#c38269');g.addColorStop(1,'#eeeccd');
  c.fillStyle=g;c.fillRect(0,0,w,h);c.fillStyle='white';c.beginPath();c.arc(w*.79,h*.18,w*.055,0,Math.PI*2);c.fill();
  const o={stock,format,live:w===1024,paper:scan&&physics.SCAN?physics.SCAN:1,grain:true};
  const v=new Uint8Array(4);
  window.block83=(n,j)=>{
    const t=performance.now();
    for(let i=0;i<n;i++){
      o.seed=7.31+(i+j*n)*2.897;
      if(!film.develop(p,o))throw Error('Error al revelar '+stock);
    }
    gl.readPixels(w/2,h/2,1,1,gl.RGBA,gl.UNSIGNED_BYTE,v);
    const ms=(performance.now()-t)/n;
    if(gl.getError()||film.state().failed||!v[3])throw Error('Gráfica inactiva');
    return ms;
  };
  block83(4,0);block83(4,1);
  return alloc83(gl);
}
async function pair(open,stock,w,format,flags,scan=false,count=9,ref=base) {
  const pages=[],alloc=[],timings=[[],[]],n=w===1024?12:4;
  for(const version of [ref,'actual']) {
    const p=await open(version,memory);
    pages.push(p);
    alloc.push(await p.evaluate(warm,{stock,w,format,flags:pages.length===1?[]:flags,scan}));
  }
  for(let j=2;j<count+2;j++)for(const id of [j&1,1-(j&1)])
    timings[id].push(await pages[id].evaluate(([n,j])=>block83(n,j),[n,j]));
  for(const page of pages)await page.close();
  const [before,now]=timings.map(median),[a,b]=alloc.map(s=>s.peak/2**20);
  const diff=100*(now/before-1),mem=100*(b/a-1);
  row([stock,w,format,scan?'escáner':'papel',flags.join('+')||'apagado',before,now,now-before,diff,a,b,mem,...timings.flat()]);
  return {before,now,diff,mem};
}
async function main(open) {
  const args=process.argv.slice(2),p=k=>args.find(s=>s.startsWith('--'+k+'='))?.split('=')[1];
  const flags=p('llaves')?.split(',')||Object.keys(P.F83);
  if(flags.some(x=>!Object.hasOwn(P.F83,x)))throw Error('Llave desconocida');
  row(['stock','w','formato','papel','llaves','base_ms','ahora_ms','Δms','%tiempo','MiBbase','MiBahora','%textura','serieBase','serieAhora']);
  for(const key of (p('stocks')||'RETRATO400').split(','))for(const format of (p('formatos')||'3').split(',').map(Number))for(const w of [1024,2560])
    await pair(open,key,w,format,flags,args.includes('--escaner'),+(p('bloques')||9));
}
if(require.main===module)run(main);
module.exports={memory,pair,warm};
