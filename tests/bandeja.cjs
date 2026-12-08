'use strict';
const assert=require('node:assert/strict');
const {launch,PIXEL}=require('./lib/harness.cjs');
const {sirveRaiz}=require('./lib/raiz.cjs');
// FLIP_BANDEJA_URL: la raíz del repositorio ya servida; sin ella, la prueba levanta su propio servidor.
let url=process.env.FLIP_BANDEJA_URL?new URL('tools/bandeja/',process.env.FLIP_BANDEJA_URL.replace(/\/?$/,'/')).href:null;
const tecla=(page,nombre)=>page.getByRole('button',{name:nombre,exact:true});
const elegida=page=>page.evaluate(()=>structuredClone(Banco.api.elegida()));
async function agrega(page,riel,nombre){
  await tecla(page,riel).tap();
  await page.locator('.bj-hoja').getByRole('button',{name:nombre,exact:true}).tap();
  return elegida(page);
}
async function importaFoto(page,w,h){
  const base64=await page.evaluate(({w,h})=>{
    const lienzo=document.createElement('canvas');lienzo.width=w;lienzo.height=h;
    const ctx=lienzo.getContext('2d'),img=Banco.api.imagen('bodegon'),k=Math.max(w/img.width,h/img.height);
    ctx.drawImage(img,(w-img.width*k)/2,(h-img.height*k)/2,img.width*k,img.height*k);
    return lienzo.toDataURL('image/jpeg',.91).split(',')[1];
  },{w,h});
  await tecla(page,'IMAGEN').tap();
  const [chooser]=await Promise.all([page.waitForEvent('filechooser'),tecla(page,'FOTO').tap()]);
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
async function ejercitaTexto(page,nombre,nuevo,limite){
  const original=await agrega(page,'FORMA',nombre);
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
async function prueba(){
  const propio=url?null:await sirveRaiz();
  if(propio)url=propio.url+'/tools/bandeja/';
  const browser=await launch();
  try{
    const page=await browser.newPage({...PIXEL,deviceScaleFactor:1});page.setDefaultTimeout(6000);
    const errores=[];page.on('pageerror',err=>errores.push(err.message));
    await page.goto(url);const cdp=await page.context().newCDPSession(page);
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
    const sello=await ejercitaTexto(page,'SELLO','FLOR DE MAYO',24);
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
    console.log('OK · Seis geometrías con holgura, clon idéntico, salidas 1080/2560, motores ausentes, DOM limpio.');
    console.log('PASS · BANDEJA');
  }finally{await browser.close();if(propio)await propio.cierra();}
}
if(require.main===module)prueba().catch(e=>{console.error(e);process.exitCode=1;});
