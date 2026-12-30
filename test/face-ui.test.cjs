'use strict';
// Browser test of the Face reference sheet panel on the real page, with the real 32 MB GNM files served from a local http server.
// Run: node test/face-ui.test.cjs   (needs playwright-core and Chromium, like test/ui.test.cjs). No outside network is used or allowed.
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');
const assert = require('assert');
const { execFileSync } = require('child_process');

function loadPlaywright() {
  try { return require('playwright-core'); } catch (e) { /* fall through */ }
  for (const dir of (process.env.NODE_PATH || '').split(path.delimiter).concat(['/opt/npm-tools/node_modules', '/opt/node-tools/node_modules'])) {
    if (!dir) continue;
    try { return require(path.join(dir, 'playwright-core')); } catch (e) { /* next */ }
  }
  throw new Error('playwright-core is not installed');
}
function findChromium() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  const cache = path.join(os.homedir(), '.cache', 'ms-playwright');
  if (fs.existsSync(cache)) {
    for (const d of fs.readdirSync(cache).filter((n) => n.startsWith('chromium'))) {
      for (const rel of ['chrome-linux/chrome', 'chrome-linux64/chrome', 'chrome-headless-shell-linux64/chrome-headless-shell']) {
        const p = path.join(cache, d, rel);
        if (fs.existsSync(p)) return p;
      }
    }
  }
  for (const bin of ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable']) {
    try { return execFileSync('which', [bin], { encoding: 'utf8' }).trim(); } catch (e) { /* next */ }
  }
  return undefined;
}

const ROOT = path.resolve(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.bin': 'application/octet-stream' };
function serve() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html';
      const file = path.join(ROOT, rel);
      if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('no'); return; }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}
