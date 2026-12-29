'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const C = require('../src/avatarcheck.js');
const { face } = require('./avatarface.cjs');

const front = () => [face()], left = () => [face({ left: 30 })], right = () => [face({ left: -30 })], up = () => [face({ up: 25 })];
/** Feeds frames every 100 ms; returns the last view. */
function run(s, frames, ms, clock) {
  let r;
  for (let t = 0; t < ms; t += 100) { clock.t += 100; r = C.step(s, frames(), 1280, 720, clock.t); if (r.phase === 'failed') break; }
  return r;
}
const start = (list) => ({ s: C.session(list), c: { t: 0 } });

test('the head model reads as front, left, right and up', () => {
  assert.ok(Math.abs(C.yaw(face(), 1280) - 0.5) < 0.01);
  assert.ok(C.yaw(face({ left: 30 }), 1280) > 0.68, 'the person\u2019s left is the picture\u2019s right');
  assert.ok(C.yaw(face({ left: -30 }), 1280) < 0.32);
  assert.ok(C.pitch(face()) - C.pitch(face({ up: 25 })) > 0.11);
});
test('what is wrong with a frame', () => {
  const p = (faces) => C.problem(faces, 1280, 720);
  assert.strictEqual(p(front()), null);
  assert.strictEqual(p([]), 'none');
  assert.strictEqual(p(null), 'none');
  assert.strictEqual(p([face(), face({ cx: 300 })]), 'many');
  assert.strictEqual(p([face({ size: 90 })]), 'small');
  assert.strictEqual(p([face({ cx: 1100 })]), 'outside');
  assert.strictEqual(p([face({ size: 800 })]), 'outside');
  const covered = face(); covered[61] = { x: 0.5, y: 0.2 }; covered[291] = { x: 0.5, y: 0.2 };
  assert.strictEqual(p([covered]), 'mouth');
});
test('face width is judged at 720p scale, also on an upright phone', () => {
  const small = (w, h, size) => C.problem([face({ w, h, size })], w, h);
  assert.strictEqual(small(720, 1280, 101), null);
  assert.strictEqual(small(720, 1280, 99), 'small');
  assert.strictEqual(small(640, 360, 52), null);
  assert.strictEqual(small(640, 360, 48), 'small');
});
test('two different head moves in random order: left and then right or up', () => {
  const seq = (a) => { let i = 0; return () => a[i++]; };
  assert.deepStrictEqual(C.prompts(seq([0.1, 0.1])), ['left', 'right']);
  assert.deepStrictEqual(C.prompts(seq([0.9, 0.9])), ['up', 'left']);
});
for (const list of [['left', 'right'], ['right', 'left'], ['up', 'left'], ['left', 'up']]) {
  test('passes when ' + list.join(' then ') + ' are done as asked', () => {
    const { s, c } = start(list), pose = { left, right, up };
    assert.strictEqual(run(s, front, 600, c).prompt, C.PROMPTS[list[0]]);
    assert.strictEqual(run(s, pose[list[0]], 400, c).phase, 'back');
    assert.strictEqual(run(s, front, 100, c).prompt, C.PROMPTS[list[1]]);
    assert.strictEqual(run(s, pose[list[1]], 400, c).phase, 'back');
    const r = run(s, front, 100, c);
    assert.strictEqual(r.phase, 'speak'); assert.strictEqual(r.passed, true);
  });
}
test('moves in the wrong order do not count, and the time limit ends the try', () => {
  const { s, c } = start(['left', 'right']);
  run(s, front, 600, c);
  assert.strictEqual(run(s, right, 2000, c).phase, 'turn');
  const r = run(s, right, 7000, c);
  assert.strictEqual(r.phase, 'failed'); assert.match(r.fail, /not seen in time/); assert.strictEqual(r.passed, false);
});
test('a still photo never passes', () => {
  const { s, c } = start(['up', 'left']);
  run(s, front, 600, c);
  assert.strictEqual(run(s, front, 9000, c).phase, 'failed');
});
test('a face lost for 0.3 s is forgiven, for more than 0.4 s it is not; a second face is the same', () => {
  let { s, c } = start(['left', 'right']);
  run(s, front, 600, c); run(s, () => [], 300, c);
  assert.strictEqual(run(s, front, 100, c).phase, 'turn');
  assert.match(run(s, () => [], 600, c).fail, /left the picture/);
  ({ s, c } = start(['left', 'right']));
  run(s, front, 600, c);
  assert.match(run(s, () => [face(), face({ cx: 200 })], 600, c).fail, /second face/);
});
test('while the words are said a covered mouth or a face out of the oval ends the try', () => {
  for (const [bad, why] of [[() => { const f = face(); f[61] = f[291] = { x: 0.5, y: 0.1 }; return [f]; }, /mouth/], [() => [face({ cx: 1150 })], /oval/]]) {
    const { s, c } = start(['left', 'right']);
    run(s, front, 600, c); run(s, left, 400, c); run(s, front, 100, c); run(s, right, 400, c);
    assert.strictEqual(run(s, front, 100, c).phase, 'speak');
    const r = run(s, bad, 700, c);
    assert.strictEqual(r.phase, 'failed'); assert.match(r.fail, why);
  }
});
test('a check that stops seeing the camera does not carry on', () => {
  const { s, c } = start(['left', 'right']);
  run(s, front, 600, c); c.t += 3000;
  assert.strictEqual(C.step(s, left(), 1280, 720, c.t).phase, 'failed');
});
