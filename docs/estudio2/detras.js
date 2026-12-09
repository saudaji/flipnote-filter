'use strict';
// DETRÁS: el truco de portada de revista. Con el dedo se pinta por dónde la foto pasa por delante de una capa: la capa
// se borra ahí y parece ir detrás del sujeto. La máscara vive en la PIEZA, no en la capa: si después se mueve, gira o
// cambia la capa, lo tapado se queda sobre el sujeto, como profundidad de verdad. Es dato plano en la capa:
//   capa.detras = { trazos: [{ r, b, p, i }], iman }
//     r  el radio del pincel en u (1/1000 del lado corto de la pieza), con decimales: el pincel se mide en la pantalla,
//        así que acercado cubre menos pieza y se afina
//     b  1 tapa (BORRAR), 0 devuelve (DEVOLVER)
//     p  los puntos, en diezmilésimas del ancho y del alto de la pieza, empacados (diferencias en varint, base64)
//     i  1: el trazo se pintó con IMÁN (su orilla se ciñe a la imagen de abajo); 0: literal, tal cual se pintó.
//        Sin campo (piezas de antes): lo que diga `iman` de la capa (false: literal; sin campo: con imán).
//     iman  solo en piezas de antes (la tecla IMÁN ya no lo escribe: dice cómo pinta el dedo de ahí en adelante)
// Los trazos se aplican en su orden (borrar, devolver, borrar…). Donde pasó el dedo, la capa se va al 100 %: el IMÁN
// solo decide la orilla y, donde abajo no hay una orilla clara, el trazo vale tal cual (ver conIman). Sin modelos ni
// librerías.
// Un trazo literal se dibuja al tamaño que se pide (la vista o la salida), con la orilla apenas suave (un quinto del
// radio, como antes). El del IMÁN se ciñe a 720 puntos de ancho como mucho y se escala. Lo hecho se guarda: por tamaño,
// la máscara con sus trazos (uno nuevo se pinta encima de la guardada) y, por trazo, lo que dio el imán. Al cargar solo
// registra Lienzo.mascara: en la app (identidad-capa.js) no hay página.
const Detras=(()=>{
  const D=Dibujo,ANCHO=720,R0=60;
  const NUCLEO=.5;       // (la mitad del radio alrededor de donde pasó el dedo: ahí la capa se va al 100 % siempre)
  const ZOOM_MAX=16;     // (acercado a 16× un punto de la pieza de 1080 se ve de ~6 px en el teléfono)
  const ZOOM_IMAN=2.5;   // (más acercado que esto, los trazos nuevos son literales aunque IMÁN esté prendida)
  const PUNTA=64;        // (px de pantalla: con PUNTA el pincel va esto arriba del dedo)
  const TAM_MIN=2,TAM_MAX=80;   // (el radio del pincel en px de pantalla)
  const CONF=[.05,.25];  // (IMÁN, R² de las ventanas: debajo de .05 no hay orilla y vale el trazo; arriba de .25 la orilla manda)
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
  // Un trazo duro (la orilla es la del dibujo) sobre un lienzo de w × h (px por u: uw). b 0 (DEVOLVER) quita; b 1 pone.
  // k: fracción del radio.
  function traza(x,t,pts,w,h,uw,k=1){
    if(!pts.length)return;
    x.globalCompositeOperation=t.b?'source-over':'destination-out';
    x.strokeStyle=x.fillStyle='#000';x.lineCap=x.lineJoin='round';x.lineWidth=Math.max(1,2*t.r*uw*k);
    if(pts.length===1){x.beginPath();x.arc(pts[0][0]*w/1e4,pts[0][1]*h/1e4,Math.max(.5,t.r*uw*k),0,2*Math.PI);x.fill();return;}
    x.beginPath();x.moveTo(pts[0][0]*w/1e4,pts[0][1]*h/1e4);for(let i=1;i<pts.length;i++)x.lineTo(pts[i][0]*w/1e4,pts[i][1]*h/1e4);x.stroke();
  }
  // La caja (px del lienzo) que toca un trazo, con un margen.
  function cajaDe(pts,w,h,margen){
    let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
    for(const [a,b] of pts){const X=a*w/1e4,Y=b*h/1e4;x0=Math.min(x0,X-margen);y0=Math.min(y0,Y-margen);x1=Math.max(x1,X+margen);y1=Math.max(y1,Y+margen);}
    if(x0===Infinity)return null;
    const c=[Math.max(0,Math.floor(x0)),Math.max(0,Math.floor(y0)),Math.min(w,Math.ceil(x1)),Math.min(h,Math.ceil(y1))];
    return c[2]>c[0]&&c[3]>c[1]?c:null;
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
  // conf (opcional): cuánto de la máscara burda explica el color de abajo en las ventanas de cada punto (R², de 0 a 1):
  // alto junto a una orilla que el trazo cruza; bajo sobre una textura, un grano o un color parejo (ahí no hay orilla).
  // s (opcional): la versión rápida (He y Sun, 2015): las mezclas se calculan con todo reducido s veces y se estiran;
  // la orilla sale del color a tamaño entero, así que se queda fina, y cuesta ~s² veces menos.
  function guiado(I,p,w,h,r,eps,conf=null,s=1){
    const N=w*h,q=new Float32Array(N);
    if(s<=1){const [Ar,Ag,Ab,Bq]=mezclas(I,p,w,h,r,eps,conf);for(let i=0;i<N;i++)q[i]=Ar[i]*I[3*i]+Ag[i]*I[3*i+1]+Ab[i]*I[3*i+2]+Bq[i];return q;}
    const w2=Math.ceil(w/s),h2=Math.ceil(h/s),N2=w2*h2,I2=new Float32Array(3*N2),p2=new Float32Array(N2),n2=new Float32Array(N2);
    for(let y=0;y<h;y++){const o=Math.floor(y/s)*w2;for(let x=0;x<w;x++){const j=o+Math.floor(x/s),i=y*w+x;I2[3*j]+=I[3*i];I2[3*j+1]+=I[3*i+1];I2[3*j+2]+=I[3*i+2];p2[j]+=p[i];n2[j]++;}}
    for(let j=0;j<N2;j++){const k=1/n2[j];I2[3*j]*=k;I2[3*j+1]*=k;I2[3*j+2]*=k;p2[j]*=k;}
    const c2=conf?new Float32Array(N2):null,[Ar,Ag,Ab,Bq]=mezclas(I2,p2,w2,h2,Math.max(1,Math.round(r/s)),eps,c2);
    for(let y=0;y<h;y++){
      const v=Math.min(h2-1,Math.max(0,(y+.5)/s-.5)),y0=Math.floor(v),y1=Math.min(h2-1,y0+1),fy=v-y0;
      for(let x=0;x<w;x++){
        const u=Math.min(w2-1,Math.max(0,(x+.5)/s-.5)),x0=Math.floor(u),x1=Math.min(w2-1,x0+1),fx=u-x0;
        const a=y0*w2+x0,b=y0*w2+x1,c=y1*w2+x0,d=y1*w2+x1,ka=(1-fx)*(1-fy),kb=fx*(1-fy),kc=(1-fx)*fy,kd=fx*fy,i=y*w+x;
        q[i]=(Ar[a]*ka+Ar[b]*kb+Ar[c]*kc+Ar[d]*kd)*I[3*i]+(Ag[a]*ka+Ag[b]*kb+Ag[c]*kc+Ag[d]*kd)*I[3*i+1]+(Ab[a]*ka+Ab[b]*kb+Ab[c]*kc+Ab[d]*kd)*I[3*i+2]+Bq[a]*ka+Bq[b]*kb+Bq[c]*kc+Bq[d]*kd;
        if(conf)conf[i]=c2[a]*ka+c2[b]*kb+c2[c]*kc+c2[d]*kd;
      }
    }
    return q;
  }
  // Las mezclas del filtro guiado (por punto, promediadas en su ventana): q = Ar·R + Ag·G + Ab·B + Bq.
  function mezclas(I,p,w,h,r,eps,conf){
    const N=w*h,F=()=>new Float32Array(N),tmp=F(),m=k=>promedio(k,w,h,r,F(),tmp);
    const Ir=F(),Ig=F(),Ib=F();for(let i=0;i<N;i++){Ir[i]=I[3*i];Ig[i]=I[3*i+1];Ib[i]=I[3*i+2];}
    const mr=m(Ir),mg=m(Ig),mb=m(Ib),mp=m(p);
    const pr=F(),pg=F(),pb=F(),rr=F(),rg=F(),rb=F(),gg=F(),gb=F(),bb=F(),pp=conf?F():null;
    for(let i=0;i<N;i++){const a=Ir[i],b=Ig[i],c=Ib[i],q=p[i];pr[i]=a*q;pg[i]=b*q;pb[i]=c*q;rr[i]=a*a;rg[i]=a*b;rb[i]=a*c;gg[i]=b*b;gb[i]=b*c;bb[i]=c*c;if(pp)pp[i]=q*q;}
    const Mpr=m(pr),Mpg=m(pg),Mpb=m(pb),Mrr=m(rr),Mrg=m(rg),Mrb=m(rb),Mgg=m(gg),Mgb=m(gb),Mbb=m(bb),Mpp=pp?m(pp):null;
    const ar=pr,ag=pg,ab=pb,bq=rr,R2=pp;   // (se reusan)
    for(let i=0;i<N;i++){
      const a1=mr[i],a2=mg[i],a3=mb[i],q=mp[i];
      const cr=Mpr[i]-a1*q,cg=Mpg[i]-a2*q,cb=Mpb[i]-a3*q;
      const s11=Mrr[i]-a1*a1+eps,s12=Mrg[i]-a1*a2,s13=Mrb[i]-a1*a3,s22=Mgg[i]-a2*a2+eps,s23=Mgb[i]-a2*a3,s33=Mbb[i]-a3*a3+eps;
      const i11=s22*s33-s23*s23,i12=s13*s23-s12*s33,i13=s12*s23-s13*s22,i22=s11*s33-s13*s13,i23=s13*s12-s11*s23,i33=s11*s22-s12*s12;
      const det=s11*i11+s12*i12+s13*i13||1e-9;
      const x=(i11*cr+i12*cg+i13*cb)/det,y=(i12*cr+i22*cg+i23*cb)/det,z=(i13*cr+i23*cg+i33*cb)/det;
      ar[i]=x;ag[i]=y;ab[i]=z;bq[i]=q-x*a1-y*a2-z*a3;
      if(R2){const vp=Mpp[i]-q*q;R2[i]=vp>1e-4?Math.min(1,Math.max(0,(x*cr+y*cg+z*cb)/vp)):0;}
    }
    const Ar=m(ar),Ag=m(ag),Ab=m(ab),Bq=m(bq);
    if(conf)promedio(R2,w,h,r,conf,tmp);
    return [Ar,Ag,Ab,Bq];
  }
  const liso=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
  // La mesa: un lienzo de trabajo que se reusa (se lee seguido).
  let mesa=null;
  function borrador(w,h){
    if(!mesa){mesa=document.createElement('canvas');mesa.__capa='detras:mesa';}
    if(mesa.width<w||mesa.height<h){mesa.width=Math.max(mesa.width,w);mesa.height=Math.max(mesa.height,h);}
    const x=mesa.getContext('2d',{willReadFrequently:true});
    x.setTransform(1,0,0,1,0,0);x.globalAlpha=1;x.globalCompositeOperation='source-over';x.clearRect(0,0,w,h);return x;
  }
  // Un trazo duro en su caja: el alfa, de 0 a 1.
  function enCaja(t,pts,w,h,uw,box,k=1){
    const [X0,Y0,X1,Y1]=box,bw=X1-X0,bh=Y1-Y0,x=borrador(bw,bh);
    x.setTransform(1,0,0,1,-X0,-Y0);traza(x,{r:t.r,b:1},pts,w,h,uw,k);x.setTransform(1,0,0,1,0,0);
    const d=x.getImageData(0,0,bw,bh).data,a=new Float32Array(bw*bh);for(let i=0;i<a.length;i++)a[i]=d[4*i+3]/255;
    return a;
  }
  // Dos pasadas de promedio de radio rb: una orilla en rampa de 4·rb; donde todo es 1 queda 1 (el núcleo, entero).
  function suave(a,bw,bh,rb){
    if(rb<1)return a;
    const N=bw*bh,tmp=new Float32Array(N);
    return promedio(promedio(a,bw,bh,rb,new Float32Array(N),tmp),bw,bh,rb,new Float32Array(N),tmp);
  }
  const aBytes=q=>{const a=new Uint8ClampedArray(q.length);for(let i=0;i<q.length;i++)a[i]=Math.round(255*q[i]);return a;};
  // Un alfa (bytes) de una caja a la máscara M, en (dx, dy, dw, dh): con b 1 se suma, con b 0 se quita.
  function aMascara(M,a,bw,bh,dx,dy,dw,dh,b){
    const x=borrador(bw,bh),im=x.createImageData(bw,bh),d=im.data;
    for(let i=0;i<a.length;i++)d[4*i+3]=a[i];
    x.putImageData(im,0,0);
    M.save();M.setTransform(1,0,0,1,0,0);M.globalAlpha=1;M.globalCompositeOperation=b?'source-over':'destination-out';
    M.imageSmoothingEnabled=true;M.imageSmoothingQuality='high';M.drawImage(mesa,0,0,bw,bh,dx,dy,dw,dh);M.restore();
  }
  // Un trazo LITERAL, al tamaño W × H de la máscara: duro y, si es grueso, con la orilla apenas suave.
  function literal(M,t,pts,W,H){
    const uw=Math.min(W,H)/1000,rp=t.r*uw,rb=Math.round(.1*rp);
    if(rb<1){M.save();M.setTransform(1,0,0,1,0,0);M.globalAlpha=1;traza(M,t,pts,W,H,uw);M.restore();return;}   // (fino: la orilla del dibujo)
    const box=cajaDe(pts,W,H,rp+2*rb+2);if(!box)return;
    const bw=box[2]-box[0],bh=box[3]-box[1];
    aMascara(M,aBytes(suave(enCaja(t,pts,W,H,uw,box),bw,bh,rb)),bw,bh,box[0],box[1],bw,bh,t.b);
  }
  // Un trazo con IMÁN, al tamaño de trabajo w × h (guia: los puntos RGBA de lo de abajo a ese tamaño). Dentro de un
  // margen alrededor del trazo, la orilla se decide con el color y la luz de abajo: el núcleo (donde pasó el dedo) es
  // lo que se tapa y lo de afuera del trazo, lo que queda. Donde el color de abajo no explica el trazo (no hay orilla:
  // textura, grano, un color parejo), vale el trazo literal. Y el núcleo va siempre al 100 %.
  function conIman(t,pts,w,h,guia){
    const uw=Math.min(w,h)/1000,rp=Math.max(.5,t.r*uw),margen=Math.round(Math.min(40,Math.max(4,.9*rp)));
    const box=cajaDe(pts,w,h,rp+2*margen+2);if(!box)return null;
    const [X0,Y0,X1,Y1]=box,bw=X1-X0,bh=Y1-Y0;if(bw<2||bh<2)return null;
    const N=bw*bh,p=enCaja(t,pts,w,h,uw,box),nuc=enCaja(t,pts,w,h,uw,box,NUCLEO),tmp=new Float32Array(N);
    const tal=suave(p,bw,bh,Math.round(.1*rp));   // (el trazo tal cual, como uno literal)
    const pr=new Float32Array(N);for(let i=0;i<N;i++)pr[i]=nuc[i]>.5?1:p[i]>.02?.5:0;
    const I=new Float32Array(3*N);
    for(let y=0;y<bh;y++)for(let x=0;x<bw;x++){const i=y*bw+x,j=4*((Y0+y)*w+X0+x);I[3*i]=guia[j]/255;I[3*i+1]=guia[j+1]/255;I[3*i+2]=guia[j+2]/255;}
    const conf=new Float32Array(N),f=guiado(I,pr,bw,bh,margen,.001,conf,Math.min(4,Math.max(1,Math.round(margen/10)))),banda=promedio(p,bw,bh,Math.max(2,Math.round(margen*.3)),new Float32Array(N),tmp);
    let q=new Float32Array(N);
    for(let i=0;i<N;i++){if(banda[i]<=.002)continue;const c=liso(CONF[0],CONF[1],conf[i]);q[i]=c*liso(.4,.6,f[i])+(1-c)*tal[i];}
    q=promedio(q,bw,bh,1,new Float32Array(N),tmp);   // (un pelo de suavidad: la orilla no queda de sierra)
    for(let i=0;i<N;i++)if(nuc[i]>q[i])q[i]=nuc[i];   // (donde pasó el dedo, al 100 %)
    return {X0,Y0,bw,bh,a:aBytes(q)};
  }
  // Lo de abajo de la capa (la guía del imán), al tamaño de trabajo.
  function guia(o,d,foto,w,h){
    const i=d.objects.indexOf(o),g=document.createElement('canvas');g.width=w;g.height=h;g.__capa='detras:guia';
    D.draw(g,d,foto,0,null,null,{hasta:Math.max(0,i),acabado:false});
    return g;
  }
  // Lo guardado: la guía por lo de abajo y tamaño, lo del imán por trazo, la máscara por capa y tamaño.
  function firma(s){let h=2166136261>>>0;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619)>>>0;return h.toString(36)+'.'+s.length;}
  const conImanEs=(t,det)=>t.i!=null?!!t.i:det.iman!==false;
  const firmas=new WeakMap();
  function claveTrazo(t,det){let k=firmas.get(t);if(!k){k=t.r+'|'+t.b+'|'+firma(String(t.p||''));firmas.set(t,k);}return (conImanEs(t,det)?'i':'l')+k;}
  function claveAbajo(o,d,foto){
    const i=d.objects.indexOf(o);
    return firma(JSON.stringify([d.format,d.fondo||null,d.objects.slice(0,Math.max(0,i)),d.style,d.paleta||null,foto?(foto.__fotoId||foto.src?.length||1):0]));
  }
  const guias=new Map(),imanes=new Map(),hechas=new Map();let bytesIman=0;
  const tope=(m,n)=>{while(m.size>n)m.delete(m.keys().next().value);};
  function guiaDe(o,d,foto,w,h,ab){
    const k=ab+'|'+w+'x'+h;let g=guias.get(k);
    if(!g){const c=guia(o,d,foto,w,h);g=c.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data;c.width=c.height=0;guias.set(k,g);tope(guias,3);}
    return g;
  }
  // Los trazos desde `desde` sobre la máscara M (W × H), en su orden.
  function aplica(M,o,det,d,foto,W,H,ab,desde){
    const s=Math.min(1,ANCHO/W),w=Math.max(1,Math.round(W*s)),h=Math.max(1,Math.round(H*s));
    for(let n=desde;n<det.trazos.length;n++){
      const t=det.trazos[n],pts=desempaca(t.p);if(!pts.length)continue;
      if(!conImanEs(t,det)){literal(M,t,pts,W,H);continue;}
      const k=ab+'|'+w+'x'+h+'|'+claveTrazo(t,det);let r=imanes.get(k);
      if(r===undefined){
        const t0=performance.now(),g=guiaDe(o,d,foto,w,h,ab),t1=performance.now();r=conIman(t,pts,w,h,g);medida.guia+=t1-t0;medida.iman+=performance.now()-t1;
        imanes.set(k,r);bytesIman+=r?r.a.length:0;
        while(bytesIman>40e6&&imanes.size>1){const [k0,r0]=imanes.entries().next().value;imanes.delete(k0);bytesIman-=r0?r0.a.length:0;}   // (tope: ~40 MB)
      }
      if(r)aMascara(M,r.a,r.bw,r.bh,r.X0*W/w,r.Y0*H/h,r.bw*W/w,r.bh*H/h,t.b);
    }
  }
  let vivo=null;   // el trazo que se está pintando: { id, t: { r, b, i }, pts }
  const igualHasta=(a,b,n)=>{for(let i=0;i<n;i++)if(a[i]!==b[i])return false;return true;};
  function mascara(o,d,W,H,foto){
    const det=o.detras&&Array.isArray(o.detras.trazos)?o.detras:{trazos:[]},enVivo=!!(vivo&&vivo.id===o.id&&vivo.pts.length);
    if(!det.trazos.length&&!enVivo)return null;
    const id=o.id+'|'+W+'x'+H,ks=det.trazos.map(t=>claveTrazo(t,det)),ab=ks.some(k=>k[0]==='i')?claveAbajo(o,d,foto):'';
    let e=hechas.get(id);
    if(!e||e.ab!==ab||e.ks.length!==ks.length||!igualHasta(e.ks,ks,ks.length)){
      const t0=performance.now();let desde=0;medida.guia=medida.iman=0;
      if(e&&e.ab===ab&&e.ks.length<ks.length&&igualHasta(e.ks,ks,e.ks.length))desde=e.ks.length;   // (uno nuevo: encima de lo guardado)
      else{
        if(!e){e={lienzo:document.createElement('canvas')};e.lienzo.__capa='detras:mascara';}
        if(e.lienzo.width!==W||e.lienzo.height!==H){e.lienzo.width=W;e.lienzo.height=H;}else e.lienzo.getContext('2d').clearRect(0,0,W,H);
      }
      aplica(e.lienzo.getContext('2d'),o,det,d,foto,W,H,ab,desde);
      e.ab=ab;hechas.delete(id);hechas.set(id,e);tope(hechas,24);
      medida.ms=performance.now()-t0;medida.n++;medida.trazos=ks.length-desde;
      medida.ultimas.push({tam:W+'x'+H,ms:+medida.ms.toFixed(1),trazos:medida.trazos,guia:+medida.guia.toFixed(1),iman:+medida.iman.toFixed(1)});if(medida.ultimas.length>8)medida.ultimas.shift();
    }
    e.ks=ks;
    if(!enVivo)return e.lienzo;
    // (con el trazo vivo encima, duro: al soltarlo se suaviza o se ciñe)
    const v=hoja(W,H),x=v.getContext('2d');x.globalCompositeOperation='copy';x.drawImage(e.lienzo,0,0);
    traza(x,vivo.t,vivo.pts,W,H,Math.min(W,H)/1000);x.globalCompositeOperation='source-over';
    return v;
  }
  let viva=null;
  function hoja(W,H){if(!viva)viva=document.createElement('canvas');if(viva.width!==W||viva.height!==H){viva.width=W;viva.height=H;}return viva;}
  // (lo que costó la última máscara hecha: ms en total, trazos aplicados, ms de la guía y del imán; y las últimas ocho)
  const medida={ms:0,n:0,trazos:0,guia:0,iman:0,ultimas:[]};
  Lienzo.mascara=mascara;

  // ── LA HERRAMIENTA (solo en el editor) ────────────────────────────────────────────────────────────────────────
  // Un dedo siempre pinta y nunca mueve la vista; dos dedos acercan (hasta 16×) y corren, y la vista se queda donde se
  // deja; un doble toque con dos dedos regresa a la pieza entera. Con ratón: la rueda acerca en el cursor; arrastrar
  // con la barra espaciadora o con el botón de en medio corre. ✓ LISTO regresa la vista.
  let sesion=null;
  const pref={tam:null,punta:false,iman:true};   // (lo que se queda entre una vez y otra, mientras la app esté abierta)
  const def={nombre:'DETRÁS',alTecla,alSalir};
  const $art=()=>document.getElementById('art'),$stage=()=>document.getElementById('stage');
  const lado=()=>{const r=$art()?.getBoundingClientRect();return r?Math.max(1,Math.min(r.width,r.height)):1;};   // (px de pantalla, ya acercado)
  // Abre DETRÁS sobre la capa elegida (texto o cualquier capa libre).
  function alTecla(api){
    const capa=api.elegida();if(!capa||!capa.tipo||capa.oculta)return;
    const r0=capa.detras?.trazos?.at(-1)?.r||R0;
    sesion={api,id:capa.id,b:1,zoom:{s:1,tx:0,ty:0},dedos:new Map(),pellizco:null,corre:null,espacio:false,toque2:0,ver:false,fino:false,
      tam:pref.tam??Math.min(TAM_MAX,Math.max(TAM_MIN,r0*lado()/1000)),punta:pref.punta,iman:capa.detras?.iman===false?false:pref.iman};
    Lienzo.fantasma=capa.id;Lienzo.ver=null;
    const art=$art();if(art)art.style.cursor='crosshair';
    addEventListener('keydown',teclado);addEventListener('keyup',teclado);addEventListener('blur',sueltaEspacio);
    api.tomaGestos(gestos(sesion));api.panel(fila(sesion));api.repinta();
  }
  function alSalir(){
    if(!sesion)return;
    const s=sesion;vivo=null;Lienzo.fantasma=null;Lienzo.ver=null;acerca(s,1,0,0);afina(s);sesion=null;
    removeEventListener('keydown',teclado);removeEventListener('keyup',teclado);removeEventListener('blur',sueltaEspacio);
    aroEl?.remove();const art=$art();if(art)art.style.cursor='';
    try{Lienzo.api?.repinta?.();}catch(_){}
  }
  const capaDe=s=>s&&s.api.capa(s.id);
  function suelta(s){
    if(!vivo)return;
    const v=vivo;vivo=null;const o=capaDe(s);
    if(!o||!v.pts.length){s.api.repinta();return;}
    s.api.paso();
    const t={r:v.t.r,b:v.t.b,i:v.t.i,p:empaca(v.pts)},det=o.detras&&Array.isArray(o.detras.trazos)?o.detras:{trazos:[]};
    o.detras={...det,trazos:[...det.trazos,t]};
    s.api.repinta();s.api.guarda();pinta(s);afina(s);
  }
  // ── LA VISTA: acercar y correr (solo la vista: transform sobre #art; la pieza no cambia) ─────────────────────────
  // El centro del escenario cae siempre dentro de la pieza: se puede llegar a cualquier esquina, nunca perderla.
  function acerca(s,k,tx,ty){
    const art=$art();if(!art)return;
    k=Math.min(ZOOM_MAX,Math.max(1,k));
    if(k<=1.001){k=1;tx=0;ty=0;}
    else{
      const st=$stage()?.getBoundingClientRect(),r=art.getBoundingClientRect(),z=s.zoom;
      if(st&&r.width){
        const L={x:r.left-z.tx,y:r.top-z.ty,w:r.width/z.s,h:r.height/z.s},cx=st.left+st.width/2,cy=st.top+st.height/2;
        tx=Math.min(cx-L.x,Math.max(cx-L.x-L.w*k,tx));ty=Math.min(cy-L.y,Math.max(cy-L.y-L.h*k,ty));
      }
    }
    s.zoom={s:k,tx,ty};art.style.transformOrigin='0 0';art.style.transform=k===1?'':'translate('+tx+'px,'+ty+'px) scale('+k+')';
    host?.querySelector('[data-k=detras-iman]')?.classList.toggle('en-pausa',k>ZOOM_IMAN);
  }
  // Acercada, la vista se dibuja más fina (hasta la de la salida: 1080 de ancho, o lo que se ve si es menos; tope de
  // 2,2 millones de puntos). A la pieza entera, vuelve a la de siempre.
  function afina(s){
    const art=$art();if(!art||!s)return;
    if(sesion===s&&s.zoom.s>=1.5){
      const d=s.api.doc(),asp=D.formats[d.format][2],r=art.getBoundingClientRect();
      let W=Math.min(d.format===3?1920:1080,Math.round(r.width*(devicePixelRatio||1))),H=Math.round(W/asp);
      if(W*H>2.2e6){W=Math.round(W*Math.sqrt(2.2e6/(W*H)));H=Math.round(W/asp);}
      if(W>art.width){s.fino=true;art.width=W;art.height=H;s.api.repinta();}
    }else if(s.fino){s.fino=false;if(typeof resizeArt==='function')resizeArt();s.api.repinta();}
  }
  // ── EL ARO: dónde va a caer el pincel (solo mientras se toca, o bajo el cursor del ratón) ──────────────────────────
  let aroEl=null;
  function aro(s,cx,cy){
    const st=$stage();if(!st)return;
    if(!aroEl){aroEl=document.createElement('div');aroEl.className='detras-aro';aroEl.setAttribute('aria-hidden','true');}
    if(aroEl.parentNode!==st)st.append(aroEl);
    if(cx==null){aroEl.hidden=true;return;}
    const r=st.getBoundingClientRect(),R=Math.max(3,s.tam);
    aroEl.style.width=aroEl.style.height=2*R+'px';aroEl.style.transform='translate('+(cx-r.left-R)+'px,'+(cy-r.top-R)+'px)';aroEl.hidden=false;
  }
  // El punto del pincel en px de pantalla (con PUNTA, arriba del dedo) y en diezmilésimas de la pieza.
  const sube=(s,e)=>s.punta&&e.pointerType!=='mouse'?PUNTA:0;
  function enPieza(cx,cy){
    const r=$art().getBoundingClientRect(),c=v=>Math.round(Math.min(1.2,Math.max(-.2,v))*1e4);
    return [c((cx-r.left)/Math.max(1,r.width)),c((cy-r.top)/Math.max(1,r.height))];
  }
  const radio=s=>Math.max(.05,Math.round(s.tam*1000/lado()*100)/100);   // (u de la pieza: el tamaño en pantalla entre lo acercado)
  const imanAhora=s=>s.iman&&s.zoom.s<=ZOOM_IMAN;
  function teclado(e){
    const s=sesion;if(!s||e.code!=='Space'||e.target?.matches?.('input,textarea'))return;
    e.preventDefault();s.espacio=e.type==='keydown';const art=$art();if(art)art.style.cursor=s.espacio?'grab':'crosshair';
  }
  function sueltaEspacio(){if(sesion){sesion.espacio=false;const art=$art();if(art)art.style.cursor='crosshair';}}
  function gestos(s){
    return {
      dosDedos:true,botonMedio:true,
      abajo(p,e){
        if(e.pointerType==='mouse'&&(e.button===1||s.espacio)){s.corre={x:e.clientX,y:e.clientY,z0:{...s.zoom}};aro(s,null);return;}
        s.dedos.set(p.id,{x:e.clientX,y:e.clientY,x0:e.clientX,y0:e.clientY});
        if(s.dedos.size>=2){   // (el segundo dedo: el trazo que empezaba se deja y los dos acercan)
          vivo=null;aro(s,null);const [a,b]=[...s.dedos.values()],r=$art().getBoundingClientRect();
          for(const v of s.dedos.values()){v.x0=v.x;v.y0=v.y;}
          s.pellizco={d0:Math.max(8,Math.hypot(a.x-b.x,a.y-b.y)),m0:{x:(a.x+b.x)/2,y:(a.y+b.y)/2},z0:{...s.zoom},o:{x:r.left-s.zoom.tx,y:r.top-s.zoom.ty},t0:performance.now(),mov:0};
          s.api.repinta();return;
        }
        if(s.pellizco)return;
        const o=capaDe(s);if(!o)return;
        const cy=e.clientY-sube(s,e);
        vivo={id:o.id,t:{r:radio(s),b:s.b,i:imanAhora(s)?1:0},pts:[enPieza(e.clientX,cy)]};aro(s,e.clientX,cy);s.api.repinta();
      },
      mueve(p,e){
        if(s.corre){acerca(s,s.zoom.s,s.corre.z0.tx+e.clientX-s.corre.x,s.corre.z0.ty+e.clientY-s.corre.y);return;}
        if(s.dedos.has(p.id)){const v=s.dedos.get(p.id);v.x=e.clientX;v.y=e.clientY;}
        if(s.pellizco){
          if(s.dedos.size<2)return;
          const [a,b]=[...s.dedos.values()],P=s.pellizco,m={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
          for(const v of s.dedos.values())P.mov=Math.max(P.mov,Math.hypot(v.x-v.x0,v.y-v.y0));
          const k=Math.min(ZOOM_MAX,Math.max(1,P.z0.s*Math.hypot(a.x-b.x,a.y-b.y)/P.d0));
          const lx=(P.m0.x-P.o.x-P.z0.tx)/P.z0.s,ly=(P.m0.y-P.o.y-P.z0.ty)/P.z0.s;
          acerca(s,k,m.x-P.o.x-lx*k,m.y-P.o.y-ly*k);
          return;
        }
        if(!vivo){if(e.pointerType==='mouse')aro(s,e.clientX,e.clientY);return;}
        // (un punto nuevo cada ~1 px de pantalla: acercado, el trazo guarda el detalle fino)
        const r=$art().getBoundingClientRect(),umbral=Math.min(8,Math.max(1,1.2e4/Math.max(1,r.width))),dy=sube(s,e);
        const pon=(cx,cy)=>{const q=enPieza(cx,cy-dy),u=vivo.pts[vivo.pts.length-1];if(Math.hypot(q[0]-u[0],q[1]-u[1])>=umbral)vivo.pts.push(q);};
        for(const c of e.getCoalescedEvents?.()||[])pon(c.clientX,c.clientY);
        pon(e.clientX,e.clientY);aro(s,e.clientX,e.clientY-dy);
        s.api.repinta();
      },
      arriba(p,e){
        if(s.corre){s.corre=null;afina(s);return;}
        s.dedos.delete(p.id);
        if(s.pellizco){
          if(s.dedos.size)return;
          const P=s.pellizco;s.pellizco=null;
          // (un toque con dos dedos no acerca; dos seguidos regresan a la pieza entera)
          if(performance.now()-P.t0<350&&P.mov<14){
            acerca(s,P.z0.s,P.z0.tx,P.z0.ty);
            const ahora=performance.now();if(ahora-s.toque2<450){s.toque2=0;acerca(s,1,0,0);}else s.toque2=ahora;
          }
          afina(s);return;
        }
        if(e?.pointerType!=='mouse')aro(s,null);
        suelta(s);
      },
      cancela(p){
        s.corre=null;if(p)s.dedos.delete(p.id);else s.dedos.clear();
        if(s.pellizco){if(!s.dedos.size){s.pellizco=null;afina(s);}return;}
        vivo=null;aro(s,null);s.api.repinta();
      },
      // (ratón) la rueda acerca en el punto del cursor (con Ctrl, el pellizco del panel táctil); sin botón, el aro sigue
      rueda(e){
        const z=s.zoom,f=e.ctrlKey?Math.exp(-e.deltaY*.01):e.deltaY<0?1.2:e.deltaY>0?1/1.2:1;if(f===1)return;
        const r=$art().getBoundingClientRect(),o={x:r.left-z.tx,y:r.top-z.ty},k=Math.min(ZOOM_MAX,Math.max(1,z.s*f));
        const lx=(e.clientX-o.x-z.tx)/z.s,ly=(e.clientY-o.y-z.ty)/z.s;
        acerca(s,k,e.clientX-o.x-lx*k,e.clientY-o.y-ly*k);
        clearTimeout(s.tRueda);s.tRueda=setTimeout(()=>afina(s),220);
      },
      flota(e){if(e.pointerType==='mouse'&&!s.espacio)aro(s,e.clientX,e.clientY);},
      fuera(){aro(s,null);},
    };
  }
  // ── LA FILA (una sola, abajo del lienzo): ✓ LISTO · BORRAR/DEVOLVER · TAMAÑO · ↶ · IMÁN · VER · PUNTA ─────────────
  let host=null;
  function tecla(texto,desc,fn,pulsada=null,dato=''){
    const b=document.createElement('button');b.type='button';b.textContent=texto;b.title=desc;b.setAttribute('aria-label',desc);b.onclick=fn;if(dato)b.dataset.k=dato;
    if(pulsada!=null)b.setAttribute('aria-pressed',String(!!pulsada));return b;
  }
  function fila(s){host=document.createElement('div');host.className='menu detras-fila';host.setAttribute('aria-label','Mandos de DETRÁS');if(typeof wheelScroll==='function')wheelScroll(host);pinta(s);return host;}
  // TAMAÑO: el radio en pantalla, de 2 a 80 px, más fino abajo (el deslizador va en escala de razón)
  const aValor=t=>String(Math.round(1000*Math.log(t/TAM_MIN)/Math.log(TAM_MAX/TAM_MIN)));
  const deValor=v=>Math.round(TAM_MIN*Math.pow(TAM_MAX/TAM_MIN,v/1000)*10)/10;
  function pinta(s){
    if(!host||sesion!==s)return;
    const o=capaDe(s),n=o?.detras?.trazos?.length||0;
    const tam=document.createElement('label');tam.className='opacidad deslizador detras-tam';
    const r=document.createElement('input');r.type='range';r.min='0';r.max='1000';r.step='1';r.value=aValor(s.tam);r.setAttribute('aria-label','Tamaño del pincel');
    const v=document.createElement('b');v.textContent='TAMAÑO';tam.append(r,v);
    // (mientras se desliza, el aro al centro de la pieza dice el tamaño; al soltar se va)
    const centro=()=>{const a=$art()?.getBoundingClientRect(),st=$stage()?.getBoundingClientRect();if(!a||!st)return;
      aro(s,(Math.max(a.left,st.left)+Math.min(a.right,st.right))/2,(Math.max(a.top,st.top)+Math.min(a.bottom,st.bottom))/2);};
    r.oninput=()=>{s.tam=pref.tam=deValor(+r.value);centro();};
    r.onchange=r.onpointerup=r.onblur=()=>aro(s,null);
    const iman=tecla('IMÁN','Imán: los trazos que siguen ciñen su orilla a la foto',()=>{s.iman=pref.iman=!s.iman;pinta(s);},s.iman,'detras-iman');
    if(s.zoom.s>ZOOM_IMAN)iman.classList.add('en-pausa');
    host.replaceChildren(
      tecla('✓','Listo: de vuelta a la capa',()=>{Riel.sueltaHerramienta();drawRail();editorDirty=true;},null,'detras-listo'),
      // (una sola tecla: dice lo que hace el dedo ahora y un toque lo cambia)
      tecla(s.b?'BORRAR':'DEVOLVER',s.b?'Pintar: la foto pasa por delante (tocar: devolver)':'Despintar: la capa vuelve (tocar: borrar)',()=>{s.b=s.b?0:1;pinta(s);},null,'detras-modo'),
      tam,
      Object.assign(tecla('↶','Deshacer el último trazo',()=>{const c=capaDe(s);if(!c?.detras?.trazos?.length)return;s.api.cambia(()=>{const t=c.detras.trazos.slice(0,-1);if(t.length)c.detras={...c.detras,trazos:t};else delete c.detras;});pinta(s);},null,'detras-deshacer'),{disabled:!n}),
      iman,
      tecla('VER','Ver lo tapado, teñido de rojo sobre la capa entera',()=>{s.ver=!s.ver;Lienzo.ver=s.ver?s.id:null;s.api.repinta();pinta(s);},s.ver,'detras-ver'),
      tecla('PUNTA','Punta: el pincel va arriba del dedo',()=>{s.punta=pref.punta=!s.punta;pinta(s);},s.punta,'detras-punta'));
  }
  return {def,alTecla,alSalir,mascara,empaca,desempaca,guiado,medida,activa:()=>!!sesion,zoom:()=>sesion?{...sesion.zoom}:null,
    estado:()=>sesion?{tam:sesion.tam,r:radio(sesion),iman:sesion.iman,imanAhora:imanAhora(sesion),ver:sesion.ver,punta:sesion.punta,fino:sesion.fino,dedos:sesion.dedos.size,pellizco:!!sesion.pellizco,vivo:!!vivo}:null,
    acerca:(k,tx,ty)=>{if(sesion){acerca(sesion,k,tx,ty);afina(sesion);}}};
})();
