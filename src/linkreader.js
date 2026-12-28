/* Syok Remake link reader plan: pure functions, no network.
 * Says what can be read from a post link with the keys the user has connected,
 * and says so plainly when it cannot. Routes follow what was tested on 21 Dec 2026:
 *   YouTube: page loads fully in the cloud browser; caption by oEmbed.
 *   TikTok: page and caption load, the video does not play in the cloud browser.
 *   Instagram: page loads behind a sign-in pop-up, the video sits behind it.
 *   X, Facebook, other: not tested, so nothing is promised.
 * UMD: CommonJS export in Node, window.SyokRemakeLinkReader in a browser. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./core.js'));
  } else {
    root.SyokRemakeLinkReader = factory(root.SyokRemakeCore);
  }
})(typeof self !== 'undefined' ? self : this, function (core) {
  'use strict';

  // How each platform gives each part. 'none' means no route is known to work.
  var ROUTES = {
    youtube: { caption: 'oembed', frames: 'browser', video: 'scraper' },
    tiktok: { caption: 'browser', frames: 'scraper', video: 'scraper' },
    instagram: { caption: 'browser', frames: 'scraper', video: 'scraper' },
    x: { caption: 'scraper', frames: 'scraper', video: 'scraper' },
    facebook: { caption: 'scraper', frames: 'scraper', video: 'scraper' },
    other: { caption: 'scraper', frames: 'scraper', video: 'scraper' }
  };

  var TESTED = { youtube: true, tiktok: true, instagram: true };

  var TRACKING = /^(utm_|fbclid$|gclid$|igshid$|igsh$|si$|feature$|is_from_webapp$|sender_device$|web_id$|_t$|_r$)/i;

  function canonicalUrl(link, platform) {
    var u = new URL(link.trim());
    u.hash = '';
    var keep = [];
    u.searchParams.forEach(function (v, k) {
      if (platform === 'youtube' && k === 'v') keep.push([k, v]);
      else if (!TRACKING.test(k) && platform !== 'youtube' && platform !== 'tiktok' && platform !== 'instagram') keep.push([k, v]);
    });
    u.search = '';
    keep.forEach(function (p) { u.searchParams.append(p[0], p[1]); });
    if (platform === 'youtube' && u.hostname.toLowerCase().replace(/^www\./, '') === 'youtu.be') {
      var id = u.pathname.replace(/^\//, '').split('/')[0];
      return id ? 'https://www.youtube.com/watch?v=' + encodeURIComponent(id) : u.toString();
    }
    return u.toString();
  }

  // keys: { scraper: true/false }  (the user's own scraper key, e.g. Apify)
  function readPlan(link, keys) {
    var parsed = core.parsePostLink(link);
    if (!parsed.ok) return { ok: false, platform: null, reason: parsed.reason };
    var hasScraper = !!(keys && keys.scraper === true);
    var route = ROUTES[parsed.platform] || ROUTES.other;
    var gets = {};
    var missing = [];
    ['caption', 'frames', 'video'].forEach(function (part) {
      var r = route[part];
      if (r === 'scraper') {
        if (hasScraper) { gets[part] = 'scraper'; } else { gets[part] = 'needs_key'; missing.push(part); }
      } else {
        gets[part] = r;
      }
    });
    // Only YouTube, TikTok and Instagram have a reader today. For any other site a key would not help, so never ask for one.
    if (!TESTED[parsed.platform]) {
      return { ok: false, platform: parsed.platform, canonicalUrl: canonicalUrl(link, parsed.platform), canRun: false, tested: false, reason: 'Links from this site cannot be read yet, and adding a key would not help. YouTube, TikTok and Instagram links work. For any other site, press + and choose a video file instead (free). Nothing was fetched and nothing was charged.' };
    }
    // A storyboard needs the picture: frames or the video file. Caption alone is not enough.
    var canRun = gets.frames !== 'needs_key' || gets.video !== 'needs_key';
    var note = '';
    if (!canRun) {
      note = 'This link needs your own Apify key to read the video. Connect it, then paste the link again. Nothing was fetched and nothing was charged.';
    }
    return {
      ok: true,
      platform: parsed.platform,
      canonicalUrl: canonicalUrl(link, parsed.platform),
      gets: gets,
      missing: missing,
      canRun: canRun,
      tested: !!TESTED[parsed.platform],
      note: note
    };
  }

  function msgOf(e) {
    var m = e && e.message ? String(e.message) : '';
    return m.length > 200 ? m.slice(0, 200) : m;
  }

  // Which of the user's keys are connected. api(path) must return parsed JSON (the app's api()).
  // Returns { scraper: true|false } or throws.
  function loadKeys(api) {
    return Promise.resolve(api('/v1/effects/keys')).then(function (r) {
      var list = Array.isArray(r) ? r : (r && r.services) || [];
      var apify = list.filter(function (s) { return s && (s.provider === 'apify' || s.id === 'apify'); })[0];
      return { scraper: !!(apify && apify.connected === true) };
    });
  }

  // Check a pasted link: make the plan with the keys the user really has. Never fetches the post itself.
  function checkLink(link, api) {
    var first = readPlan(link, {});
    if (!first.ok) return Promise.resolve(first);
    return loadKeys(api).then(function (keys) {
      var plan = readPlan(link, keys);
      plan.keys = keys;
      return plan;
    }, function (e) {
      return { ok: false, platform: first.platform, reason: 'Could not check your connected keys' + (msgOf(e) ? ' (' + msgOf(e) + ')' : '') + '. Nothing was fetched and nothing was charged.' };
    });
  }

  // Save the user's own Apify token. The router checks it with a free call before keeping it.
  // The token is never put in a returned message.
  function saveScraperKey(api, token) {
    var t = typeof token === 'string' ? token.trim() : '';
    if (t.length < 8 || t.length > 300) return Promise.resolve({ ok: false, error: 'Paste the whole Apify token first.' });
    return Promise.resolve().then(function () {
      return api('/v1/effects/keys/apify', { method: 'PUT', body: JSON.stringify({ apiKey: t }) });
    }).then(function () { return { ok: true }; }, function (e) {
      var m = msgOf(e).split(t).join('…');
      return { ok: false, error: m || 'Apify did not accept that token.' };
    });
  }

  // Free read of a YouTube link (title + channel through the router; no key, nothing charged). Other platforms: refused here, no call.
  function readYouTube(link, api) {
    var plan = readPlan(link, {});
    if (!plan.ok || plan.platform !== 'youtube') return Promise.resolve({ ok: false, error: 'Only YouTube links can be read for free right now.' });
    return Promise.resolve().then(function () {
      return api('/v1/effects/remake/read', { method: 'POST', body: JSON.stringify({ link: plan.canonicalUrl }) });
    }).then(function (r) {
      if (!r || r.ok !== true) return { ok: false, error: 'YouTube did not give a usable answer. Nothing was charged.' };
      return { ok: true, title: String(r.title || '').slice(0, 300), author: String(r.author || '').slice(0, 120) };
    }, function (e) {
      return { ok: false, error: (msgOf(e) || 'Could not read the video.').slice(0, 200) };
    });
  }

  // The user's own free Google Gemini connection watches a YouTube video and writes down how it is built (never its sentences).
  // Nothing is downloaded here. The notes come from a stranger's video: they are only ever data for the plan, and shown as plain text.
  function watchYouTube(link, api) {
    var plan = readPlan(link, {});
    if (!plan.ok || plan.platform !== 'youtube') return Promise.resolve({ ok: false, error: '' });
    return watchIt({ link: plan.canonicalUrl }, api);
  }
  // The same for a clip of the user's own, already in their own storage: only its id is sent.
  function watchClip(fid, api) { return watchIt({ file: fid }, api); }
  function watchIt(what, api) {
    return Promise.resolve().then(function () {
      return api('/v1/effects/remake/watch', { method: 'POST', body: JSON.stringify(what) });
    }).then(function (r) {
      if (!r || r.ok !== true || !r.notes || !Array.isArray(r.notes.scenes) || r.notes.scenes.length < 2 || !(r.notes.seconds > 0)) return { ok: false, error: 'Google Gemini did not describe the video in a usable way.' };
      return { ok: true, notes: r.notes };
    }, function (e) {
      var m = msgOf(e) || '';
      return { ok: false, error: (e && e.status === 404 && !/Google|storage/.test(m)) || (what.file && /YouTube/.test(m)) ? 'Your Syok needs its update first: open the Syok app once.' : (m || 'Google Gemini did not answer.').slice(0, 200) };
    });
  }

  // Reference frames of a YouTube video (the user's own cloud browser; uses a few of their free browser minutes).
  var B64 = /^[A-Za-z0-9+\/=]+$/;
  function readFrames(link, api, count) {
    var plan = readPlan(link, {});
    if (!plan.ok || plan.platform !== 'youtube') return Promise.resolve({ ok: false, error: 'Only YouTube links can be turned into frames for free right now.' });
    var n = Math.max(1, Math.min(6, Math.floor(Number(count)) || 4));
    return Promise.resolve().then(function () {
      return api('/v1/effects/remake/frames', { method: 'POST', body: JSON.stringify({ link: plan.canonicalUrl, count: n }) });
    }).then(function (r) {
      if (!r || r.ok !== true || !Array.isArray(r.frames) || !r.frames.length) return { ok: false, error: 'No frames came back. Nothing was charged.' };
      var frames = r.frames.filter(function (f) { return f && typeof f.jpegBase64 === 'string' && B64.test(f.jpegBase64) && f.jpegBase64.length < 600000; })
        .map(function (f) { return { atSeconds: Number(f.atSeconds) || 0, src: 'data:image/jpeg;base64,' + f.jpegBase64 }; });
      if (!frames.length) return { ok: false, error: 'The frames could not be read. Nothing was charged.' };
      var dur = Number(r.durationSeconds);
      var scenes = null;
      try { if (core && dur > 0) scenes = core.planScenes(dur, [], { maxSceneSec: 5 }); } catch (e) { scenes = null; }
      return { ok: true, durationSeconds: dur, frames: frames, sceneCount: scenes ? scenes.length : null, scenes: scenes || [] };
    }, function (e) {
      return { ok: false, error: (msgOf(e) || 'Could not get frames.').slice(0, 200) };
    });
  }

  // TikTok / Instagram: the user's own Apify account fetches the video; the bytes come back to this browser.
  // apiRaw(path, opts) returns the raw Response. One press = one paid-for-by-Apify-credit read.
  function readSocialVideo(link, apiRaw) {
    var plan = readPlan(link, { scraper: true });
    var no = function (error) { return { ok: false, error: error }; };
    if (!plan.ok || (plan.platform !== 'tiktok' && plan.platform !== 'instagram')) return Promise.resolve(no('Only TikTok and Instagram links are read this way.'));
    return Promise.resolve().then(function () {
      return apiRaw('/v1/effects/remake/social-video', { method: 'POST', body: JSON.stringify({ link: plan.canonicalUrl }) });
    }).then(function (res) {
      if (res.status === 404) return no('Your Syok engine does not have this yet. Sign out and in again (or press “Update my router” in Syok), then try again. Nothing was charged.');
      if (!res.ok) return res.json().then(function (j) { return no(String((j && j.error) || 'The video could not be read.').slice(0, 300)); }, function () { return no('The video could not be read.'); });
      var caption = '';
      try { caption = decodeURIComponent(res.headers.get('x-remake-caption') || '').slice(0, 300); } catch (e) { caption = ''; }
      return res.blob().then(function (blob) { return { ok: true, platform: plan.platform, link: plan.canonicalUrl, caption: caption, blob: blob }; });
    }).catch(function () { return no('The video did not arrive completely. Try again, or add the video file yourself (free).'); });
  }

  return { readSocialVideo: readSocialVideo, readFrames: readFrames, readPlan: readPlan, ROUTES: ROUTES, checkLink: checkLink, saveScraperKey: saveScraperKey, loadKeys: loadKeys, readYouTube: readYouTube, watchYouTube: watchYouTube, watchClip: watchClip };
});
