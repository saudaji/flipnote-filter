'use strict';
const assert = require('node:assert/strict');
const { launch, openFlip, cierraPrimera, openModule, ENGINE, abreSeccion } = require('./lib/harness.cjs');

// Valores esperados del mando original. El arrastre nunca escribe en ese mando desde la prueba.
function readSource(chip) {
  const input = document.getElementById(chip.dataset.input);
  if (!input) {
    const label = chip.querySelector('.cs-name').textContent;
    const row = [...chip.closest('.cs-pane').querySelectorAll('.auto03-row')].find(r => r.querySelector('.auto03-lbl').textContent === label);
    const buttons = [...row.querySelectorAll('button')];
    return {index:buttons.findIndex(b=>b.classList.contains('active')),max:buttons.length-1};
  }
  const order = input.dataset.orden?.split(',').map(Number);
  const index = v => order ? order.indexOf(+v) : Math.round((+v-Number(input.min))/Number(input.step || 1));
  return {index:index(input.value),max:order ? order.length-1 : index(input.max),home:index(input.defaultValue)};
}

// El puerto WebKit para macOS expone el arrastre táctil en su protocolo Input.
// La API pública touchscreen de Playwright solo envía toques aislados.
function webkitTouch(page,type,x,y) {
  const session = page._connection.toImpl(page).delegate._pageProxySession;
  return session.send('Input.dispatchTouchEvent',{type,touchPoints:[{id:1,x:Math.round(x),y:Math.round(y)}]});
}

async function resetWheel(page,wheel) {
  if (ENGINE !== 'webkit') return wheel.dblclick();
  const box = await wheel.boundingBox(), x = box.x+box.width/2, y = box.y+box.height/2;
  for (let i=0;i<2;i++) {
    await webkitTouch(page,'touchStart',x,y);
    await webkitTouch(page,'touchEnd',x,y);
  }
}

async function drag(page,box,delta,slow=false) {
  const x = delta>0 ? box.x+4 : box.x+box.width-4, y = box.y+box.height*.55;
  if (ENGINE==='webkit') {
    await webkitTouch(page,'touchStart',x,y);
    if (slow) await page.waitForTimeout(Math.ceil(Math.abs(delta)/.29));
    await webkitTouch(page,'touchMove',x+delta,y);
    await webkitTouch(page,'touchEnd',x+delta,y);
  } else {
    await page.mouse.move(x,y);
    await page.mouse.down();
    if (slow) await page.waitForTimeout(Math.ceil(Math.abs(delta)/.29));
    await page.mouse.move(x+delta,y);
    await page.mouse.up();
  }
}

async function reach(page,chip,box,goal) {
  const {max} = await chip.evaluate(readSource);
  const fine = Math.max(6,Math.min(24,(box.width-2)/Math.max(1,max)));
  for (let turn=0;turn<6;turn++) {
    const {index} = await chip.evaluate(readSource);
    if (index===goal) return;
    const left = goal-index;
    const slow = Math.abs(left)<=5 || turn>=2;
    const pitch = slow ? fine : Math.min(fine,(box.width-2)/max);
    const distance = Math.min(Math.abs(left)*pitch,box.width-9,slow && max*fine>box.width ? 84 : Infinity);
    await drag(page,box,Math.sign(left)*Math.max(6,distance),slow && max*fine>box.width);
  }
  assert.equal((await chip.evaluate(readSource)).index,goal,(await chip.innerText())+' · arrastre');
}

