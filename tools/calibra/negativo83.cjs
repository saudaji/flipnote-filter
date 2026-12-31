'use strict';
// El negativo se observa con el programa que acaba de dibujar el motor.
// Se lee primero el resultado ordinario de 8 bits. Repetir las mismas
// cuatro esquinas con todas las texturas y uniformes intactos contra FP32.
const {P,keys,flags,row}=require('./banco83.cjs');
const {geometry}=require('./geometria83.cjs');
const {atN,aggregate,parts,densidades}=require('./booleano83.cjs');
const {parameters,deviation}=require('./grano83.cjs');
const {run}=require('./grafica83.cjs');
const all=Object.keys(P.F83);
function both({w,h,side,names,stock,format,exposures,seed,live,push,code,zero}){
  const {set,canvas,develop,gl}=B83;
  if(!gl.getExtension('EXT_color_buffer_float'))throw Error('El control requiere flotantes');
  set(names);
  const src=canvas(w,h),ctx=src.getContext('2d');
  ctx.fillStyle='rgb('+[code,code,code]+')';ctx.fillRect(0,0,w,h);
  const rb=gl.createRenderbuffer(),fb=gl.createFramebuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER,rb);
  gl.renderbufferStorage(gl.RENDERBUFFER,gl.RGBA32F,w,h);
  gl.bindRenderbuffer(gl.RENDERBUFFER,null);gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.RENDERBUFFER,rb);
  if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Destino incompleto');
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  const size=side*side,N=4*size,x=(w-side)>>1,y=(h-side)>>1;
  const clean=new Float32Array(N),floating=new Float32Array(N),bytes=new Uint8Array(N);
  function read(ev,grain,out){
    develop(src,{stock,mode:1,ev,format,grain,seed,paper:1,live,push});
    if(gl.getParameter(gl.FRAMEBUFFER_BINDING)!==null)throw Error('No es la pasada final');
    const p=gl.getParameter(gl.CURRENT_PROGRAM);
    if(gl.getUniform(p,gl.getUniformLocation(p,'uMode'))!==1)throw Error('Modo de diagnóstico incorrecto');
    if(grain)gl.readPixels(x,y,side,side,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
    gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    gl.readPixels(x,y,side,side,gl.RGBA,gl.FLOAT,out);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    if(gl.getError()||out[3]!==1)throw Error('Réplica de lectura ausente');
  }
  const stats=(s,t,q,r,origin)=>{
    const a=s/size,v=Math.max(0,t/size-a*a),d=Math.sqrt(v);
    return [a+origin,d,d?(q/size-3*a*v-a**3)/d**3:0,d?(r/size-4*a*q/size+6*a*a*v+3*a**4)/v**2-3:0];
  };
  const result=exposures.map(ev=>{
    read(ev,false,clean);read(ev,true,floating);
    return [0,1,2].map(c=>{
      // κ puede estar 17 órdenes por debajo del cuarto momento bruto.
      const origin=zero?0:clean[c];
      let q=0,v=0,s=0,t=0,j=0,k=0,u=0,z=0,a=0,b=0,d=0,e=0,sq=0,worst=0,diff=0;
      for(let i=c;i<N;i+=4){
        const m=clean[i]-origin,f=floating[i]-origin,g=bytes[i]/255-origin,dev=f-m;
        q+=m;v+=m*m;s+=f;t+=f*f;j+=f**3;k+=f**4;
        u+=g;z+=g*g;a+=g**3;b+=g**4;d+=dev;e+=dev*dev;
        const delta=Math.abs(floating[i]*255-bytes[i]);sq+=delta*delta;worst=Math.max(worst,delta);
        if(Math.round(floating[i]*255)!==bytes[i])diff++;
      }
      return {q:q/size+origin,v:Math.sqrt(Math.max(0,v/size-(q/size)**2)),f:stats(s,t,j,k,origin),b:stats(u,z,a,b,origin),
        sub:Math.sqrt(Math.max(0,e/size-(d/size)**2)),round:Math.sqrt(sq/size),worst,diff};
    });
  });
  gl.deleteFramebuffer(fb);gl.deleteRenderbuffer(rb);
  return result;
}
function tab(tab,c,x,u){
  const i=P.clamp((x-tab.x0)/(tab.x1-tab.x0),0,1)*(tab.n-1);
  const j=Math.min(tab.n-2,Math.floor(i)),a=4*j+c;
  return (tab.noise[a]+(i-j)*(tab.noise[a+4]-tab.noise[a]))/u;
}
// Integración sin sustraer el piso empírico del sensor.
function integer(q,p,span=8192){
  let m=0,s=0;
  for(let i=-span;i<=span;i++){
    const z=8*i/span,w=Math.exp(-z*z/2)*8/(span*Math.sqrt(2*Math.PI));
    const n=Math.round(255*P.clamp(q+deviation(p,z),0,1))/255-q;
    m+=w*n;s+=w*n*n;
  }
  return Math.sqrt(Math.max(0,s-m*m));
}
function report(f,t,c,s,u,coef){
  const q=P.clamp(s.q,1e-10,1-1e-10),x=atN(f,q,c),a=P.grainArea(f);
  const ages=parts(f,q,c).map(h=>a*h.area);
  const ref=aggregate(f,u,q,c,coef,ages),law=P.coverage(f,c,x,u),old=tab(t,c,x,u);
  const nominal=a===1?ref:aggregate(f,u,q,c,coef);
  const quant=integer(q,parameters(f,c,x,u));
  const ratio=sd=>sd/ref.sd-1;
  return [s.q,s.v,ref.sd,nominal.sd,old,law.sd,s.f[1],s.sub,s.b[1],quant,ratio(old),ratio(law.sd),ratio(s.f[1]),
     ratio(s.sub),ratio(s.b[1]),s.b[1]/nominal.sd-1,255*(s.b[1]-quant),s.round,s.worst,s.diff,
     s.f[0],s.b[0],ref.skew,s.f[2],s.b[2],s.f[3],s.b[3],x,a];
}
const header=['ref','perfil','grupo','mm','w','canal','n_obj_G','EV','u','n0','σ0','σMCint','σNom','σtabla','σley','σ32','σresta','σ8','σ8teo',
  'δtabla','δley','δ32','δresta','δ8','δ8nom','err8codigo','rms_red','max_red','dif_red','μ32','μ8','gRef','g32','g8','k32','k8','x','área'];
