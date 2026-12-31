'use strict';
// Muestra espacial de F2 en Node a escala de película indicada.
// Se aísla la diferencia de grano, sin añadir óptica, papel difusor ni tramado.
const {P,encode,flags,f16}=require('./banco83.cjs');
const {camera}=require('./color83.cjs');
const {germs,edge,deviation,zAt}=require('./grano83.cjs');
const {legacy}=require('./nube83.cjs');
const {W,H,scene,save,jpeg,dest,pair}=require('./lamina83.cjs');
function makeNoise(f,u,seed,w,h) {
  const table=P.coverageTable(f,u).map(v=>Math.sign(v)*f16(Math.abs(v)));
  const a=[0,1,2].map(c=>germs(w,h,seed,c));
  return (q,c,i)=>{
    const b=Math.sqrt(.5*Math.max(0,Math.min(q,1-q))), t=(q<.5?b:1-b)*(P.XN-1);
    const k=Math.min(P.XN-2,Math.floor(t)),start=4*(P.XN*c+k);
    const p=[0,1,2,3].map(d=>table[start+d]+(t-k)*(table[start+d+4]-table[start+d]));
    if(Math.abs(p[3])<1)for(let j=0;j<4;j++)p[j]=table[start+j+(t-k<.5?0:4)];
    return deviation(p,zAt(a[c],i+Math.floor(i/w),w+1,Math.abs(p[3])-1));
  };
}
function sample(key,u,seed=7.31,viewer=null) {
  const s=scene(),cam=camera(key,['entrada'],true),f=cam.film;
  const old=legacy(f,u,seed,W), noise=makeNoise(f,u,seed,W,H);
  const color=Buffer.alloc(s.length), b=Buffer.alloc(s.length);
  const density=new Float64Array(s.length),logH=new Float64Array(s.length);
  const w=(f.stock.sub||P.SUB).share,r=w.reduce((v,z,j)=>v+z/Math.sqrt(f.stock.grain.rho[j]),0);
  const radius=w.map((_,c)=>(f.reversal?-1:1)*r*Math.sqrt(P.grainArea(f)/(Math.PI*P.layerSize(f,c)))/u);
  for(let i=0;i<s.length;i+=3) {
    const d=P.developCode(f,null,[s[i]/255,s[i+1]/255,s[i+2]/255]);
    density.set(d.n,i);
    logH.set(d.H.map(v=>Math.log10(v)),i);
  }
  for(let i=0;i<W*H;i++) {
    const x=i%W,y=Math.floor(i/W), j=3*i;
    const a=[],n=[],residual=[];
    for(let c=0;c<3;c++) {
      const q=j+c,level=density[q];
      const cv=f.curves[c];
      const z=logH[q]-f.stock.dir[c].reduce((t,k,h)=>t+k*(f.curves[h].D(logH[j+h])-f.curves[h].D(logH[q])),0);
      a.push(P.clamp(level+old.at(z,c,i),0,1));
      let shift=0;
      for(const offset of [x? -3:0,x<W-1?3:0,y?-3*W:0,y<H-1?3*W:0])
        shift+=edge(level,cam.at(z+logH[q+offset]-logH[q],c),radius[c]);
      const center=P.clamp(level+shift,0,1);
      n.push(center);
      residual.push(P.clamp(center+noise(center,c,i),0,1)-center);
    }
    const delta=viewer?viewer(residual,f,n):residual;
    const left=cam.positive(a),right=cam.positive(n.map((v,c)=>v+delta[c]));
    for(let c=0;c<3;c++) {
      color[j+c]=Math.round(255*encode(left[c]));
      b[j+c]=Math.round(255*encode(right[c]));
    }
  }
  flags([]);
  return [color,b];
}
if(require.main===module) {
  const [key,mm,side,name]=process.argv.slice(2), u=1000*Number(mm)/Number(side);
  if(!P.STOCKS[key]||!Number.isFinite(u)||u<9.375||!/^[a-z0-9-]+$/.test(name))throw Error('perfil mm lado nombre');
  const [a,b]=sample(key,u);
  jpeg(pair(a,b),2*W,H,dest('F2-a',name+'.jpg'));
}
module.exports={sample,makeNoise};
