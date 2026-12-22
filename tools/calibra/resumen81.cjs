// Solo lee los resultados de banco81, sin volver a aprender ni pintar.
'use strict';
const fs=require('node:fs'), path=require('node:path');
if (!process.env.FLIP_EVIDENCE) throw Error('Falta FLIP_EVIDENCE');
const root=path.resolve(process.env.FLIP_EVIDENCE);
const read=f=>JSON.parse(fs.readFileSync(path.join(root,f),'utf8'));
const {seeds}=read('corrida.json');
const avg=a=>a.reduce((s,x)=>s+x,0)/a.length;
const q=(a,p)=>a.slice().sort((a,b)=>a-b)[Math.ceil(a.length*p)-1];
const med=a=>{
  const v=a.slice().sort((a,b)=>a-b);
  return (v[(v.length-1)>>1]+v[v.length>>1])/2;
};
function ranks(a) {
  const sorted=a.slice().sort((a,b)=>a-b);
  return a.map(v=>(sorted.indexOf(v)+sorted.lastIndexOf(v))/2);
}
function rho(x,y) {
  const center=a=>{const m=avg(a);return a.map(v=>v-m);};
  const u=center(ranks(x)), v=center(ranks(y));
  return avg(u.map((s,i)=>s*v[i]))/Math.sqrt(avg(u.map(s=>s*s))*avg(v.map(s=>s*s)));
}
function reference(rows) {
  return rows.filter(r=>r.w===360).map(r=>{
    const pair=rows.filter(s=>s.kind===r.kind && s.p===r.p && s.scan===r.scan);
    if(pair.length!==2) throw Error('par incompleto');
    return {fit:r.fit,px:avg(pair.map(s=>s.px)),png:r.png};
  });
}
// Regresión isotónica descendente con pesos por referencia y empates de nota.
function fit(train) {
  const blocks=[];
  for (const score of [...new Set(train.map(r=>r.fit))].sort((a,b)=>a-b)) {
    const values=train.filter(r=>r.fit===score).map(r=>r.px);
    blocks.push({lo:score,hi:score,n:values.length,value:avg(values)});
    while(blocks.length>1 && blocks.at(-2).value<blocks.at(-1).value) {
      const b=blocks.pop(), a=blocks.pop();
      blocks.push({lo:a.lo,hi:b.hi,n:a.n+b.n,value:(a.value*a.n+b.value*b.n)/(a.n+b.n)});
    }
  }
  return blocks;
}
function calibration(rows,train) {
  const blocks=fit(train), x=rows.map(r=>r.fit), y=rows.map(r=>r.px);
  const pred=x.map(v=>blocks.find((b,i)=>i===blocks.length-1 || v<=(b.hi+blocks[i+1].lo)/2).value);
  return {blocks,rho:rho(x,y),rhoPred:rho(pred,y),mae:avg(y.map((v,i)=>Math.abs(v-pred[i]))),
    constant:avg(y.map(v=>Math.abs(v-med(train.map(r=>r.px))))),high:rows.filter(r=>r.fit>=80&&r.px>6).length};
}
const validRatio=r=>r.ratio!=null && r.ratio>=.9 && r.ratio<=1.1;
const light=r=>Math.max(...r.delta.map(Math.abs))<=2;
function metrics(a) {
  const count=fn=>a.filter(fn).length, mean=f=>avg(a.map(f));
  return {n:a.length,ratio:count(validRatio),gray:count(r=>r.ratio!=null&&r.ratio<.9),
    undefined:count(r=>r.ratio==null),light:count(light),levels:[0,1,2].map(i=>mean(r=>Math.abs(r.delta[i]))),
    px:mean(r=>r.px),p95:q(a.map(r=>r.px),.95),p95pixels:mean(r=>r.p95),
    passPx:count(r=>r.px<=3 && r.p95<=6),col:mean(r=>r.col),cleanCol:mean(r=>r.cleanCol),
    passCol:count(r=>r.col<=3),all:count(r=>validRatio(r)&&light(r)&&r.px<=3&&r.p95<=6&&r.col<=3),
    oracleFails:count(r=>r.truthCol>3),impossible:count(r=>Math.max(r.floor.chroma,...r.floor.light)>3),
    lower:mean(r=>Math.max(r.floor.chroma,...r.floor.light)),
    jointLower:mean(r=>Math.hypot(r.floor.chroma,Math.max(...r.floor.light)))};
}
const id=r=>r.png.split('-')[0];
const groups=seeds.map(seed=>{
  const rows=Array.from({length:24},(_,i)=>read(seed+'/'+String(i).padStart(2,'0')+'.json').rows).flat();
  if(rows.length!==96 || new Set(rows.map(r=>r.png)).size!==96 || rows.some(r=>r.A===r.B)) throw Error('cobertura');
  const refs=reference(rows), clean=rows.filter(r=>r.kind==='limpia'), low=clean.filter(r=>r.low&&r.ref.c>=3&&r.ref.c<=10);
  return {seed,rows,refs,low};
});
const summaries=groups.map(({seed,rows,refs,low})=>{
  const splits={all:rows,scan:rows.filter(r=>r.scan!=='base'),base:rows.filter(r=>r.scan==='base')};
  for (const key of ['limpia','foto',360,1280]) splits[key]=rows.filter(r=>r.kind===key||r.w===key);
  const ms=rows.filter(r=>r.w===360).map(r=>r.ms);
  return {seed,metrics:Object.fromEntries(Object.entries(splits).map(([k,v])=>[k,metrics(v)])),
    low:[false,true].map(b=>{const a=low.filter(r=>r.clones===b);
      return {clones:b,n:a.length,med:a.length?med(a.map(r=>r.low.slope)):null,under:a.filter(r=>r.low.ratio<.7).length};}),
    calibration:calibration(refs,groups[0].refs),ms:[med(ms),q(ms,.95),Math.max(...ms)]};
});
fs.writeFileSync(path.join(root,'resumen.json'),JSON.stringify(summaries,null,2)+'\n');
const columns=['png','seed','p','scan','strength','kind','A','B','w','h','fit','grade','clones',
  'ms','px','p95','col','cleanCol','truthCol','ratio','refC','gotC','truthC','delta1','delta50','delta99',
  'floorL','floorC','slope','soft','grainAmount','limited','screen'];
