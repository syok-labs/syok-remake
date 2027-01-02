'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const { JSDOM } = require('jsdom');
const O = require('../src/otherphone.js'), Q = require('../src/qr.js'), { camera, clock } = require('./avatarfakes.cjs');
const tick = async (n) => { for (let i = 0; i < (n || 40); i++) await new Promise((r) => setImmediate(r)); };
const settle = () => new Promise((r) => setTimeout(r, 30));
const who = (n, k) => { const v = new Float32Array(128); v[n] = 1; v[100] = k || 0; const s = Math.hypot(1, k || 0); return v.map((x) => x / s); };
const THUMB = 'data:image/jpeg;base64,' + 'A'.repeat(40), GIVEN = { seconds: 8, thumb: THUMB, prints: [1, 2, 3, 4, 5].map((i) => who(1, i / 50)) };
const T = 'T'.repeat(22);

/** The router, as src/remakeface.ts of syok-ai-router answers. */
function router() {
  const r = { row: null, sent: [], calls: [] };
  r.api = async (p, o) => {
    const m = (o && o.method) || 'GET'; r.calls.push(m);
    if (m === 'POST') { r.row = { hello: JSON.parse(o.body).hello }; r.sent.push(o.body); return { ok: true, host: 'syok-ai-x.me.workers.dev', token: T, until: 1 }; }
    if (m === 'DELETE') { r.row = null; return { ok: true }; }
    return !r.row ? { ok: true, state: 'gone' } : r.row.answer ? { ok: true, state: 'done', answer: r.row.answer } : { ok: true, state: r.row.opened ? 'opened' : 'waiting' };
  };
  r.fetch = async (u, o) => {
    const b = JSON.parse(o.body); r.sent.push(u + o.body);
    const no = (s) => ({ ok: false, status: s, json: async () => ({}) });
    if (r.down) { r.down--; throw new Error('offline'); }
    if (!r.row || r.row.answer || b.t !== T) return no(404);
    if (b.op === 'open') { r.row.opened = true; return { ok: true, json: async () => ({ ok: true, hello: r.row.hello }) }; }
    r.row.answer = b.box; return { ok: true, json: async () => ({ ok: true }) };
  };
  return r;
}
function owner(rt, given) {
  const c = clock(), said = []; const a = O.ask({ api: rt.api, later: c.later, clear: c.clear, now: c.now }, given || GIVEN, (v) => said.push(v));
  return { c, said, a, link: async () => { await settle(); return said[0] && said[0].link; } };
}
function phone(rt, link, o) {
  const dom = new JSDOM('<!doctype html><body><div id="h"></div></body>', { url: 'https://syok-ai.com/syok-remake/face/' }), win = dom.window, cam = camera({}), c = clock();
  win.HTMLMediaElement.prototype.play = async () => {};
  Object.defineProperty(win.HTMLMediaElement.prototype, 'srcObject', { configurable: true, get() { return this._s; }, set(v) { this._s = v; } });
  Object.defineProperty(win.HTMLVideoElement.prototype, 'videoWidth', { configurable: true, get: () => 1280 });
  Object.defineProperty(win.HTMLVideoElement.prototype, 'videoHeight', { configurable: true, get: () => 720 });
  const t = { win, cam, c, q: (s) => win.document.querySelector(s) };
  t.ui = O.mount(win.document.getElementById('h'), Object.assign({ hash: link.slice(link.indexOf('#')), fetch: rt.fetch, getMedia: cam.getMedia, loadTracker: cam.loadTracker, loadPrinter: async () => async () => who(1, 0.2), now: c.now, later: c.later, clear: c.clear, random: () => 0.1 }, o));
  t.agree = () => { t.q('.rmk-av-farme').click(); };
  t.check = async () => { t.q('.rmk-av-fargo').click(); await tick(); await c.run(800); for (const [p, ms] of [['left', 500], ['front', 300], ['right', 500], ['front', 3000]]) { cam.pose = p; await c.run(ms); } await settle(); };
  t.say = () => t.q('.rmk-av-farsay').textContent;
  return t;
}

