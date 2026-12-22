/* Syok Remake: save the user's own Hindsight Cloud key (optional, for agent memory).
 * Same pattern as saveScraperKey in linkreader.js: the router (PUT /v1/effects/keys/hindsight)
 * checks the key with a free read-only call and keeps it encrypted. The key is never put in a returned message.
 * UMD: CommonJS export in Node, window.SyokRemakeHindsight in a browser. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SyokRemakeHindsight = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function msgOf(e) {
    var m = e && e.message ? String(e.message) : '';
    return m.length > 200 ? m.slice(0, 200) : m;
  }

  function saveHindsightKey(api, key) {
    var t = typeof key === 'string' ? key.trim() : '';
    if (t.length < 8 || t.length > 300) return Promise.resolve({ ok: false, error: 'Paste the whole Hindsight key first.' });
    return Promise.resolve().then(function () {
      return api('/v1/effects/keys/hindsight', { method: 'PUT', body: JSON.stringify({ apiKey: t }) });
    }).then(function () { return { ok: true }; }, function (e) {
      var m = msgOf(e).split(t).join('…');
      return { ok: false, error: m || 'Hindsight did not accept that key.' };
    });
  }

  return { saveHindsightKey: saveHindsightKey };
});
