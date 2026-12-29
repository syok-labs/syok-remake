'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const A = require('../src/avatar.js'), V = require('../src/filmvoice.js'), O = require('../src/orders.js');
const { storage, router, httpError, audioBuffer, clock, camera, DONE } = require('./avatarfakes.cjs');

const VIDEO = new Blob(['v'.repeat(20)], { type: 'video/mp4' }), AUDIO = new Blob(['a'], { type: 'audio/wav' }), GO = { paid: true, consent: true };
const tick = async (n) => { for (let i = 0; i < (n || 40); i++) await new Promise((r) => setImmediate(r)); };
function rig(routes, o) {
  o = o || {}; const st = o.storage || storage(o), rt = router(routes), views = [], saved = [], removed = [];
  const job = A.jobs({ api: rt.api, apiRaw: st.apiRaw, fetch: st.fetch, orders: o.orders === null ? null : O, saveOrder: async (x) => { if (o.noOrder) return null; saved.push(x); return x; }, removeOrder: async (id) => { removed.push(id); },
    store: A.makeStore(st.apiRaw, st.fetch), sleep: async () => {}, limit: o.limit, now: () => o.now || 5000000000, random: () => 0.5, tell: (v) => views.push(v) });
  return { job, st, rt, views, saved, removed, texts: () => views.map((v) => v.text), last: () => views[views.length - 1] };
}

/* ---------- words and sound ---------- */
test('twenty different sentences in each of the four languages, and the first choice follows the page', () => {
  assert.deepStrictEqual(A.LANGS.map((l) => l[0]), ['en', 'ms', 'zh', 'yue']);
  for (const [l] of A.LANGS) assert.strictEqual(new Set(A.SENTENCES[l]).size, 20, l);
  assert.strictEqual(A.defaultLang('English', 'en'), 'en');
  assert.strictEqual(A.defaultLang('Bahasa Melayu', 'en'), 'ms');
  assert.strictEqual(A.defaultLang('', 'zh-CN'), 'zh');
  assert.strictEqual(A.defaultLang('', 'zh-HK'), 'yue');
  assert.strictEqual(A.sentence('ms', () => 0), A.SENTENCES.ms[0]);
});
test('the length estimate grows with the words, in Latin letters and in Chinese', () => {
  assert.ok(A.estimate('one two three four five') > 1.5);
  assert.ok(A.estimate('word '.repeat(50)) > 15);
  assert.ok(Math.abs(A.estimate('\u4ECA'.repeat(20)) - 5) < 0.1);
  assert.strictEqual(A.estimate(''), 0);
});
test('the sound is a mono 16-bit WAV of 1 to 15 seconds', async () => {
  const b = A.wav(new Float32Array(48000 * 2).fill(0.5), 48000), v = new DataView(await b.arrayBuffer());
  assert.strictEqual(b.type, 'audio/wav'); assert.strictEqual(v.getUint32(24, true), 24000); assert.strictEqual(b.size, 44 + 2 * 24000 * 2);
});
test('typed words: one free-only voice request, Cantonese goes to the voice as Chinese', async () => {
  const rt = router(), env = { api: rt.api, voice: V, decode: async () => audioBuffer(3) };
  const a = await A.speak(env, 'Hello <b> there my friend', 'yue');
  const say = rt.calls.filter((c) => c.p === '/v1/voice/say');
  assert.strictEqual(say.length, 1);
  assert.deepStrictEqual(JSON.parse(say[0].body), { lines: ['Hello there my friend'], lang: 'zh', source: 'auto', voice: '', freeOnly: true });
  assert.strictEqual(a.blob.type, 'audio/wav'); assert.ok(a.seconds >= 1 && a.seconds <= 15);
});
test('a voice that is not free, too short, too long or silent is refused; an old router is never asked to speak', async () => {
  const go = (routes, seconds, level) => { const rt = router(routes); return { rt, p: A.speak({ api: rt.api, voice: V, decode: async () => audioBuffer(seconds, level) }, 'Hello there', 'en') }; };
  await assert.rejects(go({ say: { free: false, clips: ['x'] } }, 3).p, /free/);
  await assert.rejects(go({}, 0.4).p, /under 1 second/);
  await assert.rejects(go({}, 17).p, /most is 15/);
  await assert.rejects(go({}, 3, 0).p, /silent/);
  const old = go({ free: { ok: true } }, 3);
  await assert.rejects(old.p, /router needs its update/);
  assert.ok(!old.rt.calls.some((c) => c.p === '/v1/voice/say'));
  await assert.rejects(A.speak({ api: router().api, voice: V }, 'word '.repeat(60), 'en'), /too long/);
});

