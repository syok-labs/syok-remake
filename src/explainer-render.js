/* Syok Remake: explainer render client. Pure helpers (no DOM, no timers, no keys of its own):
   enhancePrompt (idea -> retention-first script), buildRenderRequest (validated workflow inputs),
   dispatchRender / findRun / pollRun / releaseLink (GitHub Actions through an injected fetch), costNote.
   Tokens and chat functions are passed in by the caller at call time; nothing here stores or logs them. */
(function (root, factory) {
  var d = factory();
  if (typeof module === 'object' && module.exports) module.exports = d;
  if (root) root.SyokExplainerRender = d;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null), function () {
  'use strict';
  var WPS = 2.5, HOOK_SEC = 3.5, BEAT_MIN = 3.5, BEAT_MAX = 5, TOL = 0.15, MAX_SCRIPT = 4000;
  var DEFAULT_REPO = 'syok-labs/syok-remake';

  function stripHtml(s) {
    return String(s == null ? '' : s).replace(/<[^>]*>/g, ' ').replace(/[<>]/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function words(s) { var t = stripHtml(s); return t ? t.split(' ') : []; }
  function round1(n) { return Math.round(n * 10) / 10; }
  function targetWords(durationSec) { return Math.max(5, Math.round(durationSec * WPS)); }
  function checkIn(o) {
    o = o || {};
    var idea = stripHtml(o.idea);
    if (!idea) throw new Error('Please type or paste an idea first.');
    var dur = Number(o.durationSec);
    if (!isFinite(dur) || dur < 8 || dur > 600) throw new Error('Length must be between 8 and 600 seconds.');
    return { idea: idea, style: stripHtml(o.style), aspect: o.aspect === '9:16' ? '9:16' : '16:9', durationSec: dur };
  }

  // Timing from word counts: each beat gets time in proportion to its words, scaled to the total length.
  function timeBeats(items, durationSec) {
    var total = items.reduce(function (n, b) { return n + Math.max(1, words(b.line).length); }, 0);
    var t = 0;
    return items.map(function (b, i) {
      var w = Math.max(1, words(b.line).length);
      var len = i === items.length - 1 ? durationSec - t : durationSec * w / total;
      var beat = { startSec: round1(t), endSec: round1(t + len), line: stripHtml(b.line), visual: stripHtml(b.visual) };
      t += len;
      return beat;
    });
  }
  function finish(items, p, source, warnings) {
    var beats = timeBeats(items, p.durationSec);
    var wc = beats.reduce(function (n, b) { return n + words(b.line).length; }, 0);
    var tgt = targetWords(p.durationSec);
    if (beats.length && beats[0].endSec > HOOK_SEC + 1.5) warnings.push('The first beat runs ' + beats[0].endSec + ' s; the hook should land in about 3.5 s.');
    beats.forEach(function (b, i) {
      if (b.endSec - b.startSec > BEAT_MAX + 1) warnings.push('Beat ' + (i + 1) + ' is ' + round1(b.endSec - b.startSec) + ' s long; the picture should change every 3.5-5 s.');
    });
    if (Math.abs(wc - tgt) / tgt > TOL) warnings.push('Script has ' + wc + ' words; about ' + tgt + ' fit in ' + p.durationSec + ' s.');
    return { script: beats.map(function (b) { return b.line; }).join(' '), beats: beats, wordCount: wc, warnings: warnings, source: source };
  }

  function splitSentences(text) {
    return stripHtml(text).split(/(?<=[.!?。！？])\s+/).map(function (s) { return s.trim(); }).filter(Boolean);
  }
  // Break a sentence into chunks of at most `max` words (first chunk may have its own cap).
  function chunk(sentence, firstMax, max) {
    var w = words(sentence), out = [], cap = firstMax;
    while (w.length) { out.push(w.splice(0, cap).join(' ')); cap = max; }
    return out;
  }

  function enhanceOffline(input) {
    var p = checkIn(input), tgt = targetWords(p.durationSec), warnings = [];
    var maxBeat = Math.floor(BEAT_MAX * WPS * 0.9); // about 11 words
    var hookMax = Math.floor(HOOK_SEC * WPS);       // 8 words
    var lines = [], used = 0;
    splitSentences(p.idea).forEach(function (s) {
      chunk(s, lines.length ? maxBeat : hookMax, maxBeat).forEach(function (c) { lines.push(c); });
    });
    var out = [];
    lines.forEach(function (l) {
      var w = words(l).length;
      if (used >= tgt) return;
      if (used + w > tgt) { l = words(l).slice(0, tgt - used).join(' '); w = words(l).length; }
      out.push(l); used += w;
    });
    if (used < tgt * (1 - TOL)) warnings.push('The idea is short for ' + p.durationSec + ' s (' + used + ' of about ' + tgt + ' words). Add more detail or choose a shorter length.');
    if (used >= tgt && lines.length > out.length) warnings.push('Long text was cut to fit the length; the ending may not be the original payoff.');
    warnings.push('Offline draft: sentences were split and timed, not rewritten. Review the hook and the last line.');
    var items = out.map(function (l) { return { line: l, visual: 'Show: ' + l }; });
    return finish(items, p, 'offline', warnings);
  }

  function parseJson(raw) {
    var s = String(raw == null ? '' : raw).trim();
    s = s.replace(/^```[a-zA-Z]*\s*/, '').replace(/\s*```\s*$/, '').trim();
    try { return JSON.parse(s); } catch (e) {}
    var a = s.indexOf('{'), b = s.lastIndexOf('}');
    if (a >= 0 && b > a) { try { return JSON.parse(s.slice(a, b + 1)); } catch (e2) {} }
    return null;
  }
  function toItems(obj) {
    var arr = obj && (Array.isArray(obj) ? obj : obj.beats);
    if (!Array.isArray(arr)) return null;
    var items = arr.map(function (b) {
      if (typeof b === 'string') return { line: stripHtml(b), visual: '' };
      return { line: stripHtml(b && (b.line || b.text || b.narration)), visual: stripHtml(b && (b.visual || b.shot || b.picture)) };
    }).filter(function (b) { return b.line; });
    return items.length >= 2 ? items : null;
  }
  function prompt(p, extra) {
    var tgt = targetWords(p.durationSec), n = Math.max(2, Math.round(p.durationSec / 4.25));
    return [
      { role: 'system', content: 'You write retention-first narration scripts for explainer videos. Reply with JSON only, no code fences, no HTML.' },
      { role: 'user', content: 'Style: ' + (p.style || 'clean explainer') + '. Aspect: ' + p.aspect + '. Length: ' + p.durationSec + ' s.\n' +
        'Write about ' + tgt + ' words (2.5 words per second) in about ' + n + ' beats. The first beat is a hook that fits in 3.5 s (at most 8 words). ' +
        'The picture changes every 3.5-5 s, so each beat is 9-12 words. The last line is a payoff. ' +
        'Return {"beats":[{"line":"spoken words","visual":"what is on screen"}]}.\n' +
        (extra ? extra + '\n' : '') + 'Idea:\n' + p.idea.slice(0, 3000) }
    ];
  }

  function enhancePrompt(input, deps) {
    var p;
    try { p = checkIn(input); } catch (e) { return Promise.reject(e); }
    deps = deps || {};
    if (typeof deps.chat !== 'function') return Promise.resolve(enhanceOffline(p));
    var tgt = targetWords(p.durationSec);
    function ask(extra) {
      return Promise.resolve().then(function () { return deps.chat(prompt(p, extra)); }).then(function (raw) {
        var items = toItems(parseJson(raw));
        if (!items) throw new Error('The AI reply was not valid script JSON.');
        return items;
      });
    }
    var count = function (items) { return items.reduce(function (n, b) { return n + words(b.line).length; }, 0); };
    var off = function (x) { return Math.abs(x - tgt) / tgt > TOL; };
    return ask('').then(function (items) {
      if (!off(count(items))) return finish(items, p, 'ai', []);
      var first = count(items);
      return ask('Your last try had ' + first + ' words. Rewrite it with exactly about ' + tgt + ' words.').then(function (again) {
        if (off(count(again))) throw new Error('The AI script stayed ' + count(again) + ' words, target ' + tgt + '.');
        return finish(again, p, 'ai', ['The first AI draft had ' + first + ' words, so it was rewritten once to fit.']);
      });
    }).catch(function (e) {
      var r = enhanceOffline(p);
      r.warnings.unshift('AI step skipped (' + stripHtml(e && e.message) + '); used the offline draft.');
      return r;
    });
  }

  function buildRenderRequest(o, styles) {
    o = o || {};
    var list = Array.isArray(styles) ? styles : [];
    if (typeof o.styleId !== 'string' || !list.some(function (s) { return s && s.id === o.styleId; })) throw new Error('Pick one of the listed film styles.');
    if (o.aspect !== '16:9' && o.aspect !== '9:16') throw new Error('Shape must be 16:9 (wide) or 9:16 (tall).');
    var fps = Number(o.fps);
    if (fps !== 24 && fps !== 30) throw new Error('Frame rate must be 24 or 30.');
    if (o.mode !== 'asis' && o.mode !== 'custom') throw new Error('Mode must be "asis" (use the style as it is) or "custom" (your own script).');
    if (typeof o.voice !== 'boolean') throw new Error('Voice must be on or off.');
    var script = o.script == null ? '' : String(o.script);
    if (script.length > MAX_SCRIPT) throw new Error('The script is ' + script.length + ' characters; the limit is ' + MAX_SCRIPT + '.');
    if (o.mode === 'custom' && !script.trim()) throw new Error('Custom mode needs a script. Write one or use the enhancer.');
    return { style: o.styleId, aspect: o.aspect, mode: o.mode, script: o.mode === 'custom' ? script : '', voice: o.voice ? 'true' : 'false', fps: String(fps) };
  }

  function repoOf(o) {
    var r = (o && o.repo) || DEFAULT_REPO;
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(r)) throw new Error('The repository name looks wrong. Use owner/name.');
    return r;
  }
  function need(o) {
    if (!o || !o.token) throw new Error('No GitHub token was given. Add a token with Actions write permission first.');
    if (typeof o.fetch !== 'function') throw new Error('No network function was given.');
  }
  function headers(token) {
    return { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' };
  }
  function ghError(status, what) {
    if (status === 401) return 'GitHub did not accept the token (401). It may be wrong, expired or revoked. Make a new one.';
    if (status === 403) return 'GitHub refused this (403). The token is probably missing Actions write permission on ' + what + ', or you hit a rate limit.';
    if (status === 404) return 'GitHub could not find ' + what + ' (404). Check the repo name, that render.yml exists, and that the token can see the repo.';
    if (status === 422) return 'GitHub rejected the request (422). The workflow inputs or the branch name do not match render.yml.';
    return 'GitHub returned an unexpected answer (' + status + ').';
  }
  function gh(o, method, path, body, what) {
    var init = { method: method, headers: headers(o.token) };
    if (body !== undefined) init.body = JSON.stringify(body);
    return Promise.resolve(o.fetch('https://api.github.com' + path, init)).then(function (res) {
      if (!res.ok) throw new Error(ghError(res.status, what));
      return res.status === 204 ? null : res.json();
    });
  }

  function dispatchRender(inputs, opts) {
    var repo;
    try { need(opts); repo = repoOf(opts); } catch (e) { return Promise.reject(e); }
    var at = (opts.now ? opts.now() : Date.now());
    return gh(opts, 'POST', '/repos/' + repo + '/actions/workflows/render.yml/dispatches', { ref: 'main', inputs: inputs }, 'the workflow ' + repo + ' render.yml')
      .then(function () { return { dispatchedAt: at, repo: repo }; });
  }

  function findRun(opts) {
    var repo, tries, sleep;
    try { need(opts); repo = repoOf(opts); } catch (e) { return Promise.reject(e); }
    tries = opts.tries || 10; sleep = opts.sleep || function () { return Promise.resolve(); };
    var after = (opts.dispatchedAt || 0) - 5000; // allow a little clock skew
    function attempt(n) {
      return gh(opts, 'GET', '/repos/' + repo + '/actions/runs?event=workflow_dispatch&per_page=5', undefined, repo + ' runs').then(function (r) {
        var runs = ((r && r.workflow_runs) || []).filter(function (x) { return Date.parse(x.created_at) >= after; });
        runs.sort(function (a, b) { return Date.parse(b.created_at) - Date.parse(a.created_at); });
        if (runs.length) return { runId: runs[0].id, url: runs[0].html_url };
        if (n + 1 >= tries) throw new Error('The render run has not appeared yet. Open the Actions tab of ' + repo + ' to look for it.');
        return Promise.resolve(sleep(opts.intervalMs || 3000)).then(function () { return attempt(n + 1); });
      });
    }
    return attempt(0);
  }

  function pollRun(runId, opts) {
    var repo;
    try { need(opts); repo = repoOf(opts); } catch (e) { return Promise.reject(e); }
    return gh(opts, 'GET', '/repos/' + repo + '/actions/runs/' + encodeURIComponent(runId), undefined, 'run ' + runId).then(function (r) {
      return { status: r.status, conclusion: r.conclusion || null, url: r.html_url };
    });
  }

  function releaseLink(runId, opts) {
    var repo;
    try { need(opts); repo = repoOf(opts); } catch (e) { return Promise.reject(e); }
    return gh(opts, 'GET', '/repos/' + repo + '/releases/tags/render-' + encodeURIComponent(runId), undefined, 'the release render-' + runId).then(function (r) {
      var a = ((r && r.assets) || []).filter(function (x) { return /\.mp4$/i.test(x.name || ''); })[0];
      if (!a) throw new Error('The release exists but has no .mp4 file yet.');
      return a.browser_download_url;
    });
  }

  function costNote(mode) {
    if (mode === 'custom') return 'Uses your own Syok key for one script rewrite (a few cents at most) plus the free render.';
    return 'Free: runs on GitHub Actions in your public repo.';
  }

  return { enhancePrompt: enhancePrompt, enhanceOffline: enhanceOffline, buildRenderRequest: buildRenderRequest,
    dispatchRender: dispatchRender, findRun: findRun, pollRun: pollRun, releaseLink: releaseLink, costNote: costNote,
    WPS: WPS, MAX_SCRIPT: MAX_SCRIPT };
});
