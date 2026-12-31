'use strict';
// Ajuste óptico en las bandas de densitometro.cjs. La valoración final se
// hace siempre con compara.cjs sin alterar, en modo normal.
const {P,flags}=require('./banco83.cjs');
const {bandas}=require('./densitometro.cjs');
const {split}=require('./reserva83.cjs');
const {optimize}=require('./minimos83.cjs');
const routes=/^(?:tramo\.|curva\.[RGBV]\.(?:D@|dmin|dmax|velocidad|gamma))/;
const grid=561,dx=.025,x0=-6;
function measurement(f) {
  const n=f.mono?1:3;
  const dye=P.curveDyes(f.reversal,f.tintes);
  const filters=bandas[f.reversal?'A':'M'].map(([first,logs])=>{
    const weights=logs.map(x=>10**(x-5)), total=weights.reduce((a,b)=>a+b);
    return weights.map((w,i)=>{
      const j=P.LAM.indexOf(first+10*i);
      return [w/total,...P.BASES.map(b=>b[j]),...dye.map(b=>b[j])];
    });
  });
  return p=>{
    const cv=Array.from({length:n},(_,i)=>P.curveLaw(p.slice(6*i,6*i+6)));
    const rows=Array.from({length:n},()=>new Float64Array(grid));
    const lo=[],hi=[];
    if(f.mono) {
      lo.push(cv[0].dmin);hi.push(lo[0]+cv[0].range);
      for(let j=0;j<grid;j++) rows[0][j]=cv[0].D(x0+dx*j);
    }else{
      const bands=filters.map(b=>b.map(([w,r,g,b,a,z,k])=>[w*10**(-(r*p[0]+g*p[6]+b*p[12])),-Math.LN10*a,-Math.LN10*z,-Math.LN10*k]));
      const read=(c,r,g,b)=>{
        const band=bands[c];
        let y=0;
        for(let i=0;i<band.length;i++) {
          const v=band[i]; y+=v[0]*Math.exp(r*v[1]+g*v[2]+b*v[3]);
        }
        return -Math.log10(y);
      };
      for(let c=0;c<n;c++) {
        lo.push(read(c,0,0,0));
        hi.push(read(c,cv[0].range,cv[1].range,cv[2].range));
      }
      const at=(v,x)=>f.reversal?v.dmin+v.range-v.D(x):v.D(x)-v.dmin;
      for(let j=0;j<grid;j++) {
        const x=x0+j*dx,r=at(cv[0],x),g=at(cv[1],x),b=at(cv[2],x);
        for(let c=0;c<3;c++)rows[c][j]=read(c,r,g,b);
      }
    }
    const at=(a,x)=>{
      const t=(x-x0)/dx, i=Math.floor(t);
      return a[i]+(t-i)*(a[i+1]-a[i]);
    };
    return name=>{
      const q=name.slice(name.indexOf('.')+1), c='RGB'.includes(q[0])?'RGB'.indexOf(q[0]):0;
      const a=rows[c];
      if(name.startsWith('tramo.')) {
        const [l,h]=q.slice(2).split(':').map(Number);
        let xy=0, xx=0;
        for(let j=0;j<=12;j++) {
          const x=l+(h-l)*j/12, d=x-(l+h)/2;
          xy+=d*at(a,x);xx+=d*d;
        }
        return xy/xx;
      }
      const t=name.slice(8);
      if(t.startsWith('D@'))return at(a,Number(t.slice(2)));
      if(t==='dmin')return lo[c];
      if(t==='dmax')return hi[c];
      if(t==='gamma') {
        let m=0;
        for(let j=8;j<a.length;j++){
          const y=(a[j]-a[j-8])/.2;
          if(Math.abs(y)>Math.abs(m))m=y;
        }
        return m;
      }
      if(t==='velocidad') {
        const target=lo[c]+.1;
        for(let j=1;j<a.length;j++)if(a[j]>=target)return x0+dx*(j-1+(target-a[j-1])/(a[j]-a[j-1]));
        return x0;
      }
      throw Error('Magnitud desconocida '+name);
    };
  };
}
function prior(f,targets) {
  return [...(f.mono?'V':'RGB')].flatMap((c,i)=>{
    const floor=targets['curva.'+c+'.dmin']?.valor??(f.reversal?.15:f.curves[i].dmin);
    return f.reversal?[[floor,.08,.01,.4],[-1.35,.5,-2.2,-.55],[2.35,.8,1,4.8],[.14,.14,.04,.55],[.32,.4,-.1,1.2],[.30,.20,.035,.74]]
      :[[floor,.12,.02,1.55],[-1.32,.55,-2.4,-.45],[.60,.26,.27,1.6],[.15,.15,.03,.55],[2.15,.6,1.3,3.25],[.30,.25,.045,.7]];
  });
}
const training=object=>Object.fromEntries(Object.entries(object).filter(([k,v])=>routes.test(k)&&!v.diagnostico&&!v.aproximado));
function fit(key,doc) {
  const t=training(doc.objetivos),f=P.prepare(key),fn=measurement(f),params=prior(f,t);
  const names=Object.keys(t);
  const score=p=>{
    const read=fn(p);
    return names.map(name=>{
      const value=read(name);
      if(!Number.isFinite(value))throw Error(key+' '+name);
      return (value-t[name].valor)*Math.sqrt(t[name].peso??1)/t[name].tolerancia;
    });
  };
  const result=optimize(p=>score(p).concat(p.map((v,i)=>.2*(v-params[i][0])/params[i][1])),params);
  const theta=result.theta.map(v=>+v.toFixed(6)),errors=score(theta);
  const fit=Array.from({length:theta.length/6},(_,i)=>theta.slice(6*i,6*i+6));
  const misses=names.filter((k,i)=>Math.abs(errors[i])>1);
  console.error(key,names.length,'iter',result.trace.length,'rms',Math.sqrt(errors.reduce((s,v)=>s+v*v,0)/names.length).toFixed(4),'fuera',misses.join(' '));
  return fit;
}
if(require.main===module) {
  flags([]);
  const {train}=split(),out={};
  for(const [key,doc] of Object.entries(train.peliculas))out[key]=fit(key,doc);
  console.log(JSON.stringify(out,null,1));
}
module.exports={routes,training,fit,measurement};
