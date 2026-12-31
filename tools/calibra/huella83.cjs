'use strict';
// MTF efectiva de la reducción de foto a visor. Impulso bipolar de una
// columna en 23 posiciones y dos fases (5/2). El ruido no usa ese impulso.
const {row}=require('./banco83.cjs');
const {run}=require('./grafica83.cjs');
function response() {
  const {canvas}=B83,src=canvas(2560,1920),out=canvas(1024,768);
  const s=src.getContext('2d'),d=out.getContext('2d');
  const reduce=()=>{d.imageSmoothingQuality='high';d.drawImage(src,0,0,1024,768)};
  s.fillStyle='rgb(128,128,128)';s.fillRect(0,0,2560,1920);
  for(let j=-10;j<=12;j++){
    const y=80*(j+10);
    s.fillStyle='rgb(255,255,255)';s.fillRect(1280+j,y,1,40);
    s.fillStyle='rgb(1,1,1)';s.fillRect(1280+j,y+40,1,40);
  }
  reduce();
  const pixels=d.getImageData(512,0,2,768).data;
  const h=[0,1].map(x=>Array.from({length:23},(_,i)=>(pixels[4*(x+2*(32*i+8))]-pixels[4*(x+2*(32*i+24))])/254));
  const im=s.createImageData(2560,1920),z=new Float32Array(2561*1921);
  let k=83563;
  for(let i=0;i<z.length;i++){k^=k<<13;k^=k>>>17;k^=k<<5;z[i]=(k>>>31)?-1:1}
  const target=[0,.125,.25,.45],sigma=[];
  for(let j=0;j<4;j++){
    const r=target[j],t=2*r/(1+Math.sqrt(1-4*r*r)),w=32/(1+t*t);
    let sy=0,v=0;
    for(let y=j*480;y<480*(j+1);y++)for(let x=0;x<2560;x++){
      const p=x+y*2561,i=4*(x+y*2560),a=128+Math.round(w*(z[p]+t*(z[p+1]+z[p+2561]+t*z[p+2562])));
      im.data[i]=im.data[i+1]=im.data[i+2]=a;im.data[i+3]=255;
      sy+=a;v+=a*a;
    }
    sigma.push(Math.sqrt((v-sy*sy/(2560*480))/(2560*480)));
  }
  s.putImageData(im,0,0);reduce();
  const img=d.getImageData(0,0,1024,768).data;
  return {h,target,ratio:target.map((_,j)=>{
    let s=0,v=0,n=0;
    for(let y=j*192+8;y<192*(j+1)-8;y++)for(let x=8;x<1016;x++){
      const q=img[(x+1024*y)*4];s+=q;v+=q*q;n++;
    }
    return Math.sqrt((v-s*s/n)/n)/sigma[j];
  })};
}
const conv=(x,y)=>{
  const z=Array(x.length+y.length-1).fill(0);
  for(let i=0;i<x.length;i++)for(let j=0;j<y.length;j++)z[i+j]+=x[i]*y[j];
  return z;
};
const square=x=>x.reduce((s,v)=>s+v*v,0);
function gain(h,r=0) {
  const t=2*r/(1+Math.sqrt(1-4*r*r));
  return h.reduce((v,a)=>v+square(conv(a,[1,t]))/(1+t*t),0)/h.length;
}
// La señal lineal ve .5δ+.5K. K integra círculos de radio proporcional al lado,
// con desplazamiento fraccionario bilineal. Las unidades son puntos de foto.
function paper(d=2560*.00055) {
  const k=Math.ceil(d),m=2*k+1,A=Array.from({length:m},()=>Array(m).fill(0));
  const add=(x,y,w)=>{
    const i=Math.floor(x+k),j=Math.floor(y+k);
    for(let a=i;a<=Math.ceil(k+x);a++)for(let b=j;b<=Math.ceil(k+y);b++)
      A[b][a]+=w*(1-Math.abs(x+k-a))*(1-Math.abs(y+k-b));
  };
  add(0,0,.68);
  for(const s of [-1,1]){
    add(d*s,0,.055);add(0,d*s,.055);
    for(const t of [-1,1])add(.7071*d*s,.7071*d*t,.025);
  }
  return A;
}
function spread(h,kernel,r=0) {
  const t=2*r/(1+Math.sqrt(1-4*r*r)),d=kernel.length;
  let ss=0;
  for(const a of h)for(const b of h){
    const x=conv(a,[1,t]),y=conv(b,[1,t]);
    const p=Array.from({length:x.length+d-1},()=>Array(y.length+d-1).fill(0));
    for(let i=0;i<x.length;i++)for(let j=0;j<y.length;j++)for(let u=0;u<d;u++)for(let v=0;v<d;v++)
      p[i+u][j+v]+=x[i]*y[j]*kernel[u][v]/(1+t*t);
    ss+=square(p.flat());
  }
  return Math.sqrt(ss)/h.length;
}
// Desempate de 8 bits, misma ruta que en la reducción de fotografía.
function rounding(){
  const {canvas}=B83,p=canvas(2560,1920),q=canvas(1024,768);
  const cx=p.getContext('2d'),ctx=q.getContext('2d'),im=cx.createImageData(p.width,p.height);
  const entries=[],levels=[8,16,18,19,21,22,23,24,32,64,96,118,160,192,224,246];
  let seed=8013;
  function rand(){seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)%7-3}
  for(let j=0;j<768;j++)for(let i=0;i<1024;i++){
    const center=levels[j%levels.length],x=Math.floor(2.5*i+.75),y=Math.floor(2.5*j+.75);
    const u=i&1?1:3,v=j&1?1:3;
    let s=0;
    for(let b=0;b<2;b++)for(let a=0;a<2;a++) {
      const val=center+rand(),idx=4*(x+a+(y+b)*p.width);
      im.data[idx]=im.data[idx+1]=im.data[idx+2]=val;im.data[idx+3]=255;
      s+=val*(a?u:4-u)*(b?v:4-v);
    }
    entries.push(s);
  }
  cx.putImageData(im,0,0);ctx.imageSmoothingQuality='high';ctx.drawImage(p,0,0,1024,768);
  const data=ctx.getImageData(0,0,1024,768).data;
  const out=levels.map(x=>[x,0,0,0,0,0,0,0]);
  entries.forEach((s,i)=>{
    const v=data[i*4],q=s>>4,r=out[(i>>10)%levels.length];
    if(s%16===8){r[1]++;r[2]+=v>q;r[3]+=v===(q+(q&1));}
    else {r[4]++;r[5]+=v!==Math.round(s/16)}
    r[6]+=v-s/16;
    rand();r[7]+=Math.floor(s/16+(seed<0?.46875:.53125))-s/16;
  });
  return out;
}
async function main(open){
  const page=await open();
  if(process.argv.includes('--redondeo')){
    row(['centro','empates','arriba','par','otros','distintos','sesgo','simétrico']);
    for(const [x,n,u,e,m,d,s,t] of await page.evaluate(rounding))row([x,n,u/n,e/n,m,d,s/(n+m),t/(n+m)]);
    return;
  }
  const {h,target,ratio}=await page.evaluate(response);
  for(let i=0;i<h.length;i++)row(['respuesta',i,h[i].reduce((s,v)=>s+v),...h[i]]);
  row(['ρ','ruido','predicción','diferencia%','papel','papel+reducción','foto/visor señal blanca','sin papel']);
  for(let i=0;i<4;i++){
    const r=target[i],sd=gain(h,r),ph=spread(h,paper(),r);
    row([r,ratio[i],sd,100*(ratio[i]/sd-1),spread([[1]],paper(),r),ph,2.5*ph,2.5*sd]);
  }
}
if(require.main===module)run(main);
module.exports={response,gain,paper,spread,conv,square};
