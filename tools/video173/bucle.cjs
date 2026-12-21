const {execFileSync}=require('child_process');
const f=process.argv[2]; const W=256,H=256;
const buf=execFileSync('ffmpeg',['-v','error','-i',f,'-fps_mode','passthrough','-vf','crop=256:256:400:700,format=gray','-f','rawvideo','-'],{maxBuffer:1<<30});
const pts=JSON.parse(execFileSync('ffprobe',['-v','error','-select_streams','v','-show_entries','frame=pts_time','-of','json',f])).frames.map(x=>+x.pts_time);
const n=Math.min(pts.length,buf.length/(W*H));
const dif=(a,b)=>{let s=0;for(let k=0;k<W*H;k++){const d=buf[a*W*H+k]-buf[b*W*H+k];s+=d*d;}return Math.sqrt(s/(W*H));};
const res={};
for (const off of [0.033,0.066,1.0,3.0,6.0,6.402,6.5,7.0]) { const v=[]; for(let i=0;i<n;i+=3){const t=pts[i]+off; let j=-1,b=1e9; for(let k=0;k<n;k++){const e=Math.abs(pts[k]-t); if(e<b){b=e;j=k;}} if(b<0.02&&j!==i) v.push(dif(i,j)); } v.sort((a,b)=>a-b); res[off]= v.length? {min:+v[0].toFixed(2), mediana:+v[v.length>>1].toFixed(2), n:v.length}:null; }
console.log(f, JSON.stringify(res));
