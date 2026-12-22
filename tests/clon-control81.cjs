// K5/K7/K10 con la identidad de la versión auditada, sin clasificador.
'use strict';
const {launch,openFlip}=require('./lib/harness.cjs');
const path=require('node:path'), fs=require('node:fs'), url='http://127.0.0.1:8881';
async function run() {
  const text=fs.readFileSync(path.resolve(__dirname,'../docs/clon.js'),'utf8');
  if (await (await fetch(url+'/clon.js')).text()!==text) throw Error('servidor ajeno');
  const neutral=text.split('\n').find(s=>s.startsWith('  const NEUTRAL = {'));
  if(!neutral) throw Error('Revisar ancla NEUTRAL');
  const browser=await launch();
  try {
    const {page,errors}=await openFlip(browser,{url,boot:false,todoCargado:true,context:{serviceWorkers:'block'}});
    await page.addScriptTag({path:path.join(__dirname,'lib/clon-medida81.js')});
    await page.addScriptTag({content:'window.identidad81=(()=>{'+neutral+'return NEUTRAL;})();'});
    const result=await page.evaluate(()=>{
      const {canvas,ctx,lab,lin,pixels,error}=medida81;
      const base=window.identidad81, optical=[], grain=[];
      const solid=(w,h,rgb)=>{
        const c=canvas(w,h), x=ctx(c);
        x.fillStyle='rgb('+rgb.join(',')+')'; x.fillRect(0,0,w,h); return c;
      };
      function render(look,c) {
        const dst=canvas(c.width,c.height);
        if (!flipClon._render(look,c,dst)) throw Error('sin WebGL');
        return dst;
      }
      function width(c) {
        const w=c.width, d=pixels(c).data;
        const v=Array.from({length:w},(_,i)=>lin[d[4*(w*(c.height>>1)+i)]]);
        if (v.at(-1)-v[0]<.3) throw Error('escalón perdido');
        function at(q) {
          const t=v[0]+q*(v.at(-1)-v[0]), k=v.findIndex(y=>y>=t);
          return k-1+(t-v[k-1])/(v[k]-v[k-1]);
        }
        return (at(.9)-at(.1))*256/w;
      }
      function rms(c) {
        const d=lab(c), n=d.length/3;
        let a=0,b=0;
        for(let i=0;i<d.length;i+=3) {a+=d[i];b+=d[i]*d[i];}
        return Math.sqrt(b/n-(a/n)**2);
      }
      for (const w of [256,512,1280]) {
        const h=w/2, c=canvas(w,h), x=ctx(c), soft=3/256;
        for(let i=0;i<w;i++) {
          const z=(i+.5-w/2)/(w*soft);
          let prob=0;
          for(let k=-7;k<Math.min(7,z);k+=.005) prob+=.005*Math.exp(-k*k/2)/Math.sqrt(2*Math.PI);
          const v=Math.round(255*(.12+.64*prob)**(1/2.2));
          x.fillStyle='rgb('+[v,v,v].join(',')+')'; x.fillRect(i,0,1,h);
        }
        const input=width(c), without=width(render(base,c)), withSoft=width(render({...base,soft},c));
        optical.push({w,input,without,withSoft,growth:withSoft/without-1});
        const gray=solid(w,h,[135,135,135]);
        const painted=render({...base,grain:{amount:.04,cells:128,oct:[.016,.01,.006,.002],fine:256,color:.002}},gray);
        const down=canvas(256,128), dx=ctx(down);
        dx.imageSmoothingQuality='high'; dx.drawImage(painted,0,0,256,128);
        grain.push({w,native:rms(painted),common:rms(down)});
      }
      const w=507,h=900, l=flipClon.keep({...base,name:'control'}), dest=ctx(canvas(w,h));
      const a=solid(w,h,[128,128,128]), probe=c=>flipClon._scene(ctx(c).getImageData(0,0,1,1).data,1);
      const bin=c=>probe(c).hist.indexOf(1);
      let b;
      for(let i=70;i<170;i++) {
        b=solid(w,h,[190,i,75]);
        if(bin(a)===bin(b)) break;
      }
      if(bin(a)!==bin(b)) throw Error('falta control isoluminoso');
      const now=performance.now;
      let clock=9900;
      function shot(src,delta,path='preview',motion=false) {
        clock+=delta;
        if (!renderClon(src,w,h,dest,false,l.id,{path,motion})) throw Error('ruta');
        return lab(dest.canvas);
      }
      try {
        performance.now=()=>clock;
        shot(a,1980);
        let stale;
        for(let k=0;k<6;k++) stale=shot(b,396);
        const cold=shot(b,1980), photo=shot(b,0,'capture'), video=shot(b,0,'capture',true);
        const d=solid(w,h,[75,152,235]), jump=shot(d,396), late=shot(d,396), fresh=shot(d,1980);
        return {optical,grain,live:{bins:[a,b,d].map(bin),mean:[a,b,d].map(c=>probe(c).mean),
          stale:error(stale,cold),photo:error(photo,cold),video:error(video,cold),
          jump:error(jump,fresh),late:error(late,fresh)}};
      } finally {performance.now=now;}
    });
    if(errors.length) throw Error(errors.join('\n'));
    console.log(JSON.stringify(result,null,2));
  } finally {await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
