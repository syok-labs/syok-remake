'use strict';
// The software rasteriser, tested on tiny canvas-free buffers. Run: node --test test/facerast.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const R = require('../src/facerast.js');

// front-facing = counter-clockwise on a y-down screen = (area < 0) in drawTriangles
const front = (x0, y0, x1, y1, x2, y2, z) => ({ s: [x0, y0, z, x1, y1, z, x2, y2, z], t: [0, 1, 2] });
const tri = (pts, z, col) => ({ s: Float32Array.from([pts[0], pts[1], z, pts[2], pts[3], z, pts[4], pts[5], z]), t: Uint16Array.from([0, 1, 2]), c: Float32Array.from([].concat(col, col, col)) });
const sha = (a) => crypto.createHash('sha1').update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest('hex');

test('a front-facing triangle covers about its own area, and nothing outside it', () => {
  const b = R.createBuffer(40, 40);
  const t = tri([5, 5, 5, 35, 35, 5], 1, [200, 100, 50]); // counter-clockwise on screen
  assert.equal(R.drawTriangles(b, t.s, t.t, t.c), 1);
  const n = R.coverage(b);
  assert.ok(Math.abs(n - 450) <= 40, 'covered ' + n + ' pixels, area is 450');
  assert.equal(b.rgba[(2 * 40 + 2) * 4 + 3], 0);
  assert.equal(b.rgba[(10 * 40 + 8) * 4], 200);
});

test('back faces are culled (and drawn when culling is off)', () => {
  const t = tri([5, 5, 35, 5, 5, 35], 1, [10, 20, 30]); // clockwise on screen
  const a = R.createBuffer(40, 40), b = R.createBuffer(40, 40);
  assert.equal(R.drawTriangles(a, t.s, t.t, t.c), 0);
  assert.equal(R.coverage(a), 0);
  assert.equal(R.drawTriangles(b, t.s, t.t, t.c, { cullBackFaces: false }), 1);
  assert.ok(R.coverage(b) > 400);
});

test('the nearer triangle wins whatever the drawing order', () => {
  const nearT = tri([0, 0, 0, 30, 30, 0], 5, [255, 0, 0]), farT = tri([0, 0, 0, 30, 30, 0], 1, [0, 0, 255]);
  const a = R.createBuffer(30, 30), b = R.createBuffer(30, 30);
  R.drawTriangles(a, nearT.s, nearT.t, nearT.c); R.drawTriangles(a, farT.s, farT.t, farT.c);
  R.drawTriangles(b, farT.s, farT.t, farT.c); R.drawTriangles(b, nearT.s, nearT.t, nearT.c);
  assert.equal(sha(a.rgba), sha(b.rgba));
  assert.equal(a.rgba[(20 * 30 + 5) * 4], 255);
});

test('colour is interpolated between the corners', () => {
  const b = R.createBuffer(64, 64);
  const s = Float32Array.from([2, 2, 1, 2, 62, 1, 62, 62, 1]);
  R.drawTriangles(b, s, Uint16Array.from([0, 1, 2]), Float32Array.from([255, 0, 0, 0, 255, 0, 0, 0, 255]));
  const px = (x, y) => Array.from(b.rgba.slice((y * 64 + x) * 4, (y * 64 + x) * 4 + 3));
  const nearA = px(4, 8), mid = px(20, 40);
  assert.ok(nearA[0] > nearA[1] && nearA[0] > nearA[2], 'near corner a is mostly red: ' + nearA);
  const nearB = px(4, 56), nearC = px(58, 58);
  assert.ok(nearB[1] > nearB[0] && nearB[1] > nearB[2], 'near corner b is mostly green: ' + nearB);
  assert.ok(nearC[2] > nearC[0] && nearC[2] > nearC[1], 'near corner c is mostly blue: ' + nearC);
  const sum = mid[0] + mid[1] + mid[2];
  assert.ok(Math.abs(sum - 255) <= 6, 'the three weights add up to one, so the channels add up to 255, got ' + sum);
});

test('triangles partly or wholly off the buffer are clipped without errors; degenerate ones are skipped', () => {
  const b = R.createBuffer(20, 20);
  const t = tri([-50, -50, -50, 100, 100, -50], 1, [9, 9, 9]);
  assert.doesNotThrow(() => R.drawTriangles(b, t.s, t.t, t.c));
  assert.ok(R.coverage(b) > 0);
  const d = tri([5, 5, 10, 10, 15, 15], 1, [1, 1, 1]); // zero area
  assert.equal(R.drawTriangles(R.createBuffer(20, 20), d.s, d.t, d.c), 0);
  const off = tri([100, 100, 120, 100, 100, 120], 1, [1, 1, 1]);
  assert.doesNotThrow(() => R.drawTriangles(R.createBuffer(20, 20), off.s, off.t, off.c, { cullBackFaces: false }));
});

test('downsample: a fully covered block keeps its colour, a half covered one gets half alpha', () => {
  const b = R.createBuffer(4, 2);
  const put = (x, y, v) => { const o = (y * 4 + x) * 4; b.rgba[o] = v; b.rgba[o + 1] = v; b.rgba[o + 2] = v; b.rgba[o + 3] = 255; };
  put(0, 0, 100); put(1, 0, 100); put(0, 1, 100); put(1, 1, 100); // block 1: all four
  put(2, 0, 200); put(2, 1, 200);                                  // block 2: half
  const d = R.downsample(b, 2);
  assert.equal(d.w, 2); assert.equal(d.h, 1);
  assert.equal(d.rgba[3], 255); assert.equal(d.rgba[0], 100);
  assert.ok(Math.abs(d.rgba[7] - 128) <= 1); assert.equal(d.rgba[4], 200);
});

test('shadeVertices: a normal facing the key light is brighter than one facing away; values stay in 0..255; no NaN', () => {
  const normals = Float32Array.from([-0.4, 0.5, 0.75, 0.4, -0.5, -0.75, 0, 0, 1, 0, 0, -1]);
  const albedo = new Float32Array(12).fill(200);
  const lit = R.shadeVertices(normals, albedo);
  assert.ok(lit[0] > lit[3]);
  for (const v of lit) assert.ok(isFinite(v) && v >= 0 && v <= 255);
});

test('compositeOnBackground gives an opaque picture, soft at the edge, no NaN', () => {
  const b = R.createBuffer(8, 8);
  const o = (3 * 8 + 3) * 4; b.rgba[o] = 255; b.rgba[o + 1] = 0; b.rgba[o + 2] = 0; b.rgba[o + 3] = 128;
  const px = R.compositeOnBackground(b);
  assert.equal(px.length, 8 * 8 * 4);
  for (let i = 3; i < px.length; i += 4) assert.equal(px[i], 255);
  assert.ok(px[o] > px[o + 1] && px[o] < 255, 'half covered pixel is a blend');
  const again = R.compositeOnBackground(b);
  assert.equal(sha(px), sha(again));
});