// (v166 · la bandeja) Parámetros en la bandeja completa (px CSS, ±1), por piel y ancho de pantalla, con la
// imagen en 4:3 (a 395 × 741 y a 360 × 640 no tapa más de 12 px: va la completa). «tira»: la fila de arriba, a todo
// el ancho de la banda. Si todos sus mandos caben a 88 px, la ficha mide 88; si no, la tira entra con tres fichas
// enteras y 16 px de asomo: ficha = (tira − 16) / 3 − 8. La rueda ya no va en la tira: va sola en su fila, debajo,
// a todo el ancho de la banda (la tira) y 56 de alto, a 8 px de la tira y de la fila de ‹ y las pestañas.
const PARAMETROS = {
  interfaz: { 395: { tira: 381, enteras: 3, ficha: 113.67 }, 360: { tira: 346, enteras: 3, ficha: 102 } },
  objeto: { 395: { tira: 379, enteras: 3, ficha: 113 }, 360: { tira: 346, enteras: 3, ficha: 102 } },
};
const FICHA_CABE = 88, HUECO = 8, ASOMO = 16, ALTO = 44, RUEDA_ALTO = 56;
// Lo que la tira acomoda como mando (el mismo censo que la app: teclas, muestras, campos). La rueda, aparte.
const MANDOS = 'button, .pal-swatch, .pcs-slot, input:not([type="hidden"])';

async function checkLayout(page) {
  return page.evaluate(MANDOS => {
    const pane = [...document.querySelectorAll('#palettes .cs-pane')].find(e => e.offsetParent);
    const bank = pane?.querySelector('.cs-bank:not([hidden])');
    if (!bank) return null;
    const wheel = bank.querySelector('.cs-wheel');
    const chips = [...bank.querySelectorAll('.cs-chip')].filter(el => el.offsetWidth);
    pane.scrollLeft = 0;
    const bounds = pane.getBoundingClientRect(), r = wheel.getBoundingClientRect();
    const banda = document.getElementById('cameraContext').getBoundingClientRect();
    const abajo = [...document.querySelectorAll('#btnCamEditClose, #csSections .cs-key')].filter(k => k.getClientRects().length)
      .map(k => k.getBoundingClientRect().top);
    const mandos = [...pane.querySelectorAll(MANDOS)].filter(k => !k.closest('[hidden], .cs-slot, .cs-wheel') && k.getBoundingClientRect().width);
    // (el hueco entre mandos vecinos, a lo largo de toda la tira)
    const sizes = mandos.map(el => el.getBoundingClientRect()).sort((a, b) => a.left - b.left);
    const margins = sizes.flatMap(box => { const r = sizes.filter(b => Math.abs(b.top - box.top) < 2 && b.left > box.left).sort((a, b) => a.left - b.left)[0]; return r ? [r.left - box.right] : []; });
    const fichas = chips.map(el => {
      const box = el.getBoundingClientRect();
      return { name: el.getAttribute('aria-label') || el.textContent.trim(), width: box.width, height: box.height,
        client: el.clientWidth, scroll: el.scrollWidth, top: box.top - bounds.top, bottom: bounds.bottom - box.bottom };   // (v181: en cuadrícula, hasta dos filas)
    });
    // (v180: la tira trae aire propio para que no se corten las sombras; se mide hasta su contenido)
    const pie = { l: parseFloat(getComputedStyle(pane).paddingLeft) || 0, b: parseFloat(getComputedStyle(pane).paddingBottom) || 0 };
    // (la rueda, en su fila: a todo el ancho de la banda, 8 px bajo la tira y 8 px sobre ‹ y las pestañas)
    return { rejilla: pane.hasAttribute('data-rejilla'), tira: bounds.width - pie.l, banda: banda.width, mandos: mandos.length, fichas, margins, width: r.width, height: r.height,
      leading: r.left - banda.left, trailing: banda.right - r.right, gap: r.top - bounds.bottom + pie.b,
      bajo: abajo.length ? Math.min(...abajo) - r.bottom : null,
      sliders: bank.querySelectorAll('[role="slider"]:not([hidden])').length,
      count: chips.filter(c => c.getAttribute('role') !== 'switch').length, old: document.querySelectorAll('#palettes .cs-knob').length };
  }, MANDOS);
}

