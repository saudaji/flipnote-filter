// FLIP_REFERENCIAS=.../alpha2-evidence/v138/referencias/clon-81/<lote> node tools/calibra/reales81.cjs
// Cuatro archivos locales 01.jpg…04.jpg. Servir únicamente docs/ en 127.0.0.1:8881.
'use strict';
const fs=require('node:fs'), path=require('node:path'), {createHash}=require('node:crypto');
const {launch,openFlip}=require('../../tests/lib/harness.cjs');
const root=path.resolve(__dirname,'../..'), url='http://127.0.0.1:8881';
const folder=fs.realpathSync(process.env.FLIP_REFERENCIAS||'.');
if (!folder.includes('/alpha2-evidence/v138/referencias/clon-81/') || folder.startsWith(root+'/'))
  throw Error('Usar un lote local fuera del worktree');
const ids=['01','02','03','04'];
const sha=data=>createHash('sha256').update(data).digest('hex');

async function load({id,jpeg}) {
  const file=new File([Uint8Array.from(atob(jpeg),s=>s.charCodeAt(0))],id+'.jpg',{type:'image/jpeg'});
  const img=new Image();
  img.src=URL.createObjectURL(file);
  await img.decode();
  const {canvas,ctx,describe}=medida81, w=img.naturalWidth,h=img.naturalHeight;
  if(Math.max(w,h)>1600) throw Error('ABRIR reduciría el archivo');
  const c=canvas(w,h);
  ctx(c).drawImage(img,0,0);
  URL.revokeObjectURL(img.src);
  const l=await flipClon.openFile(file);
  if(!l?.id || !Number.isFinite(l.score)) throw Error('No se pudo aprender '+id);
  const described=describe(c);
  window.inputs81??={};
  window.inputs81[id]={c,l,...described};
  return {id,w,h,score:l.score,grade:l.grade?.[0]||0,clones:flipClon._clones(l),
    limited:l.limited,soft:l.soft||0,glow:l.glow||null,grain:l.grain,screen:l.screen.type,
    stats:described.summary,png:c.toDataURL().split(',')[1]};
}

function paint({id,source,tick}) {
  const {canvas,ctx,pixels,describe,error,col,map,lin,enc}=medida81;
  const ref=inputs81[id], l=ref.l, gray=source==='gris';
  const src=gray?map(ref.c,(d,i)=>{
    const y=.2126*lin[d[i]]+.7152*lin[d[i+1]]+.0722*lin[d[i+2]];
    d[i]=d[i+1]=d[i+2]=enc(y);
  }):inputs81[source].c;
  const w=src.width,h=src.height, dst=canvas(w,h);
  // Ciclos enteros de 97 semillas y más de 1500 ms entre capturas, sin arrastre de escena.
  const now=performance.now;
  try {
    performance.now=()=>tick;
    if(!renderClon(src,w,h,ctx(dst),false,l.id,{path:'capture'})) throw Error('Falló la captura');
  } finally {performance.now=now;}
  const got=describe(dst), ratio=got.summary.c/ref.summary.c;
  const delta=got.summary.L.map((v,i)=>v-ref.summary.L[i]), dcol=col(got.slices,ref.slices);
  const row={id,source,w,h,ratio,delta,dcol,stats:got.summary,
    matches:ratio>=.9&&ratio<=1.1&&delta.every(v=>Math.abs(v)<=2)&&dcol<=3};
  if(gray||source===id) {
    Object.assign(row,error(got.data,ref.data));
    const a=pixels(ref.c).data,b=pixels(dst).data;
    let changed=0,max=0;
    for(let i=0;i<a.length;i+=4) {
      const d=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));
      if(d) changed++;
      max=Math.max(max,d);
    }
    Object.assign(row,{changed,max,identical:changed===0});
    if(gray) row.neutral=src.toDataURL().split(',')[1];
  } else row.inputCol=col(inputs81[source].slices,ref.slices);
  return {...row,png:dst.toDataURL().split(',')[1]};
}

async function main(){
  const hashes={};
  for(const name of ['clon.js','clon-film.js','index.html']) {
    const local=fs.readFileSync(path.join(root,'docs',name));
    const res=await fetch(url+'/'+name);
    if(!res.ok || sha(local)!==sha(Buffer.from(await res.arrayBuffer()))) throw Error('Servidor ajeno');
    hashes[name]=sha(local);
  }
  const out=path.join(folder,'capturas');
  fs.mkdirSync(out);
  function save(name,body) {
    fs.writeFileSync(path.join(out,name),body,{flag:'wx'});
  }
  const browser=await launch();
  try {
    const {page,errors}=await openFlip(browser,{url,boot:false,todoCargado:true,
      context:{serviceWorkers:'block'},setupContext:context=>context.route('**/*',route=>
        new URL(route.request().url()).origin===url?route.continue():route.abort())});
    await page.addScriptTag({path:path.join(root,'tests/lib/clon-medida81.js')});
    const report={hashes,version:browser.version(),refs:[],rows:[]};
    for(const id of ids){
      const file=path.join(folder,id+'.jpg');
      if(fs.realpathSync(file)!==file) throw Error('Referencia fuera del lote');
      const buf=fs.readFileSync(file);
      const {png,...r}=await page.evaluate(load,{id,jpeg:buf.toString('base64')});
      save('R'+id+'.png',Buffer.from(png,'base64'));
      report.refs.push({...r,sha:sha(buf)});
    }
    for(const id of ids) for(const source of [...ids,'gris']){
      const tick=(100+report.rows.length)*97*66+66*29;
      const {png,neutral,...r}=await page.evaluate(paint,{id,source,tick});
      if(neutral) save('gris'+id+'.png',Buffer.from(neutral,'base64'));
      const file='R'+id+'-S'+source+'.png';
      save(file,Buffer.from(png,'base64'));
      report.rows.push({...r,file});
    }
    if(errors.length) throw Error(errors.join('\n'));
    save('medidas.json',JSON.stringify(report,(_,v)=>{
      if(typeof v==='number'&&!Number.isFinite(v)) throw Error('Medida no finita');
      return v;
    },2)+'\n');
    console.log(report.refs.length+' referencias, '+report.rows.length+' capturas');
  } finally {await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
