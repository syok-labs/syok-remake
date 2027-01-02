'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { File } = require('node:buffer'), fs = require('fs'), path = require('path');
const { JSDOM } = require('jsdom');
const UI = require('../src/avatarui.js'), A = require('../src/avatar.js'), V = require('../src/filmvoice.js'), O = require('../src/orders.js');
const { storage, router, httpError, audioBuffer, clock, camera } = require('./avatarfakes.cjs');

const tick = async (n) => { for (let i = 0; i < (n || 40); i++) await new Promise((r) => setImmediate(r)); };
function rig(o) {
  o = o || {};
  const dom = new JSDOM('<!doctype html><html lang="en"><body><div id="h"></div></body></html>', { url: 'https://syok-ai.test/syok-remake/workspace/' });
  const win = dom.window, st = storage(o), rt = router(o.routes), cam = camera(o), c = clock(), saved = [];
  let n = 0; win.URL.createObjectURL = () => 'blob:t' + (++n); win.URL.revokeObjectURL = () => {};
  win.HTMLMediaElement.prototype.pause = () => {}; win.HTMLMediaElement.prototype.load = () => {}; win.HTMLMediaElement.prototype.play = async () => {};
  Object.defineProperty(win.HTMLMediaElement.prototype, 'srcObject', { configurable: true, get() { return this._s; }, set(v) { this._s = v; } });
  Object.defineProperty(win.HTMLVideoElement.prototype, 'videoWidth', { configurable: true, get: () => 1280 });
  Object.defineProperty(win.HTMLVideoElement.prototype, 'videoHeight', { configurable: true, get: () => 720 });
  const ui = UI.mount(win.document.getElementById('h'), Object.assign({ api: rt.api, apiRaw: st.apiRaw, fetch: st.fetch, voice: V, orders: O, saveOrder: async (x) => { saved.push(x); return x; }, getMedia: cam.getMedia, Recorder: cam.Recorder, canType: () => true, loadTracker: cam.loadTracker, loadPrinter: o.printer || (async () => async () => { const v = new Float32Array(128); v[0] = 1; return v; }), now: c.now, later: c.later, clear: c.clear, random: () => 0.1, sleep: async () => {}, decode: async () => audioBuffer(4), lang: () => 'English' }, o.deps));
  const q = (s) => win.document.querySelector(s);
  const fire = (s, ev) => q(s).dispatchEvent(new win.Event(ev || 'change', { bubbles: true }));
  const tickBoth = () => { q('.rmk-av-me').click(); q('.rmk-av-pay').click(); };
  async function record() {
    q('.rmk-av-rec').click(); await tick(); await c.run(800); cam.pose = 'left'; await c.run(500); cam.pose = 'front'; await c.run(300); cam.pose = 'right'; await c.run(500); cam.pose = 'front'; await c.run(6000);
    q('.rmk-av-done').click(); await c.run(100);
  }
  async function words() { q('.rmk-av-text').value = 'Hello my friend, good morning to you.'; fire('.rmk-av-text', 'input'); q('.rmk-av-listen').click(); await tick(); }
  async function ready() { await ui.shown(true); await record(); q('.rmk-av-use').click(); await words(); }
  return { win, ui, q, fire, st, rt, cam, c, saved, record, words, ready, tickBoth };
}

