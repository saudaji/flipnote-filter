// Cartas con parámetros físicos explícitos. No confundir un mando de FILM con a o σ.
(() => {
  'use strict';
  const {canvas,ctx,pixels,lab,error,enc}=medida81;
  const {softOf,glowOf,spectrum,fft1,neutralCast}=internas81;
  const N=256, n=N*N;
  let seed=8137;
  const random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  const plane=fn=>Float32Array.from({length:n},(_,i)=>fn(i%N,i>>8,i));
  function chart(fn) {
    const c=canvas(N), x=ctx(c), im=x.createImageData(N,N);
    for (let i=0;i<n;i++) im.data.set([...fn(i%N,i>>8,i),255],4*i);
    x.putImageData(im,0,0);
    return c;
  }
  function filter(data,type,s) {
    const r=type==='gauss'?Math.ceil(4*s):s;
    if (type==='disco') {
      const offsets=[];
      for (let j=-r;j<=r;j++) for (let k=-r;k<=r;k++) if (j*j+k*k<=r*r) offsets.push([j,k]);
      return plane((x,y)=>{
        let sum=0;
        for (const [i,j] of offsets) sum+=data[((y+j)&255)*N+((x+i)&255)];
        return sum/offsets.length;
      });
    }
    const weights=Array.from({length:2*r+1},(_,i)=>type==='gauss'?Math.exp(-.5*((i-r)/s)**2):1);
    const total=weights.reduce((a,b)=>a+b);
    const pass=(src,horizontal)=>plane((x,y)=>{
      let sum=0;
      for(let k=-r;k<=r;k++) sum+=weights[k+r]*src[horizontal?y*N+((x+k)&255):((y+k)&255)*N+x];
      return sum/total;
    });
    const h=pass(data,true);
    return type==='movimiento'?h:pass(h,false);
  }
  function power(field) {
    const p=spectrum(field,N), radial=[], horizontal=[], vertical=[];
    for (const f of [4,8,16,24,32,48,64,96]) {
      const sum=[0,0,0], count=[0,0,0];
      for (let y=-100;y<=100;y++) for(let x=-100;x<=100;x++) {
        if (Math.abs(Math.hypot(x,y)-f)>1.5) continue;
        const v=p[(y&255)*N+(x&255)];
        sum[0]+=v; count[0]++;
        const k=Math.abs(x)>3*Math.abs(y)?1:Math.abs(y)>3*Math.abs(x)?2:0;
        if(k) { sum[k]+=v; count[k]++; }
      }
      [radial,horizontal,vertical].forEach((a,i)=>a.push(sum[i]/count[i]));
    }
    return {radial,horizontal,vertical};
  }
  function natural() {
    // Transformada unitaria salvo escala. Dos FFT y ponderación 1/f de la amplitud.
    const a=plane(()=>random()-.5), b=new Float32Array(n);
    for(let pass=0;pass<2;pass++) {
      for(let j=0;j<N;j++) fft1(a,b,N,j*N,1);
      for(let j=0;j<N;j++) fft1(a,b,N,j,N);
      if(!pass) for(let i=0;i<n;i++) {
        const x=i%N,y=i>>8,f=Math.max(1,Math.hypot(Math.min(x,N-x),Math.min(y,N-y)));
        a[i]/=f; b[i]/=-f;
      }
    }
    return a;
  }
  function optics() {
    const source=natural(), ps=power(source), edge=plane((x,y)=>.23+.6*((x>>5 ^ y>>5)&1));
    const rows=[];
    for (const [type,s] of [['gauss',2],['gauss',3],['gauss',5],['disco',6],['movimiento',7],['difusion',8]]) {
      const apply=p=>type==='difusion'?filter(p,'gauss',s).map((v,i)=>.3*v+.7*p[i]):filter(p,type,s);
      const p=power(apply(source)), ratio=key=>p[key].map((v,i)=>Math.sqrt(v/ps[key][i]));
      const blind=p.radial.map((v,i)=>Math.sqrt(v/p.radial[0])*[4,8,16,24,32,48,64,96][i]/4);
      rows.push({type,s,softPx:N*softOf(apply(edge),N,N),radial:ratio('radial'),
        horizontal:ratio('horizontal'),vertical:ratio('vertical'),blind});
    }
    return rows;
  }
  function halo() {
    const rows=[], t=[1.9,.8,.33], y=.2126*t[0]+.7152*t[1]+.0722*t[2], tint=t.map(v=>v/y);
    const angle=([r,g,b])=>Math.atan2(Math.sqrt(3)*(g-b),2*r-g-b)*180/Math.PI;
    for (const bg of [.005,.12]) for (const u of [.15,.32]) for (const sigma of [.019,.038]) {
      const a=.55;
      const B=plane((x,y)=>Math.hypot(x%64-32,y%64-32)<9?.73:bg);
      const H=filter(B.map(v=>Math.max(0,v-u)),'gauss',sigma*N);
      const c=chart((x,y,i)=>tint.map(v=>enc(B[i]+a*v*H[i])));
      const g=glowOf(pixels(c).data,N,N,0);
      const got=g?{a:g.amount,sigma:g.size,u:g.from??.1,t:g.tint||null}:null;
      const delta=g?{a:g.amount/a-1,sigma:g.size/sigma-1,u:got.u-u,
        degrees:g.tint?Math.abs((angle(g.tint)-angle(tint)+540)%360-180):null}:null;
      rows.push({bg,a,sigma,u,tint,got,delta,learn:flipClon.learn(c).glow||null});
    }
    return rows;
  }
  function cast() {
    const test=sign=>chart(x=>{
      const v=45+160*x/255, k=sign*(x<128?-1:1);
      return [v+12*k,v,v-14*k];
    });
    return [1,-1].map(sign=>neutralCast(pixels(test(sign)).data));
  }
  const gray=v=>[v,v,v];
  function doubling() {
    const src=filter(plane(x=>x<128?.12:.76),'gauss',3);
    const c=chart((x,y,i)=>gray(enc(src[i])));
    const width=c=>{
      const d=pixels(c).data, a=[];
      for(let i=72;i<184;i++) a.push(medida81.lin[d[4*(128*N+i)]]);
      const at=q=>a.findIndex(v=>v>=a[0]+q*(a.at(-1)-a[0]));
      return at(.9)-at(.1);
    };
    const l=flipClon.learn(c);
    // Aislar la aplicación de la misma suavidad conocida con y sin núcleo.
    const base={...l,soft:0,glow:null,grain:{amount:0,cells:300},clarity:null,edge:0};
    return {learn:l.soft||0,input:width(c),without:width(banco81.render(base,c)),
      with:width(banco81.render({...base,soft:3/N},c))};
  }
  async function surface() {
    const field=chart((x,y)=>{
      const base=[46,99,163,217][y>>6], noise=(random()+random()+random()-1.5)*[9,18,14,8][y>>6];
      return [0,1,2].map(()=>base+noise+(random()-.5)*4);
    });
    const photo=await clonDegrade(await clonDegrade(field,{size:96,jpeg:.65}),{size:N});
    const dust=canvas(N), x=ctx(dust);
    x.drawImage(field,0,0); x.fillStyle='#292730';
    for(let j=0;j<80;j++){x.beginPath();x.arc(random()*N,random()*N,random()*2+.5,0,2*Math.PI);x.fill();}
    function read(c) {
      const a=lab(c), bands=[];
      const resid=plane((x,y,i)=>x>0&&x<255&&y%64>0&&y%64<63?
        a[3*i]-(a[3*i-3]+a[3*i+3]+a[3*(i-N)]+a[3*(i+N)])/4:0);
      for(let j=0;j<4;j++) {
        let r=0, ab=0, count=0;
        for(let y=j*64+6;y<(j+1)*64-6;y++) for(let x=2;x<254;x++) {
          const i=y*N+x;
          r+=resid[i]**2; ab+=a[i*3+1]**2+a[i*3+2]**2; count++;
        }
        bands.push({rms:Math.sqrt(r/count),cRms:Math.sqrt(ab/count)});
      }
      return {bands,power:power(resid).radial,look:banco81.response(flipClon.learn(c))};
    }
    return {original:read(field),photo:read(photo),dust:read(dust)};
  }
  function live() {
    const look=flipClon.keep(window.look81), w=507,h=900;
    const a=banco81.scene('noche',w,h), b=banco81.scene('exterior',w,h);
    const dst=canvas(w,h), x=ctx(dst), now=performance.now;
    let time=9900;
    const shot=(src,step,path='preview',motion=false)=>{
      time+=step;
      if(!renderClon(src,w,h,x,false,look.id,{path,motion})) throw Error('visor');
      return lab(dst);
    };
    try {
      performance.now=()=>time;
      const first=shot(a,3300), photo=shot(a,0,'capture'), video=shot(a,0,'capture',true);
      const jump=shot(b,396), tail=shot(b,396), cold=shot(b,1980);
      return {look:banco81.response(look),photo:error(photo,first),video:error(video,first),
        jump:error(jump,cold),tail:error(tail,cold)};
    } finally { performance.now=now; }
  }
  window.sondas81=async()=>({cast:cast(),optics:optics(),doubling:doubling(),halo:halo(),surface:await surface(),live:live()});
})();
