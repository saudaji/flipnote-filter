'use strict';
const assert=require('node:assert/strict');
const {P,keys,flags,row,base,hue,turn,lab,gray,mean,read,encode,chroma,de00}=require('../tools/calibra/banco83.cjs');
const {camera}=require('../tools/calibra/color83.cjs');
const {oklab,colors,send}=require('../tools/calibra/cartas83.cjs');
const {modes,codes,measure,wedge}=require('../tools/calibra/campo83.cjs');
const {run,plates,render}=require('../tools/calibra/grafica83.cjs');
const {pair,W,H}=require('../tools/calibra/lamina83.cjs');
const ref=process.env.FILM_REF83||'actual';
const sets={curvas:['curvas'],entrada:['entrada'],CE:['curvas','entrada'],halo:['halo'],CH:['curvas','halo'],CD:['curvas','dir'],
  CO:['curvas','objetivo'],sinEntrada:modes.todo.filter(x=>x!=='entrada'),sinCurvas:modes.todo.filter(x=>x!=='curvas'),
  sinHalo:modes.sinHalo,sinDir:modes.sinDir,sinObjetivo:modes.sinObjetivo,todo:modes.todo};
const f4={RETRATO400:[50,35,27],CINE500T:[47,33,25],CINE250D:[47,33,25]};
const xyz=([r,g,b])=>[(.4124564*r+.3575761*g+.1804375*b)/.95047,
  .2126729*r+.7151522*g+.072175*b,(.0193339*r+.1191920*g+.9503041*b)/1.08883];
function root(c){
  const [x,y,z]=xyz(c).map(Math.cbrt);
  return [116*y-16,500*(x-y),200*(y-z)];
}
const angle=(a,b,fn)=>turn(hue(fn(a)),hue(fn(b)));
const feature=c=>xyz(c).map(v=>v<216/24389?'l':'r').join('');
function describe(stock,mode,place,code,a,b){
  row([ref,stock,mode,place,code.join('/'),angle(a,b,lab),angle(a,b,root),angle(a,b,oklab),de00(lab(a),lab(b)),
    chroma(lab(a)),chroma(lab(b)),feature(a),feature(b),...xyz(a),...xyz(b),...a.map(encode),...b.map(encode)]);
}
async function skin(open){
  const a=await open(base),b=await open(ref);
  const idx=colors.map((v,i)=>v.join('/')==='115/82/68'?i:-1).filter(i=>i>=0);
  assert.equal(idx.length,3);
  row(['ref','stock','grupo','lugar','código','hLab','hRaíz','hOK','dE00','C0','C1','XYZ0','XYZ1','x','y','z','X','Y','Z','r','g','b','R','G','B']);
  for(const [stock,code]of Object.entries(f4)){
    const albedo=[115,82,68];
    async function fields(page,names){
      async function draw(pattern,patch,cols){
        const c=await page.evaluate(send,{key:stock,names,colors:pattern,patch,cols,inside:16,opts:{}});
        return c.map(rgb=>rgb.map(read));
      }
      const atlas=await draw(colors,48,24);
      const flat=await draw([code,albedo],512,2);
      return [...idx.map(i=>atlas[i]),...flat];
    }
    const origin=await fields(a,[]),zero=camera(stock,[]).pixel(code);
    for(const [name,keys] of Object.entries(sets)){
      const test=await fields(b,keys);
      describe(stock,name,'continua',code,zero,camera(stock,keys).pixel(code));
      for(const [i,place]of [...idx.map(n=>'carta-'+n),'oscura','extensa'].entries())
        describe(stock,name,place,i===3?code:albedo,origin[i],test[i]);
    }
  }
  flags([]);
  if(process.argv.includes('--lamina')){
    for(const stock of ['RETRATO400','CINE500T']){
      const before=await render(b,modes.resto,{stock}),now=await render(b,modes.todo,{stock});
      plates('F7-c',pair(before,now,W,H),2*W,H,stock==='RETRATO400'?'lamina':'vecina');
    }
  }
}
async function contrast(open){
  const b=await open(ref),groups=['base','dir','objetivo','resto','todo'];
  const checks=await wedge(b,keys,groups);
  const fails=checks.filter(t=>t.test==='cuña'&&!t.ok);
  console.error('Cuña original fuera de margen',fails.map(t=>[t.stock,t.mode,t.g]));
  for(const mode of groups){
    const set=checks.filter(t=>t.mode===mode);
    const papers=set.filter(t=>t.test==='papel'),push=set.filter(t=>t.test==='empuje');
    assert.ok(papers.every((p,i)=>Math.abs(p.rgb[1][1]-.18)<.02&&(!i||p.green>papers[i-1].green+.08)));
    assert.ok(push.every((p,i)=>!i||p.green>push[i-1].green+.03));
    if(mode==='base')assert.ok(set.every(t=>t.test!=='cuña'||t.ok));
  }
  row(['stock','grupo','c−','c+','EVentregado','γoriginal','γefectiva','γsRGB','γcontinua']);
  const levels=[-5,-4,-3,-2,-1,0,1,2].map(e=>Math.round(255*encode(.18*2**e)));
  for(const t of checks.filter(t=>t.test==='cuña')){
    const {stock,mode}=t,names=modes[mode],cam=camera(stock,names);
    const input=P.codeLight(codes[6]/255)/P.codeLight(codes[4]/255);
    const gain=ev=>mean(P.develop(cam.film,cam.table,gray(.18*2**ev)).print);
    const rgb=await b.evaluate(measure,{opts:{stock,grain:false},levels,names});
    const g=Math.log2(mean(rgb[6])/mean(rgb[4]))/2;
    const eff=2*t.g/Math.log2(input),Gc=Math.log2(gain(1)/gain(-1))/2;
    row([stock,mode,codes[4],codes[6],Math.log2(input),t.g,eff,g,Gc]);
    if(stock==='BNFINO100'&&mode==='todo'){
      assert.ok(Math.abs(eff-1.8)<.04);assert.ok(Math.abs(g-1.8)<.04);assert.ok(Math.abs(Gc-1.8)<.04);
    }
  }
  flags([]);
  if(process.argv.includes('--estricto'))assert.deepEqual(fails,[]);
}
if(require.main===module)run(process.argv.includes('--piel')?skin:contrast);
module.exports={skin,contrast,angle,root,xyz};
