// Referencias y escenas independientes y reproducibles. Sólo se carga en el banco de pruebas.
(() => {
  'use strict';
  const familias = ['cartel','duotono','puntos','lineas','imprenta','pixel','pelicula','neon','dominante','bn','ilustracion','aberracion'];
  const claves = ['alta','media','baja'];
  function random(seed, name) {
    let state = (seed ^ 2166136261) >>> 0;
    for (const c of name) state = Math.imul(state ^ c.charCodeAt(0), 16777619);
    const next = () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let n = Math.imul(state ^ state >>> 15, 1 | state);
      n ^= n + Math.imul(n ^ n >>> 7, 61 | n);
      return ((n ^ n >>> 14) >>> 0) / 4294967296;
    };
    return { between: (a,b) => a+(b-a)*next(), integer: (a,b) => a+Math.floor(next()*(b-a+1)), chance: p => next()<p };
  }
  const mix=(a,b,p)=>a+(b-a)*p;
  const clamp=v=>Math.max(0,Math.min(1,v));
  function pigment(hue,sat,value) {
    return [0,4,2].map(i=>{
      const k=(i+(hue%360+360)%360/60)%6;
      return Math.round(255*value*(1-sat*Math.max(0,Math.min(1,k,4-k))));
    });
  }
  function escena(seed,name,key,n) {
    const r=random(seed,'escena/'+name), c=document.createElement('canvas');
    c.width=c.height=n;
    const ctx=c.getContext('2d',{willReadFrequently:true});
    ctx.scale(n,n);
    const high=key==='alta',low=key==='baja';
    const hue=high?r.between(25,60):r.between(0,360);
    const light=high?r.between(.85,.98):low?r.between(.10,.28):r.between(.43,.70);
    const rgb=c=>'rgb('+c.join(',')+')';
    const wall=pigment(hue,r.between(.05,.20),light);
    ctx.fillStyle=rgb(wall);ctx.fillRect(0,0,1,1);
    if(r.chance(.70)){
      const g=ctx.createLinearGradient(0,0,r.between(.25,1),1);
      g.addColorStop(0,rgb(wall));g.addColorStop(1,rgb(pigment(hue,.14,light*r.between(.78,.97))));
      ctx.fillStyle=g;ctx.fillRect(0,0,1,1);
    }
    const count=r.integer(12,26);
    for(let i=0;i<count;i++){
      const x=r.between(.02,.98),y=r.between(.04,1),size=r.between(.025,.19);
      const h=r.between(0,360),v=high?r.between(.42,.99):low?r.between(.08,.77):r.between(.14,.95);
      const sat=r.between(.15,.95),paint=rgb(pigment(h,sat,v));
      ctx.save();ctx.translate(x,y);ctx.rotate(r.between(-.75,.75));
      if(r.chance(.60)){
        const g=ctx.createLinearGradient(-size,0,size,size);
        g.addColorStop(0,paint);g.addColorStop(1,rgb(pigment(h+r.between(-20,20),sat,v*r.between(.55,.90))));ctx.fillStyle=g;
      }else ctx.fillStyle=paint;
      if(r.chance(.55)){ctx.beginPath();ctx.ellipse(0,0,size,size*r.between(.3,1),0,0,Math.PI*2);ctx.fill();}
      else ctx.fillRect(-size,-size*.5,size*2,size*r.between(.5,1.4));
      ctx.restore();
    }
    return c;
  }
  function receta(f,r) {
    const hue=r.between(0,360);
    const palette=n=>Array.from({length:n},(_,i)=>{
      const t=i/(n-1);return pigment(hue+i*r.between(45,125),i===n-1?r.between(.03,.22):r.between(.38,.85),mix(.17,.96,t));
    });
    const cells=()=>r.integer(26,68),angle=()=>r.integer(0,89);
    if(f==='cartel'||f==='ilustracion'){
      const inks=palette(r.integer(3,5));
      return {poster:f==='cartel'?{inks}:{inks,outline:pigment(hue,.35,r.between(.04,.13)),edgeWidth:r.integer(1,3)}};
    }
    if(f==='puntos'||f==='lineas'){
      const [ink,paper]=palette(2);return {halftone:{type:f==='puntos'?'dot':'line',cells:cells(),deg:angle(),ink,paper}};
    }
    if(f==='pixel')return {pixel:{cells:cells(),bayer:r.chance(.5),pal:palette(r.integer(3,6))}};
    const toe=r.between(.015,.15),top=r.between(.85,.99),power=r.between(.8,1.25);
    const A=r.between(-.045,.045),B=r.between(-.05,.05),sat=r.between(.76,1.18);
    const natural=(l,w,a,b)=>[mix(toe,top,l**power),a*sat+A,b*sat+B];
    if(f==='dominante')return {color:natural};
    if(f==='aberracion'){
      const scale=r.between(1.04,1.16),tint=r.between(-.012,.012),ca=r.between(1.4,4.6)*(r.chance(.5)?1:-1)/384;
      return {color:(l,w,a,b)=>[clamp(.5+(l-.5)*scale),a+tint,b-.5*tint],ca};
    }
    if(f==='pelicula')return {color:natural,grain:[r.between(.025,.085),r.between(1.2,3)],
      glow:[[r.between(.38,.91),r.between(.22,.60),r.between(.08,.43)],r.between(.016,.044),r.between(.32,.64)]};
    if(f==='bn'){
      const black=r.between(.045,.24),white=r.between(.74,.97),curve=r.between(.15,.88);
      return {color:l=>{const t=clamp((l-black)/(white-black));return [mix(t,t*t*(3-2*t),curve),0,0];}};
    }
    if(f==='duotono'){
      const stop=r.between(.36,.62),a=r.between(-.10,.13),b=r.between(-.12,.12),highA=r.between(-.07,.10),highB=r.between(-.10,.13);
      const low=[r.between(.10,.29),a,b],mid=[r.between(.43,.65),a*.64+highA*.36+A,b*.64+highB*.36+B],high=[top,highA,highB];
      return {color:l=>{const v=l<stop?low:mid,w=l<stop?mid:high,t=l<stop?l/stop:(l-stop)/(1-stop);
        return v.map((x,i)=>mix(x,w[i],t));}};
    }
    if(f==='neon'){
      const h=hue*Math.PI/180,second=h+r.between(.6,3.5),c1=r.between(.10,.20),c2=r.between(.11,.23);
      const dark=r.between(.29,.50),white=r.between(.78,.96),l1=r.between(.63,.88),l2=r.between(.64,.9);
      return {color:(l,w)=>{const v=clamp((l-dark)/(white-dark)),p=v*v*(3-2*v);return [p*mix(l1,l2,w),p*mix(c1*Math.cos(h),c2*Math.cos(second),w),p*mix(c1*Math.sin(h),c2*Math.sin(second),w)];},
        glow:[r.between(.45,.91),r.between(.018,.039),r.between(.10,.19)]};
    }
    const pressAngle=r.between(-8,8),paper=[r.integer(233,254),r.integer(226,249),r.integer(204,238)];
    const inks=[[r.integer(1,27),r.integer(128,171),r.integer(190,237)],[r.integer(200,239),r.integer(2,40),r.integer(97,142)],[r.integer(233,254),r.integer(207,244),r.integer(1,40)]];
    const black=r.integer(18,43);
    return {color:natural,print:{cells:cells(),angles:[15,75,0,45].map(a=>a+pressAngle),inks:[...inks,[black,black,black]],paper}};
  }
  function banco(seed) {
    const targets=claves.slice(),source=name=>size=>escena(seed,name,name.split('-').at(-1),size);
    const lista=familias.map((familia,i)=>{
      const r=random(seed,'foto/'+familia),A='origen-'+claves[(seed+i)%3],foto={seed:r.integer(1,0x7fffffff),noise:r.between(1,6)};
      if(r.chance(.65))foto.rot=r.between(-3.5,3.5);
      if(r.chance(.55))foto.persp=r.between(.012,.065);
      if(r.chance(.75))foto.light=[r.between(.61,.84),r.between(1.04,1.20)];
      if(r.chance(.45))foto.blur=r.between(.2,.8);
      if(r.chance(.5))foto.jpeg=r.between(.45,.82);
      if(r.chance(.18))foto.glare=true;
      return {id:familia+'-'+seed,familia,A,B:'alta',recipe:receta(familia,random(seed,'receta/'+familia)),foto};
    });
    return {lista,targets,escena:(name,n=384)=>source(name)(n),
      async preparar(item,opts={}){
        const n=opts.size||384,A=source(item.A)(n),scB=source(item.B)(n);
        const refLimpia=clonBanco.render(A,item.recipe);
        return {scB,refLimpia,verdadB:clonBanco.render(scB,item.recipe),refFoto:opts.foto?await clonBanco.fotografiar(refLimpia,item.foto):null};
      }};
  }
  window.clonSemillas={banco};
})();
