'use strict';
// Poisson no homogéneo. La exposición se especifica por columnas de la
// imagen. Se sortean centros en una malla fina, se unen los discos con OR,
// y solo entonces se integra el área exacta cubierta en cada apertura.
// Las filas y columnas de guarda reciben gérmenes externos independientes.
const {P,mean,row}=require('./banco83.cjs');
const {geometry,exact}=require('./geometria83.cjs');
const {combine,moments}=require('./estadistica83.cjs');
const densidades=[.02,.06,.12,.25,.5,.75,.88,.94,.98], qs=[.05,.2,.5,.8,.95], seeds=[83,8301];
function random(seed) {
  let s=seed|0;
  return () => {
    s=(s+0x9e3779b9)|0;
    let a=Math.imul(s^(s>>>16),0x21f0aaad);
    a=Math.imul(a^(a>>>15),0x735a2d97);
    return (((a^(a>>>15))>>>0)+.5)/4294967296;
  };
}
function pop(x) {
  x-=x>>>1&0x55555555;
  x=(x&0x33333333)+(x>>>2&0x33333333);
  return Math.imul((x+(x>>>4))&0x0f0f0f0f,0x01010101)>>>24;
}
function poisson(n,u,area,coverage,seed,R=3.5) {
  const r=Math.floor(R), diam=2*r+1;
  if (diam>31 || r<1) throw Error('disco fuera de malla');
  const spans=new Int32Array(diam),masks=new Uint32Array(diam);
  let A=0;
  for(let j=-r;j<=r;j++) {
    const b=Math.floor(Math.sqrt(R*R-j*j));
    spans[r+j]=b; masks[r+j]=2**(2*b+1)-1; A+=2*b+1;
  }
  const L=Math.round(Math.sqrt(A/area)*u);
  const side=n*L, stride=Math.ceil((side+4*r)/32)+1;
  const bits=new Uint32Array(stride*(side+4*r)),out=new Float64Array(n*n);
  const rnd=random(seed);
  const parts=typeof coverage==='number' ? [[0,n,coverage]] : coverage;
  for(const [x0,x1,p] of parts) {
    if(p===0) continue;
    if(!(p>0 && p<1))throw Error('se requiere una intensidad finita');
    const rate=A/Math.log1p(-p), start=2*r+x0*L-(x0===0?r:0);
    const width=(x1-x0)*L+(x0===0?r:0)+(x1===n?r:0), top=width*(side+2*r);
    for(let t=rate*Math.log(rnd());t<top;t+=rate*Math.log(rnd())) {
      const iy=Math.floor(t/width), ix=start+Math.floor(t-iy*width);
      let off=iy*stride;
      for(let j=0;j<diam;j++,off+=stride) {
        const x=ix-spans[j], k=off+(x>>>5), d=x&31;
        bits[k]|=masks[j]<<d;
        if(d+2*spans[j]>=32)bits[k+1]|=masks[j]>>>(32-d);
      }
    }
  }
  for(let y=0;y<side;y++) {
    const off=(y+2*r)*stride, j=Math.floor(y/L)*n;
    for(let x=0;x<n;x++) {
      const i=x*L+2*r, end=i+L-1, a=off+(i>>>5), b=off+(end>>>5);
      const lo=-1<<(i&31), hi=0xffffffff>>>(31-(end&31));
      if(a===b) out[j+x]+=pop(bits[a]&lo&hi);
      else {
        let c=pop(bits[a]&lo)+pop(bits[b]&hi);
        for(let k=a+1;k<b;k++) c+=pop(bits[k]);
        out[j+x]+=c;
      }
    }
  }
  for(let i=0;i<out.length;i++) out[i]/=L*L;
  return {out,A,L,areaEff:A*(u/L)**2};
}
function atN(f,n,c) {
  const cv=f.curves[c];
  let lo=-24, hi=24;
  for(let i=0;i<64;i++) {
    const x=(lo+hi)/2;
    if((cv.D(x)-cv.dmin)/cv.range<n)lo=x;else hi=x;
  }
  return (lo+hi)/2;
}
function parts(f,n,c=1,calm=1) {
  const x=atN(f,n,c),stock=f.stock,w=(stock.sub||P.SUB).share;
  return f.curves[c].p(x).map((p,j)=>({q:f.reversal?1-p:p,w:w[j],area:(1+.8*Math.max(f.push,0))/(stock.grain.rho[j]*P.layerSize(f,c)*calm)}));
}
function layer(f,n,u,level,seed,c=1,R=2,scale=1) {
  const out=new Float64Array(n*n),areas=[];
  parts(f,level,c).forEach(({w,q,area},j)=>{
    const field=poisson(n,u,area*scale,q,seed+Math.imul(j,0x191ace35),R);
    areas.push(field.areaEff);
    for(let i=0;i<out.length;i++)out[i]+=w*(f.reversal?1-field.out[i]:field.out[i]);
  });
  return {out,areas};
}
function aggregate(f,u,n,c,coef,areas) {
  let v=0,m=0,z=0,l=0;
  for(const [j,p] of parts(f,n,c).entries()) {
    const {var0,cum3,axial,diag}=exact(coef(p.q),Math.sqrt(areas?areas[j]:p.area)/u);
    v+=p.w*p.w*var0;
    m+=p.w**3*cum3;
    z+=p.w**2*axial;l+=p.w**2*diag;
  }
  return {sd:Math.sqrt(v),skew:(f.reversal?-1:1)*m/v**1.5,neighbor:z/v,diagonal:l/v};
}
function report(n=128) {
  const data=[], fine=geometry(9);
  for(const [key,u,R] of [['disco',16,3.5],['RETRATO400',9.375,2],['OCASO400',9.375,3.5],['VIVA50',9.375,2]]) {
    const f=key==='disco'?null:P.prepare(key), geo=geometry(R);
    for(const q of f?densidades:qs) {
      let areas;
      const fields=seeds.flatMap(seed=>[seed,seed+16777213]).map(seed=>{
        if(f) {
          const v=layer(f,n,u,q,seed,1,R);
          areas=v.areas;
          return v.out;
        }
        const v=poisson(n,u,1,q,seed,R);
        areas=[v.areaEff];return v.out;
      });
      const ref=combine(fields,n);
      const exactGrid=f?aggregate(f,u,q,1,geo.coef,areas):exact(geo.coef(q),Math.sqrt(areas[0])/u);
      const limit=f?aggregate(f,u,q,1,fine.coef):exact(fine.coef(q),1/u);
      data.push({key,n,u,R,q,areas,ref,exactGrid,limit});
    }
  }
  return data;
}
function features(n=128,u=9.375) {
  const out=[];
  for(const [name,pattern] of [['borde',[[0,n/2,.1],[n/2,n,.8]]],['barras',Array.from({length:n},(_,i)=>[i,i+1,i%2?.8:.1])]]) {
    const groups=Array.from({length:name==='borde'?6:2},()=>[]);
    for(const seed of seeds)for(let j=0;j<8;j++) {
      const field=poisson(n,u,1,pattern,seed+7*j,3.5).out;
      for(let y=0;y<n;y++)for(let x=0;x<n;x++) {
        const k=name==='borde'?x-n/2+3:x%2;
        if(groups[k])groups[k].push(field[y*n+x]);
      }
    }
    out.push({name,n,u,stats:groups.map(moments)});
  }
  return out;
}
if(require.main===module) {
  const n=Number(process.argv[2]||128);
  const signo=process.argv.includes('--signo');
  if(process.argv.includes('--extra') || signo) {
    const data=[],a=P.grainArea(P.prepare('VIVA50'));
    const tests=signo ? [1,a].map(s=>['VIVA50',[.5],32,s]) : [['RETRATO400',[.25],32,1],['VIVA50',densidades,4,a]];
    for(const [key,ns,count,scale] of tests) {
      const f=P.prepare(key), u=9.375;
      for (const q of ns) {
        const fields=Array.from({length:count},(_,i)=>layer(f,n,u,q,seeds[i%2]+16777213*(i>>1),1,2,scale).out);
        data.push({key,q,n,u,scale,count,ref:combine(fields,n)});
      }
    }
    console.log(JSON.stringify(data,null,1));
  } else console.log(JSON.stringify({mc:report(n),features:features(n)},null,1));
}
module.exports={random,poisson,atN,parts,layer,aggregate,report,features,densidades,qs,seeds};
