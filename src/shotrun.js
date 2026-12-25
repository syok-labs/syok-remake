/* Syok Remake: makes the pictures and clips of the user's own shot list, one shot after the other, on the user's own Alibaba key
   (router routes /v1/qwen/image and /v1/qwen/video). run() refuses, with zero calls, unless opts.confirmed === true.
   It never retries a paid call and stops at the first failure. A picture the user brought is used as it is and never drawn again. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./shotlist.js'), require('./tasks.js'), require('./orders.js'), require('./pipeline.js'));
  else root.SyokRemakeShotRun = factory(root.SyokRemakeShotList, root.SyokRemakeTasks, root.SyokRemakeOrders, root.SyokRemakePipeline);
})(typeof self !== 'undefined' ? self : this, function (list, tasks, orders, pipe) {
  'use strict';
  var SIZE = { '9:16': '928*1664', '1:1': '1328*1328', '16:9': '1664*928' }; // picture sizes the router accepts

  function why(e, fallback) { return String((e && e.message) || e || fallback).slice(0, 200); }
  // Alibaba's own result links last about a day and a browser cannot read them directly, so the router fetches them.
  function isTemporary(url) { try { return /(^|\.)aliyuncs\.com$/i.test(new URL(url).hostname); } catch (e) { return false; } }
  function getBytes(deps, url) {
    return Promise.resolve(isTemporary(url) ? deps.apiRaw('/v1/qwen/proxy?url=' + encodeURIComponent(url)) : deps.fetch(url)).then(function (r) {
      if (!r || !r.ok) throw new Error('A saved file could not be opened (' + (r ? r.status : 'no answer') + ').');
      return r.blob();
    });
  }

  /* ---------- browser helpers (the tests that have no browser pass their own) ---------- */
  function draw(src, w, h, max) {
    var k = Math.min(1, (max || 1280) / Math.max(w, h)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(src, 0, 0, c.width, c.height);
    return { src: c.toDataURL('image/jpeg', 0.88), w: c.width, h: c.height };
  }
  function toJpeg(blob) {
    return createImageBitmap(blob).then(function (b) { var p = draw(b, b.width, b.height); if (b.close) b.close(); return p; });
  }
  function framesAt(blob, times) { // pictures of a clip at these seconds (never past its end)
    return new Promise(function (ok, bad) {
      var url = URL.createObjectURL(blob), v = document.createElement('video'), out = [], ended = false;
      function end(fn, x) { if (ended) return; ended = true; clearTimeout(timer); URL.revokeObjectURL(url); fn(x); }
      var timer = setTimeout(function () { end(bad, new Error('That clip could not be read in time.')); }, 30000);
      v.muted = true; v.preload = 'auto'; v.playsInline = true;
      v.onerror = function () { end(bad, new Error('That clip could not be read.')); };
      function next() {
        if (out.length === times.length) { end(ok, out); return; }
        v.currentTime = Math.max(0.01, Math.min(times[out.length], (isFinite(v.duration) ? v.duration : 1) - 0.05));
      }
      v.onseeked = function () { try { out.push(draw(v, v.videoWidth, v.videoHeight).src); next(); } catch (e) { end(bad, e); } };
      v.onloadeddata = next;
      v.src = url;
    });
  }
  function toBlob(dataUrl) {
    var m = /^data:([a-z]+\/[a-z0-9.+-]+);base64,(.*)$/i.exec(dataUrl), s = atob(m[2]), a = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
    return new Blob([a], { type: m[1] });
  }
  var BROWSER = { toJpeg: toJpeg, framesAt: framesAt, toBlob: toBlob };

  function keepPicture(deps, orderId, sceneId, dataUrl) {
    var stamp = Math.floor(Math.random() * 1679616).toString(36);
    return orders.keepFile(deps.apiRaw, orders.PICTURES, orderId + '-' + sceneId + '-' + stamp + '.jpg', (deps.media || BROWSER).toBlob(dataUrl));
  }

  /* opts: { confirmed, chosen:{sceneId:true}, only:'pictures', onStep(text), onOrder(order)->Promise, stopped()->bool, sleep, pollMs }
     -> { ok, order, clips, pictures, error, stopped }. order always holds everything that was made, also after a failure. */
  function run(deps, order, opts) {
    opts = opts || {};
    if (opts.confirmed !== true) return Promise.reject(new Error('This uses your Alibaba credits and needs your confirmation first. Nothing was started.'));
    var media = deps.media || BROWSER, say = opts.onStep || function () {}, out = { ok: false, order: order, clips: 0, pictures: 0, error: '', stopped: false, warnings: [] };
    var plan = list.plan(order.scenes, opts.chosen || {}), last = { id: '', blob: null };
    var steps = opts.only === 'pictures' ? plan.steps.filter(function (s) { return s.start === 'draw'; }) : plan.steps;
    function name(s) { return 'Shot ' + s.own.shot + (s.own.parts > 1 ? ', part ' + s.own.part : ''); }
    function keep(next) { out.order = next; return Promise.resolve(opts.onOrder ? opts.onOrder(next) : null); }
    function picture(url) { return getBytes(deps, url).then(media.toJpeg).then(function (p) { return p.src; }); }

    function drawPicture(s) {
      say(name(s) + ': drawing the first picture\u2026');
      return Promise.resolve(deps.api('/v1/qwen/image', { method: 'POST', body: JSON.stringify({ prompt: 'One still film frame, the first moment of this shot: ' + list.prompt(s), size: SIZE[order.aspect] || SIZE['9:16'] }) })).then(function (r) {
        if (!r || !/^https:\/\//.test(r.url || '')) throw new Error((r && r.error) || 'No picture came back.');
        out.pictures++;
        var src = '';
        return picture(r.url).then(function (p) { src = p; return keepPicture(deps, order.id, s.id, p); }).catch(function (e) {
          out.warnings.push(name(s) + ': the drawn picture is not in your storage (' + why(e) + '). Its link works for about a day.');
          return r.url;
        }).then(function (url) { return keep(tasks.recordPicture(out.order, s.id, { url: url })); }).then(function () { return src; });
      });
    }
    function one(step) {
      var s = out.order.scenes[step.index], before = out.order.scenes[step.index - 1], startedOn = '';
      var first;
      if (step.start === 'draw') first = drawPicture(s).then(function (src) { return src || picture(out.order.scenes[step.index].own.first.url); });
      else if (step.start === 'follow') {
        startedOn = before.clip.url;
        first = Promise.resolve(last.id === before.id && last.blob ? last.blob : getBytes(deps, before.clip.url))
          .then(function (b) { return media.framesAt(b, [before.end - before.start]); }).then(function (f) { return f[0]; });
      } else first = picture(s.own.first.url);
      if (opts.only === 'pictures') return first;
      return first.then(function (a) { return Promise.resolve(s.own.last ? picture(s.own.last.url) : '').then(function (z) { return [a, z]; }); }).then(function (pair) {
        var job = pipe.planShotClip(s, pair[0], pair[1], list.prompt(s), { resolution: '720P' });
        if (!job) throw new Error('This shot has no first picture.');
        say(name(s) + ': making the clip\u2026 this can take a few minutes.');
        return pipe.runClips([job], deps.api, { confirmed: true, sleep: opts.sleep, pollMs: opts.pollMs, maxPolls: 120 });
      }).then(function (res) {
        var r = res && res[0];
        if (!r || !r.ok || !/^https:\/\//.test(r.videoUrl || '')) throw new Error((r && r.error) || 'The clip failed.');
        out.clips++;
        say(name(s) + ': saving the clip\u2026');
        return getBytes(deps, r.videoUrl).then(function (b) {
          var mp4 = b.type === 'video/mp4' ? b : new Blob([b], { type: 'video/mp4' });
          last = { id: s.id, blob: mp4 };
          return orders.keepFile(deps.apiRaw, orders.CLIPS, order.id + '-' + s.id + '-' + Math.floor(Math.random() * 1679616).toString(36) + '.mp4', mp4);
        }).catch(function (e) {
          out.warnings.push(name(s) + ': the clip is made but not in your storage (' + why(e) + '). Its link works for about a day: download it now.');
          return r.videoUrl;
        }).then(function (url) { return keep(tasks.recordClip(out.order, s.id, { url: url }, startedOn)); });
      });
    }
    return steps.reduce(function (p, step) {
      return p.then(function () {
        if (out.error || out.stopped) return;
        if (opts.stopped && opts.stopped()) { out.stopped = true; return; }
        return Promise.resolve().then(function () { return one(step); }).catch(function (e) { out.error = name(out.order.scenes[step.index]) + ': ' + why(e, 'something went wrong.'); });
      });
    }, Promise.resolve()).then(function () { out.ok = !out.error; return out; });
  }

  return { run: run, getBytes: getBytes, keepPicture: keepPicture, isTemporary: isTemporary, toJpeg: toJpeg, framesAt: framesAt, SIZE: SIZE };
});
