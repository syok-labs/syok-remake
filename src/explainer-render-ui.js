/* Render panel: turn one of the explainer film styles into an MP4 on GitHub Actions (public repo, free minutes).
   Own code. The GitHub token lives only in this page's memory: never saved, never logged. */
(function (root) {
  'use strict';
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function replyText(r) {
    if (!r) return '';
    if (typeof r === 'string') return r;
    var c = r.reply || r.content || r.text || (r.message && (r.message.content || r.message)) ||
      (r.choices && r.choices[0] && r.choices[0].message && r.choices[0].message.content);
    return typeof c === 'string' ? c : '';
  }
  /* the script prompt arrives as a list of {role, content}; the chat route takes plain text, so join it into one message */
  function asText(p) {
    if (typeof p === 'string') return p;
    if (!Array.isArray(p)) return '';
    return p.map(function (m) { return m && typeof m.content === 'string' ? m.content : ''; }).filter(Boolean).join('\n\n');
  }
  function mount(host, o) {
    var R = root.SyokExplainerRender, styles = (o && o.styles) || [];
    if (!host || !R || !styles.length) return null;
    var deps = (o && o.deps) || {}, token = '', busy = false;
    var sec = document.createElement('section');
    sec.className = 'rmk-render'; sec.setAttribute('aria-label', 'Render a film');
    sec.innerHTML = '<h2 class="rmk-rn-h">Render a film from a style</h2>' +
      '<p class="rmk-rn-p">Pick a look, optionally add your own script, and a free job on GitHub makes the MP4. Nothing here is paid by Syok.</p>' +
      '<label class="rmk-rn-l">Style <select class="rmk-rn-style">' + styles.map(function (s) { return '<option value="' + esc(s.id) + '">' + esc(s.title) + '</option>'; }).join('') + '</select></label>' +
      '<div class="rmk-rn-row"><label><input type="radio" name="rmk-rn-mode" value="asis" checked> Use the style as it is</label>' +
      '<label><input type="radio" name="rmk-rn-mode" value="custom"> Use my own script</label></div>' +
      '<div class="rmk-rn-custom" hidden><label class="rmk-rn-l">Your idea or script<textarea class="rmk-rn-script" rows="5" maxlength="4000" placeholder="One or two sentences about what the film is about"></textarea></label>' +
      '<div class="rmk-rn-row"><label>Length <select class="rmk-rn-dur"><option value="15">15 s</option><option value="30" selected>30 s</option><option value="45">45 s</option><option value="60">60 s</option></select></label>' +
      '<button type="button" class="rmk-rn-enh">Enhance my prompt</button></div><p class="rmk-rn-warn" role="status"></p></div>' +
      '<div class="rmk-rn-row"><label>Shape <select class="rmk-rn-asp"><option>16:9</option><option>9:16</option></select></label>' +
      '<label>Frame rate <select class="rmk-rn-fps"><option>24</option><option>30</option></select></label>' +
      '<label><input type="checkbox" class="rmk-rn-voice"> Add a voice (free edge-tts)</label></div>' +
      '<label class="rmk-rn-l">Your GitHub token (needs Actions write on syok-labs/syok-remake; kept only in this page, never saved)' +
      '<input type="password" class="rmk-rn-tok" autocomplete="off" spellcheck="false"></label>' +
      '<p class="rmk-rn-cost"></p><button type="button" class="rmk-rn-go">Render</button>' +
      '<p class="rmk-rn-st" role="status" aria-live="polite"></p>';
    host.appendChild(sec);
    function q(c) { return sec.querySelector(c); }
    function mode() { return sec.querySelector('input[name="rmk-rn-mode"]:checked').value; }
    function cost() { q('.rmk-rn-cost').textContent = R.costNote(mode()) + (mode() === 'custom' ? ' Needs the repo secrets SYOK_BASE_URL and SYOK_API_KEY.' : ''); }
    function st(t) { q('.rmk-rn-st').textContent = t; }
    cost();
    if (o && o.preselect && styles.some(function (s) { return s.id === o.preselect; })) q('.rmk-rn-style').value = o.preselect;
    sec.addEventListener('change', function (e) {
      if (e.target.name === 'rmk-rn-mode') { q('.rmk-rn-custom').hidden = mode() !== 'custom'; cost(); }
    });
    q('.rmk-rn-tok').addEventListener('input', function (e) { token = e.target.value; });
    q('.rmk-rn-enh').addEventListener('click', function () {
      var idea = q('.rmk-rn-script').value, sid = q('.rmk-rn-style').value;
      var sty = styles.filter(function (s) { return s.id === sid; })[0] || {};
      var langLine = function () {
        try { var l = window.localStorage.getItem('syok_remake_script_lang'); return l && l !== 'English' && /^[^<>{}\n]{2,40}$/.test(l) ? '\nWrite every spoken line in ' + l + '. Keep the JSON keys in English.' : ''; } catch (e) { return ''; }
      };
      var chat = typeof deps.api === 'function' ? function (p) {
        return Promise.resolve(deps.api('/v1/chat', { method: 'POST', body: JSON.stringify({ privateChat: true, messages: [{ role: 'user', content: asText(p) + langLine() }] }) })).then(replyText);
      } : null;
      q('.rmk-rn-warn').textContent = 'Working on it…';
      R.enhancePrompt({ idea: idea, style: sty.title || sid, aspect: q('.rmk-rn-asp').value, durationSec: Number(q('.rmk-rn-dur').value) }, { chat: chat })
        .then(function (r) {
          q('.rmk-rn-script').value = r.script;
          q('.rmk-rn-warn').textContent = (r.source === 'ai' ? 'AI script, ' : 'Offline draft, ') + r.wordCount + ' words. ' + (r.warnings || []).join(' ');
        }).catch(function (e) { q('.rmk-rn-warn').textContent = e.message; });
    });
    q('.rmk-rn-go').addEventListener('click', function () {
      if (busy) return;
      var req;
      try {
        req = R.buildRenderRequest({ styleId: q('.rmk-rn-style').value, aspect: q('.rmk-rn-asp').value, fps: Number(q('.rmk-rn-fps').value),
          mode: mode(), voice: q('.rmk-rn-voice').checked, script: q('.rmk-rn-script').value }, styles);
      } catch (e) { st(e.message); return; }
      if (!token) { st('Paste your GitHub token first. It is used only for this render.'); return; }
      busy = true; st('Starting the render job on GitHub…');
      var opts = { token: token, tries: 20, sleep: function () { return new Promise(function (ok) { setTimeout(ok, 3000); }); } };
      R.dispatchRender(req, opts).then(function (d) {
        opts.dispatchedAt = d.dispatchedAt; st('Job sent. Finding it…');
        return R.findRun(opts);
      }).then(function (run) {
        st('Rendering (about 3 to 6 minutes). Progress: ' + run.url);
        function tick() {
          return R.pollRun(run.runId, opts).then(function (p) {
            if (p.status !== 'completed') { return new Promise(function (ok) { setTimeout(ok, 15000); }).then(tick); }
            if (p.conclusion !== 'success') throw new Error('The render failed. Details: ' + p.url);
            return R.releaseLink(run.runId, opts);
          });
        }
        return tick();
      }).then(function (url) {
        q('.rmk-rn-st').innerHTML = 'Done. <a href="' + esc(url) + '" target="_blank" rel="noopener">Download the film (MP4)</a>';
      }).catch(function (e) { st(e && e.message ? e.message : 'The render could not start.'); })
        .then(function () { busy = false; });
    });
    return { select: function (id) { if (styles.some(function (s) { return s.id === id; })) q('.rmk-rn-style').value = id; } };
  }
  root.SyokExplainerRenderUI = { mount: mount };
  if (typeof module !== 'undefined' && module.exports) module.exports = { mount: mount };
})(typeof window !== 'undefined' ? window : globalThis);