// La ficha que toca a una página: 88 si todos sus mandos caben a 88; si no, la de la tabla.
function fichaDe(layout, piel, width) {
  const P = PARAMETROS[piel][width];
  // (v181: los mandos van en cuadrícula, todos a la vista: hasta cinco por fila a 395 px y cuatro a 360)
  if (layout.rejilla) {
    const filas = Math.ceil(layout.mandos / (width >= 380 ? 5 : 4)), columnas = Math.ceil(layout.mandos / filas);
    return { cabe: true, ficha: (P.tira - HUECO * (columnas - 1)) / columnas, desliza: false, enteras: layout.fichas.length };
  }
  const cabe = layout.mandos * (FICHA_CABE + HUECO) - HUECO <= P.tira;
  return { cabe, ficha: cabe ? FICHA_CABE : P.ficha, desliza: !cabe && layout.mandos > P.enteras, enteras: P.enteras };
}

async function checkCameraStrip(page, wheel, context, measureFilm, esperado) {
  const pane = page.locator('#palettes .cs-pane:visible');
  await pane.evaluate(async el => {
    el.scrollLeft = 0;
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
  });
  const dial = await wheel.boundingBox();
  const result = await pane.evaluate((el, [MANDOS, paso]) => {
    const clip = el.getBoundingClientRect(), start = el.scrollLeft;
    el.scrollLeft = 0;
    const mandos = [...el.querySelectorAll(MANDOS)].filter(k => !k.closest('[hidden], .cs-slot, .cs-wheel') && k.getBoundingClientRect().width);
    const controls = [...el.querySelectorAll('button')].filter(k => k.offsetWidth && !k.closest('.cs-wheel'));
    const chips = [...el.querySelectorAll('.cs-chip')].filter(k => k.offsetWidth);
    const full = r => r.left >= clip.left - .5 && r.right <= clip.right + .5;
    const max = el.scrollWidth - el.clientWidth;
    const rects = () => mandos.map(k => k.getBoundingClientRect()).sort((a, b) => a.left - b.left);
    const at0 = rects();
    const peek = at0.find(r => r.left < clip.right - .5 && r.right > clip.right + .5);
    const masked = getComputedStyle(el).maskImage !== 'none';
    const errors = [];
    // Cada rótulo de ficha, entero dentro de su ficha (sin recorte ni desborde, a lo ancho ni a lo alto).
    for (const chip of chips) {
      const r = chip.getBoundingClientRect();
      const clipped = [...chip.children].some(label => {
        const t = label.getBoundingClientRect();
        return t.width && (t.left < r.left - .1 || t.right > r.right + .1 || t.top < r.top - .1 || t.bottom > r.bottom + .1);
      });
      if (clipped || chip.scrollWidth > chip.clientWidth + 1 || chip.scrollHeight > chip.clientHeight + 1) errors.push({rotulo: chip.textContent.trim()});
    }
    // En cada parada: 16 px de la ficha que sigue del lado que falta por ver y, del otro, el mando al
    // ras. Al final, la última ficha al ras del borde derecho y 16 px de la anterior a la izquierda.
    // Sobre la retícula de fichas (paso = ficha + 8): un campo de dos fichas asoma 16 px más un paso.
    const asomo = cut => { const m = ((cut - 16) % paso + paso) % paso; return cut > 0 && Math.min(m, paso - m) <= 1; };
    const reachable = new Set(), seen = new Set();
    let endGap = null;
    if (max > 1) {
      const step = Math.max(1, at0[0].width / 2);
      const stops = [0, ...Array.from({length: Math.ceil(max / step)}, (_, i) => (i + 1) * step), max];
      for (const at of stops) {
        el.scrollLeft = Math.max(0, Math.min(max, at));
        const pos = el.scrollLeft;
        if (seen.has(pos)) continue;
        seen.add(pos);
        const final = pos >= max - 1, rs = rects();
        for (const side of ['left', 'right']) {
          const edge = clip[side];
          const r = rs.find(r => r.left < edge - 1 && r.right > edge + 1);
          const cut = r ? (side === 'left' ? r.right - edge - (parseFloat(getComputedStyle(el).paddingLeft) || 0) : edge - r.left) : 0;
          const wants = side === 'left' ? final && pos > 1 : !final;
          if (wants ? !asomo(cut) : cut !== 0) errors.push({side, pos, cut});
        }
        controls.forEach((k, i) => { if (full(k.getBoundingClientRect())) reachable.add(i); });
      }
      el.scrollLeft = max;
      endGap = clip.right - rects().at(-1).right;
    } else controls.forEach((k, i) => { if (full(k.getBoundingClientRect())) reachable.add(i); });
    if (reachable.size !== controls.length) errors.push({fullyReachable: reachable.size, total: controls.length});
    // (si algo falla, el censo de la tira: qué mando, dónde y de qué ancho)
    el.scrollLeft = 0;
    if (errors.length) errors.push({censo: mandos.map(k => { const r = k.getBoundingClientRect(); return (k.id || k.className.split(' ')[0] || k.tagName) + '@' + (r.left - clip.left).toFixed(1) + '/' + r.width.toFixed(1); }).join(' ')});
    el.scrollLeft = start;
    return {left: clip.left + (parseFloat(getComputedStyle(el).paddingLeft) || 0), right: clip.right, bottom: clip.bottom - (parseFloat(getComputedStyle(el).paddingBottom) || 0), overflow: max > 1, errors, endGap, stops: seen.size,
      whole: chips.filter(k => full(k.getBoundingClientRect())).length,
      peek: peek ? clip.right - peek.left : 0, masked};
  }, [MANDOS, esperado.ficha + HUECO]);
  // (v166: la rueda va sola en su fila, bajo la tira y a todo su ancho)
  assert.ok(dial && Math.abs(result.left - dial.x) <= 1 && Math.abs(dial.x + dial.width - result.right) <= 1 && dial.y >= result.bottom + HUECO - 1,
    context + ' · la rueda entera, a todo el ancho de la tira y en su fila, debajo');
  assert.equal(result.overflow, esperado.desliza, context + ' · la tira se desliza solo si sus mandos no caben: ' + JSON.stringify(esperado));
  assert.deepEqual(result.errors, [], context + ' · asomo de 16 px en cada parada, rótulos enteros y todos los mandos alcanzables');
  if (result.overflow) {
    assert.ok(Math.abs(result.peek - ASOMO) <= 1 && result.masked && Math.abs(result.endGap) <= 1,
      context + ' · asomo de 16 px al entrar, degradado y última ficha al ras: ' + JSON.stringify(result));
  } else {
    assert.ok(result.peek === 0 && !result.masked && result.endGap === null, context + ' · todo a la vista, sin asomo ni degradado: ' + JSON.stringify(result));
  }
  if (measureFilm) {
    // Al entrar en FILM: tres fichas enteras (la rueda ya no ocupa la tira), a 395 px y a 360 px.
    assert.equal(result.whole, esperado.enteras, context + ' · fichas enteras al entrar en FILM');
    if (process.env.FLIP_RUEDA_CAPTURAS) {
      const [piel,width] = context.split(' / ');
      await page.screenshot({path:require('node:path').join(process.env.FLIP_RUEDA_CAPTURAS,'FILM-'+width+'-'+piel+'.png'),scale:'css'});
    }
  }
  return result.overflow;
}

