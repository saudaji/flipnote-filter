'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {P,row,read,base,rampas,flags}=require('../tools/calibra/banco83.cjs');
const {run,render,plates}=require('../tools/calibra/grafica83.cjs');
const {all}=require('../tools/calibra/cartas83.cjs');
const {pair}=require('../tools/calibra/lamina83.cjs');
const {negs,chans,steps,slopes}=require('../tools/calibra/pendiente83.cjs');
const {jump}=require('../tools/calibra/cola83.cjs');
function assertCurve(records) {
  const failures=[];
  row(['lector','llaves','incremento6','stock6','i6','incremento','h','stock','i']);
  for(const type of ['continua','tabla','Metal','línea'])for(const stage of ['sola','todo']) {
    const scope=records.filter(r=>r[1]===type&&r[3]==='gris'&&r[4]==='Y');
    if(!scope.length)continue;
    const data=[];
    for(const key of negs) {
      const a=scope.find(r=>r[0]===key&&r[2]==='base');
      const b=scope.find(r=>r[0]===key&&r[2]===stage);
      assert.ok(a&&b,key);
      for(const [j,h] of steps.entries()){
        const col=7+2*j,delta=Math.abs(+b[col])-Math.abs(+a[col]);
        const t={delta,key,h,i:b[col+1]};
        data.push(t);
        if(h===6&&!(delta<=.35))failures.push([type,stage,t]);
      }
    }
    data.sort((a,b)=>b.delta-a.delta);
    const top=data[0],s=data.find(t=>t.h===6);
    row([type,stage,s.delta,s.key,s.i,top.delta,top.h,top.key,top.i]);
  }
  assert.deepEqual(failures,[]);
}
function continuous({key,names,ramps,opts}) {
  const {read,canvas,set}=B83;
  set(names);
  const w=2560,h=256;
  return ramps.map(colors=>{
    const p=canvas(w,h),ctx=p.getContext('2d');
    for(const [x,c] of colors.entries()){
      ctx.fillStyle='rgb('+c.map(Math.round).join(',')+')';
      ctx.fillRect(10*x,0,10,h);
    }
    const im=read(p,{stock:key,...opts});
    if(im.w!==w||im.h!==h)throw Error('ha cambiado el tamaño');
    return colors.map((_,x)=>{
      const s=[0,0,0];
      for(let y=64;y<192;y++)for(let i=0;i<10;i++)for(let c=0;c<3;c++)s[c]+=im.data[4*(y*w+10*x+i)+c];
      return s.map(v=>v/(1280*255));
    });
  });
}
function dot({key,names}){
  const {read,canvas,set}=B83; set(names);
  const p=canvas(480,320),ctx=p.getContext('2d'),result=[];
  for(let c=0;c<256;c++){
    ctx.fillStyle='black';ctx.fillRect(0,0,p.width,p.height);
    ctx.fillStyle='rgb('+[c,c,c].join(',')+')';
    ctx.beginPath();ctx.arc(240,160,40,0,2*Math.PI);ctx.fill();
    const im=read(p,{stock:key}),s=[];
    for(const j of [0,1])for(const sign of [-1,1])for(let k=-4;k<4;k++){
      const i=sign<0?-47:46,x=240+(j?i:k),y=160+(j?k:i);
      s.push(im.data[4*(y*480+x)]);
    }
    result.push(s.reduce((a,b)=>a+b,0)/s.length);
  }
  return result;
}
const variants=(old,prev,now)=>[
  ['base',old,[]],['antes-sola',prev,['foco']],['sola',now,['foco']],
  ['antes-todo',prev,all],['todo',now,all],['sin',now,all.filter(k=>k!=='foco')]];
async function actual(open) {
  const old=await open(base),prev=await open('62026b7'),now=await open();
  const records=[];
  row(['stock','tipo','etapa','cuña','medida','mín','máx',...steps.flatMap(h=>['h'+h,'c'+h]),'cMin','min180','cMin180']);
  for(const key of negs)for(const [label,page,names] of variants(old,prev,now)){
    const group=await page.evaluate(continuous,{key,names,ramps:rampas});
    for(const [i,r] of group.entries()){
      const data=r.map(c=>c.map(read));
      for(const [tag,fn] of Object.entries(chans)){
        const v=data.map(fn),d=v.slice(1).map((x,i)=>x-v[i]);
        const rec=[key,'línea',label,i?'cielo':'gris',tag,Math.min(...d),Math.max(...d),...slopes(v).flat(),d.indexOf(Math.min(...d)),Math.min(...d.slice(180)),d.indexOf(Math.min(...d.slice(180)),180)];
        records.push(rec);row(rec);
      }
    }
  }
  assertCurve(records);
}
async function lamp(open) {
  const key='CINE500T',old=await open(base),prev=await open('62026b7'),now=await open();
  row(['stock','estado','salto','en','R224','R240','R250','R254','R255']);
  for(const [tag,page,names] of variants(old,prev,now)){
    const s=await page.evaluate(dot,{key,names}),v=jump(s);
    row([key,tag,v,s.findIndex((x,i)=>i&&Math.abs(x-s[i-1])===v),...[224,240,250,254,255].map(i=>s[i])]);
  }
}
async function testChart(open) {
  const prev=await open('62026b7'),now=await open();
  const W=512,H=256,src=Buffer.alloc(3*W*H);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    const z=y<H/2?160+Math.floor(96*x/W):Math.min(255,Math.round(170+85*Math.exp(-(((x-256)/142)**2+((y-192)/40)**2))));
    src.fill(z,3*(y*W+x),3*(y*W+x+1));
  }
  for(const [name,names] of [['sola',['foco']],['todo',all]])for(const key of ['OCASO400','CINE250D']){
    const opts={stock:key};
    plates('F6-c',pair(await render(prev,names,opts,src,W,H),await render(now,names,opts,src,W,H),W,H),2*W,H,'rampa-'+key+'-'+name);
  }
}
if(require.main===module){
  const arg=process.argv[2];
  if(arg==='--gpu')run(actual);
  else if(arg==='--disco')run(lamp);
  else if(arg==='--lamina')run(testChart);
  else if(arg)assertCurve(fs.readFileSync(arg,'utf8').trim().split('\n').map(s=>s.split('\t')));
  else throw Error('Falta la medición pendiente83 o --gpu, --disco, --lamina');
}
module.exports={continuous,dot,assertCurve};
