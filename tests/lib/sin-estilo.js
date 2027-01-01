// Solo para pruebas: deja la página sin SOBRIO, PASTEL ni CONFETI encima. Esas tres hojas se montan sobre una capa base
// (carcasa, texturas horneadas, mascota animada) que ya no se ofrece como estilo (v180) pero sigue debajo de todo, y que
// unas cuantas pruebas miden directamente.
(() => {
  const quita = () => { const r = document.documentElement; if (r && r.dataset.estilo && r.dataset.estilo !== 'base') { r.dataset.estilo = 'base'; delete r.dataset.tono; } };
  const arranca = () => { quita(); new MutationObserver(quita).observe(document.documentElement, { attributes: true, attributeFilter: ['data-estilo'] }); };
  if (document.documentElement) arranca(); else new MutationObserver((_, o) => { if (document.documentElement) { o.disconnect(); arranca(); } }).observe(document, { childList: true });
})();
