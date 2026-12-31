'use strict';
// La partición se congela por orden de aparición dentro de cada película,
// sin mirar resultados, incertidumbres ni familias de magnitudes.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {evidencia}=require('./banco83.cjs');
const {validar,compara}=require('./compara.cjs');
const folder=path.join(evidencia,'datos');
const file=path.join(folder,'objetivos.json');
function split(fileName=file) {
  const buf=fs.readFileSync(fileName),doc=validar(JSON.parse(buf));
  const digest=createHash('sha256').update(buf).digest('hex');
  const trains={},tests={},list={};
  for(const [key,f] of Object.entries(doc.peliculas)) {
    const entries=Object.entries(f.objetivos);
    const take=held=>({...f,objetivos:Object.fromEntries(entries.filter((_,i)=>((i+1)%5===0)===held))});
    trains[key]=take(false);tests[key]=take(true);
    list[key]=Object.keys(tests[key].objetivos);
  }
  return {train:{...doc,peliculas:trains},test:{...doc,peliculas:tests},list,digest};
}
const comparable=o=>!o.diagnostico && !o.aproximado && o.error!==null;
function score(rows) {
  const a=rows.filter(comparable);
  return {dentro:a.filter(r=>r.dentro).length,n:a.length,total:rows.length,
    rms:Math.sqrt(a.reduce((s,r)=>s+r.peso*(r.error/r.tolerancia)**2,0)/a.reduce((s,r)=>s+r.peso,0))};
}
function manifest(fileName=file) {
  const {digest,list,train,test}=split(fileName);
  const size=obj=>Object.values(obj.peliculas).flatMap(f=>Object.keys(f.objetivos)).length;
  console.log('SHA256 '+digest+'\nAjuste '+size(train)+' · Reserva '+size(test));
  for(const [key,routes] of Object.entries(list))console.log(key+'\t'+routes.join('\t'));
}
if(require.main===module) {
  if(process.argv.includes('--base')) {
    const sets=split();
    for(const name of ['train','test']) {
      const raw=compara(sets[name],'normal');
      console.log(name,score(Object.values(raw).flat()));
      for(const [key,rows] of Object.entries(raw)) console.log(key,score(rows));
    }
  } else {
    manifest();
    for(const f of fs.readdirSync(folder).filter(f=>/^objetivos-alt-.*\.json$/.test(f)))manifest(path.join(folder,f));
  }
}
module.exports={split,score,comparable};
