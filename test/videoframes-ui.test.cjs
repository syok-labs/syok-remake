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

  await page.evaluate((data) => {
    window.rmkHandle.destroy();
    window.__calls = []; window.__saved = []; window.__social = 'ok';
    const clip = () => new Blob([Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0))], { type: 'video/webm' });
    const api = async (p) => { window.__calls.push(p); if (p === '/v1/effects/keys') return { services: [{ provider: 'apify', connected: true }] }; throw new Error('unexpected ' + p); };
    const apiRaw = async (p, o) => {
      window.__calls.push(p);
      if (p === '/v1/effects/remake/social-video') {
        if (window.__social === '404') return new Response('{}', { status: 404 });
        if (window.__social === 'error') return new Response(JSON.stringify({ error: 'Your Apify account has no credit.' }), { status: 402 });
        return new Response(clip(), { status: 200, headers: { 'X-Remake-Caption': encodeURIComponent('Dance café 🎵\nmore') } });
      }
      if (p.indexOf('/v1/store/files') === 0) { if (o && o.method === 'POST' || o && o.method === 'PUT') window.__saved.push(o.body); return new Response(JSON.stringify({ files: [] }), { status: 200 }); }
      throw new Error('unexpected ' + p);
    };
    window.rmkHandle = window.SyokRemakeUI.mount(document.getElementById('app'), { api, apiRaw });
  }, b64);
  const status = () => page.locator('[data-panel="remake"] .rmk-status').innerText();
  const waitStatus = (re) => page.waitForFunction((s) => new RegExp(s).test(document.querySelector('[data-panel="remake"] .rmk-status').textContent), re.source, { timeout: 30000 });

  await step('a video file gives 4 frames on this device, with no server call', async () => {
    const before = await page.evaluate(() => window.__calls.length);
    await page.locator('.rmk-videofile').setInputFiles(video);
    await waitStatus(/reference frames taken/);
    assert.strictEqual(await page.locator('.rmk-strip img').count(), 4);
    assert.match(await status(), /nothing was uploaded or charged/);
    assert.ok(!(await page.locator('.rmk-getframes').isVisible()) && !(await page.locator('.rmk-social').isVisible()));
    assert.strictEqual(await page.evaluate(() => window.__calls.length), before);
    const colours = await page.locator('.rmk-strip img').evaluateAll((l) => new Set(l.map((i) => i.src)).size);
    assert.ok(colours >= 3, 'frames come from different moments: ' + colours);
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
    await page.evaluate(() => { window.__social = 'ok'; });
    await page.locator('.rmk-social').click();
    await waitStatus(/Saved under All tasks/);
    assert.strictEqual(await page.locator('.rmk-strip img').count(), 4);
    const saved = await page.evaluate(async () => Promise.all(window.__saved.map(async (b) => JSON.parse(typeof b === 'string' ? b : await b.text()))));
    assert.strictEqual(saved.length, 1);
    assert.strictEqual(saved[0].title, 'Dance café 🎵');
    assert.strictEqual(saved[0].frames.length, 4);
    assert.strictEqual(saved[0].link, 'https://www.tiktok.com/@a/video/7398101551744552225');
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
