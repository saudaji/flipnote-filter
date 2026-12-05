import { audioConfig, mediaDeltas, toMovieTime } from './mp4.js';

const reactive = new Set(['MATRIZ', 'TESELA', 'CHISPA', 'BRASA', 'GUSANO', 'ESPECTRO', 'CONSOLA']);
const silence = Object.freeze({ bass: 0, mid: 0, treble: 0, beat: 0, beats: 0 });
const interval = 20;
const gap = () => new Promise(resolve => setTimeout(resolve, 0));

export async function audioFor(input, family, signal) {
  const track = input.audio;
  if (!track || !reactive.has(family)) return () => silence;
  const config = audioConfig(track);
  if (!config || typeof AudioDecoder !== 'function' || !(await AudioDecoder.isConfigSupported(config)).supported) {
    throw Error('Este navegador no puede analizar el audio para esta cámara');
  }
  const movieTime = toMovieTime(input, track);
  const deltas = mediaDeltas(track);
  const slots = Math.ceil(input.duration * 1000 / interval) + 2;
  if (slots > 1_000_000) throw Error('El clip es demasiado largo para el análisis de audio');
  const energy = new Float64Array(slots * 3);
  const mass = new Uint32Array(slots);
  const low = [], high = [];
  let error;
  const decoder = new AudioDecoder({
    error: reason => { error = reason; },
    output(data) {
      try {
        const samples = new Float32Array(data.numberOfFrames);
        const start = movieTime(data.timestamp * track.scale / 1e6);
        const msPerSample = 1000 / data.sampleRate;
        const lowAlpha = 1 - Math.exp(-2 * Math.PI * 170 / data.sampleRate);
        const highAlpha = 1 - Math.exp(-2 * Math.PI * 2200 / data.sampleRate);
        for (let channel = 0; channel < data.numberOfChannels; channel++) {
          data.copyTo(samples, { planeIndex: channel, format: 'f32-planar' });
          let bass = low[channel] || 0, total = high[channel] || 0;
          for (let i = 0; i < samples.length; i++) {
            const sample = samples[i];
            bass += (sample - bass) * lowAlpha;
            total += (sample - total) * highAlpha;
            const slot = Math.floor((start + i * msPerSample) / interval);
            if (slot < 0 || slot >= slots) continue;
            energy[slot * 3] += bass ** 2;
            energy[slot * 3 + 1] += (total - bass) ** 2;
            energy[slot * 3 + 2] += (sample - total) ** 2;
            mass[slot]++;
          }
          low[channel] = bass;
          high[channel] = total;
        }
      } catch (reason) { error = reason; }
      finally { data.close(); }
    },
  });
  const cancel = () => { if (decoder.state !== 'closed') decoder.close(); };
  const check = () => { signal.throwIfAborted(); if (error) throw error; };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    check();
    decoder.configure(config);
    let pts = track.start || 0;
    for (let i = 0; i < track.count; i++) {
      check();
      while (decoder.decodeQueueSize >= 8) { await gap(); check(); }
      const at = track.positions[i];
      const data = await input.file.slice(at, at + track.sizes[i]).arrayBuffer();
      check();
      const timestamp = Math.round(pts * 1e6 / track.scale);
      pts += deltas[i];
      decoder.decode(new EncodedAudioChunk({ type: 'key', timestamp, duration: Math.round(pts * 1e6 / track.scale) - timestamp, data }));
      if (i % 24 === 23) await gap();
    }
    await decoder.flush();
    check();
  } finally {
    signal.removeEventListener('abort', cancel);
    cancel();
  }

  const level = new Float32Array(slots * 5);
  let beatAt = -20, beats = 0, baseline = 0, previous = 0;
  for (let i = 0; i < slots; i++) {
    const at = i * 5;
    for (let b = 0; b < 3; b++) {
      const value = Math.min(1, Math.sqrt(energy[i * 3 + b] / (mass[i] || 1)) * [4, 4, 8][b]);
      level[at + b] = Math.max(value, i ? level[at - 5 + b] * .86 : 0);
    }
    const bass = level[at];
    if (i - beatAt >= 10 && bass > .12 && bass - previous > .055 && bass > baseline * 1.35) { beatAt = i; beats++; }
    baseline += (bass - baseline) * .075;
    previous = bass;
    level[at + 3] = beats ? Math.exp(-(i - beatAt) * interval / 95) : 0;
    level[at + 4] = beats;
  }
  return time => {
    const slot = Math.floor(time / interval);
    if (slot < 0 || slot >= slots) return silence;
    const at = slot * 5;
    return { bass: level[at], mid: level[at + 1], treble: level[at + 2], beat: level[at + 3], beats: level[at + 4] };
  };
}
