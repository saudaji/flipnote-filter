'use strict';
// node tools/calibra/polvo80.cjs directorio
require('../../tests/lib/temporales.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
const hash = x => require('node:crypto').createHash('sha256').update(x).digest('hex');
const dst = process.argv[2] || '.';
const P = require('../../docs/film-polvo.js');
const src = fs.readFileSync(require.resolve('../../docs/film-polvo.js'),'utf8');
const worker = {};
vm.runInNewContext(src,worker);
const base = {seed:713,w:2560,h:1920,nivel:6,mm:36};
assert.equal(P.campo({nivel:0,get seed() { throw Error('semilla'); }}),null);
for (const invalid of [{nivel:-1},{nivel:11},{nivel:2.1},{w:0},{h:-1},{mm:0},{seed:NaN}])
  assert.throws(() => P.campo({...base,...invalid}),RangeError);
const mask = P.campo(base).data;
assert.equal(hash(mask),hash(worker.flipFilmPolvo.campo(base).data));
assert.notEqual(hash(mask),hash(P.campo({...base,seed:713.31}).data));
assert.deepEqual([...worker.flipFilmPolvo.NIVELES],P.NIVELES);

// Registrar la geometría antes de integrar, sin ampliar el contrato del producto.
const traced = src.replace('if (!caja) break;', 'record(m, caja, celda); if (!caja) break;');
assert.notEqual(traced,src);
const mod = {exports:{}};
let marks, support, stop;
vm.runInThisContext('(function(module,record){'+traced+'})')(mod,(m,caja,celda) => {
  if (!caja) { stop=true; return; }
  support += caja.area * celda * celda;
  marks.push(m);
});
function sample(options) {
  marks=[]; support=0; stop=false;
  return mod.exports.campo(options);
}
const series = ['mm\tw\th\tnivel\tmotas\tfibras\ttrunca\tsoporte\tmedia\tmasa_um2\tcentroX\tcentroY\tgeometria\tR8'];
const caps = ['mm\tseed\tnivel\tmotas\tfibras\ttrunca\tsoporte'];
let common;
for (const mm of [24,36,70,127]) {
  const area = mm*mm*.75*1e6, geometry = [];
  for (const w of [1024,2560,4096]) {
    const h = w*3/4;
    let prev = null;
    for (let nivel=0; nivel<=10; nivel++) {
      const opts = {...base,w,h,nivel,mm};
      const res = sample(opts);
      if (!nivel) { assert.equal(res,null); continue; }
      const {data,motas,fibras} = res;
      const geo = hash(JSON.stringify(marks)), digest = hash(data);
      if (w===1024) geometry[nivel]=geo;
      assert.equal(geo,geometry[nivel]);
      assert.equal(digest,hash(P.campo(opts).data));
      assert.ok(data instanceof Uint8Array && data.length===w*h && res.w===w && res.h===h);
      assert.equal(motas+fibras,marks.length);
      if (nivel===6 && w===1024) {
        // Al cambiar el formato crece el prefijo. Se conservan las distancias en µm.
        const shape = marks.map(m => m.puntos.map(([x,y,d]) =>
          [Math.round((x-m.puntos[0][0])*1e5),Math.round((y-m.puntos[0][1])*1e5),d]));
        if (!common) common=shape;
        assert.deepEqual(shape.slice(0,common.length),common);
      }
      let mass=0, sx=0, sy=0, lost=0;
      for (let k=0; k<data.length; k++) {
        const v=data[k];
        if (prev && v<prev[k]) lost++;
        if (v) { mass+=v; sx+=v*((k%w)+.5); sy+=v*(Math.floor(k/w)+.5); }
      }
      assert.equal(lost,0);
      const alpha=mass/(255*w*h), cover=support/area;
      assert.ok(cover<=.008 && alpha<=cover);
      series.push([mm,w,h,nivel,motas,fibras,+stop,cover,alpha,area*alpha,
        mass ? sx/(mass*w) : '-',mass ? sy/(mass*h) : '-',geo,digest].join('\t'));
      prev=data;
    }
  }
  for (const seed of [0,7.31,79,171,300,713,1427,7519,905,8]) for (const nivel of [6,10]) {
    const {motas,fibras}=sample({mm,w:512,h:384,seed,nivel});
    assert.ok(support/area<=.008);
    caps.push([mm,seed,nivel,motas,fibras,+stop,support/area].join('\t'));
  }
  console.log(mm,'mm verificado');
}
fs.writeFileSync(dst+'/geometria.tsv',series.join('\n')+'\n');
fs.writeFileSync(dst+'/topes.tsv',caps.join('\n')+'\n');