let shortStrips = 0, maxEndGap = 0;
async function checkStrip(strip, wheel, context, measureFilm = false) {
  const result = await strip.evaluate(async (el,measure) => {
    const nextFrame = () => new Promise(requestAnimationFrame);
    await nextFrame();
    await nextFrame();
    const chips = [...el.children];
    const box = el.getBoundingClientRect(), max = el.scrollWidth-el.clientWidth;
    const start = el.scrollLeft;
    const errors = [];
    let film;
    let endGap = null;
    for (const [i,chip] of chips.entries()) {
      const r = chip.getBoundingClientRect();
      const clipped = [...chip.children].some(label=>{
        const text = label.getBoundingClientRect();
        return text.left<r.left-.1 || text.right>r.right+.1 || text.top<r.top-.1 || text.bottom>r.bottom+.1;
      });
      if (r.width<64 || r.height<44 || clipped || chip.scrollWidth>chip.clientWidth+1 || (i && r.left-chips[i-1].getBoundingClientRect().right<7.99)) {
        errors.push({chip:chip.textContent,width:r.width,height:r.height});
      }
    }
    if (measure) {
      el.scrollLeft = 0;
      const rects = chips.map(c => c.getBoundingClientRect());
      const firstPartial = rects.find(r => r.left<box.right && r.right>box.right);
      film = {full:rects.filter(r => r.left>=box.left-.1 && r.right<=box.right+.1).length,
        peek:firstPartial ? box.right-firstPartial.left : 0, width:box.width, travel:max,
        minHeight:Math.min(...rects.map(r=>r.height)), gap:rects[1].left-rects[0].right,
        widths:rects.map(r=>+r.width.toFixed(2))};
    }
    if (chips.length>=4 && chips.length<=6) {
      el.scrollLeft = max;
      endGap = box.right-chips.at(-1).getBoundingClientRect().right;
      if (Math.abs(endGap)>1) errors.push({gapAtEnd:endGap,count:chips.length});
      el.scrollLeft = start;
    }
    if (max > 1) {
      const step = Math.max(1, chips[0].getBoundingClientRect().width / 2);
      const stops = [0, ...Array.from({length:Math.ceil(max/step)},(_,i) => (i+1)*step), max];
      const seen = new Set();
      const reachable = new Set();
      for (const at of stops) {
        el.scrollLeft = Math.max(0,Math.min(max,at));
        const pos = el.scrollLeft;
        if (seen.has(pos)) continue;
        seen.add(pos);
        const rects = chips.map(c => c.getBoundingClientRect());
        rects.forEach((r,i)=>{ if (r.left>=box.left-1 && r.right<=box.right+1) reachable.add(i); });
        for (const side of ['left','right']) {
          if (side==='left' ? pos<=1 : pos>=max-1) continue;
          const edge = box[side];
          const r = rects.find(r => r.left < edge && r.right > edge);
          const peek = r ? (side==='left' ? r.right-edge : edge-r.left) : 0;
          if (!r || peek<16-.1 || peek>r.width/2+.1) errors.push({side,pos,peek,width:r?.width});
        }
      }
      if (reachable.size!==chips.length) errors.push({fullyReachable:reachable.size,total:chips.length});
      el.scrollLeft = start;
    }
    return {left:box.left,right:box.right,overflow:max>1,errors,film,endGap};
  },measureFilm);
  const dial = await wheel.count() ? await wheel.boundingBox() : null;
  if (dial) assert.ok(Math.abs(result.left-dial.x)<1 && Math.abs(result.right-dial.x-dial.width)<1,context+' · márgenes');
  assert.deepEqual(result.errors,[],context+' · asomo');
  if (result.endGap!==null) {
    shortStrips++;
    maxEndGap = Math.max(maxEndGap,Math.abs(result.endGap));
  }
  if (measureFilm) {
    console.log('FICHAS FILM',context,JSON.stringify(result.film));
    assert.equal(result.film.full,3,context+' · tres fichas enteras al entrar');
    if (process.env.FLIP_RUEDA_CAPTURAS) {
      const [piel,width] = context.split(' / ');
      await strip.page().screenshot({path:require('node:path').join(process.env.FLIP_RUEDA_CAPTURAS,'FILM-'+width+'-'+piel+'.png'),scale:'css'});
    }
  }
  return result.overflow;
}


