'use strict';
// Anfitrión aislado para ver y medir los tipos antes del alta en el editor.
const Banco=(()=>{
  const tipos=new Map(),blobs=new Map(),imagenes=new Map(),historia=[],futuro=[];
  const paleta=['#f1ecd5','#233927','#c24323','#738449','#fff8da'];
  const doc={objects:[]},cv=document.querySelector('#pieza'),panel=document.querySelector('#panel'),tira=document.querySelector('#tira');
  let bandeja,seleccion=null,gestos=null,panelActual=null,secuencia=0,fondo,arrastre=null;
  const entorno=()=>({w:cv.width,h:cv.height,u:cv.width/1000,doc,paleta,imagen:id=>imagenes.get(id)||null,sinFondo:false,vista:true});
  function crea(tipo,opts={}){return {...tipos.get(tipo).crea(opts,entorno()),tipo};}
  function boton(nombre,fn){const b=document.createElement('button');b.type='button';b.textContent=nombre;b.onclick=fn;return b;}
  function elegida(){return doc.objects.find(c=>c.id===seleccion)||null;}
  function cierra(){bandeja?.cierra();panelActual=null;panel.replaceChildren();gestos=null;}
  function tiraCapa(){
    tira.replaceChildren();document.querySelector('#acciones').scrollLeft=0;if(panelActual||!elegida())return;
    const c=elegida();
    if('color' in c)tira.append(boton('COLOR',()=>{const sel=api.selectorColor({color:c.color||paleta[1],alCambiar:v=>{c.color=v;pinta();},alSoltar:api.guarda});api.paso();api.panel(sel.caja);}));
    for(const m of tipos.get(c.tipo).mandos(c,api)){tira.append(boton(m.nombre,()=>{if(m.hace){m.hace(api);tiraCapa();}
      else{const h=document.createElement('div');api.panel(h);m.abre(h,api);}}));}

  }
  const copia=()=>structuredClone({objects:doc.objects,seleccion});
  function paso(){futuro.length=0;historia.push(copia());if(historia.length>45)historia.shift();}
  function restaura(desde,hacia){const h=desde.pop();if(!h)return;cierra();hacia.push(copia());doc.objects=h.objects;seleccion=h.seleccion;tiraCapa();pinta();}
  function agrega(c){paso();Object.assign(c,{id:'c'+(++secuencia),x:.5,y:.5,escala:1,giro:0,opacidad:1,oculta:false,candado:false},c);doc.objects.push(c);seleccion=c.id;tiraCapa();pinta();return c;}
  function traza(ctx,txt,x,y,w,h,color){
    if(!globalThis.flipTipos)return;
    const m=flipTipos.mide(txt,'TITULAR',{},100);ctx.save();ctx.fillStyle=color;ctx.translate(x,y);
    ctx.scale(w/m.ancho,h/m.alto);ctx.translate(-m.x,-m.y);ctx.fill(flipTipos.traza(txt,'TITULAR',{},100));ctx.restore();
  }
  // Bodegón propio: gajos translúcidos, albedo y grano sobre una mesa verde.
  function bodegon(){
    const c=document.createElement('canvas');c.width=720;c.height=480;const p=c.getContext('2d');
    let sem=231;const r=()=>((sem=Math.imul(1664525,sem)+1013904223>>>0)/4294967296);
    const grad=p.createLinearGradient(0,0,720,480);grad.addColorStop(0,'#a5b681');grad.addColorStop(.6,'#738b5a');grad.addColorStop(1,'#334d37');p.fillStyle=grad;p.fillRect(0,0,720,480);
    for(let i=0;i<14000;i++){p.fillStyle=r()>.5?'#e9ebad20':'#1f3a3222';p.fillRect(r()*720,r()*480,r()*2+1,1);}
    function naranja(x,y,R,angulo){
      p.save();p.translate(x,y);p.rotate(angulo);p.scale(1,.86);
      p.shadowColor='#21322299';p.shadowBlur=24;p.shadowOffsetX=16;p.shadowOffsetY=25;
      p.beginPath();p.arc(0,0,R,0,Math.PI*2);p.fillStyle='#b94713';p.fill();p.shadowColor='transparent';
      const anillo=(cx,cy,rad,color)=>{p.beginPath();p.arc(cx,cy,rad,0,Math.PI*2);p.fillStyle=color;p.fill();};
      anillo(-2,-5,R*.986,'#f7a12c');anillo(-3,-6,R*.946,'#f8dab0');anillo(-3,-6,R*.885,'#f6ad52');
      p.translate(-3,-6);const n=11;
      for(let j=0;j<n;j++){
        const a=j*2*Math.PI/n,b=(j+1)*2*Math.PI/n,rad=R*(.87+r()*.025);
        p.beginPath();p.moveTo(Math.cos(a)*R*.09,Math.sin(a)*R*.09);p.arc(0,0,rad,a+.016,b-.016);p.closePath();
        const g=p.createRadialGradient(-R*.15,-R*.3,3,0,0,R);g.addColorStop(0,'#ffaa36');g.addColorStop(.65,j%3?'#ee8423':'#f48d25');g.addColorStop(1,'#d6651d');
        p.fillStyle=g;p.fill();
        p.save();p.clip();for(let i=0;i<300;i++){
          const t=a+r()*(b-a),d=Math.sqrt(r())*rad,xx=Math.cos(t)*d,yy=Math.sin(t)*d;
          p.beginPath();p.ellipse(xx,yy,1+r()*R*.044,.5+r()*R*.01,t+r()*.5,0,Math.PI*2);
          p.fillStyle=r()>.3?'rgba(255,224,137,'+(r()*.52)+')':'rgba(173,67,12,'+(r()*.21)+')';p.fill();
        }p.restore();
      }anillo(0,0,R*.054,'#ffe5b6');p.restore();
    }
    naranja(82,96,169,-.32);naranja(533,364,209,-.47);naranja(388,81,115,.21);
    return c;
  }
  function cartel(img){
    const c=document.createElement('canvas');c.width=cv.width;c.height=cv.height;const ctx=c.getContext('2d');
    ctx.fillStyle=paleta[0];ctx.fillRect(0,0,c.width,c.height);
    traza(ctx,'MERCADO',38,37,165,20,paleta[1]);traza(ctx,'COSECHA 07',608,37,153,20,paleta[1]);
    ctx.fillStyle=paleta[1];ctx.fillRect(38,72,724,2);traza(ctx,'CÍTRICA',32,100,730,200,paleta[1]);
    ctx.fillRect(38,331,724,2);
    traza(ctx,'DULCE',38,358,98,23,paleta[1]);traza(ctx,'ÁCIDA',674,358,88,23,paleta[1]);
    ctx.strokeStyle='#c8c6a9';ctx.lineWidth=1.5;
    for(let i=0;i<8;i++){const y=404+i*27;ctx.beginPath();ctx.moveTo(38,y);ctx.lineTo(762,y);ctx.stroke();}
    ctx.drawImage(img,0,90,img.width,232,38,630,724,200);
    traza(ctx,'TEMPORADA',40,875,435,72,paleta[1]);traza(ctx,'DIC',687,880,75,32,paleta[1]);
    ctx.fillStyle=paleta[1];ctx.fillRect(38,970,724,2);return c;
  }
  function pinta(){
    if(!fondo)return;const ctx=cv.getContext('2d'),env=entorno();ctx.drawImage(fondo,0,0);
    for(const c of doc.objects){const def=tipos.get(c.tipo);if(!def||c.oculta)continue;
      ctx.save();ctx.translate(c.x*cv.width,c.y*cv.height);ctx.rotate(c.giro);ctx.scale(env.u*c.escala,env.u*c.escala);
      ctx.globalAlpha=c.opacidad;def.dibuja(ctx,c,null,env);
      if(c.id===seleccion){ctx.globalAlpha=1;ctx.strokeStyle='white';ctx.lineWidth=2;ctx.strokeRect(-c.w/2,-c.h/2,c.w,c.h);}
      ctx.restore();}
  }
  const api={doc:()=>doc,elegida,capa:id=>doc.objects.find(c=>c.id===id),agrega,paso,repinta:pinta,guarda(){},
    elige(id){seleccion=id;tiraCapa();pinta();},quita(id){paso();doc.objects=doc.objects.filter(c=>c.id!==id);seleccion=null;tiraCapa();pinta();},
    cambia(fn){paso();fn();pinta();},entorno,imagen:id=>imagenes.get(id)||null,
    async guardaBlob(blob){const id='f'+(++secuencia);const img=await createImageBitmap(blob);blobs.set(id,blob);imagenes.set(id,img);return id;},
    panel(el){panelActual=el;panel.replaceChildren(...(el?[el]:[]));tiraCapa();},
    selectorColor({color,alCambiar,alSoltar}){const caja=document.createElement('input');caja.type='color';caja.value=color;caja.oninput=()=>alCambiar(caja.value);caja.onchange=alSoltar;return {caja,pon:v=>{caja.value=v;}};},
    tomaGestos(m){gestos=m;},sueltaGestos(){gestos=null;},aLocal(c,p){const x=p.px-c.x*cv.width,y=p.py-c.y*cv.height,k=entorno().u*c.escala;
      return {x:(x*Math.cos(c.giro)+y*Math.sin(c.giro))/k,y:(y*Math.cos(c.giro)-x*Math.sin(c.giro))/k};},
    estado(txt){document.querySelector('#info').textContent=txt;}
  };
  function puntero(e){
    const r=cv.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
    return {x,y,px:x*cv.width,py:y*cv.height,tipo:e.pointerType,id:e.pointerId,presion:e.pressure};
  }
  function inicia(){
    const cabecera=document.querySelector('#historia');
    cabecera.append(boton('DESHACER',()=>restaura(historia,futuro)),boton('REHACER',()=>restaura(futuro,historia)));
    const img=bodegon();imagenes.set('bodegon',img);doc.objects.push({role:'graphic',fotoId:'bodegon'});fondo=cartel(img);pinta();
    for(const que of ['forma','imagen'])document.querySelector('#riel').append(boton(que.toUpperCase(),()=>{cierra();bandeja.abre(que,api);}));
    cv.onpointerdown=e=>{const p=puntero(e);cv.setPointerCapture(e.pointerId);
      if(gestos){gestos.abajo(p,e);return;}cierra();
      const c=[...doc.objects].reverse().find(c=>{const d=tipos.get(c.tipo);if(!d||c.oculta||c.candado)return false;const q=api.aLocal(c,p);
        return d.toca?d.toca(c,q.x,q.y,entorno(),e.pointerType==='touch'?8/(cv.clientWidth/1000*c.escala):0):Math.abs(q.x)<=c.w/2&&Math.abs(q.y)<=c.h/2;});
      api.elige(c?.id);if(c)arrastre={c,x:p.x-c.x,y:p.y-c.y,inicio:true};};
    cv.onpointermove=e=>{const p=puntero(e);if(gestos)gestos.mueve(p,e);else if(arrastre){if(arrastre.inicio){paso();arrastre.inicio=false;}arrastre.c.x=p.x-arrastre.x;arrastre.c.y=p.y-arrastre.y;pinta();}};
    cv.onpointerup=e=>{gestos?.arriba(puntero(e),e);arrastre=null;};cv.onpointercancel=()=>{gestos?.cancela();arrastre=null;};
  }
  return {inicia,api,tipos,crea,registraBandeja:b=>{bandeja=b;}};
})();
const Lienzo={registra:(id,d)=>Banco.tipos.set(id,d),registraBandeja:Banco.registraBandeja,crea:Banco.crea,api:Banco.api};
