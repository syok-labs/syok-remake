const test = require('node:test'); const assert = require('node:assert');
const S = require('../src/shotlist.js');
const PIC = 'data:image/jpeg;base64,QUJD', MP4 = 'data:video/mp4;base64,QUJD';

/* a small fake of the Syok file storage */
function store(opts) {
  opts = opts || {}; const files = []; let n = 0;
  const apiRaw = async (path, o) => {
    o = o || {}; const u = new URL('https://x' + path), id = u.pathname.split('/')[4];
    const ok = (j) => ({ ok: true, status: 200, json: async () => j });
    if (o.method === 'PUT') {
      if (opts.failPut && opts.failPut(u.searchParams.get('folder'))) return { ok: false, status: 403, json: async () => ({ message: 'Not enough space.' }) };
      const f = { id: 'f' + ++n, name: u.searchParams.get('name'), folder: u.searchParams.get('folder'), url: 'https://store.test/m/f' + n, createdAt: n, body: o.body, type: o.headers['Content-Type'] };
      files.push(f); return ok({ file: f });
    }
    if (o.method === 'DELETE') { files.splice(files.findIndex((f) => f.id === id), 1); return ok({}); }
    return ok({ files });
  };
  const fetchFn = async (url) => { const f = files.find((x) => x.url === url); return { ok: !!f, text: async () => f.body }; };
  return { files, apiRaw, fetchFn, lists: () => files.filter((f) => f.folder === S.FOLDER) };
}
function sample(n) {
  const l = S.make('Cave', 1e12, 0.5);
  for (let i = 1; i <= n; i++) { const s = S.newShot('SH0' + i, 'The camera moves in slowly.', 5); s.first = { name: 'a.jpg', src: PIC, w: 1600, h: 900 }; l.shots.push(s); }
  return S.giveKeys(l);
}
function deps(st, list, api, extra) {
  return Object.assign({ api, apiRaw: st.apiRaw, picture: async (p) => p.src, save: () => S.save(st.apiRaw, list, 2e12), changed() {}, sleep: async () => {} }, extra);
}

