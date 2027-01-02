'use strict';
/* The borrowed phone's own page, with its real security rules (CSP), the real face models and the router's real code, in a real browser.
   Only the camera is a clip, and the head moves are made by moving two cheek points. Needs the internet and the router's code:
   Run: ROUTER=remakeface.cjs CLIP=mine.webm LIVE=same-person.webm OTHER=face.jpg SHOT=folder node test/otherphone.browser.cjs */
const fs = require('fs'), path = require('path'), assert = require('assert'), pw = require('playwright-core');
const R = require(process.env.ROUTER), root = path.join(__dirname, '..'), file = (p) => fs.readFileSync(path.join(root, p));
const TURN = `(function(){Math.random=function(){return 0.1};var A=SyokRemakeAvatar,C=SyokRemakeAvatarCheck,real=A.loadTracker;A.loadTracker=function(){return real().then(function(t){return{detect:function(v,n){return t.detect(v,n).map(function(f){
  var p=document.querySelector('.rmk-av-prompt').textContent,d=/left/.test(p)?1:/right/.test(p)?-1:0;if(!d&&!/up$/.test(p))return f;f=f.map(function(x){return{x:x.x,y:x.y,z:x.z}});
  var a=f[C.P.cheekA],b=f[C.P.cheekB],w=b.x-a.x;if(d>0)b.x-=w*0.4;else if(d<0)a.x+=w*0.4;return f;});}};});};})();\n`;
