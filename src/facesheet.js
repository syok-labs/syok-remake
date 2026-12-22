/* Syok Remake: face reference sheet logic (pure: no DOM, no network, nothing is generated or paid for).
   Turns GNM head meshes into shaded pictures with src/facecam.js + src/facerast.js, and lays the pictures out as one sheet.
   The head object comes from gnm/gnm.mjs (loaded by the page only when the panel is used); makeRng is passed in from there. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./facecam.js'), require('./facerast.js'));
  else root.SyokFaceSheet = factory(root.SyokFaceCam, root.SyokFaceRast);
})(typeof self !== 'undefined' ? self : this, function (Cam, Rast) {
  'use strict';
  var GENDERS = ['female', 'male'];
  var ETHNICITIES = ['middle_eastern', 'asian', 'white', 'black'];
  var DEFAULT_EXPRESSIONS = ['happy', 'surprise', 'wink_left', 'smile_wide'];
  // Same list as the model's own (a test compares them), so the page can show the choices before anything is downloaded.
  var EXPRESSION_LABELS = ['surprise', 'disgust', 'suck', 'compress_face', 'stretch_face', 'happy', 'squint', 'platysma', 'blow', 'funneler', 'smile_wide', 'corners_down', 'pucker', 'wink_left', 'wink_right', 'mouth_left', 'mouth_right', 'lips_roll_in', 'snarl', 'tongue_center'];
  var MAX_EXPRESSIONS = 6;
  var MAX_SEED = 2147483647;
  var NOTE = 'Reference render of a 3D head (GNM). Not a photo. No hair, no skin texture.';

  // Flat "clay" colours: neutral on purpose, so nobody mistakes the sheet for a photo.
  var COLORS = {
    skin: [198, 190, 184], sclera: [238, 236, 232], iris: [84, 98, 112], pupil: [16, 16, 18],
    teeth: [232, 226, 214], lower_teeth: [232, 226, 214], tongue: [176, 108, 112]
  };

  function clampInt(v, lo, hi, dflt) {
    var n = Math.floor(Number(v));
    return isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;
  }

  // Checks the choices the user made and fills in defaults. Throws on a label the model does not know.
  function normalise(o, knownExpressions) {
    o = o || {};
    var gender = o.gender || 'female', ethnicity = o.ethnicity || 'asian';
    if (GENDERS.indexOf(gender) < 0) throw new Error('Unknown gender: ' + gender);
    if (ETHNICITIES.indexOf(ethnicity) < 0) throw new Error('Unknown ethnicity: ' + ethnicity);
    var seen = {}, expressions = [];
    (o.expressions || DEFAULT_EXPRESSIONS).forEach(function (e) {
      if (seen[e]) return;
      if (knownExpressions && knownExpressions.indexOf(e) < 0) throw new Error('Unknown expression: ' + e);
      seen[e] = true; expressions.push(e);
    });
    return {
      gender: gender, ethnicity: ethnicity,
      seed: clampInt(o.seed, 0, MAX_SEED, 1),
      expressions: expressions.slice(0, MAX_EXPRESSIONS),
      width: clampInt(o.width, 64, 2048, 512), height: clampInt(o.height, 80, 2560, 640),
      supersample: clampInt(o.supersample, 1, 3, 2)
    };
  }

  // A small stable number from text, so each expression gets its own random draw that does not change when the list changes.
  function hashText(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h >>> 0;
  }
  function expressionSeed(seed, label) { return ((seed >>> 0) ^ hashText(label)) >>> 0; }

  // ---- shading inputs ----
  function headVertices(head, verts) {
    // Vertices that decide the framing: skin from just under the chin upwards (the shoulders and neck base are left out).
    var eyeY = 0, n = 0, i, v;
    for (i = 0; i < head.numVertices; i++) {
      var part = head.parts[head.vertexPart[i]];
      if (part === 'left_eye' || part === 'right_eye') { eyeY += verts[i * 3 + 1]; n++; }
    }
    eyeY = n ? eyeY / n : 0.3;
    var out = [], floor = eyeY - 0.17;
    for (i = 0; i < head.numVertices; i++) {
      v = verts[i * 3 + 1];
      if (v >= floor) out.push(i);
    }
    return Int32Array.from(out);
  }

  function vertexAlbedo(head, verts) {
    var V = head.numVertices, out = new Float32Array(V * 3), i, c, part;
    var centre = {}, count = {};
    for (i = 0; i < V; i++) {
      part = head.parts[head.vertexPart[i]];
      if (part === 'left_eye' || part === 'right_eye') {
        var k = centre[part] || (centre[part] = [0, 0, 0]);
        k[0] += verts[i * 3]; k[1] += verts[i * 3 + 1]; k[2] += verts[i * 3 + 2]; count[part] = (count[part] || 0) + 1;
      }
    }
    for (var p in centre) { centre[p][0] /= count[p]; centre[p][1] /= count[p]; centre[p][2] /= count[p]; }
    for (i = 0; i < V; i++) {
      part = head.parts[head.vertexPart[i]];
      if (part === 'left_eye' || part === 'right_eye') {
        // iris and pupil are painted by direction from the eyeball centre (the eyes look straight ahead, +Z)
        var m = centre[part], dx = verts[i * 3] - m[0], dy = verts[i * 3 + 1] - m[1], dz = verts[i * 3 + 2] - m[2];
        var cosA = dz / (Math.sqrt(dx * dx + dy * dy + dz * dz) || 1);
        c = cosA > 0.978 ? COLORS.pupil : cosA > 0.857 ? COLORS.iris : COLORS.sclera;
      } else if (part === 'upper_teeth_and_gums') c = COLORS.teeth;
      else if (part === 'lower_teeth_and_gums') c = COLORS.lower_teeth;
      else if (part === 'tongue') c = COLORS.tongue;
      else c = COLORS.skin;
      out[i * 3] = c[0]; out[i * 3 + 1] = c[1]; out[i * 3 + 2] = c[2];
    }
    return out;
  }

  // Draws ONE view of a posed mesh. view: {yaw, pitch}. frame: from Cam.frame (shared by all views of a sheet so the scale matches).
  // Returns {buf (supersampled, with depth), small (downsampled to width x height), rgba (opaque, on the soft background)}.
  function renderView(head, verts, view, frame, o, cache) {
    var ss = o.supersample, W = o.width * ss, H = o.height * ss;
    var cam = Cam.makeCamera({ yaw: view.yaw, pitch: view.pitch || 0, distance: o.distance == null ? 1.5 : o.distance, frame: frame, width: W, height: H, margin: o.margin == null ? 0.1 : o.margin });
    cache = cache || {};
    if (!cache.normals) cache.normals = head.computeNormals(verts);
    if (!cache.albedo) cache.albedo = vertexAlbedo(head, verts);
    var nCam = Cam.rotateVectors(cam, cache.normals);
    var lit = Rast.shadeVertices(nCam, cache.albedo, o.light);
    var sxyz = Cam.projectAll(cam, verts);
    var buf = Rast.createBuffer(W, H);
    Rast.drawTriangles(buf, sxyz, head.triangles, lit, { cullBackFaces: true });
    var small = ss > 1 ? Rast.downsample(buf, ss) : buf;
    return { buf: buf, small: small, rgba: Rast.compositeOnBackground(small, o.background), width: small.w, height: small.h };
  }

  // The whole sheet: five neutral views, then one front view per chosen expression. onProgress(done, total) is optional.
  // gnm: { makeRng } from gnm/gnm.mjs. Same options + same seed give the same pictures.
  function renderSheet(head, gnm, options, onProgress) {
    var o = normalise(options, head.manifest && head.manifest.samplerLabels && head.manifest.samplerLabels.expression);
    var identity = head.sampleIdentity(o.gender, o.ethnicity, gnm.makeRng(o.seed));
    var neutral = head.evaluate({ identity: identity });
    var frame = Cam.frame(neutral, headVertices(head, neutral));
    var total = Cam.VIEWS.length + o.expressions.length, done = 0, views = [];
    var cache = {};
    Cam.VIEWS.forEach(function (v) {
      var r = renderView(head, neutral, v, frame, o, cache);
      views.push({ id: v.id, label: v.label, kind: 'pose', width: r.width, height: r.height, rgba: r.rgba, coverage: Rast.coverage(r.small) });
      if (onProgress) onProgress(++done, total);
    });
    o.expressions.forEach(function (label) {
      var expr = head.sampleExpression(label, gnm.makeRng(expressionSeed(o.seed, label)));
      var verts = head.evaluate({ identity: identity, expression: expr });
      var r = renderView(head, verts, Cam.VIEWS[0], frame, o, null);
      views.push({ id: 'expr-' + label, label: label.replace(/_/g, ' '), kind: 'expression', width: r.width, height: r.height, rgba: r.rgba, coverage: Rast.coverage(r.small) });
      if (onProgress) onProgress(++done, total);
    });
    return { options: o, views: views };
  }

  // ---- sheet layout (pixels). Everything is a rectangle; the page draws pictures and text into them. ----
  function layoutSheet(o) {
    o = o || {};
    var cellW = o.cellW || 256, cellH = o.cellH || 320, gap = o.gap == null ? 16 : o.gap, pad = o.pad == null ? 24 : o.pad;
    var header = o.header == null ? 56 : o.header, labelH = o.labelH == null ? 30 : o.labelH, footer = o.footer == null ? 34 : o.footer;
    var poses = o.poses == null ? Cam.VIEWS.length : o.poses, exprs = o.expressions == null ? 0 : o.expressions;
    var perRow = Math.max(poses, exprs, 1);
    var width = pad * 2 + perRow * cellW + (perRow - 1) * gap;
    var rows = (poses ? 1 : 0) + (exprs ? 1 : 0);
    var rowH = cellH + labelH;
    var height = header + pad + rows * rowH + Math.max(0, rows - 1) * gap + pad + footer;
    var cells = [], y = header + pad;
    function row(count, kind) {
      var rowW = count * cellW + (count - 1) * gap, x0 = Math.round((width - rowW) / 2);
      for (var i = 0; i < count; i++) cells.push({ kind: kind, index: i, x: x0 + i * (cellW + gap), y: y, w: cellW, h: cellH, labelX: x0 + i * (cellW + gap) + cellW / 2, labelY: y + cellH + labelH / 2 });
      y += rowH + gap;
    }
    if (poses) row(poses, 'pose');
    if (exprs) row(exprs, 'expression');
    return { width: width, height: height, header: { x: pad, y: 0, w: width - 2 * pad, h: header }, footer: { x: pad, y: height - footer, w: width - 2 * pad, h: footer }, cells: cells };
  }

  // File names: plain lower-case letters, digits, dashes. kind 'sheet' or a view id such as 'front' or 'expr-happy'.
  function slug(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'x'; }
  function fileName(o, id) {
    var n = normalise(o);
    return 'syok-face-ref_' + slug(n.gender) + '-' + slug(n.ethnicity) + '-s' + n.seed + '_' + slug(id || 'sheet') + '.png';
  }

  return {
    GENDERS: GENDERS, ETHNICITIES: ETHNICITIES, DEFAULT_EXPRESSIONS: DEFAULT_EXPRESSIONS, EXPRESSION_LABELS: EXPRESSION_LABELS, MAX_EXPRESSIONS: MAX_EXPRESSIONS, NOTE: NOTE, COLORS: COLORS,
    normalise: normalise, expressionSeed: expressionSeed, headVertices: headVertices, vertexAlbedo: vertexAlbedo,
    renderView: renderView, renderSheet: renderSheet, layoutSheet: layoutSheet, fileName: fileName, slug: slug
  };
});
