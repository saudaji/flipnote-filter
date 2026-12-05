// FLIP_URL=http://127.0.0.1:8782 node tests/render-archivo.cjs [carpeta de salida]
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { launch, openFlip } = require('./lib/harness.cjs');
const { inspect } = require('./lib/mp4-boxes.cjs');

const out = path.resolve(process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'flip-archivo-')));
fs.mkdirSync(out, { recursive: true });
const source = path.join(out, 'fuente.mp4');

function ffprobe(file, ...options) {
  return JSON.parse(execFileSync('ffprobe', ['-v', 'error', ...options, '-of', 'json', file], { encoding: 'utf8' }));
}

function media(file) {
  const tracks = ffprobe(file, '-show_streams', '-show_format');
  const frames = ffprobe(file, '-select_streams', 'v:0', '-show_frames', '-show_entries', 'frame=best_effort_timestamp_time,duration_time');
  const audio = ffprobe(file, '-select_streams', 'a:0', '-show_packets', '-show_data_hash', 'sha256', '-show_entries', 'packet=pts_time,duration_time,data_hash');
  return { duration: Number(tracks.format.duration), size: [tracks.streams[0].width, tracks.streams[0].height],
    frames: frames.frames.map(({best_effort_timestamp_time,duration_time})=>({best_effort_timestamp_time,duration_time})),
    audio: audio.packets.map(({pts_time,duration_time,data_hash})=>({pts_time,duration_time,data_hash})) };
}

function sync(file) {
  const luma = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', 'crop=220:140:50:50,scale=1:1,format=gray', '-an', '-f', 'rawvideo', '-']);
  const wave = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vn', '-ar', '48000', '-ac', '1', '-f', 's16le', '-']);
  const mid = (Math.min(...luma) + Math.max(...luma)) / 2;
  const flashes = Array.from(luma).flatMap((value, i) => value > mid ? [i / 30] : []);
  const beeps = [];
  let last = -48000;
  for (let i = 0; i < wave.length / 2; i++) {
    if (i - last <= 19200 || Math.abs(wave.readInt16LE(i * 2)) <= 10000) continue;
    last = i;
    beeps.push(i / 48000);
  }
  assert.equal(flashes.length, 10);
  assert.equal(beeps.length, 10);
  assert.ok(flashes.every((time, i) => Math.abs(time - beeps[i]) <= 1 / 30));
}

const ffmpeg = (...args) => execFileSync('ffmpeg', ['-hide_banner','-loglevel','error','-y',...args], { maxBuffer: 24 * 1024 * 1024 });
const thread = ['-threads', '2'];
const pulse = 'aevalsrc=if(lt(mod(t+0.8\\,0.25)\\,0.018)\\,0.75*sin(2*PI*1000*t)\\,0):s=48000';
const renderMeta = [];
const expectShape = (before, after) => {
  assert.deepEqual(after.size, before.size);
  assert.deepEqual(after.frames.map(f=>f.best_effort_timestamp_time),before.frames.map(f=>f.best_effort_timestamp_time));
  assert.ok(Math.abs(after.duration-before.duration)<=1/30+0.00001,'el contenedor conserva la duración');
};
const bytes = file => fs.readFileSync(file).toString('base64');
const fileRender = async (page, file, name, look, reference = null) => {
  const clip = bytes(file);
  const result = await page.evaluate(async ({ clip, filename, look, reference }) => {
    const file = new File([Uint8Array.from(atob(clip), v => v.charCodeAt(0))],filename);
    const app = window.flipRenderArchivo;
    const session = await app.open(file,{interfaz:false});
    const result = await app.render(look, {
      reference: reference ? async frame=>{
        const data = new Uint8Array(frame.allocationSize({format:'RGBA'}));
        await frame.copyTo(data,{format:'RGBA'});
        let binary = '';
        for(let at=0;at<data.length;at+=16384) binary += String.fromCharCode(...data.subarray(at,at+16384));
        await window.flipArchivoTestBytes(btoa(binary));
      } : null,
    });
    if(app.result() !== result || app.progress().done !== result.frames) throw Error('La API no refleja el resultado o el progreso');
    window.flipArchivoTestLink = URL.createObjectURL(result.blob);
    return { info: session.info, frames: result.frames, rate: result.bitrate, requested: result.requestedBitrate };
  },{clip, filename:path.basename(file),look,reference:!!reference});
  const target = path.join(out,name+'.mp4');
  const download = page.waitForEvent('download');
  await page.evaluate(name=>{
    const a = document.createElement('a');
    Object.assign(a,{href:window.flipArchivoTestLink,download:name+'.mp4'});
    a.click();
  },name);
  await (await download).saveAs(target);
  await page.evaluate(()=>URL.revokeObjectURL(window.flipArchivoTestLink));
  return { ...result, target };
};

