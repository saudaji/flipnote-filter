'use strict';
// Conservar todos los H reales de la cámara. Inyectar la integral por área
// únicamente en la textura de retorno, antes del primer revelado.
const assert=require('node:assert/strict');
const {P,row,base}=require('./banco83.cjs');
const {reference,old,distribution}=require('./retorno83.cjs');
const {run}=require('./grafica83.cjs');
const {colors,all}=require('./cartas83.cjs');
const {details,replay}=require('./salacarta83.cjs');

const w=24*48,h=Math.ceil(colors.length/24)*48,fmt=P.FORMATS[3],R=P.tirOf(fmt)*Math.max(w,h)/(1000*fmt.mm);
const modes=['capas','comun','resta'];
function model(stock,mode){
  const f=P.prepare(stock),k=f.stock.halation.k;
  if(mode==='resta')return k.map(()=>old(f,fmt));
  if(mode==='comun')return k.map(()=>reference(fmt,k[0]));
  return k.map(v=>reference(fmt,v));
}
// Integrar el área de cada texel fuente de valor constante. En el paso
// par la muestra destino está en la intersección de cuatro texeles.
// En el impar el eje cero se cuenta dos veces por la simetría.
function area(layers,extent,div,step) {
  const n=Math.ceil(R*extent),odd=step%2,offset=odd?0:.5;
  const a=new Float64Array(3*n*n),z=[0,0,0];
  for(let j=0;j<n;j++)for(let i=0;i<=j;i++){
    const r=Math.hypot(i+offset,j+offset);
    if(r>extent*R)continue;
    const m=r<1.25*R?div:r<3*R?div/2:Math.max(1,div/8);
    const factor=(odd&&!j ? .5 : 1)*(odd&&!i ? .5 : 1)/(R*m)**2;
    const k=3*(j*n+i);
    for(let s=0;s<m;s++)for(let t=0;t<m;t++) {
      const x=i+offset+(s+.5)/m-.5,y=j+offset+(t+.5)/m-.5;
      const d=Math.hypot(x,y)/R;
      for(let c=0;c<3;c++)a[k+c]+=factor*layers[c].density(d);
    }
    for(let c=0;c<3;c++){
      a[3*(i*n+j)+c]=a[k+c];
      z[c]+=(j===i?4:8)*a[k+c];
    }
  }
  for(let i=0;i<a.length;i++)a[i]/=z[i%3];
  return {n,step,z,values:Buffer.from(a.buffer).toString('base64')};
}