/* ---------- recording ---------- */
function recording(o) {
  const cam = camera(o), c = clock(), states = [], video = { videoWidth: 1280, videoHeight: 720, play: async () => {} };
  const h = A.record({ getMedia: cam.getMedia, loadTracker: cam.loadTracker, Recorder: cam.Recorder, canType: (t) => (o && o.types ? o.types.test(t) : true), video, now: c.now, later: c.later, clear: c.clear, random: () => 0.1, tell: (s) => states.push(s) });
  return { cam, c, states, h, last: () => states[states.length - 1] };
}
async function turns(t) { // random() = 0.1 asks for left, then right
  await t.c.run(800); t.cam.pose = 'left'; await t.c.run(500); t.cam.pose = 'front'; await t.c.run(300); t.cam.pose = 'right'; await t.c.run(500); t.cam.pose = 'front'; await t.c.run(300);
}
test('the recorder starts only after both head moves, and stops by itself at 15 s with the camera off', async () => {
  const t = recording();
  await t.c.run(800); assert.strictEqual(t.cam.recorders.length, 0); assert.strictEqual(t.last().text, 'Turn your head to the left');
  t.cam.pose = 'left'; await t.c.run(500); t.cam.pose = 'front'; await t.c.run(300); t.cam.pose = 'right'; await t.c.run(500); assert.strictEqual(t.cam.recorders.length, 0);
  t.cam.pose = 'front'; await t.c.run(500);
  assert.strictEqual(t.cam.recorders.length, 1); assert.strictEqual(t.last().s, 'speak');
  assert.match(t.cam.recorders[0].opts.mimeType, /^video\/mp4/); assert.strictEqual(t.cam.recorders[0].opts.videoBitsPerSecond, 2500000);
  assert.strictEqual(t.cam.asked[0].video.facingMode, 'user'); assert.strictEqual(t.cam.asked[0].audio, true);
  await t.c.run(16000);
  assert.strictEqual(t.last().s, 'review'); assert.strictEqual(t.last().ok, true); assert.strictEqual(t.last().blob.type, 'video/mp4'); assert.ok(t.last().seconds >= 14.7 && t.last().seconds <= 15, t.last().seconds);
  assert.strictEqual(t.cam.live(), 0);
});
test('it cannot be stopped before 5 s; webm is used where mp4 is not', async () => {
  const t = recording({ types: /webm/ });
  await turns(t);
  t.h.done(); await t.c.run(100); assert.strictEqual(t.last().s, 'speak'); assert.strictEqual(t.last().canStop, false);
  await t.c.run(5200); assert.strictEqual(t.last().canStop, true);
  t.h.done(); await t.c.run(100); assert.strictEqual(t.last().s, 'review'); assert.strictEqual(t.last().blob.type, 'video/webm'); assert.strictEqual(t.cam.live(), 0);
});
test('a face that leaves ends the try and turns the camera off; cancel does the same without a word', async () => {
  const t = recording();
  await turns(t); t.cam.pose = 'none'; await t.c.run(800);
  assert.strictEqual(t.last().s, 'error'); assert.match(t.last().text, /left the picture/); assert.strictEqual(t.cam.live(), 0);
  const u = recording(); await u.c.run(500); const n = u.states.length; u.h.cancel(); await u.c.run(1000);
  assert.strictEqual(u.states.length, n); assert.strictEqual(u.cam.live(), 0);
});
test('no face check, no video: there is no way round a face check that cannot load', async () => {
  const t = recording({ noTracker: true }); await t.c.run(20000);
  assert.strictEqual(t.last().text, A.NO_TRACKER); assert.strictEqual(t.cam.recorders.length, 0); assert.strictEqual(t.cam.live(), 0);
});
test('a face check or a camera picture that never comes does not leave the camera on', async () => {
  for (const [never, words] of [[true, /face check could not be loaded/], [false, /No picture came/]]) {
    const cam = camera(), c = clock(), states = [];
    A.record({ getMedia: cam.getMedia, loadTracker: never ? () => new Promise(() => {}) : cam.loadTracker, Recorder: cam.Recorder, canType: () => true, video: { videoWidth: 0, videoHeight: 0 }, now: c.now, later: c.later, clear: c.clear, random: () => 0.1, tell: (s) => states.push(s) });
    await c.run(61000); assert.match(states[states.length - 1].text, words); assert.strictEqual(cam.live(), 0);
  }
});
test('camera errors are said in plain words', async () => {
  for (const [name, words] of [['NotAllowedError', /blocked/], ['NotFoundError', /No camera/], ['NotReadableError', /Another app/]]) {
    const t = recording({ deny: name }); await t.c.run(100);
    assert.strictEqual(t.last().s, 'error'); assert.match(t.last().text, words); assert.strictEqual(t.cam.loads, 0);
  }
});
test('my own voice: microphone only, stops at 15 s, microphone off afterwards', async () => {
  const cam = camera(), c = clock(), states = [];
  A.recordVoice({ getMedia: cam.getMedia, Recorder: cam.Recorder, canType: () => true, decode: async () => audioBuffer(15.2), voice: V, later: c.later, clear: c.clear, tell: (s) => states.push(s) });
  await c.run(15100);
  const last = states[states.length - 1];
  assert.deepStrictEqual(cam.asked, [{ audio: true }]); assert.strictEqual(last.s, 'done'); assert.strictEqual(last.seconds, 15); assert.strictEqual(last.blob.type, 'audio/wav'); assert.strictEqual(cam.live(), 0);
});

