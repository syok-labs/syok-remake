/* Syok Remake: the clip step (Alibaba Wan through the user's own router route /v1/qwen/video).
   Planning is free and runs anywhere. Starting clips spends the user's own Alibaba credits, so runClips refuses
   unless the caller passes confirmed === true (the page does that only at the final, approved test). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SyokRemakePipeline = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var CLIP_SEC = 5; // wan2.2-kf2v-flash (first + last picture) makes 5 s clips

  // frames: [{src}] in order; scene i uses frame i as its first picture and frame i+1 as its last picture when there is one.
  function planClips(scenes, frames, opts) {
    opts = opts || {};
    var out = [];
    (scenes || []).forEach(function (s, i) {
      var first = frames && frames[i] && frames[i].src;
      if (!first) return;
      var last = frames[i + 1] && frames[i + 1].src;
      var body = { imageUrl: first, duration: CLIP_SEC, resolution: opts.resolution || '720P', prompt: String(opts.prompt || '').slice(0, 700) };
      if (last) body.endImageUrl = last;
      out.push({ sceneId: s.id, start: s.start, end: s.end, body: body });
    });
    return out;
  }

  // One clip of the user's own shot list: its own start picture, its own end picture when it has one, its own words.
  // Never the next shot's picture: two shots of a list are two separate clips.
  function planShotClip(scene, first, last, prompt, opts) {
    return planClips([scene], [{ src: first }].concat(last ? [{ src: last }] : []), { prompt: prompt, resolution: opts && opts.resolution })[0] || null;
  }

  // No price is invented here: Alibaba bills the user's own key and the real price is shown by the page before the final test.
  function describePlan(jobs) {
    var n = jobs.length;
    return { clips: n, seconds: n * CLIP_SEC, text: n ? n + ' clip' + (n === 1 ? '' : 's') + ' of ' + CLIP_SEC + ' s (' + (n * CLIP_SEC) + ' s in all). Nothing runs until you confirm the final test.' : 'No clips to make yet.' };
  }

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function runClips(jobs, api, opts) {
    opts = opts || {};
    if (opts.confirmed !== true) return Promise.reject(new Error('Clips use your Alibaba credits and need your confirmation first. Nothing was started.'));
    var wait = typeof opts.sleep === 'function' ? opts.sleep : sleep;
    var maxPolls = opts.maxPolls || 60;
    var results = [];
    return jobs.reduce(function (p, job) {
      return p.then(function () {
        return Promise.resolve(api('/v1/qwen/video', { method: 'POST', body: JSON.stringify(job.body) })).then(function (r) {
          if (!r || !r.taskId) return { sceneId: job.sceneId, ok: false, error: (r && r.error) || 'The clip did not start.' };
          var n = 0;
          function poll() {
            return Promise.resolve(api('/v1/qwen/video/' + encodeURIComponent(r.taskId), { method: 'GET' })).then(function (s) {
              if (s && s.state === 'done' && s.videoUrl) return { sceneId: job.sceneId, ok: true, videoUrl: s.videoUrl };
              if (s && s.state === 'failed') return { sceneId: job.sceneId, ok: false, error: s.error || 'The clip failed.' };
              if (++n >= maxPolls) return { sceneId: job.sceneId, ok: false, error: 'The clip took too long.' };
              return wait(opts.pollMs || 5000).then(poll);
            });
          }
          return poll();
        }, function (e) { return { sceneId: job.sceneId, ok: false, error: String(e && e.message || e).slice(0, 200) }; })
          .then(function (res) { results.push(res); });
      });
    }, Promise.resolve()).then(function () { return results; });
  }

  return { CLIP_SEC: CLIP_SEC, planClips: planClips, planShotClip: planShotClip, describePlan: describePlan, runClips: runClips };
});