async function checkModules(browser,width,height,piel) {
  let overflowing = 0;
  for (const key of ['sono','wmp','scrash','sflow']) {   // (estudio-uno: FUSIÓN se retiró)
    const {page,context,errors} = await openFlip(browser,{piel,sceneCamera:{scene:'roomLit',w:640,h:480},context:{viewport:{width,height},serviceWorkers:'block'}});
    try {
      await cierraPrimera(page);
      await openModule(page,key);
      if (key==='wmp' && await page.locator('#wmpPerm').isVisible()) {
        await page.locator('#deckFlip').click();
        await page.locator('#wmpPerm').waitFor({state:'hidden'});
      }
      if (await page.evaluate(()=>!flipShell.consoleOpen())) await page.locator('#deckAdjust').click();
      const rack = page.locator('.cs-rack:visible');
      await rack.waitFor();
      const tabs = await rack.locator('.cr-tab').all();
      for (const tab of tabs.length ? tabs : [null]) {
        if (tab) await tab.click();
        for (const bank of await rack.locator('.cs-bank:visible').all()) {
          overflowing += Number(await checkStrip(bank.locator('.cs-strip'),bank.getByRole('slider'),[piel,width,key,tab && await tab.textContent()].filter(Boolean).join(' / ')));
        }
      }
      assert.deepEqual(errors,[],key);
    } finally { await context.close(); }
  }
  return overflowing;
}