test('the whole way: link, picture and warning, tick, face check, yes', async () => {
  const rt = router(), me = owner(rt), link = await me.link();
  assert.match(link, /^https:\/\/syok-ai\.com\/syok-remake\/face\/#w=syok-ai-x\.me\.workers\.dev&t=T{22}&k=[A-Za-z0-9_-]{22}$/); assert.doesNotThrow(() => Q.qrMatrix(link));
  const t = phone(rt, link); await t.ui.opened;
  assert.strictEqual(t.q('.rmk-av-farask').hidden, false); assert.strictEqual(t.q('.rmk-av-farpic').getAttribute('src'), THUMB); assert.strictEqual(t.win.document.querySelectorAll('.rmk-av-warn').length, 3);
  assert.strictEqual(t.q('.rmk-av-fargo').disabled, true); t.q('.rmk-av-fargo').click(); await tick(); assert.strictEqual(t.cam.asked.length, 0, 'no camera before the tick');
  await me.c.run(3100); await settle(); assert.strictEqual(me.said.at(-1).s, 'opened');
  t.agree(); await t.check(); assert.match(t.say(), /Yes, it is you/); assert.strictEqual(t.cam.live(), 0); assert.strictEqual(t.cam.asked[0].audio, false);
  await me.c.run(3100); await settle(); assert.strictEqual(me.said.at(-1).s, 'yes'); assert.strictEqual(rt.row, null, 'the note is removed');
  const key = link.slice(-22), all = rt.sent.join(); assert.ok(!all.includes(key), 'the key is never sent'); assert.ok(!all.includes(THUMB) && !all.includes(O.pack(who(1, 0.2))));
});
test('another face: nothing is sent, and the owner goes on waiting', async () => {
  const rt = router(), me = owner(rt), t = phone(rt, await me.link(), { loadPrinter: async () => async () => who(2) }); await t.ui.opened; t.agree(); await t.check();
  assert.match(t.say(), /does not look like/); assert.ok(!rt.row.answer); await me.c.run(3100); await settle(); assert.notStrictEqual(me.said.at(-1).s, 'yes');
});
test('no head move, cancel, or leaving the page: no answer, and the camera is off', async () => {
  const rt = router(), link = await owner(rt).link();
  let t = phone(rt, link); await t.ui.opened; t.agree(); t.q('.rmk-av-fargo').click(); await tick(); await t.c.run(40000); await settle(); assert.ok(!rt.row.answer); assert.strictEqual(t.cam.live(), 0);
  t = phone(rt, link); await t.ui.opened; t.agree(); t.q('.rmk-av-fargo').click(); await tick(); await t.c.run(300); assert.ok(t.cam.live() > 0); t.q('.rmk-av-cancel').click(); await t.c.run(3000); assert.strictEqual(t.cam.live(), 0); assert.strictEqual(t.q('.rmk-av-fargo').disabled, false);
  t = phone(rt, link); await t.ui.opened; t.agree(); t.q('.rmk-av-fargo').click(); await tick(); await t.c.run(300); t.win.dispatchEvent(new t.win.Event('pagehide')); await t.c.run(3000); assert.strictEqual(t.cam.live(), 0); assert.ok(!rt.row.answer);
  let go; t = phone(rt, link, { loadPrinter: () => new Promise((r) => { go = r; }) }); await t.ui.opened; t.agree(); t.q('.rmk-av-fargo').click(); await tick(); t.win.dispatchEvent(new t.win.Event('pagehide')); go(async () => who(1)); await tick(); assert.strictEqual(t.cam.asked.length, 0);
});
test('switch camera on the borrowed phone', async () => {
  const rt = router(), t = phone(rt, await owner(rt).link()); await t.ui.opened; t.agree(); t.q('.rmk-av-fargo').click(); await tick(); await t.c.run(300); t.q('.rmk-av-flip').click(); await t.c.run(300);
  assert.deepStrictEqual(t.cam.asked[1].video.facingMode, { ideal: 'environment' }); assert.strictEqual(t.cam.live(), 2, 'one camera: the pretend one has two tracks');
});
test('a used, wrong or cut link, and a note that was changed on the way', async () => {
  const rt = router(), me = owner(rt), link = await me.link();
  for (const bad of [link.slice(0, -3), link.replace('workers.dev', 'evil.com'), link.replace('&t=T', '&t='), 'x#']) { const n = rt.sent.length, t = phone(rt, bad); await t.ui.opened; assert.match(t.say(), /not complete/); assert.strictEqual(rt.sent.length, n); }
  const last = link.at(-2), other = phone(rt, link.slice(0, -2) + (last === 'A' ? 'B' : 'A') + link.at(-1)); await other.ui.opened; assert.strictEqual(other.say(), O.GONE); assert.strictEqual(other.q('.rmk-av-farask').hidden, true);
  rt.row.answer = rt.row.hello; await me.c.run(3100); await settle(); assert.strictEqual(me.said.at(-1).s, 'gone', 'the first note sent back is not a yes'); 
  const t = phone(rt, link); await t.ui.opened; assert.strictEqual(t.say(), O.GONE);
});
test('a yes without the key is never believed', async () => {
  const rt = router(), me = owner(rt); await me.link(); rt.row.answer = await O.seal(O.newKey(), 'answer', { same: true }); await me.c.run(3100); await settle(); assert.strictEqual(me.said.at(-1).s, 'gone');
  const r2 = router(), two = owner(r2), key = (await two.link()).slice(-22); r2.row.answer = await O.seal(key, 'answer', { same: 'true' }); await two.c.run(3100); await settle(); assert.strictEqual(two.said.at(-1).s, 'gone');
});
test('10 minutes, a stop, an old router, and a lost connection', async () => {
  let rt = router(), me = owner(rt); await me.link(); for (let i = 0; i < 205; i++) { await me.c.run(3000); await tick(4); } assert.match(me.said.at(-1).text, /10 minutes/); assert.strictEqual(rt.row, null);
  rt = router(); me = owner(rt); await me.link(); me.a.end(); await settle(); assert.strictEqual(rt.row, null);
  rt = router(); me = owner(rt); me.a.end(); await settle(); assert.strictEqual(rt.row, null); assert.strictEqual(me.said.length, 0);
  rt = router(); rt.api = async () => { throw Object.assign(new Error('not_found'), { status: 404 }); }; me = owner(rt); await settle(); assert.strictEqual(me.said[0].text, O.OLD);
  rt = router(); me = owner(rt); const t = phone(rt, await me.link()); await t.ui.opened; t.agree(); rt.down = 1; await t.check(); assert.ok(!rt.row.answer); await t.c.run(2100); await settle(); assert.ok(rt.row.answer); assert.match(t.say(), /Yes, it is you/);
});
