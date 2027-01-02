'use strict';
/* The decision "is it the same person": plain sums, no model. */
const { test } = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const F = require('../src/avatarface.js'), { face } = require('./avatarface.cjs');
const at = (c) => { const v = new Float32Array(128); v[0] = c; v[1] = Math.sqrt(1 - c * c); return v; }, me = at(1), n = (v, k) => Array(k).fill(v), two = [me, me];
test('the limits: an average of 0.75 and no look under 0.50', () => {
  assert.strictEqual(F.verdict(n(at(0.76), 5), n(me, 6), two).ok, true); assert.strictEqual(F.verdict(n(at(0.74), 5), n(me, 6), two).ok, false);
  assert.strictEqual(F.verdict(n(at(0.9), 9).concat([at(0.49)]), n(me, 6), two).ok, false);
  assert.strictEqual(F.verdict(n(at(0.62), 20), n(me, 6), two).ok, false, 'two different invented women reached this');
});
test('too few looks, broken numbers or a face that changes during the check are a no', () => {
  for (const [a, b, c] of [[null, null, null], [[], [], []], [n(me, 3), n(me, 6), two], [n(me, 4), n(me, 5), two], [n(new Float32Array(128), 5), n(me, 6), two], [n(at(NaN), 5), n(me, 6), two], [n(me, 5), n(me, 5).concat([null]), two], [n([1], 5), n([1], 6), two], [n(me, 5), n(me, 6)], [n(me, 5), n(me, 6), [me]], [n(me, 5), n(me, 6), [me, null]]]) assert.strictEqual(F.verdict(a, b, c).ok, false);
  const other = new Float32Array(128); other[5] = 1; assert.strictEqual(F.verdict(n(me, 5), n(me, 6).concat([other]), two).ok, false);
  assert.strictEqual(F.verdict(n(me, 5), n(me, 6), [me, other]).why, 'live', 'somebody else turned the head'); assert.strictEqual(F.verdict(n(me, 5), n(me, 6), two).ok, true);
});
test('a face that is turned, bigger and elsewhere lands exactly on the model\u2019s own places', () => {
  const goal = [[38.2946, 51.6963], [73.5318, 51.5014], [56.0252, 71.7366], [41.5493, 92.3655], [70.7299, 92.2041]], f = face(), r = 0.35, k = 5;
  [468, 473, 1, 61, 291].forEach((n, i) => { const [x, y] = goal[i]; f[n] = { x: (k * (x * Math.cos(r) - y * Math.sin(r)) + 600) / 1280, y: (k * (x * Math.sin(r) + y * Math.cos(r)) + 90) / 720 }; });
  const m = F.straighten(f, 1280, 720);
  [468, 473, 1, 61, 291].forEach((n, i) => { const x = f[n].x * 1280, y = f[n].y * 720; assert.ok(Math.hypot(m.a * x - m.b * y + m.e - goal[i][0], m.b * x + m.a * y + m.f - goal[i][1]) < 0.001); });
});
test('the face model in the repository is the one the page accepts', () => {
  const h = crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname, '..', 'assets', 'face', 'sface-int8.onnx'))).digest('base64'); assert.strictEqual(F.PINNED.model[1], 'sha256-' + h);
});
