'use strict';
// "Use my own shot list", the whole way in a real browser with a fake bridge: no network, nothing paid. Run: node test/shotlist-ui.test.cjs
// SHOT_DIR=/some/folder also saves screenshots.
const path = require('path'), fs = require('fs'), os = require('os'), assert = require('assert');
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
  if (fs.existsSync(cache)) for (const d of fs.readdirSync(cache).filter((n) => n.startsWith('chromium'))) for (const rel of ['chrome-linux/chrome', 'chrome-linux64/chrome', 'chrome-headless-shell-linux64/chrome-headless-shell']) if (fs.existsSync(path.join(cache, d, rel))) return path.join(cache, d, rel);
  for (const bin of ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable']) { try { return execFileSync('which', [bin], { encoding: 'utf8' }).trim(); } catch (e) { /* next */ } }
  return undefined;
}
// a real 5 s clip: 2.5 s red, then 2.5 s blue (96 x 160, VP8, made with ffmpeg colour sources)
const CLIP = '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';

(async () => {
  const { chromium } = loadPlaywright();
  let browser;
  try { browser = await chromium.launch({ headless: true, executablePath: findChromium(), args: ['--no-sandbox'] }); }
  catch (e) { console.error('CANNOT LAUNCH CHROMIUM: ' + e.message.split('\n')[0] + '\nTests did NOT run.'); process.exit(2); }
  let passed = 0; const errors = [], outside = [];
  const step = async (name, fn) => { try { await fn(); passed++; console.log('ok   - ' + name); } catch (e) { console.log('FAIL - ' + name + '\n       ' + e.message); process.exitCode = 1; } };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage(); page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => { errors.push('dialog: ' + d.message()); d.dismiss(); });
  const GREY = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNYsmQJAAJoATPZwoBvAAAAAElFTkSuQmCC', 'base64');
  await page.route(/^https?:/, async (r) => {
    const u = r.request().url();
    if (u.startsWith('https://media.example/')) {
      const f = await page.evaluate((x) => { const h = window.__files.find((y) => y.url === x); return h ? { b64: h.b64, type: h.type } : null; }, u);
      return f ? r.fulfill({ status: 200, contentType: f.type === 'video/mp4' ? 'video/webm' : f.type, body: Buffer.from(f.b64, 'base64') }) : r.abort();
    }
    if (!u.startsWith('https://syok-labs.github.io/')) outside.push(u);
    return r.fulfill({ status: 200, contentType: 'image/png', body: GREY });
  });
  await page.goto('file://' + path.resolve(__dirname, '..', 'index.html'));
  await page.waitForSelector('.rmk-app');
  const shot = async (name, el) => { if (process.env.SHOT_DIR) await (el ? page.locator(el) : page).screenshot({ path: path.join(process.env.SHOT_DIR, name + '.png') }); };

  /* the fake bridge: storage, Alibaba and the vision model all answer from memory */
  const mount = () => page.evaluate((clip) => {
    window.rmkHandle.destroy(); location.hash = '#/remake'; window.__files = window.__files || []; window.__calls = window.__calls || [];
    const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), files = window.__files;
    const b64 = async (b) => { const a = new Uint8Array(await new Response(b).arrayBuffer()); let s = ''; a.forEach((x) => { s += String.fromCharCode(x); }); return btoa(s); };
    const res = (ok, body) => ({ ok, status: ok ? 200 : 404, json: async () => body, blob: async () => body });
    const picture = async (t) => { const c = document.createElement('canvas'); c.width = 928; c.height = 1664; const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 1664); g.addColorStop(0, '#f7c873'); g.addColorStop(1, '#7a4a24'); x.fillStyle = g; x.fillRect(0, 0, 928, 1664); x.fillStyle = '#fff'; x.font = '90px sans-serif'; x.fillText(t, 120, 800); return new Promise((ok) => c.toBlob(ok, 'image/png')); };
    const apiRaw = async (p, o) => {
      const u = new URL('https://x' + p), m = (o && o.method) || 'GET';
      if (u.pathname === '/v1/qwen/proxy') return res(true, /\.mp4$/.test(u.searchParams.get('url')) ? new Blob([bytes(clip)], { type: 'video/mp4' }) : await picture('drawn'));
      if (u.pathname === '/v1/store/files' && m === 'GET') return res(true, { files: files.map((f) => ({ id: f.id, name: f.name, folder: f.folder, url: f.url, kind: 'file', createdAt: f.at })) });
      if (u.pathname === '/v1/store/files' && m === 'PUT') {
        if (window.__full) return { ok: false, status: 403, json: async () => ({ message: 'Not enough space' }) };
        const id = 'f' + (window.__n = (window.__n || 0) + 1), f = { id, name: u.searchParams.get('name'), folder: u.searchParams.get('folder'), type: o.headers['Content-Type'], b64: await b64(o.body), text: typeof o.body === 'string' ? o.body : '', at: Date.now() + window.__n, url: 'https://media.example/m/' + id };
        files.push(f); return res(true, { file: { id, url: f.url } });
      }
      const d = /^\/v1\/store\/files\/(.+)$/.exec(u.pathname);
      if (d && m === 'DELETE') { const i = files.findIndex((f) => f.id === d[1]); if (i >= 0) files.splice(i, 1); return res(true, {}); }
      return res(false, {});
    };
    const api = async (p, o) => {
      const body = o && o.body ? JSON.parse(o.body) : null; window.__calls.push([p, body]);
      if (window.__failNext && p === window.__failNext) { window.__failNext = ''; throw new Error('Alibaba said: try later'); }
      if (p === '/v1/qwen/image') return { url: 'https://r.oss.aliyuncs.com/p.png' };
      if (p === '/v1/qwen/video') return { taskId: 'task-00000001' };
      if (/^\/v1\/qwen\/video\//.test(p)) return { state: 'done', videoUrl: 'https://r.oss.aliyuncs.com/c.mp4' };
      if (p === '/v1/chat') return { text: window.__verdict };
      return { services: [] };
    };
    const fetchFn = async (url) => { const f = files.find((x) => x.url === url); return { ok: !!f, status: f ? 200 : 404, text: async () => (f ? f.text : ''), blob: async () => new Blob([bytes(f.b64)], { type: f.type }) }; };
    window.rmkHandle = window.SyokRemakeUI.mount(document.getElementById('app'), { api, apiRaw, fetch: fetchFn, layout: 'workspace', pollMs: 1 });
  }, CLIP);
  const paid = () => page.evaluate(() => window.__calls.map((c) => c[0]).filter((p) => /qwen|chat/.test(p)));
  const own = page.locator('.rmk-own'), row = (i) => own.locator('.rmk-own-row').nth(i), go = own.locator('.rmk-own-go');
  const png = async (w, h, colour, name) => ({ name, mimeType: 'image/png', buffer: Buffer.from(await page.evaluate(([a, b, c]) => { const k = document.createElement('canvas'); k.width = a; k.height = b; const x = k.getContext('2d'); x.fillStyle = c; x.fillRect(0, 0, a, b); return k.toDataURL('image/png').split(',')[1]; }, [w, h, colour]), 'base64') });

  await step('signed-out preview: the list can be tried, but saving is off and says why', async () => {
    await page.getByRole('button', { name: 'Use my own shot list' }).click();
    await row(0).locator('[data-f="action"]').fill('A baker opens the door');
    assert.ok(await go.isDisabled()); assert.match(await own.locator('.rmk-own-gonote').innerText(), /Sign in to save/);
  });

  await mount();
  await step('start screen: a second way in beside the link box; the link box is unchanged; opening it sends nothing', async () => {
    assert.ok(await page.locator('.rmk-herobar .rmk-link').isVisible());
    const b = page.getByRole('button', { name: 'Use my own shot list' }); assert.ok(await b.isVisible()); await shot('1-start-desktop');
    assert.ok(await own.isHidden()); await b.click(); assert.ok(await own.isVisible()); assert.strictEqual(await b.getAttribute('aria-expanded'), 'true');
    assert.deepStrictEqual(await paid(), []); assert.strictEqual(await page.evaluate(() => window.__files.length), 0);
  });

  await step('typed table: problems are said per row in plain English and Save stays off until they are fixed', async () => {
    assert.strictEqual(await own.locator('.rmk-own-row').count(), 3); assert.ok(await go.isDisabled());
    await row(0).locator('[data-f="seconds"]').fill('soon');
    assert.match(await row(0).locator('.rmk-own-problems').innerText(), /Say what happens[\s\S]*is not a length/); assert.ok(await go.isDisabled());
    await row(0).locator('[data-f="action"]').fill('A baker opens the shop door'); await row(0).locator('[data-f="seconds"]').fill('4');
    assert.strictEqual(await row(0).locator('.rmk-own-problems li').count(), 0); assert.ok(await go.isEnabled());
  });

  await step('a long shot is split where you can see and change it; the total follows; focus stays while typing', async () => {
    await row(1).locator('[data-f="action"]').fill('Hands knead dough'); await row(1).locator('[data-f="seconds"]').fill('9');
    assert.strictEqual(await row(1).locator('.rmk-own-part').count(), 2); assert.match(await row(1).locator('.rmk-own-problems').innerText(), /at most 5 s, so this 9 s shot is made in 2 parts/);
    assert.match(await own.locator('.rmk-own-total').innerText(), /2 shots, 3 clips, 13 s/);
    const p2 = row(1).locator('.rmk-own-part').nth(1); await p2.locator('[data-pf="seconds"]').click(); await page.keyboard.press('Control+A'); await page.keyboard.type('3.5');
    assert.strictEqual(await p2.locator('[data-pf="seconds"]').inputValue(), '3.5'); assert.strictEqual(await row(1).locator('[data-f="seconds"]').inputValue(), '8');
    await p2.locator('[data-pf="action"]').fill('The dough is folded over'); await p2.locator('[data-pf="seconds"]').fill('7');
    assert.match(await row(1).locator('.rmk-own-problems').innerText(), /Part 2 must be 1 to 5 seconds/); assert.ok(await go.isDisabled());
    await p2.locator('[data-pf="seconds"]').fill('3.5'); assert.ok(await go.isEnabled());
  });

  await step('CSV: the example downloads and reads back; replacing typed shots needs a second press', async () => {
    await own.getByRole('button', { name: 'CSV file', exact: true }).click();
    const [d] = await Promise.all([page.waitForEvent('download'), own.getByRole('button', { name: 'Download an example file' }).click()]); assert.strictEqual(d.suggestedFilename(), 'shot-list-example.csv');
    await own.locator('.rmk-own-file').setInputFiles(await d.path().then((p) => ({ name: 'mine.csv', mimeType: 'text/csv', buffer: fs.readFileSync(p) })));
    await own.getByRole('button', { name: 'Press again to replace the shots below' }).click();
    assert.match(await own.locator('.rmk-own-msg').innerText(), /^3 shots read/); assert.strictEqual(await row(1).locator('.rmk-own-part').count(), 3); assert.ok(await go.isEnabled());
    await page.setViewportSize({ width: 1280, height: 2600 }); await shot('2-list-desktop', '.rmk-own'); await page.setViewportSize({ width: 1280, height: 900 });
  });

  await step('bad CSV files are refused in plain words and the table is left alone', async () => {
    const up = (name, buffer) => own.locator('.rmk-own-file').setInputFiles({ name, mimeType: 'text/csv', buffer });
    const says = (re) => page.waitForFunction(([s]) => new RegExp(s).test(document.querySelector('.rmk-own-msg').textContent), [re]);
    await up('a.csv', Buffer.alloc(200001, 'a')); await says('too big'); await up('b.xlsx', Buffer.from('PK\u0003\u0004')); await says('spreadsheet file');
    await own.locator('.rmk-own-csv').fill('Shot,Action\n1,"open'); await own.locator('.rmk-own-readcsv').click(); await says('never closed');
    assert.strictEqual(await own.locator('.rmk-own-row').count(), 3);
  });

  await step('untrusted text is shown as text: nothing in a list, a name or an error becomes markup', async () => {
    const x = '<img src=x onerror=alert(1)>';
    await own.locator('.rmk-own-csv').fill('Shot,Action,Seconds,Sound,First picture,"' + x + '"\n' + x + ',' + x + ',' + x + ',' + x + ',' + x + ',1\n1,"</textarea>' + x + '",9,,,'); await own.locator('.rmk-own-readcsv').click(); await own.locator('.rmk-own-readcsv').click();
    assert.strictEqual(await own.locator('.rmk-own-row').count(), 2); assert.strictEqual(await page.locator('img[src="x"]').count(), 0);
    assert.strictEqual(await row(0).locator('[data-f="action"]').inputValue(), x); assert.match(await row(0).locator('.rmk-own-problems').innerText(), /is not a length/);
  });

  await step('pasted text: numbered shots with labels; the pictures named in the list are matched by file name', async () => {
    await own.getByRole('button', { name: 'Paste text' }).click();
    await own.locator('.rmk-own-text').fill('1. A baker opens the shop door (4s). Camera: wide, still. Sound: door bell. First picture: door.png\n2. Hands knead dough on a floured table (8s). Camera: close-up\n3. Golden bread comes out of the oven (5s). First picture: oven.png. Last picture: loaf.png');
    await own.locator('.rmk-own-readtext').click(); await own.locator('.rmk-own-readtext').click();
    assert.strictEqual(await own.locator('.rmk-own-row').count(), 3); assert.match(await row(0).locator('.rmk-own-problems').innerText(), /names the picture .door\.png/);
    await own.locator('.rmk-own-picfiles').setInputFiles([await png(720, 1280, '#d9a066', 'door.png'), await png(1280, 720, '#c0702a', 'Oven.PNG'), await png(720, 1280, '#8a4b1c', 'loaf.png'), await png(720, 1280, '#000', 'spare.png')]);
    await page.waitForFunction(() => /3 pictures placed/.test(document.querySelector('.rmk-own-msg').textContent));
    assert.match(await own.locator('.rmk-own-msg').innerText(), /No shot names spare\.png/); assert.match(await row(2).innerText(), /Not 9:16/); assert.strictEqual(await own.locator('.rmk-own-pic img').count(), 3);
  });

  await step('a picture that is not a picture, or too small, is refused and the row stays as it was', async () => {
    const pick = async (f) => { const [c] = await Promise.all([page.waitForEvent('filechooser'), row(1).locator('[data-pick="last"]').click()]); await c.setFiles(f); };
    const says = (re) => page.waitForFunction(([s]) => new RegExp(s).test(document.querySelector('.rmk-own-msg').textContent), [re]);
    await pick({ name: 'x.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg/>') }); await says('Use PNG, JPEG, WebP or GIF');
    await pick({ name: 'fake.png', mimeType: 'image/png', buffer: Buffer.from('nope') }); await says('could not be opened');
    await pick(await png(200, 300, '#fff', 'tiny.png')); await says('too small'); assert.strictEqual(await own.locator('.rmk-own-pic img').count(), 3);
  });

  await step('storage full: the list is kept, nothing is lost, and the reason is shown', async () => {
    await own.locator('.rmk-own-title').fill('The bakery at dawn'); await page.evaluate(() => { window.__full = true; }); await go.click();
    await page.waitForFunction(() => /Not enough space/.test(document.querySelector('.rmk-own-err').textContent)); assert.strictEqual(await own.locator('.rmk-own-row').count(), 3); await page.evaluate(() => { window.__full = false; });
  });

  await step('save: pictures and list go to the user\u2019s own storage, the order page opens, and no paid call was made', async () => {
    await go.click(); await page.locator('.rmk-own-scene').first().waitFor();
    assert.match(await page.evaluate(() => location.hash), /^#\/task\/r/); assert.strictEqual(await page.locator('.rmk-own-scene').count(), 4);
    const f = await page.evaluate(() => window.__files.map((x) => x.folder)); assert.deepStrictEqual(f, ['Syok Remake pictures', 'Syok Remake pictures', 'Syok Remake pictures', 'Syok Remake orders']);
    const t = await page.locator('[data-panel="task"]').innerText(); assert.match(t, /no original video here/); assert.match(t, /Shot 2 \u00B7 part 2 of 2/); assert.match(t, /Starts from the end of part 1/); assert.match(t, /Will be drawn from your words/); assert.match(t, /None: the engine decides how it ends/);
    assert.ok(!/Open the original|Reopen on the Remake page/.test(t)); assert.deepStrictEqual(await paid(), []);
    assert.deepStrictEqual(await page.locator('.rmk-task-link .rmk-task-name').allInnerTexts(), ['The bakery at dawn']);
    await page.waitForTimeout(200); await shot('3-order-desktop');
  });

  await step('Generate: the cost follows the ticks and the button needs the consent box', async () => {
    const gen = page.locator('.rmk-own-gen'); assert.match(await gen.innerText(), /4 clips of 5 s, 720P: about \$0\.72[\s\S]*1 missing first picture[\s\S]*Total: about \$0\.76/);
    assert.ok(await gen.locator('.rmk-own-run').isDisabled()); await page.locator('[data-ownpick]').nth(3).uncheck(); assert.match(await gen.innerText(), /3 clips of 5 s, 720P: about \$0\.54/);
    await page.locator('[data-ownpick]').nth(1).uncheck(); assert.match(await gen.innerText(), /1 ticked part cannot be made yet/); await page.locator('[data-ownpick]').nth(1).check();
    await gen.locator('.rmk-own-consent').check(); assert.ok(await gen.locator('.rmk-own-run').isEnabled()); await shot('4-generate-desktop', '.rmk-own-gen'); assert.deepStrictEqual(await paid(), []);
  });

  await step('Generate (faked): own picture used, missing one drawn once, part 2 starts from part 1\u2019s real frame, clips saved, still "Not checked"', async () => {
    await page.locator('.rmk-own-run').click(); await page.waitForFunction(() => /3 clips made/.test((document.querySelector('.rmk-own-result') || {}).textContent || ''), null, { timeout: 30000 });
    const calls = await page.evaluate(() => window.__calls.filter((c) => c[1])); const vids = calls.filter((c) => c[0] === '/v1/qwen/video').map((c) => c[1]);
    assert.strictEqual(calls.filter((c) => c[0] === '/v1/qwen/image').length, 1); assert.strictEqual(vids.length, 3); assert.match(vids[0].prompt, /^A baker opens the shop door\. Camera: wide, still\.$/); assert.ok(!/door bell/.test(vids[0].prompt)); assert.ok(vids.every((v) => v.duration === 5 && !v.endImageUrl));
    const rgb = await page.evaluate(async (s) => { const b = await createImageBitmap(await (await fetch(s)).blob()), c = document.createElement('canvas'); c.width = c.height = 1; c.getContext('2d').drawImage(b, 0, 0, 1, 1); return [...c.getContext('2d').getImageData(0, 0, 1, 1).data]; }, vids[2].imageUrl);
    assert.ok(rgb[2] > 180 && rgb[0] < 80, 'part 2 starts from the picture at 4 s of the clip (blue), got ' + rgb);
    assert.strictEqual(await page.locator('.rmk-own-scene video').count(), 3); assert.deepStrictEqual(await page.locator('.rmk-own-scene .rmk-pill').allInnerTexts(), ['Not checked', 'Not checked', 'Not checked', 'No clip yet']);
    await page.waitForTimeout(300); await shot('5-made-desktop');
  });

  await step('a shot with both its own pictures sends both; a failed clip stops and says so, with nothing retried', async () => {
    const before = (await paid()).length; assert.match(await page.locator('.rmk-own-gen').innerText(), /Tick a shot above/); await page.locator('[data-ownpick]').nth(3).check(); await page.evaluate(() => { window.__failNext = '/v1/qwen/video'; });
    await page.locator('.rmk-own-consent').check(); await page.locator('.rmk-own-run').click(); await page.waitForFunction(() => /stopped at Shot 3: Alibaba said: try later/.test((document.querySelector('.rmk-own-result') || {}).textContent || '')); assert.strictEqual((await paid()).length, before + 1);
    await page.locator('.rmk-own-consent').check(); await page.locator('.rmk-own-run').click(); await page.waitForFunction(() => document.querySelectorAll('.rmk-own-scene video').length === 4, null, { timeout: 20000 });
    const v = await page.evaluate(() => window.__calls.filter((c) => c[0] === '/v1/qwen/video').pop()[1]); assert.ok(/^data:image\/jpeg/.test(v.imageUrl) && /^data:image\/jpeg/.test(v.endImageUrl) && v.imageUrl !== v.endImageUrl);
  });

  await step('check: needs two presses, compares with the shot\u2019s own words and pictures, and says what was not checked', async () => {
    const s = page.locator('.rmk-own-scene'); await s.nth(2).locator('[data-owncheck]').click(); assert.match(await s.nth(2).locator('.rmk-own-checkmsg').innerText(), /your own AI model/); assert.ok(!(await paid()).includes('/v1/chat'));
    await page.evaluate(() => { window.__verdict = '{"action":"pass","shot":"pass","text":"pass"}'; }); await s.nth(2).locator('[data-owncheck]').click();
    await s.nth(2).locator('.rmk-pill', { hasText: 'Check passed' }).waitFor(); assert.match(await s.nth(2).innerText(), /Not checked: Subject position, Main colour/);
    await page.evaluate(() => { window.__verdict = 'looks great!'; }); await s.nth(3).locator('[data-owncheck]').click(); await s.nth(3).locator('[data-owncheck]').click();
    await page.waitForFunction(() => /Not checked: .*could not be read/.test(document.querySelectorAll('.rmk-own-checkmsg')[3].textContent)); assert.strictEqual(await s.nth(3).locator('.rmk-pill').innerText(), 'Not checked');
    await page.evaluate(() => { window.__verdict = '{"action":"fail","position":"pass","colour":"pass","text":"pass"}'; }); await s.nth(3).locator('[data-owncheck]').click(); await s.nth(3).locator('[data-owncheck]').click();
    await s.nth(3).locator('.rmk-pill', { hasText: 'Check failed' }).waitFor(); assert.match(await s.nth(3).innerText(), /failed on: What happens[\s\S]*Not checked: Shot type/);
  });

  await step('reload: everything comes back from storage; one list file is kept', async () => {
    const id = await page.evaluate(() => location.hash); await mount(); await page.locator('.rmk-task-link').first().waitFor(); await page.evaluate((h) => { location.hash = h; }, id);
    assert.deepStrictEqual(await page.locator('.rmk-own-scene .rmk-pill').allInnerTexts(), ['Not checked', 'Not checked', 'Check passed', 'Check failed']); assert.match(await page.locator('.rmk-task-status').innerText(), /4 of 4 clips made/);
    assert.strictEqual(await page.evaluate(() => window.__files.filter((f) => f.folder === 'Syok Remake orders').length), 1);
  });

  await step('changing the list keeps the clips, and only the changed shot is out of date and ticked', async () => {
    await page.getByRole('button', { name: 'Change the shot list' }).click(); await own.waitFor({ state: 'visible' }); assert.strictEqual(await own.locator('.rmk-own-title').inputValue(), 'The bakery at dawn'); assert.strictEqual(await row(1).locator('.rmk-own-part').count(), 2);
    await row(0).locator('[data-f="action"]').fill('A baker unlocks the shop door'); await go.click(); await page.locator('.rmk-own-scene').first().waitFor();
    assert.deepStrictEqual(await page.locator('.rmk-own-scene .rmk-pill').allInnerTexts(), ['Out of date', 'Not checked', 'Check passed', 'Check failed']); assert.strictEqual(await page.locator('[data-ownpick]:checked').count(), 1); assert.match(await page.locator('.rmk-own-gen').innerText(), /1 clip of 5 s/);
  });

  await step('phone width (390): no sideways scroll on the start, the list and the order page', async () => {
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(400); const fits = async (w) => { const o = await page.evaluate(() => { const m = document.querySelector('.rmk-main'); return [m.scrollWidth - m.clientWidth, document.documentElement.scrollWidth - innerWidth, [...document.querySelectorAll('.rmk-own *, .rmk-own-gen *, .rmk-own-scene *')].filter((e) => e.offsetParent && e.getBoundingClientRect().right > innerWidth + 1).length]; }); assert.ok(o.every((x) => x <= 0), w + ' ' + o); };
    await fits('order'); await page.evaluate(() => { document.querySelector('.rmk-main').scrollTop = 0; }); await shot('6-order-phone'); await page.locator('.rmk-own-togen').click(); await shot('7-generate-phone');
    await page.getByRole('button', { name: 'Change the shot list' }).click(); await own.waitFor({ state: 'visible' }); await page.waitForTimeout(100); await fits('list'); await shot('8-list-phone'); await page.setViewportSize({ width: 390, height: 1500 }); await row(1).scrollIntoViewIfNeeded(); await shot('9-list-parts-phone', '.rmk-own-row:nth-child(2)'); await page.setViewportSize({ width: 390, height: 844 });
    await own.locator('.rmk-own-close').click(); await page.evaluate(() => { document.querySelector('.rmk-main').scrollTop = 0; }); await fits('start'); await shot('10-start-phone'); await page.setViewportSize({ width: 1280, height: 900 });
  });

  await step('contrast is at least 4.5:1 on the new parts, light and dark', async () => {
    await page.getByRole('button', { name: 'Use my own shot list' }).click(); await row(0).locator('[data-f="seconds"]').fill('soon');
    const bad = await page.evaluate(() => {
      const p = (c) => { const m = c.match(/[\d.]+/g).map(Number); return { r: m[0], g: m[1], b: m[2], a: m.length > 3 ? m[3] : 1 }; }, f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }, lum = (c) => 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
      const bg = (el) => { for (let e = el; e; e = e.parentElement) { const c = p(getComputedStyle(e).backgroundColor); if (c.a > 0.95) return c; } return p('rgb(255,255,255)'); }, out = [], app = document.querySelector('.rmk-app');
      for (const light of [true, false]) { app.classList.toggle('rmk-light', light); app.classList.toggle('rmk-ws', light); document.querySelectorAll('.rmk-own-open, .rmk-own-way-in, .rmk-own h2, .rmk-own .rmk-note, .rmk-own .rmk-field, .rmk-own .rmk-input, .rmk-own .rmk-btn, .rmk-own .rmk-chip, .rmk-own-problems li, .rmk-own-total, .rmk-own-part b, .rmk-own-pic').forEach((e) => { if (!e.offsetParent) return; const a = lum(p(getComputedStyle(e).color)), b = lum(bg(e)), r = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); if (r < 4.5) out.push((light ? 'light ' : 'dark ') + e.className + ' ' + r.toFixed(2)); }); }
      app.classList.add('rmk-light', 'rmk-ws'); return [...new Set(out)];
    }); assert.deepStrictEqual(bad, []);
  });

  await step('delete: the list and its pictures go, finished clips stay in the user\u2019s files', async () => {
    await page.locator('.rmk-task-link').first().click(); await page.getByRole('button', { name: 'Delete this remake' }).click(); await page.getByRole('button', { name: 'Press again to delete for good' }).click(); await page.waitForFunction(() => location.hash === '#/remake');
    assert.deepStrictEqual(await page.evaluate(() => [...new Set(window.__files.map((f) => f.folder))]), ['Syok Remake clips']); assert.strictEqual(await page.locator('.rmk-task-link').count(), 0);
  });

  await step('no page errors, no pop-ups, no call outside', async () => { assert.deepStrictEqual(errors, []); assert.deepStrictEqual(outside, []); });
  await browser.close();
  console.log(passed + ' passed' + (process.exitCode ? ', some FAILED' : ''));
})().catch((e) => { console.error(e); process.exit(1); });
