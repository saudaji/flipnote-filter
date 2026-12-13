// SONO · COMPUTADORA · pieles A y B: las dos apariencias alternas de la ventana, aprobadas en las láminas del
// ticket 77 (06 piel A, 07 piel B, 08 elección). El motor de dibujo de esas láminas, portado sin cambiar el aspecto:
// mismos colores, medidas, rótulos y orden de trazo, para que dibuje idéntico píxel a píxel.
//
// Módulo puro de Canvas 2D: sin DOM propio, sin URL, sin temporizadores, sin almacenamiento, sin eventos, sin
// terceros. Recibe un contexto 2D y datos, dibuja y devuelve áreas. La letra es la pila local de la lámina.
//
// ── Contrato: window.flipSonoPieles = { MOD, ESTADOS, pintar, selector } ──
//
// MOD     El objeto de las láminas: MOD.a (piel A), MOD.b (piel B), MOD.comun (opciones, familias, umbrales) y
//         MOD.f (rótulo de la tarjeta de fábrica en el selector). El nombre y el emblema de cada piel viven SOLO en
//         MOD.a.nombre/MOD.a.emblema y MOD.b.nombre/MOD.b.emblema; todo lo demás los consulta.
// ESTADOS Los 15 valores de s.estado.
//
// pintar(g, {piel, ancho, alto, estado, capas}) → {areas, vivos, firma}
//   Dibuja la VENTANA de la piel ('a' | 'b') en el rectángulo ancho × alto con origen (0,0) en las coordenadas
//   vigentes de g. La transformación de g solo puede escalar y trasladar (densidad de pantalla y posición), sin
//   giros. El módulo guarda y restaura el estado de g y recorta todo a la ventana.
//   · Escala: con ancho ≥ 1100 la ventana se dibuja a 4/3 (w = ancho/escala, h = alto/escala).
//   · Diseño «bajo» si h < MOD.comun.bajo (235); «vertical» si w < MOD.comun.vertical (570).
//   · mesa, noche y ampliado (o s.noche / s.mesa) son reposo: ocupan el rectángulo entero que reciben; el
//     producto les pasa el área completa (en las láminas, la pantalla entera, sin la banda de FLIP).
//   · En las láminas la ventana mide la pantalla menos la banda de FLIP (46 px en todos los tamaños): 741 × 395
//     → pintar con 741 × 349; 1280 × 800 → 1280 × 754; 803 × 227 → 803 × 181; 395 × 741 → 395 × 695.
//   capas: 'todo' (de fábrica) | 'marco' | 'vivo'.
//     'marco' dibuja todo MENOS las zonas vivas: las deja transparentes (las borra a píxeles enteros del
//     dispositivo). 'vivo' dibuja SOLO dentro de ellas, con los mismos píxeles que 'todo'. Primero 'marco' y
//     encima 'vivo' (o cada una en su lienzo y luego juntas) dan 'todo' exacto con el raster de la CPU. Con el
//     de la GPU, Chrome elige el suavizado de orillas por tanda de dibujo (la misma secuencia de 'todo' seguida
//     de un clearRect ya cambia píxeles sueltos): ahí la suma difiere en orillas sueltas, unos niveles.
//   areas: [{id, x, y, w, h, activa}] en píxeles CSS de la ventana (redondeados como en la lámina). Con
//     capas 'vivo' llega vacía: las áreas no cambian mientras no cambie la firma, valen las de la última
//     pasada 'todo' o 'marco'.
//   vivos: [{id, x, y, w, h}] las zonas vivas, en coordenadas de la ventana, ya ajustadas hacia fuera a píxeles
//     enteros del dispositivo de g con un píxel de margen, y unidas cuando comparten píxeles (entonces id las
//     junta con «+»); son disjuntas. Son lo que se mueve con la música, con todo lo que toca su orilla:
//     'visual' (el monitor entero, con su placa y su marco; en ampliado y en mesa la ventana entera, con lo que
//     lleva encima), 'visual-0'…'visual-5' (las tarjetas del banco de patrones), 'carril' (posición y contador
//     juntos), 'medidor' (G · M · A, en el transporte o en la barra de la piel B) y 'noche' (la ventana entera de
//     noche: el cuadro tenue y el reloj encima). Los estados sin visual solo traen carril y medidor.
//   · La disposición no vertical de las láminas pide ventanas de al menos ~700 (A) y ~741 (B) de ancho a escala 1:
//     entre 570 y eso las láminas no dibujan nada y sus áreas bajan de 44 px (posición en A, patrón en B).
//   firma: texto que cambia cuando cambia cualquier dato que 'marco' lee, y solo de esos. No depende de
//     tiempo, niveles, residuo ni display (todo lo que los usa está en zonas vivas). Incluye la piel, el
//     tamaño y la transformación de g. Puede cambiar sin que cambie un píxel (p. ej. una pista fuera de la
//     vista); nunca al revés.
//   soloFirma: true → {areas: [], vivos: [], firma} sin dibujar nada (la firma que daría esa pasada).
//
// selector(g, {ancho, alto, actual, estado, fabrica, emblemaFabrica}) → {areas}
//   Dibuja SOLO el panel de elección de apariencia (velo translúcido, cuadro, título, cierre y las tres
//   tarjetas) en la ventana ancho × alto con origen (0,0), sobre lo que el producto ya haya pintado debajo.
//   actual: 'f' | 'a' | 'b' (la apariencia vigente: posición del cuadro y marca de selección). estado: el objeto
//   s con que se pintan las miniaturas A y B (las láminas usan el ejemplo de «sonando»). fabrica(g, x, y, w, h):
//   función del producto que pinta la miniatura de fábrica en ese rectángulo (coordenadas vigentes de g, ya
//   recortado a él). emblemaFabrica(g, x, y): opcional, pinta la insignia de fábrica centrada en (x, y) al tamaño
//   de la lámina (el gato a 0,69). areas: cerrar, elegir-f, elegir-a, elegir-b.
//
// ── El objeto de estado s: los campos que el dibujo lee de verdad ──
//   estado       string   uno de ESTADOS.
//   pistas       array    lo ya abierto, en orden; cada pista {titulo: string, duracion: s | null, bytes: número,
//                         tipo: MIME ('audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/flac', 'audio/ogg') |
//                         formato: 'MP3'…, archivo: nombre de archivo (en la lectura)}.
//   indice       entero   la pista en curso, desde 0; −1 sin selección.
//   tiempo       s        posición en la pista (de 0 a duracion). Solo zonas vivas.
//   duracion     s        duración de la pista en curso; 0 o desconocida deshabilita el carril.
//   display      string   el contador ('02:46', '−00:42'); si falta, se escribe tiempo. Solo zonas vivas.
//   hora         string   'HH:MM' del título (y del reloj de noche y del contador de mesa si no hay mesa.hora).
//   sonando      boolean  opcional; si falta, suenan sonando, mesa, ampliado y prestamo.
//   noche        boolean  reposo de noche.
//   mesa         false | {hora: string, atenuada: boolean}   reposo de MESA; atenuada deja solo el contador.
//   niveles      {nivel, graves, medios, agudos} de 0 a 1. Solo zonas vivas.
//   residuo      igual que niveles: el último cuadro que queda tenue en noche. Solo zonas vivas.
//   patron       string   NÁCAR, MAREA, CORAL, ÓPALO (Escenas) | SEDA, TRENZA (Ondas).
//   familia      string   'Escenas' | 'Ondas'.
//   volumen      0 a 1    (si no es número, la perilla va sin mando).
//   estante      array    seis lugares {lugar: 1-6, titulo: string, pistas: array de pistas | número,
//                         bytes: número | null, enUso: boolean, temporal: boolean (solo esta sesión)}.
//   seleccion    entero   el lugar elegido (1-6): destino de la copia, carpeta resaltada, carpeta a editar.
//   lote         array    pistas que entran en la copia (leyendo, confirmar, copiando, error).
//   bytesCopia   número   peso del lote (si falta, se suma el lote).
//   avance       {archivo: índice desde 0 | nombre | pista, fraccion: 0 a 1} | null   lectura en curso.
//   fraccionLeida 0 a 1   alternativa global a avance.
//   motivo       string   '' | 'ESPACIO INSUFICIENTE' (retira la escritura persistente).
//   prestado     {aparato: string, lugar: entero} | null   música prestada de otro aparato.
//   Opcionales del producto (sin ellos, lo de la lámina, píxel a píxel):
//   desde        entero   primera fila de la lista a la vista (la lista desplazada); sin él, la pista en curso − 2.
//   reproductor  string   el estado del transporte para el rótulo del pie ('lista' escribe «Lista»), aunque la
//                         ventana enseñe otra cosa (biblioteca, lectura…).
//   puede        {guardar, sesion}   las teclas que la entrada admite de verdad; sin él se deducen del estante.
//   limite       número   MiB por pista que se admiten (el aviso de la copia); sin él, el de la lámina.
(()=>{
'use strict';

const PI=Math.PI,TAU=PI*2;
const ESTADOS=Object.freeze(['vacio','copiando','sonando','biblioteca','leyendo','confirmar','lista','pausa','editar','patrones','ampliado','noche','mesa','error','prestamo']);
const importando=s=>['leyendo','confirmar','copiando','error'].includes(s.estado);
const ocupado=r=>cuantos(r?.pistas)>0;
const estaSonando=s=>s.sonando??['sonando','mesa','ampliado','prestamo'].includes(s.estado);
const disponible=d=>Number.isFinite(d)&&d>0;
const duracion=d=>disponible(d)?reloj(d):'—';
const tiempoTotal=p=>p.length&&p.every(a=>disponible(a.duracion))?'   ·   '+reloj(suma(p,'duracion')):'';
const limite=x=>Math.max(0,Math.min(1,x)),dos=n=>String(n).padStart(2,'0');
const reloj=t=>Number.isFinite(t)?dos(Math.floor(t/60))+':'+dos(Math.floor(t%60)):'—';
const tam=b=>Number.isFinite(b)?(b/1048576).toFixed(1)+' MiB':'—';
const suma=(a,k)=>a.every(t=>Number.isFinite(t[k]))?a.reduce((n,t)=>n+t[k],0):null;
const cuantos=a=>Array.isArray(a)?a.length:Number(a)||0;
const cuenta=n=>n+(n===1?' pista':' pistas');
const tipo=p=>({ 'audio/mpeg':'MP3','audio/mp4':'M4A','audio/wav':'WAV','audio/flac':'FLAC','audio/ogg':'OGG' }[p.tipo]||p.formato||'—');
const tasa=p=>disponible(p.duracion)&&disponible(p.bytes)?String(Math.round(8*p.bytes/p.duracion/1000)):'—';

// Estado de una llamada. g es el contexto recibido; base, su transformación al entrar (el origen de la ventana).
// modo: 'todo' | 'marco' | 'vivo'. callado: la pasada que solo mide las zonas vivas, sin trazar nada. filtro: en
// una pasada viva, el rectángulo del dispositivo que se repinta (las piezas vivas que no lo tocan se saltan).
let g=null,base=null,zonas=[],registrar=true,huecos=[],modo='todo',callado=false,filtro=null,ultima=null,limites=null;
// Los límites se redondean antes de restar. Dos celdas contiguas conservan la misma frontera.
function area(id,x,y,w,h,activa=true){
 if(!registrar)return;
 const u=g.getTransform(),X=z=>Math.round((u.a*z+u.e-base.e)/base.a),
 Y=z=>Math.round((u.d*z+u.f-base.f)/base.d);
 zonas.push({id,x:X(x),y:Y(y),w:X(x+w)-X(x),h:Y(y+h)-Y(y),activa:!!activa})
}
// Zona viva, en píxeles del dispositivo (transformación vigente de g), sin redondear todavía. Devuelve si la pieza
// se dibuja en esta pasada: al medir, nunca; en una pasada viva, solo si su zona toca el rectángulo que se repinta;
// en 'todo' y 'marco', siempre (y dentro de las miniaturas del selector, que no registran nada).
function vivo(id,x,y,w,h){
 if(!registrar)return !callado;
 const u=g.getTransform(),a=u.a*x+u.e,b=u.a*(x+w)+u.e,c=u.d*y+u.f,d=u.d*(y+h)+u.f;
 const z=ultima={id,x0:Math.min(a,b),x1:Math.max(a,b),y0:Math.min(c,d),y1:Math.max(c,d)};
 if(callado){huecos.push(z);return false}
 if(modo==='todo')huecos.push(z);
 return !filtro||z.x0<filtro.x+filtro.w+2&&z.x1>filtro.x-2&&z.y0<filtro.y+filtro.h+2&&z.y1>filtro.y-2
}
function guardar(f){g.save();try{f()}finally{g.restore()}}
function en(x,y,k,f){guardar(()=>{g.translate(x,y);g.scale(k,k);f()})}
function degradado(t,col){col.forEach((c,i)=>Array.isArray(c)?t.addColorStop(c[0],c[1]):t.addColorStop(i/(col.length-1),c));return t}
const V=(y,h,...c)=>degradado(g.createLinearGradient(0,y,0,y+h),c);
const L=(x,w,...c)=>degradado(g.createLinearGradient(x,0,x+w,0),c);
const R=(x,y,r,...c)=>degradado(g.createRadialGradient(x,y,0,x,y,r),c);
function trazo(p,f,s,w=1){if(callado)return p;if(f){g.fillStyle=f;g.fill(p)}if(s){g.strokeStyle=s;g.lineWidth=w;g.stroke(p)}return p}
function caja(x,y,w,h,f,s,r=0){
 let a=new Path2D(),b=s ? .5 : 0,m=Math.min(r,(w-2*b)/2,(h-2*b)/2);
 if(!r)a.rect(x+b,y+b,w-b*2,h-b*2);
 else{
  const X=x+w-b,Y=y+h-b;x+=b;y+=b;
  a.moveTo(x+m,y);a.lineTo(X-m,y);a.arcTo(X,y,X,y+m,m);
  a.lineTo(X,Y-m);a.arcTo(X,Y,X-m,Y,m);a.lineTo(x+m,Y);a.arcTo(x,Y,x,Y-m,m);a.lineTo(x,y+m);a.arcTo(x,y,x+m,y,m);a.closePath()
 }
 return trazo(a,f,s)
}
const rect=(x,y,w,h,f)=>{if(callado)return;g.fillStyle=f;g.fillRect(x,y,w,h)};
function oval(x,y,w,h,c,s,d=1){const p=new Path2D();p.ellipse(x,y,w,h,0,0,TAU);return trazo(p,c,s,d)}
const punto=(x,y,r,c,s,d)=>oval(x,y,r,r,c,s,d);
const ruta=(d,c,s,w)=>trazo(new Path2D(d),c,s,w);
function linea(x,y,X,Y,c,w=1){const p=new Path2D();p.moveTo(x,y);p.lineTo(X,Y);trazo(p,null,c,w)}
function cortar(p,fn){guardar(()=>{if(!callado)g.clip(p);fn()})}
function sombra(f,dy=2,blur=3,c='#17264b68'){
 guardar(()=>{const m=g.getTransform(),t=Math.hypot(m.a,m.b);g.shadowOffsetY=dy*t;g.shadowBlur=blur*t;g.shadowColor=c;f()})
}
const fuente='Tahoma, Verdana, Arial, "Liberation Sans", sans-serif';
function t(s,x,y,px=12,color='#202122',negrita=false,ancho=735,alinear='left',italica=false){
 if(callado||ancho<=0)return;
 g.font=(italica?'italic ':'')+(negrita?'700 ':'400 ')+px+'px '+fuente;
 g.textBaseline='alphabetic';g.textAlign=alinear;g.fillStyle=color;
 g.fillText(String(s),x,Math.round(y+px*.34),ancho)
}
const centro=(s,x,y,z,c,b,w,i)=>t(s,x,y,z,c,b,w,'center',i);
const der=(s,x,y,z,c,b,w)=>t(s,x,y,z,c,b,w,'right');
function bisel(x,y,w,h,hundido=false){
 const a=hundido?'#838982':'#fff',b=hundido?'#fff':'#84887d';
 rect(x,y,w,1,a);rect(x,y,1,h,a);rect(x,y+h-1,w,1,b);rect(x+w-1,y,1,h,b)
}
function foco(x,y,w,h,color){guardar(()=>{g.setLineDash([1,1]);caja(x,y,w,h,null,color)})}
function triangulo(x,y,dir,c,d=3){en(x,y,1,()=>{g.rotate(dir*PI/2);ruta('M'+(-d)+' '+(-d*1.4)+'L'+d+' 0L'+(-d)+' '+(d*1.4)+'Z',c)})}
function nota(x,y,k,c='#143561'){
 en(x,y,k,()=>{ruta('M-4 5V-6L6 -8V3H4V-4L-2 -2V5Z',c);oval(-5.4,5,3.5,2.4,c);oval(2.7,3,3.4,2.4,c)})
}
function altavoz(x,y,c){
 en(x,y,1,()=>{ruta('M-9 -3H-5L1 -8V8L-5 3H-9Z',c);
 ruta('M4 -4Q8 0 4 4M7 -7Q14 0 7 7',null,c,1.4)})
}
function glifo(n,x,y,k,c){
 en(x,y,k,()=>{
  if(n==='alto')caja(-6,-6,12,12,c);
  if(n==='pausa'){rect(-6,-7,4,14,c);rect(2,-7,4,14,c)}
  if(n==='play')ruta('M-5 -8L8 0L-5 8Z',c);
  if(n==='ant'||n==='sig'){
   if(n==='ant')g.scale(-1,1);ruta('M-7 -7L4 0L-7 7ZM5 -7H8V7H5Z',c)
  }
 })
}

// Todos los iconos se construyen en un cuadro de 40 unidades, incluidos los que miden 14.
function carpeta(x,y,k,vacia=false,abierta=false){
 en(x,y,k,()=>{
  const oscuro=vacia?'#8594a2':'#915508';
  ruta('M-17 13V-13H-4L0 -9H14V13Z',V(-13,26,...(vacia?['#d6e1e6','#b1bfc9']:['#fff0a0','#fda821','#b96b09'])),oscuro,1.2);
  if(!vacia){
   caja(-13,-8,25,17,'#f2f3ff','#8d919f',1);
   linea(-10,-5,7,-5,'#7791ad',1.2);linea(-10,-2,2,-2,'#98aabd',1)
  }
  const p=ruta(abierta?'M-16 13L-11 -3H20L14 13Z':'M-16 13V-6H-1L2 -8H17L15 13Z',
    V(-7,20,...(vacia?['#f7fbff','#dbe5ee','#bfccd4']:['#fffbd0','#ffde6a','#ffb42c','#e28507'])),oscuro,1.2);
  cortar(p,()=>{rect(-16,-6,33,2,'#fffee580');ruta('M-16 7Q-2 -1 19 1V-10H-16Z','#ffffff58')});
  linea(-14,11,13,11,'#ffffee88',1);
  if(abierta)nota(2,5,.84,'#78420d')
 })
}
function papel(x,y,k,c='#146caa'){
 en(x,y,k,()=>{
  ruta('M-12 -16H5L13 -8V16H-12Z',V(-16,30,'#fff','#daeaf7'),'#516076',1.2);
  ruta('M5 -16V-8H13Z','#adcbda','#667b8b',1.1);
  nota(0,2,1.03,c);linea(-8,12,9,12,'#94a6b0')
 })
}
function flechon(x,y,k,verde=false){
 en(x,y,k,()=>{
  const p=ruta('M-7 -13H7V0H14L0 15L-14 0H-7Z',L(-12,25,...(verde?['#478728','#daff93','#65b72a','#3e7818']:['#145eac','#bcffff','#2890df','#073787'])),verde?'#305b14':'#123e83',1.2);
  cortar(p,()=>{ruta('M-11 -10H13V-2L-10 5Z','#ffffff76');linea(-5,-11,-5,1,'#fff',1)});
 })
}
function dibujo(id,x,y,k,m){
 en(x,y,k,()=>{
  g.lineJoin='round';g.lineCap='round';
  const azul=m.id==='b',tinta=azul?'#1852a3':'#438620';

  if(id==='lista'){
   papel(-3,0,.98,'#317198');
   for(let i=0;i<3;i++)rect(1+i*5,16-i*5-8,4,i*5+8,['#d9e964','#7eb742','#359227'][i])
  }else if(id==='biblioteca'&&!azul){
   ruta('M-17 -13H-5L0 -9H15V13H-17Z',V(-13,26,'#f0fbff','#5a92be'),'#456482');
   ruta('M-17 13L-13 -6H18L15 13Z',V(-6,19,'#ebf5ff','#74b1eb'),'#41658a');
   linea(-12,-4,16,-4,'#fff')
  }else if(id==='biblioteca'){
   for(let i=0;i<3;i++){
    const cx=-15+10*i;
    caja(cx,-15+i%2*3,9,30,V(-15,31,'#fff',['#4d8ee5','#9bd34b','#f96533'][i],'#583e36'),'#5c5741',1.6);
    rect(cx+2,-10+i%2*3,5,8,'#fff9dc');rect(cx+2,6,5,1,'#775329')
   }
   en(4,5,.86,()=>carpeta(0,0,1,false,true))
  }else if(id==='monitor'){
   oval(0,15,14,3,V(12,6,'#fff','#7b90a3'),'#2a4261');
   caja(-6,8,12,8,L(-6,12,'#546b83','#e0f1ff','#546b83'),'#374859');
   caja(-18,-15,36,27,V(-15,27,'#fff','#e0e5ee','#7c94a9'),'#2b465e',3);
   const cr=caja(-15,-12,30,19,V(-12,19,'#202a4f','#071023','#145192'),'#10294a',2);
   cortar(cr,()=>{
    for(let a=-10;a<=11;a++){
     const v=4+2*Math.sin(a*.33)+4*Math.cos(a*.44+1);
     rect(a*1.3,3-v,1,v,azul?'#66e1ff':'#d7ff62')
    }
    ruta('M-16 2Q-7 -10 15 -8V-13H-16Z','#ffffff59')
   });
   punto(12,9.5,1.3,'#caff69')
  }else if(id==='copiar'){
   papel(-6,-2,.91,tinta);carpeta(-3,8,.78,false,false);flechon(10,0,.86,!azul)
  }else if(id==='apariencia'){
   const pal=ruta('M-16 7C-26 -7 -6 -23 9 -15C24 -7 17 3 10 2C-2 1 13 14 2 16Q-10 18 -16 7Z',V(-16,34,'#ffffdb','#ffdf81','#cf8628'),'#865124',1.25);
   for(const [u,v,c] of [[-12,-2,'#f34824'],[-5,-10,'#80cb2d'],[5,-10,'#1ca4ed'],[-9,7,'#7951b6']]){
    punto(u,v,3.1,c,'#69361d',.68);punto(u-1,v-1,1,'#fff9')
   }
   punto(-1,6,2.5,'#88521e','#fff6ad');
   ruta('M4 7L17 -14Q21 -15 20 -11L8 10Z','#974628','#623018',1);
   ruta('M5 5L10 8L7 12L2 10Z','#c6e3ef','#4a6476',.85);
   ruta('M2 10Q-2 11 -3 17Q6 19 7 12Z','#1364b0','#284374',.8)
  }else if(id==='abrir'){
   carpeta(-2,1,1,false,true);
   punto(12,9,8,V(1,16,'#beeb6d','#278719'),'#406728');
   rect(7,8,10,2,'white');rect(11,4,2,10,'white')
  }else if(id==='editar'){
   ruta('M-12 5L9 -16L16 -9L-5 12L-16 16Z','#ffc342','#805512');
   ruta('M-12 5L-5 12L-16 16Z','#f8e8cb','#805512');ruta('M-14 11L-11 14L-16 16Z','#141b1f');
   linea(-10,6,10,-14,'#fff1aa',2)
  }else if(id==='ok'){
   ruta('M-15 1L-10 -4L-3 3L11 -13L16 -9L-3 14Z',V(-10,24,'#bcff51','#15952a'),'#296f16',1.65)
  }
 })
}
function accion(m,x,y,w,id,s,ico,especial=false){
 const b=m.id==='b';
 area(id,x,y,w,44);
 const r=caja(x+3,y+6,w-6,32,especial?V(y+6,32,...m.accion):V(y+6,32,'#fff',b?'#dfedff':'#ebece5',b?'#b2c9e3':'#d4d4c7'),especial?m.borde:b?'#527a9c':'#7f8377',b?5:2);
 if(especial)foco(x+6,y+9,w-12,26,m.id==='a'?'#5c791b':'#e2f9ff');
 if(ico)dibujo(ico,x+20,y+22,.5,m);
 centro(s,x+w/2+(ico?10:0),y+22,12,especial&&b?'#fff':m.texto,especial,w-(ico?40:17))
}
function perilla(m,x,y,w,valor,activo,vol=false){
 const b=m.id==='b',tono=b?'#1556a2':'#497912';
 caja(x,y-3,w,8,b?'#ecf6ff':'#fbfcf5',b?'#7893b0':'#9b9f8d',b?4:0);
 const run=w-10,px=Math.round(x+5+run*limite(valor||0));
 if(activo){
  if(px>x+5)caja(x+2,y-1,px-x-1,4,V(y-1,4,...(b?['#81ebff','#276bd1']:['#cbea83','#599a28'])),null,b?2:0);
  if(b){
   caja(px-5,y-8,11,18,V(y-8,18,'#fff','#e8f7ff','#74a4db','#2970be'),tono,4);
   rect(px-2,y-3,1,6,'#4c7dc9');rect(px+1,y-3,1,6,'#fffffe')
  }else{
   caja(px-5,y-7,11,16,V(y-7,16,'#fff','#f2f2ed','#b8b9ae'),'#707568',1);
   for(let i=-2;i<=2;i+=2)rect(px+i,y-3,1,7,'#888d7e')
  }
 }
}
function patron(m,s,x,y,w){
 const b=m.id==='b',a=!!s.pistas.length;
 area('patron-anterior',x,y,44,44,a);
 area('familia-y-patron',x+44,y,w-88,44,a);
 area('patron-siguiente',x+w-44,y,44,44,a);
 caja(x+2,y+5,w-4,34,V(y+5,34,...(b?['#f7fcff','#dceefe','#eef5fe']:['#eeefe7','#fafcf0','#f2f2ed'])),m.linea,b?5:1);
 for(const dx of [x+40,x+w-41]){rect(dx,y+9,1,26,m.linea);rect(dx+1,y+9,1,26,'#fff')}
 for(const u of [-1,1])en(x+w/2+u*(w/2-20),y+22,1,()=>{
  g.scale(u,1);ruta('M-3 -6L3 0L-3 6',null,a?m.texto:'#8d979b',2.3)
 });
 centro(s.familia,x+w/2,y+14,10.5,a?m.sec:'#788188',false,w-90);
 centro(s.patron,x+w/2,y+28,12,a?m.texto:'#7c858a',true,w-90)
}

// Cada firma es un par de campos sustituibles. Ninguna ilustración usa nombres fijos.
const MOD={
 a:{id:'a',nombre:'LimeWire',emblema(){
   punto(0,0,19.4,R(-2,-4,23,'#85c957','#43a547','#009242'),'#006c36',1.1);
   punto(0,0,18,null,'#cdffae',.55);
   for(let i=0;i<8;i++)en(0,0,1,()=>{
    g.rotate(i*PI/4);
    const luz=R(0,-9.3,9.2,'#ffed50','#d8db58','#81be4b','#229a46');
    ruta('M0 0Q-4.4 -12.5 -4.7 -15.8Q-4.9 -18 0 -17.9Q5 -17.9 4.7 -15.8Q4.3 -12.2 0 0Z',luz,'#c9f6c5',.55)
   });
   punto(0,0,.7,'#f6ffdb')
  },
  fuente,texto:'#18201a',sec:'#445046',linea:'#989a8d',borde:'#507b4d',fondo:'#edeadb',
  titulo:['#3896ff','#086ae1','#0155c7','#0053be','#237fe5'],activo:['#fffdea','#ffdf82','#ffcb4d'],
  accion:['#f6fff2','#d4edba','#b6d798'],progreso:['#6ed0ff','#069cec','#007ecc'],
  bandas:['#44cf58','#8cee1d','#e7fd49','#ffe050','#ff7843'],
  cab:23,altoTabs:44,pie:48,izq:196,anchoVisual:.285,anchoBajo:.285,
  tabs:[['lista','En curso',98],['monitor','Monitor',96],['biblioteca','Biblioteca',107],['copiar','Abrir…',90],['apariencia','Ver',71]],
  corto:['En curso','Monitor','Biblioteca','Abrir…','Ver'],colores:['#fff','#eaf3fd'],elegida:'#0098df',
  lista:'Lista en curso',bloque:'Medios',transferencia:'Archivos al teléfono',control:'Monitor',visual:'Espectro',
  campos:['Nº','Nombre','Tipo','Tamaño','Duración','kbps']},
 b:{id:'b',nombre:'Ares',emblema(){
   punto(.6,0,18.6,R(.6,0,18.6,'#151943','#1f456c','#fff'),'#fcfcff',.6);
   const mundo=punto(.6,0,15.9,R(-6,-7,23,'#d9effe','#3d8abc','#025087','#18385f'),'#25345e',.8);
   cortar(mundo,()=>{
    ruta('M-14 -8L-9 -13L-5 -12L-3 -9L-6 -7L-6 -4L-10 -3L-10 -1L-13 1L-17 -3ZM-10 1L-6 0L-2 5L-6 12L-8 9ZM2 -8L6 -11L13 -9L11 -4L5 -6L8 1L4 6L1 2L-1 -2Z','#c9edff68');
    ruta('M-17 -3C-9 -13 15 -6 16 0M-16 -5Q-8 10 13 10M-5 16Q11 14 17 -4M-13 5Q-9 -10 12 -11',null,'#faffffe5',.85);
    punto(-8.7,-8,1.65,'#fff');punto(-10,2,1.2,'white');punto(7.4,10,1,'white')
   });
   ruta('M-1 -18L-15 14Q-16 17 -20 17.7V18.5H-9V17.8Q-14 17 -12 13L-9 6H6L10 14Q11 17 5 17.8V18.5H19V17.9Q15 17.2 14 14L1 -18Z M-1 -11L5 4.5H-8Z',V(-18,37,'#fff96d','#ffdd33','#fb9426'),'#aa6014',.38);
   ruta('M-1 -18L-14 14Q-15 17 -19 18H-10Q-15 17 -13 12L-1 -13L7 5L11 14Q12 17 6 18H18Q13 17 12 13L1 -18Z',L(-14,28,'#ffa827','#ffcf33','#fff766','#ffd72d'));
   ruta('M-13 13L-1 -13L-.3 -11L-11.8 14ZM-.8 -10L-.1 -12L11 13Q13 17 5 18Q11 17 9.1 13Z','#9c500c');
   ruta('M-9 5L-8 4H5.5L7 5Z','#fffe91');ruta('M-9 5H7L6 6H-8Z','#c46d0f')
  },
  fuente,texto:'#112339',sec:'#455976',linea:'#9aafc3',borde:'#1868ad',fondo:'#334456',
  titulo:['#334055','#0a0d14','#223144','#566881'],activo:['#fffffe','#e9f1fc','#d3e0f0'],
  accion:['#55b2f8','#2177cc','#1d4b91'],progreso:['#34bdff','#087bdc','#0053ba'],
  plasma:['#08aaff','#b452e5','#ff8e24'],cab:22,altoTabs:46,pie:66,izq:198,anchoVisual:.592,anchoBajo:.402,
  tabs:[['biblioteca','Biblioteca',115],['monitor','Pantalla',109],['copiar','Transferencias',136],['apariencia','Panel de control',152]],
  corto:['Biblioteca','Pantalla','Transferencias','Panel de control'],
  colores:['#f0f5fc','#ebf2fc'],elegida:'#127bde',lista:'Lista de reproducción',bloque:'Mis carpetas',transferencia:'Transferencias',control:'Pantalla',visual:'Plasma',
  campos:['Nº','Archivo','Tipo','Tamaño','Duración','kbps']},
 f:{id:'f',nombre:'Fábrica',texto:'#0c3056',linea:'#83a3c3',pest:['En curso','Biblioteca','Escenas','Ondas']},
 comun:{familias:[['Escenas','NÁCAR','MAREA','CORAL','ÓPALO'],['Ondas','SEDA','TRENZA']],
    estado:['Archivo','Tamaño','Estado','Progreso','%'],listo:['#95dc6c','#18a636','#13882e'],
    abrir:'Abrir selección',archivo:'Elegir archivos…',editar:'Editar…',bajo:235,vertical:570,altoBarra:46}
};
const emblema=(m,x,y,k)=>en(x,y,k,()=>m.emblema());
function ubicacion(s){
 const c=s.estante.find(a=>a.enUso);
 if(s.prestado)return 'Préstamo · '+(s.prestado.aparato||'Otro aparato')+(s.prestado.lugar?' '+dos(s.prestado.lugar):'');
 return c?.titulo||'Mi música'
}
function actual(s){return s.pistas[s.indice]?.titulo||'Sin selección'}
function rotulo(s){return s.pistas.length?actual(s)+'   /   '+ubicacion(s):'Mi música'}
function marcoMod(m,s,w,bajo,alto){
 const b=m.id==='b',y=bajo?0:m.cab,h=bajo?44:m.altoTabs;
 const normal=b?['#687c94','#44546b',[.49,'#37445a'],[.5,'#151e31'],'#0d101b','#344861']:['#f6f4e9','#ece9d8'];
 if(modo==='vivo'){
  // De la barra solo se mueve el medidor de la piel B. Si una pestaña llegara a su caja (anchos que las láminas
  // no usan), se repite la barra entera.
  if(!b||alto)return;
  const fin=w-(bajo?66:0),pestanas=(bajo?46:5)+m.tabs.reduce((n,p)=>n+p[2],0);
  if(pestanas+2<=fin-177){rect(0,y,w,h,V(y,h,...normal));medidor(s,fin-175,y+22,54,true);return}
 }
 const tx=importando(s)?m.transferencia:rotulo(s);
 if(!bajo){
  rect(0,0,w,y,V(0,y,...m.titulo));
  emblema(m,13,y/2,.46);
  const nombre=m.nombre+'   –   '+tx;
  t(nombre,27,y/2,12.5,'#fff',true,w-118);
  rect(w-70,4,1,y-8,'#d2efff85');
  der(s.hora||'—',w-11,y/2,12,'white',true,55)
 }
 const espacio=bajo?66:0;
 rect(0,y,w,h,V(y,h,...normal));
 if(!b)bisel(0,y,w,h);
 if(bajo){
  if(s.prestado){
   carpeta(21,16,.7,false,true);centro(dos(s.prestado.lugar||0),22,34,11,b?'white':m.texto,true)
  }
  else emblema(m,22,22,.86);
  der(s.hora||'—',w-9,22,12,b?'#fff':m.texto,true,52)
 }
 let x=bajo?46:alto?1:5;
 const d=alto?(w-2)/m.tabs.length:0;
 const activa=importando(s)?'copiar':['biblioteca','editar','vacio'].includes(s.estado)?'biblioteca':b||s.estado==='patrones'?'monitor':'lista';
 m.tabs.forEach(([id,et,a],i)=>{
  const ww=alto?d:a,on=activa===id;
  const label=alto?m.corto[i]:et;
  const dentro=!!s.pistas.length,ok=id==='monitor'||id==='lista'?dentro:true;
  area(id==='lista'?'en-curso':id,x,y,ww,h,ok);
  if(b){
   if(on){
    caja(x+1,y+3,ww-2,h-3,V(y+3,h-3,'#b7d4f9',[.44,'#428edf'],[.48,'#0953b8'],'#0066c8','#11bff6'),'#0a1e41',5);
    rect(x+3,y+h-2,ww-6,2,'#29d7ff')
   }else rect(x+ww-1,y+6,1,h-12,'#07182e88');
   if(!alto)dibujo(id,x+18,y+h/2,.57,m);
   centro(label,x+ww/2+(alto?0:11),y+h/2+1,12.5,'#000a',false,ww-(alto?6:35));
   centro(label,x+ww/2+(alto?0:11),y+h/2,12.5,ok?'#fff':'#b6c3d2',false,ww-(alto?6:35))
  }else{
   const yy=y+(on?4:9);
   caja(x,yy,ww-1,y+h-yy,V(yy,y+h-yy,...(on?['white','#fcfcf7']:['#fdfdfb','#e3e3da','#d1d0c6'])),'#92948b',3);
   if(on){rect(x+1,yy+1,ww-3,2,'#f3a931');rect(x+1,y+h-2,ww-3,2,'#fcfcf7')}
   if(!alto)dibujo(id,x+17,(y+h+yy)/2,.61,m);
   centro(label,x+ww/2+(alto?0:13),(y+h+yy)/2,12,ok?m.texto:'#858784',false,ww-(alto?6:35))
  }
  x+=ww
 });
 if(!alto){
  const fin=w-espacio;
  if(!b){
   if(bajo&&((importando(s)&&s.estado!=='copiando')||s.prestado))centro(s.prestado?s.prestado.aparato:'En pausa',(x+fin-156)/2,y+22,11,m.sec,true,fin-162-x);
   emblema(m,fin-136,y+21,.8);t(m.nombre,fin-115,y+21,23,'#087947',false,106)
  }else{
   medidor(s,fin-175,y+22,54,true);
   if(bajo&&s.prestado)centro(s.prestado.aparato,fin-56,y+22,12,'#fff',true,105);
   else{emblema(m,fin-97,y+22,.79);t(m.nombre,fin-74,y+21,19,'#d2e7fc',true,65)}
  }
 }
}

function placa(m,x,y,w,h,txt,detalle=''){
 const b=m.id==='b';
 caja(x,y,w,h,V(y,h,...m.activo),m.linea,b?1:0);
 if(!b){
  rect(x+2,y+1,w-4,1,'white');
  punto(x+9,y+h/2,3.5,V(y+6,8,'#fffdee','#f3c157'),'#cb9e30',.7)
 }
 if(!b&&!detalle)centro(txt,x+w/2,y+h/2,12,m.texto,true,w-31);
 else t(txt,x+(b?8:19),y+h/2,12,m.texto,true,w-(detalle?112:15));
 if(detalle)der(detalle,x+w-9,y+h/2,11.5,m.sec,false,96)
}
function pantallaA(m,s,x,y,w,h){
 const {nivel,graves,medios,agudos}=s.niveles;
 const pos=Math.max(0,MOD.comun.familias[0].indexOf(s.patron)-1);
 const bandas=m.bandas;
 const p=caja(x,y,w,h,V(y,h,'#071809','#06100a','#111f17'));
 cortar(p,()=>{
  const u=Math.max(3,Math.round(w/70)),paso=Math.max(3,Math.round(h/43)),n=Math.floor((w-12)/u),base=y+h*.88;
  for(let i=0;i<n;i+=4)rect(x+6+i*u,y,1,h,'#1b3824');
  for(let i=base;i>y;i-=paso*4)rect(x,i,w,1,'#234932');
  guardar(()=>{
   g.globalCompositeOperation='lighter';
   [graves,medios,agudos].forEach((a,i)=>{
    const px=x+w*(.16+i*.34),r=w*.39;
    g.globalAlpha=limite(a*nivel);
    punto(px,base-h*.23,r,R(px,base-h*.23,r,'#71fa3973','#43cf1400'))
   })
  });
  for(let j=0;j<n;j++){
   const a=j/(n-1),amp=a<.5?graves+2*a*(medios-graves):medios+(2*a-1)*(agudos-medios);
   const u0=a*(27+pos*7)+s.tiempo*.7+pos,onda=.69+.17*Math.sin(u0)+.1*Math.cos(u0*2.47)+.09*Math.sin(u0*5);
   if(s.patron==='SEDA'||s.patron==='TRENZA'){
    const filamentos=s.patron==='SEDA'?1:3;
    for(let v=0;v<filamentos;v++){
     const fase=u0*(.38+v*.095)+v*TAU/3,altura=h*.48-amp*h*.32*(Math.sin(fase)+.17*Math.sin(u0*2+v));
     rect(x+6+j*u,y+Math.round(altura/paso)*paso,u-1,paso-1,bandas[v+1])
    }
    continue
   }
   const max=h*.79/paso,k=Math.round(max*limite(amp*onda*(.86+nivel*.42))),X=x+6+j*u;
   for(let i=0;i<k;i++){
    const f=i/max;
    rect(X,base-i*paso,u-1,paso-1,bandas[f>.8?4:f>.68?3:f>.47?2:f>.26?1:0])
   }
   if(k){rect(X,base-k*paso-3,u-1,1.8,'#ffe893');rect(X,base+5,u-1,Math.min(h*.095,k*.72),'#70ff6736')}
  }
  rect(x,base+paso,w,1,'#548749');
  rect(x,y,w,h*.35,V(y,h*.35,'#90ff9c11','#f9fff100'))
 })
}
function plasma(m,s,x,y,w,h){
 const {nivel,graves,medios,agudos}=s.niveles;
 const indice=Math.max(0,MOD.comun.familias.flatMap(f=>f.slice(1)).indexOf(s.patron));
 const paso=s.tiempo*.66+indice*.86,brillo=limite(nivel);
 const p=caja(x,y,w,h,V(y,h,'#061137','#020717','#100629','#06132c'));
 cortar(p,()=>{
  en(x,y,1,()=>{
   guardar(()=>{
    g.globalCompositeOperation='lighter';
    for(const [a,b,k,c] of [[.19,.65,graves,'#063a84'],[.48,.52,medios,'#310967'],[.77,.34,agudos,'#66103b']]){
     g.globalAlpha=.37+.62*limite(k);
     punto(w*a,h*b,h*.85,R(w*a,h*b,h*.85,c,'#01000600'))
    }
    let sem=921;
    for(let i=0;i<302;i++){
     sem=sem*16807%2147483647;const u=sem%w;sem=sem*16807%2147483647;
     rect(u,sem%h,i%11?1:1.5,i%11?1:1.5,i%4?'#8cd7ff45':'#ffcffc77')
    }
    // Tres haces en planos distintos. Grave abre el abanico, medio curva, agudo ilumina los hilos.
    for(let j=0;j<3;j++){
     const c=m.plasma[(j+indice)%3];
     const fuerza=[graves,medios,agudos][j];
     for(let i=0;i<=44;i++){
      const f=i/44,r=f-.5,P=new Path2D();
      for(let a=-2;a<=w+3;a+=2){
       const u=a/w,d=u*TAU,b=d*(1.56+indice*.19)+paso+j*(indice===4? .32:1.87);
       const v=Math.sin(b+.94*r)*(24+graves*16)+Math.cos(2.1*d+r*2+j+paso*.5)*(6+medios*13);
       const n=Math.sin(d*3.4+paso*.73+j*.5)*(9+fuerza*18)*r;
       const py=h*.51+(v+n+Math.sin(d*1.15+j*2.6)*r*36)*h/191;
       if(a===-2)P.moveTo(a,py);else P.lineTo(a,py)
      }
      g.globalAlpha=(.35+brillo*.65)*(i%11===0? .54:.15);
      trazo(P,null,c,i%11===0?1:.64);
      if(i===22){
       g.globalAlpha=.16+.23*brillo;trazo(P,null,'#feffff',1.24);
       g.globalAlpha=.063;trazo(P,null,c,11)
      }
     }
    }
   });
   for(let a=0;a<h;a+=2)rect(0,a,w,1,'#0214271f');
   rect(0,0,w,15,V(0,15,'#000613af','#00061300'));
   rect(0,h-24,w,24,V(h-24,24,'#00061300','#00061382'));
   // Indicador de expansión, parte del mismo control que toda la pantalla.
   if(!s.noche&&!s.mesa&&!['ampliado','patrones'].includes(s.estado))en(w-19,18,.85,()=>ruta('M-10 -4V-10H-4M4 -10H10V-4M10 4V10H4M-4 10H-10V4',null,'#cde7ffbb',1.7))
  })
 });
 bisel(x-1,y-1,w+2,h+2,true)
}

function visual(m,s,x,y,w,h){
 if(m.id==='a')pantallaA(m,s,x,y,w,h);
 else plasma(m,s,x,y,w,h)
}
// Un visual dentro de una zona viva ya registrada (la última): el monitor entero con su placa y su marco, o la
// tarjeta entera de una miniatura, para que ninguna orilla de su dibujo cruce la orilla de la zona (Skia redondea
// distinto lo que corta un recorte). En 'marco' no se pinta: su zona se borra. En la pasada viva va sin el recorte
// de la zona (se recorta solo a su rectángulo) y solo en la pasada cuyo rectángulo contiene la zona entera.
function pintaVisual(m,s,x,y,w,h){
 if(callado||modo==='marco')return;
 if(modo==='vivo'&&filtro){
  const [x0,y0,x1,y1]=entero(ultima);
  if(x0<filtro.x||y0<filtro.y||x1>filtro.x+filtro.w||y1>filtro.y+filtro.h)return
 }
 visual(m,s,x,y,w,h)
}
function filasInfo(m,s,x,y,w,h){
 const n=s.estante.filter(ocupado).length,nt=s.estante.reduce((a,r)=>a+cuantos(r.pistas),0);
 const items=s.estante.flatMap(r=>Array.isArray(r.pistas)?r.pistas:[]);
 const tipos=items.length===nt?Array.from(new Set(items.map(tipo))).filter(k=>k!=='—'):[];
 caja(x,y,w,h,'#fff',m.linea);
 placa(m,x,y,w,21,m.bloque);
 const filas=[['Audio',nt],...tipos.map(k=>[k,items.filter(p=>tipo(p)===k).length])];
 filas.slice(0,Math.floor((h-22)/21)).forEach(([label,v],i)=>{
  const c=y+33+21*i;
  if(!i)rect(x+1,c-10,w-2,21,'#e7f3ff');
  papel(x+13,c,.46,i?'#2590db':'#0e65aa');
  t(label+' ('+v+')',x+27,c,12,m.texto,!i,w-34)
 })
}
function ventanaVisual(m,s,x,y,w,h,simple=false){
 const placaA=m.id==='a'&&!simple&&h>=180,reserva=placaA&&h>315?92:0;
 area('ampliar-visual',x,y,w,h-(m.id==='a'&&!simple&&h>315?92:0));
 if(vivo('visual',x,y,w,h-reserva)){
  if(placaA){
   dentro(()=>placa(m,x,y,w,22,m.control,s.patron));
   pintaVisual(m,s,x+1,y+23,w-2,h-25-reserva);
   dentro(()=>bisel(x,y+22,w,h-22-reserva,true))
  }else{
   pintaVisual(m,s,x+1,y+1,w-2,h-2);dentro(()=>bisel(x,y,w,h,true))
  }
 }
 if(reserva&&modo!=='vivo')filasInfo(m,s,x,y+h-90,w,90)
}
function lista(m,s,x,y,w,h,baja=false){
 const b=m.id==='b',actual=s.indice;
 caja(x,y,w,h,m.colores[0],m.linea);
 const alto=baja?0:b?25:44,col=baja?2:1;
 const anch=(w-2)/col,disponibleY=h-alto-2;
 const rh=baja?Math.floor(disponibleY/3):Math.min(30,Math.floor(disponibleY/6));
 const visibles=Math.max(1,Math.floor(disponibleY/rh))*col;
 // (s.desde, opcional: la primera fila a la vista cuando el producto desplaza la lista; sin él, la de la lámina)
 const desde=Math.max(0,Math.min(Number.isInteger(s.desde)?s.desde:actual-2,s.pistas.length-visibles));
 const estrecha=w<430,posiciones=estrecha?[0,44,w-226,w-181,w-112,w-49,w]:[0,46,w-274,w-217,w-145,w-62,w];
 if(!baja){
  const n=cuenta(s.pistas.length)+tiempoTotal(s.pistas);
  caja(x+1,y+1,w-2,alto,V(y,alto,...(b?['#fff','#e0ebf8']:['#fff','#edece1'])),m.linea);
  t(m.lista,x+9,y+12,12,m.texto,true,w-133);der(n,x+w-8,y+12,11.5,m.sec,false,116);
  if(!b)m.campos.forEach((tag,i)=>{
   const xx=x+posiciones[i],ancho=posiciones[i+1]-posiciones[i];
   area('orden-'+i,xx,y,ancho,44);
   rect(xx,y+22,ancho,22,V(y+22,22,'#fafafa','#e4e4d9'));bisel(xx,y+22,ancho,22);
   centro(tag,xx+ancho/2-(i===0?5:0),y+33,11.5,m.texto,i===1,ancho-6);
   if(i===0)triangulo(xx+34,y+33,-1,m.texto,2.7)
  })
 }
 area('lista',x,y+alto,w,h-alto);
 s.pistas.slice(desde,desde+visibles).forEach((p,j)=>{
  const i=j+desde,on=i===actual,Y=y+alto+1+(j%(visibles/col))*rh,X=x+1+Math.floor(j/(visibles/col))*anch;
  const cy=Y+rh/2,c=on?'#fff':m.texto;
  rect(X,Y,anch,rh,on?m.elegida:m.colores[j%2]);
  if(on)foco(X+1,Y+1,anch-2,rh-2,'#29374c');
  if(on&&estaSonando(s))altavoz(X+17,cy,'#fff');else centro(dos(i+1),X+17,cy,11.5,on?c:m.sec);
  if(!b&&!baja){
   if(!estrecha)papel(X+59,cy,.5,'#226593');
   const dx=estrecha?49:76;
   t(p.titulo,X+dx,cy,12.5,c,on,posiciones[2]-dx-4);
   centro(tipo(p),X+(posiciones[2]+posiciones[3])/2,cy,12,c,false,42);
   der(tam(p.bytes),X+posiciones[4]-8,cy,11.5,c,false,66);
   der(duracion(p.duracion),X+posiciones[5]-13,cy,12,c,false,67);
   der(tasa(p),X+anch-9,cy,12,c,false,46)
  }else{
   papel(X+42,cy,.51,'#155e97');
   t(p.titulo,X+59,cy,12.5,c,on,anch-(baja?120:176));
   if(!baja)der(tasa(p)==='—'?'—':tasa(p)+' kbps',X+anch-62,cy,11,on?c:m.sec,false,51);
   der(duracion(p.duracion),X+anch-9,cy,12,c,false,50);
   if(baja&&j>=3)rect(X,Y,1,rh,m.linea)
  }
 })
}
function actualVista(m,s,l){
 const {x,y,w,h,vertical,bajo}=l,parcial=modo==='vivo';
 if(vertical){
  const alto=237;
  ventanaVisual(m,s,x,y,w,h-alto-5);
  if(!parcial)lista(m,s,x,y+h-alto,w,alto)
 }else{
  const izq=Math.round(w*(bajo?m.anchoBajo:m.anchoVisual));
  ventanaVisual(m,s,x,y,izq,h,bajo);
  if(!parcial)lista(m,s,x+izq+5,y,w-izq-5,h,bajo)
 }
}

function franjas(m,x,y,w,h){
 caja(x,y,w,h,'#fff',m.linea);
 const b=m.id==='b';
 rect(x+1,y+1,w-2,20,V(y+1,20,...(b?['#fff','#d8e9fc','#c5d9f2']:['#fff','#f1f1e9','#ddded4'])));
 rect(x,y+21,w,1,m.linea)
}

function arbol(m,s,x,y,w,h){
 franjas(m,x,y,w,h);t(m.bloque,x+9,y+11,12,m.texto,true,w-19);
 const titulos=['Todas','Con música','Vacías','En uso'];
 const totales=[s.estante.length,s.estante.filter(ocupado).length,s.estante.filter(r=>!ocupado(r)).length,s.estante.filter(r=>r.enUso).length];
 guardar(()=>{
  g.setLineDash([1,2]);linea(x+18.5,y+48,x+18.5,y+176,'#6e8494');
  for(let j=1;j<4;j++)linea(x+18,y+44+j*44,x+40,y+44+j*44,'#6e8494')
 });
 titulos.forEach((tit,i)=>{
  const Y=y+22+i*44,cy=Y+22;
  area('grupo-'+i,x,Y,w,44,totales[i]>0);
  if(i)carpeta(x+45,cy,.52,i===2,i===1);
  else{rect(x+4,Y+5,w-8,34,'#c8e4ff');dibujo('biblioteca',x+19,cy,.63,m)}
  t(tit+' ('+totales[i]+')',x+(i?62:43),cy,12,totales[i]?m.texto:'#5b6b80',!i,w-73)
 })
}
function lateral(m,s,x,y,w,h){
 if(m.id==='b'){arbol(m,s,x,y,w,h);return}
 const arriba=Math.min(111,h-95);
 filasInfo(m,s,x,y,w,arriba);
 const Y=y+arriba+4;
 caja(x,Y,w,h-arriba-4,'white',m.linea);
 placa(m,x,Y,w,22,'Carpetas');
 let n=s.estante.filter(ocupado).length;
 [['Todas',s.estante.length],['Con música',n],['Vacías',s.estante.length-n]].forEach(([k,a],i)=>{
  const yy=Y+34+22*i;
  carpeta(x+15,yy,.5,i===2,!i);
  t(k+' ('+a+')',x+30,yy,12,m.texto,false,w-39)
 })
}
function sinArchivos(m,s,l){
 const b=m.id==='b',{vertical,bajo}=l;
 let {x,y,w,h}=l;
 if(!bajo&&!vertical){
  lateral(m,s,x,y,m.izq,h);
  x+=m.izq+5;w-=m.izq+5
 }
 if(vertical){
  if(b)arbol(m,s,x,y,w,201);else lateral(m,s,x,y,w,201);
  y+=206;h-=206
 }
 caja(x,y,w,h,b?'#f0f5fc':'#fff',m.linea);
 if(!bajo){
  placa(m,x,y,w,23,b?'Biblioteca':m.lista,'0 pistas');
  if(!b)for(let j=0;j<Math.floor((h-25)/44);j++)rect(x+1,y+25+44*j,w-2,22,'#f3f9ff')
 }
 const cy=y+h/2+(bajo?0:9),cx=x+w/2;
 en(cx-103,cy,bajo? .69:1,()=>{
  oval(-1,32,44,6,R(0,32,47,'#08250c38','#0e200400'));
  if(b){
   en(-9,-7,1,()=>{g.rotate(-.21);papel(-4,-9,1.49,'#177ed1')});
   en(10,-11,1,()=>{g.rotate(.12);papel(2,-4,1.51,'#68a614')})
  }else{
   punto(6,-9,26,V(-34,52,'#739daa','#f4ffe4','#d4b9f1','#6d97af','#fbffd8'),'#8a9695');
   punto(6,-9,7,'#f6f9fa','#889597')
  }
  carpeta(-7,8,2,false,true);flechon(25,6,1.16,!b)
 });
 centro('Carpeta 01 · Vacía',cx+43,cy-20,14,m.texto,true,188);
 accion(m,cx-44,cy-3,174,'archivos',MOD.comun.archivo,'abrir',true)
}
function estante(m,s,l){
 let {x,y,w,h,bajo,vertical}=l;
 const b=m.id==='b',sel=s.estante.find(r=>r.lugar===s.seleccion)||s.estante[0],llenas=s.estante.filter(ocupado).length;
 if(!bajo&&!vertical){
  lateral(m,s,x,y,m.izq,h);x+=m.izq+5;w-=m.izq+5
 }
 const alto=bajo?0:vertical?30:Math.min(33,h-176),by=y+h-44;
 const col=bajo?(w-190)/2:vertical?w:w/2,filas=vertical?6:3;
 const paso=bajo?44:Math.floor((h-alto-44)/filas);
 caja(x,y,w,h,'#fff',m.linea);
 if(!bajo)placa(m,x,y,w,alto,'Biblioteca',llenas+' de 6 con música');
 s.estante.forEach((r,j)=>{
  const xx=x+Math.floor(j/filas)*col,yy=y+alto+(j%filas)*paso,on=r===sel,cy=yy+paso/2;
  const vacia=!ocupado(r),c=on?'#fff':m.texto,d=on?'#eaf9ff':m.sec;
  area('carpeta-'+dos(r.lugar),xx,yy,col,paso);
  rect(xx+1,yy+1,col-2,paso-1,on?m.elegida:m.colores[j%2]);
  if(on)foco(xx+3,yy+3,col-6,paso-6,'#173e62');
  carpeta(xx+23,cy,vertical? .94:.72,vacia,on||r.enUso);
  t(dos(r.lugar),xx+44,cy,11.5,d,true,20);
  t(vacia?'Vacía':r.titulo,xx+68,cy-(vacia?0:8),12.5,c,on||r.enUso,col-133);
  if(!vacia)t(cuenta(cuantos(r.pistas))+'   ·   '+tam(r.bytes),xx+68,cy+9,11,d,false,col-113);
  if(r.enUso)der('En uso',xx+col-8,cy,11,on?c:b?'#1457be':'#227023',true,50)
 });
 const botones=ocupado(sel)?[['editar',MOD.comun.editar,'editar'],['archivos',MOD.comun.archivo,'abrir'],['abrir-seleccion',MOD.comun.abrir,'biblioteca']]:[['archivos',MOD.comun.archivo,'abrir']];
 const anchoBotones=vertical?[84,141,w-225]:[93,145,155];
 if(!bajo){
  rect(x,by,w,44,V(by,44,...(b?['#f5f8ff','#ccdaee']:['#f8f8ee','#e3e1d5'])));
  if(!vertical)t('Carpeta '+dos(sel.lugar),x+11,by+22,12,m.sec,true,w-409)
 }
 let pos=x+w-(botones.length===1?166:vertical?w:393);
 botones.forEach(([id,et,ico],i)=>{
  const ancho=bajo?182:botones.length===1?166:anchoBotones[i];
  accion(m,bajo?x+w-186:pos,bajo?y+44*i:by,ancho,id,et,ico,i===botones.length-1);
  pos+=ancho
 })
}
function editar(m,s,l){
 const {x,y,w,h,bajo,vertical}=l,r=s.estante.find(a=>a.lugar===s.seleccion)||s.estante[0];
 const pistas=Array.isArray(r.pistas)&&r.pistas.length?r.pistas:s.pistas;
 const sel=Math.min(1,pistas.length-1);
 caja(x,y,w,h,'#fff',m.linea);
 let ax=x+5,ay=y+(bajo?0:27),aw=w-10;
 if(!bajo)placa(m,x,y,w,25,'Editar carpeta '+dos(r.lugar),cuenta(pistas.length));
 if(bajo)aw=282;
 area('titulo',ax,ay,aw,44);
 t('Título',ax+4,ay+22,12,m.texto,true,42);
 caja(ax+53,ay+6,aw-57,32,'#fff','#8398a8',1);bisel(ax+54,ay+7,aw-59,30,true);
 t(r.titulo,ax+61,ay+22,13,m.texto,false,aw-101);
 dibujo('editar',ax+aw-21,ay+22,.5,m);
 let X=bajo?ax+291:ax,Y=bajo?ay:ay+44;
 const ancho=bajo?w-449:vertical?aw:aw-171,alto=bajo?h-2:vertical?h-203:h-115;
 const paso=Math.min(42,Math.floor((alto-2)/3));
 caja(X,Y,ancho,alto,'white',m.linea);area('lista',X,Y,ancho,alto);
 pistas.slice(0,Math.floor((alto-2)/paso)).forEach((p,i)=>{
  const yy=Y+1+i*paso,c=i===sel?'white':m.texto;
  rect(X+1,yy,ancho-2,paso,i===sel?m.elegida:m.colores[i%2]);
  t(dos(i+1),X+10,yy+paso/2,11.5,c);
  papel(X+43,yy+paso/2,.5);t(p.titulo,X+60,yy+paso/2,12,c,i===sel,ancho-125);
  der(duracion(p.duracion),X+ancho-10,yy+paso/2,11.5,c)
 });
 const bx=bajo?ax:vertical?ax:X+ancho+5,by=bajo?ay+44:vertical?Y+alto:Y,bw=bajo?aw:vertical?aw:161;
 accion(m,bx,by,bw/2,'subir','Subir');accion(m,bx+bw/2,by,bw/2,'bajar','Bajar');
 if(!bajo)accion(m,bx,by+44,bw,'quitar-pista','Quitar pista');
 else{
  accion(m,x+w-147,y+22,145,'quitar-pista','Quitar pista');
  accion(m,x+w-147,y+66,145,'quitar-carpeta','Quitar carpeta')
 }
 const sy=y+h-44;
 if(!bajo)accion(m,ax,sy,vertical?124:148,'quitar-carpeta','Quitar carpeta');
 accion(m,bajo?ax:x+w-246,sy,bajo?125:110,'cancelar','Cancelar');
 accion(m,bajo?ax+125:x+w-136,sy,bajo?151:136,'guardar','Guardar','ok',true)
}

function progreso(m,x,y,w,h,f){
 caja(x,y,w,h,'#f6f7f4','#99a0a9',1);bisel(x+1,y+1,w-2,h-2,true);
 if(f>0){
  const ancho=Math.round((w-4)*limite(f));
  rect(x+2,y+2,ancho,h-4,V(y+2,h-4,...(f===1&&m.id==='b'?MOD.comun.listo:m.progreso)));
  rect(x+2,y+2,ancho,1,'#ffffff88')
 }
}
function espera(m,x,y,w,h){
 // Trama uniforme en todo el carril: se desconoce la fracción de la escritura.
 const p=caja(x,y,w,h,V(y,h,'#b6b9b5','#fff','#dee5ed'),m.linea,1);
 cortar(p,()=>{for(let j=x-h;j<x+w;j+=7)linea(j,y+h,j+h,y,m.id==='b'?'#738dab73':'#8e928270',2)});
 bisel(x,y,w,h,true)
}
function lecturas(s,lote,total){
 let cursor=null;
 if(total>0&&Number.isFinite(s.fraccionLeida))cursor=total*limite(s.fraccionLeida);
 else if(total>0&&s.avance&&Number.isFinite(s.avance.fraccion)){
  const a=s.avance,n=Number.isInteger(a.archivo)?a.archivo:lote.findIndex(p=>p===a.archivo||a.archivo!=null&&(p.archivo===a.archivo||p.titulo===a.archivo));
  if(n>=0&&n<lote.length)cursor=suma(lote.slice(0,n),'bytes')+limite(a.fraccion)*lote[n].bytes
 }
 let inicio=0;
 return {global:cursor==null?null:cursor/total,filas:lote.map(p=>{
  const n=cursor==null||!p.bytes?null:limite((cursor-inicio)/p.bytes);
  inicio+=p.bytes||0;
  return {p,n}
 })}
}
const porcentaje=f=>f==null?'—':Math.floor(f*100+1e-7)+' %';
function leyendo(m,s,l){
 let {x,y,w,h,vertical,bajo}=l;
 const b=m.id==='b',lote=s.lote||s.pistas,bytes=suma(lote,'bytes'),estado=lecturas(s,lote,bytes);
 if(!b&&!bajo){
  const alto=vertical?121:65;
  caja(x,y,w,alto,'#fff',m.linea);
  placa(m,x,y,w,22,m.lista,cuenta(s.pistas.length));
  const i0=vertical?Math.max(0,s.indice-1):Math.max(0,s.indice);
  s.pistas.slice(i0,i0+(vertical?3:1)).forEach((p,i)=>{
   const Y=y+23+i*29,on=i+i0===s.indice;
   rect(x+1,Y,w-2,29,on?'#c9e9ff':'white');
   papel(x+21,Y+15,.49);
   t(p.titulo,x+40,Y+15,12,m.texto,on,w-164);der(duracion(p.duracion),x+w-13,Y+15,12,m.sec)
  });
  y+=alto+3;h-=alto+3
 }
 const cab=bajo?26:vertical?74:b?56:33;
 caja(x,y,w,h,m.colores[0],m.linea);
 rect(x+1,y+1,w-2,cab-1,V(y,cab,...(b?['#fff','#e3ecf6']:['#f7f6ee','#e4e2d4'])));
 const textY=y+(vertical?16:b&&!bajo?15:cab/2);
 dibujo('copiar',x+17,textY,.54,m);
 const nom='Leyendo '+lote.length+(lote.length===1?' archivo':' archivos');
 t(nom+'  ·  Carpeta '+dos(s.seleccion),x+36,textY,12,m.texto,true,vertical?w-46:w-218);
 der(tam(bytes)+'   ·   '+porcentaje(estado.global),x+w-11,vertical?y+43:textY,12,m.texto,true,155);
 if(vertical||b&&!bajo)progreso(m,x+10,y+cab-20,w-20,14,estado.global);
 const Y=y+cab,cols=vertical?[0,w-239,w-176,w-104,w-40,w]:[0,w*.35,w*.49,w*.66,w*.91,w];
 franjas(m,x,Y,w,h-cab);
 MOD.comun.estado.forEach((label,i)=>{
  if(i)bisel(x+cols[i],Y+3,2,16,true);
  centro(label,x+(cols[i]+cols[i+1])/2,Y+11,11.5,m.texto,true,cols[i+1]-cols[i]-6)
 });
 const rh=Math.min(vertical?40:30,Math.floor((h-cab-23)/4)),cap=Math.floor((h-cab-23)/rh);
 const inicio=Math.max(0,Math.min(estado.filas.findIndex(r=>r.n>0&&r.n<1)-1,lote.length-cap));
 estado.filas.slice(inicio,inicio+cap).forEach(({p,n},i)=>{
  const yy=Y+22+rh*i,cy=yy+rh/2,ahora=n>0&&n<1;
  rect(x+1,yy,w-2,rh,ahora?'#d1eaff':m.colores[i%2]);
  if(n===1)dibujo('ok',x+12,cy,.42,m);
  else if(ahora)flechon(x+12,cy,.45,!b);
  else papel(x+12,cy,.41,'#909699');
  t(p.archivo||p.titulo,x+25,cy,11.5,m.texto,ahora,cols[1]-30);
  der(tam(p.bytes),x+cols[2]-6,cy,11.5,m.texto,false,cols[2]-cols[1]-8);
  t(n==null?'—':n===1?'Leído':ahora?'Leyendo…':'En espera',x+cols[2]+6,cy,11.5,n===1?'#17651a':m.texto,ahora,cols[3]-cols[2]-10);
  progreso(m,x+cols[3]+5,cy-7,cols[4]-cols[3]-11,14,n);
  der(porcentaje(n),x+w-5,cy,11.5,m.texto,true,w-cols[4]-7)
 })
}
function proceso(m,s,l){
 if(s.estado==='leyendo')return leyendo(m,s,l);
 const {x,y,w,h,bajo,vertical}=l;
 const lote=s.lote||s.pistas,r=s.estante.find(p=>p.lugar===s.seleccion),anterior=ocupado(r),fallo=s.estado==='error';
 // (s.puede, opcional: las teclas que la entrada admite de verdad; sin él, las deduce como la lámina)
 const copia=s.estado==='copiando',hayCupo=s.puede?!!s.puede.guardar:!s.motivo,session=s.puede?!!s.puede.sesion:!anterior||r.temporal;
 const peso=tam(s.bytesCopia??suma(lote,'bytes')),numero=dos(s.seleccion);
 caja(x,y,w,h,V(y,h,'#fff',m.colores[1]),m.linea);
 const alto=bajo?0:26;
 if(alto)placa(m,x,y,w,alto,m.transferencia,'Carpeta '+numero);
 const cx=x+w/2,cy=y+(h+alto)/2;
 if(copia){
  const dx=vertical?0:-173;
  en(cx+dx,cy-(vertical?109:0),vertical?1.42:1,()=>{
   papel(-34,-4,1.12);en(0,0,1,()=>{g.rotate(-PI/2);flechon(0,0,.79,m.id==='a')});
   carpeta(35,0,1.1,false,true)
  });
  const u=cx+(vertical?0:60);
  centro('Copiando '+peso+' al teléfono',u,cy-29,15,m.texto,true,Math.min(w-21,360));
  espera(m,u-151,cy-6,302,16);
  centro('Carpeta '+numero+'   ·   '+cuenta(lote.length)+'   ·   No cierres',u,cy+31,12,m.sec,false,307);
  return
 }
 const aviso=fallo?'NO SE GUARDÓ LA COPIA':s.motivo||(anterior?'REEMPLAZAR CARPETA '+numero:'GUARDAR EN LA CARPETA '+numero);
 const acciones=[];
 if(!fallo&&hayCupo)acciones.push(['guardar-copia',anterior?'REEMPLAZAR':'GUARDAR COPIA',true]);
 if(session)acciones.push(['esta-sesion',anterior?'REEMPLAZAR ESTA SESIÓN':'ESTA SESIÓN',false]);
 acciones.push(['elegir-menos','ELEGIR MENOS',false]);
 if(fallo)acciones.push(['volver','VOLVER',false]);
 const bot=vertical?acciones.length*46:44;
 const altoInfo=Math.min(h-alto-bot,vertical?267:132),fila=vertical?24:bajo?16:20;
 const inicio=cy-(altoInfo+bot)/2,tx=vertical?cx:cx+35;
 const n=fallo||s.motivo?'Tus carpetas siguen intactas.':anterior?'Se reemplazará «'+r.titulo+'» solo si termina la copia.':'Hasta '+(s.limite??50)+' MiB por pista. Se reservan 100 MiB para el carrete.';
 const contenido=[aviso,(lote[0]?.titulo||'Carpeta '+numero)+'   ·   '+cuenta(lote.length)+'   ·   '+peso,n];
 if(session)contenido.push('Esta sesión se pierde al cerrar o recargar.');
 if(!vertical)dibujo(fallo||s.motivo?'biblioteca':'copiar',cx-235,inicio+altoInfo/2,bajo?1:1.76,m);
 else dibujo('copiar',cx,inicio+51,2.15,m);
 const centroY=inicio+altoInfo/2+(vertical?48:0);
 contenido.forEach((et,i)=>centro(et,tx,centroY+(i-(contenido.length-1)/2)*fila,i?12:14,
  i?m.texto:fallo||s.motivo?'#aa3315':m.texto,i<2,vertical?w-20:475));
 const ancho=acciones.length===2?207:170;
 acciones.forEach(([id,label,primaria],i)=>{
  accion(m,vertical?cx-146:cx-acciones.length*ancho/2+i*ancho,inicio+altoInfo+(vertical?46*i:0),vertical?292:ancho,id,label,'',primaria)
 })
}

function niveles(s,x,y,w,oscuro=false){
 const c=oscuro?'#e7f9ff':'#263e1c',color=oscuro?'#1cc8ff':'#087928';
 const paso=Math.floor(w/3);
 ['graves','medios','agudos'].forEach((k,i)=>{
  const X=x+i*paso;
  for(let a=0;a<5;a++)rect(X+a*3,y-3*a,2.5,4+3*a,a<Math.round(limite(s.niveles[k])*5)?color:oscuro?'#42566c':'#b4bcaf');
  centro(['G','M','A'][i],X+7,y+10,9,c,true)
 })
}
// Medidor G · M · A como zona viva: barras de y−12 a y+4 y letra con base en y+13, con margen.
function medidor(s,x,y,w,oscuro){if(vivo('medidor',x-2,y-14,2*Math.floor(w/3)+18,31))niveles(s,x,y,w,oscuro)}
function simboloTransporte(s,m,x,y,w,h,id,principal){
 const b=m.id==='b',hay=!!s.pistas.length,activo=hay&&(id!=='sig'||s.indice<s.pistas.length-1);
 area(id,x,y,w,h,activo);
 const u=x+w/2,v=y+h/2;
 if(!b){
  const color=activo?'#0e0e0e':'#a3a3a1';
  glifo(id,u,v+1,.81,'white');glifo(id,u,v,.81,color);
  return
 }
 if(principal){
  const r=Math.min(h/2-2,22);
  punto(u,v,r+1.7,V(v-r,r*2,'#010712','#596379','#060a13'),'#566273');
  punto(u,v,r,V(v-r,2*r,...(activo?['#a2c8ff','#2051c0','#1447ae','#03cbff']:['#b7c4ce','#64778f','#4a5969','#8198a7'])),'#070e23');
  oval(u,v-r*.42,r*.81,r*.45,V(v-r,r,'#fff9','#fff0'))
 }else if(id!=='alto'){
  caja(x,y+h/2-12,w,25,V(v-12,24,'#b7c4d6',[.48,'#445e80'],[.52,'#111b28'],'#262e3b'),'#060a1b',4)
 }
 const c=activo?'#f9ffff':'#8999ac';
 if(id==='ant'||id==='sig'){
  en(u,v,1,()=>{if(id==='ant')g.scale(-1,1);ruta('M-11 -6L-2 0L-11 6ZM-2 -6L7 0L-2 6ZM8 -6H11V6H8Z',c)})
 }else glifo(id,u,v,principal?1.14:.77,c)
}
// En la pasada 'vivo' el transporte repite su fondo y solo las piezas vivas: el carril (posición y contador en
// una sola zona, para que la curva del fondo de la piel B no cruce la orilla entre ambos) y el medidor; en la piel
// B también el título, que a su ancho máximo llega al carril. entero: todo, como en MESA.
function transporte(m,s,w,y,h,vertical,entero=false){
 const b=m.id==='b',on=estaSonando(s),hay=!!s.pistas.length,parcial=modo==='vivo'&&!entero;
 const display=s.display||reloj(s.tiempo);
 const estado=on?'Reproduciendo':!hay?'Sin pistas':(s.reproductor??s.estado)==='lista'?'Lista':'En pausa';
 const seek=s.duracion>0&&hay,fr=seek?s.tiempo/s.duracion:0;
 const botonera=(x,Y,hh)=>{
  const orden=b?['alto','ant',on?'pausa':'play','sig']:['ant',on?'pausa':'play','alto','sig'];
  orden.forEach((id,i)=>simboloTransporte(s,m,x+i*44,Y,44,hh,id,id==='pausa'||id==='play'))
 };
 const titulo=(x,cy,ww)=>{
  t(actual(s),x,cy-7,12,b?'white':m.texto,true,ww);
  t(estado,x,cy+8,10.5,b?'#b6d5f4':m.sec,false,ww)
 };
 const posicion=(x,Y,ww,hh,dibuja)=>{
  area('posicion',x,Y,ww,hh,seek);
  if(!dibuja)return;
  const cy=Y+hh/2;
  if(b){
   caja(x+5,cy-4,ww-10,9,'#080e1d','#7a899e',4);
   if(seek){
    rect(x+8,cy-1,(ww-16)*fr,3,'#61c7ff');
    punto(x+8+(ww-16)*fr,cy,5,V(cy-5,10,'white','#2c9ce5','#0259b1'),'#0a1c37')
   }
  }else perilla(m,x+6,cy,ww-12,fr,seek)
 };
 const volumen=(x,Y,ww,hh)=>{
  area('volumen',x,Y,ww,hh);const cy=Y+hh/2;
  altavoz(x+13,cy,b?'#fff':'#2f3e2c');
  if(b)perilla(m,x+30,cy,ww-36,s.volumen,Number.isFinite(s.volumen),true);
  else{
   const r=ww-37;
   en(x+29,cy,1,()=>{
    ruta('M0 6L'+r+' -7V6Z',L(0,r,'#f6fadc','#96c658'),'#68765c');
    if(Number.isFinite(s.volumen))caja((r-7)*s.volumen,-8,8,17,L(0,9,'#70b549','#18814b'),'#13552b',2)
   })
  }
 };
 const relojPista=(x,Y,ww,hh,dibuja)=>{
  area('tiempo-restante',x,Y,ww,hh,seek);
  if(dibuja)centro(display,x+ww/2,Y+hh/2,12.5,b?'#f8fcff':m.texto,true,ww-3)
 };
 if(b){
  rect(0,y,w,h,V(y,h,'#030815','#303e54','#52627a',[.57,'#3d4d62'],[.6,'#111829'],'#040710'));
  rect(0,y,w,1,'#7592b5');
  if(!vertical){
   const cy=y+h*.54;
   ruta('M0 '+cy+'H'+(w*.29)+'q40 0 62 35H0Z','#0006','#040811',1.3);
   ruta('M'+w+' '+cy+'h-43q-33 1 -54 35H'+w+'Z','#0006','#040811',1.3)
  }
 }else{
  rect(0,y,w,h,V(y,h,'#f8f8f2','#edeadf','#e3e0d4'));bisel(0,y,w,h)
 }
 const cy=y+h/2;
 if(vertical){
  medidor(s,6,y+21,55,b);if(!parcial)titulo(66,y+22,105);
  const c=vivo('carril',174,y,w-176,44);posicion(174,y,w-238,44,c);relojPista(w-64,y,62,44,c);
  if(parcial)return;
  botonera(1,y+44,48);
  patron(m,s,178,y+46,136);
  volumen(315,y+44,w-315,48);
  return
 }
 if(b){
  const k=Math.round(w*.44);
  const c=vivo('carril',k-199,y,195,h);
  titulo(10,cy,k-208);posicion(k-199,y,134,h,c);relojPista(k-65,y,61,h,c);
  if(parcial)return;
  caja(k-3,cy-16,181,32,'#080e1b7a','#111722',16);
  botonera(k,y,h);
  volumen(k+180,y,90,h);patron(m,s,k+270,cy-22,w-k-275)
 }else{
  const k=w-180;
  medidor(s,8,cy,60);
  if(!parcial){bisel(70,y+6,2,h-12,true);titulo(80,cy,93)}
  const c=vivo('carril',177,y,k-414,h);posicion(177,y,k-472,h,c);relojPista(k-295,y,58,h,c);
  if(parcial)return;
  patron(m,s,k-237,cy-22,140);
  volumen(k-96,y,94,h);
  caja(k+1,cy-13,174,27,V(cy-13,27,'#dad8cf','#f8f8f4','#eeeae0'),'#a3a299',12);
  botonera(k,y,h)
 }
}
function banco(m,s,l){
 const {x,y,w,h,bajo,vertical}=l,parcial=modo==='vivo';
 const nombres=MOD.comun.familias.flatMap(f=>f.slice(1).map(nombre=>[f[0],nombre]));
 const nx=vertical?2:3,ny=6/nx,alto=bajo?0:26;
 const ww=w/nx,hh=Math.floor((h-alto)/ny);
 // El fondo del banco va también en la pasada viva: asoma en las esquinas redondas de cada tarjeta.
 dentro(()=>caja(x,y,w,h,m.fondo,m.linea));
 if(!parcial&&!bajo)placa(m,x,y,w,alto,'Patrones',s.familia);
 nombres.forEach(([familia,nombre],i)=>{
  const X=x+i%nx*ww,Y=y+alto+Math.floor(i/nx)*hh,on=nombre===s.patron;
  area('patron-'+i,X,Y,ww,hh);
  if(!vivo('visual-'+i,X+2,Y+2,ww-4,hh-4))return;
  dentro(()=>caja(X+2,Y+2,ww-4,hh-4,on?m.elegida:'white',m.linea,2));
  const ancho=bajo?73:ww-14,vh=bajo?hh-14:hh-36;
  pintaVisual(m,{...s,patron:nombre,familia},X+7,Y+7,ancho,vh);
  dentro(()=>centro(familia+'  ·  '+nombre,X+ww/2+(bajo?39:0),Y+(bajo?hh/2:hh-16),11.5,on?'white':m.texto,on,ww-(bajo?93:15)))
 })
}

// Noche mantiene un solo reloj de siete segmentos. MESA cede el ancho de la lista al visual.
function siete(hora,cx,cy,w,c){
 const segmentos=['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg'];
 en(cx-w/2,cy-w*46/246,w/246,()=>{
  const tiras={a:[6,0,40,0],b:[42,4,42,42],c:[42,49,42,87],d:[6,91,40,91],e:[4,49,4,87],f:[4,4,4,42],g:[6,45,40,45]};
  for(const [i,x] of [[0,1],[1,60],[3,139],[4,198]]){
   for(const [k,[u,v,j,l]] of Object.entries(tiras)){
    const on=(segmentos[Number(hora[i])]||'').includes(k);
    linea(x+u,v,x+j,l,on?c:'#8390a51e',6.5)
   }
  }
  punto(120,26,4,c);punto(120,65,4,c)
 })
}
function reposo(m,s,w,h){
 const noche=s.noche||s.estado==='noche',mesa=s.mesa||s.estado==='mesa',sub=s.mesa?.atenuada;
 const tono=m.id==='a'?'#bbf868':'#93d4fe',hora=s.mesa?.hora||s.hora||s.display;
 if(!noche&&!mesa){
  if(vivo('visual',0,0,w,h))pintaVisual(m,s,0,0,w,h);
  area('volver-visual',0,0,w,h);
  return
 }
 if(noche){
  // De noche todo va encima del cuadro tenue: la ventana entera es una sola zona viva.
  if(vivo('noche',0,0,w,h)&&modo!=='marco')dentro(()=>{
   rect(0,0,w,h,'#01020a');
   guardar(()=>{g.globalAlpha=.22;visual(m,{...s,noche:true,niveles:s.residuo||s.niveles},0,0,w,h)});
   const ancho=Math.min(w*.64,h*1.36);
   centro(ubicacion(s),w/2,h/2-ancho*.24-10,14,tono,true,w*.84);
   siete(hora,w/2,h/2,ancho,tono);
   centro(m.nombre,w/2,h/2+ancho*.24+13,13,tono,false,w-12)
  });
  area('despertar',0,0,w,h);
  return
 }
 // En MESA todo va encima del visual o pegado a él (la tecla de reproducir asoma sobre su orilla): la zona viva es
 // la ventana entera y 'marco' queda vacío.
 const alto=w<570?92:h<270?46:m.pie;
 vivo('visual',0,0,w,h);
 pintaVisual(m,s,0,0,w,h-alto);
 dentro(()=>{
 rect(0,0,w,70,V(0,70,'#010717f4','#01071700'));
 emblema(m,24,26,.83);t(actual(s),48,19,14,'white',true,w-176);
 t(ubicacion(s),48,38,12,'#d1e6ec',false,w-182);
 if(m.id==='b'&&w>=570)niveles(s,w-190,25,62,true);
 area('salir-mesa',w-112,0,112,50);
 caja(w-107,8,98,32,'#111a25af','#d4eaf1a8',3);centro('Salir de MESA',w-58,24,11.5,'#fff',true,88);
 area('ampliar-visual',0,51,w,h-alto-52);
 transporte(m,{...s,display:hora},w,h-alto,alto,w<570,true);
 if(sub){
  // El velo deja fuera el contador: su área redondeada, devuelta a coordenadas locales como en la lámina.
  const a=zonas.find(r=>r.id==='tiempo-restante');
  const cubre=new Path2D();cubre.rect(0,0,w,h);
  if(a){
   const inv=g.getTransform().inverse(),p=new DOMPoint(a.x*base.a+base.e,a.y*base.d+base.f).matrixTransform(inv);
   cubre.rect(p.x,p.y,a.w*base.a*inv.a,a.h*base.d*inv.d)
  }
  if(!callado){g.fillStyle='#01030be1';g.fill(cubre,'evenodd')}
 }
 })
}
function programa(m,s,w,h){
 if(s.noche||s.mesa||['noche','mesa','ampliado'].includes(s.estado)){reposo(m,s,w,h);return}
 const bajo=h<MOD.comun.bajo,vertical=w<MOD.comun.vertical;
 const top=bajo?44:m.cab+m.altoTabs;
 const tarea=importando(s)||['biblioteca','editar','patrones'].includes(s.estado);
 const pie=bajo?(tarea&&s.estado!=='copiando'?0:44):vertical?92:m.pie;
 const borde=bajo?2:4;
 const l={x:borde+1,y:top+borde,w:w-2*borde-2,h:h-top-pie-2*borde,bajo,vertical};
 const parcial=modo==='vivo';
 dentro(()=>{rect(0,0,w,h,m.fondo);marcoMod(m,s,w,bajo,vertical)});
 if(s.estado==='vacio'){if(!parcial)sinArchivos(m,s,l)}
 else if(s.estado==='biblioteca'){if(!parcial)estante(m,s,l)}
 else if(s.estado==='editar'){if(!parcial)editar(m,s,l)}
 else if(s.estado==='patrones')banco(m,s,l);
 else if(importando(s)){if(!parcial)proceso(m,s,l)}
 else actualVista(m,s,l);
 if(pie)dentro(()=>transporte(m,s,w,h-pie,pie,vertical))
}

// La vista pequeña se traza con la misma ventana. Nunca registra teclas dentro de otra tecla. La de fábrica la
// pinta el producto, recortada a su rectángulo.
function vista(k,s,x,y,w,h,fabrica){
 const previa=registrar;
 registrar=false;
 try{
  guardar(()=>{
   const t0=g.getTransform();
   g.translate(x,y);g.scale(w/741,h/349);
   cortar(caja(0,0,741,349),()=>{
    if(k!=='f')programa(MOD[k],s,741,349);
    else if(fabrica){g.setTransform(t0);fabrica(g,x,y,w,h)}
   })
  })
 }finally{registrar=previa}
}
function panel(id,ref,w,h,fabrica,insignia){
 const bajo=h<235,vertical=w<570,azul=id==='b';
 const ancho=Math.min(w-24,690),x=Math.round((w-ancho)/2);
 const y=bajo?44:vertical?80:id==='f'?69:73;
 const alto=bajo?h-y-1:vertical?Math.min(h-y-12,498):Math.min(h-y-86,196);
 const title=44,esp=bajo?4:7;
 const cols=vertical?1:3;
 const aw=(ancho-esp*(cols+1))/cols,ah=vertical?(alto-title-esp*4)/3:alto-title-esp*2;
 const f=id==='f',c=azul?'#1e334b':f?'#e4eefc':'#ece9d8',ink=azul?'white':'#142849';
 rect(0,y-1,w,h-y+1,'#09163250');
 sombra(()=>caja(x,y,ancho,alto,c,azul?'#030b19':'#1447a3',5),2,5,'#0d234787');
 const fondo=azul?['#6c85a0','#354358','#151e2c','#0e1423']:['#93caff',[.13,'#307ce1'],'#074fc6','#165cce'];
 caja(x+1,y+1,ancho-2,title-1,V(y,title,...fondo),null,4);
 dibujo('apariencia',x+23,y+22,.75,MOD.a);
 t('Apariencia',x+46,y+22,14,'white',true,ancho-100);
 const cx=x+ancho-22;
 area('cerrar',cx-22,y,44,44);
 caja(cx-14,y+8,28,28,V(y+8,28,'#ffb090','#e86845','#cb3815'),'#fff',4);
 for(const a of [-1,1])linea(cx+5*a,y+17,cx-5*a,y+27,'#fff',2.4);
 ['f','a','b'].forEach((k,i)=>{
  const m=MOD[k],on=id===k,X=x+esp+(vertical?0:i*(aw+esp)),Y=y+title+esp+(vertical?i*(ah+esp):0);
  area('elegir-'+k,X,Y,aw,ah);
  caja(X,Y,aw,ah,on?V(Y,ah,'#d8f3ff','#a8d4ff','#6dacef'):V(Y,ah,...(azul?['#51657d','#334357']:['#fff','#ebedf2'])),on?'#184d96':azul?'#121b26':'#91a2b5',2);
  if(on)foco(X+3,Y+3,aw-6,ah-6,'#1b4479');
  const lado=bajo||vertical;
  const wp=Math.min(aw-(lado?(vertical?119:103):16),(ah-(lado?16:42))*741/349);
  const hp=wp*349/741;
  const u=X+(lado?9:(aw-wp)/2),v=Y+(lado?(ah-hp)/2:8);
  caja(u-2,v-2,wp+4,hp+4,'#d4ddec','#52678b',1);
  vista(k,ref,u,v,wp,hp,fabrica);
  const ox=lado?u+wp+5:X+5,ww=X+aw-ox-5,mid=ox+ww/2;
  const cy=lado?Y+ah/2+13:Y+ah-19;
  const gesto=lado?mid:mid-39;
  if(k==='f'){if(insignia)guardar(()=>insignia(g,gesto,cy-(lado?27:0)))}
  else emblema(m,gesto,cy-(lado?27:0),lado? .64:.56);
  centro(m.nombre,mid+(lado?0:14),cy,lado?12:13,on?'#072a59':ink,on,lado?ww-8:ww-90);
  if(on){
   const px=lado?X+aw-12:X+18,py=lado?Y+12:cy;
   punto(px,py,5.7,'white','#446488');punto(px,py,3.3,'#218143')
  }
 })
}

// ── Entrada ──
// El estado de g se deja como lo dejaría un lienzo recién hecho (lo que la lámina da por supuesto) y todo
// queda recortado a la ventana. Se restaura al salir, también si algo falla.
function preparar(c){
 c.globalAlpha=1;c.globalCompositeOperation='source-over';
 c.shadowColor='rgba(0,0,0,0)';c.shadowBlur=0;c.shadowOffsetX=0;c.shadowOffsetY=0;
 c.setLineDash([]);c.lineDashOffset=0;c.lineWidth=1;c.miterLimit=10;c.lineCap='butt';c.lineJoin='round';
 for(const [k,v] of [['filter','none'],['letterSpacing','0px'],['wordSpacing','0px'],['fontKerning','auto'],['fontStretch','normal'],['fontVariantCaps','normal'],['textRendering','auto'],['direction','ltr']])if(k in c)c[k]=v
}
function medidas(o){
 const ancho=Number(o?.ancho),alto=Number(o?.alto);
 if(!(ancho>0&&alto>0&&Number.isFinite(ancho)&&Number.isFinite(alto)))throw new RangeError('sono-pieles: ancho y alto deben ser positivos');
 const escala=ancho>=1100?4/3:1;
 return {ancho,alto,escala,w:ancho/escala,h:alto/escala}
}
// despues(r) corre ya sin el recorte de la ventana (con la transformación de base) y antes de restaurar.
function entrar(ctx,ancho,alto,f,despues){
 const antes=[g,base,zonas,registrar,huecos,modo,callado,filtro,ultima,limites];
 g=ctx;base=ctx.getTransform();filtro=null;
 ctx.save();
 try{
  preparar(ctx);
  let r;
  ctx.save();
  try{const p=new Path2D();p.rect(0,0,ancho,alto);ctx.clip(p);r=f()}finally{ctx.restore()}
  if(despues)despues(r);
  return r
 }finally{ctx.restore();[g,base,zonas,registrar,huecos,modo,callado,filtro,ultima,limites]=antes}
}
// Zonas a píxeles enteros del dispositivo, siempre hacia fuera (cubren toda orilla a medio píxel) y con un píxel
// de margen, y unidas
// mientras compartan píxeles: quedan rectángulos disjuntos. «puro» dice si el rectángulo es la unión exacta de sus
// zonas; si al unir se tragó algo más (orillas cruzadas, como el visual de MESA y su transporte a densidad
// fraccionaria), la pasada viva lo repinta entero.
// Un píxel más de margen: así ninguna orilla de lo que se dibuja dentro toca el borde del recorte (Skia cambia de
// camino cuando el contorno de un trazo llega al borde del recorte, y sus esquinas redondas varían un nivel). Sin
// salir de los píxeles que toca la ventana (limites): lo de fuera es del producto.
function entero(z){
 const [vx,vy,vX,vY]=limites;
 return [Math.max(vx,Math.floor(z.x0)-1),Math.max(vy,Math.floor(z.y0)-1),Math.min(vX,Math.ceil(z.x1)+1),Math.min(vY,Math.ceil(z.y1)+1)]
}
function unir(l){
 const r=l.map(z=>{const [x,y,X,Y]=entero(z);return {ids:[z.id],x,y,w:X-x,h:Y-y,partes:[[x,y,X,Y]]}});
 for(let i=0;i<r.length;i++)for(let j=i+1;j<r.length;j++){
  const a=r[i],b=r[j];
  if(a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h){
   const x=Math.min(a.x,b.x),y=Math.min(a.y,b.y);
   r[i]={ids:[...a.ids,...b.ids],x,y,w:Math.max(a.x+a.w,b.x+b.w)-x,h:Math.max(a.y+a.h,b.y+b.h)-y,partes:[...a.partes,...b.partes]};
   r.splice(j,1);i=-1;break
  }
 }
 return r.map(z=>({id:z.ids.join('+'),x:z.x,y:z.y,w:z.w,h:z.h,puro:cubre(z.partes)}))
}
function cubre(p){
 if(p.length===1)return true;
 const xs=[...new Set(p.flatMap(q=>[q[0],q[2]]))].sort((a,b)=>a-b),ys=[...new Set(p.flatMap(q=>[q[1],q[3]]))].sort((a,b)=>a-b);
 for(let i=0;i+1<xs.length;i++)for(let j=0;j+1<ys.length;j++){
  const cx=(xs[i]+xs[i+1])/2,cy=(ys[j]+ys[j+1])/2;
  if(!p.some(q=>cx>q[0]&&cx<q[2]&&cy>q[1]&&cy<q[3]))return false
 }
 return true
}
const aVentana=r=>({id:r.id,x:(r.x-base.e)/base.a,y:(r.y-base.f)/base.d,w:r.w/base.a,h:r.h/base.d});
function enDispositivo(f){const t0=g.getTransform();g.setTransform(1,0,0,1,0,0);try{f()}finally{g.setTransform(t0)}}
// En una pasada viva, lo que no es el visual se recorta al rectángulo que se repinta. Fuera de ella no hace nada.
function dentro(f){
 if(modo!=='vivo'||!filtro||callado)return f();
 guardar(()=>{enDispositivo(()=>{const p=new Path2D();p.rect(filtro.x,filtro.y,filtro.w,filtro.h);g.clip(p)});f()})
}
// Resumen de 64 bits de un texto (dos multiplicativos de 32 bits cruzados).
function resumen(t){
 let h1=0xdeadbeef,h2=0x41c6ce57;
 for(let i=0;i<t.length;i++){const c=t.charCodeAt(i);h1=Math.imul(h1^c,2654435761);h2=Math.imul(h2^c,1597334677)}
 h1=Math.imul(h1^(h1>>>16),2246822507)^Math.imul(h2^(h2>>>13),3266489909);
 h2=Math.imul(h2^(h2>>>16),2246822507)^Math.imul(h1^(h1>>>13),3266489909);
 return (h2>>>0).toString(16).padStart(8,'0')+(h1>>>0).toString(16).padStart(8,'0')
}
// Lo que el marco lee de s: todo menos tiempo, niveles, residuo y display.
function firmar(piel,ancho,alto,b,s){
 const pista=p=>p&&typeof p==='object'?[p.titulo,p.duracion,p.bytes,p.tipo,p.formato,p.archivo]:p;
 const pistas=a=>Array.isArray(a)?a.map(pista):a;
 const datos=[piel,ancho,alto,b.a,b.b,b.c,b.d,b.e,b.f,s.estado,s.indice,s.duracion,s.hora,!!s.noche,
  s.mesa?[s.mesa.hora,!!s.mesa.atenuada]:!!s.mesa,s.patron,s.familia,s.volumen,s.seleccion,s.motivo,s.bytesCopia,
  s.sonando,s.fraccionLeida,s.avance?[pista(s.avance.archivo),s.avance.fraccion]:s.avance,
  s.prestado?[s.prestado.aparato,s.prestado.lugar]:s.prestado,pistas(s.pistas),pistas(s.lote),
  Array.isArray(s.estante)?s.estante.map(r=>r&&[r.lugar,r.titulo,r.enUso,r.temporal,r.bytes,pistas(r.pistas)]):s.estante,
  s.desde,s.reproductor,s.puede?[!!s.puede.guardar,!!s.puede.sesion]:null,s.limite];
 return piel+'-'+resumen(JSON.stringify(datos))
}

// Las capas no usan recortes con máscara (un trazado con huecos o varios rectángulos), que la GPU resolvería
// con una máscara en cada cuadro: 'marco' dibuja sin recorte extra y luego borra sus huecos con clearRect a
// píxeles enteros; 'vivo' repinta cada rectángulo de zona con las piezas que lo tocan: el visual sin recorte (se
// recorta solo a su rectángulo) y lo demás con un recorte rectangular simple (dentro()).
function pintar(ctx,o){
 const piel=o?.piel,m=piel==='a'||piel==='b'?MOD[piel]:null,s=o?.estado,capas=o?.capas??'todo';
 if(!m)throw new TypeError('sono-pieles: piel debe ser \'a\' o \'b\'');
 if(!s||typeof s!=='object')throw new TypeError('sono-pieles: falta el estado');
 if(!['todo','marco','vivo'].includes(capas))throw new TypeError('sono-pieles: capas debe ser todo, marco o vivo');
 const {ancho,alto,escala,w,h}=medidas(o);
 // (soloFirma: la firma que daría esta pasada, sin dibujar nada: para decidir si se hornea el marco)
 if(o.soloFirma)return {areas:[],vivos:[],firma:firmar(piel,ancho,alto,ctx.getTransform(),s)};
 let borrar=null;
 return entrar(ctx,ancho,alto,()=>{
  const firma=firmar(piel,ancho,alto,base,s);
  const v=[base.e,base.a*ancho+base.e,base.f,base.d*alto+base.f];
  limites=[Math.floor(Math.min(v[0],v[1])),Math.floor(Math.min(v[2],v[3])),Math.ceil(Math.max(v[0],v[1])),Math.ceil(Math.max(v[2],v[3]))];
  const pasada=(md,mudo)=>{
   modo=md;callado=mudo;zonas=[];huecos=[];registrar=true;
   en(0,0,escala,()=>programa(m,s,w,h));
   return {areas:zonas,vivos:huecos}
  };
  if(capas==='todo'){const r=pasada('todo',false);return {areas:r.areas,vivos:unir(r.vivos).map(aVentana),firma}}
  const piezas=unir(pasada('vivo',true).vivos);
  if(capas==='marco'){
   const r=pasada('marco',false);
   borrar=piezas;
   return {areas:r.areas,vivos:piezas.map(aVentana),firma}
  }
  for(const z of piezas){
   if(z.puro){filtro=z;try{pasada('vivo',false)}finally{filtro=null};continue}
   g.save();
   try{enDispositivo(()=>{const p=new Path2D();p.rect(z.x,z.y,z.w,z.h);g.clip(p)});pasada('todo',false)}finally{g.restore()}
  }
  return {areas:[],vivos:piezas.map(aVentana),firma}
 },()=>{if(borrar)enDispositivo(()=>{for(const z of borrar)g.clearRect(z.x,z.y,z.w,z.h)})})
}
function selector(ctx,o){
 const id=o?.actual??'f';
 if(!['f','a','b'].includes(id))throw new TypeError('sono-pieles: actual debe ser f, a o b');
 if(!o?.estado||typeof o.estado!=='object')throw new TypeError('sono-pieles: falta el estado de las miniaturas');
 const {ancho,alto,escala,w,h}=medidas(o);
 return entrar(ctx,ancho,alto,()=>{
  modo='todo';callado=false;zonas=[];huecos=[];registrar=true;
  en(0,0,escala,()=>panel(id,o.estado,w,h,typeof o.fabrica==='function'?o.fabrica:null,typeof o.emblemaFabrica==='function'?o.emblemaFabrica:null));
  return {areas:zonas}
 })
}

window.flipSonoPieles=Object.freeze({MOD,ESTADOS,pintar,selector});
})();
