#!/usr/bin/env node
// FLIP · Verificación de paridad y ausencia de rejilla del grano en FILM.
//
// Uso:
//   node tools/grano/paridad.cjs [ruta_docs]     — prueba la copia de docs/ indicada (por defecto ./docs)
//   node tools/grano/paridad.cjs --propuesta     — prueba la propuesta de tools/grano/grano-motor.js
//
// Comprueba en tres películas de color (CÁLIDO 200, RETRATO 400, CINE 500T) y dos formatos
// (35 MM y ½ CUADRO) sobre gris plano 18 %:
//   (a) Paridad visor (1024 × 768) contra foto MÁXIMA (2560 × 1920) reducida a 1024:
//       - energía (RMS foto→1024 / RMS visor) dentro de [0.82, 1.20]
//       - tamaño en fracción del cuadro (perFrac foto→1024 / perFrac visor) dentro de [0.82, 1.20]
//   (b) Sin patrón repetido ni rejilla al ampliar la foto MÁXIMA al 300 %:
//       - isotropía espectral (aniso) dentro de [0.90, 1.12]
//       - pico periódico de rejilla en perfiles X/Y de salto entre vecinos (detecta tanto la
//         modulación 4× de varianza de grumos() como el aliasing de floor(p) en ½ CUADRO) <= 18
//
// Sale con código 0 si pasan todas las comprobaciones, 1 si alguna falla.
'use strict';

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const args = process.argv.slice(2);
const MODO_PROPUESTA = args.includes('--propuesta');
const DOCS_DIR = path.resolve(args.find(a => !a.startsWith('-')) || path.join(ROOT, 'docs'));
const HARNESS = path.join(ROOT, 'tests', 'lib', 'harness.cjs');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.wasm': 'application/wasm',
};

function startStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const cleanUrl = (req.url || '/').split('?')[0];
      let rel = decodeURIComponent(cleanUrl === '/' ? '/index.html' : cleanUrl).replace(/^\/+/, '');
      const full = path.resolve(rootDir, rel);
      if (!full.startsWith(rootDir)) { res.writeHead(403); res.end(); return; }
      fs.readFile(full, (err, data) => {
        if (err) { res.writeHead(404); res.end('Not found'); return; }
        const ext = path.extname(full).toLowerCase();
        res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
        res.end(data);
      });
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, url: `http://127.0.0.1:${port}` });
    });
  });
}

// Umbrales físicos exigidos (deben fallar en FILM v152 y pasar en la propuesta)
const LIMITES = {
  rmsMin: 0.82,
  rmsMax: 1.20,
  tamMin: 0.82,
  tamMax: 1.20,
  anisoMin: 0.90,
  anisoMax: 1.12,
  picoRejillaMax: 18.0,
};

