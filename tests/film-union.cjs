'use strict';
// La misma luz, por JPEG y por RAW, debe dar la misma copia. Con las llaves de FILM 83 apagadas y encendidas. Uso: NODE_PATH=… node tests/film-union.cjs
// (apagado, el FILM anterior lee el JPEG con potencia 2.2 y el RAW es luz verdadera: hasta 5 códigos en sombras, esperado)
const fs = require('fs'), path = require('path'), http = require('http'), { chromium } = require('playwright-core'), { dng } = require('./util/dng-sintetico.cjs');
const DOCS = path.join(__dirname, '../docs'), PAR = [[.18, .18, .18], [.6, .6, .6], [.02, .02, .02], [.45, .12, .08], [.10, .35, .12], [.08, .12, .45], [.5, .3, .22], [.05, .05, .06], [.01, .012, .02], [.22, .13, .09], [.30, .38, .5], [.08, .05, .03]];
const raw = dng((u, v) => PAR[Math.min(2, Math.floor(v * 3)) * 4 + Math.min(3, Math.floor(u * 4))]), luz = dng(u => Array(3).fill(.18 * 2 ** (Math.floor(u * 6) - 1)), { ev: -4 });   // cuña −1…+4 pasos sin recortar
const srv = http.createServer((q, a) => { const u = q.url.split('?')[0]; try { if (u === '/') { a.setHeader('Content-Type', 'text/html'); return a.end(['crudo-sensor', 'film-optica', 'film'].map(f => `<script src="/${f}.js"></script>`).join('')); } if (u === '/raw') return a.end(raw); if (u === '/luz') return a.end(luz); a.end(fs.readFileSync(path.join(DOCS, u))); } catch (_) { a.statusCode = 404; a.end(); } });
srv.listen(0, '127.0.0.1', async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true }); let mal = 0; const di = (ok, t) => { if (!ok) mal++; console.log(ok ? 'PASS' : 'FAIL', t); };
  try {
    const p = await b.newPage(); p.on('pageerror', e => console.log('página:', e.message)); await p.goto(`http://127.0.0.1:${srv.address().port}/`);
    for (const on of [false, true]) {
      const F = await p.evaluate(async ([PAR, on]) => {
        const P = flipFilm.physics; for (const k in P.F83) P.F83[k] = on; const R = flipFilm.archiveRenderer(), gl = R.gl(), W = 512, H = 384, S = flipSensorCrudo, trae = async u => S.lee(await (await fetch(u)).arrayBuffer()), r = await trae('/raw'), q = await trae('/luz'), cod = v => Math.round(255 * (v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055));
        const J = document.createElement('canvas'); J.width = W; J.height = H; const x = J.getContext('2d'); PAR.forEach((c, i) => { x.fillStyle = `rgb(${c.map(cod)})`; x.fillRect(i % 4 * 128, (i >> 2) * 128, 128, 128); });
        const lee = (s, X, Y) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const k = c.getContext('2d'); k.drawImage(s, 0, 0); const d = k.getImageData(X - 16, Y - 16, 32, 32).data, m = [0, 0, 0]; for (let i = 0; i < d.length; i++) if (i % 4 < 3) m[i % 4] += d[i] / 1024; return m; }, out = [];
        for (const stock of ['RETRATO400', 'CINE500T', 'CALLE400', 'OCASO400', 'VIVA50', 'BNCLASICO400']) {
          await flipFilm.ready?.(stock, 0, 1, 0, 0); const o = { stock, format: 3, w: W, h: H, grain: false, luces: 0, seed: 7.31, live: false }, a = R.develop(J, o), A = PAR.map((_, i) => lee(a, i % 4 * 128 + 64, (i >> 2) * 128 + 64));
          let L = S.paraFilm(gl, r, W, H, { ev: 0, quema: 0, alza: 0, limpia: false }); const c = R.develop(gl.canvas, { ...o, hdr: L }), B = PAR.map((_, i) => lee(c, i % 4 * 128 + 64, (i >> 2) * 128 + 64)); L.suelta();
          L = S.paraFilm(gl, r, W, H, { ev: 0, quema: 0, limpia: false }); const z = R.develop(gl.canvas, { ...o, hdr: L }), Z = PAR.map((_, i) => lee(z, i % 4 * 128 + 64, (i >> 2) * 128 + 64)); L.suelta();   // (con las sombras esquivadas, como sale en ESTUDIO)
          L = S.paraFilm(gl, q, W, H, { ev: 4, quema: 0, alza: 0, limpia: false }); const e = R.develop(gl.canvas, { ...o, hdr: L }), C = [0, 1, 2, 3, 4, 5].map(i => lee(e, (i + .5) * W / 6, 192)); L.suelta();
          const dif = A.map((m, i) => Math.max(...m.map((v, k) => Math.abs(v - B[i][k])))), g = C.map(m => (m[0] + m[1] + m[2]) / 3), Lu = m => .2126 * m[0] + .7152 * m[1] + .0722 * m[2], som = B.map((m, i) => ({ y: Lu(m), d: Lu(Z[i]) - Lu(m) }));
          out.push({ stock, som, peor: Math.max(...dif), cual: dif.indexOf(Math.max(...dif)), a: A[dif.indexOf(Math.max(...dif))].map(Math.round), b: B[dif.indexOf(Math.max(...dif))].map(Math.round), cuna: g.map(v => +v.toFixed(1)), sube: g.every((v, i) => Number.isFinite(v) && (!i || v >= g[i - 1] - .5)) });
        } return out;
      }, [PAR, on]);
      for (const f of F) { di(f.peor <= (on ? 1 : 5), `${on ? 'FILM nuevo' : 'apagado   '} ${f.stock}: RAW y JPEG difieren ${f.peor.toFixed(2)} códigos (parche ${f.cual}: ${f.a} | ${f.b})`); di(f.sube, `           cuña −1…+4 pasos sube: ${f.cuna}`);
        // (esquivar solo sube, nunca más de 20 códigos; del gris medio para arriba no se nota)
        const osc = f.som.filter(v => v.y < 90), cla = f.som.filter(v => v.y >= 110), t = v => v.d.toFixed(1);
        di(f.som.every(v => v.d > -1 && v.d < 20) && osc.some(v => v.d > 3) && cla.every(v => Math.abs(v.d) < 2), `           sombras esquivadas: oscuros ${osc.map(t)} · claros ${cla.map(t)}`); }
    }
  } catch (e) { mal++; console.log('FAIL', e.message); } finally { await b.close(); srv.close(); console.log(mal ? mal + ' FALLAS' : 'TODO PASA'); process.exitCode = mal ? 1 : 0; }
});
