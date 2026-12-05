// ISO BMFF plano. Las posiciones de mdat se leen con Blob.slice, como en mp4-flat.js.
const label = (view, at) => String.fromCharCode(...new Uint8Array(view.buffer, view.byteOffset + at, 4));
const uint = (view, at) => view.getUint32(at);
const long = (view, at) => Number(view.getBigUint64(at));
const slice = (view, box) => new Uint8Array(view.buffer, view.byteOffset + box.at, box.end - box.at);

function boxAt(view, at, limit) {
  if (at + 8 > view.byteLength) throw Error('Cabecera MP4 incompleta');
  const size = uint(view, at);
  const head = size === 1 ? 16 : 8;
  const end = size === 0 ? limit : at + (size === 1 ? long(view, at + 8) : size);
  if (!Number.isSafeInteger(end) || end < at + head || end > limit) throw Error('Caja MP4 fuera de límites');
  return { type: label(view, at + 4), at, body: at + head, end };
}

function children(view, box) {
  const boxes = [];
  for (let at = box.body; at < box.end;) {
    const child = boxAt(view, at, box.end);
    boxes.push(child);
    at = child.end;
  }
  return boxes;
}

function find(boxes, kind) {
  const box = boxes.find(box => box.type === kind);
  if (!box) throw Error(`Falta ${kind} en el índice MP4`);
  return box;
}

function rows(view, box, width, read = uint, header = 8) {
  const count = uint(view, box.body + header - 4);
  const start = box.body + header;
  if (count > 2_000_000 || start + count * width > box.end) throw Error(`Tabla ${box.type} inválida o demasiado larga`);
  return Array.from({ length: count }, (_, index) => read(view, start + index * width));
}

function times(view, box, count) {
  const result = new Int32Array(count);
  const signed = view.getUint8(box.body) === 1;
  let offset = 0;
  for (const [length, value] of rows(view, box, 8, (v, p) => [uint(v, p), signed ? v.getInt32(p + 4) : uint(v, p + 4)])) {
    if (!length || offset + length > count || value > 0x7fffffff) throw Error(`Tiempos ${box.type} inválidos`);
    result.fill(value, offset, offset + length);
    offset += length;
  }
  if (offset !== count) throw Error(`Tiempos ${box.type} incompletos`);
  return result;
}

const scaleOf = (view, box) => uint(view, box.body + (view.getUint8(box.body) === 1 ? 20 : 12));

function readTrack(view, trak, media) {
  const track = children(view, trak);
  const mdia = children(view, find(track, 'mdia'));
  const type = label(view, find(mdia, 'hdlr').body + 8);
  if (type !== 'vide' && type !== 'soun') return null;
  const minf = children(view, find(mdia, 'minf'));
  const stbl = children(view, find(minf, 'stbl'));
  const stsd = find(stbl, 'stsd');
  if (uint(view, stsd.body + 4) !== 1) throw Error('Cambios de descripción de pista fuera del prototipo');
  const entry = boxAt(view, stsd.body + 8, stsd.end);
  const sizeBox = find(stbl, 'stsz');
  const fixedSize = uint(view, sizeBox.body + 4), count = uint(view, sizeBox.body + 8);
  if (!count || count > 2_000_000) throw Error('Cantidad de muestras fuera del prototipo');
  const sizes = fixedSize ? new Uint32Array(count).fill(fixedSize) : Uint32Array.from(rows(view, sizeBox, 4, uint, 12));
  const wide = stbl.find(box => box.type === 'co64');
  const offsets = wide ? rows(view, wide, 8, long) : rows(view, find(stbl, 'stco'), 4);
  const mapping = rows(view, find(stbl, 'stsc'), 12, (v, p) => [uint(v, p), uint(v, p + 4), uint(v, p + 8)]);
  if (mapping[0]?.[0] !== 1 || mapping.some(([first, n, id], i) => !n || id !== 1 || first > offsets.length || (i && first <= mapping[i - 1][0]))) throw Error('Mapa de trozos incompatible');
  let index = 0, mapIndex = 0, total = 0;
  const positions = new Float64Array(count), spans = [];
  offsets.forEach((offset, chunk) => {
    if (mapping[mapIndex + 1]?.[0] === chunk + 1) mapIndex++;
    let end = offset;
    for (let n = 0; n < mapping[mapIndex][1]; n++) {
      if (index >= count || !sizes[index]) throw Error('Índice de muestras incompatible');
      positions[index] = end;
      end += sizes[index++];
    }
    if (!media.some(box => offset >= box.body && end <= box.end)) throw Error('Muestra fuera de mdat');
    if (spans.at(-1)?.end === offset) spans.at(-1).end = end;
    else spans.push({ at: offset, end });
    total += end - offset;
  });
  if (index !== count) throw Error('Mapa de trozos incompleto');
  const scale = scaleOf(view, find(mdia, 'mdhd'));
  if (!scale) throw Error('Escala de tiempo inválida');
  return { view, type, track, mdia, minf, stbl, entry, stsd, positions, sizes, total, spans, count, scale };
}

