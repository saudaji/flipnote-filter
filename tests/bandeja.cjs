'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {execFileSync}=require('node:child_process');
const {launch,PIXEL}=require('./lib/harness.cjs');
const {sirveRaiz}=require('./lib/raiz.cjs');
// FLIP_BANDEJA_URL: la raíz del repositorio ya servida; sin ella, la prueba levanta su propio servidor.
let url=process.env.FLIP_BANDEJA_URL?new URL('tools/bandeja/',process.env.FLIP_BANDEJA_URL.replace(/\/?$/,'/')).href:null;
const tecla=(page,nombre)=>page.getByRole('button',{name:nombre,exact:true});
const elegida=page=>page.evaluate(()=>structuredClone(Banco.api.elegida()));
// (la hoja de PEGATINA enseña una categoría a la vez: la tecla se busca en la abierta y, si no está, en las demás)
async function busca(page,nombre){
  const en=()=>page.locator('.bj-hoja .bj-cuerpo .bj-fila:not(.recientes)').getByRole('button',{name:nombre,exact:true});
  if(await en().count())return en().first();
  for(const c of await page.locator('.bj-hoja .bj-cat').all()){await c.tap();if(await en().count())return en().first();}
  throw new Error('no está en la hoja: '+nombre);
}
async function agrega(page,riel,nombre){
  await tecla(page,riel).tap();
  await (await busca(page,nombre)).tap();
  return elegida(page);
}
// Sus estilos van en una hoja aparte (docs/estudio2/bandeja.css): el banco la pone como la página.
const estilo=page=>page.addStyleTag({url:new URL('../../docs/estudio2/bandeja.css',page.url()).href});
async function importaFoto(page,w,h){
  const base64=await page.evaluate(({w,h})=>{
    const lienzo=document.createElement('canvas');lienzo.width=w;lienzo.height=h;
    const ctx=lienzo.getContext('2d'),img=Banco.api.imagen('bodegon'),k=Math.max(w/img.width,h/img.height);
    ctx.drawImage(img,(w-img.width*k)/2,(h-img.height*k)/2,img.width*k,img.height*k);
    return lienzo.toDataURL('image/jpeg',.91).split(',')[1];
  },{w,h});
  // (sin nada que enseñar todavía, la hoja abre el selector de una vez; si ya hay fotos, se elige con ＋)
  const solo=page.waitForEvent('filechooser',{timeout:1500}).catch(()=>null);await tecla(page,'IMAGEN').tap();
  const chooser=await solo||(await Promise.all([page.waitForEvent('filechooser'),page.locator('.bj-hoja [data-k=elegir-foto]').tap()]))[0];
  await page.evaluate(()=>{
    const api=Banco.api,antes=api.elegida()?.id,guardar=api.guardaBlob;
    const datos={};api.guardaBlob=async blob=>{
      try{datos.bytes=blob.size;datos.fotoId=await guardar(blob);return datos.fotoId;}
      finally{api.guardaBlob=guardar;}
    };
    window.medicionFoto=new Promise(resolve=>{
      document.addEventListener('change',()=>{
        const inicio=performance.now();
        function cuadro(){
          const c=api.elegida();
          if(!datos.fotoId||c?.id===antes||c?.fotoId!==datos.fotoId){requestAnimationFrame(cuadro);return;}
          const img=api.imagen(c.fotoId);
          resolve({...datos,ms:performance.now()-inicio,w:img.width,h:img.height,c:structuredClone(c)});
        }
        requestAnimationFrame(cuadro);
      },{capture:true,once:true});
    });
  });
  await chooser.setFiles({name:'cosecha.jpg',mimeType:'image/jpeg',buffer:Buffer.from(base64,'base64')});
  await page.waitForFunction(()=>!document.querySelector('.bj-hoja'),null,{timeout:12000});
  return page.evaluate(()=>window.medicionFoto);
}
module.exports={get url(){return url;},agrega,importaFoto,tecla};

