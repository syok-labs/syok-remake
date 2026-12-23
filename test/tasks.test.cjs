const test = require('node:test'); const assert = require('node:assert');
const T = require('../src/tasks.js');
const mk = () => T.createTask({ link: 'https://youtu.be/abc', platform: 'youtube', durationSec: 12,
  scenes: [{ id: 1, start: 0, end: 5 }, { id: 2, start: 5, end: 10 }, { id: 3, start: 10, end: 12 }] });
const clip = (n) => ({ url: 'https://cdn.example.com/c' + n + '.mp4' });
const PASS = { pass: true, failed: [] };
const FAIL = { pass: false, failed: ['Shot type'] };
function allApproved() {
  let t = mk();
  [1, 2, 3].forEach(i => { t = T.recordClip(t, i, clip(i)); t = T.recordVerdict(t, i, PASS); t = T.approveScene(t, i); });
  return t;
}

test('createTask: builds scenes in the core.js state shape and validates input', () => {
  const t = mk();
  assert.strictEqual(t.scenes.length, 3);
  assert.deepStrictEqual([t.scenes[0].status, t.scenes[0].redosUsed, t.scenes[0].lastGrade, t.scenes[0].keptAnyway, t.scenes[0].clip, t.scenes[0].approved], ['pending', 0, null, false, null, false]);
  assert.strictEqual(T.createTask({ link: 'https://x.com/a', platform: 'nonsense', durationSec: 5, scenes: [{ id: 'a', start: 0, end: 5 }] }).platform, 'other');
  assert.throws(() => T.createTask(null));
  assert.throws(() => T.createTask({ link: '', durationSec: 5, scenes: [{ id: 1, start: 0, end: 5 }] }));
  assert.throws(() => T.createTask({ link: 'https://a.b/c', durationSec: 0, scenes: [{ id: 1, start: 0, end: 5 }] }));
  assert.throws(() => T.createTask({ link: 'https://a.b/c', durationSec: 999, scenes: [{ id: 1, start: 0, end: 5 }] }));
  assert.throws(() => T.createTask({ link: 'https://a.b/c', durationSec: 5, scenes: [] }));
  assert.throws(() => T.createTask({ link: 'https://a.b/c', durationSec: 5, scenes: [{ id: 1, start: 0, end: 3 }, { id: 1, start: 3, end: 5 }] }));
  assert.throws(() => T.createTask({ link: 'https://a.b/c', durationSec: 5, scenes: [{ id: 1, start: 3, end: 9 }] }));
});

test('changes are pure: the old task is never modified', () => {
  const t = mk(); const before = T.serialize(t);
  T.recordClip(t, 1, clip(1)); T.updateScene(t, 1, { note: 'hi' });
  assert.strictEqual(T.serialize(t), before);
});

test('updateScene: edits note and timing only; new timing clears the stale clip and verdict', () => {
  let t = T.recordClip(mk(), 1, clip(1));
  t = T.updateScene(t, 1, { note: 'close-up', id: 99, approved: true, clip: { url: 'https://evil/x' } });
  assert.strictEqual(t.scenes[0].note, 'close-up'); assert.strictEqual(t.scenes[0].id, 1);
  assert.strictEqual(t.scenes[0].approved, false); assert.strictEqual(t.scenes[0].clip.url, clip(1).url);
  t = T.updateScene(t, 1, { end: 4 });
  assert.strictEqual(t.scenes[0].end, 4); assert.strictEqual(t.scenes[0].clip, null);
  assert.throws(() => T.updateScene(t, 1, { end: 0 }));
  assert.throws(() => T.updateScene(t, 1, { end: 500 }));
  assert.throws(() => T.updateScene(t, 77, { note: 'x' }));
});

test('recordClip / recordSwap: https and small data: only', () => {
  let t = T.recordClip(mk(), 2, { url: 'data:video/mp4;base64,AAAA' });
  t = T.recordSwap(t, 2, { url: 'https://cdn.example.com/swap.png' });
  assert.ok(t.scenes[1].clip && t.scenes[1].swap);
  for (const bad of ['http://a.b/c', 'javascript:alert(1)', 'data:text/html;base64,AA', '', 5, null]) {
    assert.throws(() => T.recordClip(mk(), 1, { url: bad }));
    assert.throws(() => T.recordSwap(mk(), 1, { url: bad }));
  }
  assert.throws(() => T.recordClip(mk(), 1, { url: 'data:image/png;base64,' + 'A'.repeat(T.MAX_DATA_URI) }));
});

