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
  assert.deepStrictEqual(T.summary(t), { total: 3, done: 0, approved: 0, needsLook: 0, needsLookIds: [] });
  t = T.recordClip(t, 1, clip(1)); t = T.recordVerdict(t, 1, PASS); t = T.approveScene(t, 1);
  t = T.recordClip(t, 2, clip(2));
  assert.deepStrictEqual(T.summary(t), { total: 3, done: 2, approved: 1, needsLook: 1, needsLookIds: [2] });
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
  assert.deepStrictEqual(p.scenes[2].lastGrade.failed, ['Shot type']);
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
