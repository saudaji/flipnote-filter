// ISO BMFF plano y fragmentado. Los datos de mdat se leen por muestra con Blob.slice.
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

function readTrack(view, trak, media, fragmented) {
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
  const tkhd = find(track, 'tkhd');
  const id = uint(view, tkhd.body + (view.getUint8(tkhd.body) === 1 ? 20 : 12));
  const scale = scaleOf(view, find(mdia, 'mdhd'));
  if (!scale) throw Error('Escala de tiempo inválida');
  const info = { view, type, id, track, mdia, minf, stbl, entry, stsd, count, scale };
  if (!count && fragmented) return { ...info, fragments: true };
  const pcm = type === 'soun' && fixedSize ? pcmConfig(info) : null;
  if (!count || (!pcm && count > 2_000_000)) throw Error('Cantidad de muestras inválida o demasiado grande');
  if (fragmented) throw Error('MP4 con muestras tanto en el índice inicial como en fragmentos');
  const sizes = pcm ? null : fixedSize ? new Uint32Array(count).fill(fixedSize) : Uint32Array.from(rows(view, sizeBox, 4, uint, 12));
  const wide = stbl.find(box => box.type === 'co64');
  const offsets = wide ? rows(view, wide, 8, long) : rows(view, find(stbl, 'stco'), 4);
  const mapping = rows(view, find(stbl, 'stsc'), 12, (v, p) => [uint(v, p), uint(v, p + 4), uint(v, p + 8)]);
  if (mapping[0]?.[0] !== 1 || mapping.some(([first, n, id], i) => !n || id !== 1 || first > offsets.length || (i && first <= mapping[i - 1][0]))) throw Error('Mapa de trozos incompatible');
  let index = 0, mapIndex = 0, total = 0;
  const positions = pcm ? null : new Float64Array(count), spans = [];
  offsets.forEach((offset, chunk) => {
    if (mapping[mapIndex + 1]?.[0] === chunk + 1) mapIndex++;
    let end = offset;
    const n = mapping[mapIndex][1];
    if (pcm) {
      index += n;
      end += n * fixedSize;
    } else {
      for (let i = 0; i < n; i++) {
        if (index >= count || !sizes[index]) throw Error('Índice de muestras incompatible');
        positions[index] = end;
        end += sizes[index++];
      }
    }
    if (!media.some(box => offset >= box.body && end <= box.end)) throw Error('Muestra fuera de mdat');
    if (spans.at(-1)?.end === offset) spans.at(-1).end = end;
    else spans.push({ at: offset, end });
    total += end - offset;
  });
  if (index !== count) throw Error('Mapa de trozos incompleto');
  return { ...info, positions, sizes, total, spans, pcm };
}

const flagsOf = (view, box) => uint(view, box.body) & 0xffffff;

