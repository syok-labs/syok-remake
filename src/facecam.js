/* Syok Remake: camera and projection maths for the face reference sheet (pure functions, no DOM, no network).
   Model space is GNM's: metres, +Y up, +Z is the way the face looks, +X is the SUBJECT's left.
   A view is a camera orbiting the head: yaw 0 = front, +yaw = the camera moves to the subject's left (we see their left side). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SyokFaceCam = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var DEG = Math.PI / 180;

  // The five neutral views of the sheet, in drawing order. "Left" and "right" are the subject's own left and right.
  var VIEWS = [
    { id: 'front', label: 'Front', yaw: 0 },
    { id: 'left34', label: 'Left 3/4', yaw: 45 },
    { id: 'right34', label: 'Right 3/4', yaw: -45 },
    { id: 'left', label: 'Left profile', yaw: 90 },
    { id: 'right', label: 'Right profile', yaw: -90 }
  ];

  // Rotation model -> camera space (row-major 3x3): first turn about Y by yaw, then tilt about X by pitch (camera above = positive).
  function rotation(yawDeg, pitchDeg) {
    var a = (yawDeg || 0) * DEG, e = (pitchDeg || 0) * DEG;
    var sa = Math.sin(a), ca = Math.cos(a), se = Math.sin(e), ce = Math.cos(e);
    return [ca, 0, -sa, -se * sa, ce, -se * ca, ce * sa, se, ce * ca];
  }

  // Frame of the head: the pivot the camera orbits (on the symmetry plane, x = 0) and the extents that decide the zoom.
  // idx (optional) lists the vertices that count (so the shoulders do not shrink the head).
  function frame(verts, idx) {
    var n = idx ? idx.length : verts.length / 3;
    if (!n) throw new Error('frame: no vertices');
    var ymin = Infinity, ymax = -Infinity, zmin = Infinity, zmax = -Infinity, i, v;
    for (i = 0; i < n; i++) {
      v = (idx ? idx[i] : i) * 3;
      if (verts[v + 1] < ymin) ymin = verts[v + 1];
      if (verts[v + 1] > ymax) ymax = verts[v + 1];
      if (verts[v + 2] < zmin) zmin = verts[v + 2];
      if (verts[v + 2] > zmax) zmax = verts[v + 2];
    }
    var pz = (zmin + zmax) / 2, py = (ymin + ymax) / 2, rxz = 0, d;
    for (i = 0; i < n; i++) {
      v = (idx ? idx[i] : i) * 3;
      d = Math.sqrt(verts[v] * verts[v] + (verts[v + 2] - pz) * (verts[v + 2] - pz));
      if (d > rxz) rxz = d;
    }
    return { pivot: [0, py, pz], radiusXZ: rxz, halfHeight: (ymax - ymin) / 2 };
  }

  // opts: {yaw, pitch, distance (metres, 0 = orthographic), frame, width, height, margin (0.08 = 8 % free space)}
  function makeCamera(o) {
    var f = o.frame, m = o.margin == null ? 0.08 : o.margin;
    var W = o.width, H = o.height;
    if (!(W > 0 && H > 0)) throw new Error('makeCamera: width and height must be positive');
    var scale = Math.min(W / 2 / (f.radiusXZ * (1 + m)), H / 2 / (f.halfHeight * (1 + m)));
    return { R: rotation(o.yaw, o.pitch), pivot: f.pivot.slice(), scale: scale, cx: W / 2, cy: H / 2, dist: o.distance == null ? 1.5 : o.distance, width: W, height: H };
  }

  // out[o], out[o+1] = pixel x, y (y grows downward); out[o+2] = depth key, LARGER = NEARER, and linear in screen space
  // (1/distance for a perspective camera, camera z for an orthographic one), so it can be interpolated across a triangle.
  function project(cam, x, y, z, out, o) {
    var R = cam.R, p = cam.pivot;
    var dx = x - p[0], dy = y - p[1], dz = z - p[2];
    var xc = R[0] * dx + R[1] * dy + R[2] * dz, yc = R[3] * dx + R[4] * dy + R[5] * dz, zc = R[6] * dx + R[7] * dy + R[8] * dz;
    var f = 1, key = zc;
    if (cam.dist > 0) {
      var depth = Math.max(cam.dist - zc, 1e-3);
      f = cam.dist / depth; key = 1 / depth;
    }
    out[o] = cam.cx + cam.scale * xc * f;
    out[o + 1] = cam.cy - cam.scale * yc * f;
    out[o + 2] = key;
  }

  function projectAll(cam, verts, out) {
    var n = verts.length / 3;
    out = out && out.length === verts.length ? out : new Float32Array(verts.length);
    for (var i = 0; i < n; i++) project(cam, verts[i * 3], verts[i * 3 + 1], verts[i * 3 + 2], out, i * 3);
    return out;
  }

  // Directions (no translation) into camera space.
  function rotateVectors(cam, vecs, out) {
    var R = cam.R, n = vecs.length / 3;
    out = out && out.length === vecs.length ? out : new Float32Array(vecs.length);
    for (var i = 0; i < n; i++) {
      var x = vecs[i * 3], y = vecs[i * 3 + 1], z = vecs[i * 3 + 2];
      out[i * 3] = R[0] * x + R[1] * y + R[2] * z;
      out[i * 3 + 1] = R[3] * x + R[4] * y + R[5] * z;
      out[i * 3 + 2] = R[6] * x + R[7] * y + R[8] * z;
    }
    return out;
  }

  return { VIEWS: VIEWS, rotation: rotation, frame: frame, makeCamera: makeCamera, project: project, projectAll: projectAll, rotateVectors: rotateVectors };
});