const psnr = (reference,target,size,test) => {
  const stats = path.join(out,'psnr-'+test+'.txt');
  ffmpeg('-f','rawvideo','-pixel_format','rgba','-video_size',size.join('x'),'-framerate','30','-i',reference,
    '-i',target,'-filter_complex_threads','1','-filter_complex',
    `[0:v]scale=out_color_matrix=bt709,format=yuv420p,setpts=N/(30*TB)[ref];[1:v]format=yuv420p,setpts=N/(30*TB)[got];[ref][got]psnr=stats_file=${stats}`,
    '-an','-f','null','-');
  return fs.readFileSync(stats,'utf8').trim().split('\n').map(row=>Number(row.match(/psnr_avg:([\d.]+|inf)/)[1].replace('inf','Infinity')));
};

function firstPulses(file) {
  const wave = ffmpeg('-i',file,'-vn','-ar','48000','-ac','1','-f','s16le','-');
  const points = [];
  let last = -48000;
  for(let i=0;i<wave.length/2;i++) {
    if(i-last < 8000 || Math.abs(wave.readInt16LE(i*2)) < 9500) continue;
    points.push(i/48000);
    last = i;
  }
  return points;
}

async function verifyApi(page, browser) {
  const fragment = path.join(out,'fragmentado.mp4'), mov = path.join(out,'avc-girado.mov');
  const pcm = path.join(out,'mov-pcm.mov'), hevc = path.join(out,'hvc1.mov');
  const hevcFragments = path.join(out,'hvc1-fragmentado.mp4');
  const frameSource = 'testsrc2=size=320x240:rate=30';
  const inputs = ['-f','lavfi','-i',frameSource,'-f','lavfi','-i',pulse,'-t','1'];
  ffmpeg(...inputs,'-c:v','libx264',...thread,'-c:a','aac','-movflags','+empty_moov+default_base_moof+frag_keyframe',fragment);
  ffmpeg(...inputs,'-c:v','libx264',...thread,'-vf','setpts=PTS+floor(N/10)','-fps_mode','vfr','-c:a','pcm_s16le','-ac','2',pcm);
  ffmpeg('-display_rotation:v:0','90','-i',pcm,'-c:v','copy','-c:a','aac',mov);
  ffmpeg(...inputs,'-c:v','libx265','-preset','ultrafast','-x265-params','pools=1:frame-threads=1:log-level=error',
    '-tag:v','hvc1','-c:a','aac',hevc);
  ffmpeg('-i',hevc,'-c','copy','-tag:v','hvc1','-movflags','+empty_moov+default_base_moof+frag_keyframe',hevcFragments);

  for (const [name,input,look] of [
    ['fmp4-render',fragment,{family:'DSI',variant:'STD'}],
    ['mov-render',mov,{family:'DLPHN',variant:'STD'}],
    ['hevc-render',hevc,{family:'DSI',variant:'LGCY'}],
    ['hevc-fmp4-render',hevcFragments,{family:'DLPHN',variant:'LGCY'}],
  ]) {
    const rendered = await fileRender(page,input,name,look);
    const before = media(input), after = media(rendered.target);
    expectShape(before,after);
    assert.deepEqual(after.audio,before.audio,'los paquetes AAC y sus tiempos son idénticos');
    assert.deepEqual(inspect(rendered.target).info.top,['ftyp','moov','mdat']);
    const rotation = f => ffprobe(f,'-select_streams','v:0','-show_entries','stream_side_data=rotation').streams[0].side_data_list?.[0]?.rotation || 0;
    assert.equal(rotation(rendered.target),rotation(input));
    if (name === 'mov-render') assert.notEqual(rendered.info.rotation,0);
  }
  const recoded = await fileRender(page,pcm,'pcm-aac-render',{family:'DLPHN',variant:'STD'});
  const audible = ffprobe(recoded.target,'-select_streams','a:0','-show_streams').streams[0];
  assert.equal(audible.codec_name,'aac');
  assert.equal(recoded.info.audio,'aac');
  assert.ok(recoded.info.audioBitrate>=192000);
  const sourceBeats = firstPulses(pcm), resultBeats = firstPulses(recoded.target);
  assert.ok(sourceBeats.length >= 3,'el MOV de prueba tiene pulsos distinguibles');
  assert.equal(sourceBeats.length,resultBeats.length,'el AAC conserva los pulsos');
  assert.ok(resultBeats.every((t,i)=>Math.abs(t-sourceBeats[i])<=1/30),`sincronía PCM a AAC: ${sourceBeats} → ${resultBeats}`);
  expectShape(media(pcm),media(recoded.target));
  console.log('AAC desde PCM', audible.bit_rate, 'bit/s; pulsos',sourceBeats,resultBeats);

  await page.evaluate(async b64=>{
    window.originalAudioEncoderForTest = window.AudioEncoder;
    window.AudioEncoder = undefined;
    const f = new File([Uint8Array.from(atob(b64),v=>v.charCodeAt(0))],'sin-aac.mov');
    window.flipRenderArchivo.open(f);
  },bytes(pcm));
  const dialog = page.locator('#estudioArchivo');
  await dialog.getByRole('status').filter({hasText:'no tiene codificador AAC'}).waitFor();
  assert.equal(await dialog.locator('[data-ar="legacy"]').isVisible(),true);
  assert.equal(await dialog.getByRole('button',{name:'Renderizar',exact:true}).isDisabled(),true);
  await page.evaluate(()=>{ window.AudioEncoder=window.originalAudioEncoderForTest; });
  await dialog.getByRole('button',{name:'‹ Cámaras',exact:true}).click();
  const { context: touch, page: mobile } = await openFlip(browser,{context:{viewport:{width:1280,height:800},hasTouch:true,isMobile:false}});
  try {
    await mobile.waitForFunction(()=>!!window.flipRenderArchivo);
    assert.equal(await mobile.evaluate(()=>window.flipRenderArchivo.open(new File(['x'],'video.mp4',{type:'video/mp4'}))),false);
    assert.equal(await mobile.locator('#abrirArchivoDesktop').isVisible(),false);
  } finally { await touch.close(); }
  const sizing = await page.evaluate(async()=>{
    const {outputSize}=await import('./archivo/render.js');
    return [outputSize({width:3840,height:2160},'FILM'),outputSize({width:2160,height:3840},'FILM'),outputSize({width:3840,height:2160},'DSI')];
  });
  assert.deepEqual(sizing,[{width:2560,height:1440},{width:1440,height:2560},null]);
  return fragment;
}

