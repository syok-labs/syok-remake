/* Syok Remake: puts a speaking voice on a film. The words are spoken by the person's own connected voice provider (free ones first);
   this file picks what to say, cuts one recording into its sentences and gives every scene the time its sentence needs. MIT licence. */
(function (root, factory) {
  var d = factory();
  if (typeof module === 'object' && module.exports) module.exports = d;
  if (root) root.SyokRemakeFilmVoice = d;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';
  var LEAD = 0.25, TAIL = 0.45, MAX_SECONDS = 120, FPS = 30;
  /** The languages of the page, as the two-letter codes the router knows. */
  var CODES = { 'English': 'en', 'Bahasa Melayu': 'ms', '\u4E2D\u6587 (Chinese)': 'zh', 'Bahasa Indonesia': 'id', '\u65E5\u672C\u8A9E (Japanese)': 'ja', '\uD55C\uAD6D\uC5B4 (Korean)': 'ko', 'Espa\u00F1ol': 'es', 'Fran\u00E7ais': 'fr', 'Portugu\u00EAs': 'pt', 'T\u00FCrk\u00E7e': 'tr' };
  function code(lang) { return CODES[lang] || 'en'; }

  /** What each scene says. An answer scene says the answer first, unless its sentence already has it. */
  function script(film) { return lines(film).map(plain); }
  /** The router leaves out <tags>, [notes] and |pipes| (a voice treats them as stage directions); the same is done here, so both count the same sentences. */
  function plain(t) { return String(t).replace(/<[^>]{0,40}>|\[[^\]]{0,40}\]/g, ' ').replace(/[<>|[\]]/g, ' ').replace(/\s+/g, ' ').trim(); }
  function lines(film) {
    return film.scenes.map(function (s) {
      var big = String(s.big || '').trim(), say = String(s.say || '').trim();
      if (!say) return big;
      if (s.kind !== 'reveal' || !big) return say;
      var name = (film.pictures[s.picture] && film.pictures[s.picture].name || '').toLowerCase(), last = big.replace(/[\s!?.,\u3002\uFF01\uFF1F]+$/, '').split(/\s+/).pop().toLowerCase();
      var low = say.toLowerCase();
      if ((name && low.indexOf(name) >= 0) || (last.length > 2 && low.indexOf(last) >= 0)) return say;
      return big + (/[.!?\u3002\uFF01\uFF1F]$/.test(big) ? ' ' : '. ') + say;
    });
  }

  /** The quiet stretches of a recording, as [from, to] in seconds, between the first and the last sound. */
  function quiet(x, rate) {
    var step = Math.max(1, Math.round(rate * 0.02)), n = Math.floor(x.length / step), v = new Float32Array(n), top = 0, i, k;
    for (i = 0; i < n; i++) { var e = 0; for (k = i * step; k < (i + 1) * step; k++) e += x[k] * x[k]; v[i] = Math.sqrt(e / step); if (v[i] > top) top = v[i]; }
    var lim = Math.max(0.0015, top * 0.035), out = [], from = -1, first = -1, last = -1;
    for (i = 0; i < n; i++) if (v[i] > lim) { if (first < 0) first = i; last = i; }
    if (first < 0) return { gaps: [], first: 0, last: 0 };
    for (i = first; i <= last; i++) { if (v[i] <= lim) { if (from < 0) from = i; } else if (from >= 0) { if (i - from >= 5) out.push([from * 0.02, i * 0.02]); from = -1; } }
    return { gaps: out, first: first * 0.02, last: (last + 1) * 0.02 };
  }

  /** One recording of all sentences -> where each sentence starts and ends. Long pauses win; how long each sentence is written
   *  settles which pause belongs between which two. Returns null when there are fewer pauses than needed. */
  function cut(x, rate, lines) {
    var q = quiet(x, rate), n = lines.length; if (q.last <= q.first) return null;
    if (n < 2) return [[q.first, q.last]];
    var g = q.gaps, m = n - 1; if (g.length < m) return null;
    var len = lines.map(function (l) { return Math.max(3, String(l).length * (/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(l) ? 2.6 : 1)); }), sum = len.reduce(function (a, b) { return a + b; }, 0), span = q.last - q.first, at = 0;
    var want = len.slice(0, -1).map(function (l) { at += l; return q.first + span * at / sum; });
    // best[j][i]: best score with pause i standing between sentence j and j+1.
    var best = [], back = [], i, j;
    for (j = 0; j < m; j++) {
      best.push([]); back.push([]);
      for (i = 0; i < g.length; i++) {
        var own = Math.min(1.2, g[i][1] - g[i][0]) * 2 - 1.6 * Math.abs((g[i][0] + g[i][1]) / 2 - want[j]) / (span / n), pre = j ? -Infinity : 0, who = -1;
        if (j) for (var p = 0; p < i; p++) if (best[j - 1][p] > pre) { pre = best[j - 1][p]; who = p; }
        best[j].push(pre + own); back[j].push(who);
      }
    }
    var e = -1, hi = -Infinity; for (i = 0; i < g.length; i++) if (best[m - 1][i] > hi) { hi = best[m - 1][i]; e = i; }
    if (e < 0) return null;
    var pick = []; for (j = m - 1; j >= 0; j--) { if (e < 0) return null; pick.unshift(e); e = back[j][e]; }
    var out = [], from = q.first; pick.forEach(function (k) { out.push([from, g[k][0]]); from = g[k][1]; }); out.push([from, q.last]);
    return out.every(function (s) { return s[1] - s[0] > 0.1; }) ? out : null;
  }

  /** A copy of the film where every scene is at least as long as its sentence. `spoken`: seconds of speech per scene (0 = none). */
  function fit(film, spoken) {
    var f = JSON.parse(JSON.stringify(film)), at = 0;
    f.scenes.forEach(function (s, i) {
      var frames = Math.round((film.scenes[i].end - film.scenes[i].start) * FPS), need = spoken[i] ? Math.ceil((spoken[i] + LEAD + TAIL) * FPS) : 0;
      s.start = at / FPS; at += Math.max(frames, need); s.end = at / FPS;
    });
    f.seconds = at / FPS;
    if (f.seconds > MAX_SECONDS) throw new Error('With this voice the video would be longer than two minutes. Shorten some sentences.');
    return f;
  }

  /** Mono samples of a decoded sound. */
  function mono(buf) {
    var a = buf.getChannelData(0); if (buf.numberOfChannels < 2) return a;
    var b = buf.getChannelData(1), o = new Float32Array(a.length); for (var i = 0; i < a.length; i++) o[i] = (a[i] + b[i]) / 2; return o;
  }

  /** clips (data URLs or files, one for all sentences or one each) -> { film, parts: [{ at, data, rate }] } ready for the video. */
  function place(film, lines, clips, joined, decode) {
    var idx = []; lines.forEach(function (l, i) { if (l) idx.push(i); });
    return Promise.all(clips.map(decode)).then(function (bufs) {
      var say = [];
      if (joined) {
        var x = mono(bufs[0]), r = bufs[0].sampleRate, c = cut(x, r, idx.map(function (i) { return lines[i]; }));
        if (!c) throw new Error('The voice came back without clear pauses between the sentences.');
        c.forEach(function (s, k) { say[idx[k]] = { data: x.slice(Math.max(0, Math.floor((s[0] - 0.04) * r)), Math.ceil((s[1] + 0.12) * r)), rate: r }; });
      } else idx.forEach(function (i, k) {
        var y = mono(bufs[k]), rr = bufs[k].sampleRate, e = quiet(y, rr); if (e.last <= e.first) throw new Error('One sentence came back silent.');
        say[i] = { data: y.slice(Math.max(0, Math.floor((e.first - 0.04) * rr)), Math.ceil((e.last + 0.12) * rr)), rate: rr };
      });
      var f = fit(film, lines.map(function (l, i) { return say[i] ? say[i].data.length / say[i].rate : 0; }));
      return { film: f, parts: idx.map(function (i) { return { at: f.scenes[i].start + LEAD, data: say[i].data, rate: say[i].rate }; }) };
    });
  }

  /** The person's own recording, laid under the whole film from the start; the film grows to its length. */
  function own(film, buf, retime) {
    if (buf.duration > MAX_SECONDS) throw new Error('That sound is longer than two minutes. Use a shorter one.');
    if (buf.duration < 0.3) throw new Error('That sound is empty.');
    var f = JSON.parse(JSON.stringify(film)); f.seconds = Math.max(film.seconds, Math.ceil(buf.duration + 0.3)); retime(f);
    return { film: f, parts: [{ at: 0, data: mono(buf), rate: buf.sampleRate }] };
  }
  return { script: script, quiet: quiet, cut: cut, fit: fit, place: place, own: own, code: code, MAX_SECONDS: MAX_SECONDS };
});