async function readFragments(file, top, index, mvex, tracks, media) {
  const defaults = new Map(children(index, mvex).filter(box => box.type === 'trex').map(box => {
    const p = box.body;
    return [uint(index, p + 4), [uint(index, p + 8), uint(index, p + 12), uint(index, p + 16), uint(index, p + 20)]];
  }));
  const tables = new Map(tracks.map(track => [track.id, { positions: [], sizes: [], delta: [], pts: [], keys: new Set(), spans: [], total: 0, next: null }]));
  for (const moof of top.filter(box => box.type === 'moof')) {
    if (moof.end - moof.at > 32 * 1024 * 1024) throw Error('Índice de fragmento mayor de 32 MiB');
    const view = new DataView(await file.slice(moof.at, moof.end).arrayBuffer());
    let previousEnd = moof.at;
    for (const traf of children(view, boxAt(view, 0, view.byteLength)).filter(box => box.type === 'traf')) {
      const boxes = children(view, traf), tfhd = find(boxes, 'tfhd');
      const id = uint(view, tfhd.body + 4), defaultsForTrack = defaults.get(id);
      if (!defaultsForTrack) throw Error('Fragmento sin valores de pista (trex)');
      const flags = flagsOf(view, tfhd), table = tables.get(id);
      let [description, defaultDuration, defaultSize, defaultFlags] = defaultsForTrack;
      let p = tfhd.body + 8;
      const take = () => { const value = uint(view, p); p += 4; return value; };
      const base = flags & 1 ? long(view, p) : flags & 0x20000 ? moof.at : previousEnd;
      if (flags & 1) p += 8;
      if (flags & 2) description = take();
      if (flags & 8) defaultDuration = take();
      if (flags & 16) defaultSize = take();
      if (flags & 32) defaultFlags = take();
      if (!Number.isSafeInteger(base) || p > tfhd.end || (table && description !== 1)) throw Error('Cabecera tfhd incompatible');
      const tfdt = boxes.find(box => box.type === 'tfdt');
      let time = tfdt ? (view.getUint8(tfdt.body) ? long(view, tfdt.body + 4) : uint(view, tfdt.body + 4)) : table?.next || 0;
      if (!Number.isSafeInteger(time) || (table?.next != null && time < table.next)) throw Error('Los tiempos de decodificación de los fragmentos se solapan');
      if (table && table.next == null) table.start = time;
      else if (table?.delta.length && time > table.next) {
        const last = table.delta.length - 1;
        table.delta[last] += time - table.next;
      }
      let cursor = base;
      for (const trun of boxes.filter(box => box.type === 'trun')) {
        const f = flagsOf(view, trun), count = uint(view, trun.body + 4);
        p = trun.body + 8;
        if (f & 1) { cursor = base + view.getInt32(p); p += 4; }
        const firstFlags = f & 4 ? take() : defaultFlags;
        const at = cursor, first = table?.positions.length || 0;
        const entryWidth = [256, 512, 1024, 2048].filter(mask => f & mask).length * 4;
        if (first + count > 2_000_000 || p + count * entryWidth > trun.end) throw Error('Tabla trun inválida o demasiado larga');
        for (let sample = 0; sample < count; sample++) {
          const duration = f & 256 ? take() : defaultDuration;
          const size = f & 512 ? take() : defaultSize;
          const sampleFlags = f & 1024 ? take() : sample === 0 ? firstFlags : defaultFlags;
          let composition = 0;
          if (f & 2048) {
            composition = view.getUint8(trun.body) === 1 ? view.getInt32(p) : uint(view, p);
            p += 4;
          }
          if (!size || (table && !duration)) throw Error('Un fragmento carece del tamaño o el tiempo de una muestra');
          if (table) {
            table.positions.push(cursor);
            table.sizes.push(size);
            table.delta.push(duration);
            table.pts.push(time + composition);
            if (!(sampleFlags & 0x10000)) table.keys.add(first + sample + 1);
          }
          time += duration;
          cursor += size;
        }
        if (count && !media.some(box => at >= box.body && cursor <= box.end)) throw Error('Un fragmento apunta fuera de mdat');
        if (table && count) {
          if (table.spans.at(-1)?.end === at) table.spans.at(-1).end = cursor;
          else table.spans.push({ at, end: cursor });
          table.total += cursor - at;
        }
      }
      previousEnd = cursor;
      if (table) table.next = time;
    }
  }
  for (const track of tracks) {
    const { positions, sizes, delta, pts, keys, spans, total, start, next } = tables.get(track.id);
    if (!positions.length) throw Error('Faltan muestras de una pista fragmentada');
    Object.assign(track, { count: positions.length, positions: Float64Array.from(positions), sizes: Uint32Array.from(sizes),
      deltas: Uint32Array.from(delta), timestamps: Float64Array.from(pts), keys, spans, total, start, end: next });
  }
}