async function verifyQuality(page, fragment) {
  const reference = path.join(out,'un-cuadro-antes.rgba');
  let raw;
  await page.context().exposeBinding('flipArchivoTestBytes',(_,data)=>fs.writeSync(raw,Buffer.from(data,'base64')));
  const catalog = await page.evaluate(async b64=>{
    const clip = new File([Uint8Array.from(atob(b64),v=>v.charCodeAt(0))],'calidad.mp4');
    const s = await window.flipRenderArchivo.open(clip,{interfaz:false});
    const result = await s.cameras();
    const controls = await s.parameters({family:'DSI',variant:'STD'});
    const preview = await s.preview(.5,{family:'DSI',variant:'STD'});
    const permitted = result.flatMap(camera=>camera.variants.filter(v=>v.available).map(v=>({family:camera.id,variant:v.id})));
    const denied = result.find(camera=>camera.id==='CONSOLA').variants[0];
    let rejected = false;
    try { await s.render({family:'CONSOLA',variant:denied.id}); }
    catch(e) { rejected = /todavía se graba/.test(e.message); }
    return {permitted,rejected,limit:s.outputSize('FILM'),controls,preview:[preview.canvas.width,preview.canvas.height,preview.time]};
  },bytes(fragment));
  assert.equal(catalog.rejected,true);
  assert.equal(catalog.limit,null);
  assert.deepEqual(catalog.preview,[320,240,.5]);
  assert.ok(catalog.controls.some(c=>c.kind==='range'&&c.min!==c.max&&c.step&&c.initial!=null));
  assert.equal(catalog.permitted.filter(l=>l.family==='FILM').length,16);
  const plain = await fileRender(page,fragment,'sin-efecto',{family:'none',variant:'none'});
  expectShape(media(fragment),media(plain.target));
  for (const [filter,key,target] of [['psnr','psnr_avg',40],['ssim','All',.97]]) {
    const stats=path.join(out,filter+'-sin-efecto.txt');
    ffmpeg('-i',fragment,'-i',plain.target,'-filter_complex_threads','1','-filter_complex',
      `[0:v]setpts=N/(30*TB)[ref];[1:v]setpts=N/(30*TB)[got];[ref][got]${filter}=stats_file=${stats}`,'-an','-f','null','-');
    const values=fs.readFileSync(stats,'utf8').trim().split('\n').map(line=>{
      const value=line.split(key+':')[1].split(' ')[0];
      return value==='inf'?Infinity:Number(value);
    });
    assert.equal(values.length,plain.frames);
    console.log('Sin efecto',filter,Math.min(...values));
    assert.ok(Math.min(...values)>=target,`Control sin efecto ${filter} ${Math.min(...values)}`);
  }
  const missed = [];
  for (const look of catalog.permitted) {
    const label = look.family+'-'+look.variant;
    raw = fs.openSync(reference,'w');
    let rendered;
    try { rendered = await fileRender(page,fragment,label,look,reference); }
    finally { fs.closeSync(raw); }
    const values = psnr(reference,rendered.target,[320,240],label);
    const minimum = Math.min(...values);
    renderMeta.push({ look, minPsnr: minimum, frames: values.length, requested: rendered.requested, bitrate: rendered.rate });
    fs.writeFileSync(path.join(out,'calidad.json'),JSON.stringify(renderMeta,null,2));
    assert.equal(values.length,rendered.frames);
    if (minimum<40) missed.push(`${label}: ${minimum} dB`);
    assert.ok(rendered.requested >= Number(ffprobe(fragment,'-select_streams','v:0','-show_entries','stream=bit_rate').streams[0].bit_rate));
  }
  console.log('Calidad',renderMeta.length,'variantes, mínimo',Math.min(...renderMeta.map(r=>r.minPsnr)),'dB');
  assert.deepEqual(missed,[],'cada cuadro debe alcanzar 40 dB');
}

