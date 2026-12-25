/* Syok Remake: the "Final test" adapter. ONE small paid test run from inside Remake: the owner's own short source clip plus one
   character picture -> (a) optionally one 5 s Wan clip (Alibaba), then (b) one character swap on MiniMax H3 "Model A" (the owner's
   own Modal app). Nothing here runs by itself: runFinalTest rejects, with zero calls, unless opts.confirmed === true.
   It never retries a paid call and stops at the first failure. The swap upload is sent exactly like the working Syok Swap page
   (app/swaph3.js): the form goes through `new Response(formData)` to get one Blob plus its multipart content-type (with the
   boundary), and that content-type is passed as the request header, because the router needs a content-length and a multipart type.
   No prices are invented: only the numbers in PRICES below, which were checked. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(function (n) { return require(n); });
  else root.SyokRemakeFinalTest = factory(null);
})(typeof self !== 'undefined' ? self : this, function (req) {
  'use strict';
  var SWAP_LENGTH = '4';          // the owner's clip is 4.0 s; the router's swap route accepts at most 6 s
  var STOP_LIMIT_USD = 0.70;
  var PRICES = {
    wanPerSecond: { '480P': 0.015, '720P': 0.036, '1080P': 0.07 },   // Wan kf2v-flash, Singapore international price, per second
    swapEstimate: 0.40,           // last real test (6 s, 480p, silent clip), estimated from run time, bill not read
    swapUpperBound: 0.70
  };
  var WAN_PROMPT = 'Smooth, natural motion between the two pictures. Keep the same scene and people.';

  function money(n) { return '$' + n.toFixed(2); }
  function mod(name, global) {
    if (global && typeof window !== 'undefined' && window[global]) return window[global];
    if (req) { try { return req('./' + name + '.js'); } catch (e) { /* not found */ } }
    return null;
  }

  /* ---------- (1) the multipart form: exact field names and order the router expects ---------- */
  function buildSwapForm(file, photoFile, opts) {
    opts = opts || {};
    var fd = new FormData();
    fd.append('video', file, (file && file.name) || 'clip.mp4');
    fd.append('photo', photoFile, (photoFile && photoFile.name) || 'photo.jpg');
    fd.append('consent', 'yes');
    fd.append('territory', 'yes');
    fd.append('margin', opts.margin || 'normal');
    fd.append('resolution', opts.resolution || '480p');
    fd.append('start', String(opts.start || 0));
    fd.append('length', String(opts.length || SWAP_LENGTH));
    return fd;
  }

  function isTerritoryErr(e) { return !!e && (e.status === 451 || e.code === 'territory' || /territory/i.test(String(e.message || ''))); }

  /* ---------- (2) an api(path, opts) for runSwaps ---------- */
  function makeSwapApi(deps) {
    deps = deps || {};
    return function api(path, opts) {
      opts = opts || {};
      if (opts.form) {
        if (typeof deps.apiRaw !== 'function') return Promise.reject(new Error('The app connection is not ready. Nothing was started.'));
        var fd = opts.form;
        return new Response(fd).blob().then(function (blob) {
          var type = new Response(fd).headers.get('content-type') || '';
          return deps.apiRaw(path, { method: opts.method || 'POST', body: blob, headers: { 'Content-Type': type } });
        }).then(function (res) {
          return Promise.resolve(res.json ? res.json().catch(function () { return {}; }) : {}).then(function (j) {
            if (res.status === 451 || (j && j.error === 'territory')) return { error: 'territory' };
            if (res.ok === false) return { error: (j && (j.message || j.error)) || ('The upload was refused (' + res.status + ').') };
            return j;
          });
        });
      }
      if (typeof deps.api !== 'function') return Promise.reject(new Error('The app connection is not ready. Nothing was started.'));
      return Promise.resolve(deps.api(path, opts)).catch(function (e) {
        if (isTerritoryErr(e)) return { error: 'territory' };
        throw e;
      });
    };
  }

  /* ---------- (3) the cost in plain English ---------- */
  function describeCost(o) {
    o = o || {};
    var res = String(o.wanResolution || '720P').toUpperCase();
    var secs = o.wanSeconds || 5;
    var include = !!o.includeWan;
    var per = PRICES.wanPerSecond[res];
    var lines = [];
    var wanCost = 0;
    if (per !== undefined) {
      var each = per * secs;
      if (include) wanCost = each;
      lines.push('Wan clip (Alibaba, kf2v-flash, Singapore international price): 480P $0.015/s, 720P $0.036/s, 1080P $0.07/s. A ' + secs + ' s ' + res + ' clip = ' + money(each) + (include ? '.' : ' (not included, you left it off).'));
    }
    lines.push('Character swap (MiniMax H3 on your own Modal): the last real test (6 s, 480p, silent clip) cost about $0.40. That is estimated from the run time; the bill was not read, 720p and audio are untested, and the earlier upper bound was about $0.70.');
    var total = wanCost + PRICES.swapEstimate;
    lines.push('Total: about ' + money(total) + ' (an estimate). You will be stopped at ' + money(STOP_LIMIT_USD) + '.');
    return { lines: lines, wanUsd: wanCost, swapUsd: PRICES.swapEstimate, totalUsd: total, stopLimitUsd: STOP_LIMIT_USD, text: lines.join(' ') };
  }

  /* ---------- browser helpers (not used by the tests' stubs) ---------- */
  function readDataUrl(file) {
    return new Promise(function (ok, bad) {
      var fr = new FileReader();
      fr.onload = function () { ok(String(fr.result)); };
      fr.onerror = function () { bad(new Error('That file could not be read.')); };
      fr.readAsDataURL(file);
    });
  }
  // Two JPEG pictures from the owner's clip (first and last moment): the two key pictures Wan kf2v-flash needs.
  function grabFrames(file) {
    return new Promise(function (ok, bad) {
      var url = URL.createObjectURL(file), v = document.createElement('video');
      v.muted = true; v.preload = 'auto'; v.playsInline = true;
      function done(fn, x) { URL.revokeObjectURL(url); fn(x); }
      function grab() {
        var c = document.createElement('canvas');
        c.width = v.videoWidth; c.height = v.videoHeight;
        c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
        return c.toDataURL('image/jpeg', 0.85);
      }
      function seek(t) { return new Promise(function (r) { v.onseeked = function () { r(); }; v.currentTime = t; }); }
      v.onerror = function () { done(bad, new Error('That video could not be read.')); };
      v.onloadeddata = function () {
        var d = isFinite(v.duration) ? v.duration : 1;
        seek(0).then(function () { var a = grab(); return seek(Math.max(0, d - 0.1)).then(function () { return [a, grab()]; }); })
          .then(function (p) { done(ok, p); }, function (e) { done(bad, e); });
      };
      v.src = url;
    });
  }

  /* Free check, run BEFORE anything paid: is the owner's MiniMax H3 app connected and answering? It runs nothing on a GPU.
     Anything but a clear "ok" counts as not ready, so a paid Wan clip is never made when the swap cannot follow it. */
  function checkSwapReady(api) {
    return Promise.resolve().then(function () { return api('/v1/effects/modal/h3/health'); }).then(function (j) {
      if (j && j.ok === true && j.weights !== 'ready') return { ok: false, message: j.weights === 'downloading' ? 'Your swap app is still downloading its model files. Wait until Syok Swap says the model is ready.' : 'The one-time setup is not finished: the model files are not on your Modal account yet. Open Syok Swap and start the download.' };
      return j && j.ok === true ? { ok: true } : { ok: false, message: String((j && (j.message || j.error)) || 'Your MiniMax H3 app did not answer the free check.').slice(0, 200) };
    }, function (e) { return { ok: false, message: String((e && e.message) || e).slice(0, 200) }; });
  }

  /* ---------- (4) the state machine ---------- */
  function runFinalTest(deps, files, opts) {
    opts = opts || {};
    if (opts.confirmed !== true) return Promise.reject(new Error('The final test spends your own Alibaba and Modal credits and needs your confirmation first. Nothing was started.'));
    deps = deps || {};
    files = files || {};
    var clip = files.clip || files.video, photo = files.photo;
    if (!clip || !photo) return Promise.reject(new Error('Choose your source clip and a character picture first. Nothing was started.'));
    var pipe = deps.pipeline || mod('pipeline', 'SyokRemakePipeline');
    var swapMod = deps.swap || mod('swap', 'SyokRemakeSwap');
    if (!swapMod || (opts.includeWan && !pipe)) return Promise.reject(new Error('Remake is missing a part it needs. Nothing was started.'));
    var stage = typeof opts.onStage === 'function' ? opts.onStage : function () {};
    var wait = opts.sleep;
    var out = { ok: false, wan: null, swap: null, savedUrl: '' };
    function stop(name, msg) { out.failedStage = name; out.error = msg; stage({ stage: name, state: 'failed', text: msg }); return out; }

    function wanStep() {
      if (!opts.includeWan) return Promise.resolve(true);
      stage({ stage: 'wan', state: 'start', text: 'Making one 5 s Wan clip on your Alibaba account…' });
      var frames = deps.grabFrames || grabFrames;
      return Promise.resolve(frames(clip)).then(function (pair) {
        var jobs = pipe.planClips([{ id: 'final', start: 0, end: 5 }], [{ src: pair[0] }, { src: pair[1] }], { resolution: opts.wanResolution || '720P', prompt: WAN_PROMPT });
        if (!jobs.length) { stop('wan', 'The clip could not be planned. Nothing was charged.'); return false; }
        return pipe.runClips(jobs, deps.api, { confirmed: true, sleep: wait, pollMs: opts.pollMs, maxPolls: opts.maxPolls }).then(function (r) {
          var w = r && r[0];
          out.wan = w || null;
          if (!w || !w.ok) { stop('wan', (w && w.error) || 'The Wan clip failed.'); return false; }
          stage({ stage: 'wan', state: 'done', text: 'The Wan clip is ready.', videoUrl: w.videoUrl });
          return true;
        });
      });
    }
    function swapStep() {
      stage({ stage: 'swap', state: 'start', text: 'Sending your clip and picture to your MiniMax H3 app, then swapping the character… The first run can take 20 minutes or more. Keep this page open.' });
      var jobs = swapMod.planSwaps([{ sceneId: 'final', videoUrl: 'file' }], 'file', { length: Number(SWAP_LENGTH), resolution: '480p' });
      jobs[0].form = buildSwapForm(clip, photo, { length: SWAP_LENGTH, resolution: '480p' });
      var api = makeSwapApi(deps);
      return swapMod.runSwaps(jobs, api, { confirmed: true, sleep: wait, pollMs: opts.pollMs, maxPolls: opts.maxPolls }).then(function (r) {
        var s = r && r[0];
        out.swap = s || null;
        if (!s || !s.ok) { stop('swap', (s && s.error) || 'The swap failed.'); return out; }
        var f = (s.saved && s.saved.file) || s.saved || {};
        out.savedUrl = f.url || '';
        if (!out.savedUrl) return stop('save', 'The swap finished but no saved link came back. Check your Syok Swap saved clips. Nothing more was started.');
        out.ok = true;
        stage({ stage: 'saved', state: 'done', text: 'Done. The swapped clip is saved.', videoUrl: out.savedUrl });
        return out;
      });
    }
    return checkSwapReady(deps.api).then(function (c) {
      if (!c.ok) return stop('connect', c.message + ' Nothing was charged.');
      return wanStep().then(function (go) { return go ? swapStep() : out; }, function (e) {
        return stop('wan', String((e && e.message) || e).slice(0, 200));
      });
    });
  }

  return {
    buildSwapForm: buildSwapForm, makeSwapApi: makeSwapApi, describeCost: describeCost, runFinalTest: runFinalTest, checkSwapReady: checkSwapReady,
    grabFrames: grabFrames, readDataUrl: readDataUrl, SWAP_LENGTH: SWAP_LENGTH, STOP_LIMIT_USD: STOP_LIMIT_USD, PRICES: PRICES
  };
});
