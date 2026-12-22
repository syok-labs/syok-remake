'use strict';
// Camera and projection maths for the face reference sheet. Run: node --test test/facecam.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const Cam = require('../src/facecam.js');

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || '') + ' expected ' + b + ' got ' + a);
const fr = { pivot: [0, 0.27, 0.05], radiusXZ: 0.13, halfHeight: 0.14 };

test('rotation matrices are orthonormal with determinant 1 for many angles', () => {
  for (const yaw of [-90, -45, 0, 30, 45, 90, 180]) for (const pitch of [-20, 0, 15]) {
    const R = Cam.rotation(yaw, pitch);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      let d = 0; for (let k = 0; k < 3; k++) d += R[i * 3 + k] * R[j * 3 + k];
      near(d, i === j ? 1 : 0, 1e-12, 'R R^T');
    }
    const det = R[0] * (R[4] * R[8] - R[5] * R[7]) - R[1] * (R[3] * R[8] - R[5] * R[6]) + R[2] * (R[3] * R[7] - R[4] * R[6]);
    near(det, 1, 1e-12, 'det');
  }
});

test('the pivot lands in the middle of the picture, for every view and both camera kinds', () => {
  for (const distance of [0, 1.5]) for (const v of Cam.VIEWS) {
    const cam = Cam.makeCamera({ yaw: v.yaw, distance, frame: fr, width: 400, height: 500 });
    const out = new Float32Array(3);
    Cam.project(cam, fr.pivot[0], fr.pivot[1], fr.pivot[2], out, 0);
    near(out[0], 200, 1e-3); near(out[1], 250, 1e-3);
  }
});

test('yaw 0 looks at the face: +x (subject left) is on the picture right, up is up, the nose is nearer than the pivot', () => {
  const cam = Cam.makeCamera({ yaw: 0, distance: 0, frame: fr, width: 400, height: 500 });
  const a = new Float32Array(3), b = new Float32Array(3), c = new Float32Array(3), p = new Float32Array(3);
  Cam.project(cam, 0.05, 0.27, 0.05, a, 0);
  Cam.project(cam, 0, 0.35, 0.05, b, 0);
  Cam.project(cam, 0, 0.27, 0.12, c, 0);
  Cam.project(cam, 0, 0.27, 0.05, p, 0);
  assert.ok(a[0] > p[0], 'subject left is on the right of the picture');
  assert.ok(b[1] < p[1], 'up is towards the top (y grows downward)');
  assert.ok(c[2] > p[2], 'nearer point has the larger depth key');
});

test('yaw +90 shows the subject LEFT side: the +x side faces the camera and the nose points to the picture left', () => {
  const cam = Cam.makeCamera({ yaw: 90, distance: 0, frame: fr, width: 400, height: 500 });
  const side = new Float32Array(3), nose = new Float32Array(3), pivot = new Float32Array(3), farSide = new Float32Array(3);
  Cam.project(cam, 0.08, 0.27, 0.05, side, 0);
  Cam.project(cam, -0.08, 0.27, 0.05, farSide, 0);
  Cam.project(cam, 0, 0.27, 0.15, nose, 0);
  Cam.project(cam, 0, 0.27, 0.05, pivot, 0);
  assert.ok(side[2] > pivot[2] && farSide[2] < pivot[2]);
  assert.ok(nose[0] < pivot[0]);
  near(side[0], pivot[0], 1e-3);
});

test('mirror views: yaw +a with x and yaw -a with -x give mirrored pixels, same height, same depth', () => {
  for (const distance of [0, 1.5]) for (const a of [45, 90]) {
    const L = Cam.makeCamera({ yaw: a, distance, frame: fr, width: 400, height: 500 });
    const R = Cam.makeCamera({ yaw: -a, distance, frame: fr, width: 400, height: 500 });
    for (const [x, y, z] of [[0.03, 0.3, 0.1], [-0.07, 0.2, 0.0], [0, 0.4, 0.14]]) {
      const p = new Float32Array(3), q = new Float32Array(3);
      Cam.project(L, x, y, z, p, 0); Cam.project(R, -x, y, z, q, 0);
      near(p[0] + q[0], 400, 1e-3, 'x mirrored'); near(p[1], q[1], 1e-3, 'same y'); near(p[2], q[2], 1e-6, 'same depth');
    }
  }
});

test('perspective makes nearer points bigger; orthographic does not', () => {
  const pers = Cam.makeCamera({ yaw: 0, distance: 1.5, frame: fr, width: 400, height: 500 });
  const orth = Cam.makeCamera({ yaw: 0, distance: 0, frame: fr, width: 400, height: 500 });
  const f = [], o = [];
  for (const z of [0.05, 0.15]) {
    const a = new Float32Array(3), b = new Float32Array(3);
    Cam.project(pers, 0.05, 0.27, z, a, 0); f.push(a[0] - 200);
    Cam.project(orth, 0.05, 0.27, z, b, 0); o.push(b[0] - 200);
  }
  assert.ok(f[1] > f[0] * 1.03);
  near(o[1], o[0], 1e-3);
});

test('frame: pivot is on the symmetry plane; the zoom keeps every framed vertex inside the picture at every sheet yaw', () => {
  const rng = (() => { let s = 7; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; })();
  const verts = new Float32Array(300);
  for (let i = 0; i < 100; i++) { verts[i * 3] = (rng() - 0.5) * 0.16; verts[i * 3 + 1] = 0.15 + rng() * 0.26; verts[i * 3 + 2] = -0.09 + rng() * 0.24; }
  const f = Cam.frame(verts);
  assert.equal(f.pivot[0], 0);
  for (const distance of [0, 1.5]) for (const v of Cam.VIEWS) {
    const cam = Cam.makeCamera({ yaw: v.yaw, distance, frame: f, width: 512, height: 640, margin: 0.1 });
    const out = Cam.projectAll(cam, verts);
    for (let i = 0; i < 100; i++) {
      assert.ok(out[i * 3] >= 0 && out[i * 3] <= 512 && out[i * 3 + 1] >= 0 && out[i * 3 + 1] <= 640, 'vertex ' + i + ' outside at yaw ' + v.yaw);
      assert.ok(isFinite(out[i * 3]) && isFinite(out[i * 3 + 1]) && isFinite(out[i * 3 + 2]));
    }
  }
});

test('frame with an index list only counts those vertices', () => {
  const verts = Float32Array.from([0, 0, 0, 0, 1, 0, 5, 9, 5]);
  const f = Cam.frame(verts, Int32Array.from([0, 1]));
  near(f.halfHeight, 0.5, 1e-9); near(f.pivot[1], 0.5, 1e-9);
});

test('bad input is refused with a clear error', () => {
  assert.throws(() => Cam.makeCamera({ yaw: 0, frame: fr, width: 0, height: 10 }), /width and height/);
  assert.throws(() => Cam.frame(new Float32Array(0)), /no vertices/);
});

test('the five views are front, left 3/4, right 3/4, left and right profile with mirrored yaws', () => {
  assert.deepEqual(Cam.VIEWS.map((v) => v.id), ['front', 'left34', 'right34', 'left', 'right']);
  assert.equal(Cam.VIEWS[1].yaw, -Cam.VIEWS[2].yaw); assert.equal(Cam.VIEWS[3].yaw, -Cam.VIEWS[4].yaw);
});
