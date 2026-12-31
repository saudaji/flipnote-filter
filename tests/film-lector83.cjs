'use strict';
const assert=require('node:assert/strict');
const {P,row,keys}=require('../tools/calibra/banco83.cjs');
const {run,unpack,plates}=require('../tools/calibra/grafica83.cjs');
const {scene,pair}=require('../tools/calibra/lamina83.cjs');
const {measure,patches}=require('../tools/calibra/textura83.cjs');
const {crop}=require('../tools/calibra/dosis83.cjs');
const {memory}=require('./film-coste83.cjs');
const all=Object.keys(P.F83),scan=['escaner'];
async function compare(open,lamina){
  const prev=await open('cfec2e5'),curr=await open();
  let cases=0;
  for(const w of [1024,2560]){
    const h=w*.75,src=scene(w,h).toString('base64');
    for(const p of [prev,curr])await p.evaluate(({src,w,h})=>{B83.chart=B83.from(w,h,src)},{src,w,h});
    for(const stock of ['RETRATO400','CALIDO200'])for(const format of [2,3,4,5]){
      for(const [names,paper,grain]of [[scan,1,true],[scan,P.SCAN,true],[all,P.SCAN,false],[all,1,true],[all,P.SCAN,true]]){
        const opt={stock,format,paper,grain,seed:7.31,live:w===1024};
        const config={opts:opt,names,w:200,h:112,zones:[[.247,.146],[.682,.163],[.337,.469],[.834,.495],[.241,.82],[.828,.851]]};
        const a=unpack(await prev.evaluate(crop,config)),b=unpack(await curr.evaluate(crop,config));
        if(w===1024&&paper===P.SCAN&&grain&&names===all){
          if(lamina&&(format===3||format===5))plates('F3-b',pair(a,b,400,336),800,336,
            stock==='CALIDO200'&&format===5?'lamina':stock.toLowerCase()+'-'+format);
        }else{
          assert.ok(a.equals(b),[stock,w,format,names.length,paper,grain].join(' '));cases++;
        }
      }
    }
  }
  console.error('Recortes sin cambio',cases);
}
async function test(open){
  const small=process.argv.includes('--minimo');
  if(process.argv.includes('--cotejo'))await compare(open,process.argv.includes('--lamina'));
  const p=await open('actual',memory),problems=[];
  for(const format of [2,3,4,5]){
    const page=await open('actual',memory);
    const [base,solo]=await page.evaluate(({format,scan})=>{
      const src=B83.canvas(1024,768),out=[];
      for(const paper of [1,scan]){
        B83.set(paper===1?[]:['escaner']);
        B83.develop(src,{stock:'RETRATO400',paper,format,grain:true,live:true});
        out.push(alloc83(B83.gl).peak/2**20);
      }
      return out;
    },{format,scan:P.SCAN});
    console.error('Memoria al cambiar',format,base,solo,solo/base-1);
    if(solo>base*1.15)problems.push(['memoria',format,base,solo]);
    await page.close();
  }
  row(['perfil','mm','σY','σL','σab','ρL','razónY','razónL','razónab']);
  const stocks=small?['CALIDO200']:keys.filter(k=>P.STOCKS[k].kind==='negative');
  for(const key of stocks)for(const i of small?[5]:[2,3,4,5]){
    const a=await measure(p,all,key,i,patches.gris,{paper:P.SCAN},['visor','foto'],null,false);
    const v=a.visor,r=a.reducida;
    const z=[r.y.sd/v.y.sd,r.l.sd/v.l.sd,r.c/v.c];
    row([key,P.FORMATS[i].mm,v.y.sd,v.l.sd,v.c,v.auto,...z]);
    if(z.some(x=>!(x>=.95&&x<=1.05)))problems.push([key,i,...z]);
  }
  assert.deepEqual(problems,[]);
}
if(require.main===module)run(test);
module.exports={test,compare};
