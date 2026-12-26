'use strict';
// LA PISTA: el video de base en una tira de cuadros, con sus dos orillas para cortarlo, la raya de por dónde va, y sus
// teclas (correr, oír, velocidad, sale con o sin sonido). En la computadora vive siempre bajo la pieza; en el teléfono es
// la hoja CORTE. Los números del corte van en la pieza (video.js · corteDe); el archivo no se toca.
const Pista=(()=>{
  const V=()=>VideoFondo.pista,N=14;
  let tira={id:null,c:null};
  // La tira: N cuadros del video, sacados con un video aparte para que el que se ve no brinque. Se guarda la última.
  async function hazTira(id){
    const c=document.createElement('canvas');c.width=N*96;c.height=96;c.__capa='pista:tira';tira={id,c};
    const blob=await P.foto(id).catch(()=>null);if(!blob)return;const el=V().nuevoVideo(blob);
    try{
      await V().metadatos(el);const dur=Number.isFinite(el.duration)&&el.duration>0?el.duration:V().vivo()?.dur||0,g=c.getContext('2d');
      for(let i=0;i<N&&tira.c===c;i++){
        const fin=V().espera(el,'seeked',5000);el.currentTime=Math.min(dur*.999,dur*(i+.5)/N);await fin;
        const w=el.videoWidth,h=el.videoHeight,k=Math.max(96/w,96/h);g.drawImage(el,(w-96/k)/2,(h-96/k)/2,96/k,96/k,i*96,0,96,96);
      }
    }catch(err){console.error(err);}finally{V().sueltaVideo(el);}
  }
  const tiempo=s=>{s=Math.max(0,s);const m=Math.floor(s/60);return m+':'+(s-m*60).toFixed(1).padStart(4,'0');};
  let relojes=new Set();
  function late(){requestAnimationFrame(late);for(const f of relojes)f();}requestAnimationFrame(late);
  function hazla(){
    const T=Banda.ayuda.tecla,f=state.doc.fondo,v=V().vivo(),el=document.createElement('div');el.className='pista';
    const cambia=fn=>{checkpoint();fn(state.doc.fondo);saved();drawRail();};
    const vel=+f.vel||1,VELS=[.5,1,2],teclas=document.createElement('div');teclas.className='viva teclas';
    const corre=T('pista-corre',{icono:v?.pausa?'sigue':'pausa',desc:v?.pausa?'Seguir el video':'Pausar el video',texto:v?.pausa?'SIGUE':'PAUSA',fn:()=>{V().pausa();drawRail();}});
    teclas.append(corre,
      T('pista-vel',{icono:'velocidad',texto:'×'+String(vel).replace(/^0/,''),desc:'Velocidad ×'+vel+' · tocar: la siguiente',pulsada:vel!==1,fn:()=>cambia(x=>{const q=VELS[(VELS.indexOf(vel)+1)%3];if(q===1)delete x.vel;else x.vel=q;})}),
      T('pista-oir',{icono:v?.sonido?'sonido':'mudo',texto:'OÍR',desc:v?.sonido?'Dejar de oír el video mientras editas':'Oír el video mientras editas',pulsada:!!v?.sonido,fn:()=>{V().sonido();drawRail();}}),
      T('pista-mudo',{icono:f.mudo?'mudo':'sonido',texto:f.mudo?'SALE MUDO':'SALE CON SONIDO',desc:f.mudo?'El video sale sin sonido · tocar: con sonido':'El video sale con su sonido · tocar: mudo',pulsada:!!f.mudo,fn:()=>cambia(x=>{if(x.mudo)delete x.mudo;else x.mudo=true;})}));
    if(f.tramo)teclas.append(T('pista-entero',{icono:'original',texto:'ENTERO',desc:'Volver al video entero',fn:()=>cambia(x=>{delete x.tramo;})}));
    const riel=document.createElement('div');riel.className='pista-riel';const c=document.createElement('canvas');c.className='pista-tira';c.width=N*96;c.height=96;
    const orilla=(k,desc)=>{const b=document.createElement('div');b.className='orilla '+k;b.tabIndex=0;b.dataset.k='orilla-'+k;b.setAttribute('role','slider');b.setAttribute('aria-label',desc);return b;};
    const fueraA=document.createElement('div'),fueraB=document.createElement('div'),marco=document.createElement('div'),raya=document.createElement('div'),A=orilla('a','Donde empieza el video'),B=orilla('b','Donde termina el video');
    fueraA.className='fuera a';fueraB.className='fuera b';marco.className='pista-marco';raya.className='pista-raya';riel.append(c,fueraA,fueraB,marco,raya,A,B);
    const t=document.createElement('div');t.className='pista-tiempo';const t0=document.createElement('span'),t1=document.createElement('b'),t2=document.createElement('span');t.append(t0,t1,t2);
    el.append(teclas,riel,t);
    const dur=()=>V().vivo()?.dur||0;let corte=null,g=null,paso=false,puesto=-1;
    const coloca=()=>{
      const d=dur();corte=V().corteDe(state.doc.fondo,d);const a=d?corte.a/d*100:0,b=d?corte.b/d*100:100;
      A.style.left=fueraA.style.width=marco.style.left=a+'%';B.style.left=fueraB.style.left=b+'%';marco.style.width=(b-a)+'%';
      t0.textContent=tiempo(corte.a);t2.textContent=tiempo(corte.b);t1.textContent='SALE '+tiempo((corte.b-corte.a)/corte.vel);
      for(const [o,x] of [[A,corte.a],[B,corte.b]]){o.setAttribute('aria-valuemin','0');o.setAttribute('aria-valuemax',d.toFixed(1));o.setAttribute('aria-valuenow',x.toFixed(1));o.setAttribute('aria-valuetext',tiempo(x));}
    };
    const pon=(k,s)=>{
      const d=dur();if(!d)return;if(!paso){checkpoint();paso=true;}
      const q=V().corteDe(state.doc.fondo,d);let {a,b}=q;if(k==='a')a=Math.max(0,Math.min(s,b-.3));else b=Math.min(d,Math.max(s,a+.3));
      if(a<.05)a=0;if(b>d-.05)b=d;if(a===0&&b===d)delete state.doc.fondo.tramo;else state.doc.fondo.tramo=[+a.toFixed(2),+b.toFixed(2)];
      coloca();V().va(k==='a'?a:b-.03);
    };
    const suelta=()=>{if(!g&&!paso)return;const de=g;g=null;V().arrastra(false);if(paso){paso=false;saved();V().va(corte.a);drawRail();}else if(de)coloca();};
    riel.onpointerdown=e=>{
      if(e.button)return;e.preventDefault();riel.setPointerCapture(e.pointerId);const r=riel.getBoundingClientRect(),x=e.clientX-r.left,d=dur();if(!d)return;
      const xa=corte.a/d*r.width,xb=corte.b/d*r.width,da=Math.abs(x-xa),db=Math.abs(x-xb),cerca=e.pointerType==='mouse'?16:26;
      g={k:Math.min(da,db)<=cerca?(da<db||da===db&&x<xa?'a':'b'):'va',r};V().arrastra(true);if(g.k==='va')V().va(x/r.width*d);
    };
    riel.onpointermove=e=>{if(!g)return;const s=Math.max(0,Math.min(1,(e.clientX-g.r.left)/g.r.width))*dur();if(g.k==='va')V().va(s);else pon(g.k,s);};
    riel.onpointerup=riel.onpointercancel=suelta;
    for(const [o,k] of [[A,'a'],[B,'b']]){o.onkeydown=e=>{const q={ArrowLeft:-1,ArrowRight:1}[e.key];if(!q)return;e.preventDefault();e.stopPropagation();pon(k,(k==='a'?corte.a:corte.b)+q*(e.shiftKey?1:.1));};o.onkeyup=()=>{if(paso){paso=false;saved();}};}
    const vuelta=()=>{
      if(!el.isConnected){relojes.delete(vuelta);return;}
      const w=V().vivo(),d=dur();if(!d||!w?.el)return;if(puesto!==d){puesto=d;coloca();}
      raya.style.left=Math.max(0,Math.min(100,w.el.currentTime/d*100))+'%';
      if(tira.id!==w.fotoId)hazTira(w.fotoId);if(tira.c)c.getContext('2d').drawImage(tira.c,0,0);
    };
    coloca();relojes.add(vuelta);return el;
  }
  Banda.registraIcono('velocidad','<path d="M4.5 17a8.5 8.5 0 1 1 15 0"/><path d="M12 14l4-5"/><circle cx="12" cy="14" r="1.2" fill="currentColor"/>');
  return {hazla,tiempo};
})();
