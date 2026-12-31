'use strict';
// F8. La elección de parejas depende de la aritmética del programa,
// antes de ver un solo píxel. También se ensayan retardos consecutivos.
const assert=require('node:assert/strict');
const {P,mean,row}=require('./banco83.cjs');
const {moments,corr,spectrum}=require('./estadistica83.cjs');
const {run,unpack,plates}=require('./grafica83.cjs');
const {W,H,scene,pair}=require('./lamina83.cjs');
const F=Math.fround,span=211*1.37,hour=24*3600;
const seed=(m,a)=>F((m*a%1)*span);
const tags=[1.1,17.7,53.3,109.1,151.3,193.7];
const bucket=(x,d)=>Math.floor(F(F(F(x+F(d))+F(37.3))*1009));
function aliases(a,n=hour*24) {
  let translated,collision,quantized,simultaneous;
  const frac=new Map(),seen=new Map(),single=new Map();
  const heads=new Uint32Array(350000),next=new Uint32Array(n);
  for(let j=0;j<n;j++) {
    const y=seed(j,a);
    if(!collision){
      if(seen.has(y))collision=[seen.get(y),j,y];else seen.set(y,j);
    }
    if(!translated && j<2*hour){
      const f=y%1,list=frac.get(f)||[];
      for(const i of list){
        const x=seed(i,a),d=y-x;
        if(d && Math.abs(d)<=64){translated=[i,j,d,x,y];break}
      }
      list.push(j);frac.set(f,list);
    }
    if(!quantized){
      const k=Math.floor(F(1009*y));
      if(single.has(k))quantized=[single.get(k),j,k];else single.set(k,j);
    }
    if(!simultaneous){
      const k=bucket(y,tags[0]);
      for(let p=heads[k];p;p=next[p-1]){
        const x=seed(p-1,a);
        if(tags.every(d=>bucket(x,d)===bucket(y,d))){
          simultaneous=[p-1,j,...tags.map(d=>bucket(y,d))];break;
        }
      }
      next[j]=heads[k];heads[k]=j+1;
    }
  }
  return {a,n,collision:collision||null,translated,quantized,simultaneous};
}
function pairs() {
  return [0.6180339887498949,0.41421356237309515].map(a=>aliases(a));
}
// Usar la cámara completa. El reloj solo se sustituye en los ensayos de
// instantes discretos; la toma con códec usa el reloj real.
async function frames(page,{names=[],stock='RETRATO400',w=384,h=288,format=3,shutter=false,grain=true,
  times=[0],input=null,side=128,x=0,y=0,wide=[],checkReel=false,origin=0,paper=1,resplandor=0}={}){
  const a=await page.evaluate(async ({names,stock,format,w,h,shutter,grain,times,input,side,x,y,wide,checkReel,origin,paper,resplandor})=>{
    const {film,gl,canvas,from,set,pack}=B83;
    set(names);window.camMode='video';window.flipToma={activa:1,tope:0};
    film.set({format,grain,paper,shutter,resplandor});film.forgetMotion();await film.ready(stock,0,paper);
    const p=input?from(w,h,input):canvas(w,h),ctx=canvas(w,h).getContext('2d',{willReadFrequently:true});
    if(!input){const a=p.getContext('2d');a.fillStyle='rgb(118,118,118)';a.fillRect(0,0,w,h)}
    const grab=m=>{const n=wide.includes(m)?256:side;return pack(n?ctx.getImageData(((w-n)>>1)+x,((h-n)>>1)+y,n,n).data:ctx.getImageData(0,0,w,h).data)};
    let clock=0;
    Object.defineProperty(performance,'now',{value:()=>clock,configurable:true});
    try {
      return times.map(time=>{
        const m=Number.isInteger(time)?time:time.m,at=m*1000/24;
        clock=origin+(time.visor?m*42:at);
        const o=time.visor?{}:time.still?{path:'capture',polvoSeed:time.polvoSeed}:{path:'capture',motion:true,now:at};
        const render=options=>{
          if(!renderFilm(p,w,h,ctx,false,stock,{outW:w,outH:h,...options}))throw Error('renderFilm');
          const state=film.state();
          if(!state.frame||state.failed||state.tier||state.scale!==1||gl.getError())throw Error(JSON.stringify(state));
          return state;
        };
        const a=render(o),v=grab(m);
        if(o.motion && a.cine.m!==m)throw Error('m solicitado '+m+' recibido '+a.cine.m);
        if(checkReel&&o.motion){
          clock+=5;render({});if(v!==grab(m))throw Error('Visor y rollo difieren '+m);
        }
        return {v,m,gate:a.gate,amount:a.amount,size:a.size};
      });
    } finally {delete performance.now}
  },{names,stock,format,w,h,shutter,grain,times,input:input?.toString('base64'),side,x,y,wide,checkReel,origin,paper,resplandor});
  return a.map(({v,...r})=>({...r,rgb:unpack(v)}));
}
function luma(a,n=128,dx=0,dy=0,w=Math.sqrt(a.length/3),h=w){
  const v=new Float64Array(n*n),x=((w-n)>>1)+dx,y=((h-n)>>1)+dy;
  assert.ok(Math.min(x,y)>=0 && x+n<=w && y+n<=h);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const k=3*(w*(j+y)+i+x);
    v[j*n+i]=.2126*a[k]+.7152*a[k+1]+.0722*a[k+2];
  }
  return v;
}
function axes(a,n=128){
  const r=new Float64Array(n),c=new Float64Array(n);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){r[j]+=a[j*n+i]/n;c[i]+=a[j*n+i]/n}
  return [moments(r).sd,moments(c).sd];
}
const stats=v=>[mean(v),moments(v).sd,Math.min(...v),Math.max(...v)];
function analyze(list,label='cine',raw=false) {
  const a=list.map(r=>luma(r.rgb)),m=a.map(moments),ab=a.map(v=>axes(v)),q=a.map(v=>spectrum(v,128));
  const links=a.slice(1).map((v,i)=>corr(a[i],v)),g=list.map(r=>r.gate?.ev||0);
  const dup=list.filter((r,i)=>list.slice(0,i).some(k=>k.rgb.equals(r.rgb))).length;
  const same=m.length-new Set(m.map(r=>r.sd)).size;
  if(raw)list.forEach((r,i)=>row(['cuadro',label,r.m,g[i],r.amount,m[i].mean,m[i].sd,links[i-1]??'',...ab[i],...q[i]]));
  const y=stats(m.map(v=>v.mean)),sd=stats(m.map(v=>v.sd)),link=stats(links);
  const band=ab.map(([x,y])=>x/y);
  const ratio=Math.sqrt(mean(ab.map(([x])=>x*x))/mean(ab.map(([,v])=>v*v)));
  const ev=Math.max(...g)-Math.min(...g);
  row(['serie',label,a.length,dup,same,ev,...y,...sd,...link,ratio,Math.min(...band),Math.max(...band),
    ...q[0].map((_,i)=>mean(q.map(v=>v[i])))]);
  return {label,dup,same,ev,y,sd,link,ratio};
}
async function testPairs(open,flags,def,raw=false,full=true){
  const results=[];
  for(const [stock,pos] of [['BNCLASICO400',0],['RETRATO400',1]]){
    const page=await open(),names=flags;
    const {translated:t,simultaneous:s,quantized:q}=def[pos];
    const tests=pos?[[q[0],q[1],0],[s[0],s[1],0],[0,1136689,0],t]:[t];
    const steps=full?(pos?240:96):12;
    const ix=Array.from(new Set([...Array.from({length:steps},(_,i)=>i),...tests.flatMap(r=>r.slice(0,2))])).sort((a,b)=>a-b);
    const label=(flags.join(',')||'base')+'/'+stock;
    const visor=await frames(page,{stock,names,times:[{m:1,visor:true},{m:212,visor:true}]});
    const same=visor[0].rgb.equals(visor[1].rgb),r=corr(...visor.map(a=>luma(a.rgb)));
    row(['visor',label,1,212,same,r]);
    const filter=ix.filter(i=>i>=steps);
    const seq=await frames(page,{stock,names,wide:[t[0]],times:ix.slice(0,steps),checkReel:true});
    const series=analyze(seq,label+'/3',raw);
    const lags=await frames(page,{stock,names,wide:[t[0]],times:filter});
    const map=new Map([...seq,...lags].map(a=>[a.m,a.rgb]));
    const rs=tests.map(([i,j,d])=>{
      // El primer cuadro se toma algo mayor si se va a buscar un traslado.
      const a=map.get(i),b=map.get(j),size=128;
      const rho=corr(luma(a),luma(b)),shift=corr(luma(a,size,d,-d),luma(b,size));
      row(['par',label,i,j,d,rho,shift,size]);
      return shift;
    });
    results.push({same,r,series,rs});
    await page.close();
  }
  return results;
}
async function testFormats(open,names,raw=false,full=true) {
  const page=await open(),results=[];
  let m=500;
  for(const [stock,formats] of [['RETRATO400',full?[0,1,2,3,4,5]:[0,3]],['BNCLASICO400',full?[0,3]:[3]]]){
    for(const format of formats){
      const times=Array.from({length:full?96:12},(_,i)=>m+i);
      const seq=await frames(page,{names,stock,format,times,shutter:true,checkReel:true});
      results.push(analyze(seq,(names.join(',')||'base')+'/'+stock+'/obturador/'+format,raw));
      m+=150;
    }
  }
  await page.close();return results;
}
async function plate(open,names){
  const images=[];
  for(const opts of [names.filter(k=>k!=='video'),names]){
    const page=await open(),w=W,h=H;
    const [v]=await frames(page,{names:opts,w,h,side:0,times:[1337],shutter:true,input:scene()});
    images.push(v.rgb);await page.close();
  }
  plates('F8-a',pair(...images),W*2,H);
}
if(require.main===module){
  const args=process.argv.slice(2),def=pairs(),raw=args.includes('--detalle'),full=!args.includes('--breve');
  for(const d of def)console.log('aritmetica',JSON.stringify(d));
  if(args.includes('--gpu'))run(async open=>{
    const all=Object.keys(P.F83);
    const groups=args.find(a=>a.startsWith('--grupos='))?.slice(9).split(',')||['base','previa','sola','todo'];
    const flags={base:[],previa:all.filter(k=>k!=='video'),sola:['video'],todo:all};
    row(['serie','llaves/película/formato','N','repite','mismaDE','rangoEV','Y','DE(Y)','minY','maxY','sig','DE(sig)','minSig','maxSig','rho1','DE(rho1)','minRho','maxRho','fila/col','minFC','maxFC','P0…8']);
    for(const g of groups){
      await testPairs(open,flags[g],def,raw,full);
      if(g==='todo'||g==='previa')await testFormats(open,flags[g],raw,full);
    }
    if(args.includes('--lamina'))await plate(open,all);
  });
}
module.exports={aliases,pairs,frames,luma,axes,stats,analyze,testPairs,testFormats,plate};
