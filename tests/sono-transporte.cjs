'use strict';
const assert = require('node:assert/strict');
const { launch } = require('./lib/harness.cjs');
const { abrir, onda, elegir } = require('./lib/sono-local.cjs');

(async () => {
  const browser = await launch();
  try {
    const { page, errors } = await abrir(browser);
    await elegir(page, [onda(), onda(550)]);
    await page.locator('#sonoTemporal').click();
    await page.locator('#sonoPlayer[data-puerta="mano"]').waitFor();
    // El frente todavía no ha insertado la cinta. Aislar un transporte sobre sus blobs reales.
    await page.evaluate(async () => {
      const AC = window.AudioContext || window.webkitAudioContext;
      const crear = AC.prototype.createMediaElementSource, conectar = AudioNode.prototype.connect;
      const objeto = URL.createObjectURL, revocar = URL.revokeObjectURL;
      const t = window.__transporte = { altas:0, salidas:0, urls:new Set() };
      AC.prototype.createMediaElementSource = function(m) {
        t.altas++; t.ctx = this; t.medio = m;
        return crear.call(this,m);
      };
      AudioNode.prototype.connect = function(dest,...args) {
        if (this.context === t.ctx && dest === t.ctx.destination) t.salidas++;
        return conectar.call(this,dest,...args);
      };
      URL.createObjectURL = function(blob) {
        const url = objeto.call(URL,blob);
        if (blob.type === 'audio/wav') t.urls.add(url);
        return url;
      };
      URL.revokeObjectURL = function(url) { t.urls.delete(url); return revocar.call(URL,url); };
      t.cinta = (await flipSonoEstante.lista())[0];
      t.audio = flipSonoAudio.crear(() => {});
      await t.audio.insertar(t.cinta);
    });
    const estado = estado => page.waitForFunction(s => __transporte.audio.leer().estado === s, estado, {timeout:8000});
    const tocar = () => page.evaluate(() => __transporte.audio.reproducir());
    await estado('lista');
    assert.equal(await page.evaluate(() => __transporte.audio.leer().duracion),24);
    for (let i = 0; i < 10; i++) {
      await tocar(); await estado('marcha');
      await page.evaluate(() => __transporte.audio.pausa());
      await estado('pausa');
    }
    assert.deepEqual(await page.evaluate(async () => {
      const { audio,medio } = __transporte;
      const play = medio.play;
      medio.play = () => Promise.reject(new DOMException('gesto','NotAllowedError'));
      await audio.reproducir();
      medio.play = play;
      return [audio.leer().estado, !!audio.leer().aviso, medio.paused];
    }), ['lista',true,true]);
    assert.deepEqual(await page.evaluate(() => {
      const a = __transporte.audio;
      a.buscar(1); a.buscar(a.leer().tiempo + 10); const mas = a.leer().tiempo;
      a.buscar(mas - 10); a.volumenA(0);
      return [mas,a.leer().tiempo,a.leer().volumen];
    }), [11,1,0]);
    await tocar(); await estado('marcha');
    await page.waitForFunction(() => __transporte.audio.rms(performance.now()) > .3, null, {timeout:4000});
    await page.evaluate(() => __transporte.audio.buscar(7));
    await page.waitForFunction(() => {
      const a = __transporte.audio, s = a.leer();
      return s.estado === 'marcha' && s.tiempo > 7.8 && s.tiempo < 12 && a.rms(performance.now()) === 0;
    }, null, {timeout:4500});
    await page.evaluate(() => __transporte.ctx.suspend());
    await estado('pausa');
    await tocar(); await estado('marcha');
    await page.evaluate(() => __transporte.audio.buscar(23.75));
    await page.waitForFunction(() => {
      const s = __transporte.audio.leer();
      return s.indice === 1 && s.estado === 'marcha';
    },null,{timeout:6000});
    assert.deepEqual(await page.evaluate(() => {
      const t = __transporte;
      return [t.altas,t.salidas,t.urls.size,t.medio.currentSrc === [...t.urls][0]];
    }), [1,1,1,true]);
    await page.evaluate(() => __transporte.audio.buscar(23.75));
    await estado('fin');
    await page.evaluate(() => __transporte.audio.alto());
    await estado('lista');
    assert.deepEqual(await page.evaluate(() => {
      const t = __transporte, s = t.audio.leer();
      t.audio.expulsar();
      return [s.indice,s.tiempo,t.urls.size,t.medio.paused,t.medio.hasAttribute('src')];
    }),[0,0,0,true,false]);
    await page.waitForFunction(() => __transporte.ctx.state === 'closed');
    assert.deepEqual(await page.evaluate(async () => {
      const { audio,cinta,urls } = __transporte;
      const obtener = flipSonoEstante.pista;
      let entregar;
      flipSonoEstante.pista = () => new Promise(resolve => { entregar = resolve; });
      try {
        const pendiente = audio.insertar(cinta);
        audio.expulsar();
        entregar(await obtener(cinta,0));
        await pendiente;
        return [audio.leer().estado,urls.size];
      } finally { flipSonoEstante.pista = obtener; }
    }),['vacia',0]);
    assert.deepEqual(errors, []);
    console.log('SONO · un grafo, silencio, diez pausas, rechazo, interrupción, fin y expulsión');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