async function cambioDeshacible(page,act,prop){
  const antes=await elegida(page);await act();const despues=await elegida(page);
  assert.notDeepEqual(despues[prop],antes[prop],prop+' debe cambiar');
  await tecla(page,'DESHACER').tap();
  assert.deepEqual(await elegida(page),antes,prop+' debe deshacerse');
}
async function regla(page,nombre,valor){
  await tecla(page,nombre).tap();await page.getByRole('slider',{name:nombre}).evaluate((r,v)=>{
    r.value=v;r.dispatchEvent(new Event('input',{bubbles:true}));r.dispatchEvent(new Event('change',{bubbles:true}));
  },valor);
}
async function ejercitaTexto(page,nombre,nuevo,limite,figuraGuardada){
  const original=figuraGuardada
    ?await page.evaluate(figura=>Banco.api.agrega(Banco.crea('pegatina',{figura})),figuraGuardada)
    :await agrega(page,'FORMA',nombre);
  const cuadro=()=>page.locator('#pieza').evaluate(c=>c.toDataURL());
  const antes=await cuadro();await tecla(page,'TEXTO').tap();
  const campo=page.getByRole('textbox',{name:'TEXTO'});
  assert.equal(await campo.evaluate(e=>e===document.activeElement&&e.maxLength),limite);
  await campo.fill(nuevo);assert.equal((await elegida(page)).texto,nuevo);
  assert.notEqual(await cuadro(),antes,'cambia la tinta antes de cerrar el teclado');
  await campo.fill('');assert.equal((await elegida(page)).texto,original.texto);
  assert.equal(await cuadro(),antes,'el texto de fábrica vuelve al borrar');
  await campo.pressSequentially('123456789012345678901234567');
  assert.equal((await elegida(page)).texto.length,limite);
  await tecla(page,'✓ LISTO').tap();assert.equal(await campo.count(),0);
  await tecla(page,'DESHACER').tap();assert.deepEqual(await elegida(page),original);
  return original;
}

