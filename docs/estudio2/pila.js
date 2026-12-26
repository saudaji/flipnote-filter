'use strict';
// CAPAS: la pila de la pieza en una hoja, de la de encima a la de abajo; luego los adornos de la plantilla (cada uno su
// fila) y el FONDO al final. Cada fila: su miniatura y su nombre; tocarla la elige, doble toque en el nombre lo cambia,
// el ojo la oculta, el candado la fija, la asa (≡) la sube o la baja arrastrando (la fila sigue al dedo y las demás le
// abren lugar) y deslizarla a la izquierda la borra (con DESHACER en el aviso).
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
    for(let i=d.objects.length-1;i>=0;i--){const o=d.objects[i];if(o.role&&o.role!=='graphic'&&!o.text)continue;lista.append(fila(o,true));}   // (un dato vacío de la plantilla no se ve: no tiene fila)
    for(const {o} of Lienzo.adornos(d).reverse())lista.append(fila(o,false));
    lista.append(filaFondo());
    host.append(lista);
    requestAnimationFrame(()=>minis(lista));
  }
  // Una fila: de la pila (con asa para reordenar) o de un adorno (no se reordena: va debajo de todo).
  function fila(o,conAsa){
    const f=document.createElement('div');f.className='capa-fila';f.dataset.id=o.id;f.setAttribute('role','listitem');
    f.classList.toggle('elegida',o.id===selected);f.classList.toggle('apagada',!!o.oculta);
    const mini=document.createElement('canvas');mini.className='mini';mini.width=88;mini.height=88;
    const nombre=document.createElement('span');nombre.className='nombre';nombre.textContent=Lienzo.nombreDe(o);
    const ojo=boton(o.oculta?ICON.ojoNo:ICON.ojo,o.oculta?'Mostrar '+nombre.textContent:'Ocultar '+nombre.textContent,()=>{
      const x=Lienzo.capaPorId(doc(),o.id);checkpoint();if(x.oculta)delete x.oculta;else{x.oculta=true;if(selected===x.id)selected=null;}editorDirty=true;saved();info();drawRail();},!o.oculta);
    ojo.classList.add('ojo');
    const cerrado=Lienzo.conCandado(o);
    const cand=boton(cerrado?ICON.candado:ICON.abierto,cerrado?'Quitar el candado de '+nombre.textContent:'Poner candado a '+nombre.textContent,()=>Riel.candado(Lienzo.capaPorId(doc(),o.id)),cerrado);
    cand.classList.add('cand');
    f.append(mini,nombre,ojo,cand);
    if(conAsa){const asa=document.createElement('span');asa.className='asa';asa.innerHTML=ICON.asa;asa.setAttribute('aria-label','Subir o bajar '+nombre.textContent);f.append(asa);}
    else{const hueco=document.createElement('span');hueco.className='hueco';f.append(hueco);}
    gestos(f,o);
    return f;
  }
  function filaFondo(){
    const f=document.createElement('div');f.className='capa-fila fija';f.dataset.fija='fondo';f.setAttribute('role','listitem');
    const mini=document.createElement('canvas');mini.className='mini';mini.width=88;mini.height=88;
    const n=document.createElement('span');n.className='nombre';n.textContent=Foto.hay()?(Foto.esVideo()?'VIDEO':'FOTO')+' DE BASE':'FONDO';f.append(mini,n);
    f.classList.toggle('elegida',Foto.hay()&&!selected&&Mesa.es()&&!Banda.modo());
    f.onclick=()=>{if(Foto.hay()&&Mesa.es())Banda.columna();else Banda.ponModo('fondo');};
    return f;
  }
  // Las miniaturas: cada capa sola (sobre el color del fondo de la pieza), recortada a su caja; el fondo, solo él. Se
  // hacen de a poco (≤ ~8 ms por cuadro): una capa pesada en frío (un trazo de 150 texturas) se termina en los
  // cuadros siguientes en lugar de trabar uno.
  const hoja=document.createElement('canvas');hoja.__capa='pila:miniatura';hoja.__vista=true;
  function minis(lista){
    const filas=[...lista.querySelectorAll('.capa-fila')];
    const paso=()=>{
      if(!lista.isConnected||!doc())return;
      const t0=performance.now();
      while(filas.length&&performance.now()-t0<8){if(mini(filas[0]))break;filas.shift();}
      if(filas.length)requestAnimationFrame(paso);
    };
    requestAnimationFrame(paso);
  }
  // Una miniatura; true si le falta (una capa que pidió otro cuadro para terminar de prepararse).
  function mini(f){
    const d=doc(),A=D.formats[d.format][2],W=240,H=Math.round(W/A);
    if(hoja.width!==W||hoja.height!==H){hoja.width=W;hoja.height=H;}
    const c=f.querySelector('canvas'),k=c.getContext('2d'),sucio=editorDirty;editorDirty=false;let falta=false;
    k.fillStyle=D.paletteOf(d)[1];k.fillRect(0,0,c.width,c.height);   // (cada capa sobre el color del fondo de la pieza)
    try{
      if(f.dataset.fija){
        D.draw(hoja,{...d,adornos:false},photo,0,null,null,{hasta:0,acabado:false});
        const s=Math.min(c.width/W,c.height/H);k.drawImage(hoja,(c.width-W*s)/2,(c.height-H*s)/2,W*s,H*s);
      }else{
        const o=Lienzo.capaPorId(d,f.dataset.id);
        if(o){
          if(o.adorno)D.draw(hoja,d,photo,0,null,null,{adorno:{tipo:o.adorno,modo:'sola'},hasta:0,acabado:false});
          else{const i=d.objects.indexOf(o);D.draw(hoja,d,photo,0,null,null,{fondo:false,desde:i,hasta:i+1,acabado:false});}
          falta=editorDirty;
          const b=Lienzo.caja(o,d,W,H),x0=Math.max(0,b.x-b.rx),y0=Math.max(0,b.y-b.ry),x1=Math.min(W,b.x+b.rx),y1=Math.min(H,b.y+b.ry);
          if(x1-x0>=1&&y1-y0>=1){
            const s=Math.min(c.width*.9/(x1-x0),c.height*.9/(y1-y0),4);
            k.drawImage(hoja,x0,y0,x1-x0,y1-y0,(c.width-(x1-x0)*s)/2,(c.height-(y1-y0)*s)/2,(x1-x0)*s,(y1-y0)*s);
          }
        }
      }
    }catch(err){console.error(err);}
    editorDirty=sucio||falta;
    return falta;
  }
  // Renombrar: doble toque en el nombre; Intro o fuera, listo; vacío, vuelve al de fábrica.
  function renombra(f,o){
    const n=f.querySelector('.nombre');if(!n)return;
    const c=document.createElement('input');c.className='nombre-campo';c.value=Lienzo.nombreDe(o);c.maxLength=24;c.autocomplete='off';c.setAttribute('aria-label','Nombre de la capa');
    let hecho=false;
    const listo=guarda=>{
      if(hecho)return;hecho=true;
      if(guarda){const x=Lienzo.capaPorId(doc(),o.id),v=c.value.replace(/\s+/g,' ').trim().slice(0,24);if(x&&v!==Lienzo.nombreDe(x)){checkpoint();if(v)x.nombre=v;else delete x.nombre;saved();}}
      drawRail();
    };
    c.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();listo(true);}else if(e.key==='Escape'){e.preventDefault();listo(false);}e.stopPropagation();};
    c.onblur=()=>listo(true);c.onpointerdown=e=>e.stopPropagation();
    n.replaceWith(c);c.focus();c.select();
  }
  // Tocar elige; doble toque en el nombre lo cambia; deslizar a la izquierda borra; la asa reordena.
  let ultimo=null;
  function gestos(f,o){
    let ini=null;
    f.addEventListener('pointerdown',e=>{
      if(e.button!==0||e.target.closest('.pila-b,.nombre-campo'))return;
      ini={x:e.clientX,y:e.clientY,id:e.pointerId,asa:!!e.target.closest('.asa'),eje:'',enNombre:!!e.target.closest('.nombre')};
      if(ini.asa){
        e.preventDefault();f.setPointerCapture(e.pointerId);f.classList.add('arrastre');
        const filas=[...f.parentElement.querySelectorAll('.capa-fila:not(.fija)[data-id]')].filter(x=>x.querySelector('.asa'));
        ini.filas=filas;ini.vi=filas.indexOf(f);ini.alto=f.getBoundingClientRect().height+4;ini.destino=ini.vi;
      }
    });
    f.addEventListener('pointermove',e=>{
      if(!ini||e.pointerId!==ini.id)return;const dx=e.clientX-ini.x,dy=e.clientY-ini.y;
      if(ini.asa){
        f.style.transform='translateY('+dy+'px)';
        const n=ini.filas.length,dest=D.clamp(ini.vi+Math.round(dy/ini.alto),0,n-1);ini.destino=dest;
        ini.filas.forEach((x,i)=>{if(x===f)return;const corre=dest>ini.vi&&i>ini.vi&&i<=dest?-ini.alto:dest<ini.vi&&i<ini.vi&&i>=dest?ini.alto:0;x.style.transform=corre?'translateY('+corre+'px)':'';});
        return;
      }
      if(!ini.eje&&Math.hypot(dx,dy)>8){ini.eje=Math.abs(dx)>Math.abs(dy)?'x':'y';if(ini.eje==='x')f.setPointerCapture(e.pointerId);}
      if(ini.eje==='x')f.style.transform='translateX('+Math.min(0,dx)+'px)';
    });
    const suelta=(e,cancel)=>{
      if(!ini||e.pointerId!==ini.id)return;const dx=e.clientX-ini.x,dy=e.clientY-ini.y,era=ini;ini=null;
      f.classList.remove('arrastre');
      if(era.asa){
        if(!cancel&&era.destino!==era.vi){
          const l=doc().objects,i=l.indexOf(Lienzo.capaPorId(doc(),o.id)),j=l.indexOf(Lienzo.capaPorId(doc(),era.filas[era.destino].dataset.id));   // (toma el lugar de la fila a la que llegó)
          if(i>=0&&j>=0){checkpoint();l.splice(j,0,l.splice(i,1)[0]);editorDirty=true;saved();drawRail();return;}   // (se vuelve a armar ya en su orden: nada salta)
        }
        for(const x of era.filas)x.style.transform='';return;
      }
      f.style.transform='';
      if(cancel)return;
      if(era.eje==='x'&&dx<-72){Riel.quita(o.id);return;}
      if(!era.eje&&Math.hypot(dx,dy)<8){
        const ahora=performance.now(),doble=era.enNombre&&ultimo&&ultimo.id===o.id&&ahora-ultimo.t<380;
        ultimo={id:o.id,t:ahora};
        if(doble){ultimo=null;renombra(f,o);return;}
        if(selected!==o.id)Riel.elige(o.id);
      }
    };
    f.addEventListener('pointerup',e=>suelta(e,false));f.addEventListener('pointercancel',e=>suelta(e,true));
    f.addEventListener('dblclick',e=>{if(e.target.closest('.nombre'))renombra(f,o);});
  }
  return {pinta};
})();
