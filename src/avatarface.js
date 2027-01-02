/* Syok Remake, "My avatar": is the person in an uploaded video the person in front of the camera now? Everything runs in the page: no
   picture, and no face number, is sent anywhere. Faces are found by MediaPipe (src/avatar.js), straightened to 112 x 112, and turned
   into 128 numbers by SFace (OpenCV Zoo, Apache-2.0) with ONNX Runtime Web (MIT). MIT licence. */
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var d = factory(node ? require('./avatarcheck.js') : root.SyokRemakeAvatarCheck);
  if (node) module.exports = d;
  if (root && d) root.SyokRemakeAvatarFace = d;
})(typeof window !== 'undefined' ? window : null, function (C) {
  'use strict';
  if (!C) return null;
  var SIZE = 112, GOAL = [[38.2946, 51.6963], [73.5318, 51.5014], [56.0252, 71.7366], [41.5493, 92.3655], [70.7299, 92.2041]];
  var POINTS = [468, 473, 1, 61, 291]; // the two irises, nose tip, mouth corners
  /* Measured with these very steps. 149 people of the public LFW set, 4 photos averaged against 4 others taken years apart: the same person
     reached 0.78 in 99 of 100 cases; different people 0.62 at most (22,052 comparisons), and so did two invented women in tudung. So the
     averages must reach 0.75. The model's own limit for one photo against one (0.363) is far too loose here. */
  var AVERAGE = 0.75, LOWEST = 0.50, LIVE_LOWEST = 0.50, MIN_LIVE = 6, MOVES = 2, MIN_VIDEO_LOOKS = 4;
  var EVERY = 0.5, LOOK_LIMIT = 15, MIN_FACE = 100;

  /** The turn, size and shift that put the five points of a face on their places: x' = a x - b y + e, y' = b x + a y + f. */
  function straighten(face, w, h) {
    var p = POINTS.map(function (i) { return [face[i].x * w, face[i].y * h]; }), ms = [0, 0], md = [0, 0], i;
    for (i = 0; i < 5; i++) { ms[0] += p[i][0] / 5; ms[1] += p[i][1] / 5; md[0] += GOAL[i][0] / 5; md[1] += GOAL[i][1] / 5; }
    var v = 0, a = 0, b = 0;
    for (i = 0; i < 5; i++) { var x = p[i][0] - ms[0], y = p[i][1] - ms[1], X = GOAL[i][0] - md[0], Y = GOAL[i][1] - md[1]; v += x * x + y * y; a += x * X + y * Y; b += x * Y - y * X; }
    if (!(v > 0)) return null;
    a /= v; b /= v;
    return { a: a, b: b, e: md[0] - a * ms[0] + b * ms[1], f: md[1] - b * ms[0] - a * ms[1] };
  }
  function unit(v) { var n = 0, i, o = new Float32Array(v.length); for (i = 0; i < v.length; i++) n += v[i] * v[i]; n = Math.sqrt(n); if (!(n > 0) || !isFinite(n)) return null; for (i = 0; i < v.length; i++) o[i] = v[i] / n; return o; }
  function alike(a, b) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }
  function average(list) { var o = new Float32Array(list[0].length); list.forEach(function (v) { for (var i = 0; i < o.length; i++) o[i] += v[i]; }); return unit(o); }

  function good(v) { return v && v.length === 128 && Math.abs(alike(v, v) - 1) < 0.01; }
  /** One and the same person from the first frame to the last? */
  function steady(live, turned) {
    if (!Array.isArray(live) || !Array.isArray(turned) || turned.length !== MOVES || live.length < MIN_LIVE || !turned.every(good) || !live.every(good)) return false;
    var first = live.slice(0, 3), me = average(first); if (!me) return false; // the frames that ended the steps: each like each other
    if (first.some(function (v, i) { return first.some(function (x, j) { return j > i && !(alike(v, x) >= LIVE_LOWEST); }); })) return false;
    return live.concat(turned).every(function (v) { return alike(v, me) >= LIVE_LOWEST; });
  }

  /** The decision. video, live: lists of face numbers; turned: those of the two frames that counted as the head moves. Anything missing,
      broken or unsure is a no. */
  function verdict(video, live, turned) {
    if (!Array.isArray(video) || video.length < MIN_VIDEO_LOOKS || !video.every(good) || !steady(live, turned)) return { ok: false, why: 'live' };
    var me = average(live), them = average(video); if (!them) return { ok: false, why: 'live' };
    var mean = alike(me, them), low = Math.min.apply(null, video.map(function (v) { return alike(v, me); }));
    return { ok: mean >= AVERAGE && low >= LOWEST, why: mean >= AVERAGE && low >= LOWEST ? '' : 'other', average: mean, lowest: low };
  }

  /** What one look at a frame is good for: a problem word, or 'turned' (seen, but too far to the side to compare), or 'ok'. */
  function usable(faces, w, h) {
    if (!faces || !faces.length) return 'none';
    if (faces.length > 1) return 'many';
    var f = faces[0]; if (!f[468] || !f[473]) return 'none';
    if (Math.abs(f[C.P.cheekB].x - f[C.P.cheekA].x) * w < MIN_FACE * (Math.abs(C.yaw(f, w) - 0.5) > 0.12 ? 0.7 : 1)) return 'small';
    return Math.abs(C.yaw(f, w) - 0.5) > 0.2 ? 'turned' : 'ok';
  }

  var SAY = {
    open: 'This browser cannot open that video. Try an MP4 from your phone\u2019s camera.',
    short: 'That video is under 1 second. Choose a longer one.',
    none: 'Your face is not in the picture the whole time. Choose a video where it always is.',
    many: 'There is a second face in that video. Choose one with only you in it.',
    small: 'Your face is too small in that video. Choose one filmed closer.',
    turned: 'You look away too much in that video. Choose one where you face the camera.'
  };
  function bad(k) { return Object.assign(new Error(SAY[k]), { known: true }); }

  /** Look at the first 15 seconds of an uploaded video, twice a second: every look must show exactly one face.
      env: video (an element with the file in it, loaded), detect(video) -> faces, print(video, face, w, h) -> Promise of numbers,
      seek(seconds) -> Promise, progress(0..1), stopped(). -> { seconds, prints } */
  function readVideo(env) {
    var v = env.video, w = v.videoWidth, h = v.videoHeight, d = v.duration;
    if (!(w > 0 && h > 0) || !isFinite(d)) return Promise.reject(bad('open'));
    if (d < 1) return Promise.reject(bad('short'));
    var end = Math.min(d, LOOK_LIMIT), times = [], t; for (t = 0.05; t < end - 0.02; t += EVERY) times.push(t);
    var prints = [], turned = 0, i = 0;
    function next() {
      if (env.stopped && env.stopped()) return Promise.reject(Object.assign(new Error('stopped'), { stopped: true }));
      if (i >= times.length) {
        if (turned > times.length * 0.3 || prints.length < Math.min(MIN_VIDEO_LOOKS, times.length)) throw bad('turned');
        while (prints.length < MIN_VIDEO_LOOKS && prints.length) prints.push(prints[prints.length - 1]); // a 1 second video has only two looks
        return { seconds: end, prints: prints };
      }
      if (env.progress) env.progress(i / times.length);
      return env.seek(times[i++]).then(function () {
        var faces = env.detect(v), u = usable(faces, w, h);
        if (u === 'turned') { turned++; return next(); }
        if (u !== 'ok') throw bad(u);
        return env.print(v, faces[0], w, h).then(function (p) { if (!p) throw bad('open'); prints.push(p); return next(); });
      });
    }
    return Promise.resolve().then(next);
  }

  /* ---------- the face numbers, fetched only when asked for ---------- */
  var ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';
  /* The browser itself compares each download with its fingerprint and refuses anything else. */
  var PINNED = {
    code: [ORT + 'ort.wasm.min.mjs', 'sha256-wh2cMm1FOkphOYJwyATVl54RhUBZfLDAf3s9ZOYJgjQ=', 'text/javascript'],
    loader: [ORT + 'ort-wasm-simd-threaded.mjs', 'sha256-MO0LXNEYLt6TH+pEivtWfU3HBeyVevCfEIor5fdw2sM=', 'text/javascript'],
    engine: [ORT + 'ort-wasm-simd-threaded.wasm', 'sha256-S4hMIDsPpI0Fe+MzLGVRP/hao8W93WlGrMD6t+zaAB0=', 'application/wasm'],
    model: ['/assets/remake-face/sface-int8.onnx', 'sha256-Kw6UHm8WzASMIK7gyOMfVpEY9l1wKRRUD3v9wUBI14o=', 'application/octet-stream']
  };
  var load = null;
  function pinned(f) { return fetch(f[0], { integrity: f[1], credentials: 'omit' }).then(function (r) { if (!r.ok) throw new Error('A file of the face check did not arrive.'); return r.arrayBuffer(); }); }
  /** -> Promise of print(drawable, face, w, h) -> Promise of 128 numbers */
  function loadPrinter(doc) {
    if (!load) {
      load = Promise.all([pinned(PINNED.code), pinned(PINNED.loader), pinned(PINNED.engine), pinned(PINNED.model)]).then(function (got) {
        var u = [PINNED.code, PINNED.loader].map(function (f, i) { return URL.createObjectURL(new Blob([got[i]], { type: f[2] })); });
        return import(u[0]).then(function (ort) {
          ort.env.logLevel = 'error'; ort.env.wasm.numThreads = 1; ort.env.wasm.proxy = false; ort.env.wasm.wasmPaths = { mjs: u[1] }; ort.env.wasm.wasmBinary = got[2];
          return ort.InferenceSession.create(new Uint8Array(got[3]), { executionProviders: ['wasm'], logSeverityLevel: 3 }).then(function (s) {
            var canvas = doc.createElement('canvas'); canvas.width = canvas.height = SIZE;
            var g = canvas.getContext('2d', { willReadFrequently: true }), line = Promise.resolve();
            return function (what, face, w, h) {
              var m = straighten(face, w, h); if (!m) return Promise.resolve(null);
              g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, SIZE, SIZE);
              g.setTransform(m.a, m.b, -m.b, m.a, m.e, m.f); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(what, 0, 0, w, h);
              var d = g.getImageData(0, 0, SIZE, SIZE).data, n = SIZE * SIZE, x = new Float32Array(3 * n);
              for (var i = 0; i < n; i++) { x[i] = d[4 * i]; x[n + i] = d[4 * i + 1]; x[2 * n + i] = d[4 * i + 2]; }
              var run = line.then(function () { var feed = {}; feed[s.inputNames[0]] = new ort.Tensor('float32', x, [1, 3, SIZE, SIZE]); return s.run(feed); }).then(function (o) { return unit(o[s.outputNames[0]].data); });
              line = run.catch(function () {}); return run;
            };
          });
        }).finally(function () { u.forEach(function (x) { URL.revokeObjectURL(x); }); });
      });
      load.catch(function () { load = null; });
    }
    return load;
  }

  return { AVERAGE: AVERAGE, LOWEST: LOWEST, MIN_LIVE: MIN_LIVE, SAY: SAY, PINNED: PINNED, straighten: straighten, alike: alike, average: average, steady: steady, verdict: verdict, usable: usable, readVideo: readVideo, loadPrinter: loadPrinter };
});
