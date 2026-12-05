import { isAac, makeHeader, readMp4, toMovieTime } from './mp4.js';
import { aacPlan, encodeAac } from './aac.js';

const pause = () => new Promise(resolve => setTimeout(resolve, 0));
const memoryLimit = 256 * 1024 * 1024;
const sampleLimit = 16 * 1024 * 1024;

export async function openVideo(file) {
  if (typeof VideoDecoder !== 'function') throw Error('Este navegador no ofrece WebCodecs para esta página. Sigue disponible el flujo actual de FLIP.');
  const input = await readMp4(file);
  const transcode = input.audio && !isAac(input.audio) ? await aacPlan(input.audio) : null;
  const decode = { codec: input.codec, codedWidth: input.width, codedHeight: input.height, description: input.description };
  // En SD sin etiqueta, explicitar la matriz 601 evita que el codificador de
  // plataforma convierta las muestras como si la matriz de origen fuera 709.
  if (!input.taggedColour && Math.min(input.width,input.height) <= 576 && Math.max(input.width,input.height) <= 1024) {
    decode.colorSpace = { matrix: 'smpte170m', primaries: 'bt709', transfer: 'bt709', fullRange: false };
  }
  if (!(await VideoDecoder.isConfigSupported(decode)).supported) throw Error(`Este navegador no decodifica ${input.codec} con WebCodecs`);
  return { ...input, decode, transcode };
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
        if (size > memoryLimit) throw Error(`El búfer llegó a ${memoryLimit / 1024 ** 2} MiB. Elige «Guardar directo a disco».`);
        parts.push(bytes);
      },
      async finish(header, sound) { return new Blob([...header, ...parts, ...sound], { type: 'video/mp4' }); },
      async snapshot() { return parts; },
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
    async snapshot() {
      if (stage) { await stage.close(); stage = null; }
      return [await file.getFile()];
    },
    async finish(header, sound, signal) {
      const picture = await this.snapshot();
      signal.throwIfAborted();
      dest = await handle.createWritable();
      for (const part of header) await dest.write(part);
      for (const part of [...picture, ...sound]) {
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

export function outputSize(input, family) {
  if (family !== 'FILM' || Math.max(input.width,input.height) <= 2560) return null;
  const ratio = 2560 / Math.max(input.width,input.height);
  return { width: Math.max(2, Math.floor(input.width * ratio / 2) * 2),
    height: Math.max(2, Math.floor(input.height * ratio / 2) * 2) };
}

function encoderConfig(input, size) {
  const { width, height } = size || input;
  const framerate = input.video.count / input.duration;
  return {
    codec: 'avc1.640033',
    width, height, framerate,
    bitrate: Math.ceil(Math.max(12_000_000, input.video.total * 8 / input.duration, width * height * framerate * 1.35)),
    bitrateMode: 'variable',
    latencyMode: 'realtime',
    avc: { format: 'avc' },
  };
}

export async function renderFile(input, { paint, handle, signal, size, reference, configReport, progress = () => {} }) {
  const { file, video, audio } = input;
  const { width, height } = size || input;
  if (audio && audio.total > memoryLimit && !input.transcode && !handle) throw Error('Elige «Guardar directo a disco» para una pista de audio larga.');
  if (width % 2 || height % 2) throw Error('El codificador AVC no admite estas dimensiones impares');
  const config = encoderConfig(input,size);
  if (typeof VideoEncoder !== 'function' || !(await VideoEncoder.isConfigSupported(config)).supported) throw Error('No hay un codificador AVC compatible para estas medidas');
  configReport?.(config);
  const { frames, byTimestamp, micros } = presentation(input);
  const movieTime = toMovieTime(input, video);
  const output = await storage(handle);
  const start = performance.now();
  let failure, avc, queue = Promise.resolve(), pendingWrites = 0, drawn = 0, soundStage, recoded;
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
  let recordingReferences = 0;
  const decoder = new VideoDecoder({
    error: fail,
    output(frame) {
      let filtered;
      try {
        if (failure || signal.aborted) return;
        const time = byTimestamp.get(frame.timestamp);
        if (!time || frames[drawn] !== time) throw Error('El decodificador cambió el orden o la cuenta de cuadros');
        if (paint) {
          const source = paint(frame, width, height, (frame.timestamp - frames[0].timestamp) / 1000, movieTime(time.pts));
          filtered = new VideoFrame(source, { timestamp: time.timestamp, duration: time.length });
        }
        if (reference) {
          const copy = (filtered || frame).clone();
          recordingReferences++;
          queue = queue.then(() => { check(); return reference(copy, time); }).catch(fail).finally(() => {
            copy.close();
            recordingReferences--;
          });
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
    if (input.transcode) {
      soundStage = await storage(handle);
      recoded = await encodeAac(input, input.transcode, signal, bytes => soundStage.add(bytes));
      check();
    }
    decoder.configure(input.decode);
    encoder.configure(config);
    for (let i = 0; i < video.count; i++) {
      check();
      while (decoder.decodeQueueSize >= 6 || encoder.encodeQueueSize >= 6 || pendingWrites >= 6 || recordingReferences >= 6) { check(); await pause(); }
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
    const sound = soundStage ? await soundStage.snapshot() : audio ? audio.spans.map(({ at, end }) => file.slice(at, end)) : [];
    const blob = await output.finish(makeHeader(input, pictures, avc, recoded, size), sound, signal);
    return { blob, frames: pictures.length, requestedBitrate: config.bitrate, seconds: (performance.now() - start) / 1000, bitrate: pictures.reduce((n, frame) => n + frame.size * 8, 0) / input.duration };
  } finally {
    signal.removeEventListener('abort', cancel);
    cancel();
    await queue;
    try { await output.close(); }
    finally { await soundStage?.close(); }
  }
}


export async function readFrame(input, seconds, signal) {
  const { frames, micros } = presentation(input), { video } = input;
  const movieTime = toMovieTime(input, video);
  let lower = 0, upper = frames.length - 1;
  while (lower < upper) {
    const middle = (lower + upper + 1) >>> 1;
    if (movieTime(frames[middle].pts) <= seconds * 1000) lower = middle;
    else upper = middle - 1;
  }
  const target = frames[lower];
  let seek = input.pts.indexOf(target.pts);
  while (seek > 0 && input.keys && !input.keys.has(seek + 1)) seek--;
  let failure, found;
  const decoder = new VideoDecoder({
    error(reason) { failure = reason; },
    output(frame) {
      if (frame.timestamp === target.timestamp && !found) found = frame;
      else frame.close();
    },
  });
  const cancel = () => { if (decoder.state !== 'closed') decoder.close(); };
  const check = () => { signal.throwIfAborted(); if (failure) throw failure; };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    check();
    decoder.configure(input.decode);
    const limit = Math.min(video.count, Math.max(seek + 1, input.pts.indexOf(target.pts) + 16));
    for (let i = seek; i < limit && !found; i++) {
      while (decoder.decodeQueueSize >= 6) { await pause(); check(); }
      const size = video.sizes[i], at = video.positions[i];
      if (size > sampleLimit) throw Error('Un cuadro comprimido excede el tope de 16 MiB');
      const data = await input.file.slice(at, at + size).arrayBuffer();
      check();
      decoder.decode(new EncodedVideoChunk({ type: !input.keys || input.keys.has(i + 1) ? 'key' : 'delta',
        timestamp: micros(input.pts[i]), duration: micros(input.delta[i]), data }));
    }
    await decoder.flush();
    check();
    if (!found) throw Error('No se pudo leer el cuadro para la vista previa');
    const result = { frame: found, time: movieTime(target.pts), elapsed: (target.timestamp - frames[0].timestamp) / 1000 };
    found = null;
    return result;
  } finally {
    signal.removeEventListener('abort', cancel);
    cancel();
    found?.close();
  }
}
