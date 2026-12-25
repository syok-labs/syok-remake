/* Syok Remake: the saved-task model for one remake (pure data, no storage, no network, no DOM).
   The page decides where a task is stored (the user's own Cloudflare, never their computer); this file only
   builds, changes, summarises, serialises and strictly parses it. Every change returns a NEW task.
   Scene fields id/redosUsed/status/lastGrade/keptAnyway match src/core.js (status: pending | pass | fail | kept). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SyokRemakeTasks = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var VERSION = 1;
  var MAX_SCENES = 60;
  var MAX_DURATION = 180;
  var MAX_LINK = 2048;
  var MAX_URL = 2048;
  var MAX_DATA_URI = 300000;   // one data: URI (chars)
  var MAX_NOTE = 500;
  var MAX_JSON = 4000000;      // whole saved task (chars)
  var MAX_REDOS = 2;
  var LENGTH_TOLERANCE = 0.10; // the scenes together must be within 10% of the reference length
  var PLATFORMS = ['youtube', 'tiktok', 'instagram', 'x', 'facebook', 'other'];
  var STATUSES = ['pending', 'pass', 'fail', 'kept'];
  var CHECKLIST = ['Shot type', 'Subject position', 'Main colour', 'On-screen text'];
  var OWN_CHECKLIST = CHECKLIST.concat(['What happens']); // the user's own shot list: the clip is also held against the words

  // A short fingerprint of some text (two 32-bit FNV-style passes, 16 hex chars). Not a secret and not for security:
  // it only tells "same content" from "changed", the way a verdict is tied to the exact clip it was given for.
  function hashText(str) {
    var a = 0x811c9dc5, b = 0x01000193 ^ 0x9e3779b9, i, c;
    str = String(str);
    for (i = 0; i < str.length; i++) {
      c = str.charCodeAt(i);
      a = Math.imul(a ^ c, 0x01000193) >>> 0;
      b = Math.imul(b ^ c, 0x85ebca6b) >>> 0;
      b = (b ^ (b >>> 13)) >>> 0;
    }
    return ('00000000' + a.toString(16)).slice(-8) + ('00000000' + b.toString(16)).slice(-8);
  }
  function cleanHash(h) { return typeof h === 'string' && /^[0-9a-f]{16}$/.test(h) ? h : null; }
  // What a clip was made from: the time span, the note and the swapped-in picture. If any of these change after the
  // clip was made, the clip is out of date and that one scene must be made again (the other scenes stay as they are).
  // A shot from the user's own list also depends on its camera words and pictures, and on its length (not on where it sits in the film).
  function inputsHash(s) {
    if (s.own) return hashText([Math.round((s.end - s.start) * 10), s.note || '', s.own.camera, s.own.first ? s.own.first.url : '', s.own.last ? s.own.last.url : ''].join('|'));
    return hashText([s.start, s.end, s.note || '', s.swap && s.swap.url ? s.swap.url : ''].join('|'));
  }

  function isNum(n) { return typeof n === 'number' && isFinite(n); }
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function isObj(o) { return !!o && typeof o === 'object' && !Array.isArray(o); }

  // A media address: https link or data: URI, each with its own size cap. Anything else is dropped (null).
  function cleanUrl(u) {
    if (typeof u !== 'string') return null;
    if (u.slice(0, 8).toLowerCase() === 'https://') return u.length <= MAX_URL ? u : null;
    if (/^data:(image|video)\/[a-z0-9.+-]+(;[a-z0-9=.+-]+)*,/i.test(u.slice(0, 120))) return u.length <= MAX_DATA_URI ? u : null;
    return null;
  }
  function cleanNote(s) { return typeof s === 'string' ? s.slice(0, MAX_NOTE) : ''; }
  function cleanMedia(m) {
    if (!isObj(m)) return null;
    var url = cleanUrl(m.url);
    return url ? { url: url, note: cleanNote(m.note) } : null;
  }
  function cleanGrade(g, own) {
    if (!isObj(g) || typeof g.pass !== 'boolean') return null;
    var names = own ? OWN_CHECKLIST : CHECKLIST;
    function known(a) { return (Array.isArray(a) ? a : []).filter(function (f, i, all) { return names.indexOf(f) >= 0 && all.indexOf(f) === i; }); }
    var failed = known(g.failed);
    if (!g.pass && failed.length === 0) return null;
    if (g.pass) failed = [];
    if (!own) return { pass: g.pass, failed: failed };
    var unchecked = known(g.unchecked).filter(function (f) { return failed.indexOf(f) < 0; });
    if (unchecked.length === names.length) return null; // nothing was checked: that is never a pass
    return { pass: g.pass, failed: failed, unchecked: unchecked };
  }
  /* The extra facts of a shot from the user's own list. Pictures are saved files (https); by says whose picture it is. */
  function cleanPicture(p) {
    if (!isObj(p) || typeof p.url !== 'string' || !/^https:\/\/[^\s<>"']+$/.test(p.url) || p.url.length > MAX_URL) return null;
    return { url: p.url, by: p.by === 'drawn' ? 'drawn' : 'you' };
  }
  function cleanOwn(o) {
    if (!isObj(o)) return null;
    function text(v, n) { return typeof v === 'string' ? v.slice(0, n) : ''; }
    function count(v) { return isNum(v) && v >= 1 && v <= MAX_SCENES ? Math.floor(v) : 1; }
    var parts = count(o.parts);
    return { shot: text(o.shot, 60), part: Math.min(parts, count(o.part)), parts: parts, camera: text(o.camera, 150), sound: text(o.sound, 300),
      first: cleanPicture(o.first), last: cleanPicture(o.last), from: cleanHash(o.from) };
  }
  function cleanPlatform(p) { return PLATFORMS.indexOf(p) >= 0 ? p : 'other'; }
  function cleanLink(l) { return typeof l === 'string' && l.length > 0 && l.length <= MAX_LINK ? l : null; }
  function cleanDuration(d) { return isNum(d) && d > 0 && d <= MAX_DURATION ? d : null; }

  // Returns a clean scene or null. Used by createTask, updateScene and parse, so all three agree.
  function cleanScene(s, duration, isOwn) {
    if (!isObj(s)) return null;
    var okNum = isNum(s.id) && Math.floor(s.id) === s.id && s.id >= 1 && s.id <= 9999;
    var okStr = typeof s.id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(s.id);
    if (!okNum && !okStr) return null;
    if (!isNum(s.start) || !isNum(s.end) || s.start < 0 || s.end <= s.start || s.end > duration + 0.0001) return null;
    var status = STATUSES.indexOf(s.status) >= 0 ? s.status : 'pending';
    var redos = isNum(s.redosUsed) ? Math.min(MAX_REDOS, Math.max(0, Math.floor(s.redosUsed))) : 0;
    var clip = cleanMedia(s.clip);
    var own = isOwn ? cleanOwn(s.own) : null;
    if (isOwn && !own) return null;
    var grade = cleanGrade(s.lastGrade, isOwn);
    // A verdict only counts for the exact clip it was given for (checkedHash). Any other clip: back to pending.
    var checked = cleanHash(s.checkedHash);
    var verdictStands = !!clip && !!checked && checked === hashText(clip.url);
    if (!verdictStands && status !== 'pending') { status = 'pending'; grade = null; }
    if ((status === 'pass' || status === 'fail') && !grade) status = 'pending';
    if (status === 'pass' && !grade.pass) status = 'fail';
    if (status === 'fail' && grade.pass) status = 'pending';
    var approved = s.approved === true && !!clip && status !== 'fail' && status !== 'pending';
    var fromHash = clip ? cleanHash(s.madeFrom) : null;
    var out = {
      id: s.id, start: s.start, end: s.end, note: cleanNote(s.note),
      redosUsed: redos, status: status, lastGrade: grade, keptAnyway: status === 'kept',
      clip: clip, swap: cleanMedia(s.swap), approved: approved,
      checkedHash: status === 'pending' ? null : checked, madeFrom: fromHash
    };
    if (own) out.own = own;
    return out;
  }

  function build(link, platform, duration, scenes, source) {
    if (!Array.isArray(scenes) || scenes.length < 1 || scenes.length > MAX_SCENES) return null;
    var seen = {}, out = [];
    for (var i = 0; i < scenes.length; i++) {
      var c = cleanScene(scenes[i], duration, source === 'shotlist');
      if (!c || seen[c.id]) return null;
      seen[c.id] = true;
      out.push(c);
    }
    var task = { v: VERSION, link: link, platform: platform, durationSec: duration, scenes: out };
    if (source) task.source = source;
    return task;
  }
  // A remake that starts from the user's own shot list: no link and no original video. Returns a clean task, or null.
  function fromShotList(scenes) {
    if (!Array.isArray(scenes) || !scenes.length) return null;
    var end = scenes[scenes.length - 1], dur = cleanDuration(isObj(end) ? end.end : 0);
    return dur === null ? null : build('', 'other', dur, scenes, 'shotlist');
  }

  function createTask(opts) {
    if (!isObj(opts)) throw new Error('createTask needs {link, platform, durationSec, scenes}');
    var link = cleanLink(opts.link), dur = cleanDuration(opts.durationSec);
    if (!link) throw new Error('createTask: link must be a non-empty string of at most ' + MAX_LINK + ' characters');
    if (dur === null) throw new Error('createTask: durationSec must be a number above 0 and at most ' + MAX_DURATION);
    var raw = Array.isArray(opts.scenes) ? opts.scenes : [];
    var scenes = raw.map(function (s) {
      return isObj(s) ? { id: s.id, start: s.start, end: s.end, note: s.note } : s;
    });
    var task = build(link, cleanPlatform(opts.platform), dur, scenes);
    if (!task) throw new Error('createTask: scenes must be 1 to ' + MAX_SCENES + ' items with unique ids (whole numbers or short words) and 0 <= start < end <= durationSec');
    return task;
  }

  function findIndex(task, sceneId) {
    if (!task || !Array.isArray(task.scenes)) throw new Error('Not a task');
    for (var i = 0; i < task.scenes.length; i++) if (task.scenes[i].id === sceneId) return i;
    throw new Error('No scene ' + sceneId + ' in this task');
  }

  // Returns a new task with scene `sceneId` replaced by `fn(oldScene)`; the old task is untouched.
  function change(task, sceneId, fn) {
    var i = findIndex(task, sceneId);
    var next = fn(task.scenes[i]);
    var cleaned = cleanScene(next, task.durationSec, task.source === 'shotlist');
    if (!cleaned) throw new Error('That change is not valid for scene ' + sceneId);
    var scenes = task.scenes.slice();
    scenes[i] = cleaned;
    return merge(task, { scenes: scenes });
  }
  function merge(scene, changes) {
    var n = {};
    Object.keys(scene).forEach(function (k) { n[k] = scene[k]; });
    Object.keys(changes).forEach(function (k) { n[k] = changes[k]; });
    return n;
  }

  // Only timing and the note can be edited by hand; clip, verdict and approval have their own functions.
  // Changing the timing makes the old clip and verdict stale, so they are cleared.
  function updateScene(task, sceneId, patch) {
    if (!isObj(patch)) throw new Error('updateScene needs a patch object');
    return change(task, sceneId, function (s) {
      var ch = {};
      if (has(patch, 'note')) ch.note = patch.note;
      var timing = false;
      if (has(patch, 'start') && patch.start !== s.start) { ch.start = patch.start; timing = true; }
      if (has(patch, 'end') && patch.end !== s.end) { ch.end = patch.end; timing = true; }
      if (timing) { ch.clip = null; ch.swap = null; ch.status = 'pending'; ch.lastGrade = null; ch.approved = false; ch.keptAnyway = false; ch.checkedHash = null; ch.madeFrom = null; }
      return merge(s, ch);
    });
  }

  // A new clip replaces the old one and un-approves the scene: the verdict is reset so it is checked again.
  // startedOn (own shot list only): the address of the clip whose last picture this one starts from.
  function recordClip(task, sceneId, clip, startedOn) {
    if (!cleanMedia(clip)) throw new Error('recordClip needs {url} with an https link or a small data: image/video');
    return change(task, sceneId, function (s) {
      return merge(s, { clip: clip, own: s.own ? merge(s.own, { from: startedOn ? hashText(startedOn) : null }) : undefined, status: 'pending', lastGrade: null, keptAnyway: false, approved: false, checkedHash: null, madeFrom: inputsHash(s) });
    });
  }

  // Own shot list: a picture drawn for a shot that had none.
  function recordPicture(task, sceneId, picture) {
    if (!cleanPicture(picture)) throw new Error('recordPicture needs {url} with an https link');
    return change(task, sceneId, function (s) {
      if (!s.own || s.own.first) throw new Error('Scene ' + sceneId + ' does not need a drawn picture');
      return merge(s, { own: merge(s.own, { first: { url: picture.url, by: 'drawn' } }) });
    });
  }

  function recordSwap(task, sceneId, swap) {
    if (!cleanMedia(swap)) throw new Error('recordSwap needs {url} with an https link or a small data: image/video');
    return change(task, sceneId, function (s) { return merge(s, { swap: swap }); });
  }

  // verdict: {pass, failed:[checklist names]} from core.gradeScene, or {kept:true} for "keep anyway".
  function recordVerdict(task, sceneId, verdict) {
    if (!isObj(verdict)) throw new Error('recordVerdict needs a verdict');
    return change(task, sceneId, function (s) {
      if (!s.clip) throw new Error('Scene ' + sceneId + ' has no clip to check yet');
      if (verdict.kept === true) {
        if (s.status !== 'fail' || s.redosUsed < MAX_REDOS) throw new Error('Keep anyway is only allowed after a failed check with all ' + MAX_REDOS + ' redos used');
        return merge(s, { status: 'kept', keptAnyway: true, approved: false, checkedHash: hashText(s.clip.url) });
      }
      var g = cleanGrade(verdict, task.source === 'shotlist');
      if (!g) throw new Error('recordVerdict needs {pass:true} or {pass:false, failed:[checklist names]}');
      return merge(s, { status: g.pass ? 'pass' : 'fail', lastGrade: g, keptAnyway: false, approved: false, checkedHash: hashText(s.clip.url) });
    });
  }

  // Never approves a scene without a clip, nor one whose latest check failed or is still pending.
  function approveScene(task, sceneId) {
    return change(task, sceneId, function (s) {
      if (!s.clip) throw new Error('Scene ' + sceneId + ' has no clip, so it cannot be approved');
      if (isStale(s)) throw new Error('Scene ' + sceneId + ' changed after its clip was made, so make that scene again first');
      if (s.status !== 'pass' && s.status !== 'kept') throw new Error('Scene ' + sceneId + ' has no passing check, so it cannot be approved');
      return merge(s, { approved: true });
    });
  }

  // Own shot list: this part starts from the last picture of the clip before it; is that still the clip it was made from?
  function joinIsStale(s, before) { return !!s && !!s.clip && !!s.own && !!s.own.from && (!before || !before.clip || s.own.from !== hashText(before.clip.url)); }
  function isStale(s) { return !!s && !!s.clip && s.madeFrom !== inputsHash(s); }

  // The scenes together must be within 10% of the reference length, or the remake would run noticeably long or short.
  function lengthCheck(task) {
    var scenes = task && Array.isArray(task.scenes) ? task.scenes : [];
    var dur = task && isNum(task.durationSec) ? task.durationSec : 0;
    var total = 0;
    scenes.forEach(function (s) { total += (s.end - s.start); });
    var off = dur > 0 ? Math.abs(total - dur) / dur : 1;
    return { ok: dur > 0 && off <= LENGTH_TOLERANCE + 1e-9, totalSec: Math.round(total * 10) / 10, referenceSec: dur, off: Math.round(off * 1000) / 1000, tolerance: LENGTH_TOLERANCE };
  }

  // One plain sentence about the length check, for the screen.
  function describeLength(lc, sceneCount) {
    var n = sceneCount > 0 ? 'the ' + sceneCount + ' planned scenes' : 'the planned scenes';
    if (!lc || !isNum(lc.totalSec) || !isNum(lc.referenceSec) || lc.referenceSec <= 0) return '';
    return lc.ok
      ? 'Length check: ' + n + ' add up to ' + lc.totalSec + ' s of the ' + lc.referenceSec + ' s original (inside the 10% limit).'
      : 'Length warning: ' + n + ' add up to ' + lc.totalSec + ' s but the original is ' + lc.referenceSec + ' s, more than 10% apart, so the remake could not be finished as planned.';
  }

  function summary(task) {
    var scenes = task && Array.isArray(task.scenes) ? task.scenes : [];
    var done = 0, approved = 0, needsLook = 0, ids = [], staleIds = [];
    scenes.forEach(function (s) {
      if (s.clip) done++;
      if (s.approved) approved++;
      if (s.clip && !s.approved) { needsLook++; ids.push(s.id); }
      if (isStale(s)) staleIds.push(s.id);
    });
    return { total: scenes.length, done: done, approved: approved, needsLook: needsLook, needsLookIds: ids, staleIds: staleIds, length: lengthCheck(task) };
  }

  function canFinish(task) {
    return !!task && Array.isArray(task.scenes) && task.scenes.length > 0 && lengthCheck(task).ok &&
      task.scenes.every(function (s) { return !!s && s.approved === true && !!s.clip && !isStale(s); });
  }

  function serialize(task) {
    if (!task || !Array.isArray(task.scenes)) throw new Error('serialize needs a task');
    return JSON.stringify(task);
  }

  // Strict and defensive: returns a clean task, or null for anything wrong. Never throws.
  function parse(str) {
    try {
      if (typeof str !== 'string' || str.length === 0 || str.length > MAX_JSON) return null;
      var o = JSON.parse(str);
      if (!isObj(o) || o.v !== VERSION) return null;
      if (o.source === 'shotlist') return fromShotList(o.scenes);
      var link = cleanLink(o.link), dur = cleanDuration(o.durationSec);
      if (!link || dur === null) return null;
      return build(link, cleanPlatform(o.platform), dur, o.scenes);
    } catch (e) {
      return null;
    }
  }

  return {
    VERSION: VERSION, MAX_SCENES: MAX_SCENES, MAX_DATA_URI: MAX_DATA_URI, MAX_JSON: MAX_JSON,
    createTask: createTask, fromShotList: fromShotList, recordPicture: recordPicture, joinIsStale: joinIsStale, updateScene: updateScene, recordClip: recordClip, recordSwap: recordSwap,
    recordVerdict: recordVerdict, approveScene: approveScene, summary: summary, canFinish: canFinish,
    hashText: hashText, lengthCheck: lengthCheck, describeLength: describeLength, isStale: isStale, LENGTH_TOLERANCE: LENGTH_TOLERANCE,
    serialize: serialize, parse: parse
  };
});