async function compruebaToques(page){
  const casos=await page.evaluate(()=>{
    // Referencia independiente: distancia en u al píxel pintado más cercano.
    const res=[];
    for(const id of ['marco','linea','onda','zigzag','vuelta','subraya']){
      const tipo=['vuelta','subraya'].includes(id)?'pegatina':'figura';
      const def=Banco.tipos.get(tipo),c=Banco.crea(tipo,{figura:id}),env=Banco.api.entorno();
      const cv=document.createElement('canvas');cv.width=520;cv.height=480;
      const ctx=cv.getContext('2d');ctx.translate(260,240);def.dibuja(ctx,c,null,env);
      const data=ctx.getImageData(0,0,520,480).data;
      const tinta=(x,y)=>data[(y*520+x)*4+3]>127;
      let dentro=0,cerca=0,lejos=0,fallo='';
      for(let y=60;y<=420;y+=7)for(let x=40;x<=480;x+=7){
        const lx=x+.5-260,ly=y+.5-240,hit=h=>def.toca(c,lx,ly,env,h);
        if(tinta(x,y)){
          if(!hit(0)&&tinta(x-1,y)&&tinta(x+1,y)&&tinta(x,y-1)&&tinta(x,y+1))fallo='interior';
          dentro++;continue;
        }
        let d=Infinity;
        for(let j=-11;j<=11;j++)for(let i=-11;i<=11;i++)
          if(tinta(x+i,y+j))d=Math.min(d,Math.hypot(i,j));
        if(d>=3&&d<=8){cerca++;if(hit(0)||!hit(10))fallo='holgura';}
        if(d>12){lejos++;if(hit(10))fallo='hueco';}
      }
      res.push({id,dentro,cerca,lejos,fallo});
    }return res;
  });
  for(const c of casos){assert.ok(c.dentro&&c.cerca&&c.lejos,c.id);assert.equal(c.fallo,'',c.id+' · '+c.fallo);}
}
async function compruebaSalida(page,capas){
  const resultados=await page.evaluate(capas=>{
    const res=[];
    for(const c of capas){
      const def=Banco.tipos.get(c.tipo);
      function salida(layer,w){
        const cv=document.createElement('canvas');cv.width=w;cv.height=w*1.25;
        const ctx=cv.getContext('2d');ctx.translate(cv.width/2,cv.height/2);ctx.scale(w/1000,w/1000);
        def.dibuja(ctx,layer,null,{...Banco.api.entorno(),w,h:cv.height,u:w/1000,vista:false});return cv;
      }
      function mascara(w){
        const cv=document.createElement('canvas');cv.width=100;cv.height=125;const ctx=cv.getContext('2d');
        ctx.imageSmoothingQuality='high';ctx.drawImage(salida(c,w),0,0,100,125);
        return ctx.getImageData(0,0,100,125).data.filter((_,i)=>i%4===3);
      }
      const a=mascara(1080),b=mascara(2560);
      let suma=0,union=0;
      for(let i=0;i<a.length;i++){suma+=Math.abs(a[i]-b[i]);union+=Math.max(a[i],b[i]);}
      res.push({tipo:c.tipo,tinta:union,error:suma/union,
        clon:salida(c,400).toDataURL()===salida(structuredClone(c),400).toDataURL()});
    }return res;
  },capas);
  for(const r of resultados){assert.ok(r.tinta>0&&r.clon,r.tipo+' copia y tinta');assert.ok(r.error<.10,r.tipo+' diferencia de cobertura '+r.error);}
}
async function compruebaEncuadre(page,cdp){
  const capa=await elegida(page),rect=await page.locator('#pieza').boundingBox();
  const x=Math.round(rect.x+rect.width/2),y=Math.round(rect.y+rect.height/2);
  function contacto(type,d,dx=0){
    const touchPoints=d?[{x:x-d+dx,y,id:1},{x:x+d+dx,y,id:2}]:[];
    return cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
  }
  async function muestra(){
    return page.evaluate(()=>{
      const c=Banco.api.elegida(),e=Banco.api.entorno(),def=Banco.tipos.get('recorte');
      function vista(vista){const cv=document.createElement('canvas');cv.width=800;cv.height=800;
        const ctx=cv.getContext('2d');ctx.translate(400,400);ctx.scale(.7,.7);
        def.dibuja(ctx,c,null,{...e,w:800,h:800,vista});
        const pix=ctx.getImageData(0,0,800,800).data;
        let tenue=0;for(let i=3;i<pix.length;i+=4)if(pix[i]>=60&&pix[i]<=80)tenue++;
        return tenue;
      }return {editor:vista(true),salida:vista(false)};
    });
  }
  await tecla(page,'ENCUADRE').tap();
  let tinta=await muestra();assert.ok(tinta.editor>tinta.salida+100,'la foto completa asoma solo en edición');
  await contacto('touchStart',18);await contacto('touchMove',30,7);await contacto('touchEnd',0);
  const zoom=await elegida(page);assert.ok(zoom.encuadre.zoom>1.3);assert.deepEqual([zoom.x,zoom.y],[capa.x,capa.y]);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+14,y:y-7,id:1}]});
  await contacto('touchEnd',0);const movida=await elegida(page);
  assert.notDeepEqual(movida.encuadre,zoom.encuadre);
  assert.deepEqual([movida.x,movida.y],[capa.x,capa.y]);
  await page.touchscreen.tap(x,y);await page.touchscreen.tap(x,y);
  assert.deepEqual((await elegida(page)).encuadre,{x:0,y:0,zoom:1});
  await tecla(page,'✓ LISTO').tap();
  tinta=await muestra();assert.equal(tinta.editor,tinta.salida,'al salir se quita la foto tenue');
  await tecla(page,'DESHACER').tap();assert.deepEqual((await elegida(page)).encuadre,movida.encuadre);
  await tecla(page,'DESHACER').tap();assert.deepEqual((await elegida(page)).encuadre,zoom.encuadre);
  await tecla(page,'DESHACER').tap();assert.deepEqual(await elegida(page),capa);
}
async function sinDependencias(browser){
  const page=await browser.newPage();
  try{
    await page.route(/\/(graficos|tipos)\.js(?:\?|$)/,r=>r.abort());
    await page.goto(url);
    const datos=await page.evaluate(()=>{
      const capas=[Banco.crea('grafico'),Banco.crea('pegatina',{figura:'sello'}),Banco.crea('pegatina',{figura:'ojo'})];
      const cv=document.createElement('canvas');cv.width=cv.height=160;const ctx=cv.getContext('2d');
      ctx.translate(80,80);ctx.scale(.35,.35);for(const c of capas)Banco.tipos.get(c.tipo).dibuja(ctx,c,null,Banco.api.entorno());
      return [typeof globalThis.flipGraficos,typeof globalThis.flipTipos,ctx.getImageData(0,0,160,160).data.some(n=>n!==0)];
    });
    assert.deepEqual(datos,['undefined','undefined',false]);
  }finally{await page.close();}
}