export async function readMp4(file) {
  const top = [];
  for (let at = 0; at < file.size;) {
    const view = new DataView(await file.slice(at, at + 16).arrayBuffer());
    if (at === 0 && view.byteLength >= 4 && uint(view, 0) === 0x1a45dfa3) throw Error('WebM se puede previsualizar en Chrome, pero el lector del prototipo admite MP4 y MOV');
    const box = boxAt(view, 0, file.size - at);
    top.push({ type: box.type, at, end: at + box.end, body: at + box.body });
    at += box.end;
  }
  if (top.some(box => box.type === 'moof')) throw Error('MP4 fragmentado fuera de esta fase');
  const moov = find(top, 'moov');
  if (moov.end - moov.at > 32 * 1024 * 1024) throw Error('Índice MP4 mayor de 32 MiB');
  const view = new DataView(await file.slice(moov.at, moov.end).arrayBuffer());
  const boxes = children(view, boxAt(view, 0, view.byteLength));
  const media = top.filter(box => box.type === 'mdat');
  const tracks = boxes.filter(box => box.type === 'trak').map(box => readTrack(view, box, media)).filter(Boolean);
  const video = tracks.find(track => track.type === 'vide'), audio = tracks.find(track => track.type === 'soun');
  if (!video) throw Error('El archivo no tiene pista de vídeo');
  if (tracks.length > 1 + Number(!!audio)) throw Error('Más de una pista del mismo tipo queda fuera del prototipo');
  const { entry, stbl, count } = video;
  const width = view.getUint16(entry.body + 24), height = view.getUint16(entry.body + 26);
  const tag = entry.type;
  if (!['avc1', 'avc3', 'hvc1', 'hev1'].includes(tag)) throw Error(`Códec de vídeo ${tag} fuera del prototipo`);
  const config = find(children(view, { body: entry.body + 78, end: entry.end }), tag.startsWith('avc') ? 'avcC' : 'hvcC');
  const description = new Uint8Array(view.buffer, config.body, config.end - config.body);
  const hex = n => n.toString(16).padStart(2, '0').toUpperCase();
  const reverseBits = n => parseInt(n.toString(2).padStart(32, '0').split('').reverse().join(''), 2);
  const constraints = Array.from(description.slice(6, 12), hex);
  while (constraints.at(-1) === '00') constraints.pop();
  const codec = tag.startsWith('avc') ? `${tag}.${Array.from(description.slice(1, 4), hex).join('')}` : [
    tag, `${['', 'A', 'B', 'C'][description[1] >> 6]}${description[1] & 31}`,
    reverseBits(uint(view, config.body + 2)).toString(16).toUpperCase(),
    `${description[1] & 32 ? 'H' : 'L'}${description[12]}`, ...constraints,
  ].join('.');
  const delta = times(view, find(stbl, 'stts'), count);
  const ctts = stbl.find(box => box.type === 'ctts');
  const composition = ctts ? times(view, ctts, count) : new Int32Array(count);
  let dts = 0;
  const pts = Float64Array.from(delta, (step, i) => {
    const stamp = dts + composition[i];
    dts += step;
    return stamp;
  });
  const stss = stbl.find(box => box.type === 'stss');
  const keys = stss ? new Set(rows(view, stss, 4)) : null;
  return { file, view, mvhd: find(boxes, 'mvhd'), video, audio, width, height, description, codec, delta, pts, keys, duration: dts / video.scale };
}

