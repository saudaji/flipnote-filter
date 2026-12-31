'use strict';
// F8 · Flujo a 24 Hz y MediaRecorder de la propia aplicación, sin cámara
// ni audio. Se conservan los MP4 de Chrome, los pixeles previos y el reloj.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {gzipSync,gunzipSync}=require('node:zlib');
const {execFileSync}=require('node:child_process');
const {P,root,source,row,mean,median}=require('./banco83.cjs');
const {scene,pair,dest}=require('./lamina83.cjs');
const {run,unpack,plates}=require('./grafica83.cjs');
const {moments,corr,spectrum,db}=require('./estadistica83.cjs');
const {luma,stats,axes}=require('./cine83.cjs');
const args=process.argv.slice(2),arg=(k,d)=>args.find(a=>a.startsWith('--'+k+'='))?.split('=')[1]??d;
const id='F8-a',W=224,H=128,bytes=3*W*H;
function contract(){
  const html=fs.readFileSync(path.join(root,'docs/index.html'),'utf8');
  function section(a,b){
    const i=html.indexOf(a),j=html.indexOf(b,i+1);assert.ok(i>=0&&j>i);
    return html.slice(i,j);
  }
  assert.match(html,/if \(camFamily === 'FILM'\) options.cine = 24;/);
  assert.match(html,/6_000_000,\s*_getCamRecordingOptions\(true\)/);
  return source('frame-runtime')+'\nconst _IS_IOS=false,IS_ANDROID=false,flipAudioSettings={};\n'+
    section('const FLIP_RESOLUTION_OPTIONS =','// (textos v137')+
    section('function _getFlipRecorderMimeCandidates','// El sonido de una toma');
}
function out(tag,ext) {
  assert.match(tag,/^[\w-]+$/);
  return dest(id,'cine/'+tag+ext);
}
async function shoot(page,tag,{stock,resolution,format,count,names,plate}){
  await page.addScriptTag({content:contract()});
  const meta=await page.evaluate(({resolution,stock,format,names})=>{
    flipAudioSettings.resolution=resolution;
    const dims=_getFlipRecordDimensions(null,{aspectRatio:'4:3',resolution});
    const bps=_getFlipVideoBitrate(6000000,dims,24,FLIP_TRAMA_FINA.has('FILM'));
    const x=2*Math.round((.75*dims.width-112)/2),y=dims.height-144;
    return {stock,resolution,format,names,dims,bps,x,y};
  },{resolution,stock,format,names});
  const {width:w,height:h}=meta.dims;
  const data=scene(w,h).toString('base64');
  await page.evaluate(async ({meta,data})=>{
    const {dims,stock,format,x,y,names}=meta,{width:w,height:h}=dims;
    const {film,gl,from,canvas,set}=B83;
    set(names);window.camMode='video';film.set({format,grain:true,shutter:true,paper:1});
    const p=window.fixture83=from(w,h,data);
    const src=p.getContext('2d');src.fillStyle='#767676';src.fillRect(x-16,y-16,256,160);
    await film.ready(stock);
    const ctx=canvas(w,h).getContext('2d');
    for(let i=0;i<4;i++)renderFilm(p,w,h,ctx,false,stock,{path:'capture',motion:true,now:performance.now()-1000+42*i});
    gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
    if(gl.getError()||film.state().failed)throw Error('preparación');
  },{meta,data});
  await page.waitForFunction(()=>!B83.film.state().waiting);
  const r=await page.evaluate(async ({meta,count,W,H,plate})=>{
    const {film,gl,canvas,pack}=B83;
    const {x,y,dims,stock,bps}=meta,{width:w,height:h}=dims,p=window.fixture83;
    const samples=[],chunks=[],clock=[];
    const read=canvas(W,H).getContext('2d',{willReadFrequently:true});
    let before=null,capture,rec,finish,reject;
    const done=new Promise((resolve,fail)=>{finish=resolve;reject=fail});
    const renderFrame=({ctx,width,height,now,cuadro,canvas})=>{
      if(!renderFilm(p,w,h,ctx,false,stock,{path:'capture',motion:true,now,outW:width,outH:height}))
        throw Error('revelado');
      const state=film.state();
      if(gl.getError()||state.failed||state.tier||state.scale!==1||state.size[0]!==w)
        throw Error(JSON.stringify(state));
      clock.push([cuadro,now,performance.now(),state.cine.m,state.amount]);
      read.drawImage(canvas,x,y,W,H,0,0,W,H);
      samples.push(read.getImageData(0,0,W,H).data);
      if(plate&&samples.length===25)before=ctx.getImageData(0,0,width,height).data;
      if(samples.length===count){
        capture.frena();
        setTimeout(()=>rec.stop(),100);
      }
    };
    capture=_createRecordingCanvasStream(p,24,{renderFrame,dims,cine:24});
    const {recorder,mime}=_createFlipRecorder(capture.stream,bps);
    rec=recorder;
    const guard=setTimeout(()=>reject(Error('tiempo del grabador')),count*160+8000);
    rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
    rec.onstop=()=>finish();
    rec.onerror=e=>reject(e.error);
    rec.onstart=()=>{capture.stats.previos=capture.stats.cuadros};
    try{
      rec.start(250);await done;
      const bytes=new Uint8Array(await new Blob(chunks,{type:mime}).arrayBuffer());
      return {movie:pack(bytes),samples:samples.map(pack),before:before&&pack(before),info:{
        mime,rate:rec.videoBitsPerSecond,clock,delivery:capture.stats,version:navigator.userAgent
      }};
    } finally {clearTimeout(guard);capture.stop()}
  },{meta,count,W,H,plate});
  await page.close();
  fs.mkdirSync(path.dirname(out(tag,'.mp4')),{recursive:true});
  assert.match(r.info.mime,/mp4/);
  fs.writeFileSync(out(tag,'.mp4'),Buffer.from(r.movie,'base64'));
  fs.writeFileSync(out(tag,'.json'),JSON.stringify({...meta,...r.info},null,2));
  fs.writeFileSync(out(tag,'.rgb.gz'),gzipSync(Buffer.concat(r.samples.map(unpack))));
  if(r.before)fs.writeFileSync(out(tag,'.cuadro.gz'),gzipSync(unpack(r.before)));
}
function decode(file,vf){
  return execFileSync('ffmpeg',['-v','error','-i',file,'-vf',vf,'-fps_mode','passthrough','-pix_fmt','rgb24','-f','rawvideo','-'],{maxBuffer:64*1024*1024});
}
function tables(tag,plate=false){
  const f=out(tag,'.mp4'),meta=JSON.parse(fs.readFileSync(out(tag,'.json'),'utf8'));
  const info=JSON.parse(execFileSync('ffprobe',['-loglevel','error','-select_streams','v:0','-show_entries',
    'stream=codec_name,profile,level,width,height,pix_fmt,time_base,color_range,color_space,avg_frame_rate,bit_rate,duration:frame=pts_time,pkt_size,key_frame,pict_type','-of','json',f],{encoding:'utf8'}));
  const {frames,streams:[stream]}=info,{dims,x,y,delivery}=meta;
  const {width:w,height:h}=dims;
  assert.equal(stream.codec_name,'h264');assert.equal(w,stream.width);assert.equal(h,stream.height);
  const dec=decode(f,'crop='+[W,H,x,y].join(':')),raw=gunzipSync(fs.readFileSync(out(tag,'.rgb.gz')));
  assert.equal(raw.length,meta.clock.length*bytes);
  assert.equal(dec.length,frames.length*bytes);
  const study=data=>Array.from({length:data.length/bytes},(_,i)=>{
    const pix=data.subarray(i*bytes,(i+1)*bytes);
    // 80×80 para encontrar el cuadro y, 16 columnas más allá, 128² para medirlo.
    const sync=luma(pix,80,-72,0,W,H),g=luma(pix,128,48,0,W,H);
    return {sync,g,...moments(g),power:spectrum(g,128),bands:axes(g)};
  });
  const a=study(raw),b=study(dec);
  const sync=b.map(({sync},i)=>{
    const scores=a.map(r=>corr(r.sync,sync)).map(v=>Number.isFinite(v)?v:-1);
    const q=Math.max(...scores),j=scores.indexOf(q);
    return {j,q,delta:j-i};
  });
  const robust=sync.filter(v=>v.q>.15),offset=robust.length?Math.round(median(robust.map(v=>v.delta))):0;
  const ord=sync.map((r,i)=>r.q>.15?r.j:Math.min(a.length-1,Math.max(0,i+offset)));
  const c=b.map((v,i)=>{
    const j=ord[i],u=a[j],frame=frames[i];
    const r=corr(u.g,v.g),prev=i?corr(b[i-1].g,v.g):null,origin=j?corr(a[j-1].g,v.g):null;
    const gain=v.sd/u.sd,ratio=Number.isFinite(r)?r:0;
    if(args.includes('--detalle'))row(['cuadro',tag,i,j,meta.clock[j][3],frame.pts_time,frame.pict_type,frame.pkt_size,sync[i].q,r,prev,origin,u.mean,v.mean,u.sd,v.sd,gain,...v.bands,...v.power]);
    return {link:prev,origin,ratio,gain,delta:v.mean-u.mean,key:frame.key_frame,flat:!v.sd};
  });
  const grouped=(vals)=>vals.filter(Number.isFinite);
  const pmean=seq=>seq[0].power.map((_,k)=>mean(seq.map(v=>v.power[k])));
  const pa=pmean(a),pb=pmean(b),bands=pb.map((v,k)=>db(v,pa[k]));
  const avg=(list,k)=>mean(grouped(list.map(v=>v[k])));
  const key=c.filter(v=>v.key),other=c.filter(v=>!v.key);
  const duration=+frames.at(-1).pts_time-frames[0].pts_time+1/24;
  const bps=8*frames.reduce((s,f)=>s+Number(f.pkt_size),0)/duration;
  const temporal=stats(b.map(v=>v.mean)),lag=stats(grouped(c.map(v=>v.link)));
  const rawRms=Math.sqrt(mean(a.map(v=>v.sd*v.sd))),decRms=Math.sqrt(mean(b.map(v=>v.sd*v.sd)));
  const space=Math.sqrt(mean(b.map(v=>v.bands[0]**2))/mean(b.map(v=>v.bands[1]**2)));
  const repeated=ord.filter((j,i)=>i&&ord[i-1]===j&&sync[i].q>.15&&sync[i-1].q>.15).length;
  row(['flujo',tag,stream.profile,stream.level,w,h,meta.bps,bps,stream.bit_rate,duration,stream.avg_frame_rate,delivery.entrega,delivery.cuadros,delivery.faltaron,delivery.recuperados,delivery.previos,b.length,robust.length,repeated,key.length,stream.color_range,stream.color_space]);
  row(['lectura',tag,rawRms,decRms,decRms/rawRms,avg(c,'ratio'),avg(c,'origin'),...lag,avg(c,'delta'),...temporal,space,
    avg(key,'gain'),avg(other,'gain'),c.filter(v=>v.flat).length,...bands]);
  // Pulso de brillo y de contraste por separado. Se compara la misma
  // posición de la secuencia respecto de las imágenes clave del archivo.
  const pulse=series=>{
    const center=mean(series);
    let re=0,im=0;
    series.forEach((v,j)=>{
      const z=j*Math.PI/12;
      re+=(v-center)*Math.cos(z);im+=(v-center)*Math.sin(z);
    });
    return 2*Math.hypot(re,im)/series.length;
  };
  const lightAndTexture=s=>[pulse(s.map(v=>v.mean)),pulse(s.map(v=>v.sd)),
    mean(s.filter((_,j)=>c[j].key).map(v=>v.sd))/mean(s.filter((_,j)=>!c[j].key).map(v=>v.sd))];
  const gaps=ord.slice(1).filter((v,j)=>v!==ord[j]+1).length;
  row(['pulso',tag,...lightAndTexture(ord.map(j=>a[j])),...lightAndTexture(b),gaps]);
  if(plate){
    const i=ord.indexOf(24);
    if(i<0)throw Error('No se emparejó el cuadro 24 para la lámina');
    const frame=decode(f,'select=eq(n\\,'+i+')');
    const raw=gunzipSync(fs.readFileSync(out(tag,'.cuadro.gz')));
    assert.equal(frame.length,w*h*3);
    plates(id,pair(raw,frame,w,h),w*2,h,'h264-'+tag);
  }
}
async function main(open){
  row(['flujo','toma','perfil','nivel','ancho','alto','bit/s pedido','bit/s medido','bit/s archivo','duración','fps','entrega','pintados','faltaron','recuperados','previos','leídos','sincronía','duplicados seguros','claves','rango','espacio']);
  row(['lectura','toma','σ fuente','σ salida','razón','ρ actual','ρ fuente anterior','ρ₁','DE(ρ₁)','minρ₁','maxρ₁','ΔY','Y','DE(Y)','minY','maxY','fila/col','razón(I)','razón(no I)','planos','dB0…8']);
  row(['pulso','toma','A1Hz(Yin)','A1Hz(σin)','σI/σnoI in','A1Hz(Yout)','A1Hz(σout)','σI/σnoI out','no consecutivos']);
  const count=Number(arg('n',96));assert.ok(count>=25&&count<=240);
  const list=arg('tomas','RETRATO400-3-low,RETRATO400-3-medium,RETRATO400-3-high,BNCLASICO400-3-medium,CINE500T-3-medium').split(',');
  for(const tag of list){
    const [stock,fmt,resolution,version]=tag.split('-'),format=Number(fmt);
    assert.ok(P.STOCKS[stock]&&P.FORMATS[format]&&['low','medium','high'].includes(resolution));
    const names=Object.keys(P.F83).filter(k=>version!=='prev'||k!=='video');
    const plate=args.includes('--lamina')&&tag==='RETRATO400-3-medium';
    if(open)await shoot(await open(),tag,{stock,resolution,format,names,count,plate});
    tables(tag,plate);
  }
}
if(require.main===module){
  if(args.includes('--grabar'))run(main);
  else main(null);
}
module.exports={contract,shoot,tables};
