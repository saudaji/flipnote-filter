'use strict';
const assert=require('node:assert/strict');
const {P,flags,keys,row,read,lab,hue,turn,piel}=require('../tools/calibra/banco83.cjs');
const {original}=require('../tools/calibra/objetivo83.cjs');
const {run,plate}=require('../tools/calibra/grafica83.cjs');
function kernel(lens,x,y,w,h,c) {
  const t=(x*x+y*y)/(w*w+h*h),r2=4*t;
  const v=lens.base[c]+(r2*lens.off)**2,mu=(1-c)*x*r2*lens.ca;
  const u=mu/lens.span,delta=lens.span-1,m2=1+3*delta;
  const q=Math.max(v+mu*mu,Math.abs(u)*m2);
  const extra=lens.wide?(Math.max(0,q-.3)**2-Math.max(0,q-.5)**2)/.4:0,m=q/m2-extra;
  const a=.5*(m-u),b=1-m,d=.5*(m+u),r=.25*extra,g=1-2*r;
  const A=r*r,B=2*r*g,C=g*g+2*A;
  const weights=lens.wide?[a*A,a*B+b*A,a*C+b*B+d*A,(a+d)*B+b*C,d*C+b*B+a*A,d*B+b*A,d*A]:[a*delta,a*(1-delta),b,d*(1-delta),d*delta];
  const mean=weights.reduce((s,z,i)=>s+z*(i-(weights.length>>1)),0);
  const variance=weights.reduce((s,z,i)=>s+z*(i-(weights.length>>1)-mean)**2,0);
  const at=f=>weights.reduce((s,z,i)=>s+z*Math.cos(2*Math.PI*f*(i-(weights.length>>1))),0);
  return {weights,mean,variance,mu,v,q,at};
}
function optics() {
  let mass=0,pos=0,varErr=0,nyq=1,skew=0,jump=0,count=0;
  for(const key of keys) {
    const film=P.prepare(key);
    if(film.mono){assert.equal(P.lensOf(film,3,1024,768),null);continue}
    for(let ix=0;ix<=5;ix++) {
      if(ix<2){assert.equal(P.lensOf(film,ix,1024,768),null);continue}
      const n=original({film},ix)[0];
      const at=(w,c)=>kernel(P.lensOf(film,ix,w,w*.75),0,0,w,w*.75,c).at(.5);
      if(n<=2560)for(let c=0;c<3;c++)jump=Math.max(jump,Math.abs(at(n,c)-at(n-1,c)));
      for(const w of [240,480,720,1024,1280,1600,1920,2240,2560]){
        const h=w*.75,lens=P.lensOf(film,ix,w,h);
        for(let i=-8;i<=8;i++)for(let j=-8;j<=8;j++)for(let c=0;c<3;c++) {
          const p=kernel(lens,w*i/16,h*j/16,w,h,c);
          mass=Math.max(mass,Math.abs(1-p.weights.reduce((a,b)=>a+b)));
          pos=Math.min(pos,...p.weights);
          skew=Math.max(skew,Math.abs(p.mean-p.mu));
          varErr=Math.max(varErr,Math.abs(p.variance-(p.q-p.mu**2)));
          nyq=Math.min(nyq,p.at(.5));count++;
        }
      }
    }
  }
  const w=2560,h=1920,lens=P.lensOf(P.prepare('RETRATO400'),3,w,h);
  const corner=c=>kernel(lens,w*.5,h*.5,w,h,c);
  const fall=1-corner(1).at(.25)/kernel(lens,0,0,w,h,1).at(.25);
  row(['n','mínimo','errÁrea','errPos','errVar','mínNyquist','salto','Δµ','pérdida.25']);
  row([count,pos,mass.toExponential(2),skew.toExponential(2),varErr.toExponential(2),nyq,jump,corner(0).mean-corner(2).mean,fall]);
  assert.ok(pos>=-1e-12&&nyq>=0&&mass<1e-6&&skew<1e-5&&varErr<1e-6&&jump<.001);
}
function check({stock,w,names,skin}) {
  const {set,canvas,read}=B83;
  set(names);
  const h=w*.75,flat=canvas(w,h),ctx=flat.getContext('2d');
  const color=c=>'rgb('+c.join(',')+')';
  const image=c=>{ctx.fillStyle=color(c);ctx.fillRect(0,0,w,h);return read(flat,{stock,live:w===1024}).data};
  const patch=(data,x,y,z,H=z)=>{
    const a=[0,0,0];
    for(let j=y;j<y+H;j++)for(let i=x;i<x+z;i++){
      const o=4*(j*w+i);a[0]+=data[o];a[1]+=data[o+1];a[2]+=data[o+2];
    }
    return a.map(v=>v/(255*z*H));
  };
  const p=image([118,118,118]),n=Math.round(.03*h);
  const gray=[patch(p,w/2-16,h/2-16,32),patch(p,0,0,w,h),patch(p,0,0,n)];
  const faces=skin.map(c=>patch(image(c),0,0,n));
  const W=2560,step=canvas(W,64),a=step.getContext('2d');
  for(const [i,x] of [.06,.4].entries()){
    const k=Math.round(255*x**(1/2.2));a.fillStyle=color([k,k,k]);a.fillRect(i*W/2,0,W/2,64);
  }
  const u=read(step,{stock}).data;
  return {gray,faces,edges:[-512,-3,3,128,512].map(j=>u[4*(32*W+W/2+j)+1])};
}
async function gpu(open) {
  const page=await open(),all=Object.keys(P.F83);
  const sets={base:[],dir:['dir'],objetivo:['objetivo'],resto:all.filter(k=>k!=='objetivo'),todo:all};
  const failures=[];
  row(['stock','W','modo','Lcen','Lmedio','Lesq','dLcen','dLmedio','dLesq','giro1','giro2','giro3','oscLej','oscCer','claCer','claMed','claLej']);
  for(const stock of ['RETRATO400','VIVA50'])for(const w of [1024,2560]){
    const result={};
    for(const [k,names] of Object.entries(sets)){
      const {gray,faces,edges}=await page.evaluate(check,{stock,w,names,skin:piel});
      const L=gray.map(v=>lab(v.map(read))[0]),H=faces.map(v=>hue(lab(v.map(read))));
      result[k]={L,H};
      const ref=k==='todo'?result.resto:result.base;
      const d=L.map((v,i)=>v-ref.L[i]),t=H.map((v,i)=>turn(v,ref.H[i]));
      row([stock,w,k,...L,...d,...t,...edges]);
      const [a,b,c,m,e]=edges;
      if(!(c>=e+2&&b<=a&&c-e<22&&Math.abs(m-e)<=1))failures.push([stock,k,'escalón',edges]);
      if((k==='objetivo'||k==='todo')&&(Math.abs(d[0])>.5||Math.abs(d[1])>.5||Math.max(...t)>3))failures.push([stock,k,'color',d,t]);
    }
  }
  if(process.argv.includes('--lamina'))await plate(page,'F7-b','RETRATO400',sets.resto,sets.todo);
  assert.deepEqual(failures,[]);
}
if(require.main===module) {
  flags([]);optics();
  if(process.argv.includes('--gpu'))run(gpu);
}
module.exports={kernel};
