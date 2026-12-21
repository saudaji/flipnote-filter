const fs=require('fs');
for (const f of process.argv.slice(2)) {
  const rows=fs.readFileSync(f,'utf8').trim().split('\n').slice(1).map(l=>l.split(',').map(Number));
  const Y=rows.map(r=>r[1]); let n=0,z=0; const runs=[]; let run=0;
  for (let i=6;i<Y.length-6;i++){ const slope=Math.abs(Y[i+5]-Y[i-5])/10; if (slope<0.25) continue; n++; const d=Math.abs(Y[i]-Y[i-1]); if (d<slope*0.25){z++; run++;} else { if(run) runs.push(run); run=0; } }
  console.log(f.padEnd(34), 'cuadros en rampa', n, 'sin cambio de luz', z, (100*z/Math.max(1,n)).toFixed(1)+'%', 'rachas', JSON.stringify(runs.reduce((h,r)=>(h[r]=(h[r]||0)+1,h),{})));
}
