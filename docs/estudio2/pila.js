'use strict';
// CAPAS: la pila de la pieza en una hoja, de la de encima a la de abajo y el FONDO al final (con los ADORNOS de la
// plantilla, si los trae, justo encima). Cada fila: su miniatura y su nombre; tocarla la elige, el ojo la oculta, el
// candado la fija, la asa (≡) la sube o la baja arrastrando y deslizarla a la izquierda la borra (con DESHACER).
const Pila=(()=>{
  const L='fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"';
  const svg=p=>'<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">'+p+'</svg>';
  const ICON={
    ojo:svg('<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" '+L+'/><circle cx="12" cy="12" r="3" '+L+'/>'),
    ojoNo:svg('<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM4 4l16 16" '+L+'/>'),
    candado:svg('<rect x="5" y="10" width="14" height="11" rx="3" '+L+'/><path d="M8 10V7a4 4 0 0 1 8 0v3" '+L+'/>'),
    abierto:svg('<rect x="5" y="10" width="14" height="11" rx="3" '+L+'/><path d="M8 10V7a4 4 0 0 1 7.5-2" '+L+'/>'),
    asa:svg('<path d="M5 8h14M5 12h14M5 16h14" '+L+'/>'),
  };
  const doc=()=>state.doc;
  function boton(html,desc,fn,pulsado){
    const b=document.createElement('button');b.type='button';b.className='pila-b';b.innerHTML=html;b.setAttribute('aria-label',desc);b.title=desc;
    if(pulsado!=null)b.setAttribute('aria-pressed',String(!!pulsado));
    b.onclick=e=>{e.stopPropagation();fn();};return b;
  }
  function pinta(host){
    const d=doc(),lista=document.createElement('div');lista.className='pila';lista.setAttribute('role','list');lista.setAttribute('aria-label','Capas');
    for(let i=d.objects.length-1;i>=0;i--)lista.append(fila(d.objects[i]));
    if(d.objects.some(o=>o.role))lista.append(filaFija('adornos','ADORNOS',d.adornos===false));
    lista.append(filaFija('fondo','FONDO',false));
    host.append(lista);
    requestAnimationFrame(()=>minis(lista));
  }
  function fila(o){
    const f=document.createElement('div');f.className='capa-fila';f.dataset.id=o.id;f.setAttribute('role','listitem');
    f.classList.toggle('elegida',o.id===selected);f.classList.toggle('apagada',!!o.oculta);
    const mini=document.createElement('canvas');mini.className='mini';mini.width=88;mini.height=88;
    const nombre=document.createElement('span');nombre.className='nombre';nombre.textContent=Lienzo.nombreDe(o);
    const ojo=boton(o.oculta?ICON.ojoNo:ICON.ojo,o.oculta?'Mostrar '+nombre.textContent:'Ocultar '+nombre.textContent,()=>{
      checkpoint();if(o.oculta)delete o.oculta;else{o.oculta=true;if(selected===o.id)selected=null;}editorDirty=true;saved();info();drawRail();},!o.oculta);
    ojo.classList.add('ojo');
    const cand=boton(o.candado?ICON.candado:ICON.abierto,o.candado?'Quitar el candado de '+nombre.textContent:'Poner candado a '+nombre.textContent,()=>Riel.candado(o),!!o.candado);
    cand.classList.add('cand');
    const asa=document.createElement('span');asa.className='asa';asa.innerHTML=ICON.asa;asa.setAttribute('aria-hidden','true');
    f.append(mini,nombre,ojo,cand,asa);
    gestos(f,asa,o);
    return f;
  }
  function filaFija(que,nombre,apagada){
    const f=document.createElement('div');f.className='capa-fila fija';f.dataset.fija=que;f.setAttribute('role','listitem');f.classList.toggle('apagada',apagada);
    const mini=document.createElement('canvas');mini.className='mini';mini.width=88;mini.height=88;
    const n=document.createElement('span');n.className='nombre';n.textContent=nombre;f.append(mini,n);
    if(que==='adornos')f.append(boton(apagada?ICON.ojoNo:ICON.ojo,apagada?'Mostrar los adornos de la plantilla':'Quitar los adornos de la plantilla',()=>{
      checkpoint();const d=doc();if(d.adornos===false)delete d.adornos;else d.adornos=false;editorDirty=true;saved();drawRail();},!apagada));
    f.onclick=()=>{if(que==='fondo'){selected=null;Colores.abre();}};
    return f;
  }
  // Las miniaturas: cada capa sola, recortada a su caja; el fondo, la pieza sin capas.
  const hoja=document.createElement('canvas');hoja.__capa='pila:miniatura';
  function minis(lista){
    const d=doc();if(!d||!lista.isConnected)return;
    const A=D.formats[d.format][2],W=240,H=Math.round(W/A);
    if(hoja.width!==W||hoja.height!==H){hoja.width=W;hoja.height=H;}
    for(const f of lista.querySelectorAll('.capa-fila')){
      const c=f.querySelector('canvas'),k=c.getContext('2d');k.fillStyle=D.paletteOf(d)[1];k.fillRect(0,0,c.width,c.height);   // (cada capa sobre el color del fondo de la pieza)
      try{
        if(f.dataset.fija){
          if(f.dataset.fija==='adornos'){const d2={...d,objects:[],adornos:undefined};D.draw(hoja,d2,photo,0,null,null,{acabado:false});}
          else D.draw(hoja,{...d,adornos:false},photo,0,null,null,{hasta:0,acabado:false});
          const s=Math.min(c.width/W,c.height/H);k.drawImage(hoja,(c.width-W*s)/2,(c.height-H*s)/2,W*s,H*s);continue;
        }
        const i=d.objects.findIndex(o=>o.id===f.dataset.id);if(i<0)continue;
        D.draw(hoja,d,photo,0,null,null,{fondo:false,desde:i,hasta:i+1,acabado:false});
        const b=Lienzo.caja(d.objects[i],d,W,H),x0=Math.max(0,b.x-b.rx),y0=Math.max(0,b.y-b.ry),x1=Math.min(W,b.x+b.rx),y1=Math.min(H,b.y+b.ry);
        if(x1-x0<1||y1-y0<1)continue;
        const s=Math.min(c.width*.9/(x1-x0),c.height*.9/(y1-y0),4);
        k.drawImage(hoja,x0,y0,x1-x0,y1-y0,(c.width-(x1-x0)*s)/2,(c.height-(y1-y0)*s)/2,(x1-x0)*s,(y1-y0)*s);
      }catch(err){console.error(err);}
    }
  }
  // Tocar elige; deslizar a la izquierda borra; la asa reordena.
  function gestos(f,asa,o){
    let ini=null;
    f.addEventListener('pointerdown',e=>{if(e.button!==0||e.target.closest('.pila-b'))return;ini={x:e.clientX,y:e.clientY,id:e.pointerId,asa:!!e.target.closest('.asa'),eje:''};
      if(ini.asa){e.preventDefault();f.setPointerCapture(e.pointerId);f.classList.add('arrastre');}});
    f.addEventListener('pointermove',e=>{
      if(!ini||e.pointerId!==ini.id)return;const dx=e.clientX-ini.x,dy=e.clientY-ini.y;
      if(ini.asa){f.style.transform='translateY('+dy+'px)';return;}
      if(!ini.eje&&Math.hypot(dx,dy)>8){ini.eje=Math.abs(dx)>Math.abs(dy)?'x':'y';if(ini.eje==='x')f.setPointerCapture(e.pointerId);}
      if(ini.eje==='x')f.style.transform='translateX('+Math.min(0,dx)+'px)';
    });
    const suelta=(e,cancel)=>{
      if(!ini||e.pointerId!==ini.id)return;const dx=e.clientX-ini.x,dy=e.clientY-ini.y,era=ini;ini=null;
      f.style.transform='';f.classList.remove('arrastre');
      if(cancel)return;
      if(era.asa){
        const filas=[...f.parentElement.querySelectorAll('.capa-fila:not(.fija)')],alto=f.getBoundingClientRect().height+4;
        const pasos=Math.round(dy/alto);if(!pasos)return;
        const l=doc().objects,i=l.indexOf(o),j=D.clamp(i-pasos,0,l.length-1);if(i<0||i===j||filas.length<2)return;
        checkpoint();l.splice(j,0,l.splice(i,1)[0]);editorDirty=true;saved();drawRail();return;
      }
      if(era.eje==='x'&&dx<-72){Riel.quita(o.id);return;}
      if(!era.eje&&Math.hypot(dx,dy)<8)Riel.elige(o.id);
    };
    f.addEventListener('pointerup',e=>suelta(e,false));f.addEventListener('pointercancel',e=>suelta(e,true));
  }
  return {pinta};
})();
