'use strict';
// Banco propio y aislado. La prueba es dueña de un solo servidor y de
// un solo navegador sin ventana. Dos instancias no pueden tomar el puerto.
const fs=require('node:fs'),http=require('node:http'),path=require('node:path');
const {P,evidencia,source,base,root}=require('./banco83.cjs');
const {scene,pair,jpeg,dest,W,H}=require('./lamina83.cjs');
const origin='http://127.0.0.1:8883',scripts=['film-optica','film-acutancia','film-polvo','film'];
function requireGate() {
  if(!fs.existsSync(path.join(evidencia,'LISTO-NAVEGADOR')))throw Error('Falta LISTO-NAVEGADOR');
  process.env.TMPDIR=path.join(evidencia,'tmp');
  process.env.FLIP_URL=origin;
}
function server(full=false) {
  const memo=new Map();
  const srv=http.createServer((req,res)=>{
    const route=new URL(req.url,origin).pathname, m=route.match(/^\/motor\/(actual|[a-f0-9]{7,40})\/(.*)$/);
    const send=(type,s,status=200)=>{
      res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store'});res.end(s);
    };
    if(m) {
      const [,ref,name]=m;
      if(!name)return send('text/html; charset=utf-8','<!doctype html><meta charset="UTF-8">'+scripts.map(id=>'<script src="'+id+'.js"></script>').join(''));
      if(scripts.includes(name.replace(/\.js$/,''))){
        if(!memo.has(route))memo.set(route,source(name.slice(0,-3),ref==='actual'?null:ref));
        return send('text/javascript; charset=utf-8',memo.get(route));
      }
    }
    if(full) {
      const docs=path.join(root,'docs'),file=path.resolve(docs,'.'+decodeURIComponent(route==='/'?'/index.html':route));
      if(file.startsWith(docs+path.sep)&&fs.statSync(file,{throwIfNoEntry:false})?.isFile()){
        const type={'.js':'text/javascript','.cjs':'text/javascript','.json':'application/json','.html':'text/html','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json','.wav':'audio/wav','.webp':'image/webp','.woff2':'font/woff2','.jpg':'image/jpeg','.mp4':'video/mp4'}[path.extname(file)]||'application/octet-stream';
        return send(type,fs.readFileSync(file));
      }
    }
    send('text/plain','',404);
  });
  return new Promise((resolve,reject)=>{
    srv.once('error',reject);srv.listen(8883,'127.0.0.1',()=>resolve(srv));
  });
}
function kit(){
  const film=window.flipFilm,physics=film.physics,gl=film.gl();
  if(!gl||!film.state().float||film.calibracion()!=='normal')throw Error('No hay gráfica de media precisión con perfil normal');
  const set=names=>{if(physics.F83)for(const key of Object.keys(physics.F83))physics.F83[key]=names.includes(key)};
  const canvas=(w,h)=>{const p=document.createElement('canvas');p.width=w;p.height=h;return p};
  const rgb=(w,h,bytes)=>{
    const p=canvas(w,h),ctx=p.getContext('2d'),im=ctx.createImageData(w,h);
    for(let i=0,j=0;i<bytes.length;i+=3,j+=4){
      im.data[j]=bytes[i];im.data[j+1]=bytes[i+1];im.data[j+2]=bytes[i+2];im.data[j+3]=255;
    }
    ctx.putImageData(im,0,0);return p;
  };
  const from=(w,h,data)=>rgb(w,h,Uint8Array.from(atob(data),x=>x.charCodeAt(0)));
  const pack=arr=>{let s='';for(let i=0;i<arr.length;i+=16384)s+=String.fromCharCode(...arr.subarray(i,i+16384));return btoa(s)};
  const develop=(p,o)=>{
    const v=film.develop(p,{grain:false,...o});
    if(!v||film.state().failed)throw Error('Fallo de revelado '+JSON.stringify(film.state()));
    const err=gl.getError();
    if(err)throw Error('Error de gráfica '+err+' en '+o.stock);
    return v;
  };
  const read=(p,o)=>{develop(p,o);return film.read()};
  window.B83={film,physics,gl,set,canvas,rgb,from,pack,develop,read};
  const ext=gl.getExtension('WEBGL_debug_renderer_info');
  return ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER);
}
async function run(fn) {
  requireGate();
  const srv=await server();
  let browser;
  try{
    const {launch}=require('../../tests/lib/harness.cjs');
    browser=await launch({headless:true});
    const errors=[];
    const open=async(ref='actual',init=null)=>{
      const page=await browser.newPage({serviceWorkers:'block'});
      page.on('pageerror',e=>errors.push(String(e)));
      page.on('console',m=>{if(/sombreador|INVALID_|programa:|GL_INVALID/.test(m.text()))errors.push(m.text())});
      await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
      if(init)await page.addInitScript(init);
      await page.goto(origin+'/motor/'+ref+'/');
      const gpu=await page.evaluate(kit);
      console.error(browser.version(),ref,gpu);
      return page;
    };
    const result=await fn(open);
    if(errors.length)throw Error(errors.join('\n').slice(0,1000));
    return result;
  }finally{
    if(browser)await browser.close();
    srv.closeAllConnections();srv.close();
  }
}
function unpack(data) {
  const p=Buffer.from(data,'base64'),s=Buffer.alloc(p.length/4*3);
  for(let i=0,j=0;i<p.length;i+=4,j+=3){s[j]=p[i];s[j+1]=p[i+1];s[j+2]=p[i+2]}
  return s;
}
async function render(page,flags,opts,src=scene(),w=W,h=H) {
  const raw=await page.evaluate(({names,opts,src,w,h})=>{
    const {from,read,set,pack}=B83;set(names);
    return pack(read(from(w,h,src),opts).data);
  },{names:flags,opts,src:src.toString('base64'),w,h});
  return unpack(raw);
}
function plates(id,buffer,w,h,name='lamina') {
  if(!/^F\d+-[a-z]$/.test(id)||!/^[\w-]+$/.test(name))throw Error('Nombre de lámina');
  jpeg(buffer,w,h,dest(id,name+'.jpg'));
  const out=Buffer.alloc(12*w*h);
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const p=3*(j*w+i),k=6*(2*j*w+i);
    for(const offset of [0,3,6*w,6*w+3])out.writeUIntBE(buffer.readUIntBE(p,3),k+offset,3);
  }
  jpeg(out,2*w,2*h,dest(id,name+'-200.jpg'));
}
async function plate(page,id,stock,before,after,opts={}) {
  const p=scene(),opt={stock,...opts};
  plates(id,pair(await render(page,before,opt,p),await render(page,after,opt,p)),W*2,H);
}
async function test(file) {
  if(!/^film[\w-]*\.cjs$/.test(file))throw Error('Solo pruebas film');
  requireGate();
  const srv=await server(true);
  try {
    const proc=require('node:child_process').spawn(process.execPath,[path.join(root,'tests',file)],{stdio:'inherit'});
    process.exitCode=await new Promise(done=>proc.on('exit',n=>done(n??1)));
  }finally {srv.closeAllConnections();srv.close()}
}
if(require.main===module){
  const [id,key,...flags]=process.argv.slice(2);
  if(id==='--prueba')test(key);
  else run(async open=>{
    const page=await open();
    if(!id) {
      const bytes=await render(page,Object.keys(P.F83),{stock:'RETRATO400',grain:true});
      console.log(bytes.length,bytes.slice(3*W*32,3*W*32+6),await page.evaluate(()=>flipFilm.state().film));
    }else await plate(page,id,key,flags.slice(0,-1),flags);
  });
}
module.exports={run,render,plate,plates,unpack,origin,base};
