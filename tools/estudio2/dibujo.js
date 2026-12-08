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
  function identity(word,i,round=0){
    const n=hash(word), k=i+round;
    return {pal:wrap(n+k*3,8),font:wrap((n>>>3)+k,4),effect:wrap((n>>>6)+k,4),layout:wrap(k+(n>>>9),4),kit:wrap(n+k,8),motion:1+wrap(n+k,3),finish:wrap(k+(n>>>4),3)};
  }
  function layers(word){
    const input=Entrada.read(word);
    return [['graphic','GRÁFICO',''],['title','TÍTULO',input.title],['date','FECHA',input.date],['time','HORA',input.time],['place','LUGAR',input.place]].map(([id,label,text])=>({id,role:id,label,text,dx:0,dy:0,scale:1,angle:0}));
  }
  function anchor(role,layout,fmt) {
    const tall=fmt===1, wide=fmt===3, av=fmt===4, high=layout%2===0;
    if(role==='graphic') return wide?[high?.72:.28,layout<2?.5:.61,.44,layout<2?.80:.64]:[layout<2?.5:.44,tall?(high?.43:.56):(high?.43:.56),layout<2?(av?.80:.84):.72,av?.42:tall?.40:.46];
    if(role==='title') return wide?[high?.28:.72,layout<2?.47:.36,.46,.25]:[layout<2?.50:.55,high?(tall?.72:.77):(tall?.23:.24),layout<2?.88:.79,av?.20:.17];
    if(role==='date') return wide?[.21,.86,.34,.055]:tall?[.5,.82,.76,.045]:[.275,.89,.42,.053];
    return wide?[.79,.86,.34,.055]:tall?[.5,.87,.75,.04]:[.735,.89,.40,.053];
  }
  function photoLayout(d){
    const f=d.photoMeta.focus,wide=d.format===3;
    // Un pliego de dos campos. El área de la foto y el área tipográfica son disjuntas.
    if(wide||d.photoMeta.aspect<.81&&d.format!==1){
      const right=f.x>=.5,edge=right?.20:.80;
      return {photo:right?[.38,.13,.59,.68]:[.03,.13,.59,.68],title:[edge,.49,.32,.24],graphic:[edge,.71,.25,.13]};
    }
    const top=f.y>=.5,heading=top?.225:.715,graphicX=d.style.layout%2?.15:.85;
    return {photo:top?[.035,.355,.93,.455]:[.035,.13,.93,.455],title:[graphicX<.5?.625:.375,heading,.66,.17],graphic:[graphicX,heading,.19,.12]};
  }
  const paletteOf=d=>d.photoMeta?Entrada.palette(d.photoMeta,d.style.pal):palettes[d.style.pal];
  function geometry(o,d,w,h){
    let [x,y,aw,ah]=anchor(o.role,d.style.layout,d.format);
    const title=d.objects.find(v=>v.role==='title')?.text||'',short=Array.from(title.trim()).length<=4,phrase=title.length>16;
    const horizontal=d.format===3,tall=d.format===1;
    if(d.objects.some(a=>a.role==='time')&&['date','time','place'].includes(o.role)){
      const k=['date','time','place'].indexOf(o.role);x=[.18,.465,.77][k];y=tall?[.86,.90,.95][k]:.905;
      if(tall)x=.5;aw=tall?.77:[.26,.25,.34][k];ah=tall?.033:.054;
    }
    if(o.role==='title'&&!d.photoMeta){
      if(short){aw=horizontal?.58:.98;ah=horizontal?.53:.31;y=horizontal?.46:(d.style.layout%2?.26:.68);}
      if(phrase){ah=horizontal?.34:.20;aw=horizontal?.50:.88;}
    }
    if(d.photoMeta){
      const v=photoLayout(d);
      if(o.role==='title'){[x,y,aw,ah]=v.title;}
      if(o.role==='graphic'){[x,y,aw,ah]=v.graphic;}
    }
    const f=o.role==='graphic'?.012:.025;
    const sin=Math.abs(Math.sin(o.angle)),cos=Math.abs(Math.cos(o.angle));
    const ww=aw*w,hh=ah*h;
    const scale=Math.min(o.scale,(1-2*f)*w/(ww*cos+hh*sin),(1-2*f)*h/(ww*sin+hh*cos));
    const width=ww*scale,height=hh*scale,rx=(width*cos+height*sin)/2,ry=(width*sin+height*cos)/2;
    return {x:clamp((x+o.dx)*w,rx+f*w,w-rx-f*w),y:clamp((y+o.dy)*h,ry+f*h,h-ry-f*h),width,height,rx,ry};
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
  function figure(c,k,w,h,p,t,finish){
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
  function text(c,o,d,g,p){
    const title=o.role==='title', [_,weight,font]=title?fonts[d.style.font]:['','bold',['monospace','Arial, sans-serif','Georgia, serif','monospace'][d.style.font]];
    const val=o.text||' ', words=val.trim().split(/\s+/);
    let lines=[val],size=g.height*.85;
    const measure=s=>{c.font=weight+' '+s+'px '+font;return Math.max(...lines.map(v=>c.measureText(v).width),1)};
    measure(size);
    if(words.length>1&&c.measureText(val).width>g.width*1.8){
      let mid=1;for(let j=1;j<words.length;j++)if(Math.abs(words.slice(0,j).join(' ').length-val.length/2)<Math.abs(words.slice(0,mid).join(' ').length-val.length/2))mid=j;
      lines=[words.slice(0,mid).join(' '),words.slice(mid).join(' ')];
    }
    size/=lines.length;size*=Math.min(1,g.width/measure(size));measure(size);
    if(title&&!d.photoMeta&&val.trim().length<=4&&d.format!==3){
      const glyphWidth=Math.max(1,c.measureText(val).width);c.scale(g.width*1.13/glyphWidth,1.20);
    }
    c.textAlign='center';c.textBaseline='alphabetic';
    for(let i=0;i<lines.length;i++){
      const metrics=c.measureText(lines[i]), y=(i-(lines.length-1)/2)*size+(metrics.actualBoundingBoxAscent-metrics.actualBoundingBoxDescent)/2;
      if(title&&[1,3].includes(d.style.effect)){
        c.fillStyle=p[3];const count=d.style.effect===3?5:1;for(let j=count;j>=1;j--)c.fillText(lines[i],size*(.024*j),y+size*.025*j);
      }
      if(title&&d.style.effect===2){c.fillStyle=p[1];c.fillText(lines[i],0,y);c.strokeStyle=p[2];c.lineWidth=size*.028;c.strokeText(lines[i],0,y);}
      else{c.fillStyle=p[2];c.fillText(lines[i],0,y);}
    }
  }
  function draw(canvas,d,photo,t=0,sel=null,gesture=null){
    const c=canvas.getContext('2d'),w=canvas.width,h=canvas.height,p=paletteOf(d);
    c.save();c.fillStyle=p[1];c.fillRect(0,0,w,h);
    if(photo?.naturalWidth){
      const [x,y,bw,bh]=photoLayout({...d,photoMeta:d.photoMeta||{focus:{x:.5,y:.5}}}).photo;
      const fw=bw*w,fh=bh*h,focus=d.photoMeta?.focus||{x:.5,y:.5,w:.3,h:.3};
      const scale=Math.min(fw/photo.naturalWidth,fh/photo.naturalHeight);
      const iw=scale*photo.naturalWidth,ih=scale*photo.naturalHeight;
      const offset=(f,n,box)=>clamp(box*.5-f*n,0,Math.max(0,box-n));
      c.save();c.beginPath();c.rect(x*w,y*h,fw,fh);c.clip();c.fillStyle=p[4];c.fillRect(x*w,y*h,fw,fh);
      c.drawImage(photo,x*w+offset(focus.x,iw,fw),y*h+offset(focus.y,ih,fh),iw,ih);c.restore();
    }
    c.strokeStyle=p[2];c.lineWidth=Math.max(1,w*.002);c.beginPath();c.moveTo(.06*w,.105*h);c.lineTo(.94*w,.105*h);c.stroke();
    c.fillStyle=p[2];c.font='bold '+Math.min(w*.028,h*.038)+'px monospace';c.textBaseline='middle';
    c.fillText('ESTUDIO  /  EDICIÓN',.06*w,.071*h);c.textAlign='right';c.fillText(String(d.style.kit+1).padStart(2,'0'),.94*w,.071*h);
    const boxes=[];
    for(const o of d.objects){
      const g=geometry(o,d,w,h);boxes.push({id:o.id,role:o.role,...g,angle:o.angle});c.save();c.translate(g.x,g.y);c.rotate(o.angle);
      if(o.role==='graphic'){
        const m=d.style.motion,phase=t*Math.PI*2;
        if(m===1)c.rotate(.22*Math.sin(phase));if(m===2){const s=.89+.11*Math.cos(phase);c.scale(s,s);}
        if(m===3){const pulse=Math.sin(phase);c.translate(g.width*.045*pulse,0);c.scale(1+.075*pulse,1-.055*pulse);}
        figure(c,d.style.kit,g.width,g.height,p,m?t:0,d.style.finish);
      }else{
        const overlap=boxes.some(b=>b.role==='graphic'&&Math.abs(b.x-g.x)<b.rx+g.rx&&Math.abs(b.y-g.y)<b.ry+g.ry);
        if(overlap&&o.text){c.fillStyle=p[1];c.fillRect(-g.width/2,-g.height/2,g.width,g.height);}
        text(c,o,d,g,p);
      }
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
      if(o&&o.role!=='graphic')text(c,o,d,g,p);c.restore();
    }
    c.restore();return boxes;
  }
  return {palettes,fonts,effects,motion,kits,formats,identity,layers,geometry,photoLayout,paletteOf,arrange,draw,clamp,wrap,hash};
})();