(async () => {
  const m = new Map(), kv = { get: async (k) => m.get(k) || null, put: async (k, v) => { m.set(k, v); }, delete: async (k) => m.delete(k) }, HOST = 'syok-ai-x.me.workers.dev', sent = [];
  const o = { args: ['--autoplay-policy=no-user-gesture-required'] }; if (process.env.PW_EXE) o.executablePath = process.env.PW_EXE; if (process.env.HTTPS_PROXY) o.proxy = { server: process.env.HTTPS_PROXY };
  const browser = await pw.chromium.launch(o);
  try {
    async function open(url, live) {
      const ctx = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 390, height: 844 } }), page = await ctx.newPage(), bad = [];
      page.on('console', (x) => { if (/Content Security|Refused/i.test(x.text())) bad.push(x.text()); }); page.on('pageerror', (e) => bad.push(e.message));
      const own = { '/syok-remake/face/': ['text/html', file('other-phone.html')], '/app/remake.css': ['text/css', file('src/remake.css')], '/clip': ['video/webm', fs.readFileSync(process.env.CLIP)], '/live': [/jpg$/.test(live) ? 'image/jpeg' : 'video/webm', fs.readFileSync(live)], '/assets/remake-face/sface-int8.onnx': ['application/octet-stream', file('assets/face/sface-int8.onnx')], '/blank': ['text/html', '<!doctype html><body><script src="/app/remake-avatarcheck.js"></script><script src="/app/remake-avatar.js"></script><script src="/app/remake-avatarface.js"></script><script src="/app/remake-otherphone.js"></script>'] };
      for (const n of ['avatarcheck', 'avatar', 'avatarface', 'otherphone', 'otherphone-go']) own['/app/remake-' + n + '.js'] = ['text/javascript', (n === 'otherphone-go' ? TURN : '') + file('src/' + n + '.js')];
      await page.route('https://syok-ai.com/**', (r) => { const f = own[new URL(r.request().url()).pathname]; r.fulfill(f ? { status: 200, contentType: f[0], body: f[1] } : { status: 404 }); });
      await page.route('https://' + HOST + '/**', async (r) => { const q = r.request(), body = q.postData(); sent.push(body); const a = await R.facePublic(new Request(q.url(), { method: q.method(), headers: { origin: (await q.allHeaders()).origin || '' }, body }), new URL(q.url()), kv, 'u1'); r.fulfill({ status: a.status, headers: Object.fromEntries(a.headers), body: await a.text() }); });
      await page.addInitScript((clip) => { navigator.mediaDevices.getUserMedia = async () => { // the camera: a clip or a picture, drawn like a phone camera would show it
        const c = document.createElement('canvas'); c.width = 720; c.height = 960; const g = c.getContext('2d'); let v;
        const d = await new Promise((ok) => { const x = window.__live; ok(x); });
        if (clip) { v = document.createElement('video'); v.muted = true; v.loop = true; v.src = d; await v.play(); } else { v = new Image(); v.src = d; await v.decode(); }
        (function f() { g.drawImage(v, 0, 0, 720, 960); requestAnimationFrame(f); })(); return c.captureStream(25); }; }, !/jpg$/.test(live));
      await page.goto(url); return { page, bad };
    }
    // the person's own phone: the video is looked through with the real models, and a link is made
    const me = (await open('https://syok-ai.com/blank', process.env.LIVE)).page;
    const g = await me.evaluate(async () => { const A = SyokRemakeAvatar, F = SyokRemakeAvatarFace, O = SyokRemakeOtherPhone, lm = await A.loadTracker(), print = await F.loadPrinter(document); const p = await A.openVideo(document, await (await fetch('/clip')).blob());
      const r = await F.readVideo({ video: p.video, seek: p.seek, print, detect: (v) => { lm.detect(v, performance.now()); return lm.detect(v, performance.now()); } }), key = O.newKey();
      return { key, hello: await O.seal(key, 'hello', { v: 1, seconds: r.seconds, thumb: O.thumb(document, p.video), prints: r.prints.map(O.pack) }) }; });
    console.log('note', g.hello.length, 'characters');
    async function borrowed(live, shot) {
      const made = (await R.faceOwner(kv, 'u1', 'POST', { host: HOST, body: { hello: g.hello } })).body, url = 'https://syok-ai.com/syok-remake/face/#w=' + HOST + '&t=' + made.token + '&k=' + g.key;
      const { page, bad } = await open(url, live), b64 = fs.readFileSync(live).toString('base64');
      await page.evaluate((x) => { const s = atob(x[1]), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); window.__live = /jpeg/.test(x[0]) ? 'data:image/jpeg;base64,' + x[1] : URL.createObjectURL(new Blob([u], { type: x[0] })); }, [/jpg$/.test(live) ? 'image/jpeg' : 'video/webm', b64]);
      await page.waitForSelector('.rmk-av-farask:not([hidden])'); await page.click('.rmk-av-farme'); if (shot) await page.screenshot({ path: process.env.SHOT + '/far-ask.png', fullPage: true });
      await page.click('.rmk-av-fargo'); await page.waitForSelector('.rmk-av-stage:not([hidden])', { timeout: 60000 }).catch(async (e) => { console.log(await page.textContent('.rmk-av-farsay'), bad); throw e; }); await page.waitForTimeout(1500); if (shot) await page.screenshot({ path: process.env.SHOT + '/far-live.png' });
      await page.waitForFunction(() => /Yes, it is you|not look like|clearly|Press|stopped/.test(document.querySelector('.rmk-av-farsay').textContent), null, { timeout: 90000 });
      const say = await page.textContent('.rmk-av-farsay'); if (shot) await page.screenshot({ path: process.env.SHOT + '/far-done.png' });
      const row = [...m.values()].map((v) => JSON.parse(v))[0]; return { say, answer: row && row.answer, bad, page };
    }
    const no = await borrowed(process.env.OTHER); console.log('other person:', no.say, no.bad); assert.match(no.say, /does not look like/); assert.ok(!no.answer);
    const yes = await borrowed(process.env.LIVE, true); console.log('same person:', yes.say, yes.bad); assert.match(yes.say, /Yes, it is you/); assert.deepStrictEqual(yes.bad, []);
    assert.deepStrictEqual(await yes.page.evaluate(([k, a]) => SyokRemakeOtherPhone.unseal(k, 'answer', a), [g.key, yes.answer]), { same: true });
    assert.ok(!sent.join().includes(g.key)); assert.ok(sent.every((x) => x.length < 400), 'only short notes leave the borrowed phone'); console.log('ok');
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