(async () => {
  if (!fs.existsSync(source)) execFileSync('sh', [path.join(__dirname, '../design/render-archivo/clip.sh'), source]);
  const original = media(source);
  const browser = await launch({ args: ['--enable-unsafe-swiftshader'] });
  try {
    const { page, errors } = await openFlip(browser, { desktop: true });
    const dialog = page.locator('#estudioArchivo');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#abrirArchivoDesktop').click()]);
    await chooser.setFiles(source);
    await dialog.locator('[data-ar="preview"]').waitFor({ state: 'visible' });
    const command = dialog.getByRole('button', { name: 'Renderizar', exact: true });
    const save = dialog.getByRole('link', { name: 'Guardar video', exact: true });
    const geometry = await dialog.evaluate(el => ({ width: el.clientWidth, scroll: el.scrollWidth }));
    assert.equal(geometry.width, geometry.scroll);
    for (const [group, family, variant] of [['DIGITAL', 'DSI', 'STD'], ['FILM', 'FILM', 'RETRATO 400']]) {
      await dialog.getByRole('button', { name: group, exact: true }).click();
      const selector = dialog.getByLabel('Cámara', { exact: true });
      if (await selector.isVisible()) await selector.selectOption(family);
      await dialog.getByRole('button', { name: variant, exact: true }).first().click();
      await dialog.locator('[data-ar="seek"]').evaluate(el => { el.value = '4.5'; el.dispatchEvent(new Event('input', { bubbles: true })); });
      await page.waitForFunction(() => document.querySelector('[data-ar="time"]').value === '0:04.50');
      await command.click();
      await dialog.locator('[data-ar="cancel"]').waitFor({state:'hidden',timeout:60000});
      assert.equal(await save.isVisible(),true,
        family+' · '+await dialog.locator('[data-ar="status"]').innerText());
      const [download] = await Promise.all([page.waitForEvent('download'), save.click()]);
      const target = path.join(out, `${family}.mp4`);
      await download.saveAs(target);
      const result = media(target);
      assert.equal(result.frames.length, 300);
      assert.deepEqual(result, original);
      assert.deepEqual(inspect(target).info.top, ['ftyp', 'moov', 'mdat']);
      sync(target);
    }
    await command.click();
    await dialog.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await dialog.getByRole('status').filter({ hasText: 'Render cancelado.' }).waitFor();
    assert.equal(await save.isVisible(), false);
    await dialog.getByRole('button', { name: '‹ Cámaras', exact: true }).click();
    assert.equal(await dialog.isVisible(), false);
    const fragment = await verifyApi(page,browser);
    await verifyQuality(page,fragment);
    assert.deepEqual(errors, []);
    console.log('✓ video de archivo, DSi y FILM · 300 cuadros, tiempos, tamaño, AAC y sincronía · cancelar y regresar');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
