/* Syok Remake core: pure functions, no dependencies, no network.
 * UMD: CommonJS export in Node, window.SyokRemakeCore in a browser. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SyokRemakeCore = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MAX_REDOS = 2;
  var MAX_DURATION = 180;
  var MIN_SCENE_TENTHS = 10; // 1.0s
  var MAX_SCENE_TENTHS = 80; // 8.0s
  var CHECKLIST = Object.freeze(['Shot type', 'Subject position', 'Main colour', 'On-screen text']);

  /* ---------- 1. parsePostLink ---------- */

  var PLATFORMS = [
    ['youtube', ['youtu.be', 'youtube.com']],
    ['tiktok', ['tiktok.com']],
    ['instagram', ['instagram.com']],
    ['x', ['x.com', 'twitter.com']],
    ['facebook', ['facebook.com', 'fb.watch']]
  ];

  function fail(reason) {
    return { ok: false, platform: null, reason: reason };
  }

  function isPrivateIPv4(host) {
    var m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
    if (!m) return false;
    var a = +m[1], b = +m[2];
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 169 && b === 254) return true;
    return false;
  }

  function isPrivateIPv6(host) {
    var h = host.toLowerCase();
    if (h === '::1' || h === '::') return true;
    if (/^f[cd][0-9a-f]{0,2}:/.test(h)) return true; // fc00::/7 unique local
    if (/^fe[89ab][0-9a-f]?:/.test(h)) return true; // fe80::/10 link-local
    // IPv4-mapped, as normalised by URL: ::ffff:7f00:1
    var m = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(h);
    if (m) {
      var hi = parseInt(m[1], 16), lo = parseInt(m[2], 16);
      return isPrivateIPv4([hi >> 8, hi & 255, lo >> 8, lo & 255].join('.'));
    }
    return false;
  }

  function parsePostLink(url) {
    if (typeof url !== 'string' || url.trim() === '') {
      return fail('Please paste a link to a post.');
    }
    var text = url.trim();
    var u;
    try {
      u = new URL(text);
    } catch (e) {
      return fail('That does not look like a full web link (it should start with https://).');
    }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') {
      return fail('Only http and https links are supported.');
    }
    var host = u.hostname.toLowerCase().replace(/\.$/, '');
    if (host.charAt(0) === '[' && host.charAt(host.length - 1) === ']') {
      host = host.slice(1, -1);
    }
    if (host === '') return fail('That link has no website address.');
    if (host === 'localhost' || /\.localhost$/.test(host)) {
      return fail('Links to localhost are not allowed.');
    }
    if (/\.local$/.test(host)) {
      return fail('Links to .local network names are not allowed.');
    }
    if (isPrivateIPv4(host) || isPrivateIPv6(host)) {
      return fail('Links to private or loopback network addresses are not allowed.');
    }
    var platform = 'other';
    for (var i = 0; i < PLATFORMS.length; i++) {
      var domains = PLATFORMS[i][1];
      for (var j = 0; j < domains.length; j++) {
        if (host === domains[j] || host.slice(-(domains[j].length + 1)) === '.' + domains[j]) {
          platform = PLATFORMS[i][0];
        }
      }
    }
    return { ok: true, platform: platform, reason: '' };
  }

  /* ---------- 2. planScenes (integer tenths internally) ---------- */

  function tenths(x) {
    return Math.round(x * 10);
  }

  // Longest clip each video provider makes (seconds). Wan makes fixed 5 s clips.
  var PROVIDER_MAX_SCENE_SEC = { default: 8, wan: 5 };

  function maxSceneSecFor(provider) {
    return Object.prototype.hasOwnProperty.call(PROVIDER_MAX_SCENE_SEC, provider) ? PROVIDER_MAX_SCENE_SEC[provider] : PROVIDER_MAX_SCENE_SEC.default;
  }

  function planScenes(durationSec, cutTimes, opts) {
    var maxTenths = MAX_SCENE_TENTHS;
    if (opts && opts.maxSceneSec !== undefined) {
      if (typeof opts.maxSceneSec !== 'number' || !isFinite(opts.maxSceneSec) || opts.maxSceneSec < 1 || opts.maxSceneSec > 30) {
        throw new Error('maxSceneSec must be a number from 1 to 30');
      }
      maxTenths = tenths(opts.maxSceneSec);
    }
    if (typeof durationSec !== 'number' || !isFinite(durationSec) || durationSec <= 0) {
      throw new Error('durationSec must be a positive number');
    }
    if (durationSec > MAX_DURATION) {
      throw new Error('durationSec must not exceed ' + MAX_DURATION + ' seconds');
    }
    var total = tenths(durationSec);
    if (total < 1) {
      throw new Error('durationSec must be at least 0.1 seconds');
    }
    var seen = {};
    var cuts = [];
    (Array.isArray(cutTimes) ? cutTimes : []).forEach(function (c) {
      if (typeof c !== 'number' || !isFinite(c)) return;
      var t = tenths(c);
      if (t <= 0 || t >= total || seen[t]) return;
      seen[t] = true;
      cuts.push(t);
    });
    cuts.sort(function (a, b) { return a - b; });

    var bounds = [0].concat(cuts, [total]);
    var scenes = [];
    for (var i = 0; i < bounds.length - 1; i++) {
      scenes.push({ start: bounds[i], end: bounds[i + 1] });
    }

    // Merge scenes shorter than 1.0s into the shorter neighbour (previous on a tie).
    function len(s) { return s.end - s.start; }
    while (scenes.length > 1) {
      var idx = -1;
      for (var k = 0; k < scenes.length; k++) {
        if (len(scenes[k]) < MIN_SCENE_TENTHS && (idx === -1 || len(scenes[k]) < len(scenes[idx]))) idx = k;
      }
      if (idx === -1) break;
      var target;
      if (idx === 0) target = 1;
      else if (idx === scenes.length - 1) target = idx - 1;
      else target = len(scenes[idx - 1]) <= len(scenes[idx + 1]) ? idx - 1 : idx + 1;
      var lo = Math.min(idx, target), hi = Math.max(idx, target);
      scenes.splice(lo, 2, { start: scenes[lo].start, end: scenes[hi].end });
    }

    // Split scenes longer than 8.0s into equal parts (remainder tenths go to the first parts).
    var out = [];
    scenes.forEach(function (s) {
      var l = len(s);
      var n = Math.ceil(l / maxTenths);
      var base = Math.floor(l / n);
      var extra = l - base * n;
      var pos = s.start;
      for (var p = 0; p < n; p++) {
        var size = base + (p < extra ? 1 : 0);
        out.push({ id: out.length + 1, start: pos / 10, end: (pos + size) / 10 });
        pos += size;
      }
    });
    return out;
  }

  /* ---------- 3. framePlan ---------- */

  function framePlan(scenes) {
    return scenes.map(function (s) {
      var st = tenths(s.start), en = tenths(s.end);
      var first = st + 1, last = en - 1;
      if (last < first) {
        // Very short scene: use the middle so firstAt <= lastAt and both stay in the scene.
        first = last = Math.floor((st + en) / 2);
      }
      return { id: s.id, firstAt: first / 10, lastAt: last / 10 };
    });
  }

  /* ---------- 4. grading ---------- */

  var GRADE_KEYS = ['shot', 'position', 'colour', 'text'];

  function gradeScene(result) {
    if (!result || typeof result !== 'object') {
      throw new Error('gradeScene needs {shot, position, colour, text} booleans');
    }
    var failed = [];
    GRADE_KEYS.forEach(function (key, i) {
      if (typeof result[key] !== 'boolean') {
        throw new Error('gradeScene: "' + key + '" must be true or false');
      }
      if (!result[key]) failed.push(CHECKLIST[i]);
    });
    return { pass: failed.length === 0, failed: failed };
  }

  /* ---------- 5. redo rules ---------- */

  function copy(state, changes) {
    var next = {};
    Object.keys(state).forEach(function (k) { next[k] = state[k]; });
    Object.keys(changes).forEach(function (k) { next[k] = changes[k]; });
    return next;
  }

  function newSceneState(id) {
    return { id: id, redosUsed: 0, status: 'pending', lastGrade: null, keptAnyway: false };
  }

  function recordCheck(state, grade) {
    if (!state || typeof state !== 'object') throw new Error('recordCheck needs a scene state');
    if (!grade || typeof grade.pass !== 'boolean' || !Array.isArray(grade.failed)) {
      throw new Error('recordCheck needs a grade from gradeScene');
    }
    if (state.status === 'kept') throw new Error('This scene was already kept as it is');
    return copy(state, {
      status: grade.pass ? 'pass' : 'fail',
      lastGrade: { pass: grade.pass, failed: grade.failed.slice() }
    });
  }

  function canRedo(state) {
    return state.status === 'fail' && state.redosUsed < MAX_REDOS;
  }

  function useRedo(state) {
    if (!canRedo(state)) {
      throw new Error('No redo available for this scene (needs a failed check and fewer than ' + MAX_REDOS + ' redos used)');
    }
    return copy(state, { redosUsed: state.redosUsed + 1, status: 'pending' });
  }

  function needsSideBySide(state) {
    return state.status === 'fail' && state.redosUsed >= MAX_REDOS;
  }

  function keepAnyway(state) {
    if (!needsSideBySide(state)) {
      throw new Error('Keep anyway is only allowed after a failed check with all ' + MAX_REDOS + ' redos used');
    }
    return copy(state, { keptAnyway: true, status: 'kept' });
  }

  /* ---------- 6 & 7. gates and counts ---------- */

  function canApprove(states) {
    return Array.isArray(states) && states.length > 0 && states.every(function (s) {
      return s.status === 'pass' || s.status === 'kept';
    });
  }

  function canPasteAudio(states) {
    return canApprove(states);
  }

  function sceneCostCount(states) {
    if (!Array.isArray(states)) return 0;
    return states.filter(function (s) { return s.status === 'pending'; }).length;
  }

  return {
    MAX_REDOS: MAX_REDOS,
    CHECKLIST: CHECKLIST,
    parsePostLink: parsePostLink,
    planScenes: planScenes,
    maxSceneSecFor: maxSceneSecFor,
    PROVIDER_MAX_SCENE_SEC: PROVIDER_MAX_SCENE_SEC,
    framePlan: framePlan,
    gradeScene: gradeScene,
    newSceneState: newSceneState,
    recordCheck: recordCheck,
    canRedo: canRedo,
    useRedo: useRedo,
    needsSideBySide: needsSideBySide,
    keepAnyway: keepAnyway,
    canApprove: canApprove,
    canPasteAudio: canPasteAudio,
    sceneCostCount: sceneCostCount
  };
});