test('the face library\u2019s usage report to Google never leaves the page; other requests do', async () => {
  const sent = [], scope = { Response, fetch: async (u) => { sent.push(String(u)); return 'real'; } };
  A.blockUsageReports(scope); A.blockUsageReports(scope);
  assert.strictEqual((await scope.fetch('https://odml.pa.googleapis.com/v1/log', { method: 'POST' })).status, 403);
  assert.strictEqual(await scope.fetch(A.MODEL), 'real');
  assert.deepStrictEqual(sent, [A.MODEL]);
});

/* ---------- the job ---------- */
test('health: ready, first download, old app, not connected, no answer', async () => {
  const h = (health) => A.health(router({ health }).api);
  assert.strictEqual((await h({ lips: { ready: true, seconds: 15 } })).state, 'ready');
  assert.deepStrictEqual([(await h({ lips: { ready: false } })).state, (await h({ lips: { ready: false } })).text], ['first', A.FIRST]);
  assert.strictEqual((await h({ film: { ready: true } })).text, A.UPDATE);
  assert.strictEqual((await h(httpError(400, 'no_key'))).state, 'key');
  assert.strictEqual((await h(httpError(502, 'bad'))).state, 'fail');
});
test('nothing is sent without the press and both ticks, or without both files', async () => {
  const t = rig();
  for (const go of [undefined, {}, { paid: true }, { consent: true }]) await assert.rejects(t.job.send(VIDEO, AUDIO, go), /Nothing was sent/);
  await assert.rejects(t.job.send(VIDEO, null, GO), /Nothing was sent/);
  assert.strictEqual(t.rt.calls.length, 0); assert.strictEqual(t.st.log.length, 0);
});
test('one press is one request: noted first, multipart with video, audio and consent, then followed to the end', async () => {
  let noted = null;
  const t = rig({ post: () => { noted = t.st.saved()[0]; return { job: 'abcdef0123456789', state: 'queued' }; }, status: [
    { kind: 'lips', check: { state: 'queued' }, swap: { state: 'idle' } }, { kind: 'lips', check: { state: 'running' }, swap: { state: 'idle' } },
    { kind: 'lips', check: { state: 'ready' }, swap: { state: 'queued' } }, { kind: 'lips', check: { state: 'ready' }, swap: { state: 'generating' } }, DONE] });
  const first = t.job.send(VIDEO, AUDIO, GO);
  await assert.rejects(t.job.send(VIDEO, AUDIO, GO), /already/);
  await first; await tick();
  assert.strictEqual(t.rt.posts().length, 1);
  assert.strictEqual(noted.state, 'sending', 'written down before it was sent');
  const post = t.rt.posts()[0], body = await post.body.text();
  assert.match(post.headers['Content-Type'], /^multipart\/form-data; boundary=/);
  assert.match(body, /name="video"; filename="video\.mp4"/); assert.match(body, /name="audio"; filename="audio\.wav"/); assert.match(body, /name="consent"\r\n\r\nyes\r\n/);
  for (const words of ['Checking your face (no graphics card yet)', 'Waiting for the graphics card', 'Making your video', 'Saving your video']) assert.ok(t.texts().includes(words), words);
  assert.strictEqual(t.last().s, 'done'); assert.strictEqual(t.last().kept, true);
  assert.strictEqual(t.saved.length, 1); assert.strictEqual(t.saved[0].platform, 'avatar'); assert.strictEqual(t.last().url, t.saved[0].video.url);
  assert.strictEqual(t.st.saved().length, 1); assert.strictEqual(t.st.saved()[0].state, 'done');
  assert.ok(!t.st.files.filter((f) => f.folder === 'Syok Remake avatar').some((f) => /data:|base64/.test(f.body)), 'no picture or sound in the note');
});
test('without a lasting copy it says 3 days and download', async () => {
  const t = rig({}, { noOrder: true }); await t.job.send(VIDEO, AUDIO, GO); await tick();
  assert.strictEqual(t.last().kept, false); assert.match(t.last().text, /3 days/); assert.match(t.last().text, /Download/);
  assert.strictEqual(t.last().url, 'https://s.test/out.mp4');
  assert.ok(!t.st.files.some((f) => f.folder === 'Syok Remake videos'), 'no video that nothing points to');
});
test('a storage that cannot note the job: nothing is sent', async () => {
  const t = rig({}, { fail: () => true }); await t.job.send(VIDEO, AUDIO, GO);
  assert.strictEqual(t.rt.posts().length, 0); assert.match(t.last().text, /nothing was sent/);
});
test('files still downloading (409): nothing started, and it can be pressed again', async () => {
  const t = rig({ post: httpError(409, 'downloading', { weights: 'downloading' }) });
  await t.job.send(VIDEO, AUDIO, GO); assert.strictEqual(t.last().text, A.LOADING); assert.strictEqual(t.job.active(), false); assert.strictEqual(t.st.saved().length, 0);
  await t.job.send(VIDEO, AUDIO, GO); assert.strictEqual(t.rt.posts().length, 2);
});
test('a clear refusal says nothing was started, in the server\u2019s words', async () => {
  const t = rig({ post: httpError(422, 'That sound is too long.') }); await t.job.send(VIDEO, AUDIO, GO);
  assert.strictEqual(t.last().s, 'failed'); assert.match(t.last().text, /too long\. Nothing was started/);
});
for (const [name, err] of [['5xx', httpError(502, 'Bad gateway')], ['no answer', new Error('Failed to fetch')], ['408', httpError(408, 'slow')], ['said in words', httpError(400, 'The job may still have started.')]]) {
  test(name + ': it may have started, it is noted and never sent again by itself, also after a reload', async () => {
    const t = rig({ post: err }); await t.job.send(VIDEO, AUDIO, GO); await tick();
    assert.strictEqual(t.last().s, 'unsure'); assert.strictEqual(t.last().text, A.MAYBE); assert.strictEqual(t.rt.posts().length, 1); assert.strictEqual(t.st.saved()[0].state, 'sending');
    const again = rig({}, { storage: t.st }); assert.strictEqual(await again.job.restore(), true);
    assert.strictEqual(again.last().s, 'unsure'); assert.strictEqual(again.rt.calls.length, 0);
  });
}
test('an answer that comes after the time limit is still written down and followed', async () => {
  let answer; const t = rig({ post: () => new Promise((r) => { answer = r; }) }, { limit: 5 });
  await t.job.send(VIDEO, AUDIO, GO); assert.strictEqual(t.last().s, 'unsure');
  answer({ job: 'abcdef0123456789' }); await tick();
  assert.strictEqual(t.last().s, 'done'); assert.strictEqual(t.rt.posts().length, 1);
});
test('a refused face: the server\u2019s message, and no graphics card time', async () => {
  const t = rig({ status: [{ kind: 'lips', check: { state: 'error', message: 'No clear face in the video.' }, swap: { state: 'idle' } }] });
  await t.job.send(VIDEO, AUDIO, GO); await tick();
  assert.strictEqual(t.last().text, 'No clear face in the video. ' + A.NO_CARD); assert.strictEqual(t.st.saved().length, 0);
});
test('a failed generation shows the server\u2019s own message', async () => {
  const t = rig({ status: [{ kind: 'lips', check: { state: 'ready' }, swap: { state: 'error', message: 'Out of memory.' } }] });
  await t.job.send(VIDEO, AUDIO, GO); await tick(); assert.strictEqual(t.last().text, 'Out of memory.');
});
test('after a reload a sent job is found and followed for free; six unread answers pause it', async () => {
  const st = storage(), note = { v: 1, state: 'sent', job: 'abcdef0123456789', at: 5000000000 };
  await A.makeStore(st.apiRaw, st.fetch).write(note);
  const down = rig({ status: httpError(502, 'x') }, { storage: st }); await down.job.restore(); await tick(80);
  assert.strictEqual(down.last().s, 'paused'); assert.strictEqual(down.job.active(), true);
  await assert.rejects(down.job.send(VIDEO, AUDIO, GO), /already/);
  const t = rig({}, { storage: st }); await t.job.restore(); await tick();
  assert.strictEqual(t.last().s, 'done'); assert.strictEqual(t.rt.posts().length, 0);
});
test('a finished job is shown again after a reload; a 3-day copy that is gone is forgotten', async () => {
  const st = storage(); await A.makeStore(st.apiRaw, st.fetch).write({ v: 1, state: 'done', job: 'abcdef0123456789', at: 5000000000, url: 'https://s.test/out.mp4' });
  const t = rig({}, { storage: st }); await t.job.restore(); assert.strictEqual(t.last().s, 'done'); assert.strictEqual(t.rt.calls.length, 0);
  const late = rig({}, { storage: st, now: 5000000000 + 4 * 86400000 }); await late.job.restore(); await tick(); assert.strictEqual(late.views.length, 0); assert.strictEqual(st.saved().length, 0);
});
test('delete takes the job off Modal, the note and the saved copy; when Modal is silent nothing is lost', async () => {
  const t = rig(); await t.job.send(VIDEO, AUDIO, GO); await tick();
  assert.strictEqual(await t.job.remove(), true);
  assert.ok(t.rt.calls.some((c) => c.method === 'DELETE' && c.p === '/v1/effects/modal/lips/job/abcdef0123456789'));
  assert.strictEqual(t.st.saved().length, 0); assert.deepStrictEqual(t.removed, [t.saved[0].id]); assert.strictEqual(t.last().s, 'none');
  const u = rig({ del: httpError(502, 'x') }); await u.job.send(VIDEO, AUDIO, GO); await tick();
  assert.strictEqual(await u.job.remove(), false); assert.strictEqual(u.st.saved().length, 1); assert.strictEqual(u.removed.length, 0);
});
test('a storage that cannot be read is said, not taken as empty', async () => {
  const job = A.jobs({ store: A.makeStore(async () => ({ ok: false }), null), tell: () => {} });
  assert.strictEqual(await job.restore(), false);
});
test('an avatar order needs its saved video, and reads back as made', () => {
  const base = { v: 1, id: 'rabcdef1234', title: 'My avatar video', platform: 'avatar', createdAt: 1, updatedAt: 1 };
  assert.strictEqual(O.clean(base), null);
  const o = O.clean(Object.assign({ video: { fid: 'f1', url: 'https://s.test/f1', size: 3 } }, base));
  assert.strictEqual(o.status, 'made'); assert.strictEqual(o.link, ''); assert.deepStrictEqual(O.parse(JSON.stringify(o)), o);
});
