const {execFileSync}=require('child_process'); const fs=require('fs');
const f=process.argv[2], out=process.argv[3]; const W=192,H=192;
const buf=execFileSync('ffmpeg',['-v','error','-i',f,'-fps_mode','passthrough','-vf','crop=192:192:60:200,format=gray','-f','rawvideo','-'],{maxBuffer:1<<30});
const pts=JSON.parse(execFileSync('ffprobe',['-v','error','-select_streams','v','-show_entries','frame=pts_time,key_frame','-of','json',f])).frames;
const n=buf.length/(W*H); let csv='pts,grano,clave\n';
for(let k=0;k<n;k++){const o=k*W*H;let s=0,c=0;for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++){const i=o+y*W+x;const hp=buf[i]-(buf[i-1]+buf[i+1]+buf[i-W]+buf[i+W])/4;s+=hp*hp;c++;}csv+=pts[k].pts_time+','+Math.sqrt(s/c).toFixed(3)+','+pts[k].key_frame+'\n';}
fs.writeFileSync(out,csv);
