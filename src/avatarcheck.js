/* Syok Remake, "My avatar": every decision of the live camera check, as plain sums on face landmarks. Pure: no camera, no network,
   no page. A "face" is MediaPipe Face Landmarker's list of 478 points {x, y} (0 to 1 of the unmirrored frame). MIT licence. */
(function (root, factory) {
  var d = factory();
  if (typeof module === 'object' && module.exports) module.exports = d;
  if (root) root.SyokRemakeAvatarCheck = d;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';
  /* nose tip, the two cheek edges, outer eye corners, chin, lips (inner top and bottom, the two corners) */
  var P = { nose: 1, cheekA: 234, cheekB: 454, eyeA: 33, eyeB: 263, chin: 152, lipTop: 13, lipLow: 14, mouthA: 61, mouthB: 291 };
  var MIN_FACE = 100, LOST = 400, TURN_LIMIT = 8000, START_LIMIT = 30000, FRONT_HOLD = 400, TURN_HOLD = 150, STALL = 1500;
  var PROMPTS = { left: 'Turn your head to the left', right: 'Turn your head to the right', up: 'Look up' };

  /** The oval the face belongs in, in pixels of the frame. The screen draws exactly this one. */
  function guide(w, h) { var s = Math.min(w, h); return { cx: w / 2, cy: h * 0.5, rx: s * 0.32, ry: s * 0.43 }; }

  function box(face) {
    var x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (var i = 0; i < face.length; i++) { var p = face[i]; if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
    return { x0: x0, x1: x1, y0: y0, y1: y1 };
  }
  function has(face) { return !!face && Object.keys(P).every(function (k) { var p = face[P[k]]; return p && isFinite(p.x) && isFinite(p.y); }); }

  /** Where the nose sits between the two cheek edges: 0.5 is straight ahead. The frame is not mirrored, so the person's own LEFT is on
      the right of the picture: above 0.5 means turned to their left, below 0.5 to their right. */
  function yaw(face, w) {
    var a = face[P.cheekA].x * w, b = face[P.cheekB].x * w, lo = Math.min(a, b), hi = Math.max(a, b);
    return hi - lo > 1 ? (face[P.nose].x * w - lo) / (hi - lo) : 0.5;
  }
  /** Where the nose tip sits between the eyes and the chin: it gets smaller when the head tips back to look up. */
  function pitch(face) {
    var eye = (face[P.eyeA].y + face[P.eyeB].y) / 2, chin = face[P.chin].y;
    return chin - eye > 0.001 ? (face[P.nose].y - eye) / (chin - eye) : 0.4;
  }

  /** The mouth, as far as points can tell: inside the frame, between nose and chin, and of a believable width. */
  function mouthShown(face, w, h) {
    var pts = [face[P.lipTop], face[P.lipLow], face[P.mouthA], face[P.mouthB]];
    if (pts.some(function (p) { return p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1; })) return false;
    var fw = Math.abs(face[P.cheekB].x - face[P.cheekA].x) * w, mw = Math.abs(face[P.mouthB].x - face[P.mouthA].x) * w;
    var my = (face[P.lipTop].y + face[P.lipLow].y) / 2;
    return fw > 0 && mw / fw > 0.18 && mw / fw < 0.8 && my > face[P.nose].y && my < face[P.chin].y;
  }

  /** What is wrong with this frame: null, 'none', 'many', 'small', 'outside' or 'mouth'. */
  function problem(faces, w, h) {
    if (!faces || !faces.length || !(w > 0 && h > 0)) return 'none';
    if (faces.length > 1) return 'many';
    var f = faces[0]; if (!has(f)) return 'none';
    var fw = Math.abs(f[P.cheekB].x - f[P.cheekA].x) * w, b = box(f), g = guide(w, h);
    var turned = Math.abs(yaw(f, w) - 0.5) > 0.12; // a turned head looks narrower
    if (fw * 720 / Math.min(w, h) < (turned ? MIN_FACE * 0.7 : MIN_FACE)) return 'small';
    var dx = ((b.x0 + b.x1) / 2 * w - g.cx) / g.rx, dy = ((b.y0 + b.y1) / 2 * h - g.cy) / g.ry;
    if (dx * dx + dy * dy > 0.3 || (b.x1 - b.x0) * w > g.rx * 2.3 || (b.y1 - b.y0) * h > g.ry * 2.3 || b.x0 < -0.02 || b.x1 > 1.02 || b.y0 < -0.04 || b.y1 > 1.04) return 'outside';
    if (!turned && !mouthShown(f, w, h)) return 'mouth';
    return null;
  }
  var HINTS = { none: 'Show your face to the camera.', many: 'Only one face may be in the picture.', small: 'Come closer to the camera.', outside: 'Keep your face inside the oval.', mouth: 'Keep your mouth uncovered and in the picture.' };
  var FAILS = { none: 'Your face left the picture.', many: 'A second face came into the picture.', small: 'You moved too far from the camera.', outside: 'Your face left the oval.', mouth: 'Your mouth was covered or left the picture.', slow: 'The head move was not seen in time.', start: 'Your face was not seen clearly in time.', stall: 'The check stopped seeing the camera for a moment.' };

  /** Two head moves in random order: one to the left, and one to the right or up. */
  function prompts(random) {
    var two = ['left', random() < 0.5 ? 'right' : 'up'];
    return random() < 0.5 ? two : [two[1], two[0]];
  }

  /** One live check, from "look at the camera" to the end of the sentence. */
  function session(list) { return { prompts: list.slice(0, 2), phase: 'front', index: 0, seen: [], since: 0, held: 0, last: 0, good: 0, base: 0.4, fail: '' }; }

  function poseIs(name, face, w, base) {
    var y = yaw(face, w);
    if (name === 'left') return y >= 0.68;
    if (name === 'right') return y <= 0.32;
    return name === 'up' && y > 0.3 && y < 0.7 && pitch(face) <= base - 0.11;
  }
  /* Measured on Google's own standard face (canonical_face_model.obj, 55 cm away): 0.64 is a turn of about 8 degrees, 0.68 about 11, and
     0.11 of look-up about 13. */
  function isFront(face, w, base) { var y = yaw(face, w); return y > 0.36 && y < 0.64 && (base == null || pitch(face) > base - 0.06); }

  /** One looked-at frame at time t (milliseconds, rising). Changes and returns the session's view. phase: front, turn, back, speak or failed. */
  function step(s, faces, w, h, t) {
    if (s.phase === 'failed') return view(s, '');
    if (!s.since) { s.since = t; s.last = t; s.good = t; }
    if (s.phase !== 'front' && t - s.last > STALL) return fail(s, 'stall');
    s.last = t;
    var bad = problem(faces, w, h), face = bad === 'none' || bad === 'many' ? null : faces[0];
    /* A face that is lost, or swapped for two, ends the try at any point. While the words are being said, every check counts. */
    var lost = s.phase === 'speak' ? bad : (bad === 'none' || bad === 'many' ? bad : null);
    if (!lost) s.good = t; else if (s.phase !== 'front' && t - s.good > LOST) return fail(s, lost);
    var ok = !bad || (s.phase !== 'front' && bad === 'mouth');
    if (s.phase === 'front') {
      if (!bad && isFront(face, w)) { if (!s.held) { s.held = t; s.base = pitch(face); } else if (t - s.held >= FRONT_HOLD) next(s, 'turn', t); }
      else s.held = 0;
      if (s.phase === 'front' && t - s.since > START_LIMIT) return fail(s, 'start');
    } else if (s.phase === 'turn') {
      if (ok && poseIs(s.prompts[s.index], face, w, s.base)) { if (!s.held) s.held = t; else if (t - s.held >= TURN_HOLD) { s.seen[s.index] = true; next(s, 'back', t); } }
      else s.held = 0;
      if (s.phase === 'turn' && t - s.since > TURN_LIMIT) return fail(s, 'slow');
    } else if (s.phase === 'back') {
      if (!bad && isFront(face, w, s.base)) { if (s.index + 1 < s.prompts.length) { s.index++; next(s, 'turn', t); } else next(s, 'speak', t); }
      else if (t - s.since > TURN_LIMIT) return fail(s, 'slow');
    }
    return view(s, bad ? HINTS[bad] : '');
  }
  function next(s, phase, t) { s.phase = phase; s.since = t; s.held = 0; s.good = t; }
  function fail(s, why) { s.phase = 'failed'; s.fail = why; return view(s, ''); }
  function view(s, hint) {
    return { phase: s.phase, prompt: s.phase === 'turn' ? PROMPTS[s.prompts[s.index]] : s.phase === 'back' ? 'Now look at the camera again' : s.phase === 'front' ? 'Look straight at the camera' : '',
      hint: hint, fail: s.fail ? FAILS[s.fail] : '', passed: s.phase === 'speak' && s.seen[0] === true && s.seen[1] === true };
  }

  return { P: P, MIN_FACE: MIN_FACE, LOST: LOST, TURN_LIMIT: TURN_LIMIT, PROMPTS: PROMPTS, guide: guide, yaw: yaw, pitch: pitch, mouthShown: mouthShown, problem: problem, prompts: prompts, session: session, step: step };
});
