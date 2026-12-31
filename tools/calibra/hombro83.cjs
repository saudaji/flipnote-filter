'use strict';
// Proyección de la diapositiva. Ensayo puntual sobre las tablas originales
// con una sola preparación de cuña. Ejecutar con FILM_REF83=d6eb114.
const {P,row,gray,lab,encode,median,unhalf,f16,de00,muestras,rampas}=require('./banco83.cjs');
const {camera}=require('./color83.cjs');
const {wedge}=require('./luces83.cjs');
const {positive}=require('./focos83.cjs');
const {slope}=require('./pendiente83.cjs');
const profile='VIVA50',all=Object.keys(P.F83);
function curve(m,floor){
  if(!m)return {a:0,limit:0,map:y=>y};
  const t=(1+Math.sqrt(2/(3*m-1)))/3;
  const beta=x=>(6.75*x*(1-x)**2)**m;
  const a=(1-floor)*t*(1-t)/((3*t-1)*m*beta(t));
  return {a,limit:.18+.82*t,map:y=>y<=.18?y:y+.82*a*beta((y-.18)/.82)};
}
function projected(cam,map){
  const coord=cam.table.coord.slice();
  for(let i=3;i<coord.length;i+=4)coord[i]=P.toHalf(Math.sqrt(map(unhalf(coord[i])**2)));
  return {...cam,table:{...cam.table,coord}};
}
function reader(cam,value,end){
  const model=camera(profile,all,true,{luces:value},cam),lu=model.lu;
  if(lu){
    lu.k=.79+(end-.79)*value;
    lu.w=(1-lu.k)/(1-(1-lu.k)/(8-lu.k));
  }
  const pixel=c=>{
    const codes=c.map(v=>v/255);
    const lit=P.developCode(model.film,null,codes,0,value);
    const ratio=lu?P.liftOf(lu,codes.map(P.codeLight),codes)/lit.lift:1;
    return positive(model,lit.H.map(x=>f16(x*ratio)));
  };
  return {...model,pixel};
}
function survey(){
  const orig=camera(profile,all,true),g=rampas[0];
  const base=g.map(c=>orig.pixel(c)),patch=muestras.map(c=>orig.pixel(c));
  row(['m','mínD','k10','a','YmínD','J0','J7','J10','J7/J0','G0','G7','G10','G10-G0','N0','N7','N10','G255','piel7','h7','C1.2','máxΔL','medianaΔE','peorCarta','Q6','mínΔ']);
  for(const [m,floor] of [[0,1],...[3,4,5,6,7,8,9].flatMap(m=>[.5,.55,.6,.65,.7].map(d=>[m,d]))]){
    const {a,limit,map}=curve(m,floor),paper=projected(orig,map);
    for(const k of [.60,.55,.5]){
      const [A,B,C]=[0,.7,1].map(l=>reader(paper,l,k));
      const [x,y,z]=[A,B,C].map(wedge);
      const q=g.map(c=>B.pixel(c));
      const levels=q.map(p=>255*encode(p[1]));
      const diff=muestras.map((c,i)=>de00(lab(patch[i]),lab(B.pixel(c))));
      const delta=q.map((p,i)=>Math.abs(lab(p)[0]-lab(base[i])[0]));
      const code=[x,y,z].map(r=>Math.round(r[5]));
      row([m,floor,k,a,limit,x[1],y[1],z[1],y[1]/x[1],...code,code[2]-code[0],x[0],y[0],z[0],z[6],y[2],y[3],y[4],
        Math.max(...delta),median(diff),Math.max(...diff),slope(levels,6)[0],Math.min(...levels.slice(1).map((v,i)=>v-levels[i]))]);
    }
  }
}
if(require.main===module)survey();
module.exports={curve,projected,reader,survey};
