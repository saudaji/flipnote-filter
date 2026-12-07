// Inventario editorial. Las claves de cámara, los nombres y las rutas salen del catálogo vivo.
globalThis.flipInventario = (() => {
  'use strict';
  const grupos = ['Que parezca película','Que parezca videojuego','Dibujar con luz','Imprimir y hacer estampillas',
    'Editar y mezclar','Tocar en vivo','Tomar la foto','Guardar y compartir','Hacerla mía'];
  const familias = {
    DSI:[1,'Convierte la escena en puntos de dos colores.'], AUTO03:[0,'Recupera el color de una cámara digital de bolsillo.'],
    DLPHN:[1,'Reduce la escena a una pantalla de bolsillo.'], CASKIA:[1,'Convierte la foto en una pantalla de cristal líquido.'],
    VFD:[2,'Enciende los contornos sobre una pantalla oscura.'], OSCAM:[2,'Traza la escena con líneas de osciloscopio.'],
    PRENSA:[3,'Imprime tu imagen en papel o estampilla.'], COMIC:[3,'Dibuja la escena con tinta, trama y papel.'], CONSOLA:[1,'Mete la escena en un videojuego.'],
    MATRIZ:[2,'Dibuja contornos con puntos de luz.'], TESELA:[1,'Reconstruye la escena con mosaicos.'], CHISPA:[2,'Haz brillar las zonas iluminadas.'],
    BRASA:[2,'Pinta con cobre, oro y letras diminutas.'], GUSANO:[2,'Estampa cintas de puntos de colores.'],
    ESPECTRO:[2,'Convierte la luz en anillos de arcoíris.'], FILM:[0,'Elige el color, contraste y grano de tu película.'],
    CLON:[7,'Crea una cámara con el color de otra imagen.'], ESCANER:[4,'Endereza superficies y guárdalas como texturas.']
  };
  const frases = {
    'DSI:STD':'Dibuja luces y sombras con una trama ajustable.', 'DSI:LGCY':'Recupera el tramado clásico de dos tintas.',
    'DLPHN:STD':'Lleva tu imagen a una pantalla digital de bolsillo.', 'DLPHN:LGCY':'Recupera el acabado clásico de la pantalla de bolsillo.',
    DAY:'Fotografía con la luz del día.', FLASH:'Ilumina el primer plano con un destello.', NIGHT:'Aclara lo que apenas se alcanza a ver.',
    'CASKIA:STD':'Convierte la escena en una pantalla de cristal líquido.', 'E-INK':'Deja tu foto como tinta sobre papel electrónico.', CUARZO:'Mira la escena en una diminuta pantalla de reloj.',
    'VFD:STD':'Enciende la escena con fósforo.', THRML:'Pinta las diferencias de luz como un mapa térmico.',
    CRT:'Dibuja arcoíris en un televisor de tubo.', NEON:'Recorta la escena con líneas de neón.', DUST:'Deshaz la luz en polvo de colores.', REAC:'Haz brotar coral desde los contornos.',
    CMYK:'Imprime la escena con puntos de cuatro tintas.', DIARIO:'Haz una foto de periódico en tinta negra.', RISO:'Superpón dos tintas como en un fanzine.',
    ENGR:'Enmarca la foto en una estampilla crema con franjas.', INK:'Imprime una estampilla negra con franjas curvas.', ISSUE:'Pon tu imagen dentro de un sol de franjas.', MIA:'Dispara con la estampilla que diseñaste.',
    B128:'Suaviza los polígonos y alarga la luz del atardecer.', B32:'Reduce la escena a polígonos de píxel duro.', NOCHE:'Ilumina un cuarto oscuro desde su pantalla.',
    DORMITORIO:'Pon tu imagen en la tele del cuarto.', OFICINA:'Ilumina la oficina desde el monitor.', AZOTEA:'Proyecta tu imagen sobre la ciudad.', TORRE:'Sube tu imagen a la pantalla de una torre.',
    AUTOBUS:'Mírate en la tele del autobús.', AUTOCINEMA:'Proyecta tu escena en un autocinema.', ESCAPARATE:'Llena una vitrina de teles con tu imagen.', TAQUERIA:'Sal en la tele de una taquería.', PIXEL:'Convierte la foto en una ilustración de píxel fino.',
    FOSFORO:'Une los contornos con puntos verdes.', AMBAR:'Dibuja la escena en fósforo ámbar.', HIELO:'Traza los bordes con luz azul.',
    SILUETA:'Recorta la figura en baldosas sobre negro.', TOTAL:'Llena el cuadro de baldosas.', TEJIDO:'Teje la imagen con dos hilos.',
    LENTEJA:'Pon cruces de brillantina en las luces.', MAREA:'Haz que los reflejos brillen como agua de noche.',
    RETRATO400:'Suaviza la piel y abre las sombras.', CALIDO200:'Dale a la luz un tono dorado.', CINE500T:'Haz sangrar en rojo las luces de noche.', CALLE400:'Enfría las sombras y calienta las luces.',
    AMBAR160:'Guarda una foto de álbum con luces ámbar.', CINE250D:'Suaviza el color del día como en el cine.', VIVA50:'Satura el paisaje y profundiza los negros.',
    REPORTAJE64:'Marca las sombras sin saturar el color.', CRUZADO100:'Cruza luces amarillas con sombras azules.', PLATA200:'Deja una foto metálica casi sin color.',
    REVES200:'Baña la escena en rojo y naranja.', PURPURA400:'Vuelve púrpura el follaje y verde agua el cielo.',
    BNFINO100:'Conserva detalle con grano muy fino en blanco y negro.', BNCLASICO400:'Dale grano de reportaje al blanco y negro.',
    BNORTO80:'Oscurece los rojos y aclara el cielo.', BNNOCHE3200:'Haz visible el grano en una noche en blanco y negro.',
    PLANA:'Escanea la página entera, de frente y con luz pareja.', CONTINUA:'Crea una textura que se repite sin costuras.'
  };
  const modulos = {
    cam:[6,'Escoge una cámara y toma una foto.'], portal:[2,'Abre una ventana visual con las manos.'],
    ascii:[2,'Dibuja la imagen con letras.'], sflow:[2,'Mezcla siluetas con letras en movimiento.'], scrash:[2,'Rompe y arrastra el color de la imagen.'],
    sono:[5,'Dibuja las ondas de lo que escuchas.'], wmp:[5,'Anima escenas al ritmo de tu música.'],
    edit:[4,'Mezcla fotos, video, texto y trazos por capas.'], fusion:[4,'Mezcla la cámara con distorsión en vivo.'],
    estampillas:[3,'Diseña una estampilla o un pliego para tus fotos.'], stage:[5,'Mezcla y proyecta visuales en vivo.']
  };
  // id, grupo, nombre visible, resultado, ruta manual, cámara de partida, gesto sin tecla.
  const herramientas = [
    ['video',6,'VIDEO','Graba el look que ves en el visor.','Cámara › Foto o video','DSI:STD'],
    ['gif',6,'GIF','Guarda una animación corta en píxel.','DIGITAL › VIRTUAL › Variantes › PÍXEL FINO › GIF','CONSOLA:PIXEL'],
    ['texto',4,'TEXTO','Escribe sobre la lámina de tu foto.','DIGITAL › VIRTUAL › Variantes › PÍXEL FINO › TEXTO','CONSOLA:PIXEL'],
    ['firma',4,'FIRMA','Firma la imagen con el dedo.','DIGITAL › VIRTUAL › Variantes › PÍXEL FINO › FIRMA','CONSOLA:PIXEL'],
    ['favoritos',6,'Favoritos','Guarda la cámara y sus ajustes en la estrella.','Cámara › ★','DSI:STD'],
    ['rafaga',6,'VARIOS','Haz varias versiones de una toma con tus favoritos.','Cámara › ★ › VARIOS','DSI:STD'],
    ['cuadro',6,'Cuadro','Cambia la proporción de la foto desde el marco.','Cámara › Cuadro','DSI:STD'],
    ['pellizco',6,'Zoom con dos dedos','Acerca un detalle con dos dedos.','Cámara › Pellizca el visor','DSI:STD',true],
    ['deslizar',6,'Deslizar entre favoritos','Recorre tus looks guardados con el dedo.','Cámara › Guarda favoritos › Desliza en el visor','DSI:STD',true],
    ['escucha',5,'SIGUE EL SONIDO','Mueve el look al ritmo del lugar.','DIGITAL › DSi › Variantes › SIGUE EL SONIDO','DSI:STD'],
    ['golpe',5,'DISPARA AL GOLPE','Dispara cuando el micrófono detecte un golpe.','DIGITAL › VFD › Variantes › DISPARA AL GOLPE','VFD:STD'],
    ['pasar',7,'PASAR','Pasa un look guardado por enlace o código QR.','CLON › LOOKS › Elige un look › PASAR','CLON:NUEVO'],
    ['recibir',7,'RECIBIR UN LOOK','Abre en tu cámara el look que te compartieron.','CLON › LOOKS › Recibir','CLON:NUEVO'],
    ['carrete',7,'Carrete','Revisa las tomas guardadas en este navegador.','Cámara › Carrete',''],
    ['guardar',7,'Guardar mis tomas','Lleva las tomas a Fotos, Descargas o tu carpeta.','Carrete › Compartir, Bajar o Carpeta',''],
    ['respaldo',7,'Respaldo','Copia tus ajustes y, si quieres, tus tomas.','Modos › Guía › Privacidad y respaldo › Respaldo',''],
    ['mudanza',7,'Mudanza','Lleva ajustes y tomas de una casa a otra.','Respaldo › Guardar mis cosas › Abrir un respaldo',''],
    ['interfaz',8,'INTERFAZ','Usa la cámara con una botonera plana.','Modos › Piel',''],
    ['objeto',8,'OBJETO','Convierte la cámara en un aparato con relieve.','Modos › Piel',''],
    ['principal',8,'TEMA CLARO','Usa el acabado claro.','Modos › Tema',''],
    ['oscuro',8,'TEMA OSCURO','Usa el acabado oscuro.','Modos › Tema',''],
    ['instalar',8,'Instalar','Abre FLIP desde la pantalla de inicio.','Guía › Instalar',''],
    ['offline',8,'Sin conexión','Usa la cámara después de guardar la app sin conexión.','Guía › Sin conexión','',true],
    ['plantillas',6,'Plantillas','Elige el resultado por su foto.','Modos › Plantillas','']
  ];
  const controles = [
    ['filmEv','EXPOSICIÓN','Desliza la rueda para aclarar u oscurecer la película.','cam'],['filmIso','ISO','Fija la sensibilidad en celulares compatibles con control manual.','film-body'],
    ['filmVelocidad','VELOCIDAD','Alarga las luces o congela el movimiento.','film-body'],['filmFocus','ENFOQUE','Elige la distancia que quieres ver nítida.','film-body'],
    ['filmLuces','LUCES','Extiende el brillo alrededor de las luces.','cam'],['filmResplandor','RESPLANDOR','Extiende un halo alrededor de las luces intensas.','cam'],
    ['filmDifusion','DIFUSIÓN','Suaviza los bordes brillantes.','cam'],['filmPush','EMPUJE','Cambia el contraste y el grano del revelado.','cam'],
    ['filmFormat','FORMATO','Desliza la rueda para cambiar el tamaño aparente del grano.','cam'],['filmPaper','PAPEL','Decide el contraste de la copia.','cam'],
    ['filmFilter','FILTRO','Cambia el contraste entre colores en blanco y negro.','cam'],['filmToner','VIRADO','Tiñe una copia en blanco y negro.','cam'],
    ['filmLight','LUZ','Ajusta la película a la luz de la escena.','cam'],['filmGrain','GRANO','Elige si se ve el grano de la película.','cam'],
    ['filmCyan','CIAN','Corrige el cian de la copia.','head'],['filmMagenta','MAGENTA','Corrige el magenta de la copia.','head'],
    ['filmYellow','AMARILLO','Corrige el amarillo de la copia.','head'],['filmCopy','COPIA','Aclara u oscurece el papel.','head'],
    ['filmAcutancia','ACUTANCIA','Define los bordes de la foto.','film-body']
  ];
  // Pantallas con herramientas propias. El destino abre su página o añade la capa elegida.
  const paginas={
    stage: [
      ['src','IMAGEN','Combina la cámara con un generador de fondo.'],['mix','MEZCLA','Mezcla dos señales y recorta por brillo.'],
      ['fb','ECO','Deja una estela con los cuadros anteriores.'],['geo','FORMA','Dobla el cuadro con espejos, mosaicos y giros.'],
      ['col','COLOR','Cambia la paleta de la proyección.'],['sig','EFECTOS','Rompe la imagen con ruido y fallas de señal.'],
      ['mod','RITMO','Conecta sonido y ritmos a los mandos.'],['out','SALIDA','Prepara una proyección limpia en otra pantalla.']],
    estampillas:[
      ['plantilla','PLANTILLA','Parte de una estampilla ya diseñada.'],['color','COLOR','Cambia las franjas de color.'],
      ['papel','PAPEL','Elige papel, desgaste y matasellos.'],['forma','FORMA','Cambia el formato y el dentado.'],
      ['imagen','IMAGEN','Elige cómo entra la foto en la estampilla.'],['pliego','PLIEGO','Arma una hoja con varias estampillas.']],
    edit:[
      ['Trazo','DIBUJO','Dibuja encima de tu imagen.'],['Etiqueta','ETIQUETA','Pon una etiqueta de papel sobre la imagen.'],
      ['Texto','TEXTO','Escribe textos con cinco letras y acomódalos.'],['Ventana','VENTANA','Abre una ventana en la capa.'],
      ['Cam','FILTRO','Apila otra cámara sobre la imagen.'],['Glitch','GLITCH','Deforma una capa de video.'],
      ['Ascii','ASCII','Convierte una capa en letras.'],['Flow','FLOW','Mezcla siluetas con el resto de tus capas.'],
      ['Textura','TEXTURA','Pon una textura guardada encima de la imagen.']],
    portal:[['ASCII','ASCII','Llena la ventana de letras.'],['SONO','SONO','Dibuja ondas de sonido dentro de la ventana.'],['WMP','ESCENAS','Pon un visualizador musical dentro de la ventana.']]
  };
  const rutaPagina={stage:'STAGE › TALLER',estampillas:'ESTAMPILLAS › Parámetros',edit:'ESTUDIO › CAPAS › +',portal:'Modos › CÁMARA › PORTAL › Abre una ventana'};
  const plantillas=['FILM:VIVA50','PRENSA:ENGR','CONSOLA:PIXEL','VFD:NEON'];
  const novedades={plantillas:1};
  const otras=[
    ['barrido','Barrido','Escanea una superficie más grande que el cuadro.','ESCÁNER › Mantén el disparador y recorre la superficie','ESCANER:PLANA',true],
    ['texturas','TEXTURAS','Vuelve a usar una superficie escaneada.','ESCÁNER › TEXTURAS','ESCANER:PLANA'],
    ['doble-toque','Zoom con dos toques','Alterna entre el encuadre completo y el doble de aumento.','Cámara › Dos toques en el visor','DSI:STD',true],
    ['invertir','INVERTIR','Haz crecer el coral en las sombras.','VFD › REACCIÓN › INVERTIR','VFD:REAC'],
    ['falso','FALSO COLOR','Encuentra zonas demasiado claras u oscuras antes de disparar.','FILM › Parámetros › CÁMARA › FALSO COLOR','FILM:RETRATO400'],
    ['proteger','PROTEGER','Conserva detalle en luces altas con un sensor compatible.','FILM › Parámetros › CÁMARA › PROTEGER','FILM:RETRATO400'],
    ['doble','DOBLE','Superpón dos tomas en una sola foto.','FILM › Parámetros › CÁMARA › DOBLE','FILM:RETRATO400'],
    ['flash','FLASH','Ilumina el primer plano cuando el sensor admite linterna.','FILM › Parámetros › CUERPO › FLASH','FILM:RETRATO400'],
    ['lut','LUT','Lleva el color de la película a otro editor.','FILM › Parámetros › SALIDA › LUT','FILM:RETRATO400'],
    ['archivos','ARCHIVOS','Revela un lote de fotos con la misma película.','FILM › Parámetros › SALIDA › ARCHIVOS','FILM:RETRATO400']
  ];
  const foto = (f,v) => './body/look-'+encodeURIComponent(f)+(v?'-'+encodeURIComponent(v):'')+'.webp';
  function fichas() {
    const out=[];
    const add=(id,g,nombre,frase,ruta,imagen,destino,oculta=false)=>out.push({id,grupo:grupos[g],nombre,frase,ruta,imagen,destino,oculta,nueva:novedades[id] || 0});
    for(const [f,c] of Object.entries(CAM_FAMILIES)){
      const [g,frase]=familias[f] || [2,'Prueba esta cámara en tu escena.'];
      const nombre=c.displayLabel || c.label, base=(c.grupo || 'digital').toUpperCase()+' › '+nombre;
      const variantes=c.variants.filter(v=>!v.oculta);
      const primera=variantes[0]; if(!primera) continue;
      const imagen=v=>foto(f,f==='CLON'?'NUEVO':v);
      add('cam-'+f,g,nombre,frase,base,imagen(primera.id),{modulo:'cam',familia:f,variante:primera.id});
      for(const v of variantes) add(f+':'+v.id,g,v.label,frases[f+':'+v.id] || frases[v.id] || frases[v.label] || frase,c.porVariante ? 'FILM › '+v.label : variantes.length>1 ? base+' › Variantes › '+v.label : base,imagen(v.id),{modulo:'cam',familia:f,variante:v.id});
    }
    for(const [,modo,,,subs] of flipShell.modes) for(const [key,label] of subs){
      const [g,frase]=modulos[key] || [4,'Abre este modo para crear una imagen.'];
      add('modo-'+key,g,label,frase,'Modos › '+modo+(modo===label?'':' › '+label),'./guia/'+key+'.webp',{modulo:key});
    }
    add('modo-up',4,'UPLOAD','Aplica una cámara a un archivo local.','Guía › UPLOAD','./guia/up.webp',{modulo:'up'},true);
    for(const [id,g,nombre,frase,ruta,look,oculta] of herramientas){
      const [familia,variante]=look.split(':');
      add(id,g,nombre,frase,ruta,'./guia/'+id+'.webp',{modulo:'cam',familia,variante,accion:id},oculta);
    }
    for(const [id,nombre,frase,seccion] of controles){
      const grupo={cam:'CÁMARA',head:'CABEZAL','film-body':'CUERPO'}[seccion];
      const bn=['filmFilter','filmToner'].includes(id);
      add(id,6,nombre,frase,'FILM › Parámetros › '+grupo+' › '+nombre,'./guia/'+seccion+'-ajustes.webp',
        {modulo:'cam',familia:'FILM',variante:bn?'BNFINO100':'RETRATO400',seccion,control:id});
    }
    for(const [modulo,opciones] of Object.entries(paginas))for(const [pagina,nombre,frase] of opciones){
      add(modulo+'-'+pagina,modulos[modulo][0],nombre,frase,rutaPagina[modulo]+' › '+nombre,'./guia/'+modulo+'-'+pagina+'.webp',{modulo,pagina});
    }
    for(const [id,nombre,frase,ruta,look,oculta] of otras){
      const [familia,variante]=look.split(':');
      add(id,id==='texturas'?4:6,nombre,frase,ruta,foto(familia,variante),{modulo:'cam',familia,variante,accion:id},oculta);
    }
    for(const paleta of flipPiel.paletas){
      const nombre='PALETA '+({petroleo:'PETRÓLEO',anil:'AÑIL'}[paleta] || paleta.toUpperCase());
      add('piel-'+paleta,8,nombre,'Cambia los colores de la piel INTERFAZ.','Modos › Piel INTERFAZ › Paleta','./guia/interfaz.webp',{modulo:'cam',accion:'paleta',paleta});
    }
    return out;
  }
  const muestras=[...Object.entries(paginas).flatMap(([m,ps])=>ps.map(([p])=>m+'-'+p)),...Object.keys(modulos),'up',...herramientas.map(t=>t[0]),'cam-ajustes','film-body-ajustes','head-ajustes'];
  return {fichas,plantillas,archivos:muestras.map(id=>'./guia/'+id+'.webp'),edicion:Math.max(...Object.values(novedades))};
})();
