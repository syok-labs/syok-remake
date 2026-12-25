/* Syok Remake: reference frames from a video file, taken in this browser. Nothing is uploaded.
   window.SyokRemakeVideoFrames.fromBlob(blob, count) -> {ok, frames:[{atSeconds, src}], durationSeconds, sceneCount, scenes} | {ok:false, error} */
(function (root, factory) {
  var core = typeof require === 'function' && typeof module !== 'undefined' ? require('./core.js') : root && root.SyokRemakeCore;
  var api = factory(core, root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SyokRemakeVideoFrames = api;
})(typeof self !== 'undefined' ? self : this, function (core, root) {
  'use strict';
  var MAX_FILE = 300 * 1000 * 1000, MAX_SECONDS = 600, MAX_FRAMES = 6, WIDTH = 480, MAX_SRC = 600000;

  // Evenly spread times inside the video, never at the very start or end.
  function frameTimes(duration, count) {
    var n = Math.max(1, Math.min(MAX_FRAMES, Math.floor(count) || 1));
    if (!isFinite(duration) || duration <= 0) return [];
    var out = [];
    for (var i = 0; i < n; i++) out.push(Math.round(((i + 1) / (n + 1)) * duration * 100) / 100);
    return out;
  }

  function waitFor(el, names, ms) {
    return new Promise(function (resolve, reject) {
      var t = setTimeout(function () { done(new Error('timeout')); }, ms);
      function ok() { done(null); }
      function bad() { done(new Error('decode')); }
      function done(err) {
        clearTimeout(t);
        names.forEach(function (n) { el.removeEventListener(n, ok); });
        el.removeEventListener('error', bad);
        if (err) reject(err); else resolve();
      }
      names.forEach(function (n) { el.addEventListener(n, ok); });
      el.addEventListener('error', bad);
    });
  }

  function seek(v, t) {
    var p = waitFor(v, ['seeked'], 8000);
    v.currentTime = t;
    return p;
  }

  function fromBlob(blob, count) {
    var bad = function (error) { return Promise.resolve({ ok: false, error: error }); };
    var doc = root && root.document;
    if (!doc || !blob || !blob.size) return bad('Choose a video file first.');
    if (blob.size > MAX_FILE) return bad('That file is larger than 300 MB. Use a shorter or smaller copy.');
    var v = doc.createElement('video');
    v.muted = true; v.preload = 'auto'; v.playsInline = true;
    var url = root.URL.createObjectURL(blob);
    function end() { v.removeAttribute('src'); v.load(); root.URL.revokeObjectURL(url); }
    var meta = waitFor(v, ['loadeddata'], 15000);
    v.src = url;
    return meta.then(function () {
      // Recordings made in a browser often do not say how long they are until you jump past the end.
      if (isFinite(v.duration)) return null;
      var p = waitFor(v, ['durationchange'], 8000);
      v.currentTime = 1e7;
      return p;
    }).then(function () {
      var dur = v.duration;
      if (!isFinite(dur) || dur <= 0 || !v.videoWidth) throw new Error('decode');
      if (dur > MAX_SECONDS) throw new Error('long');
      var c = doc.createElement('canvas');
      c.width = Math.min(WIDTH, v.videoWidth);
      c.height = Math.max(1, Math.round(c.width * v.videoHeight / v.videoWidth));
      var g = c.getContext('2d');
      var frames = [];
      return frameTimes(dur, count || 4).reduce(function (p, t) {
        return p.then(function () { return seek(v, t); }).then(function () {
          g.drawImage(v, 0, 0, c.width, c.height);
          var src = c.toDataURL('image/jpeg', 0.8);
          if (src.length >= MAX_SRC) src = c.toDataURL('image/jpeg', 0.5);
          if (src.length < MAX_SRC) frames.push({ atSeconds: t, src: src });
        });
      }, Promise.resolve()).then(function () {
        if (!frames.length) throw new Error('decode');
        var scenes = [];
        try { if (core) scenes = core.planScenes(dur, [], { maxSceneSec: 5 }); } catch (e) { scenes = []; }
        return { ok: true, durationSeconds: dur, frames: frames, sceneCount: scenes.length || null, scenes: scenes };
      });
    }).then(function (r) { end(); return r; }, function (e) {
      end();
      return { ok: false, error: e && e.message === 'long' ? 'That video is longer than 10 minutes. Use a shorter clip.'
        : 'This browser could not read that video. Try an MP4 (H.264) or WebM copy of it.' };
    });
  }

  return { fromBlob: fromBlob, frameTimes: frameTimes, MAX_FILE: MAX_FILE };
});