test('parse: one shot per line, with names and lengths', () => {
  const r = S.parse('SH07: Rain falls (5s)\n\n2. She turns [3 sec]\n- The fire goes out\n24mm lens, wide shot');
  assert.deepStrictEqual(r.shots.map((s) => [s.label, s.prompt, s.wantSec, s.seconds]), [['SH07', 'Rain falls', 5, 5], ['2', 'She turns', 3, 3], ['3', 'The fire goes out', 0, 5], ['4', '24mm lens, wide shot', 0, 5]]);
});
test('parse: a Markdown table inside a longer document, time ranges, unused columns are named', () => {
  const r = S.parse('# Title\n\n| Word | Note |\n|---|---|\n| a | b |\n\n| # | Time | Picture | Tool |\n|---|---|---|---|\n| 4a | 0:35\u20130:42 | **Wide** a \\| b | I |\n| 4b | 1:58-2:01 | Close | I |\n| 5 | | | I |\n\ntext');
  assert.ok(r.ok, r.error);
  assert.deepStrictEqual(r.shots.map((s) => [s.label, s.wantSec, s.seconds, s.prompt]), [['4a', 7, 5, 'Wide a | b'], ['4b', 3, 3, 'Close']]);
  assert.ok(r.notes.some((n) => /1 row has no description/.test(n)) && r.notes.some((n) => /Columns not used: tool/.test(n)), r.notes.join());
});
test('parse: CSV with quotes, commas and line breaks; cells pasted from a spreadsheet; the template itself', () => {
  const r = S.parse('\uFEFFShot,Seconds,Prompt,First picture\r\nA1,3,"He says ""no"", then\nleaves",one.jpg\r\n');
  assert.deepStrictEqual([r.shots[0].label, r.shots[0].seconds, r.shots[0].prompt, r.shots[0].firstName], ['A1', 3, 'He says "no", then leaves', 'one.jpg']);
  assert.strictEqual(S.parse('Shot\tPrompt\n1\tRain, wind\n2\tFire').shots[0].prompt, 'Rain, wind');
  assert.strictEqual(S.parse(require('../src/shotlist-ui.js').TEMPLATE).shots.length, 2);
});
test('parse: plain errors, twin names, too many shots, too long text', () => {
  assert.ok(!S.parse('  ').ok);
  assert.match(S.parse('| A | B |\n|---|---|\n| 1 | 2 |').error, /Prompt/);
  const t = S.parse('SH1: a b c\nSH1: d e f'); assert.deepStrictEqual(t.shots.map((s) => s.label), ['SH1', 'SH1 (2)']); assert.strictEqual(t.notes.length, 1);
  assert.match(S.parse(Array(61).fill('walks on').join('\n')).error, /61 shots/);
  const long = S.parse('x'.repeat(2500)); assert.strictEqual(long.shots[0].prompt.length, 2000); assert.match(long.notes[0], /cut at 2000/);
});
test('pictures are placed by name: newest version wins, working copies lose, unknown files are named', () => {
  const shots = S.parse('SH08: a walk\nSH09: a rest\nSH10: a run').shots;
  const files = ['N_S1E01_SC04_SH08_FF_v01.jpg', 'N_S1E01_SC04_SH08_FF_v02.jpg', 'N_S1E01_SC04_SH08_FF_wetsrc_v09.jpg', 'N_S1E01_SC04_SH08_LF_v01.jpg', 'shot9_first.png', 'SH10.png', 'cat.png'].map((name) => ({ name }));
  const m = S.matchPictures(shots, files);
  assert.deepStrictEqual(m.picks.map((p) => [p.label, p.which, files[p.index].name]), [['SH08', 'first', 'N_S1E01_SC04_SH08_FF_v02.jpg'], ['SH08', 'last', 'N_S1E01_SC04_SH08_LF_v01.jpg'], ['SH09', 'first', 'shot9_first.png'], ['SH10', 'first', 'SH10.png']]);
  assert.deepStrictEqual(m.unmatched, ['cat.png']);
});
test('pictures: a file named in the list wins; two episodes with the same shot number are never guessed', () => {
  const a = S.parse('Shot,Prompt,First picture\nSH01,walks on,SH01_FF_v01.jpg').shots;
  assert.strictEqual(S.matchPictures(a, [{ name: 'SH01_FF_v03.jpg' }, { name: 'SH01_FF_v01.jpg' }]).picks[0].index, 1);
  const two = [{ name: 'S1E01_SH01_FF.jpg' }, { name: 'S1E02_SH01_FF.jpg' }];
  const m = S.matchPictures(S.parse('SH01: walks on').shots, two); assert.strictEqual(m.picks.length, 0); assert.match(m.notes[0], /more than one scene or episode/);
  assert.strictEqual(S.matchPictures(S.parse('S1E02_SH01: walks on').shots, two).picks[0].index, 1);
  assert.strictEqual(S.matchPictures(S.parse('Shot,Prompt\nS1E02_SH01,walks on').shots, two).picks[0].index, 1);
});
test('reading a changed list keeps pictures and clips of the same shot, and never drops a shot that has clips', () => {
  const l = sample(3); l.shots[2].takes = [{ url: 'https://a/b', n: 1 }];
  const m = S.mergeShots(l.shots, S.parse('SH01: New words here').shots);
  assert.deepStrictEqual(m.shots.map((s) => s.label), ['SH01', 'SH03']);
  assert.strictEqual(m.shots[0].prompt, 'New words here'); assert.ok(m.shots[0].first); assert.deepStrictEqual(m.keptOld, ['SH03']);
});
test('checks: missing picture blocks; long shots and wrong shapes only warn; cost counts new complete shots only', () => {
  const l = sample(4); l.shots[1].first = null; l.shots[2].takes = [{ url: 'https://a/b', n: 1 }]; l.shots[0].wantSec = 8; l.shots[3].first.w = 1200;
  assert.ok(!S.checkShot(l.shots[1], l).ok); assert.match(S.checkShot(l.shots[0], l).warn[0], /8 s/); assert.match(S.checkShot(l.shots[3], l).warn[0], /16:9/);
  assert.deepStrictEqual(S.toMake(l).map((s) => s.label), ['SH01', 'SH04']); assert.strictEqual(S.cost(2).usd, 0.58);
});
test('save and open: pictures go to storage once, one file per list, no picture data inside it', async () => {
  const st = store(), l = sample(1);
  await S.save(st.apiRaw, l, 1); await S.save(st.apiRaw, l, 2);
  assert.strictEqual(st.files.filter((f) => f.folder === S.PIC_FOLDER).length, 1); assert.strictEqual(st.lists().length, 1);
  assert.ok(!/base64/.test(st.lists()[0].body));
  const r = await S.loadAll(st.apiRaw, st.fetchFn); assert.strictEqual(r.lists[0].shots[0].first.url, l.shots[0].first.url); assert.strictEqual(r.unreadable, 0);
  await S.remove(st.apiRaw, l.id); assert.strictEqual(st.lists().length, 0);
});
test('parseSaved is strict: bad links dropped, bad files refused, a clip that was starting is flagged, not offered as new', () => {
  assert.strictEqual(S.parseSaved('{}'), null); assert.strictEqual(S.parseSaved('x'), null);
  const l = sample(2); l.shots[0].first = { name: 'x', url: 'javascript:alert(1)' }; l.shots[1].status = 'starting';
  const c = S.parseSaved(S.serialize(l)); assert.strictEqual(c.shots[0].first, null);
  assert.strictEqual(c.shots[1].status, 'failed'); assert.match(c.shots[1].error, /may already have been charged/); assert.strictEqual(S.toMake(c).length, 0);
});
test('makeAll refuses without confirmation and calls nothing', async () => {
  let n = 0; const st = store(), l = sample(1);
  await assert.rejects(S.makeAll(l.shots, l, deps(st, l, async () => { n++; }), {}), /confirmation/);
  await assert.rejects(S.makeAll(l.shots, l, deps(st, l, async () => { n++; }), { confirmed: 'yes' }), /confirmation/);
  assert.strictEqual(n, 0);
});
test('makeAll: the list is saved before the paid call and with the job code; clips are stored; words are sent as written', async () => {
  const st = store(), l = sample(2), bodies = [], seen = []; let polls = 0; l.shots[0].last = { name: 'b.jpg', src: PIC, w: 1600, h: 900 };
  const api = async (p, o) => {
    const saved = JSON.parse(st.lists().slice(-1)[0].body).shots;
    if (p === '/v1/gen/run') { bodies.push(JSON.parse(o.body)); seen.push(saved[bodies.length - 1].status); return { pending: true, job: 'job' + bodies.length + 'xx' }; }
    if (++polls % 2) { seen.push(saved[bodies.length - 1].job); return { pending: true }; }
    return { url: MP4, kind: 'video' };
  };
  const r = await S.makeAll(l.shots, l, deps(st, l, api), { confirmed: true });
  assert.deepStrictEqual(r, { done: 2, stopped: '' });
  assert.deepStrictEqual(seen, ['starting', 'job1xx', 'starting', 'job2xx']);
  assert.deepStrictEqual(bodies[0], { provider: 'modal', model: 'ltx-i2v', prompt: 'The camera moves in slowly.', images: [PIC], aspect: '16:9', resolution: '720p', duration: 5, raw: true, lastImage: PIC });
  assert.ok(!('lastImage' in bodies[1]));
  assert.ok(l.shots.every((s) => s.status === 'check' && s.takes.length === 1 && !s.job));
  assert.strictEqual(st.files.filter((f) => f.folder === S.CLIP_FOLDER && f.type === 'video/mp4').length, 2);
});
test('makeAll stops at the first failure, starts nothing after it and never repeats a paid call', async () => {
  const st = store(), l = sample(3); let runs = 0;
  const api = async () => { runs++; const e = new Error('Connect your Modal GPU first'); e.code = 'no_key'; throw e; };
  const r = await S.makeAll(l.shots, l, deps(st, l, api), { confirmed: true });
  assert.strictEqual(runs, 1); assert.strictEqual(r.stopped, 'error'); assert.strictEqual(r.label, 'SH01');
  assert.match(l.shots[0].error, /Nothing was charged/); assert.strictEqual(l.shots[1].status, 'ready');
});
test('an unclear failure of the paid call says it may have started', async () => {
  const st = store(), l = sample(1); let runs = 0;
  await S.makeAll(l.shots, l, deps(st, l, async () => { runs++; throw new TypeError('Failed to fetch'); }), { confirmed: true });
  assert.strictEqual(runs, 1); assert.match(l.shots[0].error, /may have started/); assert.strictEqual(S.toMake(l).length, 0);
});
test('if the list cannot be saved first, nothing is started', async () => {
  const st = store({ failPut: () => true }), l = sample(1); let runs = 0;
  await S.makeAll(l.shots, l, deps(st, l, async () => { runs++; }), { confirmed: true });
  assert.strictEqual(runs, 0); assert.match(l.shots[0].error, /Not enough space\. Nothing was started/); assert.strictEqual(l.shots[0].status, 'ready');
});
test('a clip that cannot be stored stays in memory with its job, and saving again costs nothing', async () => {
  let full = true; const st = store({ failPut: (f) => full && f === S.CLIP_FOLDER }), l = sample(1); let runs = 0;
  const d = deps(st, l, async (p) => { if (p === '/v1/gen/run') { runs++; return { pending: true, job: 'job1xx' }; } return { url: MP4 }; });
  await S.makeAll(l.shots, l, d, { confirmed: true });
  assert.strictEqual(l.shots[0].temp, MP4); assert.match(l.shots[0].error, /not charged again/); assert.ok(!/base64/.test(S.serialize(l)));
  full = false; assert.strictEqual(await S.storeTake(l.shots[0], l, d, l.shots[0].temp), true);
  assert.strictEqual(runs, 1); assert.strictEqual(l.shots[0].takes.length, 1); assert.ok(!l.shots[0].temp && !l.shots[0].job);
});
test('follow: dropped connections keep the job; a real "could not make it" ends it', async () => {
  const st = store(), l = sample(1), s = l.shots[0]; s.job = 'job1xx'; let n = 0;
  assert.strictEqual(await S.follow(s, l, deps(st, l, async () => { n++; throw new Error("Your Modal GPU isn't answering."); })), false);
  assert.strictEqual(n, 5); assert.strictEqual(s.job, 'job1xx'); assert.match(s.error, /free/);
  await S.follow(s, l, deps(st, l, async () => { throw new Error("Your Modal GPU couldn't make this one: out of memory."); }));
  assert.strictEqual(s.job, ''); assert.strictEqual(s.status, 'failed');
});
test('stop: the clip being made finishes, the next one is not started; a second take keeps the first', async () => {
  const st = store(), l = sample(2), control = { stop: false }; let runs = 0;
  const d = deps(st, l, async () => { runs++; control.stop = true; return { url: MP4 }; });
  assert.deepStrictEqual(await S.makeAll(l.shots, l, d, { confirmed: true, control }), { done: 1, stopped: 'you' }); assert.strictEqual(runs, 1);
  await S.makeAll([l.shots[0]], l, d, { confirmed: true }); assert.deepStrictEqual(l.shots[0].takes.map((t) => t.n), [1, 2]); assert.strictEqual(l.shots[0].pick, 1);
});
