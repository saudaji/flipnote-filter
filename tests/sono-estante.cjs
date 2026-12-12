'use strict';
const assert = require('node:assert/strict');
const { launch } = require('./lib/harness.cjs');
const { abrir, onda, elegir } = require('./lib/sono-local.cjs');

(async () => {
  const browser = await launch();
  try {
    const { context, page, errors } = await abrir(browser);
    const uno = onda(), dos = onda(550);
    await elegir(page, [uno, dos]);
    await page.locator('#sonoGuardar').waitFor();
    assert.equal(await page.evaluate(async () => (await flipSonoEstante.lista()).filter(Boolean).length), 0);
    await page.locator('#sonoGuardar').click();
    await page.locator('#sonoPlayer[data-puerta="mano"]').waitFor();
    const resultado = await page.evaluate(async () => {
      const s = flipSonoEstante, mib = 1048576;
      async function rechaza(fn) { try { await fn(); return false; } catch (_) { return true; } }
      const [a] = await s.lista();
      const f = new File([await s.pista(a, 0)], 'copia.wav', {type:'audio/wav'});
      const g = new File([await s.pista(a, 1)], 'otra.wav', {type:'audio/wav'});
      const planes = [];
      for (let i = 2; i <= 6; i++) {
        const p = await s.preparar(i, [f, g]);
        planes.push(p.bytes);
        await s.guardar(p);
      }
      const seis = await s.lista();
      const fuera = await rechaza(() => s.preparar(7, [g]));
      const grande = await rechaza(() => s.preparar(2, [Object.defineProperty(new File([new Uint8Array(8)], 'grande.wav'), 'size', {value: s.limite + 1})]));
      const pasos = [];   // (leer un archivo avisa cuánto va: sube sin retroceder y termina en 1)
      const reemplazo = await s.preparar(2, [g], undefined, x => pasos.push(x));
      const avance = pasos.length > 0 && pasos.every((x, i) => x > 0 && x <= 1 && (!i || x >= pasos[i-1])) && pasos.at(-1) === 1;
      const confirma = await rechaza(() => s.guardar(reemplazo));
      const original = IDBObjectStore.prototype.put;
      let abortos = 0;
      IDBObjectStore.prototype.put = function(...args) {
        const q = original.apply(this, args);
        if (this.name === 'soportes') { abortos++; this.transaction.abort(); }
        return q;
      };
      let aborto;
      try { aborto = await rechaza(() => s.guardar(reemplazo, {reemplazar:true})); }
      finally { IDBObjectStore.prototype.put = original; }
      const intacta = (await s.lista())[1].rev === seis[1].rev;
      const editada = await s.editar(seis[1], 'Lado B', 3, [1,0]);
      const obsoleta = await rechaza(() => s.guardar(reemplazo, {reemplazar:true}));
      const edicion = [editada.titulo, editada.tinta, editada.pistas[0].id === a.pistas[1].id];
      return { planes, cuenta:seis.map(c => c.pistas.length), fuera, grande, confirma,
        abortos, aborto, intacta, obsoleta, edicion, avance };
    });
    assert.deepEqual(resultado, { planes:[0,0,0,0,0], cuenta:[2,2,2,2,2,2], fuera:true,
      grande:true, confirma:true, abortos:1, aborto:true, intacta:true, obsoleta:true,
      edicion:['Lado B',3,true], avance:true });
    await context.setOffline(true);
    // Nueva conexión real sin red. La prueba no depende de que el SW esté integrado.
    const leidas = await page.evaluate(async () => {
      const db = await new Promise((resolve,reject) => {
        const q = indexedDB.open('flip-sono'); q.onsuccess = () => resolve(q.result); q.onerror = () => reject(q.error);
      });
      async function total(tabla) {
        const q = db.transaction(tabla).objectStore(tabla).count();
        return new Promise((resolve,reject) => { q.onsuccess = () => resolve(q.result); q.onerror = () => reject(q.error); });
      }
      const s = flipSonoEstante, lista = await s.lista();
      const antes = [await total('soportes'), await total('pistas')];
      for (const c of lista.slice(1)) await s.quitar(c);
      const audio = await s.pista(lista[0],0);
      const compartida = [audio.size, await total('pistas')];
      const planCompartido = await s.preparar(2,[new File([audio],'compartida.wav')]);
      await s.quitar(lista[0]);
      let cambio = false;
      try { await s.guardar(planCompartido); } catch (e) { cambio = e.message.includes('ESTANTE CAMBIÓ'); }
      const despues = [await total('soportes'),await total('pistas')];
      db.close();
      const file = new File([audio],'tono.wav');
      window.__cupo = 100 * 1048576 + audio.size;
      const justo = await s.preparar(1,[file]);
      window.__cupo--;
      let bloqueada = false;
      try { await s.guardar(justo); } catch (_) { bloqueada = true; }
      const sin = await s.preparar(1,[file]);
      const temporal = await s.guardar(sin,{temporal:true});
      return { antes, compartida, despues, cambio, exacto:justo.motivo, bloqueada, insuficiente:sin.motivo,
        temporal:temporal.temporal, bytes:(await s.pista(temporal,0)).size };
    });
    assert.deepEqual(leidas, { antes:[6,2], compartida:[uno.buffer.length,2], despues:[0,0],
      cambio:true, exacto:'', bloqueada:true, insuficiente:'ESPACIO INSUFICIENTE', temporal:true, bytes:uno.buffer.length });
    assert.deepEqual(errors, []);
    await context.close();
    const denegada = await abrir(browser, { setupContext: ctx => ctx.addInitScript(() => {
      const original = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function(nombre, ...args) {
        if (nombre === 'flip-sono') throw new DOMException('base denegada','SecurityError');
        return original.call(this,nombre,...args);
      };
    }) });
    await elegir(denegada.page, [uno]);
    await denegada.page.locator('#sonoTemporal').waitFor();
    assert.match(await denegada.page.locator('#sonoEstante').innerText(), /SIN BASE LOCAL/);
    assert.equal(await denegada.page.locator('#sonoGuardar').count(), 0);
    await denegada.page.locator('#sonoTemporal').click();
    await denegada.page.locator('#sonoPlayer[data-puerta="mano"]').waitFor();
    assert.equal(await denegada.page.evaluate(async()=> (await flipSonoEstante.lista())[0].temporal),true);
    assert.deepEqual(denegada.errors, []);
    console.log('SONO · seis lugares, copia atómica, contenido compartido, cuota y sesión');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
