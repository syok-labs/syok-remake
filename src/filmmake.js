/* Syok Remake: turns a checked film plan (src/film.js) into an MP4 inside the user's own browser.
   Free: nothing is uploaded and no server draws the film. Needs a browser with WebCodecs (Chrome, Edge, newer Safari). */
(function (root, factory) {
  var d = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = d;
  if (root) root.SyokRemakeFilmMake = d;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null), function (root) {
  'use strict';
  var SIZES = { '9:16': [1080, 1920], '16:9': [1920, 1080] };
  var CODECS = ['avc1.640028', 'avc1.4d0028', 'avc1.42e028'];
  var NOT_ABLE = 'This browser cannot make the video. Please update this phone or browser, or open this page in Chrome or Edge on a computer. Your words are saved.';

  /** Makes the background see-through. A strong plain colour (asked for in film.picturePrompt) goes wherever it is, also inside a handle, so white
      and silver things stay whole. On white only the near-white area joined to the edges goes: white INSIDE the object (like fruit flesh) is kept. */
  function cutOut(px, w, h, screen) {
    var d = px.data, n = w * h, edge = 2 * (w + h);
    function lum(p) { p *= 4; return (d[p] + d[p + 1] + d[p + 2]) / 3; }
    function spread(p) { p *= 4; return Math.max(d[p], d[p + 1], d[p + 2]) - Math.min(d[p], d[p + 1], d[p + 2]); }
    function light(p) { var q = p * 4; return Math.min(d[q], d[q + 1], d[q + 2]) > 224 && spread(p) < 18; }
    function grey(p) { return lum(p) > 80 && spread(p) < 24; }
    /** The strong colour all around the picture, or null when it is white, grey or a scene. */
    function colour() {
      var rim = [], i, k, c = [];
      for (i = 0; i < w; i++) rim.push(2 * w + i, (h - 3) * w + i);
      for (i = 0; i < h; i++) rim.push(i * w + 2, i * w + w - 3);
      for (k = 0; k < 3; k++) c.push(rim.map(function (p) { return d[p * 4 + k]; }).sort(function (a, b) { return a - b; })[rim.length >> 1]);
      var strong = Math.max.apply(null, c) - Math.min.apply(null, c); if (w < 8 || h < 8 || strong < 30) return null;
      c.sure = strong >= 90; // a dull colour may well be in the object too: a melon's flesh on old pink
      c.far = Math.min(45, strong / 2); // a dull green is nearer to grey, so it needs a closer look
      c.dark = Math.max.apply(null, c.slice(0, 3)) < 150 ? 0.6 : 0.4; // how dark a shadow may be: on a murky colour, anything darker is a dark thing
      return rim.filter(function (p) { return like(p, c, c.dark, c.far); }).length > rim.length * 0.95 ? c : null;
    }
    /** Is this the background colour, or its shadow? A shadow is darker but keeps the tint: black feathers on a dull green are not a shadow. */
    function like(p, c, dark, far) {
      p *= 4; var m = c[0] * c[0] + c[1] * c[1] + c[2] * c[2], k = (d[p] * c[0] + d[p + 1] * c[1] + d[p + 2] * c[2]) / m, a = d[p] - k * c[0], b = d[p + 1] - k * c[1], e = d[p + 2] - k * c[2];
      if (!(k > dark && k < 1.45 && a * a + b * b + e * e < far * far)) return false;
      var g = (c[0] + c[1] + c[2]) / 3, r = c[0] - g, s = c[1] - g, t = c[2] - g; // the tint alone, without the light
      return d[p] * r + d[p + 1] * s + d[p + 2] * t > 0.5 * k * (r * r + s * s + t * t);
    }
    /** The edge of the object is mixed with the background colour: give it the object's own colour and make it partly see-through instead. */
    function clean(keep, c) {
      var near = new Uint8Array(n), x, y, p, r, o;
      function at(q, ring) { return ring === 1 ? !keep[q] : near[q] === ring - 1; }
      for (r = 1; r <= 3; r++) for (p = 0; p < n; p++) { // the three outermost pixels all around
        if (!keep[p] || near[p]) continue;
        x = p % w; if ((x && at(p - 1, r)) || (x < w - 1 && at(p + 1, r)) || (p >= w && at(p - w, r)) || (p < n - w && at(p + w, r))) near[p] = r;
      }
      function away(a, b, e) { a -= c[0]; b -= c[1]; e -= c[2]; return Math.sqrt(a * a + b * b + e * e); }
      var was = new Uint8ClampedArray(d);
      for (p = 0; p < n; p++) {
        if (!near[p]) continue;
        x = p % w; y = (p / w) | 0; var sum = [0, 0, 0], m = 0;
        for (var j = Math.max(0, y - 4); j <= Math.min(h - 1, y + 4); j++) for (var i = Math.max(0, x - 4); i <= Math.min(w - 1, x + 4); i++) { o = j * w + i; if (keep[o] && !near[o]) { sum[0] += was[o * 4]; sum[1] += was[o * 4 + 1]; sum[2] += was[o * 4 + 2]; m++; } }
        if (!m) continue; // a thin line stays as it is
        o = p * 4; var full = away(sum[0] / m, sum[1] / m, sum[2] / m), here = away(was[o], was[o + 1], was[o + 2]);
        d[o] = sum[0] / m; d[o + 1] = sum[1] / m; d[o + 2] = sum[2] / m; d[o + 3] = Math.round(255 * Math.min(1, here / (full || 1)));
      }
    }
    /** Walks in from the edges. Colour: the strong background colour. Plain: near-white only. Smooth: also grey that changes gradually (a studio backdrop, a soft shadow). */
    function walk(smooth, key, only) {
      var seen = new Uint8Array(n), q = new Int32Array(n), head = 0, tail = 0, i;
      function add(p, from) {
        if (seen[p]) return;
        if (only && !only[p]) { seen[p] = 1; q[tail++] = p; return; } // already cut away
        if (key ? like(p, key, key.dark, key.far) : light(p) || (smooth && grey(p) && (from < 0 || Math.abs(lum(p) - lum(from)) <= 7))) { seen[p] = 1; q[tail++] = p; }
      }
      for (i = 0; i < w; i++) { add(i, -1); add((h - 1) * w + i, -1); }
      for (i = 0; i < h; i++) { add(i * w, -1); add(i * w + w - 1, -1); }
      function go() { while (head < tail) { var p = q[head++], x = p % w; if (x > 0) add(p - 1, p); if (x < w - 1) add(p + 1, p); if (p >= w) add(p - w, p); if (p < n - w) add(p + w, p); } }
      go();
      if (key && key.sure) { for (i = 0; i < n; i++) if (!seen[i] && like(i, key, 0.7, key.far * 0.67)) { seen[i] = 1; q[tail++] = i; } go(); } // also inside a ring or a handle, with the shadow there
      // Keep the object itself: the biggest piece, and others at least a fiftieth of its size. Specks (a corner signature) go.
      var id = new Int32Array(n), sizes = [0], s, best = 0;
      for (s = 0; s < n; s++) {
        if (seen[s] || id[s]) continue;
        var k = sizes.length, c = 0; head = 0; tail = 0; q[tail++] = s; id[s] = k;
        while (head < tail) {
          var a = q[head++], ax = a % w; c++;
          if (ax > 0 && !seen[a - 1] && !id[a - 1]) { id[a - 1] = k; q[tail++] = a - 1; }
          if (ax < w - 1 && !seen[a + 1] && !id[a + 1]) { id[a + 1] = k; q[tail++] = a + 1; }
          if (a >= w && !seen[a - w] && !id[a - w]) { id[a - w] = k; q[tail++] = a - w; }
          if (a < n - w && !seen[a + w] && !id[a + w]) { id[a + w] = k; q[tail++] = a + w; }
        }
        sizes.push(c); if (c > best) best = c;
      }
      var keep = new Uint8Array(n), kept = 0, touch = 0, box = [w, h, -1, -1];
      for (s = 0; s < n; s++) {
        if (!id[s] || sizes[id[s]] * 50 < best) continue;
        keep[s] = 1; kept++; var cx = s % w, cy = (s / w) | 0;
        if (cx === 0 || cy === 0 || cx === w - 1 || cy === h - 1) touch++;
        if (cx < box[0]) box[0] = cx; if (cx > box[2]) box[2] = cx; if (cy < box[1]) box[1] = cy; if (cy > box[3]) box[3] = cy;
      }
      return { keep: keep, box: box, share: kept / n, touch: touch / edge };
    }
    /** Some picture makers paint the asked colour only as a disc or a box behind the thing, on white. Then the cut-out has that colour all
        along its edge: walk in once more from there. Only for the colour that was asked for, which the thing itself does not have. */
    function inside(r) {
      var rim = [], p, x, k, c = [], o;
      for (p = 0; p < n; p++) { if (!r.keep[p]) continue; x = p % w; if (x < 6 || x > w - 7 || p < 6 * w || p >= n - 6 * w || !r.keep[p - 6] || !r.keep[p + 6] || !r.keep[p - 6 * w] || !r.keep[p + 6 * w]) rim.push(p); }
      if (rim.length < 40) return null;
      for (k = 0; k < 3; k++) c.push(rim.map(function (q) { return d[q * 4 + k]; }).sort(function (a, b) { return a - b; })[rim.length >> 1]);
      var top = Math.max.apply(null, c), low = Math.min.apply(null, c), main = c.indexOf(top);
      if (top - low < 60 || (screen === 'green' ? main !== 1 : screen === 'blue' ? main !== 2 : !(main === 0 && c[2] > c[1] + 30))) return null;
      c.sure = true; c.far = 45; c.dark = 0.4;
      if (rim.filter(function (q) { return like(q, c, c.dark, c.far); }).length < rim.length * 0.7) return null;
      o = walk(false, c, r.keep); o.key = c; return fine(o) ? o : null;
    }
    function fine(r) { return r.share > 0.03 && r.share < 0.92 && r.touch <= 0.01; }
    var key = colour(), byColour = key && walk(false, key);
    if (byColour && fine(byColour)) {
      for (var j = 0; j < n; j++) if (!byColour.keep[j]) d[j * 4 + 3] = 0;
      clean(byColour.keep, key);
      return { ok: true, box: byColour.box, share: byColour.share, back: key.slice(), murky: !key.sure };
    }
    var plain = walk(false), smooth = walk(true), disc;
    // The smooth cut is for a backdrop that is not white, or for taking off a shadow. If it eats the object (a grey one), stay with the plain cut.
    var r = plain.touch > 0.01 || smooth.share > plain.share * 0.75 ? smooth : plain;
    disc = screen && fine(r) && r.share > 0.4 && inside(r); // a disc or a box is big; a lone frog on white is not
    if (disc) { for (i = 0; i < n; i++) if (!disc.keep[i]) d[i * 4 + 3] = 0; clean(disc.keep, disc.key); return { ok: true, box: disc.box, share: disc.share, back: disc.key.slice(), murky: false }; }
    for (var i = 0; i < n; i++) if (!r.keep[i]) d[i * 4 + 3] = 0;
    // Nothing left, almost everything left, or still running off the edge: no plain background, so it cannot be shown as a shape.
    return { ok: fine(r), box: r.box, share: r.share };
  }

  /** Loads one picture (data: or blob: address) and prepares the colour version and the dark-shape version. */
  function preparePicture(src, inkColor, doc, screen) {
    doc = doc || document;
    return new Promise(function (ok, bad) {
      var im = new Image(); im.onload = function () { ok(im); }; im.onerror = function () { bad(new Error('A picture could not be opened.')); }; im.src = src;
    }).then(function (im) {
      var k = Math.min(1, 900 / Math.max(im.naturalWidth, im.naturalHeight)), w = Math.max(1, Math.round(im.naturalWidth * k)), h = Math.max(1, Math.round(im.naturalHeight * k));
      var c = doc.createElement('canvas'); c.width = w; c.height = h; var g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, w, h);
      var px = g.getImageData(0, 0, w, h), cut = cutOut(px, w, h, screen);
      if (!cut.ok) throw new Error('A picture came back without a plain background.');
      var b = cut.box, bw = b[2] - b[0] + 1, bh = b[3] - b[1] + 1;
      g.putImageData(px, 0, 0);
      function part(tint) {
        var o = doc.createElement('canvas'); o.width = bw; o.height = bh; var x = o.getContext('2d'); x.drawImage(c, b[0], b[1], bw, bh, 0, 0, bw, bh);
        if (tint) { x.globalCompositeOperation = 'source-in'; x.fillStyle = tint; x.fillRect(0, 0, bw, bh); }
        return o;
      }
      return { image: part(), shape: part(inkColor), w: bw, h: bh, back: cut.back ? 'rgb(' + cut.back.join(',') + ')' : '#fff', murky: !!cut.murky };
    });
  }

  /** A place behind the things: opened as it is, only made smaller. */
  function preparePlace(src, doc) {
    doc = doc || document;
    return new Promise(function (ok, bad) { var im = new Image(); im.onload = function () { ok(im); }; im.onerror = function () { bad(new Error('A picture could not be opened.')); }; im.src = src; }).then(function (im) {
      var k = Math.min(1, 1100 / Math.max(im.naturalWidth, im.naturalHeight)), c = doc.createElement('canvas'); c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); return { image: c, w: c.width, h: c.height };
    });
  }

  /** A small original tune and sound marks, made from sine waves on the device: no samples, so no music licence is needed. */
  /** voice: [{ at, data (mono samples), rate, soft }], spoken over the music, which then plays softly. soft (0 to 1): not a voice but the
      sound of a filmed clip, laid under everything at that level. */
  /** moves: what happens on the stage ([{ t, kind }] from film.moveSounds): soft little sounds, under the voice. */
  function makeSound(film, rate, voice, moves) {
    voice = voice || [];
    rate = rate || 48000;
    var OAC = root && (root.OfflineAudioContext || root.webkitOfflineAudioContext);
    if (!OAC) return Promise.resolve(null);
    var ac = new OAC(2, Math.round(film.seconds * rate), rate), out = ac.createGain(); var spoken = voice.some(function (v) { return !v.soft; }); out.gain.value = spoken ? 0.17 : voice.length ? 0.28 : 0.55; out.connect(ac.destination);
    var level = out.gain.value;
    voice.forEach(function (v) {
      if (!v.data.length) return;
      var top = 0; for (var i = 0; i < v.data.length; i++) { var a = Math.abs(v.data[i]); if (a > top) top = a; }
      var b = ac.createBuffer(1, v.data.length, v.rate), src = ac.createBufferSource(), g = ac.createGain(); b.copyToChannel(v.data, 0);
      g.gain.value = v.soft ? Math.min(1.5, 0.8 / Math.max(top, 0.001)) * v.soft * (spoken ? 0.35 : 1) : top > 0.001 ? Math.min(6, 0.8 / top) : 1; src.buffer = b; src.connect(g); g.connect(ac.destination); src.start(v.at);
    });
    function note(t, f, len, vol, type) {
      if (t >= film.seconds) return;
      var o = ac.createOscillator(), g = ac.createGain(); o.type = type || 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g); g.connect(out); o.start(t); o.stop(Math.min(film.seconds, t + len + 0.02));
    }
    var roots = film.look === 'night' || film.look === 'blueprint' ? [220, 174.61, 130.81, 196] : [261.63, 196, 220, 174.61], beat = 0.5, n = 0;
    for (var t = 0; t < film.seconds - 0.6; t += beat, n++) {
      var r = roots[((n / 8) | 0) % 4], minor = r === 220, ch = [1, minor ? 1.1892 : 1.2599, 1.4983, 2];
      note(t, r * ch[[0, 2, 1, 3, 2, 1, 3, 2][n % 8]], 0.42, 0.09, 'triangle');
      if (n % 4 === 0) note(t, r / 2, 0.9, 0.16);
    }
    film.scenes.forEach(function (s, i) {
      if (i && !film.footage) note(s.start, 660, 0.12, 0.12);
      if (s.kind === 'question') for (var k = Math.ceil(s.start) ; k < s.end - 0.2; k++) note(k, 990, 0.06, 0.1, 'square');
      if (s.kind === 'reveal') [523.25, 659.25, 783.99, 1046.5].forEach(function (f, k) { note(s.start + k * 0.07, f, 0.5, 0.16, 'triangle'); });
    });
    var fx = ac.createGain(); fx.gain.value = spoken ? 0.22 : 0.36; fx.connect(ac.destination);
    /** A tone that slides from f to g. */
    function slide(t, f, g, len, vol, type) {
      if (t < 0 || t + len > film.seconds) return;
      var o = ac.createOscillator(), v = ac.createGain(); o.type = type || 'sine'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(g, t + len);
      v.gain.setValueAtTime(0.0001, t); v.gain.exponentialRampToValueAtTime(vol, t + 0.012); v.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(v); v.connect(fx); o.start(t); o.stop(t + len + 0.02);
    }
    var DO = {
      step: function (t) { slide(t, 210, 120, 0.06, 0.1, 'triangle'); }, jump: function (t) { slide(t, 260, 620, 0.2, 0.16); }, land: function (t) { slide(t, 150, 55, 0.16, 0.34); },
      hit: function (t) { slide(t, 190, 48, 0.24, 0.5); slide(t, 900, 240, 0.09, 0.16, 'square'); }, fall: function (t) { slide(t, 980, 260, 0.6, 0.08); }, roll: function (t) { for (var k = 0; k < 8; k++) slide(t + k * 0.17, 130 + 20 * (k % 2), 95, 0.12, 0.12 - k * 0.012, 'triangle'); },
      whoosh: function (t) { slide(t, 240, 760, 0.18, 0.05, 'triangle'); slide(t + 0.16, 760, 200, 0.24, 0.05, 'triangle'); }, shake: function (t) { for (var k = 0; k < 7; k++) slide(t + k * 0.09, k % 2 ? 330 : 280, k % 2 ? 300 : 260, 0.06, 0.06, 'triangle'); },
      grow: function (t) { slide(t, 220, 700, 0.7, 0.1); }, shrink: function (t) { slide(t, 700, 220, 0.7, 0.1); }, push: function (t) { slide(t, 95, 70, 0.3, 0.2, 'triangle'); }
    };
    (moves || []).slice(0, 400).forEach(function (m) { if (DO[m.kind]) DO[m.kind](m.t); });
    out.gain.setValueAtTime(level, Math.max(0, film.seconds - 0.8)); out.gain.linearRampToValueAtTime(0.0001, film.seconds);
    return ac.startRendering();
  }

  function canMake(w, h) {
    if (!root || typeof root.VideoEncoder !== 'function' || typeof root.VideoFrame !== 'function') return Promise.resolve(null);
    return CODECS.reduce(function (p, codec) {
      return p.then(function (got) {
        if (got) return got;
        var cfg = { codec: codec, width: w, height: h, bitrate: 3e6 /* plenty for flat graphics; keeps a 60 s film under the 25 MB a file of the free storage plan */, framerate: 30 };
        return root.VideoEncoder.isConfigSupported(cfg).then(function (r) { return r && r.supported ? cfg : null; }, function () { return null; });
      });
    }, Promise.resolve(null));
  }

  /** deps: { film: SyokRemakeFilm, muxer: Mp4Muxer }. onProgress(0..1). signal: AbortSignal. Resolves {blob, hasSound, seconds, poster}. */
  /** Lets the page do other work. Not a timer: browsers slow timers down in a tab that is in the background, which made a 30 s film take minutes. */
  function breathe() {
    return new Promise(function (ok) {
      if (!root.MessageChannel) { setTimeout(ok, 0); return; }
      var c = new root.MessageChannel(); c.port1.onmessage = function () { c.port1.close(); ok(); }; c.port2.postMessage(0);
    });
  }
  /** Waits until the encoder has taken a frame off its list (the timer is only for browsers without that signal). */
  function room(enc) {
    return new Promise(function (ok) { var t = setTimeout(done, 50); function done() { clearTimeout(t); enc.ondequeue = null; ok(); } enc.ondequeue = done; });
  }
  /** One small picture of the film, shown in the player before play is pressed. */
  function still(cv) {
    try { var c = document.createElement('canvas'); c.width = Math.round(cv.width / 3); c.height = Math.round(cv.height / 3); c.getContext('2d').drawImage(cv, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.8); } catch (e) { return ''; }
  }
  function makeVideo(film, pics, deps, onProgress, signal) {
    var F = deps.film, M = deps.muxer, size = deps.size || SIZES[film.aspect], W = size[0], H = size[1], fps = F.FPS, total = Math.round(film.seconds * fps);
    var failed = null, enc = null, aenc = null, poster = '', shot = Math.min(total - 1, Math.round(1.5 * fps));
    function stopIf() { if (failed) throw failed; if (signal && signal.aborted) { var e = new Error('Stopped. Nothing was saved.'); e.name = 'AbortError'; throw e; } }
    return canMake(W, H).then(function (cfg) {
      if (!cfg) throw new Error(NOT_ABLE);
      stopIf();
      return Promise.all([makeSound(film, 0, deps.voice, F.moveSounds ? F.moveSounds(film, pics) : []).catch(function () { return null; }), canSound()]).then(async function (r) {
        var buf = r[1] ? r[0] : null, target = new M.ArrayBufferTarget();
        var mux = new M.Muxer(Object.assign({ target: target, fastStart: 'in-memory', video: { codec: 'avc', width: W, height: H, frameRate: fps } }, buf ? { audio: { codec: 'aac', numberOfChannels: 2, sampleRate: 48000 } } : {}));
        enc = new root.VideoEncoder({ output: function (c, m) { mux.addVideoChunk(c, m); }, error: function (e) { failed = e; } }); enc.configure(cfg);
        if (buf) {
          aenc = new root.AudioEncoder({ output: function (c, m) { mux.addAudioChunk(c, m); }, error: function (e) { failed = e; } });
          aenc.configure({ codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 });
          var N = 4800;
          for (var a = 0; a < buf.length; a += N) {
            var len = Math.min(N, buf.length - a), data = new Float32Array(len * 2);
            data.set(buf.getChannelData(0).subarray(a, a + len), 0); data.set(buf.getChannelData(1).subarray(a, a + len), len);
            var ad = new root.AudioData({ format: 'f32-planar', sampleRate: 48000, numberOfFrames: len, numberOfChannels: 2, timestamp: Math.round(a / 48000 * 1e6), data: data }); aenc.encode(ad); ad.close();
          }
        }
        var cv = document.createElement('canvas'); cv.width = W; cv.height = H; var ctx = cv.getContext('2d', { alpha: false });
        for (var i = 0; i < total; i++) {
          stopIf();
          if (deps.frame) { await deps.frame(ctx, W, H, i / fps); stopIf(); } else F.drawFilm(ctx, W, H, film, i / fps, pics); // frame: a film made of real clips
          if (i === shot) poster = still(cv);
          var vf = new root.VideoFrame(cv, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) }); enc.encode(vf, { keyFrame: i % (fps * 2) === 0 }); vf.close();
          // Let the encoder catch up and the page stay alive.
          if (i % 5 === 4 || enc.encodeQueueSize > 8) { if (onProgress) onProgress((i + 1) / total * 0.98); await breathe(); stopIf(); while (enc.encodeQueueSize > 8) { await room(enc); stopIf(); } }
        }
        await enc.flush(); if (aenc) await aenc.flush(); stopIf(); mux.finalize(); if (onProgress) onProgress(1);
        return { blob: new Blob([target.buffer], { type: 'video/mp4' }), hasSound: !!buf, seconds: film.seconds, poster: poster };
      });
    }).finally(function () { [enc, aenc].forEach(function (e) { try { if (e && e.state !== 'closed') e.close(); } catch (x) { /* already closed */ } }); });
  }
  /** Can this browser put sound into an MP4? */
  function canSound() {
    return Promise.resolve(root.AudioEncoder ? root.AudioEncoder.isConfigSupported({ codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 }).then(function (r) { return !!(r && r.supported); }, function () { return false; }) : false);
  }
  /** Any sound file the browser can open -> its samples. */
  function decodeSound(bytes) {
    var OAC = root && (root.OfflineAudioContext || root.webkitOfflineAudioContext); if (!OAC) return Promise.reject(new Error('This browser cannot open sounds.'));
    return new OAC(1, 1, 48000).decodeAudioData(bytes);
  }
  return { canSound: canSound, decodeSound: decodeSound, SIZES: SIZES, NOT_ABLE: NOT_ABLE, cutOut: cutOut, preparePicture: preparePicture, preparePlace: preparePlace, makeSound: makeSound, canMake: canMake, makeVideo: makeVideo };
});