async function run() {
  const browser = await launch();
  let location = '';
  try {
    for (const [width,height] of [[395,741],[360,640]]) for (const piel of ['interfaz','objeto']) {
      const {page,context,errors} = await openFlip(browser,{piel,sceneCamera:{scene:'roomLit',w:640,h:480},context:{viewport:{width,height},serviceWorkers:'block'}});
      await cierraPrimera(page);
      const checked = new Set(), pestanas = [];
      let pages = 0, overflowing = 0, seed = 34;
      const families = await page.evaluate(()=>Object.entries(CAM_FAMILIES).flatMap(([f,c])=>c.variants.filter(v=>!v.oculta).map(v=>[f,v.id])));
      for (const [family,variant] of families) {
        await page.evaluate(([f,v])=>flipShell.pickCam(f,v),[family,variant]);
        await page.locator('#deckAdjust').click();
        // (v166 · la bandeja completa: las pestañas de sección, en la fila de abajo, son una tira como las demás: enteras
        //  —44 × 44 o más, rótulo entero— y, si no caben todas, el asomo de 12 a 20 px de la siguiente bajo su degradado;
        //  a la vista al menos seis de siete en INTERFAZ desde 380 px y cinco en lo demás; la elegida, entera a la vista al
        //  abrir; y toda sección a un deslizamiento y un toque como mucho: la tira para al principio y al final, y entre las
        //  dos paradas se ven todas enteras. Se apunta y se afirma al final, para no esconder lo demás)
        const faltan = await page.evaluate(async () => {
          const bar = document.getElementById('csSections');
          const tabs = [...bar.querySelectorAll('.cs-key')].filter(k => k.getClientRects().length);
          const minimo = Math.min(tabs.length - 1, document.body.dataset.piel === 'interfaz' && innerWidth >= 380 ? 6 : 5);
          const pinta = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
          await pinta();   // (la bandeja se acomoda en el cuadro que sigue a abrirla: se mide ya acomodada)
          const b = bar.getBoundingClientRect(), max = bar.scrollWidth - bar.clientWidth;
          const parada = () => {
            const cajas = tabs.map(k => k.getBoundingClientRect());
            const enteras = tabs.filter((k, i) => cajas[i].left >= b.left - .5 && cajas[i].right <= b.right + .5);
            const corte = lado => { const i = cajas.findIndex(r => lado === 'izq' ? r.left < b.left - .5 && r.right > b.left + .5 : r.left < b.right - .5 && r.right > b.right + .5);
              return i < 0 ? 0 : +(lado === 'izq' ? cajas[i].right - b.left : b.right - cajas[i].left).toFixed(1); };
            return { enteras: enteras.map(k => k.dataset.sec), asomo: [corte('izq'), corte('der')], degradado: getComputedStyle(bar).maskImage !== 'none',
              mal: enteras.filter(k => { const r = k.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
                return r.width < 44 || r.height < 44 || !k.contains(hit) || k.scrollWidth > k.clientWidth; }).map(k => k.dataset.sec) };
          };
          const abre = parada(), elegida = tabs.find(k => k.getAttribute('aria-selected') === 'true')?.dataset.sec, inicio = bar.scrollLeft;
          const paradas = [abre];
          if (max > 1) {
            bar.scrollLeft = inicio < 1 ? max : 0;
            await pinta();
            paradas.push(parada());
            bar.scrollLeft = inicio;
            await pinta();
          }
          const vistas = new Set(paradas.flatMap(p => p.enteras));
          const mal = paradas.filter(p => p.mal.length || (max > 1 && (p.enteras.length < minimo || !p.degradado || !p.asomo.some(Boolean)
            || p.asomo.some(a => a && (a < 12 || a > 20)))));
          return { secciones: flipConsole.state().sections.length, tabs: tabs.length, minimo, elegida, paradas,
            fallas: [...mal.length ? ['parada'] : [], ...abre.enteras.includes(elegida) ? [] : ['elegida fuera'], ...vistas.size === tabs.length ? [] : ['inalcanzables'],
              ...max > 1 && inicio > 1 && inicio < max - 1 ? ['abre a medio recorrer'] : []] };
        });
        if (faltan.tabs !== faltan.secciones || faltan.fallas.length) pestanas.push(family + ' · ' + JSON.stringify(faltan));
        for (const sec of await page.evaluate(()=>flipConsole.state().sections)) {
          await abreSeccion(page, sec);
          const layout = await checkLayout(page);
          if (!layout) continue;
          const bank = page.locator('#palettes .cs-bank:visible'), wheel = bank.getByRole('slider');
          const filmStart = family==='FILM' && sec==='cam' && !checked.has('scroll');
          const esperado = fichaDe(layout, piel, width);
          overflowing += Number(await checkCameraStrip(page,wheel,[piel,width,family,variant,sec].join(' / '),filmStart,esperado));
          if (!layout.count) continue;
          pages++;
          const {ficha} = esperado;
          const malas = layout.fichas.filter(f => Math.abs(f.width - ficha) > 1 || Math.abs(f.height - ALTO) > 1 || f.scroll > f.client + 1 || f.top < -1 || f.bottom < -1);
          assert.ok(Math.abs(layout.tira - PARAMETROS[piel][width].tira) <= 1 && malas.length === 0 && layout.old === 0 && layout.sliders === 1 &&
            Math.abs(layout.width - layout.banda) <= 1 && Math.abs(layout.width - PARAMETROS[piel][width].tira) <= 1 && Math.abs(layout.height - RUEDA_ALTO) <= 1 &&
            layout.margins.every(gap => Math.abs(gap - HUECO) <= 1) && Math.abs(layout.leading) <= 1 && Math.abs(layout.trailing) <= 1 &&
            Math.abs(layout.gap - HUECO) <= 1 && layout.bajo !== null && Math.abs(layout.bajo - HUECO) <= 1,
          family+'/'+sec+' · fichas de '+ficha+' × 44 px a 8 px, y la rueda a todo el ancho ('+PARAMETROS[piel][width].tira+' × 56) en su fila · '+JSON.stringify({...layout, malas, fichas: layout.fichas.length}));
          const chips = bank.locator('.cs-chip:not([role="switch"])');
          if (filmStart) {
            const strip = page.locator('#palettes .cs-pane:visible');
            const values = () => page.locator('#filmEditPanel input').evaluateAll(ns=>ns.map(n=>n.value));
            const before = await values();
            if (ENGINE==='chromium') {
              const cdp = await context.newCDPSession(page), r=await strip.boundingBox();
              const touch = (type,x) => cdp.send('Input.dispatchTouchEvent',{type,touchPoints:x==null?[]:[{x,y:r.y+20}]});
              await touch('touchStart',r.x+r.width-15);
              for(let i=1;i<=10;i++) await touch('touchMove',r.x+r.width-15-i*20);
              await touch('touchEnd');
              await page.waitForTimeout(500);
              assert.deepEqual(await values(),before);
              const target = await strip.evaluate(el => {
                const r = el.getBoundingClientRect();
                const chip = [...el.querySelectorAll('.cs-chip')].find(c => {
                  const b = c.getBoundingClientRect();
                  return c.dataset.input && c.getAttribute('aria-pressed') === 'false' && b.left >= r.left && b.right <= r.right;
                });
                const b = chip.getBoundingClientRect(), input = document.getElementById(chip.dataset.input);
                return {id:input.id,x:b.x+b.width/2,y:b.y+b.height/2,dir:Number(input.value) === Number(input.max) ? -1 : 1,old:input.value};
              });
              assert.ok(await strip.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'los diez mandos de FILM, a la vista sin deslizar');
              // (v166: la rueda va en su fila, debajo de la tira: el dedo baja de la ficha hasta ella)
              const dialBox = await wheel.boundingBox(), y = dialBox.y + dialBox.height / 2;
              const finger = (type,x,y) => cdp.send('Input.dispatchTouchEvent',{type,touchPoints:[{x,y}]});
              await finger('touchStart',target.x,target.y);
              await finger('touchMove',target.x,target.y+12);
              await finger('touchMove',target.x,y);
              await finger('touchMove',target.x+target.dir*34,y);
              await touch('touchEnd');
              assert.notEqual(await page.locator('#'+target.id).inputValue(),target.old,'buscar, luego elegir y ajustar sin levantar el dedo');
              await resetWheel(page,wheel);
              await cdp.detach();
            } else await strip.evaluate(el=>el.scrollBy(220,0));
            assert.deepEqual(await values(),before);
            checked.add('scroll');
          }
          for (const chip of await chips.all()) {
            const label = await chip.locator('.cs-name').innerText();
            const info = await chip.evaluate(readSource);
            const id = (await chip.getAttribute('data-input') || label)+'/'+info.max;
            if (checked.has(id)) continue;
            checked.add(id);
            location = [piel,width,family,variant,sec,id].join(' / ');
            if (await chip.getAttribute('aria-pressed')!=='true') await chip.click();
            assert.equal((await wheel.getAttribute('aria-label')).toLowerCase(),label.toLowerCase());   // (el estilo la pinta en minúsculas)
            assert.ok(await wheel.getAttribute('aria-valuetext'));
            await wheel.click({trial:true});
            const box = await wheel.boundingBox();
            await drag(page,box,4);
            assert.equal((await chip.evaluate(readSource)).index,info.index,'temblor de dedo');
            const home = info.home ?? info.index;
            for (const goal of [0,info.max,home,...Array.from({length:5},()=>{
              seed=(Math.imul(seed,1664525)+1013904223)>>>0;
              return Math.floor(seed/4294967296*(info.max+1));
            })]) await reach(page,chip,box,goal);
            await wheel.focus();
            await page.keyboard.press('Home');
            await page.keyboard.press('ArrowRight');
            assert.equal((await chip.evaluate(readSource)).index,Math.min(1,info.max));
            await page.keyboard.press(home===0?'End':'Home');
            await resetWheel(page,wheel);
            assert.equal((await chip.evaluate(readSource)).index,home,label+' · fábrica');
          }
        }
        await page.locator('.camera-back:visible').first().click();
      }
      console.log(piel,width,pages+' páginas con rueda',checked.size-1+' parámetros/rangos');
      assert.deepEqual(pestanas, [], piel + ' ' + width + ' · las pestañas de sección: enteras, con el asomo de 12–20 px bajo el degradado, al menos seis (INTERFAZ desde 380 px) o cinco a la vista, la elegida a la vista y toda sección a un deslizamiento y un toque');
      assert.deepEqual(errors,[]);
      await context.close();
      const racks = await checkModules(browser,width,height,piel);
      console.log(piel,width,'asomo en',overflowing,'páginas de cámara y',racks,'páginas de bastidor con desplazamiento');
    }
    console.log('TIRAS 4–6',JSON.stringify({pages:shortStrips,maxEndGap}));
  } catch (error) { console.error(location); throw error; } finally {await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});

