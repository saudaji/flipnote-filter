'use strict';
// Aísla una pareja real del sensor de prueba. La prueba íntegra se ejecuta
// aparte, de principio a fin. Esta sonda no sustituye ninguna aserción.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {P,evidencia,row,read,f16}=require('./banco83.cjs');
const {run}=require('./grafica83.cjs');
const file=path.join(evidencia,'datos','11-par.json');
function section(src,start,end) {
  const a=src.indexOf(start),b=src.indexOf(end,a+start.length);
  assert.ok(a>=0&&b>a,start);
  return src.slice(a,b);
}
async function acquire(harness,script) {
  const setup=section(script,'const cam =','async function coste');
  const prepare=new Function('openFlip',setup+'return preparar')(harness.openFlip);
  const browser=await harness.launch();
  try{
    const {page}=await prepare(browser,true);
    const get=new Function('page','return (async()=>{'+section(script,'    const inicio=await page.evaluate','    const {filas,...resumen}')+'return inicio})()');
    const start=await get(page);
    assert.ok(start.crf.fiable);
    const data=await page.evaluate(async()=>{
      const original=window.renderFilm;
      let source;
      window.renderFilm=(p,w,h,ctx,mirror,stock,o)=>{
        if(o.path==='capture'&&o.hdr?.bright){
          const {dark,bright,mask,razon,lut,dxUv,dyUv,gainDark,gainBright}=o.hdr;
          const pack=p=>{
            const c=document.createElement('canvas');c.width=w;c.height=h;
            const x=c.getContext('2d');x.drawImage(p,0,0);
            const a=x.getImageData(0,0,w,h).data;
            let s='';for(let i=0;i<a.length;i+=4)s+=String.fromCharCode(a[i],a[i+1],a[i+2]);
            return btoa(s);
          };
          const grid=m=>({w:m.w,h:m.h,data:Array.from(m.data)});
          const W=ctx.canvas.width,H=ctx.canvas.height;
          source={w,h,W,H,crop:cropCoordsForDims(w,h,W,H),stock,mirror,settings:flipFilm.settings(),
            dark:pack(dark),bright:pack(bright),lut:Array.from(lut),dxUv,dyUv,gainDark,gainBright,
            mask:grid(mask),razon:grid(razon)};
        }
        return original(p,w,h,ctx,mirror,stock,o);
      };
      try {
        const photo=await pruebaRango.foto();
        if(!source)throw Error(JSON.stringify(flipCaptura.state().lastBracket));
        return {...source,photo};
      }finally{window.renderFilm=original}
    });
    const {stock,w,h,W,H,dxUv,dyUv,gainDark,gainBright,settings,crop,photo}=data;
    console.log({stock,w,h,W,H,dxUv,dyUv,gainDark,gainBright,settings,crop,photo});
    fs.writeFileSync(file,JSON.stringify(data),{flag:'wx'});
  }finally{await browser.close()}
}
function inspect(d) {
  const {w,h,W,H,mask,razon,gainDark,lut,dxUv,dyUv,crop:[sx,sy,sw,sh]}=d;
  const dark=Buffer.from(d.dark,'base64'),bright=Buffer.from(d.bright,'base64');
  const crf=new Float32Array(1024);
  P.cameraTable(lut,crf);
  const table=crf.map(f16);
  const lerp=(a,x,c=1,k=0)=>{
    const i=Math.min(Math.floor(x),a.length/c-2),t=x-i;
    return (1-t)*a[c*i+k]+t*a[c*(i+1)+k];
  };
  const sample=(a,w,h,channels,x,y)=>{
    const u=P.clamp(x*w-.5,0,w-1),v=P.clamp(y*h-.5,0,h-1),j=Math.min(h-2,Math.floor(v));
    return lerp([j,j+1].map(r=>lerp(a,r*w+u,channels,1)),v-j);
  };
  const G=(x,k)=>lerp(table,255*Math.sqrt(Math.min(1,x)),4,k)+Math.max(0,x-1);
  const f=x=>read(x/255)/lut[x];
  const stat=arr=>[Math.min(...arr),Math.max(...arr),new Set(arr.map(x=>+x.toFixed(8))).size];
  const span=a=>Math.max(...a)-Math.min(...a);
  row(['nivel','g','s(g⁻¹(g))','s/g','errorEV']);
  for(const c of [1,5,10,15,20,25,32,48,64,80,96,110,118,145,180,220,240,250,255]){
    const value=G(table[4*c],1);
    row([c,lut[c],value,f(c),Math.log2(value/read(c/255))]);
  }
  const e=Array.from({length:246},(_,j)=>Math.abs(Math.log2(G(table[4*(j+5)],1)/read((j+5)/255))));
  row(['errorEV5..250',Math.max(...e),e.indexOf(Math.max(...e))+5]);
  row(['zona','fila','cD','cB','wB','X','G','B','X*s96/g96','X*s118/g118']);
  for(const [name,lo,hi] of [['sombra',.697,.803],['luces',.208,.241],['gris',.5,.5]]){
    const data=[];
    for(let i=0;i<(lo===hi?1:24);i++){
      const q=lo+(hi-lo)*i/23,j=Math.round((q*h-sy)*H/sh);
      const x=(sx+(Math.floor(W/2)+.5)*sw/W)/w,y=(sy+(j+.5)*sh/H)/h;
      const cD=sample(dark,w,h,3,x,y),cB=sample(bright,w,h,3,x+dxUv,y-dyUv);
      const k=gainDark/2**(8*sample(razon.data,razon.w,razon.h,4,x,y)/255-4);
      const t=P.clamp((cB/255-.68)/.22,0,1);
      const weight=(1-t*t*(3-2*t))*mask.data[Math.floor(y*mask.h)*mask.w+Math.floor(x*mask.w)]/255;
      const X=(1-weight)*gainDark*lerp(table,cD,4,0)+weight*k*lerp(table,cB,4,0);
      const line=[cD,cB,weight,X,G(X,1),G(X,2),X*f(96),X*f(118)];
      row([name,i,...line]);data.push(line);
    }
    const col=k=>data.map(v=>v[k]);
    for(const [i,k] of ['cD','cB','wB','X','G','B','sec96','sec118'].entries())row(['rango',name,k,...stat(col(i))]);
    if(name==='sombra')row(['razón sec96/G',span(col(6))/span(col(4))]);
  }
}
// En el laboratorio se comparan dos leyes sin tocar el código servido.
// Ambas usan la misma X, el mismo campo de razones y la misma máscara.
function alternative(law) {
  const gl=WebGL2RenderingContext.prototype,source=gl.shaderSource;
  gl.shaderSource=function(shader,src) {
    if(src.includes('float wB = 1. - smoothstep')&&src.includes('vec3 enPelicula = toFilm(lin);')){
      src=src.replace('vec3 lin = crfOf(cD)','vec3 aporte=vec3(0.); vec3 lin = crfOf(cD)')
        .replace(/vec3 linB = crfOf\(cB\) \* (.*);/, 'vec3 kB = $1; vec3 linB = crfOf(cB)*kB;')
        .replace('lin = mix(lin, linB, wB);',`lin = mix(lin, linB, wB);
            vec3 light=mix(cB/12.92,pow((cB+.055)/1.055,vec3(2.4)),step(.04045,cB));
            vec3 mid=crfOf(vec3(96./255.));
            aporte=wB*min(kB,1.)*(1.-step(1.,kB))*${law==='recta'?'crfOf(cB)*(.116970668/mid)':'light'};`)
        .replace('vec3 enPelicula = toFilm(lin);',`vec3 enPelicula = toFilm(lin);
        enPelicula=max(enPelicula,min(aporte,vec3(.116970668)));`);
      window.sonda83=law;
    }
    return source.call(this,shader,src);
  };
}
function prepare(data) {
  const {w,h,W,H,stock,mirror,crop:[sx,sy,sw,sh],settings,lut,dxUv,dyUv,gainDark,gainBright,mask,razon}=data;
  const {from,set,read,pack,canvas}=B83;
  const grid=m=>({...m,data:Uint8Array.from(m.data)});
  const hdr={dark:from(w,h,data.dark),bright:from(w,h,data.bright),lut:Float32Array.from(lut),
    mask:grid(mask),razon:grid(razon),dxUv,dyUv,gainDark,gainBright};
  const opt={...settings,w:W,h:H,stock,mirror,crop:[sx/w,sy/h,sw/w,sh/h],luces:settings.luces/10};
  const stat=a=>{
    const rows=(lo,hi)=>Array.from({length:24},(_,i)=>{
      const y=lo+(hi-lo)*i/23,j=Math.round((y*h-sy)*H/sh);
      let m=0;for(let x=W/2-8;x<W/2+8;x++)m+=a[(j*W+x)*4+1];
      return Math.round(m/16);
    });
    const bright=rows(.208,.241),dark=rows(.697,.803);
    const diff=dark.slice(1).map((x,i)=>x-dark[i]);
    return [rows(.5,.5)[0],new Set(bright).size,new Set(dark).size,Math.min(...diff),Math.max(...diff),dark.join(','),bright.join(',')];
  };
  window.pareja83=async({names,save=false,control='',options={}})=>{
    set(names);
    const test={...hdr};
    if(control==='mascara')test.mask={...hdr.mask,data:new Uint8Array(hdr.mask.data.length)};
    if(control==='protegida')test.bright=null;
    if(control==='misma')Object.assign(test,{bright:test.dark,mask:null,razon:null,gainBright:1,gainDark:1});
    if(control==='sRGB')test.lut=null;
    const pix=read(test.dark,{...opt,...options,hdr:test}).data;
    const c=canvas(W,H),ctx=c.getContext('2d',{willReadFrequently:true});
    ctx.putImageData(new ImageData(new Uint8ClampedArray(pix.buffer),W,H),0,0);
    const jpg=await createImageBitmap(await new Promise(ok=>c.toBlob(ok,'image/jpeg',.92)));
    ctx.drawImage(jpg,0,0);jpg.close();
    return {raw:stat(pix),jpg:stat(ctx.getImageData(0,0,W,H).data),bytes:save?pack(pix):null,probe:window.sonda83};
  };
}
async function replay(open,d,probe=false){
  row(['grupo','salida','gris','luces','sombra','minΔ','maxΔ','verdes_sombra','verdes_luces']);
  const all=Object.keys(P.F83),before=all.filter(k=>!['horquilla','inversa'].includes(k));
  for(const label of ['434649d','a6d4f34',...probe?['dosis','recta']:['actual']]){
    const law=['dosis','recta'].includes(label),page=await open(law?'a6d4f34':label,law?'('+alternative.toString()+')("'+label+'")':null);
    await page.evaluate(prepare,d);
    const groups=law||label==='434649d'?[['',all]]:label==='a6d4f34'?[['',before],['−entrada',before.filter(x=>x!=='entrada')],['−curvas',before.filter(x=>x!=='curvas')],['−tablas',before.filter(x=>x!=='tablas')],['−ambas',before.filter(x=>!['curvas','tablas'].includes(x))]]
      :[['',all],['−horquilla',all.filter(k=>k!=='horquilla')],['−inversa',all.filter(k=>k!=='inversa')],['base',[]]];
    for(const [group,names] of groups){
      const result=await page.evaluate(args=>pareja83(args),{names});
      if(law)assert.equal(result.probe,label);
      for(const out of ['raw','jpg'])row([label+group,out,...result[out]]);
    }
    await page.close();
  }
}
if(require.main===module){
  const d=JSON.parse(fs.readFileSync(file,'utf8'));
  if(process.argv.includes('--gpu'))run(open=>replay(open,d,process.argv.includes('--sonda')));
  else inspect(d);
}
module.exports={acquire,file,inspect,prepare,replay};
