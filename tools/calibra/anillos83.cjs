'use strict';
const {P,keys,row,median}=require('./banco83.cjs');
const {main,fractions}=require('./retorno83.cjs');
const {curves,polar,stats,design}=require('./cuadratura83.cjs');
const {point,disc,positive}=require('./focos83.cjs');
const {camera}=require('./color83.cjs');
const choices=[design,
 [[.8,8,0],[1.25,16,.5],[1.7,12,0],[2.45,8,.5],[4.2,8,0],[7,4,.5],[32,4,0]],
 [[.56,4,.5],[.92,8,0],[1.25,16,.5],[1.7,12,0],[2.5,8,.5],[4.6,8,0],[32,4,.5]],
 [[.6,4,.5],[.93,8,0],[1.27,20,.5],[1.85,12,0],[2.9,8,.5],[5.1,4,0],[32,4,.5]],
 [[.75,4,.5],[1.21,16,0],[1.7,16,.5],[2.38,12,0],[4.1,8,.5],[32,4,0]],
 [[.7,8,.5],[1.22,16,0],[1.7,16,.5],[2.6,12,0],[4.4,8,.5],[32,4,0]],
 [[.55,4,.5],[.94,8,0],[1.24,20,.5],[1.68,16,0],[2.46,12,.5],[4.1,8,0],[32,4,.5]]
];
if(require.main===module) {
  const cam=camera('CINE500T',['tablas','entrada','curvas','hombro'],true);
  row(['ensayo','tomas','KS50','KSmax','CV50','CVmax','anillo500','anilloRetrato','diferencia','R46','cola3']);
  for(const [i,a] of choices.entries()) {
    const make=(f,fmt,w)=>polar(P.FORMATS[fmt],f,w,3,a);
    const all=main.flatMap(key=>{
      const f=P.prepare(key),fmt=P.FORMATS[3];
      return stats(make(f,3,1024),curves(fmt,fractions(f,fmt)));
    });
    const ks=all.map(v=>v.KS),cv=all.map(v=>v.cv);
    const [x,y]=[cam.film,P.prepare('RETRATO400')].map(f=>{
      const p=make(f,0,1024),v=point(p),s=44.44*p.k[0];
      return Math.log10(Math.max(.001,v[1]*s)/Math.max(.001,v[0]*s));
    });
    const p=make(cam.film,3,480);
    const white=P.developCode(cam.film,null,[1,1,1]).H;
    const red=positive(cam,disc(p)[1].map((w,c)=>w*white[c]))[0];
    row([i,p.taps.length,median(ks),Math.max(...ks),median(cv),Math.max(...cv),x,y,x-y,red,1-all[6].data[3*all[6].B]]);
  }
}
module.exports={choices};