export async function readMp4(file) {
  const top = [];
  for (let at = 0; at < file.size;) {
    const view = new DataView(await file.slice(at, at + 16).arrayBuffer());
    if (at === 0 && view.byteLength >= 4 && uint(view, 0) === 0x1a45dfa3) throw Error('WebM puede verse en el visor. Para exportarlo usa la exportación anterior');
    const box = boxAt(view, 0, file.size - at);
    top.push({ type: box.type, at, end: at + box.end, body: at + box.body });
    at += box.end;
  }
  const fragmented = top.some(box => box.type === 'moof');
  const moov = find(top, 'moov');
  if (moov.end - moov.at > 32 * 1024 * 1024) throw Error('Índice MP4 mayor de 32 MiB');
  const view = new DataView(await file.slice(moov.at, moov.end).arrayBuffer());
  const boxes = children(view, boxAt(view, 0, view.byteLength));
  const media = top.filter(box => box.type === 'mdat');
  const tracks = boxes.filter(box => box.type === 'trak').map(box => readTrack(view, box, media, fragmented)).filter(Boolean);
  if (fragmented) await readFragments(file, top, view, find(boxes, 'mvex'), tracks, media);
  const video = tracks.find(track => track.type === 'vide'), audio = tracks.find(track => track.type === 'soun');
  if (!video) throw Error('El archivo no tiene pista de vídeo');
  if (tracks.length > 1 + Number(!!audio)) throw Error('Más de una pista del mismo tipo queda fuera del prototipo');
  const { entry, stbl, count } = video;
  const width = view.getUint16(entry.body + 24), height = view.getUint16(entry.body + 26);
  const tag = entry.type;
  if (tag === 'hev1') throw Error('HEVC con etiqueta hev1 queda en la exportación anterior de FLIP');
  if (['dvh1','dvhe'].includes(tag)) throw Error('Dolby Vision queda en la exportación anterior de FLIP');
  if (!['avc1', 'avc3', 'hvc1'].includes(tag)) throw Error(`Códec de video ${tag} fuera del render de archivo`);
  const extras = children(view, { body: entry.body + 78, end: entry.end });
  const config = find(extras, tag.startsWith('avc') ? 'avcC' : 'hvcC');
  const description = new Uint8Array(view.buffer, config.body, config.end - config.body);
  const colour = extras.find(box => box.type === 'colr');
  const hdr = extras.some(box => ['mdcv','clli','dvcC','dvvC'].includes(box.type));
  const taggedColour = !!(colour && ['nclx', 'nclc'].includes(label(view, colour.body)));
  const transfer = taggedColour ? view.getUint16(colour.body + 6) : 0;
  const deep = tag === 'hvc1' ? (description[17] & 7) || (description[18] & 7) : [110, 122, 244].includes(description[1]);
  if (deep || hdr || transfer === 16 || transfer === 18) throw Error('HDR y video de más de 8 bits quedan en la exportación anterior de FLIP');
  const hex = n => n.toString(16).padStart(2, '0').toUpperCase();
  const reverseBits = n => parseInt(n.toString(2).padStart(32, '0').split('').reverse().join(''), 2);
  const constraints = Array.from(description.slice(6, 12), hex);
  while (constraints.at(-1) === '00') constraints.pop();
  const codec = tag.startsWith('avc') ? `${tag}.${Array.from(description.slice(1, 4), hex).join('')}` : [
    tag, `${['', 'A', 'B', 'C'][description[1] >> 6]}${description[1] & 31}`,
    reverseBits(uint(view, config.body + 2)).toString(16).toUpperCase(),
    `${description[1] & 32 ? 'H' : 'L'}${description[12]}`, ...constraints,
  ].join('.');
  const delta = mediaDeltas(video);
  const ctts = stbl.find(box => box.type === 'ctts');
  const composition = ctts ? times(view, ctts, count) : new Int32Array(count);
  let duration = 0;
  const pts = video.timestamps || Float64Array.from(delta, (step, i) => {
    const stamp = duration + composition[i];
    duration += step;
    return stamp;
  });
  if (fragmented) duration = video.end - video.start;
  const stss = stbl.find(box => box.type === 'stss');
  const keys = video.keys || (stss ? new Set(rows(view, stss, 4)) : null);
  const tkhd = find(video.track, 'tkhd');
  const matrix = tkhd.body + (view.getUint8(tkhd.body) === 1 ? 52 : 40);
  const [a, b, c, d] = [0, 4, 12, 16].map(offset => view.getInt32(matrix + offset) / 65536);
  const angle = Math.atan2(b, a), quarter = Math.round(angle / (Math.PI / 2));
  const rotation = Math.abs(a - d) < .001 && Math.abs(b + c) < .001 && Math.abs(angle - quarter * Math.PI / 2) < .001 ? quarter : 0;
  return { file, view, mvhd: find(boxes, 'mvhd'), video, audio, width, height, description, codec, delta, pts, keys, rotation, fragmented, taggedColour, duration: duration / video.scale };
}

export function isAac(track) {
  return !!audioConfig(track);
}

function mpegAudio(track) {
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
  const specific = descriptor(decoder.at + 13, decoder.end, 5);
  return { object,
    description: specific ? new Uint8Array(view.buffer, specific.at, specific.end - specific.at) : undefined,
    sampleRate: uint(view, entry.body + 24) >>> 16, numberOfChannels: view.getUint16(entry.body + 16) };
}

