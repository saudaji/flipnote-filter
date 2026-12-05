import { audioSourceConfig, mediaDeltas } from './mp4.js';

const yieldTurn = () => new Promise(resolve => setTimeout(resolve, 0));

export async function aacPlan(track) {
  if (typeof AudioEncoder !== 'function') throw Error('Este navegador no tiene codificador AAC. Puedes usar la exportación anterior de FLIP.');
  const from = track.pcm || audioSourceConfig(track);
  if (!from || !from.numberOfChannels || !from.sampleRate || from.sampleRate > 65535) {
    throw Error('Este formato de audio queda en la exportación anterior de FLIP.');
  }
  if (!track.pcm && (typeof AudioDecoder !== 'function' || !(await AudioDecoder.isConfigSupported(from)).supported)) {
    throw Error('Este navegador no decodifica la pista de audio. Puedes usar la exportación anterior de FLIP.');
  }
  for (const [bitrate, bitrateMode] of [[224000,'constant'],[224000,'variable'],[192000,'variable']]) {
    const config = { codec: 'mp4a.40.2', bitrate, bitrateMode, aac: { format: 'aac' },
      sampleRate: from.sampleRate, numberOfChannels: from.numberOfChannels };
    if ((await AudioEncoder.isConfigSupported(config)).supported) return { config, from };
  }
  throw Error('Este navegador no ofrece AAC a 192 kb/s para esta pista. Puedes usar la exportación anterior de FLIP.');
}

function linearSamples(buffer, { bits, little, float, unsigned }) {
  const v = new DataView(buffer), bytes = bits / 8;
  const samples = new Float32Array(buffer.byteLength / bytes);
  const bias = 2 ** (bits - 1);
  for (let i = 0, p = 0; i < samples.length; i++, p += bytes) {
    if (float) {
      samples[i] = bits === 32 ? v.getFloat32(p, little) : v.getFloat64(p, little);
      continue;
    }
    let n;
    if (bits === 8) n = v.getUint8(p);
    else if (bits === 16) n = v.getUint16(p, little);
    else if (bits === 24) n = little ? v.getUint16(p, true) + v.getUint8(p + 2) * 65536 : v.getUint8(p) * 65536 + v.getUint16(p + 1);
    else n = v.getUint32(p, little);
    if (unsigned) n -= bias;
    else if (n >= bias) n -= 2 * bias;
    samples[i] = n / bias;
  }
  return samples;
}

const delays = new Map();

// Algunos codificadores mantienen el PTS de entrada aunque antepongan muestras.
// Una señal breve revela el desfase del códec y se reutiliza para ese formato.
async function measureDelay(config) {
  const { sampleRate, numberOfChannels } = config;
  const count = 8192, start = 2048, length = 512;
  const wave = Float32Array.from({ length }, (_, i) =>
    Math.sin(i * .17 + i * i * .00019) * Math.sin(Math.PI * i / length) * .8);
  const input = new Float32Array(count * numberOfChannels);
  for (let i = 0; i < length; i++) input.fill(wave[i], (start + i) * numberOfChannels, (start + i + 1) * numberOfChannels);
  let failure, description;
  const packets = [];
  const encoder = new AudioEncoder({ error: e => { failure = e; }, output(chunk, meta) {
    description ||= meta.decoderConfig?.description;
    packets.push(chunk);
  } });
  try {
    encoder.configure(config);
    const data = new AudioData({ format: 'f32', sampleRate, numberOfChannels, numberOfFrames: count, timestamp: 0, data: input });
    try { encoder.encode(data); } finally { data.close(); }
    await encoder.flush();
    if (failure || !description || !packets.length) throw failure || Error('No se pudo calibrar el inicio de AAC');
  } finally { if (encoder.state !== 'closed') encoder.close(); }
  const first = Math.round(-packets[0].timestamp * sampleRate / 1e6);
  if (first > 0) return first;
  if (typeof AudioDecoder !== 'function') throw Error('No se pudo medir el retardo de AAC en este navegador');
  const decoded = new Float32Array(count * 2);
  let used = 0;
  const decoder = new AudioDecoder({ error: e => { failure = e; }, output(data) {
    try {
      const length = Math.min(data.numberOfFrames, decoded.length - used);
      if (length) data.copyTo(decoded.subarray(used,used + length), { planeIndex: 0, format: 'f32-planar', frameCount: length });
      used += length;
    } finally { data.close(); }
  } });
  try {
    decoder.configure({ codec: config.codec, sampleRate, numberOfChannels, description });
    for (const packet of packets) decoder.decode(packet);
    await decoder.flush();
    if (failure) throw failure;
  } finally { if (decoder.state !== 'closed') decoder.close(); }
  let best = -Infinity, delay = 0;
  for (let offset = 0; offset <= Math.min(4096,used-start-length); offset++) {
    let score = 0;
    for (let i = 0; i < length; i++) score += wave[i] * decoded[start + offset + i];
    if (score > best) { best = score; delay = offset; }
  }
  if (!(best > 1)) throw Error('No se pudo alinear el audio AAC con el original');
  return delay;
}