function pngSize(buf) {
  assert.deepStrictEqual([...buf.slice(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], 'not a PNG');
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
}

(async () => {
  const { chromium } = loadPlaywright();
  let browser;
  try { browser = await chromium.launch({ headless: true, executablePath: findChromium(), args: ['--no-sandbox'] }); } catch (e) {
    console.error('CANNOT LAUNCH CHROMIUM: ' + e.message.split('\n')[0] + '\nTests did NOT run.'); process.exit(2);
  }
  const server = await serve();
  const origin = 'http://127.0.0.1:' + server.address().port;
  const errors = [], requests = [];
  let passed = 0;
  const step = async (name, fn) => {
    try { await fn(); passed++; console.log('ok   - ' + name); } catch (e) { console.log('FAIL - ' + name + '\n       ' + e.message); process.exitCode = 1; }
  };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('request', (r) => requests.push({ url: r.url(), method: r.method() }));
  await page.goto(origin + '/index.html');
  await page.waitForSelector('.rmk-app');
  const gnmRequests = () => requests.filter((r) => /\/gnm\//.test(r.url));

  await step('page start and opening the panel download nothing from GNM (the 32 MB is lazy)', async () => {
    assert.strictEqual(gnmRequests().length, 0);
    await page.locator('.rmk-face-sum').click();
    await page.locator('.rmk-face-make').waitFor({ state: 'visible' });
    await page.waitForTimeout(500);
    assert.strictEqual(gnmRequests().length, 0, 'GNM requested before the button was pressed');
    assert.ok((await page.locator('.rmk-face-body').innerText()).includes('not a photo'));
    assert.ok((await page.locator('.rmk-face-body').innerText()).includes('32 MB'));
  });

  await step('controls: gender, ethnicity, seed, 20 expression choices with four ticked, a 7th cannot be ticked', async () => {
    assert.deepStrictEqual(await page.locator('.rmk-face-gender option').allInnerTexts(), ['Female', 'Male']);
    assert.strictEqual(await page.locator('.rmk-face-eth option').count(), 4);
    assert.strictEqual(await page.locator('.rmk-face-expr input').count(), 20);
    assert.strictEqual(await page.locator('.rmk-face-expr input:checked').count(), 4);
    await page.locator('.rmk-face-expr input[value="snarl"]').check();
    await page.locator('.rmk-face-expr input[value="squint"]').check();
    assert.strictEqual(await page.locator('.rmk-face-expr input:checked').count(), 6);
    await page.locator('.rmk-face-expr input[value="pucker"]').click(); // a 7th: must be refused
    assert.strictEqual(await page.locator('.rmk-face-expr input:checked').count(), 6, 'a 7th expression got ticked');
    assert.ok((await page.locator('.rmk-face-status').innerText()).includes('Up to 6'));
    await page.locator('.rmk-face-expr input[value="squint"]').uncheck();
    await page.locator('.rmk-face-expr input[value="snarl"]').uncheck();
    assert.strictEqual(await page.locator('.rmk-face-expr input:checked').count(), 4);
  });

  await step('Make the sheet loads GNM from this site only, then draws a non-blank sheet with all nine views', async () => {
    await page.locator('.rmk-face-gender').selectOption('male');
    await page.locator('.rmk-face-eth').selectOption('white');
    await page.locator('.rmk-face-seed').fill('7');
    await page.locator('.rmk-face-make').click();
    await page.locator('.rmk-face-out').waitFor({ state: 'visible', timeout: 120000 });
    const g = gnmRequests().map((r) => r.url.split('/gnm/')[1]);
    for (const f of ['gnm.mjs', 'data/gnm-head.json', 'data/gnm-head-core.bin', 'data/gnm-head-identity.bin', 'data/gnm-head-expression.bin', 'data/gnm-head-pose.bin', 'data/gnm-head-sampler.bin']) assert.ok(g.includes(f), f + ' was not loaded');
    for (const r of requests) assert.ok(r.url.startsWith(origin) || r.url.startsWith('data:') || r.url.startsWith('blob:'), 'outside request: ' + r.url);
    const info = await page.locator('.rmk-face-canvas').evaluate((c) => {
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let dark = 0, light = 0; for (let i = 0; i < d.length; i += 4 * 97) { const l = d[i] + d[i + 1] + d[i + 2]; if (l < 420) dark++; else light++; }
      return { w: c.width, h: c.height, dark, light };
    });
    assert.ok(info.w >= 1300 && info.h >= 800, 'sheet size ' + info.w + 'x' + info.h);
    assert.ok(info.dark > 200 && info.light > 200, 'sheet looks blank: ' + JSON.stringify(info));
    assert.strictEqual(await page.locator('.rmk-face-views button').count(), 9);
    assert.ok((await page.locator('.rmk-face-status').innerText()).includes('This is a 3D reference render.'));
  });

  await step('Download the sheet gives a real PNG with the agreed file name', async () => {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.rmk-face-dl-sheet').click()]);
    assert.strictEqual(dl.suggestedFilename(), 'syok-face-ref_male-white-s7_sheet.png');
    const p = await dl.path(); const s = pngSize(fs.readFileSync(p));
    const cw = await page.locator('.rmk-face-canvas').evaluate((c) => [c.width, c.height]);
    assert.deepStrictEqual([s.w, s.h], cw);
  });

  await step('Download Front gives a 512 x 640 PNG, Download Wink left too', async () => {
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.rmk-face-views button', { hasText: 'Download Front' }).click()]);
    assert.strictEqual(dl.suggestedFilename(), 'syok-face-ref_male-white-s7_front.png');
    const s = pngSize(fs.readFileSync(await dl.path())); assert.deepStrictEqual([s.w, s.h], [512, 640]);
    const [d2] = await Promise.all([page.waitForEvent('download'), page.locator('.rmk-face-views button', { hasText: 'Download Wink left' }).click()]);
    assert.strictEqual(d2.suggestedFilename(), 'syok-face-ref_male-white-s7_expr-wink-left.png');
  });

  await step('Use as character reference fills the Reference box through the same setReference path, and starts nothing', async () => {
    const before = requests.length;
    await page.locator('.rmk-face-use').click();
    const ref = await page.evaluate(() => { const r = window.rmkHandle.getReference(); return { source: r.source, id: r.primary.id, name: r.primary.name, png: r.primary.src.slice(0, 22), extras: r.extras.map((e) => e.id), seed: r.settings.seed }; });
    assert.strictEqual(ref.source, 'face-sheet'); assert.strictEqual(ref.id, 'front'); assert.strictEqual(ref.png, 'data:image/png;base64,');
    assert.strictEqual(ref.extras.length, 9); assert.ok(ref.extras.includes('sheet') && ref.extras.includes('expr-happy')); assert.strictEqual(ref.seed, 7);
    assert.ok((await page.locator('.rmk-ref-main').evaluate((e) => e.style.backgroundImage)).startsWith('url("data:image/png'));
    assert.ok((await page.locator('.rmk-ref-main').getAttribute('aria-label')).includes('syok-face-ref_male-white-s7_front.png'));
    assert.strictEqual(requests.slice(before).length, 0, 'the button made a network request');
    assert.ok(!requests.some((r) => r.method !== 'GET'), 'a non-GET request was made');
  });

  await step('Add reference (an uploaded picture) goes through the same setReference path', async () => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    await page.locator('.rmk-refile').setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: png });
    await page.waitForFunction(() => window.rmkHandle.getReference() && window.rmkHandle.getReference().source === 'upload');
    const r = await page.evaluate(() => window.rmkHandle.getReference());
    assert.strictEqual(r.primary.name, 'me.png'); assert.ok(r.primary.src.startsWith('data:image/png')); assert.deepStrictEqual(r.extras, []);
  });

  await step('same seed again gives the same front view (deterministic in the browser too)', async () => {
    const grab = () => page.locator('.rmk-face-use').click().then(() => page.evaluate(() => window.rmkHandle.getReference().primary.src));
    const a = await grab();
    await page.locator('.rmk-face-make').click();
    await page.waitForFunction(() => /Done/.test(document.querySelector('.rmk-face-status').textContent) && !document.querySelector('.rmk-face-make').disabled, null, { timeout: 120000 });
    const b = await grab();
    assert.strictEqual(a, b);
    await page.locator('.rmk-face-seed').fill('8');
    await page.locator('.rmk-face-make').click();
    await page.waitForFunction(() => !document.querySelector('.rmk-face-make').disabled && /Done/.test(document.querySelector('.rmk-face-status').textContent));
    const c = await grab();
    assert.notStrictEqual(a, c);
  });

  await step('the panel fits a phone screen with no sideways scrolling', async () => {
    await page.setViewportSize({ width: 375, height: 800 });
    const over = await page.evaluate(() => { const b = document.querySelector('.rmk-face-body').getBoundingClientRect(); const m = document.querySelector('.rmk-main'); return { right: b.right, vw: window.innerWidth, scroll: m.scrollWidth - m.clientWidth }; });
    assert.ok(over.right <= over.vw + 1 && over.scroll <= 1, JSON.stringify(over));
  });

  await step('the panel still fits a phone screen with wider fonts (other machines draw text wider)', async () => {
    const tag = await page.addStyleTag({ content: '.rmk-app, .rmk-app * { letter-spacing: 2px !important; }' });
    const over = await page.evaluate(() => { const m = document.querySelector('.rmk-main'); const out = [...document.querySelectorAll('.rmk-face-body *')].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1).map((e) => e.className + ' ' + Math.round(e.getBoundingClientRect().right)).slice(0, 6); return { scroll: m.scrollWidth - m.clientWidth, out }; });
    await tag.evaluate((n) => n.remove());
    assert.ok(over.scroll <= 1 && !over.out.length, JSON.stringify(over));
  });

  await step('no console or page errors', async () => { assert.deepStrictEqual(errors, []); });

  await browser.close(); server.close();
  console.log(passed + ' passed' + (process.exitCode ? ', FAILURES above' : ''));
})();
