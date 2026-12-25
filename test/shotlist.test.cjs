const test = require('node:test'); const assert = require('node:assert');
const S = require('../src/shotlist.js'); const T = require('../src/tasks.js'); const O = require('../src/orders.js'); const P = require('../src/pipeline.js');
const V = require('../src/visioncheck.js'); const FT = require('../src/finaltest.js'); const core = require('../src/core.js');
let k = 0;
const row = (o) => Object.assign(S.blankRow('k' + (++k)), { action: 'A baker opens the door', seconds: '4' }, o);
const errs = (c) => c.items.flatMap((i) => i.problems.filter((p) => p.level === 'error').map((p) => p.text));
const PIC = { url: 'https://media.example/m/a.jpg', by: 'you' };

test('the clip limit is the engine limit already in the code, and the prices match the Final test card', () => {
  assert.strictEqual(S.MAX_CLIP_SEC, core.maxSceneSecFor('wan')); assert.strictEqual(S.MAX_CLIP_SEC, P.CLIP_SEC);
  assert.strictEqual(S.PRICES.clipPerSecond, FT.PRICES.wanPerSecond['720P']); assert.strictEqual(S.LIMITS.scenes, T.MAX_SCENES);
});
test('seconds: the usual ways to write a length, and plain refusals', () => {
  for (const [t, n] of [['4', 4], ['4s', 4], ['4.5 sec', 4.5], ['4,5', 4.5], ['~6 seconds', 6], ['0:05', 5], ['1:20', 80], ['1 min', 60], ['0:52\u20130:58', 6], ['0:58 - 1:05', 7], ['1:59:58-2:00:03', 5]]) assert.strictEqual(S.parseSeconds(t).sec, n, t);
  assert.strictEqual(S.parseSeconds(' ').empty, true);
  for (const t of ['-5', 'long', '3-4', '0:10-0:05', 'NaN', '1e3', '5 bananas']) { const r = S.parseSeconds(t); assert.strictEqual(r.ok, false, t); assert.ok(r.reason, t); }
});
test('example file: reads back with no problem, and the long shot is split', () => {
  const r = S.parseCsv(S.EXAMPLE_CSV); assert.ok(r.ok); assert.deepStrictEqual(r.notes, []);
  assert.strictEqual(r.rows[1].action, 'Hands knead dough on a floured table, slowly'); assert.strictEqual(r.rows[2].sound, 'Baker: "Just in time."');
  const c = S.checkRows(r.rows); assert.ok(c.ok); assert.strictEqual(c.shots, 3); assert.strictEqual(c.scenes, 5); assert.strictEqual(c.totalSec, 21);
  assert.deepStrictEqual(c.items[1].parts.map((p) => p.seconds), [4, 4, 4]);
});
test('CSV: forgiving headers, semicolons, tabs, line breaks in quotes, joined and unused columns', () => {
  const r = S.parseCsv('Scene No.;DESCRIPTION;Duration (sec);Shot Size;Camera Movement;Dialogue;SFX;Start Frame;Budget\n7;"Bread\nrises";3;Close;Push in;Hello;Tick;rise.jpg;90\n');
  assert.ok(r.ok); const x = r.rows[0];
  assert.deepStrictEqual([x.name, x.action, x.seconds, x.camera, x.sound, x.firstName], ['7', 'Bread rises', '3', 'Close / Push in', 'Hello / Tick', 'rise.jpg']);
  assert.match(r.notes.join(' '), /Not used.*Budget/);
  assert.strictEqual(S.parseCsv('Shot\tAction\tTime\n1\tBread rises\t0:00-0:04').rows[0].seconds, '0:00-0:04');
  assert.match(S.checkRows([Object.assign(x, { key: 'a' })]).items[0].problems.map((p) => p.text).join(' '), /names the picture .rise\.jpg/);
});
test('CSV: no header row is read in a stated order; a missing "what happens" column is named', () => {
  const r = S.parseCsv('1,Bread rises in the oven,4\n2,Steam on the window,3'); assert.strictEqual(r.rows.length, 2); assert.strictEqual(r.rows[1].seconds, '3'); assert.match(r.notes[0], /No header row/);
  const n = S.parseCsv('Shot,Seconds\n1,4'); assert.match(n.notes.join(' '), /No column says what happens/); assert.match(errs(S.checkRows(n.rows)).join(' '), /Say what happens/);
});
test('a table copied from a document: the shot table is found, "Picture" means what happens, the rest is left out and said so', () => {
  const md = '# Bakery short\n\nNotes here.\n\n| # | Time | Picture | Source | Sound |\n|---|---|---|---|---|\n| 1a | 0:00\u20130:04 | **Wide.** The street at dawn. | v1 | birds |\n| 1b | 0:04\u20130:13 | The baker \\| his cat. | v1 | purr |\n\n| Item | Price |\n|--|--|\n| Flour | 3 |\n';
  for (const f of ['parseText', 'parseCsv']) {
    const r = S[f](md); assert.deepStrictEqual(r.rows.map((x) => [x.name, x.action, x.sound]), [['1a', 'Wide. The street at dawn.', 'birds'], ['1b', 'The baker | his cat.', 'purr']]);
    assert.match(r.notes.join(' '), /Source/); assert.match(r.notes.join(' '), /Only the shot table was read/); assert.strictEqual(S.checkRows(r.rows).totalSec, 13);
  }
  assert.strictEqual(S.parseCsv('Shot,Action,Picture\n1,Bread rises,rise.png').rows[0].firstName, 'rise.png', 'next to an action column, Picture is a picture');
});
test('text: numbered lines, blocks, labels, lengths; a length inside a sentence stays in the sentence', () => {
  const r = S.parseText('My film\n1. The door opens (4s). Camera: wide, still. Dialogue: "Morning!"\nShot 2: Dough is kneaded\nslowly, for 5 seconds of calm, by hand\nSeconds: 9\n3b) Bread comes out, 3 sec');
  assert.deepStrictEqual(r.rows.map((x) => [x.name, x.action, x.seconds, x.camera, x.sound]), [
    ['1', 'The door opens.', '4s', 'wide, still', '"Morning!"'], ['2', 'Dough is kneaded slowly, for 5 seconds of calm, by hand', '9', '', ''], ['3b', 'Bread comes out', '3 sec', '', '']]);
  assert.match(r.notes[0], /1 line before/);
  const b = S.parseText('The door opens\nwith a creak\n\nBread comes out'); assert.strictEqual(b.rows.length, 2); assert.strictEqual(b.rows[0].action, 'The door opens with a creak');
  assert.strictEqual(S.parseText('The door opens\nBread comes out').rows.length, 2);
});
test('bad input: every refusal is plain and reads nothing', () => {
  assert.match(S.parseCsv('').error, /nothing to read/); assert.match(S.parseText('  \n').error, /nothing to read/);
  assert.match(S.parseCsv('Shot,Action\n1,"never closed\n2,x').error, /line 2 is never closed/);
  assert.match(S.parseCsv('Shot,Action\n').error, /No shots/);
  assert.match(S.parseText('x'.repeat(200001)).error, /too long/);
  const many = S.parseCsv('Shot,Action\n' + 'a,b\n'.repeat(61)); assert.match(many.error, /61 shots; the most is 60/); assert.strictEqual(many.rows.length, 0);
  const enc = (s) => new Uint8Array(Buffer.from(s, 'latin1'));
  assert.match(S.fileText('a.xlsx', enc('PK..')).error, /spreadsheet/); assert.match(S.fileText('a.csv', { length: 200001 }).error, /too big/); assert.match(S.fileText('a.csv', enc('')).error, /empty/); assert.match(S.fileText('a.csv', enc('a\0b')).error, /not text/);
  assert.strictEqual(S.fileText('a.csv', enc('Caf\u00e9')).text, 'Caf\u00e9', 'older spreadsheet files');
});
test('rows: errors stop the list, notes do not; nothing is shortened silently', () => {
  assert.match(errs(S.checkRows([row({ action: '' })])).join(), /Say what happens/);
  assert.match(errs(S.checkRows([row({ action: 'x'.repeat(501) })])).join(), /501 characters, the most is 500/);
  assert.match(errs(S.checkRows([row({ seconds: '0.5' })])).join(), /at least 1 second/); assert.match(errs(S.checkRows([row({ seconds: '181' })])).join(), /longer than 180/);
  const none = S.checkRows([row({ seconds: '' })]); assert.ok(none.ok); assert.strictEqual(none.totalSec, 5); assert.match(none.items[0].problems[0].text, /No length was given/);
  assert.strictEqual(S.checkRows([S.blankRow('z')]).ok, false); assert.strictEqual(S.checkRows([S.blankRow('z'), row()]).shots, 1);
  assert.match(S.checkRows([row({ seconds: '100' }), row({ seconds: '81' })]).list.join(), /add up to 181 s/);
  assert.match(S.checkRows(Array.from({ length: 31 }, () => row({ seconds: '5.5' }))).list.join(), /62 clips; the most is 60/);
  assert.throws(() => S.toScenes(S.checkRows([row({ action: '' })])), /problems/);
});
test('splitting: never over the engine limit, never loses time; edited parts are used and checked', () => {
  for (const s of [5, 5.1, 7, 12, 12.3, 59.9]) { const p = S.splitSeconds(s); assert.ok(p.every((x) => x >= 1 && x <= 5), s + ''); assert.strictEqual(Math.round(p.reduce((a, b) => a + b, 0) * 10) / 10, s); }
  const c = S.checkRows([row({ seconds: '9', parts: [{ seconds: '5', action: 'She waits' }, { seconds: '3', action: '' }] })]);
  assert.strictEqual(c.totalSec, 8); assert.deepStrictEqual(c.items[0].parts, [{ seconds: 5, action: 'She waits' }, { seconds: 3, action: 'A baker opens the door' }]);
  assert.match(errs(S.checkRows([row({ seconds: '9', parts: [{ seconds: '6', action: 'a' }, { seconds: '3', action: 'b' }] })])).join(), /Part 1 must be 1 to 5/);
});
function order(rows, extra) { return O.makeOwn(Object.assign({ id: 'rabcdef1', title: 'The bakery at dawn', aspect: '16:9', scenes: S.toScenes(S.checkRows(rows)) }, extra), 1e12); }
test('scenes: contiguous normal scenes; first picture on the first part, last on the last; save and read back; rows come back the same', () => {
  const rows = [row({ name: 'A', camera: 'Wide' }), row({ seconds: '9', first: PIC, last: { url: 'https://media.example/m/b.jpg', by: 'you' }, sound: 'birds' })];
  const o = order(rows); assert.ok(o); assert.strictEqual(o.link, ''); assert.strictEqual(o.scenes.length, 3); assert.strictEqual(o.durationSec, 13);
  assert.deepStrictEqual(o.scenes.map((s) => [s.start, s.end]), [[0, 4], [4, 8.5], [8.5, 13]]);
  assert.strictEqual(o.scenes[1].own.first.url, PIC.url); assert.strictEqual(o.scenes[1].own.last, null); assert.strictEqual(o.scenes[2].own.first, null); assert.ok(o.scenes[2].own.last);
  assert.ok(T.lengthCheck(o).ok); assert.strictEqual(O.thumb(o), PIC.url); assert.strictEqual(O.statusLabel(o), 'Shot list ready');
  const back = O.parse(JSON.stringify(o)); assert.deepStrictEqual(back, o);
  const again = S.toScenes(S.checkRows(S.toRows(back.scenes))); assert.deepStrictEqual(O.makeOwn({ id: o.id, title: o.title, aspect: o.aspect, scenes: again }, 1e12), o);
  assert.strictEqual(T.parse(JSON.stringify({ v: 1, source: 'shotlist', scenes: o.scenes })).scenes.length, 3);
});
test('storage is strict: script-like pictures are dropped, broken lists and link remakes without a link are refused', () => {
  const o = order([row({ first: PIC })]);
  const bad = JSON.parse(JSON.stringify(o)); bad.scenes[0].own.first.url = 'https://x.example/"onerror="alert(1)'; assert.strictEqual(O.clean(bad).scenes[0].own.first, null);
  delete bad.scenes[0].own; assert.strictEqual(O.clean(bad), null);
  assert.strictEqual(O.clean(Object.assign({}, o, { source: undefined })), null, 'a link remake still needs its link');
});
test('changing the list keeps finished clips; only a changed shot is out of date, a shot that only moved is not', () => {
  const a = row(), b = row({ action: 'Bread rises' });
  let o = T.recordClip(order([a, b]), b.key + '-1', { url: 'https://media.example/m/b.mp4' });
  const redo = (rows) => O.makeOwn({ id: o.id, title: o.title, scenes: S.keepWork(S.toScenes(S.checkRows(rows)), o.scenes) }, 1e12);
  const moved = redo([Object.assign({}, a, { seconds: '2' }), b]); assert.ok(moved.scenes[1].clip); assert.strictEqual(T.isStale(moved.scenes[1]), false);
  assert.strictEqual(T.isStale(redo([a, Object.assign({}, b, { action: 'Bread falls' })]).scenes[1]), true);
  assert.strictEqual(T.isStale(redo([a, Object.assign({}, b, { first: PIC })]).scenes[1]), true);
});
test('a part made from an older version of the part before it is reported', () => {
  const r = row({ seconds: '8' }); let o = order([r]); const [p1, p2] = o.scenes.map((s) => s.id);
  o = T.recordClip(o, p1, { url: 'https://media.example/m/1.mp4' }); o = T.recordClip(o, p2, { url: 'https://media.example/m/2.mp4' }, 'https://media.example/m/1.mp4');
  assert.strictEqual(T.joinIsStale(o.scenes[1], o.scenes[0]), false);
  o = T.recordClip(o, p1, { url: 'https://media.example/m/1b.mp4' }); assert.strictEqual(T.joinIsStale(o.scenes[1], o.scenes[0]), true);
});
test('plan: own pictures are never drawn, later parts follow, a part without its start waits; the cost adds up', () => {
  const o = order([row({ first: PIC }), row({ seconds: '12' })]); const ids = o.scenes.map((s) => s.id), all = Object.fromEntries(ids.map((i) => [i, true]));
  const p = S.plan(o.scenes, all); assert.deepStrictEqual(p.steps.map((s) => s.start), ['yours', 'draw', 'follow', 'follow']); assert.strictEqual(p.pictures, 1);
  assert.strictEqual(S.money(p.cost.totalUsd), '$0.76', '4 clips at $0.18 + 1 picture at $0.035');
  const w = S.plan(o.scenes, { [ids[2]]: true, [ids[3]]: true }); assert.deepStrictEqual([w.clips, w.waiting.length], [0, 2]);
});
test('planShotClip: its own two pictures and whole words, never the next shot; all allowed text fits the engine prompt', () => {
  const o = order([row({ action: 'a'.repeat(500), camera: 'c'.repeat(150), seconds: '8' })]), pr = S.prompt(o.scenes[1]);
  assert.ok(pr.length < 700 && pr.endsWith('Continue the same moment.'));
  const j = P.planShotClip(o.scenes[0], 'data:1', '', pr); assert.strictEqual(j.body.endImageUrl, undefined); assert.strictEqual(j.body.duration, 5); assert.strictEqual(j.body.prompt, pr);
  assert.strictEqual(P.planShotClip(o.scenes[0], 'data:1', 'data:2', '').body.endImageUrl, 'data:2'); assert.strictEqual(P.planShotClip(o.scenes[0], '', '', ''), null);
});
const J = 'data:image/jpeg;base64,QUJD';
test('check: held against the shot\u2019s own words and pictures; what was not given is "not checked", never a pass', async () => {
  const words = { action: 'Bread rises', camera: '' }, full = { action: 'Bread rises', camera: 'Wide', first: J };
  const req = V.buildShotCheck(full, [J, J]); assert.strictEqual(req.body.images.length, 3); assert.ok(!/ORIGINAL/i.test(req.body.messages[0].content));
  assert.deepStrictEqual(V.parseShotVerdict('{"action":"pass","text":"pass"}', words), { ok: true, pass: true, failed: [], unchecked: ['Shot type', 'Subject position', 'Main colour'] });
  assert.deepStrictEqual(V.parseShotVerdict('{"action":"fail","shot":"pass","position":"pass","colour":"fail","text":"pass"}', full).failed, ['What happens', 'Main colour']);
  for (const t of ['ok', '{}', '{"action":"pass"}', '{"action":"maybe","text":"pass"}', null]) assert.strictEqual(V.parseShotVerdict(t, words).ok, false, String(t));
  let n = 0; await assert.rejects(V.runShotCheck(async () => { n++; }, words, [J, J], {}), /confirmation/); assert.strictEqual(n, 0);
  let o = order([row()]); const id = o.scenes[0].id; assert.throws(() => T.recordVerdict(o, id, { pass: true, failed: [] }), /no clip/);
  o = T.recordClip(o, id, { url: 'https://media.example/m/1.mp4' });
  o = O.parse(JSON.stringify(T.recordVerdict(o, id, V.parseShotVerdict('{"action":"pass","text":"pass"}', words))));
  assert.strictEqual(o.scenes[0].status, 'pass'); assert.strictEqual(o.scenes[0].lastGrade.unchecked.length, 3);
  assert.throws(() => T.recordVerdict(o, id, { pass: true, failed: [], unchecked: V.SHOT_ITEMS.map((i) => i.label) }), /needs/);
});
