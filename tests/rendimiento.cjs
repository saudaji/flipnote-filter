// Regresión de latencia en el visor y el carrete, con Chrome y FLIP_URL.
// Uso: node tests/rendimiento.cjs [--json] [--cdp http://127.0.0.1:9222]
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright-core');
const H = require('./lib/harness.cjs');

const args = process.argv.slice(2);
const json = args.includes('--json');
const cdpAt = args.indexOf('--cdp');
const remote = cdpAt < 0 ? null : args[cdpAt + 1];
const url = process.env.FLIP_URL || 'http://127.0.0.1:8760';
const rate = 4;
const limit = 1.5;
const shots = [['DSI', 'STD', 350], ['FILM', 'RETRATO400', 650], ['CLON', null, 600]];
const resolutions = [[1280, 720], [1920, 1080]];
const contextOptions = remote
  ? { viewport: null, deviceScaleFactor: undefined, isMobile: undefined, hasTouch: true, userAgent: undefined }
  : H.PIXEL;
const med = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const range = values => [Math.min(...values), Math.max(...values)];

async function throttle(context, page) {
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
}

async function measureBoot(browser) {
  const context = await browser.newContext({ ...contextOptions, serviceWorkers: 'block' });
  try {
    if (remote) await context.grantPermissions(['camera'], { origin: new URL(url).origin });
    await context.addInitScript(() => {
      window.__longTasks = [];
      new PerformanceObserver(list => {
        for (const entry of list.getEntries()) window.__longTasks.push(entry.duration);
      }).observe({ type: 'longtask', buffered: true });
    });
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    await throttle(context, page);
    const start = Date.now();
    await page.goto(url, { waitUntil: 'load' });
    await page.locator('#btnSplashOriginal').waitFor({ state: 'visible' });
    const door = Date.now() - start;
    const startup = await page.evaluate(() => {
      const transfers = [
        ...performance.getEntriesByType('navigation'),
        ...performance.getEntriesByType('resource'),
      ];
      return {
        bytes: transfers.reduce((sum, item) => sum + (item.transferSize || item.encodedBodySize || 0), 0),
        requests: transfers.length,
        longSum: __longTasks.reduce((sum, duration) => sum + duration, 0),
        longMax: Math.max(0, ...__longTasks),
      };
    });
    await page.evaluate(() => {
      window.__firstFrame = 0;
      const render = _renderCamEngineFrame;
      _renderCamEngineFrame = function (...args) {
        const val = render.apply(this, args);
        if (!window.__firstFrame) window.__firstFrame = performance.now();
        return val;
      };
    });
    const touch = await page.evaluate(() => performance.now());
    await page.locator('#btnSplashOriginal').tap();
    await page.waitForFunction(() => window.__firstFrame > 0);
    const frame = await page.evaluate(t0 => window.__firstFrame - t0, touch);
    await page.waitForTimeout(1500);
    await H.cierraPrimera(page);
    const folded = page.locator('#navCameraToggle[aria-expanded="false"]:not([hidden])');
    if (await folded.isVisible()) await folded.click();
    const tap = async (selector, ready) => {
      const t0 = await page.evaluate(() => performance.now());
      await page.locator(selector).first().tap();
      await page.waitForFunction(ready);
      return page.evaluate(t => new Promise(resolve => {
        requestAnimationFrame(() => requestAnimationFrame(now => resolve(now - t)));
      }), t0);
    };
    const variants = await tap('#navRail [data-nav-open="variants"]', () => !!document.querySelector('#navPicker[open]'));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    const camera = await tap('#navStrip [data-strip-family="OSCAM"]', () => camFamily === 'OSCAM');
    await page.evaluate(() => {
      window.__vectorFrames = [];
      const draw = _renderCamEngineFrame;
      _renderCamEngineFrame = function (...args) {
        const t0 = performance.now();
        const result = draw.apply(this, args);
        if (camFamily === 'OSCAM' && camVariant === 'STD' && args[5]?.path === 'preview') __vectorFrames.push(performance.now() - t0);
        return result;
      };
    });
    await page.waitForFunction(() => window.__vectorFrames.length >= 12);
    const vector = med(await page.evaluate(() => window.__vectorFrames.slice(2)));
    return { door, ...startup, frame, variants, camera, vector };
  } finally {
    await context.close();
  }
}

