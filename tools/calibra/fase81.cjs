// FLIP_REFERENCIAS=<lote local> FLIP_RETRATO=<PNG> node tools/calibra/fase81.cjs
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {launch,openFlip}=require('../../tests/lib/harness.cjs');
const {processPhoto}=require('./retrato81.cjs');
const root=path.resolve(__dirname,'../..'),url='http://127.0.0.1:8881';
const folder=fs.realpathSync(process.env.FLIP_REFERENCIAS);
const sha=b=>createHash('sha256').update(b).digest('hex');

async function measure({id,jpeg}){
  const M=medida81, im=new Image();
  im.src='data:image/jpeg;base64,'+jpeg;
  await im.decode();
  const c=M.canvas(im.width,im.height);
  M.ctx(c).drawImage(im,0,0);
  const ref=M.describe(c), hist=new Uint32Array(72);
  const angle=(a,b)=>(Math.atan2(b,a)*180/Math.PI+360)%360;
  for(let i=0;i<ref.data.length;i+=3){
    const a=ref.data[i+1],b=ref.data[i+2];
    if(a*a+b*b>=4)hist[Math.floor(angle(a,b)/5)]++;
  }
  const foreign=(d,weight)=>{
    const admitted=Array.from(hist,(v,i)=>v>=weight*ref.data.length/3?i*5+2.5:null).filter(x=>x!=null);
    let count=0;
    for(let i=0;i<d.length;i+=3){
      const a=d[i+1],b=d[i+2];
      if(a*a+b*b<4)continue;
      const h=angle(a,b);
      if(!admitted.some(t=>Math.abs(t-h)<=25||Math.abs(t-h)>=335))count++;
    }
    return 300*count/d.length;
  };
  const start=performance.now(),l=flipClon.learn(c),ms=performance.now()-start;
  const row={id,ms,ref:ref.summary,hist:[...hist],scenes:{},soft:l.soft||0,detail:!!l.softDetail,
    grade:l.grade?.[0],ot:!!l.ot,sat:l.sat,color:l.color81,light:l.luz81};
  for(const sn of ['retrato','exterior','cuarto']){
    const src=clonEstilos.scenes[sn](384),dst=M.canvas(384);
    if(!flipClon._render(l,src,dst))throw Error('render');
    const D=M.describe(dst),s=D.summary;
    row.scenes[sn]={...s,ratio:s.c/ref.summary.c,dcol:M.col(D.slices,ref.slices),
      delta:s.L.map((v,i)=>v-ref.summary.L[i]),foreign:foreign(D.data,.005),strict:foreign(D.data,.01),
      img:dst.toDataURL()};
  }
  return row;
}

// Contrapruebas opcionales tras generar medidas.json. La base es la salida
// independiente de la auditoría. No se modifican ni sus imágenes ni sus cifras.
function verify(report,file){
  const base=JSON.parse(fs.readFileSync(file,'utf8')).reaprender.base;
  for(const row of report.rows){
    const control=base.find(r=>r.id===row.id);
    assert.equal(row.color.length,20);
    assert.equal(row.light.length,3);
    for(const [name,s] of Object.entries(row.scenes)){
      const label=row.id+' '+name;
      assert.ok(s.ratio>=.9 && s.ratio<=1.1,label+' croma');
      assert.ok(s.foreign<=2,label+' tono');
      assert.ok(s.dcol<=Math.min(3,control.scenes[name].dcol),label+' reparto');
      assert.ok(s.delta.every(v=>Math.abs(v)<=2),label+' cuantiles');
    }
    if(row.photo){
      assert.ok(row.detail && row.photo.corr>=.99,row.id+' estructura');
      assert.ok(row.photo.noise<=1.18,row.id+' pared');
    }
  }
}

async function main(){
  const out=fs.mkdtempSync(path.join(folder,'fase81-'));
  console.log(out);
  const engine=fs.readFileSync(path.join(root,'docs/clon.js'));
  const report={sha:sha(engine),rows:[]};
  assert.equal(sha(Buffer.from(await (await fetch(url+'/clon.js')).arrayBuffer())),report.sha);
  const browser=await launch();
  try{
    const {page,errors}=await openFlip(browser,{url,boot:false,todoCargado:true,
      context:{serviceWorkers:'block'},setupContext:c=>c.route('**/*',route=>
        new URL(route.request().url()).origin===url?route.continue():route.abort())});
    for(const name of ['clon-medida81','clon-estilos'])
      await page.addScriptTag({path:path.join(root,'tests/lib/'+name+'.js')});
    const photo=fs.readFileSync(process.env.FLIP_RETRATO);
    report.input=sha(photo);
    await page.evaluate(async data=>{
      window.photo=new Image();
      photo.src='data:image/png;base64,'+data;
      await photo.decode();
      if(photo.width!==1344||photo.height!==2992)throw Error('Revisar ventanas');
    },photo.toString('base64'));
    for(const [i,id] of ['01','02','03','04'].entries()){
      const ref=fs.readFileSync(path.join(folder,id+'.jpg')),jpeg=ref.toString('base64');
      const row=await page.evaluate(measure,{id,jpeg});
      row.sha=sha(ref);
      if(i%2){
        const {image,full,...cost}=await page.evaluate(processPhoto,{jpeg,i});
        fs.writeFileSync(path.join(out,id+'.png'),Buffer.from(image,'base64'));
        row.photo=cost;
      }
      report.rows.push(row);
      console.log(id,Math.round(row.ms),row.detail,!!row.color,!!row.light,
        row.photo&&[row.photo.corr.toFixed(4),row.photo.noise.toFixed(2),row.photo.frameMs.toFixed(2)]);
      for(const [name,s] of Object.entries(row.scenes))
        console.log(name,...[s.ratio,s.foreign,s.strict,s.dcol,...s.delta].map(x=>x.toFixed(2)));
    }
    assert.deepEqual(errors,[]);
    fs.writeFileSync(path.join(out,'datos.json'),JSON.stringify(report));
    fs.writeFileSync(path.join(out,'medidas.json'),JSON.stringify(report,(k,v)=>k==='img'?undefined:v,2));
    if(process.env.FLIP_BASE81)verify(report,process.env.FLIP_BASE81);
  }finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
