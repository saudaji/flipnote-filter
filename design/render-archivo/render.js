import { isAac, makeHeader, readMp4 } from './mp4.js';

const pause = () => new Promise(resolve => setTimeout(resolve, 0));
const memoryLimit = 96 * 1024 * 1024;
const sampleLimit = 16 * 1024 * 1024;

export async function openVideo(file) {
  if (typeof VideoDecoder !== 'function') throw Error('Este navegador no ofrece WebCodecs para esta página. Sigue disponible el flujo actual de FLIP.');
  const input = await readMp4(file);
  const decode = { codec: input.codec, codedWidth: input.width, codedHeight: input.height, description: input.description };
  if (!(await VideoDecoder.isConfigSupported(decode)).supported) throw Error(`Este navegador no decodifica ${input.codec} con WebCodecs`);
  return { ...input, decode };
}

function presentation(input) {
  const { pts, delta, video } = input;
  const order = Array.from(pts.keys()).sort((a, b) => pts[a] - pts[b]);
  const micros = ticks => Math.round(ticks * 1e6 / video.scale);
  const frames = order.map((index, i) => {
    const stamp = pts[index];
    const duration = i + 1 < order.length ? pts[order[i + 1]] - stamp : delta[index];
    if (!(duration > 0)) throw Error('Hay tiempos de presentación duplicados en este clip');
    return { pts: stamp, duration, timestamp: micros(stamp), length: micros(stamp + duration) - micros(stamp) };
  });
  const byTimestamp = new Map(frames.map(frame => [frame.timestamp, frame]));
  return { frames, byTimestamp, micros };
}

async function storage(handle) {
  if (!handle) {
    const parts = [];
    let size = 0;
    return {
      async add(bytes) {
        size += bytes.length;
        if (size > memoryLimit) throw Error('El búfer llegó a 96 MiB. Elige «Guardar directo a disco».');
        parts.push(bytes);
      },
      async finish(header, sound) { return new Blob([...header, ...parts, ...sound], { type: 'video/mp4' }); },
      async close() { parts.length = 0; },
    };
  }
  const root = await navigator.storage.getDirectory();
  const name = `render-archivo-${crypto.randomUUID()}.tmp`;
  const file = await root.getFileHandle(name, { create: true });
  let stage, dest;
  try { stage = await file.createWritable(); }
  catch (error) { await root.removeEntry(name); throw error; }
  return {
    add: bytes => stage.write(bytes),
    async finish(header, sound, signal) {
      await stage.close();
      stage = null;
      signal.throwIfAborted();
      dest = await handle.createWritable();
      for (const part of header) await dest.write(part);
      for (const part of [await file.getFile(), ...sound]) {
        for await (const bytes of part.stream()) {
          signal.throwIfAborted();
          await dest.write(bytes);
        }
      }
      signal.throwIfAborted();
      await dest.close();
      dest = null;
      return null;
    },
    async close() {
      try {
        if (stage) await stage.abort();
        if (dest) await dest.abort();
      } finally { await root.removeEntry(name); }
    },
  };
}

function encoderConfig(input) {
  const { width, height, video, duration } = input;
  return {
    codec: width * height > 1920 * 1088 ? 'avc1.640034' : 'avc1.64002A',
    width, height,
    framerate: video.count / duration,
    bitrate: Math.ceil(Math.max(25_000_000, video.total * 8 / duration * 2)),
    bitrateMode: 'constant',
    latencyMode: 'realtime',
    avc: { format: 'avc' },
  };
}