(async () => {
  const serveDir = MODO_PROPUESTA ? __dirname : DOCS_DIR;
  if (!fs.existsSync(serveDir)) {
    console.error('No existe la carpeta:', serveDir);
    process.exit(2);
  }
  const { server, url } = await startStaticServer(serveDir);
  process.env.FLIP_URL = url;
  process.env.FLIP_TODO_CARGADO = '1';

  const { launch, openFlip } = require(HARNESS);
  const browser = await launch();

  try {
    let page;
    if (MODO_PROPUESTA) {
      const ctx = await browser.newContext({ viewport: { width: 1024, height: 768 } });
      page = await ctx.newPage();
      await page.goto(url + '/index.html', { waitUntil: 'networkidle' });
    } else {
      const opened = await openFlip(browser, { sceneCamera: { scene: 'roomLit', w: 640, h: 480, fps: 15 } });
      page = opened.page;
      await page.addScriptTag({ path: path.join(__dirname, 'metricas.js') });
    }

    const resultados = await page.evaluate(async ({ propuesta }) => {
      const M = window.GranoMetricas;
      const STOCKS = [
        { key: 'CALIDO200', nombre: 'CÁLIDO 200' },
        { key: 'RETRATO400', nombre: 'RETRATO 400' },
        { key: 'CINE500T', nombre: 'CINE 500T' },
      ];
      const FORMATOS = [
        { key: '35mm', nombre: '35 MM', idx: 3, mm: 36 },
        { key: 'medio', nombre: '½ CUADRO', idx: 2, mm: 24 },
      ];

      const makeGray = (w, h) => {
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const x = c.getContext('2d'); x.fillStyle = 'rgb(118,118,118)'; x.fillRect(0, 0, w, h);
        return c;
      };

      // Detector de rejilla / aliasing en ejes X e Y (foto MÁXIMA):
      // Mide la media por columna (y por fila) de |Y[i] - Y[i-1]| sobre un bloque de 512×512 y busca
      // picos periódicos en su espectro 1D (razón máximo / mediana).
      // - En grano orgánico isótropo (Simplex rotado): perfil plano (~5–12).
      // - En grumos(p*0.43): rizado periódico de varianza 4× a periodo 2.33 px (pico enorme).
      // - En gauss(floor(p)) de ½ CUADRO (cell=1.173): columnas duplicadas cada 5.77 px (pico enorme).
      const picoRejilla = (rgba, width, height) => {
        const n = Math.min(512, width, height);
        const x0 = (width - n) >> 1, y0 = (height - n) >> 1;
        const profX = new Float64Array(n), profY = new Float64Array(n);
        for (let y = 1; y < n; y++) {
          const sy = y0 + y;
          for (let x = 1; x < n; x++) {
            const p = (sy * width + (x0 + x)) * 4;
            const pl = p - 4, pu = p - width * 4;
            const y0v = 0.2126 * rgba[p] + 0.7152 * rgba[p + 1] + 0.0722 * rgba[p + 2];
            const ylv = 0.2126 * rgba[pl] + 0.7152 * rgba[pl + 1] + 0.0722 * rgba[pl + 2];
            const yuv = 0.2126 * rgba[pu] + 0.7152 * rgba[pu + 1] + 0.0722 * rgba[pu + 2];
            profX[x] += Math.abs(y0v - ylv);
            profY[y] += Math.abs(y0v - yuv);
          }
        }
        const scan1d = arr => {
          const m = n - 2;
          let mean = 0;
          for (let i = 1; i <= m; i++) mean += arr[i];
          mean /= m;
          const pow = [];
          let best = 0, bestPer = 0;
          for (let k = 6; k <= (m >> 1); k++) {
            let re = 0, im = 0;
            const w = 2 * Math.PI * k / m;
            for (let i = 0; i < m; i++) {
              const v = (arr[i + 1] - mean) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (m - 1)));
              re += v * Math.cos(w * i);
              im -= v * Math.sin(w * i);
            }
            const p = re * re + im * im;
            pow.push(p);
            if (p > best) { best = p; bestPer = m / k; }
          }
          pow.sort((a, b) => a - b);
          const med = pow[pow.length >> 1] || 1e-12;
          return { ratio: +(best / med).toFixed(1), per: +bestPer.toFixed(2) };
        };
        const rx = scan1d(profX), ry = scan1d(profY);
        return rx.ratio >= ry.ratio ? rx : ry;
      };

      let eng = null;
      if (propuesta) {
        const cv = document.createElement('canvas');
        eng = window.GranoMotor.createEngine(cv);
      }

      const renderGray = async (stockKey, fmt, w, h, live) => {
        const src = makeGray(w, h);
        if (propuesta) {
          eng.setSource(src);
          eng.render({ w, h, modo: 3, stock: stockKey, formatMm: fmt.mm, seed: 7.31 });
          const { data } = eng.readRgba();
          const c = document.createElement('canvas'); c.width = w; c.height = h;
          c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data), w, h), 0, 0);
          return { canvas: c, rgba: data };
        }
        const glCanvas = window.flipFilm.develop(src, {
          stock: stockKey, format: fmt.idx, live, paper: 1, ev: 0, push: 0, grain: true, seed: 7.31,
        });
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        c.getContext('2d').drawImage(glCanvas, 0, 0);
        const rgba = c.getContext('2d').getImageData(0, 0, w, h).data;
        return { canvas: c, rgba };
      };

      const rows = [];
      for (const st of STOCKS) {
        if (!propuesta) await window.flipFilm.ready(st.key);
        for (const fmt of FORMATOS) {
          const vis = await renderGray(st.key, fmt, 1024, 768, true);
          const fot = await renderGray(st.key, fmt, 2560, 1920, false);

          const mVis = M.medirParche(vis.rgba, 1024, 768, (1024 - 256) >> 1, (768 - 256) >> 1, 256, 1024);
          const mFot = M.medirParche(fot.rgba, 2560, 1920, (2560 - 256) >> 1, (1920 - 256) >> 1, 256, 2560);
          const rej = picoRejilla(fot.rgba, 2560, 1920);
          // (un solo parche de 256 puntos mide la isotropía con ±0,06 de vaivén: se promedian doce)
          let anisoFot = 0;
          for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) anisoFot += M.medirParche(fot.rgba, 2560, 1920, 200 + i * 600, 200 + j * 600, 256, 2560).esp.aniso / 12;
          anisoFot = +anisoFot.toFixed(2);

          // Reducir foto MÁXIMA a 1024 × 768 para comparar en igual fracción del cuadro
          const dn = document.createElement('canvas'); dn.width = 1024; dn.height = 768;
          const dx = dn.getContext('2d'); dx.imageSmoothingQuality = 'high';
          dx.drawImage(fot.canvas, 0, 0, 1024, 768);
          const dnRgba = dx.getImageData(0, 0, 1024, 768).data;
          const mDn = M.medirParche(dnRgba, 1024, 768, (1024 - 256) >> 1, (768 - 256) >> 1, 256, 1024);

          rows.push({
            stock: st.nombre,
            formato: fmt.nombre,
            visRms: mVis.forma.rms,
            dnRms: mDn.forma.rms,
            ratioRms: +(mDn.forma.rms / Math.max(1e-6, mVis.forma.rms)).toFixed(2),
            visPer: mVis.esp.periodoFracPermil,
            dnPer: mDn.esp.periodoFracPermil,
            ratioPer: +(mDn.esp.periodoFracPermil / Math.max(1e-6, mVis.esp.periodoFracPermil)).toFixed(2),
            visAniso: mVis.esp.aniso,
            fotAniso: anisoFot,
            rejRatio: rej.ratio,
            rejPer: rej.per,
          });
        }
      }
      return rows;
    }, { propuesta: MODO_PROPUESTA });

    const origen = MODO_PROPUESTA ? 'PROPUESTA (tools/grano/grano-motor.js)' : DOCS_DIR;
    console.log(`\nPARIDAD DE GRANO EN FILM · ${origen}`);
    console.log('Película    | Formato  | RMS vis → fot↓ | Razón  | Tam vis → fot↓ (‰) | Razón  | Aniso v/f   | Rejilla 300%    | Estado');
    console.log('------------+----------+----------------+--------+--------------------+--------+-------------+-----------------+-------');

    let fallos = 0;
    for (const r of resultados) {
      const motivos = [];
      if (r.ratioRms < LIMITES.rmsMin || r.ratioRms > LIMITES.rmsMax) motivos.push(`RMS ${r.ratioRms}×`);
      if (r.ratioPer < LIMITES.tamMin || r.ratioPer > LIMITES.tamMax) motivos.push(`TAM ${r.ratioPer}×`);
      if (r.visAniso < LIMITES.anisoMin || r.visAniso > LIMITES.anisoMax) motivos.push(`ANISO-V ${r.visAniso}`);
      if (r.fotAniso < LIMITES.anisoMin || r.fotAniso > LIMITES.anisoMax) motivos.push(`ANISO-F ${r.fotAniso}`);
      if (r.rejRatio > LIMITES.picoRejillaMax) motivos.push(`REJILLA ${r.rejRatio}@${r.rejPer}px`);
      const ok = motivos.length === 0;
      if (!ok) fallos++;
      console.log(
        `${r.stock.padEnd(11)} | ${r.formato.padEnd(8)} | ` +
        `${String(r.visRms.toFixed(1)).padStart(5)} → ${String(r.dnRms.toFixed(1)).padStart(5)}  | ` +
        `${String(r.ratioRms.toFixed(2) + '×').padStart(6)} | ` +
        `${String(r.visPer.toFixed(2)).padStart(5)} → ${String(r.dnPer.toFixed(2)).padStart(5)}      | ` +
        `${String(r.ratioPer.toFixed(2) + '×').padStart(6)} | ` +
        `${r.visAniso.toFixed(2)} / ${r.fotAniso.toFixed(2)} | ` +
        `${String(r.rejRatio.toFixed(1)).padStart(6)}@${String(r.rejPer.toFixed(2)).padStart(5)}px | ` +
        (ok ? 'PASA' : 'FALLA (' + motivos.join(', ') + ')')
      );
    }

    console.log(`\nResumen: ${resultados.length - fallos}/${resultados.length} pasan.` +
      (fallos ? ` (${fallos} fallos detectados)` : ' TODO EN PARIDAD Y SIN REJILLA.'));
    process.exitCode = fallos ? 1 : 0;
  } finally {
    await browser.close();
    server.close();
  }
})().catch(e => {
  console.error('ERROR:', e && e.stack || e);
  process.exit(2);
});