export function isAac(track) {
  const { view, entry } = track;
  if (entry.type !== 'mp4a') return false;
  const version = view.getUint16(entry.body + 8);
  const extension = [0, 16, 36][version];
  if (extension === undefined) return false;
  const extras = children(view, { body: entry.body + 28 + extension, end: entry.end });
  const wave = extras.find(box => box.type === 'wave');
  const config = (wave ? [...extras, ...children(view, wave)] : extras).find(box => box.type === 'esds');
  if (!config) return false;
  function descriptor(at, end, type) {
    if (at >= end || view.getUint8(at++) !== type) return null;
    let length = 0;
    for (let i = 0; i < 4 && at < end; i++) {
      const byte = view.getUint8(at++);
      length = length * 128 + (byte & 127);
      if (!(byte & 128)) return at + length <= end ? { at, end: at + length } : null;
    }
    return null;
  }
  const es = descriptor(config.body + 4, config.end, 3);
  if (!es || es.at + 3 > es.end) return false;
  const flags = view.getUint8(es.at + 2);
  let at = es.at + 3 + ((flags & 128) ? 2 : 0);
  if (flags & 64) { if (at >= es.end) return false; at += 1 + view.getUint8(at); }
  if (flags & 32) at += 2;
  const decoder = descriptor(at, es.end, 4);
  if (!decoder || decoder.at + 13 > decoder.end) return false;
  const object = view.getUint8(decoder.at);
  if (object >= 0x66 && object <= 0x68) return true;
  if (object !== 0x40) return false;
  const specific = descriptor(decoder.at + 13, decoder.end, 5);
  if (!specific || specific.at + 2 > specific.end) return false;
  const configByte = view.getUint8(specific.at);
  const profile = configByte >> 3 === 31 ? 32 + ((configByte & 7) << 3) + (view.getUint8(specific.at + 1) >> 5) : configByte >> 3;
  return [1, 2, 3, 4, 5, 6, 17, 19, 20, 23, 29, 39, 42].includes(profile);
}

const text = value => new TextEncoder().encode(value);
const wordBytes = values => {
  const data = new Uint8Array(values.length * 4), view = new DataView(data.buffer);
  values.forEach((word, i) => view.setUint32(i * 4, word));
  return data;
};
const words = (...values) => wordBytes(values);

function box(type, ...parts) {
  const data = new Uint8Array(8 + parts.reduce((n, part) => n + part.length, 0));
  new DataView(data.buffer).setUint32(0, data.length);
  data.set(text(type), 4);
  let offset = 8;
  for (const part of parts) { data.set(part, offset); offset += part.length; }
  return data;
}

function runs(values) {
  const result = [];
  for (const value of values) {
    if (result.length && result.at(-1) === value) result[result.length - 2]++;
    else result.push(1, value);
  }
  return result;
}

function offsets(at, wide) {
  return wide ? box('co64', words(0, 1, Math.floor(at / 2 ** 32), at)) : box('stco', words(0, 1, at));
}

function rebuild(track, table) {
  const { view, minf, mdia } = track;
  const replace = (list, type, value) => list.map(node => node.type === type ? value : slice(view, node));
  return box('trak', ...replace(track.track, 'mdia', box('mdia', ...replace(mdia, 'minf', box('minf', ...replace(minf, 'stbl', table))))));
}

export function makeHeader(input, pictures, avc) {
  const { video, audio, view, mvhd } = input;
  const total = pictures.reduce((n, frame) => n + frame.size, audio?.total || 0);
  const pictureBytes = total - (audio?.total || 0);
  const newEntry = box('avc1', new Uint8Array(view.buffer, video.entry.body, 78), box('avcC', avc));
  const stsd = box('stsd', words(0, 1), newEntry);
  const samples = new Uint8Array(12 + pictures.length * 4);
  const sizes = new DataView(samples.buffer);
  sizes.setUint32(8, pictures.length);
  pictures.forEach((frame, i) => sizes.setUint32(12 + i * 4, frame.size));
  const deltas = runs(pictures.map(frame => frame.duration));
  const keys = pictures.flatMap((frame, i) => frame.key ? [i + 1] : []);
  const first = pictures[0].pts;
  const wide = total + 64 * 1024 * 1024 >= 2 ** 32;
  const moov = at => {
    const pictureTable = box('stbl', stsd, box('stts', wordBytes([0, deltas.length / 2, ...deltas])),
      ...(first ? [box('ctts', words(first < 0 ? 1 << 24 : 0, 1, pictures.length, first))] : []),
      box('stss', wordBytes([0, keys.length, ...keys])), box('stsc', words(0, 1, 1, pictures.length, 1)),
      box('stsz', samples), offsets(at, wide));
    const sound = audio ? [rebuild(audio, box('stbl', ...audio.stbl.filter(node => !['stsc', 'stco', 'co64'].includes(node.type)).map(node => slice(view, node)),
      box('stsc', words(0, 1, 1, audio.count, 1)), offsets(at + pictureBytes, wide)))] : [];
    return box('moov', slice(view, mvhd), rebuild(video, pictureTable), ...sound);
  };
  const ftyp = box('ftyp', text('isom'), words(512), text('isomiso2avc1mp41'));
  const head = total + 8 >= 2 ** 32 ? new Uint8Array(16) : new Uint8Array(8);
  head.set(text('mdat'), 4);
  const header = new DataView(head.buffer);
  if (head.length === 8) header.setUint32(0, total + 8);
  else { header.setUint32(0, 1); header.setBigUint64(8, BigInt(total + 16)); }
  return [ftyp, moov(ftyp.length + moov(0).length + head.length), head];
}
