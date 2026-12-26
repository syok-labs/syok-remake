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
  var NOT_ABLE = 'This browser cannot make the video. Please open this page in Chrome or Edge on a computer. Your words are saved.';

  /** Makes the near-white area joined to the edges see-through. White INSIDE the object (like fruit flesh) is kept. */
  function cutOut(px, w, h) {
    var d = px.data, seen = new Uint8Array(w * h), q = new Int32Array(w * h), head = 0, tail = 0, i, kept = 0;
    function light(p) { p *= 4; return Math.min(d[p], d[p + 1], d[p + 2]) > 224 && Math.max(d[p], d[p + 1], d[p + 2]) - Math.min(d[p], d[p + 1], d[p + 2]) < 18; }
    function add(p) { if (!seen[p] && light(p)) { seen[p] = 1; q[tail++] = p; } }
    for (i = 0; i < w; i++) { add(i); add((h - 1) * w + i); }
    for (i = 0; i < h; i++) { add(i * w); add(i * w + w - 1); }
    while (head < tail) { var p = q[head++], x = p % w; if (x > 0) add(p - 1); if (x < w - 1) add(p + 1); if (p >= w) add(p - w); if (p < w * (h - 1)) add(p + w); }
    var box = [w, h, -1, -1];
    for (i = 0; i < w * h; i++) {
      if (seen[i]) { d[i * 4 + 3] = 0; continue; }
      kept++; var cx = i % w, cy = (i / w) | 0;
      if (cx < box[0]) box[0] = cx; if (cx > box[2]) box[2] = cx; if (cy < box[1]) box[1] = cy; if (cy > box[3]) box[3] = cy;
    }
    var share = kept / (w * h);
    // Nothing removed, or almost everything: the picture has no plain background, so it cannot be shown as a shape.
    return { ok: share > 0.03 && share < 0.92, box: box, share: share };
  }

  /** Loads one picture (data: or blob: address) and prepares the colour version and the dark-shape version. */
  function preparePicture(src, inkColor, doc) {
    doc = doc || document;
    return new Promise(function (ok, bad) {
      var im = new Image(); im.onload = function () { ok(im); }; im.onerror = function () { bad(new Error('A picture could not be opened.')); }; im.src = src;
    }).then(function (im) {
      var k = Math.min(1, 900 / Math.max(im.naturalWidth, im.naturalHeight)), w = Math.max(1, Math.round(im.naturalWidth * k)), h = Math.max(1, Math.round(im.naturalHeight * k));
      var c = doc.createElement('canvas'); c.width = w; c.height = h; var g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, w, h);
      var px = g.getImageData(0, 0, w, h), cut = cutOut(px, w, h);
      if (!cut.ok) throw new Error('A picture came back without a plain background.');
      var b = cut.box, bw = b[2] - b[0] + 1, bh = b[3] - b[1] + 1;
      g.putImageData(px, 0, 0);
      function part(tint) {
        var o = doc.createElement('canvas'); o.width = bw; o.height = bh; var x = o.getContext('2d'); x.drawImage(c, b[0], b[1], bw, bh, 0, 0, bw, bh);
        if (tint) { x.globalCompositeOperation = 'source-in'; x.fillStyle = tint; x.fillRect(0, 0, bw, bh); }
        return o;
      }
      return { image: part(), shape: part(inkColor), w: bw, h: bh };
    });
  }

  /** A small original tune and sound marks, made from sine waves on the device: no samples, so no music licence is needed. */
  function makeSound(film, rate) {
    rate = rate || 48000;
    var OAC = root && (root.OfflineAudioContext || root.webkitOfflineAudioContext);
    if (!OAC) return Promise.resolve(null);
    var ac = new OAC(2, Math.round(film.seconds * rate), rate), out = ac.createGain(); out.gain.value = 0.55; out.connect(ac.destination);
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
      if (i) note(s.start, 660, 0.12, 0.12);
      if (s.kind === 'question') for (var k = Math.ceil(s.start) ; k < s.end - 0.2; k++) note(k, 990, 0.06, 0.1, 'square');
      if (s.kind === 'reveal') [523.25, 659.25, 783.99, 1046.5].forEach(function (f, k) { note(s.start + k * 0.07, f, 0.5, 0.16, 'triangle'); });
    });
    out.gain.setValueAtTime(0.55, Math.max(0, film.seconds - 0.8)); out.gain.linearRampToValueAtTime(0.0001, film.seconds);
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

  /** deps: { film: SyokRemakeFilm, muxer: Mp4Muxer }. onProgress(0..1). signal: AbortSignal. Resolves {blob, hasSound, seconds}. */
  function makeVideo(film, pics, deps, onProgress, signal) {
    var F = deps.film, M = deps.muxer, size = deps.size || SIZES[film.aspect], W = size[0], H = size[1], fps = F.FPS, total = Math.round(film.seconds * fps);
    var failed = null, enc = null, aenc = null;
    function stopIf() { if (failed) throw failed; if (signal && signal.aborted) { var e = new Error('Stopped. Nothing was saved.'); e.name = 'AbortError'; throw e; } }
    return canMake(W, H).then(function (cfg) {
      if (!cfg) throw new Error(NOT_ABLE);
      stopIf();
      return Promise.all([makeSound(film).catch(function () { return null; }), Promise.resolve(root.AudioEncoder ? root.AudioEncoder.isConfigSupported({ codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 }).then(function (r) { return !!(r && r.supported); }, function () { return false; }) : false)]).then(async function (r) {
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
          F.drawFilm(ctx, W, H, film, i / fps, pics);
          var vf = new root.VideoFrame(cv, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) }); enc.encode(vf, { keyFrame: i % (fps * 2) === 0 }); vf.close();
          // Let the encoder catch up and the page stay alive.
          if (i % 5 === 4 || enc.encodeQueueSize > 8) { if (onProgress) onProgress((i + 1) / total * 0.98); do { await new Promise(function (ok) { setTimeout(ok, 0); }); stopIf(); } while (enc.encodeQueueSize > 8); }
        }
        await enc.flush(); if (aenc) await aenc.flush(); stopIf(); mux.finalize(); if (onProgress) onProgress(1);
        return { blob: new Blob([target.buffer], { type: 'video/mp4' }), hasSound: !!buf, seconds: film.seconds };
      });
    }).finally(function () { [enc, aenc].forEach(function (e) { try { if (e && e.state !== 'closed') e.close(); } catch (x) { /* already closed */ } }); });
  }
  return { SIZES: SIZES, NOT_ABLE: NOT_ABLE, cutOut: cutOut, preparePicture: preparePicture, makeSound: makeSound, canMake: canMake, makeVideo: makeVideo };
});
