// Servir docs/ en 127.0.0.1:8881. FLIP_EVIDENCE=/ruta/local node tools/calibra/banco81.cjs [8101 8129]
'use strict';
const fs=require('node:fs'), path=require('node:path'), {createHash}=require('node:crypto');
const {launch,openFlip}=require('../../tests/lib/harness.cjs');
const root=path.resolve(__dirname,'../..'), out=path.resolve(process.env.FLIP_EVIDENCE||'.');
if (!process.env.FLIP_EVIDENCE || out===root || out.startsWith(root+path.sep)) throw Error('Elegir FLIP_EVIDENCE fuera del árbol de trabajo');
const args=process.argv.slice(2), seeds=args.length?args.map(Number):[8101,8129];
if (new Set(seeds).size!==seeds.length || seeds.some(s=>!Number.isInteger(s)||s<0||s>0xffffffff))
  throw Error('Se requieren semillas uint32 distintas');
const url='http://127.0.0.1:8881';
const sha=data=>createHash('sha256').update(data).digest('hex');
const file=name=>path.join(out,name);
const save=(name,data)=>fs.writeFileSync(file(name),JSON.stringify(data,(_,v)=>{
  if (typeof v==='number'&&!Number.isFinite(v)) throw Error('Valor no finito');
  return v;
},2)+'\n',{flag:'wx'});
const sources=['clon.js','clon-film.js','film.js'];
async function main() {
  const hashes={};
  for (const name of sources) {
    const local=fs.readFileSync(path.join(root,'docs',name));
    const response=await fetch(url+'/'+name);
    if (!response.ok || sha(local)!==sha(Buffer.from(await response.arrayBuffer()))) throw Error('Servidor ajeno: '+name);
    hashes[name]=sha(local);
  }
  // Lectura auxiliar de funciones privadas sin modificar la página ni instrumentar el render.
  const lines=fs.readFileSync(path.join(root,'docs/clon.js'),'utf8').split('\n');
  const cast=lines.findIndex(line=>line.includes('function neutralCast('))+1;
  const blocks=[[60,60,'clamp'],[64,122,'LIN'],[526,605,'function blurPlane'],
    [645,783,'glowSource'],[cast,cast+19,'function neutralCast']].map(([a,b,anchor])=>{
    if (!lines[a-1].includes(anchor)) throw Error('Revisar tramo de clon.js '+a);
    return lines.slice(a-1,b).join('\n');
  });
  fs.mkdirSync(out,{recursive:true});
  const start=new Date().toISOString(), browser=await launch();
  try {
    const {page,errors}=await openFlip(browser,{url,todoCargado:true,boot:false,
      context:{serviceWorkers:'block'},sceneCamera:{scene:'roomLit',w:640,h:480,fps:15}});
    for(const name of ['clon-refs','clon-estilos','clon-medida81','clon-banco81'])
      await page.addScriptTag({path:path.join(root,'tests/lib',name+'.js')});
    await page.addScriptTag({content:'window.internas81=(()=>{\n'+blocks.join('\n')+
      '\nreturn {softOf,glowOf,spectrum,fft1,neutralCast};})();'});
    await page.addScriptTag({path:path.join(root,'tests/lib/clon-sondas81.js')});
    const version=browser.version();
    const checks=await page.evaluate(()=>{
      const c=medida81.canvas(64), x=medida81.ctx(c);
      x.fillStyle='white'; x.fillRect(32,0,32,64);
      const a=medida81.describe(c);
      if(Math.abs(a.summary.L[2]-100)>1e-4 || a.summary.L[0]!==0 ||
        medida81.col(a.slices,a.slices)!==0 || medida81.error(a.data,a.data).px!==0) throw Error('escala OKLab');
      return {white:a.summary.L[2],black:a.summary.L[0]};
    });
    for (const seed of seeds) {
      const dir=String(seed);
      fs.mkdirSync(file(dir),{recursive:true});
      const cases=await page.evaluate(seed=>banco81.cases(seed),seed);
      if(cases.length!==24 || new Set(cases.map(r=>r.p)).size!==17) throw Error('cobertura');
      for(const [i,item] of cases.entries()) {
        const key=dir+'/'+String(i).padStart(2,'0');
        if(fs.existsSync(file(key+'.json'))) {
          const old=JSON.parse(fs.readFileSync(file(key+'.json')));
          if(old.hash!==sha(JSON.stringify(item))||JSON.stringify(old.hashes)!==JSON.stringify(hashes)
              ||old.rows.length!==4||old.rows.some(r=>!fs.existsSync(file(r.png)))) throw Error('No mezclar evidencias');
          continue;
        }
        const rows=await page.evaluate(r=>banco81.measure(r),item);
        if(errors.length) throw Error(errors.join('\n'));
        for(const r of rows) {
          r.png=key+'-'+r.kind+'-'+r.w+'.png';
          fs.writeFileSync(file(r.png),Buffer.from(r.strip,'base64'));
          delete r.strip;
        }
        save(key+'.json',{hash:sha(JSON.stringify(item)),hashes,rows});
        console.log(seed,i+1,'/ 24',item.scan,item.A,'→',item.B);
      }
    }
    // Al reanudar tras una interrupción, reconstruir únicamente el look de control si falta.
    if(!fs.existsSync(file('sondas.json'))) {
      const result=await page.evaluate(async seed=>{
        if(!window.look81) {
          const r=banco81.cases(seed)[0];
          window.look81=flipClon.learn(banco81.film(banco81.scene(r.A,512,512),r));
        }
        return sondas81();
      },seeds.at(-1));
      save('sondas.json',result);
    }
    if(errors.length) throw Error(errors.join('\n'));
    save('corrida.json',{start,end:new Date().toISOString(),version,seeds,hashes,checks});
  } finally {await browser.close();}
}
main().catch(e=>{console.error(e); process.exitCode=1;});