export function audioConfig(track) {
  const config = mpegAudio(track);
  if (!config?.description || config.description.length < 2 ||
      (config.object !== 0x40 && !(config.object >= 0x66 && config.object <= 0x68))) return false;
  const [a, b] = config.description;
  const profile = a >> 3 === 31 ? 32 + ((a & 7) << 3) + (b >> 5) : a >> 3;
  if (![1, 2, 3, 4, 5, 6, 17, 19, 20, 23, 29, 39, 42].includes(profile)) return false;
  const { object, ...codec } = config;
  return { ...codec, codec: `mp4a.40.${profile}` };
}

function pcmConfig(track) {
  const { view, entry } = track;
  const symbol = entry.type;
  if (!['sowt', 'twos', 'lpcm', 'in24', 'in32', 'fl32', 'fl64', 'raw '].includes(symbol)) return null;
  const version = view.getUint16(entry.body + 8);
  const large = version === 2 && entry.end - entry.body >= 64;
  const numberOfChannels = large ? uint(view, entry.body + 40) : view.getUint16(entry.body + 16);
  const sampleRate = large ? view.getFloat64(entry.body + 32) : uint(view, entry.body + 24) >>> 16;
  const bits = large ? uint(view, entry.body + 48) : ({ 'raw ': 8, in24: 24, in32: 32, fl32: 32, fl64: 64 }[symbol] || view.getUint16(entry.body + 18));
  const flags = large ? uint(view, entry.body + 52) : 0;
  const float = symbol.startsWith('fl') || !!(flags & 1);
  const little = large ? !(flags & 2) : symbol === 'sowt';
  const unsigned = symbol === 'raw ' || (large && !float && !(flags & 4));
  if (!Number.isInteger(sampleRate) || !(sampleRate > 0) || !numberOfChannels ||
      (float ? ![32, 64].includes(bits) : ![8, 16, 24, 32].includes(bits)) ||
      (large && flags & 32)) return null;
  return { bits, little, float, unsigned, sampleRate, numberOfChannels };
}

export function audioSourceConfig(track) {
  const aac = audioConfig(track);
  if (aac) return aac;
  const { view, entry } = track;
  const symbol = entry.type, basic = { sampleRate: uint(view, entry.body + 24) >>> 16,
    numberOfChannels: view.getUint16(entry.body + 16) };
  if (['.mp3', 'mp3 '].includes(symbol) || [0x69,0x6b].includes(mpegAudio(track)?.object)) {
    return { ...basic, codec: 'mp3' };
  }
  if (symbol !== 'Opus') return null;
  const opus = children(view, { body: entry.body + 28, end: entry.end }).find(box => box.type === 'dOps');
  if (!opus || opus.end - opus.body < 11) return null;
  const p = opus.body;
  const description = new Uint8Array(8 + opus.end - p);
  description.set(text('OpusHead'));
  description.set(new Uint8Array(view.buffer, p, opus.end - p), 8);
  description[8] = 1;
  const header = new DataView(description.buffer);
  header.setUint16(10, view.getUint16(p + 2), true);
  header.setUint32(12, uint(view, p + 4), true);
  header.setInt16(16, view.getInt16(p + 8), true);
  return { codec: 'opus', description, sampleRate: 48000, numberOfChannels: description[9] };
}

export function mediaDeltas(track) {
  return track.deltas || times(track.view, find(track.stbl, 'stts'), track.count);
}