export async function renderFile(input, { paint, handle, signal, progress = () => {} }) {
  const { file, video, audio, width, height } = input;
  if (audio && !isAac(audio)) throw Error('El prototipo solo conserva AAC de MP4/MOV. La conversión de otros códecs queda para la fase 2');
  if (audio && audio.total > memoryLimit && !handle) throw Error('Elige «Guardar directo a disco» para una pista de audio larga.');
  if (width % 2 || height % 2) throw Error('El exportador AVC de esta fase necesita dimensiones pares');
  const config = encoderConfig(input);
  if (typeof VideoEncoder !== 'function' || !(await VideoEncoder.isConfigSupported(config)).supported) throw Error('No hay un codificador AVC compatible para estas medidas');
  const { frames, byTimestamp, micros } = presentation(input);
  const output = await storage(handle);
  const start = performance.now();
  let failure, avc, queue = Promise.resolve(), pendingWrites = 0, drawn = 0;
  const pictures = [];
  const fail = error => { failure ||= error; };
  const check = () => { signal.throwIfAborted(); if (failure) throw failure; };
  const encoder = new VideoEncoder({
    error: fail,
    output(chunk, metadata) {
      try {
        if (failure || signal.aborted) return;
        const frame = frames[pictures.length];
        if (!frame || frame.timestamp !== chunk.timestamp) throw Error('El codificador cambió el orden o la cuenta de cuadros');
        if (metadata.decoderConfig?.description) {
          const description = new Uint8Array(metadata.decoderConfig.description);
          if (avc && (avc.length !== description.length || avc.some((byte, i) => byte !== description[i]))) throw Error('El codificador cambió la descripción AVC');
          avc ||= description;
        }
        const bytes = new Uint8Array(chunk.byteLength);
        chunk.copyTo(bytes);
        pictures.push({ ...frame, size: bytes.length, key: chunk.type === 'key' });
        pendingWrites++;
        queue = queue.then(() => { check(); return output.add(bytes); }).catch(fail).finally(() => pendingWrites--);
        const seconds = (performance.now() - start) / 1000;
        progress(pictures.length, video.count, seconds * (video.count - pictures.length) / pictures.length);
      } catch (error) { fail(error); }
    },
  });
  const decoder = new VideoDecoder({
    error: fail,
    output(frame) {
      let filtered;
      try {
        if (failure || signal.aborted) return;
        const time = byTimestamp.get(frame.timestamp);
        if (!time || frames[drawn] !== time) throw Error('El decodificador cambió el orden o la cuenta de cuadros');
        if (paint) {
          const source = paint(frame, width, height, (frame.timestamp - frames[0].timestamp) / 1000);
          filtered = new VideoFrame(source, { timestamp: time.timestamp, duration: time.length });
        }
        encoder.encode(filtered || frame, { keyFrame: drawn % Math.max(1, Math.round(config.framerate * 2)) === 0 });
        drawn++;
      } catch (error) { fail(error); }
      finally { filtered?.close(); frame.close(); }
    },
  });
  const cancel = () => {
    if (decoder.state !== 'closed') decoder.close();
    if (encoder.state !== 'closed') encoder.close();
  };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    check();
    decoder.configure(input.decode);
    encoder.configure(config);
    for (let i = 0; i < video.count; i++) {
      check();
      while (decoder.decodeQueueSize >= 6 || encoder.encodeQueueSize >= 6 || pendingWrites >= 6) { check(); await pause(); }
      const size = video.sizes[i], at = video.positions[i];
      if (size > sampleLimit) throw Error('Un cuadro comprimido excede el tope de 16 MiB');
      const data = await file.slice(at, at + size).arrayBuffer();
      check();
      decoder.decode(new EncodedVideoChunk({ type: !input.keys || input.keys.has(i + 1) ? 'key' : 'delta',
        timestamp: micros(input.pts[i]), duration: micros(input.delta[i]), data }));
      if (i % 6 === 5) await pause();
    }
    await decoder.flush();
    check();
    await encoder.flush();
    await queue;
    check();
    if (!avc || drawn !== video.count || pictures.length !== video.count) throw Error('Faltan cuadros o la cabecera AVC');
    const sound = audio ? audio.spans.map(({ at, end }) => file.slice(at, end)) : [];
    const blob = await output.finish(makeHeader(input, pictures, avc), sound, signal);
    return { blob, frames: pictures.length, seconds: (performance.now() - start) / 1000, bitrate: pictures.reduce((n, frame) => n + frame.size * 8, 0) / input.duration };
  } finally {
    signal.removeEventListener('abort', cancel);
    cancel();
    await queue;
    await output.close();
  }
}