async function main(open){
  const args=process.argv.slice(2),get=(k,d)=>args.find(x=>x.startsWith('--'+k+'='))?.split('=')[1]||d;
  const num=(k,d)=>get(k,d).split(',').map(Number);
  const stocks=get('stocks',keys.join(',')).split(','),code=+get('codigo',118),push=+get('push',0),side=+get('lado',256);
  const ref=process.env.FILM_REF83||'actual',page=await open(ref);
  const {coef}=geometry(10);
  row(header);
  for(const group of get('grupos','todo').split(',')){
    const names=group==='todo'?all:group==='sola'?['grano']:group==='sin'?all.filter(x=>x!=='grano'):[];
    flags(names);
    for(const stock of stocks){
      const f=P.prepare(stock,{calibracion:'normal',push}),t=P.curveTable(f);
      const fractions=num('n',densidades.join(',')),exp=num('ev','0');
      const isEV=args.some(x=>x.startsWith('--ev='));
      const exposures=isEV?exp:fractions.map(v=>atN(f,v,1)/Math.log10(2)+push-Math.log2(f.E[1].reduce((s,z)=>s+z,0)));
      for(const format of num('formatos','3'))for(const w of num('anchos','1024')){
        const h=args.includes('--entero')?Math.round(.75*w):Math.max(side,Math.min(384,Math.round(.75*w)));
        const mm=P.FORMATS[format].mm,u=mm*1000/w,live=w<2560;
        const data=await page.evaluate(both,{w,h,side,names,stock,format,exposures,seed:+get('semilla',7.31),live,push,code,zero:args.includes('--origen-cero')});
        data.forEach((sample,k)=>sample.forEach((s,c)=>row([ref,stock,group,mm,w,'RGB'[c],isEV?'':fractions[k],exposures[k],u,...report(f,t,c,s,u,coef)])));
      }
    }
  }
  flags([]);
}
if(require.main===module)run(main);
module.exports={both,tab,integer,report,main,header};
