'use strict';
// APARIENCIA: ESTUDIO se viste con la piel, el tema y la paleta que la persona eligió en la app, leídos de las mismas
// llaves (CONTRATO §5): flip.piel ('interfaz' de fábrica | 'objeto'), flip.rollo.carcasa ('principal' = claro, de
// fábrica | 'oscuro') y flip.paleta (olivo, barro, petroleo, anil: solo en la piel INTERFAZ). No las cambia nunca.
// También flip.estilo: 'sobrio' (de fábrica), 'confeti' o 'clasico'; confeti.css pinta los dos primeros.
// Va primero en el <body>: pone body[data-piel][data-tema][data-paleta] antes del primer cuadro (estudio.css pinta con
// variables) y sigue los cambios si la app los cambia en otra pestaña. El LIENZO (la pieza) no cambia con la piel.
(()=>{
  const lee=k=>{try{return localStorage.getItem(k)||'';}catch(_){return '';}};
  const PALETAS=['olivo','barro','petroleo','anil'];
  function aplica(){
    const b=document.body,piel=lee('flip.piel')==='objeto'?'objeto':'interfaz',tema=lee('flip.rollo.carcasa')==='oscuro'?'oscuro':'claro',p=lee('flip.paleta');
    b.dataset.piel=piel;b.dataset.tema=tema;b.dataset.paleta=piel==='interfaz'&&PALETAS.includes(p)?p:'olivo';
    const r=document.documentElement,e=lee('flip.estilo');
    r.dataset.estilo=e==='clasico'?'clasico':'confeti';if(e!=='clasico'&&e!=='confeti')r.dataset.tono='sobrio';else delete r.dataset.tono;
    // (la barra del sistema, del color del único fondo del tema)
    const fondo=getComputedStyle(b).getPropertyValue('--bed').trim();
    const meta=document.getElementById('colorTema');if(meta&&fondo)meta.content=fondo;
  }
  aplica();
  addEventListener('storage',e=>{if(!e.key||['flip.piel','flip.rollo.carcasa','flip.paleta','flip.estilo'].includes(e.key))aplica();});
  addEventListener('pageshow',aplica);
})();
