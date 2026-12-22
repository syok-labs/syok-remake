/* Syok Remake: the AI vision check after a clip is made.
   The user's own vision model (router route POST /v1/chat with `image`/`images` data URLs and bare:true, the same call
   the router's vision.ts serves) grades 4 items pass/fail. Reading pictures spends the user's own vision-model credits,
   so runCheck refuses unless the caller passes confirmed === true. Approve is a separate user action (core.js canApprove);
   this file never approves anything. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SyokRemakeVisionCheck = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var MAX_AUTO_REDOS = 2; // same as SyokRemakeCore.MAX_REDOS
  var DATA_URL = /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+\/=]+$/; // what the router accepts
  var ITEMS = Object.freeze([
    { key: 'reference', label: 'Character matches the reference' },
    { key: 'scene', label: 'Scene and pose match the original frame' },
    { key: 'glitches', label: 'No visible glitches or extra limbs' },
    { key: 'copied', label: 'Nothing from the source video copied verbatim' }
  ]);

  var SYSTEM = 'You check one AI-made video clip frame. Picture 1 is the ORIGINAL frame from the source video. ' +
    'Picture 2 is a frame from the NEW clip. Picture 3 is the character REFERENCE. Answer with JSON only, no other text: ' +
    '{"reference":"pass|fail","scene":"pass|fail","glitches":"pass|fail","copied":"pass|fail"}. ' +
    'reference: the character in picture 2 matches picture 3. scene: picture 2 has the same scene and pose as picture 1. ' +
    'glitches: picture 2 has NO visible glitches, melted shapes or extra limbs (pass means none). ' +
    'copied: NOTHING in picture 2 is copied verbatim from picture 1 (pass means it is a fresh shot, not a copy). ' +
    'Use "fail" whenever you are not sure.';

  function isPic(s) { return typeof s === 'string' && DATA_URL.test(s); }

  // Same body the page sends to /v1/chat: `image` is the first picture, `images` carries all three (router reads them all).
  function buildCheckRequest(frameSrc, clipFrameSrc, referenceSrc) {
    var pics = [frameSrc, clipFrameSrc, referenceSrc];
    if (!pics.every(isPic)) throw new Error('The check needs three pictures as image data URLs (png, jpeg, webp or gif).');
    return {
      path: '/v1/chat',
      body: {
        bare: true,
        temperature: 0,
        messages: [
          { role: 'system', content: SYSTEM },
          { role: 'user', content: 'Grade the new clip frame (picture 2) against the original frame (picture 1) and the reference (picture 3). Reply with the JSON only.' }
        ],
        image: pics[0],
        images: pics
      }
    };
  }

  function allUnclear() {
    var items = {};
    ITEMS.forEach(function (it) { items[it.key] = 'unclear'; });
    return { pass: false, items: items, failed: ITEMS.map(function (it) { return it.label; }), malformed: true };
  }

  // Strict: the whole reply must be one JSON object (a single ```json fence around it is the only wrapper allowed).
  // Anything before/after it, or any value other than "pass"/"fail", is not trusted.
  function parseVerdict(text) {
    try {
      if (typeof text !== 'string') return allUnclear();
      var t = text.trim();
      var f = /^```(?:json)?\s*\n([\s\S]*?)\n?```$/i.exec(t);
      if (f) t = f[1].trim();
      if (t.charAt(0) !== '{' || t.charAt(t.length - 1) !== '}') return allUnclear();
      var o = JSON.parse(t);
      if (!o || typeof o !== 'object' || Array.isArray(o)) return allUnclear();
      var items = {}, failed = [], bad = false;
      ITEMS.forEach(function (it) {
        var v = Object.prototype.hasOwnProperty.call(o, it.key) ? o[it.key] : undefined;
        if (v === 'pass' || v === 'fail') items[it.key] = v; else { items[it.key] = 'unclear'; bad = true; }
        if (items[it.key] !== 'pass') failed.push(it.label);
      });
      // A "pass" field the model writes itself is ignored: pass is computed from the four items only.
      return { pass: failed.length === 0, items: items, failed: failed, malformed: bad };
    } catch (e) {
      return allUnclear();
    }
  }

  // state: a core.js scene state ({redosUsed, status}). Never accepts on anything it cannot read.
  function decideNext(state, verdict) {
    if (state && state.status === 'kept') return 'accept';
    var ok = verdict && verdict.pass === true && verdict.items && ITEMS.every(function (it) { return verdict.items[it.key] === 'pass'; });
    if (ok) return 'accept';
    var used = state && typeof state.redosUsed === 'number' && isFinite(state.redosUsed) && state.redosUsed >= 0 ? state.redosUsed : MAX_AUTO_REDOS;
    return used < MAX_AUTO_REDOS ? 'redo' : 'sidebyside';
  }

  // opts.confirmed === true is required: this spends the user's own vision-model credits.
  function runCheck(api, frameSrc, clipFrameSrc, referenceSrc, opts) {
    if (!opts || opts.confirmed !== true) return Promise.reject(new Error('The check uses your vision-model credits and needs your confirmation first. Nothing was sent.'));
    if (typeof api !== 'function') return Promise.reject(new Error('runCheck needs an api function. Nothing was sent.'));
    var req;
    try { req = buildCheckRequest(frameSrc, clipFrameSrc, referenceSrc); } catch (e) { return Promise.reject(e); }
    return Promise.resolve().then(function () {
      return api(req.path, { method: 'POST', body: JSON.stringify(req.body) });
    }).then(function (r) {
      var v = parseVerdict(r && r.text);
      if (!r || typeof r.text !== 'string') v.error = (r && (r.message || r.error)) ? String(r.message || r.error).slice(0, 200) : 'No answer from the vision model.';
      return v;
    }, function (e) {
      var v = allUnclear();
      v.error = String(e && e.message || e).slice(0, 200);
      return v;
    });
  }

  return { MAX_AUTO_REDOS: MAX_AUTO_REDOS, ITEMS: ITEMS, buildCheckRequest: buildCheckRequest, parseVerdict: parseVerdict, decideNext: decideNext, runCheck: runCheck };
});