test('recordVerdict: needs a clip; pass/fail recorded; a new clip resets the verdict', () => {
  assert.throws(() => T.recordVerdict(mk(), 1, PASS));
  let t = T.recordVerdict(T.recordClip(mk(), 1, clip(1)), 1, FAIL);
  assert.strictEqual(t.scenes[0].status, 'fail'); assert.deepStrictEqual(t.scenes[0].lastGrade.failed, ['Shot type']);
  assert.throws(() => T.recordVerdict(t, 1, { pass: false, failed: [] }));
  assert.throws(() => T.recordVerdict(t, 1, { pass: 'yes' }));
  t = T.recordClip(t, 1, clip(9));
  assert.strictEqual(t.scenes[0].status, 'pending'); assert.strictEqual(t.scenes[0].lastGrade, null);
});

test('recordVerdict kept: only after a failed check with all redos used', () => {
  let t = T.recordVerdict(T.recordClip(mk(), 1, clip(1)), 1, FAIL);
  assert.throws(() => T.recordVerdict(t, 1, { kept: true }));
});

test('approveScene: never approves a scene with no clip, a failed check, or no check', () => {
  assert.throws(() => T.approveScene(mk(), 1));
  const withClip = T.recordClip(mk(), 1, clip(1));
  assert.throws(() => T.approveScene(withClip, 1));
  assert.throws(() => T.approveScene(T.recordVerdict(withClip, 1, FAIL), 1));
  const ok = T.approveScene(T.recordVerdict(withClip, 1, PASS), 1);
  assert.strictEqual(ok.scenes[0].approved, true);
  assert.strictEqual(T.recordClip(ok, 1, clip(2)).scenes[0].approved, false);
});

test('summary: done / approved / needing a look', () => {
  let t = mk();
  const pick = (x) => ({ total: x.total, done: x.done, approved: x.approved, needsLook: x.needsLook, needsLookIds: x.needsLookIds });
  assert.deepStrictEqual(pick(T.summary(t)), { total: 3, done: 0, approved: 0, needsLook: 0, needsLookIds: [] });
  t = T.recordClip(t, 1, clip(1)); t = T.recordVerdict(t, 1, PASS); t = T.approveScene(t, 1);
  t = T.recordClip(t, 2, clip(2));
  assert.deepStrictEqual(pick(T.summary(t)), { total: 3, done: 2, approved: 1, needsLook: 1, needsLookIds: [2] });
});

test('canFinish: true only when every scene is approved', () => {
  assert.strictEqual(T.canFinish(mk()), false);
  assert.strictEqual(T.canFinish(null), false);
  assert.strictEqual(T.canFinish({ scenes: [] }), false);
  assert.strictEqual(T.canFinish(allApproved()), true);
  const two = T.recordClip(allApproved(), 3, clip(7));
  assert.strictEqual(T.canFinish(two), false);
  assert.strictEqual(T.canFinish({ scenes: [{ approved: true, clip: null }] }), false);
});

test('serialize / parse round trip', () => {
  const t = allApproved();
  assert.deepStrictEqual(T.parse(T.serialize(t)), t);
  assert.strictEqual(T.canFinish(T.parse(T.serialize(t))), true);
});