function encoderDelay(config) {
  const key = JSON.stringify(config);
  if (!delays.has(key)) {
    delays.set(key,measureDelay(config).catch(error => { delays.delete(key); throw error; }));
  }
  return delays.get(key);
}

export async function encodeAac(input, plan, signal, write) {
  const track = input.audio, { config, from } = plan;
  const { sampleRate, numberOfChannels } = config;
  const micros = sample => Math.round(sample * 1e6 / sampleRate);
  let failure, description, firstOut, firstIn, total = 0, duration = 0, sourceFrames = 0;
  let queue = Promise.resolve(), pending = 0, decoder;
  const frames = [];
  const fail = reason => { failure ||= reason; };
  const check = () => { signal.throwIfAborted(); if (failure) throw failure; };
  const encoder = new AudioEncoder({
    error: fail,
    output(chunk, meta) {
      try {
        if (signal.aborted || failure) return;
        if (meta.decoderConfig?.description) {
          const next = new Uint8Array(meta.decoderConfig.description);
          if (description && (description.length !== next.length || description.some((x,i)=>x!==next[i]))) {
            throw Error('El codificador cambió la configuración AAC');
          }
          description ||= next;
        }
        firstOut ??= chunk.timestamp;
        const samples = chunk.duration == null ? 1024 : Math.round(chunk.duration * sampleRate / 1e6);
        if (!samples || Math.abs(chunk.timestamp - firstOut - micros(duration)) > 2) throw Error('El codificador AAC cambió la continuidad del audio');
        const bytes = new Uint8Array(chunk.byteLength);
        chunk.copyTo(bytes);
        frames.push({ duration: samples, size: bytes.length });
        total += bytes.length;
        duration += samples;
        pending++;
        queue = queue.then(() => { check(); return write(bytes); }).catch(fail).finally(() => pending--);
      } catch (reason) { fail(reason); }
    },
  });
  const cancel = () => {
    if (decoder && decoder.state !== 'closed') decoder.close();
    if (encoder.state !== 'closed') encoder.close();
  };
  signal.addEventListener('abort', cancel, { once: true });
  const ingest = data => {
    try {
      if (failure || signal.aborted) return;
      if (data.numberOfChannels !== numberOfChannels || data.sampleRate !== sampleRate) throw Error('La pista cambia de formato durante el clip');
      firstIn ??= data.timestamp;
      sourceFrames += data.numberOfFrames;
      encoder.encode(data);
    } catch (reason) { fail(reason); }
    finally { data.close(); }
  };
  const drain = async () => {
    check();
    while (pending >= 8 || encoder.encodeQueueSize >= 8 || decoder?.decodeQueueSize >= 8) {
      await yieldTurn();
      check();
    }
  };
  try {
    check();
    encoder.configure(config);
    if (track.pcm && track.spans) {
      const stride = numberOfChannels * from.bits / 8;
      const block = 4096 * stride;
      for (const { at, end } of track.spans) {
        if ((end - at) % stride) throw Error('Una muestra PCM no termina en un cuadro de audio completo');
        for (let p = at; p < end; p += block) {
          await drain();
          const buffer = await input.file.slice(p, Math.min(p + block, end)).arrayBuffer();
          check();
          ingest(new AudioData({ format: 'f32', sampleRate, numberOfChannels, numberOfFrames: buffer.byteLength / stride,
            timestamp: micros(sourceFrames), data: linearSamples(buffer, from) }));
        }
      }
    } else {
      decoder = new AudioDecoder({ error: fail, output: ingest });
      decoder.configure(from);
      const delta = mediaDeltas(track);
      let pts = track.start || 0;
      for (let i = 0; i < track.count; i++) {
        await drain();
        const at = track.positions[i];
        const data = await input.file.slice(at, at + track.sizes[i]).arrayBuffer();
        check();
        const microsAt = tick => Math.round(tick * 1e6 / track.scale);
        const timestamp = microsAt(pts);
        pts += delta[i];
        decoder.decode(new EncodedAudioChunk({ type: 'key', timestamp, duration: microsAt(pts) - timestamp, data }));
      }
      await decoder.flush();
    }
    check();
    await encoder.flush();
    await queue;
    check();
    if (!description || !frames.length) throw Error('El codificador no devolvió una pista AAC');
    const reported = Math.max(0, Math.round((firstIn - firstOut) * sampleRate / 1e6));
    const priming = reported || await encoderDelay(config);
    check();
    const leadingSeconds = firstIn / 1e6 - (track.start || 0) / track.scale;
    return { config, description, frames, total, duration, sourceFrames, leadingSeconds, priming };
  } finally {
    signal.removeEventListener('abort', cancel);
    cancel();
    await queue;
  }
}
