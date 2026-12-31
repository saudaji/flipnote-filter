'use strict';
const assert=require('node:assert/strict');
const {P,flags,mean,row}=require('../tools/calibra/banco83.cjs');
const {system,names,sigmaEff}=require('../tools/calibra/mtf83.cjs');
const {tone,edge,measure,dither,difference,boxResample}=require('../tools/calibra/arista83.cjs');
const {camera}=require('../tools/calibra/color83.cjs');
const {main}=require('../tools/calibra/retorno83.cjs');
const freqs=[0,.01,.025,.05,.1,.15,.2,.25,.35,.45,.5];
const rms=a=>Math.sqrt(mean(a.map(v=>v*v)));
function response(scan=false,level=0) {
  const errors=[[],[]],radius=[[],[]],d0=[],m=new Set();
  const inUse=scan?names.concat('escaner'):names;
  let peaks=0,integral=0;
  for(const key of main) {
    const cam=camera(key,inUse,false,{escaner:scan});
    for(const w of [1024,2560])for(const fmt of [0,1,2,3,4,5]){
      const basis=system(cam,fmt,w,'continuo',level);
      ['actual','nuevo'].forEach((kind,i)=>{
        const sys=system(cam,fmt,w,kind,level);
        for(const d of [sys.d,sys.b]){
          radius[i].push(Math.abs((sigmaEff(d)-d.r)*sys.u));
          if(!scan&&!level) {
            m.add(d.m);
            for(const f of [.05,.2,.25,.5])integral=Math.max(integral,tone(d,f).error);
          }
        }
        if(i&&fmt===3) {
          const a=Array.from({length:31},(_,i)=>sys.at(i*.005).negative);
          peaks+=a.filter((v,j)=>j>0&&v>a[j-1]&&v>a[j+1]).length;
          assert.ok(sys.at(.05).dir>1);
        }
        for(const f of freqs) {
          const x=sys.at(f),y=basis.at(f);
          if(!f)d0.push(Math.abs(x.positive-1),Math.abs(x.reader-1));
          errors[i].push({f,neg:x.negative-y.negative,out:scan?x.reader-y.reader:x.positive-y.positive});
        }
      });
    }
  }
  const mode=scan?'escáner':level?'adyacencia10':'papel';
  row([mode,'radio µm antes y después',...radius.map(a=>Math.max(...a)),'DC',Math.max(...d0),'picos',peaks]);
  if(m.size)row([mode,'m',...m,'error seno',integral.toExponential(3)]);
  assert.ok(Math.max(...d0)<1e-10&&Math.max(...radius[1])<.01&&integral<1e-9);
  for(const limit of [.25,.5])for(const col of ['neg','out']){
    const [a,b]=errors.map(data=>rms(data.filter(v=>v.f<=limit).map(v=>v[col])));
    row([mode,limit,col,a,b,100*(1-b/a)]);
    assert.ok(b<(limit===.25?.4:1)*a);
  }
}
function testEdge() {
  for(const key of ['RETRATO400','VIVA50']) {
    const cam=camera(key,names.concat('dir'),true);
    const y=edge(cam),z=edge(cam,2560,1),v=edge(cam,1024),u=edge(cam,1024,1);
    const [a,b,c,d,e]=measure(dither(y));
    const phase=difference(y,z,1),live=difference(v,u,1),match=difference(v,boxResample(y,1024));
    row([key,'semilla 0',...measure(dither(y,0)).slice(0,5)]);
    row([key,'API 7.31',a,b,c,d,e,...phase,...live,...match]);
    assert.ok(c>=e+2&&b<=a&&c-e<22&&Math.abs(d-e)<=1);
    assert.ok(phase[0]<4&&live[0]<2);
  }
}
response();
response(true);
response(false,10);
if(process.argv.includes('--escalon'))testEdge();
flags([]);
