'use strict';
// 07.4. La entrada previa se conserva exactamente bajo su revisión. La
// contraprueba lisa y la lectura del poro se limitan al instrumento.
const assert=require('node:assert/strict'),{createRequire}=require('node:module');
const {execFileSync}=require('node:child_process'),fs=require('node:fs');
const {P,base,row,root}=require('../tools/calibra/banco83.cjs');
const {fft,moments}=require('../tools/calibra/estadistica83.cjs');
const {scene,pair}=require('../tools/calibra/lamina83.cjs');
const {crop}=require('../tools/calibra/dosis83.cjs');
const {run,unpack,plates}=require('../tools/calibra/grafica83.cjs');
const path=require.resolve('../tools/calibra/lamina83.cjs');
const prior=execFileSync('git',['show','937df62:tools/calibra/lamina83.cjs'],{cwd:root,encoding:'utf8'});
const after=fs.readFileSync(path,'utf8');
function probe(source,flat=false){
  const m={exports:{}},values=[];
  assert.equal(source.split('const pores=').length,2);
  const code=source.replace(/const pores=([^;]+);/,flat?'const pores=0;':'const pores=$1; values.push(pores);');
  require('node:vm').runInThisContext('(function(require,module,values){'+code+'\n})')(createRequire(path),m,values);
  return (w,h)=>{values.length=0;return {rgb:m.exports.scene(w,h),values:values.slice()}};
}
const former=probe(prior),clean=probe(prior,true),present=probe(after);
function peak(a,n){
  const b=new Float64Array(n*n);
  for(let i=0;i<n;i++)fft(a,b,n,i*n,1);
  for(let i=0;i<n;i++)fft(a,b,n,i,n);
  let p=0,ix=0,sum=0;
  for(let k=1;k<a.length;k++){
    const q=a[k]**2+b[k]**2;
    sum+=q;
    const v=(2*(k%n)%n||2*Math.floor(k/n)%n)?2*q:q;
    if(v>p){p=v;ix=k}
  }
  return [p/sum,ix%n,Math.floor(ix/n)];
}
function measure(rgb,flat,w,h){
  const n=2**Math.floor(Math.log2(.09*w)),a=new Float64Array(n*n);
  const x=Math.round(.25*w)-n/2,y=Math.round(.165*h)-n/2;
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const k=3*((y+j)*w+x+i)+1;a[j*n+i]=rgb[k]-flat[k];
  }
  return [n,...peak(a,n)];
}
function check(){
  row(['ancho','alto','carta','muestras','media','σ','mín','máx','N','pico','x','y','fuera']);
  const failures=[];
  for(const [w,h]of [[480,432],[1024,768],[2560,1920]]){
    const a=former(w,h),b=present(w,h),f=clean(w,h);
    let outside=0;
    assert.ok(b.rgb.equals(scene(w,h)));
    for(let i=0;i<w*h;i++){
      const x=(i%w+.5)*2/w,y=(Math.floor(i/w)+.5)*3/h;
      if([0,1,2].some(k=>((x-.168-.332*k)/.155)**2+((y-.495)/.38)**2<=1))continue;
      for(let c=0;c<3;c++)outside+=+(a.rgb[3*i+c]!==b.rgb[3*i+c]);
    }
    for(const [id,{rgb,values}]of [['antes',a],['ahora',b]]){
      const {mean,sd}=moments(values),p=measure(rgb,f.rgb,w,h);
      const min=values.reduce((s,x)=>Math.min(s,x),Infinity),max=values.reduce((s,x)=>Math.max(s,x),-Infinity);
      row([w,h,id,values.length,mean,sd,min,max,...p,outside]);
      if(id==='antes'?p[1]<=.08:p[1]>=.02||Math.abs(mean)>=.06||Math.abs(sd/1.7-1)>=.03||outside||max>3.4||min< -3.4)failures.push([w,id]);
    }
  }
  assert.deepEqual(failures,[]);
}
async function show(open){
  const ref=await open(base),page=await open('937df62'),all=Object.keys(P.F83);
  for(const [width,height]of [[1024,768],[2560,1920]]){
    const initial=former(width,height).rgb.toString('base64'),now=scene(width,height).toString('base64');
    const opts={format:3,grain:true,live:width===1024,paper:1,seed:7.31};
    const zones=[[.252,.156],[.664,.153],[.337,.47],[.824,.487],[.226,.837],[.789,.861]],w=200,h=112;
    const load=(q,src)=>q.evaluate(({src,width,height})=>{B83.chart=B83.from(width,height,src)},{src,width,height});
    const shot=async (q,stock='RETRATO400')=>unpack(await q.evaluate(crop,{opts:{...opts,stock},names:q===ref?[]:all,w,h,zones}));
    const save=(a,b,stem)=>plates('F10-e',pair(a,b,2*w,3*h),4*w,3*h,stem);
    await load(page,initial);
    const old=await shot(page);
    await load(page,now);
    save(old,await shot(page),width===2560?'lamina':'poros-1024');
    await load(ref,now);
    for(const stock of ['RETRATO400','OCASO400','BNCLASICO400'])
      save(await shot(ref,stock),await shot(page,stock),stock+'-'+width);
  }
}
if(require.main===module){
  check();
  if(process.argv.includes('--gpu'))run(show);
}
module.exports={check,show,peak};