function inject({n,step,values,ids,w,h,margin}){
  const {gl}=B83;
  const weights=new Float64Array(Uint8Array.from(atob(values),x=>x.charCodeAt(0)).buffer);
  const draw=gl.drawArrays,bind=gl.bindTexture;
  let orig=null,out=null,hits=0;
  const mirror=(x,d)=>x<0?-1-x:x>=d?2*d-1-x:x;
  gl.drawArrays=function(...args){
    draw.apply(gl,args);
    const p=gl.getParameter(gl.CURRENT_PROGRAM);
    if(gl.getUniformLocation(p,'uEnergy[0]')===null)return;
    const unit=gl.getParameter(gl.ACTIVE_TEXTURE);
    if(unit!==gl.TEXTURE1)throw Error('Unidad de la exposición');
    const tex=gl.getParameter(gl.TEXTURE_BINDING_2D);
    orig=gl.getFramebufferAttachmentParameter(gl.DRAW_FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.FRAMEBUFFER_ATTACHMENT_OBJECT_NAME);
    const prev=gl.getParameter(gl.READ_FRAMEBUFFER_BINDING),fb=gl.createFramebuffer();
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER,fb);
    gl.framebufferTexture2D(gl.READ_FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);
    const source=new Float32Array(w*h*4);
    gl.readPixels(0,0,w,h,gl.RGBA,gl.FLOAT,source);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER,prev);gl.deleteFramebuffer(fb);
    // El resto del fotograma queda fuera de la lectura. Hay que cubrir
    // también todos los vecinos utilizados por el DIR y el baño.
    const result=new Float32Array((w/step)*(h/step)*4),shift=step%2?0:1;
    const pitch=2*n+2*margin+step,src=new Float32Array(pitch*pitch*4);
    for(const id of ids){
      const cx=id%24*48+24,cy=h-Math.floor(id/24)*48-24;
      for(let y=0;y<pitch;y++){
        const line=w*mirror(cy+y-n-margin,h);
        for(let x=0;x<pitch;x++){
          const i=(line+mirror(cx+x-n-margin,w))*4;
          const j=(y*pitch+x)*4;
          for(let c=0;c<3;c++)src[j+c]=source[i+c];
        }
      }
      for(let y=0;y<2*margin;y+=step)for(let x=0;x<2*margin;x+=step) {
        const b=(y+n+Math.floor(step/2))*pitch+x+n+Math.floor(step/2);
        let r=0,g=0,v=0,k=0;
        for(let j=0;j<n;j++){
          let a=4*(b+j*pitch),u=4*(b-(j+shift)*pitch),l=a-shift*4,d=u-shift*4;
          for(let i=0;i<n;i++,k+=3,a+=4,l-=4,u+=4,d-=4){
            r+=weights[k]*(src[a]+src[l]+src[u]+src[d]);
            g+=weights[k+1]*(src[a+1]+src[l+1]+src[u+1]+src[d+1]);
            v+=weights[k+2]*(src[a+2]+src[l+2]+src[u+2]+src[d+2]);
          }
        }
        const j=4*((cy-margin+y)*w/(step*step)+(cx-margin+x)/step);
        result[j]=r;result[j+1]=g;result[j+2]=v;result[j+3]=1;
      }
    }
    out=gl.createTexture();bind.call(gl,gl.TEXTURE_2D,out);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA16F,w/step,h/step,0,gl.RGBA,gl.FLOAT,result);
    bind.call(gl,gl.TEXTURE_2D,tex);
  };
  gl.bindTexture=function(target,t){
    if(orig&&t===orig){hits++;t=out;}
    bind.call(gl,target,t);
  };
  window.resetArea83=()=>{
    gl.drawArrays=draw;gl.bindTexture=bind;
    if(out)gl.deleteTexture(out);
    if(hits<4||gl.getError())throw Error('Faltan lecturas de la integral '+hits);
    return hits;
  };
}

async function runArea(open) {
  const ref=await open(base),now=await open(process.env.FILM_REF83||'actual');
  row(['perfil','ley','radio','sub','paso','margen','parche','C0','C1','giro','DE','L0','L1','C0f','C1f','girof','DEf','L0f','L1f','ΔxR','ΔxG','ΔxB','C1−72','giroVs72','DEvs72']);
  for(const stock of ['CINE500T','CINE250D','RETRATO400']){
    const ids=stock==='CINE500T'?[134,549]:stock==='CINE250D'?[549]:[98];
    const src={stock,points:ids,colors,names:all};
    const a=await ref.evaluate(replay,{...src,names:[]});
    const b=await now.evaluate(replay,src);
    const show=(v,label,...limits)=>{
      for(const [i,id] of ids.entries()){
        const d=details(a.raw[i],v.raw[i]),r=details(b.raw[i],v.raw[i]);
        row([stock,label,...limits,id,...details(a.rgb[i],v.rgb[i]),...d,...v.H[i].map((q,c)=>6*(q-a.H[i][c])),r[1]-r[0],r[2],r[3]]);
      }
    };
    show(b,'72',0,0,4,0);
    for(const mode of modes){
      const layers=model(stock,mode);
      row(['cola',stock,mode,...layers.map(t=>1-distribution(t).cdf(2))]);
      const cases=[[16,8,4,52]];
      if(mode==='capas')cases.push([24,16,4,60]);
      if(mode==='capas'&&process.argv.includes('--paso'))cases.push([16,8,1,48]);
      for(const [extent,div,step,margin] of cases){
        const k=area(layers,extent,div,step);
        row(['masa',stock,mode,extent,div,step,...k.z]);
        assert.ok(k.z.every(v=>Math.abs(v-1)<.002));
        await now.evaluate(inject,{...k,ids,w,h,margin});
        let v;
        try{v=await now.evaluate(replay,src)}finally{await now.evaluate(()=>resetArea83())}
        show(v,mode,extent,div,step,margin);
      }
      assert.deepEqual(b.rgb,(await now.evaluate(replay,src)).rgb);
    }
  }
}
if(require.main===module)run(runArea);
module.exports={area,model,inject,runArea};
