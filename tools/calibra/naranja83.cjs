'use strict';
// Naranja de 05.1. Separar lectura física, vecindad y discretización.
// La cámara puede recortar un solo canal sin que la fuente sea monocromática.
const {P,base,gray,row,flags,luma,encode,read,lab,de00}=require('./banco83.cjs');
const {camera}=require('./color83.cjs');
const {all,sets,send}=require('./cartas83.cjs');
const {run}=require('./grafica83.cjs');
const key='VIVA50',prev='ec52ac2';
const pairs=[[250,127,54],[253,132,35],[255,155,62],[255,157,35]];
const std=[...pairs,[255,255,255],[255,0,0],[255,255,0],[255,0,255],[0,255,255],[0,255,0],[0,0,255],[255,199,163]];
const range=(a,b,fn)=>Array.from({length:b-a+1},(_,i)=>fn(i+a));
const ramps={
  ...Object.fromEntries(pairs.map((c,k)=>['fijo'+(k+1),range(235,255,r=>c.map(t=>r*t/c[0]))])),
  azul:range(0,127,b=>[255,156,b]),verde:range(0,255,g=>[255,g,0]),rojo:range(235,255,r=>[r,0,0]),
  verde35:range(0,255,g=>[255,g,35]),piel:sets.luces,gris:range(170,255,gray),
  diago1:range(0,19,i=>pairs[0].map((c,k)=>c+i*(pairs[1][k]-c)/19)),
  diago2:range(0,27,i=>pairs[2].map((c,k)=>c+i*(pairs[3][k]-c)/27))};
