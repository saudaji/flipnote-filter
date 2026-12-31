'use strict';
// Carta sintética de diagnóstico reproducible. Parches de piel curva, cielo,
// contraluces nocturnos, sombra con detalle, hoja y miras. No hay posprocesado.
const {execFileSync}=require('node:child_process'),fs=require('node:fs'),path=require('node:path');
const {P,piel,encode,flags,evidencia}=require('./banco83.cjs');
const {camera}=require('./color83.cjs');
const {random}=require('./booleano83.cjs');
const sat=x=>Math.min(1,Math.max(0,x));
const mix=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*sat(t));
const tint=(a,k)=>a.map(x=>x*k);
const white=[255,255,255];
const W=480,H=432;
function scene(w=W,h=H) {
  // Los poros pertenecen a la escena. Un punto al azar en un disco
  // da E[x]=0 y Var[x]=r²/4, sin una onda que se confunda con el grano.
  const uniform=random(8307);
  const pore=()=>{
    let x,y;
    do {x=2*uniform()-1;y=2*uniform()-1} while(x*x+y*y>1);
    return 3.4*x;
  };
  const out=Buffer.alloc(3*w*h);
  const lamps=[[.13,.38,.064,[255,249,236]],[.68,.33,.108,white],[.84,.44,.031,[255,72,18]],
    [.3,.58,.025,[4,218,255]],[.5,.62,.023,[255,155,27]],[.78,.69,.018,[146,71,255]]];
  for(let j=0;j<h;j++)for(let i=0;i<w;i++) {
    const x=(i+.5)/w, y=(j+.5)/h, u=x*2%1, v=y*3%1;
    let c;
    if(y<1/3 && x<.5) {
      c=mix([74,67,64],[17,18,26],v);
      for(let k=0;k<3;k++) {
        const X=(u-.168-.332*k)/.155,Y=(v-.495)/.38;
        const z2=1-X*X-Y*Y;
        if(z2<0)continue;
        const z=Math.sqrt(z2), light=Math.max(0,.71*z-.56*X-.43*Y);
        const shine=49*Math.exp(-45*((X+.30)**2+(Y+.23)**2));
        const pores=pore();
        c=piel[k].map((b,h)=>b*(.21+.97*light**.68)+shine+pores+(2-h)*3*Y);
      }
    } else if(y<1/3) {
      c=mix([28,82,163],[181,214,239],v);
      const cloud=Math.max(0,1-((u-.23)/.27)**2-((v-.45)/.12)**2,1-((u-.39)/.21)**2-((v-.4)/.16)**2);
      c=mix(c,[246,247,250],Math.sqrt(cloud));
      if(v>.84+.04*Math.sin(u*23)+.032*Math.cos(u*55))c=[44,78,88];
    } else if(y<2/3 && x<.5) {
      c=mix([3,8,22],[45,47,60],v);
      const b=Math.floor(u*17);
      if(v>.53+.13*Math.sin(31*b))c=u*17%1>.38 && u*17%1<.52 && v*12%1>.7 ? [106,65,40] : [9,12,19];
      if(u>.06 && u<.09 && v>.38)c=[4,5,6];
      for(const [a,b,r,col] of lamps) {
        const d=Math.hypot((u-a)*1.667,v-b)/r;
        c=mix(c,col,6*(1-d));
      }
    } else if(y<2/3) {
      const m=3+62*u, a=.5+.5*Math.cos(64*Math.PI*u);
      c=tint([m*.89,m,m*1.14],v<.42 ? 1 : .7+.55*a);
      if(v>.69 && v<.94) c=tint([1,1,1],Math.floor(16*u)*4);
    } else if(x<.5) {
      c=mix([10,24,15],[95,130,69],v);
      for(let k=0;k<22;k++) {
        const dx=u*1.667-.16-.34*(k%5)-.09*Math.cos(k),dy=v-.01-.275*Math.floor(k/5);
        const t=1.3*Math.sin(k*10),X=(dx*Math.cos(t)+dy*Math.sin(t))/.28,Y=(-dx*Math.sin(t)+dy*Math.cos(t))/.123;
        if(Math.abs(Y)>1-X*X)continue;
        const rib=Math.exp(-((Math.sin(16*X-8*Math.abs(Y))/.27)**2));
        c=tint([64+18*Math.cos(k),110+24*Math.sin(k),39],.92+.34*Y+.09*rib+.42*Math.exp(-((Y/.046)**2)));
      }
    } else {
      const a=v<.42 ? (u>.49+(v-.2)*.06 ? 215 : 34) : v<.8 ? 118+83*Math.cos(151*Math.PI*u*u) : 255*u;
      c=[a,a,a];
    }
    for(let k=0;k<3;k++) out[(i+j*w)*3+k]=Math.round(255*sat(c[k]/255));
  }
  return out;
}
function pair(a,b,w=W,h=H) {
  const out=Buffer.alloc(6*w*h);
  for(let y=0;y<h;y++)for(const [k,buf] of [a,b].entries()) buf.copy(out,3*w*(2*y+k),3*w*y,3*w*(y+1));
  return out;
}
function jpeg(input,w,h,file) {
  const bytes=execFileSync('ffmpeg',['-loglevel','error','-f','rawvideo','-pix_fmt','rgb24','-s',w+'x'+h,'-i','-',
    '-frames:v','1','-vf','format=yuvj444p','-q:v','1','-f','image2pipe','-c:v','mjpeg','-'],{input,maxBuffer:32*1024*1024});
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,bytes);
}
const dest=(id,name='lamina.jpg')=>path.join(evidencia,'paquetes',id,name);
function save(id,old,now,w=W,h=H) {
  jpeg(pair(old,now,w,h),2*w,h,dest(id));
}
function dry(key,names,input=scene()) {
  const cam=camera(key,names,true), out=Buffer.alloc(input.length);
  const known=new Map();
  for(let i=0;i<input.length;i+=3) {
    const id=input.readUIntBE(i,3);
    if(!known.has(id))known.set(id,cam.pixel([input[i],input[i+1],input[i+2]]).map(c=>Math.round(255*encode(c))));
    out.set(known.get(id),i);
  }
  flags([]);
  return out;
}
if(require.main===module) {
  const [id,key,...names]=process.argv.slice(2);
  if(!P.STOCKS[key]||!/^F\d+-[a-z]$/.test(id)||names.some(k=>!Object.hasOwn(P.F83,k))) throw Error('Paquete película llaves');
  save(id,dry(key,[]),dry(key,names));
}
module.exports={scene,pair,save,jpeg,dest,W,H,dry};
