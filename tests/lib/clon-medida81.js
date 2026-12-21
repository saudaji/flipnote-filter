// Lectura independiente de RGBA sRGB. Ninguna puntuación del motor interviene.
(() => {
  'use strict';
  const lin = Float64Array.from({length:256}, (_, i) => {
    const u = i / 255;
    return u <= .04045 ? u / 12.92 : ((u + .055) / 1.055) ** 2.4;
  });
  const enc = v => 255 * (v <= .0031308 ? 12.92*v : 1.055*v**(1/2.4)-.055);
  const dirs = [[1,0,0],[0,1,0],[0,0,1],[1,1,0],[1,-1,0],[1,0,1],[1,0,-1],
    [0,1,1],[0,1,-1],[1,1,1],[1,-1,1],[1,1,-1],[1,-1,-1]];
  const canvas = (w,h=w) => Object.assign(document.createElement('canvas'),{width:w,height:h});
  const ctx = c => c.getContext('2d',{willReadFrequently:true});
  const pixels = c => ctx(c).getImageData(0,0,c.width,c.height);
  function map(source, fn) {
    const im = pixels(source), c = canvas(im.width,im.height);
    for (let i=0;i<im.data.length;i+=4) fn(im.data,i,i/4);
    ctx(c).putImageData(im,0,0);
    return c;
  }
  function lab(c) {
    const {data:d} = pixels(c), out = new Float32Array(d.length/4*3);
    for (let i=0,j=0;i<d.length;i+=4) {
      const r=lin[d[i]], g=lin[d[i+1]], b=lin[d[i+2]];
      const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b);
      const m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b);
      const s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
      out[j++]=100*(.2104542553*l+.793617785*m-.0040720468*s);
      out[j++]=100*(1.9779984951*l-2.428592205*m+.4505937099*s);
      out[j++]=100*(.0259040371*l+.7827717662*m-.808675766*s);
    }
    return out;
  }
  const q = (sorted,p) => sorted[Math.ceil(sorted.length*p)-1];
  function error(a,b) {
    const n=a.length/3, d=new Float32Array(n);
    if (a.length!==b.length) throw Error('dimensiones');
    let total=0;
    for (let i=0,j=0;i<a.length;i+=3)
      total+=d[j++]=Math.sqrt((a[i]-b[i])**2+(a[i+1]-b[i+1])**2+(a[i+2]-b[i+2])**2);
    return {px:total/n,p95:q(d.sort(),.95)};
  }
  function stats(a) {
    const n=a.length/3, light=new Float32Array(n);
    const bins=Array.from({length:5},()=>({n:0,c:0,a:0,b:0}));
    let sum=0;
    for (let i=0,j=0;i<a.length;i+=3) {
      const l=light[j++]=a[i], u=a[i+1], v=a[i+2], c=Math.sqrt(u*u+v*v);
      const t=bins[Math.min(4, Math.floor(l/20))];
      sum+=c; t.n++; t.a+=u; t.b+=v; t.c+=c;
    }
    for (const t of bins) for (const key of ['a','b','c']) t[key]=t.n?t[key]/t.n:null;
    light.sort();
    return {L:[.01,.5,.99].map(p=>q(light,p)), c:sum/n, bins};
  }
  function slices(a,w) {
    // Un píxel por estrato, misma fase fija en las dos imágenes.
    const h=a.length/3/w;
    let seed=81;
    const next=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
    const ids=Uint32Array.from({length:4096},(_,i)=>
      3*(Math.floor(((i>>6)+next())*h/64)*w+Math.floor(((i%64)+next())*w/64)));
    return dirs.map(([x,y,z])=>{
      const m=Math.hypot(x,y,z);
      return Float32Array.from(ids,i=>(x*a[i]+y*a[i+1]+z*a[i+2])/m).sort();
    });
  }
  function col(a,b) {
    let sum=0;
    for (let j=0;j<a.length;j++) for (let i=0;i<a[j].length;i++) sum+=Math.abs(a[j][i]-b[j][i]);
    return sum/(a.length*a[0].length);
  }
  function describe(c) {
    const data=lab(c);
    return {data,summary:stats(data),slices:slices(data,c.width)};
  }
  // Coste mínimo L1 para imponer cada cuantil de R ±2 a la verdad.
  // Se toma el máximo para no contar dos veces el mismo píxel.
  function floor(truth,ref) {
    const L=Float32Array.from({length:truth.data.length/3},(_,i)=>truth.data[3*i]).sort();
    const light=ref.L.map((l,j)=>{
      const k=Math.ceil([.01,.5,.99][j]*L.length)-1;
      let cost=0;
      for (let i=k;i<L.length && L[i]<l-2;i++) cost+=l-2-L[i];
      for (let i=k;i>=0 && L[i]>l+2;i--) cost+=L[i]-l-2;
      return cost/L.length;
    });
    const c=truth.summary.c;
    return {light,chroma:Math.max(0,.9*ref.c-c,c-1.1*ref.c)};
  }
  window.medida81={lin,enc,canvas,ctx,pixels,map,lab,stats,error,col,describe,floor};
})();