const deSiempre=['asterisco','chispas','sello','cinta','etiqueta','subraya','vuelta','tache','paloma','senal','abre','cierra','rayada','sol','ojo','rayo','burbuja','numero','barras','banderin'];
const deOficio=['vinil-orbita','vinil-flor','vinil-cometa','vinil-lente','vinil-espejo','vinil-onda','vinil-prisma','vinil-medallon','vinil-nudo','vinil-destello',
  'precio','boleto','fecha-hoy','hora-hoy','cinta-rotulo','matasellos','gafete','vitrina','papel-cinta','papel-nota','papel-clip','papel-tachuela','papel-corte','papel-registro',
  'papel-esquinas','papel-contactos','papel-timbre','papel-barras','papel-entrada','papel-cuadricula','pulso-subraya','pulso-circulo','pulso-flecha','pulso-estrella','pulso-tache','pulso-garabato'];
const conOrilla=['precio','boleto','fecha-hoy','hora-hoy','cinta-rotulo','gafete','vitrina',
  'papel-nota','papel-timbre','papel-barras','papel-entrada','papel-cuadricula'];
const redibujadas=new Set([...conOrilla,'matasellos','vinil-orbita','vinil-lente','vinil-espejo','vinil-onda','vinil-prisma','vinil-nudo']);
const conservadas=[...deSiempre,...deOficio.filter(id=>!redibujadas.has(id))];

async function apertura(p){
  return p.evaluate(async()=>{
    const botón=[...document.querySelectorAll('#riel button')].find(b=>b.textContent==='FORMA');
    const medidas=[];
    for(let i=0;i<25;i++){
      const t=performance.now();botón.click();
      if(!document.querySelector('.bj-hoja'))throw new Error('La bandeja no abrió');
      medidas.push(performance.now()-t);
      await new Promise(requestAnimationFrame);Banco.api.panel(null);
    }
    medidas.sort((a,b)=>a-b);return {mediana:medidas[12],p95:medidas[23]};
  });
}