export function toMovieTime(input, track) {
  const { view } = input;
  const scale = scaleOf(view, input.mvhd);
  const container = track.track.find(box => box.type === 'edts');
  const list = container && children(view, container).find(box => box.type === 'elst');
  if (!list) return pts => pts * 1000 / track.scale;
  const wide = view.getUint8(list.body) === 1;
  let end = 0;
  const edits = rows(view, list, wide ? 20 : 12, (v, at) => {
    const duration = (wide ? long(v, at) : uint(v, at)) / scale;
    const start = end;
    end += duration;
    const media = (wide ? Number(v.getBigInt64(at + 8)) : v.getInt32(at + 4));
    return { start, duration, media };
  }).filter(edit => edit.media >= 0);
  return pts => {
    const segment = edits.find(edit => pts >= edit.media && pts < edit.media + edit.duration * track.scale) || edits[0];
    return segment ? (segment.start + (pts - segment.media) / track.scale) * 1000 : pts * 1000 / track.scale;
  };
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

function setDuration(view, node, value) {
  const bytes = slice(view, node).slice();
  const data = new DataView(bytes.buffer), at = node.body - node.at;
  const wide = data.getUint8(at) === 1;
  const offset = at + (node.type === 'tkhd' ? (wide ? 28 : 20) : (wide ? 24 : 16));
  if (wide) data.setBigUint64(offset, BigInt(Math.round(value)));
  else data.setUint32(offset, Math.round(value));
  return bytes;
}

function rebuild(track, table, duration, movieDuration, size, edits, scale) {
  const { view, minf, mdia } = track;
  const replace = (list, fn) => list.map(node => fn(node) || slice(view, node));
  const soundOrPicture = box('mdia', ...replace(mdia, node => {
    if (node.type === 'minf') return box('minf', ...replace(minf, child => child.type === 'stbl' ? table : null));
    if (node.type !== 'mdhd' || duration == null) return;
    const data = setDuration(view, node, duration);
    if (scale) new DataView(data.buffer).setUint32(node.body - node.at + (view.getUint8(node.body) === 1 ? 20 : 12), scale);
    return data;
  }));
  let nodes = track.track;
  if (edits) nodes = nodes.filter(node => node.type !== 'edts');
  return box('trak', ...replace(nodes, node => {
    if (node.type === 'mdia') return soundOrPicture;
    if (node.type !== 'tkhd' || (movieDuration == null && !size)) return;
    const data = movieDuration == null ? slice(view, node).slice() : setDuration(view, node, movieDuration);
    if (size) {
      const h = new DataView(data.buffer), matrix = node.body - node.at + (view.getUint8(node.body) === 1 ? 52 : 40);
      const originalWidth = h.getUint32(matrix + 36) / 65536, originalHeight = h.getUint32(matrix + 40) / 65536;
      h.setInt32(matrix + 24, Math.round(h.getInt32(matrix + 24) * size.width / (originalWidth || size.width)));
      h.setInt32(matrix + 28, Math.round(h.getInt32(matrix + 28) * size.height / (originalHeight || size.height)));
      h.setUint32(matrix + 36, size.width * 65536);
      h.setUint32(matrix + 40, size.height * 65536);
    }
    return data;
  }), ...(edits ? [edits] : []));
}

function sampleTable(stsd, frames, at, wide, sync, composition) {
  const deltas = runs(frames.map(frame => frame.duration));
  return box('stbl', stsd, box('stts', wordBytes([0, deltas.length / 2, ...deltas])),
    ...(composition?.length ? [box('ctts', wordBytes([composition.some((x, i) => i % 2 && x < 0) ? 1 << 24 : 0,
      composition.length / 2, ...composition]))] : []),
    ...(sync ? [box('stss', wordBytes([0, sync.length, ...sync]))] : []),
    box('stsc', words(0, 1, 1, frames.length, 1)),
    box('stsz', wordBytes([0, 0, frames.length, ...frames.map(frame => frame.size)])), offsets(at, wide));
}

function aacEntry(config, description) {
  const body = new Uint8Array(28), v = new DataView(body.buffer);
  v.setUint16(6, 1);
  v.setUint16(16, config.numberOfChannels);
  v.setUint16(18, 16);
  v.setUint32(24, config.sampleRate * 65536);
  const descriptor = (type, ...parts) => {
    const length = parts.reduce((n,p) => n + p.length,0);
    if (length >= 128) throw Error('Descripción AAC demasiado larga');
    return Uint8Array.of(type, length, ...parts.flatMap(p=>Array.from(p)));
  };
  const decoder = descriptor(4, Uint8Array.of(0x40, 0x15, 0, 0, 0), words(config.bitrate, config.bitrate), descriptor(5, description));
  const stream = descriptor(3, Uint8Array.of(0, 1, 0), decoder, descriptor(6, Uint8Array.of(2)));
  return box('stsd', words(0, 1), box('mp4a', body, box('esds', words(0), stream)));
}

function editList(input, recoded, movieScale, audioDuration) {
  const { audio } = input;
  const mapped = toMovieTime(input, audio)((audio.start || 0) + recoded.leadingSeconds * audio.scale);
  const start = Math.round(mapped * movieScale / 1000);
  const skip = Math.max(0, Math.round(-mapped * recoded.config.sampleRate / 1000));
  const duration = Math.min(Math.round((audioDuration - skip) * movieScale / recoded.config.sampleRate),
    Math.max(0, Math.round(input.duration * movieScale) - Math.max(0, start)));
  const mediaTime = recoded.priming + skip;
  const timeline = start > 0 ? [start, -1, 65536, duration, mediaTime, 65536] : [duration, mediaTime, 65536];
  return { duration: duration + Math.max(0, start), data: box('edts', box('elst', wordBytes([0, timeline.length / 3, ...timeline]))) };
}

export function makeHeader(input, pictures, avc, recoded, size) {
  const { video, audio, view, mvhd } = input;
  const pictureBytes = pictures.reduce((n, frame) => n + frame.size, 0);
  const total = pictureBytes + (recoded?.total ?? audio?.total ?? 0);
  const pictureInfo = new Uint8Array(view.buffer, video.entry.body, 78).slice();
  if (size) {
    const meta = new DataView(pictureInfo.buffer);
    meta.setUint16(24, size.width);
    meta.setUint16(26, size.height);
  }
  const newEntry = box('avc1', pictureInfo, box('avcC', avc));
  const stsd = box('stsd', words(0, 1), newEntry);
  const keys = pictures.flatMap((frame, i) => frame.key ? [i + 1] : []);
  const first = pictures[0].pts;
  const wide = total + 64 * 1024 * 1024 >= 2 ** 32;
  const movieScale = scaleOf(view, mvhd);
  const pictureEnd = pictures.at(-1).pts + pictures.at(-1).duration;
  const videoDuration = input.fragmented ? Math.round(pictureEnd * movieScale / video.scale) : null;
  const moov = at => {
    const pictureTable = sampleTable(stsd, pictures, at, wide, keys, first ? [pictures.length, first] : null);
    const audioAt = at + pictureBytes;
    let sound, end = videoDuration;
    if (recoded) {
      const edit = editList(input, recoded, movieScale, Math.min(recoded.sourceFrames, recoded.duration - recoded.priming));
      end = Math.max(end || 0, edit.duration, Math.round(input.duration * movieScale));
      sound = rebuild(audio, sampleTable(aacEntry(recoded.config, recoded.description), recoded.frames, audioAt, wide),
        recoded.duration, edit.duration, null, edit.data, recoded.config.sampleRate);
    } else if (audio?.fragments) {
      const frames = Array.from(audio.deltas, (duration,i) => ({ duration, size: audio.sizes[i] }));
      let dts = 0;
      const ct = runs(Array.from(audio.timestamps, (pts,i) => {
        const over = pts - dts;
        dts += audio.deltas[i];
        return over;
      }));
      const duration = Math.round((audio.timestamps.at(-1) + audio.deltas.at(-1)) * movieScale / audio.scale);
      end = Math.max(end || 0, duration);
      sound = rebuild(audio, sampleTable(slice(view,audio.stsd),frames,audioAt,wide,null,ct.some((x,i)=>i%2&&x) ? ct : null), dts, duration);
    } else if (audio) {
      sound = rebuild(audio, box('stbl', ...audio.stbl.filter(node => !['stsc', 'stco', 'co64'].includes(node.type)).map(node => slice(view,node)),
        box('stsc', words(0, 1, 1, audio.count, 1)), offsets(audioAt, wide)));
    }
    return box('moov', end == null ? slice(view,mvhd) : setDuration(view,mvhd,end),
      rebuild(video,pictureTable,input.fragmented ? pictureEnd - first : null,videoDuration,size), ...(sound ? [sound] : []));
  };
  const ftyp = box('ftyp', text('isom'), words(512), text('isomiso2avc1mp41'));
  const head = total + 8 >= 2 ** 32 ? new Uint8Array(16) : new Uint8Array(8);
  head.set(text('mdat'), 4);
  const header = new DataView(head.buffer);
  if (head.length === 8) header.setUint32(0, total + 8);
  else { header.setUint32(0, 1); header.setBigUint64(8, BigInt(total + 16)); }
  return [ftyp, moov(ftyp.length + moov(0).length + head.length), head];
}
