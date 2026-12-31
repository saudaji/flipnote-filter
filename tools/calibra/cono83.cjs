'use strict';
const {P,keys,row,flags,read,lab,hue,turn,de00}=require('./banco83.cjs');
const {camera}=require('./color83.cjs');
const {all,sets}=require('./cartas83.cjs');
const {ramps,std,slope,model}=require('./naranja83.cjs');
function color(f,c){return lab(f(c).rgb.map(v=>read(v/255)))}
const max=a=>Math.max(...a);
function assess(cam,how){
  const f=model(cam,how);
  const group=Object.values(ramps).map(v=>slope(v.map(c=>f(c).rgb)));
  const t=std.map(f);
  const delta=(a,b)=>Math.abs(t[b].rgb[1]-t[a].rgb[1]);
  const e=c=>de00(color(f,c),color(without,c));
  // Comparar el predictor y mantener idénticos los demás pasos antes de la lectura.
  const without=model(cam,'min');
  const dh=c=>turn(hue(color(f,c)),hue(color(without,c)));
  const cyan=sets.cielo.filter(c=>c[2]>180);
  return [delta(0,1),delta(2,3),max(group.slice(0,4).map(s=>s[0])),max(group.slice(0,4).map(s=>s[6])),
    ...[4,5,6,7,10,11].map(k=>group[k][0]),t[4].lift,t[5].lift,
    ...[sets.piel,sets.rostros,sets.luces,cyan].map(v=>max(v.map(dh))),
    max(std.slice(5,11).map(e)),...t.slice(0,4).map(x=>x.lift)];
}
if(require.main===module){
  row(['perfil','llave','ley','ΔG1','ΔG2','maxPaso','max00','azul','verde','rojo','verde35','diag1','diag2',
    'blanco','R','giro3','giro8','giro64','giroCielo','max00Vértices','g1','g2','g3','g4']);
  const methods=process.argv.includes('--suave')?['W','T','D'].flatMap(s=>[2,3].map(n=>'verticeH'+s+n)):process.argv.includes('--vertices')?['real',...['Q','H','S'].flatMap(t=>[2,3].map(n=>'vertice'+t+n))]:['real','media','sola','solaGeo','mixtaGeo','anguloGeo'];
  for(const k of keys){
    if(P.perfilDe(k,'normal').kind==='mono')continue;
    for(const [tag,names] of [['sola',['foco']],['todo',all]]){
      const a=camera(k,names);
      for(const method of methods) row([k,tag,method,...assess(a,method)]);
    }
  }
  flags([]);
}
module.exports={assess};