test('parse: corrupt or wrong input returns null and never throws', () => {
  const good = JSON.parse(T.serialize(mk()));
  const bad = ['', '{', 'null', '[]', '5', '"x"', undefined, null, 5, {}, '{}', '{"v":2}',
    JSON.stringify({ ...good, v: 2 }), JSON.stringify({ ...good, link: 5 }), JSON.stringify({ ...good, link: 'x'.repeat(3000) }),
    JSON.stringify({ ...good, durationSec: -1 }), JSON.stringify({ ...good, durationSec: 'ten' }), JSON.stringify({ ...good, scenes: 'no' }),
    JSON.stringify({ ...good, scenes: [] }), JSON.stringify({ ...good, scenes: [null] }),
    JSON.stringify({ ...good, scenes: [good.scenes[0], good.scenes[0]] }),
    JSON.stringify({ ...good, scenes: [{ ...good.scenes[0], end: 0 }] }),
    JSON.stringify({ ...good, scenes: Array.from({ length: T.MAX_SCENES + 1 }, (_, i) => ({ ...good.scenes[0], id: i + 1 })) }),
    'x'.repeat(T.MAX_JSON + 1)];
  bad.forEach(b => { assert.doesNotThrow(() => T.parse(b)); assert.strictEqual(T.parse(b), null, String(b).slice(0, 40)); });
  assert.strictEqual(T.parse('{"__proto__":{"v":1}}'), null);
});

test('parse: unknown fields dropped, hostile values cleaned, approval cannot be forged', () => {
  const g = JSON.parse(T.serialize(mk()));
  g.secret = 'k'; g.__proto__ = { polluted: 1 };
  g.scenes[0] = { ...g.scenes[0], apiKey: 'sk-1', approved: true, status: 'pass', note: 'n'.repeat(900) };
  g.scenes[1] = { ...g.scenes[1], clip: { url: 'http://insecure/x', extra: 1 }, approved: true, status: 'bogus' };
  g.scenes[2] = { ...g.scenes[2], clip: { url: 'https://cdn.example.com/c.mp4', evil: 1 }, status: 'fail', lastGrade: { pass: false, failed: ['Shot type', 'rm -rf'] }, approved: true, redosUsed: 99 };
  const p = T.parse(JSON.stringify(g));
  assert.ok(p);
  assert.strictEqual(p.secret, undefined); assert.strictEqual(({}).polluted, undefined);
  assert.strictEqual(p.scenes[0].apiKey, undefined);
  assert.strictEqual(p.scenes[0].approved, false);          // no clip
  assert.strictEqual(p.scenes[0].note.length, 500);
  assert.strictEqual(p.scenes[1].clip, null); assert.strictEqual(p.scenes[1].approved, false);
  assert.strictEqual(p.scenes[1].status, 'pending');
  assert.deepStrictEqual(p.scenes[2].clip, { url: 'https://cdn.example.com/c.mp4', note: '' });
  // a verdict written by hand has no fingerprint of this clip, so it does not count: back to pending
  assert.strictEqual(p.scenes[2].status, 'pending'); assert.strictEqual(p.scenes[2].lastGrade, null);
  assert.strictEqual(p.scenes[2].redosUsed, 2);
  assert.strictEqual(p.scenes[2].approved, false);          // failed check
  assert.strictEqual(T.canFinish(p), false);
});

test('parse: oversize data: URIs are dropped, small ones kept', () => {
  const g = JSON.parse(T.serialize(mk()));
  g.scenes[0].clip = { url: 'data:image/png;base64,' + 'A'.repeat(T.MAX_DATA_URI) };
  g.scenes[1].clip = { url: 'data:image/png;base64,AAAA' };
  const p = T.parse(JSON.stringify(g));
  assert.strictEqual(p.scenes[0].clip, null);
  assert.strictEqual(p.scenes[1].clip.url, 'data:image/png;base64,AAAA');
});

// ---- ideas adopted from reading how others check remakes (our own code): verdict tied to the exact clip,
// ---- a fingerprint of what each clip was made from, and the 10% length check.
test('verdict is tied to the exact clip: a different clip resets it, even through parse', () => {
  let t = mk(); t = T.recordClip(t, 1, clip(1)); t = T.recordVerdict(t, 1, PASS); t = T.approveScene(t, 1);
  assert.strictEqual(t.scenes[0].approved, true);
  assert.strictEqual(T.parse(T.serialize(t)).scenes[0].approved, true);       // same clip: stays approved
  const o = JSON.parse(T.serialize(t)); o.scenes[0].clip.url = 'https://cdn.example.com/other.mp4';
  const p = T.parse(JSON.stringify(o));                                        // clip swapped behind our back
  assert.strictEqual(p.scenes[0].status, 'pending'); assert.strictEqual(p.scenes[0].approved, false); assert.strictEqual(p.scenes[0].lastGrade, null);
  const forged = JSON.parse(T.serialize(t)); forged.scenes[0].checkedHash = '0000000000000000';
  assert.strictEqual(T.parse(JSON.stringify(forged)).scenes[0].approved, false);
  assert.strictEqual(T.hashText('a'), T.hashText('a')); assert.notStrictEqual(T.hashText('a'), T.hashText('b'));
  assert.ok(/^[0-9a-f]{16}$/.test(T.hashText('hello')));
});

