'use strict';
// Cuantificar qué ajustes se consultan y cuáles llegan a los píxeles.
// La intervención vive únicamente dentro del contexto de la prueba.
const assert=require('node:assert/strict');
const {P,row,keys,engine}=require('../tools/calibra/banco83.cjs');
const {run,plates,render}=require('../tools/calibra/grafica83.cjs');
const {scene,W,H,pair}=require('../tools/calibra/lamina83.cjs');
const {metrics}=require('../tools/calibra/textura83.cjs');
const before='8afd424',all=Object.keys(P.F83);
async function loadTier(tier){
  const {film,canvas,set}=B83;set(['grano']);
  film.set({format:0,grain:true,shutter:false});
  await film.ready('RETRATO400');
  // pace decide cuándo deja de dibujar cristal por cristal. Se le
  // entregan 91 intervalos de 50 ms por nivel, sin esperar al reloj real.
  let next;
  const prev=window.requestAnimationFrame;
  window.requestAnimationFrame=fn=>{next=fn;return 1};
  Object.defineProperty(performance,'now',{configurable:true,value:()=>1000});
  try{
    renderFilm(canvas(192,144),192,144,canvas(192,144).getContext('2d'),false,'RETRATO400',{});
    for(let k=1;k<=tier*91;k++)next(50*k);
    return film.state().tier;
  } finally {window.requestAnimationFrame=prev;delete performance.now}
}
async function trial({stock,format,names,grain,timed}){
  const {film,physics:p,canvas,read,set,pack,gl}=B83;
  const w=1024,h=768,src=canvas(w,h),ctx=src.getContext('2d'),out=canvas(w,h).getContext('2d');
  ctx.fillStyle='rgb(118,118,118)';ctx.fillRect(0,0,w,h);
  set(names);
  film.set({format,grain,shutter:false});
  await film.ready(stock);
  const {tieOf,csfOf,cloudOf,NUBE}=p,values=[];
  Object.defineProperty(performance,'now',{configurable:true,value:()=>12800});
  try{
    for(const skip of ['normal','TIE','CSF','NUBE']){
      const calls=[0,0,0];
      p.tieOf=s=>{calls[0]++;return skip==='TIE'&&s.kind!=='mono'?0:tieOf(s)};
      p.csfOf=s=>{calls[1]++;return skip==='CSF'&&s.kind!=='mono'?[1,1]:csfOf(s)};
      p.cloudOf=s=>{calls[2]++;return cloudOf(s)};
      p.NUBE=skip==='NUBE'?{...NUBE,fuerza:0}:NUBE;
      let buf;
      if(timed){
        if(!renderFilm(src,w,h,out,false,stock,{}))throw Error('visor');
        buf=out.getImageData(w/2-64,h/2-64,128,128).data;
      }else{
        const {data}=read(src,{stock,grain,format,seed:7.31,live:true});
        buf=new Uint8Array(4*128*128);
        for(let j=0;j<128;j++){
          const i=4*((h/2-64+j)*w+w/2-64);
          buf.set(data.subarray(i,i+512),j*512);
        }
      }
      if(gl.getError()||film.state().failed)throw Error('GL');
      values.push({skip,calls,bytes:pack(buf)});
    }
  }finally{Object.assign(p,{tieOf,csfOf,cloudOf,NUBE});delete performance.now}
  return values;
}
async function controls(open){
  const ref=process.env.FILM_REF83||'actual';
  row(['perfil','grupo','tier','formato','grano','TIE','CSF','NUBE','píxelesT','píxelesC','píxelesN','σY','σab','σY-T','σab-T','σY-C','σab-C','σY-N','σab-N']);
  const misses=[];
  for(const tier of [0,1,2]){
    const page=await open(ref);
    assert.equal(await page.evaluate(loadTier,tier),tier);
    const groups=tier?{todo:all}:{base:[],grano:['grano'],todo:all,reloj:all};
    for(const [group,names] of Object.entries(groups))
      for(const stock of tier?['RETRATO400','VIVA50']:['RETRATO400','CINE500T','VIVA50','BNCLASICO400'])
        for(const format of tier?[0,1]:[0,1,2,3,4,5])
          for(const grain of tier||format!==3?[true]:[true,false]){
            const values=await page.evaluate(trial,{stock,format,names,grain,timed:group==='reloj'});
            const channels=values.map(v=>Buffer.from(v.bytes,'base64'));
            const pixels=channels.slice(1).map(v=>{
              let changed=0;
              for(let i=0;i<v.length;i+=4)changed+=+(channels[0].readUInt32LE(i)!==v.readUInt32LE(i));
              return changed;
            });
            const levels=channels.map(buf=>metrics(buf,128,false)).flatMap(m=>[m.y.sd,m.c]);
            const calls=values[0].calls;
            row([stock,group,tier,format,+grain,...calls,...pixels,...levels]);
            const use=names.includes('grano'),small=P.FORMATS[format].small;
            if(use&&(!small||!grain)){
              assert.deepEqual(pixels,[0,0,0]);
              if(calls.some(Boolean))misses.push([stock,format,group]);
            }
            if(stock!=='BNCLASICO400'&&grain){
              if(!small&&!use)assert.ok(pixels.every(v=>v>.1*128**2));
              if(small)assert.ok(pixels[0]>0&&pixels[1]>0&&(tier<2?pixels[2]===0:pixels[2]>.5*128**2));
              if(small&&tier<2&&use&&calls[2])misses.push([stock,format,group]);
            }
          }
    await page.close();
  }
  row(['usos innecesarios',misses.length,...misses.slice(0,2)]);
  assert.equal(misses.length,0);
}
async function equality(open){
  // Imagen histórica antes y después de retirar envíos. Mismas 15 llaves.
  // controls ensaya todas las que tiene el motor actual, también las nuevas.
  const all=Object.keys(engine(before).F83);
  const page=await open();
  await page.evaluate(async ({ref,width,height,bytes})=>{
    const earlier=document.createElement('iframe');
    earlier.src='../'+ref+'/';
    const ready=new Promise(ok=>{earlier.onload=ok});
    document.body.append(earlier);
    await ready;
    const worlds=window.pair83=[earlier.contentWindow,window];
    for(const w of worlds){
      w.flipToma={activa:1,tope:0};
      w.camMode='video';
      if(!w.flipFilm.gl()||!w.flipFilm.state().float)throw Error('falta gráfica');
    }
    const {canvas,from}=B83;
    const src=window.src83=from(width,height,bytes);
    const big=window.big83=canvas(2560,1920);
    big.getContext('2d').drawImage(src,0,0,big.width,big.height);
    window.reel83=canvas(width,height).getContext('2d',{willReadFrequently:true});
  },{ref:before,width:W,height:H,bytes:scene().toString('base64')});
  let n=0;
  for(const stock of keys){
    const count=await page.evaluate(({stock,all})=>{
      let m=500,count=0;
      const worlds=window.pair83,src=window.src83,ctx=window.reel83;
      const {width:w,height:h}=src;
      const compare=(fn,what)=>{
        const [a,b]=worlds.map(fn);
        if(a.length!==b.length||!a.length)throw Error('tamaño');
        const A=new Uint32Array(a.buffer,a.byteOffset,a.length/4),B=new Uint32Array(b.buffer,b.byteOffset,b.length/4);
        for(let i=0;i<A.length;i++)if(A[i]!==B[i])throw Error([stock,what,i,A[i],B[i]].join(' '));
        count++;
      };
      for(const names of [['grano'],all]){
        for(const win of worlds){
          const p=win.flipFilm.physics;
          for(const k of Object.keys(p.F83))p.F83[k]=names.includes(k);
        }
        for(const format of [0,3,1,2,4,5]){
          const opts={stock,format,seed:7.31};
          for(const [p,live,grain] of [[src,true,true],[src,false,true],[src,false,false],...(format===3?[[window.big83,false,true]]:[])]){
            compare(win=>{
              const f=win.flipFilm;
              if(!f.develop(p,{...opts,live,grain})||f.gl().getError())throw Error('gráfica');
              return f.read().data;
            },[names.length,format,live,grain,p.width]);
          }
          m++;
          compare(win=>{
            win.flipFilm.set({format,shutter:false,grain:true});
            if(!win.renderFilm(src,w,h,ctx,false,stock,{path:'capture',motion:true,now:1000*m/24}))throw Error('toma');
            const state=win.flipFilm.state();
            if(state.failed||state.tier||state.scale!==1||state.size[0]!==w||win.flipFilm.gl().getError())throw Error('cine');
            return ctx.getImageData(0,0,w,h).data;
          },[names.length,format,'vídeo']);
        }
      }
      return count;
    },{stock,all});
    row([stock,count]);
    assert.equal(count,50);n+=count;
  }
  await page.close();
  if(process.argv.includes('--lamina')){
    const options={stock:'RETRATO400',grain:true,format:3,seed:7.31};
    const a=await render(await open(before),all,options),b=await render(await open(),all,options);
    assert.ok(a.equals(b));
    plates('F9-a',pair(a,b),2*W,H);
  }
  row(['idénticas',n]);
}
if(require.main===module){
  if(process.argv.includes('--controles'))run(controls);
  else if(process.argv.includes('--gpu'))run(equality);
  else {
    const {instrument,lookup,shadows,grid,characterize}=require('../tools/calibra/parches83.cjs');
    const {gray,luma,encode}=require('../tools/calibra/banco83.cjs');
    const api=instrument();
    const paper=lookup(api,'RETRATO400','todo','papel'),a=paper();
    assert.ok(characterize(a,paper('sombras'),shadows)[2]>1);
    assert.ok(characterize(a,paper('matiz'),grid)[2]>3);
    const mono=lookup(api,'BNFINO100','todo','papel');
    const black=label=>255*luma(mono(label)(gray(0)).map(encode));
    assert.ok(black('negro')-black('')>5);
    const house=lookup(api,'OCASO400','todo','sala');
    assert.equal(characterize(house(),house('acabado'),grid)[0],0);
    console.log('OK cromaticidad, matiz, nivel de plata y control de sala');
  }
}
