'use strict';
// Browser test on phone sizes (Android and iPhone rules are the same here): boxes that do not make an iPhone zoom, the dark theme's menus,
// Account reachable when the phone is held sideways, nothing wider than a very small screen. Run: node test/phone.test.cjs
const path = require('path'), fs = require('fs'), os = require('os'), assert = require('assert'), { execFileSync } = require('child_process');
function pw() {
  for (const dir of ['', ...(process.env.NODE_PATH || '').split(path.delimiter)]) { try { return require(dir ? path.join(dir, 'playwright-core') : 'playwright-core'); } catch (e) { /* next */ } }
  throw new Error('playwright-core is not installed');
}
function chrome() {
  if (process.env.CHROME_PATH && fs.existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  const cache = path.join(os.homedir(), '.cache', 'ms-playwright');
  for (const d of fs.existsSync(cache) ? fs.readdirSync(cache).filter((n) => n.startsWith('chromium')) : []) for (const rel of ['chrome-linux/chrome', 'chrome-linux64/chrome', 'chrome-headless-shell-linux64/chrome-headless-shell']) { const p = path.join(cache, d, rel); if (fs.existsSync(p)) return p; }
  for (const bin of ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable']) { try { return execFileSync('which', [bin], { encoding: 'utf8' }).trim(); } catch (e) { /* next */ } }
  return undefined;
}
(async () => {
  const browser = await pw().chromium.launch({ headless: true, executablePath: chrome(), args: ['--no-sandbox'] });
  let passed = 0;
  const step = async (name, fn) => { try { await fn(); passed++; console.log('ok   - ' + name); } catch (e) { console.log('FAIL - ' + name + '\n       ' + e.message); process.exitCode = 1; } };
  const open = async (width, height) => {
    const ctx = await browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true }), page = await ctx.newPage();
    await page.goto('file://' + path.resolve(__dirname, '..', 'index.html')); await page.waitForSelector('.rmk-app');
    await page.evaluate(() => { window.rmkHandle.destroy(); location.hash = '#/remake';
      window.rmkHandle = window.SyokRemakeUI.mount(document.getElementById('app'), { layout: 'workspace', header: true, api: async () => ({}), apiRaw: async () => ({ ok: true, json: async () => ({ files: [] }) }) }); });
    await page.locator('.rmk-panel:not([hidden])').first().waitFor(); return page;
  };
  const PANELS = ['remake', 'shots', 'starters', 'inspiration', 'style'];
  const go = async (page, k) => { await page.evaluate((h) => { location.hash = '#/' + h; }, k); await page.waitForTimeout(150); };

  const small = await open(320, 568);
  await step('every box and menu has words of 16px or more, so an iPhone does not zoom in', async () => {
    for (const k of PANELS) {
      await go(small, k);
      const r = await small.evaluate(() => { const a = [...document.querySelectorAll('.rmk-app input, .rmk-app textarea, .rmk-app select')].filter((e) => e.getClientRects().length && !/checkbox|radio|file|range/.test(e.type)); return { n: a.length, bad: a.filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => e.className) }; });
      assert.ok(r.n, k + ' has boxes'); assert.deepStrictEqual(r.bad, [], k);
    }
  });
  await step('nothing is wider than a very small phone', async () => {
    for (const k of PANELS) {
      await go(small, k);
      const bad = await small.evaluate(() => { const m = document.querySelector('.rmk-main'); return m.scrollWidth > m.clientWidth + 1 ? [m.scrollWidth, m.clientWidth] : [...document.querySelectorAll('.rmk-panel:not([hidden]) select, .rmk-panel:not([hidden]) textarea, .rmk-render > *')].filter((e) => e.getClientRects().length && e.getBoundingClientRect().right > innerWidth - 10).map((e) => e.className); });
      assert.deepStrictEqual(bad, [], k);
    }
  });
  await step('menus follow the theme: dark in dark, light in light', async () => {
    await go(small, 'remake');
    const scheme = () => small.evaluate(() => [document.querySelector('.rmk-app').classList.contains('rmk-light'), getComputedStyle(document.querySelector('.rmk-ws-aspect')).colorScheme]);
    const a = await scheme(); await small.evaluate(() => { document.querySelector('[data-menu="Theme"]').click(); }); const b = await scheme();
    for (const [light, s] of [a, b]) assert.strictEqual(s, light ? 'light' : 'dark'); assert.notStrictEqual(a[0], b[0]);
  });
  const side = await open(750, 342);
  await step('held sideways, Account can be reached and Log out can be seen', async () => {
    const reach = await side.evaluate(() => { const p = document.querySelector('.rmk-side'), a = document.querySelector('.rmk-acct-btn').getBoundingClientRect(); return a.bottom <= innerHeight || /auto|scroll/.test(getComputedStyle(p).overflowY); });
    assert.ok(reach, 'the button is below the screen and the pane cannot be scrolled by hand');
    const b = side.locator('.rmk-acct-btn'); await b.scrollIntoViewIfNeeded(); await b.tap({ timeout: 4000 });
    const out = side.locator('[data-menu="Log out"]'); await out.scrollIntoViewIfNeeded(); const r = await out.boundingBox(); assert.ok(r && r.y >= 0 && r.y + r.height <= 342, JSON.stringify(r));
    const top = side.locator('[data-menu="My orders"]'); await top.scrollIntoViewIfNeeded(); const t = await top.boundingBox(); assert.ok(t && t.y >= 0, JSON.stringify(t));
  });
  await browser.close(); console.log(passed + ' passed' + (process.exitCode ? ', some FAILED' : ''));
})().catch((e) => { console.error(e); process.exit(1); });
