const { test } = require('node:test');
const assert = require('node:assert');
const { JSDOM } = require('jsdom');
const F = require('../src/film.js'), UI = require('../src/filmui.js'), O = require('../src/orders.js'), R = require('../src/linkreader.js'), V = require('../src/filmvoice.js');
const plan = { title: 'Fruit', look: 'pop', pictures: [{ name: 'durian', draw: 'green' }], scenes: [{ kind: 'title', seconds: 3, say: 'Hi "you" <b>', big: 'Guess' }, { kind: 'question', seconds: 4, say: 'Spiky', big: 'One?', picture: 0 }, { kind: 'reveal', seconds: 3, say: 'Yes', big: 'Durian', picture: 0 }] };
const wait = () => new Promise((r) => setTimeout(r, 15));
function rig(o) {
  o = o || {}; const dom = new JSDOM('<body><input id="l"><p id="s" hidden></p><div id="h"></div></body>'); global.document = dom.window.document;
  global.URL.createObjectURL = () => 'blob:x'; global.URL.revokeObjectURL = () => {}; dom.window.HTMLMediaElement.prototype.pause = () => {};
  const calls = [], saved = [], videos = [], wishes = [], dropped = [];
  const api = async (p, x) => { const b = x && x.body ? JSON.parse(x.body) : {}; if (p === '/v1/chat' && 'wish' in JSON.parse(b.messages[1].content)) { wishes.push({ b, h: x.headers }); return o.wish ? o.wish(b) : { text: 'no' }; } calls.push({ p, b, h: (x && x.headers) || {} }); if (o.api) { const r = await o.api(p, b, calls); if (r !== undefined) return r; }
    if (p === '/v1/chat') { const want = (JSON.parse(b.messages[1].content).build || []).length, full = JSON.parse(JSON.stringify(plan)); while (full.scenes.length < want) full.scenes.splice(1, 0, { kind: 'fact', seconds: 3, say: 'More', big: 'More' }); return { text: JSON.stringify(full) }; } // like a real AI: one scene for each that was asked
     if (p === '/v1/keys/free-only') { if (o.oldRouter) { const e = new Error('Not found'); e.status = 404; throw e; } return { ok: true, chat: true, pictures: !o.noPics, ...(o.voices && !o.noVoiceFlag ? { voices: true } : {}) }; } if (p === '/v1/voice/sources' && o.voices) return o.voices; if (p === '/v1/voice/say') return { source: 'gemini', label: 'Google Gemini', free: true, joined: false, clips: b.lines.map(() => 'data:audio/wav;base64,QUJD'), attempts: [], ...(o.said || {}) }; if (p === '/v1/media') return { url: 'data:image/png;base64,QUJD' }; if (/remake\/read/.test(p)) return { ok: true, title: 'Orig', author: 'A' }; if (/remake\/watch/.test(p)) { if (o.notes) return { ok: true, notes: o.notes }; const e = new Error(o.watchError || 'Not found'); e.status = o.watchError ? 429 : 404; throw e; } return {}; };
  const make = { SIZES: { '9:16': [1080, 1920], '16:9': [1920, 1080] }, NOT_ABLE: 'This browser cannot make the video.', canMake: async () => (o.cannot ? null : {}), preparePlace: async () => ({ w: 1, h: 1, image: {} }), preparePicture: async () => { if (o.badPic) throw new Error('x'); return o.pic ? o.pic() : { w: 1, h: 1 }; }, canSound: async () => !o.mute, decodeSound: async (b) => { if (b === 'bad') throw new Error('x'); const d = new Float32Array(48000 * (o.voiceSeconds || 1)).fill(0.3); return { sampleRate: 48000, numberOfChannels: 1, duration: d.length / 48000, getChannelData: () => d }; }, makeVideo: async (f, pics, dd) => { make.got = { f: JSON.parse(JSON.stringify(f)), pics, voice: dd.voice }; return { blob: { size: 5 }, hasSound: true, poster: make.poster }; } };
  global.document.createElement = ((c) => function (t) { const e = c.call(dom.window.document, t); if (t === 'canvas') { e.getContext = () => ({ fillRect() {}, drawImage() {} }); e.toDataURL = () => 'data:image/jpeg;base64,QUJD'; } return e; })(dom.window.document.createElement);
  const ui = UI.mount(dom.window.document.getElementById('h'), { api, link: dom.window.document.getElementById('l'), status: dom.window.document.getElementById('s'), reader: R, film: F, make, muxer: {}, pause: 1, voice: o.voices ? V : undefined, fetch: async () => ({ arrayBuffer: async () => 'bytes' }), langs: ['English', 'Bahasa Melayu'], orders: O, saveOrder: o.saveOrder || (async (x) => { saved.push(x); return x; }), saveVideo: o.saveVideo || (async (id) => { videos.push(id); return { fid: 'v1', url: 'https://s.test/v', size: 5 }; }), dropVideo: async (f) => { dropped.push(f); } });
  const q = (s) => dom.window.document.querySelector(s); return { q, ui, wishes, dropped, calls, saved, videos, make, step: () => q('[data-step]:not([hidden])').getAttribute('data-step'), status: () => q('#s').textContent };
}
test('nothing runs on opening; every AI call is free-only and every picture call is freeOnly', async () => {
  const t = rig(); await wait(); assert.strictEqual(t.calls.length, 0);
  t.q('#l').value = 'https://www.youtube.com/shorts/Dk46yv5j2WU'; t.q('.rmk-fwrite').click(); await wait();
  assert.strictEqual(t.step(), '2'); t.q('.rmk-fmake').click(); await wait(); await wait(); assert.strictEqual(t.step(), '3');
  for (const c of t.calls.filter((x) => x.p === '/v1/chat')) { assert.strictEqual(c.h['X-Syok-Mode'], 'free'); assert.strictEqual(c.h['X-Syok-Ceiling'], 'free'); }
  assert.strictEqual(t.calls[0].p, '/v1/keys/free-only'); for (const c of t.calls.filter((x) => x.p === '/v1/media' && x.b.prompt)) { assert.strictEqual(c.b.freeOnly, true); assert.strictEqual(c.b.kind, 'image'); }
  assert.deepStrictEqual([...new Set(t.calls.map((x) => x.p))].sort(), ['/v1/chat', '/v1/effects/remake/read', '/v1/effects/remake/watch', '/v1/keys/free-only', '/v1/media']);
  assert.strictEqual(t.q('#s').hidden, false); assert.match(t.status(), /Only free plans were used/); assert.match(t.status(), /Saved under All tasks/); assert.strictEqual(t.saved.at(-1).status, 'made'); assert.strictEqual(t.saved.at(-1).video.fid, 'v1'); assert.strictEqual(new Set(t.saved.map((x) => x.id)).size, 1);
  assert.strictEqual(t.ui.unsaved(), false, 'the video is in storage: leaving loses nothing');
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
  assert.strictEqual(t.step(), '3'); assert.match(t.status(), /1 of 1 pictures could not be made/); assert.match(t.status(), /Storage full.*download it/); assert.strictEqual(t.ui.unsaved(), true, 'leaving now would lose the video'); t.q('.rmk-fdown').click(); assert.strictEqual(t.ui.unsaved(), false); assert.strictEqual(new Set(t.calls.filter((c) => c.p === '/v1/media').map((c) => c.b.prompt)).size, 3, 'three different requests: the same one would bring the same picture'); assert.ok(t.calls.filter((c) => c.p === '/v1/media').every((c) => c.b.freeOnly === true && /no people/.test(c.b.prompt)));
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
const GEM = { id: 'gemini', label: 'Google Gemini', free: true, connected: true, voices: [{ id: 'Kore', name: 'Kore (firm)' }] }, BUILT = { id: 'builtin', label: 'Built-in', free: true, connected: true, langs: ['en'] }, SM = { id: 'speechma', label: 'Speechma', free: false, connected: true };
const all = { autoFree: ['gemini', 'builtin'], sources: [GEM, BUILT, SM, { id: 'fish', connected: false }] };
const go = async (t) => { t.q('.rmk-fchange').value = 'a quiz about fruits'; t.q('.rmk-fwrite').click(); await wait(); await wait(); }, mk = async (t) => { t.q('.rmk-fmake').click(); for (let i = 0; i < 6; i++) await wait(); };
const pick = (t, v) => { const s = t.q('.rmk-fvoice'); s.value = v; assert.strictEqual(s.value, v); s.dispatchEvent(new (t.q('body').ownerDocument.defaultView.Event)('change')); };
test('voice: the free voice is chosen by itself, asked once for the whole film, freeOnly, and again only when the words change', async () => {
  const t = rig({ voices: all, voiceSeconds: 9 }); await go(t); assert.strictEqual(t.q('.rmk-fvoice').value, 'auto'); assert.match(t.q('.rmk-fvnote').textContent, /Google.*EU/);
  await mk(t); const s = () => t.calls.filter((c) => c.p === '/v1/voice/say'); assert.strictEqual(s().length, 1); assert.deepStrictEqual([s()[0].b.freeOnly, s()[0].b.source, s()[0].b.lines.length], [true, 'auto', 3]);
  assert.strictEqual(t.make.got.voice.length, 3); assert.ok(t.make.got.f.seconds > 27, 'the film grew to fit 9 s sentences'); assert.match(t.q('.rmk-finfo').textContent, /with voice and music/); assert.match(t.status(), /Only free plans were used\. Voice: Google Gemini/);
  t.q('.rmk-fredo').click(); for (let i = 0; i < 6; i++) await wait(); assert.strictEqual(s().length, 1, 'another look does not use up the daily free voices');
  t.q('.rmk-fwords').click(); t.q('[data-k="say"][data-i="0"]').value = 'Other words'; await mk(t); assert.strictEqual(s().length, 2);
});
test('voice: a paid one is used only when picked, and the status says so; a voice that is not free is refused for a free choice', async () => {
  let t = rig({ voices: all, said: { source: 'speechma', label: 'Speechma', free: false } }); await go(t); pick(t, 'speechma'); assert.match(t.q('.rmk-fvnote').textContent, /paid Speechma plan/); await mk(t);
  assert.strictEqual(t.calls.find((c) => c.p === '/v1/voice/say').b.freeOnly, false); assert.match(t.status(), /used your paid plan/); assert.ok(!/Only free plans were used/.test(t.status()));
  t = rig({ voices: all, said: { free: false } }); await go(t); await mk(t); assert.strictEqual(t.step(), '3'); assert.strictEqual(t.make.got.voice.length, 0); assert.match(t.status(), /No voice this time/);
});
test('voice: no voice, a router without voices and a failing voice still give a video', async () => {
  let t = rig({ voices: all }); await go(t); pick(t, 'none'); await mk(t); assert.ok(!t.calls.some((c) => c.p === '/v1/voice/say')); assert.match(t.q('.rmk-finfo').textContent, /with music/);
  t = rig({ voices: { autoFree: [], sources: [{ id: 'gemini', connected: false }] } }); await go(t); assert.deepStrictEqual([...t.q('.rmk-fvoice').options].map((x) => x.value), ['none', 'file']); assert.match(t.q('.rmk-fvnote').textContent, /connect Google Gemini/);
  t = rig({ voices: all, mute: true }); await go(t); await mk(t); assert.ok(!t.calls.some((c) => c.p === '/v1/voice/say'), 'no free request is used up for nothing'); assert.match(t.status(), /cannot add sound/);
  t = rig({ voices: all, noVoiceFlag: true }); await go(t); await mk(t); assert.ok(!t.calls.some((c) => c.p === '/v1/voice/say')); assert.match(t.status(), /needs its update/); assert.strictEqual(t.step(), '3');
  t = rig({ voices: { autoFree: ['builtin'], sources: [BUILT] } }); t.q('.rmk-flang').value = 'Bahasa Melayu'; await go(t); assert.strictEqual(t.q('.rmk-fvoice').value, 'none', 'the built-in voice does not speak Malay');
});
test('voice: my own file is asked for before any picture is drawn, never sent anywhere, and the film grows to it', async () => {
  const t = rig({ voices: all, voiceSeconds: 40 }); await go(t); pick(t, 'file'); assert.strictEqual(t.q('.rmk-fsound').hidden, false); await mk(t);
  assert.match(t.status(), /Choose your sound file/); assert.ok(!t.calls.some((c) => c.p === '/v1/media'));
  Object.defineProperty(t.q('.rmk-fsound'), 'files', { value: [{ size: 10, arrayBuffer: async () => 'ok' }] }); await mk(t);
  assert.strictEqual(t.make.got.f.seconds, 41); assert.strictEqual(t.make.got.voice.length, 1); assert.ok(!t.calls.some((c) => c.p === '/v1/voice/say'));
});
test('voice: Stop while the pictures are drawn also stops the voice request', async () => {
  let let_go; const t = rig({ voices: all, api: (p) => (p === '/v1/media' ? new Promise((r) => { let_go = () => r({ url: 'data:image/png;base64,QUJD' }); }) : undefined) }); await go(t); t.q('.rmk-fmake').click(); await wait(); t.q('.rmk-fstop').click(); let_go(); await wait(); await wait();
  assert.ok(!t.calls.some((c) => c.p === '/v1/voice/say')); assert.match(t.status(), /Stopped/);
});
test('phone: the message and the next step are brought on to the screen, and the player has a picture before play', async () => {
  const t = rig(), seen = [], w = t.q('body').ownerDocument.defaultView; w.Element.prototype.scrollIntoView = function (o) { seen.push(this.className.split(' ')[0] + ':' + o.block); };
  t.q('#s').className = 'status'; t.q('.rmk-fwrite').click(); await wait(); assert.deepStrictEqual(seen, ['status:nearest'], 'an empty form: the reason is shown');
  t.q('.rmk-fchange').value = 'a quiz about fruits'; t.q('.rmk-fwrite').click(); await wait(); assert.strictEqual(seen.at(-1), 'rmk-fsteps:nearest', 'the words start at the top, not at the last one');
  t.make.poster = 'data:image/jpeg;base64,QUJD'; t.q('.rmk-fmake').click(); await wait(); await wait(); assert.strictEqual(t.step(), '3'); assert.strictEqual(seen.at(-1), 'rmk-fsteps:nearest'); assert.strictEqual(t.q('.rmk-fvideo').getAttribute('poster'), 'data:image/jpeg;base64,QUJD');
});
test('phone: the screen stays on while the video is made, again after coming back, and is let go at the end', async () => {
  let finish; const t = rig(), d = t.q('body').ownerDocument, log = []; let hidden = false; Object.defineProperty(d, 'hidden', { get: () => hidden, configurable: true });
  Object.defineProperty(d.defaultView.navigator, 'wakeLock', { value: { request: async (k) => { log.push('on ' + k); return { release: async () => { log.push('off'); } }; } }, configurable: true });
  const see = (h) => { hidden = h; d.dispatchEvent(new d.defaultView.Event('visibilitychange')); };
  await go(t); assert.deepStrictEqual(log, [], 'nothing before the video is being made');
  const real = t.make.makeVideo; t.make.makeVideo = (...a) => new Promise((ok, bad) => { finish = (e) => (e ? bad(e) : real(...a).then(ok, bad)); });
  t.q('.rmk-fmake').click(); await wait(); await wait(); assert.deepStrictEqual(log, ['on screen']);
  see(true); see(false); await wait(); assert.deepStrictEqual(log, ['on screen', 'on screen']);
  finish(new Error('Codec reclaimed')); await wait(); await wait(); assert.strictEqual(log.at(-1), 'off'); assert.match(t.status(), /stopped because this page was left.*Codec reclaimed/); assert.strictEqual(t.q('.rmk-fmake').disabled, false);
  const n = log.length; see(true); see(false); await wait(); assert.strictEqual(log.length, n, 'not asked again after it is over');
  t.q('.rmk-fmake').click(); await wait(); await wait(); finish(new Error('Something else')); await wait(); await wait(); assert.strictEqual(t.status(), 'Something else', 'an ordinary problem is not blamed on leaving the page');
});
test('an AI that asks a question back is told not to and asked once more; a slow one is given up and asked once more, then plain words', async () => {
  const t = rig({ api: (p, b, calls) => { if (p === '/v1/chat' && calls.filter((c) => c.p === p).length === 1) return { text: 'Do you want all three drinks or only two?' }; } });
  await go(t); assert.strictEqual(t.step(), '2'); assert.match(t.calls.filter((c) => c.p === '/v1/chat')[1].b.messages[0].content, /Do not ask anything\./);
  const o = { change: 'a quiz about fruits', seconds: 15, wait: [10, 10] }; let n = 0, slow = 0; const signals = [];
  const film = await UI.writePlan((p, x) => { signals.push(x.signal); return ++n === 1 ? new Promise(() => {}) : Promise.resolve({ text: JSON.stringify(plan) }); }, F, o, () => slow++);
  assert.ok(film.scenes.length); assert.deepStrictEqual([n, slow, signals[0].aborted, signals[1].aborted], [2, 1, true, false], 'the first request is cancelled, the second is used');
  n = 0; await assert.rejects(UI.writePlan(() => { n++; return new Promise(() => {}); }, F, o), /took too long.*try again/); assert.strictEqual(n, 2);
  n = 0; await assert.rejects(UI.writePlan(() => { n++; const e = new Error('Daily limit'); e.status = 429; return Promise.reject(e); }, F, o), /Daily limit/); assert.strictEqual(n, 1);
});
const NOTES = { seconds: 40, format: 'guessing game <b>', hook: 'things go wrong', pattern: 'two rounds', pace: 'fast', tone: 'playful', ending: 'a cheer', scenes: [{ from: 0, to: 4, role: 'hook', what: 'fails to sort' }, { from: 4, to: 24, role: 'question', what: 'asks where it goes' }, { from: 24, to: 40, role: 'answer', what: 'puts it right' }] };
const sent = (t) => t.calls.filter((c) => c.p === '/v1/chat').map((c) => JSON.parse(c.b.messages[1].content)).filter((d) => !d.plan); // without the second looks
test('a YouTube link is watched first: its build and timing are followed, it is said, and Write again does not watch twice', async () => {
  const t = rig({ notes: NOTES }); t.q('#l').value = 'https://www.youtube.com/shorts/Dk46yv5j2WU?si=x'; t.q('.rmk-fwrite').click(); assert.match(t.status(), /Gemini is watching/); await wait();
  assert.strictEqual(t.step(), '2'); const w = t.calls.filter((c) => /remake\/watch/.test(c.p)); assert.deepStrictEqual(w.map((c) => c.b), [{ link: 'https://www.youtube.com/shorts/Dk46yv5j2WU' }]);
  assert.ok(t.calls.findIndex((c) => /watch/.test(c.p)) > t.calls.findIndex((c) => /free-only/.test(c.p)), 'nothing before the free promise');
  const d = sent(t)[0]; assert.deepStrictEqual([d.original.format, d.build.length], ['guessing game', 8]); // auto length: 40 s is nearest to 45 s, which needs 8 scenes
  t.q('.rmk-flen').value = '15'; t.q('.rmk-fagain').click(); await wait(); assert.strictEqual(t.calls.filter((c) => /remake\/watch/.test(c.p)).length, 1);
  assert.deepStrictEqual(sent(t)[1].build.map((b) => b.kind), ['title', 'question', 'reveal']); assert.strictEqual(t.q('.rmk-fsrc').hidden, false);
  assert.match(t.q('.rmk-fsrc').textContent, /guessing game <b>, 3 parts in 40 s\): yours has 3 parts in 15 s/); assert.strictEqual(t.q('.rmk-fsrc b'), null, 'shown as words, never as a page');
  assert.deepStrictEqual([...t.q('.rmk-frows').querySelectorAll('.rmk-ftime')].map((e) => e.textContent), ['0:00 to 0:02', '0:02 to 0:09', '0:09 to 0:15']);
});
test('a video that cannot be watched is still remade from its title, with the reason; an older router says what to do', async () => {
  let t = rig({ watchError: 'Your free Google Gemini share is used up for now.' }); t.q('#l').value = 'https://youtu.be/Dk46yv5j2WU'; t.q('.rmk-fwrite').click(); await wait();
  assert.strictEqual(t.step(), '2'); assert.match(t.status(), /built could not be read, so this follows only its title\. Your free Google Gemini share is used up/); assert.strictEqual(t.q('.rmk-fsrc').hidden, true); assert.strictEqual(sent(t)[0].build, undefined); assert.strictEqual(sent(t)[0].original_title, 'Orig');
  t = rig(); t.q('#l').value = 'https://youtu.be/Dk46yv5j2WU'; t.q('.rmk-fwrite').click(); await wait(); assert.match(t.status(), /open the Syok app once/); assert.strictEqual(t.step(), '2');
  t = rig({ notes: { scenes: 'x' } }); t.q('#l').value = 'https://youtu.be/Dk46yv5j2WU'; t.q('.rmk-fwrite').click(); await wait(); assert.strictEqual(t.step(), '2'); assert.match(t.status(), /only its title/);
  t = rig({ notes: NOTES }); t.q('#l').value = 'https://www.tiktok.com/@a/video/1'; t.q('.rmk-fchange').value = 'a quiz about fruits'; t.q('.rmk-fwrite').click(); await wait(); assert.ok(!t.calls.some((c) => /watch/.test(c.p)), 'only YouTube can be watched'); assert.strictEqual(sent(t)[0].build, undefined);
});
test('a busy picture maker is asked for the same picture again; a picture that cannot be used is asked for in other words', async () => {
  let n = 0, t = rig({ api: (p) => { if (p === '/v1/media' && ++n < 3) { const e = new Error('all_providers_failed'); e.status = 502; throw e; } } });
  t.q('.rmk-fchange').value = 'a quiz about fruits'; t.q('.rmk-fwrite').click(); await wait(); t.q('.rmk-fmake').click(); await wait(); await wait(); await wait();
  const asked = (x) => x.calls.filter((c) => c.p === '/v1/media').map((c) => c.b.prompt); assert.strictEqual(asked(t).length, 3); assert.strictEqual(new Set(asked(t)).size, 1); assert.doesNotMatch(t.status(), /could not be made/);
  t = rig({ badPic: true }); t.q('.rmk-fchange').value = 'a quiz about fruits'; t.q('.rmk-fwrite').click(); await wait(); t.q('.rmk-fmake').click(); await wait(); await wait(); assert.strictEqual(new Set(asked(t)).size, 3); assert.match(t.status(), /could not be made/);
});
test('a picture on a murky background is asked for once more, still free, and kept only when nothing better comes', async () => {
  const go = async (o) => { const t = rig(o); t.q('.rmk-fchange').value = 'a quiz about fruits'; t.q('.rmk-fwrite').click(); await wait(); t.q('.rmk-fmake').click(); await wait(); await wait(); await wait(); const m = t.calls.filter((c) => c.p === '/v1/media').map((c) => c.b); assert.ok(m.every((b) => b.freeOnly === true)); return { t, asked: m.map((b) => b.prompt), got: t.make.got.pics.filter(Boolean) }; };
  let n = 0, r = await go({ pic: () => ({ w: 1, h: 1, murky: ++n === 1, n }) }); // the second one is fine
  assert.strictEqual(r.asked.length, 2); assert.match(r.asked[1], /^Bright colourful cartoon sticker of a single /); assert.strictEqual(r.got[0].n, 2);
  n = 0; r = await go({ pic: () => ({ w: 1, h: 1, murky: true, n: ++n }) }); assert.strictEqual(r.asked.length, 2, 'only once more'); assert.strictEqual(r.got.length, 1);
  n = 0; r = await go({ pic: () => { if (++n > 1) throw new Error('x'); return { w: 1, h: 1, murky: true, n }; } }); assert.strictEqual(r.asked.length, 3); assert.strictEqual(r.got[0].n, 1, 'the first one is used after all'); assert.doesNotMatch(r.t.status(), /could not be made/);
});
test('refused words are not repeated: other words at once, without waiting, up to four; still free', async () => {
  const no = () => { const e = new Error("Couldn't make the image"); e.status = 502; e.data = { attempts: [{ provider: 'pollinations', outcome: 'failed', detail: 'Pollinations answered HTTP 402' }, { provider: 'builtin', outcome: 'failed', detail: '8007: Input prompt contains NSFW content.' }] }; return e; };
  const go = async (o) => { const t = rig({ pause: 60000, ...o }); t.q('.rmk-fchange').value = 'a quiz about fruits'; t.q('.rmk-fwrite').click(); await wait(); t.q('.rmk-fmake').click(); for (let i = 0; i < 5; i++) await wait(); const m = t.calls.filter((c) => c.p === '/v1/media').map((c) => c.b); assert.ok(m.every((b) => b.freeOnly === true)); return { t, asked: m.map((b) => b.prompt) }; };
  let n = 0, r = await go({ api: (p) => { if (p === '/v1/media' && ++n < 4) throw no(); } });
  assert.strictEqual(r.asked.length, 4); assert.strictEqual(new Set(r.asked).size, 4); assert.doesNotMatch(r.t.status(), /could not be made/);
  r = await go({ api: (p) => { if (p === '/v1/media') throw no(); } }); assert.strictEqual(r.asked.length, 5, 'it ends'); assert.match(r.t.status(), /could not be made/);
});
test('pictures described in Chinese: the AI is told so and asked once more, and the film goes on', async () => {
  let n = 0; const cn = (en) => ({ text: JSON.stringify({ title: 't', pictures: [{ name: '雪人', english: en ? 'snowman' : '', draw: en ? 'white balls' : '白色圆球' }], scenes: [{ kind: 'title', seconds: 3, say: '雪', big: '雪', picture: 0 }, { kind: 'fact', seconds: 3, say: '雪', big: '雪', picture: 0 }, { kind: 'end', seconds: 3, say: '雪', big: '雪', picture: -1 }] }) });
  for (const second of [true, false]) { n = 0; const t = rig({ api: (p) => (p === '/v1/chat' ? cn(++n > 1 && second) : undefined) }); t.q('.rmk-fchange').value = 'a story about snow'; t.q('.rmk-fwrite').click(); await wait();
    const c = t.calls.filter((x) => x.p === '/v1/chat'); assert.strictEqual(c.length, 3, 'asked, asked once more, and the second look'); assert.match(c[2].b.messages[0].content, /editor/); assert.match(c[1].b.messages[0].content, /were not in English/); assert.strictEqual(t.step(), '2'); }
});
test('the second thing on a stage gets its picture too, and the film is told what is heard', async () => {
  const t = rig({ api: (p) => (p === '/v1/chat' ? { text: JSON.stringify({ title: 't', pictures: [{ name: 'cat', english: 'cat', draw: 'grey' }, { name: 'cup', english: 'cup', draw: 'blue' }, { name: 'hat', english: 'hat', draw: 'red' }], scenes: [{ kind: 'title', seconds: 3, say: 'a', big: 'b', picture: 0, move: 'enter' }, { kind: 'fact', seconds: 3, say: 'a', big: 'b', picture: 0, with: 1, move: 'bump' }, { kind: 'end', seconds: 3, say: 'a', big: 'b', picture: 0, move: 'jump' }] }) } : undefined) });
  t.q('.rmk-fchange').value = 'a cat and a cup'; t.q('.rmk-fwrite').click(); await wait(); t.q('.rmk-fmake').click(); await wait(); await wait();
  const asked = t.calls.filter((c) => c.p === '/v1/media').map((c) => /a single (\w+)/.exec(c.b.prompt)[1]); assert.deepStrictEqual(asked, ['cat', 'cup'], 'the hat is in no scene'); assert.ok(t.make.got.pics[0] && t.make.got.pics[1]); assert.deepStrictEqual(t.make.got.f.scenes.map((s) => s.move), ['enter', 'bump', 'jump']);
});
const tale = (extra) => ({ title: 'Cats', look: 'mint', pictures: [{ name: 'Santa', english: 'Santa cat', draw: 'orange cat' }].concat(extra || []), places: [{ draw: 'village house' }], scenes: [{ kind: 'title', seconds: 3, say: 'Santas sleight', big: 'Santa', picture: 0, place: 0, move: 'enter' }, { kind: 'fact', seconds: 3, say: 'Mama cat waits', big: 'Wait', picture: extra ? 1 : 0, place: 0, move: 'jump' }, { kind: 'end', seconds: 3, say: 'Bye', big: 'Bye', picture: 0, place: 0, move: 'leave' }] });
test('a story gets one free second look; its correction is used, and a bad or failing one changes nothing', async () => {
  let n = 0; const ok = rig({ api: (p) => (p === '/v1/chat' ? { text: JSON.stringify(n++ ? { ...tale([{ name: 'mama', english: 'mother cat', draw: 'white cat' }]), title: 'Better' } : tale()) } : undefined) });
  ok.q('.rmk-fchange').value = 'cats waiting for Santa'; ok.q('.rmk-fwrite').click(); await wait(); await wait(); assert.strictEqual(n, 2); assert.strictEqual(ok.step(), '2'); assert.ok(ok.calls.filter((c) => c.p === '/v1/chat').every((c) => c.h['X-Syok-Ceiling'] === 'free'));
  ok.q('.rmk-fmake').click(); await wait(); await wait(); await wait(); assert.strictEqual(ok.make.got.f.title, 'Better'); assert.strictEqual(ok.make.got.pics.filter(Boolean).length, 2); assert.strictEqual(ok.make.got.pics.places.length, 1);
  assert.strictEqual(ok.calls.filter((c) => c.p === '/v1/media' && /background (illustration|painting)/.test(c.b.prompt)).length, 1, 'the place is drawn once'); assert.ok(ok.calls.filter((c) => c.p === '/v1/media').every((c) => c.b.freeOnly === true));
  const o = O.parse(JSON.stringify(ok.saved.at(-1))), t2 = rig(); assert.deepStrictEqual(o.frames.map((f) => f.atSeconds), [0, 1, 100]); t2.ui.open(o); t2.q('.rmk-fmake').click(); await wait(); await wait(); assert.strictEqual(t2.calls.length, 0, 'the place is kept too');
  for (const second of ['nonsense', null]) { let m = 0; const t = rig({ api: (p) => { if (p !== '/v1/chat') return undefined; if (m++) { if (!second) throw Object.assign(new Error('Daily limit'), { status: 429 }); return { text: second }; } return { text: JSON.stringify(tale()) }; } }); t.q('.rmk-fchange').value = 'cats waiting for Santa'; t.q('.rmk-fwrite').click(); await wait(); await wait(); assert.strictEqual(t.step(), '2'); assert.strictEqual(m, 2); }
});
test('a place that cannot be drawn leaves the plain stage and is not called a missing picture', async () => {
  const t = rig({ api: (p, b) => { if (p === '/v1/chat') return { text: JSON.stringify(tale()) }; if (p === '/v1/media' && /background (illustration|painting)/.test(b.prompt)) throw new Error('busy'); } });
  t.q('.rmk-fchange').value = 'cats waiting for Santa'; t.q('.rmk-fwrite').click(); await wait(); await wait(); t.q('.rmk-fmake').click(); for (let i = 0; i < 6; i++) await wait(); assert.strictEqual(t.step(), '3'); assert.ok(!/could not be made/.test(t.status())); assert.strictEqual(t.make.got.pics.places.filter(Boolean).length, 0);
});

// ---------- the user's own clip as the original, and the prompt enhancer ----------
const FID = 'r' + 'a'.repeat(32), clipFile = (n, type, size) => ({ name: n || 'my cat.mp4', type: type == null ? 'video/mp4' : type, size: size || 5e6 });
const add = (t, f) => { const i = t.q('.rmk-fclipin'); Object.defineProperty(i, 'files', { value: [f], configurable: true }); i.dispatchEvent(new (t.q('body').ownerDocument.defaultView.Event)('change')); };
const own = (o) => rig({ saveVideo: async () => ({ fid: FID, url: 'https://s.test/m/' + FID + '.mp4', size: 5 }), ...o, api: (p, b, c) => { if (/remake\/watch/.test(p)) { if (o && o.unwatched) throw Object.assign(new Error('Google Gemini could not open this clip.'), { status: 422, code: 'video' }); return { ok: true, notes: NOTES }; } return o && o.api ? o.api(p, b, c) : undefined; } });
test('own clip: saved to the user\'s storage, only its id is sent, its build is followed, and the film owns it', async () => {
  const t = own(); assert.strictEqual(t.q('.rmk-fplus').hidden, false); assert.strictEqual(t.q('.rmk-fmine').hidden, true); add(t, clipFile()); assert.match(t.q('.rmk-fmname').textContent, /my cat\.mp4 \(saving/); await wait();
  assert.strictEqual(t.q('.rmk-fmname').textContent, 'Your clip: my cat.mp4'); assert.match(t.q('.rmk-fmnote').textContent, /nothing private/); assert.strictEqual(t.calls.length, 0, 'nothing is watched before the press');
  t.q('.rmk-fwrite').click(); assert.match(t.status(), /watching your clip/); await wait(); await wait(); assert.strictEqual(t.step(), '2', 'a clip alone is enough');
  assert.deepStrictEqual(t.calls.filter((c) => /remake\/(watch|read)/.test(c.p)).map((c) => [c.p, c.b]), [['/v1/effects/remake/watch', { file: FID }]]);
  assert.strictEqual(sent(t)[0].build.length, 8); assert.ok(t.saved.length); t.q('.rmk-fagain').click(); await wait(); await wait(); assert.strictEqual(t.calls.filter((c) => /remake\/watch/.test(c.p)).length, 1, 'watched once');
  t.q('.rmk-fnew').click(); assert.deepStrictEqual(t.dropped, [], 'it belongs to the saved film now'); assert.strictEqual(t.q('.rmk-fmine').hidden, true);
});
test('own clip: a wrong or too big file is refused before saving; Remove and a replacement delete the unused one', async () => {
  let n = 0; const t = own({ saveVideo: async () => { n++; return { fid: FID }; } }); add(t, clipFile('a.pdf', 'application/pdf')); assert.match(t.status(), /not a video/); add(t, clipFile('a.mp4', 'video/mp4', 9.5e7)); assert.match(t.status(), /over 90 MB/); await wait(); assert.strictEqual(n, 0); assert.strictEqual(t.q('.rmk-fmine').hidden, true);
  add(t, clipFile()); await wait(); add(t, clipFile('b.mp4')); await wait(); assert.deepStrictEqual(t.dropped, [FID]); assert.match(t.q('.rmk-fmname').textContent, /b\.mp4/); t.q('.rmk-fmoff').click(); assert.strictEqual(t.dropped.length, 2); assert.strictEqual(t.q('.rmk-fmine').hidden, true);
  let done; const u = own({ saveVideo: () => new Promise((ok) => { done = ok; }) }); add(u, clipFile()); assert.strictEqual(u.ui.unsaved(), true); u.q('.rmk-fmoff').click(); done({ fid: FID }); await wait(); assert.deepStrictEqual(u.dropped, [FID], 'removed while on its way'); assert.strictEqual(u.q('.rmk-fmine').hidden, true);
});
test('own clip: pressing Write while it is still being saved waits for it; a failed save says so and nothing is written', async () => {
  let done; const t = own({ saveVideo: () => new Promise((ok) => { done = ok; }) }); add(t, clipFile()); t.q('.rmk-fwrite').click(); await wait(); assert.strictEqual(t.calls.filter((c) => /watch|chat/.test(c.p)).length, 0); done({ fid: FID }); await wait(); await wait(); assert.strictEqual(t.step(), '2');
  let bad; const u = own({ saveVideo: () => new Promise((ok, no) => { bad = no; }) }); add(u, clipFile()); u.q('.rmk-fwrite').click(); await wait(); bad(new Error('Storage full.')); await wait(); await wait(); assert.strictEqual(u.step(), '1'); assert.match(u.status(), /could not be saved/); assert.strictEqual(u.q('.rmk-fwrite').disabled, false); assert.strictEqual(u.calls.filter((c) => c.p === '/v1/chat').length, 0);
});
test('own clip that cannot be watched: with a description it goes on and says so, without one it asks', async () => {
  const t = own({ unwatched: true }); add(t, clipFile()); await wait(); t.q('.rmk-fwrite').click(); await wait(); assert.strictEqual(t.step(), '1'); assert.match(t.status(), /could not open this clip.*Describe the video/);
  t.q('.rmk-fchange').value = 'a quiz about fruits'; t.q('.rmk-fwrite').click(); await wait(); await wait(); assert.strictEqual(t.step(), '2'); assert.match(t.status(), /uses only your description/);
});
test('own clip: a reload brings it back from the storage', async () => {
  let open = null; const t = own(), ref = { id: 'rabcdef12', fid: FID, name: 'my cat.mp4', used: false };
  assert.strictEqual(typeof t.ui.restore, 'function'); open = { v: 1, step: '1', link: '', change: '', clip: ref }; t.ui.restore({ open, order: null }); assert.match(t.q('.rmk-fmname').textContent, /my cat/); t.q('.rmk-fwrite').click(); await wait(); await wait(); assert.strictEqual(t.step(), '2');
  const u = own(); u.ui.restore({ open: { ...open, clip: { ...ref, fid: '../x' } }, order: null }); assert.strictEqual(u.q('.rmk-fmine').hidden, true);
});
test('prompt enhancer: free only, the user\'s own words stay, the brief reaches the writer and is shown', async () => {
  const brief = 'A brave orange kitten sneaks to the kitchen at midnight to steal a fish, and grandma cat was awake all along.';
  const t = rig({ wish: () => ({ text: '```json\n' + JSON.stringify({ brief }) + '\n```' }) }); t.q('.rmk-fchange').value = 'kitten steals fish'; t.q('.rmk-fwrite').click(); await wait(); await wait();
  assert.strictEqual(t.wishes.length, 1); assert.strictEqual(t.wishes[0].h['X-Syok-Mode'], 'free'); assert.strictEqual(t.wishes[0].h['X-Syok-Ceiling'], 'free'); assert.strictEqual(JSON.parse(t.wishes[0].b.messages[1].content).wish, 'kitten steals fish');
  const d = sent(t)[0]; assert.deepStrictEqual([d.what_should_be_different, d.the_same_wish_made_clearer], ['kitten steals fish', brief]); assert.strictEqual(t.q('.rmk-fchange').value, 'kitten steals fish'); assert.ok(t.q('.rmk-fidea').textContent.includes(brief)); assert.strictEqual(t.q('.rmk-fidea').hidden, false);
});
test('prompt enhancer: a failure changes nothing, and without a wish it is not asked', async () => {
  for (const wish of [() => { throw Object.assign(new Error('Daily limit'), { status: 429 }); }, () => ({ text: 'What do you mean?' })]) { const t = rig({ wish }); t.q('.rmk-fchange').value = 'a quiz about fruits'; t.q('.rmk-fwrite').click(); await wait(); await wait(); assert.strictEqual(t.step(), '2'); assert.ok(!('the_same_wish_made_clearer' in sent(t)[0])); assert.strictEqual(t.q('.rmk-fidea').hidden, true); }
  const u = rig(); u.q('#l').value = 'https://www.youtube.com/shorts/Dk46yv5j2WU'; u.q('.rmk-fwrite').click(); await wait(); await wait(); assert.strictEqual(u.step(), '2'); assert.strictEqual(u.wishes.length, 0);
});
test('own clip: opening another film takes it off; a missing clip and an old Syok each get their own words', async () => {
  const t = rig(); await go(t); await wait(); const o = O.parse(JSON.stringify(t.saved.at(-1))), u = own(); add(u, clipFile()); await wait(); assert.strictEqual(u.ui.open(o), true); assert.strictEqual(u.q('.rmk-fmine').hidden, true); assert.deepStrictEqual(u.dropped, [FID]);
  const say = async (m, status) => (await R.watchClip(FID, async () => { throw Object.assign(new Error(m), { status }); })).error;
  assert.match(await say('This clip is not in your storage any more. Add it again.', 404), /Add it again/); assert.match(await say('Not found', 404), /update first/); assert.match(await say('That is not a YouTube video link.', 400), /update first/); assert.match(await say('Your free Google Gemini share is used up for now.', 429), /used up/);
});
test('own clip: an .m4v goes in as MP4, an .avi is refused before saving, and a clip whose film was not saved can still be removed', async () => {
  const kinds = [], t = own({ saveVideo: async (id, f) => { kinds.push(f.type); return { fid: FID }; }, saveOrder: async () => null }), m4v = new Blob(['x'], { type: 'video/x-m4v' }), avi = new Blob(['x'], { type: 'video/x-msvideo' }); Object.defineProperty(m4v, 'name', { value: 'a.m4v' }); Object.defineProperty(avi, 'name', { value: 'a.avi' });
  add(t, avi); assert.match(t.status(), /Save it as an MP4/); add(t, m4v); await wait(); assert.deepStrictEqual(kinds, ['video/mp4']);
  t.q('.rmk-fwrite').click(); await wait(); await wait(); assert.strictEqual(t.step(), '2'); t.q('.rmk-fnew').click(); assert.deepStrictEqual(t.dropped, [FID]);
});

test('a wish for the same man and voice: step 2 says plainly what is not copied and where to go instead', async () => {
  const t = rig(); t.q('.rmk-fchange').value = 'Same man, same voice, reading the news'; t.q('.rmk-fwrite').click(); await wait();
  assert.strictEqual(t.q('.rmk-fcannot').hidden, false); assert.match(t.q('.rmk-fcannot').textContent, /never copies a person or a voice.*My avatar/);
  const u = rig(); u.q('.rmk-fchange').value = 'a quiz about fruits'; u.q('.rmk-fwrite').click(); await wait(); assert.strictEqual(u.q('.rmk-fcannot').hidden, true);
});
