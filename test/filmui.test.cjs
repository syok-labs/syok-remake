const { test } = require('node:test');
const assert = require('node:assert');
const { JSDOM } = require('jsdom');
const F = require('../src/film.js'), UI = require('../src/filmui.js'), O = require('../src/orders.js'), R = require('../src/linkreader.js');
const plan = { title: 'Fruit', look: 'pop', pictures: [{ name: 'durian', draw: 'green' }], scenes: [{ kind: 'title', seconds: 3, say: 'Hi "you" <b>', big: 'Guess' }, { kind: 'question', seconds: 4, say: 'Spiky', big: 'One?', picture: 0 }, { kind: 'reveal', seconds: 3, say: 'Yes', big: 'Durian', picture: 0 }] };
const wait = () => new Promise((r) => setTimeout(r, 15));
function rig(o) {
  o = o || {}; const dom = new JSDOM('<body><input id="l"><p id="s" hidden></p><div id="h"></div></body>'); global.document = dom.window.document;
  global.URL.createObjectURL = () => 'blob:x'; global.URL.revokeObjectURL = () => {}; dom.window.HTMLMediaElement.prototype.pause = () => {};
  const calls = [], saved = [], videos = [];
  const api = async (p, x) => { const b = x && x.body ? JSON.parse(x.body) : {}; calls.push({ p, b, h: (x && x.headers) || {} }); if (o.api) { const r = await o.api(p, b, calls); if (r !== undefined) return r; }
    if (p === '/v1/chat') return { text: JSON.stringify(plan) }; if (p === '/v1/keys/free-only') { if (o.oldRouter) { const e = new Error('Not found'); e.status = 404; throw e; } return { ok: true, chat: true, pictures: !o.noPics }; } if (p === '/v1/media') return { url: 'data:image/png;base64,QUJD' }; if (/remake\/read/.test(p)) return { ok: true, title: 'Orig', author: 'A' }; return {}; };
  const make = { SIZES: { '9:16': [1080, 1920], '16:9': [1920, 1080] }, NOT_ABLE: 'This browser cannot make the video.', canMake: async () => (o.cannot ? null : {}), preparePicture: async () => { if (o.badPic) throw new Error('x'); return { w: 1, h: 1 }; }, makeVideo: async (f, pics) => { make.got = { f: JSON.parse(JSON.stringify(f)), pics }; return { blob: { size: 5 }, hasSound: true }; } };
  global.document.createElement = ((c) => function (t) { const e = c.call(dom.window.document, t); if (t === 'canvas') { e.getContext = () => ({ fillRect() {}, drawImage() {} }); e.toDataURL = () => 'data:image/jpeg;base64,QUJD'; } return e; })(dom.window.document.createElement);
  const ui = UI.mount(dom.window.document.getElementById('h'), { api, link: dom.window.document.getElementById('l'), status: dom.window.document.getElementById('s'), reader: R, film: F, make, muxer: {}, langs: ['English'], orders: O, saveOrder: o.saveOrder || (async (x) => { saved.push(x); return x; }), saveVideo: o.saveVideo || (async (id) => { videos.push(id); return { fid: 'v1', url: 'https://s.test/v', size: 5 }; }), dropVideo: async () => {} });
  const q = (s) => dom.window.document.querySelector(s); return { q, ui, calls, saved, videos, make, step: () => q('[data-step]:not([hidden])').getAttribute('data-step'), status: () => q('#s').textContent };
}
test('nothing runs on opening; every AI call is free-only and every picture call is freeOnly', async () => {
  const t = rig(); await wait(); assert.strictEqual(t.calls.length, 0);
  t.q('#l').value = 'https://www.youtube.com/shorts/Dk46yv5j2WU'; t.q('.rmk-fwrite').click(); await wait();
  assert.strictEqual(t.step(), '2'); t.q('.rmk-fmake').click(); await wait(); await wait(); assert.strictEqual(t.step(), '3');
  for (const c of t.calls.filter((x) => x.p === '/v1/chat')) { assert.strictEqual(c.h['X-Syok-Mode'], 'free'); assert.strictEqual(c.h['X-Syok-Ceiling'], 'free'); }
  assert.strictEqual(t.calls[0].p, '/v1/keys/free-only'); for (const c of t.calls.filter((x) => x.p === '/v1/media' && x.b.prompt)) { assert.strictEqual(c.b.freeOnly, true); assert.strictEqual(c.b.kind, 'image'); }
  assert.deepStrictEqual([...new Set(t.calls.map((x) => x.p))].sort(), ['/v1/chat', '/v1/effects/remake/read', '/v1/keys/free-only', '/v1/media']);
  assert.strictEqual(t.q('#s').hidden, false); assert.match(t.status(), /Only free plans were used/); assert.match(t.status(), /Saved under All tasks/); assert.strictEqual(t.saved.at(-1).status, 'made'); assert.strictEqual(t.saved.at(-1).video.fid, 'v1'); assert.strictEqual(new Set(t.saved.map((x) => x.id)).size, 1);
});
test('edited words are what the video uses, and AI text is never treated as markup', async () => {
  const t = rig(); t.q('.rmk-fchange').value = 'a fruit quiz please'; t.q('.rmk-fwrite').click(); await wait();
  assert.strictEqual(t.calls.filter((c) => /remake\/read/.test(c.p)).length, 0); assert.strictEqual(t.q('.rmk-frows b'), null);
  t.q('[data-k="big"][data-i="0"]').value = 'New words'; t.q('.rmk-fmake').click(); await wait(); await wait(); assert.strictEqual(t.make.got.f.scenes[0].big, 'New words');
});
test('a link that cannot be read asks for a description and never for a key; with one it goes on', async () => {
  const t = rig(); t.q('#l').value = 'https://x.com/a/status/1'; t.q('.rmk-fwrite').click(); await wait();
  assert.strictEqual(t.step(), '1'); assert.ok(!t.calls.some((c) => c.p === '/v1/chat')); assert.match(t.status(), /Describe the video/); assert.ok(!/key|Apify/.test(t.status()));
  t.q('.rmk-fchange').value = 'a quiz about fruits'; t.q('.rmk-fwrite').click(); await wait(); assert.strictEqual(t.step(), '2'); assert.match(t.status(), /uses only your description/);
});
test('empty form, a refused AI call (asked once) and a bad reply (asked twice) all end in plain words with the form usable', async () => {
  let t = rig(); t.q('.rmk-fwrite').click(); await wait(); assert.strictEqual(t.calls.length, 0);
  t = rig({ api: (p) => { if (p === '/v1/chat') { const e = new Error('Daily limit'); e.status = 429; throw e; } } }); t.q('.rmk-fchange').value = 'a quiz about fruits'; t.q('.rmk-fwrite').click(); await wait();
  assert.strictEqual(t.calls.filter((c) => c.p === '/v1/chat').length, 1); assert.match(t.status(), /Daily limit.*Nothing was charged/); assert.strictEqual(t.q('.rmk-fwrite').disabled, false);
  t = rig({ api: (p) => (p === '/v1/chat' ? { text: 'no' } : undefined) }); t.q('.rmk-fchange').value = 'a quiz about fruits'; t.q('.rmk-fwrite').click(); await wait(); assert.strictEqual(t.calls.filter((c) => c.p === '/v1/chat').length, 2); assert.strictEqual(t.step(), '1');
});
test('a browser that cannot make videos is told before any picture is asked for', async () => {
  const t = rig({ cannot: true }); t.q('.rmk-fchange').value = 'a quiz about fruits'; t.q('.rmk-fwrite').click(); await wait(); t.q('.rmk-fmake').click(); await wait();
  assert.strictEqual(t.calls.filter((c) => c.p === '/v1/media').length, 0); assert.match(t.status(), /cannot make the video/); assert.strictEqual(t.step(), '2');
});
test('missing pictures are admitted, and a failed save says to download', async () => {
  const t = rig({ badPic: true, saveVideo: async () => { throw new Error('Storage full.'); } }); t.q('.rmk-fchange').value = 'a quiz about fruits'; t.q('.rmk-fwrite').click(); await wait(); t.q('.rmk-fmake').click(); await wait(); await wait();
  assert.strictEqual(t.step(), '3'); assert.match(t.status(), /1 of 1 pictures could not be made/); assert.match(t.status(), /Storage full.*download it/); assert.strictEqual(new Set(t.calls.filter((c) => c.p === '/v1/media').map((c) => c.b.prompt)).size, 3, 'three different requests: the same one would bring the same picture'); assert.ok(t.calls.filter((c) => c.p === '/v1/media').every((c) => c.b.freeOnly === true && /no people/.test(c.b.prompt)));
});
test('a saved film opens again with its words and pictures, without a new picture call', async () => {
  const t = rig(); t.q('.rmk-fchange').value = 'a quiz about fruits'; t.q('.rmk-fwrite').click(); await wait(); t.q('.rmk-fmake').click(); await wait(); await wait();
  const o = O.parse(JSON.stringify(t.saved.at(-1))); assert.ok(o); const t2 = rig(); assert.strictEqual(t2.ui.open(o), true); assert.strictEqual(t2.step(), '2'); t2.q('.rmk-fmake').click(); await wait(); await wait();
  assert.strictEqual(t2.step(), '3'); assert.strictEqual(t2.calls.length, 0); assert.strictEqual(t2.saved.at(-1).id, o.id);
});
test('an old or shared router (which cannot promise free) gets NO chat and NO picture request', async () => {
  const t = rig({ oldRouter: true }); t.q('.rmk-fchange').value = 'a quiz about fruits'; t.q('.rmk-fwrite').click(); await wait();
  assert.deepStrictEqual(t.calls.map((c) => c.p), ['/v1/keys/free-only']); assert.strictEqual(t.step(), '1'); assert.match(t.status(), /nothing was sent/); assert.strictEqual(t.q('.rmk-fwrite').disabled, false);
});
test('a plan without pictures still makes the film, asks for no picture, and says why', async () => {
  const t = rig({ noPics: true }); t.q('.rmk-fchange').value = 'a quiz about fruits'; t.q('.rmk-fwrite').click(); await wait(); t.q('.rmk-fmake').click(); await wait(); await wait();
  assert.strictEqual(t.calls.filter((c) => c.p === '/v1/media').length, 0); assert.strictEqual(t.step(), '3'); assert.match(t.status(), /not part of your Syok plan/);
});
test('when saving the entry fails, it says to download instead of claiming it is saved', async () => {
  const t = rig({ saveOrder: async () => null }); t.q('.rmk-fchange').value = 'a quiz about fruits'; t.q('.rmk-fwrite').click(); await wait(); t.q('.rmk-fmake').click(); await wait(); await wait();
  assert.ok(!/Saved under/.test(t.status())); assert.match(t.status(), /please download it/);
});
