// FLIP_REFERENCIAS=<lote de reales81> FLIP_RETRATO=<captura PNG> node tools/calibra/retrato81.cjs
// Contraprueba local. Las ventanas de medida son exclusivas de esta captura de 1344 × 2992.
'use strict';
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const {createHash}=require('node:crypto'), {execFileSync}=require('node:child_process');
const {launch,openFlip}=require('../../tests/lib/harness.cjs');
const root=path.resolve(__dirname,'../..'), url='http://127.0.0.1:8881';
const folder=fs.realpathSync(process.env.FLIP_REFERENCIAS||'.');
if(!folder.includes('/alpha2-evidence/v138/referencias/clon-81/') || folder.startsWith(root+'/'))
  throw Error('Se necesita el lote local fuera del repositorio');
const portrait=fs.readFileSync(process.env.FLIP_RETRATO);
const sha=b=>createHash('sha256').update(b).digest('hex');
const png=b=>Buffer.from(b,'base64');
const base=execFileSync('git',['show','8298a30:docs/clon.js'],{cwd:root});
const current=fs.readFileSync(path.join(root,'docs/clon.js'));
const ids=['01','02','03','04'];

async function processPhoto({jpeg,i}) {
  const {canvas,ctx}=medida81;
  const file=new File([Uint8Array.from(atob(jpeg),s=>s.charCodeAt(0))],'ref.jpg',{type:'image/jpeg'});
  const t=performance.now(), l=await flipClon.openFile(file), openMs=performance.now()-t;
  if(!l?.id) throw Error('No se aprendió la referencia');
  const capture=cut=>{
    const w=photo.width,h=photo.height-cut,src=canvas(w,h),dst=canvas(w,h);
    ctx(src).drawImage(photo,0,-cut);
    const now=performance.now;
    try {
      performance.now=()=>(100+i*2+(cut?0:1))*97*66+66*29;
      if(!renderClon(src,w,h,ctx(dst),false,l.id,{path:'capture'})) throw Error('Captura');
    } finally {performance.now=now;}
    return {src,dst};
  };
  const {src,dst}=capture(150);
  const light=(c,x,y,w,h)=>{
    const d=ctx(c).getImageData(x,y,w,h).data;
    return Float32Array.from({length:w*h},(_,k)=>.2126*d[k*4]+.7152*d[k*4+1]+.0722*d[k*4+2]);
  };
  // Diferencia entre vecinos de una pared sin aristas, en niveles de 8 bits.
  const wall=light(dst,390,100,100,120);
  let energy=0;
  for(let k=100;k<wall.length;k++)energy+=(wall[k]-wall[k-100])**2;
  const noise=Math.sqrt(energy/(wall.length-100));
  // Correlación de luz en bloques de 6 px, en las mismas coordenadas de ojos, nariz y boca.
  const face=c=>{
    const a=light(c,586,610,234,264), b=[];
    for(let y=0;y<264;y+=6)for(let x=0;x<234;x+=6){
      let s=0;
      for(let v=0;v<6;v++)for(let u=0;u<6;u++)s+=a[(y+v)*234+x+u];
      b.push(s/36);
    }
    const mean=b.reduce((s,x)=>s+x,0)/b.length;
    return b.map(v=>v-mean);
  };
  const a=face(src),b=face(dst);
  const corr=a.reduce((s,v,k)=>s+v*b[k],0)/(Math.hypot(...a)*Math.hypot(...b));
  const small=canvas(507,900), view=ctx(canvas(507,900)), samples=[];
  ctx(small).drawImage(src,0,0,507,900);
  // Mismo reloj de escena en ambas versiones. Forzar lectura incluye la espera por la GPU.
  const now=performance.now.bind(performance);
  try {
    for(let n=0;n<25;n++){
      performance.now=()=>(100+i*2)*97*66+66*29+2500+33*n;
      const start=now();
      if(!renderClon(small,507,900,view,false,l.id,{}))throw Error('Visor');
      view.getImageData(250,450,1,1);
      if(n>=4)samples.push(now()-start);
    }
  } finally {performance.now=now;}
  return {openMs,frameMs:samples.sort((x,y)=>x-y)[10],noise,corr,edge:l.edge,soft:l.soft||0,
    grain:l.grain.amount,displacement:!!(l.ca||l.pixel),image:dst.toDataURL().split(',')[1],
    full:i%2?capture(0).dst.toDataURL().split(',')[1]:null};
}

async function main(){
  const out=fs.mkdtempSync(path.join(folder,'retrato81-'));
  console.log(out);
  const save=(file,data)=>fs.writeFileSync(path.join(out,file),data,{flag:'wx'});
  const browser=await launch(), report={input:sha(portrait),browser:browser.version(),refs:{},runs:{}};
  try {
    for(const [tag,code] of [['antes',base],['ahora',current]]){
      let served=false;
      const {page,context,errors}=await openFlip(browser,{url,boot:false,todoCargado:true,
        context:{serviceWorkers:'block'},setupContext:c=>c.route('**/*',route=>{
          const u=new URL(route.request().url());
          if(u.origin!==url)return route.abort();
          if(u.pathname!=='/clon.js')return route.continue();
          served=true;
          return route.fulfill({contentType:'application/javascript',body:code});
        })});
      assert.ok(served);
      await page.addScriptTag({path:path.join(root,'tests/lib/clon-medida81.js')});
      await page.evaluate(async data=>{
        window.photo=new Image();
        photo.src='data:image/png;base64,'+data;
        await photo.decode();
        if(photo.width!==1344||photo.height!==2992)throw Error('Revisar recorte y ventanas');
      },portrait.toString('base64'));
      const run=report.runs[tag]={engine:sha(code)};
      for(const [i,id] of ids.entries()){
        const ref=fs.readFileSync(path.join(folder,id+'.jpg'));
        if(tag==='antes')report.refs[id]=sha(ref);
        assert.equal(sha(ref),report.refs[id]);
        const {image,full,...m}=await page.evaluate(processPhoto,{jpeg:ref.toString('base64'),i});
        run[id]={...m,sha:sha(png(image))};
        console.log(tag,id,m.edge,m.soft,m.grain,m.noise.toFixed(2),m.corr.toFixed(3));
        if(i%2){
          save(id+'-'+tag+'.png',png(image));
          if(tag==='ahora') save(id+'-completa.png',png(full));
        }
      }
      assert.deepEqual(errors,[]);
      await context.close();
    }
    save('registro.json',JSON.stringify(report,null,2)+'\n');
    const {antes,ahora}=report.runs;
    for(const id of ['01','03'])assert.equal(ahora[id].sha,antes[id].sha,id);
    for(const id of ['02','04']){
      const a=antes[id], b=ahora[id];
      const clean=v=>!v.displacement && v.edge===0 && v.soft>0 && v.soft<=.0025;
      assert.ok(!clean(a) && clean(b),id+' contornos y óptica');
      assert.ok(b.noise<a.noise*.75 && b.grain<a.grain,id+' ruido');
      assert.ok(b.corr>.9 && b.corr>a.corr,id+' estructura facial');
    }
  } finally {await browser.close();}
}
exports.processPhoto=processPhoto;
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
