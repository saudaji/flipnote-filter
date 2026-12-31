'use strict';
// Ensayo independiente de amplitud y anchura. Cambiar solo la componente
// de luminosidad de la tabla de enlace, antes de su redondeo a media.
// No se toca la escena ni se modifica el programa que la revela.
const assert=require('node:assert/strict');
const {source,row,read,mean}=require('./banco83.cjs');
const {run}=require('./grafica83.cjs');
const {kit,flags,evaluate}=require('./cruce83.cjs');
const ref='c458db1',stock='VIVA50';
function profile(){
  const src=source('film',ref),m={exports:{}},values=[];
  const mark='const y = light(v);';
  assert.equal(src.split(mark).length,2);
  new Function('module','values',src.replace(mark,mark+'values.push(y);'))(m,values);
  const P=m.exports;
  for(const k of Object.keys(P.F83))P.F83[k]=true;
  const {coord}=P.printTable(P.prepare(stock),32,1,0,{half:true});
  assert.equal(values.length,32**3);
  return {values,coord,P};
}
function law(p,q,d){
  if(!p)return {s:0,a:0,light:v=>v};
  const n=p+q,s=p/n,u=s+Math.sqrt(s*(1-s)/(n-1));
  const f=t=>(t/s)**p*((1-t)/(1-s))**q;
  const a=(1-d)*u*(1-u)/((n*u-p)*f(u));
  return {s,a,light:v=>v<=.18||v>=1?v:v+.82*a*f((v-.18)/.82)};
}
function make({P,values,coord},l){
  const x=coord.slice();
  for(let i=0;i<values.length;i++)x[4*i+3]=P.toHalf(Math.sqrt(P.clamp(l.light(values[i]),0,1)));
  return Buffer.from(x.buffer);
}
async function change(page,buffer){
  await page.evaluate(b=>{
    const {gl}=B83;
    const data=Uint8Array.from(atob(b),c=>c.charCodeAt(0));
    gl.activeTexture(gl.TEXTURE11);
    if(!gl.getParameter(gl.TEXTURE_BINDING_3D))throw Error('Sin enlace');
    gl.texSubImage3D(gl.TEXTURE_3D,0,0,0,0,32,32,32,gl.RGBA,gl.HALF_FLOAT,new Uint16Array(data.buffer));
    if(gl.getError())throw Error('No se pudo aplicar el perfil');
  },buffer.toString('base64'));
}
async function gamma(page){
  const r=await page.evaluate(stock=>{
    const colors=[-5,-4,-3,-2,-1,0,1,2].map(filmKit.gray);
    const x=filmKit.patches(colors,{stock});
    return {codes:colors.map(c=>filmKit.toSrc(c[0])),x};
  },stock);
  const lum=r.x.map(mean);
  const ev=Math.log2(read(r.codes[6]/255)/read(r.codes[4]/255));
  const contrast=Math.log2(lum[6]/lum[4]);
  return [lum[4],lum[5],lum[6],ev,contrast/2,contrast/ev];
}
async function survey(open){
  const page=await open(ref),m=profile();
  const check=make(m,law(6,12,.6));
  assert.ok(Buffer.from(m.coord.buffer).equals(check),'la ley debe reproducir exactamente la luz de partida');
  await kit(page);
  const initial=await evaluate(page,'actual',flags,{part:'luces'});
  const first=await gamma(page);
  row(['p','q','d','a','s','Y−','Y0','Y+','EV','γ2','γ','J0','J7','J10','J7/J0','c0','c7','c10','piso','V0','V7','V10','N0','N7','N10','V255','piel','h','C']);
  const scan=[[6,12,.6],[0,0,1]];
  for(const p of [6,7,8,9,10,11,12,13,14,15,16,17,18]){
    for(const q of new Set([2*p,Math.round(1.75*p),Math.round(1.5*p)]))
      for(const d of [.5,.55,.6,.65,.7,.75])if(p!==6||q!==12||d!==.6)scan.push([p,q,d]);
  }
  for(const [p,q,d] of scan){
    const l=law(p,q,d);
    if(l.a>.07831)continue;
    await change(page,make(m,l));
    const g=await gamma(page),r=await evaluate(page,'ensayo',flags,{part:'luces'});
    if(p===6&&q===12&&d===.6){
      assert.deepEqual(r.row,initial.row);
      assert.deepEqual(g,first);
    }
    row([p,q,d,l.a,l.s,...g,...r.row.slice(0,18)]);
  }
  await change(page,check);
  assert.deepEqual(await gamma(page),first);
}
if(require.main===module)run(survey);
module.exports={gamma,survey,law};
