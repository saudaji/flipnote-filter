'use strict';
// Valora lo que observa el instrumento original. No recodifica los RMS
// ni modifica la lista de rutas, unidades, pesos o tolerancias de la ficha.
const {P,keys,flags,row}=require('./banco83.cjs');
const {split,score,comparable}=require('./reserva83.cjs');
const {compara}=require('./compara.cjs');
const {routes,measurement}=require('./ajuste83.cjs');
const path=require('node:path'),fs=require('node:fs');
const {evidencia}=require('./banco83.cjs');
function stats(rows) {
  const s=score(rows);
  return [s.dentro,s.n,s.rms];
}
function evaluate(names,filename) {
  const parts=split(filename);
  const all=[];
  for(const which of ['train','test']) {
    const doc=parts[which];
    flags([]);const old=compara(doc,'normal');
    flags(names);const current=compara(doc,'normal');
    for(const [key,list] of Object.entries(current)) {
      const fit=P.prepare(key).curve83;
      for(const [i,a]of list.entries()) {
        if(a.magnitud!==old[key][i].magnitud) throw Error('orden');
        all.push({which,key,fit:!!fit,old:old[key][i],result:a});
      }
    }
    for(const key of [...Object.keys(old),'aplicables','todas']) {
      const list=all.filter(v=>v.which===which&&(key==='aplicables'?v.fit:key==='todas'||key===v.key));
      const cols=list.filter(v=>routes.test(v.old.magnitud));
      row([which,key,...stats(list.map(v=>v.old)),...stats(list.map(v=>v.result)),
        ...stats(cols.map(v=>v.old)),...stats(cols.map(v=>v.result))]);
    }
  }
  flags([]);
  return all;
}
function run(names,alt) {
  const dir=path.join(evidencia,'datos');
  const file=alt?path.join(dir,fs.readdirSync(dir).find(f=>/^objetivos-alt-.*\.json$/.test(f))):undefined;
  row(['grupo','película','antes','n','rms0','ahora','n','rms1','curva0','n','rms0','curva1','n','rms1']);
  const all=evaluate(names,file);
  row(['grupo','película','magnitud','comparable','publicado','tol','antes','ahora','e0','e1','dentro0','dentro1']);
  for(const {which,key,old:a,result:b}of all)
    row([which,key,a.magnitud,comparable(b),a.objetivo,a.tolerancia,a.nuestro,b.nuestro,a.error,b.error,a.dentro,b.dentro]);
  if(alt||!names.includes('curvas'))return;
  const params=JSON.parse(fs.readFileSync(path.join(dir,'F4-ajuste.json'),'utf8'));
  let max=0;
  for(const key of Object.keys(params)) {
    flags([]);
    const ref=measurement(P.prepare(key))(params[key].flat());
    for(const v of all.filter(v=>v.key===key&&v.fit&&routes.test(v.old.magnitud))) {
      const z=v.result;
      max=Math.max(max,Math.abs(z.nuestro-ref(z.magnitud)));
    }
  }
  console.error('mayor diferencia con el cálculo directo del ajuste',max);
}
if(require.main===module)run(process.argv.slice(2).filter(k=>k in P.F83),process.argv.includes('--alt'));
module.exports={evaluate};