async function pruebaOficio(browser){
  const vieja=execFileSync('git',['show','6a1f569:docs/estudio2/bandeja.js'],{encoding:'utf8'});
  const base=await browser.newPage({...PIXEL,deviceScaleFactor:1});
  let antes;
  try{
    await base.route(/\/docs\/estudio2\/bandeja\.js$/,r=>r.fulfill({contentType:'application/javascript',body:vieja}));
    await base.goto(url);await estilo(base);antes=await apertura(base);
  }finally{await base.close();}
  const p=await browser.newPage({...PIXEL,deviceScaleFactor:1});
  try{
    await p.goto(url);await estilo(p);const después=await apertura(p);
    const trabajador=p.waitForEvent('worker');
    await tecla(p,'FORMA').tap();await trabajador;
    // (cada categoría, una a la vez: su rótulo y sus teclas, sin RECIENTES)
    const filas=[];
    for(const c of await p.locator('.bj-hoja .bj-cat').all()){
      await c.tap();
      filas.push(...await p.locator('.bj-hoja .bj-cuerpo h3').evaluateAll(titulos=>titulos.filter(t=>t.textContent!=='RECIENTES').map(t=>({
        nombre:t.textContent,teclas:[...t.nextElementSibling.children].map(b=>b.getAttribute('aria-label'))
      }))));
    }
    assert.deepEqual(filas.map(f=>f.nombre),['FORMAS','GRÁFICOS','VINIL','RÓTULOS','PAPEL','MARCADOR','SIGNOS']);
    assert.deepEqual(filas[2].teclas,['ÓRBITA','FLOR','COMETA','LENTE','ESPEJO','ONDA','PRISMA','MEDALLÓN','NUDO','DESTELLO']);
    assert.deepEqual(filas[5].teclas,['SUBRAYADO','CÍRCULO A MANO','FLECHA A MANO','ESTRELLA A MANO','TACHE','GARABATO']);
    assert.deepEqual(filas[6].teclas,['ASTERISCO','DESTELLOS','ETIQUETA','PALOMITA','¡','!','ESTRELLA RAYADA','SOL','OJO','RAYO','BURBUJA','NUMERAL','BANDERÍN']);
    const fecha=await busca(p,'FECHA');
    await fecha.scrollIntoViewIfNeeded();
    await p.waitForFunction(()=>{
      const cv=document.querySelector('.bj-hoja [aria-label="FECHA"] canvas');
      return cv?.getContext('2d').getImageData(60,56,1,1).data[3]>0;
    });
    await fecha.tap();assert.match((await elegida(p)).texto,/^\d{1,2} [A-Z]{3} \d{4}$/);
    await tecla(p,'TEXTO').tap();await p.getByRole('textbox',{name:'TEXTO'}).fill('21 ENE 2031');
    assert.equal((await elegida(p)).texto,'21 ENE 2031');await tecla(p,'✓ LISTO').tap();
    await cambioDeshacible(p,async()=>{
      await tecla(p,'TINTA 2').tap();await p.locator('input[type=color]').evaluate(el=>{el.value='#517b95';el.dispatchEvent(new Event('input'));el.dispatchEvent(new Event('change'));});
    },'color2');
    await cambioDeshacible(p,async()=>{
      await tecla(p,'PAPEL').tap();await p.locator('input[type=color]').evaluate(el=>{el.value='#2f2738';el.dispatchEvent(new Event('input'));el.dispatchEvent(new Event('change'));});
    },'borde');
    const hora=await agrega(p,'FORMA','HORA');assert.match(hora.texto,/^(?:[01]\d|2[0-3]):[0-5]\d$/);
    await agrega(p,'FORMA','CÍRCULO A MANO');await cambioDeshacible(p,()=>tecla(p,'OTRA').tap(),'semilla');
    const datos=await p.evaluate(async({conservadas,conOrilla,deOficio,vieja})=>{
      const definiciones=new Map(), actual=Banco.tipos.get('pegatina'), e=Banco.api.entorno();
      new Function('Lienzo',vieja)({registra:(tipo,def)=>definiciones.set(tipo,def),registraBandeja(){}});
      const anterior=definiciones.get('pegatina');
      const canvas=document.createElement('canvas');canvas.width=520;canvas.height=480;
      const k=canvas.getContext('2d',{willReadFrequently:true});
      function muestra(def,c,fondo){
        k.setTransform(1,0,0,1,0,0);k.clearRect(0,0,520,480);
        if(fondo){k.fillStyle=fondo;k.fillRect(0,0,520,480);}
        k.setTransform(1,0,0,1,260,240);def.dibuja(k,c,null,{...e,vista:false});
        return new Uint32Array(k.getImageData(0,0,520,480).data.buffer);
      }
      let diferencias=0,comparaciones=0;
      for(const figura of conservadas)for(const [semilla,color] of ['#b04263','#c3bd52','#382d40'].entries()){
        const c=anterior.crea({figura,color,semilla},e),a=muestra(anterior,c),b=muestra(actual,c);
        for(let j=0;j<a.length;j++)diferencias+=Number(a[j]!==b[j]);comparaciones++;
      }
      const orillas=[];
      for(const figura of conOrilla)for(const fondo of ['#f1ecd5','#232027']){
        const c=actual.crea({figura,borde:fondo,color:fondo,color2:fondo},e);await actual.prepara(c);
        const píxeles=muestra(actual,c,fondo),base=píxeles[0];
        // La franja de abajo corta el borde y la sombra, lejos del texto principal.
        let visibles=0;
        for(let y=Math.ceil(240+c.h*.36);y<240+c.h*.54;y++){
          for(let x=Math.ceil(260-c.w*.32);x<260+c.w*.32;x++)visibles+=Number(píxeles[y*520+x]!==base);
        }
        orillas.push({figura,fondo,visibles});
      }
      const grande=document.createElement('canvas');grande.width=1080;grande.height=1350;
      const g=grande.getContext('2d',{willReadFrequently:true});
      const resultados=[];
      for(const figura of deOficio){
        const c=actual.crea({figura},e);await actual.prepara(c);
        const a=muestra(actual,c),b=muestra(actual,JSON.parse(JSON.stringify(c)));
        const semilla=figura.startsWith('pulso-')?[0,1,2].map(semilla=>muestra(actual,{...c,semilla})):[];
        const variantes=semilla.every((s,i)=>semilla.slice(i+1).every(t=>s.some((v,j)=>v!==t[j])));
        const ms=[];
        for(let i=0;i<30;i++){
          g.setTransform(1,0,0,1,0,0);g.clearRect(355,490,450,380);g.setTransform(1.08,0,0,1.08,540,675);
          const t=performance.now();actual.dibuja(g,c,null,{...e,w:1080,h:1350,vista:false});g.getImageData(540,675,1,1);ms.push(performance.now()-t);
        }
        ms.sort((a,b)=>a-b);
        resultados.push({figura,p95:ms[28],máximo:ms.at(-1),clon:a.some(Boolean)&&a.every((v,j)=>v===b[j]),variantes});
      }
      return {diferencias,comparaciones,orillas,resultados};
    },{conservadas,conOrilla,deOficio,vieja});
    assert.equal(datos.diferencias,0);
    assert(datos.orillas.every(x=>x.visibles>30),JSON.stringify(datos.orillas.filter(x=>x.visibles<=30)));
    assert(datos.resultados.every(x=>x.clon&&x.variantes), 'dibujo vacío, clon desigual o variante idéntica');
    assert(datos.resultados.every(x=>x.p95<=2), JSON.stringify(datos.resultados.filter(x=>x.p95>2)));
    await agrega(p,'FORMA','VITRINA');
    await p.evaluate(async()=>await Banco.tipos.get('pegatina').prepara(Banco.api.elegida()));
    const cdp=await p.context().newCDPSession(p);await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
    const rect=await p.locator('#pieza').boundingBox(), x=rect.x+rect.width/2, y=rect.y+rect.height/2;
    await p.evaluate(()=>{globalThis.tiempos67=[];let último;function f(t){if(último)tiempos67.push(t-último);último=t;if(tiempos67.length<140)requestAnimationFrame(f);}requestAnimationFrame(f);});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});
    for(let i=1;i<=36;i++) await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+i*1.1,y:y+i*.65,id:1}]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    const arrastre=await p.evaluate(()=>({cuadros:tiempos67.length,intervalos:tiempos67.slice(1),posición:[Banco.api.elegida().x,Banco.api.elegida().y]}));
    assert(arrastre.posición[0]>.53 && arrastre.cuadros>15,'el arrastre no dibujó suficientes cuadros');
    const salida={antes,después,arrastre,...datos};
    if(process.env.FLIP_PEGATINAS_METRICAS)fs.writeFileSync(process.env.FLIP_PEGATINAS_METRICAS,JSON.stringify(salida));
    console.log('TICKET 67 · PEGATINAS · '+JSON.stringify({antes,después,comparaciones:datos.comparaciones,arrastre:arrastre.cuadros}));
  }finally{await p.close();}
}
async function prueba(){
  const propio=url?null:await sirveRaiz();
  if(propio)url=propio.url+'/tools/bandeja/';
  const browser=await launch();
  try{
    const page=await browser.newPage({...PIXEL,deviceScaleFactor:1});page.setDefaultTimeout(6000);
    const errores=[];page.on('pageerror',err=>errores.push(err.message));
    await page.goto(url);await estilo(page);const cdp=await page.context().newCDPSession(page);
    const figura=await agrega(page,'FORMA','REDONDEADO');
    assert.equal(figura.tipo,'figura');assert.deepEqual([figura.x,figura.y],[.5,.5]);
    assert.equal(await page.locator('.bj-hoja,.bj-fila').count(),0);
    assert.equal(await page.locator('#tira').getByText('DESHACER').count(),0);
    await cambioDeshacible(page,()=>tecla(page,'RELLENO').tap(),'color');
    await cambioDeshacible(page,()=>tecla(page,'CONTORNO').tap(),'contorno');
    await tecla(page,'CONTORNO').tap();
    await cambioDeshacible(page,()=>regla(page,'GROSOR',25),'grosor');
    await cambioDeshacible(page,()=>regla(page,'REDONDEO',.43),'redondeo');
    await agrega(page,'FORMA','ESTRELLA 5');
    await cambioDeshacible(page,()=>regla(page,'PUNTAS',8),'puntas');
    const grafico=await agrega(page,'FORMA','IRIS');
    await cambioDeshacible(page,()=>tecla(page,'OTRA').tap(),'semilla');
    await cambioDeshacible(page,()=>tecla(page,'COLORES').tap(),'colores');
    const sello=await ejercitaTexto(page,'SELLO','FLOR DE MAYO',24,'sello');
    await ejercitaTexto(page,'NUMERAL','123',3);
    await cambioDeshacible(page,async()=>{await tecla(page,'COLOR').tap();
      await page.locator('input[type=color]').evaluate(el=>{el.value='#bb2050';el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));});},'color');
    console.log('OK · Inserción, mandos de figura y gráfico, texto en vivo y deshacer.');
    for(const [w,h] of [[3000,4000],[4000,3000]]){
      const f=await importaFoto(page,w,h);
      assert.equal(f.c.tipo,'recorte');assert.equal(f.c.figura,'entera');assert.equal(f.c.fotoId,f.fotoId);
      assert.ok(f.bytes>0);assert.equal(Math.max(f.w,f.h),2048);
      assert.deepEqual([f.w/f.h,f.c.w/f.c.h,f.c.x,f.c.y],[w/h,w/h,.5,.5]);
      console.log('OK · FOTO '+w+' × '+h+' → '+f.w+' × '+f.h+' · '+f.ms.toFixed(1)+' ms.');
    }
    const ultima=(await elegida(page)).fotoId;
    const recorte=await agrega(page,'IMAGEN','CÍRCULO');assert.equal(recorte.fotoId,ultima);
    await cambioDeshacible(page,async()=>{await tecla(page,'FIGURA').tap();
      await page.locator('.bj-hoja').getByRole('button',{name:'ARCO',exact:true}).tap();
      assert.equal((await elegida(page)).fotoId,ultima);},'figura');
    await cambioDeshacible(page,()=>tecla(page,'BORDE').tap(),'borde');
    await compruebaEncuadre(page,cdp);
    console.log('OK · Encuadre, arrastre, pellizco, doble toque, vista tenue y salida limpia.');
    await compruebaToques(page);
    await compruebaSalida(page,[figura,grafico,sello,recorte]);await sinDependencias(browser);
    await tecla(page,'FORMA').tap();await page.locator('#pieza').tap();
    assert.equal(await page.locator('.bj-hoja,.bj-fila').count(),0);
    assert.deepEqual(errores,[]);
    await pruebaOficio(browser);
    console.log('OK · Seis geometrías con holgura, clon idéntico, salidas 1080/2560, motores ausentes, DOM limpio.');
    console.log('PASS · BANDEJA');
  }finally{await browser.close();if(propio)await propio.cierra();}
}
if(require.main===module)prueba().catch(e=>{console.error(e);process.exitCode=1;});