// Medida oficial de Neon (ticket 44, measureShutter). El reloj vive en la
// página y se detiene cuando termina flipCarrete.add. Se sondea fuera del intervalo.
async function measureShutter(browser, w, h) {
  const { context, page } = await H.openFlip(browser, {
    carrete: true,
    context: contextOptions,
    sceneCamera: { scene: 'roomLit', w, h, fps: 30 },
  });
  try {
    page.setDefaultTimeout(6000);
    await page.waitForTimeout(800);
    await H.cierraPrimera(page);
    await page.waitForTimeout(400);
    await page.addScriptTag({ path: path.join(__dirname, 'lib/clon-refs.js') });
    await throttle(context, page);
    const byFam = {};
    for (const [fam, vari] of shots) {
      await H.pickCamera(page, fam, vari || undefined);
      if (fam === 'CLON') {
        const active = await page.evaluate(async () => {
          const look = await flipClon.adopt(clonRefs.duotone(400));
          return !!(look && flipClon.use(look.id) && flipClon.state().current === look.id);
        });
        assert.ok(active, 'CLON debe disparar con un look activo');
      }
      await page.waitForTimeout(700);
      const samples = [];
      for (let r = 0; r < 3; r++) {
        const m = await page.evaluate(async () => {
          const prev = (await flipCarrete.list()).length;
          const t0 = performance.now();
          let tJpeg = 0, tRoll = 0;
          const origAdd = flipCarrete.add;
          const done = new Promise(resolve => {
            flipCarrete.add = async function (...args) {
              tJpeg = performance.now() - t0;
              const res = await origAdd.apply(this, args);
              tRoll = performance.now() - t0;
              flipCarrete.add = origAdd;
              resolve();
              return res;
            };
          });
          document.getElementById('deckShutter').click();
          await Promise.race([done, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout shutter')), 15000))]);
          const after = (await flipCarrete.list()).length;
          return { totalMs: +tRoll.toFixed(1), beforeIdbMs: +tJpeg.toFixed(1), idbMs: +(tRoll - tJpeg).toFixed(1), added: after - prev };
        });
        assert.equal(m.added, 1, fam + ' debe guardar una toma');
        samples.push(m);
        await page.waitForTimeout(500);
      }
      const times = samples.map(s => s.totalMs);
      byFam[fam] = {
        medianTotalMs: med(times),
        rangeTotalMs: range(times),
        medianBeforeIdbMs: med(samples.map(s => s.beforeIdbMs)),
        medianIdbMs: med(samples.map(s => s.idbMs)),
        samples,
      };
    }
    return byFam;
  } finally {
    await context.close();
  }
}

async function collect(browser) {
  const boot = [];
  for (let i = 0; i < 3; i++) boot.push(await measureBoot(browser));
  const shutter = {};
  for (const [w, h] of resolutions) shutter[w + 'x' + h] = await measureShutter(browser, w, h);
  return { rate, boot, shutter };
}

async function main() {
  if (cdpAt >= 0 && (!remote || remote.startsWith('--'))) throw Error('Falta la URL después de --cdp');
  const browser = remote ? await chromium.connectOverCDP(remote, { timeout: 5000 }) : await H.launch();
  let timeout;
  try {
    const data = await Promise.race([
      collect(browser),
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(Error('La medición superó 85 s')), 85000);
      }),
    ]);
    const failures = [];
    const verify = (name, value, goal) => {
      if (value > goal * limit) failures.push(name + ' ' + value + ' > ' + goal * limit);
    };
    const bootGoals = { door: 900, longSum: 400, longMax: 200, frame: 300, variants: 100, camera: 150, bytes: 2000000, vector: 10 };
    const summary = Object.fromEntries(Object.keys(data.boot[0]).map(key => {
      const values = data.boot.map(row => row[key]);
      return [key, { median: med(values), range: range(values) }];
    }));
    for (const [key, goal] of Object.entries(bootGoals)) verify(key, summary[key].median, goal);
    for (const [res, families] of Object.entries(data.shutter)) {
      for (const [family, , goal] of shots) {
        verify(res + ' ' + family, families[family].medianTotalMs, res === '1920x1080' ? goal * 2 : goal);
      }
    }
    if (json) console.log(JSON.stringify({ ...data, summary, failures }, null, 2));
    else {
      console.table(summary);
      for (const [res, families] of Object.entries(data.shutter)) {
        for (const [family, sample] of Object.entries(families)) {
          console.log(`CPU ×${rate} · ${res} · ${family} · ${sample.medianTotalMs} ms (${sample.rangeTotalMs.join('–')})`);
        }
      }
    }
    assert.deepEqual(failures, []);
    if (!json) console.log('RENDIMIENTO PASS');
  } finally {
    clearTimeout(timeout);
    await browser.close();
  }
}
main().catch(err => { console.error(err); process.exitCode = 1; });
