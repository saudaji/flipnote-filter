const {execFileSync}=require('child_process');
for (const f of process.argv.slice(2)) {
  const W=192,H=192;
  const buf=execFileSync('ffmpeg',['-v','error','-i',f,'-fps_mode','passthrough','-vf','crop=192:192:60:200,format=gray','-f','rawvideo','-'],{maxBuffer:1<<30});
  const n=buf.length/(W*H); const sds=[];
  for(let k=0;k<n;k++){const o=k*W*H;let s=0,c=0;for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++){const i=o+y*W+x;const hp=buf[i]-(buf[i-1]+buf[i+1]+buf[i-W]+buf[i+W])/4;s+=hp*hp;c++;}sds.push(Math.sqrt(s/c));}
  const pk=JSON.parse(execFileSync('ffprobe',['-v','error','-select_streams','v','-show_entries','frame=key_frame,pkt_size','-of','json',f])).frames;
  const keys=pk.map((p,i)=>+p.key_frame?i:-1).filter(i=>i>=0);
  // grano medio según la distancia al último cuadro clave
  const byd={}; sds.forEach((v,i)=>{const kf=keys.filter(k=>k<=i).pop(); const d=i-kf; const b=d<1?'0':d<4?'1-3':d<15?'4-14':d<50?'15-49':'50+'; (byd[b]=byd[b]||[]).push(v);});
  const m=a=>a.reduce((x,y)=>x+y,0)/a.length;
  console.log(f.padEnd(30),'claves',keys.join(','),'grano(sd paso-alto) por distancia a la clave',Object.fromEntries(Object.entries(byd).map(([k,v])=>[k,+m(v).toFixed(2)])),'min',Math.min(...sds).toFixed(2),'max',Math.max(...sds).toFixed(2));
}
