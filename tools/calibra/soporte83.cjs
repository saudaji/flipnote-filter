'use strict';
// Comparar las dos factorizaciones de la misma energía de perfil.
// El caso común conserva los radios y la capa de transmisión mayor.
const {P,keys,flags,base,median,row}=require('./banco83.cjs');
const {all,header,stats,gpu}=require('./cartas83.cjs');
const {run}=require('./grafica83.cjs');
const {gallery}=require('./salacarta83.cjs');
const {main,fractions,old,distribution,compare}=require('./retorno83.cjs');
const {kernel}=require('./rayos83.cjs');
const {curves,stats:radial}=require('./cuadratura83.cjs');
const {report}=require('./focos83.cjs');
const stocks=[...main,'OCASO400'];
const off=all.filter(k=>k!=='soporte');
function common(fmt,f,w,height){
  const q=kernel(fmt,f,w,height),c=q.k.indexOf(Math.max(...q.k));
  return {...q,taps:q.taps.map(t=>({...t,w:t.w.map(()=>t.w[c])}))};
}
function optics(){
  flags(off);
  const values=[];
  row(['película','capa','k','factor','cambioLey','restaCapas','restaComun','72capas','72comun','72capasComun','72comunCapas','errorEnergia']);
  for(const key of stocks){
    const f=P.prepare(key),fmt=P.FORMATS[3],k=fractions(f,fmt);
    const a=curves(fmt,k),best=k.indexOf(Math.max(...k)),b=a.map(()=>a[best]);
    const prev=distribution(old(f,fmt));
    const aa=kernel(fmt,f,1024),bb=common(fmt,f,1024);
    const score=radial(aa,a),cross=radial(aa,b);
    for(let c=0;c<3;c++){
      let inverse=0;
      const {data,B}=score[best];
      data.forEach((v,j)=>{inverse=Math.max(inverse,Math.abs(v-a[c].cdf((j+.5)/B)))});
      const energy=Math.abs(bb.taps.reduce((s,t)=>s+t.w[c],0)-1);
      const rec=[compare(a[c],b[c]).KS,compare(prev,a[c]).KS,compare(prev,b[c]).KS,score[c].KS,score[best].KS,cross[c].KS,inverse,energy];
      row([key,c,k[c],k[c]/k[best],...rec]);values.push(rec);
    }
  }
  for(const op of [median,v=>Math.max(...v)])row(['resumen',...values[0].map((_,i)=>op(values.map(v=>v[i])))]);
  return values;
}
function lamps(){
  for(const [label,fn] of [['capas',kernel],['comun',common]]){
    row([label]);report(fn,stocks,off);
  }
}
async function images(open,{papers=[3,1],profiles=stocks,save=false,before='40f93df',pack='F10-n'}={}){
  const a=await open(base),b=await open(before),c=await open(process.env.FILM_REF83||'actual');
  const samples=[];
  row(header);
  for(const paper of papers)for(const stock of profiles){
    const opt={paper,grain:false};
    const x=await gpu(a,stock,[],opt),y=await gpu(b,stock,all,opt),z=await gpu(c,stock,all,opt);
    const was=stats(x,y),now=stats(x,z),change=stats(y,z);
    row([stock,paper,'antes',...was]);row([stock,paper,'todo',...now]);row([stock,paper,'dif',...change]);
    samples.push({stock,paper,was,now,change});
  }
  if(save)for(const paper of papers)for(const stock of ['CINE500T','CINE250D','RETRATO400','OCASO400']){
    const tag=paper===3&&stock==='CINE500T'?'lamina':stock+'-'+paper;
    await gallery(b,c,all,all,pack,stock,tag,paper);
  }
  return samples;
}
if(require.main===module){
  const args=process.argv;
  if(args.includes('--gpu'))run(open=>images(open,{save:args.includes('--lamina'),profiles:args.includes('--todos')?keys.filter(k=>P.STOCKS[k].kind!=='mono'):stocks}));
  else if(args.includes('--focos'))lamps();
  else optics();
}
module.exports={images,optics,lamps,common,stocks,off};
