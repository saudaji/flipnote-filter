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

async function checkLayout(page) {
  return page.evaluate(() => {
    const pane = [...document.querySelectorAll('#palettes .cs-pane')].find(e => e.offsetParent);
    const bank = pane?.querySelector('.cs-bank:not([hidden])');
    if (!bank) return null;
    const wheel = bank.querySelector('.cs-wheel');
    const chips = [...bank.querySelectorAll('.cs-chip')];
    pane.scrollLeft = 0;
    const bounds = pane.getBoundingClientRect(), r = wheel.getBoundingClientRect();
    const sizes = chips.filter(el => el.offsetWidth).map(el => el.getBoundingClientRect());
    const margins = sizes.slice(1).map((box, i) => box.left - sizes[i].right);
    const trackWidth = parseFloat(getComputedStyle(pane).getPropertyValue('--cam-ficha'));
    const bad = chips.filter(el => el.offsetWidth).flatMap(el => {
      const box = el.getBoundingClientRect();
      if (Math.abs(box.width - trackWidth) <= 1 && Math.abs(box.height - 44) <= 1 && el.scrollWidth <= el.clientWidth + 1 &&
        box.top >= bounds.top - 1 && box.bottom <= bounds.bottom + 1) return [];
      return [{ name: el.getAttribute('aria-label') || el.textContent.trim(), width: box.width, height: box.height,
        client: el.clientWidth, scroll: el.scrollWidth, offset: box.top - bounds.top }];
    });
    const next = [...pane.querySelectorAll('button')].filter(e => e.offsetWidth)
      .map(e => e.getBoundingClientRect()).filter(b => b.left > r.left).sort((a,b) => a.left-b.left)[0];
    return {clean:bad.length === 0,bad,margins,trackWidth,width:r.width,height:r.height,leading:Math.abs(r.left-bounds.left),gap:next ? next.left-r.right : 8,
      sliders:bank.querySelectorAll('[role="slider"]:not([hidden])').length,
      count:chips.filter(c=>c.getAttribute('role')!=='switch').length,old:document.querySelectorAll('#palettes .cs-knob').length};
  });
}

async function checkCameraStrip(page, wheel, context, measureFilm) {
  const pane = page.locator('#palettes .cs-pane:visible');
  await pane.evaluate(async el => {
    el.scrollLeft = 0;
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
  });
  const dial = await wheel.boundingBox();
  const result = await pane.evaluate((el,measure) => {
    const clip = el.getBoundingClientRect(), start = el.scrollLeft;
    el.scrollLeft = 0;
    const controls = [...el.querySelectorAll('.cs-wheel, button')].filter(k => k.offsetWidth);
    const full = r => r.left >= clip.left-.5 && r.right <= clip.right+.5;
    const boxes = controls.map(k => k.getBoundingClientRect());
    const overflow = el.scrollWidth > el.clientWidth + 1;
    const peek = boxes.find(r => r.left < clip.right-.5 && r.right > clip.right+.5);
    const masked = getComputedStyle(el).maskImage !== 'none';
    const errors = [];
    for (const k of controls) {
      el.scrollLeft += k.getBoundingClientRect().left-clip.left;
      if (!full(k.getBoundingClientRect())) errors.push(k.getAttribute('aria-label') || k.innerText);
    }
    el.scrollLeft = start;
    return {left:clip.left,right:clip.right,overflow,errors,whole:boxes.filter(full).length,
      peek:peek ? clip.right-peek.left : 0,masked,measure};
  },measureFilm);
  assert.ok(dial && Math.abs(result.left-dial.x)<1 && dial.x+dial.width<=result.right+1, context+' · rueda entera dentro de la tira');
  assert.deepEqual(result.errors,[],context+' · todos los mandos se alcanzan enteros');
  if (result.overflow) assert.ok(result.whole >= 2 && Math.abs(result.peek - 16) <= 1 && result.masked, context+' · asomo y dos mandos: '+JSON.stringify(result));
  if (measureFilm) {
    assert.equal(result.whole,3,context+' · tres mandos enteros al entrar en FILM');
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
  for (const key of ['sono','wmp','fusion','scrash','sflow']) {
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
      const checked = new Set();
      let pages = 0, overflowing = 0, seed = 34;
      const families = await page.evaluate(()=>Object.entries(CAM_FAMILIES).flatMap(([f,c])=>c.variants.filter(v=>!v.oculta).map(v=>[f,v.id])));
      for (const [family,variant] of families) {
        await page.evaluate(([f,v])=>flipShell.pickCam(f,v),[family,variant]);
        await page.locator('#deckAdjust').click();
        for (const sec of await page.evaluate(()=>flipConsole.state().sections)) {
          await abreSeccion(page, sec);
          const layout = await checkLayout(page);
          if (!layout) continue;
          const bank = page.locator('#palettes .cs-bank:visible'), wheel = bank.getByRole('slider');
          const filmStart = family==='FILM' && sec==='cam' && !checked.has('scroll');
          overflowing += Number(await checkCameraStrip(page,wheel,[piel,width,family,variant,sec].join(' / '),filmStart));
          if (!layout.count) continue;
          pages++;
          assert.ok(layout.clean && layout.old===0 && layout.sliders===1 && Math.abs(layout.width-layout.trackWidth)<=1 && Math.abs(layout.height-44)<=1 && layout.margins.every(gap=>gap>=7.99) && layout.leading<1 && layout.gap>=7.99, family+'/'+sec+' '+JSON.stringify(layout));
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
              assert.ok(await strip.evaluate(el=>el.scrollLeft>0),'la tira se desliza con el dedo');
              const y = target.y + 12;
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
            if (ENGINE!=='chromium') assert.ok(await strip.evaluate(el=>el.scrollLeft>0),'la tira se desliza');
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
            assert.equal(await wheel.getAttribute('aria-label'),label);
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
      assert.deepEqual(errors,[]);
      await context.close();
      const racks = await checkModules(browser,width,height,piel);
      console.log(piel,width,'asomo en',overflowing,'páginas de cámara y',racks,'páginas de bastidor con desplazamiento');
    }
    console.log('TIRAS 4–6',JSON.stringify({pages:shortStrips,maxEndGap}));
  } catch (error) { console.error(location); throw error; } finally {await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});

