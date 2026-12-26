'use strict';
// Browser test: frames from a video file, and from a TikTok link through the user's Apify account. Run: node test/videoframes-ui.test.cjs
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFileSync } = require('child_process');
const assert = require('assert');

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
  return undefined; // let playwright try its own default
}

(async () => {
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch({ headless: true, executablePath: findChromium(), args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  let failed = 0;
  const step = async (name, fn) => { try { await fn(); console.log('ok - ' + name); } catch (e) { failed++; console.log('not ok - ' + name + '\n  ' + (e && e.message)); } };
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('file://' + path.resolve(__dirname, '..', 'index.html'));
  await page.waitForSelector('.rmk-app');

  // a real 2-second video, made by the browser itself
  const b64 = await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 320; c.height = 568;
    const g = c.getContext('2d');
    const rec = new MediaRecorder(c.captureStream(25), { mimeType: 'video/webm' });
    const parts = []; rec.ondataavailable = (e) => parts.push(e.data);
    const stopped = new Promise((r) => { rec.onstop = r; });
    rec.start();
    for (let i = 0; i < 50; i++) { g.fillStyle = ['#c00', '#0a0', '#00c', '#cc0'][Math.floor(i / 13)]; g.fillRect(0, 0, 320, 568); await new Promise((r) => setTimeout(r, 40)); }
    rec.stop(); await stopped;
    const buf = new Uint8Array(await new Blob(parts).arrayBuffer());
    let s = ''; for (const b of buf) s += String.fromCharCode(b);
    return btoa(s);
  });
  const video = { name: 'my clip.webm', mimeType: 'video/webm', buffer: Buffer.from(b64, 'base64') };

  await step('signed out: a video file gives frames and stays on this device', async () => {
    await page.locator('.rmk-videofile').setInputFiles(video);
    await page.waitForFunction(() => /nothing was uploaded or charged/.test(document.querySelector('[data-panel="remake"] .rmk-status').textContent), null, { timeout: 30000 });
    assert.strictEqual(await page.locator('.rmk-strip img').count(), 4);
  });

  await page.evaluate((data) => {
    window.rmkHandle.destroy();
    window.__calls = []; window.__saved = []; window.__videos = []; window.__gone = []; window.__social = 'ok'; window.__videoFail = false; window.__orderFail = false;
    const clip = () => new Blob([Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0))], { type: 'video/webm' });
    const api = async (p) => { window.__calls.push(p); if (p === '/v1/effects/keys') return { services: [{ provider: 'apify', connected: true }] }; throw new Error('unexpected ' + p); };
    const apiRaw = async (p, o) => {
      window.__calls.push(p);
      if (p === '/v1/effects/remake/social-video') {
        if (window.__social === '404') return new Response('{}', { status: 404 });
        if (window.__social === 'error') return new Response(JSON.stringify({ error: 'Your Apify account has no credit.' }), { status: 402 });
        return new Response(clip(), { status: 200, headers: { 'X-Remake-Caption': encodeURIComponent('Dance café 🎵\nmore') } });
      }
      if (p.indexOf('/v1/store/files') === 0 && o && o.method === 'PUT' && p.indexOf('Syok%20Remake%20videos') > 0) {
        if (window.__videoFail) return new Response(JSON.stringify({ message: 'Not enough space.' }), { status: 403 });
        window.__videos.push({ path: p, type: o.headers['Content-Type'], size: o.body.size });
        return new Response(JSON.stringify({ file: { id: 'vid' + window.__videos.length, url: 'https://w.example/m/vid' + window.__videos.length + '.webm' } }), { status: 201 });
      }
      if (p.indexOf('/v1/store/files/') === 0 && o && o.method === 'DELETE') window.__gone.push(p);
      if (window.__orderFail && o && o.method === 'PUT') return new Response('{}', { status: 500 });
      if (p.indexOf('/v1/store/files') === 0) { if (o && o.method === 'POST' || o && o.method === 'PUT') window.__saved.push(o.body); return new Response(JSON.stringify({ files: [] }), { status: 200 }); }
      throw new Error('unexpected ' + p);
    };
    window.rmkHandle = window.SyokRemakeUI.mount(document.getElementById('app'), { api, apiRaw });
  }, b64);
  const status = () => page.locator('[data-panel="remake"] .rmk-status').innerText();
  const waitStatus = (re) => page.waitForFunction((s) => new RegExp(s).test(document.querySelector('[data-panel="remake"] .rmk-status').textContent), re.source, { timeout: 30000 });

  const saved = () => page.evaluate(async () => Promise.all(window.__saved.map(async (b) => JSON.parse(typeof b === 'string' ? b : await b.text()))));
  const pick = async () => { await page.evaluate(() => { window.__saved = []; }); await page.locator('.rmk-videofile').setInputFiles([]); await page.locator('.rmk-videofile').setInputFiles(video); };

  await step('signed in: a video file gives 4 frames, and the video, pictures and plan are saved', async () => {
    assert.match(await page.locator('.rmk-fileline').innerText(), /saved to your Syok storage \(up to 90 MB\)/);
    await pick();
    await waitStatus(/Saved under All tasks, with the video/);
    assert.strictEqual(await page.locator('.rmk-strip img').count(), 4);
    assert.match(await status(), /Nothing was charged/);
    assert.ok(!(await page.locator('.rmk-getframes').isVisible()) && !(await page.locator('.rmk-social').isVisible()));
    const colours = await page.locator('.rmk-strip img').evaluateAll((l) => new Set(l.map((i) => i.src)).size);
    assert.ok(colours >= 3, 'frames come from different moments: ' + colours);
    const up = await page.evaluate(() => window.__videos);
    assert.strictEqual(up.length, 1); assert.strictEqual(up[0].type, 'video/webm'); assert.ok(up[0].size > 0);
    const list = await saved();
    assert.strictEqual(list.length, 1);
    assert.strictEqual(list[0].title, 'my clip'); assert.strictEqual(list[0].link, ''); assert.strictEqual(list[0].frames.length, 4);
    assert.strictEqual(list[0].video.url, 'https://w.example/m/vid1.webm');
  });

  await step('the saved remake shows the video and has no Reopen button', async () => {
    const href = await page.locator('.rmk-task-link').first().getAttribute('href');
    await page.evaluate((h) => { location.hash = h; }, href);
    await page.locator('.rmk-order-video').waitFor({ timeout: 3000 });
    assert.strictEqual(await page.locator('.rmk-order-video').getAttribute('src'), 'https://w.example/m/vid1.webm#t=0.001', 'the small time makes an iPhone show the first picture');
    assert.notStrictEqual(await page.locator('.rmk-order-video').getAttribute('playsinline'), null, 'plays in the page on an iPhone');
    assert.strictEqual(await page.locator('.rmk-order-reopen').count(), 0);
    assert.match(await page.locator('.rmk-order-info').innerText(), /Your video file[\s\S]*web address/);
    assert.match(await page.locator('.rmk-order-info').innerText(), /scenes planned from 4 reference frames/);
    assert.ok(!/Final test|Reopen/i.test(await page.locator('.rmk-order-info').innerText()));
    await page.evaluate(() => { location.hash = '#/remake'; });
  });

  await step('a video the storage refuses: the plan is still saved and the reason is said', async () => {
    await page.evaluate(() => { window.__videoFail = true; });
    await pick();
    await waitStatus(/The video itself was not saved: Not enough space/);
    const list = await saved();
    assert.strictEqual(list.length, 1); assert.strictEqual(list[0].video, undefined);
    await page.evaluate(() => { window.__videoFail = false; });
  });

  await step('if the remake cannot be saved, its video is deleted again', async () => {
    await page.evaluate(() => { window.__orderFail = true; });
    await pick();
    await waitStatus(/could not be saved to your storage/);
    await page.waitForFunction(() => window.__gone.length === 1, null, { timeout: 5000 });
    assert.ok(!/Saved under All tasks/.test(await status()));
    await page.evaluate(() => { window.__orderFail = false; });
  });

  await step('a file that is not a video says what to do instead', async () => {
    await page.locator('.rmk-videofile').setInputFiles({ name: 'x.mp4', mimeType: 'video/mp4', buffer: Buffer.from('not a video') });
    await waitStatus(/could not read that video/);
    assert.ok(!(await page.locator('.rmk-refs').isVisible()));
  });

  const check = async () => {
    await page.locator('.rmk-link').fill('https://www.tiktok.com/@a/video/7398101551744552225?_t=1');
    await page.getByRole('button', { name: 'Check the link' }).click();
    await waitStatus(/Link understood/);
  };

  await step('checking a TikTok link spends nothing; the read is a separate, explained button', async () => {
    await check();
    assert.ok(await page.locator('.rmk-social').isVisible());
    assert.match(await page.locator('.rmk-socialnote').innerText(), /US\$0\.05/);
    assert.ok(await page.evaluate(() => !window.__calls.includes('/v1/effects/remake/social-video')));
  });

  await step('old engine and Apify errors are explained', async () => {
    await page.evaluate(() => { window.__social = '404'; });
    await page.locator('.rmk-social').click(); await waitStatus(/Update my router/);
    await page.evaluate(() => { window.__social = 'error'; });
    await page.locator('.rmk-social').click(); await waitStatus(/no credit/);
  });

  await step('pressing it gives frames and saves the remake once, with its frames', async () => {
    await page.evaluate(() => { window.__social = 'ok'; window.__saved = []; });
    await page.locator('.rmk-social').click();
    await waitStatus(/Saved under All tasks/);
    assert.strictEqual(await page.locator('.rmk-strip img').count(), 4);
    const list = await saved();
    assert.strictEqual(list.length, 1);
    assert.strictEqual(list[0].title, 'Dance café 🎵');
    assert.strictEqual(list[0].frames.length, 4);
    assert.strictEqual(list[0].link, 'https://www.tiktok.com/@a/video/7398101551744552225');
  });

  await step('fits a phone screen, no page errors', async () => {
    await page.setViewportSize({ width: 375, height: 800 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    assert.deepStrictEqual(errors, []);
  });

  await browser.close();
  console.log(failed ? failed + ' failed' : 'all passed');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
