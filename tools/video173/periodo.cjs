const fs=require('fs');
for (const f of process.argv.slice(2)) {
  const rows=fs.readFileSync(f,'utf8').trim().split('\n').slice(1).map(l=>l.split(',').map(Number));
  const col = process.env.COL ? +process.env.COL : 1;
  const Y=rows.map(r=>r[col]).slice(30); const d=Y.slice(1).map((y,i)=>y-Y[i]);
  const k=7, sm=d.map((_,i)=>{let s=0,c=0;for(let j=Math.max(0,i-k);j<=Math.min(d.length-1,i+k);j++){s+=d[j];c++;}return s/c;});
  const r=d.map((v,i)=>v-sm[i]); const m=r.reduce((a,b)=>a+b,0)/r.length; const v0=r.reduce((a,b)=>a+(b-m)**2,0);
  const ac=[]; for(let L=1;L<=24;L++){let s=0;for(let i=L;i<r.length;i++)s+=(r[i]-m)*(r[i-L]-m);ac.push(+(s/v0).toFixed(2));}
  const sdr=Math.sqrt(v0/r.length);
  const peaks = r.map((v,i)=>[i,Math.abs(v)]).filter(x=>x[1]>4*sdr).map(x=>x[0]);
  console.log(f.padEnd(34),'sd residuo',sdr.toFixed(3),'autocorr L1..24',ac.join(' '));
}
