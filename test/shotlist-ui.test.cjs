'use strict';
// Browser test for the "My shot list" screen. Run: node test/shotlist-ui.test.cjs   (SHOTS=<folder> also saves pictures of the screen)
// The Syok api is a fake inside the page: nothing real is called, generated or charged.
const path = require('path'), fs = require('fs'), os = require('os'), assert = require('assert');
function load() {
  try { return require('playwright-core'); } catch (e) { /* fall through */ }
  for (const d of ['/opt/npm-tools/node_modules', '/opt/node-tools/node_modules']) { try { return require(path.join(d, 'playwright-core')); } catch (e) { /* next */ } }
  throw new Error('playwright-core is not installed');
}
/* runs in the page, before mounting: fake storage, connection and engine; window.fake shows what was called */
function fakeSyok(saved) {
  const F = window.fake = { files: saved || [], runs: [], polls: 0, connected: true, mode: 'ok', hold: false };
  const png = (() => { const c = document.createElement('canvas'); c.width = 2; c.height = 2; return c.toDataURL('image/png'); })();
  F.api = async (p, o) => {
    if (p === '/v1/gen/status') return { providers: { modal: { connected: F.connected } } };
    if (p === '/v1/gen/run') {
      if (F.mode === 'no_key') { const e = new Error('Connect your Modal GPU first.'); e.code = 'no_key'; e.status = 400; throw e; }
      F.runs.push(JSON.parse(o.body)); return { pending: true, job: 'job' + F.runs.length + 'xx' };
    }
    if (p.startsWith('/v1/gen/job')) { F.polls++; if (F.hold) return { pending: true }; return { url: 'data:video/mp4;base64,QUJD', kind: 'video' }; }
    throw new Error('unexpected call ' + p);
  };
  let n = F.files.length;
  F.apiRaw = async (p, o) => {
    o = o || {}; const u = new URL('https://x' + p), j = (x) => ({ ok: true, status: 200, json: async () => x });
    if (!u.pathname.startsWith('/v1/store/files')) return { ok: false, status: 404, json: async () => ({}) };
    if (o.method === 'PUT') {
      const pic = typeof o.body !== 'string', f = { id: 'f' + ++n, name: u.searchParams.get('name'), folder: u.searchParams.get('folder'), url: 'https://store.test/' + n, createdAt: n, body: pic ? '' : o.body };
      F.files.push(f); return j({ file: f });
    }
    if (o.method === 'DELETE') { const id = u.pathname.split('/')[4]; F.files = F.files.filter((f) => f.id !== id); return j({}); }
    return j({ files: F.files });
  };
  F.fetch = async (url) => { const f = F.files.find((x) => x.url === url); return { ok: !!f, text: async () => f.body, blob: async () => (await window.fetch(png)).blob() }; };
}
(async () => {
  const exe = process.env.CHROME_PATH || undefined;
  let browser;
  try { browser = await load().chromium.launch({ headless: true, executablePath: exe, args: ['--no-sandbox'] }); }
  catch (e) { console.error('CANNOT LAUNCH CHROMIUM: ' + e.message.split('\n')[0] + '\nTests did NOT run.'); process.exit(2); }
  const url = 'file://' + path.resolve(__dirname, '..', 'index.html'), errors = [], shots = process.env.SHOTS;
  let passed = 0;
  const step = async (name, fn) => { try { await fn(); passed++; console.log('ok   - ' + name); } catch (e) { console.log('FAIL - ' + name + '\n       ' + e.message); process.exitCode = 1; } };
  const open = async (opts) => {
    opts = opts || {};
    const page = await (await browser.newContext({ viewport: opts.size || { width: 1280, height: 900 }, acceptDownloads: true })).newPage();
    page.setDefaultTimeout(10000);
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (d) => d.accept().catch(() => {}));
    await page.goto(url); await page.waitForSelector('.rmk-app');
    if (!opts.preview) {
      await page.evaluate(fakeSyok, opts.saved);
      await page.evaluate((o) => {
        if (o.fake) Object.assign(window.fake, o.fake);
        document.body.innerHTML = '<div id="t"></div>';
        window.ui = window.SyokRemakeUI.mount(document.getElementById('t'), Object.assign({ api: window.fake.api, apiRaw: window.fake.apiRaw, fetch: window.fake.fetch,
          shotListUI: { mount: (h, d) => (window.sl = window.SyokRemakeShotListUI.mount(h, Object.assign({}, d, { pollMs: 30 }))) } }, o.layout ? { layout: o.layout } : {}));
      }, { fake: opts.fake, layout: opts.layout });
    }
    if (!opts.stay) { await page.locator('.rmk-ownlist-btn').click(); if (!opts.preview) await page.waitForFunction(() => window.sl); }
    return page;
  };
  const pic = async (page, name, w, h) => ({ name, mimeType: 'image/png', buffer: Buffer.from((await page.evaluate(([a, b]) => { const c = document.createElement('canvas'); c.width = a; c.height = b; const x = c.getContext('2d'); x.fillStyle = '#6a8'; x.fillRect(0, 0, a, b); return c.toDataURL('image/png'); }, [w || 1600, h || 900])).split(',')[1], 'base64') });
  const snap = (page, name) => shots ? page.screenshot({ path: path.join(shots, name + '.png'), fullPage: true }) : null;
  const fill = async (page) => {
    await page.locator('.rmk-sl-title').fill('Cave');
    await page.locator('.rmk-sl-text').fill('SH01: The camera moves in slowly (5s)\nSH02: Rain falls outside (3s)\nSH03: She turns around (8s)');
    await page.locator('.rmk-sl-read').click();
    await page.locator('.rmk-sl-picfiles').setInputFiles([await pic(page, 'SH01_FF.png'), await pic(page, 'SH01_LF.png'), await pic(page, 'SH02_FF.png'), await pic(page, 'cat.png')]);
    await page.waitForFunction(() => /placed/.test(document.querySelector('.rmk-sl-picmsg').textContent));
  };
  const text = (page, s) => page.locator(s).innerText();

  await step('the link mode is untouched: the screen starts, and calls anything, only when it is opened', async () => {
    const a = await open({ stay: true }); assert.strictEqual(await a.evaluate(() => typeof window.sl), 'undefined');
    await a.locator('.rmk-ownlist-btn').click(); await a.waitForFunction(() => window.sl); await a.context().close();
  });
  const page = await open();
  await step('the link on the first page opens the screen, and it is in the menu', async () => {
    assert.ok(await page.locator('[data-panel="shots"]').isVisible());
    assert.strictEqual(await page.locator('.rmk-side .rmk-nav-btn[aria-current]').innerText(), 'My shot list');
    assert.ok(await page.locator('.rmk-sl-go').isHidden());
  });
  await step('an empty box gives a plain message', async () => { await page.locator('.rmk-sl-read').click(); assert.match(await text(page, '.rmk-sl-msg'), /\w{3}/); });
  await step('the list is read, pictures are placed by name, the rest is named', async () => {
    await fill(page);
    assert.strictEqual(await page.locator('.rmk-sl-shot').count(), 3); assert.strictEqual(await page.locator('.rmk-sl-slot img').count(), 3);
    assert.match(await text(page, '.rmk-sl-picnotes'), /cat\.png/);
    assert.match(await page.locator('.rmk-sl-shot').nth(2).innerText(), /Add the first picture/); assert.match(await page.locator('.rmk-sl-shot').nth(2).innerText(), /8 s/);
    await snap(page, 'desktop-list');
  });
  await step('the cost is shown and nothing can start without the tick', async () => {
    assert.match(await text(page, '.rmk-sl-go'), /Make 2 clips \(about \$0\.58\)/); assert.ok(await page.locator('.rmk-sl-go').isDisabled());
    assert.strictEqual(await page.evaluate(() => window.fake.runs.length), 0);
  });
  await step('typing in a shot keeps the cursor and saves by itself', async () => {
    const t = page.locator('.rmk-sl-prompt').nth(1); await t.click(); await t.press('End'); await t.pressSequentially(' and wind');
    assert.strictEqual(await t.inputValue(), 'Rain falls outside and wind');
    await page.waitForFunction(() => window.fake.files.some((f) => /and wind/.test(f.body)), null, { timeout: 5000 });
    assert.ok(!(await page.evaluate(() => window.fake.files.some((f) => /base64/.test(f.body)))));
  });
  await step('after the tick, both ready clips are made once, stored and shown', async () => {
    await page.locator('.rmk-sl-ok').check(); await page.locator('.rmk-sl-go').click();
    await page.waitForFunction(() => /2 clips are ready/.test(document.querySelector('.rmk-sl-run').textContent));
    const r = await page.evaluate(() => window.fake.runs.map((b) => [b.model, b.duration, b.prompt, !!b.lastImage, /^data:image\/jpeg/.test(b.images[0]), b.raw]));
    assert.deepStrictEqual(r, [['ltx-i2v', 5, 'The camera moves in slowly', true, true, true], ['ltx-i2v', 3, 'Rain falls outside and wind', false, true, true]]);
    assert.strictEqual(await page.locator('.rmk-sl-clip video').count(), 2); assert.ok(!(await page.locator('.rmk-sl-ok').isChecked())); assert.ok(await page.locator('.rmk-sl-go').isDisabled());
    await snap(page, 'desktop-clips');
  });
  await step('keep works; a second take needs two presses and keeps the first', async () => {
    const c = page.locator('.rmk-sl-shot').first(); await c.locator('[data-slact="keep"]').click(); assert.match(await c.locator('.rmk-pill').innerText(), /Kept/i);
    const b = page.locator('.rmk-sl-shot').nth(1).locator('[data-slact="make"]'); await b.click(); assert.match(await b.innerText(), /Press again/); assert.strictEqual(await page.evaluate(() => window.fake.runs.length), 2);
    await b.click(); await page.waitForFunction(() => document.querySelectorAll('.rmk-sl-take').length === 2);
    assert.strictEqual(await page.evaluate(() => window.fake.runs.length), 3);
  });
  await step('a saved list opens again with its pictures and clips', async () => {
    await page.waitForFunction(() => /Saved/.test(document.querySelector('.rmk-sl-savemsg').textContent));
    const p2 = await open({ saved: await page.evaluate(() => window.fake.files) });
    await p2.locator('[data-slopen]').click(); await p2.waitForFunction(() => document.querySelectorAll('.rmk-sl-shot').length === 3);
    assert.strictEqual(await p2.locator('.rmk-sl-title').inputValue(), 'Cave'); assert.strictEqual(await p2.locator('.rmk-sl-slot img').count(), 3); assert.strictEqual(await p2.locator('.rmk-sl-clip video').count(), 2);
    assert.strictEqual(await p2.evaluate(() => window.fake.runs.length), 0);
    const d = p2.locator('[data-sldel]'); await d.click(); assert.ok(await p2.evaluate(() => window.fake.files.some((f) => /json$/.test(f.name)))); await d.click();
    await p2.waitForFunction(() => !window.fake.files.some((f) => /json$/.test(f.name))); await p2.context().close();
  });
  await step('closing the page while a clip is made: it is picked up again without a new charge', async () => {
    const a = await open({ fake: { hold: true } }); await fill(a); await a.locator('.rmk-sl-ok').check(); await a.locator('.rmk-sl-go').click();
    await a.waitForFunction(() => window.fake.files.some((f) => /"job":"job1xx"/.test(f.body)));
    assert.ok(await a.locator('.rmk-sl-stop').isVisible()); await snap(a, 'desktop-making');
    const b = await open({ saved: await a.evaluate(() => window.fake.files) }); await b.locator('[data-slopen]').click();
    await b.waitForFunction(() => document.querySelectorAll('.rmk-sl-clip video').length === 1); assert.strictEqual(await b.evaluate(() => window.fake.runs.length), 0);
    await a.context().close(); await b.context().close();
  });
  await step('a refused start is explained, nothing else starts, and the shot can still be made later', async () => {
    const a = await open({ fake: { mode: 'no_key' } }); await fill(a); await a.locator('.rmk-sl-ok').check(); await a.locator('.rmk-sl-go').click();
    await a.waitForFunction(() => /Stopped at SH01/.test(document.querySelector('.rmk-sl-run').textContent));
    assert.match(await text(a, '.rmk-sl-err'), /Nothing was charged/); assert.match(await text(a, '.rmk-sl-go'), /Make 2 clips/); await snap(a, 'desktop-refused'); await a.context().close();
  });
  await step('without a connected engine the button stays off and the page says what to do', async () => {
    const a = await open({ fake: { connected: false } }); await fill(a); await a.locator('.rmk-sl-ok').check();
    assert.ok(await a.locator('.rmk-sl-go').isDisabled()); assert.match(await text(a, '.rmk-sl-conn'), /Modal GPU/); await a.context().close();
  });
  await step('the public preview works as a planner and cannot make clips', async () => {
    const a = await open({ preview: true }); await fill(a); await a.locator('.rmk-sl-ok').check();
    assert.ok(await a.locator('.rmk-sl-go').isDisabled()); assert.match(await text(a, '.rmk-sl-conn'), /sign in/); assert.strictEqual(await a.locator('[data-slact="make"]').count(), 0); await a.context().close();
  });
  await step('names with code in them are shown as text', async () => {
    const a = await open(); await a.locator('.rmk-sl-text').fill('Shot,Prompt\n"<img src=x onerror=window.bad=1>",a <b>bold</b> walk'); await a.locator('.rmk-sl-read').click();
    assert.strictEqual(await a.evaluate(() => window.bad), undefined); assert.strictEqual(await a.locator('.rmk-sl-shot b').count(), 0); await a.context().close();
  });
  for (const [name, size, layout] of [['phone', { width: 390, height: 844 }], ['small-phone', { width: 320, height: 640 }], ['tablet', { width: 820, height: 1100 }], ['workspace', { width: 1280, height: 900 }, 'workspace'], ['workspace-phone', { width: 390, height: 844 }, 'workspace']]) {
    await step('nothing is cut off sideways: ' + name, async () => {
      const first = await open({ size, layout, stay: true }); await snap(first, name + '-first');
      if (layout === 'workspace') { await first.locator('[data-tb="source"]').click(); await first.locator('.rmk-tb-menu [data-src="shots"]').click(); } else await first.locator('.rmk-ownlist-btn').click();
      await fill(first); await first.locator('.rmk-sl-ok').check(); await first.locator('.rmk-sl-go').click(); await first.waitForFunction(() => /2 clips are ready/.test(document.querySelector('.rmk-sl-run').textContent));
      const r = await first.evaluate(() => { const h = document.querySelector('.rmk-sl-host').getBoundingClientRect(); return { page: document.documentElement.scrollWidth - window.innerWidth, out: [...document.querySelectorAll('.rmk-sl-host *')].filter((e) => { const b = e.getBoundingClientRect(); return b.width && (b.right > h.right + 1 || b.left < h.left - 1); }).map((e) => e.className || e.tagName), small: [...document.querySelectorAll('.rmk-sl-host button, .rmk-ownlist-btn')].filter((e) => { const b = e.getBoundingClientRect(); return b.width && b.height < 24; }).map((e) => e.className) }; });
      assert.ok(r.page <= 0, 'the page scrolls sideways by ' + r.page); assert.deepStrictEqual(r.out, []); assert.deepStrictEqual(r.small, []);
      await snap(first, name + '-list'); await first.context().close();
    });
  }
  await step('no page errors', async () => assert.deepStrictEqual(errors, []));
  await browser.close();
  console.log(passed + ' passed' + (process.exitCode ? ', some FAILED' : ''));
})();
