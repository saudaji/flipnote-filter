// Solo para el banco: sirve en memoria una segunda función que difiere de fit()
// exactamente en la preparación que se está contrastando. No cambia el archivo
// servido a la app ni el resultado guardado por el aprendiz.
'use strict';
function once(code, from, to) {
  if (code.split(from).length !== 2) throw Error('Cambió la base del experimento: ' + from);
  return code.replace(from, to);
}
function instrument(source) {
  const start=source.indexOf('  function fit(look,');
  const end=source.indexOf('\n  }\n',start)+4;
  if(start<0 || end<=start) throw Error('No se encontró fit v149');
  let corrected=once(source.slice(start,end),'function fit(', 'function fitCorregido(');
  corrected=once(corrected,'halve(bare || all.canvas, 16)', 'halve(bare || all.canvas, 64)');
  corrected=once(corrected,'(patterned ? 8 : 16)', '(patterned ? 8 : 96)');
  corrected=once(corrected,'toLab(softData[p], softData[p + 1], softData[p + 2], tmp, 0); cropL[i]',
    'toLab(cropPixels[p], cropPixels[p + 1], cropPixels[p + 2], tmp, 0); cropL[i]');
  corrected=once(corrected,'    const softData =', '    const cropPixels = crop.ctx.getImageData(0, 0, n, n).data;\n    const softData =');
  corrected=once(corrected,'seed: 0.37, plain: true', 'seed: 0.37');
  corrected=once(corrected,'draw({ ...candidate, soft: 0 }, allSoft.canvas','draw(candidate, allSoft.canvas');
  const call='look = fit(look, fineCanvas.canvas, span, ref.canvas, undefined, bare && bare.canvas);';
  const instrumented=once(source,call, 'const seedFit = look;\n    '+call+
    "\n    Object.defineProperty(look, '_ensayoFit', {value: () => fitCorregido(seedFit, fineCanvas.canvas, span, ref.canvas, undefined, bare && bare.canvas).score});");
  return once(instrumented,source.slice(start,end),source.slice(start,end)+'\n'+corrected);
}
module.exports = browser => ({
  async newContext(options) {
    const context=await browser.newContext({...options, serviceWorkers:'block'});
    await context.route('**/clon.js',async route=>{
      const response=await route.fetch();
      await route.fulfill({response,body:instrument(await response.text())});
    });
    return context;
  },
});
