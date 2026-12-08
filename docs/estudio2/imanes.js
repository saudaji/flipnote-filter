'use strict';
// IMANES: mientras se arrastra, escala o gira una capa, su centro se pega al centro de la pieza, a los márgenes y a los
// centros y bordes de las otras capas; el giro, a 0, 45, 90°… Las guías solo existen mientras dura el gesto (las
// dibuja gestos.js). Todo en px del lienzo; `umbral` es la distancia de pegue en px del lienzo.
const Imanes=(()=>{
  // cx, cy: el centro que pide el dedo; rx, ry: medio ancho y medio alto de la capa (ya girada).
  function centro(d,w,h,quien,cx,cy,rx,ry,umbral){
    const otras=d.objects.filter(o=>o.id!==quien&&!o.oculta&&(o.tipo||o.role==='graphic'||o.text)).map(o=>Lienzo.caja(o,d,w,h))
      .filter(b=>b.rx<w*.48||b.ry<h*.48);   // (una capa que llena la pieza no da bordes útiles)
    const guias=[],firma=[];let x=cx,y=cy;
    for(const [eje,dim,r,c] of [['x',w,rx,cx],['y',h,ry,cy]]){
      const margen=Math.min(w,h)*.055,cand=[];
      const linea=v=>eje==='x'?[v,0,v,h]:[0,v,w,v];
      const pon=(destino,borde,tipo)=>cand.push({mueve:destino-c-borde,tipo,linea:linea(destino)});
      pon(dim/2,0,'centro');pon(margen,-r,'margen');pon(dim-margen,r,'margen');
      for(const b of otras){
        const bc=b[eje],br=eje==='x'?b.rx:b.ry;
        pon(bc,0,'eje');pon(bc-br,-r,'canto');pon(bc+br,r,'canto');pon(bc-br,r,'canto');pon(bc+br,-r,'canto');
      }
      const mejor=cand.filter(a=>Math.abs(a.mueve)<=umbral).sort((a,b)=>Math.abs(a.mueve)-Math.abs(b.mueve))[0];
      if(mejor){if(eje==='x')x+=mejor.mueve;else y+=mejor.mueve;guias.push(mejor.linea);firma.push(eje+mejor.tipo);}
    }
    return {x,y,guias,firma:firma.join('-')};
  }
  // El giro se pega a cada 45° si queda a menos de 4°.
  function giro(a){
    const paso=Math.PI/4,k=Math.round(a/paso),cerca=Math.abs(a-k*paso)<4*Math.PI/180;
    return {a:cerca?k*paso:a,pegado:cerca};
  }
  return {centro,giro};
})();
