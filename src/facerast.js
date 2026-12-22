/* Syok Remake: a small software rasteriser for the face reference sheet. Pure arrays, no canvas, no WebGL, no libraries.
   Gouraud-shaded triangles (colour lit per vertex, then blended), a depth buffer, back-face culling, 2x2 supersampling and a soft background. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SyokFaceRast = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // rgba is straight (not premultiplied) colour; alpha is 255 where something was drawn, 0 elsewhere. depth: larger = nearer.
  function createBuffer(w, h) {
    var d = new Float32Array(w * h);
    d.fill(-Infinity);
    return { w: w, h: h, rgba: new Uint8ClampedArray(w * h * 4), depth: d };
  }

  // sxyz: Float32Array(V*3) from facecam.projectAll; tris: indices; colors: Float32Array(V*3), 0..255 per channel.
  // Front faces wind counter-clockwise on screen (GNM triangles are counter-clockwise seen from outside); the others are culled.
  function drawTriangles(buf, sxyz, tris, colors, opts) {
    var cull = !opts || opts.cullBackFaces !== false;
    var W = buf.w, H = buf.h, rgba = buf.rgba, depth = buf.depth, n = tris.length / 3, drawn = 0;
    for (var t = 0; t < n; t++) {
      var a = tris[t * 3], b = tris[t * 3 + 1], c = tris[t * 3 + 2];
      var ax = sxyz[a * 3], ay = sxyz[a * 3 + 1], az = sxyz[a * 3 + 2];
      var bx = sxyz[b * 3], by = sxyz[b * 3 + 1], bz = sxyz[b * 3 + 2];
      var cx = sxyz[c * 3], cy = sxyz[c * 3 + 1], cz = sxyz[c * 3 + 2];
      var area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); // < 0: counter-clockwise on a y-down screen (a front face)
      if (!(Math.abs(area) > 1e-9)) continue;
      if (cull && area > 0) continue;
      var minX = Math.max(0, Math.floor(Math.min(ax, bx, cx))), maxX = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx)));
      var minY = Math.max(0, Math.floor(Math.min(ay, by, cy))), maxY = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)));
      if (minX > maxX || minY > maxY) continue;
      var inv = 1 / area;
      var ar = colors[a * 3], ag = colors[a * 3 + 1], ab = colors[a * 3 + 2];
      var br = colors[b * 3], bg = colors[b * 3 + 1], bb = colors[b * 3 + 2];
      var cr = colors[c * 3], cg = colors[c * 3 + 1], cb = colors[c * 3 + 2];
      var eps = -1e-6;
      for (var y = minY; y <= maxY; y++) {
        var py = y + 0.5;
        for (var x = minX; x <= maxX; x++) {
          var px = x + 0.5;
          var w0 = ((bx - px) * (cy - py) - (by - py) * (cx - px)) * inv; // weight of a
          var w1 = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) * inv; // weight of b
          var w2 = 1 - w0 - w1;
          if (w0 < eps || w1 < eps || w2 < eps) continue;
          var z = w0 * az + w1 * bz + w2 * cz;
          var i = y * W + x;
          if (z <= depth[i]) continue;
          depth[i] = z;
          var o = i * 4;
          rgba[o] = w0 * ar + w1 * br + w2 * cr;
          rgba[o + 1] = w0 * ag + w1 * bg + w2 * cg;
          rgba[o + 2] = w0 * ab + w1 * bb + w2 * cb;
          rgba[o + 3] = 255;
        }
      }
      drawn++;
    }
    return drawn;
  }

  // Lambert shading per vertex. normals are in CAMERA space (unit). albedo: Float32Array(V*3) 0..255.
  // light: {key:[x,y,z] direction TOWARDS the light, ambient, diffuse, fill:[x,y,z], fillAmount}. Returns Float32Array(V*3), 0..255.
  function shadeVertices(normals, albedo, light) {
    var L = light || {};
    var k = norm3(L.key || [-0.4, 0.5, 0.75]), f = norm3(L.fill || [0.7, -0.1, 0.55]);
    var amb = L.ambient == null ? 0.36 : L.ambient, dif = L.diffuse == null ? 0.66 : L.diffuse, fa = L.fillAmount == null ? 0.14 : L.fillAmount;
    var V = normals.length / 3, out = new Float32Array(V * 3);
    for (var v = 0; v < V; v++) {
      var nx = normals[v * 3], ny = normals[v * 3 + 1], nz = normals[v * 3 + 2];
      var s = amb + dif * Math.max(0, nx * k[0] + ny * k[1] + nz * k[2]) + fa * Math.max(0, nx * f[0] + ny * f[1] + nz * f[2]);
      if (s > 1.08) s = 1.08;
      out[v * 3] = Math.min(255, albedo[v * 3] * s);
      out[v * 3 + 1] = Math.min(255, albedo[v * 3 + 1] * s);
      out[v * 3 + 2] = Math.min(255, albedo[v * 3 + 2] * s);
    }
    return out;
  }
  function norm3(v) { var l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }

  // Box-filter down by an integer factor. Colour is averaged over covered samples only; alpha is the covered fraction.
  function downsample(buf, f) {
    var w = Math.floor(buf.w / f), h = Math.floor(buf.h / f), out = createBuffer(w, h), cnt = f * f;
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var r = 0, g = 0, b = 0, c = 0, d = -Infinity;
      for (var j = 0; j < f; j++) for (var i = 0; i < f; i++) {
        var s = (y * f + j) * buf.w + (x * f + i), o = s * 4;
        if (buf.rgba[o + 3]) { r += buf.rgba[o]; g += buf.rgba[o + 1]; b += buf.rgba[o + 2]; c++; }
        if (buf.depth[s] > d) d = buf.depth[s];
      }
      var q = (y * w + x) * 4;
      if (c) { out.rgba[q] = r / c; out.rgba[q + 1] = g / c; out.rgba[q + 2] = b / c; }
      out.rgba[q + 3] = Math.round(255 * c / cnt);
      out.depth[y * w + x] = d;
    }
    return out;
  }

  // Soft studio background: vertical grey gradient with a gentle vignette. Returns a new opaque RGBA array.
  function compositeOnBackground(buf, bg) {
    bg = bg || {};
    var top = bg.top || [228, 228, 232], bottom = bg.bottom || [196, 196, 204], vig = bg.vignette == null ? 0.16 : bg.vignette;
    var w = buf.w, h = buf.h, out = new Uint8ClampedArray(w * h * 4);
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var t = y / Math.max(1, h - 1), dx = (x + 0.5) / w - 0.5, dy = (y + 0.5) / h - 0.5;
      var v = 1 - vig * Math.min(1, (dx * dx + dy * dy) * 2.2);
      var o = (y * w + x) * 4, a = buf.rgba[o + 3] / 255;
      for (var k = 0; k < 3; k++) {
        var base = (top[k] + (bottom[k] - top[k]) * t) * v;
        out[o + k] = base * (1 - a) + buf.rgba[o + k] * a;
      }
      out[o + 3] = 255;
    }
    return out;
  }

  function coverage(buf) { var n = 0; for (var i = 3; i < buf.rgba.length; i += 4) if (buf.rgba[i]) n++; return n; }

  return { createBuffer: createBuffer, drawTriangles: drawTriangles, shadeVertices: shadeVertices, downsample: downsample, compositeOnBackground: compositeOnBackground, coverage: coverage };
});
