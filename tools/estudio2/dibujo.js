// Coordenadas de documento independientes del visor y de la densidad de pantalla.
'use strict';
const Dibujo = (() => {
  const palettes = [
    ['ÓXIDO','#e7442c','#271d17','#ffc699','#751d1b','#fbedd1'],
    ['MAREA','#263fb7','#f5eacb','#97c9f3','#111f68','#d4f384'],
    ['PULPA','#ead8bd','#33212d','#d34461','#a98779','#f6a0ae'],
    ['MUSGO','#dbef81','#243829','#729448','#b1c064','#fffcce'],
    ['CARBÓN','#292825','#fff3cb','#ef633e','#726b57','#f5b15d'],
    ['VIOLETA','#b5a3d7','#271a38','#58457b','#dcc5bf','#efe879'],
    ['NIEBLA','#c6d8d6','#172f35','#648c8b','#4b6b7a','#f6ead4'],
    ['COBRE','#ec985f','#321e26','#935345','#f5c47b','#ffe8d3']
  ];
  const fonts=[['BLOQUE','900','Arial Black, Arial, sans-serif'],['EDITORIAL','bold','Georgia, serif'],['CÓDIGO','bold','monospace'],['CURSIVA','italic bold','Georgia, serif']];
  const effects=['LISO','REGISTRO','PERFIL','ESTELA'], motion=['QUIETO','ÓRBITA','RESPIRA','PULSO'];
  const kits=['ORBITAL','PLIEGUE','IRIS','ESTRATOS','ANILLOS','ABANICO','ONDA','PRISMA'];
  const formats=[['CARTEL','4:5',4/5],['HISTORIA','9:16',9/16],['CUADRADO','1:1',1],['PORTADA','16:9',16/9],['AVATAR','1:1',1]];
  const hash=s=>Array.from(s).reduce((n,c)=>(Math.imul(n,31)+c.codePointAt(0))>>>0,7);
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const wrap=(n,len)=>(n%len+len)%len;
  const layoutNames=['DESBORDE','CAMPO','COLUMNA','BANDAS','EMBLEMA','PARTICIÓN','OBLICUA','SILENCIO'];
  const photoModes=['letras','duotono','sangre','letras','sangre','sello','duotono','sangre'];
  function identity(word,serial){
    const seed=hash(word), slot=wrap(serial,8), cycle=Math.floor(serial/8);
    // Un paso impar recorre las ocho posiciones antes de volver a la primera.
    const layout=wrap((seed>>>8)+slot*(1+2*((seed>>>13)%4)),8);
    const edition=wrap(cycle+layout+(seed>>>18),3);
    const draw=hash(word+'|'+serial), mix=Math.imul(draw^(draw>>>16),0x45d9f3b)>>>0;
    return {layout,edition,pal:wrap(seed+3*slot+cycle,8),font:wrap((seed>>>7)+slot+cycle,4),
      effect:wrap((mix>>>9),4),kit:wrap((seed>>>12)+slot+3*cycle,8),motion:1+wrap(mix,3),finish:edition};
  }
  function layers(word){
    const input=Entrada.read(word);
    return [['graphic','GRÁFICO',''],['title','TÍTULO',input.title],['date','FECHA',input.date],['time','HORA',input.time],['place','LUGAR',input.place]].map(([id,label,text])=>({id,role:id,label,text,dx:0,dy:0,scale:1,angle:0}));
  }
  const paletteOf=d=>d.photoMeta?Entrada.palette(d.photoMeta,d.style.pal):palettes[d.style.pal];
  const margin=.055;
  // Rectángulo de la fuente que realmente se ve después de llevarla a sangre.
  function crop(meta,aspect){
    const width=Math.min(1,aspect/meta.aspect),height=Math.min(1,meta.aspect/aspect);
    return {x:clamp(meta.focus.x-width/2,0,1-width),y:clamp(meta.focus.y-height/2,0,1-height),width,height};
  }
  function quiet(box,meta,frame){
    const [cx,cy,w,h]=box, f=meta.focus;
    const x=frame.x+(cx-w/2)*frame.width,y=frame.y+(cy-h/2)*frame.height;
    const bw=w*frame.width,bh=h*frame.height;
    const dx=Math.max(0,Math.min(x+bw,f.x+f.w/2)-Math.max(x,f.x-f.w/2));
    const dy=Math.max(0,Math.min(y+bh,f.y+f.h/2)-Math.max(y,f.y-f.h/2));
    let cost=12*dx*dy/Math.min(bw*bh,f.w*f.h);
    if(meta.energy){
      for(let j=0;j<3;j++)for(let i=0;i<7;i++){
        const gx=clamp(Math.floor((x+bw*(i+.5)/7)*8),0,7);
        const gy=clamp(Math.floor((y+bh*(j+.5)/3)*8),0,7);
        cost+=meta.energy[gy*8+gx]/(255*21);
      }
    }
    return cost;
  }
  const plans=new WeakMap();
  function composition(d){
    const layout=d.style.layout, ed=d.style.edition||0, fmt=d.format;
    const wide=fmt===3,tall=fmt===1,aspect=formats[fmt][2],meta=d.photoMeta;
    const long=(d.objects.find(o=>o.role==='title')?.text||'').trim().length>9;
    const signature=[fmt,layout,ed,long].join('/');
    let cache=plans.get(meta||layoutNames);
    if(!cache){cache=new Map();plans.set(meta||layoutNames,cache);}
    if(cache.has(signature))return cache.get(signature);
    const mx=margin*Math.min(1,1/aspect),my=margin*Math.min(1,aspect);
    const mode=meta?photoModes[layout]:null, photoCrop=meta?crop(meta,aspect):null;
    const left=ed!==1, flip=x=>left?x:1-x;
    let title,graphic,angle=0,dataAngle=0;
    let foot=.92,stack=null,split=null;
    const verticalGrid=wide||(ed===2&&!tall);
    const choose=candidates=>candidates.reduce((best,b)=>quiet(b,meta,photoCrop)<quiet(best,meta,photoCrop)?b:best);
    switch(layout){
      case 0: // El borde corta las astas exteriores, nunca una palabra de una frase.
        title=[.5,[.47,.58,.37][ed],long?.89:1.105,wide?.56:tall?.55:.62];
        graphic=[flip(.78),ed===1?.16:.77,wide?.35:.62,wide?.52:.40];
        foot=ed===1?.06:.94;break;
      case 1: // El motivo es el campo. El título es una pequeña cartela sobre la trama.
        graphic=[[.32,.68,.5][ed],.46,wide?1.45:1.9,tall?1.95:1.65];
        title=[flip(.33),ed===2?.23:.73,wide?.39:.53,wide?.14:.105];
        if(meta)title=choose([title,[.33,.17,.53,.105],[.67,.74,.53,.105],[.67,.19,.53,.105]]);
        foot=title[1]>.5?.94:.88;break;
      case 2:{ // Lomo editorial + contracampo.
        const col=wide?.29:.37;
        let side=left?col/2:1-col/2;
        if(meta)side=choose([[col/2,.4,col,.8],[1-col/2,.4,col,.8]])[0];
        split=side<.5?col:1-col;
        title=[side,ed===2?.31:.25,col-2*mx,wide?.23:.22];
        stack=[side,.57,col-2*mx,.069];graphic=[side<.5?.78:.22,.49,wide?.85:1.32,1.30];break;
      }
      case 3:
        title=[.5,.45,.92,wide?.68:.74];graphic=[flip(.82),.88,.22,.13];foot=.95;break;
      case 4:{ // El contorno viaja con la palabra al editarla.
        const width=wide?.52:(ed===1?.85:.76);
        const height=Math.min(wide?.72:.59,width*aspect*(ed===1?.46:.90));
        title=[.5,ed===2?.37:.49,width,height];
        if(meta){
          const small=wide?.32:.48,sh=small*aspect*(ed===1?.48:.82);
          title=choose([[mx+small/2,my+sh/2,small,sh],[1-mx-small/2,my+sh/2,small,sh],
            [mx+small/2,.83-sh/2,small,sh],[1-mx-small/2,.83-sh/2,small,sh]]);
        }
        graphic=[flip(.84),.19,.23,.23*aspect];foot=.94;break;
      }
      case 5:{ // Tres campos asimétricos, con un sello fotográfico en el campo menor.
        split=[.55,.68,.44][ed];
        title=verticalGrid?[split/2,.42,split-2*mx,.42]:[.5,split*.49,.90,split*.71];
        graphic=verticalGrid?[(1+split)/2,.43,(1-split)*.95,.76]:[flip(.30),(1+split)/2,.60,(1-split)*.94];
        stack=verticalGrid?[split/2,.70,split-2*mx,.085]:[flip(.80),split+(1-split)*.37,.30,(1-split)*.14];
        break;
      }
      case 6:
        angle=[-.15,.14,-.26][ed];dataAngle=angle;
        title=[.5,.49,wide?.86:.92,wide?.31:.26];
        if(meta)title=choose([[.50,.28,.86,.22],[.50,.69,.86,.22],[.50,.47,.86,.22]]);
        graphic=[flip(.76),title[1]>.49?.18:.78,wide?.52:.84,.63];
        foot=title[1]>.50?.12:.87;break;
      default:{
        const width=wide?.27:.40;
        title=[flip(.31),[.36,.67,.55][ed],width,wide?.13:.09];
        if(meta)title=choose([[.27,.22,width,.095],[.73,.23,width,.095],[.27,.66,width,.095],[.73,.67,width,.095]]);
        graphic=[title[0]-width*.42,title[1]-.10,.085,.085*aspect];
        stack=[title[0],title[1]+.107,width*.70,.034];break;
      }
    }
    // El avatar y el cuadrado comparten proporción. El avatar concentra la lectura
    // dentro del círculo de perfil y conserva el encuadre a sangre fuera de él.
    const avatar=fmt===4;
    if(avatar){
      if(layout===2){
        title=[title[0],.37,title[2],.16];stack=[title[0],.55,stack[2],.052];
      }else if(layout===5){
        title[3]*=.82;graphic[2]*=.83;
      }else{
        const pocket=b=>[.5+(b[0]-.5)*.67,.47+(b[1]-.5)*.68,b[2]*.83,b[3]*.84];
        title=pocket(title);
        if(meta&&['sangre','duotono'].includes(mode))title=choose([title,[title[0],.93-title[1],title[2],title[3]]]);
        if(layout===7){graphic=[title[0]-.13,title[1]-.08,.07,.07];stack=[title[0],title[1]+.09,.21,.028];}
        else foot=title[1]>.58?.20:.82;
      }
    }
    const data={};
    for(const [i,role] of ['date','time','place'].entries()){
      if(stack)data[role]=[stack[0],stack[1]+i*stack[3],stack[2],stack[3]*.78,0];
      else{
        const x=(avatar?[.28,.5,.72]:[mx+.105,.50,1-mx-.16])[i];
        data[role]=[x,foot+(layout===6?(x-.5)*aspect*Math.tan(dataAngle):0),(avatar?[.16,.14,.23]:[.21,.22,.32])[i],Math.min(.052,.045*aspect),dataAngle];
      }
    }
    const plan={title:[...title,angle],graphic:[...graphic,layout===6?angle:0],...data,split,verticalGrid,mode,photoCrop,mx,my};
    cache.set(signature,plan);return plan;
  }
  function geometry(o,d,w,h,plan=composition(d)){
    const [x,y,aw,ah,tilt]=plan[o.role]||plan.place;
    const angle=o.angle+tilt,sin=Math.abs(Math.sin(angle)),cos=Math.abs(Math.cos(angle));
    const bleed=o.role==='graphic'||(o.role==='title'&&d.style.layout===0&&aw>1);
    const ww=aw*w,hh=ah*h,f=Math.min(w,h)*.023;
    const scale=bleed?o.scale:Math.min(o.scale,(w-2*f)/(ww*cos+hh*sin),(h-2*f)/(ww*sin+hh*cos));
    const width=ww*scale,height=hh*scale,rx=(width*cos+height*sin)/2,ry=(width*sin+height*cos)/2;
    return {x:clamp((x+o.dx)*w,bleed?0:rx+f,bleed?w:w-rx-f),y:clamp((y+o.dy)*h,bleed?0:ry+f,bleed?h:h-ry-f),
      width,height,rx,ry,angle};
  }
  function arrange(d, moving){
    // Se concilian las cajas de texto al soltar, también tras el cambio de proporción.
    const w=1000,h=w/formats[d.format][2],placed=[];
    const list=d.objects.filter(o=>o.role!=='graphic'&&o.text).sort((a,b)=>Number(a.id===moving)-Number(b.id===moving));
    for(const o of list){
      let g=geometry(o,d,w,h);
      const free=b=>placed.every(a=>Math.abs(a.x-b.x)>=a.rx+b.rx+4||Math.abs(a.y-b.y)>=a.ry+b.ry+4);
      if(!free(g)){
        const start=o.dy, sx=o.dx;
        search: for(let pass=0;pass<14;pass++){
          for(let step=0;step<=32;step++) for(const sign of [-1,1]){
            o.dy=start+sign*step/32;
            for(const xx of [0,-.25,.25]){o.dx=sx+xx;g=geometry(o,d,w,h);if(free(g)) break search;}
          }
          o.scale*=.85;
        }
      }
      placed.push(g);
    }
  }
  // Único punto de sustitución de flipGraficos. El origen está en el centro de la caja.
  function graficos(c,k,w,h,p,t,finish){
    c.save();c.scale(w/2,h/2);c.lineJoin='round';
    const phase=t*Math.PI*2, u=.046*Math.sin(phase);
    c.strokeStyle=p[2];c.fillStyle=p[3];c.lineWidth=.014;
    switch(k){
      case 0: case 4:
        for(let i=0;i<32;i++){
          c.beginPath();
          if(k===0)c.ellipse(.23*Math.cos(i*.12+u),.12*Math.sin(i*.14),.66,.38,i*.085+u,0,Math.PI*2);
          else c.ellipse(Math.sin(i*.11+u)*.20,Math.cos(i*.15)*.13,.92-i*.023,.85-i*.024,-.41,0,Math.PI*2);
          c.stroke();
        }break;
      case 1: case 7:
        for(let i=0;i<26;i++){
          const a=i/25, y=-.89+a*1.78, shift=.38*Math.sin(a*7+u*5);
          c.beginPath();c.moveTo(-.92+shift*.22,y);c.lineTo(-.22+shift,y-.28);c.lineTo(.22-shift,y+.11);c.lineTo(.90-shift*.25,y-.16);
          if(k===7){c.lineTo(.30,y+.24);c.closePath();c.fillStyle=i%2?p[3]:p[2];c.fill();}else c.stroke();
        }break;
      case 2:case 5:
        for(let i=0;i<52;i++){
          let a=i/52*Math.PI*(k===2?2:1.72)-1.6+u;
          c.save();c.rotate(a);c.beginPath();c.moveTo(.16,0);c.bezierCurveTo(.42,-.21,.72,-.36,.94,-.07);c.lineTo(.73,-.13);c.quadraticCurveTo(.43,-.24,.16,0);c.fillStyle=i%5===0?p[3]:p[2];c.fill();c.restore();
        }break;
      default:
        for(let i=0;i<40;i++){
          c.beginPath();
          for(let j=0;j<=70;j++){
            let xx=j/35-1, a=i/39, yy=(a-.5)*1.4+(.12+.27*Math.sin(a*Math.PI))*Math.sin(xx*4+a*(k===3?4:8)+u*5)*(1-xx*xx);
            if(!j)c.moveTo(xx*.95,yy);else c.lineTo(xx*.95,yy);
          }
          c.strokeStyle=i%7===0?p[3]:p[2];c.stroke();
        }
    }
    if(finish===2){c.fillStyle=p[4];for(let i=0;i<28;i++){let xx=((i*47)%29)/15-.9,yy=((i*17)%31)/16-.9;c.fillRect(xx,yy,.010,.010);}}
    c.restore();
  }
  // Único punto de sustitución de flipTipos. El resto compone cajas y líneas base.
  function tipos(c,value,font,display=true){
    const [,weight,family]=fonts[font];
    c.font=(display?weight:'600')+' 100px '+(display?family:'Chivo, Arial, sans-serif');
    c.textAlign='left';c.textBaseline='alphabetic';
    const m=c.measureText(value),left=m.actualBoundingBoxLeft,right=m.actualBoundingBoxRight;
    return {width:Math.max(1,left+right),height:Math.max(1,m.actualBoundingBoxAscent+m.actualBoundingBoxDescent),
      paint(stroke,dx=0,dy=0){
        const x=(left-right)/2+dx,y=(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2+dy;
        if(stroke)c.strokeText(value,x,y);else c.fillText(value,x,y);
      }};
  }
  // Único punto de sustitución de flipEfectos: trata una forma tipográfica ya medida.
  function efectos(c,glyph,id,ink,accent,inside=false){
    c.lineJoin='round';
    if(id===1||id===3){
      c.fillStyle=accent;
      for(let j=id===1?1:4;j>0;j--)glyph.paint(false,j*1.15,j*1.3);
    }
    if(id===2){
      c.save();c.globalAlpha*=inside?1:.19;c.fillStyle=ink;glyph.paint(false);c.restore();
      c.strokeStyle=inside?accent:ink;c.lineWidth=2.65;glyph.paint(true);
    }else{c.fillStyle=ink;glyph.paint(false);}
  }
  // Único punto de sustitución de flipMovimiento. La fase cierra en ambos extremos.
  function movimiento(id,t){
    const phase=2*Math.PI*(t%1),u=Math.sin(phase);
    if(id===1)return {dx:0,sx:1,sy:1,angle:.22*u,phase:t%1};
    if(id===2){const s=.89+.11*Math.cos(phase);return {dx:0,sx:s,sy:s,angle:0,phase:t%1};}
    if(id===3)return {dx:.045*u,sx:1+.075*u,sy:1-.055*u,angle:0,phase:t%1};
    return {dx:0,sx:1,sy:1,angle:0,phase:0};
  }
  const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
  const light=color=>rgb(color).reduce((s,v,i)=>s+v*[.213,.715,.072][i],0);
  function contrast(bg,...colors){return colors.reduce((a,b)=>Math.abs(light(a)-light(bg))>=Math.abs(light(b)-light(bg))?a:b);}
  function photoInks(p){
    const sorted=p.slice(1).sort((a,b)=>light(a)-light(b));
    return Math.abs(light(p[1])-light(p[2]))>115?[p[1],p[2]].sort((a,b)=>light(a)-light(b)):[sorted[0],sorted.at(-1)];
  }
  // Lee la luz que queda bajo las letras, en coordenadas del recorte visible.
  function localInk(d,plan,g,p,w,h){
    const frame=plan.photoCrop,meta=d.photoMeta;
    const x=clamp(Math.floor((frame.x+g.x/w*frame.width)*8),0,7);
    const y=clamp(Math.floor((frame.y+g.y/h*frame.height)*8),0,7);
    let lum=meta.tone?.[8*y+x]??125;
    if(plan.mode==='duotono'){
      const [lo,hi]=photoInks(p).map(light);
      lum=lo+(hi-lo)*clamp((lum-12)/220,0,1);
    }
    const available=p.slice(1),best=available.reduce((a,b)=>Math.abs(light(a)-lum)>Math.abs(light(b)-lum)?a:b);
    return Math.abs(light(best)-lum)>=105?best:lum>130?'#171819':'#fff9ea';
  }
  function veil(c,w,h,ink){
    // Una transición suave conserva el detalle y termina antes del borde del cartel.
    const rgb=light(ink)>133?'12,13,16':'255,247,227';
    c.save();c.scale(w,h);
    const fade=c.createRadialGradient(0,0,0,0,0,.77);
    fade.addColorStop(0,'rgba('+rgb+',.53)');fade.addColorStop(.55,'rgba('+rgb+',.32)');fade.addColorStop(1,'rgba('+rgb+',0)');
    rect(c,-.8,-.8,1.6,1.6,fade);c.restore();
  }
  const duoCache=new WeakMap();
  function duotone(photo,p){
    const colors=photoInks(p),key=colors.join('');
    let cache=duoCache.get(photo);
    if(!cache){cache=new Map();duoCache.set(photo,cache);}
    if(cache.has(key))return cache.get(key);
    const c=document.createElement('canvas'),s=Math.min(1,1200/Math.max(photo.naturalWidth,photo.naturalHeight));
    c.width=Math.max(1,Math.round(s*photo.naturalWidth));c.height=Math.max(1,Math.round(s*photo.naturalHeight));
    const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(photo,0,0,c.width,c.height);
    const frame=ctx.getImageData(0,0,c.width,c.height),a=rgb(colors[0]),b=rgb(colors[1]),px=frame.data;
    const lut=Array.from({length:256},(_,i)=>a.map((v,j)=>v+(b[j]-v)*clamp((i-12)/220,0,1)));
    for(let i=0;i<px.length;i+=4){
      const tint=lut[(px[i]*54+px[i+1]*183+px[i+2]*19)>>8];
      px[i]=tint[0];px[i+1]=tint[1];px[i+2]=tint[2];
    }
    ctx.putImageData(frame,0,0);cache.set(key,c);return c;
  }
  function printPhoto(c,img,source,x,y,w,h){
    const iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height;
    c.drawImage(img,source.x*iw,source.y*ih,source.width*iw,source.height*ih,x,y,w,h);
  }
  function photoInk(c,im,meta,width,height){
    const pat=c.createPattern(im,'no-repeat'),src=crop(meta,width/height),iw=im.naturalWidth,ih=im.naturalHeight;
    const sx=width/(iw*src.width),sy=height/(ih*src.height);
    pat.setTransform(new DOMMatrix().translate(-width/2-iw*src.x*sx,-height/2-ih*src.y*sy).scale(sx,sy));
    return pat;
  }
  function linesFor(text,width,height){
    const words=text.trim().split(/\s+/);
    if(words.length<2||text.length*height<width*1.6)return [text];
    const target=Math.min(3,words.length,Math.max(2,Math.round(Math.sqrt(text.length*height/width*.66))));
    const lines=[];let line='',remaining=text.length;
    for(const word of words){
      if(line&&lines.length<target-1&&line.length+word.length*.55>remaining/(target-lines.length)){
        lines.push(line);remaining-=line.length+1;line='';
      }
      line+=(line?' ':'')+word;
    }
    if(line)lines.push(line);return lines;
  }
  function lettering(c,o,d,g,p,opts={}){
    if(!o.text)return;
    const title=o.role==='title',w=g.width,h=g.height,rows=title?linesFor(o.text,w,h):[o.text];
    const run=rows.map(v=>tipos(c,v,d.style.font,title));
    const span=Math.max(...run.map(r=>r.width)),cap=Math.max(...run.map(r=>r.height));
    const rowHeight=h/(rows.length+(rows.length-1)*.18),sy=rowHeight/cap;
    const sx=w/span,stretch=opts.poster&&title&&rows.length===1;
    const xScale=stretch?sx:Math.min(sx,sy),yScale=stretch?Math.min(sy,sx*3.1):xScale;
    for(let i=0;i<rows.length;i++){
      c.save();c.translate(0,(i-(rows.length-1)/2)*rowHeight*1.18);c.scale(xScale,yScale);
      const glyph=run[i],ink=opts.photo?photoInk(c,opts.photo,d.photoMeta,glyph.width+2,glyph.height+2):opts.ink||p[2];
      efectos(c,glyph,opts.effect??(title?d.style.effect:0),ink,opts.accent||p[3],!!opts.photo);c.restore();
    }
  }
  function rect(c,x,y,w,h,color){c.fillStyle=color;c.fillRect(x,y,w,h);}
  function ellipse(c,x,y,rx,ry,color){c.fillStyle=color;c.beginPath();c.ellipse(x,y,rx,ry,0,0,2*Math.PI);c.fill();}
  function background(c,d,w,h,p,plan,im){
    const id=d.style.layout,ed=d.style.edition||0;
    rect(c,0,0,w,h,p[1]);
    if(im&&['sangre','duotono'].includes(plan.mode)){
      printPhoto(c,plan.mode==='duotono'?duotone(im,p):im,plan.photoCrop,0,0,w,h);
    }else if(id===0){
      // Tinta arrastrada, con la luz fuera de registro respecto de la palabra.
      const gx=[.11,.87,.58][ed]*w,gy=[.19,.65,.84][ed]*h;
      const wash=c.createRadialGradient(gx,gy,0,gx,gy,Math.max(w,h)*.91);
      wash.addColorStop(0,p[5]);wash.addColorStop(.41,p[3]);wash.addColorStop(1,p[1]);rect(c,0,0,w,h,wash);
    }
    if(id===7&&!im&&ed===2){
      const x=plan.title[0]*w,y=(plan.title[1]-.16)*h;
      rect(c,x-.13*w,y,.26*w,Math.min(w,h)*.002,p[2]);
    }
    if(id===2){
      const side=plan.title[0]<.5,x=side?0:plan.split*w,cw=(side?plan.split:1-plan.split)*w;
      rect(c,x,0,cw,h,p[1]);const ix=x+plan.mx*w,iw=cw-2*plan.mx*w;
      for(let i=0;i<18;i++){
        const pos=i/18,stroke=1+((i*7+d.style.kit)%4);
        rect(c,ix+pos*iw,h*(.84+.02*(i%3===0)),iw*stroke/120,h*.065,p[2]);
      }
      rect(c,ix,h*.48,iw,h*.0025,p[2]);
      for(let i=0;i<3;i++)ellipse(c,ix+iw*(.12+.22*i),h*.095,iw*.07,iw*.07,p[[2,3,4][i]]);
    }
    if(id===5){
      const s=plan.split,side=plan.graphic[0]<.5;
      if(plan.verticalGrid){
        rect(c,s*w,0,(1-s)*w,h,p[3]);rect(c,0,h*.63,s*w,h*.37,p[4]);
      }else{
        rect(c,0,s*h,w,(1-s)*h,p[3]);rect(c,(side?.60:0)*w,s*h,.4*w,(1-s)*h,p[4]);
      }
    }
    if(id===6&&!im){
      c.save();c.translate(w*.5,h*.5);c.rotate(plan.title[4]);
      rect(c,-w,-h*.195,w*2,h*.39,p[3]);
      rect(c,-w,h*.21,w*2,h*.009,p[2]);c.restore();
    }
  }
  function graphicLayer(c,d,g,p,plan,im,t){
    const id=d.style.layout,m=movimiento(d.style.motion,t);
    c.translate(g.width*m.dx,0);c.rotate(m.angle);c.scale(m.sx,m.sy);
    if(im&&plan.mode==='sello'){
      const sw=g.width*.65,sh=g.height*.83;
      c.rotate((d.style.edition||0)===1?.061:-.049);
      rect(c,-sw*.54,-sh*.54,sw*1.08,sh*1.08,p[5]);
      printPhoto(c,im,crop(d.photoMeta,sw/sh),-sw/2,-sh/2,sw,sh);
      c.translate(sw*.44,sh*.36);graficos(c,d.style.kit,sw*.33,sw*.33,p,m.phase,d.style.finish);return;
    }
    if(im&&['duotono','sangre'].includes(plan.mode)){
      if(id===2)c.globalAlpha=.14;
      else if(id===1)c.globalAlpha=.22;
      else c.globalAlpha=.52;
    }
    graficos(c,d.style.kit,g.width,g.height,p,m.phase,d.style.finish);
  }
  function titleLayer(c,o,d,g,p,plan,im,cw,ch){
    const id=d.style.layout,ed=d.style.edition||0,w=g.width,h=g.height;
    let ink=p[2],accent=p[3],effect=d.style.effect,shape=g;
    if(id===3){
      const count=ed===2?3:4,gap=h*.022,rh=(h-gap*(count-1))/count;
      for(let i=0;i<count;i++){
        const lineWidth=ed===2?w*(.64+.36*i/(count-1)):ed===1?w*(1-.07*i):w;
        const x=(ed===2?1:ed===1?-1:0)*(w-lineWidth)/2;
        c.save();c.translate(x,-h/2+rh/2+i*(rh+gap));
        const solid=i===(ed+1)%count;
        lettering(c,o,d,{width:lineWidth*(solid?1:.98),height:rh},p,{poster:true,
          effect:solid?effect:i%2===0?2:0,ink:solid||i%2===0?p[2]:p[4],photo:plan.mode==='letras'&&im&&(solid||i%2!==0)?im:null});
        c.restore();
      }
      return;
    }
    if(id===4){
      c.fillStyle=p[2];c.beginPath();
      if(ed===1)c.roundRect(-w/2,-h/2,w,h,h/2);
      else if(ed===2){c.moveTo(-w/2,0);c.quadraticCurveTo(0,-h,w/2,0);c.quadraticCurveTo(0,h,-w/2,0);}
      else c.ellipse(0,0,w/2,h/2,0,0,2*Math.PI);
      c.closePath();c.fill();
      if(ed===0){c.strokeStyle=p[1];c.lineWidth=Math.min(w,h)*.007;c.beginPath();c.ellipse(0,0,w*.475,h*.475,0,0,2*Math.PI);c.stroke();}
      ellipse(c,0,-h*.32,w*.014,w*.014,p[1]);ellipse(c,0,h*.32,w*.014,w*.014,p[1]);
      shape={width:w*.78,height:h*(ed===1?.56:.36)};ink=p[1];accent=p[4];
    }else if(im&&[1,6,7].includes(id)){
      ink=localInk(d,plan,g,p,cw,ch);accent=contrast(ink,p[1],p[2],p[5]);
      veil(c,w*1.6,h*3.3,ink);
    }else if(id===1){
      rect(c,-w*.55,-h*.7,w*1.1,h*1.4,p[1]);
    }else if(id===6){
      ink=contrast(p[3],p[1],p[2],p[5]);
    }
    lettering(c,o,d,shape,p,{poster:id!==7,ink,accent,effect,photo:plan.mode==='letras'?im:null});
  }
  function dataLayer(c,o,d,g,p,plan,im){
    if(!o.text)return;
    let ink=p[2];
    if(d.style.layout===5)ink=contrast(p[4],p[5],p[2],p[1]);
    else if((im&&['sangre','duotono'].includes(plan.mode)&&d.style.layout!==2)||[0,1,3,6].includes(d.style.layout)){
      const glyph=tipos(c,o.text,d.style.font,false);
      const textWidth=Math.min(g.width,glyph.width*g.height/glyph.height);
      rect(c,-textWidth*.55,-g.height*.68,textWidth*1.1,g.height*1.36,p[1]);
    }
    lettering(c,o,d,g,p,{ink});
  }
  function draw(canvas,d,photo,t=0,sel=null,gesture=null){
    const c=canvas.getContext('2d'),w=canvas.width,h=canvas.height,p=paletteOf(d);
    const plan=composition(d),im=d.photoMeta&&photo?.naturalWidth?photo:null;
    c.save();background(c,d,w,h,p,plan,im);
    const boxes=[];
    for(const o of d.objects){
      const g=geometry(o,d,w,h,plan);boxes.push({id:o.id,role:o.role,...g});
      c.save();
      if(o.role==='graphic'&&d.style.layout===2){
        const left=plan.title[0]<.5;
        c.beginPath();c.rect(left?plan.split*w:0,0,(left?1-plan.split:plan.split)*w,h);c.clip();
      }
      c.translate(g.x,g.y);c.rotate(g.angle);
      if(o.role==='graphic')graphicLayer(c,d,g,p,plan,im,t);
      else if(o.role==='title')titleLayer(c,o,d,g,p,plan,im,w,h);
      else dataLayer(c,o,d,g,p,plan,im);
      c.restore();
    }
    const g=boxes.find(b=>b.id===sel);
    if(g){c.save();c.translate(g.x,g.y);c.rotate(g.angle);c.strokeStyle=p[2];c.lineWidth=Math.max(1,w*.003);c.setLineDash([w*.012,w*.008]);c.strokeRect(-g.width/2,-g.height/2,g.width,g.height);c.setLineDash([]);for(const x of [-1,1])for(const y of [-1,1]){c.fillStyle=p[5];c.fillRect(x*g.width/2-w*.007,y*g.height/2-w*.007,w*.014,w*.014);}c.restore();}
    if(gesture?.guides){c.save();c.strokeStyle='#fff';c.shadowColor='#111';c.shadowBlur=2;c.lineWidth=Math.max(1,w*.0025);
      for(const line of gesture.guides){c.beginPath();c.moveTo(line[0]*w,line[1]*h);c.lineTo(line[2]*w,line[3]*h);c.stroke();}c.restore();}
    if(gesture?.lift&&g){
      const unit=w/(canvas.getBoundingClientRect().width||w),offset=48*unit,cy=clamp(g.y-offset,g.ry,h-g.ry);
      c.save();c.strokeStyle=p[2];c.beginPath();c.moveTo(g.x,cy);c.lineTo(gesture.x*w,gesture.y*h);c.stroke();
      c.translate(g.x,cy);c.rotate(g.angle);c.fillStyle=p[1];c.fillRect(-g.width/2,-g.height/2,g.width,g.height);
      c.strokeRect(-g.width/2,-g.height/2,g.width,g.height);const o=d.objects.find(item=>item.id===sel);
      if(o?.role==='title')titleLayer(c,o,d,g,p,plan,im,w,h);else if(o&&o.role!=='graphic')dataLayer(c,o,d,g,p,plan,im);c.restore();
    }
    c.restore();return boxes;
  }
  return {palettes,fonts,effects,motion,kits,formats,identity,layers,geometry,layoutNames,composition,paletteOf,arrange,draw,clamp,wrap,hash};
})();
