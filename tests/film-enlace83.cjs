'use strict';
const assert=require('node:assert/strict');
const {runInThisContext}=require('node:vm');
const {P,row,source,flags,keys}=require('../tools/calibra/banco83.cjs');
const {camera}=require('../tools/calibra/color83.cjs');
const {all,from,stats}=require('../tools/calibra/cartas83.cjs');
const worker={};
runInThisContext('(function(self,window,globalThis,module){'+source('film')+'\n})')(worker,undefined,worker,undefined);
function verify(cam,key,paper,positive=false) {
  const rev=cam.film.reversal,suffix='@CT'+(rev?'H':'')+(positive?'P':'');
  const profile=P.STOCKS[key]===cam.film.stock?'fabrica':'v138';
  const id=key+':0:'+paper+':0:0:'+profile+suffix;
  let done=false;
  worker.postMessage=(msg,transfer)=>{
    assert.equal(msg.id,id);
    assert.equal(transfer.length,2);
    for(const k of ['data','coord']) {
      assert.ok(transfer.includes(msg[k].buffer));
      assert.deepEqual(msg[k],cam.table[k]);
    }
    done=true;
  };
  worker.onmessage({data:id});
  assert.ok(done);
}
for(const axis of ['toe','root'])for(let k=0;k<=65536;k++) {
  const n=k/65536;
  assert.ok(Math.abs(P.densityAxis(P.printAxis(n,axis),axis)-n)<1e-12);
}
const list=keys.filter(k=>P.hasWedge(k,P.perfilDe(k))&&P.STOCKS[k].kind!=='mono'),fails=[];
assert.equal(list.length,6);
row(['stock','papel','llaves','ΔL118','maxΔab','CsiGris','mediana00','max3','max8','max64','max448','C0','C1']);
for(const key of list) {
  const papers=key==='CALIDO200'&&process.argv.includes('--worker')?[1,0,2,3,P.SCAN]:[1];
  for(const paper of papers) {
    const scan=paper===P.SCAN,base=scan?['tablas','escaner']:['tablas'];
    const params={grade:P.PAPERS[paper]?.grade||1,cine:paper===3,escaner:scan};
    const ref=camera(key,base,true,params),a=from(ref);
    for(const names of [[...base,'curvas'],all]) {
      const both=names===all;
      const cam=camera(key,names,true,params);
      assert.equal(cam.table.coord.byteLength,32**3*8);
      assert.ok(cam.table.coord.every(x=>x<=0x3c00));
      assert.deepEqual(ref.table.data,cam.table.data);
      if(both&&process.argv.includes('--worker')){
        if(cam.film.reversal||params.cine){
          verify(camera(key,all.filter(k=>k!=='positiva'),true,params),key,paper);
          flags(names);
          verify(cam,key,paper,true);
        }else verify(cam,key,paper);
      }
      const d=stats(a,from(cam)),m=Math.max(...d.slice(10,13));
      const record=[key,paper,both?'todas':'sola',d[0],d[4],d[6],d[9],m,d[13],d[17],d[21],d[23],d[24]];
      row(record);
      if(paper===1&&!(Math.abs(d[0])<=.5&&(d[6]==null||d[6]<=.5)&&d[9]<=3&&m<=3&&d[13]<=3&&d[17]<=3))fails.push(record);
    }
  }
}
flags([]);
assert.deepEqual(fails,[]);
