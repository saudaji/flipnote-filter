import { openVideo, outputSize, readFrame, renderFile } from './render.js';
import { audioFor } from './audio.js';

const MOTOR = new URL('../index.html', import.meta.url);

export function settingsFrom(storage) {
  const result = Object.create(null);
  try { for (let i = 0; i < storage.length; i++) { const key = storage.key(i); result[key] = storage.getItem(key); } } catch (_) {}
  return result;
}

export function makeMotor(host, settings, seed, signal) {
  signal.throwIfAborted();
  const frame = document.createElement('iframe');
  frame.hidden = true;
  frame.title = 'Motor de cámara para archivos';
  frame.dataset.archivoMotor = '';
  frame.allow = "camera 'none'; microphone 'none'; accelerometer 'none'; gyroscope 'none'";
  frame.archivoAjustes = settings;
  frame.archivoSemilla = seed;
  frame.src = MOTOR;
  const api = new Promise((resolve, reject) => {
    const settle = (fn, value) => {
      clearInterval(poll);
      clearTimeout(timeout);
      signal.removeEventListener('abort', cancel);
      fn(value);
    };
    const cancel = () => settle(reject, signal.reason);
    const poll = setInterval(() => {
      const ready = frame.contentWindow?.flipArchivoMotor;
      if (ready) settle(resolve, ready);
    }, 25);
    const timeout = setTimeout(() => settle(reject, Error('No pudo arrancar el motor de cámara de FLIP')), 10000);
    signal.addEventListener('abort', cancel, { once: true });
  });
  host.append(frame);
  return { frame, api, close() {
    frame.contentWindow?.flipArchivoMotor?.close();
    frame.remove();
  } };
}

function uprightPainter(camera, input, levels, size) {
  const turns = input.rotation;
  const {width,height} = size || input;
  const swapped = Math.abs(turns) % 2 === 1;
  const displayW = swapped ? height : width, displayH = swapped ? width : height;
  const stamp = input.file.lastModified;
  camera.prepare(displayW, displayH, input.file.size % 2 ** 32);
  if (!turns) return (frame, w, h, time, pts) => camera.paint(frame, w, h, time, levels(pts), stamp);
  const make = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  const sensor = make(displayW, displayH), output = make(width,height);
  const toScreen = sensor.getContext('2d', { alpha: false }), toTrack = output.getContext('2d', { alpha: false });
  const rotate = (ctx, canvas, angle, w, h, frame) => {
    ctx.setTransform(1, 0, 0, 1, canvas.width / 2, canvas.height / 2);
    ctx.rotate(angle * Math.PI / 2);
    ctx.drawImage(frame, -w / 2, -h / 2, w, h);
  };
  return (frame, w, h, time, pts) => {
    rotate(toScreen, sensor, turns, w, h, frame);
    const painted = camera.paint(sensor, displayW, displayH, time, levels(pts), stamp);
    rotate(toTrack, output, -turns, displayW, displayH, painted);
    return output;
  };
}

export async function renderWithLook(input, look, { host = document.body, stored = settingsFrom(localStorage),
  controls = [], signal, handle, progress, reference, configReport }) {
  let motor, paint;
  const size = outputSize(input, look.family);
  try {
    if (look.family !== 'none') {
      motor = makeMotor(host, stored, input.file.size, signal);
      const camera = await motor.api;
      if (!camera.choose(look.family, look.variant)) throw Error('Esta cámara todavía se graba, no se renderiza');
      for (const { key, value } of controls) camera.change(key, value);
      const bands = await audioFor(input, look.family, signal);
      paint = uprightPainter(camera, input, bands, size);
    }
    return await renderFile(input, { paint, size, signal, handle, progress, reference, configReport });
  } finally { motor?.close(); }
}

export async function archiveSession(file) {
  const input = await openVideo(file);
  const stored = settingsFrom(localStorage);
  let task, last, state = null;
  const cameraDefaults = { family: 'DSI', variant: 'STD' };
  async function execute(work) {
    if (task) throw Error('Hay una operación de archivo en curso');
    task = new AbortController();
    try { return await work(task.signal); }
    finally { task = null; }
  }
  return {
    info: Object.freeze({ width: input.width, height: input.height, rotation: input.rotation,
      duration: input.duration, frames: input.video.count, audio: input.audio ? input.transcode ? 'aac' : 'original' : 'none',
      audioBitrate: input.transcode?.config.bitrate ?? null }),
    async cameras() {
      return execute(async signal => {
        const motor = makeMotor(document.body,stored,file.size,signal);
        try { return (await motor.api).familyList(); }
        finally { motor.close(); }
      });
    },
    parameters(look = cameraDefaults) {
      return execute(async signal => {
        const motor = makeMotor(document.body, stored, file.size, signal);
        try {
          const camera = await motor.api;
          if (!camera.choose(look.family, look.variant)) throw Error('Esta cámara todavía se graba, no se renderiza');
          return camera.items();
        } finally { motor.close(); }
      });
    },
    preview(seconds, look = cameraDefaults, controls = []) {
      if (!Number.isFinite(seconds) || seconds < 0) throw Error('Tiempo de vista previa inválido');
      return execute(async signal => {
        const motor = makeMotor(document.body, stored, file.size, signal);
        let sample;
        try {
          const camera = await motor.api;
          if (!camera.choose(look.family, look.variant)) throw Error('Esta cámara todavía se graba, no se renderiza');
          for (const { key,value } of controls) camera.change(key,value);
          sample = await readFrame(input, seconds, signal);
          const turned = Math.abs(input.rotation) % 2 === 1;
          const w = turned ? input.height : input.width, h = turned ? input.width : input.height;
          const scale = Math.min(1, 1024 / Math.max(w,h));
          const preview = Object.assign(document.createElement('canvas'), { width: Math.max(2,Math.round(w*scale)), height: Math.max(2,Math.round(h*scale)) });
          const ctx = preview.getContext('2d', { alpha: false });
          ctx.translate(preview.width/2,preview.height/2);
          ctx.rotate(input.rotation*Math.PI/2);
          const dw = turned ? preview.height : preview.width, dh = turned ? preview.width : preview.height;
          ctx.drawImage(sample.frame,-dw/2,-dh/2,dw,dh);
          ctx.resetTransform();
          camera.prepare(preview.width,preview.height,file.size);
          ctx.drawImage(camera.paint(preview,preview.width,preview.height,sample.elapsed,null,file.lastModified),0,0);
          return { canvas: preview, time: sample.time / 1000 };
        } finally {
          sample?.frame.close();
          motor.close();
        }
      });
    },
    render(look = cameraDefaults, options = {}) {
      return execute(async signal => {
        last = null;
        state = { done: 0, count: input.video.count, eta: null };
        last = await renderWithLook(input, look, { ...options, stored, signal, progress(done,count,eta) {
          state = { done,count,eta };
          options.progress?.(done,count,eta);
        } });
        return last;
      });
    },
    outputSize: family => outputSize(input,family),
    progress: () => state && { ...state },
    cancel: () => task?.abort(),
    result: () => last,
  };
}
