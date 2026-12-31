'use strict';
const assert=require('node:assert/strict');
const {P,keys,base,mean,median,row}=require('../tools/calibra/banco83.cjs');
const {run,render,unpack,plates}=require('../tools/calibra/grafica83.cjs');
const {frames,luma,stats,pairs,testPairs}=require('../tools/calibra/cine83.cjs');
const {scene,pair,W,H}=require('../tools/calibra/lamina83.cjs');
const {corr}=require('../tools/calibra/estadistica83.cjs');
const {memory}=require('./film-coste83.cjs');
const all=Object.keys(P.F83),args=process.argv.slice(2);
function arithmetic(){
  assert.equal(P.F83.video,false);
  const [bw,color]=pairs();
  for(const d of [bw,color])assert.equal(d.collision,null);
  assert.deepEqual(bw.translated.slice(0,3),[32,19062,54]);
  assert.deepEqual(color.simultaneous.slice(0,2),[1,470833]);
  console.log('OK contraejemplos por aritmética, 2 × 2073600');
  return [bw,color];
}
async function gpu(open,def) {
  for(const names of [['video'],all])for(const r of await testPairs(open,names,def)){
    assert.ok(!r.same&&Math.abs(r.r)<.04&&r.rs.every(x=>Math.abs(x)<.04));
    assert.equal(r.series.dup,0);assert.equal(r.series.same,0);
    assert.ok(Math.abs(r.series.link[0])<.004);
  }
  const page=await open(),prev=all.filter(s=>s!=='video'),w=384,h=288,input=scene(w,h);
  let m=1000;
  for(const stock of keys){
    const o={stock,input,w,h,side:0,shutter:true};
    const [a,b]=await frames(page,{...o,names:all,checkReel:true,times:[m,m+1]});
    assert.ok(!a.rgb.equals(b.rgb)&&!a.gate&&!b.gate);
    const still=(names,polvoSeed)=>frames(page,{...o,names,times:[{m:m+4,still:true,polvoSeed}]}).then(v=>v[0].rgb);
    if(stock==='OCASO400'){
      const a=await still(all),b=await still(all);
      row(['fotos con polvo aleatorio, mismas llaves',stock,a.filter((x,i)=>x!==b[i]).length]);
    }
    for(const seed of [831,832])assert.ok((await still(all,seed)).equals(await still(prev,seed)),stock);
    const single=names=>render(page,names,{stock,live:true,grain:true,seed:7.31},input,w,h);
    assert.ok((await single(all)).equals(await single(prev)),stock);
    m+=24;
  }
  console.log('OK rollo, foto y semilla explícita',keys.length);
  const times=[2**24-1,2**24,2**24+1,2**31-1,2**31,2**31+1,2**32-1,2**32];
  const hi=await frames(page,{times,stock:'BNCLASICO400',names:all});
  assert.equal(new Set(hi.map(x=>x.rgb.toString('base64'))).size,times.length);
  console.log('OK cambios de escala y signo del reloj',times.length);
  await page.close();
}
// El pulso del transporte ya existe en la base. Comparar el mismo tramo
// de rollo y publicar tanto la excursión total como la que añade video.
async function transport(open,data,opts) {
  const {format}=opts,um=P.FORMATS[format].mm*1000;
  const replay=async(ref,names)=>{
    const page=await open(ref),list=await frames(page,{...opts,names});
    await page.close();return list;
  };
  const before=await replay('9d69bd6',all);
  const ref=await replay(base,[]),prev=await replay('actual',all.filter(k=>k!=='video'));
  const gates=list=>list.map(r=>r.gate),gray=list=>list.map(r=>mean(luma(r.rgb)));
  const span=v=>Math.max(...v)-Math.min(...v);
  const y=gray(data),p=gray(prev),diff=span(y.map((v,i)=>v-p[i]));
  const limit=k=>Math.max(...data.map(r=>Math.abs(r.gate?.[k]||0)));
  row(['transporte',format,'Y anterior',span(gray(before)),'Y',span(y),'Y<.05',span(y)<.05,
    'ΔY',diff,'x µm',um*limit('x'),'y µm',um*limit('y'),'EV',limit('ev'),'ΔEV',span(data.map(r=>r.gate?.ev||0))]);
  assert.deepEqual(gates(data),gates(ref),'mismo transporte que en la base');
  assert.deepEqual(gates(data),gates(prev));
  assert.ok(span(gray(before))<.05);
  assert.ok(diff<.05);
  if(P.FORMATS[format].small){
    assert.ok(data.every(v=>v.gate));
    assert.ok(before.every(v=>!v.gate));
    assert.ok(limit('ev')>0 && limit('ev')<=(format===0 ? .04 : .015));
  }else assert.ok(data.every((r,i)=>!r.gate&&r.rgb.equals(before[i].rgb)));
}
async function gatePlate(open) {
  const input=scene(),opts={names:all,w:W,h:H,stock:'CINE500T',input,side:0,shutter:true,checkReel:true};
  for(const format of [0,1,3]){
    const take=async ref=>{
      const page=await open(ref);
      const list=await frames(page,{...opts,format,times:[1400,1412,1421,{m:1440,still:true,polvoSeed:831}]});
      await page.close();return list;
    };
    const a=await take('9d69bd6'),b=await take('actual');
    for(const [i,r] of b.entries()){
      const same=a[i].rgb.equals(r.rgb);
      row(['lámina',format,i,same,r.gate?.x,r.gate?.y,r.gate?.ev]);
      assert.equal(same,format===3||i===0||i===3);
      if(i===3||format===3)assert.equal(r.gate,null);
      else if(!i)assert.ok(r.gate&&Object.values(r.gate).every(x=>x===0));
    }
    if(format<3)plates('F8-b',pair(a[2].rgb,b[2].rgb),2*W,H,format?'s16':'lamina');
  }
}
async function control(open) {
  const page=await open(),stock='BNCLASICO400',o={stock,names:all,shutter:true,checkReel:true};
  for(const [format,start,grain] of [[0,1400,false],[3,1550,true],[1,1700,false],[3,1850,false]]){
    const times=Array.from({length:96},(_,i)=>start+i);
    const data=await frames(page,{...o,format,times,grain,wide:[1608,1609]});
    if(!P.FORMATS[format].small)assert.ok(data.every(r=>r.gate===null));
    const v=data.map(a=>luma(a.rgb));
    if(!grain){
      const s=stats(v.map(mean));row(['sin grano',stock,format,...s,s[3]-s[2]]);
      await transport(open,data,{...o,format,times,grain});
      if(!P.FORMATS[format].small)assert.ok(s[3]-s[2]<.05);
      continue;
    }
    const outside=data.filter(r=>r.m===1608||r.m===1609).map(r=>luma(r.rgb,256).filter((_,i)=>{
      const x=i%256,y=i>>8;
      return x<64||x>=192||y<64||y>=192;
    }));
    const pairs=[];
    for(let i=0;i<v.length;i++)for(let j=i+2;j<v.length;j++)pairs.push(corr(v[i],v[j]));
    const outsideR=corr(...outside),insideR=corr(v[58],v[59]),rms=Math.sqrt(mean(pairs.map(x=>x*x)));
    row(['plata',stock,format,'dentro',insideR,'fuera',outsideR,'n',pairs.length,'RMS',rms,'|ρ|>.04',pairs.filter(x=>Math.abs(x)>.04).length]);
    assert.ok(Math.abs(outsideR)<.02&&rms>.01&&rms<.015);
  }
  await page.close();
}
async function flare(open){
  const page=await open(),w=1024,h=768;
  const input=unpack(await page.evaluate(({w,h})=>{
    const {canvas,pack}=B83,x=canvas(w,h).getContext('2d');
    x.fillStyle='black';x.fillRect(0,0,w,h);
    x.fillStyle='white';x.beginPath();x.arc(w/2,h/2,18,0,2*Math.PI);x.fill();
    return pack(x.getImageData(0,0,w,h).data);
  },{w,h}));
  await page.close();
  for(const [stock,resplandor] of [['RETRATO400',5],['CINE500T',6]]){
    const rings=[];
    for(const r of [0,resplandor]){
      // Un reloj independiente por configuración. cineSlot siempre avanza.
      const take=await open();
      const f=await frames(take,{names:all,stock,w,h,grain:false,times:[100,101],resplandor:r,input,checkReel:true});
      await take.close();
      const y=f.map(a=>{
        assert.deepEqual(a.size,[w,h]);
        const v=luma(a.rgb);
        return mean(Array.from({length:48},(_,i)=>{
          const t=i*Math.PI/24;
          return v[Math.round(64+52*Math.sin(t))*128+Math.round(64+52*Math.cos(t))];
        }));
      });
      rings.push(y);
    }
    const delta=rings[1].map((v,i)=>v-rings[0][i]);
    row(['falda',stock,resplandor,...rings.flat(),...delta]);
    assert.ok(delta.every(v=>v>10));
    assert.ok(rings.every(([a,b])=>Math.abs(a-b)<.2));
  }
}
async function cost(open){
  const w0=1024;
  for(const [stock,format] of [['RETRATO400',3],['BNCLASICO400',3],['RETRATO400',0]]) {
    const pages=[];
    for(const [ref,names] of [[base,[]],['actual',['video']],['actual',all]]){
      const page=await open(ref,memory);
      await page.evaluate(async ({stock,format,names})=>{
        const {gl,film,canvas,set}=B83;
        set(names);
        window.flipToma={activa:1,tope:0};window.camMode='photo';
        film.set({format,shutter:true,grain:true,paper:1});
        await film.ready(stock);
        let p,c,w,h,m=500,record;
        const v=new Uint8Array(4);
        window.camera83=n=>{
          const t=performance.now();
          for(let i=0;i<n;i++){
            const o=record?{path:'capture',motion:true,now:(m++)*1000/24}:{};
            if(!renderFilm(p,w,h,c,false,stock,o))throw Error('Error en toma');
          }
          gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,v);
          const dt=(performance.now()-t)/n;
          const s=film.state();
          if(!v[3]||gl.getError()||s.failed||s.size[0]!==w||s.tier)throw Error(JSON.stringify(s));
          return dt;
        };
        window.size83=width=>{
          w=width;h=3*w/4;record=w!==1024;window.camMode=record?'video':'photo';
          p=canvas(w,h);c=canvas(w,h).getContext('2d');
          const ctx=p.getContext('2d'),g=ctx.createLinearGradient(0,0,w,h);
          g.addColorStop(0,'#17233c');g.addColorStop(.5,'#c38269');g.addColorStop(1,'#eeeccd');
          ctx.fillStyle=g;ctx.fillRect(0,0,w,h);ctx.fillStyle='white';ctx.beginPath();ctx.arc(w*.79,h*.18,w*.055,0,Math.PI*2);ctx.fill();
          camera83(4);camera83(4);return alloc83(gl);
        };
        size83(1024);
      },{stock,format,names});
      await page.waitForFunction(()=>B83.film.state().waiting===0);
      pages.push(page);
    }
    for(const w of [w0,1440]){
      const time=pages.map(()=>[]),mem=[];
      for(const p of pages)mem.push((await p.evaluate(w=>size83(w),w)).peak/2**20);
      for(let j=0;j<11;j++)for(const d of [0,1,2]){
        const k=(j+(j%2?2-d:d))%3;
        time[k].push(await pages[k].evaluate(()=>camera83(12)));
      }
      const [b,v,a]=time.map(median);
      row([stock,format,w,b,v,a,v-b,a-b,...mem,...time.flat()]);
    }
    for(const p of pages)await p.close();
  }
}
if(require.main===module){
  if(args.includes('--ventanilla'))run(async open=>{await control(open);if(args.includes('--lamina'))await gatePlate(open)});
  else if(args.includes('--coste'))run(cost);
  else {
    const def=arithmetic();
    if(args.includes('--gpu'))run(async open=>{await flare(open);await control(open);await gpu(open,def)});
  }
}
