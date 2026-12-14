'use strict';
// node tools/calibra/huellas80.cjs [motor.cjs] > huellas.tsv
require('../../tests/lib/temporales.cjs');
const { createHash } = require('node:crypto');
const P = process.argv[2] ? require(require('node:path').resolve(process.argv[2])) : require('../../docs/film.js');
const hash = () => createHash('sha256');
const put = (h, a) => h.update(ArrayBuffer.isView(a) ? Buffer.from(a.buffer,a.byteOffset,a.byteLength) : JSON.stringify(a));
console.log('id\tperfil\tempuje\tfisica\ttablas\tcopia');
for (const key of Object.keys(P.STOCKS)) {
  if (key === 'OCASO400') continue;
  const profiles = P.perfilDe(key,'v138') === P.STOCKS[key] ? ['fabrica'] : ['fabrica','v138'];
  for (const calibracion of profiles) for (const push of [-1,0,1,2]) {
    const h = hash(), p = hash();
    const f = P.prepare(key,{push,calibracion});
    put(h,[f, P.CALIBRACION[key], P.cloudOf(f.stock), P.tieOf(f.stock), P.csfOf(f.stock), P.ringOf(f)]);
    for (const [i,m] of P.FORMATS.entries()) put(h,[m,P.spreadOf(f,i,m.mm*1000/1792),P.innerOf(m)]);
    for (const a of Object.values(P.curveTable(f))) put(h,a);
    for (let i=0; i<(f.mono ? P.FILTERS : P.LIGHTS).length; i++) {
      const e = P.prepare(key,{push,calibracion,filter:i,light:i});
      put(h,e.E);
      for (let ev=-6; ev<=4; ev++) put(h,[e.grayAt(ev),e.shiftAt(ev)]);
    }
    // El filtro sólo cambia E. El formato y la luz no entran en la tabla de copia.
    let count = 0;
    for (const paper of f.mono ? P.PAPERS.slice(0,3) : f.reversal ? [P.PAPERS[1]] : P.PAPERS) {
      for (let toner=0; toner<(f.mono ? P.TONERS.length : 1); toner++) {
        const t = P.printTable(f,32,paper.grade,toner,{...paper,half:true});
        put(p,[paper,toner,t.half,t.gain,t.offset,t.grayN]);
        put(p,t.data);
        count++;
      }
    }
    console.log([key,calibracion,push,h.digest('hex'),count,p.digest('hex')].join('\t'));
  }
}