const table=groups.flatMap(g=>g.rows).map(r=>{
  const extra={refC:r.ref.c,gotC:r.got.c,truthC:r.truth.c,delta1:r.delta[0],delta50:r.delta[1],
    delta99:r.delta[2],floorL:Math.max(...r.floor.light),floorC:r.floor.chroma,
    slope:r.low?.slope,grainAmount:r.grain.amount};
  return columns.map(k=>r[k]??extra[k]??'').join(',');
});
fs.writeFileSync(path.join(root,'casos.csv'),[columns.join(','),...table].join('\n')+'\n');
const {rows}=groups.at(-1);
function worst(a,fn,n) {
  const seen=new Set();
  return a.slice().sort((x,y)=>fn(y)-fn(x)).filter(r=>{
    if(seen.has(id(r))) return false;
    seen.add(id(r)); return true;
  }).slice(0,n);
}
const selection=[
  ...worst(rows,r=>r.px,4).map(r=>['Mayor error frente al revelado',r]),
  ...worst(rows.filter(r=>r.scan!=='base'),r=>r.px,3).map(r=>['Escaneos con mayor error',r]),
  ...worst(rows.filter(r=>r.ref.c>=3),r=>-r.ratio,3).map(r=>['Mayor pérdida de croma',r])
];
fs.writeFileSync(path.join(root,'seleccion.json'),JSON.stringify(selection.map(([title,r])=>[title,r.png]))+'\n');
async function contact() {
  const {launch}=require('../../tests/lib/harness.cjs'), browser=await launch();
  try {
    const page=await browser.newPage();
    const png=await page.evaluate(async list=>{
      const canvas=document.createElement('canvas');
      canvas.width=1000; canvas.height=116+list.length*262;
      const x=canvas.getContext('2d');
      x.fillStyle='#181c24'; x.fillRect(0,0,canvas.width,canvas.height);
      function label(text,x0,y,size,color,bold=false) {
        x.font=(bold?'600 ':'')+size+'px sans-serif'; x.fillStyle=color; x.fillText(text,x0,y);
      }
      label('CLON   /   81     •     Validación con escena distinta',25,37,24,'#ffffff',true);
      label('d_px frente a la verdad   ·   c = croma de salida / referencia   ·   ΔL = salida − referencia',26,65,16,'#aab9cb');
      ['Referencia','CLON  v172','Verdad en la otra escena'].forEach((s,i)=>label(s,26+320*i,101,19,'#88ddcb',true));
      for (const [i,[title,r,data]] of list.entries()) {
        const y=115+262*i, img=new Image();
        img.src='data:image/png;base64,'+data; await img.decode();
        x.fillStyle='#28303c'; x.fillRect(20,y,960,32);
        label(title,26,y+21,14,'#ffcf8c',true);
        label(r.png.split('/')[1].slice(0,-4)+'   '+r.scan+'   '+r.A+' → '+r.B,265,y+21,14,'#ffffff');
        label('d_px '+r.px.toFixed(1)+'    c '+(r.ref.c<1e-5?'≈0 ref.':r.ratio.toFixed(2))+'    ΔL '+r.delta.map(v=>v.toFixed(0)).join(' / '),670,y+21,14,'#e5edf8');
        x.drawImage(img,20,y+34);
      }
      return canvas.toDataURL('image/png').split(',')[1];
    },selection.map(([title,r])=>[title,r,fs.readFileSync(path.join(root,r.png),'base64')]));
    fs.writeFileSync(path.join(root,'contacto.png'),Buffer.from(png,'base64'));
  } finally {await browser.close();}
}
contact().catch(e=>{console.error(e);process.exitCode=1;});