function model(cam,how='real'){
  const {film:f,lu}=cam;
  const smooth=(a,b,v)=>{const t=P.clamp((v-a)/(b-a),0,1);return t*t*(3-2*t)};
  return c=>{
    const code=c.map(t=>t/255),rgb=code.map(P.codeLight);
    const [M,S,m]=[...code].sort((a,b)=>b-a);
    const a=Math.max(...rgb),y=luma(rgb),pure=1-m/M;
    const excess=Math.max(0,1-(P.codeLight(S)+P.codeLight(m))/Math.max(a,1e-10));
    const q=how==='media'?0:how.startsWith('sola')?excess**2:how.startsWith('mixta')?(Math.max(0,1-(S+m)/M)*excess)**2:how.startsWith('angulo')?excess**4:how==='dos'?smooth(.65,.85,1-S/M):
      how==='cono'?Math.max(0,1-(S+m)/M)**2:how==='cuarta'?(1-P.codeLight(S)/a)**4:
      how==='max'?1:smooth(.65,.85,pure);
    const b=a+(y-a)*lu.look*(1-q),t=b-lu.k;
    let lift=t>0?(lu.k+t/(1-t/lu.w))/b:1;
    let probe;
    if(how==='real')probe=P.developCode(f,cam.table,code);
    else {
      const response=u=>{
        const t=u-lu.k;
        let f=t>0?(lu.k+t/(1-t/lu.w))/u:1;
        if(lu.foco&&u>lu.foco[0]){
          const z=24*(u*f-lu.foco[1])/(lu.foco[2]+11*(u*f-lu.foco[1]));
          f+=(lu.foco[3]/u-f)*z*z;
        }
        return f;
      };
      lift=response(b);
      if(how.endsWith('Geo'))lift=Math.sqrt(lift*response(a+(y-a)*lu.look));
      if(how.startsWith('vertice')){
        const p=((M-S)**2+(S-m)**2)/Math.max(M*M,1e-12);
        const W=x=>smooth(0,1,x/Math.max(M,1e-9));
        const r=(1-W(S))**2+(W(S)-W(m))**2;
        const e=+how.at(-1),u=Math.max(0,(a-lu.k)/(1-lu.k));
        const w=how[8]==='W'?r**e:how[8]==='T'?smooth(0,1,p**e):how[8]==='D'?smooth(0,1,r**e):p**e;
        const g=response(a+(y-a)*lu.look);
        const t=how[7]==='Q'?u*u:how[7]==='H'?u**3*(4-3*u):smooth(0,1,u*u);
        lift=g**(1-w)*8**(w*t);
      }
      // Misma química en un punto multiplicando la luz antes de la cuña.
      const u=rgb.map(v=>v*P.cameraGain()*lift);
      const a0=P.develop(f,null,u,0,0),print=cam.positive(a0.n,true);
      probe={...a0,print,lift};
    }
    const out=probe.print.map(v=>255*encode(v));
    return {rgb:out,lift:probe.lift,x:probe.H.map(v=>Math.log10(v)),n:probe.n,b,pure,raw:cam.print(probe.n).map(v=>255*encode(v))};
  };
}
function slope(series) {
  const stats=series.slice(1).map((rgb,i)=>{
    const p=series[i],delta=rgb.map((v,j)=>v-p[j]);
    const C=t=>lab(t.map(v=>read(v/255)));
    return [i,Math.max(...delta.map(Math.abs)),Math.abs(delta[1]),luma(delta),de00(C(p),C(rgb))];
  });
  const top=(j,s=1)=>stats.reduce((p,t)=>s*t[j]>s*p[j]?t:p);
  return [top(1)[1],top(1)[0],top(2)[2],top(2)[0],top(3,-1)[3],top(3)[3],top(4)[4]];
}
const show=(key,reader,tag,colors)=>row([key,reader,tag,...slope(colors),...colors[0],...colors.at(-1)]);
function point(key,stage,reader,tag,c,p) {
  row([key,stage,reader,tag,c.join('/'),p.pure,p.b,p.lift,...p.x,...p.n,...p.rgb,...p.raw]);
}
function cpu(key,lut,names,label,how,detail,quant=false,prepared=null){
  const cam=camera(key,names,lut,{},prepared),get=model(cam,how);
  const tag=label+'-'+how,stage=lut?'tabla':'continua';
  if(detail)for(const c of std) {
    const d=get(c);
    point(key,stage,tag,'liso',c,d);
    if(lut)point(key,stage,tag,'tabla32',c,{...d,rgb:cam.pixel(c).map(v=>255*encode(v))});
  }
  else for(const [k,colors] of Object.entries(ramps)){
    const rgb=colors.map(c=>{const v=quant?c.map(Math.round):c;return lut?cam.pixel(v).map(x=>255*encode(x)):get(v).rgb});
    show(key,stage+'-'+tag,k,rgb);
  }
  return cam;
}
function head(detail=false) {
  row(detail?['stock','etapa','grupo','método','código','p','b_antes','ganancia','xr','xg','xb','nr','ng','nb','r','g','b','sinR','sinG','sinB']:
    ['stock','etapa','prueba','maxΔrgb','i','maxΔG','i','minΔY','maxΔY','maxΔE00','r0','g0','b0','r1','g1','b1']);
}
const groups={base:[],sola:['foco'],todo:all};
async function flat(open,ref,key,detail) {
  const before=await open(base),page=await open(ref);
  for(const [tag,names] of Object.entries(groups)){
    const target=tag==='base'?before:page;
    const render=async(colors,patch,cols,inside,opts={})=>(await target.evaluate(send,{key,names,colors,patch,cols,inside,opts})).map(v=>v.map(t=>255*t));
    if(detail) {
      for(const side of [3,4,32]){
        const rgb=await render(std,side===3?159:160,4,side);
        for(let i=0;i<std.length;i++)row([key,'Metal',tag,'centro'+side,std[i].join('/'),'','','','','','','','','',...rgb[i]]);
      }
    }else{
      const src=Object.values(ramps).flat().map(c=>c.map(Math.round)),buf=await render(src,64,32,16);
      let start=0;
      for(const [k,v] of Object.entries(ramps))show(key,'Metal-'+tag,k,buf.slice(start,start+=v.length));
    }
  }
  await before.close();await page.close();
}
async function main(){
  const args=process.argv.slice(2),get=(k,d)=>args.find(t=>t.startsWith('--'+k+'='))?.slice(k.length+3)||d;
  const keys=get('stocks',key).split(','),detail=args.includes('--puntos'),quant=args.includes('--8bits'),test=args.includes('--modelos');
  head(detail);
  if(!args.includes('--solo-gpu'))for(const k of keys)for(const [label,names] of Object.entries(groups)) {
    let prep=null;
    for(const how of test?['real','media','dos','cono','cuarta','sola','solaGeo','mixtaGeo','anguloGeo']:['real'])
      prep=cpu(k,false,names,label,how,detail,quant,prep);
    if(!test)cpu(k,true,names,label,'real',detail,quant);
  }
  flags([]);
  if(!test&&!args.includes('--cpu'))await run(async open=>{for(const k of keys)await flat(open,get('ref','actual'),k,detail)});
}
if(require.main===module)main();
module.exports={model,ramps,groups,key,pairs,std,slope,head,show,point,prev};
