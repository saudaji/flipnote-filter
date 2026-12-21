// Verdad por revelado independiente. Los identificadores públicos son índices, nunca nombres comerciales.
(() => {
  'use strict';
  const {canvas,ctx,map,lin,enc,lab,stats,error,describe,col,floor}=medida81;
  const families=[['cuarto','roomLit'],['exterior','playa'],['retrato','portrait'],['noche']];
  const scans=['rango','edad','velo','empuje','contraste','virado','caducada'];
  const stocks=Object.keys(flipFilm.physics.STOCKS);
  function cases(seed) {
    if (stocks.length!==17 || !flipFilm.optica || !window.flipFilmPolvo) throw Error('motor incompleto');
    let state=seed;
    const rand=()=> (state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296;
    const int=n=>Math.floor(n*rand()), pick=a=>a[int(a.length)];
    const rows=[];
    for (let p=0;p<stocks.length;p++) {
      const a=(seed+p)%4, b=(a+1+int(3))%4;
      const mono=flipFilm.physics.STOCKS[stocks[p]].kind==='mono';
      const m={ev:(int(5)-2)/3,luces:int(11)/10,format:p%6,light:int(3),paper:int(4),
        resplandor:p%3===0?2+int(6):0,difusion:p%4===1?2+int(6):0,
        grain:p%4!==0,polvo:p%4===2?3+int(6):0,seed:rand()*90,polvoSeed:int(100000),
        filter:mono?int(5):0,toner:mono?int(3):0,cyan:int(13)-6,magenta:int(13)-6,
        yellow:int(13)-6,copy:(int(3)-1)/3,push:0};
      const base={seed,p,A:pick(families[a]),B:pick(families[b]),m,vig:p%3===1?.1+.2*rand():0,
        photo:{size:pick([96,128,192,256]),rot:rand()*6-3,light:[.74,1.16],glare:true,
          noise:2+rand()*3,blur:.45+rand()*.45,jpeg:.57+.25*rand()}};
      rows.push({...base,scan:'base',strength:0});
      const scan=scans[[0,1,2,3,4,13,5].indexOf(p)];
      if (scan) {
        const strength=scan==='empuje'?1+int(2):.55+.45*rand();
        rows.push({...base,scan,strength,m:scan==='empuje'?{...m,ev:0,push:strength}:m});
      }
    }
    return rows;
  }
  function scene(name,w,h) {
    const c=canvas(w,h), x=ctx(c);
    if (name==='noche') {
      const g=x.createLinearGradient(0,0,0,h);
      g.addColorStop(0,'#10132a'); g.addColorStop(.72,'#574865'); g.addColorStop(1,'#141422');
      x.fillStyle=g; x.fillRect(0,0,w,h);
      for (let j=0;j<9;j++) {
        const y=h*(.18+.34*Math.abs(Math.sin(j*7)));
        x.fillStyle=j%2?'#191926':'#0f1420'; x.fillRect(w*j/9,y,w/9+1,h*.79-y);
        for (let k=0;k<5;k++) if ((j+k)%3) {
          x.fillStyle=k%3?'#e6a667':'#a4ccee'; x.fillRect(w*(j+.2)/9,y+k*.046*h+.02*h,w*.035,h*.022);
        }
      }
      x.fillStyle='#fff9db'; x.beginPath(); x.arc(.71*w,.12*h,.049*Math.min(w,h),0,2*Math.PI); x.fill();
    } else if (clonEstilos.scenes[name]) {
      const n=Math.max(w,h);
      x.drawImage(clonEstilos.scenes[name](n),(w-n)/2,(h-n)/2);
    } else FlipScenes.draw(x,w,h,name,.75);
    return c;
  }
  function film(source,r) {
    const {m,p,vig,scan,strength:k}=r;
    // El motor descuenta push de la exposición. No descontarlo otra vez.
    const image=flipFilm.develop(source,{...m,stock:stocks[p]});
    if (!image || image.width!==source.width || image.height!==source.height) throw Error('revelado');
    const c=canvas(image.width,image.height);
    ctx(c).drawImage(image,0,0);
    // Copia sRGB, salvo el velo y la viñeta, que operan en lineal.
    return map(c,(d,i,j)=>{
      const x=(j%c.width+.5)/c.width-.5, y=(Math.floor(j/c.width)+.5)/c.height-.5;
      const l=(.2126*d[i]+.7152*d[i+1]+.0722*d[i+2])/255;
      for (let ch=0;ch<3;ch++) {
        let v=d[i+ch]/255;
        if (scan==='rango') v=.21*k+v*(1-.4*k);
        if (scan==='edad') v+=k*(.42*(l-v)+[.12,.07,-.035][ch]+.14*(.5-l));
        if (scan==='contraste') v=.5+(v-.5)*(1-.55*k);
        if (scan==='virado') v=l+k*[.036,.005,-.04][ch]*(1-Math.abs(l-.5));
        if (scan==='caducada') v+=k*(.68*(l-v)+(2*l-1)*[.085,.012,-.09][ch]);
        const u=Math.min(1,Math.max(0,v));
        let light=u<=.04045?u/12.92:((u+.055)/1.055)**2.4;
        if (scan==='velo') light+=.13*k*(1-light);
        d[i+ch]=enc(light*(1-2*vig*(x*x+y*y)));
      }
    });
  }
  function render(look,src) {
    const out=canvas(src.width,src.height);
    if (!flipClon._render(look,src,out)) throw Error('CLON sin gráfica');
    return out;
  }
  function response(l) {
    return {fit:l.score,film:l.film||null,grade:l.grade?.[0]||0,clones:flipClon._clones(l),
      own:!!l.own,light:l.light||null,limited:l.limited,inks:l.palette.length,screen:l.screen.type,
      print:!!l.print,grain:l.grain,byLight:l.byLight,soft:l.soft||0,glow:l.glow||null,
      absolute:!!l.absoluteTone,ca:l.ca||0,vignette:l.vignette,ot:!!l.ot};
  }
  function low(look,src,ref) {
    const pair=[.15,.45].map(k=>{
      const s=map(src,(d,i)=>{
        const y=.2126*lin[d[i]]+.7152*lin[d[i+1]]+.0722*lin[d[i+2]];
        for (let j=i;j<i+3;j++) d[j]=enc(y+k*(lin[d[j]]-y));
      });
      return {input:stats(lab(s)).c,output:stats(lab(render(look,s))).c};
    });
    const [a,b]=pair;
    return {pair,ratio:ref.c?a.output/ref.c:null,slope:b.input>a.input?(b.output-a.output)/(b.input-a.input):null};
  }
  function strip(images) {
    const c=canvas(960,220), x=ctx(c);
    x.fillStyle='#181c24'; x.fillRect(0,0,c.width,c.height);
    x.imageSmoothingQuality='high';
    images.forEach((im,i)=>{
      const k=Math.min(312/im.width,216/im.height);
      x.drawImage(im,320*i+160-im.width*k/2,110-im.height*k/2,im.width*k,im.height*k);
    });
    return c.toDataURL('image/png').split(',')[1];
  }
  async function measure(r) {
    if (r.A===r.B) throw Error('par repetido');
    const ref=film(scene(r.A,512,512),r);
    const photo=await clonDegrade(await clonDegrade(ref,r.photo),{size:512});
    const refs=[ref,photo].map((input,i)=>{
      const start=performance.now(), look=flipClon.learn(input), ms=performance.now()-start;
      if (!Number.isFinite(look.score)) throw Error('sin fit');
      if (r.p===0 && !i && r.scan==='base') window.look81=look;
      return {input,look,ms,kind:i?'foto':'limpia',...describe(input)};
    });
    const rows=[];
    for (const [w,h] of [[360,640],[1280,720]]) {
      const src=scene(r.B,w,h), target=film(src,r), truth=describe(target);
      if (truth.summary.L[2]===0) throw Error('verdad vacía');
      for (const t of refs) {
        const out=render(t.look,src), got=describe(out);
        const d=error(got.data,truth.data), ref=t.summary;
        rows.push({...r,w,h,kind:t.kind,ms:t.ms,...response(t.look),...d,
          ref,got:got.summary,truth:truth.summary,ratio:ref.c?got.summary.c/ref.c:null,
          delta:got.summary.L.map((v,i)=>v-ref.L[i]),col:col(got.slices,t.slices),
          cleanCol:col(got.slices,refs[0].slices),truthCol:col(truth.slices,t.slices),
          floor:floor(truth,ref),low:w===360&&!rows.length?low(t.look,src,ref):null,
          strip:strip([t.input,out,target])});
      }
    }
    return rows;
  }
  window.banco81={cases,scene,film,render,response,measure};
})();
