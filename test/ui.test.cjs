'use strict';
// Browser layout test for index.html. Run: node test/ui.test.cjs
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
  const exe = findChromium();
  let browser;
  try {
    browser = await chromium.launch({ headless: true, executablePath: exe, args: ['--no-sandbox'] });
  } catch (e) {
    console.error('CANNOT LAUNCH CHROMIUM (' + (exe || 'default') + '): ' + e.message.split('\n')[0]);
    console.error('Tests did NOT run.');
    process.exit(2);
  }
  const url = 'file://' + path.resolve(__dirname, '..', 'index.html');
  const errors = [];
  let passed = 0;
  const step = async (name, fn) => {
    try { await fn(); passed++; console.log('ok   - ' + name); }
    catch (e) { console.log('FAIL - ' + name + '\n       ' + e.message); process.exitCode = 1; }
  };

  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('requestfailed', (r) => errors.push('requestfailed: ' + r.url()));
  await page.goto(url);
  await page.waitForSelector('.rmk-app');

  await step('sidebar has the 5 nav buttons', async () => {
    const t = await page.locator('.rmk-side .rmk-nav-btn').allInnerTexts();
    assert.deepStrictEqual(t, ['Home', 'My shot list', 'Templates', 'My assets', 'My inspiration']);
    assert.strictEqual(await page.locator('.rmk-side .rmk-tasks li').count(), 5);
    assert.strictEqual(await page.locator('.rmk-side .rmk-logo, .rmk-side img').count(), 0, 'no logo in the left pane');
  });

  await step('mode line: true preview (no deps) shows the preview text', async () => {
    assert.strictEqual(await page.locator('.rmk-modeline').innerText(), 'Preview: this is the layout with sample data. Nothing is generated or charged yet.');
    assert.strictEqual(await page.locator('.rmk-bar-open').count(), 0);
  });

  await step('only one panel visible at a time, routes switch panels', async () => {
    for (const [hash, name] of [['#/remake', 'remake'], ['#/starters', 'starters'], ['#/assets', 'assets'], ['#/inspiration', 'inspiration'], ['#/task/1', 'task']]) {
      await page.evaluate((h) => { location.hash = h; }, hash);
      const vis = await page.locator('[data-panel]:visible').evaluateAll((els) => els.map((e) => e.getAttribute('data-panel')));
      assert.deepStrictEqual(vis, [name], hash);
    }
  });

  await step('#/starters shows at least 4 cards', async () => {
    await page.evaluate(() => { location.hash = '#/starters'; });
    assert.ok((await page.locator('.rmk-card:visible').count()) >= 4);
  });

  await step('modal opens with two bottom buttons, arrows change indicator, Esc closes, focus returns', async () => {
    const opener = page.locator('.rmk-card-open').first();
    await page.locator('.rmk-card').first().click({ position: { x: 20, y: 250 } });
    const dlg = page.locator('.rmk-modal[role="dialog"]');
    await dlg.waitFor({ state: 'visible' });
    assert.strictEqual(await dlg.locator('.rmk-modal-actions button').count(), 2);
    assert.deepStrictEqual(await dlg.locator('.rmk-modal-actions button').allInnerTexts(), ['Copy starter content', 'Use starter']);
    assert.strictEqual(await dlg.locator('.rmk-about-row').count(), 4);
    const ind = dlg.locator('.rmk-ind');
    assert.strictEqual((await ind.innerText()).trim(), '1 / 3');
    await dlg.locator('.rmk-next').click();
    assert.strictEqual((await ind.innerText()).trim(), '2 / 3');
    await dlg.locator('.rmk-next').click();
    assert.strictEqual((await ind.innerText()).trim(), '3 / 3');
    await dlg.locator('.rmk-next').click();
    assert.strictEqual((await ind.innerText()).trim(), '1 / 3');
    await dlg.locator('.rmk-prev').click();
    assert.strictEqual((await ind.innerText()).trim(), '3 / 3');
    await dlg.locator('[data-dot="1"]').click();
    assert.strictEqual((await ind.innerText()).trim(), '2 / 3');
    // favourite toggle
    const fav = dlg.locator('.rmk-fav');
    await fav.click();
    assert.strictEqual(await fav.getAttribute('aria-pressed'), 'true');
    // focus trap: tab many times, focus must stay inside the dialog
    for (let i = 0; i < 14; i++) {
      await page.keyboard.press('Tab');
      assert.ok(await page.evaluate(() => !!document.activeElement.closest('.rmk-modal')), 'focus escaped at tab ' + i);
    }
    await page.keyboard.press('Escape');
    await dlg.waitFor({ state: 'detached' }).catch(async () => { assert.ok(!(await dlg.isVisible())); });
    assert.ok(!(await page.locator('.rmk-modal').count()), 'modal still in DOM');
    assert.ok(await opener.evaluate((el) => el === document.activeElement), 'focus not returned to opener');
  });

  await step('X button closes the modal', async () => {
    await page.locator('.rmk-card-open').nth(1).click();
    await page.locator('.rmk-modal').waitFor({ state: 'visible' });
    await page.locator('.rmk-modal-x').click();
    assert.strictEqual(await page.locator('.rmk-modal').count(), 0);
  });

  await step('Check the link is disabled until text is typed, then enabled', async () => {
    await page.evaluate(() => { location.hash = '#/remake'; });
    const btn = page.getByRole('button', { name: 'Check the link' });
    assert.ok(await btn.isDisabled());
    await page.locator('.rmk-link').fill('https://example.com/post/1');
    assert.ok(await btn.isEnabled());
    await page.locator('.rmk-link').fill('');
    assert.ok(await btn.isDisabled());
    assert.strictEqual(await page.locator('.rmk-modes .rmk-chip').count(), 3);
  });

  await step('assets tabs switch and inspiration has 3 saved links', async () => {
    await page.evaluate(() => { location.hash = '#/assets'; });
    assert.strictEqual(await page.getByRole('tab').count(), 5);
    await page.getByRole('tab', { name: 'Characters' }).click();
    assert.ok(await page.locator('.rmk-empty').isVisible());
    await page.getByRole('tab', { name: 'Projects' }).click();
    assert.strictEqual(await page.locator('.rmk-tabpanel .rmk-li').count(), 3);
    await page.evaluate(() => { location.hash = '#/inspiration'; });
    assert.strictEqual(await page.locator('[data-panel="inspiration"] .rmk-li').count(), 3);
  });

  await step('task view: 4 scenes, Approve disabled while a scene fails, enabled after Keep anyway', async () => {
    await page.evaluate(() => { location.hash = '#/task/1'; });
    assert.strictEqual(await page.locator('.rmk-scene').count(), 4);
    const approve = page.getByRole('button', { name: 'Approve and release' });
    assert.ok(await approve.isDisabled());
    assert.ok(await page.getByRole('button', { name: /^Redo · 2 left$/ }).isVisible());
    await page.getByRole('button', { name: 'Keep anyway' }).click();
    assert.ok(await approve.isEnabled());
  });

  await step('account menu opens with 6 items and every one does something', async () => {
    await page.getByRole('button', { name: 'Account menu' }).click();
    assert.deepStrictEqual(await page.locator('.rmk-menu [role="menuitem"]').allInnerTexts(),
      ['My orders', 'Connections & API keys', 'Language', 'Theme', 'Help', 'Sign in']);
    await page.keyboard.press('Escape');
    assert.ok(!(await page.locator('.rmk-menu').isVisible()));
    const openItem = async (item) => { await page.getByRole('button', { name: 'Account menu' }).click(); await page.locator('.rmk-menu [role="menuitem"]', { hasText: item }).click(); };
    await openItem('My orders');
    assert.ok(await page.locator('.rmk-sheet-list li').count() >= 1, 'orders are listed');
    assert.strictEqual(await page.locator('.rmk-sheet a[href="/app/?door=account"]').count(), 1);
    await page.locator('.rmk-sheet-x').click();
    assert.strictEqual(await page.locator('.rmk-sheet').count(), 0);
    await openItem('Connections & API keys');
    assert.match(await page.locator('.rmk-sheet').innerText(), /Apify[\s\S]*Hindsight[\s\S]*GitHub token/);
    assert.ok(await page.locator('.rmk-sheet a[href="/app/?page=secrets"]').count() >= 1);
    await page.locator('[data-sheet-apify]').click();
    await page.locator('.rmk-keyform').waitFor({ state: 'visible', timeout: 3000 }).catch(() => assert.fail('Connect here opens the Apify token form'));
    await openItem('Language');
    await page.locator('.rmk-langsel').selectOption('Bahasa Melayu');
    assert.match(await page.locator('.rmk-sheet-note').innerText(), /Saved: Bahasa Melayu/);
    assert.strictEqual(await page.evaluate(() => localStorage.getItem('syok_remake_script_lang')), 'Bahasa Melayu');
    await page.keyboard.press('Escape');
    assert.strictEqual(await page.locator('.rmk-sheet').count(), 0);
    await page.evaluate(() => localStorage.removeItem('syok_remake_script_lang'));
    await openItem('Theme');
    assert.match((await page.locator('[role="status"]').allInnerTexts()).join(' '), /Theme: /);
    await page.getByRole('button', { name: 'Account menu' }).click();
    await page.locator('.rmk-menu [role="menuitem"]', { hasText: 'Theme' }).click();
  });

  await step('text contrast is at least 4.5:1 on key elements (both themes)', async () => {
    const worst = await page.evaluate(() => {
      const parse = (c) => { const m = c.match(/[\d.]+/g).map(Number); return { r: m[0], g: m[1], b: m[2], a: m.length > 3 ? m[3] : 1 }; };
      const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
      const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c.a > 0.95) return c; } return { r: 7, g: 5, b: 14, a: 1 }; };
      const out = [];
      for (const theme of ['dark', 'light']) {
        const app = document.querySelector('.rmk-app');
        app.classList.toggle('rmk-light', theme === 'light');
        const sels = ['.rmk-nav-btn', '.rmk-nav-btn[aria-current]', '.rmk-tasks-h', '.rmk-task-name', '.rmk-acct-btn', '.rmk-h1', '.rmk-label', '.rmk-chip', '.rmk-chip[aria-pressed="true"]', '.rmk-btn.rmk-primary:not(:disabled)', '.rmk-btn:disabled', '.rmk-pill.rmk-pass', '.rmk-pill.rmk-fail', '.rmk-note', '.rmk-desc', '.rmk-author', '.rmk-count', '.rmk-input'];
        for (const hash of ['#/remake', '#/starters', '#/assets', '#/task/1']) {
          location.hash = hash;
          document.dispatchEvent(new Event('x'));
          window.dispatchEvent(new HashChangeEvent('hashchange'));
          for (const s of sels) {
            document.querySelectorAll(s).forEach((el) => {
              if (el.offsetParent === null) return;
              const fg = parse(getComputedStyle(el).color), bg = bgOf(el);
              const l1 = lum(fg), l2 = lum(bg);
              const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
              out.push({ theme, hash, s, ratio });
            });
          }
        }
        app.classList.remove('rmk-light');
      }
      return out.sort((a, b) => a.ratio - b.ratio)[0];
    });
    assert.ok(worst.ratio >= 4.5, 'lowest contrast ' + worst.ratio.toFixed(2) + ' on ' + worst.s + ' (' + worst.theme + ' ' + worst.hash + ')');
  });

  await step('grid is 4 / 2 / 1 columns at desktop / tablet / phone', async () => {
    await page.evaluate(() => { location.hash = '#/starters'; });
    const cols = () => page.locator('.rmk-grid').evaluate((g) => getComputedStyle(g).gridTemplateColumns.split(' ').length);
    assert.strictEqual(await cols(), 4);
    await page.setViewportSize({ width: 820, height: 900 });
    assert.strictEqual(await cols(), 2);
    await page.setViewportSize({ width: 390, height: 844 });
    assert.strictEqual(await cols(), 1);
  });

  await step('at 390px sidebar collapses, hamburger visible, no horizontal scroll on any panel', async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(await page.locator('.rmk-burger').isVisible(), 'hamburger hidden');
    // the drawer slides out over ~0.2s after the resize, so wait for it to be hidden
    await page.locator('.rmk-side').waitFor({ state: 'hidden', timeout: 3000 }).catch(() => assert.fail('sidebar still visible at 390px'));
    for (const hash of ['#/remake', '#/starters', '#/assets', '#/inspiration', '#/task/1']) {
      await page.evaluate((h) => { location.hash = h; }, hash);
      const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, bw: document.body.scrollWidth, app: document.querySelector('.rmk-app').scrollWidth }));
      assert.ok(o.sw <= o.cw && o.bw <= o.cw && o.app <= o.cw, hash + ' overflows: ' + JSON.stringify(o));
    }
    await page.locator('.rmk-burger').click();
    await page.locator('.rmk-side').waitFor({ state: 'visible', timeout: 3000 });
    // the close button inside the drawer is a real, labelled close control on a narrow pane
    assert.strictEqual(await page.locator('.rmk-collapse').getAttribute('aria-label'), 'Close menu');
    const cb = await page.locator('.rmk-collapse').boundingBox();
    assert.ok(cb.width >= 44 && cb.height >= 44, 'close button is a full touch target');
    await page.locator('.rmk-collapse').click();
    await page.locator('.rmk-side').waitFor({ state: 'hidden', timeout: 3000 }).catch(() => assert.fail('close button did not close the drawer'));
    await page.locator('.rmk-burger').click();
    await page.locator('.rmk-side').waitFor({ state: 'visible', timeout: 3000 }).catch(async () => assert.fail('drawer did not open: ' + (await page.evaluate(() => document.querySelector('.rmk-app').className))));
    await page.locator('.rmk-side .rmk-nav-btn', { hasText: 'Templates' }).click();
    await page.locator('.rmk-side').waitFor({ state: 'hidden', timeout: 3000 }).catch(() => assert.fail('drawer did not close after navigating'));
  });

  await step('no console errors', async () => {
    assert.deepStrictEqual(errors, []);
  });

  await step('final test card (preview): collapsed, button disabled, "Open this on syok-ai.com to run it"', async () => {
    await page.evaluate(() => { location.hash = '#/remake'; });
    assert.ok(!(await page.locator('details.rmk-final').evaluate((d) => d.open)));
    assert.ok(/Final test \(one small paid test\)/.test(await page.locator('.rmk-final > summary').innerText()));
    await page.locator('.rmk-final > summary').click();
    assert.ok(await page.locator('.rmk-final-run').isDisabled());
    assert.strictEqual(await page.locator('.rmk-final-note').innerText(), 'Open this on syok-ai.com to run it');
    assert.strictEqual(await page.locator('.rmk-final-clip').getAttribute('accept'), 'video/*');
    assert.strictEqual(await page.locator('.rmk-final-photo').getAttribute('accept'), 'image/*');
    assert.ok(!(await page.locator('.rmk-final-consent').isChecked()) && !(await page.locator('.rmk-final-wan').isChecked()));
    assert.ok(/\$0\.40/.test(await page.locator('.rmk-final-cost').innerText()));
  });

  await step('destroy() empties the container', async () => {
    await page.evaluate(() => window.rmkHandle.destroy());
    assert.strictEqual(await page.locator('.rmk-app').count(), 0);
  });

  /* ---- with a (fake) app api: link check, Apify token form ---- */
  const errors2 = [];
  const page2 = await ctx.newPage();
  page2.on('console', (m) => { if (m.type() === 'error') errors2.push('console: ' + m.text()); });
  page2.on('pageerror', (e) => errors2.push('pageerror: ' + e.message));
  await page2.goto(url);
  await page2.waitForSelector('.rmk-app');
  await page2.evaluate(() => {
    window.rmkHandle.destroy();
    window.__calls = [];
    window.__apify = false;
    window.__reject = false;
    const api = async (path, opts) => {
      window.__calls.push([path, opts && opts.method, opts && opts.body]);
      if (path === '/v1/effects/keys') return { services: [{ provider: 'magichour', connected: true }, { provider: 'apify', connected: window.__apify }] };
      if (path === '/v1/effects/keys/apify') {
        if (window.__reject) throw new Error("Apify didn't accept that token.");
        window.__apify = true; return { ok: true };
      }
      if (path === '/v1/effects/remake/read') {
        if (window.__ytFail) throw new Error('YouTube says this video is private, removed or not embeddable. Nothing was charged.');
        return { ok: true, platform: 'youtube', title: 'Me at the zoo', author: 'jawed' };
      }
      if (path === '/v1/effects/remake/frames') {
        if (window.__frFail) throw new Error('The cloud browser is not set up on this Worker yet.');
        return { ok: true, durationSeconds: 14, frames: [{ atSeconds: 3, jpegBase64: 'QUJD' }, { atSeconds: 6, jpegBase64: 'REVG' }, { atSeconds: 9, jpegBase64: 'R0hJ' }] };
      }
      if (path === '/v1/effects/remake/memory') {
        if (window.__memFail) throw new Error('Connect your Hindsight key in the Key book first.');
        const b = JSON.parse(opts.body);
        if (window.__memNoBank && b.action === 'recall') throw new Error('Hindsight did not answer. Nothing was changed.');
        if (window.__memDown && b.action === 'retain') throw new Error('Hindsight did not answer. Nothing was changed.');
        if (b.action === 'recall') return { ok: true, results: Array.from({ length: 7 }, (_, i) => ({ text: 'Remembered note ' + (i + 1), type: 'world', context: '' })) };
        if (b.action === 'retain') return { ok: true, items: 1, tokens: 3000, estCostUsd: 0.03 };
      }
      throw new Error('unexpected ' + path);
    };
    window.rmkHandle = window.SyokRemakeUI.mount(document.getElementById('app'), { api });
  });
  const status2 = () => page2.locator('[data-panel="remake"] .rmk-status').innerText();
  const press = async (u) => {
    await page2.locator('.rmk-link').fill(u);
    await page2.getByRole('button', { name: 'Check the link' }).click();
    await page2.waitForFunction(() => !/Checking|Reading the YouTube/.test(document.querySelector('[data-panel="remake"] .rmk-status').textContent));
  };

  await step('app mode: TikTok link without an Apify token asks for the token, fetches nothing', async () => {
    await press('https://www.tiktok.com/@a/video/1');
    assert.ok(/needs your own Apify key/.test(await status2()), await status2());
    assert.ok(await page2.locator('.rmk-keyform').isVisible());
    assert.strictEqual(await page2.locator('.rmk-keyinput').getAttribute('type'), 'password');
    const calls = await page2.evaluate(() => window.__calls);
    assert.ok(calls.every((c) => c[0] === '/v1/effects/keys' && !c[1]), JSON.stringify(calls));
  });

  await step('app mode: the token box fits a phone screen', async () => {
    await page2.setViewportSize({ width: 390, height: 800 });
    const ok = await page2.evaluate(() => { const f = document.querySelector('.rmk-keyform'); return f.scrollWidth <= f.clientWidth + 1 && document.documentElement.scrollWidth <= window.innerWidth + 1; });
    assert.ok(ok);
    await page2.setViewportSize({ width: 1280, height: 800 });
  });

  await step('app mode: YouTube link works with no token, shows title and channel, says how to get frames and that sound is not read', async () => {
    await press('https://youtu.be/jNQXAC9IVRw?si=x');
    const t = await status2();
    assert.ok(/Me at the zoo/.test(t) && /jawed/.test(t), t);
    assert.ok(/Get reference frames/.test(t) && /sound is not read/.test(t) && /Nothing was charged/.test(t), t);
    assert.ok(!(await page2.locator('.rmk-keyform').isVisible()));
    const calls = await page2.evaluate(() => window.__calls);
    const rd = calls.filter((c) => c[0] === '/v1/effects/remake/read');
    assert.strictEqual(rd.length, 1);
    assert.strictEqual(rd[0][1], 'POST');
    assert.ok(!/si=x/.test(rd[0][2]), 'tracking params are stripped: ' + rd[0][2]);
  });

  await step('app mode: after a YouTube read the frames button appears; pressing it shows frames and a scene count', async () => {
    await press('https://youtu.be/jNQXAC9IVRw');
    assert.ok(await page2.locator('.rmk-getframes').isVisible());
    assert.strictEqual(await page2.locator('.rmk-frame').count(), 0);
    await page2.locator('.rmk-getframes').click();
    await page2.waitForFunction(() => document.querySelectorAll('.rmk-frame').length === 3);
    const t = await status2();
    assert.ok(/3 reference frames/.test(t) && /3 scenes of up to 5 s/.test(t) && /Nothing was charged/.test(t), t);
    const plan = await page2.locator('.rmk-plan').textContent();
    assert.ok(/3 clips of 5 s \(15 s in all\)\. Nothing runs until you confirm/.test(plan), plan);
    assert.ok(/character swap/.test(plan) && /AI check on 4 points with up to 2 redos/.test(plan) && /your Approve/.test(plan), plan);
    assert.ok(!(await page2.evaluate(() => window.__calls.some((c) => /\/v1\/qwen\//.test(c[0])))), 'no clip route is called');
    const calls = await page2.evaluate(() => window.__calls.filter((c) => c[0] === '/v1/effects/remake/frames'));
    assert.strictEqual(calls.length, 1);
  });

  const memCalls = () => page2.evaluate(() => window.__calls.filter((c) => c[0] === '/v1/effects/remake/memory').map((c) => JSON.parse(c[2])));

  await step('memory: the block is hidden before a plan exists and nothing runs by itself', async () => {
    await press('https://youtu.be/jNQXAC9IVRw');
    assert.ok(!(await page2.locator('.rmk-memory').isVisible()));
    assert.strictEqual((await memCalls()).length, 0);
  });

  await step('memory: after a plan the block appears with its two buttons, still no calls', async () => {
    await page2.locator('.rmk-getframes').click();
    await page2.waitForFunction(() => document.querySelectorAll('.rmk-frame').length === 3);
    assert.ok(await page2.locator('.rmk-memory').isVisible());
    assert.ok(/Memory \(Hindsight\)/.test(await page2.locator('.rmk-memory').innerText()));
    assert.ok(await page2.getByRole('button', { name: 'Show what Remake remembers' }).isVisible());
    assert.ok(await page2.getByRole('button', { name: 'Remember this plan' }).isVisible());
    assert.ok(!(await page2.getByRole('button', { name: /Yes, store it/ }).isVisible()));
    assert.strictEqual((await memCalls()).length, 0);
  });

  await step('memory: "Show what Remake remembers" lists at most 5 notes using the video title', async () => {
    await page2.getByRole('button', { name: 'Show what Remake remembers' }).click();
    await page2.waitForFunction(() => document.querySelectorAll('.rmk-memnotes li').length > 0);
    assert.strictEqual(await page2.locator('.rmk-memnotes li').count(), 5);
    assert.ok(/Remembered note 1/.test(await page2.locator('.rmk-memnotes').innerText()));
    const c = await memCalls();
    assert.strictEqual(c.length, 1);
    assert.deepStrictEqual(c[0], { action: 'recall', query: 'Me at the zoo' });
  });

  await step('memory: "Remember this plan" shows the cost first and makes no call until the second click', async () => {
    await page2.getByRole('button', { name: 'Remember this plan' }).click();
    assert.ok(/under 1 cent/.test(await page2.locator('.rmk-memstatus').innerText()));
    assert.ok(await page2.getByRole('button', { name: 'Yes, store it (under 1 cent)' }).isVisible());
    assert.strictEqual((await memCalls()).filter((b) => b.action === 'retain').length, 0);
    await page2.getByRole('button', { name: 'Yes, store it (under 1 cent)' }).click();
    await page2.waitForFunction(() => /Stored/.test(document.querySelector('.rmk-memstatus').textContent));
    const r = (await memCalls()).filter((b) => b.action === 'retain');
    assert.strictEqual(r.length, 1);
    assert.ok(/Me at the zoo/.test(r[0].text) && /3 scenes/.test(r[0].text), r[0].text);
    assert.ok(!(await page2.getByRole('button', { name: /Yes, store it/ }).isVisible()));
  });

  await step('memory: not connected shows the Key book message and nothing was charged', async () => {
    await page2.evaluate(() => { window.__memFail = true; });
    await page2.getByRole('button', { name: 'Show what Remake remembers' }).click();
    await page2.waitForFunction(() => /Key book/.test(document.querySelector('.rmk-memstatus').textContent));
    const t = await page2.locator('.rmk-memstatus').innerText();
    assert.ok(/Connect your Hindsight key in the Key book first\./.test(t) && /Nothing was charged/.test(t), t);
    await page2.evaluate(() => { window.__memFail = false; });
  });

  await step('memory: recall with no bank yet (router 502 "Hindsight did not answer") shows "Nothing remembered yet."', async () => {
    await page2.evaluate(() => { window.__memNoBank = true; });
    await page2.locator('.rmk-memnotes').evaluate((el) => { el.innerHTML = ''; });
    await page2.getByRole('button', { name: 'Show what Remake remembers' }).click();
    await page2.waitForFunction(() => /Nothing remembered yet\./.test(document.querySelector('.rmk-memstatus').textContent));
    const t = await page2.locator('.rmk-memstatus').innerText();
    assert.strictEqual(t, 'Nothing remembered yet.');
    assert.ok(!/did not answer/.test(t));
    assert.strictEqual(await page2.locator('.rmk-memnotes li').count(), 0);
    await page2.evaluate(() => { window.__memNoBank = false; });
  });

  await step('memory: the same 502 on store still shows the real error', async () => {
    await page2.evaluate(() => { window.__memDown = true; });
    await page2.getByRole('button', { name: 'Remember this plan' }).click();
    await page2.getByRole('button', { name: 'Yes, store it (under 1 cent)' }).click();
    await page2.waitForFunction(() => /did not store the note|Could not store/.test(document.querySelector('.rmk-memstatus').textContent) || /did not answer/.test(document.querySelector('.rmk-memstatus').textContent));
    const t = await page2.locator('.rmk-memstatus').innerText();
    assert.ok(!/Nothing remembered yet/.test(t) && !/^Stored/.test(t), t);
    await page2.evaluate(() => { window.__memDown = false; });
  });

  await step('app mode: a frames failure shows the reason; changing the link hides the strip', async () => {
    await page2.evaluate(() => { window.__frFail = true; });
    await page2.locator('.rmk-getframes').click();
    await page2.waitForFunction(() => /not set up/.test(document.querySelector('[data-panel="remake"] .rmk-status').textContent));
    await page2.evaluate(() => { window.__frFail = false; });
    await page2.locator('.rmk-link').fill('https://youtu.be/other123456');
    assert.ok(!(await page2.locator('.rmk-refs').isVisible()));
    assert.strictEqual(await page2.locator('.rmk-frame').count(), 0);
    assert.ok(!(await page2.locator('.rmk-memory').isVisible()), 'memory block hides when the link changes');
  });

  await step('app mode: a YouTube read failure shows the reason and nothing breaks', async () => {
    await page2.evaluate(() => { window.__ytFail = true; });
    await press('https://youtu.be/jNQXAC9IVRw');
    assert.ok(/private, removed or not embeddable/.test(await status2()), await status2());
    await page2.evaluate(() => { window.__ytFail = false; });
  });

  await step('app mode: a bad link is refused with the reason', async () => {
    await press('nope');
    assert.ok(/does not look like a full web link/.test(await status2()));
    assert.ok(!(await page2.locator('.rmk-keyform').isVisible()));
  });

  await step('app mode: a rejected token shows the message and keeps the form', async () => {
    await press('https://www.tiktok.com/@a/video/1');
    await page2.evaluate(() => { window.__reject = true; });
    await page2.locator('.rmk-keyinput').fill('apify_api_SECRETSECRET');
    await page2.getByRole('button', { name: 'Save token' }).click();
    await page2.waitForFunction(() => /didn't accept/.test(document.querySelector('[data-panel="remake"] .rmk-status').textContent));
    assert.ok(await page2.locator('.rmk-keyform').isVisible());
    assert.ok(!(await status2()).includes('SECRETSECRET'));
  });

  await step('app mode: a good token is sent once, cleared, hides the form, and the link then works', async () => {
    await page2.evaluate(() => { window.__reject = false; });
    await page2.locator('.rmk-keyinput').fill('apify_api_goodtoken123');
    await page2.getByRole('button', { name: 'Save token' }).click();
    await page2.waitForFunction(() => /Apify token connected/.test(document.querySelector('[data-panel="remake"] .rmk-status').textContent));
    assert.ok(!(await page2.locator('.rmk-keyform').isVisible()));
    assert.strictEqual(await page2.locator('.rmk-keyinput').inputValue(), '');
    const puts = (await page2.evaluate(() => window.__calls)).filter((c) => c[1] === 'PUT' && /goodtoken123/.test(c[2] || ''));
    assert.strictEqual(puts.length, 1);
    await page2.getByRole('button', { name: 'Check the link' }).click();
    await page2.waitForFunction(() => /Link understood \(tiktok\)/.test(document.querySelector('[data-panel="remake"] .rmk-status').textContent));
  });

  await step('app mode: a note says Apify and Hindsight keys live in the Key book (Settings)', async () => {
    const t = await page2.locator('.rmk-keybooknote').innerText();
    assert.strictEqual(t, 'Keys for link reading (Apify) and memory (Hindsight) are kept in your Key book (Settings).');
    assert.strictEqual(await page2.locator('.rmk-hsform').count(), 0);
  });

  await step('app mode: no console errors', async () => {
    assert.deepStrictEqual(errors2, []);
  });

  /* ---- final test card with fake api + apiRaw (no network) ---- */
  const errors3 = [];
  const page3 = await ctx.newPage();
  page3.on('console', (m) => { if (m.type() === 'error') errors3.push('console: ' + m.text()); });
  page3.on('pageerror', (e) => errors3.push('pageerror: ' + e.message));
  await page3.goto(url);
  await page3.waitForSelector('.rmk-app');
  await page3.evaluate(() => {
    window.rmkHandle.destroy();
    window.__calls = []; window.__raws = []; window.__t451 = false;
    const api = async (path, opts) => {
      window.__calls.push([path, opts && opts.method]);
      if (/\/h3\/health$/.test(path)) { if (window.__noH3) throw new Error('Connect your MiniMax H3 Modal app first.'); return { ok: true, weights: 'ready' }; }
      if (/\/status\//.test(path)) return { check: { state: 'ready' }, swap: { state: 'done' } };
      if (/\/generate\//.test(path)) return { ok: true };
      if (/\/save\//.test(path)) return { file: { url: 'data:video/mp4;base64,AAAA', name: 'x.mp4' } };
      throw new Error('unexpected ' + path);
    };
    const apiRaw = async (path, opts) => {
      window.__raws.push([path, opts.headers['Content-Type'], opts.body instanceof Blob]);
      if (window.__t451) return { ok: false, status: 451, json: async () => ({ error: 'territory' }) };
      return { ok: true, status: 200, json: async () => ({ job: '0123456789abcdef' }) };
    };
    window.rmkHandle = window.SyokRemakeUI.mount(document.getElementById('app'), { api, apiRaw });
  });
  await page3.locator('.rmk-final > summary').click();
  const clipF = { name: 'mine.mp4', mimeType: 'video/mp4', buffer: Buffer.from('vid') };
  const photoF = { name: 'c.png', mimeType: 'image/png', buffer: Buffer.from('img') };

  await step('final test card (app): button stays disabled until both files AND the consent box', async () => {
    assert.ok(await page3.locator('.rmk-final-run').isDisabled());
    await page3.locator('.rmk-final-clip').setInputFiles(clipF);
    assert.ok(await page3.locator('.rmk-final-run').isDisabled());
    await page3.locator('.rmk-final-photo').setInputFiles(photoF);
    assert.ok(await page3.locator('.rmk-final-run').isDisabled());
    assert.strictEqual(await page3.locator('.rmk-final-note').innerText(), '');
    assert.deepStrictEqual(await page3.evaluate(() => window.__calls.map((c) => c[0])), ['/v1/effects/modal/h3/health'], 'only the free connection check');
    assert.strictEqual(await page3.evaluate(() => window.__raws.length), 0);
    assert.ok(await page3.locator('.rmk-final-conn').isHidden());
    await page3.locator('.rmk-final-consent').check();
    assert.ok(!(await page3.locator('.rmk-final-run').isDisabled()));
    assert.strictEqual((await page3.evaluate(() => window.__calls.length + window.__raws.length)), 1, 'nothing runs on its own beyond the free check');
  });

  await step('final test card (app): the wan tick changes the cost lines ($0.58 with, none without)', async () => {
    assert.ok(!/\$0\.58/.test(await page3.locator('.rmk-final-cost').innerText()));
    await page3.locator('.rmk-final-wan').check();
    assert.ok(/\$0\.18/.test(await page3.locator('.rmk-final-cost').innerText()) && /\$0\.58/.test(await page3.locator('.rmk-final-cost').innerText()));
    await page3.locator('.rmk-final-wan').uncheck();
  });

  await step('final test card (app): the consent line follows the Wan tick, same numbers as the cost lines', async () => {
    const consent = () => page3.locator('.rmk-final-consent').locator('xpath=..').innerText();
    await page3.locator('.rmk-final-wan').uncheck();
    let t = await consent();
    assert.ok(/About \$0\.40, I will be stopped at \$0\.70\./.test(t) && !/\$0\.58/.test(t), t);
    assert.ok(/Total: about \$0\.40/.test(await page3.locator('.rmk-final-cost').innerText()));
    await page3.locator('.rmk-final-wan').check();
    t = await consent();
    assert.ok(/About \$0\.58, I will be stopped at \$0\.70\./.test(t) && !/\$0\.40/.test(t), t);
    assert.ok(/Total: about \$0\.58/.test(await page3.locator('.rmk-final-cost').innerText()));
    await page3.locator('.rmk-final-wan').uncheck();
    assert.ok(/About \$0\.40/.test(await consent()));
  });

  await step('mode line: app mode shows the accurate paid-step line, not the preview text', async () => {
    const t = await page3.locator('.rmk-modeline').innerText();
    assert.ok(/^Free steps run on their own\. Paid steps only run from the Final test card or from My shot list, after you confirm/.test(t), t);
    assert.ok(!/Nothing is generated or charged yet/.test(t));
  });

  await step('final test card (app): run sends one multipart upload, polls, and shows the saved video', async () => {
    await page3.locator('.rmk-final-run').click();
    await page3.waitForFunction(() => !document.querySelector('.rmk-final-video').hidden);
    const raws = await page3.evaluate(() => window.__raws);
    assert.strictEqual(raws.length, 1);
    assert.strictEqual(raws[0][0], '/v1/effects/modal/h3/swap?model=ref2va');
    assert.ok(/^multipart\/form-data; boundary=/.test(raws[0][1]) && raws[0][2] === true);
    assert.ok(/Done/.test(await page3.locator('.rmk-final-steps').innerText()));
    assert.ok(await page3.locator('.rmk-final-run').isDisabled(), 'cannot be pressed twice');
    assert.ok(!(await page3.evaluate(() => window.__calls.some((c) => /qwen/.test(c[0])))), 'no Wan call when unticked');
  });

  await step('final test card (app): territory 451 shows the plain message and stops', async () => {
    await page3.evaluate(() => { window.__t451 = true; window.__raws = []; window.__calls = []; });
    await page3.evaluate(() => { window.rmkHandle.destroy(); });
    await page3.evaluate(() => {
      const api = async (p) => { window.__calls.push([p]); return /h3\/health$/.test(p) ? { ok: true, weights: 'ready' } : {}; };
      const apiRaw = async (p, o) => { window.__raws.push([p]); return { ok: false, status: 451, json: async () => ({ error: 'territory' }) }; };
      window.rmkHandle = window.SyokRemakeUI.mount(document.getElementById('app'), { api, apiRaw });
    });
    await page3.locator('.rmk-final > summary').click();
    await page3.locator('.rmk-final-clip').setInputFiles(clipF);
    await page3.locator('.rmk-final-photo').setInputFiles(photoF);
    await page3.locator('.rmk-final-consent').check();
    await page3.locator('.rmk-final-run').click();
    await page3.waitForFunction(() => /not available where you are/.test(document.querySelector('.rmk-final-err').textContent));
    assert.strictEqual(await page3.evaluate(() => window.__calls.filter((c) => !/h3\/health$/.test(c[0])).length), 0);
    assert.ok(await page3.locator('.rmk-final-video').isHidden());
  });

  await step('final test card (app): swap app not connected is said up front, Run stays off, Check again re-checks', async () => {
    await page3.evaluate(() => {
      window.rmkHandle.destroy(); window.__calls = []; window.__raws = []; window.__noH3 = true;
      const api = async (p) => { window.__calls.push([p]); if (window.__noH3) throw new Error('Connect your MiniMax H3 Modal app first.'); return { ok: true, weights: 'ready' }; };
      const apiRaw = async (p) => { window.__raws.push([p]); return { ok: false, status: 500, json: async () => ({}) }; };
      window.rmkHandle = window.SyokRemakeUI.mount(document.getElementById('app'), { api, apiRaw });
    });
    await page3.locator('.rmk-final > summary').click();
    await page3.waitForFunction(() => /cannot run yet/.test(document.querySelector('.rmk-final-conn-text').textContent));
    assert.strictEqual(await page3.locator('.rmk-final-conn-actions a').getAttribute('href'), '/app/?lib=syok-swap');
    await page3.locator('.rmk-final-clip').setInputFiles(clipF);
    await page3.locator('.rmk-final-photo').setInputFiles(photoF);
    await page3.locator('.rmk-final-consent').check();
    assert.ok(await page3.locator('.rmk-final-run').isDisabled());
    await page3.evaluate(() => { window.__noH3 = false; });
    await page3.locator('.rmk-final-conn-again').click();
    await page3.waitForFunction(() => document.querySelector('.rmk-final-conn').hidden);
    assert.ok(!(await page3.locator('.rmk-final-run').isDisabled()));
    assert.strictEqual(await page3.evaluate(() => window.__raws.filter((r) => /modal/.test(r[0])).length), 0, 'no clip was uploaded');
  });

  await step('front page link: put in the box once, only when fresh and a web link, and nothing runs', async () => {
    const r = await page3.evaluate(() => {
      const calls = [];
      const api = async (p) => { calls.push(p); return {}; };
      const apiRaw = async () => ({ ok: false, status: 404, json: async () => ({}) });
      const host = document.getElementById('app');
      const go = (value) => {
        window.rmkHandle.destroy();
        if (value !== null) localStorage.setItem('syok_remake_pending_link', value);
        window.rmkHandle = window.SyokRemakeUI.mount(host, { api, apiRaw, layout: 'workspace' });
        return [host.querySelector('.rmk-link').value, localStorage.getItem('syok_remake_pending_link')];
      };
      const fresh = go(JSON.stringify({ u: 'https://youtu.be/jNQXAC9IVRw', t: Date.now() }));
      const note = host.querySelector('[data-panel="remake"] .rmk-status').textContent;
      return { fresh, note, again: go(null), old: go(JSON.stringify({ u: 'https://youtu.be/x', t: Date.now() - 3700000 })),
        bad: go(JSON.stringify({ u: 'javascript:alert(1)', t: Date.now() })), junk: go('not json'), calls: calls.filter((c) => !/trend|orders|storage|files/.test(c)) };
    });
    assert.deepStrictEqual(r.fresh, ['https://youtu.be/jNQXAC9IVRw', null]);
    assert.ok(/front page is here/.test(r.note), r.note);
    for (const k of ['again', 'old', 'bad']) assert.deepStrictEqual(r[k], ['', null], k);
    assert.strictEqual(r.junk[0], '');
    assert.deepStrictEqual(r.calls, []);
  });

  await step('final test card: no console errors', async () => {
    assert.deepStrictEqual(errors3, []);
  });


  /* ---- app hero + top bar (same look as the public Syok Remake page) ---- */
  const errors4 = [];
  const page4 = await ctx.newPage();
  page4.on('console', (m) => { if (m.type() === 'error') errors4.push('console: ' + m.text()); });
  page4.on('pageerror', (e) => errors4.push('pageerror: ' + e.message));
  page4.on('requestfailed', (r) => errors4.push('requestfailed: ' + r.url()));
  await page4.setViewportSize({ width: 1280, height: 800 });
  await page4.goto(url);
  await page4.waitForSelector('.rmk-app');
  await page4.evaluate(() => { location.hash = '#/remake'; });

  await step('app hero: top bar has logo, 5 links, EN chip, GitHub pill on white, and no "Open the app" button', async () => {
    const bar = page4.locator('header.rmk-bar');
    assert.ok(await bar.isVisible());
    assert.strictEqual(await bar.evaluate((e) => getComputedStyle(e).backgroundColor), 'rgb(255, 255, 255)');
    assert.strictEqual((await bar.locator('.rmk-brand').innerText()).trim(), 'Syok Remake');
    assert.deepStrictEqual(await bar.locator('.rmk-bar-nav a').allInnerTexts(), ['Features', 'How it works', 'Open source', 'FAQ', 'Your own keys']);
    assert.strictEqual((await bar.locator('.rmk-bar-chip').innerText()).trim(), 'EN');
    const gh = bar.getByRole('link', { name: 'GitHub' });
    assert.strictEqual(await gh.getAttribute('href'), 'https://github.com/syok-labs/syok-remake');
    assert.ok(/noopener/.test(await gh.getAttribute('rel')));
    assert.strictEqual(await bar.getByRole('link', { name: 'Open the app' }).count(), 0);
    assert.strictEqual(await bar.locator('.rmk-bar-open').count(), 0);
    assert.deepStrictEqual(await bar.locator('.rmk-bar-right a').allInnerTexts(), ['GitHub']);
    for (const a of await bar.locator('.rmk-bar-nav a').all()) assert.ok((await a.getAttribute('href')).startsWith('https://syok-ai.com/syok-remake#'));
  });

  await step('app hero: the bar stays at the top while the page scrolls', async () => {
    await page4.evaluate(() => { document.querySelector('.rmk-main').scrollTop = 300; });
    const top = await page4.locator('header.rmk-bar').evaluate((e) => Math.round(e.getBoundingClientRect().top));
    assert.strictEqual(top, 0);
    await page4.evaluate(() => { document.querySelector('.rmk-main').scrollTop = 0; });
  });

  await step('app hero: flat Claude-style hero (no dark box, no collage), serif h1, YouTube/TikTok/Instagram chips', async () => {
    const hero = page4.locator('.rmk-hero');
    assert.ok(await hero.isVisible());
    assert.strictEqual(await hero.evaluate((e) => getComputedStyle(e).backgroundColor), 'rgba(0, 0, 0, 0)');
    assert.ok(await page4.locator('.rmk-collage').isHidden(), 'the tilted cards are not shown');
    assert.strictEqual(await page4.locator('h1.rmk-h1:visible').count(), 1);
    assert.ok(await page4.locator('.rmk-hero .rmk-h1').evaluate((e) => parseFloat(getComputedStyle(e).fontSize) >= 26 && /Remake Serif/.test(getComputedStyle(e).fontFamily)));
    assert.deepStrictEqual(await page4.locator('.rmk-plats li').allInnerTexts(), ['YouTube', 'TikTok', 'Instagram']);
  });

  await step('app hero: the "Paste a post link" bar IS the app link field (one input, one check button, same handler)', async () => {
    assert.strictEqual(await page4.locator('.rmk-link').count(), 1);
    assert.strictEqual(await page4.locator('input[type="url"]').count(), 1);
    assert.strictEqual(await page4.getByRole('button', { name: 'Check the link' }).count(), 1);
    assert.ok(await page4.locator('.rmk-herobar .rmk-link').isVisible());
    assert.ok(await page4.locator('.rmk-herobar .rmk-check').isVisible());
    assert.strictEqual(await page4.locator('.rmk-link').getAttribute('placeholder'), 'Paste a post link');
    assert.strictEqual(await page4.getByLabel('Post link').count(), 1);
    const btn = page4.getByRole('button', { name: 'Check the link' });
    assert.ok(await btn.isDisabled());
    await page4.locator('.rmk-link').fill('https://example.com/post/9');
    assert.ok(await btn.isEnabled());
    await btn.click();
    assert.ok(/^Preview only: nothing was sent/.test(await page4.locator('[data-panel="remake"] .rmk-status').innerText()));
    await page4.locator('.rmk-link').fill('');
  });

  await step('app hero: Final test card, Memory block, options and preview mode are still there', async () => {
    assert.strictEqual(await page4.locator('details.rmk-final').count(), 1);
    assert.ok(await page4.locator('.rmk-final-run').isDisabled());
    assert.strictEqual(await page4.locator('.rmk-memory').count(), 1);
    assert.ok(await page4.locator('.rmk-memory').isHidden());
    assert.strictEqual(await page4.locator('.rmk-modes .rmk-chip').count(), 3);
    assert.strictEqual(await page4.locator('[data-aspect]').count(), 3);
    assert.strictEqual(await page4.locator('[data-length]').count(), 3);
  });

  await step('app hero: no new network or key use in the source (hero and bar add no fetch / XHR / storage)', async () => {
    const src = fs.readFileSync(path.resolve(__dirname, '..', 'src', 'remake-ui.js'), 'utf8');
    // the hero and bar helpers: everything from BOLT to the page markup, except the Starters film-style cards, which sit in between
    // and DO show a picture per style on purpose (checked in the Starters step below)
    const exFrom = src.indexOf('/* Explainer film styles'), exTo = src.indexOf('var exHtml');
    assert.ok(exFrom > src.indexOf('var BOLT') && exTo > exFrom && exTo < src.indexOf('container.innerHTML ='), 'source layout changed: update this slice');
    const hero = src.slice(src.indexOf('var BOLT'), exFrom) + src.slice(exTo, src.indexOf('container.innerHTML ='));
    assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon|localStorage|WebSocket/.test(hero), 'hero helpers touch the network or storage');
    assert.ok(!/<img|url\(http|background-image:\s*url/.test(hero + fs.readFileSync(path.resolve(__dirname, '..', 'src', 'remake.css'), 'utf8')), 'hero uses an image file');
  });

  await step('app hero: bar and hero text contrast is at least 4.5:1 in both themes', async () => {
    const worst = await page4.evaluate(() => {
      const parse = (c) => { const m = c.match(/[\d.]+/g).map(Number); return { r: m[0], g: m[1], b: m[2], a: m.length > 3 ? m[3] : 1 }; };
      const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
      const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c.a > 0.95) return c; } return { r: 7, g: 5, b: 14, a: 1 }; };
      const out = [];
      const sels = ['.rmk-brand', '.rmk-bar-nav a', '.rmk-bar-chip', '.rmk-bar-gh', '.rmk-kicker', '.rmk-hero .rmk-h1', '.rmk-sub', '.rmk-plats li', '.rmk-herobar .rmk-link', '.rmk-herobar .rmk-check', '.rmk-herobar .rmk-check:disabled'];
      for (const theme of ['dark', 'light']) {
        document.querySelector('.rmk-app').classList.toggle('rmk-light', theme === 'light');
        for (const s of sels) {
          document.querySelectorAll(s).forEach((el) => {
            if (el.offsetParent === null) return;
            let bg = bgOf(el);
            // translucent chips sit on the dark hero: use the hero colour
            const own = parse(getComputedStyle(el).backgroundColor);
            if (own.a > 0 && own.a < 0.95) bg = { r: 7, g: 5, b: 14, a: 1 };
            const l1 = lum(parse(getComputedStyle(el).color)), l2 = lum(bg);
            out.push({ theme, s, ratio: (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05) });
          });
        }
        // placeholder colour on the link bar (white in light, a dark box in dark)
        const inp = document.querySelector('.rmk-herobar .rmk-link');
        const ph = parse(getComputedStyle(inp, '::placeholder').color);
        const under = lum(bgOf(inp)), over = lum(ph);
        out.push({ theme, s: 'placeholder', ratio: (Math.max(over, under) + 0.05) / (Math.min(over, under) + 0.05) });
      }
      document.querySelector('.rmk-app').classList.remove('rmk-light');
      return out.sort((a, b) => a.ratio - b.ratio)[0];
    });
    assert.ok(worst.ratio >= 4.5, 'lowest contrast ' + worst.ratio.toFixed(2) + ' on ' + worst.s + ' (' + worst.theme + ')');
  });

  await step('app hero: hiding the sidebar removes it completely; the bar button and Ctrl+B bring it back, and the choice is remembered', async () => {
    const side = page4.locator('.rmk-side'), btn = page4.locator('.rmk-collapse'), burger = page4.locator('.rmk-bar .rmk-burger');
    const width = async () => (await side.boundingBox()).width;
    const gone = async () => {
      assert.ok(await side.isHidden(), 'no strip, no icons, nothing left of the pane');
      const col = await page4.locator('.rmk-col').boundingBox();
      assert.strictEqual(Math.round(col.x), 0, 'no empty space on the left'); assert.strictEqual(Math.round(col.width), 1280, 'full width');
      assert.ok(await burger.isVisible(), 'a button stays to bring it back');
    };
    assert.ok(await burger.isHidden());
    assert.ok(await width() >= 248);
    await btn.click();
    await gone();
    assert.strictEqual(await burger.getAttribute('aria-label'), 'Show sidebar');
    assert.strictEqual(await burger.getAttribute('aria-expanded'), 'false');
    assert.strictEqual(await page4.evaluate(() => localStorage.getItem('syok_remake_side_hidden')), '1');
    await burger.click();
    assert.ok(await width() >= 248);
    assert.strictEqual(await page4.evaluate(() => localStorage.getItem('syok_remake_side_hidden')), '');
    await page4.keyboard.press('Control+b'); await gone();
    await page4.keyboard.press('Control+b'); assert.ok(await width() >= 248);
    const kept = await page4.evaluate(() => {
      const a = document.querySelector('.rmk-app'), box = a.parentElement, out = [];
      for (const [prop, value] of [['visibility', 'hidden'], ['display', 'none']]) {
        box.style[prop] = value;
        const ev = new KeyboardEvent('keydown', { key: 'b', ctrlKey: true, bubbles: true, cancelable: true });
        document.dispatchEvent(ev);
        out.push(ev.defaultPrevented || a.classList.contains('rmk-collapsed'));
        box.style[prop] = '';
      }
      return out;
    });
    assert.deepStrictEqual(kept, [false, false], 'a hidden panel leaves Ctrl+B alone');
  });

  await step('app hero: at 390px and 820px the bar and hero fit, no sideways scroll, link bar usable', async () => {
    for (const w of [820, 390, 320]) {
      await page4.setViewportSize({ width: w, height: 844 });
      await page4.waitForTimeout(300);
      const o = await page4.evaluate(() => {
        const r = (sel) => { const b = document.querySelector(sel).getBoundingClientRect(); return { l: b.left, r: b.right }; };
        return { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, app: document.querySelector('.rmk-app').scrollWidth, bar: r('.rmk-bar'), input: r('.rmk-herobar .rmk-link'), btn: r('.rmk-herobar .rmk-check') };
      });
      assert.ok(o.sw <= o.cw && o.app <= o.cw, w + ' overflows ' + JSON.stringify(o));
      for (const k of ['input', 'btn']) assert.ok(o[k].l >= 0 && o[k].r <= o.cw, w + ' ' + k + ' is off screen');
      assert.strictEqual(await page4.locator('.rmk-bar-open').count(), 0, 'Open the app button is gone');
      if (w <= 699) assert.ok(await page4.locator('.rmk-bar .rmk-burger').isVisible());
    }
    await page4.setViewportSize({ width: 1280, height: 800 });
  });

  await step('app hero: no console errors', async () => {
    assert.deepStrictEqual(errors4, []);
  });

  /* ---- workspace without the shared header (a self-hosted copy), and with it (deps.header) ---- */
  const page6 = await ctx.newPage();
  const errors6 = [];
  page6.on('pageerror', (e) => errors6.push('pageerror: ' + e.message));
  await page6.setViewportSize({ width: 1280, height: 800 });
  await page6.goto(url);
  await page6.waitForSelector('.rmk-app');
  const remount = (extra) => page6.evaluate((x) => {
    window.rmkHandle.destroy(); localStorage.removeItem('syok_remake_side_hidden'); history.replaceState(null, '', '#/remake');
    window.__moved = 0; window.__help = 0;
    const deps = { layout: 'workspace', sample: window.SyokRemakeUI.sample };
    if (x.header) Object.assign(deps, { header: true, onPlace: () => { window.__moved++; }, onHelp: () => { window.__help++; } });
    window.rmkHandle = window.SyokRemakeUI.mount(document.getElementById('app'), deps);
  }, extra);

  await step('workspace without the shared header: hiding the pane removes it completely and a slim bar with only the button brings it back', async () => {
    await remount({});
    assert.ok(await page6.locator('.rmk-bar').isHidden());
    await page6.locator('.rmk-collapse').click();
    assert.ok(await page6.locator('.rmk-side').isHidden());
    assert.strictEqual(Math.round((await page6.locator('.rmk-col').boundingBox()).width), 1280);
    assert.ok(await page6.locator('.rmk-bar .rmk-burger').isVisible());
    assert.ok(await page6.locator('.rmk-bar .rmk-brand').isHidden(), 'no logo');
    await page6.locator('.rmk-bar .rmk-burger').click();
    assert.ok(await page6.locator('.rmk-side').isVisible());
    assert.ok(await page6.locator('.rmk-bar').isHidden());
  });

  await step('with deps.header: no bar or button of its own, the tool fills the room under 52px, the pane hides and returns, and the host is told', async () => {
    await remount({ header: true });
    assert.ok(await page6.locator('.rmk-bar').isHidden() && await page6.locator('.rmk-collapse').isHidden());
    const box = await page6.locator('.rmk-app').boundingBox();
    assert.deepStrictEqual([box.y, box.height], [52, 748]);
    assert.strictEqual(await page6.evaluate(() => window.rmkHandle.pane.width()), 208);
    const before = await page6.evaluate(() => window.__moved);
    await page6.evaluate(() => window.rmkHandle.pane.toggle());
    assert.strictEqual(await page6.evaluate(() => window.rmkHandle.pane.open()), false);
    assert.ok(await page6.locator('.rmk-side').isHidden() && await page6.locator('.rmk-bar').isHidden());
    assert.strictEqual(Math.round((await page6.locator('.rmk-col').boundingBox()).x), 0);
    await page6.keyboard.press('Control+b');
    assert.ok(await page6.locator('.rmk-side').isVisible());
    assert.strictEqual(await page6.evaluate(() => window.__moved), before + 2);
  });

  await step('with deps.header: place() follows Back and Forward, search() reaches pages, tasks and actions, Theme and Help tell the host', async () => {
    await remount({ header: true });
    const place = () => page6.evaluate(() => window.rmkHandle.place().map((x) => x.t));
    assert.deepStrictEqual(await place(), ['Home']);
    await page6.locator('.rmk-nav-btn[data-route="starters"]').click();
    await page6.waitForFunction(() => window.rmkHandle.place()[0].t === 'Templates');
    await page6.evaluate(() => { location.hash = '#/task/2'; });
    await page6.waitForFunction(() => window.rmkHandle.place().length === 2);
    assert.deepStrictEqual(await place(), ['All tasks', 'Sneaker unboxing']);
    await page6.evaluate(() => window.rmkHandle.place()[0].run());
    assert.strictEqual(await page6.locator('.rmk-sheet h2').innerText(), 'My orders');
    await page6.goBack();
    await page6.waitForFunction(() => window.rmkHandle.place()[0].t === 'Templates');
    assert.strictEqual(await page6.locator('.rmk-sheet').count(), 0, 'Back leaves no pop-up over another page');
    await page6.goForward();
    await page6.waitForFunction(() => window.rmkHandle.place().length === 2);
    const names = await page6.evaluate(() => window.rmkHandle.search().map((x) => x.t));
    for (const n of ['Home', 'Templates', 'My assets', 'Sneaker unboxing', 'Product spotlight', 'My orders', 'Language']) assert.ok(names.includes(n), 'search has ' + n);
    await page6.evaluate(() => window.rmkHandle.search().filter((x) => x.t === 'My inspiration')[0].run());
    await page6.waitForFunction(() => location.hash === '#/inspiration');
    assert.strictEqual(await page6.evaluate(() => window.rmkHandle.dark()), false);
    const moved = await page6.evaluate(() => window.__moved);
    await page6.locator('.rmk-acct-btn').click(); await page6.locator('.rmk-menu [data-menu="Theme"]').click();
    assert.strictEqual(await page6.evaluate(() => window.rmkHandle.dark()), true);
    assert.ok(await page6.evaluate(() => window.__moved) > moved);
    await page6.locator('.rmk-acct-btn').click(); await page6.locator('.rmk-menu [data-menu="Help"]').click();
    assert.strictEqual(await page6.evaluate(() => window.__help), 1);
    assert.strictEqual(await page6.evaluate(() => window.rmkHandle.busy()), false, 'nothing is being made or typed');
    assert.deepStrictEqual(errors6, []);
  });

  await step('with deps.header on a phone: the pane is a drawer under the bar, and a tap outside closes it', async () => {
    await page6.setViewportSize({ width: 390, height: 844 });
    await remount({ header: true });
    assert.strictEqual(await page6.evaluate(() => window.rmkHandle.pane.open()), false);
    await page6.evaluate(() => window.rmkHandle.pane.toggle());
    await page6.locator('.rmk-side').waitFor({ state: 'visible', timeout: 3000 });
    await page6.waitForTimeout(300);
    const d = await page6.locator('.rmk-side').boundingBox();
    assert.strictEqual(d.y, 52); assert.ok(d.width < 390, 'room is left to tap outside');
    await page6.mouse.click(380, 400);
    await page6.locator('.rmk-side').waitFor({ state: 'hidden', timeout: 3000 });
    assert.strictEqual(await page6.evaluate(() => window.rmkHandle.pane.open()), false);
  });

  /* app mode: the hero bar drives the same api path, the bar links make no calls */
  const page5 = await ctx.newPage();
  await page5.goto(url);
  await page5.waitForSelector('.rmk-app');
  await page5.evaluate(() => {
    window.rmkHandle.destroy();
    window.__calls = [];
    const api = async (path, opts) => {
      window.__calls.push(path);
      if (path === '/v1/effects/keys') return { services: [{ provider: 'apify', connected: false }] };
      return { ok: true };
    };
    window.rmkHandle = window.SyokRemakeUI.mount(document.getElementById('app'), { api, apiRaw: async () => { window.__calls.push('raw'); return {}; } });
  });
  await step('app hero (app mode): bar links make no api calls, and there is no Open the app button; no paid call can start from the hero', async () => {
    await page5.waitForTimeout(300);
    const before = await page5.evaluate(() => window.__calls.slice());
    assert.strictEqual(await page5.locator('.rmk-bar-open').count(), 0);
    assert.strictEqual(await page5.locator('.rmk-bar a', { hasText: 'Open the app' }).count(), 0);
    await page5.locator('.rmk-bar-chip').click();
    await page5.locator('.rmk-brand').evaluate((a) => a.addEventListener('click', (e) => e.preventDefault()));
    await page5.locator('.rmk-bar-nav a').first().evaluate((a) => a.addEventListener('click', (e) => e.preventDefault()));
    await page5.locator('.rmk-brand').click();
    await page5.locator('.rmk-bar-nav a').first().click();
    assert.deepStrictEqual(await page5.evaluate(() => window.__calls), before);
    const paid = await page5.evaluate(() => window.__calls.filter((c) => /final|swap|frames|memory|wan/.test(c)));
    assert.deepStrictEqual(paid, []);
    assert.ok(await page5.locator('.rmk-final-run').isDisabled());
  });

  await step('workspace layout (deps.layout "workspace"): one slim bar, heading, one big prompt card; the app layout is unchanged without it; nothing is called', async () => {
    await page5.evaluate(() => {
      window.rmkHandle.destroy();
      window.__calls = [];
      window.rmkHandle = window.SyokRemakeUI.mount(document.getElementById('app'), { layout: 'workspace' });
    });
    assert.ok(await page5.locator('.rmk-app.rmk-ws').count() === 1);
    assert.ok(await page5.locator('.rmk-bar-nav').isHidden() && await page5.locator('.rmk-bar-right').isHidden(), 'the landing links are not in the workspace bar');
    assert.ok(await page5.locator('.rmk-collage').isHidden(), 'no collage');
    assert.match(await page5.locator('.rmk-h1').first().innerText(), /remake a viral video/i);
    for (const light of [true, false]) {
      const low = await page5.evaluate((l) => {
        const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).map(Number).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
        document.querySelector('.rmk-app').classList.toggle('rmk-light', l);
        const under = lum(getComputedStyle(document.querySelector('.rmk-side')).backgroundColor);
        return Math.min(...Array.from(document.querySelectorAll('.rmk-tasks-h, .rmk-nav-btn:not([aria-current]), .rmk-acct-name')).map((e) => { const over = lum(getComputedStyle(e).color); return (Math.max(over, under) + 0.05) / (Math.min(over, under) + 0.05); }));
      }, light);
      assert.ok(low >= 4.5, 'workspace sidebar text contrast ' + low.toFixed(2) + (light ? ' light' : ' dark'));
    }
    await page5.evaluate(() => document.querySelector('.rmk-app').classList.add('rmk-light'));
    assert.strictEqual(await page5.locator('.rmk-herobar .rmk-check').getAttribute('aria-label'), 'Check the link');
    const card = await page5.locator('.rmk-herobar').boundingBox();
    assert.ok(card.height >= 100 && card.height <= 170, 'prompt card is the size of Claude\u2019s message box: ' + card.height);
    assert.deepStrictEqual(await page5.evaluate(() => window.__calls), []);
    const vw = page5.viewportSize().width;
    if (vw >= 700) {
      assert.ok(await page5.locator('.rmk-side').isVisible(), 'sidebar is open on a wide screen');
      assert.strictEqual(Math.round((await page5.locator('.rmk-side').boundingBox()).width), 208);
    }
    // Home has no style cards: only a link to the Templates screen, which holds them all
    assert.strictEqual(await page5.locator('[data-panel="remake"] .rmk-wscard').count(), 0, 'no cards on Home');
    assert.strictEqual(await page5.locator('[data-panel="remake"] .rmk-wstab').count(), 0, 'no style tabs on Home');
    assert.strictEqual(await page5.locator('[data-panel="remake"] .rmk-wsall').count(), 0, 'no templates link on Home: Templates is in the sidebar');
    await page5.locator('.rmk-nav-btn[data-route="starters"]').click();
    await page5.locator('.rmk-wscard').first().waitFor({ state: 'visible', timeout: 3000 });
    const tabs = await page5.locator('.rmk-wstab').allInnerTexts();
    assert.deepStrictEqual(tabs, ['Community', 'Saved', 'Mine']);
    assert.strictEqual(await page5.locator('.rmk-wstab:disabled').count(), 0, 'Saved and Mine are built now');
    // Saved: empty at first, star a card, it appears under Saved, unstar removes it
    await page5.locator('.rmk-wstab', { hasText: 'Saved' }).click();
    assert.strictEqual(await page5.locator('.rmk-wscard').count(), 0);
    assert.match(await page5.locator('.rmk-wsgrid').innerText(), /Nothing saved yet/);
    await page5.locator('.rmk-wstab', { hasText: 'Community' }).click();
    const savedTitle = await page5.locator('.rmk-wscard h3').nth(2).innerText();
    await page5.locator('.rmk-wscard .rmk-wssave').nth(2).click();
    assert.strictEqual(await page5.locator('.rmk-wscard .rmk-wssave').nth(2).getAttribute('aria-pressed'), 'true');
    await page5.locator('.rmk-wstab', { hasText: 'Saved' }).click();
    assert.deepStrictEqual(await page5.locator('.rmk-wscard h3').allInnerTexts(), [savedTitle]);
    assert.match(await page5.locator('.rmk-wscount').innerText(), /Saved: 1 style/);
    await page5.locator('.rmk-wscard .rmk-wssave').first().click();
    assert.strictEqual(await page5.locator('.rmk-wscard').count(), 0);
    // Mine: empty until a style is used
    await page5.locator('.rmk-wstab', { hasText: 'Mine' }).click();
    assert.match(await page5.locator('.rmk-wsgrid').innerText(), /No styles used yet/);
    await page5.locator('.rmk-wstab', { hasText: 'Community' }).click();
    // search: by style ID, with a visible count, and "/" focuses the box
    /* the base button rule must not override the Use button's own white-on-dark style */
    const useStyle = await page5.evaluate(() => { const c = getComputedStyle(document.querySelector('.rmk-wsuse')); return [c.color, c.fontSize, c.fontWeight]; });
    assert.deepStrictEqual(useStyle, ['rgb(255, 255, 255)', '12px', '700']);
    const anId = await page5.locator('.rmk-wscard .rmk-wsuse').nth(1).getAttribute('data-exuse');
    await page5.locator('.rmk-wssearch').fill(anId);
    assert.ok(await page5.locator('.rmk-wscard').count() >= 1, 'search by ID finds the style');
    assert.match(await page5.locator('.rmk-wscount').innerText(), /match/);
    await page5.locator('.rmk-wssearch').fill('');
    await page5.locator('.rmk-wscount').click();
    await page5.keyboard.press('/');
    assert.ok(await page5.locator('.rmk-wssearch').evaluate((e) => e === document.activeElement), 'slash focuses search');
    const n0 = await page5.locator('.rmk-wscard').count();
    assert.strictEqual(n0, 132, 'every style is listed');
    await page5.locator('.rmk-wssearch').fill('zzzznomatch');
    assert.strictEqual(await page5.locator('.rmk-wscard').count(), 0);
    await page5.locator('.rmk-wssearch').fill('');
    assert.strictEqual(await page5.locator('.rmk-wscard').count(), n0);
    await page5.locator('.rmk-wschip').nth(1).click();
    assert.ok(await page5.locator('.rmk-wscard').count() > 0);
    await page5.locator('.rmk-wscard .rmk-wsuse').first().click();
    await page5.locator('.rmk-exchip').waitFor({ state: 'visible', timeout: 3000 }); // Use goes back to Home and notes the look
    assert.match(await page5.locator('.rmk-exchip-t').innerText(), /Style chosen/);
    await page5.locator('.rmk-nav-btn[data-route="starters"]').click();
    await page5.locator('.rmk-wscard').first().waitFor({ state: 'visible', timeout: 3000 });
    const usedTitle = await page5.locator('.rmk-wscard h3').first().innerText();
    await page5.locator('.rmk-wstab', { hasText: 'Mine' }).click();
    assert.deepStrictEqual(await page5.locator('.rmk-wscard h3').allInnerTexts(), [usedTitle]);
    await page5.locator('.rmk-wstab', { hasText: 'Community' }).click();
    assert.deepStrictEqual(await page5.evaluate(() => window.__calls), [], 'Use calls nothing');
    await page5.evaluate(() => { location.hash = '#/remake'; });
    await page5.evaluate(() => { window.rmkHandle.destroy(); window.rmkHandle = window.SyokRemakeUI.mount(document.getElementById('app'), {}); });
    assert.strictEqual(await page5.locator('.rmk-app.rmk-ws').count(), 0, 'without the option the layout is the app one');
    assert.ok(await page5.locator('.rmk-bar-nav').isVisible());
  });

  await step('workspace Home: toolbar in the link box, My style holds the render panel, trending cards come only from a fresh list with platform addresses', async () => {
    await page5.evaluate(() => {
      window.rmkHandle.destroy(); location.hash = '#/remake'; window.__calls = [];
      const card = (u, th) => ({ url: u, thumb: th, title: '<img src=x onerror=window.__x=1>', author: 'a', views: 1500, likes: 3 });
      const list = { updated: new Date().toISOString(), youtube: [card('https://www.youtube.com/shorts/ok', 'https://i.ytimg.com/vi/ok/hq.jpg'), card('javascript:alert(1)', 'https://i.ytimg.com/a.jpg'), card('https://www.youtube.com/shorts/x', 'https://evil.test/a.jpg')], tiktok: [], instagram: [] };
      window.__list = list;
      window.rmkHandle = window.SyokRemakeUI.mount(document.getElementById('app'), { layout: 'workspace', trendingUrl: '/trend.json', fetch: async () => ({ ok: true, json: async () => window.__list }) });
    });
    const home = page5.locator('[data-panel="remake"]');
    await home.locator('.rmk-tr-card').first().waitFor({ timeout: 3000 });
    assert.strictEqual(await home.locator('.rmk-tr-card').count(), 1, 'only the card with a platform link and picture address');
    assert.strictEqual(await page5.evaluate(() => window.__x), undefined, 'a title is text, not markup');
    assert.strictEqual(await home.locator('.rmk-rn-go').count(), 0, 'the render panel is not on Home');
    await home.locator('.rmk-tr-use').click();
    assert.strictEqual(await home.locator('.rmk-link').inputValue(), 'https://www.youtube.com/shorts/ok');
    assert.ok(await home.locator('.rmk-herobar .rmk-check').isEnabled());
    await home.locator('[data-plat="tiktok"]').click();
    assert.match(await home.locator('.rmk-tr-note').innerText(), /No TikTok picks yet/);
    assert.ok(await home.locator('.rmk-tr-legal').isHidden());
    assert.match(await home.locator('.rmk-tb-sum').innerText(), /Auto count \/ 9:16 \/ /);
    await home.locator('[data-tb="source"]').click();
    assert.ok(await home.locator('.rmk-tb-menu').isVisible());
    await page5.keyboard.press('Escape');
    assert.ok(await home.locator('.rmk-tb-menu').isHidden());
    await home.locator('[data-tb="character"]').click();
    assert.ok(await home.locator('.rmk-ws-opts').evaluate((e) => e.open), 'Character opens the options');
    await page5.evaluate(() => { location.hash = '#/style'; });
    await page5.locator('[data-panel="style"] .rmk-rn-go').waitFor({ state: 'visible', timeout: 3000 });
    assert.deepStrictEqual(await page5.evaluate(() => window.__calls), []);
    // a list older than 30 days is not shown
    await page5.evaluate(() => { window.rmkHandle.destroy(); location.hash = '#/remake'; window.__list.updated = new Date(Date.now() - 31 * 864e5).toISOString(); window.rmkHandle = window.SyokRemakeUI.mount(document.getElementById('app'), { layout: 'workspace', trendingUrl: '/trend.json', fetch: async () => ({ ok: true, json: async () => window.__list }) }); });
    await page5.locator('[data-panel="remake"] .rmk-tr-note', { hasText: 'No YouTube list yet' }).waitFor({ timeout: 3000 });
    assert.strictEqual(await page5.locator('.rmk-tr-card').count(), 0);
  });

  await step('workspace Home: pasted picks show in the platform player, built from the video id only', async () => {
    await page5.route(/^https:\/\/www\.(tiktok|instagram)\.com\//, (r) => r.abort());
    await page5.evaluate(() => {
      window.rmkHandle.destroy(); location.hash = '#/remake'; window.__calls = [];
      const txt = ['# a comment https://www.tiktok.com/@c/video/999999999', 'https://www.tiktok.com/@some.one/video/7398101551744552225?is_from=1', 'https://www.tiktok.com/@some.one/video/7398101551744552225', 'https://vm.tiktok.com/abcdef/', 'https://evil.test/@a/video/1234567', 'javascript:alert(1)//instagram.com/reel/abcdefg', 'https://www.instagram.com/reel/DOEMHa6iPoz/?igsh=x', 'https://www.instagram.com/reel/abc"onload=x/'].join('\r\n');
      window.rmkHandle = window.SyokRemakeUI.mount(document.getElementById('app'), { layout: 'workspace', trendingUrl: '/t.json', picksUrl: '/picks.txt', fetch: async (u) => ({ ok: true, json: async () => ({}), text: async () => txt }) });
    });
    const home = page5.locator('[data-panel="remake"]');
    assert.strictEqual(await home.locator('iframe').count(), 0, 'no outside player until a platform is chosen');
    await home.locator('[data-plat="tiktok"]').click();
    await home.locator('.rmk-tr-embed').first().waitFor({ state: 'attached', timeout: 3000 });
    assert.deepStrictEqual(await home.locator('.rmk-tr-embed').evaluateAll((a) => a.map((f) => f.getAttribute('src'))), ['https://www.tiktok.com/player/v1/7398101551744552225']);
    assert.strictEqual(await home.locator('.rmk-tr-embed').first().getAttribute('scrolling'), null);
    /* same card size as the YouTube list: two per row, picture 4:5 plus the title and channel lines; the whole TikTok player is inside */
    const before = page5.viewportSize();
    for (const width of [1440, 390]) {
      await page5.setViewportSize({ width, height: 900 });
      await page5.waitForTimeout(150);
      const m = await home.locator('.rmk-tr-picks').evaluate((g) => {
        const fr = g.querySelector('.rmk-tr-frame').getBoundingClientRect(), f = g.querySelector('iframe').getBoundingClientRect();
        const probe = document.createElement('article'); probe.className = 'rmk-tr-card';
        probe.innerHTML = '<a class="rmk-tr-pic"></a><h3>A title long enough to wrap onto a second line in a narrow card, as most do</h3><p class="rmk-tr-by"><img alt=""><span>Channel</span></p><button type="button" class="rmk-btn rmk-sm rmk-tr-use">Remake this</button>';
        g.appendChild(probe);
        const y = probe.getBoundingClientRect(), c = g.querySelector('.rmk-tr-card').getBoundingClientRect(); probe.remove();
        return { columns: getComputedStyle(g).gridTemplateColumns.split(' ').length, yw: y.width, cw: c.width, yh: y.height, ch: c.height, inside: f.left >= fr.left - 1 && f.right <= fr.right + 1 && f.top >= fr.top - 1 && f.bottom <= fr.bottom + 1 };
      });
      assert.strictEqual(m.columns, 2);
      assert.ok(Math.abs(m.yw - m.cw) <= 1 && Math.abs(m.yh - m.ch) <= 6, 'card size ' + JSON.stringify(m));
      assert.ok(m.inside, 'player fits ' + JSON.stringify(m));
    }
    await page5.setViewportSize(before);
    await home.locator('.rmk-tr-use').click();
    assert.strictEqual(await home.locator('.rmk-link').inputValue(), 'https://www.tiktok.com/@some.one/video/7398101551744552225');
    await home.locator('[data-plat="instagram"]').click();
    assert.deepStrictEqual(await home.locator('.rmk-tr-embed').evaluateAll((a) => a.map((f) => f.getAttribute('src'))), ['https://www.instagram.com/reel/DOEMHa6iPoz/embed/']);
    assert.strictEqual(await home.locator('.rmk-tr-embed').first().getAttribute('scrolling'), 'no');
    await home.locator('[data-plat="youtube"]').click();
    assert.strictEqual(await home.locator('iframe').count(), 0);
    assert.deepStrictEqual(await page5.evaluate(() => window.__calls), []);
    await page5.unroute(/^https:\/\/www\.(tiktok|instagram)\.com\//);
  });

  await step('explainer film styles in Starters: 132 cards, category filter, Preview links are the public demo pages, Use this look only notes it (no call, no charge)', async () => {
    await page5.evaluate(() => { window.rmkHandle.destroy(); window.__calls = []; window.rmkHandle = window.SyokRemakeUI.mount(document.getElementById('app'), { api: async (p) => { window.__calls.push(p); return {}; }, apiRaw: async () => { window.__calls.push('raw'); return {}; } }); });
    await page5.locator('[data-nav="starters"], .rmk-nav [data-go="starters"], .rmk-nav button:has-text("Templates")').first().click();
    assert.strictEqual(await page5.locator('.rmk-wscard').count(), 132);
    const cats = await page5.locator('.rmk-wschip').count();
    assert.strictEqual(cats, 9);
    await page5.locator('.rmk-wschip').nth(1).click();
    const n1 = await page5.locator('.rmk-wscard').count();
    assert.ok(n1 > 0 && n1 < 132, 'filtered to ' + n1);
    const hrefs = await page5.locator('.rmk-wscard a').evaluateAll((as) => as.map((a) => [a.href, a.rel, a.target]));
    for (const [h, rel, t] of hrefs) { assert.match(h, /^https:\/\/syok-labs\.github\.io\/explainer-video\/demos\/[a-z0-9-]+\/$/); assert.match(rel, /noopener/); assert.strictEqual(t, '_blank'); }
    // mounting reads the saved remakes once (a free list of the user's own storage); from here on Use must call nothing
    assert.deepStrictEqual(await page5.evaluate(() => window.__calls), ['raw'], 'mount makes exactly one call: the list of saved remakes');
    await page5.evaluate(() => { window.__calls = []; });
    await page5.locator('.rmk-wscard [data-exuse]').first().click();
    await page5.locator('.rmk-exchip').waitFor({ state: 'visible', timeout: 3000 });
    assert.match(await page5.locator('.rmk-exchip-t').innerText(), /Style chosen: .*Nothing is generated or charged/);
    assert.deepStrictEqual(await page5.evaluate(() => window.__calls), []);
    await page5.locator('.rmk-exclear').click();
    assert.ok(await page5.locator('.rmk-exchip').isHidden());
  });

  await step('signed in: no sample data anywhere; a checked link becomes a real saved remake with a real picture, survives a reload, opens, and can be deleted', async () => {
    await page5.evaluate(() => {
      window.rmkHandle.destroy(); location.hash = '#/remake';
      const files = []; let n = 0; window.__store = files;
      const res = (ok, body) => ({ ok, status: ok ? 200 : 404, json: async () => body });
      const apiRaw = async (path, opts) => {
        const u = new URL('https://x' + path), m = (opts && opts.method) || 'GET';
        if (u.pathname === '/v1/store/files' && m === 'GET') return res(true, { files: files.map((f) => ({ id: f.id, name: f.name, folder: f.folder, url: f.url, kind: 'file', createdAt: f.at })) });
        if (u.pathname === '/v1/store/files' && m === 'PUT') { const f = { id: 'f' + (++n), name: u.searchParams.get('name'), folder: u.searchParams.get('folder'), body: opts.body, at: Date.now() + n }; f.url = 'https://media.example/m/' + f.id + '.json'; files.push(f); return res(true, { file: { id: f.id } }); }
        const d = /^\/v1\/store\/files\/(.+)$/.exec(u.pathname);
        if (d && m === 'DELETE') { const i = files.findIndex((f) => f.id === d[1]); if (i >= 0) files.splice(i, 1); return res(true, {}); }
        return res(false, {});
      };
      const api = async (path) => {
        if (path === '/v1/effects/keys') return { services: [] };
        if (path === '/v1/effects/remake/read') return { ok: true, platform: 'youtube', title: 'Me at the zoo', author: 'jawed' };
        if (path === '/v1/effects/remake/frames') return { ok: true, durationSeconds: 12, frames: [{ atSeconds: 1, jpegBase64: 'QUJD' }, { atSeconds: 5, jpegBase64: 'REVG' }, { atSeconds: 9, jpegBase64: 'R0hJ' }] };
        return { ok: true };
      };
      const fetchFn = async (url) => { const f = files.find((x) => x.url === url); return { ok: !!f, text: async () => (f ? f.body : '') }; };
      window.__deps = { api, apiRaw, fetch: fetchFn, layout: 'workspace' };
      window.rmkHandle = window.SyokRemakeUI.mount(document.getElementById('app'), window.__deps);
    });
    await page5.waitForTimeout(200);
    /* each control once: the toolbar covers the second copies under the link box */
    for (const sel of ['.rmk-fileline', '.rmk-ownlist', '.rmk-character', '.rmk-modes', '.rmk-keybooknote']) assert.ok(await page5.locator('[data-panel="remake"] ' + sel).isHidden(), sel + ' is not shown twice');
    assert.strictEqual(await page5.locator('.rmk-ws-opts > summary').innerText(), 'Character, size and length');
    await page5.locator('.rmk-ws-opts > summary').click();
    await page5.locator('.rmk-ws-aspect').selectOption('16:9'); await page5.locator('.rmk-ws-length').selectOption('15s');
    assert.match(await page5.locator('.rmk-tb-sum').innerText(), /^15s \/ 16:9 /);
    assert.ok(await page5.locator('[data-aspect="1:1"]').isHidden(), 'the aspect buttons are replaced by the dropdown');
    await page5.locator('.rmk-ws-aspect').selectOption('9:16'); await page5.locator('.rmk-ws-length').selectOption('auto');
    await page5.locator('.rmk-ws-opts > summary').click();
    await page5.locator('[data-tb="source"]').click();
    const items = await page5.locator('.rmk-tb-menu [role="menuitem"]').allInnerTexts();
    assert.deepStrictEqual(items.map((x) => x.replace(/ \(.*\)$/, '')), ['Paste a post link', 'Use my own video file', 'Pick from My inspiration', 'Use my own shot list']);
    assert.match(items[1], /saved to your Syok storage/);
    await page5.locator('.rmk-tb-menu [data-src="shots"]').click();
    await page5.locator('[data-panel="shots"]').waitFor({ state: 'visible', timeout: 3000 });
    await page5.evaluate(() => { location.hash = '#/remake'; });
    await page5.locator('.rmk-link').waitFor({ state: 'visible', timeout: 3000 });
    for (const fake of ['Coffee shop morning reel', 'Sneaker unboxing', 'Saved link one', 'Spring launch reel', 'clip-01.mp4', 'Studio team']) {
      assert.ok(!(await page5.locator('.rmk-app').innerHTML()).includes(fake), 'sample text still present: ' + fake);
    }
    assert.strictEqual(await page5.locator('.rmk-task-link').count(), 0);
    assert.strictEqual(await page5.locator('.rmk-card').count(), 0, 'no made-up starter cards when signed in');
    await page5.locator('.rmk-link').fill('https://www.youtube.com/watch?v=jNQXAC9IVRw');
    await page5.locator('button.rmk-check').click();
    await page5.locator('.rmk-task-link').first().waitFor({ state: 'attached', timeout: 4000 });
    assert.deepStrictEqual(await page5.locator('.rmk-task-link .rmk-task-name').evaluateAll((e) => e.map((x) => x.textContent)), ['Me at the zoo']);
    await page5.waitForFunction(() => window.__store.length === 1);
    assert.strictEqual(await page5.evaluate(() => window.__store[0].folder), 'Syok Remake orders');
    assert.strictEqual(await page5.locator('.rmk-inspo-list img').first().getAttribute('src'), 'https://i.ytimg.com/vi/jNQXAC9IVRw/mqdefault.jpg');
    await page5.locator('.rmk-getframes').click();
    await page5.waitForFunction(() => window.__store.length === 1 && /"scenes":\[\{/.test(window.__store[0].body));
    // reload: a fresh mount reads it back from storage
    await page5.evaluate(() => { window.rmkHandle.destroy(); window.rmkHandle = window.SyokRemakeUI.mount(document.getElementById('app'), window.__deps); });
    await page5.locator('.rmk-task-link').first().waitFor({ state: 'attached', timeout: 4000 });
    const href = await page5.locator('.rmk-task-link').first().getAttribute('href');
    await page5.evaluate((h) => { location.hash = h; }, href);
    await page5.locator('.rmk-order-info').waitFor({ state: 'visible', timeout: 3000 });
    assert.strictEqual(await page5.locator('.rmk-task-status').innerText(), 'Scene plan ready');
    const sc = await page5.locator('.rmk-timeline .rmk-scene').count();
    assert.ok(sc >= 2, 'scenes: ' + sc);
    assert.strictEqual(await page5.locator('.rmk-order-frame').count(), sc, 'every scene shows a real frame');
    assert.strictEqual(await page5.locator('[data-panel="task"] .rmk-ph').count(), 0, 'no placeholder boxes on a real remake');
    assert.ok(await page5.locator('.rmk-approve').isHidden());
    await page5.locator('.rmk-order-del').click();
    assert.strictEqual(await page5.evaluate(() => window.__store.length), 1, 'one press does not delete');
    await page5.locator('.rmk-order-del').click();
    await page5.waitForFunction(() => window.__store.length === 0);
    await page5.waitForFunction(() => document.querySelectorAll('.rmk-task-link').length === 0);
  });

  await step('workspace layout: the Apify token form opens outside the closed Options fold, where it can be seen', async () => {
    await page5.evaluate(() => { window.rmkHandle.destroy(); location.hash = '#/remake'; window.rmkHandle = window.SyokRemakeUI.mount(document.getElementById('app'), window.__deps); });
    await page5.getByRole('button', { name: 'Account menu' }).click();
    await page5.locator('.rmk-menu [role="menuitem"]', { hasText: 'Connections & API keys' }).click();
    await page5.locator('[data-sheet-apify]').click();
    await page5.locator('.rmk-keyform').waitFor({ state: 'visible', timeout: 3000 }).catch(() => assert.fail('the token form is hidden'));
    assert.strictEqual(await page5.locator('details.rmk-ws-opts .rmk-keyform').count(), 0);
  });

  await step('signed out: the account menu Sign in uses the page\u2019s in-place sign-in when one is given, and does not leave the page', async () => {
    await page5.evaluate(() => { window.rmkHandle.destroy(); location.hash = '#/remake'; window.__si = 0; window.rmkHandle = window.SyokRemakeUI.mount(document.getElementById('app'), { signIn: () => { window.__si++; return true; } }); });
    const before = page5.url();
    await page5.getByRole('button', { name: 'Account menu' }).click();
    await page5.locator('.rmk-menu [role="menuitem"]', { hasText: 'Sign in' }).click();
    assert.strictEqual(await page5.evaluate(() => window.__si), 1);
    assert.strictEqual(page5.url(), before);
  });

  await step('signed in: Log out hands over to the page\u2019s full sign-out when one is given, and clears nothing by itself', async () => {
    await page5.evaluate(() => { window.rmkHandle.destroy(); location.hash = '#/remake'; window.__so = 0; localStorage.setItem('syok_access_token', 'keep-me');
      window.rmkHandle = window.SyokRemakeUI.mount(document.getElementById('app'), { api: async () => ({}), apiRaw: async () => ({ ok: true, json: async () => ({ files: [] }) }), signOut: () => { window.__so++; } }); });
    const before = page5.url();
    await page5.getByRole('button', { name: 'Account menu' }).click();
    await page5.locator('.rmk-menu [role="menuitem"]', { hasText: 'Log out' }).click();
    assert.strictEqual(await page5.evaluate(() => window.__so), 1);
    assert.strictEqual(await page5.evaluate(() => localStorage.getItem('syok_access_token')), 'keep-me', 'the page\u2019s sign-out owns the clearing');
    assert.strictEqual(page5.url(), before);
    await page5.evaluate(() => localStorage.removeItem('syok_access_token'));
  });

  await step('Starters, signed in: every film style card has its real picture (no empty cards), and a card whose picture cannot load keeps its colour strip', async () => {
    await page5.evaluate(() => { window.rmkHandle.destroy(); location.hash = '#/starters';
      window.rmkHandle = window.SyokRemakeUI.mount(document.getElementById('app'), { api: async () => ({}), apiRaw: async () => ({ ok: true, json: async () => ({ files: [] }) }) }); });
    await page5.locator('.rmk-wscard').first().waitFor({ state: 'visible', timeout: 4000 });
    const info = await page5.evaluate(() => { const cards = [...document.querySelectorAll('.rmk-wscard')]; return { n: cards.length, imgs: cards.map((c) => { const i = c.querySelector('img.rmk-eximg'); return i ? i.getAttribute('src') : ''; }), ids: cards.map((c) => c.querySelector('[data-exuse]').getAttribute('data-exuse')), pal: cards.every((c) => c.querySelector('.rmk-expal i')), palShown: cards.filter((c) => { const p = c.querySelector('.rmk-expal'); return p && getComputedStyle(p).display !== 'none'; }).length, h1: document.querySelector('[data-panel="starters"] h1').textContent }; });
    assert.strictEqual(info.h1, 'Templates');
    assert.strictEqual(info.palShown, 0, 'no colour strip is shown under the pictures');
    assert.ok(info.n >= 100, 'style cards: ' + info.n);
    info.ids.forEach((id, i) => assert.strictEqual(info.imgs[i], 'https://syok-labs.github.io/explainer-video/cards/' + id + '.webp'));
    assert.ok(info.pal, 'the colour strip is kept only as the hidden fallback');
    const left = await page5.evaluate(() => { const i = document.querySelector('.rmk-wscard img.rmk-eximg'); i.dispatchEvent(new Event('error')); const c = document.querySelector('.rmk-wscard'); return { img: !!c.querySelector('img.rmk-eximg'), pal: getComputedStyle(c.querySelector('.rmk-expal')).display !== 'none' }; });
    assert.deepStrictEqual(left, { img: false, pal: true }, 'a picture that cannot load is replaced by the colour strip, so the card is not blank');
  });

  await browser.close();
  console.log(passed + ' passed' + (process.exitCode ? ', some FAILED' : ''));
})().catch((e) => { console.error(e); process.exit(1); });
