'use strict';
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const { launch, openFlip, cierraPrimera } = require('./lib/harness.cjs');

// Los controles originales siguen en sus filas. La disponibilidad de una fila depende
// de la cámara, la película, los permisos del sensor y la sección que muestra la placa.
// (v166 · la bandeja) La huella cambió porque las teclas de captura de FILM (DREAMCAM, PROTEGER, DOBLE, FALSO COLOR,
// FLASH) salieron de CÁMARA, CABEZAL, CUERPO y SALIDA hacia la pestaña nueva TOMA. Cotejado mando por mando contra la
// v165 (13f6935) en las cuatro pantallas: ningún mando se perdió ni apareció; con este sensor, DREAMCAM, DOBLE y FALSO
// COLOR dejan esas cuatro secciones y están en TOMA (PROTEGER y FLASH van escondidos por el sensor en las dos).
// (v172 · POLVO) La huella cambió por un solo mando: la perilla POLVO (filmPolvo, de 0 a 10) en la sección CÁMARA de
// FILM. Cotejado contra la v171 (8c301d3): es la única diferencia del censo.
// (v181) TOMA ya no existe: sus teclas viven en CUERPO. Cotejado contra la v180: es la única diferencia, nada se perdió.
const CAPTURA = ['btnFilmDream', 'btnFilmProteger', 'btnFilmDoble', 'btnFilmFalso', 'btnFilmFlash'];
function snapshot() {
  const panel = [...document.querySelectorAll('#palettes > .cs-pane')].find(p => p.offsetParent);
  if (!panel) return [];
  return [...panel.querySelectorAll('input,select,button')].filter(el => {
    if (el.closest('.cs-bank') || el.hidden) return false;
    const row = el.closest('.cs-slot');
    return row ? !!row.offsetParent : !!el.offsetParent;
  }).map(el => {
    const data = Object.fromEntries(Object.entries(el.dataset).filter(([k]) => !k.startsWith('cs')));
    if (el.tagName === 'BUTTON') return [el.id, data, el.textContent.trim(), el.matches('.active,.is-on,[aria-pressed="true"]')];
    return [el.id, el.type, el.min || '', el.max || '', el.step || '', el.defaultValue || '', el.defaultChecked || false,
      el.options ? [...el.options].map(o => [o.value, o.text, o.defaultSelected]) : []];
  });
}
async function main() {
  const browser = await launch();
  try {
    for (const [width,height] of [[395,741],[360,640]]) for (const piel of ['interfaz','objeto']) {
      const {page,context} = await openFlip(browser,{piel,sceneCamera:{scene:'roomLit',w:640,h:480},context:{viewport:{width,height},serviceWorkers:'block'}});
      await cierraPrimera(page);
      const rows = {};
      let captura = null;
      const families = await page.evaluate(() => Object.entries(CAM_FAMILIES).map(([f,c]) => [f,c.variants[0].id]));
      for (const [family,variant] of families) {
        await page.evaluate(([f,v]) => flipShell.pickCam(f,v), [family,variant]);
        await page.locator('#deckAdjust').click();
        for (const sec of await page.evaluate(() => flipConsole.state().sections)) {
          await page.evaluate(s=>flipConsole.section(s),sec);
          rows[family+'/'+variant+'/'+sec] = await page.evaluate(snapshot);
        }
        // Las cinco teclas de captura de FILM, en TOMA y en ninguna otra sección. Con este sensor PROTEGER y FLASH van
        // escondidos (hidden): se miran un instante sin esconder y se dejan como estaban.
        if (family === 'FILM') {
          captura = {};
          for (const sec of await page.evaluate(() => flipConsole.state().sections)) {
            await page.evaluate(s=>flipConsole.section(s),sec);
            captura[sec] = await page.evaluate(ids => {
              const keys = ids.map(id => document.getElementById(id)), antes = keys.map(k => k.hidden);
              keys.forEach(k => { k.hidden = false; });
              const vistas = keys.filter(k => k.getClientRects().length && getComputedStyle(k).visibility !== 'hidden').map(k => k.id);
              keys.forEach((k, i) => { k.hidden = antes[i]; });
              return vistas;
            }, CAPTURA);
          }
        }
        await page.locator('.camera-back:visible').first().click();
      }
      await context.close();
      const json = JSON.stringify(rows,null,2)+'\n';
      const digest = crypto.createHash('sha256').update(json).digest('hex');
      if (process.env.FLIP_CENSO_DIR) fs.writeFileSync(require('node:path').join(process.env.FLIP_CENSO_DIR, 'censo-'+width+'-'+piel+'.json'), json);
      console.log(width, piel, Object.keys(rows).length, digest);
      assert.deepEqual(captura, { cam: [], head: [], 'film-body': CAPTURA, 'film-out': [], frame: [], stickers: [] },
        width + ' ' + piel + ' · las cinco teclas de captura de FILM están en CUERPO y en ninguna otra sección');
      assert.equal(digest, '84e95287ed941a24eaf4fe4285a3b405646fa1406d7d15e49e8594f9a5f6bdf7');
    }
  } finally { await browser.close(); }
}
main().catch(e=>{console.error(e);process.exitCode=1;});

