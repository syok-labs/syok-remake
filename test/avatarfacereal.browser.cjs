'use strict';
/* Comparing two faces with the REAL models in a real browser: the pinned files arrive, an uploaded clip is looked through, the same invented
   woman in another clip is accepted and five other invented people are refused. Needs the internet. All faces are made up (assets/presenters).
   Run: CLIP=a.webm OTHER=b.webm node test/avatarfacereal.browser.cjs [chromium|webkit] */
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert'), pw = require('playwright-core');
const root = path.join(__dirname, '..'), file = (p) => fs.readFileSync(path.join(root, p));
(async () => {
  const names = ['home-kitchen', 'newsreader-navy', 'office', 'shop-owner', 'coffee-shop'].filter((n) => fs.existsSync(path.join(root, 'assets/presenters', n + '.jpg')));
  const files = { '/': ['text/html', '<!doctype html><body><script src="/avatarcheck.js"></script><script src="/avatar.js"></script><script src="/avatarface.js"></script>'], '/clip': ['video/webm', fs.readFileSync(process.env.CLIP)], '/other': ['video/webm', fs.readFileSync(process.env.OTHER)], '/assets/remake-face/sface-int8.onnx': ['application/octet-stream', file('assets/face/sface-int8.onnx')] };
  for (const n of ['avatarcheck', 'avatar', 'avatarface']) files['/' + n + '.js'] = ['text/javascript', file('src/' + n + '.js')];
  for (const n of names) files['/' + n + '.jpg'] = ['image/jpeg', file('assets/presenters/' + n + '.jpg')];
  const server = http.createServer((q, r) => { const f = files[q.url]; r.writeHead(f ? 200 : 404, { 'Content-Type': f ? f[0] : 'text/plain' }); r.end(f ? f[1] : ''); });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const o = {}; if (process.env.PW_EXE) o.executablePath = process.env.PW_EXE; if (process.env.HTTPS_PROXY && process.env.PW_EXE) o.proxy = { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1' };
  const browser = await pw[process.argv[2] || 'chromium'].launch(o);
  try {
    const page = await (await browser.newContext({ ignoreHTTPSErrors: !!process.env.PW_EXE })).newPage(), asked = [];
    page.on('request', (r) => asked.push(r.method() + ' ' + r.url())); page.on('pageerror', (e) => console.log('page error', e.message));
    await page.goto('http://127.0.0.1:' + server.address().port + '/');
    const out = await page.evaluate(async (names) => {
      const A = SyokRemakeAvatar, F = SyokRemakeAvatarFace, t0 = performance.now(), lm = await A.loadTracker(), print = await F.loadPrinter(document), ready = performance.now() - t0;
      const detect = (v) => { lm.detect(v, performance.now()); return lm.detect(v, performance.now()); };
      async function look(u) { const p = await A.openVideo(document, await (await fetch(u)).blob()); try { return await F.readVideo({ video: p.video, seek: p.seek, detect, print }); } finally { p.close(); } }
      const t1 = performance.now(), mine = await look('/clip'), took = performance.now() - t1, other = await look('/other'), r = { ready, took, looks: mine.prints.length, seconds: mine.seconds, same: F.verdict(mine.prints, other.prints.slice(0, 6), other.prints.slice(6, 8)), others: {} };
      for (const n of names) { const i = new Image(); i.src = '/' + n + '.jpg'; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; c.getContext('2d').drawImage(i, 0, 0); let f; for (let k = 0; k < 4; k++) f = detect(c); const p = await print(c, f[0], c.width, c.height); r.others[n] = F.verdict(mine.prints, [p, p, p, p, p, p], [p, p]); }
      return r;
    }, names);
    console.log(JSON.stringify(out, null, 1));
    assert.strictEqual(out.same.ok, true); assert.strictEqual(Object.keys(out.others).length, names.length); for (const n of names) assert.strictEqual(out.others[n].ok, false, n);
    assert.deepStrictEqual(asked.filter((u) => !/^GET (http:\/\/127|blob:|data:|https:\/\/(cdn\.jsdelivr\.net\/npm\/(@mediapipe\/tasks-vision@1\.5\.0|onnxruntime-web@1\.31\.1)|storage\.googleapis\.com\/mediapipe-models)\/)/.test(u)), [], 'nothing else is asked for and nothing is sent');
    console.log('ok');
  } finally { await browser.close(); server.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
