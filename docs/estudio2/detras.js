'use strict';
// DETRÁS: el truco de portada de revista. Con el dedo se pinta por dónde la foto pasa por delante de una capa: la capa
// se borra ahí (orilla suave) y parece ir detrás del sujeto. La máscara vive en la PIEZA, no en la capa: si después se
// mueve, gira o cambia la capa, lo tapado se queda sobre el sujeto, como profundidad de verdad. Es dato plano en la capa:
//   capa.detras = { trazos: [{ r, b, p }], iman }
//     r  el radio del pincel en u (1/1000 del lado corto de la pieza)
//     b  1 tapa (BORRAR), 0 devuelve (DEVOLVER)
//     p  los puntos, en diezmilésimas del ancho y del alto de la pieza, empacados (diferencias en varint, base64)
//     iman  false: sin imán. De fábrica la orilla se ciñe a la imagen de abajo: dentro de un margen alrededor del trazo
//           la máscara se refina con el color y la luz de lo que queda debajo de la capa (filtro guiado de color), así
//           un trazo burdo sobre la torre da un recorte limpio contra el cielo. Sin modelos ni librerías.
// La máscara se calcula a 720 puntos de ancho como mucho (la vista y la salida dan la misma) y se guarda mientras no
// cambien sus trazos ni lo de abajo. Al cargar solo registra Lienzo.mascara: en la app (identidad-capa.js) no hay página.
const Detras=(()=>{
  const D=Dibujo,ANCHO=720,R0=60;
  // ── LOS PUNTOS, EMPACADOS ─────────────────────────────────────────────────────────────────────────────────────
  function empaca(pts){
    let s='',x=0,y=0;
    const v=n=>{let z=n<0?-2*n-1:2*n;while(z>=128){s+=String.fromCharCode(z%128+128);z=Math.floor(z/128);}s+=String.fromCharCode(z);};
    for(const [a,b] of pts){const nx=Math.round(a),ny=Math.round(b);v(nx-x);v(ny-y);x=nx;y=ny;}
    return btoa(s);
  }
  const desempacados=new Map();
  function desempaca(p){
    let r=desempacados.get(p);if(r)return r;
    const s=atob(p||'');r=[];let i=0,x=0,y=0;
    const v=()=>{let z=0,base=1,c;do{c=s.charCodeAt(i++);z+=(c%128)*base;base*=128;}while(c>=128&&i<s.length);return z%2?-(z+1)/2:z/2;};
    while(i<s.length){x+=v();y+=v();r.push([x,y]);}
    if(desempacados.size>400)desempacados.clear();desempacados.set(p,r);return r;
  }
  // ── LA MÁSCARA ────────────────────────────────────────────────────────────────────────────────────────────────
  // Un trazo sobre un lienzo de w × h (px por u: uw). b 0 (DEVOLVER) quita; b 1 pone.
  function traza(x,t,pts,w,h,uw,k=1){
    if(!pts.length)return;
    x.globalCompositeOperation=t.b?'source-over':'destination-out';
    x.strokeStyle=x.fillStyle='#000';x.lineCap=x.lineJoin='round';x.lineWidth=Math.max(1,2*t.r*uw*k);
    if(pts.length===1){x.beginPath();x.arc(pts[0][0]*w/1e4,pts[0][1]*h/1e4,Math.max(.5,t.r*uw*k),0,2*Math.PI);x.fill();return;}
    x.beginPath();x.moveTo(pts[0][0]*w/1e4,pts[0][1]*h/1e4);for(let i=1;i<pts.length;i++)x.lineTo(pts[i][0]*w/1e4,pts[i][1]*h/1e4);x.stroke();
  }
  // La caja (px del lienzo de trabajo) que tocan los trazos, con un margen.
  function cajaTrazos(trazos,w,h,uw,margen){
    let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
    for(const t of trazos){const r=t.r*uw+margen;for(const [a,b] of desempaca(t.p)){const X=a*w/1e4,Y=b*h/1e4;x0=Math.min(x0,X-r);y0=Math.min(y0,Y-r);x1=Math.max(x1,X+r);y1=Math.max(y1,Y+r);}}
    if(x0===Infinity)return null;
    return [Math.max(0,Math.floor(x0)),Math.max(0,Math.floor(y0)),Math.min(w,Math.ceil(x1)),Math.min(h,Math.ceil(y1))];
  }
  // Promedio en caja de radio r (bordes recortados), separable, con sumas corridas.
  function promedio(src,w,h,r,out,tmp){
    for(let y=0;y<h;y++){const o=y*w;let s=0;
      for(let x=-r;x<=r;x++)s+=src[o+Math.min(w-1,Math.max(0,x))];
      for(let x=0;x<w;x++){tmp[o+x]=s;s+=src[o+Math.min(w-1,x+r+1)]-src[o+Math.max(0,x-r)];}}
    const n=(2*r+1)*(2*r+1);
    for(let x=0;x<w;x++){let s=0;
      for(let y=-r;y<=r;y++)s+=tmp[Math.min(h-1,Math.max(0,y))*w+x];
      for(let y=0;y<h;y++){out[y*w+x]=s/n;s+=tmp[Math.min(h-1,y+r+1)*w+x]-tmp[Math.max(0,y-r)*w+x];}}
    return out;
  }
  // EL IMÁN: filtro guiado de color (la máscara se explica, en cada ventana, como una mezcla lineal del color de abajo:
  // donde abajo hay una orilla, la máscara la sigue). I: RGB de 0 a 1, p: la máscara burda; r: ventana; eps: suavidad.
  function guiado(I,p,w,h,r,eps){
    const N=w*h,F=()=>new Float32Array(N),tmp=F(),m=k=>promedio(k,w,h,r,F(),tmp);
    const Ir=F(),Ig=F(),Ib=F();for(let i=0;i<N;i++){Ir[i]=I[3*i];Ig[i]=I[3*i+1];Ib[i]=I[3*i+2];}
    const mr=m(Ir),mg=m(Ig),mb=m(Ib),mp=m(p);
    const pr=F(),pg=F(),pb=F(),rr=F(),rg=F(),rb=F(),gg=F(),gb=F(),bb=F();
    for(let i=0;i<N;i++){const a=Ir[i],b=Ig[i],c=Ib[i],q=p[i];pr[i]=a*q;pg[i]=b*q;pb[i]=c*q;rr[i]=a*a;rg[i]=a*b;rb[i]=a*c;gg[i]=b*b;gb[i]=b*c;bb[i]=c*c;}
    const Mpr=m(pr),Mpg=m(pg),Mpb=m(pb),Mrr=m(rr),Mrg=m(rg),Mrb=m(rb),Mgg=m(gg),Mgb=m(gb),Mbb=m(bb);
    const ar=pr,ag=pg,ab=pb,bq=rr;   // (se reusan)
    for(let i=0;i<N;i++){
      const a1=mr[i],a2=mg[i],a3=mb[i],q=mp[i];
      const cr=Mpr[i]-a1*q,cg=Mpg[i]-a2*q,cb=Mpb[i]-a3*q;
      const s11=Mrr[i]-a1*a1+eps,s12=Mrg[i]-a1*a2,s13=Mrb[i]-a1*a3,s22=Mgg[i]-a2*a2+eps,s23=Mgb[i]-a2*a3,s33=Mbb[i]-a3*a3+eps;
      const i11=s22*s33-s23*s23,i12=s13*s23-s12*s33,i13=s12*s23-s13*s22,i22=s11*s33-s13*s13,i23=s13*s12-s11*s23,i33=s11*s22-s12*s12;
      const det=s11*i11+s12*i12+s13*i13||1e-9;
      const x=(i11*cr+i12*cg+i13*cb)/det,y=(i12*cr+i22*cg+i23*cb)/det,z=(i13*cr+i23*cg+i33*cb)/det;
      ar[i]=x;ag[i]=y;ab[i]=z;bq[i]=q-x*a1-y*a2-z*a3;
    }
    const Ar=m(ar),Ag=m(ag),Ab=m(ab),Bq=m(bq),q=F();
    for(let i=0;i<N;i++)q[i]=Ar[i]*Ir[i]+Ag[i]*Ig[i]+Ab[i]*Ib[i]+Bq[i];
    return q;
  }
  const liso=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
  // Lo de abajo de la capa (la guía del imán), al tamaño de trabajo.
  function guia(o,d,foto,w,h){
    const i=d.objects.indexOf(o),g=document.createElement('canvas');g.width=w;g.height=h;g.__capa='detras:guia';
    D.draw(g,d,foto,0,null,null,{hasta:Math.max(0,i),acabado:false});
    return g;
  }
  // La máscara al tamaño de trabajo: los trazos (con orilla suave) y, con imán, ceñida a la imagen de abajo.
  function trabaja(o,det,d,foto,w,h){
    const trazos=det.trazos||[],uw=Math.min(w,h)/1000,c=document.createElement('canvas');c.width=w;c.height=h;
    const x=c.getContext('2d',{willReadFrequently:true});
    for(const t of trazos)traza(x,t,desempaca(t.p),w,h,uw);
    const rMax=Math.max(1,...trazos.map(t=>t.r*uw)),iman=det.iman!==false;
    const margen=iman?Math.round(Math.min(40,Math.max(4,.9*rMax))):Math.max(1,Math.round(.2*rMax));
    const box=cajaTrazos(trazos,w,h,uw,2*margen+2);if(!box)return c;
    const [X0,Y0,X1,Y1]=box,bw=X1-X0,bh=Y1-Y0;if(bw<2||bh<2)return c;
    const crudo=x.getImageData(X0,Y0,bw,bh),N=bw*bh,p=new Float32Array(N);for(let i=0;i<N;i++)p[i]=crudo.data[4*i+3]/255;
    let q;
    if(iman){
      // (lo seguro: el centro del trazo —donde pasó el dedo— es el sujeto y lo de afuera del trazo es lo de atrás; el
      //  resto del trazo se decide por el color y la luz de abajo, con ventanas del tamaño del pincel)
      const nx=document.createElement('canvas');nx.width=w;nx.height=h;const ny=nx.getContext('2d',{willReadFrequently:true});
      for(const t of trazos)traza(ny,t,desempaca(t.p),w,h,uw,t.b?.35:1);
      const nd=ny.getImageData(X0,Y0,bw,bh).data;nx.width=nx.height=0;
      const pr=new Float32Array(N);for(let i=0;i<N;i++)pr[i]=nd[4*i+3]>127?1:p[i]>.02?.5:0;
      const g=guia(o,d,foto,w,h),gd=g.getContext('2d',{willReadFrequently:true}).getImageData(X0,Y0,bw,bh).data;g.width=g.height=0;
      const I=new Float32Array(3*N);for(let i=0;i<N;i++){I[3*i]=gd[4*i]/255;I[3*i+1]=gd[4*i+1]/255;I[3*i+2]=gd[4*i+2]/255;}
      const f=guiado(I,pr,bw,bh,margen,.001),tmp=new Float32Array(N),banda=promedio(p,bw,bh,Math.max(2,Math.round(margen*.3)),new Float32Array(N),tmp);
      q=new Float32Array(N);for(let i=0;i<N;i++)q[i]=banda[i]>.002?liso(.4,.6,f[i]):0;
      q=promedio(q,bw,bh,1,new Float32Array(N),tmp);   // (un pelo de suavidad: la orilla no queda de sierra)
    }else{
      const tmp=new Float32Array(N),r=Math.max(1,Math.round(margen/2));
      q=promedio(promedio(p,bw,bh,r,new Float32Array(N),tmp),bw,bh,r,new Float32Array(N),tmp);
    }
    for(let i=0;i<N;i++){crudo.data[4*i]=crudo.data[4*i+1]=crudo.data[4*i+2]=0;crudo.data[4*i+3]=Math.round(255*Math.min(1,Math.max(0,q[i])));}
    x.putImageData(crudo,X0,Y0);
    return c;
  }
  // La guardada: por capa y tamaño, con la clave de sus trazos y de lo de abajo (solo si hay imán).
  const hechas=new Map();
  function claveDe(o,d,foto,W,H){
    const i=d.objects.indexOf(o),det=o.detras||{trazos:[]};
    const abajo=det.iman===false?'':JSON.stringify([d.format,d.fondo||null,d.objects.slice(0,Math.max(0,i)),d.style,d.paleta||null,foto?(foto.__fotoId||foto.src?.length||1):0]);
    return W+'x'+H+'|'+JSON.stringify(det)+'|'+abajo;
  }
  let vivo=null;   // el trazo que se está pintando: { id, t: { r, b }, pts }
  function mascara(o,d,W,H,foto){
    const det=o.detras&&Array.isArray(o.detras.trazos)?o.detras:{trazos:[]};if(!det.trazos.length&&!(vivo&&vivo.id===o.id))return null;
    const id=o.id+'|'+W+'x'+H,clave=claveDe(o,d,foto,W,H);let e=hechas.get(id);
    if(!e||e.clave!==clave){
      const s=Math.min(1,ANCHO/W),w=Math.max(1,Math.round(W*s)),h=Math.max(1,Math.round(H*s));
      const t0=performance.now(),m=det.trazos.length?trabaja(o,det,d,foto,w,h):null;
      const c=e?.lienzo||document.createElement('canvas');c.width=W;c.height=H;
      const x=c.getContext('2d');x.clearRect(0,0,W,H);
      if(m){x.imageSmoothingEnabled=true;x.imageSmoothingQuality='high';x.drawImage(m,0,0,W,H);m.width=m.height=0;}
      if(hechas.size>24)hechas.delete(hechas.keys().next().value);
      e={clave,lienzo:c};hechas.set(id,e);medida.ms=performance.now()-t0;medida.n++;
    }
    if(!(vivo&&vivo.id===o.id&&vivo.pts.length))return e.lienzo;
    // (con el trazo vivo encima, sin refinar: al soltarlo se ciñe)
    const v=hoja(W,H),x=v.getContext('2d');x.globalCompositeOperation='copy';x.drawImage(e.lienzo,0,0);
    traza(x,vivo.t,vivo.pts,W,H,Math.min(W,H)/1000);x.globalCompositeOperation='source-over';
    return v;
  }
  let viva=null;
  function hoja(W,H){if(!viva)viva=document.createElement('canvas');if(viva.width!==W||viva.height!==H){viva.width=W;viva.height=H;}return viva;}
  const medida={ms:0,n:0};
  Lienzo.mascara=mascara;

  // ── LA HERRAMIENTA (solo en el editor) ────────────────────────────────────────────────────────────────────────
  let sesion=null;
  const def={nombre:'DETRÁS',alTecla,alSalir};
  // Abre DETRÁS sobre la capa elegida (texto o cualquier capa libre).
  function alTecla(api){
    const capa=api.elegida();if(!capa||!capa.tipo||capa.oculta)return;
    sesion={api,id:capa.id,r:capa.detras?.trazos?.at(-1)?.r||R0,b:1,zoom:{s:1,tx:0,ty:0},dedos:new Map(),pellizco:null};
    Lienzo.fantasma=capa.id;
    api.tomaGestos(gestos(sesion));api.panel(fila(sesion));api.repinta();
  }
  function alSalir(){
    if(!sesion)return;
    vivo=null;Lienzo.fantasma=null;acerca(sesion,1,0,0);sesion=null;
    try{Lienzo.api?.repinta?.();}catch(_){}
  }
  const capaDe=s=>s&&s.api.capa(s.id);
  function suelta(s){
    if(!vivo)return;
    const v=vivo;vivo=null;const o=capaDe(s);
    if(!o||!v.pts.length){s.api.repinta();return;}
    s.api.paso();
    const t={r:Math.round(v.t.r),b:v.t.b,p:empaca(v.pts)},det=o.detras&&Array.isArray(o.detras.trazos)?o.detras:{trazos:[]};
    o.detras={...det,trazos:[...det.trazos,t]};
    s.api.repinta();s.api.guarda();pinta(s);
  }
  // ACERCAR mientras se pinta: dos dedos acercan y corren la pieza (solo la vista; al salir vuelve a su lugar).
  function acerca(s,k,tx,ty){
    const art=document.getElementById('art');if(!art)return;
    s.zoom={s:k,tx,ty};art.style.transformOrigin='0 0';art.style.transform=k===1&&!tx&&!ty?'':'translate('+tx+'px,'+ty+'px) scale('+k+')';
  }
  function gestos(s){
    const punto=(p,o)=>[Math.round(Math.min(1.2,Math.max(-.2,p.x))*1e4),Math.round(Math.min(1.2,Math.max(-.2,p.y))*1e4)];
    return {
      dosDedos:true,
      abajo(p,e){
        s.dedos.set(p.id,{x:e.clientX,y:e.clientY});
        if(s.dedos.size>=2){   // (el segundo dedo: el trazo que empezaba se deja y los dos acercan)
          vivo=null;const [a,b]=[...s.dedos.values()],art=document.getElementById('art'),r=art.getBoundingClientRect();
          s.pellizco={d0:Math.max(8,Math.hypot(a.x-b.x,a.y-b.y)),m0:{x:(a.x+b.x)/2,y:(a.y+b.y)/2},z0:{...s.zoom},o:{x:r.left-s.zoom.tx,y:r.top-s.zoom.ty}};
          s.api.repinta();return;
        }
        if(s.pellizco)return;
        const o=capaDe(s);if(!o)return;
        vivo={id:o.id,t:{r:s.r,b:s.b},pts:[punto(p)]};s.api.repinta();
      },
      mueve(p,e){
        if(s.dedos.has(p.id))s.dedos.set(p.id,{x:e.clientX,y:e.clientY});
        if(s.pellizco){
          if(s.dedos.size<2)return;
          const [a,b]=[...s.dedos.values()],P=s.pellizco,k=Math.min(5,Math.max(1,P.z0.s*Math.hypot(a.x-b.x,a.y-b.y)/P.d0)),m={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
          const lx=(P.m0.x-P.o.x-P.z0.tx)/P.z0.s,ly=(P.m0.y-P.o.y-P.z0.ty)/P.z0.s;
          if(k<=1.01)acerca(s,1,0,0);else acerca(s,k,m.x-P.o.x-lx*k,m.y-P.o.y-ly*k);
          return;
        }
        if(!vivo)return;
        const q=punto(p),u=vivo.pts[vivo.pts.length-1];
        if(Math.hypot(q[0]-u[0],q[1]-u[1])<8)return;
        for(const c of e.getCoalescedEvents?.()||[]){
          const art=e.target.getBoundingClientRect?.();if(!art?.width)break;
          const x=(c.clientX-art.left)/art.width,y=(c.clientY-art.top)/art.height,qq=punto({x,y}),uu=vivo.pts[vivo.pts.length-1];
          if(Math.hypot(qq[0]-uu[0],qq[1]-uu[1])>=8)vivo.pts.push(qq);
        }
        const w=vivo.pts[vivo.pts.length-1];if(Math.hypot(q[0]-w[0],q[1]-w[1])>=8)vivo.pts.push(q);
        s.api.repinta();
      },
      arriba(p){
        s.dedos.delete(p.id);
        if(s.pellizco){if(!s.dedos.size)s.pellizco=null;return;}
        suelta(s);
      },
      cancela(p){if(p)s.dedos.delete(p.id);else s.dedos.clear();if(s.pellizco){if(!s.dedos.size)s.pellizco=null;return;}vivo=null;s.api.repinta();},
    };
  }
  // ── LA FILA (una sola, abajo del lienzo): ✓ LISTO · BORRAR/DEVOLVER · TAMAÑO · ↶ · IMÁN ─────────────────────────
  let host=null;
  function tecla(texto,desc,fn,pulsada=null,dato=''){
    const b=document.createElement('button');b.type='button';b.textContent=texto;b.title=desc;b.setAttribute('aria-label',desc);b.onclick=fn;if(dato)b.dataset.k=dato;
    if(pulsada!=null)b.setAttribute('aria-pressed',String(!!pulsada));return b;
  }
  function fila(s){host=document.createElement('div');host.className='menu detras-fila';host.setAttribute('aria-label','Mandos de DETRÁS');pinta(s);return host;}
  function pinta(s){
    if(!host||sesion!==s)return;
    const o=capaDe(s),n=o?.detras?.trazos?.length||0,iman=o?.detras?.iman!==false;
    const tam=document.createElement('label');tam.className='opacidad deslizador detras-tam';
    const r=document.createElement('input');r.type='range';r.min='15';r.max='200';r.step='1';r.value=String(s.r);r.setAttribute('aria-label','Tamaño del pincel');
    const v=document.createElement('b');v.textContent='TAMAÑO';r.oninput=()=>{s.r=+r.value;};tam.append(r,v);
    host.replaceChildren(
      tecla('✓ LISTO','Listo: de vuelta a la capa',()=>{Riel.sueltaHerramienta();drawRail();editorDirty=true;},null,'detras-listo'),
      // (una sola tecla: dice lo que hace el dedo ahora y un toque lo cambia)
      tecla(s.b?'BORRAR':'DEVOLVER',s.b?'Pintar: la foto pasa por delante (tocar: devolver)':'Despintar: la capa vuelve (tocar: borrar)',()=>{s.b=s.b?0:1;pinta(s);},null,'detras-modo'),
      tam,
      Object.assign(tecla('↶','Deshacer el último trazo',()=>{const c=capaDe(s);if(!c?.detras?.trazos?.length)return;s.api.cambia(()=>{const t=c.detras.trazos.slice(0,-1);if(t.length)c.detras={...c.detras,trazos:t};else delete c.detras;});pinta(s);},null,'detras-deshacer'),{disabled:!n}),
      tecla('IMÁN','La orilla se ciñe a la foto',()=>{const c=capaDe(s);if(!c)return;s.api.cambia(()=>{const det=c.detras||{trazos:[]};if(det.iman===false){const {iman,...resto}=det;c.detras=resto;}else c.detras={...det,iman:false};if(!c.detras.trazos.length&&c.detras.iman!==false)delete c.detras;});pinta(s);},iman,'detras-iman'));
  }
  return {def,alTecla,alSalir,mascara,empaca,desempaca,guiado,medida,activa:()=>!!sesion,zoom:()=>sesion?{...sesion.zoom}:null};
})();