test('opening the screen only reads: health and the note; there is no link box, and the one file box leads to the face check', async () => {
  const t = rig(); assert.strictEqual(t.rt.calls.length, 0);
  await t.ui.shown(true);
  assert.deepStrictEqual(t.rt.calls.map((x) => x.method + ' ' + x.p), ['GET /v1/effects/modal/lips/health']);
  assert.strictEqual(t.q('input[type=url], input[type=text]'), null); // updated: an upload is allowed since 2 Jan 2027, behind the live face check
  assert.strictEqual(t.win.document.querySelectorAll('[data-av="video"] input').length, 1); assert.strictEqual(t.q('.rmk-av-file').hidden, true);
  assert.match(t.q('[data-av="video"]').textContent, /Only a video of yourself: one you have, or one recorded now\./);
  assert.strictEqual(t.cam.asked.length, 0); assert.strictEqual(t.cam.loads, 0);
});
test('the whole way: record, words, two ticks, one press, one request, result', async () => {
  const t = rig(); await t.ui.shown(true);
  t.q('.rmk-av-rec').click(); await t.c.run(800);
  assert.strictEqual(t.q('.rmk-av-prompt').textContent, 'Turn your head to the left'); assert.strictEqual(t.q('.rmk-av-sentence').hidden, true);
  t.cam.pose = 'left'; await t.c.run(500); t.cam.pose = 'front'; await t.c.run(300); t.cam.pose = 'right'; await t.c.run(500); t.cam.pose = 'front'; await t.c.run(500);
  assert.strictEqual(t.q('.rmk-av-sentence').hidden, false); assert.ok(A.SENTENCES.en.includes(t.q('.rmk-av-sentence').textContent));
  assert.strictEqual(t.q('.rmk-av-done').disabled, true); await t.c.run(6000); assert.strictEqual(t.q('.rmk-av-done').disabled, false);
  t.q('.rmk-av-done').click(); await t.c.run(100);
  assert.strictEqual(t.cam.live(), 0); assert.strictEqual(t.q('.rmk-av-review').hidden, false); assert.strictEqual(t.ui.busy(), true);
  t.q('.rmk-av-use').click(); assert.match(t.q('.rmk-av-s1').textContent, /ready/);
  assert.strictEqual(t.q('.rmk-av-make').disabled, true);
  await t.words(); assert.match(t.q('.rmk-av-s2').textContent, /ready \(\d/); assert.strictEqual(t.q('.rmk-av-make').disabled, true);
  t.q('.rmk-av-me').click(); assert.strictEqual(t.q('.rmk-av-make').disabled, true);
  t.q('.rmk-av-pay').click(); assert.strictEqual(t.q('.rmk-av-make').disabled, false);
  assert.strictEqual(t.rt.posts().length, 0);
  t.q('.rmk-av-make').click(); t.q('.rmk-av-make').click(); await tick(80);
  assert.strictEqual(t.rt.posts().length, 1);
  assert.strictEqual(t.q('.rmk-av-me').checked, false); assert.strictEqual(t.q('.rmk-av-pay').checked, false);
  assert.strictEqual(t.q('.rmk-av-result').hidden, false); assert.match(t.q('.rmk-av-result').textContent, /Marked AI/);
  assert.match(t.q('.rmk-av-before video').getAttribute('src'), /^blob:/); assert.strictEqual(t.q('.rmk-av-after video').getAttribute('src'), t.saved[0].video.url);
  assert.strictEqual(t.ui.busy(), false);
  t.q('.rmk-av-change').click();
  assert.strictEqual(t.q('.rmk-av-text').value, ''); assert.strictEqual(t.q('.rmk-av-result').hidden, true); assert.match(t.q('.rmk-av-s1').textContent, /ready/); assert.strictEqual(t.q('.rmk-av-make').disabled, true);
});
test('leaving the screen while recording turns the camera and microphone off', async () => {
  const t = rig(); await t.ui.shown(true); t.q('.rmk-av-rec').click(); await t.c.run(500); assert.ok(t.cam.live() > 0);
  await t.ui.shown(false); await t.c.run(500);
  assert.strictEqual(t.cam.live(), 0); assert.match(t.q('.rmk-av-s1').textContent, /left this screen/); assert.strictEqual(t.q('.rmk-av-stage').hidden, true);
});
test('leaving before the camera is allowed still turns it off', async () => {
  const t = rig(); await t.ui.shown(true); t.q('.rmk-av-rec').click(); await t.ui.shown(false); await t.c.run(500);
  assert.strictEqual(t.cam.live(), 0);
});
test('record my voice: microphone only, and switching back drops it', async () => {
  const t = rig(); await t.ui.shown(true);
  t.q('input[value="own"]').click(); t.q('.rmk-av-mic').click(); await t.c.run(3000); assert.strictEqual(t.q('.rmk-av-mic').textContent, 'Stop');
  t.q('.rmk-av-mic').click(); await t.c.run(100);
  assert.deepStrictEqual(t.cam.asked, [{ audio: true }]); assert.strictEqual(t.q('.rmk-av-audio').hidden, false); assert.strictEqual(t.cam.live(), 0);
  t.q('input[value="type"]').click(); assert.strictEqual(t.q('.rmk-av-audio').hidden, true);
});
test('too many words: the estimate says so and nothing can be asked', async () => {
  const t = rig(); await t.ui.shown(true); t.q('.rmk-av-text').value = 'word '.repeat(55); t.fire('.rmk-av-text', 'input');
  assert.match(t.q('.rmk-av-est').textContent, /too long/); assert.strictEqual(t.q('.rmk-av-listen').disabled, true);
});
test('an older Modal app, a missing connection and a first download are each said', async () => {
  let t = rig({ routes: { health: { film: {} } } }); await t.ready(); t.tickBoth();
  assert.ok(t.q('.rmk-av-health').textContent.startsWith(A.UPDATE)); assert.strictEqual(t.q('.rmk-av-make').disabled, true);
  t = rig({ routes: { health: httpError(400, 'no_key') } }); await t.ui.shown(true);
  assert.match(t.q('.rmk-av-health').textContent, /Connect Modal first/); assert.strictEqual(t.q('.rmk-av-health a').getAttribute('href'), '/app/?page=providers');
  t = rig({ routes: { health: { lips: { ready: false } } } }); await t.ready(); t.tickBoth();
  assert.strictEqual(t.q('.rmk-av-health').textContent, A.FIRST); assert.strictEqual(t.q('.rmk-av-make').disabled, false);
});
test('outside words are shown as text, never as markup', async () => {
  const t = rig({ routes: { status: [{ kind: 'lips', check: { state: 'error', message: '<img src=x onerror=alert(1)>' }, swap: { state: 'idle' } }] } });
  await t.ready(); t.tickBoth(); t.q('.rmk-av-make').click(); await tick(80);
  assert.match(t.q('.rmk-av-jobtext').textContent, /<img src=x/); assert.strictEqual(t.q('.rmk-av-jobtext img'), null);
});
test('after a reload a sent job is found again; Before is simply absent', async () => {
  const first = rig(); await A.makeStore(first.st.apiRaw, first.st.fetch).write({ v: 1, state: 'done', job: 'abcdef0123456789', at: Date.now(), url: 'https://s.test/out.mp4' });
  const t = rig({ deps: { apiRaw: first.st.apiRaw, fetch: first.st.fetch } }); await t.ui.shown(true); await tick();
  assert.strictEqual(t.q('.rmk-av-result').hidden, false); assert.strictEqual(t.q('.rmk-av-before').hidden, true); assert.strictEqual(t.rt.posts().length, 0);
});
test('delete needs a second press', async () => {
  const t = rig(); await t.ready(); t.tickBoth(); t.q('.rmk-av-make').click(); await tick(80);
  t.q('.rmk-av-delete').click(); assert.ok(!t.rt.calls.some((x) => x.method === 'DELETE'));
  t.q('.rmk-av-delete').click(); await tick(80);
  assert.ok(t.rt.calls.some((x) => x.method === 'DELETE')); assert.strictEqual(t.q('.rmk-av-result').hidden, true);
});
test('"Before" stays the recording that was sent, and an unsure job can only be forgotten', async () => {
  let t = rig(); await t.ready(); t.tickBoth(); t.q('.rmk-av-make').click(); await tick(80);
  const before = t.q('.rmk-av-before video').getAttribute('src');
  t.q('.rmk-av-change').click(); await t.record(); t.q('.rmk-av-use').click();
  assert.strictEqual(t.q('.rmk-av-result').hidden, true); assert.strictEqual(t.q('.rmk-av-before video').getAttribute('src'), before);
  t = rig({ routes: { post: httpError(502, 'x') } }); await t.ready(); t.tickBoth(); t.q('.rmk-av-make').click(); await tick(80);
  assert.strictEqual(t.q('.rmk-av-drop').textContent, 'Forget this job'); assert.strictEqual(t.q('.rmk-av-jobtext').textContent, A.MAYBE);
});
test('signed out, nothing can be sent', async () => {
  const t = rig({ deps: { api: null, apiRaw: null } }); await t.ui.shown(true); await t.record(); t.q('.rmk-av-use').click(); t.tickBoth();
  assert.strictEqual(t.q('.rmk-av-make').disabled, true); assert.strictEqual(t.rt.calls.length, 0);
});
test('the new files log nothing, count nothing and set no outside text as markup', () => {
  for (const f of ['avatar.js', 'avatarcheck.js', 'avatarface.js', 'avatarui.js']) {
    const s = fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');
    assert.ok(!/console\.|sendBeacon|gtag|analytics|localStorage|sessionStorage|indexedDB|popost|tein/i.test(s), f);
    assert.ok((s.match(/innerHTML/g) || []).length === (f === 'avatarui.js' ? 1 : 0), f);
  }
});

/* ---------- the sidebar row ---------- */
function page(layout, withAvatar) {
  const dom = new JSDOM('<!doctype html><html lang="en"><body><div id="h"></div></body></html>', { url: 'https://syok-ai.test/', runScripts: 'outside-only' });
  dom.window.matchMedia = () => ({ matches: false });
  const load = (f) => dom.window.eval(fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8'));
  if (withAvatar) { load('avatarcheck.js'); load('avatar.js'); load('avatarface.js'); load('avatarui.js'); }
  load('remake-ui.js');
  const ui = dom.window.SyokRemakeUI.mount(dom.window.document.getElementById('h'), { layout });
  return { dom, ui, rows: () => Array.from(dom.window.document.querySelectorAll('.rmk-nav-btn')).map((b) => b.getAttribute('data-route')) };
}
test('the "My avatar" row is there only on the workspace page with the new files loaded', () => {
  assert.ok(page('workspace', true).rows().includes('avatar'));
  assert.ok(!page('workspace', false).rows().includes('avatar'));
  assert.ok(!page(undefined, true).rows().includes('avatar'));
  assert.deepStrictEqual(page(undefined, false).rows(), page(undefined, true).rows());
});
test('the row opens the screen', async () => {
  const p = page('workspace', true), d = p.dom.window.document;
  p.dom.window.location.hash = '#/avatar'; await new Promise((r) => setTimeout(r, 30));
  const panel = d.querySelector('[data-panel="avatar"]');
  assert.strictEqual(panel.hidden, false); assert.ok(panel.querySelector('.rmk-av-rec'));
  assert.strictEqual(p.ui.busy(), false); p.ui.destroy();
});
test('the first press starts only the download: the recording stays, and the page says when the files are there', async () => {
  let there = false;
  const t = rig({ routes: { health: () => ({ ok: true, lips: { ready: there, seconds: 0 } }), post: () => { throw Object.assign(new Error('x'), { status: 409, data: { weights: 'downloading' } }); } } });
  await t.ready(); t.tickBoth(); t.q('.rmk-av-make').click(); await tick(80);
  assert.strictEqual(t.q('.rmk-av-jobtext').textContent, A.LOADING); assert.match(A.LOADING, /your recording stays here/);
  await t.c.run(61000); await tick(); assert.strictEqual(t.q('.rmk-av-jobtext').textContent, A.LOADING);
  there = true; await t.c.run(61000); await tick();
  assert.match(t.q('.rmk-av-jobtext').textContent, /files are ready\. Tick both boxes again/); assert.match(t.q('.rmk-av-s1').textContent, /ready/);
  assert.strictEqual(t.rt.posts().length, 1, 'nothing is sent by itself'); assert.strictEqual(t.q('.rmk-av-make').disabled, true); t.tickBoth(); assert.strictEqual(t.q('.rmk-av-make').disabled, false);
});
test('when the files never come, the page stops asking and says so', async () => {
  const t = rig({ routes: { health: () => ({ ok: true, lips: { ready: false } }), post: () => { throw Object.assign(new Error('x'), { status: 409, data: { weights: 'downloading' } }); } } });
  await t.ready(); t.tickBoth(); t.q('.rmk-av-make').click(); await tick(80); for (let i = 0; i < 95; i++) { await t.c.run(61000); await tick(3); }
  assert.match(t.q('.rmk-av-jobtext').textContent, /longer than usual/); const n = t.rt.calls.length; await t.c.run(200000); assert.strictEqual(t.rt.calls.length, n); assert.strictEqual(t.rt.posts().length, 1);
});

/* ---------- made-up presenters ---------- */
const clips = (o) => { o = o || {}; const asked = []; return { asked, fetch: async (u) => { asked.push(u); if (o.fail) return { ok: false, blob: async () => new Blob([]) }; if (o.wait) await o.wait; return { ok: true, blob: async () => new Blob(['clip'], { type: o.type || 'video/mp4' }) }; } }; };
test('presenters are not offered, and nothing of them is loaded, unless the page says so', async () => {
  const t = rig(); await t.ui.shown(true);
  assert.strictEqual(t.q('.rmk-av-who').hidden, true); assert.strictEqual(t.q('.rmk-av-face'), null);
});
test('a presenter: no camera, its own tick text, both ticks and a press before anything is sent, and the clip itself is sent', async () => {
  const c = clips(), t = rig({ deps: { presenters: true } }), real = t.st.fetch;
  const u = rig({ deps: { presenters: true, fetch: async (x) => /remake-presenters/.test(x) ? c.fetch(x) : real(x) } });
  await u.ui.shown(true); u.q('.rmk-av-face').click(); await tick();
  assert.deepStrictEqual(c.asked, ['/assets/remake-presenters/newsreader-maroon.mp4']);
  assert.strictEqual(u.cam.asked.length, 0); assert.strictEqual(u.q('.rmk-av-face').getAttribute('aria-pressed'), 'true');
  assert.match(u.q('.rmk-av-s1').textContent, /presenter is ready/); assert.strictEqual(u.q('.rmk-av-metext').textContent, UI.TICK_MADE_UP); assert.strictEqual(u.ui.busy(), false);
  await u.words(); assert.strictEqual(u.q('.rmk-av-make').disabled, true); u.q('.rmk-av-make').click(); await tick(); assert.strictEqual(u.rt.posts().length, 0);
  u.tickBoth(); u.q('.rmk-av-make').click(); await tick(80);
  assert.strictEqual(u.rt.posts().length, 1); const body = await u.rt.posts()[0].body.text();
  assert.match(body, /filename="video\.mp4"/); assert.match(body, /clip/); assert.match(body, /name="consent"\r\n\r\nyes/);
});
test('going from a presenter to a real recording asks for the real tick again', async () => {
  const c = clips(), u = rig({ deps: { presenters: true, fetch: c.fetch } }); await u.ui.shown(true);
  u.q('.rmk-av-face').click(); await tick(); u.tickBoth(); assert.strictEqual(u.q('.rmk-av-me').checked, true);
  await u.record(); u.q('.rmk-av-use').click();
  assert.strictEqual(u.q('.rmk-av-me').checked, false); assert.strictEqual(u.q('.rmk-av-metext').textContent, UI.TICK_ME); assert.strictEqual(u.q('.rmk-av-face').getAttribute('aria-pressed'), 'false');
});
test('a presenter that does not load, is not a video, or comes too late never becomes the video', async () => {
  for (const o of [{ fail: true }, { type: 'text/html' }]) {
    const u = rig({ deps: { presenters: true, fetch: clips(o).fetch } }); await u.ui.shown(true); u.q('.rmk-av-face').click(); await tick();
    assert.match(u.q('.rmk-av-s1').textContent, /could not be loaded/); assert.match(u.q('.rmk-av-need').textContent, /your video/);
  }
  let go; const u = rig({ deps: { presenters: true, fetch: clips({ wait: new Promise((r) => { go = r; }) }).fetch } }); await u.ui.shown(true);
  u.q('.rmk-av-face').click(); await tick(); await u.record(); u.q('.rmk-av-use').click(); go(); await tick();
  assert.match(u.q('.rmk-av-s1').textContent, /Your video is ready/); assert.strictEqual(u.q('.rmk-av-metext').textContent, UI.TICK_ME);
});
test('every presenter has its picture and its clip in the repository', () => {
  for (const p of A.PRESENTERS) for (const e of ['.jpg', '.mp4']) assert.ok(fs.statSync(path.join(__dirname, '..', 'assets', 'presenters', p.id + e)).size > 10000, p.id + e);
});
test('ticks given while a presenter loads do not count, and a failed load gives the recording back', async () => {
  let go; let u = rig({ deps: { presenters: true, fetch: clips({ wait: new Promise((r) => { go = r; }) }).fetch } }); await u.ui.shown(true);
  u.q('.rmk-av-face').click(); await tick(); u.tickBoth(); go(); await tick(); assert.strictEqual(u.q('.rmk-av-me').checked, false); assert.strictEqual(u.q('.rmk-av-pay').checked, false);
  u = rig({ deps: { presenters: true, fetch: clips({ fail: true }).fetch } }); await u.ui.shown(true); await u.record(); u.q('.rmk-av-use').click(); u.q('.rmk-av-face').click(); await tick();
  assert.match(u.q('.rmk-av-s1').textContent, /could not be loaded.*still chosen/); assert.ok(!/your video/.test(u.q('.rmk-av-need').textContent)); assert.strictEqual(u.q('.rmk-av-metext').textContent, UI.TICK_ME);
});

/* ---------- an uploaded video and the live face check ---------- */
const who = (n, k) => { const v = new Float32Array(128); v[n] = 1; v[100] = k || 0; const s = Math.hypot(1, k || 0); return v.map((x) => x / s); };
/** inVideo, live: who is seen where; the printer is told by the drawn element which of the two it is looking at. */
function uploadRig(o) {
  o = Object.assign({ inVideo: () => who(1, 0.1), live: () => who(1, 0.2), seconds: 8 }, o);
  const player = { videoWidth: 720, videoHeight: 1280, duration: o.seconds, at: 0 }, seen = { closed: 0, printed: 0 };
  const t = rig(Object.assign({}, o, { deps: Object.assign({
    openVideo: async () => { if (o.broken) throw new Error('x'); return { video: player, seek: async (s) => { player.at = s; }, close: () => { seen.closed++; } }; },
    loadPrinter: async () => { if (o.noPrinter) throw new Error('blocked'); return async (el) => { seen.printed++; return el === player ? o.inVideo(player.at) : o.live(seen.printed); }; } }, o.deps) }));
  const real = t.cam.loadTracker;
  const upload = async (f) => { const file = f || new File(['mine'], 'me.mp4', { type: 'video/mp4' }); Object.defineProperty(t.q('.rmk-av-file'), 'files', { configurable: true, value: [file] }); t.fire('.rmk-av-file'); await tick(400); };
  const prove = async () => { t.q('.rmk-av-prove').click(); await tick(); await t.c.run(800); t.cam.pose = 'left'; await t.c.run(500); t.cam.pose = 'front'; await t.c.run(300); t.cam.pose = 'right'; await t.c.run(500); t.cam.pose = 'front'; await t.c.run(3000); await tick(); };
  return Object.assign(t, { upload, prove, seen, player, real });
}
const use = (t) => !/your video|face check/.test(t.q('.rmk-av-need').textContent);
test('an uploaded video of the same person: looked through, live check without a microphone, then it can be made and the file itself is sent', async () => {
  const t = uploadRig(); await t.ui.shown(true); await t.upload();
  assert.strictEqual(t.q('.rmk-av-given').hidden, false); assert.ok(!use(t), 'not usable before the live check'); assert.strictEqual(t.seen.closed, 1); assert.strictEqual(t.cam.asked.length, 0);
  await t.words(); t.tickBoth(); assert.strictEqual(t.q('.rmk-av-make').disabled, true); t.q('.rmk-av-make').click(); await tick(); assert.strictEqual(t.rt.posts().length, 0);
  await t.prove(); assert.ok(use(t)); assert.strictEqual(t.cam.live(), 0); assert.strictEqual(t.cam.asked[0].audio, false); assert.strictEqual(t.cam.recorders.length, 0);
  assert.strictEqual(t.q('.rmk-av-me').checked, false, 'the ticks given before do not count'); assert.strictEqual(t.q('.rmk-av-metext').textContent, UI.TICK_ME);
  t.tickBoth(); t.q('.rmk-av-make').click(); await tick(80); assert.strictEqual(t.rt.posts().length, 1); assert.match(await t.rt.posts()[0].body.text(), /mine/);
});
test('another person in front of the camera, or in only one moment of the video, is refused and nothing is sent', async () => {
  for (const o of [{ live: () => who(2) }, { inVideo: (at) => at > 5 && at < 5.6 ? who(3) : who(1) }, { live: (n) => n % 2 ? who(1) : who(2) }]) {
    const t = uploadRig(o); await t.ui.shown(true); await t.upload(); await t.words(); await t.prove();
    assert.ok(!use(t)); assert.match(t.q('.rmk-av-s1').textContent, /same person|clearly enough/); assert.strictEqual(t.cam.live(), 0);
    t.tickBoth(); t.q('.rmk-av-make').click(); await tick(); assert.strictEqual(t.rt.posts().length, 0);
  }
});
test('the face check is never skipped: no head move, a cancel, or files that do not load leave the video unusable', async () => {
  let t = uploadRig(); await t.ui.shown(true); await t.upload(); t.q('.rmk-av-prove').click(); await tick(); await t.c.run(40000); assert.ok(!use(t)); assert.match(t.q('.rmk-av-s1').textContent, /Press Start the face check/);
  t = uploadRig(); await t.ui.shown(true); await t.upload(); t.q('.rmk-av-prove').click(); await tick(); await t.c.run(500); t.q('.rmk-av-cancel').click(); await t.c.run(5000); assert.ok(!use(t)); assert.strictEqual(t.q('.rmk-av-given').hidden, false); assert.strictEqual(t.cam.live(), 0);
  t = uploadRig({ noPrinter: true }); await t.ui.shown(true); await t.upload(); assert.strictEqual(t.q('.rmk-av-given').hidden, true); assert.match(t.q('.rmk-av-s1').textContent, /could not be loaded/); assert.ok(!use(t));
});
test('videos that cannot be used are each said', async () => {
  const big = { name: 'b.mp4', type: 'video/mp4', size: 61e6 };
  for (const [o, f, say] of [[{ broken: true }, null, /cannot open/], [{ seconds: 0.5 }, null, /under 1 second/], [{}, { name: 'a.pdf', type: 'application/pdf', size: 5 }, /not a video/], [{}, big, /too big \(61 MB\)/]]) {
    const t = uploadRig(o); await t.ui.shown(true); await t.upload(f); assert.match(t.q('.rmk-av-s1').textContent, say); assert.ok(!use(t)); assert.strictEqual(t.q('.rmk-av-given').hidden, true);
  }
  const t = uploadRig(); t.cam.pose = 'none'; await t.ui.shown(true); await t.upload(); assert.match(t.q('.rmk-av-s1').textContent, /not in the picture/);
});
test('switch camera: the other camera is asked for, the check starts again, and only the front one is a mirror', async () => {
  const t = rig(); await t.ui.shown(true); t.q('.rmk-av-rec').click(); await t.c.run(800); assert.strictEqual(t.cam.asked[0].video.facingMode, 'user');
  t.q('.rmk-av-flip').click(); await t.c.run(300); assert.deepStrictEqual(t.cam.asked[1].video.facingMode, { ideal: 'environment' }); assert.strictEqual(t.cam.live(), 2); assert.ok(t.q('.rmk-av-live').classList.contains('rmk-av-backcam'));
  t.q('.rmk-av-flip').click(); await t.c.run(300); assert.strictEqual(t.cam.asked[2].video.facingMode, 'user'); assert.ok(!t.q('.rmk-av-live').classList.contains('rmk-av-backcam'));
});
test('a picture of the person in the video cannot stand in: whoever turns the head, even for one moment, is compared', async () => {
  // who is in front of the camera depends on the pose the camera sees: the picture looks ahead, somebody else makes the moves
  for (const swap of ['left', 'right', 'after']) {
    const t = uploadRig({ live: () => who(swap === 'after' ? (t.moved ? 2 : 1) : t.cam.pose === swap ? 2 : 1) }); await t.ui.shown(true); await t.upload(); await t.words();
    t.q('.rmk-av-prove').click(); await tick(); await t.c.run(6500); // the picture is held still for a long time first
    t.cam.pose = 'left'; await t.c.run(500); t.cam.pose = 'front'; t.moved = true; await t.c.run(300); t.cam.pose = 'right'; await t.c.run(500); t.cam.pose = 'front'; await t.c.run(3000); await tick();
    if (swap === 'after') assert.ok(!use(t), swap); else { assert.ok(!use(t), swap); assert.match(t.q('.rmk-av-s1').textContent, /clearly enough/); }
  }
});
test('Record now: somebody who steps in after the head moves, or a check that cannot load, gives no video', async () => {
  let n = 0; const t = rig({ printer: async () => async () => who(++n > 6 ? 2 : 1) }); await t.ui.shown(true); await t.record(); await tick();
  assert.strictEqual(t.q('.rmk-av-review').hidden, true); assert.match(t.q('.rmk-av-s1').textContent, /not clearly the same/); assert.ok(!use(t)); assert.strictEqual(t.cam.live(), 0);
  const u = rig({ printer: async () => { throw new Error('blocked'); } }); await u.ui.shown(true); u.q('.rmk-av-rec').click(); await tick(); await u.c.run(2000); assert.strictEqual(u.cam.asked.length, 0); assert.match(u.q('.rmk-av-s1').textContent, /could not be loaded/);
});
test('leaving while the face check is still loading never turns the camera on', async () => {
  let go; const t = rig({ printer: () => new Promise((r) => { go = r; }) }); await t.ui.shown(true); t.q('.rmk-av-rec').click(); await tick(); await t.ui.shown(false); go(async () => who(1)); await tick(); await t.c.run(1000); assert.strictEqual(t.cam.asked.length, 0);
});
test('Record now: a picture held turned to the side while the words are read, or only at the end, is seen', async () => {
  for (const from of [1500, 5900]) {
    let moved = 1e9; const t = rig({ printer: async () => async () => who(t.c.now() > moved ? 2 : 1) }); await t.ui.shown(true);
    t.q('.rmk-av-rec').click(); await tick(); await t.c.run(800); t.cam.pose = 'left'; await t.c.run(500); t.cam.pose = 'front'; await t.c.run(300); t.cam.pose = 'right'; await t.c.run(500); t.cam.pose = 'front'; moved = t.c.now() + from; await t.c.run(from); t.cam.pose = 'left'; await t.c.run(6000 - from);
    t.q('.rmk-av-done').click(); await t.c.run(100); await tick(); assert.strictEqual(t.q('.rmk-av-review').hidden, true, String(from)); assert.ok(!use(t));
  }
});
/* ---------- a broken camera: a borrowed phone ---------- */
const OP = require('../src/otherphone.js'), settle = () => new Promise((r) => setTimeout(r, 30));
async function farRig(o) {
  const rows = { row: null, calls: [] }, box = {};
  const t = uploadRig({ deps: Object.assign({ presenters: true, thumb: () => 'data:image/jpeg;base64,' + 'A'.repeat(40), wall: () => t.c.now(),
    api: async (p, x) => { const m = (x && x.method) || 'GET'; if (!p.startsWith(OP.ROUTE)) return t.rt.api(p, x); rows.calls.push(m);
      if (m === 'POST') { rows.row = {}; return { ok: true, host: 'r.me.workers.dev', token: 'T'.repeat(22) }; } if (m === 'DELETE') { rows.row = null; return { ok: true }; }
      return rows.row ? Object.assign({ ok: true, state: 'waiting' }, rows.row) : { ok: true, state: 'gone' }; } }, o) });
  t.win.navigator.share = async (s) => { box.shared = s.url; };
  await t.ui.shown(true); await t.upload(); return Object.assign(t, { rows, box, make: async () => { t.q('.rmk-av-broken').click(); t.q('.rmk-av-mklink').click(); await settle(); } });
}
test('borrowed phone: link and code shown, shared, and only a locked yes makes the video usable', async () => {
  const t = await farRig(); assert.strictEqual(t.q('.rmk-av-broken').hidden, false); assert.strictEqual(t.q('.rmk-av-ways3').hidden, true); await t.make();
  assert.strictEqual(t.q('.rmk-av-linkbox').hidden, false); assert.ok(t.q('.rmk-av-qr path').getAttribute('d').length > 500); assert.strictEqual(t.q('.rmk-av-farstate').textContent, 'Waiting for the face check');
  t.q('.rmk-av-share').click(); assert.match(t.box.shared, /\/syok-remake\/face\/#w=r\.me\.workers\.dev&t=/); await t.words(); assert.ok(!use(t)); t.tickBoth();
  t.rows.row = { state: 'done', answer: await OP.seal(t.box.shared.slice(-22), 'answer', { same: true }) }; await t.c.run(3100); await settle();
  assert.ok(use(t)); assert.strictEqual(t.q('.rmk-av-given').hidden, true); assert.strictEqual(t.q('.rmk-av-me').checked, false); assert.strictEqual(t.rows.row, null); assert.strictEqual(t.cam.asked.length, 0);
});
test('borrowed phone: a yes for the video before never counts for the next one', async () => {
  const t = await farRig(); await t.make(); t.q('.rmk-av-share').click(); const yes = await OP.seal(t.box.shared.slice(-22), 'answer', { same: true });
  await t.upload(); assert.strictEqual(t.rows.row, null); t.rows.row = { state: 'done', answer: yes }; await t.c.run(10000); await settle(); assert.ok(!use(t)); assert.strictEqual(t.q('.rmk-av-given').hidden, false);
});
test('borrowed phone: a forged answer, stop, and starting the check here end the link; the back camera and the presenters are offered', async () => {
  let t = await farRig(); await t.make(); t.rows.row = { state: 'done', answer: 'A'.repeat(80) }; await t.c.run(3100); await settle(); assert.ok(!use(t)); assert.match(t.q('.rmk-av-farstate').textContent, /could not be read/); assert.strictEqual(t.q('.rmk-av-mklink').hidden, false);
  await (async () => { t.q('.rmk-av-mklink').click(); await settle(); t.q('.rmk-av-endlink').click(); await settle(); })(); assert.strictEqual(t.rows.row, null); assert.match(t.q('.rmk-av-farstate').textContent, /stopped/);
  t = await farRig(); await t.make(); t.q('.rmk-av-backone').click(); await settle(); await t.c.run(300); assert.strictEqual(t.rows.row, null); assert.deepStrictEqual(t.cam.asked[0].video.facingMode, { ideal: 'environment' });
  t = await farRig(); await t.make(); t.q('.rmk-av-topres').click(); await settle(); assert.strictEqual(t.rows.row, null); assert.strictEqual(t.q('.rmk-av-start').hidden, false);
});
