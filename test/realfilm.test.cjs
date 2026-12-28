const { test } = require('node:test');
const assert = require('node:assert');
const { JSDOM } = require('jsdom');
const RF = require('../src/realfilm.js'), F = require('../src/film.js'), UI = require('../src/filmui.js'), O = require('../src/orders.js'), R = require('../src/linkreader.js');
const PIC = 'data:image/jpeg;base64,QUJD', wait = (n) => new Promise((r) => setTimeout(r, n || 40));
const FILM = '/v1/effects/modal/h3/film', err = (status, data) => Object.assign(new Error((data && (data.message || data.error)) || 'x'), { status, data: data || {} });
const mk = (n, sec) => ({ title: 'Cats', aspect: '9:16', look: 'pop', seconds: sec, pictures: [], scenes: Array.from({ length: n }, (_, i) => ({ kind: 'fact', say: 'Words ' + i + '.', big: 'Big ' + i, picture: -1, start: sec * i / n, end: sec * (i + 1) / n })) });
const jobId = (n) => ('000000000000000' + n).slice(-16);

/** The real screen with a made-up Modal: nothing in here can reach the internet. */
function rig(o) {
  o = o || {}; const dom = new JSDOM('<body><input id="l"><p id="s" hidden></p><div id="h"></div></body>'), doc = dom.window.document; global.document = doc; dom.window.HTMLMediaElement.prototype.pause = () => {};
  global.URL.createObjectURL = () => 'blob:x'; global.URL.revokeObjectURL = () => {};
  doc.createElement = ((c) => function (k) { const e = c.call(doc, k); if (k === 'canvas') { e.getContext = () => ({ fillRect() {}, drawImage() {} }); e.toDataURL = () => PIC; } return e; })(doc.createElement);
  const calls = [], saved = [], made = [], n = o.scenes || 6; let sent = 0, polls = 0;
  const story = { title: 'Cats', look: 'pop', pictures: [{ name: 'cat', draw: 'orange cat' }], scenes: Array.from({ length: n }, (_, i) => ({ kind: o.quiz && i === 1 ? 'question' : o.quiz && i === 2 ? 'reveal' : 'fact', seconds: 5, say: 'The cat does thing ' + i + '.', big: 'Part ' + i, picture: 0 })) };
  const api = async (p, x) => {
    const form = x && x.body instanceof Blob, b = x && x.body && !form ? JSON.parse(x.body) : {}; calls.push({ p, b, x, form: form ? await x.body.text() : '' });
    if (o.api) { const r = await o.api(p, b, calls); if (r !== undefined) return r; }
    if (p === '/v1/keys/free-only') return { ok: true, chat: true, pictures: true };
    if (p === '/v1/chat') { const s = b.messages[0].content; if (b.image) return { text: '{"people":false,"words":false}' }; if (/did not come out well/.test(s)) return { text: JSON.stringify({ shots: [{ photo: 'An orange cat with white paws beside a window', action: 'The cat turns its head to the camera' }] }) }; if (/realistic film of exactly/.test(s)) { const k = JSON.parse(b.messages[1].content).clips.length; return { text: JSON.stringify({ looks: [], shots: Array.from({ length: k }, (_, i) => ({ photo: 'An orange cat with white paws on a wooden table, shot ' + i, action: 'The cat lifts one paw slowly, still camera' })) }) }; } return { text: JSON.stringify(story) }; }
    if (p === '/v1/media') return { url: PIC };
    if (/mask\/where/.test(p)) throw err(404, { error: 'Unknown job.' });
    if (p === FILM) return { job: jobId(++sent), state: 'queued' };
    if (/\/status\//.test(p)) return { kind: 'film', swap: { state: ++polls % 2 ? 'generating' : 'done' } };
    if (/\/save\//.test(p)) return { file: { url: 'https://r.example/m/' + p.slice(-16) + '.mp4' } };
    throw new Error('no route ' + p);
  };
  const make = { SIZES: { '9:16': [1080, 1920], '16:9': [1920, 1080] }, NOT_ABLE: 'no', canMake: async () => ({}), canSound: async () => true, preparePicture: async () => ({ w: 1, h: 1 }), preparePlace: async () => null, decodeSound: async () => ({ sampleRate: 10, getChannelData: () => new Float32Array(50) }),
    makeVideo: async (f, pics, d) => { made.push({ f, d }); return { blob: new Blob(['v']), hasSound: true, poster: PIC }; } };
  const real = Object.assign({}, RF, { crop: async () => PIC, openReel: async (b) => ({ vids: b, close() {} }) }), q = (s) => doc.querySelector(s);
  const ui = UI.mount(q('#h'), { api, link: q('#l'), status: q('#s'), reader: R, film: F, make, real: o.noReal ? null : real, muxer: {}, pause: 1, sleep: async () => {}, fetch: async (u) => { if (o.gone && o.gone(u)) return { ok: false }; return { ok: true, blob: async () => new Blob(['c']) }; }, langs: ['English'], orders: O,
    saveOpen: o.keep ? async (w) => { if (o.keep.slow) await wait(o.keep.slow); if (o.keep.fail) return false; o.keep.open = JSON.parse(JSON.stringify(w)); return true; } : undefined,
    saveOrder: async (x) => { if (o.noStore) return null; saved.push(JSON.parse(JSON.stringify(x))); return x; }, saveVideo: async () => ({ fid: 'v' + (saved.length), url: 'https://r.example/v.mp4', size: 5, name: 'a.mp4' }), dropVideo: async (f) => { calls.push({ p: 'drop ' + f }); } });
  const t = { q, ui, calls, saved, made, film: () => calls.filter((c) => c.p === FILM), step: () => q('[data-step]:not([hidden])').getAttribute('data-step'), status: () => q('#s').textContent, real: () => saved.at(-1).film.real,
    words: async () => { q('.rmk-fchange').value = 'a cat has a busy day'; q('.rmk-flen').value = String(o.len || 30); q('.rmk-fwrite').click(); await wait(); assert.strictEqual(t.step(), '2', t.status()); },
    pick: async () => { q('.rmk-fhow input[value="real"]').click(); await wait(5); }, tick: () => { q('.rmk-foutside').checked = true; q('.rmk-fread').checked = true; }, press: async (s, ms) => { q(s).click(); await wait(ms); } };
  return t;
}

test('prices are the approved ones and are never rounded down', () => {
  assert.strictEqual(RF.price(1), 'up to about $0.18'); assert.strictEqual(RF.price(5), 'up to about $0.90'); assert.strictEqual(RF.price(6), 'up to about $1.10');
  for (let n = 1; n <= 6; n++) assert.ok(parseFloat(RF.price(n).split('$')[1]) >= n * RF.EACH - 1e-9);
});
test('every scene lies under exactly one clip, at most six clips; games and long films are refused with a reason', () => {
  for (let n = 1; n <= 16; n++) for (const sec of [15, 30]) { const f = mk(n, sec), ids = RF.pick(f); assert.ok(ids.length <= Math.min(6, sec / 5) && ids[0] === 0 && ids.every((x, i) => !i || x > ids[i - 1]) && ids.at(-1) < n); const g = RF.filmOf(f, { ids, shots: ids.map(() => ({ state: 'done' })) }); assert.strictEqual(g.scenes.length, n); assert.strictEqual(RF.spans(g).length, ids.length); assert.ok(Math.abs(g.seconds - sec) < 0.05); }
  const quiz = mk(6, 30); quiz.scenes[2].kind = 'question'; assert.strictEqual(RF.pick(quiz), null); assert.match(RF.why(quiz), /guessing/); assert.match(RF.why(mk(8, 45)), /30 seconds/);
});
test('a plan with a person, not in English or with too few clips is refused; every prompt says no people', () => {
  const ok = { photo: 'An orange cat with white paws on a table', action: 'The cat lifts one paw' }, plan = (s) => JSON.stringify({ shots: s });
  assert.strictEqual(RF.readPlan('Sure: ' + plan([ok, ok]), 2).length, 2);
  for (const w of ['a man', 'two women', 'a small child', 'a crowd', 'Santa Claus']) assert.throws(() => RF.readPlan(plan([{ photo: ok.photo + ' beside ' + w, action: ok.action }]), 1), /person/, w);
  assert.throws(() => RF.readPlan(plan([{ photo: '\u4e00\u53ea\u6a58\u732b\u5728\u6728\u684c\u4e0a\u5b89\u9759\u5730\u5750\u7740\u7b49\u5f85', action: ok.action }]), 1), /English/); assert.throws(() => RF.readPlan(plan([ok]), 2)); assert.throws(() => RF.readPlan('no', 1));
  assert.match(RF.photoPrompt(ok, true), /No people, no text/); assert.match(RF.clipPrompt(ok), /No people, no speech/);
});
test('send() refuses without a press and without the tick about the country, and never sends twice by itself', async () => {
  let n = 0; const shot = () => ({ photo: 'p', action: 'a cat walks', state: 'wait', job: '', url: '', note: '' }), base = { keep: async () => true, api: async () => { n++; throw err(502, { error: 'Modal took too long' }); } };
  for (const o of [{}, { paid: true }, { outside: true }, { paid: 1, outside: true }]) await assert.rejects(RF.send(shot(), PIC, Object.assign({}, base, o)), /Nothing was sent/); assert.strictEqual(n, 0);
  const s = shot(); await RF.send(s, PIC, Object.assign({ paid: true, outside: true }, base)); assert.strictEqual(n, 1, 'one request, no second one'); assert.strictEqual(s.state, 'unsure'); assert.match(s.note, /may have started/);
  const k = shot(); await assert.rejects(RF.send(k, PIC, Object.assign({ paid: true, outside: true }, base, { keep: async () => false })), /storage.*Nothing was sent/); assert.strictEqual(n, 1); assert.strictEqual(k.state, 'wait');
  const d = shot(); await RF.send(d, PIC, { paid: true, outside: true, keep: base.keep, api: async () => { throw err(409, { error: 'downloading', message: 'Files are downloading.' }); } }); assert.strictEqual(d.state, 'failed'); assert.match(d.note, /No clip was started/);
});
test('the film is saved as "may have started" BEFORE the request leaves, and with its job right after', async () => {
  const seen = [], s = { photo: 'p', action: 'a cat walks', state: 'wait', job: '', url: '', note: '' };
  await RF.send(s, PIC, { paid: true, outside: true, keep: async () => { seen.push(s.state); return true; }, api: async () => { seen.push('request'); return { job: jobId(7) }; } }); assert.deepStrictEqual(seen, ['unsure', 'request', 'sent']); assert.strictEqual(s.job, jobId(7));
});
test('choosing Real footage shows the approved words and prices and sends nothing paid', async () => {
  const t = rig(); await t.words(); assert.match(t.q('.rmk-fhow').textContent, /How should it look\?.*Drawn film.*Free\. Ready in about 1 to 2 minutes\..*Real footage.*Looks filmed\. Uses your own Modal credit\./); assert.strictEqual(t.q('.rmk-fpay').hidden, true);
  await t.pick(); const pay = t.q('.rmk-fpay').textContent; for (const w of ['First, 1 test clip (5 seconds)', 'up to about $0.18', 'Whole film: 6 clips, 30 seconds', 'up to about $1.10', 'An estimate, not a bill. Animals, things and places only, no people.', 'I am outside the US, EU, UK and South Korea', 'I have read the price']) assert.ok(pay.includes(w), w);
  assert.strictEqual(t.q('.rmk-fmake').hidden, true); assert.strictEqual(t.q('.rmk-ftest').textContent, 'Make 1 test clip'); assert.strictEqual(t.q('.rmk-foutside').checked, false); assert.strictEqual(t.q('.rmk-fread').checked, false);
  await t.press('.rmk-ftest'); assert.match(t.status(), /Tick both boxes/); t.q('.rmk-foutside').checked = true; await t.press('.rmk-ftest'); assert.match(t.status(), /Tick both boxes/); assert.strictEqual(t.film().length, 0);
});
test('one press makes exactly one clip; the other five need their own press; then the film is put together', async () => {
  const t = rig(); await t.words(); await t.pick(); t.tick(); t.q('.rmk-ftest').click(); t.q('.rmk-ftest').click(); await wait(80);
  assert.strictEqual(t.film().length, 1); assert.strictEqual(t.step(), 'clip'); assert.strictEqual(t.q('.rmk-fch').textContent, 'Your test clip is ready'); assert.strictEqual(t.q('.rmk-fct').textContent, 'Like it? The other 5 clips are made one after another. You can stop after any clip.');
  assert.strictEqual(t.q('.rmk-frest').textContent, 'Make the other 5 (up to about $0.90)'); assert.strictEqual(t.q('.rmk-fretry').textContent, 'Try this clip again (up to about $0.18)'); assert.strictEqual(t.q('.rmk-fjoin').hidden, true);
  const f = t.film()[0].form; assert.match(f, /name="territory"\r\n\r\nyes/); assert.match(f, /name="resolution"\r\n\r\n480p/); assert.match(f, /name="length"\r\n\r\n5\r\n/); assert.match(f, /No people/); assert.match(t.film()[0].x.headers['Content-Type'], /^multipart\/form-data; boundary=/);
  await wait(60); assert.strictEqual(t.film().length, 1, 'nothing follows by itself'); await t.press('.rmk-frest', 250);
  assert.strictEqual(t.film().length, 6); assert.strictEqual(t.step(), '3'); assert.strictEqual(t.q('.rmk-ftitle').textContent, 'Cats'); assert.strictEqual(t.made.length, 1); assert.strictEqual(t.made[0].f.scenes.length, 6); assert.strictEqual(typeof t.made[0].d.frame, 'function'); assert.match(t.status(), /clips used your own Modal credit/); assert.doesNotMatch(t.status(), /Only free plans/); assert.strictEqual(t.q('.rmk-fmore').hidden, true);
  for (const c of t.calls.filter((x) => x.p === '/v1/media')) { assert.strictEqual(c.b.freeOnly, true); assert.strictEqual(c.b.maker, 'builtin'); } for (const c of t.calls.filter((x) => x.p === '/v1/chat')) assert.strictEqual(c.x.headers['X-Syok-Mode'], 'free');
});
test('Stop: the clip on its way is kept, no other one is sent, and the ready ones can become a film for free', async () => {
  let t; t = rig({ api: (p, b, calls) => { if (/\/status\//.test(p) && calls.filter((c) => c.p === FILM).length === 3) t.q('.rmk-fstop').click(); } }); await t.words(); await t.pick(); t.tick(); await t.press('.rmk-ftest', 80); await t.press('.rmk-frest', 250);
  assert.strictEqual(t.film().length, 3); assert.strictEqual(t.step(), 'clip'); assert.match(t.status(), /3 of 6 clips are ready/); assert.strictEqual(t.q('.rmk-frest').textContent, 'Make the other 3 (up to about $0.55)'); assert.strictEqual(t.q('.rmk-fjoin').textContent, 'Make the film from these 3 (free)');
  assert.strictEqual(t.q('.rmk-fnums').children.length, 3); await t.press('.rmk-fjoin', 80); assert.strictEqual(t.film().length, 3); assert.strictEqual(t.made[0].f.scenes.length, 3); assert.strictEqual(t.step(), '3');
});
test('a clip that may have started ends the row; only its own button with the price sends another', async () => {
  const t = rig({ api: (p, b, calls) => { if (p === FILM && calls.filter((c) => c.p === FILM).length === 2) throw err(502, { error: 'Modal took too long to answer' }); } }); await t.words(); await t.pick(); t.tick(); await t.press('.rmk-ftest', 80); await t.press('.rmk-frest', 150);
  assert.strictEqual(t.film().length, 2); assert.match(t.q('.rmk-fch').textContent, /Clip 2 may have started/); assert.match(t.q('.rmk-fcn').textContent, /not sent again by itself/); assert.strictEqual(t.real().shots[1].state, 'unsure'); await t.press('.rmk-fretry', 80); assert.strictEqual(t.film().length, 3); assert.strictEqual(t.real().shots[1].state, 'done');
});
test('what stops it before anything is paid: not connected, country, no storage, a person in the picture, no plan', async () => {
  const no = async (o, re) => { const t = rig(o); await t.words(); await t.pick(); t.tick(); await t.press('.rmk-ftest', 120); assert.strictEqual(t.film().length, 0); assert.match(t.status(), re); assert.strictEqual(t.step(), '2'); assert.strictEqual(t.q('.rmk-ftest').disabled, false); return t; };
  const a = await no({ api: (p) => { if (/mask\/where/.test(p)) throw err(400, { error: 'no_key', message: 'x' }); } }, /Connect Modal first/); assert.strictEqual(a.q('.rmk-fconn a').getAttribute('href'), '/app/?page=providers');
  await no({ api: (p) => { if (/mask\/where/.test(p)) throw err(451, { error: 'territory' }); } }, /not available where you are/); await no({ noStore: true }, /storage could not save.*Nothing was sent/);
  const p = await no({ api: (p, b) => (p === '/v1/chat' && b.image ? { text: '{"people":true,"words":false}' } : undefined) }, /kept showing a person/); assert.strictEqual(p.calls.filter((c) => c.p === '/v1/media').length, 4);
  await no({ api: (p, b) => (p === '/v1/chat' && /realistic film/.test(b.messages[0].content) ? { text: 'A man walks' } : undefined) }, /usable plan/);
});
test('a page that was closed: the saved film finds its clip again without a new send', async () => {
  const t = rig(); await t.words(); await t.pick(); t.tick(); await t.press('.rmk-ftest', 80); const o = JSON.parse(JSON.stringify(t.saved.find((x) => x.film.real && x.film.real.shots[0].state === 'sent'))); assert.ok(o);
  const t2 = rig(); assert.strictEqual(t2.ui.open(O.parse(JSON.stringify(o))), true); await wait(80); assert.strictEqual(t2.film().length, 0); assert.strictEqual(t2.step(), 'clip'); assert.strictEqual(t2.q('.rmk-fch').textContent, 'Your test clip is ready');
  await t2.press('.rmk-frest'); assert.match(t2.status(), /Tick both boxes/); assert.strictEqual(t2.film().length, 0, 'the ticks are asked again');
});
test('a filmed video is never replaced by the free drawn one, and its picture is not used as a drawn thing', async () => {
  const t = rig({ len: 15, scenes: 5 }); await t.words(); await t.pick(); t.tick(); assert.match(t.q('.rmk-fpay').textContent, /3 clips, 15 seconds.*\$0\.55/); await t.press('.rmk-ftest', 80); await t.press('.rmk-frest', 200); assert.strictEqual(t.step(), '3'); const id = t.saved.at(-1).id; assert.ok(t.saved.at(-1).video); assert.strictEqual(t.saved.at(-1).frames[0].atSeconds, 200);
  t.q('.rmk-fwords').click(); t.q('.rmk-fhow input[value="drawn"]').click(); assert.strictEqual(t.q('.rmk-fmake').hidden, false); await t.press('.rmk-fmake', 200); assert.notStrictEqual(t.saved.at(-1).id, id); assert.ok(!t.calls.some((c) => /^drop/.test(c.p))); assert.strictEqual(t.film().length, 3);
});
test('a clip gone from the storage is fetched from Modal again for free; saved data is checked', async () => {
  let gone = true; const t = rig({ gone: () => gone && !(gone = false) }); await t.words(); await t.pick(); t.tick(); await t.press('.rmk-ftest', 100); assert.strictEqual(t.film().length, 1); assert.strictEqual(t.calls.filter((c) => /\/save\//.test(c.p)).length, 2);
  const f = mk(6, 30), s = (x) => Object.assign({ photo: 'p', action: 'a', state: 'done', job: jobId(1), url: 'https://a.b/c.mp4' }, x); assert.strictEqual(RF.readSaved({ ids: [1], shots: [s()] }, f), null); assert.strictEqual(RF.readSaved({ ids: [0, 9], shots: [s(), s()] }, f), null);
  const bad = RF.readSaved({ ids: [0, 3], shots: [s({ url: 'javascript:alert(1)' }), s({ state: 'sent', job: '../x' })] }, f); assert.strictEqual(bad.shots[0].url, ''); assert.strictEqual(bad.shots[0].state, 'sent'); assert.strictEqual(bad.shots[1].job, ''); assert.strictEqual(bad.shots[1].state, 'unsure');
});
test('games keep only the drawn film, and a page without this part looks as before', async () => {
  const t = rig({ quiz: true }); await t.words(); assert.strictEqual(t.q('.rmk-fhow input[value="real"]').disabled, true); assert.match(t.q('.rmk-fwhy').textContent, /guessing games/); await t.press('.rmk-fmake', 80); assert.strictEqual(t.q('.rmk-fhow input[value="real"]').disabled, true);
  const o = rig({ noReal: true }); await o.words(); assert.strictEqual(o.q('.rmk-fhow').hidden, true); assert.strictEqual(o.q('.rmk-fmake').hidden, false);
});
test('a send without any answer ends as "may have started"; when the answer comes late its job is still written down', async () => {
  let late; const kept = [], s = { photo: 'p', action: 'a cat walks', state: 'wait', job: '', url: '', note: '' }; let n = 0;
  await RF.send(s, PIC, { paid: true, outside: true, limit: 20, keep: async () => { kept.push(s.state); return true; }, api: () => { n++; return new Promise((ok) => { late = ok; }); } }); assert.strictEqual(s.state, 'unsure'); assert.strictEqual(n, 1);
  late({ job: jobId(9) }); await wait(10); assert.strictEqual(s.state, 'sent'); assert.strictEqual(s.job, jobId(9)); assert.strictEqual(kept.at(-1), 'sent');
});
test('trying a ready clip again never loses the paid one: refused, unclear or failed, the old clip comes back with the reason', async () => {
  for (const [k, answer, re] of [['refused', () => { throw err(429, { error: 'Slow down' }); }, /No clip was started/], ['unclear', () => { throw err(502, { error: 'x' }); }, /may have started/], ['failed', () => ({ job: jobId(5) }), /could not finish/]]) {
    const t = rig({ api: (p, b, calls) => { const n = calls.filter((c) => c.p === FILM).length; if (p === FILM && n === 2) return answer(); if (k === 'failed' && p.endsWith('/status/' + jobId(5))) return { kind: 'film', swap: { state: 'error', message: 'broke' } }; } });
    await t.words(); await t.pick(); t.tick(); await t.press('.rmk-ftest', 80); const first = t.real().shots[0]; await t.press('.rmk-fretry', 120); assert.strictEqual(t.film().length, 2, k);
    const now = t.real().shots[0]; assert.strictEqual(now.state, 'done', k); assert.strictEqual(now.job, first.job); assert.strictEqual(now.url, first.url); assert.match(t.q('.rmk-fcn').textContent, /earlier clip is still here/); assert.match(t.q('.rmk-fcn').textContent, re); assert.match(t.status(), re);
  }
});
test('no answer from the check for people: nothing is sent; saved words with a person are refused at the send itself', async () => {
  for (const bad of [() => { throw err(402, { error: 'plan' }); }, () => ({ text: 'looks nice' })]) { const t = rig({ api: (p, b) => (p === '/v1/chat' && b.image ? bad() : undefined) }); await t.words(); await t.pick(); t.tick(); await t.press('.rmk-ftest', 120); assert.strictEqual(t.film().length, 0); assert.match(t.status(), /check for people.*nothing was sent/); }
  let n = 0; await assert.rejects(RF.send({ photo: 'A man and a small child', action: 'They walk', state: 'wait' }, PIC, { paid: true, outside: true, keep: async () => true, api: async () => { n++; } }), /person.*Nothing was sent/); assert.strictEqual(n, 0);
});
const back = (k, saved) => ({ open: JSON.parse(JSON.stringify(k.open)), order: O.parse(JSON.stringify(saved.filter((x) => x.id === k.open.id).at(-1) || null)) });
test('a reload brings the same screen back: typed words, Real footage, the length; the ticks are asked again', async () => {
  const k = {}, t = rig({ keep: k }); await t.words(); const el = t.q('.rmk-frows [data-i="1"][data-k="say"]'); el.value = 'My own sentence.'; el.dispatchEvent(new el.ownerDocument.defaultView.Event('input', { bubbles: true })); await t.pick(); await wait(60);
  assert.strictEqual(k.open.words[1].say, 'My own sentence.'); assert.strictEqual(k.open.how, 'real'); const t2 = rig({ keep: {} }); assert.strictEqual(t2.ui.restore(back(k, t.saved)), true); await wait();
  assert.strictEqual(t2.step(), '2'); assert.strictEqual(t2.q('.rmk-frows [data-i="1"][data-k="say"]').value, 'My own sentence.'); assert.strictEqual(t2.q('.rmk-fhow input[value="real"]').checked, true); assert.strictEqual(t2.q('.rmk-fchange').value, 'a cat has a busy day'); assert.strictEqual(t2.q('.rmk-foutside').checked, false); assert.match(t2.status(), /Opened where you left off/); assert.strictEqual(t2.film().length, 0);
});
test('a reload before the words are written keeps the description; nothing open means an empty page; typing first wins', async () => {
  const k = {}, t = rig({ keep: k }), c = t.q('.rmk-fchange'); c.value = 'a dog learns to surf'; c.dispatchEvent(new c.ownerDocument.defaultView.Event('input', { bubbles: true })); await wait(20); assert.strictEqual(k.open.id, '');
  const t2 = rig(); assert.strictEqual(t2.ui.restore(back(k, [])), true); assert.strictEqual(t2.q('.rmk-fchange').value, 'a dog learns to surf'); assert.strictEqual(t2.step(), '1'); assert.strictEqual(rig().ui.restore(null), false);
  const t3 = rig(), d = t3.q('.rmk-fchange'); d.value = 'new idea'; d.dispatchEvent(new d.ownerDocument.defaultView.Event('input', { bubbles: true })); assert.strictEqual(t3.ui.restore(back(k, [])), false); assert.strictEqual(d.value, 'new idea');
});
test('a reload while a paid clip is being made finds it again and sends nothing; a finished film shows its video', async () => {
  const k = {}, t = rig({ keep: k, len: 15, scenes: 5 }); await t.words(); await t.pick(); t.tick(); await t.press('.rmk-ftest', 100); const sent = t.saved.find((x) => x.film.real && x.film.real.shots[0].state === 'sent');
  const t2 = rig(); assert.strictEqual(t2.ui.restore({ open: Object.assign({}, k.open, { id: sent.id }), order: O.parse(JSON.stringify(sent)) }), true); await wait(80); assert.strictEqual(t2.step(), 'clip'); assert.strictEqual(t2.q('.rmk-fch').textContent, 'Your test clip is ready'); assert.strictEqual(t2.film().length, 0);
  const done = O.parse(JSON.stringify(t.saved.at(-1))), t5 = rig(); t5.ui.restore({ open: Object.assign({}, k.open, { id: done.id }), order: done }); assert.strictEqual(t5.step(), 'clip'); assert.strictEqual(t5.status(), 'Opened where you left off.'); // no Back button there
  await t.press('.rmk-frest', 250); await wait(40); assert.strictEqual(k.open.step, '3'); const t3 = rig(); t3.ui.restore(back(k, t.saved)); await wait(); assert.strictEqual(t3.step(), '3'); assert.strictEqual(t3.q('.rmk-fvideo').getAttribute('src'), 'https://r.example/v.mp4'); assert.ok(t3.status().includes('press ' + t3.q('.rmk-fnew').textContent + '.'), t3.status());
  const old = back(k, t.saved); old.open.at = Date.now() - 2 * 36e5; const t4 = rig(); assert.strictEqual(t4.ui.restore(old), false); assert.strictEqual(t4.step(), '1');
});
test('the film files are not on Modal yet: said before the press; the press starts no clip and leaves Make 1 test clip', async () => {
  const t = rig({ api: (p) => { if (/h3\/health$/.test(p)) return { film: { ready: false } }; if (p === FILM) throw err(409, { weights: 'downloading', message: 'x' }); } }); await t.words(); await t.pick(); await wait(); assert.match(t.q('.rmk-fconn').textContent, /First time only.*23 GB/); assert.strictEqual(t.q('.rmk-fconn').hidden, false);
  t.tick(); await t.press('.rmk-ftest', 120); assert.strictEqual(t.film().length, 1); assert.strictEqual(t.step(), '2'); assert.match(t.status(), /No clip was started.*half an hour/); assert.strictEqual(t.q('.rmk-ftest').textContent, 'Make 1 test clip'); assert.strictEqual(t.real().shots[0].state, 'wait');
  const f = mk(6, 30), s = { photo: 'p', action: 'a', state: 'failed', job: '', url: '', note: 'files' }; assert.strictEqual(RF.readSaved({ ids: [0], shots: [s] }, f).shots[0].state, 'wait');
});
test('the note of what is open is one file in the user\'s own storage, never a row under All tasks', async () => {
  const files = [], texts = {}; let n = 0; const raw = async (p, x) => { if (x && x.method === 'PUT') { const f = { id: 'f' + ++n, name: decodeURIComponent(/name=([^&]*)/.exec(p)[1]), folder: O.FOLDER, url: 'https://r.example/' + n, createdAt: n }; files.push(f); texts[f.url] = x.body; return { ok: true, json: async () => ({ file: f }) }; } if (x && x.method === 'DELETE') { files.splice(files.findIndex((f) => p.endsWith(f.id)), 1); return { ok: true }; } return { ok: true, json: async () => ({ files: files.slice() }) }; }, get = async (u) => ({ ok: true, text: async () => texts[u] });
  const order = O.makeFilm({ film: mk(3, 15) }, Date.now(), 0.5); await O.save(raw, order); for (let i = 0; i < 4; i++) await O.saveOpen(raw, { v: 1, id: order.id, step: '2', change: 'v' + i });
  assert.strictEqual(files.length, 2); assert.strictEqual((await O.list(raw, get)).length, 1); const got = await O.readOpen(raw, get); assert.strictEqual(got.open.change, 'v3'); assert.strictEqual(got.order.id, order.id);
});
test('safe to leave only when the storage has confirmed it; an older note never covers a newer film; a film that was not saved leaves the description', async () => {
  const type = (t, v) => { const el = t.q('.rmk-frows [data-i="0"][data-k="say"]'); el.value = v; el.dispatchEvent(new el.ownerDocument.defaultView.Event('input', { bubbles: true })); };
  const k = { slow: 60 }, t = rig({ keep: k }); await t.words(); await wait(200); assert.strictEqual(t.ui.safe(), true); type(t, 'Slow words.'); assert.strictEqual(t.ui.safe(), false); await wait(20); assert.strictEqual(t.ui.safe(), false, 'still on its way'); await wait(150); assert.strictEqual(t.ui.safe(), true);
  k.fail = true; type(t, 'Never stored.'); await wait(150); assert.strictEqual(t.ui.safe(), false);
  const b = back(k, t.saved); b.open.at = b.order.updatedAt - 1; const t2 = rig(); t2.ui.restore(b); assert.strictEqual(t2.q('.rmk-frows [data-i="0"][data-k="say"]').value, b.order.film.scenes[0].say);
  const k3 = {}, t3 = rig({ keep: k3, noStore: true }); await t3.words(); await wait(60); assert.strictEqual(t3.ui.safe(), false); const t4 = rig(); assert.strictEqual(t4.ui.restore({ open: k3.open, order: null }), true); assert.strictEqual(t4.step(), '1'); assert.strictEqual(t4.q('.rmk-fchange').value, 'a cat has a busy day');
});
test('every clip is asked to show what its own sentences are about; a plan that slid out of step is asked for again', async () => {
  const f = mk(3, 15); f.pictures = [{ name: 'kitten', english: 'orange kitten', draw: 'x' }, { name: 'fish', english: 'fried fish', draw: 'y' }]; f.scenes[0].picture = 0; f.scenes[1].picture = 0; f.scenes[2].picture = 1; const ids = RF.pick(f), p = RF.planPrompt(f, ids, {}); assert.deepStrictEqual(p.about, [['orange kitten'], ['orange kitten'], ['fried fish']]); assert.deepStrictEqual(JSON.parse(p.user).clips[1], { clip: 2, sentences: 'Words 1.', about: ['orange kitten'] });
  const k = { photo: 'A small orange kitten on the kitchen floor', action: 'It walks slowly' }, fish = { photo: 'A golden fried fish on a plate', action: 'Steam rises slowly' }, j = (a) => JSON.stringify({ shots: a }); assert.throws(() => RF.readPlan(j([k, fish, k]), 3, p.about), /Clip 2 must show orange kitten/); assert.strictEqual(RF.readPlan(j([k, k, fish]), 3, p.about).length, 3);
  assert.throws(() => RF.readPlan(j([k, k, { photo: fish.photo, action: 'The kitten jumps to the fish' }]), 3, p.about), /clip 3 the action has orange kitten/); assert.throws(() => RF.readPlan(j([k, k, { photo: fish.photo, action: 'The fish slides off the plate onto the floor' }]), 3, p.about), /fried fish moves by itself/); assert.strictEqual(RF.readPlan(j([{ photo: k.photo, action: 'The kitten rolls over on the floor' }, k, fish]), 3, p.about).length, 3); f.pictures[0].draw = 'small orange kitten, standing on hind legs, white paws'; assert.match(RF.planPrompt(f, ids, {}).user, /small orange kitten, white paws/); assert.doesNotMatch(p.system, /strip|frame/);
  let n = 0; const t = rig({ api: (path, b) => { if (path === '/v1/chat' && /realistic film of exactly/.test(b.messages[0].content)) { n++; const m = JSON.parse(b.messages[1].content).clips.length; return { text: j(Array.from({ length: m }, () => (n === 1 ? fish : { photo: 'An orange cat on a table', action: 'The cat walks slowly' }))) }; } } }); await t.words(); await t.pick(); t.tick(); await t.press('.rmk-ftest', 100); assert.strictEqual(n, 2); assert.match(t.real().shots[0].photo, /orange cat/); assert.strictEqual(t.film().length, 1);
});
test('Try this clip again asks for new words first, for that clip only', async () => {
  const t = rig(); await t.words(); await t.pick(); t.tick(); await t.press('.rmk-ftest', 80); const other = t.real().shots[1].photo; await t.press('.rmk-fretry', 100); assert.strictEqual(t.film().length, 2); assert.match(t.film()[1].form, /turns its head/); assert.match(t.real().shots[0].photo, /beside a window/); assert.strictEqual(t.real().shots[1].photo, other);
});
test('a complete plan that is not perfect is used when the free AI gives nothing better', async () => {
  let n = 0; const t = rig({ api: (path, b) => { if (path === '/v1/chat' && /realistic film of exactly/.test(b.messages[0].content)) { if (n++) throw err(503, { error: 'busy' }); return { text: JSON.stringify({ shots: Array.from({ length: 6 }, (_, i) => ({ photo: 'A bowl of water on a table, view ' + i, action: 'Light moves over the water' })) }) }; } } }); await t.words(); await t.pick(); t.tick(); await t.press('.rmk-ftest', 100); assert.strictEqual(t.step(), 'clip'); assert.match(t.real().shots[0].photo, /bowl of water/); assert.strictEqual(t.film().length, 1);
});
