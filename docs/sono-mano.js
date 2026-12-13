// Tinta de SONO · Diseños de trayectoria, en unidades de la etiqueta de cinta.
// Escala de la mano: línea de asiento 21, ojo 10, asta 1, descendente 30.
// API sin DOM: sonoMano(texto, {x,y,ancho,alto}, semilla) → [{d,grosor,opacidad}, ...].
// d es un recorrido SVG absoluto. Sin relleno, unión y punta redondas, tinta #173451.
// sonoMano.rotulo(texto, caja, semilla, {escala, renglones}) escribe un título real sobre un soporte sin bajar del
// mínimo legible (dos renglones o puntos suspensivos). La cargan a demanda los aparatos que escriben a mano.
(() => {
  'use strict';
  // Avance, primer ductus, segundo ductus. El ancho incluye el remate de salida.
  const signos = {
    A:[27,'M0 22Q12 12 22 1Q20 19 24 22M4 15Q12 12 26 12','M-1 23L22 1Q20 15 25 21M3 16L26 11'],
    B:[32,'M5 24L13 4M0 12Q24 -4 29 4C33 9 19 12 12 13C38 9 29 24 7 21','M5 22Q10 10 14 3M0 12C26 -6 42 3 13 12Q31 10 26 16Q21 24 5 21'],
    C:[24,'M24 8C33 -9 6 4 2 15Q-2 28 23 16','M23 6Q25 -3 10 6C-6 18 0 29 24 15'],
    D:[30,'M6 22L16 3M1 9Q17 -2 26 4C38 12 13 24 3 21','M4 21Q13 9 14 3M1 8C36 -10 41 20 4 21'],
    E:[23,'M23 5Q21 -1 12 4Q2 10 15 11Q-2 13 2 20Q6 24 22 16','M24 3Q18 0 10 4L2 22L22 17M4 14L19 10'],
    F:[25,'M1 9Q1 5 12 4L27 1M16 4Q6 22 3 24M3 14L20 11'],
    G:[27,'M24 7C29 -6 4 4 1 17Q0 27 22 15L14 27M11 15L27 12'],
    H:[28,'M13 2L1 21M26 2Q14 20 19 21Q22 21 28 17M1 15Q14 11 25 10'],
    I:[16,'M6 5L19 1M15 3L4 21M0 22L15 18','M6 5Q11 1 18 2L3 21L14 19'],
    J:[21,'M9 5L24 1M21 2L11 20C5 30 -5 25 4 16'],
    K:[26,'M14 2L2 22M27 1L6 14Q17 13 20 19Q22 23 26 19'],
    L:[23,'M1 16C18 9 21 -3 15 1Q11 4 4 19L0 22C7 17 15 24 24 17','M2 12Q13 -1 17 2L3 21Q10 17 16 20Q19 21 23 17'],
    M:[36,'M0 22L16 2L12 18L33 1Q21 28 35 17','M0 22Q12 3 16 2L12 17Q23 7 33 1Q23 28 35 17'],
    N:[29,'M0 22L15 2Q12 16 15 22Q21 10 31 0','M0 22Q9 11 13 1Q12 16 16 21L30 0'],
    O:[26,'M21 4C15 -4 -6 17 4 21C15 25 34 1 20 3Q14 4 13 10','M20 3C13 0 -2 14 3 20C11 27 32 6 22 3Q16 1 10 8'],
    P:[26,'M2 24L14 3M0 11Q14 0 24 3C34 6 16 16 8 14'],
    Q:[28,'M21 4C11 -3 -4 18 4 21C16 25 34 -2 17 3M11 16Q20 24 27 23'],
    R:[28,'M2 23L14 3M0 11C18 -5 41 2 10 13Q16 12 20 19Q23 22 28 17','M2 22L13 4M1 10Q19 -1 25 4Q28 10 9 13C17 11 18 27 28 17'],
    S:[24,'M23 7Q30 -2 16 3Q-2 10 12 12C37 15 -9 28 3 17','M24 5C26 -2 9 4 6 9Q5 11 16 13C28 16 0 26 1 19L4 16'],
    T:[25,'M0 8Q3 4 17 3L29 1M18 3Q11 12 6 23','M1 7L29 1M18 4L6 22'],
    U:[27,'M12 2Q-3 22 5 21Q14 19 26 2C21 11 12 28 27 17','M11 1C-8 30 8 26 25 2Q12 29 27 17'],
    V:[24,'M7 2Q3 10 3 22L25 1'],
    W:[35,'M9 2Q3 10 2 22L21 3L17 21Q32 10 36 1'],
    X:[26,'M7 3Q15 10 18 19Q20 23 25 18M26 2L0 22'],
    Y:[25,'M8 2Q-2 26 25 2L10 23Q-2 38 3 24Q6 19 21 15'],
    Z:[26,'M4 7Q17 2 26 3L1 21Q10 18 16 20Q21 22 25 17M6 14L20 11'],

    a:[22,'M15 11Q10 6 3 15C-4 25 10 23 15 12Q10 26 22 18','M14 12C5 3 -5 26 7 20Q11 18 16 10Q9 25 22 17'],
    b:[19,'M0 18Q16 7 13 1Q9 1 2 20C15 3 23 12 9 20Q3 23 4 17Q11 22 19 16','M0 18L12 2L3 19C16 3 24 12 9 21Q1 23 6 17Q11 22 19 17'],
    c:[16,'M12 14C19 4 2 10 1 18Q1 25 16 17','M13 13Q13 6 5 13C-4 21 4 24 16 16'],
    d:[22,'M14 12C7 5 -5 24 5 21Q14 18 21 1Q4 30 22 17','M14 12Q9 7 2 16C-3 26 9 22 22 1L13 18Q12 24 22 17'],
    e:[16,'M0 17Q15 13 12 10C9 7 0 15 2 19Q4 24 16 17','M0 17C20 12 12 5 5 13C-3 21 6 24 16 16'],
    f:[16,'M0 18C18 8 19 -4 13 2Q8 9 0 28C-1 34 8 25 5 18L16 16M2 13L15 10'],
    g:[20,'M15 12C7 4 -6 25 6 20L16 11L8 25C3 34 -8 31 0 26Q6 22 20 17','M15 12Q10 6 2 16Q-2 27 16 11L7 27Q-3 35 -2 27Q4 22 20 17'],
    h:[24,'M0 18L11 1L1 20Q18 2 16 15Q13 27 24 16','M0 18C17 1 12 -3 9 4L2 21Q22 0 16 17Q15 24 24 17'],
    i:[12,'M0 17L5 10Q-3 29 12 16','M0 18L6 10Q0 25 12 17'],
    j:[11,'M0 17L8 10L1 25C-4 35 -11 30 -6 26Q-4 24 11 17'],
    k:[19,'M0 18L12 1L2 21M17 10L5 16Q11 14 12 19Q13 23 19 17'],
    l:[12,'M0 17C12 10 17 -4 11 2Q5 8 2 18Q2 24 12 17','M0 18Q13 6 12 1Q9 0 3 14C-1 24 5 22 12 16'],
    m:[32,'M0 18L7 10L2 21Q21 1 13 20C22 10 28 6 24 17Q22 24 32 17','M0 17L6 11L3 20Q19 3 13 20C24 7 27 9 24 16Q21 25 32 16'],
    n:[22,'M0 18L7 10L2 21Q22 1 14 17Q13 24 22 17','M0 17L7 11L2 20C18 4 18 10 15 16Q11 25 22 17'],
    o:[18,'M12 11C5 6 -5 24 6 21Q14 18 14 11Q9 10 10 14Q12 17 18 13','M13 11C8 7 -4 20 4 21Q10 22 15 11C7 9 10 19 18 14'],
    p:[21,'M0 17L9 9L-3 29M5 17C17 3 23 11 10 20Q5 22 6 18Q11 22 21 16','M0 18L8 10L-2 29M6 16Q23 2 15 15Q10 22 6 19Q11 21 21 17'],
    q:[20,'M14 12C8 3 -6 25 6 20Q11 17 16 10L7 29Q7 24 20 17'],
    r:[18,'M0 18L8 10Q3 17 13 11Q17 9 13 14Q8 24 18 17','M0 17Q10 11 6 9L3 20Q12 7 15 11C17 12 6 25 18 17'],
    s:[16,'M0 18L11 9Q9 13 11 16C12 22 0 23 3 19Q9 22 16 17','M0 17Q11 11 10 9Q9 12 11 16Q12 23 3 20L6 18Q10 21 16 16'],
    t:[14,'M0 18L10 4Q-6 30 14 16M1 12L14 10','M0 17L11 3Q-4 29 14 17M2 13L14 10'],
    u:[22,'M0 17L6 10C-5 29 11 21 16 10Q8 26 22 17','M0 17L7 10Q-3 31 17 10C11 18 12 25 22 16'],
    v:[18,'M0 18L6 10Q1 32 15 11Q11 16 18 14','M0 17Q5 12 5 10C3 26 9 23 15 10Q13 16 18 14'],
    w:[29,'M0 17L7 10Q-2 31 15 10Q10 32 26 10Q24 16 29 13'],
    x:[18,'M4 10Q9 13 10 19Q11 22 18 17M16 10L0 21'],
    y:[21,'M0 17L6 10Q-4 30 16 11L8 24C2 35 -8 31 -1 26Q3 23 21 17','M0 18L7 10Q-3 31 17 10Q13 21 7 28C3 33 -5 31 -2 27Q1 24 21 16'],
    z:[18,'M0 15Q4 11 14 11L2 21C20 14 10 30 2 30Q-5 28 18 17'],

    '0':[17,'M12 4C5 1 -4 23 5 22C14 21 21 1 11 4'],
    '1':[12,'M1 11L11 4L3 22M0 22L10 20'],
    '2':[19,'M4 9Q13 0 16 5C20 10 5 16 1 22Q9 19 18 20'],
    '3':[17,'M3 8Q13 1 16 5Q19 8 8 13C23 10 9 27 1 20'],
    '4':[18,'M11 3L0 16L18 14M15 5L8 23'],
    '5':[18,'M19 3L8 5L3 13C22 5 15 25 1 21'],
    '6':[17,'M17 3C4 6 -5 25 7 22C18 19 17 7 3 14'],
    '7':[18,'M3 7L18 3Q10 11 3 23M5 15L16 12'],
    '8':[17,'M5 11C23 2 8 0 4 9C1 15 23 21 4 23C-8 23 5 11 11 8'],
    '9':[17,'M14 10Q11 2 6 8Q-3 20 13 12Q11 21 2 24'],
    '.':[7,'M2 21L3 20'], ',':[8,'M4 20L0 25'], '/':[19,'M0 25L16 1'],
    '-':[14,'M1 15L12 13'], '&':[24,'M23 11C13 27 -6 23 6 14C29 3 13 -3 10 7Q8 13 21 22'],
    "'":[7,'M6 2L2 8'], '!':[9,'M3 16L11 3M0 21L1 20'],
    '?':[17,'M3 7C15 -4 24 6 10 12L6 16M3 21L4 20'],
    '(':[11,'M14 1Q-3 13 4 25'], ')':[11,'M7 1Q14 10 -1 25'],
    '¿':[16,'M13 6L14 5M11 10Q-6 21 4 23Q9 24 13 20'],
    '¡':[10,'M9 8L10 7M7 12L0 25'], ':':[8,'M6 11L7 10M2 21L3 20'],
    '+':[16,'M1 15L15 13M11 7L5 21'], ' ':[10,'']
  };

  function dados(semilla) {
    let s = 2166136261;
    for (const c of String(semilla)) s = Math.imul(s ^ c.codePointAt(0), 16777619);
    return () => ((s = (Math.imul(1664525,s) + 1013904223) >>> 0) / 4294967296 - .5);
  }
  // Muestrear cada gesto en el espacio del plumón hace el temblor independiente de pantalla y DPR.
  function gesto(d) {
    const a = d.match(/[MLQC]|-?\d+(?:\.\d+)?/g) || [], pluma = [];
    let i=0, linea, ultimo;
    const punto = () => [+a[i++],+a[i++]];
    while (i < a.length) {
      const tipo = a[i++];
      if (tipo === 'M') { ultimo=punto(); linea=[ultimo]; pluma.push(linea); continue; }
      const p=[ultimo];
      if (tipo==='C') p.push(punto());
      if (tipo==='C'||tipo==='Q') p.push(punto());
      p.push(punto());
      let l=0;
      for (let k=1;k<p.length;k++) l+=Math.hypot(p[k][0]-p[k-1][0],p[k][1]-p[k-1][1]);
      const n=Math.max(1,Math.ceil(l/1.25));
      for(let j=1;j<=n;j++){
        const t=j/n, a=1-t;
        const b=p.length===2?[a,t]:p.length===3?[a*a,2*a*t,t*t]:[a*a*a,3*a*a*t,3*a*t*t,t*t*t];
        let x=0,y=0;
        for(let k=0;k<p.length;k++){x+=p[k][0]*b[k];y+=p[k][1]*b[k]}
        linea.push([x,y]);
      }
      ultimo=p[p.length-1];
    }
    return pluma;
  }
  const modelos = Object.create(null);
  for (const [letra,[avance,...versiones]] of Object.entries(signos))
    modelos[letra]={avance,versiones:versiones.map(gesto)};
  const marcas = { agudo:gesto('M-2 6L4 1'), alto:gesto('M-2 -1L4 -5'),
    tilde:gesto('M-6 6Q-3 2 0 5Q3 7 6 3'), onda:gesto('M-6 -1Q-3 -5 0 -2Q3 0 6 -4'),
    par:gesto('M-3 6L-2 5M4 5L5 4'), parAlta:gesto('M-3 -1L-2 -2M4 -2L5 -3'),
    punto:gesto('M0 6L1 5') };
  const eje = { a:13,e:11,i:7,o:12,u:15,n:16,j:10,A:22,E:19,I:15,O:18,U:22,N:21 };
  function letra(ch) {
    const [base,signo]=ch.normalize('NFD');
    const mayus=base>='A' && base<='Z';
    const extra=signo==='\u0301' ? (mayus?'alto':'agudo') :
      signo==='\u0303' ? (mayus?'onda':'tilde') : signo==='\u0308' ? (mayus?'parAlta':'par') :
      base==='i'||base==='j'?'punto':null;
    return {base, extra, ...(modelos[base] || modelos['?'])};
  }
  function palabra(linea,ruido,contador){
    let lapiz=0, anterior='', salida=null, y0=Infinity,y1=-Infinity,x0=Infinity,x1=-Infinity;
    const trazos=[], desde=[], hasta=[];
    function anotar(puntos,grosor,opacidad) {
      for (const [x,y] of puntos) {
        x0=Math.min(x0,x); y0=Math.min(y0,y); x1=Math.max(x1,x); y1=Math.max(y1,y);
      }
      trazos.push({puntos,grosor,opacidad});
    }
    for(const ch of linea) {
      const {base,versiones,avance,extra}=letra(ch);
      desde.push(lapiz);
      if(base===' '){lapiz+=avance;salida=null;anterior='';hasta.push(x1);continue}
      if(contador[base]==null)contador[base]=ruido()>.26?1:0;
      const forma=versiones[contador[base]++ % versiones.length];
      const ancho=1+ruido()*.07, alto=1+ruido()*.066, giro=ruido()*.085;
      const dx=lapiz, dy=.41*Math.sin(dx*.034)+ruido()*.86;
      const fuerza=1.69+ruido()*.24;
      const arranque=/[a-z]/.test(base), une=salida && arranque && base!=='x';
      let entrada=null, final=null, min=Infinity;
      function trazar(grupo,desfase=0,marca=false) {
        for (const linea of grupo) {
          let tx=0,ty=0;
          const pts=linea.map(([x,y])=>{
            tx=.55*tx+.17*ruido();ty=.55*ty+.17*ruido();
            const u=dx+(x+desfase)*ancho+(21-y)*giro+tx,v=dy+21+(y-21)*alto+ty;
            if(!marca && y>11 && y<21 && x<7){
              const dist=Math.abs(y-16)*.47+Math.abs(x-1);
              if(dist<min){min=dist;entrada=[u,v]}
            }
            return [u,v];
          });
          anotar(pts,marcador(pts),.955);
          // La cara ancha deja una segunda pasada breve en el descenso, como en el palo de la B.
          let inicio=-1;
          for(let j=1;j<=pts.length;j++){
            const baja=j<pts.length && pts[j][1]-pts[j-1][1]>.43;
            if(baja && inicio<0)inicio=j-1;
            if(!baja && inicio>=0){
              if(j-inicio>=4)anotar(pts.slice(inicio,j).map(([x,y])=>[x+.18,y+.07]),fuerza*1.14,.58);
              inicio=-1;
            }
          }
          const fin=pts[pts.length-1];
          if(!marca && fin[0]>dx+avance*ancho-1.6 && fin[1]>10 && fin[1]<20)final=fin;
        }
        function marcador(p){return p.length<=2?2.32:marca?1.78:fuerza}
      }
      trazar(forma);
      if(extra)trazar(marcas[extra],eje[base]??avance*.63,true);
      // Hilo ascendente entre gestos. En ll, ri, de y la se vuelve a apoyar la punta.
      if(une && entrada) {
        const [x,y]=salida,[u,v]=entrada;
        const puente=/^(ll|ri|de|la|el|en|st|os|ar)$/.test(anterior+base);
        if(u-x<10 && u>=x-1.4){
          const cx=(x+u)*.5,cy=Math.max(y,v)+(puente?1.38:.43);
          const pts=[];
          for(let i=0;i<=6;i++){
            const t=i/6,b=1-t;
            pts.push([x*b*b+2*b*t*cx+u*t*t,y*b*b+2*b*t*cy+v*t*t]);
          }
          anotar(pts,puente?1.64:1.41,.91);
        }
      }
      anterior=base;
      salida=arranque?final:null;
      lapiz+=avance*ancho+(salida ? .25 : 1.85)+ruido()*.52;
      hasta.push(x1);
    }
    return {trazos,x0,y0,w:x1-x0,h:y1-y0,desde,hasta};
  }
  const normalizar = texto => String(texto??'').normalize('NFC').replace(/[‘’´]/g,"'").replace(/[–—]/g,'-')
    .replace(/…/g,'...').replace(/\r\n?/g,'\n').replace(/[^\S\n]/g,' ').trim();
  // Los renglones con su tinta real y la escala que cabe en la caja.
  function componer(normal, semilla) {
    const r=dados(semilla),contador=Object.create(null);
    const filas=normal.split('\n').map(t=>palabra(t,r,contador));
    // Se ajusta por la tinta real, incluidos acentos, colas y margen de la punta redonda.
    const paso=40, total=(filas.length-1)*paso;
    let arriba=Infinity, abajo=-Infinity, anchoMax=0;
    filas.forEach((f,i)=>{
      if(!f.trazos.length)return;
      arriba=Math.min(arriba,f.y0+i*paso);abajo=Math.max(abajo,f.y0+f.h+i*paso);
      anchoMax=Math.max(anchoMax,f.w);
    });
    return {filas,paso,total,arriba,abajo,anchoMax,
      porAncho:ancho=>ancho/(anchoMax+2.9), porAlto:alto=>alto/Math.max(24,abajo-arriba+2.9,total+20)};
  }
  function trazar(c, x, y, ancho, alto, alinear) {
    const {filas,paso,arriba,abajo}=c;
    if(arriba===Infinity)return [];
    const k=Math.min(c.porAncho(ancho),c.porAlto(alto));
    const sy=y+alto*.5-(arriba+abajo)*.5*k;
    const salida=[];
    const valor=n=>Math.round(n*10000)/10000;
    filas.forEach((f,i)=>{
      if(!f.trazos.length)return;
      const libre=ancho-(f.w+2.9)*k;
      const sx=x+(alinear==='izquierda'?0:alinear==='derecha'?1:.5)*libre+(1.45-f.x0)*k;
      for(const t of f.trazos){
        const d=t.puntos.map(([u,v],j)=>(j?'L':'M')+valor(sx+u*k)+' '+valor(sy+(v+i*paso)*k)).join('');
        salida.push({d,grosor:valor(t.grosor*k),opacidad:t.opacidad});
      }
    });
    return salida;
  }
  function medidas(caja) {
    const {x=0,y=0,ancho=caja.w??caja.width,alto=caja.h??caja.height,alinear='centro'}=caja||{};
    return [x,y,ancho,alto].every(Number.isFinite)&&ancho>0&&alto>0 ? {x,y,ancho,alto,alinear} : null;
  }
  function sonoMano(texto, caja, semilla=98) {
    const m=medidas(caja);
    if (!m) return [];
    const normal=normalizar(texto);
    if(!normal)return [];
    return trazar(componer(normal,semilla),m.x,m.y,m.ancho,m.alto,m.alinear);
  }
  // Un título real sobre un soporte: nunca se encoge por largo bajo MINIMO píxeles CSS de ojo (la altura de la
  // «a»: 11 unidades de la mano). Antes se parte en dos renglones por palabra si caben a esa altura; si tampoco,
  // se recorta con puntos suspensivos (por palabra y, si una sola no cabe, por letra). Una caja tan baja que ni un
  // título corto alcanza el mínimo escribe todo a la altura que permite (eso no es encogerse por largo).
  // op: {escala: píxeles CSS por unidad de la caja, renglones: 1 | 2, minimo}. → {trazos, texto, renglones, ojo, recortado}
  // (el mismo objeto para los mismos datos: no se modifica). Mínimo medido a 741 × 395 @2: con 4,5 px de ojo las
  // panzas de a, e y o siguen abiertas; a 4 px se cierran.
  const OJO=11, MINIMO=4.5;
  const memoria=new Map();
  function rotulo(texto, caja, semilla=98, op={}) {
    const llave=JSON.stringify([texto,caja,semilla,op]);
    if(memoria.has(llave))return memoria.get(llave);
    const r=rotular(texto,caja,semilla,op);
    if(memoria.size>63)memoria.delete(memoria.keys().next().value);
    memoria.set(llave,r);
    return r;
  }
  // Medidas que no dependen del título: el alto de dos renglones y lo que ocupan los puntos suspensivos.
  const fijas=componer('Ag\nAg',1), puntos=componer('a...',1).anchoMax-componer('a',1).anchoMax;
  function rotular(texto, caja, semilla, op) {
    const m=medidas(caja), escala=op.escala||1, minimo=op.minimo??MINIMO, maxR=op.renglones>1?2:1;
    const normal=normalizar(texto).replace(/\s+/g,' ');
    if(!m||!normal)return {trazos:[],texto:'',renglones:0,ojo:0,recortado:false};
    const k=c=>Math.min(c.porAncho(m.ancho),c.porAlto(m.alto));
    const ojo=c=>OJO*k(c)*escala;
    // Los puntos suspensivos se escriben con tres puntos de la mano (el repertorio no tiene «…»); se informan como «…».
    const listo=(c,t,r,recortado)=>({trazos:trazar(c,m.x,m.y,m.ancho,m.alto,m.alinear),texto:recortado?t.replace(/\.\.\.$/,'…'):t,renglones:r,ojo:ojo(c),recortado});
    const una=componer(normal,semilla);
    const tope=una.porAlto(m.alto);
    if(ojo(una)>=minimo-1e-9||una.porAncho(m.ancho)>=tope)return listo(una,normal,1,false);
    // Por letra (código a código), dónde empieza cada una y hasta dónde llegó la tinta: el ancho de un tramo sin
    // componerlo otra vez. Las letras de un prefijo gastan los mismos dados que en el título entero; cada propuesta
    // se compone al final para confirmarla.
    const L=Array.from(normal),{desde,hasta}=una.filas[0],x0=una.filas[0].x0;
    const ancho=(a,b)=>hasta[b]-(a?desde[a]:x0);
    const espacios=[];L.forEach((ch,i)=>{if(ch===' ')espacios.push(i)});
    const kmin=minimo/(OJO*escala), alto2=fijas.porAlto(m.alto);
    const dos=maxR>1&&alto2>=kmin-1e-9&&espacios.length>0;
    // Se confirma por el ancho: si la caja es la que limita el alto, el recorte se escribe a la altura que permite.
    const confirma=(t,meta)=>{const c=componer(t,semilla);return c.porAncho(m.ancho)>=meta*(1-1e-6)?c:null};
    // Dos renglones enteros: el corte que deja el renglón más largo más corto.
    if(dos){
      let mejor=null;
      for(const e of espacios){const w=Math.max(ancho(0,e-1),ancho(e+1,L.length-1));if(!mejor||w<mejor.w)mejor={e,w}}
      const t=L.slice(0,mejor.e).join('')+'\n'+L.slice(mejor.e+1).join(''),c=componer(t,semilla);
      if(ojo(c)>=minimo-1e-9)return listo(c,t,2,false);
    }
    // Recorte: dos renglones si a la altura mínima caben (el segundo lleva los puntos), si no uno.
    const meta=dos?kmin:Math.min(kmin,tope), cabeEn=m.ancho/meta-2.9;
    const recorta=t=>t.replace(/[\s.,;:\-/&(]+$/,'')+'...';
    // Desde la letra a: el final de palabra más largo que cabe con los puntos (se prueba también el siguiente a la
    // estimación, que es prudente); si ni la primera palabra cabe, por letra.
    function prueba(a,pre=''){
      const intenta=b=>{const t=pre+recorta(L.slice(a,b+1).join('')),c=confirma(t,meta);return c&&{c,t}};
      const fines=[...espacios.filter(e=>e>a).map(e=>e-1),L.length-1].filter(b=>b>=a);
      let i=fines.findIndex(b=>ancho(a,b)+puntos>cabeEn);
      if(i<0)i=fines.length-1;
      for(let j=i;j>=0;j--){const r=intenta(fines[j]);if(r)return r}
      for(let b=fines[0]-1;b>=a;b--){const r=intenta(b);if(r)return r}
      return null;
    }
    if(dos){
      // Primer renglón: las palabras enteras que caben; el segundo, el resto recortado.
      let e1=-1;
      for(const e of espacios)if(ancho(0,e-1)<=cabeEn)e1=e;
      if(e1>0){
        const r=prueba(e1+1,L.slice(0,e1).join('')+'\n');
        if(r)return listo(r.c,r.t,2,true);
      }
    }
    const r=prueba(0);
    if(r)return listo(r.c,r.t,1,true);
    const c=componer('...',semilla);
    return listo(c,'...',1,true);
  }
  sonoMano.rotulo=rotulo;
  sonoMano.MINIMO=MINIMO;
  sonoMano.OJO=OJO;
  globalThis.sonoMano = sonoMano;
})();
