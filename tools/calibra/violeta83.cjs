'use strict';
// 05.2. Misma emisión azul, con y sin rojo. Segundo control a Y constante.
const {P,flags,lab,encode,read,turn,hue,de00,row,base}=require('./banco83.cjs');
const {oklab,send}=require('./cartas83.cjs');
const {run}=require('./grafica83.cjs');
const {colors,blue,violet,old,profile,matrix,sensor,readings,inner}=require('./metameros83.cjs');
const stock='CINE500T',all=Object.keys(P.F83);
const code=rgb=>rgb.map(v=>255*encode(v)),cut=c=>c.map(v=>P.clamp(v,0,1));
const degrees=(a,b,fn=lab)=>turn(hue(fn(a)),hue(fn(b)));
const diff=(a,b)=>[de00(lab(a),lab(b)),degrees(a,b),degrees(a,b,oklab)];
const ev=(a,b)=>Math.log2(a/b);
const stages=['entrada','papel','limitado','ref','refLimitada','sinMatiz','final','digital'];
function processOf(f,table,c,E,paper){
  const rgb=c.map(x=>x/255),entrada=rgb.map(read),physical=E.map(r=>inner(r,entrada));
  const q=P.developCode({...f,E},table,rgb);
  const raw=paper(q.n),ref=table.printRef?table.printRef(q.n):table.print(q.n);
  const final=cut(q.print),digital=code(final).map(v=>read(Math.round(v)/255));
  return {code:c,physical,H:q.H,lift:q.lift,D:q.D,n:q.n,entrada,papel:raw,limitado:cut(raw),
    ref,refLimitada:cut(ref),sinMatiz:cut(table.print(q.n)),final,digital};
}
const pairs=[[0,1],[0,2],[3,4],[3,5],[6,7],[6,8],[0,3],[0,6],[3,6]];
const targets=colors.flatMap(c=>[c,blue(c),code(violet(c)[2])]);
function trials(f,names,U=old,custom=null){
  flags(names);
  const stock=custom||f.stock;
  const E=matrix(sensor({...f,stock}),U);
  const table=P.printTable(f,2),paper=P.negativePrint(f,1).print;
  return targets.map(c=>processOf(f,table,c,E,paper));
}
function describe(name,output,verbose){
  if(verbose)for(const [i,x]of output.entries()){
    row([name,i+1,...x.code,...x.physical,x.lift,...x.H,...x.D,...x.n,...x.papel,...x.ref,...x.sinMatiz,...code(x.final)]);
  }else for(const [i,j]of pairs){
    const x=output[i],y=output[j];
    row([name,i+1,j+1,...x.physical.map((v,c)=>ev(v,y.physical[c])),...x.H.map((v,c)=>ev(v,y.H[c])),
      ...x.D.map((v,c)=>v-y.D[c]),...stages.flatMap(k=>diff(x[k],y[k]))]);
  }
}
function header(verbose){
  const rgb=k=>Array.from('RGB',x=>k+x);
  row(verbose?['modelo','i',...rgb('c'),...rgb('S'),'factor',...rgb('H'),...rgb('D'),...rgb('n'),...rgb('papel'),...rgb('ref'),...rgb('sinMatiz'),...rgb('salida')]:
    ['modelo','i','j',...rgb('EVs'),...rgb('EVh'),...rgb('ΔD'),...stages.flatMap(k=>['ΔE00','hLab','hOK'].map(t=>t+'_'+k))]);
}
function report(verbose){
  header(verbose);
  const test=profile(stock,readings());
  for(const [group,names]of Object.entries({origen:[],entrada:['entrada'],sinFoco:all.filter(x=>x!=='foco'),
    ...(all.includes('matiz')?{sola:['matiz'],sin:all.filter(x=>x!=='matiz')}:{}),todo:all})){
    flags(names);const f=P.prepare(stock);
    describe(group,trials(f,names),verbose);
    describe(group+'-bandas',trials(f,names,old,test.stock),verbose);
  }
  flags([]);
}
async function compare(open){
  row(['ref','grupo','i','j','R','G','B','Rx','Gx','Bx','ΔE00','hLab','hOK']);
  for(const [ref,sets]of [[base,{origen:[]}],['ec52ac2',{ec:all}],['33d3797',{previo:all}],['actual',{off:[],...(all.includes('matiz')?{sola:['matiz'],sin:all.filter(x=>x!=='matiz')}:{}),
    ...(all.includes('espectro')?{espectro:['espectro'],sinEspectro:all.filter(x=>x!=='espectro')}:{}),todo:all}]]){
    const page=await open(ref);
    for(const [group,names]of Object.entries(sets)){
      const rgb=await page.evaluate(send,{key:stock,names,opts:{grain:false},colors:targets.map(c=>c.map(Math.round)),cols:3,patch:256,inside:32});
      for(const [i,j]of pairs){
        const x=rgb[i],y=rgb[j];
        row([ref,group,i+1,j+1,...x.map(v=>v*255),...y.map(v=>v*255),...diff(x.map(read),y.map(read))]);
      }
    }
    await page.close();
  }
}
if(require.main===module) {
  if(process.argv.includes('--gpu'))run(compare);
  else report(process.argv.includes('--valores'));
}
module.exports={code,cut,diff,stages,processOf,trials,pairs,targets,describe,header,compare};
