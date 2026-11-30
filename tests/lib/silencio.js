// Las pruebas no suenan: todo lo que una página conecte a la salida de sonido pasa antes por una
// ganancia a cero. El grafo sigue corriendo igual (los analizadores y el grabador no notan nada);
// solo se callan las bocinas de quien trabaja al lado. En Chromium además va --mute-audio.
(() => {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC || !window.AudioNode || AudioNode.prototype.__flipSilencio) return;
  const connect = AudioNode.prototype.connect, mudos = new WeakMap();
  AudioNode.prototype.__flipSilencio = true;
  AudioNode.prototype.connect = function (target, ...rest) {
    try {
      if (target && target === this.context.destination && !this.__flipMudo) {
        let mudo = mudos.get(this.context);
        if (!mudo) { mudo = this.context.createGain(); mudo.gain.value = 0; mudo.__flipMudo = true; mudos.set(this.context, mudo); connect.call(mudo, this.context.destination); }
        connect.call(this, mudo, ...rest);
        return target;
      }
    } catch (_) {}
    return connect.call(this, target, ...rest);
  };
})();
