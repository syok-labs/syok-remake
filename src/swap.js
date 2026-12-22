/* Syok Remake: the character-swap step (MiniMax H3 "Model A" on the user's OWN Modal app, through the user's own router routes
   /v1/effects/modal/h3/...). Planning is free and runs anywhere. Generating spends the user's own Modal credits, so runSwaps
   refuses unless the caller passes confirmed === true. MiniMax H3 is not offered in the US, EU, UK or South Korea: the router
   checks the country and answers 451 {error:'territory'}; runSwaps shows that plainly and stops without trying further clips. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SyokRemakeSwap = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var BASE = '/v1/effects/modal/h3/';
  var MODEL = 'ref2va';            // "Model A" (the router's default; sent explicitly as ?model=ref2va)
  var MAX_SEC = 6;                 // the H3 app takes at most 6 s of a clip
  var TERRITORY_TEXT = 'MiniMax H3 is not available where you are (US, EU, UK, South Korea). Nothing was started.';

  // clips: [{sceneId, videoUrl}]. The swap form field order matches the router: video, photo, consent, territory, margin, resolution, start, length.
  function planSwaps(clips, characterImage, opts) {
    opts = opts || {};
    var out = [];
    if (!characterImage) return out;
    var len = Math.min(MAX_SEC, Math.max(1, Math.floor(opts.length || 5)));
    (clips || []).forEach(function (c) {
      if (!c || !c.videoUrl) return;
      out.push({
        sceneId: c.sceneId,
        path: BASE + 'swap?model=' + MODEL,
        form: {
          video: { url: c.videoUrl }, photo: { url: characterImage },
          consent: 'yes', territory: 'yes',
          margin: opts.margin || 'normal', resolution: opts.resolution || '480p',
          start: '0', length: String(len)
        }
      });
    });
    return out;
  }

  // Counts only: the real price is the user's own Modal bill and is never invented here.
  function describeSwapPlan(jobs) {
    var n = jobs.length;
    return { swaps: n, text: n ? n + ' character swap' + (n === 1 ? '' : 's') + ' on your own MiniMax H3 (Model A) app. Not available in the US, EU, UK or South Korea. Nothing runs until you confirm.' : 'No clips to swap yet.' };
  }

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function isTerritory(r) { return !!r && r.error === 'territory'; }

  function runSwaps(jobs, api, opts) {
    opts = opts || {};
    if (opts.confirmed !== true) return Promise.reject(new Error('Character swaps use your own Modal credits and need your confirmation first. Nothing was started.'));
    var wait = typeof opts.sleep === 'function' ? opts.sleep : sleep;
    var maxPolls = opts.maxPolls || 120;
    var results = [];
    var blocked = false;

    function fail(job, msg) { return { sceneId: job.sceneId, ok: false, error: msg }; }
    function poll(job, id, want) {
      var n = 0;
      function step() {
        return Promise.resolve(api(BASE + 'status/' + id, { method: 'GET' })).then(function (s) {
          if (isTerritory(s)) { blocked = true; return fail(job, TERRITORY_TEXT); }
          var part = s && s[want.key];
          if (part && part.state === want.state) return { ok: true, status: s };
          if ((part && (part.state === 'failed' || part.state === 'error')) || (s && s.error)) return fail(job, (part && part.error) || s.error || 'The swap failed.');
          if (++n >= maxPolls) return fail(job, 'The swap took too long.');
          return wait(opts.pollMs || 5000).then(step);
        });
      }
      return step();
    }
    function one(job) {
      return Promise.resolve(api(job.path, { method: 'POST', form: job.form })).then(function (r) {
        if (isTerritory(r)) { blocked = true; return fail(job, TERRITORY_TEXT); }
        if (!r || !r.job) return fail(job, (r && r.error) || 'The swap did not start.');
        var id = r.job;
        return poll(job, id, { key: 'check', state: 'ready' }).then(function (p) {
          if (!p.ok) return p;
          return Promise.resolve(api(BASE + 'generate/' + id, { method: 'POST' })).then(function (g) {
            if (isTerritory(g)) { blocked = true; return fail(job, TERRITORY_TEXT); }
            if (!g || g.error) return fail(job, (g && g.error) || 'The swap did not start.');
            return poll(job, id, { key: 'swap', state: 'done' });
          });
        }).then(function (p) {
          if (!p.ok) return p;
          return Promise.resolve(api(BASE + 'save/' + id, { method: 'POST', body: '{}' })).then(function (s) {
            if (!s || s.error) return fail(job, (s && s.error) || 'The finished clip could not be saved.');
            return { sceneId: job.sceneId, ok: true, job: id, saved: s };
          });
        });
      });
    }
    return jobs.reduce(function (p, job) {
      return p.then(function () {
        if (blocked) { results.push(fail(job, TERRITORY_TEXT)); return; }
        return one(job).then(function (r) { results.push(r); }, function (e) { results.push(fail(job, (e && e.message) || 'The swap failed.')); });
      });
    }, Promise.resolve()).then(function () { return results; });
  }

  return { planSwaps: planSwaps, describeSwapPlan: describeSwapPlan, runSwaps: runSwaps, BASE: BASE, MODEL: MODEL, MAX_SEC: MAX_SEC, TERRITORY_TEXT: TERRITORY_TEXT };
});
