'use strict';
/* My avatar with the REAL face finder in a real browser: the pinned files arrive, their fingerprints fit, and the check sees one
   front-facing face in a picture of an invented man, two faces, and none. Needs the internet. Run: node test/avatarreal.browser.cjs [chromium|webkit] */
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), assert = require('assert');
const pw = require('playwright-core');
const FACE = 'https://raw.githubusercontent.com/hosehmanagement/syok-swap/dd2bd197ac6c0a090c5b891a14945d6e9dae26b3/fixtures/h3/fictional_man.jpg'; // AI-made, a person who does not exist
const FACE_SHA = '0f84ad8239b9739610dfc7fd53fe3f21fd792112580f41948bf882d1748ade4c';
const src = (f) => fs.readFileSync(path.join(__dirname, '..', 'src', f));
(async () => {
  const jpg = Buffer.from(await (await fetch(FACE)).arrayBuffer());
  assert.strictEqual(crypto.createHash('sha256').update(jpg).digest('hex'), FACE_SHA);
  const files = { '/': ['text/html', '<!doctype html><body><script src="/avatarcheck.js"></script><script src="/avatar.js"></script>'], '/avatarcheck.js': ['text/javascript', src('avatarcheck.js')], '/avatar.js': ['text/javascript', src('avatar.js')], '/face.jpg': ['image/jpeg', jpg] };
  const server = http.createServer((q, r) => { const f = files[q.url]; r.writeHead(f ? 200 : 404, { 'Content-Type': f ? f[0] : 'text/plain' }); r.end(f ? f[1] : ''); });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  const name = process.argv[2] || 'chromium', o = {}; if (process.env.PW_EXE) o.executablePath = process.env.PW_EXE;
  if (process.env.HTTPS_PROXY && process.env.PW_EXE) o.proxy = { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1' };
  const browser = await pw[name].launch(o);
  try {
    const page = await (await browser.newContext({ ignoreHTTPSErrors: !!process.env.PW_EXE })).newPage(), asked = [];
    page.on('request', (r) => asked.push(r.url()));
    await page.goto('http://127.0.0.1:' + server.address().port + '/');
    const out = await page.evaluate(async () => {
      const A = window.SyokRemakeAvatar, C = window.SyokRemakeAvatarCheck, img = new Image(); img.src = '/face.jpg'; await img.decode();
      const lm = await A.loadTracker(); let t = 0;
      function look(n) { // n faces drawn on a 1280x720 frame, upright, like a camera would show them
        const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const g = c.getContext('2d'); g.fillStyle = '#777'; g.fillRect(0, 0, 1280, 720);
        const h = n > 1 ? 560 : 720, w = h * img.width / img.height; for (let i = 0; i < n; i++) g.drawImage(img, n > 1 ? 40 + i * 640 : 640 - w / 2, 0, w, h);
        let f; for (let k = 0; k < 8; k++) f = lm.detect(c, t += 60);
        return { n: f.length, points: f[0] ? f[0].length : 0, problem: C.problem(f, 1280, 720), yaw: f[0] ? C.yaw(f[0], 1280) : 0, pitch: f[0] ? C.pitch(f[0]) : 0 };
      }
      return { one: look(1), none: look(0), two: look(2) };
    });
    console.log(name, JSON.stringify(out));
    assert.strictEqual(out.one.n, 1); assert.strictEqual(out.one.points, 478);
    assert.ok(out.one.yaw > 0.36 && out.one.yaw < 0.64, 'looking ahead'); assert.notStrictEqual(out.one.problem, 'mouth');
    assert.strictEqual(out.none.n, 0); assert.strictEqual(out.none.problem, 'none');
    assert.strictEqual(out.two.n, 2); assert.strictEqual(out.two.problem, 'many');
    assert.deepStrictEqual(asked.filter((u) => !/^(http:\/\/127|blob:|data:)/.test(u) && !/^https:\/\/(cdn\.jsdelivr\.net\/npm\/@mediapipe\/tasks-vision@1\.5\.0|storage\.googleapis\.com\/mediapipe-models)\//.test(u)), [], 'nothing else is asked for, and no usage report leaves');
    console.log('ok');
  } finally { await browser.close(); server.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
