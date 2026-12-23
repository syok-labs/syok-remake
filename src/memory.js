/* Syok Remake memory notes (Hindsight Cloud, through the user's own router route /v1/effects/remake/memory).
 * Reading notes back is cheap. Storing a note spends the user's own Hindsight credit (about 3 cents), so retainNote
 * refuses unless the caller passes confirmed === true, and then makes no call at all (same rule as src/swap.js).
 * Nothing here throws: every failure becomes { ok:false, error }.
 * UMD: CommonJS export in Node, window.SyokRemakeMemory in a browser. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SyokRemakeMemory = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var PATH = '/v1/effects/remake/memory';
  var EST_COST = 0.03;
  var MAX_NOTE = 1500;      // our own limit (the router allows 4000)
  var MAX_CONTEXT = 200;
  var MAX_QUERY = 500;
  var CONFIRM_TEXT = 'Confirm to store this note (under 1 cent from your Hindsight credit).';

  function msgOf(e) {
    var m = e && e.message ? String(e.message) : '';
    return m.length > 200 ? m.slice(0, 200) : m;
  }
  function clean(s, max) {
    return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, max);
  }

  // Remove anything that looks like a secret or a tracking parameter from text going into a note.
  function scrub(s) {
    return String(s == null ? '' : s)
      .replace(/(https?:\/\/[^\s?#]+)[?#]\S*/gi, function (m, base) {
        var v = /[?&]v=([A-Za-z0-9_-]{6,20})(?:[&#]|$)/.exec(m);
        return v && /youtube\.com/i.test(base) ? base + '?v=' + v[1] : base;
      })
      .replace(/\b(?:apify_api|sk|pk|hs|key|token|secret|bearer)[-_][A-Za-z0-9_-]{6,}/gi, '[hidden]')
      .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '[hidden]');
  }

  // plan: { title, link, scenes: [{start,end,text?|description?}] , durationSeconds? }. Pure.
  function planRetainText(plan) {
    plan = plan || {};
    var scenes = Array.isArray(plan.scenes) ? plan.scenes : [];
    var lines = [];
    var title = clean(scrub(plan.title), 150);
    var link = clean(scrub(plan.link), 200);
    lines.push('Remake plan' + (title ? ': ' + title : '') + '.');
    if (link) lines.push('Link: ' + link);
    lines.push(scenes.length + ' scene' + (scenes.length === 1 ? '' : 's') + '.');
    scenes.slice(0, 20).forEach(function (s, i) {
      s = s || {};
      var d = clean(scrub(s.text || s.description || ''), 80);
      var a = Number(s.start), b = Number(s.end);
      var span = isFinite(a) && isFinite(b) && (a || b) ? ' (' + Math.round(a * 10) / 10 + '-' + Math.round(b * 10) / 10 + ' s)' : '';
      lines.push('Scene ' + (i + 1) + span + (d ? ': ' + d : ''));
    });
    return lines.join('\n').slice(0, MAX_NOTE);
  }

  function recallNotes(api, query) {
    var qy = clean(query, MAX_QUERY) || 'previous remakes';
    return Promise.resolve().then(function () {
      return api(PATH, { method: 'POST', body: JSON.stringify({ action: 'recall', query: qy }) });
    }).then(function (r) {
      if (!r || r.ok !== true || !Array.isArray(r.results)) return { ok: false, error: 'Hindsight did not give a usable answer. Nothing was charged.' };
      var notes = r.results.filter(function (x) { return x && typeof x.text === 'string' && x.text.trim(); })
        .slice(0, 5).map(function (x) { return { text: clean(x.text, 600), type: clean(x.type, 40) }; });
      return { ok: true, notes: notes };
    }, function (e) {
      // The router answers 502 "Hindsight did not answer" when the bank does not exist yet (nothing stored). The page's api()
      // drops the status and keeps the message, so accept the message with no status or with 502. Only for recall: store keeps its errors.
      if (/Hindsight did not answer/i.test(msgOf(e)) && (e.status === undefined || e.status === 502)) return { ok: true, notes: [] };
      return { ok: false, error: msgOf(e) || 'Could not read your notes.' };
    });
  }

  function retainNote(api, text, context, confirmed) {
    if (confirmed !== true) return Promise.resolve({ ok: false, needsConfirm: true, estCostUsd: EST_COST, error: CONFIRM_TEXT });
    var t = clean(scrub(text), MAX_NOTE);
    if (!t) return Promise.resolve({ ok: false, error: 'There is nothing to store yet.' });
    var body = { action: 'retain', text: t };
    var c = clean(scrub(context), MAX_CONTEXT);
    if (c) body.context = c;
    return Promise.resolve().then(function () {
      return api(PATH, { method: 'POST', body: JSON.stringify(body) });
    }).then(function (r) {
      if (!r || r.ok !== true) return { ok: false, error: 'Hindsight did not store the note. Check your Hindsight credit.' };
      return { ok: true, items: Number(r.items) || 0, tokens: Number(r.tokens) || 0, estCostUsd: Number(r.estCostUsd) || EST_COST };
    }, function (e) {
      return { ok: false, error: msgOf(e) || 'Could not store the note.' };
    });
  }

  return { recallNotes: recallNotes, planRetainText: planRetainText, retainNote: retainNote, PATH: PATH, EST_COST: EST_COST, CONFIRM_TEXT: CONFIRM_TEXT, MAX_NOTE: MAX_NOTE };
});