test('a new clip resets the verdict and approval of that scene only', () => {
  let t = allApproved();
  t = T.recordClip(t, 2, clip(9));
  assert.deepStrictEqual(t.scenes.map(s => s.approved), [true, false, true]);
  assert.strictEqual(t.scenes[1].status, 'pending');
  assert.strictEqual(T.canFinish(t), false);
});

test('changing a scene after its clip was made marks only that scene stale and blocks approval and finish', () => {
  let t = allApproved();
  assert.deepStrictEqual(T.summary(t).staleIds, []);
  t = T.updateScene(t, 2, { note: 'new idea' });                               // note changed, clip kept
  assert.deepStrictEqual(T.summary(t).staleIds, [2]);
  assert.strictEqual(T.isStale(t.scenes[1]), true); assert.strictEqual(T.isStale(t.scenes[0]), false);
  assert.strictEqual(T.canFinish(t), false);
  assert.throws(() => T.approveScene(T.recordVerdict(t, 2, PASS), 2), /make that scene again/);
  t = T.recordClip(t, 2, clip(5)); t = T.recordVerdict(t, 2, PASS); t = T.approveScene(t, 2);   // made again
  assert.deepStrictEqual(T.summary(t).staleIds, []); assert.strictEqual(T.canFinish(t), true);
  let u = allApproved(); u = T.recordSwap(u, 1, { url: 'https://cdn.example.com/face.png' });   // new face after the clip
  assert.deepStrictEqual(T.summary(u).staleIds, [1]); assert.strictEqual(T.canFinish(u), false);
});

test('length check: scenes together must be within 10% of the reference, else the remake cannot finish', () => {
  assert.strictEqual(T.lengthCheck(mk()).ok, true);
  assert.strictEqual(T.LENGTH_TOLERANCE, 0.1);
  const short = T.createTask({ link: 'https://youtu.be/abc', durationSec: 20, scenes: [{ id: 1, start: 0, end: 10 }, { id: 2, start: 10, end: 17 }] });
  const r = T.lengthCheck(short);                                              // 17 of 20 seconds: 15% short
  assert.strictEqual(r.ok, false); assert.strictEqual(r.totalSec, 17); assert.strictEqual(r.referenceSec, 20); assert.strictEqual(r.off, 0.15);
  const edge = T.createTask({ link: 'https://youtu.be/abc', durationSec: 20, scenes: [{ id: 1, start: 0, end: 18 }] });
  assert.strictEqual(T.lengthCheck(edge).ok, true);                            // exactly 10% short is allowed
  let t = short;
  [1, 2].forEach(i => { t = T.recordClip(t, i, clip(i)); t = T.recordVerdict(t, i, PASS); t = T.approveScene(t, i); });
  assert.strictEqual(T.canFinish(t), false);                                   // everything approved but too short
  assert.strictEqual(T.summary(t).length.ok, false);
  assert.strictEqual(T.lengthCheck(null).ok, false);
});

test('describeLength: one plain sentence, OK or warning, and nothing for missing data', () => {
  const ok = T.describeLength(T.lengthCheck(mk()), 3);
  assert.ok(/^Length check: the 3 planned scenes add up to 12 s of the 12 s original/.test(ok));
  const short = T.createTask({ link: 'https://youtu.be/abc', durationSec: 20, scenes: [{ id: 1, start: 0, end: 10 }, { id: 2, start: 10, end: 17 }] });
  const bad = T.describeLength(T.lengthCheck(short), 2);
  assert.ok(/^Length warning: the 2 planned scenes add up to 17 s but the original is 20 s/.test(bad));
  assert.strictEqual(T.describeLength(T.lengthCheck(null), 0), '');
  assert.strictEqual(T.describeLength(null, 1), '');
});
